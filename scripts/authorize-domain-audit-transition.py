"""Ação MANUAL L3: snapshot e sessão administrativa temporária. Não lê segredo nem altera MySQL."""
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import subprocess
import sys
import time

root = Path(__file__).resolve().parents[1]
cli = root.parent / 'operacao-aws-2026-10-29' / 'aws.py'
evidence = root / 'docs/auditoria/evidencias'
role = 'hospedja-ec2-role'
policy_name = 'HospedjaDomainAuditL3Transition'
secret = 'arn:aws:secretsmanager:us-east-1:280911662488:secret:rds!db-e1908a77-06dc-4348-b943-c8c1256440fc-yi15Lf'


def aws(*args):
    result = subprocess.run([sys.executable, str(cli), *args], capture_output=True, text=True, encoding='utf-8')
    if result.returncode:
        raise SystemExit(result.stderr)
    return json.loads(result.stdout) if result.stdout.strip() else None


def main():
    tests = json.loads((evidence / 'L3-integracao.json').read_text(encoding='utf-8'))
    if tests.get('stage') != 'L3' or tests.get('failed') != 0 or tests.get('passed', 0) < 15:
        raise SystemExit('Testes locais L3 não aprovados; nenhuma autorização executada.')
    if aws('sts', 'get-caller-identity', '--output', 'json')['Account'] != '280911662488':
        raise SystemExit('Conta divergente; nenhuma alteração executada.')
    if policy_name in aws('iam', 'list-role-policies', '--role-name', role, '--output', 'json')['PolicyNames']:
        raise SystemExit('Autorização L3 já existe; informe ao assistente, sem sobrescrever ou ampliar o prazo.')
    snapshot = 'hospedja-pre-audit-l3-' + datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')
    aws('rds', 'create-db-snapshot', '--db-instance-identifier', 'hospedja-db', '--db-snapshot-identifier', snapshot, '--output', 'json')
    print('Snapshot de segurança solicitado: ' + snapshot, flush=True)
    for attempt in range(180):
        time.sleep(10)
        status = aws('rds', 'describe-db-snapshots', '--db-snapshot-identifier', snapshot, '--output', 'json')['DBSnapshots'][0]['Status']
        if attempt % 3 == 0:
            print('Snapshot: ' + status, flush=True)
        if status == 'available':
            break
        if status not in ['creating', 'pending']:
            raise SystemExit('Snapshot indisponível; nenhuma autorização criada.')
    else:
        raise SystemExit('Snapshot ainda indisponível; nenhuma autorização criada.')
    expiry = (datetime.now(timezone.utc) + timedelta(minutes=60)).strftime('%Y-%m-%dT%H:%M:%SZ')
    policy = {'Version': '2012-10-17', 'Statement': [{'Sid': 'DomainAuditTransitionSession', 'Effect': 'Allow',
        'Action': ['secretsmanager:GetSecretValue'], 'Resource': secret,
        'Condition': {'DateLessThan': {'aws:CurrentTime': expiry}}}]}
    aws('iam', 'put-role-policy', '--role-name', role, '--policy-name', policy_name, '--policy-document', json.dumps(policy), '--output', 'json')
    evidence.mkdir(parents=True, exist_ok=True)
    (evidence / 'L3-autorizacao.json').write_text(json.dumps({'stage': 'L3', 'snapshot': snapshot, 'snapshotStatus': 'available',
        'role': role, 'policy': policy_name, 'expiresAtUtc': expiry, 'databaseChanged': False}, indent=2), encoding='utf-8')
    print('Autorização temporária L3 criada; expira em UTC: ' + expiry, flush=True)
    print('Nenhum segredo lido e nenhum schema/dado/GRANT MySQL alterado por este comando.', flush=True)
    print('Avise ao assistente para validar a escrita dupla, executar backfill/reconciliação, finalizar o cutover e retirar a política.', flush=True)
    print('Remoção manual alternativa: python "' + str(cli) + '" iam delete-role-policy --role-name ' + role + ' --policy-name ' + policy_name, flush=True)


if __name__ == '__main__':
    main()
