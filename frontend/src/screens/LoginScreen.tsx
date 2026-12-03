
import { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout';
import { useAuth } from '../context/AuthContext';
import { messageOf } from '../api/client';
import { ErrorNotice } from '../components/Page';
import { loginDestination } from '../lib/navigation';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const { login, notice } = useAuth();
  const location = useLocation();
  const [error, setError] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError('');
    setLoading(true);

    try {
      const result = await login(email, password);
      setPassword('');
      navigate(result === 'mfa' ? '/verify-2fa' : loginDestination(location.state?.from), { replace: true, state: { from: location.state?.from } });
    } catch (error) {
      setError(messageOf(error));
    } finally {
      setLoading(false);
    }
  };

  return <AuthLayout title="Bem-vindo de volta!" subtitle="Sua próxima viagem começa com uma boa escolha." heading="Entre na sua conta">
    <p className="auth-panel-intro">Acesse seus favoritos, reservas e cadastros.</p>
    <form onSubmit={handleLogin}>
      {notice && <p role="status" className="notice">{notice}</p>}
      {location.state?.registered && <p role="status" className="notice">Conta criada com sucesso. Entre com seu e-mail e senha.</p>}
      {error && <ErrorNotice message={error} />}
      <div><label htmlFor="login-email">E-mail</label><input id="login-email" className="form-input mt-2" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="seu@email.com" required /></div>
      <div><div className="flex items-center justify-between gap-3"><label htmlFor="login-password">Senha</label><Link to="/forgot-password" className="text-sm text-violet-700 font-semibold">Esqueci a senha</Link></div>
        <div className="relative mt-2"><input id="login-password" className="form-input !pr-24" type={showPwd ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required /><button type="button" aria-label={showPwd ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setShowPwd(!showPwd)} className="absolute right-1 top-1 bottom-1 px-3 text-sm font-semibold text-violet-700 rounded-lg">{showPwd ? 'Ocultar' : 'Mostrar'}</button></div>
      </div>
      <button type="submit" disabled={loading} className="primary-button w-full">{loading ? 'Entrando...' : 'Entrar'}</button>
      <Link to="/app/home" className="secondary-button w-full">Explorar sem entrar</Link>
    </form>
    <p className="auth-footer">Não tem conta? <Link to="/register" className="font-semibold text-violet-700">Criar conta</Link></p>
  </AuthLayout>;
}
