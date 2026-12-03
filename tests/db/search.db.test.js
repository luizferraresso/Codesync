'use strict';
// MySQL real + Mercado Pago simulado: busca com disponibilidade por data, regra de ocupação na
// reserva e no checkout (concorrência no último quarto), sugestões de destino e histórico na conta.
jest.mock('../../src/config/env', () => ({ ...jest.requireActual('../../src/config/env'), PAYMENTS_ENABLED: true, MP_EXPECTED_LIVE_MODE: false }));
jest.mock('../../src/integrations/mercadopago.client', () => ({ createPreference: jest.fn(), searchPayments: jest.fn() }));
const request = require('supertest');
const { randomUUID } = require('crypto');
const pool = require('../../src/config/database');
const app = require('../../src/app');
const mp = require('../../src/integrations/mercadopago.client');
const { hashPassword, signToken } = require('../../src/utils/security');
const run = process.env.RUN_DB_TESTS === '1';
const headers = user => ({ Authorization: `Bearer ${signToken(user,true)}` });
const nonce = `busca-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
// Cidade fictícia exclusiva deste teste (só letras, como a validação exige).
const CITY = `Vila ${Array.from({ length: 8 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('')} Ã`;
const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
function cpf(seed) {
  const base = String(100000000 + ((Date.now() + seed * 4813) % 800000000)).slice(0, 9).split('').map(Number);
  for (const size of [9, 10]) {
    const sum = base.slice(0, size).reduce((acc, n, i) => acc + n * (size + 1 - i), 0);
    base.push(((sum * 10) % 11) % 10);
  }
  return base.join('');
}
const ids = { users: [], hotels: [], rooms: [], reservations: [] };
const people = {}, hotels = {};
let hash;

async function user(name, seed) {
  const [r] = await pool.execute("INSERT INTO tb_usuario (nome,email,senha_hash,tipo_usuario,cpf,telefone) VALUES (?,?,?,'CLIENTE',?,?)",
    [`${name} Teste`, `${nonce}-${name}@example.test`, hash, cpf(seed), '11977776666']);
  ids.users.push(String(r.insertId));
  return { id_usuario: String(r.insertId), tipo_usuario: 'CLIENTE', token_version: 0 };
}
async function hotel(name, bairro, quantidade, capacidade = 2) {
  const [r] = await pool.execute(`INSERT INTO tb_hotel (nome,status,estado_publicacao,publicado_legado) VALUES (?,'ATIVO','APROVADA',0)`, [`${name} ${nonce}`]);
  const id = String(r.insertId);
  ids.hotels.push(id);
  await pool.execute('INSERT INTO tb_endereco (id_hotel,rua,numero,bairro,cidade,estado,cep) VALUES (?,?,?,?,?,?,?)',
    [id, 'Rua Fictícia', '10', bairro, CITY, 'MG', '38400000']);
  const [q] = await pool.execute(`INSERT INTO tb_tipo_quarto (id_hotel,nome,tipo,capacidade,valor_diaria,quantidade_disponivel,status,estado_publicacao,publicado_legado)
    VALUES (?,?,'SUITE',?,'200.00',?,'DISPONIVEL','APROVADA',0)`, [id, `Suíte ${name}`, capacidade, quantidade]);
  ids.rooms.push(String(q.insertId));
  return { id, room: String(q.insertId) };
}
// Reserva gravada direto no banco, com idade (minutos) e link de pagamento opcionais.
async function reservation(client, room, status, from, to, { ageMinutes = 0, linkMinutes = null } = {}) {
  const [[s]] = await pool.execute('SELECT id_status_reserva FROM tb_status_reserva WHERE codigo=?', [status]);
  const [r] = await pool.execute(`INSERT INTO tb_reserva (id_usuario,id_status_reserva,codigo_confirmacao,checkin,checkout,quantidade_hospedes,valor_total,data_reserva)
    VALUES (?,?,?,?,?,2,'400.00',UTC_TIMESTAMP() - INTERVAL ? MINUTE)`, [client.id_usuario, s.id_status_reserva, `HJ-${nonce}-${ids.reservations.length}`, day(from), day(to), ageMinutes]);
  const id = String(r.insertId);
  ids.reservations.push(id);
  await pool.execute("INSERT INTO tb_item_reserva (id_reserva,id_tipo_quarto,quantidade,valor_diaria,valor_total) VALUES (?,?,1,'200.00','400.00')", [id, room]);
  if (linkMinutes !== null) {
    const [[p]] = await pool.execute("SELECT id_status_pagamento FROM tb_status_pagamento WHERE codigo='PENDENTE'");
    await pool.execute("INSERT INTO tb_pagamento (id_reserva,id_status_pagamento,valor,criado_em) VALUES (?,?,'400.00',UTC_TIMESTAMP() - INTERVAL ? MINUTE)",
      [id, p.id_status_pagamento, linkMinutes]);
  }
  return id;
}
const find = (from, to, extra = '') => request(app)
  .get(`/api/v1/hoteis?cidade=${encodeURIComponent(CITY)}&uf=MG&checkin=${day(from)}&checkout=${day(to)}&hospedes=2${extra}`);
const foundIds = response => response.body.data.map(item => item.id_hotel);
const book = (who, room, from, to) => request(app).post('/api/v1/reservas').set(headers(who))
  .send({ checkin: day(from), checkout: day(to), quantidade_hospedes: 2, id_tipo_quarto: room });

(run ? describe : describe.skip)('Busca com disponibilidade por data (MySQL real)', () => {
  beforeAll(async () => {
    hash = await hashPassword('TesteBusca#2026');
    for (const [index, name] of ['ana', 'bia', 'caio', 'davi', 'eva', 'fabio'].entries()) people[name] = await user(name, index + 1);
    hotels.single = await hotel('Único', 'Centro', 1);
    hotels.pair = await hotel('Par', 'Jardim Ácido', 2);
  });
  beforeEach(() => {
    mp.createPreference.mockImplementation(async (_pref, key) => ({ id: `pref-${key}`, url: `https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=${key}` }));
    mp.searchPayments.mockResolvedValue([]);
  });
  afterAll(async () => {
    try {
      if (ids.users.length) await pool.query('DELETE FROM tb_pesquisa WHERE id_usuario IN (?)', [ids.users]);
      if (ids.reservations.length) {
        await pool.query('DELETE h FROM tb_pagamento_status h JOIN tb_pagamento p USING(id_pagamento) WHERE p.id_reserva IN (?)', [ids.reservations]);
        await pool.query('DELETE FROM tb_pagamento WHERE id_reserva IN (?)', [ids.reservations]);
        await pool.query('DELETE FROM tb_reserva_status WHERE id_reserva IN (?)', [ids.reservations]);
        await pool.query('DELETE FROM tb_item_reserva WHERE id_reserva IN (?)', [ids.reservations]);
        await pool.query('DELETE FROM tb_reserva_contexto WHERE id_reserva IN (?)', [ids.reservations]);
        await pool.query('DELETE FROM tb_reserva WHERE id_reserva IN (?)', [ids.reservations]);
      }
      if (ids.users.length) await pool.query('DELETE FROM tb_idempotencia_profissional WHERE actor_id IN (?)', [ids.users]);
      if (ids.rooms.length) await pool.query('DELETE FROM tb_tipo_quarto WHERE id_tipo_quarto IN (?)', [ids.rooms]);
      if (ids.hotels.length) {
        await pool.query('DELETE FROM tb_endereco WHERE id_hotel IN (?)', [ids.hotels]);
        await pool.query('DELETE FROM tb_hotel WHERE id_hotel IN (?)', [ids.hotels]);
      }
      if (ids.users.length) {
        await pool.query('DELETE FROM tb_log WHERE id_usuario IN (?)', [ids.users]);
        await pool.query('DELETE FROM tb_usuario WHERE id_usuario IN (?)', [ids.users]);
      }
    } finally { await pool.end(); }
  });

  test('sobreposição: o checkout de uma reserva pode ser o check-in da outra', async () => {
    await reservation(people.ana, hotels.single.room, 'CONFIRMADA', 20, 22);
    expect(foundIds(await find(21, 23))).not.toContain(hotels.single.id);
    expect(foundIds(await find(19, 21))).not.toContain(hotels.single.id);
    expect(foundIds(await find(22, 24))).toContain(hotels.single.id);
    expect(foundIds(await find(18, 20))).toContain(hotels.single.id);
    // O hotel com dois quartos continua livre, com o total do período.
    const r = await find(21, 23);
    expect(r.body.data.find(item => item.id_hotel === hotels.pair.id).oferta).toMatchObject({ noites: 2, total: '400.00', quartos: 1 });
  });

  test('cancelada e pendente abandonada não ocupam; pendente recente e com link aberto ocupam', async () => {
    await reservation(people.ana, hotels.single.room, 'CANCELADA', 30, 32);
    await reservation(people.bia, hotels.single.room, 'PENDENTE', 34, 36, { ageMinutes: 120 });
    await reservation(people.bia, hotels.single.room, 'PENDENTE', 38, 40, { ageMinutes: 120, linkMinutes: 50 });
    expect(foundIds(await find(30, 32))).toContain(hotels.single.id);
    expect(foundIds(await find(34, 36))).toContain(hotels.single.id);
    expect(foundIds(await find(38, 40))).toContain(hotels.single.id);
    await reservation(people.caio, hotels.single.room, 'PENDENTE', 42, 44, { ageMinutes: 10 });
    await reservation(people.caio, hotels.single.room, 'PENDENTE', 46, 48, { ageMinutes: 120, linkMinutes: 5 });
    expect(foundIds(await find(42, 44))).not.toContain(hotels.single.id);
    expect(foundIds(await find(46, 48))).not.toContain(hotels.single.id);
  });

  test('duas reservas simultâneas no último quarto: uma passa e a outra recebe 409', async () => {
    const results = await Promise.all([book(people.davi, hotels.single.room, 60, 62), book(people.eva, hotels.single.room, 61, 63)]);
    const statuses = results.map(r => r.status).sort();
    expect(statuses).toEqual([201, 409]);
    const created = results.find(r => r.status === 201).body.data;
    ids.reservations.push(String(created.id_reserva));
    expect(results.find(r => r.status === 409).body.error.code).toBe('QUARTO_SEM_VAGA');
    const [[count]] = await pool.execute(`SELECT COUNT(*) AS total FROM tb_item_reserva i JOIN tb_reserva r USING(id_reserva)
      WHERE i.id_tipo_quarto=? AND r.checkin=?`, [hotels.single.room, day(60)]);
    const [[other]] = await pool.execute(`SELECT COUNT(*) AS total FROM tb_item_reserva i JOIN tb_reserva r USING(id_reserva)
      WHERE i.id_tipo_quarto=? AND r.checkin=?`, [hotels.single.room, day(61)]);
    expect(Number(count.total) + Number(other.total)).toBe(1);
    // A busca no período já não mostra o hotel.
    expect(foundIds(await find(60, 62))).not.toContain(hotels.single.id);
  });

  test('pendente que perdeu a vaga depois de 1 hora não consegue abrir o pagamento (409)', async () => {
    const old = await reservation(people.fabio, hotels.single.room, 'PENDENTE', 70, 72, { ageMinutes: 90 });
    const other = await book(people.ana, hotels.single.room, 70, 72);
    expect(other.status).toBe(201);
    ids.reservations.push(String(other.body.data.id_reserva));
    const r = await request(app).post(`/api/v1/reservas/${old}/checkout`).set(headers(people.fabio)).set('Idempotency-Key', randomUUID());
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('QUARTO_SEM_VAGA');
    expect(mp.createPreference).not.toHaveBeenCalled();
    // A reserva que ficou com o quarto paga normalmente (a própria reserva não conta como ocupação).
    const ok = await request(app).post(`/api/v1/reservas/${other.body.data.id_reserva}/checkout`).set(headers(people.ana)).set('Idempotency-Key', randomUUID());
    expect(ok.status).toBe(200);
  });

  test('destinos: cidade e bairros dos hotéis publicados, sem acento', async () => {
    const term = CITY.slice(0, 9).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
    const r = await request(app).get(`/api/v1/hoteis/destinos?q=${encodeURIComponent(term)}`);
    expect(r.status).toBe(200);
    const mine = r.body.data.filter(item => item.cidade === CITY);
    expect(mine[0]).toEqual({ tipo: 'CIDADE', cidade: CITY, uf: 'MG', bairro: null, hoteis: 2, rotulo: `${CITY}, MG` });
    expect(mine.map(item => item.bairro).filter(Boolean).sort()).toEqual(['Centro', 'Jardim Ácido']);
    const byDistrict = await request(app).get(`/api/v1/hoteis?cidade=${encodeURIComponent(CITY)}&uf=MG&bairro=${encodeURIComponent('jardim acido')}`);
    expect(foundIds(byDistrict)).toEqual([hotels.pair.id]);
  });

  test('histórico na conta: sem repetidas, só as 5 últimas, limpar, isolado por conta e auditado', async () => {
    const save = (who, offset, hospedes = 2) => request(app).post('/api/v1/pesquisas').set(headers(who))
      .send({ cidade: CITY, uf: 'MG', bairro: offset % 2 ? 'Centro' : null, checkin: day(offset), checkout: day(offset + 2), hospedes });
    for (const offset of [10, 11, 12, 13, 14, 15]) expect((await save(people.bia, offset)).status).toBe(201);
    const again = await save(people.bia, 12);
    expect(again.body.data).toHaveLength(5);
    expect(again.body.data[0]).toMatchObject({ cidade: CITY, uf: 'MG', bairro: null, checkin: day(12), hospedes: 2 });
    expect(again.body.data.map(item => item.checkin)).toEqual([day(12), day(15), day(14), day(13), day(11)]);
    const [[stored]] = await pool.execute('SELECT COUNT(*) AS total FROM tb_pesquisa WHERE id_usuario=?', [people.bia.id_usuario]);
    expect(Number(stored.total)).toBe(5);
    expect((await request(app).get('/api/v1/pesquisas').set(headers(people.caio))).body.data).toEqual([]);
    const [logs] = await pool.execute(`SELECT * FROM tb_log_usuario
      WHERE entidade_id_original=? AND evento IN ('PESQUISA_REGISTRADA','HISTORICO_PESQUISA_APAGADO') AND resultado='SUCESSO'`, [people.bia.id_usuario]);
    expect(logs.filter(row => row.evento === 'PESQUISA_REGISTRADA')).toHaveLength(7);
    // O log nunca guarda o destino nem as datas buscadas.
    expect(JSON.stringify(logs)).not.toContain(CITY);
    const cleared = await request(app).delete('/api/v1/pesquisas').set(headers(people.bia));
    expect(cleared.body.data).toEqual({ apagadas: 5 });
    expect((await request(app).get('/api/v1/pesquisas').set(headers(people.bia))).body.data).toEqual([]);
  });
});
