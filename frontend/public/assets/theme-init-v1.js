// Aplica o tema salvo (ou o do sistema) antes da primeira pintura, para a tela não piscar branca.
// Arquivo externo porque a CSP do site não aceita script inline. A regra é a mesma de src/lib/theme.ts.
// O nome tem versão porque /assets é servido com cache imutável: ao mudar, crie theme-init-v2.js.
(function () {
  var choice = 'system';
  try {
    var saved = window.localStorage.getItem('hospedja.theme');
    if (saved === 'light' || saved === 'dark') choice = saved;
  } catch (error) { /* armazenamento bloqueado: segue o sistema */ }
  var dark = false;
  // No app Android, a MainActivity informa o modo noturno (a WebView do Android 12 não repassa ao CSS).
  if (typeof window.__hospedjaSystemDark === 'boolean') dark = window.__hospedjaSystemDark;
  else try { dark = Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); } catch (error) { dark = false; }
  var theme = choice === 'system' ? (dark ? 'dark' : 'light') : choice;
  var root = document.documentElement;
  root.setAttribute('data-theme', theme);
  root.style.colorScheme = theme;
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#0f1217' : '#7C3AED');
})();
