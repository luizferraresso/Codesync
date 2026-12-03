// Tema claro/escuro. A escolha fica só no aparelho (localStorage; no app, também no
// @capacitor/preferences) e nunca vai para o servidor. "system" segue o prefers-color-scheme.
// O public/assets/theme-init-v1.js repete a mesma regra antes da primeira pintura: mantenha os dois iguais.
export type ThemeChoice = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'hospedja.theme';
export const THEME_CHOICES: readonly ThemeChoice[] = ['light', 'dark', 'system'];
export const THEME_LABELS: Record<ThemeChoice, string> = { light: 'Claro', dark: 'Escuro', system: 'Sistema' };
/** Cor da barra do navegador (meta theme-color) em cada tema. */
export const THEME_META_COLORS: Record<ResolvedTheme, string> = { light: '#7C3AED', dark: '#0f1217' };
export const DARK_QUERY = '(prefers-color-scheme: dark)';

export function parseThemeChoice(value: unknown): ThemeChoice {
  return value === 'light' || value === 'dark' || value === 'system' ? value : 'system';
}

export function resolveTheme(choice: ThemeChoice, systemPrefersDark: boolean): ResolvedTheme {
  if (choice === 'system') return systemPrefersDark ? 'dark' : 'light';
  return choice;
}

type KeyValueStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Lê a escolha salva. Armazenamento bloqueado ou valor estranho valem como "system". */
export function readThemeChoice(storage: KeyValueStore | null | undefined): ThemeChoice {
  try { return parseThemeChoice(storage?.getItem(THEME_STORAGE_KEY)); } catch { return 'system'; }
}

/** Grava a escolha; "system" apaga a chave para voltar a seguir o aparelho. */
export function writeThemeChoice(storage: KeyValueStore | null | undefined, choice: ThemeChoice): boolean {
  if (!storage) return false;
  try {
    if (choice === 'system') storage.removeItem(THEME_STORAGE_KEY);
    else storage.setItem(THEME_STORAGE_KEY, choice);
    return true;
  } catch { return false; }
}

type ThemeRoot = { setAttribute(name: string, value: string): void; style: { colorScheme: string } };
type ThemeDocument = { documentElement: ThemeRoot; querySelector(selector: string): { setAttribute(name: string, value: string): void } | null };

export function applyTheme(doc: ThemeDocument, theme: ResolvedTheme) {
  doc.documentElement.setAttribute('data-theme', theme);
  doc.documentElement.style.colorScheme = theme;
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_META_COLORS[theme]);
}

export interface ThemeState { choice: ThemeChoice; theme: ResolvedTheme }
type MediaList = { matches: boolean; addEventListener?(type: 'change', listener: () => void): void };

/** Evento que a MainActivity do app dispara quando o modo noturno do Android muda. */
export const NATIVE_THEME_EVENT = 'hospedja:system-theme';
type ThemeWindow = { __hospedjaSystemDark?: unknown; matchMedia?: (query: string) => MediaList; addEventListener(type: string, listener: () => void): void };

/** De onde vem o tema do sistema: no app, o valor informado pela MainActivity; no site, o prefers-color-scheme. */
export function systemThemeSource(win: ThemeWindow): MediaList | null {
  if (typeof win.__hospedjaSystemDark === 'boolean') {
    return { get matches() { return win.__hospedjaSystemDark === true; }, addEventListener: (_type, listener) => win.addEventListener(NATIVE_THEME_EVENT, listener) };
  }
  return win.matchMedia?.(DARK_QUERY) ?? null;
}

export interface ThemeControllerOptions {
  storage?: KeyValueStore | null;
  media?: MediaList | null;
  doc?: ThemeDocument | null;
  /** Chamado a cada escolha da pessoa (ex.: gravar no @capacitor/preferences). */
  persist?: (choice: ThemeChoice) => void;
}

/** Estado único do tema: vários botões (barra, Perfil, login) ficam sincronizados. */
export function createThemeController({ storage, media, doc, persist }: ThemeControllerOptions = {}) {
  const listeners = new Set<() => void>();
  let choice = readThemeChoice(storage);
  let state: ThemeState = { choice, theme: resolveTheme(choice, Boolean(media?.matches)) };
  const update = () => {
    const theme = resolveTheme(choice, Boolean(media?.matches));
    if (theme !== state.theme || choice !== state.choice) state = { choice, theme };
    if (doc) applyTheme(doc, state.theme);
    listeners.forEach(listener => listener());
  };
  media?.addEventListener?.('change', update);
  if (doc) applyTheme(doc, state.theme);
  return {
    getState: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    /** Escolha feita pela pessoa: aplica, grava no aparelho e avisa o persist. */
    setChoice(next: ThemeChoice) {
      choice = parseThemeChoice(next);
      writeThemeChoice(storage, choice);
      persist?.(choice);
      update();
    },
    /** Escolha vinda de outro armazenamento (Preferences do app): aplica sem chamar o persist. */
    restoreChoice(saved: unknown) {
      if (saved === null || saved === undefined) return;
      const next = parseThemeChoice(saved);
      if (next === choice) return;
      choice = next;
      writeThemeChoice(storage, choice);
      update();
    },
  };
}

export type ThemeController = ReturnType<typeof createThemeController>;
