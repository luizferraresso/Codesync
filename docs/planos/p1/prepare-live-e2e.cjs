'use strict';
// Cria contas FICTÍCIAS somente no banco da homologação local (compose.professional-hml.yaml).
// Uso: docker compose --env-file .env.p0-hml -f compose.professional-hml.yaml exec -T api node - < docs/planos/p1/prepare-live-e2e.cjs
// A saída JSON (sem senhas reais) é gravada pelo chamador em frontend/test-results/professional-live.json.
if (process.env.DB_HOST !== 'db' || process.env.DB_USER !== 'hospedja_hml') throw Error('Somente na homologação local isolada');
const { randomUUID } = require('node:crypto');
const pool = require('/app/src/config/database');
const security = require('/app/src/utils/security');
function cpf() {
  const digits = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));
  for (let length = 9; length <= 10; length++) {
    const sum = digits.reduce((total, digit, index) => total + digit * (length + 1 - index), 0);
    const check = (sum * 10) % 11; digits.push(check === 10 ? 0 : check);
  }
  return digits.join('');
}
(async () => {
  const nonce = Date.now().toString(36) + randomUUID().slice(0, 4);
  const password = 'HomologacaoLocal#2026';
  const hash = await security.hashPassword(password);
  const out = { nonce, password };
  for (const [key, role] of [['adminEmail', 'ADMIN'], ['clientEmail', 'CLIENTE']]) {
    const email = `${role.toLowerCase()}-${nonce}@example.test`;
    await pool.execute('INSERT INTO tb_usuario(nome,email,cpf,senha_hash,tipo_usuario,status) VALUES (?,?,?,?,?,?)',
      ['Homologação ' + role, email, cpf(), hash, role, 'ATIVO']);
    out[key] = email;
  }
  process.stdout.write(JSON.stringify(out));
})().catch(error => { console.error(error.code || error.message); process.exitCode = 1; }).finally(() => pool.end());
