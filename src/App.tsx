import { relationPrincipalId, relationTargetTables } from './tableRelations';
import { RelationPopover } from './RelationPopover';
import { FieldFlagBadge, FieldFlags, TableAvailabilityFlag } from './FieldFlagBadges';
import { KpiNumberInput } from './KpiNumberInput';
import { matchesKpiNumberAndScenario } from './kpiNameFilters';
import { sortKpisByNumber } from './kpiNumbers';
import { kpiCatalogChangeAffectsRow } from './kpiCatalogChanges';
import { fieldFlagTone, fieldFlags } from './fieldFlags';
import { fieldStatus, sourceStatus, type SourceStatus, type SourceStatusFilter } from './sourceStatus';
import { SourceStatusBadge, SourceStatusButtons } from './SourceStatusBadge';
import { sourceFilterKey, sourceTableFilterKey, sourceFilterEntry, matchesSourceFilters, sourceFlagOptions, type SourceFlag } from './sourceFilters';
import { SpatialScaleController, LogicLibrary } from './GlobalDefinitionEditors';
import { indexedScaleLatex } from './globalDefinitions';
import { CustomTableUnitInput, useCustomTableUnitRename } from './CustomTableUnitInput';
import { fallbackRelationKeyName, synchronizeRelationKeyNames, updateRelationFieldRole } from './tableRelationNames';
import { configuredSpatialUnits } from './types';
import { filteredUseCaseIds, matchesUseCaseSelection, reorderEnumOption, compareFocusedPerformanceAreas, compareUseCaseAssignments } from './useCaseFilters';
import { sourceTableUnitLatex } from './types.js';
import { fieldSourceRows } from './fieldSourceSummary';
import { installPopupDragGuard } from './popupDragGuard';
import { installVerticalScrollChaining } from './scrollChaining';
import { sameKpiMaterial, sameStructuredValue } from './kpiEquality';
import { isScenarioTable, normalizeScenarioNames, reconcileKpiScenarios, scenarioLatex, scenarioFormulaTokens, scenarioBaseFromLatex, sourceSelectionKey, groupSourceSelections } from './scenarios';
import { kpiScenarioTypes, kpiStatuses, type KpiStatus } from './types';
import { tableSourceCategories, type TableSourceCategory } from './types';
import { memo, useCallback, useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { BlockMath, InlineMath } from 'react-katex';
import katex from 'katex';
import { allowFormulaSemanticClass, renderFormulaMarkup } from './formulaHtml';
import { transferFilterParts } from './transferFilterHighlight';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Sigma,
  Wrench,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsUp,
  CircleHelp,
  CircleCheck,
  CircleDashed,
  Columns3,
  Copy,
  Cloud,
  Database,
  Download,
  Ellipsis,
  Eye,
  FileJson,
  GitBranch,
  GitFork,
  GripVertical,
  Gauge,
  Info,
  KeyRound,
  Link2,
  ListFilter,
  Plus,
  Pencil,
  RefreshCw,
  Save,
  Search,
  SortAsc,
  SortDesc,
  Settings2,
  Tags,
  Trash2,
  Table2,
  Upload,
  Variable as VariableIcon,
  X
} from 'lucide-react';
import {
  createBlankConfig,
  createBlankKpi,
  createEnumOption,
  prepareForExport,
  repairConfig,
  reconcileFieldSources,
  reconcileRelationFields,
  setPrincipalFieldExpanded
} from './configSchema';
import { mergeImportedConfig } from './configMerge';
import { readConfigImport } from './configImport';
import { buildSystematicJsonExport } from './systematicJsonExport';
import { buildTableSchemaJsonExport } from './tableSchemaJsonExport';
import { TableDiagram } from './TableDiagram';
import { KpiSupportDialog, KpiSupportSummary } from './KpiSupportView';
import type { SupportTarget } from './kpiSupport';
import { canMoveTableField, mapTransferFields, moveTableField, separatedTransferFields } from './tableFieldMove';
import { AreaTransferEditor, DisplayTransferEditor, SourceTransferEditor, TransferFilterPreview } from './LinkTransferEditors';
import { FloatingOptionList } from './FloatingOptionList';
import { citationFormulaOptions, kpiSymbolReplacer, sourceTransferSymbols, updateSourceTransfer } from './sourceTransferSymbols';
import { groupedTransferNotation, groupLabelLatex, sourceTransferDimensions } from './transferGrouping';
import { operatorById, pointHintDefinitions, sourceSpatialUnit } from './sourceLinkTransfers';
import { NetworkBadge, TransferBadges, TransferTypeBadge } from './TransferBadges';
import { effectiveKpiSources, transferFieldDependencies } from './kpiSourceDependencies';
import {
  areaTransferIssue, displayTransferCall, fieldInputConfig, mapEquationWeight, mapTransferExpressions, reconcileLinkTransfers, resolveTransferInput,
  sourceSpatialLabel, sourceTransferIssue, supportsAreaTransfer, transferLengthSummary, withBasicLinkNetwork
} from './linkTransfers';
import { linkConfigurationIssue } from './linkConfigurationIssue';
import {
  buildKpiExcelRows,
  downloadKpiExcelWorkbook,
  downloadTableSchemaExcelWorkbook,
  DEFAULT_KPI_EXCEL_COLUMNS,
  KPI_EXCEL_COLUMNS,
  type KpiExcelColumnKey
} from './excelExport';
import {
  forceRemoteConfig,
  loadRemoteConfig,
  LIBRARY_SECRET_SESSION_KEY,
  RemoteConfigError,
  syncRemoteConfig,
  type RemoteConfigResult
} from './remoteConfig';
import {
  enumCategoryLabels,
  enumCategoryKeys,
  genericSpatialUnits,
  type EnumOption,
  type EnumCategoryKey,
  type ValueEnumDefinition,
  type DataSource,
  type DataSourceField,
  type FieldSourceItem,
  dataSourceCollectionItemTypes,
  type DataSourceCollectionItemType,
  dataSourceFieldTypes,
  type DataSourceFieldType,
  type DataSourceFieldDimension,
  type DataSourceFieldGroup,
  type TableRelation,
  type LookupDefinition,
  type LookupInput,
  type LookupValueType,
  type VariableDefinition,
  type DataLibraryGroup,
  kpiEnumCategoryKeys,
  type KpiEnumCategoryKey,
  type KpiFormulaGroup,
  type KpiFormulaItem,
  type KpiFormulaTerm,
  type KpiMetric,
  type KpiPoolConfig,
  type KpiSourceItem,
  type KpiDefaultFocus,
  type KpiUseCasePerformanceArea,
  type KpiUserGroupUseCase,
  spatialScaleKeys,
  linkNetworks,
  pointHintKeys,
  type LinkNetwork,
  type LinkTransfer,
  type AreaTransfer,
  spatialScaleDefinitionKeys,
  type SpatialScaleDefinitionKey,
  type SpatialScaleKey
} from './types';

type LoadState = {
  config: KpiPoolConfig;
  warnings: string[];
};

const CONFIG_SCRIPT_ID = 'kpi-pool-config';
const EXPORTED_SNAPSHOT_ATTRIBUTE = 'data-kpi-exported-snapshot';

type ColumnFilters = {
  number: string;
  scenarios: KpiMetric['scenarioType'][];
  name: string;
  description: string;
  status: KpiStatus | '';
  noteLabels: string[];
  formula: string;
  sourceItems: KpiSourceItem[];
  sourceTables: string[];
  sourceFlags: SourceFlag[];
  sourceStatus: SourceStatusFilter;
  prerequisiteModules: string[];
  scales: SpatialScaleKey[];
  userGroups: string[];
  useCases: string[];
  enums: Record<KpiEnumCategoryKey, string[]>;
};

type DropPosition = 'before' | 'after';
type LibraryKind = 'lookup' | 'variable' | 'enum' | 'source';
type ColumnSortOrder = 'asc' | 'desc' | undefined;

type SourceLibraryEditTarget =
  | { kind: 'dataField'; dataSourceId: string; fieldId: string }
  | { kind: 'lookup'; lookupId: string }
  | { kind: 'variable'; variableId: string }
  | { kind: 'domain'; domainId: string }
  | { kind: 'logic'; logicId: string };

type SourceLibraryEditRequest = SourceLibraryEditTarget & { requestId: number };
const transientSourceHighlightDurationMs = 2500;

type FormulaSemanticTarget =
  | { kind: 'source'; sourceId: string }
  | { kind: 'spatialScale'; scaleKey?: SpatialScaleDefinitionKey }
  | { kind: 'logic'; logicId: string }
  | { kind: 'dimension' }
  | { kind: 'formula'; formulaIndex: number };

type FormulaSourceHighlight = { sourceId: string; requestId: number };

const sourceLibraryTargetKey = (target: SourceLibraryEditTarget) => target.kind === 'logic' ? `logic:${target.logicId}` : target.kind === 'dataField'
  ? `field:${target.fieldId}`
  : target.kind === 'lookup'
    ? `lookup:${target.lookupId}`
    : target.kind === 'variable'
      ? `variable:${target.variableId}`
      : `domain:${target.domainId}`;

type UseCaseAssignment = {
  userGroup: string;
  useCase: string;
};

const validDefaultFocus = (config: KpiPoolConfig, focus?: KpiDefaultFocus): UseCaseAssignment | undefined =>
  focus && config.enums.useCase.some((option) => option.id === focus.useCase && option.userGroup === focus.userGroup)
    ? { userGroup: focus.userGroup, useCase: focus.useCase }
    : undefined;

const categoryFields: KpiEnumCategoryKey[] = [];

const initialColumnWidths = [220, 145, 225, 334, 266, 115, 120, 120, 145, 83];
const minColumnWidths = [170, 115, 165, 240, 180, 100, 105, 110, 125, 76];
const defaultHiddenEnumColumns: KpiEnumCategoryKey[] = ['previousApplication', 'federalRequirement'];
const estimatedCollapsedRowHeight = 78;
const estimatedExpandedRowHeight = 960;
const virtualOverscanPixels = 760;
const rowDragAutoScrollEdge = 52;
const rowDragAutoScrollStep = 18;
const rowHeightKey = (id: string, expanded: boolean) => `${id}:${expanded ? 'expanded' : 'collapsed'}`;
const rowToggleBlockedSelector = [
  'button',
  'input',
  'textarea',
  'select',
  'option',
  'a',
  'label',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="button"]',
  '[role="dialog"]',
  '[role="menu"]',
  '[role="listbox"]',
  '[role="tooltip"]',
  '.cell-enum-popover',
  '.kpi-source-popover',
  '[data-row-toggle-ignore]'
].join(',');

const clickIntersectsRenderedText = (root: Element, clientX: number, clientY: number) => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();

  while (node) {
    if (node.textContent?.trim()) {
      const range = document.createRange();
      range.selectNodeContents(node);
      const intersectsText = Array.from(range.getClientRects()).some(
        (rect) => clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom
      );
      range.detach();
      if (intersectsText) return true;
    }
    node = walker.nextNode();
  }

  return false;
};

const isRowBackgroundClick = (event: React.MouseEvent<HTMLTableRowElement>) => {
  if (event.defaultPrevented || event.button !== 0) return false;
  const target = event.target;
  if (!(target instanceof Element)) return false;
  const blockedTarget = target.closest(rowToggleBlockedSelector);
  if (blockedTarget && event.currentTarget.contains(blockedTarget)) return false;
  return !clickIntersectsRenderedText(event.currentTarget, event.clientX, event.clientY);
};

const emptyFilters = (): ColumnFilters => ({
  number: '',
  scenarios: [],
  name: '',
  description: '',
  status: '',
  noteLabels: [],
  formula: '',
  sourceItems: [],
  sourceTables: [],
  sourceFlags: [],
  sourceStatus: '',
  prerequisiteModules: [],
  scales: [],
  userGroups: [],
  useCases: [],
  enums: {
    previousApplication: [],
    federalRequirement: [],
    performanceArea: []
  }
});

const normalize = (value: string) => value.trim().toLowerCase();

const createBlankFormulaItem = (index: number): KpiFormulaItem => ({
  tag: `Formula ${index + 1}`,
  formula: '',
  leftExpression: '',
  rightExpression: '',
  generalExplanation: '',
  terms: []
});

const createLocalId = (prefix: string) =>
  `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;

const createBlankFormulaGroup = (index: number): KpiFormulaGroup => ({
  name: '',
  items: []
});

const createBlankFormulaTerm = (): KpiFormulaTerm => ({
  term: '',
  explanation: ''
});

const formulaItemsText = (groups: KpiFormulaGroup[]) =>
  groups
    .map((group) =>
      `${group.name} ${group.items
        .map(
          (item) =>
            `${item.tag} ${item.formula} ${item.generalExplanation} ${item.terms
              .map((term) => `${term.term} ${term.explanation}`)
              .join(' ')}`
        )
        .join(' ')}`
    )
    .join(' ');

type EnumOptionMaps = Record<EnumCategoryKey, Map<string, EnumOption>>;
type EnumLabelMaps = Record<EnumCategoryKey, Map<string, string>>;

type KpiSearchEntry = {
  name: string;
  description: string;
  formula: string;
  sources: ReturnType<typeof sourceFilterEntry>;
};

type AppIndexes = {
  enumOptions: EnumOptionMaps;
  enumLabels: EnumLabelMaps;
  kpiNameById: Map<string, string>;
  useCaseIdsByUserGroup: Map<string, string[]>;
  allUseCaseIds: string[];
  searchByKpiId: Map<string, KpiSearchEntry>;
};

type CompiledFilters = {
  source: ColumnFilters;
  name: string;
  description: string;
  status: KpiStatus | '';
  noteLabels: Set<string>;
  formula: string;
  sourceKeys: Set<string>;
  sourceFlags: SourceFlag[];
  sourceStatus: SourceStatusFilter;
  prerequisiteModules: Set<string>;
  scales: Set<SpatialScaleKey>;
  userGroups: Set<string>;
  useCases: Set<string>;
  enums: Record<KpiEnumCategoryKey, Set<string>>;
  activeCount: number;
  nameOnly: boolean;
};

const buildEnumMaps = (config: KpiPoolConfig) => {
  const enumOptions = Object.fromEntries(
    enumCategoryKeys.map((category) => [category, new Map(config.enums[category].map((option) => [option.id, option]))])
  ) as EnumOptionMaps;
  const enumLabels = Object.fromEntries(
    enumCategoryKeys.map((category) => [category, new Map(config.enums[category].map((option) => [option.id, option.label]))])
  ) as EnumLabelMaps;

  return { enumOptions, enumLabels };
};

const buildAppIndexes = (config: KpiPoolConfig, previousConfig?: KpiPoolConfig, previousIndexes?: AppIndexes): AppIndexes => {
  const enumMaps = previousConfig?.enums === config.enums && previousIndexes
    ? { enumOptions: previousIndexes.enumOptions, enumLabels: previousIndexes.enumLabels }
    : buildEnumMaps(config);
  const { enumOptions, enumLabels } = enumMaps;
  const kpiNameById = new Map(config.kpis.map((kpi) => [kpi.id, kpi.name]));
  const reuseUseCaseIndexes = previousConfig?.enums.useCase === config.enums.useCase && previousIndexes;
  const useCaseIdsByUserGroup = reuseUseCaseIndexes
    ? previousIndexes.useCaseIdsByUserGroup
    : new Map<string, string[]>();
  if (!reuseUseCaseIndexes) {
    for (const option of config.enums.useCase) {
      if (!option.userGroup) {
        continue;
      }

      const current = useCaseIdsByUserGroup.get(option.userGroup) ?? [];
      current.push(option.id);
      useCaseIdsByUserGroup.set(option.userGroup, current);
    }
  }

  const searchByKpiId = new Map<string, KpiSearchEntry>();
  const previousKpisById = new Map(previousConfig?.kpis.map((kpi) => [kpi.id, kpi]) ?? []);
  const changedKpiNameIds = new Set<string>();
  if (previousConfig) {
    for (const previousKpi of previousConfig.kpis) {
      if (kpiNameById.get(previousKpi.id) !== previousKpi.name) {
        changedKpiNameIds.add(previousKpi.id);
      }
    }
    for (const kpi of config.kpis) {
      if (!previousKpisById.has(kpi.id)) {
        changedKpiNameIds.add(kpi.id);
      }
    }
  }
  const sourceCatalogsStable = previousConfig?.dataSources === config.dataSources && previousConfig.lookups === config.lookups && previousConfig.variables === config.variables;
  for (const kpi of config.kpis) {
    const previousKpi = previousKpisById.get(kpi.id);
    const previousSearch = previousIndexes?.searchByKpiId.get(kpi.id);
    const referencedKpiNameChanged = kpi.sources.some((source) => source.type === 'kpi' && changedKpiNameIds.has(source.kpiId));
    const prerequisiteSourcesStable = previousConfig?.kpis === config.kpis || !kpi.sources.some((source) => source.type === 'kpi');
    if (previousKpi === kpi && previousSearch && sourceCatalogsStable && !referencedKpiNameChanged && prerequisiteSourcesStable) {
      searchByKpiId.set(kpi.id, previousSearch);
      continue;
    }

    searchByKpiId.set(kpi.id, {
      name: normalize(kpi.name),
      description: normalize(kpi.description.overview),
      formula: normalize(`${formulaItemsText(kpi.description.formulas)} ${kpi.description.formulaComment}`),
      sources: sourceFilterEntry(config, kpi)
    });
  }

  return {
    enumOptions,
    enumLabels,
    kpiNameById,
    useCaseIdsByUserGroup,
    allUseCaseIds: reuseUseCaseIndexes ? previousIndexes.allUseCaseIds : config.enums.useCase.map((option) => option.id),
    searchByKpiId
  };
};

const compileFilters = (filters: ColumnFilters): CompiledFilters => {
  const activeCount = activeFilterCount(filters);
  return {
    source: filters,
    name: normalize(filters.name),
    description: normalize(filters.description),
    status: filters.status,
    noteLabels: new Set(filters.noteLabels),
    formula: normalize(filters.formula),
    sourceKeys: new Set([...filters.sourceItems.map(sourceFilterKey), ...filters.sourceTables.map(sourceTableFilterKey)]),
    sourceFlags: filters.sourceFlags,
    sourceStatus: filters.sourceStatus,
    prerequisiteModules: new Set(filters.prerequisiteModules),
    scales: new Set(filters.scales),
    userGroups: new Set(filters.userGroups),
    useCases: new Set(filters.useCases),
    enums: {
      previousApplication: new Set(filters.enums.previousApplication),
      federalRequirement: new Set(filters.enums.federalRequirement),
      performanceArea: new Set(filters.enums.performanceArea)
    },
    activeCount,
    nameOnly: activeCount === 1 && Boolean(filters.name)
  };
};

const consumeOutsidePopupPointerDown = (event: PointerEvent) => {
  event.preventDefault();
  event.stopPropagation();

  const pointerId = event.pointerId;
  let cleanupTimer: number | undefined;

  const cleanup = () => {
    if (cleanupTimer !== undefined) window.clearTimeout(cleanupTimer);
    document.removeEventListener('click', suppressClick, true);
    document.removeEventListener('pointerup', finishPointer, true);
    document.removeEventListener('pointercancel', finishPointer, true);
  };
  const suppressClick = (clickEvent: MouseEvent) => {
    if ('pointerId' in clickEvent && clickEvent.pointerId !== pointerId) return;
    clickEvent.preventDefault();
    clickEvent.stopPropagation();
    cleanup();
  };
  const finishPointer = (pointerEvent: PointerEvent) => {
    if (pointerEvent.pointerId !== pointerId) return;
    pointerEvent.preventDefault();
    pointerEvent.stopPropagation();
    // The browser dispatches click after pointerup, so defer cleanup long enough
    // for suppressClick to consume the rest of this dismissal gesture.
    cleanupTimer = window.setTimeout(cleanup, 0);
  };

  document.addEventListener('click', suppressClick, true);
  document.addEventListener('pointerup', finishPointer, true);
  document.addEventListener('pointercancel', finishPointer, true);
};

function useCloseOnOutsideClick<T extends HTMLElement>(
  open: boolean,
  onClose: () => void,
  additionalRef?: { current: HTMLElement | null }
) {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && (ref.current?.contains(target) || additionalRef?.current?.contains(target))) {
        return;
      }

      consumeOutsidePopupPointerDown(event);
      onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [additionalRef, open, onClose]);

  return ref;
}

function useStableCallback<Args extends unknown[], Result>(callback: (...args: Args) => Result) {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;
  return useCallback((...args: Args) => callbackRef.current(...args), []);
}

const downloadFile = (fileName: string, text: string, type: string) => {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
};

const escapeEmbeddedJson = (json: string) => json.replace(/</g, '\\u003c');

const configFileStem = (title: string) => title.trim().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'kpi-pool';

const readEmbeddedConfig = (): LoadState => {
  const script = document.getElementById(CONFIG_SCRIPT_ID);
  if (!script?.textContent?.trim()) {
    return {
      config: createBlankConfig(),
      warnings: ['No embedded KPI pool configuration was found; initialized a blank pool.']
    };
  }

  try {
    return repairConfig(JSON.parse(script.textContent));
  } catch (err) {
    return {
      config: createBlankConfig(),
      warnings: [
        `The embedded KPI pool configuration could not be parsed; initialized a blank pool. ${
          err instanceof Error ? err.message : ''
        }`.trim()
      ]
    };
  }
};

const readConfigFromHtml = (html: string) => {
  const parser = new DOMParser();
  const documentFromFile = parser.parseFromString(html, 'text/html');
  const configScript = documentFromFile.getElementById(CONFIG_SCRIPT_ID);
  const configText = configScript?.textContent?.trim();

  if (!configText) {
    throw new Error(`No embedded KPI library configuration was found. Expected a script tag with id="${CONFIG_SCRIPT_ID}".`);
  }

  try {
    return JSON.parse(configText);
  } catch (err) {
    throw new Error(`The embedded KPI library configuration could not be parsed. ${err instanceof Error ? err.message : ''}`.trim());
  }
};

const buildExportHtml = (config: KpiPoolConfig) => {
  const clone = document.documentElement.cloneNode(true) as HTMLElement;
  clone.setAttribute(EXPORTED_SNAPSHOT_ATTRIBUTE, 'true');
  const root = clone.querySelector('#root');
  if (root) {
    root.innerHTML = '';
  }

  let configScript = clone.querySelector<HTMLScriptElement>(`#${CONFIG_SCRIPT_ID}`);
  if (!configScript) {
    configScript = document.createElement('script');
    configScript.id = CONFIG_SCRIPT_ID;
    configScript.type = 'application/json';
    const clonedBody = clone.querySelector('body') ?? clone;
    clonedBody.insertBefore(configScript, clonedBody.firstChild);
  }

  configScript.textContent = `\n${escapeEmbeddedJson(JSON.stringify(config, null, 2))}\n`;
  return `<!doctype html>\n${clone.outerHTML}`;
};

const enumOptionMapCache = new WeakMap<KpiPoolConfig, EnumOptionMaps>();
const getCachedEnumOptionMaps = (config: KpiPoolConfig) => {
  const cached = enumOptionMapCache.get(config);
  if (cached) {
    return cached;
  }

  const maps = buildEnumMaps(config).enumOptions;
  enumOptionMapCache.set(config, maps);
  return maps;
};

const selectedOptions = (config: KpiPoolConfig, category: EnumCategoryKey, ids: string[]) => {
  const lookup = getCachedEnumOptionMaps(config)[category];
  return ids.map((id) => lookup.get(id)).filter(Boolean) as { id: string; label: string; description?: string }[];
};

const kpiEnumReferences = (kpi: KpiMetric, category: EnumCategoryKey) => {
  if (category === 'prerequisiteModule') {
    return kpi.prerequisite.modules;
  }

  if (category === 'userGroup') {
    return kpi.userGroupUseCases.map((entry) => entry.userGroup);
  }

  if (category === 'useCase') {
    return [...new Set(kpi.userGroupUseCases.flatMap((entry) => entry.useCases))];
  }

  if (category === 'performanceArea') {
    return aggregatePerformanceAreas(kpi.performanceAreasByUseCase).length
      ? aggregatePerformanceAreas(kpi.performanceAreasByUseCase)
      : kpi.performanceArea;
  }

  return kpi[category as KpiEnumCategoryKey];
};

const withKpiEnumReferences = (kpi: KpiMetric, category: EnumCategoryKey, ids: string[]): KpiMetric => {
  if (category === 'prerequisiteModule') {
    return {
      ...kpi,
      prerequisite: {
        ...kpi.prerequisite,
        modules: ids
      }
    };
  }

  if (category === 'userGroup') {
    return {
      ...kpi,
      userGroupUseCases: kpi.userGroupUseCases.filter((entry) => ids.includes(entry.userGroup))
    };
  }

  if (category === 'useCase') {
    const performanceAreasByUseCase = kpi.performanceAreasByUseCase.filter((entry) => ids.includes(entry.useCase));
    return {
      ...kpi,
      userGroupUseCases: kpi.userGroupUseCases.map((entry) => ({
        ...entry,
        useCases: entry.useCases.filter((id) => ids.includes(id))
      })),
      performanceAreasByUseCase,
      performanceArea: aggregatePerformanceAreas(performanceAreasByUseCase),
      notesByUseCase: kpi.notesByUseCase.filter((entry) => ids.includes(entry.useCase))
    };
  }

  if (category === 'performanceArea') {
    const performanceAreasByUseCase = kpi.performanceAreasByUseCase
      .map((entry) => ({
        ...entry,
        performanceAreas: entry.performanceAreas.filter((id) => ids.includes(id))
      }))
      .filter((entry) => entry.performanceAreas.length > 0);
    return {
      ...kpi,
      performanceAreasByUseCase,
      performanceArea: aggregatePerformanceAreas(performanceAreasByUseCase)
    };
  }

  return { ...kpi, [category]: ids } as KpiMetric;
};

const selectedUseCaseEntries = (config: KpiPoolConfig, entries: KpiUserGroupUseCase[]) => {
  const userGroupLookup = new Map(config.enums.userGroup.map((option) => [option.id, option]));
  const useCaseLookup = new Map(config.enums.useCase.map((option) => [option.id, option]));
  return entries.map((entry) => ({
    userGroup: userGroupLookup.get(entry.userGroup),
    useCases: entry.useCases.map((id) => useCaseLookup.get(id)).filter(Boolean) as { id: string; label: string; description?: string }[]
  }));
};

const userGroupUseCaseText = (config: KpiPoolConfig, kpi: KpiMetric) =>
  selectedUseCaseEntries(config, kpi.userGroupUseCases)
    .map((entry) => `${entry.userGroup?.label ?? ''} ${entry.useCases.map((option) => option.label).join(' ')}`)
    .join(' ');

const hasUseCaseAssignment = (kpi: KpiMetric, assignment?: UseCaseAssignment) =>
  assignment
    ? kpi.userGroupUseCases.some(
        (entry) => entry.userGroup === assignment.userGroup && entry.useCases.includes(assignment.useCase)
      )
    : false;

const useCaseNote = (kpi: KpiMetric, assignment?: UseCaseAssignment) =>
  assignment ? kpi.notesByUseCase.find((entry) => entry.useCase === assignment.useCase)?.note ?? '' : '';

const setUseCaseNote = (kpi: KpiMetric, assignment: UseCaseAssignment, note: string): KpiMetric => {
  const trimmedNote = note.trim();
  const existing = kpi.notesByUseCase.some((entry) => entry.useCase === assignment.useCase);
  const notesByUseCase = existing
    ? kpi.notesByUseCase
        .map((entry) => (entry.useCase === assignment.useCase ? { ...entry, note } : entry))
        .filter((entry) => entry.useCase !== assignment.useCase || trimmedNote)
    : trimmedNote
      ? [...kpi.notesByUseCase, { useCase: assignment.useCase, note }]
      : kpi.notesByUseCase;

  return {
    ...kpi,
    notesByUseCase
  };
};

const setUseCaseAssignment = (kpi: KpiMetric, assignment: UseCaseAssignment, assigned: boolean): KpiMetric => {
  if (assigned) {
    const existingEntry = kpi.userGroupUseCases.find((entry) => entry.userGroup === assignment.userGroup);
    const userGroupUseCases = existingEntry
      ? kpi.userGroupUseCases.map((entry) =>
          entry.userGroup === assignment.userGroup
            ? { ...entry, useCases: [...new Set([...entry.useCases, assignment.useCase])] }
            : entry
        )
      : [...kpi.userGroupUseCases, { userGroup: assignment.userGroup, useCases: [assignment.useCase] }];

    return {
      ...kpi,
      userGroupUseCases
    };
  }

  return {
    ...kpi,
    userGroupUseCases: kpi.userGroupUseCases
      .map((entry) =>
        entry.userGroup === assignment.userGroup
          ? { ...entry, useCases: entry.useCases.filter((id) => id !== assignment.useCase) }
          : entry
      )
      .filter((entry) => entry.userGroup !== assignment.userGroup || entry.useCases.length > 0)
  };
};

const aggregatePerformanceAreas = (entries: KpiUseCasePerformanceArea[]) => [
  ...new Set(entries.flatMap((entry) => entry.performanceAreas))
];

const performanceAreaLabel = (config: KpiPoolConfig, id: string) =>
  config.enums.performanceArea.find((option) => option.id === id)?.label ?? id;

const performanceAreaOptionsForUseCases = (config: KpiPoolConfig, useCaseIds: string[]) =>
  config.enums.useCase.filter((useCase) => useCaseIds.includes(useCase.id)).flatMap((useCase) =>
    config.enums.performanceArea.filter((option) => option.useCase === useCase.id).map((option) => ({
      ...option, groupId: useCase.id,
      groupLabel: `${config.enums.userGroup.find((group) => group.id === useCase.userGroup)?.label ?? 'Unassigned'} / ${useCase.label}`
    }))
  );

const scopedPerformanceAreas = (kpi: KpiMetric, useCaseIds: string[], fallbackToLegacy = true) => {
  if (useCaseIds.length === 0) {
    return aggregatePerformanceAreas(kpi.performanceAreasByUseCase).length
      ? aggregatePerformanceAreas(kpi.performanceAreasByUseCase)
      : kpi.performanceArea;
  }

  const scoped = kpi.performanceAreasByUseCase
    .filter((entry) => useCaseIds.includes(entry.useCase));
  if (scoped.length === 0) {
    return fallbackToLegacy ? kpi.performanceArea : [];
  }

  return aggregatePerformanceAreas(scoped);
};

const performanceAreaSortKey = (
  config: KpiPoolConfig,
  kpi: KpiMetric,
  filters: ColumnFilters,
  assignment: UseCaseAssignment | undefined,
  order: Exclude<ColumnSortOrder, undefined>
) => {
  const labels = [
    ...new Set(
      scopedPerformanceAreas(kpi, targetPerformanceAreaUseCases(config, kpi, filters, assignment), !assignment)
        .map((id) => performanceAreaLabel(config, id).trim())
        .filter(Boolean)
    )
  ].sort((left, right) => left.localeCompare(right, undefined, { sensitivity: 'base', numeric: true }));

  return order === 'asc' ? labels[0] ?? '' : labels[labels.length - 1] ?? '';
};

const targetPerformanceAreaUseCases = (config: KpiPoolConfig, kpi: KpiMetric, filters: ColumnFilters, assignment?: UseCaseAssignment) => {
  if (assignment) {
    return [assignment.useCase];
  }

  return filteredUseCaseIds(config.enums.useCase, filters.userGroups, filters.useCases);
};

const setPerformanceAreasForUseCases = (
  config: KpiPoolConfig,
  kpi: KpiMetric,
  useCaseIds: string[],
  performanceAreas: string[]
): KpiMetric => {
  const selectedIds = new Set(performanceAreas);
  if (useCaseIds.length === 0) return kpi;

  const targets = new Set(useCaseIds);
  const existingUseCases = new Set(kpi.performanceAreasByUseCase.map((entry) => entry.useCase));
  const performanceAreasForUseCase = (useCase: string) =>
    config.enums.performanceArea
      .filter((option) => option.useCase === useCase && selectedIds.has(option.id))
      .map((option) => option.id);
  const updatedEntries = kpi.performanceAreasByUseCase
    .map((entry) =>
      targets.has(entry.useCase)
        ? {
            ...entry,
            performanceAreas: performanceAreasForUseCase(entry.useCase)
          }
        : entry
    )
    .filter((entry) => targets.has(entry.useCase) || entry.performanceAreas.length > 0);

  for (const useCase of targets) {
    if (!existingUseCases.has(useCase)) {
      updatedEntries.push({
        useCase,
        performanceAreas: performanceAreasForUseCase(useCase)
      });
    }
  }

  const nextPerformanceAreasByUseCase = updatedEntries;
  return {
    ...kpi,
    performanceAreasByUseCase: nextPerformanceAreasByUseCase,
    performanceArea: aggregatePerformanceAreas(nextPerformanceAreasByUseCase)
  };
};

const hasCompiledUseCaseFilters = (kpi: KpiMetric, filters: CompiledFilters) =>
  matchesUseCaseSelection(kpi, filters.userGroups, filters.useCases);

const targetPerformanceAreaUseCasesForCompiledFilters = (
  indexes: AppIndexes,
  filters: CompiledFilters,
  assignment?: UseCaseAssignment
) => {
  if (assignment) {
    return [assignment.useCase];
  }

  if (filters.useCases.size > 0 || filters.userGroups.size > 0) {
    return [...new Set([
      ...filters.useCases,
      ...[...filters.userGroups].flatMap((userGroup) => indexes.useCaseIdsByUserGroup.get(userGroup) ?? [])
    ])];
  }

  return indexes.allUseCaseIds;
};

const hasAnySelected = (values: string[], selected: Set<string>) => values.some((id) => selected.has(id));

const hasAnyApplicableScale = (kpi: KpiMetric, scales: Set<SpatialScaleKey>) => {
  for (const scale of scales) {
    if (kpi.spatialScales[scale].applicable) {
      return true;
    }
  }

  return false;
};

const prerequisiteSearchText = (config: KpiPoolConfig, kpi: KpiMetric) =>
  `${selectedOptions(config, 'prerequisiteModule', kpi.prerequisite.modules)
    .map((option) => option.label)
    .join(' ')} ${kpi.prerequisite.kpis
    .map((id) => config.kpis.find((entry) => entry.id === id)?.name ?? '')
    .join(' ')} ${kpi.prerequisite.values}`;

const updateKpi = (config: KpiPoolConfig, kpiId: string, updater: (kpi: KpiMetric) => KpiMetric): KpiPoolConfig => ({
  ...config,
  kpis: config.kpis.map((kpi) => (kpi.id === kpiId ? updater(kpi) : kpi))
});


const preserveUnchangedEntries = <T extends { id: string }>(previous: T[], next: T[]): T[] => {
  if (previous === next) return previous;
  const previousById = new Map(previous.map((entry) => [entry.id, entry]));
  const reconciled = next.map((entry) => {
    const prior = previousById.get(entry.id);
    return prior && sameStructuredValue(prior, entry) ? prior : entry;
  });
  return previous.length === reconciled.length && previous.every((entry, index) => entry === reconciled[index])
    ? previous
    : reconciled;
};


const nextEditTimestamp = (previousTimestamp?: string) => {
  const previousTime = previousTimestamp ? Date.parse(previousTimestamp) : Number.NaN;
  return new Date(Math.max(Date.now(), Number.isFinite(previousTime) ? previousTime + 1 : 0)).toISOString();
};

const formatLastModified = (timestamp: string) => {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) {
    return timestamp;
  }

  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  }).format(date);
};

const activeFilterCount = (filters: ColumnFilters) =>
  (filters.number.trim() ? 1 : 0) + filters.scenarios.length +
  (filters.name || filters.description ? 1 : 0) +
  (filters.status ? 1 : 0) +
  filters.noteLabels.length +
  (filters.formula ? 1 : 0) +
  filters.sourceItems.length + filters.sourceTables.length + filters.sourceFlags.length + Number(Boolean(filters.sourceStatus)) +
  filters.prerequisiteModules.length +
  filters.scales.length +
  filters.userGroups.length +
  filters.useCases.length +
  filters.enums.performanceArea.length +
  categoryFields.reduce((sum, category) => sum + filters.enums[category].length, 0);

const matchesFilters = (indexes: AppIndexes, kpi: KpiMetric, filters: CompiledFilters, pinnedNameFilterIds: Set<string>, assignment?: UseCaseAssignment) => {
  const search = indexes.searchByKpiId.get(kpi.id);
  if (
    filters.name &&
    !pinnedNameFilterIds.has(kpi.id) &&
    !search?.name.includes(filters.name) &&
    !search?.description.includes(filters.name)
  ) {
    return false;
  }

  if (filters.nameOnly) {
    return true;
  }

  if (filters.status && kpi.status !== filters.status) {
    return false;
  }

  if (!matchesKpiNumberAndScenario(kpi, filters.source.number, filters.source.scenarios)) return false;

  if (filters.noteLabels.size > 0 && !kpi.noteLabels.some((id) => filters.noteLabels.has(id))) {
    return false;
  }

  if (filters.description && !search?.name.includes(filters.description) && !search?.description.includes(filters.description)) {
    return false;
  }

  if (filters.formula && !search?.formula.includes(filters.formula)) {
    return false;
  }

  if (!matchesSourceFilters(search?.sources, filters.sourceKeys, filters.sourceFlags, filters.sourceStatus)) {
    return false;
  }

  if (filters.prerequisiteModules.size > 0 && !hasAnySelected(kpi.prerequisite.modules, filters.prerequisiteModules)) {
    return false;
  }

  if (filters.scales.size > 0 && !hasAnyApplicableScale(kpi, filters.scales)) {
    return false;
  }

  if (!hasCompiledUseCaseFilters(kpi, filters)) {
    return false;
  }

  if (
    filters.enums.performanceArea.size > 0 &&
    !scopedPerformanceAreas(kpi, targetPerformanceAreaUseCasesForCompiledFilters(indexes, filters, assignment), !assignment).some(
      (performanceArea) => filters.enums.performanceArea.has(performanceArea)
    )
  ) {
    return false;
  }

  for (const category of categoryFields) {
    const selected = filters.enums[category];
    if (selected.size > 0 && !hasAnySelected(kpi[category], selected)) {
      return false;
    }
  }

  return true;
};

const createKpiMatchingFilters = (filters: ColumnFilters, config: KpiPoolConfig): KpiMetric => {
  const kpi = createBlankKpi();
  const nameFilter = filters.name.trim();
  const descriptionFilter = filters.description.trim();
  const formulaFilter = filters.formula.trim();
  const userGroups =
    filters.userGroups.length > 0
      ? filters.userGroups
      : filters.useCases.length > 0
        ? [
            ...new Set(
              filters.useCases
                .map((id) => config.enums.useCase.find((option) => option.id === id)?.userGroup)
                .filter(Boolean) as string[]
            )
          ]
        : [];
  const performanceTargetUseCases = filters.useCases.length || filters.enums.performanceArea.length
    ? filteredUseCaseIds(config.enums.useCase, filters.userGroups, filters.useCases)
    : [];
  const userGroupsForUseCases = [
    ...new Set(
      performanceTargetUseCases
        .map((id) => config.enums.useCase.find((option) => option.id === id)?.userGroup)
        .filter(Boolean) as string[]
    )
  ];
  const nextUserGroups = [...new Set([...userGroups, ...userGroupsForUseCases])];
  const performanceAreaFilterIds = new Set(filters.enums.performanceArea);
  const performanceAreasForUseCase = (useCase: string) =>
    config.enums.performanceArea
      .filter((option) => option.useCase === useCase && performanceAreaFilterIds.has(option.id))
      .map((option) => option.id);
  const performanceAreasByUseCase = performanceTargetUseCases.map((useCase) => ({
    useCase,
    performanceAreas: performanceAreasForUseCase(useCase)
  }));

  return {
    ...kpi,
    name: nameFilter || kpi.name,
    scenarioType: filters.scenarios.length === 1 ? filters.scenarios[0] : kpi.scenarioType,
    status: filters.status || (filters.noteLabels.length ? 'Question' : kpi.status),
    noteLabels: [...filters.noteLabels],
    description: {
      overview: descriptionFilter,
      formulaComment: '',
      formulas: formulaFilter
        ? [
            {
              name: 'Formula',
              items: [
                {
                  tag: 'Formula 1',
                  formula: formulaFilter,
                  leftExpression: '',
                  rightExpression: formulaFilter,
                  generalExplanation: formulaFilter,
                  terms: []
                }
              ]
            }
          ]
        : []
    },
    prerequisite: {
      modules: [...filters.prerequisiteModules],
      kpis: [],
      values: ''
    },
    spatialScales: {
      ...kpi.spatialScales,
      ...Object.fromEntries(
        filters.scales.map((scale) => [
          scale,
          {
            ...kpi.spatialScales[scale],
            applicable: true,
            isBasicUnit: true
          }
        ])
      )
    },
    previousApplication: [...filters.enums.previousApplication],
    federalRequirement: [...filters.enums.federalRequirement],
    performanceArea: aggregatePerformanceAreas(performanceAreasByUseCase),
    performanceAreasByUseCase,
    notesByUseCase: [],
    userGroupUseCases: nextUserGroups.map((userGroup) => ({
      userGroup,
      useCases: performanceTargetUseCases.filter((id) => config.enums.useCase.find((option) => option.id === id)?.userGroup === userGroup)
    }))
  };
};

const duplicateKpiMetric = (kpi: KpiMetric, focusAssignment?: UseCaseAssignment): KpiMetric => {
  const performanceAreasByUseCase = kpi.performanceAreasByUseCase
    .filter((entry) => !focusAssignment || entry.useCase === focusAssignment.useCase)
    .map((entry) => ({
      useCase: entry.useCase,
      performanceAreas: [...entry.performanceAreas]
    }));

  return {
    displayNumber: null,
    linkNetwork: kpi.linkNetwork,
    displayTransfer: kpi.displayTransfer,
    status: kpi.status,
    unit: kpi.unit,
    scenarioType: kpi.scenarioType,
    scenarioNames: [...kpi.scenarioNames],
    id: createBlankKpi().id,
    lastModified: new Date().toISOString(),
    name: `${kpi.name || 'Untitled KPI'} Copy`,
    note: kpi.note,
    noteLabels: [...kpi.noteLabels],
    dimensions: kpi.dimensions.map((dimension) => ({
      ...dimension,
      id: createLocalId('kpi-dimension'),
      options: [...dimension.options]
    })),
    sources: kpi.sources.map((source) => ({ ...source, id: createLocalId('kpi-source') })),
    description: {
      overview: kpi.description.overview,
      formulaComment: kpi.description.formulaComment,
      formulas: kpi.description.formulas.map((group) => ({
        name: group.name,
        items: group.items.map((item) => ({
          ...item,
          terms: item.terms.map((term) => ({ ...term }))
        }))
      }))
    },
    prerequisite: {
      modules: [...kpi.prerequisite.modules],
      kpis: [...kpi.prerequisite.kpis],
      values: kpi.prerequisite.values
    },
    spatialScales: Object.fromEntries(spatialScaleKeys.map((scale) => [scale, { ...kpi.spatialScales[scale] }])) as KpiMetric['spatialScales'],
    previousApplication: [...kpi.previousApplication],
    federalRequirement: [...kpi.federalRequirement],
    performanceArea: focusAssignment ? aggregatePerformanceAreas(performanceAreasByUseCase) : [...kpi.performanceArea],
    performanceAreasByUseCase,
    notesByUseCase: kpi.notesByUseCase
      .filter((entry) => !focusAssignment || entry.useCase === focusAssignment.useCase)
      .map((entry) => ({
        useCase: entry.useCase,
        note: entry.note
      })),
    userGroupUseCases: focusAssignment
      ? [{ userGroup: focusAssignment.userGroup, useCases: [focusAssignment.useCase] }]
      : kpi.userGroupUseCases.map((entry) => ({
          userGroup: entry.userGroup,
          useCases: [...entry.useCases]
        }))
  };
};

function WarningBar({ warnings, onDismiss }: { warnings: string[]; onDismiss: () => void }) {
  const [expanded, setExpanded] = useState(false);
  if (warnings.length === 0) {
    return null;
  }

  return (
    <section className="warning-bar">
      <button className="warning-summary" type="button" onClick={() => setExpanded((value) => !value)}>
        <AlertTriangle size={15} aria-hidden="true" />
        <span>{warnings.length} configuration warning{warnings.length === 1 ? '' : 's'}</span>
        <ChevronDown size={15} aria-hidden="true" className={expanded ? 'rotate' : ''} />
      </button>
      <button className="icon-button" type="button" aria-label="Dismiss warnings" title="Dismiss warnings" onClick={onDismiss}>
        <X size={15} aria-hidden="true" />
      </button>
      {expanded ? (
        <ul className="warning-list">
          {warnings.map((warning, index) => (
            <li key={`${warning}-${index}`}>{warning}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function TextHeaderFilter({
  label,
  value,
  placeholder,
  onChange,
  status,
  onStatusChange,
  noteLabelOptions = [],
  noteLabels = [],
  onNoteLabelsChange
}: {
  label: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  status?: KpiStatus | '';
  onStatusChange?: (value: KpiStatus | '') => void;
  noteLabelOptions?: { id: string; name: string }[];
  noteLabels?: string[];
  onNoteLabelsChange?: (value: string[]) => void;
}) {
  const activeCount = (value ? 1 : 0) + (status ? 1 : 0) + noteLabels.length;
  return (
    <div className="header-control">
      <div className="header-title">
        <span>{label}</span>
        {activeCount ? <strong>{activeCount}</strong> : null}
        {status !== undefined && onStatusChange ? (
          <div className="note-filter-actions">
            <select className="kpi-status-filter" aria-label="Filter KPIs by status" value={status} onChange={(event) => onStatusChange(event.target.value as KpiStatus | '')}>
              <option value="">All statuses</option>
              {kpiStatuses.map((status) => <option key={status}>{status}</option>)}
            </select>
            {onNoteLabelsChange ? (
              <NoteLabelHeaderFilter
                options={noteLabelOptions}
                value={noteLabels}
                onChange={onNoteLabelsChange}
              />
            ) : null}
          </div>
        ) : null}
      </div>
      <label className="header-search">
        <Search size={13} aria-hidden="true" />
        <input value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
      </label>
    </div>
  );
}

function NameHeaderFilter({ filters, config, onChange }: {
  filters: ColumnFilters;
  config: KpiPoolConfig;
  onChange: (next: ColumnFilters) => void;
}) {
  const [open, setOpen] = useState(false);
  const controlRef = useCloseOnOutsideClick<HTMLDivElement>(open, () => setOpen(false));
  const activeCount = Number(Boolean(filters.name || filters.description)) + Number(Boolean(filters.number.trim())) +
    Number(Boolean(filters.status)) + filters.scenarios.length + filters.noteLabels.length;
  return <div className="header-control header-popover-control" ref={controlRef}>
    <div className="header-title"><span>Name / Description</span>{activeCount ? <strong>{activeCount}</strong> : null}</div>
    <button className="header-filter-button" type="button" aria-label="Filter KPI names, numbers, status and scenario" aria-expanded={open} onClick={() => setOpen(!open)}>
      <ListFilter size={13} aria-hidden="true" /><span>{activeCount ? `${activeCount} active filters` : 'Any'}</span><ChevronDown size={13} className={open ? 'rotate' : ''} />
    </button>
    {open ? <div className="popup-surface header-popover name-filter-popover" role="dialog" aria-label="Filter Name / Description">
      <div className="name-filter-search-row">
        <label className="header-search"><Search size={13} aria-hidden="true" />
          <input aria-label="Match KPI name or description" value={filters.name || filters.description} placeholder="Name / description…" onChange={(event) => onChange({ ...filters, name: event.target.value, description: '' })} />
        </label>
        <label className="header-search" title="Match an exact KPI number"><span aria-hidden="true">#</span>
          <input aria-label="Match KPI number" inputMode="decimal" value={filters.number} placeholder="Number" onChange={(event) => onChange({ ...filters, number: event.target.value })} />
        </label>
      </div>
      <div className="name-filter-options-row">
        <select aria-label="Filter KPIs by status" value={filters.status} onChange={(event) => onChange({ ...filters, status: event.target.value as KpiStatus | '' })}>
          <option value="">All statuses</option>{kpiStatuses.map((status) => <option key={status}>{status}</option>)}
        </select>
        <NoteLabelHeaderFilter options={config.noteLabels} value={filters.noteLabels} onChange={(noteLabels) => onChange({ ...filters, noteLabels })} />
        <button className="text-action" type="button" disabled={!activeCount} onClick={() => onChange({ ...filters, name: '', description: '', number: '', status: '', scenarios: [], noteLabels: [] })}>Clear</button>
      </div>
      <div className="name-filter-scenarios" title="Match any selected scenario; none selected matches all">
        <div className="source-scope-buttons" role="group" aria-label="Filter KPIs by scenario">
          {kpiScenarioTypes.map((scenario) => <button key={scenario} type="button" aria-pressed={filters.scenarios.includes(scenario)} className={filters.scenarios.includes(scenario) ? 'is-active' : ''} onClick={() => onChange({ ...filters, scenarios: filters.scenarios.includes(scenario) ? filters.scenarios.filter((entry) => entry !== scenario) : [...filters.scenarios, scenario] })}>{scenario}</button>)}
        </div>
      </div>
    </div> : null}
  </div>;
}

function NoteLabelHeaderFilter({
  options,
  value,
  onChange
}: {
  options: { id: string; name: string }[];
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const controlRef = useCloseOnOutsideClick<HTMLDivElement>(open, () => setOpen(false));
  const toggleLabel = (id: string) => {
    onChange(value.includes(id) ? value.filter((selected) => selected !== id) : [...value, id]);
  };

  return (
    <div className="note-label-filter-control" ref={controlRef}>
      <button
        className={`note-label-filter-button ${value.length ? 'is-active' : ''}`}
        type="button"
        aria-label={value.length ? `Filter notes by label, ${value.length} selected` : 'Filter notes by label'}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={options.length ? 'Filter notes by label' : 'No note labels available'}
        disabled={options.length === 0 && value.length === 0}
        onClick={() => setOpen((current) => !current)}
      >
        <Tags size={11} aria-hidden="true" />
        {value.length ? <span>{value.length}</span> : null}
      </button>
      {open ? (
        <div className="popup-surface header-popover note-label-filter-popover" role="dialog" aria-label="Filter notes by label">
          <div className="note-label-filter-heading">
            <strong>Note labels</strong>
            <button className="text-action" type="button" disabled={value.length === 0} onClick={() => onChange([])}>Clear</button>
          </div>
          <small>Matches any selected label</small>
          {options.map((option) => (
            <label className="check-row" key={option.id}>
              <input type="checkbox" checked={value.includes(option.id)} onChange={() => toggleLabel(option.id)} />
              <span>{option.name}</span>
            </label>
          ))}
          {options.length === 0 ? <span className="empty-option">No note labels available</span> : null}
        </div>
      ) : null}
    </div>
  );
}

type HeaderFilterOption = { id: string; label: string; groupId?: string; groupLabel?: string; isGroup?: boolean; covered?: boolean };

function HeaderMultiSelect({
  label,
  options,
  value,
  onChange
}: {
  label: string;
  options: HeaderFilterOption[];
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const controlRef = useCloseOnOutsideClick<HTMLDivElement>(open, () => setOpen(false));
  const selectedLabels = options.filter((option) => value.includes(option.id)).map((option) => option.label);

  const toggleOption = (id: string) => {
    onChange(value.includes(id) ? value.filter((selected) => selected !== id) : [...value, id]);
  };

  return (
    <div className="header-popover-control" ref={controlRef}>
      <button className="header-filter-button" type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen((next) => !next)}>
        <ListFilter size={13} aria-hidden="true" />
        <span>{selectedLabels.length ? selectedLabels.join(', ') : 'Any'}</span>
        <ChevronDown size={13} aria-hidden="true" className={open ? 'rotate' : ''} />
      </button>
      {open ? (
        <div className="popup-surface header-popover" role="dialog" aria-label={label}>
          <div className="popover-title">{label}</div>
          <button className="text-action" type="button" disabled={!value.length} onClick={() => onChange([])}>Clear</button>
          {options.length === 0 ? <span className="empty-option">No options</span> : null}
          {options.map((option, index) => (
            <div key={option.id}>
              {option.groupLabel && (index === 0 || options[index - 1].groupId !== option.groupId) ? (
                <div className="filter-option-group">{option.groupLabel}</div>
              ) : null}
              <label className={`check-row ${option.isGroup ? 'filter-group-choice' : option.groupId ? 'filter-child-choice' : ''}`}>
                <input type="checkbox" checked={value.includes(option.id) || Boolean(option.covered)} disabled={option.covered}
                  onChange={() => toggleOption(option.id)} />
                <span>{option.label}</span>
              </label>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ScaleHeaderFilter({
  config,
  onConfigChange,
  value,
  onChange
}: {
  config: KpiPoolConfig;
  onConfigChange: (next: KpiPoolConfig) => void;
  value: SpatialScaleKey[];
  onChange: (next: SpatialScaleKey[]) => void;
}) {
  return (
    <div className="header-control">
      <div className="header-title">
        <span>Spatial Scales</span><SpatialScaleController config={config} onChange={onConfigChange} />
        {value.length ? <strong>{value.length}</strong> : null}
      </div>
      <HeaderMultiSelect
        label="Filter spatial scales"
        options={spatialScaleKeys.map((scale) => ({ id: scale, label: config.spatialScaleDefinitions[scale].name }))}
        value={value}
        onChange={(next) => onChange(next as SpatialScaleKey[])}
      />
    </div>
  );
}

function ColumnVisibilityControl({
  hiddenCategories,
  onToggle
}: {
  hiddenCategories: KpiEnumCategoryKey[];
  onToggle: (category: KpiEnumCategoryKey) => void;
}) {
  const [open, setOpen] = useState(false);
  const controlRef = useCloseOnOutsideClick<HTMLDivElement>(open, () => setOpen(false));
  const hiddenCount = hiddenCategories.length;

  return (
    <div className="column-visibility-control" ref={controlRef}>
      <button
        className={`mini-icon-button column-visibility-button ${hiddenCount ? 'has-hidden' : ''}`}
        type="button"
        aria-label="Show or hide less-used columns"
        title="Show or hide columns"
        onClick={() => setOpen((next) => !next)}
      >
        <Columns3 size={13} aria-hidden="true" />
        {hiddenCount ? <span>{hiddenCount}</span> : null}
      </button>
      {open ? (
        <div className="popup-surface header-popover column-visibility-popover">
          <div className="popover-title">Columns</div>
          {categoryFields.map((category) => (
            <label className="check-row" key={category}>
              <input
                type="checkbox"
                checked={!hiddenCategories.includes(category)}
                onChange={() => onToggle(category)}
              />
              <span>{enumCategoryLabels[category]}</span>
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );
}

type EnumHeaderProps = {
  config: KpiPoolConfig;
  category: EnumCategoryKey;
  filter: string[];
  onFilterChange: (next: string[]) => void;
  onConfigChange: (next: KpiPoolConfig) => void;
  filterOptions?: HeaderFilterOption[];
  manageOptions?: EnumOption[];
  useCaseUserGroupOptions?: EnumOption[];
  performanceAreaUseCaseOptions?: EnumOption[];
  onCascadeUseCaseDelete?: (ids: string[]) => void;
};

function EnumHeader(props: EnumHeaderProps) {
  const { config, category, filter, onFilterChange, filterOptions } = props;
  const [manageOpen, setManageOpen] = useState(false);
  const managerRef = useCloseOnOutsideClick<HTMLDivElement>(manageOpen, () => setManageOpen(false));
  return (
    <div className="header-control">
      <div className="header-title">
        <span>{enumCategoryLabels[category]}</span>
        {filter.length ? <strong>{filter.length}</strong> : null}
        <div className="enum-manager-control" ref={managerRef}>
          <button className="mini-icon-button" type="button"
            aria-label={`Manage ${enumCategoryLabels[category]}`} title={`Manage ${enumCategoryLabels[category]}`}
            aria-expanded={manageOpen} onClick={() => setManageOpen((next) => !next)}>
            <Settings2 size={13} aria-hidden="true" />
          </button>
          {manageOpen ? <div className="popup-surface enum-popover"><EnumDefinitionEditor {...props} /></div> : null}
        </div>
      </div>
      <HeaderMultiSelect label={`Filter ${enumCategoryLabels[category]}`}
        options={filterOptions ?? config.enums[category]} value={filter} onChange={onFilterChange} />
    </div>
  );
}

function EnumDefinitionEditor({
  config, category, filter, onFilterChange, onConfigChange, manageOptions,
  useCaseUserGroupOptions, performanceAreaUseCaseOptions, onCascadeUseCaseDelete
}: EnumHeaderProps) {
  const [newUseCaseUserGroup, setNewUseCaseUserGroup] = useState('');
  const [newPerformanceAreaUseCase, setNewPerformanceAreaUseCase] = useState('');
  const draggedOptionIdRef = useRef<string | null>(null);
  const [optionDragOver, setOptionDragOver] = useState<{ id: string; position: DropPosition } | null>(null);
  const clearOptionDrag = () => {
    draggedOptionIdRef.current = null;
    setOptionDragOver(null);
  };
  useEffect(clearOptionDrag, [newUseCaseUserGroup, newPerformanceAreaUseCase]);
  const allManagerOptions = manageOptions ?? config.enums[category];
  const addUseCaseUserGroupOptions = useCaseUserGroupOptions ?? config.enums.userGroup;
  const addPerformanceAreaUseCaseOptions = performanceAreaUseCaseOptions ?? config.enums.useCase;
  const performanceAreaUseCaseGroups = [
    ...config.enums.userGroup.map((group) => ({
      id: group.id,
      label: group.label,
      options: addPerformanceAreaUseCaseOptions.filter((option) => option.userGroup === group.id)
    })),
    {
      id: 'unassigned',
      label: 'Unassigned',
      options: addPerformanceAreaUseCaseOptions.filter((option) => !config.enums.userGroup.some((group) => group.id === option.userGroup))
    }
  ].filter((group) => group.options.length > 0);
  const managerOptions =
    category === 'useCase'
      ? allManagerOptions.filter((option) => option.userGroup === newUseCaseUserGroup)
      : category === 'performanceArea'
        ? allManagerOptions.filter((option) => option.useCase === newPerformanceAreaUseCase)
      : allManagerOptions;

  useEffect(() => {
    if (category !== 'useCase') {
      return;
    }

    if (!newUseCaseUserGroup || !addUseCaseUserGroupOptions.some((option) => option.id === newUseCaseUserGroup)) {
      setNewUseCaseUserGroup(addUseCaseUserGroupOptions[0]?.id ?? '');
    }
  }, [category, addUseCaseUserGroupOptions, newUseCaseUserGroup]);

  useEffect(() => {
    if (category !== 'performanceArea') {
      return;
    }

    if (
      !newPerformanceAreaUseCase ||
      !addPerformanceAreaUseCaseOptions.some((option) => option.id === newPerformanceAreaUseCase)
    ) {
      setNewPerformanceAreaUseCase(addPerformanceAreaUseCaseOptions[0]?.id ?? '');
    }
  }, [category, addPerformanceAreaUseCaseOptions, newPerformanceAreaUseCase]);

  const updatePerformanceAreaOption = (targetOption: EnumOption, field: 'label' | 'description', value: string) => {
    const targetUseCase = targetOption.useCase ?? newPerformanceAreaUseCase;
    const targetIndex = config.enums.performanceArea.findIndex(
      (option) => option.id === targetOption.id && option.useCase === targetUseCase
    );
    if (!targetUseCase || targetIndex < 0) {
      return;
    }

    const originalOption = config.enums.performanceArea[targetIndex];
    const referencedUseCases = new Set(
      config.kpis.flatMap((kpi) =>
        kpi.performanceAreasByUseCase
          .filter((entry) => entry.performanceAreas.includes(originalOption.id))
          .map((entry) => entry.useCase)
      )
    );
    const sameIdOptionCount = config.enums.performanceArea.filter((option) => option.id === originalOption.id).length;
    const isSharedAcrossUseCases =
      sameIdOptionCount > 1 || [...referencedUseCases].some((useCase) => useCase !== targetUseCase);
    const editedOption = isSharedAcrossUseCases
      ? {
          ...createEnumOption(originalOption.label, undefined, targetUseCase),
          description: originalOption.description
        }
      : originalOption;
    const nextOptions = isSharedAcrossUseCases
      ? config.enums.performanceArea.filter((option) => option.id !== originalOption.id)
      : [...config.enums.performanceArea];
    const replacementByUseCase = new Map<string, string>();
    const replacementForUseCase = (useCase: string) => {
      const cached = replacementByUseCase.get(useCase);
      if (cached) {
        return cached;
      }

      const existing = nextOptions.find(
        (option, index) => index !== targetIndex && option.useCase === useCase && option.label === originalOption.label
      );
      if (existing) {
        replacementByUseCase.set(useCase, existing.id);
        return existing.id;
      }

      const created = {
        ...createEnumOption(originalOption.label, undefined, useCase),
        description: originalOption.description
      };
      nextOptions.push(created);
      replacementByUseCase.set(useCase, created.id);
      return created.id;
    };

    if (isSharedAcrossUseCases) {
      for (const option of config.enums.performanceArea) {
        if (option.id === originalOption.id && option.useCase && option.useCase !== targetUseCase) {
          replacementForUseCase(option.useCase);
        }
      }
    }

    const kpis = config.kpis.map((kpi) => {
      const performanceAreasByUseCase = kpi.performanceAreasByUseCase.map((entry) => {
        if (!entry.performanceAreas.includes(originalOption.id)) {
          return entry;
        }

        const replacementId = entry.useCase === targetUseCase ? editedOption.id : replacementForUseCase(entry.useCase);
        return {
          ...entry,
          performanceAreas: [...new Set(entry.performanceAreas.map((id) => (id === originalOption.id ? replacementId : id)))]
        };
      });

      return {
        ...kpi,
        performanceAreasByUseCase,
        performanceArea: aggregatePerformanceAreas(performanceAreasByUseCase)
      };
    });

    const nextOption = {
      ...editedOption,
      useCase: targetUseCase,
      [field]: value
    };
    if (isSharedAcrossUseCases) {
      nextOptions.push(nextOption);
    } else {
      nextOptions[targetIndex] = nextOption;
    }

    onConfigChange({
      ...config,
      enums: {
        ...config.enums,
        performanceArea: nextOptions
      },
      kpis
    });
  };

  const updateOption = (option: EnumOption, field: 'label' | 'description', value: string) => {
    if (category === 'performanceArea') {
      updatePerformanceAreaOption(option, field, value);
      return;
    }

    onConfigChange({
      ...config,
      enums: {
        ...config.enums,
        [category]: config.enums[category].map((entry) => (entry.id === option.id ? { ...entry, [field]: value } : entry))
      }
    });
  };

  const addOption = () => {
    if (category === 'useCase' && !newUseCaseUserGroup) {
      return;
    }
    if (category === 'performanceArea' && !newPerformanceAreaUseCase) {
      return;
    }

    onConfigChange({
      ...config,
      enums: {
        ...config.enums,
        [category]: [
          ...config.enums[category],
          category === 'useCase'
            ? createEnumOption('New option', newUseCaseUserGroup)
            : category === 'performanceArea'
              ? createEnumOption('New option', undefined, newPerformanceAreaUseCase)
              : createEnumOption()
        ]
      }
    });
  };

  const deleteOption = (targetOption: EnumOption) => {
    const optionId = targetOption.id;
    const option = category === 'performanceArea'
      ? config.enums.performanceArea.find((entry) => entry.id === targetOption.id && entry.useCase === targetOption.useCase)
      : config.enums[category].find((entry) => entry.id === optionId);
    const ownedUseCaseIds =
      category === 'userGroup' ? config.enums.useCase.filter((entry) => entry.userGroup === optionId).map((entry) => entry.id) : [];
    const ownedUseCaseIdSet = new Set(ownedUseCaseIds);
    const affected = config.kpis.filter((kpi) => kpiEnumReferences(kpi, category).includes(optionId));
    const affectedNames = affected.map((kpi) => kpi.name).join(', ');
    const prompt = affected.length
      ? `Delete "${option?.label}" and remove it from ${affected.length} KPI(s): ${affectedNames}${
          ownedUseCaseIds.length ? `? This will also delete ${ownedUseCaseIds.length} owned use case option(s).` : '?'
        }`
      : `Delete "${option?.label}"?`;
    if (!window.confirm(prompt)) {
      return;
    }

    if (category === 'userGroup') {
      const ownedPerformanceAreaIds = config.enums.performanceArea
        .filter((entry) => entry.useCase && ownedUseCaseIdSet.has(entry.useCase))
        .map((entry) => entry.id);
      const ownedPerformanceAreaIdSet = new Set(ownedPerformanceAreaIds);
      onConfigChange({
        ...config,
        enums: {
          ...config.enums,
          userGroup: config.enums.userGroup.filter((entry) => entry.id !== optionId),
          useCase: config.enums.useCase.filter((entry) => !ownedUseCaseIdSet.has(entry.id)),
          performanceArea: config.enums.performanceArea.filter((entry) => !ownedPerformanceAreaIdSet.has(entry.id))
        },
        kpis: config.kpis.map((kpi) => {
          const performanceAreasByUseCase = kpi.performanceAreasByUseCase.filter((entry) => !ownedUseCaseIdSet.has(entry.useCase));
          return {
            ...kpi,
            userGroupUseCases: kpi.userGroupUseCases
              .filter((entry) => entry.userGroup !== optionId)
              .map((entry) => ({
                ...entry,
                useCases: entry.useCases.filter((id) => !ownedUseCaseIdSet.has(id))
            })),
            performanceAreasByUseCase,
            performanceArea: aggregatePerformanceAreas(performanceAreasByUseCase),
            notesByUseCase: kpi.notesByUseCase.filter((entry) => !ownedUseCaseIdSet.has(entry.useCase))
          };
        })
      });
      onFilterChange(filter.filter((id) => id !== optionId));
      onCascadeUseCaseDelete?.(ownedUseCaseIds);
      return;
    }

    if (category === 'useCase') {
      const ownedPerformanceAreaIds = config.enums.performanceArea
        .filter((entry) => entry.useCase === optionId)
        .map((entry) => entry.id);
      const ownedPerformanceAreaIdSet = new Set(ownedPerformanceAreaIds);
      onConfigChange({
        ...config,
        enums: {
          ...config.enums,
          useCase: config.enums.useCase.filter((entry) => entry.id !== optionId),
          performanceArea: config.enums.performanceArea.filter((entry) => !ownedPerformanceAreaIdSet.has(entry.id))
        },
        kpis: config.kpis.map((kpi) => {
          const performanceAreasByUseCase = kpi.performanceAreasByUseCase.filter((entry) => entry.useCase !== optionId);
          return {
            ...withKpiEnumReferences(
              {
                ...kpi,
                performanceAreasByUseCase,
                performanceArea: aggregatePerformanceAreas(performanceAreasByUseCase)
              },
              'useCase',
              kpiEnumReferences(kpi, 'useCase').filter((id) => id !== optionId)
            ),
            performanceAreasByUseCase,
            performanceArea: aggregatePerformanceAreas(performanceAreasByUseCase).filter((id) => !ownedPerformanceAreaIdSet.has(id)),
            notesByUseCase: kpi.notesByUseCase.filter((entry) => entry.useCase !== optionId)
          };
        })
      });
      onFilterChange(filter.filter((id) => id !== optionId));
      onCascadeUseCaseDelete?.([optionId]);
      return;
    }

    if (category === 'performanceArea') {
      const targetUseCase = option?.useCase;
      if (!targetUseCase) {
        return;
      }

      const nextOptions = config.enums.performanceArea.filter(
        (entry) => !(entry.id === optionId && entry.useCase === targetUseCase)
      );
      const replacementByUseCase = new Map<string, string>();
      const replacementForUseCase = (useCase: string) => {
        const cached = replacementByUseCase.get(useCase);
        if (cached) {
          return cached;
        }

        const existing = nextOptions.find(
          (entry) => entry.useCase === useCase && entry.label === option.label
        );
        if (existing) {
          replacementByUseCase.set(useCase, existing.id);
          return existing.id;
        }

        const created = {
          ...createEnumOption(option.label, undefined, useCase),
          description: option.description
        };
        nextOptions.push(created);
        replacementByUseCase.set(useCase, created.id);
        return created.id;
      };

      const nextKpis = config.kpis.map((kpi) => {
        const performanceAreasByUseCase = kpi.performanceAreasByUseCase.map((entry) => ({
          ...entry,
          performanceAreas: entry.useCase === targetUseCase
            ? entry.performanceAreas.filter((id) => id !== optionId)
            : entry.performanceAreas.map((id) => (id === optionId ? replacementForUseCase(entry.useCase) : id))
        }));
        return {
          ...kpi,
          performanceAreasByUseCase,
          performanceArea: aggregatePerformanceAreas(performanceAreasByUseCase)
        };
      });

      onConfigChange({
        ...config,
        enums: {
          ...config.enums,
          performanceArea: nextOptions
        },
        kpis: nextKpis
      });
      onFilterChange(filter.filter((id) => id !== optionId));
      return;
    }

    onConfigChange({
      ...config,
      enums: {
        ...config.enums,
        [category]: config.enums[category].filter((entry) => entry.id !== optionId)
      },
      kpis: config.kpis.map((kpi) =>
        withKpiEnumReferences(
          kpi,
          category,
          kpiEnumReferences(kpi, category).filter((id) => id !== optionId)
        )
      )
    });
    onFilterChange(filter.filter((id) => id !== optionId));
  };

  const reorderable = category === 'performanceArea' || category === 'userGroup' || category === 'useCase';

  return (
    <section className="enum-definition-section" aria-label={`${enumCategoryLabels[category]} definitions`}>
              <div className="popover-heading">
                <strong>{enumCategoryLabels[category]}</strong>
                {category === 'useCase' ? (
                  <label className="enum-add-group">
                    <span>User group</span>
                    <select value={newUseCaseUserGroup} onChange={(event) => setNewUseCaseUserGroup(event.target.value)}>
                      {addUseCaseUserGroupOptions.map((option) => (
                        <option value={option.id} key={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                {category === 'performanceArea' ? (
                  <label className="enum-add-group">
                    <span>Use case</span>
                    <select value={newPerformanceAreaUseCase} onChange={(event) => setNewPerformanceAreaUseCase(event.target.value)}>
                      {performanceAreaUseCaseGroups.map((group) => (
                        <optgroup label={group.label} key={group.id}>
                          {group.options.map((option) => (
                            <option value={option.id} key={option.id}>{option.label}</option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                ) : null}
                <button
                  className="secondary-action tiny"
                  type="button"
                  onClick={addOption}
                  disabled={
                    (category === 'useCase' && !newUseCaseUserGroup) ||
                    (category === 'performanceArea' && !newPerformanceAreaUseCase)
                  }
                >
                  <Plus size={12} aria-hidden="true" />
                  Add option
                </button>
              </div>
              {category === 'useCase' && config.enums.userGroup.length === 0 ? (
                <span className="empty-option">Add a user group before adding use cases.</span>
              ) : null}
              {category === 'performanceArea' && addPerformanceAreaUseCaseOptions.length === 0 ? (
                <span className="empty-option">Add a use case before adding performance areas.</span>
              ) : null}
              <div className="enum-edit-list">
                {managerOptions.length === 0 ? (
                  <span className="empty-option">
                    {category === 'useCase' && newUseCaseUserGroup
                      ? 'No use cases for this user group.'
                      : category === 'performanceArea' && newPerformanceAreaUseCase
                        ? 'No performance areas for this use case.'
                        : 'No options in this category.'}
                  </span>
                ) : null}
                {managerOptions.map((option) => (
                  <div
                    className={`enum-edit-row ${reorderable ? 'reorderable-enum-row' : ''} ${optionDragOver?.id === option.id ? `is-drag-over-${optionDragOver.position}` : ''}`}
                    key={`${option.id}-${option.useCase ?? option.userGroup ?? ''}`}
                    onDragOver={(event) => {
                      const sourceId = draggedOptionIdRef.current;
                      if (!reorderable || !sourceId || !managerOptions.some((entry) => entry.id === sourceId)) return;
                      event.preventDefault();
                      event.stopPropagation();
                      event.dataTransfer.dropEffect = 'move';
                      if (sourceId === option.id) { setOptionDragOver(null); return; }
                      const rect = event.currentTarget.getBoundingClientRect();
                      setOptionDragOver({ id: option.id, position: event.clientY < rect.top + rect.height / 2 ? 'before' : 'after' });
                    }}
                    onDragLeave={(event) => {
                      if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
                      setOptionDragOver((current) => current?.id === option.id ? null : current);
                    }}
                    onDrop={(event) => {
                      const sourceId = draggedOptionIdRef.current;
                      if (!reorderable || !sourceId) return;
                      event.preventDefault();
                      event.stopPropagation();
                      const rect = event.currentTarget.getBoundingClientRect();
                      const position = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                      const nextOptions = reorderEnumOption(config.enums[category], sourceId, option.id, position, managerOptions.map((entry) => entry.id));
                      if (nextOptions !== config.enums[category]) {
                        onConfigChange({ ...config, enums: { ...config.enums, [category]: nextOptions } });
                      }
                      clearOptionDrag();
                    }}
                  >
                    {reorderable ? (
                      <button className="mini-icon-button drag-handle" type="button" draggable
                        aria-label={`Drag ${option.label} to reorder`} title="Drag to reorder"
                        onDragStart={(event) => {
                          event.stopPropagation();
                          draggedOptionIdRef.current = option.id;
                          event.dataTransfer.effectAllowed = 'move';
                          event.dataTransfer.setData('text/plain', option.id);
                        }}
                        onDragEnd={clearOptionDrag}
                      ><GripVertical size={13} aria-hidden="true" /></button>
                    ) : null}
                    <input aria-label={`${enumCategoryLabels[category]} name`} value={option.label} onChange={(event) => updateOption(option, 'label', event.target.value)} />
                    <input
                      aria-label={`${option.label || enumCategoryLabels[category]} description`}
                      value={option.description ?? ''}
                      placeholder="Description"
                      onChange={(event) => updateOption(option, 'description', event.target.value)}
                    />
                    <button
                      className="mini-icon-button danger"
                      type="button"
                      aria-label={`Delete ${option.label}`}
                      title="Delete domain option"
                      onClick={() => deleteOption(option)}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
    </section>
  );
}

function UseCaseHeader({
  config, userGroupFilter, useCaseFilter, onSelectionChange, onConfigChange, sortOrder, onSortChange
}: {
  sortOrder: ColumnSortOrder;
  onSortChange: (next: ColumnSortOrder) => void;
  config: KpiPoolConfig;
  userGroupFilter: string[];
  useCaseFilter: string[];
  onSelectionChange: (userGroups: string[], useCases: string[]) => void;
  onConfigChange: (next: KpiPoolConfig) => void;
}) {
  const [manageOpen, setManageOpen] = useState(false);
  const managerRef = useCloseOnOutsideClick<HTMLDivElement>(manageOpen, () => setManageOpen(false));
  const options: HeaderFilterOption[] = config.enums.userGroup.flatMap((group) => [
    { id: `group:${group.id}`, label: group.label, isGroup: true },
    ...config.enums.useCase.filter((option) => option.userGroup === group.id).map((option) => ({
      id: `case:${option.id}`, label: option.label, groupId: group.id, covered: userGroupFilter.includes(group.id)
    }))
  ]);
  options.push(...config.enums.useCase.filter((option) => !config.enums.userGroup.some((group) => group.id === option.userGroup))
    .map((option) => ({ id: `case:${option.id}`, label: option.label, groupId: 'unassigned', groupLabel: 'Unassigned' })));

  const changeConfig = (next: KpiPoolConfig) => {
    onConfigChange(next);
    onSelectionChange(
      userGroupFilter.filter((id) => next.enums.userGroup.some((option) => option.id === id)),
      useCaseFilter.filter((id) => next.enums.useCase.some((option) => option.id === id))
    );
  };

  return (
    <div className="use-case-header-control">
      <div className="header-title">
        <span className="use-case-compact-title">Use Cases</span>
        <div className="enum-manager-control" ref={managerRef}>
          <button className="mini-icon-button" type="button"
            aria-label="Manage User Group / Use Case" title="Manage User Group / Use Case"
            aria-expanded={manageOpen} onClick={() => setManageOpen((next) => !next)}>
            <Settings2 size={13} aria-hidden="true" />
          </button>
          {manageOpen ? (
            <div className="popup-surface enum-popover use-case-definition-popover" role="dialog" aria-label="User Group / Use Case definitions">
              {(['userGroup', 'useCase'] as const).map((category) => (
                <EnumDefinitionEditor key={category} config={config} category={category} filter={[]}
                  onFilterChange={() => {}} onConfigChange={changeConfig} />
              ))}
            </div>
          ) : null}
        </div>
        <button className={`mini-icon-button sort-toggle ${sortOrder ? 'is-active' : ''}`} type="button"
          aria-label={sortOrder === 'asc' ? 'Sort use cases in reverse definition order' : sortOrder === 'desc' ? 'Clear use case sort' : 'Sort use cases in definition order'}
          title={sortOrder === 'asc' ? 'User Group / Use Case: definition order' : sortOrder === 'desc' ? 'User Group / Use Case: reverse definition order' : 'Sort by user group and use case order'}
          onClick={() => onSortChange(sortOrder === undefined ? 'asc' : sortOrder === 'asc' ? 'desc' : undefined)}>
          {sortOrder === 'desc' ? <SortDesc size={13} aria-hidden="true" /> : <SortAsc size={13} aria-hidden="true" />}
        </button>
      </div>
      <HeaderMultiSelect label="Filter User Group / Use Case" options={options}
        value={[...userGroupFilter.map((id) => `group:${id}`), ...useCaseFilter.map((id) => `case:${id}`)]}
        onChange={(next) => onSelectionChange(
          next.filter((id) => id.startsWith('group:')).map((id) => id.slice(6)),
          next.filter((id) => id.startsWith('case:')).map((id) => id.slice(5))
        )} />
    </div>
  );
}

function UseCaseFocusController({
  config,
  examineAssignment,
  focusAssignment,
  hideUnassigned,
  onExamineAssignmentChange,
  onEnterFocus,
  onExitFocus,
  onHideUnassignedChange
}: {
  config: KpiPoolConfig;
  examineAssignment?: UseCaseAssignment;
  focusAssignment?: UseCaseAssignment;
  hideUnassigned: boolean;
  onExamineAssignmentChange: (next?: UseCaseAssignment) => void;
  onEnterFocus: (assignment: UseCaseAssignment) => void;
  onExitFocus: () => void;
  onHideUnassignedChange: (next: boolean) => void;
}) {
  const focusUserGroup = focusAssignment ? config.enums.userGroup.find((option) => option.id === focusAssignment.userGroup) : undefined;
  const focusUseCase = focusAssignment ? config.enums.useCase.find((option) => option.id === focusAssignment.useCase) : undefined;
  const examineUseCases = useMemo(
    () =>
      examineAssignment?.userGroup
        ? config.enums.useCase.filter((option) => option.userGroup === examineAssignment.userGroup)
        : [],
    [examineAssignment?.userGroup, config.enums.useCase]
  );

  useEffect(() => {
    if (examineAssignment) {
      const validExamineUseCase = config.enums.useCase.some(
        (option) => option.id === examineAssignment.useCase && option.userGroup === examineAssignment.userGroup
      );
      if (!validExamineUseCase) {
        onExamineAssignmentChange(undefined);
      }
    }

    if (focusAssignment) {
      const validFocusUseCase = config.enums.useCase.some(
        (option) => option.id === focusAssignment.useCase && option.userGroup === focusAssignment.userGroup
      );
      if (!validFocusUseCase) {
        onExitFocus();
      }
    }
  }, [config.enums.useCase, examineAssignment, focusAssignment, onExamineAssignmentChange, onExitFocus]);

  const changeExamineUserGroup = (userGroup: string) => {
    const firstUseCase = config.enums.useCase.find((option) => option.userGroup === userGroup);
    onExamineAssignmentChange(userGroup && firstUseCase ? { userGroup, useCase: firstUseCase.id } : undefined);
  };

  const changeExamineUseCase = (useCase: string) => {
    if (!examineAssignment?.userGroup) {
      return;
    }

    onExamineAssignmentChange({
      userGroup: examineAssignment.userGroup,
      useCase
    });
  };

  return (
    <section
      className={`topbar-focus-controller ${focusAssignment ? 'is-active' : 'is-picker'}`}
      aria-label="Use case focus controller"
    >
      {focusAssignment ? (
        <div className="focus-active-summary">
          <strong title={focusUserGroup?.label}>{focusUserGroup?.label ?? 'User group'}</strong>
          <strong title={focusUseCase?.label}>{focusUseCase?.label ?? 'Use case'}</strong>
          <button className="secondary-action tiny" type="button" onClick={onExitFocus}>
            Exit
          </button>
        </div>
      ) : (
        <div className="focus-picker">
          <select
            aria-label="User group for use case focus"
            value={examineAssignment?.userGroup ?? ''}
            onChange={(event) => changeExamineUserGroup(event.target.value)}
          >
            <option value="">User group</option>
            {config.enums.userGroup.map((option) => (
              <option value={option.id} key={option.id}>
                {option.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Use case for focus"
            value={examineAssignment?.useCase ?? ''}
            disabled={!examineAssignment?.userGroup || examineUseCases.length === 0}
            onChange={(event) => changeExamineUseCase(event.target.value)}
          >
            {examineUseCases.map((option) => (
              <option value={option.id} key={option.id}>
                {option.label}
              </option>
            ))}
          </select>
          <button
            className="primary-action tiny"
            type="button"
            disabled={!examineAssignment}
            onClick={() => examineAssignment && onEnterFocus(examineAssignment)}
          >
            Focus
          </button>
        </div>
      )}
      <label className="focus-hide-toggle">
        <input
          type="checkbox"
          checked={hideUnassigned}
          disabled={!focusAssignment}
          onChange={(event) => onHideUnassignedChange(event.target.checked)}
        />
        <span>Hide outside group</span>
      </label>
    </section>
  );
}

const spatialScaleFormulaItem = (config: KpiPoolConfig, scale: SpatialScaleKey, value: KpiMetric['spatialScales'][SpatialScaleKey]): KpiFormulaItem => ({
  tag: `${config.spatialScaleDefinitions[scale].name} aggregation`,
  formula: value.formula,
  leftExpression: value.leftExpression,
  rightExpression: value.rightExpression,
  generalExplanation: value.aggregationMethod,
  terms: []
});

const transferExpressionItem = (expression: string): KpiFormulaItem => ({
  tag: 'Transfer result', formula: expression, rightExpression: expression, leftExpression: '', generalExplanation: '', terms: []
});

function SpatialScaleBadges({
  config,
  kpi,
  onSemanticTarget
}: {
  config: KpiPoolConfig;
  kpi: KpiMetric;
  onSemanticTarget: (target: FormulaSemanticTarget) => void;
}) {
  const applicableScales = spatialScaleKeys.filter((scale) => kpi.spatialScales[scale].applicable);
  const summaryScales = applicableScales.filter((scale) => {
    const value = kpi.spatialScales[scale];
    return !value.isBasicUnit && (value.areaTransfer || value.formula.trim());
  });
  const badgeScales = applicableScales.filter(scale => !summaryScales.includes(scale));
  const displayCall = displayTransferCall(config, kpi);
  const describeOperator = (transfer: AreaTransfer) => {
    const operator = transfer.operator && operatorById.get(transfer.operator);
    if (!operator) return 'Choose a link-to-zone operator';
    const weight = transfer.weight;
    let weightLabel: ReactNode;
    if (weight?.type === 'dataField') {
      const table = config.dataSources.find(table => table.id === weight.dataSourceId);
      const field = table?.fields.find(field => field.id === weight.fieldId);
      if (field) weightLabel = <span title={table?.name}>{field.name}</span>;
    } else if (weight?.type === 'equation' && weight.leftExpression.trim()) {
      weightLabel = <InteractiveFormulaPreview config={config} kpi={kpi} inline
        item={transferExpressionItem(weight.leftExpression)} onSemanticTarget={onSemanticTarget} />;
    }
    const fieldName = (ref: { dataSourceId: string; fieldId: string }) => config.dataSources
      .find(table => table.id === ref.dataSourceId)?.fields.find(field => field.id === ref.fieldId)?.name;
    const by = transfer.by?.map(fieldName).filter(Boolean).join(', ');
    const length = transferLengthSummary(operator, transfer);
    return <><span className="scale-operator-label">{operator.group === 'L2L' && 'via '}<TransferBadges operator={operator} /></span>{weightLabel && <> ({operator.optionalParameters.includes('target_weights') ? 'contribution weight' : 'weight'} {weightLabel})</>}
      {transfer.targetZoneType && <> · {transfer.targetZoneType.replace(/_/g, ' ')}</>}
      {transfer.targetSharing === false ? <> · Independent zones</> : transfer.targetWeights && <> · Share weight {fieldName(transfer.targetWeights)}</>}
      {length && <> · {length}</>}
      {transfer.filter && <> · Filter <TransferFilterPreview filter={transfer.filter} parts={transferFilterParts(kpi, transfer.filter)} /></>}{by && <> · By {by}</>}</>;
  };
  const previewResult = (transfer?: AreaTransfer) => {
    const expression = transfer?.postExpression?.trim() || transfer?.resultLatex?.trim();
    return expression ? <InteractiveFormulaPreview config={config} kpi={kpi} inline item={transferExpressionItem(expression)}
      transferResult={transfer?.resultLatex?.trim()} onSemanticTarget={onSemanticTarget} /> : null;
  };

  if (applicableScales.length === 0) {
    return <span className="muted-dash">No applicable scales</span>;
  }

  return (
    <div className="scale-badges">
      {badgeScales.length ? (
        <div className="scale-badge-only-list">
          {badgeScales.map((scale) => {
            const value = kpi.spatialScales[scale];
            const name = config.spatialScaleDefinitions[scale].name;
            if (scale === 'link' && value.isBasicUnit && kpi.linkNetwork) {
              const label = <><NetworkBadge network={kpi.linkNetwork} /> {name}</>;
              return displayCall && kpi.displayTransfer
                ? <div className="scale-display-path" key={scale}>
                    <span className="scale-badge is-on is-basic scale-network">{label}</span>{' '}
                    <div className="scale-transfer-method">to <NetworkBadge network="OSM" /> {name} {describeOperator(kpi.displayTransfer)}</div>
                    {previewResult(kpi.displayTransfer)}
                  </div>
                : <span className="scale-badge is-on is-basic scale-network" key={scale}>{label}</span>;
            }
            return <span className={`scale-badge is-on ${value.isBasicUnit ? 'is-basic' : ''}`} key={scale}
              title={value.aggregationMethod || 'No aggregation formula'}>{name}</span>;
          })}
        </div>
      ) : null}
      {summaryScales.map((scale) => {
        const value = kpi.spatialScales[scale];
        const issue = value.areaTransfer && areaTransferIssue(config, kpi, scale);
        const source = value.areaTransfer && kpi.linkNetwork;
        const transferTitle = source ? `From ${source} ${config.spatialScaleDefinitions.link.name}` : issue;
        return (
          <div className="scale-aggregation-summary is-on" key={scale}>
            <span
              className={`scale-badge is-on ${value.isBasicUnit ? 'is-basic' : ''}`}
              title={value.areaTransfer ? transferTitle : value.aggregationMethod || 'No aggregation explanation'}
            >
              {config.spatialScaleDefinitions[scale].name}
            </span>
            {value.areaTransfer
              ? <div className="scale-operator-summary" title={issue ?? transferTitle}>
                  {issue ? <AlertTriangle size={11} aria-label={issue} /> : null}
                  <div className="scale-transfer-method">{describeOperator(value.areaTransfer)}</div>
                  {!issue && previewResult(value.areaTransfer)}
                </div>
              : <InteractiveFormulaPreview config={config} kpi={kpi} item={spatialScaleFormulaItem(config, scale, value)} onSemanticTarget={onSemanticTarget} />}
          </div>
        );
      })}
    </div>
  );
}

function FormulaDisplay({
  config,
  kpi,
  highlightedFormulaIndex,
  onSemanticTarget
}: {
  config: KpiPoolConfig;
  kpi: KpiMetric;
  highlightedFormulaIndex?: number;
  onSemanticTarget: (target: FormulaSemanticTarget) => void;
}) {
  const formulas = kpi.description.formulas;
  const comment = kpi.description.formulaComment;
  const hasFormula = formulas.some((group) => group.items.some((item) => item.formula.trim()));
  const displayRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const element = displayRef.current;
    if (element) return installVerticalScrollChaining(element);
  }, []);

  useEffect(() => {
    const element = displayRef.current;
    if (!element) return undefined;
    const cell = element.closest<HTMLTableCellElement>('td');
    let active = true;
    let frame: number | null = null;

    const measure = () => {
      if (!active) return;
      frame = null;
      if (cell) {
        const cellStyle = getComputedStyle(cell);
        const availableCellHeight = cell.clientHeight
          - (Number.parseFloat(cellStyle.paddingTop) || 0)
          - (Number.parseFloat(cellStyle.paddingBottom) || 0);
        const rowAvailableHeight = `${Math.max(0, Math.floor(availableCellHeight))}px`;
        if (element.style.getPropertyValue('--formula-display-row-available-height') !== rowAvailableHeight) {
          element.style.setProperty('--formula-display-row-available-height', rowAvailableHeight);
        }
      }

    };

    const scheduleMeasure = () => {
      if (!active || frame !== null) return;
      frame = window.requestAnimationFrame(measure);
    };

    scheduleMeasure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(scheduleMeasure);
    observer?.observe(element);
    if (cell) {
      observer?.observe(cell);
    }
    Array.from(element.children).forEach((child) => observer?.observe(child));
    void document.fonts?.ready.then(scheduleMeasure);

    return () => {
      active = false;
      if (frame !== null) window.cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [comment, formulas, hasFormula]);

  if (!hasFormula) {
    return (
      <div className="formula-display formula-comment-display" ref={displayRef}>
        {comment.trim() ? <span>{comment}</span> : <span className="muted-dash">No formula</span>}
      </div>
    );
  }
  const visibleGroups = formulas
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          item.tag.trim() ||
          item.formula.trim() ||
          item.generalExplanation.trim() ||
          item.terms.some((term) => term.term.trim() || term.explanation.trim())
      )
    }))
    .filter((group) => group.name.trim() || group.items.length > 0);

  return (
    <div className="formula-display" ref={displayRef}>
      {visibleGroups.length ? (
        visibleGroups.map((group, groupIndex) => (
          <div className="formula-display-group" key={`${group.name}-${groupIndex}`}>
            {group.name.trim() ? <span className="formula-group-label">{group.name}</span> : null}
            {group.items.length ? (
              group.items.map((item, itemIndex) => (
                <div className="formula-display-item" key={`${item.tag}-${groupIndex}-${itemIndex}`}>
                  <div className="formula-render-wrap">
                    {item.formula.trim() ? (
                      <InteractiveFormulaPreview
                        config={config}
                        kpi={kpi}
                        item={item}
                        highlightedFormulaIndex={highlightedFormulaIndex}
                        onSemanticTarget={onSemanticTarget}
                      />
                    ) : (
                      <span className="muted-dash">No formula</span>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <span className="muted-dash">No formula</span>
            )}
          </div>
        ))
      ) : (
        <span className="muted-dash">No formula</span>
      )}
    </div>
  );
}

type AutoGrowTextareaProps = Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange'> & {
  value: string;
  onValueChange: (value: string) => void;
  preventLineBreaks?: boolean;
  debounceMs?: number;
};

const textInputDebounceMs = 300;

function useDebouncedTextValue(value: string, onValueChange: (value: string) => void, debounceMs = textInputDebounceMs) {
  const [draft, setDraftState] = useState(value);
  const draftRef = useRef(value);
  const committedValueRef = useRef(value);
  const onValueChangeRef = useRef(onValueChange);
  const timeoutRef = useRef<number | null>(null);
  onValueChangeRef.current = onValueChange;

  const clearPendingCommit = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const commit = useCallback((nextValue = draftRef.current) => {
    clearPendingCommit();
    if (nextValue !== committedValueRef.current) onValueChangeRef.current(nextValue);
  }, [clearPendingCommit]);

  const setDraft = useCallback((nextValue: string) => {
    draftRef.current = nextValue;
    setDraftState(nextValue);
    clearPendingCommit();
    timeoutRef.current = window.setTimeout(() => commit(nextValue), debounceMs);
  }, [clearPendingCommit, commit, debounceMs]);

  useEffect(() => {
    committedValueRef.current = value;
    if (value !== draftRef.current && timeoutRef.current === null) {
      draftRef.current = value;
      setDraftState(value);
    }
  }, [value]);

  useEffect(() => clearPendingCommit, [clearPendingCommit]);

  return { draft, setDraft, commit };
}

type DebouncedInputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string;
  onValueChange: (value: string) => void;
  debounceMs?: number;
};

function DebouncedInput({ value, onValueChange, debounceMs, onBlur, ...props }: DebouncedInputProps) {
  const debounced = useDebouncedTextValue(value, onValueChange, debounceMs);
  return (
    <input
      {...props}
      value={debounced.draft}
      onChange={(event) => debounced.setDraft(event.target.value)}
      onBlur={(event) => {
        debounced.commit(event.currentTarget.value);
        onBlur?.(event);
      }}
    />
  );
}

type DebouncedTextareaProps = Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> & {
  value: string;
  onValueChange: (value: string) => void;
  debounceMs?: number;
};

function DebouncedTextarea({ value, onValueChange, debounceMs, onBlur, ...props }: DebouncedTextareaProps) {
  const debounced = useDebouncedTextValue(value, onValueChange, debounceMs);
  return (
    <textarea
      {...props}
      value={debounced.draft}
      onChange={(event) => debounced.setDraft(event.target.value)}
      onBlur={(event) => {
        debounced.commit(event.currentTarget.value);
        onBlur?.(event);
      }}
    />
  );
}

function AutoGrowTextarea({ value, onValueChange, preventLineBreaks = false, debounceMs, onBlur, ...props }: AutoGrowTextareaProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const debounced = useDebouncedTextValue(value, onValueChange, debounceMs);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) {
      return undefined;
    }

    const resize = () => {
      textarea.style.height = 'auto';
      textarea.style.height = `${textarea.scrollHeight}px`;
    };

    resize();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    observer?.observe(textarea);
    if (textarea.parentElement) {
      observer?.observe(textarea.parentElement);
    }
    window.addEventListener('resize', resize);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, [debounced.draft]);

  return (
    <textarea
      {...props}
      ref={textareaRef}
      value={debounced.draft}
      onChange={(event) => debounced.setDraft(event.target.value)}
      onBlur={(event) => {
        debounced.commit(event.currentTarget.value);
        onBlur?.(event);
      }}
      onKeyDown={(event) => {
        if (preventLineBreaks && event.key === 'Enter') {
          event.preventDefault();
        }
        props.onKeyDown?.(event);
      }}
    />
  );
}

function EnumOptionEditor({
  options,
  label,
  onChange,
  required = false,
  disabled = false
}: {
  options: string[];
  label: string;
  onChange: (options: string[]) => void;
  required?: boolean;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState('');

  const addOption = () => {
    const option = draft.trim();
    if (!option) return;
    if (!options.some((entry) => entry.trim().toLocaleLowerCase() === option.toLocaleLowerCase())) {
      onChange([...options, option]);
    }
    setDraft('');
  };

  const updateOption = (optionIndex: number, value: string) => {
    onChange(options.map((option, index) => index === optionIndex ? value : option));
  };

  const confirmOption = (optionIndex: number, value: string) => {
    const option = value.trim();
    if (!option) {
      onChange(options.filter((_, index) => index !== optionIndex));
      return;
    }
    if (option !== value) updateOption(optionIndex, option);
  };

  return (
    <div className="enum-option-editor">
      <div className="enum-option-list">
        {options.map((option, optionIndex) => (
          <span className="enum-option-chip" key={optionIndex}>
            <input
              disabled={disabled}
              value={option}
              size={Math.max(1, Math.min(32, option.length || 1))}
              aria-label={`${label} option ${optionIndex + 1}`}
              onBlur={(event) => confirmOption(optionIndex, event.target.value)}
              onChange={(event) => updateOption(optionIndex, event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  event.currentTarget.blur();
                }
              }}
            />
            <button
              disabled={disabled}
              type="button"
              title={`Remove ${option || 'option'}`}
              aria-label={`Remove ${label} option ${optionIndex + 1}`}
              onClick={() => onChange(options.filter((_, index) => index !== optionIndex))}
            ><X size={10} /></button>
          </span>
        ))}
        {!disabled ? <span className="enum-option-adder">
          <input
            value={draft}
            size={Math.max(8, Math.min(32, draft.length || 8))}
            aria-label={`New ${label} option`}
            placeholder="Add option"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              addOption();
            }}
          />
          <button
            type="button"
            title="Add option"
            aria-label={`Add ${label} option`}
            disabled={!draft.trim()}
            onClick={addOption}
          ><Plus size={11} /></button>
        </span> : null}
      </div>
      {required && options.length === 0 ? <span className="enum-options-required">{disabled ? 'This global domain has no options. Add them in Domains.' : 'Add at least one option for this domain.'}</span> : null}
    </div>
  );
}

function ViewDomainButton({
  domainId,
  domainName,
  onView
}: {
  domainId: string;
  domainName: string;
  onView: (domainId: string) => void;
}) {
  return (
    <button
      className="mini-icon-button domain-view-button"
      type="button"
      title={`View ${domainName || 'domain'} in Domains`}
      aria-label={`View ${domainName || 'domain'} in Domains`}
      onClick={(event) => {
        event.stopPropagation();
        onView(domainId);
      }}
    >
      <Eye size={12} aria-hidden="true" />
    </button>
  );
}

type DomainChoiceSection = {
  id: string;
  label?: string;
  definitions: ValueEnumDefinition[];
};

const domainChoiceSections = (
  definitions: ValueEnumDefinition[],
  groups: DataLibraryGroup[]
): DomainChoiceSection[] => {
  const availableIds = new Set(definitions.map((definition) => definition.id));
  const groupedIds = new Set(groups.flatMap((group) => group.itemIds));
  const groupedSections = [...groups]
    .sort((first, second) => first.position - second.position)
    .map((group) => ({
      id: group.id,
      label: group.name || 'Untitled group',
      definitions: group.itemIds
        .filter((id) => availableIds.has(id))
        .map((id) => definitions.find((definition) => definition.id === id))
        .filter((definition): definition is ValueEnumDefinition => Boolean(definition))
    }))
    .filter((section) => section.definitions.length > 0);
  const ungrouped = definitions.filter((definition) => !groupedIds.has(definition.id));

  if (groupedSections.length === 0) {
    return [{ id: 'all-domains', definitions }];
  }
  return [
    ...groupedSections,
    ...(ungrouped.length ? [{ id: 'ungrouped-domains', definitions: ungrouped }] : [])
  ];
};

function GroupedDomainSelect({
  definitions,
  groups,
  value,
  label,
  onChange
}: {
  definitions: ValueEnumDefinition[];
  groups: DataLibraryGroup[];
  value: string;
  label: string;
  onChange: (domainId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const controlRef = useCloseOnOutsideClick<HTMLDivElement>(open, () => setOpen(false));
  const selected = definitions.find((definition) => definition.id === value);
  return (
    <div className="grouped-domain-select" ref={controlRef}>
      <button className="grouped-domain-select-trigger" type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        <ListFilter size={13} aria-hidden="true" />
        <span>{selected?.name || 'Untitled domain'}</span>
        <ChevronDown size={13} aria-hidden="true" className={open ? 'rotate' : ''} />
      </button>
      {open ? <div className="popup-surface global-domain-picker grouped-domain-select-menu" role="menu">
        <GroupedDomainPickerOptions
          definitions={definitions}
          groups={groups}
          onSelect={(domainId) => {
            onChange(domainId);
            setOpen(false);
          }}
        />
      </div> : null}
    </div>
  );
}

function GroupedDomainPickerOptions({
  definitions,
  groups,
  onSelect
}: {
  definitions: ValueEnumDefinition[];
  groups: DataLibraryGroup[];
  onSelect: (domainId: string) => void;
}) {
  const [expandedSectionIds, setExpandedSectionIds] = useState<string[]>([]);
  const sections = domainChoiceSections(definitions, groups);
  return <>{sections.map((section) => (
    <div className="global-domain-picker-section" key={section.id}>
      {section.label ? <button
        className="global-domain-picker-heading"
        type="button"
        aria-expanded={expandedSectionIds.includes(section.id)}
        onClick={() => setExpandedSectionIds((current) => current.includes(section.id)
          ? current.filter((id) => id !== section.id)
          : [...current, section.id])}
      >
        <ChevronDown className={expandedSectionIds.includes(section.id) ? '' : 'is-collapsed'} size={11} aria-hidden="true" />
        <span>{section.label}</span>
        <small>{section.definitions.length}</small>
      </button> : null}
      {(!section.label || expandedSectionIds.includes(section.id)) ? section.definitions.map((definition) => (
        <button type="button" role="menuitem" key={definition.id} onClick={() => onSelect(definition.id)}>
          <strong>{definition.name || 'Untitled domain'}</strong>
          <small>{domainOptionsSummary(definition)}</small>
        </button>
      )) : null}
    </div>
  ))}</>;
}

const domainOptionsSummary = (definition: ValueEnumDefinition) => [
  definition.options.length ? definition.options.join(', ') : '',
  definition.notes?.trim() ? 'Notes available · View domain for details' : ''
].filter(Boolean).join(' · ') || 'No options defined';

function DomainNotesEditor({ definition, onChange }: { definition: ValueEnumDefinition; onChange: (notes: string) => void }) {
  const [showRaw, setShowRaw] = useState(false);
  return <div className="field lookup-details-field">
    <div className="lookup-details-heading">
      <span>Domain notes</span>
      <label className="lookup-details-mode">
        <span className={!showRaw ? 'is-active' : ''}>Styled</span>
        <input type="checkbox" role="switch" aria-label={`Show raw Markdown for ${definition.name || 'untitled domain'} notes`} checked={showRaw} onChange={(event) => setShowRaw(event.target.checked)} />
        <span className={showRaw ? 'is-active' : ''}>Raw</span>
      </label>
    </div>
    {showRaw ? <AutoGrowTextarea
      className="markdown-source-textarea"
      value={definition.notes ?? ''}
      rows={3}
      aria-label={`Raw Markdown notes for ${definition.name || 'untitled domain'}`}
      placeholder="Describe the options, paste a table, or link to a reference. Markdown tables are supported."
      onValueChange={onChange}
    /> : <MarkdownContent value={definition.notes ?? ''} placeholder="Describe the options or paste a table" onValueChange={onChange} />}
  </div>;
}

function ValueEnumModeControl({
  definitions,
  groups,
  enumId,
  label,
  onEnumChange,
  onViewDomain
}: {
  definitions: ValueEnumDefinition[];
  groups: DataLibraryGroup[];
  enumId?: string;
  label: string;
  onEnumChange: (enumId?: string) => void;
  onViewDomain: (domainId: string) => void;
}) {
  const selected = definitions.find((definition) => definition.id === enumId);
  const globalMode = Boolean(selected);
  return (
    <div className={`value-enum-mode-control ${globalMode ? 'is-global' : 'is-custom'}`}>
      <label className="value-enum-mode-toggle">
        <span>Custom</span>
        <input
          type="checkbox"
          role="switch"
          checked={globalMode}
          disabled={!globalMode && definitions.length === 0}
          aria-label={`Use a global domain for ${label}`}
          onChange={(event) => onEnumChange(event.target.checked ? definitions[0]?.id : undefined)}
        />
        <span>Global domain</span>
      </label>
      {selected ? <>
        <GroupedDomainSelect definitions={definitions} groups={groups} value={selected.id} label={`Global domain for ${label}`} onChange={onEnumChange} />
        <ViewDomainButton domainId={selected.id} domainName={selected.name} onView={onViewDomain} />
        <small className="value-enum-mode-summary">{domainOptionsSummary(selected)}</small>
      </> : definitions.length === 0 ? <small className="value-enum-mode-summary">Create a domain in the Domains tray to enable global mode.</small> : null}
    </div>
  );
}

const markdownInlinePattern = /(`(?:\\.|[^\\`\n])+`|\[(?:\\.|[^\\\]\n])+\]\([^)\n]+\)|\*\*(?:\\.|(?!\*\*)[^\\\n])+\*\*|__(?:\\.|(?!__)[^\\\n])+__|~~(?:\\.|(?!~~)[^\\\n])+~~|\*(?:\\.|[^\\*\n])+\*|_(?:\\.|[^\\_\n])+_)/g;
const markdownEscapableCharacterPattern = /[\\`*_[\]{}()<>#+\-.!|>~]/g;
const markdownEscapeSequencePattern = /\\([\\`*_[\]{}()<>#+\-.!|>~])/g;

const encodeMarkdownText = (value: string) => value.replace(markdownEscapableCharacterPattern, '\\$&');
const decodeMarkdownText = (value: string) => value.replace(markdownEscapeSequencePattern, '$1');

const safeMarkdownHref = (href: string) =>
  /^(https?:\/\/|mailto:|#|\/(?!\/)|\.\.?\/)/i.test(href) ? href : undefined;

type MarkdownTextEdit = (start: number, end: number, value: string) => void;

function EditableMarkdownText({
  value,
  start,
  end,
  onTextEdit,
  placeholder = 'Edit text'
}: {
  value: string;
  start: number;
  end: number;
  onTextEdit: MarkdownTextEdit;
  placeholder?: string;
}) {
  const editableRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const editable = editableRef.current;
    if (editable && document.activeElement !== editable && editable.textContent !== value) editable.textContent = value;
  }, [value]);

  return (
    <span
      className="markdown-editable-text"
      contentEditable
      data-placeholder={placeholder}
      ref={editableRef}
      role="textbox"
      aria-label="Editable Markdown text"
      spellCheck
      suppressContentEditableWarning
      onBlur={(event) => {
        const nextValue = (event.currentTarget.textContent ?? '').replace(/\r?\n/g, ' ');
        if (nextValue !== value) onTextEdit(start, end, nextValue);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.preventDefault();
        if (event.key === 'Escape') event.currentTarget.blur();
      }}
      onPaste={(event) => {
        event.preventDefault();
        const pastedText = event.clipboardData.getData('text/plain').replace(/\r?\n/g, ' ');
        document.execCommand('insertText', false, pastedText);
      }}
    >{value}</span>
  );
}

const renderMarkdownText = (
  value: string,
  key: string,
  start: number,
  onTextEdit?: MarkdownTextEdit,
  placeholder?: string,
  encodeEdit = true
) => onTextEdit
  ? <EditableMarkdownText
      end={start + value.length}
      key={key}
      onTextEdit={(editStart, editEnd, nextValue) => onTextEdit(editStart, editEnd, encodeEdit ? encodeMarkdownText(nextValue) : nextValue)}
      placeholder={placeholder}
      start={start}
      value={encodeEdit ? decodeMarkdownText(value) : value}
    />
  : decodeMarkdownText(value);

function renderMarkdownInline(
  value: string,
  keyPrefix: string,
  baseOffset = 0,
  onTextEdit?: MarkdownTextEdit,
  allowEmpty = false
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let tokenIndex = 0;
  for (const match of value.matchAll(markdownInlinePattern)) {
    const token = match[0];
    const index = match.index ?? 0;
    if (index > lastIndex) {
      nodes.push(renderMarkdownText(value.slice(lastIndex, index), `${keyPrefix}-text-${tokenIndex}`, baseOffset + lastIndex, onTextEdit));
    }
    const key = `${keyPrefix}-inline-${tokenIndex}`;
    tokenIndex += 1;
    if (token.startsWith('`')) {
      nodes.push(<code key={key}>{renderMarkdownText(token.slice(1, -1), `${key}-code`, baseOffset + index + 1, onTextEdit)}</code>);
    } else if (token.startsWith('[')) {
      const link = token.match(/^\[((?:\\.|[^\\\]])+)\]\((\S+?)(?:\s+"([^"]*)")?\)$/);
      const href = link ? safeMarkdownHref(link[2]) : undefined;
      nodes.push(link && href
        ? <a href={href} key={key} data-markdown-title={link[3] || undefined} onClick={(event) => onTextEdit && event.preventDefault()} rel="noreferrer" target={href.startsWith('#') ? undefined : '_blank'} title={onTextEdit ? `Link target: ${href}` : link[3] || undefined}>{renderMarkdownInline(link[1], `${key}-link`, baseOffset + index + 1, onTextEdit)}</a>
        : renderMarkdownText(token, `${key}-text`, baseOffset + index, onTextEdit));
    } else if (token.startsWith('**') || token.startsWith('__')) {
      nodes.push(<strong key={key}>{renderMarkdownInline(token.slice(2, -2), `${key}-strong`, baseOffset + index + 2, onTextEdit)}</strong>);
    } else if (token.startsWith('~~')) {
      nodes.push(<del key={key}>{renderMarkdownInline(token.slice(2, -2), `${key}-strike`, baseOffset + index + 2, onTextEdit)}</del>);
    } else {
      nodes.push(<em key={key}>{renderMarkdownInline(token.slice(1, -1), `${key}-em`, baseOffset + index + 1, onTextEdit)}</em>);
    }
    lastIndex = index + token.length;
  }
  if (lastIndex < value.length) {
    nodes.push(renderMarkdownText(value.slice(lastIndex), `${keyPrefix}-text-${tokenIndex}`, baseOffset + lastIndex, onTextEdit));
  }
  if (allowEmpty && value.length === 0 && onTextEdit) {
    nodes.push(renderMarkdownText('', `${keyPrefix}-empty`, baseOffset, onTextEdit, 'Click to edit'));
  }
  return nodes;
}

type MarkdownTableCell = { value: string; start: number; end: number };

const isEscapedMarkdownCharacter = (value: string, index: number) => {
  let slashCount = 0;
  for (let cursor = index - 1; cursor >= 0 && value[cursor] === '\\'; cursor -= 1) slashCount += 1;
  return slashCount % 2 === 1;
};

const markdownTableCellRanges = (line: string, lineStart = 0): MarkdownTableCell[] => {
  const firstContentIndex = line.search(/\S/);
  if (firstContentIndex < 0) return [{ value: '', start: lineStart, end: lineStart }];
  let contentStart = line[firstContentIndex] === '|' ? firstContentIndex + 1 : firstContentIndex;
  let contentEnd = line.length;
  while (contentEnd > contentStart && /\s/.test(line[contentEnd - 1])) contentEnd -= 1;
  if (line[contentEnd - 1] === '|' && !isEscapedMarkdownCharacter(line, contentEnd - 1)) contentEnd -= 1;
  const cells: MarkdownTableCell[] = [];
  let cellStart = contentStart;
  for (let cursor = contentStart; cursor <= contentEnd; cursor += 1) {
    if (cursor < contentEnd && (line[cursor] !== '|' || isEscapedMarkdownCharacter(line, cursor))) continue;
    let trimmedStart = cellStart;
    let trimmedEnd = cursor;
    while (trimmedStart < trimmedEnd && /\s/.test(line[trimmedStart])) trimmedStart += 1;
    while (trimmedEnd > trimmedStart && /\s/.test(line[trimmedEnd - 1])) trimmedEnd -= 1;
    cells.push({ value: line.slice(trimmedStart, trimmedEnd), start: lineStart + trimmedStart, end: lineStart + trimmedEnd });
    cellStart = cursor + 1;
  }
  return cells;
};

const markdownTableCells = (line: string) => markdownTableCellRanges(line).map((cell) => cell.value);

const isMarkdownTableDivider = (line: string) => {
  const cells = markdownTableCells(line);
  return cells.length > 1 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
};

function renderMarkdownBlocks(value: string, keyPrefix: string, onTextEdit?: MarkdownTextEdit): React.ReactNode[] {
  const rawLines = value.split('\n');
  const lines = rawLines.map((line) => line.endsWith('\r') ? line.slice(0, -1) : line);
  const lineStarts: number[] = [];
  let lineOffset = 0;
  rawLines.forEach((line) => {
    lineStarts.push(lineOffset);
    lineOffset += line.length + 1;
  });
  const blocks: React.ReactNode[] = [];
  let index = 0;
  let blockIndex = 0;
  const nextKey = () => `${keyPrefix}-block-${blockIndex++}`;
  const isBlockStart = (lineIndex: number) => {
    const line = lines[lineIndex] ?? '';
    return /^\s*```/.test(line)
      || /^\s*#{1,6}\s+/.test(line)
      || /^\s*(?:[-*_]\s*){3,}$/.test(line)
      || /^\s*>\s?/.test(line)
      || /^\s*[-+*]\s+/.test(line)
      || /^\s*\d+[.)]\s+/.test(line)
      || (line.includes('|') && isMarkdownTableDivider(lines[lineIndex + 1] ?? ''));
  };

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }

    const fence = line.match(/^\s*```\s*([^\s`]*)\s*$/);
    if (fence) {
      const codeLineIndexes: number[] = [];
      index += 1;
      while (index < lines.length && !/^\s*```\s*$/.test(lines[index])) {
        codeLineIndexes.push(index);
        index += 1;
      }
      if (index < lines.length) index += 1;
      const key = nextKey();
      const codeNodes: React.ReactNode[] = [];
      codeLineIndexes.forEach((lineIndex, codeLineIndex) => {
        codeNodes.push(renderMarkdownText(lines[lineIndex], `${key}-code-${codeLineIndex}`, lineStarts[lineIndex], onTextEdit, 'Edit code', false));
        if (codeLineIndex < codeLineIndexes.length - 1) codeNodes.push(<br key={`${key}-code-break-${codeLineIndex}`} />);
      });
      blocks.push(<pre key={key}><code data-language={fence[1] || undefined}>{codeNodes}</code></pre>);
      continue;
    }

    const heading = line.match(/^\s*(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      const Heading = `h${heading[1].length}` as keyof React.JSX.IntrinsicElements;
      const key = nextKey();
      const contentStart = line.indexOf(heading[2], heading[1].length);
      blocks.push(<Heading key={key}>{renderMarkdownInline(heading[2], `${key}-heading`, lineStarts[index] + contentStart, onTextEdit)}</Heading>);
      index += 1;
      continue;
    }

    if (/^\s*(?:[-*_]\s*){3,}$/.test(line)) {
      blocks.push(<hr key={nextKey()} />);
      index += 1;
      continue;
    }

    if (line.includes('|') && isMarkdownTableDivider(lines[index + 1] ?? '')) {
      const headers = markdownTableCellRanges(line, lineStarts[index]);
      const alignments = markdownTableCells(lines[index + 1]).map((cell) => cell.startsWith(':') && cell.endsWith(':')
        ? 'center'
        : cell.endsWith(':') ? 'right' : 'left');
      const rows: MarkdownTableCell[][] = [];
      index += 2;
      while (index < lines.length && lines[index].trim() && lines[index].includes('|')) {
        rows.push(markdownTableCellRanges(lines[index], lineStarts[index]));
        index += 1;
      }
      const key = nextKey();
      blocks.push(
        <div className="markdown-table-scroll" key={key}>
          <table>
            <thead><tr>{headers.map((cell, cellIndex) => <th key={`${key}-head-${cellIndex}`} style={{ textAlign: alignments[cellIndex] as 'left' | 'center' | 'right' }}>{renderMarkdownInline(cell.value, `${key}-head-${cellIndex}`, cell.start, onTextEdit, true)}</th>)}</tr></thead>
            <tbody>{rows.map((row, rowIndex) => <tr key={`${key}-row-${rowIndex}`}>{headers.map((_, cellIndex) => {
              const cell = row[cellIndex];
              return <td key={`${key}-row-${rowIndex}-${cellIndex}`} style={{ textAlign: alignments[cellIndex] as 'left' | 'center' | 'right' }}>{cell ? renderMarkdownInline(cell.value, `${key}-row-${rowIndex}-${cellIndex}`, cell.start, onTextEdit, true) : null}</td>;
            })}</tr>)}</tbody>
          </table>
        </div>
      );
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const quoteLines: { value: string; start: number }[] = [];
      while (index < lines.length && /^\s*>\s?/.test(lines[index])) {
        const quote = lines[index].match(/^(\s*>\s?)(.*)$/);
        if (quote) quoteLines.push({ value: quote[2], start: lineStarts[index] + quote[1].length });
        index += 1;
      }
      const key = nextKey();
      const quoteNodes: React.ReactNode[] = [];
      quoteLines.forEach((quote, quoteIndex) => {
        quoteNodes.push(...renderMarkdownInline(quote.value, `${key}-quote-${quoteIndex}`, quote.start, onTextEdit, true));
        if (quoteIndex < quoteLines.length - 1) quoteNodes.push(<br key={`${key}-quote-break-${quoteIndex}`} />);
      });
      blocks.push(<blockquote key={key}>{quoteNodes}</blockquote>);
      continue;
    }

    const unordered = line.match(/^\s*[-+*]\s+(.+)$/);
    const ordered = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (unordered || ordered) {
      const orderedList = Boolean(ordered);
      const items: { value: string; start: number }[] = [];
      const itemPattern = orderedList ? /^\s*\d+[.)]\s+(.+)$/ : /^\s*[-+*]\s+(.+)$/;
      while (index < lines.length) {
        const item = lines[index].match(itemPattern);
        if (!item) break;
        items.push({ value: item[1], start: lineStarts[index] + lines[index].indexOf(item[1]) });
        index += 1;
      }
      const key = nextKey();
      const children = items.map((item, itemIndex) => <li key={`${key}-item-${itemIndex}`}>{renderMarkdownInline(item.value, `${key}-item-${itemIndex}`, item.start, onTextEdit)}</li>);
      blocks.push(orderedList ? <ol key={key}>{children}</ol> : <ul key={key}>{children}</ul>);
      continue;
    }

    const paragraphLineIndexes = [index];
    index += 1;
    while (index < lines.length && lines[index].trim() && !isBlockStart(index)) {
      paragraphLineIndexes.push(index);
      index += 1;
    }
    const key = nextKey();
    const paragraphNodes: React.ReactNode[] = [];
    paragraphLineIndexes.forEach((lineIndex, paragraphLineIndex) => {
      const trimmed = lines[lineIndex].trim();
      const contentStart = lines[lineIndex].indexOf(trimmed);
      paragraphNodes.push(...renderMarkdownInline(trimmed, `${key}-paragraph-${paragraphLineIndex}`, lineStarts[lineIndex] + contentStart, onTextEdit));
      if (paragraphLineIndex < paragraphLineIndexes.length - 1) paragraphNodes.push(<br key={`${key}-paragraph-break-${paragraphLineIndex}`} />);
    });
    blocks.push(<p key={key}>{paragraphNodes}</p>);
  }
  return blocks;
}

const markdownCodeSpan = (value: string) => {
  const longestBacktickRun = Math.max(0, ...[...value.matchAll(/`+/g)].map((match) => match[0].length));
  const fence = '`'.repeat(longestBacktickRun + 1);
  const padding = value.startsWith('`') || value.endsWith('`') ? ' ' : '';
  return `${fence}${padding}${value}${padding}${fence}`;
};

const markdownFromInlineDom = (node: Node): string => {
  if (node.nodeType === Node.TEXT_NODE) {
    return encodeMarkdownText((node.nodeValue ?? '').replace(/\u00a0/g, ' '));
  }
  if (!(node instanceof HTMLElement)) return '';

  const tag = node.tagName.toLowerCase();
  if (tag === 'br') return '\n';
  if (tag === 'code') return markdownCodeSpan((node.textContent ?? '').replace(/\r?\n/g, ' '));

  let content = [...node.childNodes].map(markdownFromInlineDom).join('');
  if (tag === 'strong' || tag === 'b') return `**${content}**`;
  if (tag === 'em' || tag === 'i') return `*${content}*`;
  if (tag === 'del' || tag === 's' || tag === 'strike') return `~~${content}~~`;
  if (tag === 'a') {
    const href = safeMarkdownHref(node.getAttribute('href') ?? '');
    const title = node.dataset.markdownTitle;
    return href ? `[${content}](${href}${title ? ` "${title}"` : ''})` : content;
  }
  if (tag === 'span') {
    const fontWeight = Number.parseInt(node.style.fontWeight, 10);
    if (node.style.fontWeight === 'bold' || fontWeight >= 600) content = `**${content}**`;
    if (node.style.fontStyle === 'italic') content = `*${content}*`;
    if (node.style.textDecoration.includes('line-through')) content = `~~${content}~~`;
  }
  return content;
};

const markdownTableFromDom = (table: HTMLTableElement) => {
  const headerCells = table.tHead?.rows[0] ? [...table.tHead.rows[0].cells] : [];
  if (headerCells.length === 0) return '';
  const rowText = (cells: HTMLCollectionOf<HTMLTableCellElement>) =>
    `| ${[...cells].map((cell) => [...cell.childNodes].map(markdownFromInlineDom).join('').trim()).join(' | ')} |`;
  const divider = `| ${headerCells.map((cell) => {
    const alignment = cell.style.textAlign;
    return alignment === 'center' ? ':---:' : alignment === 'right' ? '---:' : ':---';
  }).join(' | ')} |`;
  const bodyRows = [...(table.tBodies[0]?.rows ?? [])].map((row) => rowText(row.cells));
  return [rowText(table.tHead!.rows[0].cells), divider, ...bodyRows].join('\n');
};

const markdownFromBlockDom = (node: Node): string => {
  if (node.nodeType === Node.TEXT_NODE) return markdownFromInlineDom(node).trim();
  if (!(node instanceof HTMLElement)) return '';
  const tag = node.tagName.toLowerCase();
  const inline = () => [...node.childNodes].map(markdownFromInlineDom).join('').trim();

  if (/^h[1-6]$/.test(tag)) return `${'#'.repeat(Number(tag[1]))} ${inline()}`;
  if (tag === 'hr') return '---';
  if (tag === 'pre') {
    const code = node.firstElementChild;
    const language = code instanceof HTMLElement && code.tagName.toLowerCase() === 'code'
      ? code.dataset.language ?? ''
      : '';
    return `\`\`\`${language}\n${(node.textContent ?? '').replace(/\r\n?/g, '\n').trimEnd()}\n\`\`\``;
  }
  if (tag === 'blockquote') return inline().split('\n').map((line) => `> ${line}`).join('\n');
  if (tag === 'ul' || tag === 'ol') {
    return [...node.children]
      .filter((child): child is HTMLLIElement => child instanceof HTMLLIElement)
      .map((item, index) => `${tag === 'ol' ? `${index + 1}.` : '-'} ${[...item.childNodes].map(markdownFromInlineDom).join('').trim()}`)
      .join('\n');
  }
  if (tag === 'table') return markdownTableFromDom(node as HTMLTableElement);
  if (tag === 'div') {
    const table = node.querySelector(':scope > table');
    if (table instanceof HTMLTableElement) return markdownTableFromDom(table);
  }
  return inline();
};

const markdownFromEditableDom = (root: HTMLElement) => [...root.childNodes]
  .map(markdownFromBlockDom)
  .filter((block) => block.length > 0)
  .join('\n\n')
  .replace(/\n{3,}/g, '\n\n')
  .trim();

function MarkdownContent({
  value,
  onValueChange,
  placeholder = 'Click to add details',
  pasteTextOnly = false
}: {
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  pasteTextOnly?: boolean;
}) {
  const editableRef = useRef<HTMLDivElement | null>(null);
  const dirtyRef = useRef(false);
  const renderedContent = useMemo(
    () => value.trim() ? renderMarkdownBlocks(value, 'markdown-rich-editor') : null,
    [value]
  );
  const commit = () => {
    const editable = editableRef.current;
    if (!editable || !dirtyRef.current) return;
    const nextValue = markdownFromEditableDom(editable);
    dirtyRef.current = false;
    if (nextValue !== value) onValueChange(nextValue);
  };

  return (
    <div
      // Editing mutates the child DOM outside React. Replace the editor when
      // committed Markdown changes instead of reconciling deleted child nodes.
      key={value}
      className="markdown-content markdown-rich-editor"
      contentEditable
      data-placeholder={placeholder}
      ref={editableRef}
      role="textbox"
      aria-label="Styled Markdown editor"
      aria-multiline="true"
      spellCheck
      suppressContentEditableWarning
      onInput={() => {
        dirtyRef.current = true;
      }}
      onPaste={pasteTextOnly ? (event) => {
        if (event.defaultPrevented) return;
        event.preventDefault();
        const text = event.clipboardData.getData('text/plain');
        if (!text) return;
        dirtyRef.current = true;
        document.execCommand('insertText', false, text);
      } : undefined}
      onBlur={(event) => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) commit();
      }}
      onClick={(event) => {
        if ((event.target as Element).closest('a')) event.preventDefault();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') event.currentTarget.blur();
      }}
    >
      {renderedContent}
    </div>
  );
}

function RowEnumSelect({
  config,
  category,
  selected,
  onChange,
  options,
  highlightedOptionId,
  showCount = false
}: {
  config: KpiPoolConfig;
  category: EnumCategoryKey;
  selected: string[];
  onChange: (next: string[]) => void;
  options?: (EnumOption & HeaderFilterOption)[];
  highlightedOptionId?: string;
  showCount?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const controlRef = useCloseOnOutsideClick<HTMLDivElement>(open, () => setOpen(false));
  const availableOptions: (EnumOption & HeaderFilterOption)[] = options ?? config.enums[category];
  const selectedOptionDetails = availableOptions.filter((option) => selected.includes(option.id));
  const toggle = (id: string) => {
    onChange(selected.includes(id) ? selected.filter((value) => value !== id) : [...selected, id]);
  };

  return (
    <div className="cell-enum-control" ref={controlRef}>
      <button
        className={`cell-enum-trigger ${showCount ? 'cell-enum-count-trigger' : ''}`}
        type="button"
        aria-label={`Edit ${enumCategoryLabels[category]} for row${showCount ? `, ${selectedOptionDetails.length} selected` : ''}`}
        aria-expanded={open}
        title={showCount ? `${selectedOptionDetails.length} selected performance areas` : undefined}
        onClick={() => setOpen((next) => !next)}
      >
        {showCount ? (
          <span>{selectedOptionDetails.length}</span>
        ) : selectedOptionDetails.length ? (
          <span className="pill-list">
            {selectedOptionDetails.map((option) => (
              <span
                className={`option-pill ${highlightedOptionId === option.id ? 'is-highlighted' : ''}`}
                key={option.id}
                title={[option.groupLabel, option.description || option.label].filter(Boolean).join(" / ")}
              >
                {option.label}
              </span>
            ))}
          </span>
        ) : (
          <span className="muted-dash">Select...</span>
        )}
        <ChevronDown size={13} aria-hidden="true" className={open ? 'rotate' : ''} />
      </button>
      {open ? (
        <div className="popup-surface cell-enum-popover">
          <div className="popover-title">{enumCategoryLabels[category]}</div>
          {availableOptions.length === 0 ? <span className="empty-option">No options defined.</span> : null}
          {availableOptions.map((option, index) => (
            <div key={option.id}>
              {option.groupLabel && (index === 0 || availableOptions[index - 1].groupId !== option.groupId) ? (
                <div className="filter-option-group">{option.groupLabel}</div>
              ) : null}
              <label className={`check-row ${highlightedOptionId === option.id ? 'is-highlighted' : ''}`}>
                <input type="checkbox" checked={selected.includes(option.id)} onChange={() => toggle(option.id)} />
                <span>{option.label}</span>
              </label>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function RowKpiSelect({
  kpis,
  currentKpiId,
  selected,
  onChange
}: {
  kpis: KpiMetric[];
  currentKpiId: string;
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const controlRef = useCloseOnOutsideClick<HTMLDivElement>(open, () => setOpen(false));
  const availableKpis = kpis.filter((kpi) => kpi.id !== currentKpiId);
  const normalizedQuery = normalize(query);
  const visibleKpis = normalizedQuery
    ? availableKpis.filter((kpi) =>
        normalize(`${kpi.name} ${kpi.description.overview}`).includes(normalizedQuery)
      )
    : availableKpis;
  const selectedKpis = selected
    .map((id) => availableKpis.find((kpi) => kpi.id === id))
    .filter(Boolean) as KpiMetric[];
  const toggle = (id: string) => {
    onChange(selected.includes(id) ? selected.filter((value) => value !== id) : [...selected, id]);
  };

  useEffect(() => {
    if (!open) {
      setQuery('');
    }
  }, [open]);

  return (
    <div className="cell-enum-control cell-kpi-control" ref={controlRef}>
      <button
        className="cell-enum-trigger cell-kpi-trigger"
        type="button"
        aria-label="Edit prerequisite KPIs for row"
        onClick={() => setOpen((next) => !next)}
      >
        {selectedKpis.length ? (
          <span className="pill-list">
            {selectedKpis.map((option) => (
              <span className="option-pill" key={option.id} title={option.name}>
                {option.name}
              </span>
            ))}
          </span>
        ) : (
          <span className="muted-dash">Prerequisite KPI...</span>
        )}
        <ChevronDown size={13} aria-hidden="true" className={open ? 'rotate' : ''} />
      </button>
      {open ? (
        <div className="popup-surface cell-enum-popover">
          <div className="popover-title">Prerequisite KPI</div>
          <label className="popover-search">
            <Search size={13} aria-hidden="true" />
            <input
              value={query}
              placeholder="Search KPIs..."
              onChange={(event) => setQuery(event.target.value)}
              autoFocus
            />
          </label>
          {availableKpis.length === 0 ? <span className="empty-option">No other KPIs.</span> : null}
          {availableKpis.length > 0 && visibleKpis.length === 0 ? <span className="empty-option">No matches.</span> : null}
          {visibleKpis.map((option) => (
            <label className="check-row" key={option.id}>
              <input type="checkbox" checked={selected.includes(option.id)} onChange={() => toggle(option.id)} />
              <span>{option.name || 'Untitled KPI'}</span>
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );
}

const dimensionedSourceLabel = (name: string, dimensionLabel: string) =>
  `${name}${dimensionLabel ? ` by ${dimensionLabel}` : ''}`;

const spatiallyScaledTableLabel = (name: string, spatialUnit: string) =>
  `${name}${spatialUnit.trim() ? ` by ${spatialUnit.trim()}` : ''}`;

function LinkNetworkSelect({ value, label, onChange }: {
  value?: LinkNetwork;
  label: string;
  onChange: (value: LinkNetwork) => void;
}) {
  return <select className="link-network-select" data-network={value} aria-label={label} value={value ?? ''} required
    onChange={(event) => onChange(event.target.value as LinkNetwork)}>
    <option value="" disabled>Choose network…</option>
    {linkNetworks.map((network) => <option value={network} key={network} data-network={network}>{network}</option>)}
  </select>;
}

const dataSourceGroupName = (config: KpiPoolConfig, dataSourceId: string) =>
  config.dataSourceGroups.find((group) => group.itemIds.includes(dataSourceId))?.name.trim() || '';

const groupedDataSourceLabel = (config: KpiPoolConfig, source: DataSource, transfer?: LinkTransfer, fieldId?: string) => {
  const tableLabel = spatiallyScaledTableLabel(`${source.name}${isScenarioTable(config, source) ? ' scenario' : ''}`, sourceSpatialLabel(config, source, transfer, fieldId));
  const groupName = dataSourceGroupName(config, source.id);
  return groupName ? `${groupName} ${tableLabel}` : tableLabel;
};

function sourceUnitDisplay(config: KpiPoolConfig, source: DataSource) {
  const { unit, network } = sourceSpatialUnit(config, source);
  return network ? <><NetworkBadge network={network} /> {unit}</> : unit;
}

function SourceTableName({ config, source, showMetadata = false }: {
  config: KpiPoolConfig;
  source: DataSource;
  showMetadata?: boolean;
}) {
  const unit = sourceUnitDisplay(config, source);
  if (!showMetadata) return <>{source.name}{unit && <> by {unit}</>}</>;
  return <span className="data-source-table-label">
    {source.name}
    {isScenarioTable(config, source) && <> <span className="source-summary-dimension-badge">scenario</span></>}
    {unit && <> <span className="source-summary-dimension-badge">by {unit}</span></>}
  </span>;
}

const GroupedDataSourceDisplay = ({ config, source }: { config: KpiPoolConfig; source: DataSource }) => {
  const groupName = dataSourceGroupName(config, source.id);
  return <span className="grouped-data-source-label">
    {groupName ? <span className="data-source-group-badge">{groupName}</span> : null}
    <SourceTableName config={config} source={source} showMetadata />
    <TableAvailabilityFlag table={source} compact />
  </span>;
};

type SourceItemDimension = DataSourceFieldDimension & { isGrouped?: true };

const sourceItemDimensions = (config: KpiPoolConfig, item: KpiSourceItem): SourceItemDimension[] => {
  if (item.type === 'kpi') {
    return config.kpis.find((kpi) => kpi.id === item.kpiId)?.dimensions ?? [];
  }
  if (item.type !== 'dataField') return [];
  const source = config.dataSources.find((entry) => entry.id === item.dataSourceId);
  const original = source?.fieldGroups.find((group) => group.fieldIds.includes(item.fieldId))?.dimensions ?? [];
  const grouping = sourceTransferDimensions(config, item);
  return grouping ? [...original, ...grouping.map(dimension => ({ ...dimension, isGrouped: true as const }))] : original;
};

const sourceDimensionLabel = (config: KpiPoolConfig, item: KpiSourceItem) =>
  [...new Set(sourceItemDimensions(config, item).map(dimension => dimension.name.trim()).filter(Boolean))].join(', ');

const dimensionOptionsLabel = (dimension: DataSourceFieldDimension) =>
  dimension.options.length ? dimension.options.join(', ') : 'No options defined';

const linkedDomainDefinition = (config: KpiPoolConfig, enumId?: string) => enumId
  ? config.valueEnums.find((definition) => definition.id === enumId)
  : undefined;

const sourceDimensionsSummary = (config: KpiPoolConfig, dimensions: DataSourceFieldDimension[]) => dimensions
  .map((dimension) => {
    const globalDomain = linkedDomainDefinition(config, dimension.enumId);
    const domainLabel = globalDomain ? ` · Domain ${globalDomain.name || 'Untitled domain'}` : '';
    return `by ${dimension.name || 'Untitled dimension'}${domainLabel}: ${dimensionOptionsLabel(dimension)}`;
  })
  .join(' · ');

type SourceFieldDomain = {
  name: string;
  options: string[];
  enumId?: string;
};

const sourceItemFieldDomain = (config: KpiPoolConfig, item: KpiSourceItem): SourceFieldDomain | undefined => {
  if (item.type !== 'dataField') return undefined;
  const source = config.dataSources.find((entry) => entry.id === item.dataSourceId);
  const field = source?.fields.find((entry) => entry.id === item.fieldId);
  const isDomain = field?.dataType === 'enum' || (field?.dataType === 'collection' && field.collectionItemType === 'enum');
  if (!field || !isDomain) return undefined;
  const globalDomain = field.enumId
    ? config.valueEnums.find((definition) => definition.id === field.enumId)
    : undefined;
  return {
    name: globalDomain?.name.trim() || 'Custom domain',
    options: [...(globalDomain?.options ?? field.options)],
    ...(globalDomain ? { enumId: globalDomain.id } : {})
  };
};

const sourceFieldDomainSummary = (domain?: SourceFieldDomain) => domain
  ? `Domain ${domain.name}: ${domain.options.length ? domain.options.join(', ') : 'No options defined'}`
  : '';

const sourceItemLabel = (config: KpiPoolConfig, item: KpiSourceItem) => {
  if (item.type === 'custom') {
    return item.name || 'Untitled custom source';
  }
  if (item.type === 'kpi') {
    const referencedKpi = config.kpis.find((kpi) => kpi.id === item.kpiId);
    if (!referencedKpi) return 'Missing KPI';
    return dimensionedSourceLabel(referencedKpi.name, sourceDimensionLabel(config, item));
  }
  if (item.type === 'lookup') {
    return config.lookups.find((lookup) => lookup.id === item.lookupId)?.outputName ?? 'Missing lookup';
  }
  if (item.type === 'variable') {
    return config.variables.find((variable) => variable.id === item.variableId)?.name ?? 'Missing constant';
  }
  const source = config.dataSources.find((entry) => entry.id === item.dataSourceId);
  const field = source?.fields.find((entry) => entry.id === item.fieldId);
  const sourceName = source ? groupedDataSourceLabel(config, source, item.transfer, item.fieldId) : 'Missing source';
  return `${sourceName} / ${dimensionedSourceLabel(field?.name ?? 'Missing field', sourceDimensionLabel(config, item))}`;
};

const sourceItemTooltip = (config: KpiPoolConfig, item: KpiSourceItem) => {
  const label = sourceItemLabel(config, item);
  const fieldDomain = sourceItemFieldDomain(config, item);
  const dimensionDetails = sourceItemDimensions(config, item).map((dimension) => {
    const globalDomain = linkedDomainDefinition(config, dimension.enumId);
    return `${dimension.isGrouped ? 'Group by' : 'By'} ${dimension.name || 'Untitled dimension'}: ${dimensionOptionsLabel(dimension)}${globalDomain ? ` (global domain: ${globalDomain.name})` : ' (custom domain)'}`;
  });
  if (item.type === 'lookup') {
    const lookup = config.lookups.find((entry) => entry.id === item.lookupId);
    if (!lookup) return label;
    const type = lookup.outputValueType === 'enum'
      ? `Type: Domain${lookup.outputOptions.length ? ` (${lookup.outputOptions.join(', ')})` : ''}`
      : 'Type: Number';
    return [label, type, lookup.outputExplanation.trim()].filter(Boolean).join('\n');
  }
  if (item.type === 'variable') {
    const variable = config.variables.find((entry) => entry.id === item.variableId);
    const details = [
      variable?.explanation.trim(),
      variable?.defaultValue.trim() ? `Default Value: ${variable.defaultValue.trim()}` : '',
      variable?.unit.trim() ? `Unit: ${variable.unit.trim()}` : ''
    ].filter(Boolean);
    return details.length ? `${label}\n${details.join('\n')}` : label;
  }
  if (item.type !== 'dataField') return [label, ...dimensionDetails].join('\n');
  const source = config.dataSources.find((entry) => entry.id === item.dataSourceId);
  const field = source?.fields.find((entry) => entry.id === item.fieldId);
  const symbols = sourceTransferSymbols(config, item);
  const pointHints = item.transfer?.pointHints;
  const matches = pointHints ? pointHintKeys.flatMap(key => {
    const ref = pointHints[key];
    if (ref === undefined) return [];
    const hint = source?.fields.find(entry => entry.id === ref?.fieldId);
    return [`${pointHintDefinitions[key].label} = ${hint?.name || 'Choose field'}`];
  }) : [];
  const condition = item.transfer?.filter;
  const counted = item.transfer?.operator?.endsWith('_COUNT');
  const conditionBindings = condition?.fields.map(binding => {
    const field = source?.fields.find(entry => entry.id === binding.field.fieldId);
    return `${binding.alias || '?'} = ${field?.name || 'Choose field'}`;
  }).join(', ');
  const details = [
    ...(symbols ? [`Original · ${symbols.original.network} Link · ${symbols.original.latex}`, `Conflated · ${symbols.conflated.network} Link · ${symbols.conflated.latex}`] : []),
    condition?.expression && conditionBindings ? `Filter ${condition.expression} (${conditionBindings})` : '',
    matches.length ? `Point matching · ${matches.join(', ')}` : '',
    sourceFieldDomainSummary(fieldDomain),
    counted ? 'Type: Count' : field ? `Type: ${dataSourceFieldTypeLabels[field.dataType]}` : '',
    field?.meaning.trim(),
    !counted && field?.valueUnit ? `Unit: ${field.valueUnit}` : ''
  ].filter(Boolean);
  return [...dimensionDetails, ...details].length ? `${label}\n${[...dimensionDetails, ...details].join('\n')}` : label;
};

const lookupDefaultLatex = (lookup: LookupDefinition) => {
  const name = latexIdentifier(lookup.outputName) || 'Lookup';
  return `${name}(${','.repeat(Math.max(0, lookup.inputs.length - 1))})`;
};

const variableDefaultLatex = (variable: VariableDefinition) => latexIdentifier(variable.name) || 'variable';

const kpiDefaultLatex = (kpi: KpiMetric) => {
  const formulaItems = kpi.description.formulas.flatMap((group) => group.items);
  return formulaItems
    .slice()
    .reverse()
    .find((item) => item.formula.trim() || item.leftExpression.trim())
    ?.leftExpression ?? '';
};

const selectedDataSourceGroups = (config: KpiPoolConfig, kpi: KpiMetric) => {
  const sources = effectiveKpiSources(kpi);
  return config.dataSources.flatMap((dataSource) => {
    const items = sources.flatMap((source) => {
      if (source.type !== 'dataField' || source.dataSourceId !== dataSource.id) return [];
      const field = dataSource.fields.find((entry) => entry.id === source.fieldId);
      return field ? [{ source, field }] : [];
    });
    return items.length ? [{ dataSource, items }] : [];
  });
};

const latexIdentifier = (value: string) => value.replace(/\s+/g, '');

const sourceFieldDefaultLatex = (field: Pick<DataSourceField, 'name' | 'dataType'>, spatialUnit: string, dimensions: DataSourceFieldDimension[] = []) => {
  const fieldName = latexIdentifier(field.name);
  const spatial = spatialUnit;
  const dimensionTags = dimensions.map((dimension) => latexIdentifier(dimension.name)).filter(Boolean);
  const subscript = [...dimensionTags, spatial].filter(Boolean).join(',');
  const expression = field.dataType === 'collection' ? `\\{${fieldName}\\}` : fieldName;
  return subscript ? `${expression}_{${subscript}}` : expression;
};

const dataSourceFieldTypeLabels: Record<DataSourceFieldType, string> = {
  id: 'ID',
  number: 'Number',
  boolean: 'Boolean',
  text: 'Text',
  enum: 'Domain',
  collection: 'Collection'
};

const dataSourceCollectionItemTypeLabels: Record<DataSourceCollectionItemType, string> = {
  number: 'Numbers',
  enum: 'Domains',
  id: 'IDs',
  boolean: 'Booleans',
  text: 'Text values'
};

const fieldGroupDimensionLabel = (group?: DataSourceFieldGroup) =>
  group?.dimensions.map((dimension) => dimension.name.trim()).filter(Boolean).join(', ') ?? '';

const formulaDimensionsCache = new WeakMap<KpiMetric, { config: KpiPoolConfig; value: DataSourceFieldDimension[] }>();

const formulaDimensions = (config: KpiPoolConfig, kpi: KpiMetric): DataSourceFieldDimension[] => {
  const cached = formulaDimensionsCache.get(kpi);
  if (cached?.config === config) return cached.value;
  const combined = new Map<string, DataSourceFieldDimension>();
  const dimensions = [
    ...kpi.dimensions,
    ...kpi.sources.flatMap(source => sourceItemDimensions(config, source))
  ];
  dimensions.forEach((dimension) => {
    const key = dimension.name.trim().toLocaleLowerCase();
    if (!key) return;
    const existing = combined.get(key);
    if (!existing) {
      combined.set(key, { ...dimension, options: [...dimension.options] });
      return;
    }
    const existingOptions = new Set(existing.options.map((option) => option.toLocaleLowerCase()));
    dimension.options.forEach((option) => {
      const normalizedOption = option.toLocaleLowerCase();
      if (existingOptions.has(normalizedOption)) return;
      existing.options.push(option);
      existingOptions.add(normalizedOption);
    });
  });
  const value = [...combined.values()];
  formulaDimensionsCache.set(kpi, { config, value });
  return value;
};

type FormulaFieldDomain = {
  key: string;
  name: string;
  enumId?: string;
  options: string[];
  sourceIds: string[];
  groupingFields?: string[];
};

const formulaFieldDomainsCache = new WeakMap<KpiMetric, { config: KpiPoolConfig; value: FormulaFieldDomain[] }>();

const formulaFieldDomains = (config: KpiPoolConfig, kpi: KpiMetric): FormulaFieldDomain[] => {
  const cached = formulaFieldDomainsCache.get(kpi);
  if (cached?.config === config) return cached.value;
  const domains = new Map<string, FormulaFieldDomain>();
  const addDomain = (sourceId: string, localKey: string, enumId: string | undefined, options: string[], groupingField?: string) => {
    const globalDomain = enumId ? config.valueEnums.find((definition) => definition.id === enumId) : undefined;
    const key = globalDomain ? `global:${globalDomain.id}` : localKey;
    const existing = domains.get(key);
    if (existing) {
      if (!existing.sourceIds.includes(sourceId)) existing.sourceIds.push(sourceId);
      if (groupingField && !existing.groupingFields?.includes(groupingField)) existing.groupingFields = [...(existing.groupingFields ?? []), groupingField];
      if (groupingField && !globalDomain) existing.name = groupingField;
    } else {
      domains.set(key, {
        key,
        name: globalDomain?.name.trim() || groupingField || 'Custom domain',
        enumId: globalDomain?.id,
        options: [...(globalDomain?.options ?? options)],
        sourceIds: [sourceId],
        ...(groupingField ? { groupingFields: [groupingField] } : {})
      });
    }
  };
  kpi.sources.forEach((source) => {
    if (source.type === 'lookup') {
      const lookup = config.lookups.find((entry) => entry.id === source.lookupId);
      if (!lookup) return;
      lookup.inputs.forEach((input) => {
        if (input.valueType === 'enum') addDomain(source.id, `lookup:${lookup.id}:input:${input.id}`, input.enumId, input.options);
      });
      if (lookup.outputValueType === 'enum') addDomain(source.id, `lookup:${lookup.id}:output`, lookup.outputEnumId, lookup.outputOptions);
      return;
    }
    if (source.type !== 'dataField') return;
    const grouping = sourceTransferDimensions(config, source);
    if (grouping) {
      grouping.forEach(dimension => addDomain(source.id, `field:${source.dataSourceId}:${dimension.id}`,
        dimension.enumId, dimension.options, dimension.name));
      return;
    }
    const dataSource = config.dataSources.find((entry) => entry.id === source.dataSourceId);
    const field = dataSource?.fields.find((entry) => entry.id === source.fieldId);
    if (!field || (field.dataType !== 'enum' && !(field.dataType === 'collection' && field.collectionItemType === 'enum'))) return;
    addDomain(source.id, `field:${dataSource?.id ?? source.dataSourceId}:${field.id}`, field.enumId, field.options);
  });
  const value = [...domains.values()];
  formulaFieldDomainsCache.set(kpi, { config, value });
  return value;
};

function DataSourceHeader({
  config,
  onConfigChange: commitConfig,
  editRequest,
  onEditLibrarySource
}: {
  config: KpiPoolConfig;
  onConfigChange: (next: KpiPoolConfig) => void;
  editRequest?: SourceLibraryEditRequest;
  onEditLibrarySource: (target: SourceLibraryEditTarget) => void;
}) {
  const onConfigChange = (next: KpiPoolConfig) => commitConfig({ ...next, kpis: next.kpis.map((kpi) => reconcileKpiScenarios(next, kpi)), dataSources: reconcileFieldSources(next).map((source) => ({ ...source, category: next.dataSourceGroups.find((group) => group.itemIds.includes(source.id))?.category ?? source.category ?? 'Preprocessed Constants' })) });
  const customUnitRename = useCustomTableUnitRename(config, commitConfig);
  const [open, setOpen] = useState(false);
  const [sourceCategoryDragOver, setSourceCategoryDragOver] = useState<TableSourceCategory>();
  const [collapsedSourceCategories, setCollapsedSourceCategories] = useState<TableSourceCategory[]>([]);
  const [expandedSourceIds, setExpandedSourceIds] = useState<string[]>([]);
  const [expandedSourceGroupIds, setExpandedSourceGroupIds] = useState<string[]>([]);
  const [collapsedFieldGroupIds, setCollapsedFieldGroupIds] = useState<string[]>([]);
  const [expandedLookupIds, setExpandedLookupIds] = useState<string[]>([]);
  const [expandedLookupGroupIds, setExpandedLookupGroupIds] = useState<string[]>([]);
  const [lookupDetailsSourceIds, setLookupDetailsSourceIds] = useState<string[]>([]);
  const [expandedVariableGroupIds, setExpandedVariableGroupIds] = useState<string[]>([]);
  const [expandedValueEnumGroupIds, setExpandedValueEnumGroupIds] = useState<string[]>([]);
  const [activeLibrarySection, setActiveLibrarySection] = useState<'variables' | 'enums' | 'lookups' | 'tables'>('variables');
  const libraryListRef = useRef<HTMLDivElement | null>(null);
  const libraryScrollPositionsRef = useRef<Partial<Record<typeof activeLibrarySection, number>>>({});
  const [relationEditor, setRelationEditor] = useState<{
    sourceDataSourceId: string;
    targetDataSourceId: string;
    cardinality: TableRelation['cardinality'];
    direction: 'one' | 'many';
    principalDataSourceId?: string;
    anchor: 'primaryKey' | 'table' | 'linkedField' | 'tableLink';
    relationId?: string;
  } | null>(null);
  const [fieldGroupDomainPickerId, setFieldGroupDomainPickerId] = useState<string>();
  const [fieldDetailsEditor, setFieldDetailsEditor] = useState<{ dataSourceId: string; fieldId: string }>();
  const closeFieldDetails = useCallback(() => setFieldDetailsEditor(undefined), []);
  const [diagramOpen, setDiagramOpen] = useState(false);
  const [supportTarget, setSupportTarget] = useState<SupportTarget>();
  const [groupDetailsEditor, setGroupDetailsEditor] = useState<{ dataSourceId: string; groupId: string }>();
  const controlRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const navigatedEditRequestIdRef = useRef<number>();
  const [sourceDragIndex, setSourceDragIndex] = useState<number | null>(null);
  const [sourceDragOver, setSourceDragOver] = useState<{ sourceIndex: number; position: DropPosition } | null>(null);
  const [dimensionGroupDrag, setDimensionGroupDrag] = useState<{ sourceIndex: number; groupId: string } | null>(null);
  const [fieldDrag, setFieldDrag] = useState<{ sourceIndex: number; fieldIndex: number } | null>(null);
  const [fieldMoveMenu, setFieldMoveMenu] = useState<{
    sourceDataSourceId: string;
    fieldId: string;
    top: number;
    left: number;
  }>();
  const [fieldDragOver, setFieldDragOver] = useState<{ sourceIndex: number; fieldIndex: number; position: DropPosition } | null>(null);
  const [fieldInsertDragOver, setFieldInsertDragOver] = useState<{ sourceIndex: number; targetKey: string } | null>(null);
  const [fieldGroupDragOver, setFieldGroupDragOver] = useState<{ sourceIndex: number; groupId?: string } | null>(null);
  const [libraryItemDrag, setLibraryItemDrag] = useState<{ kind: LibraryKind; itemIndex: number } | null>(null);
  const [libraryGroupDrag, setLibraryGroupDrag] = useState<{ kind: LibraryKind; groupId: string } | null>(null);
  const [libraryItemDragOver, setLibraryItemDragOver] = useState<{ kind: LibraryKind; itemIndex: number; position: DropPosition } | null>(null);
  const [libraryGroupDragOver, setLibraryGroupDragOver] = useState<{ kind: LibraryKind; groupId?: string; position?: DropPosition } | null>(null);
  const [libraryInsertDragOver, setLibraryInsertDragOver] = useState<{ kind: LibraryKind; key: string } | null>(null);
  const [popoverPosition, setPopoverPosition] = useState<{ top: number; left: number; width: number; maxHeight: number }>();
  const [focusedEditRequest, setFocusedEditRequest] = useState<SourceLibraryEditRequest>();
  useEffect(() => {
    const navigate = (event: Event) => onEditLibrarySource({ kind: 'logic', logicId: (event as CustomEvent<string>).detail });
    window.addEventListener('kpi-open-logic', navigate);
    return () => window.removeEventListener('kpi-open-logic', navigate);
  }, [onEditLibrarySource]);
  const libraryVisible = open && Boolean(popoverPosition);
  useLayoutEffect(() => {
    const list = libraryListRef.current;
    if (!libraryVisible || !list) return;
    // Restore before paint; explicit source links can still scroll to their target afterward.
    list.scrollTop = libraryScrollPositionsRef.current[activeLibrarySection] ?? 0;
  }, [activeLibrarySection, libraryVisible]);
  useEffect(() => {
    if (!editRequest) return;
    setFocusedEditRequest(editRequest);
    setOpen(true);
    if (editRequest.kind === 'dataField') {
      setActiveLibrarySection('tables');
      setExpandedSourceIds((current) => [...new Set([...current, editRequest.dataSourceId])]);
      const source = config.dataSources.find((entry) => entry.id === editRequest.dataSourceId);
      const sourceGroup = config.dataSourceGroups.find((entry) => entry.itemIds.includes(editRequest.dataSourceId));
      setCollapsedSourceCategories((current) => current.filter((category) => category !== (sourceGroup?.category ?? source?.category ?? 'Preprocessed Constants')));
      if (sourceGroup) {
        setExpandedSourceGroupIds((current) => [...new Set([...current, sourceGroup.id])]);
      }
      const group = source?.fieldGroups.find((entry) => entry.fieldIds.includes(editRequest.fieldId));
      if (group) {
        setCollapsedFieldGroupIds((current) => current.filter((id) => id !== group.id));
      }
      return;
    }
    if (editRequest.kind === 'lookup') {
      setActiveLibrarySection('lookups');
      setExpandedLookupIds((current) => [...new Set([...current, editRequest.lookupId])]);
      const group = config.lookupGroups.find((entry) => entry.itemIds.includes(editRequest.lookupId));
      if (group) {
        setExpandedLookupGroupIds((current) => [...new Set([...current, group.id])]);
      }
      return;
    }
    if (editRequest.kind === 'domain') {
      setActiveLibrarySection('enums');
      const group = config.valueEnumGroups.find((entry) => entry.itemIds.includes(editRequest.domainId));
      if (group) {
        setExpandedValueEnumGroupIds((current) => [...new Set([...current, group.id])]);
      }
      return;
    }
    setActiveLibrarySection('variables');
    if (editRequest.kind === 'logic') return;
    const group = config.variableGroups.find((entry) => entry.itemIds.includes(editRequest.variableId));
    if (group) {
      setExpandedVariableGroupIds((current) => [...new Set([...current, group.id])]);
    }
  }, [editRequest?.requestId]);

  useEffect(() => {
    if (!open || !popoverPosition || !focusedEditRequest) return undefined;
    if (navigatedEditRequestIdRef.current === focusedEditRequest.requestId) return undefined;
    const targetKey = sourceLibraryTargetKey(focusedEditRequest);
    const frame = window.requestAnimationFrame(() => {
      const target = [...(popoverRef.current?.querySelectorAll<HTMLElement>('[data-library-target]') ?? [])]
        .find((element) => element.dataset.libraryTarget === targetKey);
      if (!target) return;
      navigatedEditRequestIdRef.current = focusedEditRequest.requestId;
      target.scrollIntoView({ block: 'center' });
      if (focusedEditRequest.kind !== 'domain') {
        target.querySelector<HTMLInputElement>('input:not([type="checkbox"])')?.focus();
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusedEditRequest, open, popoverPosition]);

  useEffect(() => {
    if (!focusedEditRequest) return undefined;
    const requestId = focusedEditRequest.requestId;
    const targetKey = sourceLibraryTargetKey(focusedEditRequest);
    const timeout = window.setTimeout(() => {
      const target = [...(popoverRef.current?.querySelectorAll<HTMLElement>('[data-library-target]') ?? [])]
        .find((element) => element.dataset.libraryTarget === targetKey);
      if (target?.contains(document.activeElement)) {
        (document.activeElement as HTMLElement)?.blur();
      }
      setFocusedEditRequest((current) => current?.requestId === requestId ? undefined : current);
    }, transientSourceHighlightDurationMs);
    return () => window.clearTimeout(timeout);
  }, [focusedEditRequest?.requestId]);
  useLayoutEffect(() => {
    if (!open) return undefined;
    const updatePosition = () => {
      const anchor = controlRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const width = Math.min(840, window.innerWidth - 24);
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
      const top = Math.min(rect.bottom + 6, window.innerHeight - 12);
      setPopoverPosition({ top, left, width, maxHeight: Math.max(180, window.innerHeight - top - 12) });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('.data-source-field-move-menu, .field-relation-popover')) return;
      setFieldMoveMenu(undefined);
      if (target instanceof Node && (controlRef.current?.contains(target) || popoverRef.current?.contains(target))) return;
      if (fieldDetailsEditor && target instanceof Element && target.closest('.kpi-note-dialog-backdrop')) return;
      if (diagramOpen && target instanceof Element && target.closest('.table-diagram-backdrop')) return;
      if (target instanceof Element && target.closest('[data-preserve-source-library-state]')) return;
      consumeOutsidePopupPointerDown(event);
      const activeElement = document.activeElement;
      if (activeElement instanceof HTMLElement && activeElement.classList.contains('markdown-rich-editor')) activeElement.blur();
      setOpen(false);
      setRelationEditor(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (fieldMoveMenu) {
          setFieldMoveMenu(undefined);
          return;
        }
        if (fieldDetailsEditor || supportTarget || groupDetailsEditor) return;
        if (diagramOpen) {
          return;
        }
        if (relationEditor) {
          setRelationEditor(null);
        } else {
          const activeElement = document.activeElement;
          if (activeElement instanceof HTMLElement && activeElement.classList.contains('markdown-rich-editor')) activeElement.blur();
          setOpen(false);
        }
      }
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [diagramOpen, fieldDetailsEditor, fieldMoveMenu, open, relationEditor, supportTarget, groupDetailsEditor]);
  const patchDataSources = (dataSources: DataSource[], dataSourceGroups = config.dataSourceGroups) => {
    onConfigChange({ ...config, dataSources: synchronizeRelationKeyNames(config.dataSources, dataSources, config.tableRelations), dataSourceGroups });
  };
  const patchLookups = (lookups: LookupDefinition[], lookupGroups = config.lookupGroups) =>
    onConfigChange({ ...config, lookups, lookupGroups });
  const patchVariables = (variables: VariableDefinition[], variableGroups = config.variableGroups) =>
    onConfigChange({ ...config, variables, variableGroups });
  const patchValueEnums = (valueEnums: ValueEnumDefinition[], valueEnumGroups = config.valueEnumGroups) =>
    onConfigChange({ ...config, valueEnums, valueEnumGroups });
  const addValueEnum = (insertionIndex = config.valueEnums.length, groupId?: string, shiftGroupsAtInsertion = true) => {
    const definition: ValueEnumDefinition = { id: createLocalId('value-enum'), name: 'New domain', options: [] };
    const index = Math.max(0, Math.min(insertionIndex, config.valueEnums.length));
    patchValueEnums(
      [...config.valueEnums.slice(0, index), definition, ...config.valueEnums.slice(index)],
      config.valueEnumGroups.map((group) => ({
        ...group,
        position: shiftGroupsAtInsertion && group.position >= index && group.id !== groupId ? group.position + 1 : group.position,
        itemIds: group.id === groupId ? [...group.itemIds, definition.id] : group.itemIds
      }))
    );
  };
  const updateValueEnum = (enumIndex: number, partial: Partial<ValueEnumDefinition>) => {
    const current = config.valueEnums[enumIndex];
    if (!current) return;
    const updated = { ...current, ...partial };
    const syncDimension = (dimension: DataSourceFieldDimension) => dimension.enumId === current.id
      ? { ...dimension, options: [...updated.options] }
      : dimension;
    onConfigChange({
      ...config,
      valueEnums: config.valueEnums.map((definition, index) => index === enumIndex ? updated : definition),
      dataSources: config.dataSources.map((source) => {
        const hasLinkedField = source.fields.some((field) => field.enumId === current.id);
        const hasLinkedGroupDimension = source.fieldGroups.some((group) =>
          group.dimensions.some((dimension) => dimension.enumId === current.id)
        );
        if (!hasLinkedField && !hasLinkedGroupDimension) return source;

        return {
          ...source,
          fields: hasLinkedField
            ? source.fields.map((field) => field.enumId === current.id
                ? { ...field, options: [...updated.options] }
                : field)
            : source.fields,
          fieldGroups: hasLinkedGroupDimension
            ? source.fieldGroups.map((group) => group.dimensions.some((dimension) => dimension.enumId === current.id)
                ? { ...group, dimensions: group.dimensions.map(syncDimension) }
                : group)
            : source.fieldGroups
        };
      }),
      lookups: config.lookups.map((lookup) => {
        const hasLinkedOutput = lookup.outputEnumId === current.id;
        const hasLinkedInput = lookup.inputs.some((input) => input.enumId === current.id);
        if (!hasLinkedOutput && !hasLinkedInput) return lookup;

        return {
          ...lookup,
          outputOptions: hasLinkedOutput ? [...updated.options] : lookup.outputOptions,
          inputs: hasLinkedInput
            ? lookup.inputs.map((input) => input.enumId === current.id ? { ...input, options: [...updated.options] } : input)
            : lookup.inputs
        };
      }),
      kpis: config.kpis.map((kpi) => kpi.dimensions.some((dimension) => dimension.enumId === current.id)
        ? { ...kpi, dimensions: kpi.dimensions.map(syncDimension) }
        : kpi)
    });
  };
  const duplicateValueEnum = (enumIndex: number) => {
    const definition = config.valueEnums[enumIndex];
    if (!definition) return;
    const duplicate = { ...definition, id: createLocalId('value-enum'), name: `${definition.name || 'Untitled domain'} copy`, options: [...definition.options] };
    const containingGroup = config.valueEnumGroups.find((group) => group.itemIds.includes(definition.id));
    patchValueEnums(
      [...config.valueEnums.slice(0, enumIndex + 1), duplicate, ...config.valueEnums.slice(enumIndex + 1)],
      config.valueEnumGroups.map((group) => {
        const memberIndex = group.itemIds.indexOf(definition.id);
        return {
          ...group,
          position: group.position > enumIndex ? group.position + 1 : group.position,
          itemIds: memberIndex < 0 ? group.itemIds : [...group.itemIds.slice(0, memberIndex + 1), duplicate.id, ...group.itemIds.slice(memberIndex + 1)]
        };
      })
    );
    if (containingGroup) setExpandedValueEnumGroupIds((currentIds) => [...new Set([...currentIds, containingGroup.id])]);
  };
  const deleteValueEnum = (enumIndex: number) => {
    const enumId = config.valueEnums[enumIndex]?.id;
    if (!enumId) return;
    const clearDimension = (dimension: DataSourceFieldDimension) => dimension.enumId === enumId
      ? { ...dimension, enumId: undefined }
      : dimension;
    onConfigChange({
      ...config,
      valueEnums: config.valueEnums.filter((_, index) => index !== enumIndex),
      valueEnumGroups: config.valueEnumGroups.map((group) => ({
        ...group,
        position: group.position > enumIndex ? group.position - 1 : group.position,
        itemIds: group.itemIds.filter((id) => id !== enumId)
      })),
      dataSources: config.dataSources.map((source) => ({
        ...source,
        fields: source.fields.map((field) => field.enumId === enumId ? { ...field, enumId: undefined } : field),
        fieldGroups: source.fieldGroups.map((group) => ({ ...group, dimensions: group.dimensions.map(clearDimension) }))
      })),
      lookups: config.lookups.map((lookup) => ({
        ...lookup,
        outputEnumId: lookup.outputEnumId === enumId ? undefined : lookup.outputEnumId,
        inputs: lookup.inputs.map((input) => input.enumId === enumId ? { ...input, enumId: undefined } : input)
      })),
      kpis: config.kpis.map((kpi) => ({ ...kpi, dimensions: kpi.dimensions.map(clearDimension) }))
    });
  };
  const addLookup = (insertionIndex = config.lookups.length, groupId?: string, shiftGroupsAtInsertion = true) => {
    const lookup: LookupDefinition = {
      id: createLocalId('lookup'),
      outputName: 'New lookup',
      outputExplanation: '',
      outputValueType: 'number',
      outputOptions: [],
      text: '',
      inputs: []
    };
    const index = Math.max(0, Math.min(insertionIndex, config.lookups.length));
    patchLookups(
      [...config.lookups.slice(0, index), lookup, ...config.lookups.slice(index)],
      config.lookupGroups.map((group) => ({
        ...group,
        position: shiftGroupsAtInsertion && group.position >= index && group.id !== groupId ? group.position + 1 : group.position,
        itemIds: group.id === groupId ? [...group.itemIds, lookup.id] : group.itemIds
      }))
    );
    setExpandedLookupIds((current) => [...new Set([...current, lookup.id])]);
  };
  const updateLookup = (lookupIndex: number, partial: Partial<LookupDefinition>) =>
    patchLookups(config.lookups.map((lookup, index) => index === lookupIndex ? { ...lookup, ...partial } : lookup));
  const duplicateLookup = (lookupIndex: number) => {
    const lookup = config.lookups[lookupIndex];
    if (!lookup) return;
    const duplicate: LookupDefinition = {
      ...lookup,
      id: createLocalId('lookup'),
      outputName: `${lookup.outputName || 'Untitled lookup'} copy`,
      inputs: lookup.inputs.map((input) => ({ ...input, id: createLocalId('lookup-input') }))
    };
    const containingGroup = config.lookupGroups.find((group) => group.itemIds.includes(lookup.id));
    patchLookups(
      [...config.lookups.slice(0, lookupIndex + 1), duplicate, ...config.lookups.slice(lookupIndex + 1)],
      config.lookupGroups.map((group) => {
        const memberIndex = group.itemIds.indexOf(lookup.id);
        return {
          ...group,
          position: group.position > lookupIndex ? group.position + 1 : group.position,
          itemIds: memberIndex < 0
            ? group.itemIds
            : [...group.itemIds.slice(0, memberIndex + 1), duplicate.id, ...group.itemIds.slice(memberIndex + 1)]
        };
      })
    );
    if (containingGroup) setExpandedLookupGroupIds((current) => [...new Set([...current, containingGroup.id])]);
    setExpandedLookupIds((current) => [...new Set([...current, duplicate.id])]);
  };
  const deleteLookup = (lookupIndex: number) => {
    const lookupId = config.lookups[lookupIndex]?.id;
    if (!lookupId) return;
    setExpandedLookupIds((current) => current.filter((id) => id !== lookupId));
    setLookupDetailsSourceIds((current) => current.filter((id) => id !== lookupId));
    onConfigChange({
      ...config,
      lookups: config.lookups.filter((_, index) => index !== lookupIndex),
      lookupGroups: config.lookupGroups.map((group) => ({
        ...group,
        position: group.position > lookupIndex ? group.position - 1 : group.position,
        itemIds: group.itemIds.filter((id) => id !== lookupId)
      })),
      kpis: config.kpis.map((kpi) => ({
        ...kpi,
        sources: kpi.sources.filter((source) => source.type !== 'lookup' || source.lookupId !== lookupId)
      }))
    });
  };
  const addVariable = (insertionIndex = config.variables.length, groupId?: string, shiftGroupsAtInsertion = true) => {
    const variable: VariableDefinition = {
      id: createLocalId('variable'),
      name: 'New constant',
      explanation: '',
      defaultValue: '',
      unit: ''
    };
    const index = Math.max(0, Math.min(insertionIndex, config.variables.length));
    patchVariables(
      [...config.variables.slice(0, index), variable, ...config.variables.slice(index)],
      config.variableGroups.map((group) => ({
        ...group,
        position: shiftGroupsAtInsertion && group.position >= index && group.id !== groupId ? group.position + 1 : group.position,
        itemIds: group.id === groupId ? [...group.itemIds, variable.id] : group.itemIds
      }))
    );
  };
  const updateVariable = (variableIndex: number, partial: Partial<VariableDefinition>) =>
    patchVariables(config.variables.map((variable, index) => index === variableIndex ? { ...variable, ...partial } : variable));
  const duplicateVariable = (variableIndex: number) => {
    const variable = config.variables[variableIndex];
    if (!variable) return;
    const duplicate: VariableDefinition = {
      ...variable,
      id: createLocalId('variable'),
      name: `${variable.name || 'Untitled constant'} copy`
    };
    const containingGroup = config.variableGroups.find((group) => group.itemIds.includes(variable.id));
    patchVariables(
      [...config.variables.slice(0, variableIndex + 1), duplicate, ...config.variables.slice(variableIndex + 1)],
      config.variableGroups.map((group) => {
        const memberIndex = group.itemIds.indexOf(variable.id);
        return {
          ...group,
          position: group.position > variableIndex ? group.position + 1 : group.position,
          itemIds: memberIndex < 0
            ? group.itemIds
            : [...group.itemIds.slice(0, memberIndex + 1), duplicate.id, ...group.itemIds.slice(memberIndex + 1)]
        };
      })
    );
    if (containingGroup) setExpandedVariableGroupIds((current) => [...new Set([...current, containingGroup.id])]);
  };
  const deleteVariable = (variableIndex: number) => {
    const variableId = config.variables[variableIndex]?.id;
    if (!variableId) return;
    onConfigChange({
      ...config,
      variables: config.variables.filter((_, index) => index !== variableIndex),
      variableGroups: config.variableGroups.map((group) => ({
        ...group,
        position: group.position > variableIndex ? group.position - 1 : group.position,
        itemIds: group.itemIds.filter((id) => id !== variableId)
      })),
      kpis: config.kpis.map((kpi) => ({
        ...kpi,
        sources: kpi.sources.filter((source) => source.type !== 'variable' || source.variableId !== variableId)
      }))
    });
  };
  const addLibraryGroup = (kind: LibraryKind, position: number, beforeGroupId?: string, category: TableSourceCategory = 'Preprocessed Constants') => {
    const group: DataLibraryGroup = {
      id: createLocalId(`${kind}-group`),
      ...(kind === 'source' ? { category } : {}),
      name: 'New group',
      itemIds: [],
      position
    };
    const insertGroup = (groups: DataLibraryGroup[]) => {
      const insertionIndex = beforeGroupId ? groups.findIndex((entry) => entry.id === beforeGroupId) : -1;
      return insertionIndex < 0
        ? [...groups, group]
        : [...groups.slice(0, insertionIndex), group, ...groups.slice(insertionIndex)];
    };
    if (kind === 'source') {
      onConfigChange({ ...config, dataSourceGroups: insertGroup(config.dataSourceGroups) });
      setExpandedSourceGroupIds((current) => [...current, group.id]);
    } else if (kind === 'lookup') {
      onConfigChange({ ...config, lookupGroups: insertGroup(config.lookupGroups) });
    } else if (kind === 'variable') {
      onConfigChange({ ...config, variableGroups: insertGroup(config.variableGroups) });
    } else {
      onConfigChange({ ...config, valueEnumGroups: insertGroup(config.valueEnumGroups) });
      setExpandedValueEnumGroupIds((current) => [...current, group.id]);
    }
  };
  const updateLibraryGroup = (kind: LibraryKind, groupId: string, partial: Partial<DataLibraryGroup>) => {
    if (kind === 'source') {
      onConfigChange({
        ...config,
        dataSourceGroups: config.dataSourceGroups.map((group) => group.id === groupId ? { ...group, ...partial } : group)
      });
    } else if (kind === 'lookup') {
      onConfigChange({
        ...config,
        lookupGroups: config.lookupGroups.map((group) => group.id === groupId ? { ...group, ...partial } : group)
      });
    } else if (kind === 'variable') {
      onConfigChange({
        ...config,
        variableGroups: config.variableGroups.map((group) => group.id === groupId ? { ...group, ...partial } : group)
      });
    } else {
      onConfigChange({
        ...config,
        valueEnumGroups: config.valueEnumGroups.map((group) => group.id === groupId ? { ...group, ...partial } : group)
      });
    }
  };
  const deleteLibraryGroup = (kind: LibraryKind, groupId: string) => {
    if (kind === 'source') {
      setExpandedSourceGroupIds((current) => current.filter((id) => id !== groupId));
      onConfigChange({ ...config, dataSourceGroups: config.dataSourceGroups.filter((group) => group.id !== groupId) });
    } else if (kind === 'lookup') {
      setExpandedLookupGroupIds((current) => current.filter((id) => id !== groupId));
      onConfigChange({ ...config, lookupGroups: config.lookupGroups.filter((group) => group.id !== groupId) });
    } else if (kind === 'variable') {
      setExpandedVariableGroupIds((current) => current.filter((id) => id !== groupId));
      onConfigChange({ ...config, variableGroups: config.variableGroups.filter((group) => group.id !== groupId) });
    } else {
      setExpandedValueEnumGroupIds((current) => current.filter((id) => id !== groupId));
      onConfigChange({ ...config, valueEnumGroups: config.valueEnumGroups.filter((group) => group.id !== groupId) });
    }
  };
  const assignLibraryItemToGroup = (kind: LibraryKind, itemId: string, groupId?: string) => {
    const groups = kind === 'source' ? config.dataSourceGroups : kind === 'lookup' ? config.lookupGroups : kind === 'variable' ? config.variableGroups : config.valueEnumGroups;
    const nextGroups = groups.map((group) => ({
      ...group,
      itemIds: group.id === groupId
        ? group.itemIds.includes(itemId) ? group.itemIds : [...group.itemIds, itemId]
        : group.itemIds.filter((id) => id !== itemId)
    }));
    if (kind === 'source') onConfigChange({ ...config, dataSourceGroups: nextGroups });
    else if (kind === 'lookup') onConfigChange({ ...config, lookupGroups: nextGroups });
    else if (kind === 'variable') onConfigChange({ ...config, variableGroups: nextGroups });
    else onConfigChange({ ...config, valueEnumGroups: nextGroups });
  };
  const moveLibraryCollection = <T extends { id: string },>(
    items: T[],
    groups: DataLibraryGroup[],
    sourceIndex: number,
    targetIndex: number,
    position: DropPosition,
    groupId?: string,
    shiftGroupsAtTarget = true
  ) => {
    const nextItems = [...items];
    const itemToMove = nextItems[sourceIndex];
    if (!itemToMove) return { items, groups };
    const targetBoundary = targetIndex + (position === 'after' ? 1 : 0);
    const [moved] = nextItems.splice(sourceIndex, 1);
    let insertionIndex = targetBoundary;
    if (sourceIndex < insertionIndex) insertionIndex -= 1;
    nextItems.splice(Math.max(0, Math.min(insertionIndex, nextItems.length)), 0, moved);
    return {
      items: nextItems,
      groups: groups.map((group) => {
        const positionAfterRemoval = group.position > sourceIndex ? group.position - 1 : group.position;
        const nextPosition = shiftGroupsAtTarget && group.id !== groupId && group.position >= targetBoundary
          ? positionAfterRemoval + 1
          : positionAfterRemoval;
        return {
          ...group,
          position: nextPosition,
          itemIds: group.id === groupId
            ? group.itemIds.includes(moved.id) ? group.itemIds : [...group.itemIds, moved.id]
            : group.itemIds.filter((id) => id !== moved.id)
        };
      })
    };
  };
  const moveLibraryItem = (
    kind: LibraryKind,
    targetIndex: number,
    position: DropPosition,
    groupId?: string,
    shiftGroupsAtTarget = true,
    category?: TableSourceCategory
  ) => {
    if (!libraryItemDrag || libraryItemDrag.kind !== kind) return;
    if (kind === 'source') {
      const result = moveLibraryCollection(
        config.dataSources,
        config.dataSourceGroups,
        libraryItemDrag.itemIndex,
        targetIndex,
        position,
        groupId,
        shiftGroupsAtTarget
      );
      onConfigChange({ ...config, dataSources: result.items.map((source) => source.id === config.dataSources[libraryItemDrag.itemIndex]?.id ? { ...source, category: category ?? config.dataSourceGroups.find((group) => group.id === groupId)?.category ?? config.dataSources[targetIndex]?.category ?? source.category } : source), dataSourceGroups: result.groups });
    } else if (kind === 'lookup') {
      const result = moveLibraryCollection(
        config.lookups,
        config.lookupGroups,
        libraryItemDrag.itemIndex,
        targetIndex,
        position,
        groupId,
        shiftGroupsAtTarget
      );
      onConfigChange({ ...config, lookups: result.items, lookupGroups: result.groups });
    } else if (kind === 'variable') {
      const result = moveLibraryCollection(
        config.variables,
        config.variableGroups,
        libraryItemDrag.itemIndex,
        targetIndex,
        position,
        groupId,
        shiftGroupsAtTarget
      );
      onConfigChange({ ...config, variables: result.items, variableGroups: result.groups });
    } else {
      const result = moveLibraryCollection(
        config.valueEnums,
        config.valueEnumGroups,
        libraryItemDrag.itemIndex,
        targetIndex,
        position,
        groupId,
        shiftGroupsAtTarget
      );
      onConfigChange({ ...config, valueEnums: result.items, valueEnumGroups: result.groups });
    }
  };
  const moveLibraryGroupCollection = <T extends { id: string },>(
    items: T[],
    groups: DataLibraryGroup[],
    sourceGroupId: string,
    target: { type: 'group'; groupId: string; position: DropPosition } | { type: 'item'; itemId: string; position: DropPosition } | { type: 'end' }
  ) => {
    const groupedItemIds = new Set(groups.flatMap((group) => group.itemIds));
    const groupsByPosition = new Map<number, DataLibraryGroup[]>();
    groups.forEach((group) => {
      const position = Math.max(0, Math.min(group.position, items.length));
      groupsByPosition.set(position, [...(groupsByPosition.get(position) ?? []), group]);
    });
    const blocks: Array<
      | { type: 'group'; group: DataLibraryGroup; items: T[] }
      | { type: 'item'; item: T }
    > = [];
    for (let index = 0; index <= items.length; index += 1) {
      (groupsByPosition.get(index) ?? []).forEach((group) => {
        const itemIds = new Set(group.itemIds);
        blocks.push({ type: 'group', group, items: items.filter((item) => itemIds.has(item.id)) });
      });
      const item = items[index];
      if (item && !groupedItemIds.has(item.id)) blocks.push({ type: 'item', item });
    }

    const sourceIndex = blocks.findIndex((block) => block.type === 'group' && block.group.id === sourceGroupId);
    if (sourceIndex < 0) return { items, groups };
    const [moved] = blocks.splice(sourceIndex, 1);
    let insertionIndex = blocks.length;
    if (target.type === 'group') {
      const targetIndex = blocks.findIndex((block) => block.type === 'group' && block.group.id === target.groupId);
      if (targetIndex >= 0) insertionIndex = targetIndex + (target.position === 'after' ? 1 : 0);
    } else if (target.type === 'item') {
      const targetIndex = blocks.findIndex((block) => block.type === 'item' && block.item.id === target.itemId);
      if (targetIndex >= 0) insertionIndex = targetIndex + (target.position === 'after' ? 1 : 0);
    }
    blocks.splice(insertionIndex, 0, moved);

    const nextItems: T[] = [];
    const nextGroups: DataLibraryGroup[] = [];
    blocks.forEach((block) => {
      if (block.type === 'item') {
        nextItems.push(block.item);
        return;
      }
      nextGroups.push({ ...block.group, position: nextItems.length });
      nextItems.push(...block.items);
    });
    return { items: nextItems, groups: nextGroups };
  };
  const moveLibraryGroup = (
    kind: LibraryKind,
    target: { type: 'group'; groupId: string; position: DropPosition } | { type: 'item'; itemId: string; position: DropPosition } | { type: 'end' },
    category?: TableSourceCategory
  ) => {
    if (!libraryGroupDrag || libraryGroupDrag.kind !== kind) return;
    if (target.type === 'group' && target.groupId === libraryGroupDrag.groupId) return;
    if (kind === 'source') {
      const result = moveLibraryGroupCollection(config.dataSources, config.dataSourceGroups, libraryGroupDrag.groupId, target);
      onConfigChange({ ...config, dataSources: result.items, dataSourceGroups: result.groups.map((group) => group.id === libraryGroupDrag.groupId ? { ...group, category: category ?? (target.type === 'group' ? config.dataSourceGroups.find((entry) => entry.id === target.groupId)?.category : target.type === 'item' ? config.dataSources.find((entry) => entry.id === target.itemId)?.category : group.category) ?? 'Preprocessed Constants' } : group) });
    } else if (kind === 'lookup') {
      const result = moveLibraryGroupCollection(config.lookups, config.lookupGroups, libraryGroupDrag.groupId, target);
      onConfigChange({ ...config, lookups: result.items, lookupGroups: result.groups });
    } else if (kind === 'variable') {
      const result = moveLibraryGroupCollection(config.variables, config.variableGroups, libraryGroupDrag.groupId, target);
      onConfigChange({ ...config, variables: result.items, variableGroups: result.groups });
    } else {
      const result = moveLibraryGroupCollection(config.valueEnums, config.valueEnumGroups, libraryGroupDrag.groupId, target);
      onConfigChange({ ...config, valueEnums: result.items, valueEnumGroups: result.groups });
    }
  };
  const addLookupInput = (lookupIndex: number, insertionIndex?: number) => {
    const lookup = config.lookups[lookupIndex];
    const index = Math.max(0, Math.min(insertionIndex ?? lookup.inputs.length, lookup.inputs.length));
    const input: LookupInput = {
      id: createLocalId('lookup-input'),
      representation: '',
      explanation: '',
      valueType: 'number',
      options: []
    };
    updateLookup(lookupIndex, { inputs: [...lookup.inputs.slice(0, index), input, ...lookup.inputs.slice(index)] });
  };
  const updateLookupInput = (lookupIndex: number, inputIndex: number, partial: Partial<LookupInput>) => {
    const lookup = config.lookups[lookupIndex];
    updateLookup(lookupIndex, { inputs: lookup.inputs.map((input, index) => index === inputIndex ? { ...input, ...partial } : input) });
  };
  const duplicateLookupInput = (lookupIndex: number, inputIndex: number) => {
    const lookup = config.lookups[lookupIndex];
    const input = lookup.inputs[inputIndex];
    if (!input) return;
    const duplicate = { ...input, id: createLocalId('lookup-input') };
    updateLookup(lookupIndex, { inputs: [...lookup.inputs.slice(0, inputIndex + 1), duplicate, ...lookup.inputs.slice(inputIndex + 1)] });
  };
  const deleteLookupInput = (lookupIndex: number, inputIndex: number) => {
    const lookup = config.lookups[lookupIndex];
    updateLookup(lookupIndex, { inputs: lookup.inputs.filter((_, index) => index !== inputIndex) });
  };
  const renderLookupEnumOptions = (
    options: string[],
    label: string,
    onChange: (options: string[]) => void,
    enumId?: string,
    onEnumChange?: (enumId?: string) => void
  ) => (
    <div className="lookup-enum-options">
      {onEnumChange ? <ValueEnumModeControl
        definitions={config.valueEnums}
        groups={config.valueEnumGroups}
        enumId={enumId}
        label={label}
        onEnumChange={onEnumChange}
        onViewDomain={(domainId) => onEditLibrarySource({ kind: 'domain', domainId })}
      /> : null}
      {!enumId ? <>
        <span className="lookup-enum-options-label">Custom options</span>
        <EnumOptionEditor options={options} label={`${label} domain`} onChange={onChange} required />
      </> : null}
    </div>
  );
  const fallbackPrimaryKeyName = fallbackRelationKeyName;
  const uniqueFieldName = (source: DataSource, preferred: string) => {
    const names = new Set(source.fields.map((field) => field.name.trim().toLocaleLowerCase()));
    if (!names.has(preferred.toLocaleLowerCase())) return preferred;
    let suffix = 2;
    while (names.has(`${preferred}${suffix}`.toLocaleLowerCase())) suffix += 1;
    return `${preferred}${suffix}`;
  };
  const removeRelations = (relationIds: Set<string>, removedDataSourceIds = new Set<string>()) => {
    const removedFieldKeys = new Set(config.dataSources.flatMap((source) => source.fields
      .filter((field) => field.generatedRelationId && relationIds.has(field.generatedRelationId))
      .map((field) => `${source.id}\u0000${field.id}`)));
    onConfigChange({
      ...config,
      tableRelations: config.tableRelations.filter((relation) => !relationIds.has(relation.id)),
      dataSources: config.dataSources
        .filter((source) => !removedDataSourceIds.has(source.id))
        .map((source) => {
          const fields = source.fields.filter((field) => !field.generatedRelationId || !relationIds.has(field.generatedRelationId));
          const fieldIds = new Set(fields.map((field) => field.id));
          return {
            ...source,
            fields,
            fieldGroups: source.fieldGroups.map((group) => ({ ...group, fieldIds: group.fieldIds.filter((id) => fieldIds.has(id)) }))
          };
        }),
      dataSourceGroups: config.dataSourceGroups.map((group) => ({
        ...group,
        position: group.position - config.dataSources
          .slice(0, group.position)
          .filter((source) => removedDataSourceIds.has(source.id)).length,
        itemIds: group.itemIds.filter((id) => !removedDataSourceIds.has(id))
      })),
      kpis: config.kpis.map((kpi) => ({
        ...kpi,
        sources: kpi.sources.filter((source) => source.type !== 'dataField' || (
          !removedDataSourceIds.has(source.dataSourceId) && !removedFieldKeys.has(`${source.dataSourceId}\u0000${source.fieldId}`)
        ))
      }))
    });
  };
  const deleteTableRelation = (relationId: string) => {
    removeRelations(new Set([relationId]));
    if (relationEditor?.relationId === relationId) setRelationEditor(null);
  };
  const editTableRelation = (relationId: string, dataSourceId: string, anchor: NonNullable<typeof relationEditor>['anchor']) => {
    const relation = config.tableRelations.find((entry) => entry.id === relationId);
    if (!relation) return;
    const isSource = relation.sourceDataSourceId === dataSourceId;
    setRelationEditor({
      relationId,
      sourceDataSourceId: dataSourceId,
      targetDataSourceId: isSource ? relation.targetDataSourceId : relation.sourceDataSourceId,
      cardinality: relation.cardinality,
      principalDataSourceId: relation.principalDataSourceId,
      direction: relation.cardinality === 'oneToMany' && !isSource ? 'many' : 'one',
      anchor
    });
  };
  const saveTableRelation = () => {
    if (!relationEditor) return;
    const anchorId = relationEditor.sourceDataSourceId;
    const relatedId = relationEditor.targetDataSourceId;
    const sourceId = relationEditor.direction === 'one' ? anchorId : relatedId;
    const targetId = relationEditor.direction === 'one' ? relatedId : anchorId;
    if (!sourceId || !targetId || sourceId === targetId) return;
    if (relationEditor.cardinality !== 'oneToMany' && ![sourceId, targetId].includes(relationEditor.principalDataSourceId ?? '')) return;
    const duplicate = config.tableRelations.some((relation) => relation.id !== relationEditor.relationId && relation.cardinality === relationEditor.cardinality && (
      relationEditor.cardinality !== 'oneToMany'
        ? (relation.sourceDataSourceId === sourceId && relation.targetDataSourceId === targetId) ||
          (relation.sourceDataSourceId === targetId && relation.targetDataSourceId === sourceId)
        : relation.sourceDataSourceId === sourceId && relation.targetDataSourceId === targetId
    ));
    if (duplicate) return;
    const previousRelation = config.tableRelations.find((entry) => entry.id === relationEditor.relationId);
    if (relationEditor.relationId && !previousRelation) return;
    if (!relationTargetTables(config.dataSources, anchorId, previousRelation).some((table) => table.id === relatedId)) return;
    const workingSources = new Map(config.dataSources.map((source) => [source.id, {
      ...source,
      fields: source.fields.filter((field) => !relationEditor.relationId || field.generatedRelationId !== relationEditor.relationId)
    }]));
    const ensurePrimaryKey = (dataSourceId: string) => {
      const current = workingSources.get(dataSourceId);
      if (!current) return undefined;
      const dimensionedFieldIds = new Set(current.fieldGroups.flatMap((group) => group.fieldIds));
      const existing = current.fields.find((field) => field.id === current.primaryKeyFieldId && !dimensionedFieldIds.has(field.id));
      if (existing) return existing;
      const reusable = current.fields.find((field) => !field.generatedRelationId && field.dataType === 'id' && !dimensionedFieldIds.has(field.id));
      if (reusable) {
        workingSources.set(current.id, { ...current, primaryKeyFieldId: reusable.id });
        return reusable;
      }
      const created: DataSourceField = {
        id: createLocalId('field'),
        name: uniqueFieldName(current, fallbackPrimaryKeyName(current)),
        meaning: `Primary key for ${current.name || 'this table'}`,
        details: '',
        status: 'Unavailable', preprocessingNeeded: false,
        preferredLatex: '',
        dataType: 'id',
        valueUnit: '',
        options: []
      };
      workingSources.set(current.id, { ...current, primaryKeyFieldId: created.id, fields: [...current.fields, created] });
      return created;
    };
    const sourcePrimaryKey = ensurePrimaryKey(sourceId);
    if (!sourcePrimaryKey) return;
    if (relationEditor.cardinality !== 'oneToMany' && !ensurePrimaryKey(targetId)) return;
    const source = workingSources.get(sourceId);
    const target = workingSources.get(targetId);
    if (!source || !target) return;
    const relation: TableRelation = {
      id: relationEditor.relationId ?? createLocalId('relation'),
      sourceDataSourceId: sourceId,
      targetDataSourceId: targetId,
      cardinality: relationEditor.cardinality,
      ...(relationEditor.cardinality !== 'oneToMany' ? { principalDataSourceId: relationEditor.principalDataSourceId } : {})
    };
    if (relation.cardinality !== 'oneToOne' && previousRelation && previousRelation.cardinality === relation.cardinality &&
      relationPrincipalId(previousRelation, config.dataSources) === relationPrincipalId(relation, config.dataSources)) {
      relation.principalFieldExpanded = previousRelation.principalFieldExpanded;
      relation.collapsedPrincipalField = previousRelation.collapsedPrincipalField;
    }
    const nextRelations = [...config.tableRelations.filter((entry) => entry.id !== relation.id), relation];
    for (const updated of reconcileRelationFields([...workingSources.values()], nextRelations)) {
      workingSources.set(updated.id, updated);
    }
    const removedFieldKeys = new Set<string>();
    const dataSources = config.dataSources.map((entry) => {
      const updated = workingSources.get(entry.id) ?? entry;
      if (!relationEditor.relationId) return updated;
      const replacement = updated.fields.find((field) => field.generatedRelationId === relation.id);
      const previous = entry.fields.find((field) => field.generatedRelationId === relation.id);
      if (!previous) return updated;
      // Keep the field's identity, position and user-authored metadata when its role changes.
      const fields = entry.fields.flatMap((field) => {
        if (field.id !== previous.id) return [field];
        if (!replacement) {
          removedFieldKeys.add(`${entry.id}\u0000${field.id}`);
          return [];
        }
        return [updateRelationFieldRole(field, replacement)];
      });
      const originalIds = new Set(entry.fields.map((field) => field.id));
      fields.push(...updated.fields.filter((field) => !originalIds.has(field.id) && field.id !== replacement?.id));
      const fieldIds = new Set(fields.map((field) => field.id));
      return {
        ...updated,
        fields,
        fieldGroups: updated.fieldGroups.map((group) => ({
          ...group,
          position: group.position - entry.fields.slice(0, group.position).filter((field) => !fieldIds.has(field.id)).length,
          fieldIds: group.fieldIds.filter((id) => fieldIds.has(id))
        }))
      };
    });
    onConfigChange({
      ...config,
      dataSources,
      tableRelations: relationEditor.relationId
        ? config.tableRelations.map((entry) => entry.id === relation.id ? relation : entry)
        : [...config.tableRelations, relation],
      kpis: config.kpis.map((kpi) => ({
        ...kpi,
        sources: kpi.sources.filter((source) => source.type !== 'dataField' || !removedFieldKeys.has(`${source.dataSourceId}\u0000${source.fieldId}`))
      }))
    });
    setRelationEditor(null);
  };
  const addDataSource = (insertionIndex = config.dataSources.length, groupId?: string, shiftGroupsAtInsertion = true, category: TableSourceCategory = 'Preprocessed Constants') => {
    const source: DataSource = { category, id: createLocalId('source'), name: 'New data source', spatialUnit: '', fields: [], fieldGroups: [] };
    const index = Math.max(0, Math.min(insertionIndex, config.dataSources.length));
    patchDataSources(
      [...config.dataSources.slice(0, index), source, ...config.dataSources.slice(index)],
      config.dataSourceGroups.map((group) => ({
        ...group,
        position: shiftGroupsAtInsertion && group.position >= index && group.id !== groupId ? group.position + 1 : group.position,
        itemIds: group.id === groupId ? [...group.itemIds, source.id] : group.itemIds
      }))
    );
    setExpandedSourceIds((current) => [...new Set([...current, source.id])]);
  };
  const toggleDataSource = (sourceId: string) => {
    if (relationEditor?.sourceDataSourceId === sourceId) setRelationEditor(null);
    setExpandedSourceIds((current) => current.includes(sourceId) ? current.filter((id) => id !== sourceId) : [...current, sourceId]);
  };
  const duplicateDataSource = (sourceIndex: number) => {
    const source = config.dataSources[sourceIndex];
    if (!source) return;
    const copiedFields = source.fields.filter((field) => !field.generatedRelationId);
    const fieldIdMap = new Map(copiedFields.map((field) => [field.id, createLocalId('field')]));
    const duplicateId = createLocalId('source');
    const copyReference = <T extends { dataSourceId: string; fieldId: string },>(ref: T) =>
      ref.dataSourceId === source.id && fieldIdMap.has(ref.fieldId)
        ? { ...ref, dataSourceId: duplicateId, fieldId: fieldIdMap.get(ref.fieldId)! } : ref;
    const duplicate: DataSource = {
      ...source,
      id: duplicateId,
      name: `${source.name || 'Untitled data source'} copy`,
      primaryKeyFieldId: source.primaryKeyFieldId ? fieldIdMap.get(source.primaryKeyFieldId) : undefined,
      fields: copiedFields.map((field) => ({
        ...field,
        id: fieldIdMap.get(field.id)!,
        options: [...field.options],
        sources: field.sources?.map((item) => ({
          ...(item.type === 'dataField' ? copyReference(item) : item),
          id: createLocalId('field-source'),
          ...(item.type === 'dataField' && item.transfer ? { transfer: mapTransferFields(item.transfer, copyReference) } : {})
        })),
        formulas: field.formulas?.map((item) => ({ ...item, terms: item.terms.map((term) => ({ ...term })) }))
      })),
      fieldGroups: source.fieldGroups.map((group) => ({
        ...group,
        id: createLocalId('field-group'),
        dimensions: group.dimensions.map((dimension) => ({
          ...dimension,
          id: createLocalId('dimension'),
          options: [...dimension.options]
        })),
        fieldIds: group.fieldIds.flatMap((fieldId) => fieldIdMap.get(fieldId) ?? [])
      }))
    };
    const containingGroup = config.dataSourceGroups.find((group) => group.itemIds.includes(source.id));
    patchDataSources(
      [
        ...config.dataSources.slice(0, sourceIndex + 1),
        duplicate,
        ...config.dataSources.slice(sourceIndex + 1)
      ],
      config.dataSourceGroups.map((group) => {
        const memberIndex = group.itemIds.indexOf(source.id);
        return {
          ...group,
          position: group.position > sourceIndex ? group.position + 1 : group.position,
          itemIds: memberIndex < 0
            ? group.itemIds
            : [...group.itemIds.slice(0, memberIndex + 1), duplicate.id, ...group.itemIds.slice(memberIndex + 1)]
        };
      })
    );
    if (containingGroup) setExpandedSourceGroupIds((current) => [...new Set([...current, containingGroup.id])]);
    setExpandedSourceIds((current) => [...new Set([...current, duplicate.id])]);
  };
  const updateDataSource = (sourceIndex: number, partial: Partial<DataSource>) =>
    patchDataSources(config.dataSources.map((source, index) => index === sourceIndex ? { ...source, ...partial } : source));
  const moveDataSource = (targetIndex: number, position: DropPosition, groupId?: string, shiftGroupsAtTarget = true, category?: TableSourceCategory) => {
    if (sourceDragIndex === null) return;
    const result = moveLibraryCollection(
      config.dataSources,
      config.dataSourceGroups,
      sourceDragIndex,
      targetIndex,
      position,
      groupId,
      shiftGroupsAtTarget
    );
    patchDataSources(result.items.map((source) => source.id === config.dataSources[sourceDragIndex]?.id ? { ...source, category: category ?? config.dataSourceGroups.find((group) => group.id === groupId)?.category ?? config.dataSources[targetIndex]?.category ?? source.category } : source), result.groups);
  };
  const deleteDataSource = (sourceIndex: number) => {
    const sourceId = config.dataSources[sourceIndex]?.id;
    if (!sourceId) return;
    setExpandedSourceIds((current) => current.filter((id) => id !== sourceId));
    const relationIds = new Set(config.tableRelations
      .filter((relation) => relation.sourceDataSourceId === sourceId || relation.targetDataSourceId === sourceId)
      .map((relation) => relation.id));
    removeRelations(relationIds, new Set([sourceId]));
  };
  const updateField = (sourceIndex: number, fieldIndex: number, partial: Partial<DataSourceField>) => {
    const source = config.dataSources[sourceIndex];
    const current = source.fields[fieldIndex];
    if (!current) return;
    const editablePartial = current.generatedRelationId
      ? {
          ...(partial.status !== undefined ? { status: partial.status } : {}),
          ...(partial.name !== undefined ? { name: partial.name } : {}),
          ...(partial.meaning !== undefined ? { meaning: partial.meaning } : {}),
          ...(partial.details !== undefined ? { details: partial.details } : {}),
          ...(partial.preprocessingNeeded !== undefined ? { preprocessingNeeded: partial.preprocessingNeeded } : {}),
          ...(partial.derived !== undefined ? { derived: partial.derived } : {}),
          ...(partial.potentiallyUnavailable !== undefined ? { potentiallyUnavailable: partial.potentiallyUnavailable } : {}),
          ...(partial.potentiallyUnavailableNote !== undefined ? { potentiallyUnavailableNote: partial.potentiallyUnavailableNote } : {}),
          ...(partial.preferredLatex !== undefined ? { preferredLatex: partial.preferredLatex } : {}),
          ...(partial.sources !== undefined ? { sources: partial.sources } : {}),
          ...(partial.formulas !== undefined ? { formulas: partial.formulas } : {})
        }
      : partial;
    const next = { ...current, ...editablePartial };
    if (partial.dataType) {
      if (partial.dataType === 'collection') {
        next.collectionItemType = current.dataType === 'enum'
          ? 'enum'
          : current.collectionItemType ?? 'number';
      } else {
        next.collectionItemType = undefined;
      }
      if (partial.dataType !== 'enum' && partial.dataType !== 'collection') {
        next.enumId = undefined;
        next.options = [];
      }
    }
    if (partial.collectionItemType && partial.collectionItemType !== 'enum') {
      next.enumId = undefined;
      next.options = [];
    }
    if (next.dataType !== 'number' && !(next.dataType === 'collection' && next.collectionItemType === 'number')) {
      next.valueUnit = '';
    }
    updateDataSource(sourceIndex, {
      fields: source.fields.map((field, index) => index === fieldIndex ? next : field)
    });
  };
  const changeFieldLatexGlobally = async (
    sourceIndex: number,
    fieldIndex: number,
    nextLatex: string,
    reportProgress: (completed: number, total: number) => void
  ) => {
    const source = config.dataSources[sourceIndex];
    const field = source?.fields[fieldIndex];
    if (!source || !field || !nextLatex.trim()) return 0;
    const total = config.kpis.length;
    let changedInstances = 0;
    const kpis: KpiMetric[] = [];
    reportProgress(0, total);
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    for (let index = 0; index < total; index += 1) {
      const kpi = config.kpis[index];
      const matchingSources = kpi.sources.filter((item) => item.type === 'dataField' && item.dataSourceId === source.id && item.fieldId === field.id);
      let updatedKpi = kpi;
      matchingSources.forEach((item) => {
        const formulaUpdates = replaceKpiSourceLatex(updatedKpi, item, item.latex, (item.type === 'dataField' || item.type === 'kpi') && item.scenarioSlot !== undefined && kpi.scenarioType === 'Inter-Scenario' ? scenarioLatex(nextLatex, kpi.scenarioNames[item.scenarioSlot]) : nextLatex);
        updatedKpi = { ...updatedKpi, ...formulaUpdates };
      });
      if (matchingSources.length) {
        const matchingIds = new Set(matchingSources.map((item) => item.id));
        updatedKpi = {
          ...updatedKpi,
          sources: updatedKpi.sources.map((item) => matchingIds.has(item.id) ? { ...item, ...((item.type === 'dataField' || item.type === 'kpi') && item.scenarioSlot !== undefined && kpi.scenarioType === 'Inter-Scenario' ? { scenarioBaseLatex: nextLatex, latex: scenarioLatex(nextLatex, kpi.scenarioNames[item.scenarioSlot]) } : { latex: nextLatex, scenarioBaseLatex: undefined }) } : item)
        };
        changedInstances += matchingSources.length;
      }
      kpis.push(updatedKpi);
      const completed = index + 1;
      if (completed === total || completed % 20 === 0) {
        reportProgress(completed, total);
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      }
    }
    const dataSources = config.dataSources.map((entry, entryIndex) => ({
      ...entry,
      fields: entry.fields.map((entryField, entryFieldIndex) => {
        const matchingSources = (entryField.sources ?? []).filter((item) => item.type === 'dataField' && item.dataSourceId === source.id && item.fieldId === field.id);
        let context = fieldFormulaContext(entry, entryField);
        matchingSources.forEach((item) => { context = { ...context, ...replaceKpiSourceLatex(context, item, item.latex, nextLatex) }; });
        changedInstances += matchingSources.length;
        const matchingIds = new Set(matchingSources.map((item) => item.id));
        return {
          ...entryField,
          ...(entryIndex === sourceIndex && entryFieldIndex === fieldIndex ? { preferredLatex: nextLatex } : {}),
          ...(matchingSources.length ? {
            sources: entryField.sources?.map((item) => matchingIds.has(item.id) ? { ...item, latex: nextLatex } : item),
            formulas: context.description.formulas.flatMap((group) => group.items)
          } : {})
        };
      })
    }));
    onConfigChange({ ...config, dataSources, kpis });
    return changedInstances;
  };
  const setPrimaryKey = (sourceIndex: number, fieldIndex: number) => {
    const source = config.dataSources[sourceIndex];
    const field = source.fields[fieldIndex];
    const isDimensioned = source.fieldGroups.some((group) => group.fieldIds.includes(field?.id ?? ''));
    if (!field || field.generatedRelationId || isDimensioned) return;
    const nextPrimaryKeyFieldId = source.primaryKeyFieldId === field.id ? undefined : field.id;
    updateDataSource(sourceIndex, {
      primaryKeyFieldId: nextPrimaryKeyFieldId,
      fields: source.fields.map((entry) => entry.id === nextPrimaryKeyFieldId
        ? { ...entry, dataType: 'id', collectionItemType: undefined, valueUnit: '', options: [], enumId: undefined }
        : entry)
    });
  };
  const addField = (sourceIndex: number, insertionIndex?: number, groupId?: string, shiftGroupsAtPosition = false, beforeGroupId?: string) => {
    const source = config.dataSources[sourceIndex];
    const index = Math.max(0, Math.min(insertionIndex ?? source.fields.length, source.fields.length));
    const field: DataSourceField = {
      id: createLocalId('field'),
      name: 'New field',
      meaning: '',
      details: '',
      status: 'Unavailable', preprocessingNeeded: false,
      preferredLatex: '',
      dataType: 'number',
      valueUnit: '',
      options: []
    };
    updateDataSource(sourceIndex, {
      fields: [...source.fields.slice(0, index), field, ...source.fields.slice(index)],
      fieldGroups: source.fieldGroups.map((group, groupIndex) => ({
        ...group,
        position: group.position > index || (shiftGroupsAtPosition && group.position === index && group.id !== groupId && (!beforeGroupId || groupIndex >= source.fieldGroups.findIndex((entry) => entry.id === beforeGroupId)))
          ? group.position + 1
          : group.position,
        fieldIds: group.id === groupId ? [...group.fieldIds, field.id] : group.fieldIds
      }))
    });
  };
  const addFieldGroup = (sourceIndex: number, position: number, beforeGroupId?: string) => {
    const source = config.dataSources[sourceIndex];
    const groupId = createLocalId('field-group');
    const groups = [...source.fieldGroups];
    const beforeIndex = beforeGroupId ? groups.findIndex((group) => group.id === beforeGroupId) : -1;
    groups.splice(beforeIndex < 0 ? groups.length : beforeIndex, 0, {
        id: groupId,
        dimensions: [],
        fieldIds: [],
        position: Math.max(0, Math.min(position, source.fields.length))
    });
    updateDataSource(sourceIndex, { fieldGroups: groups });
    setCollapsedFieldGroupIds((current) => current.filter((id) => id !== groupId));
  };
  const updateFieldGroup = (sourceIndex: number, groupId: string, partial: Partial<DataSourceFieldGroup>) => {
    const source = config.dataSources[sourceIndex];
    updateDataSource(sourceIndex, {
      fieldGroups: source.fieldGroups.map((group) => group.id === groupId ? { ...group, ...partial } : group)
    });
  };
  const addFieldGroupDimension = (sourceIndex: number, groupId: string) => {
    const source = config.dataSources[sourceIndex];
    const group = source.fieldGroups.find((entry) => entry.id === groupId);
    if (!group) return;
    const existingNames = new Set(group.dimensions.map((dimension) => dimension.name.trim().toLocaleLowerCase()));
    let name = 'New dimension';
    let suffix = 2;
    while (existingNames.has(name.toLocaleLowerCase())) {
      name = `New dimension ${suffix}`;
      suffix += 1;
    }
    updateFieldGroup(sourceIndex, groupId, {
      dimensions: [...group.dimensions, { id: createLocalId('dimension'), name, options: [] }]
    });
  };
  const addFieldGroupEnumDimension = (sourceIndex: number, groupId: string, enumId: string) => {
    const source = config.dataSources[sourceIndex];
    const group = source.fieldGroups.find((entry) => entry.id === groupId);
    const definition = config.valueEnums.find((entry) => entry.id === enumId);
    if (!group || !definition || group.dimensions.some((dimension) => dimension.enumId === enumId)) return;
    updateFieldGroup(sourceIndex, groupId, {
      dimensions: [...group.dimensions, {
        id: createLocalId('dimension'),
        name: definition.name,
        options: [...definition.options],
        enumId: definition.id
      }]
    });
    setFieldGroupDomainPickerId(undefined);
  };
  const updateFieldGroupDimension = (sourceIndex: number, groupId: string, dimensionId: string, partial: Partial<DataSourceFieldDimension>) => {
    const source = config.dataSources[sourceIndex];
    const group = source.fieldGroups.find((entry) => entry.id === groupId);
    if (!group) return;
    updateFieldGroup(sourceIndex, groupId, {
      dimensions: group.dimensions.map((dimension) => dimension.id === dimensionId ? { ...dimension, ...partial } : dimension)
    });
  };
  const removeFieldGroupDimension = (sourceIndex: number, groupId: string, dimensionId: string) => {
    const source = config.dataSources[sourceIndex];
    const group = source.fieldGroups.find((entry) => entry.id === groupId);
    if (!group) return;
    updateFieldGroup(sourceIndex, groupId, { dimensions: group.dimensions.filter((dimension) => dimension.id !== dimensionId) });
  };
  const assignFieldToGroup = (sourceIndex: number, fieldId: string, groupId?: string) => {
    const source = config.dataSources[sourceIndex];
    if (groupId && source.primaryKeyFieldId === fieldId) return;
    updateDataSource(sourceIndex, {
      fieldGroups: source.fieldGroups.map((group) => ({
        ...group,
        fieldIds: group.id === groupId
          ? group.fieldIds.includes(fieldId) ? group.fieldIds : [...group.fieldIds, fieldId]
          : group.fieldIds.filter((id) => id !== fieldId)
      }))
    });
  };
  const deleteFieldGroup = (sourceIndex: number, groupId: string) => {
    const source = config.dataSources[sourceIndex];
    setCollapsedFieldGroupIds((current) => current.filter((id) => id !== groupId));
    setFieldGroupDomainPickerId((current) => current === groupId ? undefined : current);
    updateDataSource(sourceIndex, { fieldGroups: source.fieldGroups.filter((group) => group.id !== groupId) });
  };
  const moveDimensionGroup = (sourceIndex: number, position: number, beforeGroupId?: string) => {
    if (dimensionGroupDrag?.sourceIndex !== sourceIndex) return;
    const source = config.dataSources[sourceIndex];
    const moved = source.fieldGroups.find((group) => group.id === dimensionGroupDrag.groupId);
    if (!moved || beforeGroupId === moved.id) return;
    const groups = source.fieldGroups.filter((group) => group.id !== moved.id);
    const beforeIndex = beforeGroupId ? groups.findIndex((group) => group.id === beforeGroupId) : -1;
    groups.splice(beforeIndex < 0 ? groups.length : beforeIndex, 0, { ...moved, position });
    updateDataSource(sourceIndex, { fieldGroups: groups });
  };
  const moveField = (sourceIndex: number, targetIndex: number, position: DropPosition, groupId?: string, shiftGroupsAtTarget = true, beforeGroupId?: string) => {
    if (!fieldDrag || fieldDrag.sourceIndex !== sourceIndex) return;
    const source = config.dataSources[sourceIndex];
    const fields = [...source.fields];
    const sourceFieldIndex = fieldDrag.fieldIndex;
    const fieldToMove = fields[sourceFieldIndex];
    if (!fieldToMove || (groupId && source.primaryKeyFieldId === fieldToMove.id)) return;
    const targetBoundary = targetIndex + (position === 'after' ? 1 : 0);
    const [moved] = fields.splice(sourceFieldIndex, 1);
    let insertionIndex = targetBoundary;
    if (sourceFieldIndex < insertionIndex) insertionIndex -= 1;
    fields.splice(Math.max(0, Math.min(insertionIndex, fields.length)), 0, moved);
    updateDataSource(sourceIndex, {
      fields,
      fieldGroups: source.fieldGroups.map((group, groupIndex) => {
        const positionAfterRemoval = group.position > sourceFieldIndex ? group.position - 1 : group.position;
        const shiftsAtBoundary = shiftGroupsAtTarget && (!beforeGroupId || groupIndex >= source.fieldGroups.findIndex((entry) => entry.id === beforeGroupId));
        const nextPosition = group.id !== groupId && (group.position > targetBoundary || (shiftsAtBoundary && group.position === targetBoundary))
          ? positionAfterRemoval + 1
          : positionAfterRemoval;
        return {
          ...group,
          position: nextPosition,
          fieldIds: group.id === groupId
            ? group.fieldIds.includes(moved.id) ? group.fieldIds : [...group.fieldIds, moved.id]
            : group.fieldIds.filter((id) => id !== moved.id)
        };
      })
    });
  };
  const moveFieldToTable = (sourceDataSourceId: string, fieldId: string, targetDataSourceId: string) => {
    const result = moveTableField(config, sourceDataSourceId, fieldId, targetDataSourceId);
    if (!result.moved) return;
    onConfigChange(result.config);
    setFieldMoveMenu(undefined);
  };
  const deleteField = (sourceIndex: number, fieldIndex: number) => {
    const source = config.dataSources[sourceIndex];
    const field = source.fields[fieldIndex];
    const fieldId = field?.id;
    if (field?.generatedRelationId) {
      deleteTableRelation(field.generatedRelationId);
      return;
    }
    onConfigChange({
      ...config,
      dataSources: config.dataSources.map((entry, index) =>
        index === sourceIndex ? {
          ...entry,
          primaryKeyFieldId: entry.primaryKeyFieldId === fieldId ? undefined : entry.primaryKeyFieldId,
          fields: entry.fields.filter((_, index) => index !== fieldIndex),
          fieldGroups: entry.fieldGroups.map((group) => ({
            ...group,
            position: group.position > fieldIndex ? group.position - 1 : group.position,
            fieldIds: group.fieldIds.filter((id) => id !== fieldId)
          }))
        } : entry
      ),
      kpis: config.kpis.map((kpi) => ({
        ...kpi,
        sources: kpi.sources.filter((item) =>
          item.type !== 'dataField' || item.dataSourceId !== source.id || item.fieldId !== fieldId
        )
      }))
    });
  };
  const clearLibraryDrag = () => {
    setSourceCategoryDragOver(undefined);
    setLibraryItemDrag(null);
    setLibraryGroupDrag(null);
    setLibraryItemDragOver(null);
    setLibraryGroupDragOver(null);
    setLibraryInsertDragOver(null);
  };
  const renderLibraryInsertActions = (
    kind: LibraryKind,
    position: number,
    key: string,
    groupId?: string,
    shiftGroupsAtPosition = true,
    beforeGroupId?: string,
    category: TableSourceCategory = config.dataSourceGroups.find((group) => group.id === (groupId ?? beforeGroupId))?.category ?? config.dataSources[position]?.category ?? 'Preprocessed Constants'
  ) => (
    <div
      className={`field-insert-actions library-insert-actions ${libraryInsertDragOver?.kind === kind && libraryInsertDragOver.key === key ? 'is-drag-over' : ''}`}
      key={key}
      onDragOver={(event) => {
        if (libraryItemDrag?.kind !== kind && (libraryGroupDrag?.kind !== kind || groupId)) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = 'move';
        setLibraryItemDragOver(null);
        setLibraryGroupDragOver(null);
        setLibraryInsertDragOver({ kind, key });
      }}
      onDrop={(event) => {
        if (libraryItemDrag?.kind !== kind && (libraryGroupDrag?.kind !== kind || groupId)) return;
        event.preventDefault();
        event.stopPropagation();
        if (libraryGroupDrag?.kind === kind) {
          if (beforeGroupId) {
            moveLibraryGroup(kind, { type: 'group', groupId: beforeGroupId, position: 'before' }, category);
          } else {
            const targetItem = kind === 'source'
              ? config.dataSources[position]
              : kind === 'lookup'
                ? config.lookups[position]
              : kind === 'variable'
                ? config.variables[position]
                : config.valueEnums[position];
            moveLibraryGroup(kind, targetItem
              ? { type: 'item', itemId: targetItem.id, position: 'before' }
              : { type: 'end' }, category);
          }
        } else {
          moveLibraryItem(kind, position, 'before', groupId, shiftGroupsAtPosition, category);
        }
        clearLibraryDrag();
      }}
    >
      <button
        className="list-insert-divider"
        type="button"
        onClick={() => kind === 'source'
          ? addDataSource(position, groupId, shiftGroupsAtPosition, category)
          : kind === 'lookup'
            ? addLookup(position, groupId, shiftGroupsAtPosition)
          : kind === 'variable'
            ? addVariable(position, groupId, shiftGroupsAtPosition)
            : addValueEnum(position, groupId, shiftGroupsAtPosition)}
      ><Plus size={11} aria-hidden="true" />Add {kind === 'source' ? 'source' : kind === 'variable' ? 'constant' : kind} here</button>
      <button
        className="list-insert-divider field-group-insert-divider"
        type="button"
        onClick={() => addLibraryGroup(kind, position, beforeGroupId, category)}
      ><Plus size={11} aria-hidden="true" />Add group</button>
    </div>
  );
  const renderLookupItem = (lookup: LookupDefinition, lookupIndex: number, groupId?: string) => (
    <div
      className={`library-item-shell ${libraryItemDragOver?.kind === 'lookup' && libraryItemDragOver.itemIndex === lookupIndex ? `is-drag-over-${libraryItemDragOver.position}` : ''} ${focusedEditRequest?.kind === 'lookup' && focusedEditRequest.lookupId === lookup.id ? 'is-library-edit-target' : ''}`}
      data-library-target={`lookup:${lookup.id}`}
      key={lookup.id}
      onDragOver={(event) => {
        if (libraryItemDrag?.kind !== 'lookup' && libraryGroupDrag?.kind !== 'lookup') return;
        if (libraryGroupDrag?.kind === 'lookup' && groupId) return;
        event.preventDefault();
        event.stopPropagation();
        setLibraryInsertDragOver(null);
        const rect = event.currentTarget.getBoundingClientRect();
        setLibraryItemDragOver({
          kind: 'lookup',
          itemIndex: lookupIndex,
          position: event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
        });
        setLibraryGroupDragOver({ kind: 'lookup', groupId });
      }}
      onDrop={(event) => {
        if (libraryItemDrag?.kind !== 'lookup' && libraryGroupDrag?.kind !== 'lookup') return;
        if (libraryGroupDrag?.kind === 'lookup' && groupId) return;
        event.preventDefault();
        event.stopPropagation();
        const position = libraryItemDragOver?.position ?? 'before';
        if (libraryGroupDrag?.kind === 'lookup') moveLibraryGroup('lookup', { type: 'item', itemId: lookup.id, position });
        else moveLibraryItem('lookup', lookupIndex, position, groupId);
        clearLibraryDrag();
      }}
    >
      <button
        className="mini-icon-button drag-handle library-item-drag"
        type="button"
        draggable
        title="Drag to reorder or move into a group"
        aria-label={`Drag ${lookup.outputName || 'lookup'} to reorder or move into a group`}
        onDragStart={(event) => {
          setLibraryItemDrag({ kind: 'lookup', itemIndex: lookupIndex });
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', lookup.id);
        }}
        onDragEnd={clearLibraryDrag}
      ><GripVertical size={13} aria-hidden="true" /></button>
      <details className="lookup-definition" open={expandedLookupIds.includes(lookup.id)} onToggle={(event) => {
        const isOpen = event.currentTarget.open;
        setExpandedLookupIds((current) => isOpen ? [...new Set([...current, lookup.id])] : current.filter((id) => id !== lookup.id));
      }}>
        <summary>
          <BookOpen size={13} aria-hidden="true" />
          <label className="lookup-summary-title" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
            <span>Lookup Name</span>
            <span className="lookup-summary-title-main">
              <input
                value={lookup.outputName}
                size={Math.min(36, Math.max(12, lookup.outputName.length || 'Untitled lookup'.length))}
                placeholder="Untitled lookup"
                aria-label="Lookup Name"
                onChange={(event) => updateLookup(lookupIndex, { outputName: event.target.value })}
              />
            </span>
          </label>
          <span className="lookup-summary-trailing">
            <small>{lookup.inputs.length} {lookup.inputs.length === 1 ? 'input' : 'inputs'}</small>
            <code>{lookupDefaultLatex(lookup)}</code>
            <span className="lookup-header-actions" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
              <button className="mini-icon-button" type="button" title="Copy lookup" aria-label={`Copy ${lookup.outputName.trim() || 'untitled lookup'}`} onClick={(event) => {
                event.preventDefault();
                duplicateLookup(lookupIndex);
              }}><Copy size={12} /></button>
              <button className="mini-icon-button danger" type="button" title="Delete lookup" aria-label={`Delete ${lookup.outputName.trim() || 'untitled lookup'}`} onClick={(event) => {
                event.preventDefault();
                deleteLookup(lookupIndex);
              }}><Trash2 size={12} /></button>
            </span>
            <ChevronDown size={12} aria-hidden="true" />
          </span>
        </summary>
        <div className="lookup-definition-body">
          <section className="lookup-output-section" aria-label="Lookup output">
            <div className="lookup-section-heading">
              <span><strong>Lookup output</strong><small>The value returned by this lookup</small></span>
            </div>
            <div className="lookup-output-fields">
              <label className="field"><span>Output type</span><select value={lookup.outputValueType} onChange={(event) => updateLookup(lookupIndex, { outputValueType: event.target.value as LookupValueType })}><option value="number">Number</option><option value="enum">Domain</option></select></label>
              <label className="field"><span>Output explanation</span><input value={lookup.outputExplanation} placeholder="What the lookup returns" onChange={(event) => updateLookup(lookupIndex, { outputExplanation: event.target.value })} /></label>
            </div>
            {lookup.outputValueType === 'enum' ? renderLookupEnumOptions(
              lookup.outputOptions,
              `${lookup.outputName || 'Lookup'} output`,
              (outputOptions) => updateLookup(lookupIndex, { outputOptions }),
              lookup.outputEnumId,
              (enumId) => {
                const definition = config.valueEnums.find((entry) => entry.id === enumId);
                updateLookup(lookupIndex, { outputEnumId: enumId, ...(definition ? { outputOptions: [...definition.options] } : {}) });
              }
            ) : null}
          </section>
          <section className="lookup-inputs-section" aria-label="Lookup inputs">
            <div className="lookup-section-heading lookup-inputs-section-heading">
              <span><strong>Inputs</strong><small>Values used to find the output</small></span>
              <small className="lookup-section-count">{lookup.inputs.length}</small>
            </div>
            <div className="lookup-input-heading"><span>Input representation</span><span>Type</span><span>Explanation</span><span>Actions</span></div>
            {lookup.inputs.length === 0 ? <span className="empty-option">No input variables.</span> : null}
            {lookup.inputs.flatMap((input, inputIndex) => [
              <button className="list-insert-divider lookup-input-insert" type="button" key={`insert-lookup-input-${input.id}`} onClick={() => addLookupInput(lookupIndex, inputIndex)}><Plus size={10} aria-hidden="true" />Add input here</button>,
              <div className="lookup-input-card" key={input.id}>
                <div className="lookup-input-card-heading">Input {inputIndex + 1}</div>
                <div className="lookup-input-row">
                  <input value={input.representation} aria-label={`Input ${inputIndex + 1} representation`} placeholder="Short text" onChange={(event) => updateLookupInput(lookupIndex, inputIndex, { representation: event.target.value })} />
                  <select value={input.valueType} aria-label={`Input ${inputIndex + 1} value type`} onChange={(event) => updateLookupInput(lookupIndex, inputIndex, { valueType: event.target.value as LookupValueType })}><option value="number">Number</option><option value="enum">Domain</option></select>
                  <input value={input.explanation} aria-label={`Input ${inputIndex + 1} explanation`} placeholder="What this input represents" onChange={(event) => updateLookupInput(lookupIndex, inputIndex, { explanation: event.target.value })} />
                  <div className="lookup-definition-actions">
                    <button className="mini-icon-button" type="button" title="Copy input" aria-label={`Copy input ${inputIndex + 1}`} onClick={() => duplicateLookupInput(lookupIndex, inputIndex)}><Copy size={11} /></button>
                    <button className="mini-icon-button danger" type="button" title="Delete input" aria-label={`Delete input ${inputIndex + 1}`} onClick={() => deleteLookupInput(lookupIndex, inputIndex)}><Trash2 size={11} /></button>
                  </div>
                </div>
                {input.valueType === 'enum' ? renderLookupEnumOptions(
                  input.options,
                  input.representation || `Input ${inputIndex + 1}`,
                  (options) => updateLookupInput(lookupIndex, inputIndex, { options }),
                  input.enumId,
                  (enumId) => {
                    const definition = config.valueEnums.find((entry) => entry.id === enumId);
                    updateLookupInput(lookupIndex, inputIndex, { enumId, ...(definition ? { options: [...definition.options] } : {}) });
                  }
                ) : null}
              </div>
            ])}
            <button className="secondary-action tiny lookup-add-input" type="button" onClick={() => addLookupInput(lookupIndex)}><Plus size={11} /> Add input</button>
          </section>
          <div className="field lookup-details-field">
            <div className="lookup-details-heading">
              <span>Lookup details</span>
              <label className="lookup-details-mode">
                <span className={!lookupDetailsSourceIds.includes(lookup.id) ? 'is-active' : ''}>Styled</span>
                <input
                  type="checkbox"
                  role="switch"
                  aria-label={`Show raw Markdown for ${lookup.outputName.trim() || 'untitled lookup'}`}
                  checked={lookupDetailsSourceIds.includes(lookup.id)}
                  onChange={(event) => setLookupDetailsSourceIds((current) => event.target.checked
                    ? [...new Set([...current, lookup.id])]
                    : current.filter((id) => id !== lookup.id))}
                />
                <span className={lookupDetailsSourceIds.includes(lookup.id) ? 'is-active' : ''}>Raw</span>
              </label>
            </div>
            {lookupDetailsSourceIds.includes(lookup.id) ? (
              <AutoGrowTextarea
                className="markdown-source-textarea"
                value={lookup.text}
                rows={3}
                aria-label={`Raw Markdown for ${lookup.outputName.trim() || 'untitled lookup'}`}
                placeholder="# Lookup details\n\nUse Markdown headings, lists, links, tables, and code."
                onValueChange={(text) => updateLookup(lookupIndex, { text })}
              />
            ) : (
              <MarkdownContent
                value={lookup.text}
                placeholder="Click to add lookup details"
                onValueChange={(text) => updateLookup(lookupIndex, { text })}
              />
            )}
          </div>
        </div>
      </details>
    </div>
  );
  const renderVariableItem = (variable: VariableDefinition, variableIndex: number, groupId?: string) => (
    <div
      className={`variable-row ${libraryItemDragOver?.kind === 'variable' && libraryItemDragOver.itemIndex === variableIndex ? `is-drag-over-${libraryItemDragOver.position}` : ''} ${focusedEditRequest?.kind === 'variable' && focusedEditRequest.variableId === variable.id ? 'is-library-edit-target' : ''}`}
      data-library-target={`variable:${variable.id}`}
      key={variable.id}
      onDragOver={(event) => {
        if (libraryItemDrag?.kind !== 'variable' && libraryGroupDrag?.kind !== 'variable') return;
        if (libraryGroupDrag?.kind === 'variable' && groupId) return;
        event.preventDefault();
        event.stopPropagation();
        setLibraryInsertDragOver(null);
        const rect = event.currentTarget.getBoundingClientRect();
        setLibraryItemDragOver({
          kind: 'variable',
          itemIndex: variableIndex,
          position: event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
        });
        setLibraryGroupDragOver({ kind: 'variable', groupId });
      }}
      onDrop={(event) => {
        if (libraryItemDrag?.kind !== 'variable' && libraryGroupDrag?.kind !== 'variable') return;
        if (libraryGroupDrag?.kind === 'variable' && groupId) return;
        event.preventDefault();
        event.stopPropagation();
        const position = libraryItemDragOver?.position ?? 'before';
        if (libraryGroupDrag?.kind === 'variable') moveLibraryGroup('variable', { type: 'item', itemId: variable.id, position });
        else moveLibraryItem('variable', variableIndex, position, groupId);
        clearLibraryDrag();
      }}
    >
      <button
        className="mini-icon-button drag-handle library-item-drag"
        type="button"
        draggable
        title="Drag to reorder or move into a group"
        aria-label={`Drag ${variable.name || 'constant'} to reorder or move into a group`}
        onDragStart={(event) => {
          setLibraryItemDrag({ kind: 'variable', itemIndex: variableIndex });
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', variable.id);
        }}
        onDragEnd={clearLibraryDrag}
      ><GripVertical size={13} aria-hidden="true" /></button>
      <input value={variable.name} aria-label="Constant name" placeholder="Constant name" onChange={(event) => updateVariable(variableIndex, { name: event.target.value })} />
      <input value={variable.explanation} aria-label="Constant explanation" placeholder="What this constant represents" onChange={(event) => updateVariable(variableIndex, { explanation: event.target.value })} />
      <input value={variable.defaultValue} aria-label="Constant default value" placeholder="Default Value" onChange={(event) => updateVariable(variableIndex, { defaultValue: event.target.value })} />
      <input value={variable.unit} aria-label="Constant unit" placeholder="Unit" onChange={(event) => updateVariable(variableIndex, { unit: event.target.value })} />
      <div className="lookup-definition-actions">
        <button className="mini-icon-button" type="button" title="Copy constant" onClick={() => duplicateVariable(variableIndex)}><Copy size={11} /></button>
        <button className="mini-icon-button danger" type="button" title="Delete constant" onClick={() => deleteVariable(variableIndex)}><Trash2 size={11} /></button>
      </div>
    </div>
  );
  const renderLibraryGroupHeading = (
    kind: LibraryKind,
    group: DataLibraryGroup,
    expanded: boolean,
    itemLabel: string,
    onToggle: () => void
  ) => (
    <div className="library-group-heading">
      <button
        className="library-group-toggle"
        type="button"
        aria-label={`${expanded ? 'Collapse' : 'Expand'} ${group.name.trim() || `untitled ${itemLabel} group`}`}
        aria-expanded={expanded}
        onClick={onToggle}
      />
      <button
        className="mini-icon-button drag-handle library-group-drag"
        type="button"
        draggable
        title={`Drag ${itemLabel} group`}
        aria-label={`Drag ${group.name.trim() || `untitled ${itemLabel}`} group`}
        onDragStart={(event) => {
          setLibraryItemDrag(null);
          setLibraryGroupDrag({ kind, groupId: group.id });
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', `group:${group.id}`);
        }}
        onDragEnd={clearLibraryDrag}
      ><GripVertical size={13} aria-hidden="true" /></button>
      <ChevronDown className={`lookup-library-chevron ${expanded ? 'is-expanded' : ''}`} size={12} aria-hidden="true" />
      <div className="library-name-description">
        <input
          className="library-group-name-input"
          value={group.name}
          size={Math.min(28, Math.max(10, group.name.length || 'Untitled group'.length))}
          aria-label={`${itemLabel} group name`}
          placeholder="Untitled group"
          onChange={(event) => updateLibraryGroup(kind, group.id, { name: event.target.value })}
        />
        {kind === 'source' ? <textarea className="library-description-input" rows={1} aria-label="Table group description" placeholder="Add description (optional)" value={group.description ?? ''} onChange={(event) => updateLibraryGroup(kind, group.id, { description: event.target.value })} /> : null}
      </div>
      <small>{group.itemIds.length} {group.itemIds.length === 1 ? itemLabel : `${itemLabel}s`}</small>
      <button className="mini-icon-button danger library-group-delete" type="button" title={`Delete ${itemLabel} group`} aria-label={`Delete ${group.name.trim() || `untitled ${itemLabel}`} group`} onClick={() => deleteLibraryGroup(kind, group.id)}><Trash2 size={12} /></button>
    </div>
  );
  const renderLookupGroup = (group: DataLibraryGroup) => {
    const groupItems = config.lookups
      .map((lookup, lookupIndex) => ({ lookup, lookupIndex }))
      .filter(({ lookup }) => group.itemIds.includes(lookup.id));
    const expanded = expandedLookupGroupIds.includes(group.id);
    const groupDragPosition = libraryGroupDragOver?.kind === 'lookup' && libraryGroupDragOver.groupId === group.id
      ? libraryGroupDragOver.position
      : undefined;
    const groupIsDragTarget = libraryGroupDragOver?.kind === 'lookup' && libraryGroupDragOver.groupId === group.id;
    const lookupGroupDropPosition = (element: HTMLDivElement, clientY: number): DropPosition | undefined => {
      const rect = element.getBoundingClientRect();
      const edgeSize = Math.min(28, Math.max(10, rect.height * 0.2));
      if (clientY < rect.top + edgeSize) return 'before';
      if (clientY > rect.bottom - edgeSize) return 'after';
      return undefined;
    };
    return (
      <div
        className={`library-group ${groupIsDragTarget ? groupDragPosition ? `is-drag-over-${groupDragPosition}` : 'is-drag-over' : ''}`}
        key={group.id}
        onDragOver={(event) => {
          if (libraryItemDrag?.kind !== 'lookup' && libraryGroupDrag?.kind !== 'lookup') return;
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = 'move';
          const rect = event.currentTarget.getBoundingClientRect();
          const position = libraryGroupDrag?.kind === 'lookup'
            ? event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
            : lookupGroupDropPosition(event.currentTarget, event.clientY);
          setLibraryItemDragOver(null);
          setLibraryInsertDragOver(null);
          setLibraryGroupDragOver({ kind: 'lookup', groupId: group.id, position });
          if (libraryItemDrag && !position) setExpandedLookupGroupIds((current) => [...new Set([...current, group.id])]);
        }}
        onDrop={(event) => {
          if (libraryItemDrag?.kind !== 'lookup' && libraryGroupDrag?.kind !== 'lookup') return;
          event.preventDefault();
          event.stopPropagation();
          const rect = event.currentTarget.getBoundingClientRect();
          const position = libraryGroupDrag?.kind === 'lookup'
            ? event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
            : lookupGroupDropPosition(event.currentTarget, event.clientY);
          if (libraryGroupDrag?.kind === 'lookup') {
            moveLibraryGroup('lookup', { type: 'group', groupId: group.id, position: position ?? 'before' });
          } else if (position === 'before') {
            moveLibraryItem('lookup', group.position, 'before', undefined, true);
          } else if (position === 'after') {
            moveLibraryItem('lookup', group.position, 'before', undefined, false);
          } else {
            const dragged = config.lookups[libraryItemDrag!.itemIndex];
            if (dragged) assignLibraryItemToGroup('lookup', dragged.id, group.id);
          }
          clearLibraryDrag();
        }}
      >
        {renderLibraryGroupHeading('lookup', group, expanded, 'lookup', () => setExpandedLookupGroupIds((current) => expanded ? current.filter((id) => id !== group.id) : [...current, group.id]))}
        {expanded ? <div className="library-group-body">
          {groupItems.length === 0 ? <span className="library-group-drop-hint"><GripVertical size={12} aria-hidden="true" /> Drag lookups here</span> : null}
          {groupItems.flatMap(({ lookup, lookupIndex }) => [
            renderLibraryInsertActions('lookup', lookupIndex, `insert-group-lookup-${lookup.id}`, group.id),
            renderLookupItem(lookup, lookupIndex, group.id)
          ])}
          <div className="library-final-actions">
            <button className="secondary-action tiny library-group-add-item" type="button" onClick={() => addLookup(config.lookups.length, group.id)}><Plus size={11} /> Add lookup</button>
            <button className="secondary-action tiny" type="button" onClick={() => addLibraryGroup('lookup', group.position)}><Plus size={11} /> Add group</button>
          </div>
        </div> : null}
      </div>
    );
  };
  const renderVariableGroup = (group: DataLibraryGroup) => {
    const groupItems = config.variables
      .map((variable, variableIndex) => ({ variable, variableIndex }))
      .filter(({ variable }) => group.itemIds.includes(variable.id));
    const expanded = expandedVariableGroupIds.includes(group.id);
    const groupDragPosition = libraryGroupDragOver?.kind === 'variable' && libraryGroupDragOver.groupId === group.id
      ? libraryGroupDragOver.position
      : undefined;
    return (
      <div
        className={`library-group is-variable ${libraryGroupDragOver?.kind === 'variable' && libraryGroupDragOver.groupId === group.id ? groupDragPosition ? `is-drag-over-${groupDragPosition}` : 'is-drag-over' : ''}`}
        key={group.id}
        onDragOver={(event) => {
          if (libraryItemDrag?.kind !== 'variable' && libraryGroupDrag?.kind !== 'variable') return;
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = 'move';
          const rect = event.currentTarget.getBoundingClientRect();
          const edgeSize = Math.min(28, Math.max(10, rect.height * 0.2));
          const itemPosition = event.clientY < rect.top + edgeSize
            ? 'before'
            : event.clientY > rect.bottom - edgeSize ? 'after' : undefined;
          const position = libraryGroupDrag?.kind === 'variable'
            ? event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
            : itemPosition;
          setLibraryItemDragOver(null);
          setLibraryInsertDragOver(null);
          setLibraryGroupDragOver({ kind: 'variable', groupId: group.id, position });
          if (libraryItemDrag && !position) setExpandedVariableGroupIds((current) => [...new Set([...current, group.id])]);
        }}
        onDrop={(event) => {
          if (libraryItemDrag?.kind !== 'variable' && libraryGroupDrag?.kind !== 'variable') return;
          event.preventDefault();
          event.stopPropagation();
          const rect = event.currentTarget.getBoundingClientRect();
          const edgeSize = Math.min(28, Math.max(10, rect.height * 0.2));
          const itemPosition = event.clientY < rect.top + edgeSize
            ? 'before'
            : event.clientY > rect.bottom - edgeSize ? 'after' : undefined;
          const position = libraryGroupDrag?.kind === 'variable'
            ? event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
            : itemPosition;
          if (libraryGroupDrag?.kind === 'variable') {
            moveLibraryGroup('variable', { type: 'group', groupId: group.id, position: position ?? 'before' });
          } else if (position === 'before') {
            moveLibraryItem('variable', group.position, 'before', undefined, true);
          } else if (position === 'after') {
            moveLibraryItem('variable', group.position, 'before', undefined, false);
          } else {
            const dragged = config.variables[libraryItemDrag!.itemIndex];
            if (dragged) assignLibraryItemToGroup('variable', dragged.id, group.id);
          }
          clearLibraryDrag();
        }}
      >
        {renderLibraryGroupHeading('variable', group, expanded, 'constant', () => setExpandedVariableGroupIds((current) => expanded ? current.filter((id) => id !== group.id) : [...current, group.id]))}
        {expanded ? <div className="library-group-body">
          {groupItems.length === 0 ? <span className="library-group-drop-hint"><GripVertical size={12} aria-hidden="true" /> Drag constants here</span> : null}
          {groupItems.flatMap(({ variable, variableIndex }) => [
            renderLibraryInsertActions('variable', variableIndex, `insert-group-variable-${variable.id}`, group.id),
            renderVariableItem(variable, variableIndex, group.id)
          ])}
          <div className="library-final-actions">
            <button className="secondary-action tiny library-group-add-item" type="button" onClick={() => addVariable(config.variables.length, group.id)}><Plus size={11} /> Add constant</button>
            <button className="secondary-action tiny" type="button" onClick={() => addLibraryGroup('variable', group.position)}><Plus size={11} /> Add group</button>
          </div>
        </div> : null}
      </div>
    );
  };
  const renderValueEnumItem = (definition: ValueEnumDefinition, enumIndex: number, groupId?: string) => (
    <section
      className={`value-enum-row ${libraryItemDragOver?.kind === 'enum' && libraryItemDragOver.itemIndex === enumIndex ? `is-drag-over-${libraryItemDragOver.position}` : ''} ${focusedEditRequest?.kind === 'domain' && focusedEditRequest.domainId === definition.id ? 'is-library-edit-target' : ''}`}
      data-library-target={`domain:${definition.id}`}
      key={definition.id}
      onDragOver={(event) => {
        if (libraryItemDrag?.kind !== 'enum' && libraryGroupDrag?.kind !== 'enum') return;
        if (libraryGroupDrag?.kind === 'enum' && groupId) return;
        event.preventDefault();
        event.stopPropagation();
        setLibraryInsertDragOver(null);
        const rect = event.currentTarget.getBoundingClientRect();
        setLibraryItemDragOver({ kind: 'enum', itemIndex: enumIndex, position: event.clientY < rect.top + rect.height / 2 ? 'before' : 'after' });
        setLibraryGroupDragOver({ kind: 'enum', groupId });
      }}
      onDrop={(event) => {
        if (libraryItemDrag?.kind !== 'enum' && libraryGroupDrag?.kind !== 'enum') return;
        if (libraryGroupDrag?.kind === 'enum' && groupId) return;
        event.preventDefault();
        event.stopPropagation();
        const position = libraryItemDragOver?.position ?? 'before';
        if (libraryGroupDrag?.kind === 'enum') moveLibraryGroup('enum', { type: 'item', itemId: definition.id, position });
        else moveLibraryItem('enum', enumIndex, position, groupId);
        clearLibraryDrag();
      }}
    >
      <button
        className="mini-icon-button drag-handle library-item-drag"
        type="button"
        draggable
        title="Drag to reorder or move into a group"
        aria-label={`Drag ${definition.name || 'domain'} to reorder or move into a group`}
        onDragStart={(event) => {
          setLibraryItemDrag({ kind: 'enum', itemIndex: enumIndex });
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', definition.id);
        }}
        onDragEnd={clearLibraryDrag}
      ><GripVertical size={13} aria-hidden="true" /></button>
      <div className="value-enum-name">
        <label className="field"><span>Domain name</span><input value={definition.name} placeholder="Domain name" onChange={(event) => updateValueEnum(enumIndex, { name: event.target.value })} /></label>
      </div>
      <div className="value-enum-options">
        <div className="field"><span>Options (optional)</span><EnumOptionEditor options={definition.options} label={definition.name || 'domain'} onChange={(options) => updateValueEnum(enumIndex, { options })} /></div>
        <DomainNotesEditor definition={definition} onChange={(notes) => updateValueEnum(enumIndex, { notes })} />
      </div>
      <div className="lookup-definition-actions">
        <button className="mini-icon-button" type="button" title="Copy domain" onClick={() => duplicateValueEnum(enumIndex)}><Copy size={11} /></button>
        <button className="mini-icon-button danger" type="button" title="Delete domain" onClick={() => deleteValueEnum(enumIndex)}><Trash2 size={11} /></button>
      </div>
    </section>
  );
  const renderValueEnumGroup = (group: DataLibraryGroup) => {
    const groupItems = config.valueEnums.map((definition, enumIndex) => ({ definition, enumIndex })).filter(({ definition }) => group.itemIds.includes(definition.id));
    const expanded = expandedValueEnumGroupIds.includes(group.id);
    const groupDragPosition = libraryGroupDragOver?.kind === 'enum' && libraryGroupDragOver.groupId === group.id ? libraryGroupDragOver.position : undefined;
    const groupDropPosition = (element: HTMLDivElement, clientY: number): DropPosition | undefined => {
      const rect = element.getBoundingClientRect();
      const edgeSize = Math.min(28, Math.max(10, rect.height * 0.2));
      if (clientY < rect.top + edgeSize) return 'before';
      if (clientY > rect.bottom - edgeSize) return 'after';
      return undefined;
    };
    return <div
      className={`library-group is-enum ${libraryGroupDragOver?.kind === 'enum' && libraryGroupDragOver.groupId === group.id ? groupDragPosition ? `is-drag-over-${groupDragPosition}` : 'is-drag-over' : ''}`}
      key={group.id}
      onDragOver={(event) => {
        if (libraryItemDrag?.kind !== 'enum' && libraryGroupDrag?.kind !== 'enum') return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = 'move';
        const rect = event.currentTarget.getBoundingClientRect();
        const position = libraryGroupDrag?.kind === 'enum'
          ? event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
          : groupDropPosition(event.currentTarget, event.clientY);
        setLibraryItemDragOver(null);
        setLibraryInsertDragOver(null);
        setLibraryGroupDragOver({ kind: 'enum', groupId: group.id, position });
        if (libraryItemDrag && !position) setExpandedValueEnumGroupIds((current) => [...new Set([...current, group.id])]);
      }}
      onDrop={(event) => {
        if (libraryItemDrag?.kind !== 'enum' && libraryGroupDrag?.kind !== 'enum') return;
        event.preventDefault();
        event.stopPropagation();
        const rect = event.currentTarget.getBoundingClientRect();
        const position = libraryGroupDrag?.kind === 'enum'
          ? event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
          : groupDropPosition(event.currentTarget, event.clientY);
        if (libraryGroupDrag?.kind === 'enum') moveLibraryGroup('enum', { type: 'group', groupId: group.id, position: position ?? 'before' });
        else if (position === 'before') moveLibraryItem('enum', group.position, 'before', undefined, true);
        else if (position === 'after') moveLibraryItem('enum', group.position, 'before', undefined, false);
        else {
          const dragged = config.valueEnums[libraryItemDrag!.itemIndex];
          if (dragged) assignLibraryItemToGroup('enum', dragged.id, group.id);
        }
        clearLibraryDrag();
      }}
    >
      {renderLibraryGroupHeading('enum', group, expanded, 'domain', () => setExpandedValueEnumGroupIds((current) => expanded ? current.filter((id) => id !== group.id) : [...current, group.id]))}
      {expanded ? <div className="library-group-body">
        {groupItems.length === 0 ? <span className="library-group-drop-hint"><GripVertical size={12} aria-hidden="true" /> Drag domains here</span> : null}
        {groupItems.flatMap(({ definition, enumIndex }) => [
          renderLibraryInsertActions('enum', enumIndex, `insert-group-enum-${definition.id}`, group.id),
          renderValueEnumItem(definition, enumIndex, group.id)
        ])}
        <div className="library-final-actions">
          <button className="secondary-action tiny library-group-add-item" type="button" onClick={() => addValueEnum(config.valueEnums.length, group.id)}><Plus size={11} /> Add domain</button>
          <button className="secondary-action tiny" type="button" onClick={() => addLibraryGroup('enum', group.position)}><Plus size={11} /> Add group</button>
        </div>
      </div> : null}
    </div>;
  };
  const groupedLookupIds = new Set(config.lookupGroups.flatMap((group) => group.itemIds));
  const groupedVariableIds = new Set(config.variableGroups.flatMap((group) => group.itemIds));
  const groupedValueEnumIds = new Set(config.valueEnumGroups.flatMap((group) => group.itemIds));
  const fieldDetailsSourceIndex = fieldDetailsEditor
    ? config.dataSources.findIndex((source) => source.id === fieldDetailsEditor.dataSourceId)
    : -1;
  const fieldDetailsFieldIndex = fieldDetailsEditor && fieldDetailsSourceIndex >= 0
    ? config.dataSources[fieldDetailsSourceIndex].fields.findIndex((field) => field.id === fieldDetailsEditor.fieldId)
    : -1;
  const fieldDetailsField = fieldDetailsSourceIndex >= 0 && fieldDetailsFieldIndex >= 0
    ? config.dataSources[fieldDetailsSourceIndex].fields[fieldDetailsFieldIndex]
    : undefined;
  const fieldDetailsSource = fieldDetailsSourceIndex >= 0 ? config.dataSources[fieldDetailsSourceIndex] : undefined;
  const fieldDetailsGroup = fieldDetailsSource && fieldDetailsField
    ? fieldDetailsSource.fieldGroups.find((group) => group.fieldIds.includes(fieldDetailsField.id))
    : undefined;
  return (
    <div className="library-manager-control" ref={controlRef}>
      <div className="library-manager-tray" aria-label="Shared definition libraries">
        {([
          ['variables', 'Constants', VariableIcon],
          ['enums', 'Domains', ListFilter],
          ['lookups', 'Lookups', BookOpen],
          ['tables', 'Tables', Table2]
        ] as const).map(([section, label, Icon]) => <button
          className={`secondary-action small library-manager-trigger ${open && activeLibrarySection === section ? 'is-active' : ''}`}
          type="button"
          aria-label={label}
          aria-expanded={open && activeLibrarySection === section}
          title={label}
          key={section}
          onClick={() => {
            if (open && activeLibrarySection === section) {
              setOpen(false);
              return;
            }
            setActiveLibrarySection(section);
            setOpen(true);
          }}
        ><Icon size={14} aria-hidden="true" /><span className="library-manager-trigger-label">{label}</span></button>)}
      </div>
      {open && popoverPosition ? createPortal(
        <div
          className="popup-surface data-source-popover"
          ref={popoverRef}
          role="dialog"
          aria-label="Constants, domains, lookups, and source tables"
          style={popoverPosition}
        >
          <div className="data-source-popover-heading">
            <div className="data-source-library-actions">
              {activeLibrarySection === 'variables' ? <button className="primary-action tiny" type="button" onClick={() => addVariable()}><Plus size={12} /> Add constant</button> : null}
              {activeLibrarySection === 'enums' ? <button className="primary-action tiny" type="button" onClick={() => addValueEnum()}><Plus size={12} /> Add domain</button> : null}
              {activeLibrarySection === 'lookups' ? <button className="primary-action tiny" type="button" onClick={() => addLookup()}><Plus size={12} /> Add lookup</button> : null}
              {activeLibrarySection === 'tables' ? <>
                <button className="secondary-action tiny" type="button" onClick={() => setDiagramOpen(true)}><GitBranch size={12} /> View diagram</button>
                <div className="data-source-export-actions" role="group" aria-label="Export table schema">
                  <button className="secondary-action tiny" type="button" disabled={!config.dataSources.length} onClick={() => downloadTableSchemaExcelWorkbook(`${configFileStem(config.title)}-table-schema.xlsx`, config)}><Download size={12} /> Export Excel</button>
                  <button className="secondary-action tiny" type="button" disabled={!config.dataSources.length} onClick={() => downloadFile(`${configFileStem(config.title)}-table-schema.json`, JSON.stringify(buildTableSchemaJsonExport(config), null, 2), 'application/json;charset=utf-8')}><FileJson size={12} /> Export JSON</button>
                </div>
              </> : null}
            </div>
          </div>
          <div
            className="data-source-list"
            key={activeLibrarySection}
            ref={libraryListRef}
            onScroll={(event) => {
              libraryScrollPositionsRef.current[activeLibrarySection] = event.currentTarget.scrollTop;
            }}
          >
            {activeLibrarySection === 'lookups' ? <section className="lookup-library is-direct-library">
              <div
                className={`lookup-library-list library-ungrouped-dropzone ${libraryGroupDragOver?.kind === 'lookup' && libraryGroupDragOver.groupId === undefined ? 'is-drag-over' : ''}`}
                id="lookup-library-list"
                onDragOver={(event) => {
                  if (libraryItemDrag?.kind !== 'lookup' && libraryGroupDrag?.kind !== 'lookup') return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  setLibraryItemDragOver(null);
                  setLibraryInsertDragOver(null);
                  setLibraryGroupDragOver({ kind: 'lookup' });
                }}
                onDrop={(event) => {
                  if (libraryItemDrag?.kind !== 'lookup' && libraryGroupDrag?.kind !== 'lookup') return;
                  event.preventDefault();
                  if (libraryGroupDrag?.kind === 'lookup') moveLibraryGroup('lookup', { type: 'end' });
                  else {
                    const dragged = config.lookups[libraryItemDrag!.itemIndex];
                    if (dragged) assignLibraryItemToGroup('lookup', dragged.id);
                  }
                  clearLibraryDrag();
                }}
              >
                {config.lookups.length === 0 ? <span className="empty-option">No lookups defined.</span> : null}
                {config.lookups.flatMap((lookup, lookupIndex) => {
                  const groupsAtPosition = config.lookupGroups.filter((group) => group.position === lookupIndex);
                  const isUngrouped = !groupedLookupIds.has(lookup.id);
                  return [
                    ...groupsAtPosition.flatMap((group) => [
                      renderLibraryInsertActions('lookup', lookupIndex, `before-lookup-group-${group.id}`, undefined, true, group.id),
                      renderLookupGroup(group)
                    ]),
                    ...(isUngrouped ? [
                      ...(groupsAtPosition.length > 0
                        ? [renderLibraryInsertActions('lookup', lookupIndex, `after-lookup-groups-${lookup.id}`, undefined, false)]
                        : [renderLibraryInsertActions('lookup', lookupIndex, `insert-lookup-${lookup.id}`)]),
                      renderLookupItem(lookup, lookupIndex)
                    ] : [])
                  ];
                })}
                {config.lookupGroups.filter((group) => group.position === config.lookups.length).flatMap((group) => [
                  renderLibraryInsertActions('lookup', config.lookups.length, `before-final-lookup-group-${group.id}`, undefined, true, group.id),
                  renderLookupGroup(group)
                ])}
                {config.lookups.length > 0 || config.lookupGroups.length > 0
                  ? renderLibraryInsertActions('lookup', config.lookups.length, 'after-final-lookup-groups', undefined, false)
                  : null}
                <div className="library-final-actions">
                  <button className="secondary-action tiny" type="button" onClick={() => addLookup()}><Plus size={11} /> Add lookup</button>
                  <button className="secondary-action tiny" type="button" onClick={() => addLibraryGroup('lookup', config.lookups.length)}><Plus size={11} /> Add group</button>
                </div>
              </div>
            </section> : null}
            {activeLibrarySection === 'variables' ? <section className="variable-library is-direct-library">
              <LogicLibrary config={config} onChange={commitConfig} highlightedId={focusedEditRequest?.kind === 'logic' ? focusedEditRequest.logicId : undefined} />
              <div
                className={`variable-library-list library-ungrouped-dropzone ${libraryGroupDragOver?.kind === 'variable' && libraryGroupDragOver.groupId === undefined ? 'is-drag-over' : ''}`}
                id="variable-library-list"
                onDragOver={(event) => {
                  if (libraryItemDrag?.kind !== 'variable' && libraryGroupDrag?.kind !== 'variable') return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  setLibraryItemDragOver(null);
                  setLibraryInsertDragOver(null);
                  setLibraryGroupDragOver({ kind: 'variable' });
                }}
                onDrop={(event) => {
                  if (libraryItemDrag?.kind !== 'variable' && libraryGroupDrag?.kind !== 'variable') return;
                  event.preventDefault();
                  if (libraryGroupDrag?.kind === 'variable') moveLibraryGroup('variable', { type: 'end' });
                  else {
                    const dragged = config.variables[libraryItemDrag!.itemIndex];
                    if (dragged) assignLibraryItemToGroup('variable', dragged.id);
                  }
                  clearLibraryDrag();
                }}
              >
                {config.variables.length === 0 ? <span className="empty-option">No constants defined.</span> : (
                  <div className="variable-heading"><span /><span>Name</span><span>Explanation</span><span>Default Value</span><span>Unit</span><span>Actions</span></div>
                )}
                {config.variables.flatMap((variable, variableIndex) => {
                  const groupsAtPosition = config.variableGroups.filter((group) => group.position === variableIndex);
                  const isUngrouped = !groupedVariableIds.has(variable.id);
                  return [
                    ...groupsAtPosition.flatMap((group) => [
                      renderLibraryInsertActions('variable', variableIndex, `before-variable-group-${group.id}`, undefined, true, group.id),
                      renderVariableGroup(group)
                    ]),
                    ...(isUngrouped ? [
                      ...(groupsAtPosition.length > 0
                        ? [renderLibraryInsertActions('variable', variableIndex, `after-variable-groups-${variable.id}`, undefined, false)]
                        : [renderLibraryInsertActions('variable', variableIndex, `insert-variable-${variable.id}`)]),
                      renderVariableItem(variable, variableIndex)
                    ] : [])
                  ];
                })}
                {config.variableGroups.filter((group) => group.position === config.variables.length).flatMap((group) => [
                  renderLibraryInsertActions('variable', config.variables.length, `before-final-variable-group-${group.id}`, undefined, true, group.id),
                  renderVariableGroup(group)
                ])}
                {config.variables.length > 0 || config.variableGroups.length > 0
                  ? renderLibraryInsertActions('variable', config.variables.length, 'after-final-variable-groups', undefined, false)
                  : null}
                <div className="library-final-actions">
                  <button className="secondary-action tiny" type="button" onClick={() => addVariable()}><Plus size={11} /> Add constant</button>
                  <button className="secondary-action tiny" type="button" onClick={() => addLibraryGroup('variable', config.variables.length)}><Plus size={11} /> Add group</button>
                </div>
              </div>
            </section> : null}
            {activeLibrarySection === 'enums' ? <section className="value-enum-library library-ungrouped-dropzone" onDragOver={(event) => {
              if (libraryItemDrag?.kind !== 'enum' && libraryGroupDrag?.kind !== 'enum') return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              setLibraryItemDragOver(null);
              setLibraryInsertDragOver(null);
              setLibraryGroupDragOver({ kind: 'enum' });
            }} onDrop={(event) => {
              if (libraryItemDrag?.kind !== 'enum' && libraryGroupDrag?.kind !== 'enum') return;
              event.preventDefault();
              if (libraryGroupDrag?.kind === 'enum') moveLibraryGroup('enum', { type: 'end' });
              else {
                const dragged = config.valueEnums[libraryItemDrag!.itemIndex];
                if (dragged) assignLibraryItemToGroup('enum', dragged.id);
              }
              clearLibraryDrag();
            }}>
              {config.valueEnums.length === 0 ? <span className="empty-option">No global domains defined.</span> : null}
              {config.valueEnums.flatMap((definition, enumIndex) => {
                const groupsAtPosition = config.valueEnumGroups.filter((group) => group.position === enumIndex);
                const isUngrouped = !groupedValueEnumIds.has(definition.id);
                return [
                  ...groupsAtPosition.flatMap((group) => [
                    renderLibraryInsertActions('enum', enumIndex, `before-enum-group-${group.id}`, undefined, true, group.id),
                    renderValueEnumGroup(group)
                  ]),
                  ...(isUngrouped ? [
                    ...(groupsAtPosition.length > 0 ? [renderLibraryInsertActions('enum', enumIndex, `after-enum-groups-${definition.id}`, undefined, false)] : [renderLibraryInsertActions('enum', enumIndex, `insert-enum-${definition.id}`)]),
                    renderValueEnumItem(definition, enumIndex)
                  ] : [])
                ];
              })}
              {config.valueEnumGroups.filter((group) => group.position === config.valueEnums.length).flatMap((group) => [
                renderLibraryInsertActions('enum', config.valueEnums.length, `before-final-enum-group-${group.id}`, undefined, true, group.id),
                renderValueEnumGroup(group)
              ])}
              {config.valueEnums.length > 0 || config.valueEnumGroups.length > 0
                ? renderLibraryInsertActions('enum', config.valueEnums.length, 'after-final-enum-groups', undefined, false)
                : null}
              <div className="library-final-actions">
                <button className="secondary-action tiny" type="button" onClick={() => addValueEnum()}><Plus size={11} /> Add domain</button>
                <button className="secondary-action tiny" type="button" onClick={() => addLibraryGroup('enum', config.valueEnums.length)}><Plus size={11} /> Add group</button>
              </div>
            </section> : null}
            {activeLibrarySection === 'tables' ? <div
              className={`source-table-library library-ungrouped-dropzone ${libraryGroupDragOver?.kind === 'source' && libraryGroupDragOver.groupId === undefined ? 'is-drag-over' : ''}`}
              onDragOver={(event) => {
                if (sourceDragIndex === null && libraryGroupDrag?.kind !== 'source') return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                setSourceDragOver(null);
                setLibraryItemDragOver(null);
                setLibraryInsertDragOver(null);
                setLibraryGroupDragOver({ kind: 'source' });
              }}
              onDrop={(event) => {
                if (sourceDragIndex === null && libraryGroupDrag?.kind !== 'source') return;
                event.preventDefault();
                if (libraryGroupDrag?.kind === 'source') moveLibraryGroup('source', { type: 'end' });
                else {
                  const dragged = config.dataSources[sourceDragIndex!];
                  if (dragged) assignLibraryItemToGroup('source', dragged.id);
                }
                setSourceDragIndex(null);
                setSourceDragOver(null);
                clearLibraryDrag();
              }}
            >
            {config.dataSources.length === 0 && config.dataSourceGroups.length === 0 ? <span className="empty-option">No source tables defined.</span> : null}
            {(() => {
              const groupedDataSourceIds = new Set(config.dataSourceGroups.flatMap((group) => group.itemIds));
              const renderDataSourceItem = (source: DataSource, sourceIndex: number, groupId?: string) => {
              const expanded = expandedSourceIds.includes(source.id);
              const sourceRelations = config.tableRelations.filter((relation) => relation.sourceDataSourceId === source.id || relation.targetDataSourceId === source.id);
              const primaryKeyField = source.fields.find((field) => field.id === source.primaryKeyFieldId);
              const sourceRelationEditorOpen = relationEditor?.sourceDataSourceId === source.id;
              const editedRelation = config.tableRelations.find((relation) => relation.id === relationEditor?.relationId);
              const relatedTableOptions = sourceRelationEditorOpen ? relationTargetTables(config.dataSources, source.id, editedRelation) : [];
              const draftRelationSourceId = relationEditor?.direction === 'many' ? relationEditor.targetDataSourceId : relationEditor?.sourceDataSourceId;
              const draftRelationTargetId = relationEditor?.direction === 'many' ? relationEditor.sourceDataSourceId : relationEditor?.targetDataSourceId;
              const relationDraftIsDuplicate = sourceRelationEditorOpen && relationEditor ? config.tableRelations.some((relation) => relation.id !== relationEditor.relationId && relation.cardinality === relationEditor.cardinality && (
                relationEditor.cardinality !== 'oneToMany'
                  ? (relation.sourceDataSourceId === draftRelationSourceId && relation.targetDataSourceId === draftRelationTargetId) ||
                    (relation.sourceDataSourceId === draftRelationTargetId && relation.targetDataSourceId === draftRelationSourceId)
                  : relation.sourceDataSourceId === draftRelationSourceId && relation.targetDataSourceId === draftRelationTargetId
              )) : false;
              const renderRelationEditor = (className = '') => relationEditor ? <RelationPopover className={className} label={relationEditor.relationId ? 'Edit relationship' : 'Add relationship'}>
                <div className="field-relation-popover-heading"><span><Link2 size={13} aria-hidden="true" /><strong>{relationEditor.relationId ? 'Edit relationship' : `Relate ${source.name || 'this table'}`}</strong></span><button className="mini-icon-button" type="button" title="Close" onClick={() => setRelationEditor(null)}><X size={12} /></button></div>
                {!relationEditor.relationId && sourceRelations.length ? <div className="field-relation-existing">
                  {sourceRelations.map((relation) => {
                    const otherId = relation.sourceDataSourceId === source.id ? relation.targetDataSourceId : relation.sourceDataSourceId;
                    const other = config.dataSources.find((entry) => entry.id === otherId);
                    const direction = relation.cardinality === 'oneToOne' ? '1:1' : relation.cardinality === 'manyToMany' ? 'N:N' : relation.sourceDataSourceId === source.id ? '1:N' : 'N:1';
                    return <div key={relation.id}><button className="relation-edit-button" type="button" title="Edit relationship" onClick={() => editTableRelation(relation.id, source.id, relationEditor.anchor === 'linkedField' ? 'table' : relationEditor.anchor)}><b>{direction}</b>{other?.name ?? 'Missing table'}</button><button className="mini-icon-button danger" type="button" title="Delete relation" onClick={() => deleteTableRelation(relation.id)}><Trash2 size={11} /></button></div>;
                  })}
                </div> : null}
                <label className="field"><span>Related table</span><select value={relationEditor.targetDataSourceId} onChange={(event) => {
                  const targetDataSourceId = event.target.value;
                  setRelationEditor((current) => current ? {
                    ...current,
                    targetDataSourceId,
                    principalDataSourceId: current.principalDataSourceId === current.targetDataSourceId ? targetDataSourceId : current.principalDataSourceId
                  } : current);
                }}>
                  {relatedTableOptions.map((entry) => <option value={entry.id} key={entry.id}>{entry.name || 'Untitled table'}</option>)}
                </select></label>
                {relationEditor.relationId ? <small className="field-relation-note">Only tables with the same geography unit as the current related table are available.</small> : null}
                <div className="field-relation-cardinality has-four" aria-label="Relationship cardinality and direction">
                  <button className={relationEditor.cardinality === 'oneToOne' ? 'is-active' : ''} type="button" onClick={() => setRelationEditor((current) => current ? { ...current, cardinality: 'oneToOne', direction: 'one' } : current)}><b>1:1</b><span>One to one</span></button>
                  <button className={relationEditor.cardinality === 'oneToMany' && relationEditor.direction === 'one' ? 'is-active' : ''} type="button" onClick={() => setRelationEditor((current) => current ? { ...current, cardinality: 'oneToMany', direction: 'one' } : current)}><b>1:N</b><span>This table is one</span></button>
                  <button className={relationEditor.cardinality === 'oneToMany' && relationEditor.direction === 'many' ? 'is-active' : ''} type="button" onClick={() => setRelationEditor((current) => current ? { ...current, cardinality: 'oneToMany', direction: 'many' } : current)}><b>N:1</b><span>This table is many</span></button>
                  <button className={relationEditor.cardinality === 'manyToMany' ? 'is-active' : ''} type="button" onClick={() => setRelationEditor((current) => current ? { ...current, cardinality: 'manyToMany', direction: 'one' } : current)}><b>N:N</b><span>Many to many</span></button>
                </div>
                {relationEditor.cardinality !== 'oneToMany' ? <>
                  <div className="field relation-role-control">
                    <span>This table: {source.name || 'Untitled table'}</span>
                    <div className="field-relation-cardinality relation-role-toggle" role="group" aria-label="This table's relationship role">
                      <button className={relationEditor.principalDataSourceId === source.id ? 'is-active' : ''} aria-pressed={relationEditor.principalDataSourceId === source.id} type="button" onClick={() => setRelationEditor((current) => current ? { ...current, principalDataSourceId: source.id } : current)}>Principal</button>
                      <button className={relationEditor.principalDataSourceId === relationEditor.targetDataSourceId ? 'is-active' : ''} aria-pressed={relationEditor.principalDataSourceId === relationEditor.targetDataSourceId} type="button" onClick={() => setRelationEditor((current) => current ? { ...current, principalDataSourceId: current.targetDataSourceId } : current)}>Secondary</button>
                    </div>
                  </div>
                  <small className="field-relation-note">{relationEditor.cardinality === 'oneToOne'
                    ? "1:1 joins use both tables' primary keys without adding virtual fields."
                    : 'The secondary table gets a virtual collection of principal IDs. The principal field can be expanded below the table.'}</small>
                </> : <small className="field-relation-note">The many side gets the related ID from the one side. The one-side collection can be expanded below the table.</small>}
                <small className="field-relation-note">Missing primary keys are filled from an existing ID field or a generated table ID.</small>
                <button className="primary-action tiny" type="button" disabled={!relatedTableOptions.some((entry) => entry.id === relationEditor.targetDataSourceId) || (Boolean(relationEditor.relationId) && !editedRelation) || relationDraftIsDuplicate || (relationEditor.cardinality !== 'oneToMany' && !relationEditor.principalDataSourceId)} onClick={saveTableRelation}>{relationDraftIsDuplicate ? 'Relation already exists' : relationEditor.relationId ? 'Save relationship' : 'Add relationship'}</button>
              </RelationPopover> : null;
              const groupedFieldIds = new Set(source.fieldGroups.flatMap((group) => group.fieldIds));
              const fieldGroupPositions = new Set(source.fieldGroups.map((group) => group.position));
              const followsFieldGroup = (fieldIndex: number) => {
                for (let position = fieldIndex - 1; position >= 0; position -= 1) {
                  const precedingField = source.fields[position];
                  if (!precedingField) continue;
                  if (!groupedFieldIds.has(precedingField.id)) return false;
                  if (fieldGroupPositions.has(position)) return true;
                }
                return false;
              };
              const renderInsertControls = (
                position: number,
                groupId?: string,
                key = `insert-field-${position}`,
                isFieldGroupBoundary = false,
                shiftGroupsAtPosition = false,
                beforeGroupId?: string
              ) => (
                <div
                  className={`field-insert-actions ${isFieldGroupBoundary ? 'is-field-group-boundary' : ''} ${fieldInsertDragOver?.sourceIndex === sourceIndex && fieldInsertDragOver.targetKey === key ? 'is-drag-over' : ''}`}
                  key={key}
                  onDragOver={(event) => {
                    if (fieldDrag?.sourceIndex !== sourceIndex && (dimensionGroupDrag?.sourceIndex !== sourceIndex || groupId)) return;
                    event.preventDefault();
                    event.stopPropagation();
                    event.dataTransfer.dropEffect = 'move';
                    setFieldDragOver(null);
                    setFieldGroupDragOver(null);
                    setFieldInsertDragOver({ sourceIndex, targetKey: key });
                  }}
                  onDrop={(event) => {
                    if (fieldDrag?.sourceIndex !== sourceIndex && (dimensionGroupDrag?.sourceIndex !== sourceIndex || groupId)) return;
                    event.preventDefault();
                    event.stopPropagation();
                    if (dimensionGroupDrag) moveDimensionGroup(sourceIndex, position, beforeGroupId);
                    else moveField(sourceIndex, position, 'before', groupId, shiftGroupsAtPosition, beforeGroupId);
                    setDimensionGroupDrag(null);
                    setFieldDrag(null);
                    setFieldDragOver(null);
                    setFieldInsertDragOver(null);
                    setFieldGroupDragOver(null);
                  }}
                >
                  <button className="list-insert-divider field-insert-divider" type="button" onClick={() => addField(sourceIndex, position, groupId, shiftGroupsAtPosition, beforeGroupId)}><Plus size={11} aria-hidden="true" />Add field here</button>
                  <button className="list-insert-divider field-group-insert-divider" type="button" onClick={() => addFieldGroup(sourceIndex, position, beforeGroupId)}><Plus size={11} aria-hidden="true" />Add field group</button>
                </div>
              );
              const renderFieldRow = (field: DataSourceField, fieldIndex: number, groupId?: string) => {
                const isPrimaryKey = source.primaryKeyFieldId === field.id;
                const primaryKeyRelations = isPrimaryKey ? sourceRelations : [];
                const linkedRelation = sourceRelations.find((relation) => relation.id === field.generatedRelationId);
                const linkedTable = linkedRelation ? config.dataSources.find((entry) => entry.id === (
                  linkedRelation.sourceDataSourceId === source.id ? linkedRelation.targetDataSourceId : linkedRelation.sourceDataSourceId
                )) : undefined;
                const linkedDirection = linkedRelation?.cardinality === 'oneToOne' ? '1:1 (one to one)'
                  : linkedRelation?.cardinality === 'manyToMany' ? 'N:N (many to many)'
                    : linkedRelation?.sourceDataSourceId === source.id ? '1:N (one to many)' : 'N:1 (many to one)';
                const editorOpen = relationEditor?.sourceDataSourceId === source.id && relationEditor.anchor === 'primaryKey' && isPrimaryKey;
                return (
                <div
                  className={`data-source-field-row ${field.dataType === 'collection' ? 'is-collection' : ''} ${field.generatedRelationId ? 'is-relation-field' : ''} ${fieldDragOver?.sourceIndex === sourceIndex && fieldDragOver.fieldIndex === fieldIndex ? `is-drag-over-${fieldDragOver.position}` : ''} ${focusedEditRequest?.kind === 'dataField' && focusedEditRequest.fieldId === field.id ? 'is-library-edit-target' : ''}`}
                  data-library-target={`field:${field.id}`}
                  key={field.id}
                  onDragOver={(event) => {
                    if (fieldDrag?.sourceIndex !== sourceIndex) return;
                    event.preventDefault();
                    event.stopPropagation();
                    const rect = event.currentTarget.getBoundingClientRect();
                    setFieldInsertDragOver(null);
                    setFieldDragOver({ sourceIndex, fieldIndex, position: event.clientY < rect.top + rect.height / 2 ? 'before' : 'after' });
                    setFieldGroupDragOver({ sourceIndex, groupId });
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    moveField(sourceIndex, fieldIndex, fieldDragOver?.position ?? 'before', groupId);
                    setFieldDrag(null);
                    setFieldDragOver(null);
                    setFieldInsertDragOver(null);
                    setFieldGroupDragOver(null);
                  }}
                >
                  <button
                    className="mini-icon-button drag-handle data-source-field-drag"
                    type="button"
                    draggable
                    aria-haspopup={field.generatedRelationId ? undefined : "menu"}
                    aria-label={`Drag ${field.name} to reorder or move into a dimensioned set`}
                    title={field.generatedRelationId ? 'Linked field · Drag to reorder' : 'Drag to reorder or move into a dimensioned set · Right-click to move to another table'}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      if (field.generatedRelationId) return;
                      const rect = event.currentTarget.getBoundingClientRect();
                      const top = event.clientY || rect.bottom;
                      const left = event.clientX || rect.left;
                      setFieldMoveMenu({
                        sourceDataSourceId: source.id,
                        fieldId: field.id,
                        top: Math.min(top, window.innerHeight - 12),
                        left: Math.min(left, window.innerWidth - 12)
                      });
                    }}
                    onDragStart={(event) => {
                      setFieldDrag({ sourceIndex, fieldIndex });
                      setFieldInsertDragOver(null);
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('text/plain', field.id);
                    }}
                    onDragEnd={() => {
                      setFieldDrag(null);
                      setFieldDragOver(null);
                      setFieldInsertDragOver(null);
                      setFieldGroupDragOver(null);
                    }}
                  >{field.generatedRelationId ? <GitFork size={13} aria-hidden="true" /> : <GripVertical size={13} aria-hidden="true" />}</button>
                  <div className="primary-key-cell">
                    <label className="primary-key-check" title={groupId ? 'Dimensioned fields cannot be primary keys' : field.generatedRelationId ? 'Relationship fields cannot be primary keys' : isPrimaryKey && primaryKeyRelations.length ? 'Choose another primary key or remove this key’s relations first' : 'Use this field as the table primary key'}>
                      <input type="checkbox" checked={isPrimaryKey} disabled={Boolean(groupId || field.generatedRelationId || (isPrimaryKey && primaryKeyRelations.length))} aria-label={`${field.name || 'Field'} is primary key`} onChange={() => setPrimaryKey(sourceIndex, fieldIndex)} />
                      <KeyRound size={11} aria-hidden="true" />
                    </label>
                    {isPrimaryKey ? <button
                      className={`primary-key-relation-button ${primaryKeyRelations.length ? 'has-relations' : ''}`}
                      type="button"
                      disabled={config.dataSources.length < 2}
                      title={config.dataSources.length < 2 ? 'Add another table before creating a relation' : 'Add or manage table relations'}
                      aria-label={`Manage relations for ${field.name || 'primary key'}`}
                      onClick={() => setRelationEditor((current) => current?.sourceDataSourceId === source.id ? null : {
                        sourceDataSourceId: source.id,
                        targetDataSourceId: config.dataSources.find((entry) => entry.id !== source.id)?.id ?? '',
                        cardinality: 'oneToMany',
                        direction: 'one',
                        anchor: 'primaryKey'
                      })}
                    ><Link2 size={12} aria-hidden="true" />{primaryKeyRelations.length ? <span>{primaryKeyRelations.length}</span> : <Plus size={9} aria-hidden="true" />}</button> : null}
                    {editorOpen ? renderRelationEditor() : null}
                  </div>
                  <AutoGrowTextarea className="data-source-field-textarea" rows={1} value={field.name} aria-label="Field name" preventLineBreaks onValueChange={(name) => updateField(sourceIndex, fieldIndex, { name })} />
                  <select className="data-source-field-type" value={field.dataType} disabled={Boolean(field.generatedRelationId || source.primaryKeyFieldId === field.id)} aria-label="Field data type" onChange={(event) => updateField(sourceIndex, fieldIndex, { dataType: event.target.value as DataSourceFieldType })}>
                    {dataSourceFieldTypes.map((type) => <option value={type} key={type}>{dataSourceFieldTypeLabels[type]}</option>)}
                  </select>
                  {field.dataType === 'collection' ? <select
                    className="data-source-collection-item-type"
                    value={field.collectionItemType ?? 'number'}
                    disabled={Boolean(field.generatedRelationId)}
                    aria-label="Collection item data type"
                    title={field.generatedRelationId ? 'Relationship collections always contain IDs' : 'Type of each item in this collection'}
                    onChange={(event) => updateField(sourceIndex, fieldIndex, { collectionItemType: event.target.value as DataSourceCollectionItemType })}
                  >
                    {dataSourceCollectionItemTypes.map((type) => <option value={type} key={type}>{dataSourceCollectionItemTypeLabels[type]}</option>)}
                  </select> : null}
                  <AutoGrowTextarea className={`data-source-field-textarea data-source-field-meaning ${field.dataType === 'collection' ? '' : 'is-wide'}`} rows={1} value={field.meaning} aria-label="Field meaning" placeholder="What the field represents" preventLineBreaks onValueChange={(meaning) => updateField(sourceIndex, fieldIndex, { meaning })} />
                  {field.dataType === 'number' || (field.dataType === 'collection' && field.collectionItemType === 'number')
                    ? <DebouncedInput className="data-source-field-unit" value={field.valueUnit} aria-label="Field value unit" placeholder="mph, vehicles, %..." onValueChange={(valueUnit) => updateField(sourceIndex, fieldIndex, { valueUnit })} />
                    : <span className="data-source-field-unit-na" title="Units apply only to number values">—</span>}
                  <div className="data-source-field-actions">
                    <SourceStatusButtons status={fieldStatus(field)} label={`Status for ${field.name || 'field'}`} onChange={(status) => updateField(sourceIndex, fieldIndex, { status })} />
                    <button
                      className="mini-icon-button field-details-button"
                      type="button"
                      title="Edit field details, flags, formulae and supported KPIs"
                      aria-label={`View field details and supported KPIs for ${field.name || 'field'}`}
                      aria-haspopup="dialog"
                      onClick={() => setFieldDetailsEditor({ dataSourceId: source.id, fieldId: field.id })}
                    ><Ellipsis size={14} aria-hidden="true" /></button>
                    {field.generatedRelationId ? <button className="mini-icon-button danger" type="button" title="Delete linked field and its relation" onClick={() => deleteField(sourceIndex, fieldIndex)}><Trash2 size={12} /></button> : <button
                      className="mini-icon-button danger"
                      type="button"
                      disabled={isPrimaryKey && primaryKeyRelations.length > 0}
                      title={isPrimaryKey && primaryKeyRelations.length ? 'Delete this key’s relations before deleting its primary key' : 'Delete field'}
                      onClick={() => deleteField(sourceIndex, fieldIndex)}
                    ><Trash2 size={12} /></button>}
                  </div>
                  {fieldFlags(field).length > 0 ? <div className="data-source-field-flags"><FieldFlags field={field} /></div> : null}
                  {field.generatedRelationId ? <small className="relation-field-summary">
                    <button className="relation-field-badge" type="button" title="Edit link" aria-label={`Edit link for ${field.name || 'linked field'}`} aria-haspopup="dialog" aria-expanded={sourceRelationEditorOpen && relationEditor?.anchor === 'linkedField' && relationEditor.relationId === field.generatedRelationId} onClick={() => editTableRelation(field.generatedRelationId!, source.id, 'linkedField')}>Edit Link</button>
                    <span>to <strong>{linkedTable ? linkedTable.name || 'Untitled table' : 'Missing table'}</strong> · {linkedRelation ? linkedDirection : 'Missing relationship'}</span>
                  </small> : null}
                  {sourceRelationEditorOpen && relationEditor?.anchor === 'linkedField' && relationEditor.relationId === field.generatedRelationId ? renderRelationEditor('linked-field-relation-popover') : null}
                  {(field.sources?.length || field.formulas?.some((item) => item.formula.trim())) ? <FieldFormulaSummary config={config} table={source} field={field} /> : null}
                  {field.dataType === 'enum' || (field.dataType === 'collection' && field.collectionItemType === 'enum') ? <div className="data-source-field-enum-options">
                    {renderLookupEnumOptions(
                      field.options,
                      field.dataType === 'collection' ? `${field.name || `Field ${fieldIndex + 1}`} items` : field.name || `Field ${fieldIndex + 1}`,
                      (options) => updateField(sourceIndex, fieldIndex, { options }),
                      field.enumId,
                      (enumId) => {
                        const definition = config.valueEnums.find((entry) => entry.id === enumId);
                        updateField(sourceIndex, fieldIndex, {
                          enumId,
                          ...(definition ? {
                            options: [...definition.options]
                          } : {})
                        });
                      }
                    )}
                  </div> : null}
                </div>
                );
              };
              const renderFieldGroup = (group: DataSourceFieldGroup) => {
                const groupFields = source.fields
                  .map((field, fieldIndex) => ({ field, fieldIndex }))
                  .filter(({ field }) => group.fieldIds.includes(field.id));
                return (
                  <details
                    className={`data-source-field-group ${fieldGroupDragOver?.sourceIndex === sourceIndex && fieldGroupDragOver.groupId === group.id ? 'is-drag-over' : ''}`}
                    key={group.id}
                    open={!collapsedFieldGroupIds.includes(group.id)}
                    onDragOver={(event) => {
                      if (fieldDrag?.sourceIndex !== sourceIndex) return;
                      event.preventDefault();
                      event.stopPropagation();
                      setFieldInsertDragOver(null);
                      setFieldGroupDragOver({ sourceIndex, groupId: group.id });
                      setCollapsedFieldGroupIds((current) => current.filter((id) => id !== group.id));
                    }}
                    onDrop={(event) => {
                      if (fieldDrag?.sourceIndex !== sourceIndex) return;
                      event.preventDefault();
                      event.stopPropagation();
                      const draggedField = source.fields[fieldDrag.fieldIndex];
                      if (draggedField) assignFieldToGroup(sourceIndex, draggedField.id, group.id);
                      setFieldDrag(null);
                      setFieldDragOver(null);
                      setFieldInsertDragOver(null);
                      setFieldGroupDragOver(null);
                    }}
                    onToggle={(event) => {
                      const groupIsOpen = event.currentTarget.open;
                      setCollapsedFieldGroupIds((current) => groupIsOpen
                        ? current.filter((id) => id !== group.id)
                        : [...new Set([...current, group.id])]);
                    }}
                  >
                    <summary>
                      <button
                        className="mini-icon-button drag-handle"
                        type="button"
                        draggable
                        aria-label="Drag dimensioned field group to reorder"
                        title="Drag the entire dimensioned field group"
                        onClick={(event) => { event.preventDefault(); event.stopPropagation(); }}
                        onDragStart={(event) => {
                          event.stopPropagation();
                          setDimensionGroupDrag({ sourceIndex, groupId: group.id });
                          event.dataTransfer.effectAllowed = 'move';
                          event.dataTransfer.setData('text/plain', group.id);
                        }}
                        onDragEnd={() => {
                          setDimensionGroupDrag(null);
                          setFieldInsertDragOver(null);
                        }}
                      ><GripVertical size={13} aria-hidden="true" /></button>
                      <span>Dimensioned fields</span>
                      <button className="mini-icon-button" type="button" aria-label="Edit field group" onClick={(event) => { event.preventDefault(); setGroupDetailsEditor({ dataSourceId: source.id, groupId: group.id }); }}><Eye size={12} /></button>
                      <small>{group.fieldIds.length} {group.fieldIds.length === 1 ? 'field' : 'fields'}{group.dimensions.length ? ` by ${group.dimensions.map((dimension) => `${dimension.name || 'Untitled dimension'}: ${dimension.options.length ? dimension.options.join(', ') : 'no options'}`).join(' · ')}` : ' · add dimensions'}</small>
                      <ChevronDown size={12} aria-hidden="true" />
                    </summary>
                    <div className="data-source-field-group-body">
                      <div className="data-source-dimension-dropzone">
                        {groupFields.length === 0 ? <span><GripVertical size={12} aria-hidden="true" /> Drag fields here</span> : null}
                        {groupFields.flatMap(({ field, fieldIndex }) => [
                          renderInsertControls(fieldIndex, group.id, `group-${group.id}-insert-${field.id}`),
                          renderFieldRow(field, fieldIndex, group.id)
                        ])}
                        <div className="field-final-actions">
                          <button className="secondary-action tiny data-source-add-field" type="button" onClick={() => addField(sourceIndex, source.fields.length, group.id)}><Plus size={12} /> Add field</button>
                          <button className="secondary-action tiny" type="button" onClick={() => addFieldGroup(sourceIndex, group.position)}><Plus size={12} /> Add field group</button>
                        </div>
                      </div>
                      <div className="data-source-field-group-settings">
                        <div className="field-group-dimension-list">
                          {group.dimensions.map((dimension) => {
                            const globalDomain = linkedDomainDefinition(config, dimension.enumId);
                            return <div className={`field-group-dimension-row ${globalDomain ? 'is-global' : 'is-custom'}`} key={dimension.id}>
                              <label className="data-source-field-group-control">
                                <small>By:</small>
                                <input
                                  value={dimension.name}
                                  aria-label="Dimension name"
                                  placeholder="Mode"
                                  onChange={(event) => updateFieldGroupDimension(sourceIndex, group.id, dimension.id, { name: event.target.value })}
                                />
                              </label>
                              {globalDomain ? <div className="global-domain-definition field-group-domain-definition">
                                <small>Global domain</small>
                                <strong>{globalDomain.name || 'Untitled domain'}</strong>
                                <span>{domainOptionsSummary(globalDomain)}</span>
                              </div> : <div className="data-source-field-group-control">
                                <small>Options:</small>
                                <div className="field-group-dimension-options">
                                  <EnumOptionEditor
                                    options={dimension.options}
                                    label={`${dimension.name || 'dimension'} dimension`}
                                    onChange={(options) => updateFieldGroupDimension(sourceIndex, group.id, dimension.id, { options })}
                                  />
                                </div>
                              </div>}
                              {globalDomain
                                ? <ViewDomainButton domainId={globalDomain.id} domainName={globalDomain.name} onView={(domainId) => onEditLibrarySource({ kind: 'domain', domainId })} />
                                : <span className="field-group-dimension-action-spacer" aria-hidden="true" />}
                              <button className="mini-icon-button danger" type="button" title="Delete dimension" aria-label={`Delete ${dimension.name || 'dimension'}`} onClick={() => removeFieldGroupDimension(sourceIndex, group.id, dimension.id)}><Trash2 size={12} /></button>
                            </div>;
                          })}
                          <div className="dimension-add-actions">
                            <button className="secondary-action tiny" type="button" onClick={() => { setFieldGroupDomainPickerId(undefined); addFieldGroupDimension(sourceIndex, group.id); }}><Plus size={11} /> Add custom dimension</button>
                            <div className="global-domain-add-control">
                              <button className="secondary-action tiny" type="button" disabled={config.valueEnums.length === 0} aria-expanded={fieldGroupDomainPickerId === group.id} onClick={() => setFieldGroupDomainPickerId((current) => current === group.id ? undefined : group.id)}><Plus size={11} /> Add global domain</button>
                              {fieldGroupDomainPickerId === group.id ? <div className="popup-surface global-domain-picker" role="menu">
                                <GroupedDomainPickerOptions
                                  definitions={config.valueEnums.filter((definition) => !group.dimensions.some((entry) => entry.enumId === definition.id))}
                                  groups={config.valueEnumGroups}
                                  onSelect={(domainId) => addFieldGroupEnumDimension(sourceIndex, group.id, domainId)}
                                />
                                {config.valueEnums.every((definition) => group.dimensions.some((entry) => entry.enumId === definition.id)) ? <span className="empty-option">All global domains are already used.</span> : null}
                              </div> : null}
                            </div>
                            <button className="secondary-action tiny dimensioned-field-set-delete" type="button" title="Delete dimensioned field set" onClick={() => deleteFieldGroup(sourceIndex, group.id)}><Trash2 size={11} /> Delete field set</button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </details>
                );
              };
              return <section
                  className={`data-source-card ${expanded ? 'is-expanded' : ''} ${sourceDragOver?.sourceIndex === sourceIndex ? `is-drag-over-${sourceDragOver.position}` : ''}`}
                  key={source.id}
                  onDragOver={(event) => {
                    if (sourceDragIndex === null && libraryGroupDrag?.kind !== 'source') return;
                    if (libraryGroupDrag?.kind === 'source' && groupId) return;
                    event.preventDefault();
                    event.stopPropagation();
                    const rect = event.currentTarget.getBoundingClientRect();
                    const position = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                    setSourceDragOver({ sourceIndex, position });
                    setLibraryGroupDragOver({ kind: 'source', groupId });
                  }}
                  onDrop={(event) => {
                    if (sourceDragIndex === null && libraryGroupDrag?.kind !== 'source') return;
                    if (libraryGroupDrag?.kind === 'source' && groupId) return;
                    event.preventDefault();
                    event.stopPropagation();
                    const rect = event.currentTarget.getBoundingClientRect();
                    const position = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                    if (libraryGroupDrag?.kind === 'source') moveLibraryGroup('source', { type: 'item', itemId: source.id, position });
                    else moveDataSource(sourceIndex, position, groupId);
                    setSourceDragIndex(null);
                    setSourceDragOver(null);
                    clearLibraryDrag();
                  }}
                >
                  <div className="data-source-expander-heading">
                      <button
                        className="mini-icon-button drag-handle data-source-drag"
                        type="button"
                        draggable
                        title="Drag to reorder tables"
                        aria-label={`Drag ${source.name || 'table'} to reorder tables`}
                        onDragStart={(event) => {
                          setSourceDragIndex(sourceIndex);
                          setLibraryItemDrag({ kind: 'source', itemIndex: sourceIndex });
                          event.dataTransfer.effectAllowed = 'move';
                          event.dataTransfer.setData('text/plain', source.id);
                        }}
                        onDragEnd={() => {
                          setSourceDragIndex(null);
                          setSourceDragOver(null);
                          clearLibraryDrag();
                        }}
                      ><GripVertical size={13} aria-hidden="true" /></button>
                    <button
                      className="data-source-expander-toggle"
                      type="button"
                      aria-label={`${expanded ? 'Collapse' : 'Expand'} ${source.name.trim() || 'untitled data source'}`}
                      aria-expanded={expanded}
                      aria-controls={`data-source-body-${source.id}`}
                      onClick={() => toggleDataSource(source.id)}
                    />
                    <ChevronDown className={`data-source-chevron ${expanded ? 'is-expanded' : ''}`} size={15} aria-hidden="true" />
                    <Table2 className="data-source-header-icon" size={15} aria-hidden="true" />
                    <div className="library-name-description">
                      <input
                        className="data-source-header-name"
                        value={source.name}
                        size={Math.min(30, Math.max(10, source.name.length || 'Untitled table'.length))}
                        aria-label="Table name"
                        placeholder="Untitled table"
                        onChange={(event) => updateDataSource(sourceIndex, { name: event.target.value })}
                      />
                      <textarea className="library-description-input" rows={1} aria-label="Table description" placeholder="Add description (optional)" value={source.description ?? ''} onChange={(event) => updateDataSource(sourceIndex, { description: event.target.value })} />
                      <TableAvailabilityFlag table={source} />
                    </div>
                    <div className="data-source-unit-editor">
                    <select
                      className="data-source-header-spatial-unit"
                      value={source.spatialUnit}
                      aria-label="Spatial unit"
                      onChange={(event) => updateDataSource(sourceIndex, { spatialUnit: event.target.value as DataSource['spatialUnit'] })}
                    >
                      <option value="">No spatial unit</option>
                      {configuredSpatialUnits(config).map((unit) => <option value={unit} key={unit}>{unit}</option>)}
                    </select>
                    {source.spatialUnit === config.spatialScaleDefinitions.link.name ? <LinkNetworkSelect label="Table link network" value={source.linkNetwork} onChange={(linkNetwork) => updateDataSource(sourceIndex, { linkNetwork })} /> : null}
                    {!source.spatialUnit ? <CustomTableUnitInput className="data-source-custom-unit" source={source} onRename={customUnitRename.rename} busy={customUnitRename.busyIds.includes(source.id)} /> : null}
                    {customUnitRename.error ? <small role="alert">{customUnitRename.error}</small> : null}
                    </div>
                    <span className="data-source-header-details">
                      <small>{source.fields.length} {source.fields.length === 1 ? 'field' : 'fields'}</small>
                      {primaryKeyField ? <span className="data-source-primary-key-summary" title={`Primary key: ${primaryKeyField.name || 'Unnamed field'}`}><KeyRound size={9} aria-hidden="true" /><b>PK</b><span>{primaryKeyField.name || 'Unnamed field'}</span></span> : null}
                      {sourceRelations.length ? <span className="data-source-relation-summary">
                        {sourceRelations.map((relation) => {
                          const isSource = relation.sourceDataSourceId === source.id;
                          const otherId = isSource ? relation.targetDataSourceId : relation.sourceDataSourceId;
                          const other = config.dataSources.find((entry) => entry.id === otherId);
                          const cardinality = relation.cardinality === 'oneToOne' ? '1:1' : relation.cardinality === 'manyToMany' ? 'N:N' : isSource ? '1:N' : 'N:1';
                          const otherName = other?.name ?? 'Missing table';
                          return <span key={relation.id} title={`${cardinality} relationship with ${otherName}`}><Link2 size={9} aria-hidden="true" /><b>{cardinality}</b><span>{otherName}</span></span>;
                        })}
                      </span> : null}
                    </span>
                    <div className="data-source-expander-actions">
                      <button className="mini-icon-button" type="button" title="Edit table details and view supported KPIs" aria-label={`View KPIs supported by ${source.name || 'table'}`} onClick={() => setSupportTarget({ dataSourceId: source.id })}><Ellipsis size={14} aria-hidden="true" /></button>
                      <button className="mini-icon-button" type="button" title="Copy data source" aria-label={`Copy ${source.name || 'data source'}`} onClick={() => duplicateDataSource(sourceIndex)}><Copy size={12} /></button>
                      <button className="mini-icon-button danger" type="button" title="Delete data source" aria-label={`Delete ${source.name || 'data source'}`} onClick={() => deleteDataSource(sourceIndex)}><Trash2 size={13} /></button>
                    </div>
                  </div>
                  {expanded ? (
                    <div className="data-source-expander-body" id={`data-source-body-${source.id}`}>
                      <div
                        className={`data-source-ungrouped-fields ${fieldGroupDragOver?.sourceIndex === sourceIndex && fieldGroupDragOver.groupId === undefined ? 'is-drag-over' : ''}`}
                        onDragOver={(event) => {
                          if (fieldDrag?.sourceIndex !== sourceIndex) return;
                          event.preventDefault();
                          setFieldInsertDragOver(null);
                          setFieldGroupDragOver({ sourceIndex });
                        }}
                        onDrop={(event) => {
                          if (fieldDrag?.sourceIndex !== sourceIndex) return;
                          event.preventDefault();
                          const draggedField = source.fields[fieldDrag.fieldIndex];
                          if (draggedField) assignFieldToGroup(sourceIndex, draggedField.id);
                          setFieldDrag(null);
                          setFieldDragOver(null);
                          setFieldInsertDragOver(null);
                          setFieldGroupDragOver(null);
                        }}
                      >
                        <div className="data-source-field-heading"><span /><span>PK</span><span>Fields without dimensions</span><span>Type</span><span className="data-source-field-meaning-heading">Meaning</span><span>Unit</span><span>Actions</span></div>
                        {source.fields.length === 0 ? <span className="empty-option">No fields in this data source.</span> : null}
                        {source.fields.length > 0 && groupedFieldIds.size === source.fields.length ? <span className="data-source-ungroup-drop-hint">Drag a field here to remove it from a dimensioned set.</span> : null}
                        {source.fields.flatMap((field, fieldIndex) => {
                          const groupsAtPosition = source.fieldGroups.filter((group) => group.position === fieldIndex);
                          const isUngrouped = !groupedFieldIds.has(field.id);
                          return [
                            ...groupsAtPosition.flatMap((group) => [
                              renderInsertControls(fieldIndex, undefined, `before-group-${group.id}`, true, true, group.id),
                              renderFieldGroup(group)
                            ]),
                            ...(isUngrouped ? [
                              renderInsertControls(fieldIndex, undefined, `top-insert-${field.id}`, groupsAtPosition.length > 0 || followsFieldGroup(fieldIndex)),
                              renderFieldRow(field, fieldIndex)
                            ] : [])
                          ];
                        })}
                        {source.fieldGroups.filter((group) => group.position === source.fields.length).flatMap((group) => [
                          renderInsertControls(source.fields.length, undefined, `before-final-group-${group.id}`, true, true, group.id),
                          renderFieldGroup(group)
                        ])}
                        {renderInsertControls(source.fields.length, undefined, `final-insert-${source.id}`, true)}
                        {sourceRelations.some((relation) => relation.cardinality === 'oneToOne' || relationPrincipalId(relation, config.dataSources) === source.id) ? <div className="table-principal-relations" role="group" aria-label={`Joins for ${source.name || 'this table'}`}>
                          {sourceRelations.filter((relation) => relation.cardinality === 'oneToOne' || relationPrincipalId(relation, config.dataSources) === source.id).map((relation) => {
                            const otherId = relation.sourceDataSourceId === source.id ? relation.targetDataSourceId : relation.sourceDataSourceId;
                            const otherName = config.dataSources.find((entry) => entry.id === otherId)?.name || 'Untitled table';
                            const cardinality = relation.cardinality === 'oneToOne' ? '1:1' : relation.cardinality === 'manyToMany' ? 'N:N' : '1:N';
                            const editorOpen = sourceRelationEditorOpen && relationEditor?.anchor === 'tableLink' && relationEditor.relationId === relation.id;
                            return <div className="table-principal-relation" key={relation.id}>
                              {relation.cardinality !== 'oneToOne' ? <button className="secondary-action tiny relation-expand-toggle" type="button" aria-label={`${relation.principalFieldExpanded ? 'Collapse' : 'Expand'} field for join with ${otherName}`} aria-expanded={Boolean(relation.principalFieldExpanded)} onClick={() => {
                                setRelationEditor(null);
                                onConfigChange(setPrincipalFieldExpanded(config, relation.id, !relation.principalFieldExpanded));
                              }}><ChevronDown size={12} className={relation.principalFieldExpanded ? 'is-expanded' : ''} />{relation.principalFieldExpanded ? 'Collapse field' : 'Expand field'}</button> : null}
                              <button className="relation-field-badge" type="button" aria-label={`Edit relationship with ${otherName}`} aria-haspopup="dialog" aria-expanded={editorOpen} onClick={() => editTableRelation(relation.id, source.id, 'tableLink')}>Edit Link</button>
                              <span>to <strong>{otherName}</strong> · {cardinality} · {relation.cardinality === 'oneToMany' ? 'One side' : relationPrincipalId(relation, config.dataSources) === source.id ? 'Principal' : 'Secondary'}</span>
                              {editorOpen ? renderRelationEditor('table-link-relation-popover') : null}
                            </div>;
                          })}
                        </div> : null}
                        <div className="field-final-actions">
                          <button className="secondary-action tiny data-source-add-field" type="button" onClick={() => addField(sourceIndex)}><Plus size={12} /> Add field</button>
                          <button className="secondary-action tiny" type="button" onClick={() => addFieldGroup(sourceIndex, source.fields.length)}><Plus size={12} /> Add field group</button>
                          <div className="table-relation-add-control">
                            <button
                              className="secondary-action tiny"
                              type="button"
                              disabled={config.dataSources.length < 2}
                              title={config.dataSources.length < 2 ? 'Add another table before creating a relationship' : 'Add a relationship involving this table'}
                              onClick={() => setRelationEditor((current) => current?.sourceDataSourceId === source.id && current.anchor === 'table' ? null : {
                                sourceDataSourceId: source.id,
                                targetDataSourceId: config.dataSources.find((entry) => entry.id !== source.id)?.id ?? '',
                                cardinality: 'oneToMany',
                                direction: 'one',
                                anchor: 'table'
                              })}
                            ><Link2 size={11} /> Add relationship</button>
                            {sourceRelationEditorOpen && relationEditor?.anchor === 'table' ? renderRelationEditor('table-relation-popover') : null}
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </section>;
              };
              const renderDataSourceGroup = (group: DataLibraryGroup) => {
                const groupItems = config.dataSources
                  .map((source, sourceIndex) => ({ source, sourceIndex }))
                  .filter(({ source }) => group.itemIds.includes(source.id));
                const expanded = expandedSourceGroupIds.includes(group.id);
                const groupDragPosition = libraryGroupDragOver?.kind === 'source' && libraryGroupDragOver.groupId === group.id
                  ? libraryGroupDragOver.position
                  : undefined;
                const groupIsDragTarget = libraryGroupDragOver?.kind === 'source' && libraryGroupDragOver.groupId === group.id;
                const sourceGroupDropPosition = (element: HTMLDivElement, clientY: number): DropPosition | undefined => {
                  const rect = element.getBoundingClientRect();
                  const edgeSize = Math.min(28, Math.max(10, rect.height * 0.2));
                  if (clientY < rect.top + edgeSize) return 'before';
                  if (clientY > rect.bottom - edgeSize) return 'after';
                  return undefined;
                };
                return <div
                  className={`library-group is-source ${groupIsDragTarget ? groupDragPosition ? `is-drag-over-${groupDragPosition}` : 'is-drag-over' : ''}`}
                  key={group.id}
                  onDragOver={(event) => {
                    if (sourceDragIndex === null && libraryGroupDrag?.kind !== 'source') return;
                    event.preventDefault();
                    event.stopPropagation();
                    event.dataTransfer.dropEffect = 'move';
                    const rect = event.currentTarget.getBoundingClientRect();
                    const position = libraryGroupDrag?.kind === 'source'
                      ? event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
                      : sourceGroupDropPosition(event.currentTarget, event.clientY);
                    setSourceDragOver(null);
                    setLibraryItemDragOver(null);
                    setLibraryInsertDragOver(null);
                    setLibraryGroupDragOver({ kind: 'source', groupId: group.id, position });
                    if (sourceDragIndex !== null && !position) setExpandedSourceGroupIds((current) => [...new Set([...current, group.id])]);
                  }}
                  onDrop={(event) => {
                    if (sourceDragIndex === null && libraryGroupDrag?.kind !== 'source') return;
                    event.preventDefault();
                    event.stopPropagation();
                    const rect = event.currentTarget.getBoundingClientRect();
                    const position = libraryGroupDrag?.kind === 'source'
                      ? event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
                      : sourceGroupDropPosition(event.currentTarget, event.clientY);
                    if (libraryGroupDrag?.kind === 'source') {
                      moveLibraryGroup('source', { type: 'group', groupId: group.id, position: position ?? 'before' });
                    } else if (position === 'before') {
                      moveDataSource(group.position, 'before', undefined, true, group.category);
                    } else if (position === 'after') {
                      moveDataSource(group.position, 'before', undefined, false, group.category);
                    } else {
                      const dragged = config.dataSources[sourceDragIndex!];
                      if (dragged) assignLibraryItemToGroup('source', dragged.id, group.id);
                    }
                    setSourceDragIndex(null);
                    setSourceDragOver(null);
                    clearLibraryDrag();
                  }}
                >
                  {renderLibraryGroupHeading('source', group, expanded, 'table', () => setExpandedSourceGroupIds((current) => expanded ? current.filter((id) => id !== group.id) : [...current, group.id]))}
                  {expanded ? <div className="library-group-body">
                    {groupItems.length === 0 ? <span className="library-group-drop-hint"><GripVertical size={12} aria-hidden="true" /> Drag source tables here</span> : null}
                    {groupItems.flatMap(({ source, sourceIndex }) => [
                      renderLibraryInsertActions('source', sourceIndex, `insert-group-source-${source.id}`, group.id),
                      renderDataSourceItem(source, sourceIndex, group.id)
                    ])}
                    <div className="library-final-actions">
                      <button className="secondary-action tiny library-group-add-item" type="button" onClick={() => addDataSource(config.dataSources.length, group.id)}><Plus size={11} /> Add source table</button>
                      <button className="secondary-action tiny" type="button" onClick={() => addLibraryGroup('source', group.position)}><Plus size={11} /> Add group</button>
                    </div>
                  </div> : null}
                </div>;
              };
              return tableSourceCategories.map((category) => <section
                className={`table-source-category ${sourceCategoryDragOver === category ? 'is-category-drag-over' : ''}`}
                key={category}
                onDragOver={(event) => {
                  if (libraryItemDrag?.kind !== 'source' && libraryGroupDrag?.kind !== 'source') return;
                  event.preventDefault();
                  event.stopPropagation();
                  event.dataTransfer.dropEffect = 'move';
                  setSourceCategoryDragOver(category);
                  setSourceDragOver(null);
                  setLibraryItemDragOver(null);
                  setLibraryGroupDragOver(null);
                  setLibraryInsertDragOver(null);
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setSourceCategoryDragOver(undefined);
                }}
                onDrop={(event) => {
                  if (libraryItemDrag?.kind !== 'source' && libraryGroupDrag?.kind !== 'source') return;
                  event.preventDefault();
                  event.stopPropagation();
                  if (libraryGroupDrag?.kind === 'source') moveLibraryGroup('source', { type: 'end' }, category);
                  else moveLibraryItem('source', config.dataSources.length, 'before', undefined, false, category);
                  setCollapsedSourceCategories((current) => current.filter((entry) => entry !== category));
                  setSourceDragIndex(null);
                  setSourceDragOver(null);
                  clearLibraryDrag();
                }}
              >
                <button className="table-source-category-heading" type="button" title="Drag a table or group here to change its category" aria-expanded={!collapsedSourceCategories.includes(category)} onClick={() => setCollapsedSourceCategories((current) => current.includes(category) ? current.filter((entry) => entry !== category) : [...current, category])}><ChevronDown size={15} className={collapsedSourceCategories.includes(category) ? '' : 'is-expanded'} /><strong>{category}</strong></button>
                {!collapsedSourceCategories.includes(category) ? <div className="table-source-category-content">
                {config.dataSources.flatMap((source, sourceIndex) => {
                  const groupsAtPosition = config.dataSourceGroups.filter((group) => group.position === sourceIndex && (group.category ?? 'Preprocessed Constants') === category);
                  const isUngrouped = !groupedDataSourceIds.has(source.id) && (source.category ?? 'Preprocessed Constants') === category;
                  return [
                    ...groupsAtPosition.flatMap((group) => [
                      renderLibraryInsertActions('source', sourceIndex, `before-source-group-${group.id}`, undefined, true, group.id),
                      renderDataSourceGroup(group)
                    ]),
                    ...(isUngrouped ? [
                      ...(groupsAtPosition.length > 0
                        ? [renderLibraryInsertActions('source', sourceIndex, `after-source-groups-${source.id}`, undefined, false)]
                        : [renderLibraryInsertActions('source', sourceIndex, `insert-source-${source.id}`)]),
                      renderDataSourceItem(source, sourceIndex)
                    ] : [])
                  ];
                })}
                {config.dataSourceGroups.filter((group) => group.position === config.dataSources.length && (group.category ?? 'Preprocessed Constants') === category).flatMap((group) => [
                  renderLibraryInsertActions('source', config.dataSources.length, `before-final-source-group-${group.id}`, undefined, true, group.id),
                  renderDataSourceGroup(group)
                ])}
                {config.dataSources.length > 0 || config.dataSourceGroups.length > 0
                  ? renderLibraryInsertActions('source', config.dataSources.length, `after-final-source-groups-${category}`, undefined, false, undefined, category)
                  : null}
                <div className="library-final-actions">
                  <button className="secondary-action tiny" type="button" onClick={() => addDataSource(config.dataSources.length, undefined, true, category)}><Plus size={11} /> Add source table</button>
                  <button className="secondary-action tiny" type="button" onClick={() => addLibraryGroup('source', config.dataSources.length, undefined, category)}><Plus size={11} /> Add group</button>
                </div>
              </div> : null}
              </section>);
            })()}
            </div> : null}
          </div>
        </div>,
        document.body
      ) : null}
      {fieldDetailsField ? <FieldDetailsDialog
        key={`${fieldDetailsSource!.id}:${fieldDetailsField.id}`}
        config={config}
        table={fieldDetailsSource!}
        onEditLibrarySource={(target) => { closeFieldDetails(); onEditLibrarySource(target); }}
        field={fieldDetailsField}
        enumEditor={renderLookupEnumOptions(fieldDetailsField.options, fieldDetailsField.name || 'Field',
          (options) => updateField(fieldDetailsSourceIndex, fieldDetailsFieldIndex, { options }), fieldDetailsField.enumId,
          (enumId) => { const definition = config.valueEnums.find((entry) => entry.id === enumId); updateField(fieldDetailsSourceIndex, fieldDetailsFieldIndex, { enumId, ...(definition ? { options: [...definition.options] } : {}) }); })}
        defaultLatex={fieldDetailsField.preferredLatex || sourceFieldDefaultLatex(fieldDetailsField, sourceTableUnitLatex(config.spatialScaleDefinitions, fieldDetailsSource), fieldDetailsGroup?.dimensions)}
        onChange={(partial) => updateField(fieldDetailsSourceIndex, fieldDetailsFieldIndex, partial)}
        onChangeGlobally={(latex, reportProgress) => changeFieldLatexGlobally(fieldDetailsSourceIndex, fieldDetailsFieldIndex, latex, reportProgress)}
        onClose={closeFieldDetails}
      /> : null}
      {fieldMoveMenu ? (() => {
        const moveSource = config.dataSources.find((entry) => entry.id === fieldMoveMenu.sourceDataSourceId);
        const moveField = moveSource?.fields.find((entry) => entry.id === fieldMoveMenu.fieldId);
        if (!moveSource || !moveField) return null;
        const sourceHasRelations = config.tableRelations.some(
          (relation) => relation.sourceDataSourceId === moveSource.id || relation.targetDataSourceId === moveSource.id
        );
        const primaryKeyIsLocked = moveSource.primaryKeyFieldId === moveField.id && sourceHasRelations;
        const separated = separatedTransferFields(config, moveSource.id, moveField.id);
        const targets = config.dataSources.filter(
          (entry) => canMoveTableField(config, moveSource.id, moveField.id, entry.id)
        );
        const citedCount = config.kpis.reduce((count, kpi) => count + effectiveKpiSources(kpi).filter(
          (item) => item.type === 'dataField' && item.dataSourceId === moveSource.id && item.fieldId === moveField.id
        ).length, 0);
        return createPortal(
          <div
            className="popup-surface data-source-field-move-menu"
            role="menu"
            aria-label={`Move ${moveField.name || 'field'} to another table`}
            style={{ top: fieldMoveMenu.top, left: fieldMoveMenu.left }}
          >
            <div className="data-source-field-move-heading">
              <strong>Move field to table</strong>
              <span>{moveField.name || 'Untitled field'} · {sourceUnitDisplay(config, moveSource) || 'No spatial unit'}</span>
            </div>
            {primaryKeyIsLocked
              ? <span className="data-source-field-move-empty">Remove this primary key’s relationships before moving it.</span>
              : targets.length
                ? <div className="data-source-field-move-targets">{targets.map((target) => <button
                    type="button"
                    role="menuitem"
                    key={target.id}
                    onClick={() => moveFieldToTable(moveSource.id, moveField.id, target.id)}
                  ><Table2 size={12} aria-hidden="true" /><span>{target.name || 'Untitled table'}</span><small>{target.fields.length} {target.fields.length === 1 ? 'field' : 'fields'}</small></button>)}</div>
                : <span className="data-source-field-move-empty">No other table has the same spatial unit.</span>}
            {separated.grouping > 0 && <small className="data-source-field-move-note">Reselect the grouping field for {separated.grouping === 1 ? 'one transfer' : `${separated.grouping} transfers`}.</small>}
            {separated.conditions > 0 && <small className="data-source-field-move-note">Reconnect the affected fields in {separated.conditions === 1 ? 'one transfer filter' : `${separated.conditions} transfer filters`} after this move.</small>}
            {separated.pointHints > 0 && <small className="data-source-field-move-note">Reselect the point matching fields for {separated.pointHints === 1 ? 'one transfer' : `${separated.pointHints} transfers`} after this move.</small>}
            {!separated.grouping && !separated.conditions && !separated.pointHints && <small className="data-source-field-move-note">{citedCount
              ? `${citedCount} KPI source ${citedCount === 1 ? 'reference' : 'references'} will follow this field. LaTeX and formulas stay unchanged.`
              : 'The field will be appended to the selected table.'}</small>}
          </div>,
          document.body
        );
      })() : null}
      {supportTarget ? (() => {
        const index = config.dataSources.findIndex((source) => source.id === supportTarget.dataSourceId);
        const source = config.dataSources[index];
        if (!source) return null;
        return <KpiSupportDialog config={config} target={supportTarget} onClose={() => setSupportTarget(undefined)}>
          <div className="library-detail-properties">
            <label className="field"><span>Name</span><input aria-label="Table name" value={source.name} onChange={(event) => updateDataSource(index, { name: event.target.value })} /></label>
            <label className="field"><span>Spatial unit</span><select aria-label="Spatial unit" value={source.spatialUnit} onChange={(event) => updateDataSource(index, { spatialUnit: event.target.value as DataSource['spatialUnit'] })}><option value="">No spatial unit</option>{configuredSpatialUnits(config).map((unit) => <option key={unit} value={unit}>{unit}</option>)}</select></label>
            {source.spatialUnit === config.spatialScaleDefinitions.link.name ? <label className="field"><span>Link network</span><LinkNetworkSelect label="Table link network" value={source.linkNetwork} onChange={(linkNetwork) => updateDataSource(index, { linkNetwork })} /></label> : null}
            {!source.spatialUnit ? <label className="field"><span>Unit (LaTeX subscript)</span><CustomTableUnitInput source={source} onRename={customUnitRename.rename} busy={customUnitRename.busyIds.includes(source.id)} />{customUnitRename.error ? <small role="alert">{customUnitRename.error}</small> : null}</label> : null}
            <label className="field full-width"><span>Description</span><textarea rows={2} aria-label="Table description" value={source.description ?? ''} onChange={(event) => updateDataSource(index, { description: event.target.value })} /></label>
            <section className={`field-flag-card flag-unavailable full-width ${source.potentiallyUnavailable ? 'is-enabled' : ''}`}>
              <label className="field-flag-toggle"><AlertTriangle size={14} aria-hidden="true" /><strong>Potentially Unavailable</strong>
                <input type="checkbox" role="switch" aria-label={`Table potentially unavailable for ${source.name || 'untitled table'}`} checked={Boolean(source.potentiallyUnavailable)} onChange={(event) => updateDataSource(index, { potentiallyUnavailable: event.target.checked })} />
              </label>
              <label className="field"><span>Availability note</span><textarea rows={2} aria-label="Table availability note" placeholder="Availability gaps or limitations…" value={source.potentiallyUnavailableNote ?? ''} onChange={(event) => updateDataSource(index, { potentiallyUnavailableNote: event.target.value })} /></label>
            </section>
          </div>
          <div className="library-detail-links">{source.fields.map((field) => <button type="button" className="secondary-action tiny" key={field.id} onClick={() => { setSupportTarget(undefined); setFieldDetailsEditor({ dataSourceId: source.id, fieldId: field.id }); }}>{field.name || 'Untitled field'}</button>)}</div>
        </KpiSupportDialog>;
      })() : null}
      {groupDetailsEditor ? (() => {
        const index = config.dataSources.findIndex((source) => source.id === groupDetailsEditor.dataSourceId);
        const source = config.dataSources[index];
        const group = source?.fieldGroups.find((entry) => entry.id === groupDetailsEditor.groupId);
        if (!group) return null;
        return <KpiSupportDialog config={config} target={{ dataSourceId: source.id }} heading="Field group" showSupport={false} onClose={() => setGroupDetailsEditor(undefined)}>
          {group.dimensions.map((dimension) => <div className="library-detail-dimension" key={dimension.id}>
            <label className="field"><span>Dimension name</span><input aria-label="Dimension name" value={dimension.name} onChange={(event) => updateFieldGroupDimension(index, group.id, dimension.id, { name: event.target.value })} /></label>
            {linkedDomainDefinition(config, dimension.enumId) ? <span>Global domain: {linkedDomainDefinition(config, dimension.enumId)!.name}<ViewDomainButton domainId={dimension.enumId!} domainName={dimension.name} onView={(domainId) => { setGroupDetailsEditor(undefined); onEditLibrarySource({ kind: 'domain', domainId }); }} /></span> : <EnumOptionEditor options={dimension.options} label={`${dimension.name || 'dimension'} dimension`} onChange={(options) => updateFieldGroupDimension(index, group.id, dimension.id, { options })} />}
            <button type="button" className="mini-icon-button danger" aria-label={`Delete ${dimension.name || 'dimension'}`} onClick={() => removeFieldGroupDimension(index, group.id, dimension.id)}><Trash2 size={12} /></button>
          </div>)}
          <div className="library-detail-links"><button className="secondary-action tiny" type="button" onClick={() => addFieldGroupDimension(index, group.id)}><Plus size={11} />Add custom dimension</button>
          <select aria-label="Add global domain" value="" onChange={(event) => { if (event.target.value) addFieldGroupEnumDimension(index, group.id, event.target.value); }}><option value="">Add global domain…</option>{config.valueEnums.map((domain) => <option key={domain.id} value={domain.id}>{domain.name}</option>)}</select></div>
          <div className="library-detail-links">{source.fields.filter((field) => group.fieldIds.includes(field.id)).map((field) => <button type="button" className="secondary-action tiny" key={field.id} onClick={() => { setGroupDetailsEditor(undefined); setFieldDetailsEditor({ dataSourceId: source.id, fieldId: field.id }); }}>{field.name || 'Untitled field'}</button>)}</div>
        </KpiSupportDialog>;
      })() : null}
      {diagramOpen ? createPortal(<TableDiagram config={config} renderFieldSummary={(table, field) => <FieldFormulaSummary config={config} table={table} field={field} showFormulas={false} />} onViewSupport={(target) => { if (target.fieldId !== undefined) setFieldDetailsEditor({ dataSourceId: target.dataSourceId, fieldId: target.fieldId }); else setSupportTarget(target); }} onClose={() => setDiagramOpen(false)} />, document.body) : null}
    </div>
  );
}

function KpiSourceGroupedSummary({
  config,
  kpi,
  onSourceClick,
  highlightedSourceId
}: {
  config: KpiPoolConfig;
  kpi: KpiMetric;
  onSourceClick: (sourceId: string) => void;
  highlightedSourceId?: string;
}) {
  const dataGroups = selectedDataSourceGroups(config, kpi);
  const categories = tableSourceCategories.map((category) => {
    const groups = new Map<string, { name: string; tables: typeof dataGroups }>();
    for (const table of dataGroups) {
      const group = config.dataSourceGroups.find((entry) => entry.itemIds.includes(table.dataSource.id));
      if ((group?.category ?? table.dataSource.category ?? 'Preprocessed Constants') !== category) continue;
      const key = group?.id ?? '';
      if (!groups.has(key)) groups.set(key, { name: group?.name.trim() ?? '', tables: [] });
      groups.get(key)!.tables.push(table);
    }
    return { category, groups: [...groups.entries()] };
  }).filter(({ groups }) => groups.length > 0);
  const prerequisiteKpis = kpi.sources.flatMap((source) =>
    source.type === 'kpi' ? [{ source, kpi: config.kpis.find((entry) => entry.id === source.kpiId) }] : []
  );
  const customSources = kpi.sources.filter((source) => source.type === 'custom');
  const lookupSources = kpi.sources.flatMap((source) => source.type === 'lookup'
    ? [{ source, lookup: config.lookups.find((lookup) => lookup.id === source.lookupId) }]
    : []
  );
  const variableSources = kpi.sources.flatMap((source) => source.type === 'variable'
    ? [{ source, variable: config.variables.find((variable) => variable.id === source.variableId) }]
    : []
  );
  const sourceSummaryItemClassName = (sourceId: string) =>
    `source-summary-item${highlightedSourceId === sourceId ? ' is-kpi-source-highlighted' : ''}`;

  return (
    <span className="kpi-source-summary">
      {categories.map(({ category, groups }) => (
        <span className="source-summary-category" key={category}>
          <span className="source-summary-category-heading">{category}</span>
          {groups.map(([groupId, { name, tables }]) => (
            <span className={`source-summary-table-group${name ? ' is-named' : ''}`} key={groupId}>
              {name ? <span className="source-summary-table-group-heading">{name}</span> : null}
              {tables.map(({ dataSource, items }) => (
                <span className="source-summary-group" key={dataSource.id}>
                  <span className="source-summary-heading">
                    <Table2 size={12} aria-hidden="true" />
                    <SourceTableName config={config} source={dataSource} showMetadata />
                    <TableAvailabilityFlag table={dataSource} compact />
                  </span>
                  <span className="source-summary-items">{items.map(({ source, field }) => {
                    const dimensionLabel = sourceDimensionLabel(config, source);
                    const transfer = source.transfer && !sourceTransferIssue(config, source) ? source.transfer : undefined;
                    const operator = transfer?.operator && operatorById.get(transfer.operator);
                    return <span key={source.id} data-kpi-source-id={source.id} title={sourceItemTooltip(config, source)}
                      className={`${sourceSummaryItemClassName(source.id)} is-data-field flag-tone-${fieldFlagTone(field)}${transfer ? ' has-transfer' : ''}`}
                      onClick={(event) => { event.stopPropagation(); onSourceClick(source.id); }}>
                      <span className="source-summary-field-line">
                        <span className="source-summary-field-name">{field.name}</span>
                        {source.isTransferWeight ? <span className="source-summary-dimension-badge">Weight</span> : null}
                        {source.isTransferBy ? <span className="source-summary-dimension-badge">By</span> : null}
                        {source.isTransferFilter ? <span className="source-summary-dimension-badge">Filter</span> : null}
                        {source.isTransferPointHint ? <span className="source-summary-dimension-badge">Match</span> : null}
                        <SourceStatusBadge status={fieldStatus(field)} compact /><FieldFlags field={field} compact />
                        {source.scenarioSlot !== undefined ? <span className="source-summary-dimension-badge">{kpi.scenarioNames[source.scenarioSlot]}</span> : null}
                        {dimensionLabel ? <span className="source-summary-dimension-badge">by {dimensionLabel}</span> : null}
                      </span>
                      {transfer && operator ? <span className="source-transfer-destination" title={transferLengthSummary(operator, transfer) || undefined}>
                        <TransferBadges operator={operator} />{' '}
                        <span>→ <NetworkBadge network={transfer.targetNetwork} /> {config.spatialScaleDefinitions.link.name}</span>
                      </span> : null}
                    </span>;
                  })}</span>
                </span>
              ))}
            </span>
          ))}
        </span>
      ))}
      {prerequisiteKpis.length ? (
        <span className="source-summary-group">
          <span className="source-summary-heading"><Gauge size={12} aria-hidden="true" /><span>Prerequisite KPIs</span></span>
          <span className="source-summary-items">{prerequisiteKpis.map(({ source, kpi: prerequisite }) => {
            const dimensionLabel = prerequisite?.dimensions.map((dimension) => dimension.name.trim()).filter(Boolean).join(', ') ?? '';
            return <span className={sourceSummaryItemClassName(source.id)} data-kpi-source-id={source.id} key={source.id} title={sourceItemTooltip(config, source)} onClick={(event) => { event.stopPropagation(); onSourceClick(source.id); }}>{prerequisite?.name ?? 'Missing KPI'}<SourceStatusBadge status={sourceStatus(config, [source])} compact />{source.scenarioSlot !== undefined ? <span className="source-summary-dimension-badge">{kpi.scenarioNames[source.scenarioSlot]}</span> : null}{dimensionLabel ? <> <span className="source-summary-dimension-badge">by {dimensionLabel}</span></> : null}</span>;
          })}</span>
        </span>
      ) : null}
      {lookupSources.length ? (
        <span className="source-summary-group">
          <span className="source-summary-heading"><BookOpen size={12} aria-hidden="true" /><span>Lookups</span></span>
          <span className="source-summary-items">{lookupSources.map(({ source, lookup }) => <span className={sourceSummaryItemClassName(source.id)} data-kpi-source-id={source.id} key={source.id} title={sourceItemTooltip(config, source)} onClick={(event) => { event.stopPropagation(); onSourceClick(source.id); }}>{lookup?.outputName ?? 'Missing lookup'}</span>)}</span>
        </span>
      ) : null}
      {variableSources.length ? (
        <span className="source-summary-group">
          <span className="source-summary-heading"><VariableIcon size={12} aria-hidden="true" /><span>Constants</span></span>
          <span className="source-summary-items">{variableSources.map(({ source, variable }) => <span className={sourceSummaryItemClassName(source.id)} data-kpi-source-id={source.id} key={source.id} title={sourceItemTooltip(config, source)} onClick={(event) => { event.stopPropagation(); onSourceClick(source.id); }}>{variable?.name ?? 'Missing constant'}</span>)}</span>
        </span>
      ) : null}
      {customSources.length ? (
        <span className="source-summary-group">
          <span className="source-summary-heading"><Pencil size={12} aria-hidden="true" /><span>Custom sources</span></span>
          <span className="source-summary-items">{customSources.map((source) => <span className={sourceSummaryItemClassName(source.id)} data-kpi-source-id={source.id} key={source.id} onClick={(event) => { event.stopPropagation(); onSourceClick(source.id); }}>{source.name}</span>)}</span>
        </span>
      ) : null}
    </span>
  );
}

const isLatexIdentifierCharacter = (value: string | undefined) => Boolean(value && /[\p{L}\p{N}]/u.test(value));

const hasLatexReplacementBoundaries = (expression: string, token: string, index: number) => {
  const previous = index > 0 ? expression[index - 1] : undefined;
  const nextIndex = index + token.length;
  const next = nextIndex < expression.length ? expression[nextIndex] : undefined;
  return !(isLatexIdentifierCharacter(token[0]) && isLatexIdentifierCharacter(previous)) &&
    !(isLatexIdentifierCharacter(token[token.length - 1]) && isLatexIdentifierCharacter(next));
};

const replaceLatexOccurrences = (
  expression: string,
  previousToken: string,
  nextToken: string,
  requiresFollowingParenthesis = false
) => {
  if (!previousToken.trim() || previousToken === nextToken || !expression.includes(previousToken)) return expression;
  let searchIndex = 0;
  let cursor = 0;
  let updated = '';
  while (searchIndex < expression.length) {
    const matchIndex = expression.indexOf(previousToken, searchIndex);
    if (matchIndex < 0) break;
    const hasBoundaries = hasLatexReplacementBoundaries(expression, previousToken, matchIndex);
    const followedByParenthesis = !requiresFollowingParenthesis || /^\s*\(/.test(expression.slice(matchIndex + previousToken.length));
    if (!hasBoundaries || !followedByParenthesis) {
      searchIndex = matchIndex + 1;
      continue;
    }
    updated += expression.slice(cursor, matchIndex);
    updated += nextToken;
    cursor = matchIndex + previousToken.length;
    searchIndex = cursor;
  }
  return cursor ? `${updated}${expression.slice(cursor)}` : expression;
};

type KpiSourceFormulaUpdates = Pick<KpiMetric, 'description' | 'spatialScales'> & Partial<Pick<KpiMetric, 'scenarioNames' | 'displayTransfer'>>;

const replaceKpiSourceLatex = (
  kpi: KpiMetric,
  source: KpiSourceItem,
  previousLatex: string,
  nextLatex: string
): KpiSourceFormulaUpdates => {
  const previousLookupParenthesis = source.type === 'lookup' ? previousLatex.indexOf('(') : -1;
  const nextLookupParenthesis = source.type === 'lookup' ? nextLatex.indexOf('(') : -1;
  const previousToken = previousLookupParenthesis > 0
    ? previousLatex.slice(0, previousLookupParenthesis).trimEnd()
    : previousLatex;
  const nextToken = previousLookupParenthesis > 0
    ? (nextLookupParenthesis > 0 ? nextLatex.slice(0, nextLookupParenthesis).trimEnd() : nextLatex.trim())
    : nextLatex;
  const replaceExpression = previousLookupParenthesis > 0
    ? (expression: string) => replaceLatexOccurrences(expression, previousToken, nextToken, true)
    : kpiSymbolReplacer(kpi, previousToken, nextToken);
  const description = {
    ...kpi.description,
    formulas: kpi.description.formulas.map((group) => ({
      ...group,
      items: group.items.map((formulaItem) => {
        const leftExpression = replaceExpression(formulaItem.leftExpression);
        const rightExpression = replaceExpression(formulaItem.rightExpression);
        return {
          ...formulaItem,
          leftExpression,
          rightExpression,
          formula: leftExpression ? `${leftExpression} = ${rightExpression}` : rightExpression,
          terms: formulaItem.terms.map((term) => ({ ...term, term: replaceExpression(term.term) }))
        };
      })
    }))
  };
  const spatialScales = Object.fromEntries(spatialScaleKeys.map((scale) => {
    const scaleValue = kpi.spatialScales[scale];
    const rightExpression = replaceExpression(scaleValue.rightExpression);
    return [scale, {
      ...scaleValue,
      ...(scaleValue.areaTransfer ? { areaTransfer: mapTransferExpressions(scaleValue.areaTransfer, replaceExpression) } : {}),
      leftExpression: '',
      rightExpression,
      formula: rightExpression
    }];
  })) as KpiMetric['spatialScales'];
  return { description, spatialScales, displayTransfer: mapTransferExpressions(kpi.displayTransfer, replaceExpression) };
};

function SourceFieldQuickPicker({ config, sources, fieldOwner, onToggle, tableFilter }: {
  config: KpiPoolConfig;
  sources: KpiSourceItem[];
  fieldOwner?: { dataSourceId: string; fieldId: string };
  onToggle: (dataSourceId: string, fieldId: string) => void;
  tableFilter?: { selected: string[]; onToggle: (tableId: string) => void };
}) {
  const listId = useId();
  const anchorRef = useRef<HTMLLabelElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const options = config.dataSources.flatMap<{ table: DataSource; field?: DataSourceField; label: string; category: string }>((table) => {
    const tableLabel = groupedDataSourceLabel(config, table);
    const category = config.dataSourceGroups.find((group) => group.itemIds.includes(table.id))?.category ?? table.category ?? 'Preprocessed Constants';
    const fields = table.fields.flatMap((field) => {
      if (fieldOwner?.dataSourceId === table.id && fieldOwner.fieldId === field.id) return [];
      const label = dimensionedSourceLabel(field.name, fieldGroupDimensionLabel(table.fieldGroups.find((group) => group.fieldIds.includes(field.id))));
      const search = normalize(`${label} ${tableLabel} ${category}`);
      return words.every((word) => search.includes(word)) ? [{ table, field, label, category }] : [];
    });
    return [...(tableFilter && words.every((word) => normalize(`${tableLabel} ${category}`).includes(word))
      ? [{ table, label: `Entire table: ${table.name}`, category }] : []), ...fields];
  });
  const active = Math.min(activeIndex, options.length - 1);
  const choose = ({ table, field }: typeof options[number]) => field ? onToggle(table.id, field.id) : tableFilter?.onToggle(table.id);
  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    const option = list?.children[active] as HTMLElement | undefined;
    if (!list || !option) return;
    if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
    else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
  }, [open, active, query]);
  return <div className="source-table-quick-picker" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
  }}>
    <label className="source-table-quick-input" ref={anchorRef}>
      <Search size={13} aria-hidden="true" />
      <input role="combobox" aria-label={tableFilter ? 'Find source field or table' : 'Find source field'} aria-autocomplete="list" aria-expanded={open}
        aria-controls={open ? listId : undefined} aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        placeholder={tableFilter ? 'Find a field or entire table…' : 'Find a field across all tables…'} value={query}
        onFocus={() => { setOpen(true); setActiveIndex(0); }} onClick={() => setOpen(true)}
        onChange={(event) => { setQuery(event.target.value); setActiveIndex(0); setOpen(true); }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); setQuery(''); }
          else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault(); setOpen(true);
            setActiveIndex(!open ? 0 : Math.max(0, Math.min(options.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1))));
          } else if (event.key === 'Enter' && open) { event.preventDefault(); if (options[active]) choose(options[active]); }
        }} />
      <ChevronDown size={12} aria-hidden="true" />
    </label>
    {open ? <FloatingOptionList anchorRef={anchorRef} listRef={listRef} maxHeight={210} className="source-table-quick-options" role="listbox" aria-label={tableFilter ? 'Source fields and tables' : 'Source fields'} aria-multiselectable="true" id={listId}>
      {options.length ? options.map((option, index) => {
        const selected = option.field ? sources.some((source) => source.type === 'dataField' && source.dataSourceId === option.table.id && source.fieldId === option.field?.id) : tableFilter?.selected.includes(option.table.id);
        return <div role="option" id={`${listId}-${index}`} aria-selected={Boolean(selected)} key={JSON.stringify([option.table.id, option.field?.id ?? null])}
          className={index === active ? 'is-active' : ''} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(option)}>
          <span className={`source-field-quick-check ${selected ? 'is-selected' : ''}`} aria-hidden="true">{selected ? <Check size={12} /> : null}</span>
          <span><strong>{option.label}<FieldFlags field={option.field} compact /></strong><small><GroupedDataSourceDisplay config={config} source={option.table} /> · {option.category}{!option.field ? ' · Any field' : ''}</small></span>
        </div>;
      }) : <div className="empty-option" role="status">{tableFilter ? 'No matching fields or tables.' : 'No matching fields.'}</div>}
    </FloatingOptionList> : null}
  </div>;
}

function SourceHeaderFilter({ config, filters, onChange }: {
  config: KpiPoolConfig;
  filters: ColumnFilters;
  onChange: (filters: ColumnFilters) => void;
}) {
  const context = useMemo(() => ({ ...createBlankKpi(), sources: filters.sourceItems }), [filters.sourceItems]);
  const count = filters.sourceItems.length + filters.sourceTables.length + filters.sourceFlags.length + Number(Boolean(filters.sourceStatus));
  return <div className="header-control source-header-filter">
    <div className="header-title"><span>Source</span>{count ? <strong>{count}</strong> : null}</div>
    <KpiSourceEditor config={config} kpi={context}
      onChange={(sourceItems) => onChange({ ...filters, sourceItems })}
      onEditLibrarySource={() => {}} onViewKpi={() => {}}
      filterMode={{ status: filters.sourceStatus, onStatusChange: (sourceStatus) => onChange({ ...filters, sourceStatus }), flags: filters.sourceFlags, tables: filters.sourceTables, onTablesChange: (sourceTables) => onChange({ ...filters, sourceTables }), onFlagsChange: (sourceFlags) => onChange({ ...filters, sourceFlags }), onClearSources: () => onChange({ ...filters, sourceItems: [], sourceTables: [] }), onClear: () => onChange({ ...filters, sourceItems: [], sourceTables: [], sourceFlags: [], sourceStatus: '' }) }} />
  </div>;
}

function KpiSourceEditor({
  config,
  kpi,
  onChange,
  onEditLibrarySource,
  onViewKpi,
  transientHighlightedSource,
  openOnTransientHighlight = true,
  compact = false,
  fieldOwner,
  filterMode
}: {
  config: KpiPoolConfig;
  kpi: KpiMetric;
  onChange: (sources: KpiSourceItem[], formulaUpdates?: KpiSourceFormulaUpdates) => void;
  onEditLibrarySource: (target: SourceLibraryEditTarget) => void;
  onViewKpi: (kpiId: string) => void;
  transientHighlightedSource?: FormulaSourceHighlight;
  openOnTransientHighlight?: boolean;
  compact?: boolean;
  fieldOwner?: { dataSourceId: string; fieldId: string };
  filterMode?: { status: SourceStatusFilter; onStatusChange: (status: SourceStatusFilter) => void; flags: SourceFlag[]; tables: string[]; onTablesChange: (tables: string[]) => void; onFlagsChange: (flags: SourceFlag[]) => void; onClearSources: () => void; onClear: () => void };
}) {
  const [open, setOpen] = useState(false);
  const [pickerScope, setPickerScope] = useState(fieldOwner ? `data:${fieldOwner.dataSourceId}` : 'tables');
  const tablesScopeActive = pickerScope === 'tables' || pickerScope.startsWith('data:') || pickerScope.startsWith('data-group:');
  const [collapsedPickerCategories, setCollapsedPickerCategories] = useState<TableSourceCategory[]>([]);
  const [query, setQuery] = useState('');
  const [customName, setCustomName] = useState('');
  const [customLatex, setCustomLatex] = useState('');
  const [expandedPickerGroupKeys, setExpandedPickerGroupKeys] = useState<string[]>([]);
  const [customSourceFocusRequest, setCustomSourceFocusRequest] = useState<{ sourceId: string; requestId: number }>();
  const [popoverPosition, setPopoverPosition] = useState<{ top: number; left: number; width: number; maxHeight: number }>();
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const sourcePickerSectionRef = useRef<HTMLElement | null>(null);
  const sourceTablePickerPanelRef = useRef<HTMLDivElement | null>(null);
  const controlRef = useCloseOnOutsideClick<HTMLDivElement>(open, () => setOpen(false), popoverRef);
  useEffect(() => {
    const trigger = controlRef.current?.querySelector<HTMLElement>(':scope > .cell-enum-trigger');
    if (compact && trigger) return installVerticalScrollChaining(trigger);
  }, [compact, controlRef]);
  const stopSourceControlClick = (event: React.MouseEvent) => event.stopPropagation();
  const stopSourcePopoverPointerEvent = (event: React.PointerEvent) => event.stopPropagation();
  const stopSourcePopoverMouseEvent = (event: React.MouseEvent) => event.stopPropagation();
  useEffect(() => {
    if (!open) return undefined;
    return installPopupDragGuard(document, (target) =>
      target instanceof Node && Boolean(popoverRef.current?.contains(target))
    );
  }, [open]);
  const blockSourcePopoverShieldWheel = (event: React.WheelEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  const isFilter = Boolean(filterMode);
  const updatePopoverPosition = useCallback((renderedHeight?: number) => {
    const anchor = controlRef.current?.querySelector<HTMLElement>(':scope > .cell-enum-trigger');
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const viewportMargin = 12;
    const anchorGap = 6;
    const width = Math.max(0, Math.min(isFilter ? 760 : 1280, window.innerWidth - viewportMargin * 2));
    const maxHeight = Math.min(isFilter ? 620 : 720, Math.max(0, window.innerHeight - viewportMargin * 2));
    const height = Math.min(renderedHeight ?? maxHeight, maxHeight);
    const left = Math.max(viewportMargin, Math.min(rect.left, window.innerWidth - width - viewportMargin));
    const spaceBelow = window.innerHeight - rect.bottom - anchorGap - viewportMargin;
    const spaceAbove = rect.top - anchorGap - viewportMargin;
    const preferredTop = spaceBelow >= height || spaceBelow >= spaceAbove
      ? rect.bottom + anchorGap
      : rect.top - anchorGap - height;
    const top = Math.max(viewportMargin, Math.min(preferredTop, window.innerHeight - viewportMargin - height));
    setPopoverPosition((current) => {
      const next = { top, left, width, maxHeight };
      return current
        && Math.abs(current.top - next.top) < 0.5
        && Math.abs(current.left - next.left) < 0.5
        && Math.abs(current.width - next.width) < 0.5
        && Math.abs(current.maxHeight - next.maxHeight) < 0.5
        ? current
        : next;
    });
  }, [isFilter]);
  useEffect(() => {
    if (!openOnTransientHighlight || !transientHighlightedSource) return;
    setOpen(true);
  }, [openOnTransientHighlight, transientHighlightedSource?.requestId]);
  useEffect(() => {
    if (!open || !transientHighlightedSource) return undefined;
    const frame = window.requestAnimationFrame(() => {
      const target = [...(popoverRef.current?.querySelectorAll<HTMLElement>('[data-kpi-source-id]') ?? [])]
        .find((element) => element.dataset.kpiSourceId === transientHighlightedSource.sourceId);
      target?.scrollIntoView({ block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, popoverPosition, transientHighlightedSource?.requestId]);
  useEffect(() => {
    if (!open || !customSourceFocusRequest) return undefined;
    const frame = window.requestAnimationFrame(() => {
      const row = [...(popoverRef.current?.querySelectorAll<HTMLElement>('[data-kpi-source-id]') ?? [])]
        .find((element) => element.dataset.kpiSourceId === customSourceFocusRequest.sourceId);
      row?.querySelector<HTMLInputElement>('input')?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [customSourceFocusRequest?.requestId, open, popoverPosition]);
  useLayoutEffect(() => {
    if (!open) {
      setPopoverPosition(undefined);
      return undefined;
    }
    const updatePosition = (event?: Event) => {
      if (event?.type === 'scroll' && event.target instanceof Node && popoverRef.current?.contains(event.target)) return;
      updatePopoverPosition(popoverRef.current?.getBoundingClientRect().height);
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, updatePopoverPosition]);
  useLayoutEffect(() => {
    const popover = popoverRef.current;
    if (!open || !popoverPosition || !popover) return undefined;
    const scroller = sourcePickerSectionRef.current;
    const toolbar = scroller?.querySelector<HTMLElement>('.source-picker-toolbar');
    const updateForRenderedSize = () => {
      updatePopoverPosition(popover.getBoundingClientRect().height);
      if (scroller && toolbar) scroller.style.setProperty('--source-picker-toolbar-height', `${toolbar.getBoundingClientRect().height + 6}px`);
    };
    updateForRenderedSize();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updateForRenderedSize);
    observer?.observe(popover);
    if (toolbar) observer?.observe(toolbar);
    return () => observer?.disconnect();
  }, [open, popoverPosition?.maxHeight, popoverPosition?.width, updatePopoverPosition]);
  useEffect(() => {
    if (!compact || !transientHighlightedSource) return undefined;
    const frame = window.requestAnimationFrame(() => {
      const scroller = controlRef.current?.querySelector<HTMLElement>(':scope > .cell-enum-trigger');
      const target = [...(scroller?.querySelectorAll<HTMLElement>('[data-kpi-source-id]') ?? [])]
        .find((element) => element.dataset.kpiSourceId === transientHighlightedSource.sourceId);
      if (!scroller || !target) return;

      const scrollerRect = scroller.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const isFullyVisible = targetRect.top >= scrollerRect.top && targetRect.bottom <= scrollerRect.bottom;
      if (isFullyVisible) return;

      scroller.scrollTo({
        top: scroller.scrollTop + targetRect.top + targetRect.height / 2 - scrollerRect.top - scrollerRect.height / 2,
        behavior: 'smooth'
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [compact, transientHighlightedSource?.requestId]);
  const transientHighlightedSourceId = transientHighlightedSource?.sourceId;
  const normalizedQuery = normalize(query);
  const sourceFilterCount = kpi.sources.length + (filterMode?.tables.length ?? 0);
  const toggleFilterTable = (tableId: string) => filterMode?.onTablesChange(filterMode.tables.includes(tableId) ? filterMode.tables.filter((id) => id !== tableId) : [...filterMode.tables, tableId]);
  const selectSources = (sources: KpiSourceItem[]) => onChange(filterMode ? sources : reconcileKpiScenarios(config, { ...kpi, sources }).sources);
  const toggleDataField = (dataSourceId: string, fieldId: string) => {
    if (fieldOwner?.dataSourceId === dataSourceId && fieldOwner.fieldId === fieldId) return;
    const sameField = (item: KpiSourceItem) => item.type === 'dataField' && item.dataSourceId === dataSourceId && item.fieldId === fieldId;
    const existing = kpi.sources.find(sameField);
    const dataSource = config.dataSources.find((source) => source.id === dataSourceId);
    const field = dataSource?.fields.find((entry) => entry.id === fieldId);
    const group = dataSource?.fieldGroups.find((entry) => entry.fieldIds.includes(fieldId));
    if (existing) {
      onChange(kpi.sources.filter((item) => !sameField(item)));
      return;
    }
    const baseLatex = field?.preferredLatex.trim() || sourceFieldDefaultLatex(field ?? { name: '', dataType: 'text' }, sourceTableUnitLatex(config.spatialScaleDefinitions, dataSource), group?.dimensions);
    selectSources([...kpi.sources, {
          id: createLocalId('kpi-source'),
          type: 'dataField',
          dataSourceId,
          fieldId,
          latex: baseLatex
        }]);
  };
  const toggleKpi = (kpiId: string) => {
    if (fieldOwner) return;
    const existing = kpi.sources.find((item) => item.type === 'kpi' && item.kpiId === kpiId);
    if (existing) {
      onChange(kpi.sources.filter((item) => item.type !== 'kpi' || item.kpiId !== kpiId));
      return;
    }
    const prerequisiteKpi = config.kpis.find((entry) => entry.id === kpiId);
    if (!prerequisiteKpi) return;
    selectSources([...kpi.sources, {
      id: createLocalId('kpi-source'), type: 'kpi', kpiId, latex: kpiDefaultLatex(prerequisiteKpi)
    }]);
  };
  const toggleLookup = (lookupId: string) => {
    const existing = kpi.sources.find((item) => item.type === 'lookup' && item.lookupId === lookupId);
    const lookup = config.lookups.find((entry) => entry.id === lookupId);
    if (!lookup) return;
    onChange(existing
      ? kpi.sources.filter((item) => item.id !== existing.id)
      : [...kpi.sources, { id: createLocalId('kpi-source'), type: 'lookup', lookupId, latex: lookupDefaultLatex(lookup) }]);
  };
  const toggleVariable = (variableId: string) => {
    const existing = kpi.sources.find((item) => item.type === 'variable' && item.variableId === variableId);
    const variable = config.variables.find((entry) => entry.id === variableId);
    if (!variable) return;
    onChange(existing
      ? kpi.sources.filter((item) => item.id !== existing.id)
      : [...kpi.sources, { id: createLocalId('kpi-source'), type: 'variable', variableId, latex: variableDefaultLatex(variable) }]);
  };
  const updateItem = (id: string, partial: Partial<KpiSourceItem>) => {
    const currentItem = kpi.sources.find((item) => item.id === id);
    if ((currentItem?.type === 'dataField' || currentItem?.type === 'kpi') && (currentItem.scenarioSlot !== undefined || currentItem.scenarioBaseLatex !== undefined) && partial.latex !== undefined) {
      const name = currentItem.scenarioSlot === undefined ? undefined : kpi.scenarioNames[currentItem.scenarioSlot];
      const base = name === undefined ? partial.latex : scenarioBaseFromLatex(partial.latex, name);
      partial = { ...partial, scenarioBaseLatex: base, latex: name === undefined ? partial.latex : scenarioLatex(base, name) };
    }
    const sources = kpi.sources.map((item) => item.id === id ? { ...item, ...partial } as KpiSourceItem : item);
    if (currentItem && partial.latex !== undefined && partial.latex !== currentItem.latex) {
      onChange(sources, replaceKpiSourceLatex(kpi, currentItem, currentItem.latex, partial.latex));
      return;
    }
    onChange(sources);
  };
  const selectedDataSource = pickerScope.startsWith('data:')
    ? config.dataSources.find((source) => source.id === pickerScope.slice(5))
    : undefined;
  useEffect(() => {
    if (!selectedDataSource) return undefined;
    const frame = window.requestAnimationFrame(() => {
      const scroller = sourcePickerSectionRef.current;
      const tablePickerPanel = sourceTablePickerPanelRef.current;
      if (!scroller || !tablePickerPanel) return;
      const scrollerRect = scroller.getBoundingClientRect();
      const tablePickerRect = tablePickerPanel.getBoundingClientRect();
      const toolbarHeight = scroller.querySelector('.source-picker-toolbar')?.getBoundingClientRect().height ?? 0;
      // Keep nearby table categories visible when the first few fields already fit.
      if (!isFilter && tablePickerRect.top >= scrollerRect.top + toolbarHeight &&
        tablePickerRect.top + Math.min(tablePickerRect.height, 200) <= scrollerRect.bottom) return;
      scroller.scrollTo({
        top: Math.max(0, scroller.scrollTop + tablePickerRect.top - scrollerRect.top - toolbarHeight - 6),
        behavior: 'smooth'
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [selectedDataSource?.id, open, Boolean(popoverPosition), isFilter]);
  const groupedPickerDataSourceIds = new Set(config.dataSourceGroups.flatMap((group) => group.itemIds));
  const ungroupedPickerDataSources = config.dataSources.filter((source) => !groupedPickerDataSourceIds.has(source.id));
  const pickerDataSourceGroups = config.dataSourceGroups
    .slice()
    .sort((left, right) => left.position - right.position)
    .map((group) => ({
      id: group.id,
      name: group.name.trim() || 'Untitled group',
      category: group.category ?? 'Preprocessed Constants',
      dataSources: config.dataSources.filter((source) => group.itemIds.includes(source.id))
    }));
  const explicitPickerDataSourceGroupId = pickerScope.startsWith('data-group:')
    ? pickerScope.slice('data-group:'.length)
    : undefined;
  const selectedPickerDataSourceGroup = explicitPickerDataSourceGroupId
    ? pickerDataSourceGroups.find((group) => group.id === explicitPickerDataSourceGroupId)
    : selectedDataSource
      ? pickerDataSourceGroups.find((group) => group.dataSources.some((source) => source.id === selectedDataSource.id))
      : undefined;
  const visibleFields = selectedDataSource?.fields.filter((field) => {
    if (fieldOwner?.dataSourceId === selectedDataSource.id && fieldOwner.fieldId === field.id) return false;
    const dimensions = selectedDataSource.fieldGroups.find((group) => group.fieldIds.includes(field.id))?.dimensions ?? [];
    const sourceItem = kpi.sources.find((item) => item.type === 'dataField' && item.dataSourceId === selectedDataSource.id && item.fieldId === field.id)
      ?? { id: '', type: 'dataField' as const, dataSourceId: selectedDataSource.id, fieldId: field.id, latex: '' };
    return !normalizedQuery || normalize(`${field.name} ${field.dataType} ${field.meaning} ${field.valueUnit} ${field.options.join(' ')} ${sourceFieldDomainSummary(sourceItemFieldDomain(config, sourceItem))} ${sourceDimensionsSummary(config, dimensions)}`).includes(normalizedQuery);
  }) ?? [];
  const visibleKpis = config.kpis.filter((entry) =>
    entry.id !== kpi.id && (!normalizedQuery || normalize(`${entry.name} ${entry.description.overview} ${sourceDimensionsSummary(config, entry.dimensions)}`).includes(normalizedQuery))
  );
  const lookupMatchesQuery = (lookup: LookupDefinition) =>
    !normalizedQuery || normalize(`${lookup.outputName} ${lookup.outputExplanation} ${lookup.outputValueType} ${lookup.outputOptions.join(' ')} ${lookup.text} ${lookup.inputs.map((input) => `${input.representation} ${input.explanation} ${input.valueType} ${input.options.join(' ')}`).join(' ')}`).includes(normalizedQuery);
  const variableMatchesQuery = (variable: VariableDefinition) =>
    !normalizedQuery || normalize(`${variable.name} ${variable.explanation} ${variable.defaultValue} ${variable.unit}`).includes(normalizedQuery);
  const visibleLookups = config.lookups.filter(lookupMatchesQuery);
  const visibleVariables = config.variables.filter(variableMatchesQuery);
  const visibleLookupIds = new Set(visibleLookups.map((lookup) => lookup.id));
  const visibleVariableIds = new Set(visibleVariables.map((variable) => variable.id));
  const groupedPickerLookupIds = new Set(config.lookupGroups.flatMap((group) => group.itemIds));
  const groupedPickerVariableIds = new Set(config.variableGroups.flatMap((group) => group.itemIds));
  const hasVisibleLookupChoices = config.lookups.some((lookup) => {
    const group = config.lookupGroups.find((entry) => entry.itemIds.includes(lookup.id));
    return lookupMatchesQuery(lookup) || Boolean(normalizedQuery && group && normalize(group.name).includes(normalizedQuery));
  });
  const hasVisibleVariableChoices = config.variables.some((variable) => {
    const group = config.variableGroups.find((entry) => entry.itemIds.includes(variable.id));
    return variableMatchesQuery(variable) || Boolean(normalizedQuery && group && normalize(group.name).includes(normalizedQuery));
  });
  const addCustomSource = () => {
    if (!customName.trim()) return;
    onChange([...kpi.sources, { id: createLocalId('kpi-source'), type: 'custom', name: customName.trim(), latex: customLatex }]);
    setCustomName('');
    setCustomLatex('');
  };
  const selectedDataGroups = selectedDataSourceGroups(config, kpi);
  const selectedKpiSources = kpi.sources.filter((source) => source.type === 'kpi');
  const selectedLookupSources = kpi.sources.filter((source) => source.type === 'lookup');
  const selectedVariableSources = kpi.sources.filter((source) => source.type === 'variable');
  const selectedCustomSources = kpi.sources.filter((source) => source.type === 'custom');
  const customFilterChoices = filterMode ? [...new Map(config.kpis.flatMap((entry) => entry.sources)
    .filter((source) => source.type === 'custom').map((source) => [sourceFilterKey(source), source])).values()] : [];
  const editSelectedSource = (item: KpiSourceItem) => {
    if (item.type === 'dataField') {
      setOpen(false);
      onEditLibrarySource({ kind: 'dataField', dataSourceId: item.dataSourceId, fieldId: item.fieldId });
      return;
    }
    if (item.type === 'lookup') {
      setOpen(false);
      onEditLibrarySource({ kind: 'lookup', lookupId: item.lookupId });
      return;
    }
    if (item.type === 'variable') {
      setOpen(false);
      onEditLibrarySource({ kind: 'variable', variableId: item.variableId });
      return;
    }
    if (item.type === 'kpi') {
      setOpen(false);
      onViewKpi(item.kpiId);
      return;
    }
    setOpen(true);
    setCustomSourceFocusRequest((current) => ({
      sourceId: item.id,
      requestId: (current?.requestId ?? 0) + 1
    }));
  };
  const viewSelectedSource = (sourceId: string) => {
    const item = effectiveKpiSources(kpi).find((source) => source.id === sourceId);
    if (item) editSelectedSource(item);
  };
  const viewSourceDimensionDomain = (domainId: string) => {
    setOpen(false);
    onEditLibrarySource({ kind: 'domain', domainId });
  };
  const unusedSourceIds = useMemo(() => open && !filterMode && !fieldOwner
    ? unusedKpiSourceIds(config, kpi) : new Set<string>(), [open, Boolean(filterMode), Boolean(fieldOwner), config, kpi]);
  const selectionGroups = groupSourceSelections(kpi.sources);
  const renderSelectedSourceRow = (item: KpiSourceItem, label: string) => {
    const variants = selectionGroups.find((group) => sourceSelectionKey(group[0]) === sourceSelectionKey(item)) ?? [item];
    if (variants[0].id !== item.id) return null;
    const paired = variants.length > 1;
    const notationRows = variants.flatMap(variant => citationFormulaOptions(config, variant).map(option => ({ variant, ...option })));
    const groupedNotation = paired || notationRows.length > 1;
    const unusedVariants = variants.filter((variant) => unusedSourceIds.has(variant.id));
    const unusedScenarios = paired ? unusedVariants.map((variant) =>
      (variant.type === 'dataField' || variant.type === 'kpi') && variant.scenarioSlot !== undefined
        ? kpi.scenarioNames[variant.scenarioSlot] : '').filter(Boolean) : [];
    const unusedFlag = unusedVariants.length ? <span className="source-unused-flag"
      title={`Not used in this KPI's formulas${unusedScenarios.length ? `: ${unusedScenarios.join(', ')}` : ''}`}>
      <CircleDashed size={11} aria-hidden="true" />unused
    </span> : null;

    const selectedField = item.type === 'dataField' ? config.dataSources
      .find((source) => source.id === item.dataSourceId)?.fields
      .find((field) => field.id === item.fieldId) : undefined;
    const fieldDomain = sourceItemFieldDomain(config, item);
    const dimensions = sourceItemDimensions(config, item);
    const isGrouped = item.type === 'dataField' && item.transfer?.by !== undefined;
    const hasTransfer = item.type === 'dataField' && !!item.transfer && !filterMode;
    const metadata = <>
      {fieldDomain ? <div className={`selected-source-domain ${fieldDomain.enumId ? 'is-global' : 'is-custom'}${isGrouped ? ' is-grouped-source' : ''}`}>
        <span>
          <b>{fieldDomain.name}</b>
          <small>{fieldDomain.options.length ? fieldDomain.options.join(', ') : 'No options defined'}</small>
        </span>
        {fieldDomain.enumId ? <ViewDomainButton domainId={fieldDomain.enumId} domainName={fieldDomain.name} onView={viewSourceDimensionDomain} /> : null}
      </div> : null}
      {dimensions.length ? <div className="selected-source-dimensions" aria-label={`Dimensions for ${label}`}>
        {dimensions.map((dimension) => {
          const globalDomain = linkedDomainDefinition(config, dimension.enumId);
          return <div className={`selected-source-dimension ${globalDomain ? 'is-global' : 'is-custom'}`} key={`${dimension.isGrouped ? 'group' : 'source'}:${dimension.id}`}>
            <span>
              <b>{dimension.isGrouped ? 'Group by' : isGrouped ? 'Source dimension ·' : 'by'} {dimension.name || 'Untitled dimension'}</b>
              <small>{globalDomain ? `Domain ${globalDomain.name || 'Untitled domain'} · ` : ''}{dimensionOptionsLabel(dimension)}</small>
            </span>
            {globalDomain ? <ViewDomainButton domainId={globalDomain.id} domainName={globalDomain.name} onView={viewSourceDimensionDomain} /> : null}
          </div>;
        })}
      </div> : null}
    </>;
    const notation = groupedNotation ? <div className="selected-source-scenarios">{notationRows.map(({ variant, latex, role, network }) => {
      const scenario = (variant.type === 'dataField' || variant.type === 'kpi') && variant.scenarioSlot !== undefined ? kpi.scenarioNames[variant.scenarioSlot] : undefined;
      const notationLabel = [role && `${role} · ${network} Link`, scenario].filter(Boolean).join(' · ');
      return <div className="selected-source-scenario" key={`${variant.id}:${role ?? ''}`} data-kpi-source-id={variant.id}>
        <span className="source-summary-dimension-badge">
          {role && network && <>{role} · <NetworkBadge network={network} /> Link{scenario && ' · '}</>}{scenario}
        </span>
        <DebouncedInput className="latex-code-editor" value={latex} placeholder="LaTeX symbol" aria-label={`${notationLabel} LaTeX for ${label}`}
          title={scenario ? 'The scenario suffix is retained automatically.' : undefined} onValueChange={value => {
            if (role === 'Conflated' && variant.type === 'dataField' && variant.transfer) {
              const resultLatex = scenario ? scenarioLatex(scenarioBaseFromLatex(value, scenario), scenario) : value;
              const sources = kpi.sources.map(entry => entry.id === variant.id ? { ...variant, transfer: { ...variant.transfer!, resultLatex } } : entry);
              onChange(sources, replaceKpiSourceLatex(kpi, variant, latex, resultLatex));
            } else updateItem(variant.id, { latex: value });
          }} />
        <span className="source-latex-preview">{latex.trim() ? <InlineMath math={latex} errorColor="#b42318" /> : '—'}</span>
      </div>;
    })}</div> : <>
      <DebouncedInput className="latex-code-editor" value={item.latex} title={(item.type === 'dataField' || item.type === 'kpi') && item.scenarioSlot !== undefined ? 'This is the expression inserted into formulas. The scenario suffix is retained automatically.' : undefined} placeholder="LaTeX symbol" aria-label={`LaTeX for ${sourceItemLabel(config, item)}${(item.type === 'dataField' || item.type === 'kpi') && item.scenarioSlot !== undefined ? ` — ${kpi.scenarioNames[item.scenarioSlot]}` : ''}`} onValueChange={(latex) => updateItem(item.id, { latex })} />
      <span className="source-latex-preview">{item.latex.trim() ? <InlineMath math={item.latex} errorColor="#b42318" /> : '—'}</span>
    </>;
    return (
    <div
      className={`selected-source-row ${hasTransfer ? 'has-transfer' : ''} ${groupedNotation ? 'is-scenario-pair' : ''} ${item.type === 'custom' ? 'is-custom' : ''} ${selectedField ? `flag-tone-${fieldFlagTone(selectedField)}` : ''} ${item.type === 'lookup' ? 'is-lookup' : ''} ${variants.some((variant) => variant.id === transientHighlightedSourceId) ? 'is-kpi-source-highlighted' : ''}`}
      data-kpi-source-id={item.id}
      key={item.id}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('button, input')) return;
        if (!window.getSelection()?.isCollapsed) return;
        editSelectedSource(item);
      }}
    >
      {item.type === 'custom'
        ? <div className="selected-source-custom-name"><DebouncedInput value={item.name} aria-label="Custom source name" onValueChange={(name) => updateItem(item.id, { name })} />{unusedFlag}</div>
        : <div className="selected-source-term" title={sourceItemTooltip(config, item)}>
          <strong><span className="selected-source-name">{label}</span>{item.type === 'kpi' ? <SourceStatusBadge status={sourceStatus(config, [item])} compact /> : null}{unusedFlag}<FieldFlags field={selectedField} compact /></strong>
          {item.type === 'dataField' && item.transfer && !sourceTransferIssue(config, item) ? <span className="source-summary-dimension-badge">conflated to <NetworkBadge network={item.transfer.targetNetwork} /> {config.spatialScaleDefinitions.link.name}</span> : null}
          {!hasTransfer && metadata}
        </div>}
      {!hasTransfer && notation}
      <button className="mini-icon-button edit-source-button" type="button" title="View or edit source" aria-label={`View or edit source ${label}`} onClick={() => editSelectedSource(item)}><Eye size={12} /></button>
      <button className="mini-icon-button danger" type="button" title="Remove source" aria-label={`Remove source ${label}`} onClick={() => onChange(kpi.sources.filter((entry) => sourceSelectionKey(entry) !== sourceSelectionKey(item)))}><Trash2 size={12} /></button>
      {!filterMode && item.type === 'dataField' ? <SourceTransferEditor config={config} kpi={kpi} source={item}
        onChange={(transfer) => onChange(updateSourceTransfer(config, kpi, item, transfer))} /> : null}
      {hasTransfer && <>
        <div className="transfer-notation">
          {!groupedNotation && <span>Symbol</span>}{notation}
        </div>
        {(fieldDomain || dimensions.length > 0) && <div className="transfer-source-metadata">{metadata}</div>}
      </>}
    </div>
    );
  };
  const togglePickerGroup = (groupKey: string) => {
    setExpandedPickerGroupKeys((current) => current.includes(groupKey)
      ? current.filter((key) => key !== groupKey)
      : [...current, groupKey]);
  };
  const renderLookupChoice = (lookup: LookupDefinition) => (
    <label className="source-choice-row" key={lookup.id}>
      <input type="checkbox" checked={kpi.sources.some((item) => item.type === 'lookup' && item.lookupId === lookup.id)} onChange={() => toggleLookup(lookup.id)} />
      <span><strong>{lookup.outputName}</strong><small>{lookup.outputValueType === 'enum' ? 'Domain output' : 'Number output'}{lookup.outputExplanation ? ` · ${lookup.outputExplanation}` : ''}{lookup.inputs.length ? ` · ${lookup.inputs.length} ${lookup.inputs.length === 1 ? 'input' : 'inputs'}` : ''}</small></span>
    </label>
  );
  const renderVariableChoice = (variable: VariableDefinition) => (
    <label className="source-choice-row" key={variable.id}>
      <input type="checkbox" checked={kpi.sources.some((item) => item.type === 'variable' && item.variableId === variable.id)} onChange={() => toggleVariable(variable.id)} />
      <span><strong>{variable.name}</strong><small>{variable.explanation}{variable.unit ? ` · ${variable.unit}` : ''}</small></span>
    </label>
  );
  const renderLookupPickerGroup = (group: DataLibraryGroup) => {
    const groupKey = `lookup:${group.id}`;
    const groupNameMatches = Boolean(normalizedQuery && normalize(group.name).includes(normalizedQuery));
    const groupItems = config.lookups.filter((lookup) =>
      group.itemIds.includes(lookup.id) && (groupNameMatches || visibleLookupIds.has(lookup.id))
    );
    if (normalizedQuery && !groupNameMatches && groupItems.length === 0) return null;
    const expanded = Boolean(normalizedQuery) || expandedPickerGroupKeys.includes(groupKey);
    return (
      <section className="source-choice-library-group is-lookup" key={groupKey}>
        <button className="source-choice-library-group-heading" type="button" aria-expanded={expanded} onClick={() => togglePickerGroup(groupKey)}>
          <ChevronDown className={`lookup-library-chevron ${expanded ? 'is-expanded' : ''}`} size={12} aria-hidden="true" />
          <BookOpen size={12} aria-hidden="true" />
          <strong>{group.name.trim() || 'Untitled group'}</strong>
          <small>{group.itemIds.length}</small>
        </button>
        {expanded ? <div className="source-choice-library-group-body">
          {groupItems.length ? groupItems.map(renderLookupChoice) : <span className="empty-option">No matching lookups in this group.</span>}
        </div> : null}
      </section>
    );
  };
  const renderVariablePickerGroup = (group: DataLibraryGroup) => {
    const groupKey = `variable:${group.id}`;
    const groupNameMatches = Boolean(normalizedQuery && normalize(group.name).includes(normalizedQuery));
    const groupItems = config.variables.filter((variable) =>
      group.itemIds.includes(variable.id) && (groupNameMatches || visibleVariableIds.has(variable.id))
    );
    if (normalizedQuery && !groupNameMatches && groupItems.length === 0) return null;
    const expanded = Boolean(normalizedQuery) || expandedPickerGroupKeys.includes(groupKey);
    return (
      <section className="source-choice-library-group is-variable" key={groupKey}>
        <button className="source-choice-library-group-heading" type="button" aria-expanded={expanded} onClick={() => togglePickerGroup(groupKey)}>
          <ChevronDown className={`lookup-library-chevron ${expanded ? 'is-expanded' : ''}`} size={12} aria-hidden="true" />
          <VariableIcon size={12} aria-hidden="true" />
          <strong>{group.name.trim() || 'Untitled group'}</strong>
          <small>{group.itemIds.length}</small>
        </button>
        {expanded ? <div className="source-choice-library-group-body">
          {groupItems.length ? groupItems.map(renderVariableChoice) : <span className="empty-option">No matching constants in this group.</span>}
        </div> : null}
      </section>
    );
  };
  const fieldSearch = tablesScopeActive ? <SourceFieldQuickPicker config={config} sources={kpi.sources} fieldOwner={fieldOwner} onToggle={toggleDataField}
    tableFilter={filterMode ? { selected: filterMode.tables, onToggle: toggleFilterTable } : undefined} /> : null;
  const chooseScope = (scope: string) => {
    setPickerScope(current => current === scope ? 'tables' : scope);
    setQuery('');
    sourcePickerSectionRef.current?.scrollTo({ top: 0 });
  };
  return (
    <div className={`kpi-source-control ${compact ? 'is-compact' : ''}`} ref={controlRef} onClick={stopSourceControlClick}>
      <button className={`cell-enum-trigger ${filterMode ? 'source-filter-trigger' : ''}`} type="button" aria-label={filterMode ? 'Filter by sources and field flags' : undefined} aria-expanded={open} onClick={() => {
        if (!open && fieldOwner) {
          setPickerScope(`data:${fieldOwner.dataSourceId}`);
          setQuery('');
          setCollapsedPickerCategories([]);
        }
        setOpen((value) => !value);
      }}>
        {filterMode ? <span>{sourceFilterCount || filterMode.flags.length || filterMode.status
          ? `${sourceFilterCount ? `${sourceFilterCount} source${sourceFilterCount === 1 ? '' : 's'} (OR)` : 'Any source'}${filterMode.flags.length ? ` AND ${filterMode.flags.length} flag${filterMode.flags.length === 1 ? '' : 's'}` : ''}`
          : 'Filter sources / flags…'}{filterMode.status ? ` · ${filterMode.status === 'Ready' ? 'Ready' : `At least ${filterMode.status}`}` : ''}</span>
          : (kpi.sources.length || selectedDataGroups.length) ? <KpiSourceGroupedSummary config={config} kpi={kpi} onSourceClick={viewSelectedSource} highlightedSourceId={transientHighlightedSourceId} /> : <span className="muted-dash">Select sources...</span>}
        <ChevronDown size={13} className={open ? 'rotate' : ''} />
      </button>
      {open && popoverPosition ? createPortal(
        <>
          <div
            data-preserve-source-library-state={fieldOwner ? true : undefined}
            className="kpi-source-popover-shield"
            style={fieldOwner ? { zIndex: 13999 } : undefined}
            aria-hidden="true"
            onClick={stopSourceControlClick}
            onMouseDown={stopSourcePopoverMouseEvent}
            onMouseUp={stopSourcePopoverMouseEvent}
            onPointerDown={stopSourcePopoverPointerEvent}
            onPointerUp={stopSourcePopoverPointerEvent}
            onWheel={blockSourcePopoverShieldWheel}
          />
          <div
            data-preserve-source-library-state={fieldOwner ? true : undefined}
            className={`popup-surface kpi-source-popover ${isFilter ? 'source-filter-popover' : 'source-editor-popover'}`}
            ref={popoverRef}
            role="dialog"
            aria-label={filterMode ? 'Source filters' : fieldOwner ? "Field sources" : "KPI sources"}
            style={{ ...popoverPosition, ...(fieldOwner ? { zIndex: 14000 } : {}) }}
            onClick={stopSourceControlClick}
            onMouseDown={stopSourcePopoverMouseEvent}
            onMouseUp={stopSourcePopoverMouseEvent}
            onPointerDown={stopSourcePopoverPointerEvent}
            onPointerUp={stopSourcePopoverPointerEvent}
          >
          <div className="popover-title source-filter-heading">
            <span>{filterMode ? 'Source filters' : fieldOwner ? 'Field sources' : 'KPI sources'}</span>
            {filterMode && <button className="text-action" type="button" disabled={!sourceFilterCount && !filterMode.flags.length && !filterMode.status} onClick={filterMode.onClear}>Clear filters</button>}
            <button className="mini-icon-button" type="button" aria-label={isFilter ? 'Close source filters' : 'Close source picker'} onClick={() => setOpen(false)}><X size={14} /></button>
          </div>
          {!fieldOwner && kpi.scenarioType === 'Inter-Scenario' ? <div className="scenario-name-inputs">{kpi.scenarioNames.map((name, slot) => <label className="field" key={slot}><span>Scenario {slot + 1}</span><DebouncedInput value={name} aria-label={`Scenario ${slot + 1} name`} onValueChange={(value) => {
            const names = normalizeScenarioNames(kpi.scenarioNames.map((entry, index) => index === slot ? value : entry));
            const updated = reconcileKpiScenarios(config, { ...kpi, scenarioNames: names });
            onChange(updated.sources, { description: updated.description, spatialScales: updated.spatialScales, scenarioNames: names, displayTransfer: updated.displayTransfer });
          }} /></label>)}</div> : null}
          {filterMode ? <>
            <fieldset className="source-status-filter">
              <legend>Source status</legend>
              <label><input type="radio" name="source-status-filter" checked={!filterMode.status} onChange={() => filterMode.onStatusChange('')} />None</label>
              <label><input type="radio" name="source-status-filter" checked={filterMode.status === 'Stand-In'} onChange={() => filterMode.onStatusChange('Stand-In')} /><SourceStatusBadge status="Stand-In" />or better</label>
              <label><input type="radio" name="source-status-filter" checked={filterMode.status === 'Partial'} onChange={() => filterMode.onStatusChange('Partial')} /><SourceStatusBadge status="Partial" />or better</label>
              <label><input type="radio" name="source-status-filter" checked={filterMode.status === 'Ready'} onChange={() => filterMode.onStatusChange('Ready')} /><SourceStatusBadge status="Ready" /></label>
              <p>All table fields and prerequisite KPIs in the KPI’s Source cell must meet this status. Prerequisite KPIs inherit the status of their own sources. KPIs without either source type, missing prerequisites, and circular dependencies are Unavailable.</p>
            </fieldset>
            <fieldset className="source-filter-flags">
              <legend>Source flags <span className="source-filter-logic">AND</span></legend>
              <div>{sourceFlagOptions.map((flag) => <label className={`source-filter-flag flag-${flag.key} ${filterMode.flags.includes(flag.key) ? 'is-selected' : ''}`} key={flag.key}>
                <input type="checkbox" aria-label={flag.label} checked={filterMode.flags.includes(flag.key)} onChange={() => filterMode.onFlagsChange(filterMode.flags.includes(flag.key) ? filterMode.flags.filter((key) => key !== flag.key) : [...filterMode.flags, flag.key])} />
                <FieldFlagBadge flag={flag} />
              </label>)}</div>
              <p>Require every selected flag. Potentially Unavailable matches a flagged field or table; other flags match fields.</p>
            </fieldset>
            <section className="source-filter-selection">
              <div className="source-filter-section-heading"><strong>Selected sources <span className="source-filter-logic">OR</span></strong>{sourceFilterCount ? <button className="text-action" type="button" onClick={filterMode.onClearSources}>Clear sources</button> : null}</div>
              {sourceFilterCount ? <div className="source-filter-chips">{filterMode.tables.map((id) => {
                const table = config.dataSources.find((table) => table.id === id);
                const label = table ? groupedDataSourceLabel(config, table) : 'Missing table';
                return <button type="button" key={`table:${id}`} aria-label={`Remove entire table ${label}`} onClick={() => toggleFilterTable(id)}><Table2 size={12} /><span>{table ? <GroupedDataSourceDisplay config={config} source={table} /> : label} · Any field</span><X size={12} /></button>;
              })}{kpi.sources.map((source) => {
                const table = source.type === 'dataField' ? config.dataSources.find(entry => entry.id === source.dataSourceId) : undefined;
                const field = source.type === 'dataField' ? table?.fields.find(entry => entry.id === source.fieldId) : undefined;
                return <button type="button" key={source.id} aria-label={`Remove ${sourceItemLabel(config, source)}`} title={sourceItemTooltip(config, source)} onClick={() => onChange(kpi.sources.filter((item) => item.id !== source.id))}>
                  <span>{table && field ? <><GroupedDataSourceDisplay config={config} source={table} /> / {dimensionedSourceLabel(field.name, sourceDimensionLabel(config, source))}</> : sourceItemLabel(config, source)}</span><FieldFlags field={field} compact /><X size={12} />
                </button>;
              })}</div> : <p>Any source. Choose below to narrow the results.</p>}
            </section>
          </> : <section className="selected-source-section"
            onClickCapture={event => {
              // Keep the current scroll range when switching off an argument near the bottom.
              const section = event.currentTarget;
              if (!section.scrollTop || !(event.target as Element).closest('.transfer-option')) return;
              const list = section.querySelector('.selected-source-list');
              if (!list) return;
              const bottom = section.getBoundingClientRect().top + section.clientTop + section.clientHeight;
              const visibleHeight = bottom - parseFloat(getComputedStyle(section).paddingBottom) - list.getBoundingClientRect().top;
              section.style.setProperty('--visible-list-height', `${Math.ceil(visibleHeight)}px`);
            }}
            onScroll={event => {
              if (!event.currentTarget.scrollTop) event.currentTarget.style.removeProperty('--visible-list-height');
            }}>
            <div className="popover-title">Selected sources</div>
            {(kpi.sources.length || selectedDataGroups.length) ? (
              <div className="selected-source-list">
                {selectedDataGroups.map(({ dataSource, items }) => (
                  <section className="selected-source-group" key={dataSource.id}>
                    <div className="selected-source-group-heading"><Table2 size={13} aria-hidden="true" /><GroupedDataSourceDisplay config={config} source={dataSource} /></div>
                    {items.map(({ source, field }) => {
                      const dimensionLabel = sourceDimensionLabel(config, source);
                      if (source.isTransferWeight || source.isTransferBy || source.isTransferFilter || source.isTransferPointHint) return <button key={source.id} type="button" className="transfer-weight-row"
                        title="View table field" onClick={() => editSelectedSource(source)}>
                        <span>{dimensionedSourceLabel(field.name, dimensionLabel)}</span>
                        {source.isTransferWeight && <span className="source-summary-dimension-badge">Weight</span>}
                        {source.isTransferBy && <span className="source-summary-dimension-badge">By</span>}
                        {source.isTransferFilter && <span className="source-summary-dimension-badge">Filter</span>}
                        {source.isTransferPointHint && <span className="source-summary-dimension-badge">Match</span>}<Eye size={12} />
                      </button>;
                      return renderSelectedSourceRow(source, dimensionedSourceLabel(field.name, dimensionLabel));
                    })}
                  </section>
                ))}
                {selectedKpiSources.length ? (
                  <section className="selected-source-group">
                    <div className="selected-source-group-heading"><Gauge size={13} aria-hidden="true" /><span>Prerequisite KPIs</span></div>
                    {selectedKpiSources.map((source) => renderSelectedSourceRow(source, sourceItemLabel(config, source)))}
                  </section>
                ) : null}
                {selectedLookupSources.length ? (
                  <section className="selected-source-group">
                    <div className="selected-source-group-heading"><BookOpen size={13} aria-hidden="true" /><span>Lookups</span></div>
                    {selectedLookupSources.map((source) => renderSelectedSourceRow(source, config.lookups.find((lookup) => lookup.id === source.lookupId)?.outputName ?? 'Missing lookup'))}
                  </section>
                ) : null}
                {selectedVariableSources.length ? (
                  <section className="selected-source-group is-variable">
                    <div className="selected-source-group-heading"><VariableIcon size={13} aria-hidden="true" /><span>Constants</span></div>
                    {selectedVariableSources.map((source) => renderSelectedSourceRow(source, config.variables.find((variable) => variable.id === source.variableId)?.name ?? 'Missing constant'))}
                  </section>
                ) : null}
                {selectedCustomSources.length ? (
                  <section className="selected-source-group">
                    <div className="selected-source-group-heading"><Pencil size={13} aria-hidden="true" /><span>Custom sources</span></div>
                    {selectedCustomSources.map((source) => renderSelectedSourceRow(source, source.name))}
                  </section>
                ) : null}
              </div>
            ) : <span className="selected-source-empty">No sources selected.</span>}
          </section>}
          <section className="source-picker-section" ref={sourcePickerSectionRef}>
            <div className="source-picker-toolbar">
              <div className="popover-title source-picker-title">{filterMode ? 'Source library' : 'Add sources'}</div>
              <div className="source-scope-buttons" aria-label="Add source from">
                <button className={tablesScopeActive ? 'is-active' : ''} type="button" aria-expanded={tablesScopeActive} onClick={() => chooseScope('tables')}><Table2 size={12} aria-hidden="true" />Tables<ChevronDown size={11} className={tablesScopeActive ? 'rotate' : ''} /></button>
                {!fieldOwner && <button className={pickerScope === 'kpis' ? 'is-active' : ''} type="button" aria-expanded={pickerScope === 'kpis'} onClick={() => chooseScope('kpis')}><Gauge size={12} aria-hidden="true" />Other KPIs<ChevronDown size={11} className={pickerScope === 'kpis' ? 'rotate' : ''} /></button>}
                <button className={pickerScope === 'lookups' ? 'is-active' : ''} type="button" aria-expanded={pickerScope === 'lookups'} onClick={() => chooseScope('lookups')}><BookOpen size={12} aria-hidden="true" />Lookups<ChevronDown size={11} className={pickerScope === 'lookups' ? 'rotate' : ''} /></button>
                <button className={pickerScope === 'variables' ? 'is-active' : ''} type="button" aria-expanded={pickerScope === 'variables'} onClick={() => chooseScope('variables')}><VariableIcon size={12} aria-hidden="true" />Constants<ChevronDown size={11} className={pickerScope === 'variables' ? 'rotate' : ''} /></button>
                <button className={pickerScope === 'custom' ? 'is-active' : ''} type="button" aria-expanded={pickerScope === 'custom'} onClick={() => chooseScope('custom')}><Pencil size={12} aria-hidden="true" />Custom source<ChevronDown size={11} className={pickerScope === 'custom' ? 'rotate' : ''} /></button>
              </div>
              {!filterMode && fieldSearch}
            </div>
            {filterMode && fieldSearch}
            {tablesScopeActive ? <div className="source-table-group-picker">
              <div className="source-table-group-picker-title">Source tables <small>Select a table or group</small></div>
              {tableSourceCategories.map((category) => <section className="table-source-category" key={category}>
                <button className="table-source-category-heading" type="button" aria-expanded={!collapsedPickerCategories.includes(category)} onClick={() => { setCollapsedPickerCategories((current) => current.includes(category) ? current.filter((entry) => entry !== category) : [...current, category]); if ((selectedPickerDataSourceGroup?.category ?? (selectedDataSource ? selectedDataSource.category ?? 'Preprocessed Constants' : undefined)) === category) setPickerScope('tables'); }}><ChevronDown size={13} className={collapsedPickerCategories.includes(category) ? '' : 'is-expanded'} /><strong>{category}</strong></button>
                {!collapsedPickerCategories.includes(category) ? <><div className="source-table-group-buttons" aria-label={`Source tables and groups in ${category}`}>
                {!pickerDataSourceGroups.some((group) => group.category === category) && !ungroupedPickerDataSources.some((source) => (source.category ?? 'Preprocessed Constants') === category) ? <span className="empty-option">No source tables.</span> : null}
                {pickerDataSourceGroups.filter((group) => group.category === category).map((group) => {
                  const isActive = selectedPickerDataSourceGroup?.id === group.id;
                  return <button
                    className={isActive ? 'is-active' : ''}
                    type="button"
                    aria-expanded={isActive}
                    key={group.id}
                    onClick={() => {
                      setPickerScope(isActive ? 'tables' : group.dataSources[0] ? `data:${group.dataSources[0].id}` : `data-group:${group.id}`);
                      setQuery('');
                    }}
                  ><Database size={13} aria-hidden="true" /><span><strong>{group.name}</strong><small>{group.dataSources.length} {group.dataSources.length === 1 ? 'table' : 'tables'}</small></span><ChevronDown size={11} className={isActive ? 'rotate' : ''} /></button>;
                })}
                {ungroupedPickerDataSources.filter((source) => (source.category ?? 'Preprocessed Constants') === category).map((source) => (
                  <button className={`source-table-button ${pickerScope === `data:${source.id}` ? 'is-active' : ''}`} type="button" aria-expanded={pickerScope === `data:${source.id}`} key={`table:${source.id}`} onClick={() => { setPickerScope((current) => current === `data:${source.id}` ? 'tables' : `data:${source.id}`); setQuery(''); }}><Table2 size={13} aria-hidden="true" /><span><strong><SourceTableName config={config} source={source} /></strong></span><ChevronDown size={11} className={pickerScope === `data:${source.id}` ? 'rotate' : ''} /></button>
                ))}
              </div>
                {(selectedPickerDataSourceGroup?.category ?? selectedDataSource?.category ?? (selectedDataSource ? 'Preprocessed Constants' : undefined)) === category ? <div className="source-category-details" ref={sourceTablePickerPanelRef}>
                  {selectedPickerDataSourceGroup ? <fieldset className="source-scope-panel source-table-picker-panel">
                    <legend>{selectedPickerDataSourceGroup.category} / {selectedPickerDataSourceGroup.name}</legend>
                    {selectedPickerDataSourceGroup.dataSources.length === 0 ? <span className="empty-option">No tables in this group.</span> : null}
                    <div className="source-table-buttons" aria-label={`Tables in ${selectedPickerDataSourceGroup.name}`}>
                      {selectedPickerDataSourceGroup.dataSources.map((source) => (
                        <button className={`source-table-button ${pickerScope === `data:${source.id}` ? 'is-active' : ''}`} type="button" aria-expanded={pickerScope === `data:${source.id}`} key={source.id} onClick={() => { setPickerScope((current) => current === `data:${source.id}` ? `data-group:${selectedPickerDataSourceGroup.id}` : `data:${source.id}`); setQuery(''); }}><Table2 size={12} aria-hidden="true" /><span><SourceTableName config={config} source={source} /></span><ChevronDown size={11} className={pickerScope === `data:${source.id}` ? 'rotate' : ''} /></button>
                      ))}
                    </div>
                  </fieldset> : null}
                  {selectedDataSource ? <label className="popover-search"><Search size={13} /><input value={query} placeholder="Search fields…" onChange={(event) => setQuery(event.target.value)} /></label> : null}
                  {selectedDataSource ? (
                  <fieldset className="source-scope-panel">
                    <legend>Fields in {selectedDataSource.name}{sourceSpatialLabel(config, selectedDataSource) && <> · {sourceUnitDisplay(config, selectedDataSource)}</>}</legend>
                    <TableAvailabilityFlag table={selectedDataSource} />
                    {filterMode ? <label className="source-choice-row source-whole-table-choice"><input type="checkbox" checked={filterMode.tables.includes(selectedDataSource.id)} onChange={() => toggleFilterTable(selectedDataSource.id)} /><span><strong>Entire table: {selectedDataSource.name}</strong><small>Match KPIs using any field from this table.</small></span></label> : null}
                    {visibleFields.length === 0 ? <span className="empty-option">No matching fields.</span> : null}
                    {visibleFields.map((field) => {
                      const group = selectedDataSource.fieldGroups.find((entry) => entry.fieldIds.includes(field.id));
                      const dimensionLabel = fieldGroupDimensionLabel(group);
                      const fieldItem = { id: '', type: 'dataField' as const, dataSourceId: selectedDataSource.id, fieldId: field.id, latex: '' };
                      const fieldDomain = sourceItemFieldDomain(config, fieldItem);
                      return (
                        <label className={`source-choice-row ${field.dataType === 'collection' ? 'is-collection' : ''}`} key={field.id}>
                          <input type="checkbox" checked={kpi.sources.some((item) => item.type === 'dataField' && item.dataSourceId === selectedDataSource.id && item.fieldId === field.id)} onChange={() => toggleDataField(selectedDataSource.id, field.id)} />
                          <span><strong>{dimensionedSourceLabel(field.name, dimensionLabel)}{filterMode ? <FieldFlags field={field} compact /> : null}</strong><small>{dataSourceFieldTypeLabels[field.dataType]}{fieldDomain ? ` · ${sourceFieldDomainSummary(fieldDomain)}` : ''}{field.meaning ? ` · ${field.meaning}` : ''}{field.valueUnit ? ` · ${field.valueUnit}` : ''}{group?.dimensions.length ? ` · ${sourceDimensionsSummary(config, group.dimensions)}` : ''}</small></span>
                        </label>
                      );
                    })}
                  </fieldset>
                  ) : null}
                </div> : null}
              </> : null}
              </section>)}
            </div> : null}
            {pickerScope === 'kpis' || pickerScope === 'lookups' || pickerScope === 'variables' ? (
              <label className="popover-search"><Search size={13} /><input value={query} autoFocus={!selectedDataSource} placeholder={!fieldOwner && pickerScope === 'kpis' ? 'Search KPIs…' : pickerScope === 'lookups' ? 'Search lookups…' : pickerScope === 'variables' ? 'Search constants…' : 'Search fields…'} onChange={(event) => setQuery(event.target.value)} /></label>
            ) : null}
            {!fieldOwner && pickerScope === 'kpis' ? (
            <fieldset className="source-scope-panel">
              <legend>Other KPIs</legend>
              {visibleKpis.length === 0 ? <span className="empty-option">No matching KPIs.</span> : null}
              {visibleKpis.map((entry) => (
                <label className="source-choice-row" key={entry.id}>
                  <input type="checkbox" checked={kpi.sources.some((item) => item.type === 'kpi' && item.kpiId === entry.id)} onChange={() => toggleKpi(entry.id)} />
                  <span>
                    <strong>{dimensionedSourceLabel(entry.name, entry.dimensions.map((dimension) => dimension.name.trim()).filter(Boolean).join(', '))}</strong>
                    <small>{[entry.description.overview, sourceDimensionsSummary(config, entry.dimensions)].filter(Boolean).join(' · ')}</small>
                  </span>
                </label>
              ))}
            </fieldset>
            ) : null}
            {pickerScope === 'lookups' ? (
            <fieldset className="source-scope-panel">
              <legend>Lookups</legend>
              {!hasVisibleLookupChoices ? <span className="empty-option">No matching lookups.</span> : null}
              {config.lookups.flatMap((lookup, lookupIndex) => {
                const groupsAtPosition = config.lookupGroups.filter((group) => group.position === lookupIndex);
                return [
                  ...groupsAtPosition.map(renderLookupPickerGroup),
                  ...(!groupedPickerLookupIds.has(lookup.id) && visibleLookupIds.has(lookup.id) ? [renderLookupChoice(lookup)] : [])
                ];
              })}
              {config.lookupGroups.filter((group) => group.position === config.lookups.length).map(renderLookupPickerGroup)}
            </fieldset>
            ) : null}
            {pickerScope === 'variables' ? (
            <fieldset className="source-scope-panel">
              <legend>Constants</legend>
              {!hasVisibleVariableChoices ? <span className="empty-option">No matching constants.</span> : null}
              {config.variables.flatMap((variable, variableIndex) => {
                const groupsAtPosition = config.variableGroups.filter((group) => group.position === variableIndex);
                return [
                  ...groupsAtPosition.map(renderVariablePickerGroup),
                  ...(!groupedPickerVariableIds.has(variable.id) && visibleVariableIds.has(variable.id) ? [renderVariableChoice(variable)] : [])
                ];
              })}
              {config.variableGroups.filter((group) => group.position === config.variables.length).map(renderVariablePickerGroup)}
            </fieldset>
            ) : null}
            {pickerScope === 'custom' && filterMode ? <fieldset className="source-scope-panel">
              <legend>Custom sources</legend>
              {!customFilterChoices.length ? <span className="empty-option">No custom sources in this library.</span> : null}
              {customFilterChoices.map((source) => {
                const key = sourceFilterKey(source);
                const selected = kpi.sources.some((item) => sourceFilterKey(item) === key);
                return <label className="source-choice-row" key={key}><input type="checkbox" checked={selected} onChange={() => onChange(selected ? kpi.sources.filter((item) => sourceFilterKey(item) !== key) : [...kpi.sources, { ...source, id: createLocalId('source-filter') }])} /><span><strong>{source.name}</strong></span></label>;
              })}
            </fieldset> : pickerScope === 'custom' ? (
            <section className="custom-source-panel">
              <label className="field"><span>Name</span><input value={customName} autoFocus placeholder="Source name" onChange={(event) => setCustomName(event.target.value)} /></label>
              <label className="field"><span>LaTeX expression</span><input className="latex-code-editor" value={customLatex} placeholder="x_{custom}" onChange={(event) => setCustomLatex(event.target.value)} /></label>
              <span className="source-latex-preview">{customLatex.trim() ? <InlineMath math={customLatex} errorColor="#b42318" /> : 'Preview'}</span>
              <button className="primary-action tiny" type="button" disabled={!customName.trim()} onClick={addCustomSource}><Plus size={12} /> Add custom source</button>
            </section>
            ) : null}
          </section>
          </div>
        </>,
        document.body
      ) : null}
    </div>
  );
}

// Adapt the flat field formula data to the shared KPI formula controls only in memory.
const fieldFormulaContext = (table: DataSource, field: DataSourceField): KpiMetric => ({
  ...createBlankKpi(),
  id: `field:${table.id}:${field.id}`,
  name: field.name,
  dimensions: table.fieldGroups.find((group) => group.fieldIds.includes(field.id))?.dimensions ?? [],
  sources: field.sources ?? [],
  description: { overview: '', formulaComment: '', formulas: [{ name: '', items: field.formulas ?? [] }] }
});

function FieldFormulaSummary({ config, table, field, showFormulas = true }: { config: KpiPoolConfig; table: DataSource; field: DataSourceField; showFormulas?: boolean }) {
  const context = useMemo(() => fieldFormulaContext(table, field), [table, field]);
  const [highlight, setHighlight] = useState<{ target: FormulaSemanticTarget; requestId: number }>();
  const summaryRef = useRef<HTMLDivElement | null>(null);
  const handleTarget = useCallback((target: FormulaSemanticTarget) => {
    setHighlight((current) => ({ target, requestId: (current?.requestId ?? 0) + 1 }));
  }, []);
  useEffect(() => {
    if (!highlight) return;
    const target = highlight.target;
    if (target.kind === 'source') {
      const source = [...(summaryRef.current?.querySelectorAll<HTMLElement>('[data-field-source-id]') ?? [])]
        .find((element) => element.dataset.fieldSourceId === target.sourceId);
      source?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    }
    const timer = window.setTimeout(() => setHighlight(undefined), transientSourceHighlightDurationMs);
    return () => window.clearTimeout(timer);
  }, [highlight]);
  const highlightedFormulaIndex = highlight?.target.kind === 'formula' ? highlight.target.formulaIndex : undefined;
  const sourceRows = fieldSourceRows(config, field);
  return <div className="field-formula-summary" ref={summaryRef} aria-label={`Processing formulae for ${field.name}`}>
    {sourceRows.length > 0 ? <div className="field-source-summary-row">
      From: {sourceRows.map((row, rowIndex) => <span key={row.key}>
      {rowIndex > 0 ? ' and ' : null}<strong>{row.label}</strong>{' '}<span>{row.fields.map((source, index) => <span key={source.id}>
        {index > 0 ? ' · ' : null}<span data-field-source-id={source.id} className={`field-source-summary-item${highlight?.target.kind === 'source' && highlight.target.sourceId === source.id ? ' is-kpi-source-highlighted' : ''}`}>
          {source.name}{source.transfer && <span className="source-transfer-destination">
            <TransferBadges operator={source.transfer.operator} /> → <NetworkBadge network={source.transfer.targetNetwork} />
          </span>}
        </span>
      </span>)}</span>
      </span>)}
    </div> : null}
    {showFormulas && (field.formulas ?? []).map((item, index) => item.formula.trim() ?
      <InteractiveFormulaPreview key={index} config={config} kpi={context} item={item} inline onSemanticTarget={handleTarget} highlightedFormulaIndex={highlightedFormulaIndex} /> : null
    )}
  </div>;
}

function FieldProcessingEditor({ config, table, field, onChange, onEditLibrarySource }: {
  config: KpiPoolConfig;
  table: DataSource;
  field: DataSourceField;
  onChange: (partial: Partial<DataSourceField>) => void;
  onEditLibrarySource: (target: SourceLibraryEditTarget) => void;
}) {
  const context = useMemo(() => fieldFormulaContext(table, field), [table, field]);
  const inputs = useMemo(() => fieldInputConfig(config, table, field.id), [config, table, field.id]);
  const [highlight, setHighlight] = useState<FormulaSourceHighlight>();
  const [highlightedFormula, setHighlightedFormula] = useState<number>();
  const [dragIndex, setDragIndex] = useState<number>();
  const editorRef = useRef<HTMLDetailsElement | null>(null);
  const formulas = field.formulas ?? [];
  const patch = (index: number, partial: Partial<KpiFormulaItem>) => onChange({
    formulas: formulas.map((item, itemIndex) => itemIndex === index ? { ...item, ...partial } : item)
  });
  const add = (index: number) => {
    const next = [...formulas];
    next.splice(index, 0, createBlankFormulaItem(formulas.length));
    onChange({ formulas: next });
  };
  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= formulas.length) return;
    const next = [...formulas];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange({ formulas: next });
  };
  const handleTarget = (target: FormulaSemanticTarget) => {
    if (target.kind === 'source') setHighlight({ sourceId: target.sourceId, requestId: Date.now() });
    if (target.kind === 'formula') {
      setHighlightedFormula(target.formulaIndex);
      editorRef.current?.querySelector(`[data-field-formula-index="${target.formulaIndex}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  };
  useEffect(() => {
    const timer = window.setTimeout(() => { setHighlight(undefined); setHighlightedFormula(undefined); }, transientSourceHighlightDurationMs);
    return () => window.clearTimeout(timer);
  }, [highlight, highlightedFormula]);
  const [expanded, setExpanded] = useState(() => formulas.length > 0 || !!field.sources?.length);
  return <details className="field-processing-editor" ref={editorRef} open={expanded} onToggle={(event) => setExpanded(event.currentTarget.open)}>
    <summary>Sources and processing formulae (optional)</summary>
    <KpiSourceEditor config={inputs} kpi={context} compact fieldOwner={{ dataSourceId: table.id, fieldId: field.id }} transientHighlightedSource={highlight} onEditLibrarySource={onEditLibrarySource} onViewKpi={() => {}} onChange={(sources, updates) => onChange({
      sources: sources.filter((source): source is FieldSourceItem => source.type !== 'kpi'),
      ...(updates ? { formulas: updates.description.formulas.flatMap((group) => group.items) } : {})
    })} />
    {formulas.map((item, index) => <section className="formula-item-editor" key={index} data-field-formula-index={index}
      onDragOver={(event) => { if (dragIndex !== undefined) event.preventDefault(); }}
      onDrop={(event) => { if (dragIndex === undefined) return; event.preventDefault(); move(dragIndex, index); setDragIndex(undefined); }}>
      <button className="list-insert-divider formula-item-insert-divider" type="button" onClick={() => add(index)}><Plus size={11} />Add formula here</button>
      <div className="field-formula-heading">
        <button className="mini-icon-button drag-handle" type="button" draggable aria-label={`Drag formula ${index + 1}`} onDragStart={(event) => { setDragIndex(index); event.dataTransfer.setData('text/plain', String(index)); }} onDragEnd={() => setDragIndex(undefined)}><GripVertical size={13} /></button>
        <label className="field formula-tag-field">
          <DebouncedInput value={item.tag} aria-label={`Formula ${index + 1} tag`} placeholder={`Formula ${index + 1}`} onValueChange={(tag) => patch(index, { tag })} />
        </label>
        <button className="mini-icon-button" type="button" disabled={index === 0} aria-label={`Move formula ${index + 1} up`} onClick={() => move(index, index - 1)}>↑</button>
        <button className="mini-icon-button" type="button" disabled={index === formulas.length - 1} aria-label={`Move formula ${index + 1} down`} onClick={() => move(index, index + 1)}>↓</button>
        <button className="mini-icon-button danger" type="button" aria-label={`Delete formula item ${index + 1}`} onClick={() => onChange({ formulas: formulas.filter((_, i) => i !== index) })}><Trash2 size={13} /></button>
      </div>
      <div className="field-formula-main-row">
      <FormulaExpressionEditor config={config} kpi={context} item={item} priorItems={formulas.slice(0, index)} onChange={(partial) => patch(index, partial)} />
      <InteractiveFormulaPreview config={config} kpi={context} item={item} onSemanticTarget={handleTarget} highlightedFormulaIndex={highlightedFormula} />
      </div>
      <details className="formula-explanations">
        <summary title="Show optional explanations"><Info size={13} aria-hidden="true" /><span>Optional explanations</span></summary>
        <label className="field"><span>General Explanation</span><DebouncedTextarea rows={2} value={item.generalExplanation} onValueChange={(generalExplanation) => patch(index, { generalExplanation })} /></label>
        <div className="formula-preview-title">Term-wise Explanation</div>
        {item.terms.map((term, termIndex) => <div className="term-explanation-row" key={termIndex}>
          <DebouncedInput className="latex-code-editor" value={term.term} placeholder="x_i" aria-label={`Term ${termIndex + 1} LaTeX`} onValueChange={(value) => patch(index, { terms: item.terms.map((entry, i) => i === termIndex ? { ...entry, term: value } : entry) })} />
          <span className="term-preview"><InlineMath math={term.term} errorColor="#b42318" /></span>
          <DebouncedInput value={term.explanation} placeholder="Meaning..." aria-label={`Term ${termIndex + 1} explanation`} onValueChange={(explanation) => patch(index, { terms: item.terms.map((entry, i) => i === termIndex ? { ...entry, explanation } : entry) })} />
          <button className="mini-icon-button danger" type="button" aria-label={`Delete term ${termIndex + 1}`} onClick={() => patch(index, { terms: item.terms.filter((_, i) => i !== termIndex) })}><Trash2 size={12} /></button>
        </div>)}
        <button className="secondary-action tiny" type="button" onClick={() => patch(index, { terms: [...item.terms, createBlankFormulaTerm()] })}><Plus size={12} />Add term</button>
      </details>
    </section>)}
    <button className="secondary-action tiny" type="button" onClick={() => add(formulas.length)}><Plus size={12} />Add formula</button>
  </details>;
}

function FieldDetailsDialog({
  config,
  table,
  onEditLibrarySource,
  field,
  defaultLatex,
  enumEditor,
  onChange,
  onChangeGlobally,
  onClose
}: {
  config: KpiPoolConfig;
  table: DataSource;
  onEditLibrarySource: (target: SourceLibraryEditTarget) => void;
  field: DataSourceField;
  defaultLatex: string;
  enumEditor: ReactNode;
  onChange: (partial: Partial<DataSourceField>) => void;
  onChangeGlobally: (latex: string, reportProgress: (completed: number, total: number) => void) => Promise<number>;
  onClose: () => void;
}) {
  const [showRawMarkdown, setShowRawMarkdown] = useState(false);
  const [preferredLatex, setPreferredLatex] = useState(defaultLatex);
  const [isApplyingGlobally, setIsApplyingGlobally] = useState(false);
  const [globalProgress, setGlobalProgress] = useState<{ completed: number; total: number }>();
  const [globalResult, setGlobalResult] = useState('');
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLElement | null>(null);
  const titleId = `field-details-dialog-title-${field.id}`;
  const preprocessingNeeded = field.preprocessingNeeded;
  const closeDialog = useCallback(() => {
    if (isApplyingGlobally) return;
    const activeElement = document.activeElement;
    if (activeElement instanceof HTMLElement && dialogRef.current?.contains(activeElement)) activeElement.blur();
    onClose();
  }, [isApplyingGlobally, onClose]);

  useEffect(() => {
    setPreferredLatex(defaultLatex);
  }, [field.id]);

  useEffect(() => {
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('.kpi-source-popover')) {
        event.preventDefault();
        closeDialog();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [closeDialog]);

  const changeDetails = (details: string) => onChange({ details });
  const changePreferredLatex = (latex: string) => {
    setPreferredLatex(latex);
    setGlobalResult('');
    onChange({ preferredLatex: latex });
  };
  const applyLatexGlobally = async () => {
    if (!preferredLatex.trim() || isApplyingGlobally) return;
    setIsApplyingGlobally(true);
    setGlobalResult('');
    setGlobalProgress({ completed: 0, total: 0 });
    try {
      const changedInstances = await onChangeGlobally(preferredLatex, (completed, total) => setGlobalProgress({ completed, total }));
      setGlobalResult(`Updated ${changedInstances} ${changedInstances === 1 ? 'source instance' : 'source instances'}.`);
    } finally {
      setIsApplyingGlobally(false);
    }
  };

  return createPortal(
    <div className="kpi-note-dialog-backdrop library-details-backdrop" data-preserve-source-library-state onMouseDown={(event) => {
      if (event.target === event.currentTarget) closeDialog();
    }}>
      <section ref={dialogRef} className="popup-surface kpi-note-dialog field-preprocessing-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-busy={isApplyingGlobally}>
        <header className="kpi-note-dialog-header">
          <div>
            <span>Field details</span>
            <strong id={titleId}>{field.name || 'Untitled field'}</strong>
          </div>
          <button ref={closeButtonRef} className="mini-icon-button" type="button" disabled={isApplyingGlobally} title={isApplyingGlobally ? 'Wait for the global update to finish' : 'Close'} aria-label="Close field details" onClick={closeDialog}>
            <X size={16} aria-hidden="true" />
          </button>
        </header>
        <div className="kpi-note-dialog-body">
          <div className="library-detail-properties">
            <div className="field-detail-identity-row full-width">
              <label className="field"><span>Name</span><input aria-label="Field name" value={field.name} onChange={(event) => onChange({ name: event.target.value })} /></label>
              <label className="field"><span>Type</span><select aria-label="Field data type" value={field.dataType} disabled={Boolean(field.generatedRelationId || table.primaryKeyFieldId === field.id)} onChange={(event) => onChange({ dataType: event.target.value as DataSourceFieldType })}>{dataSourceFieldTypes.map((type) => <option key={type} value={type}>{dataSourceFieldTypeLabels[type]}</option>)}</select></label>
              <div className="field"><span>Status</span><SourceStatusButtons status={fieldStatus(field)} label="Field status" onChange={(status) => onChange({ status })} /></div>
            </div>
            <label className="field full-width"><span>Meaning / description</span><textarea aria-label="Field meaning" rows={2} value={field.meaning} onChange={(event) => onChange({ meaning: event.target.value })} /></label>
            {field.dataType === 'collection' ? <label className="field"><span>Collection item type</span><select aria-label="Collection item data type" value={field.collectionItemType ?? 'number'} disabled={Boolean(field.generatedRelationId)} onChange={(event) => onChange({ collectionItemType: event.target.value as DataSourceCollectionItemType })}>{dataSourceCollectionItemTypes.map((type) => <option key={type} value={type}>{dataSourceCollectionItemTypeLabels[type]}</option>)}</select></label> : null}
            {field.dataType === 'number' || (field.dataType === 'collection' && field.collectionItemType === 'number') ? <label className="field"><span>Value unit</span><input aria-label="Field value unit" value={field.valueUnit} onChange={(event) => onChange({ valueUnit: event.target.value })} /></label> : null}
            {field.dataType === 'enum' || (field.dataType === 'collection' && field.collectionItemType === 'enum') ? <div className="full-width">{enumEditor}</div> : null}
          </div>
          <KpiSupportSummary config={config} target={{ dataSourceId: table.id, fieldId: field.id }} />
          <div className="field-flags-editor">
            <section className={`field-flag-card flag-preprocessing ${preprocessingNeeded ? 'is-enabled' : ''}`}>
              <label className="field-flag-toggle"><Wrench size={14} aria-hidden="true" /><strong>Preprocessing Needed</strong>
                <input type="checkbox" role="switch" aria-label={`Preprocessing needed for ${field.name || 'untitled field'}`} checked={preprocessingNeeded} onChange={(event) => onChange({ preprocessingNeeded: event.target.checked })} />
              </label>
              <div className="lookup-details-heading"><span>Preparation note</span><label className="lookup-details-mode">
                <span className={!showRawMarkdown ? 'is-active' : ''}>Styled</span>
                <input type="checkbox" role="switch" aria-label={`Show raw Markdown for ${field.name || 'untitled field'} preprocessing notes`} checked={showRawMarkdown} onChange={(event) => setShowRawMarkdown(event.target.checked)} />
                <span className={showRawMarkdown ? 'is-active' : ''}>Raw</span>
              </label></div>
              {showRawMarkdown ? <textarea className="markdown-source-textarea" value={field.details} rows={2} aria-label={`Raw Markdown preprocessing notes for ${field.name || 'untitled field'}`} placeholder="Cleaning, transformation, joining…" onChange={(event) => changeDetails(event.target.value)} />
                : <MarkdownContent value={field.details} placeholder="Add a preparation note…" onValueChange={changeDetails} />}
            </section>
            <section className={`field-flag-card flag-unavailable ${field.potentiallyUnavailable ? 'is-enabled' : ''}`}>
              <label className="field-flag-toggle"><AlertTriangle size={14} aria-hidden="true" /><strong>Potentially Unavailable</strong>
                <input type="checkbox" role="switch" aria-label={`Potentially unavailable for ${field.name || 'untitled field'}`} checked={Boolean(field.potentiallyUnavailable)} onChange={(event) => onChange({ potentiallyUnavailable: event.target.checked })} />
              </label>
              <label className="field"><span>Availability note</span><textarea rows={2} value={field.potentiallyUnavailableNote ?? ''} aria-label={`Availability note for ${field.name || 'untitled field'}`} placeholder="Availability gaps or limitations…" onChange={(event) => onChange({ potentiallyUnavailableNote: event.target.value })} /></label>
            </section>
            <section className={`field-flag-card field-derived-card flag-derived ${field.derived ? 'is-enabled' : ''}`}>
              <label className="field-flag-toggle"><Sigma size={14} aria-hidden="true" /><strong>Derived</strong>
                <span className="field-flag-hint">Calculated from other inputs</span>
                <input type="checkbox" role="switch" aria-label={`Derived for ${field.name || 'untitled field'}`} checked={Boolean(field.derived)} onChange={(event) => onChange({ derived: event.target.checked })} />
              </label>
              <FieldProcessingEditor config={config} table={table} field={field} onChange={onChange} onEditLibrarySource={onEditLibrarySource} />
            </section>
          </div>
          <section className="field-preferred-latex">
            <div>
              <strong>Preferred LaTeX expression</strong>
              <small>New sources for this field will use this expression by default.</small>
            </div>
            <div className="field-preferred-latex-editor">
              <input className="latex-code-editor" value={preferredLatex} placeholder="x_{unit,dimension}" aria-label={`Preferred LaTeX expression for ${field.name || 'untitled field'}`} onChange={(event) => changePreferredLatex(event.target.value)} />
              <span className="source-latex-preview">{preferredLatex.trim() ? <InlineMath math={preferredLatex} errorColor="#b42318" /> : 'Preview'}</span>
            </div>
            <div className="field-global-latex-action">
              <button className="secondary-action tiny" type="button" disabled={isApplyingGlobally || !preferredLatex.trim()} onClick={applyLatexGlobally}>
                {isApplyingGlobally ? <RefreshCw className="field-progress-spin" size={13} aria-hidden="true" /> : <RefreshCw size={13} aria-hidden="true" />}
                {isApplyingGlobally ? 'Changing formula expressions…' : 'Change formula expression globally'}
              </button>
              <small>This updates every matching field or KPI source and its formula references in responsive batches.</small>
              <span className="field-global-latex-status" role="status" aria-live="polite">
                {isApplyingGlobally && globalProgress
                  ? `Processed ${globalProgress.completed} of ${globalProgress.total} KPIs…`
                  : globalResult}
              </span>
            </div>
          </section>
        </div>
      </section>
    </div>,
    document.body
  );
}

function FormulaExpressionEditor({ config, kpi, item, priorItems, onChange, rightOnly = false, spatialScale, transferResult }: { config: KpiPoolConfig; kpi: KpiMetric; item: KpiFormulaItem; priorItems: KpiFormulaItem[]; onChange: (partial: Partial<KpiFormulaItem>) => void; rightOnly?: boolean; spatialScale?: SpatialScaleKey; transferResult?: string }) {
  const leftRef = useRef<HTMLTextAreaElement | null>(null);
  const rightRef = useRef<HTMLTextAreaElement | null>(null);
  const paletteOptionsRef = useRef<HTMLDivElement | null>(null);
  const paletteSlotRef = useRef<HTMLDivElement | null>(null);
  const [leftExpression, setLeftExpression] = useState(item.leftExpression);
  const [rightExpression, setRightExpression] = useState(item.rightExpression);
  const [activeSide, setActiveSide] = useState<'left' | 'right'>('right');
  const [paletteExpanded, setPaletteExpanded] = useState(false);
  const [paletteHasMore, setPaletteHasMore] = useState(false);
  const [paletteOptionLimit, setPaletteOptionLimit] = useState(8);
  const [paletteFocused, setPaletteFocused] = useState(false);
  const [palettePosition, setPalettePosition] = useState<{ top?: number; bottom?: number; left: number; width: number; maxHeight: number }>();
  const commitTimeoutRef = useRef<number | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const paletteRef = useCloseOnOutsideClick<HTMLDivElement>(paletteExpanded, () => setPaletteExpanded(false));
  useEffect(() => {
    setLeftExpression(item.leftExpression);
    setRightExpression(item.rightExpression);
  }, [item.leftExpression, item.rightExpression]);
  useEffect(() => {
    // Native sizing avoids a forced layout for every formula textarea. Keep the
    // existing observer fallback for browsers without field-sizing support.
    if (CSS.supports('field-sizing', 'content')) return undefined;
    const textareas = [leftRef.current, rightRef.current].filter((textarea): textarea is HTMLTextAreaElement => Boolean(textarea));
    const resize = () => textareas.forEach((textarea) => {
      textarea.style.height = 'auto';
      textarea.style.height = `${textarea.scrollHeight}px`;
    });
    resize();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    textareas.forEach((textarea) => observer?.observe(textarea.parentElement ?? textarea));
    window.addEventListener('resize', resize);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, [leftExpression, rightExpression]);
  const updateSides = (leftExpression: string, rightExpression: string) => onChangeRef.current({
    leftExpression: rightOnly ? '' : leftExpression,
    rightExpression,
    formula: rightOnly ? rightExpression : leftExpression ? `${leftExpression} = ${rightExpression}` : rightExpression
  });
  const clearPendingCommit = () => {
    if (commitTimeoutRef.current !== null) {
      window.clearTimeout(commitTimeoutRef.current);
      commitTimeoutRef.current = null;
    }
  };
  const commitSides = (nextLeft = leftExpression, nextRight = rightExpression) => {
    clearPendingCommit();
    updateSides(nextLeft, nextRight);
  };
  const scheduleCommit = (nextLeft: string, nextRight: string) => {
    clearPendingCommit();
    commitTimeoutRef.current = window.setTimeout(() => commitSides(nextLeft, nextRight), textInputDebounceMs);
  };
  useEffect(() => () => clearPendingCommit(), []);
  const insertLatex = (latex: string) => {
    if (!latex.trim()) return;
    const insertionSide = rightOnly ? 'right' : activeSide;
    const target = insertionSide === 'left' ? leftRef.current : rightRef.current;
    const value = insertionSide === 'left' ? leftExpression : rightExpression;
    const start = target?.selectionStart ?? value.length;
    const end = target?.selectionEnd ?? start;
    const next = `${value.slice(0, start)}${latex}${value.slice(end)}`;
    if (insertionSide === 'left') {
      setLeftExpression(next);
      scheduleCommit(next, rightExpression);
    } else {
      setRightExpression(next);
      scheduleCommit(leftExpression, next);
    }
    requestAnimationFrame(() => { target?.focus(); target?.setSelectionRange(start + latex.length, start + latex.length); });
  };
  const sourceFieldShortcuts = kpi.sources.filter((source) => source.type !== 'lookup' && source.type !== 'variable')
    .flatMap(source => {
      const grouping = groupedTransferNotation(config, source);
      const choices = citationFormulaOptions(config, source).map(option => ({ source, ...option, isGrouped: !!grouping, indexed: false }));
      if (grouping && !choices.some(choice => choice.latex.trim() === grouping.latex)) choices.push({ source, latex: grouping.latex, isGrouped: true, indexed: true });
      return choices;
    });
  const lookupShortcuts = kpi.sources.filter((source) => source.type === 'lookup');
  const variableShortcuts = kpi.sources.filter((source) => source.type === 'variable');
  const scenarioShortcuts = useMemo(() => kpi.scenarioType === 'Inter-Scenario'
    ? scenarioFormulaTokens(kpi) : [], [kpi.scenarioType, kpi.scenarioNames]);
  const insertableResults = priorItems.filter((prior) => (spatialScale || prior.tag.trim()) && prior.leftExpression.trim());
  const lastFormulaItem = priorItems.slice().reverse().find((prior) => prior.formula.trim() || prior.leftExpression.trim());
  const basicUnitScale = spatialScaleKeys.find((scale) => kpi.spatialScales[scale].applicable && kpi.spatialScales[scale].isBasicUnit);
  const aggregationShortcut = spatialScale
    ? `\\sum_{${basicUnitScale ? config.spatialScaleDefinitions[basicUnitScale].latex : ''} \\in ${config.spatialScaleDefinitions[spatialScale].latex}}`
    : '';
  const fieldDomains = useMemo(() => formulaFieldDomains(config, kpi), [config, kpi]);
  const dimensionShortcuts = useMemo(() => {
    const shortcuts = new Map<string, { latex: string; label: string; kind: 'Dimension' | 'Option' | 'Set' }>();
    const groupingNames = new Set(fieldDomains.flatMap(domain => domain.groupingFields ?? []));
    formulaDimensions(config, kpi).forEach((dimension) => {
        const notation = groupingNames.has(dimension.name) ? groupLabelLatex : latexIdentifier;
        const dimensionLatex = notation(dimension.name);
        if (!dimensionLatex) return;
        shortcuts.set(`dimension:${dimensionLatex}`, {
          latex: dimensionLatex,
          label: `Dimension: ${dimension.name}`,
          kind: 'Dimension'
        });
        const optionLatex = dimension.options.map((option) => ({ option, latex: notation(option) })).filter((option) => option.latex);
        optionLatex.forEach(({ option, latex }) => shortcuts.set(`option:${dimensionLatex}:${latex}`, {
          latex,
          label: `${dimension.name} option: ${option}`,
          kind: 'Option'
        }));
        if (optionLatex.length) {
          const membershipLatex = `${dimensionLatex} \\in \\{${optionLatex.map((option) => option.latex).join(', ')}\\}`;
          shortcuts.set(`set:${membershipLatex}`, {
            latex: membershipLatex,
            label: `${dimension.name} and all of its options`,
            kind: 'Set'
          });
        }
    });
    fieldDomains.forEach((domain) => {
      // Grouping fields already contribute their dimension, options and membership set.
      if (domain.groupingFields?.length) {
        if (domain.enumId && !domain.groupingFields.includes(domain.name)) {
          const latex = groupLabelLatex(domain.name);
          shortcuts.set(`domain:${domain.key}`, { latex, label: `Domain: ${domain.name}`, kind: 'Dimension' });
        }
        return;
      }
      domain.options
        .map((option) => ({ option, latex: latexIdentifier(option) }))
        .filter((option) => option.latex)
        .forEach(({ option, latex }) => shortcuts.set(`field-domain-option:${domain.key}:${latex}`, {
          latex,
          label: `${domain.name} option: ${option}`,
          kind: 'Option'
        }));
    });
    return [...shortcuts.entries()].map(([key, shortcut]) => ({ ...shortcut, key }));
  }, [fieldDomains, config, kpi]);
  // The closed palette is a clipped, single-line strip. Mount only enough
  // shortcuts to fill it; More still mounts every option in its original order.
  // Otherwise each formula duplicates a large hidden KaTeX DOM subtree.
  let remainingOptions = paletteExpanded || paletteFocused ? Number.POSITIVE_INFINITY : paletteOptionLimit;
  let totalOptions = 0;
  const takeOptions = <T,>(options: readonly T[]): T[] => {
    totalOptions += options.length;
    const visible = options.slice(0, remainingOptions);
    remainingOptions -= visible.length;
    return visible;
  };
  if (spatialScale) {
    const priorityCount = 2 + Number(Boolean(lastFormulaItem)) + Number(Boolean(transferResult));
    totalOptions += priorityCount;
    remainingOptions = Math.max(0, remainingOptions - priorityCount);
  }
  const visibleSources = takeOptions(sourceFieldShortcuts);
  const visibleScenarios = takeOptions(scenarioShortcuts);
  const visibleDimensions = takeOptions(dimensionShortcuts);
  const visibleLookups = takeOptions(lookupShortcuts);
  const visibleVariables = takeOptions(variableShortcuts);
  const visibleLogic = takeOptions(config.logic);
  const visibleResults = takeOptions(insertableResults.filter((prior) => !spatialScale || prior !== lastFormulaItem));
  const visibleScales = takeOptions(spatialScaleDefinitionKeys.filter((scale) => scale !== spatialScale));
  const visibleGenericUnits = takeOptions(genericSpatialUnits);
  const hasUnmountedOptions = !paletteExpanded && !paletteFocused && totalOptions > paletteOptionLimit;
  useLayoutEffect(() => {
    const container = paletteOptionsRef.current;
    if (!container || paletteExpanded) return undefined;
    const measure = () => {
      if (!container.clientWidth) return;
      const overflows = container.scrollWidth > container.clientWidth + 1;
      setPaletteHasMore(overflows || hasUnmountedOptions);
      // Expand the window before paint when a wide strip can fit more options.
      if (!overflows && hasUnmountedOptions) setPaletteOptionLimit((limit) => limit * 2);
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(container.parentElement ?? container);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [config, dimensionShortcuts, scenarioShortcuts, insertableResults, kpi.sources, paletteExpanded, spatialScale, paletteOptionLimit, hasUnmountedOptions]);
  useLayoutEffect(() => {
    if (!paletteExpanded) {
      setPalettePosition(undefined);
      return undefined;
    }
    const updatePosition = () => {
      const anchor = paletteSlotRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const width = Math.min(rect.width, window.innerWidth - 24);
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
      const spaceBelow = window.innerHeight - rect.top - 12;
      const spaceAbove = rect.bottom - 12;
      const opensAbove = spaceBelow < 180 && spaceAbove > spaceBelow;
      const availableHeight = Math.max(100, opensAbove ? spaceAbove : spaceBelow);
      const maxHeight = Math.min(380, availableHeight);
      setPalettePosition(opensAbove
        ? { bottom: window.innerHeight - rect.bottom, left, width, maxHeight }
        : { top: rect.top, left, width, maxHeight });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [paletteExpanded]);
  return (
    <div className="formula-expression-workbench">
      <div className={`formula-side-editors ${rightOnly ? 'is-right-only' : ''}`}>
        {!rightOnly ? <>
          <label className="field"><textarea ref={leftRef} className="latex-code-editor" rows={1} value={leftExpression} placeholder="v_{avg}" aria-label="Left side result LaTeX" onFocus={() => setActiveSide('left')} onChange={(event) => { const next = event.target.value; setLeftExpression(next); scheduleCommit(next, rightExpression); }} onBlur={() => commitSides()} /></label>
          <span className="formula-equals">=</span>
        </> : null}
        <label className="field"><textarea ref={rightRef} className="latex-code-editor" rows={1} value={rightExpression} placeholder="\frac{\sum_i x_i}{n}" aria-label="Right side calculation LaTeX" onFocus={() => setActiveSide('right')} onChange={(event) => { const next = event.target.value; setRightExpression(next); scheduleCommit(leftExpression, next); }} onBlur={() => commitSides()} /></label>
      </div>
      <div className={`formula-source-palette ${paletteExpanded ? 'has-open-dropdown' : ''}`} ref={paletteRef}>
        <div className="formula-source-palette-heading">
          <span>{rightOnly ? 'Insert into formula' : `Insert into ${activeSide === 'left' ? 'left' : 'right'} side`}</span>
          {paletteHasMore ? (
            <button className="formula-palette-toggle" type="button" aria-expanded={paletteExpanded} onClick={() => setPaletteExpanded((value) => !value)}>
              {paletteExpanded ? 'Close' : 'More'}
              <ChevronDown size={12} className={paletteExpanded ? 'rotate' : ''} aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <div className="formula-source-options-slot" ref={paletteSlotRef}>
          {/* Keep the full tab order while keyboard focus is inside the strip. */}
          <div
            className={`formula-source-options ${paletteExpanded ? 'is-expanded' : ''} ${paletteExpanded && palettePosition ? 'is-floating' : ''}`}
            ref={paletteOptionsRef}
            style={paletteExpanded ? palettePosition : undefined}
            onFocusCapture={() => setPaletteFocused(true)}
            onBlurCapture={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setPaletteFocused(false);
            }}
          >
          {spatialScale ? <section className="formula-shortcut-group is-priority">
            <span className="formula-shortcut-group-label">Scale formula</span>
            <div className="formula-shortcut-group-options">
              {transferResult && <button className="formula-result-insert" type="button" title="Insert transfer result" onClick={() => insertLatex(transferResult)}>
                <span>Transfer result</span><InlineMath math={transferResult} errorColor="#b42318" />
              </button>}
              <button className="formula-scale-insert" type="button" title={`Sum from ${basicUnitScale ? config.spatialScaleDefinitions[basicUnitScale].name : 'an unspecified basic unit'} into ${config.spatialScaleDefinitions[spatialScale].name}`} onClick={() => insertLatex(aggregationShortcut)}>
                <span className="formula-shortcut-kind">Sum</span>
                <InlineMath math={aggregationShortcut} errorColor="#b42318" />
              </button>
              {lastFormulaItem ? <button className="formula-result-insert" type="button" disabled={!lastFormulaItem.leftExpression.trim()} title={lastFormulaItem.leftExpression.trim() ? `Last formula result: ${lastFormulaItem.tag}` : 'The last formula has no left term'} onClick={() => insertLatex(lastFormulaItem.leftExpression)}>
                <span>{lastFormulaItem.tag.trim() || 'Last formula'}</span>
                {lastFormulaItem.leftExpression.trim() ? <InlineMath math={lastFormulaItem.leftExpression} errorColor="#b42318" /> : 'No left term'}
              </button> : null}
              <button className="formula-scale-insert" type="button" title={`Spatial scale: ${config.spatialScaleDefinitions[spatialScale].name}`} onClick={() => insertLatex(config.spatialScaleDefinitions[spatialScale].latex)}>
                <span className="formula-shortcut-kind">Scale</span>
                <InlineMath math={config.spatialScaleDefinitions[spatialScale].latex} errorColor="#b42318" />
              </button>
            </div>
          </section> : null}
          {visibleSources.length ? <section className="formula-shortcut-group">
            <span className="formula-shortcut-group-label">Source fields</span>
            <div className="formula-shortcut-group-options">
              {visibleSources.map(({ source, latex, role, network, isGrouped, indexed }) => {
                const isCollection = !isGrouped && source.type === 'dataField' && config.dataSources.find((dataSource) => dataSource.id === source.dataSourceId)?.fields.find((field) => field.id === source.fieldId)?.dataType === 'collection';
                const label = sourceItemLabel(config, source);
                return <button className={isCollection ? 'formula-collection-insert' : 'formula-source-insert'} type="button" disabled={!latex.trim()} title={indexed ? `Group by field · ${label}` : role ? `${role} · ${network} Link · ${label}` : label} key={`${source.id}:${role ?? ''}:${indexed}`} onClick={() => insertLatex(latex)}>
                {indexed ? <span className="formula-shortcut-kind">Group by</span> : network ? <span className="formula-shortcut-kind"><NetworkBadge network={network} /> Link</span> : null}
                {latex.trim() ? <InlineMath math={latex} errorColor="#b42318" /> : label}
              </button>;
              })}
            </div>
          </section> : null}
          {visibleScenarios.length ? <section className="formula-shortcut-group">
            <span className="formula-shortcut-group-label">Scenarios</span>
            <div className="formula-shortcut-group-options">
              {visibleScenarios.map((shortcut, slot) => <button className="formula-scenario-insert" type="button" title={shortcut.label} aria-label={`Insert ${shortcut.label}`} key={slot} onClick={() => insertLatex(shortcut.latex)}>
                <InlineMath math={shortcut.latex} errorColor="#b42318" />
              </button>)}
            </div>
          </section> : null}
          {visibleDimensions.length ? <section className="formula-shortcut-group">
            <span className="formula-shortcut-group-label">{fieldDomains.some((domain) => domain.options.some((option) => latexIdentifier(option))) ? 'Dimensions & domain options' : 'Dimensions'}</span>
            <div className="formula-shortcut-group-options">
              {visibleDimensions.map((shortcut) => <button className="formula-dimension-insert" type="button" title={shortcut.label} key={shortcut.key} onClick={() => insertLatex(shortcut.latex)}>
                <span className="formula-shortcut-kind">{shortcut.kind}</span>
                <InlineMath math={shortcut.latex} errorColor="#b42318" />
              </button>)}
            </div>
          </section> : null}
          {visibleLookups.length ? <section className="formula-shortcut-group">
            <span className="formula-shortcut-group-label">Source lookups</span>
            <div className="formula-shortcut-group-options">
              {visibleLookups.map((source) => <button className="formula-lookup-insert" type="button" disabled={!source.latex.trim()} title={sourceItemLabel(config, source)} key={source.id} onClick={() => insertLatex(source.latex)}>
                {source.latex.trim() ? <InlineMath math={source.latex} errorColor="#b42318" /> : sourceItemLabel(config, source)}
              </button>)}
            </div>
          </section> : null}
          {visibleVariables.length ? <section className="formula-shortcut-group">
            <span className="formula-shortcut-group-label">Source constants</span>
            <div className="formula-shortcut-group-options">
              {visibleVariables.map((source) => <button className="formula-variable-insert" type="button" disabled={!source.latex.trim()} title={sourceItemLabel(config, source)} key={source.id} onClick={() => insertLatex(source.latex)}>
                {source.latex.trim() ? <InlineMath math={source.latex} errorColor="#b42318" /> : sourceItemLabel(config, source)}
              </button>)}
            </div>
          </section> : null}
          {visibleLogic.length ? <section className="formula-shortcut-group"><span className="formula-shortcut-group-label">Logic</span><div className="formula-shortcut-group-options">
            {visibleLogic.map((entry) => <button type="button" className="formula-logic-insert" key={entry.id} title={entry.explanation} onClick={() => insertLatex(entry.latex)}><InlineMath math={entry.latex} /></button>)}
          </div></section> : null}
          {visibleResults.length ? <section className="formula-shortcut-group">
            <span className="formula-shortcut-group-label">Previous items</span>
            <div className="formula-shortcut-group-options">
              {visibleResults.map((prior, index) => <button className="formula-result-insert" type="button" title={`Formula result: ${prior.tag || prior.leftExpression}`} key={`${prior.tag}-${index}`} onClick={() => insertLatex(prior.leftExpression)}>
                {prior.tag && <span>{prior.tag}</span>}
                <InlineMath math={prior.leftExpression} errorColor="#b42318" />
              </button>)}
            </div>
          </section> : null}
            {visibleScales.length || visibleGenericUnits.length ? <section className="formula-shortcut-group">
              <span className="formula-shortcut-group-label">Spatial-scale keywords</span>
              <div className="formula-shortcut-group-options">
                {visibleScales.map((scale) => <button className="formula-scale-insert" type="button" title={`Spatial scale: ${config.spatialScaleDefinitions[scale].name}`} key={scale} onClick={() => insertLatex(config.spatialScaleDefinitions[scale].latex)}>
                  <InlineMath math={config.spatialScaleDefinitions[scale].latex} errorColor="#b42318" />
                </button>)}
                {visibleGenericUnits.map((keyword) => <button className="formula-scale-insert" type="button" title={`Generic spatial unit: ${keyword}`} key={keyword} onClick={() => insertLatex(keyword)}>
                  <InlineMath math={keyword} errorColor="#b42318" />
                </button>)}
              </div>
            </section> : null}
          </div>
        </div>
      </div>
    </div>
  );
}

type FormulaSemanticToken = {
  latex: string;
  sourceIds?: string[];
  matchLatex?: string;
  indexedScaleBases?: string[];
  groupedTransferPattern?: string;
  requiresFollowingParenthesis?: boolean;
  kind: 'source' | 'collection' | 'lookup' | 'variable' | 'result' | 'dimension' | 'scale' | 'scale-other' | 'logic' | 'scenario';
  prominent?: boolean;
  label: string;
  target?: FormulaSemanticTarget;
  originFormulaIndex?: number;
};

type IndexedFormulaSemanticToken = FormulaSemanticToken & { index: number };
type DecoratedFormula = { decorated: string; tokens: IndexedFormulaSemanticToken[] };
type FormulaTokenMatch = { index: number; latex: string };

const formulaDecorationCache = new Map<string, DecoratedFormula>();
const formulaHtmlCache = new Map<string, string>();
const formulaTokenValidityCache = new Map<string, boolean>();
const formulaTokenMatchCache = new Map<string, Map<string, boolean>>();
const indexedSourcePartsCache = new Map<string, string[]>();
const groupedTransferPatternCache = new Map<string, RegExp>();
const formulaCacheLimit = 500;

const formulaTokenTarget = (token: FormulaSemanticToken, parentTarget?: FormulaSemanticTarget) =>
  token.kind === 'dimension' && parentTarget?.kind === 'source' &&
  (!token.sourceIds || token.sourceIds.includes(parentTarget.sourceId))
    ? parentTarget
    : token.target;

const cacheFormulaResult = <T,>(cache: Map<string, T>, key: string, value: T) => {
  if (cache.size >= formulaCacheLimit) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, value);
  return value;
};

const spatialScaleFormulaTokens = (config: KpiPoolConfig, formula: string): FormulaSemanticToken[] => [
  ...spatialScaleDefinitionKeys.flatMap((scale): FormulaSemanticToken[] => {
    const definition = config.spatialScaleDefinitions[scale];
    const bases = [...new Set([definition.latex, ...(!definition.latex.includes('\\') && !/[{}]/.test(definition.latex) ? [`\\mathrm{${definition.latex}}`, `\\text{${definition.latex}}`] : [])])];
    const target: FormulaSemanticTarget = { kind: 'spatialScale', scaleKey: scale };
    return bases.flatMap((base) => [
      { latex: base, kind: 'scale' as const, label: `${definition.name}: unit being calculated`, target },
      ...indexedScaleLatex(formula, base).map((latex) => ({ latex, kind: 'scale-other' as const, label: `${definition.name}: other geographical unit`, target }))
    ]);
  }),
  ...genericSpatialUnits.flatMap((latex): FormulaSemanticToken[] => [
    { latex, kind: 'scale', label: `Spatial unit: ${latex}`, target: { kind: 'spatialScale' } },
    ...indexedScaleLatex(formula, latex).map((indexed): FormulaSemanticToken => ({ latex: indexed, kind: 'scale-other', label: `${latex}: other geographical unit`, target: { kind: 'spatialScale' } }))
  ])
];

const isFormulaIdentifierCharacter = (value: string | undefined) => Boolean(value && /[\p{L}\p{N}]/u.test(value));

const hasFormulaTokenBoundaries = (formula: string, token: string, index: number) => {
  const previous = index > 0 ? formula[index - 1] : undefined;
  const nextIndex = index + token.length;
  const next = nextIndex < formula.length ? formula[nextIndex] : undefined;
  return !(isFormulaIdentifierCharacter(token[0]) && (isFormulaIdentifierCharacter(previous) || previous === '\\')) &&
    !(isFormulaIdentifierCharacter(token[token.length - 1]) && isFormulaIdentifierCharacter(next));
};

const qualifiedFormulaTokenPrefix = (token: FormulaSemanticToken) => {
  if ((token.kind !== 'source' && token.kind !== 'collection') || token.requiresFollowingParenthesis) return undefined;
  const matchLatex = token.matchLatex ?? token.latex;
  if (!matchLatex.endsWith('}')) return undefined;
  let depth = 0;
  for (let index = matchLatex.length - 1; index >= 0; index -= 1) {
    if (matchLatex[index] === '}') depth += 1;
    if (matchLatex[index] !== '{') continue;
    depth -= 1;
    if (depth === 0) {
      return matchLatex[index - 1] === '_' ? matchLatex.slice(0, -1) : undefined;
    }
  }
  return undefined;
};

const qualifiedFormulaTokenMatch = (formula: string, prefix: string, index: number) => {
  if (formula[index + prefix.length] !== '|') return undefined;
  let depth = 1;
  for (let cursor = index + prefix.length + 1; cursor < formula.length; cursor += 1) {
    if (formula[cursor] === '{') depth += 1;
    if (formula[cursor] !== '}') continue;
    depth -= 1;
    if (depth === 0) return formula.slice(index, cursor + 1);
  }
  return undefined;
};

// Match a cited field's notation while allowing an index on its spatial units.
// Literal segments and balanced braces avoid wildcard matches across expressions.
const indexedSourceParts = (token: FormulaSemanticToken): string[] => {
  const latex = token.matchLatex ?? token.latex;
  const bases = token.indexedScaleBases;
  if (!bases?.length) return [];
  const key = JSON.stringify([latex, bases]);
  const cached = indexedSourcePartsCache.get(key);
  if (cached) return cached;
  const parts: string[] = [];
  const sortedBases = [...bases].filter(Boolean).sort((a, b) => b.length - a.length);
  let segmentStart = 0;
  for (let cursor = 0; cursor < latex.length; cursor++) {
    const base = sortedBases.find((entry) => latex.startsWith(entry, cursor) && hasFormulaTokenBoundaries(latex, entry, cursor));
    if (!base) continue;
    const end = cursor + base.length;
    // An explicitly indexed citation remains specific to that index.
    if (latex[end] !== '_') {
      parts.push(latex.slice(segmentStart, end));
      segmentStart = end;
    }
    cursor = end - 1;
  }
  if (parts.length) parts.push(latex.slice(segmentStart));
  return cacheFormulaResult(indexedSourcePartsCache, key, parts);
};

const formulaSubscriptEnd = (formula: string, start: number): number | undefined => {
  if (formula[start] !== '_') return start;
  let cursor = start + 1;
  while (/\s/.test(formula[cursor] ?? '') && cursor < formula.length) cursor++;
  if (formula[cursor] === '{') {
    let depth = 1;
    for (cursor++; cursor < formula.length; cursor++) {
      if (formula[cursor] === '\\') { cursor++; continue; }
      if (formula[cursor] === '{') depth++;
      if (formula[cursor] === '}' && --depth === 0) return cursor + 1;
    }
    return undefined;
  }
  if (formula[cursor] === '\\') {
    cursor++;
    if (/[a-zA-Z]/.test(formula[cursor] ?? '')) {
      while (/[a-zA-Z]/.test(formula[cursor] ?? '') && cursor < formula.length) cursor++;
      return cursor;
    }
    return cursor < formula.length ? cursor + 1 : undefined;
  }
  return cursor < formula.length && !/[{}_^]/.test(formula[cursor]) ? cursor + 1 : undefined;
};

const findIndexedSourceToken = (formula: string, token: FormulaSemanticToken, startIndex: number): FormulaTokenMatch | undefined => {
  const parts = indexedSourceParts(token);
  if (!parts.length) return undefined;
  let index = formula.indexOf(parts[0], startIndex);
  while (index >= 0) {
    let cursor: number | undefined = index;
    for (let partIndex = 0; partIndex < parts.length; partIndex++) {
      const part = parts[partIndex];
      if (cursor === undefined) break;
      if (partIndex === parts.length - 1 && part === '}' && formula[cursor] === '|') {
        const qualified = qualifiedFormulaTokenMatch(formula, formula.slice(index, cursor), index);
        cursor = qualified ? index + qualified.length : undefined;
        break;
      }
      if (!formula.startsWith(part, cursor)) { cursor = undefined; break; }
      cursor += part.length;
      if (partIndex < parts.length - 1) cursor = formulaSubscriptEnd(formula, cursor);
    }
    if (cursor !== undefined) {
      const latex = formula.slice(index, cursor);
      if (hasFormulaTokenBoundaries(formula, latex, index)) return { index, latex };
    }
    index = formula.indexOf(parts[0], index + 1);
  }
  return undefined;
};

const findFormulaToken = (formula: string, token: FormulaSemanticToken, startIndex: number): FormulaTokenMatch | undefined => {
  const matchLatex = token.matchLatex ?? token.latex;
  const qualifiedPrefix = qualifiedFormulaTokenPrefix(token);
  let indexedMatch = findIndexedSourceToken(formula, token, startIndex);
  if (token.groupedTransferPattern) {
    const pattern = groupedTransferPatternCache.get(token.groupedTransferPattern)
      ?? cacheFormulaResult(groupedTransferPatternCache, token.groupedTransferPattern, new RegExp(token.groupedTransferPattern, 'g'));
    pattern.lastIndex = startIndex;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(formula))) {
      if (!hasFormulaTokenBoundaries(formula, match[0], match.index)) continue;
      if (!indexedMatch || match.index < indexedMatch.index || (match.index === indexedMatch.index && match[0].length > indexedMatch.latex.length)) {
        indexedMatch = { index: match.index, latex: match[0] };
      }
      break;
    }
  }
  let index = startIndex;
  while (index < formula.length) {
    const exactIndex = formula.indexOf(matchLatex, index);
    const qualifiedIndex = qualifiedPrefix ? formula.indexOf(`${qualifiedPrefix}|`, index) : -1;
    const nextIndex = exactIndex < 0
      ? qualifiedIndex
      : qualifiedIndex < 0
        ? exactIndex
        : Math.min(exactIndex, qualifiedIndex);
    if (nextIndex < 0) return indexedMatch;
    const matchedLatex = nextIndex === qualifiedIndex && qualifiedPrefix
      ? qualifiedFormulaTokenMatch(formula, qualifiedPrefix, nextIndex)
      : matchLatex;
    if (!matchedLatex) {
      index = nextIndex + 1;
      continue;
    }
    const hasBoundaries = hasFormulaTokenBoundaries(formula, matchedLatex, nextIndex);
    const followedByParenthesis = !token.requiresFollowingParenthesis || /^\s*\(/.test(formula.slice(nextIndex + matchLatex.length));
    if (hasBoundaries && followedByParenthesis) return indexedMatch && indexedMatch.index <= nextIndex ? indexedMatch : { index: nextIndex, latex: matchedLatex };
    index = nextIndex + 1;
  }
  return indexedMatch;
};

const formulaContainsToken = (formula: string, token: FormulaSemanticToken) => {
  let matchesByToken = formulaTokenMatchCache.get(formula);
  if (!matchesByToken) {
    if (formulaTokenMatchCache.size >= formulaCacheLimit) {
      const oldestFormula = formulaTokenMatchCache.keys().next().value;
      if (oldestFormula !== undefined) formulaTokenMatchCache.delete(oldestFormula);
    }
    matchesByToken = new Map<string, boolean>();
    formulaTokenMatchCache.set(formula, matchesByToken);
  }
  const tokenKey = JSON.stringify([
    token.kind,
    token.matchLatex ?? token.latex,
    token.indexedScaleBases,
    token.groupedTransferPattern,
    Boolean(token.requiresFollowingParenthesis)
  ]);
  const cached = matchesByToken.get(tokenKey);
  if (cached !== undefined) return cached;
  const matches = Boolean(findFormulaToken(formula, token, 0));
  matchesByToken.set(tokenKey, matches);
  return matches;
};

const sourceFormulaToken = (config: KpiPoolConfig, source: KpiSourceItem): FormulaSemanticToken => {
  const lookupOpenParenthesis = source.type === 'lookup' ? source.latex.indexOf('(') : -1;
  const fieldType = source.type === 'dataField'
    ? config.dataSources.find((dataSource) => dataSource.id === source.dataSourceId)?.fields.find((field) => field.id === source.fieldId)?.dataType
    : undefined;
  const grouping = groupedTransferNotation(config, source);
  return {
    latex: source.latex,
    groupedTransferPattern: grouping?.pattern,
    indexedScaleBases: source.type === 'dataField' ? spatialScaleDefinitionKeys.flatMap((scale) => {
      const latex = config.spatialScaleDefinitions[scale].latex;
      return [latex, ...(!latex.includes('\\') && !/[{}]/.test(latex) ? [`\\mathrm{${latex}}`, `\\text{${latex}}`] : [])];
    }) : undefined,
    matchLatex: lookupOpenParenthesis > 0 ? source.latex.slice(0, lookupOpenParenthesis).trimEnd() : undefined,
    requiresFollowingParenthesis: lookupOpenParenthesis > 0,
    kind: source.type === 'variable' ? 'variable' : source.type === 'lookup' ? 'lookup' : !grouping && fieldType === 'collection' ? 'collection' : 'source',
    label: `Source: ${sourceItemTooltip(config, source)}`,
    target: { kind: 'source', sourceId: source.id }
  };
};

const sourceFormulaTokens = (config: KpiPoolConfig, source: KpiSourceItem): FormulaSemanticToken[] => {
  const token = sourceFormulaToken(config, source);
  return citationFormulaOptions(config, source).map(({ latex, role, network }) => role
    ? { ...token, latex, groupedTransferPattern: role === 'Original' ? undefined : token.groupedTransferPattern, label: `${role} · ${network} Link\n${token.label}` } : token);
};

const unusedKpiSourceIds = (config: KpiPoolConfig, kpi: KpiMetric): Set<string> => {
  const transferFields = transferFieldDependencies(kpi);
  const transferSources = new Set<string>();
  const resultTransfers = [kpi.displayTransfer, ...Object.values(kpi.spatialScales).map(scale => scale.areaTransfer)];
  const sourceTransfers = kpi.sources.flatMap(source => source.type === 'dataField' && source.transfer ? [source.transfer] : []);
  for (const transfer of [...sourceTransfers, ...resultTransfers]) {
    if (!transfer?.filter) continue;
    for (const part of transferFilterParts(kpi, transfer.filter)) {
      if (part.sourceId) transferSources.add(part.sourceId);
    }
  }
  for (const transfer of resultTransfers) {
    if (!transfer?.inputLatex || transfer.operator?.endsWith('_COUNT')) continue;
    const input = resolveTransferInput(config, kpi, transfer.inputLatex);
    if (input?.type === 'source') transferSources.add(input.sourceId);
  }
  const formulas = [
    ...kpi.description.formulas.flatMap((group) => group.items.map((item) => item.formula)),
    ...Object.values(kpi.spatialScales).filter((scale) => !scale.isBasicUnit).map((scale) => scale.areaTransfer ? scale.areaTransfer.postExpression ?? '' : scale.formula),
    kpi.displayTransfer?.postExpression ?? ''
  ].filter((formula) => formula.trim());
  return new Set(kpi.sources.filter((source) => {
    if (transferSources.has(source.id)) return false;
    if (source.type === 'dataField' && transferFields.some(field => field.dataSourceId === source.dataSourceId && field.fieldId === source.fieldId)) return false;
    return !sourceFormulaTokens(config, source).some(token => token.latex.trim() && formulas.some(formula => formulaContainsToken(formula, token)));
  }).map((source) => source.id));
};

const splitFormulaAtSafeCommas = (formula: string) => {
  if (/\\left|\\right/.test(formula)) return [formula];
  const segments: string[] = [];
  let segment = '';
  let braceDepth = 0;
  for (let index = 0; index < formula.length; index += 1) {
    const character = formula[index];
    if (character === '\\') {
      segment += character;
      if (index + 1 < formula.length) {
        segment += formula[index + 1];
        index += 1;
      }
      continue;
    }
    if (character === '{') braceDepth += 1;
    if (character === '}') braceDepth = Math.max(0, braceDepth - 1);
    segment += character;
    if ((character === ',' || character === '(') && braceDepth === 0) {
      segments.push(segment);
      segment = '';
    }
  }
  if (segment) segments.push(segment);
  return segments;
};

const decorateFormulaTokens = (formula: string, tokens: FormulaSemanticToken[]): DecoratedFormula => {
  const tokenMatchLatex = (token: FormulaSemanticToken) => token.matchLatex ?? token.latex;
  const tokenClassNames = (token: FormulaSemanticToken & { index: number }) => [
    'formula-semantic-token',
    `formula-${token.kind}-token`,
    token.prominent ? 'formula-final-result-token' : '',
    `formula-token-${token.index}`
  ].filter(Boolean).join(' ');
  const tokensByLatex = new Map<string, FormulaSemanticToken>();
  tokens.filter((token) => tokenMatchLatex(token).trim()).forEach((token) => {
    const key = tokenMatchLatex(token);
    const previous = tokensByLatex.get(key);
    if (token.kind === 'dimension' && token.sourceIds && previous?.kind === 'dimension' && previous.sourceIds) {
      tokensByLatex.set(key, { ...previous, sourceIds: [...new Set([...previous.sourceIds, ...token.sourceIds])],
        label: previous.label === token.label ? previous.label : previous.label + '\n' + token.label });
      return;
    }
    // Generic unit/scale decoration must not erase a domain's source link.
    if (token.kind === 'scale' && tokensByLatex.get(key)?.target) return;
    tokensByLatex.set(key, token);
  });
  const uniqueTokens = [...tokensByLatex.values()]
    .map((token, index) => ({ ...token, index }))
    .sort((left, right) => tokenMatchLatex(right).length - tokenMatchLatex(left).length);
  const matchingTokens = uniqueTokens.filter((token) => formulaContainsToken(formula, token));
  const cacheKey = JSON.stringify([formula, matchingTokens]);
  const cached = formulaDecorationCache.get(cacheKey);
  if (cached) return cached;
  const buildDecoratedFormula = (activeTokens: typeof uniqueTokens) => {
    const safeBreakIndexes = new Set<number>();
    let braceDepth = 0;
    for (let index = 0; index < formula.length; index += 1) {
      const character = formula[index];
      if (character === '\\') {
        index += 1;
        continue;
      }
      if (character === '{') braceDepth += 1;
      if (character === '}') braceDepth = Math.max(0, braceDepth - 1);
      if (
        (character === ',' || character === '(') &&
        braceDepth === 0 &&
        !/^\s*\\allowbreak\b/.test(formula.slice(index + 1))
      ) {
        safeBreakIndexes.add(index);
      }
    }
    const formulaRangeWithSafeBreaks = (start: number, end: number) => {
      let value = '';
      for (let index = start; index < end; index += 1) {
        value += formula[index];
        if (safeBreakIndexes.has(index)) value += ' \\allowbreak ';
      }
      return value;
    };
    const decorateNestedSemanticTokens = (parentLatex: string, parentToken: typeof uniqueTokens[number]) => {
      const nestedTokens = activeTokens.filter((token) =>
        token.index !== parentToken.index && (token.kind === 'dimension' || token.kind === 'scale' || token.kind === 'scale-other' || token.kind === 'logic' || token.kind === 'scenario')
      );
      // Filter qualifiers contain domain values too (e.g. Mode_{Link|Car}).
      const nestedSearchLatex = parentLatex;
      let nestedCursor = 0;
      let decoratedParent = '';
      while (nestedCursor < nestedSearchLatex.length) {
        let nestedMatch: typeof uniqueTokens[number] | undefined;
        let nestedOccurrence: FormulaTokenMatch | undefined;
        for (const token of nestedTokens) {
          const occurrence = findFormulaToken(nestedSearchLatex, token, nestedCursor);
          if (occurrence && (!nestedOccurrence || occurrence.index < nestedOccurrence.index || (occurrence.index === nestedOccurrence.index && occurrence.latex.length > nestedOccurrence.latex.length))) {
            nestedMatch = token;
            nestedOccurrence = occurrence;
          }
        }
        if (!nestedMatch || !nestedOccurrence) {
          decoratedParent += nestedSearchLatex.slice(nestedCursor);
          break;
        }
        decoratedParent += nestedSearchLatex.slice(nestedCursor, nestedOccurrence.index);
        const nestedLatex = nestedOccurrence.latex;
        decoratedParent += `\\htmlClass{${tokenClassNames(nestedMatch)}}{${nestedLatex}}`;
        nestedCursor = nestedOccurrence.index + nestedLatex.length;
      }
      return `${decoratedParent || nestedSearchLatex}${parentLatex.slice(nestedSearchLatex.length)}`;
    };
    let cursor = 0;
    let decorated = '';
    while (cursor < formula.length) {
      let match: (FormulaSemanticToken & { index: number }) | undefined;
      let occurrence: FormulaTokenMatch | undefined;
      for (const token of activeTokens) {
        const tokenOccurrence = findFormulaToken(formula, token, cursor);
        if (tokenOccurrence && (!occurrence || tokenOccurrence.index < occurrence.index || (tokenOccurrence.index === occurrence.index && tokenOccurrence.latex.length > occurrence.latex.length))) {
          match = token;
          occurrence = tokenOccurrence;
        }
      }
      if (!match || !occurrence) {
        decorated += formulaRangeWithSafeBreaks(cursor, formula.length);
        break;
      }
      decorated += formulaRangeWithSafeBreaks(cursor, occurrence.index);
      const matchedLatex = occurrence.latex;
      const decoratedMatch = match.kind === 'result' || match.kind === 'source' || match.kind === 'collection'
        ? decorateNestedSemanticTokens(matchedLatex, match)
        : matchedLatex;
      const precedingFormula = formula.slice(0, occurrence.index).trimEnd();
      const shouldBreakBeforeToken = (
        match.kind === 'source' ||
        match.kind === 'collection' ||
        match.kind === 'lookup' ||
        match.kind === 'variable'
      ) && precedingFormula.length > 0 && !/[=+\-*/,(]$/.test(precedingFormula);
      if (shouldBreakBeforeToken) decorated += ' \\allowbreak ';
      decorated += splitFormulaAtSafeCommas(decoratedMatch)
        .map((segment) => `\\htmlClass{${tokenClassNames(match)}}{${segment}}`)
        .join(' \\allowbreak ');
      cursor = occurrence.index + matchedLatex.length;
    }
    return decorated;
  };
  const rendersSafely = (candidateFormula: string) => {
    try {
      katex.renderToString(candidateFormula, {
        displayMode: true,
        output: 'html',
        throwOnError: true,
        strict: 'ignore',
        trust: allowFormulaSemanticClass
      });
      return true;
    } catch {
      return false;
    }
  };
  const individuallyValidTokens = matchingTokens.filter((token) => {
    const tokenLatex = tokenMatchLatex(token);
    const cacheKey = JSON.stringify([token.kind, token.prominent, tokenLatex]);
    const cached = formulaTokenValidityCache.get(cacheKey);
    if (cached !== undefined) return cached;
    return cacheFormulaResult(
      formulaTokenValidityCache,
      cacheKey,
      rendersSafely(`\\htmlClass{${tokenClassNames(token)}}{${tokenLatex}}`)
    );
  });
  const fullyDecoratedFormula = buildDecoratedFormula(individuallyValidTokens);
  // renderFormulaHtml performs the authoritative KaTeX parse and falls back to
  // the undecorated formula. Parsing the full expression here as well doubled
  // the dominant cost whenever a source token changed.
  return cacheFormulaResult(formulaDecorationCache, cacheKey, {
    decorated: fullyDecoratedFormula || formula,
    tokens: individuallyValidTokens
  });
};

const renderFormulaHtml = (formula: string, decorated: string, inline: boolean) => {
  const cacheKey = JSON.stringify([formula, decorated, inline]);
  const cached = formulaHtmlCache.get(cacheKey);
  if (cached !== undefined) return cached;
  const rendered = renderFormulaMarkup(formula, decorated, inline);
  return cacheFormulaResult(formulaHtmlCache, cacheKey, rendered);
};

type FormulaItemCatalog = {
  items: KpiFormulaItem[];
  indexByItem: Map<KpiFormulaItem, number>;
  finalItem?: KpiFormulaItem;
};

const formulaItemCatalogCache = new WeakMap<KpiMetric, FormulaItemCatalog>();

const formulaItemCatalog = (kpi: KpiMetric) => {
  const cached = formulaItemCatalogCache.get(kpi);
  if (cached) return cached;
  const items = kpi.description.formulas.flatMap((group) => group.items);
  const value = {
    items,
    indexByItem: new Map(items.map((item, index) => [item, index])),
    finalItem: items.slice().reverse().find((item) => item.formula.trim() || item.leftExpression.trim())
  };
  formulaItemCatalogCache.set(kpi, value);
  return value;
};

function InteractiveFormulaPreview({
  config: currentConfig,
  kpi: currentKpi,
  item: currentItem,
  inline = false,
  transferResult,
  highlightedFormulaIndex,
  onSemanticTarget
}: {
  config: KpiPoolConfig;
  kpi: KpiMetric;
  item: KpiFormulaItem;
  inline?: boolean;
  transferResult?: string;
  highlightedFormulaIndex?: number;
  onSemanticTarget?: (target: FormulaSemanticTarget) => void;
}) {
  const previewRef = useRef<HTMLDivElement | null>(null);
  const previewInput = useMemo(
    () => ({ config: currentConfig, kpi: currentKpi, item: currentItem }),
    [currentConfig, currentItem, currentKpi]
  );
  const { config, kpi, item } = useDeferredValue(previewInput);
  const customUnitTokens = useMemo(() => config.dataSources.flatMap((source): FormulaSemanticToken[] => {
    const unit = !source.spatialUnit ? source.customUnit?.trim() : '';
    return unit ? [{
      latex: latexIdentifier(unit),
      kind: 'scale',
      label: `Table unit: ${unit}`,
      target: { kind: 'spatialScale' }
    }] : [];
  }), [config.dataSources]);
  const dimensionTokens = useMemo(() => {
    const currentDimensionNames = new Set(kpi.dimensions.map((dimension) => dimension.name.trim().toLocaleLowerCase()).filter(Boolean));
    const sourceIdsByDimensionName = new Map<string, string[]>();
    kpi.sources.forEach((source) => {
      sourceItemDimensions(config, source).forEach((dimension) => {
        const key = dimension.name.trim().toLocaleLowerCase();
        if (!key) return;
        const sourceIds = sourceIdsByDimensionName.get(key) ?? [];
        if (!sourceIds.includes(source.id)) sourceIds.push(source.id);
        sourceIdsByDimensionName.set(key, sourceIds);
      });
    });
    return formulaDimensions(config, kpi).flatMap((dimension): FormulaSemanticToken[] => {
      const key = dimension.name.trim().toLocaleLowerCase();
      const sourceIds = sourceIdsByDimensionName.get(key) ?? [];
      const target: FormulaSemanticTarget | undefined = currentDimensionNames.has(key)
        ? { kind: 'dimension' }
        : sourceIds.length === 1
          ? { kind: 'source', sourceId: sourceIds[0] }
          : undefined;
      return [
        {
          latex: latexIdentifier(dimension.name),
          kind: 'dimension',
          label: `Dimension: ${dimension.name}`,
          target
        },
        ...dimension.options.map((option) => ({
          latex: latexIdentifier(option),
          kind: 'dimension' as const,
          label: `${dimension.name} option: ${option}`,
          target
        }))
      ];
    });
  }, [config, kpi]);
  const fieldDomainTokens = useMemo(() => formulaFieldDomains(config, kpi).flatMap((domain): FormulaSemanticToken[] =>
    [
      ...(domain.enumId ? [{ value: domain.name, label: `Domain: ${domain.name}` }] : []),
      ...(domain.groupingFields ?? []).filter(name => !domain.enumId || name !== domain.name)
        .map(name => ({ value: name, label: `Group by ${name}` })),
      ...domain.options.map((option) => ({ value: option, label: `${domain.name} option: ${option}` }))
    ].flatMap(({ value, label }) => {
      const variants = [...new Set([latexIdentifier(value), value.trim(), ...(domain.groupingFields?.length ? [groupLabelLatex(value)] : [])])].filter(Boolean);
      return variants.map((latex) => ({
        latex,
        kind: 'dimension' as const,
        label: `${label}\nSources: ${domain.sourceIds.map((id) => sourceItemLabel(config, kpi.sources.find((source) => source.id === id)!)).join('; ')}`,
        sourceIds: domain.sourceIds,
        // Shared domains still have a traceable origin. Nested occurrences use
        // their enclosing source when it cites this domain; otherwise use the first citation.
        target: { kind: 'source' as const, sourceId: domain.sourceIds[0] }
      }));
    })
  ), [config, kpi]);
  const referencedKpiNames = JSON.stringify(kpi.sources
    .filter((source) => source.type === 'kpi')
    .map((source) => {
      const referencedKpi = config.kpis.find((entry) => entry.id === source.kpiId);
      return [source.kpiId, referencedKpi?.name ?? 'Missing KPI', referencedKpi?.dimensions ?? []];
    }));
  const sourceTokens = useMemo(() => kpi.sources.flatMap((source) => sourceFormulaTokens(config, source)), [config.dataSources, config.valueEnums, config.lookups, config.variables, config.spatialScaleDefinitions, kpi.sources, referencedKpiNames]);
  const itemCatalog = formulaItemCatalog(kpi);
  const regularFormulaItems = itemCatalog.items;
  const finalFormulaItem = itemCatalog.finalItem;
  const currentFormulaIndex = itemCatalog.indexByItem.get(item) ?? -1;
  const priorItems = currentFormulaIndex >= 0 ? regularFormulaItems.slice(0, currentFormulaIndex) : regularFormulaItems;
  const priorItemsKey = JSON.stringify(priorItems.map((prior) => [itemCatalog.indexByItem.get(prior), prior.leftExpression, prior.tag]));
  const priorItemTokens = useMemo(() => priorItems.map((prior): FormulaSemanticToken => {
    const formulaIndex = itemCatalog.indexByItem.get(prior) ?? -1;
    return {
      latex: prior.leftExpression,
      kind: 'result',
      prominent: prior === finalFormulaItem,
      label: `Previous formula: ${prior.tag || 'Untitled formula'}`,
      target: formulaIndex >= 0 ? { kind: 'formula', formulaIndex } : undefined
    };
  }), [finalFormulaItem, priorItemsKey]);
  const semantic = useMemo(
    () => decorateFormulaTokens(item.formula, [
      ...sourceTokens,
      ...dimensionTokens,
      ...fieldDomainTokens,
      ...spatialScaleFormulaTokens(config, item.formula),
      ...config.logic.map((entry): FormulaSemanticToken => ({ latex: entry.latex, kind: 'logic', label: `Logic: ${entry.explanation || entry.latex}`, target: { kind: 'logic', logicId: entry.id } })),
      ...customUnitTokens,
      ...priorItemTokens,
      ...scenarioFormulaTokens(kpi),
      ...(transferResult ? [{ latex: transferResult, kind: 'result' as const, label: 'Transfer result' }] : []),
      {
        latex: item.leftExpression,
        kind: 'result' as const,
        prominent: item === finalFormulaItem,
        label: `Formula tag: ${item.tag.trim() || 'Untitled formula'}`,
        originFormulaIndex: currentFormulaIndex >= 0 ? currentFormulaIndex : undefined
      }
    ]),
    [config.spatialScaleDefinitions, config.logic, kpi.scenarioNames, currentFormulaIndex, customUnitTokens, dimensionTokens, fieldDomainTokens, finalFormulaItem, item, item.formula, item.leftExpression, item.tag, priorItemTokens, sourceTokens, transferResult]
  );
  const renderedHtml = useMemo(
    () => renderFormulaHtml(item.formula, semantic.decorated, inline),
    [inline, item.formula, semantic.decorated]
  );

  useEffect(() => {
    const container = previewRef.current;
    const renderedFormula = container?.querySelector<HTMLElement>('.katex-html');
    if (!container || !renderedFormula) return undefined;

    renderedFormula.classList.remove('has-formula-continuation-indent');
    renderedFormula.style.removeProperty('--formula-continuation-indent');

    const leftExpression = item.leftExpression.trim();
    if (!leftExpression || !item.rightExpression.trim()) return undefined;

    const leftTemplate = document.createElement('template');
    leftTemplate.innerHTML = renderFormulaHtml(leftExpression, leftExpression, true);
    const leftEqualsCount = [...leftTemplate.content.querySelectorAll<HTMLElement>('.mrel')]
      .filter((element) => element.textContent?.trim() === '=').length;
    const connector = [...renderedFormula.querySelectorAll<HTMLElement>('.mrel')]
      .filter((element) => element.textContent?.trim() === '=')[leftEqualsCount];
    const connectorBase = connector?.closest<HTMLElement>('.base');
    if (!connectorBase) return undefined;

    let active = true;
    let frame: number | null = null;
    const measure = () => {
      if (!active) return;
      frame = null;
      const formulaRect = renderedFormula.getBoundingClientRect();
      const connectorRect = connectorBase.getBoundingClientRect();
      const rootFontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const indentationCap = Math.min(container.clientWidth * 0.28, rootFontSize * 10);
      const indentation = Math.max(0, Math.min(connectorRect.right - formulaRect.left, indentationCap));
      const nextIndentation = `${Math.round(indentation * 10) / 10}px`;
      if (renderedFormula.style.getPropertyValue('--formula-continuation-indent') !== nextIndentation) {
        renderedFormula.style.setProperty('--formula-continuation-indent', nextIndentation);
      }
      renderedFormula.classList.toggle('has-formula-continuation-indent', indentation > 0);
    };

    const scheduleMeasure = () => {
      if (!active || frame !== null) return;
      frame = window.requestAnimationFrame(measure);
    };

    scheduleMeasure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(scheduleMeasure);
    observer?.observe(container);
    void document.fonts?.ready.then(scheduleMeasure);

    return () => {
      active = false;
      if (frame !== null) window.cancelAnimationFrame(frame);
      observer?.disconnect();
      renderedFormula.classList.remove('has-formula-continuation-indent');
      renderedFormula.style.removeProperty('--formula-continuation-indent');
    };
  }, [item.leftExpression, item.rightExpression, renderedHtml]);

  useEffect(() => {
    const container = previewRef.current;
    if (!container) return;
    const cleanups: Array<() => void> = [];
    container.querySelectorAll<HTMLElement>('.is-formula-origin-highlighted').forEach((element) => {
      element.classList.remove('is-formula-origin-highlighted');
    });
    semantic.tokens.forEach((token) => {
      const elements = [...container.querySelectorAll<HTMLElement>(`.formula-token-${token.index}`)];
      if (highlightedFormulaIndex !== undefined && token.originFormulaIndex === highlightedFormulaIndex) {
        elements[0]?.classList.add('is-formula-origin-highlighted');
      }
      elements.forEach((element) => {
        element.title = token.label;
        element.tabIndex = 0;
        if (!token.target || (!onSemanticTarget && token.target.kind !== 'logic' && token.target.kind !== 'spatialScale')) return;
        element.classList.add('is-actionable');
        element.setAttribute('role', 'button');
        const activate = (event: Event) => {
          const closestSemanticToken = event.target instanceof Element
            ? event.target.closest('.formula-semantic-token') as HTMLElement | null
            : null;
          if (closestSemanticToken && closestSemanticToken !== element && closestSemanticToken.classList.contains('is-actionable')) return;
          let semanticTarget = token.target;
          if (token.kind === 'dimension') {
            const parentSourceElement = element.parentElement?.closest('.formula-source-token, .formula-collection-token, .formula-lookup-token, .formula-variable-token') as HTMLElement | null;
            const parentIndexClass = parentSourceElement
              ? [...parentSourceElement.classList].find((className) => className.startsWith('formula-token-'))
              : undefined;
            const parentIndex = parentIndexClass ? Number.parseInt(parentIndexClass.slice('formula-token-'.length), 10) : Number.NaN;
            const parentTarget = Number.isNaN(parentIndex) ? undefined : semantic.tokens.find((entry) => entry.index === parentIndex)?.target;
            semanticTarget = formulaTokenTarget(token, parentTarget);
          }
          if (!semanticTarget) return;
          event.stopPropagation();
          if (semanticTarget.kind === 'logic') window.dispatchEvent(new CustomEvent('kpi-open-logic', { detail: semanticTarget.logicId }));
          else if (semanticTarget.kind === 'spatialScale') window.dispatchEvent(new CustomEvent('kpi-open-spatial-scale', { detail: semanticTarget.scaleKey }));
          else onSemanticTarget?.(semanticTarget);
        };
        const handleKeyDown = (event: KeyboardEvent) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          activate(event);
        };
        element.addEventListener('click', activate, true);
        element.addEventListener('keydown', handleKeyDown);
        cleanups.push(() => {
          element.removeEventListener('click', activate, true);
          element.removeEventListener('keydown', handleKeyDown);
        });
      });
    });
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [highlightedFormulaIndex, onSemanticTarget, semantic]);

  if (inline) {
    return <div className="interactive-inline-formula" ref={previewRef} role="math" aria-label={item.formula} dangerouslySetInnerHTML={{ __html: renderedHtml }} />;
  }

  return (
    <section className="formula-preview compact interactive-formula-preview" ref={previewRef} role="math" aria-label={item.formula}>
      {item.formula.trim() ? (
        <div className="formula-render-wrap">
          <div className="katex-custom-block" dangerouslySetInnerHTML={{ __html: renderedHtml }} />
        </div>
      ) : <span className="subtle-text">Formula preview</span>}
    </section>
  );
}

function RowUseCaseGroupChip({
  availableUseCases,
  entry,
  userGroupLabel,
  onToggleUseCase
}: {
  availableUseCases: { id: string; label: string; description?: string; userGroup?: string }[];
  entry: KpiUserGroupUseCase;
  userGroupLabel: string;
  onToggleUseCase: (useCase: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const controlRef = useCloseOnOutsideClick<HTMLDivElement>(open, () => setOpen(false));

  return (
    <div className="use-case-group-chip-control" ref={controlRef}>
      <button className="use-case-group-chip" type="button" onClick={() => setOpen((next) => !next)}>
        <span>{userGroupLabel}</span>
        <strong>{entry.useCases.length}</strong>
      </button>
      {open ? (
        <div className="popup-surface cell-enum-popover use-case-chip-popover">
          <div className="popover-title">{userGroupLabel} use cases</div>
          {availableUseCases.length === 0 ? <span className="empty-option">No use cases defined.</span> : null}
          {availableUseCases.map((useCase) => (
            <label className="check-row" key={useCase.id}>
              <input
                type="checkbox"
                checked={entry.useCases.includes(useCase.id)}
                onChange={() => onToggleUseCase(useCase.id)}
              />
              <span>{useCase.label}</span>
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function RowUseCaseSelect({
  config,
  entries,
  onChange
}: {
  config: KpiPoolConfig;
  entries: KpiUserGroupUseCase[];
  onChange: (next: KpiUserGroupUseCase[]) => void;
}) {
  const [groupPickerOpen, setGroupPickerOpen] = useState(false);
  const groupPickerRef = useCloseOnOutsideClick<HTMLDivElement>(groupPickerOpen, () => setGroupPickerOpen(false));
  const selectedUserGroups = entries.map((entry) => entry.userGroup);

  const setUserGroups = (nextUserGroups: string[]) => {
    onChange(
      nextUserGroups.map((userGroup) => {
        const existing = entries.find((entry) => entry.userGroup === userGroup);
        return existing ?? { userGroup, useCases: [] };
      })
    );
  };

  const setUseCases = (userGroup: string, useCases: string[]) => {
    onChange(entries.map((entry) => (entry.userGroup === userGroup ? { ...entry, useCases } : entry)));
  };

  const toggleUserGroup = (userGroup: string) => {
    setUserGroups(
      selectedUserGroups.includes(userGroup)
        ? selectedUserGroups.filter((id) => id !== userGroup)
        : [...selectedUserGroups, userGroup]
    );
  };

  const toggleUseCase = (entry: KpiUserGroupUseCase, useCase: string) => {
    setUseCases(
      entry.userGroup,
      entry.useCases.includes(useCase) ? entry.useCases.filter((id) => id !== useCase) : [...entry.useCases, useCase]
    );
  };

  return (
    <div className="grouped-use-case-control">
      <div className="use-case-chip-list">
        {entries.map((entry) => {
          const userGroup = config.enums.userGroup.find((option) => option.id === entry.userGroup);
          const availableUseCases = config.enums.useCase.filter((option) => option.userGroup === entry.userGroup);
          return (
            <RowUseCaseGroupChip
              availableUseCases={availableUseCases}
              entry={entry}
              key={entry.userGroup}
              userGroupLabel={userGroup?.label ?? 'User group'}
              onToggleUseCase={(useCase) => toggleUseCase(entry, useCase)}
            />
          );
        })}
        <div className="use-case-group-picker-control" ref={groupPickerRef}>
          <button
            className="use-case-add-group-button"
            type="button"
            aria-label="Edit user groups for row"
            title="Edit user groups"
            onClick={() => setGroupPickerOpen((next) => !next)}
          >
            <Plus size={12} aria-hidden="true" />
          </button>
          {groupPickerOpen ? (
            <div className="popup-surface cell-enum-popover use-case-group-picker-popover">
              <div className="popover-title">User groups</div>
              {config.enums.userGroup.length === 0 ? <span className="empty-option">No user groups defined.</span> : null}
              {config.enums.userGroup.map((userGroup) => (
                <label className="check-row" key={userGroup.id}>
                  <input
                    type="checkbox"
                    checked={selectedUserGroups.includes(userGroup.id)}
                    onChange={() => toggleUserGroup(userGroup.id)}
                  />
                  <span>{userGroup.label}</span>
                </label>
              ))}
            </div>
          ) : null}
        </div>
        {entries.length === 0 ? <span className="subtle-text use-case-empty">Select user groups.</span> : null}
      </div>
    </div>
  );
}

function RowPerformanceAreaSelect({
  config,
  kpi,
  filters,
  assignment,
  onChange
}: {
  config: KpiPoolConfig;
  kpi: KpiMetric;
  filters: ColumnFilters;
  assignment?: UseCaseAssignment;
  onChange: (next: KpiMetric) => void;
}) {
  const targetUseCases = targetPerformanceAreaUseCases(config, kpi, filters, assignment);
  const options = performanceAreaOptionsForUseCases(config, targetUseCases)
    .map((option) => ({ ...option, groupLabel: assignment ? undefined : option.groupLabel }));
  const selected = scopedPerformanceAreas(kpi, targetUseCases, false);
  return (
    <RowEnumSelect
      config={config}
      category="performanceArea"
      showCount={!assignment}
      selected={selected}
      options={options}
      onChange={(performanceAreas) => onChange(setPerformanceAreasForUseCases(config, kpi, targetUseCases, performanceAreas))}
    />
  );
}

function TransferExpressionEditor({ config, kpi, scale, transfer, priorItems, onChange, onSemanticTarget }: {
  config: KpiPoolConfig;
  kpi: KpiMetric;
  scale: SpatialScaleKey;
  transfer: AreaTransfer;
  priorItems: KpiFormulaItem[];
  onChange: (edits: Pick<AreaTransfer, 'resultLatex' | 'postExpression'>) => void;
  onSemanticTarget: (target: FormulaSemanticTarget) => void;
}) {
  const result = transfer.resultLatex ?? '';
  const expression = transfer.postExpression ?? '';
  const [draftName, setDraftName] = useState(result);
  const [editing, setEditing] = useState(false);
  const editorId = useId();
  useEffect(() => setDraftName(result), [result]);
  const preview = (value: string, symbol = result) => <InteractiveFormulaPreview inline config={config} kpi={kpi}
    item={transferExpressionItem(value)} transferResult={symbol.trim()} onSemanticTarget={onSemanticTarget} />;
  const commitName = () => {
    const name = draftName.trim();
    setDraftName(name);
    if (name === result) return;
    const renamed = result.trim() && name && expression
      ? kpiSymbolReplacer(kpi, result.trim(), name)(expression) : expression;
    onChange({ resultLatex: name || undefined, postExpression: renamed || undefined });
  };
  return <div className="transfer-expression">
    <div className="transfer-expression-row">
      <label><span>Result LaTeX</span>
        <input className="latex-code-editor" value={draftName} placeholder={`x_{${config.spatialScaleDefinitions[scale].latex}}`}
          spellCheck={false} aria-label="Transfer result LaTeX" onChange={event => setDraftName(event.target.value)}
          onBlur={commitName} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
      </label>
      {draftName.trim() && preview(draftName, draftName)}
      <button type="button" className="link-transfer-action" aria-expanded={editing} aria-controls={editing ? editorId : undefined}
        onClick={() => setEditing(!editing)}>
        {editing ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        {expression.trim() || editing ? 'Final expression' : 'Add final expression'}
      </button>
    </div>
    {editing ? <div className="transfer-expression-body" id={editorId}>
      <FormulaExpressionEditor config={config} kpi={kpi} rightOnly spatialScale={scale} priorItems={priorItems}
        item={transferExpressionItem(expression)} transferResult={result.trim()}
        onChange={({ rightExpression }) => onChange({ resultLatex: result || undefined, postExpression: rightExpression || undefined })} />
      {expression.trim() && preview(expression)}
    </div> : expression.trim() ? preview(expression) : null}
  </div>;
}

function SpatialScaleMatrix({
  config,
  kpi,
  onChange,
  onSemanticTarget
}: {
  config: KpiPoolConfig;
  kpi: KpiMetric;
  onChange: (changes: Partial<KpiMetric>) => void;
  onSemanticTarget: (target: FormulaSemanticTarget) => void;
}) {
  const normalFormulaItems = kpi.description.formulas.flatMap((group) => group.items);
  const renderInputLatex = (latex: string) => <InteractiveFormulaPreview config={config} kpi={kpi} inline
    item={transferExpressionItem(latex)} onSemanticTarget={onSemanticTarget} />;
  const updateScale = (scale: SpatialScaleKey, partial: Partial<KpiMetric['spatialScales'][SpatialScaleKey]>) =>
    onChange({ spatialScales: {
      ...kpi.spatialScales,
      [scale]: { ...kpi.spatialScales[scale], ...partial }
    } });

  return (
    <section className="spatial-scale-formula-panel">
      <div className="spatial-scale-panel-heading">
        <strong>Spatial scale calculations</strong>
        <span>Define how the KPI is calculated at each applicable scale.</span>
      </div>
      {spatialScaleKeys.map((scale) => {
        const scaleValue = kpi.spatialScales[scale];
        const canTransfer = supportsAreaTransfer(kpi, scale);
        const item = spatialScaleFormulaItem(config, scale, scaleValue);
        const result = scale === 'link' ? kpi.displayTransfer : scaleValue.areaTransfer;
        const expressionEditor = result && <TransferExpressionEditor config={config} kpi={kpi} scale={scale} transfer={result}
          priorItems={normalFormulaItems} onSemanticTarget={onSemanticTarget} onChange={edits => {
            if (scale === 'link' && kpi.displayTransfer) onChange({ displayTransfer: { ...kpi.displayTransfer, ...edits } });
            else if (scaleValue.areaTransfer) updateScale(scale, { areaTransfer: { ...scaleValue.areaTransfer, ...edits } });
          }} />;
        return (
          <section className={`spatial-scale-formula-card ${scaleValue.applicable ? 'is-applicable' : ''} ${scaleValue.applicable && !scaleValue.isBasicUnit ? 'has-formula' : ''}`} key={scale}>
            <div className="spatial-scale-card-heading">
              <strong>{config.spatialScaleDefinitions[scale].name}</strong>
              <label className="spatial-scale-check">
                <input
                  type="checkbox"
                  checked={scaleValue.applicable}
                  onChange={(event) => updateScale(scale, {
                    applicable: event.target.checked,
                    isBasicUnit: event.target.checked ? scaleValue.isBasicUnit : false
                  })}
                />
                <span>Applicable</span>
              </label>
              <label className="spatial-scale-check">
                <input
                  type="checkbox"
                  checked={scaleValue.isBasicUnit}
                  disabled={!scaleValue.applicable}
                  onChange={(event) => updateScale(scale, event.target.checked
                    ? { isBasicUnit: true, formula: '', leftExpression: '', rightExpression: '' }
                    : { isBasicUnit: false })}
                />
                <span>Basic unit</span>
              </label>
              {scale === 'link' && scaleValue.applicable && scaleValue.isBasicUnit ? (
                <label className="basic-link-network">Network
                  <LinkNetworkSelect label="Basic link network" value={kpi.linkNetwork}
                    onChange={network => onChange(withBasicLinkNetwork(kpi, network))} />
                </label>
              ) : null}
              {canTransfer ? <div className="scale-method-switch" role="group" aria-label={`${config.spatialScaleDefinitions[scale].name} calculation method`}>
                <button type="button" aria-pressed={!scaleValue.areaTransfer}
                  onClick={() => { if (scaleValue.areaTransfer) updateScale(scale, { areaTransfer: undefined }); }}>Equation</button>
                <button type="button" aria-pressed={Boolean(scaleValue.areaTransfer)}
                  onClick={() => { if (!scaleValue.areaTransfer) updateScale(scale, { areaTransfer: {} }); }}><TransferTypeBadge group="L2Z" /> operator</button>
              </div> : null}
            </div>
            {scale === 'link' && scaleValue.applicable && scaleValue.isBasicUnit ? <DisplayTransferEditor config={config} kpi={kpi} renderInputLatex={renderInputLatex}
              onChange={(displayTransfer) => onChange({ displayTransfer, legacyOsmTransferPending: undefined })}>{expressionEditor}</DisplayTransferEditor> : null}
            {canTransfer && scaleValue.areaTransfer ? (
              <AreaTransferEditor config={config} kpi={kpi} scale={scale} renderInputLatex={renderInputLatex}
                onChange={(areaTransfer) => updateScale(scale, { areaTransfer })}>{expressionEditor}</AreaTransferEditor>
            ) : scaleValue.applicable && !scaleValue.isBasicUnit ? (
              <div className="spatial-scale-formula-body">
                <FormulaExpressionEditor
                  config={config}
                  kpi={kpi}
                  item={item}
                  priorItems={normalFormulaItems}
                  rightOnly
                  spatialScale={scale}
                  onChange={(partial) => updateScale(scale, {
                    formula: partial.formula ?? scaleValue.formula,
                    leftExpression: '',
                    rightExpression: partial.rightExpression ?? scaleValue.rightExpression
                  })}
                />
                <InteractiveFormulaPreview config={config} kpi={kpi} item={item} onSemanticTarget={onSemanticTarget} />
                <details className="formula-explanations spatial-scale-explanation">
                  <summary title="Show aggregation explanation"><Info size={13} aria-hidden="true" /><span>Aggregation explanation</span></summary>
                  <label className="field">
                    <span>Explanation</span>
                    <DebouncedTextarea
                      rows={2}
                      value={scaleValue.aggregationMethod}
                      placeholder="Explain the aggregation method, assumptions, or interpretation..."
                      onValueChange={(aggregationMethod) => updateScale(scale, { aggregationMethod })}
                    />
                  </label>
                </details>
              </div>
            ) : null}
          </section>
        );
      })}
    </section>
  );
}

function ExpandedKpiEditor({
  config,
  kpi,
  onChange,
  onEditLibrarySource,
  onViewKpi,
  onSemanticTarget,
  transientHighlightedSource
}: {
  config: KpiPoolConfig;
  kpi: KpiMetric;
  onChange: (next: KpiMetric) => void;
  onEditLibrarySource: (target: SourceLibraryEditTarget) => void;
  onViewKpi: (kpiId: string) => void;
  onSemanticTarget: (target: FormulaSemanticTarget) => void;
  transientHighlightedSource?: FormulaSourceHighlight;
}) {
  const patch = (partial: Partial<KpiMetric>) => onChange({ ...kpi, ...partial });
  const [formulaDrag, setFormulaDrag] = useState<{ groupIndex: number; itemIndex: number } | null>(null);
  const [formulaDragOver, setFormulaDragOver] = useState<{
    groupIndex: number;
    itemIndex: number;
    position: DropPosition;
  } | null>(null);
  const [formulaGroupDrag, setFormulaGroupDrag] = useState<number | null>(null);
  const [formulaGroupDragOver, setFormulaGroupDragOver] = useState<{ groupIndex: number; position: DropPosition } | null>(null);
  const [collapsedFormulaGroupIndexes, setCollapsedFormulaGroupIndexes] = useState<number[]>([]);
  const [activeExpandedPanel, setActiveExpandedPanel] = useState<'formulae' | 'sources' | 'scales'>('formulae');
  useEffect(() => {
    if (transientHighlightedSource) setActiveExpandedPanel('sources');
  }, [transientHighlightedSource?.requestId]);
  const handleSemanticTarget = useCallback((target: FormulaSemanticTarget) => {
    if (target.kind === 'source') setActiveExpandedPanel('sources');
    onSemanticTarget(target);
  }, [onSemanticTarget]);
  const updateFormulaGroups = (updater: (groups: KpiFormulaGroup[]) => KpiFormulaGroup[]) => {
    patch({
      description: {
        ...kpi.description,
        formulas: updater(kpi.description.formulas)
      }
    });
  };

  const updateFormulaGroup = (groupIndex: number, partial: Partial<KpiFormulaGroup>) => {
    updateFormulaGroups((groups) => groups.map((group, index) => (index === groupIndex ? { ...group, ...partial } : group)));
  };

  const updateFormulaItem = (groupIndex: number, itemIndex: number, partial: Partial<KpiFormulaItem>) => {
    const groups = kpi.description.formulas;
    const formulas = groups.map((group, index) => index === groupIndex ? {
      ...group, items: group.items.map((item, i) => i === itemIndex ? { ...item, ...partial } : item)
    } : group);
    const oldLeft = groups[groupIndex].items[itemIndex].leftExpression.trim();
    const newLeft = partial.leftExpression?.trim();
    const description = { ...kpi.description, formulas };
    if (!newLeft || newLeft === oldLeft || formulas.some(group => group.items.some(item => item.leftExpression.trim() === oldLeft))) {
      patch({ description });
      return;
    }
    const replaceOutput = kpiSymbolReplacer(kpi, oldLeft, newLeft);
    const renameReferences = <T extends AreaTransfer | undefined,>(transfer: T): T => {
      let updated = mapEquationWeight(transfer, expression => expression.trim() === oldLeft ? newLeft : expression);
      if (updated?.inputLatex?.trim() === oldLeft && resolveTransferInput(config, kpi, oldLeft)?.type === 'equation') {
        updated = { ...updated, inputLatex: newLeft };
      }
      if (!updated?.postExpression || updated.resultLatex?.trim() === oldLeft) return updated;
      const postExpression = replaceOutput(updated.postExpression);
      return postExpression === updated.postExpression ? updated : { ...updated, postExpression };
    };
    const spatialScales = { ...kpi.spatialScales };
    for (const scale of spatialScaleKeys) {
      const value = spatialScales[scale];
      const areaTransfer = renameReferences(value.areaTransfer);
      if (areaTransfer !== value.areaTransfer) spatialScales[scale] = { ...value, areaTransfer };
    }
    patch({ description, spatialScales, displayTransfer: renameReferences(kpi.displayTransfer) });
  };

  const addFormulaGroup = (insertionIndex = kpi.description.formulas.length) => {
    updateFormulaGroups((groups) => {
      const index = Math.max(0, Math.min(insertionIndex, groups.length));
      setCollapsedFormulaGroupIndexes((current) => current.map((collapsedIndex) =>
        collapsedIndex >= index ? collapsedIndex + 1 : collapsedIndex
      ));
      return [...groups.slice(0, index), createBlankFormulaGroup(groups.length), ...groups.slice(index)];
    });
  };

  const deleteFormulaGroup = (groupIndex: number) => {
    setCollapsedFormulaGroupIndexes((current) => current
      .filter((collapsedIndex) => collapsedIndex !== groupIndex)
      .map((collapsedIndex) => collapsedIndex > groupIndex ? collapsedIndex - 1 : collapsedIndex));
    updateFormulaGroups((groups) => groups.filter((_, index) => index !== groupIndex));
  };

  const moveFormulaGroup = (sourceIndex: number, targetIndex: number, position: DropPosition) => {
    updateFormulaGroups((groups) => {
      if (sourceIndex === targetIndex || !groups[sourceIndex] || !groups[targetIndex]) {
        return groups;
      }

      const nextGroups = [...groups];
      const [moved] = nextGroups.splice(sourceIndex, 1);
      let insertionIndex = targetIndex + (position === 'after' ? 1 : 0);
      if (sourceIndex < insertionIndex) {
        insertionIndex -= 1;
      }
      insertionIndex = Math.max(0, Math.min(insertionIndex, nextGroups.length));
      nextGroups.splice(insertionIndex, 0, moved);
      setCollapsedFormulaGroupIndexes((current) => {
        const originalIndexes = groups.map((_, index) => index);
        const [movedOriginalIndex] = originalIndexes.splice(sourceIndex, 1);
        originalIndexes.splice(insertionIndex, 0, movedOriginalIndex);
        return originalIndexes.flatMap((originalIndex, index) => current.includes(originalIndex) ? [index] : []);
      });
      return nextGroups;
    });
  };

  const addFormulaItem = (groupIndex: number, insertionIndex?: number) => {
    updateFormulaGroups((groups) =>
      groups.map((group, index) => {
        if (index !== groupIndex) return group;
        const targetIndex = Math.max(0, Math.min(insertionIndex ?? group.items.length, group.items.length));
        return {
          ...group,
          items: [...group.items.slice(0, targetIndex), createBlankFormulaItem(group.items.length), ...group.items.slice(targetIndex)]
        };
      })
    );
  };

  const deleteFormulaItem = (groupIndex: number, itemIndex: number) => {
    updateFormulaGroups((groups) =>
      groups.map((group, index) =>
        index === groupIndex ? { ...group, items: group.items.filter((_, formulaIndex) => formulaIndex !== itemIndex) } : group
      )
    );
  };

  const updateFormulaTerm = (
    groupIndex: number,
    itemIndex: number,
    termIndex: number,
    partial: Partial<KpiFormulaTerm>
  ) => {
    updateFormulaGroups((groups) =>
      groups.map((group, index) =>
        index === groupIndex
          ? {
              ...group,
              items: group.items.map((item, formulaIndex) =>
                formulaIndex === itemIndex
                  ? {
                      ...item,
                      terms: item.terms.map((term, currentTermIndex) =>
                        currentTermIndex === termIndex ? { ...term, ...partial } : term
                      )
                    }
                  : item
              )
            }
          : group
      )
    );
  };

  const addFormulaTerm = (groupIndex: number, itemIndex: number) => {
    updateFormulaItem(groupIndex, itemIndex, {
      terms: [...kpi.description.formulas[groupIndex].items[itemIndex].terms, createBlankFormulaTerm()]
    });
  };

  const deleteFormulaTerm = (groupIndex: number, itemIndex: number, termIndex: number) => {
    updateFormulaItem(groupIndex, itemIndex, {
      terms: kpi.description.formulas[groupIndex].items[itemIndex].terms.filter((_, index) => index !== termIndex)
    });
  };

  const moveFormulaItem = (
    source: { groupIndex: number; itemIndex: number },
    target: { groupIndex: number; itemIndex: number; position: DropPosition }
  ) => {
    updateFormulaGroups((groups) => {
      const nextGroups = groups.map((group) => ({ ...group, items: [...group.items] }));
      const sourceGroup = nextGroups[source.groupIndex];
      const targetGroup = nextGroups[target.groupIndex];
      if (!sourceGroup || !targetGroup || !sourceGroup.items[source.itemIndex]) {
        return groups;
      }

      const [moved] = sourceGroup.items.splice(source.itemIndex, 1);
      let insertionIndex = target.itemIndex + (target.position === 'after' ? 1 : 0);
      if (source.groupIndex === target.groupIndex && source.itemIndex < insertionIndex) {
        insertionIndex -= 1;
      }
      insertionIndex = Math.max(0, Math.min(insertionIndex, targetGroup.items.length));
      targetGroup.items.splice(insertionIndex, 0, moved);
      return nextGroups;
    });
  };

  const dropFormulaItem = (groupIndex: number, itemIndex: number, position: DropPosition) => {
    if (formulaDrag) {
      moveFormulaItem(formulaDrag, { groupIndex, itemIndex, position });
    }
    setFormulaDrag(null);
    setFormulaDragOver(null);
  };

  const dropFormulaGroup = (groupIndex: number, position: DropPosition) => {
    if (formulaGroupDrag !== null) {
      moveFormulaGroup(formulaGroupDrag, groupIndex, position);
    }
    setFormulaGroupDrag(null);
    setFormulaGroupDragOver(null);
  };
  const allFormulaItems = kpi.description.formulas.flatMap((group) => group.items);
  const hasFormula = allFormulaItems.some((item) => item.formula.trim());

  return (
    <div className="expanded-editor">
      <div className="expanded-editor-tabs" role="tablist" aria-label="Expanded KPI editor sections">
        <button
          className={activeExpandedPanel === 'formulae' ? 'is-active' : ''}
          type="button"
          role="tab"
          aria-selected={activeExpandedPanel === 'formulae'}
          aria-controls={`formulae-panel-${kpi.id}`}
          onClick={() => setActiveExpandedPanel('formulae')}
        >
          Formulae
        </button>
        <button
          className={activeExpandedPanel === 'sources' ? 'is-active' : ''}
          type="button"
          role="tab"
          aria-selected={activeExpandedPanel === 'sources'}
          aria-controls={`sources-panel-${kpi.id}`}
          onClick={() => setActiveExpandedPanel('sources')}
        >
          Sources
        </button>
        <button
          className={activeExpandedPanel === 'scales' ? 'is-active' : ''}
          type="button"
          role="tab"
          aria-selected={activeExpandedPanel === 'scales'}
          aria-controls={`scales-panel-${kpi.id}`}
          onClick={() => setActiveExpandedPanel('scales')}
        >
          Spatial Scales
        </button>
      </div>
      <section className="expanded-section wide formulae-expanded-column">
        <label className="field expanded-independent expanded-overview">
          <DebouncedTextarea
            aria-label="Full overview"
            rows={2}
            value={kpi.description.overview}
            onValueChange={(overview) =>
              patch({
                description: {
                  ...kpi.description,
                  overview
                }
              })
            }
          />
        </label>
        <section
          className={`formula-items-panel expanded-tab-panel formulae-tab-panel ${activeExpandedPanel === 'formulae' ? 'is-active' : 'is-inactive'}`}
          id={`formulae-panel-${kpi.id}`}
          role="tabpanel"
        >
          <div className="formula-items-heading">
            <span>Formula groups</span>
            {kpi.spatialScales.link.isBasicUnit && kpi.linkNetwork ? <small>
              Result by <NetworkBadge network={kpi.linkNetwork} /> {config.spatialScaleDefinitions.link.name}
            </small> : null}
          </div>
          {!hasFormula ? (
            <label className="field formula-comment-field">
              <span>Comment when no formula is required</span>
              <DebouncedTextarea
                rows={2}
                value={kpi.description.formulaComment}
                placeholder="Direct from source, reported value, analyst input…"
                onValueChange={(formulaComment) => patch({
                  description: { ...kpi.description, formulaComment }
                })}
              />
            </label>
          ) : null}
          {kpi.description.formulas.length === 0 ? <span className="subtle-text">No formula groups.</span> : null}
          {kpi.description.formulas.flatMap((group, groupIndex) => {
            const isFormulaGroupExpanded = !collapsedFormulaGroupIndexes.includes(groupIndex);
            const formulaGroupContentId = `formula-group-content-${kpi.id}-${groupIndex}`;
            return [
            <button className="list-insert-divider formula-group-insert-divider" type="button" key={`insert-formula-group-${groupIndex}`} onClick={() => addFormulaGroup(groupIndex)}><Plus size={11} aria-hidden="true" />Add group here</button>,
            <section
              className={`formula-group-editor ${isFormulaGroupExpanded ? '' : 'is-collapsed'} ${
                formulaGroupDragOver?.groupIndex === groupIndex && formulaGroupDragOver.position === 'before'
                  ? 'drag-over-before'
                  : ''
              } ${
                formulaGroupDragOver?.groupIndex === groupIndex && formulaGroupDragOver.position === 'after'
                  ? 'drag-over-after'
                  : ''
              }`}
              key={`formula-group-${groupIndex}`}
              onDragOver={(event) => {
                event.preventDefault();
                if (formulaGroupDrag !== null) {
                  const rect = event.currentTarget.getBoundingClientRect();
                  const position: DropPosition = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                  setFormulaGroupDragOver({ groupIndex, position });
                  return;
                }
                setFormulaDragOver({ groupIndex, itemIndex: group.items.length, position: 'before' });
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (formulaGroupDrag !== null) {
                  const rect = event.currentTarget.getBoundingClientRect();
                  const position: DropPosition = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                  dropFormulaGroup(groupIndex, position);
                  return;
                }
                dropFormulaItem(groupIndex, group.items.length, 'before');
              }}
            >
              <div className="formula-group-header">
                <button
                  className="mini-icon-button formula-group-collapse-button"
                  type="button"
                  aria-expanded={isFormulaGroupExpanded}
                  aria-controls={formulaGroupContentId}
                  aria-label={`${isFormulaGroupExpanded ? 'Collapse' : 'Expand'} formula group ${groupIndex + 1}`}
                  title={`${isFormulaGroupExpanded ? 'Collapse' : 'Expand'} formula group`}
                  onClick={() => setCollapsedFormulaGroupIndexes((current) => current.includes(groupIndex)
                    ? current.filter((index) => index !== groupIndex)
                    : [...current, groupIndex])}
                >
                  <ChevronDown size={13} aria-hidden="true" className={isFormulaGroupExpanded ? 'rotate' : ''} />
                </button>
                <button
                  className="mini-icon-button drag-handle formula-group-drag-handle"
                  type="button"
                  aria-label={`Drag formula group ${groupIndex + 1}`}
                  title="Drag formula group"
                  draggable
                  onDragStart={(event) => {
                    setFormulaGroupDrag(groupIndex);
                    setFormulaGroupDragOver({ groupIndex, position: 'before' });
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', `group:${groupIndex}`);
                  }}
                  onDragEnd={() => {
                    setFormulaGroupDrag(null);
                    setFormulaGroupDragOver(null);
                  }}
                >
                  <GripVertical size={13} aria-hidden="true" />
                </button>
                <label className="formula-group-name-field">
                  <DebouncedInput
                    className={group.name.trim() ? '' : 'is-empty'}
                    value={group.name}
                    placeholder="Optional group name"
                    aria-label={`Formula group ${groupIndex + 1} name`}
                    onValueChange={(name) => updateFormulaGroup(groupIndex, { name })}
                  />
                </label>
                <button
                  className="mini-icon-button danger"
                  type="button"
                  aria-label={`Delete formula group ${groupIndex + 1}`}
                  title="Delete formula group"
                  onClick={() => deleteFormulaGroup(groupIndex)}
                >
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              </div>
              <div className="formula-group-content" id={formulaGroupContentId} hidden={!isFormulaGroupExpanded}>
              {group.items.length === 0 ? <span className="subtle-text">No formulae in this group.</span> : null}
              {group.items.map((item, itemIndex) => {
                const currentFormulaIndex = kpi.description.formulas
                  .slice(0, groupIndex)
                  .reduce((sum, entry) => sum + entry.items.length, 0) + itemIndex;
                const isDragBefore =
                  formulaDragOver?.groupIndex === groupIndex &&
                  formulaDragOver.itemIndex === itemIndex &&
                  formulaDragOver.position === 'before';
                const isDragAfter =
                  formulaDragOver?.groupIndex === groupIndex &&
                  formulaDragOver.itemIndex === itemIndex &&
                  formulaDragOver.position === 'after';
                return [
                  <button className="list-insert-divider formula-item-insert-divider" type="button" key={`insert-formula-${groupIndex}-${itemIndex}`} onClick={() => addFormulaItem(groupIndex, itemIndex)}><Plus size={11} aria-hidden="true" />Add formula here</button>,
                  <section
                    className={`formula-item-editor ${isDragBefore ? 'drag-over-before' : ''} ${
                      isDragAfter ? 'drag-over-after' : ''
                    }`}
                    key={`formula-item-${groupIndex}-${itemIndex}`}
                    onDragOver={(event) => {
                      if (formulaGroupDrag !== null) {
                        return;
                      }
                      event.preventDefault();
                      event.stopPropagation();
                      const rect = event.currentTarget.getBoundingClientRect();
                      const position: DropPosition = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                      setFormulaDragOver({ groupIndex, itemIndex, position });
                    }}
                    onDrop={(event) => {
                      if (formulaGroupDrag !== null) {
                        return;
                      }
                      event.preventDefault();
                      event.stopPropagation();
                      const rect = event.currentTarget.getBoundingClientRect();
                      const position: DropPosition = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                      dropFormulaItem(groupIndex, itemIndex, position);
                    }}
                  >
                    <div className="formula-item-main-row">
                      <button
                        className="mini-icon-button drag-handle formula-drag-handle"
                        type="button"
                        aria-label={`Drag formula ${itemIndex + 1}`}
                        title="Drag formula"
                        draggable
                        onDragStart={(event) => {
                          setFormulaDrag({ groupIndex, itemIndex });
                          event.dataTransfer.effectAllowed = 'move';
                          event.dataTransfer.setData('text/plain', `${groupIndex}:${itemIndex}`);
                        }}
                        onDragEnd={() => {
                          setFormulaDrag(null);
                          setFormulaDragOver(null);
                        }}
                      >
                        <GripVertical size={13} aria-hidden="true" />
                      </button>
                      <label className="field formula-tag-field">
                        <DebouncedInput
                          value={item.tag}
                          placeholder={`Formula ${itemIndex + 1}`}
                          aria-label={`Formula ${itemIndex + 1} tag`}
                          onValueChange={(tag) => updateFormulaItem(groupIndex, itemIndex, { tag })}
                        />
                      </label>
                      <FormulaExpressionEditor
                        config={config}
                        kpi={kpi}
                        item={item}
                        priorItems={allFormulaItems.slice(0, currentFormulaIndex)}
                        onChange={(partial) => updateFormulaItem(groupIndex, itemIndex, partial)}
                      />
                      <InteractiveFormulaPreview
                        config={config}
                        kpi={kpi}
                        item={item}
                        onSemanticTarget={handleSemanticTarget}
                      />
                      <button
                        className="mini-icon-button danger"
                        type="button"
                        aria-label={`Delete formula item ${itemIndex + 1}`}
                        title="Delete formula item"
                        onClick={() => deleteFormulaItem(groupIndex, itemIndex)}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </div>
                    <details className="formula-explanations">
                      <summary title="Show optional explanations"><Info size={13} aria-hidden="true" /><span>Optional explanations</span></summary>
                      <div className="formula-explanation-row">
                        <label className="field general-explanation-field">
                          <span>General Explanation</span>
                          <DebouncedTextarea rows={2} value={item.generalExplanation} placeholder="Overall meaning or interpretation..." onValueChange={(generalExplanation) => updateFormulaItem(groupIndex, itemIndex, { generalExplanation })} />
                        </label>
                        <section className="term-explanation-panel">
                          <div className="formula-preview-title">Term-wise Explanation</div>
                        {item.terms.map((term, termIndex) => (
                          <div className="term-explanation-row" key={`formula-term-${groupIndex}-${itemIndex}-${termIndex}`}>
                            <DebouncedInput
                              className="latex-code-editor"
                              value={term.term}
                              placeholder="x_i"
                              aria-label={`Term ${termIndex + 1} LaTeX`}
                              onValueChange={(termValue) => updateFormulaTerm(groupIndex, itemIndex, termIndex, { term: termValue })}
                            />
                            <span className="term-preview">
                              {term.term.trim() ? <InlineMath math={term.term} errorColor="#b42318" /> : <span className="muted-dash">Term</span>}
                            </span>
                            <DebouncedInput
                              value={term.explanation}
                              placeholder="Meaning..."
                              aria-label={`Term ${termIndex + 1} explanation`}
                              onValueChange={(explanation) =>
                                updateFormulaTerm(groupIndex, itemIndex, termIndex, { explanation })
                              }
                            />
                            <button
                              className="mini-icon-button danger"
                              type="button"
                              aria-label={`Delete term ${termIndex + 1}`}
                              title="Delete term"
                              onClick={() => deleteFormulaTerm(groupIndex, itemIndex, termIndex)}
                            >
                              <Trash2 size={12} aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                          <button className="secondary-action tiny formula-add-button" type="button" onClick={() => addFormulaTerm(groupIndex, itemIndex)}><Plus size={12} aria-hidden="true" />Add term</button>
                        </section>
                      </div>
                    </details>
                  </section>
                ];
              })}
              <button className="secondary-action tiny formula-add-button" type="button" onClick={() => addFormulaItem(groupIndex)}>
                <Plus size={12} aria-hidden="true" />
                Add formula
              </button>
              </div>
            </section>
            ];
          })}
          <button className="secondary-action tiny formula-add-button" type="button" onClick={() => addFormulaGroup()}>
            <Plus size={12} aria-hidden="true" />
            Add group
          </button>
        </section>
      </section>

      <section className="expanded-section source-and-scale-section scales-expanded-column">
        <div
          className={`field expanded-sources expanded-tab-panel sources-tab-panel ${activeExpandedPanel === 'sources' ? 'is-active' : 'is-inactive'}`}
          id={`sources-panel-${kpi.id}`}
          role="tabpanel"
        >
          <span>Sources</span>
          <KpiSourceEditor config={config} kpi={kpi} transientHighlightedSource={transientHighlightedSource} onEditLibrarySource={onEditLibrarySource} onViewKpi={onViewKpi} onChange={(sources, formulaUpdates) => patch({ sources, ...(formulaUpdates ?? {}) })} />
        </div>
        <div
          className={`expanded-tab-panel spatial-scales-tab-panel ${activeExpandedPanel === 'scales' ? 'is-active' : 'is-inactive'}`}
          id={`scales-panel-${kpi.id}`}
          role="tabpanel"
        >
          <SpatialScaleMatrix config={config} kpi={kpi} onSemanticTarget={handleSemanticTarget} onChange={patch} />
        </div>
      </section>
    </div>
  );
}

function KpiDimensionControl({
  config,
  kpi,
  open,
  onOpenChange,
  onViewDomain,
  onChange
}: {
  config: KpiPoolConfig;
  kpi: KpiMetric;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onViewDomain: (domainId: string) => void;
  onChange: (dimensions: DataSourceFieldDimension[]) => void;
}) {
  const [domainPickerOpen, setDomainPickerOpen] = useState(false);
  const [domainPickerPosition, setDomainPickerPosition] = useState<{ top?: number; bottom?: number; left: number; width: number; maxHeight: number }>();
  const domainPickerButtonRef = useRef<HTMLButtonElement | null>(null);
  const domainPickerRef = useRef<HTMLDivElement | null>(null);
  const controlRef = useCloseOnOutsideClick<HTMLDivElement>(open, () => onOpenChange(false), domainPickerRef);
  const popoverId = `kpi-dimension-popover-${kpi.id}`;
  useEffect(() => {
    if (!open) setDomainPickerOpen(false);
  }, [open]);
  useLayoutEffect(() => {
    if (!domainPickerOpen) {
      setDomainPickerPosition(undefined);
      return undefined;
    }
    const updatePosition = () => {
      const anchor = domainPickerButtonRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const width = Math.min(310, window.innerWidth - 24);
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
      const spaceBelow = window.innerHeight - rect.bottom - 8;
      const spaceAbove = rect.top - 8;
      const opensAbove = spaceBelow < 180 && spaceAbove > spaceBelow;
      const availableHeight = Math.max(100, (opensAbove ? spaceAbove : spaceBelow) - 4);
      const maxHeight = Math.min(260, availableHeight);
      setDomainPickerPosition(opensAbove
        ? { bottom: window.innerHeight - rect.top + 4, left, width, maxHeight }
        : { top: rect.bottom + 4, left, width, maxHeight });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [domainPickerOpen]);
  const addDimension = () => {
    const existingNames = new Set(kpi.dimensions.map((dimension) => dimension.name.trim().toLocaleLowerCase()));
    let name = 'New dimension';
    let suffix = 2;
    while (existingNames.has(name.toLocaleLowerCase())) {
      name = `New dimension ${suffix}`;
      suffix += 1;
    }
    onChange([...kpi.dimensions, { id: createLocalId('kpi-dimension'), name, options: [] }]);
  };
  const addEnumDimension = (enumId: string) => {
    const definition = config.valueEnums.find((entry) => entry.id === enumId);
    if (!definition || kpi.dimensions.some((dimension) => dimension.enumId === enumId)) return;
    onChange([...kpi.dimensions, {
      id: createLocalId('kpi-dimension'),
      name: definition.name,
      options: [...definition.options],
      enumId: definition.id
    }]);
    setDomainPickerOpen(false);
  };
  const updateDimension = (id: string, partial: Partial<DataSourceFieldDimension>) => {
    onChange(kpi.dimensions.map((dimension) => dimension.id === id ? { ...dimension, ...partial } : dimension));
  };
  const removeDimension = (id: string) => {
    onChange(kpi.dimensions.filter((dimension) => dimension.id !== id));
  };

  return (
    <div className="kpi-dimension-control" ref={controlRef} onClick={(event) => event.stopPropagation()}>
      <button
        className={`mini-icon-button kpi-dimension-trigger ${kpi.dimensions.length ? 'is-active' : ''}`}
        type="button"
        aria-label={`${kpi.dimensions.length ? 'Manage' : 'Add'} dimensions for ${kpi.name}`}
        aria-controls={popoverId}
        aria-expanded={open}
        title={kpi.dimensions.length ? 'Manage KPI dimensions' : 'Add KPI dimensions'}
        onClick={(event) => {
          event.stopPropagation();
          onOpenChange(!open);
        }}
      >
        <span aria-hidden="true">By</span>
      </button>
      {open ? (
        <div className="popup-surface kpi-dimension-popover" id={popoverId} role="dialog" aria-label={`Dimensions for ${kpi.name}`}>
          <div className="popover-title">Dimensions</div>
          <div className="kpi-dimension-list">
            {kpi.dimensions.length === 0 ? <span className="empty-option">This KPI has no dimensions.</span> : null}
            {kpi.dimensions.map((dimension) => {
              const globalDomain = linkedDomainDefinition(config, dimension.enumId);
              return <section className={`kpi-dimension-row ${globalDomain ? 'is-global' : 'is-custom'}`} key={dimension.id}>
                <div className="kpi-dimension-heading">
                  <DebouncedInput
                    value={dimension.name}
                    aria-label="Dimension name"
                    placeholder="Dimension name"
                    onValueChange={(name) => updateDimension(dimension.id, { name })}
                  />
                  <button className="mini-icon-button danger" type="button" title="Delete dimension" aria-label={`Delete ${dimension.name || 'dimension'}`} onClick={() => removeDimension(dimension.id)}><Trash2 size={12} /></button>
                </div>
                {globalDomain ? <div className="global-domain-definition">
                    <small>Global domain</small>
                    <strong>{globalDomain.name || 'Untitled domain'}</strong>
                    <span>{domainOptionsSummary(globalDomain)}</span>
                    <ViewDomainButton domainId={globalDomain.id} domainName={globalDomain.name} onView={onViewDomain} />
                  </div> : <div className="kpi-dimension-options">
                  <EnumOptionEditor
                    options={dimension.options}
                    label={`${dimension.name || 'dimension'} dimension`}
                    onChange={(options) => updateDimension(dimension.id, { options })}
                  />
                </div>}
              </section>;
            })}
          </div>
          <div className="dimension-add-actions kpi-dimension-add-actions">
            <button className="primary-action tiny" type="button" onClick={() => { setDomainPickerOpen(false); addDimension(); }}><Plus size={11} /> Add custom dimension</button>
            <div className="global-domain-add-control global-domain-dropdown-wrapper">
              <button ref={domainPickerButtonRef} className="secondary-action tiny" type="button" disabled={config.valueEnums.length === 0} aria-expanded={domainPickerOpen} onClick={() => setDomainPickerOpen((current) => !current)}><Plus size={11} /> Add global domain</button>
              {domainPickerOpen && domainPickerPosition ? createPortal(<div
                className="popup-surface global-domain-picker is-floating"
                ref={domainPickerRef}
                role="menu"
                style={domainPickerPosition}
                onClick={(event) => event.stopPropagation()}
              >
                <GroupedDomainPickerOptions
                  definitions={config.valueEnums.filter((definition) => !kpi.dimensions.some((dimension) => dimension.enumId === definition.id))}
                  groups={config.valueEnumGroups}
                  onSelect={addEnumDimension}
                />
                {config.valueEnums.every((definition) => kpi.dimensions.some((dimension) => dimension.enumId === definition.id)) ? <span className="empty-option">All global domains are already used.</span> : null}
              </div>, document.body) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function KpiNoteDialog({
  config,
  kpi,
  onChange,
  onConfigChange,
  onClose
}: {
  config: KpiPoolConfig;
  kpi: KpiMetric;
  onChange: (next: KpiMetric) => void;
  onConfigChange: (next: KpiPoolConfig) => void;
  onClose: () => void;
}) {
  const [showRawMarkdown, setShowRawMarkdown] = useState(false);
  const [newLabelName, setNewLabelName] = useState('');
  const [manageLabels, setManageLabels] = useState(false);
  const [labelDrafts, setLabelDrafts] = useState<Record<string, string>>({});
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLElement | null>(null);
  const titleId = `kpi-note-dialog-title-${kpi.id}`;
  const closeDialog = useCallback(() => {
    const activeElement = document.activeElement;
    if (activeElement instanceof HTMLElement && dialogRef.current?.contains(activeElement)) activeElement.blur();
    onClose();
  }, [onClose]);

  useEffect(() => {
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeDialog();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [closeDialog]);

  const updateNote = (note: string) => onChange({ ...kpi, note });
  const selectedLabelIdSet = new Set(kpi.noteLabels);
  const selectedLabels = config.noteLabels.filter((label) => selectedLabelIdSet.has(label.id));
  const availableLabels = config.noteLabels.filter((label) => !selectedLabelIdSet.has(label.id));
  const addLabel = (labelId: string) => {
    if (!labelId || selectedLabelIdSet.has(labelId)) return;
    onChange({ ...kpi, noteLabels: [...kpi.noteLabels, labelId] });
  };
  const removeLabel = (labelId: string) => {
    onChange({ ...kpi, noteLabels: kpi.noteLabels.filter((id) => id !== labelId) });
  };
  const createAndAddLabel = () => {
    const name = newLabelName.trim();
    if (!name) return;
    const existing = config.noteLabels.find((label) => normalize(label.name) === normalize(name));
    if (existing) {
      addLabel(existing.id);
      setNewLabelName('');
      return;
    }

    const label = { id: createLocalId('note-label'), name };
    onConfigChange({
      ...config,
      noteLabels: [...config.noteLabels, label],
      kpis: config.kpis.map((entry) => entry.id === kpi.id
        ? { ...entry, noteLabels: [...entry.noteLabels, label.id] }
        : entry)
    });
    setNewLabelName('');
  };
  const renameLabel = (labelId: string) => {
    const current = config.noteLabels.find((label) => label.id === labelId);
    const name = (labelDrafts[labelId] ?? current?.name ?? '').trim();
    if (!current || !name || config.noteLabels.some((label) => label.id !== labelId && normalize(label.name) === normalize(name))) return;
    if (name !== current.name) {
      onConfigChange({
        ...config,
        noteLabels: config.noteLabels.map((label) => label.id === labelId ? { ...label, name } : label)
      });
    }
    setLabelDrafts((drafts) => {
      const next = { ...drafts };
      delete next[labelId];
      return next;
    });
  };
  const deleteLabel = (labelId: string) => {
    const label = config.noteLabels.find((entry) => entry.id === labelId);
    if (!label) return;
    const usageCount = config.kpis.filter((entry) => entry.noteLabels.includes(labelId)).length;
    if (!window.confirm(`Delete the global label "${label.name}"${usageCount ? ` and remove it from ${usageCount} KPI${usageCount === 1 ? '' : 's'}` : ''}?`)) return;
    onConfigChange({
      ...config,
      noteLabels: config.noteLabels.filter((entry) => entry.id !== labelId),
      kpis: config.kpis.map((entry) => entry.noteLabels.includes(labelId)
        ? { ...entry, noteLabels: entry.noteLabels.filter((id) => id !== labelId) }
        : entry)
    });
  };

  return createPortal(
    <div className="kpi-note-dialog-backdrop library-details-backdrop" data-preserve-source-library-state onMouseDown={(event) => {
      if (event.target === event.currentTarget) closeDialog();
    }}>
      <section ref={dialogRef} className="popup-surface kpi-note-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="kpi-note-dialog-header">
          <div>
            <strong id={titleId}>{kpi.name || 'Untitled KPI'}</strong>
          </div>
          <button ref={closeButtonRef} className="mini-icon-button" type="button" title="Close" aria-label="Close status" onClick={closeDialog}>
            <X size={16} aria-hidden="true" />
          </button>
        </header>
        <div className="kpi-note-dialog-body">
          <div className="field kpi-status-field">
            <span id={`${titleId}-status`}>Status</span>
            <div className="kpi-status-buttons" role="group" aria-labelledby={`${titleId}-status`}>
              {kpiStatuses.map((status) => (
                <button
                  key={status}
                  className={`kpi-status-option status-${status.toLowerCase()}`}
                  type="button"
                  aria-pressed={kpi.status === status}
                  onClick={() => onChange({ ...kpi, status })}
                >
                  <KpiStatusIcon status={status} />
                  {status}
                </button>
              ))}
            </div>
          </div>
          {kpi.status === 'Question' ? <>
          <div className="lookup-details-heading kpi-note-editor-heading">
            <strong>Notes</strong>
            <label className="lookup-details-mode">
              <span className={!showRawMarkdown ? 'is-active' : ''}>Styled</span>
              <input
                type="checkbox"
                role="switch"
                aria-label={`Show raw Markdown for ${kpi.name || 'untitled KPI'} notes`}
                checked={showRawMarkdown}
                onChange={(event) => setShowRawMarkdown(event.target.checked)}
              />
              <span className={showRawMarkdown ? 'is-active' : ''}>Raw</span>
            </label>
          </div>
          {showRawMarkdown ? (
            <textarea
              className="markdown-source-textarea kpi-note-source"
              value={kpi.note}
              rows={12}
              aria-label={`Raw Markdown notes for ${kpi.name || 'untitled KPI'}`}
              placeholder="Add notes..."
              onChange={(event) => updateNote(event.target.value)}
              onPaste={(event) => {
                event.preventDefault();
                const text = event.clipboardData.getData('text/plain');
                if (!text) return;
                const target = event.currentTarget;
                const selectionStart = target.selectionStart;
                const selectionEnd = target.selectionEnd;
                updateNote(`${kpi.note.slice(0, selectionStart)}${text}${kpi.note.slice(selectionEnd)}`);
                window.requestAnimationFrame(() => {
                  const caret = selectionStart + text.length;
                  target.setSelectionRange(caret, caret);
                });
              }}
            />
          ) : (
            <MarkdownContent
              value={kpi.note}
              placeholder="Click to add notes"
              pasteTextOnly
              onValueChange={updateNote}
            />
          )}
          <section className="kpi-note-labels" aria-labelledby={`kpi-note-labels-title-${kpi.id}`}>
            <div className="kpi-note-labels-heading">
              <strong id={`kpi-note-labels-title-${kpi.id}`}>Note labels</strong>
              <button className="secondary-action tiny" type="button" aria-expanded={manageLabels} onClick={() => setManageLabels((current) => !current)}>
                {manageLabels ? 'Done' : 'Manage label pool'}
              </button>
            </div>
            <div className="kpi-note-label-badges" aria-label="Labels assigned to this KPI">
              {selectedLabels.map((label) => (
                <span className="kpi-note-label-badge" key={label.id}>
                  <span>{label.name}</span>
                  <button type="button" title={`Remove ${label.name} from this KPI`} aria-label={`Remove ${label.name} from this KPI`} onClick={() => removeLabel(label.id)}>
                    <X size={12} aria-hidden="true" />
                  </button>
                </span>
              ))}
              {selectedLabels.length === 0 ? <span className="kpi-note-label-empty">No labels added</span> : null}
            </div>
            <div className="kpi-note-label-add-controls">
              <select
                aria-label="Add an existing label"
                value=""
                disabled={availableLabels.length === 0}
                onChange={(event) => addLabel(event.target.value)}
              >
                <option value="">{availableLabels.length ? 'Add an existing label...' : 'All labels are added'}</option>
                {config.noteLabels.map((label) => (
                  <option value={label.id} key={label.id} disabled={selectedLabelIdSet.has(label.id)}>
                    {label.name}{selectedLabelIdSet.has(label.id) ? ' (added)' : ''}
                  </option>
                ))}
              </select>
              <form onSubmit={(event) => { event.preventDefault(); createAndAddLabel(); }}>
                <input
                  value={newLabelName}
                  aria-label="New global label name"
                  placeholder="Create a new label"
                  onChange={(event) => setNewLabelName(event.target.value)}
                />
                <button className="secondary-action tiny" type="submit" disabled={!newLabelName.trim()}>
                  <Plus size={12} aria-hidden="true" /> Create &amp; add
                </button>
              </form>
            </div>
            {manageLabels ? (
              <div className="kpi-note-label-pool" aria-label="Global label pool">
                {config.noteLabels.map((label) => {
                  const draft = labelDrafts[label.id] ?? label.name;
                  const duplicate = config.noteLabels.some((entry) => entry.id !== label.id && normalize(entry.name) === normalize(draft));
                  const invalid = !draft.trim() || duplicate;
                  return (
                    <div className="kpi-note-label-pool-row" key={label.id}>
                      <input
                        value={draft}
                        aria-label={`Rename ${label.name}`}
                        aria-invalid={invalid}
                        onChange={(event) => setLabelDrafts((current) => ({ ...current, [label.id]: event.target.value }))}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            renameLabel(label.id);
                          } else if (event.key === 'Escape') {
                            setLabelDrafts((current) => ({ ...current, [label.id]: label.name }));
                          }
                        }}
                      />
                      <button className="mini-icon-button" type="button" disabled={invalid || draft.trim() === label.name} title={`Save ${label.name} label name`} aria-label={`Save ${label.name} label name`} onClick={() => renameLabel(label.id)}>
                        <Check size={13} aria-hidden="true" />
                      </button>
                      <button className="mini-icon-button danger" type="button" title={`Delete global label ${label.name}`} aria-label={`Delete global label ${label.name}`} onClick={() => deleteLabel(label.id)}>
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                      {duplicate ? <small>That label name already exists.</small> : null}
                    </div>
                  );
                })}
                {config.noteLabels.length === 0 ? <span className="kpi-note-label-empty">The global label pool is empty.</span> : null}
              </div>
            ) : null}
          </section>
          </> : <p className="kpi-status-hint">Notes and note labels are available when the status is Question.</p>}
        </div>
      </section>
    </div>,
    document.body
  );
}

function KpiStatusIcon({ status }: { status: KpiStatus }) {
  const Icon = status === 'Reviewed' ? CircleCheck : status === 'Question' ? CircleHelp : CircleDashed;
  return <Icon size={14} aria-hidden="true" />;
}

function KpiRow({
  config,
  kpi,
  filters,
  expanded,
  compactRowRef,
  expandedRowRef,
  dragPosition,
  visibleEnumCategories,
  tableColumnCount,
  tableViewportWidth,
  useCaseAssignment,
  sortingActive,
  onExpand,
  onChange,
  onConfigChange,
  onDelete,
  onDuplicate,
  onDragHandleMouseDown,
  onInsertBefore,
  onEditLibrarySource,
  onViewKpi,
  traceHighlighted = false
}: {
  config: KpiPoolConfig;
  kpi: KpiMetric;
  filters: ColumnFilters;
  expanded: boolean;
  compactRowRef?: (node: HTMLTableRowElement | null) => void;
  expandedRowRef?: (node: HTMLTableRowElement | null) => void;
  dragPosition?: DropPosition;
  visibleEnumCategories: KpiEnumCategoryKey[];
  tableColumnCount: number;
  tableViewportWidth: number;
  useCaseAssignment?: UseCaseAssignment;
  sortingActive: boolean;
  onExpand: (id: string) => void;
  onChange: (next: KpiMetric) => void;
  onConfigChange: (next: KpiPoolConfig) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onDragHandleMouseDown: (id: string, event: React.MouseEvent<HTMLButtonElement>) => void;
  onInsertBefore: (id: string) => void;
  onEditLibrarySource: (target: SourceLibraryEditTarget) => void;
  onViewKpi: (kpiId: string) => void;
  traceHighlighted?: boolean;
}) {
  const patch = (partial: Partial<KpiMetric>) => onChange({ ...kpi, ...partial });
  const stopRowToggle = (event: React.SyntheticEvent) => event.stopPropagation();
  const [dimensionControlOpen, setDimensionControlOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const closeNoteDialog = useCallback(() => setNoteOpen(false), []);
  const [semanticHighlight, setSemanticHighlight] = useState<{ target: FormulaSemanticTarget; requestId: number }>();
  const highlightSemanticTarget = useCallback((target: FormulaSemanticTarget) => {
    if (target.kind === 'dimension') {
      setDimensionControlOpen(true);
    }
    setSemanticHighlight((current) => ({ target, requestId: (current?.requestId ?? 0) + 1 }));
  }, []);
  useEffect(() => {
    if (!semanticHighlight) return undefined;
    const requestId = semanticHighlight.requestId;
    const timeout = window.setTimeout(() => {
      setSemanticHighlight((current) => current?.requestId === requestId ? undefined : current);
    }, transientSourceHighlightDurationMs);
    return () => window.clearTimeout(timeout);
  }, [semanticHighlight?.requestId]);
  const highlightedSource = semanticHighlight?.target.kind === 'source'
    ? { sourceId: semanticHighlight.target.sourceId, requestId: semanticHighlight.requestId }
    : undefined;
  const highlightedFormulaIndex = semanticHighlight?.target.kind === 'formula' ? semanticHighlight.target.formulaIndex : undefined;
  const isUseCaseAssigned = hasUseCaseAssignment(kpi, useCaseAssignment);
  const focusedNote = useCaseNote(kpi, useCaseAssignment);
  const toggleUseCaseAssignment = () => {
    if (!useCaseAssignment) {
      return;
    }

    onChange(setUseCaseAssignment(kpi, useCaseAssignment, !isUseCaseAssigned));
  };
  const rowClass = [
    expanded ? 'selected-row compact-row' : 'compact-row',
    dragPosition === 'before' ? 'drag-over-before' : '',
    dragPosition === 'after' ? 'drag-over-after' : '',
    useCaseAssignment && isUseCaseAssigned ? 'use-case-assigned-row' : '',
    traceHighlighted ? 'is-trace-highlighted' : ''
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      <tr
        className={rowClass}
        data-kpi-id={kpi.id}
        ref={compactRowRef}
        onClick={(event) => {
          if (isRowBackgroundClick(event)) onExpand(kpi.id);
        }}
      >
        <td>
          <div className="name-description-cell">
            <div className="name-cell">
              <button className="kpi-insert-before" type="button" title="Insert KPI here" aria-label={`Insert KPI before ${kpi.name}`} onClick={(event) => { event.stopPropagation(); onInsertBefore(kpi.id); }}><Plus size={11} aria-hidden="true" /><span>Add KPI</span></button>
              <div className="kpi-row-controls">
              <KpiNumberInput kpi={kpi} kpis={config.kpis} onChange={(displayNumber) => patch({ displayNumber })} />
              <button
                className={`kpi-note-button status-${kpi.status.toLowerCase()}`}
                type="button"
                aria-label={`Edit status for ${kpi.name}: ${kpi.status}`}
                aria-haspopup="dialog"
                title={`Status: ${kpi.status}`}
                onClick={(event) => {
                  event.stopPropagation();
                  setNoteOpen(true);
                }}
              >
                <KpiStatusIcon status={kpi.status} />
              </button>
              <button
                className="expand-button"
                type="button"
                aria-label={expanded ? 'Collapse row' : 'Expand row'}
                onClick={(event) => {
                  event.stopPropagation();
                  onExpand(kpi.id);
                }}
              >
                <ChevronDown size={14} aria-hidden="true" className={expanded ? 'rotate' : ''} />
              </button>
              </div>
              <div className="kpi-name-main">
                <AutoGrowTextarea
                  className="inline-textarea strong-input"
                  rows={1}
                  value={kpi.name}
                  aria-label={`${kpi.name} name`}
                  preventLineBreaks
                  onClick={stopRowToggle}
                  onValueChange={(name) => patch({ name })}
                />
                <div className="kpi-dimension-line" title={kpi.dimensions.length ? kpi.dimensions.map((dimension) => `${dimension.name}: ${dimension.options.length ? dimension.options.join(', ') : 'no options'}`).join('\n') : undefined}>
                  <KpiDimensionControl
                    config={config}
                    kpi={kpi}
                    open={dimensionControlOpen}
                    onOpenChange={setDimensionControlOpen}
                    onViewDomain={(domainId) => onEditLibrarySource({ kind: 'domain', domainId })}
                    onChange={(dimensions) => patch({ dimensions })}
                  />
                  {kpi.dimensions.length ? (
                    <button
                      className="kpi-dimension-summary"
                      type="button"
                      aria-label={`Manage dimensions for ${kpi.name}`}
                      aria-controls={`kpi-dimension-popover-${kpi.id}`}
                      aria-expanded={dimensionControlOpen}
                      onClick={(event) => {
                        event.stopPropagation();
                        setDimensionControlOpen(true);
                      }}
                    >
                      {kpi.dimensions.map((dimension) => <span key={dimension.id}>{dimension.name || 'Untitled'}{dimension.options.length ? ` (${dimension.options.length})` : ''}</span>)}
                    </button>
                  ) : null}
                </div>
                <div className="kpi-scenario-unit-row">
                  <select className="kpi-scenario-tag" aria-label={`Scenario type for ${kpi.name}`} value={kpi.scenarioType} onClick={stopRowToggle} onChange={(event) => {
                    const scenarioType = event.target.value as KpiMetric['scenarioType'];
                    const updated = reconcileKpiScenarios(config, { ...kpi, scenarioType, scenarioNames: scenarioType === 'Inter-Scenario' ? ['Scenario', 'Scenario 2'] : kpi.scenarioNames });
                    patch(updated);
                  }}>{kpiScenarioTypes.map((type) => <option key={type}>{type}</option>)}</select>
                  <AutoGrowTextarea className="kpi-unit-input" rows={1} value={kpi.unit} placeholder="Unit" aria-label={`Unit for ${kpi.name}`} onClick={stopRowToggle} onValueChange={(unit) => patch({ unit })} />
                </div>
              </div>
            </div>
            <AutoGrowTextarea
              className="inline-textarea description-input"
              rows={2}
              value={kpi.description.overview}
              placeholder="Overview"
              aria-label={`${kpi.name} description`}
              onClick={stopRowToggle}
              onValueChange={(overview) =>
                patch({
                  description: {
                    ...kpi.description,
                    overview
                  }
                })
              }
            />
          </div>
        </td>
        <td>
          <KpiSourceEditor config={config} kpi={kpi} compact transientHighlightedSource={highlightedSource} openOnTransientHighlight={!expanded} onEditLibrarySource={onEditLibrarySource} onViewKpi={onViewKpi} onChange={(sources, formulaUpdates) => patch({ sources, ...(formulaUpdates ?? {}) })} />
          <div className="kpi-source-status">
            <SourceStatusBadge status={sourceStatus(config, kpi)} />
          </div>
        </td>
        <td>
          <FormulaDisplay config={config} kpi={kpi} highlightedFormulaIndex={highlightedFormulaIndex} onSemanticTarget={highlightSemanticTarget} />
        </td>
        <td>
          <SpatialScaleBadges config={config} kpi={kpi} onSemanticTarget={highlightSemanticTarget} />
        </td>
        {visibleEnumCategories.map((category) => (
          <td key={category}>
            <RowEnumSelect
              config={config}
              category={category}
              selected={kpi[category]}
              onChange={(next) => patch({ [category]: next } as Partial<KpiMetric>)}
            />
          </td>
        ))}
        <td>
          <RowPerformanceAreaSelect
            config={config}
            kpi={kpi}
            filters={filters}
            assignment={useCaseAssignment}
            onChange={onChange}
          />
        </td>
        <td>
          {useCaseAssignment ? (
            <div className="focused-use-case-cell">
              <div className="use-case-assignment-control">
                <span className={`assignment-state ${isUseCaseAssigned ? 'is-assigned' : 'is-unassigned'}`}>
                  {isUseCaseAssigned ? 'Included' : 'Not Included'}
                </span>
                <button
                  className={`assignment-action ${isUseCaseAssigned ? 'remove' : 'add'}`}
                  type="button"
                  aria-label={isUseCaseAssigned ? 'Exclude from focused use case' : 'Include in focused use case'}
                  title={isUseCaseAssigned ? 'Exclude from focused use case' : 'Include in focused use case'}
                  onClick={toggleUseCaseAssignment}
                >
                  {isUseCaseAssigned ? <X size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
                </button>
              </div>
              <AutoGrowTextarea
                className="inline-textarea use-case-note-textarea"
                rows={2}
                value={focusedNote}
                placeholder="Notes for this use case..."
                aria-label={`${kpi.name} notes for focused use case`}
                onValueChange={(note) => onChange(setUseCaseNote(kpi, useCaseAssignment, note))}
              />
            </div>
          ) : (
            <RowUseCaseSelect
              config={config}
              entries={kpi.userGroupUseCases}
              onChange={(userGroupUseCases) => {
                patch({
                  userGroupUseCases
                });
              }}
            />
          )}
        </td>
        <td>
          <div className="timestamp-actions-cell">
            <time className="last-modified" dateTime={kpi.lastModified} title={kpi.lastModified}>
              {formatLastModified(kpi.lastModified)}
            </time>
            <div className="row-actions" onClick={stopRowToggle}>
              <button
                className="mini-icon-button drag-handle"
                type="button"
                aria-label={`Drag ${kpi.name} to reorder`}
                title={sortingActive ? 'Clear sort to reorder' : 'Drag to reorder'}
                disabled={sortingActive}
                onMouseDown={(event) => onDragHandleMouseDown(kpi.id, event)}
              >
                <GripVertical size={14} aria-hidden="true" />
              </button>
              <button
                className="mini-icon-button"
                type="button"
                aria-label={`Duplicate ${kpi.name}`}
                title="Duplicate KPI"
                onClick={() => onDuplicate(kpi.id)}
              >
                <Copy size={13} aria-hidden="true" />
              </button>
              <button
                className="mini-icon-button danger"
                type="button"
                aria-label={`Delete ${kpi.name}`}
                title="Delete KPI"
                onClick={() => onDelete(kpi.id)}
              >
                <Trash2 size={13} aria-hidden="true" />
              </button>
            </div>
          </div>
        </td>
      </tr>
      {expanded ? (
        <tr className={`expanded-row${traceHighlighted ? ' is-trace-highlighted' : ''}`} ref={expandedRowRef}>
          <td colSpan={tableColumnCount}>
            <div className="expanded-row-viewport" style={{ width: tableViewportWidth || '100%' }}>
              <ExpandedKpiEditor
                config={config}
                kpi={kpi}
                onChange={onChange}
                onEditLibrarySource={onEditLibrarySource}
                onViewKpi={onViewKpi}
                onSemanticTarget={highlightSemanticTarget}
                transientHighlightedSource={highlightedSource}
              />
            </div>
          </td>
        </tr>
      ) : null}
      {noteOpen ? <KpiNoteDialog config={config} kpi={kpi} onChange={onChange} onConfigChange={onConfigChange} onClose={closeNoteDialog} /> : null}
    </>
  );
}

function PrerequisiteKpiDialog({
  config,
  kpis,
  filters,
  useCaseAssignment,
  onClose,
  onChange,
  onConfigChange,
  onDelete,
  onDuplicate,
  onInsertBefore,
  onEditLibrarySource,
  onViewKpi,
  highlightedKpi
}: {
  config: KpiPoolConfig;
  kpis: KpiMetric[];
  filters: ColumnFilters;
  useCaseAssignment?: UseCaseAssignment;
  onClose: () => void;
  onChange: (next: KpiMetric) => void;
  onConfigChange: (next: KpiPoolConfig) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onInsertBefore: (id: string) => void;
  onEditLibrarySource: (target: SourceLibraryEditTarget) => void;
  onViewKpi: (kpiId: string) => void;
  highlightedKpi?: { kpiId: string; requestId: number };
}) {
  const [expandedKpiIds, setExpandedKpiIds] = useState<string[]>([]);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const visibleEnumCategories = categoryFields.filter((category) => !defaultHiddenEnumColumns.includes(category));
  const visibleColumnIndices = [
    0,
    2,
    3,
    4,
    ...visibleEnumCategories.map((category) => 5 + categoryFields.indexOf(category)),
    7,
    8,
    9
  ];
  const tableColumnCount = visibleColumnIndices.length;
  const minimumTableWidth = visibleColumnIndices.reduce((sum, index) => sum + minColumnWidths[index], 0);
  const rowFilters = {
    ...emptyFilters(),
    userGroups: filters.userGroups,
    useCases: filters.useCases
  };
  const topKpi = kpis[0];

  useEffect(() => {
    const visibleIds = new Set(kpis.map((kpi) => kpi.id));
    setExpandedKpiIds((current) => {
      const next = current.filter((id) => visibleIds.has(id));
      return next.length === current.length && next.every((id, index) => id === current[index]) ? current : next;
    });
  }, [kpis]);

  useEffect(() => {
    if (!highlightedKpi) return undefined;
    const frame = window.requestAnimationFrame(() => {
      const target = [...(tableScrollRef.current?.querySelectorAll<HTMLTableRowElement>('tr.compact-row[data-kpi-id]') ?? [])]
        .find((row) => row.dataset.kpiId === highlightedKpi.kpiId);
      target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [highlightedKpi?.requestId]);

  useEffect(() => {
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [onClose]);

  return createPortal(
    <div className="prerequisite-kpi-dialog-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section
        className="popup-surface prerequisite-kpi-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="prerequisite-kpi-dialog-title"
      >
        <header className="prerequisite-kpi-dialog-header">
          <div>
            <span>Prerequisite KPI trace{kpis.length > 1 ? ` · ${kpis.length} KPIs` : ''}</span>
            <strong id="prerequisite-kpi-dialog-title">{topKpi?.name || 'Untitled KPI'}</strong>
          </div>
          <button ref={closeButtonRef} className="mini-icon-button" type="button" title="Close" aria-label="Close prerequisite KPI" onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </button>
        </header>
        <div className="prerequisite-kpi-dialog-table-scroll" ref={tableScrollRef}>
          <table className="kpi-table prerequisite-kpi-dialog-table" style={{ width: '100%', minWidth: minimumTableWidth }}>
            <colgroup>
              {visibleColumnIndices.map((index) => <col key={index} style={{ width: minColumnWidths[index] }} />)}
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Name / Description</th>
                <th scope="col">Source</th>
                <th scope="col">Formula</th>
                <th scope="col">Spatial Scales</th>
                {visibleEnumCategories.map((category) => <th scope="col" key={category}>{enumCategoryLabels[category]}</th>)}
                <th scope="col">Performance Area</th>
                <th scope="col">User Group / Use Case</th>
                <th scope="col">Last Modified</th>
              </tr>
            </thead>
            <tbody>
              {kpis.map((kpi) => (
                <KpiRow
                  key={kpi.id}
                  config={config}
                  kpi={kpi}
                  filters={rowFilters}
                  expanded={expandedKpiIds.includes(kpi.id)}
                  visibleEnumCategories={visibleEnumCategories}
                  tableColumnCount={tableColumnCount}
                  tableViewportWidth={0}
                  useCaseAssignment={useCaseAssignment}
                  sortingActive
                  onExpand={(kpiId) => setExpandedKpiIds((current) => current.includes(kpiId)
                    ? current.filter((id) => id !== kpiId)
                    : [...current, kpiId])}
                  onChange={onChange}
                  onConfigChange={onConfigChange}
                  onDelete={onDelete}
                  onDuplicate={onDuplicate}
                  onInsertBefore={onInsertBefore}
                  onDragHandleMouseDown={() => {}}
                  onEditLibrarySource={onEditLibrarySource}
                  onViewKpi={onViewKpi}
                  traceHighlighted={highlightedKpi?.kpiId === kpi.id}
                />
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>,
    document.body
  );
}

const MemoizedKpiRow = memo(KpiRow);

function MeasuredKpiRow({
  onHeightChange,
  ...props
}: ComponentProps<typeof KpiRow> & {
  onHeightChange: (id: string, expanded: boolean, height: number) => void;
}) {
  const compactRef = useRef<HTMLTableRowElement | null>(null);
  const expandedRef = useRef<HTMLTableRowElement | null>(null);
  const setCompactRef = useCallback((node: HTMLTableRowElement | null) => {
    compactRef.current = node;
  }, []);
  const setExpandedRef = useCallback((node: HTMLTableRowElement | null) => {
    expandedRef.current = node;
  }, []);
  const measure = useCallback(() => {
    const compactHeight = compactRef.current?.getBoundingClientRect().height ?? 0;
    const expandedHeight = expandedRef.current?.getBoundingClientRect().height ?? 0;
    const height = Math.max(1, Math.ceil(compactHeight + expandedHeight));
    onHeightChange(props.kpi.id, props.expanded, height);
  }, [onHeightChange, props.expanded, props.kpi.id]);

  useLayoutEffect(() => {
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    if (compactRef.current) {
      observer?.observe(compactRef.current);
    }
    if (expandedRef.current) {
      observer?.observe(expandedRef.current);
    }

    return () => observer?.disconnect();
  }, [measure, props.expanded]);

  return (
    <MemoizedKpiRow
      {...props}
      compactRowRef={setCompactRef}
      expandedRowRef={setExpandedRef}
    />
  );
}

const sameMeasuredKpiRowProps = (
  previous: ComponentProps<typeof MeasuredKpiRow>,
  next: ComponentProps<typeof MeasuredKpiRow>
) =>
  previous.kpi === next.kpi &&
  previous.filters === next.filters &&
  previous.expanded === next.expanded &&
  previous.dragPosition === next.dragPosition &&
  previous.visibleEnumCategories === next.visibleEnumCategories &&
  previous.tableColumnCount === next.tableColumnCount &&
  previous.tableViewportWidth === next.tableViewportWidth &&
  previous.useCaseAssignment === next.useCaseAssignment &&
  previous.sortingActive === next.sortingActive &&
  previous.onHeightChange === next.onHeightChange &&
  !kpiCatalogChangeAffectsRow(previous.config, next.config, next.kpi.id);

const MemoizedMeasuredKpiRow = memo(MeasuredKpiRow, sameMeasuredKpiRowProps);

function KpiTable({
  config,
  kpis,
  filters,
  expandedIds,
  onFiltersChange,
  onConfigChange,
  onToggleExpanded,
  onKpiChange,
  onDelete,
  onDuplicate,
  onReorder,
  onAddKpi,
  onEditLibrarySource,
  onViewKpi,
  focusedAssignment,
  numberSort,
  onNumberSortChange,
  performanceAreaSort,
  onPerformanceAreaSortChange,
  useCaseSort,
  onUseCaseSortChange
}: {
  config: KpiPoolConfig;
  kpis: KpiMetric[];
  filters: ColumnFilters;
  expandedIds: string[];
  onFiltersChange: (next: ColumnFilters) => void;
  onConfigChange: (next: KpiPoolConfig) => void;
  onToggleExpanded: (id: string) => void;
  onKpiChange: (next: KpiMetric) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onReorder: (sourceId: string, targetId: string, position: DropPosition) => void;
  onAddKpi: (beforeKpiId?: string) => void;
  onEditLibrarySource: (target: SourceLibraryEditTarget) => void;
  onViewKpi: (kpiId: string) => void;
  focusedAssignment?: UseCaseAssignment;
  numberSort: ColumnSortOrder;
  onNumberSortChange: (next: ColumnSortOrder) => void;
  performanceAreaSort: ColumnSortOrder;
  onPerformanceAreaSortChange: (next: ColumnSortOrder) => void;
  useCaseSort: ColumnSortOrder;
  onUseCaseSortChange: (next: ColumnSortOrder) => void;
}) {
  const [columnWidths, setColumnWidths] = useState(initialColumnWidths);
  const [hiddenEnumColumns, setHiddenEnumColumns] = useState<KpiEnumCategoryKey[]>(defaultHiddenEnumColumns);
  const [resizingColumn, setResizingColumn] = useState<number | null>(null);
  const [dragState, setDragState] = useState<{ sourceId: string; overId?: string; position?: DropPosition } | null>(null);
  const dragSessionRef = useRef<{ sourceId: string; overId?: string; position?: DropPosition } | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const scrollFrameRequestRef = useRef<number | null>(null);
  const [scrollFrame, setScrollFrame] = useState({ top: 0, height: 0, width: 0 });
  const [rowHeights, setRowHeights] = useState<Map<string, number>>(() => new Map());
  const stableOnToggleExpanded = useStableCallback(onToggleExpanded);
  const stableOnKpiChange = useStableCallback(onKpiChange);
  const stableOnDelete = useStableCallback(onDelete);
  const stableOnDuplicate = useStableCallback(onDuplicate);
  const stableOnReorder = useStableCallback(onReorder);
  const stableOnAddKpi = useStableCallback(onAddKpi);
  const visibleEnumCategories = useMemo(
    () => categoryFields.filter((category) => !hiddenEnumColumns.includes(category)),
    [hiddenEnumColumns]
  );
  const visibleColumnIndices = useMemo(
    () => [
      0,
      2,
      3,
      4,
      ...visibleEnumCategories.map((category) => 5 + categoryFields.indexOf(category)),
      7,
      8,
      9
    ],
    [visibleEnumCategories]
  );
  const tableColumnCount = visibleColumnIndices.length;
  const tableWidth = useMemo(
    () => visibleColumnIndices.reduce((sum, index) => sum + columnWidths[index], 0),
    [columnWidths, visibleColumnIndices]
  );
  const minimumTableWidth = useMemo(
    () => visibleColumnIndices.reduce((sum, index) => sum + minColumnWidths[index], 0),
    [visibleColumnIndices]
  );
  const fittedColumnWidths = useMemo(() => {
    const availableWidth = scrollFrame.width;
    if (!availableWidth || availableWidth >= tableWidth) {
      return visibleColumnIndices.map((index) => columnWidths[index]);
    }

    if (availableWidth <= minimumTableWidth) {
      return visibleColumnIndices.map((index) => minColumnWidths[index]);
    }

    const shrinkableWidth = tableWidth - minimumTableWidth;
    const shrinkRatio = shrinkableWidth > 0 ? (tableWidth - availableWidth) / shrinkableWidth : 0;
    return visibleColumnIndices.map((index) => {
      const preferredWidth = columnWidths[index];
      const minimumWidth = minColumnWidths[index];
      return preferredWidth - (preferredWidth - minimumWidth) * shrinkRatio;
    });
  }, [columnWidths, minimumTableWidth, scrollFrame.width, tableWidth, visibleColumnIndices]);
  const expandedIdSet = useMemo(() => new Set(expandedIds), [expandedIds]);
  const rowScopeFilters = useMemo(
    () => ({
      ...emptyFilters(),
      userGroups: filters.userGroups,
      useCases: filters.useCases
    }),
    [filters.userGroups, filters.useCases]
  );
  const rowHeightFor = useCallback(
    (kpi: KpiMetric) => {
      const expanded = expandedIdSet.has(kpi.id);
      return rowHeights.get(rowHeightKey(kpi.id, expanded)) ?? (expanded ? estimatedExpandedRowHeight : estimatedCollapsedRowHeight);
    },
    [expandedIdSet, rowHeights]
  );
  const virtualRows = useMemo(() => {
    let totalHeight = 0;
    let startIndex = 0;
    let endIndex = kpis.length;
    let topPadding = 0;
    const lowerBound = Math.max(0, scrollFrame.top - virtualOverscanPixels);
    const upperBound = scrollFrame.top + Math.max(scrollFrame.height, 1) + virtualOverscanPixels;

    for (let index = 0; index < kpis.length; index += 1) {
      const height = rowHeightFor(kpis[index]);
      const rowTop = totalHeight;
      const rowBottom = rowTop + height;
      if (rowBottom < lowerBound) {
        startIndex = index + 1;
        topPadding = rowBottom;
      }
      if (rowTop <= upperBound) {
        endIndex = index + 1;
      }
      totalHeight = rowBottom;
    }

    const visible = kpis.slice(startIndex, Math.max(startIndex, endIndex));
    const visibleHeight = visible.reduce((sum, kpi) => sum + rowHeightFor(kpi), 0);
    return {
      startIndex,
      visible,
      topPadding,
      bottomPadding: Math.max(0, totalHeight - topPadding - visibleHeight)
    };
  }, [kpis, rowHeightFor, scrollFrame]);

  const updateScrollFrame = useCallback(() => {
    const element = scrollRef.current;
    if (!element) {
      return;
    }

    setScrollFrame((current) => {
      const next = { top: element.scrollTop, height: element.clientHeight, width: element.clientWidth };
      return current.top === next.top && current.height === next.height && current.width === next.width ? current : next;
    });
  }, []);

  const scheduleScrollFrameUpdate = useCallback(() => {
    if (scrollFrameRequestRef.current !== null) return;
    scrollFrameRequestRef.current = window.requestAnimationFrame(() => {
      scrollFrameRequestRef.current = null;
      updateScrollFrame();
    });
  }, [updateScrollFrame]);

  const handleRowHeightChange = useCallback((id: string, expanded: boolean, height: number) => {
    setRowHeights((current) => {
      const key = rowHeightKey(id, expanded);
      if (Math.abs((current.get(key) ?? 0) - height) < 1) {
        return current;
      }

      const next = new Map(current);
      next.set(key, height);
      return next;
    });
  }, []);

  useLayoutEffect(() => {
    updateScrollFrame();
    const element = scrollRef.current;
    if (!element || typeof ResizeObserver === 'undefined') {
      return undefined;
    }

    const observer = new ResizeObserver(updateScrollFrame);
    observer.observe(element);
    return () => observer.disconnect();
  }, [updateScrollFrame]);

  useEffect(() => () => {
    if (scrollFrameRequestRef.current !== null) {
      window.cancelAnimationFrame(scrollFrameRequestRef.current);
    }
  }, []);

  useLayoutEffect(() => {
    updateScrollFrame();
  }, [kpis.length, updateScrollFrame]);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (element && scrollFrame.width >= minimumTableWidth && element.scrollLeft !== 0) {
      element.scrollLeft = 0;
    }
  }, [minimumTableWidth, scrollFrame.width]);

  useEffect(() => {
    const validIds = new Set(kpis.map((kpi) => kpi.id));
    setRowHeights((current) => {
      let changed = false;
      const next = new Map<string, number>();
      for (const [key, height] of current) {
        const id = key.endsWith(':expanded') ? key.slice(0, -9) : key.endsWith(':collapsed') ? key.slice(0, -10) : key;
        if (validIds.has(id)) {
          next.set(key, height);
        } else {
          changed = true;
        }
      }

      return changed ? next : current;
    });
  }, [kpis]);

  const startColumnResize = (index: number, event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();

    const startX = event.clientX;
    const startWidth = columnWidths[index];
    setResizingColumn(index);
    document.body.classList.add('column-resizing');

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const nextWidth = Math.max(minColumnWidths[index], startWidth + moveEvent.clientX - startX);
      setColumnWidths((current) => current.map((width, widthIndex) => (widthIndex === index ? nextWidth : width)));
    };

    const stopResize = () => {
      setResizingColumn(null);
      document.body.classList.remove('column-resizing');
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', stopResize);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', stopResize);
  };

  const resizeHandle = (index: number, label: string) => (
    <button
      className="column-resize-handle"
      type="button"
      aria-label={`Resize ${label} column`}
      title={`Resize ${label} column`}
      onMouseDown={(event) => startColumnResize(index, event)}
    />
  );

  const headerClass = (index: number) => (resizingColumn === index ? 'is-resizing' : undefined);
  const toggleEnumColumn = (category: KpiEnumCategoryKey) => {
    setHiddenEnumColumns((current) =>
      current.includes(category) ? current.filter((entry) => entry !== category) : [...current, category]
    );
  };
  const togglePerformanceAreaSort = () => {
    onPerformanceAreaSortChange(performanceAreaSort === undefined ? 'asc' : performanceAreaSort === 'asc' ? 'desc' : undefined);
  };
  const performanceAreaScopeUseCases = useMemo(
    () => focusedAssignment ? [focusedAssignment.useCase]
      : filteredUseCaseIds(config.enums.useCase, filters.userGroups, filters.useCases),
    [config.enums.useCase, filters.userGroups, filters.useCases, focusedAssignment]
  );
  const performanceAreaUseCaseOptions = useMemo(
    () => config.enums.useCase.filter((option) => performanceAreaScopeUseCases.includes(option.id)),
    [config.enums.useCase, performanceAreaScopeUseCases]
  );
  const performanceAreaHeaderOptions = useMemo(() => performanceAreaUseCaseOptions.flatMap((useCase) =>
    config.enums.performanceArea.filter((option) => option.useCase === useCase.id).map((option) => ({
      ...option, groupId: useCase.id, groupLabel: focusedAssignment ? undefined
        : `${config.enums.userGroup.find((group) => group.id === useCase.userGroup)?.label ?? 'Unassigned'} / ${useCase.label}`
    }))
  ), [config.enums.performanceArea, config.enums.userGroup, performanceAreaUseCaseOptions, focusedAssignment]);
  const performanceAreaManagerOptions = performanceAreaHeaderOptions;
  const performanceAreaFilterIds = useMemo(
    () => new Set(performanceAreaHeaderOptions.map((option) => option.id)),
    [performanceAreaHeaderOptions]
  );
  const noteLabelIds = useMemo(() => new Set(config.noteLabels.map((label) => label.id)), [config.noteLabels]);

  useEffect(() => {
    const nextPerformanceAreaFilter = filters.enums.performanceArea.filter((id) => performanceAreaFilterIds.has(id));
    if (nextPerformanceAreaFilter.length !== filters.enums.performanceArea.length) {
      onFiltersChange({
        ...filters,
        enums: {
          ...filters.enums,
          performanceArea: nextPerformanceAreaFilter
        }
      });
    }
  }, [filters, onFiltersChange, performanceAreaFilterIds]);

  useEffect(() => {
    const nextNoteLabels = filters.noteLabels.filter((id) => noteLabelIds.has(id));
    if (nextNoteLabels.length !== filters.noteLabels.length) {
      onFiltersChange({ ...filters, noteLabels: nextNoteLabels });
    }
  }, [filters, noteLabelIds, onFiltersChange]);

  const startRowDrag = useCallback((kpiId: string, event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();

    const initialState = { sourceId: kpiId };
    dragSessionRef.current = initialState;
    setDragState(initialState);
    document.body.classList.add('row-dragging');

    const updateTargetFromPoint = (clientX: number, clientY: number) => {
      const targetRow = document.elementFromPoint(clientX, clientY)?.closest<HTMLTableRowElement>('tr.compact-row[data-kpi-id]');
      const targetId = targetRow?.dataset.kpiId;
      if (!targetRow || !targetId || targetId === kpiId) {
        dragSessionRef.current = initialState;
        setDragState(initialState);
        return;
      }

      const rect = targetRow.getBoundingClientRect();
      const position: DropPosition = clientY < rect.top + rect.height / 2 ? 'before' : 'after';
      const nextState = { sourceId: kpiId, overId: targetId, position };
      dragSessionRef.current = nextState;
      setDragState(nextState);
    };

    const handleMouseMove = (moveEvent: MouseEvent) => {
      moveEvent.preventDefault();
      const scroller = scrollRef.current;
      if (scroller) {
        const rect = scroller.getBoundingClientRect();
        if (moveEvent.clientY < rect.top + rowDragAutoScrollEdge) {
          scroller.scrollTop = Math.max(0, scroller.scrollTop - rowDragAutoScrollStep);
        } else if (moveEvent.clientY > rect.bottom - rowDragAutoScrollEdge) {
          scroller.scrollTop += rowDragAutoScrollStep;
        }
      }
      updateTargetFromPoint(moveEvent.clientX, moveEvent.clientY);
    };

    const stopRowDrag = () => {
      const finalState = dragSessionRef.current;
      if (finalState?.overId && finalState.sourceId !== finalState.overId) {
        stableOnReorder(finalState.sourceId, finalState.overId, finalState.position ?? 'before');
      }

      dragSessionRef.current = null;
      setDragState(null);
      document.body.classList.remove('row-dragging');
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', stopRowDrag);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', stopRowDrag);
  }, [stableOnReorder]);

  return (
    <section className="table-panel">
      <div
        className={`table-scroll ${scrollFrame.width >= minimumTableWidth ? 'columns-fit' : 'columns-overflow'}`}
        ref={scrollRef}
        onScroll={scheduleScrollFrameUpdate}
      >
        <table className="kpi-table" style={{ width: '100%', minWidth: minimumTableWidth }}>
          <colgroup>
            {visibleColumnIndices.map((index, visibleIndex) => (
              <col key={index} style={{ width: fittedColumnWidths[visibleIndex] }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th className={headerClass(0)}>
                <div className="sortable-header-control">
                <NameHeaderFilter config={config} filters={filters} onChange={onFiltersChange} />
                <button
                  className={`mini-icon-button sort-toggle ${numberSort ? 'is-active' : ''}`}
                  type="button"
                  aria-label={numberSort === 'asc' ? 'Sort KPI numbers descending' : numberSort === 'desc' ? 'Clear KPI number sort' : 'Sort KPI numbers ascending'}
                  title={`Sort Name / Description by KPI number${numberSort ? ` (${numberSort === 'asc' ? 'ascending' : 'descending'})` : ''}; retained as secondary sort`}
                  onClick={() => onNumberSortChange(numberSort === undefined ? 'asc' : numberSort === 'asc' ? 'desc' : undefined)}
                >
                  {numberSort === 'desc' ? <SortDesc size={13} aria-hidden="true" /> : <SortAsc size={13} aria-hidden="true" />}
                </button>
                </div>
                {resizeHandle(0, 'Name and description')}
              </th>
              <th className={headerClass(2)}>
                <SourceHeaderFilter config={config} filters={filters} onChange={onFiltersChange} />
                {resizeHandle(2, 'Source')}
              </th>
              <th className={headerClass(3)}>
                <TextHeaderFilter
                  label="Formula"
                  value={filters.formula}
                  placeholder="Search formula..."
                  onChange={(formula) => onFiltersChange({ ...filters, formula })}
                />
                {resizeHandle(3, 'Formula')}
              </th>
              <th className={headerClass(4)}>
                <ScaleHeaderFilter config={config} onConfigChange={onConfigChange} value={filters.scales} onChange={(scales) => onFiltersChange({ ...filters, scales })} />
                {resizeHandle(4, 'Spatial Scales')}
              </th>
              {visibleEnumCategories.map((category) => {
                const columnIndex = 5 + categoryFields.indexOf(category);
                return (
                <th className={headerClass(columnIndex)} key={category}>
                  <EnumHeader
                    config={config}
                    category={category}
                    filter={filters.enums[category]}
                    onFilterChange={(selected) =>
                      onFiltersChange({
                        ...filters,
                        enums: {
                          ...filters.enums,
                          [category]: selected
                        }
                      })
                    }
                    onConfigChange={onConfigChange}
                  />
                  {resizeHandle(columnIndex, enumCategoryLabels[category])}
                </th>
              );
              })}
              <th className={headerClass(7)}>
                <div className="sortable-header-control">
                  <EnumHeader
                    config={config}
                    category="performanceArea"
                    filter={filters.enums.performanceArea}
                    onFilterChange={(performanceArea) =>
                      onFiltersChange({
                        ...filters,
                        enums: {
                          ...filters.enums,
                          performanceArea
                        }
                      })
                    }
                    onConfigChange={onConfigChange}
                    filterOptions={performanceAreaHeaderOptions}
                    manageOptions={performanceAreaManagerOptions}
                    performanceAreaUseCaseOptions={performanceAreaUseCaseOptions}
                  />
                  <button
                    className={`mini-icon-button sort-toggle ${performanceAreaSort ? 'is-active' : ''}`}
                    type="button"
                    aria-label={
                      performanceAreaSort === 'asc'
                        ? 'Sort performance areas descending'
                        : performanceAreaSort === 'desc'
                          ? 'Clear performance area sort'
                          : 'Sort performance areas ascending'
                    }
                    title={
                      performanceAreaSort === 'asc'
                        ? focusedAssignment ? 'Performance Area: definition order (first assigned area)' : 'Performance Area: A-Z using smallest label'
                        : performanceAreaSort === 'desc'
                          ? focusedAssignment ? 'Performance Area: reverse definition order (last assigned area)' : 'Performance Area: Z-A using largest label'
                          : 'Sort Performance Area'
                    }
                    onClick={togglePerformanceAreaSort}
                  >
                    {performanceAreaSort === 'desc' ? <SortDesc size={13} aria-hidden="true" /> : <SortAsc size={13} aria-hidden="true" />}
                  </button>
                </div>
                {resizeHandle(7, enumCategoryLabels.performanceArea)}
              </th>
              <th className={headerClass(8)}>
                <UseCaseHeader
                  sortOrder={useCaseSort}
                  onSortChange={onUseCaseSortChange}
                  config={config}
                  userGroupFilter={filters.userGroups}
                  useCaseFilter={filters.useCases}
                  onSelectionChange={(userGroups, useCases) => onFiltersChange({ ...filters, userGroups, useCases })}
                  onConfigChange={onConfigChange}
                />
                {resizeHandle(8, 'User Group / Use Case')}
              </th>
              <th className={headerClass(9)}>
                <div className="last-modified-header">
                  <div className="header-title timestamp-header-title">Last Modified</div>
                </div>
                {resizeHandle(9, 'Last Modified')}
              </th>
            </tr>
          </thead>
          <tbody>
            {virtualRows.topPadding > 0 ? (
              <tr className="virtual-spacer-row" aria-hidden="true">
                <td colSpan={tableColumnCount} style={{ height: virtualRows.topPadding }} />
              </tr>
            ) : null}
            {kpis.length === 0 ? (
              <tr>
                <td colSpan={tableColumnCount} className="empty-table">
                  No KPIs match the current header filters.
                </td>
              </tr>
            ) : null}
            {virtualRows.visible.map((kpi) => (
              <MemoizedMeasuredKpiRow
                key={kpi.id}
                config={config}
                kpi={kpi}
                filters={rowScopeFilters}
                expanded={expandedIdSet.has(kpi.id)}
                dragPosition={dragState?.overId === kpi.id ? dragState.position : undefined}
                visibleEnumCategories={visibleEnumCategories}
                tableColumnCount={tableColumnCount}
                tableViewportWidth={scrollFrame.width}
                useCaseAssignment={focusedAssignment}
                sortingActive={Boolean(numberSort || performanceAreaSort || useCaseSort)}
                onExpand={stableOnToggleExpanded}
                onChange={stableOnKpiChange}
                onConfigChange={onConfigChange}
                onDelete={stableOnDelete}
                onDuplicate={stableOnDuplicate}
                onInsertBefore={stableOnAddKpi}
                onDragHandleMouseDown={startRowDrag}
                onEditLibrarySource={onEditLibrarySource}
                onViewKpi={onViewKpi}
                onHeightChange={handleRowHeightChange}
              />
            ))}
            {virtualRows.bottomPadding > 0 ? (
              <tr className="virtual-spacer-row" aria-hidden="true">
                <td colSpan={tableColumnCount} style={{ height: virtualRows.bottomPadding }} />
              </tr>
            ) : null}
            <tr className="add-kpi-row">
              <td colSpan={tableColumnCount}>
                <button className="secondary-action small" type="button" onClick={() => onAddKpi()}>
                  <Plus size={15} aria-hidden="true" />
                  Add KPI
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

type SaveState = 'idle' | 'loading' | 'saving' | 'saved' | 'error';

function SaveActions({
  saveDisabled,
  forceSaveDisabled,
  remoteActionTitle,
  onSave,
  onForceSave
}: {
  saveDisabled: boolean;
  forceSaveDisabled: boolean;
  remoteActionTitle?: string;
  onSave: () => void;
  onForceSave: () => void;
}) {
  const [open, setOpen] = useState(false);
  const controlRef = useCloseOnOutsideClick<HTMLDivElement>(open, () => setOpen(false));

  return (
    <div className="topbar-menu save-split-action" ref={controlRef} data-preserve-source-library-state>
      <button
        className="primary-action small save-main-action"
        type="button"
        onClick={onSave}
        disabled={saveDisabled}
        title={remoteActionTitle ?? 'Merge changes while preserving every deletion made in this editor'}
      >
        <Save size={15} aria-hidden="true" />
        Save
      </button>
      <button
        className="primary-action small topbar-menu-toggle save-menu-toggle"
        type="button"
        aria-label="Show save options"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        disabled={forceSaveDisabled}
        title={remoteActionTitle ?? 'Show save options'}
      >
        <ChevronDown size={14} aria-hidden="true" className={open ? 'rotate' : ''} />
      </button>
      {open ? (
        <div className="popup-surface topbar-action-menu" role="menu">
          <button
            className="topbar-action-menu-item danger-action"
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onForceSave();
            }}
            disabled={forceSaveDisabled}
            title={remoteActionTitle ?? 'Replace the complete hosted JSON, including deletions'}
          >
            Force Save
          </button>
        </div>
      ) : null}
    </div>
  );
}

function HtmlActions({
  onImport,
  onExport
}: {
  onImport: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onExport: () => void;
}) {
  const [open, setOpen] = useState(false);
  const controlRef = useCloseOnOutsideClick<HTMLDivElement>(open, () => setOpen(false));
  const importInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="topbar-menu" ref={controlRef}>
      <button
        className="secondary-action small topbar-menu-toggle overflow-menu-toggle"
        type="button"
        aria-label="Show import and export options"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        title="Import HTML or JSON, or export HTML"
      >
        <Ellipsis size={17} aria-hidden="true" />
      </button>
      {open ? (
        <div className="popup-surface topbar-action-menu" role="menu">
          <button
            className="topbar-action-menu-item"
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              importInputRef.current?.click();
            }}
          >
            <Upload size={15} aria-hidden="true" />
            Import HTML / JSON
          </button>
          <button
            className="topbar-action-menu-item"
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onExport();
            }}
          >
            <Download size={15} aria-hidden="true" />
            Export HTML
          </button>
        </div>
      ) : null}
      <input
        ref={importInputRef}
        className="hidden-file"
        type="file"
        accept="text/html,application/json,.html,.htm,.json"
        onChange={onImport}
      />
    </div>
  );
}

function ExcelExportActions({
  resultCount,
  onExport
}: {
  resultCount: number;
  onExport: (selectedColumns: readonly KpiExcelColumnKey[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [selectedColumns, setSelectedColumns] = useState<KpiExcelColumnKey[]>(DEFAULT_KPI_EXCEL_COLUMNS);
  const controlRef = useCloseOnOutsideClick<HTMLDivElement>(open, () => setOpen(false));
  const selectedColumnSet = new Set(selectedColumns);

  const toggleColumn = (key: KpiExcelColumnKey) => {
    setSelectedColumns((current) => current.includes(key)
      ? current.filter((columnKey) => columnKey !== key)
      : KPI_EXCEL_COLUMNS
        .map((column) => column.key)
        .filter((columnKey) => columnKey === key || current.includes(columnKey) || (key === 'source' && columnKey === 'sourceStatus'))
    );
  };

  return (
    <div className="topbar-menu" ref={controlRef}>
      <button
        className="secondary-action small topbar-menu-toggle excel-export-toggle"
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        title={`Choose columns for the ${resultCount} currently filtered KPI${resultCount === 1 ? '' : 's'} and export to Excel`}
      >
        <Table2 size={15} aria-hidden="true" />
        Export Excel
        <ChevronDown size={13} aria-hidden="true" className={open ? 'rotate' : ''} />
      </button>
      {open ? (
        <div className="popup-surface topbar-action-menu excel-export-menu" role="dialog" aria-label="Choose Excel export columns">
          <div className="excel-export-column-list">
            {KPI_EXCEL_COLUMNS.map((column) => (
              <label className="check-row excel-export-option" key={column.key}>
                <input
                  type="checkbox"
                  checked={selectedColumnSet.has(column.key)}
                  disabled={column.key === 'sourceStatus' && selectedColumnSet.has('source')}
                  title={column.key === 'sourceStatus' && selectedColumnSet.has('source') ? 'Included with Source' : undefined}
                  onChange={() => toggleColumn(column.key)}
                />
                <span>{column.label}</span>
              </label>
            ))}
          </div>
          <div className="excel-export-footer">
            <button
              className="primary-action small"
              type="button"
              disabled={selectedColumns.length === 0}
              onClick={() => {
                setOpen(false);
                onExport(selectedColumns);
              }}
            >
              <Download size={14} aria-hidden="true" />
              Export
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function EditorApp({
  initialConfig,
  initialWarnings,
  initialEtag,
  initialRemoteExists,
  hostedSecret,
  exportedSnapshot,
  onAuthorizationLost
}: {
  initialConfig: KpiPoolConfig;
  initialWarnings: string[];
  initialEtag: string | null;
  initialRemoteExists: boolean;
  hostedSecret?: string;
  exportedSnapshot: boolean;
  onAuthorizationLost?: () => void;
}) {
  const [config, setConfig] = useState(initialConfig);
  const [warnings, setWarnings] = useState(initialWarnings);
  const [etag, setEtag] = useState(initialEtag);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(!initialRemoteExists && !exportedSnapshot);
  const [saveNotice, setSaveNotice] = useState(
    exportedSnapshot
      ? 'Offline snapshot: hosted JSON saving is disabled.'
      : initialRemoteExists
        ? 'Connected to hosted JSON.'
        : 'The hosted JSON is empty. Save to initialize it.'
  );
  const [filters, setFilters] = useState(emptyFilters);
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [pinnedFilterIds, setPinnedFilterIds] = useState<string[]>([]);
  const [examineAssignment, setExamineAssignment] = useState<UseCaseAssignment | undefined>(() => validDefaultFocus(initialConfig, initialConfig.defaultFocus));
  const [focusedAssignment, setFocusedAssignment] = useState<UseCaseAssignment | undefined>(() => validDefaultFocus(initialConfig, initialConfig.defaultFocus));
  const [hideOutsideFocusedGroup, setHideOutsideFocusedGroup] = useState(true);
  const [performanceAreaSort, setPerformanceAreaSort] = useState<ColumnSortOrder>();
  const [numberSort, setNumberSort] = useState<ColumnSortOrder>('asc');
  const [useCaseSort, setUseCaseSort] = useState<ColumnSortOrder>();
  const [sourceLibraryEditRequest, setSourceLibraryEditRequest] = useState<SourceLibraryEditRequest>();
  const [viewedPrerequisiteKpiIds, setViewedPrerequisiteKpiIds] = useState<string[]>([]);
  const [highlightedPrerequisiteKpi, setHighlightedPrerequisiteKpi] = useState<{ kpiId: string; requestId: number }>();
  const editLibrarySource = useCallback((target: SourceLibraryEditTarget) => {
    setSourceLibraryEditRequest((current) => ({ ...target, requestId: (current?.requestId ?? 0) + 1 }));
  }, []);
  const viewPrerequisiteKpi = useCallback((kpiId: string) => {
    if (viewedPrerequisiteKpiIds.includes(kpiId)) {
      setHighlightedPrerequisiteKpi((current) => ({ kpiId, requestId: (current?.requestId ?? 0) + 1 }));
      return;
    }
    setHighlightedPrerequisiteKpi(undefined);
    setViewedPrerequisiteKpiIds((current) => [kpiId, ...current]);
  }, [viewedPrerequisiteKpiIds]);
  const closePrerequisiteKpi = useCallback(() => {
    setViewedPrerequisiteKpiIds([]);
    setHighlightedPrerequisiteKpi(undefined);
  }, []);
  useEffect(() => {
    if (!highlightedPrerequisiteKpi) return undefined;
    const requestId = highlightedPrerequisiteKpi.requestId;
    const timeout = window.setTimeout(() => {
      setHighlightedPrerequisiteKpi((current) => current?.requestId === requestId ? undefined : current);
    }, transientSourceHighlightDurationMs);
    return () => window.clearTimeout(timeout);
  }, [highlightedPrerequisiteKpi?.requestId]);
  const baselineKpisRef = useRef(new Map(initialConfig.kpis.map((kpi) => [kpi.id, kpi])));
  const lastSyncedKpiIdsRef = useRef(
    new Set(initialRemoteExists ? initialConfig.kpis.map((kpi) => kpi.id) : [])
  );
  const lastSyncedDataSourceIdsRef = useRef(
    new Set(initialRemoteExists ? initialConfig.dataSources.map((source) => source.id) : [])
  );
  const lastSyncedRelationIdsRef = useRef(
    new Set(initialRemoteExists ? initialConfig.tableRelations.map((relation) => relation.id) : [])
  );
  const lastSyncedLookupIdsRef = useRef(
    new Set(initialRemoteExists ? initialConfig.lookups.map((lookup) => lookup.id) : [])
  );
  const lastSyncedConfigRef = useRef<KpiPoolConfig | undefined>(
    initialRemoteExists ? initialConfig : undefined
  );
  const indexesCacheRef = useRef<{ config: KpiPoolConfig; indexes: AppIndexes }>();
  const configRef = useRef(config);
  configRef.current = config;

  const commitConfig = useCallback((action: KpiPoolConfig | ((current: KpiPoolConfig) => KpiPoolConfig)) => {
    setHasUnsavedChanges(true);
    setConfig((current) => {
      const candidateConfig = reconcileLinkTransfers(typeof action === 'function' ? action(current) : action);
      // Several catalog operations intentionally walk every entry to synchronize
      // linked domains. Restore structural sharing for entries that the walk did
      // not actually change so memoized KPI rows do not all re-render.
      const next = {
        ...candidateConfig,
        valueEnums: preserveUnchangedEntries(current.valueEnums, candidateConfig.valueEnums),
        valueEnumGroups: preserveUnchangedEntries(current.valueEnumGroups, candidateConfig.valueEnumGroups),
        dataSources: preserveUnchangedEntries(current.dataSources, candidateConfig.dataSources),
        dataSourceGroups: preserveUnchangedEntries(current.dataSourceGroups, candidateConfig.dataSourceGroups),
        tableRelations: preserveUnchangedEntries(current.tableRelations, candidateConfig.tableRelations),
        lookups: preserveUnchangedEntries(current.lookups, candidateConfig.lookups),
        lookupGroups: preserveUnchangedEntries(current.lookupGroups, candidateConfig.lookupGroups),
        variables: preserveUnchangedEntries(current.variables, candidateConfig.variables),
        variableGroups: preserveUnchangedEntries(current.variableGroups, candidateConfig.variableGroups)
      };
      const currentById = new Map(current.kpis.map((kpi) => [kpi.id, kpi]));
      const nextIds = new Set(next.kpis.map((kpi) => kpi.id));
      const kpis = next.kpis.map((candidate) => {
        const previous = currentById.get(candidate.id);
        if (!previous) {
          const created = Number.isFinite(Date.parse(candidate.lastModified))
            ? candidate
            : { ...candidate, lastModified: nextEditTimestamp() };
          baselineKpisRef.current.set(created.id, created);
          return created;
        }

        if (previous === candidate) {
          return previous;
        }

        if (sameKpiMaterial(previous, candidate)) {
          return previous;
        }

        const baseline = baselineKpisRef.current.get(candidate.id);
        if (baseline && sameKpiMaterial(baseline, candidate)) {
          return { ...candidate, lastModified: baseline.lastModified };
        }

        return { ...candidate, lastModified: nextEditTimestamp(previous.lastModified) };
      });

      for (const id of baselineKpisRef.current.keys()) {
        if (!nextIds.has(id)) {
          baselineKpisRef.current.delete(id);
        }
      }

      return { ...next, kpis };
    });
  }, []);

  const indexes = useMemo(() => {
    const previous = indexesCacheRef.current;
    const next = buildAppIndexes(config, previous?.config, previous?.indexes);
    indexesCacheRef.current = { config, indexes: next };
    return next;
  }, [config]);
  const deferredFilters = useDeferredValue(filters);
  const pinnedFilterIdSet = useMemo(() => new Set(pinnedFilterIds), [pinnedFilterIds]);
  const filterMatchCacheRef = useRef<{
    filters: ColumnFilters;
    dataSources: DataSource[];
    sourceStatuses: Map<string, SourceStatus>;
    focusedAssignment?: UseCaseAssignment;
    ids: Set<string>;
  }>();
  const activeDeferredFilterCount = activeFilterCount(deferredFilters);
  let filterMatchIds: Set<string> | undefined;
  if (activeDeferredFilterCount > 0) {
    const cached = filterMatchCacheRef.current;
    // Keep the result set stable while KPI values are being edited. Recompute it
    // when the user changes the filters or their focus; otherwise a field
    // can stop matching its own filter and make its row disappear mid-edit.
    // Source filters must also reflect table/field edits and prerequisite readiness changes.
    if (cached?.filters === deferredFilters && cached.focusedAssignment === focusedAssignment
      && ((!deferredFilters.sourceFlags.length && !deferredFilters.sourceStatus) || cached.dataSources === config.dataSources)
      && (!deferredFilters.sourceStatus || (cached.sourceStatuses.size === indexes.searchByKpiId.size
        && [...indexes.searchByKpiId].every(([id, entry]) => cached.sourceStatuses.get(id) === entry.sources.status)))) {
      filterMatchIds = cached.ids;
    } else {
      const compiledFilters = compileFilters(deferredFilters);
      filterMatchIds = new Set(
        config.kpis
          .filter((kpi) => matchesFilters(indexes, kpi, compiledFilters, pinnedFilterIdSet, focusedAssignment))
          .map((kpi) => kpi.id)
      );
      filterMatchCacheRef.current = { filters: deferredFilters, dataSources: config.dataSources,
        sourceStatuses: new Map([...indexes.searchByKpiId].map(([id, entry]) => [id, entry.sources.status])),
        focusedAssignment, ids: filterMatchIds };
    }
  }
  const filteredKpis = useMemo(
    () =>
      config.kpis.filter(
        (kpi) =>
          (!filterMatchIds || filterMatchIds.has(kpi.id) || pinnedFilterIdSet.has(kpi.id)) &&
          (!focusedAssignment || !hideOutsideFocusedGroup || hasUseCaseAssignment(kpi, focusedAssignment))
      ),
    [config.kpis, filterMatchIds, focusedAssignment, hideOutsideFocusedGroup, pinnedFilterIdSet]
  );
  const visibleKpis = useMemo(() => {
    if (useCaseSort) {
      return sortKpisByNumber(filteredKpis, numberSort, (left, right) =>
        compareUseCaseAssignments(config.enums.userGroup, config.enums.useCase, left, right, useCaseSort)
      );
    }
    if (!performanceAreaSort) {
      return sortKpisByNumber(filteredKpis, numberSort);
    }

    return sortKpisByNumber(filteredKpis, numberSort, (left, right) => {
      if (focusedAssignment) {
        return compareFocusedPerformanceAreas(config.enums.performanceArea, left, right, focusedAssignment.useCase, performanceAreaSort);
      }
      const leftKey = performanceAreaSortKey(config, left, deferredFilters, focusedAssignment, performanceAreaSort);
      const rightKey = performanceAreaSortKey(config, right, deferredFilters, focusedAssignment, performanceAreaSort);
      const result = leftKey.localeCompare(rightKey, undefined, { sensitivity: 'base', numeric: true });
      return performanceAreaSort === 'asc' ? result : -result;
    });
  }, [config, deferredFilters, filteredKpis, focusedAssignment, numberSort, performanceAreaSort, useCaseSort]);
  const filterCount = activeFilterCount(filters);
  const viewedPrerequisiteKpis = useMemo(() => viewedPrerequisiteKpiIds.flatMap((kpiId) => {
    const kpi = config.kpis.find((entry) => entry.id === kpiId);
    return kpi ? [kpi] : [];
  }), [config.kpis, viewedPrerequisiteKpiIds]);

  const setConfigAndRepairExpansion = (next: KpiPoolConfig) => {
    const validFocus = validDefaultFocus(next, next.defaultFocus);
    const normalizedNext = {
      ...next,
      defaultFocus: validFocus
    };
    commitConfig(normalizedNext);
    const validIds = new Set(normalizedNext.kpis.map((kpi) => kpi.id));
    setExpandedIds((current) => current.filter((id) => validIds.has(id)));
    setPinnedFilterIds((current) => current.filter((id) => validIds.has(id)));
    setFocusedAssignment((current) => (current && validDefaultFocus(normalizedNext, current) ? current : validFocus));
    setExamineAssignment((current) => (current && validDefaultFocus(normalizedNext, current) ? current : validFocus));
  };

  const updateFilters = (next: ColumnFilters) => {
    setPinnedFilterIds([]);
    setFilters(next);
  };

  const enterUseCaseFocus = (assignment: UseCaseAssignment) => {
    setFocusedAssignment(assignment);
    commitConfig((current) => ({
      ...current,
      defaultFocus: assignment
    }));
    updateFilters({
      ...filters,
      userGroups: [],
      useCases: []
    });
  };

  const exitUseCaseFocus = () => {
    setFocusedAssignment(undefined);
    commitConfig((current) => ({
      ...current,
      defaultFocus: undefined
    }));
  };

  const addKpi = (beforeKpiId?: string) => {
    const defaultUserGroup =
      filters.useCases.length > 0 && filters.userGroups.length === 0 && config.enums.userGroup.length === 0
        ? createEnumOption('Unspecified User Group')
        : undefined;
    const configForNewKpi = defaultUserGroup
      ? {
          ...config,
          enums: {
            ...config.enums,
            userGroup: [defaultUserGroup]
          }
        }
      : config;
    const matchingKpi = createKpiMatchingFilters(filters, configForNewKpi);
    const kpi = focusedAssignment ? setUseCaseAssignment(matchingKpi, focusedAssignment, true) : matchingKpi;
    const insertionIndex = beforeKpiId
      ? Math.max(0, configForNewKpi.kpis.findIndex((entry) => entry.id === beforeKpiId))
      : configForNewKpi.kpis.length;
    commitConfig({
      ...configForNewKpi,
      kpis: [...configForNewKpi.kpis.slice(0, insertionIndex), kpi, ...configForNewKpi.kpis.slice(insertionIndex)]
    });
    setExpandedIds((current) => [...new Set([...current, kpi.id])]);
    if (filterCount > 0) {
      setPinnedFilterIds((current) => [...new Set([...current, kpi.id])]);
    }
  };

  const toggleExpanded = (id: string) => {
    setExpandedIds((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]));
  };

  const collapseAllRows = () => {
    setExpandedIds([]);
  };

  const deleteKpi = (kpiId: string) => {
    const kpi = config.kpis.find((entry) => entry.id === kpiId);
    if (!window.confirm(`Delete "${kpi?.name ?? 'this KPI'}"?`)) {
      return;
    }

    setConfigAndRepairExpansion({
      ...config,
      kpis: config.kpis
        .filter((entry) => entry.id !== kpiId)
        .map((entry) => ({
          ...entry,
          sources: entry.sources.filter((source) => source.type !== 'kpi' || source.kpiId !== kpiId),
          prerequisite: {
            ...entry.prerequisite,
            kpis: entry.prerequisite.kpis.filter((id) => id !== kpiId)
          }
        }))
    });
    setViewedPrerequisiteKpiIds((current) => current.filter((id) => id !== kpiId));
    setHighlightedPrerequisiteKpi((current) => current?.kpiId === kpiId ? undefined : current);
  };

  const duplicateKpi = (kpiId: string) => {
    const sourceIndex = config.kpis.findIndex((entry) => entry.id === kpiId);
    const source = config.kpis[sourceIndex];
    if (!source) {
      return;
    }

    const duplicate = duplicateKpiMetric(source, focusedAssignment);
    commitConfig({
      ...config,
      kpis: [...config.kpis.slice(0, sourceIndex + 1), duplicate, ...config.kpis.slice(sourceIndex + 1)]
    });
    setExpandedIds((current) => [...new Set([...current, duplicate.id])]);
    if (filterCount > 0) {
      setPinnedFilterIds((current) => [...new Set([...current, duplicate.id])]);
    }
  };

  const reorderKpi = (sourceId: string, targetId: string, position: DropPosition) => {
    if (sourceId === targetId) {
      return;
    }

    commitConfig((current) => {
      const sourceIndex = current.kpis.findIndex((entry) => entry.id === sourceId);
      if (sourceIndex < 0 || !current.kpis.some((entry) => entry.id === targetId)) {
        return current;
      }

      const nextKpis = [...current.kpis];
      const [moved] = nextKpis.splice(sourceIndex, 1);
      const targetIndex = nextKpis.findIndex((entry) => entry.id === targetId);
      if (targetIndex < 0) {
        return current;
      }

      nextKpis.splice(position === 'after' ? targetIndex + 1 : targetIndex, 0, moved);
      return {
        ...current,
        kpis: nextKpis
      };
    });
  };

  const updateKpiFromRow = useCallback((next: KpiMetric) => {
    const previous = configRef.current.kpis.find((entry) => entry.id === next.id);
    if (
      (filters.name.trim() || filters.description.trim()) &&
      previous &&
      (previous.name !== next.name || previous.description.overview !== next.description.overview)
    ) {
      setPinnedFilterIds((current) => [...new Set([...current, next.id])]);
    }

    commitConfig((current) => {
      const updated = updateKpi(current, next.id, () => next);
      return { ...updated, kpis: updated.kpis.map((entry) => reconcileKpiScenarios(updated, entry)) };
    });
  }, [commitConfig, filters.description, filters.name]);

  const replaceWithRemoteConfig = (result: RemoteConfigResult, notice: string) => {
    const repaired = repairConfig(result.config);
    baselineKpisRef.current = new Map(repaired.config.kpis.map((kpi) => [kpi.id, kpi]));
    lastSyncedKpiIdsRef.current = new Set(repaired.config.kpis.map((kpi) => kpi.id));
    lastSyncedDataSourceIdsRef.current = new Set(repaired.config.dataSources.map((source) => source.id));
    lastSyncedRelationIdsRef.current = new Set(repaired.config.tableRelations.map((relation) => relation.id));
    lastSyncedLookupIdsRef.current = new Set(repaired.config.lookups.map((lookup) => lookup.id));
    lastSyncedConfigRef.current = repaired.config;
    setConfig(repaired.config);
    setHasUnsavedChanges(false);
    setEtag(result.etag);
    setWarnings([...repaired.warnings, ...(result.warnings ?? [])]);
    const validIds = new Set(repaired.config.kpis.map((kpi) => kpi.id));
    setPinnedFilterIds((current) => current.filter((id) => validIds.has(id)));
    setExpandedIds((current) => current.filter((id) => validIds.has(id)));
    setExamineAssignment((current) => (current && validDefaultFocus(repaired.config, current) ? current : undefined));
    setFocusedAssignment((current) => (current && validDefaultFocus(repaired.config, current) ? current : undefined));
    setSaveState('saved');
    setSaveNotice(notice);
  };

  const handleRemoteFailure = (error: unknown, fallback: string) => {
    if (error instanceof RemoteConfigError && error.status === 401) {
      onAuthorizationLost?.();
      return;
    }
    setSaveState('error');
    setSaveNotice(error instanceof Error ? error.message : fallback);
  };

  const canSaveLinkConfiguration = () => {
    const issue = linkConfigurationIssue(config);
    if (!issue) return true;
    setSaveState('error');
    setSaveNotice(issue);
    return false;
  };

  const saveToHostedJson = async () => {
    if (exportedSnapshot || !hostedSecret || !canSaveLinkConfiguration()) {
      return;
    }

    setSaveState('saving');
    setSaveNotice('Reading and merging with the hosted JSON...');
    try {
      const currentKpiIds = new Set(config.kpis.map((kpi) => kpi.id));
      const deletedKpiIds = [...lastSyncedKpiIdsRef.current].filter((id) => !currentKpiIds.has(id));
      const currentDataSourceIds = new Set(config.dataSources.map((source) => source.id));
      const deletedDataSourceIds = [...lastSyncedDataSourceIdsRef.current].filter(
        (id) => !currentDataSourceIds.has(id)
      );
      const currentRelationIds = new Set(config.tableRelations.map((relation) => relation.id));
      const deletedRelationIds = [...lastSyncedRelationIdsRef.current].filter(
        (id) => !currentRelationIds.has(id)
      );
      const currentLookupIds = new Set(config.lookups.map((lookup) => lookup.id));
      const deletedLookupIds = [...lastSyncedLookupIdsRef.current].filter(
        (id) => !currentLookupIds.has(id)
      );
      const result = await syncRemoteConfig(
        hostedSecret,
        config,
        lastSyncedConfigRef.current,
        etag,
        deletedKpiIds,
        deletedDataSourceIds,
        deletedRelationIds,
        deletedLookupIds
      );
      replaceWithRemoteConfig(
        result,
        result.mergedAfterRemoteChange
          ? 'Saved after merging changes made by another editor.'
          : 'Saved to hosted JSON.'
      );
    } catch (error) {
      handleRemoteFailure(error, 'The hosted JSON could not be saved.');
    }
  };

  const forceSaveToHostedJson = async () => {
    if (exportedSnapshot || !hostedSecret || !canSaveLinkConfiguration()) {
      return;
    }
    if (
      !window.confirm(
        'Force Save replaces the complete hosted JSON, including deletions. Continue?'
      )
    ) {
      return;
    }

    setSaveState('saving');
    setSaveNotice('Replacing the hosted JSON...');
    try {
      const result = await forceRemoteConfig(hostedSecret, config, etag);
      replaceWithRemoteConfig(result, 'Hosted JSON was force-replaced.');
    } catch (error) {
      if (
        error instanceof RemoteConfigError &&
        error.conflict &&
        window.confirm(
          'Another editor saved a newer version. Overwrite that newer hosted JSON anyway? This cannot be merged automatically.'
        )
      ) {
        try {
          const result = await forceRemoteConfig(hostedSecret, config, etag, true);
          replaceWithRemoteConfig(result, 'A newer hosted JSON was explicitly overwritten.');
          return;
        } catch (overrideError) {
          handleRemoteFailure(overrideError, 'The hosted JSON could not be force-replaced.');
          return;
        }
      }
      handleRemoteFailure(error, 'The hosted JSON could not be force-replaced.');
    }
  };

  const refreshFromHostedJson = async () => {
    if (exportedSnapshot || !hostedSecret) {
      return;
    }
    if (hasUnsavedChanges && !window.confirm('Discard local changes and reload the hosted JSON?')) {
      return;
    }

    setSaveState('loading');
    setSaveNotice('Reloading hosted JSON...');
    try {
      const result = await loadRemoteConfig(hostedSecret);
      replaceWithRemoteConfig(result, 'Reloaded from hosted JSON.');
    } catch (error) {
      handleRemoteFailure(error, 'The hosted JSON could not be reloaded.');
    }
  };

  const importHtml = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    try {
      const parsed = readConfigImport(await file.text(), file.name, readConfigFromHtml);
      const repaired = repairConfig(parsed);
      const merged = mergeImportedConfig(config, repaired.config);
      const normalizedMerged = repairConfig(merged.config);
      const incomingById = new Map(normalizedMerged.config.kpis.map((kpi) => [kpi.id, kpi]));
      const nextBaselines = new Map(baselineKpisRef.current);
      for (const id of merged.importedKpiIds) {
        const importedKpi = incomingById.get(id);
        if (importedKpi) {
          nextBaselines.set(id, importedKpi);
        }
      }
      for (const kpi of normalizedMerged.config.kpis) {
        if (!nextBaselines.has(kpi.id)) {
          nextBaselines.set(kpi.id, kpi);
        }
      }
      baselineKpisRef.current = nextBaselines;
      setConfig(normalizedMerged.config);
      setHasUnsavedChanges(true);
      setWarnings([
        ...repaired.warnings,
        ...normalizedMerged.warnings,
        ...(merged.enumConflicts > 0
          ? [`${merged.enumConflicts} imported domain option${merged.enumConflicts === 1 ? '' : 's'} had an existing ID with different content; the current option was kept.`]
          : []),
        ...(merged.valueEnumConflicts > 0
          ? [`${merged.valueEnumConflicts} imported global domain${merged.valueEnumConflicts === 1 ? '' : 's'} had an existing ID with different content; the current definition was kept and linked uses were synchronized.`]
          : []),
        ...(merged.noteLabelConflicts > 0
          ? [`${merged.noteLabelConflicts} imported note label${merged.noteLabelConflicts === 1 ? '' : 's'} had an existing ID with a different name; the current name was kept.`]
          : []),
        ...(merged.dataSourceConflicts > 0
          ? [`${merged.dataSourceConflicts} imported data source${merged.dataSourceConflicts === 1 ? '' : 's'} had an existing ID with different content; the current definition was kept.`]
          : []),
        ...(merged.lookupConflicts > 0
          ? [`${merged.lookupConflicts} imported lookup${merged.lookupConflicts === 1 ? '' : 's'} had an existing ID with different content; the current definition was kept.`]
          : []),
        ...(merged.logicConflicts > 0 ? [`${merged.logicConflicts} imported logic definitions had an existing ID; current definitions were kept and formula references synchronized.`] : []),
        ...(merged.variableConflicts > 0
          ? [`${merged.variableConflicts} imported constant${merged.variableConflicts === 1 ? '' : 's'} had an existing ID with different content; the current definition was kept.`]
          : [])
      ]);
    } catch (err) {
      setWarnings([`Could not import "${file.name}". ${err instanceof Error ? err.message : 'The file was not a valid KPI Library HTML or JSON file.'}`]);
    }
  };

  const exportHtml = () => {
    const issue = linkConfigurationIssue(config);
    if (issue) {
      setWarnings([issue]);
      return;
    }
    const output = prepareForExport(config);
    baselineKpisRef.current = new Map(output.kpis.map((kpi) => [kpi.id, kpi]));
    downloadFile(`${configFileStem(output.title)}.html`, buildExportHtml(output), 'text/html;charset=utf-8');
  };

  const exportJson = () => {
    const output = buildSystematicJsonExport(config, visibleKpis);
    downloadFile(
      `${configFileStem(config.title)}-filtered-kpis.json`,
      JSON.stringify(output, null, 2),
      'application/json;charset=utf-8'
    );
  };

  const exportExcel = async (selectedColumns: readonly KpiExcelColumnKey[]) => {
    const rows = buildKpiExcelRows(config, visibleKpis, {
      userGroups: focusedAssignment ? [] : filters.userGroups,
      useCases: focusedAssignment ? [focusedAssignment.useCase] : filters.useCases,
      performanceAreas: filters.enums.performanceArea
    });
    await downloadKpiExcelWorkbook(
      `${configFileStem(config.title)}-filtered-kpis.xlsx`,
      config.title,
      rows,
      selectedColumns
    );
  };

  const saveBusy = saveState === 'saving' || saveState === 'loading';
  const remoteActionTitle = exportedSnapshot
    ? 'This exported HTML is an offline snapshot and cannot write to the hosted JSON.'
    : undefined;

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="topbar-row topbar-primary-row">
          <div className="title-block">
            <FileJson size={22} aria-hidden="true" />
            <label className="title-editor">
              <DebouncedInput aria-label="Library title" value={config.title} onValueChange={(title) => commitConfig({ ...configRef.current, title })} />
            </label>
          </div>
          <div className="topbar-actions topbar-actions-right">
            <span
              className={`persistence-status ${saveState === 'error' ? 'error' : ''} ${hasUnsavedChanges ? 'dirty' : ''}`}
              title={saveNotice}
            >
              <Cloud size={14} aria-hidden="true" />
              {exportedSnapshot
                ? 'Offline snapshot'
                : saveBusy
                  ? saveState === 'loading'
                    ? 'Loading...'
                    : 'Saving...'
                  : saveState === 'error'
                    ? 'Save failed'
                    : hasUnsavedChanges
                      ? 'Unsaved changes'
                      : 'Hosted JSON current'}
            </span>
            <span className="result-count">
              {visibleKpis.length} of {config.kpis.length} KPIs
              {filterCount ? ` | ${filterCount} filters` : ''}
              {performanceAreaSort ? ` | performance area ${focusedAssignment ? performanceAreaSort === 'asc' ? 'definition order' : 'reverse definition order' : performanceAreaSort === 'asc' ? 'A-Z' : 'Z-A'}` : ''}
              {useCaseSort ? ` | user group / use case ${useCaseSort === 'asc' ? 'definition order' : 'reverse definition order'}` : ''}
              {numberSort || performanceAreaSort || useCaseSort ? ` | KPI number ${numberSort === 'desc' ? 'descending' : 'ascending'}${performanceAreaSort || useCaseSort ? ' (secondary)' : ''}` : ''}
            </span>
            <button
              className="secondary-action small"
              type="button"
              onClick={refreshFromHostedJson}
              disabled={exportedSnapshot || saveBusy}
              title={remoteActionTitle ?? 'Discard local changes and reload the hosted JSON'}
            >
              <RefreshCw size={15} aria-hidden="true" />
              Refresh
            </button>
            <SaveActions
              saveDisabled={exportedSnapshot || saveBusy || !hasUnsavedChanges}
              forceSaveDisabled={exportedSnapshot || saveBusy}
              remoteActionTitle={remoteActionTitle}
              onSave={saveToHostedJson}
              onForceSave={forceSaveToHostedJson}
            />
            <button
              className="secondary-action small"
              type="button"
              onClick={exportJson}
              title={`Export the ${visibleKpis.length} currently filtered KPI${visibleKpis.length === 1 ? '' : 's'} as JSON`}
            >
              <FileJson size={15} aria-hidden="true" />
              Export JSON
            </button>
            <ExcelExportActions resultCount={visibleKpis.length} onExport={exportExcel} />
            <HtmlActions onImport={importHtml} onExport={exportHtml} />
          </div>
        </div>
        <div className="topbar-row topbar-secondary-row">
          <div className="topbar-focus-and-library">
          <UseCaseFocusController
            config={config}
            examineAssignment={examineAssignment}
            focusAssignment={focusedAssignment}
            hideUnassigned={hideOutsideFocusedGroup}
            onExamineAssignmentChange={setExamineAssignment}
            onEnterFocus={enterUseCaseFocus}
            onExitFocus={exitUseCaseFocus}
            onHideUnassignedChange={setHideOutsideFocusedGroup}
          />
          <DataSourceHeader
            config={config}
            onConfigChange={setConfigAndRepairExpansion}
            editRequest={sourceLibraryEditRequest}
            onEditLibrarySource={editLibrarySource}
          />
          </div>
          <div className="topbar-actions topbar-actions-right">
            <button className="secondary-action small" type="button" onClick={() => updateFilters(emptyFilters())} disabled={!filterCount}>
              <X size={14} aria-hidden="true" />
              Clear filters
            </button>
            <button className="secondary-action small" type="button" onClick={collapseAllRows} disabled={expandedIds.length === 0}>
              <ChevronsUp size={15} aria-hidden="true" />
              Collapse all
            </button>
          </div>
        </div>
      </header>

      {saveState === 'error' ? (
        <div className="save-error-bar" role="alert">
          <strong>Hosted JSON was not updated.</strong> {saveNotice} Your local edits remain unsaved.
        </div>
      ) : null}

      <WarningBar warnings={warnings} onDismiss={() => setWarnings([])} />

      <section className="workspace table-workspace">
        <KpiTable
          config={config}
          kpis={visibleKpis}
          filters={filters}
          expandedIds={expandedIds}
          onFiltersChange={updateFilters}
          onConfigChange={setConfigAndRepairExpansion}
          onToggleExpanded={toggleExpanded}
          onKpiChange={updateKpiFromRow}
          onDelete={deleteKpi}
          onDuplicate={duplicateKpi}
          onReorder={reorderKpi}
          onAddKpi={addKpi}
          onEditLibrarySource={editLibrarySource}
          onViewKpi={viewPrerequisiteKpi}
          focusedAssignment={focusedAssignment}
          performanceAreaSort={performanceAreaSort}
          numberSort={numberSort}
          onNumberSortChange={(next) => { setNumberSort(next); setPerformanceAreaSort(undefined); setUseCaseSort(undefined); }}
          onPerformanceAreaSortChange={(next) => { setPerformanceAreaSort(next); setUseCaseSort(undefined); }}
          useCaseSort={useCaseSort}
          onUseCaseSortChange={(next) => { setUseCaseSort(next); setPerformanceAreaSort(undefined); }}
        />
      </section>
      {viewedPrerequisiteKpis.length ? (
        <PrerequisiteKpiDialog
          config={config}
          kpis={viewedPrerequisiteKpis}
          filters={filters}
          useCaseAssignment={focusedAssignment}
          onClose={closePrerequisiteKpi}
          onChange={updateKpiFromRow}
          onConfigChange={setConfigAndRepairExpansion}
          onDelete={deleteKpi}
          onDuplicate={duplicateKpi}
          onInsertBefore={addKpi}
          onEditLibrarySource={editLibrarySource}
          onViewKpi={viewPrerequisiteKpi}
          highlightedKpi={highlightedPrerequisiteKpi}
        />
      ) : null}
    </main>
  );
}

type HostedAppState =
  | { kind: 'loading' }
  | { kind: 'locked'; error?: string }
  | { kind: 'ready'; secret: string; result: RemoteConfigResult };

function HostedUnlock({
  loading,
  error,
  onUnlock
}: {
  loading: boolean;
  error?: string;
  onUnlock: (secret: string) => Promise<void>;
}) {
  const [secret, setSecret] = useState('');

  return (
    <main className="connection-screen">
      <form
        className="connection-panel"
        onSubmit={(event) => {
          event.preventDefault();
          if (secret) {
            void onUnlock(secret);
          }
        }}
      >
        <Cloud size={28} aria-hidden="true" />
        <div>
          <h1>KPI Library Manager</h1>
          <p>Enter the shared library secret to load the hosted JSON.</p>
        </div>
        <label>
          <span>Library secret</span>
          <input
            type="password"
            value={secret}
            onChange={(event) => setSecret(event.target.value)}
            autoComplete="current-password"
            autoFocus
            disabled={loading}
          />
        </label>
        {error ? <p className="connection-error" role="alert">{error}</p> : null}
        <button className="primary-action" type="submit" disabled={!secret || loading}>
          {loading ? 'Loading...' : 'Open library'}
        </button>
        <p className="connection-note">The secret is retained only for this browser session.</p>
      </form>
    </main>
  );
}

export function App() {
  const [embeddedLoadState] = useState<LoadState>(() => readEmbeddedConfig());
  const [exportedSnapshot] = useState(() => document.documentElement.getAttribute(EXPORTED_SNAPSHOT_ATTRIBUTE) === 'true');
  const [hostedState, setHostedState] = useState<HostedAppState>({ kind: 'loading' });
  const [unlockLoading, setUnlockLoading] = useState(false);

  useEffect(() => {
    if (exportedSnapshot) {
      return;
    }

    const storedSecret = window.sessionStorage.getItem(LIBRARY_SECRET_SESSION_KEY);
    if (!storedSecret) {
      setHostedState({ kind: 'locked' });
      return;
    }

    let active = true;
    loadRemoteConfig(storedSecret)
      .then((result) => {
        if (active) {
          setHostedState({ kind: 'ready', secret: storedSecret, result });
        }
      })
      .catch((error) => {
        if (!active) {
          return;
        }
        if (error instanceof RemoteConfigError && error.status === 401) {
          window.sessionStorage.removeItem(LIBRARY_SECRET_SESSION_KEY);
        }
        setHostedState({ kind: 'locked', error: error instanceof Error ? error.message : 'The hosted JSON could not be loaded.' });
      });

    return () => {
      active = false;
    };
  }, [exportedSnapshot]);

  const unlock = async (secret: string) => {
    setUnlockLoading(true);
    try {
      const result = await loadRemoteConfig(secret);
      window.sessionStorage.setItem(LIBRARY_SECRET_SESSION_KEY, secret);
      setHostedState({ kind: 'ready', secret, result });
    } catch (error) {
      window.sessionStorage.removeItem(LIBRARY_SECRET_SESSION_KEY);
      setHostedState({ kind: 'locked', error: error instanceof Error ? error.message : 'The hosted JSON could not be loaded.' });
    } finally {
      setUnlockLoading(false);
    }
  };

  if (exportedSnapshot) {
    return (
      <EditorApp
        initialConfig={embeddedLoadState.config}
        initialWarnings={embeddedLoadState.warnings}
        initialEtag={null}
        initialRemoteExists
        exportedSnapshot
      />
    );
  }

  if (hostedState.kind === 'loading') {
    return (
      <main className="connection-screen">
        <div className="connection-panel loading-panel">
          <Cloud size={28} aria-hidden="true" />
          <h1>KPI Library Manager</h1>
          <p>Connecting to the hosted JSON...</p>
        </div>
      </main>
    );
  }

  if (hostedState.kind === 'locked') {
    return <HostedUnlock loading={unlockLoading} error={hostedState.error} onUnlock={unlock} />;
  }

  return (
    <EditorApp
      initialConfig={hostedState.result.config}
      initialWarnings={hostedState.result.warnings ?? []}
      initialEtag={hostedState.result.etag}
      initialRemoteExists={hostedState.result.exists !== false}
      hostedSecret={hostedState.secret}
      exportedSnapshot={false}
      onAuthorizationLost={() => {
        window.sessionStorage.removeItem(LIBRARY_SECRET_SESSION_KEY);
        setHostedState({ kind: 'locked', error: 'Library access expired. Enter the shared secret again.' });
      }}
    />
  );
}
