jest.mock('../../src/services/restriction.service',()=>({...jest.requireActual('../../src/services/restriction.service'),guard:async()=>{},assertAllowed:async()=>{},blocked:async()=>false,reservationAllowed:async()=>true}));
'use strict';
// Regras do passeio com guia, com repositórios simulados. Concorrência e transação reais: tests/db/tours.db.test.js.
jest.mock('../../src/config/database', () => ({ execute: jest.fn(), getConnection: jest.fn() }));
jest.mock('../../src/audit/transaction', () => ({ run: jest.fn() }));
jest.mock('../../src/services/domain-audit.service', () => ({ record: jest.fn(), independent: jest.fn() }));
jest.mock('../../src/repositories/tour.repository');
jest.mock('../../src/repositories/reservation.repository');
jest.mock('../../src/repositories/professional.repository');
jest.mock('../../src/services/reservation-context.service',()=>({capture:jest.fn()}));
jest.mock('../../src/services/reservation.service', () => ({ ...jest.requireActual('../../src/services/reservation.service'), detail: jest.fn() }));
const crypto = require('crypto');
const transaction = require('../../src/audit/transaction');
const audit = require('../../src/services/domain-audit.service');
const tours = require('../../src/repositories/tour.repository');
const reservations = require('../../src/repositories/reservation.repository');
const professional = require('../../src/repositories/professional.repository');
const reservationService = require('../../src/services/reservation.service');
const service = require('../../src/services/tour.service');

const client = { id_usuario: '2', tipo_usuario: 'CLIENTE' };
const guideUser = { id_usuario: '7', tipo_usuario: 'GUIA' };
const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const KEY = '11111111-1111-4111-8111-111111111111';
const guide = (extra = {}) => ({ id_guia: '3', id_usuario: '7', nome: 'Ana Guia', tipo_guia: 'INTERNO', status: 'ATIVO', status_aprovacao: 'APROVADO',
  estado_publicacao: 'APROVADA', publicado_legado: 0, valor_diaria: '180.50', ...extra });
const input = (extra = {}) => ({ id_guia: '3', data_servico: day(3), quantidade_pessoas: 2, horario_inicio: '09:00', horario_fim: '12:00', observacoes: 'Trilha', ...extra });
const booking = (extra = {}) => ({ id_reserva_guia: '40', id_reserva: '90', id_guia: '3', data_servico: day(3), status: 'PENDENTE',
  id_usuario: '2', id_status_reserva: '1', reserva_status: 'PENDENTE', ...extra });
let tx, prior;

beforeEach(() => {
  jest.resetAllMocks();
  prior = [];
  tx = { execute: jest.fn(async sql => {
    if (sql.includes('FROM tb_idempotencia_profissional')) return [prior];
    if (sql.startsWith('INSERT INTO tb_reserva ') || sql.includes('INSERT INTO tb_reserva (')) return [{ insertId: 90 }];
    return [[]];
  }) };
  transaction.run.mockImplementation(fn => fn(tx));
  audit.record.mockResolvedValue(); audit.independent.mockResolvedValue();
  reservations.statusId.mockImplementation(async code => ({ PENDENTE: '1', CANCELADA: '4' }[code]));
  reservations.anyPayment.mockResolvedValue(false);
  professional.activeGuide.mockResolvedValue(true);
  tours.lockGuide.mockResolvedValue(guide());
  tours.guideOfUser.mockResolvedValue(guide());
  tours.dayTaken.mockResolvedValue(false);
  tours.openRequestOf.mockResolvedValue(false);
  tours.pendingCount.mockResolvedValue(0);
  tours.insert.mockResolvedValue('40');
  tours.booking.mockResolvedValue(booking());
  tours.pendingSameDay.mockResolvedValue([]);
  tours.forGuide.mockResolvedValue([]);
  reservationService.detail.mockImplementation(async (_user, id) => ({ id_reserva: id }));
});

describe('solicitação do passeio', () => {
  test('cria a reserva do passeio com a diária do guia, contratação PENDENTE, histórico, idempotência e auditoria', async () => {
    expect(await service.request(client, input(), KEY)).toEqual({ id_reserva: '90' });
    const insert = tx.execute.mock.calls.find(([sql]) => sql.includes('INSERT INTO tb_reserva ('));
    expect(insert[1]).toEqual(['2', '1', expect.stringMatching(/^HJ-[0-9A-F]{24}$/), day(3), day(4), 2, '180.50', 'Trilha']);
    expect(tours.insert).toHaveBeenCalledWith({ id_reserva: '90', id_guia: '3', data_servico: day(3), horario_inicio: '09:00', horario_fim: '12:00', valor: '180.50' }, tx);
    expect(tours.lockUser).toHaveBeenCalledWith('2', tx);
    expect(tours.lockGuide).toHaveBeenCalledWith('3', tx);
    expect(tx.execute.mock.calls.some(([sql]) => sql.includes('INSERT INTO tb_idempotencia_profissional'))).toBe(true);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ event: 'PASSEIO_SOLICITADO', entityId: '90', subjectId: '2',
      safeChanges: expect.objectContaining({ valor_total: { after: '180.50' }, observacoes: { after: true } }) }), tx);
  });
  test('sem mensagem, a auditoria não marca observações', async () => {
    await service.request(client, input({ observacoes: undefined, horario_inicio: undefined, horario_fim: undefined }), KEY);
    expect(audit.record.mock.calls[0][0].safeChanges.observacoes).toBeUndefined();
  });
  test.each([[0], [-1], [181]])('data fora da janela (%i dias) é recusada antes da transação', async offset => {
    await expect(service.request(client, input({ data_servico: day(offset) }), KEY)).rejects.toMatchObject({ status: 422, code: 'DATA_INVALIDA' });
    expect(transaction.run).not.toHaveBeenCalled();
  });
  test('repetição com a mesma chave e os mesmos dados devolve a mesma reserva sem gravar de novo', async () => {
    const print = crypto.createHash('sha256').update(`passeio:2:${JSON.stringify(Object.keys(input()).sort().map(k => [k, input()[k] ?? null]))}`).digest();
    prior = [{ request_fingerprint: print, result: JSON.stringify({ id_reserva: '55' }) }];
    expect(await service.request(client, input(), KEY)).toEqual({ id_reserva: '55' });
    expect(tours.insert).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });
  test('mesma chave com outros dados responde 409', async () => {
    prior = [{ request_fingerprint: Buffer.alloc(32), result: { id_reserva: '55' } }];
    await expect(service.request(client, input(), KEY)).rejects.toMatchObject({ status: 409, code: 'IDEMPOTENCIA_CONFLITO' });
  });
  test.each([
    ['inexistente', null],
    ['externo', guide({ tipo_guia: 'EXTERNO' })],
    ['sem conta', guide({ id_usuario: null })],
    ['inativo', guide({ status: 'INATIVO' })],
    ['não aprovado', guide({ status_aprovacao: 'PENDENTE' })],
    ['não publicado', guide({ estado_publicacao: 'ENVIADA' })],
    ['sem diária', guide({ valor_diaria: null })],
    ['diária zero', guide({ valor_diaria: '0.00' })]
  ])('guia %s não pode ser contratado (404 auditado como negado)', async (_name, row) => {
    tours.lockGuide.mockResolvedValue(row);
    await expect(service.request(client, input(), KEY)).rejects.toMatchObject({ status: 404, code: 'GUIA_INDISPONIVEL' });
    expect(audit.independent).toHaveBeenCalledWith(expect.objectContaining({ event: 'PASSEIO_SOLICITADO', result: 'NEGADO' }));
  });
  test('guia legado publicado é aceito', async () => {
    tours.lockGuide.mockResolvedValue(guide({ estado_publicacao: null, publicado_legado: 1 }));
    await expect(service.request(client, input(), KEY)).resolves.toEqual({ id_reserva: '90' });
  });
  test('conta do guia desativada responde 404', async () => {
    professional.activeGuide.mockResolvedValue(false);
    await expect(service.request(client, input(), KEY)).rejects.toMatchObject({ status: 404 });
  });
  test('o guia não contrata a si mesmo', async () => {
    await expect(service.request(guideUser, input(), KEY)).rejects.toMatchObject({ status: 422, code: 'CONTRATACAO_PROPRIA' });
  });
  test.each([
    ['dia ocupado', () => tours.dayTaken.mockResolvedValue(true), 'GUIA_OCUPADO'],
    ['solicitação repetida', () => tours.openRequestOf.mockResolvedValue(true), 'SOLICITACAO_DUPLICADA'],
    ['limite de pendentes', () => tours.pendingCount.mockResolvedValue(service.MAX_PENDING), 'LIMITE_SOLICITACOES']
  ])('%s responde 409 sem gravar', async (_name, arrange, code) => {
    arrange();
    await expect(service.request(client, input(), KEY)).rejects.toMatchObject({ status: 409, code });
    expect(tours.insert).not.toHaveBeenCalled();
    expect(audit.independent).toHaveBeenCalledWith(expect.objectContaining({ result: 'FALHA', reason: code }));
  });
  test('falha da auditoria de falha vira 503', async () => {
    tours.dayTaken.mockResolvedValue(true);
    audit.independent.mockRejectedValue(new Error('db'));
    await expect(service.request(client, input(), KEY)).rejects.toMatchObject({ status: 503, code: 'AUDITORIA_INDISPONIVEL' });
  });
});

describe('resposta do guia', () => {
  test('somente perfil GUIA responde', async () => {
    await expect(service.accept(client, '40')).rejects.toMatchObject({ status: 403 });
  });
  test('contratação de outro guia ou inexistente responde 404 (sem revelar)', async () => {
    tours.booking.mockResolvedValue(booking({ id_guia: '99' }));
    await expect(service.accept(guideUser, '40')).rejects.toMatchObject({ status: 404 });
    tours.booking.mockResolvedValue(null);
    await expect(service.refuse(guideUser, '40')).rejects.toMatchObject({ status: 404 });
    tours.guideOfUser.mockResolvedValue(null);
    await expect(service.release(guideUser, '40')).rejects.toMatchObject({ status: 404 });
  });
  test('aceite confirma a contratação, bloqueia guia antes da reserva e recusa as outras do mesmo dia', async () => {
    tours.pendingSameDay.mockResolvedValue(['41', '42']);
    tours.booking.mockImplementation(async id => ({ 40: booking(), 41: booking({ id_reserva_guia: '41', id_reserva: '91', id_usuario: '5' }),
      42: booking({ id_reserva_guia: '42', id_reserva: '92', status: 'CANCELADA' }) }[id]));
    tours.forGuide.mockResolvedValue([{ id_reserva_guia: '40', id_reserva: '90', data_servico: day(3), status: 'CONFIRMADA', reserva_status: 'PENDENTE',
      quantidade_hospedes: 2, cliente_nome: 'Maria Souza', cliente_email: 'm@example.test', valor: '180.50' }]);
    const view = await service.accept(guideUser, '40');
    expect(view).toMatchObject({ id_contratacao: '40', situacao: 'AGUARDANDO_PAGAMENTO', cliente: { nome: 'Maria' } });
    expect(view.cliente.email).toBeUndefined();
    expect(tours.lockGuide.mock.invocationCallOrder[0]).toBeLessThan(tours.booking.mock.invocationCallOrder[1]);
    expect(tours.setStatus).toHaveBeenCalledWith('40', 'CONFIRMADA', tx);
    expect(tours.setStatus).toHaveBeenCalledWith('41', 'CANCELADA', tx);
    expect(tours.setStatus).not.toHaveBeenCalledWith('42', 'CANCELADA', tx);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ event: 'PASSEIO_ACEITO', entityId: '90' }), tx);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ event: 'PASSEIO_RECUSADO', entityId: '91', subjectId: '5',
      safeChanges: { id_status_reserva: { before: '1', after: '4' } } }), tx);
  });
  test.each([
    ['já respondida', booking({ status: 'CONFIRMADA' }), 'ESTADO_INVALIDO'],
    ['reserva cancelada', booking({ reserva_status: 'CANCELADA' }), 'ESTADO_INVALIDO'],
    ['data vencida', booking({ data_servico: day(0) }), 'SOLICITACAO_VENCIDA']
  ])('aceite recusado: %s', async (_name, row, code) => {
    tours.booking.mockResolvedValue(row);
    await expect(service.accept(guideUser, '40')).rejects.toMatchObject({ status: 409, code });
  });
  test('aceite com o dia já ocupado responde 409', async () => {
    tours.dayTaken.mockResolvedValue(true);
    await expect(service.accept(guideUser, '40')).rejects.toMatchObject({ status: 409, code: 'GUIA_OCUPADO' });
    expect(tours.setStatus).not.toHaveBeenCalled();
  });
  test('recusa encerra a contratação e a reserva do passeio', async () => {
    await service.refuse(guideUser, '40');
    expect(tours.setStatus).toHaveBeenCalledWith('40', 'CANCELADA', tx);
    expect(tx.execute).toHaveBeenCalledWith('UPDATE tb_reserva SET id_status_reserva=? WHERE id_reserva=?', ['4', '90']);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ event: 'PASSEIO_RECUSADO' }), tx);
  });
  test('recusa de solicitação já aceita responde 409', async () => {
    tours.booking.mockResolvedValue(booking({ status: 'CONFIRMADA' }));
    await expect(service.refuse(guideUser, '40')).rejects.toMatchObject({ status: 409 });
  });
  test('liberação só de passeio aceito, não pago e sem tentativa de pagamento', async () => {
    tours.booking.mockResolvedValue(booking({ status: 'CONFIRMADA' }));
    await service.release(guideUser, '40');
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ event: 'PASSEIO_LIBERADO_PELO_GUIA' }), tx);
    reservations.anyPayment.mockResolvedValue(true);
    await expect(service.release(guideUser, '40')).rejects.toMatchObject({ status: 409, code: 'PAGAMENTO_INICIADO' });
    tours.booking.mockResolvedValue(booking({ status: 'CONFIRMADA', reserva_status: 'CONFIRMADA' }));
    await expect(service.release(guideUser, '40')).rejects.toMatchObject({ status: 409, code: 'PASSEIO_PAGO' });
    tours.booking.mockResolvedValue(booking());
    await expect(service.release(guideUser, '40')).rejects.toMatchObject({ status: 409, code: 'ESTADO_INVALIDO' });
  });
  test('liberação de passeio já pago não altera a reserva confirmada', async () => {
    tours.booking.mockResolvedValue(booking({ status: 'CONFIRMADA', reserva_status: 'CONFIRMADA' }));
    await expect(service.release(guideUser, '40')).rejects.toMatchObject({ code: 'PASSEIO_PAGO' });
    expect(tx.execute.mock.calls.some(([sql]) => sql.startsWith('UPDATE tb_reserva SET'))).toBe(false);
  });
});

describe('listagens', () => {
  test('lista do guia: só perfil GUIA; sem ficha, vazia; contatos só depois do pagamento', async () => {
    await expect(service.listForGuide(client)).rejects.toMatchObject({ status: 403 });
    tours.guideOfUser.mockResolvedValueOnce(null);
    expect(await service.listForGuide(guideUser)).toEqual([]);
    const base = { id_reserva: '90', data_servico: day(3), quantidade_hospedes: '2', cliente_nome: 'Maria Souza', cliente_email: 'm@example.test', cliente_telefone: '11999990000' };
    tours.forGuide.mockResolvedValue([
      { ...base, id_reserva_guia: '1', status: 'PENDENTE', reserva_status: 'PENDENTE' },
      { ...base, id_reserva_guia: '2', status: 'CONFIRMADA', reserva_status: 'CONFIRMADA' },
      { ...base, id_reserva_guia: '3', status: 'CANCELADA', reserva_status: 'CANCELADA' },
      { ...base, id_reserva_guia: '4', status: 'PENDENTE', reserva_status: 'PENDENTE', data_servico: day(-1) }
    ]);
    const rows = await service.listForGuide(guideUser);
    expect(rows.map(r => r.situacao)).toEqual(['AGUARDANDO_ACEITE', 'PAGA', 'CANCELADA', 'VENCIDA']);
    expect(rows[0].cliente).toEqual({ nome: 'Maria' });
    expect(rows[1].cliente).toEqual({ nome: 'Maria Souza', email: 'm@example.test', telefone: '11999990000' });
    expect(rows[0].pessoas).toBe(2);
  });
  test('reservas do cliente ganham o bloco passeio; contato do guia só com a reserva paga', async () => {
    const row = { id_reserva_guia: '40', id_reserva: '90', id_guia: '3', guia_nome: 'Ana', data_servico: day(3), status: 'CONFIRMADA',
      valor: '180.50', guia_email: 'ana@example.test', guia_telefone: '1133334444' };
    tours.forReservations.mockResolvedValue([row]);
    const [pending, other] = await service.attach([{ id_reserva: '90', status_codigo: 'PENDENTE' }, { id_reserva: '10', status_codigo: 'PENDENTE' }]);
    expect(pending.passeio).toMatchObject({ id_contratacao: '40', situacao: 'AGUARDANDO_PAGAMENTO', contato_guia: null });
    expect(other.passeio).toBeUndefined();
    const [paid] = await service.attach([{ id_reserva: '90', status_codigo: 'CONFIRMADA' }]);
    expect(paid.passeio.contato_guia).toEqual({ email: 'ana@example.test', telefone: '1133334444' });
  });
  test('situação derivada', () => {
    expect(service.situation('PENDENTE', 'PENDENTE', day(2))).toBe('AGUARDANDO_ACEITE');
    expect(service.situation('CONFIRMADA', 'PENDENTE', day(2))).toBe('AGUARDANDO_PAGAMENTO');
    expect(service.situation('CONFIRMADA', 'PENDENTE', day(0))).toBe('VENCIDA');
    expect(service.situation('CONFIRMADA', 'CONFIRMADA', day(-3))).toBe('PAGA');
    expect(service.situation('PENDENTE', 'CANCELADA', day(2))).toBe('CANCELADA');
  });
});
test('limite de pendentes considera só datas futuras', async () => {
  await service.request(client, input(), KEY);
  expect(tours.pendingCount).toHaveBeenCalledWith('2', new Date().toISOString().slice(0, 10), tx);
});
