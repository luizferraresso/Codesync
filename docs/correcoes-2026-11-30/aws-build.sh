#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
test "$(find /var/tmp/hospedja-fixes-308d8b270720fc87 -maxdepth 1 -name 'part-*' -type f | wc -l)" = 16
cat /var/tmp/hospedja-fixes-308d8b270720fc87/part-* | base64 -d > /var/tmp/hospedja-fixes-308d8b270720fc87/release.tar.gz
echo '308d8b270720fc87322a6ecef55f5f4e98a142ebc0677cd3b60192d15dced383  /var/tmp/hospedja-fixes-308d8b270720fc87/release.tar.gz' | sha256sum -c -
test ! -e /opt/hospedja-releases/correcoes-308d8b270720fc87
install -d -m 0700 /opt/hospedja-releases/correcoes-308d8b270720fc87
tar --extract --gzip --file /var/tmp/hospedja-fixes-308d8b270720fc87/release.tar.gz --directory /opt/hospedja-releases/correcoes-308d8b270720fc87 --no-same-owner
cd /opt/hospedja-releases/correcoes-308d8b270720fc87
test ! -e .env
git init --initial-branch=release >/dev/null
git add .
git -c user.name='HospedJa deploy' -c user.email='deploy@hospedja.invalid' commit -qm 'fix: preflight 003, frontend, catalogo e validacao de release'
revision="$(git rev-parse HEAD)"
docker build --pull --label "org.opencontainers.image.revision=$revision" -t "hospedja:$revision" .
echo "release=/opt/hospedja-releases/correcoes-308d8b270720fc87"
echo "revision=$revision"
