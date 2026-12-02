"""Smoke tests somente no projeto Docker P0 e em 127.0.0.1:3106."""
import json
import subprocess
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

root = Path(__file__).resolve().parents[3]
compose = ['docker', 'compose', '--env-file', '.env.p0-hml', '-f', 'compose.professional-hml.yaml']
checks = []

def run(command, data=None):
    return subprocess.check_output(command, input=data, cwd=root, text=True, encoding='utf8').strip()

def http(route, status=200, method='GET'):
    request = urllib.request.Request('http://127.0.0.1:3106' + route,
        data=b'{}' if method == 'POST' else None, method=method,
        headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            actual, body = response.status, response.read()
    except urllib.error.HTTPError as error:
        actual, body = error.code, error.read()
    assert actual == status, route + ': ' + str(actual)
    checks.append({'route': route, 'method': method, 'status': actual})
    return body

assert json.loads(http('/health'))['status'] == 'ok'
assert b'<div id="root"' in http('/')
for resource in ['hoteis', 'quartos', 'guias']:
    assert json.loads(http('/api/v1/' + resource))['data'] == []
http('/api/v1/usuarios/me', 401)
http('/api/v1/auth/forgot-password', 404, 'POST')
http('/api/v1/minhas-hospedagens', 404)
http('/api/v1/solicitacoes-hospedagem', 404)
http('/api/v1/guias/me', 422)  # Router atual /guias/:id, ainda sem a rota me.
active_spec = json.loads(http('/openapi.json'))
assert 'x-stage' not in active_spec
assert '/api/v1/auth/forgot-password' not in active_spec['paths']

database = json.loads(run(compose + ['exec', '-T', 'api', 'node'], r"""
const pool = require('./src/config/database');
(async () => {
  if (process.env.DB_HOST !== 'db' || process.env.DB_USER !== 'hospedja_hml') throw Error('Destino inesperado');
  const [[schema]] = await pool.query('SELECT DATABASE() AS name');
  const [[tables]] = await pool.execute('SELECT COUNT(*) AS count FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type=?', ['BASE TABLE']);
  const [[control]] = await pool.execute('SELECT write_mode,legacy_readonly FROM tb_audit_control WHERE id=1');
  const counts = {};
  for (const table of ['tb_usuario','tb_hotel','tb_tipo_quarto','tb_guia','tb_log']) {
    const [[row]] = await pool.query('SELECT COUNT(*) AS count FROM ' + table);
    counts[table] = Number(row.count);
  }
  console.log(JSON.stringify({host:'db',user:'hospedja_hml',schema:schema.name,tables:Number(tables.count),control,counts}));
})().catch(() => { console.error('Falha na verificacao local; detalhes omitidos.');process.exitCode=1; }).finally(() => pool.end());
"""))
assert database['schema'] == 'hospedja'
assert database['tables'] == 48  # Schema atual, sem novas tabelas P1.
assert all(value == 0 for value in database['counts'].values())
assert database['control']['write_mode'] == 'DOMAIN_ONLY'
assert int(database['control']['legacy_readonly']) == 1
internal = run(['docker','network','inspect','--format','{{.Internal}}','hospedja-professional-hml_hml'])
assert internal == 'true'
for service in ['api', 'db']:
    ports = run(['docker','inspect','--format','{{json .HostConfig.PortBindings}}',f'hospedja-professional-hml-{service}-1'])
    assert ports in ['{}','null'], 'Porta exposta: '+service
bindings = json.loads(run(['docker','inspect','--format','{{json .HostConfig.PortBindings}}','hospedja-professional-hml-web-1']))
assert bindings == {'8080/tcp':[{'HostIp':'127.0.0.1','HostPort':'3106'}]}
result = {'checkedAtUtc':datetime.now(timezone.utc).isoformat(), 'success':True,
    'project':'hospedja-professional-hml','localUrl':'http://127.0.0.1:3106/',
    'httpChecks':checks,'database':database,'internalApiDatabaseNetwork':True,
    'publicDatabasePort':False,'productionContacted':False,'businessDataCreated':False}
Path(__file__).with_name('validacao-local.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf8')
print('Homologacao local aprovada: %d verificacoes HTTP, MySQL isolado com 48 tabelas, sem dados de negocio.' % len(checks))
