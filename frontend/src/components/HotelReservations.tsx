import { Link } from 'react-router-dom';
import { useCallback, useEffect, useRef, useState } from 'react';
import { professional } from '../api/professional';
import { messageOf } from '../api/client';
import type { HotelReservation, HotelReservationPage } from '../api/types';
import { money, plural, reservationState } from '../lib/format';
import { nightsBetween } from '../lib/payment';
import { clock, dateParts, hotelAgenda, localToday, relativeDay } from '../lib/stay';
import Icon from './Icon';
import { Empty, ErrorNotice } from './Page';

const STATUS: [string, string][] = [['', 'Todas as situações'], ['CONFIRMADA', 'Pagas (confirmadas)'], ['PENDENTE', 'Aguardando pagamento'],
  ['CANCELADA', 'Canceladas'], ['CONCLUIDA', 'Concluídas'], ['NAO_COMPARECEU', 'Não compareceu']];
const day = (value: string) => value.slice(0, 10);
const when = (value: string) => { const p = dateParts(value); return `${p.weekday}, ${p.day}`; };

function GuestCard({ item, today, highlight }: { item: HotelReservation; today: string; highlight?: string }) {
  const state = reservationState(item.status_codigo, item.valor_total);
  const nights = nightsBetween(day(item.checkin), day(item.checkout));
  const contact = item.hospede;
  return <article className="card stay-guest" aria-label={`Reserva #${item.id_reserva} de ${contact.nome}`}>
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        {highlight && <p className="stay-eyebrow">{highlight}</p>}
        <h4 className="font-semibold text-gray-900">{contact.nome}</h4>
        <p className="text-sm text-gray-600">{item.quartos.map(q => `${q.nome}${q.quantidade > 1 ? ` × ${q.quantidade}` : ''}`).join(' · ')}</p>
      </div>
      <span className={`status-badge reservation-${state.tone}`}>{item.pago ? 'Paga' : state.label}</span>
    </div>
    <p className="text-sm text-gray-800"><strong>{when(item.checkin)}</strong> → <strong>{when(item.checkout)}</strong> · {plural(nights, 'noite', 'noites')} · {plural(item.quantidade_hospedes, 'hóspede', 'hóspedes')}</p>
    <p className="text-sm text-gray-600">{money(item.valor_total)} · Reserva #{item.id_reserva}{day(item.checkin) > today ? ` · chegada ${relativeDay(day(item.checkin), today).toLocaleLowerCase('pt-BR')}` : ''}</p>
    {item.pago && <Link to={`/app/refunds/${item.id_reserva}`} className="secondary-button text-center">Solicitar ou acompanhar estorno</Link>}
    {item.pago ? <div className="stay-actions">
      {contact.telefone && <a className="secondary-button compact" href={`tel:${contact.telefone.replace(/[^\d+]/g, '')}`}><Icon name="message" size={16} /> {contact.telefone}</a>}
      {contact.email && <a className="secondary-button compact" href={`mailto:${contact.email}`}>{contact.email}</a>}
      {!contact.telefone && !contact.email && <p className="text-xs text-gray-500">O hóspede não informou contato.</p>}
    </div> : <p className="text-xs text-gray-500">Os contatos do hóspede aparecem depois do pagamento aprovado.</p>}
    {item.observacoes && <p className="text-sm text-gray-600 whitespace-pre-wrap">Observação do hóspede: {item.observacoes}</p>}
  </article>;
}

/** Reservas do hotel (Área do gestor): hoje, próximas chegadas e todas, com filtro por período e situação. Somente leitura. */
export default function HotelReservations({ hotelId }: { hotelId: string }) {
  const [base, setBase] = useState<HotelReservationPage | null>(null);
  const [list, setList] = useState<HotelReservation[] | null>(null);
  const [filters, setFilters] = useState({ de: '', ate: '', status: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  const load = useCallback(async () => {
    setError('');
    try { const page = await professional.hotelReservations(hotelId); if (alive.current) { setBase(page); setList(page.items); } }
    catch (e) { if (alive.current) setError(messageOf(e)); }
  }, [hotelId]);
  useEffect(() => { alive.current = true; void load(); return () => { alive.current = false; }; }, [load]);
  async function search(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try { const page = await professional.hotelReservations(hotelId, filters); if (alive.current) setList(page.items); }
    catch (e) { if (alive.current) setError(messageOf(e)); }
    finally { if (alive.current) setBusy(false); }
  }
  const today = localToday();
  const agenda = base ? hotelAgenda(base.items, today) : null;
  const inTime = clock(base?.hotel.checkin_inicio), outTime = clock(base?.hotel.checkout_fim);
  return <section className="flex flex-col gap-5" aria-labelledby="reservas-hotel">
    <div>
      <h2 id="reservas-hotel" className="font-display font-bold text-lg">Reservas</h2>
      <p className="text-sm text-gray-600">Quem chega, quem sai e quem já reservou. Nome completo, e-mail e telefone do hóspede aparecem só nas reservas pagas.{inTime || outTime ? ` Horários do hotel: ${[inTime && `check-in a partir das ${inTime}`, outTime && `check-out até as ${outTime}`].filter(Boolean).join(', ')}.` : ''}</p>
    </div>
    {error && <ErrorNotice message={error} retry={() => void load()} />}
    {!base && !error && <p role="status" className="text-sm text-gray-500">Consultando as reservas…</p>}
    {agenda && <>
      <dl className="stay-tiles" aria-label="Resumo de hoje">
        <div><dt>Chegadas hoje</dt><dd>{agenda.chegadasHoje.length}</dd></div>
        <div><dt>Saídas hoje</dt><dd>{agenda.saidasHoje.length}</dd></div>
        <div><dt>Hospedados agora</dt><dd>{agenda.hospedados.length}</dd></div>
        <div><dt>Chegadas em 14 dias</dt><dd>{agenda.proximas.length}</dd></div>
      </dl>
      <section className="flex flex-col gap-3" aria-labelledby="hoje-hotel">
        <h3 id="hoje-hotel" className="font-semibold text-gray-900">Hoje</h3>
        {agenda.chegadasHoje.length || agenda.saidasHoje.length ? <>
          {agenda.chegadasHoje.map(item => <GuestCard key={`in-${item.id_reserva}`} item={item} today={today} highlight="Chega hoje" />)}
          {agenda.saidasHoje.map(item => <GuestCard key={`out-${item.id_reserva}`} item={item} today={today} highlight="Sai hoje" />)}
        </> : <Empty>Nenhuma chegada ou saída paga hoje.</Empty>}
      </section>
      <section className="flex flex-col gap-3" aria-labelledby="proximas-hotel">
        <h3 id="proximas-hotel" className="font-semibold text-gray-900">Próximas chegadas</h3>
        {agenda.proximas.length ? agenda.proximas.map(item => <GuestCard key={item.id_reserva} item={item} today={today} />) : <Empty>Nenhuma chegada paga nos próximos 14 dias.</Empty>}
      </section>
    </>}
    {base && <section className="flex flex-col gap-3" aria-labelledby="todas-hotel">
      <h3 id="todas-hotel" className="font-semibold text-gray-900">Todas as reservas</h3>
      <form className="card stay-filters" onSubmit={search}>
        <label className="field-label">De<input className="form-input mt-2" type="date" value={filters.de} onChange={e => setFilters({ ...filters, de: e.target.value })} /></label>
        <label className="field-label">Até<input className="form-input mt-2" type="date" value={filters.ate} min={filters.de || undefined} onChange={e => setFilters({ ...filters, ate: e.target.value })} /></label>
        <label className="field-label">Situação<select className="form-input mt-2" value={filters.status} onChange={e => setFilters({ ...filters, status: e.target.value })}>{STATUS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <button className="primary-button" disabled={busy}>{busy ? 'Filtrando…' : 'Filtrar'}</button>
      </form>
      <p className="text-xs text-gray-500">Sem datas, mostra estadias dos últimos 30 dias até cerca de 6 meses à frente (até {base.limite} reservas). Período máximo de um ano.</p>
      {list && (list.length ? list.map(item => <GuestCard key={item.id_reserva} item={item} today={today} />) : <Empty>Nenhuma reserva neste período.</Empty>)}
    </section>}
  </section>;
}
