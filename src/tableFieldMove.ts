import { sourceTableUnit } from './types.js';
import type { KpiPoolConfig, KpiSourceItem } from './types.js';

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

/** A source-transfer weight must stay in the value's table. */
export function separatedTransferWeightCount(config: KpiPoolConfig, tableId: string, fieldId: string): number {
  return config.kpis.reduce((count, kpi) => count + kpi.sources.filter((source) => {
    if (source.type !== 'dataField' || source.dataSourceId !== tableId) return false;
    const weight = source.transfer?.weight;
    return weight?.type === 'dataField' && weight.dataSourceId === tableId && weight.fieldId !== source.fieldId &&
      (weight.fieldId === fieldId || source.fieldId === fieldId);
  }).length, 0);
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
    const transfer = item.transfer;
    const weight = transfer?.weight;
    if (!transfer || weight?.type !== 'dataField') return next;
    const nextWeight = isMoved(weight) ? { ...weight, dataSourceId: target.id } : weight;
    if (next === item && nextWeight === weight) return item;
    if (next.dataSourceId !== nextWeight.dataSourceId) {
      // An input transfer can only weight by fields in its value table.
      const { weight: removed, ...withoutWeight } = transfer;
      return { ...next, transfer: withoutWeight };
    }
    return nextWeight === weight ? next : { ...next, transfer: { ...transfer, weight: nextWeight } };
  };

  const kpis = config.kpis.map((kpi) => {
    const sources = kpi.sources.map(moveSource);
    const display = kpi.displayTransfer;
    const weight = display?.weight;
    const displayTransfer = display && weight?.type === 'dataField' && isMoved(weight)
      ? { ...display, weight: { ...weight, dataSourceId: target.id } } : display;
    if (displayTransfer === display && sources.every((item, index) => item === kpi.sources[index])) return kpi;
    return { ...kpi, sources, ...(displayTransfer ? { displayTransfer } : {}) };
  });

  return { config: { ...config, dataSources, kpis }, moved: true };
};
