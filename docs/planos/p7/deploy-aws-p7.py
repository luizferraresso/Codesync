"""Operação AWS da entrega P1–P7, executada por fases e somente com autorização do responsável.

Uso (na raiz do repositório, com o checkout LIMPO no commit a publicar):
  set HOSPEDJA_AWS_ACCOUNT=...  HOSPEDJA_INSTANCE_ID=...  HOSPEDJA_RDS_SECRET_ARN=...  HOSPEDJA_SES_FROM=...
  python docs/planos/p7/deploy-aws-p7.py <fase>

Fases, na ordem: status | snapshot | upload | migrate | ses | nginx | deploy | verify
- Nenhuma fase lê ou exibe segredo no computador local; o segredo master do RDS só é lido na EC2,
  por política IAM temporária com expiração de 1 hora, removida ao final da fase migrate.
- IDs da conta/instância/segredo vêm de variáveis de ambiente (não ficam versionados).
- Evidências sem segredos em docs/planos/p7/evidencias/.
"""
import base64
from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
import sys
import time

folder = Path(__file__).resolve().parent
root = folder.parents[2]
evidence = folder / 'evidencias'
cli = root.parent / 'operacao-aws-2026-10-29' / 'aws.py'
REGION = 'us-east-1'
ROLE = 'hospedja-ec2-role'
DB_INSTANCE = 'hospedja-db'
PUBLIC = 'https://44.201.28.10'
APP_ACCOUNT = "'hospedja_app'@'%'"
WRITABLE = ['tb_solicitacao_hospedagem', 'tb_idempotencia_profissional', 'tb_foto_guia', 'tb_recuperacao_senha', 'tb_favorito',
            'tb_reserva', 'tb_reserva_status', 'tb_item_reserva', 'tb_pagamento', 'tb_pagamento_status',
            'tb_atendimento', 'tb_mensagem',  # SAC (chatbot)
            'tb_reserva_guia',  # Passeio com guia
            'tb_pesquisa', 'tb_ocorrencia', 'tb_penalidade', 'tb_workflow_control',
            'tb_ocorrencia_analise', 'tb_estorno', 'tb_estorno_historico',
            'tb_usuario_mfa_email']  # Login por e-mail (008)
# Pagamento (Mercado Pago, modo de teste): HOSPEDJA_PAYMENTS_ENABLED=true liga; o token fica só no SSM.
# Credenciais APP_USR da conta vendedora de teste: HOSPEDJA_MP_LIVE_MODE=true e HOSPEDJA_MP_COLLECTOR_ID=<User ID>.
MP_TOKEN_PARAMETER = '/hospedja/prod/MP_ACCESS_TOKEN'
# Login por e-mail: chave HMAC de 64 hex, criada uma única vez pelo responsável (não rotacionar a cada deploy).
MFA_KEY_PARAMETER = '/hospedja/prod/MFA_ENCRYPTION_KEY'
# SAC com IA: chave da API do DeepSeek, criada pelo responsável. Todo deploy com IA repete HOSPEDJA_SAC_AI_ENABLED=true.
DEEPSEEK_KEY_PARAMETER = '/hospedja/prod/DEEPSEEK_API_KEY'


def required(name):
    value = os.environ.get(name, '').strip()
    if not value:
        raise SystemExit(f'Defina {name} antes de executar.')
    return value


def aws(*args):
    result = subprocess.run([sys.executable, str(cli), *args], capture_output=True, text=True, encoding='utf-8')
    if result.returncode:
        raise RuntimeError(result.stderr.strip()[-800:])
    return json.loads(result.stdout) if result.stdout.strip() else None


def record(name, data):
    evidence.mkdir(parents=True, exist_ok=True)
    (evidence / f'{name}.json').write_text(json.dumps(data, indent=2, ensure_ascii=False, default=str), encoding='utf-8')


def send(script, comment, timeout=1800):
    instance = required('HOSPEDJA_INSTANCE_ID')
    return aws('ssm', 'send-command', '--instance-ids', instance, '--document-name', 'AWS-RunShellScript',
               '--comment', comment[:100], '--parameters',
               json.dumps({'commands': [script], 'executionTimeout': [str(timeout)]}), '--output', 'json')['Command']['CommandId']


def wait(command, label):
    instance = required('HOSPEDJA_INSTANCE_ID')
    for attempt in range(720):
        time.sleep(5)
        try:
            r = aws('ssm', 'get-command-invocation', '--command-id', command, '--instance-id', instance, '--output', 'json')
        except RuntimeError as error:
            if 'InvocationDoesNotExist' in str(error):
                continue
            raise
        if attempt % 12 == 0:
            print(f'{label}: {r["Status"]}', flush=True)
        if r['Status'] not in {'Pending', 'InProgress', 'Delayed'}:
            return {k: r.get(k) for k in ['Status', 'ResponseCode', 'StandardOutputContent', 'StandardErrorContent']}
    raise RuntimeError('Tempo de acompanhamento excedido; confira o comando SSM antes de repetir.')


def run(script, label, timeout=1800):
    result = wait(send(script, 'HospedJa P7 ' + label, timeout), label)
    record('aws-' + label, result)
    print(result['StandardOutputContent'][-3000:], flush=True)
    if result['Status'] != 'Success' or result['ResponseCode'] != 0:
        print(result['StandardErrorContent'][-3000:], file=sys.stderr)
        raise SystemExit(f'Fase {label} falhou; versão ativa preservada. Ver evidencias/aws-{label}.json')
    return result


def check_account():
    if aws('sts', 'get-caller-identity', '--output', 'json')['Account'] != required('HOSPEDJA_AWS_ACCOUNT'):
        raise SystemExit('Conta AWS divergente.')


def release_info():
    meta = evidence / 'release.json'
    if not meta.exists():
        raise SystemExit('Execute a fase upload primeiro.')
    return json.loads(meta.read_text(encoding='utf-8'))


def phase_status():
    check_account()
    db = aws('rds', 'describe-db-instances', '--db-instance-identifier', DB_INSTANCE, '--output', 'json')['DBInstances'][0]
    policies = aws('iam', 'list-role-policies', '--role-name', ROLE, '--output', 'json')['PolicyNames']
    ses = aws('ses', 'get-identity-verification-attributes', '--identities', required('HOSPEDJA_SES_FROM'),
              '--region', REGION, '--output', 'json')['VerificationAttributes']
    data = {'db': {'status': db['DBInstanceStatus'], 'engine': db['EngineVersion'], 'public': db['PubliclyAccessible']},
            'rolePolicies': policies, 'sesVerified': next(iter(ses.values()), {}).get('VerificationStatus')}
    record('status', data)
    print(json.dumps(data, indent=2))


def phase_snapshot():
    check_account()
    name = 'hospedja-pre-p1-' + datetime.now(timezone.utc).strftime('%Y%m%d-%H%M')
    aws('rds', 'create-db-snapshot', '--db-instance-identifier', DB_INSTANCE, '--db-snapshot-identifier', name,
        '--tags', 'Key=Project,Value=HospedJa', 'Key=Purpose,Value=pre-P1-P7', '--output', 'json')
    print('Snapshot solicitado: ' + name, flush=True)
    for attempt in range(180):
        time.sleep(10)
        snap = aws('rds', 'describe-db-snapshots', '--db-snapshot-identifier', name, '--output', 'json')['DBSnapshots'][0]
        if attempt % 6 == 0:
            print(f'Snapshot: {snap["Status"]} {snap.get("PercentProgress", 0)}%', flush=True)
        if snap['Status'] == 'available':
            record('snapshot', {'snapshot': name, 'status': snap['Status'], 'createdAt': snap.get('SnapshotCreateTime')})
            print('Snapshot disponível: ' + name)
            return
    raise SystemExit('Snapshot ainda não disponível; não prossiga com a migração.')


def phase_upload():
    check_account()
    if subprocess.run(['git', 'status', '--porcelain', '--untracked-files=no'], cwd=root, capture_output=True, text=True).stdout.strip():
        raise SystemExit('Há alterações não commitadas; publique somente um commit revisado.')
    commit = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=root, capture_output=True, text=True, check=True).stdout.strip()
    # Somente o que o Dockerfile usa (PDFs/relatórios de docs/ e entrega/ ficam fora: ~0,6 MB em vez de ~10 MB).
    extra = subprocess.run(['git', 'ls-files', 'compose*.yaml', 'jest*.cjs'], cwd=root, capture_output=True, text=True, check=True).stdout.split()
    paths = ['src', 'frontend', 'scripts', 'database', 'aws', 'tests', 'tdd', '.github', 'Dockerfile', '.dockerignore',
             'package.json', 'package-lock.json', '.gitattributes', 'docs/auditoria/catalogo-eventos.v1.json',
             'docs/auditoria/schema-L0.sql', *extra]
    data = subprocess.run(['git', 'archive', '--format=tar.gz', 'HEAD', '--', *paths], cwd=root, capture_output=True, check=True).stdout
    sha = hashlib.sha256(data).hexdigest()
    target = '/var/tmp/hospedja-p7-' + sha[:16]
    release = '/opt/hospedja-releases/p7-' + commit[:12]
    encoded = base64.b64encode(data).decode()
    parts = [encoded[i:i + 16000] for i in range(0, len(encoded), 16000)]
    commands = []
    for index, part in enumerate(parts):
        commands.append(send(f"#!/usr/bin/env bash\nset -eu\numask 077\ninstall -d -m 0700 {target}\n"
                             f"printf '%s' '{part}' > {target}/part-{index:04d}\n", f'HospedJa P7 parte {index + 1}', 300))
        print(f'Parte {index + 1}/{len(parts)} enviada.', flush=True)
    for command in commands:
        r = wait(command, 'upload')
        if r['Status'] != 'Success':
            raise SystemExit('Transferência interrompida; versão ativa preservada.')
    script = f'''#!/usr/bin/env bash
set -eu
umask 077
test "$(find {target} -maxdepth 1 -name 'part-*' -type f | wc -l)" = {len(parts)}
cat {target}/part-* | base64 -d > {target}/release.tar.gz
echo '{sha}  {target}/release.tar.gz' | sha256sum -c -
test ! -e {release}
install -d -m 0700 {release}
tar --extract --gzip --file {target}/release.tar.gz --directory {release} --no-same-owner
cd {release}
test ! -e .env
git init --initial-branch=release >/dev/null
git add .
git -c user.name='HospedJa deploy' -c user.email='deploy@hospedja.invalid' commit -qm 'release P1-P7 do commit {commit}'
revision="$(git rev-parse HEAD)"
docker build --platform linux/amd64 --target production --label "org.opencontainers.image.revision=$revision" --label 'com.hospedja.source-commit={commit}' -t "hospedja:$revision" .
echo "revision=$revision"
'''
    result = run(script, 'build', 2400)
    revision = next(line.split('=', 1)[1] for line in result['StandardOutputContent'].splitlines() if line.startswith('revision='))
    record('release', {'sourceCommit': commit, 'sha256': sha, 'bytes': len(data), 'release': release, 'revision': revision, 'parts': len(parts)})
    print(f'Release construída: commit {commit[:12]} → imagem hospedja:{revision[:12]}')


def phase_migrate():
    check_account()
    info = release_info()
    snap = json.loads((evidence / 'snapshot.json').read_text(encoding='utf-8'))
    current = aws('rds', 'describe-db-snapshots', '--db-snapshot-identifier', snap['snapshot'], '--output', 'json')['DBSnapshots'][0]
    if current['Status'] != 'available':
        raise SystemExit('Snapshot não disponível; migração bloqueada.')
    secret = required('HOSPEDJA_RDS_SECRET_ARN')
    grants = '\n'.join(f'GRANT INSERT, UPDATE, DELETE ON `hospedja`.`{t}` TO {APP_ACCOUNT};' for t in WRITABLE)
    grants += f'\nGRANT SELECT, INSERT ON `hospedja`.`tb_reserva_contexto` TO {APP_ACCOUNT};'
    js = r"""
let input='';process.stdin.setEncoding('utf8');process.stdin.on('data',c=>input+=c);
process.stdin.on('end',async()=>{
  const credentials=JSON.parse(input);input='';
  process.env.DB_USER=credentials.username;process.env.DB_PASSWORD=credentials.password;
  const {spawnSync}=require('node:child_process');
  const m=spawnSync(process.execPath,['scripts/migrate.js'],{env:process.env,stdio:'inherit'});
  if(m.status!==0){process.exitCode=1;return;}
  const pool=require('./src/config/database');
  try{
    for(const statement of process.env.P7_GRANTS.split('\n'))await pool.query(statement);
    const [rows]=await pool.query("SHOW GRANTS FOR 'hospedja_app'@'%'");
    const missing=require('./src/audit/grants').missingWrites(rows,'hospedja',process.env.P7_TABLES.split(','));
    if(missing.length)throw new Error('GRANT_NAO_EFETIVO:'+missing.join(','));
    const contextMissing=require('./src/audit/grants').missingWrites(rows,'hospedja',['tb_reserva_contexto'],['SELECT','INSERT']);
    if(contextMissing.length)throw new Error('GRANT_NAO_EFETIVO:tb_reserva_contexto');
    console.log('GRANTS_OK '+process.env.P7_TABLES);
  }catch(e){console.error(e.code||e.message);process.exitCode=1;}finally{await pool.end();}
});
"""
    script = f'''#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
backup=/var/backups/hospedja/p7-{info['revision'][:12]}
test ! -e "$backup"
install -d -m 0700 "$backup"
cp -p /etc/hospedja/api.env "$backup/api.env"
docker inspect hospedja-api > "$backup/container-private.json"
value=""
for attempt in $(seq 1 12); do
  if value="$(aws secretsmanager get-secret-value --region {REGION} --secret-id '{secret}' --query SecretString --output text 2>/dev/null)"; then break; fi
  value=""; sleep 5
done
test -n "$value" || {{ echo 'Credencial temporária indisponível; API preservada.' >&2; exit 1; }}
printf '%s' "$value" | docker run --rm -i --env-file /etc/hospedja/api.env -v /etc/hospedja/certs:/etc/hospedja/certs:ro \\
  -e P7_GRANTS="$(printf '%s' '{base64.b64encode(grants.encode()).decode()}' | base64 -d)" -e P7_TABLES='{",".join(WRITABLE)}' \\
  "hospedja:{info['revision']}" node -e '{js.replace("'", "'\\''")}'
value=""
docker run --rm --env-file /etc/hospedja/api.env -v /etc/hospedja/certs:/etc/hospedja/certs:ro "hospedja:{info['revision']}" node scripts/preflight-deploy.js
'''
    policy_name = 'HospedjaMigration005-' + info['revision'][:12]
    expiry = (datetime.now(timezone.utc) + timedelta(hours=1)).strftime('%Y-%m-%dT%H:%M:%SZ')
    policy = {'Version': '2012-10-17', 'Statement': [{'Sid': 'TemporaryMigration005', 'Effect': 'Allow',
              'Action': ['secretsmanager:GetSecretValue'], 'Resource': secret,
              'Condition': {'DateLessThan': {'aws:CurrentTime': expiry}}}]}
    if policy_name in aws('iam', 'list-role-policies', '--role-name', ROLE, '--output', 'json')['PolicyNames']:
        raise SystemExit('Política temporária de mesmo nome já existe; não sobrescrever.')
    out = {'snapshot': snap['snapshot'], 'policyName': policy_name, 'policyExpiresAt': expiry, 'grantedTables': WRITABLE + ['tb_reserva_contexto']}
    granted = False
    try:
        aws('iam', 'put-role-policy', '--role-name', ROLE, '--policy-name', policy_name, '--policy-document', json.dumps(policy))
        granted = True
        time.sleep(10)  # propagação do IAM
        run(script, 'migrate', 1800)
        out['migration'] = 'OK'
    finally:
        if granted:
            try:
                aws('iam', 'delete-role-policy', '--role-name', ROLE, '--policy-name', policy_name)
                out['temporaryPolicyRemoved'] = True
                print('Política temporária removida.', flush=True)
            except Exception:
                out['temporaryPolicyRemoved'] = False
                print('ATENÇÃO: remover manualmente a política ' + policy_name, flush=True)
        record('migrate-operation', out)


def phase_ses():
    check_account()
    sender = required('HOSPEDJA_SES_FROM')
    identity = f'arn:aws:ses:{REGION}:{required("HOSPEDJA_AWS_ACCOUNT")}:identity/{sender}'
    policy = {'Version': '2012-10-17', 'Statement': [{'Sid': 'PasswordRecoveryEmail', 'Effect': 'Allow',
              'Action': ['ses:SendEmail'], 'Resource': identity,
              'Condition': {'StringEquals': {'ses:FromAddress': sender}}}]}
    aws('iam', 'put-role-policy', '--role-name', ROLE, '--policy-name', 'hospedja-ses-password-recovery',
        '--policy-document', json.dumps(policy))
    record('ses-policy', {'policyName': 'hospedja-ses-password-recovery', 'actions': ['ses:SendEmail'], 'restrictedToSender': True})
    print('Permissão ses:SendEmail restrita ao remetente verificado adicionada à role da EC2.')


def phase_nginx():
    check_account()
    script = '''#!/usr/bin/env bash
set -Eeuo pipefail
conf=/etc/nginx/conf.d/hospedja-upload.conf
grep -q 'include /etc/nginx/conf.d/\\*.conf' /etc/nginx/nginx.conf
if grep -Rqs 'client_max_body_size' /etc/nginx/sites-enabled/; then grep -Rn 'client_max_body_size' /etc/nginx/sites-enabled/; fi
printf '%s\\n' '# HospedJa P3: fotos de ate 5 MiB pela API.' 'client_max_body_size 6m;' > "$conf"
if ! nginx -t; then rm -f "$conf"; echo 'Configuração recusada; arquivo removido.' >&2; exit 1; fi
systemctl reload nginx
echo NGINX_UPLOAD_LIMIT_OK
'''
    run(script, 'nginx', 300)


def payments_config():
    enabled = os.environ.get('HOSPEDJA_PAYMENTS_ENABLED', 'false').strip().lower()
    if enabled not in ('true', 'false'):
        raise SystemExit('HOSPEDJA_PAYMENTS_ENABLED deve ser true ou false.')
    collector = os.environ.get('HOSPEDJA_MP_COLLECTOR_ID', '').strip()
    if collector and not (collector.isdigit() and len(collector) <= 20):
        raise SystemExit('HOSPEDJA_MP_COLLECTOR_ID deve ser numérico.')
    # true = credenciais APP_USR da conta vendedora de teste: o Mercado Pago marca os pagamentos como live_mode=true.
    live = os.environ.get('HOSPEDJA_MP_LIVE_MODE', 'false').strip().lower()
    if live not in ('true', 'false'):
        raise SystemExit('HOSPEDJA_MP_LIVE_MODE deve ser true ou false.')
    if live == 'true' and not collector:
        raise SystemExit('HOSPEDJA_MP_LIVE_MODE=true exige HOSPEDJA_MP_COLLECTOR_ID (User ID da conta vendedora de teste).')
    if enabled == 'true':
        # Confere só os metadados do parâmetro; o valor nunca é lido no computador local.
        found = aws('ssm', 'describe-parameters', '--parameter-filters', f'Key=Name,Values={MP_TOKEN_PARAMETER}',
                    '--region', REGION, '--output', 'json')['Parameters']
        if not found or found[0].get('Type') != 'SecureString':
            raise SystemExit(f'Crie {MP_TOKEN_PARAMETER} como SecureString antes de ligar o pagamento.')
    return enabled, collector, live


def mfa_config():
    # Sem a chave, o deploy-ec2.sh aborta e ninguém conseguiria entrar: confere só metadados, nunca o valor.
    found = aws('ssm', 'describe-parameters', '--parameter-filters', f'Key=Name,Values={MFA_KEY_PARAMETER}',
                '--region', REGION, '--output', 'json')['Parameters']
    if not found or found[0].get('Type') != 'SecureString':
        raise SystemExit(f'Crie {MFA_KEY_PARAMETER} como SecureString (openssl rand -hex 32) antes do deploy.')


def sac_ai_config():
    # SAC com IA: HOSPEDJA_SAC_AI_ENABLED=true liga o DeepSeek (DEEPSEEK_MOCK=false). Sem ela, só FAQ.
    enabled = os.environ.get('HOSPEDJA_SAC_AI_ENABLED', 'false').strip().lower()
    if enabled not in ('true', 'false'):
        raise SystemExit('HOSPEDJA_SAC_AI_ENABLED deve ser true ou false.')
    model = os.environ.get('HOSPEDJA_DEEPSEEK_MODEL', 'deepseek-flash').strip()
    if not re.fullmatch(r'[A-Za-z0-9._-]{1,64}', model):
        raise SystemExit('HOSPEDJA_DEEPSEEK_MODEL inválido.')
    if enabled == 'true':
        # Só metadados; a validade da chave e do modelo é conferida na EC2 (GET /models, sem tokens).
        found = aws('ssm', 'describe-parameters', '--parameter-filters', f'Key=Name,Values={DEEPSEEK_KEY_PARAMETER}',
                    '--region', REGION, '--output', 'json')['Parameters']
        if not found or found[0].get('Type') != 'SecureString':
            raise SystemExit(f'Crie {DEEPSEEK_KEY_PARAMETER} como SecureString antes de ligar o SAC com IA.')
    return enabled, model


def safe_sender():
    # O remetente vai para o api.env e para o shell remoto: só um e-mail simples é aceito.
    sender = required('HOSPEDJA_SES_FROM')
    if not re.fullmatch(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', sender):
        raise SystemExit('HOSPEDJA_SES_FROM deve ser um e-mail simples (identidade verificada no SES).')
    return sender


def phase_deploy():
    check_account()
    info = release_info()
    sender = safe_sender()
    payments, collector, live = payments_config()
    mfa_config()
    sac_ai, model = sac_ai_config()
    script = f'''#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
cd {info['release']}
test -z "$(git status --porcelain)"
AWS_REGION={REGION} CORS_ORIGINS={PUBLIC} PASSWORD_RESET_ENABLED=true SES_FROM_EMAIL={shlex.quote(sender)} APP_PUBLIC_URL={PUBLIC} PAYMENTS_ENABLED={payments} MP_EXPECTED_COLLECTOR_ID={shlex.quote(collector)} MP_EXPECTED_LIVE_MODE={live} SAC_AI_ENABLED={sac_ai} DEEPSEEK_MODEL={shlex.quote(model)} bash aws/deploy-ec2.sh
grep -E '^DEEPSEEK_(MOCK|MODEL)=' /etc/hospedja/api.env
docker inspect --format 'revision={{{{index .Config.Labels "org.opencontainers.image.revision"}}}} commit={{{{index .Config.Labels "com.hospedja.source-commit"}}}} status={{{{.State.Status}}}} user={{{{.Config.User}}}}' hospedja-api
docker inspect --format '{{{{range .Mounts}}}}{{{{.Destination}}}} {{{{end}}}}' hospedja-api
docker exec hospedja-api node scripts/preflight-deploy.js
docker exec hospedja-api node scripts/check-release-http.js http://127.0.0.1:3000
curl --fail --silent --show-error {PUBLIC}/health
'''
    run(script, 'deploy', 2400)


def phase_verify():
    import urllib.request
    import ssl
    context = ssl.create_default_context()
    def get(path, method='GET', body=None):
        request = urllib.request.Request(PUBLIC + path, method=method, data=body,
                                         headers={'Content-Type': 'application/json'} if body else {})
        try:
            with urllib.request.urlopen(request, context=context, timeout=20) as response:
                return response.status, response.read()
        except urllib.error.HTTPError as error:
            return error.code, error.read()
    checks = {}
    checks['health'] = get('/health')[0]
    spec = json.loads(get('/openapi.json')[1])
    checks['contracts'] = all(p in spec['paths'] for p in ['/api/v1/solicitacoes-hospedagem', '/api/v1/admin/cadastros', '/api/v1/auth/forgot-password', '/api/v1/auth/verify-2fa'])
    for path in ['/api/v1/minhas-hospedagens', '/api/v1/solicitacoes-hospedagem', '/api/v1/admin/cadastros', '/api/v1/guias/me']:
        checks[path] = get(path)[0]
    # E-mail inexistente: resposta genérica 202 sem envio de mensagem.
    checks['forgotPasswordGeneric'] = get('/api/v1/auth/forgot-password', 'POST', json.dumps({'email': 'nao-existe-p7@example.invalid'}).encode())[0]
    checks['publicHotels'] = get('/api/v1/hoteis')[0]
    # Pagamento: rotas publicadas, retorno só redireciona e a chave confere com a pedida no deploy.
    checks['paymentContracts'] = all(p in spec['paths'] for p in ['/api/v1/reservas/{id}/checkout', '/api/v1/reservas/{id}/pagamento', '/api/v1/pagamentos/retorno'])
    checks['paymentsEnabled'] = json.loads(get('/api/v1/pagamentos/configuracao')[1])['data']['habilitado']
    checks['paymentsExpected'] = os.environ.get('HOSPEDJA_PAYMENTS_ENABLED', 'false').strip().lower() == 'true'
    checks['/api/v1/reservas/1/checkout'] = get('/api/v1/reservas/1/checkout', 'POST', b'{}')[0]
    ok = checks['health'] == 200 and checks['contracts'] and checks['forgotPasswordGeneric'] == 202 and checks['publicHotels'] == 200         and checks['paymentContracts'] and checks['paymentsEnabled'] == checks['paymentsExpected'] and checks['/api/v1/reservas/1/checkout'] == 401 \
        and all(checks[p] == 401 for p in ['/api/v1/minhas-hospedagens', '/api/v1/solicitacoes-hospedagem', '/api/v1/admin/cadastros', '/api/v1/guias/me'])
    checks['ok'] = ok
    record('verify-public', checks)
    print(json.dumps(checks, indent=2))
    if not ok:
        raise SystemExit('Verificação pública divergente.')


PHASES = {'status': phase_status, 'snapshot': phase_snapshot, 'upload': phase_upload, 'migrate': phase_migrate,
          'ses': phase_ses, 'nginx': phase_nginx, 'deploy': phase_deploy, 'verify': phase_verify}
if __name__ == '__main__':
    if len(sys.argv) != 2 or sys.argv[1] not in PHASES:
        raise SystemExit('Uso: deploy-aws-p7.py ' + '|'.join(PHASES))
    PHASES[sys.argv[1]]()
