#!/usr/bin/env bash
set -eu
umask 077
cd /opt/hospedja-releases/audit-l3-a4cc0b156983aaf4
test -z "$(git status --porcelain)"
backup='/var/backups/hospedja/audit-l3-a4cc0b156983aaf4'
test ! -e "$backup"
install -d -m 0700 "$backup"
cp -p /etc/hospedja/api.env "$backup/api.env"
docker inspect hospedja-api > "$backup/container-private.json"
AWS_REGION=us-east-1 CORS_ORIGINS=https://44.201.28.10 bash aws/deploy-ec2.sh
docker exec hospedja-api node scripts/preflight-deploy.js
docker exec hospedja-api node scripts/check-release-http.js http://127.0.0.1:3000
docker exec -i hospedja-api node < '/var/tmp/hospedja-audit-l3-a4cc0b156983aaf4/L3-transition-rds.js'
curl --fail --silent --show-error https://44.201.28.10/health
