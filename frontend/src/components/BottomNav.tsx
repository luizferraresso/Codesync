import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Logo from './Logo';
import Icon, { type IconName } from './Icon';
import { ThemeIconButton } from './ThemeToggle';

const tabs: { path: string; label: string; icon: IconName }[] = [
  { path: '/app/home', label: 'Início', icon: 'home' },
  { path: '/app/favorites', label: 'Favoritos', icon: 'heart' },
  { path: '/app/guides', label: 'Guias', icon: 'pin' },
  { path: '/app/reservations', label: 'Reservas', icon: 'calendar' },
  { path: '/app/profile', label: 'Perfil', icon: 'user' },
];

export default function BottomNav() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const activeTab = pathname.startsWith('/hotel') || pathname.startsWith('/guia') || pathname.startsWith('/app/admin') || ['/app/security', '/app/edit-profile'].includes(pathname)
    ? '/app/profile' : pathname.startsWith('/app/hotel') ? '/app/home' : pathname.startsWith('/app/guide/') ? '/app/guides' : ['/app/booking', '/app/payment', '/app/payment-status'].includes(pathname) ? '/app/reservations' : pathname;

  return <nav aria-label="Navegação principal" className="site-nav">
    <div className="site-nav-inner">
      <Link to="/app/home" className="desktop-brand" aria-label="HospedJá — início"><Logo size={36} /></Link>
      <div className="nav-tabs">{tabs.map(tab => <button key={tab.path} type="button" aria-current={activeTab === tab.path ? 'page' : undefined} onClick={() => navigate(tab.path)} className={`nav-tab ${activeTab === tab.path ? 'is-active' : ''}`}>
        <Icon name={tab.icon} size={21} /><span>{tab.label}</span>
      </button>)}</div>
      <ThemeIconButton className="nav-theme" />
      <Link className="nav-account" to={user ? '/app/profile' : '/login'}>{user ? <><span className="nav-avatar">{user.nome.slice(0, 1)}</span><span>Minha conta</span></> : <><Icon name="user" size={18} /><span>Entrar</span></>}</Link>
    </div>
  </nav>;
}
