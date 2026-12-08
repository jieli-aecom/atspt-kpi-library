import { sourceTransferGroup, sourceTransferIssue } from './sourceLinkTransfers.js';
import { latexReplacer } from './globalDefinitions.js';
import type { KpiDataFieldSource, KpiMetric, KpiPoolConfig, KpiSourceItem, LinkNetwork, LinkTransfer } from './types.js';

/** Put the network in the existing index, retaining dimension and scenario suffixes. */
export function networkQualifiedLatex(latex: string, network: LinkNetwork): string {
  const base = latex.trim() || 'V';
  const tag = `\\mathrm{${network}}`;
  const index = base.indexOf('_{');
  if (index < 0) return `{${base}}_{${tag}}`;
  const start = index + 2;
  return base.slice(0, start) + tag + (base[start] === '}' ? '' : ', ') + base.slice(start);
}

export function uniqueTransferLatex(candidate: string, reserved: ReadonlySet<string>): string {
  if (!reserved.has(candidate)) return candidate;
  let count = 2;
  while (reserved.has(`{${candidate}}^{(${count})}`)) count++;
  return `{${candidate}}^{(${count})}`;
}

export function sourceTransferSymbols(config: KpiPoolConfig, source: KpiDataFieldSource) {
  if (!source.transfer) return;
  const table = config.dataSources.find(entry => entry.id === source.dataSourceId);
  if (!table?.linkNetwork || !table.fields.some(field => field.id === source.fieldId)
    || sourceTransferGroup(config, table) !== 'L2L' || sourceTransferIssue(config, source)) return;
  return {
    original: { network: table.linkNetwork, latex: source.latex },
    conflated: { network: source.transfer.targetNetwork, latex: source.transfer.resultLatex ?? networkQualifiedLatex(source.latex, source.transfer.targetNetwork) }
  };
}

type CitationFormulaOption = { latex: string; role?: 'Original' | 'Conflated'; network?: LinkNetwork };

const kpiNotation = (kpi: KpiMetric) => [
  ...kpi.sources.flatMap(source => [source.latex, source.type === 'dataField' ? source.transfer?.resultLatex : undefined]),
  ...kpi.description.formulas.flatMap(group => group.items.map(item => item.leftExpression)),
  kpi.displayTransfer?.resultLatex,
  ...Object.values(kpi.spatialScales).map(scale => scale.areaTransfer?.resultLatex)
].filter((value): value is string => Boolean(value));

/** Match complete names first, protecting independently bound symbols such as x and x_{Link}. */
export function kpiSymbolReplacer(kpi: KpiMetric, previousToken: string, nextToken: string) {
  const replacements = new Map<string, string>();
  for (const symbol of kpiNotation(kpi)) {
    if (symbol.includes(previousToken)) replacements.set(symbol, symbol);
  }
  replacements.set(previousToken, nextToken);
  return latexReplacer(replacements);
}

export function citationFormulaOptions(config: KpiPoolConfig, source: KpiSourceItem): CitationFormulaOption[] {
  const symbols = source.type === 'dataField' && sourceTransferSymbols(config, source);
  return symbols ? [{ ...symbols.original, role: 'Original' }, { ...symbols.conflated, role: 'Conflated' }] : [{ latex: source.latex }];
}

/** Keep each scenario's result notation when editing the operation shared by a citation. */
export function updateSourceTransfer(config: KpiPoolConfig, kpi: KpiMetric, field: KpiDataFieldSource, transfer?: LinkTransfer): KpiSourceItem[] {
  const reserved = new Set(kpiNotation(kpi));
  return kpi.sources.map(source => {
    if (source.type !== 'dataField' || source.dataSourceId !== field.dataSourceId || source.fieldId !== field.fieldId) return source;
    if (!transfer) return { ...source, transfer: undefined };
    const { resultLatex: _sharedSymbol, ...operation } = transfer;
    const previous = source.transfer?.resultLatex;
    const next = { ...source, transfer: previous ? { ...operation, resultLatex: previous } : operation };
    const symbols = sourceTransferSymbols(config, next);
    if (!symbols || previous) return next;
    const resultLatex = uniqueTransferLatex(symbols.conflated.latex, reserved);
    reserved.add(resultLatex);
    return { ...next, transfer: { ...operation, resultLatex } };
  });
}
