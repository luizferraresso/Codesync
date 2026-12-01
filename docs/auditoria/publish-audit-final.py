"""Publica o pacote final testado sem administrador, migração, alteração de GRANT ou política IAM temporária."""
import base64
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import sys
import tarfile

folder=Path(__file__).resolve().parent
root=folder.parents[1]
evidence=folder/'evidencias'
spec=importlib.util.spec_from_file_location('release_helper',folder/'prepare-l3-release.py')
helper=importlib.util.module_from_spec(spec);spec.loader.exec_module(helper)
validation=json.loads((evidence/'L6-validation.json').read_text(encoding='utf-8'))
if not validation.get('readyForRelease'):raise SystemExit('Validação L6 incompleta.')
if helper.aws('sts','get-caller-identity','--output','json')['Account']!='280911662488':raise SystemExit('Conta divergente.')
policies=helper.aws('iam','list-role-policies','--role-name','hospedja-ec2-role','--output','json')['PolicyNames']
if 'HospedjaDomainAuditL3Transition' in policies:raise SystemExit('Retirar política L3 antes da publicação final.')
# Confere que o pacote local validado contém exatamente os fontes atuais do runtime.
runtime=[file for file in (root/'src').rglob('*') if file.is_file()]
runtime += [root/name for name in ['scripts/migrate.js','scripts/preflight-deploy.js','scripts/audit-transition.js','scripts/prepare-audit-readonly.js','database/01_schema.sql']]
names=[file.relative_to(root).as_posix() for file in runtime]
code="const fs=require('fs'),c=require('crypto');let s='';process.stdin.on('data',x=>s+=x);process.stdin.on('end',()=>console.log(JSON.stringify(Object.fromEntries(JSON.parse(s).map(f=>[f,c.createHash('sha256').update(fs.readFileSync(f,'utf8').replace(/\\r\\n/g,'\\n')).digest('hex')])))));"
check=subprocess.run(['docker','run','--rm','-i','hospedja:audit-final-20261201','node','-e',code],input=json.dumps(names),capture_output=True,text=True,encoding='utf-8')
if check.returncode:raise SystemExit('Não foi possível conferir o pacote local.')
image_sources=json.loads(check.stdout)
for file in runtime:
    digest=hashlib.sha256(file.read_bytes().replace(b'\r\n',b'\n')).hexdigest()
    if image_sources[file.relative_to(root).as_posix()]!=digest:raise SystemExit('Fonte mudou após o teste do pacote: '+str(file.relative_to(root)))
excluded={'node_modules','dist','test-results','playwright-report','.git','__pycache__'}
files=[]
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
with tarfile.open(fileobj=buffer,mode='w:gz')as archive:
    for file in sorted(set(files)):
        data=file.read_bytes()
        try:data=data.decode('utf-8').replace('\r\n','\n').encode('utf-8')
        except UnicodeDecodeError:pass
        info=tarfile.TarInfo(file.relative_to(root).as_posix());info.size=len(data);info.mode=0o755 if file.suffix=='.sh' else 0o644
        archive.addfile(info,io.BytesIO(data))
data=buffer.getvalue();sha=hashlib.sha256(data).hexdigest();target='/var/tmp/hospedja-audit-final-'+sha[:16]
release='/opt/hospedja-releases/audit-final-'+sha[:16]
encoded=base64.b64encode(data).decode();parts=[encoded[index:index+16000] for index in range(0,len(encoded),16000)]
commands=[]
for index,part in enumerate(parts):
    commands.append(helper.send(f"#!/usr/bin/env bash\nset -eu\numask 077\ninstall -d -m 0700 {target}\nprintf '%s' '{part}' > {target}/part-{index:04d}\n"))
    print(f'Fonte final {index+1}/{len(parts)} enviada.',flush=True)
for command in commands:
    result=helper.wait(command)
    if result['Status']!='Success' or result['ResponseCode']!=0:raise SystemExit('Transferência interrompida; versão ativa preservada.')
verify=base64.b64encode((folder/'L6-verify-rds.js').read_bytes()).decode()
script=f'''#!/usr/bin/env bash
set -eu
umask 077
cat {target}/part-* | base64 -d > {target}/release.tar.gz
echo '{sha}  {target}/release.tar.gz' | sha256sum -c -
test ! -e {release}
install -d -m 0700 {release}
tar --extract --gzip --file {target}/release.tar.gz --directory {release} --no-same-owner
printf '%s' '{verify}' | base64 -d > {target}/L6-verify-rds.js
chmod 0644 {target}/L6-verify-rds.js
docker exec -i hospedja-api node <<'JS'
const p=require('./src/config/database');(async()=>{{const [[s]]=await p.query('SELECT write_mode,legacy_readonly,cutover_max_id FROM tb_audit_control WHERE id=1');if(s.write_mode!=='DOMAIN_ONLY'||Number(s.legacy_readonly)!==1||String(s.cutover_max_id)!=='303')throw Error('CONTROL_DIVERGENT');console.log('Controle L3 preservado antes da publicação.');}})().catch(()=>{{process.exitCode=1;}}).finally(()=>p.end());
JS
cd {release}
git init --initial-branch=release >/dev/null
git add .
git -c user.name='HospedJa deploy' -c user.email='deploy@hospedja.invalid' commit -qm 'audit: pacote final L0-L6 validado'
backup='/var/backups/hospedja/audit-final-{sha[:16]}'
test ! -e "$backup"
install -d -m 0700 "$backup"
cp -p /etc/hospedja/api.env "$backup/api.env"
docker inspect hospedja-api > "$backup/container-private.json"
AWS_REGION=us-east-1 CORS_ORIGINS=https://44.201.28.10 bash aws/deploy-ec2.sh
docker exec -i hospedja-api node < {target}/L6-verify-rds.js
docker exec hospedja-api node scripts/preflight-deploy.js
docker exec hospedja-api node scripts/check-release-http.js http://127.0.0.1:3000
docker inspect --format 'revision={{{{index .Config.Labels "org.opencontainers.image.revision"}}}} image={{{{.Config.Image}}}} status={{{{.State.Status}}}}' hospedja-api
curl --fail --silent --show-error https://44.201.28.10/health
'''
(folder/'L6-publish-rds.sh').write_text(script,encoding='utf-8')
command=helper.send(script)
metadata={'stage':'L6','sourceSha256':sha,'bytes':len(data),'release':release,'target':target,'commandId':command,
    'administratorSecretRead':False,'schemaChanged':False,'grantsChanged':False,'temporaryPolicyCreated':False}
(evidence/'L6-release.json').write_text(json.dumps(metadata,indent=2),encoding='utf-8')
print('SSM_FINAL_AUDIT='+command,flush=True)
result=helper.wait(command)
(evidence/'L6-publish-rds.json').write_text(json.dumps(result,indent=2,ensure_ascii=False),encoding='utf-8')
if result['Status']!='Success' or result['ResponseCode']!=0:raise SystemExit('Publicação interrompida; consultar evidência e versão ativa antes de repetir.')
print('Pacote final publicado; frontend, API de logs, cursor, detalhe e legado validados no RDS.',flush=True)
