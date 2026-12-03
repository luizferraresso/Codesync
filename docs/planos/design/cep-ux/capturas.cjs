// Capturas e medidas das telas com dados SIMULADOS no navegador (nenhuma chamada à AWS ou ao ViaCEP real).
// Uso: node docs/planos/design/cep-ux/capturas.cjs <baseURL> <pasta-de-saida> [antes|depois]
// Requer o build web servido (vite preview) e o Chrome em PLAYWRIGHT_EXECUTABLE_PATH.
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require(path.resolve(__dirname, '../../../../frontend/node_modules/@playwright/test'));

const [baseURL, output, label = 'depois'] = process.argv.slice(2);
if (!baseURL || !output) { console.error('Uso: capturas.cjs <baseURL> <saida> [antes|depois]'); process.exit(2); }
fs.mkdirSync(output, { recursive: true });

const amenities = ['Wi-Fi', 'Café da manhã', 'Piscina', 'Estacionamento', 'Academia', 'Recepção 24 horas', 'Ar-condicionado', 'Lavanderia', 'Jardim', 'Sala de jogos'];
const description = 'Pousada de demonstração usada só no navegador de teste. Quartos amplos, café da manhã regional e área verde para descansar entre um passeio e outro. '.repeat(3).trim();
const hotels = [
  { id_hotel: '7', nome: 'Pousada Vista do Vale', categoria: 'POUSADA', classificacao: 4, descricao: description, comodidades: amenities, checkin_inicio: '14:00:00', checkout_fim: '12:00:00', status: 'ATIVO', versao: 1, localizacao: { bairro: 'Centro', cidade: 'Uberaba', uf: 'MG' } },
  { id_hotel: '8', nome: 'Hotel Jardim das Águas', categoria: 'HOTEL', classificacao: 3, descricao: 'Hotel de demonstração no navegador de teste.', comodidades: ['Wi-Fi'], status: 'ATIVO', versao: 1, localizacao: { bairro: null, cidade: 'Araxá', uf: 'MG' } },
  { id_hotel: '9', nome: 'Hostel Caminho Novo', categoria: 'HOSTEL', descricao: 'Hostel de demonstração no navegador de teste.', comodidades: [], status: 'ATIVO', versao: 1, localizacao: null },
];
const rooms = [
  { id_tipo_quarto: '9', id_hotel: '7', nome: 'Suíte casal', tipo: 'CASAL', descricao: 'Suíte com varanda.', valor_diaria: '220.00', capacidade: 2, quantidade_camas: 1, tamanho_m2: '55.00', quantidade_disponivel: 2, status: 'DISPONIVEL' },
  { id_tipo_quarto: '10', id_hotel: '7', nome: 'Quarto família', tipo: 'FAMILIA', descricao: 'Para até quatro pessoas.', valor_diaria: '310.50', capacidade: 4, quantidade_camas: 3, tamanho_m2: '32.5', quantidade_disponivel: 1, status: 'DISPONIVEL' },
  { id_tipo_quarto: '11', id_hotel: '8', nome: 'Standard', tipo: 'STANDARD', valor_diaria: '180.00', capacidade: 2, quantidade_camas: 2, quantidade_disponivel: 3, status: 'DISPONIVEL' },
];
const colors = [['#6d4bb3', '#e8a33d'], ['#2f6f73', '#9ed1b6'], ['#8a3b54', '#f2c6a0']];
const svg = (n, w = 1600, h = 1000) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${colors[n % 3][0]}"/><stop offset="1" stop-color="${colors[n % 3][1]}"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><text x="50%" y="50%" fill="#fff" font-family="sans-serif" font-size="${w / 22}" text-anchor="middle" dominant-baseline="middle">Imagem de teste ${n + 1}</text></svg>`;
const photos = id => [0, 1, 2].map(n => ({ id: `${id}-${n}`, principal: n === 0, ordem: n, legenda: `Legenda de teste ${n + 1}`, url_leitura: `/api/v1/media/${n}`, thumbnail_url: `/api/v1/media/${n}/thumbnail` }));
const viaCep = { cep: '01001-000', logradouro: 'Praça da Sé', complemento: 'lado ímpar', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP' };

async function mock(page, { signedIn = false } = {}) {
  if (signedIn) await page.addInitScript(() => sessionStorage.setItem('hospedja.session', 'captura-sessao-simulada'));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'viacep.com.br') return route.fulfill({ json: viaCep, headers: { 'Access-Control-Allow-Origin': '*' } });
    if (url.origin !== new URL(baseURL).origin) return route.abort();
    if (!url.pathname.startsWith('/api/v1/')) return route.continue();
    const p = url.pathname.replace('/api/v1', '');
    const respond = data => route.fulfill({ json: { data } });
    if (p === '/usuarios/me') return respond({ id_usuario: '5', nome: 'Pessoa de teste', email: 'teste@example.test', tipo_usuario: 'CLIENTE', status: 'ATIVO' });
    if (p === '/hoteis') return respond(hotels);
    if (p === '/quartos') return respond(rooms);
    if (p === '/quartos/9') return respond(rooms[0]);
    if (p === '/hoteis/7') return respond(hotels[0]);
    if (p === '/guias') return respond([]);
    if (p === '/favoritos') return respond([]);
    if (p === '/reservas') return respond([
      { id_reserva: '12', codigo_confirmacao: 'HJ-TESTE-12', status_codigo: 'PENDENTE', checkin: '2026-12-20', checkout: '2026-12-23', quantidade_hospedes: 2, valor_total: '660.00', taxas: '0', observacoes: null, itens: [{ id_tipo_quarto: '9', hotel_nome: hotels[0].nome, quarto_nome: 'Suíte casal', quantidade: 1 }] },
      { id_reserva: '11', codigo_confirmacao: 'HJ-TESTE-11', status_codigo: 'PENDENTE', checkin: '2027-01-10', checkout: '2027-01-12', quantidade_hospedes: 1, valor_total: '0.00', taxas: '0', observacoes: null },
    ]);
    if (p === '/pagamentos/config') return respond({ habilitado: false, provedor: 'MERCADO_PAGO', modo_teste: true });
    if (p.startsWith('/media/')) { const n = Number(p.split('/')[2]) || 0; const thumb = p.endsWith('/thumbnail'); return route.fulfill({ contentType: 'image/svg+xml', body: svg(n, thumb ? 480 : 1600, thumb ? 300 : 1000) }); }
    if (p.endsWith('/fotos')) return respond({ items: p.startsWith('/hoteis/') || p.startsWith('/quartos/9') ? photos(p) : [] });
    if (p === '/solicitacoes-hospedagem/3') return respond({ id: '3', estado: 'RASCUNHO', versao: 2, quartos: [], hotel: { id_hotel: '7', dados: { nome: 'Pousada Vista do Vale' }, endereco: {}, fotos: [], estado: 'RASCUNHO', versao: 2 } });
    if (['/admin/cadastros', '/solicitacoes-hospedagem', '/minhas-hospedagens'].includes(p)) return respond({ items: [], hasMore: false });
    return respond([]);
  });
}

const top = async (page, selector) => page.locator(selector).first().evaluate(element => Math.round(element.getBoundingClientRect().top + window.scrollY)).catch(() => null);

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined });
  const measures = { versao: label, data: new Date().toISOString(), dados: 'simulados no navegador', medidas: {} };
  const shot = async (page, name) => page.screenshot({ path: path.join(output, `${label}-${name}.png`), fullPage: false });
  for (const [width, height, device] of [[390, 844, 'celular-390'], [360, 740, 'celular-360'], [768, 1024, 'tablet-768'], [1440, 900, 'desktop-1440']]) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await mock(page);
    await page.goto(`${baseURL}/#/app/home`);
    await page.locator('.hotel-card h3').first().waitFor();
    await page.waitForTimeout(600);
    measures.medidas[`${device}:inicio`] = { nomePrimeiroHotel: await top(page, '.hotel-card h3'), precoPrimeiroHotel: await top(page, '.hotel-card .hotel-price'), larguraSemRolagem: await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth) };
    await shot(page, `inicio-${device}`);
    await page.goto(`${baseURL}/#/app/hotel/7`);
    await page.locator('.room-card').first().waitFor();
    await page.waitForTimeout(600);
    measures.medidas[`${device}:detalhe`] = { secaoQuartos: (await top(page, '#quartos')) ?? (await top(page, '.room-grid')), primeiroQuarto: await top(page, '.room-card'), larguraSemRolagem: await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth) };
    await shot(page, `detalhe-${device}`);
    if (label === 'depois' && (device === 'celular-390' || device === 'desktop-1440')) {
      await page.locator('#quartos').scrollIntoViewIfNeeded();
      await shot(page, `quartos-${device}`);
      await page.evaluate(() => scrollTo(0, 0));
      await page.getByRole('button', { name: /^Ampliar foto/ }).click();
      await page.locator('dialog.lightbox img').waitFor();
      await shot(page, `fotos-ampliadas-${device}`);
      await page.keyboard.press('Escape');
    }
    await context.close();
  }
  for (const [width, height, device] of [[390, 844, 'celular-390'], [1440, 900, 'desktop-1440']]) {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    await mock(page, { signedIn: true });
    for (const [route, field, name] of [['/login', '#login-email', 'login'], ['/register', 'input[autocomplete="name"]', 'cadastro']]) {
      await page.goto(`${baseURL}/#${route}`);
      await page.locator(field).waitFor();
      measures.medidas[`${device}:${name}`] = { primeiroCampo: await top(page, field) };
      await shot(page, `${name}-${device}`);
    }
    if (label === 'depois') {
      await page.goto(`${baseURL}/#/register`);
      await page.getByRole('button', { name: 'Criar Conta', exact: true }).click();
      await page.waitForTimeout(200);
      await shot(page, `cadastro-erros-${device}`);
    }
    await page.goto(`${baseURL}/#/hotel/solicitacoes/3`);
    await page.getByRole('button', { name: '2. Endereço' }).click();
    await page.getByRole('heading', { name: 'Endereço comercial' }).waitFor();
    if (label === 'depois') {
      await page.getByLabel('CEP', { exact: true }).fill('01001-000');
      await page.getByText('Endereço encontrado.', { exact: false }).waitFor();
      await page.getByLabel('Número', { exact: true }).focus();
    }
    await shot(page, `endereco-${device}`);
    if (label === 'depois') {
      await page.goto(`${baseURL}/#/app/booking?quarto=9`);
      await page.getByLabel('Check-in').fill('2026-12-20');
      await page.getByLabel('Check-out').fill('2026-12-23');
      await page.getByLabel('Hóspedes').fill('2');
      await page.locator('.booking-summary').scrollIntoViewIfNeeded();
      await shot(page, `reserva-resumo-${device}`);
      await page.goto(`${baseURL}/#/app/reservations`);
      await page.getByText('Reserva #12').waitFor();
      await shot(page, `reservas-${device}`);
      await page.goto(`${baseURL}/#/app/profile`);
      await page.getByText('Atendimento online (SAC)').scrollIntoViewIfNeeded();
      await shot(page, `perfil-ajuda-${device}`);
    }
    await context.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(output, `medidas-${label}.json`), JSON.stringify(measures, null, 2) + '\n');
  console.log(JSON.stringify(measures.medidas, null, 1));
})().catch(error => { console.error(error); process.exit(1); });
