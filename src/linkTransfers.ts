import {
  linkNetworks, spatialScaleKeys, type AreaTransfer, type SpatialScaleKey, type KpiDataFieldSource, type KpiMetric,
  type CountConditionArgument, type CountConditionArgumentField, type KpiPoolConfig, type LinkNetwork, type TransferOperatorId, type TransferWeight
} from './types.js';
import { citationTransferIssue, countByDomainFields, countConditionIssue, fieldExists, isPointCountOperator, operatorById, sourceTransferGroup, type TransferGroup } from './sourceLinkTransfers.js';
import { resolveTransferInput, transferInputIssue, type ResolvedTransferInput } from './transferInput.js';
export {
  countByDomainFields, isCountByDomainField, isLinkNetwork, isPointCountOperator, isTransferOperatorId, sourceSpatialLabel, sourceTransferGroup, sourceTransferIssue, transferGroups, transferOperators,
  type TransferGroup, type TransferOperator
} from './sourceLinkTransfers.js';
export { defaultTransferInputLatex, resolveTransferInput, transferInputOptions, type TransferInputOption } from './transferInput.js';
export type { CountCondition, CountConditionField, CountConditionArgument, CountConditionArgumentField } from './types.js';

export const countConditionArgumentFields = (condition: CountConditionArgument): CountConditionArgumentField[] =>
  'fields' in condition ? condition.fields : [{ field: condition.field, latex: condition.latex }];

/** Keep transfer weights attached to named equation outputs when the author renames them. */
export function mapEquationWeight<T extends { weight?: TransferWeight } | undefined>(
  transfer: T, replace: (expression: string) => string
): T {
  if (transfer?.weight?.type !== 'equation') return transfer;
  const leftExpression = replace(transfer.weight.leftExpression);
  return leftExpression === transfer.weight.leftExpression ? transfer : {
    ...transfer, weight: { type: 'equation', leftExpression }
  };
}

/** Use a token-aware replacer for notation embedded in a transfer or in its post-processing equation. */
export function mapTransferExpressions<T extends { weight?: TransferWeight; resultLatex?: string; inputLatex?: string; postExpression?: string } | undefined>(
  transfer: T, replace: (expression: string) => string
): T {
  const mapped = mapEquationWeight(transfer, replace);
  if (!mapped) return mapped;
  const resultLatex = mapped.resultLatex === undefined ? undefined : replace(mapped.resultLatex);
  const inputLatex = mapped.inputLatex === undefined ? undefined : replace(mapped.inputLatex);
  const postExpression = mapped.postExpression === undefined ? undefined : replace(mapped.postExpression);
  if (resultLatex === mapped.resultLatex && inputLatex === mapped.inputLatex && postExpression === mapped.postExpression) return mapped;
  return { ...mapped, ...(resultLatex !== undefined ? { resultLatex } : {}), ...(inputLatex !== undefined ? { inputLatex } : {}),
    ...(postExpression !== undefined ? { postExpression } : {}) };
}

type BasicNetworkSelection = Pick<KpiMetric, 'linkNetwork'>;
export const resultTransferNetwork = (kpi: BasicNetworkSelection, transfer?: AreaTransfer): LinkNetwork | undefined => {
  return !transfer?.sourceNetwork || transfer.sourceNetwork === kpi.linkNetwork ? kpi.linkNetwork : undefined;
};

/** A binding to a previous network cannot be reused. Keep authored equation text for reconfiguration. */
function clearResultBinding<T extends AreaTransfer>(transfer: T): T {
  const next = { ...transfer };
  delete next.sourceNetwork;
  delete next.operator;
  delete next.weight;
  return next;
}

export function withBasicLinkNetwork(kpi: KpiMetric, network?: LinkNetwork): KpiMetric {
  if (kpi.linkNetwork === network) return kpi;
  const display = kpi.displayTransfer;
  const displayTransfer = display && network && network !== 'OSM' ? clearResultBinding(display) : undefined;
  let spatialScales = kpi.spatialScales;
  for (const scale of spatialScaleKeys) {
    const settings = spatialScales[scale];
    if (!settings.areaTransfer) continue;
    const updated = network ? clearResultBinding(settings.areaTransfer) : undefined;
    spatialScales = { ...spatialScales, [scale]: { ...settings, areaTransfer: updated } };
  }
  return { ...kpi, spatialScales, displayTransfer, legacyOsmTransferPending: undefined, linkNetwork: network };
}

const resultWeightExists = (config: KpiPoolConfig, kpi: KpiMetric, network: LinkNetwork | undefined, weight?: TransferWeight): boolean => {
  if (!network) return false;
  if (weight?.type === 'equation') return !!weight.leftExpression.trim() &&
    kpi.description.formulas.some(group => group.items.some(item => item.leftExpression.trim() === weight.leftExpression.trim()));
  if (weight?.type !== 'dataField') return false;
  const table = config.dataSources.find(table => table.id === weight.dataSourceId);
  return sourceTransferGroup(config, table) === 'L2L' && table?.linkNetwork === network && fieldExists(table, weight);
};

export const displayTransferIssue = (config: KpiPoolConfig, kpi: KpiMetric): string | undefined => {
  if (!kpi.spatialScales.link.applicable || !kpi.spatialScales.link.isBasicUnit || kpi.linkNetwork === 'OSM') return;
  if (!kpi.linkNetwork) return 'Choose the basic link network.';
  const transfer = kpi.displayTransfer;
  const network = resultTransferNetwork(kpi, transfer);
  if (!network) return `Choose a new OSM display transfer for ${kpi.linkNetwork} Link.`;
  const operator = transfer?.operator && operatorById.get(transfer.operator);
  if (transfer?.targetNetwork !== 'OSM' || !operator || operator.group !== 'L2L') return 'Choose a link-to-link operator for OSM display.';
  if (operator.requiresWeight && !resultWeightExists(config, kpi, network, transfer.weight)) return `Choose a weight from a ${network} link table or a KPI equation.`;
  return transferInputIssue(config, kpi, transfer.inputLatex);
};

export const supportsAreaTransfer = (kpi: BasicNetworkSelection & Pick<KpiMetric, 'spatialScales'>, scale: SpatialScaleKey): boolean => {
  const target = kpi.spatialScales[scale];
  const link = kpi.spatialScales.link;
  return scale !== 'link' && target.applicable && !target.isBasicUnit && link.applicable && link.isBasicUnit && !!kpi.linkNetwork;
};

export const areaTransferIssue = (config: KpiPoolConfig, kpi: KpiMetric, scale: SpatialScaleKey): string | undefined => {
  const transfer = kpi.spatialScales[scale].areaTransfer;
  if (!transfer) return;
  if (!supportsAreaTransfer(kpi, scale)) return 'Choose an applicable area scale and a basic link network.';
  const network = resultTransferNetwork(kpi, transfer);
  if (!network) return `Choose a new area transfer for ${kpi.linkNetwork} Link.`;
  const operator = transfer.operator && operatorById.get(transfer.operator);
  if (!operator || operator.group !== 'L2A') return 'Choose a link-to-area operator.';
  if (operator.requiresWeight && !resultWeightExists(config, kpi, network, transfer.weight)) return `Choose a weight from a ${network} link table or a KPI equation.`;
  return transferInputIssue(config, kpi, transfer.inputLatex);
};

type FieldArgument = Extract<TransferWeight, { type: 'dataField' }>;
type TransferValue = FieldArgument | ResolvedTransferInput;
type FourthArgument = TransferWeight | FieldArgument[] | CountConditionArgument;
export type TransferCall = {
  operator: TransferOperatorId;
  arguments: [targetLayerId: string, sourceLayerId: string, value: TransferValue, weightGroupsOrCondition?: FourthArgument, groupCondition?: CountConditionArgument];
};

/** Bind a catalog endpoint, including L2A endpoints whose target is an area layer. */
export const createTransferCall = (
  operatorId: TransferOperatorId,
  targetLayerId: string,
  sourceLayerId: string,
  value: TransferValue,
  extra?: FourthArgument,
  groupCondition?: CountConditionArgument
): TransferCall | undefined => {
  const operator = operatorById.get(operatorId);
  if (!operator || !targetLayerId.trim() || !sourceLayerId.trim()) return;
  if (groupCondition && (operatorId !== 'P2L_COUNTBY' || !Array.isArray(extra))) return;
  const condition = extra && !Array.isArray(extra) && extra.type === 'if' ? extra : groupCondition;
  if (condition) {
    const bindings = countConditionArgumentFields(condition);
    if (!isPointCountOperator(operatorId) || bindings.some(binding => binding.field.dataSourceId !== sourceLayerId) ||
      countConditionIssue({ fields: bindings.map(({ field, latex }) => ({ fieldId: field.fieldId, latex })), expression: condition.expression })) return;
  }
  const args: TransferCall['arguments'] = [targetLayerId, sourceLayerId, value];
  if (operator.requiresWeight) {
    if (!extra || Array.isArray(extra) || extra.type === 'if') return;
    args.push(extra);
  } else if (operator.id === 'P2L_COUNTBY') {
    if (!Array.isArray(extra) || !extra.length ||
      extra.some(field => field.dataSourceId !== sourceLayerId || !field.fieldId.trim()) ||
      new Set(extra.map(field => field.fieldId)).size !== extra.length) return;
    args.push(extra);
  }
  if (condition) {
    // Keep the original singleton IF signature for consumers of the transfer API.
    args.push('fields' in condition && condition.fields.length === 1
      ? { type: 'if', ...condition.fields[0], expression: condition.expression } : condition);
  }
  return { operator: operator.id, arguments: args };
};

export const sourceTransferCall = (config: KpiPoolConfig, source: KpiDataFieldSource): TransferCall | undefined => {
  const table = config.dataSources.find(table => table.id === source.dataSourceId);
  if (!source.transfer?.operator || !table || !table.fields.some(field => field.id === source.fieldId) ||
    citationTransferIssue(config, table, source.transfer)) return;
  const sourceLayerId = sourceTransferGroup(config, table) === 'P2L' ? table.id : table.linkNetwork;
  if (!sourceLayerId) return;
  const fieldArgument = (fieldId: string): FieldArgument => ({ type: 'dataField', dataSourceId: table.id, fieldId });
  const { operator, targetNetwork, condition } = source.transfer;
  const filter: CountConditionArgument | undefined = isPointCountOperator(operator) && condition
    ? { type: 'if', fields: condition.fields.map(({ fieldId, latex }) => ({ field: fieldArgument(fieldId), latex })), expression: condition.expression }
    : undefined;
  const value = fieldArgument(source.fieldId);
  if (operator === 'P2L_COUNTBY') {
    const groups = countByDomainFields(table, source.transfer).map(field => fieldArgument(field.id));
    return createTransferCall(operator, targetNetwork, sourceLayerId, value, groups, filter);
  }
  return createTransferCall(operator, targetNetwork, sourceLayerId, value, filter ?? source.transfer.weight);
};

export const displayTransferCall = (config: KpiPoolConfig, kpi: KpiMetric): TransferCall | undefined => {
  const network = resultTransferNetwork(kpi, kpi.displayTransfer);
  if (!kpi.displayTransfer?.operator || !kpi.spatialScales.link.applicable || !kpi.spatialScales.link.isBasicUnit ||
    !network || network === 'OSM' || displayTransferIssue(config, kpi)) return;
  const value = resolveTransferInput(config, kpi, kpi.displayTransfer.inputLatex);
  if (value) return createTransferCall(kpi.displayTransfer.operator, 'OSM', network, value, kpi.displayTransfer.weight);
};

export const areaTransferCall = (config: KpiPoolConfig, kpi: KpiMetric, scale: SpatialScaleKey): TransferCall | undefined => {
  const transfer = kpi.spatialScales[scale].areaTransfer;
  const network = resultTransferNetwork(kpi, transfer);
  if (!network || !transfer?.operator || areaTransferIssue(config, kpi, scale)) return;
  const value = resolveTransferInput(config, kpi, transfer.inputLatex);
  if (value) return createTransferCall(transfer.operator, scale, network, value, transfer.weight);
};

/** Keep a selected target or operator when a weight is removed, so the author can replace it. */
const reconcileTransfer = <T extends AreaTransfer>(transfer: T, group: TransferGroup, validWeight: boolean): T => {
  const operator = transfer.operator && operatorById.get(transfer.operator);
  if (operator?.group !== group) {
    if (!transfer.operator && !transfer.weight) return transfer;
    const next = { ...transfer };
    delete next.operator;
    delete next.weight;
    return next;
  }
  if (transfer.weight && (!operator.requiresWeight || !validWeight)) {
    const next = { ...transfer };
    delete next.weight;
    return next;
  }
  return transfer;
};

function reconcileResultTransfer<T extends AreaTransfer>(config: KpiPoolConfig, kpi: KpiMetric, transfer: T, group: 'L2L' | 'L2A'): T {
  if ('condition' in transfer) {
    const clean = { ...transfer };
    delete clean.condition;
    transfer = clean;
  }
  const selection = transfer.sourceNetwork && transfer.sourceNetwork !== kpi.linkNetwork ? clearResultBinding(transfer) : transfer;
  const network = resultTransferNetwork(kpi, selection);
  return reconcileTransfer(selection, group, resultWeightExists(config, kpi, network, selection.weight));
}

/** Schema 61 allowed several basic networks. Prefer the one backing the author's existing results. */
function migrateBasicLinkSelection(config: KpiPoolConfig, kpi: KpiMetric, warnings?: string[]): KpiMetric {
  const legacy = kpi as KpiMetric & { linkNetworks?: unknown };
  if (!('linkNetworks' in legacy)) return kpi;
  const { linkNetworks: raw, ...next } = legacy;
  if (!Array.isArray(raw)) return next;
  const networks = linkNetworks.filter(network => raw.includes(network));
  const display = kpi.displayTransfer;
  const boundNetwork = (transfer: AreaTransfer | undefined, group: 'L2L' | 'L2A') =>
    transfer?.sourceNetwork && networks.includes(transfer.sourceNetwork) &&
    (!transfer.operator || operatorById.get(transfer.operator)?.group === group) ? transfer.sourceNetwork : undefined;
  const displayNetwork = display?.targetNetwork === 'OSM' ? boundNetwork(display, 'L2L') : undefined;
  const areaNetwork = spatialScaleKeys.map(scale => {
    const settings = kpi.spatialScales[scale];
    return scale !== 'link' && settings.applicable && !settings.isBasicUnit ? boundNetwork(settings.areaTransfer, 'L2A') : undefined;
  }).find(network => network !== undefined);
  const selected = displayNetwork ?? (networks.includes('OSM') ? 'OSM' : areaNetwork ?? networks[0]);
  if (selected) next.linkNetwork = selected;
  else delete next.linkNetwork;
  if (networks.length > 1) warnings?.push(`${kpi.name}: retained ${selected} Link as the basic unit from ${networks.join(', ')}.`);
  const keepBinding = <T extends AreaTransfer>(transfer: T, label: string): T => {
    const ambiguous = !transfer.sourceNetwork && networks.length > 1 && (transfer.operator || transfer.weight);
    if (!ambiguous && (!transfer.sourceNetwork || transfer.sourceNetwork === selected)) return transfer;
    warnings?.push(`${kpi.name}: reconfigure the ${label} transfer for ${selected ?? 'the selected'} Link. Its previous source was ${transfer.sourceNetwork ?? 'unspecified'}.`);
    return clearResultBinding(transfer);
  };
  if (display) {
    if (selected === 'OSM' || !selected) {
      delete next.displayTransfer;
      warnings?.push(`${kpi.name}: removed the previous OSM display transfer after selecting ${selected ?? 'no'} basic link network.`);
    } else next.displayTransfer = keepBinding(display, 'OSM display');
  }
  for (const scale of spatialScaleKeys) {
    const settings = kpi.spatialScales[scale];
    if (!settings.areaTransfer) continue;
    const updated = keepBinding(settings.areaTransfer, config.spatialScaleDefinitions[scale].name);
    if (updated !== settings.areaTransfer) next.spatialScales = { ...next.spatialScales, [scale]: { ...settings, areaTransfer: updated } };
  }
  return next;
}

/** Imports, library edits, and merges may change the layers or fields a transfer references. */
export const reconcileLinkTransfers = (config: KpiPoolConfig, warnings?: string[]): KpiPoolConfig => {
  const tables = new Map(config.dataSources.map(table => [table.id, table]));
  const dataSources = config.dataSources.map(table => {
    if (table.linkNetwork === undefined || sourceTransferGroup(config, table) === 'L2L') return table;
    const { linkNetwork, ...withoutNetwork } = table;
    return withoutNetwork;
  });
  const kpis = config.kpis.map(kpi => {
    let next = migrateBasicLinkSelection(config, kpi, warnings);
    const basic = kpi.spatialScales.link.applicable && kpi.spatialScales.link.isBasicUnit;
    if (!basic && next.linkNetwork !== undefined) {
      const { linkNetwork, ...rest } = next;
      next = rest;
    }
    const display = next.displayTransfer;
    if (display) {
      if (!next.linkNetwork || next.linkNetwork === 'OSM' || display.targetNetwork !== 'OSM') {
        const { displayTransfer, ...rest } = next;
        next = rest;
      } else {
        const updated = reconcileResultTransfer(config, next, display, 'L2L');
        if (updated !== display) next = { ...next, displayTransfer: updated };
      }
    }
    if (next.legacyOsmTransferPending && (!basic || next.linkNetwork !== 'TDM' || display)) {
      const { legacyOsmTransferPending, ...rest } = next;
      next = rest;
    }
    for (const scale of spatialScaleKeys) {
      const settings = next.spatialScales[scale];
      const transfer = settings.areaTransfer;
      if (!transfer) continue;
      const updated = supportsAreaTransfer(next, scale)
        ? reconcileResultTransfer(config, next, transfer, 'L2A')
        : undefined;
      if (updated === transfer) continue;
      const { areaTransfer, ...preserved } = settings;
      next = { ...next, spatialScales: {
        ...next.spatialScales, [scale]: updated ? { ...preserved, areaTransfer: updated } : preserved
      } };
    }
    const sources = kpi.sources.map(source => {
      if (source.type !== 'dataField' || !source.transfer) return source;
      const table = tables.get(source.dataSourceId);
      const group = sourceTransferGroup(config, table);
      if (!group || (group === 'L2L' && (!table?.linkNetwork || table.linkNetwork === source.transfer.targetNetwork))) {
        const { transfer, ...rest } = source;
        return rest;
      }
      let updated = reconcileTransfer(source.transfer, group, fieldExists(table, source.transfer.weight));
      if (updated.condition && !isPointCountOperator(updated.operator)) {
        updated = { ...updated };
        delete updated.condition;
      } else if (updated.condition) {
        const condition = updated.condition;
        const fields = condition.fields.map(binding => binding.fieldId && !table?.fields.some(field => field.id === binding.fieldId)
          ? { ...binding, fieldId: '' } : binding);
        if (fields.some((field, index) => field !== condition.fields[index])) updated = { ...updated, condition: { ...condition, fields } };
      }
      if (updated.groupByFieldIds !== undefined) {
        const ids = countByDomainFields(table, updated).map(field => field.id);
        if (!ids.length) {
          updated = { ...updated };
          delete updated.groupByFieldIds;
        } else if (ids.length !== updated.groupByFieldIds.length) {
          updated = { ...updated, groupByFieldIds: ids };
        }
      }
      return updated === source.transfer ? source : { ...source, transfer: updated };
    });
    return sources.every((source, index) => source === kpi.sources[index]) ? next : { ...next, sources };
  });
  return kpis.every((kpi, index) => kpi === config.kpis[index]) && dataSources.every((table, index) => table === config.dataSources[index])
    ? config : { ...config, kpis, dataSources };
};
