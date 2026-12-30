import {
  linkNetworks, spatialScaleKeys, type AreaTransfer, type DataSource, type SpatialScaleKey, type KpiDataFieldSource, type KpiMetric,
  type PointHintKey,
  type TransferField, type TransferFilter, type TransferSelection, type KpiPoolConfig, type LinkNetwork, type TransferOperatorId, type TransferWeight
} from './types.js';
import {
  isLinkNetwork, isWeightField, matchesPointHint, matchesWeightLayer, operatorById, sourceTransferGroup, sourceTransferIssue, transferFilterIssue,
  transferOptionsIssue, transferWeightLayers, zoneOptionsIssue, type TransferGroup, type TransferLengthFlags, type TransferOperator
} from './sourceLinkTransfers.js';
import { resolveTransferInput, transferInputIssue, type ResolvedTransferInput } from './transferInput.js';
export {
  fieldKey, mapFilterIdentifiers, isLinkNetwork, isTransferOperatorId, sourceSpatialLabel, sourceTransferGroup, sourceTransferIssue, transferGroups, transferOperators,
  l3LayerNames, l3Targets, matchesPointHint, pointHintDefinitions, requiresDefaultSharing, matchesWeightLayer, transferWeightLayers, type TransferGroup, type TransferOperator, type WeightLayer
} from './sourceLinkTransfers.js';
export { defaultTransferInputLatex, resolveTransferInput, transferInputOptions, type TransferInputOption } from './transferInput.js';

/** Keep transfer weights attached to named equation outputs when the author renames them. */
export function mapEquationWeight<T extends { weight?: TransferWeight | null } | undefined>(
  transfer: T, replace: (expression: string) => string
): T {
  if (transfer?.weight?.type !== 'equation') return transfer;
  const leftExpression = replace(transfer.weight.leftExpression);
  return leftExpression === transfer.weight.leftExpression ? transfer : {
    ...transfer, weight: { type: 'equation', leftExpression }
  };
}

/** Use a token-aware replacer for notation embedded in a transfer or in its post-processing equation. */
export function mapTransferExpressions<T extends { weight?: TransferWeight | null; resultLatex?: string; inputLatex?: string; postExpression?: string } | undefined>(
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

function clearOperatorSelection<T extends TransferSelection>(transfer: T): T {
  const next = { ...transfer };
  delete next.operator;
  delete next.weight;
  delete next.targetWeights;
  delete next.pointHints;
  delete next.targetSharing;
  delete next.targetZoneType;
  delete next.valueLengthProp;
  delete next.weightLengthProp;
  delete next.filter;
  delete next.by;
  return next;
}

/** A binding to a previous network cannot be reused. Keep authored equation text for reconfiguration. */
function clearResultBinding<T extends AreaTransfer>(transfer: T): T {
  const next = clearOperatorSelection(transfer);
  delete next.sourceNetwork;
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

function resultOptionsIssue(config: KpiPoolConfig, kpi: KpiMetric, transfer: AreaTransfer, operator: TransferOperator, scale?: SpatialScaleKey) {
  const target = scale ?? 'OSM';
  const layers = transferWeightLayers(config, kpi.linkNetwork, target);
  const hasEquation = (name: string) => !!name.trim() && kpi.description.formulas.some(group =>
    group.items.some(item => item.leftExpression.trim() === name.trim()));
  return zoneOptionsIssue(operator, kpi.linkNetwork, target, transfer) ??
    transferOptionsIssue(config, operator, transfer, layers, undefined, hasEquation) ??
    (operator.source ? transferInputIssue(config, kpi, transfer.inputLatex) : undefined);
}

export const displayTransferIssue = (config: KpiPoolConfig, kpi: KpiMetric): string | undefined => {
  if (!kpi.spatialScales.link.applicable || !kpi.spatialScales.link.isBasicUnit || kpi.linkNetwork === 'OSM') return;
  if (!kpi.linkNetwork) return 'Choose the basic link network.';
  const transfer = kpi.displayTransfer;
  const network = resultTransferNetwork(kpi, transfer);
  if (!network) return `Choose a new OSM display transfer for ${kpi.linkNetwork} Link.`;
  const operator = transfer?.operator && operatorById.get(transfer.operator);
  if (transfer?.targetNetwork !== 'OSM' || !operator || operator.group !== 'L2L') return 'Choose a link-to-link operator for OSM display.';
  return resultOptionsIssue(config, kpi, transfer, operator);
};

export const supportsAreaTransfer = (kpi: BasicNetworkSelection & Pick<KpiMetric, 'spatialScales'>, scale: SpatialScaleKey): boolean => {
  const target = kpi.spatialScales[scale];
  const link = kpi.spatialScales.link;
  return scale !== 'link' && target.applicable && !target.isBasicUnit && link.applicable && link.isBasicUnit && !!kpi.linkNetwork;
};

/** Keep legacy settings in the library, but never restrict or split a Sub-Region transfer by them. */
export function effectiveAreaTransfer(target: string, transfer: AreaTransfer, operatorId = transfer.operator): AreaTransfer {
  if (target !== 'subRegion') return transfer;
  const { targetZoneType, targetWeights, targetSharing, ...independent } = transfer;
  return operatorId && operatorById.get(operatorId)?.targetSharingDefault !== undefined
    ? { ...independent, targetSharing: false }
    : independent;
}

export const areaTransferIssue = (config: KpiPoolConfig, kpi: KpiMetric, scale: SpatialScaleKey): string | undefined => {
  const transfer = kpi.spatialScales[scale].areaTransfer;
  if (!transfer) return;
  if (!supportsAreaTransfer(kpi, scale)) return 'Choose an applicable area scale and a basic link network.';
  const network = resultTransferNetwork(kpi, transfer);
  if (!network) return `Choose a new area transfer for ${kpi.linkNetwork} Link.`;
  const operator = transfer.operator && operatorById.get(transfer.operator);
  if (!operator || operator.group !== 'L2Z') return 'Choose a link-to-zone operator.';
  return resultOptionsIssue(config, kpi, effectiveAreaTransfer(scale, transfer), operator, scale);
};

/** Keep pre-v68 calls unchanged and never attach a length flag to a target share weight. */
function transferLengthOverrides({ lengthDefaults }: TransferOperator, selection: TransferSelection): TransferLengthFlags {
  const { valueLengthProp, weightLengthProp, weight } = selection;
  const { value_length_prop: defaultValue, weight_length_prop: defaultWeight } = lengthDefaults;
  const flags: TransferLengthFlags = {};
  if (defaultValue !== undefined && typeof valueLengthProp === 'boolean' && valueLengthProp !== defaultValue) {
    flags.value_length_prop = valueLengthProp;
  }
  if (weight && defaultWeight !== undefined && typeof weightLengthProp === 'boolean' && weightLengthProp !== defaultWeight) {
    flags.weight_length_prop = weightLengthProp;
  }
  return flags;
}

export const lengthFlagLabels = {
  proportional: 'Length-Proportional Value', invariant: 'Length-Invariant-Value', weight: 'Length-Proportional-Weight'
};

export function transferLengthSummary(operator: TransferOperator, transfer: TransferSelection) {
  const flags = transferLengthOverrides(operator, transfer);
  const labels = [];
  if (flags.value_length_prop !== undefined) labels.push(flags.value_length_prop ? lengthFlagLabels.proportional : lengthFlagLabels.invariant);
  if (flags.weight_length_prop) labels.push(lengthFlagLabels.weight);
  return labels.join(' · ');
}

type TransferValue = TransferField | ResolvedTransferInput;
/** A design-time binding. Layer, field and equation references are resolved at upload time. */
export type TransferCall = TransferLengthFlags & {
  transfer_type: TransferGroup;
  operator: TransferOperator['label'];
  target_layer: string;
  source_layer: string;
  source?: TransferValue;
  /** Upload row bindings, separate from the attributes declared for the operator. */
  point_columns?: Partial<Record<PointHintKey, TransferField>>;
  target_sharing?: boolean;
  weight?: TransferWeight;
  target_weights?: TransferField;
  filter?: TransferFilter;
  by?: TransferField;
};

export function createTransferCall(
  operatorId: TransferOperatorId, target: string, source: string, value?: TransferValue,
  selection: TransferSelection = {}
): TransferCall | undefined {
  const operator = operatorById.get(operatorId);
  if (!operator || !target.trim() || !source.trim() || (operator.source && !value)) return;
  if (operator.group === 'L2Z') selection = effectiveAreaTransfer(target, selection, operatorId);
  if (zoneOptionsIssue(operator, source, target, selection)) return;
  const { weight, filter, by, pointHints, targetSharing } = selection;
  const targetWeights = targetSharing === false ? undefined : selection.targetWeights;
  if (weight === null || (weight && !operator.optionalParameters.includes('weight'))) return;
  if (targetWeights === null || (targetWeights && !operator.optionalParameters.includes('target_weights'))) return;
  if ([weight, targetWeights].some(ref => ref?.type === 'dataField' && (!ref.dataSourceId.trim() || !ref.fieldId.trim()))) return;
  if (filter && transferFilterIssue(filter)) return;
  if (by && by.length !== 1) return;
  const pointColumns: TransferCall['point_columns'] = {};
  if (pointHints) {
    if (!operator.optionalPointColumns) return;
    for (const key of operator.optionalPointColumns) {
      const ref = pointHints[key];
      if (ref === undefined) continue;
      if (!ref || ref.dataSourceId !== source || !ref.fieldId.trim()) return;
      pointColumns[key] = ref;
    }
  }
  if (operator.group === 'P2L' && value && (value.type !== 'dataField' || value.dataSourceId !== source)) return;
  const citationTable = value?.type === 'dataField' ? value.dataSourceId : operator.group === 'P2L' ? source : undefined;
  if (citationTable !== undefined) {
    const refs = [...(by ?? []), ...(filter?.fields.map(binding => binding.field) ?? [])];
    if (weight?.type === 'equation') return;
    // Weight fields have already been checked against their layers. Filter and By stay on the cited table.
    if (refs.some(ref => ref.dataSourceId !== citationTable || !ref.fieldId.trim())) return;
  }
  return {
    transfer_type: operator.group, operator: operator.label, target_layer: target, source_layer: source,
    ...(operator.source && { source: value }),
    ...(Object.keys(pointColumns).length && { point_columns: pointColumns }),
    ...(targetSharing === false && { target_sharing: false }),
    ...(weight && { weight }), ...(targetWeights && { target_weights: targetWeights }),
    ...(filter && { filter }), ...(by && { by: by[0] }), ...transferLengthOverrides(operator, selection)
  };
}

export const sourceTransferCall = (config: KpiPoolConfig, source: KpiDataFieldSource): TransferCall | undefined => {
  const table = config.dataSources.find(table => table.id === source.dataSourceId);
  const transfer = source.transfer;
  if (!transfer?.operator || !table?.fields.some(field => field.id === source.fieldId) || sourceTransferIssue(config, source)) return;
  const sourceLayer = sourceTransferGroup(config, table) === 'P2L' ? table.id : table.linkNetwork;
  if (!sourceLayer) return;
  return createTransferCall(transfer.operator, transfer.targetNetwork, sourceLayer,
    { type: 'dataField', dataSourceId: table.id, fieldId: source.fieldId }, transfer);
};

/** A processing field cannot supply its own value, weight, matching, grouping or filter binding. */
export function fieldInputConfig(config: KpiPoolConfig, owner: DataSource, fieldId: string): KpiPoolConfig {
  return { ...config, dataSources: config.dataSources.map(table => table.id === owner.id
    ? { ...table, fields: table.fields.filter(field => field.id !== fieldId) } : table) };
}

export const displayTransferCall = (config: KpiPoolConfig, kpi: KpiMetric): TransferCall | undefined => {
  const transfer = kpi.displayTransfer;
  const network = resultTransferNetwork(kpi, transfer);
  if (!transfer?.operator || !kpi.spatialScales.link.applicable || !kpi.spatialScales.link.isBasicUnit ||
    !network || network === 'OSM' || displayTransferIssue(config, kpi)) return;
  const value = operatorById.get(transfer.operator)?.source ? resolveTransferInput(config, kpi, transfer.inputLatex) : undefined;
  return createTransferCall(transfer.operator, 'OSM', network, value, transfer);
};

export const areaTransferCall = (config: KpiPoolConfig, kpi: KpiMetric, scale: SpatialScaleKey): TransferCall | undefined => {
  const transfer = kpi.spatialScales[scale].areaTransfer;
  const network = resultTransferNetwork(kpi, transfer);
  if (!network || !transfer?.operator || areaTransferIssue(config, kpi, scale)) return;
  const value = operatorById.get(transfer.operator)?.source ? resolveTransferInput(config, kpi, transfer.inputLatex) : undefined;
  return createTransferCall(transfer.operator, scale, network, value, transfer);
};

/** Keep broken bindings pending for review so losing a field cannot silently change the result. */
function reconcileTransfer<T extends TransferSelection>(config: KpiPoolConfig, transfer: T, group: TransferGroup,
  source: KpiMetric | DataSource, scale?: SpatialScaleKey): T {
  const operator = transfer.operator && operatorById.get(transfer.operator);
  if (operator?.group !== group) {
    if (!transfer.operator && !transfer.filter && transfer.weight === undefined && !transfer.by && transfer.targetWeights === undefined &&
      !transfer.pointHints && transfer.targetSharing === undefined && !transfer.targetZoneType &&
      transfer.valueLengthProp === undefined && transfer.weightLengthProp === undefined) return transfer;
    return clearOperatorSelection(transfer);
  }
  const updated = { ...transfer };
  const target = 'targetNetwork' in transfer && isLinkNetwork(transfer.targetNetwork) ? transfer.targetNetwork : scale;
  const layers = transferWeightLayers(config, 'fields' in source ? source : source.linkNetwork, target);
  const sourceField = (ref: TransferField) => config.dataSources.find(t => t.id === ref.dataSourceId &&
    ('fields' in source ? t.id === source.id : matchesWeightLayer(t, layers.contribution)))
    ?.fields.find(f => f.id === ref.fieldId);
  const { weight, targetWeights, filter, by, pointHints } = transfer;
  if (pointHints && operator.optionalPointColumns && Object.keys(pointHints).length) {
    for (const key of operator.optionalPointColumns) {
      const ref = pointHints[key];
      if (!ref) continue;
      const selected = sourceField(ref);
      if (!selected || !matchesPointHint(key, selected)) updated.pointHints = { ...updated.pointHints, [key]: null };
    }
  } else {
    delete updated.pointHints;
  }
  if (scale === 'subRegion' && operator.targetSharingDefault !== undefined) updated.targetSharing = false;
  else if (operator.targetSharingDefault === undefined || transfer.targetSharing !== false) delete updated.targetSharing;
  if (scale !== 'subRegion') delete updated.targetZoneType;
  if (!operator.optionalParameters.includes('weight')) delete updated.weight;
  else if (weight && (weight.type === 'dataField' ? !isWeightField(config, layers.contribution, weight)
    : 'fields' in source || !source.description.formulas.some(group => group.items.some(item => item.leftExpression.trim() === weight.leftExpression.trim())))) updated.weight = null;
  if (!operator.optionalParameters.includes('target_weights')) delete updated.targetWeights;
  else if (targetWeights && !isWeightField(config, layers.share, targetWeights)) updated.targetWeights = null;
  if (filter && filter.fields.some(({ field }) => field.fieldId && !sourceField(field))) {
    updated.filter = { ...filter, fields: filter.fields.map(binding => sourceField(binding.field) ? binding
      : { ...binding, field: { ...binding.field, fieldId: '' } }) };
  }
  if (by?.some(ref => ref.fieldId && !sourceField(ref))) updated.by = by.map(ref => sourceField(ref) ? ref : { ...ref, fieldId: '' });
  const flags = transferLengthOverrides(operator, updated);
  if (flags.value_length_prop === undefined) delete updated.valueLengthProp;
  if (flags.weight_length_prop === undefined) delete updated.weightLengthProp;
  return updated.weight === weight && updated.targetWeights === targetWeights && updated.filter === filter && updated.by === by &&
    updated.pointHints === pointHints && updated.targetSharing === transfer.targetSharing && updated.targetZoneType === transfer.targetZoneType &&
    updated.valueLengthProp === transfer.valueLengthProp && updated.weightLengthProp === transfer.weightLengthProp ? transfer : updated;
}

function reconcileResultTransfer<T extends AreaTransfer>(config: KpiPoolConfig, kpi: KpiMetric, transfer: T, group: 'L2L' | 'L2Z', scale?: SpatialScaleKey): T {
  if (transfer.sourceNetwork && transfer.sourceNetwork !== kpi.linkNetwork) return clearResultBinding(transfer);
  return reconcileTransfer(config, transfer, group, kpi, scale);
}

/** Schema 61 allowed several basic networks. Prefer the one backing the author's existing results. */
function migrateBasicLinkSelection(config: KpiPoolConfig, kpi: KpiMetric, warnings?: string[]): KpiMetric {
  const legacy = kpi as KpiMetric & { linkNetworks?: unknown };
  if (!('linkNetworks' in legacy)) return kpi;
  const { linkNetworks: raw, ...next } = legacy;
  if (!Array.isArray(raw)) return next;
  const networks = linkNetworks.filter(network => raw.includes(network));
  const display = kpi.displayTransfer;
  const boundNetwork = (transfer: AreaTransfer | undefined, group: 'L2L' | 'L2Z') =>
    transfer?.sourceNetwork && networks.includes(transfer.sourceNetwork) &&
    (!transfer.operator || operatorById.get(transfer.operator)?.group === group) ? transfer.sourceNetwork : undefined;
  const displayNetwork = display?.targetNetwork === 'OSM' ? boundNetwork(display, 'L2L') : undefined;
  const areaNetwork = spatialScaleKeys.map(scale => {
    const settings = kpi.spatialScales[scale];
    return scale !== 'link' && settings.applicable && !settings.isBasicUnit ? boundNetwork(settings.areaTransfer, 'L2Z') : undefined;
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
  const reconcileCitation = (inputs: KpiPoolConfig, source: KpiDataFieldSource): KpiDataFieldSource => {
    if (!source.transfer) return source;
    const table = tables.get(source.dataSourceId);
    const group = sourceTransferGroup(inputs, table);
    if (!table || !group || (group === 'L2L' && (!table.linkNetwork || table.linkNetwork === source.transfer.targetNetwork))) {
      const { transfer, ...rest } = source;
      return rest;
    }
    const updated = reconcileTransfer(inputs, source.transfer, group, table);
    return updated === source.transfer ? source : { ...source, transfer: updated };
  };
  const dataSources = config.dataSources.map(table => {
    let next = table;
    if (table.linkNetwork !== undefined && sourceTransferGroup(config, table) !== 'L2L') {
      const { linkNetwork, ...withoutNetwork } = table;
      next = withoutNetwork;
    }
    const fields = table.fields.map(field => {
      if (!field.sources?.some(source => source.type === 'dataField' && source.transfer)) return field;
      const inputs = fieldInputConfig(config, table, field.id);
      const sources = field.sources.map(source => source.type === 'dataField' ? reconcileCitation(inputs, source) : source);
      return sources.every((source, i) => source === field.sources![i]) ? field : { ...field, sources };
    });
    return fields.every((field, i) => field === table.fields[i]) ? next : { ...next, fields };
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
        ? reconcileResultTransfer(config, next, transfer, 'L2Z', scale)
        : undefined;
      if (updated === transfer) continue;
      const { areaTransfer, ...preserved } = settings;
      next = { ...next, spatialScales: {
        ...next.spatialScales, [scale]: updated ? { ...preserved, areaTransfer: updated } : preserved
      } };
    }
    const sources = kpi.sources.map(source => source.type === 'dataField' ? reconcileCitation(config, source) : source);
    return sources.every((source, index) => source === kpi.sources[index]) ? next : { ...next, sources };
  });
  return kpis.every((kpi, index) => kpi === config.kpis[index]) && dataSources.every((table, index) => table === config.dataSources[index])
    ? config : { ...config, kpis, dataSources };
};
