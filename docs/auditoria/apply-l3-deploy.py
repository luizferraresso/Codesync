"""Publica L3 e executa backfill/cutover; não lê segredo administrativo nem executa GRANT."""
import base64
from datetime import datetime,timezone
import importlib.util
import json
from pathlib import Path

folder=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('l3release',folder/'prepare-l3-release.py')
helper=importlib.util.module_from_spec(spec);spec.loader.exec_module(helper)
evidence=folder/'evidencias'
authorization=json.loads((evidence/'L3-autorizacao.json').read_text(encoding='utf-8'))
if datetime.now(timezone.utc)>=datetime.fromisoformat(authorization['expiresAtUtc'].replace('Z','+00:00')):raise SystemExit('Autorização expirada.')
build=json.loads((evidence/'L3-build-rds.json').read_text(encoding='utf-8'))
if build['Status']!='Success' or build['ResponseCode']!=0:raise SystemExit('Build não aprovado.')
metadata=json.loads((evidence/'L3-release.json').read_text(encoding='utf-8'))
script=rf'''#!/usr/bin/env bash
set -eu
umask 077
cd {metadata['release']}
test -z "$(git status --porcelain)"
backup='/var/backups/hospedja/audit-l3-{metadata['sourceSha256'][:16]}'
test ! -e "$backup"
install -d -m 0700 "$backup"
cp -p /etc/hospedja/api.env "$backup/api.env"
docker inspect hospedja-api > "$backup/container-private.json"
AWS_REGION=us-east-1 CORS_ORIGINS=https://44.201.28.10 bash aws/deploy-ec2.sh
docker exec hospedja-api node scripts/preflight-deploy.js
docker exec hospedja-api node scripts/check-release-http.js http://127.0.0.1:3000
docker exec -i hospedja-api node < '{metadata['target']}/L3-transition-rds.js'
curl --fail --silent --show-error https://44.201.28.10/health
'''
data=(folder/'L3-transition-rds.js').read_bytes()
transfer=f"#!/usr/bin/env bash\nset -eu\nprintf '%s' '{base64.b64encode(data).decode()}' | base64 -d > {metadata['target']}/L3-transition-rds.js\nchmod 0644 {metadata['target']}/L3-transition-rds.js\n"
result=helper.wait(helper.send(transfer))
if result['Status']!='Success' or result['ResponseCode']!=0:raise SystemExit('Script de transição não transferido.')
(folder/'L3-deploy-rds.sh').write_text(script,encoding='utf-8')
command=helper.send(script)
operation={'stage':'L3','commandId':command,'sourceSha256':metadata['sourceSha256'],'snapshot':authorization['snapshot']}
(evidence/'L3-deploy-operacao.json').write_text(json.dumps(operation,indent=2),encoding='utf-8')
print('SSM_DEPLOY_L3='+command,flush=True)
result=helper.wait(command)
(evidence/'L3-deploy-rds.json').write_text(json.dumps(result,indent=2,ensure_ascii=False),encoding='utf-8')
if result['Status']!='Success' or result['ResponseCode']!=0:raise SystemExit('Deploy/transição interrompido; conferir evidência e controle antes de repetir.')
print('Aplicação L3 publicada e reconciliada; GRANT ainda não alterado.',flush=True)
