'use strict';
const env=require('../src/config/env');
if(env.NODE_ENV!=='development'||!['127.0.0.1','localhost'].includes(env.DB_HOST)||env.DB_PORT!==3309||env.DB_NAME!=='hospedja'){
  console.error('Operacao permitida apenas no MySQL local hospedja, porta 3309.');process.exit(1);
}
const pool=require('../src/config/database');
async function run(){
  if(process.argv[2]!=='migrate')throw new Error('Use migrate. Cadastro manual nao e mais necessario.');
  await require('../database/migrations/008_email_mfa')(pool);
  console.log('Tabela local tb_usuario_mfa_email pronta.');
}
run().catch(error=>{console.error('Falha:',error.code||error.message);process.exitCode=1;}).finally(()=>pool.end());
