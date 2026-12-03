'use strict';
// Estornos com provedor e banco simulados: nenhuma chamada sai para o Mercado Pago.
jest.mock('../../src/config/env', () => ({ ...jest.requireActual('../../src/config/env'), MP_EXPECTED_LIVE_MODE: false, MP_EXPECTED_COLLECTOR_ID: '555' }));
jest.mock('../../src/config/database', () => ({ execute: jest.fn() }));
jest.mock('../../src/integrations/mercadopago.client', () => ({
  getPayment: jest.fn(), searchPayments: jest.fn(), listRefunds: jest.fn(), createRefund: jest.fn(), getRefund: jest.fn() }));
jest.mock('../../src/repositories/reservation.repository');
jest.mock('../../src/repositories/tour.repository');
jest.mock('../../src/repositories/professional.repository');
jest.mock('../../src/services/domain-audit.service', () => ({ record: jest.fn(), independent: jest.fn() }));
jest.mock('../../src/services/workflow.service', () => ({
  ...jest.requireActual('../../src/services/workflow.service'), admin: jest.fn(), mutate: jest.fn() }));
const pool = require('../../src/config/database');
const mp = require('../../src/integrations/mercadopago.client');
const reservations = require('../../src/repositories/reservation.repository');
const tours = require('../../src/repositories/tour.repository');
const professional = require('../../src/repositories/professional.repository');
const audit = require('../../src/services/domain-audit.service');
const workflow = require('../../src/services/workflow.service');
const service = require('../../src/services/refund.service');

const admin = { id_usuario: '1', tipo_usuario: 'ADMIN' }, client = { id_usuario: '2', tipo_usuario: 'CLIENTE' };
const other = { id_usuario: '9', tipo_usuario: 'CLIENTE' };
const reservation = { id_reserva: '5', id_usuario: '2', valor_total: '100.00', id_status_reserva: 2 };
const paidRow = { id_pagamento: '7', valor: '100.00', transacao_externa_id: '42', status_codigo: 'APROVADO' };
const provider = (extra = {}) => ({ id: '42', status: 'approved', external_reference: 'hj-pag-7', transaction_amount: 100,
  currency_id: 'BRL', live_mode: false, collector_id: '555', transaction_amount_refunded: 0, ...extra });
const refundRow = (extra = {}) => ({ id_estorno: '3', id_reserva: '5', id_pagamento: '7', id_solicitante: '2', motivo: 'Viagem cancelada',
  versao: 1, valor_centavos: 10000, moeda: 'BRL', decisao: 'PENDENTE', execucao: 'NAO_INICIADA', transacao_externa_id: '42',
  recebedor_id: '555', live_mode: 0, chave_provedor: 'k', tentativa: null, lease_ate: null, ...extra });
let tx, store;
const sql = text => tx.execute.mock.calls.filter(([q]) => q.includes(text));

beforeEach(() => {
  jest.resetAllMocks();
  store = { estorno: null };
  tx = { execute: jest.fn(async (q, p) => {
    if (q.startsWith('SELECT * FROM tb_estorno WHERE id_pagamento')) return [[]];
    if (q.startsWith('INSERT INTO tb_estorno (')) { store.estorno = refundRow(); return [{ insertId: 3 }]; }
    if (q.startsWith('SELECT * FROM tb_estorno WHERE id_estorno')) return [[store.estorno]];
    if (q.startsWith('UPDATE tb_estorno SET decisao')) { Object.assign(store.estorno, { decisao: p[0], motivo_decisao: p[1], versao: store.estorno.versao + 1 }); return [{}]; }
    if (q.startsWith("UPDATE tb_estorno SET execucao='PROCESSANDO'")) { Object.assign(store.estorno, { execucao: 'PROCESSANDO', tentativa: p[0] }); return [{}]; }
    if (q.startsWith('UPDATE tb_estorno SET execucao=?')) { Object.assign(store.estorno, { execucao: p[0], erro_codigo: p[1], lease_ate: null }); return [{}]; }
    if (q.includes('UNION ALL')) return [[]];
    return [[]];
  }) };
  workflow.mutate.mockImplementation(async (_user, _event, _id, fn) => fn(tx, async changes => audit.record({ safeChanges: changes }, tx)));
  reservations.find.mockResolvedValue(reservation);
  reservations.paymentById.mockResolvedValue(paidRow);
  reservations.paymentStatusId.mockResolvedValue(4);
  reservations.statusId.mockResolvedValue(3);
  tours.forReservation.mockResolvedValue(null);
  pool.execute.mockImplementation(async q => {
    if (q.includes('FROM tb_estorno WHERE id_reserva')) return [[]];
    if (q.includes('FROM tb_pagamento p')) return [[paidRow]];
    if (q.includes('FROM tb_estorno ORDER BY')) return [[refundRow({ chave_provedor: 'segredo' })]];
    if (q.includes('FROM tb_estorno WHERE id_estorno')) return [[refundRow()]];
    if (q.includes('FROM tb_estorno_historico')) return [[{ id: 1, decisao: 'PENDENTE' }]];
    return [[]];
  });
  mp.getPayment.mockResolvedValue(provider());
  mp.searchPayments.mockResolvedValue([]);
});

describe('pedido de estorno', () => {
  test('titular pede estorno de pagamento aprovado e conferido no provedor', async () => {
    const result = await service.request(client, '5', { motivo: 'Viagem cancelada' });
    expect(result).toMatchObject({ id_estorno: '3', decisao: 'PENDENTE', valor_centavos: 10000 });
    expect(result).not.toHaveProperty('chave_provedor');
    expect(sql('INSERT INTO tb_estorno_historico')).toHaveLength(1);
    expect(audit.record).toHaveBeenCalled();
  });
  test('pedido existente é devolvido sem criar outro', async () => {
    pool.execute.mockImplementation(async q => q.includes('FROM tb_estorno WHERE id_reserva') ? [[refundRow()]] : [[]]);
    expect(await service.request(client, '5', { motivo: 'x' })).toMatchObject({ id_estorno: '3' });
    expect(mp.getPayment).not.toHaveBeenCalled();
  });
  test('terceiro sem vínculo recebe 404 e reserva inexistente também', async () => {
    tours.forReservation.mockResolvedValue(null);
    await expect(service.request(other, '5', { motivo: 'x' })).rejects.toMatchObject({ status: 404 });
    reservations.find.mockResolvedValue(null);
    await expect(service.request(client, '5', { motivo: 'x' })).rejects.toMatchObject({ status: 404 });
  });
  test('gestor do hotel e guia do passeio enxergam o pedido', async () => {
    const gestor = { id_usuario: '8', tipo_usuario: 'GESTOR_HOSPEDAGEM' }, guia = { id_usuario: '6', tipo_usuario: 'GUIA' };
    pool.execute.mockImplementation(async q => q.includes('DISTINCT q.id_hotel') ? [[{ id_hotel: '4' }]] : q.includes('FROM tb_estorno WHERE id_reserva') ? [[refundRow()]] : [[]]);
    professional.managesHotel.mockResolvedValue(true);
    expect(await service.get(gestor, '5')).toMatchObject({ id_estorno: '3' });
    tours.forReservation.mockResolvedValue({ id_guia: '11' });
    professional.ownGuide.mockResolvedValue({ id_guia: '11' });
    expect(await service.get(guia, '5')).toMatchObject({ id_estorno: '3' });
  });
  test('sem pagamento aprovado único não há estorno', async () => {
    pool.execute.mockImplementation(async q => q.includes('FROM tb_pagamento p') ? [[]] : [[]]);
    await expect(service.request(client, '5', { motivo: 'x' })).rejects.toMatchObject({ code: 'PAGAMENTO_NAO_REEMBOLSAVEL' });
    pool.execute.mockImplementation(async q => q.includes('FROM tb_pagamento p') ? [[paidRow, { ...paidRow, id_pagamento: '8' }]] : [[]]);
    await expect(service.request(client, '5', { motivo: 'x' })).rejects.toMatchObject({ code: 'MULTIPLAS_COBRANCAS' });
  });
  test('valor divergente do total da reserva é recusado', async () => {
    reservations.find.mockResolvedValue({ ...reservation, valor_total: '90.00' });
    await expect(service.request(client, '5', { motivo: 'x' })).rejects.toMatchObject({ code: 'PAGAMENTO_NAO_REEMBOLSAVEL' });
  });
  test('pagamento não capturado ou de outro recebedor exige conciliação', async () => {
    mp.getPayment.mockResolvedValue(provider({ status: 'in_process' }));
    await expect(service.request(client, '5', { motivo: 'x' })).rejects.toMatchObject({ code: 'PAGAMENTO_NAO_REEMBOLSAVEL' });
    mp.getPayment.mockResolvedValue(provider({ collector_id: '999' }));
    await expect(service.request(client, '5', { motivo: 'x' })).rejects.toMatchObject({ code: 'PAGAMENTO_DIVERGENTE' });
  });
  test('outra cobrança aprovada na mesma reserva bloqueia o pedido', async () => {
    mp.searchPayments.mockResolvedValue([provider({ id: '43' })]);
    await expect(service.request(client, '5', { motivo: 'x' })).rejects.toMatchObject({ code: 'MULTIPLAS_COBRANCAS' });
  });
  test('pagamento alterado durante o pedido é recusado', async () => {
    reservations.paymentById.mockResolvedValue({ ...paidRow, status_codigo: 'ESTORNADO' });
    await expect(service.request(client, '5', { motivo: 'x' })).rejects.toMatchObject({ code: 'ESTADO_INVALIDO' });
  });
});

describe('fila e histórico', () => {
  test('somente ADMIN vê a fila e o histórico, sem dados do provedor', async () => {
    await expect(service.list(client)).rejects.toMatchObject({ status: 403 });
    await expect(service.detail(client, '3')).rejects.toMatchObject({ status: 403 });
    const [first] = await service.list(admin);
    expect(first).not.toHaveProperty('chave_provedor');
    expect((await service.detail(admin, '3')).historico).toHaveLength(1);
  });
  test('pedido inexistente responde 404', async () => {
    pool.execute.mockResolvedValue([[]]);
    await expect(service.detail(admin, '99')).rejects.toMatchObject({ status: 404 });
  });
});

describe('decisão humana', () => {
  const decision = { decisao: 'APROVADA', motivo: 'Cliente comprovou o cancelamento', versao_esperada: 1 };
  test('outro ADMIN autoriza com a versão esperada e registra histórico', async () => {
    store.estorno = refundRow();
    expect(await service.decide(admin, '3', decision)).toMatchObject({ decisao: 'APROVADA', versao: 2 });
    expect(workflow.admin).toHaveBeenCalled();
    expect(sql('INSERT INTO tb_estorno_historico')).toHaveLength(1);
  });
  test('ADMIN não decide o próprio pedido nem a própria reserva', async () => {
    store.estorno = refundRow({ id_solicitante: '1' });
    await expect(service.decide(admin, '3', decision)).rejects.toMatchObject({ code: 'CONFLITO_INTERESSE' });
    store.estorno = refundRow();
    reservations.find.mockResolvedValue({ ...reservation, id_usuario: '1' });
    await expect(service.decide(admin, '3', decision)).rejects.toMatchObject({ code: 'CONFLITO_INTERESSE' });
  });
  test('ADMIN que gerencia o hotel ou é o guia do serviço não decide', async () => {
    store.estorno = refundRow();
    const base = tx.execute.getMockImplementation();
    tx.execute.mockImplementation(async (q, p) => q.includes('UNION ALL') ? [[{ 1: 1 }]] : base(q, p));
    await expect(service.decide(admin, '3', decision)).rejects.toMatchObject({ code: 'CONFLITO_INTERESSE' });
  });
  test('repetição idêntica não altera; versão antiga e pedido já autorizado são recusados', async () => {
    store.estorno = refundRow({ decisao: 'APROVADA', motivo_decisao: decision.motivo });
    expect(await service.decide(admin, '3', decision)).toMatchObject({ decisao: 'APROVADA' });
    expect(sql('UPDATE tb_estorno SET decisao')).toHaveLength(0);
    store.estorno = refundRow({ versao: 2 });
    await expect(service.decide(admin, '3', decision)).rejects.toMatchObject({ code: 'VERSAO_DESATUALIZADA' });
    store.estorno = refundRow({ decisao: 'APROVADA', motivo_decisao: 'outro' });
    await expect(service.decide(admin, '3', decision)).rejects.toMatchObject({ code: 'ESTADO_INVALIDO' });
  });
});

describe('execução do estorno', () => {
  const approvedRefund = { id: 'r1', payment_id: '42', status: 'approved', amount: 100 };
  beforeEach(() => { store.estorno = refundRow({ decisao: 'APROVADA' }); });
  test('sem autorização não executa', async () => {
    store.estorno = refundRow();
    await expect(service.execute(admin, '3')).rejects.toMatchObject({ code: 'AUTORIZACAO_OBRIGATORIA' });
    expect(mp.createRefund).not.toHaveBeenCalled();
  });
  test('estorno confirmado pelo provedor cancela a reserva e marca o pagamento como estornado', async () => {
    mp.getPayment.mockResolvedValueOnce(provider()).mockResolvedValueOnce(provider({ status: 'refunded', transaction_amount_refunded: 100 }));
    mp.listRefunds.mockResolvedValue([]);
    mp.createRefund.mockResolvedValue(approvedRefund);
    mp.getRefund.mockResolvedValue(approvedRefund);
    expect(await service.execute(admin, '3')).toMatchObject({ execucao: 'CONFIRMADA' });
    expect(mp.createRefund).toHaveBeenCalledWith('42', 'k');
    expect(sql('UPDATE tb_pagamento SET id_status_pagamento')).toHaveLength(1);
    expect(sql('UPDATE tb_reserva SET id_status_reserva')).toHaveLength(1);
    expect(tours.cancelForReservation).toHaveBeenCalledWith('5', tx);
  });
  test('conciliação só consulta e reconhece estorno já feito, sem novo envio', async () => {
    mp.getPayment.mockResolvedValueOnce(provider()).mockResolvedValueOnce(provider({ status: 'refunded', transaction_amount_refunded: 100 }));
    mp.listRefunds.mockResolvedValue([approvedRefund]);
    mp.getRefund.mockResolvedValue(approvedRefund);
    expect(await service.execute(admin, '3', true)).toMatchObject({ execucao: 'CONFIRMADA' });
    expect(mp.createRefund).not.toHaveBeenCalled();
  });
  test('devolução parcial exige conciliação', async () => {
    mp.listRefunds.mockResolvedValue([{ ...approvedRefund, amount: 50 }]);
    expect(await service.execute(admin, '3')).toMatchObject({ execucao: 'CONCILIACAO_NECESSARIA', erro_codigo: 'CONCILIACAO_NECESSARIA' });
    expect(mp.createRefund).not.toHaveBeenCalled();
  });
  test('recusa do provedor vira FALHA; erro ambíguo vira RESULTADO_DESCONHECIDO', async () => {
    mp.listRefunds.mockResolvedValue([]);
    mp.createRefund.mockRejectedValueOnce(Object.assign(new Error('x'), { status: 502, code: 'PROVEDOR_RECUSOU', providerCode: '400' }));
    expect(await service.execute(admin, '3')).toMatchObject({ execucao: 'FALHA', erro_codigo: 'MP_400' });
    store.estorno = refundRow({ decisao: 'APROVADA' });
    mp.createRefund.mockRejectedValueOnce(Object.assign(new Error('x'), { status: 503, code: 'PROVEDOR_INDISPONIVEL', ambiguous: true }));
    expect(await service.execute(admin, '3')).toMatchObject({ execucao: 'RESULTADO_DESCONHECIDO' });
  });
  test('estorno em andamento, conciliação pendente e já confirmado são tratados sem reenvio', async () => {
    store.estorno = refundRow({ decisao: 'APROVADA', lease_ate: new Date(Date.now() + 60000) });
    await expect(service.execute(admin, '3')).rejects.toMatchObject({ code: 'ESTORNO_EM_ANDAMENTO' });
    store.estorno = refundRow({ decisao: 'APROVADA', execucao: 'CONCILIACAO_NECESSARIA' });
    await expect(service.execute(admin, '3')).rejects.toMatchObject({ code: 'CONCILIACAO_NECESSARIA' });
    store.estorno = refundRow({ decisao: 'APROVADA', execucao: 'CONFIRMADA' });
    expect(await service.execute(admin, '3')).toMatchObject({ execucao: 'CONFIRMADA' });
    expect(mp.getPayment).not.toHaveBeenCalled();
  });
  test('confirmação divergente depois do envio exige conciliação', async () => {
    mp.listRefunds.mockResolvedValue([]);
    mp.createRefund.mockResolvedValue(approvedRefund);
    mp.getRefund.mockResolvedValue({ ...approvedRefund, amount: 50 });
    mp.getPayment.mockResolvedValue(provider());
    expect(await service.execute(admin, '3')).toMatchObject({ execucao: 'CONCILIACAO_NECESSARIA', erro_codigo: 'REFUND_DIVERGENTE' });
  });
});
