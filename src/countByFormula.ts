import { countByDomainFields } from './sourceLinkTransfers.js';
import type { DataSourceFieldDimension, KpiPoolConfig, KpiSourceItem } from './types.js';

/** The transfer groups records by these fields, independently of the counted field's own type. */
export function countByResultDimensions(config: KpiPoolConfig, source: KpiSourceItem): DataSourceFieldDimension[] | undefined {
  if (source.type !== 'dataField' || source.transfer?.operator !== 'P2L_COUNTBY') return;
  const table = config.dataSources.find(entry => entry.id === source.dataSourceId);
  if (!table?.fields.some(field => field.id === source.fieldId)) return;
  // The IF predicate filters rows. Even a draft predicate leaves the grouping axes intact.
  const groups = countByDomainFields(table, source.transfer);
  if (!groups.length || groups.length !== source.transfer.groupByFieldIds?.length) return;
  return groups.map(field => {
    const domain = field.enumId ? config.valueEnums.find(entry => entry.id === field.enumId) : undefined;
    return { id: field.id, name: field.name.trim() || domain?.name || field.id, options: [...(domain?.options ?? field.options)],
      ...(domain ? { enumId: domain.id } : {}) };
  });
}

const compact = (label: string) => label.replace(/\s+/g, '');
const escapePattern = (label: string) => label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const textEscapes: Record<string, string> = { '\\': '\\textbackslash{}', '^': '\\textasciicircum{}', '~': '\\textasciitilde{}' };

/** Table column names and domain values are plain text, including underscores and punctuation. */
export const countByLabelLatex = (label: string) => /[\\{}_$%&#^~,|]/.test(label)
  ? '\\text{' + label.trim().replace(/[\\{}_$%&#^~]/g, char => textEscapes[char] ?? '\\' + char) + '}'
  : compact(label);

/** Keep the authored citation and offer an indexed form without changing any existing references. */
export function countByFormulaNotation(config: KpiPoolConfig, source: KpiSourceItem, dimensions = countByResultDimensions(config, source)) {
  if (!dimensions?.length || !source.latex.trim()) return;
  const indices = dimensions.map(dimension => countByLabelLatex(dimension.name));
  const axes = dimensions.map(dimension => {
    const globalName = config.valueEnums.find(domain => domain.id === dimension.enumId)?.name;
    const names = [dimension.name, ...(globalName ? [globalName] : [])];
    const values = [...names, ...dimension.options].flatMap(value => [countByLabelLatex(value), compact(value), value.trim()]).filter(Boolean);
    return { names: names.flatMap(name => [compact(name), compact(countByLabelLatex(name))]), values: [...new Set(values)].sort((a, b) => b.length - a.length) };
  });
  const base = source.latex.trim();
  let prefix = (base.includes('_') ? `{${base}}` : base) + '_{';
  let suffix = '}';
  let separator = '';
  let originalPrefix: string | undefined;
  const start = base.indexOf('_{');
  if (start >= 0) {
    let depth = 1;
    for (let end = start + 2; end < base.length; end++) {
      if (base[end] === '\\') { end++; continue; }
      if (base[end] === '{') depth++;
      if (base[end] !== '}' || --depth !== 0) continue;
      const content = base.slice(start + 2, end);
      const segments = content.split(',');
      const tail = segments.slice(-axes.length);
      const alreadyIndexed = tail.length === axes.length && tail.every((part, i) => axes[i].names.includes(compact(part)));
      const fixed = alreadyIndexed ? segments.slice(0, -axes.length).join(',').trimEnd() : content;
      originalPrefix = base.slice(0, start + 2) + fixed;
      const targetIndices = fixed.replace(/(^|,)(\s*)Point(?=\s*(,|$))/g, (_, leading, space) =>
        leading + space + (config.spatialScaleDefinitions.link.latex.trim() || 'Link'));
      prefix = base.slice(0, start + 2) + targetIndices;
      suffix = base.slice(end);
      if (fixed.trim()) separator = ', ';
      break;
    }
  }
  const axisPatterns = axes.map(axis => {
    const values = axis.values.map(escapePattern).join('|');
    return `(?:${values}|\\\\(?:text|mathrm)\\{(?:${values})\\})`;
  });
  const prefixPattern = originalPrefix && originalPrefix !== prefix ? `(?:${escapePattern(prefix)}|${escapePattern(originalPrefix)})` : escapePattern(prefix);
  return { latex: prefix + separator + indices.join(', ') + suffix,
    pattern: prefixPattern + (separator ? '\\s*[,|]\\s*' : '\\s*') + axisPatterns.join('\\s*,\\s*') + '\\s*' + escapePattern(suffix) };
}
