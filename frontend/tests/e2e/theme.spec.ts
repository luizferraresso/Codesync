import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdirSync } from 'node:fs';

// Modo escuro: alternância, persistência, preferência do sistema e contraste (axe) nas telas
// principais, nos dois temas. API simulada; nenhuma requisição sai do navegador.
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const hotel = { id_hotel: '7', nome: 'Pousada de demonstração', categoria: 'POUSADA', descricao: 'Um lugar para descansar e conhecer a região.', cidade: 'Cidade Exemplo', estado: 'SP', status: 'ATIVO', versao: 1 };
const room = { id_tipo_quarto: '9', id_hotel: '7', nome: 'Quarto de demonstração', tipo: 'CASAL', valor_diaria: '220.00', capacidade: 2, quantidade_disponivel: 1 };
const guide = { id_guia: '21', nome: 'Guia de demonstração', especialidade: 'Ecoturismo', area_atuacao: 'Serra', descricao: 'Guia credenciada.', servicos_oferecidos: null, valor_diaria: '180.50', status: 'ATIVO', status_aprovacao: 'APROVADO', contratavel: true };
const reservation = (id: string, status: string) => ({ id_reserva: id, codigo_confirmacao: `HJ-${id}`, status_codigo: status, checkin: day(10), checkout: day(12), quantidade_hospedes: 2, valor_total: '440.00', taxas: '0.00', hotel_nome: hotel.nome, quarto_nome: room.nome });

async function fixture(page: Page, { role = 'ADMIN', session = true } = {}) {
  if (session) await page.addInitScript(() => sessionStorage.setItem('hospedja.session', 'theme-test-session'));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== `http://127.0.0.1:${process.env.PLAYWRIGHT_PORT || 4173}`) return route.abort();
    if (!url.pathname.startsWith('/api/v1/')) return route.continue();
    const path = url.pathname.replace('/api/v1', '');
    const respond = (data: unknown) => route.fulfill({ json: { data } });
    if (path === '/hoteis/cidades') return respond({items:[{chave:'cidade exemplo|SP',cidade:'Cidade Exemplo',uf:'SP',hoteis:1}],total:1,limit:24,offset:0,hasMore:false});
    if (path === '/usuarios/me') return session ? respond({ id_usuario: '5', nome: 'Pessoa de demonstração', email: 'demo@example.test', tipo_usuario: role, status: 'ATIVO' }) : route.fulfill({ status: 401, json: { error: { code: 'TOKEN_AUSENTE', message: 'Entre' } } });
    if (path === '/hoteis') return respond([hotel, { ...hotel, id_hotel: '8', nome: 'Hotel de demonstração', categoria: 'HOTEL' }]);
    if (path === '/hoteis/7') return respond(hotel);
    if (path === '/quartos') return respond([room]);
    if (path === '/quartos/9') return respond(room);
    if (path === '/guias') return respond([guide]);
    if (path === '/guias/21') return respond(guide);
    if (path === '/reservas') return respond([reservation('31', 'CONFIRMADA'), reservation('32', 'PENDENTE'), reservation('33', 'CANCELADA')]);
    if (path.endsWith('/fotos')) return respond({ items: [] });
    if (path.startsWith('/pagamentos/config')) return respond({ habilitado: true, provedor: 'MERCADO_PAGO', modo_teste: true });
    if (path === '/chatbot/mensagem') { const reply = { id_atendimento: 3, resposta: 'Posso ajudar com reservas, pagamento e cancelamento.', modo: 'FAQ' }; return route.fulfill({ json: { data: reply, ...reply } }); }
    if (['/admin/cadastros', '/solicitacoes-hospedagem', '/minhas-hospedagens', '/admin/logs'].includes(path)) return respond({ items: [], hasMore: false, nextCursor: null });
    return respond([]);
  });
}

const slug = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\W+/g, '-');
const htmlTheme = (page: Page) => page.locator('html').getAttribute('data-theme');

// O logotipo ("Já" laranja) é isento de contraste pela WCAG 1.4.3.
async function expectReadable(page: Page, label: string) {
  await page.waitForLoadState('networkidle');
  const result = await new AxeBuilder({ page }).withRules(['color-contrast']).exclude('.logo-wordmark').analyze();
  const problems = result.violations.flatMap(violation => violation.nodes.map(node => `${node.target.join(' ')}: ${node.failureSummary?.split('\n').slice(-1)[0]}`));
  expect(problems, `Contraste em ${label}`).toEqual([]);
}

test('sol/lua da barra alterna o tema, guarda a escolha e o tema continua depois de recarregar', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await fixture(page);
  await page.goto('/#/app/home');
  expect(await htmlTheme(page)).toBe('light');
  await page.getByRole('button', { name: 'Usar tema escuro' }).click();
  expect(await htmlTheme(page)).toBe('dark');
  expect(await page.evaluate(() => localStorage.getItem('hospedja.theme'))).toBe('dark');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0f1217');
  const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(background).toBe('rgb(15, 18, 23)');
  await page.reload();
  expect(await htmlTheme(page)).toBe('dark');
  await page.getByRole('button', { name: 'Usar tema claro' }).click();
  expect(await htmlTheme(page)).toBe('light');
  await page.reload();
  expect(await htmlTheme(page)).toBe('light');
});

test('sem escolha salva, segue o sistema; no Perfil, Claro/Escuro/Sistema mudam e sincronizam o botão da barra', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await fixture(page, { role: 'CLIENTE' });
  await page.goto('/#/app/profile');
  expect(await htmlTheme(page)).toBe('dark');
  const group = page.getByRole('radiogroup', { name: 'Aparência' });
  await expect(group.getByRole('radio', { name: 'Sistema' })).toBeChecked();
  await group.getByRole('radio', { name: 'Claro' }).check();
  expect(await htmlTheme(page)).toBe('light');
  await expect(page.getByRole('button', { name: 'Usar tema escuro' })).toBeVisible();
  await page.reload();
  expect(await htmlTheme(page)).toBe('light');
  await expect(group.getByRole('radio', { name: 'Claro' })).toBeChecked();
  await group.getByRole('radio', { name: 'Sistema' }).check();
  expect(await htmlTheme(page)).toBe('dark');
  expect(await page.evaluate(() => localStorage.getItem('hospedja.theme'))).toBeNull();
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => htmlTheme(page)).toBe('light');
  await group.getByRole('radio', { name: 'Escuro' }).focus();
  await page.keyboard.press('Space');
  expect(await htmlTheme(page)).toBe('dark');
});

test('login tem o sol/lua para quem ainda não entrou', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await fixture(page, { session: false });
  await page.goto('/#/login');
  await page.getByRole('button', { name: 'Usar tema escuro' }).click();
  expect(await htmlTheme(page)).toBe('dark');
  await expect(page.getByRole('button', { name: 'Usar tema claro' })).toBeVisible();
});

const screens: { label: string; path: string; role?: string; session?: boolean; open?: (page: Page) => Promise<void> }[] = [
  { label: 'login', path: '/#/login', session: false },
  { label: 'cadastro', path: '/#/register', session: false },
  { label: 'recuperar senha', path: '/#/forgot-password', session: false },
  { label: 'início', path: '/#/app/home' },
  { label: 'hotel', path: '/#/app/hotel/7' },
  { label: 'quartos', path: '/#/app/hotel/7/rooms' },
  { label: 'guias', path: '/#/app/guides' },
  { label: 'guia', path: '/#/app/guide/21' },
  { label: 'favoritos', path: '/#/app/favorites' },
  { label: 'reservas', path: '/#/app/reservations' },
  { label: 'reserva', path: '/#/app/booking?quarto=9' },
  { label: 'perfil', path: '/#/app/profile' },
  { label: 'editar perfil', path: '/#/app/edit-profile' },
  { label: 'chatbot', path: '/#/app/profile', role: 'CLIENTE', open: async page => {
    await page.getByRole('button', { name: 'Abrir chatbot' }).click();
    const chat = page.getByRole('region', { name: 'Conversa com o SAC' });
    await chat.getByRole('textbox').fill('Como cancelo?');
    await chat.getByRole('textbox').press('Enter');
    await expect(chat.getByText('Posso ajudar com reservas')).toBeVisible();
  } },
  { label: 'área da hospedagem', path: '/#/hotel' },
  { label: 'cadastrar hospedagem', path: '/#/hotel/cadastrar' },
  { label: 'área do guia', path: '/#/guia', role: 'GUIA' },
  { label: 'cadastros do ADMIN', path: '/#/app/admin/cadastros' },
  { label: 'logs do ADMIN', path: '/#/app/admin/logs' },
];

for (const theme of ['light', 'dark'] as const) {
  test(`contraste AA (axe) nas telas principais no tema ${theme === 'dark' ? 'escuro' : 'claro'}`, async ({ page }, testInfo) => {
    test.setTimeout(120000);
    const shots = testInfo.outputPath('capturas');
    mkdirSync(shots, { recursive: true });
    await page.emulateMedia({ colorScheme: theme });
    for (const screen of screens) {
      const context = await page.context().browser()!.newContext({ colorScheme: theme, viewport: { width: 360, height: 800 } });
      const tab = await context.newPage();
      await fixture(tab, { role: screen.role ?? 'ADMIN', session: screen.session ?? true });
      await tab.goto(screen.path);
      expect(await htmlTheme(tab), screen.label).toBe(theme);
      await screen.open?.(tab);
      await expectReadable(tab, `${screen.label} (360 px)`);
      await tab.screenshot({ path: `${shots}/${theme}-360-${slug(screen.label)}.png`, fullPage: true });
      await tab.setViewportSize({ width: 1280, height: 900 });
      await expectReadable(tab, `${screen.label} (1280 px)`);
      await tab.screenshot({ path: `${shots}/${theme}-1280-${slug(screen.label)}.png` });
      await context.close();
    }
  });
}
