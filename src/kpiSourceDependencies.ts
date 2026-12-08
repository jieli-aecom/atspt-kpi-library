import { resultTransferNetwork, supportsAreaTransfer } from './linkTransfers.js';
import { isPointCountOperator } from './sourceLinkTransfers.js';
import { spatialScaleKeys, type KpiMetric, type KpiSourceItem, type TransferWeight } from './types.js';

type SourceSelection = {
  sources: readonly KpiSourceItem[];
  displayTransfer?: KpiMetric['displayTransfer'];
  spatialScales?: KpiMetric['spatialScales'];
  linkNetwork?: KpiMetric['linkNetwork'];
};
type FieldRef = Extract<TransferWeight, { type: 'dataField' }>;
type TransferFieldRole = 'isTransferWeight' | 'isCountByField' | 'isCountConditionField';
type TransferFieldRoles = Partial<Record<TransferFieldRole, true>>;
export type EffectiveKpiSource = KpiSourceItem & TransferFieldRoles;

const fieldKey = (field: FieldRef) => JSON.stringify([field.dataSourceId, field.fieldId]);

export function transferFieldDependencies(kpi: SourceSelection) {
  const fields = new Map<string, FieldRef & TransferFieldRoles>();
  const add = (field?: TransferWeight, role: TransferFieldRole = 'isTransferWeight') => {
    if (field?.type !== 'dataField') return;
    const key = fieldKey(field);
    fields.set(key, { ...field, ...fields.get(key), [role]: true });
  };
  for (const source of kpi.sources) {
    if (source.type !== 'dataField') continue;
    add(source.transfer?.weight);
    if (source.transfer?.operator === 'P2L_COUNTBY') {
      for (const fieldId of source.transfer.groupByFieldIds ?? []) {
        add({ type: 'dataField', dataSourceId: source.dataSourceId, fieldId }, 'isCountByField');
      }
    }
    if (isPointCountOperator(source.transfer?.operator)) {
      for (const { fieldId } of source.transfer?.condition?.fields ?? []) {
        if (fieldId) add({ type: 'dataField', dataSourceId: source.dataSourceId, fieldId }, 'isCountConditionField');
      }
    }
  }
  const display = kpi.displayTransfer;
  if (display?.weight && kpi.linkNetwork !== 'OSM' && resultTransferNetwork(kpi, display)) add(display.weight);
  const { spatialScales } = kpi;
  if (spatialScales?.link?.isBasicUnit) {
    const basicScale = { spatialScales, linkNetwork: kpi.linkNetwork };
    for (const key of spatialScaleKeys) {
      const transfer = spatialScales[key]?.areaTransfer;
      if (transfer?.weight && supportsAreaTransfer(basicScale, key) && resultTransferNetwork(kpi, transfer)) add(transfer.weight);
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
    const role = field.isTransferWeight ? 'weight' : field.isCountByField ? 'group' : 'condition';
    let id = `transfer-${role}:${fieldKey(field)}`;
    while (usedIds.has(id)) id += `-${role}`;
    usedIds.add(id);
    return { ...field, id, latex: '' };
  });
  return [...kpi.sources, ...implicit];
}
