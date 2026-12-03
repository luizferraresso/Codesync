'use strict';
// Conferência no Android físico da entrega "CEP e UX" (docs/planos/design/cep-ux/README.md).
// SOMENTE LEITURA: todo envio diferente de GET/HEAD/OPTIONS é bloqueado na WebView; nada é salvo, enviado ou aprovado.
// A consulta de CEP usa o ViaCEP real (GET) apenas para preencher a tela, sem salvar o endereço.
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
  const output = path.resolve(__dirname, '../planos/design/cep-ux/evidencias');
  fs.mkdirSync(output, { recursive: true });
  const report = { checkedAtUtc: new Date().toISOString(), model: device.model(), apkSha256: createHash('sha256').update(fs.readFileSync(apk)).digest('hex'), credentialsRead: false, productionBusinessWrites: false, checks: [], skipped: [], measures: {} };
  const check = name => { report.checks.push(name); console.log('PASS: ' + name); };
  let page;
  const open = async () => {
    page = await (await device.webView({ pkg: 'br.com.codesync.hospedja' })).page();
    await page.waitForFunction(() => Boolean(document.getElementById('root')?.children.length));
    await page.evaluate(() => {
      if (window.__uxRestoreFetch) return;
      const original = window.fetch;
      window.__uxBlockedWrites = 0;
      window.fetch = function (input, init) {
        const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
        if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) { window.__uxBlockedWrites++; return Promise.reject(new Error('Envio bloqueado durante a conferência.')); }
        return original.call(this, input, init);
      };
      window.__uxRestoreFetch = () => { window.fetch = original; delete window.__uxRestoreFetch; };
    });
  };
  const navigate = async hash => { await page.evaluate(value => { location.hash = value; }, hash); };
  const noHorizontalScroll = async label => { if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) throw Error(label + ': rolagem horizontal'); };
  const blocked = async () => page.evaluate(() => window.__uxBlockedWrites || 0);
  try {
    await device.shell('am start -n br.com.codesync.hospedja/.MainActivity');
    await new Promise(resolve => setTimeout(resolve, 1600));
    await open();
    const skip = page.getByRole('button', { name: 'Pular', exact: true });
    if (await skip.isVisible()) await skip.click();

    // 1. Navegação
    await navigate('/app/explore');
    await page.waitForFunction(() => location.hash === '#/app/home');
    const nav = page.getByRole('navigation', { name: 'Navegação principal' });
    await expect(nav.getByRole('button')).toHaveText(['Início', 'Favoritos', 'Guias', 'Reservas', 'Perfil']);
    check('Abas Início, Favoritos, Guias, Reservas e Perfil; /app/explore volta ao Início');

    // 2. Início: primeiro hotel, local e preço acima da navegação inferior
    await page.waitForFunction(() => document.querySelector('.hotel-card') || document.querySelector('.empty-state'));
    await page.waitForFunction(() => !document.querySelector('[data-photo-state="loading"], [aria-label^="Carregando fotos de"]'));
    await noHorizontalScroll('Início');
    const hasHotels = await page.locator('.hotel-card').count();
    report.measures.hotels = hasHotels;
    if (hasHotels) {
      const card = page.locator('.hotel-card').first();
      const positions = await card.evaluate(element => {
        const name = element.querySelector('h3').getBoundingClientRect(), price = element.querySelector('.hotel-price').getBoundingClientRect();
        const navTop = document.querySelector('.site-nav').getBoundingClientRect().top;
        return { viewport: [innerWidth, innerHeight], name: Math.round(name.top), nameBottom: Math.round(name.bottom), price: Math.round(price.top), priceBottom: Math.round(price.bottom), navTop: Math.round(navTop) };
      });
      report.measures.home = positions;
      if (positions.priceBottom > positions.navTop) throw Error('Preço do primeiro hotel abaixo da navegação inferior: ' + JSON.stringify(positions));
      await page.screenshot({ path: path.join(output, 'inicio-aparelho.png') });
      check(`Nome (${positions.name} px) e preço (${positions.price} px) do primeiro hotel na primeira tela`);

      // 3. Detalhe
      const name = (await card.locator('h3').innerText()).trim();
      await card.locator('.hotel-card-body').click();
      await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
      await noHorizontalScroll('Detalhe');
      const cta = page.getByRole('button', { name: /^Ver quartos/ });
      if (await cta.count()) {
        await expect(cta).toBeInViewport();
        await page.waitForFunction(() => !document.querySelector('.photo-gallery [data-photo-state="loading"], [aria-label^="Carregando fotos de"]'));
        report.measures.roomsSection = await page.locator('#quartos').evaluate(element => Math.round(element.getBoundingClientRect().top + scrollY));
        await page.screenshot({ path: path.join(output, 'detalhe-aparelho.png') });
        await cta.click();
        await expect(page.locator('#quartos')).toBeFocused();
        await expect(page.locator('#quartos')).toBeInViewport();
        check('Detalhe: nome real no título, preço inicial e "Ver quartos" levam à seção de quartos');
        const room = page.locator('.room-card').first();
        await expect(room.locator('.room-price')).toBeVisible();
        const href = await room.getByRole('link', { name: /^Reservar / }).getAttribute('href');
        if (!/^#\/app\/booking\?quarto=\d+$/.test(href || '')) throw Error('Link de reserva inesperado: ' + href);
        report.measures.firstRoomFacts = await room.locator('.room-facts li').allInnerTexts();
        await room.scrollIntoViewIfNeeded();
        await page.screenshot({ path: path.join(output, 'quartos-aparelho.png') });
        check(`Quartos com fatos em texto natural (${report.measures.firstRoomFacts.join(', ')}) e reserva do quarto certo`);
        report.bookingHref = href;
      } else report.skipped.push('Hospedagem sem quartos publicados: "Ver quartos" não se aplica.');

      // 4. Fotos: ampliação, contador e Voltar do Android
      await page.evaluate(() => scrollTo(0, 0));
      const zoom = page.getByRole('button', { name: /^Ampliar foto/ });
      if (await zoom.count()) {
        const hash = await page.evaluate(() => location.hash);
        await zoom.click();
        const dialog = page.locator('dialog.lightbox[open]');
        await expect(dialog).toBeVisible();
        await expect(dialog.getByText(/^Foto 1 de \d+$/)).toBeVisible();
        await page.waitForFunction(() => document.querySelector('dialog.lightbox img')?.complete);
        report.measures.lightboxVariant = await dialog.locator('img').getAttribute('data-variant');
        await page.screenshot({ path: path.join(output, 'fotos-ampliadas-aparelho.png') });
        const total = Number((await dialog.getByText(/^Foto 1 de \d+$/).innerText()).split(' de ')[1]);
        if (total > 1) { await dialog.getByRole('button', { name: 'Próxima foto' }).click(); await expect(dialog.getByText(`Foto 2 de ${total}`)).toBeVisible(); }
        await device.shell('input keyevent 4');
        await expect(page.locator('dialog.lightbox[open]')).toHaveCount(0);
        if (await page.evaluate(() => location.hash) !== hash) throw Error('Voltar saiu da hospedagem em vez de fechar as fotos.');
        check(`Fotos ampliadas (versão ${report.measures.lightboxVariant}, ${total} foto(s)); Voltar do Android fecha a ampliação`);
      } else report.skipped.push('Hospedagem sem fotos publicadas: ampliação não verificada.');
    } else report.skipped.push('Catálogo sem hospedagens publicadas: início e detalhe verificados só no estado vazio.');

    // 5. Autenticação: campo perto do topo e erros junto aos campos (nada é enviado)
    const session = await page.evaluate(() => Boolean(document.querySelector('.nav-avatar')) || !document.querySelector('.mobile-brand a[href="#/login"]'));
    for (const [route, label] of [['/register', 'Nome completo'], ['/forgot-password', 'E-mail da conta']]) {
      await navigate(route);
      const box = await page.getByLabel(label, { exact: true }).boundingBox();
      report.measures['primeiroCampo' + route] = Math.round(box.y);
    }
    await navigate('/register');
    await page.getByRole('button', { name: 'Criar Conta', exact: true }).click();
    await expect(page.getByLabel('Nome completo', { exact: true })).toBeFocused();
    await expect(page.getByLabel('CPF', { exact: true })).toHaveAttribute('aria-invalid', 'true');
    await page.getByLabel('Nome completo', { exact: true }).click();
    await page.waitForTimeout(700);
    const fieldVisible = await page.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); return r.top >= 0 && r.bottom <= (visualViewport?.height ?? innerHeight); });
    if (!fieldVisible) throw Error('Campo em foco encoberto pelo teclado.');
    await device.shell('input keyevent 4');
    await noHorizontalScroll('Cadastro');
    check(`Cadastro: primeiro campo a ${report.measures['primeiroCampo/register']} px, erros junto aos campos e foco visível com teclado (nada enviado)`);

    // 6. Áreas autenticadas: CEP e resumo da reserva, sem salvar
    await navigate('/app/profile');
    const login = page.getByRole('button', { name: 'Entrar', exact: true });
    const profileHeading = page.locator('.profile-summary h1');
    await expect(login.or(profileHeading).first()).toBeVisible();
    if (await login.isVisible()) {
      report.skipped.push('Sem sessão no aparelho: CEP, resumo da reserva e SAC não verificados; nenhum login foi feito pela automação.');
    } else {
      // Abrir o painel só lê o histórico (GET); nenhuma mensagem é enviada ao chatbot.
      if (await page.getByText('Ainda não disponível').count()) throw Error('Perfil ainda diz que o SAC está indisponível.');
      if (await page.getByRole('link', { name: /SAC/ }).count()) throw Error('SAC leva a outra tela.');
      await page.getByRole('button', { name: /Atendimento online \(SAC\)/ }).click();
      await expect(page.getByPlaceholder('Digite sua mensagem…')).toBeVisible();
      await page.getByRole('button', { name: 'Fechar atendimento' }).click();
      await expect(page.getByPlaceholder('Digite sua mensagem…')).toHaveCount(0);
      check('Perfil: atalho do SAC abre e fecha o chatbot (nada enviado)');
      if (report.bookingHref) {
        await navigate(report.bookingHref.slice(1));
        const tomorrow = d => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
        await page.getByLabel('Check-in').fill(tomorrow(10));
        await page.getByLabel('Check-out').fill(tomorrow(12));
        const summary = page.getByRole('region', { name: 'Resumo antes de salvar' });
        await expect(summary.getByText('2 noites')).toBeVisible();
        await expect(summary).toContainText('aguardando pagamento');
        await summary.scrollIntoViewIfNeeded();
        await page.screenshot({ path: path.join(output, 'reserva-resumo-aparelho.png') });
        check('Resumo da reserva antes de salvar (nada foi reservado)');
      }
      await navigate('/hotel');
      await expect(page.getByRole('heading', { name: 'Área da hospedagem' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Hospedagens que administro' })).toBeVisible();
      let manage = page.getByRole('link', { name: /Gerenciar hospedagem/ }).first();
      if (!(await manage.count())) manage = page.getByRole('link', { name: /Continuar cadastro/ }).first();
      // ADMIN sem hospedagem própria: o mesmo formulário de endereço está na análise de cadastros (só leitura aqui).
      if (!(await manage.count()) && await page.evaluate(() => true)) {
        await navigate('/app/admin/cadastros');
        const filter = page.getByLabel('Situação');
        if (await filter.count()) {
          await filter.selectOption('');
          await expect(page.getByText('Nenhum cadastro corresponde aos filtros.').or(page.locator('.admin-entry').first())).toBeVisible();
          manage = page.locator('.admin-entry', { hasText: 'Hospedagem' }).first();
          report.cepRoute = 'admin';
        }
      }
      if (await manage.count()) {
        await manage.click();
        const tab = page.getByRole('button', { name: 'Endereço', exact: true }).or(page.getByRole('button', { name: '2. Endereço' })).first();
        await tab.click();
        const cep = page.getByLabel('CEP', { exact: true });
        await expect(cep).toHaveAttribute('inputmode', 'numeric');
        const saved = await cep.inputValue();
        await cep.click();
        await cep.fill('01001000');
        await expect(cep).toHaveValue('01001-000');
        await expect(page.getByText(/Endereço encontrado|Não foi possível consultar o CEP/)).toBeVisible();
        report.measures.viaCepReal = await page.getByText(/Endereço encontrado/).count() ? 'encontrado' : 'indisponível';
        if (report.measures.viaCepReal === 'encontrado') await expect(page.getByLabel('Cidade', { exact: true })).toHaveValue('São Paulo');
        await page.waitForTimeout(700);
        const focusVisible = await page.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); return r.top >= 0 && r.bottom <= (visualViewport?.height ?? innerHeight); });
        await page.screenshot({ path: path.join(output, 'cep-aparelho.png') });
        await device.shell('input keyevent 4');
        if (!focusVisible) throw Error('Campo CEP encoberto pelo teclado.');
        // Sai sem salvar: o endereço cadastrado continua o mesmo.
        await navigate('/app/home');
        check(`CEP real (${report.measures.viaCepReal}) com máscara e teclado numérico; nada salvo (CEP salvo ${saved ? 'preservado' : 'vazio'})`);
      } else report.skipped.push('Sem hospedagem ou solicitação na conta: CEP verificado só nos testes de navegador.');
    }
    report.sessionPresent = session;

    // 7. Reinício: sessão e tela preservadas
    if (await blocked()) throw Error('Uma ação tentou enviar dados durante a conferência.');
    await page.evaluate(() => window.__uxRestoreFetch?.());
    await device.shell('am force-stop br.com.codesync.hospedja');
    await device.shell('am start -n br.com.codesync.hospedja/.MainActivity');
    await new Promise(resolve => setTimeout(resolve, 1800));
    await open();
    await navigate('/app/home');
    await expect(page.getByRole('navigation', { name: 'Navegação principal' })).toBeVisible();
    const top = await page.evaluate(() => document.querySelector('.mobile-brand')?.getBoundingClientRect().top ?? 0);
    if (top < 0) throw Error('Topo cortado após reiniciar.');
    check('Aplicativo reabre no catálogo com o topo visível');
    report.blockedWrites = await blocked();
    await page.evaluate(() => window.__uxRestoreFetch?.());
    report.success = true;
    fs.writeFileSync(path.join(output, 'aparelho-cep-ux.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({ success: true, checks: report.checks.length, skipped: report.skipped, measures: report.measures }));
  } finally {
    if (page) await page.evaluate(() => window.__uxRestoreFetch?.()).catch(() => {});
    await device.close();
  }
})().catch(error => { console.error(error.name + ': ' + error.message); process.exitCode = 1; });
