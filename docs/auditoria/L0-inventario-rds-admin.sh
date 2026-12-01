#!/usr/bin/env bash
set -Eeuo pipefail
# Só executar depois da ação manual do responsável em authorize-audit-inventory.py.
# Segredo permanece em memória e stdin de contêiner efêmero; não é gravado em arquivo ou argumento.
export HOSPEDJA_AUDIT_IMAGE="$(docker inspect --format '{{.Config.Image}}' hospedja-api)"
python3 - <<'PY'
import os, subprocess, time
secret = None
try:
    for _ in range(6):
        result = subprocess.run(['aws','secretsmanager','get-secret-value','--region','us-east-1',
            '--secret-id','arn:aws:secretsmanager:us-east-1:280911662488:secret:rds!db-e1908a77-06dc-4348-b943-c8c1256440fc-yi15Lf',
            '--query','SecretString','--output','text'],capture_output=True,text=True)
        if result.returncode == 0:
            secret = result.stdout
            break
        time.sleep(5)
    if not secret:
        raise SystemExit('Autorização temporária indisponível; nenhuma alteração de banco executada.')
    js = r"""
let data='';process.stdin.setEncoding('utf8');process.stdin.on('data',c=>data+=c);
process.stdin.on('end',async()=>{
  const credentials=JSON.parse(data);data='';
  process.env.DB_USER=credentials.username;process.env.DB_PASSWORD=credentials.password;
  const p=require('./src/config/database');let c;
  try {
    c=await p.getConnection();
    const [[db]]=await c.query('SELECT DATABASE() AS name, VERSION() AS version, UTC_TIMESTAMP(6) AS checked_at_utc');
    let [grants]=await c.query('SHOW GRANTS');
    const [[role]]=await c.query('SELECT CURRENT_ROLE() AS roles');
    if(String(role.roles).includes('rds_superuser_role')) {
      const [effective]=await c.query("SHOW GRANTS FOR CURRENT_USER USING 'rds_superuser_role'@'%'");
      grants=grants.concat(effective);
    }
    const scope='`'+db.name+'`.*';
    const authoritative=grants.some(row=>{
      const m=/^GRANT (.+) ON (.+) TO /i.exec(Object.values(row)[0]);
      return m&&['*.*',scope,db.name+'.*'].includes(m[2])&&/(?:^|, )(?:ALL PRIVILEGES|TRIGGER)(?:,|$)/.test(m[1]);
    });
    if(!authoritative)throw new Error('METADATA_PRIVILEGE_NOT_CONFIRMED');
    const [triggers]=await c.query(`SELECT TRIGGER_NAME AS name,EVENT_OBJECT_TABLE AS table_name,
      ACTION_TIMING AS timing,EVENT_MANIPULATION AS operation FROM information_schema.TRIGGERS
      WHERE TRIGGER_SCHEMA=DATABASE() ORDER BY TRIGGER_NAME`);
    console.log(JSON.stringify({database:db.name,mysqlVersion:db.version,checkedAtUtc:db.checked_at_utc,
      triggerInspection:{authoritative:true,visibleCount:triggers.length,triggers,conclusion:triggers.length?'TRIGGERS_PRESENT':'NO_TRIGGERS'},readOnly:true}));
  } catch(e){console.error(e.code||e.message);process.exitCode=1;}
  finally{if(c)c.release();await p.end();}
});
"""
    result = subprocess.run(['docker','run','--rm','-i','--env-file','/etc/hospedja/api.env',
        '-v','/etc/hospedja/certs:/etc/hospedja/certs:ro',os.environ['HOSPEDJA_AUDIT_IMAGE'],'node','-e',js],input=secret,text=True)
    if result.returncode:
        raise SystemExit('Inventário administrativo falhou; nenhuma alteração de schema foi executada.')
finally:
    secret = None
PY
