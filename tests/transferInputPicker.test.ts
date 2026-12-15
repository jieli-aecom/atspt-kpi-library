import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { badges } from './transferBadges.ts';
import { createBlankConfig, createBlankKpi } from '../src/configSchema.ts';
import { defaultTransferInputLatex, resolveTransferInput, transferInputOptions } from '../src/linkTransfers.ts';

const source = readFileSync(new URL('../src/TransferInputPicker.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source.slice(source.indexOf('type Props')).replace('export function', 'function') + '\nTransferInputPicker;', {
  compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React }
}).outputText;

function fixture(initial?: string) {
  const config = createBlankConfig();
  const kpi = createBlankKpi();
  const latex = String.raw`Q_{\mathrm{Rhino}}`;
  kpi.sources = [{ id: 'speed', type: 'custom', name: 'Speed', latex }];
  kpi.description.formulas = [{ name: 'Flow', items: [{ tag: 'Flow', leftExpression: 'R', rightExpression: 'x', formula: 'R = x', generalExplanation: '', terms: [] }] }];
  let value = initial;
  let changes = 0;
  let slot = 0;
  const states: any[] = [];
  const component = runInNewContext(compiled, {
    ...badges, React, FloatingOptionList: 'popup', InlineMath: 'inline-math', Check: 'svg', Search: 'svg', ChevronDown: 'svg',
    defaultTransferInputLatex, resolveTransferInput, transferInputOptions,
    useRef: () => ({ current: null }), useEffect: () => {}, useId: () => 'id',
    useState: (initialValue: any) => {
      const index = slot++;
      if (index >= states.length) states.push(initialValue);
      return [states[index], (next: any) => { states[index] = next; }];
    }
  });
  const render = () => {
    slot = 0;
    const tree = component({ config, kpi, inputLatex: value, onChange: (latex?: string) => { value = latex; changes++; },
      renderInputLatex: (latex: string) => React.createElement('math-preview', { latex }) });
    const nodes: any[] = [];
    const visit = (node: any) => {
      if (!React.isValidElement(node)) return;
      nodes.push(node);
      React.Children.forEach((node.props as any).children, visit);
    };
    visit(tree);
    return {
      button: nodes.find(node => node.type === 'button'),
      search: nodes.find(node => node.props.role === 'combobox'),
      options: nodes.filter(node => node.props.role === 'option'),
      preview: nodes.find(node => node.type === 'math-preview')?.props.latex,
      empty: nodes.find(node => node.props.className === 'transfer-input-empty')?.props.children,
      details: nodes.filter(node => node.type === 'small').map(node => node.props.children)
    };
  };
  const key = (key: string) => render().search.props.onKeyDown({ key, nativeEvent: {}, preventDefault() {}, stopPropagation() {} });
  const query = (text: string) => render().search.props.onChange({ target: { value: text } });
  return { config, kpi, latex, render, key, query, selected: () => value, changes: () => changes };
}

test('preview follows the last output, accepts exact pasted LaTeX, and resets explicitly', () => {
  const { render, key, query, latex, selected, kpi } = fixture();
  assert.equal(render().preview, 'R');
  render().button.props.onClick();
  query(latex);
  key('Enter');
  assert.equal(render().preview, latex);
  assert.equal(selected(), latex);
  kpi.description.formulas[0].items[0].leftExpression = 'Y';
  assert.equal(render().preview, latex);
  render().button.props.onClick();
  render().options[0].props.onClick();
  assert.equal(selected(), undefined);
  assert.equal(render().preview, 'Y');
});

test('inspecting the current default is a no-op while explicitly pinning the same equation persists a choice', () => {
  const { render, key, query, selected, changes } = fixture();
  render().button.props.onClick();
  render().options[0].props.onClick();
  assert.equal(changes(), 0);
  render().button.props.onClick();
  query('R');
  key('Enter');
  assert.equal(selected(), 'R');
  assert.equal(changes(), 1);
  render().button.props.onClick();
  query('R');
  key('Enter');
  assert.equal(changes(), 1);
});

test('search supports keyboard selection and Escape preserves the selected input', () => {
  const { render, key, query, latex, selected } = fixture('R');
  render().button.props.onClick();
  query('speed');
  key('ArrowDown');
  key('Enter');
  assert.equal(selected(), latex);
  render().button.props.onClick();
  query('unresolved');
  key('Escape');
  assert.equal(selected(), latex);
  assert.equal(render().search, undefined);
});

test('unknown and duplicate names stay explicit, and missing defaults have distinct states', () => {
  const { render, key, query, selected, kpi } = fixture('previousName');
  assert.equal(render().preview, 'previousName');
  render().button.props.onClick();
  assert.ok(render().details.includes('Current input · No matching source or equation'));
  query('newUnknown');
  key('Enter');
  assert.equal(selected(), 'newUnknown');
  kpi.sources.push({ id: 'other', type: 'custom', name: 'Other source', latex: 'R' });
  render().button.props.onClick();
  assert.equal(render().details.filter((detail: string) => detail.includes('Duplicate LaTeX')).length, 2);
  render().options[0].props.onClick();
  kpi.description.formulas[0].items[0].leftExpression = '';
  assert.equal(render().empty, 'No equation output');
  kpi.description.formulas = [];
  assert.equal(render().empty, 'Calculated KPI');
});

test('the original and conflated networks are searchable and badged separately from the input notation', () => {
  const { config, kpi, render, query, selected } = fixture();
  config.dataSources = [{
    id: 'table', name: 'Flows', spatialUnit: 'Link', linkNetwork: 'Rhino', fieldGroups: [],
    fields: [{ id: 'flow', name: 'Flow', status: 'Ready', meaning: '', details: '', preprocessingNeeded: false,
      preferredLatex: 'q', dataType: 'number', valueUnit: '', options: [] }]
  }];
  kpi.sources = [{ type: 'dataField', dataSourceId: 'table', id: 'source', fieldId: 'flow', latex: 'q',
    transfer: { targetNetwork: 'TMC', operator: 'L2L_QUANTITY', resultLatex: 'v' } }];
  render().button.props.onClick();
  for (const [role, network] of [['Original', 'Rhino'], ['Conflated', 'TMC']]) {
    query(`${network} Link`);
    const { details } = render();
    assert.equal(details.length, 1);
    const markup = renderToStaticMarkup(details[0]);
    assert.ok(markup.includes(`${role} · <span class="network-badge" data-network="${network}">${network}</span> Link`));
  }
  render().options[0].props.onClick();
  assert.equal(selected(), 'v');
});
