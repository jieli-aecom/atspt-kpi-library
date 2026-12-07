import { supportsAreaTransfer } from './linkTransfers.js';
import { spatialScaleKeys, type KpiMetric, type KpiSourceItem, type TransferWeight } from './types.js';

type SourceSelection = {
  sources: readonly KpiSourceItem[];
  displayTransfer?: KpiMetric['displayTransfer'];
  spatialScales?: KpiMetric['spatialScales'];
  linkNetwork?: KpiMetric['linkNetwork'];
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
  add(kpi.displayTransfer?.weight);
  const { spatialScales, linkNetwork } = kpi;
  if (spatialScales && linkNetwork) {
    for (const key of spatialScaleKeys) {
      const weight = spatialScales[key]?.areaTransfer?.weight;
      if (weight && supportsAreaTransfer({ spatialScales, linkNetwork }, key)) add(weight);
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
