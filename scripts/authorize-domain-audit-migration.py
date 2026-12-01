"""Ação MANUAL L1: snapshot antes da migração e permissão temporária para o administrador."""
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import subprocess
import sys
import time

root=Path(__file__).resolve().parents[1]
cli=root.parent/'operacao-aws-2026-10-29'/'aws.py'
policy_name='HospedjaDomainAuditL1Migration'
role='hospedja-ec2-role'
secret='arn:aws:secretsmanager:us-east-1:280911662488:secret:rds!db-e1908a77-06dc-4348-b943-c8c1256440fc-yi15Lf'
def aws(*args):
    r=subprocess.run([sys.executable,str(cli),*args],capture_output=True,text=True,encoding='utf-8')
    if r.returncode: raise SystemExit(r.stderr)
    return json.loads(r.stdout) if r.stdout.strip() else None
if aws('sts','get-caller-identity','--output','json')['Account']!='280911662488':
    raise SystemExit('Conta divergente; nenhuma alteração executada.')
existing=aws('iam','list-role-policies','--role-name',role,'--output','json')['PolicyNames']
if policy_name in existing:
    raise SystemExit('Autorização L1 já existe; informe ao assistente, sem sobrescrever automaticamente.')
snapshot='hospedja-pre-audit-l1-'+datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')
aws('rds','create-db-snapshot','--db-instance-identifier','hospedja-db','--db-snapshot-identifier',snapshot,'--output','json')
print('Snapshot de segurança solicitado: '+snapshot,flush=True)
for attempt in range(180):
    time.sleep(10)
    status=aws('rds','describe-db-snapshots','--db-snapshot-identifier',snapshot,'--output','json')['DBSnapshots'][0]['Status']
    if attempt%3==0: print('Snapshot: '+status,flush=True)
    if status=='available': break
    if status not in ['creating','pending']: raise SystemExit('Snapshot não disponível; autorização não criada: '+status)
else: raise SystemExit('Snapshot ainda não disponível; nenhuma migração ou autorização executada.')
expiry=(datetime.now(timezone.utc)+timedelta(minutes=60)).strftime('%Y-%m-%dT%H:%M:%SZ')
policy={'Version':'2012-10-17','Statement':[{'Sid':'MigrationAuditSchemaOnlySession','Effect':'Allow',
    'Action':['secretsmanager:GetSecretValue'],'Resource':secret,'Condition':{'DateLessThan':{'aws:CurrentTime':expiry}}}]}
aws('iam','put-role-policy','--role-name',role,'--policy-name',policy_name,'--policy-document',json.dumps(policy),'--output','json')
evidence=root/'docs/auditoria/evidencias';evidence.mkdir(parents=True,exist_ok=True)
(evidence/'L1-autorizacao.json').write_text(json.dumps({'snapshot':snapshot,'snapshotStatus':'available','role':role,
    'policy':policy_name,'expiresAtUtc':expiry,'databaseChanged':False},indent=2),encoding='utf-8')
print('Autorização temporária L1 criada; expira em UTC: '+expiry,flush=True)
print('Snapshot disponível. Nenhum segredo lido, nenhum schema/dado/GRANT MySQL alterado.',flush=True)
print('Avise ao assistente para aplicar somente a migração L1 testada e remover esta política.',flush=True)
print('Remoção manual alternativa: python "'+str(cli)+'" iam delete-role-policy --role-name '+role+' --policy-name '+policy_name,flush=True)
