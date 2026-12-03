"""Aplica somente o plano de privilégios revisado; confirma leitura/negações e remove a política temporária."""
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
if datetime.now(timezone.utc)>=datetime.fromisoformat(authorization['expiresAtUtc'].replace('Z','+00:00')):raise SystemExit('Autorização expirada; não será ampliada.')
deployment=json.loads((evidence/'L3-deploy-rds.json').read_text(encoding='utf-8'))
if deployment['Status']!='Success' or deployment['ResponseCode']!=0:raise SystemExit('Transição não aprovada.')
release=json.loads((evidence/'L3-release.json').read_text(encoding='utf-8'))
target=release['target']
parts=['#!/usr/bin/env bash','set -eu','umask 077','exec 9>/var/lock/hospedja-deploy.lock','flock -n 9']
for name in ['L3-grants-rds.js','L3-verify-rds.js']:
    encoded=base64.b64encode((folder/name).read_bytes()).decode()
    parts.append(f"printf '%s' '{encoded}' | base64 -d > {target}/{name}")
    parts.append(f'chmod 0644 {target}/{name}')
template=r'''
export HOSPEDJA_L3_IMAGE="$(docker inspect --format '{{.Config.Image}}' hospedja-api)"
python3 - <<'PY'
import json,os,subprocess,time
secret=None
payload=None
try:
    def docker(*args):
        result=subprocess.run(['docker',*args],capture_output=True,text=True,encoding='utf-8')
        if result.returncode:raise SystemExit('Preparação do plano no contêiner falhou; nenhum GRANT aplicado.')
        return result.stdout
    sql=docker('exec','hospedja-api','cat','/tmp/hospedja-audit/L3-grants.sql')
    metadata=json.loads(docker('exec','hospedja-api','cat','/tmp/hospedja-audit/L3-grant-plan.json'))
    for attempt in range(6):
        result=subprocess.run(['aws','secretsmanager','get-secret-value','--region','us-east-1',
          '--secret-id','arn:aws:secretsmanager:us-east-1:280911662488:secret:rds!db-e1908a77-06dc-4348-b943-c8c1256440fc-yi15Lf',
          '--query','SecretString','--output','text'],capture_output=True,text=True,encoding='utf-8')
        if result.returncode==0:secret=json.loads(result.stdout);break
        time.sleep(3)
    if secret is None:raise SystemExit('Sessão administrativa L3 indisponível; GRANTs preservados.')
    payload=json.dumps({'credentials':secret,'sql':sql,'metadata':metadata})
    js=open('@TARGET@/L3-grants-rds.js',encoding='utf-8').read()
    result=subprocess.run(['docker','run','--rm','-i','--env-file','/etc/hospedja/api.env',
      '-v','/etc/hospedja/certs:/etc/hospedja/certs:ro',os.environ['HOSPEDJA_L3_IMAGE'],'node','-e',js],input=payload,text=True,encoding='utf-8')
    if result.returncode:raise SystemExit('Aplicação dos GRANTs interrompida; revisar estado antes de repetir.')
finally:
    secret=None
    payload=None
PY
docker restart hospedja-api >/dev/null
for attempt in $(seq 1 20); do
 if docker exec hospedja-api node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1; then break; fi
 sleep 2
done
docker exec -i hospedja-api node < '@TARGET@/L3-verify-rds.js'
docker exec hospedja-api node scripts/preflight-deploy.js
docker exec hospedja-api node scripts/check-release-http.js http://127.0.0.1:3000
curl --fail --silent --show-error https://44.201.28.10/health
'''
script='\n'.join(parts)+'\n'+template.replace('@TARGET@',target)
(folder/'L3-finish-rds.sh').write_text(script,encoding='utf-8')
record={'stage':'L3','snapshot':authorization['snapshot'],'policy':authorization['policy'],'sourceSha256':release['sourceSha256']}
try:
    command=helper.send(script);record['commandId']=command
    (evidence/'L3-finish-operacao.json').write_text(json.dumps(record,indent=2),encoding='utf-8')
    print('SSM_FINISH_L3='+command,flush=True)
    result=helper.wait(command)
    (evidence/'L3-finish-rds.json').write_text(json.dumps(result,indent=2,ensure_ascii=False),encoding='utf-8')
    record['status']=result['Status']
    if result['Status']!='Success' or result['ResponseCode']!=0:raise SystemExit('Finalização L3 interrompida; consultar evidência antes de repetir.')
    print('L3 aplicada e validada no RDS.',flush=True)
finally:
    try:
        helper.aws('iam','delete-role-policy','--role-name',authorization['role'],'--policy-name',authorization['policy'],'--output','json')
        record['temporaryPolicyRemoved']=True;print('Política temporária L3 removida.',flush=True)
    except Exception:
        record['temporaryPolicyRemoved']=False;print('Remoção manual pendente: '+authorization['policy'],flush=True)
    (evidence/'L3-finish-operacao.json').write_text(json.dumps(record,indent=2),encoding='utf-8')
