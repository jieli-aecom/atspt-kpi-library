import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import React from 'react';
import ts from 'typescript';
import { createBlankConfig, createBlankKpi } from '../src/configSchema.ts';
import * as transfers from '../src/linkTransfers.ts';
import { linkNetworks, type AreaTransfer, type ResultLinkTransfer } from '../src/types.ts';

// Exercise the editor callbacks before mounting the browser-specific popover and search controls.
const source = readFileSync(new URL('../src/LinkTransferEditors.tsx', import.meta.url), 'utf8');
const components = source.slice(source.indexOf('type WeightOption')).replace(/^export function /gm, 'function ');
const compiled = ts.transpileModule(components + '\n({AreaTransferEditor, DisplayTransferEditor});', {
  compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React }
}).outputText;
const editors = runInNewContext(compiled, {
  ...transfers, React, linkNetworks, ArrowRight: 'svg', TransferOperatorPicker: 'operator-picker'
});

function elements(tree: any, result: any[] = []) {
  React.Children.forEach(tree, child => {
    if (!React.isValidElement(child)) return;
    result.push(child);
    elements((child.props as { children?: React.ReactNode }).children, result);
  });
  return result;
}

function fixture() {
  const config = createBlankConfig();
  config.dataSources = linkNetworks.map(network => ({
    id: network, name: network, spatialUnit: 'Link', linkNetwork: network, fieldGroups: [], fields: [{
      id: 'w', name: network + ' weight', status: 'Ready', meaning: '', details: '', preprocessingNeeded: false,
      preferredLatex: 'w', dataType: 'number', valueUnit: '', options: []
    }]
  }));
  const kpi = createBlankKpi();
  kpi.linkNetworks = ['TMC', 'Rhino'];
  kpi.spatialScales.link = { ...kpi.spatialScales.link, applicable: true, isBasicUnit: true };
  kpi.spatialScales.taz = { ...kpi.spatialScales.taz, applicable: true, areaTransfer: {} };
  kpi.description.formulas = [{ name: 'Weights', items: [{
    tag: '', leftExpression: 'trips', formula: 'trips = 1', rightExpression: '1', generalExplanation: '', terms: []
  }] }];
  config.kpis = [kpi];
  const render = (area = false) => {
    const editor = area ? editors.AreaTransferEditor({
      config, kpi, scale: 'taz', onChange: (value: AreaTransfer) => { kpi.spatialScales.taz.areaTransfer = value; }
    }) : editors.DisplayTransferEditor({
      config, kpi, onChange: (value: ResultLinkTransfer) => { kpi.displayTransfer = value; }
    });
    const nodes = editor ? elements(editor.type(editor.props)) : [];
    const controls = nodes.find(node => node.props.weightOptions);
    const inputs = controls ? elements(controls.type(controls.props)) : [];
    return {
      editor, network: nodes.find(node => node.type === 'select'),
      operator: inputs.find(node => node.type === 'operator-picker'),
      weight: inputs.find(node => node.props.onPick)
    };
  };
  return { config, kpi, render };
}

for (const group of ['L2L', 'L2A'] as const) {
  test(`${group} result editor scopes weights and preserves its selected network through subsequent edits`, () => {
    const { config, kpi, render } = fixture();
    const area = group === 'L2A';
    const current = () => render(area);
    const selection = () => area ? kpi.spatialScales.taz.areaTransfer : kpi.displayTransfer;
    assert.equal(current().operator, undefined);
    assert.deepEqual(elements(current().network.props.children).map(node => node.props.value), ['', 'TMC', 'Rhino']);

    current().network.props.onChange({ target: { value: 'Rhino' } });
    const op = transfers.transferOperators.find(op => op.id === `${group}_AVGW`)!;
    current().operator.props.onChange(op);
    assert.equal(selection()?.sourceNetwork, 'Rhino');
    assert.deepEqual(Array.from(current().weight.props.options, (option: any) => option.name), ['trips', 'Rhino weight']);
    const rhinoWeight = { type: 'dataField' as const, dataSourceId: 'Rhino', fieldId: 'w' };
    current().weight.props.onPick(rhinoWeight);
    assert.equal(selection()?.weight, rhinoWeight);
    assert.equal(selection()?.sourceNetwork, 'Rhino');
    const saved = transfers.reconcileLinkTransfers(config);
    const call = area ? transfers.areaTransferCall(saved, saved.kpis[0], 'taz') : transfers.displayTransferCall(saved, saved.kpis[0]);
    assert.equal(call?.arguments[1], 'Rhino');
    assert.equal(call?.arguments[3], rhinoWeight);
    current().network.props.onChange({ target: { value: 'TMC' } });
    assert.equal(selection()?.operator, op.id);
    assert.equal(selection()?.sourceNetwork, 'TMC');
    assert.equal(selection()?.weight, undefined);
    assert.deepEqual(Array.from(current().weight.props.options, (option: any) => option.name), ['trips', 'TMC weight']);
    current().weight.props.onPick({ type: 'equation', leftExpression: 'trips' });
    assert.equal(selection()?.sourceNetwork, 'TMC');
    if (area) assert.equal(kpi.displayTransfer, undefined);
    else assert.deepEqual(kpi.spatialScales.taz.areaTransfer, {});
  });
}

test('singleton, multi-network OSM and independent area results expose the appropriate choices', () => {
  const { kpi, render } = fixture();
  kpi.linkNetworks = ['TMC', 'OSM'];
  assert.equal(render().editor, null);
  assert.equal(render(true).network.props.value, '');
  render(true).network.props.onChange({ target: { value: 'OSM' } });
  assert.equal(kpi.spatialScales.taz.areaTransfer?.sourceNetwork, 'OSM');
  kpi.linkNetworks = undefined;
  kpi.linkNetwork = 'Rhino';
  assert.equal(render().network, undefined);
  render().operator.props.onChange(transfers.transferOperators.find(op => op.id === 'L2L_AVG'));
  assert.equal(kpi.displayTransfer?.targetNetwork, 'OSM');
  assert.equal(kpi.displayTransfer?.operator, 'L2L_AVG');
  assert.equal(kpi.displayTransfer?.sourceNetwork, undefined);
});
