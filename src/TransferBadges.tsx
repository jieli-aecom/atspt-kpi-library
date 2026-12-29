import { transferGroups, type TransferGroup, type TransferOperator } from './sourceLinkTransfers';
import type { LinkNetwork } from './types';

export function NetworkBadge({ network, svg = false }: { network: LinkNetwork; svg?: boolean }) {
  const Tag = svg ? 'tspan' : 'span';
  return <Tag className="network-badge" data-network={network}>{network}</Tag>;
}

export function TransferTypeBadge({ group }: { group: TransferGroup }) {
  return <span className="transfer-type-badge" data-transfer-type={group} title={transferGroups[group]}>{group}</span>;
}

export const operatorDescriptions: Partial<Record<TransferOperator['label'], string>> = {
  Quantity: 'Sum', Quality: 'Arithmetic mean', Rate: 'Harmonic mean of nonnegative values', Category: 'Mode',
  Count: 'Sum of record shares, possibly fractional'
};

const symbols: Record<TransferOperator['label'], string> = {
  Quantity: 'Σ', Quality: 'μ', Rate: 'H', Category: '≡', Minimum: '↓', Maximum: '↑', Count: '#'
};

export function OperatorBadge({ label }: { label: TransferOperator['label'] }) {
  return <span className="operator-badge" title={operatorDescriptions[label]}>
    <span aria-hidden="true" data-symbol={symbols[label]} />{label}
  </span>;
}

export function TransferBadges({ operator }: { operator: TransferOperator }) {
  return <span className="transfer-badges" title={operator.id}>
    <TransferTypeBadge group={operator.group} /> <OperatorBadge label={operator.label} />
  </span>;
}
