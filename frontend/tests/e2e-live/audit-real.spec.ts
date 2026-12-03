import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
const demo = JSON.parse(fs.readFileSync(new URL('../../../docs/auditoria/evidencias/L6-demo.json', import.meta.url), 'utf8'));
async function login(page: Page, email: string) {
  await page.goto('/#/login');
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Senha', { exact: true }).fill('ValidacaoLocal#2026');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/#\/app\/home/);
  await page.goto('/#/app/profile');
  await page.getByRole('link', { name: /Logs de auditoria/ }).click();
  await expect(page.getByRole('heading', { name: 'Logs de auditoria', exact: true })).toBeVisible();
}
test('navegador autentica na API real e lê logs persistidos no MySQL', async ({ page }) => {
  await login(page, demo.adminEmail);
  await page.getByRole('combobox', { name: 'Domínio', exact: true }).selectOption('HOTEL');
  await page.getByLabel('Requisição (request_id)', { exact: true }).fill(demo.requestId);
  await page.getByLabel('Entidade (ID)', { exact: true }).fill('1');
  await page.getByRole('button', { name: 'Aplicar filtros', exact: true }).click();
  const region = page.getByRole('region', { name: 'Tabela de eventos de auditoria' });
  await expect(region.locator('tbody tr')).toHaveCount(1);
  await expect(region.getByText('Hotel atualizado', { exact: true })).toBeVisible();
  const raw = await region.locator('time').getAttribute('datetime');
  const expected = (zone: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: zone, dateStyle: 'short', timeStyle: 'medium' }).format(new Date(raw!));
  await expect(region.locator('time')).toHaveText(expected('America/Sao_Paulo'));
  await page.getByRole('radio', { name: 'UTC', exact: true }).check();await expect(region.locator('time')).toHaveText(expected('UTC'));
  await region.getByRole('button', { name: 'Ver detalhes: Hotel atualizado' }).click();
  const panel = page.getByRole('dialog');await expect(panel).toBeVisible();
  await expect(panel.getByText('Alterado · conteúdo omitido')).toBeVisible();
  await expect(panel.getByRole('cell', { name: '5', exact: true })).toBeVisible();
  await expect(panel.getByRole('link', { name: 'Abrir entidade' })).toHaveAttribute('href', '#/app/hotel/1');
  await expect(panel).not.toContainText('52998224725');await expect(panel).not.toContainText('Conteudo privado ficticio');
  await expect(panel.getByText(demo.operationId, { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/audit-real-detail.png', fullPage: true });
  await page.keyboard.press('Escape');await expect(panel).toHaveCount(0);
});
test('gestor real recebe apenas o hotel vinculado, inclusive na correlação', async ({ page }) => {
  await login(page, demo.managerEmail);
  await page.getByLabel('Requisição (request_id)', { exact: true }).fill(demo.requestId);
  await page.getByRole('button', { name: 'Aplicar filtros', exact: true }).click();
  const region = page.getByRole('region', { name: 'Tabela de eventos de auditoria' });
  await expect(region.locator('tbody tr')).toHaveCount(1);await expect(region.getByText('#1', { exact: true })).toBeVisible();
  await region.getByRole('button', { name: 'Ver detalhes: Hotel atualizado' }).click();
  await expect(page.getByRole('dialog').locator('li')).toHaveCount(1);
});

test('ADMIN consulta arquivo legado real e gestor não recebe acesso', async ({ page }) => {
  await login(page, demo.adminEmail);
  await page.getByRole('link', { name: 'Arquivo legado', exact: true }).click();
  const table = page.getByRole('region', { name: 'Tabela do arquivo legado' });
  await expect(table.locator('tbody tr')).not.toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Resumo do arquivo legado' })).toContainText('Registros preservados');
  const first = table.getByRole('button', { name: /Ver registro legado/ }).first();
  await first.click();await expect(page.getByRole('dialog').getByText('Identidade do arquivo')).toBeVisible();
  await expect(page.getByRole('dialog')).not.toContainText('52998224725');
  await page.keyboard.press('Escape');
  await page.screenshot({ path: 'test-results/arquivo-legado-real.png', fullPage: true });
  await login(page, demo.managerEmail);
  await expect(page.getByRole('link', { name: 'Arquivo legado', exact: true })).toHaveCount(0);
  await page.goto('/#/app/admin/logs/legacy');await expect(page.getByRole('alert')).toContainText('apenas para ADMIN');
});
