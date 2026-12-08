import {
  linkNetworks, sourceTableUnit, type CountCondition, type DataSource, type DataSourceField, type KpiDataFieldSource, type KpiPoolConfig,
  type LinkNetwork, type LinkTransfer, type TransferOperatorId, type TransferWeight
} from './types.js';

export const transferGroups = {
  P2L: 'Point to link',
  L2L: 'Link to link',
  L2A: 'Link to area'
} as const;
export type TransferGroup = keyof typeof transferGroups;
type Parameter = 'T' | 'P' | 'S' | 'A' | 'V' | 'W' | 'G';

export type TransferOperator = {
  id: TransferOperatorId;
  group: TransferGroup;
  label: string;
  requiresWeight: boolean;
  parameters: Parameter[];
  optionalParameters?: ['IF'];
};

export const isPointCountOperator = (id?: unknown): id is 'P2L_COUNT' | 'P2L_COUNTBY' =>
  id === 'P2L_COUNT' || id === 'P2L_COUNTBY';

const statistics = {
  SUM: 'Sum',
  COUNT: 'Count',
  COUNTBY: 'Count By',
  AVG: 'Average',
  INVAVG: 'Inverse average',
  MIN: 'Minimum',
  MAX: 'Maximum',
  CAT: 'Dominant category',
  SUMW: 'Weighted sum',
  AVGW: 'Weighted average',
  INVAVGW: 'Weighted inverse average',
  CATW: 'Weighted dominant category'
} as const;

/** Count and Count By append an optional IF condition after their required arguments. */
export const transferOperators: TransferOperator[] = (Object.keys(transferGroups) as TransferGroup[]).flatMap((group) =>
  (Object.entries(statistics) as [keyof typeof statistics, string][]).flatMap(([statistic, label]) => {
    if ((statistic === 'COUNT' || statistic === 'COUNTBY') && group !== 'P2L') return [];
    if (group === 'P2L' && (statistic === 'INVAVG' || statistic === 'INVAVGW')) return [];
    const requiresWeight = statistic.endsWith('W');
    const parameters: Parameter[] = [group === 'L2A' ? 'A' : 'T', group === 'P2L' ? 'P' : 'S', 'V'];
    if (requiresWeight) parameters.push('W');
    if (statistic === 'COUNTBY') parameters.push('G');
    const id = `${group}_${statistic}` as TransferOperatorId;
    return [{ id, group, label, requiresWeight, parameters, ...(isPointCountOperator(id) ? { optionalParameters: ['IF'] as ['IF'] } : {}) }];
  })
);
export const operatorById = new Map(transferOperators.map(operator => [operator.id, operator]));
export const isLinkNetwork = (value: unknown): value is LinkNetwork => linkNetworks.some(network => network === value);
export const isTransferOperatorId = (value: unknown): value is TransferOperatorId => operatorById.has(value as TransferOperatorId);

type ScaleConfig = Pick<KpiPoolConfig, 'spatialScaleDefinitions'>;
export const sourceTransferGroup = (config: ScaleConfig, table?: DataSource): 'L2L' | 'P2L' | undefined => {
  if (table?.spatialUnit === config.spatialScaleDefinitions.link.name) return 'L2L';
  if (table?.spatialUnit === 'Point') return 'P2L';
  return undefined;
};

export const fieldExists = (table: DataSource | undefined, weight: TransferWeight | undefined) =>
  weight?.type === 'dataField' && table?.id === weight.dataSourceId && !!table?.fields.some(field => field.id === weight.fieldId);

export const isCountByDomainField = (field: DataSourceField): boolean =>
  field.dataType === 'enum' || (field.dataType === 'collection' && field.collectionItemType === 'enum');

export function countByDomainFields(table?: DataSource, transfer?: LinkTransfer): DataSourceField[] {
  if (table?.spatialUnit !== 'Point' || transfer?.operator !== 'P2L_COUNTBY' || !Array.isArray(transfer.groupByFieldIds)) return [];
  const fields = new Map(table.fields.filter(isCountByDomainField).map(field => [field.id, field]));
  return [...new Set(transfer.groupByFieldIds)].flatMap(id => fields.get(id) ?? []);
}

export function countConditionIssue({ fields, expression }: CountCondition): string | undefined {
  if (!fields.length || fields.some(field => !field.fieldId.trim())) return 'Choose a field from the point table for each IF condition binding.';
  if (new Set(fields.map(field => field.fieldId)).size !== fields.length) return 'Choose distinct fields for the IF condition.';
  const aliases = fields.map(field => field.latex.trim());
  if (aliases.includes('')) return 'Enter a LaTeX symbol for each IF condition field.';
  if (new Set(aliases).size !== aliases.length) return 'Use a distinct LaTeX symbol for each IF condition field.';
  if (!expression.trim()) return 'Enter the IF condition expression.';
}

export const citationTransferIssue = (config: ScaleConfig, table: DataSource | undefined, transfer: LinkTransfer): string | undefined => {
  const group = sourceTransferGroup(config, table);
  if (!group) return 'Choose a point or link source.';
  if (group === 'L2L' && !table?.linkNetwork) return 'Choose a link network for the source table.';
  if (group === 'L2L' && transfer.targetNetwork === table?.linkNetwork) return 'Choose a different target network.';
  const operator = transfer.operator && operatorById.get(transfer.operator);
  if (!operator || operator.group !== group) return `Choose a ${group} transfer operator.`;
  if (operator.requiresWeight && !fieldExists(table, transfer.weight)) return 'Choose a weight field from the source table.';
  if (operator.id === 'P2L_COUNTBY') {
    const fields = countByDomainFields(table, transfer);
    if (!fields.length || fields.length !== transfer.groupByFieldIds?.length) {
      return 'Choose one or more distinct value-domain fields from the point table for Count By.';
    }
  }
  if (isPointCountOperator(operator.id) && transfer.condition) {
    if (transfer.condition.fields.some(binding => !table?.fields.some(field => field.id === binding.fieldId))) {
      return 'Choose a field from the point table for each IF condition binding.';
    }
    return countConditionIssue(transfer.condition);
  }
};

export const sourceSpatialLabel = (config: ScaleConfig, table?: DataSource, transfer?: LinkTransfer): string => {
  const unit = sourceTableUnit(table);
  const label = sourceTransferGroup(config, table) === 'L2L' && table?.linkNetwork ? `${table.linkNetwork} ${unit}` : unit;
  return transfer && !citationTransferIssue(config, table, transfer)
    ? `${label} conflated to ${transfer.targetNetwork} ${config.spatialScaleDefinitions.link.name}`
    : label;
};

export const sourceTransferIssue = (config: KpiPoolConfig, source: KpiDataFieldSource): string | undefined =>
  source.transfer && citationTransferIssue(config, config.dataSources.find(table => table.id === source.dataSourceId), source.transfer);
