import { test, expect } from '@playwright/test';
const user = { id_usuario: '2', nome: 'Administrador fictício', email: 'admin@example.test', tipo_usuario: 'ADMIN', status: 'ATIVO' };
const item = { id: 'LEGADO:303', legacyId: '303', source: 'tb_log', occurredAt: '2001-01-02T12:00:00.000000Z', event: null, originalEntity: null,
  operation: 'POST', result: 'FALHA', actor: { id: null, profile: null }, entityId: null, origin: 'API', requestId: null, operationId: null,
  classification: 'NAO_MAPEADO', classificationReason: 'Produtor histórico não reconhecido', mappedEvent: null,
  privacyNotice: 'Motivos e conteúdos livres antigos, IP e dados pessoais não são exibidos.' };
let role = 'ADMIN', fail = false, empty = false, detailFail = false, lastQuery = new URLSearchParams();
test.beforeEach(async ({ page }) => {
  role = 'ADMIN'; fail = false; empty = false; detailFail = false; lastQuery = new URLSearchParams();
  await page.addInitScript(() => sessionStorage.setItem('hospedja.session', 'token-ficticio-e2e'));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== `http://127.0.0.1:${process.env.PLAYWRIGHT_PORT || 4173}`) return route.abort();
    if (!url.pathname.startsWith('/api/v1/')) return route.continue();
    const respond = (data: unknown) => route.fulfill({ json: { data } });
    if (url.pathname === '/api/v1/usuarios/me') return respond({ ...user, tipo_usuario: role });
    if (url.pathname === '/api/v1/hoteis' || url.pathname === '/api/v1/guias') return respond([]);
    if (url.pathname === '/api/v1/admin/logs/legacy') {
      lastQuery = url.searchParams;
      if (fail) return route.fulfill({ status: 504, json: { error: { code: 'CONSULTA_EXPIRADA', message: 'Consulta indisponível temporariamente.' } } });
      const next = Boolean(url.searchParams.get('cursor'));
      return respond({ items: empty ? [] : [{ ...item, ...(next ? { id: 'LEGADO:302', legacyId: '302' } : {}) }], nextCursor: !empty && !next ? 'cursor-legado-ficticio' : null,
        summary: { total: 303, classified: 25, unmapped: 278, pending: 0, matching: empty ? 0 : 303, readonly: true } });
    }
    if (url.pathname.startsWith('/api/v1/admin/logs/legacy/')) {
      if (detailFail) return route.fulfill({ status: 503, json: { error: { message: 'Detalhe indisponível temporariamente.' } } });
      return respond(item);
    }
    return route.fulfill({ status: 404, json: { error: { message: 'Não encontrado' } } });
  });
});
test('arquivo abre todo o histórico, filtra, pagina, alterna fuso e mostra detalhes por teclado', async ({ page }) => {
  await page.goto('/#/app/admin/logs/legacy');
  const table = page.getByRole('region', { name: 'Tabela do arquivo legado' });
  await expect(table.getByText('#303', { exact: true })).toBeVisible();
  expect(lastQuery.has('from')).toBe(false);
  await expect(page.getByRole('region', { name: 'Resumo do arquivo legado' }).getByText('278', { exact: true })).toBeVisible();
  await expect(table.locator('time')).toContainText('10:00:00'); // Horário de verão de São Paulo em janeiro/2001.
  await page.getByRole('radio', { name: 'UTC', exact: true }).check();await expect(table.locator('time')).toContainText('12:00:00');
  await page.getByRole('combobox', { name: 'Classificação', exact: true }).selectOption('NAO_MAPEADO');
  await page.getByRole('button', { name: 'Aplicar filtros', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Próxima', exact: true })).toBeEnabled();expect(lastQuery.get('classification')).toBe('NAO_MAPEADO');
  await page.getByRole('button', { name: 'Próxima', exact: true }).click();await expect(table.getByText('#302', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Anterior', exact: true }).click();
  const trigger = page.getByRole('button', { name: 'Ver registro legado 303' });await trigger.focus();await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');await expect(dialog).toBeVisible();await expect(dialog.getByText('Produtor histórico não reconhecido.', { exact: false })).toBeVisible();
  await expect(dialog.getByText('Não disponível no histórico')).toHaveCount(2);
  await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(trigger).toBeFocused();
});
test('arquivo contém estados vazio e erro, repetição e acesso exclusivo ADMIN', async ({ page }) => {
  fail = true; await page.goto('/#/app/admin/logs/legacy');await expect(page.getByRole('alert')).toContainText('Consulta indisponível');
  fail = false; empty = true;await page.getByRole('button', { name: 'Tentar novamente' }).click();
  await expect(page.getByText('Nenhum registro legado encontrado para os filtros selecionados.')).toBeVisible();
  empty = false;await page.getByRole('button', { name: 'Atualizar', exact: true }).click();
  detailFail = true;await page.getByRole('button', { name: 'Ver registro legado 303' }).click();await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Detalhe indisponível');
  detailFail = false;await page.getByRole('dialog').getByRole('button', { name: 'Tentar novamente' }).click();await expect(page.getByRole('dialog').getByText('Identidade do arquivo')).toBeVisible();
  await page.keyboard.press('Escape');role = 'GESTOR_HOSPEDAGEM';await page.reload();await expect(page.getByRole('alert')).toContainText('apenas para ADMIN');
});
test('arquivo não desloca página no desktop ou celular e aceita período opcional', async ({ page }) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });await page.goto('/#/app/admin/logs/legacy');
    await expect(page.getByRole('region', { name: 'Tabela do arquivo legado' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  }
  await page.getByRole('checkbox', { name: 'Filtrar por período UTC' }).check();
  await page.getByLabel('De (UTC)', { exact: true }).fill('2001-01-01T00:00');await page.getByLabel('Até (UTC)', { exact: true }).fill('2001-01-31T00:00');
  await page.getByRole('button', { name: 'Aplicar filtros', exact: true }).click();await expect(page.getByRole('button', { name: 'Próxima', exact: true })).toBeEnabled();
  expect(lastQuery.get('from')).toBe('2001-01-01T00:00:00.000Z');
});
