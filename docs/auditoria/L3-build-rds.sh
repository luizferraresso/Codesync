#!/usr/bin/env bash
set -eu
umask 077
test "$(find /var/tmp/hospedja-audit-l3-a4cc0b156983aaf4 -maxdepth 1 -name 'part-*' -type f | wc -l)" = 20
cat /var/tmp/hospedja-audit-l3-a4cc0b156983aaf4/part-* | base64 -d > /var/tmp/hospedja-audit-l3-a4cc0b156983aaf4/release.tar.gz
echo 'a4cc0b156983aaf416c78de8712f09ff7ffed27e8c45f29bebd6b000e08b1c9d  /var/tmp/hospedja-audit-l3-a4cc0b156983aaf4/release.tar.gz' | sha256sum -c -
test ! -e /opt/hospedja-releases/audit-l3-a4cc0b156983aaf4
install -d -m 0700 /opt/hospedja-releases/audit-l3-a4cc0b156983aaf4
tar --extract --gzip --file /var/tmp/hospedja-audit-l3-a4cc0b156983aaf4/release.tar.gz --directory /opt/hospedja-releases/audit-l3-a4cc0b156983aaf4 --no-same-owner
cd /opt/hospedja-releases/audit-l3-a4cc0b156983aaf4
test ! -e .env
git init --initial-branch=release >/dev/null
git add .
git -c user.name='HospedJa deploy' -c user.email='deploy@hospedja.invalid' commit -qm 'audit: release L3 testada'
revision="$(git rev-parse HEAD)"
docker build --platform linux/amd64 --target production --label "org.opencontainers.image.revision=$revision" --label 'com.hospedja.audit-stage=L3' -t "hospedja:$revision" .
docker run --rm --env-file /etc/hospedja/api.env -v /etc/hospedja/certs:/etc/hospedja/certs:ro "hospedja:$revision" node scripts/preflight-deploy.js
echo "revision=$revision"
docker inspect --format 'previous_image={{.Config.Image}} previous_running={{.State.Running}}' hospedja-api
