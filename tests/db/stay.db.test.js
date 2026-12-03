'use strict';
// MySQL real: reservas do hotel para o gestor (vários hotéis e gestores; pendente, paga e cancelada)
// e endereço/contato do hotel no detalhe da reserva só depois do pagamento. Somente leituras pela API.
const request = require('supertest');
const pool = require('../../src/config/database');
const app = require('../../src/app');
const { hashPassword, signToken } = require('../../src/utils/security');
const run = process.env.RUN_DB_TESTS === '1';
const headers = user => ({ Authorization: `Bearer ${signToken(user,true)}` });
const nonce = `stay-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
function cpf(seed) {
  const base = String(100000000 + ((Date.now() + seed * 6151) % 800000000)).slice(0, 9).split('').map(Number);
  for (const size of [9, 10]) {
    const sum = base.slice(0, size).reduce((acc, n, i) => acc + n * (size + 1 - i), 0);
    base.push(((sum * 10) % 11) % 10);
  }
  return base.join('');
}
const ids = { users: [], hotels: [], rooms: [], reservations: [], links: [] };
let hash;
const people = {}, hotels = {}, booked = {};

async function user(name, tipo, seed) {
  const [r] = await pool.execute('INSERT INTO tb_usuario (nome,email,senha_hash,tipo_usuario,cpf,telefone) VALUES (?,?,?,?,?,?)',
    [`${name} Teste`, `${nonce}-${name}@example.test`, hash, tipo, cpf(seed), '11988887777']);
  ids.users.push(String(r.insertId));
  return { id_usuario: String(r.insertId), tipo_usuario: tipo, token_version: 0 };
}
async function hotel(name, address) {
  const [r] = await pool.execute("INSERT INTO tb_hotel (nome,telefone,email,checkin_inicio,checkout_fim,status) VALUES (?,?,?,?,?,'ATIVO')",
    [`${name} ${nonce}`, '3433334444', `${nonce}-${name}@hotel.example.test`, '14:00:00', '12:00:00']);
  const id = String(r.insertId);
  ids.hotels.push(id);
  if (address) await pool.execute(`INSERT INTO tb_endereco (id_hotel,rua,numero,bairro,cidade,estado,cep) VALUES (?,?,?,?,?,?,?)`,
    [id, 'Rua Fictícia', '100', 'Centro', 'Uberlândia', 'MG', '38400000']);
  const [q] = await pool.execute("INSERT INTO tb_tipo_quarto (id_hotel,nome,tipo,capacidade,valor_diaria,quantidade_disponivel) VALUES (?,?,?,2,'350.00',3)",
    [id, `Suíte ${name}`, 'SUITE']);
  ids.rooms.push(String(q.insertId));
  return { id, room: String(q.insertId) };
}
async function link(manager, hotelId, ativo = 1) {
  const [r] = await pool.execute('INSERT INTO tb_admin_hotel (id_usuario,id_hotel,ativo) VALUES (?,?,?)', [manager.id_usuario, hotelId, ativo]);
  ids.links.push(String(r.insertId));
}
async function reservation(client, room, status, offset, nights = 2) {
  const [[s]] = await pool.execute('SELECT id_status_reserva FROM tb_status_reserva WHERE codigo=?', [status]);
  const [r] = await pool.execute(`INSERT INTO tb_reserva (id_usuario,id_status_reserva,codigo_confirmacao,checkin,checkout,quantidade_hospedes,valor_total,observacoes)
    VALUES (?,?,?,?,?,2,'700.00','Chegamos à noite')`, [client.id_usuario, s.id_status_reserva, `HJ-${nonce}-${ids.reservations.length}`, day(offset), day(offset + nights)]);
  const id = String(r.insertId);
  ids.reservations.push(id);
  await pool.execute("INSERT INTO tb_item_reserva (id_reserva,id_tipo_quarto,quantidade,valor_diaria,valor_total) VALUES (?,?,1,'350.00','700.00')", [id, room]);
  if (status === 'CONFIRMADA') {
    const [[p]] = await pool.execute("SELECT id_status_pagamento FROM tb_status_pagamento WHERE codigo='APROVADO'");
    await pool.execute("INSERT INTO tb_pagamento (id_reserva,id_status_pagamento,valor,data_pagamento) VALUES (?,?,'700.00','2026-12-01 10:00:00')", [id, p.id_status_pagamento]);
  }
  return id;
}
const list = (who, hotelId, query = '') => request(app).get(`/api/v1/minhas-hospedagens/${hotelId}/reservas${query}`).set(headers(who));

(run ? describe : describe.skip)('Pós-reserva (MySQL real, somente leitura)', () => {
  beforeAll(async () => {
    hash = await hashPassword('TestePosReserva#2026');
    people.managerA = await user('gestora', 'GESTOR_HOSPEDAGEM', 1);
    people.managerB = await user('gestorb', 'GESTOR_HOSPEDAGEM', 2);
    people.formerManager = await user('exgestor', 'GESTOR_HOSPEDAGEM', 3);
    people.client = await user('cliente', 'CLIENTE', 4);
    people.other = await user('outro', 'CLIENTE', 5);
    people.admin = await user('admin', 'ADMIN', 6);
    Object.assign(hotels, { a: await hotel('A', true), b: await hotel('B', false) });
    await link(people.managerA, hotels.a.id);
    await link(people.managerB, hotels.b.id);
    await link(people.formerManager, hotels.a.id, 0);
    booked.paid = await reservation(people.client, hotels.a.room, 'CONFIRMADA', 5);
    booked.pending = await reservation(people.other, hotels.a.room, 'PENDENTE', 8);
    booked.cancelled = await reservation(people.client, hotels.a.room, 'CANCELADA', 12);
    booked.otherHotel = await reservation(people.client, hotels.b.room, 'CONFIRMADA', 6);
    booked.far = await reservation(people.client, hotels.a.room, 'CONFIRMADA', 300);
  });
  afterAll(async () => {
    try {
      if (ids.reservations.length) {
        await pool.query('DELETE FROM tb_pagamento WHERE id_reserva IN (?)', [ids.reservations]);
        await pool.query('DELETE FROM tb_item_reserva WHERE id_reserva IN (?)', [ids.reservations]);
        await pool.query('DELETE FROM tb_reserva_contexto WHERE id_reserva IN (?)', [ids.reservations]);
        await pool.query('DELETE FROM tb_reserva WHERE id_reserva IN (?)', [ids.reservations]);
      }
      if (ids.links.length) await pool.query('DELETE FROM tb_admin_hotel WHERE id_admin_hotel IN (?)', [ids.links]);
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

  test('gestor vê só as reservas do próprio hotel, com contatos só nas pagas e sem CPF', async () => {
    const r = await list(people.managerA, hotels.a.id);
    expect(r.status).toBe(200);
    const byId = Object.fromEntries(r.body.data.items.map(item => [item.id_reserva, item]));
    expect(Object.keys(byId).sort()).toEqual([booked.paid, booked.pending, booked.cancelled].sort());
    expect(byId[booked.paid]).toMatchObject({ status_codigo: 'CONFIRMADA', pago: true, checkin: day(5), quantidade_hospedes: 2, valor_total: '700.00',
      observacoes: 'Chegamos à noite', hospede: { nome: 'cliente Teste', email: `${nonce}-cliente@example.test`, telefone: '11988887777' },
      quartos: [{ id_tipo_quarto: hotels.a.room, nome: 'Suíte A', quantidade: 1 }] });
    expect(byId[booked.pending].hospede).toEqual({ nome: 'outro' });
    expect(byId[booked.cancelled].hospede).toEqual({ nome: 'cliente' });
    expect(byId[booked.pending].observacoes).toBeNull();
    const [[{ cpf: realCpf }]] = await pool.execute('SELECT cpf FROM tb_usuario WHERE id_usuario=?', [people.client.id_usuario]);
    expect(JSON.stringify(r.body)).not.toContain(realCpf);
    expect(JSON.stringify(r.body)).not.toMatch(/"cpf"/);
  });

  test('filtros de período e situação', async () => {
    const r = await list(people.managerA, hotels.a.id, `?de=${day(0)}&ate=${day(360)}&status=CONFIRMADA`);
    expect(r.body.data.items.map(i => i.id_reserva).sort()).toEqual([booked.paid, booked.far].sort());
    const window = await list(people.managerA, hotels.a.id, `?de=${day(8)}&ate=${day(9)}`);
    expect(window.body.data.items.map(i => i.id_reserva)).toEqual([booked.pending]);
  });

  test('outro gestor, vínculo inativo e cliente não acessam', async () => {
    expect((await list(people.managerB, hotels.a.id)).status).toBe(404);
    expect((await list(people.managerA, hotels.b.id)).status).toBe(404);
    expect((await list(people.formerManager, hotels.a.id)).status).toBe(404);
    expect((await list(people.client, hotels.a.id)).status).toBe(403);
    const own = await list(people.managerB, hotels.b.id);
    expect(own.body.data.items.map(i => i.id_reserva)).toEqual([booked.otherHotel]);
    const admin = await list(people.admin, hotels.b.id);
    expect(admin.status).toBe(200);
  });

  test('detalhe: endereço e contato do hotel só na reserva paga; outro cliente não lê', async () => {
    const paid = await request(app).get(`/api/v1/reservas/${booked.paid}`).set(headers(people.client));
    expect(paid.status).toBe(200);
    expect(paid.body.data.hospedagem).toMatchObject({ id_hotel: hotels.a.id, checkin_inicio: '14:00:00', checkout_fim: '12:00:00',
      localizacao: { bairro: 'Centro', cidade: 'Uberlândia', uf: 'MG' },
      endereco: { rua: 'Rua Fictícia', numero: '100', cidade: 'Uberlândia', uf: 'MG', cep: '38400000' },
      contato: { telefone: '3433334444' } });
    expect(paid.body.data.pago_em).toBe('2026-12-01 10:00:00');
    const pending = await request(app).get(`/api/v1/reservas/${booked.pending}`).set(headers(people.other));
    expect(pending.body.data.hospedagem).toMatchObject({ endereco: null, contato: null, localizacao: { cidade: 'Uberlândia' } });
    expect(pending.body.data.pago_em).toBeNull();
    const cancelled = await request(app).get(`/api/v1/reservas/${booked.cancelled}`).set(headers(people.client));
    expect(cancelled.body.data.hospedagem.endereco).toBeNull();
    const noAddress = await request(app).get(`/api/v1/reservas/${booked.otherHotel}`).set(headers(people.client));
    expect(noAddress.body.data.hospedagem).toMatchObject({ localizacao: null, endereco: null });
    expect((await request(app).get(`/api/v1/reservas/${booked.paid}`).set(headers(people.other))).status).toBe(403);
  });
});
