'use strict';
// Modo escuro no aparelho autorizado (USB). Somente leitura: bloqueia todo envio que não seja
// GET/HEAD/OPTIONS, não faz login e, no fim, devolve a escolha de tema ao estado inicial.
// Capturas vão para fora do repositório (evidencias-locais), porque podem mostrar dados da produção.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createRequire } = require('node:module');
const req = createRequire(path.resolve(__dirname, '../../frontend/package.json'));
const { _android } = req('playwright');
// axe-core injetado direto: o AxeBuilder abre uma aba nova, o que a WebView do Android não permite.
const axeSource = fs.readFileSync(req.resolve('axe-core/axe.min.js'), 'utf8');
const expect = req('@playwright/test').expect.configure({ timeout: 20000 });

const pkg = 'br.com.codesync.hospedja';
const key = 'hospedja.theme';
const output = process.env.THEME_PHONE_OUTPUT || path.resolve(__dirname, '../../../evidencias-locais/modo-escuro-aparelho');
const adbPath = path.resolve(__dirname, '../../../ferramentas-mobile/android-sdk/platform-tools/adb.exe');
const adb = (...args) => execFileSync(fs.existsSync(adbPath) ? adbPath : 'adb', ['-d', ...args], { encoding: 'utf8' }).trim();
// Preferences do Capacitor (SharedPreferences "CapacitorStorage"); run-as só funciona no APK debug.
const nativeChoice = () => {
  try { return /name="hospedja\.theme">([^<]*)</.exec(adb('shell', 'run-as', pkg, 'cat', 'shared_prefs/CapacitorStorage.xml'))?.[1] ?? null; } catch { return null; }
};

async function openApp(device) {
  await device.shell(`am start -n ${pkg}/.MainActivity`);
  const page = await (await device.webView({ pkg })).page();
  await page.waitForFunction(() => Boolean(document.getElementById('root')?.children.length));
  await page.evaluate(() => {
    const original = window.fetch;
    window.__themeBlockedWrites = 0;
    window.fetch = function(input, init) {
      const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
      if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) { window.__themeBlockedWrites++; return Promise.reject(new Error('Envio bloqueado durante o teste de tema.')); }
      return original.call(this, input, init);
    };
  });
  return page;
}

(async () => {
  const devices = await _android.devices({ omitDriverInstall: true });
  if (devices.length !== 1) throw Error('Conecte apenas o celular autorizado.');
  const device = devices[0];
  device.setDefaultTimeout(20000);
  fs.mkdirSync(output, { recursive: true });
  const nightMode = /yes/.test(adb('shell', 'cmd', 'uimode', 'night'));
  const report = { model: device.model(), androidNight: nightMode, productionBusinessWrites: false, checks: [], contrast: {} };
  const check = name => { report.checks.push(name); console.log('PASS: ' + name); };
  const theme = page => page.evaluate(() => document.documentElement.dataset.theme);
  const navigate = (page, hash) => page.evaluate(value => { location.hash = value; }, hash);
  const width = async (page, label) => { if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) throw Error(label + ': rolagem horizontal'); };
  const readable = async (page, label) => {
    if (!await page.evaluate(() => Boolean(window.axe))) await page.evaluate(source => { (0, eval)(source); }, axeSource);
    const problems = await page.evaluate(async () => {
      const result = await window.axe.run({ exclude: [['.logo-wordmark']] }, { runOnly: { type: 'rule', values: ['color-contrast'] } });
      return result.violations.flatMap(v => v.nodes.map(node => `${node.target.join(' ')} (${node.html.slice(0, 80)}): ${(node.failureSummary || '').split(String.fromCharCode(10)).slice(-1)[0].trim()}`));
    });
    report.contrast[label] = problems.length;
    if (problems.length) throw Error(`Contraste insuficiente em ${label}: ${problems.join(', ')}`);
  };
  let page = await openApp(device);
  const initial = { web: await page.evaluate(k => localStorage.getItem(k), key), native: nativeChoice() };
  report.initialChoice = initial.native ?? initial.web ?? 'system';
  try {
    const expected = initial.web === 'light' || initial.web === 'dark' ? initial.web : nightMode ? 'dark' : 'light';
    if (await theme(page) !== expected) throw Error(`Tema inicial ${await theme(page)}; esperado ${expected} (Android ${nightMode ? 'noturno' : 'claro'})`);
    check(`App abre no tema ${expected === 'dark' ? 'escuro' : 'claro'}, seguindo ${initial.web ? 'a escolha salva' : 'o modo noturno do Android'}`);

    // Passeio no escuro pelas telas públicas, com contraste (axe) e largura do aparelho.
    if (await theme(page) !== 'dark') {
      await navigate(page, '/login');
      await page.getByRole('button', { name: 'Usar tema escuro' }).click();
    }
    for (const [hash, label, ready] of [
      ['/app/home', 'catalogo', p => expect(p.getByRole('heading', { name: 'Para onde vamos hoje?' })).toBeVisible()],
      ['/app/guides', 'guias', p => expect(p.getByRole('heading', { name: 'Guias locais', exact: true })).toBeVisible()],
      ['/login', 'login', p => expect(p.getByLabel('Senha', { exact: true })).toBeVisible()],
      ['/forgot-password', 'recuperar-senha', p => expect(p.getByLabel('E-mail da conta')).toBeVisible()],
    ]) {
      await navigate(page, hash);
      await ready(page);
      await page.waitForTimeout(800);
      if (await theme(page) !== 'dark') throw Error(label + ': saiu do escuro');
      await width(page, label);
      await readable(page, label);
      await page.screenshot({ path: path.join(output, `escuro-${label}.png`) });
    }
    const hotel = page.getByRole('link', { name: /^Conhecer / }).first();
    await navigate(page, '/app/home');
    await page.waitForFunction(() => document.querySelector('.hotel-card') || document.querySelector('.empty-state'));
    if (await hotel.isVisible().catch(() => false)) {
      await hotel.click();
      await expect(page.locator('h1')).toBeVisible();
      await page.waitForTimeout(800);
      await width(page, 'hotel');
      await readable(page, 'hotel');
      await page.screenshot({ path: path.join(output, 'escuro-hotel.png') });
    }
    check('Catálogo, hotel, guias, login e recuperação legíveis no escuro (axe, sem rolagem horizontal)');

    // Com a conta ADMIN aberta pelo responsável no próprio celular: telas logadas no escuro, com dados
    // reais. Sem capturas (mostram nome e e-mail) e sem nenhum envio (fetch bloqueado acima).
    await navigate(page, '/app/profile');
    const admin = page.getByText('Administrador', { exact: true });
    if (await admin.waitFor({ timeout: 8000 }).then(() => true, () => false)) {
      const group = page.getByRole('radiogroup', { name: 'Aparência' });
      await expect(group.getByRole('radio', { name: initial.web === 'light' ? 'Claro' : initial.web === 'dark' ? 'Escuro' : 'Sistema' })).toBeChecked();
      await page.waitForTimeout(800);
      await readable(page, 'perfil');
      for (const [hash, label, ready] of [
        ['/app/admin/logs', 'logs', p => expect(p.getByRole('region', { name: 'Tabela de eventos de auditoria' }).locator('tbody tr').first()).toBeVisible()],
        ['/app/admin/cadastros', 'cadastros', p => expect(p.locator('h1')).toBeVisible()],
        ['/hotel', 'area-hospedagem', p => expect(p.locator('h1')).toBeVisible()],
      ]) {
        await navigate(page, hash);
        await ready(page);
        await page.waitForTimeout(1500);
        await width(page, label);
        await readable(page, label);
      }
      check('Perfil (Aparência), logs, cadastros e área da hospedagem do ADMIN legíveis no escuro');
    } else report.skipped = 'Telas do ADMIN: sem sessão no aparelho; nenhum login foi feito pelo teste.';

    // Troca pelo sol/lua e persistência no app (localStorage e @capacitor/preferences).
    await navigate(page, '/login');
    await page.getByRole('button', { name: 'Usar tema claro' }).click();
    if (await theme(page) !== 'light') throw Error('O sol/lua não trocou para o claro');
    await page.waitForTimeout(800); // deixa terminar as transições de cor antes do axe
    await readable(page, 'login-claro');
    await page.screenshot({ path: path.join(output, 'claro-login.png') });
    await expect.poll(nativeChoice).toBe('light');
    check('Sol/lua troca para o claro e grava a escolha no @capacitor/preferences');
    await device.shell(`am force-stop ${pkg}`);
    page = await openApp(device);
    if (await theme(page) !== 'light') throw Error('A escolha não continuou depois de reabrir o app');
    check('Escolha continua depois de fechar e reabrir o app');
    report.blockedWrites = await page.evaluate(() => window.__themeBlockedWrites);
    if (report.blockedWrites) throw Error('Uma ação tentou enviar dados durante o teste.');
    report.success = true;
  } finally {
    // Devolve a escolha ao estado inicial (sem escolha = segue o Android).
    await page.evaluate(async ({ k, value }) => {
      const prefs = window.Capacitor?.Plugins?.Preferences;
      if (value === 'light' || value === 'dark') { localStorage.setItem(k, value); await prefs?.set({ key: k, value }); }
      else { localStorage.removeItem(k); await prefs?.remove({ key: k }); }
    }, { k: key, value: initial.native ?? initial.web }).catch(() => {});
    // Preferences e localStorage gravam em disco de forma assíncrona: espera antes de conferir e
    // não força o fechamento do app (perderia a gravação).
    const wanted = initial.native ?? initial.web ?? null;
    for (let i = 0; i < 20 && nativeChoice() !== wanted; i++) await new Promise(resolve => setTimeout(resolve, 500));
    await page.evaluate(() => location.reload()).catch(() => {});
    await page.waitForFunction(() => Boolean(document.getElementById('root')?.children.length)).catch(() => {});
    report.restoredChoice = { native: nativeChoice() ?? 'system', web: await page.evaluate(k => localStorage.getItem(k), key).catch(() => 'erro') ?? 'system', theme: await theme(page).catch(() => null) };
    await device.close();
    fs.writeFileSync(path.join(output, 'aparelho-tema.json'), JSON.stringify(report, null, 2));
  }
  console.log(JSON.stringify({ success: report.success === true, checks: report.checks.length, initialChoice: report.initialChoice, restored: report.restoredChoice, model: report.model }));
})().catch(error => { console.error(error.name + ': ' + error.message); process.exitCode = 1; });
