"""Smoke do pacote L3 no Docker local, com a conta fictícia restrita criada pelo test-l3.cjs."""
import json
from pathlib import Path
import re
import subprocess
import time
from http.client import RemoteDisconnected
from urllib.request import urlopen
from urllib.error import HTTPError, URLError

root = Path(__file__).resolve().parents[2]
report_dir = root / 'docs/auditoria/evidencias'
tests = json.loads((report_dir / 'L3-integracao.json').read_text(encoding='utf-8'))
schema = tests['schema']
if not re.fullmatch(r'hospedja_audit_l3_\d+', schema) or tests['failed'] or tests['passed'] < 15:
    raise SystemExit('Schema/testes fictícios locais inválidos.')
user = 'audit_l3_' + schema[-8:]


def docker(*args):
    result = subprocess.run(['docker', *args], capture_output=True, text=True, encoding='utf-8')
    if result.returncode:
        raise SystemExit('Falha no Docker local: ' + result.stderr)
    return result.stdout.strip()


networks = json.loads(docker('inspect', 'codesync-revisao-demo-db-1', '--format', '{{json .NetworkSettings.Networks}}'))
network = next(iter(networks))
name = 'codesync-audit-l3-api'
existing = docker('ps', '-a', '--filter', 'name=^/' + name + '$', '--format', '{{.Names}}')
if not existing:
    docker('run', '-d', '--name', name, '--network', network, '--publish', '127.0.0.1:3002:3000',
           '--env', 'NODE_ENV=production', '--env', 'DB_HOST=codesync-revisao-demo-db-1', '--env', 'DB_PORT=3306',
           '--env', 'DB_NAME=' + schema, '--env', 'DB_USER=' + user, '--env', 'DB_PASSWORD=L3Ficticio#2026',
           '--env', 'DB_SSL_CA_PATH=', '--env', 'JWT_SECRET=L3_FICTICIO_LOCAL_mais_de_32_caracteres',
           'hospedja:audit-l3-20261201')
base = 'http://127.0.0.1:3002'
for attempt in range(20):
    try:
        with urlopen(base + '/health', timeout=2) as response:
            health = json.load(response)
        break
    except (URLError, TimeoutError, RemoteDisconnected, ConnectionResetError):
        time.sleep(1)
else:
    raise SystemExit('API fictícia local não ficou saudável.')
with urlopen(base + '/', timeout=5) as response:
    frontend = response.read().decode('utf-8')
if '<div id="root">' not in frontend or '/assets/' not in frontend:
    raise SystemExit('Frontend não encontrado no pacote local.')
try:
    urlopen(base + '/api/v1/usuarios/me', timeout=5)
    raise SystemExit('API precisa negar acesso anônimo.')
except HTTPError as response:
    if response.code != 401:
        raise SystemExit('API não respondeu 401 com conta restrita.')
    request_id = response.headers['X-Request-Id']
reconciliation = json.loads(docker('exec', name, 'node', 'scripts/audit-transition.js', 'reconcile'))
if not reconciliation['readyForReadonly']:
    raise SystemExit('Reconciliação local do pacote ficou divergente.')
report = {'stage': 'L3', 'productionChanged': False, 'image': 'hospedja:audit-l3-20261201',
          'imageId': docker('image', 'inspect', 'hospedja:audit-l3-20261201', '--format', '{{.Id}}'),
          'schema': schema, 'url': base, 'health': health, 'frontend': 'OK', 'anonymousStatus': 401,
          'requestId': request_id, 'readonlyAccount': True, 'reconciliation': reconciliation}
(report_dir / 'L3-image-smoke.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
print('Pacote L3 validado: frontend, backend, MySQL, auditoria e conta restrita em ' + base)
