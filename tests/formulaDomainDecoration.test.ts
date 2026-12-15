import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import katex from 'katex';
import { allowFormulaSemanticClass } from '../src/formulaHtml.ts';
import { transferFilterParts } from '../src/transferFilterHighlight.ts';
import { defaultSpatialScaleDefinitions, spatialScaleDefinitionKeys, genericSpatialUnits } from '../src/types.ts';
import { indexedScaleLatex } from '../src/globalDefinitions.ts';
import { createBlankConfig } from '../src/configSchema.ts';
import { kpiCatalogChangeAffectsRow } from '../src/kpiCatalogChanges.ts';
import { transferFieldDependencies } from '../src/kpiSourceDependencies.ts';
import { resolveTransferInput } from '../src/linkTransfers.ts';
import { citationFormulaOptions } from '../src/sourceTransferSymbols.ts';
import { groupedTransferNotation, groupLabelLatex, sourceTransferDimensions } from '../src/transferGrouping.ts';
import type { DataSourceField, KpiDataFieldSource } from '../src/types.ts';

// Exercise the actual renderer without mounting the application's browser UI.
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const renderer = app.slice(app.indexOf('const formulaDecorationCache ='), app.indexOf('const renderFormulaHtml ='));
const domainTokens = app.slice(app.indexOf('  const fieldDomainTokens = useMemo('), app.indexOf('  const referencedKpiNames = JSON.stringify'));
const compiled = ts.transpileModule(`${renderer}
function getDomainTokens(config, kpi) { ${domainTokens} return fieldDomainTokens; }
({ decorateFormulaTokens, getDomainTokens, formulaTokenTarget, spatialScaleFormulaTokens, unusedKpiSourceIds, sourceFormulaTokens });`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const { decorateFormulaTokens, getDomainTokens, formulaTokenTarget, spatialScaleFormulaTokens, unusedKpiSourceIds, sourceFormulaTokens } = runInNewContext(compiled, {
  transferFieldDependencies, citationFormulaOptions, resolveTransferInput, groupedTransferNotation, groupLabelLatex,
  katex, allowFormulaSemanticClass, transferFilterParts, spatialScaleKeys: [], spatialScaleLabels: {}, genericSpatialUnits, spatialScaleDefinitionKeys, indexedScaleLatex,
  useMemo: (fn: () => unknown) => fn(),
  formulaFieldDomains: (config: { domains: unknown[] }) => config.domains,
  latexIdentifier: (value: string) => value.replace(/\s+/g, ''),
  sourceItemTooltip: (_config: unknown, source: { id: string }) => source.id,
  sourceItemLabel: (_config: unknown, source: { id: string }) => source.id
});
const tokens = () => getDomainTokens({ domains: [{ name: 'Travel mode', options: ['Car', 'Public Transport'], sourceIds: ['before', 'after'] }] }, {
  sources: [{ id: 'before' }, { id: 'after' }]
});
const render = (formula: string, semanticTokens: unknown[]) => {
  const result = decorateFormulaTokens(formula, semanticTokens);
  return katex.renderToString(result.decorated, { output: 'html', throwOnError: true, strict: 'ignore', trust: (context) => context.command === '\\htmlClass' });
};

const collectorCode = app.slice(app.indexOf('type FormulaFieldDomain ='), app.indexOf('\nfunction DataSourceHeader('));
const collectDomains = runInNewContext(ts.transpileModule(`${collectorCode}\nformulaFieldDomains;`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 }
}).outputText, { sourceTransferDimensions });

test('lookup input and output domains decorate without custom sources or added KPI dimensions', () => {
  const config = createBlankConfig();
  config.valueEnums = [
    { id: 'power', name: 'Power Type', options: ['Electric', 'Non Electric'] },
    { id: 'county', name: 'County FIPS', options: ['48201'] },
    { id: 'uncited', name: 'Uncited', options: ['Other'] }
  ];
  config.lookups = [{ id: 'factor', outputName: 'Factor', outputExplanation: '', outputValueType: 'enum',
    outputOptions: [], outputEnumId: 'county', text: '', inputs: [
      { id: 'power-input', representation: 'Power', explanation: '', valueType: 'enum', enumId: 'power', options: [] },
      { id: 'year-input', representation: 'Year', explanation: '', valueType: 'number', options: [] }
    ] }];
  const kpi = { sources: [{ id: 'factor-source', type: 'lookup', lookupId: 'factor', latex: 'Factor()' }], dimensions: [] };
  const domains = collectDomains(config, kpi);
  assert.deepEqual(Array.from(domains, (domain: { enumId: string }) => domain.enumId), ['power', 'county']);
  const semanticTokens = getDomainTokens({ domains }, kpi);
  for (const value of ['PowerType', 'Electric', 'NonElectric', 'CountyFIPS']) {
    const token = semanticTokens.find((entry: { latex: string }) => entry.latex === value);
    assert.equal(token.target.sourceId, 'factor-source');
    assert.match(render(value, semanticTokens), /formula-dimension-token/);
  }
  assert.equal(kpi.dimensions.length, 0);
  assert.equal(semanticTokens.some((entry: { latex: string }) => entry.latex === 'Other'), false);
});

test('a global domain shared by a field and lookup keeps both citations and refreshes with config changes', () => {
  const config = createBlankConfig();
  config.valueEnums = [{ id: 'mode', name: 'Mode', options: ['Car'] }];
  config.dataSources = [{ id: 'table', name: 'Table', spatialUnit: 'Link', fieldGroups: [], fields: [
    { id: 'mode-field', name: 'Mode', meaning: '', details: '', status: 'Ready', preprocessingNeeded: false,
      preferredLatex: '', dataType: 'enum', valueUnit: '', options: [], enumId: 'mode' }
  ] }];
  config.lookups = [{ id: 'lookup', outputName: 'Lookup', outputExplanation: '', outputValueType: 'number',
    outputOptions: [], text: '', inputs: [{ id: 'mode-input', representation: 'Mode', explanation: '', valueType: 'enum', options: [], enumId: 'mode' }] }];
  const kpi = { sources: [
    { id: 'field-source', type: 'dataField', dataSourceId: 'table', fieldId: 'mode-field', latex: 'ModeField' },
    { id: 'lookup-source', type: 'lookup', lookupId: 'lookup', latex: 'Lookup()' }
  ] };
  const domains = collectDomains(config, kpi);
  assert.equal(domains.length, 1);
  assert.deepEqual(Array.from(domains[0].sourceIds), ['field-source', 'lookup-source']);
  const domainToken = getDomainTokens({ domains }, kpi).find((entry: { latex: string }) => entry.latex === 'Mode');
  assert.match(domainToken.label, /field-source; lookup-source/);
  assert.equal(formulaTokenTarget(domainToken, { kind: 'source', sourceId: 'lookup-source' }).sourceId, 'lookup-source');
  assert.equal(formulaTokenTarget(domainToken, { kind: 'source', sourceId: 'unrelated-source' }).sourceId, 'field-source');
  const revised = { ...config, valueEnums: [{ id: 'mode', name: 'Mode', options: ['Car', 'Walk'] }] };
  assert.deepEqual(Array.from(collectDomains(revised, kpi)[0].options), ['Car', 'Walk']);
  assert.equal(kpiCatalogChangeAffectsRow(config, revised, 'kpi'), true);
  const lookupOnlyKpi = { sources: [kpi.sources[1]] };
  const changedLookup = { ...config, lookups: [{ ...config.lookups[0], inputs: [] }] };
  assert.equal(collectDomains(config, lookupOnlyKpi).length, 1);
  assert.equal(collectDomains(changedLookup, lookupOnlyKpi).length, 0);
  assert.equal(kpiCatalogChangeAffectsRow(config, changedLookup, 'kpi'), true);
});

test('lookup-local options remain traceable without inventing a global domain', () => {
  const config = createBlankConfig();
  config.lookups = [{ id: 'lookup', outputName: 'Factor', outputExplanation: '', outputValueType: 'number',
    outputOptions: [], text: '', inputs: [{ id: 'input', representation: 'Mode', explanation: '', valueType: 'enum', options: ['Regular Vehicle'] }] }];
  const kpi = { sources: [{ id: 'lookup-source', type: 'lookup', lookupId: 'lookup', latex: 'Factor()' }] };
  const domains = collectDomains(config, kpi);
  assert.equal(domains[0].enumId, undefined);
  const semanticTokens = getDomainTokens({ domains }, kpi);
  const token = semanticTokens.find((entry: { latex: string }) => entry.latex === 'RegularVehicle');
  assert.equal(token.target.sourceId, 'lookup-source');
  assert.match(render('Factor(RegularVehicle)', semanticTokens), /formula-dimension-token/);
  assert.equal(semanticTokens.some((entry: { latex: string }) => entry.latex === 'Customdomain'), false);
});

test('a Count By result exposes only the ordered grouping domains and highlights their names and values inside a link subscript', () => {
  const config = createBlankConfig();
  config.valueEnums = [{ id: 'severity', name: 'Injury Class', options: ['Fatal', 'Unknown'] }];
  const field = (id: string, name: string, options: string[], extra: Partial<DataSourceField> = {}): DataSourceField => ({
    id, name, options, dataType: 'enum', preferredLatex: '', details: '', meaning: '', status: 'Ready', valueUnit: '', preprocessingNeeded: false, ...extra
  });
  config.dataSources = [{ id: 'crashes', name: 'Crashes', spatialUnit: 'Point', fieldGroups: [], fields: [
    field('value', 'Events', ['RawOnly'], { dataType: 'collection', collectionItemType: 'enum' }),
    field('severity', 'Severity', ['Superseded'], { enumId: 'severity' }),
    field('mode', 'Travel Mode', ['Walk', 'Public Transport', 'Unknown'])
  ] }];
  const source: KpiDataFieldSource = { id: 'count', type: 'dataField', dataSourceId: 'crashes', fieldId: 'value', latex: 'Events_{Point}',
    transfer: { operator: 'P2L_COUNT', targetNetwork: 'TDM', by: ['mode', 'severity'].map(fieldId => ({ type: 'dataField' as const, dataSourceId: 'crashes', fieldId })) } };
  const kpi = { sources: [source] };
  const domains = collectDomains(config, kpi);
  assert.deepEqual(Array.from(domains, (d: any) => d.name), ['Travel Mode', 'Injury Class']);
  assert.deepEqual(sourceTransferDimensions(config, source)?.map(d => [d.name, d.options]),
    [['Travel Mode', ['Walk', 'Public Transport', 'Unknown']], ['Severity', ['Fatal', 'Unknown']]]);
  const domainTokens = getDomainTokens({ domains }, kpi);
  assert.ok(!domainTokens.some((t: any) => t.latex === 'RawOnly' || t.latex === 'Superseded'));
  assert.equal(groupedTransferNotation(config, source)?.latex, 'Events_{Link, TravelMode, Severity}');
  const draftIf = { ...source, transfer: { ...source.transfer!, filter: { syntax: 'latex' as const, fields: [{ field: { type: 'dataField' as const, dataSourceId: 'crashes', fieldId: 'value' }, alias: 'v' }], expression: '' } } };
  assert.deepEqual(sourceTransferDimensions(config, draftIf), sourceTransferDimensions(config, source));
  for (const expression of ['Events_{Link, TravelMode, Severity}', 'Events_{Link,Walk,Fatal}', 'Events_{Point,Walk,InjuryClass}',
    String.raw`Events_{Link,\text{Public Transport},Unknown}`]) {
    const result = decorateFormulaTokens(expression, [...sourceFormulaTokens(config, source), ...domainTokens]);
    assert.match(result.decorated, /formula-source-token/);
    assert.doesNotMatch(result.decorated, /formula-collection-token/);
    assert.equal((result.decorated.match(/formula-dimension-token/g) ?? []).length, 2);
    for (const token of result.tokens.filter((t: any) => t.kind === 'dimension')) {
      assert.equal(formulaTokenTarget(token, { kind: 'source', sourceId: 'count' })?.sourceId, 'count');
    }
    assert.doesNotThrow(() => render(expression, [...sourceFormulaTokens(config, source), ...domainTokens]));
  }
  config.spatialScaleDefinitions.link = { name: 'Road segment', latex: 'Seg' };
  assert.equal(groupedTransferNotation(config, source)?.latex, 'Events_{Seg, TravelMode, Severity}');
  assert.equal(groupedTransferNotation(config, { ...source, latex: 'C_{Seg, TravelMode, Severity}' })?.latex, 'C_{Seg, TravelMode, Severity}');
  const punctuation = ['VEH_BODY_TYPE', 'A&B', 'Class {x}', '50%', 'A ~ B', 'A^B', String.raw`C\D`];
  for (const label of punctuation) assert.doesNotThrow(() => katex.renderToString(groupLabelLatex(label), { throwOnError: true }));
  assert.equal(source.latex, 'Events_{Point}');
  assert.equal(sourceTransferDimensions(config, { ...source, transfer: { ...source.transfer!, by: ['missing'].map(fieldId => ({ type: 'dataField' as const, dataSourceId: 'crashes', fieldId })) } }), undefined);
});

test('identical option labels across domains retain each source for nested click routing', () => {
  const domains = [
    { name: 'Travel Mode', options: ['Unknown'], sourceIds: ['count'], groupingFields: ['Travel Mode'] },
    { name: 'Weather', options: ['Unknown'], sourceIds: ['weather'] }
  ];
  const kpi = { sources: [{ id: 'count' }, { id: 'weather' }] };
  const token = decorateFormulaTokens('Unknown', getDomainTokens({ domains }, kpi)).tokens[0];
  assert.match(token.label, /Travel Mode/);
  assert.match(token.label, /Weather/);
  for (const sourceId of ['weather', 'count']) assert.equal(formulaTokenTarget(token, { kind: 'source', sourceId }).sourceId, sourceId);
});

test('plain and indexed scales, including generic Zone, trace to the scale controller inside field references', () => {
  const config = { spatialScaleDefinitions: defaultSpatialScaleDefinitions() };
  const formula = String.raw`CellID_{Cell}+CellID_{Cell_{j,k}}+Zone+Zone_i+\mathrm{Zone}_{j}`;
  const scales = spatialScaleFormulaTokens(config, formula);
  for (const [latex, key] of [['Cell', 'cell'], ['Cell_{j,k}', 'cell'], ['Zone', 'zone'], ['Zone_i', 'zone'], [String.raw`\mathrm{Zone}_{j}`, 'zone']]) {
    const target = scales.find((token) => token.latex === latex).target;
    assert.equal(target.kind, 'spatialScale');
    assert.equal(target.scaleKey, key);
  }
  const html = render(formula, [cellIdSource(), ...scales]);
  assert.match(html, /formula-source-token/);
  assert.match(html, /formula-scale-token/);
  assert.match(html, /formula-scale-other-token/);
  config.spatialScaleDefinitions.zone = { name: 'Generic area', latex: 'G' };
  const renamed = spatialScaleFormulaTokens(config, 'G_i+Zone');
  assert.equal(renamed.find((token) => token.latex === 'G_i').target.scaleKey, 'zone');
  assert.equal(renamed.some((token) => token.latex === 'Zone'), false);
});

test('shared domain values retain a source target and list all citations', () => {
  for (const token of tokens()) {
    assert.equal(token.target.kind, 'source');
    assert.equal(token.target.sourceId, 'before');
    assert.match(token.label, /before; after/);
  }
});

test('domain values inside filtered source expressions render nested decorations', () => {
  const html = render('Mode_{Link|Car}', [{ latex: 'Mode_{Link}', kind: 'source', label: 'Mode', target: { kind: 'source', sourceId: 'after' } }, ...tokens()]);
  assert.match(html, /formula-source-token/);
  assert.match(html, /formula-dimension-token/);
});

test('multiword domain values render in compact math and spaced text forms', () => {
  for (const formula of [String.raw`x=PublicTransport`, String.raw`x=\text{Public Transport}`, String.raw`x=\mathrm{PublicTransport}`]) {
    assert.match(render(formula, tokens()), /formula-dimension-token/);
  }
});

test('domain keywords do not decorate longer identifiers or LaTeX command names', () => {
  const html = render(String.raw`Carpet+\max(x)`, [...tokens(), { latex: 'max', kind: 'dimension', label: 'max' }]);
  assert.doesNotMatch(html, /formula-dimension-token/);
});

test('generic scale keywords cannot erase a domain source link', () => {
  const result = decorateFormulaTokens('Car', [...tokens(), { latex: 'Car', kind: 'scale', label: 'Table unit' }]);
  assert.equal(result.tokens[0].kind, 'dimension');
  assert.equal(result.tokens[0].target.sourceId, 'before');
});

const namedDomainTokens = () => getDomainTokens({ domains: [
  { enumId: 'mode-domain', name: 'Mode', options: ['Car'], sourceIds: ['mode-field'] },
  { enumId: 'power-domain', name: 'Power Type', options: ['Electric', 'Non Electric'], sourceIds: ['power-field', 'power-field-after'] }
] }, { sources: [{ id: 'mode-field' }, { id: 'power-field' }, { id: 'power-field-after' }] });

test('cited domain names decorate lookup arguments and filtered source expressions', () => {
  const semanticTokens = [...namedDomainTokens(), {
    latex: 'DailyVMT_{ReportUnit}', kind: 'source', label: 'Daily VMT', target: { kind: 'source', sourceId: 'daily-vmt' }
  }];
  for (const [formula, name, sourceId] of [
    ['MilesperGallonLookup(Mode,IsCurrent)', 'Mode', 'mode-field'],
    ['DailyVMT_{ReportUnit|PowerType=NonElectric}', 'PowerType', 'power-field'],
    [String.raw`\text{Power Type}`, 'Power Type', 'power-field']
  ]) {
    const result = decorateFormulaTokens(formula, semanticTokens);
    const nameToken = result.tokens.find((token) => token.latex === name);
    assert.ok(nameToken);
    assert.match(nameToken.label, /^Domain: /);
    assert.equal(nameToken.target.sourceId, sourceId);
    assert.ok(render(formula, semanticTokens).includes(`formula-token-${nameToken.index}`));
  }
});

test('nested domain references trace their own field, using the enclosing citation only when it shares the domain', () => {
  for (const latex of ['PowerType', 'NonElectric']) {
    const token = namedDomainTokens().find((token) => token.latex === latex);
    assert.equal(formulaTokenTarget(token, { kind: 'source', sourceId: 'daily-vmt' }).sourceId, 'power-field');
    assert.equal(formulaTokenTarget(token, { kind: 'source', sourceId: 'power-field-after' }).sourceId, 'power-field-after');
    assert.equal(formulaTokenTarget(token).sourceId, 'power-field');
  }
});

test('unnamed custom domains do not introduce a synthetic Custom domain keyword', () => {
  const domainTokens = getDomainTokens({ domains: [{ name: 'Custom domain', options: ['Car'], sourceIds: ['field'] }] }, { sources: [{ id: 'field' }] });
  assert.equal(domainTokens.some((token) => token.latex === 'Customdomain'), false);
});

test('logic commands decorate without sources, including inside source/result expressions', () => {
  const logic = { latex: '\\max', kind: 'logic', label: 'Maximum', target: { kind: 'logic', logicId: 'max' } };
  const formula = String.raw`y=\max(x_{Cell_i},x_{Cell})`;
  const semanticTokens = [logic, { latex: 'Cell', kind: 'scale', label: 'Current unit' }, { latex: 'Cell_i', kind: 'scale-other', label: 'Other unit' }];
  for (const tokens of [semanticTokens, [...semanticTokens, { latex: String.raw`\max(x_{Cell_i},x_{Cell})`, kind: 'source', label: 'Source' }]]) {
    const html = render(formula, tokens);
    assert.match(html, /formula-logic-token/);
    assert.match(html, /formula-scale-other-token/);
    assert.match(html, /formula-scale-token/);
  }
  assert.doesNotMatch(decorateFormulaTokens(String.raw`\maximum`, [logic]).decorated, /formula-logic-token/);
});

test('catalog changes invalidate visible rows for scale names and new logic without editing the KPI', () => {
  const config = createBlankConfig();
  assert.equal(kpiCatalogChangeAffectsRow(config, { ...config, logic: [{ id: 'max', latex: '\\max', explanation: '' }] }, 'kpi'), true);
  assert.equal(kpiCatalogChangeAffectsRow(config, { ...config, spatialScaleDefinitions: { ...config.spatialScaleDefinitions } }, 'kpi'), true);
  assert.equal(kpiCatalogChangeAffectsRow(config, { ...config }, 'kpi'), false);
});

const cellIdSource = (latex = 'CellID_{Cell}', bases = ['Cell']) => ({
  latex, indexedScaleBases: bases, kind: 'source', label: 'Cell ID', target: { kind: 'source', sourceId: 'cell-id' }
});

test('cited fields decorate indexed spatial units and preserve their source target', () => {
  for (const index of ['i', '{j,k}', '{i_{j}}', String.raw`\alpha`, String.raw`{\text{other unit}}`, String.raw`{\{i\}}`]) {
    const formula = `CellID_{Cell_${index}}`;
    const result = decorateFormulaTokens(formula, [cellIdSource(), { latex: `Cell_${index}`, kind: 'scale-other', label: 'Other cell' }]);
    assert.match(result.decorated, /formula-source-token/);
    assert.ok(result.decorated.endsWith('}}}'));
    assert.equal(result.tokens.find((token) => token.kind === 'source').target.sourceId, 'cell-id');
    const html = render(formula, [cellIdSource(), { latex: `Cell_${index}`, kind: 'scale-other', label: 'Other cell' }]);
    assert.match(html, /formula-source-token/);
    assert.match(html, /formula-scale-other-token/);
  }
});

test('indexed field references coexist with exact references, qualifiers and multiple scale positions', () => {
  const result = decorateFormulaTokens('CellID_{Cell}+CellID_{Cell_i}+CellID_{Cell_{j,k}|Car}', [cellIdSource()]);
  assert.equal((result.decorated.match(/formula-source-token/g) ?? []).length, 3);
  assert.match(render('Flow_{Cell_i,Link_{j}}', [cellIdSource('Flow_{Cell,Link}', ['Cell', 'Link'])]), /formula-source-token/);
  assert.match(render('CellID_{Cell_i|Car}', [cellIdSource(), ...tokens()]), /formula-dimension-token/);
});

test('indexed source matching uses configured notation and does not broaden unrelated or indexed citations', () => {
  for (const base of ['Zone', String.raw`\mathrm{Zone}`, String.raw`\mathcal{C}`]) {
    assert.match(render(`ID_{${base}_{j}}`, [cellIdSource(`ID_{${base}}`, [base])]), /formula-source-token/);
  }
  for (const formula of ['OtherCellID_{Cell_i}', 'CellID_{Cellular_i}', 'CellID_{Link_i}', 'CellID_{Cell_{i}', 'CellID_{Cell_}', 'CellID_{Cell_i}+x']) {
    const source = formula.endsWith('+x') ? cellIdSource('CellID_{Cell_j}') : cellIdSource();
    assert.doesNotMatch(decorateFormulaTokens(formula, [source]).decorated, /formula-source-token/);
  }
  assert.doesNotMatch(render('CellID_{Cell_i}', [{ ...cellIdSource(), indexedScaleBases: undefined }]), /formula-source-token/);
  // A definition change must invalidate cached membership for the same source/formula.
  assert.doesNotMatch(render('CellID_{Cell_i}', [cellIdSource('CellID_{Cell}', ['Zone'])]), /formula-source-token/);
  assert.match(render('CellID_{Cell_i}', [cellIdSource()]), /formula-source-token/);
});


test('unused sources respect lookup calls, filtered indexed fields and scenario variants', () => {
  const config = createBlankConfig();
  const sources = [
    { id: 'field', type: 'dataField', latex: 'Count_{Cell}', dataSourceId: 'table', fieldId: 'count' },
    { id: 'lookup', type: 'lookup', latex: 'Rate(x)', lookupId: 'rate' },
    { id: 'constant', type: 'variable', latex: 'max', variableId: 'max' },
    { id: 'before', type: 'kpi', latex: 'K_{Before}', kpiId: 'other', scenarioSlot: 0 },
    { id: 'after', type: 'kpi', latex: 'K_{After}', kpiId: 'other', scenarioSlot: 1 },
    { id: 'blank', type: 'custom', name: 'Empty', latex: '' }
  ];
  const kpi = { sources, spatialScales: {}, description: { formulas: [{ items: [
    { formula: String.raw`Count_{Cell_i|Car} + Rate(y) + K_{Before} + \max(x) + maximum` }
  ] }] } };
  assert.deepEqual([...unusedKpiSourceIds(config, kpi)], ['constant', 'after', 'blank']);
  kpi.description.formulas[0].items[0].formula += ' + max + K_{After}';
  assert.deepEqual([...unusedKpiSourceIds(config, kpi)], ['blank']);
  kpi.description.formulas[0].items[0].formula = 'Rate';
  assert.ok(unusedKpiSourceIds(config, kpi).has('lookup'));
});

test('unused sources include aggregation usage, exclude prose, and update when formulas are removed', () => {
  const config = createBlankConfig();
  const kpi = { sources: [{ id: 'custom', type: 'custom', name: 'Input', latex: 'x' }],
    description: { formulaComment: 'x', formulas: [{ items: [{ formula: '', generalExplanation: 'x', terms: [{ term: 'x' }] }] }] },
    spatialScales: { city: { isBasicUnit: false, formula: 'x + 1' } }
  };
  assert.equal(unusedKpiSourceIds(config, kpi).size, 0);
  const withAreaOperator = { ...kpi, spatialScales: { city: { ...kpi.spatialScales.city, areaTransfer: { operator: 'L2Z_QUANTITY' } } } };
  assert.deepEqual([...unusedKpiSourceIds(config, withAreaOperator)], ['custom']);
  kpi.spatialScales.city.formula = '';
  assert.deepEqual([...unusedKpiSourceIds(config, kpi)], ['custom']);
});

test('raw and conflated link symbols share field highlighting and count as usage in post-transfer equations', () => {
  const config = createBlankConfig();
  config.dataSources = [{ id: 't', name: 'Roads', spatialUnit: 'Link', linkNetwork: 'TMC', fieldGroups: [],
    fields: [{ id: 'f', name: 'Flow', dataType: 'number', status: 'Ready', meaning: '', details: '', options: [], preferredLatex: '', valueUnit: '', preprocessingNeeded: false }] }];
  const field = { id: 's', type: 'dataField', dataSourceId: 't', fieldId: 'f', latex: 'f',
    transfer: { targetNetwork: 'Rhino', operator: 'L2L_QUANTITY', resultLatex: 'g' } };
  const semantic = sourceFormulaTokens(config, field);
  assert.deepEqual(Array.from(semantic, (token: any) => [token.latex, token.kind, token.target.sourceId]), [['f', 'source', 's'], ['g', 'source', 's']]);
  assert.match(semantic[1].label, /Conflated · Rhino Link/);
  assert.equal((decorateFormulaTokens('f+g', semantic).decorated.match(/formula-source-token/g) ?? []).length, 2);
  const kpi = { sources: [field], description: { formulas: [] }, spatialScales: {}, displayTransfer: { postExpression: 'other + g' } };
  assert.equal(unusedKpiSourceIds(config, kpi).size, 0);
  kpi.displayTransfer.postExpression = '';
  assert.deepEqual([...unusedKpiSourceIds(config, kpi)], ['s']);
  assert.equal(unusedKpiSourceIds(config, { ...kpi, displayTransfer: { inputLatex: 'g' } }).size, 0);
  assert.equal(unusedKpiSourceIds(config, { ...kpi, spatialScales: { region: { areaTransfer: { inputLatex: 'f' } } } }).size, 0);
  assert.deepEqual([...unusedKpiSourceIds(config, { ...kpi, displayTransfer: { inputLatex: 'unavailable' } })], ['s']);
});

test('a custom source used only in a filter counts as used, except inside SQL string literals', () => {
  const config = createBlankConfig();
  const filter = { syntax: 'sql', fields: [], expression: 'year IN WindowYears' };
  const kpi = { sources: [{ id: 'window', type: 'custom', name: 'Window Years', latex: 'WindowYears' }],
    description: { formulas: [] }, spatialScales: {}, displayTransfer: { filter } };
  assert.equal(unusedKpiSourceIds(config, kpi).size, 0);
  filter.expression = "year = 'WindowYears'";
  assert.ok(unusedKpiSourceIds(config, kpi).has('window'));
});
