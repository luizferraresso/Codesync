'use strict';
// Regras comuns das decisões humanas (estornos e penalidades) com banco e auditoria simulados.
jest.mock('../../src/audit/transaction', () => ({ run: jest.fn() }));
jest.mock('../../src/services/domain-audit.service', () => ({ record: jest.fn(), independent: jest.fn() }));
jest.mock('../../src/services/restriction.service', () => ({ guard: jest.fn() }));
const transaction = require('../../src/audit/transaction');
const audit = require('../../src/services/domain-audit.service');
const restrictions = require('../../src/services/restriction.service');
const context = require('../../src/audit/context');
const { ApiError } = require('../../src/utils/errors');
const workflow = require('../../src/services/workflow.service');

const admin = { id_usuario: '1', tipo_usuario: 'ADMIN' };
const txWith = rows => ({ execute: jest.fn(async () => [rows]) });
beforeEach(() => jest.resetAllMocks());

test('admin exige ADMIN ativo lido do banco', async () => {
  await expect(workflow.admin(admin, txWith([{ tipo_usuario: 'ADMIN', status: 'ATIVO' }]))).resolves.toMatchObject({ status: 'ATIVO' });
  await expect(workflow.admin(admin, txWith([{ tipo_usuario: 'ADMIN', status: 'BLOQUEADO' }]))).rejects.toMatchObject({ status: 403 });
  await expect(workflow.admin(admin, txWith([{ tipo_usuario: 'CLIENTE', status: 'ATIVO' }]))).rejects.toMatchObject({ status: 403 });
  await expect(workflow.admin(admin, txWith([]))).rejects.toMatchObject({ status: 403 });
});

test('version exige versão positiva e igual à do registro', () => {
  expect(() => workflow.version({ versao: 2 }, 2)).not.toThrow();
  expect(() => workflow.version({ versao: 2 }, 1)).toThrow(expect.objectContaining({ status: 409, code: 'VERSAO_DESATUALIZADA' }));
  for (const value of [undefined, 0, -1, 1.5, '2']) expect(() => workflow.version({ versao: 2 }, value)).toThrow(expect.objectContaining({ status: 422 }));
});

describe('noSelfDecision', () => {
  test('autor ou alvo da ocorrência não decide', async () => {
    await expect(workflow.noSelfDecision(admin, { id_usuario: 1 }, txWith([]))).rejects.toMatchObject({ code: 'CONFLITO_INTERESSE' });
    await expect(workflow.noSelfDecision(admin, { id_usuario: '5', id_usuario_alvo: '1' }, txWith([]))).rejects.toMatchObject({ code: 'CONFLITO_INTERESSE' });
  });
  test('ADMIN dono do guia ou gestor do hotel alvo não decide', async () => {
    await expect(workflow.noSelfDecision(admin, { id_usuario: '5', tipo_alvo: 'GUIA', id_guia_alvo: '3' }, txWith([{ 1: 1 }]))).rejects.toMatchObject({ code: 'CONFLITO_INTERESSE' });
    await expect(workflow.noSelfDecision(admin, { id_usuario: '5', tipo_alvo: 'HOTEL', id_hotel_alvo: '3' }, txWith([{ 1: 1 }]))).rejects.toMatchObject({ code: 'CONFLITO_INTERESSE' });
  });
  test('ADMIN sem vínculo decide', async () => {
    await expect(workflow.noSelfDecision(admin, { id_usuario: '5', tipo_alvo: 'GUIA', id_guia_alvo: '3' }, txWith([]))).resolves.toBeUndefined();
    await expect(workflow.noSelfDecision(admin, { id_usuario: '5', tipo_alvo: 'HOTEL', id_hotel_alvo: '3' }, txWith([]))).resolves.toBeUndefined();
    expect(workflow.same(1, '1')).toBe(true);
  });
});

describe('mutate', () => {
  const tx = { execute: jest.fn() };
  beforeEach(() => transaction.run.mockImplementation(fn => fn(tx)));
  test('executa na transação, aplica a restrição e registra a auditoria', async () => {
    const result = await workflow.mutate(admin, 'PAGAMENTO_ESTORNO', '7', async (_tx, record) => { await record({ a: { after: '1' } }); return 'ok'; }, true);
    expect(result).toBe('ok');
    expect(restrictions.guard).toHaveBeenCalledWith(tx, true);
    expect(audit.record).toHaveBeenCalledWith({ event: 'PAGAMENTO_ESTORNO', entityId: '7', safeChanges: { a: { after: '1' } } }, tx);
  });
  test('negação é auditada como NEGADO e o erro original é propagado', async () => {
    const denied = new ApiError(403, 'ACESSO_NEGADO', 'x');
    await expect(context.run({}, () => workflow.mutate(admin, 'EVENTO', '7', async () => { throw denied; }))).rejects.toBe(denied);
    expect(audit.independent).toHaveBeenCalledWith({ event: 'EVENTO', entityId: '7', result: 'NEGADO', reason: 'ACESSO_NEGADO' });
  });
  test('falha comum é auditada como FALHA', async () => {
    const failure = new ApiError(409, 'ESTADO_INVALIDO', 'x');
    await expect(workflow.mutate(admin, 'EVENTO', null, async () => { throw failure; })).rejects.toBe(failure);
    expect(audit.independent).toHaveBeenCalledWith(expect.objectContaining({ entityId: null, result: 'FALHA' }));
  });
  test('sem auditoria disponível responde 503', async () => {
    audit.independent.mockRejectedValue(new Error('down'));
    await expect(workflow.mutate(admin, 'EVENTO', '7', async () => { throw new ApiError(409, 'X', 'x'); })).rejects.toMatchObject({ status: 503, code: 'AUDITORIA_INDISPONIVEL' });
  });
});
