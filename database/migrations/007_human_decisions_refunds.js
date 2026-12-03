'use strict';
// 006 permanece reservado ao plano de repasses. Migração aditiva e retomável.
const fs = require('node:fs');
const path = require('node:path');
const columns = {
  tb_ocorrencia: { versao: 'INT UNSIGNED NOT NULL DEFAULT 1' },
  tb_penalidade: {
    id_decisao: 'BIGINT UNSIGNED NULL', versao: 'INT UNSIGNED NOT NULL DEFAULT 1',
    revogada_em: 'DATETIME(6) NULL', revogada_por: 'BIGINT UNSIGNED NULL', motivo_revogacao: 'VARCHAR(1000) NULL'
  },
  tb_reserva: { requer_revisao: 'BOOLEAN NOT NULL DEFAULT FALSE' }
};
const tables = ['tb_workflow_control','tb_ocorrencia_analise','tb_estorno','tb_estorno_historico'];
async function migrate(tx) {
  for (const [table, fields] of Object.entries(columns)) for (const [name, definition] of Object.entries(fields)) {
    const [found] = await tx.execute('SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?', [table,name]);
    if (!found.length) await tx.query(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
  }
  const schema = fs.readFileSync(path.join(__dirname,'../01_schema.sql'),'utf8');
  for (const table of tables) {
    const statement = schema.match(new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\([\\s\\S]*?\\) ENGINE=InnoDB;`));
    if (!statement) throw new Error('WORKFLOW_SCHEMA_MISSING');
    await tx.query(statement[0]);
  }
  const [indexes] = await tx.execute("SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='tb_penalidade' AND INDEX_NAME='uq_penalidade_decisao'");
  if (!indexes.length) await tx.query('ALTER TABLE tb_penalidade ADD UNIQUE INDEX uq_penalidade_decisao (id_decisao)');
  const [keys] = await tx.execute("SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME='tb_penalidade' AND CONSTRAINT_NAME='fk_penalidade_decisao'");
  if (!keys.length) await tx.query('ALTER TABLE tb_penalidade ADD CONSTRAINT fk_penalidade_decisao FOREIGN KEY (id_decisao) REFERENCES tb_ocorrencia_analise(id_analise) ON DELETE RESTRICT');
  await tx.execute('INSERT IGNORE INTO tb_workflow_control (id) VALUES (1)');
}
module.exports = migrate;
module.exports.columns = columns;
module.exports.tables = tables;
