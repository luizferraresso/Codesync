'use strict';
const request = require('supertest');
const pool = require('../../src/config/database');
const app = require('../../src/app');
const { hashPassword, signToken } = require('../../src/utils/security');
const run = process.env.RUN_DB_TESTS === '1';
const nonce = `favorito-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const headers = user => ({ Authorization: `Bearer ${signToken(user,true)}` });
let owner, other, publishedId, draftId;
const hotelIds = [], userIds = [];

(run ? describe : describe.skip)('Favoritos com MySQL real', () => {
  beforeAll(async () => {
    const hash = await hashPassword('TesteFavorito#2026');
    for (const [suffix, cpf] of [['owner', '52998224725'], ['other', '11144477735']]) {
      const [r] = await pool.execute('INSERT INTO tb_usuario (nome,email,senha_hash,tipo_usuario,cpf) VALUES (?,?,?,?,?)',
        ['Favorito', `${nonce}-${suffix}@example.test`, hash, 'CLIENTE', cpf]);
      const user = { id_usuario: String(r.insertId), tipo_usuario: 'CLIENTE', token_version: 0 };
      userIds.push(user.id_usuario);
      if (suffix === 'owner') owner = user; else other = user;
    }
    const [published] = await pool.execute("INSERT INTO tb_hotel (nome,estado_publicacao) VALUES (?,'APROVADA')", [`${nonce}-pub`]);
    const [draft] = await pool.execute("INSERT INTO tb_hotel (nome,estado_publicacao) VALUES (?,'RASCUNHO')", [`${nonce}-draft`]);
    publishedId = String(published.insertId); draftId = String(draft.insertId);
    hotelIds.push(publishedId, draftId);
  });
  afterAll(async () => {
    try {
      if (userIds.length) await pool.query('DELETE FROM tb_favorito WHERE id_usuario IN (?)', [userIds]);
      if (hotelIds.length) await pool.query('DELETE FROM tb_hotel WHERE id_hotel IN (?)', [hotelIds]);
      if (userIds.length) await pool.query('DELETE FROM tb_usuario WHERE id_usuario IN (?)', [userIds]);
    } finally { await pool.end(); }
  });

  test('favoritar é idempotente, isolado por conta e removível', async () => {
    for (let i = 0; i < 2; i++) {
      const r = await request(app).put(`/api/v1/favoritos/${publishedId}`).set(headers(owner));
      expect(r.status).toBe(200);
    }
    const mine = await request(app).get('/api/v1/favoritos').set(headers(owner));
    expect(mine.body.data.map(item => item.id_hotel)).toEqual([publishedId]);
    const theirs = await request(app).get('/api/v1/favoritos').set(headers(other));
    expect(theirs.body.data).toEqual([]);
    expect((await request(app).delete(`/api/v1/favoritos/${publishedId}`).set(headers(owner))).status).toBe(200);
    expect((await request(app).delete(`/api/v1/favoritos/${publishedId}`).set(headers(owner))).status).toBe(200);
    expect((await request(app).get('/api/v1/favoritos').set(headers(owner))).body.data).toEqual([]);
  });
  test('hospedagem em rascunho ou inexistente não pode ser favoritada', async () => {
    expect((await request(app).put(`/api/v1/favoritos/${draftId}`).set(headers(owner))).status).toBe(404);
    expect((await request(app).put('/api/v1/favoritos/999999999').set(headers(owner))).status).toBe(404);
    const [rows] = await pool.execute('SELECT COUNT(*) AS total FROM tb_favorito WHERE id_usuario = ?', [owner.id_usuario]);
    expect(Number(rows[0].total)).toBe(0);
  });
});
