import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import Logo from './Logo';
import Icon from './Icon';
import { ThemeIconButton } from './ThemeToggle';

export default function AuthLayout({ title, subtitle, children, back, heading }: { title: string; subtitle: string; children: ReactNode; back?: string; heading?: string }) {
  return <section className="auth-layout">
    <aside className="auth-aside">
      <ThemeIconButton className="auth-theme" />
      {back && <Link to={back} className="auth-back"><Icon name="back" size={18} />Voltar ao login</Link>}
      <Link to="/app/home" aria-label="HospedJá — início"><Logo size={42} light /></Link>
      <h1>{title}</h1><p>{subtitle}</p>
      <div className="auth-aside-art"><Icon name="compass" size={38} /><p>Um lugar para ficar.<br/>Novos caminhos para descobrir.</p></div>
    </aside>
    <div className="auth-panel">{heading && <h2>{heading}</h2>}{children}</div>
  </section>;
}
