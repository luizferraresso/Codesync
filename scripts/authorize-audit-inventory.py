"""Ação MANUAL L0: autoriza leitura de um segredo específico por 30 min; não execute automaticamente."""
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
cli = root.parent / 'operacao-aws-2026-10-29' / 'aws.py'
role = 'hospedja-ec2-role'
name = 'HospedjaAuditInventoryL0ReadOnly'
secret = 'arn:aws:secretsmanager:us-east-1:280911662488:secret:rds!db-e1908a77-06dc-4348-b943-c8c1256440fc-yi15Lf'
def aws(*args):
    result = subprocess.run([sys.executable, str(cli), *args], capture_output=True, text=True, encoding='utf-8')
    if result.returncode:
        raise SystemExit(result.stderr)
    return json.loads(result.stdout) if result.stdout.strip() else None
if not cli.is_file():
    raise SystemExit('Wrapper AWS privado não encontrado nesta máquina.')
account = aws('sts','get-caller-identity','--output','json')['Account']
if account != '280911662488':
    raise SystemExit('Conta AWS diferente da conta do projeto; nenhuma permissão alterada.')
existing = aws('iam','list-role-policies','--role-name',role,'--output','json')['PolicyNames']
if name in existing:
    raise SystemExit('A política L0 já existe. Informe ao assistente; não sobrescrever nem ampliar automaticamente.')
expiry = (datetime.now(timezone.utc) + timedelta(minutes=30)).strftime('%Y-%m-%dT%H:%M:%SZ')
policy = {'Version':'2012-10-17','Statement':[{
    'Sid':'ReadOneSecretForTriggerInventory','Effect':'Allow',
    'Action':['secretsmanager:GetSecretValue'],'Resource':secret,
    'Condition':{'DateLessThan':{'aws:CurrentTime':expiry}}
}]}
aws('iam','put-role-policy','--role-name',role,'--policy-name',name,'--policy-document',json.dumps(policy),'--output','json')
print('Autorização temporária L0 criada; expira em UTC: '+expiry)
print('Nenhum segredo foi lido e nenhum dado/schema do banco foi alterado por este comando.')
print('Avise ao assistente para executar o inventário administrativo e remover esta política.')
print('Remoção manual alternativa:')
print('python "'+str(cli)+'" iam delete-role-policy --role-name '+role+' --policy-name '+name)
