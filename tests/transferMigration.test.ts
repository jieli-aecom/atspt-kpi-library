import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeConcurrentConfig, mergeImportedConfig } from '../src/configMerge.ts';
import { createBlankConfig, createBlankKpi, kpiPoolConfigSchema, prepareForExport, repairConfig } from '../src/configSchema.ts';
import {
  CURRENT_SCHEMA_VERSION, type DataSourceField, type KpiDataFieldSource, type KpiPoolConfig
} from '../src/types.ts';

const field = (id: string, dataType: DataSourceField['dataType'] = 'number'): DataSourceField => ({
  id, name: id, dataType, status: 'Ready', meaning: '', details: '', preprocessingNeeded: false,
  valueUnit: '', preferredLatex: '', options: dataType === 'enum' ? ['mainlane', 'frontage'] : []
});
const point = (fieldId: string) => ({ type: 'dataField' as const, dataSourceId: 'points', fieldId });

function fixture() {
  const config = createBlankConfig();
  const citation: KpiDataFieldSource = {
    id: 'input', ...point('value'), latex: 'x',
    transfer: {
      targetNetwork: 'TDM', operator: 'P2L_COUNT', weight: point('volume'), by: [point('road_part')],
      targetWeights: { type: 'dataField', dataSourceId: 'links', fieldId: 'lanes' },
      filter: { syntax: 'sql', fields: [{ field: point('heading'), alias: 'h' }], expression: 'h > 0' }
    }
  };
  config.dataSources = [
    { id: 'points', name: 'Points', category: 'Preprocessed Constants', spatialUnit: 'Point', fieldGroups: [],
      fields: [field('value'), field('volume'), field('highway', 'text'), field('road_part', 'enum'), field('street_name', 'text'), field('heading')] },
    { id: 'links', name: 'Links', category: 'Preprocessed Constants', spatialUnit: 'Link', linkNetwork: 'TDM', fieldGroups: [],
      fields: [{ ...field('result'), sources: [structuredClone(citation)] }, field('lanes')] }
  ];
  const kpi = createBlankKpi();
  kpi.sources = [citation];
  kpi.linkNetwork = 'TDM';
  kpi.spatialScales.link = { ...kpi.spatialScales.link, applicable: true, isBasicUnit: true };
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_QUANTITY', valueLengthProp: false };
  kpi.spatialScales.subRegion = {
    ...kpi.spatialScales.subRegion, applicable: true,
    areaTransfer: { operator: 'L2Z_COUNT', inputLatex: 'x', resultLatex: 'y', postExpression: 'y / 100' }
  };
  config.kpis = [kpi];
  return config;
}

function bindings(config: KpiPoolConfig) {
  const kpi = config.kpis[0];
  return {
    citation: (kpi.sources[0] as KpiDataFieldSource).transfer!,
    processing: (config.dataSources[1].fields[0].sources![0] as KpiDataFieldSource).transfer!,
    display: kpi.displayTransfer!,
    area: kpi.spatialScales.subRegion.areaTransfer!
  };
}

test('v69 upgrades leave Sub-Region type unspecified and disable sharing without changing bindings', () => {
  const config = fixture();
  const old = { ...config, schemaVersion: 69 };
  const expected = structuredClone(config);
  bindings(expected).area.targetSharing = false;
  const upgraded = repairConfig(old);
  assert.equal(upgraded.config.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.ok(upgraded.warnings.some(warning => warning.includes('Upgraded schema version 69')));
  assert.deepEqual(upgraded.config, expected);
  const forcedRepair = repairConfig({ ...old, kpis: [{ ...old.kpis[0], status: 'invalid' }] });
  assert.deepEqual(bindings(forcedRepair.config), bindings(expected));
  const saved = JSON.parse(JSON.stringify(prepareForExport(upgraded.config)));
  assert.deepEqual(bindings(repairConfig(saved).config).area, bindings(expected).area);
  assert.equal(repairConfig(upgraded.config).config, upgraded.config);
});

test('point matching and Sub-Region overrides survive export and both import paths, including field processing', () => {
  const config = fixture();
  const base = repairConfig({ ...structuredClone(config), schemaVersion: 69 }).config;
  const { citation, processing, area } = bindings(config);
  citation.pointHints = { highway: point('highway'), street_name: point('street_name') };
  processing.pointHints = { road_part: point('road_part'), heading: point('heading') };
  area.targetZoneType = 'commissioner_precinct';
  area.targetSharing = false;
  const saved = JSON.parse(JSON.stringify(prepareForExport(config)));
  assert.deepEqual(bindings(kpiPoolConfigSchema.parse(saved)), bindings(config));
  const imported = mergeImportedConfig(createBlankConfig(), repairConfig(saved).config).config;
  const merged = mergeConcurrentConfig({ ...base, title: 'Remote edit' }, base, imported);
  assert.equal(merged.title, 'Remote edit');
  assert.deepEqual(bindings(merged), bindings(config));
  for (const status of [saved.kpis[0].status, 'invalid']) {
    const loaded = repairConfig({ ...saved, kpis: [{ ...saved.kpis[0], status }] }).config;
    assert.deepEqual(bindings(loaded), bindings(config));
    assert.equal(repairConfig(loaded).config, loaded);
  }
});

test('malformed matching fields stay unfinished alongside valid hints during full repair', () => {
  const raw = JSON.parse(JSON.stringify(fixture()));
  raw.kpis[0].sources[0].transfer.pointHints = {
    highway: null, road_part: { fieldId: 'road_part' }, street_name: point('street_name'), heading: 'heading', unsupported: point('value')
  };
  const area = raw.kpis[0].spatialScales.subRegion.areaTransfer;
  area.targetSharing = 'false';
  area.targetZoneType = 'unsupported';
  assert.equal(kpiPoolConfigSchema.safeParse(raw).success, false);
  const repaired = repairConfig(raw).config;
  assert.deepEqual(bindings(repaired).citation.pointHints, {
    highway: null, road_part: null, street_name: point('street_name'), heading: null
  });
  assert.deepEqual(bindings(repaired).area, { ...bindings(fixture()).area, targetSharing: false });
  assert.deepEqual(bindings(repairConfig(prepareForExport(repaired)).config), bindings(repaired));
});
