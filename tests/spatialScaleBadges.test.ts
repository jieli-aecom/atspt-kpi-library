import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { badges } from './transferBadges.ts';
import { createBlankConfig, createBlankKpi } from '../src/configSchema.ts';
import { areaTransferIssue, displayTransferCall, effectiveAreaTransfer, transferLengthSummary } from '../src/linkTransfers.ts';
import { operatorById } from '../src/sourceLinkTransfers.ts';
import { spatialScaleKeys } from '../src/types.ts';

// Render the actual private App component with the same TSX harness used by other UI tests.
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const component = app.slice(app.indexOf('const spatialScaleFormulaItem ='), app.indexOf('\nfunction FormulaDisplay('));
const compiled = ts.transpileModule(`${component}\nSpatialScaleBadges;`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React }
}).outputText;
const SpatialScaleBadges = runInNewContext(compiled, {
  ...badges, React, spatialScaleKeys, displayTransferCall, areaTransferIssue, effectiveAreaTransfer, operatorById, transferLengthSummary,
  InteractiveFormulaPreview: ({ item }: { item: { rightExpression: string } }) => React.createElement('math', null, item.rightExpression)
});

function fixture() {
  const config = createBlankConfig();
  const kpi = createBlankKpi();
  kpi.linkNetwork = 'TDM';
  kpi.spatialScales.link.applicable = true;
  kpi.spatialScales.link.isBasicUnit = true;
  const html = () => renderToStaticMarkup(React.createElement(SpatialScaleBadges, { config, kpi }));
  const text = () => html().replace(/<[^>]*>/g, '');
  return { config, kpi, text, html };
}

test('a migrated link badge adds the OSM destination and readable operator only once a transfer is configured', () => {
  const { kpi, text } = fixture();
  kpi.legacyOsmTransferPending = true;
  assert.equal(text(), 'TDM Link');
  kpi.displayTransfer = { targetNetwork: 'OSM' };
  assert.equal(text(), 'TDM Link');
  kpi.displayTransfer.operator = 'L2L_QUALITY';
  assert.equal(text(), 'TDM Link to OSM Link via L2L Quality');
});

test('a weighted display transfer shows the destination only while its selected weight is available', () => {
  const { kpi, text } = fixture();
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_QUALITY', weight: null };
  assert.equal(text(), 'TDM Link');
  kpi.displayTransfer.weight = { type: 'equation', leftExpression: 'W_{Link}' };
  assert.equal(text(), 'TDM Link');
  kpi.description.formulas = [{ name: '', items: [{
    tag: '', formula: 'W_{Link} = 1', leftExpression: 'W_{Link}', rightExpression: '1', generalExplanation: '', terms: []
  }] }];
  assert.equal(text(), 'TDM Link to OSM Link via L2L Quality (weight W_{Link})');
  kpi.displayTransfer.valueLengthProp = true;
  kpi.displayTransfer.weightLengthProp = true;
  assert.match(text(), /Length-Proportional Value · Length-Proportional-Weight/);
  kpi.spatialScales.taz = { ...kpi.spatialScales.taz, applicable: true, areaTransfer: {
    operator: 'L2Z_QUANTITY', weight: { type: 'equation', leftExpression: 'W_{Link}' }
  } };
  assert.match(text(), /TAZ\s*L2Z Quantity \(contribution weight W_\{Link\}\)/);
  kpi.spatialScales.taz.applicable = false;
  kpi.description.formulas = [];
  assert.equal(text(), 'TDM Link');
});

test('an OSM basic unit displays a single network even if a stale transfer is present', () => {
  const { kpi, text } = fixture();
  kpi.linkNetwork = 'OSM';
  assert.equal(text(), 'OSM Link');
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_QUALITY' };
  assert.equal(text(), 'OSM Link');
});

test('the configured link scale name follows the single basic network through display conflation', () => {
  const { config, kpi, text } = fixture();
  config.spatialScaleDefinitions.link.name = 'Segment';
  kpi.linkNetwork = 'Rhino';
  assert.equal(text(), 'Rhino Segment');
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_QUALITY' };
  assert.equal(text(), 'Rhino Segment to OSM Segment via L2L Quality');
});

test('brief summaries show readable unweighted operators alongside their existing result previews', () => {
  const { kpi, text } = fixture();
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_QUANTITY', resultLatex: 'x_o', postExpression: 'x_o/100' };
  kpi.spatialScales.taz = { ...kpi.spatialScales.taz, applicable: true,
    areaTransfer: { operator: 'L2Z_QUALITY', resultLatex: 'x_t' } };
  assert.match(text(), /TDM Link to OSM Link via L2L Quantity\s*x_o\/100/);
  assert.match(text(), /TAZ\s*L2Z Quality\s*x_t/);
  assert.doesNotMatch(text(), /L2L_|L2Z_|\(weight /);
});

test('Sub-Region summaries show independent zones without a type or share weight', () => {
  const { kpi, text } = fixture();
  const scale = kpi.spatialScales.subRegion;
  scale.applicable = true;
  scale.areaTransfer = { operator: 'L2Z_COUNT' };
  assert.match(text(), /Sub-Region\s*L2Z Count · Independent zones/);
  const summary = text();
  scale.areaTransfer = { operator: 'L2Z_COUNT', targetZoneType: 'city', targetSharing: true, targetWeights: null };
  assert.equal(text(), summary);
});

test('both transfer summaries show the selected weight field by its current name', () => {
  const { config, kpi, text } = fixture();
  const field = {
    id: 'weight-field', name: 'Vehicle miles', status: 'Ready' as const, meaning: '', details: '',
    preprocessingNeeded: false, preferredLatex: 'm', dataType: 'number' as const, valueUnit: 'miles', options: []
  };
  config.dataSources = [{
    id: 'network-table', name: 'TDM volumes', category: 'Preprocessed Constants', spatialUnit: 'Link',
    linkNetwork: 'TDM', fields: [field], fieldGroups: []
  }];
  const weight = { type: 'dataField' as const, dataSourceId: 'network-table', fieldId: field.id };
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_QUALITY', weight };
  kpi.spatialScales.taz = { ...kpi.spatialScales.taz, applicable: true, areaTransfer: { operator: 'L2Z_QUALITY', weight } };
  assert.match(text(), /TDM Link to OSM Link via L2L Quality \(weight Vehicle miles\)/);
  assert.match(text(), /TAZ\s*L2Z Quality \(weight Vehicle miles\)/);
  field.name = 'Truck miles';
  assert.equal(text().split('(weight Truck miles)').length - 1, 2);
  assert.doesNotMatch(text(), /Vehicle miles|TDM volumes|weight-field/);
});

test('networks, transfer types and operators have distinct, reusable labels in compact summaries', () => {
  const { kpi, html } = fixture();
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_COUNT' };
  kpi.spatialScales.taz = { ...kpi.spatialScales.taz, applicable: true, areaTransfer: { operator: 'L2Z_COUNT' } };
  const markup = html();
  for (const network of ['TDM', 'OSM']) assert.ok(markup.includes(`class="network-badge" data-network="${network}">${network}</span>`));
  for (const group of ['L2L', 'L2Z']) assert.ok(markup.includes(`class="transfer-type-badge" data-transfer-type="${group}"`));
  assert.equal(markup.match(/class="operator-badge"/g)?.length, 2);
  assert.equal(markup.match(/aria-hidden="true" data-symbol="#"/g)?.length, 2);
});
