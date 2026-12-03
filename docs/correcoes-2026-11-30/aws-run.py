"""Executa script SSM revisado e lê seu resultado; autenticação fica no wrapper privado existente."""
import json
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parents[2]
cli = root.parent / 'operacao-aws-2026-10-29' / 'aws.py'
instance = 'i-04224fefd180258c6'
if sys.argv[1] == 'run':
    script = Path(sys.argv[2]).read_text(encoding='utf-8-sig')
    args = ['ssm', 'send-command', '--instance-ids', instance,
            '--document-name', 'AWS-RunShellScript', '--comment', 'HospedJa correcoes F01-F07 2026-11-30',
            '--parameters', json.dumps({'commands': [script], 'executionTimeout': ['1800']}), '--output', 'json']
elif sys.argv[1] == 'get':
    args = ['ssm', 'get-command-invocation', '--command-id', sys.argv[2], '--instance-id', instance, '--output', 'json']
else:
    raise SystemExit('Use run ARQUIVO ou get COMMAND_ID')
r = subprocess.run([sys.executable, str(cli), *args], capture_output=True, text=True, encoding='utf-8')
if r.returncode:
    raise SystemExit(r.stderr)
data = json.loads(r.stdout)
if sys.argv[1] == 'run':
    print(data['Command']['CommandId'])
else:
    print(json.dumps({k: data.get(k) for k in ['Status', 'ResponseCode', 'StandardOutputContent', 'StandardErrorContent']}, ensure_ascii=False))
