import { useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { createThemeController, DARK_QUERY, THEME_CHOICES, THEME_LABELS, THEME_STORAGE_KEY, type ThemeController } from '../lib/theme';

let controller: ThemeController | null = null;

function safeLocalStorage() {
  try { return window.localStorage; } catch { return null; }
}

/** Controlador único da página. No app Android, também guarda e restaura pelo @capacitor/preferences. */
export function themeController() {
  if (controller) return controller;
  const native = Capacitor.isNativePlatform();
  const persist = (choice: string) => {
    if (native) Preferences.set({ key: THEME_STORAGE_KEY, value: choice }).catch(() => {});
  };
  controller = createThemeController({ storage: safeLocalStorage(), media: window.matchMedia?.(DARK_QUERY) ?? null, doc: document, persist });
  const created = controller;
  // O WebView pode perder o localStorage; o Preferences do app é a cópia durável.
  if (native) Preferences.get({ key: THEME_STORAGE_KEY }).then(({ value }) => created.restoreChoice(value)).catch(() => {});
  return controller;
}

export function useTheme() {
  const current = themeController();
  const state = useSyncExternalStore(current.subscribe, current.getState, current.getState);
  return { ...state, setChoice: current.setChoice };
}

function SunMoon({ dark }: { dark: boolean }) {
  return <svg aria-hidden="true" width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    {dark
      ? <path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z" />
      : <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z" />}
  </svg>;
}

/** Botão sol/lua: troca direto entre claro e escuro (barra do desktop e telas de login). */
export function ThemeIconButton({ className = '' }: { className?: string }) {
  const { theme, setChoice } = useTheme();
  const dark = theme === 'dark';
  const label = dark ? 'Usar tema claro' : 'Usar tema escuro';
  return <button type="button" className={`theme-icon-button ${className}`} aria-label={label} title={label} onClick={() => setChoice(dark ? 'light' : 'dark')}>
    <SunMoon dark={dark} />
  </button>;
}

/** Seletor do Perfil: Claro, Escuro ou Sistema. */
export function ThemeSelector() {
  const { choice, setChoice } = useTheme();
  return <div className="profile-group">
    <h2 id="theme-selector-title">Aparência</h2>
    <div className="profile-menu theme-selector">
      <div role="radiogroup" aria-labelledby="theme-selector-title" className="theme-options">
        {THEME_CHOICES.map(option => <label key={option} className="theme-option">
          <input type="radio" name="hospedja-theme" value={option} checked={choice === option} onChange={() => setChoice(option)} />
          <span>{THEME_LABELS[option]}</span>
        </label>)}
      </div>
      <p className="theme-hint">“Sistema” segue o tema do seu aparelho. A escolha fica salva só neste aparelho.</p>
    </div>
  </div>;
}
