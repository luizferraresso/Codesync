jest.mock('../../src/services/restriction.service',()=>({...jest.requireActual('../../src/services/restriction.service'),guard:async()=>{},assertAllowed:async()=>{},blocked:async()=>false,reservationAllowed:async()=>true}));
'use strict';
// Provedor simulado: nenhuma chamada sai para o Mercado Pago nos testes.
jest.mock('../../src/config/env', () => ({ ...jest.requireActual('../../src/config/env'),
  PAYMENTS_ENABLED: true, MP_EXPECTED_LIVE_MODE: false, MP_EXPECTED_COLLECTOR_ID: undefined, APP_PUBLIC_URL: 'https://44.201.28.10' }));
jest.mock('../../src/audit/transaction', () => ({ run: jest.fn() }));
jest.mock('../../src/services/domain-audit.service', () => ({ record: jest.fn(), independent: jest.fn() }));
jest.mock('../../src/repositories/reservation.repository');
jest.mock('../../src/repositories/tour.repository');
jest.mock('../../src/integrations/mercadopago.client', () => ({ createPreference: jest.fn(), searchPayments: jest.fn() }));
jest.mock('../../src/utils/logger', () => ({ warn: jest.fn(), error: jest.fn(), info: jest.fn() }));
const env = require('../../src/config/env');
const transaction = require('../../src/audit/transaction');
const audit = require('../../src/services/domain-audit.service');
const repo = require('../../src/repositories/reservation.repository');
const tours = require('../../src/repositories/tour.repository');
const mp = require('../../src/integrations/mercadopago.client');
const logger = require('../../src/utils/logger');
const { ApiError } = require('../../src/utils/errors');
const service = require('../../src/services/checkout.service');

const client = { id_usuario: '2', tipo_usuario: 'CLIENTE' }, other = { id_usuario: '9', tipo_usuario: 'CLIENTE' }, admin = { id_usuario: '1', tipo_usuario: 'ADMIN' };
const KEY = '7f1d0f5e-1c2b-4a3d-8e9f-0a1b2c3d4e5f';
const STATUS = { PENDENTE: 1, APROVADO: 2, RECUSADO: 3, ESTORNADO: 4, EXPIRADO: 5 };
let tx, attemptRows, reservation, payment;
const sql = text => tx.execute.mock.calls.filter(([q]) => q.includes(text));
const savedAttempts = () => sql('tb_idempotencia_profissional (').map(([, p]) => JSON.parse(p[4]));
const approved = (extra = {}) => ({ id: '9001', status: 'approved', transaction_amount: 700, currency_id: 'BRL', external_reference: 'hj-pag-77',
  live_mode: false, collector_id: '555', payment_type_id: 'credit_card', date_approved: '2026-12-02T10:00:00.000-03:00', ...extra });

beforeEach(() => {
  jest.resetAllMocks();
  env.PAYMENTS_ENABLED = true; env.MP_EXPECTED_COLLECTOR_ID = undefined; env.MP_EXPECTED_LIVE_MODE = false;
  attemptRows = [];
  reservation = { id_reserva: '5', id_usuario: '2', status_codigo: 'PENDENTE', id_status_reserva: 1, valor_total: '700.00', checkin: '2099-01-01' };
  payment = null;
  tx = { execute: jest.fn(async q => {
    if (q.includes('FROM tb_estorno')) return [[]];
    if (q.startsWith('SELECT idempotency_key')) return [attemptRows];
    if (q.startsWith('INSERT INTO tb_pagamento (')) return [{ insertId: 77 }];
    return [{}];
  }) };
  transaction.run.mockImplementation(fn => fn(tx));
  repo.find.mockImplementation(async () => reservation);
  // Depois do INSERT, o pagamento mais recente passa a ser o 77 recém-criado.
  repo.latestPayment.mockImplementation(async () => (sql('INSERT INTO tb_pagamento (').length ? { id_pagamento: '77', status_codigo: 'PENDENTE', id_status_pagamento: 1 } : payment));
  repo.paymentStatusId.mockImplementation(async code => STATUS[code]);
  repo.statusId.mockResolvedValue(2);
  repo.items.mockResolvedValue([{ hotel_nome: 'Hotel Horizonte', quarto_nome: 'Suite' }]);
  mp.createPreference.mockResolvedValue({ id: 'pref-1', url: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref-1' });
  mp.searchPayments.mockResolvedValue([]);
  tours.forReservation.mockResolvedValue(null);
});
const future = () => new Date(Date.now() + 20 * 60000).toISOString();
const ready = (id = '77', extra = {}) => ({ idempotency_key: KEY, result: { estado: 'PRONTO', id_pagamento: id, url: 'https://www.mercadopago.com.br/x', expira_em: future(), ...extra } });

describe('início do checkout', () => {
  test('desligado responde 503 sem tocar no banco nem no provedor', async () => {
    env.PAYMENTS_ENABLED = false;
    await expect(service.startCheckout(client, '5', KEY)).rejects.toMatchObject({ status: 503, code: 'PAGAMENTOS_DESATIVADOS' });
    expect(transaction.run).not.toHaveBeenCalled(); expect(mp.createPreference).not.toHaveBeenCalled();
  });
  test('cria pagamento local, monta a preferência no servidor e guarda só a URL validada', async () => {
    const result = await service.startCheckout(client, '5', KEY);
    expect(result).toEqual({ id_reserva: '5', id_pagamento: '77', checkout_url: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref-1' });
    const [preference, idem] = mp.createPreference.mock.calls[0];
    expect(idem).toBe('hj-pref-77');
    expect(preference).toEqual({
      items: [{ id: 'reserva-5', title: 'Reserva #5 - Hotel Horizonte - Suite', quantity: 1, currency_id: 'BRL', unit_price: 700 }],
      external_reference: 'hj-pag-77',
      back_urls: { success: 'https://44.201.28.10/api/v1/pagamentos/retorno?reserva=5', pending: 'https://44.201.28.10/api/v1/pagamentos/retorno?reserva=5', failure: 'https://44.201.28.10/api/v1/pagamentos/retorno?reserva=5' },
      auto_return: 'approved', statement_descriptor: 'HOSPEDJA',
      expires: true, expiration_date_from: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}\+00:00$/),
      expiration_date_to: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}\+00:00$/) });
    // O link vence em 30 minutos e a validade fica guardada na tentativa.
    const until = Date.parse(preference.expiration_date_to);
    expect(Math.abs(until - Date.now() - service.CHECKOUT_TTL_MS)).toBeLessThan(5000);
    expect(Date.parse(preference.expiration_date_from)).toBeLessThan(Date.now());
    expect(Date.parse(savedAttempts()[1].expira_em)).toBe(until);
    expect(sql('INSERT INTO tb_pagamento (')[0][1]).toEqual(['5', 1, '700.00']);
    expect(savedAttempts().map(a => a.estado)).toEqual(['INICIANDO', 'PRONTO']);
    expect(savedAttempts()[1]).toMatchObject({ id_pagamento: '77', preferencia: 'pref-1' });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ event: 'PAGAMENTO_CHECKOUT_INICIADO', entityId: '77' }), tx);
    expect(repo.find).toHaveBeenCalledWith('5', tx, true);
  });
  test('reserva sem itens usa título genérico', () => {
    expect(service.preferenceFor(reservation, [], '77').items[0].title).toBe('Reserva #5');
  });
  test.each([
    ['de outro usuário', () => { reservation.id_usuario = '9'; }, 403],
    ['inexistente', () => { reservation = null; }, 404],
    ['já confirmada', () => { reservation.status_codigo = 'CONFIRMADA'; }, 409],
    ['cancelada', () => { reservation.status_codigo = 'CANCELADA'; }, 409],
    ['sem cotação (total zero)', () => { reservation.valor_total = '0.00'; }, 409],
    ['com check-in vencido', () => { reservation.checkin = '2000-01-01'; }, 409],
    ['já paga', () => { payment = { id_pagamento: '70', status_codigo: 'APROVADO', id_status_pagamento: 2 }; }, 409]
  ])('recusa reserva %s sem criar cobrança', async (_name, arrange, status) => {
    arrange();
    await expect(service.startCheckout(client, '5', KEY)).rejects.toMatchObject({ status });
    expect(mp.createPreference).not.toHaveBeenCalled();
    expect(sql('INSERT INTO tb_pagamento (')).toHaveLength(0);
    expect(audit.independent).toHaveBeenCalledWith(expect.objectContaining({ event: 'PAGAMENTO_CHECKOUT_INICIADO', result: status === 409 ? 'FALHA' : 'NEGADO' }));
  });
  test('ADMIN não paga reserva de cliente', async () => {
    await expect(service.startCheckout(admin, '5', KEY)).rejects.toMatchObject({ status: 403 });
  });
  test('mesma chave (ou outra chave) com checkout pronto devolve a mesma preferência, sem nova cobrança', async () => {
    payment = { id_pagamento: '77', status_codigo: 'PENDENTE', id_status_pagamento: 1 };
    attemptRows = [{ idempotency_key: KEY, result: { estado: 'PRONTO', id_pagamento: '77', url: 'https://www.mercadopago.com.br/x' } }];
    for (const key of [KEY, '0b1e2f3a-4b5c-4d6e-9f70-8192a3b4c5d6'])
      expect(await service.startCheckout(client, '5', key)).toEqual({ id_reserva: '5', id_pagamento: '77', checkout_url: 'https://www.mercadopago.com.br/x' });
    expect(mp.createPreference).not.toHaveBeenCalled();
    expect(sql('INSERT INTO tb_pagamento (')).toHaveLength(0);
  });
  test('JSON guardado como texto também é lido', async () => {
    payment = { id_pagamento: '77', status_codigo: 'PENDENTE', id_status_pagamento: 1 };
    attemptRows = [{ idempotency_key: KEY, result: JSON.stringify({ estado: 'PRONTO', id_pagamento: '77', url: 'https://www.mercadopago.com.br/y' }) }];
    expect((await service.startCheckout(client, '5', KEY)).checkout_url).toBe('https://www.mercadopago.com.br/y');
  });
  test('clique concorrente enquanto a preferência é criada recebe 409', async () => {
    payment = { id_pagamento: '77', status_codigo: 'PENDENTE', id_status_pagamento: 1 };
    attemptRows = [{ idempotency_key: KEY, result: { estado: 'INICIANDO', id_pagamento: '77', iniciado_em: new Date().toISOString() } }];
    await expect(service.startCheckout(client, '5', KEY)).rejects.toMatchObject({ status: 409, code: 'CHECKOUT_EM_ANDAMENTO' });
    expect(mp.createPreference).not.toHaveBeenCalled();
  });
  test('tentativa antiga sem retorno do provedor expira e abre nova tentativa', async () => {
    payment = { id_pagamento: '70', status_codigo: 'PENDENTE', id_status_pagamento: 1 };
    attemptRows = [{ idempotency_key: KEY, result: { estado: 'INICIANDO', id_pagamento: '70', iniciado_em: '2026-01-01T00:00:00Z' } }];
    expect((await service.startCheckout(client, '5', KEY)).id_pagamento).toBe('77');
    expect(sql('UPDATE tb_pagamento SET')[0][1]).toEqual([5, null, null, null, '70']);
  });
  test('lançamento preliminar pendente sem tentativa também expira', async () => {
    payment = { id_pagamento: '60', status_codigo: 'PENDENTE', id_status_pagamento: 1 };
    await service.startCheckout(client, '5', KEY);
    expect(sql('UPDATE tb_pagamento SET')[0][1][4]).toBe('60');
  });
  test('chave já usada em tentativa recusada não reabre a tentativa antiga', async () => {
    payment = { id_pagamento: '70', status_codigo: 'RECUSADO', id_status_pagamento: 3 };
    attemptRows = [{ idempotency_key: KEY, result: { estado: 'PRONTO', id_pagamento: '70', url: 'https://www.mercadopago.com.br/x' } }];
    await expect(service.startCheckout(client, '5', KEY)).rejects.toMatchObject({ status: 409, code: 'IDEMPOTENCIA_REUTILIZADA' });
  });
  test('recusada pode tentar de novo com chave nova', async () => {
    payment = { id_pagamento: '70', status_codigo: 'RECUSADO', id_status_pagamento: 3 };
    expect((await service.startCheckout(client, '5', KEY)).id_pagamento).toBe('77');
  });
  test('timeout do provedor marca a tentativa como expirada e não deixa URL', async () => {
    mp.createPreference.mockRejectedValue(new ApiError(502, 'PROVEDOR_TEMPO_ESGOTADO', 'x'));
    payment = null;
    repo.latestPayment.mockImplementation(async () => (sql('INSERT INTO tb_pagamento (').length ? { id_pagamento: '77', status_codigo: 'PENDENTE', id_status_pagamento: 1 } : null));
    await expect(service.startCheckout(client, '5', KEY)).rejects.toMatchObject({ status: 502, code: 'PROVEDOR_TEMPO_ESGOTADO' });
    expect(sql('UPDATE tb_pagamento SET')[0][1]).toEqual([5, null, null, null, '77']);
    expect(savedAttempts().pop()).toEqual({ estado: 'FALHOU', id_pagamento: '77' });
  });
  test('falha ao registrar o timeout não esconde o erro original', async () => {
    mp.createPreference.mockRejectedValue(new ApiError(502, 'PROVEDOR_INDISPONIVEL', 'x'));
    transaction.run.mockImplementationOnce(fn => fn(tx)).mockRejectedValueOnce(new Error('banco'));
    await expect(service.startCheckout(client, '5', KEY)).rejects.toMatchObject({ code: 'PROVEDOR_INDISPONIVEL' });
  });
  test('tentativa descartada durante a criação da preferência não devolve URL', async () => {
    repo.latestPayment.mockImplementation(async () => (sql('INSERT INTO tb_pagamento (').length ? { id_pagamento: '77', status_codigo: 'EXPIRADO' } : null));
    await expect(service.startCheckout(client, '5', KEY)).rejects.toMatchObject({ status: 409, code: 'CHECKOUT_DESCARTADO' });
  });
  test('auditoria indisponível na falha vira 503', async () => {
    reservation.status_codigo = 'CONFIRMADA';
    audit.independent.mockRejectedValue(new Error('audit'));
    await expect(service.startCheckout(client, '5', KEY)).rejects.toMatchObject({ status: 503, code: 'AUDITORIA_INDISPONIVEL' });
  });
});

describe('consulta ativa e confirmação', () => {
  beforeEach(() => {
    payment = { id_pagamento: '77', status_codigo: 'PENDENTE', id_status_pagamento: 1, valor: '700.00' };
    attemptRows = [ready()];
  });
  test('aprovado e conferido confirma pagamento e reserva numa transação, com histórico e auditoria', async () => {
    mp.searchPayments.mockResolvedValue([approved()]);
    const after = { ...payment, status_codigo: 'APROVADO', metodo: 'CARTAO_CREDITO', transacao_externa_id: '9001' };
    repo.latestPayment.mockResolvedValueOnce(payment).mockResolvedValueOnce(payment).mockResolvedValueOnce(after);
    const result = await service.paymentStatus(client, '5');
    expect(mp.searchPayments).toHaveBeenCalledWith('hj-pag-77');
    expect(sql('UPDATE tb_pagamento SET')[0][1]).toEqual([2, '9001', 'CARTAO_CREDITO', '2026-12-02 13:00:00', '77']);
    expect(sql('UPDATE tb_reserva SET')[0][1]).toEqual([2, '5']);
    expect(sql('INSERT INTO tb_reserva_status')).toHaveLength(1);
    expect(audit.record.mock.calls.map(([e]) => e.event)).toEqual(['PAGAMENTO_STATUS_ATUALIZADO', 'RESERVA_CONFIRMADA']);
    expect(repo.find).toHaveBeenCalledWith('5', tx, true);
    expect(result.pagamento).not.toHaveProperty('transacao_externa_id');
    expect(result).toMatchObject({ consulta: 'ATUALIZADA', pagamento: { status: 'APROVADO' } });
  });
  test.each([
    ['valor divergente', { transaction_amount: 1 }],
    ['moeda divergente', { currency_id: 'USD' }],
    ['referência divergente', { external_reference: 'hj-pag-78' }],
    ['ambiente de produção', { live_mode: true }],
    ['valor não numérico', { transaction_amount: '700' }],
    ['sem ID', { id: null }]
  ])('%s não confirma nada', async (_name, extra) => {
    mp.searchPayments.mockResolvedValue([approved(extra)]);
    const result = await service.paymentStatus(client, '5');
    expect(result.pagamento.status).toBe('PENDENTE');
    expect(sql('UPDATE')).toHaveLength(0); expect(audit.record).not.toHaveBeenCalled();
  });
  test('recebedor diferente do configurado não confirma', async () => {
    env.MP_EXPECTED_COLLECTOR_ID = '999';
    mp.searchPayments.mockResolvedValue([approved()]);
    await service.paymentStatus(client, '5');
    expect(sql('UPDATE')).toHaveLength(0);
  });
  test('conta vendedora de teste (live_mode=true): confirma só com o recebedor configurado', async () => {
    env.MP_EXPECTED_LIVE_MODE = true; env.MP_EXPECTED_COLLECTOR_ID = '555';
    mp.searchPayments.mockResolvedValue([approved({ live_mode: true, collector_id: '999' }), approved({ live_mode: false })]);
    await service.paymentStatus(client, '5');
    expect(sql('UPDATE')).toHaveLength(0);
    expect(logger.warn.mock.calls.map(([, data]) => data.divergencias)).toEqual(['recebedor', 'ambiente']);
    mp.searchPayments.mockResolvedValue([approved({ live_mode: true })]);
    await service.paymentStatus(client, '5');
    expect(sql('UPDATE tb_reserva SET')).toHaveLength(1);
    expect(service.config().modo_teste).toBe(true);
  });
  test('o log de divergência traz só os nomes das conferências, sem valores do provedor', async () => {
    mp.searchPayments.mockResolvedValue([approved({ transaction_amount: 1, currency_id: 'USD', live_mode: true })]);
    await service.paymentStatus(client, '5');
    expect(logger.warn).toHaveBeenCalledWith('mercadopago_payment_divergent', { id_pagamento: '77', divergencias: 'moeda,valor,ambiente' });
    expect(JSON.stringify(logger.warn.mock.calls)).not.toMatch(/USD|9001|555/);
  });
  test('recebedor configurado e correto confirma', async () => {
    env.MP_EXPECTED_COLLECTOR_ID = '555';
    mp.searchPayments.mockResolvedValue([approved()]);
    await service.paymentStatus(client, '5');
    expect(sql('UPDATE tb_reserva SET')).toHaveLength(1);
  });
  test('recusado registra RECUSADO e mantém a reserva pendente para nova tentativa', async () => {
    mp.searchPayments.mockResolvedValue([approved({ status: 'rejected', payment_type_id: 'ticket', date_approved: null })]);
    await service.paymentStatus(client, '5');
    expect(sql('UPDATE tb_pagamento SET')[0][1]).toEqual([3, '9001', 'BOLETO', null, '77']);
    expect(sql('UPDATE tb_reserva SET')).toHaveLength(0);
  });
  test('pendente (Pix/boleto) ou em análise não muda nada, mesmo com uma recusa anterior', async () => {
    mp.searchPayments.mockResolvedValue([approved({ status: 'pending' }), approved({ id: '9000', status: 'rejected' })]);
    expect((await service.paymentStatus(client, '5')).consulta).toBe('ATUALIZADA');
    expect(sql('UPDATE')).toHaveLength(0);
  });
  test('sem pagamento no provedor continua pendente', async () => {
    mp.searchPayments.mockResolvedValue([]);
    expect((await service.paymentStatus(client, '5')).pagamento.status).toBe('PENDENTE');
  });
  test('aprovação vence recusas anteriores da mesma preferência', async () => {
    mp.searchPayments.mockResolvedValue([approved({ id: '9000', status: 'rejected' }), approved()]);
    await service.paymentStatus(client, '5');
    expect(sql('UPDATE tb_pagamento SET')[0][1][0]).toBe(2);
  });
  test('provedor indisponível devolve o estado local sem erro', async () => {
    mp.searchPayments.mockRejectedValue(new ApiError(502, 'PROVEDOR_INDISPONIVEL', 'x'));
    expect(await service.paymentStatus(client, '5')).toMatchObject({ consulta: 'INDISPONIVEL', pagamento: { status: 'PENDENTE' } });
  });
  test('erro inesperado do adaptador é propagado', async () => {
    mp.searchPayments.mockRejectedValue(new TypeError('bug'));
    await expect(service.paymentStatus(client, '5')).rejects.toThrow('bug');
  });
  test('confirmação concorrente já aplicada não duplica transição', async () => {
    mp.searchPayments.mockResolvedValue([approved()]);
    repo.latestPayment.mockResolvedValueOnce(payment).mockResolvedValueOnce({ ...payment, status_codigo: 'APROVADO' });
    await service.paymentStatus(client, '5');
    expect(sql('UPDATE')).toHaveLength(0); expect(audit.record).not.toHaveBeenCalled();
  });
  test('transação externa já vinculada a outro pagamento responde 409', async () => {
    mp.searchPayments.mockResolvedValue([approved()]);
    tx.execute.mockImplementation(async q => { if (q.startsWith('UPDATE tb_pagamento')) throw Object.assign(new Error('dup'), { code: 'ER_DUP_ENTRY' }); return [q.startsWith('SELECT idempotency_key') ? attemptRows : {}]; });
    await expect(service.paymentStatus(client, '5')).rejects.toMatchObject({ status: 409, code: 'PAGAMENTO_DUPLICADO' });
  });
  test('outro erro de banco é propagado', async () => {
    mp.searchPayments.mockResolvedValue([approved()]);
    tx.execute.mockImplementation(async q => { if (q.startsWith('UPDATE tb_pagamento')) throw new Error('db'); return [q.startsWith('SELECT idempotency_key') ? attemptRows : {}]; });
    await expect(service.paymentStatus(client, '5')).rejects.toThrow('db');
  });
  test('reserva já fora de PENDENTE: registra o pagamento sem mexer na reserva', async () => {
    mp.searchPayments.mockResolvedValue([approved()]);
    repo.find.mockResolvedValueOnce(reservation).mockResolvedValueOnce({ ...reservation, status_codigo: 'CANCELADA' }).mockResolvedValue(reservation);
    await service.paymentStatus(client, '5');
    expect(sql('UPDATE tb_pagamento SET')).toHaveLength(1); expect(sql('UPDATE tb_reserva SET')).toHaveLength(0);
  });
  test.each([
    ['sem pagamento', () => { payment = null; }],
    ['pagamento já aprovado', () => { payment.status_codigo = 'APROVADO'; }],
    ['pagamentos desligados', () => { env.PAYMENTS_ENABLED = false; }]
  ])('%s: só leitura local, sem consultar o provedor', async (_name, arrange) => {
    arrange();
    expect((await service.paymentStatus(client, '5')).consulta).toBe('LOCAL');
    expect(mp.searchPayments).not.toHaveBeenCalled();
  });
  test('reserva de outro cliente: 403; inexistente: 404; ADMIN consulta', async () => {
    await expect(service.paymentStatus(other, '5')).rejects.toMatchObject({ status: 403 });
    mp.searchPayments.mockResolvedValue([]);
    expect((await service.paymentStatus(admin, '5')).id_reserva).toBe('5');
    reservation = null;
    await expect(service.paymentStatus(client, '5')).rejects.toMatchObject({ status: 404 });
  });
});

describe('tentativas anteriores e links vencidos (revisão 03/12)', () => {
  const minutes = n => new Date(Date.now() + n * 60000).toISOString();
  const refused = { id_pagamento: '77', status_codigo: 'RECUSADO', id_status_pagamento: 3, valor: '700.00', criado_em: '2026-12-02 12:00:00' };
  const payments = (...rows) => repo.recentPayments.mockResolvedValue(rows);
  const byReference = map => mp.searchPayments.mockImplementation(async ref => map[ref] || []);
  const updates = () => sql('UPDATE tb_pagamento SET').map(([, params]) => [params[0], params[4]]);
  const notes = () => sql('INSERT INTO tb_pagamento_status').map(([, params]) => params[3]);
  beforeEach(() => { repo.paymentById.mockImplementation(async id => (id === '77' ? refused : null)); });

  test('aprovação feita depois na mesma preferência de uma tentativa RECUSADA confirma a reserva', async () => {
    payment = refused; payments(refused); attemptRows = [ready('77')];
    byReference({ 'hj-pag-77': [approved()] });
    const result = await service.paymentStatus(client, '5');
    expect(mp.searchPayments).toHaveBeenCalledWith('hj-pag-77');
    expect(updates()).toEqual([[2, '77']]);
    expect(notes()).toEqual(['Pagamento aprovado em tentativa anterior e conferido no Mercado Pago']);
    expect(sql('UPDATE tb_reserva SET')).toHaveLength(1);
    expect(repo.paymentById).toHaveBeenCalledWith('77', '5', tx, true);
    expect(result.consulta).toBe('ATUALIZADA');
  });
  test('aprovação tardia expira a tentativa nova ainda pendente, sem consultá-la', async () => {
    const newer = { id_pagamento: '78', status_codigo: 'PENDENTE', id_status_pagamento: 1, valor: '700.00' };
    payment = newer; payments(newer, refused); attemptRows = [ready('78'), ready('77')];
    byReference({ 'hj-pag-77': [approved()] });
    await service.paymentStatus(client, '5');
    expect(updates()).toEqual([[2, '77'], [5, '78']]);
    expect(notes()[1]).toBe('Outra tentativa desta reserva foi aprovada no Mercado Pago');
    expect(mp.searchPayments).not.toHaveBeenCalledWith('hj-pag-78');
  });
  test('novo checkout confere a tentativa recusada antes: aprovada, não abre segunda cobrança', async () => {
    payment = refused; payments(refused); attemptRows = [ready('77')];
    byReference({ 'hj-pag-77': [approved()] });
    repo.find.mockImplementation(async () => (sql('UPDATE tb_reserva SET').length ? { ...reservation, status_codigo: 'CONFIRMADA' } : reservation));
    await expect(service.startCheckout(client, '5', '0b1e2f3a-4b5c-4d6e-9f70-8192a3b4c5d6')).rejects.toMatchObject({ status: 409, code: 'RESERVA_NAO_PENDENTE' });
    expect(mp.createPreference).not.toHaveBeenCalled();
    expect(sql('INSERT INTO tb_pagamento (')).toHaveLength(0);
  });
  test('sem resposta do provedor para a tentativa anterior: status INDISPONIVEL e checkout recusado com 503', async () => {
    payment = refused; payments(refused); attemptRows = [ready('77')];
    mp.searchPayments.mockRejectedValue(new ApiError(502, 'PROVEDOR_INDISPONIVEL', 'x'));
    expect((await service.paymentStatus(client, '5')).consulta).toBe('INDISPONIVEL');
    await expect(service.startCheckout(client, '5', '0b1e2f3a-4b5c-4d6e-9f70-8192a3b4c5d6')).rejects.toMatchObject({ status: 503, code: 'PROVEDOR_INDISPONIVEL' });
    expect(mp.createPreference).not.toHaveBeenCalled();
  });
  test('tentativa anterior só recusada não muda nada; fora do prazo ou sem link entregue nem é consultada', async () => {
    payment = refused; payments(refused); attemptRows = [ready('77')];
    byReference({ 'hj-pag-77': [approved({ status: 'rejected' })] });
    expect((await service.paymentStatus(client, '5')).consulta).toBe('ATUALIZADA');
    expect(sql('UPDATE')).toHaveLength(0);
    mp.searchPayments.mockClear();
    for (const rows of [[ready('77', { expira_em: minutes(-3 * 24 * 60) })], [{ idempotency_key: KEY, result: { estado: 'FALHOU', id_pagamento: '77' } }], []]) {
      attemptRows = rows;
      expect((await service.paymentStatus(client, '5')).consulta).toBe('LOCAL');
    }
    expect(mp.searchPayments).not.toHaveBeenCalled();
  });
  test('reserva já cancelada não aceita aprovação tardia', async () => {
    payment = refused; payments(refused); attemptRows = [ready('77')];
    byReference({ 'hj-pag-77': [approved()] });
    repo.find.mockResolvedValueOnce(reservation).mockResolvedValueOnce({ ...reservation, status_codigo: 'CANCELADA' }).mockResolvedValue(reservation);
    await service.paymentStatus(client, '5');
    expect(sql('UPDATE')).toHaveLength(0);
  });
  test.each([
    ['link vencido além da folga', () => [ready('77', { expira_em: minutes(-10) })], {}, 5, undefined],
    ['link vencido dentro da folga', () => [ready('77', { expira_em: minutes(-1) })], {}, null, undefined],
    ['link vencido com Pix pendente', () => [ready('77', { expira_em: minutes(-10) })], { 'hj-pag-77': [approved({ status: 'pending' })] }, null, undefined],
    ['link antigo sem validade, criado há mais de um dia', () => [ready('77', { expira_em: undefined })], {}, 5, '2026-01-01 00:00:00'],
    ['link antigo sem validade, recente', () => [ready('77', { expira_em: undefined })], {}, null, new Date().toISOString().slice(0, 19).replace('T', ' ')],
    ['preparo interrompido', () => [{ idempotency_key: KEY, result: { estado: 'INICIANDO', id_pagamento: '77', iniciado_em: '2026-01-01T00:00:00Z' } }], {}, 5, undefined],
    ['preparo em andamento', () => [{ idempotency_key: KEY, result: { estado: 'INICIANDO', id_pagamento: '77', iniciado_em: new Date().toISOString() } }], {}, null, undefined],
    ['lançamento preliminar sem checkout', () => [], {}, 5, undefined]
  ])('pendente com %s', async (_name, rows, map, expected, criado) => {
    payment = { id_pagamento: '77', status_codigo: 'PENDENTE', id_status_pagamento: 1, valor: '700.00', criado_em: criado };
    payments(payment); attemptRows = rows(); byReference(map);
    await service.paymentStatus(client, '5');
    expect(updates()).toEqual(expected ? [[expected, '77']] : []);
    if (expected) expect(notes()).toEqual(['Link do Mercado Pago vencido sem pagamento']);
  });
  test('link vencido ainda em conferência não é reaproveitado nem abre outra cobrança', async () => {
    payment = { id_pagamento: '77', status_codigo: 'PENDENTE', id_status_pagamento: 1, valor: '700.00' };
    attemptRows = [ready('77', { expira_em: minutes(-1) })];
    await expect(service.startCheckout(client, '5', KEY)).rejects.toMatchObject({ status: 409, code: 'PAGAMENTO_EM_VERIFICACAO' });
    expect(mp.createPreference).not.toHaveBeenCalled();
  });
  test('link vencido e expirado pela consulta abre uma tentativa nova', async () => {
    let current = { id_pagamento: '70', status_codigo: 'PENDENTE', id_status_pagamento: 1, valor: '700.00' };
    repo.latestPayment.mockImplementation(async () => (sql('INSERT INTO tb_pagamento (').length ? { id_pagamento: '77', status_codigo: 'PENDENTE' } : current));
    tx.execute.mockImplementation(async (q, params) => {
      if (q.startsWith('SELECT idempotency_key')) return [attemptRows];
      if (q.startsWith('UPDATE tb_pagamento SET') && params[4] === '70') current = { ...current, status_codigo: 'EXPIRADO' };
      if (q.startsWith('INSERT INTO tb_pagamento (')) return [{ insertId: 77 }];
      return [{}];
    });
    attemptRows = [{ idempotency_key: '0b1e2f3a-4b5c-4d6e-9f70-8192a3b4c5d6', result: { estado: 'PRONTO', id_pagamento: '70', url: 'https://www.mercadopago.com.br/x', expira_em: minutes(-10) } }];
    expect((await service.startCheckout(client, '5', KEY)).id_pagamento).toBe('77');
    expect(mp.createPreference).toHaveBeenCalledTimes(1);
  });
  describe('antes de cancelar', () => {
    test('pagamentos desligados, reserva inexistente ou de outro usuário: não consulta nada', async () => {
      env.PAYMENTS_ENABLED = false;
      await service.settleBeforeCancel(client, '5');
      env.PAYMENTS_ENABLED = true;
      await service.settleBeforeCancel(other, '5');
      reservation = null;
      await service.settleBeforeCancel(client, '5');
      expect(mp.searchPayments).not.toHaveBeenCalled(); expect(transaction.run).not.toHaveBeenCalled();
    });
    test('link abandonado expira e libera o cancelamento; ADMIN também confere', async () => {
      payment = { id_pagamento: '77', status_codigo: 'PENDENTE', id_status_pagamento: 1, valor: '700.00' };
      attemptRows = [ready('77', { expira_em: minutes(-10) })];
      await service.settleBeforeCancel(admin, '5');
      expect(updates()).toEqual([[5, '77']]);
    });
    test('aprovação tardia confirma a reserva (o cancelamento depois responde 409)', async () => {
      payment = refused; payments(refused); attemptRows = [ready('77')];
      byReference({ 'hj-pag-77': [approved()] });
      await service.settleBeforeCancel(client, '5');
      expect(sql('UPDATE tb_reserva SET')).toHaveLength(1);
    });
    test('sem resposta do provedor: 503 e nada é cancelado', async () => {
      payment = { id_pagamento: '77', status_codigo: 'PENDENTE', id_status_pagamento: 1, valor: '700.00' };
      attemptRows = [ready('77')];
      mp.searchPayments.mockRejectedValue(new ApiError(502, 'PROVEDOR_INDISPONIVEL', 'x'));
      await expect(service.settleBeforeCancel(client, '5')).rejects.toMatchObject({ status: 503, code: 'PROVEDOR_INDISPONIVEL' });
    });
  });
  test('datas do MySQL e ISO são lidas como UTC', () => {
    expect(service.timeOf('2026-12-02 12:00:00')).toBe(Date.parse('2026-12-02T12:00:00Z'));
    expect(service.timeOf('2026-12-02T12:00:00.000-03:00')).toBe(Date.parse('2026-12-02T15:00:00Z'));
    expect(service.timeOf(new Date(5))).toBe(5);
    expect(service.timeOf(null)).toBeNaN();
  });
});

test('configuração pública e utilitários', () => {
  expect(service.config()).toEqual({ habilitado: true, provedor: 'MERCADO_PAGO', modo_teste: true });
  expect(service.cents('12.3')).toBe(1230); expect(service.cents(10.5)).toBe(1050); expect(service.cents('x')).toBeNull();
  expect(service.reference('7')).toBe('hj-pag-7');
  expect(service.evaluate([approved({ status: 'refunded' })], { id_pagamento: '77', valor: '700.00' })).toBeNull();
});

describe('passeio com guia', () => {
  test('checkout de passeio é recusado (409) enquanto o guia não aceitar, sem criar pagamento', async () => {
    tours.forReservation.mockResolvedValue({ id_reserva_guia: '40', status: 'PENDENTE', guia_nome: 'Ana', data_servico: '2099-01-01' });
    await expect(service.startCheckout(client, '5', KEY)).rejects.toMatchObject({ status: 409, code: 'AGUARDANDO_ACEITE_GUIA' });
    expect(sql('INSERT INTO tb_pagamento (')).toHaveLength(0);
    expect(mp.createPreference).not.toHaveBeenCalled();
  });
  test('passeio aceito abre o checkout com o valor da reserva e título do passeio', async () => {
    tours.forReservation.mockResolvedValue({ id_reserva_guia: '40', status: 'CONFIRMADA', guia_nome: 'Ana', data_servico: '2099-01-01' });
    repo.items.mockResolvedValue([]);
    await service.startCheckout(client, '5', KEY);
    const [preference] = mp.createPreference.mock.calls[0];
    expect(preference.items).toEqual([{ id: 'reserva-5', title: 'Passeio #5 - Guia Ana - 2099-01-01', quantity: 1, currency_id: 'BRL', unit_price: 700 }]);
  });
});

describe('disponibilidade por data no checkout', () => {
  const availability = require('../../src/services/availability.service');
  const room = { id_tipo_quarto: '8', quantidade_disponivel: 2 };
  beforeEach(() => {
    reservation.checkout = '2099-01-03';
    repo.items.mockResolvedValue([{ id_tipo_quarto: '8', quantidade: 1, hotel_nome: 'Hotel Horizonte', quarto_nome: 'Suite' }]);
    repo.roomForBooking.mockResolvedValue(room);
  });
  afterEach(() => jest.restoreAllMocks());
  test('bloqueia o quarto antes da reserva e recusa quando ele foi para outro cliente (409)', async () => {
    const occupied = jest.spyOn(availability, 'occupied').mockResolvedValue(new Map([['8', 2]]));
    await expect(service.startCheckout(client, '5', KEY)).rejects.toMatchObject({ status: 409, code: 'QUARTO_SEM_VAGA' });
    expect(repo.roomForBooking).toHaveBeenCalledWith('8', tx, true);
    const lockedFind = repo.find.mock.calls.findIndex(call => call[2] === true);
    expect(repo.roomForBooking.mock.invocationCallOrder[0]).toBeLessThan(repo.find.mock.invocationCallOrder[lockedFind]);
    expect(occupied).toHaveBeenCalledWith(['8'], '2099-01-01', '2099-01-03', { exclude: '5', tx, lock: true });
    expect(sql('INSERT INTO tb_pagamento (')).toHaveLength(0);
    expect(mp.createPreference).not.toHaveBeenCalled();
  });
  test('com vaga (a própria reserva não conta), abre o checkout', async () => {
    jest.spyOn(availability, 'occupied').mockResolvedValue(new Map([['8', 1]]));
    expect(await service.startCheckout(client, '5', KEY)).toMatchObject({ checkout_url: expect.stringContaining('mercadopago') });
    expect(sql('INSERT INTO tb_pagamento (')).toHaveLength(1);
  });
});
