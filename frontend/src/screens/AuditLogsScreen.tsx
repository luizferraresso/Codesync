import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import type { AuditDetail, AuditDomain, AuditEvent, AuditFilters, AuditPage, AuditResult } from '../api/types';
import { messageOf } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Page, Empty, ErrorNotice } from '../components/Page';
import { actorLabel, auditDate, auditDomains, auditEvents, auditFieldLabel, auditChangeValue, availableDomains, canReadAudit, defaultAuditPeriod, eventLabel, resultLabel, safeEntityPath } from '../lib/audit';
import { ReservationContextView } from '../components/ReservationHistory';

type Form = { from: string; to: string; domain: string; entityId: string; userId: string; result: string; requestId: string; event: string };
const initialForm = (): Form => ({ ...defaultAuditPeriod(), domain: '', entityId: '', userId: '', result: '', requestId: '', event: '' });
function filtersOf(form: Form, untilNow = false): AuditFilters {
  const from = new Date(form.from + 'Z'), to = untilNow ? new Date() : new Date(form.to + 'Z');
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || to < from || to.getTime() - from.getTime() > 31 * 86400000) throw new Error('Escolha um período UTC de até 31 dias, com início anterior ao fim.');
  return { from: from.toISOString(), to: to.toISOString(), domain: form.domain as AuditDomain || undefined,
    entityId: form.entityId.trim() || undefined, userId: form.userId.trim() || undefined, result: form.result as AuditResult || undefined,
    event: form.event || undefined, requestId: form.requestId.trim() || undefined, limit: 30 };
}
function ResultBadge({ result }: { result: AuditResult | null }) {
  const style = result === 'SUCESSO' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : result === 'FALHA' ? 'bg-red-50 text-red-800 border-red-200' : result === 'NEGADO' ? 'bg-amber-50 text-amber-900 border-amber-200' : 'bg-gray-100 text-gray-600 border-gray-200';
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${style}`}>{resultLabel(result)}</span>;
}
function LegacyBadge() { return <span className="inline-flex rounded-full bg-violet-50 px-2 py-1 text-xs font-medium text-violet-700">Histórico importado</span>; }

function DetailPanel({ selected, utc, onClose, onSelect, onRequest }: { selected: AuditEvent; utc: boolean; onClose: () => void; onSelect: (event: AuditEvent) => void; onRequest: (id: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null), heading = useId();
  const [data, setData] = useState<AuditDetail | null>(null), [error, setError] = useState(''), [loading, setLoading] = useState(true), [revision, setRevision] = useState(0);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null, node = dialog.current;
    node?.showModal();
    return () => { node?.close(); if (opener?.isConnected) opener.focus(); };
  }, []);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setData(null); setError('');
    void api.logDetail(selected.domain, selected.eventId, AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]))
      .then(value => { if (!controller.signal.aborted) setData(value); })
      .catch(e => { if (!controller.signal.aborted) setError(messageOf(e)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [selected.domain, selected.eventId, revision]);
  const href = data ? safeEntityPath(data.entity.href) : null;
  return <dialog ref={dialog} aria-labelledby={heading} onCancel={event => { event.preventDefault(); onClose(); }}
    className="m-auto w-[calc(100%-24px)] max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl backdrop:bg-slate-950/40 md:p-8">
    <header className="flex items-start justify-between gap-4 border-b border-gray-100 pb-5">
      <div><p className="text-xs font-semibold uppercase tracking-widest text-violet-600">Detalhes do evento</p><h2 id={heading} className="font-display text-xl font-bold mt-1">{eventLabel(selected.event)}</h2></div>
      <button autoFocus onClick={onClose} aria-label="Fechar detalhes" className="secondary-button shrink-0">Fechar</button>
    </header>
    {loading && <p role="status" className="notice mt-5">Carregando detalhes…</p>}
    {error && <div className="mt-5"><ErrorNotice message={error} retry={() => setRevision(n => n + 1)} /></div>}
    {data && <div className="flex flex-col gap-6 pt-5">
      <div className="flex flex-wrap items-center gap-3"><ResultBadge result={data.result} />{data.legacy && <LegacyBadge />}<span className="text-sm text-gray-500">{auditDate(data.occurredAt, utc)} · {utc ? 'UTC' : 'São Paulo'}</span></div>
      <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
        <div><dt className="text-gray-500">Autor</dt><dd className="font-medium mt-1">{actorLabel(data.actor)}</dd></div>
        <div><dt className="text-gray-500">Alvo</dt><dd className="font-medium mt-1">{auditDomains[data.domain]} {data.entityId ? `#${data.entityId}` : '· Não identificado'}</dd></div>
        <div><dt className="text-gray-500">Motivo</dt><dd className="mt-1">{data.reason || 'Não informado no registro'}</dd></div>
        <div><dt className="text-gray-500">Origem</dt><dd className="mt-1">{data.origin === 'MIGRACAO' ? 'Importação histórica' : data.origin || 'Não informada'}</dd></div>
        <div><dt className="text-gray-500">Data da gravação</dt><dd className="mt-1">{auditDate(data.recordedAt, utc)} · {utc ? 'UTC' : 'São Paulo'}</dd></div>
      </dl>
      {data.reservationContext && <ReservationContextView context={data.reservationContext} utc={utc} />}
      {data.conversation ? null : href ? <Link className="font-semibold text-violet-700 underline" to={href}>{data.reservationContext ? 'Abrir reserva' : 'Abrir entidade'}</Link> : <p className="notice">{data.entity.state === 'EXCLUIDO' ? 'A entidade foi excluída. O histórico foi preservado.' : data.entity.state === 'INATIVO' ? 'A entidade está desativada ou indisponível no catálogo.' : data.entity.state === 'DESCONHECIDO' ? 'O registro histórico não identifica uma entidade.' : 'Este domínio ainda não possui uma tela de detalhe disponível.'}</p>}
      {data.conversation && <section aria-labelledby="audit-conversation-title" className="space-y-3">
        <h3 id="audit-conversation-title" className="font-display font-bold">Histórico do atendimento #{data.conversation.atendimento}</h3>
        <p className="text-xs text-gray-500">Conteúdo atual das mensagens armazenadas no SAC, não uma cópia histórica do evento. Horários conforme registrados no banco.</p>
        <div className="max-h-96 overflow-y-auto rounded-xl border border-gray-200 bg-gray-50 p-4 space-y-4">
          {data.conversation.messages.map(message => <div key={message.id} className={`flex ${message.remetente === 'CLIENTE' ? 'justify-end' : 'justify-start'}`}>
            <div className={`min-w-0 max-w-[85%] rounded-xl p-3 ${message.remetente === 'CLIENTE' ? 'bg-violet-100 text-violet-900' : 'bg-white border border-gray-200'} ${message.id === data.entityId ? 'ring-2 ring-violet-500' : ''}`}>
              <p className="text-xs font-bold mb-2">{message.remetente === 'CLIENTE' ? 'Cliente' : message.remetente === 'BOT' ? 'Assistente virtual' : 'Operador SAC'}{message.usuario ? ` #${message.usuario}` : ''}</p>
              <p className="text-sm whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{message.conteudo}</p>
              <p className="text-xs text-gray-500 mt-2">{message.data_hora} · {message.origem} · {message.status || 'Status não informado'}</p>
              {message.id === data.entityId && <p className="text-xs font-semibold mt-2">Mensagem deste evento · #{message.id}</p>}
            </div>
          </div>)}
        </div>
        {data.conversation.truncated && <p className="notice">Exibindo a mensagem deste evento e até 99 das mensagens mais recentes do atendimento.</p>}
      </section>}
      {data.domain === 'MENSAGEM' && !data.conversation && <p className="text-sm text-gray-500">Conteúdo da conversa indisponível para este evento.</p>}
      <section aria-labelledby="audit-changes-title"><h3 id="audit-changes-title" className="font-display font-bold mb-3">Alterações registradas</h3>
        {data.safeChanges && Object.keys(data.safeChanges).length ? <div className="overflow-x-auto rounded-xl border border-gray-200"><table className="w-full text-left text-sm"><thead className="bg-gray-50"><tr><th scope="col" className="p-3">Campo</th><th scope="col" className="p-3">Antes</th><th scope="col" className="p-3">Depois</th></tr></thead><tbody>
          {Object.entries(data.safeChanges).map(([field, change]) => <tr key={field} className="border-t border-gray-100"><th scope="row" className="p-3 font-medium">{auditFieldLabel(field)}</th>{change.changed ? <td colSpan={2} className="p-3 text-gray-500">Alterado · conteúdo omitido</td> : <><td className="p-3">{auditChangeValue(field,change.before,data.statusLabels)}</td><td className="p-3">{auditChangeValue(field,change.after,data.statusLabels)}</td></>}</tr>)}
        </tbody></table></div> : <p className="text-sm text-gray-500">{data.legacy ? 'Não há antes/depois disponível para este histórico.' : 'Este evento não registra alterações de campos.'}</p>}
        {data.metadata.changesOmitted && <p className="notice mt-3">Alguns dados foram omitidos por segurança.</p>}
      </section>
      <section aria-labelledby="audit-correlation-title"><h3 id="audit-correlation-title" className="font-display font-bold mb-3">Correlação</h3>
        <dl className="rounded-xl bg-gray-50 p-4 text-xs space-y-3"><div><dt className="text-gray-500">Identificador do evento</dt><dd className="font-mono break-all mt-1">{data.domain}:{data.eventId}</dd></div>
          <div><dt className="text-gray-500">request_id</dt><dd className="font-mono break-all mt-1">{data.requestId || 'Não disponível no histórico'}</dd></div>
          <div><dt className="text-gray-500">operation_id</dt><dd className="font-mono break-all mt-1">{data.operationId || 'Não disponível no histórico'}</dd></div>
          {data.metadata.method && <div><dt className="text-gray-500">Requisição</dt><dd className="break-all mt-1">{data.metadata.method} {data.metadata.routeTemplate} {data.metadata.httpStatus}</dd></div>}
        </dl>
        {data.requestId && <button className="mt-3 font-semibold text-sm text-violet-700 underline" onClick={() => onRequest(data.requestId!)}>Filtrar por esta requisição</button>}
        {data.correlation.items.length > 0 && <ul className="mt-4 divide-y divide-gray-100">{data.correlation.items.map(item => <li key={item.id}><button onClick={() => onSelect(item)} className="w-full flex flex-wrap items-center justify-between gap-2 py-3 text-left text-sm hover:text-violet-700"><span>{eventLabel(item.event)} · {auditDomains[item.domain]}</span><span className="text-xs text-gray-500">{auditDate(item.occurredAt, utc)}</span></button></li>)}</ul>}
        {data.correlation.truncated && <p className="text-xs text-gray-500 mt-2">Mostrando até 30 eventos relacionados. Use os filtros para refinar.</p>}
      </section>
    </div>}
  </dialog>;
}

export default function AuditLogsScreen() {
  const { user } = useAuth(), allowed = canReadAudit(user?.tipo_usuario);
  const [form, setForm] = useState<Form>(initialForm), [applied, setApplied] = useState<AuditFilters>(() => filtersOf(initialForm(), true));
  const [untilNow, setUntilNow] = useState(true);
  const [page, setPage] = useState<AuditPage | null>(null), [error, setError] = useState(''), [formError, setFormError] = useState(''), [loading, setLoading] = useState(true);
  const [utc, setUtc] = useState(false), [revision, setRevision] = useState(0), [cursors, setCursors] = useState<(string | undefined)[]>([undefined]), [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<AuditEvent | null>(null), pageCursor = cursors[index];
  const update = (key: keyof Form, value: string) => setForm(previous => ({ ...previous, [key]: value, ...(key === 'domain' ? { event: '' } : {}) }));
  function apply(next = form, now = untilNow) {
    try { const filters = filtersOf(next, now); setApplied(filters); setCursors([undefined]); setIndex(0); setFormError(''); setRevision(n => n + 1); }
    catch (e) { setFormError((e as Error).message); }
  }
  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController(); setLoading(true); setError(''); setPage(null);
    void api.logs({ ...applied, ...(pageCursor ? { cursor: pageCursor } : {}) }, AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]))
      .then(value => { if (!controller.signal.aborted) setPage(value); })
      .catch(e => { if (!controller.signal.aborted) setError(messageOf(e)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [allowed, applied, pageCursor, revision]);
  if (!allowed) return <Page title="Auditoria" back="/app/profile"><ErrorNotice message="Seu perfil não possui acesso aos logs de auditoria." /></Page>;
  const domains = availableDomains(user?.tipo_usuario);
  return <Page title="Logs de auditoria" back="/app/profile">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-semibold text-violet-700">Histórico de atividades</p><p className="text-sm text-gray-500 mt-1">Consulte eventos, resultados e alterações do sistema.</p>
      {user?.tipo_usuario === 'GESTOR_HOSPEDAGEM' && <p className="text-xs text-gray-500 mt-2">Exibindo apenas os hotéis aos quais você está vinculado.</p>}</div>
      <div className="flex flex-wrap gap-3">{user?.tipo_usuario === 'ADMIN' && <Link className="secondary-button" to="/app/admin/logs/legacy">Arquivo legado</Link>}<button className="secondary-button" disabled={loading} onClick={() => apply()}>Atualizar</button></div></div>
    <form onSubmit={event => { event.preventDefault(); apply(); }} className="card flex flex-col gap-5" aria-label="Filtros de auditoria">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <label className="field-label">De (UTC)<input required type="datetime-local" className="form-input mt-2" value={form.from} onChange={event => update('from', event.target.value)} /></label>
        <div><label className="field-label">Até (UTC)<input required disabled={untilNow} type="datetime-local" className="form-input mt-2 disabled:bg-gray-100" value={form.to} onChange={event => update('to', event.target.value)} /></label><label className="flex gap-2 items-center mt-2 text-xs text-gray-500"><input type="checkbox" checked={untilNow} onChange={event => setUntilNow(event.target.checked)} />Até agora</label></div>
        <label className="field-label">Domínio<select className="form-input mt-2" value={form.domain} onChange={event => update('domain', event.target.value)}><option value="">Todos os permitidos</option>{domains.map(domain => <option key={domain} value={domain}>{auditDomains[domain]}</option>)}</select></label>
        <label className="field-label">Resultado<select className="form-input mt-2" value={form.result} onChange={event => update('result', event.target.value)}><option value="">Todos</option>{(['SUCESSO', 'FALHA', 'NEGADO'] as AuditResult[]).map(result => <option key={result} value={result}>{resultLabel(result)}</option>)}</select></label>
        <label className="field-label">Entidade (ID)<input className="form-input mt-2" inputMode="numeric" pattern="[1-9][0-9]{0,19}" maxLength={20} value={form.entityId} onChange={event => update('entityId', event.target.value)} /></label>
        <label className="field-label">Autor (ID)<input className="form-input mt-2" inputMode="numeric" pattern="[1-9][0-9]{0,19}" maxLength={20} value={form.userId} onChange={event => update('userId', event.target.value)} /></label>
        <label className="field-label">Requisição (request_id)<input className="form-input mt-2 font-mono text-xs" maxLength={36} value={form.requestId} onChange={event => update('requestId', event.target.value)} /></label>
        <label className="field-label">Evento<select className="form-input mt-2" value={form.event} onChange={event => update('event', event.target.value)}><option value="">Todos</option>{auditEvents.filter(([, domain]) => domains.includes(domain) && (!form.domain || form.domain === domain)).map(([event, , label]) => <option key={event} value={event}>{label}</option>)}<option value="LEGADO_PENDENTE">Histórico sem classificação</option></select></label>
      </div>
      {formError && <ErrorNotice message={formError} />}
      <div className="flex flex-wrap items-center gap-3"><button className="primary-button" disabled={loading}>Aplicar filtros</button><button type="button" className="secondary-button" disabled={loading} onClick={() => { const next = initialForm(); setForm(next); setUntilNow(true); apply(next, true); }}>Limpar filtros</button><p className="text-xs text-gray-500">Período máximo de 31 dias. Filtros de data em UTC.</p></div>
    </form>
    <div className="flex flex-wrap items-center justify-between gap-4"><p className="text-sm text-gray-500" aria-live="polite">{page ? `${page.items.length} evento(s) nesta página` : 'Eventos de auditoria'}</p>
      <fieldset className="flex items-center gap-3 text-sm"><legend className="sr-only">Fuso horário de exibição</legend><label className="flex items-center gap-2"><input type="radio" name="audit-zone" checked={!utc} onChange={() => setUtc(false)} />São Paulo</label><label className="flex items-center gap-2"><input type="radio" name="audit-zone" checked={utc} onChange={() => setUtc(true)} />UTC</label></fieldset></div>
    {loading && <p role="status" className="notice">Carregando eventos…</p>}
    {error && <ErrorNotice message={error} retry={() => setRevision(n => n + 1)} />}
    {page?.items.length === 0 && <Empty>Nenhum evento encontrado para os filtros selecionados.</Empty>}
    {page && page.items.length > 0 && <div role="region" aria-label="Tabela de eventos de auditoria" tabIndex={0} className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
      <table className="w-full min-w-[900px] text-left text-sm"><caption className="sr-only">Eventos de auditoria · horário em {utc ? 'UTC' : 'São Paulo'}</caption><thead className="bg-gray-50 text-xs text-gray-500"><tr>{['Data e hora', 'Evento', 'Autor', 'Alvo', 'Resultado', 'Motivo', 'Detalhes'].map(label => <th key={label} scope="col" className="px-4 py-4 font-semibold">{label}</th>)}</tr></thead><tbody>
        {page.items.map(item => <tr key={item.id} className="border-t border-gray-100 hover:bg-violet-50/30"><td className="px-4 py-4 whitespace-nowrap"><time dateTime={item.occurredAt || undefined} title={item.occurredAt || undefined}>{auditDate(item.occurredAt, utc)}</time></td>
          <td className="px-4 py-4"><p className="font-medium text-gray-900">{eventLabel(item.event)}</p><p className="text-xs text-gray-500 mt-1">{auditDomains[item.domain]}</p>{item.legacy && <div className="mt-2"><LegacyBadge /></div>}</td>
          <td className="px-4 py-4">{actorLabel(item.actor)}</td><td className="px-4 py-4">{item.entityId ? `#${item.entityId}` : 'Não identificado'}</td><td className="px-4 py-4"><ResultBadge result={item.result} /></td>
          <td className="px-4 py-4 min-w-40 text-gray-600">{item.reason || 'Não informado'}</td><td className="px-4 py-4"><button className="font-semibold text-violet-700 underline whitespace-nowrap" onClick={() => setSelected(item)} aria-label={`Ver detalhes: ${eventLabel(item.event)}`}>Ver detalhes</button></td></tr>)}
      </tbody></table></div>}
    <nav aria-label="Paginação dos eventos" className="flex items-center justify-between gap-3"><button className="secondary-button" disabled={loading || index === 0} onClick={() => setIndex(n => n - 1)}>Anterior</button><p className="text-sm text-gray-500">Página {index + 1}</p><button className="secondary-button" disabled={loading || !page?.nextCursor} onClick={() => { if (page?.nextCursor) { setCursors(previous => [...previous.slice(0, index + 1), page.nextCursor!]); setIndex(n => n + 1); } }}>Próxima</button></nav>
    {selected && <DetailPanel selected={selected} utc={utc} onClose={() => setSelected(null)} onSelect={setSelected} onRequest={requestId => { const next = { ...form, requestId }; setForm(next); setSelected(null); apply(next); }} />}
  </Page>;
}
