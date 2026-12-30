// Stable identities and hierarchy; display names and notation live in the configuration.
export const spatialScaleKeys = ['link', 'cell', 'project', 'taz', 'corridor', 'subRegion', 'region'] as const;
export type SpatialScaleKey = (typeof spatialScaleKeys)[number];
// Generic Zone has notation but is not another level in the KPI hierarchy.
export const spatialScaleDefinitionKeys = [...spatialScaleKeys, 'zone'] as const;
export type SpatialScaleDefinitionKey = (typeof spatialScaleDefinitionKeys)[number];

export const spatialScaleLabels = {
  link: 'Link',
  cell: 'Cell',
  project: 'Project',
  taz: 'TAZ',
  corridor: 'Corridor',
  subRegion: 'Sub-Region',
  region: 'Region'
} as const satisfies Record<SpatialScaleKey, string>;

export const genericSpatialUnits = ['Point'] as const;
export const spatialUnitOptions = [
  ...spatialScaleKeys.map((scale) => spatialScaleLabels[scale]),
  'Zone',
  ...genericSpatialUnits
];
export type SpatialUnit = string;

export const isSpatialUnit = (value: unknown): value is SpatialUnit =>
  typeof value === 'string';

// Older readers may drop point matching fields, zone choices and sharing overrides.
export const CURRENT_SCHEMA_VERSION = 70 as const;

export const linkNetworks = ['TDM', 'TMC', 'Rhino', 'OSM'] as const;
export type LinkNetwork = typeof linkNetworks[number];

type TransferStatistic = 'QUANTITY' | 'QUALITY' | 'MINIMUM' | 'MAXIMUM' | 'CATEGORY' | 'COUNT';
export type TransferOperatorId = `${'P2L' | 'L2L' | 'L2Z'}_${TransferStatistic}` | `${'L2L' | 'L2Z'}_RATE`;
export type TransferField = { type: 'dataField'; dataSourceId: string; fieldId: string };
export const pointHintKeys = ['highway', 'road_part', 'street_name', 'heading'] as const;
export type PointHintKey = typeof pointHintKeys[number];
export type PointHints = Partial<Record<PointHintKey, TransferField | null>>;
export const targetZoneTypes = ['county', 'city', 'commissioner_precinct', 'unincorporated'] as const;
export type TargetZoneType = typeof targetZoneTypes[number];
export type TransferWeight = TransferField | { type: 'equation'; leftExpression: string };
export type TransferFilterField = { field: TransferField; alias: string };
export type TransferFilter = {
  syntax: 'sql' | 'latex';
  fields: TransferFilterField[];
  expression: string;
};

/** Null weights or matching fields and empty By lists are unfinished choices.
 * Multiple By fields can be retained from a legacy Count By until the author selects one. */
export type TransferSelection = {
  operator?: TransferOperatorId;
  resultLatex?: string;
  /** Optional structural columns for matching uploaded points to links. */
  pointHints?: PointHints;
  /** L2Z Quantity and Count use independent Sub-Regions and default to sharing elsewhere. */
  targetSharing?: boolean;
  /** Retained for older library snapshots. Sub-Region plans always leave the type unspecified. */
  targetZoneType?: TargetZoneType;
  /** Contribution on the source unit, or a named equation for a result transfer. */
  weight?: TransferWeight | null;
  /** Positive share weight on the target unit for Quantity and Count. */
  targetWeights?: TransferField | null;
  /** Omitted length flags inherit the selected operator's defaults. */
  valueLengthProp?: boolean;
  weightLengthProp?: boolean;
  filter?: TransferFilter;
  by?: TransferField[];
};
export type LinkTransfer = TransferSelection & { targetNetwork: LinkNetwork };
export type ResultLinkTransfer = LinkTransfer & { sourceNetwork?: LinkNetwork; inputLatex?: string; postExpression?: string };
/** The selected aggregation scale supplies the target area layer. */
export type AreaTransfer = Omit<ResultLinkTransfer, 'targetNetwork'>;

export type SpatialScaleDefinition = { name: string; latex: string };
export type SpatialScaleDefinitions = Record<SpatialScaleDefinitionKey, SpatialScaleDefinition>;
export type LogicDefinition = { id: string; latex: string; explanation: string };
export const defaultSpatialScaleDefinitions = (): SpatialScaleDefinitions => Object.fromEntries(
  spatialScaleDefinitionKeys.map((key) => { const name = key === 'zone' ? 'Zone' : spatialScaleLabels[key]; return [key, { name, latex: name }]; })
) as SpatialScaleDefinitions;
export const configuredSpatialUnits = (config: KpiPoolConfig): string[] => [
  ...spatialScaleDefinitionKeys.map((key) => config.spatialScaleDefinitions[key].name), ...genericSpatialUnits
];

export const kpiEnumCategoryKeys = ['previousApplication', 'federalRequirement', 'performanceArea'] as const;
export type KpiEnumCategoryKey = (typeof kpiEnumCategoryKeys)[number];

export const enumCategoryKeys = ['prerequisiteModule', 'userGroup', ...kpiEnumCategoryKeys, 'useCase'] as const;
export type EnumCategoryKey = (typeof enumCategoryKeys)[number];

export type EnumOption = {
  id: string;
  label: string;
  description?: string;
  userGroup?: string;
  useCase?: string;
};

export type EnumDefinitions = Record<EnumCategoryKey, EnumOption[]>;

export type ValueEnumDefinition = {
  id: string;
  name: string;
  options: string[];
  notes?: string;
};

export type KpiFormulaTerm = {
  term: string;
  explanation: string;
};

export type KpiFormulaItem = {
  tag: string;
  formula: string;
  leftExpression: string;
  rightExpression: string;
  generalExplanation: string;
  terms: KpiFormulaTerm[];
};

export type DataSourceField = {
  status: import('./sourceStatus.js').SourceStatus;
  id: string;
  name: string;
  meaning: string;
  details: string;
  preprocessingNeeded: boolean;
  derived?: boolean;
  potentiallyUnavailable?: boolean;
  potentiallyUnavailableNote?: string;
  preferredLatex: string;
  sources?: FieldSourceItem[];
  formulas?: KpiFormulaItem[];
  dataType: DataSourceFieldType;
  collectionItemType?: DataSourceCollectionItemType;
  valueUnit: string;
  options: string[];
  enumId?: string;
  generatedRelationId?: string;
  generatedRelationRole?: 'oneCollection' | 'manyForeignKey' | 'sourceCollection' | 'targetCollection' | 'secondaryForeignKey' | 'principalForeignKey';
};

export const dataSourceFieldTypes = ['id', 'number', 'boolean', 'text', 'enum', 'collection'] as const;
export type DataSourceFieldType = (typeof dataSourceFieldTypes)[number];
export const dataSourceCollectionItemTypes = ['number', 'enum', 'id', 'boolean', 'text'] as const;
export type DataSourceCollectionItemType = (typeof dataSourceCollectionItemTypes)[number];

export type DataSourceFieldDimension = {
  id: string;
  name: string;
  options: string[];
  enumId?: string;
};

export type DataSourceFieldGroup = {
  id: string;
  dimensions: DataSourceFieldDimension[];
  fieldIds: string[];
  position: number;
};

export const tableSourceCategories = ['Preprocessed Constants', 'Scenario Upstream', 'KPI Preparation'] as const;
export type TableSourceCategory = typeof tableSourceCategories[number];

export type DataSource = {
  category?: TableSourceCategory;
  id: string;
  name: string;
  description?: string;
  potentiallyUnavailable?: boolean;
  potentiallyUnavailableNote?: string;
  spatialUnit: SpatialUnit;
  linkNetwork?: LinkNetwork;
  customUnit?: string;
  primaryKeyFieldId?: string;
  fields: DataSourceField[];
  fieldGroups: DataSourceFieldGroup[];
};

export const sourceTableUnit = (source?: Pick<DataSource, 'spatialUnit' | 'customUnit'>): string =>
  (source?.spatialUnit || source?.customUnit || '').trim();

export const sourceTableUnitLatex = (definitions: SpatialScaleDefinitions, source?: Pick<DataSource, 'spatialUnit' | 'customUnit'>): string => {
  const scale = spatialScaleDefinitionKeys.find((key) => source?.spatialUnit === definitions[key].name);
  return scale ? definitions[scale].latex : sourceTableUnit(source).replace(/\s+/g, '');
};

export type TableRelation = {
  id: string;
  sourceDataSourceId: string;
  targetDataSourceId: string;
  cardinality: 'oneToOne' | 'oneToMany' | 'manyToMany';
  principalDataSourceId?: string;
  principalFieldExpanded?: boolean;
  collapsedPrincipalField?: DataSourceField;
};

export const lookupValueTypes = ['number', 'enum'] as const;
export type LookupValueType = (typeof lookupValueTypes)[number];

export type LookupInput = {
  id: string;
  representation: string;
  explanation: string;
  valueType: LookupValueType;
  options: string[];
  enumId?: string;
};

export type LookupDefinition = {
  id: string;
  outputName: string;
  outputExplanation: string;
  outputValueType: LookupValueType;
  outputOptions: string[];
  outputEnumId?: string;
  text: string;
  inputs: LookupInput[];
};

export type VariableDefinition = {
  id: string;
  name: string;
  explanation: string;
  defaultValue: string;
  unit: string;
};

export type DataLibraryGroup = {
  category?: TableSourceCategory;
  id: string;
  name: string;
  description?: string;
  itemIds: string[];
  position: number;
};

export const kpiScenarioTypes = ['Base Year', 'Scenario', 'Inter-Scenario'] as const;
export type KpiScenarioType = typeof kpiScenarioTypes[number];

export type KpiDataFieldSource = {
  transfer?: LinkTransfer;
  scenarioSlot?: 0 | 1;
  scenarioBaseLatex?: string;
  id: string;
  type: 'dataField';
  dataSourceId: string;
  fieldId: string;
  latex: string;
};

export type KpiReferenceSource = {
  scenarioSlot?: 0 | 1;
  scenarioBaseLatex?: string;
  id: string;
  type: 'kpi';
  kpiId: string;
  latex: string;
};

export type KpiLookupSource = {
  id: string;
  type: 'lookup';
  lookupId: string;
  latex: string;
};

export type KpiVariableSource = {
  id: string;
  type: 'variable';
  variableId: string;
  latex: string;
};

export type KpiCustomSource = {
  id: string;
  type: 'custom';
  name: string;
  latex: string;
};

export type KpiSourceItem = KpiDataFieldSource | KpiReferenceSource | KpiLookupSource | KpiVariableSource | KpiCustomSource;

export type FieldSourceItem = Exclude<KpiSourceItem, KpiReferenceSource>;

export type KpiFormulaGroup = {
  name: string;
  items: KpiFormulaItem[];
};

export type KpiDescription = {
  overview: string;
  formulaComment: string;
  formulas: KpiFormulaGroup[];
};

export type KpiPrerequisite = {
  modules: string[];
  kpis: string[];
  values: string;
};

export type SpatialScaleConfig = {
  areaTransfer?: AreaTransfer;
  applicable: boolean;
  isBasicUnit: boolean;
  aggregationMethod: string;
  formula: string;
  leftExpression: string;
  rightExpression: string;
};

export type KpiUserGroupUseCase = {
  userGroup: string;
  useCases: string[];
};

export type KpiUseCasePerformanceArea = {
  useCase: string;
  performanceAreas: string[];
};

export type KpiUseCaseNote = {
  useCase: string;
  note: string;
};

export type KpiNoteLabel = {
  id: string;
  name: string;
};

export type KpiDefaultFocus = {
  userGroup: string;
  useCase: string;
};

export const kpiStatuses = ['Drafted', 'Question', 'Reviewed'] as const;
export type KpiStatus = typeof kpiStatuses[number];

export type KpiMetric = {
  linkNetwork?: LinkNetwork;
  displayTransfer?: ResultLinkTransfer;
  legacyOsmTransferPending?: true;
  displayNumber: number | null;
  status: KpiStatus;
  unit: string;
  scenarioType: KpiScenarioType;
  scenarioNames: [string, string];
  id: string;
  lastModified: string;
  name: string;
  note: string;
  noteLabels: string[];
  dimensions: DataSourceFieldDimension[];
  sources: KpiSourceItem[];
  description: KpiDescription;
  prerequisite: KpiPrerequisite;
  spatialScales: Record<SpatialScaleKey, SpatialScaleConfig>;
  previousApplication: string[];
  federalRequirement: string[];
  performanceArea: string[];
  performanceAreasByUseCase: KpiUseCasePerformanceArea[];
  notesByUseCase: KpiUseCaseNote[];
  userGroupUseCases: KpiUserGroupUseCase[];
};

export type KpiPoolConfig = {
  schemaVersion: typeof CURRENT_SCHEMA_VERSION;
  spatialScaleDefinitions: SpatialScaleDefinitions;
  logic: LogicDefinition[];
  title: string;
  updatedAt?: string;
  defaultFocus?: KpiDefaultFocus;
  noteLabels: KpiNoteLabel[];
  enums: EnumDefinitions;
  valueEnums: ValueEnumDefinition[];
  valueEnumGroups: DataLibraryGroup[];
  dataSources: DataSource[];
  dataSourceGroups: DataLibraryGroup[];
  tableRelations: TableRelation[];
  lookups: LookupDefinition[];
  lookupGroups: DataLibraryGroup[];
  variables: VariableDefinition[];
  variableGroups: DataLibraryGroup[];
  kpis: KpiMetric[];
};

export type RepairResult = {
  config: KpiPoolConfig;
  warnings: string[];
};

export const enumCategoryLabels: Record<EnumCategoryKey, string> = {
  prerequisiteModule: 'Prerequisite Module',
  userGroup: 'User Group',
  previousApplication: 'Previous Application',
  federalRequirement: 'Federal Requirement',
  performanceArea: 'Performance Area',
  useCase: 'Use Case'
};
