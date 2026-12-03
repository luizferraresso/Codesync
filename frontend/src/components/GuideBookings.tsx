import { Link } from 'react-router-dom';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { messageOf } from '../api/client';
import type { GuideBooking } from '../api/types';
import { money, plural, timeRange, tourState } from '../lib/format';
import { calendarFile, dateParts, downloadCalendar, guideAgenda, localToday, relativeDay } from '../lib/stay';
import ConfirmDialog from './ConfirmDialog';
import Icon from './Icon';
import { Empty, ErrorNotice } from './Page';

type Action = 'aceitar' | 'recusar' | 'liberar';
const ACTIONS: Record<Action, { title: string; text: string; confirm: string; done: string }> = {
  aceitar: { title: 'Aceitar este passeio?', confirm: 'Aceitar passeio', done: 'Passeio aceito. O cliente já pode pagar.',
    text: 'A data fica reservada para este cliente e as outras solicitações do mesmo dia são recusadas automaticamente.' },
  recusar: { title: 'Recusar esta solicitação?', confirm: 'Recusar', done: 'Solicitação recusada.',
    text: 'O cliente verá a solicitação como cancelada. Nada foi cobrado.' },
  liberar: { title: 'Liberar esta data?', confirm: 'Liberar data', done: 'Data liberada.',
    text: 'Só é possível antes de o cliente iniciar o pagamento. O passeio será cancelado.' }
};

function saveToCalendar(item: GuideBooking) {
  const date = item.data_servico.slice(0, 10);
  downloadCalendar(`hospedja-passeio-${item.id_reserva}.ics`, calendarFile({
    uid: `guia-passeio-${item.id_reserva}@hospedja`, title: `Passeio com ${item.cliente.nome} (HospedJá)`, start: date, end: date,
    startTime: item.horario_inicio, endTime: item.horario_fim,
    description: `Passeio #${item.id_reserva} · ${plural(item.pessoas, 'pessoa', 'pessoas')}. Combine o ponto de encontro com o cliente.` }));
}

function BookingCard({ item, today, ask }: { item: GuideBooking; today: string; ask: (id: string, action: Action) => void }) {
  const state = tourState(item.situacao, 'guia');
  const parts = dateParts(item.data_servico);
  const paid = item.situacao === 'PAGA';
  const upcoming = item.data_servico.slice(0, 10) >= today && !['CANCELADA', 'VENCIDA'].includes(item.situacao);
  return <article className={`card stay-agenda-card ${paid && upcoming ? 'is-paid' : ''}`} aria-label={`Contratação ${item.id_contratacao}`}>
    <div className="stay-agenda-date" aria-hidden="true"><span>{parts.weekday}</span><strong>{parts.day}</strong></div>
    <div className="flex flex-col gap-2 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">{item.cliente.nome}<span className="sr-only">, {parts.weekday} {parts.day}</span></h4>
        <span className={`status-badge reservation-${state.tone}`}>{paid ? 'Confirmado e pago' : state.label}</span>
      </div>
      <p className="text-sm text-gray-700">{upcoming ? `${relativeDay(item.data_servico.slice(0, 10), today)} · ` : ''}{timeRange(item.horario_inicio, item.horario_fim)} · {plural(item.pessoas, 'pessoa', 'pessoas')} · {money(item.valor)}</p>
      {!paid && <p className="text-xs text-gray-500">{state.help}</p>}
      {item.observacoes && <p className="text-sm text-gray-600 whitespace-pre-wrap">Mensagem: {item.observacoes}</p>}
      {paid && <Link to={`/app/refunds/${item.id_reserva}`} className="secondary-button text-center">Solicitar ou acompanhar estorno</Link>}
      {paid && upcoming && <div className="stay-agenda-next">
        <p className="font-semibold text-sm">Próximos passos</p>
        <ol className="text-sm text-gray-700">
          <li>Combine o ponto de encontro e o horário com o cliente pelos contatos abaixo.</li>
          <li>Confirme o passeio #{item.id_reserva} com o cliente no dia.</li>
        </ol>
      </div>}
      {(item.cliente.email || item.cliente.telefone) && <div className="stay-actions">
        {item.cliente.telefone && <a className="secondary-button compact" href={`tel:${item.cliente.telefone.replace(/[^\d+]/g, '')}`}><Icon name="message" size={16} /> {item.cliente.telefone}</a>}
        {item.cliente.email && <a className="secondary-button compact" href={`mailto:${item.cliente.email}`}>{item.cliente.email}</a>}
      </div>}
      <div className="flex flex-wrap gap-3">
        {item.situacao === 'AGUARDANDO_ACEITE' && <>
          <button type="button" className="primary-button" onClick={() => ask(item.id_contratacao, 'aceitar')}>Aceitar</button>
          <button type="button" className="secondary-button" onClick={() => ask(item.id_contratacao, 'recusar')}>Recusar</button>
        </>}
        {item.situacao === 'AGUARDANDO_PAGAMENTO' && <button type="button" className="secondary-button" onClick={() => ask(item.id_contratacao, 'liberar')}>Liberar data</button>}
        {paid && upcoming && <button type="button" className="secondary-button compact" onClick={() => saveToCalendar(item)}><Icon name="calendar" size={16} /> Adicionar ao calendário</button>}
      </div>
    </div>
  </article>;
}

/** Contratações do próprio guia em forma de agenda: hoje, aguardando resposta, próximos e encerrados. */
export default function GuideBookings() {
  const [items, setItems] = useState<GuideBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState<{ id: string; action: Action } | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const alive = useRef(true);
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { const rows = await api.guideBookings(); if (alive.current) setItems(rows); }
    catch (e) { if (alive.current) setError(messageOf(e)); }
    finally { if (alive.current) setLoading(false); }
  }, []);
  useEffect(() => { alive.current = true; void load(); return () => { alive.current = false; }; }, [load]);
  async function answer() {
    if (!pending || busy) return;
    setBusy(true); setError(''); setNotice('');
    try { await api.answerBooking(pending.id, pending.action); setNotice(ACTIONS[pending.action].done); setPending(null); await load(); }
    catch (e) { setError(messageOf(e)); }
    finally { setBusy(false); }
  }
  const today = localToday();
  const agenda = guideAgenda(items, today);
  const ask = (id: string, action: Action) => { setError(''); setPending({ id, action }); };

  const group = (id: string, title: string, list: GuideBooking[], empty: string) => <section className="flex flex-col gap-3" aria-labelledby={id}>
    <h3 id={id} className="stay-agenda-title">{title} <span className="stay-agenda-count">{list.length}</span></h3>
    {list.length ? list.map(item => <BookingCard key={item.id_contratacao} item={item} today={today} ask={ask} />) : <p className="text-sm text-gray-500">{empty}</p>}
  </section>;

  return <section className="flex flex-col gap-5" aria-labelledby="contratacoes-guia">
    <h2 id="contratacoes-guia" className="font-display font-bold text-lg">Contratações</h2>
    <p className="text-sm text-gray-600">Sua agenda de passeios. Clientes pedem passeios pela sua página no catálogo e você atende um passeio por dia: ao aceitar, a data fica reservada e o cliente paga pelo Mercado Pago. Os contatos do cliente aparecem depois do pagamento.</p>
    {notice && <p role="status" className="notice">{notice}</p>}
    {loading && <p role="status" className="text-sm text-gray-500">Consultando suas contratações…</p>}
    {error && !pending && <ErrorNotice message={error} retry={() => void load()} />}
    {!loading && !items.length && !error && <Empty>Nenhuma solicitação de passeio por enquanto.</Empty>}
    {items.length > 0 && <>
      <dl className="stay-tiles" aria-label="Resumo da agenda">
        <div><dt>Hoje</dt><dd>{agenda.hoje.length}</dd></div>
        <div><dt>Aguardando resposta</dt><dd>{agenda.aguardando.length}</dd></div>
        <div><dt>Próximos</dt><dd>{agenda.proximos.length}</dd></div>
      </dl>
      {group('agenda-hoje', 'Hoje', agenda.hoje, 'Nenhum passeio hoje.')}
      {group('agenda-aguardando', 'Aguardando sua resposta', agenda.aguardando, 'Nenhuma solicitação nova.')}
      {group('agenda-proximos', 'Próximos passeios', agenda.proximos, 'Nenhum passeio aceito nos próximos dias.')}
      {agenda.encerrados.length > 0 && <section className="flex flex-col gap-3" aria-labelledby="agenda-encerrados">
        <h3 id="agenda-encerrados" className="stay-agenda-title">Passados e encerrados <span className="stay-agenda-count">{agenda.encerrados.length}</span></h3>
        <button type="button" className="secondary-button self-start" aria-expanded={showPast} onClick={() => setShowPast(value => !value)}>{showPast ? 'Ocultar' : 'Mostrar'} passados e encerrados</button>
        {showPast && agenda.encerrados.map(item => <BookingCard key={item.id_contratacao} item={item} today={today} ask={ask} />)}
      </section>}
    </>}
    {pending && <ConfirmDialog title={ACTIONS[pending.action].title} busy={busy} onDismiss={() => setPending(null)}>
      <p className="text-sm text-gray-600">{ACTIONS[pending.action].text}</p>
      {error && <ErrorNotice message={error} />}
      <button autoFocus className="secondary-button" disabled={busy} onClick={() => setPending(null)}>Voltar</button>
      <button className="primary-button" disabled={busy} onClick={() => void answer()}>{busy ? 'Enviando…' : ACTIONS[pending.action].confirm}</button>
    </ConfirmDialog>}
  </section>;
}
