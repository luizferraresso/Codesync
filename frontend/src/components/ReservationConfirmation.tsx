import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { messageOf } from '../api/client';
import type { ReservationRecord } from '../api/types';
import { useAuth } from '../context/AuthContext';
import { localToday } from '../lib/stay';
import Icon from './Icon';
import { ErrorNotice } from './Page';
import { CalendarButton, NextSteps, StayCard, TourSummary } from './StaySummary';

/** Confirmação depois do pagamento aprovado: celebra, resume a estadia (ou o passeio) e mostra os próximos passos. */
export default function ReservationConfirmation({ reservationId }: { reservationId: string }) {
  const { user } = useAuth();
  const [r, setR] = useState<ReservationRecord | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    api.reservation(reservationId, controller.signal).then(setR).catch(e => { if (!controller.signal.aborted) setError(messageOf(e)); });
    return () => controller.abort();
  }, [reservationId, attempt]);
  // Leva o foco ao título quando a confirmação aparece (leitores de tela anunciam a conquista).
  useEffect(() => { if (r) heading.current?.focus(); }, [r]);
  const first = user?.nome?.trim().split(/\s+/)[0];
  const tour = r?.passeio;
  const canHireGuide = r && !tour && r.checkout.slice(0, 10) > localToday();
  return <section className="stay-confirmation" aria-labelledby="confirmacao-titulo">
    <div className="stay-celebrate">
      <div className="stay-celebrate-mark" aria-hidden="true">
        <span className="stay-spark s1" /><span className="stay-spark s2" /><span className="stay-spark s3" /><span className="stay-spark s4" /><span className="stay-spark s5" />
        <span className="stay-celebrate-check"><Icon name="check" size={34} /></span>
      </div>
      <h2 id="confirmacao-titulo" ref={heading} tabIndex={-1} className="stay-celebrate-title">{tour ? 'Passeio confirmado!' : 'Reserva confirmada!'}</h2>
      <p className="stay-celebrate-text">{first ? `Tudo certo, ${first}. ` : 'Tudo certo. '}{tour ? 'Seu passeio está garantido e o guia já pode combinar os detalhes com você.' : 'Sua estadia está garantida. Agora é só aproveitar a viagem.'}</p>
      <p className="stay-celebrate-note"><Icon name="shield" size={16} /> Pagamento aprovado pelo Mercado Pago</p>
    </div>
    {error && <ErrorNotice message={`Pagamento aprovado, mas não foi possível carregar os detalhes: ${error}`} retry={() => setAttempt(n => n + 1)} />}
    {!r && !error && <p role="status" className="text-sm text-gray-500 text-center">Carregando os detalhes da sua reserva…</p>}
    {r && <>
      {tour ? <TourSummary r={r} /> : <StayCard r={r} />}
      <NextSteps r={r} />
      <div className="stay-cta">
        <Link to={`/app/reservations/${r.id_reserva}`} className="primary-button text-center">{tour ? 'Ver meu passeio' : 'Ver minha reserva'}</Link>
        <CalendarButton r={r} />
        {canHireGuide && <Link to={`/app/guides?de=${r.checkin.slice(0, 10)}&ate=${r.checkout.slice(0, 10)}`} className="secondary-button text-center">Contratar guia para esta estadia</Link>}
        <Link to="/app/home" className="stay-link-button">Voltar ao início</Link>
      </div>
    </>}
  </section>;
}
