import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { FloatingOptionList } from './FloatingOptionList';
import { transferOperators, type TransferGroup, type TransferOperator } from './linkTransfers';
import type { TransferOperatorId } from './types';
import './transferOperatorPicker.css';

type Props = {
  group: TransferGroup;
  value?: TransferOperatorId;
  onChange: (operator: TransferOperator) => void;
};

export function TransferOperatorPicker({ group, value, onChange }: Props) {
  const triggerId = useId();
  const listId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const search = useRef({ text: '', time: 0 });
  const [open, setOpen] = useState(false);
  const [activeId, setActiveId] = useState<TransferOperatorId>();
  const operators = transferOperators.filter(operator => operator.group === group);
  const sections = [
    { name: 'Unweighted', options: operators.filter(operator => !operator.requiresWeight) },
    { name: 'Weighted', options: operators.filter(operator => operator.requiresWeight) }
  ];
  const options = sections.flatMap(section => section.options);
  const selected = options.find(operator => operator.id === value);
  const active = options.find(operator => operator.id === activeId) ?? selected ?? options[0];
  const activeIndex = options.indexOf(active);
  const label = `${group} operator`;

  const close = () => {
    setOpen(false);
    search.current.text = '';
  };
  const show = (option: TransferOperator = selected ?? options[0]) => {
    setActiveId(option.id);
    setOpen(true);
  };
  const choose = (operator: TransferOperator) => {
    close();
    onChange(operator);
  };

  useEffect(() => {
    if (!open) return;
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !triggerRef.current?.contains(event.target) && !listRef.current?.contains(event.target)) close();
    };
    document.addEventListener('pointerdown', dismissOutside, true);
    return () => document.removeEventListener('pointerdown', dismissOutside, true);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    const row = document.getElementById(`${listId}-${active.id}`);
    if (!list || !row) return;
    const bounds = list.getBoundingClientRect();
    const item = row.getBoundingClientRect();
    if (item.top < bounds.top) list.scrollTop += item.top - bounds.top;
    else if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom;
  }, [open, active.id, listId]);

  const typeAhead = (character: string) => {
    const now = performance.now();
    const previous = now - search.current.time < 700 ? search.current.text : '';
    const text = previous + character.toLowerCase();
    search.current = { text, time: now };
    // A repeated initial cycles through matches, as in a native select.
    const prefix = [...text].every(letter => letter === text[0]) ? text[0] : text;
    const current = open ? activeIndex : options.findIndex(operator => operator.id === value);
    const start = Math.max(0, current + (prefix.length === 1 ? 1 : 0));
    const ordered = options.slice(start).concat(options.slice(0, start));
    const match = ordered.find(operator => [operator.label, operator.id, operator.id.slice(group.length + 1)]
      .some(term => term.toLowerCase().startsWith(prefix)));
    if (match) show(match);
  };

  const keyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key.length > 1 || event.key === ' ') search.current.text = '';
    if (event.key === 'Tab') {
      if (open) choose(active);
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    switch (event.key) {
      case 'Escape':
        if (!open) return;
        close();
        break;
      case 'Enter':
      case ' ':
        if (open) choose(active);
        else show();
        break;
      case 'ArrowDown':
        show(open ? options[Math.min(activeIndex + 1, options.length - 1)] : selected ?? options[0]);
        break;
      case 'ArrowUp':
        show(open ? options[Math.max(0, activeIndex - 1)] : selected ?? options[options.length - 1]);
        break;
      case 'Home':
        show(options[0]);
        break;
      case 'End':
        show(options[options.length - 1]);
        break;
      default:
        if (event.key.length !== 1) return;
        typeAhead(event.key);
        break;
    }
    event.preventDefault();
    event.stopPropagation();
  };

  return <div className="link-transfer-field link-transfer-operator" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) close();
  }}>
    <div className="transfer-operator-caption">
      <label htmlFor={triggerId}>{label}</label>
      {selected && <code aria-hidden="true">{selected.id}</code>}
    </div>
    <button ref={triggerRef} id={triggerId} type="button" role="combobox" className="transfer-operator-trigger"
      aria-label={label} aria-expanded={open} aria-required="true" aria-invalid={!selected}
      aria-haspopup="listbox" aria-controls={open ? listId : undefined}
      aria-activedescendant={open ? `${listId}-${active.id}` : undefined}
      onKeyDown={keyDown} onClick={(event) => {
        event.stopPropagation();
        event.currentTarget.focus({ preventScroll: true });
        if (open) close();
        else show();
      }}>
      <span>{selected?.label ?? 'Choose operator…'}</span><ChevronDown size={13} aria-hidden="true" />
    </button>
    {open && <FloatingOptionList id={listId} anchorRef={triggerRef} listRef={listRef} role="listbox"
      aria-label={label} className="transfer-operator-list" minWidth={278} maxHeight={308}>
      {sections.map(section => <div key={section.name} role="group" aria-label={section.name} className="transfer-operator-group">
        <div className="transfer-operator-group-title" aria-hidden="true">{section.name}</div>
        {section.options.map(operator => <div key={operator.id} role="option" id={`${listId}-${operator.id}`}
          aria-selected={operator.id === value} className={`transfer-operator-option${operator.id === active.id ? ' is-active' : ''}`}
          onPointerMove={() => setActiveId(operator.id)} onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.stopPropagation();
            triggerRef.current?.focus({ preventScroll: true });
            choose(operator);
          }}>
          <span className="transfer-operator-check">{operator.id === value && <Check size={13} aria-hidden="true" />}</span>
          <span className="transfer-operator-name">{operator.label}</span>
          <code>{operator.id}</code>
        </div>)}
      </div>)}
    </FloatingOptionList>}
  </div>;
}
