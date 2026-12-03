import { test, expect, type Page } from '@playwright/test';

// Passeio com guia, com a API simulada: nenhuma requisição sai do navegador para serviços reais.
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const brDate = (iso: string) => iso.split('-').reverse().join('/');
const hireable = { id_guia: '21', nome: 'Ana Trilhas', especialidade: 'Ecoturismo', area_atuacao: 'Serra', descricao: 'Guia credenciada.', servicos_oferecidos: null,
  valor_diaria: '180.50', status: 'ATIVO', status_aprovacao: 'APROVADO', contratavel: true };
const external = { ...hireable, id_guia: '22', nome: 'Guia Externo', contratavel: false };

type Call = { path: string; method: string; body: any; key?: string };
async function fixture(page: Page, { role = 'CLIENTE', session = true, payments = true } = {}) {
  const user = { id_usuario: role === 'GUIA' ? '8' : '5', nome: 'Pessoa de teste', email: 'teste@example.test', telefone: null, data_nascimento: null, tipo_usuario: role, status: 'ATIVO' };
  const state = {
    calls: [] as Call[],
    reservations: [] as any[],
    bookings: [{ id_contratacao: '40', id_reserva: '90', data_servico: day(5), horario_inicio: '09:00:00', horario_fim: '12:00:00', valor: '180.50', pessoas: 2,
      observacoes: 'Trilha leve', solicitado_em: '2026-12-03 10:00:00', situacao: 'AGUARDANDO_ACEITE', cliente: { nome: 'Maria' } }] as any[],
  };
  if (session) await page.addInitScript(() => sessionStorage.setItem('hospedja.session', 'fixture-session-not-real'));
  await page.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.hostname === 'www.mercadopago.com.br') return route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Checkout de teste simulado</h1>' });
    if (url.origin !== `http://127.0.0.1:${process.env.PLAYWRIGHT_PORT || 4173}`) return route.abort();
    if (!url.pathname.startsWith('/api/v1/')) return route.continue();
    const path = url.pathname.replace('/api/v1', ''), method = req.method();
    const body = method === 'GET' ? null : req.postDataJSON();
    state.calls.push({ path, method, body, key: req.headers()['idempotency-key'] });
    const respond = (data: unknown, status = 200) => route.fulfill({ status, json: { data } });
    if (path === '/usuarios/me') return session ? respond(user) : route.fulfill({ status: 401, json: { error: { code: 'TOKEN_AUSENTE', message: 'Entre' } } });
    if (path === '/hoteis' || path === '/quartos' || path === '/favoritos') return respond([]);
    if (path === '/guias') return respond([hireable, external]);
    if (path === '/guias/me') return respond({ id_guia: '21', dados: { nome: 'Ana Trilhas' }, fotos: [], estado: 'APROVADA', status_aprovacao: 'APROVADO', versao: 1 });
    if (/\/fotos$/.test(path)) return respond({ items: [] });
    if (path === '/pagamentos/configuracao') return respond({ habilitado: payments, provedor: 'MERCADO_PAGO', modo_teste: true });
    if (path === '/passeios' && method === 'POST') {
      const created = { id_reserva: '90', codigo_confirmacao: 'HJ-PASSEIO', status_codigo: 'PENDENTE', checkin: body.data_servico, checkout: body.data_servico,
        quantidade_hospedes: body.quantidade_pessoas, valor_total: '180.50', taxas: '0.00', observacoes: body.observacoes,
        passeio: { id_contratacao: '40', id_guia: '21', guia_nome: 'Ana Trilhas', data_servico: body.data_servico, horario_inicio: body.horario_inicio ?? null,
          horario_fim: body.horario_fim ?? null, valor: '180.50', status: 'PENDENTE', situacao: 'AGUARDANDO_ACEITE', contato_guia: null } };
      state.reservations.unshift(created);
      return respond(created, 201);
    }
    if (path === '/reservas' && method === 'GET') return respond(state.reservations);
    if (path === '/reservas/90/checkout' && method === 'POST') return respond({ id_reserva: '90', id_pagamento: '77', checkout_url: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=passeio' });
    if (path === '/guias/me/contratacoes' && method === 'GET') return respond(state.bookings);
    const action = /^\/guias\/me\/contratacoes\/(\d+)\/(aceitar|recusar|liberar)$/.exec(path);
    if (action && method === 'POST') {
      const next = { aceitar: 'AGUARDANDO_PAGAMENTO', recusar: 'CANCELADA', liberar: 'CANCELADA' }[action[2] as 'aceitar'];
      state.bookings = state.bookings.map(item => (item.id_contratacao === action[1] ? { ...item, situacao: next } : item));
      return respond(state.bookings.find(item => item.id_contratacao === action[1]));
    }
    return route.fulfill({ status: 404, json: { error: { code: 'ROTA_NAO_ENCONTRADA', message: 'Endpoint não encontrado' } } });
  });
  return state;
}

test('visitante vê o convite para entrar; guia não contratável mostra aviso', async ({ page }) => {
  await fixture(page, { session: false });
  await page.goto('/#/app/guide/21');
  await expect(page.getByRole('heading', { name: 'Solicitar passeio' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Entrar para solicitar' })).toBeVisible();
  await expect(page.getByText('A contratação de guias ainda não está disponível')).toHaveCount(0);
  await page.goto('/#/app/guide/22');
  await expect(page.getByText('Este guia ainda não recebe solicitações de passeio pelo HospedJá.')).toBeVisible();
});

test('cliente solicita passeio sem enviar preço, com Idempotency-Key, e acompanha em Minhas reservas', async ({ page }) => {
  const state = await fixture(page);
  await page.goto('/#/app/guide/21');
  await page.getByLabel('Data do passeio').fill(day(5));
  await page.getByLabel('Pessoas').fill('3');
  await page.getByLabel('Início (opcional)').fill('09:00');
  await page.getByLabel('Fim (opcional)').fill('12:00');
  await page.getByLabel('Mensagem ao guia (opcional)').fill('Trilha leve');
  await expect(page.getByText('09:00 às 12:00')).toBeVisible();
  await page.getByRole('button', { name: 'Solicitar passeio' }).click();
  await expect(page.getByRole('heading', { name: 'Solicitação enviada' })).toBeVisible();
  const sent = state.calls.find(call => call.path === '/passeios');
  expect(sent?.body).toEqual({ id_guia: '21', data_servico: day(5), quantidade_pessoas: 3, horario_inicio: '09:00', horario_fim: '12:00', observacoes: 'Trilha leve' });
  expect(sent?.key).toMatch(/^[0-9a-f-]{36}$/);
  await page.getByRole('button', { name: 'Ver minhas reservas' }).click();
  const card = page.getByRole('article', { name: 'Passeio #90' });
  await expect(card.getByText('Aguardando aceite do guia')).toBeVisible();
  await expect(card.getByRole('button', { name: /Pagar passeio/ })).toHaveCount(0);
});

test('fim antes do início é recusado no navegador', async ({ page }) => {
  const state = await fixture(page);
  await page.goto('/#/app/guide/21');
  await page.getByLabel('Data do passeio').fill(day(5));
  await page.getByLabel('Início (opcional)').fill('12:00');
  await page.getByLabel('Fim (opcional)').fill('09:00');
  await page.getByRole('button', { name: 'Solicitar passeio' }).click();
  await expect(page.getByText('O horário de fim precisa ser depois do início.')).toBeVisible();
  expect(state.calls.some(call => call.path === '/passeios')).toBe(false);
});

test('passeio aceito mostra o pagamento; reserva de hotel oferece contratar guia para a estadia', async ({ page }) => {
  const state = await fixture(page);
  state.reservations = [
    { id_reserva: '90', codigo_confirmacao: 'HJ-PASSEIO', status_codigo: 'PENDENTE', checkin: day(5), checkout: day(6), quantidade_hospedes: 2, valor_total: '180.50', taxas: '0.00', observacoes: null,
      passeio: { id_contratacao: '40', id_guia: '21', guia_nome: 'Ana Trilhas', data_servico: day(5), horario_inicio: null, horario_fim: null, valor: '180.50', status: 'CONFIRMADA', situacao: 'AGUARDANDO_PAGAMENTO', contato_guia: null } },
    { id_reserva: '12', codigo_confirmacao: 'HJ-HOTEL', status_codigo: 'PENDENTE', checkin: day(4), checkout: day(8), quantidade_hospedes: 2, valor_total: '880.00', taxas: '0.00', observacoes: null }
  ];
  await page.goto('/#/app/reservations');
  const tour = page.getByRole('article', { name: 'Passeio #90' });
  await expect(tour.getByText('Aceito: pague para confirmar')).toBeVisible();
  await tour.getByRole('button', { name: 'Pagar passeio com Mercado Pago' }).click();
  await expect(page.getByRole('heading', { name: 'Checkout de teste simulado' })).toBeVisible();
  await page.goto('/#/app/reservations');
  await page.getByRole('link', { name: 'Contratar guia para esta estadia' }).click();
  await expect(page).toHaveURL(new RegExp(`guides\\?de=${day(4)}&ate=${day(8)}$`));
  await expect(page.getByText('Escolha um guia para um passeio durante a sua estadia.')).toBeVisible();
  await page.getByRole('link', { name: /Ana Trilhas/ }).click();
  await expect(page.getByText(`Sua estadia: ${brDate(day(4))}`)).toBeVisible();
  await expect(page.getByLabel('Data do passeio')).toHaveValue(day(4));
});

test('guia vê só o primeiro nome antes do pagamento e aceita com confirmação', async ({ page }) => {
  const state = await fixture(page, { role: 'GUIA' });
  await page.goto('/#/guia/contratacoes');
  const item = page.getByRole('article', { name: 'Contratação 40' });
  await expect(item.getByText('Nova solicitação')).toBeVisible();
  await expect(item.getByText('Maria', { exact: false })).toBeVisible();
  await expect(item.getByText(/Contato:/)).toHaveCount(0);
  await item.getByRole('button', { name: 'Aceitar' }).click();
  await page.getByRole('button', { name: 'Aceitar passeio' }).click();
  await expect(page.getByText('Passeio aceito. O cliente já pode pagar.')).toBeVisible();
  expect(state.calls.some(call => call.path === '/guias/me/contratacoes/40/aceitar' && call.method === 'POST')).toBe(true);
  await expect(item.getByText('Aceito · aguardando pagamento')).toBeVisible();
  await expect(item.getByRole('button', { name: 'Liberar data' })).toBeVisible();
});
