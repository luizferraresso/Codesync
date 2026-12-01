'use strict';
// DDL MySQL é auto-commit: cada coluna/índice/FK tem verificação para retomada idempotente.
const domains = require('../../src/audit/domains');
const common = {
  event_id: 'CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL',
  request_id: 'CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL',
  operation_id: 'CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL',
  evento: 'VARCHAR(100) NULL',
  resultado: "ENUM('SUCESSO','FALHA','NEGADO') NULL",
  motivo: 'VARCHAR(500) NULL',
  origem: "ENUM('API','WORKER','WEBHOOK','OPERADOR','MIGRACAO') NOT NULL DEFAULT 'MIGRACAO'",
  actor_id: 'BIGINT UNSIGNED NULL',
  actor_id_original: 'BIGINT UNSIGNED NULL',
  actor_profile: 'VARCHAR(40) NULL',
  subject_id: 'BIGINT UNSIGNED NULL',
  subject_id_original: 'BIGINT UNSIGNED NULL',
  entidade_id_original: 'BIGINT UNSIGNED NULL',
  hotel_id_original: 'BIGINT UNSIGNED NULL',
  ocorrido_em: 'DATETIME(6) NULL',
  registrado_em: 'DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6))',
  legacy_source: 'VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL',
  legacy_id_log: 'BIGINT UNSIGNED NULL',
  metadados: 'JSON NULL',
  diff: 'JSON NULL'
};
function commonDDL(skip = []) {
  return Object.entries(common).filter(([key]) => !skip.includes(key)).map(([key,type]) => `  ${key} ${key === 'event_id' ? 'CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID())' : type}`).join(',\n');
}
function indexes(cfg) {
  return {
    [`uq_la_${cfg.short}_event`]: 'UNIQUE (event_id)',
    [`uq_la_${cfg.short}_legacy`]: 'UNIQUE (legacy_source,legacy_id_log)',
    [`ix_la_${cfg.short}_entity`]: 'INDEX (entidade_id_original,ocorrido_em,event_id)',
    [`ix_la_${cfg.short}_actor`]: 'INDEX (actor_id_original,ocorrido_em,event_id)',
    [`ix_la_${cfg.short}_event`]: 'INDEX (evento,ocorrido_em,event_id)',
    [`ix_la_${cfg.short}_result`]: 'INDEX (resultado,ocorrido_em,event_id)',
    [`ix_la_${cfg.short}_request`]: 'INDEX (request_id,ocorrido_em,event_id)',
    [`ix_la_${cfg.short}_operation`]: 'INDEX (operation_id,ocorrido_em,event_id)',
    [`ix_la_${cfg.short}_scope`]: 'INDEX (hotel_id_original,ocorrido_em,event_id)'
  };
}
function indexDDL(cfg) {
  return Object.entries(indexes(cfg)).map(([name,value]) => '  '+value.replace(/^(UNIQUE|INDEX) /, '$1 '+name+' ')).join(',\n');
}
function referenceDDL(cfg) {
  return `  CONSTRAINT fk_la_${cfg.short}_actor FOREIGN KEY (actor_id) REFERENCES tb_usuario(id_usuario) ON DELETE SET NULL,
  CONSTRAINT fk_la_${cfg.short}_subject FOREIGN KEY (subject_id) REFERENCES tb_usuario(id_usuario) ON DELETE SET NULL`;
}
function createDomain(cfg) {
  return `CREATE TABLE IF NOT EXISTS ${cfg.table} (
  ${cfg.pk} BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ${cfg.entityColumn} BIGINT UNSIGNED NULL,
  id_usuario BIGINT UNSIGNED NULL,
  acao ENUM('INSERT','UPDATE','DELETE') NULL,
  campo_alterado VARCHAR(60) NULL,
  valor_anterior TEXT NULL,
  valor_novo TEXT NULL,
  ip VARCHAR(45) NULL,
  data_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
${commonDDL()},
${indexDDL(cfg)},
  CONSTRAINT ${cfg.entityFk} FOREIGN KEY (${cfg.entityColumn}) REFERENCES ${cfg.entityTable}(${cfg.entityPk}) ON DELETE SET NULL,
  CONSTRAINT fk_la_${cfg.short}_legacy_actor FOREIGN KEY (id_usuario) REFERENCES tb_usuario(id_usuario) ON DELETE SET NULL,
${referenceDDL(cfg)}
) ENGINE=InnoDB;`;
}
const generic = {table:'tb_log',pk:'id_log',short:'legacy'};
function createLegacy() {
  return `CREATE TABLE IF NOT EXISTS tb_log (
  id_log BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  id_usuario BIGINT UNSIGNED NULL,
  perfil VARCHAR(40) NULL,
  acao VARCHAR(100) NOT NULL,
  operacao VARCHAR(100) NULL,
  entidade VARCHAR(80) NULL,
  id_registro BIGINT UNSIGNED NULL,
  resultado ENUM('SUCESSO','FALHA','NEGADO') NOT NULL,
  origem VARCHAR(100) NOT NULL DEFAULT 'API',
  motivo VARCHAR(500) NOT NULL DEFAULT 'Evento sem motivo informado',
  detalhes JSON NULL,
  ip VARCHAR(45) NULL,
  data_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
${commonDDL(['resultado','origem','motivo'])},
${indexDDL(generic)},
  INDEX ix_log_usuario_data (id_usuario,data_hora),
  INDEX ix_log_entidade_registro (entidade,id_registro),
  INDEX ix_log_acao_data (acao,data_hora),
  CONSTRAINT fk_log_usuario FOREIGN KEY (id_usuario) REFERENCES tb_usuario(id_usuario) ON DELETE SET NULL,
${referenceDDL(generic)}
) ENGINE=InnoDB;`;
}
const controls = [
`CREATE TABLE IF NOT EXISTS tb_audit_control (
  id TINYINT UNSIGNED PRIMARY KEY,
  schema_version INT UNSIGNED NOT NULL DEFAULT 4,
  write_mode ENUM('DUAL','DOMAIN_ONLY') NOT NULL DEFAULT 'DUAL',
  cutover_utc DATETIME(6) NULL,
  cutover_max_id BIGINT UNSIGNED NULL,
  legacy_readonly BOOLEAN NOT NULL DEFAULT FALSE,
  atualizado_em DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
  CONSTRAINT ck_audit_single_control CHECK (id=1)
) ENGINE=InnoDB;`,
`CREATE TABLE IF NOT EXISTS tb_audit_backfill_checkpoint (
  name VARCHAR(64) PRIMARY KEY,
  high_watermark BIGINT UNSIGNED NOT NULL,
  last_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('PENDENTE','EXECUTANDO','CONCLUIDO') NOT NULL DEFAULT 'PENDENTE',
  iniciado_em DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
  atualizado_em DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6))
) ENGINE=InnoDB;`,
`CREATE TABLE IF NOT EXISTS tb_audit_backfill_result (
  legacy_id_log BIGINT UNSIGNED PRIMARY KEY,
  domain VARCHAR(16) NULL,
  event_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  status ENUM('IMPORTADO','NAO_MAPEADO') NOT NULL,
  reason_code VARCHAR(64) NOT NULL,
  processado_em DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
  UNIQUE uq_audit_backfill_event (domain,event_id)
) ENGINE=InnoDB;`
];
async function addReferences(tx,cfg) {
  const [existing] = await tx.execute(`SELECT CONSTRAINT_NAME AS name, COLUMN_NAME AS col,
    REFERENCED_TABLE_NAME AS target FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND REFERENCED_TABLE_NAME IS NOT NULL`,[cfg.table]);
  if (cfg.entityColumn) {
    const references = existing.filter(r => r.col === cfg.entityColumn);
    for (const ref of references) {
      if (!/^[a-zA-Z0-9_]+$/.test(ref.name) || ref.target !== cfg.entityTable) throw new Error('AUDIT_FK_DIVERGENT');
      const [[rule]] = await tx.execute(`SELECT DELETE_RULE AS deletion FROM information_schema.REFERENTIAL_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA=DATABASE() AND CONSTRAINT_NAME=? AND TABLE_NAME=?`,[ref.name,cfg.table]);
      if (rule.deletion !== 'SET NULL') await tx.query(`ALTER TABLE ${cfg.table} DROP FOREIGN KEY \`${ref.name}\``);
    }
    await tx.query(`ALTER TABLE ${cfg.table} MODIFY ${cfg.entityColumn} BIGINT UNSIGNED NULL`);
    const [current] = await tx.execute(`SELECT 1 FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=? AND REFERENCED_TABLE_NAME IS NOT NULL`,[cfg.table,cfg.entityColumn]);
    if (!current.length) await tx.query(`ALTER TABLE ${cfg.table} ADD CONSTRAINT ${cfg.entityFk}
      FOREIGN KEY (${cfg.entityColumn}) REFERENCES ${cfg.entityTable}(${cfg.entityPk}) ON DELETE SET NULL`);
    await tx.query(`ALTER TABLE ${cfg.table} MODIFY acao ENUM('INSERT','UPDATE','DELETE') NULL`);
  }
  for (const [column,suffix] of [['actor_id','actor'],['subject_id','subject']]) {
    if(!existing.some(r=>r.col===column)) await tx.query(`ALTER TABLE ${cfg.table} ADD CONSTRAINT fk_la_${cfg.short}_${suffix}
      FOREIGN KEY (${column}) REFERENCES tb_usuario(id_usuario) ON DELETE SET NULL`);
  }
}
async function migrate(tx) {
  await tx.query("SET time_zone='+00:00'");
  for (const cfg of Object.values(domains)) await tx.query(createDomain(cfg));
  for (const cfg of [generic,...Object.values(domains)]) {
    const [columns] = await tx.execute(`SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?`,[cfg.table]);
    const names = new Set(columns.map(c=>c.name));
    for(const [column,type] of Object.entries(common)) if(!names.has(column))
      await tx.query(`ALTER TABLE ${cfg.table} ADD COLUMN ${column} ${type}`);
    const original = cfg.entityColumn || 'id_registro';
    await tx.query(`UPDATE ${cfg.table} SET
      event_id=COALESCE(event_id,UUID()),evento=COALESCE(evento,'LEGADO_PENDENTE'),
      actor_id=COALESCE(actor_id,id_usuario),actor_id_original=COALESCE(actor_id_original,id_usuario),
      entidade_id_original=COALESCE(entidade_id_original,${original}),
      ocorrido_em=COALESCE(ocorrido_em,data_hora),legacy_source=COALESCE(legacy_source,'${cfg.table}'),
      legacy_id_log=COALESCE(legacy_id_log,${cfg.pk}) WHERE event_id IS NULL`);
    await tx.query(`ALTER TABLE ${cfg.table} MODIFY event_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID())`);
    const [rows] = await tx.execute(`SELECT DISTINCT INDEX_NAME AS name FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?`,[cfg.table]);
    const present = new Set(rows.map(r=>r.name));
    for(const [name,value] of Object.entries(indexes(cfg))) if(!present.has(name))
      await tx.query(`ALTER TABLE ${cfg.table} ADD ${value.replace(/^(UNIQUE|INDEX) /,'$1 '+name+' ')}`);
    await addReferences(tx,cfg);
  }
  for(const sql of controls) await tx.query(sql);
  await tx.query('INSERT IGNORE INTO tb_audit_control (id) VALUES (1)');
}
module.exports = migrate;
module.exports.freshDDL = () => [createLegacy(),...Object.values(domains).map(createDomain),...controls,
  'INSERT IGNORE INTO tb_audit_control (id) VALUES (1);'].join('\n\n');
