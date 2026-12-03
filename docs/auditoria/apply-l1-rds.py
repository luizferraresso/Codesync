"""Aplica somente L1 após ação manual; não concede permissões e remove a autorização ao terminar."""
import base64
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import time
from datetime import datetime, timezone

folder=Path(__file__).resolve().parent
root=folder.parents[1]
cli=root.parent/'operacao-aws-2026-10-29'/'aws.py'
instance='i-04224fefd180258c6'
policy='HospedjaDomainAuditL1Migration'
def aws(*args):
    r=subprocess.run([sys.executable,str(cli),*args],capture_output=True,text=True,encoding='utf-8')
    if r.returncode: raise RuntimeError(r.stderr)
    return json.loads(r.stdout) if r.stdout.strip() else None
for name in ['L1-schema.json','L1-schema-mysql84.json']:
    report=json.loads((folder/'evidencias'/name).read_text(encoding='utf-8'))
    if report['failed'] or report['passed']!=9: raise SystemExit('Validação local L1 incompleta: '+name)
authorization_path=folder/'evidencias/L1-autorizacao.json'
if not authorization_path.is_file(): raise SystemExit('Ação manual authorize-domain-audit-migration.py ainda não executada.')
authorization=json.loads(authorization_path.read_text(encoding='utf-8'))
snapshot=aws('rds','describe-db-snapshots','--db-snapshot-identifier',authorization['snapshot'],'--output','json')['DBSnapshots'][0]
if snapshot['Status']!='available' or snapshot['DBInstanceIdentifier']!='hospedja-db': raise SystemExit('Snapshot divergente ou indisponível.')
files=['database/migrations/004_domain_audit.js','src/audit/domains.js']
content={name:(root/name).read_bytes().replace(b'\r\n',b'\n') for name in files}
sha=hashlib.sha256(b''.join(name.encode()+content[name] for name in files)).hexdigest()
target='/var/tmp/hospedja-audit-l1-'+sha[:16]
commands=['#!/usr/bin/env bash','set -eu','umask 077',f'install -d -m 0700 {target}/database/migrations {target}/src/audit']
for name,data in content.items(): commands.append("printf '%s' '"+base64.b64encode(data).decode()+"' | base64 -d > "+target+'/'+name)
commands.append(f'chmod 0755 {target} {target}/database {target}/database/migrations {target}/src {target}/src/audit')
for name in files: commands.append('chmod 0644 '+target+'/'+name)
template=r'''
export HOSPEDJA_L1_IMAGE="$(docker inspect --format '{{.Config.Image}}' hospedja-api)"
docker run --rm -v '@TARGET@:/audit:ro' "$HOSPEDJA_L1_IMAGE" node -e "require('/audit/database/migrations/004_domain_audit'); console.log('Fontes L1 legiveis pelo usuario node.')"
python3 - <<'PY'
import os,subprocess,time
secret=None
try:
    for _ in range(12):
        r=subprocess.run(['aws','secretsmanager','get-secret-value','--region','us-east-1',
          '--secret-id','arn:aws:secretsmanager:us-east-1:280911662488:secret:rds!db-e1908a77-06dc-4348-b943-c8c1256440fc-yi15Lf',
          '--query','SecretString','--output','text'],capture_output=True,text=True)
        if r.returncode==0: secret=r.stdout;break
        time.sleep(5)
    if not secret: raise SystemExit('Autorização temporária L1 indisponível; schema preservado.')
    js=r"""
let data='';process.stdin.setEncoding('utf8');process.stdin.on('data',v=>data+=v);
process.stdin.on('end',async()=>{
const secret=JSON.parse(data);data='';process.env.DB_USER=secret.username;process.env.DB_PASSWORD=secret.password;
if(process.env.DB_HOST!=='hospedja-db.ci1qwsq42xet.us-east-1.rds.amazonaws.com'||process.env.DB_NAME!=='hospedja'){
 console.error('RDS_TARGET_DIVERGENT');process.exitCode=1;return;
}
const pool=require('./src/config/database');const crypto=require('node:crypto');let c,locked=false;
try{
 c=await pool.getConnection();const [[lock]]=await c.query("SELECT GET_LOCK('hospedja_migrations',30) AS ok");
 if(Number(lock.ok)!==1)throw new Error('MIGRATION_LOCK_UNAVAILABLE');locked=true;
 let [grants]=await c.query('SHOW GRANTS');const [[role]]=await c.query('SELECT CURRENT_ROLE() AS roles');
 if(String(role.roles).includes('rds_superuser_role')){const [effective]=await c.query("SHOW GRANTS FOR CURRENT_USER USING 'rds_superuser_role'@'%'");grants=grants.concat(effective);}
 const authority=grants.some(r=>{const m=/^GRANT (.+) ON (.+) TO /i.exec(Object.values(r)[0]);return m&&['*.*','`hospedja`.*','hospedja.*'].includes(m[2])&&/(?:^|, )(?:ALL PRIVILEGES|TRIGGER)(?:,|$)/.test(m[1]);});
 if(!authority)throw new Error('TRIGGER_METADATA_PRIVILEGE_NOT_CONFIRMED');
 const [triggers]=await c.query('SELECT TRIGGER_NAME FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE()');
 if(triggers.length)throw new Error('TRIGGERS_CHANGED_REVIEW_REQUIRED');
 const [[mark]]=await c.query('SELECT COALESCE(MAX(id_log),0) AS max_id FROM tb_log');
 const fields='id_log,id_usuario,perfil,acao,operacao,entidade,id_registro,resultado,origem,motivo,detalhes,ip,data_hora';
 const [before]=await c.execute('SELECT '+fields+' FROM tb_log WHERE id_log<=? ORDER BY id_log',[mark.max_id]);
 const hash=rows=>crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');const fingerprint=hash(before);
 await require('/audit/database/migrations/004_domain_audit')(c);
 const [after]=await c.execute('SELECT '+fields+' FROM tb_log WHERE id_log<=? ORDER BY id_log',[mark.max_id]);
 if(hash(after)!==fingerprint)throw new Error('LEGACY_PRESERVATION_CHECK_FAILED');
 const [[tables]]=await c.query("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type='BASE TABLE'");
 const [unsafe]=await c.query("SELECT CONSTRAINT_NAME FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND (TABLE_NAME='tb_log' OR LEFT(TABLE_NAME,7)='tb_log_') AND DELETE_RULE<>'SET NULL'");
 if(Number(tables.n)!==48||unsafe.length)throw new Error('DOMAIN_AUDIT_SCHEMA_CHECK_FAILED');
 console.log(JSON.stringify({stage:'L1',tables:tables.n,legacyRowsPreserved:after.length,legacyFingerprint:fingerprint,triggerCount:triggers.length,unsafeAuditForeignKeys:unsafe.length,schemaOnly:true}));
}catch(e){console.error(e.code||e.message);process.exitCode=1;}
finally{if(c){if(locked)await c.query("SELECT RELEASE_LOCK('hospedja_migrations')");c.release();}await pool.end();}
});
"""
    r=subprocess.run(['docker','run','--rm','-i','--env-file','/etc/hospedja/api.env',
      '-v','/etc/hospedja/certs:/etc/hospedja/certs:ro','-v','@TARGET@:/audit:ro',
      os.environ['HOSPEDJA_L1_IMAGE'],'node','-e',js],input=secret,text=True)
    if r.returncode: raise SystemExit('Migração L1 interrompida; confira evidência antes de repetir.')
finally: secret=None
PY
curl --fail --silent --show-error https://44.201.28.10/health
'''
script='\n'.join(commands)+'\n'+template.replace('@TARGET@',target)
record={'snapshot':authorization['snapshot'],'sourceSha256':sha,'stage':'L1','policy':policy}
existing=aws('iam','list-role-policies','--role-name','hospedja-ec2-role','--output','json')['PolicyNames']
if policy not in existing:
    prior_path=folder/'evidencias/L1-rds.json'
    prior=json.loads(prior_path.read_text(encoding='utf-8')) if prior_path.is_file() else {}
    expiry=datetime.fromisoformat(authorization['expiresAtUtc'].replace('Z','+00:00'))
    # Somente retomada da mesma autorização ainda válida após falha comprovada anterior ao banco.
    transport_error=('set: Illegal option -o pipefail' in prior.get('StandardErrorContent','') or prior.get('StandardErrorContent','').startswith('MODULE_NOT_FOUND\n'))
    if datetime.now(timezone.utc)>=expiry or not transport_error or prior.get('StandardOutputContent'):
        raise SystemExit('Ação manual necessária: autorização temporária L1 ausente/expirada.')
    policy_doc={'Version':'2012-10-17','Statement':[{'Sid':'MigrationAuditSchemaOnlySession','Effect':'Allow',
      'Action':['secretsmanager:GetSecretValue'],
      'Resource':'arn:aws:secretsmanager:us-east-1:280911662488:secret:rds!db-e1908a77-06dc-4348-b943-c8c1256440fc-yi15Lf',
      'Condition':{'DateLessThan':{'aws:CurrentTime':authorization['expiresAtUtc']}}}]}
    aws('iam','put-role-policy','--role-name','hospedja-ec2-role','--policy-name',policy,'--policy-document',json.dumps(policy_doc),'--output','json')
    record['restoredSameAuthorizationWithoutExtendingExpiry']=True
    previous_operation=json.loads((folder/'evidencias/L1-operacao.json').read_text(encoding='utf-8'))
    (folder/('evidencias/L1-tentativa-'+previous_operation['commandId']+'.json')).write_text(json.dumps(prior,indent=2),encoding='utf-8')
try:
    command=aws('ssm','send-command','--instance-ids',instance,'--document-name','AWS-RunShellScript',
      '--comment','HospedJa L1 esquema auditoria validado','--parameters',json.dumps({'commands':[script],'executionTimeout':['1800']}),'--output','json')['Command']['CommandId']
    record['commandId']=command;print('SSM_L1_COMMAND='+command,flush=True)
    for attempt in range(240):
        time.sleep(5)
        r=aws('ssm','get-command-invocation','--command-id',command,'--instance-id',instance,'--output','json')
        if attempt%6==0: print('L1: '+r['Status'],flush=True)
        if r['Status'] not in ['Pending','InProgress','Delayed']:
            result={k:r.get(k) for k in ['Status','ResponseCode','StandardOutputContent','StandardErrorContent']}
            (folder/'evidencias/L1-rds.json').write_text(json.dumps(result,indent=2,ensure_ascii=False),encoding='utf-8')
            record['status']=r['Status']
            if r['Status']!='Success' or r['ResponseCode']!=0: raise RuntimeError('L1 falhou; consulte evidencias/L1-rds.json')
            print('L1 aplicada e legado conferido.',flush=True);break
    else: raise RuntimeError('Acompanhamento excedido; confira o comando SSM antes de repetir.')
finally:
    try:
        aws('iam','delete-role-policy','--role-name','hospedja-ec2-role','--policy-name',policy,'--output','json')
        record['temporaryPolicyRemoved']=True;print('Permissão temporária L1 removida.',flush=True)
    except Exception:
        record['temporaryPolicyRemoved']=False;print('Remoção manual pendente: '+policy,flush=True)
    (folder/'evidencias/L1-operacao.json').write_text(json.dumps(record,indent=2),encoding='utf-8')
