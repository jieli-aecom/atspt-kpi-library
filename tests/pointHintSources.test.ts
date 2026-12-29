import assert from 'node:assert/strict';
import test from 'node:test';
import { createBlankConfig, createBlankKpi } from '../src/configSchema.ts';
import { effectiveKpiSources, transferFieldDependencies } from '../src/kpiSourceDependencies.ts';
import { traceKpiSupport } from '../src/kpiSupport.ts';
import { sourceFilterEntry, sourceFilterKey } from '../src/sourceFilters.ts';
import { sourceStatus } from '../src/sourceStatus.ts';
import { mapTransferFields, moveTableField, separatedTransferFields } from '../src/tableFieldMove.ts';
import type { DataSourceField, KpiDataFieldSource } from '../src/types.ts';

const ref = (fieldId: string, dataSourceId = 'events') => ({ type: 'dataField' as const, fieldId, dataSourceId });
const field = (id: string, dataType: DataSourceField['dataType'] = 'number'): DataSourceField => ({
  id, name: id, dataType, status: 'Ready', preferredLatex: '', valueUnit: '', options: [],
  preprocessingNeeded: false, meaning: '', details: ''
});

function fixture() {
  const config = createBlankConfig();
  const pointHints = { highway: ref('route'), road_part: ref('part'), street_name: ref('street'), heading: ref('bearing') };
  const citation: KpiDataFieldSource = { ...ref('event'), id: 'count', latex: 'n',
    transfer: { targetNetwork: 'TDM', operator: 'P2L_COUNT', pointHints } };
  config.dataSources = [
    { id: 'events', name: 'Events', spatialUnit: 'Point', fieldGroups: [], fields: [
      field('event'), field('route', 'text'), field('part', 'text'), field('street', 'text'),
      { ...field('bearing'), derived: true, status: 'Partial' }
    ] },
    { id: 'other', name: 'Other', spatialUnit: 'Point', fieldGroups: [], fields: [] },
    { id: 'links', name: 'Links', spatialUnit: 'Link', linkNetwork: 'TDM', fieldGroups: [],
      fields: [{ ...field('total'), sources: [citation] }] }
  ];
  const direct = createBlankKpi();
  direct.sources = [citation];
  const indirect = createBlankKpi();
  indirect.sources = [{ ...ref('total', 'links'), id: 'total', latex: 'N' }];
  config.kpis = [direct, indirect];
  return { config, direct, indirect, citation, pointHints };
}

test('matching fields affect readiness, source filters and direct and field-processing support', () => {
  const { config, direct, indirect, citation, pointHints } = fixture();
  const hints = Object.values(pointHints);
  assert.deepEqual(transferFieldDependencies(direct), hints.map(hint => ({ ...hint, isTransferPointHint: true })));
  assert.equal(sourceStatus(config, direct), 'Partial');
  const filter = sourceFilterEntry(config, direct);
  assert.ok(filter.flags.has('derived'));
  for (const hint of hints) {
    assert.ok(filter.keys.has(sourceFilterKey({ ...hint, id: 'ignored', latex: '' })));
    const supported = traceKpiSupport(config, hint);
    assert.equal(supported.find(kpi => kpi.kpiId === direct.id)?.direct?.length, 2);
    assert.equal(supported.find(kpi => kpi.kpiId === indirect.id)?.indirect?.[1].label, 'total');
  }
  citation.transfer!.filter = { syntax: 'sql', fields: [{ field: pointHints.heading, alias: 'a' }], expression: 'a > 0' };
  const bearing = effectiveKpiSources(direct).filter(item => item.type === 'dataField' && item.fieldId === 'bearing');
  assert.equal(bearing.length, 1);
  assert.ok(bearing[0].isTransferFilter && bearing[0].isTransferPointHint);
  direct.sources.push({ ...pointHints.highway, id: 'road', latex: 'r' });
  assert.equal(effectiveKpiSources(direct).filter(item => item.type === 'dataField' && item.fieldId === 'route').length, 1);
});

test('a field move leaves each separated matching choice pending in both types of citation', () => {
  const { config, citation, pointHints } = fixture();
  config.dataSources[1].fields.push(field('street', 'text'));
  for (const id of ['event', 'bearing']) {
    assert.equal(separatedTransferFields(config, 'events', id).pointHints, 2);
    const moved = moveTableField(config, 'events', id, 'other').config;
    const expected = id === 'event' ? { highway: null, road_part: null, street_name: null, heading: null }
      : { ...pointHints, heading: null };
    for (const source of [moved.kpis[0].sources[0], moved.dataSources[2].fields[0].sources![0]]) {
      assert.equal(source.type, 'dataField');
      assert.deepEqual(source.transfer?.pointHints, expected);
      assert.equal(source.transfer?.operator, 'P2L_COUNT');
    }
    assert.equal(transferFieldDependencies(moved.kpis[0]).length, id === 'event' ? 0 : 3);
  }
  assert.equal(citation.transfer?.pointHints, pointHints);
});

test('matching references follow the cited field and remap with a duplicated point table', () => {
  const { config, citation } = fixture();
  citation.transfer!.pointHints = { heading: ref('event'), highway: null };
  assert.equal(separatedTransferFields(config, 'events', 'event').pointHints, 0);
  const moved = moveTableField(config, 'events', 'event', 'other').config.kpis[0].sources[0] as KpiDataFieldSource;
  assert.deepEqual(moved.transfer?.pointHints, { heading: ref('event', 'other'), highway: null });
  const copy = mapTransferFields(citation.transfer!, (field, local) => {
    assert.ok(local);
    return ref(field.fieldId + '-copy', 'events-copy');
  });
  assert.deepEqual(copy.pointHints, { heading: ref('event-copy', 'events-copy'), highway: null });
  assert.equal(mapTransferFields(copy, field => field), copy);
});
