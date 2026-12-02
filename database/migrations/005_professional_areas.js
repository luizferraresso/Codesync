'use strict';
// DDL MySQL faz commit implícito. Passos aditivos verificam existência para retomada.
// Só identificadores constantes deste módulo são interpolados; nenhum vem de HTTP.
const publication = "ENUM('RASCUNHO','ENVIADA','APROVADA','REPROVADA') NULL DEFAULT NULL";
const business = {
  versao: 'INT UNSIGNED NOT NULL DEFAULT 1',
  estado_publicacao: publication,
  publicado_legado: 'BOOLEAN NOT NULL DEFAULT TRUE',
  motivo_reprovacao: 'VARCHAR(500) NULL',
  data_decisao: 'DATETIME(6) NULL',
  admin_decisao_id: 'BIGINT UNSIGNED NULL'
};
const photo = {
  storage_key: 'VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL',
  mime_type: 'VARCHAR(30) NULL', bytes: 'BIGINT UNSIGNED NULL',
  largura: 'INT UNSIGNED NULL', altura: 'INT UNSIGNED NULL',
  excluida_em: 'DATETIME(6) NULL', criado_por: 'BIGINT UNSIGNED NULL'
};
const tables = ['tb_professional_control','tb_solicitacao_hospedagem','tb_idempotencia_profissional','tb_foto_guia','tb_recuperacao_senha'];
const requiredColumns = {
  tb_hotel: [...Object.keys(business),'publicar_email','publicar_telefone'],
  tb_tipo_quarto: Object.keys(business),
  tb_guia: [...Object.keys(business),'publicar_email','publicar_telefone'],
  tb_imagem_hospedagem: Object.keys(photo), tb_foto_tipo_quarto: Object.keys(photo),
  tb_foto_guia: ['id_foto','id_guia','url','legenda','principal','ordem',...Object.keys(photo)],
  tb_solicitacao_hospedagem: ['id_solicitacao','id_usuario','id_hotel','cnpj','endereco_rascunho','vinculo_concedido','criado_em','atualizado_em'],
  tb_idempotencia_profissional: ['id','actor_id','operation','idempotency_key','request_fingerprint','result','criado_em'],
  tb_recuperacao_senha: ['id_recuperacao','id_usuario','token_hash','expira_em','usado_em','revogado_em','criado_em','request_id','idempotency_key','payload_fingerprint'],
  tb_professional_control: ['id','schema_version','aplicado_em']
};
async function column(tx, table, name, definition) {
  const [rows] = await tx.execute('SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?',[table,name]);
  if (!rows.length) await tx.query(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
}
async function index(tx, table, name, definition) {
  const [rows] = await tx.execute('SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND INDEX_NAME=?',[table,name]);
  if (!rows.length) await tx.query(`ALTER TABLE ${table} ADD ${definition}`);
}
async function foreignKey(tx, table, name, field) {
  const [rows] = await tx.execute('SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_NAME=?',[table,name]);
  if (!rows.length) await tx.query(`ALTER TABLE ${table} ADD CONSTRAINT ${name} FOREIGN KEY (${field}) REFERENCES tb_usuario(id_usuario) ON DELETE SET NULL`);
}
async function migrate(tx) {
  await tx.query(`CREATE TABLE IF NOT EXISTS tb_professional_control (
    id TINYINT UNSIGNED PRIMARY KEY, schema_version SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    aplicado_em DATETIME(6) NULL, CONSTRAINT ck_professional_control_id CHECK (id=1)
  ) ENGINE=InnoDB`);
  await tx.execute('INSERT IGNORE INTO tb_professional_control (id,schema_version) VALUES (1,0)');
  const [[control]] = await tx.query('SELECT schema_version FROM tb_professional_control WHERE id=1');
  if (![0,5].includes(Number(control.schema_version))) throw new Error('PROFESSIONAL_SCHEMA_DIVERGENT');
  for (const table of ['tb_hotel','tb_tipo_quarto','tb_guia']) {
    for (const [name,definition] of Object.entries(business)) await column(tx,table,name,definition);
    // NULL + legado=1 preserva vigência preexistente, sem inventar decisão/aprovador.
    // Defaults finais só se aplicam a novos INSERTs.
    await tx.query(`ALTER TABLE ${table} ALTER COLUMN estado_publicacao SET DEFAULT 'RASCUNHO'`);
    await tx.query(`ALTER TABLE ${table} ALTER COLUMN publicado_legado SET DEFAULT FALSE`);
    await index(tx,table,`ix_prof_${table.slice(3)}_publication`,`INDEX ix_prof_${table.slice(3)}_publication (estado_publicacao,status)`);
    await foreignKey(tx,table,`fk_prof_${table.slice(3)}_decisor`,'admin_decisao_id');
  }
  for (const table of ['tb_hotel','tb_guia']) {
    await column(tx,table,'publicar_email','BOOLEAN NOT NULL DEFAULT FALSE');
    await column(tx,table,'publicar_telefone','BOOLEAN NOT NULL DEFAULT FALSE');
  }
  await tx.query(`CREATE TABLE IF NOT EXISTS tb_solicitacao_hospedagem (
    id_solicitacao BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    id_usuario BIGINT UNSIGNED NOT NULL, id_hotel BIGINT UNSIGNED NOT NULL,
    cnpj CHAR(14) NULL, endereco_rascunho JSON NULL, vinculo_concedido BOOLEAN NOT NULL DEFAULT FALSE,
    criado_em DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
    atualizado_em DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
    UNIQUE uq_prof_solicitacao_hotel (id_hotel), INDEX ix_prof_solicitacao_usuario (id_usuario,id_solicitacao),
    CONSTRAINT fk_prof_solicitacao_usuario FOREIGN KEY (id_usuario) REFERENCES tb_usuario(id_usuario) ON DELETE RESTRICT,
    CONSTRAINT fk_prof_solicitacao_hotel FOREIGN KEY (id_hotel) REFERENCES tb_hotel(id_hotel) ON DELETE RESTRICT
  ) ENGINE=InnoDB`);
  await column(tx,'tb_solicitacao_hospedagem','endereco_rascunho','JSON NULL');
  await column(tx,'tb_solicitacao_hospedagem','vinculo_concedido','BOOLEAN NOT NULL DEFAULT FALSE');
  await tx.query(`CREATE TABLE IF NOT EXISTS tb_idempotencia_profissional (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, actor_id BIGINT UNSIGNED NOT NULL,
    operation VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    idempotency_key CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    request_fingerprint BINARY(32) NOT NULL, result JSON NOT NULL,
    criado_em DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
    UNIQUE uq_prof_idempotencia (actor_id,operation,idempotency_key),
    INDEX ix_prof_idempotencia_data (criado_em),
    CONSTRAINT fk_prof_idempotencia_actor FOREIGN KEY (actor_id) REFERENCES tb_usuario(id_usuario) ON DELETE RESTRICT
  ) ENGINE=InnoDB`);
  await tx.query(`CREATE TABLE IF NOT EXISTS tb_foto_guia (
    id_foto BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, id_guia BIGINT UNSIGNED NOT NULL,
    url VARCHAR(500) NOT NULL, legenda VARCHAR(150) NULL,
    principal BOOLEAN NOT NULL DEFAULT FALSE, ordem SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    criado_em DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
    INDEX ix_prof_foto_guia (id_guia,principal,ordem),
    CONSTRAINT fk_prof_foto_guia FOREIGN KEY (id_guia) REFERENCES tb_guia(id_guia) ON DELETE RESTRICT
  ) ENGINE=InnoDB`);
  for (const table of ['tb_imagem_hospedagem','tb_foto_tipo_quarto','tb_foto_guia']) {
    for (const [name,definition] of Object.entries(photo)) await column(tx,table,name,definition);
    await index(tx,table,`uq_prof_${table.slice(3)}_storage`,`UNIQUE uq_prof_${table.slice(3)}_storage (storage_key)`);
    await foreignKey(tx,table,`fk_prof_${table.slice(3)}_autor`,'criado_por');
  }
  await tx.query(`CREATE TABLE IF NOT EXISTS tb_recuperacao_senha (
    id_recuperacao CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    id_usuario BIGINT UNSIGNED NULL, token_hash BINARY(32) NOT NULL,
    expira_em DATETIME(6) NOT NULL, usado_em DATETIME(6) NULL, revogado_em DATETIME(6) NULL,
    criado_em DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
    request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    idempotency_key CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    payload_fingerprint BINARY(32) NULL,
    UNIQUE uq_prof_reset_token (token_hash), UNIQUE uq_prof_reset_idempotency (idempotency_key),
    INDEX ix_prof_reset_usuario (id_usuario,expira_em), INDEX ix_prof_reset_expira (expira_em),
    CONSTRAINT fk_prof_reset_usuario FOREIGN KEY (id_usuario) REFERENCES tb_usuario(id_usuario) ON DELETE SET NULL,
    CONSTRAINT ck_prof_reset_expira CHECK (expira_em>criado_em)
  ) ENGINE=InnoDB`);
  await column(tx,'tb_recuperacao_senha','revogado_em','DATETIME(6) NULL');
  for (const [table,names] of Object.entries(requiredColumns)) {
    const [rows] = await tx.execute('SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?',[table]);
    const present = new Set(rows.map(row=>row.COLUMN_NAME));
    if (names.some(name=>!present.has(name))) throw new Error('PROFESSIONAL_SCHEMA_INCOMPLETE');
  }
  await tx.execute('UPDATE tb_professional_control SET schema_version=5,aplicado_em=COALESCE(aplicado_em,UTC_TIMESTAMP(6)) WHERE id=1');
}
module.exports = migrate;
module.exports.requiredColumns = requiredColumns;
module.exports.tables = tables;
// Tabelas novas gravadas pela API (tb_professional_control é escrita só pela migração).
module.exports.writableTables = ['tb_solicitacao_hospedagem','tb_idempotencia_profissional','tb_foto_guia','tb_recuperacao_senha'];
