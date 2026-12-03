'use strict';

const fs = require('node:fs');
const path = require('node:path');
const pool = require('../src/config/database');
const documents = require('./lib/document-constraints');

(async () => {
  const tx = await pool.getConnection();
  let lockAcquired = false;

  try {
    const [[{ locked }]] = await tx.query(
      "SELECT GET_LOCK('hospedja_migrations',30) AS locked"
    );

    if (Number(locked) !== 1) {
      throw new Error('Outro processo esta executando migracoes');
    }

    lockAcquired = true;

    const [columns] = await tx.execute(`
      SELECT 1 FROM information_schema.columns
      WHERE table_schema=DATABASE()
        AND table_name='tb_usuario'
        AND column_name='token_version'
    `);

    if (!columns.length) {
      await tx.query(
        fs.readFileSync(
          path.join(__dirname, '../database/migrations/001_token_version.sql'),
          'utf8'
        )
      );
      console.log('Aplicada migracao 001_token_version');
    }

    const [[{ invalidCpf }]] = await tx.query(`
      SELECT COUNT(*) AS invalidCpf FROM tb_usuario
      WHERE cpf IS NULL OR NOT (${documents.cpf})
    `);

    const [[{ invalidCnpj }]] = await tx.query(`
      SELECT COUNT(*) AS invalidCnpj FROM tb_admin_hotel
      WHERE NOT (${documents.cnpj})
    `);

    const [duplicates] = await tx.query(`
      SELECT 1 FROM tb_usuario
      WHERE cpf IS NOT NULL
      GROUP BY cpf
      HAVING COUNT(*) > 1
      LIMIT 1
    `);

    if (Number(invalidCpf) || Number(invalidCnpj) || duplicates.length) {
      throw new Error(
        `DOCUMENTOS_PENDENTES: ${invalidCpf} CPF(s) ausente(s)/invalido(s), ` +
        `${invalidCnpj} CNPJ(s) invalido(s), duplicidade CPF: ` +
        `${duplicates.length ? 'sim' : 'nao'}. ` +
        'Corrija os dados reais antes de repetir a migracao.'
      );
    }

    const [constraints] = await tx.query(`
      SELECT CONSTRAINT_NAME AS name
      FROM information_schema.table_constraints
      WHERE CONSTRAINT_SCHEMA=DATABASE()
        AND CONSTRAINT_TYPE='CHECK'
    `);

    const present = new Set(constraints.map(row => row.name));

    const [logColumns] = await tx.execute(`
      SELECT 1 FROM information_schema.columns
      WHERE table_schema=DATABASE()
        AND table_name='tb_log'
        AND column_name='motivo'
    `);

    const statements = fs.readFileSync(
      path.join(
        __dirname,
        '../database/migrations/002_documentos_e_motivo_log.sql'
      ),
      'utf8'
    ).split(/;\s*(?:\r?\n|$)/).filter(sql => sql.trim());

    const pending = [
      !present.has('ck_usuario_cpf_dv'),
      !present.has('ck_admin_hotel_cnpj_dv'),
      !logColumns.length
    ];

    for (let i = 0; i < statements.length; i++) {
      if (pending[i]) {
        await tx.query(statements[i]);
        console.log(
          `Aplicada migracao 002_documentos_e_motivo_log, etapa ${i + 1}`
        );
      }
    }

    const [uniqueCpf] = await tx.query(`
      SELECT INDEX_NAME
      FROM information_schema.statistics
      WHERE TABLE_SCHEMA=DATABASE()
        AND TABLE_NAME='tb_usuario'
        AND NON_UNIQUE=0
      GROUP BY INDEX_NAME
      HAVING COUNT(*)=1 AND MAX(COLUMN_NAME)='cpf'
    `);

    if (!uniqueCpf.length) {
      await tx.query(
        'ALTER TABLE tb_usuario ADD CONSTRAINT uq_usuario_cpf UNIQUE (cpf)'
      );
    }

    const [cpfColumns] = await tx.query(`
      SELECT IS_NULLABLE
      FROM information_schema.columns
      WHERE table_schema=DATABASE()
        AND table_name='tb_usuario'
        AND column_name='cpf'
    `);

    if (cpfColumns[0]?.IS_NULLABLE !== 'NO') {
      await tx.query(
        'ALTER TABLE tb_usuario MODIFY cpf CHAR(11) NOT NULL'
      );
    }

    // Migracao 003: motivo da reprovacao de guias.
    const [guideReasonColumns] = await tx.execute(`
      SELECT 1 FROM information_schema.columns
      WHERE table_schema=DATABASE()
        AND table_name='tb_guia'
        AND column_name='motivo_reprovacao'
    `);

    if (!guideReasonColumns.length) {
      const migration = fs.readFileSync(
        path.join(
          __dirname,
          '../database/migrations/003_motivo_reprovacao_guia.sql'
        ),
        'utf8'
      ).replace(/^\uFEFF/, '');

      await tx.query(migration);
      console.log('Aplicada migracao 003_motivo_reprovacao_guia');
    }

    await require('../database/migrations/004_domain_audit')(tx);
    console.log('Validada migracao 004_domain_audit: tabelas setoriais, correlacao, legado e FKs preservadas.');
    await require('../database/migrations/005_professional_areas')(tx);
    console.log('Validada migracao 005_professional_areas: rascunhos, versoes, fotos e recuperacao.');
    await require('../database/migrations/007_human_decisions_refunds')(tx);
    console.log('Validada migracao 007_human_decisions_refunds: decisoes humanas, penalidades e estornos.');
    // A autenticacao por e-mail substituiu o prototipo TOTP, nao publicado; 006 segue reservada aos repasses.
    await require('../database/migrations/008_email_mfa')(tx);
    console.log('Validada migracao 008_email_mfa: desafios de login por e-mail.');
    await require('../database/migrations/009_reservation_context')(tx);
    console.log('Validada migracao 009_reservation_context: contexto contratado imutavel, sem backfill.');
    console.log(
      'Banco atualizado: CPF obrigatorio/unico, digitos CPF/CNPJ, ' +
      'motivo do log e motivo de reprovacao de guia.'
    );
  } finally {
    if (lockAcquired) {
      await tx.query("SELECT RELEASE_LOCK('hospedja_migrations')");
    }

    tx.release();
  }
})()
  .catch(err => {
    console.error('Migracao falhou:', err.code || err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
