import { sourceTransferSymbols } from './sourceTransferSymbols.js';
import type { DataSourceFieldDimension, KpiPoolConfig, KpiSourceItem, TransferSelection } from './types.js';

export function sourceTransferDimensions(config: KpiPoolConfig, source: KpiSourceItem): DataSourceFieldDimension[] | undefined {
  if (source.type !== 'dataField' || !source.transfer?.by?.length) return;
  const table = config.dataSources.find(entry => entry.id === source.dataSourceId);
  if (!table?.fields.some(field => field.id === source.fieldId) || source.transfer.by.some(ref => ref.dataSourceId !== table.id)) return;
  return transferResultDimensions(config, source.transfer);
}

/** Keep legacy axes available to authored formulae while the grouping is being reviewed. */
export function transferResultDimensions(config: KpiPoolConfig, transfer: TransferSelection): DataSourceFieldDimension[] | undefined {
  if (!transfer.by?.length) return;
  const groups = transfer.by.flatMap(ref => config.dataSources.find(table => table.id === ref.dataSourceId)?.fields
    .filter(field => field.id === ref.fieldId && (field.dataType === 'enum' || field.collectionItemType === 'enum')) ?? []);
  if (groups.length !== transfer.by.length) return;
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
export const groupLabelLatex = (label: string) => /[\\{}_$%&#^~,|]/.test(label)
  ? '\\text{' + label.trim().replace(/[\\{}_$%&#^~]/g, char => textEscapes[char] ?? '\\' + char) + '}'
  : compact(label);

/** Keep the authored citation and offer an indexed form without changing any existing references. */
export function groupedTransferNotation(config: KpiPoolConfig, source: KpiSourceItem, dimensions = sourceTransferDimensions(config, source)) {
  if (!dimensions?.length || !source.latex.trim()) return;
  const indices = dimensions.map(dimension => groupLabelLatex(dimension.name));
  const axes = dimensions.map(dimension => {
    const globalName = config.valueEnums.find(domain => domain.id === dimension.enumId)?.name;
    const names = [dimension.name, ...(globalName ? [globalName] : [])];
    const values = [...names, ...dimension.options].flatMap(value => [groupLabelLatex(value), compact(value), value.trim()]).filter(Boolean);
    return { names: names.flatMap(name => [compact(name), compact(groupLabelLatex(name))]), values: [...new Set(values)].sort((a, b) => b.length - a.length) };
  });
  const symbols = source.type === 'dataField' ? sourceTransferSymbols(config, source) : undefined;
  const base = (symbols?.conflated.latex ?? source.latex).trim();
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
