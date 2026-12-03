import { test, expect, type Page } from '@playwright/test';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jH0cAAAAASUVORK5CYII=', 'base64');
const hotel = { id_hotel: '7', nome: 'Uma hospedagem com nome longo para conferir a leitura no celular', categoria: 'HOTEL', descricao: 'Um lugar para descansar e conhecer a região.', status: 'ATIVO', versao: 1 };

async function fixture(page: Page, { signedIn = false, photos = false } = {}) {
  const state = { count: 1, role: 'ADMIN' };
  if (signedIn) await page.addInitScript(() => sessionStorage.setItem('hospedja.session', 'design-test-session'));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== `http://127.0.0.1:${process.env.PLAYWRIGHT_PORT || 4173}`) return route.abort();
    if (!url.pathname.startsWith('/api/v1/')) return route.continue();
    const path = url.pathname.replace('/api/v1', '');
    const respond = (data: unknown) => route.fulfill({ json: { data } });
    if (path === '/hoteis/cidades') return respond({items:[{chave:'uberaba|MG',cidade:'Uberaba',uf:'MG',hoteis:state.count}],total:1,limit:24,offset:0,hasMore:false});
    if (path === '/usuarios/me') return respond({ id_usuario: '5', nome: 'Pessoa de demonstração', email: 'demo@example.test', tipo_usuario: state.role, status: 'ATIVO' });
    if (path === '/hoteis') return respond(Array.from({ length: state.count }, (_, index) => ({ ...hotel, id_hotel: String(7 + index) })));
    const room = { id_tipo_quarto: '9', id_hotel: '7', nome: 'Quarto de demonstração', tipo: 'CASAL', valor_diaria: '220.00', capacidade: 2, quantidade_disponivel: 1 };
    if (path === '/quartos') return respond([room]);
    if (path === '/quartos/9') return respond(room);
    if (path === '/hoteis/7') return respond(hotel);
    if (path === '/pagamentos/config') return respond({ habilitado: false, provedor: 'MERCADO_PAGO', modo_teste: true });
    if (path.startsWith('/media/')) return route.fulfill({ contentType: 'image/png', body: png });
    if (path.endsWith('/fotos')) return respond({ items: photos ? [
      { id: '1', principal: true, ordem: 0, legenda: 'Primeira foto da hospedagem', url_leitura: '/api/v1/media/1', thumbnail_url: '/api/v1/media/1' },
      { id: '2', principal: false, ordem: 1, legenda: 'Segunda foto da hospedagem', url_leitura: '/api/v1/media/2', thumbnail_url: '/api/v1/media/2' },
    ] : [] });
    if (['/admin/cadastros', '/solicitacoes-hospedagem', '/minhas-hospedagens'].includes(path)) return respond({ items: [], hasMore: false });
    return respond([]);
  });
  return state;
}

test('web abre no catálogo sem introdução, preserva filtros e trata quantidades diferentes', async ({ page }) => {
  const state = await fixture(page);
  await page.goto('/');
  await expect(page).toHaveURL(/#\/app\/home$/);
  await page.getByRole('link',{name:'Ver hospedagens em Uberaba, MG'}).click();
  await expect(page.getByRole('heading', { name: hotel.nome })).toBeVisible();
  await expect(page.getByText('1 opção para conhecer', { exact: true })).toBeVisible();
  // A busca por destino tem fluxo próprio em search.spec; aqui a categoria preserva o filtro do catálogo.
  await page.getByRole('button', { name: 'Hotéis', exact: true }).click();
  await expect(page.getByRole('heading', { name: hotel.nome })).toBeVisible();
  await page.getByRole('button', { name: 'Pousadas', exact: true }).click();
  await page.getByRole('button', { name: 'Limpar filtros', exact: true }).click();
  await expect(page.getByRole('heading', { name: hotel.nome })).toBeVisible();
  for (const count of [0, 2, 6]) {
    state.count = count;
    await page.getByRole('button', { name: 'Atualizar catálogo' }).click();
    await expect(page.locator('.hotel-card')).toHaveCount(count);
    if (!count) await expect(page.getByText('Ainda não há hospedagens cadastradas disponíveis.', { exact: false })).toBeVisible();
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const pricesInsideCards = await page.locator('.hotel-card').evaluateAll(cards => cards.every(card => {
        const price = card.querySelector('.hotel-price')!.getBoundingClientRect();
        return price.bottom <= card.getBoundingClientRect().bottom + 1;
      }));
      expect(pricesInsideCards, `Preços dentro dos cartões: ${count} itens em ${width}px`).toBe(true);
    }
  }
});

test('galeria troca a foto principal por teclado e mantém a legenda correspondente', async ({ page }) => {
  await fixture(page, { photos: true });
  await page.goto('/#/app/hotel/7');
  const gallery = page.getByRole('region', { name: `Fotos de ${hotel.nome}` });
  await expect(gallery.locator('.gallery-main img')).toHaveAttribute('alt', 'Primeira foto da hospedagem');
  const second = gallery.getByRole('button', { name: `Ver foto 2 de ${hotel.nome}` });
  await second.focus();
  await page.keyboard.press('Enter');
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await expect(gallery.locator('figcaption')).toHaveText('Segunda foto da hospedagem');
  await expect(gallery.locator('.gallery-main img')).toHaveAttribute('alt', 'Segunda foto da hospedagem');
});

test('telas principais mantêm largura e ações acessíveis do celular ao desktop', async ({ page }) => {
  await fixture(page, { signedIn: true });
  const routes = [
    ['/app/home', 'Escolha seu destino'], ['/app/hotel/7', hotel.nome],
    ['/app/profile', 'Pessoa de demonstração'], ['/hotel/cadastrar', 'Cadastrar minha hospedagem'],
    ['/register', 'Novas viagens. Boas histórias.'], ['/register/guia', 'Seu próximo encontro com o mundo.'],
    ['/forgot-password', 'Recuperar senha'], ['/app/booking?quarto=9', 'Reservar quarto'],
  ];
  for (const width of [360, 390, 720, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [route, title] of routes) {
      await page.goto(`/#${route}`);
      await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${route} em ${width}px`).toBe(true);
    }
  }
});

test('etapas do cadastro cabem em uma linha no celular e perfil respeita cada papel', async ({ page }) => {
  const state = await fixture(page, { signedIn: true });
  await page.goto('/#/hotel/cadastrar');
  const progress = page.getByRole('navigation', { name: 'Etapas do cadastro' });
  await expect(progress.getByText('Etapa 1 de 5')).toBeVisible();
  const buttons = progress.getByRole('button');
  const boxes = await buttons.evaluateAll(elements => elements.map(element => element.getBoundingClientRect().top));
  expect(new Set(boxes).size).toBe(1);
  await expect(buttons.nth(1)).toBeDisabled();
  await page.getByLabel('Nome da hospedagem').fill('Rascunho ainda não salvo');
  for (const role of ['CLIENTE', 'GUIA', 'GESTOR_HOSPEDAGEM', 'ADMIN']) {
    state.role = role;
    await page.goto('/#/app/profile');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Pessoa de demonstração' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Administração de cadastros/ })).toHaveCount(role === 'ADMIN' ? 1 : 0);
    await expect(page.getByRole('link', { name: /Área do guia/ })).toHaveCount(role === 'GUIA' ? 1 : 0);
  }
});
