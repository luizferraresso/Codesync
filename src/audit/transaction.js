'use strict';
const context = require('./context');
// Toda chamada a execute/query do pool utiliza esta conexão no escopo assíncrono.
// Conexões emprestadas por serviços antigos não podem confirmar antes da auditoria.
async function run(fn) {
  if (context.transactions.getStore()) return fn(context.transactions.getStore());
  const pool = require('../config/database');
  const tx = await pool.getConnection();
  try {
    await tx.query("SET time_zone = '+00:00'");
    await tx.beginTransaction();
    const value = await context.transactions.run(tx, () => fn(tx));
    await tx.commit();
    return value;
  } catch (error) {
    try { await tx.rollback(); } catch { /* Preserva a falha original. */ }
    throw error;
  } finally { tx.release(); }
}
module.exports = { run };
