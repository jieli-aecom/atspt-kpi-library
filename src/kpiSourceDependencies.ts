import { effectiveAreaTransfer, resultTransferNetwork, supportsAreaTransfer } from './linkTransfers.js';
import { fieldKey } from './sourceLinkTransfers.js';
import { pointHintKeys, spatialScaleKeys, type KpiMetric, type KpiSourceItem, type TransferWeight, type TransferSelection } from './types.js';

type SourceSelection = {
  sources: readonly KpiSourceItem[];
  displayTransfer?: KpiMetric['displayTransfer'];
  spatialScales?: KpiMetric['spatialScales'];
  linkNetwork?: KpiMetric['linkNetwork'];
};
type FieldRef = Extract<TransferWeight, { type: 'dataField' }>;
type TransferFieldRole = 'isTransferWeight' | 'isTransferBy' | 'isTransferFilter' | 'isTransferPointHint';
type TransferFieldRoles = Partial<Record<TransferFieldRole, true>>;
export type EffectiveKpiSource = KpiSourceItem & TransferFieldRoles;

export function transferFieldDependencies(kpi: SourceSelection) {
  const fields = new Map<string, FieldRef & TransferFieldRoles>();
  const add = (field?: TransferWeight | null, role: TransferFieldRole = 'isTransferWeight') => {
    if (field?.type !== 'dataField' || !field.fieldId || !field.dataSourceId) return;
    const key = fieldKey(field);
    fields.set(key, { ...field, ...fields.get(key), [role]: true });
  };
  const collect = (transfer: TransferSelection) => {
    add(transfer.weight);
    if (transfer.targetSharing !== false) add(transfer.targetWeights);
    transfer.by?.forEach(ref => add(ref, 'isTransferBy'));
    transfer.filter?.fields.forEach(({ field }) => add(field, 'isTransferFilter'));
    if (transfer.pointHints) {
      for (const key of pointHintKeys) add(transfer.pointHints[key], 'isTransferPointHint');
    }
  };
  for (const source of kpi.sources) {
    if (source.type === 'dataField' && source.transfer) collect(source.transfer);
  }
  const display = kpi.displayTransfer;
  if (display && kpi.linkNetwork !== 'OSM' && resultTransferNetwork(kpi, display)) collect(display);
  const { spatialScales } = kpi;
  if (spatialScales?.link?.isBasicUnit) {
    const basicScale = { spatialScales, linkNetwork: kpi.linkNetwork };
    for (const key of spatialScaleKeys) {
      const transfer = spatialScales[key]?.areaTransfer;
      if (transfer && supportsAreaTransfer(basicScale, key) && resultTransferNetwork(kpi, transfer)) collect(effectiveAreaTransfer(key, transfer));
    }
  }
  return [...fields.values()];
}

/** Include transfer inputs without duplicating editable citations. */
export function effectiveKpiSources(kpi: SourceSelection): readonly EffectiveKpiSource[] {
  const fields = transferFieldDependencies(kpi);
  if (!fields.length) return kpi.sources;

  const selected = new Set(kpi.sources.flatMap((source) => source.type === 'dataField' ? [fieldKey(source)] : []));
  const usedIds = new Set(kpi.sources.map((source) => source.id));
  const implicit = fields.filter((field) => !selected.has(fieldKey(field))).map((field) => {
    const role = field.isTransferWeight ? 'weight' : field.isTransferBy ? 'group' : field.isTransferFilter ? 'condition' : 'match';
    let id = `transfer-${role}:${fieldKey(field)}`;
    while (usedIds.has(id)) id += `-${role}`;
    usedIds.add(id);
    return { ...field, id, latex: '' };
  });
  return [...kpi.sources, ...implicit];
}
