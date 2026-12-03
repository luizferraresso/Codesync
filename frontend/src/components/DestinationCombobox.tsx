import { useEffect, useId, useRef, useState } from 'react';
import { api } from '../api';
import { messageOf } from '../api/client';
import type { Destination, SearchHistoryItem } from '../api/types';
import { guestsLabel, periodLabel, placeLabel, destinationTerm } from '../lib/search';

type Props = { value: string; onChange: (value: string) => void; onSelect: (item: Destination) => void; history: SearchHistoryItem[]; loggedIn: boolean; onRecent: (item: SearchHistoryItem) => void; onClear: () => Promise<void> };
export default function DestinationCombobox({ value, onChange, onSelect, history, loggedIn, onRecent, onClear }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Destination[]>([]);
  const [active, setActive] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [clearing, setClearing] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const recent = !value.trim();
  const options = recent ? history : items;
  useEffect(() => {
    setItems([]); setActive(-1); setError(''); setLoading(false);
    if (!open || value.trim().length < 2) return;
    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      api.destinations(destinationTerm(value).term, controller.signal,destinationTerm(value).uf).then(rows => { if (!controller.signal.aborted) setItems(rows.filter(item=>!destinationTerm(value).uf||item.uf===destinationTerm(value).uf)); })
        .catch(e => { if (!controller.signal.aborted) setError(messageOf(e)); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [value, open]);
  function choose(index: number) {
    if (!options[index]) return;
    setOpen(false); setActive(-1);
    if (recent) onRecent(history[index]); else onSelect(items[index]);
  }
  return <div className="destination-field" ref={root} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <label htmlFor={id}>Onde</label>
    <input id={id} role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={`${id}-list`} aria-activedescendant={open && active >= 0 ? `${id}-option-${active}` : undefined}
      autoComplete="off" maxLength={60} value={value} placeholder="Qual cidade ou bairro?" onFocus={() => setOpen(true)}
      onChange={e => { onChange(e.target.value); setActive(-1); setOpen(true); }}
      onKeyDown={e => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); if (options.length) setActive(i => i < 0 ? (e.key === 'ArrowDown' ? 0 : options.length - 1) : (i + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length); }
        if (e.key === 'Enter' && open && active >= 0) { e.preventDefault(); choose(active); }
      }} />
    {open && <div className="destination-popup">
      {recent && <div className="search-history-heading"><strong>Buscas recentes</strong>{loggedIn && history.length > 0 && <button type="button" disabled={clearing} onClick={async () => { setClearing(true); setError(''); try { await onClear(); } catch (e) { setError(messageOf(e)); } finally { setClearing(false); } }}>Limpar histórico</button>}</div>}
      <ul id={`${id}-list`} role="listbox" aria-label={recent ? 'Buscas recentes' : 'Destinos'}>
        {options.map((item, index) => <li role="option" aria-selected={active === index} id={`${id}-option-${index}`} key={recent ? (item as SearchHistoryItem).id_pesquisa : `${item.cidade}-${item.uf}-${item.bairro}`} onMouseDown={e => e.preventDefault()} onClick={() => choose(index)}>
          <span>{placeLabel(item)}</span>{recent && <small>{periodLabel(item as SearchHistoryItem)} · {guestsLabel((item as SearchHistoryItem).hospedes)}</small>}
        </li>)}
      </ul>
      {recent && <p>{!loggedIn ? 'Entre para ver suas buscas recentes' : !history.length ? 'Suas próximas buscas aparecerão aqui.' : ''}</p>}
      {!recent && <p role="status">{loading ? 'Buscando destinos…' : value.trim().length < 2 ? 'Digite pelo menos 2 letras.' : !items.length && !error ? 'Nenhum destino encontrado.' : ''}</p>}
      {error && <p role="alert">{error}</p>}
    </div>}
    {!open && <ul id={`${id}-list`} role="listbox" aria-label="Destinos" hidden />}
  </div>;
}
