import assert from 'node:assert/strict';
import test from 'node:test';
import { createBlankConfig, createBlankKpi, repairConfig, prepareForExport, kpiPoolConfigSchema, reconcileFieldSources } from '../src/configSchema.ts';
import { mergeConcurrentConfig } from '../src/configMerge.ts';
import { moveTableField, separatedTransferFields } from '../src/tableFieldMove.ts';
import { linkConfigurationIssue } from '../src/linkConfigurationIssue.ts';
import { fieldInputConfig, reconcileLinkTransfers, sourceTransferCall } from '../src/linkTransfers.ts';
import { fieldSourceRows } from '../src/fieldSourceSummary.ts';
import { traceKpiSupport } from '../src/kpiSupport.ts';
import { buildSystematicJsonExport } from '../src/systematicJsonExport.ts';
import { CURRENT_SCHEMA_VERSION, type DataSource, type DataSourceField, type KpiDataFieldSource, type KpiFormulaItem } from '../src/types.ts';

const field = (id: string): DataSourceField => ({ id, name: id, status: 'Ready', meaning: '', details: '', preprocessingNeeded: false, preferredLatex: '', dataType: 'number', valueUnit: '', options: [] });
const formula: KpiFormulaItem = { tag: 'Adjusted', formula: 'y = x + c', leftExpression: 'y', rightExpression: 'x + c', generalExplanation: 'Adjust the observation', terms: [{ term: 'c', explanation: 'Calibration' }] };
const fixture = () => {
  const config = createBlankConfig();
  const table: DataSource = { id: 'table', name: 'Observations', description: 'Observed values', spatialUnit: 'Link', fieldGroups: [], fields: [field('raw'), { ...field('processed'), sources: [
    { id: 'input', type: 'dataField', dataSourceId: 'table', fieldId: 'raw', latex: 'x' },
    { id: 'constant', type: 'variable', variableId: 'offset', latex: 'c' },
    { id: 'lookup', type: 'lookup', lookupId: 'lookup', latex: 'f(x)' },
    { id: 'custom', type: 'custom', name: 'Custom input', latex: 'z' }
  ], formulas: [structuredClone(formula)] }] };
  config.dataSources = [table, { id: 'target', name: 'Target', spatialUnit: 'Link', fields: [], fieldGroups: [] }];
  config.dataSourceGroups = [{ id: 'group', name: 'Traffic', description: 'Traffic observations', itemIds: ['table'], position: 0 }];
  config.variables = [{ id: 'offset', name: 'Offset', explanation: '', defaultValue: '1', unit: '' }];
  config.lookups = [{ id: 'lookup', outputName: 'Adjustment', outputExplanation: '', outputValueType: 'number', outputOptions: [], text: '', inputs: [] }];
  config.kpis = [createBlankKpi()];
  return config;
};

test('v39 migration preserves field setup and existing KPI formulae', () => {
  const original = fixture();
  delete original.dataSources[0].description;
  delete original.dataSourceGroups[0].description;
  delete original.dataSources[0].fields[1].sources;
  delete original.dataSources[0].fields[1].formulas;
  original.dataSources[0].fields[1].details = 'Keep these notes';
  const result = repairConfig({ ...original, schemaVersion: 39 });
  assert.equal(result.config.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(result.config.dataSources[0].fields[1].details, 'Keep these notes');
  assert.deepEqual(result.config.dataSources[0].fields[1].sources, []);
  assert.deepEqual(result.config.dataSources[0].fields[1].formulas, []);
  assert.deepEqual(result.config.kpis, original.kpis);
  assert.ok(kpiPoolConfigSchema.safeParse(result.config).success);
  assert.equal(repairConfig(result.config).config, result.config);
});

test('descriptions, all allowed sources, and flat formulae survive repair and export', () => {
  const original = fixture();
  const migrated = repairConfig({ ...original, schemaVersion: 39 }).config;
  const roundTrip = repairConfig(JSON.parse(JSON.stringify(prepareForExport(migrated)))).config;
  assert.equal(roundTrip.dataSources[0].description, original.dataSources[0].description);
  assert.equal(roundTrip.dataSourceGroups[0].description, original.dataSourceGroups[0].description);
  assert.deepEqual(roundTrip.dataSources[0].fields[1].sources, original.dataSources[0].fields[1].sources);
  assert.deepEqual(roundTrip.dataSources[0].fields[1].formulas, [formula]);
  assert.ok(kpiPoolConfigSchema.safeParse(roundTrip).success);
});

test('rejects KPI, self, duplicate and missing field inputs without losing formula text', () => {
  const original = fixture();
  const raw = JSON.parse(JSON.stringify(original));
  raw.dataSources[0].fields[1].sources.push(
    { id: 'kpi', type: 'kpi', kpiId: original.kpis[0].id, latex: 'K' },
    { id: 'self', type: 'dataField', dataSourceId: 'table', fieldId: 'processed', latex: 'y' },
    { id: 'missing', type: 'dataField', dataSourceId: 'table', fieldId: 'gone', latex: 'missing' },
    { id: 'duplicate', type: 'variable', variableId: 'offset', latex: 'd' }
  );
  assert.equal(kpiPoolConfigSchema.safeParse(raw).success, false);
  const repaired = repairConfig(raw);
  assert.deepEqual(repaired.config.dataSources[0].fields[1].sources, original.dataSources[0].fields[1].sources);
  assert.deepEqual(repaired.config.dataSources[0].fields[1].formulas, [formula]);
  assert.ok(repaired.warnings.length > 0);
});

test('moves referenced and processing fields while preserving formulae and dependencies', () => {
  const original = fixture();
  const result = moveTableField(original, 'table', 'raw', 'target');
  assert.equal(result.moved, true);
  assert.deepEqual(result.config.dataSources[0].fields[0].sources?.[0], { id: 'input', type: 'dataField', dataSourceId: 'target', fieldId: 'raw', latex: 'x' });
  assert.deepEqual(result.config.dataSources[0].fields[0].formulas, [formula]);
  const movedProcessing = moveTableField(result.config, 'table', 'processed', 'target');
  assert.deepEqual(movedProcessing.config.dataSources[1].fields[1].formulas, [formula]);
  assert.equal(reconcileFieldSources(movedProcessing.config), movedProcessing.config.dataSources);
});

test('deleted library inputs are cleared but formulae survive', () => {
  const config = fixture();
  config.variables = [];
  config.lookups = [];
  config.dataSources[0].fields = config.dataSources[0].fields.slice(1);
  const tables = reconcileFieldSources(config);
  assert.deepEqual(tables[0].fields[0].sources?.map((source) => source.type), ['custom']);
  assert.deepEqual(tables[0].fields[0].formulas, [formula]);
});

test('hosted merge preserves field processing and table descriptions', () => {
  const base = fixture();
  const incoming = structuredClone(base);
  incoming.dataSources[0].description = 'Edited description';
  incoming.dataSources[0].fields[1].formulas = [];
  const remote = structuredClone(base);
  remote.title = 'Remote title';
  const merged = mergeConcurrentConfig(remote, base, incoming);
  assert.equal(merged.title, 'Remote title');
  assert.equal(merged.dataSources[0].description, 'Edited description');
  assert.deepEqual(merged.dataSources[0].fields[1].formulas, []);
});

const ref = (dataSourceId: string, fieldId: string) => ({ type: 'dataField' as const, dataSourceId, fieldId });
function processingFixture() {
  const config = fixture();
  const [owner, input] = config.dataSources;
  owner.linkNetwork = 'TDM';
  input.linkNetwork = 'Rhino';
  input.fields.push(field('value'), field('volume'), field('year'), { ...field('mode'), dataType: 'enum', options: ['Bus', 'Car'] });
  config.dataSources.push({ ...input, id: 'other', fields: [] });
  const processed = owner.fields[1];
  const citation: KpiDataFieldSource = { ...ref(input.id, 'value'), id: 'input', latex: 'x',
    transfer: {
      targetNetwork: 'TDM', operator: 'L2L_QUANTITY', resultLatex: 'x_T', valueLengthProp: false,
      weight: ref(input.id, 'volume'), targetWeights: ref(owner.id, 'raw'), by: [ref(input.id, 'mode')],
      filter: { syntax: 'sql', fields: [{ field: ref(input.id, 'year'), alias: 'y' }], expression: 'y >= 2020' }
    } };
  processed.sources = [citation];
  processed.formulas = [{ ...formula, formula: 'y = x_T', rightExpression: 'x_T' }];
  config.kpis[0].sources = [{ ...ref(owner.id, processed.id), id: 'derived', latex: 'y' }];
  return { config, owner, processed, citation, input };
}

test('field conflations preserve arguments, symbols, groups and indirect KPI dependencies through save and reload', () => {
  const { config, processed, citation } = processingFixture();
  assert.equal(linkConfigurationIssue(config), undefined);
  for (const status of ['Ready', 'invalid']) {
    const saved = JSON.parse(JSON.stringify(prepareForExport(config)));
    saved.dataSources[0].fields[1].status = status;
    const restored = repairConfig(saved).config;
    const field = restored.dataSources[0].fields[1];
    assert.deepEqual(field.sources, [citation]);
    assert.deepEqual(field.formulas, processed.formulas);
    assert.equal(reconcileLinkTransfers(restored), restored);
    assert.equal(fieldSourceRows(restored, field)[0].fields[0].transfer?.operator.id, 'L2L_QUANTITY');
    const report = buildSystematicJsonExport(restored, restored.kpis);
    const exported = report['Data Sources'][0].fields[1].sources![0];
    assert.equal(exported.type, 'dataField');
    const call = sourceTransferCall(restored, citation);
    assert.equal(call?.value_length_prop, false);
    assert.deepEqual(exported.transfer, {
      ...citation.transfer, call,
      symbols: { original: { network: 'Rhino', latex: 'x' }, conflated: { network: 'TDM', latex: 'x_T' } },
      resultDimensions: [{ id: 'mode', name: 'mode', options: ['Bus', 'Car'] }]
    });
    for (const dependency of [citation, citation.transfer!.weight!, citation.transfer!.targetWeights!,
      citation.transfer!.by![0], citation.transfer!.filter!.fields[0].field]) {
      if (dependency.type === 'dataField') assert.equal(traceKpiSupport(restored, dependency)[0].indirect?.[1].label, 'processed');
    }
  }
});

test('field processing blocks self-weights and preserves incomplete transfer choices for repair', () => {
  const { config, processed, citation, owner } = processingFixture();
  const available = fieldInputConfig(config, owner, processed.id);
  assert.deepEqual(available.dataSources[0].fields.map(f => f.id), ['raw']);
  citation.transfer!.targetWeights = ref(owner.id, processed.id);
  assert.match(linkConfigurationIssue(config)!, /Observations.*processed.*share weight/);
  const repaired = reconcileLinkTransfers(config);
  const source = repaired.dataSources[0].fields[1].sources![0] as KpiDataFieldSource;
  assert.equal(source.transfer?.targetWeights, null);
  assert.equal(sourceTransferCall(repaired, source), undefined);
  assert.equal(source.transfer?.resultLatex, 'x_T');
  assert.deepEqual(repaired.dataSources[0].fields[1].formulas, processed.formulas);
});

test('processing weights follow field moves and separated point filter and By choices stay visible', () => {
  const { config, citation, input } = processingFixture();
  const moved = moveTableField(config, input.id, 'volume', 'other').config;
  const first = moved.dataSources[0].fields[1].sources![0] as KpiDataFieldSource;
  assert.deepEqual(first.transfer?.weight, ref('other', 'volume'));
  assert.equal(linkConfigurationIssue(moved), undefined);
  for (const table of config.dataSources.slice(1)) {
    table.spatialUnit = 'Point';
    delete table.linkNetwork;
  }
  citation.transfer!.operator = 'P2L_COUNT';
  assert.deepEqual(separatedTransferFields(config, input.id, 'value'), { grouping: 1, conditions: 1, pointHints: 0 });
  const next = moveTableField(config, input.id, 'value', 'other').config;
  const source = next.dataSources[0].fields[1].sources![0] as KpiDataFieldSource;
  assert.equal(source.dataSourceId, 'other');
  assert.deepEqual(source.transfer?.by, [ref('other', '')]);
  assert.deepEqual(source.transfer?.filter?.fields[0].field, ref('other', ''));
  assert.equal(source.transfer?.filter?.expression, 'y >= 2020');
  assert.match(linkConfigurationIssue(next)!, /processed.*filter/);
});

test('future schemas still fail closed', () => {
  assert.throws(() => repairConfig({ ...fixture(), schemaVersion: CURRENT_SCHEMA_VERSION + 1 }), /newer than/);
});
