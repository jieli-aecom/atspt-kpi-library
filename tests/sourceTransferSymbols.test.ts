import assert from 'node:assert/strict';
import test from 'node:test';
import katex from 'katex';
import { createBlankConfig, createBlankKpi } from '../src/configSchema.ts';
import { reconcileKpiScenarios, scenarioLatex } from '../src/scenarios.ts';
import { citationFormulaOptions, kpiSymbolReplacer, networkQualifiedLatex, sourceTransferSymbols, updateSourceTransfer } from '../src/sourceTransferSymbols.ts';
import type { KpiDataFieldSource } from '../src/types.ts';

function fixture() {
  const config = createBlankConfig();
  config.dataSources = [{ id: 'roads', name: 'Roads', category: 'Scenario Upstream', spatialUnit: 'Link', linkNetwork: 'TMC', fieldGroups: [],
    fields: [{ id: 'flow', name: 'Flow', preferredLatex: 'v', dataType: 'number', status: 'Ready', valueUnit: '', meaning: '', details: '', options: [], preprocessingNeeded: false }] }];
  const source: KpiDataFieldSource = { type: 'dataField', id: 's', dataSourceId: 'roads', fieldId: 'flow', latex: 'v' };
  const kpi = { ...createBlankKpi(), sources: [source] };
  return { config, kpi, source };
}

test('only a completed L2L citation has two formula inputs', () => {
  const { config, source } = fixture();
  const transfer = { targetNetwork: 'Rhino', operator: 'L2L_QUANTITY' } as const;
  assert.deepEqual(citationFormulaOptions(config, { ...source, transfer }), [
    { latex: 'v', role: 'Original', network: 'TMC' },
    { latex: String.raw`{v}_{\mathrm{Rhino}}`, role: 'Conflated', network: 'Rhino' }
  ]);
  assert.equal(sourceTransferSymbols(config, { ...source, fieldId: 'missing', transfer }), undefined);
  assert.equal(sourceTransferSymbols(config, { ...source, transfer: { ...transfer, operator: 'L2L_QUALITY', weight: null } }), undefined);
  config.dataSources[0].spatialUnit = 'Point';
  assert.deepEqual(citationFormulaOptions(config, { ...source, transfer: { ...transfer, operator: 'P2L_QUANTITY' } }), [{ latex: 'v' }]);
});

test('generated names preserve indices, avoid reserved names and keep authored scenario variants independent', () => {
  const { config, source, kpi } = fixture();
  for (const latex of ['x', 'v_i', String.raw`\{v\}_{Link,Year}`, 'v_{Link, Before}']) {
    assert.doesNotThrow(() => katex.renderToString(networkQualifiedLatex(latex, 'Rhino'), { throwOnError: true }));
  }
  const candidate = networkQualifiedLatex('v', 'Rhino');
  kpi.displayTransfer = { targetNetwork: 'OSM', resultLatex: candidate };
  const transfer = { targetNetwork: 'Rhino', operator: 'L2L_QUANTITY' } as const;
  const [value] = updateSourceTransfer(config, kpi, source, transfer) as KpiDataFieldSource[];
  assert.equal(value.latex, 'v');
  assert.equal(value.transfer?.resultLatex, `{${candidate}}^{(2)}`);
  const first = { ...source, scenarioSlot: 0 as const, transfer: { ...transfer, resultLatex: 'BeforeValue' } };
  const second = { ...first, id: 's2', scenarioSlot: 1 as const, transfer: { ...transfer, resultLatex: 'AfterValue' } };
  const variants = updateSourceTransfer(config, { ...kpi, sources: [first, second] }, first, { ...first.transfer, operator: 'L2L_MAXIMUM' }) as KpiDataFieldSource[];
  assert.deepEqual(variants.map(v => v.transfer?.resultLatex), ['BeforeValue', 'AfterValue']);
  assert.ok(variants.every(v => v.transfer?.operator === 'L2L_MAXIMUM'));
});

test('scenario changes update original and conflated references, including optional downstream equations', () => {
  const { config, kpi, source } = fixture();
  const transfer = { targetNetwork: 'Rhino', operator: 'L2L_QUANTITY', resultLatex: 'q_{Link}' } as const;
  const paired = reconcileKpiScenarios(config, { ...kpi, scenarioType: 'Inter-Scenario', scenarioNames: ['Before', 'After'], sources: [{ ...source, transfer }] });
  const fields = paired.sources as KpiDataFieldSource[];
  assert.deepEqual(fields.map(f => f.transfer?.resultLatex), ['q_{Link, Before}', 'q_{Link, After}']);
  const expression = fields[0].latex + '+' + fields[1].transfer!.resultLatex;
  paired.displayTransfer = { targetNetwork: 'OSM', inputLatex: fields[1].transfer!.resultLatex, postExpression: expression };
  paired.spatialScales.taz.areaTransfer = { inputLatex: fields[0].latex, postExpression: expression };
  paired.description.formulas = [{ name: '', items: [{ formula: 'R = ' + expression, tag: 'R', leftExpression: 'R', rightExpression: expression, generalExplanation: '', terms: [] }] }];
  const renamed = reconcileKpiScenarios(config, { ...paired, scenarioNames: ['Existing', 'Build'] });
  const expected = scenarioLatex('v', 'Existing') + '+q_{Link, Build}';
  assert.equal(renamed.displayTransfer?.inputLatex, 'q_{Link, Build}');
  assert.equal(renamed.spatialScales.taz.areaTransfer?.inputLatex, scenarioLatex('v', 'Existing'));
  assert.equal(renamed.displayTransfer?.postExpression, expected);
  assert.equal(renamed.spatialScales.taz.areaTransfer?.postExpression, expected);
  assert.equal(renamed.description.formulas[0].items[0].rightExpression, expected);
  assert.equal(reconcileKpiScenarios(config, renamed), renamed);
});

test('renaming an original symbol protects longer independently defined transfer and equation names', () => {
  const { kpi, source } = fixture();
  source.transfer = { targetNetwork: 'Rhino', operator: 'L2L_QUANTITY', resultLatex: '{v}_{T}' };
  kpi.displayTransfer = { targetNetwork: 'OSM', resultLatex: 'v_{OSM}' };
  kpi.spatialScales.taz.areaTransfer = { resultLatex: 'v_{A}' };
  kpi.description.formulas = [{ name: '', items: [{ formula: 'v_{D} = v', tag: 'D', leftExpression: 'v_{D}', rightExpression: 'v', generalExplanation: '', terms: [] }] }];
  const replace = kpiSymbolReplacer(kpi, 'v', 'q');
  assert.equal(replace('v+{v}_{T}+v_{OSM}+v_{A}+v_{D}+volume'), 'q+{v}_{T}+v_{OSM}+v_{A}+v_{D}+volume');
});
