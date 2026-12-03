import { useEffect, useId, useState } from 'react';
import { api } from '../api';
import type { ReservationContext, ReservationHistory } from '../api/types';
import { messageOf } from '../api/client';
import { auditDate } from '../lib/audit';
import { money, shortDate, placeOf, plural } from '../lib/format';
import { ErrorNotice } from './Page';

const clock = (value: string | null) => value ? value.slice(0, 5) : 'Horário não informado';
export function ReservationContextView({ context, utc = false }: { context: ReservationContext; utc?: boolean }) {
  const heading = useId(), data = context.data;
  return <section aria-labelledby={heading} className="rounded-2xl border border-gray-200 p-4 space-y-3 [overflow-wrap:anywhere]">
    <h3 id={heading} className="font-display font-bold">Contexto da reserva #{context.reservationId}</h3>
    <p className="text-xs text-gray-500">{context.source === 'HISTORICO'
      ? `Contexto histórico · versão ${context.version} · capturado em ${auditDate(context.capturedAt, utc)} · ${utc ? 'UTC' : 'São Paulo'}`
      : 'Informações atuais do cadastro. Contexto da contratação não disponível no histórico deste evento.'}</p>
    <dl className="grid gap-3 text-sm sm:grid-cols-2">
      <div><dt className="text-gray-500">Período previsto</dt><dd>{shortDate(data.checkin)} a {shortDate(data.checkout)}</dd></div>
      <div><dt className="text-gray-500">Hóspedes / pessoas</dt><dd>{data.hospedes}</dd></div>
      <div><dt className="text-gray-500">Valor da reserva</dt><dd>{money(data.valor)}</dd></div>
      <div><dt className="text-gray-500">Taxas</dt><dd>{money(data.taxas)}</dd></div>
    </dl>
    {data.itens.map(item => <div key={item.id} className="border-t border-gray-100 pt-3 text-sm space-y-1">
      <p className="font-semibold">{item.hotel} · {item.quarto}</p>
      <p>{placeOf(item.localizacao) || 'Local não informado'}</p>
      {item.endereco && <p>{[item.endereco.rua, item.endereco.numero, item.endereco.complemento, item.endereco.cep].filter(Boolean).join(', ')}</p>}
      <p>{plural(item.quantidade, 'quarto', 'quartos')} · Diária {money(item.diaria)} · Total {money(item.valor)}</p>
      <p>Check-in previsto: {clock(item.entrada)} · Check-out previsto: {clock(item.saida)}</p>
      <p className="text-xs text-gray-500">Horários civis informados pelo estabelecimento; fuso não cadastrado.</p>
    </div>)}
    {data.passeio && <div className="border-t border-gray-100 pt-3 text-sm space-y-1">
      <p className="font-semibold">Passeio com {data.passeio.guia}</p>
      <p>{shortDate(data.passeio.data)} · Início previsto: {clock(data.passeio.inicio)} · Fim previsto: {clock(data.passeio.fim)}</p>
      <p className="text-xs text-gray-500">Local de encontro e fuso não disponíveis no registro.</p>
    </div>}
    {data.tipo === 'RASCUNHO' && <p className="text-sm text-gray-500">Rascunho sem hospedagem ou passeio vinculado.</p>}
  </section>;
}

export default function ReservationHistoryPanel({ id }: { id: string }) {
  const [page, setPage] = useState<ReservationHistory | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0), [cursor, setCursor] = useState<string | undefined>();
  const heading = useId();
  useEffect(() => {
    const controller = new AbortController(); setBusy(true); setError('');
    void api.reservationHistory(id, cursor, controller.signal).then(value => {
      if (!controller.signal.aborted) setPage(previous => cursor && previous ? { ...value, items: [...previous.items, ...value.items] } : value);
    }).catch(e => { if (!controller.signal.aborted) setError(messageOf(e)); }).finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [id, cursor, revision]);
  return <section className="card space-y-4" aria-labelledby={heading}>
    <h2 id={heading} className="font-display font-bold text-lg">Histórico registrado</h2>
    <p className="text-xs text-gray-500">Eventos efetivamente registrados · horários em São Paulo. Datas previstas não comprovam a realização do serviço.</p>
    {error && <ErrorNotice message={error} retry={() => setRevision(n => n + 1)} />}
    {page?.context && <ReservationContextView context={page.context} />}
    {page && !page.items.length && <p className="notice">Não há eventos disponíveis no histórico desta reserva.</p>}
    {page?.incomplete && <p className="notice">Histórico incompleto: não há eventos locais registrados para esta reserva.</p>}
    <ol className="divide-y divide-gray-100">{page?.items.map(item => <li key={item.id} className="py-3 text-sm space-y-1">
      <p className="font-semibold">{item.label}</p>
      <p><time dateTime={item.occurredAt}>{auditDate(item.occurredAt, false)}</time> · São Paulo</p>
      <p className="text-gray-500">{item.actor}{item.value !== null ? ` · ${money(item.value)}` : ''}</p>
    </li>)}</ol>
    {busy && <p role="status">Carregando histórico…</p>}
    {page?.nextCursor && <button className="secondary-button" disabled={busy} onClick={() => setCursor(page.nextCursor!)}>Carregar mais eventos</button>}
  </section>;
}
