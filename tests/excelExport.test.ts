import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import { createBlankConfig, createBlankKpi } from '../src/configSchema.ts';
import type { DataSourceField } from '../src/types.ts';
import {
  buildKpiExcelRows,
  createKpiExcelWorkbook,
  createTableSchemaExcelWorkbook,
  KPI_EXCEL_COLUMNS,
  markdownToExcelRichText,
  markdownToExcelText
} from '../src/excelExport.ts';

test('converts Markdown emphasis to styled runs without delimiter characters', () => {
  assert.deepEqual(
    markdownToExcelRichText('Plain **bold**, *italic*, and ~~removed~~.'),
    [
      { text: 'Plain ' },
      { text: 'bold', bold: true },
      { text: ', ' },
      { text: 'italic', italic: true },
      { text: ', and ' },
      { text: 'removed', strike: true },
      { text: '.' }
    ]
  );
});

test('recognizes fully escaped emphasis delimiters from imported notes', () => {
  assert.deepEqual(
    markdownToExcelRichText(String.raw`Escaped \*\*bold\*\* and \*italic\*.`),
    [
      { text: 'Escaped ' },
      { text: 'bold', bold: true },
      { text: ' and ' },
      { text: 'italic', italic: true },
      { text: '.' }
    ]
  );
});

test('removes blank Markdown separator lines from Excel text', () => {
  assert.equal(
    markdownToExcelText('First line\n\n\nSecond line\n\n- Third line'),
    'First line\nSecond line\n• Third line'
  );
});

test('writes rich-text formatting to the Remaining Ambiguities cell XML', async () => {
  const bytes = await createKpiExcelWorkbook('Test', [{
    userGroup: 'Planner',
    useCase: 'Review',
    name: 'Sample KPI',
    description: 'Description',
    note: 'Bold and italic',
    noteMarkdown: '**Bold** and *italic*',
    performanceAreas: 'Mobility'
  }]);
  const zip = await JSZip.loadAsync(bytes);
  const worksheet = await zip.file('xl/worksheets/sheet1.xml')?.async('string');

  assert.ok(worksheet);
  assert.match(worksheet, /<c r="F4"[^>]*>.*<rPr><b\/><\/rPr><t xml:space="preserve">Bold<\/t>.*<rPr><i\/><\/rPr><t xml:space="preserve">italic<\/t>.*<\/c>/s);
  assert.doesNotMatch(worksheet, /\*\*Bold\*\*|\*italic\*/);
});

test('exports KPI numbers as numeric cells in ascending order with blanks last', async () => {
  const config = createBlankConfig();
  config.kpis = [null, 10, 2, null, 0, -1.5].map((displayNumber, index) => ({
    ...createBlankKpi(), name: `KPI ${index}`, displayNumber
  }));
  const originalKpis = [...config.kpis];
  const rows = buildKpiExcelRows(config, config.kpis, { userGroups: [], useCases: [], performanceAreas: [] });
  assert.deepEqual(rows.map((row) => row.displayNumber), [-1.5, 0, 2, 10, null, null]);
  assert.deepEqual(rows.map((row) => row.name), ['KPI 5', 'KPI 4', 'KPI 2', 'KPI 1', 'KPI 0', 'KPI 3']);
  assert.deepEqual(config.kpis, originalKpis);

  const zip = await JSZip.loadAsync(await createKpiExcelWorkbook('Test', rows));
  const worksheet = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
  const cell = (address: string) => worksheet.match(new RegExp(`<c r="${address}"[^>]*>.*?</c>`))?.[0] ?? '';
  assert.match(cell('A3'), />KPI Number</);
  [-1.5, 0, 2, 10].forEach((value, index) => {
    assert.match(cell(`A${index + 4}`), new RegExp(`t="n"><v>${value}</v>`));
  });
  for (const address of ['A8', 'A9']) {
    assert.match(cell(address), /<t xml:space="preserve"><\/t>/);
    assert.doesNotMatch(cell(address), /<v>/);
  }
});

test('exports only selected columns in the shared column-definition order', async () => {
  const bytes = await createKpiExcelWorkbook('Test', [{
    userGroup: 'Planner',
    useCase: 'Review',
    name: 'Sample KPI',
    description: 'Description',
    note: 'Note',
    noteLabels: 'Needs review',
    performanceAreas: 'Mobility'
  }], ['name', 'userGroup']);
  const zip = await JSZip.loadAsync(bytes);
  const worksheet = await zip.file('xl/worksheets/sheet1.xml')?.async('string');

  assert.ok(worksheet);
  assert.match(worksheet, /<dimension ref="A1:B4"\/>/);
  assert.match(worksheet, /<c r="A3"[^>]*>.*User Group.*<\/c><c r="B3"[^>]*>.*Name.*<\/c>/s);
  assert.match(worksheet, /<c r="A4"[^>]*>.*Planner.*<\/c><c r="B4"[^>]*>.*Sample KPI.*<\/c>/s);
  assert.doesNotMatch(worksheet, />Use Case</);
});

test('keeps the original twelve columns by default and makes both conflation columns opt-in', async () => {
  const bytes = await createKpiExcelWorkbook('Test', []);
  const zip = await JSZip.loadAsync(bytes);
  const worksheet = await zip.file('xl/worksheets/sheet1.xml')?.async('string');

  assert.ok(worksheet);
  assert.match(worksheet, /<dimension ref="A1:L3"\/>/);
  const headers = [...worksheet.match(/<row r="3"[^>]*>(.*?)<\/row>/s)![1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((match) => match[1]);
  assert.deepEqual(headers, ['KPI Number', 'User Group', 'Use Case', 'Name', 'Description', 'Notes', 'Labels', 'Performance Areas', 'Status', 'Unit', 'Source', 'Source Status']);
  assert.ok(KPI_EXCEL_COLUMNS.some(({ label }) => label === 'Source Conflations'));
  assert.ok(KPI_EXCEL_COLUMNS.some(({ label }) => label === 'Display Conflation'));
});

test('includes the source-table group in schema workbook metadata', async () => {
  const bytes = await createTableSchemaExcelWorkbook({
    title: 'Test',
    dataSources: [{ id: 'table-1', name: 'Signal Events', spatialUnit: '', fields: [], fieldGroups: [] }],
    dataSourceGroups: [{ id: 'group-1', name: 'Operations', itemIds: ['table-1'], position: 0 }]
  } as never);
  const zip = await JSZip.loadAsync(bytes);
  const worksheet = await zip.file('xl/worksheets/sheet1.xml')?.async('string');

  assert.ok(worksheet);
  assert.match(worksheet, />Category: Preprocessed Constants\. Group: Operations\. Spatial unit: Not specified\. 0 fields\.</);
});

test('table sheets include category, units, descriptions, sources and direct/indirect KPI names', async () => {
  const config = createBlankConfig();
  const raw: DataSourceField = { id: 'raw', name: 'Raw speed', meaning: '**Observed** speed', details: '', preprocessingNeeded: false, preferredLatex: '', dataType: 'number', valueUnit: 'mph', options: [] };
  const processed: DataSourceField = { ...raw, id: 'processed', name: 'Speed samples', dataType: 'collection', collectionItemType: 'number', details: 'Clean missing values', preprocessingNeeded: true, sources: [{ id: 'input', type: 'dataField', dataSourceId: 'traffic', fieldId: 'raw', latex: 'x' }] };
  config.dataSources = [
    { id: 'traffic', name: 'Traffic', category: 'Preprocessed Constants', spatialUnit: 'Link', fields: [raw, processed], fieldGroups: [] },
    { id: 'other', name: 'Other', category: 'KPI Preparation', spatialUnit: '', fields: [{ ...raw, id: 'unused', valueUnit: '', meaning: '' }], fieldGroups: [] }
  ];
  config.dataSourceGroups = [{ id: 'group', name: 'Operations', category: 'Scenario Upstream', itemIds: ['traffic'], position: 0 }];
  const direct = { ...createBlankKpi(), id: 'direct', name: 'Travel speed', sources: [{ id: 'source', type: 'dataField' as const, dataSourceId: 'traffic', fieldId: 'processed', latex: 'v' }] };
  const downstream = { ...createBlankKpi(), id: 'downstream', name: 'Accessibility', sources: [{ id: 'dependency', type: 'kpi' as const, kpiId: 'direct', latex: 'k' }] };
  config.kpis = [direct, downstream];
  const zip = await JSZip.loadAsync(await createTableSchemaExcelWorkbook(config));
  const sheet = (await zip.file('xl/worksheets/sheet1.xml')!.async('string'));
  const other = (await zip.file('xl/worksheets/sheet2.xml')!.async('string'));
  const cell = (xml: string, address: string) => xml.match(new RegExp(`<c r="${address}"[^>]*>(.*?)</c>`))?.[1] ?? '';
  assert.match(cell(sheet, 'A2'), /Category: Scenario Upstream\. Group: Operations\./);
  assert.match(cell(other, 'A2'), /Category: KPI Preparation\./);
  assert.doesNotMatch(cell(other, 'A2'), /Group:/);
  assert.match(cell(sheet, 'D4'), />mph</);
  assert.doesNotMatch(cell(sheet, 'E4'), /mph/);
  assert.doesNotMatch(cell(sheet, 'D5'), /mph/);
  assert.match(cell(sheet, 'E5'), />mph</);
  assert.match(cell(sheet, 'F4'), />Observed speed</);
  assert.doesNotMatch(cell(sheet, 'H4'), /Preprocessing|Derived|Unavailable/);
  assert.match(cell(sheet, 'H5'), />Preprocessing Needed: Clean missing values</);
  assert.match(cell(sheet, 'I5'), /From: Operations · Traffic Raw speed/);
  assert.match(cell(sheet, 'J4'), />Travel speed, Accessibility</);
  assert.match(cell(sheet, 'J5'), />Travel speed, Accessibility</);
  assert.doesNotMatch(cell(other, 'J4'), /Travel speed|Accessibility/);
  assert.match(sheet, /dimension ref="A1:J5"/);
  assert.match(cell(sheet, 'J3'), />Supported KPIs</);
});

test('schema formatting uses category tabs, compact sizing and semantic cell fills', async () => {
  const config = createBlankConfig();
  const base: DataSourceField = { id: 'plain', name: 'Value', meaning: '', details: '', preprocessingNeeded: false, preferredLatex: '', dataType: 'number', valueUnit: '', options: [] };
  const formula = { tag: '', formula: 'x + 1', leftExpression: '', rightExpression: '', generalExplanation: '', terms: [] };
  config.dataSources = [{
    id: 'table', name: 'Table', spatialUnit: '', category: 'KPI Preparation',
    fields: [base,
      { ...base, id: 'red', details: 'Needs cleaning', preprocessingNeeded: true, derived: true, potentiallyUnavailable: true, potentiallyUnavailableNote: 'Coverage varies', formulas: [formula], dataType: 'collection' },
      { ...base, id: 'blue', derived: true, formulas: [formula], dataType: 'collection' },
      { ...base, id: 'green', preprocessingNeeded: true, dataType: 'collection', generatedRelationId: 'join', generatedRelationRole: 'sourceCollection' },
      { ...base, id: 'long', meaning: 'x'.repeat(200) }
    ],
    fieldGroups: [{ id: 'dimensions', position: 0, fieldIds: ['red'], dimensions: [{ id: 'dim', name: 'Period', options: ['AM', 'PM'] }] }]
  },
  { id: 'upstream', name: 'Upstream', spatialUnit: '', category: 'Scenario Upstream', fields: [], fieldGroups: [] },
  { id: 'prep', name: 'Prep', spatialUnit: '', category: 'KPI Preparation', fields: [], fieldGroups: [] }];
  config.tableRelations = [{ id: 'join', sourceDataSourceId: 'table', targetDataSourceId: 'upstream', cardinality: 'manyToMany', principalDataSourceId: 'upstream' }];
  config.dataSourceGroups = [{ id: 'group', name: 'Constants', category: 'Preprocessed Constants', itemIds: ['table'], position: 0 }];
  const zip = await JSZip.loadAsync(await createTableSchemaExcelWorkbook(config));
  const styles = await zip.file('xl/styles.xml')!.async('string');
  const fills = [...styles.matchAll(/<fill>(.*?)<\/fill>/g)].map((match) => match[1]);
  const xfs = [...styles.match(/<cellXfs[^>]*>(.*?)<\/cellXfs>/s)![1].matchAll(/<xf\b[^>]*fillId="(\d+)"/g)].map((match) => Number(match[1]));
  const sheet = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
  const colorAt = (address: string) => fills[xfs[Number(sheet.match(new RegExp(`<c r="${address}" s="(\\d+)"`))![1])]];
  assert.match(colorAt('B5'), /patternType="none"/);
  assert.match(colorAt('B6'), /patternType="none"/);
  assert.match(colorAt('B10'), /FFF3F4F6/);
  assert.match(colorAt('H5'), /FFFFC7CE/);
  assert.match(colorAt('H6'), /FFBDD7EE/);
  assert.match(colorAt('H10'), /FFFFE0B2/);
  assert.match(sheet, /Preprocessing Needed: Needs cleaning; Derived; Potentially Unavailable: Coverage varies/);
  assert.match(colorAt('G5'), /FFB2DFDB/);
  assert.doesNotMatch(styles, /wrapText="1"/);
  assert.doesNotMatch(sheet, /customHeight=|\bht=/);
  assert.match(sheet, /defaultRowHeight="15"/);
  const widths = [...sheet.matchAll(/<col [^>]*width="([\d.]+)"/g)].map((match) => Number(match[1]));
  assert.equal(widths[5], 64);
  assert.ok(widths[0] < widths[1]);
  assert.ok(widths.every((width) => width >= 8 && width <= 64));
  for (const [index, color] of ['FF70AD47', 'FFED7D31', 'FFFFC000'].entries()) {
    assert.match(await zip.file(`xl/worksheets/sheet${index + 1}.xml`)!.async('string'), new RegExp(`<tabColor rgb="${color}"`));
  }
});
