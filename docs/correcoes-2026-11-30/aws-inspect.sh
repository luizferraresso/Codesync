#!/usr/bin/env bash
set -Eeuo pipefail
docker inspect --format 'container={{.Name}} image={{.Config.Image}} status={{.State.Status}} revision={{index .Config.Labels "org.opencontainers.image.revision"}} user={{.Config.User}}' hospedja-api
docker exec -i hospedja-api node <<'JS'
const p=require('./src/config/database');
(async()=>{
  const c=await p.getConnection();
  try {
    const [[v]]=await c.query('SELECT VERSION() AS version');
    const [columns]=await c.query("SHOW COLUMNS FROM tb_guia LIKE 'motivo_reprovacao'");
    const [[tables]]=await c.query('SELECT COUNT(*) AS total FROM information_schema.tables WHERE table_schema=DATABASE()');
    const [grants]=await c.query('SHOW GRANTS');
    const ddl=JSON.stringify(grants).toUpperCase();
    const [tls]=await c.query("SHOW SESSION STATUS LIKE 'Ssl_version'");
    console.log(JSON.stringify({version:v.version,tables:tables.total,hasMigration003:columns.length===1,appHasAlter:/ALL PRIVILEGES|\bALTER\b/.test(ddl),tls}));
  } finally {c.release();await p.end();}
})().catch(e=>{console.error(e.code||e.message);process.exitCode=1;});
JS
nginx -t
systemctl show hospedja-cert-renew.timer --property=ActiveState
systemctl show hospedja-cert-renew.service --property=Result,ExecMainStatus
openssl x509 -in /etc/letsencrypt/live/hospedja-ip/fullchain.pem -noout -dates
