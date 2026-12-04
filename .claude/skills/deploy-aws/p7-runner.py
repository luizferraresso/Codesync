"""Executor das fases do deploy P7 do HospedJá.

Lê da AWS os valores que variam (conta, ARN do segredo do RDS, remetente do SES), repete as variáveis
de pagamento e de IA exigidas em todo deploy e roda as fases em sequência, parando na primeira falha.
Mascara conta e e-mail na saída. Não grava segredos.

Uso:
  python p7-runner.py --repo <checkout limpo> --cli <aws.py ou aws> --collector <id> \
      --phases upload,snapshot,migrate,deploy,verify --log deploy.log
"""
import argparse, datetime, json, os, re, subprocess, sys

INSTANCE_ID = 'i-04224fefd180258c6'  # EC2 do HospedJá (já documentada em docs/auditoria)
PHASES = ['status', 'upload', 'snapshot', 'migrate', 'deploy', 'verify']

parser = argparse.ArgumentParser()
parser.add_argument('--repo', required=True, help='checkout limpo do commit a publicar')
parser.add_argument('--cli', required=True, help='caminho do aws.py portátil, ou "aws" para a CLI instalada')
parser.add_argument('--collector', required=True, help='User ID da conta vendedora de teste do Mercado Pago')
parser.add_argument('--phases', default='upload,snapshot,migrate,deploy,verify')
parser.add_argument('--log', default='deploy.log')
parser.add_argument('--no-sac-ai', action='store_true', help='não ligar a IA do SAC (padrão: ligada)')
args = parser.parse_args()

phases = args.phases.split(',')
unknown = [p for p in phases if p not in PHASES]
if unknown:
    sys.exit('Fase desconhecida: ' + ','.join(unknown))

cli = [args.cli] if args.cli == 'aws' else [sys.executable, args.cli]
log = open(args.log, 'a', encoding='utf-8')
mask = lambda t: re.sub(r'[\w.+-]+@[\w-]+\.[\w.]+', '***@***', re.sub(r'\b\d{12}\b', '<conta>', t))


def say(message):
    log.write(f'[{datetime.datetime.now():%H:%M:%S}] {message}\n')
    log.flush()


def aws(*a):
    out = subprocess.run([*cli, *a, '--output', 'json'], capture_output=True, text=True)
    if out.returncode:
        raise SystemExit('Falha na AWS (sessão expirada? rode "aws login --profile hospedja-deploy"): ' + mask(out.stderr[-300:]))
    return json.loads(out.stdout)


env = os.environ.copy()
env['HOSPEDJA_AWS_ACCOUNT'] = aws('sts', 'get-caller-identity')['Account']
env['HOSPEDJA_INSTANCE_ID'] = INSTANCE_ID
secrets = [s['ARN'] for s in aws('secretsmanager', 'list-secrets')['SecretList'] if s['Name'].startswith('rds!')]
if len(secrets) != 1:
    sys.exit(f'Segredos do RDS encontrados: {len(secrets)} (esperado 1)')
env['HOSPEDJA_RDS_SECRET_ARN'] = secrets[0]
senders = [i['IdentityName'] for i in aws('sesv2', 'list-email-identities')['EmailIdentities']
           if '@' in i['IdentityName'] and i['VerificationStatus'] == 'SUCCESS']
if len(senders) != 1:
    sys.exit('Remetente do SES ambíguo ou ausente')
env['HOSPEDJA_SES_FROM'] = senders[0]
# Obrigatório repetir em todo deploy: sem isto o pagamento é desligado.
env.update({'HOSPEDJA_PAYMENTS_ENABLED': 'true', 'HOSPEDJA_MP_LIVE_MODE': 'true',
            'HOSPEDJA_MP_COLLECTOR_ID': args.collector})
env['HOSPEDJA_SAC_AI_ENABLED'] = 'false' if args.no_sac_ai else 'true'
env['PYTHONIOENCODING'] = 'utf-8'

for phase in phases:
    say(f'FASE {phase} iniciada')
    done = subprocess.run([sys.executable, 'docs/planos/p7/deploy-aws-p7.py', phase], cwd=args.repo, env=env,
                          capture_output=True, text=True, encoding='utf-8')
    say(f'FASE {phase} exit={done.returncode}\n{mask(done.stdout[-1500:])}\n{mask(done.stderr[-800:])}')
    if done.returncode:
        say(f'PARADO na fase {phase}')
        sys.exit(done.returncode)
say('DEPLOY CONCLUIDO')
