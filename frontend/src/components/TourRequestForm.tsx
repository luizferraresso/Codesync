import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { ApiError, messageOf } from '../api/client';
import type { GuideRecord, ReservationRecord } from '../api/types';
import { useAuth } from '../context/AuthContext';
import { money, plural, shortDate, timeRange } from '../lib/format';
import { newKey } from '../lib/payment';
import { ErrorNotice } from './Page';

const isoDay = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const validDay = (value: string | null) => (value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '');

/**
 * Solicitação de passeio com o guia. O guia é independente da hospedagem: a solicitação vira uma reserva
 * própria, que o guia aceita ou recusa; depois do aceite o cliente paga o passeio pelo Mercado Pago.
 * O valor exibido é a diária publicada; o servidor recalcula e grava o valor da solicitação.
 */
export default function TourRequestForm({ guide }: { guide: GuideRecord }) {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // Atalho "Contratar guia para esta estadia": as datas da hospedagem chegam como sugestão.
  const stayFrom = validDay(params.get('de')), stayTo = validDay(params.get('ate'));
  const min = isoDay(1), max = isoDay(180);
  const suggested = stayFrom && stayFrom >= min && stayFrom <= max ? stayFrom : '';
  const [date, setDate] = useState(suggested);
  const [people, setPeople] = useState(1);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<ReservationRecord | null>(null);
  const key = useRef<string | null>(null);

  if (!guide.contratavel) return <p className="notice">Este guia ainda não recebe solicitações de passeio pelo HospedJá.</p>;
  if (!user) return <section className="card flex flex-col gap-3" aria-labelledby="solicitar-passeio">
    <h2 id="solicitar-passeio" className="detail-section-title">Solicitar passeio</h2>
    <p className="text-sm text-gray-600">Entre na sua conta para pedir um passeio com {guide.nome}. Diária de referência: <strong>{money(guide.valor_diaria ?? 0)}</strong>.</p>
    <Link className="primary-button text-center" to="/login" state={{ from: location.pathname + location.search }}>Entrar para solicitar</Link>
  </section>;

  if (created) return <section className="card flex flex-col gap-3" aria-live="polite">
    <h2 className="detail-section-title">Solicitação enviada</h2>
    <p role="status" className="text-sm text-gray-700">Seu pedido de passeio com {guide.nome} em {shortDate(created.passeio?.data_servico ?? date)} foi enviado. O guia vai aceitar ou recusar; depois do aceite, você paga {money(created.valor_total)} pelo Mercado Pago em Minhas reservas.</p>
    <p className="text-xs text-violet-600 break-all">Protocolo: {created.codigo_confirmacao}</p>
    <button type="button" className="primary-button" onClick={() => navigate('/app/reservations')}>Ver minhas reservas</button>
  </section>;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (!date || date < min || date > max) { setError('Escolha uma data a partir de amanhã e em até 180 dias.'); return; }
    if (start && end && end <= start) { setError('O horário de fim precisa ser depois do início.'); return; }
    setBusy(true);
    key.current ??= newKey();
    try {
      setCreated(await api.requestTour({ id_guia: String(guide.id_guia), data_servico: date, quantidade_pessoas: people,
        ...(start ? { horario_inicio: start } : {}), ...(end ? { horario_fim: end } : {}), observacoes: notes.trim() || null }, key.current));
    } catch (e) {
      // Erro de regra (dia ocupado, duplicada...) libera uma nova tentativa com outra chave.
      if (e instanceof ApiError && e.status < 500) key.current = null;
      setError(messageOf(e));
    } finally { setBusy(false); }
  }

  return <form onSubmit={submit} className="card flex flex-col gap-4" aria-labelledby="solicitar-passeio">
    <h2 id="solicitar-passeio" className="detail-section-title">Solicitar passeio</h2>
    <p className="text-sm text-gray-600">O guia atende um passeio por dia. Você pode contratar com ou sem hospedagem; o pedido vira uma reserva própria, separada da hospedagem.</p>
    {stayFrom && stayTo && <p className="notice">Sua estadia: {shortDate(stayFrom)} → {shortDate(stayTo)}. Escolha um dia desse período.</p>}
    {error && <ErrorNotice message={error} />}
    <div className="booking-grid">
      <label className="field-label">Data do passeio<input className="form-input mt-2" type="date" value={date} min={min} max={max} onChange={e => setDate(e.target.value)} required /></label>
      <label className="field-label">Pessoas<input className="form-input mt-2" type="number" min={1} max={50} value={people} onChange={e => setPeople(Number(e.target.value))} required /></label>
    </div>
    <div className="booking-grid">
      <label className="field-label">Início (opcional)<input className="form-input mt-2" type="time" value={start} onChange={e => setStart(e.target.value)} /></label>
      <label className="field-label">Fim (opcional)<input className="form-input mt-2" type="time" value={end} onChange={e => setEnd(e.target.value)} /></label>
    </div>
    <label className="field-label">Mensagem ao guia (opcional)<textarea rows={3} maxLength={1000} className="form-input mt-2 resize-y" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Roteiro desejado, ponto de encontro, idiomas…" /></label>
    <section className="booking-summary" aria-labelledby="resumo-passeio">
      <h3 id="resumo-passeio">Resumo</h3>
      <dl>
        <div><dt>Guia</dt><dd>{guide.nome}</dd></div>
        <div><dt>Data</dt><dd>{date ? shortDate(date) : 'Escolha o dia'}</dd></div>
        <div><dt>Horário</dt><dd>{timeRange(start, end)}</dd></div>
        <div><dt>Pessoas</dt><dd>{people > 0 ? plural(people, 'pessoa', 'pessoas') : '—'}</dd></div>
        <div className="is-total"><dt>Valor (1 diária)</dt><dd>{money(guide.valor_diaria ?? 0)}</dd></div>
      </dl>
      <p className="text-xs text-gray-500">Nada é cobrado agora. Depois que o guia aceitar, você paga pelo Mercado Pago (ambiente de teste) em Minhas reservas. O valor final é o calculado pelo servidor.</p>
    </section>
    <button className="primary-button" disabled={busy}>{busy ? 'Enviando…' : 'Solicitar passeio'}</button>
  </form>;
}
