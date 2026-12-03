import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Page, ErrorNotice } from '../components/Page';
import { useAuth } from '../context/AuthContext';
import { useCatalog } from '../context/CatalogContext';
import { api } from '../api';
import { messageOf } from '../api/client';
import { passwordError } from '../lib/validation';
import { canReadAudit } from '../lib/audit';
import { openSac } from '../lib/sac';
import Icon, {type IconName} from '../components/Icon';
import { ThemeSelector } from '../components/ThemeToggle';

export function AccountScreen() {
  const { user, logout } = useAuth();
  const { favorites } = useCatalog();
  const navigate = useNavigate();
  if (!user) return null;
  const roles: Record<string,string> = { CLIENTE:'Viajante', GUIA:'Guia local', GESTOR_HOSPEDAGEM:'Gestor de hospedagem', ADMIN:'Administrador' };
  const personal: {icon:IconName;label:string;subtitle:string;path:string}[] = [
    {icon:'heart',label:'Favoritos',subtitle:'Lugares que você salvou',path:'/app/favorites'},
    {icon:'calendar',label:'Minhas reservas',subtitle:'Acompanhar reservas e rascunhos',path:'/app/reservations'},
    {icon:'edit',label:'Editar perfil',subtitle:'Nome, telefone e data de nascimento',path:'/app/edit-profile'},
    {icon:'lock',label:'Segurança',subtitle:'Alterar sua senha',path:'/app/security'},
    {icon:'shield',label:'Ocorrências e minha situação',subtitle:'Relatos, penalidades e pedidos de revisão',path:'/app/cases'},
  ];
  const professional: typeof personal = [];
  if(user.tipo_usuario==='GUIA') professional.push({icon:'compass',label:'Área do guia',subtitle:'Meu cadastro, fotos e aprovação',path:'/guia'});
  if(['CLIENTE','GESTOR_HOSPEDAGEM','ADMIN'].includes(user.tipo_usuario)) professional.push({icon:'building',label:user.tipo_usuario==='CLIENTE'?'Cadastrar minha hospedagem':'Área da hospedagem',subtitle:'Dados, quartos, fotos e situação dos cadastros',path:'/hotel'});
  if(user.tipo_usuario==='ADMIN') professional.push({icon:'shield',label:'Administração de cadastros',subtitle:'Analisar e aprovar hospedagens e guias',path:'/app/admin/cadastros'});
  if(user.tipo_usuario==='ADMIN') professional.push({icon:'shield',label:'Decisões humanas e estornos',subtitle:'Análise, penalidades, devoluções e conciliação',path:'/app/admin/workflows'});
  if(canReadAudit(user.tipo_usuario)) professional.push({icon:'list',label:'Logs de auditoria',subtitle:'Eventos, resultados e alterações do sistema',path:'/app/admin/logs'});
  const menu = (items:typeof personal) => <div className="profile-menu">{items.map(item=><Link key={item.path} to={item.path} className="profile-menu-item"><span className="profile-menu-icon"><Icon name={item.icon}/></span><div className="flex-1 min-w-0"><strong>{item.label}</strong><p>{item.subtitle}</p></div><Icon name="chevron" size={17} className="text-gray-400"/></Link>)}</div>;
  return <section className="profile">
    <header className="profile-summary"><span className="profile-avatar" aria-hidden="true">{user.nome.slice(0,1)}</span><div className="min-w-0"><p>{roles[user.tipo_usuario]||'Minha conta'}</p><h1>{user.nome}</h1><p className="mt-1">{user.email}</p><span className="profile-favorites"><Icon name="heart" size={17}/>{favorites.length} {favorites.length===1?'hospedagem favorita':'hospedagens favoritas'}</span></div></header>
    <div className="profile-columns"><div className="flex flex-col gap-7"><div className="profile-group"><h2>Sua conta e suas viagens</h2>{menu(personal)}</div><ThemeSelector /></div><div className="flex flex-col gap-7">
      {!!professional.length&&<div className="profile-group"><h2>Área profissional</h2>{menu(professional)}</div>}
      {/* O SAC é o chatbot flutuante: o atalho abre o mesmo painel, sem levar a outra tela. */}
      <div className="profile-group"><h2>Precisa de ajuda?</h2><div className="profile-menu"><button type="button" className="profile-menu-item w-full text-left" onClick={openSac}><span className="profile-menu-icon"><Icon name="message"/></span><div className="flex-1 min-w-0"><strong>Atendimento online (SAC)</strong><p>Tire dúvidas sobre hospedagens, reservas, pagamento e cancelamento com o assistente virtual.</p></div><Icon name="chevron" size={17} className="text-gray-400"/></button></div></div>
    </div></div>
    <button className="logout-button" onClick={()=>{logout();navigate('/login',{replace:true});}}><Icon name="logout" size={19}/>Sair da conta</button>
  </section>;
}

export function EditAccountScreen() {
  const { user, updateProfile } = useAuth();
  const [name, setName] = useState(user?.nome || '');
  const [phone, setPhone] = useState(user?.telefone || '');
  const [birth, setBirth] = useState(user?.data_nascimento?.slice(0, 10) || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const changed = name !== user?.nome || phone !== (user?.telefone || '') || birth !== (user?.data_nascimento?.slice(0, 10) || '');
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (loading) return;
    setSaved(false); setError('');
    if (birth && birth > new Date().toISOString().slice(0, 10)) { setError('A data de nascimento não pode estar no futuro.'); return; }
    setLoading(true);
    try { await updateProfile({ nome: name.trim(), telefone: phone || null, data_nascimento: birth || null }); setSaved(true); }
    catch (e) { setError(messageOf(e)); }
    finally { setLoading(false); }
  }
  return <Page title="Editar perfil" back="/app/profile"><form onSubmit={save} className="card flex flex-col gap-5">
    {error && <ErrorNotice message={error} />}{saved && <p role="status" className="notice">Perfil atualizado com sucesso.</p>}
    <label className="field-label">Nome completo<input className="form-input mt-2" autoComplete="name" value={name} onChange={e => { setName(e.target.value); setSaved(false); }} required maxLength={120} /></label>
    <label className="field-label">E-mail<input className="form-input mt-2 bg-gray-100" value={user?.email} readOnly /></label>
    <p className="text-xs text-gray-500 -mt-3">O e-mail e o CPF não podem ser alterados por esta tela. Seu CPF não é exibido por privacidade.</p>
    <label className="field-label">Telefone<input className="form-input mt-2" type="tel" autoComplete="tel" value={phone} onChange={e => { setPhone(e.target.value); setSaved(false); }} maxLength={20} /></label>
    <label className="field-label">Data de nascimento<input className="form-input mt-2" type="date" value={birth} max={new Date().toISOString().slice(0, 10)} onChange={e => { setBirth(e.target.value); setSaved(false); }} /></label>
    <button className="primary-button" disabled={loading || !changed}>{loading ? 'Salvando…' : 'Salvar alterações'}</button>
    <Link className="secondary-button text-center" to="/app/profile">Voltar ao perfil</Link>
  </form></Page>;
}

export function PasswordScreen() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (loading) return;
    setError('');
    const invalid = passwordError(next);
    if (invalid) { setError(invalid); return; }
    if (next !== confirm) { setError('As senhas precisam ser iguais.'); return; }
    setLoading(true);
    try { await api.changePassword(current, next); logout('Senha alterada com sucesso. Entre novamente com sua nova senha.'); navigate('/login', { replace: true }); }
    catch (e) { setError(messageOf(e)); }
    finally { setLoading(false); }
  }
  return <Page title="Segurança" back="/app/profile"><form onSubmit={save} className="card flex flex-col gap-5">
    <h2 className="font-display font-bold">Alterar senha</h2><p className="text-sm text-gray-500">Após a alteração, entre novamente com a nova senha. As sessões anteriores serão revogadas.</p>
    {error && <ErrorNotice message={error} />}
    <label className="field-label">Senha atual<input type="password" autoComplete="current-password" className="form-input mt-2" value={current} onChange={e => setCurrent(e.target.value)} required /></label>
    <label className="field-label">Nova senha<input type="password" autoComplete="new-password" className="form-input mt-2" value={next} onChange={e => setNext(e.target.value)} minLength={10} maxLength={72} required /></label>
    <label className="field-label">Confirmar nova senha<input type="password" autoComplete="new-password" className="form-input mt-2" value={confirm} onChange={e => setConfirm(e.target.value)} minLength={10} maxLength={72} required /></label>
    <button className="primary-button" disabled={loading}>{loading ? 'Alterando…' : 'Alterar senha'}</button>
  </form><Link className="text-violet-700 underline" to="/forgot-password">Recuperar senha por e-mail</Link></Page>;
}
