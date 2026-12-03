import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, type SacAction, type SacMessage } from '../api';
import { ApiError, messageOf } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { type SearchCriteria } from '../lib/search';
import { OPEN_SAC_EVENT } from '../lib/sac';

// Armazenamos somente o identificador da conversa, nunca o token nem as mensagens.
const storageKey = (userId: string) => `hospedja.sac.${userId}`;
function savedId(key: string): number | null {
  try {
    const value = Number(sessionStorage.getItem(key));
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  } catch { return null; }
}
function remember(key: string, id: number | null) {
  try { if (id === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, String(id)); } catch { /* sessão em memória */ }
}

const suggestions = ['Como está minha reserva?', 'Quais são as melhores hospedagens?', 'Qual a diária mais barata?', 'Quais são os meios de pagamento?', 'Como cancelar minha reserva?', 'Como funciona o reembolso?', 'Onde consigo suporte?'];

// Renderiza apenas negrito; React escapa todo o texto, inclusive HTML vindo da IA.
function BotText({ content }: { content: string }) {
  return <>{content.split(/(\*\*[^*\n]+\*\*)/g).map((part, i) => part.startsWith('**') && part.endsWith('**') && part.length > 4 ? <strong key={i}>{part.slice(2, -2)}</strong> : part)}</>;
}

export default function Chatbot() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const userId = user ? String(user.id_usuario) : '';
  const key = storageKey(userId);
  const [open, setOpen] = useState(false);
  const [id, setId] = useState<number | null>(null);
  const [messages, setMessages] = useState<(Pick<SacMessage, 'remetente' | 'conteudo'> & { actions?: SacAction[]; pending?: boolean })[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [failed, setFailed] = useState<{ text: string; search?: SearchCriteria } | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const [criteria, setCriteria] = useState({ cidade: '', checkin: '', checkout: '', hospedes: 1 });
  const bottom = useRef<HTMLDivElement>(null);
  const generation = useRef(0);
  const sending = useRef(false);
  const visible = Boolean(user) && pathname.startsWith('/app');

  useEffect(() => {
    const current = ++generation.current;
    sending.current = false;
    setFailed(null); setShowSearch(false); setOpen(false); setMessages([]); setDraft(''); setError(''); setBusy(false);
    const previous = userId ? savedId(storageKey(userId)) : null;
    setId(previous);
    if (!previous) return;
    setBusy(true);
    const controller = new AbortController();
    void api.sacHistory(previous, controller.signal).then(history => {
      if (current !== generation.current) return;
      setMessages(history.mensagens.map(({ remetente, conteudo }) => ({ remetente, conteudo })));
    }).catch(err => {
      if (current !== generation.current || controller.signal.aborted) return;
      if (err instanceof ApiError && err.status === 404) {
        remember(storageKey(userId), null); setId(null);
      } else setError(messageOf(err));
    }).finally(() => { if (current === generation.current) setBusy(false); });
    return () => { controller.abort(); generation.current++; };
  }, [userId]);

  useEffect(() => { if (open) bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages, open, busy]);
  // Atalhos como o do Perfil abrem este mesmo painel (ver lib/sac.ts).
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_SAC_EVENT, show);
    return () => window.removeEventListener(OPEN_SAC_EVENT, show);
  }, []);
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [open]);
  if (!visible) return null;
  const close = () => { setOpen(false); trigger.current?.focus(); };

  const startNew = () => {
    if (busy) return;
    generation.current++;
    setFailed(null); setShowSearch(false); input.current?.focus(); remember(key, null); setId(null); setMessages([]); setError(''); setDraft('');
  };
  const send = async (value: string, search?: SearchCriteria) => {
    const content = value.trim();
    if (!content || busy || sending.current || content.length > 2000) return;
    sending.current = true;
    const current = generation.current;
    setBusy(true); setError(''); setDraft(''); setFailed(null);
    setMessages(old => [...old, { remetente: 'CLIENTE', conteudo: content, pending: true }]);
    try {
      const result = await api.sacSend(content, id ?? undefined, search);
      if (current !== generation.current) return;
      const nextId = Number(result.id_atendimento);
      if (Number.isSafeInteger(nextId) && nextId > 0) {
        setId(nextId); remember(key, nextId);
      }
      setMessages(old => [...old.map(m => ({ ...m, pending: false })), { remetente: 'BOT', conteudo: result.resposta, actions: result.actions }]);
      if (result.searchRequested) setShowSearch(true);
    } catch (err) {
      if (current === generation.current) { setMessages(old => old.filter(m => !m.pending)); setFailed({ text: content, search }); setDraft(content); setError(messageOf(err)); }
    } finally { if (current === generation.current) { sending.current = false; setBusy(false); } }
  };

  return <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-50 md:bottom-6 md:right-6" aria-label="Atendimento HospedJá">
    {open && <section id="sac-panel" role="region" aria-label="Conversa com o SAC" className="sac-panel mb-3 flex h-[min(65vh,490px)] w-[min(calc(100vw-24px),350px)] flex-col overflow-hidden rounded-2xl border border-violet-100 bg-white shadow-2xl">
      <header className="flex items-center justify-between bg-violet-700 px-4 py-3 text-white">
        <div><strong className="text-sm">Assistente HospedJá</strong><p className="text-xs text-violet-100">Atendimento automático</p></div>
        <div className="flex gap-2"><button type="button" onClick={startNew} disabled={busy} className="rounded px-2 py-1 text-xs hover:bg-violet-600 disabled:opacity-50" title="Nova conversa">Novo</button><button type="button" onClick={close} aria-label="Fechar atendimento" className="rounded px-2 py-1 hover:bg-violet-600">✕</button></div>
      </header>
      <div role="log" aria-live="polite" aria-relevant="additions" className="flex-1 space-y-3 overflow-y-auto bg-violet-50/50 p-3 text-sm">
        {messages.length === 0 && <p className="rounded-xl bg-white p-3 text-gray-700">Olá! 👋 Sou o assistente do HospedJá. Como posso ajudar hoje?</p>}
        {messages.length === 0 && !busy && <div className="grid grid-cols-2 gap-2">{suggestions.map(question => <button key={question} type="button" onClick={() => void send(question)} className="rounded-xl border border-violet-200 bg-white p-2 text-left text-xs text-violet-800 hover:bg-violet-100">{question}</button>)}</div>}
        {messages.map((message, index) => <div key={index} className={`max-w-[90%] rounded-xl px-3 py-2 break-words whitespace-pre-wrap ${message.remetente === 'CLIENTE' ? 'ml-auto bg-violet-700 text-white' : 'mr-auto border border-violet-100 bg-white text-gray-800'}`}>{message.remetente === 'BOT' ? <BotText content={message.conteudo} /> : message.conteudo}{message.pending && <span className="block text-xs">Enviando…</span>}{message.actions?.filter(action => /^\/app\/(?:reservations(?:\/\d+)?|home|hotel\/\d+)(?:\?[^#]*)?$/.test(action.href)).map(action => <Link key={action.href} to={action.href} onClick={close} className="mt-2 block rounded-lg border border-violet-200 p-2 font-semibold text-violet-800">{action.label}</Link>)}</div>)}
        {busy && <p role="status" className="text-xs text-violet-700">Assistente respondendo…</p>}
        <div ref={bottom} />
      </div>
      {failed && <button type="button" disabled={busy} onClick={() => void send(failed.text, failed.search)} className="secondary-button">Tentar novamente</button>}
      {error && <p role="alert" className="px-3 pt-2 text-xs text-red-700">{error}</p>}
      <button type="button" aria-expanded={showSearch} onClick={() => setShowSearch(value => !value)} className="px-3 py-2 text-sm text-violet-800">{showSearch ? 'Ocultar filtros' : 'Buscar hospedagem por datas'}</button>
      {showSearch && <form aria-label="Buscar hospedagem" className="grid max-h-48 grid-cols-2 gap-2 overflow-y-auto px-3 pb-2 text-xs" onSubmit={event => { event.preventDefault(); setShowSearch(false); void send('Buscar hospedagem em ' + criteria.cidade + ', de ' + criteria.checkin + ' a ' + criteria.checkout + ', para ' + criteria.hospedes + ' hóspedes.', criteria); }}>
        <label>Cidade<input required minLength={2} maxLength={70} value={criteria.cidade} onChange={e => setCriteria({...criteria,cidade:e.target.value})} className="form-input" /></label>
        <label>Hóspedes<input required type="number" min={1} max={50} value={criteria.hospedes} onChange={e => setCriteria({...criteria,hospedes:Number(e.target.value)})} className="form-input" /></label>
        <label>Entrada<input required type="date" value={criteria.checkin} onChange={e => setCriteria({...criteria,checkin:e.target.value})} className="form-input" /></label>
        <label>Saída<input required type="date" value={criteria.checkout} onChange={e => setCriteria({...criteria,checkout:e.target.value})} className="form-input" /></label>
        <button disabled={busy} className="secondary-button col-span-2">Consultar disponibilidade</button>
      </form>}
      <form onSubmit={event => { event.preventDefault(); void send(draft); }} className="flex items-end gap-2 border-t border-gray-100 bg-white p-3">
        <label htmlFor="sac-message" className="sr-only">Sua mensagem</label>
        <textarea ref={input} id="sac-message" value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(draft); } }} maxLength={2000} rows={2} placeholder="Digite sua mensagem…" className="min-w-0 flex-1 resize-none rounded-xl border border-gray-200 p-2 text-sm text-gray-900 focus:border-violet-500" />
        <button type="submit" disabled={busy || !draft.trim()} className="rounded-xl bg-violet-700 px-3 py-3 text-xs font-semibold text-white disabled:opacity-50">Enviar</button>
      </form>
    </section>}
    <button ref={trigger} aria-controls="sac-panel" type="button" onClick={() => open ? close() : setOpen(true)} aria-label={open ? 'Recolher chatbot' : 'Abrir chatbot'} aria-expanded={open} className="ml-auto flex h-14 w-14 items-center justify-center rounded-full bg-violet-700 text-2xl text-white shadow-lg hover:bg-violet-800">{open ? '✕' : '💬'}</button>
  </div>;
}
