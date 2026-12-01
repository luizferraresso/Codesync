'use strict';
// L0: apenas SELECT/SHOW; nunca altera schema, permissões ou dados.
async function inventory(connection) {
  const [[database]] = await connection.query('SELECT DATABASE() AS name, VERSION() AS version, UTC_TIMESTAMP(6) AS checked_at_utc');
  const [grants] = await connection.query('SHOW GRANTS');
  const dbScope = '`' + database.name.replace(/`/g, '``') + '`.*';
  const canInspectAllTriggers = grants.some(row => {
    const grant = Object.values(row)[0];
    const match = /^GRANT (.+) ON (.+) TO /i.exec(grant);
    return match && ['*.*', dbScope, database.name + '.*'].includes(match[2]) &&
      /(?:^|, )(?:ALL PRIVILEGES|TRIGGER)(?:,|$)/.test(match[1]);
  });
  const [triggers] = await connection.query(`SELECT TRIGGER_NAME AS name, EVENT_OBJECT_TABLE AS table_name,
    ACTION_TIMING AS timing, EVENT_MANIPULATION AS operation
    FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE() ORDER BY TRIGGER_NAME`);
  const [logTables] = await connection.query(`SELECT TABLE_NAME AS name FROM information_schema.TABLES
    WHERE TABLE_SCHEMA=DATABASE() AND LEFT(TABLE_NAME,7)='tb_log_' ORDER BY TABLE_NAME`);
  const [volumes] = await connection.query(`SELECT entidade, acao, operacao, resultado, COUNT(*) AS total,
    SUM(id_registro IS NULL) AS without_record_id FROM tb_log
    GROUP BY entidade,acao,operacao,resultado ORDER BY entidade,acao,operacao,resultado`);
  const [[watermark]] = await connection.query('SELECT COALESCE(MAX(id_log),0) AS max_id, COUNT(*) AS total FROM tb_log');
  return { database: database.name, mysqlVersion: database.version, checkedAtUtc: database.checked_at_utc,
    triggerInspection: { authoritative: Boolean(canInspectAllTriggers), visibleCount: triggers.length,
      conclusion: canInspectAllTriggers ? (triggers.length ? 'TRIGGERS_PRESENT' : 'NO_TRIGGERS') : 'INSUFFICIENT_METADATA_PRIVILEGE', triggers },
    logTables, volumes, watermark, readOnly: true };
}
module.exports = inventory;
if (require.main === module) {
  const pool = require('../src/config/database');
  inventory(pool).then(report => console.log(JSON.stringify(report, null, 2)))
    .catch(error => { console.error(error.code || 'INVENTORY_FAILED'); process.exitCode = 1; })
    .finally(() => pool.end());
}
