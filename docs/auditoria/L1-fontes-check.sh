#!/usr/bin/env bash
set -eu
target=/var/tmp/hospedja-audit-l1-2c51ca6403bbcd82
# Apenas fontes públicos da migração; nenhum segredo está neste diretório.
chmod 0755 "$target" "$target/database" "$target/database/migrations" "$target/src" "$target/src/audit"
chmod 0644 "$target/database/migrations/004_domain_audit.js" "$target/src/audit/domains.js"
image="$(docker inspect --format '{{.Config.Image}}' hospedja-api)"
docker run --rm -v "$target:/audit:ro" "$image" node -e "require('/audit/database/migrations/004_domain_audit'); console.log('L1_SOURCE_READABLE: true');"
