#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
# Execute na EC2 com IAM role e checkout limpo de um commit revisado:
# sudo env AWS_REGION=us-east-1 CORS_ORIGINS=https://SEU_FRONTEND bash aws/deploy-ec2.sh
AWS_REGION="${AWS_REGION:-us-east-1}"
CORS_ORIGINS="${CORS_ORIGINS:-https://app.example.com}"
# Origem HTTPS do WebView Capacitor Android (frontend/config/mobile.ts).
if [[ ",$CORS_ORIGINS," != *",https://localhost,"* ]]; then
  CORS_ORIGINS="$CORS_ORIGINS,https://localhost"
fi
# Recuperação de senha (P2): desligada por padrão. Para ligar, informe também o remetente verificado no SES.
PASSWORD_RESET_ENABLED="${PASSWORD_RESET_ENABLED:-false}"
SES_FROM_EMAIL="${SES_FROM_EMAIL:-}"
APP_PUBLIC_URL="${APP_PUBLIC_URL:-https://44.201.28.10}"
if [[ "$PASSWORD_RESET_ENABLED" != true && "$PASSWORD_RESET_ENABLED" != false ]]; then
  echo 'PASSWORD_RESET_ENABLED deve ser true ou false.' >&2; exit 2
fi
if [[ -z "$SES_FROM_EMAIL" ]]; then
  echo 'Informe SES_FROM_EMAIL (identidade verificada no SES) para o login por e-mail.' >&2; exit 2
fi
# Valores do operador vao para o api.env (uma variavel por linha): so caracteres seguros.
if [[ ! "$AWS_REGION" =~ ^[a-z]{2}(-[a-z]+)+-[0-9]$ ]]; then
  echo 'AWS_REGION invalida.' >&2; exit 2
fi
if [[ ! "$CORS_ORIGINS" =~ ^https?://[A-Za-z0-9.:-]+(,https?://[A-Za-z0-9.:-]+)*$ ]]; then
  echo 'CORS_ORIGINS deve ser uma lista de origens http(s) separadas por virgula.' >&2; exit 2
fi
if [[ ! "$APP_PUBLIC_URL" =~ ^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?/?$ ]]; then
  echo 'APP_PUBLIC_URL deve ser uma origem HTTPS, sem caminho ou parametros.' >&2; exit 2
fi
if [[ -n "$SES_FROM_EMAIL" && ! "$SES_FROM_EMAIL" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]]; then
  echo 'SES_FROM_EMAIL invalido.' >&2; exit 2
fi
# Pagamento (Mercado Pago, modo de teste). Desligado por padrao; ligado, o token vem do SSM.
PAYMENTS_ENABLED="${PAYMENTS_ENABLED:-false}"
MP_EXPECTED_COLLECTOR_ID="${MP_EXPECTED_COLLECTOR_ID:-}"
# true = credenciais APP_USR da conta vendedora de teste (pagamentos com live_mode=true); exige o recebedor.
MP_EXPECTED_LIVE_MODE="${MP_EXPECTED_LIVE_MODE:-false}"
if [[ "$PAYMENTS_ENABLED" != true && "$PAYMENTS_ENABLED" != false ]]; then
  echo 'PAYMENTS_ENABLED deve ser true ou false.' >&2; exit 2
fi
if [[ -n "$MP_EXPECTED_COLLECTOR_ID" && ! "$MP_EXPECTED_COLLECTOR_ID" =~ ^[0-9]{1,20}$ ]]; then
  echo 'MP_EXPECTED_COLLECTOR_ID deve ser numerico.' >&2; exit 2
fi
if [[ "$MP_EXPECTED_LIVE_MODE" != true && "$MP_EXPECTED_LIVE_MODE" != false ]]; then
  echo 'MP_EXPECTED_LIVE_MODE deve ser true ou false.' >&2; exit 2
fi
if [[ "$MP_EXPECTED_LIVE_MODE" == true && -z "$MP_EXPECTED_COLLECTOR_ID" ]]; then
  echo 'MP_EXPECTED_LIVE_MODE=true exige MP_EXPECTED_COLLECTOR_ID (conta vendedora de teste).' >&2; exit 2
fi
# SAC com IA (DeepSeek). Desligado por padrao (responde pelo FAQ local); ligado, a chave vem do SSM.
SAC_AI_ENABLED="${SAC_AI_ENABLED:-false}"
DEEPSEEK_MODEL="${DEEPSEEK_MODEL:-deepseek-flash}"
if [[ "$SAC_AI_ENABLED" != true && "$SAC_AI_ENABLED" != false ]]; then
  echo 'SAC_AI_ENABLED deve ser true ou false.' >&2; exit 2
fi
if [[ ! "$DEEPSEEK_MODEL" =~ ^[A-Za-z0-9._-]{1,64}$ ]]; then
  echo 'DEEPSEEK_MODEL invalido.' >&2; exit 2
fi
# Fotos (P3): volume nomeado preservado entre deploys e rollbacks.
MEDIA_VOLUME="hospedja-media"
MEDIA_MOUNT="$MEDIA_VOLUME:/var/lib/hospedja/media"
SCOPE="/hospedja/prod"
ENV_FILE="/etc/hospedja/api.env"
APP="hospedja-api"
if (( EUID != 0 )); then
  echo 'Execute com sudo na EC2; o acesso AWS deve vir da IAM role da instancia.' >&2; exit 2
fi
for binary in aws docker git curl flock; do
  command -v "$binary" >/dev/null || { echo "Instale $binary antes do deploy." >&2; exit 2; }
done
exec 9>/var/lock/hospedja-deploy.lock
flock -n 9 || { echo 'Outro deploy esta em andamento.' >&2; exit 2; }
if [[ -n "$(git status --porcelain --untracked-files=normal)" ]]; then
  echo 'Checkout possui alteracoes locais. Publique/revise o commit antes do deploy.' >&2; exit 2
fi
REVISION="$(git rev-parse --verify HEAD)"
IMAGE="hospedja:$REVISION"
STAMP="$(date +%Y%m%d%H%M%S)-$$"
CANDIDATE="hospedja-check-$STAMP"
PREVIOUS="hospedja-api-previous-$STAMP"
ENV_TMP="$(mktemp)"
PROMOTING=0
OLD_EXISTS=0
OLD_RUNNING=false
REPLACEMENT_ATTEMPTED=0
rollback() {
  echo 'Restaurando o container anterior, quando existente.' >&2
  if (( REPLACEMENT_ATTEMPTED )); then docker rm -f "$APP" >/dev/null 2>&1 || true; fi
  if docker container inspect "$PREVIOUS" >/dev/null 2>&1; then
    docker rename "$PREVIOUS" "$APP" || return 1
  fi
  if (( OLD_EXISTS )) && [[ "$OLD_RUNNING" == true ]]; then docker start "$APP" >/dev/null; fi
}
cleanup() {
  local result=$?
  trap - EXIT
  rm -f "$ENV_TMP"
  docker rm -f "$CANDIDATE" >/dev/null 2>&1 || true
  if (( PROMOTING )); then rollback || echo 'Rollback falhou; intervencao do operador necessaria.' >&2; fi
  exit "$result"
}
trap cleanup EXIT
wait_ready() {
  local name=$1
  for ((attempt=1;attempt<=20;attempt++)); do
    if docker exec "$name" node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1; then
      docker exec "$name" node scripts/check-release-http.js http://127.0.0.1:3000
      return $?
    fi
    sleep 2
  done
  return 1
}
install -d -m 0700 /etc/hospedja
install -d -m 0755 /etc/hospedja/certs
curl --fail --silent --show-error --location \
  https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem \
  -o /etc/hospedja/certs/global-bundle.pem
chmod 0644 /etc/hospedja/certs/global-bundle.pem
printf '%s\n' \
  'NODE_ENV=production' 'PORT=3000' 'DB_PORT=3306' 'DB_NAME=hospedja' \
  'DB_SSL_CA_PATH=/etc/hospedja/certs/global-bundle.pem' \
  'JWT_EXPIRES_IN=1h' 'BCRYPT_ROUNDS=12' 'TRUST_PROXY_HOPS=1' \
  "CORS_ORIGINS=$CORS_ORIGINS" 'LOG_LEVEL=info' \
  'MEDIA_ROOT=/var/lib/hospedja/media' "AWS_REGION=$AWS_REGION" "APP_PUBLIC_URL=$APP_PUBLIC_URL" \
  "PASSWORD_RESET_ENABLED=$PASSWORD_RESET_ENABLED" 'MFA_MAIL_PROVIDER=ses' \
  "PAYMENTS_ENABLED=$PAYMENTS_ENABLED" "MP_EXPECTED_LIVE_MODE=$MP_EXPECTED_LIVE_MODE" > "$ENV_TMP"
# Explicito nos dois sentidos: sem a linha, o codigo assume DEEPSEEK_MOCK=true (so FAQ).
if [[ "$SAC_AI_ENABLED" == true ]]; then
  printf '%s\n' 'DEEPSEEK_MOCK=false' "DEEPSEEK_MODEL=$DEEPSEEK_MODEL" >> "$ENV_TMP"
else
  printf '%s\n' 'DEEPSEEK_MOCK=true' >> "$ENV_TMP"
fi
if [[ -n "$SES_FROM_EMAIL" ]]; then printf '%s\n' "SES_FROM_EMAIL=$SES_FROM_EMAIL" >> "$ENV_TMP"; fi
if [[ -n "$MP_EXPECTED_COLLECTOR_ID" ]]; then printf '%s\n' "MP_EXPECTED_COLLECTOR_ID=$MP_EXPECTED_COLLECTOR_ID" >> "$ENV_TMP"; fi
SECRET_KEYS=(DB_HOST DB_USER DB_PASSWORD JWT_SECRET MFA_ENCRYPTION_KEY)
if [[ "$PAYMENTS_ENABLED" == true ]]; then SECRET_KEYS+=(MP_ACCESS_TOKEN); fi
if [[ "$SAC_AI_ENABLED" == true ]]; then SECRET_KEYS+=(DEEPSEEK_API_KEY); fi
for KEY in "${SECRET_KEYS[@]}"; do
  VALUE="$(aws ssm get-parameter --name "$SCOPE/$KEY" --with-decryption \
    --region "$AWS_REGION" --query 'Parameter.Value' --output text)"
  if [[ -z "$VALUE" || "$VALUE" == *$'\n'* || "$VALUE" == *$'\r'* ]]; then
    echo "Parametro SSM vazio ou com quebra de linha: $KEY" >&2; exit 1
  fi
  if [[ "$KEY" == MFA_ENCRYPTION_KEY && ! "$VALUE" =~ ^[0-9a-fA-F]{64}$ ]]; then
    echo 'MFA_ENCRYPTION_KEY invalida no SSM.' >&2; exit 1
  fi
  if [[ "$KEY" == DEEPSEEK_API_KEY ]]; then
    # Chave recusada ou modelo inexistente fariam o SAC voltar ao FAQ em silencio: confere antes.
    # GET /models nao consome tokens; a chave vai pelo stdin, nunca na linha de comando.
    MODELS="$(printf 'Authorization: Bearer %s\n' "$VALUE" | curl --fail --silent --show-error \
      --max-time 15 -H @- https://api.deepseek.com/models)" || {
      echo 'DEEPSEEK_API_KEY recusada pela API do DeepSeek (ou API indisponivel).' >&2; exit 1; }
    if ! printf '%s' "$MODELS" | grep -Eq "\"id\"[[:space:]]*:[[:space:]]*\"$DEEPSEEK_MODEL\""; then
      echo "Modelo $DEEPSEEK_MODEL nao disponivel para esta chave do DeepSeek." >&2; exit 1
    fi
    unset MODELS
  fi
  printf '%s=%s\n' "$KEY" "$VALUE" >> "$ENV_TMP"
  unset VALUE
done
install -m 0600 "$ENV_TMP" "$ENV_FILE.new"
mv -f "$ENV_FILE.new" "$ENV_FILE"
docker build --pull --label "org.opencontainers.image.revision=$REVISION" -t "$IMAGE" .
# Nao altera schema com o usuario DML da aplicacao; interrompe antes de parar a API se faltar migracao.
docker run --rm --env-file "$ENV_FILE" \
  -v /etc/hospedja/certs:/etc/hospedja/certs:ro "$IMAGE" node scripts/preflight-deploy.js
docker run --name "$CANDIDATE" -d --env-file "$ENV_FILE" \
  -v /etc/hospedja/certs:/etc/hospedja/certs:ro "$IMAGE" >/dev/null
if ! wait_ready "$CANDIDATE"; then
  docker logs --tail 60 "$CANDIDATE" >&2; echo 'Candidato falhou; API atual preservada.' >&2; exit 1
fi
docker rm -f "$CANDIDATE" >/dev/null
if docker container inspect "$APP" >/dev/null 2>&1; then
  OLD_EXISTS=1
  OLD_RUNNING="$(docker inspect --format '{{.State.Running}}' "$APP")"
fi
PROMOTING=1
if (( OLD_EXISTS )); then
  docker stop --time 20 "$APP" >/dev/null
  docker rename "$APP" "$PREVIOUS"
fi
REPLACEMENT_ATTEMPTED=1
docker volume create "$MEDIA_VOLUME" >/dev/null
docker run --name "$APP" -d --restart unless-stopped \
  --env-file "$ENV_FILE" -v /etc/hospedja/certs:/etc/hospedja/certs:ro -v "$MEDIA_MOUNT" \
  -p 127.0.0.1:3000:3000 "$IMAGE" >/dev/null
if ! wait_ready "$APP"; then
  docker logs --tail 60 "$APP" >&2; echo 'Nova API falhou; acionando rollback.' >&2; exit 1
fi
PROMOTING=0
echo "Deploy local da EC2 validado. Revisao: $REVISION"
if (( OLD_EXISTS )); then echo "Container anterior preservado e parado: $PREVIOUS"; fi
# DNS, Nginx/HTTPS e verificacao publica sao etapas separadas; nao abra a porta 3000 no SG.
