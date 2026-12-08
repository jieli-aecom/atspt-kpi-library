import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import React from 'react';
import ts from 'typescript';
import { createBlankConfig, createBlankKpi, repairConfig } from '../src/configSchema.ts';
import { countByLabelLatex } from '../src/countByFormula.ts';
import { latexReplacer } from '../src/globalDefinitions.ts';
import { uniqueTransferLatex } from '../src/sourceTransferSymbols.ts';
import * as transfers from '../src/linkTransfers.ts';
import { linkNetworks, type AreaTransfer, type KpiDataFieldSource, type ResultLinkTransfer } from '../src/types.ts';

// Exercise the editor callbacks before mounting the browser-specific popover and search controls.
const source = readFileSync(new URL('../src/LinkTransferEditors.tsx', import.meta.url), 'utf8');
const components = source.slice(source.indexOf('type WeightOption')).replace(/^export function /gm, 'function ');
const compiled = ts.transpileModule(components + '\n({AreaTransferEditor, DisplayTransferEditor, SourceTransferEditor});', {
  compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React }
}).outputText;
const editors = runInNewContext(compiled, {
  ...transfers, React, linkNetworks, ArrowRight: 'svg', TransferOperatorPicker: 'operator-picker', TransferInputPicker: 'input-picker',
  countByLabelLatex, latexReplacer, uniqueTransferLatex, InlineMath: 'math-preview', useRef: () => ({ current: null }), useEffect: () => {},
  useState: () => [true, () => {}], useId: () => 'panel', ChevronDown: 'svg', Plus: 'svg', X: 'svg'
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
  kpi.linkNetwork = 'Rhino';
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
      editor, network: nodes.find(node => node.type === 'select'), input: nodes.find(node => node.type === 'input-picker'),
      operator: inputs.find(node => node.type === 'operator-picker'),
      weight: inputs.find(node => node.props.onPick)
    };
  };
  return { config, kpi, render };
}

for (const group of ['L2L', 'L2A'] as const) {
  test(`${group} uses the basic network and retains named results and final expressions when a weight or operator changes`, () => {
    const { config, kpi, render } = fixture();
    const area = group === 'L2A';
    const current = () => render(area);
    const selection = () => area ? kpi.spatialScales.taz.areaTransfer : kpi.displayTransfer;
    assert.equal(current().network, undefined);
    const op = transfers.transferOperators.find(op => op.id === `${group}_AVGW`)!;
    current().operator.props.onChange(op);
    assert.equal(selection()?.operator, op.id);
    Object.assign(selection()!, { resultLatex: 'R_{Link}', postExpression: '2 R_{Link}' });
    current().input.props.onChange('trips');
    assert.equal(selection()?.inputLatex, 'trips');
    assert.deepEqual(Array.from(current().weight.props.options, (option: any) => option.name), ['trips', 'Rhino weight']);
    const rhinoWeight = { type: 'dataField' as const, dataSourceId: 'Rhino', fieldId: 'w' };
    current().weight.props.onPick(rhinoWeight);
    assert.equal(selection()?.weight, rhinoWeight);
    assert.equal(selection()?.inputLatex, 'trips');
    assert.equal(selection()?.resultLatex, 'R_{Link}');
    const saved = transfers.reconcileLinkTransfers(config);
    const call = area ? transfers.areaTransferCall(saved, saved.kpis[0], 'taz') : transfers.displayTransferCall(saved, saved.kpis[0]);
    assert.equal(call?.arguments[1], 'Rhino');
    assert.equal(call?.arguments[3], rhinoWeight);
    current().operator.props.onChange(transfers.transferOperators.find(op => op.id === `${group}_AVG`));
    assert.equal(selection()?.postExpression, '2 R_{Link}');
    assert.equal(selection()?.inputLatex, 'trips');
    assert.equal(selection()?.weight, undefined);
    assert.equal(current().weight, undefined);
    current().operator.props.onChange(op);
    current().weight.props.onPick({ type: 'equation', leftExpression: 'trips' });
    assert.equal(selection()?.weight?.type, 'equation');
    current().input.props.onChange(undefined);
    assert.equal(selection()?.inputLatex, undefined);
    assert.equal(selection()?.weight?.type, 'equation');
    assert.equal(selection()?.operator, op.id);
    assert.equal(selection()?.resultLatex, 'R_{Link}');
    assert.equal(selection()?.postExpression, '2 R_{Link}');
    if (area) assert.equal(kpi.displayTransfer, undefined);
    else assert.deepEqual(kpi.spatialScales.taz.areaTransfer, {});
  });
}

test('native OSM has no display transfer and still supports area transfers', () => {
  const { kpi, render } = fixture();
  kpi.linkNetwork = 'OSM';
  assert.equal(render().editor, null);
  assert.equal(render(true).network, undefined);
  render(true).operator.props.onChange(transfers.transferOperators.find(op => op.id === 'L2A_AVG'));
  assert.equal(kpi.spatialScales.taz.areaTransfer?.operator, 'L2A_AVG');
  assert.equal(kpi.displayTransfer, undefined);
});

function pointFixture() {
  const { config } = fixture();
  const point = config.dataSources[0];
  point.spatialUnit = 'Point';
  delete point.linkNetwork;
  const value = point.fields[0];
  point.fields.push(
    { ...value, id: 'severity', name: 'Severity', dataType: 'enum', preferredLatex: '' },
    { ...value, id: 'modes', name: 'Modes', dataType: 'collection', collectionItemType: 'enum' }
  );
  config.dataSources[1].fields.push({ ...value, id: 'remote', dataType: 'enum' });
  const citation: KpiDataFieldSource = {
    type: 'dataField', id: 'counts', dataSourceId: point.id, fieldId: value.id, latex: 'n',
    transfer: { operator: 'P2L_COUNTBY', targetNetwork: 'OSM' }
  };
  const render = () => {
    const nodes = elements(editors.SourceTransferEditor({ config, source: citation, onChange: (transfer: KpiDataFieldSource['transfer']) => { citation.transfer = transfer; } }));
    const group = nodes.find(node => node.type.name === 'CountByFields');
    const filter = nodes.find(node => node.type.name === 'PointCountCondition');
    const condition = filter ? elements(filter.type(filter.props)) : [];
    const controls = nodes.find(node => !!node.props.weightOptions);
    const inputs = elements(controls.type(controls.props));
    const fieldPickers = condition.filter(node => node.props.label === 'Condition field');
    const aliases = condition.filter(node => node.props.onBlur);
    return { picker: group && group.type(group.props).props, operator: inputs.find(node => node.type === 'operator-picker'),
      toggle: condition.find(node => node.props.type === 'checkbox'), fields: fieldPickers[0], alias: aliases[0], fieldPickers, aliases,
      add: condition.find(node => node.props['aria-label'] === 'Add condition field'),
      remove: condition.filter(node => node.props.className === 'mini-icon-button condition-remove-field'),
      predicate: condition.find(node => node.props.value !== undefined),
      preview: condition.find(node => node.type === 'math-preview') };
  };
  const select = (id: string) => render().operator.props.onChange(transfers.transferOperators.find(operator => operator.id === id));
  return { config, render, select, citation };
}

test('Count By toggles eligible fields in selection order and clears grouping when switching operators', () => {
  const { render, citation, select } = pointFixture();
  const options = render().picker.options;
  assert.deepEqual(Array.from(options, (option: { id: string }) => option.id), ['severity', 'modes']);
  render().picker.onPick(options[1]);
  render().picker.onPick(options[0]);
  assert.deepEqual(Array.from(citation.transfer!.groupByFieldIds!), ['modes', 'severity']);
  assert.equal(render().picker.selectionLabel, 'Modes, Severity');
  render().picker.onPick(options[1]);
  assert.equal(render().picker.selectionLabel, 'Severity');
  select('P2L_COUNTBY');
  assert.equal(render().picker.selectionLabel, 'Severity');
  select('P2L_COUNT');
  assert.equal(render().picker, undefined);
  assert.equal(citation.transfer!.groupByFieldIds, undefined);
  select('P2L_COUNTBY');
  assert.equal(render().picker.selectedKeys.size, 0);
  assert.equal(citation.transfer!.weight, undefined);
});

test('Count and Count By share the optional condition and safely rename its local field symbol', () => {
  const { render, citation, select } = pointFixture();
  const setEnabled = (checked: boolean) => render().toggle.props.onChange({ target: { checked } });
  const pick = (id: string) => {
    const picker = render().fields.props;
    picker.onPick(picker.options.find((option: { field: { id: string } }) => option.field.id === id));
  };
  select('P2L_COUNT');
  assert.equal(render().fields, undefined);
  setEnabled(true);
  assert.equal(citation.transfer!.condition!.fields[0].fieldId, citation.fieldId);
  assert.equal(citation.transfer!.condition!.fields[0].latex, 'w');
  assert.deepEqual(Array.from(render().fields.props.options, (option: any) => option.field.id), ['w', 'severity', 'modes']);
  pick('severity');
  assert.equal(citation.transfer!.condition!.fields[0].latex, 'Severity');
  render().predicate.props.onChange({ target: { value: 'Severity > 0 + SeverityCode' } });
  render().alias.props.onBlur({ currentTarget: { value: 's' } });
  assert.equal(citation.transfer!.condition!.expression, 's > 0 + SeverityCode');
  assert.equal(render().preview.props.math, 's > 0 + SeverityCode');
  pick('modes');
  assert.equal(citation.transfer!.condition!.fields[0].latex, 's');
  const predicate = { ...citation.transfer!.condition };
  select('P2L_COUNTBY');
  render().picker.onPick(render().picker.options[0]);
  select('P2L_COUNTBY');
  assert.deepEqual({ ...citation.transfer!.condition }, predicate);
  assert.deepEqual(Array.from(citation.transfer!.groupByFieldIds!), ['severity']);
  setEnabled(false);
  assert.equal(citation.transfer!.condition, undefined);
  assert.equal(render().picker.selectionLabel, 'Severity');
  setEnabled(true);
  select('P2L_COUNT');
  assert.equal(citation.transfer!.condition!.fields[0].fieldId, citation.fieldId);
  assert.equal(citation.transfer!.groupByFieldIds, undefined);
  select('P2L_SUM');
  assert.equal(citation.transfer!.condition, undefined);
  assert.equal(render().toggle, undefined);
});

test('condition rows share one predicate and protect independent fields and overlapping symbols', () => {
  const { render, select, citation } = pointFixture();
  select('P2L_COUNT');
  render().toggle.props.onChange({ target: { checked: true } });
  const condition = () => citation.transfer!.condition!;
  const pick = (row: number, id: string) => {
    const picker = render().fieldPickers[row].props;
    picker.onPick(picker.options.find((option: any) => option.field.id === id));
  };
  const rename = (row: number, value: string) => {
    const input = { value };
    render().aliases[row].props.onBlur({ currentTarget: input });
    return input.value;
  };
  render().add.props.onClick();
  assert.equal(render().add.props.disabled, true);
  assert.deepEqual(Array.from(render().fieldPickers[1].props.options, (o: any) => o.field.id), ['severity', 'modes']);
  pick(1, 'modes');
  assert.notEqual(condition().fields[1].latex, 'w');
  rename(1, 'w_{ref}');
  render().add.props.onClick();
  pick(2, 'severity');
  assert.equal(render().add.props.disabled, true);
  const expression = 'w > w_{ref} + watt';
  render().predicate.props.onChange({ target: { value: expression } });
  assert.equal(rename(1, 'w'), 'w_{ref}');
  assert.equal(condition().expression, expression);
  rename(0, 'v');
  assert.equal(condition().expression, 'v > w_{ref} + watt');
  assert.equal(render().remove[1].props['aria-disabled'], true);
  render().remove[1].props.onClick();
  assert.equal(condition().fields.length, 3);
  assert.equal(rename(0, ''), 'v');
  render().remove[2].props.onClick();
  assert.equal(condition().fields.length, 2);
  pick(0, 'severity');
  assert.equal(condition().fields[0].latex, 'v');
  assert.equal(condition().expression, 'v > w_{ref} + watt');
  render().predicate.props.onChange({ target: { value: 'w_{ref} > 2' } });
  rename(0, 'w');
  assert.equal(render().remove[0].props['aria-disabled'], false);
  render().remove[0].props.onClick();
  assert.equal(condition().fields[0].fieldId, 'modes');
  assert.equal(condition().expression, 'w_{ref} > 2');
});

test('a saved single-field condition opens as one editable row', () => {
  const { config, citation, render } = pointFixture();
  const saved = {
    ...config, schemaVersion: 65, kpis: [{ ...config.kpis[0], sources: [{ ...citation, transfer: {
      targetNetwork: 'OSM', operator: 'P2L_COUNT', condition: { fieldId: 'severity', latex: 's', expression: 's > 2' }
    } }] }]
  };
  citation.transfer = (repairConfig(saved).config.kpis[0].sources[0] as KpiDataFieldSource).transfer;
  assert.equal(render().fieldPickers.length, 1);
  assert.equal(render().fields.props.selectionLabel, 'Severity');
  assert.equal(render().alias.props.defaultValue, 's');
  assert.equal(render().predicate.props.value, 's > 2');
});
