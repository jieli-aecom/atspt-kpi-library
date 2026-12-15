import { sourceTableUnit, spatialScaleKeys, type KpiPoolConfig, type KpiSourceItem, type TransferField, type TransferSelection } from './types.js';

export type TableFieldMoveResult = {
  config: KpiPoolConfig;
  moved: boolean;
};

export const canMoveTableField = (
  config: KpiPoolConfig,
  sourceDataSourceId: string,
  fieldId: string,
  targetDataSourceId: string
) => {
  const source = config.dataSources.find((entry) => entry.id === sourceDataSourceId);
  const target = config.dataSources.find((entry) => entry.id === targetDataSourceId);
  const field = source?.fields.find((field) => field.id === fieldId);
  const sourceHasRelations = config.tableRelations.some(
    (relation) => relation.sourceDataSourceId === sourceDataSourceId || relation.targetDataSourceId === sourceDataSourceId
  );

  return Boolean(source && target && field && source.id !== target.id &&
    sourceTableUnit(source) === sourceTableUnit(target) &&
    source.linkNetwork === target.linkNetwork &&
    !field.generatedRelationId && !target.fields.some((targetField) => targetField.id === field.id) &&
    !(source.primaryKeyFieldId === field.id && sourceHasRelations));
};

/** A same-table transfer input follows its citation only when both refer to the moved field. */
const staysWithCitation = (inputFieldId: string, citationFieldId: string, movedFieldId: string) =>
  (inputFieldId === movedFieldId) === (citationFieldId === movedFieldId);

export function separatedTransferFields(config: KpiPoolConfig, tableId: string, fieldId: string) {
  let weights = 0;
  let grouping = 0;
  let conditions = 0;
  for (const kpi of config.kpis) {
    for (const source of kpi.sources) {
      if (source.type !== 'dataField' || source.dataSourceId !== tableId) continue;
      const transfer = source.transfer;
      const weight = transfer?.weight;
      if (weight?.type === 'dataField' && weight.dataSourceId === tableId && !staysWithCitation(weight.fieldId, source.fieldId, fieldId)) weights++;
      if (transfer?.by?.some(ref => ref.fieldId && !staysWithCitation(ref.fieldId, source.fieldId, fieldId))) grouping++;
      if (transfer?.filter?.fields.some(({ field }) => field.fieldId && !staysWithCitation(field.fieldId, source.fieldId, fieldId))) conditions++;
    }
  }
  return { weights, grouping, conditions };
}

/** Move a field and follow its references, preserving expressions and operator choices. */
export const moveTableField = (
  config: KpiPoolConfig,
  sourceDataSourceId: string,
  fieldId: string,
  targetDataSourceId: string
): TableFieldMoveResult => {
  if (!canMoveTableField(config, sourceDataSourceId, fieldId, targetDataSourceId)) {
    return { config, moved: false };
  }
  const source = config.dataSources.find((entry) => entry.id === sourceDataSourceId)!;
  const target = config.dataSources.find((entry) => entry.id === targetDataSourceId)!;
  const fieldIndex = source.fields.findIndex((field) => field.id === fieldId);
  const field = source.fields[fieldIndex];

  const movedTables = config.dataSources.map((entry) => {
    if (entry.id === source.id) {
      return {
        ...entry,
        primaryKeyFieldId: entry.primaryKeyFieldId === field.id ? undefined : entry.primaryKeyFieldId,
        fields: entry.fields.filter((entryField) => entryField.id !== field.id),
        fieldGroups: entry.fieldGroups.map((group) => ({
          ...group,
          position: group.position > fieldIndex ? group.position - 1 : group.position,
          fieldIds: group.fieldIds.filter((groupFieldId) => groupFieldId !== field.id)
        }))
      };
    }

    if (entry.id === target.id) {
      return { ...entry, fields: [...entry.fields, field] };
    }

    return entry;
  });

  const dataSources = movedTables.map((table) => ({
    ...table,
    fields: table.fields.map((entry) => entry.sources?.some((item) =>
      item.type === 'dataField' && item.dataSourceId === source.id && item.fieldId === field.id
    ) ? {
      ...entry,
      sources: entry.sources.map((item) => item.type === 'dataField' && item.dataSourceId === source.id && item.fieldId === field.id
        ? { ...item, dataSourceId: target.id } : item)
    } : entry)
  }));

  const isMoved = (ref: { dataSourceId: string; fieldId: string }) =>
    ref.dataSourceId === source.id && ref.fieldId === field.id;

  // Source bindings must stay with the cited value. Result and target bindings
  // can follow their field across tables on the same layer.
  const moveTransfer = <T extends TransferSelection>(transfer: T, citation?: TransferField): T => {
    const move = (ref: TransferField, local = true): TransferField => {
      if (!ref.fieldId) return ref;
      if (ref.dataSourceId === target.id && ref.fieldId === field.id) return { ...ref, fieldId: '' };
      if (local && citation?.dataSourceId === source.id && !staysWithCitation(ref.fieldId, citation.fieldId, field.id)) {
        return { ...ref, dataSourceId: isMoved(citation) ? target.id : source.id, fieldId: '' };
      }
      return isMoved(ref) ? { ...ref, dataSourceId: target.id } : ref;
    };
    let next = transfer;
    if (transfer.weight?.type === 'dataField') {
      const weight = move(transfer.weight);
      if (weight !== transfer.weight) next = { ...next, weight: weight.fieldId ? weight : null };
    }
    if (transfer.targetWeights) {
      const targetWeights = move(transfer.targetWeights, false);
      if (targetWeights !== transfer.targetWeights) next = { ...next, targetWeights: targetWeights.fieldId ? targetWeights : null };
    }
    if (transfer.by) {
      const by = transfer.by.map(ref => move(ref));
      if (by.some((ref, i) => ref !== transfer.by![i])) next = { ...next, by };
    }
    if (transfer.filter) {
      const fields = transfer.filter.fields.map(binding => {
        const field = move(binding.field);
        return field === binding.field ? binding : { ...binding, field };
      });
      if (fields.some((f, i) => f !== transfer.filter!.fields[i])) next = { ...next, filter: { ...transfer.filter, fields } };
    }
    return next;
  };
  const moveSource = (item: KpiSourceItem): KpiSourceItem => {
    if (item.type !== 'dataField') return item;
    const next = isMoved(item) ? { ...item, dataSourceId: target.id } : item;
    const transfer = item.transfer && moveTransfer(item.transfer, item);
    return transfer === item.transfer ? next : { ...next, transfer };
  };

  const kpis = config.kpis.map((kpi) => {
    const sources = kpi.sources.map(moveSource);
    const displayTransfer = kpi.displayTransfer && moveTransfer(kpi.displayTransfer);
    let spatialScales = kpi.spatialScales;
    for (const key of spatialScaleKeys) {
      const scale = kpi.spatialScales?.[key];
      if (!scale?.areaTransfer) continue;
      const areaTransfer = moveTransfer(scale.areaTransfer);
      if (areaTransfer !== scale.areaTransfer) {
        if (spatialScales === kpi.spatialScales) spatialScales = { ...spatialScales };
        spatialScales[key] = { ...scale, areaTransfer };
      }
    }
    if (spatialScales === kpi.spatialScales && displayTransfer === kpi.displayTransfer &&
      sources.every((item, index) => item === kpi.sources[index])) return kpi;
    return { ...kpi, sources, spatialScales, ...(displayTransfer ? { displayTransfer } : {}) };
  });

  return { config: { ...config, dataSources, kpis }, moved: true };
};
