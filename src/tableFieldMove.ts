import { pointHintKeys, sourceTableUnit, spatialScaleKeys, type KpiPoolConfig, type KpiSourceItem, type TransferField, type TransferSelection } from './types.js';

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
  let grouping = 0;
  let conditions = 0;
  let pointHints = 0;
  const countSeparated = (sources: KpiSourceItem[]) => {
    for (const source of sources) {
      if (source.type !== 'dataField' || source.dataSourceId !== tableId) continue;
      const transfer = source.transfer;
      const separated = (ref: TransferField | null) => ref?.fieldId && !staysWithCitation(ref.fieldId, source.fieldId, fieldId);
      if (transfer?.by?.some(separated)) grouping++;
      if (transfer?.filter?.fields.some(({ field }) => separated(field))) conditions++;
      if (transfer?.pointHints && Object.values(transfer.pointHints).some(separated)) pointHints++;
    }
  };
  for (const kpi of config.kpis) countSeparated(kpi.sources);
  for (const table of config.dataSources) {
    for (const field of table.fields) if (field.sources) countSeparated(field.sources);
  }
  return { grouping, conditions, pointHints };
}

/** Local references (Filter, By and point matching) must stay with the citation. Weights follow their layer. */
export function mapTransferFields<T extends TransferSelection>(
  transfer: T, map: (ref: TransferField, local: boolean) => TransferField
): T {
  let next = transfer;
  if (transfer.weight?.type === 'dataField') {
    const weight = map(transfer.weight, false);
    if (weight !== transfer.weight) next = { ...next, weight: weight.fieldId ? weight : null };
  }
  if (transfer.targetWeights) {
    const targetWeights = map(transfer.targetWeights, false);
    if (targetWeights !== transfer.targetWeights) next = { ...next, targetWeights: targetWeights.fieldId ? targetWeights : null };
  }
  if (transfer.pointHints) {
    for (const key of pointHintKeys) {
      const ref = transfer.pointHints[key];
      if (!ref) continue;
      const field = map(ref, true);
      if (field !== ref) next = { ...next, pointHints: { ...next.pointHints, [key]: field.fieldId ? field : null } };
    }
  }
  if (transfer.by) {
    const by = transfer.by.map(ref => map(ref, true));
    if (by.some((ref, i) => ref !== transfer.by![i])) next = { ...next, by };
  }
  if (transfer.filter) {
    const fields = transfer.filter.fields.map(binding => {
      const field = map(binding.field, true);
      return field === binding.field ? binding : { ...binding, field };
    });
    if (fields.some((f, i) => f !== transfer.filter!.fields[i])) next = { ...next, filter: { ...transfer.filter, fields } };
  }
  return next;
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

  const isMoved = (ref: { dataSourceId: string; fieldId: string }) =>
    ref.dataSourceId === source.id && ref.fieldId === field.id;

  const moveTransfer = <T extends TransferSelection>(transfer: T, citation?: TransferField): T => {
    const move = (ref: TransferField, local = true): TransferField => {
      if (!ref.fieldId) return ref;
      if (ref.dataSourceId === target.id && ref.fieldId === field.id) return { ...ref, fieldId: '' };
      if (local && citation?.dataSourceId === source.id && !staysWithCitation(ref.fieldId, citation.fieldId, field.id)) {
        return { ...ref, dataSourceId: isMoved(citation) ? target.id : source.id, fieldId: '' };
      }
      return isMoved(ref) ? { ...ref, dataSourceId: target.id } : ref;
    };
    return mapTransferFields(transfer, move);
  };
  const moveSource = <T extends KpiSourceItem>(item: T): T => {
    if (item.type !== 'dataField') return item;
    const next = isMoved(item) ? { ...item, dataSourceId: target.id } : item;
    const transfer = item.transfer && moveTransfer(item.transfer, item);
    return transfer === item.transfer ? next : { ...next, transfer };
  };

  const dataSources = movedTables.map(table => {
    const fields = table.fields.map(entry => {
      if (!entry.sources?.length) return entry;
      const sources = entry.sources.map(moveSource);
      return sources.every((item, i) => item === entry.sources![i]) ? entry : { ...entry, sources };
    });
    return fields.every((entry, i) => entry === table.fields[i]) ? table : { ...table, fields };
  });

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
