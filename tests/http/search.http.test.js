'use strict';
const request = require('supertest');
const { signToken } = require('../../src/utils/security');
jest.mock('../../src/repositories/user.repository', () => ({ byId: jest.fn() }));
jest.mock('../../src/services/domain-audit.service', () => ({ independent: jest.fn(async () => {}) }));
jest.mock('../../src/repositories/catalog.repository', () => ({ publicList: jest.fn() }));
jest.mock('../../src/services/availability.service', () => ({ ...jest.requireActual('../../src/services/availability.service'), occupied: jest.fn() }));
jest.mock('../../src/services/search-history.service', () => ({ list: jest.fn(), save: jest.fn(), clear: jest.fn() }));
const users = require('../../src/repositories/user.repository');
const repository = require('../../src/repositories/catalog.repository');
const availability = require('../../src/services/availability.service');
const history = require('../../src/services/search-history.service');
const app = require('../../src/app');

const day = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const client = { id_usuario: '10', tipo_usuario: 'CLIENTE', status: 'ATIVO' };
const header = `Bearer ${signToken(client,true)}`;
// Linhas como o banco devolve: campos internos que nunca podem sair na resposta pública.
const hotel = (id, cidade, bairro, extra = {}) => ({ id_hotel: String(id), nome: `Hotel ${id}`, status: 'ATIVO', categoria: 'HOTEL',
  estado_publicacao: 'APROVADA', versao: 1, email: 'interno@example.com', publicar_email: 0, cnpj: '00000000000000', motivo_reprovacao: 'x',
  localizacao_cidade: cidade, localizacao_uf: 'MG', localizacao_bairro: bairro, rua: 'Rua Secreta', cep: '38400000', ...extra });
const room = (id, hotelId, capacidade, diaria, quantidade = 1) => ({ id_tipo_quarto: String(id), id_hotel: String(hotelId), nome: `Quarto ${id}`,
  capacidade, valor_diaria: diaria, quantidade_disponivel: quantidade, status: 'DISPONIVEL', estado_publicacao: 'APROVADA', motivo_reprovacao: 'x' });
const HOTELS = [hotel(1, 'Uberlândia', 'Centro'), hotel(2, 'Uberlândia', 'Santa Mônica'), hotel(3, 'Uberaba', 'Centro'), hotel(4, 'Araxá', null)];
const ROOMS = [room(11, 1, 2, '300.00'), room(12, 1, 4, '500.00'), room(21, 2, 2, '200.00', 1), room(31, 3, 2, '150.00'), room(41, 4, 1, '90.00', 3)];

beforeEach(() => {
  jest.resetAllMocks();
  users.byId.mockResolvedValue(client);
  repository.publicList.mockImplementation(async type => (type === 'hoteis' ? HOTELS : ROOMS));
  availability.occupied.mockResolvedValue(new Map());
});

describe('GET /hoteis/destinos', () => {
  test('"uberl" sugere Uberlândia e os bairros dela, sem acento, só com hotel publicado e sem dados internos', async () => {
    const r = await request(app).get('/api/v1/hoteis/destinos?q=UBERL');
    expect(r.status).toBe(200);
    expect(r.body.data[0]).toEqual({ tipo: 'CIDADE', cidade: 'Uberlândia', uf: 'MG', bairro: null, hoteis: 2, rotulo: 'Uberlândia, MG' });
    expect(r.body.data.map(item => item.rotulo)).toEqual(['Uberlândia, MG', 'Centro, Uberlândia - MG', 'Santa Mônica, Uberlândia - MG']);
    const body = JSON.stringify(r.body);
    for (const secret of ['Rua Secreta', '38400000', 'interno@example.com', 'id_hotel', 'cnpj']) expect(body).not.toContain(secret);
  });
  test('bairro também é encontrado e a lista tem no máximo 8 sugestões', async () => {
    repository.publicList.mockResolvedValue(Array.from({ length: 12 }, (_, i) => hotel(i + 1, `Cidade Centro ${i}`, 'Centro')));
    const r = await request(app).get('/api/v1/hoteis/destinos?q=centro');
    expect(r.body.data).toHaveLength(8);
  });
  test.each(['', 'a', 'x'.repeat(61)])('termo inválido (%j) é recusado', async q => {
    expect((await request(app).get(`/api/v1/hoteis/destinos?q=${q}`)).status).toBe(422);
  });
  test('sem resultado devolve lista vazia', async () => {
    expect((await request(app).get('/api/v1/hoteis/destinos?q=zz')).body.data).toEqual([]);
  });
});

describe('GET /hoteis com busca', () => {
  test('filtra por cidade (sem acento) e hóspedes; mostra o quarto mais barato que comporta o grupo e o total', async () => {
    const r = await request(app).get(`/api/v1/hoteis?cidade=uberlandia&uf=MG&checkin=${day(10)}&checkout=${day(12)}&hospedes=3`);
    expect(r.status).toBe(200);
    // Hotel 1: 2 quartos de 2 pessoas (2 × 300) custam mais que 1 de 4 (500). Hotel 2: só 1 quarto de 2 → fora.
    expect(r.body.data).toHaveLength(1);
    expect(r.body.data[0]).toMatchObject({ id_hotel: '1', localizacao: { cidade: 'Uberlândia', uf: 'MG', bairro: 'Centro' },
      oferta: { id_tipo_quarto: '12', quartos: 1, valor_diaria: '500.00', noites: 2, total: '1000.00' } });
    expect(JSON.stringify(r.body)).not.toMatch(/Rua Secreta|38400000|cnpj|motivo_reprovacao/);
    expect(availability.occupied).toHaveBeenCalledWith(['11', '12', '21'], day(10), day(12));
  });
  test('quartos ocupados no período tiram o hotel do resultado', async () => {
    availability.occupied.mockResolvedValue(new Map([['21', 1]]));
    const r = await request(app).get(`/api/v1/hoteis?cidade=Uberlândia&uf=MG&bairro=Santa%20M%C3%B4nica&checkin=${day(3)}&checkout=${day(4)}&hospedes=2`);
    expect(r.body.data).toEqual([]);
  });
  test('sem datas: ordena pelo menor preço por noite e não calcula total', async () => {
    const r = await request(app).get('/api/v1/hoteis?hospedes=1');
    expect(r.body.data.map(item => item.id_hotel)).toEqual(['4', '3', '2', '1']);
    expect(r.body.data[0].oferta).toMatchObject({ noites: null, total: null });
    expect(availability.occupied).not.toHaveBeenCalled();
  });
  test('sem filtro de busca, o catálogo continua igual (sem oferta)', async () => {
    const r = await request(app).get('/api/v1/hoteis');
    expect(r.body.data).toHaveLength(4);
    expect(r.body.data[0].oferta).toBeUndefined();
  });
  test.each([
    ['check-in hoje', `checkin=${day(0)}&checkout=${day(2)}`],
    ['check-out antes do check-in', `checkin=${day(5)}&checkout=${day(4)}`],
    ['mais de 30 noites', `checkin=${day(2)}&checkout=${day(33)}`],
    ['só uma data', `checkin=${day(2)}`],
    ['data inexistente', 'checkin=2099-02-30&checkout=2099-03-02'],
    ['hóspedes zero', 'hospedes=0'],
    ['hóspedes acima de 50', 'hospedes=51'],
    ['UF sem cidade', 'uf=MG'],
    ['UF inválida', 'cidade=Uberaba&uf=M1'],
    ['campo desconhecido', 'cidade=Uberaba&preco=1']
  ])('recusa %s (422)', async (_name, query) => {
    expect((await request(app).get(`/api/v1/hoteis?${query}`)).status).toBe(422);
  });
  test('30 noites é o limite aceito', async () => {
    expect((await request(app).get(`/api/v1/hoteis?checkin=${day(2)}&checkout=${day(32)}`)).status).toBe(200);
  });
});

describe('/pesquisas (histórico na conta)', () => {
  const body = { cidade: 'Uberlândia', uf: 'MG', bairro: 'Centro', checkin: day(10), checkout: day(12), hospedes: 2 };
  test('exige login', async () => {
    expect((await request(app).get('/api/v1/pesquisas')).status).toBe(401);
    expect((await request(app).post('/api/v1/pesquisas').send(body)).status).toBe(401);
    expect((await request(app).delete('/api/v1/pesquisas')).status).toBe(401);
    expect(history.list).not.toHaveBeenCalled();
  });
  test('lista, salva e limpa só a conta do token', async () => {
    history.list.mockResolvedValue([]); history.save.mockResolvedValue([{ id_pesquisa: '1', ...body }]); history.clear.mockResolvedValue({ apagadas: 1 });
    expect((await request(app).get('/api/v1/pesquisas').set('Authorization', header)).body.data).toEqual([]);
    const saved = await request(app).post('/api/v1/pesquisas').set('Authorization', header).send(body);
    expect(saved.status).toBe(201);
    expect(history.save).toHaveBeenCalledWith(expect.objectContaining({ id_usuario: '10' }), body);
    expect((await request(app).delete('/api/v1/pesquisas').set('Authorization', header)).body.data).toEqual({ apagadas: 1 });
    expect(history.clear).toHaveBeenCalledWith(expect.objectContaining({ id_usuario: '10' }));
  });
  test.each([
    ['texto livre extra', { ...body, texto: 'meu CPF' }],
    ['cidade com vírgula', { ...body, cidade: 'A, B' }],
    ['cidade com barra', { ...body, cidade: 'A/B' }],
    ['sem datas', { cidade: 'Uberaba', uf: 'MG', hospedes: 1 }],
    ['data passada', { ...body, checkin: day(-2), checkout: day(1) }],
    ['hóspedes 0', { ...body, hospedes: 0 }]
  ])('recusa %s (422) antes do serviço', async (_name, payload) => {
    expect((await request(app).post('/api/v1/pesquisas').set('Authorization', header).send(payload)).status).toBe(422);
    expect(history.save).not.toHaveBeenCalled();
  });
});
