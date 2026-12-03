import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { messageOf } from '../api/client';
import type { Destination, SearchHistoryItem } from '../api/types';
import { useAuth } from '../context/AuthContext';
import { guestsLabel, periodLabel, placeLabel, searchError, searchToParams, destinationTerm, resolveDestination, type SearchCriteria } from '../lib/search';
import DestinationCombobox from './DestinationCombobox';
import Icon from './Icon';

export default function SearchBar({ criteria }: { criteria: SearchCriteria }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [data, setData] = useState<SearchCriteria>(criteria);
  const [text, setText] = useState(criteria.cidade ? placeLabel(criteria) : '');
  const [history, setHistory] = useState<SearchHistoryItem[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [step, setStep] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const identity = useRef(user?.id_usuario);
  identity.current = user?.id_usuario;
  const query = searchToParams(criteria).toString();
  useEffect(() => { setData(criteria); setText(criteria.cidade ? placeLabel(criteria) : ''); setError(''); }, [query]); // URL acompanha voltar/avançar.
  useEffect(() => {
    let alive = true; setHistory([]);
    if (user) api.searchHistory().then(rows => { if (alive) setHistory(rows); }).catch(() => { if (alive) setNotice('Não foi possível carregar o histórico agora.'); });
    return () => { alive = false; };
  }, [user?.id_usuario]);
  useEffect(() => {
    if (!mobile) return;
    const element = dialog.current; element?.showModal();
    const overflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { element?.close(); document.body.style.overflow = overflow; };
  }, [mobile]);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const select = (item: Destination) => { setData(d => ({ ...d, cidade: item.cidade, uf: item.uf, bairro: item.bairro })); setText(placeLabel(item)); setError(''); };
  const go = (next: SearchCriteria) => { setMobile(false); navigate(`/app/home?${searchToParams(next)}`); };
  async function resolvePlace() {
    if (!text.trim()) return { ...data, cidade: undefined, uf: undefined, bairro: undefined };
    if (data.cidade && text === placeLabel(data)) return data;
    const rows = text.trim().length >= 2 ? await api.destinations(destinationTerm(text).term,undefined,destinationTerm(text).uf) : [];
    const match=resolveDestination(text,rows);
    if (!match) throw new Error('Escolha um destino da lista');
    select(match);
    return { ...data, cidade: match.cidade, uf: match.uf, bairro: match.bairro };
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const resolved = step === 0 || !mobile ? await resolvePlace() : data;
      const next = { ...resolved, hospedes: resolved.hospedes ?? 1 };
      const invalid = searchError(next); if (invalid) throw new Error(invalid);
      if (mobile && step < 2) { setData(next); setStep(step + 1); return; }
      if (user && next.cidade && next.uf && next.checkin && next.checkout) {
        const owner = user.id_usuario;
        void api.saveSearch(next).then(rows => { if (identity.current === owner) setHistory(rows); })
          .catch(() => { if (identity.current === owner) setNotice('Busca realizada. Não foi possível salvar no histórico.'); });
      }
      go(next);
    } catch (e) { setError(e instanceof Error && !(e.name === 'ApiError') ? e.message : messageOf(e)); }
    finally { setBusy(false); }
  }
  const destination = <DestinationCombobox value={text} onChange={value => { setText(value); setData(d => ({ ...d, cidade: undefined, uf: undefined, bairro: undefined })); }} onSelect={select} history={user ? history : []} loggedIn={Boolean(user)} onRecent={item => { const invalid = searchError(item); if (invalid) setError(invalid); else go(item); }} onClear={async () => { await api.clearSearchHistory(); setHistory([]); }} />;
  const dates = <div className="search-dates"><label>Check-in<input type="date" min={tomorrow} value={data.checkin ?? ''} onChange={e => setData(d => ({ ...d, checkin: e.target.value || undefined }))} /></label><label>Check-out<input type="date" min={data.checkin || tomorrow} value={data.checkout ?? ''} onChange={e => setData(d => ({ ...d, checkout: e.target.value || undefined }))} /></label></div>;
  const guests = <div className="search-guests" role="group" aria-label="Quem"><span>Quem</span><div><button type="button" aria-label="Diminuir hóspedes" disabled={(data.hospedes ?? 1) <= 1} onClick={() => setData(d => ({ ...d, hospedes: (d.hospedes ?? 1) - 1 }))}>−</button><output aria-live="polite">{guestsLabel(data.hospedes)}</output><button type="button" aria-label="Aumentar hóspedes" disabled={(data.hospedes ?? 1) >= 50} onClick={() => setData(d => ({ ...d, hospedes: (d.hospedes ?? 1) + 1 }))}>+</button></div></div>;
  return <div className="search-area">
    {!mobile && <form className="search-pill" aria-label="Buscar hospedagem" onSubmit={submit}>{destination}{dates}{guests}<button className="primary-button search-explore" disabled={busy}><Icon name="search" size={19} />{busy ? 'Buscando…' : 'Explorar'}</button></form>}
    <button type="button" className="search-mobile-trigger" onClick={() => { setStep(0); setMobile(true); setError(''); }}><Icon name="search" /><span><strong>Para onde?</strong><small>{criteria.cidade ? placeLabel(criteria) : 'Cidade ou bairro'} · {periodLabel(criteria)} · {guestsLabel(criteria.hospedes)}</small></span></button>
    {!mobile && error && <p role="alert" className="error-notice">{error}</p>}
    {notice && <p role="status" className="search-notice">{notice}</p>}
    {mobile && <dialog ref={dialog} className="search-dialog" aria-labelledby="search-dialog-title" onCancel={() => setMobile(false)}>
      <header><button type="button" className="secondary-button" onClick={() => setMobile(false)}>Fechar</button><span>Passo {step + 1} de 3</span></header>
      <h2 id="search-dialog-title">{['Para onde vamos?', 'Quando você vai?', 'Quem vai viajar?'][step]}</h2>
      <form onSubmit={submit} aria-label="Buscar hospedagem"><div className="search-step" key={step}>{step === 0 ? destination : step === 1 ? dates : guests}</div>
        {error && <p role="alert" className="error-notice">{error}</p>}
        <footer>{step > 0 && <button type="button" className="secondary-button" onClick={() => { setStep(step - 1); setError(''); }}>Voltar</button>}<button className="primary-button" disabled={busy}>{busy ? 'Buscando…' : step === 2 ? 'Explorar' : 'Continuar'}</button></footer>
      </form>
    </dialog>}
  </div>;
}
