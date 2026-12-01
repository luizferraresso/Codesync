"""Transfere somente fontes públicos e constrói a release L3 isolada na EC2."""
import base64
from datetime import datetime, timezone
import hashlib
import io
import json
from pathlib import Path
import subprocess
import sys
import tarfile
import time

folder=Path(__file__).resolve().parent
root=folder.parents[1]
evidence=folder/'evidencias'
cli=root.parent/'operacao-aws-2026-10-29/aws.py'
instance='i-04224fefd180258c6'

def aws(*args):
    result=subprocess.run([sys.executable,str(cli),*args],capture_output=True,text=True,encoding='utf-8')
    if result.returncode:raise RuntimeError(result.stderr)
    return json.loads(result.stdout) if result.stdout.strip() else None

def send(script):
    return aws('ssm','send-command','--instance-ids',instance,'--document-name','AWS-RunShellScript',
        '--comment','HospedJa L3 fontes testados e build isolado','--parameters',json.dumps({'commands':[script],'executionTimeout':['1200']}),'--output','json')['Command']['CommandId']

def wait(command):
    for attempt in range(240):
        time.sleep(2)
        try:result=aws('ssm','get-command-invocation','--command-id',command,'--instance-id',instance,'--output','json')
        except RuntimeError as error:
            if 'InvocationDoesNotExist' in str(error):continue
            raise
        if result['Status'] not in ['Pending','InProgress','Delayed']:
            return {key:result.get(key) for key in ['Status','ResponseCode','StandardOutputContent','StandardErrorContent']}
    raise RuntimeError('SSM_TIMEOUT_REVIEW_COMMAND')

if __name__=='__main__':
    authorization=json.loads((evidence/'L3-autorizacao.json').read_text(encoding='utf-8'))
    if datetime.now(timezone.utc)>=datetime.fromisoformat(authorization['expiresAtUtc'].replace('Z','+00:00')):raise SystemExit('Autorização L3 expirada.')
    tests=json.loads((evidence/'L3-integracao.json').read_text(encoding='utf-8'))
    jest=json.loads((evidence/'L3-backend-jest.json').read_text(encoding='utf-8'))
    if tests['failed'] or tests['passed']<15 or not jest['success']:raise SystemExit('Testes locais divergentes.')
    if aws('sts','get-caller-identity','--output','json')['Account']!='280911662488':raise SystemExit('Conta divergente.')
    snapshot=aws('rds','describe-db-snapshots','--db-snapshot-identifier',authorization['snapshot'],'--output','json')['DBSnapshots'][0]
    if snapshot['Status']!='available' or snapshot['DBInstanceIdentifier']!='hospedja-db':raise SystemExit('Snapshot divergente.')
    files=[]
    excluded={'node_modules','dist','test-results','playwright-report','.git','__pycache__'}
    for directory in ['src','frontend','scripts','database','aws','tests','tdd','.github/workflows']:
        for file in (root/directory).rglob('*'):
            if not file.is_file() or any(part in excluded for part in file.relative_to(root).parts):continue
            if file.name.startswith('.env') and not file.name.endswith('.example'):continue
            if file.suffix in ['.log','.pyc','.pem','.key']:continue
            files.append(file)
    files += [root/name for name in ['Dockerfile','.dockerignore','package.json','package-lock.json','.gitattributes',
        'docs/auditoria/catalogo-eventos.v1.json','docs/auditoria/schema-L0.sql']]
    files += list(root.glob('compose*.yaml'))+list(root.glob('jest*.cjs'))
    buffer=io.BytesIO()
    with tarfile.open(fileobj=buffer,mode='w:gz') as archive:
        for file in sorted(set(files)):
            value=file.read_bytes()
            try:value=value.decode('utf-8').replace('\r\n','\n').encode('utf-8')
            except UnicodeDecodeError:pass
            info=tarfile.TarInfo(file.relative_to(root).as_posix());info.size=len(value);info.mode=0o755 if file.suffix=='.sh' else 0o644
            archive.addfile(info,io.BytesIO(value))
    data=buffer.getvalue();sha=hashlib.sha256(data).hexdigest()
    target='/var/tmp/hospedja-audit-l3-'+sha[:16];release='/opt/hospedja-releases/audit-l3-'+sha[:16]
    encoded=base64.b64encode(data).decode();parts=[encoded[i:i+16000] for i in range(0,len(encoded),16000)]
    commands=[]
    for index,part in enumerate(parts):
        commands.append(send(f"#!/usr/bin/env bash\nset -eu\numask 077\ninstall -d -m 0700 {target}\nprintf '%s' '{part}' > {target}/part-{index:04d}\n"))
        print(f'Parte L3 {index+1}/{len(parts)} enviada.',flush=True)
    for command in commands:
        result=wait(command)
        if result['Status']!='Success' or result['ResponseCode']!=0:raise SystemExit('Transferência interrompida; aplicação preservada.')
    script=f'''#!/usr/bin/env bash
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
git -c user.name='HospedJa deploy' -c user.email='deploy@hospedja.invalid' commit -qm 'audit: release L3 testada'
revision="$(git rev-parse HEAD)"
docker build --platform linux/amd64 --target production --label "org.opencontainers.image.revision=$revision" --label 'com.hospedja.audit-stage=L3' -t "hospedja:$revision" .
docker run --rm --env-file /etc/hospedja/api.env -v /etc/hospedja/certs:/etc/hospedja/certs:ro "hospedja:$revision" node scripts/preflight-deploy.js
echo "revision=$revision"
docker inspect --format 'previous_image={{{{.Config.Image}}}} previous_running={{{{.State.Running}}}}' hospedja-api
'''
    (folder/'L3-build-rds.sh').write_text(script,encoding='utf-8')
    command=send(script)
    metadata={'stage':'L3','sourceSha256':sha,'bytes':len(data),'target':target,'release':release,'parts':len(parts),'buildCommandId':command,
        'baseLocalCommit':'a2957fe','modifiedSources':True,'snapshot':authorization['snapshot']}
    (evidence/'L3-release.json').write_text(json.dumps(metadata,indent=2),encoding='utf-8')
    print('SSM_BUILD_L3='+command,flush=True)
    result=wait(command)
    (evidence/'L3-build-rds.json').write_text(json.dumps(result,indent=2,ensure_ascii=False),encoding='utf-8')
    if result['Status']!='Success' or result['ResponseCode']!=0:raise SystemExit('Build/preflight interrompido; conferir evidência L3-build-rds.json.')
    print('Build e preflight L3 aprovados; aplicação anterior ainda ativa.',flush=True)
