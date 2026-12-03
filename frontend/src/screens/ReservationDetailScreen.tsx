import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { messageOf } from '../api/client';
import type { ReservationRecord } from '../api/types';
import { ErrorNotice, Page } from '../components/Page';
import { CalendarButton, NextSteps, StayCard, Timeline, TourSummary } from '../components/StaySummary';
import { reservationState, tourState } from '../lib/format';
import { localToday, relativeDay, stayTimeline, tourTimeline } from '../lib/stay';
import UnavailableScreen from './UnavailableScreen';
import { PayButton, usePaymentConfig } from './PaymentScreens';
import ReservationHistoryPanel from '../components/ReservationHistory';

/** Detalhe de uma reserva do próprio cliente: situação, estadia/passeio, linha do tempo e próximos passos. */
export default function ReservationDetailScreen() {
  const { id = '' } = useParams();
  const valid = /^[1-9]\d{0,19}$/.test(id);
  const [r, setR] = useState<ReservationRecord | null>(null);
  const [error, setError] = useState('');
  const config = usePaymentConfig();
  const alive = useRef(true);
  const load = useCallback(async () => {
    if (!valid) return;
    setError('');
    try { const next = await api.reservation(id); if (alive.current) setR(next); }
    catch (e) { if (alive.current) setError(messageOf(e)); }
  }, [id, valid]);
  useEffect(() => { alive.current = true; void load(); return () => { alive.current = false; }; }, [load]);
  if (!valid) return <UnavailableScreen title="Reserva" message="Reserva não encontrada. Consulte a lista em Minhas reservas." />;
  const today = localToday();
  const tour = r?.passeio;
  const state = r ? (tour ? tourState(tour.situacao) : reservationState(r.status_codigo, r.valor_total)) : null;
  const paid = r ? ['CONFIRMADA', 'CONCLUIDA'].includes(r.status_codigo) : false;
  const priced = r ? Number(r.valor_total) > 0 : false;
  const payable = r && config?.habilitado && r.status_codigo === 'PENDENTE' && priced && (!tour || tour.situacao === 'AGUARDANDO_PAGAMENTO');
  const startDate = r ? (tour ? tour.data_servico : r.checkin).slice(0, 10) : '';
  const upcoming = r && paid && startDate >= today;
  return <Page title={tour ? `Passeio #${id}` : `Reserva #${id}`} back="/app/reservations">
    {error && <ErrorNotice message={error} retry={() => void load()} />}
    {!r && !error && <p role="status" className="text-sm text-gray-500">Carregando a reserva…</p>}
    {r && state && <div className="stay-detail">
      <div className="stay-detail-head">
        <span className={`status-badge reservation-${state.tone}`}>{state.label}</span>
        {upcoming && <span className="stay-countdown">{relativeDay(startDate, today)}</span>}
        <p className="text-sm text-gray-600 w-full">{state.help}</p>
      </div>
      {tour ? <TourSummary r={r} /> : priced ? <StayCard r={r} /> : <section className="card"><p className="text-sm text-gray-600">Rascunho sem quarto escolhido: só as datas e os hóspedes foram salvos. Escolha um quarto na página da hospedagem para reservar com valor.</p></section>}
      <div className="stay-detail-grid">
        <section className="card flex flex-col gap-3" aria-labelledby="andamento">
          <h2 id="andamento" className="font-display font-bold text-lg">Andamento</h2>
          {tour ? <Timeline label="Andamento do passeio" steps={tourTimeline(tour.situacao, tour.data_servico, today)} />
            : <Timeline label="Andamento da reserva" steps={stayTimeline({ status: r.status_codigo, checkin: r.checkin, checkout: r.checkout, solicitadaEm: r.data_reserva, pagoEm: r.pago_em }, today)} />}
          {!tour && paid && <p className="text-xs text-gray-500">Check-in e conclusão são previstos pelas datas da reserva.</p>}
        </section>
        {paid && <NextSteps r={r} />}
      </div>
      {r.observacoes && <section className="card"><h2 className="font-semibold mb-1">{tour ? 'Mensagem ao guia' : 'Observações'}</h2><p className="text-sm text-gray-600 whitespace-pre-wrap">{r.observacoes}</p></section>}
      <ReservationHistoryPanel key={id} id={id} />
      <div className="stay-cta">
        {priced && <Link to={`/app/refunds/${id}`} className="secondary-button text-center">Solicitar ou acompanhar estorno</Link>}
        {payable && <PayButton reservationId={String(r.id_reserva)} label={tour ? 'Pagar passeio com Mercado Pago' : 'Pagar com Mercado Pago'} />}
        {priced && config?.habilitado && r.status_codigo !== 'CANCELADA' && !paid && <Link to={`/app/payment-status?reserva=${r.id_reserva}`} className="secondary-button text-center">Verificar pagamento</Link>}
        {paid && startDate >= today && <CalendarButton r={r} />}
        {!tour && priced && r.status_codigo !== 'CANCELADA' && r.checkout.slice(0, 10) > today && <Link to={`/app/guides?de=${r.checkin.slice(0, 10)}&ate=${r.checkout.slice(0, 10)}`} className="secondary-button text-center">Contratar guia para esta estadia</Link>}
        {r.status_codigo === 'PENDENTE' && <p className="text-xs text-gray-500">Para cancelar, use “Cancelar” em Minhas reservas.</p>}
        <Link to="/app/reservations" className="stay-link-button">Voltar para minhas reservas</Link>
      </div>
    </div>}
  </Page>;
}
