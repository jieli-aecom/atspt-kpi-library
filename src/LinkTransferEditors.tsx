import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Check, ChevronDown, ChevronRight, Plus, Search, X } from 'lucide-react';
import { InlineMath } from 'react-katex';
import { countByLabelLatex } from './countByFormula';
import { latexReplacer } from './globalDefinitions';
import { uniqueTransferLatex } from './sourceTransferSymbols';
import { FloatingOptionList } from './FloatingOptionList';
import { TransferOperatorPicker } from './TransferOperatorPicker';
import { TransferInputPicker } from './TransferInputPicker';
import { areaTransferIssue, countByDomainFields, displayTransferIssue, isCountByDomainField, isPointCountOperator, sourceTransferGroup, sourceTransferIssue, supportsAreaTransfer, transferOperators, type TransferGroup } from './linkTransfers';
import { linkNetworks, type AreaTransfer, type CountCondition, type CountConditionField, type DataSource, type DataSourceField, type KpiDataFieldSource, type KpiMetric, type KpiPoolConfig, type LinkTransfer, type ResultLinkTransfer, type SpatialScaleKey, type TransferWeight } from './types';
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

function TransferFieldPicker<T extends { name: string; detail: string }>({
  label, placeholder, options, keyOf, selectedKeys, selectionLabel, emptyMessage, multiple = false, onPick
}: {
  label: string;
  placeholder: string;
  options: T[];
  keyOf: (option: T) => string;
  selectedKeys: ReadonlySet<string>;
  selectionLabel: string;
  emptyMessage: string;
  multiple?: boolean;
  onPick: (option: T) => void;
}) {
  const inputId = useId();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = open ? options.filter((option) => {
    const searchable = `${option.name} ${option.detail}`.toLowerCase();
    return words.every((word) => searchable.includes(word));
  }) : [];
  const active = Math.min(activeIndex, matches.length - 1);
  const showOptions = () => { setQuery(''); setActiveIndex(0); setOpen(true); };
  const choose = (option: T) => {
    onPick(option);
    if (!multiple) setOpen(false);
  };
  useEffect(() => {
    const list = listRef.current;
    const row = list?.children[active] as HTMLElement | undefined;
    if (!list || !row) return;
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
  }, [active, open, query]);

  return <div className="link-transfer-field link-transfer-field-picker" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
  }}>
    <label htmlFor={inputId}>{label}{multiple && selectedKeys.size > 0 && <span className="grouping-field-count" aria-hidden="true"> · {selectedKeys.size}</span>}</label>
    <div className="source-table-quick-input" ref={anchorRef} title={selectionLabel || undefined}>
      <Search size={12} aria-hidden="true" />
      <input id={inputId} ref={inputRef} role="combobox" autoComplete="off" spellCheck={false} aria-autocomplete="list" aria-expanded={open}
        aria-required="true" aria-invalid={selectedKeys.size === 0} aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined} placeholder={placeholder}
        value={open ? query : selectionLabel}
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
      <button className="link-transfer-field-toggle" type="button" tabIndex={-1}
        aria-label={`Show ${label.toLowerCase()} choices`} aria-haspopup="listbox" aria-expanded={open}
        aria-controls={open ? listId : undefined} onMouseDown={event => event.preventDefault()}
        onClick={() => {
          inputRef.current?.focus({ preventScroll: true });
          if (open) setOpen(false);
          else showOptions();
        }}><ChevronDown size={12} aria-hidden="true" /></button>
    </div>
    {open && <FloatingOptionList id={listId} role="listbox" aria-multiselectable={multiple || undefined} aria-label={label} className="source-table-quick-options"
      anchorRef={anchorRef} listRef={listRef}>
      {matches.map((option, index) => {
        const key = keyOf(option);
        const selected = selectedKeys.has(key);
        return <div key={key} role="option" aria-selected={selected} id={`${listId}-${index}`}
          className={index === active ? 'is-active' : ''} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(option)}>
          {multiple && <span aria-hidden="true" className={`source-field-quick-check${selected ? ' is-selected' : ''}`}>{selected && <Check size={12} />}</span>}
          <span><strong>{option.name}</strong><small>{option.detail}</small></span>
        </div>;
      })}
      {!matches.length && <span className="empty-option" role="status">{options.length ? 'No matches.' : emptyMessage}</span>}
    </FloatingOptionList>}
  </div>;
}

function WeightPicker({ label, placeholder, options, weight, onPick }: {
  label: string; placeholder: string; options: WeightOption[]; weight?: TransferWeight; onPick: (value: TransferWeight) => void;
}) {
  const key = weight && weightKey(weight);
  const selected = options.find(option => weightKey(option.weight) === key);
  return <TransferFieldPicker label={label} placeholder={placeholder} options={options} keyOf={option => weightKey(option.weight)}
    selectedKeys={new Set(selected && key ? [key] : [])} selectionLabel={selected ? `${selected.name} · ${selected.detail}` : ''}
    emptyMessage="No weights available." onPick={option => onPick(option.weight)} />;
}

function CountByFields({ config, table, transfer, onChange }: {
  config: KpiPoolConfig; table: DataSource; transfer: LinkTransfer; onChange: TransferChange;
}) {
  const options = table.fields.filter(isCountByDomainField).map(field => ({
    id: field.id, name: field.name || field.id,
    detail: config.valueEnums.find(domain => domain.id === field.enumId)?.name || 'Custom domain'
  }));
  const selected = countByDomainFields(table, transfer);
  const keys = new Set(selected.map(field => field.id));
  return <TransferFieldPicker multiple label="Group by" placeholder="Search domain fields…" options={options} keyOf={option => option.id}
    selectedKeys={keys} selectionLabel={selected.map(field => field.name || field.id).join(', ')}
    emptyMessage="No domain fields in this point table." onPick={option => {
      const groupByFieldIds = keys.has(option.id) ? [...keys].filter(id => id !== option.id) : [...keys, option.id];
      onChange({ ...transfer, groupByFieldIds });
    }} />;
}

function replaceConditionAlias(expression: string, previous: string, next: string, reserved: Set<string>) {
  if (!previous || reserved.has(previous)) return expression;
  const replacements = new Map([...reserved].map(name => [name, name]));
  replacements.set(previous, next);
  return latexReplacer(replacements)(expression);
}

function PointCountCondition({ table, source, transfer, onChange }: {
  table: DataSource; source: KpiDataFieldSource; transfer: LinkTransfer; onChange: TransferChange;
}) {
  const condition = transfer.condition;
  const fields = condition?.fields ?? [];
  const chosenIds = new Set(fields.map(field => field.fieldId));
  const options = table.fields.map(field => ({ field, name: field.name || field.id, detail: table.name }));
  const aliasRef = useRef<HTMLInputElement | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const focusRow = useRef<number>();
  const [notice, setNotice] = useState('');
  const fieldLatex = (field?: DataSourceField) => field?.preferredLatex.trim() || (field && countByLabelLatex(field.name)) || 'x';
  const update = (next: CountCondition) => onChange({ ...transfer, condition: next });
  const toggle = (enabled: boolean) => {
    setNotice('');
    if (enabled) {
      const field = table.fields.find(entry => entry.id === source.fieldId);
      update({ fields: [{ fieldId: field?.id ?? '', latex: fieldLatex(field) }], expression: '' });
    } else {
      const { condition: removed, ...unfiltered } = transfer;
      onChange(unfiltered);
    }
  };
  const updateField = (index: number, next: CountConditionField, expression = condition!.expression) => {
    update({ fields: fields.map((field, i) => i === index ? next : field), expression });
  };
  const setAlias = (index: number, input: HTMLInputElement, reserved: Set<string>) => {
    const field = fields[index];
    const latex = input.value.trim();
    input.value = latex;
    if (latex === field.latex) return;
    if (latex && reserved.has(latex)) {
      input.value = field.latex;
      setNotice(`The symbol ${latex} already belongs to another condition field.`);
      return;
    }
    const previous = field.latex.trim();
    const expression = replaceConditionAlias(condition!.expression, previous, latex, reserved);
    if (!latex && expression !== condition!.expression) {
      input.value = field.latex;
      setNotice(`The condition uses ${previous}. Enter a new symbol or edit the condition first.`);
      return;
    }
    setNotice(previous && reserved.has(previous) ? 'The previous symbol was shared. Review its uses in the condition.' : '');
    updateField(index, { ...field, latex }, expression);
  };
  useEffect(() => {
    if (focusRow.current === undefined) return;
    const input = editorRef.current?.querySelectorAll<HTMLInputElement>('.condition-binding-row input[role="combobox"]')[focusRow.current];
    (input ?? editorRef.current?.querySelector<HTMLButtonElement>('.condition-add-field'))?.focus({ preventScroll: true });
    focusRow.current = undefined;
  }, [fields.length]);
  // This source popover dismisses on pointerdown, before the browser's usual blur.
  useEffect(() => {
    const commitBeforeDismiss = (event: PointerEvent) => {
      const input = aliasRef.current;
      if (input && input === document.activeElement && input !== event.target) input.blur();
    };
    window.addEventListener('pointerdown', commitBeforeDismiss, true);
    return () => window.removeEventListener('pointerdown', commitBeforeDismiss, true);
  }, []);
  return <div ref={editorRef} className="point-count-condition">
    <label className="point-count-condition-toggle"><input type="checkbox" checked={Boolean(condition)}
      onChange={event => toggle(event.target.checked)} />If</label>
    {condition && <div className="point-count-condition-fields">
      {fields.map((binding, index) => {
        const selected = table.fields.find(field => field.id === binding.fieldId);
        const reserved = new Set(fields.filter((_, i) => i !== index).map(field => field.latex.trim()).filter(Boolean));
        const inUse = replaceConditionAlias(condition.expression, binding.latex.trim(), '', reserved) !== condition.expression;
        const removalHint = `Edit the condition to remove ${binding.latex} before removing this field.`;
        return <div key={index + ':' + binding.fieldId} className="condition-binding-row" role="group" aria-label={`Condition field ${index + 1}`}>
          <TransferFieldPicker label="Condition field" placeholder="Search this point table…"
            options={options.filter(({ field }) => field.id === binding.fieldId || !chosenIds.has(field.id))} keyOf={option => option.field.id}
            selectedKeys={new Set(selected ? [selected.id] : [])} selectionLabel={selected?.name || selected?.id || ''}
            emptyMessage="No fields available." onPick={({ field }) => {
              if (field.id === binding.fieldId || chosenIds.has(field.id)) return;
              const keepAlias = binding.latex.trim() && (condition.expression.trim() || binding.latex !== fieldLatex(selected));
              const latex = keepAlias ? binding.latex : uniqueTransferLatex(fieldLatex(field), reserved);
              setNotice('');
              updateField(index, { fieldId: field.id, latex });
            }} />
          <label className="link-transfer-field"><span>Field LaTeX</span>
            <input key={binding.latex} className="latex-code-editor" spellCheck={false} defaultValue={binding.latex}
              aria-required="true" aria-invalid={!binding.latex.trim() || reserved.has(binding.latex.trim())}
              onFocus={event => { aliasRef.current = event.currentTarget; }}
              onBlur={event => { aliasRef.current = null; setAlias(index, event.currentTarget, reserved); }}
              onKeyDown={event => { if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur(); }} />
          </label>
          <button type="button" className="mini-icon-button condition-remove-field" aria-label={`Remove condition field ${index + 1}`}
            aria-disabled={inUse} aria-description={inUse ? removalHint : undefined}
            title={inUse ? removalHint : 'Remove condition field'} onClick={() => {
              if (inUse) { setNotice(removalHint); return; }
              focusRow.current = Math.max(0, Math.min(index, fields.length - 2));
              setNotice('');
              update({ ...condition, fields: fields.filter((_, i) => i !== index) });
            }}><X size={12} /></button>
        </div>;
      })}
      <button type="button" className="link-transfer-action condition-add-field" aria-label="Add condition field"
        disabled={chosenIds.has('') || table.fields.every(field => chosenIds.has(field.id))} onClick={() => {
          setNotice('');
          focusRow.current = fields.length;
          update({ ...condition, fields: [...fields, { fieldId: '', latex: '' }] });
        }}><Plus size={12} />Add field</button>
      {notice && <span className="link-transfer-issue" role="status">{notice}</span>}
      <label className="link-transfer-field"><span>Condition LaTeX</span>
        <input className="latex-code-editor" spellCheck={false} value={condition.expression}
          placeholder={`${fields[0]?.latex.trim() || 'x'} > 0`} aria-required="true" aria-invalid={!condition.expression.trim()}
          onChange={event => update({ ...condition, expression: event.target.value })} />
      </label>
      {condition.expression.trim() && <span className="point-count-condition-preview" role="math" aria-label={condition.expression}>
        <InlineMath math={condition.expression} errorColor="#b42318" />
      </span>}
    </div>}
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
          onChange={(selection) => {
            const count = isPointCountOperator(selection.operator);
            if (count && transfer.operator === selection.operator) return;
            const condition = count && isPointCountOperator(transfer.operator) ? transfer.condition : undefined;
            onChange({ targetNetwork: target, ...selection, ...(condition ? { condition } : {}) });
          }} weightOptions={() => fieldOptions(config, [table])} />}
        {group === 'P2L' && target && transfer?.operator === 'P2L_COUNTBY' &&
          <CountByFields config={config} table={table} transfer={transfer} onChange={onChange} />}
      </div>
      {group === 'P2L' && target && transfer && isPointCountOperator(transfer.operator) &&
        <PointCountCondition table={table} source={source} transfer={transfer} onChange={onChange} />}
      {issue && <div className="link-transfer-issue" role="status">{issue}</div>}
    </div>}
  </div>;
}

function ResultTransferEditor({ config, kpi, group, target, transfer, issue, onChange, renderInputLatex, children }: {
  config: KpiPoolConfig;
  kpi: KpiMetric;
  group: 'L2L' | 'L2A';
  target: string;
  transfer: AreaTransfer;
  issue?: string;
  onChange: (selection: AreaTransfer) => void;
  renderInputLatex?: (latex: string) => ReactNode;
  children?: ReactNode;
}) {
  const network = kpi.linkNetwork;
  const area = group === 'L2A';
  const title = area ? 'Link-to-area transfer' : 'OSM display transfer';
  const linkLabel = config.spatialScaleDefinitions.link.name;
  return <div className={area ? 'spatial-scale-formula-body link-transfer-area' : 'link-transfer-display'} role="group" aria-label={area ? `${target} link-to-area transfer` : title}>
    <div className="link-transfer-heading">
      {!area && <strong>{title}</strong>}
      <TransferInputPicker config={config} kpi={kpi} inputLatex={transfer.inputLatex} renderInputLatex={renderInputLatex}
        onChange={inputLatex => onChange({ ...transfer, inputLatex })} />
      <span>{network ? `${network} ${linkLabel}` : ''} <ArrowRight size={12} aria-label="to" /> {target}</span>
    </div>
    <div className="link-transfer-controls">
      {network && <OperatorControls key={network} group={group} transfer={transfer}
        onChange={selection => onChange({ ...transfer, weight: undefined, ...selection })}
        weightLabel={area ? 'Aggregation weight' : 'Display weight'}
        weightPlaceholder="Search fields or equation outputs…" weightOptions={() => [
          ...formulaOptions(kpi),
          ...fieldOptions(config, config.dataSources.filter(table => table.linkNetwork === network && sourceTransferGroup(config, table) === 'L2L'))
        ]} />}
    </div>
    {issue && <div className="link-transfer-issue" role="status">{issue}</div>}
    {transfer.operator && !issue ? children : null}
  </div>;
}

export function DisplayTransferEditor({ config, kpi, onChange, renderInputLatex, children }: {
  config: KpiPoolConfig;
  kpi: KpiMetric;
  onChange: (transfer: ResultLinkTransfer | undefined) => void;
  renderInputLatex?: (latex: string) => ReactNode;
  children?: ReactNode;
}) {
  if (!kpi.spatialScales.link.applicable || !kpi.spatialScales.link.isBasicUnit || !kpi.linkNetwork || kpi.linkNetwork === 'OSM') return null;
  return <ResultTransferEditor config={config} kpi={kpi} group="L2L" target={`OSM ${config.spatialScaleDefinitions.link.name}`}
    transfer={kpi.displayTransfer ?? {}} issue={displayTransferIssue(config, kpi)} renderInputLatex={renderInputLatex}
    onChange={(selection) => onChange({ targetNetwork: 'OSM', ...selection })}>{children}</ResultTransferEditor>;
}

export function AreaTransferEditor({ config, kpi, scale, onChange, renderInputLatex, children }: {
  config: KpiPoolConfig;
  kpi: KpiMetric;
  scale: SpatialScaleKey;
  onChange: (transfer: AreaTransfer) => void;
  renderInputLatex?: (latex: string) => ReactNode;
  children?: ReactNode;
}) {
  const transfer = kpi.spatialScales[scale].areaTransfer;
  if (!transfer || !supportsAreaTransfer(kpi, scale)) return null;
  return <ResultTransferEditor config={config} kpi={kpi} group="L2A" target={config.spatialScaleDefinitions[scale].name}
    transfer={transfer} issue={areaTransferIssue(config, kpi, scale)} onChange={onChange} renderInputLatex={renderInputLatex}>{children}</ResultTransferEditor>;
}
