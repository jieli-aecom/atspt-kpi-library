import { relationPrincipalId, visibleRelationFields } from './tableRelations.js';
import { fieldFlagsText, fieldFlagTone } from './fieldFlags';
import { sourceTableUnit, spatialScaleKeys } from './types.js';
import { effectiveKpiSources } from './kpiSourceDependencies.js';
import { areaTransferCall, displayTransferCall, sourceSpatialLabel, sourceTransferCall, type TransferCall } from './linkTransfers.js';
import { sourceTransferSymbols } from './sourceTransferSymbols.js';
import { transferInputSourceName } from './transferInput.js';
import JSZip from 'jszip';
import { fieldSourceRows } from './fieldSourceSummary';
import { traceKpiSupport } from './kpiSupport';
import { sortKpisByNumber } from './kpiNumbers.js';
import { fieldStatus, sourceStatus, sourceStatusColors, type SourceStatus } from './sourceStatus';
import type { AreaTransfer, DataSource, DataSourceField, KpiMetric, KpiPoolConfig } from './types';

const EXCEL_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export type ExcelExportFilters = {
  userGroups: readonly string[];
  useCases: readonly string[];
  performanceAreas: readonly string[];
};

export type KpiExcelRow = {
  displayNumber?: number | null;
  source?: string;
  sourceItems?: { label: string; status?: SourceStatus }[];
  sourceStatus?: SourceStatus;
  sourceConflations?: string;
  displayConflation?: string;
  status?: string;
  unit?: string;
  userGroup: string;
  useCase: string;
  name: string;
  description: string;
  note: string;
  noteMarkdown?: string;
  noteLabels?: string;
  performanceAreas: string;
};

type KpiExcelColumnDefinition = {
  key: Exclude<keyof KpiExcelRow, 'noteMarkdown' | 'sourceItems'>;
  label: string;
  width: number;
  richTextKey?: 'noteMarkdown';
  optIn?: true;
};

export const KPI_EXCEL_COLUMNS = [
  { key: 'displayNumber', label: 'KPI Number', width: 14 },
  { key: 'userGroup', label: 'User Group', width: 24 },
  { key: 'useCase', label: 'Use Case', width: 32 },
  { key: 'name', label: 'Name', width: 34 },
  { key: 'description', label: 'Description', width: 58 },
  { key: 'note', label: 'Notes', width: 58, richTextKey: 'noteMarkdown' },
  { key: 'noteLabels', label: 'Labels', width: 34 },
  { key: 'performanceAreas', label: 'Performance Areas', width: 44 },
  { key: 'status', label: 'Status', width: 16 },
  { key: 'unit', label: 'Unit', width: 20 },
  { key: 'source', label: 'Source', width: 58 },
  { key: 'sourceStatus', label: 'Source Status', width: 20 },
  { key: 'sourceConflations', label: 'Source Conflations', width: 78, optIn: true },
  { key: 'displayConflation', label: 'Display Conflation', width: 78, optIn: true }
] as const satisfies readonly KpiExcelColumnDefinition[];

export type KpiExcelColumnKey = (typeof KPI_EXCEL_COLUMNS)[number]['key'];
export const DEFAULT_KPI_EXCEL_COLUMNS = KPI_EXCEL_COLUMNS.filter(column => !('optIn' in column)).map(column => column.key);

export type ExcelRichTextRun = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  color?: string;
};

const unique = (values: readonly string[]) => [...new Set(values)];

const decodeMarkdownEntities = (value: string) => value
  .replace(/&nbsp;/gi, ' ')
  .replace(/&amp;/gi, '&')
  .replace(/&lt;/gi, '<')
  .replace(/&gt;/gi, '>')
  .replace(/&quot;/gi, '"')
  .replace(/&#39;|&apos;/gi, "'");

/**
 * Some imported notes contain Markdown emphasis delimiters with every marker
 * escaped (for example, `\*\*important\*\*`). Treat a complete escaped pair as
 * formatting while continuing to preserve isolated escaped punctuation.
 */
const restoreEscapedMarkdownEmphasis = (value: string) => value
  .replace(/\\\*\\\*\\\*([^\n]+?)\\\*\\\*\\\*/g, '***$1***')
  .replace(/\\_\\_\\_([^\n]+?)\\_\\_\\_/g, '___$1___')
  .replace(/\\\*\\\*([^\n]+?)\\\*\\\*/g, '**$1**')
  .replace(/\\_\\_([^\n]+?)\\_\\_/g, '__$1__')
  .replace(/\\~\\~([^\n]+?)\\~\\~/g, '~~$1~~')
  .replace(/\\\*([^\n]+?)\\\*/g, '*$1*')
  .replace(/\\_([^\n]+?)\\_/g, '_$1_');

const appendRichTextRun = (
  runs: ExcelRichTextRun[],
  text: string,
  style: Omit<ExcelRichTextRun, 'text'> = {}
) => {
  const decodedText = decodeMarkdownEntities(text);
  if (!decodedText) return;
  const previous = runs[runs.length - 1];
  if (
    previous &&
    Boolean(previous.bold) === Boolean(style.bold) &&
    Boolean(previous.italic) === Boolean(style.italic) &&
    Boolean(previous.strike) === Boolean(style.strike) &&
    previous.color === style.color
  ) {
    previous.text += decodedText;
    return;
  }
  runs.push({ text: decodedText, ...style });
};

const parseMarkdownInlineSegment = (
  value: string,
  startIndex: number,
  inheritedStyle: Omit<ExcelRichTextRun, 'text'>,
  closingDelimiter?: string
): { runs: ExcelRichTextRun[]; index: number; closed: boolean } => {
  const runs: ExcelRichTextRun[] = [];
  let index = startIndex;

  const appendRuns = (nestedRuns: ExcelRichTextRun[]) => {
    nestedRuns.forEach((run) => appendRichTextRun(runs, run.text, run));
  };

  while (index < value.length) {
    if (closingDelimiter && value.startsWith(closingDelimiter, index)) {
      const delimiterRun = value.slice(index).match(new RegExp(`^\\${closingDelimiter[0]}+`))?.[0] ?? '';
      if (closingDelimiter.length > 1 || delimiterRun.length % 2 === 1) {
        return { runs, index: index + closingDelimiter.length, closed: true };
      }
    }

    if (value[index] === '\\' && index + 1 < value.length && /[\\`*{}\[\]()#+\-.!_>|~]/.test(value[index + 1])) {
      appendRichTextRun(runs, value[index + 1], inheritedStyle);
      index += 2;
      continue;
    }

    const remainder = value.slice(index);
    const image = remainder.match(/^!\[([^\]]*)\]\(([^)]+)\)/);
    if (image) {
      const label = image[1].trim();
      const target = image[2].trim();
      if (label) {
        appendRuns(parseMarkdownInlineSegment(label, 0, inheritedStyle).runs);
        appendRichTextRun(runs, ` (${target})`, inheritedStyle);
      } else {
        appendRichTextRun(runs, target, inheritedStyle);
      }
      index += image[0].length;
      continue;
    }

    const link = remainder.match(/^\[([^\]]+)\]\(([^)]+)\)/);
    if (link) {
      const label = link[1].trim();
      const target = link[2].trim();
      appendRuns(parseMarkdownInlineSegment(label, 0, inheritedStyle).runs);
      if (label !== target) appendRichTextRun(runs, ` (${target})`, inheritedStyle);
      index += link[0].length;
      continue;
    }

    const automaticLink = remainder.match(/^<((?:https?:\/\/|mailto:)[^>]+)>/);
    if (automaticLink) {
      appendRichTextRun(runs, automaticLink[1], inheritedStyle);
      index += automaticLink[0].length;
      continue;
    }

    const htmlTag = remainder.match(/^<[^>]+>/);
    if (htmlTag) {
      index += htmlTag[0].length;
      continue;
    }

    if (value[index] === '`') {
      const openingFence = value.slice(index).match(/^`+/)?.[0] ?? '`';
      const closingIndex = value.indexOf(openingFence, index + openingFence.length);
      if (closingIndex >= 0) {
        appendRichTextRun(
          runs,
          value.slice(index + openingFence.length, closingIndex).replace(/^ | $/g, ''),
          inheritedStyle
        );
        index = closingIndex + openingFence.length;
        continue;
      }
    }

    const emphasis = ([
      ['***', { bold: true, italic: true }],
      ['___', { bold: true, italic: true }],
      ['**', { bold: true }],
      ['__', { bold: true }],
      ['~~', { strike: true }],
      ['*', { italic: true }],
      ['_', { italic: true }]
    ] as const).find(([delimiter]) => value.startsWith(delimiter, index));
    if (emphasis) {
      const [delimiter, style] = emphasis;
      const nested = parseMarkdownInlineSegment(
        value,
        index + delimiter.length,
        { ...inheritedStyle, ...style },
        delimiter
      );
      if (nested.closed) {
        appendRuns(nested.runs);
        index = nested.index;
        continue;
      }
    }

    const nextSpecialOffset = value.slice(index + 1).search(/[\\!\[<`*_~]/);
    const end = nextSpecialOffset < 0 ? value.length : index + 1 + nextSpecialOffset;
    appendRichTextRun(runs, value.slice(index, end), inheritedStyle);
    index = end;
  }

  return { runs, index, closed: false };
};

const parseMarkdownInlineRuns = (
  value: string,
  inheritedStyle: Omit<ExcelRichTextRun, 'text'> = {}
): ExcelRichTextRun[] => parseMarkdownInlineSegment(value, 0, inheritedStyle).runs;

const joinRichTextLines = (lines: ExcelRichTextRun[][]) => {
  const runs: ExcelRichTextRun[] = [];
  lines.forEach((line, index) => {
    if (index > 0) appendRichTextRun(runs, '\n');
    line.forEach((run) => appendRichTextRun(runs, run.text, run));
  });
  if (runs.length > 0) runs[0].text = runs[0].text.trimStart();
  if (runs.length > 0) runs[runs.length - 1].text = runs[runs.length - 1].text.trimEnd();
  return runs.filter((run) => run.text.length > 0);
};

/** Converts common Markdown constructs to readable Excel rich text. */
export const markdownToExcelRichText = (markdown: string): ExcelRichTextRun[] => {
  const lines = restoreEscapedMarkdownEmphasis(markdown.replace(/\r\n?/g, '\n')).split('\n');
  let inFence = false;
  const output: ExcelRichTextRun[][] = [];
  lines.forEach((sourceLine) => {
    const line = sourceLine.trimEnd();
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      return;
    }
    if (inFence) {
      output.push([{ text: line }]);
      return;
    }
    if (/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line)) return;

    const tableLine = line.trim();
    if (tableLine.includes('|') && /^\|.*\|$/.test(tableLine)) {
      const tableRuns: ExcelRichTextRun[] = [];
      tableLine.slice(1, -1).split('|').forEach((cell, index) => {
        if (index > 0) appendRichTextRun(tableRuns, '\t');
        parseMarkdownInlineRuns(cell.trim()).forEach((run) => appendRichTextRun(tableRuns, run.text, run));
      });
      output.push(tableRuns);
      return;
    }

    const heading = line.match(/^\s{0,3}#{1,6}\s+(.*)$/);
    output.push(parseMarkdownInlineRuns((heading?.[1] ?? line)
      .replace(/^\s*>\s?/, '› ')
      .replace(/^\s*[-+*]\s+\[[ xX]\]\s+/, (marker) => /[xX]/.test(marker) ? '☑ ' : '☐ ')
      .replace(/^\s*[-+*]\s+/, '• ')
      .replace(/^\s*(\d+)[.)]\s+/, '$1. ')
      .replace(/^\s*(?:-{3,}|_{3,}|\*{3,})\s*$/, '────────────────'), heading ? { bold: true } : {}));
  });

  // Excel already renders each newline as a visible line break. Markdown's
  // blank separator lines would therefore create unwanted empty Excel lines.
  const compactOutput = output.filter((line) => line.some((run) => run.text.trim().length > 0));
  return joinRichTextLines(compactOutput);
};

/** Converts common Markdown constructs to readable plain text for an Excel cell. */
export const markdownToExcelText = (markdown: string) =>
  markdownToExcelRichText(markdown).map((run) => run.text).join('');

type ExcelTransferContext = { config: KpiPoolConfig; kpi: KpiMetric; tables: ReadonlyMap<string, DataSource> };

function fieldName(tables: ReadonlyMap<string, DataSource>, ref: { dataSourceId: string; fieldId: string }) {
  const table = tables.get(ref.dataSourceId);
  const field = table?.fields.find(entry => entry.id === ref.fieldId);
  return `${table?.name || ref.dataSourceId}.${field?.name || ref.fieldId}`;
}

function formatExcelTransferValue(value: NonNullable<TransferCall['source']>, { config, tables, kpi }: ExcelTransferContext) {
  if (value.type === 'kpiResult') return `Calculated KPI (${kpi.name || kpi.id})`;
  if (value.type === 'dataField') return fieldName(tables, value);
  if (value.type === 'equation') return `Equation (${value.latex})`;
  const source = kpi.sources.find(entry => entry.id === value.sourceId);
  const label = source?.type === 'dataField' ? fieldName(tables, source) : source && transferInputSourceName(config, source);
  return `Source (${value.latex} · ${label || value.sourceId}${value.variant ? ` · ${value.variant}` : ''})`;
}

function formatExcelTransfer(call: TransferCall, context: ExcelTransferContext, areaName?: string): string {
  const { target_layer, source_layer, transfer_type, weight, target_weights, filter, by } = call;
  const { tables } = context;
  const layer = transfer_type === 'P2L' ? tables.get(source_layer)?.name || source_layer : source_layer;
  const args = [`target_layer=${areaName ?? target_layer}`, `source_layer=${layer}`];
  if (call.target_zone_type) args.push(`target_zone_type=${call.target_zone_type}`);
  if (call.point_columns) {
    const bindings = Object.entries(call.point_columns).map(([key, field]) => `${key}=${fieldName(tables, field)}`);
    args.push(`point_columns=[${bindings.join(', ')}]`);
  }
  if (call.source) args.push(`source=${formatExcelTransferValue(call.source, context)}`);
  if (weight) args.push(`weight=${weight.type === 'equation' ? `Equation (${weight.leftExpression})` : fieldName(tables, weight)}`);
  if (target_weights) args.push(`target_weights=${fieldName(tables, target_weights)}`);
  if (call.target_sharing !== undefined) args.push(`target_sharing=${call.target_sharing}`);
  if (filter) {
    const bindings = filter.fields.map(({ field, alias }) => `${alias} = ${fieldName(tables, field)}`);
    args.push(`filter=${filter.expression} [${bindings.join(', ')}]`);
  }
  if (by) args.push(`by=${fieldName(tables, by)}`);
  if (call.value_length_prop !== undefined) args.push(`value_length_prop=${call.value_length_prop}`);
  if (call.weight_length_prop !== undefined) args.push(`weight_length_prop=${call.weight_length_prop}`);
  return `${transfer_type}_${call.operator.toUpperCase()}(${args.join(', ')})`;
}

function formatExcelResultTransfer(call: TransferCall, transfer: AreaTransfer, context: ExcelTransferContext, areaName?: string) {
  const operatorCall = formatExcelTransfer(call, context, areaName);
  const result = transfer.resultLatex?.trim();
  const finalExpression = transfer.postExpression?.trim();
  const binding = result ? `${result} = ${operatorCall}` : operatorCall;
  return finalExpression ? `${binding}\nFinal expression: ${finalExpression}` : binding;
}

export const buildKpiExcelRows = (
  config: KpiPoolConfig,
  kpis: readonly KpiMetric[],
  filters: ExcelExportFilters
): KpiExcelRow[] => {
  const userGroupLabelById = new Map(config.enums.userGroup.map((option) => [option.id, option.label]));
  const useCaseLabelById = new Map(config.enums.useCase.map((option) => [option.id, option.label]));
  const performanceAreaById = new Map(config.enums.performanceArea.map((option) => [option.id, option]));
  const noteLabelById = new Map(config.noteLabels.map((label) => [label.id, label.name]));
  const selectedPerformanceAreaIds = new Set(filters.performanceAreas);
  const tablesById = new Map(config.dataSources.map(table => [table.id, table]));

  return sortKpisByNumber([...kpis], 'asc').flatMap((kpi) => {
    const assignments = unique(
      kpi.userGroupUseCases.flatMap((entry) => entry.useCases.map((useCase) => `${entry.userGroup}\u0000${useCase}`))
    ).map((key) => {
      const [userGroup, useCase] = key.split('\u0000');
      return { userGroup, useCase };
    });
    const rowsForKpi = assignments.length > 0 ? assignments : [{ userGroup: '', useCase: '' }];

    const matchingAssignments = rowsForKpi.flatMap(({ userGroup, useCase }) => {
      if ((filters.userGroups.length || filters.useCases.length) &&
          !filters.userGroups.includes(userGroup) && !filters.useCases.includes(useCase)) return [];

      const scopedPerformanceAreaIds = useCase
        ? kpi.performanceAreasByUseCase.find((entry) => entry.useCase === useCase)?.performanceAreas ?? kpi.performanceArea
        : kpi.performanceAreasByUseCase.length > 0
          ? kpi.performanceAreasByUseCase.flatMap((entry) => entry.performanceAreas)
          : kpi.performanceArea;
      const performanceAreaLabels = unique(
        scopedPerformanceAreaIds.map((id) => performanceAreaById.get(id)?.label ?? id)
      );

      if (
        selectedPerformanceAreaIds.size > 0 &&
        !scopedPerformanceAreaIds.some((id) => selectedPerformanceAreaIds.has(id))
      ) {
        return [];
      }

      return [{ userGroup, useCase, performanceAreaLabels }];
    });

    if (matchingAssignments.length === 0) return [];

    const sourceItems = effectiveKpiSources(kpi).map((source) => {
      let label: string;
      let status: SourceStatus | undefined;
      switch (source.type) {
        case 'dataField': {
          const table = tablesById.get(source.dataSourceId);
          const group = config.dataSourceGroups.find((group) => group.itemIds.includes(source.dataSourceId));
          const field = table?.fields.find((field) => field.id === source.fieldId);
          label = [group?.name, table?.name ?? 'Missing table', field?.name ?? 'Missing field'].filter(Boolean).join(' · ');
          if (table && (table.linkNetwork || source.transfer)) label += ` by ${sourceSpatialLabel(config, table, source.transfer, source.fieldId)}`;
          if (source.isTransferWeight) label += ' (transfer weight)';
          if (source.isTransferBy) label += ' (group by)';
          if (source.isTransferFilter) label += ' (transfer filter)';
          if (source.isTransferPointHint) label += ' (point matching)';
          status = fieldStatus(field);
          break;
        }
        case 'kpi': {
          const prerequisite = config.kpis.find((kpi) => kpi.id === source.kpiId);
          const number = prerequisite?.displayNumber;
          label = `KPI${number == null ? '' : ` ${number}`}: ${prerequisite?.name ?? 'Missing KPI'}`;
          status = sourceStatus(config, [source]);
          break;
        }
        case 'lookup': label = `Lookup: ${config.lookups.find((lookup) => lookup.id === source.lookupId)?.outputName ?? 'Missing lookup'}`; break;
        case 'variable': label = `Constant: ${config.variables.find((variable) => variable.id === source.variableId)?.name ?? 'Missing constant'}`; break;
        case 'custom': label = source.name; break;
      }
      // Match the Source cell in the app: only fields and prerequisite KPIs have readiness.
      return { label, status };
    });

    const transferContext = { config, kpi, tables: tablesById };
    const sourceConflations = kpi.sources.flatMap(source => {
      if (source.type !== 'dataField' || !source.transfer) return [];
      const call = sourceTransferCall(config, source);
      if (!call) return [];
      const scenario = source.scenarioSlot === undefined ? '' : `[${kpi.scenarioNames[source.scenarioSlot]}] `;
      const symbols = sourceTransferSymbols(config, source);
      const link = config.spatialScaleDefinitions.link.name;
      const names = symbols
        ? ` · ${symbols.original.latex} (${symbols.original.network} ${link}) → ${symbols.conflated.latex} (${symbols.conflated.network} ${link})`
        : '';
      return [scenario + formatExcelTransfer(call, transferContext) + names];
    });
    const displayCall = displayTransferCall(config, kpi);
    const displayConflations = displayCall && kpi.displayTransfer
      ? [formatExcelResultTransfer(displayCall, kpi.displayTransfer, transferContext)] : [];
    for (const key of spatialScaleKeys) {
      const transfer = kpi.spatialScales?.[key]?.areaTransfer;
      if (!transfer) continue;
      const call = areaTransferCall(config, kpi, key);
      if (call) displayConflations.push(formatExcelResultTransfer(call, transfer, transferContext, config.spatialScaleDefinitions[key].name));
    }

    return [{
      displayNumber: kpi.displayNumber,
      userGroup: unique(
        matchingAssignments
          .map(({ userGroup }) => userGroupLabelById.get(userGroup) ?? userGroup)
          .filter(Boolean)
      ).join(', '),
      useCase: unique(
        matchingAssignments
          .map(({ useCase }) => useCaseLabelById.get(useCase) ?? useCase)
          .filter(Boolean)
      ).join(', '),
      status: kpi.status,
      source: sourceItems.map(({ label }) => label).join('\n'),
      sourceItems,
      sourceStatus: sourceStatus(config, kpi),
      sourceConflations: sourceConflations.join('\n'),
      displayConflation: displayConflations.join('\n'),
      unit: kpi.unit,
      name: kpi.name,
      description: kpi.description.overview,
      note: markdownToExcelText(kpi.note),
      noteMarkdown: kpi.note,
      noteLabels: unique(kpi.noteLabels.map((id) => noteLabelById.get(id) ?? id)).join(', '),
      performanceAreas: unique(
        matchingAssignments.flatMap(({ performanceAreaLabels }) => performanceAreaLabels)
      ).join('; ')
    }];
  });
};

export async function createKpiExcelWorkbook(
  title: string,
  rows: readonly KpiExcelRow[],
  selectedColumnKeys: readonly KpiExcelColumnKey[] = DEFAULT_KPI_EXCEL_COLUMNS
): Promise<Uint8Array> {
  const zip = new JSZip();
  const now = new Date().toISOString();
  const sheetTitle = title.trim() || 'KPI Library';

  zip.file('[Content_Types].xml', contentTypesXml);
  zip.folder('_rels')?.file('.rels', rootRelationshipsXml);
  zip.folder('docProps')?.file('app.xml', appPropertiesXml);
  zip.folder('docProps')?.file('core.xml', corePropertiesXml(sheetTitle, now));
  zip.folder('xl')?.file('workbook.xml', workbookXml);
  zip.folder('xl')?.folder('_rels')?.file('workbook.xml.rels', workbookRelationshipsXml);
  zip.folder('xl')?.file('styles.xml', stylesXml);
  zip.folder('xl')?.folder('worksheets')?.file('sheet1.xml', worksheetXml(sheetTitle, rows, selectedColumnKeys));

  return zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
    mimeType: EXCEL_MIME_TYPE
  });
}

export async function downloadKpiExcelWorkbook(
  fileName: string,
  title: string,
  rows: readonly KpiExcelRow[],
  selectedColumnKeys?: readonly KpiExcelColumnKey[]
) {
  const bytes = await createKpiExcelWorkbook(title, rows, selectedColumnKeys);
  const blob = new Blob([Uint8Array.from(bytes).buffer], { type: EXCEL_MIME_TYPE });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName.toLowerCase().endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export async function createTableSchemaExcelWorkbook(config: KpiPoolConfig): Promise<Uint8Array> {
  if (config.dataSources.length === 0) throw new Error('Add at least one source table before exporting.');
  const zip = new JSZip();
  const now = new Date().toISOString();
  const workbookTitle = `${config.title.trim() || 'KPI Library'} table schema`;
  const sheetNames = worksheetNames(config.dataSources);

  zip.file('[Content_Types].xml', tableSchemaContentTypesXml(sheetNames.length));
  zip.folder('_rels')?.file('.rels', rootRelationshipsXml);
  zip.folder('docProps')?.file('app.xml', tableSchemaAppPropertiesXml(sheetNames));
  zip.folder('docProps')?.file('core.xml', corePropertiesXml(workbookTitle, now));
  zip.folder('xl')?.file('workbook.xml', tableSchemaWorkbookXml(sheetNames));
  zip.folder('xl')?.folder('_rels')?.file('workbook.xml.rels', tableSchemaWorkbookRelationshipsXml(sheetNames.length));
  zip.folder('xl')?.file('styles.xml', tableSchemaStylesXml);
  const worksheets = zip.folder('xl')?.folder('worksheets');
  config.dataSources.forEach((source, index) => {
    worksheets?.file(`sheet${index + 1}.xml`, tableSchemaWorksheetXml(config, source));
  });

  return zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
    mimeType: EXCEL_MIME_TYPE
  });
}

export async function downloadTableSchemaExcelWorkbook(fileName: string, config: KpiPoolConfig) {
  const bytes = await createTableSchemaExcelWorkbook(config);
  const blob = new Blob([Uint8Array.from(bytes).buffer], { type: EXCEL_MIME_TYPE });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName.toLowerCase().endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function worksheetXml(
  title: string,
  rows: readonly KpiExcelRow[],
  selectedColumnKeys: readonly KpiExcelColumnKey[]
) {
  const selectedColumnKeySet = new Set(selectedColumnKeys);
  if (selectedColumnKeySet.has('source')) selectedColumnKeySet.add('sourceStatus');
  const selectedColumns = KPI_EXCEL_COLUMNS.filter(({ key }) => selectedColumnKeySet.has(key));
  if (selectedColumns.length === 0) {
    throw new Error('Select at least one column to export.');
  }
  const headerRow = 3;
  const firstDataRow = headerRow + 1;
  const lastRow = Math.max(headerRow, headerRow + rows.length);
  const lastColumnName = columnName(selectedColumns.length);
  const columns = selectedColumns
    .map(({ width }, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`)
    .join('');
  const headerCells = selectedColumns
    .map(({ label }, index) => stringCell(`${columnName(index + 1)}${headerRow}`, label, 3))
    .join('');
  const dataRows = rows.map((row, index) => {
    const rowNumber = firstDataRow + index;
    let lines = 0;
    for (const { key, width } of selectedColumns) {
      if (key !== 'source' && key !== 'sourceConflations' && key !== 'displayConflation') continue;
      const content = key === 'source' && row.sourceItems
        ? row.sourceItems.map(({ label, status }) => `${status ? '● ' : ''}${label}`).join('\n')
        : row[key] ?? '';
      const cellLines = content.split('\n').reduce((count, line) => count + Math.max(1, Math.ceil(line.length / (width - 4))), 0);
      lines = Math.max(lines, cellLines);
    }
    const rowHeight = Math.min(409, Math.max(45, lines * 15 + 6));
    return `<row r="${rowNumber}" ht="${rowHeight}" customHeight="1">${selectedColumns.map((column, columnIndex) => {
      const reference = `${columnName(columnIndex + 1)}${rowNumber}`;
      if (column.key === 'displayNumber') {
        return row.displayNumber == null
          ? stringCell(reference, '', 4)
          : `<c r="${reference}" s="4" t="n"><v>${row.displayNumber}</v></c>`;
      }
      if (column.key === 'sourceStatus') return sourceStatusCell(reference, row.sourceStatus ?? 'Unavailable');
      if (column.key === 'source' && row.sourceItems) {
        const runs: ExcelRichTextRun[] = [];
        row.sourceItems.forEach(({ label, status }, index) => {
          if (index > 0) runs.push({ text: '\n' });
          if (status) runs.push({ text: '●', color: `FF${sourceStatusColors[status].slice(1).toUpperCase()}` }, { text: ' ' });
          runs.push({ text: label });
        });
        return richTextCell(reference, runs, 4);
      }
      const richText = 'richTextKey' in column ? row[column.richTextKey] : undefined;
      return richText !== undefined
        ? richMarkdownCell(reference, richText, 4)
        : stringCell(reference, row[column.key] ?? '', 4);
    }).join('')}</row>`;
  }).join('');

  return xmlDocument(`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <dimension ref="A1:${lastColumnName}${lastRow}"/>
  <sheetViews><sheetView workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
  <sheetFormatPr defaultRowHeight="15"/>
  <cols>${columns}</cols>
  <sheetData>
    <row r="1" ht="26" customHeight="1">${stringCell('A1', title, 1)}</row>
    <row r="2" ht="20" customHeight="1">${stringCell('A2', `${rows.length} filtered KPI${rows.length === 1 ? '' : 's'}`, 2)}</row>
    <row r="${headerRow}" ht="24" customHeight="1">${headerCells}</row>
    ${dataRows}
  </sheetData>
  <autoFilter ref="A${headerRow}:${lastColumnName}${lastRow}"/>
  <mergeCells count="2"><mergeCell ref="A1:${lastColumnName}1"/><mergeCell ref="A2:${lastColumnName}2"/></mergeCells>
  <pageMargins left="0.25" right="0.25" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>
  <pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`);
}

function stringCell(reference: string, value: string, style: number) {
  return `<c r="${reference}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value.slice(0, 32767))}</t></is></c>`;
}

function sourceStatusCell(reference: string, status: SourceStatus) {
  const color = `FF${sourceStatusColors[status].slice(1).toUpperCase()}`;
  return `<c r="${reference}" s="4" t="inlineStr"><is><r><rPr><color rgb="${color}"/></rPr><t>●</t></r><r><t xml:space="preserve"> ${status}</t></r></is></c>`;
}

function richMarkdownCell(reference: string, markdown: string, style: number) {
  return richTextCell(reference, markdownToExcelRichText(markdown), style);
}

function richTextCell(reference: string, runs: readonly ExcelRichTextRun[], style: number) {
  let remainingCharacters = 32767;
  const runXml = runs.flatMap((run) => {
    if (remainingCharacters <= 0) return [];
    const text = run.text.slice(0, remainingCharacters);
    remainingCharacters -= text.length;
    if (!text) return [];
    const properties = [run.bold ? '<b/>' : '', run.italic ? '<i/>' : '', run.strike ? '<strike/>' : '', run.color ? `<color rgb="${escapeXml(run.color)}"/>` : ''].join('');
    return `<r>${properties ? `<rPr>${properties}</rPr>` : ''}<t xml:space="preserve">${escapeXml(text)}</t></r>`;
  }).join('');
  return runXml
    ? `<c r="${reference}" s="${style}" t="inlineStr"><is>${runXml}</is></c>`
    : stringCell(reference, '', style);
}

const tableSchemaColumns = [
  'Key', 'Field name', 'Type', 'Unit', 'Item unit', 'Description', 'By',
  'Flags', 'Sources', 'Supported KPIs'
] as const;

const tableSchemaTabColors = {
  'Preprocessed Constants': 'FF70AD47',
  'Scenario Upstream': 'FFED7D31',
  'KPI Preparation': 'FFFFC000'
} as const;

const tableSchemaFieldType = (field: DataSourceField) => {
  const labels = { id: 'ID', number: 'Number', boolean: 'Boolean', text: 'Text', enum: 'Domain', collection: 'Collection' } as const;
  if (field.dataType !== 'collection') return labels[field.dataType];
  const itemLabels = { id: 'IDs', number: 'Numbers', boolean: 'Booleans', text: 'Text values', enum: 'Domains' } as const;
  return `${labels.collection} (${field.collectionItemType ? itemLabels[field.collectionItemType] : 'Values'})`;
};

const tableSchemaFieldDimensions = (config: KpiPoolConfig, source: DataSource, fieldId: string) => source.fieldGroups
  .filter((group) => group.fieldIds.includes(fieldId))
  .flatMap((group) => group.dimensions)
  .map((dimension) => {
    const name = dimension.name.trim() || 'Category';
    const globalOptions = dimension.enumId
      ? config.valueEnums.find((definition) => definition.id === dimension.enumId)?.options
      : undefined;
    const options = globalOptions ?? dimension.options;
    return options.length ? `${name}: ${options.join(', ')}` : name;
  })
  .join('; ');

const tableJoinDetails = (config: KpiPoolConfig, source: DataSource, relation: KpiPoolConfig['tableRelations'][number]) => {
  const other = config.dataSources.find((table) => table.id === (relation.sourceDataSourceId === source.id ? relation.targetDataSourceId : relation.sourceDataSourceId));
  const principalId = relationPrincipalId(relation, config.dataSources);
  const isPrincipal = source.id === principalId;
  const type = relation.cardinality === 'oneToOne' ? '1:1' : relation.cardinality === 'manyToMany' ? 'N:N' : isPrincipal ? '1:N' : 'N:1';
  const role = relation.cardinality === 'oneToMany' ? isPrincipal ? 'One side' : 'Many side' : isPrincipal ? 'Principal' : 'Secondary';
  const primaryKey = (table?: DataSource) => table?.fields.find((field) => field.id === table.primaryKeyFieldId)?.name || 'Not configured';
  const linkedField = (table?: DataSource) => table?.fields.find((field) => field.generatedRelationId === relation.id)?.name || 'Not configured';
  return {
    other, type, role, otherPrimaryKey: primaryKey(other),
    localKey: relation.cardinality === 'oneToOne' || isPrincipal ? primaryKey(source) : linkedField(source),
    otherKey: relation.cardinality === 'oneToOne' || !isPrincipal ? primaryKey(other) : linkedField(other)
  };
};

function tableSchemaWorksheetXml(config: KpiPoolConfig, source: DataSource) {
  const fields = visibleRelationFields(source, config.dataSources, config.tableRelations);
  const ordinaryFields = fields.filter((field) => !field.generatedRelationId);
  const virtualFields = fields.filter((field) => field.generatedRelationId);
  const relations = (config.tableRelations ?? []).filter((relation) => relation.sourceDataSourceId === source.id || relation.targetDataSourceId === source.id);
  const headerRow = 3;
  const lastColumnName = columnName(tableSchemaColumns.length);
  const widths = tableSchemaColumns.map((label) => label.length + 2);
  const mergeRanges = [`A1:${lastColumnName}1`, `A2:${lastColumnName}2`];
  const rows: string[] = [];
  let nextRow = headerRow;
  const writeCells = (values: readonly string[], styles: number | number[]) => {
    const row = nextRow++;
    rows.push(`<row r="${row}">${values.map((value, index) => {
      for (const line of value.split('\n')) widths[index] = Math.min(64, Math.max(widths[index], Array.from(line).length + 2));
      return stringCell(`${columnName(index + 1)}${row}`, value, typeof styles === 'number' ? styles : styles[index]);
    }).join('')}</row>`);
  };
  const section = (title: string) => {
    const row = nextRow++;
    mergeRanges.push(`A${row}:${lastColumnName}${row}`);
    rows.push(`<row r="${row}">${stringCell(`A${row}`, title, 5)}</row>`);
  };
  writeCells(tableSchemaColumns, 3);
  for (const field of ordinaryFields) {
    const tone = fieldFlagTone(field);
    const dimensions = tableSchemaFieldDimensions(config, source, field.id);
    writeCells([
      field.id === source.primaryKeyFieldId ? 'PK' : '', field.name, tableSchemaFieldType(field),
      field.dataType === 'collection' ? '' : field.valueUnit.trim(),
      field.dataType === 'collection' ? field.valueUnit.trim() : '',
      markdownToExcelText(field.meaning), dimensions, markdownToExcelText(fieldFlagsText(field)),
      fieldSourceRows(config, field).map((row, index) => `${index ? 'and' : 'From:'} ${row.label} ${row.fields.map((entry) => entry.name).join(', ')}`).join(' '),
      traceKpiSupport(config, { dataSourceId: source.id, fieldId: field.id }).map((kpi) => kpi.name).join(', ')
    ], [4, 4, 4, 4, 4, 4, dimensions ? 10 : 4, tone === 'unavailable' ? 7 : tone === 'preprocessing' ? 9 : tone ? 8 : 4, 4, 4]);
  }
  if (virtualFields.length) {
    section('Virtual Fields');
    writeCells(['Key', 'Field name', 'Type', 'Joined table', 'Join type', 'Description', 'By', 'Flags', 'Related primary key', 'This table role'], 3);
    for (const field of virtualFields) {
      const relation = relations.find((entry) => entry.id === field.generatedRelationId)!;
      const join = tableJoinDetails(config, source, relation);
      const tone = fieldFlagTone(field);
      const dimensions = tableSchemaFieldDimensions(config, source, field.id);
      writeCells(['', field.name, tableSchemaFieldType(field), join.other?.name || 'Missing table', join.type,
        markdownToExcelText(field.meaning), dimensions, markdownToExcelText(fieldFlagsText(field)), join.otherPrimaryKey, join.role
      ], [6, 6, 6, 6, 6, 6, dimensions ? 10 : 6, tone === 'unavailable' ? 7 : tone === 'preprocessing' ? 9 : tone ? 8 : 6, 6, 6]);
    }
  }
  if (relations.length) {
    nextRow++; // Space between field data and the independent relationship table.
    section('Joins');
    // Relationship columns span the existing worksheet grid, independent of field columns.
    const spans = [[1, 1], [2, 4], [5, 6], [7, 8], [9, 10]];
    const joinRow = (values: string[], style: number) => {
      const row = nextRow++;
      rows.push(`<row r="${row}">${values.map((value, index) => {
        const [start, end] = spans[index];
        if (start !== end) mergeRanges.push(`${columnName(start)}${row}:${columnName(end)}${row}`);
        const available = widths.slice(start - 1, end).reduce((sum, width) => sum + Math.max(8, width), 0);
        widths[end - 1] = Math.min(64, widths[end - 1] + Math.max(0, Math.min(80, value.length + 2) - available));
        return stringCell(`${columnName(start)}${row}`, value, style);
      }).join('')}</row>`);
    };
    joinRow(['Join type', 'Other table', 'This table role', 'This table key / field', 'Other table key / field'], 3);
    for (const relation of relations) {
      const join = tableJoinDetails(config, source, relation);
      joinRow([join.type, join.other?.name || 'Missing table', join.role, join.localKey, join.otherKey], 4);
    }
  }
  const columns = widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${Math.max(8, width)}" customWidth="1"/>`).join('');
  const sourceGroup = config.dataSourceGroups.find((group) => group.itemIds.includes(source.id));
  const category = sourceGroup?.category ?? source.category ?? 'Preprocessed Constants';
  const sourceGroupText = sourceGroup?.name.trim() ? `Group: ${sourceGroup.name.trim()}. ` : '';
  const fieldCount = `${fields.length} field${fields.length === 1 ? '' : 's'}`;
  return xmlDocument(`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetPr><tabColor rgb="${tableSchemaTabColors[category]}"/></sheetPr>
  <dimension ref="A1:${lastColumnName}${nextRow - 1}"/>
  <sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
  <sheetFormatPr defaultRowHeight="15"/>
  <cols>${columns}</cols>
  <sheetData>
    <row r="1">${stringCell('A1', source.name.trim() || 'Untitled table', 1)}</row>
    <row r="2">${stringCell('A2', `Category: ${category}. ${sourceGroupText}Spatial unit: ${(source.linkNetwork ? sourceSpatialLabel(config, source) : sourceTableUnit(source)) || 'Not specified'}. ${fieldCount}.`, 2)}</row>
    ${rows.join('')}
  </sheetData>
  <mergeCells count="${mergeRanges.length}">${mergeRanges.map((range) => `<mergeCell ref="${range}"/>`).join('')}</mergeCells>
  <pageMargins left="0.25" right="0.25" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>
  <pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`);
}

function worksheetNames(sources: readonly DataSource[]) {
  const used = new Set<string>();
  return sources.map((source, index) => {
    const cleaned = source.name.trim().replace(/[\\/\[\]:*?]/g, ' ').replace(/\s+/g, ' ').replace(/^'+|'+$/g, '') || `Table ${index + 1}`;
    let suffix = 1;
    let name = cleaned.slice(0, 31).trim();
    while (used.has(name.toLocaleLowerCase())) {
      suffix += 1;
      const ending = ` (${suffix})`;
      name = `${cleaned.slice(0, 31 - ending.length).trim()}${ending}`;
    }
    used.add(name.toLocaleLowerCase());
    return name;
  });
}

const tableSchemaContentTypesXml = (sheetCount: number) => xmlDocument(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${Array.from({ length: sheetCount }, (_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`);

const tableSchemaWorkbookXml = (sheetNames: readonly string[]) => xmlDocument(`<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="14000"/></bookViews><sheets>${sheetNames.map((name, index) => `<sheet name="${escapeXml(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('')}</sheets></workbook>`);

const tableSchemaWorkbookRelationshipsXml = (sheetCount: number) => xmlDocument(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${Array.from({ length: sheetCount }, (_, index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join('')}<Relationship Id="rId${sheetCount + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);

const tableSchemaAppPropertiesXml = (sheetNames: readonly string[]) => xmlDocument(`<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>KPI Library Manager</Application><DocSecurity>0</DocSecurity><ScaleCrop>false</ScaleCrop><HeadingPairs><vt:vector size="2" baseType="variant"><vt:variant><vt:lpstr>Worksheets</vt:lpstr></vt:variant><vt:variant><vt:i4>${sheetNames.length}</vt:i4></vt:variant></vt:vector></HeadingPairs><TitlesOfParts><vt:vector size="${sheetNames.length}" baseType="lpstr">${sheetNames.map((name) => `<vt:lpstr>${escapeXml(name)}</vt:lpstr>`).join('')}</vt:vector></TitlesOfParts><Company></Company><LinksUpToDate>false</LinksUpToDate><SharedDoc>false</SharedDoc><HyperlinksChanged>false</HyperlinksChanged><AppVersion>16.0300</AppVersion></Properties>`);

function columnName(index: number) {
  let value = index;
  let result = '';
  while (value > 0) {
    value -= 1;
    result = String.fromCharCode(65 + (value % 26)) + result;
    value = Math.floor(value / 26);
  }
  return result;
}

function escapeXml(value: string) {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function xmlDocument(body: string) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${body}`;
}

function corePropertiesXml(title: string, now: string) {
  return xmlDocument(`<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${escapeXml(title)}</dc:title><dc:creator>KPI Library Manager</dc:creator><cp:lastModifiedBy>KPI Library Manager</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`);
}

const contentTypesXml = xmlDocument(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`);

const rootRelationshipsXml = xmlDocument(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`);

const workbookXml = xmlDocument(`<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="14000"/></bookViews><sheets><sheet name="Filtered KPIs" sheetId="1" r:id="rId1"/></sheets></workbook>`);

const workbookRelationshipsXml = xmlDocument(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);

const appPropertiesXml = xmlDocument(`<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>KPI Library Manager</Application><DocSecurity>0</DocSecurity><ScaleCrop>false</ScaleCrop><HeadingPairs><vt:vector size="2" baseType="variant"><vt:variant><vt:lpstr>Worksheets</vt:lpstr></vt:variant><vt:variant><vt:i4>1</vt:i4></vt:variant></vt:vector></HeadingPairs><TitlesOfParts><vt:vector size="1" baseType="lpstr"><vt:lpstr>Filtered KPIs</vt:lpstr></vt:vector></TitlesOfParts><Company></Company><LinksUpToDate>false</LinksUpToDate><SharedDoc>false</SharedDoc><HyperlinksChanged>false</HyperlinksChanged><AppVersion>16.0300</AppVersion></Properties>`);

const stylesXml = xmlDocument(`<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="4"><font><sz val="11"/><name val="Aptos"/><family val="2"/><scheme val="minor"/></font><font><b/><sz val="16"/><color rgb="FF0F172A"/><name val="Aptos Display"/><family val="2"/></font><font><i/><sz val="10"/><color rgb="FF64748B"/><name val="Aptos"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Aptos"/><family val="2"/></font></fonts>
  <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF174A5B"/><bgColor indexed="64"/></patternFill></fill></fills>
  <borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD7DEE3"/></left><right style="thin"><color rgb="FFD7DEE3"/></right><top style="thin"><color rgb="FFD7DEE3"/></top><bottom style="thin"><color rgb="FFD7DEE3"/></bottom><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="0"/><tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/>
</styleSheet>`);

const tableSchemaStylesXml = xmlDocument(`<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="6">
    <font><sz val="11"/><name val="Aptos"/><family val="2"/><scheme val="minor"/></font>
    <font><b/><sz val="11"/><color rgb="FF0F172A"/><name val="Aptos Display"/><family val="2"/></font>
    <font><i/><sz val="10"/><color rgb="FF64748B"/><name val="Aptos"/><family val="2"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Aptos"/><family val="2"/></font>
    <font><sz val="11"/><color rgb="FF6B7280"/><name val="Aptos"/><family val="2"/></font>
    <font><b/><sz val="11"/><color rgb="FF4B5563"/><name val="Aptos"/><family val="2"/></font>
  </fonts>
  <fills count="9">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF174A5B"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFD1D5DB"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF3F4F6"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFC7CE"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFBDD7EE"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFE0B2"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFB2DFDB"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD7DEE3"/></left><right style="thin"><color rgb="FFD7DEE3"/></right><top style="thin"><color rgb="FFD7DEE3"/></top><bottom style="thin"><color rgb="FFD7DEE3"/></bottom><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="11">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="0"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="0"/></xf>
    <xf numFmtId="0" fontId="5" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="0"/></xf>
    <xf numFmtId="0" fontId="0" fillId="5" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="0"/></xf>
    <xf numFmtId="0" fontId="0" fillId="6" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="0"/></xf>
    <xf numFmtId="0" fontId="0" fillId="7" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="0"/></xf>
    <xf numFmtId="0" fontId="0" fillId="8" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="0"/></xf>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="0"/><tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/>
</styleSheet>`);
