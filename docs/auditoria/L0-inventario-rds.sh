#!/usr/bin/env bash
set -Eeuo pipefail
# Consulta de metadados com a conta atual da aplicação; não solicita segredo administrativo.
docker exec -i hospedja-api node <<'JS'
const pool = require('./src/config/database');
(async () => {
  const c = await pool.getConnection();
  try {
    const [[db]] = await c.query('SELECT DATABASE() AS name, VERSION() AS version, UTC_TIMESTAMP(6) AS checked_at_utc');
    const [grants] = await c.query('SHOW GRANTS');
    const scope = '`' + db.name + '`.*';
    const authoritative = grants.some(row => {
      const match = /^GRANT (.+) ON (.+) TO /i.exec(Object.values(row)[0]);
      return match && ['*.*',scope,db.name+'.*'].includes(match[2]) && /(?:^|, )(?:ALL PRIVILEGES|TRIGGER)(?:,|$)/.test(match[1]);
    });
    const [triggers] = await c.query(`SELECT TRIGGER_NAME AS name,EVENT_OBJECT_TABLE AS table_name,ACTION_TIMING AS timing,
      EVENT_MANIPULATION AS operation FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE() ORDER BY TRIGGER_NAME`);
    const [volumes] = await c.query(`SELECT entidade,acao,operacao,resultado,COUNT(*) AS total,
      SUM(id_registro IS NULL) AS without_record_id FROM tb_log GROUP BY entidade,acao,operacao,resultado ORDER BY entidade,acao`);
    console.log(JSON.stringify({database:db.name,mysqlVersion:db.version,checkedAtUtc:db.checked_at_utc,
      triggerInspection:{authoritative,visibleCount:triggers.length,triggers,conclusion:authoritative?(triggers.length?'TRIGGERS_PRESENT':'NO_TRIGGERS'):'INSUFFICIENT_METADATA_PRIVILEGE'},volumes,readOnly:true}));
  } finally {c.release();await pool.end();}
})().catch(error=>{console.error(error.code||'INVENTORY_FAILED');process.exitCode=1;});
JS
