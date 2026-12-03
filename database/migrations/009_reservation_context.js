'use strict';
const fs = require('node:fs');
const path = require('node:path');
module.exports = async tx => {
  const schema = fs.readFileSync(path.join(__dirname, '../01_schema.sql'), 'utf8');
  const statement = schema.match(/CREATE TABLE IF NOT EXISTS tb_reserva_contexto \([\s\S]*?\) ENGINE=InnoDB;/);
  if (!statement) throw new Error('RESERVATION_CONTEXT_SCHEMA_MISSING');
  await tx.query(statement[0]);
};
