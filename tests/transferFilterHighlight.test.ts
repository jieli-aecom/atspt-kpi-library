import assert from 'node:assert/strict';
import test from 'node:test';
import { createBlankKpi } from '../src/configSchema.ts';
import { renderFormulaMarkup } from '../src/formulaHtml.ts';
import { decorateFilterLatex, transferFilterParts } from '../src/transferFilterHighlight.ts';
import type { TransferFilter } from '../src/types.ts';

function fixture() {
  const kpi = createBlankKpi();
  kpi.sources = [
    { id: 'years', type: 'custom', latex: String.raw`\{WindowYears\}`, name: 'Window Years' },
    { id: 'limit', type: 'variable', latex: 'Limit', variableId: 'threshold' }
  ];
  const filter: TransferFilter = {
    fields: [{ alias: 'Year', field: { type: 'dataField', dataSourceId: 'table', fieldId: 'year' } }],
    syntax: 'latex', expression: String.raw`Year \in \{WindowYears\}`
  };
  return { kpi, filter };
}

test('filter code and rendered math distinguish local fields and custom variables without changing notation', () => {
  const { kpi, filter } = fixture();
  const parts = transferFilterParts(kpi, filter);
  assert.deepEqual(parts, [
    { text: 'Year', kind: 'source' },
    { text: ' \\in ' },
    { text: String.raw`\{WindowYears\}`, kind: 'variable', sourceId: 'years' }
  ]);
  assert.equal(parts.map(part => part.text).join(''), filter.expression);
  const html = renderFormulaMarkup(filter.expression, decorateFilterLatex(parts), true);
  assert.match(html, /formula-source-token/);
  assert.match(html, /formula-variable-token/);
  assert.match(html, /∈/);
});

test('LaTeX recognizes repeated aliases, avoids partial identifiers and commands, and tolerates incomplete expressions', () => {
  const { kpi, filter } = fixture();
  filter.expression = String.raw`Year + LastYear + Yearly + \Year + Year > Limit`;
  const references = transferFilterParts(kpi, filter).filter(part => part.kind);
  assert.deepEqual(references.map(part => part.text), ['Year', 'Year', 'Limit']);
  filter.expression += ' + {';
  assert.match(renderFormulaMarkup(filter.expression, decorateFilterLatex(transferFilterParts(kpi, filter)), true), /katex-error/);
});

test('SQL highlights only whole, unquoted identifiers and gives local aliases priority', () => {
  const { kpi, filter } = fixture();
  filter.syntax = 'sql';
  filter.fields.push({ alias: 'limit', field: { type: 'dataField', dataSourceId: 'table', fieldId: 'limit' } });
  filter.expression = `YEAR in WindowYears AND year_id != 'Year''s Limit' AND "YEAR" > Limit`;
  const parts = transferFilterParts(kpi, filter);
  assert.equal(parts.map(part => part.text).join(''), filter.expression);
  assert.deepEqual(parts.filter(part => part.kind).map(part => [part.text, part.kind]),
    [['YEAR', 'source'], ['WindowYears', 'variable'], ['Limit', 'source']]);
});
