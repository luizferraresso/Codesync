import { test, expect, type Page } from '@playwright/test';

const user = { id_usuario: '5', nome: 'Cliente de Teste', email: 'cliente@example.test', telefone: '(11) 99999-0000', data_nascimento: '1990-05-15', tipo_usuario: 'CLIENTE', status: 'ATIVO' };
const hotel = { id_hotel: '7', nome: 'Hotel de integração', categoria: 'HOTEL', classificacao: 4, descricao: 'Hospedagem retornada pelo serviço.', comodidades: ['Wi-Fi', 'Piscina'], status: 'ATIVO', localizacao:{cidade:'Uberaba',uf:'MG',bairro:null} };
const room = { id_tipo_quarto: '9', id_hotel: '7', nome: 'Quarto duplo', tipo: 'CASAL', capacidade: 2, valor_diaria: '220.00', status: 'DISPONIVEL', quantidade_disponivel: 1, tamanho_m2: 20, quantidade_camas: 1 };
let profile = { ...user };
let reservations: Record<string, unknown>[] = [];
let failLogin = false;
let duplicate = false;
let expired = false;
let offlineCatalog = false;
let favorites: string[] = [];
let failFavorite = false;
let guides: Record<string, unknown>[] = [];
let lastRegistration: Record<string, unknown> | null;
let lastProfile: Record<string, unknown> | null;
let lastDraft: Record<string, unknown> | null;
let paymentsEnabled = false;
let checkoutKeys: string[] = [];
let paymentStatus = 'APROVADO';

test.beforeEach(async ({ page }) => {
  profile = { ...user }; reservations = []; failLogin = false; duplicate = false; expired = false; offlineCatalog = false; favorites = []; failFavorite = false;
  lastRegistration = null; lastProfile = null; lastDraft = null;
  paymentsEnabled = false; checkoutKeys = []; paymentStatus = 'APROVADO';
  guides = [];
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    // Checkout Pro simulado: nenhuma navegação sai para o Mercado Pago real.
    if (url.hostname === 'www.mercadopago.com.br') return route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Checkout de teste simulado</h1>' });
    if (url.origin !== `http://127.0.0.1:${process.env.PLAYWRIGHT_PORT || 4173}`) return route.abort();
    if (!url.pathname.startsWith('/api/v1/')) return route.continue();
    const body = route.request().postDataJSON();
    const path = url.pathname.replace('/api/v1', '');
    const method = route.request().method();
    const respond = (data: unknown, status = 200) => route.fulfill({ status, json: { data } });
    const error = (status: number, code: string, message: string) => route.fulfill({ status, json: { error: { code, message } } });
    if (path === '/auth/login') return failLogin ? error(401, 'CREDENCIAIS_INVALIDAS', 'Credenciais inválidas') : respond({ mfaRequired: true, challenge: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', expiresIn: 300 });
    if (path === '/auth/verify-2fa') return body.challenge === 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' && body.code === '123456' ? respond({ user: profile, token: 'token-ficticio-somente-teste' }) : error(401, 'MFA_INVALIDO', 'Código incorreto, já utilizado ou expirado.');
    if (path === '/auth/register') {
      lastRegistration = body;
      return duplicate ? error(409, 'CPF_CADASTRADO', 'CPF já cadastrado') : respond(profile, 201);
    }
    if (path === '/auth/password') {
      if (body.atual !== 'SenhaFicticia123!') return error(401, 'SENHA_ATUAL_INVALIDA', 'Senha atual inválida');
      return route.fulfill({ status: 204 });
    }
    if (expired && route.request().headers().authorization) return error(401, 'TOKEN_INVALIDO', 'Token expirado');
    if (path === '/usuarios/me') {
      if (method === 'PATCH') { lastProfile = body; profile = { ...profile, ...body }; }
      return respond(profile);
    }
    if (path === '/hoteis') return offlineCatalog ? error(503, 'INDISPONIVEL', 'Serviço indisponível') : respond([hotel]);
    if (path === '/hoteis/cidades') return offlineCatalog ? error(503, 'INDISPONIVEL', 'Serviço indisponível') : respond({items:[{chave:'uberaba|MG',cidade:'Uberaba',uf:'MG',hoteis:1}],total:1,limit:24,offset:0,hasMore:false});
    if (path === '/quartos') return respond([room]);
    if (path === '/guias') return respond(guides);
    if (path === '/favoritos' && method === 'GET') return respond(favorites.map(id_hotel => ({ id_hotel, data_adicao: '2026-12-02T10:00:00.000Z' })));
    const favorite = /^\/favoritos\/(\d+)$/.exec(path);
    if (favorite) {
      if (failFavorite) return error(503, 'INDISPONIVEL', 'Serviço indisponível');
      const id = favorite[1];
      favorites = method === 'PUT' ? [...new Set([id, ...favorites])] : favorites.filter(item => item !== id);
      return respond({ id_hotel: id, favorito: method === 'PUT' });
    }
    if (path === '/pagamentos/configuracao') return respond({ habilitado: paymentsEnabled, provedor: 'MERCADO_PAGO', modo_teste: true });
    if (path === '/quartos/9') return respond(room);
    if (path === '/hoteis/7') return respond(hotel);
    if (path === '/reservas/12/checkout' && method === 'POST') {
      checkoutKeys.push(route.request().headers()['idempotency-key']);
      return respond({ id_reserva: '12', id_pagamento: '77', checkout_url: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=teste' });
    }
    if (path === '/reservas/12/pagamento') {
      const approved = paymentStatus === 'APROVADO';
      return respond({ id_reserva: '12', status_reserva: approved ? 'CONFIRMADA' : 'PENDENTE', valor_total: '440.00', pagamentos_habilitados: paymentsEnabled,
        consulta: 'ATUALIZADA', pagamento: { id_pagamento: '77', status: paymentStatus, valor: '440.00', metodo: 'CARTAO_CREDITO', data_pagamento: null, criado_em: '2026-12-02 10:00:00' } });
    }
    if (path === '/reservas' && method === 'POST') {
      lastDraft = body;
      // Simula o servidor: o total vem da diária do quarto, nunca do navegador.
      const nights = body.id_tipo_quarto ? Math.round((Date.parse(body.checkout) - Date.parse(body.checkin)) / 86400000) : 0;
      const total = (220 * nights * (body.quantidade_quartos ?? 1)).toFixed(2);
      const item = { ...body, id_reserva: '12', codigo_confirmacao: 'HJ-TESTE', status_codigo: 'PENDENTE', valor_total: body.id_tipo_quarto ? total : '0.00', taxas: '0.00',
        itens: body.id_tipo_quarto ? [{ id_tipo_quarto: '9', quantidade: body.quantidade_quartos ?? 1, valor_diaria: '220.00', valor_total: total, quarto_nome: room.nome, id_hotel: '7', hotel_nome: hotel.nome }] : [] };
      reservations.unshift(item);
      return respond(item, 201);
    }
    if (path === '/reservas' && method === 'GET') return respond(reservations);
    if (path === '/reservas/12' && method === 'GET') return respond({ ...reservations[0], status_codigo: paymentStatus === 'APROVADO' ? 'CONFIRMADA' : 'PENDENTE', hospedagem: null });
    if (path === '/reservas/12' && method === 'DELETE') {
      reservations = reservations.map(r => ({ ...r, status_codigo: 'CANCELADA' }));
      return respond({ status: 'CANCELADA' });
    }
    return error(404, 'ROTA_NAO_ENCONTRADA', 'Endpoint não encontrado');
  });
});

async function completeMfa(page: Page) {
  await expect(page).toHaveURL(/#\/verify-2fa$/);
  expect(await page.evaluate(() => sessionStorage.getItem('hospedja.session'))).toBeNull();
  await page.getByLabel('Código de segurança').fill('123456');
  await page.getByRole('button', { name: 'Verificar e entrar' }).click();
}

async function login(page: Page, destination = '/app/home') {
  await page.goto(`/#${destination}`);
  if (!page.url().includes('/login')) await expect(page.getByLabel('Senha', { exact: true })).toBeVisible();
  await page.getByLabel('E-mail', { exact: true }).fill('cliente@example.test');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await completeMfa(page);
  await expect(page).toHaveURL(new RegExp(`#${destination}$`));
}

test('login local sem segundo fator retorna ao perfil e preserva a sessao', async ({ page }) => {
  await page.route('**/api/v1/auth/login', route => route.fulfill({ json: { data: {
    mfaRequired: false, token: 'token-ficticio-local', user: profile,
  } } }));
  await page.goto('/#/app/profile');
  await page.getByLabel('E-mail', { exact: true }).fill(user.email);
  await page.getByLabel('Senha', { exact: true }).fill('SenhaFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/#\/app\/profile$/);
  expect(await page.evaluate(() => sessionStorage.getItem('hospedja.session'))).toBe('token-ficticio-local');
  await page.reload();
  await expect(page).toHaveURL(/#\/app\/profile$/);
  await expect(page.getByRole('button', { name: /sair/i })).toBeVisible();
});

test('cadastro valida CPF e confirmação e envia somente campos permitidos', async ({ page }) => {
  await page.goto('/#/register');
  await page.getByLabel('Nome completo').fill('Pessoa de Teste');
  await page.getByLabel('CPF', { exact: true }).fill('11111111111');
  await page.getByLabel('Data de nascimento').fill('1995-01-01');
  await page.getByLabel('Telefone com DDD').fill('11999990000');
  await page.getByLabel('E-mail', { exact: true }).fill('nova@example.test');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaFicticia123!');
  await page.getByLabel('Confirmar senha').fill('Diferente123!');
  await page.getByRole('button', { name: 'Criar Conta', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('CPF válido');
  expect(lastRegistration).toBeNull();
  await page.getByLabel('CPF', { exact: true }).fill('52998224725');
  await page.getByRole('button', { name: 'Criar Conta', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('senhas precisam ser iguais');
  await page.getByLabel('Confirmar senha').fill('SenhaFicticia123!');
  duplicate = true;
  await page.getByRole('button', { name: 'Criar Conta', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('CPF já cadastrado');
  duplicate = false;
  await page.getByRole('button', { name: 'Criar Conta', exact: true }).click();
  await expect(page).toHaveURL(/#\/login$/);
  await expect(page.getByRole('status')).toContainText('Conta criada');
  expect(Object.keys(lastRegistration!).sort()).toEqual(['cpf', 'data_nascimento', 'email', 'nome', 'senha', 'telefone']);
  expect(await page.evaluate(() => JSON.stringify({ ...sessionStorage, ...localStorage }))).not.toContain('SenhaFicticia');
});

test('login rejeitado mantém visitante fora e login válido retorna à rota protegida', async ({ page }) => {
  failLogin = true;
  await page.goto('/#/app/reservations');
  await page.getByLabel('E-mail', { exact: true }).fill(user.email);
  await page.getByLabel('Senha', { exact: true }).fill('SenhaIncorreta!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Credenciais inválidas');
  expect(await page.evaluate(() => sessionStorage.getItem('hospedja.session'))).toBeNull();
  failLogin = false;
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await completeMfa(page);
  await expect(page).toHaveURL(/#\/app\/reservations$/);
  await expect(page.getByRole('heading', { name: 'Minhas reservas' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Minhas reservas' })).toBeVisible();
});

test('perfil vem da API e edição preserva CPF e e-mail; logout bloqueia acesso', async ({ page }) => {
  await login(page, '/app/profile');
  await expect(page.getByRole('heading', { name: user.nome })).toBeVisible();
  await page.getByRole('link', { name: /Editar perfil/ }).click();
  await page.getByLabel('Nome completo').fill('Nome atualizado');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('status')).toContainText('atualizado');
  expect(lastProfile).toEqual({ nome: 'Nome atualizado', telefone: user.telefone, data_nascimento: user.data_nascimento });
  await page.getByRole('link', { name: 'Voltar ao perfil' }).click();
  await expect(page.getByRole('heading', { name: 'Nome atualizado' })).toBeVisible();
  await page.getByRole('button', { name: 'Sair da conta' }).click();
  await page.goto('/#/app/profile');
  await expect(page).toHaveURL(/#\/login$/);
});

test('catálogo usa registros do serviço, favoritos e detalhes sem avaliações inventadas', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/#/app/home');
  await page.getByRole('link',{name:'Ver hospedagens em Uberaba, MG'}).click();
  await expect(page.getByRole('heading', { name: hotel.nome })).toBeVisible();
  // Visitante é levado ao login e volta ao catálogo para favoritar.
  await page.getByRole('button', { name: `Adicionar aos favoritos: ${hotel.nome}` }).click();
  await expect(page).toHaveURL(/#\/login$/);
  await page.getByLabel('E-mail', { exact: true }).fill(user.email);
  await page.getByLabel('Senha', { exact: true }).fill('SenhaFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await completeMfa(page);
  await expect(page).toHaveURL(/#\/app\/home\?cidade=Uberaba&uf=MG$/);
  await page.getByRole('button', { name: `Adicionar aos favoritos: ${hotel.nome}` }).click();
  await expect(page.getByRole('button', { name: `Remover dos favoritos: ${hotel.nome}` })).toHaveAttribute('aria-pressed', 'true');
  expect(favorites).toEqual([hotel.id_hotel]);
  await page.getByRole('link', { name: /HOTEL Hotel de integração/ }).click();
  await expect(page.getByRole('heading', { name: hotel.nome })).toBeVisible();
  await expect(page.getByText('Quarto duplo', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Ver detalhes' }).click();
  await expect(page.getByRole('link', { name: 'Reservar este quarto' })).toHaveAttribute('href', '#/app/booking?quarto=9');
  expect(errors).toEqual([]);
});

test('falha de catálogo oferece nova tentativa sem trocar por dados fictícios', async ({ page }) => {
  offlineCatalog = true;
  await page.goto('/#/app/home');
  await expect(page.getByRole('alert')).toContainText('Serviço indisponível');
  await expect(page.getByText('Grand Floripa Beach Resort', { exact: true })).toHaveCount(0);
  offlineCatalog = false;
  await page.getByRole('button', { name: 'Tentar novamente' }).click();
  await page.getByRole('link',{name:'Ver hospedagens em Uberaba, MG'}).click();
  await expect(page.getByRole('heading', { name: hotel.nome })).toBeVisible();
});

test('visitante percorre cidade e quarto e mantém datas e hóspedes após login com MFA',async({page})=>{
  const day=(n:number)=>new Date(Date.now()+n*86400000).toISOString().slice(0,10);
  const period=`checkin=${day(10)}&checkout=${day(12)}&hospedes=2`;
  await page.goto(`/#/app/home?${period}`);
  await page.getByRole('link',{name:'Ver hospedagens em Uberaba, MG'}).click();
  await page.getByRole('link',{name:/HOTEL Hotel de integração/}).click();
  await page.getByRole('link',{name:'Reservar Quarto duplo'}).click();
  await expect(page).toHaveURL(/#\/login$/);
  await page.getByLabel('E-mail',{exact:true}).fill(user.email);
  await page.getByLabel('Senha',{exact:true}).fill('SenhaFicticia123!');
  await page.getByRole('button',{name:'Entrar',exact:true}).click();await completeMfa(page);
  await expect(page).toHaveURL(new RegExp(`#/app/booking\\?quarto=9&${period}$`));
  await expect(page.getByLabel('Check-in',{exact:true})).toHaveValue(day(10));
  await expect(page.getByLabel('Check-out',{exact:true})).toHaveValue(day(12));
  await expect(page.getByLabel('Hóspedes',{exact:true})).toHaveValue('2');
});

test('cria rascunho pendente no serviço e exige confirmação para cancelar', async ({ page }) => {
  await login(page, '/app/reservations');
  await page.getByRole('link', { name: 'Criar rascunho de reserva' }).click();
  const checkin = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  const checkout = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  await page.getByLabel('Check-in').fill(checkin);
  await page.getByLabel('Check-out').fill(checkout);
  await page.getByLabel('Hóspedes').fill('2');
  await page.getByLabel('Observações').fill('Planejamento inicial');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(page.getByRole('heading', { name: 'Rascunho salvo' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Nenhuma hospedagem foi reservada');
  expect(lastDraft).toEqual({ checkin, checkout, quantidade_hospedes: 2, observacoes: 'Planejamento inicial' });
  await page.getByRole('button', { name: 'Ver minhas reservas' }).click();
  await expect(page.getByText('Rascunho', { exact: true })).toBeVisible();
  await expect(page.getByText('Datas salvas, sem quarto escolhido. Nada foi reservado ou cobrado.')).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar reserva', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Manter reserva' }).click();
  await expect(page.getByText('Rascunho', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar reserva', exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar cancelamento' }).click();
  await expect(page.getByText('Cancelada', { exact: true })).toBeVisible();
});

test('token expirado é removido e a rota protegida pede novo login', async ({ page }) => {
  await login(page, '/app/profile');
  expired = true;
  await page.reload();
  await expect(page).toHaveURL(/#\/login$/);
  expect(await page.evaluate(() => sessionStorage.getItem('hospedja.session'))).toBeNull();
});

test('senha atual errada preserva sessão; sucesso exige novo login', async ({ page }) => {
  await login(page, '/app/security');
  await page.getByLabel('Senha atual').fill('Incorreta123!');
  await page.getByLabel('Nova senha', { exact: true }).fill('NovaSenha123!');
  await page.getByLabel('Confirmar nova senha').fill('NovaSenha123!');
  await page.getByRole('button', { name: 'Alterar senha' }).click();
  await expect(page.getByRole('alert')).toContainText('Senha atual inválida');
  await expect(page).toHaveURL(/#\/app\/security$/);
  await page.getByLabel('Senha atual').fill('SenhaFicticia123!');
  await page.getByRole('button', { name: 'Alterar senha' }).click();
  await expect(page).toHaveURL(/#\/login$/);
  await expect(page.getByRole('status')).toContainText('Senha alterada com sucesso');
  expect(await page.evaluate(() => sessionStorage.getItem('hospedja.session'))).toBeNull();
});

test('reserva de quarto mostra o total, abre o checkout simulado e confirma só pela consulta ao servidor', async ({ page }) => {
  paymentsEnabled = true;
  await login(page, '/app/reservations');
  await page.goto('/#/app/hotel/7/room/9');
  await page.getByRole('link', { name: 'Reservar este quarto' }).click();
  await expect(page.getByRole('heading', { name: 'Quarto duplo' })).toBeVisible();
  const checkin = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  const checkout = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  await page.getByLabel('Check-in').fill(checkin);
  await page.getByLabel('Check-out').fill(checkout);
  await page.getByLabel('Hóspedes').fill('3');
  await page.getByRole('button', { name: 'Reservar' }).click();
  await expect(page.getByRole('alert')).toContainText('até 2 hóspedes por unidade');
  await page.getByLabel('Hóspedes').fill('2');
  await expect(page.getByText('Estimativa: 2 noite(s) × 1 quarto(s)')).toContainText('440,00');
  await page.getByRole('button', { name: 'Reservar' }).click();
  await expect(page.getByRole('heading', { name: 'Reserva aguardando pagamento' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('440,00');
  expect(lastDraft).toEqual({ checkin, checkout, quantidade_hospedes: 2, observacoes: null, id_tipo_quarto: '9', quantidade_quartos: 1 });
  expect(Object.keys(lastDraft!)).not.toContain('valor_total');
  await page.getByRole('button', { name: 'Pagar com Mercado Pago' }).click();
  await expect(page.getByRole('heading', { name: 'Checkout de teste simulado' })).toBeVisible();
  expect(checkoutKeys).toHaveLength(1);
  expect(checkoutKeys[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  // Retorno do Mercado Pago: os parâmetros não confirmam nada; a tela consulta o servidor.
  await page.goto('/#/app/payment-status?reserva=12&status=approved');
  await expect(page.getByRole('heading', { name: 'Reserva confirmada!' })).toBeVisible();
  await expect(page.getByText('Pagamento aprovado pelo Mercado Pago')).toBeVisible();
  await expect(page.getByText('R$ 440,00')).toBeVisible();
});

test('pagamento recusado permite nova tentativa', async ({ page }) => {
  paymentsEnabled = true; paymentStatus = 'RECUSADO';
  // Volta do Mercado Pago sem sessão: o login devolve à tela de status da mesma reserva.
  await page.goto('/#/app/payment-status?reserva=12');
  await page.getByLabel('E-mail', { exact: true }).fill('cliente@example.test');
  await page.getByLabel('Senha', { exact: true }).fill('SenhaFicticia123!');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await completeMfa(page);
  await expect(page).toHaveURL(/#\/app\/payment-status\?reserva=12$/);
  await expect(page.getByRole('heading', { name: 'Pagamento recusado' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tentar pagar novamente' })).toBeVisible();
  // Quem pagou depois na mesma página do Mercado Pago pode pedir nova conferência.
  await expect(page.getByRole('button', { name: 'Consultar novamente' })).toBeVisible();
  await expect(page.getByText('Nenhum valor foi cobrado')).toHaveCount(0);
});

test('pagamento desligado: reserva com quarto fica pendente, sem botão de pagar', async ({ page }) => {
  await login(page, '/app/reservations');
  await page.goto('/#/app/booking?quarto=9');
  const checkin = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  const checkout = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
  await page.getByLabel('Check-in').fill(checkin);
  await page.getByLabel('Check-out').fill(checkout);
  await page.getByRole('button', { name: 'Reservar' }).click();
  await expect(page.getByText('O pagamento online ainda não está disponível')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pagar com Mercado Pago' })).toHaveCount(0);
  await page.goto('/#/app/reservations');
  await expect(page.getByText('R$ 220,00')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pagar com Mercado Pago' })).toHaveCount(0);
});

test('rotas ainda não implementadas não simulam pagamentos ou cadastros profissionais', async ({ page }) => {
  for (const route of ['/app/payment', '/guia/acesso/codigo', '/hotel/cadastro']) {
    await page.goto(`/#${route}`);
    await expect(page.getByRole('heading', { name: 'Estamos preparando esta experiência' })).toBeVisible();
    await expect(page.locator('input')).toHaveCount(0);
  }
});

test('layout mantém leitura em celular e desktop sem rolagem horizontal', async ({ page }) => {
  await page.goto('/#/login');
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole('heading', { name: 'Bem-vindo de volta!' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await page.screenshot({ path: 'test-results/preview-login-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'test-results/preview-login-mobile.png', fullPage: true });
});

test('menu desktop permanece visível acima do catálogo e do perfil', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#/app/home');
  await expect(page.getByRole('heading', { name: 'Escolha seu destino', exact: true })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  const box = await nav.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y).toBe(0);
  expect(box!.y + box!.height).toBeLessThan(900);
  await login(page, '/app/profile');
  const heading = await page.getByRole('heading', { name: user.nome }).boundingBox();
  expect(heading!.y).toBeGreaterThanOrEqual((await nav.boundingBox())!.height);
});

test('catálogo revalida guias ao navegar, retomar a aba e atualizar manualmente', async ({ page }) => {
  await page.goto('/#/app/guides');
  await expect(page.getByText('Nenhum guia encontrado.', { exact: false })).toBeVisible();
  const guide = { id_guia: '55', nome: 'Guia aprovado agora', especialidade: 'Ecoturismo', area_atuacao: 'Uberlândia', valor_diaria: null, status: 'ATIVO', status_aprovacao: 'APROVADO' };
  guides = [guide];
  await page.getByRole('navigation').getByRole('button', { name: 'Início', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Escolha seu destino', exact: true })).toBeVisible();
  await page.getByRole('navigation').getByRole('button', { name: 'Guias', exact: true }).click();
  await expect(page.getByRole('heading', { name: guide.nome })).toBeVisible();
  guides = [{ ...guide, nome: 'Guia atualizado em outra aba' }];
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('heading', { name: 'Guia atualizado em outra aba' })).toBeVisible();
  guides = [];
  await page.getByRole('button', { name: 'Atualizar catálogo', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Guia atualizado em outra aba' })).toHaveCount(0);
  await expect(page.getByText('Nenhum guia encontrado.', { exact: false })).toBeVisible();
});

test('favoritos ficam salvos na conta e voltam após recarregar; falha do servidor desfaz a marcação', async ({ page }) => {
  favorites = [hotel.id_hotel];
  await login(page, '/app/favorites');
  await expect(page.getByRole('heading', { name: 'Hospedagens salvas' })).toBeVisible();
  await expect(page.getByRole('heading', { name: hotel.nome })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: `Remover dos favoritos: ${hotel.nome}` })).toHaveAttribute('aria-pressed', 'true');
  failFavorite = true;
  await page.getByRole('button', { name: `Remover dos favoritos: ${hotel.nome}` }).click();
  await expect(page.getByRole('alert')).toContainText('Não foi possível remover o favorito');
  await expect(page.getByRole('button', { name: `Remover dos favoritos: ${hotel.nome}` })).toHaveAttribute('aria-pressed', 'true');
  failFavorite = false;
  await page.getByRole('button', { name: `Remover dos favoritos: ${hotel.nome}` }).click();
  await expect(page.getByText('Você ainda não salvou hospedagens.', { exact: false })).toBeVisible();
  expect(favorites).toEqual([]);
  await page.goto('/#/app/profile');
  await expect(page.getByText('0 hospedagens favoritas')).toBeVisible();
});

test('verificação por e-mail não libera sessão com código inválido', async ({page}) => {
  await page.goto('/#/app/profile');
  await page.getByLabel('E-mail', {exact:true}).fill(user.email);
  await page.getByLabel('Senha', {exact:true}).fill('SenhaFicticia123!');
  await page.getByRole('button', {name:'Entrar',exact:true}).click();
  await expect(page).toHaveURL(/#\/verify-2fa$/);
  await page.getByLabel('Código de segurança').fill('000000');
  await page.getByRole('button', {name:'Verificar e entrar'}).click();
  await expect(page.getByRole('alert')).toContainText('Código incorreto');
  await completeMfa(page);
  await expect(page).toHaveURL(/#\/app\/profile$/);
});
