import {
  linkNetworks, sourceTableUnit, type DataSource, type KpiDataFieldSource, type KpiPoolConfig,
  type LinkNetwork, type LinkTransfer, type SpatialScaleKey, type TransferField, type TransferFilter, type TransferOperatorId, type TransferSelection
} from './types.js';

export const transferGroups = {
  P2L: 'Point to line',
  L2L: 'Line to line',
  L2Z: 'Line to zone'
} as const;
export type TransferGroup = keyof typeof transferGroups;
const statistics = {
  QUANTITY: 'Quantity', QUALITY: 'Quality', RATE: 'Rate', CATEGORY: 'Category',
  MINIMUM: 'Minimum', MAXIMUM: 'Maximum', COUNT: 'Count'
} as const;
export type TransferLengthFlags = { value_length_prop?: boolean; weight_length_prop?: boolean };
export type TransferOperator = {
  id: TransferOperatorId;
  group: TransferGroup;
  label: typeof statistics[keyof typeof statistics];
  numericSource: boolean;
  parameters: string[];
  optionalParameters: ('weight' | 'target_weights' | 'filter' | 'by' | keyof TransferLengthFlags)[];
  lengthDefaults: TransferLengthFlags;
};

export const transferOperators: TransferOperator[] = (Object.keys(transferGroups) as TransferGroup[]).flatMap(group =>
  Object.entries(statistics).filter(([stat]) => group !== 'P2L' || stat !== 'RATE').map(([stat, label]): TransferOperator => {
    const optionalParameters: TransferOperator['optionalParameters'] = label === 'Quantity' || label === 'Count' ? ['weight', 'target_weights', 'filter', 'by']
      : label === 'Minimum' || label === 'Maximum' ? ['filter', 'by'] : ['weight', 'filter', 'by'];
    const lengthDefaults: TransferLengthFlags = {};
    if (group === 'L2L' && (label === 'Quantity' || label === 'Quality')) {
      lengthDefaults.value_length_prop = label === 'Quantity';
      optionalParameters.push('value_length_prop');
    }
    if (group !== 'P2L' && (label === 'Quality' || label === 'Rate' || label === 'Category')) {
      lengthDefaults.weight_length_prop = false;
      optionalParameters.push('weight_length_prop');
    }
    return {
      id: `${group}_${stat}` as TransferOperatorId, group, label,
      numericSource: label !== 'Category' && label !== 'Count',
      parameters: ['target_layer', 'source_layer', 'source'], optionalParameters, lengthDefaults
    };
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

export const fieldKey = (ref: TransferField) => JSON.stringify([ref.dataSourceId, ref.fieldId]);

export type WeightLayer = { unit: string; network?: LinkNetwork };
type WeightConfig = Pick<KpiPoolConfig, 'spatialScaleDefinitions' | 'dataSources'>;

/** Contribution weights use the source geography. Share weights use the destination. */
export function transferWeightLayers(config: ScaleConfig, source: DataSource | LinkNetwork | undefined, target: LinkNetwork | SpatialScaleKey | undefined) {
  const link = (network?: LinkNetwork): WeightLayer => ({ unit: network ? config.spatialScaleDefinitions.link.name : '', network });
  return {
    contribution: typeof source === 'object' ? sourceSpatialUnit(config, source) : link(source),
    share: isLinkNetwork(target) ? link(target) : { unit: target ? config.spatialScaleDefinitions[target].name : '' }
  };
}

export const matchesWeightLayer = (table: DataSource, layer: WeightLayer) =>
  !!layer.unit && sourceTableUnit(table) === layer.unit && table.linkNetwork === layer.network;

export function isWeightField(config: WeightConfig, layer: WeightLayer, ref: TransferField) {
  const table = config.dataSources.find(table => table.id === ref.dataSourceId);
  return !!table && matchesWeightLayer(table, layer) && table.fields.some(field => field.id === ref.fieldId && field.dataType === 'number');
}

// Filter aliases refer to upload fields. Skip literals during validation and renaming.
export function mapFilterIdentifiers(expression: string, replace: (identifier: string, offset: number) => string) {
  return expression.replace(/'(?:''|[^'])*'|"(?:""|[^"])*"|\b[a-z_]\w*\b/gi,
    (token, offset) => /^['"]/.test(token) ? token : replace(token, offset));
}

export function transferFilterIssue({ fields, expression, syntax }: TransferFilter): string | undefined {
  if (!fields.length || fields.some(({ field }) => !field.fieldId.trim() || !field.dataSourceId.trim())) return 'Choose a source field for each filter binding.';
  if (new Set(fields.map(({ field }) => fieldKey(field))).size !== fields.length) return 'Choose distinct fields for the filter.';
  const aliases = fields.map(field => field.alias.trim());
  if (aliases.includes('')) return 'Enter an alias for each filter field.';
  if (syntax === 'sql' && aliases.some(alias => !/^[a-z_]\w*$/i.test(alias))) return 'Use letters, digits and underscores for filter aliases. Start with a letter or underscore.';
  if (new Set(aliases.map(alias => syntax === 'sql' ? alias.toLowerCase() : alias)).size !== aliases.length) return 'Use a distinct alias for each filter field.';
  if (!expression.trim()) return 'Enter the filter expression.';
  if (syntax === 'sql') {
    const names = new Set(aliases.map(alias => alias.toLowerCase()));
    let hasBinding = false;
    mapFilterIdentifiers(expression, token => {
      if (names.has(token.toLowerCase())) hasBinding = true;
      return token;
    });
    if (!hasBinding) return 'Use a selected field alias in the filter expression.';
  }
}

export function transferOptionsIssue(
  config: WeightConfig, operator: TransferOperator, transfer: TransferSelection,
  layers: ReturnType<typeof transferWeightLayers>, citation?: DataSource,
  equationExists?: (name: string) => boolean
): string | undefined {
  const { weight, targetWeights, by, filter } = transfer;
  const field = (ref: TransferField) => config.dataSources.find(t => t.id === ref.dataSourceId &&
    (citation ? t.id === citation.id : matchesWeightLayer(t, layers.contribution)))?.fields.find(f => f.id === ref.fieldId);
  if (weight !== undefined) {
    if (!operator.optionalParameters.includes('weight')) return 'This operator does not take a weight.';
    if (!weight || !(weight.type === 'equation' ? equationExists?.(weight.leftExpression) : isWeightField(config, layers.contribution, weight))) {
      return equationExists ? 'Choose a numeric contribution weight from the basic link network or a KPI equation.'
        : 'Choose a numeric contribution weight from a table matching the source unit and network.';
    }
  }
  if (targetWeights !== undefined && (!operator.optionalParameters.includes('target_weights') || !targetWeights ||
    !isWeightField(config, layers.share, targetWeights))) {
    return 'Choose a positive numeric share weight from the target layer.';
  }
  if (filter) {
    if (filter.fields.some(binding => !field(binding.field))) return 'Choose a source field for each filter binding.';
    const issue = transferFilterIssue(filter);
    if (issue) return issue;
  }
  if (by && by.length > 1) return 'This transfer has multiple grouping fields. Choose one domain field for By.';
  if (by && (by.length !== 1 || field(by[0])?.dataType !== 'enum')) return 'Choose one domain field from the source layer for By.';
}

export const citationTransferIssue = (config: Pick<KpiPoolConfig, 'spatialScaleDefinitions' | 'dataSources'>, table: DataSource | undefined, transfer: LinkTransfer, fieldId?: string): string | undefined => {
  const group = sourceTransferGroup(config, table);
  if (!table || !group) return 'Choose a point or link source.';
  if (group === 'L2L' && !table.linkNetwork) return 'Choose a link network for the source table.';
  if (group === 'L2L' && transfer.targetNetwork === table.linkNetwork) return 'Choose a different target network.';
  const operator = transfer.operator && operatorById.get(transfer.operator);
  if (!operator || operator.group !== group) return `Choose a ${group} transfer operator.`;
  if (fieldId && operator.numericSource && table.fields.find(field => field.id === fieldId)?.dataType !== 'number') {
    return `${operator.label} requires a numeric source. Choose Category or Count for this field.`;
  }
  return transferOptionsIssue(config, operator, transfer, transferWeightLayers(config, table, transfer.targetNetwork), table);
};

export const sourceSpatialUnit = (config: ScaleConfig, table?: DataSource) => ({
  unit: sourceTableUnit(table),
  network: sourceTransferGroup(config, table) === 'L2L' ? table?.linkNetwork : undefined
});

export const sourceSpatialLabel = (config: KpiPoolConfig, table?: DataSource, transfer?: LinkTransfer, fieldId?: string): string => {
  const { unit, network } = sourceSpatialUnit(config, table);
  const label = network ? `${network} ${unit}` : unit;
  return transfer && !citationTransferIssue(config, table, transfer, fieldId)
    ? `${label} conflated to ${transfer.targetNetwork} ${config.spatialScaleDefinitions.link.name}`
    : label;
};

export const sourceTransferIssue = (config: KpiPoolConfig, source: KpiDataFieldSource): string | undefined =>
  source.transfer && citationTransferIssue(config, config.dataSources.find(table => table.id === source.dataSourceId), source.transfer, source.fieldId);
