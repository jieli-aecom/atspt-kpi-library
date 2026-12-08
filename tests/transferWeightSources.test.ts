import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import { createBlankConfig, createBlankKpi, repairConfig } from '../src/configSchema.ts';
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
import type { DataSourceField, KpiDataFieldSource, KpiMetric, KpiPoolConfig, LinkNetwork, TransferWeight } from '../src/types.ts';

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
    transfer: { targetNetwork: 'TDM', operator: 'L2L_INVAVGW', weight: weight('observations', 'count') }
  };
  const kpi = {
    ...createBlankKpi(), id: 'speed', name: 'Network speed', linkNetwork: 'TDM' as const, sources: [source],
    displayTransfer: { targetNetwork: 'OSM' as const, operator: 'L2L_INVAVGW' as const, weight: weight('model', 'travel') as TransferWeight }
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
    operator: 'L2L_INVAVGW', arguments: ['OSM', 'TDM', { type: 'kpiResult', kpiId: kpi.id }, weight('model', 'travel')]
  });
  const exportedSource = report.KPIs[0].Source[0];
  assert.equal(exportedSource.type, 'dataField');
  assert.deepEqual(exportedSource.transfer?.call, {
    operator: 'L2L_INVAVGW', arguments: ['TDM', 'TMC', weight('observations', 'speed'), weight('observations', 'count')]
  });
  assert.equal(report.KPIs[0].LinkNetwork, 'TDM');
  assert.equal(buildTableSchemaJsonExport(config).PreprocessedConstants.observations.LinkNetwork, 'TMC');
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
  kpi.sources[0].transfer = { targetNetwork: 'TDM', operator: 'P2L_SUM' };
  const [exported] = buildSystematicJsonExport(config, [kpi]).KPIs;
  const source = exported.Source[0];
  assert.equal(source.type, 'dataField');
  assert.deepEqual(source.transfer?.call?.arguments, ['TDM', 'observations', weight('observations', 'speed')]);
  assert.deepEqual(exported.DisplayTransfer?.call?.arguments[3], { type: 'equation', leftExpression: lhs });
  kpi.sources[0].transfer = { targetNetwork: 'TDM', operator: 'P2L_AVGW' };
  const partial = JSON.parse(JSON.stringify(buildSystematicJsonExport(config, [kpi]))).KPIs[0].Source[0];
  assert.deepEqual(partial.transfer, { targetNetwork: 'TDM', operator: 'P2L_AVGW' });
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

test('moving a weight column respects link networks and same-table source weights', () => {
  const { config } = fixture();
  assert.equal(moveTableField(config, 'observations', 'speed', 'other-model').moved, false);
  assert.equal(separatedTransferFields(config, 'model', 'travel').weights, 0);
  const movedDisplay = moveTableField(config, 'model', 'travel', 'other-model');
  assert.equal(movedDisplay.moved, true);
  assert.deepEqual(movedDisplay.config.kpis[0].displayTransfer?.weight, weight('other-model', 'travel'));
  for (const id of ['speed', 'count']) {
    assert.equal(separatedTransferFields(config, 'observations', id).weights, 1);
    const result = moveTableField(config, 'observations', id, 'other-observations');
    assert.equal(result.moved, true);
    const source = result.config.kpis[0].sources[0] as KpiDataFieldSource;
    assert.equal(source.transfer?.operator, 'L2L_INVAVGW');
    assert.equal(source.transfer?.weight, undefined);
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

test('Excel and JSON export the IF predicate and its field binding for both point counts', async () => {
  const { config, kpi } = fixture();
  config.dataSources.push({ id: 'events', name: 'Events', spatialUnit: 'Point', fieldGroups: [], fields: [
    field('event'), field('injuries'), { ...field('mode'), dataType: 'enum', options: ['Walk', 'Cycle'] }
  ] });
  const condition = { fields: [{ fieldId: 'injuries', latex: 'i' }], expression: String.raw`i \ge 1` };
  const conditionArg = { type: 'if', field: weight('events', 'injuries'), latex: 'i', expression: condition.expression };
  const citation: KpiDataFieldSource = { ...weight('events', 'event'), id: 'eventCount', latex: 'n',
    transfer: { targetNetwork: 'TMC', operator: 'P2L_COUNT', condition } };
  kpi.sources = [citation];
  config.kpis = [kpi];
  for (const operator of ['P2L_COUNT', 'P2L_COUNTBY'] as const) {
    const grouped = operator === 'P2L_COUNTBY';
    citation.transfer = { targetNetwork: 'TMC', operator, condition, ...(grouped ? { groupByFieldIds: ['mode'] } : {}) };
    const source = buildSystematicJsonExport(config, [kpi]).KPIs[0].Source[0];
    assert.equal(source.type, 'dataField');
    assert.deepEqual(source.transfer?.condition, { ...condition.fields[0], expression: condition.expression });
    assert.deepEqual(source.transfer?.call?.arguments, [
      'TMC', 'events', weight('events', 'event'), ...(grouped ? [[weight('events', 'mode')]] : []), conditionArg
    ]);
    const sheet = await conflationSheet(config, ['sourceConflations']);
    assert.equal(cellText(sheet, 'A4'), `${operator}(T=TMC, P=Events, V=Events.event${grouped ? ', G=[Events.mode]' : ''}, IF=${condition.expression} [i = Events.injuries])`);

    const expression = String.raw`i \ge 1 \land m = \text{Walk}`;
    citation.transfer.condition = { fields: [...condition.fields, { fieldId: 'mode', latex: 'm' }], expression };
    const [count, ...dependencies] = buildSystematicJsonExport(config, [kpi]).KPIs[0].Source;
    assert.equal(count.type, 'dataField');
    assert.deepEqual(count.transfer?.condition, citation.transfer.condition);
    assert.deepEqual(dependencies.flatMap(field => field.type === 'dataField' && field.isCountConditionField ? [field.fieldId] : []).sort(), ['injuries', 'mode']);
    assert.deepEqual(count.transfer?.call?.arguments.at(-1), {
      type: 'if', fields: [{ field: weight('events', 'injuries'), latex: 'i' }, { field: weight('events', 'mode'), latex: 'm' }], expression
    });
    const updatedSheet = await conflationSheet(config, ['sourceConflations']);
    assert.equal(cellText(updatedSheet, 'A4'), `${operator}(T=TMC, P=Events, V=Events.event${grouped ? ', G=[Events.mode]' : ''}, IF=${expression} [i = Events.injuries, m = Events.mode])`);
  }
});

test('Count By tracks its domain fields as sources and exports the ordered grouping and result dimensions', async () => {
  const { config, kpi, dependent } = fixture();
  config.valueEnums = [{ id: 'modes', name: 'Travel modes', options: ['Car', 'Bus'] }];
  config.dataSources.push({
    id: 'events', name: 'Events', spatialUnit: 'Point', fieldGroups: [], fields: [
      field('event'), { ...field('mode', 'Partial'), dataType: 'enum', enumId: 'modes' },
      { ...field('period'), dataType: 'enum', options: ['AM', 'PM'] }
    ]
  }, { id: 'other-events', name: 'Other events', spatialUnit: 'Point', fieldGroups: [], fields: [] });
  const citation: KpiDataFieldSource = { ...weight('events', 'event'), id: 'events-count', latex: 'n',
    transfer: { targetNetwork: 'OSM', operator: 'P2L_COUNTBY', groupByFieldIds: ['period', 'mode'] } };
  kpi.sources = [citation, { ...weight('events', 'period'), id: 'explicit-period', latex: 'p' }];
  delete (kpi as KpiMetric).displayTransfer;
  const sources = effectiveKpiSources(kpi);
  assert.deepEqual(sources.map(source => [source.type === 'dataField' && source.fieldId, !!source.isCountByField]),
    [['event', false], ['period', false], ['mode', true]]);
  assert.equal(sourceStatus(config, dependent), 'Partial');
  assert.deepEqual(traceKpiSupport(config, weight('events', 'mode')).map(kpi => kpi.kpiId), [kpi.id, dependent.id]);
  const [report] = buildSystematicJsonExport(config, [kpi]).KPIs;
  const [source] = report.Source;
  assert.equal(source.type, 'dataField');
  assert.deepEqual(source.transfer?.call?.arguments[3], [weight('events', 'period'), weight('events', 'mode')]);
  assert.deepEqual(source.transfer?.resultDimensions?.map(dim => [dim.id, dim.options]), [
    ['period', ['AM', 'PM']], ['mode', ['Car', 'Bus']]
  ]);
  assert.deepEqual(resolveTransferInput(config, kpi, 'n_{period, mode}'), {
    type: 'source', kpiId: kpi.id, sourceId: citation.id, latex: 'n_{period, mode}', variant: 'conflated'
  });
  assert.equal(cellText(await conflationSheet(config, ['sourceConflations']), 'A4'),
    'P2L_COUNTBY(T=OSM, P=Events, V=Events.event, G=[Events.period, Events.mode])');

  assert.deepEqual(separatedTransferFields(config, 'events', 'mode'), { weights: 0, countBy: 1, conditions: 0 });
  const moved = moveTableField(config, 'events', 'mode', 'other-events');
  const counted = moved.config.kpis[0].sources[0] as KpiDataFieldSource;
  assert.deepEqual(counted.transfer?.groupByFieldIds, ['period']);
  const movedValue = moveTableField(config, 'events', 'event', 'other-events');
  assert.deepEqual((movedValue.config.kpis[0].sources[0] as KpiDataFieldSource).transfer?.groupByFieldIds, []);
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
    assert.ok(line.includes('L2L_INVAVGW(T=TDM, S=TMC, V=Speed & Flow.speed, W=Speed & Flow.count)'));
  }
  assert.ok(lines[0].endsWith('v_{0} (TMC Link) → v_{\\mathrm{TDM}, 0} (TDM Link)'));
  assert.ok(lines[1].endsWith('v_{1} (TMC Link) → u_{1} (TDM Link)'));
  assert.equal(lines[2], 'P2L_COUNT(T=Rhino, P=Count stations, V=Count stations.volume)');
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
    operator: 'P2L_COUNT', arguments: ['Rhino', 'sensors', weight('sensors', 'volume')]
  });
  assert.equal(cellText(sheet, 'C4'), 'L2L_INVAVGW(T=OSM, S=TDM, V=Calculated KPI (Network speed), W=Travel Model.travel)');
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
  assert.equal(cellText(sheet, 'A4'), 'L2L_INVAVGW(T=OSM, S=TDM, V=Equation (x_{Link}), W=Equation (x_{Link}))');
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
  kpi.spatialScales.taz = { ...equation, areaTransfer: { operator: 'L2A_AVGW', weight: fieldWeight } };
  kpi.spatialScales.region = { ...equation, areaTransfer: { operator: 'L2A_INVAVGW', weight: { type: 'equation', leftExpression: lhs } } };
  kpi.spatialScales.corridor = { ...equation };
  kpi.spatialScales.cell = { ...equation, areaTransfer: {} };

  const sheet = await conflationSheet(config, ['displayConflation']);
  assert.deepEqual(cellText(sheet, 'A4').split('\n'), [
    'L2L_INVAVGW(T=OSM, S=TDM, V=Equation (trips_{Link}), W=model.travel)',
    'L2A_AVGW(A=Analysis district, S=TDM, V=Equation (trips_{Link}), W=model.passengers)',
    'L2A_INVAVGW(A=Region, S=TDM, V=Equation (trips_{Link}), W=Equation (trips_{Link}))'
  ]);
  const scales = JSON.parse(JSON.stringify(buildSystematicJsonExport(config, [kpi]))).KPIs[0]['Spatial Scales'];
  assert.deepEqual(scales.taz, {
    applicable: true, isBasicUnit: false, areaTransfer: { operator: 'L2A_AVGW', weight: fieldWeight, call: {
      operator: 'L2A_AVGW', arguments: ['taz', 'TDM', { type: 'equation', kpiId: kpi.id, groupIndex: 0, itemIndex: 0, latex: lhs }, fieldWeight]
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
  kpi.spatialScales.taz = { ...kpi.spatialScales.taz, applicable: true, areaTransfer: { operator: 'L2A_AVGW', weight: equationWeight } };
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
    areaTransfer: { operator: 'L2A_SUM', resultLatex: 's_{TAZ}', postExpression: 's_{TAZ}/100' } };
  config.kpis = [metric];

  const exportCell = async () => cellText(await conflationSheet(config, ['displayConflation']), 'A4');
  const exportJson = () => JSON.parse(JSON.stringify(buildSystematicJsonExport(config, [metric]))).KPIs[0];
  assert.deepEqual((await exportCell()).split('\n'), [
    's_{OSM} = L2L_INVAVGW(T=OSM, S=TDM, V=Calculated KPI (Network speed), W=model.travel)',
    'Final expression: 2s_{OSM}',
    's_{TAZ} = L2A_SUM(A=TAZ, S=TDM, V=Calculated KPI (Network speed))',
    'Final expression: s_{TAZ}/100'
  ]);
  const exported = exportJson();
  assert.equal(exported.LinkNetwork, 'TDM');
  assert.equal(exported.DisplayTransfer.resultLatex, 's_{OSM}');
  assert.equal(exported.DisplayTransfer.postExpression, '2s_{OSM}');
  assert.equal(exported.DisplayTransfer.call.arguments[1], 'TDM');
  const area = exported['Spatial Scales'].taz.areaTransfer;
  assert.equal(area.resultLatex, 's_{TAZ}');
  assert.equal(area.postExpression, 's_{TAZ}/100');
  assert.equal(area.call.arguments[1], 'TDM');

  metric.linkNetwork = 'OSM';
  const native = exportJson();
  assert.equal(native.LinkNetwork, 'OSM');
  assert.equal(native.DisplayTransfer, undefined);
  assert.equal(native['Spatial Scales'].taz.areaTransfer.call.arguments[1], 'OSM');
  assert.equal(await exportCell(), 's_{TAZ} = L2A_SUM(A=TAZ, S=OSM, V=Calculated KPI (Network speed))\nFinal expression: s_{TAZ}/100');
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
  const area = metric.spatialScales.taz.areaTransfer = { operator: 'L2A_SUM', inputLatex: 'n' };
  metric.spatialScales.taz.applicable = true;
  config.kpis = [metric];
  const cell = async () => cellText(await conflationSheet(config, ['displayConflation']), 'A4');
  const report = () => JSON.parse(JSON.stringify(buildSystematicJsonExport(config, [metric]))).KPIs[0];
  const equation = (latex: string, itemIndex: number) => ({ type: 'equation', kpiId: metric.id, groupIndex: 0, itemIndex, latex });
  const source = (latex: string, variant: string) => ({ type: 'source', kpiId: metric.id, sourceId: citation.id, latex, variant });

  const initial = report();
  assert.deepEqual(initial.DisplayTransfer.call.arguments[2], equation('last', 1));
  assert.deepEqual(initial['Spatial Scales'].taz.areaTransfer.call.arguments[2], equation('n', 0));
  assert.match(await cell(), /V=Equation \(last\), W=model\.travel\).*\n.*V=Equation \(n\)/);

  display.inputLatex = 'v_{TDM}';
  area.inputLatex = 'v';
  const cited = report();
  assert.deepEqual(cited.DisplayTransfer.call.arguments[2], source('v_{TDM}', 'conflated'));
  assert.deepEqual(cited['Spatial Scales'].taz.areaTransfer.call.arguments[2], source('v', 'original'));
  assert.deepEqual((await cell()).split('\n'), [
    'L2L_INVAVGW(T=OSM, S=TDM, V=Source (v_{TDM} · observations.speed · conflated), W=model.travel)',
    'L2A_SUM(A=TAZ, S=TDM, V=Source (v · observations.speed · original))'
  ]);

  display.inputLatex = 'not_available';
  const stale = report();
  assert.equal(stale.DisplayTransfer.inputLatex, 'not_available');
  assert.equal(stale.DisplayTransfer.call, undefined);
  assert.match(await cell(), /^L2A_SUM\(/);
  delete display.inputLatex;
  metric.description.formulas[0].items.push(lhs('newLast'));
  assert.deepEqual(report().DisplayTransfer.call.arguments[2], equation('newLast', 2));
});
