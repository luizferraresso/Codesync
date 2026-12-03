'use strict';
const env = require('../config/env');
async function sendCode(to, code) {
  const subject = 'HospedJá — código de acesso';
  const text = `Seu código de acesso ao HospedJá é: ${code}\n\nEle expira em 5 minutos e só pode ser usado uma vez. Não compartilhe este código. Se você não solicitou o acesso, ignore esta mensagem.`;
  if (env.MFA_MAIL_PROVIDER === 'mailpit') {
    if (env.NODE_ENV !== 'development' || !['127.0.0.1', 'localhost'].includes(env.DB_HOST)) throw new Error('Mailpit permitido somente em desenvolvimento local');
    const response = await fetch('http://127.0.0.1:8025/api/v1/send', {
      method: 'POST', headers: {'Content-Type':'application/json'}, redirect:'error', signal:AbortSignal.timeout(8000),
      body: JSON.stringify({From:{Email:'hospedja@example.com',Name:'HospedJá'},To:[{Email:to}],Subject:subject,Text:text})
    });
    if (!response.ok) throw new Error('Falha no envio local');
    return;
  }
  if (!env.SES_FROM_EMAIL) throw new Error('Remetente SES não configurado');
  const {SESClient,SendEmailCommand} = require('@aws-sdk/client-ses');
  const client = new SESClient({region:env.AWS_REGION,maxAttempts:1});
  try {
    await client.send(new SendEmailCommand({Source:env.SES_FROM_EMAIL,Destination:{ToAddresses:[to]},Message:{Subject:{Charset:'UTF-8',Data:subject},Body:{Text:{Charset:'UTF-8',Data:text}}}}),{abortSignal:AbortSignal.timeout(8000)});
  } finally { client.destroy(); }
}
module.exports={sendCode};
