'use strict';
// Primeira conta ADMIN criada SOMENTE por operador com acesso ao container.
// Nao e uma rota HTTP, nao armazena senhas padrao no repositorio.
const readline = require('readline');
const pool = require('../config/database');
const users = require('../repositories/user.repository');
const { password } = require('../validators/schemas');

function ask(question, hidden = false) {
  return new Promise((resolve, reject) => {
    const rl = readline.createInterface({ input:process.stdin, output:process.stdout, terminal:true });
    if (hidden) {
      rl.stdoutMuted = true;
      rl._writeToOutput = function (string) {
        if (this.stdoutMuted) {
          // Não ecoar caracteres de senha; pergunta foi escrita antes.
          if (string.includes('\n')) this.output.write('\n');
        } else this.output.write(string);
      };
      process.stdout.write(question);
      rl.question('', answer => {rl.close();resolve(answer);});
    } else {
      rl.question(question, answer => {rl.close();resolve(answer);});
    }
    rl.on('SIGINT', () => {rl.close();reject(new Error('Operacao cancelada'));});
  });
}
(async () => {
  if (!process.stdin.isTTY) throw new Error('Execute interativamente: docker exec -it hospedja-api node src/cli/bootstrap-admin.js');
  const email = (await ask('E-mail do administrador: ')).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 190)
    throw new Error('Email invalido');
  if (await users.byEmail(email)) throw new Error('Este email ja existe; nao alterar perfil implicitamente');
  const nome = (await ask('Nome do administrador: ')).trim();
  if (!nome || nome.length > 120) throw new Error('Nome invalido');
  const parsedCpf = require('../validators/schemas').cpf.safeParse(await ask('CPF do administrador: '));
  if (!parsedCpf.success) throw new Error('CPF invalido');
  const cpf = parsedCpf.data;
  if (await users.byCpf(cpf)) throw new Error('CPF ja cadastrado');
  const senha = await ask('Senha forte inicial (oculta): ',true);
  if (!password.safeParse(senha).success) throw new Error('Senha deve conter pelo menos 10 caracteres e no maximo 72 bytes UTF-8');
  const profile=await require('../audit/context').run({origin:'OPERADOR'},()=>
    require('../services/auth.service').register({nome,email,cpf,senha},'ADMIN'));
  const id=profile.id_usuario;
  process.stdout.write(`Conta administrativa criada com id ${id}. Altere a senha apos o primeiro login.\n`);
})().catch(e=>{
  process.stderr.write('Bootstrap abortado. Verifique os dados e a disponibilidade da auditoria.\n');
  process.exitCode=1;
}).finally(async()=>{await pool.end();});
