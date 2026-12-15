import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { InlineMath } from 'react-katex';
import { NetworkBadge } from './TransferBadges';
import { FloatingOptionList } from './FloatingOptionList';
import { defaultTransferInputLatex, resolveTransferInput, transferInputOptions } from './linkTransfers';
import type { KpiMetric, KpiPoolConfig } from './types';

type Props = {
  config: KpiPoolConfig;
  kpi: KpiMetric;
  inputLatex?: string;
  renderInputLatex?: (latex: string) => ReactNode;
  onChange: (latex: string | undefined) => void;
};

type Choice = { latex?: string; label: string; detail: ReactNode; selected: boolean };

export function TransferInputPicker({ config, kpi, inputLatex, renderInputLatex, onChange }: Props) {
  const dialogId = useId();
  const listId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const defaultLatex = defaultTransferInputLatex(kpi);
  const emptyDefault = !defaultLatex && resolveTransferInput(config, kpi)?.type === 'kpiResult' ? 'Calculated KPI' : 'No equation output';
  const value = inputLatex ?? defaultLatex;
  const typed = query.trim();
  const choices: Choice[] = [];
  if (open) {
    const options = transferInputOptions(config, kpi);
    const counts = new Map<string, number>();
    for (const option of options) counts.set(option.latex, (counts.get(option.latex) ?? 0) + 1);
    const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
    if (!typed) {
      choices.push({ label: 'Follow last equation', detail: defaultLatex || emptyDefault, selected: inputLatex === undefined });
      if (inputLatex !== undefined && !counts.has(inputLatex.trim()))
        choices.push({ label: inputLatex || 'Empty input', latex: inputLatex, detail: 'Current input · No matching source or equation', selected: true });
    }
    for (const option of options) {
      const searchable = `${option.latex} ${option.detail}${option.network ? ` · ${option.network} Link` : ''}`.toLowerCase();
      if (!words.every(word => searchable.includes(word))) continue;
      const ambiguous = counts.get(option.latex)! > 1;
      const detail = ambiguous ? `${option.detail} · Duplicate LaTeX` : option.detail;
      choices.push({ latex: option.latex, label: option.latex,
        detail: option.network ? <>{detail} · <NetworkBadge network={option.network} /> Link</> : detail,
        selected: !ambiguous && inputLatex?.trim() === option.latex });
    }
  }
  const activeIndex = active >= 0 && active < choices.length ? active : -1;
  const show = (initialQuery = '') => { setQuery(initialQuery); setActive(-1); setOpen(true); };
  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  };
  const choose = (latex: string | undefined) => {
    close(true);
    if (latex?.trim() !== inputLatex?.trim()) onChange(latex);
  };

  useEffect(() => {
    if (!open) return;
    search.current?.focus({ preventScroll: true });
    const doc = trigger.current?.ownerDocument;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !trigger.current?.contains(event.target) && !popup.current?.contains(event.target)) setOpen(false);
    };
    doc?.addEventListener('pointerdown', dismiss, true);
    return () => doc?.removeEventListener('pointerdown', dismiss, true);
  }, [open]);

  useEffect(() => {
    if (open && activeIndex >= 0) popup.current?.querySelector(`[data-option-index="${activeIndex}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  return <div className="transfer-input" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
  }}>
    <button ref={trigger} className="transfer-input-trigger" type="button" aria-label="Choose transfer input"
      title={inputLatex === undefined ? 'Transfer input follows the last equation' : `Transfer input: ${inputLatex}`}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? dialogId : undefined}
      onClick={() => open ? close(false) : show()} onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault(); event.stopPropagation(); show();
        } else if (event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
          event.preventDefault(); event.stopPropagation(); show(event.key);
        }
      }}>Transfer input <ChevronDown size={11} aria-hidden="true" /></button>
    <div className="transfer-input-preview" title={value || undefined}>
      {value?.trim() ? renderInputLatex ? renderInputLatex(value) : <InlineMath math={value} errorColor="#b42318" />
        : <span className="transfer-input-empty">{inputLatex === undefined ? emptyDefault : 'Empty input'}</span>}
    </div>
    {open && <FloatingOptionList anchorRef={trigger} listRef={popup} id={dialogId} role="dialog" aria-label="Choose transfer input"
      className="transfer-input-popup" minWidth={285} maxHeight={295}>
      <label className="transfer-input-search">
        <Search size={13} aria-hidden="true" />
        <input ref={search} role="combobox" aria-label="Find input LaTeX" aria-autocomplete="list" aria-expanded="true"
          aria-controls={listId} aria-activedescendant={activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
          placeholder="Search or paste exact LaTeX…" autoComplete="off" spellCheck={false} value={query}
          onChange={event => { setQuery(event.target.value); setActive(-1); }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return;
            switch (event.key) {
              case 'Escape': close(true); break;
              case 'ArrowDown': setActive(Math.min(choices.length - 1, activeIndex + 1)); break;
              case 'ArrowUp': setActive(activeIndex < 0 ? choices.length - 1 : Math.max(0, activeIndex - 1)); break;
              case 'Enter':
                if (activeIndex >= 0) choose(choices[activeIndex].latex);
                else if (typed) choose(typed);
                else return;
                break;
              default: return;
            }
            event.preventDefault(); event.stopPropagation();
          }} />
      </label>
      <div id={listId} role="listbox" aria-label="Transfer inputs" className="transfer-input-options">
        {choices.map((choice, index) => <div key={index} role="option" aria-selected={choice.selected}
          id={`${listId}-${index}`} data-option-index={index} className={index === activeIndex ? 'is-active' : ''}
          onMouseDown={event => event.preventDefault()} onClick={() => choose(choice.latex)}>
          <span aria-hidden="true">{choice.selected && <Check size={12} />}</span>
          <span>{choice.latex === undefined ? <strong>{choice.label}</strong> : <code>{choice.label}</code>}<small>{choice.detail}</small></span>
        </div>)}
      </div>
      {!choices.length && <small className="transfer-input-no-match" role="status">No matching input. Enter keeps the typed LaTeX for review.</small>}
    </FloatingOptionList>}
  </div>;
}
