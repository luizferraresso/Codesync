import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout';
import { ErrorNotice } from '../components/Page';
import { useAuth } from '../context/AuthContext';
import { messageOf } from '../api/client';
import { loginDestination } from '../lib/navigation';

export default function VerifyMfaScreen() {
  const { pendingMfa, verifyMfa, logout } = useAuth();
  const navigate = useNavigate(), location = useLocation();
  const [code, setCode] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (submitting.current) return;
    submitting.current = true; setBusy(true); setError('');
    try { await verifyMfa(code); setCode(''); navigate(loginDestination(location.state?.from), {replace:true}); }
    catch (e) { setError(messageOf(e)); setCode(''); }
    finally { submitting.current = false; setBusy(false); }
  }
  function back() { logout(); navigate('/login', {replace:true,state:{from:location.state?.from}}); }
  return <AuthLayout title="Proteja sua conta" subtitle="A segunda etapa ajuda a manter seus dados seguros." heading="Verificação em duas etapas">
    {!pendingMfa ? <section className="space-y-4"><p className="notice">Inicie um novo login para receber um código.</p><Link className="primary-button w-full" to="/login" replace>Voltar ao login</Link></section> : <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-gray-600">Enviamos um código de seis dígitos ao e-mail cadastrado. Ele é válido por cinco minutos. Confira também a caixa de spam.</p>
      {error && <ErrorNotice message={error}/>}
      <label className="field-label" htmlFor="mfa-code">Código de segurança</label>
      <input id="mfa-code" className="form-input font-mono" autoFocus autoComplete="one-time-code" inputMode="numeric" maxLength={6} pattern="[0-9]{6}" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))} required disabled={busy}/>
      <button className="primary-button w-full" disabled={busy}>{busy?'Verificando…':'Verificar e entrar'}</button>
      <p className="text-xs text-gray-500">Não recebeu? Aguarde um minuto e volte ao login para solicitar outro código.</p>
      <button type="button" className="secondary-button w-full" disabled={busy} onClick={back}>Voltar ao login</button>
    </form>}
  </AuthLayout>;
}
