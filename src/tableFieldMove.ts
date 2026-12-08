import { sourceTableUnit, spatialScaleKeys, type KpiPoolConfig, type KpiSourceItem, type TransferWeight } from './types.js';
import { isPointCountOperator } from './sourceLinkTransfers.js';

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
  let countBy = 0;
  let conditions = 0;
  for (const kpi of config.kpis) {
    for (const source of kpi.sources) {
      if (source.type !== 'dataField' || source.dataSourceId !== tableId) continue;
      const transfer = source.transfer;
      const weight = transfer?.weight;
      if (weight?.type === 'dataField' && weight.dataSourceId === tableId && !staysWithCitation(weight.fieldId, source.fieldId, fieldId)) weights++;
      if (transfer?.operator === 'P2L_COUNTBY' && transfer.groupByFieldIds?.some(id => !staysWithCitation(id, source.fieldId, fieldId))) countBy++;
      if (isPointCountOperator(transfer?.operator) && transfer?.condition?.fields.some(binding =>
        binding.fieldId && !staysWithCitation(binding.fieldId, source.fieldId, fieldId))) conditions++;
    }
  }
  return { weights, countBy, conditions };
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

  const moveSource = (item: KpiSourceItem): KpiSourceItem => {
    if (item.type !== 'dataField') return item;
    const next = isMoved(item) ? { ...item, dataSourceId: target.id } : item;
    let transfer = item.transfer;
    if (!transfer) return next;
    if (transfer.operator === 'P2L_COUNTBY' && transfer.groupByFieldIds && item.dataSourceId === source.id) {
      const retained = transfer.groupByFieldIds.filter(id => staysWithCitation(id, item.fieldId, field.id));
      if (retained.length !== transfer.groupByFieldIds.length) transfer = { ...transfer, groupByFieldIds: retained };
    }
    const condition = transfer.condition;
    if (condition && isPointCountOperator(transfer.operator)) {
      // A dangling reference at the destination must not acquire the incoming field by coincidence.
      const invalidated = (binding: { fieldId: string }) => binding.fieldId && (
        (item.dataSourceId === source.id && !staysWithCitation(binding.fieldId, item.fieldId, field.id)) ||
        (item.dataSourceId === target.id && binding.fieldId === field.id)
      );
      if (condition.fields.some(invalidated)) {
        const fields = condition.fields.map(binding => invalidated(binding) ? { ...binding, fieldId: '' } : binding);
        transfer = { ...transfer, condition: { ...condition, fields } };
      }
    }
    const weight = transfer.weight;
    if (weight?.type === 'dataField' && (next !== item || isMoved(weight))) {
      const nextWeight = isMoved(weight) ? { ...weight, dataSourceId: target.id } : weight;
      if (next.dataSourceId !== nextWeight.dataSourceId) {
        // An input transfer can only weight by fields in its value table.
        const { weight: removed, ...withoutWeight } = transfer;
        transfer = withoutWeight;
      } else if (nextWeight !== weight) transfer = { ...transfer, weight: nextWeight };
    }
    return transfer === item.transfer ? next : { ...next, transfer };
  };

  const moveResultWeight = <T extends { weight?: TransferWeight }>(transfer: T | undefined): T | undefined => {
    const weight = transfer?.weight;
    return transfer && weight?.type === 'dataField' && isMoved(weight)
      ? { ...transfer, weight: { ...weight, dataSourceId: target.id } } : transfer;
  };
  const kpis = config.kpis.map((kpi) => {
    const sources = kpi.sources.map(moveSource);
    const displayTransfer = moveResultWeight(kpi.displayTransfer);
    let spatialScales = kpi.spatialScales;
    for (const key of spatialScaleKeys) {
      const scale = kpi.spatialScales?.[key];
      if (!scale?.areaTransfer) continue;
      const areaTransfer = moveResultWeight(scale.areaTransfer);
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
