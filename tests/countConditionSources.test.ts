import assert from 'node:assert/strict';
import test from 'node:test';
import { createBlankConfig, createBlankKpi } from '../src/configSchema.ts';
import { effectiveKpiSources, transferFieldDependencies } from '../src/kpiSourceDependencies.ts';
import { traceKpiSupport } from '../src/kpiSupport.ts';
import { sourceTransferCall } from '../src/linkTransfers.ts';
import { sourceFilterEntry, sourceFilterKey } from '../src/sourceFilters.ts';
import { sourceStatus } from '../src/sourceStatus.ts';
import { moveTableField, separatedTransferFields } from '../src/tableFieldMove.ts';
import type { DataSourceField, KpiDataFieldSource } from '../src/types.ts';

const field = (id: string, extra: Partial<DataSourceField> = {}): DataSourceField => ({
  id, name: id, dataType: 'number', status: 'Ready', preferredLatex: '', valueUnit: '', options: [],
  preprocessingNeeded: false, meaning: '', details: '', ...extra
});
const severity = { fieldId: 'severity', latex: 's' };
const period = { fieldId: 'period', latex: 'p_{t}' };
const condition = { fields: [severity, period], expression: 's > 1 \\land p_{t} = 2' };

function fixture() {
  const config = createBlankConfig();
  config.dataSources = [
    { id: 'events', name: 'Events', spatialUnit: 'Point', fieldGroups: [], fields: [
      field('event'), field('severity', { status: 'Partial', derived: true, dataType: 'enum', options: ['1', '2'] }),
      field('period', { dataType: 'enum', options: ['AM', 'PM'] })
    ] },
    { id: 'new', name: 'New observations', spatialUnit: 'Point', fieldGroups: [], fields: [] }
  ];
  const citation: KpiDataFieldSource = { type: 'dataField', id: 'counted-events', dataSourceId: 'events', fieldId: 'event', latex: 'N',
    transfer: { targetNetwork: 'Rhino', operator: 'P2L_COUNT', condition } };
  const kpi = createBlankKpi();
  kpi.id = 'count';
  kpi.sources = [citation];
  const dependent = createBlankKpi();
  dependent.id = 'report';
  dependent.sources = [{ type: 'kpi', kpiId: kpi.id, id: 'upstream', latex: 'n' }];
  config.kpis = [kpi, dependent];
  return { config, kpi, dependent, citation };
}

test('Count IF fields affect status, filters and downstream support even when the expression is still being edited', () => {
  const { config, kpi, dependent, citation } = fixture();
  citation.transfer!.condition = { ...condition, expression: '' };
  const implicit = effectiveKpiSources(kpi).filter(source => source.isCountConditionField);
  assert.deepEqual(implicit.map(source => source.type === 'dataField' && source.fieldId), ['severity', 'period']);
  const refs = condition.fields.map(({ fieldId }) => ({ type: 'dataField' as const, dataSourceId: 'events', fieldId }));
  const filter = sourceFilterEntry(config, kpi);
  for (const ref of refs) {
    assert.ok(filter.keys.has(sourceFilterKey({ ...ref, id: 'ignored', latex: '' })));
    assert.deepEqual(traceKpiSupport(config, ref).map(entry => entry.kpiId), [kpi.id, dependent.id]);
  }
  assert.ok(filter.flags.has('derived'));
  assert.equal(sourceStatus(config, dependent), 'Partial');
  citation.transfer!.operator = 'P2L_COUNTBY';
  citation.transfer!.groupByFieldIds = ['severity'];
  assert.deepEqual(transferFieldDependencies(kpi), [
    { ...refs[0], isCountByField: true, isCountConditionField: true }, { ...refs[1], isCountConditionField: true }
  ]);
  kpi.sources.push({ ...refs[0], id: 'explicit-severity', latex: 'S' });
  assert.deepEqual(effectiveKpiSources(kpi).filter(source => source.isCountConditionField).map(source =>
    source.type === 'dataField' && source.fieldId), ['period']);
  kpi.sources.push({ ...refs[1], id: 'explicit-period', latex: 'P' });
  assert.deepEqual(effectiveKpiSources(kpi), kpi.sources);
  citation.transfer!.operator = 'P2L_SUM';
  assert.deepEqual(transferFieldDependencies(kpi), []);
});

test('moving either side of a conditional count preserves its predicate as an unresolved draft', () => {
  const { config, citation } = fixture();
  citation.transfer = { ...citation.transfer!, operator: 'P2L_COUNTBY', groupByFieldIds: ['severity', 'period'] };
  assert.ok(sourceTransferCall(config, citation), 'the predicate was fully bound before the move');
  for (const id of ['severity', 'event']) {
    assert.deepEqual(separatedTransferFields(config, 'events', id), { conditions: 1, countBy: 1, weights: 0 });
    const moved = moveTableField(config, 'events', id, 'new');
    assert.ok(moved.moved);
    const next = moved.config.kpis[0].sources[0] as KpiDataFieldSource;
    assert.deepEqual(next.transfer?.condition, {
      expression: condition.expression, fields: [{ ...severity, fieldId: '' }, id === 'event' ? { ...period, fieldId: '' } : period]
    });
    assert.deepEqual(transferFieldDependencies(moved.config.kpis[0]).filter(ref => ref.isCountConditionField).map(ref => ref.fieldId),
      id === 'event' ? [] : ['period']);
    assert.deepEqual(next.transfer?.groupByFieldIds, id === 'event' ? [] : ['period']);
    assert.equal(next.transfer?.operator, 'P2L_COUNTBY');
    assert.equal(sourceTransferCall(moved.config, next), undefined);
  }
  assert.deepEqual(citation.transfer?.condition?.fields, [severity, period]);
});

test('a field shared by separate predicates has one dependency until its last use is removed', () => {
  const { kpi, citation } = fixture();
  const other: KpiDataFieldSource = { ...citation, id: 'second',
    transfer: { ...citation.transfer!, condition: { fields: [period], expression: 'p_{t} = 1' } } };
  kpi.sources.push(other);
  const selected = () => effectiveKpiSources(kpi).filter(source => source.isCountConditionField)
    .map(source => source.type === 'dataField' && source.fieldId);
  assert.deepEqual(selected(), ['severity', 'period']);
  delete citation.transfer!.condition;
  assert.deepEqual(selected(), ['period']);
  delete other.transfer!.condition;
  assert.deepEqual(selected(), []);
});

test('field IDs are table-local and cannot accidentally rebind a predicate at the destination', () => {
  const { config } = fixture();
  config.dataSources[1].fields.push(field('severity'), field('period'));
  const moved = moveTableField(config, 'events', 'event', 'new');
  const next = moved.config.kpis[0].sources[0] as KpiDataFieldSource;
  assert.equal(next.dataSourceId, 'new');
  assert.deepEqual(next.transfer?.condition, { expression: condition.expression, fields: [{ ...severity, fieldId: '' }, { ...period, fieldId: '' }] });
  assert.equal(sourceTransferCall(moved.config, next), undefined);
});

test('an incoming field cannot resolve a dangling condition on another citation by coincidence', () => {
  const { config, kpi, citation } = fixture();
  config.dataSources[1].fields.push(field('other-event'), field('period'));
  kpi.sources.push({ ...citation, id: 'other', dataSourceId: 'new', fieldId: 'other-event' });
  const moved = moveTableField(config, 'events', 'severity', 'new');
  const other = moved.config.kpis[0].sources[1] as KpiDataFieldSource;
  assert.deepEqual(other.transfer?.condition, { expression: condition.expression, fields: [{ ...severity, fieldId: '' }, period] });
  assert.equal(sourceTransferCall(moved.config, other), undefined);
});

test('a predicate binding on the counted field follows it while its other bindings retain aliases in order', () => {
  const { config, citation } = fixture();
  const self = { ...severity, fieldId: 'event' };
  citation.transfer!.condition = { ...condition, fields: [self, period] };
  assert.equal(separatedTransferFields(config, 'events', 'event').conditions, 1);
  const moved = moveTableField(config, 'events', 'event', 'new');
  const next = moved.config.kpis[0].sources[0] as KpiDataFieldSource;
  assert.equal(next.dataSourceId, 'new');
  assert.deepEqual(next.transfer?.condition, { expression: condition.expression, fields: [self, { ...period, fieldId: '' }] });
  assert.deepEqual(transferFieldDependencies(moved.config.kpis[0]), [
    { type: 'dataField', dataSourceId: 'new', fieldId: 'event', isCountConditionField: true }
  ]);
});
