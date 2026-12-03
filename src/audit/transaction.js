'use strict';
const context = require('./context');
const rollbackOnly = new WeakMap();
// Toda chamada a execute/query do pool utiliza esta conexão no escopo assíncrono.
// Conexões emprestadas por serviços antigos não podem confirmar antes da auditoria.
async function run(fn) {
  const current = context.transactions.getStore();
  if (current) {
    try { return await fn(current); }
    catch (error) { rollbackOnly.set(current,error); throw error; }
  }
  const pool = require('../config/database');
  const tx = await pool.getConnection();
  try {
    await tx.query("SET time_zone = '+00:00'");
    await tx.beginTransaction();
    const value = await context.transactions.run(tx, () => fn(tx));
    if (rollbackOnly.has(tx)) throw rollbackOnly.get(tx);
    await tx.commit();
    return value;
  } catch (error) {
    try { await tx.rollback(); } catch { /* Preserva a falha original. */ }
    throw error;
  } finally { rollbackOnly.delete(tx); tx.release(); }
}
module.exports = { run };
