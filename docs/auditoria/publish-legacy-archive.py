"""Publica um commit exato da branch-Luiz. Não altera schema, GRANT ou conteúdo de tb_log."""
import base64
import importlib.util
import json
from pathlib import Path
import re
import subprocess
import sys

folder=Path(__file__).resolve().parent
root=folder.parents[1]
revision=sys.argv[1] if len(sys.argv)==2 else ''
if not re.fullmatch(r'[a-f0-9]{40}',revision):raise SystemExit('Informe um commit completo validado da branch-Luiz.')
git=['git','-c','safe.directory='+root.as_posix()]
if subprocess.check_output(git+['branch','--show-current'],cwd=root,text=True).strip()!='branch-Luiz':raise SystemExit('Branch divergente.')
if subprocess.check_output(git+['rev-parse','HEAD'],cwd=root,text=True).strip()!=revision:raise SystemExit('Commit local divergente.')
tests=json.loads((folder/'evidencias/arquivo-legado-mysql.json').read_text())
if tests['failed'] or tests['passed']!=7:raise SystemExit('Integração MySQL não aprovada.')
spec=importlib.util.spec_from_file_location('helper',folder/'prepare-l3-release.py')
helper=importlib.util.module_from_spec(spec);spec.loader.exec_module(helper)
if helper.aws('sts','get-caller-identity','--output','json')['Account']!='280911662488':raise SystemExit('Conta AWS divergente.')
release='/opt/hospedja-releases/legacy-archive-'+revision
verify=base64.b64encode((folder/'verify-legacy-archive-rds.cjs').read_bytes()).decode()
script=f'''#!/usr/bin/env bash
set -eu
umask 077
test ! -e {release}
git clone --quiet --branch branch-Luiz --single-branch https://github.com/luizferraresso/Codesync.git {release}
cd {release}
git checkout --quiet --detach {revision}
test "$(git rev-parse HEAD)" = {revision}
test -z "$(git status --porcelain)"
backup=/var/backups/hospedja/legacy-archive-{revision}
install -d -m 0700 "$backup"
cp -p /etc/hospedja/api.env "$backup/api.env"
docker inspect hospedja-api > "$backup/container-private.json"
AWS_REGION=us-east-1 CORS_ORIGINS=https://44.201.28.10 bash aws/deploy-ec2.sh
printf '%s' '{verify}' | base64 -d | docker exec -i hospedja-api node
docker exec hospedja-api node scripts/preflight-deploy.js
docker inspect --format 'revision={{{{index .Config.Labels "org.opencontainers.image.revision"}}}} image={{{{.Config.Image}}}} status={{{{.State.Status}}}}' hospedja-api
curl --fail --silent --show-error https://44.201.28.10/health
'''
command=helper.send(script)
print('SSM_LEGACY_ARCHIVE='+command,flush=True)
result=helper.wait(command)
(folder/'evidencias/arquivo-legado-rds.json').write_text(json.dumps({'revision':revision,'release':release,'commandId':command,**result},indent=2,ensure_ascii=False),encoding='utf-8')
if result['Status']!='Success' or result['ResponseCode']!=0:raise SystemExit('Publicação interrompida: conferir evidência e versão ativa antes de repetir.')
print('Arquivo legado publicado e 303 identidades verificadas, sem alterar o arquivo original.',flush=True)
