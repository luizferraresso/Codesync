'use strict';
// Gera credenciais exclusivas LOCAIS, sem ler .env ou arquivos da AWS.
const fs = require('node:fs');
const path = require('node:path');
const {randomBytes} = require('node:crypto');
const filename = path.resolve(__dirname, '../.env.p0-hml');
const random = () => randomBytes(32).toString('hex');
if (fs.existsSync(filename)) {
  // Arquivos criados antes do login com código não tinham a chave local do MFA: acrescenta sem tocar no resto.
  if (!/^P0_HML_MFA_KEY=/m.test(fs.readFileSync(filename, 'utf8'))) {
    fs.appendFileSync(filename, `P0_HML_MFA_KEY=${random()}\n`);
    console.log('Chave local do MFA acrescentada ao .env.p0-hml; segredos nao exibidos.');
  } else console.log('Configuracao local .env.p0-hml existente; nenhum valor sobrescrito ou exibido.');
} else {
  const body = '# Somente homologacao local P0. Nao versionar nem reutilizar na AWS.\n' +
    `P0_HML_ROOT_PASSWORD=${random()}\nP0_HML_DB_PASSWORD=${random()}\nP0_HML_JWT_SECRET=${random()}\nP0_HML_MFA_KEY=${random()}\n`;
  fs.writeFileSync(filename, body, {flag:'wx',mode:0o600});
  console.log('Configuracao local .env.p0-hml criada; segredos nao exibidos.');
}
