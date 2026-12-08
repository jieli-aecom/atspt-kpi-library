import assert from 'node:assert/strict';
import test from 'node:test';
import { createBlankConfig, createBlankKpi, prepareForExport, repairConfig } from '../src/configSchema.ts';
import { applyConfigDeletions, mergeConcurrentConfig } from '../src/configMerge.ts';
import { linkConfigurationIssue } from '../src/linkConfigurationIssue.ts';
import {
  areaTransferCall, areaTransferIssue, basicLinkNetworks, createTransferCall, displayTransferCall, displayTransferIssue, reconcileLinkTransfers,
  resultTransferNetwork, sourceSpatialLabel, sourceTransferCall, sourceTransferIssue, supportsAreaTransfer, transferOperators, withBasicLinkNetworks
} from '../src/linkTransfers.ts';
import type { DataSource, DataSourceField, KpiDataFieldSource, LinkTransfer } from '../src/types.ts';
import { CURRENT_SCHEMA_VERSION, linkNetworks, spatialScaleKeys } from '../src/types.ts';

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

test('schema 59 upgrades without changing typed networks, configured OSM transfers, or saved equations', () => {
  const { config, kpi } = fixture();
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_MAX' };
  kpi.spatialScales.taz = { ...kpi.spatialScales.taz, applicable: true, formula: 'y', rightExpression: 'y' };
  const previous = { ...repairConfig(config).config, schemaVersion: 59 };
  const upgraded = repairConfig(previous).config;
  assert.deepEqual(upgraded, { ...previous, schemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(upgraded.kpis[0].linkNetwork, 'Rhino');
  assert.equal(upgraded.kpis[0].spatialScales.taz.areaTransfer, undefined);
  assert.equal(upgraded.kpis[0].legacyOsmTransferPending, undefined);
});

test('v60 singleton KPIs retain implicit result sources while multi-network selections normalize on reload', () => {
  const { config, kpi } = fixture();
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_SUM' };
  const previous = { ...repairConfig(config).config, schemaVersion: 60 };
  const migrated = repairConfig(previous).config;
  assert.deepEqual(migrated, { ...previous, schemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(resultTransferNetwork(migrated.kpis[0], migrated.kpis[0].displayTransfer), 'Rhino');
  assert.deepEqual(displayTransferCall(migrated, migrated.kpis[0])?.arguments.slice(0, 2), ['OSM', 'Rhino']);
  const raw = { ...kpi, linkNetwork: 'OSM', linkNetworks: ['Rhino', 'TDM', 'Rhino', 'invalid'] };
  const repaired = repairConfig({ ...config, kpis: [raw] }).config;
  assert.deepEqual(repaired.kpis[0].linkNetworks, ['TDM', 'Rhino']);
  assert.equal(repaired.kpis[0].linkNetwork, undefined);
  assert.equal(resultTransferNetwork(repaired.kpis[0], repaired.kpis[0].displayTransfer), undefined);
  assert.equal(displayTransferCall(repaired, repaired.kpis[0]), undefined);
  const only = repairConfig({ ...config, kpis: [{ ...kpi, linkNetworks: ['TMC', 'TMC'] }] }).config.kpis[0];
  assert.equal(only.linkNetwork, 'TMC');
  assert.equal(only.linkNetworks, undefined);
  const empty = repairConfig({ ...config, kpis: [{ ...kpi, linkNetworks: [] }] }).config.kpis[0];
  assert.deepEqual(basicLinkNetworks(empty), []);
  assert.equal(empty.displayTransfer, undefined);
});

test('adding basic networks retains calls, removing a bound source requires a fresh operator, and OSM keeps area aggregation', () => {
  const { config, kpi } = fixture();
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_AVGW', weight: { type: 'dataField', dataSourceId: 'volumes', fieldId: 'w' } };
  kpi.spatialScales.taz.applicable = true;
  kpi.spatialScales.taz.areaTransfer = { operator: 'L2A_SUMW', weight: kpi.displayTransfer.weight };
  const multi = withBasicLinkNetworks(kpi, ['Rhino', 'TMC', 'Rhino']);
  assert.deepEqual(basicLinkNetworks(multi), ['TMC', 'Rhino']);
  assert.deepEqual(multi.displayTransfer, { ...kpi.displayTransfer, sourceNetwork: 'Rhino' });
  assert.equal(multi.spatialScales.taz.areaTransfer?.sourceNetwork, 'Rhino');
  assert.equal(displayTransferCall(config, multi)?.arguments[1], 'Rhino');
  assert.equal(areaTransferCall(config, multi, 'taz')?.arguments[1], 'Rhino');
  assert.equal(withBasicLinkNetworks(multi, ['Rhino', 'TMC']), multi);
  const other = withBasicLinkNetworks(multi, ['TMC']);
  assert.equal(other.linkNetworks, undefined);
  assert.equal(other.linkNetwork, 'TMC');
  assert.deepEqual(other.displayTransfer, { targetNetwork: 'OSM' });
  assert.deepEqual(other.spatialScales.taz.areaTransfer, {});
  assert.equal(displayTransferCall(config, other), undefined);
  assert.equal(areaTransferCall(config, other, 'taz'), undefined);
  const osm = withBasicLinkNetworks(multi, ['OSM', 'Rhino']);
  assert.equal(osm.displayTransfer, undefined);
  assert.equal(displayTransferIssue(config, osm), undefined);
  assert.equal(areaTransferCall(config, osm, 'taz')?.arguments[1], 'Rhino');
  const none = withBasicLinkNetworks(osm, []);
  assert.deepEqual(basicLinkNetworks(none), []);
  assert.equal(none.spatialScales.taz.areaTransfer, undefined);
  const legacy = { ...kpi, linkNetwork: 'TDM' as const, legacyOsmTransferPending: true as const, displayTransfer: undefined };
  assert.equal(withBasicLinkNetworks(legacy, ['TDM']).legacyOsmTransferPending, true);
  assert.equal(withBasicLinkNetworks(legacy, ['TDM', 'TMC']).legacyOsmTransferPending, undefined);
});

test('multi-network display and area operators each bind one chosen result network and validate W against it', () => {
  const { config, kpi } = fixture();
  const multi = withBasicLinkNetworks(kpi, ['TMC', 'Rhino']);
  config.kpis = [multi];
  multi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_AVGW' };
  multi.spatialScales.region.applicable = true;
  const settings = multi.spatialScales.region;
  settings.areaTransfer = { operator: 'L2A_AVGW' };
  assert.match(displayTransferIssue(config, multi)!, /source network/);
  assert.match(areaTransferIssue(config, multi, 'region')!, /source network/);
  multi.displayTransfer.sourceNetwork = 'TMC';
  multi.displayTransfer.weight = { type: 'dataField', dataSourceId: 'volumes', fieldId: 'w' };
  settings.areaTransfer.sourceNetwork = 'Rhino';
  settings.areaTransfer.weight = { type: 'dataField', dataSourceId: 'speeds', fieldId: 'w' };
  assert.match(displayTransferIssue(config, multi)!, /TMC/);
  assert.match(areaTransferIssue(config, multi, 'region')!, /Rhino/);
  multi.displayTransfer.weight.dataSourceId = 'speeds';
  settings.areaTransfer.weight.dataSourceId = 'volumes';
  assert.equal(linkConfigurationIssue(config), undefined);
  const reload = repairConfig(JSON.parse(JSON.stringify(prepareForExport(config)))).config;
  const saved = reload.kpis[0];
  assert.deepEqual(displayTransferCall(reload, saved)?.arguments, ['OSM', 'TMC', { type: 'kpiResult', kpiId: kpi.id }, multi.displayTransfer.weight]);
  assert.deepEqual(areaTransferCall(reload, saved, 'region')?.arguments, ['region', 'Rhino', { type: 'kpiResult', kpiId: kpi.id }, settings.areaTransfer.weight]);
  const changed = { ...saved, linkNetworks: undefined, linkNetwork: 'Rhino' as const };
  assert.equal(resultTransferNetwork(changed, changed.displayTransfer), undefined);
  const fixed = reconcileLinkTransfers({ ...reload, kpis: [changed] }).kpis[0];
  assert.deepEqual(fixed.displayTransfer, { targetNetwork: 'OSM' });
  assert.deepEqual(fixed.spatialScales.region.areaTransfer, settings.areaTransfer);
});

test('each eligible area scale binds its own stable target and calculated link value on all four networks', () => {
  const { config, kpi } = fixture();
  config.spatialScaleDefinitions.taz.name = 'Travel zones';
  for (const network of linkNetworks) {
    kpi.linkNetwork = network;
    for (const scale of spatialScaleKeys) {
      const settings = kpi.spatialScales[scale];
      settings.applicable = true;
      assert.equal(supportsAreaTransfer(kpi, scale), scale !== 'link');
      if (scale === 'link') continue;
      settings.areaTransfer = { operator: 'L2A_MIN' };
      assert.equal(areaTransferIssue(config, kpi, scale), undefined);
      assert.deepEqual(areaTransferCall(config, kpi, scale), {
        operator: 'L2A_MIN', arguments: [scale, network, { type: 'kpiResult', kpiId: kpi.id }]
      });
      settings.isBasicUnit = true;
      assert.equal(supportsAreaTransfer(kpi, scale), false);
      assert.equal(areaTransferCall(config, kpi, scale), undefined);
      settings.isBasicUnit = false;
    }
  }
  delete kpi.linkNetwork;
  assert.equal(supportsAreaTransfer(kpi, 'taz'), false);
  kpi.linkNetwork = 'TMC';
  kpi.spatialScales.link.isBasicUnit = false;
  assert.equal(supportsAreaTransfer(kpi, 'taz'), false);
});

test('area aggregation saves a weighted transfer alongside its equation and validates both field and equation weights', () => {
  const { config, kpi } = fixture();
  const settings = kpi.spatialScales.region;
  settings.applicable = true;
  settings.formula = settings.rightExpression = 'original';
  settings.aggregationMethod = 'Original method';
  const original = { ...settings };
  settings.areaTransfer = { operator: 'L2A_AVGW', weight: { type: 'dataField', dataSourceId: 'speeds', fieldId: 'w' } };
  assert.match(areaTransferIssue(config, kpi, 'region')!, /weight from a Rhino/);
  const repaired = reconcileLinkTransfers(config).kpis[0].spatialScales.region;
  assert.deepEqual(repaired.areaTransfer, { operator: 'L2A_AVGW' });
  assert.equal(repaired.formula, original.formula);
  settings.areaTransfer.weight.dataSourceId = 'attributes';
  assert.deepEqual(areaTransferCall(config, kpi, 'region')?.arguments[3], settings.areaTransfer.weight);
  const weight = { type: 'equation' as const, leftExpression: 'W_{Link}' };
  settings.areaTransfer.weight = weight;
  assert.match(areaTransferIssue(config, kpi, 'region')!, /weight/);
  kpi.description.formulas = [{ name: 'Weights', items: [{
    tag: '', leftExpression: weight.leftExpression, rightExpression: '1', formula: weight.leftExpression + '=1', generalExplanation: '', terms: []
  }] }];
  assert.deepEqual(areaTransferCall(config, kpi, 'region')?.arguments, ['region', 'Rhino', { type: 'kpiResult', kpiId: kpi.id }, weight]);
  const restored = repairConfig(JSON.parse(JSON.stringify(prepareForExport(config)))).config;
  const region = restored.kpis[0].spatialScales.region;
  assert.deepEqual(region, settings);
  delete region.areaTransfer;
  assert.deepEqual(region, original);
  settings.applicable = false;
  const disabled = reconcileLinkTransfers(config).kpis[0].spatialScales.region;
  assert.deepEqual(disabled, { ...original, applicable: false });
});

test('migrated KPIs with a pending OSM transfer must still finish every chosen area operator', () => {
  const { config, kpi } = fixture();
  kpi.linkNetwork = 'TDM';
  kpi.legacyOsmTransferPending = true;
  const target = kpi.spatialScales.cell;
  target.applicable = true;
  target.areaTransfer = {};
  assert.match(linkConfigurationIssue(config)!, /Cell aggregation.*link-to-area/);
  target.areaTransfer.operator = 'L2L_AVG';
  assert.deepEqual(reconcileLinkTransfers(config).kpis[0].spatialScales.cell.areaTransfer, {});
  target.areaTransfer.operator = 'L2A_INVAVGW';
  assert.match(linkConfigurationIssue(config)!, /Cell aggregation.*weight/);
  target.areaTransfer = { operator: 'L2A_CAT' };
  assert.equal(linkConfigurationIssue(config), undefined);
  assert.equal(kpi.displayTransfer, undefined);
});

test('area aggregation survives field repair and concurrent edits, and keeps its operator when a weight table is deleted', () => {
  const { config, kpi } = fixture();
  const settings = kpi.spatialScales.corridor;
  settings.applicable = true;
  settings.formula = settings.rightExpression = 'retained';
  settings.areaTransfer = { operator: 'L2A_SUMW', weight: { type: 'dataField', dataSourceId: 'attributes', fieldId: 'w' } };
  const repaired = repairConfig({ ...config, kpis: [{ ...kpi, status: 'unknown' }] }).config;
  assert.deepEqual(repaired.kpis[0].spatialScales.corridor, settings);
  const incoming = structuredClone(repaired);
  incoming.kpis[0].name = 'Renamed KPI';
  const merged = mergeConcurrentConfig(repaired, repaired, incoming);
  assert.deepEqual(merged.kpis[0].spatialScales.corridor.areaTransfer, settings.areaTransfer);
  const deleted = applyConfigDeletions(merged, { kpiIds: [], dataSourceIds: ['attributes'], lookupIds: [], relationIds: [] });
  assert.deepEqual(deleted.kpis[0].spatialScales.corridor, { ...settings, areaTransfer: { operator: 'L2A_SUMW' } });
  assert.match(linkConfigurationIssue(deleted)!, /Corridor aggregation.*weight/);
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
