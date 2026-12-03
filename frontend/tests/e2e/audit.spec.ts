import { test, expect } from '@playwright/test';

const eventId = '67d3f634-a03d-4212-b1ef-f85ec16920cd', requestId = '3a80d65a-1eab-4432-89a1-dd8f4a33db6b';
const user = { id_usuario: '2', nome: 'Administrador fictício', email: 'admin@example.test', tipo_usuario: 'ADMIN', status: 'ATIVO' };
const event = { id: 'HOTEL:' + eventId, domain: 'HOTEL', eventId, event: 'HOTEL_ALTERADO', result: 'SUCESSO', reason: 'Operacao concluida', origin: 'API', actor: { id: '2', profile: 'ADMIN' }, entityId: '1', hotelId: '1', subjectId: null,
  occurredAt: '2026-12-01T12:00:00.123456Z', recordedAt: '2026-12-01T12:00:00.123456Z', requestId, operationId: requestId, legacy: { source: 'tb_log', id: '1' } };
let profile = { ...user }, empty = false, failed = false, detailFailed = false, lastQuery = new URLSearchParams();

test.beforeEach(async ({ page }) => {
  profile = { ...user }; empty = false; failed = false; detailFailed = false; lastQuery = new URLSearchParams();
  await page.addInitScript(() => sessionStorage.setItem('hospedja.session', 'token-ficticio-e2e'));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== `http://127.0.0.1:${process.env.PLAYWRIGHT_PORT || 4173}`) return route.abort();
    if (!url.pathname.startsWith('/api/v1/')) return route.continue();
    const respond = (data: unknown) => route.fulfill({ json: { data } });
    if (url.pathname === '/api/v1/usuarios/me') return respond(profile);
    if (url.pathname === '/api/v1/hoteis' || url.pathname === '/api/v1/guias') return respond([]);
    if (url.pathname === '/api/v1/admin/logs') {
      lastQuery = url.searchParams;
      if (failed) return route.fulfill({ status: 504, json: { error: { code: 'CONSULTA_EXPIRADA', message: 'Reduza o período e tente novamente.' } } });
      const next = Boolean(url.searchParams.get('cursor'));
      return respond({ items: empty ? [] : [{ ...event, ...(next ? { event: 'HOTEL_DESATIVADO' } : {}) }], nextCursor: !empty && !next ? 'cursor-opaco-ficticio' : null, filters: {}, limit: 30 });
    }
    if (url.pathname.startsWith('/api/v1/admin/logs/HOTEL/')) {
      if (detailFailed) return route.fulfill({ status: 503, json: { error: { code: 'INDISPONIVEL', message: 'Detalhes temporariamente indisponíveis.' } } });
      return respond({ ...event, safeChanges: { status: { before: 'ATIVO', after: 'INATIVO' }, nome: { changed: true } }, metadata: {}, entity: { id: '1', state: 'EXCLUIDO', href: null }, correlation: { items: [event], truncated: false } });
    }
    return route.fulfill({ status: 404, json: { error: { code: 'NAO_ENCONTRADO', message: 'Não encontrado' } } });
  });
});

test('filtros são enviados, cursor pagina e fuso alterna sem mudar o evento', async ({ page }) => {
  await page.goto('/#/app/admin/logs');
  await expect(page.getByRole('region', { name: 'Tabela de eventos de auditoria' }).getByText('Hotel atualizado', { exact: true })).toBeVisible();
  await expect(page.locator('tbody time')).toContainText('09:00:00');
  await page.getByRole('radio', { name: 'UTC', exact: true }).check();
  await expect(page.locator('tbody time')).toContainText('12:00:00');
  await page.getByRole('combobox', { name: 'Domínio', exact: true }).selectOption('HOTEL');
  await page.getByRole('combobox', { name: 'Resultado', exact: true }).selectOption('SUCESSO');
  await page.getByLabel('Entidade (ID)', { exact: true }).fill('1');
  await page.getByLabel('Autor (ID)', { exact: true }).fill('2');
  await page.getByLabel('Requisição (request_id)', { exact: true }).fill(requestId);
  await page.getByRole('button', { name: 'Aplicar filtros', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Próxima', exact: true })).toBeEnabled();
  expect(lastQuery.get('domain')).toBe('HOTEL'); expect(lastQuery.get('userId')).toBe('2'); expect(lastQuery.get('requestId')).toBe(requestId);
  await page.getByRole('button', { name: 'Próxima', exact: true }).click();
  await expect(page.getByText('Página 2', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Tabela de eventos de auditoria' }).getByText('Hotel desativado', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Próxima', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Anterior', exact: true }).click();
  await expect(page.getByText('Página 1', { exact: true })).toBeVisible();
});

test('detalhes são acessíveis por teclado, preservam legado e restauram foco', async ({ page }) => {
  await page.goto('/#/app/admin/logs');
  const trigger = page.getByRole('button', { name: 'Ver detalhes: Hotel atualizado' });
  await trigger.focus(); await page.keyboard.press('Enter');
  const panel = page.getByRole('dialog'); await expect(panel).toBeVisible();
  await expect(panel.getByText('Histórico importado')).toBeVisible();
  await expect(panel.getByText('Alterado · conteúdo omitido')).toBeVisible();
  await expect(panel.getByText('A entidade foi excluída. O histórico foi preservado.')).toBeVisible();
  await expect(panel.getByRole('link', { name: 'Abrir entidade' })).toHaveCount(0);
  await expect(panel.getByText(requestId, { exact: true })).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Fechar detalhes' })).toBeFocused();
  await page.keyboard.press('Escape'); await expect(panel).toHaveCount(0); await expect(trigger).toBeFocused();
});

test('estados de erro, nova tentativa e vazio', async ({ page }) => {
  failed = true; await page.goto('/#/app/admin/logs');
  await expect(page.getByRole('alert')).toContainText('Reduza o período');
  failed = false; empty = true; await page.getByRole('button', { name: 'Tentar novamente' }).click();
  await expect(page.getByText('Nenhum evento encontrado para os filtros selecionados.')).toBeVisible();
  empty = false; await page.getByRole('button', { name: 'Atualizar', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Tabela de eventos de auditoria' }).getByText('Hotel atualizado', { exact: true })).toBeVisible();
  detailFailed = true; await page.getByRole('button', { name: 'Ver detalhes: Hotel atualizado' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Detalhes temporariamente');
  detailFailed = false; await page.getByRole('dialog').getByRole('button', { name: 'Tentar novamente' }).click();
  await expect(page.getByRole('dialog').getByText('Alterações registradas')).toBeVisible();
});

test('gestor recebe só opções de seus domínios; CLIENTE não consulta logs', async ({ page }) => {
  profile = { ...user, tipo_usuario: 'GESTOR_HOSPEDAGEM' }; await page.goto('/#/app/admin/logs');
  await expect(page.getByText('Exibindo apenas os hotéis aos quais você está vinculado.')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Domínio', exact: true }).locator('option')).toHaveCount(4);
  await expect(page.getByRole('combobox', { name: 'Domínio', exact: true }).locator('option[value="SEGURANCA"]')).toHaveCount(0);
  profile = { ...user, tipo_usuario: 'CLIENTE' }; await page.reload();
  await expect(page.getByRole('alert')).toContainText('Seu perfil não possui acesso');
});

test('layout desktop e mobile contêm a tabela sem deslocar a página', async ({ page }) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 }); await page.goto('/#/app/admin/logs');
    await expect(page.getByRole('region', { name: 'Tabela de eventos de auditoria' })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
    await page.screenshot({ path: `test-results/audit-${width}.png`, fullPage: true });
  }
});
