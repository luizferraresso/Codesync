'use strict';
const pool=require('../config/database');
async function userByEmail(email,tx=pool) {
  const [rows]=await tx.execute('SELECT id_usuario,email,status FROM tb_usuario WHERE email=? FOR UPDATE',[email]);return rows[0]||null;
}
async function revoke(userId,exceptId,tx) {
  await tx.execute(`UPDATE tb_recuperacao_senha SET revogado_em=UTC_TIMESTAMP(6)
    WHERE id_usuario=? AND usado_em IS NULL AND revogado_em IS NULL AND id_recuperacao<>?`,[userId,exceptId||'']);
}
async function create(data,tx) {
  await tx.execute(`INSERT INTO tb_recuperacao_senha
    (id_recuperacao,id_usuario,token_hash,expira_em,request_id) VALUES (?,?,?,?,?)`,
    [data.id,data.userId,data.hash,data.expiresAt,data.requestId]);
}
async function find(hash,tx=pool) {
  const [rows]=await tx.execute('SELECT id_usuario FROM tb_recuperacao_senha WHERE token_hash=?',[hash]);return rows[0]||null;
}
async function lockUser(userId,tx) {
  const [rows]=await tx.execute('SELECT id_usuario,email,status,tipo_usuario FROM tb_usuario WHERE id_usuario=? FOR UPDATE',[userId]);return rows[0]||null;
}
async function lockToken(hash,tx) {
  const [rows]=await tx.execute(`SELECT id_recuperacao,id_usuario,expira_em,usado_em,revogado_em,idempotency_key,payload_fingerprint
    FROM tb_recuperacao_senha WHERE token_hash=? FOR UPDATE`,[hash]);return rows[0]||null;
}
async function keyOwner(key,tx) {
  const [rows]=await tx.execute('SELECT id_recuperacao FROM tb_recuperacao_senha WHERE idempotency_key=?',[key]);return rows[0]||null;
}
async function changePassword(userId,hash,tx) {
  await tx.execute('UPDATE tb_usuario SET senha_hash=?,token_version=token_version+1 WHERE id_usuario=?',[hash,userId]);
}
async function consume(id,key,fingerprint,tx) {
  await tx.execute('UPDATE tb_recuperacao_senha SET usado_em=UTC_TIMESTAMP(6),idempotency_key=?,payload_fingerprint=? WHERE id_recuperacao=?',[key,fingerprint,id]);
}
module.exports={userByEmail,revoke,create,find,lockUser,lockToken,keyOwner,changePassword,consume};
