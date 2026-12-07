import assert from 'node:assert/strict';
import test from 'node:test';
import { createBlankConfig, createBlankKpi, prepareForExport, repairConfig } from '../src/configSchema.ts';
import { applyConfigDeletions, mergeConcurrentConfig } from '../src/configMerge.ts';
import { linkConfigurationIssue } from '../src/linkConfigurationIssue.ts';
import {
  createTransferCall, displayTransferCall, displayTransferIssue, reconcileLinkTransfers, sourceSpatialLabel, sourceTransferCall, sourceTransferIssue, transferOperators
} from '../src/linkTransfers.ts';
import type { DataSource, DataSourceField, KpiDataFieldSource, LinkTransfer } from '../src/types.ts';

const field = (id: string): DataSourceField => ({
  id, name: id, status: 'Ready', meaning: '', details: '', preprocessingNeeded: false,
  preferredLatex: '', dataType: 'number', valueUnit: '', options: []
});
const table = (id: string, spatialUnit: string, linkNetwork?: DataSource['linkNetwork']): DataSource => ({
  id, name: id, category: 'Preprocessed Constants', spatialUnit, ...(linkNetwork ? { linkNetwork } : {}),
  fields: [field('v'), field('w')], fieldGroups: []
});
const citation = (table: DataSource, transfer?: LinkTransfer): KpiDataFieldSource => ({
  id: table.id + '-value', type: 'dataField', dataSourceId: table.id, fieldId: 'v', latex: 'v',
  ...(transfer ? { transfer } : {})
});
const fixture = () => {
  const config = createBlankConfig();
  const kpi = createBlankKpi();
  kpi.spatialScales.link = { ...kpi.spatialScales.link, applicable: true, isBasicUnit: true };
  kpi.linkNetwork = 'Rhino';
  const value = table('volumes', 'Link', 'Rhino');
  config.kpis = [kpi];
  config.dataSources = [value, table('counts', 'Point'), table('attributes', 'Link', 'Rhino'), table('speeds', 'Link', 'TMC')];
  return { config, kpi, value };
};

test('the deck catalog has all 28 endpoints and ordered layer, value, and weight parameters', () => {
  const common = ['SUM', 'AVG', 'MIN', 'MAX', 'CAT', 'SUMW', 'AVGW', 'CATW'];
  for (const group of ['P2L', 'L2L', 'L2A'] as const) {
    const operators = transferOperators.filter(operator => operator.group === group);
    const expected = group === 'P2L' ? common : [...common, 'INVAVG', 'INVAVGW'];
    assert.deepEqual(operators.map(op => op.id).sort(), expected.map(stat => group + '_' + stat).sort());
    for (const op of operators) {
      assert.equal(op.requiresWeight, op.id.endsWith('W'));
      assert.deepEqual(op.parameters, [group === 'L2A' ? 'A' : 'T', group === 'P2L' ? 'P' : 'S', 'V', ...(op.requiresWeight ? ['W'] : [])]);
    }
  }
});

test('link-to-area endpoints bind an area identifier and use the same weight rules as the network editors', () => {
  const value = { type: 'dataField' as const, dataSourceId: 'rhino-traffic', fieldId: 'speed' };
  const weight = { ...value, fieldId: 'volumes' };
  assert.equal(createTransferCall('L2A_AVGW', 'counties', 'Rhino', value), undefined);
  assert.deepEqual(createTransferCall('L2A_AVGW', 'counties', 'Rhino', value, weight)?.arguments, ['counties', 'Rhino', value, weight]);
  assert.deepEqual(createTransferCall('L2A_MIN', 'counties', 'Rhino', value)?.arguments, ['counties', 'Rhino', value]);
});

test('legacy Link basic units and tables migrate to TDM, including renamed scales, with OSM display still empty', () => {
  const { config, kpi, value } = fixture();
  config.spatialScaleDefinitions.link.name = 'Road segment';
  value.spatialUnit = 'Road segment';
  delete value.linkNetwork;
  delete kpi.linkNetwork;
  const old = { ...config, schemaVersion: 58 };
  const migrated = repairConfig(old).config;
  assert.equal(migrated.dataSources[0].linkNetwork, 'TDM');
  assert.equal(migrated.dataSources[1].linkNetwork, undefined);
  assert.equal(migrated.kpis[0].linkNetwork, 'TDM');
  assert.equal(migrated.kpis[0].displayTransfer, undefined);
  assert.equal(migrated.kpis[0].legacyOsmTransferPending, true);
  const restored = repairConfig(JSON.parse(JSON.stringify(prepareForExport(migrated)))).config;
  assert.equal(restored.kpis[0].legacyOsmTransferPending, true);
  assert.equal(repairConfig(migrated).config, migrated);
  const fresh = repairConfig(config).config;
  assert.equal(fresh.kpis[0].legacyOsmTransferPending, undefined);
  assert.equal(fresh.kpis[0].linkNetwork, undefined);
  assert.equal(fresh.dataSources[0].linkNetwork, undefined);
  const configured = { ...migrated, kpis: [{ ...migrated.kpis[0], displayTransfer: { targetNetwork: 'OSM' as const } }] };
  assert.equal(reconcileLinkTransfers(configured).kpis[0].legacyOsmTransferPending, undefined);
});

test('upgrading a valid v58 library preserves fields and formulae exactly as authored', () => {
  const { config, kpi, value } = fixture();
  const previous = repairConfig(config).config;
  const oldTable = previous.dataSources.find(table => table.id === value.id)!;
  delete oldTable.fields[0].potentiallyUnavailable;
  delete oldTable.fields[0].sources;
  delete oldTable.fields[0].formulas;
  delete oldTable.linkNetwork;
  delete previous.kpis[0].linkNetwork;
  const migrated = repairConfig({ ...previous, schemaVersion: 58 }).config;
  assert.deepEqual(migrated.dataSources.find(table => table.id === value.id)!.fields, oldTable.fields);
  assert.deepEqual(migrated.kpis[0].description, kpi.description);
  assert.equal(migrated.kpis[0].lastModified, kpi.lastModified);
});

test('a source becomes a target-network value only after its operator and weight are complete', () => {
  const { config, kpi, value } = fixture();
  const transfer: LinkTransfer = { targetNetwork: 'TDM', operator: 'L2L_AVGW' };
  const src = citation(value, transfer);
  assert.equal(sourceSpatialLabel(config, value, transfer), 'Rhino Link');
  assert.match(sourceTransferIssue(config, src)!, /weight/);
  assert.equal(sourceTransferCall(config, src), undefined);
  transfer.weight = { type: 'dataField', dataSourceId: 'attributes', fieldId: 'w' };
  assert.match(sourceTransferIssue(config, src)!, /source table/);
  transfer.weight.dataSourceId = value.id;
  assert.equal(sourceTransferIssue(config, src), undefined);
  assert.deepEqual(sourceTransferCall(config, src), {
    operator: 'L2L_AVGW', arguments: ['TDM', 'Rhino', { type: 'dataField', dataSourceId: value.id, fieldId: 'v' }, transfer.weight]
  });
  assert.equal(sourceSpatialLabel(config, value, transfer), 'Rhino Link conflated to TDM Link');
  const point = citation(config.dataSources[1], { targetNetwork: 'OSM', operator: 'P2L_CAT' });
  assert.deepEqual(sourceTransferCall(config, point)?.arguments, ['OSM', 'counts', { type: 'dataField', dataSourceId: 'counts', fieldId: 'v' }]);
  assert.equal(sourceSpatialLabel(config, config.dataSources[1], point.transfer), 'Point conflated to OSM Link');
  kpi.sources = [src, point];
  const roundTrip = repairConfig(JSON.parse(JSON.stringify(prepareForExport(config)))).config;
  assert.deepEqual(roundTrip.kpis[0].sources, [src, point]);
});

test('display weights are KPI equation outputs or fields from a matching link network', () => {
  const { config, kpi } = fixture();
  assert.match(displayTransferIssue(config, kpi)!, /OSM/);
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_AVGW', weight: { type: 'dataField', dataSourceId: 'speeds', fieldId: 'w' } };
  assert.match(displayTransferIssue(config, kpi)!, /Rhino/);
  kpi.displayTransfer.weight = { type: 'dataField', dataSourceId: 'attributes', fieldId: 'w' };
  assert.equal(displayTransferIssue(config, kpi), undefined);
  kpi.description.formulas = [{ name: 'Weights', items: [{
    tag: '', leftExpression: 'W_{Link}', rightExpression: 'x', formula: 'W_{Link} = x', generalExplanation: '', terms: []
  }] }];
  kpi.displayTransfer.weight = { type: 'equation', leftExpression: 'W_{Link}' };
  assert.equal(displayTransferIssue(config, kpi), undefined);
  assert.deepEqual(displayTransferCall(config, kpi)?.arguments, ['OSM', 'Rhino', { type: 'kpiResult', kpiId: kpi.id }, kpi.displayTransfer.weight]);
  const roundTrip = repairConfig(JSON.parse(JSON.stringify(prepareForExport(config)))).config;
  assert.deepEqual(roundTrip.kpis[0].displayTransfer, kpi.displayTransfer);
  kpi.description.formulas = [];
  assert.equal(reconcileLinkTransfers(config).kpis[0].displayTransfer?.weight, undefined);
  kpi.linkNetwork = 'OSM';
  assert.equal(displayTransferIssue(config, kpi), undefined);
  assert.equal(reconcileLinkTransfers(config).kpis[0].displayTransfer, undefined);
});

test('table deletions and concurrent edits retain the weighted operator and remove stale W references', () => {
  const { config, kpi, value } = fixture();
  kpi.sources = [citation(value, { targetNetwork: 'TMC', operator: 'L2L_CATW', weight: { type: 'dataField', dataSourceId: value.id, fieldId: 'w' } })];
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_AVGW', weight: { type: 'dataField', dataSourceId: 'attributes', fieldId: 'w' } };
  const deleted = applyConfigDeletions(config, { dataSourceIds: ['attributes'], kpiIds: [], lookupIds: [], relationIds: [] });
  assert.deepEqual(deleted.kpis[0].displayTransfer, { targetNetwork: 'OSM', operator: 'L2L_AVGW' });
  const local = structuredClone(config);
  local.dataSources[0].fields.pop();
  const merged = mergeConcurrentConfig(config, config, local);
  assert.deepEqual((merged.kpis[0].sources[0] as KpiDataFieldSource).transfer, { targetNetwork: 'TMC', operator: 'L2L_CATW' });
  assert.deepEqual(merged.kpis[0].displayTransfer, kpi.displayTransfer);
});

test('library writes enforce new link choices and allow a migrated KPI to retain its empty display transfer', () => {
  const { config, kpi, value } = fixture();
  const migrated = repairConfig({ ...config, schemaVersion: 58 }).config;
  assert.equal(linkConfigurationIssue(migrated), undefined);
  assert.match(linkConfigurationIssue(config)!, /OSM/);
  delete kpi.linkNetwork;
  assert.match(linkConfigurationIssue(config)!, /basic link network/);
  kpi.linkNetwork = 'Rhino';
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_AVGW' };
  assert.match(linkConfigurationIssue(config)!, /weight/);
  kpi.displayTransfer.weight = { type: 'dataField', dataSourceId: value.id, fieldId: 'w' };
  assert.equal(linkConfigurationIssue(config), undefined);
  kpi.sources = [citation(value, { targetNetwork: 'OSM' })];
  assert.match(linkConfigurationIssue(config)!, /source.*operator/);
  kpi.sources = [];
  delete kpi.displayTransfer;
  kpi.linkNetwork = 'OSM';
  assert.equal(linkConfigurationIssue(config), undefined);
  delete value.linkNetwork;
  assert.match(linkConfigurationIssue(config)!, /link network for table/);
});
