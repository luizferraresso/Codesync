"""Migração aditiva e promoção após backup/build; acesso temporário ao segredo é removido ao terminar."""
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import subprocess
import sys
import time

folder = Path(__file__).resolve().parent
root = folder.parents[1]
cli = root.parent / 'operacao-aws-2026-10-29' / 'aws.py'
metadata = json.loads((folder / 'evidencias/aws-release.json').read_text(encoding='utf-8'))
build = json.loads((folder / 'evidencias/aws-build.json').read_text(encoding='utf-8-sig'))
instance = 'i-04224fefd180258c6'
role = 'hospedja-ec2-role'
policy_name = 'HospedjaMigration003-' + metadata['sha256'][:12]
secret = 'arn:aws:secretsmanager:us-east-1:280911662488:secret:rds!db-e1908a77-06dc-4348-b943-c8c1256440fc-yi15Lf'
def aws(*args, allow_empty=False):
    r = subprocess.run([sys.executable, str(cli), *args], capture_output=True, text=True, encoding='utf-8')
    if r.returncode:
        raise RuntimeError(r.stderr)
    return json.loads(r.stdout) if r.stdout.strip() else None

if build['Status'] != 'Success' or build['ResponseCode'] != 0:
    raise SystemExit('Build remoto ainda não foi concluído com sucesso.')
snapshot = aws('rds', 'describe-db-snapshots', '--db-snapshot-identifier', 'hospedja-pre-fixes-20261130', '--output', 'json')['DBSnapshots'][0]
if snapshot['Status'] != 'available':
    raise SystemExit('Snapshot ainda não está available; nenhuma migração foi executada.')

template = r'''#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
cd @RELEASE@
test -z "$(git status --porcelain)"
revision="$(git rev-parse HEAD)"
export HOSPEDJA_REVIEW_REVISION="$revision"
backup="/var/backups/hospedja/fixes-@SHA@"
test ! -e "$backup"
install -d -m 0700 "$backup"
cp -p /etc/hospedja/api.env "$backup/api.env"
docker inspect hospedja-api > "$backup/container-private.json"
python3 - <<'PY'
import os, subprocess, time
value = None
for attempt in range(12):
    r = subprocess.run(['aws','secretsmanager','get-secret-value','--region','us-east-1',
        '--secret-id','@SECRET@','--query','SecretString','--output','text'],capture_output=True,text=True)
    if r.returncode == 0:
        value = r.stdout
        break
    time.sleep(5)
if not value:
    raise SystemExit('Credencial temporária de migração indisponível; API atual preservada.')
js = r"""
let input='';
process.stdin.setEncoding('utf8');
process.stdin.on('data',chunk=>input+=chunk);
process.stdin.on('end',()=>{
  const credentials=JSON.parse(input);input='';
  process.env.DB_USER=credentials.username;
  process.env.DB_PASSWORD=credentials.password;
  require('./scripts/migrate');
});
"""
try:
    r = subprocess.run(['docker','run','--rm','-i','--env-file','/etc/hospedja/api.env',
        '-v','/etc/hospedja/certs:/etc/hospedja/certs:ro',
        'hospedja:'+os.environ['HOSPEDJA_REVIEW_REVISION'],'node','-e',js],input=value,text=True)
    if r.returncode:
        raise SystemExit('Migração falhou; aplicação anterior preservada.')
finally:
    value = None
PY
AWS_REGION=us-east-1 CORS_ORIGINS=https://44.201.28.10 bash aws/deploy-ec2.sh
docker inspect --format 'revision={{index .Config.Labels "org.opencontainers.image.revision"}} status={{.State.Status}} user={{.Config.User}}' hospedja-api
docker exec hospedja-api node scripts/preflight-deploy.js
docker exec hospedja-api node scripts/check-release-http.js http://127.0.0.1:3000
curl --fail --silent --show-error https://44.201.28.10/health
'''
script = template.replace('@RELEASE@', metadata['release']).replace('@SHA@', metadata['sha256'][:16]).replace('@SECRET@', secret)
(folder / 'aws-deploy.sh').write_text(script, encoding='utf-8')
expiry = (datetime.now(timezone.utc) + timedelta(hours=1)).strftime('%Y-%m-%dT%H:%M:%SZ')
policy = {'Version': '2012-10-17', 'Statement': [{'Sid': 'TemporaryMigration003', 'Effect': 'Allow',
    'Action': ['secretsmanager:GetSecretValue'], 'Resource': secret,
    'Condition': {'DateLessThan': {'aws:CurrentTime': expiry}}}]}
existing = aws('iam', 'list-role-policies', '--role-name', role, '--output', 'json')['PolicyNames']
if policy_name in existing:
    raise SystemExit('Política temporária de mesmo nome já existe; não sobrescrever automaticamente.')
granted = False
record = {'snapshot': snapshot['DBSnapshotIdentifier'], 'snapshotStatus': snapshot['Status'], 'policyName': policy_name, 'policyExpiresAt': expiry}
try:
    aws('iam', 'put-role-policy', '--role-name', role, '--policy-name', policy_name, '--policy-document', json.dumps(policy), '--output', 'json')
    granted = True
    command = aws('ssm', 'send-command', '--instance-ids', instance, '--document-name', 'AWS-RunShellScript',
        '--comment', 'HospedJa migracao 003 e publicacao corrigida', '--parameters',
        json.dumps({'commands': [script], 'executionTimeout': ['1800']}), '--output', 'json')['Command']['CommandId']
    record['commandId'] = command
    print('SSM_DEPLOY_COMMAND=' + command, flush=True)
    for attempt in range(240):
        time.sleep(5)
        try:
            r = aws('ssm', 'get-command-invocation', '--command-id', command, '--instance-id', instance, '--output', 'json')
        except RuntimeError as error:
            if 'InvocationDoesNotExist' not in str(error):
                raise
            continue
        if attempt % 6 == 0:
            print('Deploy: ' + r['Status'], flush=True)
        if r['Status'] not in {'Pending', 'InProgress', 'Delayed'}:
            result = {k: r.get(k) for k in ['Status', 'ResponseCode', 'StandardOutputContent', 'StandardErrorContent']}
            (folder / 'evidencias/aws-deploy.json').write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding='utf-8')
            record['status'] = r['Status']
            if r['Status'] != 'Success' or r['ResponseCode'] != 0:
                raise RuntimeError('Deploy não concluído; consulte evidencias/aws-deploy.json')
            print('Deploy concluído com sucesso.', flush=True)
            break
    else:
        raise RuntimeError('Tempo de acompanhamento excedido; confira o comando SSM antes de repetir.')
finally:
    if granted:
        try:
            aws('iam', 'delete-role-policy', '--role-name', role, '--policy-name', policy_name, '--output', 'json')
            record['temporaryPolicyRemoved'] = True
            print('Acesso temporário de migração removido.', flush=True)
        except Exception:
            record['temporaryPolicyRemoved'] = False
            print('Remoção da política temporária pendente: ' + policy_name, flush=True)
    (folder / 'evidencias/aws-operation.json').write_text(json.dumps(record, indent=2), encoding='utf-8')
