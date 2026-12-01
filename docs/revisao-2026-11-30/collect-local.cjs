'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const req = createRequire(path.resolve(__dirname, '../../package.json'));
const mysql = req('mysql2/promise');
(async () => {
  const db = await mysql.createConnection({ host: '127.0.0.1', port: 3309, user: 'hospedja_revisao', password: 'RevisaoLocalApp#2026', database: 'hospedja' });
  try {
    const q = async sql => (await db.query(sql))[0];
    const report = {
      checkedAt: new Date().toISOString(),
      version: await q('SELECT VERSION() AS version'),
      tables: await q("SELECT TABLE_NAME AS name,ENGINE AS engine FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type='BASE TABLE' ORDER BY TABLE_NAME"),
      constraints: await q('SELECT CONSTRAINT_TYPE AS type,COUNT(*) AS total FROM information_schema.table_constraints WHERE constraint_schema=DATABASE() GROUP BY CONSTRAINT_TYPE'),
      guiaColumn: await q("SHOW COLUMNS FROM tb_guia LIKE 'motivo_reprovacao'"),
      counts: await q("SELECT 'usuarios' AS entity,COUNT(*) AS total FROM tb_usuario UNION ALL SELECT 'hoteis',COUNT(*) FROM tb_hotel UNION ALL SELECT 'quartos',COUNT(*) FROM tb_tipo_quarto UNION ALL SELECT 'guias',COUNT(*) FROM tb_guia UNION ALL SELECT 'reservas',COUNT(*) FROM tb_reserva UNION ALL SELECT 'logs',COUNT(*) FROM tb_log"),
      reservations: await q('SELECT r.id_reserva,r.id_usuario,s.codigo,r.checkin,r.checkout,r.quantidade_hospedes FROM tb_reserva r JOIN tb_status_reserva s USING(id_status_reserva) ORDER BY r.id_reserva DESC LIMIT 5'),
      guideDecisions: await q('SELECT id_guia,status_aprovacao,motivo_reprovacao FROM tb_guia ORDER BY id_guia DESC LIMIT 6'),
      audit: await q('SELECT id_log,acao,entidade,id_registro,resultado,motivo FROM tb_log ORDER BY id_log DESC LIMIT 12'),
    };
    fs.writeFileSync(path.join(__dirname, 'evidencias/banco-inventario.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ version: report.version, tables: report.tables.length, constraints: report.constraints, counts: report.counts }, null, 2));
  } finally { await db.end(); }
})().catch(e => { console.error(e.code || e.message); process.exitCode = 1; });
