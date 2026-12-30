import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import React from 'react';
import ts from 'typescript';
import { decorateFilterLatex, transferFilterParts } from '../src/transferFilterHighlight.ts';
import { renderFormulaMarkup } from '../src/formulaHtml.ts';
import { badges } from './transferBadges.ts';
import { createBlankConfig, createBlankKpi, repairConfig } from '../src/configSchema.ts';
import { groupLabelLatex } from '../src/transferGrouping.ts';
import { latexReplacer } from '../src/globalDefinitions.ts';
import { uniqueTransferLatex } from '../src/sourceTransferSymbols.ts';
import * as transfers from '../src/linkTransfers.ts';
import { linkNetworks, type AreaTransfer, type KpiDataFieldSource, type ResultLinkTransfer, type SpatialScaleKey } from '../src/types.ts';

// Exercise the editor callbacks before mounting the browser-specific popover and search controls.
const source = readFileSync(new URL('../src/LinkTransferEditors.tsx', import.meta.url), 'utf8');
const components = source.slice(source.indexOf('type WeightOption')).replace(/^export function /gm, 'function ');
const compiled = ts.transpileModule(components + '\n({AreaTransferEditor, DisplayTransferEditor, SourceTransferEditor});', {
  compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React }
}).outputText;
const editors = runInNewContext(compiled, {
  ...badges, ...transfers, React, linkNetworks, ArrowRight: 'svg', TransferOperatorPicker: 'operator-picker', TransferInputPicker: 'input-picker',
  groupLabelLatex, latexReplacer, uniqueTransferLatex, transferFilterParts, decorateFilterLatex, renderFormulaMarkup, Filter: 'svg', Layers: 'svg', useRef: () => ({ current: null }), useEffect: () => {},
  useState: (initial: unknown) => [initial, () => {}], ChevronRight: 'svg', useId: () => 'panel', ChevronDown: 'svg', Plus: 'svg', X: 'svg'
});

function elements(tree: any, result: any[] = []) {
  React.Children.forEach(tree, child => {
    if (!React.isValidElement(child)) return;
    result.push(child);
    elements((child.props as { children?: React.ReactNode }).children, result);
  });
  return result;
}

function transferIssues(nodes: any[]) {
  return nodes.filter(node => node.props.className === 'link-transfer-issue')
    .map(node => React.Children.toArray(node.props.children).join(''));
}

function lengthSettings(inputs: any[]) {
  const settings = inputs.find(node => node.type.name === 'TransferLengthSettings');
  if (!settings) return;
  const details = settings.type(settings.props);
  if (!details) return;
  const nodes = elements(details);
  return {
    open: details.props.open,
    summary: nodes.find(node => node.type === 'span')?.props.children,
    radios: nodes.filter(node => node.props.type === 'radio').map(node => node.props),
    checkbox: nodes.find(node => node.props.type === 'checkbox')?.props
  };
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
  const render = (area = false, scale: SpatialScaleKey = 'taz') => {
    const editor = area ? editors.AreaTransferEditor({
      config, kpi, scale, onChange: (value: AreaTransfer) => { kpi.spatialScales[scale].areaTransfer = value; }
    }) : editors.DisplayTransferEditor({
      config, kpi, onChange: (value: ResultLinkTransfer) => { kpi.displayTransfer = value; }
    });
    const nodes = editor ? elements(editor.type(editor.props)) : [];
    const controls = nodes.find(node => node.type.name === 'OperatorControls');
    const inputs = controls ? elements(controls.type(controls.props)) : [];
    return {
      editor, network: nodes.find(node => node.type === 'select'), input: nodes.find(node => node.type === 'input-picker'),
      issues: transferIssues(nodes), operator: inputs.find(node => node.type === 'operator-picker'),
      sharing: inputs.find(node => node.props.type === 'checkbox'),
      addShare: inputs.find(node => node.props['aria-label'] === 'Add share weight'),
      removeShare: inputs.find(node => node.props['aria-label'] === 'Remove share weight'),
      toggle: (label: string) => inputs.find(node => node.props['aria-label'] === label).props.onClick(),
      weight: inputs.find(node => node.props.label === 'Weight' || node.props.label === 'Contribution weight'),
      share: inputs.find(node => node.props.label === 'Share weight'), length: lengthSettings(inputs)
    };
  };
  return { config, kpi, render };
}

test('length settings start collapsed, use operator defaults, and reset independently of weight selection', () => {
  const { kpi, render } = fixture();
  const choose = (id: string) => render().operator.props.onChange(transfers.transferOperators.find(op => op.id === id));
  const checked = () => render().length!.radios.map(radio => radio.checked);
  choose('L2L_QUANTITY');
  assert.ok(!render().length!.open);
  assert.deepEqual(render().length!.radios.map(radio => radio['aria-label']), ['Length-Proportional Value', 'Length-Invariant-Value']);
  assert.deepEqual(render().length!.radios.map(radio => Boolean(radio['aria-describedby'])), [true, false]);
  assert.deepEqual(checked(), [true, false]);
  render().length!.radios[1].onChange();
  assert.equal(kpi.displayTransfer?.valueLengthProp, false);
  assert.equal(render().length!.summary, 'Length-Invariant-Value');
  render().toggle('Add contribution weight');
  render().weight.props.onPick({ type: 'equation', leftExpression: 'trips' });
  assert.equal(render().length!.checkbox, undefined);
  choose('L2L_QUALITY');
  assert.equal(kpi.displayTransfer?.valueLengthProp, undefined);
  assert.deepEqual(checked(), [false, true]);
  assert.equal(render().length!.checkbox.checked, false);
  render().length!.radios[0].onChange();
  render().length!.checkbox.onChange({ currentTarget: { checked: true } });
  assert.equal(render().length!.summary, 'Length-Proportional Value · Length-Proportional-Weight');
  render().toggle('Remove weight');
  assert.equal(kpi.displayTransfer?.weightLengthProp, undefined);
  assert.equal(render().length!.summary, 'Length-Proportional Value');
  render().length!.radios[1].onChange();
  assert.equal(render().length!.summary, undefined);
  assert.equal(kpi.displayTransfer?.valueLengthProp, undefined);
  choose('L2L_RATE');
  assert.equal(render().length, undefined);
  render().toggle('Add weight');
  assert.equal(render().length, undefined);
  render().weight.props.onPick({ type: 'equation', leftExpression: 'trips' });
  assert.equal(render().length!.radios.length, 0);
  render().length!.checkbox.onChange({ currentTarget: { checked: true } });
  choose('L2L_CATEGORY');
  assert.equal(render().length!.checkbox.checked, true);
  choose('L2L_COUNT');
  assert.equal(render().length, undefined);
  assert.equal(kpi.displayTransfer?.weightLengthProp, undefined);
});

for (const group of ['L2L', 'L2Z'] as const) {
  test(`${group} uses the basic network and retains named results and final expressions when a weight or operator changes`, () => {
    const { config, kpi, render } = fixture();
    const area = group === 'L2Z';
    const current = () => render(area);
    const selection = () => area ? kpi.spatialScales.taz.areaTransfer : kpi.displayTransfer;
    assert.equal(current().network, undefined);
    const op = transfers.transferOperators.find(op => op.id === `${group}_QUALITY`)!;
    current().operator.props.onChange(op);
    assert.equal(selection()?.operator, op.id);
    Object.assign(selection()!, { resultLatex: 'R_{Link}', postExpression: '2 R_{Link}' });
    current().input.props.onChange('trips');
    assert.equal(selection()?.inputLatex, 'trips');
    assert.equal(current().weight, undefined);
    current().toggle('Add weight');
    assert.deepEqual(Array.from(current().weight.props.options, (option: any) => option.name), ['Rhino weight']);
    assert.deepEqual(Array.from(current().weight.props.equations, (option: any) => option.name), ['trips']);
    const rhinoWeight = { type: 'dataField' as const, dataSourceId: 'Rhino', fieldId: 'w' };
    current().weight.props.onPick(rhinoWeight);
    assert.equal(current().length?.checkbox.checked, false);
    assert.equal(current().length?.radios.length, area ? 0 : 2);
    assert.equal(selection()?.weight, rhinoWeight);
    assert.equal(selection()?.inputLatex, 'trips');
    assert.equal(selection()?.resultLatex, 'R_{Link}');
    const saved = transfers.reconcileLinkTransfers(config);
    const call = area ? transfers.areaTransferCall(saved, saved.kpis[0], 'taz') : transfers.displayTransferCall(saved, saved.kpis[0]);
    assert.equal(call?.source_layer, 'Rhino');
    assert.equal(call?.weight, rhinoWeight);
    current().operator.props.onChange(transfers.transferOperators.find(op => op.id === `${group}_MINIMUM`));
    assert.equal(selection()?.postExpression, '2 R_{Link}');
    assert.equal(selection()?.inputLatex, 'trips');
    assert.equal(selection()?.weight, undefined);
    assert.equal(current().weight, undefined);
    current().operator.props.onChange(op);
    current().toggle('Add weight');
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

test('TMC sources offer OSM directly and still flag Rhino as plan only', () => {
  const { config, kpi } = fixture();
  const citation: KpiDataFieldSource = {
    type: 'dataField', id: 'counts', dataSourceId: 'TMC', fieldId: 'w', latex: 'n',
    transfer: { targetNetwork: 'OSM', operator: 'L2L_COUNT' }
  };
  const render = () => elements(editors.SourceTransferEditor({ config, kpi, source: citation }));
  const nodes = render();
  const label = (network: string) => React.Children.toArray(nodes.find(node =>
    node.type === 'option' && node.props.value === network).props.children).join('');
  assert.equal(label('OSM'), 'OSM Link');
  assert.match(label('Rhino'), /plan only/);
  assert.deepEqual(transferIssues(nodes), []);
  citation.transfer!.targetNetwork = 'Rhino';
  assert.match(transferIssues(render())[0], /no direct transfer from TMC to Rhino/);
});

test('TMC display and all link-to-zone transfers render without warnings', () => {
  const { kpi, render } = fixture();
  kpi.linkNetwork = 'TMC';
  kpi.displayTransfer = { targetNetwork: 'OSM', operator: 'L2L_COUNT' };
  const display = render();
  assert.ok(display.editor);
  assert.deepEqual(display.issues, []);
  for (const network of linkNetworks) {
    kpi.linkNetwork = network;
    for (const scale of ['cell', 'taz', 'subRegion', 'region', 'corridor'] as const) {
      const zone = kpi.spatialScales[scale];
      zone.applicable = true;
      zone.areaTransfer = { operator: 'L2Z_COUNT' };
      const { editor, issues } = render(true, scale);
      assert.ok(editor);
      assert.deepEqual(issues, [], `${network} to ${scale}`);
    }
  }
});

test('native OSM has no display transfer and still supports area transfers', () => {
  const { kpi, render } = fixture();
  kpi.linkNetwork = 'OSM';
  assert.equal(render().editor, null);
  assert.equal(render(true).network, undefined);
  render(true).operator.props.onChange(transfers.transferOperators.find(op => op.id === 'L2Z_QUALITY'));
  assert.equal(kpi.spatialScales.taz.areaTransfer?.operator, 'L2Z_QUALITY');
  assert.equal(kpi.displayTransfer, undefined);
});

test('Sub-Region uses independent zones without type or sharing controls, even for legacy settings', () => {
  const { kpi, render } = fixture();
  const zone = kpi.spatialScales.subRegion;
  zone.applicable = true;
  const legacy = { operator: 'L2Z_COUNT', inputLatex: 'trips', targetZoneType: 'city', targetSharing: true,
    targetWeights: { type: 'dataField', dataSourceId: 'zones', fieldId: 'share' } } as const;
  zone.areaTransfer = legacy;
  const current = () => render(true, 'subRegion');
  const checkControls = () => {
    const { network, sharing, addShare, removeShare, share } = current();
    assert.equal(network, undefined);
    assert.equal(sharing, undefined);
    assert.equal(addShare, undefined);
    assert.equal(removeShare, undefined);
    assert.equal(share, undefined);
  };
  checkControls();
  for (const id of ['L2Z_QUANTITY', 'L2Z_QUALITY', 'L2Z_COUNT'] as const) {
    current().operator.props.onChange(transfers.transferOperators.find(op => op.id === id));
    checkControls();
    assert.equal(zone.areaTransfer.operator, id);
    assert.equal(zone.areaTransfer.targetSharing, id === 'L2Z_QUALITY' ? undefined : false);
    if (id === 'L2Z_COUNT') assert.equal(current().input, undefined);
    else assert.equal(current().input.props.inputLatex, 'trips');
  }
});

test('TAZ sharing remains optional and OSM corridors only allow default sharing', () => {
  const { kpi, render } = fixture();
  kpi.linkNetwork = 'OSM';
  const zone = kpi.spatialScales.taz;
  zone.areaTransfer = { operator: 'L2Z_COUNT', inputLatex: 'trips' };
  const current = () => render(true);
  assert.equal(current().input, undefined);
  assert.equal(current().sharing.props.checked, true);
  assert.ok(current().addShare);
  current().sharing.props.onChange({ currentTarget: { checked: false } });
  assert.equal(current().addShare, undefined);
  assert.equal(zone.areaTransfer.targetSharing, false);
  current().operator.props.onChange(transfers.transferOperators.find(op => op.id === 'L2Z_QUALITY'));
  assert.equal(current().input.props.inputLatex, 'trips');
  assert.equal(current().sharing, undefined);
  assert.equal(zone.areaTransfer.targetSharing, undefined);

  const corridor = kpi.spatialScales.corridor;
  corridor.applicable = true;
  corridor.areaTransfer = { operator: 'L2Z_COUNT', targetWeights: null };
  const tags = () => render(true, 'corridor');
  assert.equal(tags().sharing, undefined);
  tags().toggle('Remove share weight');
  assert.equal(tags().addShare, undefined);
  assert.equal(tags().share, undefined);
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
    transfer: { operator: 'P2L_COUNT', targetNetwork: 'OSM' }
  };
  const render = () => {
    const nodes = elements(editors.SourceTransferEditor({ config, kpi: config.kpis[0], source: citation, onChange: (transfer: KpiDataFieldSource['transfer']) => { citation.transfer = transfer; } }));
    const controls = nodes.find(node => node.type.name === 'OperatorControls');
    const inputs = elements(controls.type(controls.props));
    const group = inputs.find(node => node.type.name === 'ByPicker');
    const matching = inputs.find(node => node.type.name === 'PointMatchingFields');
    const selectors = matching ? elements(matching.type(matching.props)).filter(node => node.type === 'select') : [];
    const filter = inputs.find(node => node.type.name === 'FilterEditor');
    const condition = filter ? elements(filter.type(filter.props)) : [];
    const fieldPickers = condition.filter(node => node.props.label === 'Filter field');
    const aliases = condition.filter(node => node.props.onBlur);
    return { picker: group && group.type(group.props).props, operator: inputs.find(node => node.type === 'operator-picker'), length: lengthSettings(inputs),
      network: nodes.find(node => node.type === 'select'), selectors,
      weight: inputs.find(node => node.props.label === 'Contribution weight'), share: inputs.find(node => node.props.label === 'Share weight'),
      toggle: (label: string) => inputs.find(node => node.props['aria-label'] === label).props.onClick(), fields: fieldPickers[0], alias: aliases[0], fieldPickers, aliases,
      add: condition.find(node => node.props['aria-label'] === 'Add filter field'),
      remove: condition.filter(node => node.props.className === 'mini-icon-button condition-remove-field'),
      predicate: condition.find(node => node.props.value !== undefined),
      preview: condition.find(node => node.type.name === 'TransferFilterPreview') };
  };
  const select = (id: string) => render().operator.props.onChange(transfers.transferOperators.find(operator => operator.id === id));
  return { config, render, select, citation };
}

const fieldIds = (picker: any) => Array.from(picker.props.options, ({ weight }: any) => [weight.dataSourceId, weight.fieldId]);

test('point matching fields are optional, typed, local and independent of the statistic', () => {
  const { render, citation, select, config } = pointFixture();
  const { selectors } = render();
  const choices = (node: any) => elements(node).filter(child => child.type === 'option').map(child => child.props.children);
  assert.equal(selectors.length, 4);
  for (const node of selectors.slice(0, 3)) assert.deepEqual(choices(node), ['None', 'Severity']);
  const heading = selectors[3];
  assert.deepEqual(choices(heading), ['None', 'TDM weight']);
  heading.props.onChange({ currentTarget: { value: elements(heading).find(node => node.props.children === 'TDM weight').props.value } });
  select('P2L_QUALITY');
  const bound = transfers.sourceTransferCall(config, citation)?.point_columns?.heading;
  assert.equal(bound?.fieldId, 'w');
  assert.equal(bound?.dataSourceId, citation.dataSourceId);
  citation.transfer!.pointHints!.heading = null;
  assert.equal(render().selectors[3].props['aria-invalid'], true);
  render().selectors[3].props.onChange({ currentTarget: { value: '' } });
  assert.equal(citation.transfer?.pointHints, undefined);
});

test('citation weights use separate numeric lists for compatible source and target units, independent of Filter and By', () => {
  const { config, render, citation, select } = pointFixture();
  const point = config.dataSources[0];
  const field = point.fields[0];
  config.dataSources.push({ ...point, id: 'extra', fields: [{ ...field, id: 'count' }] });
  const osm = config.dataSources.find(t => t.linkNetwork === 'OSM')!;
  osm.fields.push({ ...field, id: 'id', dataType: 'id' }, { ...field, id: 'list', dataType: 'collection', collectionItemType: 'number' });
  select('P2L_QUANTITY');
  assert.equal(render().share, undefined);
  render().toggle('Add share weight');
  assert.equal(render().weight, undefined);
  assert.deepEqual(fieldIds(render().share), [['OSM', 'w']]);
  render().share.props.onPick(render().share.props.options[0].weight);
  render().toggle('Add contribution weight');
  assert.deepEqual(fieldIds(render().weight), [[point.id, 'w'], ['extra', 'count']]);
  assert.equal(render().weight.props.equations, undefined);
  render().weight.props.onPick(render().weight.props.options[1].weight);
  assert.equal(transfers.sourceTransferIssue(config, citation), undefined);
  assert.equal(transfers.sourceTransferCall(config, citation)?.target_weights?.dataSourceId, osm.id);
  render().network.props.onChange({ target: { value: 'Rhino' } });
  assert.equal(citation.transfer?.targetWeights, null);
  assert.equal(citation.transfer?.weight?.type, 'dataField');
  assert.deepEqual(fieldIds(render().share), [['Rhino', 'w']]);
  render().toggle('Remove share weight');
  assert.equal(transfers.sourceTransferIssue(config, citation), undefined);
  point.spatialUnit = config.spatialScaleDefinitions.link.name;
  point.linkNetwork = 'TDM';
  select('L2L_QUANTITY');
  config.dataSources.push({ ...point, id: 'same-network', fields: [{ ...field, id: 'volume' }] });
  assert.deepEqual(fieldIds(render().weight), [[point.id, 'w'], ['same-network', 'volume']]);
  render().toggle('Add share weight');
  assert.deepEqual(fieldIds(render().share), [['Rhino', 'w']]);
});

test('result contributions use the basic network and share weights use OSM or the configured area unit', () => {
  const { config, render, kpi } = fixture();
  config.spatialScaleDefinitions.taz.name = 'Traffic district';
  const field = config.dataSources[0].fields[0];
  config.dataSources.push({ id: 'districts', name: 'Areas', spatialUnit: 'Traffic district', fieldGroups: [], fields: [
    field, { ...field, id: 'name', dataType: 'text' }
  ] }, { id: 'stale', name: 'Old areas', spatialUnit: 'TAZ', fieldGroups: [], fields: [field] });
  for (const area of [false, true]) {
    const current = () => render(area);
    const choose = (label: string) => current().operator.props.onChange(transfers.transferOperators.find(op => op.label === label && op.group === (area ? 'L2Z' : 'L2L')));
    choose('Quantity');
    current().toggle('Add contribution weight');
    current().toggle('Add share weight');
    assert.deepEqual(fieldIds(current().weight), [['Rhino', 'w']]);
    assert.deepEqual(fieldIds(current().share), [[area ? 'districts' : 'OSM', 'w']]);
    assert.equal(current().share.props.equations, undefined);
    const { weight, share } = current();
    weight.props.onPick(weight.props.options[0].weight);
    current().share.props.onPick(share.props.options[0].weight);
    for (const label of ['Quantity', 'Count']) {
      choose(label);
      const call = area ? transfers.areaTransferCall(config, kpi, 'taz') : transfers.displayTransferCall(config, kpi);
      assert.deepEqual(call?.weight, weight.props.options[0].weight);
      assert.deepEqual(call?.target_weights, share.props.options[0].weight);
    }
    choose('Rate');
    assert.equal(current().share, undefined);
    assert.deepEqual(current().weight.props.weight, weight.props.options[0].weight);
  }
});

test('source options are hidden initially and compatible choices persist across operators', () => {
  const { render, citation, select } = pointFixture();
  assert.equal(render().picker, undefined);
  assert.equal(render().fields, undefined);
  render().toggle('Add by');
  const options = render().picker.options;
  assert.deepEqual(Array.from(options, (option: any) => option.field.id), ['severity']);
  render().picker.onPick(options[0]);
  assert.equal(render().picker.selectionLabel, 'Severity');
  render().toggle('Add contribution weight');
  assert.equal(citation.transfer?.weight, null);
  select('P2L_QUANTITY');
  assert.equal(citation.transfer?.weight, null);
  assert.equal(render().length, undefined);
  render().toggle('Add share weight');
  assert.equal(citation.transfer?.targetWeights, null);
  select('P2L_MAXIMUM');
  assert.equal(citation.transfer?.weight, undefined);
  assert.equal(citation.transfer?.targetWeights, undefined);
  assert.equal(render().picker.selectionLabel, 'Severity');
  render().toggle('Remove by');
  assert.equal(citation.transfer?.by, undefined);
});

test('Filter edits preserve field references, independent aliases, SQL strings and the shared predicate', () => {
  const { render, citation, select } = pointFixture();
  render().toggle('Add filter');
  const filter = () => citation.transfer!.filter!;
  const pick = (row: number, id: string) => {
    const picker = render().fieldPickers[row].props;
    picker.onPick(picker.options.find((option: any) => option.field.id === id));
  };
  const rename = (row: number, value: string) => {
    const input = { value };
    render().aliases[row].props.onBlur({ currentTarget: input });
    return input.value;
  };
  assert.equal(filter().fields[0].field.fieldId, citation.fieldId);
  rename(0, 'w');
  render().add.props.onClick();
  assert.equal(render().add.props.disabled, true);
  assert.deepEqual(Array.from(render().fieldPickers[1].props.options, (o: any) => o.field.id), ['severity', 'modes']);
  pick(1, 'modes');
  rename(1, 'w_ref');
  render().add.props.onClick();
  pick(2, 'severity');
  assert.equal(render().add.props.disabled, true);
  render().predicate.props.onChange({ target: { value: "w > w_ref AND w_ref != 'w'" } });
  assert.equal(rename(1, 'w'), 'w_ref');
  rename(0, 'v');
  assert.equal(filter().expression, "v > w_ref AND w_ref != 'w'");
  assert.equal(render().remove[1].props['aria-disabled'], true);
  render().remove[1].props.onClick();
  assert.equal(filter().fields.length, 3);
  assert.equal(rename(0, ''), 'v');
  render().remove[2].props.onClick();
  assert.equal(filter().fields.length, 2);
  pick(0, 'severity');
  select('P2L_MINIMUM');
  assert.equal(filter().fields[0].alias, 'v');
  assert.equal(filter().expression, "v > w_ref AND w_ref != 'w'");
  render().predicate.props.onChange({ target: { value: 'w_ref > 2' } });
  rename(0, 'w');
  assert.equal(render().remove[0].props['aria-disabled'], false);
  render().remove[0].props.onClick();
  assert.equal(filter().fields[0].field.fieldId, 'modes');
  render().toggle('Remove filter');
  assert.equal(citation.transfer?.filter, undefined);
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
  const { preview } = render();
  const markup = preview.type(preview.props).props;
  assert.equal(markup['aria-label'], 's > 2');
  assert.match(markup.dangerouslySetInnerHTML.__html, /formula-source-token/);
});

test('a citation opens its transfer settings by default only when a transfer exists', () => {
  const { config, citation } = pointFixture();
  const expanded = () => elements(editors.SourceTransferEditor({ config, kpi: config.kpis[0], source: citation }))
    .find(node => node.props['aria-controls'] === 'panel').props['aria-expanded'];
  assert.equal(expanded(), true);
  delete citation.transfer!.operator;
  assert.equal(expanded(), true);
  delete citation.transfer;
  assert.equal(expanded(), false);
});

test('By shows the linked domain in the selection and choices, and follows domain changes', () => {
  const { config, render } = pointFixture();
  const field = config.dataSources[0].fields.find(field => field.id === 'severity')!;
  field.enumId = 'severity-domain';
  config.valueEnums = [{ id: field.enumId, name: 'Crash Severity', options: ['Fatal', 'Serious'] }];
  render().toggle('Add by');
  const { picker } = render();
  assert.equal(picker.description, '');
  assert.match(picker.options[0].detail, /Domain · Crash Severity/);
  picker.onPick(picker.options[0]);
  assert.equal(render().picker.selectionLabel, 'Severity');
  assert.equal(render().picker.description, 'Domain · Crash Severity');
  config.valueEnums[0].name = 'Injury Severity';
  assert.equal(render().picker.description, 'Domain · Injury Severity');
  config.valueEnums = [];
  assert.equal(render().picker.description, 'Missing domain');
  delete field.enumId;
  assert.equal(render().picker.description, 'Custom domain');
  render().toggle('Remove by');
  assert.equal(render().picker, undefined);
});
