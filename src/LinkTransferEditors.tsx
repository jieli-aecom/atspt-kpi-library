import { useEffect, useId, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronRight, Search, X } from 'lucide-react';
import { FloatingOptionList } from './FloatingOptionList';
import { TransferOperatorPicker } from './TransferOperatorPicker';
import { areaTransferIssue, basicLinkNetworks, displayTransferIssue, resultTransferNetwork, sourceTransferGroup, sourceTransferIssue, supportsAreaTransfer, transferOperators, type TransferGroup } from './linkTransfers';
import { linkNetworks, type AreaTransfer, type DataSource, type KpiDataFieldSource, type KpiMetric, type KpiPoolConfig, type LinkTransfer, type ResultLinkTransfer, type SpatialScaleKey, type TransferWeight } from './types';
import './linkTransferEditors.css';

type WeightOption = { weight: TransferWeight; name: string; detail: string };
type TransferChange = (transfer: LinkTransfer | undefined) => void;

function fieldOptions(config: KpiPoolConfig, tables: DataSource[]): WeightOption[] {
  return tables.flatMap((table) => {
    const group = config.dataSourceGroups.find((group) => group.itemIds.includes(table.id));
    const detail = [group?.name, table.name].filter(Boolean).join(' · ');
    return table.fields.map((field) => ({
      weight: { type: 'dataField' as const, dataSourceId: table.id, fieldId: field.id },
      name: field.name,
      detail
    }));
  });
}

function formulaOptions(kpi: KpiMetric): WeightOption[] {
  const seen = new Set<string>();
  return kpi.description.formulas.flatMap((group) => group.items.flatMap((item) => {
    const expression = item.leftExpression.trim();
    if (!expression || seen.has(expression)) return [];
    seen.add(expression);
    return [{
      weight: { type: 'equation' as const, leftExpression: expression },
      name: expression,
      detail: ['Equation', group.name, item.tag].filter(Boolean).join(' · ')
    }];
  }));
}

const weightKey = (weight: TransferWeight) => JSON.stringify(weight.type === 'dataField'
  ? [weight.type, weight.dataSourceId, weight.fieldId]
  : [weight.type, weight.leftExpression]);

function WeightPicker({ label, placeholder, options, weight, onPick }: {
  label: string;
  placeholder: string;
  options: WeightOption[];
  weight?: TransferWeight;
  onPick: (value: TransferWeight) => void;
}) {
  const inputId = useId();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const selectedKey = weight && weightKey(weight);
  const selected = options.find((option) => weightKey(option.weight) === selectedKey);
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = open ? options.filter((option) => {
    const searchable = `${option.name} ${option.detail}`.toLowerCase();
    return words.every((word) => searchable.includes(word));
  }) : [];
  const active = Math.min(activeIndex, matches.length - 1);
  const showOptions = () => { setQuery(''); setActiveIndex(0); setOpen(true); };
  const choose = (option: WeightOption) => { onPick(option.weight); setOpen(false); };
  useEffect(() => {
    const list = listRef.current;
    const row = list?.children[active] as HTMLElement | undefined;
    if (!list || !row) return;
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
  }, [active, open, query]);

  return <div className="link-transfer-field link-transfer-weight" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
  }}>
    <label htmlFor={inputId}>{label}</label>
    <div className="source-table-quick-input" ref={anchorRef} title={selected ? `${selected.name} · ${selected.detail}` : undefined}>
      <Search size={12} aria-hidden="true" />
      <input id={inputId} ref={inputRef} role="combobox" autoComplete="off" spellCheck={false} aria-autocomplete="list" aria-expanded={open}
        aria-required="true" aria-invalid={!selected} aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined} placeholder={placeholder}
        value={open ? query : selected ? `${selected.name} · ${selected.detail}` : ''}
        onFocus={showOptions} onClick={() => { if (!open) showOptions(); }}
        onChange={(event) => { setQuery(event.target.value); setActiveIndex(0); setOpen(true); }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); }
          else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (!open) showOptions();
            else setActiveIndex(Math.max(0, Math.min(matches.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1))));
          } else if (event.key === 'Enter' && open) {
            event.preventDefault(); event.stopPropagation();
            if (matches[active]) choose(matches[active]);
          }
        }} />
      <button className="link-transfer-weight-toggle" type="button" tabIndex={-1}
        aria-label={`Show ${label.toLowerCase()} choices`} aria-haspopup="listbox" aria-expanded={open}
        aria-controls={open ? listId : undefined} onMouseDown={event => event.preventDefault()}
        onClick={() => {
          inputRef.current?.focus({ preventScroll: true });
          if (open) setOpen(false);
          else showOptions();
        }}><ChevronDown size={12} aria-hidden="true" /></button>
    </div>
    {open && <FloatingOptionList id={listId} role="listbox" aria-label={label} className="source-table-quick-options"
      anchorRef={anchorRef} listRef={listRef}>
      {matches.map((option, index) => {
        const key = weightKey(option.weight);
        return <div key={key} role="option" aria-selected={selectedKey === key} id={`${listId}-${index}`}
          className={index === active ? 'is-active' : ''} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(option)}>
          <span><strong>{option.name}</strong><small>{option.detail}</small></span>
        </div>;
      })}
      {!matches.length && <span className="empty-option" role="status">{options.length ? 'No matches.' : 'No weights available.'}</span>}
    </FloatingOptionList>}
  </div>;
}

type OperatorSelection = Pick<LinkTransfer, 'operator' | 'weight'>;

function OperatorControls({ group, transfer, onChange, weightOptions, weightLabel = 'Weight field', weightPlaceholder = 'Search fields in this table…' }: {
  group: TransferGroup;
  transfer: OperatorSelection;
  onChange: (selection: OperatorSelection) => void;
  weightOptions: () => WeightOption[];
  weightLabel?: string;
  weightPlaceholder?: string;
}) {
  const selected = transferOperators.find((entry) => entry.group === group && entry.id === transfer.operator);
  return <>
    <TransferOperatorPicker group={group} value={selected?.id} onChange={(operator) => {
      onChange({ operator: operator.id,
        ...(operator.requiresWeight && transfer.weight ? { weight: transfer.weight } : {}) });
    }} />
    {selected?.requiresWeight && <WeightPicker
      label={weightLabel}
      placeholder={weightPlaceholder}
      options={weightOptions()} weight={transfer.weight} onPick={(weight) => onChange({ operator: selected.id, weight })} />}
  </>;
}

export function SourceTransferEditor({ config, source, onChange }: {
  config: KpiPoolConfig;
  source: KpiDataFieldSource;
  onChange: TransferChange;
}) {
  const table = config.dataSources.find((entry) => entry.id === source.dataSourceId);
  const transfer = source.transfer;
  const issue = transfer && sourceTransferIssue(config, source);
  const [expanded, setExpanded] = useState(Boolean(issue));
  const panelId = useId();
  if (!table) return null;
  const group = sourceTransferGroup(config, table);
  if (!group || (group === 'L2L' && !table.linkNetwork)) return null;
  const targetOptions = linkNetworks.filter((network) => group !== 'L2L' || network !== table.linkNetwork);
  const target = targetOptions.find((entry) => entry === transfer?.targetNetwork);
  const toggleLabel = !transfer ? 'Conflate source…' : issue ? 'Complete source transfer' : `Transfer · ${transfer.operator}`;
  return <div className="link-transfer-source" onClick={(event) => event.stopPropagation()}>
    <div className="link-transfer-bar">
      <button type="button" aria-expanded={expanded} aria-controls={panelId}
        className={`link-transfer-action${issue ? ' is-incomplete' : ''}`} onClick={() => setExpanded(!expanded)}>
        {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}{toggleLabel}
      </button>
      {expanded && transfer && <button type="button" className="link-transfer-action link-transfer-remove" aria-label="Remove source transfer"
        onClick={() => { onChange(undefined); setExpanded(false); }}><X size={11} />Remove</button>}
    </div>
    {expanded && <div id={panelId} className="link-transfer-body">
      <div className="link-transfer-controls">
        <label className="link-transfer-field link-transfer-target">
          <span>Target network</span>
          <select value={target ?? ''} onChange={(event) => {
            const targetNetwork = targetOptions.find((network) => network === event.target.value);
            if (targetNetwork) onChange({ ...transfer, targetNetwork });
          }}>
            <option value="" disabled>Choose network…</option>
            {targetOptions.map((network) => <option key={network} value={network}>{network} Link</option>)}
          </select>
        </label>
        {target && transfer && <OperatorControls group={group} transfer={transfer}
          onChange={(selection) => onChange({ targetNetwork: target, ...selection })} weightOptions={() => fieldOptions(config, [table])} />}
      </div>
      {issue && <div className="link-transfer-issue" role="status">{issue}</div>}
    </div>}
  </div>;
}

function ResultTransferEditor({ config, kpi, group, target, transfer, issue, onChange }: {
  config: KpiPoolConfig;
  kpi: KpiMetric;
  group: 'L2L' | 'L2A';
  target: string;
  transfer: AreaTransfer;
  issue?: string;
  onChange: (selection: AreaTransfer) => void;
}) {
  const networks = basicLinkNetworks(kpi);
  const network = resultTransferNetwork(kpi, transfer);
  const area = group === 'L2A';
  const title = area ? 'Link-to-area transfer' : 'OSM display transfer';
  const linkLabel = config.spatialScaleDefinitions.link.name;
  return <div className={area ? 'spatial-scale-formula-body link-transfer-area' : 'link-transfer-display'} role="group" aria-label={area ? `${target} link-to-area transfer` : title}>
    <div className="link-transfer-heading">
      {!area && <strong>{title}</strong>}
      <span>Calculated KPI{network ? ` on ${network} ${linkLabel}` : ''} <ArrowRight size={12} aria-label="to" /> {target}</span>
    </div>
    <div className="link-transfer-controls">
      {networks.length > 1 && <label className="link-transfer-field link-transfer-target">
        <span>Source network</span>
        <select required aria-invalid={!network} value={network ?? ''} onChange={event => {
          const sourceNetwork = networks.find(entry => entry === event.target.value);
          if (!sourceNetwork || sourceNetwork === network) return;
          const operator = transferOperators.find(entry => entry.id === transfer.operator && entry.group === group);
          onChange({ sourceNetwork, ...(operator ? { operator: operator.id } : {}) });
        }}>
          <option value="" disabled>Choose network…</option>
          {networks.map(entry => <option key={entry} value={entry}>{entry} {linkLabel}</option>)}
        </select>
      </label>}
      {network && <OperatorControls key={network} group={group} transfer={transfer}
        onChange={selection => onChange({ ...selection, ...(networks.length > 1 || transfer.sourceNetwork ? { sourceNetwork: network } : {}) })}
        weightLabel={area ? 'Aggregation weight' : 'Display weight'}
        weightPlaceholder="Search fields or equation outputs…" weightOptions={() => [
          ...formulaOptions(kpi),
          ...fieldOptions(config, config.dataSources.filter(table => table.linkNetwork === network && sourceTransferGroup(config, table) === 'L2L'))
        ]} />}
    </div>
    {issue && <div className="link-transfer-issue" role="status">{issue}</div>}
  </div>;
}

export function DisplayTransferEditor({ config, kpi, onChange }: {
  config: KpiPoolConfig;
  kpi: KpiMetric;
  onChange: (transfer: ResultLinkTransfer | undefined) => void;
}) {
  const networks = basicLinkNetworks(kpi);
  if (!kpi.spatialScales.link.applicable || !kpi.spatialScales.link.isBasicUnit || !networks.length || networks.includes('OSM')) return null;
  return <ResultTransferEditor config={config} kpi={kpi} group="L2L" target={`OSM ${config.spatialScaleDefinitions.link.name}`}
    transfer={kpi.displayTransfer ?? {}} issue={displayTransferIssue(config, kpi)}
    onChange={(selection) => onChange({ targetNetwork: 'OSM', ...selection })} />;
}

export function AreaTransferEditor({ config, kpi, scale, onChange }: {
  config: KpiPoolConfig;
  kpi: KpiMetric;
  scale: SpatialScaleKey;
  onChange: (transfer: AreaTransfer) => void;
}) {
  const transfer = kpi.spatialScales[scale].areaTransfer;
  if (!transfer || !supportsAreaTransfer(kpi, scale)) return null;
  return <ResultTransferEditor config={config} kpi={kpi} group="L2A" target={config.spatialScaleDefinitions[scale].name}
    transfer={transfer} issue={areaTransferIssue(config, kpi, scale)} onChange={onChange} />;
}
