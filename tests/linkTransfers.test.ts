import assert from 'node:assert/strict';
import test from 'node:test';
import { createBlankConfig, createBlankKpi, prepareForExport, repairConfig } from '../src/configSchema.ts';
import { applyConfigDeletions, mergeConcurrentConfig } from '../src/configMerge.ts';
import { linkConfigurationIssue } from '../src/linkConfigurationIssue.ts';
import {
  areaTransferCall, areaTransferIssue, createTransferCall, displayTransferCall, displayTransferIssue, reconcileLinkTransfers,
  defaultTransferInputLatex, resolveTransferInput, resultTransferNetwork, sourceSpatialLabel, sourceTransferCall, sourceTransferIssue,
  supportsAreaTransfer, transferInputOptions, transferOperators, withBasicLinkNetwork, mapTransferExpressions
} from '../src/linkTransfers.ts';
import type { DataSource, DataSourceField, KpiDataFieldSource, LinkTransfer } from '../src/types.ts';
import { CURRENT_SCHEMA_VERSION, linkNetworks, spatialScaleKeys } from '../src/types.ts';
import { scenarioLatex } from '../src/scenarios.ts';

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

const ref = (dataSourceId: string, fieldId: string) => ({ type: 'dataField' as const, dataSourceId, fieldId });
const predicate = (table: string) => ({
  syntax: 'sql' as const, fields: [{ field: ref(table, 'v'), alias: 'x' }, { field: ref(table, 'w'), alias: 'y' }], expression: 'x > y'
});

test('all 20 operators support Filter and By, with Rate limited to lines and share weights to Quantity and Count', () => {
  for (const group of ['P2L', 'L2L', 'L2Z'] as const) {
    const operators = transferOperators.filter(op => op.group === group);
    const labels = ['Quantity', 'Quality', ...(group === 'P2L' ? [] : ['Rate']), 'Category', 'Minimum', 'Maximum', 'Count'];
    assert.deepEqual(operators.map(op => op.label), labels);
    for (const op of operators) {
      const optional = ['filter', 'by'];
      if (op.label === 'Quantity' || op.label === 'Count') optional.unshift('target_weights');
      if (!['Minimum', 'Maximum'].includes(op.label)) optional.unshift('weight');
      const valueFlag = ['L2L_QUANTITY', 'L2L_QUALITY'].includes(op.id);
      const weightFlag = ['L2L_QUALITY', 'L2L_RATE', 'L2L_CATEGORY', 'L2Z_QUALITY', 'L2Z_RATE', 'L2Z_CATEGORY'].includes(op.id);
      if (valueFlag) optional.push('value_length_prop');
      if (weightFlag) optional.push('weight_length_prop');
      const sharing = op.id === 'L2Z_QUANTITY' || op.id === 'L2Z_COUNT';
      if (sharing) optional.push('target_sharing');
      assert.deepEqual(op.optionalParameters, optional);
      assert.equal(op.targetSharingDefault, sharing ? true : undefined);
      assert.deepEqual(op.optionalPointColumns, group === 'P2L' ? ['highway', 'road_part', 'street_name', 'heading'] : undefined);
      assert.equal(op.source, op.label === 'Count' ? null : op.label === 'Category' ? 'any' : op.label === 'Rate' ? 'nonnegative' : 'numeric');
      assert.equal(op.parameters.includes('source'), op.label !== 'Count');
      assert.deepEqual(op.lengthDefaults, {
        ...(valueFlag && { value_length_prop: op.id === 'L2L_QUANTITY' }),
        ...(weightFlag && { weight_length_prop: false })
      });
      assert.equal(op.id, group + '_' + op.label.toUpperCase());
      const source = group === 'P2L' ? 'points' : 'Rhino';
      const target = group === 'L2Z' ? 'taz' : 'OSM';
      const value = ref('points', 'v');
      const weight = ref('points', 'w');
      const targetWeights = ref('target', 'lanes');
      assert.equal(!!createTransferCall(op.id, target, source, value, { weight, targetWeights }), optional.includes('target_weights'));
      const by = ref('points', 'group');
      const filter = predicate('points');
      const base = { transfer_type: group, operator: op.label, source_layer: source, target_layer: target,
        ...(op.label !== 'Count' && { source: value }) };
      assert.deepEqual(createTransferCall(op.id, target, source), op.label === 'Count' ? base : undefined);
      assert.deepEqual(createTransferCall(op.id, target, source, value, { targetSharing: false }),
        sharing ? { ...base, target_sharing: false } : undefined);
      assert.deepEqual(createTransferCall(op.id, target, source, value), base);
      assert.deepEqual(createTransferCall(op.id, target, source, value, { filter }), { ...base, filter });
      assert.deepEqual(createTransferCall(op.id, target, source, value, { by: [by] }), { ...base, by });
      assert.deepEqual(createTransferCall(op.id, target, source, value, { weight, filter, by: [by] }),
        optional.includes('weight') ? { ...base, weight, filter, by } : undefined);
      const flags = { valueLengthProp: op.label !== 'Quantity', weightLengthProp: true };
      const scaled = { ...base, ...(valueFlag && { value_length_prop: flags.valueLengthProp }) };
      assert.deepEqual(createTransferCall(op.id, target, source, value, flags), scaled);
      if (optional.includes('weight')) {
        assert.deepEqual(createTransferCall(op.id, target, source, value, { ...flags, weight, filter, by: [by] }),
          { ...scaled, weight, filter, by, ...(weightFlag && { weight_length_prop: true }) });
      }
      assert.equal(createTransferCall(op.id, target, source, value, { by: [ref('other', 'v')] }), undefined);
    }
  }
});

test('all P2L operators bind matching columns on the cited point table and flag broken matches for review', () => {
  const { config, kpi, value } = fixture();
  const point = config.dataSources[1];
  point.fields.push({ ...field('route'), dataType: 'text' }, { ...field('part'), dataType: 'enum' }, { ...field('street'), dataType: 'text' });
  const pointHints = {
    highway: ref(point.id, 'route'), road_part: ref(point.id, 'part'), street_name: ref(point.id, 'street'), heading: ref(point.id, 'w')
  };
  const source = citation(point, { targetNetwork: 'OSM', pointHints });
  kpi.sources = [source];
  for (const op of transferOperators.filter(op => op.group === 'P2L')) {
    source.transfer!.operator = op.id;
    assert.equal(sourceTransferIssue(config, source), undefined);
    assert.deepEqual(sourceTransferCall(config, source)?.point_columns, pointHints);
  }
  for (const bad of [null, ref(value.id, 'w'), ref(point.id, 'route'), ref(point.id, 'missing')]) {
    source.transfer!.pointHints = { ...pointHints, heading: bad };
    assert.match(sourceTransferIssue(config, source)!, /numeric.*Heading/);
    assert.equal(sourceTransferCall(config, source), undefined);
    const fixed = reconcileLinkTransfers(config);
    const repaired = fixed.kpis[0].sources[0] as KpiDataFieldSource;
    assert.deepEqual(repaired.transfer?.pointHints, { ...pointHints, heading: null });
    assert.match(linkConfigurationIssue(fixed)!, /Heading/);
    assert.equal(reconcileLinkTransfers(fixed), fixed);
  }
  source.transfer!.pointHints = { road_part: ref(point.id, 'v') };
  assert.match(sourceTransferIssue(config, source)!, /text or domain.*Road part/);
  value.fields[0].sources = [source];
  assert.match(linkConfigurationIssue(config)!, /Field.*Road part/);
  assert.equal(createTransferCall('L2L_COUNT', 'TDM', 'Rhino', ref(value.id, 'v'), { pointHints }), undefined);
  assert.equal(createTransferCall('P2L_COUNT', 'TDM', 'other', undefined, { pointHints }), undefined);
  for (const option of [{ targetSharing: false }, { targetZoneType: 'city' as const }]) {
    const wrongGroup = citation(point, { targetNetwork: 'OSM', operator: 'P2L_COUNT', ...option });
    assert.ok(sourceTransferIssue(config, wrongGroup));
    assert.equal(sourceTransferCall(config, wrongGroup), undefined);
  }
});

test('Count ignores saved transfer inputs and preserves them for a later operator change', () => {
  const { config, kpi } = fixture();
  kpi.displayTransfer = { operator: 'L2L_COUNT', targetNetwork: 'OSM', inputLatex: 'old' };
  kpi.spatialScales.taz = { ...kpi.spatialScales.taz, applicable: true, areaTransfer: { operator: 'L2Z_COUNT', inputLatex: 'old' } };
  const saved = repairConfig(prepareForExport(config)).config;
  const metric = saved.kpis[0];
  assert.equal(linkConfigurationIssue(saved), undefined);
  for (const call of [displayTransferCall(saved, metric), areaTransferCall(saved, metric, 'taz')]) {
    assert.ok(call && !('source' in call));
  }
  assert.equal(metric.displayTransfer?.inputLatex, 'old');
  metric.displayTransfer!.operator = 'L2L_RATE';
  assert.match(displayTransferIssue(saved, metric)!, /transfer input/);
});

test('Sub-Region calls omit type and share weights and disable sharing only where supported', () => {
  for (const operator of transferOperators.filter(op => op.group === 'L2Z')) {
    const source = ref('model', 'flow');
    const expected = {
      transfer_type: 'L2Z', operator: operator.label, source_layer: 'TDM', target_layer: 'subRegion',
      ...(operator.source && { source }),
      ...(['Quantity', 'Count'].includes(operator.label) && { target_sharing: false })
    };
    assert.deepEqual(createTransferCall(operator.id, 'subRegion', 'TDM', source), expected);
    assert.deepEqual(createTransferCall(operator.id, 'subRegion', 'TDM', source, {
      targetZoneType: 'county', targetWeights: null, targetSharing: true
    }), expected);
  }
});

test('Sub-Region plans ignore legacy settings without deleting stored types or share weights', () => {
  const { config, kpi } = fixture();
  kpi.linkNetwork = 'OSM';
  config.dataSources.push(table('counties', 'Sub-Region'));
  const targetWeights = ref('counties', 'v');
  const zone = kpi.spatialScales.subRegion;
  zone.applicable = true;
  for (const targetZoneType of ['city', 'county'] as const) {
    zone.areaTransfer = { operator: 'L2Z_COUNT', targetWeights, targetSharing: true, targetZoneType };
    assert.deepEqual(areaTransferCall(config, kpi, 'subRegion'), {
      transfer_type: 'L2Z', operator: 'Count', source_layer: 'OSM', target_layer: 'subRegion', target_sharing: false
    });
    const normalized = reconcileLinkTransfers(config);
    assert.deepEqual(normalized.kpis[0].spatialScales.subRegion.areaTransfer, { ...zone.areaTransfer, targetSharing: false });
    assert.equal(reconcileLinkTransfers(normalized), normalized);
    assert.equal(zone.areaTransfer.targetSharing, true);
  }
});

test('OSM corridor transfers require default sharing and reject Sub-Region settings', () => {
  const { config, kpi } = fixture();
  kpi.linkNetwork = 'OSM';
  config.dataSources.push(table('roads', 'Corridor'));
  const corridor = kpi.spatialScales.corridor;
  corridor.applicable = true;
  corridor.areaTransfer = { operator: 'L2Z_QUANTITY', targetWeights: ref('roads', 'v') };
  kpi.name = 'Road distance';
  for (const status of [kpi.status, 'invalid']) {
    const migrated = repairConfig({ ...config, schemaVersion: 69, kpis: [{ ...kpi, status }] });
    assert.deepEqual(migrated.config.kpis[0].spatialScales.corridor.areaTransfer, corridor.areaTransfer);
    assert.ok(migrated.warnings.some(warning => /Road distance.*Corridor.*default sharing/.test(warning)));
    assert.match(linkConfigurationIssue(migrated.config)!, /default sharing/);
    assert.deepEqual(repairConfig(migrated.config).warnings, []);
  }
  assert.equal(areaTransferCall(config, kpi, 'corridor'), undefined);
  delete corridor.areaTransfer.targetWeights;
  corridor.areaTransfer.targetSharing = false;
  assert.match(areaTransferIssue(config, kpi, 'corridor')!, /default sharing/);
  delete corridor.areaTransfer.targetSharing;
  assert.ok(areaTransferCall(config, kpi, 'corridor'));
  corridor.areaTransfer.targetZoneType = 'city';
  assert.match(areaTransferIssue(config, kpi, 'corridor')!, /Sub-Regions/);
  assert.deepEqual(reconcileLinkTransfers(config).kpis[0].spatialScales.corridor.areaTransfer, { operator: 'L2Z_QUANTITY' });
});

test('schema 67 inherits length defaults and both import paths preserve overrides for source, display and area', () => {
  const { config, kpi, value } = fixture();
  const weight = ref(value.id, 'w');
  const source = citation(value, { operator: 'L2L_QUANTITY', targetNetwork: 'TDM' });
  kpi.sources = [source];
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_QUALITY', weight };
  kpi.spatialScales.taz = { ...kpi.spatialScales.taz, applicable: true, areaTransfer: { operator: 'L2Z_CATEGORY', weight } };
  const prior = repairConfig({ ...config, schemaVersion: 67 }).config;
  assert.deepEqual(prior.kpis[0].displayTransfer, kpi.displayTransfer);
  assert.deepEqual((prior.kpis[0].sources[0] as KpiDataFieldSource).transfer, source.transfer);
  assert.deepEqual(prior.kpis[0].spatialScales.taz.areaTransfer, kpi.spatialScales.taz.areaTransfer);
  source.transfer!.valueLengthProp = false;
  kpi.displayTransfer.valueLengthProp = true;
  kpi.displayTransfer.weightLengthProp = true;
  kpi.spatialScales.taz.areaTransfer!.weightLengthProp = true;
  const saved = JSON.parse(JSON.stringify(prepareForExport(config)));
  for (const status of [kpi.status, 'invalid']) {
    const loaded = repairConfig({ ...saved, kpis: [{ ...saved.kpis[0], status }] }).config;
    const metric = loaded.kpis[0];
    assert.equal(sourceTransferCall(loaded, metric.sources[0] as KpiDataFieldSource)?.value_length_prop, false);
    assert.equal(displayTransferCall(loaded, metric)?.value_length_prop, true);
    assert.equal(displayTransferCall(loaded, metric)?.weight_length_prop, true);
    assert.equal(areaTransferCall(loaded, metric, 'taz')?.weight_length_prop, true);
    assert.equal(reconcileLinkTransfers(loaded), loaded);
    const switched = withBasicLinkNetwork(metric, 'TMC');
    assert.deepEqual(switched.displayTransfer, { targetNetwork: 'OSM' });
    assert.deepEqual(switched.spatialScales.taz.areaTransfer, {});
  }
});

test('repair drops irrelevant length flags, malformed booleans and overrides for missing weights', () => {
  const { config, kpi, value } = fixture();
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_RATE', valueLengthProp: true,
    weight: ref(value.id, 'missing'), weightLengthProp: true };
  const fixed = repairConfig(config).config;
  assert.deepEqual(fixed.kpis[0].displayTransfer, { targetNetwork: 'OSM', operator: 'L2L_RATE', weight: null });
  const display = { targetNetwork: 'OSM', operator: 'L2L_QUALITY', weight: ref(value.id, 'w') };
  for (const flags of [{ valueLengthProp: 'true', weightLengthProp: 1 }, { valueLengthProp: false, weightLengthProp: false }]) {
    const repaired = repairConfig({ ...config, kpis: [{ ...kpi, displayTransfer: { ...display, ...flags } }] });
    assert.deepEqual(repaired.config.kpis[0].displayTransfer, display);
  }
});

test('source, display and zone Count bind options together and validate their own source layers', () => {
  const { config, kpi, value } = fixture();
  const point = config.dataSources[1];
  for (const t of [value, point]) t.fields.push({ ...field('mode'), dataType: 'enum', options: ['Bus', 'Car'] });
  const options = (table: DataSource) => ({ weight: ref(table.id, 'w'), filter: predicate(table.id), by: [ref(table.id, 'mode')] });
  const points = citation(point, { targetNetwork: 'OSM', operator: 'P2L_COUNT', ...options(point) });
  const lines = citation(value, { targetNetwork: 'TDM', operator: 'L2L_COUNT', ...options(value), resultLatex: 'v_T' });
  kpi.sources = [points, lines];
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_COUNT', ...options(value) };
  kpi.spatialScales.taz = { ...kpi.spatialScales.taz, applicable: true, areaTransfer: { operator: 'L2Z_COUNT', ...options(value) } };
  assert.equal(linkConfigurationIssue(config), undefined);
  const saved = repairConfig(JSON.parse(JSON.stringify(prepareForExport(config)))).config;
  const metric = saved.kpis[0];
  const calls = [...metric.sources.map(s => sourceTransferCall(saved, s as KpiDataFieldSource)), displayTransferCall(saved, metric), areaTransferCall(saved, metric, 'taz')];
  assert.deepEqual(calls.map(c => c?.transfer_type), ['P2L', 'L2L', 'L2L', 'L2Z']);
  calls.forEach((call, index) => {
    const table = index ? value : point;
    assert.equal(call?.operator, 'Count');
    assert.deepEqual(call?.weight, ref(table.id, 'w'));
    assert.deepEqual(call?.by, ref(table.id, 'mode'));
    assert.deepEqual(call?.filter, predicate(table.id));
  });
  points.transfer!.by = options(value).by;
  assert.match(sourceTransferIssue(config, points)!, /domain/);
  kpi.displayTransfer.filter = predicate('speeds');
  assert.match(displayTransferIssue(config, kpi)!, /filter/);
  kpi.spatialScales.taz.areaTransfer!.by = options(point).by;
  assert.match(areaTransferIssue(config, kpi, 'taz')!, /domain/);
  assert.equal(areaTransferCall(config, kpi, 'taz'), undefined);
});

test('non-numeric sources allow Category and Count, and weights must be numeric', () => {
  const { config, value } = fixture();
  value.fields[0].dataType = 'enum';
  const src = citation(value, { targetNetwork: 'OSM', operator: 'L2L_RATE' });
  assert.match(sourceTransferIssue(config, src)!, /numeric/);
  assert.equal(sourceTransferCall(config, src), undefined);
  for (const operator of ['L2L_COUNT', 'L2L_CATEGORY'] as const) {
    src.transfer = { targetNetwork: 'OSM', operator };
    assert.equal(sourceTransferIssue(config, src), undefined);
    src.transfer.weight = ref(value.id, 'v');
    assert.match(sourceTransferIssue(config, src)!, /weight/);
  }
});

test('Quantity binds a numeric share field on the target layer independently of the source weight', () => {
  const { config, value, kpi } = fixture();
  const zones = table('zones', 'TAZ');
  config.dataSources.push(zones);
  const targetWeights = ref(zones.id, 'v');
  kpi.spatialScales.taz = { ...kpi.spatialScales.taz, applicable: true, areaTransfer: { operator: 'L2Z_QUANTITY', targetWeights } };
  assert.deepEqual(areaTransferCall(config, kpi, 'taz')?.target_weights, targetWeights);
  const src = citation(value, { operator: 'L2L_QUANTITY', targetNetwork: 'TMC', targetWeights: ref('speeds', 'w') });
  assert.deepEqual(sourceTransferCall(config, src)?.target_weights, ref('speeds', 'w'));
  src.transfer!.targetNetwork = 'OSM';
  assert.match(sourceTransferIssue(config, src)!, /target/);
  kpi.spatialScales.taz.areaTransfer!.operator = 'L2Z_COUNT';
  assert.deepEqual(areaTransferCall(config, kpi, 'taz')?.target_weights, targetWeights);
  kpi.spatialScales.taz.areaTransfer!.operator = 'L2Z_QUALITY';
  assert.equal(areaTransferCall(config, kpi, 'taz'), undefined);
});

test('v66 weighted and ordinary operators migrate in each location on both import paths', () => {
  const { config, kpi, value } = fixture();
  const weight = ref(value.id, 'w');
  const result = { inputLatex: 'v', resultLatex: 'r', postExpression: '2 r' };
  const mapping = { SUM: 'QUANTITY', AVG: 'QUALITY', INVAVG: 'RATE', CAT: 'CATEGORY', MIN: 'MINIMUM', MAX: 'MAXIMUM',
    SUMW: 'QUANTITY', AVGW: 'QUALITY', INVAVGW: 'RATE', CATW: 'CATEGORY' };
  for (const [old, next] of Object.entries(mapping)) {
    const options = old.endsWith('W') ? { weight } : {};
    const area = { ...result, operator: 'L2A_' + old, ...options };
    const display = { ...result, operator: 'L2L_' + old, targetNetwork: 'OSM', ...options };
    const source = { ...citation(value), transfer: { targetNetwork: 'TDM', operator: 'L2L_' + old, ...options, resultLatex: 'v_t' } };
    const point = config.dataSources[1];
    const pointOptions = old.endsWith('W') ? { weight: ref(point.id, 'w') } : {};
    const sources = [source, ...(!old.startsWith('INV') ? [{ ...citation(point), transfer: { targetNetwork: 'OSM', operator: 'P2L_' + old, ...pointOptions } }] : [])];
    for (const status of [kpi.status, 'invalid']) {
      const input = { ...config, schemaVersion: 66, kpis: [{ ...kpi, status, sources, displayTransfer: display,
        spatialScales: { ...kpi.spatialScales, taz: { ...kpi.spatialScales.taz, applicable: true, areaTransfer: area } } }] };
      const saved = repairConfig(input).config;
      const metric = saved.kpis[0];
      assert.deepEqual(metric.displayTransfer, { ...display, operator: 'L2L_' + next });
      assert.deepEqual(metric.spatialScales.taz.areaTransfer, { ...area, operator: 'L2Z_' + next });
      assert.deepEqual((metric.sources[0] as KpiDataFieldSource).transfer, { ...source.transfer, operator: 'L2L_' + next });
      if (sources.length === 2) assert.deepEqual((metric.sources[1] as KpiDataFieldSource).transfer, { ...sources[1].transfer, operator: 'P2L_' + next });
      assert.deepEqual(repairConfig(saved).config, saved);
    }
  }
});

test('migration retains singleton and multi-field IF expressions and flags ambiguous or incomplete Count By and weights', () => {
  const { config, kpi } = fixture();
  const points = config.dataSources[1];
  points.fields.push(...['mode', 'severity'].map(id => ({ ...field(id), dataType: 'enum' as const })));
  const first = { fieldId: 'v', latex: ' x ' };
  const second = { fieldId: 'w', latex: 'y' };
  for (const schemaVersion of [65, 66]) {
    const expression = schemaVersion === 65 ? ' x > 1 ' : ' x > y ';
    const condition = schemaVersion === 65 ? { ...first, expression } : { fields: [first, second], expression };
    for (const status of [kpi.status, 'invalid']) {
      const load = (transfer: object) => repairConfig({ ...config, schemaVersion, kpis: [{ ...kpi, status, sources: [
        { ...citation(points), transfer: { targetNetwork: 'TDM', ...transfer } }
      ] }] }).config;
      for (const groupByFieldIds of [[], ['mode'], ['mode', 'severity']]) {
        const saved = load({ operator: 'P2L_COUNTBY', groupByFieldIds, condition });
        if (status === kpi.status) assert.equal(saved.dataSources, config.dataSources);
        const src = saved.kpis[0].sources[0] as KpiDataFieldSource;
        assert.equal(src.transfer?.operator, 'P2L_COUNT');
        assert.deepEqual(src.transfer.by, groupByFieldIds.map(id => ref(points.id, id)));
        assert.deepEqual(src.transfer.filter, { syntax: 'latex', expression, fields: (schemaVersion === 65 ? [first] : [first, second])
          .map(({ fieldId, latex }) => ({ field: ref(points.id, fieldId), alias: latex })) });
        assert.equal(!!sourceTransferCall(saved, src), groupByFieldIds.length === 1);
        assert.deepEqual(repairConfig(saved).config, saved);
      }
      const partial = load({ operator: 'P2L_SUMW' }).kpis[0].sources[0] as KpiDataFieldSource;
      assert.equal(partial.transfer?.weight, null);
      assert.match(sourceTransferIssue(config, partial)!, /weight/);
      const plain = load({ operator: 'P2L_COUNT' }).kpis[0].sources[0] as KpiDataFieldSource;
      assert.deepEqual(plain.transfer, { targetNetwork: 'TDM', operator: 'P2L_COUNT' });
    }
  }
});

test('an upgrade calls out multiple legacy grouping fields without discarding the original axes', () => {
  const { config, kpi } = fixture();
  const points = config.dataSources[1];
  points.fields.forEach(f => { f.dataType = 'enum'; });
  const src = { ...citation(points), transfer: { operator: 'P2L_COUNTBY', targetNetwork: 'TDM', groupByFieldIds: ['v', 'w'] } };
  const migrated = repairConfig({ ...config, schemaVersion: 66, kpis: [{ ...kpi, sources: [src] }] });
  assert.ok(migrated.warnings.some(warning => warning.includes('multiple grouping fields')));
  assert.deepEqual((migrated.config.kpis[0].sources[0] as KpiDataFieldSource).transfer?.by, [ref(points.id, 'v'), ref(points.id, 'w')]);
  assert.deepEqual(repairConfig(migrated.config).warnings, []);
});

test('filter drafts, duplicate bindings, missing fields and invalid domains cannot silently change a transfer', () => {
  const { config, kpi, value } = fixture();
  const src = citation(value, { operator: 'L2L_MINIMUM', targetNetwork: 'TDM' });
  kpi.sources = [src];
  const filter = predicate(value.id);
  const [a, b] = filter.fields;
  for (const invalid of [{ ...filter, fields: [] }, { ...filter, fields: [a, a] }, { ...filter, fields: [a, { ...b, alias: 'X' }] },
    { ...filter, expression: ' ' }, { ...filter, expression: "other = 'x'" }, { ...filter, fields: [{ ...a, alias: '' }] }]) {
    src.transfer!.filter = invalid;
    assert.match(linkConfigurationIssue(config)!, /filter/i);
    assert.equal(sourceTransferCall(config, src), undefined);
    assert.deepEqual((repairConfig(prepareForExport(config)).config.kpis[0].sources[0] as KpiDataFieldSource).transfer?.filter, invalid);
  }
  src.transfer!.filter = filter;
  value.fields.pop();
  const saved = reconcileLinkTransfers(config);
  const pending = saved.kpis[0].sources[0] as KpiDataFieldSource;
  assert.deepEqual(pending.transfer?.filter, { ...filter, fields: [a, { ...b, field: ref(value.id, '') }] });
  assert.equal(sourceTransferCall(saved, pending), undefined);
  delete src.transfer!.filter;
  src.transfer!.by = [ref(value.id, 'v')];
  assert.match(sourceTransferIssue(config, src)!, /domain/);
});

test('schema 59 upgrades without changing typed networks, configured OSM transfers, or saved equations', () => {
  const { config, kpi } = fixture();
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_MAXIMUM' };
  kpi.spatialScales.taz = { ...kpi.spatialScales.taz, applicable: true, formula: 'y', rightExpression: 'y' };
  const previous = { ...repairConfig(config).config, schemaVersion: 59 };
  const upgraded = repairConfig(previous).config;
  assert.deepEqual(upgraded, { ...previous, schemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(upgraded.kpis[0].linkNetwork, 'Rhino');
  assert.equal(upgraded.kpis[0].spatialScales.taz.areaTransfer, undefined);
  assert.equal(upgraded.kpis[0].legacyOsmTransferPending, undefined);
});

test('v61 migration retains a configured display source and clears only incompatible or ambiguous area bindings', () => {
  const { config, kpi } = fixture();
  kpi.name = 'Link volume';
  kpi.displayTransfer = { targetNetwork: 'OSM', sourceNetwork: 'TMC', operator: 'L2L_QUANTITY' };
  const region = { ...kpi.spatialScales.region, applicable: true, formula: 'original', rightExpression: 'original', aggregationMethod: 'Existing explanation' };
  const annotations = { resultLatex: 'areaValue', postExpression: 'areaValue / 100' };
  kpi.spatialScales.region = { ...region, areaTransfer: { sourceNetwork: 'Rhino', operator: 'L2Z_QUANTITY', weight: { type: 'dataField', dataSourceId: 'volumes', fieldId: 'w' }, ...annotations } };
  kpi.spatialScales.cell = { ...region, areaTransfer: { operator: 'L2Z_MINIMUM' } };
  kpi.spatialScales.taz = { ...region, areaTransfer: { sourceNetwork: 'TMC', operator: 'L2Z_MAXIMUM' } };
  const reload = repairConfig({ ...config, schemaVersion: 61, kpis: [{ ...kpi, linkNetworks: ['Rhino', 'TMC'] }] });
  const saved = reload.config.kpis[0];
  assert.equal(saved.linkNetwork, 'TMC');
  assert.equal('linkNetworks' in saved, false);
  assert.deepEqual(saved.displayTransfer, kpi.displayTransfer);
  assert.deepEqual(saved.spatialScales.region, { ...region, areaTransfer: annotations });
  assert.deepEqual(saved.spatialScales.cell.areaTransfer, {});
  assert.deepEqual(saved.spatialScales.taz, kpi.spatialScales.taz);
  assert.ok(reload.warnings.some(message => message.includes('Link volume') && message.includes('Region') && message.includes('Rhino')));
  assert.ok(reload.warnings.some(message => message.includes('Cell') && message.includes('unspecified')));
  assert.equal(displayTransferCall(reload.config, saved)?.source_layer, 'TMC');
  assert.equal(areaTransferCall(reload.config, saved, 'region'), undefined);
  assert.equal(areaTransferCall(reload.config, saved, 'taz')?.source_layer, 'TMC');
  assert.deepEqual(repairConfig(reload.config).warnings, []);
});

test('legacy v61 selection prioritizes display, native OSM, a configured area source, then the first canonical network', () => {
  const { config, kpi } = fixture();
  const load = (networks: string[]) => repairConfig({ ...config, schemaVersion: 61, kpis: [{ ...kpi, linkNetwork: undefined, linkNetworks: networks }] }).config.kpis[0];
  kpi.spatialScales.region = { ...kpi.spatialScales.region, applicable: true, areaTransfer: { operator: 'L2Z_MINIMUM', sourceNetwork: 'Rhino' } };
  assert.equal(load(['Rhino', 'TMC']).linkNetwork, 'Rhino');
  assert.equal(load(['Rhino', 'OSM']).linkNetwork, 'OSM');
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_QUALITY', sourceNetwork: 'TMC' };
  assert.equal(load(['Rhino', 'OSM', 'TMC']).linkNetwork, 'TMC');
  delete kpi.displayTransfer;
  delete kpi.spatialScales.region.areaTransfer;
  assert.equal(load(['Rhino', 'TMC']).linkNetwork, 'TMC');
  assert.equal(load(['Rhino', 'Rhino']).linkNetwork, 'Rhino');
  assert.equal(load([]).linkNetwork, undefined);
});

test('source transfer migration preserves old L2L result symbols and equations, disambiguates raw symbols, and leaves points alone', () => {
  const { config, kpi, value } = fixture();
  const src = citation(value, { targetNetwork: 'TDM', operator: 'L2L_QUANTITY' });
  const point = citation(config.dataSources[1], { targetNetwork: 'OSM', operator: 'P2L_QUALITY' });
  point.latex = 'p';
  const collision = '{v}_{\\mathrm{Rhino}}';
  kpi.sources = [src, point, { id: 'reserved', type: 'custom', name: 'Existing', latex: collision }];
  kpi.description.formulas = [{ name: '', items: [{ tag: '', formula: 'total = v + p', leftExpression: 'total', rightExpression: 'v + p', generalExplanation: '', terms: [] }] }];
  const old = { ...config, schemaVersion: 61 };
  const saved = repairConfig(old).config;
  const raw = saved.kpis[0].sources[0] as KpiDataFieldSource;
  assert.equal(raw.transfer?.resultLatex, 'v');
  assert.ok(raw.latex.includes('Rhino'));
  assert.notEqual(raw.latex, collision);
  assert.deepEqual(saved.kpis[0].sources[1], point);
  assert.deepEqual(saved.kpis[0].description, kpi.description);
  assert.deepEqual(repairConfig(saved).config, saved);
});

test('both scenario citations keep their previous conflated symbols when migrated, including after a reload', () => {
  const { config, kpi, value } = fixture();
  value.category = 'Scenario Upstream';
  kpi.scenarioType = 'Inter-Scenario';
  kpi.scenarioNames = ['Base', 'Build'];
  kpi.sources = ([0, 1] as const).map(slot => ({
    ...citation(value, { targetNetwork: 'TMC', operator: 'L2L_MAXIMUM' }), id: 'v-' + slot,
    scenarioSlot: slot, scenarioBaseLatex: 'v', latex: scenarioLatex('v', kpi.scenarioNames[slot])
  }));
  const equation = kpi.sources.map(source => source.latex).join(' - ');
  kpi.description.formulas = [{ name: 'Change', items: [{ tag: '', formula: 'd = ' + equation, leftExpression: 'd', rightExpression: equation, generalExplanation: '', terms: [] }] }];
  const migrated = repairConfig({ ...config, schemaVersion: 61 }).config;
  for (const source of migrated.kpis[0].sources as KpiDataFieldSource[]) {
    const scenario = kpi.scenarioNames[source.scenarioSlot!];
    assert.equal(source.transfer?.resultLatex, scenarioLatex('v', scenario));
    assert.equal(source.latex, scenarioLatex(source.scenarioBaseLatex!, scenario));
    assert.ok(source.latex.includes('Rhino'));
  }
  assert.deepEqual(migrated.kpis[0].description, kpi.description);
  assert.deepEqual(repairConfig(JSON.parse(JSON.stringify(migrated))).config.kpis[0], migrated.kpis[0]);
});

test('independent source/result symbols and optional post expressions survive repair and export', () => {
  const { config, kpi, value } = fixture();
  kpi.sources = [citation(value, { targetNetwork: 'TDM', operator: 'L2L_MAXIMUM', resultLatex: 'targetValue' })];
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_QUANTITY', resultLatex: 'displayValue', postExpression: ' displayValue / 60 ' };
  kpi.spatialScales.region = { ...kpi.spatialScales.region, applicable: true, areaTransfer: { operator: 'L2Z_MAXIMUM', resultLatex: 'zoneValue', postExpression: '100 * zoneValue' } };
  const reload = repairConfig(JSON.parse(JSON.stringify(prepareForExport(config)))).config;
  assert.deepEqual(reload.kpis[0].displayTransfer, kpi.displayTransfer);
  assert.deepEqual(reload.kpis[0].spatialScales.region, kpi.spatialScales.region);
  assert.deepEqual(reload.kpis[0].sources, kpi.sources);
  const fixed = repairConfig({ ...config, kpis: [{ ...kpi, status: 'missing' }] }).config.kpis[0];
  assert.deepEqual(fixed.displayTransfer, kpi.displayTransfer);
  assert.deepEqual(fixed.spatialScales.region, kpi.spatialScales.region);
  const metadata = { resultLatex: 'w', postExpression: 'w / 60', weight: { type: 'equation' as const, leftExpression: 'w' } };
  assert.deepEqual(mapTransferExpressions(metadata, value => value.replace('w', 'v')), {
    resultLatex: 'v', postExpression: 'v / 60', weight: { type: 'equation', leftExpression: 'v' }
  });
  const changed = withBasicLinkNetwork(kpi, 'TMC');
  assert.deepEqual(changed.displayTransfer, { targetNetwork: 'OSM', resultLatex: 'displayValue', postExpression: ' displayValue / 60 ' });
  assert.deepEqual(changed.spatialScales.region.areaTransfer, { resultLatex: 'zoneValue', postExpression: '100 * zoneValue' });
  assert.equal(withBasicLinkNetwork(changed, 'OSM').displayTransfer, undefined);
  assert.equal(resultTransferNetwork(changed), 'TMC');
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
      settings.areaTransfer = { operator: 'L2Z_MINIMUM' };
      assert.equal(areaTransferIssue(config, kpi, scale), undefined);
      assert.deepEqual(areaTransferCall(config, kpi, scale), {
        transfer_type: 'L2Z', operator: 'Minimum', target_layer: scale, source_layer: network, source: { type: 'kpiResult', kpiId: kpi.id }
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
  settings.areaTransfer = { operator: 'L2Z_QUALITY', weight: { type: 'dataField', dataSourceId: 'speeds', fieldId: 'w' } };
  assert.match(areaTransferIssue(config, kpi, 'region')!, /weight from the basic/);
  const repaired = reconcileLinkTransfers(config).kpis[0].spatialScales.region;
  assert.deepEqual(repaired.areaTransfer, { operator: 'L2Z_QUALITY', weight: null });
  assert.equal(repaired.formula, original.formula);
  settings.areaTransfer.weight.dataSourceId = 'attributes';
  assert.deepEqual(areaTransferCall(config, kpi, 'region')?.weight, settings.areaTransfer.weight);
  const weight = { type: 'equation' as const, leftExpression: 'W_{Link}' };
  settings.areaTransfer.weight = weight;
  assert.match(areaTransferIssue(config, kpi, 'region')!, /weight/);
  kpi.description.formulas = [{ name: 'Weights', items: [{
    tag: '', leftExpression: weight.leftExpression, rightExpression: '1', formula: weight.leftExpression + '=1', generalExplanation: '', terms: []
  }] }];
  assert.deepEqual(areaTransferCall(config, kpi, 'region'), { transfer_type: 'L2Z', operator: 'Quality', target_layer: 'region', source_layer: 'Rhino', source: {
    type: 'equation', kpiId: kpi.id, groupIndex: 0, itemIndex: 0, latex: 'W_{Link}'
  }, weight });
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
  assert.match(linkConfigurationIssue(config)!, /Cell aggregation.*link-to-zone/);
  target.areaTransfer.operator = 'L2L_QUALITY';
  assert.deepEqual(reconcileLinkTransfers(config).kpis[0].spatialScales.cell.areaTransfer, {});
  target.areaTransfer = { operator: 'L2Z_RATE', weight: null };
  assert.match(linkConfigurationIssue(config)!, /Cell aggregation.*weight/);
  target.areaTransfer = { operator: 'L2Z_CATEGORY' };
  assert.equal(linkConfigurationIssue(config), undefined);
  assert.equal(kpi.displayTransfer, undefined);
});

test('area aggregation survives field repair and concurrent edits, and keeps its operator when a weight table is deleted', () => {
  const { config, kpi } = fixture();
  const settings = kpi.spatialScales.corridor;
  settings.applicable = true;
  settings.formula = settings.rightExpression = 'retained';
  settings.areaTransfer = { operator: 'L2Z_QUANTITY', weight: { type: 'dataField', dataSourceId: 'attributes', fieldId: 'w' } };
  const repaired = repairConfig({ ...config, kpis: [{ ...kpi, status: 'unknown' }] }).config;
  assert.deepEqual(repaired.kpis[0].spatialScales.corridor, settings);
  const incoming = structuredClone(repaired);
  incoming.kpis[0].name = 'Renamed KPI';
  const merged = mergeConcurrentConfig(repaired, repaired, incoming);
  assert.deepEqual(merged.kpis[0].spatialScales.corridor.areaTransfer, settings.areaTransfer);
  const deleted = applyConfigDeletions(merged, { kpiIds: [], dataSourceIds: ['attributes'], lookupIds: [], relationIds: [] });
  assert.deepEqual(deleted.kpis[0].spatialScales.corridor, { ...settings, areaTransfer: { operator: 'L2Z_QUANTITY', weight: null } });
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
  const transfer: LinkTransfer = { targetNetwork: 'TDM', operator: 'L2L_QUALITY', weight: null };
  const src = citation(value, transfer);
  assert.equal(sourceSpatialLabel(config, value, transfer), 'Rhino Link');
  assert.match(sourceTransferIssue(config, src)!, /weight/);
  assert.equal(sourceTransferCall(config, src), undefined);
  transfer.weight = { type: 'dataField', dataSourceId: 'attributes', fieldId: 'w' };
  assert.equal(sourceTransferIssue(config, src), undefined);
  assert.deepEqual(sourceTransferCall(config, src)?.weight, transfer.weight);
  transfer.weight.dataSourceId = 'speeds';
  assert.match(sourceTransferIssue(config, src)!, /source unit/);
  transfer.weight.dataSourceId = value.id;
  assert.equal(sourceTransferIssue(config, src), undefined);
  assert.deepEqual(sourceTransferCall(config, src), {
    transfer_type: 'L2L', operator: 'Quality', target_layer: 'TDM', source_layer: 'Rhino', source: { type: 'dataField', dataSourceId: value.id, fieldId: 'v' }, weight: transfer.weight
  });
  assert.equal(sourceSpatialLabel(config, value, transfer), 'Rhino Link conflated to TDM Link');
  const point = citation(config.dataSources[1], { targetNetwork: 'OSM', operator: 'P2L_CATEGORY' });
  assert.deepEqual(sourceTransferCall(config, point), { transfer_type: 'P2L', operator: 'Category', target_layer: 'OSM', source_layer: 'counts', source: { type: 'dataField', dataSourceId: 'counts', fieldId: 'v' } });
  assert.equal(sourceSpatialLabel(config, config.dataSources[1], point.transfer), 'Point conflated to OSM Link');
  kpi.sources = [src, point];
  const roundTrip = repairConfig(JSON.parse(JSON.stringify(prepareForExport(config)))).config;
  assert.deepEqual(roundTrip.kpis[0].sources, [src, point]);
});

test('display weights are KPI equation outputs or fields from a matching link network', () => {
  const { config, kpi } = fixture();
  assert.match(displayTransferIssue(config, kpi)!, /OSM/);
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_QUALITY', weight: { type: 'dataField', dataSourceId: 'speeds', fieldId: 'w' } };
  assert.match(displayTransferIssue(config, kpi)!, /basic link network/);
  kpi.displayTransfer.weight = { type: 'dataField', dataSourceId: 'attributes', fieldId: 'w' };
  assert.equal(displayTransferIssue(config, kpi), undefined);
  kpi.description.formulas = [{ name: 'Weights', items: [{
    tag: '', leftExpression: 'W_{Link}', rightExpression: 'x', formula: 'W_{Link} = x', generalExplanation: '', terms: []
  }] }];
  kpi.displayTransfer.weight = { type: 'equation', leftExpression: 'W_{Link}' };
  assert.equal(displayTransferIssue(config, kpi), undefined);
  assert.deepEqual(displayTransferCall(config, kpi), { transfer_type: 'L2L', operator: 'Quality', target_layer: 'OSM', source_layer: 'Rhino', source: {
    type: 'equation', kpiId: kpi.id, groupIndex: 0, itemIndex: 0, latex: 'W_{Link}'
  }, weight: kpi.displayTransfer.weight });
  const roundTrip = repairConfig(JSON.parse(JSON.stringify(prepareForExport(config)))).config;
  assert.deepEqual(roundTrip.kpis[0].displayTransfer, kpi.displayTransfer);
  kpi.description.formulas = [];
  assert.equal(reconcileLinkTransfers(config).kpis[0].displayTransfer?.weight, null);
  kpi.linkNetwork = 'OSM';
  assert.equal(displayTransferIssue(config, kpi), undefined);
  assert.equal(reconcileLinkTransfers(config).kpis[0].displayTransfer, undefined);
});

test('default input follows the last authored equation across groups, including duplicate or untagged left sides', () => {
  const { config, kpi } = fixture();
  const blank = { tag: '', formula: '', leftExpression: '', rightExpression: '', generalExplanation: '', terms: [] };
  const eq = { ...blank, formula: 'x = 1', leftExpression: 'x', rightExpression: '1' };
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_QUANTITY' };
  kpi.description.formulas = [{ name: 'First', items: [eq] }, { name: 'Final', items: [eq, blank] }];
  assert.equal(defaultTransferInputLatex(kpi), 'x');
  assert.deepEqual(displayTransferCall(config, kpi)?.source, { type: 'equation', kpiId: kpi.id, groupIndex: 1, itemIndex: 0, latex: 'x' });
  kpi.displayTransfer.inputLatex = 'x';
  assert.match(displayTransferIssue(config, kpi)!, /Several/);
  assert.equal(displayTransferCall(config, kpi), undefined);
  delete kpi.displayTransfer.inputLatex;
  kpi.description.formulas[1].items[1] = { ...blank, rightExpression: '2', formula: '2' };
  assert.match(displayTransferIssue(config, kpi)!, /last equation/);
  assert.equal(defaultTransferInputLatex(kpi), undefined);
  kpi.description.formulas = [{ name: '', items: [blank] }];
  assert.deepEqual(resolveTransferInput(config, kpi), { type: 'kpiResult', kpiId: kpi.id });
});

test('spatial V binds a selected equation, original or conflated field symbol, or another cited source kind', () => {
  const { config, kpi, value } = fixture();
  const src = citation(value, { targetNetwork: 'TMC', operator: 'L2L_MAXIMUM', resultLatex: 'target_v' });
  const custom = { id: 'extra', type: 'custom' as const, name: 'Adjustment', latex: 'c' };
  kpi.sources = [src, custom];
  config.variables = [{ id: 'var', name: 'Trips', unit: '', explanation: '', defaultValue: '1' }];
  config.lookups = [{ id: 'look', outputName: 'Fare', outputExplanation: '', outputValueType: 'number', outputOptions: [], text: '', inputs: [] }];
  const prerequisite = { ...createBlankKpi(), name: 'Reference KPI' };
  config.kpis.push(prerequisite);
  kpi.sources.push({ type: 'variable', id: 'variable-citation', variableId: 'var', latex: 'n' },
    { type: 'lookup', id: 'lookup-citation', lookupId: 'look', latex: 'f(x)' },
    { type: 'kpi', id: 'kpi-citation', kpiId: prerequisite.id, latex: 'k' });
  kpi.description.formulas = [{ name: 'Stage', items: [
    { tag: '', formula: 'y = 1', leftExpression: 'y', rightExpression: '1', terms: [], generalExplanation: '' },
    { tag: 'Last', formula: 'z = y', leftExpression: 'z', rightExpression: 'y', terms: [], generalExplanation: '' }
  ] }];
  kpi.spatialScales.region.applicable = true;
  kpi.spatialScales.region.areaTransfer = { operator: 'L2Z_MINIMUM', inputLatex: 'target_v' };
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_MAXIMUM', inputLatex: ' y ' };
  assert.deepEqual(transferInputOptions(config, kpi).map(o => o.latex), ['v', 'target_v', 'c', 'n', 'f(x)', 'k', 'y', 'z']);
  assert.deepEqual(displayTransferCall(config, kpi)?.source, { type: 'equation', kpiId: kpi.id, groupIndex: 0, itemIndex: 0, latex: 'y' });
  assert.deepEqual(areaTransferCall(config, kpi, 'region')?.source, { type: 'source', kpiId: kpi.id, sourceId: src.id, latex: 'target_v', variant: 'conflated' });
  assert.deepEqual(resolveTransferInput(config, kpi, 'v'), { type: 'source', kpiId: kpi.id, sourceId: src.id, latex: 'v', variant: 'original' });
  for (const source of kpi.sources.slice(1)) assert.deepEqual(resolveTransferInput(config, kpi, source.latex), {
    type: 'source', kpiId: kpi.id, sourceId: source.id, latex: source.latex
  });
  assert.deepEqual(sourceTransferCall(config, src)?.source, { type: 'dataField', dataSourceId: value.id, fieldId: 'v' });
  src.transfer!.resultLatex = 'renamed';
  assert.equal(resolveTransferInput(config, kpi, 'target_v'), undefined);
  assert.match(linkConfigurationIssue(config)!, /Region aggregation.*transfer input/);
  assert.equal(areaTransferCall(config, kpi, 'region'), undefined);
  const restored = repairConfig(JSON.parse(JSON.stringify(prepareForExport(config)))).config;
  assert.equal(restored.kpis[0].displayTransfer?.inputLatex, ' y ');
  assert.equal(restored.kpis[0].spatialScales.region.areaTransfer?.inputLatex, 'target_v');
  assert.deepEqual(mapTransferExpressions(kpi.spatialScales.region.areaTransfer, text => text.replace('target_v', 'renamed')),
    { operator: 'L2Z_MINIMUM', inputLatex: 'renamed' });
});

test('table deletions and concurrent edits retain the weighted operator and remove stale W references', () => {
  const { config, kpi, value } = fixture();
  kpi.sources = [citation(value, { targetNetwork: 'TMC', operator: 'L2L_CATEGORY', weight: { type: 'dataField', dataSourceId: value.id, fieldId: 'w' } })];
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_QUALITY', weight: { type: 'dataField', dataSourceId: 'attributes', fieldId: 'w' } };
  const deleted = applyConfigDeletions(config, { dataSourceIds: ['attributes'], kpiIds: [], lookupIds: [], relationIds: [] });
  assert.deepEqual(deleted.kpis[0].displayTransfer, { targetNetwork: 'OSM', operator: 'L2L_QUALITY', weight: null });
  const local = structuredClone(config);
  local.dataSources[0].fields.pop();
  const merged = mergeConcurrentConfig(config, config, local);
  assert.deepEqual((merged.kpis[0].sources[0] as KpiDataFieldSource).transfer, { targetNetwork: 'TMC', operator: 'L2L_CATEGORY', weight: null });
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
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_QUALITY', weight: null };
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
