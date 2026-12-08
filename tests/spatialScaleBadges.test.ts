import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { createBlankConfig, createBlankKpi } from '../src/configSchema.ts';
import { areaTransferIssue, displayTransferCall } from '../src/linkTransfers.ts';
import { spatialScaleKeys } from '../src/types.ts';

// Render the actual private App component with the same TSX harness used by other UI tests.
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const component = app.slice(app.indexOf('const transferExpressionItem ='), app.indexOf('\nfunction FormulaDisplay('));
const compiled = ts.transpileModule(`${component}\nSpatialScaleBadges;`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React }
}).outputText;
const SpatialScaleBadges = runInNewContext(compiled, {
  React, spatialScaleKeys, displayTransferCall, areaTransferIssue,
  InteractiveFormulaPreview: ({ item }: { item: { rightExpression: string } }) => React.createElement('math', null, item.rightExpression)
});

function fixture() {
  const config = createBlankConfig();
  const kpi = createBlankKpi();
  kpi.linkNetwork = 'TDM';
  kpi.spatialScales.link.applicable = true;
  kpi.spatialScales.link.isBasicUnit = true;
  const text = () => renderToStaticMarkup(React.createElement(SpatialScaleBadges, { config, kpi }))
    .replace(/<[^>]*>/g, '');
  return { config, kpi, text };
}

test('the link badge shows the OSM destination once an unweighted display transfer has an operator', () => {
  const { kpi, text } = fixture();
  assert.equal(text(), 'TDM Link');
  kpi.displayTransfer = { targetNetwork: 'OSM' };
  assert.equal(text(), 'TDM Link');
  kpi.displayTransfer.operator = 'L2L_AVG';
  assert.equal(text(), 'TDM Link to OSM Link');
});

test('a weighted display transfer shows the destination only while its selected weight is available', () => {
  const { kpi, text } = fixture();
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_AVGW' };
  assert.equal(text(), 'TDM Link');
  kpi.displayTransfer.weight = { type: 'equation', leftExpression: 'W_{Link}' };
  assert.equal(text(), 'TDM Link');
  kpi.description.formulas = [{ name: '', items: [{
    tag: '', formula: 'W_{Link} = 1', leftExpression: 'W_{Link}', rightExpression: '1', generalExplanation: '', terms: []
  }] }];
  assert.equal(text(), 'TDM Link to OSM Link');
  kpi.description.formulas = [];
  assert.equal(text(), 'TDM Link');
});

test('an OSM basic unit displays a single network even if a stale transfer is present', () => {
  const { kpi, text } = fixture();
  kpi.linkNetwork = 'OSM';
  assert.equal(text(), 'OSM Link');
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_AVG' };
  assert.equal(text(), 'OSM Link');
});

test('the configured link scale name follows the single basic network through display conflation', () => {
  const { config, kpi, text } = fixture();
  config.spatialScaleDefinitions.link.name = 'Segment';
  kpi.linkNetwork = 'Rhino';
  assert.equal(text(), 'Rhino Segment');
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_AVG' };
  assert.equal(text(), 'Rhino Segment to OSM Segment');
});

test('the spatial summary previews the final expression or the named output of each completed transfer', () => {
  const { kpi, text } = fixture();
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_SUM', resultLatex: 'x_o', postExpression: 'x_o/100' };
  kpi.spatialScales.taz = { ...kpi.spatialScales.taz, applicable: true,
    areaTransfer: { operator: 'L2A_AVG', resultLatex: 'x_t' } };
  assert.match(text(), /TDM Link to OSM Linkx_o\/100/);
  assert.match(text(), /TAZL2A_AVGx_t/);
  kpi.displayTransfer.operator = 'L2L_AVGW';
  assert.doesNotMatch(text(), /x_o/);
});
