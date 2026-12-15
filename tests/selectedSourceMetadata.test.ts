import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { badges } from './transferBadges.ts';
import { createBlankConfig } from '../src/configSchema.ts';
import { sourceTransferDimensions } from '../src/transferGrouping.ts';
import { fieldFlagTone } from '../src/fieldFlags.ts';
import { sourceSpatialLabel, sourceTransferIssue } from '../src/linkTransfers.ts';
import { isScenarioTable } from '../src/scenarios.ts';
import { citationFormulaOptions } from '../src/sourceTransferSymbols.ts';
import type { DataSourceField, KpiDataFieldSource, KpiPoolConfig } from '../src/types.ts';

// Render the selected row with the application's metadata and labels. Its unrelated controls are inert.
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const metadata = app.slice(app.indexOf('const dimensionedSourceLabel ='), app.indexOf('const sourceItemTooltip ='));
const row = app.slice(app.indexOf('  const renderSelectedSourceRow ='), app.indexOf('  const togglePickerGroup =', app.indexOf('  const renderSelectedSourceRow =')));
const compiled = ts.transpileModule(`${metadata}
  (function (config, item, fieldOwner, filterMode = false) {
    const kpi = { sources: [item] };
    ${row}
    return renderSelectedSourceRow(item, sourceItemLabel(config, item));
  })`, { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText;
const inert = () => null;
const selectedRow = runInNewContext(compiled, {
  ...badges, React, sourceTransferDimensions, fieldFlagTone, sourceSpatialLabel, sourceTransferIssue, isScenarioTable, citationFormulaOptions,
  selectionGroups: [], unusedSourceIds: new Set(), transientHighlightedSourceId: undefined,
  sourceItemTooltip: inert, viewSourceDimensionDomain: inert, ViewDomainButton: inert, DebouncedInput: inert,
  FieldFlags: inert, InlineMath: inert, Eye: inert, Trash2: inert,
  SourceTransferEditor: ({ source }: { source: KpiDataFieldSource }) => React.createElement('div', { 'data-transfer-id': source.id })
}) as (config: KpiPoolConfig, source: KpiDataFieldSource, fieldOwner?: { dataSourceId: string; fieldId: string }, filterMode?: boolean) => React.ReactElement;

function fixture() {
  const config = createBlankConfig();
  config.valueEnums = [{ id: 'report', name: 'Report status', options: ['Final', 'Pending'] }];
  const field: DataSourceField = { id: 'events', name: 'Events', dataType: 'enum', options: ['Validated', 'Estimated'],
    preferredLatex: '', details: '', meaning: '', status: 'Ready', valueUnit: '', preprocessingNeeded: false };
  const axis = { id: 'severity', name: 'Crash Severity', options: ['Fatal', 'Serious'] };
  config.dataSources = [{ id: 'crashes', name: 'Crashes', spatialUnit: 'Point',
    fieldGroups: [{ id: 'counts', dimensions: [axis], fieldIds: ['events'], position: 0 }],
    fields: [field, { ...field, id: 'type', name: 'Crash Type', options: ['Rear end', 'Head on'] }] }];
  const source: KpiDataFieldSource = { id: 'citation', type: 'dataField', dataSourceId: 'crashes', fieldId: 'events', latex: 'e',
    transfer: { targetNetwork: 'TDM', operator: 'P2L_COUNT', by: ['type'].map(fieldId => ({ type: 'dataField' as const, dataSourceId: 'crashes', fieldId })) } };
  const render = () => renderToStaticMarkup(selectedRow(config, source));
  return { config, field, axis, source, render };
}

test('processing citations expose the transfer editor before and after configuration while source filters stay read-only', () => {
  const { config, source } = fixture();
  const owner = { dataSourceId: 'network', fieldId: 'processed' };
  const render = () => renderToStaticMarkup(selectedRow(config, source, owner));
  assert.match(render(), /data-transfer-id="citation"/);
  assert.match(render(), /transfer-notation/);
  assert.match(render(), /Group by Crash Type/);
  delete source.transfer;
  assert.match(render(), /data-transfer-id="citation"/);
  assert.doesNotMatch(renderToStaticMarkup(selectedRow(config, source, undefined, true)), /data-transfer-id/);
});

test('a selected Count By field retains its own value domain and dimensions before its grouping fields', () => {
  const { field, render } = fixture();
  for (const dataType of ['enum', 'collection'] as const) {
    field.dataType = dataType;
    field.collectionItemType = dataType === 'collection' ? 'enum' : undefined;
    delete field.enumId;
    const custom = render();
    assert.match(custom, /<b>Custom domain<\/b><small>Validated, Estimated<\/small>/);
    assert.match(custom, /<b>Source dimension · Crash Severity<\/b><small>Fatal, Serious<\/small>[\s\S]*<b>Group by Crash Type<\/b><small>Rear end, Head on<\/small>/);
    assert.match(custom, /class="selected-source-name">[^<]*Events by Crash Severity, Crash Type</);
    field.enumId = 'report';
    const global = render();
    assert.match(global, /<b>Report status<\/b><small>Final, Pending<\/small>/);
    assert.doesNotMatch(global, /Validated, Estimated/);
  }
});

test('ordinary fields and incomplete Count By selections keep the original metadata', () => {
  const { source, render } = fixture();
  const transfer = source.transfer!;
  for (const selected of [undefined, { ...transfer, by: [] }]) {
    source.transfer = selected;
    const markup = render();
    assert.match(markup, /<b>Custom domain<\/b><small>Validated, Estimated<\/small>/);
    const role = selected ? 'Source dimension ·' : 'by';
    assert.ok(markup.includes(`<b>${role} Crash Severity</b><small>Fatal, Serious</small>`));
    assert.doesNotMatch(markup, /Group by Crash Type|conflated to TDM/);
  }
});

test('matching field and Count By dimensions retain both roles while the source name lists the dimension once', () => {
  const { config, axis, render } = fixture();
  const grouping = config.dataSources[0].fields[1];
  axis.id = grouping.id;
  axis.name = grouping.name;
  axis.options = grouping.options;
  const markup = render();
  assert.match(markup, /class="selected-source-name">[^<]*Events by Crash Type</);
  assert.match(markup, /<b>Source dimension · Crash Type<\/b>[\s\S]*<b>Group by Crash Type<\/b>/);
});
