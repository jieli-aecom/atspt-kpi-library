import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, ChevronDown, ChevronRight, Filter, Layers, Plus, Search, X } from 'lucide-react';
import { renderFormulaMarkup } from './formulaHtml';
import { decorateFilterLatex, transferFilterParts, type FilterPart } from './transferFilterHighlight';
import { groupLabelLatex } from './transferGrouping';
import { latexReplacer } from './globalDefinitions';
import { uniqueTransferLatex } from './sourceTransferSymbols';
import { FloatingOptionList } from './FloatingOptionList';
import { NetworkBadge, TransferBadges } from './TransferBadges';
import { TransferOperatorPicker } from './TransferOperatorPicker';
import { TransferInputPicker } from './TransferInputPicker';
import {
  areaTransferIssue, displayTransferIssue, fieldKey, l3Targets, lengthFlagLabels, mapFilterIdentifiers, matchesPointHint, matchesWeightLayer,
  pointHintDefinitions, requiresDefaultSharing, sourceTransferGroup,
  sourceTransferIssue, supportsAreaTransfer, transferLengthSummary, transferOperators, transferWeightLayers,
  type TransferGroup, type TransferOperator, type WeightLayer
} from './linkTransfers';
import { linkNetworks, targetZoneTypes, type AreaTransfer, type TransferFilter, type TransferFilterField, type TransferSelection, type TransferField, type DataSource, type DataSourceField, type KpiDataFieldSource, type KpiMetric, type KpiPoolConfig, type LinkTransfer, type PointHintKey, type ResultLinkTransfer, type SpatialScaleKey, type TransferWeight } from './types';
import './linkTransferEditors.css';

type WeightOption = { weight: TransferWeight; name: string; detail: string };
type TransferChange = (transfer: LinkTransfer | undefined) => void;

function fieldOptions(config: KpiPoolConfig, layer: WeightLayer): WeightOption[] {
  return config.dataSources.filter(table => matchesWeightLayer(table, layer)).flatMap((table) => {
    const group = config.dataSourceGroups.find((group) => group.itemIds.includes(table.id));
    const detail = [group?.name, table.name].filter(Boolean).join(' · ');
    return table.fields.filter(field => field.dataType === 'number').map((field) => ({
      weight: { type: 'dataField' as const, dataSourceId: table.id, fieldId: field.id },
      name: field.name.trim() || field.id,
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
  label, placeholder, options, keyOf, selectedKeys, selectionLabel, emptyMessage, onPick, grouping, description, labelExtra
}: {
  label: string;
  labelExtra?: ReactNode;
  grouping?: boolean;
  description?: string;
  placeholder: string;
  options: T[];
  keyOf: (option: T) => string;
  selectedKeys: ReadonlySet<string>;
  selectionLabel: string;
  emptyMessage: string;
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
    setOpen(false);
  };
  useEffect(() => {
    const list = listRef.current;
    const row = list?.children[active] as HTMLElement | undefined;
    if (!list || !row) return;
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
  }, [active, open, query]);

  return <div className="link-transfer-field link-transfer-field-picker" data-option={grouping ? 'by' : undefined} onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
  }}>
    {labelExtra ? <div className="transfer-weight-heading"><label htmlFor={inputId}>{label}</label>{labelExtra}</div>
      : <label htmlFor={inputId}>{grouping && <Layers size={11} aria-hidden="true" />}{label}</label>}
    <div className="source-table-quick-input" ref={anchorRef} title={selectionLabel || undefined}>
      <Search size={12} aria-hidden="true" />
      <input id={inputId} ref={inputRef} role="combobox" autoComplete="off" spellCheck={false} aria-autocomplete="list" aria-expanded={open}
        aria-describedby={description ? `${inputId}-description` : undefined}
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
    {description && <small className="transfer-by-domain" id={`${inputId}-description`}>{description}</small>}
    {open && <FloatingOptionList id={listId} role="listbox" aria-label={label} className="source-table-quick-options"
      anchorRef={anchorRef} listRef={listRef}>
      {matches.map((option, index) => {
        const key = keyOf(option);
        const selected = selectedKeys.has(key);
        return <div key={key} role="option" aria-selected={selected} id={`${listId}-${index}`}
          className={index === active ? 'is-active' : ''} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(option)}>
          <span><strong>{option.name}</strong><small>{option.detail}</small></span>
        </div>;
      })}
      {!matches.length && <span className="empty-option" role="status">{options.length ? 'No matches.' : emptyMessage}</span>}
    </FloatingOptionList>}
  </div>;
}

function WeightPicker({ label, layer, options, equations, weight, onPick }: {
  label: string; layer: WeightLayer; options: WeightOption[]; equations?: WeightOption[];
  weight?: TransferWeight; onPick: (value: TransferWeight | null) => void;
}) {
  const [useEquation, setUseEquation] = useState(false);
  const equation = weight ? weight.type === 'equation' : useEquation && !!equations?.length;
  const choices = equation ? equations ?? [] : options;
  const unit = [layer.network, layer.unit].filter(Boolean).join(' ');
  const emptyMessage = equation ? 'No equation outputs available.' : `No numeric fields on ${unit} tables.`;
  const placeholder = equation ? 'Search equation outputs…' : `Search ${unit} fields…`;
  const key = weight && weightKey(weight);
  const selected = choices.find(option => weightKey(option.weight) === key);
  return <TransferFieldPicker label={label} labelExtra={<>
    <span>{layer.network && <NetworkBadge network={layer.network} />} {layer.unit}</span>
    {!!equations?.length && <select aria-label="Contribution weight type" value={equation ? 'equation' : 'field'}
      onChange={event => {
        setUseEquation(event.currentTarget.value === 'equation');
        if (weight) onPick(null);
      }}>
      <option value="field">Field</option>
      <option value="equation">Equation</option>
    </select>}
  </>} placeholder={choices.length ? placeholder : emptyMessage}
    options={choices} keyOf={option => weightKey(option.weight)}
    selectedKeys={new Set(selected && key ? [key] : [])} selectionLabel={selected ? `${selected.name} · ${selected.detail}` : ''}
    emptyMessage={emptyMessage} onPick={option => onPick(option.weight)} />;
}

type FieldOption = { field: DataSourceField; ref: TransferField; name: string; detail: string };
function fieldChoices(tables: DataSource[]): FieldOption[] {
  return tables.flatMap(table => table.fields.map(field => ({
    field, name: field.name || field.id, detail: table.name,
    ref: { type: 'dataField' as const, dataSourceId: table.id, fieldId: field.id }
  })));
}

function ByPicker({ config, tables, by, onPick }: {
  config: KpiPoolConfig; tables: DataSource[]; by: TransferField[]; onPick: (field: TransferField) => void;
}) {
  const domainLabel = (field: DataSourceField) => {
    if (field.dataType !== 'enum' && field.collectionItemType !== 'enum') return '';
    if (!field.enumId) return 'Custom domain';
    const domain = config.valueEnums.find(entry => entry.id === field.enumId);
    return domain ? `Domain · ${domain.name.trim() || 'Untitled domain'}` : 'Missing domain';
  };
  const fields = fieldChoices(tables);
  const options = fields.filter(choice => choice.field.dataType === 'enum').map(choice => ({
    ...choice, detail: `${choice.detail} · ${domainLabel(choice.field)}`
  }));
  const selected = by.map(ref => fields.find(option => fieldKey(option.ref) === fieldKey(ref)));
  const names = selected.map(choice => {
    if (!choice) return 'Missing field';
    return tables.length > 1 ? `${choice.name} · ${choice.detail}` : choice.name;
  });
  const domains = selected.map(choice => choice && domainLabel(choice.field)).filter(Boolean);
  return <TransferFieldPicker grouping label="By" placeholder="Search domain fields…" options={options}
    keyOf={choice => fieldKey(choice.ref)} selectedKeys={new Set(by.map(fieldKey))}
    selectionLabel={names.join(', ')} description={domains.join(', ')}
    emptyMessage="No domain fields on this source layer." onPick={choice => onPick(choice.ref)} />;
}

const blankField = (): TransferField => ({ type: 'dataField', dataSourceId: '', fieldId: '' });
const sqlAlias = (field?: DataSourceField) => field?.name.trim().replace(/\W+/g, '_').replace(/^(?=\d)/, '_') || 'x';

function HighlightedFilterText({ parts }: { parts: FilterPart[] }) {
  return <>{parts.map(({ text, kind }, index) => kind
    ? <span key={index} className={`formula-${kind}-token`}>{text}</span> : text)}</>;
}

export function TransferFilterPreview({ filter, parts }: { filter: TransferFilter; parts: FilterPart[] }) {
  if (filter.syntax === 'sql') return <code className="transfer-filter-sql"><HighlightedFilterText parts={parts} /></code>;
  return <span className="transfer-filter-preview" role="math" aria-label={filter.expression}
    dangerouslySetInnerHTML={{ __html: renderFormulaMarkup(filter.expression, decorateFilterLatex(parts), true) }} />;
}

function FilterEditor({ kpi, tables, filter, update }: {
  kpi: KpiMetric; tables: DataSource[]; filter: TransferFilter; update: (next: TransferFilter) => void;
}) {
  const { fields } = filter;
  const highlightRef = useRef<HTMLSpanElement>(null);
  const parts = transferFilterParts(kpi, filter);
  const sql = filter.syntax === 'sql';
  const chosenIds = new Set(fields.map(binding => fieldKey(binding.field)));
  const options = fieldChoices(tables);
  function replaceAlias(expression: string, previous: string, next: string, reserved: Set<string>) {
    if (!previous || reserved.has(previous)) return expression;
    if (sql) return mapFilterIdentifiers(expression, token => token.toLowerCase() === previous.toLowerCase() ? next : token);
    const replacements = new Map([...reserved].map(name => [name, name]));
    replacements.set(previous, next);
    return latexReplacer(replacements)(expression);
  }
  const aliasRef = useRef<HTMLInputElement | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const focusRow = useRef<number>();
  const [notice, setNotice] = useState('');
  const defaultAlias = (field?: DataSourceField) => sql ? sqlAlias(field) : field?.preferredLatex.trim() || (field && groupLabelLatex(field.name)) || 'x';
  const updateField = (index: number, next: TransferFilterField, expression = filter.expression) => {
    update({ ...filter, fields: fields.map((field, i) => i === index ? next : field), expression });
  };
  const setAlias = (index: number, input: HTMLInputElement, reserved: Set<string>) => {
    const field = fields[index];
    const alias = input.value.trim();
    input.value = alias;
    if (alias === field.alias) return;
    if (alias && (reserved.has(alias) || (sql && [...reserved].some(name => name.toLowerCase() === alias.toLowerCase())))) {
      input.value = field.alias;
      setNotice(`The alias ${alias} already belongs to another filter field.`);
      return;
    }
    const previous = field.alias.trim();
    const expression = replaceAlias(filter.expression, previous, alias, reserved);
    if (!alias && expression !== filter.expression) {
      input.value = field.alias;
      setNotice(`The filter uses ${previous}. Enter a new alias or edit the filter first.`);
      return;
    }
    setNotice(previous && reserved.has(previous) ? 'The previous alias was shared. Review its uses in the filter.' : '');
    updateField(index, { ...field, alias }, expression);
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
  return <div ref={editorRef} className="transfer-filter" role="group" aria-label="Filter">
    <div className="transfer-filter-heading">
      <strong><Filter size={11} aria-hidden="true" />Filter</strong>
      <button type="button" className="link-transfer-action condition-add-field" aria-label="Add filter field"
        disabled={fields.some(binding => !binding.field.fieldId) || options.every(({ ref }) => chosenIds.has(fieldKey(ref)))} onClick={() => {
          setNotice('');
          focusRow.current = fields.length;
          update({ ...filter, fields: [...fields, { field: blankField(), alias: '' }] });
        }}><Plus size={12} />Add field</button>
    </div>
    <div className="filter-bindings">
      {fields.map((binding, index) => {
        const key = fieldKey(binding.field);
        const selected = options.find(option => fieldKey(option.ref) === key);
        const reserved = new Set(fields.filter((_, i) => i !== index).map(field => field.alias.trim()).filter(Boolean));
        const inUse = replaceAlias(filter.expression, binding.alias.trim(), '', reserved) !== filter.expression;
        const removalHint = `Edit the filter to remove ${binding.alias} before removing this field.`;
        return <div key={index + ':' + key} className="condition-binding-row" role="group" aria-label={`Filter field ${index + 1}`}>
          <TransferFieldPicker label="Filter field" placeholder="Search source fields…"
            options={options.filter(({ ref }) => fieldKey(ref) === key || !chosenIds.has(fieldKey(ref)))} keyOf={option => fieldKey(option.ref)}
            selectedKeys={new Set(selected ? [key] : [])} selectionLabel={selected ? (tables.length > 1 ? `${selected.name} · ${selected.detail}` : selected.name) : ''}
            emptyMessage="No fields available." onPick={({ field, ref }) => {
              if (chosenIds.has(fieldKey(ref))) return;
              const keepAlias = binding.alias.trim() && (filter.expression.trim() || binding.alias !== defaultAlias(selected?.field));
              let alias = defaultAlias(field);
              if (sql) {
                let suffix = 2;
                while (reserved.has(alias)) alias = sqlAlias(field) + '_' + suffix++;
              } else alias = uniqueTransferLatex(alias, reserved);
              setNotice('');
              updateField(index, { field: ref, alias: keepAlias ? binding.alias : alias });
            }} />
          <label className="link-transfer-field"><span>{sql ? 'Field alias' : 'Field alias (LaTeX)'}</span>
            <input key={binding.alias} className="latex-code-editor" spellCheck={false} defaultValue={binding.alias}
              aria-required="true" aria-invalid={!binding.alias.trim() || reserved.has(binding.alias.trim())}
              onFocus={event => { aliasRef.current = event.currentTarget; }}
              onBlur={event => { aliasRef.current = null; setAlias(index, event.currentTarget, reserved); }}
              onKeyDown={event => { if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur(); }} />
          </label>
          <button type="button" className="mini-icon-button condition-remove-field" aria-label={`Remove filter field ${index + 1}`}
            aria-disabled={inUse} aria-description={inUse ? removalHint : undefined}
            title={inUse ? removalHint : 'Remove filter field'} onClick={() => {
              if (inUse) { setNotice(removalHint); return; }
              focusRow.current = Math.max(0, Math.min(index, fields.length - 2));
              setNotice('');
              update({ ...filter, fields: fields.filter((_, i) => i !== index) });
            }}><X size={12} /></button>
        </div>;
      })}
      {notice && <span className="link-transfer-issue" role="status">{notice}</span>}
    </div>
    <div className="filter-expression-row">
      <label className="link-transfer-field"><span>{sql ? 'Filter expression (SQL)' : 'Filter expression (LaTeX)'}</span>
        <span className="filter-code">
          <span aria-hidden="true" ref={highlightRef} className="filter-code-highlight latex-code-editor">
            <HighlightedFilterText parts={parts} />
          </span>
          <input className="latex-code-editor" spellCheck={false} autoComplete="off" value={filter.expression}
            placeholder={`${fields[0]?.alias.trim() || 'x'} > 0`} aria-required="true" aria-invalid={!filter.expression.trim()}
            onScroll={event => { if (highlightRef.current) highlightRef.current.scrollLeft = event.currentTarget.scrollLeft; }}
            onChange={event => update({ ...filter, expression: event.target.value })} />
        </span>
      </label>
      {!sql && filter.expression.trim() && <TransferFilterPreview filter={filter} parts={parts} />}
    </div>
  </div>;
}

function TransferLengthSettings({ operator, transfer, onChange }: {
  operator: TransferOperator;
  transfer: TransferSelection;
  onChange: (selection: TransferSelection) => void;
}) {
  const name = useId();
  const defaultValue = operator.lengthDefaults.value_length_prop;
  const defaultWeight = transfer.weight ? operator.lengthDefaults.weight_length_prop : undefined;
  if (defaultValue === undefined && defaultWeight === undefined) return null;
  const summary = transferLengthSummary(operator, transfer);
  const setFlag = (key: 'valueLengthProp' | 'weightLengthProp', value: boolean, defaultFlag: boolean) => {
    const next = { ...transfer };
    if (value === defaultFlag) delete next[key];
    else next[key] = value;
    onChange(next);
  };
  return <details className="transfer-settings">
    <summary><ChevronRight size={12} aria-hidden="true" />Length settings
      {summary && <span>{summary}</span>}
    </summary>
    <div className="transfer-settings-options">
      {defaultValue !== undefined && <div role="radiogroup" aria-label="Source value">
        {[true, false].map(proportional => {
          const label = proportional ? lengthFlagLabels.proportional : lengthFlagLabels.invariant;
          const isDefault = defaultValue === proportional;
          return <label key={label} title={proportional ? 'The source value scales with link length, such as travel time.' : 'The source value stays constant across splits, such as lane count.'}>
            <input type="radio" name={name} aria-label={label} aria-describedby={isDefault ? name : undefined}
              checked={(transfer.valueLengthProp ?? defaultValue) === proportional}
              onChange={() => setFlag('valueLengthProp', proportional, defaultValue)} />
            {label}{isDefault && <small id={name}>default</small>}
          </label>;
        })}
      </div>}
      {defaultWeight !== undefined && <label title="Use for a contribution weight that scales with link length, such as VMT or lane-miles.">
        <input type="checkbox" checked={transfer.weightLengthProp ?? defaultWeight}
          onChange={event => setFlag('weightLengthProp', event.currentTarget.checked, defaultWeight)} />
        {lengthFlagLabels.weight}
      </label>}
    </div>
  </details>;
}

function PointMatchingFields({ columns, table, transfer, onChange }: {
  columns: readonly PointHintKey[];
  table: DataSource;
  transfer: TransferSelection;
  onChange: (selection: TransferSelection) => void;
}) {
  const selected = columns.filter(key => transfer.pointHints?.[key] !== undefined);
  return <details className="transfer-settings">
    <summary><ChevronRight size={12} aria-hidden="true" />Point matching fields
      {!!selected.length && <span>{selected.map(key => pointHintDefinitions[key].label).join(' · ')}</span>}
    </summary>
    <div className="transfer-matching-fields">
      {columns.map(key => {
        const { label, description, type } = pointHintDefinitions[key];
        const fields = table.fields.filter(field => matchesPointHint(key, field));
        const ref = transfer.pointHints?.[key];
        const missing = ref !== undefined && (!ref || ref.dataSourceId !== table.id || !fields.some(field => field.id === ref.fieldId));
        return <label key={key} className="link-transfer-field">
          <span>{label}</span>
          <select aria-label={`${label} matching field`} aria-invalid={missing} value={missing ? 'missing' : ref ? `field:${ref.fieldId}` : ''}
            onChange={event => {
              const fieldId = event.currentTarget.value.slice('field:'.length);
              const pointHints = { ...transfer.pointHints };
              if (fieldId) pointHints[key] = { type: 'dataField', dataSourceId: table.id, fieldId };
              else delete pointHints[key];
              const next: TransferSelection = { ...transfer, pointHints };
              if (!Object.keys(pointHints).length) delete next.pointHints;
              onChange(next);
            }}>
            {missing && <option value="missing" disabled>Choose a replacement…</option>}
            <option value="">None</option>
            {fields.map(field => <option key={field.id} value={`field:${field.id}`}>{field.name || field.id}</option>)}
          </select>
          <small>{fields.length ? description : type === 'number' ? 'No numeric fields' : 'No text or domain fields'}</small>
        </label>;
      })}
    </div>
  </details>;
}

function OperatorControls({ group, transfer, onChange, tables, layers, source, config, kpi, defaultSharingOnly }: {
  kpi: KpiMetric;
  group: TransferGroup;
  config: KpiPoolConfig;
  transfer: TransferSelection;
  onChange: (selection: TransferSelection) => void;
  tables: DataSource[];
  layers: ReturnType<typeof transferWeightLayers>;
  source?: KpiDataFieldSource;
  defaultSharingOnly?: boolean;
}) {
  const numericSource = !source || tables[0].fields.find(field => field.id === source.fieldId)?.dataType === 'number';
  const selected = transferOperators.find(entry => entry.group === group && entry.id === transfer.operator);
  const { weight, by, filter } = transfer;
  const targetWeights = transfer.targetSharing === false ? undefined : transfer.targetWeights;
  const hasShare = selected?.optionalParameters.includes('target_weights');
  const weightLabel = hasShare ? 'Contribution weight' : 'Weight';
  const hasPickers = weight !== undefined || targetWeights !== undefined || by !== undefined;
  const option = (key: 'weight' | 'targetWeights' | 'by' | 'filter', label: string, title?: string) => {
    const enabled = transfer[key] !== undefined;
    return <button type="button" data-option={key} title={title}
      className={`link-transfer-action transfer-option${key === 'weight' || key === 'targetWeights' ? ' primary-weight' : ''}`}
      aria-pressed={enabled} aria-label={`${enabled ? 'Remove' : 'Add'} ${label.toLowerCase()}`} onClick={() => {
        const next = { ...transfer };
        if (enabled) {
          delete next[key];
          if (key === 'weight') delete next.weightLengthProp;
        } else if (key === 'filter') {
          const field = source && tables[0].fields.find(item => item.id === source.fieldId);
          const ref = source ? { type: 'dataField' as const, dataSourceId: source.dataSourceId, fieldId: source.fieldId } : blankField();
          next.filter = { syntax: 'sql', fields: [{ field: ref, alias: field ? sqlAlias(field) : '' }], expression: '' };
        } else if (key === 'by') next.by = [];
        else next[key] = null;
        onChange(next);
      }}>{enabled ? <X size={12} /> : <Plus size={12} />}{label}</button>;
  };
  return <>
    <TransferOperatorPicker group={group} numericSource={numericSource} value={selected?.id} onChange={operator => {
      const next = { ...transfer, operator: operator.id };
      if (!operator.optionalParameters.includes('weight')) delete next.weight;
      if (!operator.optionalParameters.includes('target_weights')) delete next.targetWeights;
      if (!operator.optionalParameters.includes('target_sharing')) delete next.targetSharing;
      if (!operator.optionalPointColumns) delete next.pointHints;
      if (operator.id !== selected?.id) delete next.valueLengthProp;
      if (!operator.optionalParameters.includes('weight_length_prop')) delete next.weightLengthProp;
      onChange(next);
    }} />
    {selected && <div className="transfer-options" role="group" aria-label="Optional arguments">
      {option('filter', 'Filter')}
      {selected.optionalParameters.includes('weight') && option('weight', weightLabel, 'Controls how much each source contributes.')}
      {hasShare && transfer.targetSharing !== false && (!defaultSharingOnly || targetWeights !== undefined) &&
        option('targetWeights', 'Share weight', group === 'P2L' ? 'Combines positive target weights with the directional snap weights for each point.'
          : 'Splits contributions across overlapping targets using positive target values.')}
      {option('by', 'By')}
    </div>}
    {(hasPickers || filter) && <div className="transfer-arguments">
      {filter && <FilterEditor kpi={kpi} tables={tables} filter={filter} update={filter => onChange({ ...transfer, filter })} />}
      {hasPickers && <div className="transfer-pickers">
        {weight !== undefined && <WeightPicker label={weightLabel} layer={layers.contribution}
          options={fieldOptions(config, layers.contribution)} equations={source ? undefined : formulaOptions(kpi)}
          weight={weight ?? undefined} onPick={weight => {
            const next = { ...transfer, weight };
            if (!weight) delete next.weightLengthProp;
            onChange(next);
          }} />}
        {targetWeights !== undefined && <WeightPicker label="Share weight" layer={layers.share}
          options={fieldOptions(config, layers.share)} weight={targetWeights ?? undefined} onPick={ref => {
            if (ref?.type === 'dataField') onChange({ ...transfer, targetWeights: ref });
          }} />}
        {by && <ByPicker config={config} tables={tables} by={by} onPick={field => onChange({ ...transfer, by: [field] })} />}
      </div>}
    </div>}
    {selected?.optionalPointColumns && <PointMatchingFields columns={selected.optionalPointColumns}
      table={tables[0]} transfer={transfer} onChange={onChange} />}
    {selected?.targetSharingDefault !== undefined && (!defaultSharingOnly || transfer.targetSharing === false) &&
      <div className="transfer-settings transfer-settings-options">
        <label title="Share each covered metre once, or let each zone receive its own intersecting fraction.">
          <input type="checkbox" checked={transfer.targetSharing ?? selected.targetSharingDefault} onChange={event => {
            const next = { ...transfer };
            if (event.currentTarget.checked) delete next.targetSharing;
            else next.targetSharing = false;
            onChange(next);
          }} />
          Share across overlapping zones
        </label>
        {transfer.targetSharing === false && <small>Each zone receives its own intersecting fraction. Share weights are ignored.</small>}
      </div>}
    {selected && <TransferLengthSettings key={selected.id} operator={selected} transfer={transfer} onChange={onChange} />}
  </>;
}

export function SourceTransferEditor({ config, kpi, source, onChange }: {
  kpi: KpiMetric;
  config: KpiPoolConfig;
  source: KpiDataFieldSource;
  onChange: TransferChange;
}) {
  const table = config.dataSources.find((entry) => entry.id === source.dataSourceId);
  const transfer = source.transfer;
  const issue = transfer && sourceTransferIssue(config, source);
  const [expanded, setExpanded] = useState(Boolean(transfer));
  const panelId = useId();
  if (!table) return null;
  const group = sourceTransferGroup(config, table);
  if (!group || (group === 'L2L' && !table.linkNetwork)) return null;
  const targetOptions = linkNetworks.filter((network) => group !== 'L2L' || network !== table.linkNetwork);
  const supportedTargets = l3Targets[table.linkNetwork ?? 'Point'];
  const target = targetOptions.find((entry) => entry === transfer?.targetNetwork);
  const operator = transferOperators.find(entry => entry.id === transfer?.operator);
  const toggleLabel = !transfer ? 'Conflate source…' : issue || !operator ? 'Complete source transfer'
    : <>Transfer <TransferBadges operator={operator} /></>;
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
          <select data-network={target} value={target ?? ''} onChange={(event) => {
            const targetNetwork = targetOptions.find((network) => network === event.target.value);
            if (targetNetwork) {
              const next = { ...transfer, targetNetwork };
              if (next.targetWeights && targetNetwork !== target) next.targetWeights = null;
              onChange(next);
            }
          }}>
            <option value="" disabled>Choose network…</option>
            {targetOptions.map((network) => <option key={network} value={network} data-network={network}>
              {network} Link{!supportedTargets.includes(network) && ' · plan only'}
            </option>)}
          </select>
        </label>
        {target && transfer && <OperatorControls config={config} kpi={kpi} group={group} transfer={transfer} tables={[table]} source={source}
          layers={transferWeightLayers(config, table, target)} onChange={selection => onChange({ targetNetwork: target, ...selection })} />}
      </div>
      {target && !supportedTargets.includes(target) && <div className="link-transfer-issue">
        L3 has no direct transfer from {table.linkNetwork ?? 'Point'} to {target}. You can keep this plan in the library.
      </div>}
      {issue && <div className="link-transfer-issue" role="status">{issue}</div>}
    </div>}
  </div>;
}

function ResultTransferEditor({ config, kpi, group, target, transfer, issue, onChange, renderInputLatex, children }: {
  config: KpiPoolConfig;
  kpi: KpiMetric;
  group: 'L2L' | 'L2Z';
  target: 'OSM' | SpatialScaleKey;
  transfer: AreaTransfer;
  issue?: string;
  onChange: (selection: AreaTransfer) => void;
  renderInputLatex?: (latex: string) => ReactNode;
  children?: ReactNode;
}) {
  const network = kpi.linkNetwork;
  const area = group === 'L2Z';
  const layers = transferWeightLayers(config, network, target);
  const tables = config.dataSources.filter(table => matchesWeightLayer(table, layers.contribution));
  const targetLabel = target === 'OSM' ? target : config.spatialScaleDefinitions[target].name;
  const linkLabel = config.spatialScaleDefinitions.link.name;
  const operator = transferOperators.find(entry => entry.id === transfer.operator);
  return <div className={area ? 'spatial-scale-formula-body link-transfer-area' : 'link-transfer-display'} role="group" aria-label={area ? `${targetLabel} link-to-zone transfer` : 'OSM display transfer'}>
    <div className="link-transfer-heading">
      {!area && <strong><NetworkBadge network="OSM" /> display transfer</strong>}
      {operator?.source !== null && <TransferInputPicker config={config} kpi={kpi} inputLatex={transfer.inputLatex} renderInputLatex={renderInputLatex}
        onChange={inputLatex => onChange({ ...transfer, inputLatex })} />}
      <span>
        {network && <><NetworkBadge network={network} /> {linkLabel}</>}
        <ArrowRight size={12} aria-label="to" />
        {area ? targetLabel : <><NetworkBadge network="OSM" /> {linkLabel}</>}
      </span>
    </div>
    <div className="link-transfer-controls">
      {target === 'subRegion' && operator && <label className="link-transfer-field">
        <span>Sub-region type</span>
        <select value={transfer.targetZoneType ?? 'county'} onChange={event => {
          const type = targetZoneTypes.find(type => type === event.currentTarget.value);
          const next = { ...transfer };
          if (!type || type === 'county') delete next.targetZoneType;
          else next.targetZoneType = type;
          onChange(next);
        }}>
          {targetZoneTypes.map(type => <option key={type} value={type}>{type[0].toUpperCase() + type.slice(1).replace('_', ' ')}</option>)}
        </select>
      </label>}
      {network && <OperatorControls config={config} kpi={kpi} key={network} group={group} transfer={transfer} tables={tables}
        defaultSharingOnly={requiresDefaultSharing(network, target)} layers={layers} onChange={onChange} />}
    </div>
    {network && !l3Targets[network].includes(target) && <div className="link-transfer-issue">
      L3 has no direct transfer from {network} to {targetLabel}. You can keep this plan in the library.
    </div>}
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
  return <ResultTransferEditor config={config} kpi={kpi} group="L2L" target="OSM"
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
  return <ResultTransferEditor config={config} kpi={kpi} group="L2Z" target={scale}
    transfer={transfer} issue={areaTransferIssue(config, kpi, scale)} onChange={onChange} renderInputLatex={renderInputLatex}>{children}</ResultTransferEditor>;
}
