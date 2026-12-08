import assert from 'node:assert/strict';
import test from 'node:test';
import { createBlankConfig, createBlankKpi, prepareForExport, repairConfig } from '../src/configSchema.ts';
import { applyConfigDeletions, mergeConcurrentConfig } from '../src/configMerge.ts';
import { linkConfigurationIssue } from '../src/linkConfigurationIssue.ts';
import {
  areaTransferCall, areaTransferIssue, countByDomainFields, countConditionArgumentFields, createTransferCall, displayTransferCall, displayTransferIssue, reconcileLinkTransfers,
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

test('the catalog includes the 28 deck endpoints and the two point-to-link counts with ordered arguments', () => {
  const common = ['SUM', 'AVG', 'MIN', 'MAX', 'CAT', 'SUMW', 'AVGW', 'CATW'];
  for (const group of ['P2L', 'L2L', 'L2A'] as const) {
    const operators = transferOperators.filter(operator => operator.group === group);
    const expected = group === 'P2L' ? [...common, 'COUNT', 'COUNTBY'] : [...common, 'INVAVG', 'INVAVGW'];
    assert.deepEqual(operators.map(op => op.id).sort(), expected.map(stat => group + '_' + stat).sort());
    for (const op of operators) {
      assert.equal(op.requiresWeight, op.id.endsWith('W'));
      assert.deepEqual(op.optionalParameters, op.id === 'P2L_COUNT' || op.id === 'P2L_COUNTBY' ? ['IF'] : undefined);
      const fourth = op.requiresWeight ? ['W'] : op.id === 'P2L_COUNTBY' ? ['G'] : [];
      assert.deepEqual(op.parameters, [group === 'L2A' ? 'A' : 'T', group === 'P2L' ? 'P' : 'S', 'V', ...fourth]);
    }
  }
});

test('point-to-link count validates and round-trips with target, point layer, and value field', () => {
  const { config, kpi, value } = fixture();
  const points = config.dataSources[1];
  const point = citation(points, { targetNetwork: 'OSM', operator: 'P2L_COUNT' });
  kpi.sources = [point];
  assert.equal(transferOperators.find(op => op.id === 'P2L_COUNT')?.label, 'Count');
  assert.equal(sourceTransferIssue(config, point), undefined);
  assert.equal(sourceTransferCall(config, citation(value, point.transfer)), undefined);

  const saved = repairConfig(JSON.parse(JSON.stringify(prepareForExport(config)))).config;
  const source = saved.kpis[0].sources[0];
  assert.equal(source.type, 'dataField');
  assert.deepEqual(source.transfer, point.transfer);
  assert.deepEqual(sourceTransferCall(saved, source), {
    operator: 'P2L_COUNT', arguments: ['OSM', points.id, { type: 'dataField', dataSourceId: points.id, fieldId: point.fieldId }]
  });
});

test('link-to-area endpoints bind an area identifier and use the same weight rules as the network editors', () => {
  const value = { type: 'dataField' as const, dataSourceId: 'rhino-traffic', fieldId: 'speed' };
  const weight = { ...value, fieldId: 'volumes' };
  assert.equal(createTransferCall('L2A_AVGW', 'counties', 'Rhino', value), undefined);
  assert.deepEqual(createTransferCall('L2A_AVGW', 'counties', 'Rhino', value, weight)?.arguments, ['counties', 'Rhino', value, weight]);
  assert.deepEqual(createTransferCall('L2A_MIN', 'counties', 'Rhino', value)?.arguments, ['counties', 'Rhino', value]);
});

test('Count By binds one or more ordered value-domain fields from the same point table and survives export', () => {
  const { config, kpi } = fixture();
  const points = config.dataSources[1];
  config.valueEnums = [{ id: 'modes', name: 'Travel modes', options: ['Car', 'Bus'] }];
  points.fields.push(
    { ...field('mode'), dataType: 'enum', enumId: 'modes', options: ['Car', 'Bus'] },
    { ...field('causes'), dataType: 'collection', collectionItemType: 'enum', options: ['Traffic', 'Weather'] }
  );
  const transfer: LinkTransfer = { operator: 'P2L_COUNTBY', targetNetwork: 'OSM', groupByFieldIds: ['causes', 'mode'] };
  const src = citation(points, transfer);
  kpi.sources = [src];
  kpi.linkNetwork = 'OSM';
  assert.equal(sourceTransferIssue(config, src), undefined);
  assert.equal(linkConfigurationIssue(config), undefined);
  assert.deepEqual(countByDomainFields(points, transfer).map(field => field.name), ['causes', 'mode']);
  const bound = (fieldId: string) => ({ type: 'dataField' as const, dataSourceId: points.id, fieldId });
  const expected = { operator: 'P2L_COUNTBY', arguments: ['OSM', points.id, bound('v'), [bound('causes'), bound('mode')]] };
  assert.deepEqual(sourceTransferCall(config, src), expected);
  assert.equal(createTransferCall('P2L_COUNTBY', 'OSM', points.id, bound('v')), undefined);
  assert.equal(createTransferCall('P2L_COUNTBY', 'OSM', points.id, bound('v'), [{ ...bound('mode'), dataSourceId: 'other' }]), undefined);
  const roundTrip = repairConfig(JSON.parse(JSON.stringify(prepareForExport(config)))).config;
  const source = roundTrip.kpis[0].sources[0];
  assert.equal(source.type, 'dataField');
  assert.deepEqual(source.transfer, transfer);
  assert.deepEqual(sourceTransferCall(roundTrip, source), expected);
  const repaired = repairConfig({ ...config, kpis: [{ ...kpi, status: 'invalid' }] }).config.kpis[0].sources[0];
  assert.equal(repaired.type, 'dataField');
  assert.deepEqual(repaired.transfer, transfer);
  transfer.groupByFieldIds = ['mode'];
  assert.deepEqual(sourceTransferCall(config, src)?.arguments[3], [bound('mode')]);
});

test('Count By reconciles deleted or retyped grouping fields, removes duplicates and blocks an empty selection', () => {
  const { config, kpi, value } = fixture();
  const points = config.dataSources[1];
  points.fields.push({ ...field('role'), dataType: 'enum', options: ['Driver', 'Rider'] });
  value.fields.push({ ...field('elsewhere'), dataType: 'enum', options: ['A', 'B'] });
  const transfer: LinkTransfer = {
    operator: 'P2L_COUNTBY', targetNetwork: 'TDM', groupByFieldIds: ['missing', 'elsewhere', 'role', 'v', 'role']
  };
  const src = citation(points, transfer);
  kpi.sources = [src];
  kpi.linkNetwork = 'OSM';
  assert.match(sourceTransferIssue(config, src)!, /value-domain/);
  assert.match(linkConfigurationIssue(config)!, /Count By/);
  assert.equal(sourceTransferCall(config, src), undefined);
  assert.equal(sourceTransferCall(config, citation(value, transfer)), undefined);
  const reconciled = reconcileLinkTransfers(config);
  const kept = reconciled.kpis[0].sources[0] as KpiDataFieldSource;
  assert.deepEqual(kept.transfer?.groupByFieldIds, ['role']);
  assert.equal(linkConfigurationIssue(reconciled), undefined);
  points.fields[2] = { ...points.fields[2], dataType: 'collection', collectionItemType: 'text' };
  const incomplete = reconcileLinkTransfers(reconciled);
  const pending = incomplete.kpis[0].sources[0] as KpiDataFieldSource;
  assert.deepEqual(pending.transfer, { operator: 'P2L_COUNTBY', targetNetwork: 'TDM' });
  assert.match(linkConfigurationIssue(incomplete)!, /Count By/);
  assert.equal(sourceTransferCall(incomplete, pending), undefined);
  transfer.operator = 'P2L_COUNT';
  const plain = reconcileLinkTransfers(config).kpis[0].sources[0] as KpiDataFieldSource;
  assert.equal(plain.transfer?.groupByFieldIds, undefined);
});

test('both point counts append the authored IF after required arguments and retain unconditional signatures', () => {
  const { config, kpi } = fixture();
  const points = config.dataSources[1];
  points.fields.push({ ...field('mode'), dataType: 'enum', options: ['Bus', 'Car'] });
  kpi.linkNetwork = 'OSM';
  const ref = (fieldId: string) => ({ type: 'dataField' as const, dataSourceId: points.id, fieldId });
  for (const operator of ['P2L_COUNT', 'P2L_COUNTBY'] as const) {
    const transfer: LinkTransfer = { operator, targetNetwork: 'OSM', ...(operator === 'P2L_COUNTBY' ? { groupByFieldIds: ['mode'] } : {}) };
    const src = citation(points, transfer);
    kpi.sources = [src];
    const required = ['OSM', points.id, ref('v'), ...(operator === 'P2L_COUNTBY' ? [[ref('mode')]] : [])];
    assert.deepEqual(sourceTransferCall(config, src)?.arguments, required);
    for (const fieldId of [src.fieldId, 'w']) {
      const latex = ' x_{t} ';
      const condition = { fields: [{ fieldId, latex }], expression: ' x_{t} > 10 ' };
      transfer.condition = condition;
      assert.equal(linkConfigurationIssue(config), undefined);
      const expected = [...required, { type: 'if', field: ref(fieldId), latex, expression: condition.expression }];
      assert.deepEqual(sourceTransferCall(config, src)?.arguments, expected);
      const saved = repairConfig(JSON.parse(JSON.stringify(prepareForExport(config)))).config;
      const reloaded = saved.kpis[0].sources[0] as KpiDataFieldSource;
      assert.deepEqual(reloaded.transfer?.condition, condition);
      assert.deepEqual(sourceTransferCall(saved, reloaded)?.arguments, expected);
    }
  }
});

test('enabled IF drafts block saves and stay enabled after malformed import, missing fields, or reload', () => {
  const { config, kpi } = fixture();
  const points = config.dataSources[1];
  const transfer: LinkTransfer = { operator: 'P2L_COUNT', targetNetwork: 'TMC' };
  const src = citation(points, transfer);
  kpi.sources = [src];
  kpi.linkNetwork = 'OSM';
  transfer.condition = { fields: [{ fieldId: '', latex: '' }], expression: '' };
  assert.match(linkConfigurationIssue(config)!, /field.*IF/i);
  assert.equal(sourceTransferCall(config, src), undefined);
  transfer.condition = { fields: [{ fieldId: 'w', latex: ' ' }], expression: 'x>1' };
  assert.match(linkConfigurationIssue(config)!, /symbol.*IF/i);
  transfer.condition = { fields: [{ fieldId: 'w', latex: 'x' }], expression: '  ' };
  assert.match(linkConfigurationIssue(config)!, /IF.*expression/i);
  transfer.condition.expression = 'x>1';
  points.fields = points.fields.filter(f => f.id !== 'w');
  assert.match(linkConfigurationIssue(config)!, /field.*IF/i);
  const saved = repairConfig(JSON.parse(JSON.stringify(prepareForExport(config)))).config;
  const pending = saved.kpis[0].sources[0] as KpiDataFieldSource;
  assert.deepEqual(pending.transfer?.condition, { fields: [{ fieldId: '', latex: 'x' }], expression: 'x>1' });
  assert.equal(sourceTransferCall(saved, pending), undefined);
  assert.match(linkConfigurationIssue(saved)!, /IF/);
  for (const rawCondition of [null, { expression: 'x>2' }]) {
    const imported = repairConfig({ ...config, kpis: [{ ...kpi, sources: [{ ...src, transfer: { ...transfer, condition: rawCondition } }] }] }).config;
    const importedSource = imported.kpis[0].sources[0] as KpiDataFieldSource;
    assert.deepEqual(importedSource.transfer?.condition, { fields: [{ fieldId: '', latex: '' }], expression: rawCondition?.expression ?? '' });
    assert.equal(sourceTransferCall(imported, importedSource), undefined);
    assert.match(linkConfigurationIssue(imported)!, /IF/);
  }
});

test('only point count citations retain IF conditions, and upgrading an unconditional v64 count preserves its call', () => {
  const { config, kpi } = fixture();
  const condition = { fields: [{ fieldId: 'v', latex: 'n' }], expression: 'n>0' };
  kpi.sources = [citation(config.dataSources[1], { targetNetwork: 'TDM', operator: 'P2L_SUM', condition })];
  kpi.displayTransfer = Object.assign({ targetNetwork: 'OSM' as const, operator: 'L2L_AVG' as const }, { condition });
  kpi.spatialScales.region = { ...kpi.spatialScales.region, applicable: true,
    areaTransfer: Object.assign({ operator: 'L2A_MIN' as const }, { condition }) };
  const clean = repairConfig(config).config.kpis[0];
  assert.ok(!('condition' in (clean.sources[0] as KpiDataFieldSource).transfer!));
  assert.ok(!('condition' in clean.displayTransfer!));
  assert.ok(!('condition' in clean.spatialScales.region.areaTransfer!));
  const src = citation(config.dataSources[1], { targetNetwork: 'TDM', operator: 'P2L_COUNT' });
  kpi.sources = [src];
  const old = { ...prepareForExport(config), schemaVersion: 64 };
  const upgraded = repairConfig(old).config;
  assert.deepEqual(upgraded, { ...old, schemaVersion: CURRENT_SCHEMA_VERSION });
  assert.deepEqual(sourceTransferCall(upgraded, upgraded.kpis[0].sources[0] as KpiDataFieldSource), sourceTransferCall(config, src));
});

test('both point counts bind an ordered list of IF fields to one expression and retain the singleton call format', () => {
  const { config, kpi } = fixture();
  const points = config.dataSources[1];
  points.fields.push({ ...field('mode'), dataType: 'enum', options: ['Bus', 'Car'] });
  kpi.linkNetwork = 'OSM';
  const ref = (fieldId: string) => ({ type: 'dataField' as const, dataSourceId: points.id, fieldId });
  const fields = [{ fieldId: 'w', latex: ' x ' }, { fieldId: 'v', latex: 'y' }];
  const expression = ' x + y > 10 ';
  for (const operator of ['P2L_COUNT', 'P2L_COUNTBY'] as const) {
    const condition = { fields: [...fields], expression };
    const transfer = { targetNetwork: 'TDM' as const, operator, condition, ...(operator === 'P2L_COUNTBY' ? { groupByFieldIds: ['mode'] } : {}) };
    const src = citation(points, transfer);
    kpi.sources = [src];
    const required = ['TDM', points.id, ref('v'), ...(operator === 'P2L_COUNTBY' ? [[ref('mode')]] : [])];
    const bound = fields.map(({ fieldId, latex }) => ({ field: ref(fieldId), latex }));
    const multi = { type: 'if' as const, fields: bound, expression };
    assert.equal(linkConfigurationIssue(config), undefined);
    assert.deepEqual(sourceTransferCall(config, src)?.arguments, [...required, multi]);
    assert.deepEqual(countConditionArgumentFields(multi), bound);
    const saved = repairConfig(JSON.parse(JSON.stringify(prepareForExport(config)))).config;
    const reloaded = saved.kpis[0].sources[0] as KpiDataFieldSource;
    assert.deepEqual(reloaded.transfer?.condition, condition);
    assert.deepEqual(sourceTransferCall(saved, reloaded)?.arguments, [...required, multi]);
    condition.fields = [fields[1]];
    const single = { type: 'if' as const, ...bound[1], expression };
    assert.deepEqual(sourceTransferCall(config, src)?.arguments, [...required, single]);
    assert.deepEqual(countConditionArgumentFields(single), [bound[1]]);
  }
});

test('IF bindings must have unique fields and symbols, and losing one field preserves the other bindings and expression', () => {
  const { config, kpi } = fixture();
  const points = config.dataSources[1];
  const first = { fieldId: 'v', latex: 'x' };
  const second = { fieldId: 'w', latex: 'y' };
  const expression = 'x + y > 0';
  const transfer: LinkTransfer = { operator: 'P2L_COUNT', targetNetwork: 'TDM' };
  const src = citation(points, transfer);
  kpi.sources = [src];
  kpi.linkNetwork = 'OSM';
  for (const [fields, issue] of [
    [[], /field/i], [[first, { ...second, fieldId: '' }], /field/i],
    [[first, { ...second, fieldId: first.fieldId }], /distinct fields/i],
    [[first, { ...second, latex: ' ' }], /symbol/i], [[first, { ...second, latex: ' x ' }], /distinct.*symbol/i]
  ] as const) {
    transfer.condition = { fields: [...fields], expression };
    assert.match(linkConfigurationIssue(config)!, issue);
    assert.equal(sourceTransferCall(config, src), undefined);
    const reload = repairConfig(prepareForExport(config)).config;
    assert.deepEqual((reload.kpis[0].sources[0] as KpiDataFieldSource).transfer?.condition, transfer.condition);
  }
  transfer.condition = { fields: [first, second], expression };
  points.fields = points.fields.filter(field => field.id !== 'w');
  const saved = reconcileLinkTransfers(config);
  const pending = saved.kpis[0].sources[0] as KpiDataFieldSource;
  assert.deepEqual(pending.transfer?.condition, { fields: [first, { fieldId: '', latex: 'y' }], expression });
  assert.match(linkConfigurationIssue(saved)!, /field/i);
  assert.equal(sourceTransferCall(saved, pending), undefined);
});

test('schema 65 upgrades singleton conditions without changing their authored symbols, expressions, or enabled state', () => {
  const { config, kpi } = fixture();
  const points = config.dataSources[1];
  kpi.linkNetwork = 'OSM';
  kpi.sources = [citation(points, { operator: 'P2L_COUNT', targetNetwork: 'TDM' })];
  const current = prepareForExport(config);
  const base = current.kpis[0];
  const src = base.sources[0] as KpiDataFieldSource;
  for (const singleton of [{ fieldId: 'w', latex: ' n ', expression: ' n>1 ' },
    { fieldId: 'deleted', latex: 'n', expression: 'n>1' }, { fieldId: '', latex: '', expression: '' }]) {
    const source = { ...src, transfer: { ...src.transfer, condition: singleton } };
    for (const fastPath of [true, false]) {
      const input = { ...current, schemaVersion: 65, kpis: [{ ...base, status: fastPath ? base.status : 'old status', sources: [source] }] };
      const migrated = repairConfig(input).config;
      if (fastPath) {
        assert.equal(migrated.dataSources[0], input.dataSources[0]);
        if (singleton.fieldId === 'w') assert.equal(migrated.dataSources, input.dataSources);
      }
      const saved = migrated.kpis[0].sources[0] as KpiDataFieldSource;
      const fieldId = singleton.fieldId === 'deleted' ? '' : singleton.fieldId;
      assert.deepEqual(saved.transfer?.condition, { fields: [{ fieldId, latex: singleton.latex }], expression: singleton.expression });
      assert.equal(Boolean(sourceTransferCall(migrated, saved)), fieldId === 'w');
      assert.deepEqual(repairConfig(migrated).config, migrated);
    }
  }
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

test('v61 migration retains a configured display source and clears only incompatible or ambiguous area bindings', () => {
  const { config, kpi } = fixture();
  kpi.name = 'Link volume';
  kpi.displayTransfer = { targetNetwork: 'OSM', sourceNetwork: 'TMC', operator: 'L2L_SUM' };
  const region = { ...kpi.spatialScales.region, applicable: true, formula: 'original', rightExpression: 'original', aggregationMethod: 'Existing explanation' };
  const annotations = { resultLatex: 'areaValue', postExpression: 'areaValue / 100' };
  kpi.spatialScales.region = { ...region, areaTransfer: { sourceNetwork: 'Rhino', operator: 'L2A_SUMW', weight: { type: 'dataField', dataSourceId: 'volumes', fieldId: 'w' }, ...annotations } };
  kpi.spatialScales.cell = { ...region, areaTransfer: { operator: 'L2A_MIN' } };
  kpi.spatialScales.taz = { ...region, areaTransfer: { sourceNetwork: 'TMC', operator: 'L2A_MAX' } };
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
  assert.equal(displayTransferCall(reload.config, saved)?.arguments[1], 'TMC');
  assert.equal(areaTransferCall(reload.config, saved, 'region'), undefined);
  assert.equal(areaTransferCall(reload.config, saved, 'taz')?.arguments[1], 'TMC');
  assert.deepEqual(repairConfig(reload.config).warnings, []);
});

test('legacy v61 selection prioritizes display, native OSM, a configured area source, then the first canonical network', () => {
  const { config, kpi } = fixture();
  const load = (networks: string[]) => repairConfig({ ...config, schemaVersion: 61, kpis: [{ ...kpi, linkNetwork: undefined, linkNetworks: networks }] }).config.kpis[0];
  kpi.spatialScales.region = { ...kpi.spatialScales.region, applicable: true, areaTransfer: { operator: 'L2A_MIN', sourceNetwork: 'Rhino' } };
  assert.equal(load(['Rhino', 'TMC']).linkNetwork, 'Rhino');
  assert.equal(load(['Rhino', 'OSM']).linkNetwork, 'OSM');
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_AVG', sourceNetwork: 'TMC' };
  assert.equal(load(['Rhino', 'OSM', 'TMC']).linkNetwork, 'TMC');
  delete kpi.displayTransfer;
  delete kpi.spatialScales.region.areaTransfer;
  assert.equal(load(['Rhino', 'TMC']).linkNetwork, 'TMC');
  assert.equal(load(['Rhino', 'Rhino']).linkNetwork, 'Rhino');
  assert.equal(load([]).linkNetwork, undefined);
});

test('source transfer migration preserves old L2L result symbols and equations, disambiguates raw symbols, and leaves points alone', () => {
  const { config, kpi, value } = fixture();
  const src = citation(value, { targetNetwork: 'TDM', operator: 'L2L_SUM' });
  const point = citation(config.dataSources[1], { targetNetwork: 'OSM', operator: 'P2L_AVG' });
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
    ...citation(value, { targetNetwork: 'TMC', operator: 'L2L_MAX' }), id: 'v-' + slot,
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
  kpi.sources = [citation(value, { targetNetwork: 'TDM', operator: 'L2L_MAX', resultLatex: 'targetValue' })];
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_SUM', resultLatex: 'displayValue', postExpression: ' displayValue / 60 ' };
  kpi.spatialScales.region = { ...kpi.spatialScales.region, applicable: true, areaTransfer: { operator: 'L2A_MAX', resultLatex: 'zoneValue', postExpression: '100 * zoneValue' } };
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
  assert.deepEqual(areaTransferCall(config, kpi, 'region')?.arguments, ['region', 'Rhino', {
    type: 'equation', kpiId: kpi.id, groupIndex: 0, itemIndex: 0, latex: 'W_{Link}'
  }, weight]);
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
  assert.deepEqual(displayTransferCall(config, kpi)?.arguments, ['OSM', 'Rhino', {
    type: 'equation', kpiId: kpi.id, groupIndex: 0, itemIndex: 0, latex: 'W_{Link}'
  }, kpi.displayTransfer.weight]);
  const roundTrip = repairConfig(JSON.parse(JSON.stringify(prepareForExport(config)))).config;
  assert.deepEqual(roundTrip.kpis[0].displayTransfer, kpi.displayTransfer);
  kpi.description.formulas = [];
  assert.equal(reconcileLinkTransfers(config).kpis[0].displayTransfer?.weight, undefined);
  kpi.linkNetwork = 'OSM';
  assert.equal(displayTransferIssue(config, kpi), undefined);
  assert.equal(reconcileLinkTransfers(config).kpis[0].displayTransfer, undefined);
});

test('default input follows the last authored equation across groups, including duplicate or untagged left sides', () => {
  const { config, kpi } = fixture();
  const blank = { tag: '', formula: '', leftExpression: '', rightExpression: '', generalExplanation: '', terms: [] };
  const eq = { ...blank, formula: 'x = 1', leftExpression: 'x', rightExpression: '1' };
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_SUM' };
  kpi.description.formulas = [{ name: 'First', items: [eq] }, { name: 'Final', items: [eq, blank] }];
  assert.equal(defaultTransferInputLatex(kpi), 'x');
  assert.deepEqual(displayTransferCall(config, kpi)?.arguments[2], { type: 'equation', kpiId: kpi.id, groupIndex: 1, itemIndex: 0, latex: 'x' });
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
  const src = citation(value, { targetNetwork: 'TMC', operator: 'L2L_MAX', resultLatex: 'target_v' });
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
  kpi.spatialScales.region.areaTransfer = { operator: 'L2A_MIN', inputLatex: 'target_v' };
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_MAX', inputLatex: ' y ' };
  assert.deepEqual(transferInputOptions(config, kpi).map(o => o.latex), ['v', 'target_v', 'c', 'n', 'f(x)', 'k', 'y', 'z']);
  assert.deepEqual(displayTransferCall(config, kpi)?.arguments[2], { type: 'equation', kpiId: kpi.id, groupIndex: 0, itemIndex: 0, latex: 'y' });
  assert.deepEqual(areaTransferCall(config, kpi, 'region')?.arguments[2], { type: 'source', kpiId: kpi.id, sourceId: src.id, latex: 'target_v', variant: 'conflated' });
  assert.deepEqual(resolveTransferInput(config, kpi, 'v'), { type: 'source', kpiId: kpi.id, sourceId: src.id, latex: 'v', variant: 'original' });
  for (const source of kpi.sources.slice(1)) assert.deepEqual(resolveTransferInput(config, kpi, source.latex), {
    type: 'source', kpiId: kpi.id, sourceId: source.id, latex: source.latex
  });
  assert.deepEqual(sourceTransferCall(config, src)?.arguments[2], { type: 'dataField', dataSourceId: value.id, fieldId: 'v' });
  src.transfer!.resultLatex = 'renamed';
  assert.equal(resolveTransferInput(config, kpi, 'target_v'), undefined);
  assert.match(linkConfigurationIssue(config)!, /Region aggregation.*transfer input/);
  assert.equal(areaTransferCall(config, kpi, 'region'), undefined);
  const restored = repairConfig(JSON.parse(JSON.stringify(prepareForExport(config)))).config;
  assert.equal(restored.kpis[0].displayTransfer?.inputLatex, ' y ');
  assert.equal(restored.kpis[0].spatialScales.region.areaTransfer?.inputLatex, 'target_v');
  assert.deepEqual(mapTransferExpressions(kpi.spatialScales.region.areaTransfer, text => text.replace('target_v', 'renamed')),
    { operator: 'L2A_MIN', inputLatex: 'renamed' });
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
