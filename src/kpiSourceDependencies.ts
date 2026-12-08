import { basicLinkNetworks, resultTransferNetwork, supportsAreaTransfer } from './linkTransfers.js';
import { spatialScaleKeys, type KpiMetric, type KpiSourceItem, type TransferWeight } from './types.js';

type SourceSelection = {
  sources: readonly KpiSourceItem[];
  displayTransfer?: KpiMetric['displayTransfer'];
  spatialScales?: KpiMetric['spatialScales'];
  linkNetwork?: KpiMetric['linkNetwork'];
  linkNetworks?: KpiMetric['linkNetworks'];
};
type FieldWeight = Extract<TransferWeight, { type: 'dataField' }>;
export type EffectiveKpiSource = KpiSourceItem & { isTransferWeight?: true };

const fieldKey = (field: FieldWeight) => JSON.stringify([field.dataSourceId, field.fieldId]);

export function transferWeightFields(kpi: SourceSelection): FieldWeight[] {
  const fields = new Map<string, FieldWeight>();
  const add = (weight?: TransferWeight) => {
    if (weight?.type === 'dataField') fields.set(fieldKey(weight), weight);
  };
  for (const source of kpi.sources) {
    if (source.type === 'dataField') add(source.transfer?.weight);
  }
  const display = kpi.displayTransfer;
  if (display?.weight && !basicLinkNetworks(kpi).includes('OSM') && resultTransferNetwork(kpi, display)) add(display.weight);
  const { spatialScales } = kpi;
  if (spatialScales?.link?.isBasicUnit) {
    const basicScale = { spatialScales, linkNetwork: kpi.linkNetwork, linkNetworks: kpi.linkNetworks };
    for (const key of spatialScaleKeys) {
      const transfer = spatialScales[key]?.areaTransfer;
      if (transfer?.weight && supportsAreaTransfer(basicScale, key) && resultTransferNetwork(kpi, transfer)) add(transfer.weight);
    }
  }
  return [...fields.values()];
}

/** Include table fields used only for weighting without adding editable KPI source rows. */
export function effectiveKpiSources(kpi: SourceSelection): readonly EffectiveKpiSource[] {
  const weights = transferWeightFields(kpi);
  if (!weights.length) return kpi.sources;

  const selected = new Set(kpi.sources.flatMap((source) => source.type === 'dataField' ? [fieldKey(source)] : []));
  const usedIds = new Set(kpi.sources.map((source) => source.id));
  const implicit = weights.filter((weight) => !selected.has(fieldKey(weight))).map((weight) => {
    let id = `transfer-weight:${fieldKey(weight)}`;
    while (usedIds.has(id)) id += '-weight';
    usedIds.add(id);
    return { ...weight, id, latex: '', isTransferWeight: true as const };
  });
  return [...kpi.sources, ...implicit];
}
