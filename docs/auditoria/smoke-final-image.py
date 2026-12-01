"""Inicia o pacote final somente no Docker local com a fixture L6 já preparada."""
import json
from pathlib import Path
import re
import subprocess
import time
from urllib.request import urlopen
from urllib.error import URLError
from http.client import RemoteDisconnected

folder=Path(__file__).resolve().parent
demo=json.loads((folder/'evidencias/L6-demo.json').read_text(encoding='utf-8'))
if not re.fullmatch(r'hospedja_audit_l6_\d+',demo['schema']):raise SystemExit('Fixture local divergente.')

def docker(*args):
    result=subprocess.run(['docker',*args],capture_output=True,text=True,encoding='utf-8')
    if result.returncode:raise SystemExit('Docker local: '+result.stderr)
    return result.stdout.strip()

network=next(iter(json.loads(docker('inspect','codesync-revisao-demo-db-1','--format','{{json .NetworkSettings.Networks}}'))))
name='codesync-audit-final-api'
if docker('ps','-a','--filter','name=^/'+name+'$','--format','{{.Names}}'):raise SystemExit('Contêiner final já existe; conferir identidade antes de repetir.')
docker('run','-d','--name',name,'--restart','unless-stopped','--network',network,'--publish','127.0.0.1:3005:3000',
  '--env','NODE_ENV=production','--env','DB_HOST=codesync-revisao-demo-db-1','--env','DB_PORT=3306','--env','DB_NAME='+demo['schema'],
  '--env','DB_USER='+demo['user'],'--env','DB_PASSWORD=L6Ficticio#2026','--env','DB_SSL_CA_PATH=',
  '--env','JWT_SECRET=L6_FICTICIO_LOCAL_mais_de_32_caracteres','hospedja:audit-final-20261201')
url='http://127.0.0.1:3005'
for attempt in range(30):
    try:
        with urlopen(url+'/health',timeout=2)as response:health=json.load(response)
        break
    except(URLError,TimeoutError,RemoteDisconnected,ConnectionResetError):time.sleep(1)
else:raise SystemExit('Pacote final não ficou saudável.')
with urlopen(url+'/openapi.json',timeout=5)as response:api=json.load(response)
if '/api/v1/admin/logs' not in api['paths']:raise SystemExit('API L4 ausente.')
with urlopen(url+'/',timeout=5)as response:html=response.read().decode('utf-8')
asset=re.search(r'src="(/assets/[^\"]+\.js)"',html).group(1)
with urlopen(url+asset,timeout=5)as response:bundle=response.read().decode('utf-8')
if 'Logs de auditoria' not in bundle:raise SystemExit('Tela L5 ausente.')
report={'stage':'L6','image':'hospedja:audit-final-20261201','imageId':docker('image','inspect','hospedja:audit-final-20261201','--format','{{.Id}}'),
 'url':url,'schema':demo['schema'],'health':health,'apiLogs':True,'frontendLogs':True,'productionChanged':False}
(folder/'evidencias/L6-image-smoke.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print('Pacote final validado em '+url)
