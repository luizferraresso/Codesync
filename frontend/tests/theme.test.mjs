import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {applyTheme, createThemeController, NATIVE_THEME_EVENT, systemThemeSource, parseThemeChoice, readThemeChoice, resolveTheme, THEME_META_COLORS, THEME_STORAGE_KEY, writeThemeChoice} from '../src/lib/theme.ts';

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {data, getItem: key => data.has(key) ? data.get(key) : null, setItem: (key, value) => data.set(key, String(value)), removeItem: key => data.delete(key)};
}
function fakeDocument() {
  const attrs = {}; const meta = {};
  return {attrs, meta, documentElement: {setAttribute: (name, value) => { attrs[name] = value; }, style: {colorScheme: ''}}, querySelector: selector => selector === 'meta[name="theme-color"]' ? {setAttribute: (name, value) => { meta[name] = value; }} : null};
}
function fakeMedia(matches) {
  const listeners = [];
  return {matches, listeners, addEventListener: (_type, listener) => listeners.push(listener), change(next) { this.matches = next; listeners.forEach(listener => listener()); }};
}
const blocked = {getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('bloqueado'); }, removeItem() { throw new Error('bloqueado'); }};

test('a escolha salva vale mais que o sistema; sem escolha, segue o sistema', () => {
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('dark', false), 'dark');
  assert.equal(resolveTheme('system', true), 'dark');
  assert.equal(resolveTheme('system', false), 'light');
  for (const value of [null, undefined, '', 'DARK', 'auto', 1, {}]) assert.equal(parseThemeChoice(value), 'system');
});

test('gravar e ler a escolha no aparelho; "Sistema" apaga a chave e armazenamento bloqueado não quebra', () => {
  const storage = memoryStorage();
  assert.equal(readThemeChoice(storage), 'system');
  assert.equal(writeThemeChoice(storage, 'dark'), true);
  assert.equal(storage.data.get(THEME_STORAGE_KEY), 'dark');
  assert.equal(readThemeChoice(storage), 'dark');
  assert.equal(writeThemeChoice(storage, 'system'), true);
  assert.equal(storage.data.has(THEME_STORAGE_KEY), false);
  assert.equal(readThemeChoice(memoryStorage({[THEME_STORAGE_KEY]: 'roxo'})), 'system');
  assert.equal(readThemeChoice(blocked), 'system');
  assert.equal(writeThemeChoice(blocked, 'dark'), false);
  assert.equal(writeThemeChoice(null, 'dark'), false);
  assert.equal(readThemeChoice(null), 'system');
});

test('applyTheme marca o <html> e a cor da barra do navegador', () => {
  const doc = fakeDocument();
  applyTheme(doc, 'dark');
  assert.equal(doc.attrs['data-theme'], 'dark');
  assert.equal(doc.documentElement.style.colorScheme, 'dark');
  assert.equal(doc.meta.content, THEME_META_COLORS.dark);
  applyTheme({...doc, querySelector: () => null}, 'light');
  assert.equal(doc.attrs['data-theme'], 'light');
});

test('controlador: segue o sistema ao vivo, grava a escolha, avisa os botões e restaura do app', () => {
  const storage = memoryStorage(); const media = fakeMedia(false); const doc = fakeDocument(); const persisted = [];
  const controller = createThemeController({storage, media, doc, persist: choice => persisted.push(choice)});
  assert.deepEqual(controller.getState(), {choice: 'system', theme: 'light'});
  assert.equal(doc.attrs['data-theme'], 'light');
  let calls = 0; const unsubscribe = controller.subscribe(() => { calls += 1; });
  media.change(true);
  assert.deepEqual(controller.getState(), {choice: 'system', theme: 'dark'});
  assert.equal(doc.attrs['data-theme'], 'dark');
  const before = controller.getState();
  media.change(true);
  assert.equal(controller.getState(), before, 'sem mudança, o mesmo objeto (useSyncExternalStore)');
  controller.setChoice('light');
  assert.deepEqual(controller.getState(), {choice: 'light', theme: 'light'});
  assert.equal(storage.data.get(THEME_STORAGE_KEY), 'light');
  assert.deepEqual(persisted, ['light']);
  media.change(false); media.change(true);
  assert.equal(controller.getState().theme, 'light', 'escolha explícita ignora o sistema');
  controller.restoreChoice('dark');
  assert.deepEqual(controller.getState(), {choice: 'dark', theme: 'dark'});
  assert.equal(storage.data.get(THEME_STORAGE_KEY), 'dark');
  assert.deepEqual(persisted, ['light'], 'restaurar não regrava no app');
  const state = controller.getState();
  controller.restoreChoice(null); controller.restoreChoice('dark');
  assert.equal(controller.getState(), state);
  unsubscribe(); const seen = calls; controller.setChoice('system');
  assert.equal(calls, seen);
  assert.equal(controller.getState().theme, 'dark');
  const bare = createThemeController();
  assert.deepEqual(bare.getState(), {choice: 'system', theme: 'light'});
  bare.setChoice('dark');
  assert.equal(bare.getState().theme, 'dark');
});

test('o script de pré-pintura segue a mesma regra do src/lib/theme.ts', () => {
  const source = readFileSync(new URL('../public/assets/theme-init-v1.js', import.meta.url), 'utf8');
  for (const saved of [null, 'light', 'dark', 'system', 'inválido']) for (const systemDark of [false, true]) {
    const doc = fakeDocument();
    const storage = memoryStorage(saved === null ? {} : {[THEME_STORAGE_KEY]: saved});
    vm.runInNewContext(source, {window: {localStorage: storage, matchMedia: () => ({matches: systemDark})}, document: doc});
    const expected = resolveTheme(parseThemeChoice(saved), systemDark);
    assert.equal(doc.attrs['data-theme'], expected, `${saved}/${systemDark}`);
    assert.equal(doc.documentElement.style.colorScheme, expected);
    assert.equal(doc.meta.content, THEME_META_COLORS[expected]);
  }
  const doc = fakeDocument();
  vm.runInNewContext(source, {window: {get localStorage() { throw new Error('bloqueado'); }}, document: doc});
  assert.equal(doc.attrs['data-theme'], 'light');
});

test('no app, o modo noturno informado pela MainActivity vale mais que o prefers-color-scheme da WebView', () => {
  const listeners = {};
  const win = {__hospedjaSystemDark: true, matchMedia: () => ({matches: false}), addEventListener: (type, listener) => { listeners[type] = listener; }};
  const source = systemThemeSource(win);
  assert.equal(source.matches, true);
  const controller = createThemeController({storage: memoryStorage(), media: source});
  assert.equal(controller.getState().theme, 'dark');
  win.__hospedjaSystemDark = false; listeners[NATIVE_THEME_EVENT]();
  assert.equal(controller.getState().theme, 'light');
  const query = {matches: true};
  assert.equal(systemThemeSource({matchMedia: q => (assert.equal(q, '(prefers-color-scheme: dark)'), query), addEventListener() {}}), query);
  assert.equal(systemThemeSource({addEventListener() {}}), null);
  const source2 = readFileSync(new URL('../public/assets/theme-init-v1.js', import.meta.url), 'utf8');
  for (const nativeDark of [true, false]) {
    const doc = fakeDocument();
    vm.runInNewContext(source2, {window: {__hospedjaSystemDark: nativeDark, localStorage: memoryStorage(), matchMedia: () => ({matches: !nativeDark})}, document: doc});
    assert.equal(doc.attrs['data-theme'], nativeDark ? 'dark' : 'light');
  }
});

// Contraste WCAG 2.x dos tokens do tema escuro (AA: 4,5:1 para texto normal).
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b;
}
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };

test('tokens do tema escuro passam no AA de contraste', () => {
  const css = readFileSync(new URL('../src/theme.css', import.meta.url), 'utf8');
  const start = css.indexOf(':root[data-theme=dark] {');
  assert.ok(start > 0);
  const dark = css.slice(start, css.indexOf('}', start));
  const token = name => { const match = dark.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`)); assert.ok(match, name); return match[1]; };
  const backgrounds = ['surface', 'surface-raised', 'surface-sunken', 'color-gray-50'].map(token);
  for (const text of ['ink', 'muted', 'brand-ink', 'brand-ink-strong', 'color-gray-500', 'color-gray-600', 'color-gray-700', 'color-gray-900', 'color-red-700', 'color-emerald-700', 'color-amber-700', 'color-orange-600'])
    for (const background of backgrounds) assert.ok(contrast(token(text), background) >= 4.5, `${text} sobre ${background}: ${contrast(token(text), background).toFixed(2)}`);
  for (const [text, background] of [['color-red-700', 'color-red-50'], ['color-emerald-700', 'color-emerald-50'], ['color-amber-700', 'color-amber-50'], ['brand-ink', 'surface-soft'], ['brand-ink-strong', 'surface-soft-strong'], ['color-gray-600', 'color-gray-100']])
    assert.ok(contrast(token(text), token(background)) >= 4.5, `${text} sobre ${background}`);
  assert.ok(contrast('#ffffff', '#7c3aed') >= 4.5, 'botão principal');
});
