import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import Icon from './Icon';

export function Page({ title, children, back = '/app/home', wide = false }: { title: string; children: ReactNode; back?: string; wide?: boolean }) {
  return <section className={`page ${wide ? 'page-wide' : ''}`}>
    <header className="page-heading"><div className="page-heading-inner">
      <Link to={back} aria-label="Voltar" className="back-button"><Icon name="back" size={20} /></Link>
      <h1>{title}</h1>
    </div></header>
    <div className="page-content">{children}</div>
  </section>;
}
export function ErrorNotice({ message, retry }: { message: string; retry?: () => void }) {
  return <div role="alert" className="error-notice"><p>{message}</p>{retry && <button type="button" onClick={retry} className="mt-3 font-bold underline">Tentar novamente</button>}</div>;
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty-state"><span className="empty-icon"><Icon name="compass" size={30} /></span><div>{children}</div></div>;
}
