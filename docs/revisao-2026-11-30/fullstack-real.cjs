'use strict';
// Executa somente contra a demonstração local isolada, sem interceptar a API.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const rootRequire = createRequire(path.resolve(__dirname, '../../package.json'));
const webRequire = createRequire(path.resolve(__dirname, '../../frontend/package.json'));
const mysql = rootRequire('mysql2/promise');
const { chromium, expect } = webRequire('@playwright/test');
const base = 'http://127.0.0.1:3001';
const results = [];
const evidence = path.join(__dirname, 'evidencias');
const nonce = Date.now().toString(36);
const password = 'RevisaoFicticia#2026';
const email = `revisao-${nonce}@example.test`;
const guideEmail = `guia-${nonce}@example.test`;
let db, browser, page, clientToken, adminToken, userId, guideId, draftId;
const pageErrors = [];
const apiErrors = [];
function cpf() {
  let s = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10)).join('');
  for (let length = 9; length < 11; length++) {
    const sum = [...s].reduce((sum, n, i) => sum + Number(n) * (length + 1 - i), 0);
    const digit = (sum * 10) % 11;
    s += digit === 10 ? 0 : digit;
  }
  return s;
}
async function check(name, fn) {
  const started = Date.now();
  try { const details = await fn(); results.push({ name, status: 'PASS', ms: Date.now() - started, ...(details ? { details } : {}) }); }
  catch (e) { results.push({ name, status: 'FAIL', ms: Date.now() - started, error: e.message.slice(0, 2500) }); }
  console.log(`${results.at(-1).status}: ${name}${results.at(-1).error ? ' — ' + results.at(-1).error : ''}`);
}
async function api(endpoint, { method = 'GET', body, token } = {}) {
  const r = await fetch(`${base}/api/v1${endpoint}`, {
    method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000),
  });
  return { status: r.status, body: r.status === 204 ? null : await r.json() };
}
async function query(sql, params = []) { return (await db.execute(sql, params))[0]; }
async function loginUI(loginEmail, loginPassword) {
  await page.goto(`${base}/#/login`);
  await page.getByLabel('E-mail', { exact: true }).fill(loginEmail);
  await page.getByLabel('Senha', { exact: true }).fill(loginPassword);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/#\/app\/home$/);
}
async function registrationForm(targetEmail) {
  await page.getByLabel('Nome completo', { exact: true }).fill('Pessoa fictícia da revisão');
  await page.getByLabel('CPF', { exact: true }).fill(cpf());
  await page.getByLabel('Data de nascimento').fill('1995-05-15');
  await page.getByLabel('Telefone com DDD').fill('34999990000');
  await page.getByLabel('E-mail', { exact: true }).fill(targetEmail);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByLabel('Confirmar senha').fill(password);
}
(async () => {
  db = await mysql.createConnection({ host: '127.0.0.1', port: 3309, user: 'hospedja_revisao', password: 'RevisaoLocalApp#2026', database: 'hospedja', dateStrings: true, supportBigNumbers: true, bigNumberStrings: true });
  await check('Banco real: versão, 40 tabelas, chaves estrangeiras e coluna da migração 003', async () => {
    const [version] = await query('SELECT VERSION() AS version');
    const [tables] = await query("SELECT COUNT(*) AS total FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type='BASE TABLE'");
    const [fks] = await query("SELECT COUNT(*) AS total FROM information_schema.table_constraints WHERE constraint_schema=DATABASE() AND constraint_type='FOREIGN KEY'");
    const columns = await query("SHOW COLUMNS FROM tb_guia LIKE 'motivo_reprovacao'");
    assert.equal(Number(tables.total), 40); assert.ok(Number(fks.total) > 0); assert.equal(columns.length, 1);
    return { version: version.version, tables: tables.total, foreignKeys: fks.total };
  });
  await check('Imagem real: frontend, assets, CSP, Swagger e health', async () => {
    const r = await fetch(base); assert.equal(r.status, 200); assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
    const html = await r.text(); const asset = html.match(/src="([^"]+\.js)"/)[1]; assert.equal((await fetch(base + asset)).status, 200);
    assert.equal((await fetch(base + '/api-docs/')).status, 200); assert.equal((await fetch(base + '/health')).status, 200);
    assert.equal((await api('/inexistente')).status, 404);
  });
  await check('Login real das contas fictícias CLIENTE e ADMIN do seed', async () => {
    const client = await api('/auth/login', { method: 'POST', body: { email: 'cliente@hospedja.example', senha: 'Cliente#CP3_2026!' } });
    const admin = await api('/auth/login', { method: 'POST', body: { email: 'admin@hospedja.example', senha: 'Admin#CP3_2026!' } });
    assert.equal(client.status, 200); assert.equal(admin.status, 200); adminToken = admin.body.data.token;
    assert.equal(admin.body.data.user.tipo_usuario, 'ADMIN');
  });
  await check('API real: autenticação e permissão administrativas', async () => {
    assert.equal((await api('/admin/guias/pendentes')).status, 401);
    const c = await api('/auth/login', { method: 'POST', body: { email: 'cliente@hospedja.example', senha: 'Cliente#CP3_2026!' } });
    assert.equal((await api('/admin/guias/pendentes', { token: c.body.data.token })).status, 403);
  });
  browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  page = await context.newPage();
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('response', r => { if (r.url().startsWith(base + '/api/') && r.status() >= 500) apiErrors.push({ url: r.url().replace(base, ''), status: r.status() }); });
  await check('Navegador real: catálogo do seed e filtro por hospedagem', async () => {
    await page.goto(base + '/#/app/home');
    await expect(page.getByRole('heading', { name: 'Hotel Escola Central', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Pousada Laboratorio', exact: true })).toBeVisible();
    await page.getByLabel('Buscar hospedagem').fill('Pousada');
    await expect(page.getByRole('heading', { name: 'Hotel Escola Central', exact: true })).toHaveCount(0);
    await page.getByLabel('Buscar hospedagem').fill('');
    await page.screenshot({ path: path.join(evidence, 'catalogo-real-desktop.png'), fullPage: true });
  });
  await check('Navegador real: detalhes da hospedagem e quartos vindos do banco', async () => {
    await page.goto(base + '/#/app/hotel/1');
    await expect(page.getByRole('heading', { name: 'Hotel Escola Central', exact: true })).toBeVisible();
    await expect(page.getByText('Quarto Duplo', { exact: true })).toBeVisible();
    await page.screenshot({ path: path.join(evidence, 'hotel-quartos-reais.png'), fullPage: true });
  });
  await check('Navegador → API → MySQL: cadastro de cliente e senha bcrypt persistida', async () => {
    await page.goto(base + '/#/register'); await registrationForm(email);
    await page.getByRole('button', { name: 'Criar Conta', exact: true }).click();
    await expect(page).toHaveURL(/#\/login$/);
    const rows = await query('SELECT id_usuario,senha_hash,tipo_usuario FROM tb_usuario WHERE email=?', [email]);
    assert.equal(rows.length, 1); userId = String(rows[0].id_usuario); assert.match(rows[0].senha_hash, /^\$2[aby]\$/); assert.equal(rows[0].tipo_usuario, 'CLIENTE');
  });
  await check('Navegador real: login e edição do perfil persistidos no MySQL', async () => {
    await loginUI(email, password); clientToken = await page.evaluate(() => sessionStorage.getItem('hospedja.session'));
    await page.goto(base + '/#/app/edit-profile'); await page.getByLabel('Nome completo').fill('Perfil atualizado na revisão');
    await page.getByRole('button', { name: 'Salvar alterações' }).click(); await expect(page.getByRole('status')).toContainText('atualizado');
    const [row] = await query('SELECT nome FROM tb_usuario WHERE id_usuario=?', [userId]); assert.equal(row.nome, 'Perfil atualizado na revisão');
    await page.goto(base + '/#/app/profile'); await page.screenshot({ path: path.join(evidence, 'perfil-real.png'), fullPage: true });
  });
  await check('Navegador → API → MySQL: rascunho com histórico e cancelamento', async () => {
    await page.goto(base + '/#/app/booking');
    const checkin = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
    const checkout = new Date(Date.now() + 12 * 86400000).toISOString().slice(0, 10);
    await page.getByLabel('Check-in').fill(checkin); await page.getByLabel('Check-out').fill(checkout); await page.getByLabel('Hóspedes').fill('2');
    await page.getByLabel('Observações').fill('Evidência de integração real da revisão'); await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await expect(page.getByRole('heading', { name: 'Rascunho salvo' })).toBeVisible();
    const [draft] = await query('SELECT r.id_reserva,s.codigo FROM tb_reserva r JOIN tb_status_reserva s USING(id_status_reserva) WHERE r.id_usuario=? ORDER BY id_reserva DESC LIMIT 1', [userId]);
    draftId = String(draft.id_reserva); assert.equal(draft.codigo, 'PENDENTE');
    await page.getByRole('button', { name: 'Ver minhas reservas' }).click(); await page.getByRole('button', { name: 'Cancelar rascunho', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible(); await page.getByRole('button', { name: 'Confirmar cancelamento' }).click();
    await expect(page.getByText('CANCELADA', { exact: true })).toBeVisible();
    const [cancelled] = await query('SELECT s.codigo FROM tb_reserva r JOIN tb_status_reserva s USING(id_status_reserva) WHERE r.id_reserva=?', [draftId]); assert.equal(cancelled.codigo, 'CANCELADA');
    const history = await query('SELECT * FROM tb_reserva_status WHERE id_reserva=?', [draftId]); assert.equal(history.length, 2);
    await page.screenshot({ path: path.join(evidence, 'reserva-cancelada-real.png'), fullPage: true });
  });
  await check('API real: isolamento de reservas entre usuários', async () => {
    const seed = await api('/auth/login', { method: 'POST', body: { email: 'cliente@hospedja.example', senha: 'Cliente#CP3_2026!' } });
    assert.equal((await api(`/reservas/${draftId}`, { token: seed.body.data.token })).status, 403);
  });
  await check('Navegador real: troca de senha revoga JWT e persiste nova autenticação', async () => {
    await page.goto(base + '/#/app/security'); await page.getByLabel('Senha atual').fill(password); await page.getByLabel('Nova senha', { exact: true }).fill(password + 'Nova');
    await page.getByLabel('Confirmar nova senha').fill(password + 'Nova'); await page.getByRole('button', { name: 'Alterar senha' }).click(); await expect(page).toHaveURL(/#\/login$/);
    assert.equal((await api('/usuarios/me', { token: clientToken })).status, 401);
    assert.equal((await api('/auth/login', { method: 'POST', body: { email, senha: password } })).status, 401);
    await loginUI(email, password + 'Nova');
    const [row] = await query('SELECT token_version FROM tb_usuario WHERE id_usuario=?', [userId]); assert.equal(row.token_version, 1);
  });
  await check('Navegador real: cadastro de guia fica pendente no MySQL e oculto do catálogo', async () => {
    await page.goto(base + '/#/register/guia'); await registrationForm(guideEmail);
    await page.getByLabel('Nome completo', { exact: true }).fill('Guia da revisão ' + nonce); await page.getByLabel('Especialidade').fill('Ecoturismo'); await page.getByLabel('Área de atuação').fill('Uberlândia');
    await page.getByRole('button', { name: 'Enviar cadastro', exact: true }).click(); await expect(page.getByRole('heading', { name: 'Cadastro recebido!' })).toBeVisible();
    const [row] = await query('SELECT id_guia,status_aprovacao FROM tb_guia WHERE email=?', [guideEmail]); guideId = String(row.id_guia); assert.equal(row.status_aprovacao, 'PENDENTE');
    const list = await api('/guias'); assert.equal(list.body.data.some(g => String(g.id_guia) === guideId), false);
    await page.screenshot({ path: path.join(evidence, 'cadastro-guia-real.png'), fullPage: true });
  });
  await check('API e MySQL reais: administrador lista guias pendentes com paginação', async () => {
    const r = await api('/admin/guias/pendentes?limit=10&offset=0', { token: adminToken }); assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.ok(r.body.data.some(g => String(g.id_guia) === guideId));
  });
  await check('API e MySQL reais: aprovar guia, impedir nova decisão e publicar perfil na API', async () => {
    const r = await api(`/admin/guias/${guideId}/aprovar`, { method: 'PATCH', token: adminToken }); assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.status_aprovacao, 'APROVADO');
    assert.equal((await api(`/admin/guias/${guideId}/aprovar`, { method: 'PATCH', token: adminToken })).status, 409);
    const list = await api('/guias'); const guide = list.body.data.find(g => String(g.id_guia) === guideId); assert.ok(guide); assert.ok(!('email' in guide)); assert.ok(!('telefone' in guide));
  });
  await check('Catálogo na mesma sessão: mostrar novo guia após aprovação administrativa', async () => {
    await page.goto(base + '/#/app/guides'); await expect(page.getByText('Guia da revisão ' + nonce, { exact: true })).toBeVisible();
  });
  await check('Catálogo após recarregar: mostrar guia aprovado com dados reais', async () => {
    await page.reload(); await expect(page.getByText('Guia da revisão ' + nonce, { exact: true })).toBeVisible();
    await page.screenshot({ path: path.join(evidence, 'guias-reais.png'), fullPage: true });
  });
  await check('API e MySQL reais: reprovar outro guia com justificativa e auditoria', async () => {
    const r = await api('/auth/register/guide', { method: 'POST', body: { nome: 'Guia reprovado fictício', email: `reprovado-${nonce}@example.test`, cpf: cpf(), senha: password } }); assert.equal(r.status, 201);
    const [row] = await query('SELECT id_guia FROM tb_guia WHERE email=?', [`reprovado-${nonce}@example.test`]);
    const reason = 'Documentação fictícia incompleta para teste local';
    const reject = await api(`/admin/guias/${row.id_guia}/reprovar`, { method: 'PATCH', token: adminToken, body: { motivo_reprovacao: reason } }); assert.equal(reject.status, 200);
    const [stored] = await query('SELECT status_aprovacao,motivo_reprovacao FROM tb_guia WHERE id_guia=?', [row.id_guia]); assert.equal(stored.status_aprovacao, 'REPROVADO'); assert.equal(stored.motivo_reprovacao, reason);
    let logs = [];
    for (let i = 0; i < 20; i++) { logs = await query("SELECT motivo FROM tb_log WHERE acao='GUIA_REPROVACAO' AND id_registro=?", [row.id_guia]); if (logs.length) break; await new Promise(r => setTimeout(r, 50)); }
    assert.ok(logs.some(l => l.motivo === reason));
  });
  for (const width of [320, 390, 1440]) {
    await check(`Layout real: catálogo, perfil, cadastro de guia e reservas em ${width}px`, async () => {
      await page.setViewportSize({ width, height: 900 });
      for (const route of ['/app/home', '/app/profile', '/register/guia', '/app/reservations']) {
        await page.goto(base + '/#' + route); await page.locator('h1').first().waitFor();
        const sizes = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, viewport: innerWidth }));
        assert.ok(sizes.scroll <= sizes.viewport, `${route}: ${JSON.stringify(sizes)}`);
      }
      await page.goto(base + '/#/app/home'); await page.screenshot({ path: path.join(evidence, `catalogo-real-${width}px.png`), fullPage: true });
    });
  }
  await check('Desktop: navegação principal visível sem precisar rolar a página', async () => {
    await page.setViewportSize({ width: 1440, height: 900 }); await page.goto(base + '/#/app/home');
    await expect(page.getByRole('heading', { name: 'Hotel Escola Central', exact: true })).toBeVisible();
    const box = await page.getByRole('navigation', { name: 'Navegação principal' }).boundingBox();
    assert.ok(box && box.y >= 0 && box.y + box.height <= 900, `Posição da navegação: ${JSON.stringify(box)}`); return box;
  });
  await check('Navegador real: nenhum erro JavaScript de página ou resposta 5xx da API', async () => { assert.deepEqual(pageErrors, []); assert.deepEqual(apiErrors, []); });
  await check('API real: limite de tentativas de autenticação retorna HTTP 429', async () => {
    let limited = false;
    for (let i = 0; i < 16; i++) {
      const r = await api('/auth/login', { method: 'POST', body: { email: 'inexistente@example.test', senha: 'TentativaFicticia#2026' } });
      if (r.status === 429) { limited = true; break; }
      assert.equal(r.status, 401);
    }
    assert.ok(limited);
  });
})().catch(e => { results.push({ name: 'Preparação/execução', status: 'FAIL', error: e.message }); console.error(e.message); process.exitCode = 1; })
  .finally(async () => {
    if (page) await page.screenshot({ path: path.join(evidence, 'ultima-tela-real.png'), fullPage: true }).catch(() => {});
    if (browser) await browser.close();
    if (db) await db.end();
    const report = { checkedAt: new Date().toISOString(), base, apiMocked: false, database: 'MySQL Docker isolado 127.0.0.1:3309', fictionalDataOnly: true, results, passed: results.filter(r => r.status === 'PASS').length, failed: results.filter(r => r.status === 'FAIL').length, pageErrors, apiErrors };
    fs.writeFileSync(path.join(evidence, 'fullstack-real.json'), JSON.stringify(report, null, 2));
    console.log(`TOTAL: ${report.passed} aprovados; ${report.failed} falhas.`);
    if (report.failed) process.exitCode = 1;
  });
