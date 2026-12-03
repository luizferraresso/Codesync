#!/usr/bin/env bash
set -Eeuo pipefail
# Roda em container efemero, sem credenciais, AWS real ou socket Docker montado.
bash -n /source/deploy-ec2.sh
STUBS="$(mktemp -d)"
export PATH="$STUBS:$PATH"
cat > "$STUBS/aws" <<'STUB'
#!/usr/bin/env bash
if [[ -n "${STATE:-}" ]]; then printf '%s\n' "$*" >> "$STATE/aws"; fi
# Chave MFA ficticia no formato exigido (64 hex); MFA_KEY_STUB permite testar uma chave invalida.
if [[ $* == *MFA_ENCRYPTION_KEY* ]]; then printf '%s\n' "${MFA_KEY_STUB:-$(printf 'ab%.0s' {1..32})}"; exit 0; fi
printf '%s\n' 'ficticio_apenas_teste_sem_credenciais_reais_32_chars'
STUB
cat > "$STUBS/git" <<'STUB'
#!/usr/bin/env bash
if [[ $1 == status ]]; then
  if [[ $CASE == dirty ]]; then echo ' M arquivo.js'; fi
else echo 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'; fi
STUB
cat > "$STUBS/curl" <<'STUB'
#!/usr/bin/env bash
while (( $# )); do
  if [[ $1 == -o ]]; then printf '%s\n' 'CA FICTICIA' > "$2"; exit 0; fi
  shift
done
exit 1
STUB
cat > "$STUBS/sleep" <<'STUB'
#!/usr/bin/env bash
exit 0
STUB
cat > "$STUBS/flock" <<'STUB'
#!/usr/bin/env bash
exit 0
STUB
cat > "$STUBS/docker" <<'STUB'
#!/usr/bin/env bash
set -eu
printf '%s\n' "$*" >> "$STATE/commands"
case $1 in
  build) [[ $CASE != build ]] ;;
  run)
    if [[ $* == *preflight-deploy.js* ]]; then [[ $CASE != preflight ]]; exit $?; fi
    shift
    while (( $# )); do
      if [[ $1 == --name ]]; then
        name=$2
        if [[ $name == hospedja-api && $CASE == promotion ]]; then exit 1; fi
        echo new > "$STATE/$name"; exit 0
      fi
      shift
    done
    exit 1 ;;
  container) [[ -f "$STATE/$3" ]] ;;
  inspect) echo true ;;
  exec)
    if [[ $CASE == candidate && $2 == hospedja-check-* ]]; then exit 1; fi
    if [[ $CASE == frontend && $* == *check-release-http.js* ]]; then exit 1; fi
    if [[ $CASE == unhealthy && $2 == hospedja-api ]]; then exit 1; fi
    exit 0 ;;
  stop) touch "$STATE/stopped" ;;
  rename) mv "$STATE/$2" "$STATE/$3" ;;
  start) touch "$STATE/restored" ;;
  rm) target="${!#}"; rm -f "$STATE/$target" ;;
  logs) echo 'Log ficticio do cenario de teste' ;;
  volume) [[ $2 == create && $3 == hospedja-media ]] ;;
  *) exit 1 ;;
esac
STUB
chmod 0755 "$STUBS"/*
# Remetente ficticio: o login por e-mail exige SES_FROM_EMAIL em todo deploy.
export SES_FROM_EMAIL=remetente@example.com
for CASE in dirty build preflight candidate frontend promotion unhealthy success; do
  export CASE
  STATE="$(mktemp -d)"; export STATE
  echo old > "$STATE/hospedja-api"
  status=0
  bash /source/deploy-ec2.sh > "$STATE/output" 2>&1 || status=$?
  if [[ $CASE == success ]]; then
    [[ $status == 0 && $(cat "$STATE/hospedja-api") == new ]]
    compgen -G "$STATE/hospedja-api-previous-*" >/dev/null
    # Fotos persistem entre deploys: a API promovida monta o volume nomeado.
    grep -q -- '--name hospedja-api .*-v hospedja-media:/var/lib/hospedja/media' "$STATE/commands"
    grep -q '^PASSWORD_RESET_ENABLED=false$' /etc/hospedja/api.env
    grep -q '^MEDIA_ROOT=/var/lib/hospedja/media$' /etc/hospedja/api.env
    # Pagamento desligado por padrao: o token do Mercado Pago nem e lido do SSM.
    grep -q '^PAYMENTS_ENABLED=false$' /etc/hospedja/api.env
    # Login por e-mail: provedor SES, remetente e chave lida do SSM com decryption, sem aparecer na saida.
    grep -q '^MFA_MAIL_PROVIDER=ses$' /etc/hospedja/api.env
    grep -q '^SES_FROM_EMAIL=remetente@example.com$' /etc/hospedja/api.env
    grep -Eq '^MFA_ENCRYPTION_KEY=(ab){32}$' /etc/hospedja/api.env
    grep -q -- '--name /hospedja/prod/MFA_ENCRYPTION_KEY --with-decryption' "$STATE/aws"
    if grep -q 'abababab' "$STATE/output"; then echo "FALHA: verificacao negativa na linha $LINENO" >&2; exit 1; fi
    if grep -q '^MP_ACCESS_TOKEN=' /etc/hospedja/api.env; then echo "FALHA: verificacao negativa na linha $LINENO" >&2; exit 1; fi
    if grep -q 'MP_ACCESS_TOKEN' "$STATE/aws"; then echo "FALHA: verificacao negativa na linha $LINENO" >&2; exit 1; fi
  else
    [[ $status != 0 && $(cat "$STATE/hospedja-api") == old ]]
    if [[ $CASE == promotion || $CASE == unhealthy ]]; then
      [[ -f "$STATE/restored" ]]
    else
      [[ ! -f "$STATE/stopped" ]]
    fi
  fi
  printf 'OK deploy: %s\n' "$CASE"
done
[[ $(stat -c '%a' /etc/hospedja/api.env) == 600 ]]
# Pagamento ligado: token lido do SSM (SecureString) e repassado so ao api.env.
CASE=success; STATE="$(mktemp -d)"; export CASE STATE
echo old > "$STATE/hospedja-api"
PAYMENTS_ENABLED=true MP_EXPECTED_COLLECTOR_ID=123 bash /source/deploy-ec2.sh > "$STATE/output" 2>&1
grep -q '^PAYMENTS_ENABLED=true$' /etc/hospedja/api.env
grep -q '^MP_EXPECTED_LIVE_MODE=false$' /etc/hospedja/api.env
grep -q '^MP_EXPECTED_COLLECTOR_ID=123$' /etc/hospedja/api.env
grep -q '^MP_ACCESS_TOKEN=ficticio_apenas_teste_sem_credenciais_reais_32_chars$' /etc/hospedja/api.env
grep -q -- '--name /hospedja/prod/MP_ACCESS_TOKEN --with-decryption' "$STATE/aws"
if grep -q 'ficticio_apenas_teste' "$STATE/output"; then echo "FALHA: verificacao negativa na linha $LINENO" >&2; exit 1; fi
echo 'OK deploy: pagamento ligado'
# Credenciais APP_USR da conta vendedora de teste: live_mode=true com recebedor obrigatório.
CASE=success; STATE="$(mktemp -d)"; export CASE STATE
echo old > "$STATE/hospedja-api"
PAYMENTS_ENABLED=true MP_EXPECTED_LIVE_MODE=true MP_EXPECTED_COLLECTOR_ID=456 bash /source/deploy-ec2.sh > "$STATE/output" 2>&1
grep -q '^MP_EXPECTED_LIVE_MODE=true$' /etc/hospedja/api.env
grep -q '^MP_EXPECTED_COLLECTOR_ID=456$' /etc/hospedja/api.env
echo 'OK deploy: conta vendedora de teste'
for args in 'MP_EXPECTED_LIVE_MODE=true' 'MP_EXPECTED_LIVE_MODE=sim MP_EXPECTED_COLLECTOR_ID=456'; do
  status=0; env PAYMENTS_ENABLED=true $args bash /source/deploy-ec2.sh > /dev/null 2>&1 || status=$?
  [[ $status == 2 ]]
done
for value in sim 1; do
  status=0; PAYMENTS_ENABLED=$value bash /source/deploy-ec2.sh > /dev/null 2>&1 || status=$?
  [[ $status == 2 ]]
done
status=0; PAYMENTS_ENABLED=true MP_EXPECTED_COLLECTOR_ID='1;x' bash /source/deploy-ec2.sh > /dev/null 2>&1 || status=$?
[[ $status == 2 ]]
# Valores do operador nao podem injetar linhas no api.env nem comandos: saida 2 antes de qualquer escrita.
before="$(sha256sum /etc/hospedja/api.env)"
nl=$'\n'
for args in "CORS_ORIGINS=https://a.example${nl}PAYMENTS_ENABLED=false" "CORS_ORIGINS=javascript:alert(1)" \
  "APP_PUBLIC_URL=http://44.201.28.10" "APP_PUBLIC_URL=https://a.example/x?y=1" "APP_PUBLIC_URL=https://a.example${nl}JWT_SECRET=x" \
  "SES_FROM_EMAIL=a@b.com${nl}PAYMENTS_ENABLED=false" "SES_FROM_EMAIL=a@b.com';id;'" "AWS_REGION=us-east-1;id"; do
  status=0; env "$args" bash /source/deploy-ec2.sh > /dev/null 2>&1 || status=$?
  [[ $status == 2 ]] || { echo "FALHA: valor aceito: $args" >&2; exit 1; }
done
[[ "$(sha256sum /etc/hospedja/api.env)" == "$before" ]]
echo 'OK deploy: valores do operador validados'
# Sem remetente o login por e-mail nao funcionaria: saida 2 antes de qualquer escrita.
status=0; env -u SES_FROM_EMAIL bash /source/deploy-ec2.sh > /dev/null 2>&1 || status=$?
[[ $status == 2 ]]
# Chave MFA fora do formato: aborta sem promover nem gravar o api.env.
CASE=success; STATE="$(mktemp -d)"; export CASE STATE
echo old > "$STATE/hospedja-api"
status=0; MFA_KEY_STUB=curta bash /source/deploy-ec2.sh > "$STATE/output" 2>&1 || status=$?
[[ $status != 0 && $(cat "$STATE/hospedja-api") == old ]]
[[ "$(sha256sum /etc/hospedja/api.env)" == "$before" ]]
if grep -q 'curta' "$STATE/output"; then echo "FALHA: verificacao negativa na linha $LINENO" >&2; exit 1; fi
echo 'OK deploy: login por e-mail exige remetente e chave valida'
echo 'OK: 12 cenarios, pagamento, login por e-mail, frontend, rollback e permissoes; nenhuma chamada AWS real.'
