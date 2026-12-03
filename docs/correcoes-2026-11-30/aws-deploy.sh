#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
cd /opt/hospedja-releases/correcoes-308d8b270720fc87
test -z "$(git status --porcelain)"
revision="$(git rev-parse HEAD)"
export HOSPEDJA_REVIEW_REVISION="$revision"
backup="/var/backups/hospedja/fixes-308d8b270720fc87"
test ! -e "$backup"
install -d -m 0700 "$backup"
cp -p /etc/hospedja/api.env "$backup/api.env"
docker inspect hospedja-api > "$backup/container-private.json"
python3 - <<'PY'
import os, subprocess, time
value = None
for attempt in range(12):
    r = subprocess.run(['aws','secretsmanager','get-secret-value','--region','us-east-1',
        '--secret-id','arn:aws:secretsmanager:us-east-1:280911662488:secret:rds!db-e1908a77-06dc-4348-b943-c8c1256440fc-yi15Lf','--query','SecretString','--output','text'],capture_output=True,text=True)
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
