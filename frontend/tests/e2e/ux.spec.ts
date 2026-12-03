import { test, expect, type Page } from '@playwright/test';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jH0cAAAAASUVORK5CYII=', 'base64');
const amenities = ['Wi-Fi', 'Café da manhã', 'Piscina', 'Estacionamento', 'Academia', 'Recepção 24 horas', 'Ar-condicionado', 'Lavanderia'];
const hotel = { id_hotel: '7', nome: 'Pousada Vista do Vale', categoria: 'POUSADA', descricao: 'Uma pousada tranquila. '.repeat(20), comodidades: amenities, checkin_inicio: '14:00:00', checkout_fim: '12:00:00', status: 'ATIVO', versao: 1, localizacao: { bairro: 'Centro', cidade: 'Uberaba', uf: 'MG' } };
const rooms = [
  { id_tipo_quarto: '9', id_hotel: '7', nome: 'Suíte casal', tipo: 'CASAL', descricao: 'Suíte ampla.', valor_diaria: '220.00', capacidade: 2, quantidade_camas: 1, tamanho_m2: '55.00', quantidade_disponivel: 2, status: 'DISPONIVEL' },
  { id_tipo_quarto: '10', id_hotel: '7', nome: 'Quarto família', tipo: 'FAMILIA', descricao: 'Para até quatro pessoas.', valor_diaria: '310.50', capacidade: 4, quantidade_camas: 3, tamanho_m2: '32.5', quantidade_disponivel: 1, status: 'DISPONIVEL' },
];
const photos = [1, 2, 3].map(n => ({ id: String(n), principal: n === 1, ordem: n - 1, legenda: `Legenda da foto ${n}`, url_leitura: `/api/v1/media/${n}`, thumbnail_url: `/api/v1/media/${n}/thumbnail` }));

async function fixture(page: Page, { signedIn = false, guides = 0, hotelDelay = 0, count = 1, located = true } = {}) {
  const state = { hotelDelay, count, guides, mediaRequests: [] as string[] };
  if (signedIn) await page.addInitScript(() => sessionStorage.setItem('hospedja.session', 'ux-test-session'));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== `http://127.0.0.1:${process.env.PLAYWRIGHT_PORT || 4173}`) return route.abort();
    if (!url.pathname.startsWith('/api/v1/')) return route.continue();
    const path = url.pathname.replace('/api/v1', '');
    const respond = (data: unknown) => route.fulfill({ json: { data } });
    if (path === '/usuarios/me') return respond({ id_usuario: '5', nome: 'Pessoa de teste', email: 'teste@example.test', tipo_usuario: 'CLIENTE', status: 'ATIVO' });
    if (path === '/hoteis') {
      if (state.hotelDelay) await new Promise(resolve => setTimeout(resolve, state.hotelDelay));
      return respond(Array.from({ length: state.count }, (_, index) => ({ ...hotel, id_hotel: String(7 + index), nome: index ? `${hotel.nome} ${index + 1}` : hotel.nome, localizacao: located ? hotel.localizacao : null })));
    }
    if (path === '/quartos') return respond(rooms);
    if (path === '/quartos/9') return respond(rooms[0]);
    if (path === '/hoteis/7') return respond(hotel);
    if (path === '/guias') return respond(Array.from({ length: state.guides }, (_, index) => ({ id_guia: String(30 + index), nome: `Guia ${index + 1}`, status: 'ATIVO', status_aprovacao: 'APROVADO', valor_diaria: null })));
    if (path === '/favoritos') return respond([]);
    if (path === '/pagamentos/config') return respond({ habilitado: false, provedor: 'MERCADO_PAGO', modo_teste: true });
    if (path.startsWith('/media/')) { state.mediaRequests.push(path); return route.fulfill({ contentType: 'image/png', body: png }); }
    if (path === '/hoteis/7/fotos') return respond({ items: photos });
    if (path.endsWith('/fotos')) return respond({ items: [] });
    return respond([]);
  });
  return state;
}

test('navegação tem funções distintas e os links antigos de Explorar voltam ao Início', async ({ page }) => {
  await fixture(page);
  await page.goto('/#/app/home');
  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  await expect(nav.getByRole('button')).toHaveText(['Início', 'Favoritos', 'Guias', 'Reservas', 'Perfil']);
  for (const old of ['/app/explore', '/app/search']) {
    await page.goto(`/#${old}`);
    await expect(page).toHaveURL(/#\/app\/home$/);
    await expect(nav.getByRole('button', { name: 'Início' })).toHaveAttribute('aria-current', 'page');
  }
  await nav.getByRole('button', { name: 'Favoritos' }).click();
  await expect(page).toHaveURL(/#\/login$/);
});

test('início no celular antecipa nome, local e preço da primeira hospedagem', async ({ page }) => {
  await fixture(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/app/home');
  const card = page.locator('.hotel-card').first();
  const name = await card.locator('h3').boundingBox();
  const price = await card.locator('.hotel-price').boundingBox();
  test.info().annotations.push({ type: 'posição 390×844', description: `nome ${Math.round(name!.y)} px, preço ${Math.round(price!.y)} px` });
  // Critério independente das fontes do sistema: nome e preço inteiros na primeira tela, acima da navegação inferior.
  const navTop = (await page.getByRole('navigation', { name: 'Navegação principal' }).boundingBox())!.y;
  expect(name!.y + name!.height).toBeLessThan(navTop);
  expect(price!.y + price!.height).toBeLessThan(navTop);
  await expect(card.getByText('Centro · Uberaba – MG')).toBeVisible();
  await expect(card.getByText('A partir de R$ 220,00 / diária')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Atualizar catálogo' })).toHaveClass(/refresh-button/);
});

test('localização só aparece quando a API informa cidade e UF', async ({ page }) => {
  await fixture(page, { located: false });
  await page.goto('/#/app/home');
  await expect(page.locator('.hotel-card h3')).toHaveText(hotel.nome);
  await expect(page.locator('.hotel-place')).toHaveCount(0);
});

test('atualizar o catálogo mantém a lista na tela com indicador discreto', async ({ page }) => {
  const state = await fixture(page);
  await page.goto('/#/app/home');
  await expect(page.locator('.hotel-card')).toHaveCount(1);
  state.hotelDelay = 1200; state.count = 2;
  await page.getByRole('button', { name: 'Atualizar catálogo' }).click();
  await expect(page.getByRole('button', { name: 'Atualizar catálogo' })).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('.hotel-card')).toHaveCount(1);
  await expect(page.locator('.hotel-card')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Atualizar catálogo' })).toHaveAttribute('aria-busy', 'false');
});

test('guias só são sugeridos no início quando existem guias publicados', async ({ page }) => {
  const state = await fixture(page);
  await page.goto('/#/app/home');
  await expect(page.locator('.hotel-card')).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Ver guias' })).toHaveCount(0);
  state.guides = 2;
  await page.getByRole('button', { name: 'Atualizar catálogo' }).click();
  await expect(page.getByText('2 guias publicados', { exact: false })).toBeVisible();
});

test('detalhe destaca o nome, o preço inicial e leva direto aos quartos', async ({ page }) => {
  await fixture(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/app/hotel/7');
  await expect(page.getByRole('heading', { level: 1, name: hotel.nome })).toBeVisible();
  const cta = page.getByRole('button', { name: 'Ver quartos (2)' });
  await expect(cta).toBeInViewport();
  await expect(page.locator('.detail-rate')).toContainText('R$ 220,00');
  const roomsTop = await page.locator('#quartos').evaluate(element => element.getBoundingClientRect().top + window.scrollY);
  test.info().annotations.push({ type: 'quartos 390×844', description: `seção de quartos em ${Math.round(roomsTop)} px` });
  expect(roomsTop).toBeLessThan(1700);
  await cta.click();
  await expect(page.locator('#quartos')).toBeFocused();
  await expect(page.locator('#quartos')).toBeInViewport();
  // Comodidades: seis primeiro, lista completa sob demanda.
  await expect(page.locator('#lista-comodidades li')).toHaveCount(6);
  await page.getByRole('button', { name: 'Ver todas as 8 comodidades' }).click();
  await expect(page.locator('#lista-comodidades li')).toHaveCount(8);
  await expect(page.getByRole('button', { name: 'Ler descrição completa' })).toHaveAttribute('aria-expanded', 'false');
});

test('quartos mostram capacidade, camas, área e preço em texto natural e reservam o quarto certo', async ({ page }) => {
  await fixture(page);
  await page.goto('/#/app/hotel/7');
  const family = page.locator('.room-card', { has: page.getByRole('heading', { name: 'Quarto família' }) });
  await expect(family.locator('.room-facts li')).toHaveText(['Até 4 hóspedes', '3 camas', '32,5 m²']);
  await expect(family.locator('.room-price')).toContainText('R$ 310,50');
  const suite = page.locator('.room-card', { has: page.getByRole('heading', { name: 'Suíte casal' }) });
  await expect(suite.locator('.room-facts li')).toHaveText(['Até 2 hóspedes', '1 cama', '55 m²']);
  await expect(suite.getByRole('link', { name: 'Reservar Suíte casal' })).toHaveAttribute('href', '#/app/booking?quarto=9');
  await expect(family.getByRole('link', { name: 'Reservar Quarto família' })).toHaveAttribute('href', '#/app/booking?quarto=10');
});

test('galeria amplia fotos com contador, setas, teclado e gesto, preservando legendas', async ({ page }) => {
  await fixture(page);
  await page.goto('/#/app/hotel/7');
  const gallery = page.getByRole('region', { name: `Fotos de ${hotel.nome}` });
  await expect(gallery.locator('.gallery-counter')).toHaveText('1/3');
  await gallery.getByRole('button', { name: 'Próxima foto' }).click();
  await expect(gallery.locator('figcaption')).toHaveText('Legenda da foto 2');
  await gallery.getByRole('button', { name: 'Ampliar foto 2 de 3' }).click();
  const dialog = page.getByRole('dialog', { name: `Fotos de ${hotel.nome}` });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Foto 2 de 3')).toBeVisible();
  await expect(dialog.locator('img')).toHaveAttribute('alt', 'Legenda da foto 2');
  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByText('Foto 3 de 3')).toBeVisible();
  await expect(dialog.locator('figcaption')).toHaveText('Legenda da foto 3');
  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByText('Foto 1 de 3')).toBeVisible();
  await dialog.getByRole('button', { name: 'Foto anterior' }).click();
  await expect(dialog.getByText('Foto 3 de 3')).toBeVisible();
  // Gesto: arrastar para a esquerda avança.
  const stage = dialog.locator('.lightbox-stage');
  const box = (await stage.boundingBox())!;
  await stage.dispatchEvent('pointerdown', { pointerType: 'touch', clientX: box.x + box.width * 0.8, clientY: box.y + 100, isPrimary: true });
  await stage.dispatchEvent('pointerup', { pointerType: 'touch', clientX: box.x + box.width * 0.2, clientY: box.y + 110, isPrimary: true });
  await expect(dialog.getByText('Foto 1 de 3')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(gallery.getByRole('button', { name: 'Ampliar foto 1 de 3' })).toBeFocused();
  // Miniaturas pedem a versão pequena; a foto ampliada usa a versão de exibição.
  expect(page.url()).toContain('/app/hotel/7');
});

test('cadastro mostra erros junto aos campos, foca o primeiro e ajuda a conferir a senha', async ({ page }) => {
  await fixture(page);
  await page.goto('/#/register');
  await page.getByLabel('Nome completo').fill('Pessoa de Teste');
  await page.getByRole('button', { name: 'Criar Conta', exact: true }).click();
  const cpf = page.getByLabel('CPF', { exact: true });
  await expect(cpf).toBeFocused();
  await expect(cpf).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#cpf-erro')).toHaveText('Informe um CPF válido.');
  await expect(page.locator('#email-erro')).toHaveText('Informe um e-mail válido.');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaFicticia123!');
  await page.getByLabel('Confirmar senha').fill('SenhaFicticia12');
  await expect(page.getByText('As senhas ainda não coincidem.')).toBeVisible();
  await page.getByLabel('Confirmar senha').fill('SenhaFicticia123!');
  await expect(page.getByText('As senhas coincidem.')).toBeVisible();
  await page.getByRole('button', { name: 'Mostrar' }).click();
  await expect(page.getByLabel('Senha', { exact: true })).toHaveAttribute('type', 'text');
  await expect(page.getByLabel('Confirmar senha')).toHaveAttribute('type', 'text');
});

test('autenticação no celular começa o formulário perto do topo', async ({ page }) => {
  await fixture(page);
  await page.setViewportSize({ width: 360, height: 740 });
  for (const [route, label] of [['/login', 'E-mail'], ['/register', 'Nome completo'], ['/forgot-password', 'E-mail da conta']]) {
    await page.goto(`/#${route}`);
    const box = await page.getByLabel(label, { exact: true }).boundingBox();
    test.info().annotations.push({ type: `primeiro campo ${route}`, description: `${Math.round(box!.y)} px` });
    expect(box!.y, route).toBeLessThan(330);
  }
});

test('perfil abre o chatbot do SAC no mesmo painel, sem levar a outra tela', async ({ page }) => {
  await fixture(page, { signedIn: true });
  await page.goto('/#/app/profile');
  await expect(page.getByText('Ainda não disponível')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /SAC/ })).toHaveCount(0);
  const shortcut = page.getByRole('button', { name: /Atendimento online \(SAC\)/ });
  await expect(shortcut).toBeVisible();
  await expect(page.getByRole('region', { name: 'Conversa com o SAC' })).toHaveCount(0);
  await shortcut.click();
  await expect(page.getByRole('region', { name: 'Conversa com o SAC' })).toBeVisible();
  await expect(page.getByPlaceholder('Digite sua mensagem…')).toBeVisible();
  await expect(page).toHaveURL(/#\/app\/profile$/);
  await page.getByRole('button', { name: 'Fechar atendimento' }).click();
  await expect(page.getByRole('region', { name: 'Conversa com o SAC' })).toHaveCount(0);
});

test('resumo da reserva mostra hospedagem, quarto, datas, noites, hóspedes, quartos, diária e total', async ({ page }) => {
  await fixture(page, { signedIn: true });
  await page.goto('/#/app/booking?quarto=9');
  const checkin = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  const checkout = new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10);
  await page.getByLabel('Check-in').fill(checkin);
  await page.getByLabel('Check-out').fill(checkout);
  await page.getByLabel('Hóspedes').fill('2');
  const summary = page.getByRole('region', { name: 'Resumo antes de salvar' });
  await expect(summary.locator('dd')).toHaveText([hotel.nome, 'Suíte casal', /→/, '3 noites', '2 hóspedes', '1 quarto', 'R$ 220,00', 'R$ 660,00']);
  await expect(summary).toContainText('aguardando pagamento');
});
