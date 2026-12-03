'use strict';
// Validação visual no aparelho autorizado. Não salva cadastros nem inicia pagamentos.
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { createHash } = require('node:crypto');
const req = createRequire(path.resolve(__dirname, '../../frontend/package.json'));
const { _android } = req('playwright');
const expect = req('@playwright/test').expect.configure({ timeout: 20000 });

(async () => {
  const devices = await _android.devices({ omitDriverInstall: true });
  if (devices.length !== 1) throw Error('Conecte apenas o celular autorizado.');
  const device = devices[0];
  device.setDefaultTimeout(20000);
  const apk = path.resolve(__dirname, '../../frontend/android/app/build/outputs/apk/debug/app-debug.apk');
  const report = { model: device.model(), apkSha256: createHash('sha256').update(fs.readFileSync(apk)).digest('hex'), productionBusinessWrites: false, checks: [], skipped: [] };
  const output = path.join(__dirname, '../planos/design/evidencias');
  fs.mkdirSync(output, { recursive: true });
  let page;
  try {
    await device.shell('am start -n br.com.codesync.hospedja/.MainActivity');
    page = await (await device.webView({ pkg: 'br.com.codesync.hospedja' })).page();
    await page.waitForFunction(() => Boolean(document.getElementById('root')?.children.length));
    // Bloqueia envios de negócio durante esta conferência, sem ler credenciais.
    await page.evaluate(() => {
      const original = window.fetch;
      window.__designBlockedWrites = 0;
      window.fetch = function(input, init) {
        const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
        if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) { window.__designBlockedWrites++; return Promise.reject(new Error('Envio bloqueado durante a revisão visual.')); }
        return original.call(this, input, init);
      };
      window.__designRestoreFetch = () => { window.fetch = original; };
    });
    const check = name => { report.checks.push(name); console.log('PASS: ' + name); };
    const navigate = async hash => { await page.evaluate(value => { location.hash = value; }, hash); };
    const width = async label => {
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) throw Error(label + ': rolagem horizontal');
    };

    const skip = page.getByRole('button', { name: 'Pular', exact: true });
    if (await skip.isVisible()) {
      await skip.click();
      check('Introdução concluída sem exigir login');
    }
    await navigate('/');
    await expect(page.getByRole('heading', { name: 'Para onde vamos hoje?' })).toBeVisible();
    await width('Catálogo');
    check('Entrada retorna ao catálogo sem repetir a introdução');
    await expect(page.getByRole('button', { name: 'Atualizar catálogo', exact: true })).toBeVisible();
    await page.waitForFunction(() => document.querySelector('.hotel-card') || document.querySelector('.empty-state'));
    await page.waitForFunction(() => !document.querySelector('[aria-label^="Carregando fotos de"], [data-photo-state="loading"]'));
    await page.waitForFunction(() => Array.from(document.querySelectorAll('img[src^="blob:"]')).every(img => img.complete && img.naturalWidth > 0));
    if (await page.locator('[data-photo-state="error"]').count()) throw Error('Uma foto publicada não pôde ser carregada.');
    report.catalogPhotoCount = await page.locator('img[src^="blob:"]').count();
    report.catalogPricesInsideCards = await page.locator('.hotel-card').evaluateAll(cards => cards.every(card => {
      const price = card.querySelector('.hotel-price').getBoundingClientRect();
      return price.bottom <= card.getBoundingClientRect().bottom + 1;
    }));
    if (!report.catalogPricesInsideCards) throw Error('O preço ficou cortado no cartão da hospedagem.');
    await page.screenshot({ path: path.join(output, 'catalogo-aparelho.png') });
    check('Catálogo público e fotos carregam da AWS');
    const firstHotel = page.getByRole('link', { name: /^Conhecer / }).first();
    if (await firstHotel.isVisible()) {
      await firstHotel.click();
      // O título da página passou a ser o nome real da hospedagem; a seção de quartos tem âncora própria.
      await expect(page.locator('h1')).toBeVisible();
      await expect(page.locator('#quartos')).toBeAttached();
      await width('Detalhes');
      const thumbs = page.getByRole('button', { name: /^Ver foto / });
      if (await thumbs.count() > 1) {
        await thumbs.nth(1).click();
        await expect(thumbs.nth(1)).toHaveAttribute('aria-pressed', 'true');
      }
      check('Detalhes e seleção da galeria funcionam no toque');
    }
    await navigate('/app/guides');
    await expect(page.getByRole('heading', { name: 'Guias locais', exact: true })).toBeVisible();
    await width('Guias');
    check('Catálogo de guias mantém a largura do aparelho');
    await navigate('/app/profile');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const professional = page.getByRole('link', { name: /Área da hospedagem|Cadastrar minha hospedagem/ }).first();
    if (await professional.isVisible()) {
      await professional.click();
      await page.getByRole('link', { name: 'Cadastrar minha hospedagem', exact: true }).click();
      await expect(page.getByRole('navigation', { name: 'Etapas do cadastro' })).toBeVisible();
      await page.getByLabel('Nome da hospedagem').click();
      await page.waitForTimeout(700);
      await width('Formulário com teclado');
      report.keyboardViewport = await page.evaluate(() => ({ height: innerHeight, visualHeight: visualViewport?.height, focusedField: document.activeElement?.tagName }));
      const fieldVisible = await page.evaluate(() => {
        const field = document.activeElement?.getBoundingClientRect();
        const nav = document.querySelector('.site-nav')?.getBoundingClientRect();
        return !!field && field.top >= 0 && field.bottom <= (nav?.top ?? innerHeight);
      });
      if (!fieldVisible) throw Error('O campo em foco fica encoberto com o teclado aberto.');
      await device.shell('input keyevent 4');
      check('Perfil e formulário profissional abrem com teclado sem salvar');
    } else report.skipped.push('Áreas profissionais: sessão elegível ausente; nenhum login foi solicitado ou realizado.');
    await navigate('/login');
    await expect(page.getByLabel('Senha', { exact: true })).toBeVisible();
    await page.getByLabel('E-mail', { exact: true }).click();
    await page.waitForTimeout(700);
    await width('Login com teclado');
    await device.shell('input keyevent 4');
    check('Login aceita foco e teclado sem enviar credenciais');
    await navigate('/forgot-password');
    await expect(page.getByLabel('E-mail da conta')).toBeVisible();
    await width('Recuperação de senha');
    check('Recuperação de senha mantém o layout sem enviar e-mail');
    report.blockedWrites = await page.evaluate(() => window.__designBlockedWrites);
    if (report.blockedWrites) throw Error('Uma ação tentou enviar dados durante a conferência.');
    await page.evaluate(() => window.__designRestoreFetch());
    await navigate('/app/home');
    report.success = true;
    fs.writeFileSync(path.join(output, 'aparelho.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ success: true, checks: report.checks.length, skipped: report.skipped.length, model: report.model }));
  } finally {
    if (page) await page.evaluate(() => window.__designRestoreFetch?.()).catch(() => {});
    await device.close();
  }
})().catch(error => { console.error(error.name + ': ' + error.message); process.exitCode = 1; });
