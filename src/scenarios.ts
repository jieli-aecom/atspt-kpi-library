import type { DataSource, KpiMetric, KpiPoolConfig, KpiSourceItem } from './types.js';
import { mapTransferExpressions } from './linkTransfers.js';
import { latexReplacer } from './globalDefinitions.js';

/** Remove only the generated v42/v43 wrapper, preserving the mathematical content. */
export const stripLegacyScenarioColor = (latex: string): string => {
  const prefix = '\\textcolor{#67b7e1}{';
  let result = '';
  let cursor = 0;
  while (cursor < latex.length) {
    const start = latex.indexOf(prefix, cursor);
    if (start < 0) return result + latex.slice(cursor);
    const contentStart = start + prefix.length;
    let depth = 1;
    let end = contentStart;
    for (; end < latex.length; end++) {
      if (latex[end] === '\\') { end++; continue; }
      if (latex[end] === '{') depth++;
      if (latex[end] === '}' && --depth === 0) break;
    }
    if (depth !== 0) return result + latex.slice(cursor);
    const content = latex.slice(contentStart, end);
    result += latex.slice(cursor, start) + (content.startsWith('\\mathrm{')
      ? stripLegacyScenarioColor(content) : latex.slice(start, end + 1));
    cursor = end + 1;
  }
  return result;
};

export const migrateScenarioDecoration = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(migrateScenarioDecoration);
  if (!value || typeof value !== 'object') return value;
  const latexKeys = new Set(['latex', 'scenarioBaseLatex', 'preferredLatex', 'formula', 'leftExpression', 'rightExpression', 'inputLatex', 'resultLatex', 'postExpression', 'term']);
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key,
    typeof entry === 'string' && latexKeys.has(key) ? stripLegacyScenarioColor(entry) : migrateScenarioDecoration(entry)
  ]));
};

export const isScenarioTable = (config: Pick<KpiPoolConfig, 'dataSourceGroups'>, table: DataSource) =>
  ['Scenario Upstream', 'KPI Preparation'].includes(config.dataSourceGroups.find((group) => group.itemIds.includes(table.id))?.category ?? table.category ?? 'Preprocessed Constants');

export const normalizeScenarioNames = (value: unknown): [string, string] => {
  const names = Array.isArray(value) ? value : [];
  const first = typeof names[0] === 'string' && names[0].trim() ? names[0].trim() : 'Scenario';
  let second = typeof names[1] === 'string' && names[1].trim() ? names[1].trim() : 'Scenario 2';
  if (first.replace(/\s/g, '').toLowerCase() === second.replace(/\s/g, '').toLowerCase()) second = `${first} 2`;
  return [first, second];
};

export const scenarioNameLatex = (name: string) => {
  const escapes: Record<string, string> = { '\\': '\\backslash{}', '^': '\\text{\\^{}}', '~': '\\text{\\~{}}' };
  const token = name.replace(/\s/g, '').replace(/[\\{}_$%&#^~]/g, (char) => escapes[char] ?? `\\${char}`);
  return token;
};

export const scenarioFormulaTokens = (kpi: Pick<KpiMetric, 'scenarioNames'>) => kpi.scenarioNames.map((name) => ({
  latex: scenarioNameLatex(name),
  kind: 'scenario' as const,
  label: `Scenario: ${name}`
}));

// Add to the first subscript, respecting nested braces and collection expressions.
export const scenarioLatex = (base: string, name: string) => {
  const suffix = scenarioNameLatex(name);
  const start = base.indexOf('_{');
  if (start >= 0) {
    let depth = 1;
    for (let i = start + 2; i < base.length; i++) {
      if (base[i - 1] === '\\') continue;
      if (base[i] === '{') depth++;
      if (base[i] === '}' && --depth === 0) return `${base.slice(0, i)}, ${suffix}${base.slice(i)}`;
    }
  }
  return `{${base}}_{${suffix}}`;
};

/** Accept the full visible expression without appending the same scenario twice. */
export const scenarioBaseFromLatex = (expression: string, name: string) => {
  return removeScenarioSuffix(expression, scenarioNameLatex(name));
};

const removeScenarioSuffix = (expression: string, suffix: string) => {
  const start = expression.indexOf('_{');
  if (start < 0) return expression;
  let depth = 1;
  for (let end = start + 2; end < expression.length; end++) {
    if (expression[end] === '\\') { end++; continue; }
    if (expression[end] === '{') depth++;
    if (expression[end] !== '}' || --depth !== 0) continue;
    const subscript = expression.slice(start + 2, end);
    const tail = new RegExp(`,\\s*${suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
    if (tail.test(subscript)) return expression.slice(0, start + 2) + subscript.replace(tail, '') + expression.slice(end);
    if (subscript.trim() === suffix) {
      const head = expression.slice(0, start);
      return (head.startsWith('{') && head.endsWith('}') ? head.slice(1, -1) : head) + expression.slice(end + 1);
    }
    return expression;
  }
  return expression;
};

/** Retrieve the previously generated suffix even when the scenario has just been renamed. */
const previousScenarioSuffix = (base: string | undefined, decorated: string) => {
  if (!base) return;
  let marker = 'ScenarioSuffixMarker';
  while (base.includes(marker)) marker += 'X';
  const [start, end] = scenarioLatex(base, marker).split(marker);
  if (decorated.startsWith(start) && decorated.endsWith(end)) return decorated.slice(start.length, decorated.length - end.length);
};

export const sourceSelectionKey = (source: KpiSourceItem): string => source.type === 'dataField'
  ? JSON.stringify(['dataField', source.dataSourceId, source.fieldId])
  : source.type === 'kpi' ? JSON.stringify(['kpi', source.kpiId]) : JSON.stringify([source.type, source.id]);

export const groupSourceSelections = (sources: KpiSourceItem[]): KpiSourceItem[][] => {
  const groups = new Map<string, KpiSourceItem[]>();
  for (const source of sources) {
    const key = sourceSelectionKey(source);
    const group = groups.get(key) ?? [];
    group.push(source);
    groups.set(key, group);
  }
  return [...groups.values()];
};

const completeScenarioPairs = (sources: KpiSourceItem[], names: [string, string]): KpiSourceItem[] => {
  const usedIds = new Set(sources.map((source) => source.id));
  return groupSourceSelections(sources).flatMap((group) => {
    const first = group[0];
    if ((first.type !== 'dataField' && first.type !== 'kpi') || first.scenarioSlot === undefined) return group;
    return ([0, 1] as const).map((slot) => {
      const existing = group.find((source) => (source.type === 'dataField' || source.type === 'kpi') && source.scenarioSlot === slot);
      if (existing) return existing;
      let id = `${first.id}-scenario-${slot}`;
      while (usedIds.has(id)) id += '-copy';
      usedIds.add(id);
      const base = first.scenarioBaseLatex ?? scenarioBaseFromLatex(first.latex, names[first.scenarioSlot!]);
      const next = { ...first, id, scenarioSlot: slot, scenarioBaseLatex: base, latex: scenarioLatex(base, names[slot]) };
      if (first.type === 'dataField' && first.transfer?.resultLatex) {
        const resultBase = scenarioBaseFromLatex(first.transfer.resultLatex, names[first.scenarioSlot!]);
        return { ...next, transfer: { ...first.transfer, resultLatex: scenarioLatex(resultBase, names[slot]) } };
      }
      return next;
    });
  });
};

export const reconcileKpiScenarios = (config: Pick<KpiPoolConfig, 'dataSourceGroups' | 'dataSources' | 'kpis'>, kpi: KpiMetric): KpiMetric => {
  const scenarioNames = normalizeScenarioNames(kpi.scenarioNames);
  const seen = new Set<string>();
  const normalizedSources = kpi.sources.flatMap((source): KpiSourceItem[] => {
    if (source.type !== 'dataField' && source.type !== 'kpi') return [source];
    const table = source.type === 'dataField' ? config.dataSources.find((table) => table.id === source.dataSourceId) : undefined;
    const referencedKpi = source.type === 'kpi' ? config.kpis.find((entry) => entry.id === source.kpiId) : undefined;
    const dependent = kpi.scenarioType === 'Inter-Scenario' && (source.type === 'kpi'
      ? referencedKpi?.scenarioType === 'Scenario'
      : table && isScenarioTable(config, table));
    const slot = dependent ? source.scenarioSlot ?? 0 : undefined;
    const key = JSON.stringify(source.type === 'kpi' ? ['kpi', source.kpiId, slot] : ['dataField', source.dataSourceId, source.fieldId, slot]);
    if (seen.has(key)) return [];
    seen.add(key);
    if (!dependent) {
      const { scenarioSlot, ...retained } = source;
      return [retained];
    }
    const base = source.scenarioBaseLatex ?? (source.latex || (referencedKpi?.name.replace(/\s/g, '') ?? ''));
    const latex = scenarioLatex(base, scenarioNames[slot!]);
    if (source.type === 'dataField' && source.transfer?.resultLatex) {
      const suffix = previousScenarioSuffix(source.scenarioBaseLatex, source.latex) ?? scenarioNameLatex(scenarioNames[slot!]);
      const resultBase = removeScenarioSuffix(source.transfer.resultLatex, suffix);
      return [{ ...source, scenarioSlot: slot, scenarioBaseLatex: base, latex,
        transfer: { ...source.transfer, resultLatex: scenarioLatex(resultBase, scenarioNames[slot!]) } }];
    }
    return [{ ...source, scenarioSlot: slot, scenarioBaseLatex: base, latex }];
  });
  const sources = completeScenarioPairs(normalizedSources, scenarioNames);
  if (JSON.stringify(sources) === JSON.stringify(kpi.sources) && JSON.stringify(scenarioNames) === JSON.stringify(kpi.scenarioNames)) return kpi;
  const replacements = new Map<string, string>();
  for (const source of kpi.sources) {
    const next = sources.find((entry) => entry.id === source.id);
    if (next && source.latex) replacements.set(source.latex, next.latex);
    if (source.type === 'dataField' && source.transfer?.resultLatex && next?.type === 'dataField' && next.transfer?.resultLatex)
      replacements.set(source.transfer.resultLatex, next.transfer.resultLatex);
  }
  // Replace simultaneously, so one scenario's new expression cannot be replaced again.
  const replace = latexReplacer(replacements);
  return { ...kpi, scenarioNames, sources,
    ...(kpi.displayTransfer ? { displayTransfer: mapTransferExpressions(kpi.displayTransfer, replace) } : {}),
    description: { ...kpi.description, formulas: kpi.description.formulas.map((group) => ({ ...group, items: group.items.map((item) => ({ ...item, formula: replace(item.formula), leftExpression: replace(item.leftExpression), rightExpression: replace(item.rightExpression), terms: item.terms.map((term) => ({ ...term, term: replace(term.term) })) })) })) },
    spatialScales: Object.fromEntries(Object.entries(kpi.spatialScales).map(([key, scale]) => [key, {
      ...scale, formula: replace(scale.formula), leftExpression: replace(scale.leftExpression), rightExpression: replace(scale.rightExpression),
      ...(scale.areaTransfer ? { areaTransfer: mapTransferExpressions(scale.areaTransfer, replace) } : {})
    }])) as KpiMetric['spatialScales']
  };
};
