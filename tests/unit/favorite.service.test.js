'use strict';
jest.mock('../../src/config/database', () => ({ execute: jest.fn() }));
jest.mock('../../src/services/catalog.service', () => ({ get: jest.fn() }));
const pool = require('../../src/config/database');
const catalog = require('../../src/services/catalog.service');
const repository = require('../../src/repositories/favorite.repository');
const service = require('../../src/services/favorite.service');
const user = { id_usuario: '5', tipo_usuario: 'CLIENTE' };
beforeEach(() => jest.resetAllMocks());

describe('repositório de favoritos', () => {
  test('lista somente da conta informada, com IDs em texto', async () => {
    pool.execute.mockResolvedValue([[{ id_hotel: 7, data_adicao: '2026-12-02 10:00:00' }]]);
    await expect(repository.list('5')).resolves.toEqual([{ id_hotel: '7', data_adicao: '2026-12-02 10:00:00' }]);
    expect(pool.execute).toHaveBeenCalledWith(expect.stringContaining('WHERE id_usuario = ?'), ['5']);
  });
  test('contagem vazia vale zero', async () => {
    pool.execute.mockResolvedValue([[]]);
    await expect(repository.count('5')).resolves.toBe(0);
  });
  test('inclusão idempotente e remoção informam se houve alteração', async () => {
    pool.execute.mockResolvedValueOnce([{ affectedRows: 1 }]).mockResolvedValueOnce([{ affectedRows: 0 }]);
    await expect(repository.add('5', '7')).resolves.toBe(true);
    await expect(repository.remove('5', '7')).resolves.toBe(false);
    expect(pool.execute.mock.calls[0][0]).toMatch(/^INSERT IGNORE INTO tb_favorito/);
    expect(pool.execute.mock.calls[1]).toEqual([expect.stringMatching(/^DELETE FROM tb_favorito WHERE id_usuario = \? AND id_hotel = \?/), ['5', '7']]);
  });
});

describe('serviço de favoritos', () => {
  test('lista os favoritos do usuário autenticado', async () => {
    pool.execute.mockResolvedValue([[{ id_hotel: '3', data_adicao: 'x' }]]);
    await expect(service.list(user)).resolves.toEqual([{ id_hotel: '3', data_adicao: 'x' }]);
    expect(pool.execute.mock.calls[0][1]).toEqual(['5']);
  });
  test('favorita hospedagem publicada', async () => {
    catalog.get.mockResolvedValue({ id_hotel: '7' });
    pool.execute.mockResolvedValueOnce([[{ total: 2 }]]).mockResolvedValueOnce([{ affectedRows: 1 }]);
    await expect(service.add(user, '7')).resolves.toEqual({ id_hotel: '7', favorito: true });
    expect(catalog.get).toHaveBeenCalledWith('hoteis', '7', user);
  });
  test('hospedagem não publicada não é favoritada', async () => {
    catalog.get.mockRejectedValue(Object.assign(new Error('Registro nao encontrado'), { status: 404 }));
    await expect(service.add(user, '8')).rejects.toMatchObject({ status: 404 });
    expect(pool.execute).not.toHaveBeenCalled();
  });
  test('respeita o limite de favoritos por conta', async () => {
    catalog.get.mockResolvedValue({ id_hotel: '7' });
    pool.execute.mockResolvedValueOnce([[{ total: service.MAX_FAVORITES }]]);
    await expect(service.add(user, '7')).rejects.toMatchObject({ status: 409, code: 'LIMITE_FAVORITOS' });
    expect(pool.execute).toHaveBeenCalledTimes(1);
  });
  test('remove sem consultar o catálogo', async () => {
    pool.execute.mockResolvedValue([{ affectedRows: 0 }]);
    await expect(service.remove(user, '9')).resolves.toEqual({ id_hotel: '9', favorito: false });
    expect(catalog.get).not.toHaveBeenCalled();
  });
});
