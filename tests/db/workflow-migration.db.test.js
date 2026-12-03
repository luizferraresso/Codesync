'use strict';
const mysql=require('mysql2/promise');
const migration=require('../../database/migrations/007_human_decisions_refunds');
// Porta local do container descartável. Não aceita host nem credenciais da aplicação.
const run=process.env.RUN_DB_TESTS==='1' && process.env.WORKFLOW_ISOLATED_MYSQL_PORT && process.env.WORKFLOW_ISOLATED_MYSQL_PASSWORD;
(run?describe:describe.skip)('Upgrade aditivo 007 em schema legado isolado',()=>{
  let db;const name='hospedja_workflow_upgrade_test';
  beforeAll(async()=>{db=await mysql.createConnection({host:'127.0.0.1',port:Number(process.env.WORKFLOW_ISOLATED_MYSQL_PORT),user:'root',password:process.env.WORKFLOW_ISOLATED_MYSQL_PASSWORD,supportBigNumbers:true,bigNumberStrings:true});await db.query(`CREATE DATABASE IF NOT EXISTS ${name}`);await db.query(`USE ${name}`);});
  afterAll(async()=>{if(db){await db.query(`DROP DATABASE ${name}`);await db.end();}});
  test('preserva legados sem fabricar decisao, validador ou punicao retroativa; suporta retomada',async()=>{
    for(const [table,pk] of [['tb_usuario','id_usuario'],['tb_reserva','id_reserva'],['tb_pagamento','id_pagamento'],['tb_ocorrencia','id_ocorrencia']])await db.query(`CREATE TABLE ${table} (${pk} BIGINT UNSIGNED PRIMARY KEY,marca VARCHAR(50)) ENGINE=InnoDB`);
    await db.query('CREATE TABLE tb_penalidade (id_penalidade BIGINT UNSIGNED PRIMARY KEY,id_ocorrencia BIGINT UNSIGNED,descricao TEXT) ENGINE=InnoDB');
    await db.query("INSERT INTO tb_usuario VALUES (1,'legado')");
    await db.query("INSERT INTO tb_ocorrencia VALUES (1,'legado')");
    await db.query("INSERT INTO tb_penalidade VALUES (1,1,'preservar')");
    await migration(db);await migration(db);
    const [[p]]=await db.query('SELECT * FROM tb_penalidade');expect(p.descricao).toBe('preservar');expect(p.id_decisao).toBeNull();expect(p.versao).toBe(1);
    expect((await db.query('SELECT * FROM tb_ocorrencia_analise'))[0]).toHaveLength(0);
    expect((await db.query('SELECT * FROM tb_estorno'))[0]).toHaveLength(0);
    const [indexes]=await db.query("SELECT * FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='tb_penalidade' AND INDEX_NAME='uq_penalidade_decisao'");expect(indexes).toHaveLength(1);expect(Number(indexes[0].NON_UNIQUE)).toBe(0);
  });
});
