import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { api } from '../api';
import { ApiError, messageOf } from '../api/client';
import type { PaymentConfig, PaymentState } from '../api/types';
import { ErrorNotice, Page } from '../components/Page';
import UnavailableScreen from './UnavailableScreen';
import { money } from '../lib/format';
import { newKey, safeCheckoutUrl } from '../lib/payment';
import Icon from '../components/Icon';
import ReservationConfirmation from '../components/ReservationConfirmation';

export function usePaymentConfig() {
  const [config, setConfig] = useState<PaymentConfig | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    api.paymentConfig(controller.signal).then(setConfig).catch(() => {
      if (!controller.signal.aborted) setConfig({ habilitado: false, provedor: 'MERCADO_PAGO', modo_teste: true });
    });
    return () => controller.abort();
  }, []);
  return config;
}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
// Redireciona para o Checkout Pro. A chave é criada uma vez por tentativa: cliques repetidos reaproveitam a mesma.
export function PayButton({ reservationId, label = 'Pagar com Mercado Pago', redirect = (url: string) => window.location.assign(url) }:
  { reservationId: string; label?: string; redirect?: (url: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = useRef<string | null>(null);
  async function pay() {
    if (busy) return;
    setBusy(true); setError('');
    key.current ??= newKey();
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          const result = await api.startCheckout(reservationId, key.current);
          const url = safeCheckoutUrl(result.checkout_url);
          if (!url) throw new ApiError(502, 'URL_INVALIDA', 'O endereço de pagamento recebido é inválido.');
          redirect(url);
          return;
        } catch (e) {
          // Outra aba ou clique está preparando o mesmo pagamento: espera e pergunta de novo.
          if (e instanceof ApiError && e.code === 'CHECKOUT_EM_ANDAMENTO' && attempt < 3) { await wait(2000); continue; }
          throw e;
        }
      }
    } catch (e) {
      if (e instanceof ApiError && e.code === 'IDEMPOTENCIA_REUTILIZADA') key.current = null;
      setError(messageOf(e));
      setBusy(false);
    }
  }
  return <div className="flex flex-col gap-2">
    {error && <ErrorNotice message={error} />}
    <button type="button" className="primary-button" disabled={busy} onClick={() => void pay()}>{busy ? 'Abrindo o Mercado Pago…' : label}</button>
  </div>;
}

const statusText: Record<string, { title: string; text: string; tone: string }> = {
  APROVADO: { title: 'Pagamento aprovado', text: 'O Mercado Pago confirmou o pagamento e sua reserva está confirmada.', tone: 'text-emerald-700' },
  ESTORNADO: { title: 'Reembolso confirmado', text: 'A devolução total foi confirmada pelo Mercado Pago e a reserva foi cancelada. O prazo de crédito depende do meio de pagamento.', tone: 'text-gray-700' },
  PENDENTE: { title: 'Pagamento em processamento', text: 'Ainda não recebemos a confirmação do Mercado Pago. Pix e boleto podem levar alguns minutos; consulte novamente.', tone: 'text-amber-700' },
  RECUSADO: { title: 'Pagamento recusado', text: 'O Mercado Pago recusou a última tentativa. Se você pagou depois na mesma página do Mercado Pago, use “Consultar novamente”; caso contrário, pode tentar de novo.', tone: 'text-red-700' },
  EXPIRADO: { title: 'Tentativa expirada', text: 'O link de pagamento venceu sem pagamento confirmado. Você pode iniciar um novo pagamento.', tone: 'text-gray-700' },
};

export function PaymentStatusScreen() {
  const [params] = useSearchParams();
  const id = params.get('reserva') ?? '';
  const valid = /^[1-9]\d{0,19}$/.test(id);
  const [state, setState] = useState<PaymentState | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const alive = useRef(true);
  const load = useCallback(async () => {
    if (!valid) return;
    setLoading(true); setError('');
    try { const next = await api.paymentStatus(id); if (alive.current) setState(next); }
    catch (e) { if (alive.current) setError(messageOf(e)); }
    finally { if (alive.current) setLoading(false); }
  }, [id, valid]);
  useEffect(() => { alive.current = true; void load(); return () => { alive.current = false; }; }, [load]);
  // Logo após voltar do checkout a aprovação pode demorar alguns segundos: consulta mais algumas vezes.
  const polls = useRef(0);
  useEffect(() => {
    if (state?.pagamento?.status !== 'PENDENTE' || polls.current >= 5) return;
    const timer = setTimeout(() => { polls.current += 1; void load(); }, 4000);
    return () => clearTimeout(timer);
  }, [state, load]);
  if (!valid) return <UnavailableScreen title="Pagamento" message="Reserva não informada. Consulte o pagamento em Minhas reservas." />;
  const payment = state?.pagamento;
  const info = state?.requer_revisao ? {title:'Pagamento recebido, reserva em revisão',text:'O pagamento foi registrado. A confirmação do serviço exige análise administrativa. Você pode solicitar a análise de um estorno total.',tone:'text-amber-700'} : payment ? statusText[payment.status] ?? statusText.PENDENTE : null;
  const approved = Boolean(state && payment?.status === 'APROVADO' && ['CONFIRMADA', 'CONCLUIDA'].includes(state.status_reserva));
  const canRetry = state?.status_reserva === 'PENDENTE' && state.pagamentos_habilitados && (!payment || ['RECUSADO', 'EXPIRADO'].includes(payment.status));
  return <Page title="Pagamento da reserva" back="/app/reservations">
    {loading && !state && <p role="status" className="text-sm text-gray-500">Consultando o pagamento no Mercado Pago…</p>}
    {error && <ErrorNotice message={error} retry={() => void load()} />}
    {/* Pagamento aprovado e reserva confirmada: confirmação com a estadia e os próximos passos. */}
    {state && approved && <ReservationConfirmation reservationId={state.id_reserva} />}
    {state && !approved && <section className="card flex flex-col gap-5" aria-live="polite">
      <div className={`payment-result-icon ${info?.tone || ''}`}><Icon name={payment?.status === 'APROVADO' ? 'check' : payment?.status === 'RECUSADO' ? 'shield' : 'calendar'} size={30}/></div>
      <p className="text-xs text-gray-500">Reserva #{state.id_reserva} · {money(state.valor_total)}</p>
      {info ? <>
        <h2 className={`font-display text-xl font-bold ${info.tone}`}>{info.title}</h2>
        <p className="text-sm text-gray-600">{info.text}</p>
      </> : <p className="text-sm text-gray-600">Nenhum pagamento foi iniciado para esta reserva.</p>}
      <p className="text-sm">Situação da reserva: <strong>{state.status_reserva}</strong></p>
      {state.consulta === 'INDISPONIVEL' && <p className="notice">O Mercado Pago não respondeu agora. Mostramos a última situação registrada; tente novamente em instantes.</p>}
      {payment && ['PENDENTE', 'RECUSADO'].includes(payment.status) && <button type="button" className="secondary-button" disabled={loading} onClick={() => { polls.current = 0; void load(); }}>{loading ? 'Consultando…' : 'Consultar novamente'}</button>}
      {canRetry && <PayButton reservationId={state.id_reserva} label={payment ? 'Tentar pagar novamente' : 'Pagar com Mercado Pago'} />}
      <Link to="/app/reservations" className="secondary-button text-center">Ver minhas reservas</Link>
    </section>}
    <p className="text-xs text-gray-500 mt-4">Ambiente de teste do Mercado Pago: use apenas a conta e os cartões de teste. Nenhum dado de cartão passa pelo HospedJá.</p>
  </Page>;
}

export function PaymentInfoScreen() {
  const config = usePaymentConfig();
  if (!config) return <Page title="Pagamentos"><p role="status" className="text-sm text-gray-500">Carregando…</p></Page>;
  if (!config.habilitado) return <UnavailableScreen title="Pagamentos"
    message="O pagamento de reservas ainda não está disponível. Nenhum dado de cartão é solicitado nem há cobrança nesta etapa." />;
  return <Page title="Pagamentos">
    <div className="card flex flex-col gap-3">
      <h2 className="font-display text-lg font-bold">Pagamento pelo Mercado Pago</h2>
      <p className="text-sm text-gray-600">Escolha um quarto, salve a reserva e pague em Minhas reservas. Você é levado ao checkout do Mercado Pago{config.modo_teste ? ' (ambiente de teste)' : ''}; o HospedJá nunca recebe dados do cartão.</p>
      {Capacitor.isNativePlatform() && <p className="notice">No aplicativo, o pagamento abre no navegador. Depois de pagar, volte ao app e use “Verificar pagamento” em Minhas reservas.</p>}
      <Link to="/app/reservations" className="primary-button text-center">Ir para minhas reservas</Link>
    </div>
  </Page>;
}
