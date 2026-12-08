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
const condition = { fieldId: 'severity', latex: 's', expression: 's > 1' };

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
  const [_, implicit] = effectiveKpiSources(kpi);
  assert.ok(implicit.isCountConditionField);
  assert.equal(implicit.type, 'dataField');
  const ref = { type: 'dataField' as const, dataSourceId: 'events', fieldId: 'severity' };
  assert.ok(sourceFilterEntry(config, kpi).keys.has(sourceFilterKey({ ...ref, id: 'ignored', latex: '' })));
  assert.ok(sourceFilterEntry(config, kpi).flags.has('derived'));
  assert.equal(sourceStatus(config, dependent), 'Partial');
  assert.deepEqual(traceKpiSupport(config, ref).map(entry => entry.kpiId), [kpi.id, dependent.id]);
  citation.transfer!.operator = 'P2L_COUNTBY';
  citation.transfer!.groupByFieldIds = ['severity'];
  assert.deepEqual(transferFieldDependencies(kpi), [{ ...ref, isCountByField: true, isCountConditionField: true }]);
  kpi.sources.push({ ...ref, id: 'also-an-explicit-source', latex: 'S' });
  assert.deepEqual(effectiveKpiSources(kpi), kpi.sources);
  citation.transfer!.operator = 'P2L_SUM';
  assert.deepEqual(transferFieldDependencies(kpi), []);
});

test('moving either side of a conditional count preserves its predicate as an unresolved draft', () => {
  const { config, citation } = fixture();
  citation.transfer = { ...citation.transfer!, operator: 'P2L_COUNTBY', groupByFieldIds: ['severity', 'period'] };
  for (const id of ['severity', 'event']) {
    assert.deepEqual(separatedTransferFields(config, 'events', id), { conditions: 1, countBy: 1, weights: 0 });
    const moved = moveTableField(config, 'events', id, 'new');
    assert.ok(moved.moved);
    const next = moved.config.kpis[0].sources[0] as KpiDataFieldSource;
    assert.deepEqual(next.transfer?.condition, { ...condition, fieldId: '' });
    assert.deepEqual(next.transfer?.groupByFieldIds, id === 'event' ? [] : ['period']);
    assert.equal(next.transfer?.operator, 'P2L_COUNTBY');
    assert.equal(sourceTransferCall(moved.config, next), undefined);
  }
  assert.equal(citation.transfer?.condition?.fieldId, 'severity');
});

test('field IDs are table-local and cannot accidentally rebind a predicate at the destination', () => {
  const { config } = fixture();
  config.dataSources[1].fields.push(field('severity'));
  const moved = moveTableField(config, 'events', 'event', 'new');
  const next = moved.config.kpis[0].sources[0] as KpiDataFieldSource;
  assert.equal(next.dataSourceId, 'new');
  assert.deepEqual(next.transfer?.condition, { ...condition, fieldId: '' });
  assert.equal(sourceTransferCall(moved.config, next), undefined);
});

test('an incoming field cannot resolve a dangling condition on another citation by coincidence', () => {
  const { config, kpi, citation } = fixture();
  config.dataSources[1].fields.push(field('other-event'));
  kpi.sources.push({ ...citation, id: 'other', dataSourceId: 'new', fieldId: 'other-event' });
  const moved = moveTableField(config, 'events', 'severity', 'new');
  const other = moved.config.kpis[0].sources[1] as KpiDataFieldSource;
  assert.deepEqual(other.transfer?.condition, { ...condition, fieldId: '' });
  assert.equal(sourceTransferCall(moved.config, other), undefined);
});

test('a predicate on the counted field follows that field', () => {
  const { config, citation } = fixture();
  citation.transfer!.condition = { ...condition, fieldId: 'event' };
  assert.equal(separatedTransferFields(config, 'events', 'event').conditions, 0);
  const moved = moveTableField(config, 'events', 'event', 'new');
  const next = moved.config.kpis[0].sources[0] as KpiDataFieldSource;
  assert.equal(next.dataSourceId, 'new');
  assert.deepEqual(next.transfer?.condition, citation.transfer?.condition);
  assert.deepEqual(transferFieldDependencies(moved.config.kpis[0]), [
    { type: 'dataField', dataSourceId: 'new', fieldId: 'event', isCountConditionField: true }
  ]);
});
