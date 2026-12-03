import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { messageOf } from '../api/client';
import type { GuideBooking } from '../api/types';
import { money, plural, shortDate, timeRange, tourState } from '../lib/format';
import ConfirmDialog from './ConfirmDialog';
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

/** Contratações do próprio guia (Área do guia): aceitar, recusar ou liberar a data antes do pagamento. */
export default function GuideBookings() {
  const [items, setItems] = useState<GuideBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState<{ id: string; action: Action } | null>(null);
  const [busy, setBusy] = useState(false);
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
  return <section className="flex flex-col gap-4" aria-labelledby="contratacoes-guia">
    <h2 id="contratacoes-guia" className="font-display font-bold text-lg">Contratações</h2>
    <p className="text-sm text-gray-600">Clientes pedem passeios pela sua página no catálogo. Você atende um passeio por dia: ao aceitar, a data fica reservada e o cliente paga pelo Mercado Pago. Os contatos do cliente aparecem depois do pagamento.</p>
    {notice && <p role="status" className="notice">{notice}</p>}
    {loading && <p role="status" className="text-sm text-gray-500">Consultando suas contratações…</p>}
    {error && !pending && <ErrorNotice message={error} retry={() => void load()} />}
    {!loading && !items.length && !error && <Empty>Nenhuma solicitação de passeio por enquanto.</Empty>}
    {items.map(item => {
      const state = tourState(item.situacao, 'guia');
      return <article key={item.id_contratacao} className="card flex flex-col gap-2" aria-label={`Contratação ${item.id_contratacao}`}>
        <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">{shortDate(item.data_servico)} · {item.cliente.nome}</h3><span className={`status-badge reservation-${state.tone}`}>{state.label}</span></div>
        <p className="text-xs text-gray-500">{state.help}</p>
        <p className="text-sm text-gray-700">{timeRange(item.horario_inicio, item.horario_fim)} · {plural(item.pessoas, 'pessoa', 'pessoas')} · {money(item.valor)}</p>
        {item.observacoes && <p className="text-sm text-gray-600 whitespace-pre-wrap">Mensagem: {item.observacoes}</p>}
        {(item.cliente.email || item.cliente.telefone) && <p className="text-sm text-gray-700">Contato: {[item.cliente.email, item.cliente.telefone].filter(Boolean).join(' · ')}</p>}
        <div className="flex flex-wrap gap-3">
          {item.situacao === 'AGUARDANDO_ACEITE' && <>
            <button type="button" className="primary-button" onClick={() => { setError(''); setPending({ id: item.id_contratacao, action: 'aceitar' }); }}>Aceitar</button>
            <button type="button" className="secondary-button" onClick={() => { setError(''); setPending({ id: item.id_contratacao, action: 'recusar' }); }}>Recusar</button>
          </>}
          {item.situacao === 'AGUARDANDO_PAGAMENTO' && <button type="button" className="secondary-button" onClick={() => { setError(''); setPending({ id: item.id_contratacao, action: 'liberar' }); }}>Liberar data</button>}
        </div>
      </article>;
    })}
    {pending && <ConfirmDialog title={ACTIONS[pending.action].title} busy={busy} onDismiss={() => setPending(null)}>
      <p className="text-sm text-gray-600">{ACTIONS[pending.action].text}</p>
      {error && <ErrorNotice message={error} />}
      <button autoFocus className="secondary-button" disabled={busy} onClick={() => setPending(null)}>Voltar</button>
      <button className="primary-button" disabled={busy} onClick={() => void answer()}>{busy ? 'Enviando…' : ACTIONS[pending.action].confirm}</button>
    </ConfirmDialog>}
  </section>;
}
