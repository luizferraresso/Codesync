'use strict';
jest.mock('../../src/audit/mutation', () => ({ wrap: (fn, descriptor) => Object.assign(fn, { descriptor }) }));
jest.mock('../../src/config/database', () => ({ execute: jest.fn() }));
const pool = require('../../src/config/database');
const service = require('../../src/services/search-history.service');
const user = { id_usuario: '10', tipo_usuario: 'CLIENTE' };
const day = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
beforeEach(() => jest.resetAllMocks());

test('destino canônico ida e volta; texto fora do formato é ignorado', () => {
  expect(service.toDestino({ cidade: 'Uberlândia', uf: 'MG', bairro: 'Centro' })).toBe('Centro, Uberlândia/MG');
  expect(service.toDestino({ cidade: 'Uberlândia', uf: 'MG' })).toBe('Uberlândia/MG');
  expect(service.fromDestino('Centro, Uberlândia/MG')).toEqual({ cidade: 'Uberlândia', uf: 'MG', bairro: 'Centro' });
  expect(service.fromDestino('Uberlândia/MG')).toEqual({ cidade: 'Uberlândia', uf: 'MG', bairro: null });
  for (const bad of ['Uberlândia', 'a, b, c/MG', 'Cidade/mg', '', null]) expect(service.fromDestino(bad)).toBeNull();
});

test('lista as 5 últimas da conta, sem as vencidas e sem destinos ilegíveis', async () => {
  pool.execute.mockResolvedValue([[
    { id_pesquisa: 3, destino: 'Centro, Uberlândia/MG', checkin: day(5), checkout: day(7), hospedes: 2 },
    { id_pesquisa: 2, destino: 'Uberaba/MG', checkin: day(-1), checkout: day(1), hospedes: 1 },
    { id_pesquisa: 1, destino: 'destino antigo do modelo', checkin: day(5), checkout: day(6), hospedes: 1 }
  ]]);
  expect(await service.list(user)).toEqual([{ id_pesquisa: '3', cidade: 'Uberlândia', uf: 'MG', bairro: 'Centro', checkin: day(5), checkout: day(7), hospedes: 2 }]);
  const [sql, params] = pool.execute.mock.calls[0];
  expect(sql).toMatch(/WHERE id_usuario = \?/); expect(sql).toMatch(/LIMIT 5/);
  expect(params).toEqual(['10']);
});

test('salvar remove a repetida, insere no topo e mantém só as 5 últimas', async () => {
  pool.execute.mockResolvedValue([[]]);
  const data = { cidade: 'Uberlândia', uf: 'MG', bairro: null, checkin: day(5), checkout: day(7), hospedes: 2 };
  await service.save(user, data);
  const calls = pool.execute.mock.calls;
  expect(calls[0][0]).toMatch(/^DELETE FROM tb_pesquisa WHERE id_usuario = \? AND destino = \?/);
  expect(calls[0][1]).toEqual(['10', 'Uberlândia/MG', day(5), day(7), 2]);
  expect(calls[1][0]).toMatch(/^INSERT INTO tb_pesquisa/);
  expect(calls[2][0]).toMatch(/NOT IN[\s\S]*LIMIT 5/);
  expect(calls[2][1]).toEqual(['10', '10']);
  expect(calls[3][0]).toMatch(/^SELECT id_pesquisa/);
});

test('limpar apaga só a própria conta e informa quantas', async () => {
  pool.execute.mockResolvedValue([{ affectedRows: 3 }]);
  expect(await service.clear(user)).toEqual({ apagadas: 3 });
  expect(pool.execute).toHaveBeenCalledWith('DELETE FROM tb_pesquisa WHERE id_usuario = ?', ['10']);
  pool.execute.mockResolvedValue([{}]);
  expect(await service.clear(user)).toEqual({ apagadas: 0 });
});

test('auditoria no domínio USUARIO, com a própria conta como entidade', () => {
  for (const [fn, event] of [[service.save, 'PESQUISA_REGISTRADA'], [service.clear, 'HISTORICO_PESQUISA_APAGADO']]) {
    const spec = fn.descriptor(user);
    expect(spec).toMatchObject({ event, actor: user, beforeId: '10' });
    expect(spec.identify()).toBe('10');
  }
  const catalog = require('../../src/audit/catalog.json');
  for (const event of ['PESQUISA_REGISTRADA', 'HISTORICO_PESQUISA_APAGADO'])
    expect(catalog.events.find(item => item.event === event)).toMatchObject({ domain: 'USUARIO' });
});
