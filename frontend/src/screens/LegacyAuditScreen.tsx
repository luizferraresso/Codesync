import { useEffect, useId, useRef, useState } from 'react';
import { api } from '../api';
import type { LegacyAuditEvent, LegacyAuditFilters, LegacyAuditPage } from '../api/types';
import { messageOf } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Page, Empty, ErrorNotice } from '../components/Page';
import { actorLabel, auditDate, auditDomains, eventLabel, resultLabel } from '../lib/audit';

const classificationLabel = (value: string) => value === 'IMPORTADO' ? 'Também registrado por domínio' : value === 'NAO_MAPEADO' ? 'Preservado somente no legado' : 'Classificação pendente';
function LegacyDetails({ selected, utc, close }: { selected: LegacyAuditEvent; utc: boolean; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), heading = useId();
  const [item, setItem] = useState<LegacyAuditEvent | null>(null), [error, setError] = useState(''), [revision, setRevision] = useState(0);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null, node = dialog.current; node?.showModal();
    return () => { node?.close(); if (opener?.isConnected) opener.focus(); };
  }, []);
  useEffect(() => {
    const controller = new AbortController(); setItem(null); setError('');
    void api.legacyLogDetail(selected.legacyId, AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]))
      .then(data => { if (!controller.signal.aborted) setItem(data); })
      .catch(e => { if (!controller.signal.aborted) setError(messageOf(e)); });
    return () => controller.abort();
  }, [selected.legacyId, revision]);
  return <dialog ref={dialog} aria-labelledby={heading} onCancel={e => { e.preventDefault(); close(); }} className="m-auto w-[calc(100%-24px)] max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl backdrop:bg-slate-950/40">
    <header className="flex justify-between gap-4 items-start"><h2 id={heading} className="font-display text-xl font-bold">Registro legado #{selected.legacyId}</h2><button autoFocus className="secondary-button" aria-label="Fechar registro legado" onClick={close}>Fechar</button></header>
    {!item && !error && <p role="status" className="notice mt-5">Carregando registro…</p>}
    {error && <div className="mt-5"><ErrorNotice message={error} retry={() => setRevision(n => n + 1)} /></div>}
    {item && <div className="flex flex-col gap-5 mt-5 text-sm">
      <p className="notice">{classificationLabel(item.classification)}. {item.classificationReason}.</p>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div><dt className="text-gray-500">Data original</dt><dd>{auditDate(item.occurredAt, utc)} · {utc ? 'UTC' : 'São Paulo'}</dd></div>
        <div><dt className="text-gray-500">Evento</dt><dd>{item.event ? eventLabel(item.event) : 'Evento legado não classificado'}</dd></div>
        <div><dt className="text-gray-500">Autor</dt><dd>{actorLabel(item.actor)}</dd></div>
        <div><dt className="text-gray-500">Alvo original</dt><dd>{item.originalEntity || 'Não classificado'} {item.entityId ? `#${item.entityId}` : '· Não identificado'}</dd></div>
        <div><dt className="text-gray-500">Resultado</dt><dd>{resultLabel(item.result)}</dd></div>
        <div><dt className="text-gray-500">Operação / origem</dt><dd>{item.operation || 'Não informada'} / {item.origin || 'Não informada'}</dd></div>
      </dl>
      {item.mappedEvent && <p>Também disponível no domínio <strong>{auditDomains[item.mappedEvent.domain]}</strong>. Esta linha é a cópia original preservada; não representa outro evento de negócio.</p>}
      <dl className="rounded-xl bg-gray-50 p-4 text-xs space-y-3">
        <div><dt>Identidade do arquivo</dt><dd className="font-mono break-all mt-1">{item.id} · tb_log</dd></div>
        <div><dt>request_id</dt><dd className="font-mono break-all mt-1">{item.requestId || 'Não disponível no histórico'}</dd></div>
        <div><dt>operation_id</dt><dd className="font-mono break-all mt-1">{item.operationId || 'Não disponível no histórico'}</dd></div>
        {item.mappedEvent && <div><dt>Evento por domínio</dt><dd className="font-mono break-all mt-1">{item.mappedEvent.domain}:{item.mappedEvent.eventId}</dd></div>}
      </dl>
      <p className="notice">{item.privacyNotice} Não reconstruímos valores de antes/depois ou vínculos ausentes.</p>
    </div>}
  </dialog>;
}

export default function LegacyAuditScreen() {
  const { user } = useAuth(), allowed = user?.tipo_usuario === 'ADMIN';
  const [form, setForm] = useState({ id: '', userId: '', result: '', classification: '', from: '', to: '' });
  const [filters, setFilters] = useState<LegacyAuditFilters>({ limit: 30 }), [period, setPeriod] = useState(false), [utc, setUtc] = useState(false);
  const [page, setPage] = useState<LegacyAuditPage | null>(null), [error, setError] = useState(''), [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(true), [revision, setRevision] = useState(0), [cursors, setCursors] = useState<(string | undefined)[]>([undefined]), [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<LegacyAuditEvent | null>(null), cursor = cursors[index];
  function apply(clear = false) {
    try {
      const next: LegacyAuditFilters = { limit: 30 };
      if (!clear) {
        for (const key of ['id', 'userId', 'result', 'classification'] as const) if (form[key].trim()) Object.assign(next, { [key]: form[key].trim() });
        if (period) {
          const from = new Date(form.from + 'Z'), to = new Date(form.to + 'Z');
          if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || to < from || to.getTime() - from.getTime() > 31 * 86400000) throw new Error('Informe as duas datas UTC em um intervalo de até 31 dias.');
          next.from = from.toISOString(); next.to = to.toISOString();
        }
      } else { setForm({ id: '', userId: '', result: '', classification: '', from: '', to: '' }); setPeriod(false); }
      setFilters(next); setCursors([undefined]); setIndex(0); setFormError(''); setRevision(n => n + 1);
    } catch (e) { setFormError((e as Error).message); }
  }
  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController(); setLoading(true); setPage(null); setError('');
    void api.legacyLogs({ ...filters, ...(cursor ? { cursor } : {}) }, AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]))
      .then(data => { if (!controller.signal.aborted) setPage(data); })
      .catch(e => { if (!controller.signal.aborted) setError(messageOf(e)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [allowed, filters, cursor, revision]);
  if (!allowed) return <Page title="Arquivo legado" back="/app/admin/logs"><ErrorNotice message="O arquivo legado está disponível apenas para ADMIN." /></Page>;
  const update = (key: keyof typeof form, value: string) => setForm(previous => ({ ...previous, [key]: value }));
  return <Page title="Arquivo legado" back="/app/admin/logs">
    <p className="text-sm text-gray-600">Registros originais preservados da tb_log, incluindo eventos que não puderam ser classificados. Consulta somente para leitura, sem filtro de data inicial.</p>
    {page && <section aria-label="Resumo do arquivo legado" className="card grid grid-cols-2 lg:grid-cols-4 gap-5 text-sm">
      <div><p className="text-gray-500">Registros preservados</p><strong className="text-2xl">{page.summary.total}</strong></div>
      <div><p className="text-gray-500">Também por domínio</p><strong className="text-2xl">{page.summary.classified}</strong></div>
      <div><p className="text-gray-500">Somente no legado</p><strong className="text-2xl">{page.summary.unmapped}</strong></div>
      <div><p className="text-gray-500">Correspondem aos filtros</p><strong className="text-2xl">{page.summary.matching}</strong></div>
      <p className="col-span-2 lg:col-span-4 text-xs text-gray-500">{page.summary.pending > 0 ? `${page.summary.pending} registro(s) aguardando classificação. ` : ''}Os registros também presentes por domínio são cópias do mesmo evento, não novos eventos. Arquivo {page.summary.readonly ? 'protegido contra escrita pela aplicação' : 'preservado para consulta'}.</p>
    </section>}
    <form className="card flex flex-col gap-5" aria-label="Filtros do arquivo legado" onSubmit={e => { e.preventDefault(); apply(); }}>
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <label className="field-label">ID do registro legado<input className="form-input mt-2" inputMode="numeric" pattern="[1-9][0-9]{0,19}" maxLength={20} value={form.id} onChange={e => update('id', e.target.value)} /></label>
        <label className="field-label">Autor (ID)<input className="form-input mt-2" inputMode="numeric" pattern="[1-9][0-9]{0,19}" maxLength={20} value={form.userId} onChange={e => update('userId', e.target.value)} /></label>
        <label className="field-label">Resultado<select className="form-input mt-2" value={form.result} onChange={e => update('result', e.target.value)}><option value="">Todos</option><option value="SUCESSO">Sucesso</option><option value="FALHA">Falha</option><option value="NEGADO">Negado</option></select></label>
        <label className="field-label">Classificação<select className="form-input mt-2" value={form.classification} onChange={e => update('classification', e.target.value)}><option value="">Todas</option><option value="IMPORTADO">Também por domínio</option><option value="NAO_MAPEADO">Somente no legado</option><option value="PENDENTE">Pendente</option></select></label>
      </div>
      <label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={period} onChange={e => setPeriod(e.target.checked)} />Filtrar por período UTC</label>
      {period && <div className="grid sm:grid-cols-2 gap-4"><label className="field-label">De (UTC)<input required type="datetime-local" className="form-input mt-2" value={form.from} onChange={e => update('from', e.target.value)} /></label><label className="field-label">Até (UTC)<input required type="datetime-local" className="form-input mt-2" value={form.to} onChange={e => update('to', e.target.value)} /></label><p className="text-xs text-gray-500 sm:col-span-2">Máximo de 31 dias por intervalo. Desmarque para consultar todo o arquivo.</p></div>}
      {formError && <ErrorNotice message={formError} />}
      <div className="flex gap-3 flex-wrap"><button className="primary-button" disabled={loading}>Aplicar filtros</button><button type="button" className="secondary-button" disabled={loading} onClick={() => apply(true)}>Limpar filtros</button></div>
    </form>
    <div className="flex flex-wrap justify-between gap-4 items-center"><button className="secondary-button" disabled={loading} onClick={() => setRevision(n => n + 1)}>Atualizar</button><fieldset className="flex gap-3 text-sm"><legend className="sr-only">Fuso horário de exibição</legend><label className="flex gap-2 items-center"><input type="radio" name="legacy-zone" checked={!utc} onChange={() => setUtc(false)} />São Paulo</label><label className="flex gap-2 items-center"><input type="radio" name="legacy-zone" checked={utc} onChange={() => setUtc(true)} />UTC</label></fieldset></div>
    {loading && <p role="status" className="notice">Carregando arquivo legado…</p>}
    {error && <ErrorNotice message={error} retry={() => setRevision(n => n + 1)} />}
    {page?.items.length === 0 && <Empty>Nenhum registro legado encontrado para os filtros selecionados.</Empty>}
    {page && page.items.length > 0 && <div role="region" aria-label="Tabela do arquivo legado" tabIndex={0} className="overflow-x-auto rounded-2xl border border-gray-200 bg-white">
      <table className="w-full min-w-[950px] text-left text-sm"><caption className="sr-only">Arquivo legado da tb_log, somente leitura</caption><thead className="bg-gray-50"><tr>{['ID original', 'Data e hora', 'Evento / alvo', 'Autor', 'Resultado', 'Classificação', 'Detalhes'].map(label => <th scope="col" className="p-4" key={label}>{label}</th>)}</tr></thead><tbody>{page.items.map(item => <tr key={item.id} className="border-t border-gray-100">
        <th scope="row" className="p-4">#{item.legacyId}</th><td className="p-4 whitespace-nowrap"><time dateTime={item.occurredAt || undefined}>{auditDate(item.occurredAt, utc)}</time></td>
        <td className="p-4"><p>{item.event ? eventLabel(item.event) : 'Evento legado não classificado'}</p><p className="text-xs text-gray-500 mt-1">{item.originalEntity || 'Domínio desconhecido'} {item.entityId ? `#${item.entityId}` : ''}</p></td>
        <td className="p-4">{actorLabel(item.actor)}</td><td className="p-4">{resultLabel(item.result)}</td><td className="p-4">{classificationLabel(item.classification)}</td>
        <td className="p-4"><button className="font-semibold text-violet-700 underline whitespace-nowrap" aria-label={`Ver registro legado ${item.legacyId}`} onClick={() => setSelected(item)}>Ver detalhes</button></td>
      </tr>)}</tbody></table></div>}
    <nav aria-label="Paginação do arquivo legado" className="flex justify-between items-center gap-3"><button className="secondary-button" disabled={loading || index === 0} onClick={() => setIndex(n => n - 1)}>Anterior</button><p className="text-sm text-gray-500">Página {index + 1}</p><button className="secondary-button" disabled={loading || !page?.nextCursor} onClick={() => { if (page?.nextCursor) { setCursors(previous => [...previous.slice(0, index + 1), page.nextCursor!]); setIndex(n => n + 1); } }}>Próxima</button></nav>
    <p className="notice">Os conteúdos livres antigos permanecem preservados no banco, com exibição restrita para proteger dados pessoais. O arquivo não oferece edição ou exclusão.</p>
    {selected && <LegacyDetails selected={selected} utc={utc} close={() => setSelected(null)} />}
  </Page>;
}
