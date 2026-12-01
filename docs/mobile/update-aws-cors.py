"""Habilita a origem Android na configuração existente, sem migrar banco ou ler segredo administrativo."""
import importlib.util
import json
from pathlib import Path

folder=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('helper',folder.parent/'auditoria/prepare-l3-release.py')
helper=importlib.util.module_from_spec(spec);spec.loader.exec_module(helper)
if helper.aws('sts','get-caller-identity','--output','json')['Account']!='280911662488':raise SystemExit('Conta divergente.')
script=r'''#!/usr/bin/env bash
set -eu
umask 077
exec 9>/var/lock/hospedja-deploy.lock
flock -n 9
stamp="$(date -u +%Y%m%d%H%M%S)-$$"
backup="/var/backups/hospedja/mobile-cors-$stamp"
candidate="hospedja-mobile-check-$stamp"
previous="hospedja-api-pre-mobile-$stamp"
new_env=/etc/hospedja/api.env.mobile-new
test ! -e "$new_env"
install -d -m 0700 "$backup"
cp -p /etc/hospedja/api.env "$backup/api.env"
docker inspect hospedja-api > "$backup/container-private.json"
image="$(docker inspect --format '{{.Config.Image}}' hospedja-api)"
promoting=0
old_stopped=0
old_moved=0
replacing=0
cleanup() {
  result=$?
  trap - EXIT
  docker rm -f "$candidate" >/dev/null 2>&1 || true
  if [ "$result" -ne 0 ] && [ "$promoting" -eq 1 ]; then
    if [ "$replacing" -eq 1 ]; then docker rm -f hospedja-api >/dev/null 2>&1 || true; fi
    if [ "$old_moved" -eq 1 ]; then docker rename "$previous" hospedja-api; fi
    if [ "$old_stopped" -eq 1 ]; then docker start hospedja-api >/dev/null; fi
    cp -p "$backup/api.env" /etc/hospedja/api.env
  fi
  rm -f "$new_env"
  exit "$result"
}
trap cleanup EXIT
python3 - <<'PY'
from pathlib import Path
import os
source=Path('/etc/hospedja/api.env').read_text()
lines=source.splitlines()
matches=[i for i,line in enumerate(lines) if line.startswith('CORS_ORIGINS=')]
if len(matches)!=1:raise SystemExit('CORS_CONFIG_DIVERGENT')
index=matches[0]
origins=[item.strip() for item in lines[index].split('=',1)[1].split(',') if item.strip()]
if 'https://44.201.28.10' not in origins:raise SystemExit('WEB_ORIGIN_MISSING')
if 'https://localhost' not in origins:origins.append('https://localhost')
lines[index]='CORS_ORIGINS='+','.join(origins)
fd=os.open('/etc/hospedja/api.env.mobile-new',os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
with os.fdopen(fd,'w') as output:output.write('\n'.join(lines)+'\n')
PY
docker run --name "$candidate" -d --env-file "$new_env" -v /etc/hospedja/certs:/etc/hospedja/certs:ro "$image" >/dev/null
check() {
  docker exec "$1" node -e '
    (async()=>{
      const health=await fetch("http://127.0.0.1:3000/health");if(!health.ok)throw Error();
      for(const origin of ["https://localhost","https://44.201.28.10","https://example.invalid"]){
        const r=await fetch("http://127.0.0.1:3000/api/v1/auth/login",{method:"OPTIONS",headers:{Origin:origin,"Access-Control-Request-Method":"POST","Access-Control-Request-Headers":"authorization,content-type"}});
        const actual=r.headers.get("Access-Control-Allow-Origin"),expected=origin.endsWith(".invalid")?null:origin;
        if(actual!==expected)throw Error();
      }
    })().catch(()=>process.exit(1));'
}
ready=0
for attempt in $(seq 1 20); do if check "$candidate" >/dev/null 2>&1; then ready=1; break; fi; sleep 2; done
test "$ready" -eq 1
docker rm -f "$candidate" >/dev/null
promoting=1
old_stopped=1
docker stop --time 20 hospedja-api >/dev/null
docker rename hospedja-api "$previous"
old_moved=1
replacing=1
docker run --name hospedja-api -d --restart unless-stopped --env-file "$new_env" -v /etc/hospedja/certs:/etc/hospedja/certs:ro -p 127.0.0.1:3000:3000 "$image" >/dev/null
ready=0
for attempt in $(seq 1 20); do if check hospedja-api >/dev/null 2>&1; then ready=1; break; fi; sleep 2; done
test "$ready" -eq 1
mv "$new_env" /etc/hospedja/api.env
promoting=0
echo 'ANDROID_CORS_READY: web e origem Android autorizadas; origem externa recusada; imagem e banco preservados.'
'''
command=helper.send(script);print('SSM_MOBILE_CORS='+command,flush=True)
result=helper.wait(command)
(folder/'evidencias').mkdir(exist_ok=True)
(folder/'evidencias/aws-cors.json').write_text(json.dumps({'commandId':command,'schemaChanged':False,'grantsChanged':False,**result},indent=2,ensure_ascii=False),encoding='utf8')
if result['Status']!='Success' or result['ResponseCode']!=0:raise SystemExit('CORS interrompido; consultar evidência antes de repetir.')
print('Origem Android habilitada com rollback preparado.',flush=True)
