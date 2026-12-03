import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { ApiError, messageOf } from '../api/client';
import type { HotelRecord, ReservationRecord, RoomRecord } from '../api/types';
import { Empty, ErrorNotice, Page } from '../components/Page';
import { parseSearch, searchError } from '../lib/search';
import { draftError } from '../lib/validation';
import { money, plural, reservationState, roomFacts, shortDate, timeRange, tourState } from '../lib/format';
import ConfirmDialog from '../components/ConfirmDialog';
import Icon from '../components/Icon';
import { PayButton, usePaymentConfig } from './PaymentScreens';
import { MAX_NIGHTS, estimate, nightsBetween } from '../lib/payment';

const payable = (r: ReservationRecord) => r.status_codigo === 'PENDENTE' && Number(r.valor_total) > 0;

/** Passeio com guia: reserva própria, paga só depois do aceite do guia. */
function TourCard({ r, paymentsOn, onCancel }: { r: ReservationRecord; paymentsOn: boolean; onCancel: () => void }) {
  const tour = r.passeio!;
  const state = tourState(tour.situacao);
  return <article className="card flex flex-col gap-3" aria-label={`Passeio #${r.id_reserva}`}>
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-lg font-semibold">Passeio #{r.id_reserva}</h2><span className={`status-badge reservation-${state.tone}`}>{state.label}</span></div>
    <p className="text-xs text-gray-500">{state.help}</p>
    <p className="text-sm font-semibold text-gray-800">Guia {tour.guia_nome} · <Link className="text-violet-700 underline" to={`/app/guide/${tour.id_guia}`}>ver perfil</Link></p>
    <p className="text-gray-700 text-sm">{shortDate(tour.data_servico)} · {timeRange(tour.horario_inicio, tour.horario_fim)} · {plural(r.quantidade_hospedes, 'pessoa', 'pessoas')}</p>
    <p className="font-semibold text-2xl text-gray-900">{money(r.valor_total)}</p>
    {tour.contato_guia && <p className="text-sm text-gray-700">Contato do guia: {[tour.contato_guia.email, tour.contato_guia.telefone].filter(Boolean).join(' · ') || 'não informado'}</p>}
    <p className="text-xs text-gray-500 break-all">Protocolo: {r.codigo_confirmacao}</p>
    <Link to={`/app/reservations/${r.id_reserva}`} className="stay-details-link">Ver detalhes do passeio</Link>
    {r.observacoes && <p className="text-sm text-gray-600 whitespace-pre-wrap">Mensagem ao guia: {r.observacoes}</p>}
    {paymentsOn && tour.situacao === 'AGUARDANDO_PAGAMENTO' && <PayButton reservationId={String(r.id_reserva)} label="Pagar passeio com Mercado Pago" />}
    {paymentsOn && ['AGUARDANDO_PAGAMENTO', 'PAGA'].includes(tour.situacao) && <Link to={`/app/payment-status?reserva=${r.id_reserva}`} className="secondary-button text-center">Verificar pagamento</Link>}
    {r.status_codigo === 'PENDENTE' && tour.situacao !== 'VENCIDA' && <button onClick={onCancel} className="text-red-700 border border-red-100 rounded-xl py-3 text-sm font-semibold">Cancelar passeio</button>}
  </article>;
}

export function ReservationsListScreen() {
  const [items, setItems] = useState<ReservationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const config = usePaymentConfig();
  const alive = useRef(true);
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { const rows = await api.reservations(); if (alive.current) setItems(rows); }
    catch (e) { if (alive.current) setError(messageOf(e)); }
    finally { if (alive.current) setLoading(false); }
  }, []);
  useEffect(() => { alive.current = true; void load(); return () => { alive.current = false; }; }, [load]);
  async function cancel() {
    if (!cancelId || busy) return;
    setBusy(true); setError(''); setNotice('');
    try { await api.cancelDraft(cancelId); setCancelId(null); setNotice('Reserva cancelada com sucesso.'); await load(); }
    catch (e) { setError(messageOf(e)); }
    finally { setBusy(false); }
  }
  return <Page title="Minhas reservas"><div className="flex flex-wrap gap-3"><Link to="/app/home" className="primary-button text-center">Escolher hospedagem e quarto</Link>
    <Link to="/app/booking" className="secondary-button text-center">Criar rascunho de reserva</Link>
    </div>
    <p className="notice">Escolha um quarto na página da hospedagem para reservar com o valor calculado.{config?.habilitado ? ' O pagamento é feito pelo Mercado Pago (ambiente de teste).' : ' O pagamento online ainda não está disponível.'} A disponibilidade nas datas é conferida ao reservar. Passeios com guia aparecem aqui como reservas separadas.</p>
    {notice && <p role="status" className="notice">{notice}</p>}
    {loading && <p role="status" className="text-sm text-gray-500">Consultando suas reservas…</p>}
    {error && <ErrorNotice message={error} retry={() => void load()} />}
    {!loading && !error && (items.length ? items.map(r => r.passeio ? <TourCard key={r.id_reserva} r={r} paymentsOn={Boolean(config?.habilitado)} onCancel={() => { setCancelId(String(r.id_reserva)); setError(''); }} /> : <article key={r.id_reserva} className="card flex flex-col gap-3">
      {(() => { const state = reservationState(r.status_codigo, r.valor_total); return <><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-lg font-semibold">Reserva #{r.id_reserva}</h2><span className={`status-badge reservation-${state.tone}`}>{state.label}</span></div><p className="text-xs text-gray-500">{state.help}</p></>; })()}
      {r.itens?.map(item => <p key={item.id_tipo_quarto} className="text-sm font-semibold text-gray-800">{item.hotel_nome} · {item.quarto_nome}{item.quantidade > 1 ? ` · ${plural(item.quantidade, 'quarto', 'quartos')}` : ''}</p>)}
      <p className="text-gray-700 text-sm">{shortDate(r.checkin)} → {shortDate(r.checkout)} · {plural(nightsBetween(r.checkin.slice(0, 10), r.checkout.slice(0, 10)), 'noite', 'noites')}</p>
      <p className="text-sm text-gray-500">{plural(r.quantidade_hospedes, 'hóspede', 'hóspedes')}</p>
      {Number(r.valor_total) > 0 ? <p className="font-semibold text-2xl text-gray-900">{money(r.valor_total)}</p> : <p className="text-sm text-gray-500">Rascunho sem quarto escolhido</p>}
      <p className="text-xs text-gray-500 break-all">Protocolo: {r.codigo_confirmacao}</p>
      <Link to={`/app/reservations/${r.id_reserva}`} className="stay-details-link">Ver detalhes da reserva</Link>
      {r.observacoes && <p className="text-sm text-gray-600 whitespace-pre-wrap">{r.observacoes}</p>}
      {payable(r) && config?.habilitado && <PayButton reservationId={String(r.id_reserva)} />}
      {Number(r.valor_total) > 0 && config?.habilitado && <Link to={`/app/payment-status?reserva=${r.id_reserva}`} className="secondary-button text-center">Verificar pagamento</Link>}
      {Number(r.valor_total) > 0 && r.status_codigo !== 'CANCELADA' && r.checkout.slice(0, 10) > new Date().toISOString().slice(0, 10) && <Link to={`/app/guides?de=${r.checkin.slice(0, 10)}&ate=${r.checkout.slice(0, 10)}`} className="secondary-button text-center">Contratar guia para esta estadia</Link>}
      {r.status_codigo === 'PENDENTE' && <button onClick={() => { setCancelId(String(r.id_reserva)); setError(''); }} className="text-red-700 border border-red-100 rounded-xl py-3 text-sm font-semibold">Cancelar reserva</button>}
    </article>) : <Empty>Você ainda não tem reservas. Escolha uma hospedagem e um quarto para começar.</Empty>)}
    {cancelId && <ConfirmDialog title={`Cancelar reserva #${cancelId}?`} busy={busy} onDismiss={() => setCancelId(null)}>
        <p className="text-sm text-gray-600">O cancelamento será registrado e não pode ser desfeito. Reservas com pagamento em andamento ou aprovado não podem ser canceladas por aqui.</p>
        {error && <ErrorNotice message={error} />}
        <button autoFocus className="secondary-button" disabled={busy} onClick={() => setCancelId(null)}>Manter reserva</button><button className="primary-button" disabled={busy} onClick={() => void cancel()}>{busy ? 'Cancelando…' : 'Confirmar cancelamento'}</button>
    </ConfirmDialog>}
  </Page>;
}

export function DraftScreen() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const roomId = params.get('quarto');
  const parsed = parseSearch(params);
  const initial = searchError(parsed) ? {} : parsed;
  const validRoom = roomId !== null && /^[1-9]\d{0,19}$/.test(roomId);
  const [room, setRoom] = useState<RoomRecord | null>(null);
  const [hotel, setHotel] = useState<HotelRecord | null>(null);
  const [roomError, setRoomError] = useState('');
  const [checkin, setCheckin] = useState(initial.checkin ?? '');
  const [checkout, setCheckout] = useState(initial.checkout ?? '');
  const [guests, setGuests] = useState(initial.hospedes ?? 1);
  const [rooms, setRooms] = useState(1);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [created, setCreated] = useState<ReservationRecord | null>(null);
  const config = usePaymentConfig();
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  useEffect(() => {
    if (!validRoom) return;
    const controller = new AbortController();
    (async () => {
      try {
        const found = await api.room(roomId, controller.signal);
        if (controller.signal.aborted) return;
        setRoom(found);
        setRooms(Math.min(10, Math.max(1, Math.ceil((initial.hospedes ?? 1) / found.capacidade))));
        setHotel(await api.hotel(String(found.id_hotel), controller.signal));
      } catch (e) { if (!controller.signal.aborted) setRoomError(messageOf(e)); }
    })();
    return () => controller.abort();
  }, [roomId, validRoom]);
  const quote = room && checkin && checkout ? estimate(room.valor_diaria, checkin, checkout, rooms) : null;
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (loading || created) return;
    setError('');
    const invalid = draftError(checkin, checkout, guests);
    if (invalid) { setError(invalid); return; }
    if (room) {
      if (nightsBetween(checkin, checkout) > MAX_NIGHTS) { setError(`A reserva pode ter no máximo ${MAX_NIGHTS} noites.`); return; }
      if (guests > room.capacidade * rooms) { setError(`Este quarto acomoda até ${plural(room.capacidade, 'hóspede', 'hóspedes')} por unidade. Ajuste os hóspedes ou a quantidade de quartos.`); return; }
    }
    setLoading(true);
    try {
      setCreated(await api.createDraft({ checkin, checkout, quantidade_hospedes: guests, observacoes: notes || null,
        ...(room ? { id_tipo_quarto: String(room.id_tipo_quarto), quantidade_quartos: rooms } : {}) }));
    }
    catch (e) { setError(e instanceof ApiError && e.code === 'QUARTO_SEM_VAGA' ? 'Este quarto não está mais livre nessas datas. Escolha outras datas ou outro quarto.' : messageOf(e)); }
    finally { setLoading(false); }
  }
  if (created) {
    const priced = Number(created.valor_total) > 0;
    return <Page title={priced ? 'Reserva criada' : 'Planejar reserva'} back="/app/reservations">
      <div className="card text-center flex flex-col items-center gap-4"><div className="payment-result-icon"><Icon name="check" size={32}/></div>
        <h2 className="font-display text-xl font-bold">{priced ? 'Reserva aguardando pagamento' : 'Rascunho salvo'}</h2>
        {priced ? <>
          {created.itens?.map(item => <p key={item.id_tipo_quarto} className="text-sm text-gray-600">{item.hotel_nome} · {item.quarto_nome} · {plural(item.quantidade, 'quarto', 'quartos')}</p>)}
          <p className="text-sm text-gray-600">{shortDate(created.checkin)} → {shortDate(created.checkout)}</p>
          <p role="status" className="font-bold text-gray-900 text-3xl">{money(created.valor_total)}</p>
          <p className="text-xs text-gray-500">Valor calculado pelo servidor. A reserva só é confirmada depois que o Mercado Pago aprovar o pagamento.</p>
          {config?.habilitado ? <PayButton reservationId={String(created.id_reserva)} /> : <p className="notice">O pagamento online ainda não está disponível. Sua reserva fica pendente em Minhas reservas.</p>}
        </> : <p role="status" className="text-sm text-gray-600">Seu rascunho #{created.id_reserva} está pendente. Nenhuma hospedagem foi reservada e nenhum pagamento foi realizado.</p>}
        <p className="text-xs text-violet-600 break-all">Protocolo: {created.codigo_confirmacao}</p>
        <button onClick={() => navigate('/app/reservations', { replace: true })} className="secondary-button w-full">Ver minhas reservas</button>
      </div>
    </Page>;
  }
  return <Page title={room ? 'Reservar quarto' : 'Planejar reserva'} back={room ? `/app/hotel/${room.id_hotel}/room/${room.id_tipo_quarto}` : '/app/reservations'}>
    {validRoom ? (roomError ? <ErrorNotice message={roomError} /> : !room ? <p role="status" className="text-sm text-gray-500">Carregando o quarto…</p> :
      <section className="card flex flex-col gap-1">
        <p className="text-xs text-gray-500">{hotel?.nome ?? 'Hospedagem'}</p>
        <h2 className="font-display font-bold text-lg">{room.nome}</h2>
        <p className="text-sm text-gray-600">{roomFacts(room).join(' · ')} · {money(room.valor_diaria)} / diária</p>
      </section>)
      : <p className="notice">Salve suas datas e a quantidade de hóspedes como rascunho. Para reservar com valor e pagamento, escolha um quarto na página da hospedagem.</p>}
    {(!validRoom || room) && <form onSubmit={save} className="card flex flex-col gap-5">
      {error && <ErrorNotice message={error} />}
      <div className="booking-grid"><label className="field-label">Check-in<input className="form-input mt-2" type="date" value={checkin} min={tomorrow} onChange={e => setCheckin(e.target.value)} required /></label>
      <label className="field-label">Check-out<input className="form-input mt-2" type="date" value={checkout} min={checkin || tomorrow} onChange={e => setCheckout(e.target.value)} required /></label>
      </div><div className="booking-grid">
      <label className="field-label">Hóspedes<input className="form-input mt-2" type="number" min={1} max={100} value={guests} onChange={e => setGuests(Number(e.target.value))} required /></label>
      {room && <label className="field-label">Quantidade de quartos<input className="form-input mt-2" type="number" min={1} max={Math.max(1, Math.min(10, room.quantidade_disponivel))} value={rooms} onChange={e => setRooms(Number(e.target.value))} required /></label>}
      </div>
      <label className="field-label">Observações (opcional)<textarea rows={4} maxLength={2000} className="form-input mt-2 resize-y" value={notes} onChange={e => setNotes(e.target.value)} /></label>
      {room && <section className="booking-summary" aria-labelledby="resumo-reserva" aria-live="polite">
        <h2 id="resumo-reserva">Resumo antes de salvar</h2>
        <dl>
          <div><dt>Hospedagem</dt><dd>{hotel?.nome ?? 'Hospedagem'}</dd></div>
          <div><dt>Quarto</dt><dd>{room.nome}</dd></div>
          <div><dt>Datas</dt><dd>{checkin && checkout ? `${shortDate(checkin)} → ${shortDate(checkout)}` : 'Escolha a entrada e a saída'}</dd></div>
          <div><dt>Noites</dt><dd>{quote ? plural(quote.nights, 'noite', 'noites') : '—'}</dd></div>
          <div><dt>Hóspedes</dt><dd>{guests > 0 ? plural(guests, 'hóspede', 'hóspedes') : '—'}</dd></div>
          <div><dt>Quartos</dt><dd>{plural(rooms, 'quarto', 'quartos')}</dd></div>
          <div><dt>Diária</dt><dd>{money(room.valor_diaria)}</dd></div>
          <div className="is-total"><dt>Estimativa total</dt><dd>{quote ? money(quote.total) : '—'}</dd></div>
        </dl>
        {quote && <p className="text-sm text-gray-700">Estimativa: {quote.nights} noite(s) × {rooms} quarto(s) = <strong>{money(quote.total)}</strong>. O valor final é calculado pelo servidor.</p>}
        <p className="text-xs text-gray-500">Ao salvar, a reserva fica <strong>aguardando pagamento</strong>; ela só é confirmada depois que o pagamento for aprovado. A disponibilidade nas datas é conferida ao reservar.</p>
      </section>}
      {!room && <p className="text-xs text-gray-500">Um rascunho guarda só as datas e os hóspedes: não escolhe quarto, não tem valor e não reserva nada.</p>}
      <button className="primary-button" disabled={loading}>{loading ? 'Salvando…' : room ? 'Reservar' : 'Salvar rascunho'}</button>
    </form>}
  </Page>;
}
