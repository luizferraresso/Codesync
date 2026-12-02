import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// Navegador → API → MySQL reais na homologação local isolada (compose.professional-hml.yaml).
// Executar com PROFESSIONAL_E2E_BASE_URL=http://127.0.0.1:3106 e o arquivo de fixtures gerado por
// docs/planos/p1/prepare-live-e2e.cjs (contas fictícias somente desse banco local).
// O Playwright limpa test-results/ antes de rodar: as fixtures ficam fora dela (PROFESSIONAL_E2E_FIXTURES).
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const fixtureFile = process.env.PROFESSIONAL_E2E_FIXTURES;
if (!fixtureFile) throw new Error('Defina PROFESSIONAL_E2E_FIXTURES com o JSON gerado por prepare-live-e2e.cjs');
const fixtures = JSON.parse(fs.readFileSync(fixtureFile, 'utf8'));
const image = path.join(path.dirname(fixtureFile), 'professional-live.jpg');
if (!fs.existsSync(image)) execFileSync(process.execPath, ['-e',
  `require('sharp')({create:{width:800,height:600,channels:3,background:'#7c3aed'}}).jpeg().toFile(${JSON.stringify(image)})`], { cwd: root });
const hotelName = 'Pousada Demonstração ' + fixtures.nonce;

async function login(page: Page, email: string) {
  await page.goto('/#/login');
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(fixtures.password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/#\/app\/home/);
}
async function uploadPhoto(page: Page, caption: string) {
  const manager = page.getByRole('region', { name: 'Gerenciar fotos' });
  await manager.getByLabel('Selecionar foto').setInputFiles(image);
  await expect(manager.getByAltText('Prévia da foto selecionada')).toBeVisible();
  await manager.getByLabel('Legenda').fill(caption);
  await manager.getByRole('button', { name: 'Enviar foto' }).click();
  await expect(manager.getByText(/Foto enviada/)).toBeVisible({ timeout: 15000 });
  await expect(manager.getByText('· Capa')).toBeVisible();
}

test.describe.configure({ mode: 'serial' });

test('cliente cadastra hospedagem completa com quarto e fotos e envia para aprovação', async ({ page }) => {
  await login(page, fixtures.clientEmail);
  await page.goto('/#/app/profile');
  await page.getByRole('link', { name: /Cadastrar minha hospedagem/ }).click();
  await page.getByRole('link', { name: 'Cadastrar minha hospedagem' }).click();
  await page.getByLabel(/Nome da hospedagem/).fill(hotelName);
  await page.getByLabel('Descrição', { exact: true }).fill('Pousada aconchegante para a demonstração do fluxo completo.');
  await page.getByLabel('Categoria').selectOption('POUSADA');
  await page.getByLabel(/Comodidades/).fill('Wi-Fi\nCafé da manhã');
  await page.getByLabel('Horário de check-in').fill('14:00');
  await page.getByLabel('Horário de checkout').fill('12:00');
  await page.getByRole('button', { name: 'Salvar dados e continuar' }).click();
  await expect(page).toHaveURL(/#\/hotel\/solicitacoes\/\d+/);

  await page.getByLabel('Rua').fill('Rua das Flores');
  await page.getByLabel('Número').fill('100');
  await page.getByLabel('Cidade').fill('Uberaba');
  await page.getByLabel('UF').selectOption('MG');
  await page.getByLabel(/CEP/).fill('38010-000');
  await page.getByRole('button', { name: 'Salvar endereço e continuar' }).click();

  await page.getByRole('button', { name: 'Adicionar tipo de quarto' }).click();
  await page.getByLabel(/Nome do tipo de quarto/).fill('Casal Standard');
  await page.getByLabel(/Tipo \(por exemplo/).fill('STANDARD');
  await page.getByLabel('Descrição do quarto').fill('Quarto com cama de casal e ar-condicionado.');
  await page.getByLabel('Capacidade de hóspedes').fill('2');
  await page.getByLabel('Diária (R$)').fill('250');
  await page.getByLabel(/Quantidade dispon/).fill('3');
  await page.getByRole('button', { name: 'Salvar novo quarto' }).click();
  await page.getByRole('button', { name: 'Editar quarto e fotos' }).click();
  await uploadPhoto(page, 'Quarto casal');

  await page.getByRole('button', { name: 'Continuar para fotos da hospedagem' }).click();
  await uploadPhoto(page, 'Fachada');
  await page.getByRole('button', { name: 'Revisar cadastro' }).click();
  await expect(page.getByText('1 tipos de quarto cadastrados.')).toBeVisible();
  await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.getByText('Cadastro enviado para aprovação.')).toBeVisible();
  await expect(page.getByText('Situação: Enviado para aprovação')).toBeVisible();
  await page.screenshot({ path: 'test-results/professional-live-enviado.png', fullPage: true });
});

test('ADMIN encontra o cadastro na fila e aprova', async ({ page }) => {
  await login(page, fixtures.adminEmail);
  await page.goto('/#/app/profile');
  await page.getByRole('link', { name: /Administração de cadastros/ }).click();
  await page.getByLabel('Tipo de cadastro').selectOption('HOTEL');
  await page.getByRole('link', { name: new RegExp(hotelName) }).click();
  await expect(page.getByText('Situação: Enviado para aprovação')).toBeVisible();
  await page.getByRole('button', { name: 'Aprovar ou reprovar' }).click();
  await page.getByRole('button', { name: 'Aprovar cadastro' }).click();
  await expect(page.getByText('Cadastro aprovado e publicado.')).toBeVisible();
  await expect(page.getByText('Situação: Aprovado')).toBeVisible();
});

test('visitante vê a hospedagem aprovada com a foto no catálogo', async ({ page }) => {
  await page.goto('/#/app/home');
  const link = page.getByRole('link', { name: `Conhecer ${hotelName}` });
  await expect(link).toBeVisible({ timeout: 15000 });
  await expect(link.locator('img')).toHaveAttribute('src', /^blob:/, { timeout: 15000 });
  await link.click();
  await expect(page.getByText(hotelName).first()).toBeVisible();
  await expect(page.getByText('Casal Standard').first()).toBeVisible();
  // Galeria da hospedagem e capa do quarto carregadas pela API (imagens privadas viram blob:).
  const gallery = page.getByRole('region', { name: `Fotos de ${hotelName}` });
  await expect(gallery.locator('img')).toHaveAttribute('src', /^blob:/, { timeout: 15000 });
  await expect(gallery.getByText('Fachada')).toBeVisible();
  await expect(page.getByAltText('Foto de Casal Standard')).toHaveAttribute('src', /^blob:/, { timeout: 15000 });
  await page.screenshot({ path: 'test-results/professional-live-catalogo.png', fullPage: true });
});

test('cliente aprovado entra de novo e administra a hospedagem como gestor', async ({ page }) => {
  await login(page, fixtures.clientEmail);
  await page.goto('/#/hotel');
  await page.getByRole('link', { name: /Gerenciar hospedagem/ }).first().click();
  await expect(page.getByText('Situação: Aprovado')).toBeVisible();
});
