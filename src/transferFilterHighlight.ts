import { latexMapper } from './globalDefinitions.js';
import { mapFilterIdentifiers } from './sourceLinkTransfers.js';
import type { KpiMetric, TransferFilter } from './types.js';

type Reference = { kind: 'variable'; sourceId: string } | { kind: 'source'; sourceId?: never };
export type FilterPart = { text: string } & (Reference | { kind?: never; sourceId?: never });

/** Local aliases shadow KPI symbols. Keep the original spelling, spacing and SQL literals intact. */
export function transferFilterParts(kpi: KpiMetric, filter: TransferFilter): FilterPart[] {
  const { expression, fields, syntax } = filter;
  const key = (name: string) => syntax === 'sql' ? name.toLowerCase() : name;
  const references = new Map<string, Reference>();
  for (const source of kpi.sources) {
    if (source.type !== 'custom' && source.type !== 'variable') continue;
    const latex = source.latex.trim();
    if (!latex) continue;
    const name = syntax === 'sql' ? latex.replace(/^\\\{(\w+)\\\}$/, '$1') : latex;
    references.set(key(name), { kind: 'variable', sourceId: source.id });
  }
  for (const { alias } of fields) {
    if (alias.trim()) references.set(key(alias.trim()), { kind: 'source' });
  }

  const parts: FilterPart[] = [];
  let cursor = 0;
  const collect = (text: string, index: number) => {
    const reference = references.get(key(text));
    if (reference) {
      if (cursor < index) parts.push({ text: expression.slice(cursor, index) });
      parts.push({ text, ...reference });
      cursor = index + text.length;
    }
    return text;
  };
  if (syntax === 'sql') mapFilterIdentifiers(expression, collect);
  else latexMapper(references.keys())(expression, collect);
  if (cursor < expression.length) parts.push({ text: expression.slice(cursor) });
  return parts;
}

export const decorateFilterLatex = (parts: FilterPart[]) => parts.map(({ text, kind }) =>
  kind ? `\\htmlClass{formula-semantic-token formula-${kind}-token}{${text}}` : text
).join('');
