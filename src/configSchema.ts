import { relationPrincipalId, relationFieldRole, relationFieldIsCollection, relationTableOrder } from './tableRelations.js';
import { uniqueRelationName } from './tableRelationNames.js';
import { migrateCellTerminology } from './globalDefinitions.js';
import { hasUniqueKpiNumbers, isKpiNumber, reconcileKpiNumbers } from './kpiNumbers.js';
import { defaultSpatialScaleDefinitions, spatialScaleDefinitionKeys, sourceTableUnitLatex } from './types.js';
import { sourceTableUnit } from './types.js';
import { migrateParcelTerminology } from './parcelTerminology.js';
import { normalizeScenarioNames, reconcileKpiScenarios, migrateScenarioDecoration, scenarioBaseFromLatex, scenarioLatex } from './scenarios.js';
import { areaTransferIssue, isLinkNetwork, isTransferOperatorId, mapTransferExpressions, reconcileLinkTransfers, requiresDefaultSharing, sourceTransferIssue } from './linkTransfers.js';
import { networkQualifiedLatex, sourceTransferSymbols, uniqueTransferLatex } from './sourceTransferSymbols.js';
import { z } from 'zod';
import { sourceStatuses, fieldStatus } from './sourceStatus.js';
import {
  CURRENT_SCHEMA_VERSION,
  linkNetworks,
  pointHintKeys,
  targetZoneTypes,
  type AreaTransfer,
  type PointHints,
  type TransferFilter,
  type TransferField,
  type LinkTransfer,
  type TransferOperatorId,
  kpiStatuses,
  kpiScenarioTypes,
  tableSourceCategories,
  type TableSourceCategory,
  enumCategoryKeys,
  type EnumCategoryKey,
  type EnumDefinitions,
  type EnumOption,
  type ValueEnumDefinition,
  type DataSource,
  type DataSourceField,
  type DataSourceFieldDimension,
  dataSourceCollectionItemTypes,
  dataSourceFieldTypes,
  type DataSourceFieldType,
  type DataSourceFieldGroup,
  type TableRelation,
  type LookupDefinition,
  type LookupInput,
  lookupValueTypes,
  type LookupValueType,
  type VariableDefinition,
  type DataLibraryGroup,
  type KpiFormulaGroup,
  type KpiFormulaItem,
  type KpiMetric,
  type KpiNoteLabel,
  type KpiSourceItem,
  type KpiPoolConfig,
  type KpiDefaultFocus,
  type KpiUseCaseNote,
  type KpiUseCasePerformanceArea,
  type KpiUserGroupUseCase,
  type RepairResult,
  isSpatialUnit,
  spatialScaleKeys,
  type SpatialUnit,
  type SpatialScaleConfig
} from './types.js';

const enumOptionSchema = z.object({
  id: z.string().min(1),
  label: z.string(),
  description: z.string().optional(),
  userGroup: z.string().optional(),
  useCase: z.string().optional()
});

const formulaTermSchema = z.object({
  term: z.string(),
  explanation: z.string()
});

const formulaItemSchema = z.object({
  tag: z.string(),
  formula: z.string(),
  leftExpression: z.string(),
  rightExpression: z.string(),
  generalExplanation: z.string(),
  terms: z.array(formulaTermSchema)
});

const transferFieldSchema = z.object({ type: z.literal('dataField'), dataSourceId: z.string(), fieldId: z.string() });
const targetZoneTypeSchema = z.enum(targetZoneTypes);
const transferWeightSchema = z.discriminatedUnion('type', [
  transferFieldSchema, z.object({ type: z.literal('equation'), leftExpression: z.string().trim().min(1) })
]);
const operatorSelectionSchema = z.object({
  operator: z.custom<TransferOperatorId>(isTransferOperatorId).optional(),
  resultLatex: z.string().optional(),
  pointHints: z.record(z.enum(pointHintKeys), transferFieldSchema.nullable()).optional(),
  targetSharing: z.boolean().optional(),
  targetZoneType: targetZoneTypeSchema.optional(),
  weight: transferWeightSchema.nullable().optional(),
  targetWeights: transferFieldSchema.nullable().optional(),
  valueLengthProp: z.boolean().optional(),
  weightLengthProp: z.boolean().optional(),
  by: z.array(transferFieldSchema).optional(),
  filter: z.object({
    syntax: z.enum(['sql', 'latex']),
    fields: z.array(z.object({ field: transferFieldSchema, alias: z.string() })), expression: z.string()
  }).optional()
});
const areaTransferSchema = operatorSelectionSchema.extend({
  sourceNetwork: z.enum(linkNetworks).optional(),
  inputLatex: z.string().optional(),
  postExpression: z.string().optional()
});
const linkTransferSchema = operatorSelectionSchema.extend({ targetNetwork: z.enum(linkNetworks) });
const resultLinkTransferSchema = areaTransferSchema.extend({ targetNetwork: z.enum(linkNetworks) });
const spatialScaleSchema = z.object({
  applicable: z.boolean(),
  isBasicUnit: z.boolean(),
  aggregationMethod: z.string(),
  formula: z.string(),
  leftExpression: z.string(),
  rightExpression: z.string(),
  areaTransfer: areaTransferSchema.optional()
});

const legacyStatistics: Record<string, string> = {
  SUM: 'QUANTITY', AVG: 'QUALITY', INVAVG: 'RATE', CAT: 'CATEGORY', MIN: 'MINIMUM', MAX: 'MAXIMUM', COUNTBY: 'COUNT'
};

function repairFilter(raw: unknown, legacyTable?: string): TransferFilter {
  const filter = isRecord(raw) ? raw : {};
  // Through v65 a condition held its single field and symbol alongside the expression.
  const fields = Array.isArray(filter.fields) ? filter.fields : [filter];
  return {
    syntax: legacyTable || filter.syntax === 'latex' ? 'latex' : 'sql',
    fields: fields.map(value => {
      const entry = isRecord(value) ? value : {};
      const alias = legacyTable ? entry.latex : entry.alias;
      const ref = transferFieldSchema.safeParse(entry.field);
      const field: TransferField = legacyTable || !ref.success
        ? { type: 'dataField', dataSourceId: legacyTable ?? '', fieldId: typeof entry.fieldId === 'string' ? entry.fieldId : '' }
        : ref.data;
      return { field, alias: typeof alias === 'string' ? alias : '' };
    }),
    expression: typeof filter.expression === 'string' ? filter.expression : ''
  };
}

const repairTransferSelection = (raw: Record<string, unknown>, tableId?: string): AreaTransfer => {
  const old = typeof raw.operator === 'string' && /^(P2L|L2L|L2A)_(SUMW?|AVGW?|INVAVGW?|CATW?|MIN|MAX|COUNTBY)$/.exec(raw.operator);
  const operator = old ? `${old[1] === 'L2A' ? 'L2Z' : old[1]}_${legacyStatistics[old[2].replace(/W$/, '')]}` : raw.operator;
  const weight = transferWeightSchema.safeParse(raw.weight);
  const target = transferFieldSchema.safeParse(raw.targetWeights);
  const selection: AreaTransfer = {
    ...(isTransferOperatorId(operator) ? { operator } : {}),
    ...(typeof raw.resultLatex === 'string' ? { resultLatex: raw.resultLatex } : {})
  };
  if (isRecord(raw.pointHints)) {
    const hints: PointHints = {};
    for (const key of pointHintKeys) {
      if (!(key in raw.pointHints)) continue;
      const ref = transferFieldSchema.safeParse(raw.pointHints[key]);
      hints[key] = ref.success ? ref.data : null;
    }
    if (Object.keys(hints).length) selection.pointHints = hints;
  }
  if (typeof raw.targetSharing === 'boolean') selection.targetSharing = raw.targetSharing;
  const zone = targetZoneTypeSchema.safeParse(raw.targetZoneType);
  if (zone.success) selection.targetZoneType = zone.data;
  if ((old && old[2].endsWith('W')) || raw.weight !== undefined) selection.weight = weight.success ? weight.data : null;
  if (raw.targetWeights !== undefined) selection.targetWeights = target.success ? target.data : null;
  if (typeof raw.valueLengthProp === 'boolean') selection.valueLengthProp = raw.valueLengthProp;
  if (typeof raw.weightLengthProp === 'boolean') selection.weightLengthProp = raw.weightLengthProp;
  if (raw.filter !== undefined) selection.filter = repairFilter(raw.filter);
  else if (tableId && raw.condition !== undefined && (raw.operator === 'P2L_COUNT' || raw.operator === 'P2L_COUNTBY')) {
    selection.filter = repairFilter(raw.condition, tableId);
  }
  if (tableId && raw.operator === 'P2L_COUNTBY') {
    selection.by = (Array.isArray(raw.groupByFieldIds) ? raw.groupByFieldIds : [])
      .map(id => ({ type: 'dataField', dataSourceId: tableId, fieldId: typeof id === 'string' ? id : '' }));
  } else if (raw.by !== undefined) {
    const by = transferFieldSchema.array().safeParse(raw.by);
    selection.by = by.success ? by.data : [];
  }
  return selection;
};
const repairLinkTransfer = (raw: unknown, tableId: string): LinkTransfer | undefined => {
  if (isRecord(raw) && isLinkNetwork(raw.targetNetwork)) return { targetNetwork: raw.targetNetwork, ...repairTransferSelection(raw, tableId) };
};
const repairAreaTransfer = (raw: Record<string, unknown>): AreaTransfer => {
  const expressions = {
    ...(typeof raw.inputLatex === 'string' ? { inputLatex: raw.inputLatex } : {}),
    ...(typeof raw.postExpression === 'string' ? { postExpression: raw.postExpression } : {})
  };
  if (raw.sourceNetwork !== undefined && !isLinkNetwork(raw.sourceNetwork)) {
    return { ...expressions, ...(typeof raw.resultLatex === 'string' ? { resultLatex: raw.resultLatex } : {}) };
  }
  return { ...repairTransferSelection(raw), ...expressions, ...(isLinkNetwork(raw.sourceNetwork) ? { sourceNetwork: raw.sourceNetwork } : {}) };
};

const kpiSourceItemSchema = z.discriminatedUnion('type', [
  z.object({
    id: z.string().min(1),
    type: z.literal('dataField'),
    transfer: linkTransferSchema.optional(),
    scenarioSlot: z.union([z.literal(0), z.literal(1)]).optional(),
    scenarioBaseLatex: z.string().optional(),
    dataSourceId: z.string().min(1),
    fieldId: z.string().min(1),
    latex: z.string()
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal('kpi'),
    scenarioSlot: z.union([z.literal(0), z.literal(1)]).optional(),
    scenarioBaseLatex: z.string().optional(),
    kpiId: z.string().min(1),
    latex: z.string()
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal('lookup'),
    lookupId: z.string().min(1),
    latex: z.string()
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal('variable'),
    variableId: z.string().min(1),
    latex: z.string()
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal('custom'),
    name: z.string(),
    latex: z.string()
  })
]);

const fieldSourceItemSchema = z.union([
  kpiSourceItemSchema.options[0],
  kpiSourceItemSchema.options[2],
  kpiSourceItemSchema.options[3],
  kpiSourceItemSchema.options[4]
]);

const dataSourceFieldSchema = z.object({
  status: z.enum(sourceStatuses),
  id: z.string().min(1),
  name: z.string(),
  meaning: z.string(),
  details: z.string(),
  preprocessingNeeded: z.boolean(),
  derived: z.boolean().optional(),
  potentiallyUnavailable: z.boolean().optional(),
  potentiallyUnavailableNote: z.string().optional(),
  preferredLatex: z.string(),
  sources: z.array(fieldSourceItemSchema).refine((sources) => new Set(sources.map((source) => source.id)).size === sources.length, 'Field source IDs must be unique').optional(),
  formulas: z.array(formulaItemSchema).optional(),
  dataType: z.enum(dataSourceFieldTypes),
  collectionItemType: z.enum(dataSourceCollectionItemTypes).optional(),
  valueUnit: z.string(),
  options: z.array(z.string()),
  enumId: z.string().min(1).optional(),
  generatedRelationId: z.string().min(1).optional(),
  generatedRelationRole: z.enum(['oneCollection', 'manyForeignKey', 'sourceCollection', 'targetCollection', 'secondaryForeignKey', 'principalForeignKey']).optional()
});

const dataSourceFieldDimensionSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  options: z.array(z.string()),
  enumId: z.string().min(1).optional()
});

const dataSourceSchema = z.object({
  category: z.enum(tableSourceCategories).default('Preprocessed Constants'),
  id: z.string().min(1),
  name: z.string(),
  description: z.string().optional(),
  potentiallyUnavailable: z.boolean().optional(),
  potentiallyUnavailableNote: z.string().optional(),
  spatialUnit: z.custom<SpatialUnit>(isSpatialUnit, {
    message: 'Spatial unit must be a string'
  }),
  customUnit: z.string().optional(),
  linkNetwork: z.enum(linkNetworks).optional(),
  primaryKeyFieldId: z.string().min(1).optional(),
  fields: z.array(dataSourceFieldSchema),
  fieldGroups: z.array(z.object({
    id: z.string().min(1),
    dimensions: z.array(dataSourceFieldDimensionSchema),
    fieldIds: z.array(z.string()),
    position: z.number().int().nonnegative()
  }))
});

const tableRelationSchema = z.object({
  id: z.string().min(1),
  sourceDataSourceId: z.string().min(1),
  targetDataSourceId: z.string().min(1),
  cardinality: z.enum(['oneToOne', 'oneToMany', 'manyToMany']),
  principalDataSourceId: z.string().min(1).optional(),
  principalFieldExpanded: z.boolean().optional(),
  collapsedPrincipalField: dataSourceFieldSchema.optional()
});

const lookupSchema = z.object({
  id: z.string().min(1),
  outputName: z.string(),
  outputExplanation: z.string(),
  outputValueType: z.enum(lookupValueTypes),
  outputOptions: z.array(z.string()),
  outputEnumId: z.string().min(1).optional(),
  text: z.string(),
  inputs: z.array(z.object({
    id: z.string().min(1),
    representation: z.string(),
    explanation: z.string(),
    valueType: z.enum(lookupValueTypes),
    options: z.array(z.string()),
    enumId: z.string().min(1).optional()
  }))
});

const variableSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  explanation: z.string(),
  defaultValue: z.string(),
  unit: z.string()
});

const valueEnumSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  options: z.array(z.string()),
  notes: z.string().optional()
});

const dataLibraryGroupSchema = z.object({
  category: z.enum(tableSourceCategories).optional(),
  id: z.string().min(1),
  name: z.string(),
  description: z.string().optional(),
  itemIds: z.array(z.string()),
  position: z.number().int().nonnegative()
});


const formulaGroupSchema = z.object({
  name: z.string(),
  items: z.array(formulaItemSchema)
});

const userGroupUseCaseSchema = z.object({
  userGroup: z.string(),
  useCases: z.array(z.string())
});

const useCasePerformanceAreaSchema = z.object({
  useCase: z.string(),
  performanceAreas: z.array(z.string())
});

const useCaseNoteSchema = z.object({
  useCase: z.string(),
  note: z.string()
});

const noteLabelSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1)
});

const defaultFocusSchema = z.object({
  userGroup: z.string(),
  useCase: z.string()
});

const kpiSchema = z.object({
  linkNetwork: z.enum(linkNetworks).optional(),
  displayTransfer: resultLinkTransferSchema.optional(),
  legacyOsmTransferPending: z.literal(true).optional(),
  displayNumber: z.number().finite().nullable(),
  status: z.enum(kpiStatuses),
  unit: z.string(),
  scenarioType: z.enum(kpiScenarioTypes),
  scenarioNames: z.tuple([z.string().min(1), z.string().min(1)]),
  id: z.string().min(1),
  lastModified: z.string().datetime(),
  name: z.string(),
  note: z.string(),
  noteLabels: z.array(z.string()),
  dimensions: z.array(dataSourceFieldDimensionSchema),
  sources: z.array(kpiSourceItemSchema),
  description: z.object({
    overview: z.string(),
    formulaComment: z.string(),
    formulas: z.array(formulaGroupSchema)
  }),
  prerequisite: z.object({
    modules: z.array(z.string()),
    kpis: z.array(z.string()),
    values: z.string()
  }),
  spatialScales: z.object({
    link: spatialScaleSchema,
    cell: spatialScaleSchema,
    project: spatialScaleSchema,
    taz: spatialScaleSchema,
    corridor: spatialScaleSchema,
    subRegion: spatialScaleSchema,
    region: spatialScaleSchema
  }),
  previousApplication: z.array(z.string()),
  federalRequirement: z.array(z.string()),
  performanceArea: z.array(z.string()),
  performanceAreasByUseCase: z.array(useCasePerformanceAreaSchema),
  notesByUseCase: z.array(useCaseNoteSchema),
  userGroupUseCases: z.array(userGroupUseCaseSchema)
});

export const kpiPoolConfigSchema = z.object({
  schemaVersion: z.literal(CURRENT_SCHEMA_VERSION),
  spatialScaleDefinitions: z.object(Object.fromEntries(spatialScaleDefinitionKeys.map((key) => [key, z.object({ name: z.string().trim().min(1), latex: z.string().trim().min(1) })])) as Record<typeof spatialScaleDefinitionKeys[number], z.ZodObject<{ name: z.ZodString; latex: z.ZodString }>>),
  logic: z.array(z.object({ id: z.string().min(1), latex: z.string().trim().min(1), explanation: z.string() })),
  title: z.string(),
  updatedAt: z.string().optional(),
  defaultFocus: defaultFocusSchema.optional(),
  noteLabels: z.array(noteLabelSchema),
  enums: z.object({
    prerequisiteModule: z.array(enumOptionSchema),
    userGroup: z.array(enumOptionSchema),
    previousApplication: z.array(enumOptionSchema),
    federalRequirement: z.array(enumOptionSchema),
    performanceArea: z.array(enumOptionSchema),
    useCase: z.array(enumOptionSchema)
  }),
  valueEnums: z.array(valueEnumSchema),
  valueEnumGroups: z.array(dataLibraryGroupSchema),
  dataSources: z.array(dataSourceSchema),
  dataSourceGroups: z.array(dataLibraryGroupSchema),
  tableRelations: z.array(tableRelationSchema),
  lookups: z.array(lookupSchema),
  lookupGroups: z.array(dataLibraryGroupSchema),
  variables: z.array(variableSchema),
  variableGroups: z.array(dataLibraryGroupSchema),
  kpis: z.array(kpiSchema).refine(hasUniqueKpiNumbers, 'KPI numbers must be unique')
});

const isStringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string');

const isCurrentEnumOption = (value: unknown): value is EnumOption =>
  isRecord(value) &&
  typeof value.id === 'string' &&
  typeof value.label === 'string' &&
  (value.description === undefined || typeof value.description === 'string') &&
  (value.userGroup === undefined || typeof value.userGroup === 'string') &&
  (value.useCase === undefined || typeof value.useCase === 'string');

const isCurrentFormulaGroup = (value: unknown): value is KpiFormulaGroup =>
  isRecord(value) &&
  typeof value.name === 'string' &&
  Array.isArray(value.items) &&
  value.items.every(
    (item) =>
      isRecord(item) &&
      typeof item.tag === 'string' &&
      typeof item.formula === 'string' &&
      typeof item.leftExpression === 'string' &&
      typeof item.rightExpression === 'string' &&
      typeof item.generalExplanation === 'string' &&
      Array.isArray(item.terms) &&
      item.terms.every(
        (term) => isRecord(term) && typeof term.term === 'string' && typeof term.explanation === 'string'
      )
  );

const isCurrentSpatialScaleConfig = (value: unknown): value is SpatialScaleConfig =>
  isRecord(value) &&
  typeof value.applicable === 'boolean' &&
  typeof value.isBasicUnit === 'boolean' &&
  typeof value.aggregationMethod === 'string' &&
  typeof value.formula === 'string' &&
  typeof value.leftExpression === 'string' &&
  typeof value.rightExpression === 'string' &&
  !value.leftExpression &&
  value.formula === value.rightExpression &&
  (!value.isBasicUnit || (!value.formula && !value.rightExpression));

const isCurrentSpatialScales = (value: unknown): value is KpiMetric['spatialScales'] =>
  isRecord(value) && spatialScaleKeys.every((scale) => isCurrentSpatialScaleConfig(value[scale]));

const isCurrentUseCaseGroup = (value: unknown): value is KpiUserGroupUseCase =>
  isRecord(value) && typeof value.userGroup === 'string' && isStringArray(value.useCases);

const isCurrentUseCasePerformanceArea = (value: unknown): value is KpiUseCasePerformanceArea =>
  isRecord(value) && typeof value.useCase === 'string' && isStringArray(value.performanceAreas);

const isCurrentUseCaseNote = (value: unknown): value is KpiUseCaseNote =>
  isRecord(value) && typeof value.useCase === 'string' && typeof value.note === 'string';

const isCurrentKpiMetricShape = (value: unknown): value is KpiMetric =>
  isRecord(value) &&
  (value.displayNumber === null || isKpiNumber(value.displayNumber)) &&
  kpiStatuses.includes(value.status as never) &&
  typeof value.unit === 'string' &&
  typeof value.id === 'string' &&
  typeof value.lastModified === 'string' &&
  Number.isFinite(Date.parse(value.lastModified)) &&
  typeof value.name === 'string' &&
  typeof value.note === 'string' &&
  isStringArray(value.noteLabels) &&
  Array.isArray(value.dimensions) &&
  value.dimensions.every((dimension) =>
    isRecord(dimension) &&
    typeof dimension.id === 'string' &&
    typeof dimension.name === 'string' &&
    isStringArray(dimension.options) &&
    (dimension.enumId === undefined || typeof dimension.enumId === 'string')
  ) &&
  Array.isArray(value.sources) &&
  value.sources.every(
    (source) =>
      isRecord(source) &&
      typeof source.id === 'string' &&
      typeof source.latex === 'string' &&
      ((source.type === 'dataField' && typeof source.dataSourceId === 'string' && typeof source.fieldId === 'string' && source.version === undefined) ||
        (source.type === 'kpi' && typeof source.kpiId === 'string') ||
        (source.type === 'lookup' && typeof source.lookupId === 'string') ||
        (source.type === 'variable' && typeof source.variableId === 'string') ||
        (source.type === 'custom' && typeof source.name === 'string'))
  ) &&
  isRecord(value.description) &&
  typeof value.description.overview === 'string' &&
  typeof value.description.formulaComment === 'string' &&
  Array.isArray(value.description.formulas) &&
  value.description.formulas.every(isCurrentFormulaGroup) &&
  isRecord(value.prerequisite) &&
  isStringArray(value.prerequisite.modules) &&
  isStringArray(value.prerequisite.kpis) &&
  typeof value.prerequisite.values === 'string' &&
  isCurrentSpatialScales(value.spatialScales) &&
  isStringArray(value.previousApplication) &&
  isStringArray(value.federalRequirement) &&
  isStringArray(value.performanceArea) &&
  Array.isArray(value.performanceAreasByUseCase) &&
  value.performanceAreasByUseCase.every(isCurrentUseCasePerformanceArea) &&
  Array.isArray(value.notesByUseCase) &&
  value.notesByUseCase.every(isCurrentUseCaseNote) &&
  Array.isArray(value.userGroupUseCases) &&
  value.userGroupUseCases.every(isCurrentUseCaseGroup);

const hasDuplicate = (values: string[]) => new Set(values).size !== values.length;

const isCurrentDataLibraryGroup = (value: unknown, itemCount: number): value is DataLibraryGroup =>
  isRecord(value) &&
  typeof value.id === 'string' &&
  typeof value.name === 'string' &&
  isStringArray(value.itemIds) &&
  typeof value.position === 'number' &&
  Number.isInteger(value.position) &&
  value.position >= 0 &&
  value.position <= itemCount;

const isCurrentKpiPoolConfig = (input: unknown): input is KpiPoolConfig => {
  if (
    !isRecord(input) ||
    input.schemaVersion !== CURRENT_SCHEMA_VERSION ||
    typeof input.title !== 'string' ||
    (input.updatedAt !== undefined && typeof input.updatedAt !== 'string') ||
    !isRecord(input.spatialScaleDefinitions) ||
    !Array.isArray(input.logic) ||
    !Array.isArray(input.noteLabels) ||
    !isRecord(input.enums) ||
    !Array.isArray(input.valueEnums) ||
    !Array.isArray(input.valueEnumGroups) ||
    !Array.isArray(input.dataSources) ||
    !Array.isArray(input.dataSourceGroups) ||
    !Array.isArray(input.tableRelations) ||
    !Array.isArray(input.lookups) ||
    !Array.isArray(input.lookupGroups) ||
    !Array.isArray(input.variables) ||
    !Array.isArray(input.variableGroups) ||
    !Array.isArray(input.kpis)
  ) {
    return false;
  }

  const noteLabels = input.noteLabels as unknown[];
  if (!noteLabels.every((label) => isRecord(label) && typeof label.id === 'string' && typeof label.name === 'string' && label.name.trim().length > 0)) {
    return false;
  }
  const typedNoteLabels = noteLabels as KpiNoteLabel[];
  if (hasDuplicate(typedNoteLabels.map((label) => label.id))) return false;
  const validNoteLabelIds = new Set(typedNoteLabels.map((label) => label.id));

  const enums = input.enums as Record<string, unknown>;
  if (!enumCategoryKeys.every((category) => Array.isArray(enums[category]) && (enums[category] as unknown[]).every(isCurrentEnumOption))) {
    return false;
  }

  const typedEnums = enums as EnumDefinitions;
  const dataSources = input.dataSources as unknown[];
  if (
    !dataSources.every(
      (source) =>
        isRecord(source) &&
        typeof source.id === 'string' &&
        typeof source.name === 'string' &&
        isSpatialUnit(source.spatialUnit) &&
        (source.customUnit === undefined || typeof source.customUnit === 'string') &&
        (source.primaryKeyFieldId === undefined || typeof source.primaryKeyFieldId === 'string') &&
        Array.isArray(source.fields) &&
        Array.isArray(source.fieldGroups) &&
        source.fieldGroups.every(
          (group) =>
            isRecord(group) &&
            typeof group.id === 'string' &&
            Array.isArray(group.dimensions) &&
            group.dimensions.every((dimension) =>
              isRecord(dimension) &&
              typeof dimension.id === 'string' &&
              typeof dimension.name === 'string' &&
              isStringArray(dimension.options) &&
              (dimension.enumId === undefined || typeof dimension.enumId === 'string')
            ) &&
            isStringArray(group.fieldIds) &&
            typeof group.position === 'number' &&
            Number.isInteger(group.position) &&
            group.position >= 0 &&
            group.position <= (source.fields as unknown[]).length
        ) &&
        source.fields.every(
          (field) =>
            isRecord(field) &&
            typeof field.id === 'string' &&
            typeof field.name === 'string' &&
            sourceStatuses.some((status) => status === field.status) &&
            typeof field.meaning === 'string' &&
            typeof field.details === 'string' &&
            dataSourceFieldTypes.some((type) => type === field.dataType) &&
            (field.dataType === 'collection'
              ? dataSourceCollectionItemTypes.some((type) => type === field.collectionItemType)
              : field.collectionItemType === undefined) &&
            typeof field.valueUnit === 'string' &&
            isStringArray(field.options) &&
            (field.enumId === undefined || (
              typeof field.enumId === 'string' &&
              (field.dataType === 'enum' || (field.dataType === 'collection' && field.collectionItemType === 'enum'))
            )) &&
            (field.dataType === 'number' || (field.dataType === 'collection' && field.collectionItemType === 'number') || !field.valueUnit) &&
            (field.generatedRelationId === undefined || typeof field.generatedRelationId === 'string') &&
            (field.generatedRelationRole === undefined ||
              field.generatedRelationRole === 'oneCollection' ||
              field.generatedRelationRole === 'manyForeignKey' ||
              field.generatedRelationRole === 'sourceCollection' ||
              field.generatedRelationRole === 'targetCollection' ||
              field.generatedRelationRole === 'secondaryForeignKey' ||
              field.generatedRelationRole === 'principalForeignKey')
        )
    )
  ) {
    return false;
  }
  const lookups = input.lookups as unknown[];
  if (
    !lookups.every((lookup) =>
      isRecord(lookup) &&
      typeof lookup.id === 'string' &&
      typeof lookup.outputName === 'string' &&
      typeof lookup.outputExplanation === 'string' &&
      lookupValueTypes.some((valueType) => valueType === lookup.outputValueType) &&
      isStringArray(lookup.outputOptions) &&
      (lookup.outputEnumId === undefined || typeof lookup.outputEnumId === 'string') &&
      typeof lookup.text === 'string' &&
      Array.isArray(lookup.inputs) &&
      lookup.inputs.every((entry) =>
        isRecord(entry) &&
        typeof entry.id === 'string' &&
        typeof entry.representation === 'string' &&
        typeof entry.explanation === 'string' &&
        lookupValueTypes.some((valueType) => valueType === entry.valueType) &&
        isStringArray(entry.options) &&
        (entry.enumId === undefined || typeof entry.enumId === 'string')
      )
    )
  ) {
    return false;
  }
  const variables = input.variables as unknown[];
  if (
    !variables.every((variable) =>
      isRecord(variable) &&
      typeof variable.id === 'string' &&
      typeof variable.name === 'string' &&
      typeof variable.explanation === 'string' &&
      typeof variable.defaultValue === 'string' &&
      typeof variable.unit === 'string'
    )
  ) {
    return false;
  }
  const currentValueEnums = input.valueEnums as unknown[];
  if (!currentValueEnums.every((valueEnum) =>
    isRecord(valueEnum) &&
    typeof valueEnum.id === 'string' &&
    typeof valueEnum.name === 'string' &&
    isStringArray(valueEnum.options) &&
    (valueEnum.notes === undefined || typeof valueEnum.notes === 'string')
  )) {
    return false;
  }
  const typedValueEnums = input.valueEnums as ValueEnumDefinition[];
  if (hasDuplicate(typedValueEnums.map((valueEnum) => valueEnum.id))) return false;
  const validValueEnumIds = new Set(typedValueEnums.map((valueEnum) => valueEnum.id));
  const valueEnumById = new Map(typedValueEnums.map((valueEnum) => [valueEnum.id, valueEnum]));
  const currentValueEnumGroups = input.valueEnumGroups as DataLibraryGroup[];
  const groupedValueEnumIds = currentValueEnumGroups.flatMap((group) => group.itemIds);
  if (
    !currentValueEnumGroups.every((group) => isCurrentDataLibraryGroup(group, typedValueEnums.length)) ||
    hasDuplicate(currentValueEnumGroups.map((group) => group.id)) ||
    hasDuplicate(groupedValueEnumIds) ||
    currentValueEnumGroups.some((group) => !group.itemIds.every((id) => validValueEnumIds.has(id)))
  ) return false;
  const enumIdSets = Object.fromEntries(
    enumCategoryKeys.map((category) => [category, new Set(typedEnums[category].map((option) => option.id))])
  ) as Record<EnumCategoryKey, Set<string>>;
  if (enumCategoryKeys.some((category) => hasDuplicate(typedEnums[category].map((option) => option.id)))) {
    return false;
  }

  const validUserGroups = enumIdSets.userGroup;
  const validUseCases = enumIdSets.useCase;
  const validPerformanceAreas = enumIdSets.performanceArea;
  const useCaseOwner = new Map(typedEnums.useCase.map((option) => [option.id, option.userGroup]));
  const performanceAreaOwner = new Map(typedEnums.performanceArea.map((option) => [option.id, option.useCase]));
  if (typedEnums.useCase.some((option) => !option.userGroup || !validUserGroups.has(option.userGroup))) {
    return false;
  }
  if (typedEnums.performanceArea.some((option) => !option.useCase || !validUseCases.has(option.useCase))) {
    return false;
  }

  if (
    input.defaultFocus !== undefined &&
    (!isRecord(input.defaultFocus) ||
      typeof input.defaultFocus.userGroup !== 'string' ||
      typeof input.defaultFocus.useCase !== 'string' ||
      useCaseOwner.get(input.defaultFocus.useCase) !== input.defaultFocus.userGroup)
  ) {
    return false;
  }

  if (!input.kpis.every(isCurrentKpiMetricShape)) {
    return false;
  }

  const kpiIds = input.kpis.map((kpi) => kpi.id);
  if (!hasUniqueKpiNumbers(input.kpis)) return false;
  if (hasDuplicate(kpiIds)) {
    return false;
  }
  const validKpis = new Set(kpiIds);
  const currentLookups = input.lookups as LookupDefinition[];
  if (
    hasDuplicate(currentLookups.map((lookup) => lookup.id)) ||
    currentLookups.some((lookup) => hasDuplicate(lookup.inputs.map((entry) => entry.id)))
  ) {
    return false;
  }
  const validLookups = new Set(currentLookups.map((lookup) => lookup.id));
  const currentLookupGroups = input.lookupGroups as DataLibraryGroup[];
  const groupedLookupIds = currentLookupGroups.flatMap((group) => group.itemIds);
  if (
    !currentLookupGroups.every((group) => isCurrentDataLibraryGroup(group, currentLookups.length)) ||
    hasDuplicate(currentLookupGroups.map((group) => group.id)) ||
    hasDuplicate(groupedLookupIds) ||
    currentLookupGroups.some((group) => !group.itemIds.every((id) => validLookups.has(id)))
  ) {
    return false;
  }
  const currentVariables = input.variables as VariableDefinition[];
  if (hasDuplicate(currentVariables.map((variable) => variable.id))) {
    return false;
  }
  const validVariables = new Set(currentVariables.map((variable) => variable.id));
  const currentVariableGroups = input.variableGroups as DataLibraryGroup[];
  const groupedVariableIds = currentVariableGroups.flatMap((group) => group.itemIds);
  if (
    !currentVariableGroups.every((group) => isCurrentDataLibraryGroup(group, currentVariables.length)) ||
    hasDuplicate(currentVariableGroups.map((group) => group.id)) ||
    hasDuplicate(groupedVariableIds) ||
    currentVariableGroups.some((group) => !group.itemIds.every((id) => validVariables.has(id)))
  ) {
    return false;
  }
  const currentDataSources = input.dataSources as DataSource[];
  const currentDataSourceGroups = input.dataSourceGroups as DataLibraryGroup[];
  const groupedDataSourceIds = currentDataSourceGroups.flatMap((group) => group.itemIds);
  const validDataSourceIds = new Set(currentDataSources.map((source) => source.id));
  if (
    !currentDataSourceGroups.every((group) => isCurrentDataLibraryGroup(group, currentDataSources.length) && tableSourceCategories.includes(group.category!)) ||
    hasDuplicate(currentDataSourceGroups.map((group) => group.id)) ||
    hasDuplicate(groupedDataSourceIds) ||
    currentDataSourceGroups.some((group) => !group.itemIds.every((id) => validDataSourceIds.has(id)))
  ) {
    return false;
  }
  const dataSourceById = new Map(currentDataSources.map((source) => [source.id, source]));
  if (
    currentDataSources.some((source) => {
      const fieldIds = new Set(source.fields.map((field) => field.id));
      const groupedFieldIds = source.fieldGroups.flatMap((group) => group.fieldIds);
      return !tableSourceCategories.includes(source.category!) || hasDuplicate(source.fields.map((field) => field.id)) ||
        source.fields.some((field) => field.enumId !== undefined && (
          !validValueEnumIds.has(field.enumId) ||
          JSON.stringify(field.options) !== JSON.stringify(valueEnumById.get(field.enumId)?.options)
        )) ||
        (source.primaryKeyFieldId !== undefined && (
          !fieldIds.has(source.primaryKeyFieldId) ||
          groupedFieldIds.includes(source.primaryKeyFieldId) ||
          source.fields.find((field) => field.id === source.primaryKeyFieldId)?.dataType !== 'id'
        )) ||
        hasDuplicate(source.fieldGroups.map((group) => group.id)) ||
        hasDuplicate(groupedFieldIds) ||
        source.fieldGroups.some((group) =>
          !group.fieldIds.every((fieldId) => fieldIds.has(fieldId)) ||
          hasDuplicate(group.dimensions.map((dimension) => dimension.id)) ||
          group.dimensions.some((dimension) => dimension.enumId !== undefined && (
            !validValueEnumIds.has(dimension.enumId) ||
            JSON.stringify(dimension.options) !== JSON.stringify(valueEnumById.get(dimension.enumId)?.options)
          )) ||
          group.dimensions.some((dimension) => hasDuplicate(dimension.options.map((option) => option.toLocaleLowerCase())))
        );
    })
  ) {
    return false;
  }

  const currentRelations = input.tableRelations as TableRelation[];
  const relationById = new Map(currentRelations.map((relation) => [relation.id, relation]));
  if (
    hasDuplicate(currentRelations.map((relation) => relation.id)) ||
    currentRelations.some((relation) => {
      const source = dataSourceById.get(relation.sourceDataSourceId);
      const target = dataSourceById.get(relation.targetDataSourceId);
      return !source || !target || source.id === target.id || !source.primaryKeyFieldId ||
        (relation.cardinality === 'oneToOne' && (relation.principalFieldExpanded !== undefined || relation.collapsedPrincipalField !== undefined)) ||
        (relation.principalFieldExpanded && !target.primaryKeyFieldId) ||
        (relation.cardinality !== 'oneToMany' && (!target.primaryKeyFieldId ||
          ![source.id, target.id].includes(relation.principalDataSourceId ?? '')));
    }) ||
    currentDataSources.some((source) => source.fields.some((field) => {
      if (!field.generatedRelationId) return false;
      const relation = relationById.get(field.generatedRelationId);
      if (!relation) return true;
      const role = relationFieldRole(relation, source.id);
      return !role || field.generatedRelationRole !== role ||
        field.dataType !== (relationFieldIsCollection(role) ? 'collection' : 'id');
    })) ||
    currentRelations.some((relation) => currentDataSources.some((source) => {
      const role = relationFieldRole(relation, source.id);
      return role && source.fields.filter((field) => field.generatedRelationId === relation.id && field.generatedRelationRole === role).length !== 1;
    }))
  ) {
    return false;
  }

  return input.kpis.every((kpi) => {
    if (
      hasDuplicate(kpi.dimensions.map((dimension) => dimension.id)) ||
      kpi.dimensions.some((dimension) => dimension.enumId !== undefined && (
        !validValueEnumIds.has(dimension.enumId) ||
        JSON.stringify(dimension.options) !== JSON.stringify(valueEnumById.get(dimension.enumId)?.options)
      )) ||
      kpi.dimensions.some((dimension) => hasDuplicate(dimension.options.map((option) => option.toLocaleLowerCase())))
    ) {
      return false;
    }
    const dataFieldKeys = kpi.sources.flatMap((source) => source.type === 'dataField'
      ? [`${source.dataSourceId}\u0000${source.fieldId}\u0000${source.scenarioSlot ?? ""}`]
      : []
    );
    const variableIds = kpi.sources.flatMap((source) => source.type === 'variable' ? [source.variableId] : []);
    if (hasDuplicate(dataFieldKeys) || hasDuplicate(variableIds)) return false;
    const validReferences =
      kpi.sources.every((source) =>
        source.type === 'dataField'
          ? (() => {
              const dataSource = dataSourceById.get(source.dataSourceId);
              if (!dataSource?.fields.some((field) => field.id === source.fieldId)) return false;
              return true;
            })()
          : source.type === 'kpi'
            ? source.kpiId !== kpi.id && validKpis.has(source.kpiId)
            : source.type === 'lookup'
              ? validLookups.has(source.lookupId)
            : source.type === 'variable'
              ? validVariables.has(source.variableId)
            : true
      ) &&
      currentLookups.every((lookup) =>
        (lookup.outputEnumId === undefined || (
          validValueEnumIds.has(lookup.outputEnumId) &&
          JSON.stringify(lookup.outputOptions) === JSON.stringify(valueEnumById.get(lookup.outputEnumId)?.options)
        )) &&
        lookup.inputs.every((entry) => entry.enumId === undefined || (
          validValueEnumIds.has(entry.enumId) &&
          JSON.stringify(entry.options) === JSON.stringify(valueEnumById.get(entry.enumId)?.options)
        ))
      ) &&
      kpi.prerequisite.modules.every((id) => enumIdSets.prerequisiteModule.has(id)) &&
      kpi.prerequisite.kpis.every((id) => id !== kpi.id && validKpis.has(id)) &&
      kpi.previousApplication.every((id) => enumIdSets.previousApplication.has(id)) &&
      kpi.federalRequirement.every((id) => enumIdSets.federalRequirement.has(id)) &&
      kpi.performanceArea.every((id) => validPerformanceAreas.has(id)) &&
      !hasDuplicate(kpi.noteLabels) &&
      kpi.noteLabels.every((id) => validNoteLabelIds.has(id)) &&
      kpi.userGroupUseCases.every(
        (entry) =>
          validUserGroups.has(entry.userGroup) &&
          entry.useCases.every((id) => validUseCases.has(id) && useCaseOwner.get(id) === entry.userGroup)
      ) &&
      kpi.performanceAreasByUseCase.every(
        (entry) =>
          validUseCases.has(entry.useCase) &&
          entry.performanceAreas.every((id) => performanceAreaOwner.get(id) === entry.useCase)
      ) &&
      kpi.notesByUseCase.every((entry) => validUseCases.has(entry.useCase));

    if (!validReferences) {
      return false;
    }

    const aggregate = new Set(kpi.performanceAreasByUseCase.flatMap((entry) => entry.performanceAreas));
    return kpi.performanceArea.every((id) => aggregate.has(id));
  });
};

const createId = (prefix: string) => {
  if (globalThis.crypto?.randomUUID) {
    return `${prefix}-${globalThis.crypto.randomUUID()}`;
  }

  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
};

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
};

const stringValue = (value: unknown): string => {
  return typeof value === 'string' ? value : value == null ? '' : String(value);
};

const latexIdentifier = (value: string) => value.replace(/\s+/g, '');
const legacyLatexIdentifier = (value: string) => value.trim().replace(/\s+/g, '\\ ');

const defaultDataFieldLatex = (fieldName: string, spatialUnit: string, dimensionNames: string[]) => {
  const field = latexIdentifier(fieldName);
  const subscript = [...dimensionNames.map(latexIdentifier).filter(Boolean), spatialUnit]
    .filter(Boolean)
    .join(',');
  return subscript ? `${field}_{${subscript}}` : field;
};

const defaultCollectionDataFieldLatex = (fieldName: string, spatialUnit: string, dimensionNames: string[]) => {
  const field = latexIdentifier(fieldName);
  const expression = `\\{${field}\\}`;
  const subscript = [...dimensionNames.map(latexIdentifier).filter(Boolean), spatialUnit]
    .filter(Boolean)
    .join(',');
  return subscript ? `${expression}_{${subscript}}` : expression;
};

const legacyDataFieldLatex = (fieldName: string, spatialUnit: string, dimensionName: string, option: string) => {
  const field = legacyLatexIdentifier(fieldName);
  const dimension = dimensionName.trim() ? legacyLatexIdentifier(`${dimensionName.trim()}=${option.trim()}`) : '';
  const subscript = [dimension, legacyLatexIdentifier(spatialUnit)].filter(Boolean).join(', ');
  return subscript ? `${field}_{${subscript}}` : field;
};

const booleanValue = (value: unknown): boolean => {
  return typeof value === 'boolean' ? value : false;
};

const normalizeKey = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '');

const categoryAliases: Record<EnumCategoryKey, string[]> = {
  prerequisiteModule: [
    'prerequisiteModule',
    'prerequisiteModules',
    'prerequisite module',
    'prerequisite modules',
    'module',
    'modules'
  ],
  userGroup: ['userGroup', 'userGroups', 'user group', 'user groups', 'audience', 'audiences'],
  previousApplication: ['previousApplication', 'previousApplications', 'previous application', 'previous applications'],
  federalRequirement: ['federalRequirement', 'federalRequirements', 'federal requirement', 'federal requirements'],
  performanceArea: ['performanceArea', 'performanceAreas', 'performance area', 'performance areas'],
  useCase: ['useCase', 'useCases', 'use case', 'use cases']
};

const readCategory = (source: Record<string, unknown>, category: EnumCategoryKey): unknown => {
  const normalizedEntries = new Map(Object.entries(source).map(([key, value]) => [normalizeKey(key), value]));
  for (const alias of categoryAliases[category]) {
    const found = normalizedEntries.get(normalizeKey(alias));
    if (found !== undefined) {
      return found;
    }
  }

  return source[category];
};

const ensureUniqueId = (rawId: unknown, prefix: string, usedIds: Set<string>, warnings: string[], context: string) => {
  let id = stringValue(rawId).trim();
  if (!id) {
    id = createId(prefix);
    warnings.push(`${context} was missing an id; generated ${id}.`);
  }

  if (usedIds.has(id)) {
    const original = id;
    id = createId(prefix);
    warnings.push(`${context} reused id ${original}; generated ${id}.`);
  }

  usedIds.add(id);
  return id;
};

const repairEnums = (rawConfig: Record<string, unknown>, warnings: string[]): EnumDefinitions => {
  const rawEnums = isRecord(rawConfig.enums) ? rawConfig.enums : {};
  if (!isRecord(rawConfig.enums)) {
    warnings.push('Missing or invalid domains object; initialized empty domain definitions.');
  }

  const enums = {} as EnumDefinitions;

  for (const category of enumCategoryKeys) {
    const rawOptions = readCategory(rawEnums, category);
    const options = Array.isArray(rawOptions) ? rawOptions : [];
    if (!Array.isArray(rawOptions)) {
      warnings.push(`Missing domain category ${category}; initialized it as an empty list.`);
    }

    const usedIds = new Set<string>();
    enums[category] = options.map((option, index): EnumOption => {
      if (typeof option === 'string') {
        const id = ensureUniqueId('', `enum-${category}`, usedIds, warnings, `${category} option "${option}"`);
        return { id, label: option };
      }

      if (isRecord(option)) {
        const label = stringValue(option.label ?? option.name ?? option.value).trim();
        const displayLabel = label || `Untitled option ${index + 1}`;
        if (!label) {
          warnings.push(`${category} option ${index + 1} was missing a label; named it "${displayLabel}".`);
        }

        return {
          id: ensureUniqueId(option.id, `enum-${category}`, usedIds, warnings, `${category} option "${displayLabel}"`),
          label: displayLabel,
          description: stringValue(option.description) || undefined,
          userGroup:
            category === 'useCase'
              ? stringValue(option.userGroup ?? option.userGroupId ?? option.group ?? option.groupId ?? option['User Group']).trim() ||
                undefined
              : undefined,
          useCase:
            category === 'performanceArea'
              ? stringValue(option.useCase ?? option.useCaseId ?? option.case ?? option.caseId ?? option['Use Case']).trim() ||
                undefined
              : undefined
        };
      }

      const label = `Untitled option ${index + 1}`;
      warnings.push(`${category} option ${index + 1} was not readable; initialized it as "${label}".`);
      return {
        id: ensureUniqueId('', `enum-${category}`, usedIds, warnings, `${category} option "${label}"`),
        label
      };
    });
  }

  return enums;
};

const enumLabelLookup = (enums: EnumDefinitions, category: EnumCategoryKey) => {
  const lookup = new Map<string, string>();
  for (const option of enums[category]) {
    lookup.set(option.id, option.id);
    lookup.set(normalizeKey(option.label), option.id);
  }
  return lookup;
};

const repairEnumReferences = (
  rawValue: unknown,
  category: EnumCategoryKey,
  enums: EnumDefinitions,
  warnings: string[],
  kpiName: string
) => {
  const rawList = Array.isArray(rawValue) ? rawValue : [];
  if (rawValue !== undefined && !Array.isArray(rawValue)) {
    warnings.push(`${kpiName}: ${category} was not a list; cleared it.`);
  }

  const lookup = enumLabelLookup(enums, category);
  const repaired = new Set<string>();

  for (const value of rawList) {
    const reference = stringValue(value).trim();
    if (!reference) {
      continue;
    }

    const matchedId = lookup.get(reference) ?? lookup.get(normalizeKey(reference));
    if (matchedId) {
      repaired.add(matchedId);
    } else {
      warnings.push(`${kpiName}: ${category} reference "${reference}" did not match a domain option and was removed.`);
    }
  }

  return [...repaired];
};

const repairPerformanceAreaReferencesForUseCase = (
  rawValue: unknown,
  useCase: string,
  enums: EnumDefinitions,
  warnings: string[],
  kpiName: string
) => {
  const hasScopedDefinitions = enums.performanceArea.some((option) => option.useCase);
  if (!hasScopedDefinitions) {
    return repairEnumReferences(rawValue, 'performanceArea', enums, warnings, kpiName);
  }

  const rawList = Array.isArray(rawValue) ? rawValue : [];
  if (rawValue !== undefined && !Array.isArray(rawValue)) {
    warnings.push(`${kpiName}: performanceArea was not a list; cleared it.`);
  }

  const scopedOptions = enums.performanceArea.filter((option) => option.useCase === useCase);
  const repaired = new Set<string>();

  for (const value of rawList) {
    const reference = stringValue(value).trim();
    if (!reference) {
      continue;
    }

    const normalizedReference = normalizeKey(reference);
    const matched = scopedOptions.find(
      (option) => option.id === reference || normalizeKey(option.label) === normalizedReference
    );
    if (matched) {
      repaired.add(matched.id);
    } else {
      warnings.push(
        `${kpiName}: performanceArea reference "${reference}" did not match a domain option for this use case and was removed.`
      );
    }
  }

  return [...repaired];
};

const splitCommaList = (value: string) =>
  value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

const ensureEnumOptionByLabel = (
  enums: EnumDefinitions,
  category: EnumCategoryKey,
  label: string,
  warnings: string[],
  context: string
) => {
  const normalizedLabel = normalizeKey(label);
  const existing = enums[category].find((option) => option.id === label || normalizeKey(option.label) === normalizedLabel);
  if (existing) {
    return existing.id;
  }

  const usedIds = new Set(enums[category].map((option) => option.id));
  let id = createId(`enum-${category}`);
  while (usedIds.has(id)) {
    id = createId(`enum-${category}`);
  }

  enums[category] = [...enums[category], { id, label }];
  warnings.push(`${context}: added ${category} domain option "${label}".`);
  return id;
};

const readPrerequisiteModuleValue = (prerequisite: Record<string, unknown>) =>
  prerequisite.modules ??
  prerequisite.Modules ??
  prerequisite.moduleIds ??
  prerequisite.module ??
  prerequisite.Module ??
  prerequisite.prerequisiteModule ??
  prerequisite.prerequisiteModules ??
  prerequisite['Prerequisite module'] ??
  prerequisite['Prerequisite modules'];

const readPrerequisiteKpiValue = (prerequisite: Record<string, unknown>) =>
  prerequisite.kpis ??
  prerequisite.KPIs ??
  prerequisite.kpiIds ??
  prerequisite.prerequisiteKpis ??
  prerequisite.prerequisiteKPIs ??
  prerequisite.prerequisiteKpi ??
  prerequisite.prerequisiteKPI ??
  prerequisite['Prerequisite KPI'] ??
  prerequisite['Prerequisite KPIs'];

const repairPrerequisiteModules = (
  rawValue: unknown,
  enums: EnumDefinitions,
  warnings: string[],
  kpiName: string
) => {
  const rawReferences = Array.isArray(rawValue)
    ? rawValue.flatMap((entry) => splitCommaList(stringValue(entry)))
    : typeof rawValue === 'string'
      ? splitCommaList(rawValue)
      : rawValue == null
        ? []
        : [stringValue(rawValue).trim()].filter(Boolean);

  if (rawValue !== undefined && rawValue !== null && !Array.isArray(rawValue) && typeof rawValue !== 'string') {
    warnings.push(`${kpiName}: prerequisite module was not a list or string; converted it to text before matching domain options.`);
  }

  const repaired = new Set<string>();
  for (const reference of rawReferences) {
    const id = ensureEnumOptionByLabel(enums, 'prerequisiteModule', reference, warnings, kpiName);
    repaired.add(id);
  }

  return [...repaired];
};

const repairPrerequisiteKpis = (rawValue: unknown, warnings: string[], kpiName: string) => {
  if (rawValue == null) {
    return [];
  }

  if (!Array.isArray(rawValue)) {
    warnings.push(`${kpiName}: prerequisite KPI references were not a list; cleared them.`);
    return [];
  }

  return [...new Set(rawValue.map((value) => stringValue(value).trim()).filter(Boolean))];
};

const readUserGroupUseCaseValue = (record: Record<string, unknown>) =>
  record.userGroupUseCases ??
  record.userGroupsUseCases ??
  record.useCasesByUserGroup ??
  record.useCaseByUserGroup ??
  record['User Group Use Cases'] ??
  record['Use Cases by User Group'];

const repairUserGroupReferences = (
  rawValue: unknown,
  enums: EnumDefinitions,
  warnings: string[],
  kpiName: string
) => {
  const rawList = Array.isArray(rawValue)
    ? rawValue
    : typeof rawValue === 'string'
      ? splitCommaList(rawValue)
      : rawValue == null
        ? []
        : [rawValue];

  if (rawValue !== undefined && rawValue !== null && !Array.isArray(rawValue) && typeof rawValue !== 'string') {
    warnings.push(`${kpiName}: userGroup was not a list or string; converted it to text before matching domain options.`);
  }

  const lookup = enumLabelLookup(enums, 'userGroup');
  const repaired = new Set<string>();
  for (const value of rawList) {
    const reference = stringValue(value).trim();
    if (!reference) {
      continue;
    }

    const matchedId = lookup.get(reference) ?? lookup.get(normalizeKey(reference));
    if (matchedId) {
      repaired.add(matchedId);
    } else {
      warnings.push(`${kpiName}: userGroup reference "${reference}" did not match a domain option and was removed.`);
    }
  }

  return [...repaired];
};

const normalizeUseCaseGroups = (items: KpiUserGroupUseCase[]) => {
  const grouped = new Map<string, Set<string>>();
  for (const item of items) {
    if (!item.userGroup) {
      continue;
    }

    const group = grouped.get(item.userGroup) ?? new Set<string>();
    for (const useCase of item.useCases) {
      if (useCase) {
        group.add(useCase);
      }
    }
    grouped.set(item.userGroup, group);
  }

  return [...grouped.entries()].map(([userGroup, useCases]) => ({
    userGroup,
    useCases: [...useCases]
  }));
};

const normalizeUseCasePerformanceAreas = (items: KpiUseCasePerformanceArea[]) => {
  const grouped = new Map<string, Set<string>>();
  for (const item of items) {
    if (!item.useCase) {
      continue;
    }

    const areas = grouped.get(item.useCase) ?? new Set<string>();
    for (const performanceArea of item.performanceAreas) {
      if (performanceArea) {
        areas.add(performanceArea);
      }
    }
    grouped.set(item.useCase, areas);
  }

  return [...grouped.entries()].map(([useCase, performanceAreas]) => ({
    useCase,
    performanceAreas: [...performanceAreas]
  }));
};

const hasScopedPerformanceAreaDefinitions = (rawConfig: Record<string, unknown>) => {
  const rawEnums = isRecord(rawConfig.enums) ? rawConfig.enums : {};
  const rawOptions = readCategory(rawEnums, 'performanceArea');
  if (!Array.isArray(rawOptions)) {
    return false;
  }

  return rawOptions.some(
    (option) =>
      isRecord(option) &&
      stringValue(option.useCase ?? option.useCaseId ?? option.case ?? option.caseId ?? option['Use Case']).trim()
  );
};

const isLegacyPerformanceAreaSchema = (rawConfig: Record<string, unknown>) => {
  const schemaVersion = Number(rawConfig.schemaVersion);
  return (!Number.isFinite(schemaVersion) || schemaVersion < 8) && !hasScopedPerformanceAreaDefinitions(rawConfig);
};

const repairUserGroupUseCases = (
  record: Record<string, unknown>,
  enums: EnumDefinitions,
  warnings: string[],
  kpiName: string
) => {
  const rawGrouped = readUserGroupUseCaseValue(record);

  if (Array.isArray(rawGrouped)) {
    const repaired = rawGrouped.flatMap((item, index): KpiUserGroupUseCase[] => {
      if (!isRecord(item)) {
        warnings.push(`${kpiName}: userGroupUseCases item ${index + 1} was not an object and was removed.`);
        return [];
      }

      const rawUserGroup =
        item.userGroup ?? item.userGroupId ?? item.group ?? item.groupId ?? item.label ?? item['User Group'];
      const userGroups = repairUserGroupReferences(rawUserGroup == null ? [] : [rawUserGroup], enums, warnings, kpiName);
      if (userGroups.length === 0) {
        warnings.push(`${kpiName}: userGroupUseCases item ${index + 1} had no valid user group and was removed.`);
        return [];
      }

      return userGroups.map((userGroup) => ({
        userGroup,
        useCases: repairEnumReferences(item.useCases ?? item.useCase ?? item['Use Cases'], 'useCase', enums, warnings, kpiName)
      }));
    });

    return normalizeUseCaseGroups(repaired);
  }

  if (rawGrouped !== undefined) {
    warnings.push(`${kpiName}: userGroupUseCases was not a list; migrated legacy userGroup/useCase fields where possible.`);
  }

  const legacyUseCases = repairEnumReferences(readCategory(record, 'useCase'), 'useCase', enums, warnings, kpiName);
  const legacyUserGroups = repairUserGroupReferences(readCategory(record, 'userGroup'), enums, warnings, kpiName);
  if (legacyUseCases.length === 0 && legacyUserGroups.length === 0) {
    return [];
  }

  const userGroups =
    legacyUserGroups.length > 0
      ? legacyUserGroups
      : [ensureEnumOptionByLabel(enums, 'userGroup', 'Unspecified User Group', warnings, kpiName)];

  return normalizeUseCaseGroups(
    userGroups.map((userGroup) => ({
      userGroup,
      useCases: legacyUseCases
    }))
  );
};

const readPerformanceAreasByUseCaseValue = (record: Record<string, unknown>) =>
  record.performanceAreasByUseCase ??
  record.performanceAreaByUseCase ??
  record.performanceAreasByUseCases ??
  record['Performance Areas by Use Case'] ??
  record['Performance Area by Use Case'];

const repairPerformanceAreasByUseCase = (
  record: Record<string, unknown>,
  enums: EnumDefinitions,
  warnings: string[],
  kpiName: string
) => {
  const rawScoped = readPerformanceAreasByUseCaseValue(record);
  if (!Array.isArray(rawScoped)) {
    if (rawScoped !== undefined) {
      warnings.push(`${kpiName}: performanceAreasByUseCase was not a list; migrated legacy performanceArea where possible.`);
    }
    return [];
  }

  const repaired = rawScoped.flatMap((item, index): KpiUseCasePerformanceArea[] => {
    if (!isRecord(item)) {
      warnings.push(`${kpiName}: performanceAreasByUseCase item ${index + 1} was not an object and was removed.`);
      return [];
    }

    const rawUseCase = item.useCase ?? item.useCaseId ?? item.useCases ?? item['Use Case'];
    const useCases = repairEnumReferences(
      Array.isArray(rawUseCase) ? rawUseCase : rawUseCase == null ? [] : [rawUseCase],
      'useCase',
      enums,
      warnings,
      kpiName
    );
    if (useCases.length === 0) {
      warnings.push(`${kpiName}: performanceAreasByUseCase item ${index + 1} had no valid use case and was removed.`);
      return [];
    }

    const rawPerformanceAreas = item.performanceAreas ?? item.performanceArea ?? item['Performance Areas'];

    return useCases.map((useCase) => ({
      useCase,
      performanceAreas: repairPerformanceAreaReferencesForUseCase(rawPerformanceAreas, useCase, enums, warnings, kpiName)
    }));
  });

  return normalizeUseCasePerformanceAreas(repaired);
};

const readNotesByUseCaseValue = (record: Record<string, unknown>) =>
  record.notesByUseCase ??
  record.noteByUseCase ??
  record.useCaseNotes ??
  record.useCaseNote ??
  record.notes ??
  record['Notes by Use Case'] ??
  record['Use Case Notes'];

const normalizeUseCaseNotes = (items: KpiUseCaseNote[]) => {
  const grouped = new Map<string, string>();
  for (const item of items) {
    if (!item.useCase) {
      continue;
    }

    const note = item.note.trim();
    if (!note) {
      continue;
    }

    const existing = grouped.get(item.useCase);
    grouped.set(item.useCase, existing ? `${existing}\n${note}` : note);
  }

  return [...grouped.entries()].map(([useCase, note]) => ({
    useCase,
    note
  }));
};

const repairNotesByUseCase = (
  record: Record<string, unknown>,
  enums: EnumDefinitions,
  warnings: string[],
  kpiName: string
) => {
  const rawScoped = readNotesByUseCaseValue(record);
  if (rawScoped == null) {
    return [];
  }

  if (!Array.isArray(rawScoped)) {
    warnings.push(`${kpiName}: notesByUseCase was not a list and was cleared.`);
    return [];
  }

  const repaired = rawScoped.flatMap((item, index): KpiUseCaseNote[] => {
    if (!isRecord(item)) {
      warnings.push(`${kpiName}: notesByUseCase item ${index + 1} was not an object and was removed.`);
      return [];
    }

    const rawUseCase = item.useCase ?? item.useCaseId ?? item.useCases ?? item['Use Case'];
    const useCases = repairEnumReferences(
      Array.isArray(rawUseCase) ? rawUseCase : rawUseCase == null ? [] : [rawUseCase],
      'useCase',
      enums,
      warnings,
      kpiName
    );
    if (useCases.length === 0) {
      warnings.push(`${kpiName}: notesByUseCase item ${index + 1} had no valid use case and was removed.`);
      return [];
    }

    const note = stringValue(item.note ?? item.notes ?? item.text ?? item.value ?? item['Note']).trim();
    if (!note) {
      return [];
    }

    return useCases.map((useCase) => ({
      useCase,
      note
    }));
  });

  return normalizeUseCaseNotes(repaired);
};

const repairUseCaseOwnership = (enums: EnumDefinitions, kpis: KpiMetric[], warnings: string[], legacyPerformanceAreas: boolean) => {
  const nextEnums: EnumDefinitions = {
    ...enums,
    useCase: []
  };
  const validUserGroups = new Set(enums.userGroup.map((option) => option.id));
  const useCaseById = new Map(enums.useCase.map((option) => [option.id, option]));
  const usedUseCaseIds = new Set<string>();
  const claimedUnscopedIds = new Set<string>();
  const scopedByKey = new Map<string, EnumOption>();

  const ensureUnspecifiedUserGroup = () => {
    const existing = enums.userGroup.find((option) => normalizeKey(option.label) === normalizeKey('Unspecified User Group'));
    if (existing) {
      validUserGroups.add(existing.id);
      return existing.id;
    }

    const id = ensureEnumOptionByLabel(enums, 'userGroup', 'Unspecified User Group', warnings, 'Use Case migration');
    validUserGroups.add(id);
    nextEnums.userGroup = enums.userGroup;
    return id;
  };

  const addScopedOption = (option: EnumOption, userGroup: string, preserveId: boolean) => {
    const key = `${userGroup}\u0000${normalizeKey(option.label)}`;
    const existing = scopedByKey.get(key);
    if (existing) {
      return existing.id;
    }

    let id = preserveId ? option.id : createId('enum-useCase');
    while (usedUseCaseIds.has(id)) {
      id = createId('enum-useCase');
    }

    const scoped = {
      ...option,
      id,
      userGroup
    };
    nextEnums.useCase = [...nextEnums.useCase, scoped];
    scopedByKey.set(key, scoped);
    usedUseCaseIds.add(id);
    return id;
  };

  for (const option of enums.useCase) {
    if (option.userGroup && validUserGroups.has(option.userGroup)) {
      addScopedOption(option, option.userGroup, true);
    }
  }

  const resolveUseCaseForGroup = (useCaseId: string, userGroup: string, kpiName: string) => {
    const option = useCaseById.get(useCaseId);
    if (!option) {
      return undefined;
    }

    if (option.userGroup && validUserGroups.has(option.userGroup)) {
      if (option.userGroup === userGroup) {
        return addScopedOption(option, userGroup, true);
      }

      const clonedId = addScopedOption(option, userGroup, false);
      warnings.push(`${kpiName}: copied use case "${option.label}" for user group ownership.`);
      return clonedId;
    }

    if (!claimedUnscopedIds.has(option.id)) {
      claimedUnscopedIds.add(option.id);
      return addScopedOption(option, userGroup, true);
    }

    const clonedId = addScopedOption(option, userGroup, false);
    warnings.push(`${kpiName}: copied legacy use case "${option.label}" because it is used by multiple user groups.`);
    return clonedId;
  };

  const scopedKpis = kpis.map((kpi) => {
    const useCaseRetargets = new Map<string, Set<string>>();
    const userGroupUseCases = kpi.userGroupUseCases.map((entry) => {
      const useCases = entry.useCases
        .map((id) => {
          const scopedId = resolveUseCaseForGroup(id, entry.userGroup, kpi.name);
          if (scopedId) {
            const targets = useCaseRetargets.get(id) ?? new Set<string>();
            targets.add(scopedId);
            useCaseRetargets.set(id, targets);
          }
          return scopedId;
        })
        .filter(Boolean) as string[];
      return {
        ...entry,
        useCases: [...new Set(useCases)]
      };
    });

    const assignedUseCases = new Set(userGroupUseCases.flatMap((entry) => entry.useCases));
    const validUseCases = legacyPerformanceAreas ? assignedUseCases : new Set(nextEnums.useCase.map((option) => option.id));
    const scopedPerformanceAreas = kpi.performanceAreasByUseCase.length
      ? normalizeUseCasePerformanceAreas(
          kpi.performanceAreasByUseCase.flatMap((entry) => {
            const targets = useCaseRetargets.get(entry.useCase) ?? new Set([entry.useCase]);
            return [...targets]
              .filter((useCase) => validUseCases.has(useCase))
              .map((useCase) => ({
                useCase,
                performanceAreas: entry.performanceAreas
              }));
          })
        )
      : legacyPerformanceAreas
        ? normalizeUseCasePerformanceAreas(
            [...assignedUseCases].map((useCase) => ({
              useCase,
              performanceAreas: kpi.performanceArea
            }))
          )
        : [];

    const notesByUseCase = normalizeUseCaseNotes(
      kpi.notesByUseCase.flatMap((entry) => {
        const targets = useCaseRetargets.get(entry.useCase) ?? new Set([entry.useCase]);
        return [...targets]
          .filter((useCase) => validUseCases.has(useCase))
          .map((useCase) => ({
            useCase,
            note: entry.note
          }));
      })
    );

    return {
      ...kpi,
      userGroupUseCases,
      performanceAreasByUseCase: scopedPerformanceAreas,
      performanceArea: scopedPerformanceAreas.length || !legacyPerformanceAreas
        ? [...new Set(scopedPerformanceAreas.flatMap((entry) => entry.performanceAreas))]
        : kpi.performanceArea,
      notesByUseCase
    };
  });

  const unspecifiedUserGroup = () => ensureUnspecifiedUserGroup();
  for (const option of enums.useCase) {
    if (!usedUseCaseIds.has(option.id) && !claimedUnscopedIds.has(option.id)) {
      const userGroup = option.userGroup && validUserGroups.has(option.userGroup) ? option.userGroup : unspecifiedUserGroup();
      addScopedOption(option, userGroup, true);
    }
  }

  return {
    enums: nextEnums,
    kpis: scopedKpis
  };
};

const createOwnedPerformanceAreaId = (optionId: string, useCase: string, usedIds: Set<string>) => {
  const baseId = `${optionId}-${useCase}`;
  let id = baseId;
  let index = 2;
  while (usedIds.has(id)) {
    id = `${baseId}-${index}`;
    index += 1;
  }
  usedIds.add(id);
  return id;
};

const repairPerformanceAreaOwnership = (
  enums: EnumDefinitions,
  kpis: KpiMetric[],
  warnings: string[],
  legacyPerformanceAreas: boolean
) => {
  const nextEnums: EnumDefinitions = {
    ...enums,
    performanceArea: [...enums.performanceArea]
  };

  const hasPerformanceData =
    nextEnums.performanceArea.length > 0 ||
    kpis.some((kpi) => kpi.performanceArea.length > 0 || kpi.performanceAreasByUseCase.some((entry) => entry.performanceAreas.length > 0));

  if (legacyPerformanceAreas && hasPerformanceData && nextEnums.useCase.length === 0) {
    const userGroup = ensureEnumOptionByLabel(
      nextEnums,
      'userGroup',
      'Unspecified User Group',
      warnings,
      'Performance area migration'
    );
    const useCaseId = createId('enum-useCase');
    nextEnums.useCase = [
      {
        id: useCaseId,
        label: 'Unspecified Use Case',
        description: '',
        userGroup
      }
    ];
    warnings.push('Performance area migration: added an unspecified use case to own legacy performance area options.');
  }

  const validUseCases = new Set(nextEnums.useCase.map((option) => option.id));
  const usedIds = new Set<string>();
  const scopedOptions: EnumOption[] = [];
  const labelUseCaseLookup = new Map<string, string>();
  const optionById = new Map(nextEnums.performanceArea.map((option) => [option.id, option]));

  const keyFor = (label: string, useCase: string) => `${useCase}\u0000${label}`;
  const addScopedOption = (option: EnumOption, useCase: string, keepId: boolean) => {
    const key = keyFor(option.label, useCase);
    const existing = labelUseCaseLookup.get(key);
    if (existing) {
      return existing;
    }

    const id = keepId && !usedIds.has(option.id) ? option.id : createOwnedPerformanceAreaId(option.id || 'enum-performanceArea', useCase, usedIds);
    if (keepId) {
      usedIds.add(id);
    }

    scopedOptions.push({
      id,
      label: option.label,
      description: option.description,
      useCase
    });
    labelUseCaseLookup.set(key, id);
    return id;
  };

  for (const option of nextEnums.performanceArea) {
    if (option.useCase && validUseCases.has(option.useCase)) {
      addScopedOption(option, option.useCase, true);
    }
  }

  const scopedIdFor = (performanceAreaId: string, useCase: string, kpiName: string) => {
    const option = optionById.get(performanceAreaId);
    if (!option) {
      warnings.push(`${kpiName}: performanceArea reference "${performanceAreaId}" did not match a domain option and was removed.`);
      return undefined;
    }

    if (option.useCase && validUseCases.has(option.useCase) && option.useCase === useCase) {
      return labelUseCaseLookup.get(keyFor(option.label, useCase)) ?? addScopedOption(option, useCase, true);
    }

    if (!legacyPerformanceAreas) {
      return undefined;
    }

    return addScopedOption(option, useCase, false);
  };

  for (const option of nextEnums.performanceArea) {
    if (legacyPerformanceAreas && (!option.useCase || !validUseCases.has(option.useCase))) {
      for (const useCase of validUseCases) {
        addScopedOption(option, useCase, false);
      }
    }
  }

  const scopedKpis = kpis.map((kpi) => {
    const validPerformanceAreasByUseCase = kpi.performanceAreasByUseCase
      .filter((entry) => validUseCases.has(entry.useCase))
      .map((entry) => ({
        useCase: entry.useCase,
        performanceAreas: [
          ...new Set(
            entry.performanceAreas
              .map((performanceArea) => scopedIdFor(performanceArea, entry.useCase, kpi.name))
              .filter(Boolean) as string[]
          )
        ]
      }));

    const performanceAreasByUseCase = validPerformanceAreasByUseCase.length
      ? validPerformanceAreasByUseCase
      : legacyPerformanceAreas
        ? [...validUseCases].map((useCase) => ({
            useCase,
            performanceAreas: [
              ...new Set(
                kpi.performanceArea
                  .map((performanceArea) => scopedIdFor(performanceArea, useCase, kpi.name))
                  .filter(Boolean) as string[]
              )
            ]
          }))
        : [];

    return {
      ...kpi,
      performanceAreasByUseCase,
      performanceArea: [...new Set(performanceAreasByUseCase.flatMap((entry) => entry.performanceAreas))]
    };
  });

  return {
    enums: {
      ...nextEnums,
      performanceArea: scopedOptions
    },
    kpis: scopedKpis
  };
};

const emptyScale = (): SpatialScaleConfig => ({
  applicable: false,
  isBasicUnit: false,
  aggregationMethod: '',
  formula: '',
  leftExpression: '',
  rightExpression: ''
});

const replaceLegacyGridTerminology = (value: string) =>
  value.replace(/\bgrids?\b/gi, (match) => {
    const replacement = match.toLowerCase() === 'grids' ? 'cells' : 'cell';
    if (match === match.toUpperCase()) return replacement.toUpperCase();
    if (match[0] === match[0].toUpperCase()) return `${replacement[0].toUpperCase()}${replacement.slice(1)}`;
    return replacement;
  });

const migrateLegacyGridTerminology = (value: unknown): unknown => {
  if (typeof value === 'string') return replaceLegacyGridTerminology(value);
  if (Array.isArray(value)) return value.map(migrateLegacyGridTerminology);
  if (!isRecord(value)) return value;

  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      replaceLegacyGridTerminology(key),
      migrateLegacyGridTerminology(entry)
    ])
  );
};

const CELL_TERMINOLOGY_SCHEMA_VERSION = 22;

const repairSpatialScales = (rawValue: unknown, warnings: string[], kpiName: string): KpiMetric['spatialScales'] => {
  const rawScales = isRecord(rawValue) ? rawValue : {};
  if (!isRecord(rawValue)) {
    warnings.push(`${kpiName}: spatialScales was missing or invalid; initialized empty spatial scale settings.`);
  }

  const repaired = {} as KpiMetric['spatialScales'];
  for (const scale of spatialScaleKeys) {
    const rawScale = isRecord(rawScales[scale]) ? rawScales[scale] : {};
    const importedFormula = stringValue(rawScale.formula ?? rawScale.aggregationFormula ?? rawScale.latex);
    const parsedFormula = splitFormula(importedFormula);
    const leftExpression = stringValue(rawScale.leftExpression) || parsedFormula.leftExpression;
    const rightExpression = stringValue(rawScale.rightExpression) || parsedFormula.rightExpression;
    const isBasicUnit = booleanValue(rawScale.isBasicUnit);
    repaired[scale] = {
      applicable: booleanValue(rawScale.applicable),
      isBasicUnit,
      ...(isRecord(rawScale.areaTransfer) ? { areaTransfer: repairAreaTransfer(rawScale.areaTransfer) } : {}),
      aggregationMethod: stringValue(rawScale.aggregationMethod ?? rawScale.explanation ?? rawScale.generalExplanation),
      formula: isBasicUnit ? '' : rightExpression,
      leftExpression: '',
      rightExpression: isBasicUnit ? '' : rightExpression
    };
  }

  return repaired;
};

const repairFormulaTerms = (rawTerms: unknown, warnings: string[], kpiName: string, formulaLabel: string) => {
  if (rawTerms == null) {
    return [];
  }

  if (!Array.isArray(rawTerms)) {
    warnings.push(`${kpiName}: ${formulaLabel} term explanations were not a list and were cleared.`);
    return [];
  }

  return rawTerms.flatMap((item, index) => {
    if (typeof item === 'string') {
      return [{ term: item, explanation: '' }];
    }

    if (!isRecord(item)) {
      warnings.push(`${kpiName}: ${formulaLabel} term explanation ${index + 1} was not readable and was removed.`);
      return [];
    }

    return [
      {
        term: stringValue(item.term ?? item.key ?? item.symbol ?? item.latex ?? item.LaTeX ?? item['Term']),
        explanation: stringValue(item.explanation ?? item.value ?? item.description ?? item['Explanation'])
      }
    ];
  });
};

const splitFormula = (formula: string) => {
  const equalsIndex = formula.indexOf('=');
  return equalsIndex < 0
    ? { leftExpression: '', rightExpression: formula }
    : {
        leftExpression: formula.slice(0, equalsIndex).trim(),
        rightExpression: formula.slice(equalsIndex + 1).trim()
      };
};

const repairFormulaItem = (item: unknown, index: number, warnings: string[], kpiName: string): KpiFormulaItem => {
  const label = `formula item ${index + 1}`;
  if (typeof item === 'string') {
    const sides = splitFormula(item);
    return {
      tag: `Formula ${index + 1}`,
      formula: item,
      ...sides,
      generalExplanation: '',
      terms: []
    };
  }

  if (!isRecord(item)) {
    warnings.push(`${kpiName}: ${label} was not readable; initialized it as a blank formula item.`);
    return {
      tag: `Formula ${index + 1}`,
      formula: '',
      leftExpression: '',
      rightExpression: '',
      generalExplanation: '',
      terms: []
    };
  }

  const tag = stringValue(item.tag ?? item.Tag ?? item.label ?? item.name).trim() || `Formula ${index + 1}`;
  const formula = stringValue(item.formula ?? item.Formula ?? item.latex ?? item.LaTeX);
  const fallbackSides = splitFormula(formula);
  const leftExpression = stringValue(item.leftExpression ?? item.left ?? item.lhs ?? item['Left Expression']) || fallbackSides.leftExpression;
  const rightExpression = stringValue(item.rightExpression ?? item.right ?? item.rhs ?? item['Right Expression']) || fallbackSides.rightExpression;
  return {
    tag,
    formula: leftExpression ? `${leftExpression} = ${rightExpression}` : rightExpression,
    leftExpression,
    rightExpression,
    generalExplanation: stringValue(
      item.generalExplanation ??
        item.general_expression ??
        item.expression ??
        item.Expression ??
        item.explanation ??
        item.Explanation ??
        item.formulaExplanation ??
        item['Formula explanation'] ??
        item['General Explanation']
    ),
    terms: repairFormulaTerms(
      item.terms ?? item.termExplanations ?? item.termWiseExplanations ?? item.variables ?? item['Term Explanations'],
      warnings,
      kpiName,
      tag
    )
  };
};

const repairFormulaGroups = (description: Record<string, unknown>, warnings: string[], kpiName: string): KpiFormulaGroup[] => {
  const rawItems =
    description.formulas ??
    description.Formulas ??
    description.formulaGroups ??
    description['Formula groups'] ??
    description.formulaItems ??
    description['Formula items'];

  if (Array.isArray(rawItems)) {
    const groups: KpiFormulaGroup[] = [];
    const looseItems: KpiFormulaItem[] = [];

    rawItems.forEach((item, index) => {
      if (isRecord(item) && Array.isArray(item.items ?? item.formulas ?? item.Formulas)) {
        const rawGroupItems = item.items ?? item.formulas ?? item.Formulas;
        groups.push({
          name: stringValue(item.name ?? item.groupName ?? item.label ?? item.title ?? item['Group Name']).trim(),
          items: (rawGroupItems as unknown[]).map((formulaItem, itemIndex) =>
            repairFormulaItem(formulaItem, itemIndex, warnings, kpiName)
          )
        });
        return;
      }

      looseItems.push(repairFormulaItem(item, index, warnings, kpiName));
    });

    if (looseItems.length > 0) {
      groups.unshift({
        name: 'Formula',
        items: looseItems
      });
    }

    return groups.filter((group) => group.name.trim() || group.items.length > 0);
  }

  if (rawItems !== undefined) {
    warnings.push(`${kpiName}: formulas was not a list; migrated legacy single formula fields where possible.`);
  }

  const legacyFormula = stringValue(description.formula ?? description.Formula).trim();
  const legacyExpression = stringValue(
    description.generalExplanation ??
      description.expression ??
      description.Expression ??
      description.formulaExplanation ??
      description['Formula explanation'] ??
      description.formula_explanation
  ).trim();
  const legacyTag = stringValue(description.formulaTag ?? description.tag ?? description.Tag).trim() || 'Formula';

  if (!legacyFormula && !legacyExpression) {
    return [];
  }

  return [
    {
      name: 'Formula',
      items: [
        {
          tag: legacyTag,
          formula: legacyFormula,
          ...splitFormula(legacyFormula),
          generalExplanation: legacyExpression,
          terms: []
        }
      ]
    }
  ];
};

const repairDefaultFocus = (rawConfig: Record<string, unknown>, enums: EnumDefinitions, warnings: string[]): KpiDefaultFocus | undefined => {
  const rawFocus = rawConfig.defaultFocus ?? rawConfig.focusMode ?? rawConfig.focus ?? rawConfig['Default Focus'];
  if (rawFocus == null) {
    return undefined;
  }

  if (!isRecord(rawFocus)) {
    warnings.push('Default focus was not an object and was cleared.');
    return undefined;
  }

  const userGroupReference = stringValue(rawFocus.userGroup ?? rawFocus.userGroupId ?? rawFocus.group ?? rawFocus['User Group']).trim();
  const useCaseReference = stringValue(rawFocus.useCase ?? rawFocus.useCaseId ?? rawFocus.case ?? rawFocus['Use Case']).trim();
  const userGroupLookup = enumLabelLookup(enums, 'userGroup');
  const useCaseLookup = enumLabelLookup(enums, 'useCase');
  const userGroup = userGroupLookup.get(userGroupReference) ?? userGroupLookup.get(normalizeKey(userGroupReference));
  const useCase = useCaseLookup.get(useCaseReference) ?? useCaseLookup.get(normalizeKey(useCaseReference));

  if (!userGroup || !useCase) {
    warnings.push('Default focus did not match existing user group/use case options and was cleared.');
    return undefined;
  }

  const validPair = enums.useCase.some((option) => option.id === useCase && option.userGroup === userGroup);
  if (!validPair) {
    warnings.push('Default focus use case does not belong to the selected user group and was cleared.');
    return undefined;
  }

  return { userGroup, useCase };
};

const normalizeDataSourceFieldType = (value: unknown, legacyUnit: string): DataSourceFieldType => {
  const normalized = normalizeKey(stringValue(value));
  const aliases: Record<string, DataSourceFieldType> = {
    id: 'id', identifier: 'id', key: 'id',
    number: 'number', numeric: 'number', integer: 'number', float: 'number', decimal: 'number',
    boolean: 'boolean', bool: 'boolean',
    text: 'text', string: 'text',
    enum: 'enum', enums: 'enum', enumeration: 'enum',
    collection: 'collection', array: 'collection', list: 'collection', set: 'collection'
  };
  if (aliases[normalized]) return aliases[normalized];
  const normalizedUnit = normalizeKey(legacyUnit);
  if (normalizedUnit === 'boolean' || normalizedUnit === 'bool') return 'boolean';
  if (normalizedUnit === 'id' || normalizedUnit === 'identifier') return 'id';
  return legacyUnit.trim() ? 'number' : 'text';
};

const repairDataSources = (rawValue: unknown, valueEnums: ValueEnumDefinition[], warnings: string[], spatialDefinitions = defaultSpatialScaleDefinitions(), legacyFlags = false): DataSource[] => {
  if (rawValue == null) {
    return [];
  }
  if (!Array.isArray(rawValue)) {
    warnings.push('Data sources were not a list and were initialized empty.');
    return [];
  }

  const usedSourceIds = new Set<string>();
  const valueEnumById = new Map(valueEnums.map((definition) => [definition.id, definition]));
  return rawValue.flatMap((rawSource, sourceIndex) => {
    if (!isRecord(rawSource)) {
      warnings.push(`Data source ${sourceIndex + 1} was not readable and was removed.`);
      return [];
    }
    const name = stringValue(rawSource.name ?? rawSource.Name).trim() || `Data source ${sourceIndex + 1}`;
    const id = ensureUniqueId(rawSource.id, 'source', usedSourceIds, warnings, `Data source "${name}"`);
    const rawFields = Array.isArray(rawSource.fields ?? rawSource.Fields) ? (rawSource.fields ?? rawSource.Fields) as unknown[] : [];
    const usedFieldIds = new Set<string>();
    const fields = rawFields.flatMap((rawField, fieldIndex): DataSourceField[] => {
      if (!isRecord(rawField)) {
        warnings.push(`${name}: field ${fieldIndex + 1} was not readable and was removed.`);
        return [];
      }
      const fieldName = stringValue(rawField.name ?? rawField.Name).trim() || `Field ${fieldIndex + 1}`;
      if (rawField.formulas != null && !Array.isArray(rawField.formulas)) {
        warnings.push(`${name}: ${fieldName}: formulae were not a list and were initialized empty.`);
      }
      const legacyUnit = stringValue(rawField.valueUnit ?? rawField.unit ?? rawField['Value Unit']);
      const dataType = normalizeDataSourceFieldType(rawField.dataType ?? rawField.fieldType ?? rawField.type, legacyUnit);
      const seenOptions = new Set<string>();
      const rawOptions = rawField.options ?? rawField.enumOptions;
      const options = (Array.isArray(rawOptions) ? rawOptions : stringValue(rawOptions).split(','))
        .map((option) => stringValue(option).trim())
        .filter((option) => {
          const normalizedOption = option.toLocaleLowerCase();
          if (!option || seenOptions.has(normalizedOption)) return false;
          seenOptions.add(normalizedOption);
          return true;
        });
      const generatedRelationId = stringValue(rawField.generatedRelationId).trim();
      const generatedRelationRole = rawField.generatedRelationRole === 'oneCollection' ||
        rawField.generatedRelationRole === 'manyForeignKey' ||
        rawField.generatedRelationRole === 'sourceCollection' ||
        rawField.generatedRelationRole === 'targetCollection' ||
        rawField.generatedRelationRole === 'secondaryForeignKey' ||
        rawField.generatedRelationRole === 'principalForeignKey'
        ? rawField.generatedRelationRole
        : undefined;
      const enumId = stringValue(rawField.enumId).trim();
      const valueEnum = valueEnumById.get(enumId);
      const rawCollectionItemType = stringValue(rawField.collectionItemType);
      const collectionItemType = dataType === 'collection'
        ? dataSourceCollectionItemTypes.find((type) => type === rawCollectionItemType) ??
          (valueEnum ? 'enum' : generatedRelationRole ? 'id' : 'number')
        : undefined;
      const applicableValueEnum = dataType === 'enum' || (dataType === 'collection' && collectionItemType === 'enum')
        ? valueEnum
        : undefined;
      return [{
        id: ensureUniqueId(rawField.id, 'field', usedFieldIds, warnings, `${name}: field "${fieldName}"`),
        name: fieldName,
        status: fieldStatus(rawField),
        meaning: stringValue(rawField.meaning ?? rawField.description ?? rawField.Meaning),
        details: stringValue(rawField.details ?? rawField.note ?? rawField.Details),
        preprocessingNeeded: Boolean(rawField.preprocessingNeeded) || (legacyFlags && Boolean(stringValue(rawField.details ?? rawField.note ?? rawField.Details).trim())),
        derived: typeof rawField.derived === 'boolean' ? rawField.derived : legacyFlags && Array.isArray(rawField.formulas) && rawField.formulas.some((item) => isRecord(item) && Boolean(stringValue(item.formula ?? item.rightExpression).trim())),
        potentiallyUnavailable: rawField.potentiallyUnavailable === true,
        potentiallyUnavailableNote: stringValue(rawField.potentiallyUnavailableNote),
        preferredLatex: stringValue(rawField.preferredLatex ?? rawField.preferredLaTex),
        sources: repairKpiSources(rawField.sources, warnings, `${name}: ${fieldName}`).filter((source): source is Exclude<KpiSourceItem, { type: 'kpi' }> => {
          if (source.type !== 'kpi') return true;
          warnings.push(`${name}: ${fieldName}: removed a KPI source; fields may only reference library inputs.`);
          return false;
        }),
        formulas: Array.isArray(rawField.formulas)
          ? rawField.formulas.map((item, index) => repairFormulaItem(item, index, warnings, `${name}: ${fieldName}`))
          : [],
        dataType,
        ...(collectionItemType ? { collectionItemType } : {}),
        valueUnit: dataType === 'number' || (dataType === 'collection' && collectionItemType === 'number') ? legacyUnit : '',
        options: applicableValueEnum ? [...applicableValueEnum.options] : options,
        ...(applicableValueEnum ? { enumId } : {}),
        ...(generatedRelationId ? { generatedRelationId } : {}),
        ...(generatedRelationRole ? { generatedRelationRole } : {})
      }];
    });
    const validFieldIds = new Set(fields.map((field) => field.id));
    const claimedFieldIds = new Set<string>();
    const usedGroupIds = new Set<string>();
    const rawGroups = Array.isArray(rawSource.fieldGroups) ? rawSource.fieldGroups : [];
    const fieldGroups = rawGroups.flatMap((rawGroup, groupIndex): DataSourceFieldGroup[] => {
      if (!isRecord(rawGroup)) return [];
      const fieldIds = (Array.isArray(rawGroup.fieldIds) ? rawGroup.fieldIds : [])
        .map((value) => stringValue(value))
        .filter((fieldId) => validFieldIds.has(fieldId) && !claimedFieldIds.has(fieldId));
      fieldIds.forEach((fieldId) => claimedFieldIds.add(fieldId));
      const rawDimensions = Array.isArray(rawGroup.dimensions)
        ? rawGroup.dimensions
        : [
            {
              name: rawGroup.dimensionName ?? rawGroup.versionName ?? rawGroup.name,
              options: rawGroup.dimensionOptions ?? rawGroup.versions
            }
          ];
      const usedDimensionIds = new Set<string>();
      const seenDimensionNames = new Set<string>();
      const dimensions = rawDimensions.flatMap((rawDimension, dimensionIndex) => {
        const dimensionRecord = isRecord(rawDimension) ? rawDimension : undefined;
        const enumId = stringValue(dimensionRecord?.enumId).trim();
        const valueEnum = valueEnumById.get(enumId);
        const dimensionName = stringValue(
          dimensionRecord?.name ?? dimensionRecord?.dimensionName ?? dimensionRecord?.label ?? rawDimension
        ).trim() || valueEnum?.name || `Dimension ${dimensionIndex + 1}`;
        const normalizedName = dimensionName.toLocaleLowerCase();
        if (!dimensionName || seenDimensionNames.has(normalizedName)) return [];
        seenDimensionNames.add(normalizedName);
        const rawOptions = dimensionRecord?.options ?? dimensionRecord?.dimensionOptions ?? dimensionRecord?.versions;
        const seenOptions = new Set<string>();
        const options = (Array.isArray(rawOptions) ? rawOptions : stringValue(rawOptions).split(','))
          .map((value) => stringValue(value).trim())
          .filter((option) => {
            const normalizedOption = option.toLocaleLowerCase();
            if (!option || seenOptions.has(normalizedOption)) return false;
            seenOptions.add(normalizedOption);
            return true;
          });
        return [{
          id: ensureUniqueId(
            dimensionRecord?.id,
            'dimension',
            usedDimensionIds,
            warnings,
            `${name}: field group ${groupIndex + 1}, dimension ${dimensionIndex + 1}`
          ),
          name: dimensionName,
          options: valueEnum ? [...valueEnum.options] : options,
          ...(valueEnum ? { enumId } : {})
        }];
      });
      return [{
        id: ensureUniqueId(rawGroup.id, 'field-group', usedGroupIds, warnings, `${name}: field group ${groupIndex + 1}`),
        dimensions,
        fieldIds,
        position: Math.max(0, Math.min(Number.isInteger(rawGroup.position) ? Number(rawGroup.position) : 0, fields.length))
      }];
    });
    const rawSpatialUnit = stringValue(rawSource.spatialUnit ?? rawSource.spatialScale ?? rawSource['Spatial Unit']).trim();
    const normalizedSpatialUnit = rawSpatialUnit.toLocaleLowerCase().replace(/[^a-z0-9]/g, '');
    const matchingScale = spatialScaleDefinitionKeys.find((scale) => rawSpatialUnit.toLocaleLowerCase() === spatialDefinitions[scale].name.toLocaleLowerCase()) ?? spatialScaleDefinitionKeys.find((scale) =>
      normalizedSpatialUnit === scale.toLocaleLowerCase() ||
      normalizedSpatialUnit === spatialDefinitions[scale].name.toLocaleLowerCase().replace(/[^a-z0-9]/g, '') ||
      (scale === 'cell' && ['grid', 'cell', 'cells', 'parcels'].includes(normalizedSpatialUnit))
    );
    const spatialUnit: SpatialUnit = rawSpatialUnit.toLocaleLowerCase() === 'point'
      ? 'Point'
      : matchingScale
        ? spatialDefinitions[matchingScale].name
        : '';
    if (rawSpatialUnit && !spatialUnit) {
      warnings.push(`${name}: unsupported spatial unit "${rawSpatialUnit}" was cleared.`);
    }
    return [{
      id,
      name,
      description: stringValue(rawSource.description),
      potentiallyUnavailable: rawSource.potentiallyUnavailable === true,
      potentiallyUnavailableNote: stringValue(rawSource.potentiallyUnavailableNote),
      category: tableSourceCategories.includes(rawSource.category as TableSourceCategory) ? rawSource.category as TableSourceCategory : 'Preprocessed Constants',
      spatialUnit,
      ...(matchingScale === 'link' && isLinkNetwork(rawSource.linkNetwork) ? { linkNetwork: rawSource.linkNetwork } : {}),
      ...(typeof rawSource.customUnit === 'string' ? { customUnit: rawSource.customUnit } : {}),
      primaryKeyFieldId: (() => {
        const candidate = stringValue(rawSource.primaryKeyFieldId).trim();
        const candidateField = fields.find((field) => field.id === candidate && field.dataType === 'id');
        if (candidateField && claimedFieldIds.has(candidate)) {
          warnings.push(`${name}: dimensioned field "${candidateField.name}" cannot be the primary key; the primary key was cleared.`);
          return undefined;
        }
        return candidateField ? candidate : undefined;
      })(),
      fields,
      fieldGroups
    }];
  });
};

const relationFieldBaseName = (value: string) => value.trim().replace(/[^\p{L}\p{N}_]+/gu, '') || 'Table';
const fallbackRelationKeyName = (source?: DataSource) => `${relationFieldBaseName(source?.name ?? 'Table')}ID`;
const collectionRelationFieldName = (keyName: string) => {
  const normalized = keyName.trim() || 'Table';
  return normalized.endsWith('s') ? normalized : `${normalized}s`;
};

const repairTableRelations = (rawValue: unknown, dataSources: DataSource[], warnings: string[]): TableRelation[] => {
  if (rawValue == null) return [];
  if (!Array.isArray(rawValue)) {
    warnings.push('Table relations were not a list and were initialized empty.');
    return [];
  }
  const sourceById = new Map(dataSources.map((source) => [source.id, source]));
  const usedIds = new Set<string>();
  const seenPairs = new Set<string>();
  return rawValue.flatMap((rawRelation, relationIndex): TableRelation[] => {
    if (!isRecord(rawRelation)) return [];
    const sourceDataSourceId = stringValue(rawRelation.sourceDataSourceId ?? rawRelation.sourceTableId ?? rawRelation.oneDataSourceId).trim();
    const targetDataSourceId = stringValue(rawRelation.targetDataSourceId ?? rawRelation.targetTableId ?? rawRelation.manyDataSourceId).trim();
    const source = sourceById.get(sourceDataSourceId);
    const target = sourceById.get(targetDataSourceId);
    const rawCardinality = rawRelation.cardinality ?? rawRelation.type;
    const cardinality: TableRelation['cardinality'] = rawCardinality === 'manyToMany'
      ? 'manyToMany'
      : rawCardinality === 'oneToMany'
        ? 'oneToMany'
        : 'oneToOne';
    if (!source || !target || source.id === target.id || !source.primaryKeyFieldId || (cardinality !== 'oneToMany' && !target.primaryKeyFieldId)) {
      warnings.push(`Table relation ${relationIndex + 1} did not connect compatible table keys and was removed.`);
      return [];
    }
    const pairKey = cardinality !== 'oneToMany'
      ? [source.id, target.id].sort().join('\u0000')
      : `${source.id}\u0000${target.id}`;
    if (seenPairs.has(`${cardinality}\u0000${pairKey}`)) return [];
    seenPairs.add(`${cardinality}\u0000${pairKey}`);
    return [{
      id: ensureUniqueId(rawRelation.id, 'relation', usedIds, warnings, `Table relation ${relationIndex + 1}`),
      sourceDataSourceId: source.id,
      targetDataSourceId: target.id,
      cardinality,
      ...(cardinality !== 'oneToOne' && rawRelation.principalFieldExpanded === true ? { principalFieldExpanded: true } : {}),
      ...(() => {
        const rawCached = rawRelation.collapsedPrincipalField;
        const cached = dataSourceFieldSchema.safeParse(isRecord(rawCached)
          ? { ...rawCached, status: fieldStatus(rawCached) } : rawCached);
        return cardinality !== 'oneToOne' && cached.success ? { collapsedPrincipalField: cached.data as DataSourceField } : {};
      })(),
      ...(cardinality !== 'oneToMany' ? { principalDataSourceId: relationPrincipalId({
        id: '', sourceDataSourceId, targetDataSourceId, cardinality,
        principalDataSourceId: stringValue(rawRelation.principalDataSourceId)
      }, dataSources) } : {})
    }];
  });
};

export const reconcileRelationFields = (dataSources: DataSource[], relations: TableRelation[]): DataSource[] => {
  const relationById = new Map(relations.map((relation) => [relation.id, relation]));
  // An expanded one-side collection needs actual record IDs on the many table.
  dataSources = dataSources.map((source) => {
    if (source.primaryKeyFieldId || !relations.some((relation) => relation.cardinality === 'oneToMany' && relation.principalFieldExpanded && relation.targetDataSourceId === source.id)) return source;
    const grouped = new Set(source.fieldGroups.flatMap((group) => group.fieldIds));
    const existing = source.fields.find((field) => field.dataType === 'id' && !field.generatedRelationId && !grouped.has(field.id));
    if (existing) return { ...source, primaryKeyFieldId: existing.id };
    const key: DataSourceField = {
      id: createId('field'), name: uniqueRelationName(new Set(source.fields.map((field) => field.name.toLocaleLowerCase())), fallbackRelationKeyName(source)),
      meaning: `Primary key for ${source.name}`, details: '', status: 'Unavailable', preprocessingNeeded: false, preferredLatex: '', dataType: 'id', valueUnit: '', options: []
    };
    return { ...source, primaryKeyFieldId: key.id, fields: [...source.fields, key] };
  });
  const sourceById = new Map(dataSources.map((source) => [source.id, source]));
  return dataSources.map((source) => {
    const seenRelations = new Set<string>();
    const fields = source.fields.flatMap((field): DataSourceField[] => {
      if (!field.generatedRelationId) return [field];
      const relation = relationById.get(field.generatedRelationId);
      const role = relation && relationFieldRole(relation, source.id);
      if (!relation || !role || field.generatedRelationRole !== role || seenRelations.has(relation.id)) return [];
      seenRelations.add(relation.id);
      return [{ ...field, dataType: relationFieldIsCollection(role) ? 'collection' : 'id',
        collectionItemType: relationFieldIsCollection(role) ? 'id' : undefined,
        valueUnit: '', enumId: undefined, options: [] }];
    });
    const names = new Set(fields.map((field) => field.name.trim().toLocaleLowerCase()));
    for (const relation of relations) {
      const role = relationFieldRole(relation, source.id);
      if (!role || seenRelations.has(relation.id)) continue;
      const other = sourceById.get(source.id === relation.sourceDataSourceId ? relation.targetDataSourceId : relation.sourceDataSourceId);
      const key = other?.fields.find((field) => field.id === other.primaryKeyFieldId);
      const keyName = key?.name.trim() || fallbackRelationKeyName(other);
      const collection = relationFieldIsCollection(role);
      const cached = source.id === relationPrincipalId(relation, dataSources) ? relation.collapsedPrincipalField : undefined;
      fields.push({
        meaning: collection ? `Related ${other?.name ?? 'table'} record IDs` : `ID of the related ${other?.name ?? 'table'} record`,
        details: '', status: 'Unavailable', preprocessingNeeded: false, preferredLatex: '',
        ...cached,
        id: cached && !fields.some((field) => field.id === cached.id) ? cached.id : createId('field'),
        name: uniqueRelationName(names, cached?.name || (collection ? collectionRelationFieldName(keyName) : keyName)),
        dataType: collection ? 'collection' : 'id', collectionItemType: collection ? 'id' : undefined,
        valueUnit: '', enumId: undefined, options: [], generatedRelationId: relation.id, generatedRelationRole: role
      });
    }
    const fieldIds = new Set(fields.map((field) => field.id));
    return {
      ...source, fields,
      fieldGroups: source.fieldGroups.map((group) => ({ ...group,
        position: group.position - source.fields.slice(0, group.position).filter((field) => !fieldIds.has(field.id)).length,
        fieldIds: group.fieldIds.filter((id) => fieldIds.has(id)) }))
    };
  });
};

const repairLookups = (rawValue: unknown, valueEnums: ValueEnumDefinition[], warnings: string[]): LookupDefinition[] => {
  if (rawValue == null) return [];
  if (!Array.isArray(rawValue)) {
    warnings.push('Lookups were not a list and were initialized empty.');
    return [];
  }
  const usedLookupIds = new Set<string>();
  const validValueEnumIds = new Set(valueEnums.map((definition) => definition.id));
  return rawValue.flatMap((rawLookup, lookupIndex): LookupDefinition[] => {
    if (!isRecord(rawLookup)) {
      warnings.push(`Lookup ${lookupIndex + 1} was not readable and was removed.`);
      return [];
    }
    const outputName = stringValue(rawLookup.outputName ?? rawLookup.name ?? rawLookup.output).trim() || `Lookup ${lookupIndex + 1}`;
    const id = ensureUniqueId(rawLookup.id, 'lookup', usedLookupIds, warnings, `Lookup "${outputName}"`);
    const repairValueType = (value: unknown): LookupValueType => value === 'enum' ? 'enum' : 'number';
    const repairOptions = (value: unknown) => (Array.isArray(value) ? value : [])
      .map((option) => stringValue(option).trim())
      .filter(Boolean);
    const rawInputs = Array.isArray(rawLookup.inputs ?? rawLookup.arguments) ? (rawLookup.inputs ?? rawLookup.arguments) as unknown[] : [];
    const usedInputIds = new Set<string>();
    const inputs = rawInputs.flatMap((rawInput, inputIndex): LookupInput[] => {
      if (!isRecord(rawInput)) return [];
      return [{
        id: ensureUniqueId(rawInput.id, 'lookup-input', usedInputIds, warnings, `${outputName}: input ${inputIndex + 1}`),
        representation: stringValue(rawInput.representation ?? rawInput.name ?? rawInput.variable),
        explanation: stringValue(rawInput.explanation ?? rawInput.description),
        valueType: repairValueType(rawInput.valueType ?? rawInput.dataType ?? rawInput.type),
        options: (() => {
          const enumId = stringValue(rawInput.enumId).trim();
          return valueEnums.find((definition) => definition.id === enumId)?.options.slice() ?? repairOptions(rawInput.options ?? rawInput.enumOptions);
        })(),
        ...(validValueEnumIds.has(stringValue(rawInput.enumId).trim()) ? { enumId: stringValue(rawInput.enumId).trim() } : {})
      }];
    });
    return [{
      id,
      outputName,
      outputExplanation: stringValue(rawLookup.outputExplanation ?? rawLookup.explanation ?? rawLookup.description),
      outputValueType: repairValueType(rawLookup.outputValueType ?? rawLookup.outputType),
      outputOptions: valueEnums.find((definition) => definition.id === stringValue(rawLookup.outputEnumId).trim())?.options.slice() ?? repairOptions(rawLookup.outputOptions ?? rawLookup.enumOptions),
      ...(validValueEnumIds.has(stringValue(rawLookup.outputEnumId).trim()) ? { outputEnumId: stringValue(rawLookup.outputEnumId).trim() } : {}),
      text: stringValue(rawLookup.text ?? rawLookup.lookupText ?? rawLookup.longDescription),
      inputs
    }];
  });
};

const repairVariables = (rawValue: unknown, warnings: string[]): VariableDefinition[] => {
  if (rawValue == null) return [];
  if (!Array.isArray(rawValue)) {
    warnings.push('Constants were not a list and were initialized empty.');
    return [];
  }
  const usedVariableIds = new Set<string>();
  return rawValue.flatMap((rawVariable, variableIndex): VariableDefinition[] => {
    if (!isRecord(rawVariable)) {
      warnings.push(`Constant ${variableIndex + 1} was not readable and was removed.`);
      return [];
    }
    const name = stringValue(rawVariable.name ?? rawVariable.Name).trim() || `Constant ${variableIndex + 1}`;
    return [{
      id: ensureUniqueId(rawVariable.id, 'variable', usedVariableIds, warnings, `Constant "${name}"`),
      name,
      explanation: stringValue(rawVariable.explanation ?? rawVariable.description ?? rawVariable.Explanation),
      defaultValue: stringValue(rawVariable.defaultValue ?? rawVariable['Default Value']),
      unit: stringValue(rawVariable.unit ?? rawVariable.valueUnit ?? rawVariable.Unit)
    }];
  });
};

const repairValueEnums = (rawValue: unknown, warnings: string[]): ValueEnumDefinition[] => {
  if (rawValue == null) return [];
  if (!Array.isArray(rawValue)) {
    warnings.push('Global domains were not a list and were initialized empty.');
    return [];
  }
  const usedIds = new Set<string>();
  return rawValue.flatMap((rawEnum, enumIndex): ValueEnumDefinition[] => {
    if (!isRecord(rawEnum)) return [];
    const name = stringValue(rawEnum.name ?? rawEnum.label).trim() || `Domain ${enumIndex + 1}`;
    const seenOptions = new Set<string>();
    const rawOptions = rawEnum.options ?? rawEnum.values;
    const options = (Array.isArray(rawOptions) ? rawOptions : stringValue(rawOptions).split(','))
      .map((option) => stringValue(option).trim())
      .filter((option) => {
        const normalizedOption = option.toLocaleLowerCase();
        if (!option || seenOptions.has(normalizedOption)) return false;
        seenOptions.add(normalizedOption);
        return true;
      });
    return [{
      id: ensureUniqueId(rawEnum.id, 'value-enum', usedIds, warnings, `Global domain "${name}"`),
      name,
      options,
      ...(typeof rawEnum.notes === 'string' ? { notes: rawEnum.notes } : {})
    }];
  });
};

const repairDataLibraryGroups = (
  rawValue: unknown,
  items: readonly { id: string }[],
  collectionName: 'lookup' | 'variable' | 'enum' | 'dataSource',
  warnings: string[]
): DataLibraryGroup[] => {
  if (rawValue == null) return [];
  if (!Array.isArray(rawValue)) {
    const label = collectionName === 'lookup' ? 'Lookup' : collectionName === 'variable' ? 'Constant' : collectionName === 'enum' ? 'Domain' : 'Source table';
    warnings.push(`${label} groups were not a list and were initialized empty.`);
    return [];
  }
  const usedGroupIds = new Set<string>();
  const assignedItemIds = new Set<string>();
  const validItemIds = new Set(items.map((item) => item.id));
  return rawValue.flatMap((rawGroup, groupIndex): DataLibraryGroup[] => {
    if (!isRecord(rawGroup)) return [];
    const rawItemIds = rawGroup.itemIds ??
      (collectionName === 'lookup'
        ? rawGroup.lookupIds
        : collectionName === 'variable'
          ? rawGroup.variableIds
          : collectionName === 'enum'
            ? rawGroup.enumIds
            : rawGroup.dataSourceIds ?? rawGroup.sourceIds);
    const itemIds = (Array.isArray(rawItemIds) ? rawItemIds : [])
      .map((id) => stringValue(id).trim())
      .filter((id) => {
        if (!id || !validItemIds.has(id) || assignedItemIds.has(id)) return false;
        assignedItemIds.add(id);
        return true;
      });
    const rawPosition = Number(rawGroup.position);
    return [{
      id: ensureUniqueId(
        rawGroup.id,
        `${collectionName}-group`,
        usedGroupIds,
        warnings,
        `${collectionName === 'lookup' ? 'Lookup' : collectionName === 'variable' ? 'Constant' : collectionName === 'enum' ? 'Domain' : 'Source table'} group ${groupIndex + 1}`
      ),
      name: stringValue(rawGroup.name ?? rawGroup.label).trim() || `Group ${groupIndex + 1}`,
      description: stringValue(rawGroup.description),
      ...(collectionName === 'dataSource' ? { category: tableSourceCategories.includes(rawGroup.category as TableSourceCategory) ? rawGroup.category as TableSourceCategory : 'Preprocessed Constants' as const } : {}),
      itemIds,
      position: Math.max(0, Math.min(Number.isFinite(rawPosition) ? Math.floor(rawPosition) : items.length, items.length))
    }];
  });
};

const repairKpiSources = (rawValue: unknown, warnings: string[], kpiName: string): KpiSourceItem[] => {
  if (rawValue == null) {
    return [];
  }
  if (!Array.isArray(rawValue)) {
    warnings.push(`${kpiName}: sources were not a list and were initialized empty.`);
    return [];
  }
  const usedIds = new Set<string>();
  return rawValue.flatMap((rawSource, index): KpiSourceItem[] => {
    if (!isRecord(rawSource)) {
      warnings.push(`${kpiName}: source ${index + 1} was not readable and was removed.`);
      return [];
    }
    const type = rawSource.type === 'custom'
      ? 'custom'
      : rawSource.type === 'variable' || rawSource.variableId || rawSource.variable
        ? 'variable'
      : rawSource.type === 'lookup' || rawSource.lookupId || rawSource.lookup
        ? 'lookup'
      : rawSource.type === 'kpi' || rawSource.kpiId || rawSource.kpi
        ? 'kpi'
        : 'dataField';
    const id = ensureUniqueId(rawSource.id, 'kpi-source', usedIds, warnings, `${kpiName}: source ${index + 1}`);
    if (type === 'custom') {
      return [{
        id,
        type,
        name: stringValue(rawSource.name ?? rawSource.label).trim() || `Custom source ${index + 1}`,
        latex: stringValue(rawSource.latex ?? rawSource.symbol)
      }];
    }
    if (type === 'kpi') {
      const kpiId = stringValue(rawSource.kpiId ?? rawSource.kpi).trim();
      return kpiId ? [{ id, type, kpiId,
        ...(rawSource.scenarioSlot === 0 || rawSource.scenarioSlot === 1 ? { scenarioSlot: rawSource.scenarioSlot } : {}),
        ...(typeof rawSource.scenarioBaseLatex === 'string' ? { scenarioBaseLatex: rawSource.scenarioBaseLatex } : {}),
        latex: stringValue(rawSource.latex ?? rawSource.symbol) }] : [];
    }
    if (type === 'variable') {
      const variableId = stringValue(rawSource.variableId ?? rawSource.variable).trim();
      return variableId ? [{ id, type, variableId, latex: stringValue(rawSource.latex ?? rawSource.symbol) }] : [];
    }
    if (type === 'lookup') {
      const lookupId = stringValue(rawSource.lookupId ?? rawSource.lookup).trim();
      return lookupId ? [{ id, type, lookupId, latex: stringValue(rawSource.latex ?? rawSource.symbol) }] : [];
    }
    const dataSourceId = stringValue(rawSource.dataSourceId ?? rawSource.sourceId ?? rawSource.dataSource).trim();
    const fieldId = stringValue(rawSource.fieldId ?? rawSource.field).trim();
    if (!dataSourceId || !fieldId) return [];
    const legacyOption = stringValue(rawSource.version).trim();
    const transfer = repairLinkTransfer(rawSource.transfer, dataSourceId);
    return [{
      id,
      type,
      dataSourceId,
      fieldId,
      ...(transfer ? { transfer } : {}),
      ...(rawSource.scenarioSlot === 0 || rawSource.scenarioSlot === 1 ? { scenarioSlot: rawSource.scenarioSlot } : {}),
      ...(typeof rawSource.scenarioBaseLatex === 'string' ? { scenarioBaseLatex: rawSource.scenarioBaseLatex } : {}),
      ...(legacyOption ? { version: legacyOption } : {}),
      latex: stringValue(rawSource.latex ?? rawSource.symbol)
    } as KpiSourceItem];
  });
};

const repairKpiDimensions = (rawValue: unknown, valueEnums: ValueEnumDefinition[], warnings: string[], kpiName: string): DataSourceFieldDimension[] => {
  if (rawValue == null) return [];
  if (!Array.isArray(rawValue)) {
    warnings.push(`${kpiName}: dimensions were not a list and were initialized empty.`);
    return [];
  }

  const usedIds = new Set<string>();
  const valueEnumById = new Map(valueEnums.map((definition) => [definition.id, definition]));
  const seenNames = new Set<string>();
  return rawValue.flatMap((rawDimension, index): DataSourceFieldDimension[] => {
    const record = isRecord(rawDimension) ? rawDimension : undefined;
    const enumId = stringValue(record?.enumId).trim();
    const valueEnum = valueEnumById.get(enumId);
    const name = stringValue(record?.name ?? record?.label ?? rawDimension).trim() || valueEnum?.name || `Dimension ${index + 1}`;
    const normalizedName = name.toLocaleLowerCase();
    if (!name || seenNames.has(normalizedName)) return [];
    seenNames.add(normalizedName);

    const rawOptions = record?.options;
    const seenOptions = new Set<string>();
    const options = (Array.isArray(rawOptions) ? rawOptions : stringValue(rawOptions).split(','))
      .map((option) => stringValue(option).trim())
      .filter((option) => {
        const normalizedOption = option.toLocaleLowerCase();
        if (!option || seenOptions.has(normalizedOption)) return false;
        seenOptions.add(normalizedOption);
        return true;
      });

    return [{
      id: ensureUniqueId(record?.id, 'kpi-dimension', usedIds, warnings, `${kpiName}: dimension ${index + 1}`),
      name,
      options: valueEnum ? [...valueEnum.options] : options,
      ...(valueEnum ? { enumId } : {})
    }];
  });
};

const repairNoteLabels = (rawValue: unknown, warnings: string[]): KpiNoteLabel[] => {
  if (rawValue === undefined) return [];
  if (!Array.isArray(rawValue)) {
    warnings.push('The global note-label pool was not a list and was cleared.');
    return [];
  }

  const usedIds = new Set<string>();
  const seenNames = new Set<string>();
  return rawValue.flatMap((rawLabel, index): KpiNoteLabel[] => {
    const record = isRecord(rawLabel) ? rawLabel : undefined;
    const name = stringValue(record?.name ?? record?.label ?? rawLabel).trim();
    const normalizedName = normalizeKey(name);
    if (!name) {
      warnings.push(`Note label ${index + 1} had no name and was removed.`);
      return [];
    }
    if (seenNames.has(normalizedName)) {
      warnings.push(`Duplicate note label "${name}" was removed.`);
      return [];
    }
    seenNames.add(normalizedName);
    return [{
      id: ensureUniqueId(record?.id, 'note-label', usedIds, warnings, `Note label "${name}"`),
      name
    }];
  });
};

const repairKpiNoteLabels = (
  rawValue: unknown,
  noteLabels: KpiNoteLabel[],
  warnings: string[],
  kpiName: string
) => {
  if (rawValue === undefined) return [];
  const values = Array.isArray(rawValue) ? rawValue : stringValue(rawValue).split(',');
  const selected = new Set<string>();

  values.forEach((rawLabel) => {
    const record = isRecord(rawLabel) ? rawLabel : undefined;
    const reference = stringValue(record?.id ?? record?.name ?? record?.label ?? rawLabel).trim();
    if (!reference) return;
    let label = noteLabels.find((entry) => entry.id === reference || normalizeKey(entry.name) === normalizeKey(reference));
    if (!label) {
      const usedIds = new Set(noteLabels.map((entry) => entry.id));
      label = {
        id: ensureUniqueId(record?.id, 'note-label', usedIds, warnings, `${kpiName}: note label "${reference}"`),
        name: stringValue(record?.name ?? record?.label ?? reference).trim() || reference
      };
      noteLabels.push(label);
      warnings.push(`${kpiName}: added missing global note label "${label.name}".`);
    }
    selected.add(label.id);
  });

  return [...selected];
};

export const createBlankConfig = (): KpiPoolConfig => ({
  schemaVersion: CURRENT_SCHEMA_VERSION,
  spatialScaleDefinitions: defaultSpatialScaleDefinitions(),
  logic: [],
  title: 'Untitled KPI Library',
  updatedAt: new Date().toISOString(),
  noteLabels: [],
  enums: {
    prerequisiteModule: [],
    userGroup: [],
    previousApplication: [],
    federalRequirement: [],
    performanceArea: [],
    useCase: []
  },
  valueEnums: [],
  valueEnumGroups: [],
  dataSources: [],
  dataSourceGroups: [],
  tableRelations: [],
  lookups: [],
  lookupGroups: [],
  variables: [],
  variableGroups: [],
  kpis: []
});

export const createBlankKpi = (): KpiMetric => ({
  displayNumber: null,
  status: 'Drafted',
  unit: '',
  scenarioType: 'Scenario',
  scenarioNames: ['Scenario', 'Scenario 2'],
  id: createId('kpi'),
  lastModified: new Date().toISOString(),
  name: 'Untitled KPI',
  note: '',
  noteLabels: [],
  dimensions: [],
  sources: [],
  description: {
    overview: '',
    formulaComment: '',
    formulas: []
  },
  prerequisite: {
    modules: [],
    kpis: [],
    values: ''
  },
  spatialScales: {
    link: emptyScale(),
    cell: emptyScale(),
    project: emptyScale(),
    taz: emptyScale(),
    corridor: emptyScale(),
    subRegion: emptyScale(),
    region: emptyScale()
  },
  previousApplication: [],
  federalRequirement: [],
  performanceArea: [],
  performanceAreasByUseCase: [],
  notesByUseCase: [],
  userGroupUseCases: []
});

export const createEnumOption = (label = 'New option', userGroup?: string, useCase?: string): EnumOption => ({
  id: createId('enum'),
  label,
  description: '',
  userGroup,
  useCase
});

export class UnsupportedSchemaVersionError extends Error {
  readonly schemaVersion: number;

  constructor(schemaVersion: number) {
    super(`Schema version ${schemaVersion} is newer than this application supports (${CURRENT_SCHEMA_VERSION}).`);
    this.name = 'UnsupportedSchemaVersionError';
    this.schemaVersion = schemaVersion;
  }
}

const LINK_NETWORK_SCHEMA_VERSION = 59;
const TRANSFER_EQUATIONS_SCHEMA_VERSION = 62;
const TRANSFER_SELECTION_SCHEMA_VERSION = 67;
const migrateLinkNetworks = (config: KpiPoolConfig): KpiPoolConfig => ({
  ...config,
  dataSources: config.dataSources.map(table => table.spatialUnit === config.spatialScaleDefinitions.link.name
    ? { ...table, linkNetwork: 'TDM' } : table),
  kpis: config.kpis.map(kpi => kpi.spatialScales.link.applicable && kpi.spatialScales.link.isBasicUnit
    ? { ...kpi, linkNetwork: 'TDM', ...(!kpi.displayTransfer ? { legacyOsmTransferPending: true } : {}) } : kpi)
});

/** In older L2L citations the visible symbol denoted the transferred value in authored equations. */
const migrateSourceTransferSymbols = (config: KpiPoolConfig): KpiPoolConfig => {
  const kpis = config.kpis.map(kpi => {
    if (!kpi.sources.some(source => source.type === 'dataField' && source.transfer?.operator?.startsWith('L2L_') && source.transfer.resultLatex === undefined)) return kpi;
    const reserved = new Set([
      ...kpi.sources.flatMap(source => [source.latex, source.type === 'dataField' ? source.transfer?.resultLatex : undefined]),
      ...kpi.description.formulas.flatMap(group => group.items.flatMap(item => [item.leftExpression, ...item.terms.map(term => term.term)])),
      ...spatialScaleKeys.map(scale => kpi.spatialScales[scale].areaTransfer?.resultLatex),
      kpi.displayTransfer?.resultLatex, ...config.logic.map(item => item.latex)
    ].filter((symbol): symbol is string => !!symbol));
    const sources = kpi.sources.map(source => {
      if (source.type !== 'dataField' || !source.transfer || source.transfer.resultLatex !== undefined) return source;
      const symbols = sourceTransferSymbols(config, source);
      if (!symbols) return source;
      const scenario = source.scenarioSlot === undefined ? undefined : kpi.scenarioNames[source.scenarioSlot];
      const base = scenario ? source.scenarioBaseLatex ?? scenarioBaseFromLatex(source.latex, scenario) : source.latex;
      const candidate = networkQualifiedLatex(base, symbols.original.network);
      const reservedBases = new Set(reserved);
      let rawBase = uniqueTransferLatex(candidate, reservedBases);
      let latex = scenario ? scenarioLatex(rawBase, scenario) : rawBase;
      while (reserved.has(latex)) {
        reservedBases.add(rawBase);
        rawBase = uniqueTransferLatex(candidate, reservedBases);
        latex = scenario ? scenarioLatex(rawBase, scenario) : rawBase;
      }
      reserved.add(latex);
      return { ...source, latex, ...(scenario || source.scenarioBaseLatex !== undefined ? { scenarioBaseLatex: rawBase } : {}),
        transfer: { ...source.transfer, resultLatex: source.latex } };
    });
    return sources.every((source, index) => source === kpi.sources[index]) ? kpi : { ...kpi, sources };
  });
  return kpis.every((kpi, index) => kpi === config.kpis[index]) ? config : { ...config, kpis };
};

// Upgrade all three transfer locations before validating the fast path. Preserve unrelated
// library entries and authored equations, including the older network and symbol migrations.
function migrateTransferSelections(config: KpiPoolConfig): KpiPoolConfig {
  const kpis = config.kpis.map(kpi => {
    const sources = kpi.sources.map(source => source.type === 'dataField' && source.transfer
      ? { ...source, transfer: repairLinkTransfer(source.transfer, source.dataSourceId) } : source);
    let spatialScales = kpi.spatialScales;
    for (const scale of spatialScaleKeys) {
      const settings = spatialScales[scale];
      if (isRecord(settings.areaTransfer)) spatialScales = { ...spatialScales,
        [scale]: { ...settings, areaTransfer: repairAreaTransfer(settings.areaTransfer) } };
    }
    const display = kpi.displayTransfer;
    if (!display && spatialScales === kpi.spatialScales && sources.every((source, i) => source === kpi.sources[i])) return kpi;
    return { ...kpi, sources, spatialScales, ...(isRecord(display) ? {
      displayTransfer: { targetNetwork: display.targetNetwork, ...repairAreaTransfer(display) }
    } : {}) };
  });
  return { ...config, kpis };
}

function reportTransferMigrationIssues(config: KpiPoolConfig, warnings: string[], version: number) {
  if (version >= 70) return;
  for (const kpi of config.kpis) {
    // Keep previously allowed share weights visible for review instead of silently changing the plan.
    const corridor = kpi.spatialScales.corridor.areaTransfer;
    if (requiresDefaultSharing(kpi.linkNetwork, 'corridor') && corridor?.targetWeights !== undefined) {
      const issue = areaTransferIssue(config, kpi, 'corridor');
      if (issue) warnings.push(`KPI “${kpi.name || kpi.id}”, ${config.spatialScaleDefinitions.corridor.name} aggregation. ${issue}`);
    }
    if (version >= TRANSFER_SELECTION_SCHEMA_VERSION) continue;
    for (const source of kpi.sources) {
      if (source.type !== 'dataField' || !source.transfer) continue;
      const issue = sourceTransferIssue(config, source);
      if (issue) warnings.push(`${kpi.name} (${source.latex || source.fieldId}): ${issue}`);
    }
    const results = [kpi.displayTransfer, ...spatialScaleKeys.map(scale => kpi.spatialScales[scale].areaTransfer)];
    if (results.some(t => t?.weight === null)) warnings.push(`${kpi.name}: a migrated result transfer needs a replacement weight.`);
  }
}

export const repairConfig = (input: unknown): RepairResult => {
  const inputSchemaVersion = isRecord(input) ? Number(input.schemaVersion) : Number.NaN;
  if (Number.isFinite(inputSchemaVersion) && inputSchemaVersion > CURRENT_SCHEMA_VERSION) {
    throw new UnsupportedSchemaVersionError(inputSchemaVersion);
  }

  const requiresCellTerminologyMigration =
    !Number.isFinite(inputSchemaVersion) || inputSchemaVersion < CELL_TERMINOLOGY_SCHEMA_VERSION;
  const gridMigratedInput = requiresCellTerminologyMigration ? migrateLegacyGridTerminology(input) : input;
  const parcelInput = !Number.isFinite(inputSchemaVersion) || inputSchemaVersion < 46
    ? migrateParcelTerminology(gridMigratedInput) : gridMigratedInput;
  const terminologyInput = !Number.isFinite(inputSchemaVersion) || inputSchemaVersion < 47
    ? migrateCellTerminology(parcelInput) : parcelInput;
  const migratedInput = !Number.isFinite(inputSchemaVersion) || inputSchemaVersion < 44
    ? migrateScenarioDecoration(terminologyInput) : terminologyInput;

  // Existing singleton networks remain valid. Only v58 and earlier need the TDM migration.
  const compatibleUpgrade = inputSchemaVersion >= 58 && inputSchemaVersion < CURRENT_SCHEMA_VERSION && isRecord(migratedInput);
  // v68–70 use the v67 bindings. Missing v70 options retain coordinate-only matching,
  // shared targets and the default county layer, even if field names match hint keys.
  const needsTransferMigration = !Number.isFinite(inputSchemaVersion) || inputSchemaVersion < TRANSFER_SELECTION_SCHEMA_VERSION;
  const candidate = compatibleUpgrade ? { ...migratedInput, schemaVersion: CURRENT_SCHEMA_VERSION } : migratedInput;
  let current = isCurrentKpiPoolConfig(candidate) ? candidate : undefined;
  if (current && needsTransferMigration) current = migrateTransferSelections(current);
  if (current && kpiPoolConfigSchema.safeParse(current).success && reconcileFieldSources(current) === current.dataSources) {
    const migrated = inputSchemaVersion < LINK_NETWORK_SCHEMA_VERSION ? migrateLinkNetworks(current) : current;
    const kpis = migrated.kpis.map((kpi) => reconcileKpiScenarios(migrated, kpi));
    const config = kpis.every((kpi, index) => kpi === migrated.kpis[index]) ? migrated : { ...migrated, kpis };
    const warnings = compatibleUpgrade ? [`Upgraded schema version ${inputSchemaVersion} to ${CURRENT_SCHEMA_VERSION}.`] : [];
    const reconciled = reconcileLinkTransfers(config, warnings);
    reportTransferMigrationIssues(reconciled, warnings, inputSchemaVersion);
    return { config: inputSchemaVersion < TRANSFER_EQUATIONS_SCHEMA_VERSION ? migrateSourceTransferSymbols(reconciled) : reconciled, warnings };
  }

  const warnings: string[] = [];
  const importTimestamp = new Date().toISOString();
  const rawConfig = isRecord(migratedInput) ? migratedInput : {};
  if (!isRecord(input)) {
    warnings.push('The embedded configuration root was not an object; initialized a blank config.');
  } else if (Number.isFinite(inputSchemaVersion) && inputSchemaVersion < CURRENT_SCHEMA_VERSION) {
    warnings.push(`Upgraded schema version ${inputSchemaVersion} to ${CURRENT_SCHEMA_VERSION}.`);
  } else if (!Number.isFinite(inputSchemaVersion)) {
    warnings.push(`Upgraded an unversioned configuration to schema version ${CURRENT_SCHEMA_VERSION}.`);
  }
  const spatialScaleDefinitions = defaultSpatialScaleDefinitions();
  if (isRecord(rawConfig.spatialScaleDefinitions)) {
    for (const key of spatialScaleDefinitionKeys) {
      const definition = rawConfig.spatialScaleDefinitions[key];
      if (isRecord(definition)) spatialScaleDefinitions[key] = {
        name: stringValue(definition.name).trim() || spatialScaleDefinitions[key].name,
        latex: stringValue(definition.latex).trim() || spatialScaleDefinitions[key].latex
      };
    }
  }
  const logicIds = new Set<string>();
  const logic = (Array.isArray(rawConfig.logic) ? rawConfig.logic : []).flatMap((entry) => {
    if (!isRecord(entry) || !stringValue(entry.latex).trim()) return [];
    return [{ id: ensureUniqueId(entry.id, 'logic', logicIds, warnings, 'Logic'), latex: stringValue(entry.latex).trim(), explanation: stringValue(entry.explanation) }];
  });
  const legacyPerformanceAreas = isLegacyPerformanceAreaSchema(rawConfig);

  const enums = repairEnums(rawConfig, warnings);
  const valueEnums = repairValueEnums(rawConfig.valueEnums ?? rawConfig.reusableEnums, warnings);
  const valueEnumGroups = repairDataLibraryGroups(rawConfig.valueEnumGroups ?? rawConfig.enumGroups, valueEnums, 'enum', warnings);
  const repairedDataSources = repairDataSources(rawConfig.dataSources ?? rawConfig.sources, valueEnums, warnings, spatialScaleDefinitions, !Number.isFinite(inputSchemaVersion) || inputSchemaVersion < 50);
  const dataSourceGroups = repairDataLibraryGroups(rawConfig.dataSourceGroups ?? rawConfig.sourceGroups, repairedDataSources, 'dataSource', warnings);
  const tableRelations = repairTableRelations(rawConfig.tableRelations ?? rawConfig.relations, relationTableOrder(repairedDataSources, dataSourceGroups), warnings);
  const dataSources = reconcileRelationFields(repairedDataSources, tableRelations);
  const lookups = repairLookups(rawConfig.lookups, valueEnums, warnings);
  const lookupGroups = repairDataLibraryGroups(rawConfig.lookupGroups, lookups, 'lookup', warnings);
  const variables = repairVariables(rawConfig.variables, warnings);
  const variableGroups = repairDataLibraryGroups(rawConfig.variableGroups, variables, 'variable', warnings);
  const noteLabels = repairNoteLabels(rawConfig.noteLabels ?? rawConfig.labels, warnings);
  const rawKpis = Array.isArray(rawConfig.kpis) ? rawConfig.kpis : [];
  if (!Array.isArray(rawConfig.kpis)) {
    warnings.push('Missing or invalid kpis list; initialized it as an empty list.');
  }

  const usedKpiIds = new Set<string>();
  const kpis = rawKpis.map((rawKpi, index): KpiMetric => {
    const record = isRecord(rawKpi) ? rawKpi : {};
    const name = stringValue(record.name ?? record.Name).trim() || `Untitled KPI ${index + 1}`;
    if (!isRecord(rawKpi)) {
      warnings.push(`KPI ${index + 1} was not an object; initialized it as "${name}".`);
    }

    const description = isRecord(record.description ?? record.Description)
      ? (record.description ?? record.Description) as Record<string, unknown>
      : {};
    const prerequisite = isRecord(record.prerequisite ?? record.Prerequisite)
      ? (record.prerequisite ?? record.Prerequisite) as Record<string, unknown>
      : {};

    const note = stringValue(record.note ?? record.Note ?? record.ambiguities ?? record.Ambiguities);
    const repairedNoteLabels = repairKpiNoteLabels(record.noteLabels ?? record.labels ?? record.Labels, noteLabels, warnings, name);
    const status = record.status ?? record.Status;
    const rawDisplay = record.displayTransfer;
    const displayTransfer = isRecord(rawDisplay) && isLinkNetwork(rawDisplay.targetNetwork)
      ? { targetNetwork: rawDisplay.targetNetwork, ...repairAreaTransfer(rawDisplay) } : undefined;
    const kpi: KpiMetric = {
      ...(isLinkNetwork(record.linkNetwork) ? { linkNetwork: record.linkNetwork } : {}),
      ...(Array.isArray(record.linkNetworks) ? { linkNetworks: record.linkNetworks.filter(isLinkNetwork) } : {}),
      ...(displayTransfer ? { displayTransfer } : {}),
      ...(record.legacyOsmTransferPending === true ? { legacyOsmTransferPending: true } : {}),
      displayNumber: isKpiNumber(record.displayNumber) ? record.displayNumber : null,
      status: kpiStatuses.includes(status as never) ? status as KpiMetric['status'] : note.trim() || repairedNoteLabels.length ? 'Question' : 'Drafted',
      unit: stringValue(record.unit ?? record.Unit),
      scenarioType: kpiScenarioTypes.includes(record.scenarioType as never) ? record.scenarioType as KpiMetric['scenarioType'] : 'Scenario',
      scenarioNames: normalizeScenarioNames(record.scenarioNames),
      id: ensureUniqueId(record.id, 'kpi', usedKpiIds, warnings, `KPI "${name}"`),
      lastModified: (() => {
        const value = stringValue(record.lastModified ?? record.lastModifiedAt).trim();
        return value && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : importTimestamp;
      })(),
      name,
      note,
      noteLabels: repairedNoteLabels,
      dimensions: repairKpiDimensions(record.dimensions, valueEnums, warnings, name),
      sources: repairKpiSources(record.sources ?? record.source ?? record.Source, warnings, name),
      description: {
        overview: stringValue(description.overview ?? description.Overview),
        formulaComment: stringValue(description.formulaComment ?? description.formulaNote ?? description['Formula Comment']),
        formulas: repairFormulaGroups(description, warnings, name)
      },
      prerequisite: {
        modules: repairPrerequisiteModules(readPrerequisiteModuleValue(prerequisite), enums, warnings, name),
        kpis: repairPrerequisiteKpis(readPrerequisiteKpiValue(prerequisite), warnings, name),
        values: stringValue(prerequisite.values ?? prerequisite.prerequisiteValues ?? prerequisite['Prerequisite values'])
      },
      spatialScales: repairSpatialScales(record.spatialScales ?? record['Spatial scales'], warnings, name),
      previousApplication: repairEnumReferences(
        readCategory(record, 'previousApplication'),
        'previousApplication',
        enums,
        warnings,
        name
      ),
      federalRequirement: repairEnumReferences(
        readCategory(record, 'federalRequirement'),
        'federalRequirement',
        enums,
        warnings,
        name
      ),
      performanceArea: repairEnumReferences(readCategory(record, 'performanceArea'), 'performanceArea', enums, warnings, name),
      performanceAreasByUseCase: repairPerformanceAreasByUseCase(record, enums, warnings, name),
      notesByUseCase: repairNotesByUseCase(record, enums, warnings, name),
      userGroupUseCases: repairUserGroupUseCases(record, enums, warnings, name)
    };

    return kpi;
  });

  const validKpiIds = new Set(kpis.map((kpi) => kpi.id));
  const dataSourceById = new Map(dataSources.map((source) => [source.id, source]));
  const validLookupIds = new Set(lookups.map((lookup) => lookup.id));
  const validVariableIds = new Set(variables.map((variable) => variable.id));
  const kpisWithValidDependencies = kpis.map((kpi) => {
    const nextDependencies = kpi.prerequisite.kpis.filter((id) => id !== kpi.id && validKpiIds.has(id));
    const removedCount = kpi.prerequisite.kpis.length - nextDependencies.length;
    if (removedCount > 0) {
      warnings.push(`${kpi.name}: removed ${removedCount} invalid prerequisite KPI reference${removedCount === 1 ? '' : 's'}.`);
    }

    const sourceLatexReplacements = new Map<string, string | null>();
    const normalizedSources = kpi.sources.flatMap((source): KpiSourceItem[] => {
      if (source.type === 'kpi') {
        return source.kpiId !== kpi.id && validKpiIds.has(source.kpiId) ? [source] : [];
      }
      if (source.type === 'lookup') return validLookupIds.has(source.lookupId) ? [source] : [];
      if (source.type === 'variable') return validVariableIds.has(source.variableId) ? [source] : [];
      if (source.type !== 'dataField') return [source];
      const dataSource = dataSourceById.get(source.dataSourceId);
      const field = dataSource?.fields.find((entry) => entry.id === source.fieldId);
      if (!dataSource || !field) return [];
      const legacySource = source as typeof source & { version?: string };
      const group = dataSource.fieldGroups.find((entry) => entry.fieldIds.includes(source.fieldId));
      const dimensionNames = group?.dimensions.map((dimension) => dimension.name) ?? [];
      let normalizedSource: KpiSourceItem = source;

      if (legacySource.version !== undefined) {
        const { version: legacyOption, ...withoutLegacyOption } = legacySource;
        const firstDimension = group?.dimensions[0];
        const latex = firstDimension && source.latex === legacyDataFieldLatex(field.name, sourceTableUnit(dataSource), firstDimension.name, legacyOption)
          ? defaultDataFieldLatex(field.name, sourceTableUnitLatex(spatialScaleDefinitions, dataSource), dimensionNames)
          : source.latex;
        normalizedSource = { ...withoutLegacyOption, latex };
      }

      if (field.dataType === 'collection' && normalizedSource.type === 'dataField') {
        const identifier = latexIdentifier(field.name);
        const legacyIdentifier = legacyLatexIdentifier(field.name);
        const oldDefaults = new Set([
          `\\{ ${identifier} \\}`,
          `\\{${identifier}\\}`,
          `\\{ ${legacyIdentifier} \\}`,
          `\\{${legacyIdentifier}\\}`
        ]);
        if (oldDefaults.has(normalizedSource.latex)) {
          const nextLatex = defaultCollectionDataFieldLatex(field.name, sourceTableUnitLatex(spatialScaleDefinitions, dataSource), dimensionNames);
          if (nextLatex !== normalizedSource.latex) {
            const previousReplacement = sourceLatexReplacements.get(normalizedSource.latex);
            if (!sourceLatexReplacements.has(normalizedSource.latex)) {
              sourceLatexReplacements.set(normalizedSource.latex, nextLatex);
            } else if (previousReplacement !== nextLatex) {
              sourceLatexReplacements.set(normalizedSource.latex, null);
            }
            normalizedSource = { ...normalizedSource, latex: nextLatex };
          }
        }
      }

      return [normalizedSource];
    });
    const seenDataFields = new Set<string>();
    const seenLookups = new Set<string>();
    const seenVariables = new Set<string>();
    const nextSources = normalizedSources.filter((source) => {
      if (source.type === 'lookup') {
        if (seenLookups.has(source.lookupId)) return false;
        seenLookups.add(source.lookupId);
        return true;
      }
      if (source.type === 'variable') {
        if (seenVariables.has(source.variableId)) return false;
        seenVariables.add(source.variableId);
        return true;
      }
      if (source.type !== 'dataField') return true;
      const key = `${source.dataSourceId}\u0000${source.fieldId}\u0000${source.scenarioSlot ?? ""}`;
      if (seenDataFields.has(key)) return false;
      seenDataFields.add(key);
      return true;
    });
    if (nextSources.length !== kpi.sources.length) {
      const sourceRemovedCount = kpi.sources.length - nextSources.length;
      warnings.push(`${kpi.name}: removed ${sourceRemovedCount} invalid source reference${sourceRemovedCount === 1 ? '' : 's'}.`);
    }

    const replaceMigratedLatex = (value: string) => {
      let nextValue = value;
      for (const [previousLatex, nextLatex] of sourceLatexReplacements) {
        if (nextLatex === null) continue;
        nextValue = nextValue.split(previousLatex).join(nextLatex);
      }
      return nextValue;
    };
    const description = sourceLatexReplacements.size === 0
      ? kpi.description
      : {
          ...kpi.description,
          formulas: kpi.description.formulas.map((group) => ({
            ...group,
            items: group.items.map((item) => {
              const leftExpression = replaceMigratedLatex(item.leftExpression);
              const rightExpression = replaceMigratedLatex(item.rightExpression);
              return {
                ...item,
                formula: leftExpression ? `${leftExpression} = ${rightExpression}` : rightExpression,
                leftExpression,
                rightExpression,
                terms: item.terms.map((term) => ({ ...term, term: replaceMigratedLatex(term.term) }))
              };
            })
          }))
        };
    const spatialScales = sourceLatexReplacements.size === 0
      ? kpi.spatialScales
      : Object.fromEntries(spatialScaleKeys.map((scale) => {
          const current = kpi.spatialScales[scale];
          const rightExpression = replaceMigratedLatex(current.rightExpression);
          return [scale, { ...current, formula: rightExpression, leftExpression: '', rightExpression,
            ...(current.areaTransfer ? { areaTransfer: mapTransferExpressions(current.areaTransfer, replaceMigratedLatex) } : {})
          }];
        })) as KpiMetric['spatialScales'];

    return {
      ...kpi,
      sources: sourceLatexReplacements.size ? nextSources.map(source => source.type === 'dataField' && source.transfer
        ? { ...source, transfer: mapTransferExpressions(source.transfer, replaceMigratedLatex) } : source) : nextSources,
      ...(kpi.displayTransfer && sourceLatexReplacements.size ? { displayTransfer: mapTransferExpressions(kpi.displayTransfer, replaceMigratedLatex) } : {}),
      description,
      spatialScales,
      prerequisite: {
        ...kpi.prerequisite,
        kpis: nextDependencies
      }
    };
  });

  const { enums: useCaseScopedEnums, kpis: useCaseScopedKpis } = repairUseCaseOwnership(
    enums,
    kpisWithValidDependencies,
    warnings,
    legacyPerformanceAreas
  );
  const { enums: scopedEnums, kpis: scopedKpis } = repairPerformanceAreaOwnership(
    useCaseScopedEnums,
    useCaseScopedKpis,
    warnings,
    legacyPerformanceAreas
  );
  const defaultFocus = repairDefaultFocus(rawConfig, scopedEnums, warnings);

  const repaired: KpiPoolConfig = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    spatialScaleDefinitions,
    logic,
    title: stringValue(rawConfig.title).trim() || 'Untitled KPI Library',
    updatedAt: stringValue(rawConfig.updatedAt) || new Date().toISOString(),
    defaultFocus,
    noteLabels,
    enums: scopedEnums,
    valueEnums,
    valueEnumGroups,
    dataSources,
    dataSourceGroups,
    tableRelations,
    lookups,
    lookupGroups,
    variables,
    variableGroups,
    kpis: reconcileKpiNumbers(scopedKpis)
  };

  repaired.kpis = repaired.kpis.map((kpi) => reconcileKpiScenarios(repaired, kpi));
  repaired.dataSources = reconcileFieldSources(repaired, warnings);
  const needsLinkMigration = !Number.isFinite(inputSchemaVersion) || inputSchemaVersion < LINK_NETWORK_SCHEMA_VERSION;
  const linkConfig = reconcileLinkTransfers(needsLinkMigration ? migrateLinkNetworks(repaired) : repaired, warnings);
  const needsSymbolMigration = !Number.isFinite(inputSchemaVersion) || inputSchemaVersion < TRANSFER_EQUATIONS_SCHEMA_VERSION;
  const reconciled = needsSymbolMigration ? migrateSourceTransferSymbols(linkConfig) : linkConfig;
  reportTransferMigrationIssues(reconciled, warnings, inputSchemaVersion);
  const parsed = kpiPoolConfigSchema.safeParse(reconciled);
  if (!parsed.success) {
    warnings.push('The repaired configuration still had validation issues; preserved the repaired data for review.');
    return { config: reconciled, warnings };
  }

  return { config: parsed.data as KpiPoolConfig, warnings };
};

/** Materialize or collapse the optional field while retaining its edits for re-expansion. */
export const setPrincipalFieldExpanded = (config: KpiPoolConfig, relationId: string, expanded: boolean): KpiPoolConfig => {
  const relation = config.tableRelations.find((entry) => entry.id === relationId);
  if (!relation || relation.cardinality === 'oneToOne' || Boolean(relation.principalFieldExpanded) === expanded) return config;
  const principal = config.dataSources.find((source) => source.id === relationPrincipalId(relation, config.dataSources));
  const field = principal?.fields.find((entry) => entry.generatedRelationId === relation.id);
  const next = {
    ...config,
    tableRelations: config.tableRelations.map((entry) => entry.id === relation.id ? {
      ...entry, principalFieldExpanded: expanded,
      ...(field && !expanded ? { collapsedPrincipalField: field } : {})
    } : entry)
  };
  return repairConfig(next).config;
};

export const prepareForExport = (config: KpiPoolConfig): KpiPoolConfig => {
  const repaired = repairConfig(config).config;
  return {
    ...repaired,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    updatedAt: new Date().toISOString()
  };
};

/** Keep field references valid after imports and library edits, retaining written formulae. */
export const reconcileFieldSources = (config: KpiPoolConfig, warnings?: string[]): DataSource[] => {
  const fields = new Map(config.dataSources.map((table) => [table.id, new Set(table.fields.map((field) => field.id))]));
  const lookups = new Set(config.lookups.map((lookup) => lookup.id));
  const variables = new Set(config.variables.map((variable) => variable.id));
  let changed = false;
  const tables = config.dataSources.map((table) => {
    let tableChanged = false;
    const nextFields = table.fields.map((field) => {
      const seen = new Set<string>();
      const sources = field.sources?.filter((source) => {
        const valid = source.type === 'dataField'
          ? fields.get(source.dataSourceId)?.has(source.fieldId) && !(source.dataSourceId === table.id && source.fieldId === field.id)
          : source.type === 'lookup' ? lookups.has(source.lookupId)
          : source.type === 'variable' ? variables.has(source.variableId)
          : source.type === 'custom';
        const key = source.type === 'dataField' ? JSON.stringify([source.type, source.dataSourceId, source.fieldId])
          : source.type === 'lookup' ? `lookup:${source.lookupId}`
          : source.type === 'variable' ? `variable:${source.variableId}` : `custom:${source.id}`;
        if (!valid || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      if (sources?.length === field.sources?.length) return field;
      changed = tableChanged = true;
      warnings?.push(`${table.name}: ${field.name}: removed invalid or duplicate field sources; formula text was retained.`);
      return { ...field, sources };
    });
    return tableChanged ? { ...table, fields: nextFields } : table;
  });
  return changed ? tables : config.dataSources;
};
