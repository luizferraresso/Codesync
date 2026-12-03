'use strict';

jest.mock('../../src/config/database', () => ({ execute: jest.fn() }));
jest.mock('../../src/audit/transaction', () => ({ run: jest.fn() }));
jest.mock('../../src/services/domain-audit.service', () => ({ record: jest.fn() }));
const pool = require('../../src/config/database');
const transaction = require('../../src/audit/transaction');
const audit = require('../../src/services/domain-audit.service');
const { buscarHoteis } = require('../../src/services/chatbot-database.service');
const { registrarConversa, buscarHistorico } = require('../../src/services/sac-atendimento.service');

const reply = { assunto: 'OUTROS', resposta: 'Resposta de teste', modo: 'faq' };
beforeEach(() => jest.resetAllMocks());

test('SAC usa as mesmas condições de publicação do catálogo atual', async () => {
  pool.execute.mockResolvedValueOnce([[{ nome: 'Hotel publicado' }]]);
  expect(await buscarHoteis('Uberlândia')).toEqual([{ nome: 'Hotel publicado' }]);
  const [sql, params] = pool.execute.mock.calls[0];
  expect(sql).toContain("h.status='ATIVO'");
  expect(sql).toContain("h.estado_publicacao='APROVADA'");
  expect(sql).toContain("q.estado_publicacao='APROVADA'");
  expect(sql).toContain('h.publicado_legado=1');
  expect(sql).toContain('q.publicado_legado=1');
  expect(sql).toContain('e.cidade = ?');
  expect(params).toEqual(['Uberlândia']);
});

test('criação do atendimento e das duas mensagens utiliza a mesma transação e auditoria sem conteúdo', async () => {
  const tx = { execute: jest.fn()
    .mockResolvedValueOnce([{ insertId: 17 }])
    .mockResolvedValueOnce([{ insertId: 21 }])
    .mockResolvedValueOnce([{ insertId: 22 }]) };
  transaction.run.mockImplementation(fn => fn(tx));
  expect(await registrarConversa('5', 'Pergunta privada', reply)).toBe(17);
  expect(audit.record.mock.calls.map(([event]) => event.event)).toEqual([
    'ATENDIMENTO_CRIADO', 'MENSAGEM_CRIADO', 'MENSAGEM_CRIADO'
  ]);
  expect(audit.record.mock.calls.map(([event]) => event.entityId)).toEqual([17, 21, 22]);
  for (const [event, connection] of audit.record.mock.calls) {
    expect(connection).toBe(tx);
    expect(event.subjectId).toBe('5');
    expect(JSON.stringify(event)).not.toMatch(/Pergunta privada|Resposta de teste/);
  }
});

test('continuação não cria outro atendimento e exige a propriedade da conversa', async () => {
  const tx = { execute: jest.fn()
    .mockResolvedValueOnce([[{ id_atendimento: 17 }]])
    .mockResolvedValueOnce([{ insertId: 23 }])
    .mockResolvedValueOnce([{ insertId: 24 }]) };
  transaction.run.mockImplementation(fn => fn(tx));
  expect(await registrarConversa('5', 'Outra pergunta', reply, 17)).toBe(17);
  expect(tx.execute.mock.calls[0][0]).toContain('FOR UPDATE');
  expect(tx.execute.mock.calls[0][1]).toEqual([17, '5']);
  expect(audit.record.mock.calls.map(([event]) => event.event)).toEqual(['MENSAGEM_CRIADO', 'MENSAGEM_CRIADO']);
});

test('atendimento alheio não permite gravar ou ler mensagens', async () => {
  const tx = { execute: jest.fn().mockResolvedValueOnce([[]]) };
  transaction.run.mockImplementation(fn => fn(tx));
  await expect(registrarConversa('5', 'Mensagem', reply, 17)).rejects.toMatchObject({ status: 404 });
  expect(tx.execute).toHaveBeenCalledTimes(1);
  expect(audit.record).not.toHaveBeenCalled();
  pool.execute.mockResolvedValueOnce([[]]);
  expect(await buscarHistorico('5', 17)).toBeNull();
  expect(pool.execute).toHaveBeenCalledTimes(1);
  expect(pool.execute.mock.calls[0][1]).toEqual([17, '5']);
});

test('falha na auditoria propaga erro para a transação principal', async () => {
  const tx = { execute: jest.fn().mockResolvedValueOnce([{ insertId: 17 }]) };
  transaction.run.mockImplementation(fn => fn(tx));
  audit.record.mockRejectedValueOnce(new Error('audit offline'));
  await expect(registrarConversa('5', 'Mensagem', reply)).rejects.toThrow('audit offline');
  expect(tx.execute).toHaveBeenCalledTimes(1);
});
