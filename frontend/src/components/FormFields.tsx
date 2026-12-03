import { useState } from 'react';

export type FieldErrors = Record<string, string>;

/** Leva o foco ao primeiro campo com erro, na ordem visual do formulário. */
export function focusFirstError(form: HTMLFormElement | null, order: string[], errors: FieldErrors) {
  const first = order.find(name => errors[name]);
  if (first) form?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
  return first;
}

/** Atributos de acessibilidade de um campo que pode ter erro. */
export function errorProps(name: string, errors: FieldErrors, extra?: string) {
  const ids = [extra, errors[name] ? `${name}-erro` : ''].filter(Boolean).join(' ');
  return { name, 'aria-invalid': errors[name] ? true : undefined, 'aria-describedby': ids || undefined } as const;
}

export function FieldError({ name, errors }: { name: string; errors: FieldErrors }) {
  return errors[name] ? <span id={`${name}-erro`} className="field-error">{errors[name]}</span> : null;
}

/**
 * Senha e confirmação lado a lado com o mesmo botão de mostrar/ocultar e aviso imediato de coincidência.
 * Mantém os limites do backend: mínimo de 10 caracteres e 72 bytes.
 */
export function PasswordPair({ password, confirm, onPassword, onConfirm, errors, disabled = false, label = 'Senha', confirmLabel = 'Confirmar senha', names = ['password', 'confirm'] }: {
  password: string; confirm: string; onPassword: (value: string) => void; onConfirm: (value: string) => void;
  errors: FieldErrors; disabled?: boolean; label?: string; confirmLabel?: string; names?: [string, string];
}) {
  const [visible, setVisible] = useState(false);
  const [first, second] = names;
  const type = visible ? 'text' : 'password';
  const match = confirm ? (confirm === password ? 'ok' : 'bad') : '';
  const toggle = <button type="button" className="password-toggle" aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? 'Ocultar' : 'Mostrar'}</button>;
  return <>
    <div>
      <label htmlFor={`${first}-campo`}>{label}</label>
      <div className="password-field"><input id={`${first}-campo`} className="form-input" type={type} autoComplete="new-password" minLength={10} maxLength={72} value={password} disabled={disabled} onChange={event => onPassword(event.target.value)} required {...errorProps(first, errors, `${first}-ajuda`)} />{toggle}</div>
      <span id={`${first}-ajuda`} className="field-hint">Pelo menos 10 caracteres.{password ? ` ${password.length} digitado${password.length === 1 ? '' : 's'}.` : ''}</span>
      <FieldError name={first} errors={errors} />
    </div>
    <div>
      <label htmlFor={`${second}-campo`}>{confirmLabel}</label>
      <div className="password-field"><input id={`${second}-campo`} className="form-input" type={type} autoComplete="new-password" minLength={10} maxLength={72} value={confirm} disabled={disabled} onChange={event => onConfirm(event.target.value)} required {...errorProps(second, errors, `${second}-situacao`)} /></div>
      <span id={`${second}-situacao`} className={`password-match ${match ? `is-${match}` : ''}`} aria-live="polite">{match === 'ok' ? 'As senhas coincidem.' : match === 'bad' ? 'As senhas ainda não coincidem.' : ''}</span>
      <FieldError name={second} errors={errors} />
    </div>
  </>;
}
