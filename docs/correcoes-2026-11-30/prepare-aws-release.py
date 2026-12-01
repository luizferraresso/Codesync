"""Empacota somente fontes, sem .env/dependências, e transfere via SSM para release isolada."""
import base64
import hashlib
import io
import json
from pathlib import Path
import subprocess
import sys
import tarfile
import time

root = Path(__file__).resolve().parents[2]
out = Path(__file__).resolve().parent
runtime = root.parent / 'correcoes-2026-11-30-local'
runtime.mkdir(exist_ok=True)
cli = root.parent / 'operacao-aws-2026-10-29' / 'aws.py'
def aws(*args):
    r = subprocess.run([sys.executable, str(cli), *args], capture_output=True, text=True, encoding='utf-8')
    if r.returncode:
        raise RuntimeError(r.stderr)
    return json.loads(r.stdout)
def send(script):
    return aws('ssm', 'send-command', '--instance-ids', 'i-04224fefd180258c6',
               '--document-name', 'AWS-RunShellScript', '--comment', 'HospedJa fontes revisadas F01-F07',
               '--parameters', json.dumps({'commands': [script], 'executionTimeout': ['1800']}), '--output', 'json')['Command']['CommandId']

excluded = {'node_modules', 'dist', 'test-results', 'playwright-report', '.git', '__pycache__'}
files = []
for directory in ['src', 'frontend', 'scripts', 'database', 'aws', 'tests', 'tdd', '.github/workflows']:
    for p in (root / directory).rglob('*'):
        if p.is_file() and not any(part in excluded for part in p.relative_to(root).parts):
            if p.name.startswith('.env') and not p.name.endswith('.example'):
                continue
            if p.suffix in {'.log', '.pyc', '.pem', '.key'}:
                continue
            files.append(p)
for name in ['Dockerfile', '.dockerignore', 'package.json', 'package-lock.json', '.env.example', '.gitattributes']:
    files.append(root / name)
files += list(root.glob('compose*.yaml')) + list(root.glob('jest*.cjs'))
archive = runtime / 'release.tar.gz'
with tarfile.open(archive, 'w:gz') as tar:
    for p in sorted(set(files)):
        content = p.read_bytes()
        if b'\0' not in content:
            try:
                content = content.decode('utf-8').replace('\r\n', '\n').encode('utf-8')
            except UnicodeDecodeError:
                pass
        name = p.relative_to(root).as_posix()
        info = tarfile.TarInfo(name)
        info.size = len(content)
        info.mode = 0o755 if p.suffix == '.sh' else 0o644
        tar.addfile(info, io.BytesIO(content))
data = archive.read_bytes()
sha = hashlib.sha256(data).hexdigest()
target = '/var/tmp/hospedja-fixes-' + sha[:16]
release = '/opt/hospedja-releases/correcoes-' + sha[:16]
encoded = base64.b64encode(data).decode('ascii')
parts = [encoded[i:i + 16000] for i in range(0, len(encoded), 16000)]
commands = []
for i, part in enumerate(parts):
    command = send(f"set -eu\numask 077\ninstall -d -m 0700 {target}\nprintf '%s' '{part}' > {target}/part-{i:04d}\necho 'Parte {i+1} recebida'\n")
    commands.append(command)
    print(f'Enviada parte {i+1}/{len(parts)}', flush=True)
for command in commands:
    for _ in range(60):
        try:
            r = aws('ssm', 'get-command-invocation', '--command-id', command, '--instance-id', 'i-04224fefd180258c6', '--output', 'json')
        except RuntimeError as error:
            if 'InvocationDoesNotExist' not in str(error):
                raise
            time.sleep(1)
            continue
        if r['Status'] == 'Success':
            break
        if r['Status'] not in {'Pending', 'InProgress', 'Delayed'}:
            raise RuntimeError('Falha ao transferir parte: ' + r['Status'])
        time.sleep(1)
    else:
        raise RuntimeError('Tempo de transferência excedido')

metadata = {'sha256': sha, 'bytes': len(data), 'parts': len(parts), 'target': target, 'release': release, 'sourceBaseCommit': '4bf4939', 'modifiedSources': True}
(out / 'evidencias/aws-release.json').write_text(json.dumps(metadata, indent=2), encoding='utf-8')
script = f'''#!/usr/bin/env bash
set -Eeuo pipefail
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
git -c user.name='HospedJa deploy' -c user.email='deploy@hospedja.invalid' commit -qm 'fix: preflight 003, frontend, catalogo e validacao de release'
revision="$(git rev-parse HEAD)"
docker build --pull --label "org.opencontainers.image.revision=$revision" -t "hospedja:$revision" .
echo "release={release}"
echo "revision=$revision"
'''
(out / 'aws-build.sh').write_text(script, encoding='utf-8')
print(json.dumps(metadata), flush=True)
print('SSM_BUILD_COMMAND=' + send(script), flush=True)
