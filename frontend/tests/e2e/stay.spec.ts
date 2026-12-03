import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdirSync, readFileSync } from 'node:fs';

// Experiência depois da reserva, com a API simulada e dados fictícios: confirmação, detalhe,
// reservas do hotel (gestor) e agenda do guia. Nenhuma requisição sai para serviços reais.

// Datas no fuso do aparelho (o "hoje" que a tela usa).
const day = (offset: number) => { const d = new Date(Date.now() + offset * 86400000); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const roles = { CLIENTE: '5', GESTOR_HOSPEDAGEM: '4', GUIA: '8' } as const;
type Role = keyof typeof roles;

const stay = (paid: boolean) => ({ id_hotel: '3', nome: 'Pousada Recanto Fictício', checkin_inicio: '14:00:00', checkout_fim: '12:00:00',
  localizacao: { bairro: 'Centro', cidade: 'Uberlândia', uf: 'MG' },
  endereco: paid ? { rua: 'Rua das Flores', numero: '100', complemento: null, bairro: 'Centro', cidade: 'Uberlândia', uf: 'MG', cep: '38400000' } : null,
  contato: paid ? { telefone: '3433334444', email: 'recepcao@pousada.example' } : null });
const hotelReservation = (id: string, status: string, offset: number, nights = 5) => {
  const paid = status === 'CONFIRMADA';
  return { id_reserva: id, codigo_confirmacao: `HJ-FICTICIO${id}`, status_codigo: status, checkin: day(offset), checkout: day(offset + nights), quantidade_hospedes: 2,
    valor_total: '1449.50', taxas: '0.00', observacoes: null, data_reserva: `${day(-3)} 10:00:00`, pago_em: paid ? `${day(-2)} 09:30:00` : null,
    itens: [{ id_tipo_quarto: '9', quantidade: 1, valor_diaria: '289.90', valor_total: '1449.50', quarto_nome: 'Suíte Master', id_hotel: '3', hotel_nome: 'Pousada Recanto Fictício' }],
    hospedagem: stay(paid) };
};
const tourReservation = { id_reserva: '20', codigo_confirmacao: 'HJ-PASSEIO20', status_codigo: 'CONFIRMADA', checkin: day(6), checkout: day(7), quantidade_hospedes: 3,
  valor_total: '180.50', taxas: '0.00', observacoes: null, data_reserva: `${day(-1)} 10:00:00`, pago_em: `${day(-1)} 11:00:00`, itens: [], hospedagem: null,
  passeio: { id_contratacao: '40', id_guia: '21', guia_nome: 'Ana Trilhas', data_servico: day(6), horario_inicio: '09:00:00', horario_fim: '12:00:00', valor: '180.50',
    status: 'CONFIRMADA', situacao: 'PAGA', contato_guia: { email: 'ana@guia.example', telefone: '34988887777' } } };
const guest = (id: string, status: string, checkinOffset: number, nights: number, name = 'Maria Souza') => {
  const paid = status === 'CONFIRMADA';
  return { id_reserva: id, codigo_confirmacao: `HJ-H${id}`, status_codigo: status, checkin: day(checkinOffset), checkout: day(checkinOffset + nights), quantidade_hospedes: 2,
    valor_total: '579.80', solicitada_em: `${day(-5)} 10:00:00`, observacoes: paid ? 'Chegamos depois das 22h' : null, pago: paid,
    quartos: [{ id_tipo_quarto: '9', nome: 'Suíte Master', quantidade: 1 }],
    hospede: paid ? { nome: name, email: `${id}@cliente.example`, telefone: '34999990000' } : { nome: name.split(' ')[0] } };
};
const booking = (id: string, offset: number, situacao: string, cliente: object) => ({ id_contratacao: id, id_reserva: `9${id}`, data_servico: day(offset),
  horario_inicio: '09:00:00', horario_fim: '12:00:00', valor: '180.50', pessoas: 2, observacoes: null, solicitado_em: `${day(-2)} 10:00:00`, situacao, cliente });

async function fixture(page: Page, role: Role = 'CLIENTE', payment = 'APROVADO') {
  const user = { id_usuario: roles[role], nome: role === 'CLIENTE' ? 'Maria Souza' : 'Pessoa de teste', email: 'teste@example.test', telefone: null, data_nascimento: null, tipo_usuario: role, status: 'ATIVO' };
  const reservations: Record<string, any> = { 12: hotelReservation('12', 'CONFIRMADA', 10), 13: hotelReservation('13', 'PENDENTE', 20), 20: tourReservation };
  const state = { calls: [] as { path: string; query: string }[], payment,
    guests: [guest('31', 'CONFIRMADA', 0, 2), guest('32', 'CONFIRMADA', -3, 3, 'João Lima'), guest('33', 'CONFIRMADA', 4, 2, 'Carla Dias'), guest('34', 'PENDENTE', 6, 1, 'Pedro Alves'),
      guest('35', 'CANCELADA', 8, 2, 'Rita Melo')],
    bookings: [booking('1', 0, 'PAGA', { nome: 'Lia Campos', email: 'lia@cliente.example', telefone: '34911112222' }), booking('2', 7, 'AGUARDANDO_ACEITE', { nome: 'Bruno' }),
      booking('3', 4, 'PAGA', { nome: 'Caio Prado', email: 'caio@cliente.example', telefone: null }), booking('4', 9, 'AGUARDANDO_PAGAMENTO', { nome: 'Duda' }),
      booking('5', -4, 'PAGA', { nome: 'Eva Reis', email: 'eva@cliente.example', telefone: null }), booking('6', 12, 'CANCELADA', { nome: 'Fábio' })] };
  await page.addInitScript(() => sessionStorage.setItem('hospedja.session', 'fixture-session-not-real'));
  await page.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== `http://127.0.0.1:${process.env.PLAYWRIGHT_PORT || 4173}`) return route.abort();
    if (!url.pathname.startsWith('/api/v1/')) return route.continue();
    const path = url.pathname.replace('/api/v1', ''), method = req.method();
    state.calls.push({ path, query: url.search });
    const respond = (data: unknown, status = 200) => route.fulfill({ status, json: { data } });
    if (path === '/usuarios/me') return respond(user);
    if (['/hoteis', '/quartos', '/favoritos', '/guias'].includes(path)) return respond([]);
    if (/\/fotos$/.test(path)) return respond({ items: [] });
    if (path === '/pagamentos/configuracao') return respond({ habilitado: true, provedor: 'MERCADO_PAGO', modo_teste: true });
    const pay = /^\/reservas\/(\d+)\/pagamento$/.exec(path);
    if (pay) {
      const r = reservations[pay[1]], approved = state.payment === 'APROVADO';
      return respond({ id_reserva: pay[1], status_reserva: approved ? r.status_codigo : 'PENDENTE', valor_total: r.valor_total, pagamentos_habilitados: true, consulta: 'ATUALIZADA',
        pagamento: { id_pagamento: '77', status: state.payment, valor: r.valor_total, metodo: 'CARTAO_CREDITO', data_pagamento: null, criado_em: `${day(-1)} 10:00:00` } });
    }
    const one = /^\/reservas\/(\d+)$/.exec(path);
    if (one && method === 'GET') return reservations[one[1]] ? respond(reservations[one[1]]) : route.fulfill({ status: 403, json: { error: { code: 'ACESSO_NEGADO', message: 'Reserva de outro usuario' } } });
    if (path === '/reservas' && method === 'GET') return respond(Object.values(reservations));
    if (path === '/minhas-hospedagens') return respond({ items: [], limit: 20, offset: 0, hasMore: false });
    if (path === '/minhas-hospedagens/3') return respond({ id_hotel: '3', dados: { nome: 'Pousada Recanto Fictício' }, fotos: [], estado: 'APROVADA', versao: 1 });
    if (path === '/minhas-hospedagens/3/quartos') return respond({ items: [], limit: 20, offset: 0, hasMore: false });
    if (path === '/minhas-hospedagens/3/reservas') {
      const status = url.searchParams.get('status');
      return respond({ hotel: { id_hotel: '3', nome: 'Pousada Recanto Fictício', checkin_inicio: '14:00:00', checkout_fim: '12:00:00' },
        filtros: { de: url.searchParams.get('de') || day(-30), ate: url.searchParams.get('ate') || day(180), status }, hoje: day(0), limite: 100,
        items: status ? state.guests.filter(g => g.status_codigo === status) : state.guests });
    }
    if (path === '/guias/me') return respond({ id_guia: '21', dados: { nome: 'Ana Trilhas' }, fotos: [], estado: 'APROVADA', status_aprovacao: 'APROVADO', versao: 1 });
    if (path === '/guias/me/contratacoes') return respond(state.bookings);
    return route.fulfill({ status: 404, json: { error: { code: 'ROTA_NAO_ENCONTRADA', message: 'Endpoint não encontrado' } } });
  });
  return state;
}

// Contraste AA (axe) e capturas em 360 px e 1280 px, no tema do projeto (claro ou escuro).
async function check(page: Page, label: string, testInfo: import('@playwright/test').TestInfo) {
  const shots = testInfo.outputPath('capturas');
  mkdirSync(shots, { recursive: true });
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: width === 360 ? 800 : 900 });
    await page.waitForLoadState('networkidle');
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).exclude('.logo-wordmark').analyze();
    const problems = result.violations.flatMap(v => v.nodes.map(n => `${v.id} ${n.target.join(' ')}`));
    expect(problems, `${label} em ${width} px`).toEqual([]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${label}: rolagem horizontal em ${width} px`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${shots}/${testInfo.project.name}-${width}-${label}.png`, fullPage: true });
  }
}

test('retorno APROVADO: confirmação com hotel, datas, endereço, mapa, próximos passos e calendário', async ({ page }, testInfo) => {
  await fixture(page);
  await page.goto('/#/app/payment-status?reserva=12&status=approved');
  await expect(page.getByRole('heading', { name: 'Reserva confirmada!' })).toBeFocused();
  await expect(page.getByText('Tudo certo, Maria.')).toBeVisible();
  const ticket = page.getByRole('article', { name: /Reserva #12 em Pousada Recanto Fictício/ });
  await expect(ticket.getByRole('link', { name: 'Pousada Recanto Fictício' })).toBeVisible();
  await expect(ticket.getByText('Suíte Master')).toBeVisible();
  await expect(ticket.getByText('5 noites').first()).toBeVisible();
  await expect(ticket.getByText('a partir das 14h')).toBeVisible();
  await expect(ticket.getByText('até 12h')).toBeVisible();
  await expect(ticket.getByText('R$ 1.449,50')).toBeVisible();
  await expect(ticket.getByText('Valor pago')).toBeVisible();
  await expect(ticket.getByText('Rua das Flores, 100')).toBeVisible();
  await expect(ticket.getByText('Centro, Uberlândia – MG, 38400-000')).toBeVisible();
  const map = ticket.getByRole('link', { name: /Abrir no mapa/ });
  await expect(map).toHaveAttribute('href', /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=Pousada/);
  await expect(map).toHaveAttribute('target', '_blank');
  await expect(ticket.getByRole('link', { name: 'Ligar para o hotel' })).toHaveAttribute('href', 'tel:3433334444');
  await expect(page.getByRole('heading', { name: 'Próximos passos' })).toBeVisible();
  await expect(page.getByText('Informe a reserva #12 e o protocolo na recepção')).toBeVisible();
  await expect(page.getByText('Check-in a partir das 14h; check-out até as 12h.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Contratar guia para esta estadia' })).toHaveAttribute('href', `#/app/guides?de=${day(10)}&ate=${day(15)}`);
  await expect(page.getByRole('link', { name: 'Voltar ao início' })).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Adicionar ao calendário' }).click()]);
  expect(download.suggestedFilename()).toBe('hospedja-reserva-12.ics');
  const ics = readFileSync((await download.path())!, 'utf8');
  expect(ics).toContain(`DTSTART:${day(10).replace(/-/g, '')}T140000`);
  expect(ics).toContain('SUMMARY:Hospedagem: Pousada Recanto Fictício');
  await check(page, 'confirmacao', testInfo);
  await page.getByRole('link', { name: 'Ver minha reserva' }).click();
  await expect(page).toHaveURL(/#\/app\/reservations\/12$/);
});

test('retorno APROVADO de passeio: guia, data, horário e contato do guia', async ({ page }) => {
  await fixture(page);
  await page.goto('/#/app/payment-status?reserva=20');
  await expect(page.getByRole('heading', { name: 'Passeio confirmado!' })).toBeVisible();
  const ticket = page.getByRole('article', { name: /Passeio #20 com Ana Trilhas/ });
  await expect(ticket.getByText('09:00 às 12:00')).toBeVisible();
  await expect(ticket.getByText('3 pessoas')).toBeVisible();
  await expect(ticket.getByText('34988887777 · ana@guia.example')).toBeVisible();
  await expect(page.getByText('Combine o ponto de encontro')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Contratar guia para esta estadia' })).toHaveCount(0);
});

for (const [status, title] of [['PENDENTE', 'Pagamento em processamento'], ['RECUSADO', 'Pagamento recusado']] as const) {
  test(`retorno ${status} mantém a mensagem atual, sem confirmação nem endereço`, async ({ page }) => {
    const state = await fixture(page, 'CLIENTE', status);
    await page.goto('/#/app/payment-status?reserva=13');
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Reserva confirmada!' })).toHaveCount(0);
    await expect(page.getByText('Rua das Flores')).toHaveCount(0);
    expect(state.calls.some(call => call.path === '/reservas/13')).toBe(false);
  });
}

test('detalhe da reserva paga: linha do tempo, contagem e próximos passos; lista leva ao detalhe', async ({ page }, testInfo) => {
  await fixture(page);
  await page.goto('/#/app/reservations');
  await page.getByRole('link', { name: 'Ver detalhes da reserva' }).first().click();
  await expect(page).toHaveURL(/#\/app\/reservations\/12$/);
  await expect(page.getByRole('heading', { name: 'Reserva #12' })).toBeVisible();
  await expect(page.getByText('Confirmada', { exact: true })).toBeVisible();
  await expect(page.getByText('Em 10 dias')).toBeVisible();
  const timeline = page.getByRole('list', { name: 'Andamento da reserva' });
  await expect(timeline.getByRole('listitem')).toHaveCount(4);
  // Leitores de tela ouvem a situação de cada etapa.
  await expect(timeline.getByRole('listitem').nth(1)).toContainText('Pagamento aprovado (concluído)');
  await expect(timeline.locator('li.is-done')).toHaveCount(2);
  await expect(timeline.locator('[aria-current=step]')).toContainText('Check-in');
  await expect(timeline.getByText(`Previsto para ${day(10).split('-').reverse().join('/')}`)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Próximos passos' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Adicionar ao calendário' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Pagar/ })).toHaveCount(0);
  await check(page, 'detalhe', testInfo);
});

test('detalhe da reserva pendente: sem endereço completo nem contato, com botão de pagar', async ({ page }) => {
  await fixture(page);
  await page.goto('/#/app/reservations/13');
  await expect(page.getByText('Aguardando pagamento', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('O endereço completo aparece aqui depois do pagamento aprovado.')).toBeVisible();
  await expect(page.getByText('Rua das Flores')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Ligar para o hotel' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Pagar com Mercado Pago' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Próximos passos' })).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Andamento da reserva' }).locator('[aria-current=step]')).toContainText('Pagamento aprovado');
});

test('detalhe de reserva de outra pessoa mostra o erro do servidor', async ({ page }) => {
  await fixture(page);
  await page.goto('/#/app/reservations/99');
  await expect(page.getByText('Reserva de outro usuario')).toBeVisible();
});

test('gestor vê reservas do hotel: hoje, próximas chegadas, contatos só nas pagas e filtros', async ({ page }, testInfo) => {
  const state = await fixture(page, 'GESTOR_HOSPEDAGEM');
  await page.goto('/#/hotel/gerenciar/3');
  await page.getByRole('navigation', { name: 'Seções do cadastro' }).getByRole('button', { name: 'Reservas' }).click();
  await expect(page.getByRole('heading', { name: 'Reservas', exact: true })).toBeVisible();
  const tiles = page.getByLabel('Resumo de hoje');
  await expect(tiles.getByText('Chegadas hoje')).toBeVisible();
  await expect(tiles.locator('div').filter({ hasText: 'Chegadas hoje' }).locator('dd')).toHaveText('1');
  await expect(tiles.locator('div').filter({ hasText: 'Saídas hoje' }).locator('dd')).toHaveText('1');
  await expect(tiles.locator('div').filter({ hasText: 'Chegadas em 14 dias' }).locator('dd')).toHaveText('1');
  const today = page.getByRole('region', { name: 'Hoje', exact: true });
  await expect(today.getByRole('article', { name: /Reserva #31 de Maria Souza/ }).getByText('Chega hoje')).toBeVisible();
  await expect(today.getByRole('article', { name: /Reserva #32 de João Lima/ }).getByText('Sai hoje')).toBeVisible();
  await expect(today.getByRole('link', { name: '31@cliente.example' })).toHaveAttribute('href', 'mailto:31@cliente.example');
  await expect(page.getByText('Observação do hóspede: Chegamos depois das 22h').first()).toBeVisible();
  const pending = page.getByRole('article', { name: /Reserva #34 de Pedro$/ });
  await expect(pending.getByText('Os contatos do hóspede aparecem depois do pagamento aprovado.')).toBeVisible();
  await expect(pending.getByRole('link')).toHaveCount(0);
  await expect(page.getByText(/cpf/i)).toHaveCount(0);
  await check(page, 'gestor', testInfo);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel('De', { exact: true }).fill(day(0));
  await page.getByLabel('Até', { exact: true }).fill(day(30));
  await page.getByRole('combobox', { name: /^Situação/ }).selectOption('CANCELADA');
  await page.getByRole('button', { name: 'Filtrar' }).click();
  const all = page.getByRole('region', { name: 'Todas as reservas' });
  await expect(all.getByRole('article')).toHaveCount(1);
  await expect(all.getByRole('article', { name: /Reserva #35 de Rita/ })).toBeVisible();
  expect(state.calls.find(call => call.path === '/minhas-hospedagens/3/reservas' && call.query)?.query).toBe(`?de=${day(0)}&ate=${day(30)}&status=CANCELADA`);
});

test('agenda do guia: hoje, aguardando resposta, próximos e encerrados, com próximos passos do passeio pago', async ({ page }, testInfo) => {
  await fixture(page, 'GUIA');
  await page.goto('/#/guia/contratacoes');
  await expect(page.getByRole('heading', { name: 'Contratações' })).toBeVisible();
  const group = (name: string) => page.getByRole('region', { name: new RegExp(`^${name} \\d+$`) });
  const todayGroup = group('Hoje');
  await expect(todayGroup.getByRole('article')).toHaveCount(1);
  await expect(todayGroup.getByText('Confirmado e pago')).toBeVisible();
  await expect(todayGroup.getByText('Combine o ponto de encontro e o horário com o cliente')).toBeVisible();
  await expect(todayGroup.getByRole('link', { name: /34911112222/ })).toHaveAttribute('href', 'tel:34911112222');
  await expect(group('Aguardando sua resposta').getByRole('button', { name: 'Aceitar' })).toBeVisible();
  const next = group('Próximos passeios');
  await expect(next.getByRole('article')).toHaveCount(2);
  await expect(next.getByRole('article').first()).toContainText('Caio Prado');
  await expect(next.getByRole('button', { name: 'Liberar data' })).toBeVisible();
  // Antes do pagamento só o primeiro nome, sem contatos.
  await expect(next.getByRole('article', { name: 'Contratação 4' }).getByRole('link')).toHaveCount(0);
  const past = page.getByRole('button', { name: 'Mostrar passados e encerrados' });
  await expect(past).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByText('Eva Reis')).toHaveCount(0);
  await past.click();
  await expect(page.getByText('Eva Reis')).toBeVisible();
  await expect(page.getByText('Fábio')).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), todayGroup.getByRole('button', { name: 'Adicionar ao calendário' }).click()]);
  expect(download.suggestedFilename()).toBe('hospedja-passeio-91.ics');
  await check(page, 'guia', testInfo);
});
