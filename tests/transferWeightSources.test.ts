import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import { createBlankConfig, createBlankKpi, prepareForExport, repairConfig } from '../src/configSchema.ts';
import { buildKpiExcelRows, createKpiExcelWorkbook, type KpiExcelColumnKey } from '../src/excelExport.ts';
import { effectiveKpiSources } from '../src/kpiSourceDependencies.ts';
import { kpiCatalogChangeAffectsRow } from '../src/kpiCatalogChanges.ts';
import { traceKpiSupport } from '../src/kpiSupport.ts';
import { reconcileKpiScenarios } from '../src/scenarios.ts';
import { sourceFilterEntry, sourceTableFilterKey } from '../src/sourceFilters.ts';
import { sourceStatus } from '../src/sourceStatus.ts';
import { buildSystematicJsonExport } from '../src/systematicJsonExport.ts';
import { resolveTransferInput } from '../src/transferInput.ts';
import { buildTableSchemaJsonExport } from '../src/tableSchemaJsonExport.ts';
import { moveTableField, separatedTransferFields } from '../src/tableFieldMove.ts';
import { CURRENT_SCHEMA_VERSION, type DataSourceField, type KpiDataFieldSource, type KpiMetric, type KpiPoolConfig, type LinkNetwork, type TransferWeight } from '../src/types.ts';

const weight = (dataSourceId: string, fieldId: string) => ({ type: 'dataField', dataSourceId, fieldId } as const);
const field = (id: string, status: DataSourceField['status'] = 'Ready'): DataSourceField => ({
  id, name: id, status, dataType: 'number', valueUnit: '', options: [], meaning: '', details: '', preferredLatex: '', preprocessingNeeded: false
});
const table = (id: string, linkNetwork: LinkNetwork, fields: DataSourceField[]) => ({
  id, name: id, spatialUnit: 'Link', linkNetwork, fields, fieldGroups: []
});

function fixture() {
  const config = createBlankConfig();
  config.dataSources = [
    table('observations', 'TMC', [field('speed'), field('count', 'Partial')]),
    table('model', 'TDM', [{ ...field('travel', 'Stand-In'), derived: true }]),
    table('other-model', 'TDM', []),
    table('other-observations', 'TMC', [])
  ];
  const source: KpiDataFieldSource = {
    ...weight('observations', 'speed'), id: 'speed-citation', latex: 'v',
    transfer: { targetNetwork: 'TDM', operator: 'L2L_RATE', weight: weight('observations', 'count') }
  };
  const kpi = {
    ...createBlankKpi(), id: 'speed', name: 'Network speed', linkNetwork: 'TDM' as const, sources: [source],
    displayTransfer: { targetNetwork: 'OSM' as const, operator: 'L2L_RATE' as const, weight: weight('model', 'travel') as TransferWeight }
  };
  kpi.spatialScales.link = { ...kpi.spatialScales.link, applicable: true, isBasicUnit: true };
  const dependent = { ...createBlankKpi(), id: 'downstream', sources: [{ type: 'kpi' as const, id: 'k', kpiId: kpi.id, latex: 's' }] };
  config.kpis = [kpi, dependent];
  return { config, kpi, dependent };
}

test('both transfer weights count as table sources in readiness, support, filters and exports', () => {
  const { config, kpi, dependent } = fixture();
  assert.deepEqual(effectiveKpiSources(kpi).map((item) => [item.type === 'dataField' && item.fieldId, !!item.isTransferWeight]),
    [['speed', false], ['count', true], ['travel', true]]);
  assert.equal(kpi.sources.length, 1);
  assert.equal(sourceStatus(config, dependent), 'Stand-In');
  const filter = sourceFilterEntry(config, kpi);
  assert.equal(filter.status, 'Stand-In');
  assert.ok(filter.keys.has(sourceTableFilterKey('model')));
  assert.ok(filter.flags.has('derived'));
  for (const target of [weight('model', 'travel'), weight('observations', 'count')]) {
    assert.deepEqual(traceKpiSupport(config, target).map(({ kpiId, direct }) => [kpiId, !!direct]), [['speed', true], ['downstream', false]]);
  }
  const [excel] = buildKpiExcelRows(config, [kpi], { userGroups: [], useCases: [], performanceAreas: [] });
  assert.equal(excel.sourceStatus, 'Stand-In');
  assert.deepEqual(excel.sourceItems?.map((item) => item.status), ['Ready', 'Partial', 'Stand-In']);
  assert.match(excel.source!, /TMC Link conflated to TDM Link/);
  assert.match(excel.source!, /travel.*transfer weight/);
  const report = buildSystematicJsonExport(config, [kpi]);
  assert.equal(report.KPIs[0].Source.length, 3);
  assert.deepEqual(report.KPIs[0].DisplayTransfer?.call, {
    transfer_type: 'L2L', operator: 'Rate', target_layer: 'OSM', source_layer: 'TDM', source: { type: 'kpiResult', kpiId: kpi.id }, weight: weight('model', 'travel')
  });
  const exportedSource = report.KPIs[0].Source[0];
  assert.equal(exportedSource.type, 'dataField');
  assert.deepEqual(exportedSource.transfer?.call, {
    transfer_type: 'L2L', operator: 'Rate', target_layer: 'TDM', source_layer: 'TMC', source: weight('observations', 'speed'), weight: weight('observations', 'count')
  });
  assert.equal(report.KPIs[0].LinkNetwork, 'TDM');
  assert.equal(buildTableSchemaJsonExport(config).PreprocessedConstants.observations.LinkNetwork, 'TMC');
});

test('turning off target sharing suspends the stored share field as a dependency', () => {
  const { config, kpi } = fixture();
  config.dataSources.push({ id: 'zones', name: 'Zones', spatialUnit: 'TAZ', fieldGroups: [], fields: [field('share', 'Unavailable')] });
  const share = weight('zones', 'share');
  const area = kpi.spatialScales.taz;
  area.applicable = true;
  area.areaTransfer = { operator: 'L2Z_COUNT', targetSharing: false, targetWeights: share };
  assert.deepEqual(traceKpiSupport(config, share), []);
  assert.equal(sourceStatus(config, kpi), 'Stand-In');
  delete area.areaTransfer.targetSharing;
  assert.ok(traceKpiSupport(config, share)[0].direct);
  assert.equal(sourceStatus(config, kpi), 'Unavailable');
});

test('Sub-Region ignores legacy share dependencies before repair and keeps contribution weights', () => {
  const { config, kpi } = fixture();
  config.dataSources.push({ id: 'zones', name: 'Zones', spatialUnit: 'Sub-Region', fieldGroups: [], fields: [field('share', 'Unavailable')] });
  config.dataSources[1].fields.push(field('volume'));
  const share = weight('zones', 'share');
  const contribution = weight('model', 'volume');
  const zone = kpi.spatialScales.subRegion;
  zone.applicable = true;
  for (const operator of ['L2Z_COUNT', 'L2Z_QUANTITY'] as const) {
    zone.areaTransfer = { operator, weight: contribution, targetWeights: share };
    assert.deepEqual(traceKpiSupport(config, share), []);
    assert.ok(traceKpiSupport(config, contribution)[0].direct);
    assert.equal(sourceStatus(config, kpi), 'Stand-In');
    const transfer = buildSystematicJsonExport(config, [kpi]).KPIs[0]['Spatial Scales'].subRegion.areaTransfer;
    assert.equal(transfer.targetSharing, false);
    assert.equal(transfer.call.target_sharing, false);
    assert.deepEqual(transfer.call.weight, contribution);
    assert.ok(!('targetWeights' in transfer));
    assert.ok(!('target_weights' in transfer.call));
  }
});

test('schema 68 upgrades preserve weights, and both weight roles survive reload, JSON and Excel', () => {
  const { config, kpi } = fixture();
  const original = { targetNetwork: 'TDM' as const, operator: 'L2L_QUANTITY' as const, valueLengthProp: false,
    weight: weight('observations', 'count'), targetWeights: weight('model', 'travel') };
  kpi.sources[0].transfer = original;
  const upgraded = repairConfig({ ...config, schemaVersion: 68 }).config;
  assert.equal(upgraded.schemaVersion, CURRENT_SCHEMA_VERSION);
  const source = upgraded.kpis[0].sources[0] as KpiDataFieldSource;
  assert.deepEqual(source.transfer, original);
  upgraded.dataSources.find(table => table.id === 'other-observations')!.fields.push(field('volume'));
  for (const operator of ['L2L_QUANTITY', 'L2L_COUNT'] as const) {
    const contribution = weight('other-observations', 'volume');
    const share = weight('model', 'travel');
    source.transfer = { operator, targetNetwork: 'TDM', weight: contribution, targetWeights: share };
    const saved = repairConfig(JSON.parse(JSON.stringify(prepareForExport(upgraded)))).config;
    const metric = saved.kpis[0];
    assert.deepEqual((metric.sources[0] as KpiDataFieldSource).transfer, source.transfer);
    const exported = buildSystematicJsonExport(saved, [metric]).KPIs[0].Source[0];
    assert.equal(exported.type, 'dataField');
    assert.deepEqual(exported.transfer?.call?.weight, contribution);
    assert.deepEqual(exported.transfer?.call?.target_weights, share);
    const [row] = buildKpiExcelRows(saved, [metric], { userGroups: [], useCases: [], performanceAreas: [] });
    assert.match(row.sourceConflations!, /weight=other-observations\.volume, target_weights=model\.travel/);
    saved.dataSources.find(table => table.id === 'other-observations')!.linkNetwork = 'Rhino';
    const invalid = repairConfig(saved).config.kpis[0].sources[0] as KpiDataFieldSource;
    assert.equal(invalid.transfer?.weight, null);
    assert.deepEqual(invalid.transfer?.targetWeights, share);
  }
});

test('JSON and Excel include length overrides, including false on a Quantity source', () => {
  const { config, kpi } = fixture();
  kpi.sources[0].transfer = { targetNetwork: 'TDM', operator: 'L2L_QUANTITY', valueLengthProp: false };
  Object.assign(kpi.displayTransfer, { operator: 'L2L_QUALITY', valueLengthProp: true, weightLengthProp: true });
  kpi.spatialScales.taz = { ...kpi.spatialScales.taz, applicable: true, areaTransfer: {
    operator: 'L2Z_RATE', weight: weight('model', 'travel'), weightLengthProp: true
  } };
  const report = buildSystematicJsonExport(config, [kpi]);
  const metric = report.KPIs[0];
  const source = metric.Source[0];
  assert.equal(source.type, 'dataField');
  assert.equal(source.transfer?.call?.value_length_prop, false);
  assert.equal(metric.DisplayTransfer?.call?.value_length_prop, true);
  assert.equal(metric.DisplayTransfer?.call?.weight_length_prop, true);
  assert.equal(metric['Spatial Scales'].taz.areaTransfer.call.weight_length_prop, true);
  const [row] = buildKpiExcelRows(config, [kpi], { userGroups: [], useCases: [], performanceAreas: [] });
  assert.match(row.sourceConflations!, /value_length_prop=false/);
  assert.match(row.displayConflation!, /L2L_QUALITY\(.*value_length_prop=true, weight_length_prop=true\)/);
  assert.match(row.displayConflation!, /L2Z_RATE\(.*weight_length_prop=true\)/);
});

test('the reporting export binds point layers and equation weights and preserves unfinished transfer selections', () => {
  const { config, kpi } = fixture();
  config.dataSources[0].spatialUnit = 'Point';
  delete config.dataSources[0].linkNetwork;
  const lhs = 'w_{Link}';
  kpi.description.formulas = [{ name: 'Traffic', items: [{
    tag: '', formula: lhs + ' = 1', leftExpression: lhs, rightExpression: '1', generalExplanation: '', terms: []
  }] }];
  kpi.displayTransfer.weight = { type: 'equation', leftExpression: lhs };
  kpi.sources[0].transfer = { targetNetwork: 'TDM', operator: 'P2L_QUANTITY' };
  const [exported] = buildSystematicJsonExport(config, [kpi]).KPIs;
  const source = exported.Source[0];
  assert.equal(source.type, 'dataField');
  assert.deepEqual(source.transfer?.call, { transfer_type: 'P2L', operator: 'Quantity', target_layer: 'TDM', source_layer: 'observations', source: weight('observations', 'speed') });
  assert.deepEqual(exported.DisplayTransfer?.call?.weight, { type: 'equation', leftExpression: lhs });
  kpi.sources[0].transfer = { targetNetwork: 'TDM', operator: 'P2L_QUALITY', weight: null };
  const partial = JSON.parse(JSON.stringify(buildSystematicJsonExport(config, [kpi]))).KPIs[0].Source[0];
  assert.deepEqual(partial.transfer, { targetNetwork: 'TDM', operator: 'P2L_QUALITY', weight: null });
});

test('weights shared with explicit sources count once and equation weights add no table field', () => {
  const { config, kpi, dependent } = fixture();
  kpi.sources.push({ ...weight('observations', 'count'), id: 'count-citation', latex: 'c' });
  kpi.displayTransfer.weight = { type: 'equation', leftExpression: 'w_{Link}' };
  assert.deepEqual(effectiveKpiSources(kpi), kpi.sources);
  assert.equal(sourceStatus(config, dependent), 'Partial');
  assert.equal(sourceFilterEntry(config, kpi).keys.has(sourceTableFilterKey('model')), false);
  assert.deepEqual(traceKpiSupport(config, weight('model', 'travel')), []);
});

test('moving a value or its weight preserves bindings between compatible tables', () => {
  const { config } = fixture();
  assert.equal(moveTableField(config, 'observations', 'speed', 'other-model').moved, false);
  assert.deepEqual(separatedTransferFields(config, 'model', 'travel'), { grouping: 0, conditions: 0, pointHints: 0 });
  const movedDisplay = moveTableField(config, 'model', 'travel', 'other-model');
  assert.equal(movedDisplay.moved, true);
  assert.deepEqual(movedDisplay.config.kpis[0].displayTransfer?.weight, weight('other-model', 'travel'));
  for (const id of ['speed', 'count']) {
    assert.deepEqual(separatedTransferFields(config, 'observations', id), { grouping: 0, conditions: 0, pointHints: 0 });
    const result = moveTableField(config, 'observations', id, 'other-observations');
    assert.equal(result.moved, true);
    const source = result.config.kpis[0].sources[0] as KpiDataFieldSource;
    assert.equal(source.transfer?.operator, 'L2L_RATE');
    assert.deepEqual(source.transfer?.weight, weight(id === 'count' ? 'other-observations' : 'observations', 'count'));
    assert.deepEqual((repairConfig(result.config).config.kpis[0].sources[0] as KpiDataFieldSource).transfer, source.transfer);
    assert.equal(source.dataSourceId, id === 'speed' ? 'other-observations' : 'observations');
  }
});

async function conflationSheet(config: KpiPoolConfig, columns: KpiExcelColumnKey[]) {
  const rows = buildKpiExcelRows(config, config.kpis, { userGroups: [], useCases: [], performanceAreas: [] });
  const zip = await JSZip.loadAsync(await createKpiExcelWorkbook('Test', rows, columns));
  return zip.file('xl/worksheets/sheet1.xml')!.async('string');
}

function cellText(sheet: string, address: string) {
  const cell = sheet.match(new RegExp(`<c r="${address}"[^>]*>([\\s\\S]*?)</c>`));
  assert.ok(cell, `Missing worksheet cell ${address}`);
  return [...cell[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((match) => match[1]).join('')
    .replaceAll('&amp;', '&');
}

test('Excel and JSON export all chosen arguments and dependencies on sources and results', async () => {
  const { config, kpi, dependent } = fixture();
  config.valueEnums = [{ id: 'modes', name: 'Travel modes', options: ['Car', 'Bus'] }];
  const domain = { ...field('mode', 'Partial'), dataType: 'enum' as const, enumId: 'modes' };
  config.dataSources.push({ id: 'events', name: 'Events', spatialUnit: 'Point', fieldGroups: [], fields: [field('event'), field('injuries'), domain] });
  const by = [weight('events', 'mode')];
  const filter = { syntax: 'sql' as const, fields: [{ field: weight('events', 'injuries'), alias: 'i' }, { field: by[0], alias: 'm' }], expression: "i = 1 AND m = 'Car'" };
  const citation: KpiDataFieldSource = { ...weight('events', 'event'), id: 'events-count', latex: 'n',
    transfer: { targetNetwork: 'OSM', operator: 'P2L_COUNT', weight: weight('events', 'injuries'), filter, by } };
  kpi.sources = [citation];
  const [source, ...deps] = buildSystematicJsonExport(config, [kpi]).KPIs[0].Source;
  assert.equal(source.type, 'dataField');
  assert.deepEqual(source.transfer?.call, {
    transfer_type: 'P2L', operator: 'Count', target_layer: 'OSM', source_layer: 'events',
    weight: weight('events', 'injuries'), filter, by: by[0]
  });
  assert.deepEqual(source.transfer?.resultDimensions?.map(dim => [dim.id, dim.options]), [['mode', ['Car', 'Bus']]]);
  assert.deepEqual(deps.filter(f => f.isTransferFilter).map(f => [f.type === 'dataField' && f.fieldId, !!f.isTransferBy, !!f.isTransferWeight]),
    [['injuries', false, true], ['mode', true, false]]);
  assert.deepEqual(traceKpiSupport(config, by[0]).map(kpi => kpi.kpiId), [kpi.id, dependent.id]);
  assert.deepEqual(resolveTransferInput(config, kpi, 'n_{mode}'), {
    type: 'source', kpiId: kpi.id, sourceId: citation.id, latex: 'n_{mode}', variant: 'conflated'
  });
  assert.equal(cellText(await conflationSheet(config, ['sourceConflations']), 'A4').replaceAll('&apos;', "'"),
    "P2L_COUNT(target_layer=OSM, source_layer=Events, weight=Events.injuries, filter=i = 1 AND m = 'Car' [i = Events.injuries, m = Events.mode], by=Events.mode)");

  config.dataSources[1].fields.push(domain);
  const binding = weight('model', 'mode');
  const options = { by: [binding], filter: { syntax: 'sql' as const, fields: [{ field: binding, alias: 'm' }], expression: "m = 'Car'" } };
  Object.assign(kpi.displayTransfer, options);
  kpi.spatialScales.taz = { ...kpi.spatialScales.taz, applicable: true, areaTransfer: { operator: 'L2Z_COUNT', ...options } };
  const report = buildSystematicJsonExport(config, [kpi]).KPIs[0];
  assert.deepEqual(report.DisplayTransfer?.call?.by, binding);
  assert.deepEqual(report.DisplayTransfer?.resultDimensions, source.transfer?.resultDimensions);
  assert.deepEqual(traceKpiSupport(config, binding).map(kpi => kpi.kpiId), [kpi.id, dependent.id]);
  const moved = moveTableField(config, 'model', 'mode', 'other-model').config;
  const after = moved.kpis[0];
  for (const transfer of [after.displayTransfer, after.spatialScales.taz.areaTransfer]) {
    assert.deepEqual(transfer?.by, [weight('other-model', 'mode')]);
    assert.deepEqual(transfer?.filter?.fields[0].field, weight('other-model', 'mode'));
  }
  assert.equal(cellText(await conflationSheet(moved, ['displayConflation']), 'A4').split('by=other-model.mode').length, 3);
});

test('JSON and Excel retain point bindings and export Sub-Region Count without legacy type or sharing options', async () => {
  const { config, kpi } = fixture();
  config.dataSources.push({ id: 'points', name: 'Crashes', spatialUnit: 'Point', fieldGroups: [],
    fields: [field('n'), field('bearing'), { ...field('road'), dataType: 'text' }] });
  const pointHints = { highway: weight('points', 'road'), heading: weight('points', 'bearing') };
  const source: KpiDataFieldSource = { id: 'n', ...weight('points', 'n'), latex: 'n',
    transfer: { operator: 'P2L_COUNT', targetNetwork: 'TDM', pointHints } };
  kpi.sources = [source];
  config.dataSources[1].fields[0].sources = [source];
  const legacy = { operator: 'L2Z_COUNT', targetSharing: true, targetZoneType: 'commissioner_precinct',
    targetWeights: weight('zones', 'share') } as const;
  kpi.spatialScales.subRegion = { ...kpi.spatialScales.subRegion, applicable: true, areaTransfer: legacy };
  const report = buildSystematicJsonExport(config, [kpi]);
  const definitions = report['Domain Definitions'];
  assert.equal(definitions['L3 Layer Names'].TMC, 'INRIX');
  assert.equal(definitions['L3 Layer Names'].Rhino, 'RHINO');
  assert.equal(definitions['L3 Layer Names'].corridor, 'Corridor Tags');
  assert.equal(definitions['L3 Layer Names'].region, 'Region');
  const zones = ['cell', 'taz', 'subRegion', 'region', 'corridor'];
  assert.deepEqual(definitions['L3 Targets'], {
    Point: ['TDM', 'OSM'], TMC: ['TDM', 'OSM', ...zones], Rhino: ['TDM', 'OSM', ...zones],
    TDM: ['OSM', 'Rhino', ...zones], OSM: zones
  });
  assert.ok(!('Sub-Region Types' in definitions));
  const area = report.KPIs[0]['Spatial Scales'].subRegion.areaTransfer;
  assert.deepEqual(JSON.parse(JSON.stringify(area)), {
    operator: 'L2Z_COUNT', targetSharing: false,
    call: { transfer_type: 'L2Z', operator: 'Count', target_layer: 'subRegion', source_layer: 'TDM', target_sharing: false }
  });
  assert.equal(definitions['Point Matching Fields'].heading.type, 'number');
  const primary = report.KPIs[0].Source[0];
  const processing = report['Data Sources'][1].fields[0].sources![0];
  for (const item of [primary, processing]) {
    assert.equal(item.type, 'dataField');
    assert.deepEqual(item.transfer?.call, {
      transfer_type: 'P2L', operator: 'Count', target_layer: 'TDM', source_layer: 'points', point_columns: pointHints
    });
  }
  const sheet = await conflationSheet(config, ['sourceConflations', 'displayConflation']);
  assert.equal(cellText(sheet, 'A4'), 'P2L_COUNT(target_layer=TDM, source_layer=Crashes, point_columns=[highway=Crashes.road, heading=Crashes.bearing])');
  assert.ok(cellText(sheet, 'B4').endsWith('L2Z_COUNT(target_layer=Sub-Region, source_layer=TDM, target_sharing=false)'));
});

test('optional Excel columns export named P2L and L2L arguments for each source citation and scenario', async () => {
  const { config, kpi } = fixture();
  config.dataSources[0].name = 'Speed & Flow';
  config.dataSources[0].category = 'Scenario Upstream';
  config.dataSources[1].name = 'Travel Model';
  config.dataSources.push({ id: 'sensors', name: 'Count stations', spatialUnit: 'Point', fields: [field('volume')], fieldGroups: [] });
  kpi.scenarioType = 'Inter-Scenario';
  kpi.scenarioNames = ['Baseline', 'Build'];
  const observation = kpi.sources[0];
  kpi.sources = [
    { ...observation, id: 'before', scenarioSlot: 0, latex: 'v_{0}' },
    { ...observation, id: 'after', scenarioSlot: 1, latex: 'v_{1}', transfer: { ...observation.transfer!, resultLatex: 'u_{1}' } },
    { ...weight('sensors', 'volume'), id: 'volume', latex: 'n', transfer: { targetNetwork: 'Rhino', operator: 'P2L_COUNT' } }
  ];
  config.kpis = [kpi];

  const sheet = await conflationSheet(config, ['displayConflation', 'sourceConflations', 'name']);
  assert.deepEqual(['A3', 'B3', 'C3'].map((address) => cellText(sheet, address)), ['Name', 'Source Conflations', 'Display Conflation']);
  assert.match(sheet, /<dimension ref="A1:C4"\/>/);
  const lines = cellText(sheet, 'B4').split('\n');
  assert.equal(lines.length, 3);
  for (const scenario of kpi.scenarioNames) {
    const line = lines.find((entry) => entry.includes(scenario));
    assert.ok(line, `Missing ${scenario} citation`);
    assert.ok(line.includes('L2L_RATE(target_layer=TDM, source_layer=TMC, source=Speed & Flow.speed, weight=Speed & Flow.count)'));
  }
  assert.ok(lines[0].endsWith('v_{0} (TMC Link) → v_{\\mathrm{TDM}, 0} (TDM Link)'));
  assert.ok(lines[1].endsWith('v_{1} (TMC Link) → u_{1} (TDM Link)'));
  assert.equal(lines[2], 'P2L_COUNT(target_layer=Rhino, source_layer=Count stations)');
  const [exported] = buildSystematicJsonExport(config, [kpi]).KPIs;
  const [before, after, points] = exported.Source;
  assert.equal(before.type, 'dataField');
  assert.equal(after.type, 'dataField');
  assert.equal(points.type, 'dataField');
  assert.deepEqual(before.transfer?.symbols, {
    original: { network: 'TMC', latex: 'v_{0}' }, conflated: { network: 'TDM', latex: 'v_{\\mathrm{TDM}, 0}' }
  });
  assert.deepEqual(after.transfer?.symbols, {
    original: { network: 'TMC', latex: 'v_{1}' }, conflated: { network: 'TDM', latex: 'u_{1}' }
  });
  assert.equal(points.transfer?.symbols, undefined);
  assert.deepEqual(points.transfer?.call, {
    transfer_type: 'P2L', operator: 'Count', target_layer: 'Rhino', source_layer: 'sensors'
  });
  assert.equal(cellText(sheet, 'C4'), 'L2L_RATE(target_layer=OSM, source_layer=TDM, source=Calculated KPI (Network speed), weight=Travel Model.travel)');
  for (const [key, label] of [['sourceConflations', 'Source Conflations'], ['displayConflation', 'Display Conflation']] as const) {
    const only = await conflationSheet(config, [key]);
    assert.match(only, /<dimension ref="A1:A4"\/>/);
    assert.equal(cellText(only, 'A3'), label);
    assert.equal(cellText(only, 'A4'), cellText(sheet, key === 'sourceConflations' ? 'B4' : 'C4'));
  }
});

test('Excel display conflation includes a selected equation result and leaves migrated, OSM and other-scale rows blank', async () => {
  const { config, kpi, dependent } = fixture();
  const leftExpression = 'x_{Link}';
  kpi.displayTransfer.weight = { type: 'equation', leftExpression };
  kpi.description.formulas = [{ name: 'Weight', items: [{
    tag: '', leftExpression, rightExpression: '1', formula: leftExpression + ' = 1', terms: [], generalExplanation: ''
  }] }];
  const legacy = createBlankKpi();
  legacy.spatialScales.link = { ...legacy.spatialScales.link, applicable: true, isBasicUnit: true };
  const [migrated] = repairConfig({ ...createBlankConfig(), schemaVersion: 58, kpis: [legacy] }).config.kpis;
  assert.equal(migrated.linkNetwork, 'TDM');
  assert.equal(migrated.displayTransfer, undefined);
  const osm = { ...legacy, id: 'osm', linkNetwork: 'OSM' as const };
  config.kpis = [kpi, migrated, osm, dependent].map((entry, index) => ({ ...entry, displayNumber: index + 1 }));
  const sheet = await conflationSheet(config, ['displayConflation']);
  assert.equal(cellText(sheet, 'A4'), 'L2L_RATE(target_layer=OSM, source_layer=TDM, source=Equation (x_{Link}), weight=Equation (x_{Link}))');
  for (const address of ['A5', 'A6', 'A7']) assert.equal(cellText(sheet, address), '');
});

test('area display transfers export in scale order using the basic network and count their weights as sources', async () => {
  const { config, kpi, dependent } = fixture();
  const fieldWeight = weight('model', 'passengers');
  config.dataSources[1].fields.push({ ...field('passengers', 'Unavailable'), preprocessingNeeded: true });
  config.spatialScaleDefinitions.taz.name = 'Analysis district';
  kpi.displayNumber = 1;
  const lhs = 'trips_{Link}';
  kpi.description.formulas = [{ name: 'Weights', items: [{
    tag: '', formula: lhs + ' = n', leftExpression: lhs, rightExpression: 'n', generalExplanation: '', terms: []
  }] }];
  const equation = { ...kpi.spatialScales.taz, applicable: true, aggregationMethod: 'Original method', formula: 'x = old', leftExpression: 'x', rightExpression: 'old' };
  kpi.spatialScales.taz = { ...equation, areaTransfer: { operator: 'L2Z_QUALITY', weight: fieldWeight } };
  kpi.spatialScales.region = { ...equation, areaTransfer: { operator: 'L2Z_RATE', weight: { type: 'equation', leftExpression: lhs } } };
  kpi.spatialScales.corridor = { ...equation };
  kpi.spatialScales.cell = { ...equation, areaTransfer: {} };

  const sheet = await conflationSheet(config, ['displayConflation']);
  assert.deepEqual(cellText(sheet, 'A4').split('\n'), [
    'L2L_RATE(target_layer=OSM, source_layer=TDM, source=Equation (trips_{Link}), weight=model.travel)',
    'L2Z_QUALITY(target_layer=Analysis district, source_layer=TDM, source=Equation (trips_{Link}), weight=model.passengers)',
    'L2Z_RATE(target_layer=Region, source_layer=TDM, source=Equation (trips_{Link}), weight=Equation (trips_{Link}))'
  ]);
  const scales = JSON.parse(JSON.stringify(buildSystematicJsonExport(config, [kpi]))).KPIs[0]['Spatial Scales'];
  assert.deepEqual(scales.taz, {
    applicable: true, isBasicUnit: false, areaTransfer: { operator: 'L2Z_QUALITY', weight: fieldWeight, call: {
      transfer_type: 'L2Z', operator: 'Quality', target_layer: 'taz', source_layer: 'TDM', source: { type: 'equation', kpiId: kpi.id, groupIndex: 0, itemIndex: 0, latex: lhs }, weight: fieldWeight
    } }
  });
  assert.deepEqual(scales.corridor, equation);
  assert.deepEqual(scales.cell, { applicable: true, isBasicUnit: false, areaTransfer: {} });
  assert.equal(kpi.spatialScales.taz.formula, equation.formula);
  assert.deepEqual(effectiveKpiSources(kpi).filter(source => source.type === 'dataField' && source.fieldId === 'passengers').length, 1);
  const filter = sourceFilterEntry(config, kpi);
  assert.equal(filter.status, 'Unavailable');
  assert.ok(filter.flags.has('preprocessing'));
  assert.equal(sourceStatus(config, dependent), 'Unavailable');
  assert.deepEqual(traceKpiSupport(config, fieldWeight).map(row => row.kpiId), [kpi.id, dependent.id]);
  const moved = moveTableField(config, 'model', 'passengers', 'other-model').config;
  assert.deepEqual(moved.kpis[0].spatialScales.taz.areaTransfer?.weight, weight('other-model', 'passengers'));
  assert.deepEqual(kpi.spatialScales.taz.areaTransfer.weight, fieldWeight);
  const switched = { ...kpi, spatialScales: { ...kpi.spatialScales, taz: equation } };
  const changed = { ...config, kpis: [switched, dependent] };
  assert.ok(kpiCatalogChangeAffectsRow(config, changed, dependent.id));
  assert.equal(sourceStatus(changed, dependent), 'Stand-In');
  assert.deepEqual(traceKpiSupport(changed, fieldWeight), []);
  assert.deepEqual(buildSystematicJsonExport(changed, [switched]).KPIs[0]['Spatial Scales'].taz, equation);
});

test('scenario renaming follows equation weights on both the OSM and area transfers', () => {
  const { config, kpi } = fixture();
  config.dataSources[0].category = 'Scenario Upstream';
  const lhs = 'w(v)';
  const equationWeight = { type: 'equation' as const, leftExpression: lhs };
  kpi.description.formulas = [{ name: '', items: [{
    tag: '', formula: lhs + ' = 1', leftExpression: lhs, rightExpression: '1', generalExplanation: '', terms: []
  }] }];
  kpi.displayTransfer.weight = equationWeight;
  kpi.spatialScales.taz = { ...kpi.spatialScales.taz, applicable: true, areaTransfer: { operator: 'L2Z_QUALITY', weight: equationWeight } };
  const scenarios = reconcileKpiScenarios(config, { ...kpi, scenarioType: 'Inter-Scenario' });
  const renamed = reconcileKpiScenarios(config, { ...scenarios, scenarioNames: ['No build', 'Build'] });
  const newLhs = renamed.description.formulas[0].items[0].leftExpression;
  assert.match(newLhs, /Nobuild/);
  assert.deepEqual(renamed.spatialScales.taz.areaTransfer?.weight, { type: 'equation', leftExpression: newLhs });
  assert.deepEqual(renamed.displayTransfer?.weight, renamed.spatialScales.taz.areaTransfer?.weight);
});

test('Excel and JSON retain the named result and final expression of each spatial transfer', async () => {
  const { config, kpi } = fixture();
  const metric: KpiMetric = {
    ...kpi, displayTransfer: { ...kpi.displayTransfer, resultLatex: 's_{OSM}', postExpression: '2s_{OSM}' }
  };
  metric.spatialScales.taz = { ...metric.spatialScales.taz, applicable: true,
    areaTransfer: { operator: 'L2Z_QUANTITY', resultLatex: 's_{TAZ}', postExpression: 's_{TAZ}/100' } };
  config.kpis = [metric];

  const exportCell = async () => cellText(await conflationSheet(config, ['displayConflation']), 'A4');
  const exportJson = () => JSON.parse(JSON.stringify(buildSystematicJsonExport(config, [metric]))).KPIs[0];
  assert.deepEqual((await exportCell()).split('\n'), [
    's_{OSM} = L2L_RATE(target_layer=OSM, source_layer=TDM, source=Calculated KPI (Network speed), weight=model.travel)',
    'Final expression: 2s_{OSM}',
    's_{TAZ} = L2Z_QUANTITY(target_layer=TAZ, source_layer=TDM, source=Calculated KPI (Network speed))',
    'Final expression: s_{TAZ}/100'
  ]);
  const exported = exportJson();
  assert.equal(exported.LinkNetwork, 'TDM');
  assert.equal(exported.DisplayTransfer.resultLatex, 's_{OSM}');
  assert.equal(exported.DisplayTransfer.postExpression, '2s_{OSM}');
  assert.equal(exported.DisplayTransfer.call.source_layer, 'TDM');
  const area = exported['Spatial Scales'].taz.areaTransfer;
  assert.equal(area.resultLatex, 's_{TAZ}');
  assert.equal(area.postExpression, 's_{TAZ}/100');
  assert.equal(area.call.source_layer, 'TDM');

  metric.linkNetwork = 'OSM';
  const native = exportJson();
  assert.equal(native.LinkNetwork, 'OSM');
  assert.equal(native.DisplayTransfer, undefined);
  assert.equal(native['Spatial Scales'].taz.areaTransfer.call.source_layer, 'OSM');
  assert.equal(await exportCell(), 's_{TAZ} = L2Z_QUANTITY(target_layer=TAZ, source_layer=OSM, source=Calculated KPI (Network speed))\nFinal expression: s_{TAZ}/100');
  assert.deepEqual(native.Source.map((item) => item.fieldId), ['speed', 'count']);
  assert.deepEqual(traceKpiSupport(config, weight('model', 'travel')), []);
});

test('result transfer exports bind the chosen equation or source symbol independently of the weight', async () => {
  const { config } = fixture();
  const metric = config.kpis[0];
  const citation = metric.sources[0] as KpiDataFieldSource;
  citation.transfer!.resultLatex = 'v_{TDM}';
  const lhs = (latex: string) => ({
    tag: '', leftExpression: latex, rightExpression: '1', formula: latex + ' = 1', terms: [], generalExplanation: ''
  });
  metric.description.formulas = [{ name: 'Model', items: [lhs('n'), lhs('last')] }];
  const display = metric.displayTransfer!;
  const area = metric.spatialScales.taz.areaTransfer = { operator: 'L2Z_QUANTITY', inputLatex: 'n' };
  metric.spatialScales.taz.applicable = true;
  config.kpis = [metric];
  const cell = async () => cellText(await conflationSheet(config, ['displayConflation']), 'A4');
  const report = () => JSON.parse(JSON.stringify(buildSystematicJsonExport(config, [metric]))).KPIs[0];
  const equation = (latex: string, itemIndex: number) => ({ type: 'equation', kpiId: metric.id, groupIndex: 0, itemIndex, latex });
  const source = (latex: string, variant: string) => ({ type: 'source', kpiId: metric.id, sourceId: citation.id, latex, variant });

  const initial = report();
  assert.deepEqual(initial.DisplayTransfer.call.source, equation('last', 1));
  assert.deepEqual(initial['Spatial Scales'].taz.areaTransfer.call.source, equation('n', 0));
  assert.match(await cell(), /source=Equation \(last\), weight=model\.travel\).*\n.*source=Equation \(n\)/);

  display.inputLatex = 'v_{TDM}';
  area.inputLatex = 'v';
  const cited = report();
  assert.deepEqual(cited.DisplayTransfer.call.source, source('v_{TDM}', 'conflated'));
  assert.deepEqual(cited['Spatial Scales'].taz.areaTransfer.call.source, source('v', 'original'));
  assert.deepEqual((await cell()).split('\n'), [
    'L2L_RATE(target_layer=OSM, source_layer=TDM, source=Source (v_{TDM} · observations.speed · conflated), weight=model.travel)',
    'L2Z_QUANTITY(target_layer=TAZ, source_layer=TDM, source=Source (v · observations.speed · original))'
  ]);

  display.inputLatex = 'not_available';
  const stale = report();
  assert.equal(stale.DisplayTransfer.inputLatex, 'not_available');
  assert.equal(stale.DisplayTransfer.call, undefined);
  assert.match(await cell(), /^L2Z_QUANTITY\(/);
  delete display.inputLatex;
  metric.description.formulas[0].items.push(lhs('newLast'));
  assert.deepEqual(report().DisplayTransfer.call.source, equation('newLast', 2));
});
