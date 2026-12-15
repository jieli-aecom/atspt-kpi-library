import { citationFormulaOptions } from './sourceTransferSymbols.js';
import { groupedTransferNotation } from './transferGrouping.js';
import type { KpiFormulaItem, KpiMetric, KpiPoolConfig, KpiSourceItem, LinkNetwork } from './types.js';

type EquationInput = { type: 'equation'; kpiId: string; groupIndex: number; itemIndex: number; latex: string };
type SourceInput = { type: 'source'; kpiId: string; sourceId: string; latex: string; variant?: 'original' | 'conflated' };
export type ResolvedTransferInput = EquationInput | SourceInput | { type: 'kpiResult'; kpiId: string };
export type TransferInputOption = { latex: string; detail: string; network?: LinkNetwork; value: EquationInput | SourceInput };

function lastEquation(kpi: KpiMetric): { item: KpiFormulaItem; groupIndex: number; itemIndex: number } | undefined {
  const groups = kpi.description.formulas;
  for (let groupIndex = groups.length - 1; groupIndex >= 0; groupIndex--) {
    const items = groups[groupIndex].items;
    for (let itemIndex = items.length - 1; itemIndex >= 0; itemIndex--) {
      const item = items[itemIndex];
      if (item.leftExpression.trim() || item.rightExpression.trim() || item.formula.trim()) return { item, groupIndex, itemIndex };
    }
  }
}

export const defaultTransferInputLatex = (kpi: KpiMetric): string | undefined =>
  lastEquation(kpi)?.item.leftExpression.trim() || undefined;

export function transferInputSourceName(config: KpiPoolConfig, source: KpiSourceItem): string | undefined {
  switch (source.type) {
    case 'dataField': {
      const table = config.dataSources.find(entry => entry.id === source.dataSourceId);
      const field = table?.fields.find(entry => entry.id === source.fieldId);
      return table && field ? `${table.name} · ${field.name}` : undefined;
    }
    case 'kpi': return config.kpis.find(entry => entry.id === source.kpiId)?.name;
    case 'lookup': return config.lookups.find(entry => entry.id === source.lookupId)?.outputName;
    case 'variable': return config.variables.find(entry => entry.id === source.variableId)?.name;
    case 'custom': return source.name;
  }
}

/** Keep distinct citations/equations even when they use the same notation, so ambiguity is visible. */
export function transferInputOptions(config: KpiPoolConfig, kpi: KpiMetric): TransferInputOption[] {
  const options: TransferInputOption[] = [];
  for (const source of kpi.sources) {
    const name = transferInputSourceName(config, source);
    if (name === undefined) continue;
    const scenario = 'scenarioSlot' in source && source.scenarioSlot !== undefined ? kpi.scenarioNames[source.scenarioSlot] : undefined;
    const symbols = citationFormulaOptions(config, source);
    const indexed = groupedTransferNotation(config, source)?.latex;
    if (indexed && source.type === 'dataField' && !symbols.some(symbol => symbol.latex.trim() === indexed)) {
      symbols.push({ latex: indexed, role: 'Conflated', network: source.transfer?.targetNetwork });
    }
    for (const symbol of symbols) {
      const latex = symbol.latex.trim();
      if (!latex) continue;
      const detail = ['Source', name, scenario, symbol.role].filter(Boolean).join(' · ');
      const value: SourceInput = { type: 'source', kpiId: kpi.id, sourceId: source.id, latex };
      if (symbol.role) value.variant = symbol.role === 'Original' ? 'original' : 'conflated';
      options.push({ latex, detail, network: symbol.network, value });
    }
  }
  kpi.description.formulas.forEach((group, groupIndex) => group.items.forEach((item, itemIndex) => {
    const latex = item.leftExpression.trim();
    if (latex) options.push({
      latex, detail: [`Equation ${groupIndex + 1}.${itemIndex + 1}`, group.name, item.tag].filter(Boolean).join(' · '),
      value: { type: 'equation', kpiId: kpi.id, groupIndex, itemIndex, latex }
    });
  }));
  return options;
}

type InputResolution = { value: ResolvedTransferInput; issue?: undefined } | { value?: undefined; issue: string };
function resolveInput(config: KpiPoolConfig, kpi: KpiMetric, inputLatex?: string): InputResolution {
  if (inputLatex === undefined) {
    const last = lastEquation(kpi);
    if (!last) return { value: { type: 'kpiResult', kpiId: kpi.id } };
    const latex = last.item.leftExpression.trim();
    if (!latex) return { issue: 'Name the last equation’s left side or choose a different transfer input.' };
    return { value: { type: 'equation', kpiId: kpi.id, groupIndex: last.groupIndex, itemIndex: last.itemIndex, latex } };
  }
  const matches = transferInputOptions(config, kpi).filter(option => option.latex === inputLatex.trim());
  if (matches.length === 1) return { value: matches[0].value };
  if (matches.length > 1) return { issue: 'Several sources or equations use this input symbol. Rename one or choose a unique transfer input.' };
  return { issue: 'Choose an existing source symbol or equation left side for the transfer input.' };
}

export const resolveTransferInput = (config: KpiPoolConfig, kpi: KpiMetric, inputLatex?: string): ResolvedTransferInput | undefined =>
  resolveInput(config, kpi, inputLatex).value;
export const transferInputIssue = (config: KpiPoolConfig, kpi: KpiMetric, inputLatex?: string): string | undefined =>
  resolveInput(config, kpi, inputLatex).issue;
