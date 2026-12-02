'use strict';
// SQL do fluxo profissional: colunas fixas, rascunho por padrão, bloqueios FOR UPDATE e habilitação do gestor.
jest.mock('../../src/config/database', () => ({ execute: jest.fn() }));
const pool = require('../../src/config/database');
const repo = require('../../src/repositories/professional-workflow.repository');

const tx = () => ({ execute: jest.fn().mockResolvedValue([[]]) });
beforeEach(() => { jest.clearAllMocks(); pool.execute.mockResolvedValue([[]]); });

test('hotel e quarto novos nascem em rascunho e ignoram campos fora da lista', async () => {
  const t = tx();
  t.execute.mockResolvedValue([{ insertId: 7 }]);
  expect(await repo.insertHotel({ nome: 'A', email: 'a@b.c', status: 'ATIVO', id_rede: 1 }, t)).toBe('7');
  let [sql, values] = t.execute.mock.calls[0];
  expect(sql).toContain('(nome,email,status,estado_publicacao,publicado_legado)');
  expect(sql).toContain("'INATIVO','RASCUNHO',0");
  expect(values).toEqual(['A', 'a@b.c']);
  expect(await repo.insertRoom('7', { nome: 'Q', valor_diaria: 10, versao: 9 }, t)).toBe('7');
  [sql, values] = t.execute.mock.calls[1];
  expect(sql).toContain('(id_hotel,nome,valor_diaria,estado_publicacao,publicado_legado)');
  expect(values).toEqual(['7', 'Q', 10]);
});

test('solicitação guarda endereço como JSON e indica vínculo', async () => {
  const t = tx();
  t.execute.mockResolvedValue([{ insertId: 3 }]);
  await repo.insertApplication('1', '7', { rua: 'R' }, undefined, true, t);
  await repo.insertApplication('1', '7', null, '11222333000181', false, t);
  expect(t.execute.mock.calls[0][1]).toEqual(['1', '7', '{"rua":"R"}', null, 1]);
  expect(t.execute.mock.calls[1][1]).toEqual(['1', '7', null, '11222333000181', 0]);
});

test('leituras usam o pool por padrão e só bloqueiam quando pedido', async () => {
  pool.execute.mockResolvedValue([[{ id: 1 }]]);
  expect(await repo.application('5')).toEqual({ id: 1 });
  expect(pool.execute.mock.calls[0][0]).not.toContain('FOR UPDATE');
  await repo.application('5', pool, true);
  expect(pool.execute.mock.calls[1][0]).toContain('FOR UPDATE');
  await repo.rooms('7', pool, true);
  expect(pool.execute.mock.calls[2][0]).toContain('ORDER BY id_tipo_quarto FOR UPDATE');
  await repo.actor('1', pool, true);
  expect(pool.execute.mock.calls[3][0]).toContain('FOR UPDATE');
  expect(await repo.applicationForHotel('7')).toEqual({ id: 1 });
  expect(await repo.address('7')).toEqual({ id: 1 });
  expect(await repo.getIdempotency('1', 'OP', 'k', pool)).toEqual({ id: 1 });
  pool.execute.mockResolvedValue([[]]);
  expect(await repo.application('5')).toBeNull();
  expect(await repo.applicationForHotel('5')).toBeNull();
  expect(await repo.address('5')).toBeNull();
  expect(await repo.actor('5')).toBeNull();
  expect(await repo.getIdempotency('1', 'OP', 'k', pool)).toBeNull();
});

test('listagens passam paginação como texto (prepared statements do MySQL 8.4)', async () => {
  await repo.listApplications('1', { limit: 5, offset: 10 });
  expect(pool.execute.mock.calls[0][1]).toEqual(['1', '5', '10']);
  await repo.queue({ limit: 2, offset: 0 });
  expect(pool.execute.mock.calls[1][1]).toEqual([null, null, null, null, '2', '0']);
  await repo.queue({ tipo: 'GUIA', estado: 'ENVIADA', limit: 2, offset: 4 });
  expect(pool.execute.mock.calls[2][1]).toEqual(['ENVIADA', 'ENVIADA', 'GUIA', 'GUIA', '2', '4']);
});

test('atualização da solicitação só toca no que foi enviado', async () => {
  const t = tx();
  await repo.updateApplication('3', undefined, undefined, t);
  expect(t.execute).not.toHaveBeenCalled();
  await repo.updateApplication('3', { rua: 'X' }, null, t);
  expect(t.execute.mock.calls.map(c => c[1])).toEqual([['{"rua":"X"}', '3'], [null, '3']]);
});

test('endereço definitivo é gravado com padrões para campos opcionais', async () => {
  const t = tx();
  await repo.saveAddress('7', { rua: 'R', numero: '1', cidade: 'C', estado: 'PR', cep: '80000000' }, t);
  expect(t.execute.mock.calls[0][0]).toContain('ON DUPLICATE KEY UPDATE');
  expect(t.execute.mock.calls[0][1]).toEqual(['7', 'R', '1', null, null, 'C', 'PR', '80000000', 'BR', null, null]);
});

test('contagem de fotos usa tabela fixa e recusa tipo desconhecido', async () => {
  const t = tx();
  t.execute.mockResolvedValue([[{ count: '2' }]]);
  expect(await repo.photoCount('quartos', '30', t)).toBe(2);
  expect(t.execute.mock.calls[0][0]).toContain('FROM tb_foto_tipo_quarto WHERE id_tipo_quarto=?');
  await repo.photoCount('guias', '40', t);
  expect(t.execute.mock.calls[1][0]).toContain('tb_foto_guia');
  await expect(repo.photoCount('tb_usuario', '1', t)).rejects.toThrow('Tipo interno invalido');
});

test('idempotência grava o resultado serializado', async () => {
  const t = tx();
  await repo.saveIdempotency('1', 'OP', 'k', Buffer.from('f'), { ok: true }, t);
  expect(t.execute.mock.calls[0][1]).toEqual(['1', 'OP', 'k', Buffer.from('f'), '{"ok":true}']);
});

describe('habilitação do gestor', () => {
  const app = { id_solicitacao: '3', id_usuario: '1', id_hotel: '7', cnpj: null };
  const withActor = (user, linkId = 55) => {
    const t = tx();
    t.execute.mockImplementation(async sql => {
      if (sql.startsWith('SELECT id_usuario')) return [user ? [user] : []];
      if (sql.startsWith('SELECT id_admin_hotel')) return [linkId ? [{ id_admin_hotel: linkId }] : []];
      return [{}];
    });
    return t;
  };

  test('cliente vira gestor, perde sessões antigas e ganha vínculo', async () => {
    const t = withActor({ id_usuario: '1', tipo_usuario: 'CLIENTE', status: 'ATIVO' });
    expect(await repo.grantManager(app, t)).toMatchObject({ tipo_usuario: 'CLIENTE', linkId: 55 });
    const sqls = t.execute.mock.calls.map(c => c[0]);
    expect(sqls.some(s => s.includes('token_version=token_version+1'))).toBe(true);
    expect(sqls.some(s => s.includes('INSERT INTO tb_admin_hotel'))).toBe(true);
    expect(sqls.some(s => s.includes('vinculo_concedido=1'))).toBe(true);
  });

  test('ADMIN não recebe vínculo nem troca de perfil', async () => {
    const t = withActor({ id_usuario: '9', tipo_usuario: 'ADMIN', status: 'ATIVO' }, null);
    expect(await repo.grantManager(app, t)).toMatchObject({ tipo_usuario: 'ADMIN', linkId: null });
    const sqls = t.execute.mock.calls.map(c => c[0]);
    expect(sqls.some(s => s.includes('tb_admin_hotel (id_hotel'))).toBe(false);
    expect(sqls.some(s => s.includes('token_version'))).toBe(false);
  });

  test.each([
    ['inexistente', null],
    ['inativo', { id_usuario: '1', tipo_usuario: 'CLIENTE', status: 'BLOQUEADO' }],
    ['guia', { id_usuario: '1', tipo_usuario: 'GUIA', status: 'ATIVO' }]
  ])('usuário %s não é habilitado', async (_name, user) => {
    const t = withActor(user);
    expect(await repo.grantManager(app, t)).toBeNull();
    expect(t.execute).toHaveBeenCalledTimes(1);
  });
});
