"""Repete somente os diagnósticos de leitura após publicação; não altera aplicação/schema/GRANT/usuários."""
import base64
import importlib.util
import json
from pathlib import Path
folder=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('release_helper',folder/'prepare-l3-release.py')
helper=importlib.util.module_from_spec(spec);spec.loader.exec_module(helper)
metadata=json.loads((folder/'evidencias/L6-release.json').read_text(encoding='utf-8'))
prior=json.loads((folder/'evidencias/L6-publish-rds.json').read_text(encoding='utf-8'))
if 'ADMIN_FOR_SERVICE_CHECK_NOT_FOUND' not in prior.get('StandardErrorContent',''):raise SystemExit('Estado anterior exige revisão específica.')
code=base64.b64encode((folder/'L6-verify-rds.js').read_bytes()).decode()
target=metadata['target']
script=f'''#!/usr/bin/env bash
set -eu
printf '%s' '{code}' | base64 -d > {target}/L6-verify-rds.js
chmod 0644 {target}/L6-verify-rds.js
docker exec -i hospedja-api node < {target}/L6-verify-rds.js
docker exec hospedja-api node scripts/preflight-deploy.js
docker exec hospedja-api node scripts/check-release-http.js http://127.0.0.1:3000
docker inspect --format 'revision={{{{index .Config.Labels "org.opencontainers.image.revision"}}}} image={{{{.Config.Image}}}} status={{{{.State.Status}}}}' hospedja-api
curl --fail --silent --show-error https://44.201.28.10/health
'''
command=helper.send(script);print('SSM_FINAL_VALIDATION='+command,flush=True)
result=helper.wait(command)
(folder/'evidencias/L6-final-validation-rds.json').write_text(json.dumps(result,indent=2,ensure_ascii=False),encoding='utf-8')
if result['Status']!='Success' or result['ResponseCode']!=0:raise SystemExit('Diagnóstico final falhou; consultar evidência.')
print('Diagnósticos finais aprovados; cadastro pessoal do ADMIN permanece manual.',flush=True)
