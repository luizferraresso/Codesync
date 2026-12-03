'use strict';
require('dotenv').config();
const { z } = require('zod');
// Hosts de banco que só existem localmente: a máquina do desenvolvedor ou o serviço `db` do Compose.
const LOCAL_DB_HOSTS = ['127.0.0.1', 'localhost', 'db'];

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DB_HOST: z.string().min(1).default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().default(3306),
  DB_NAME: z.string().min(1).default('hospedja'),
  DB_SSL_CA_PATH: z.string().optional().default(''),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().default('1h'),
  MFA_ENABLED: z.enum(['true', 'false']).default('true').transform(value => value === 'true'),
  MFA_MAIL_PROVIDER: z.enum(['ses', 'mailpit']).default('ses'),
  // Mailpit só existe em ambiente local: na máquina ou no serviço `mailpit` do Compose do plano B.
  MFA_MAILPIT_URL: z.enum(['http://127.0.0.1:8025', 'http://mailpit:8025']).default('http://127.0.0.1:8025'),
  MFA_ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/).optional(),
  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  LOG_LEVEL: z.string().default('info'),
  LOG_FILE: z.string().optional().default(''),
  // Áreas profissionais: fotos em volume persistente e recuperação de senha via Amazon SES.
  MEDIA_ROOT: z.string().min(1).default('/var/lib/hospedja/media'),
  PASSWORD_RESET_ENABLED: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
  SES_FROM_EMAIL: z.string().email().optional(),
  AWS_REGION: z.string().min(1).default('us-east-1'),
  APP_PUBLIC_URL: z.string().url().refine(value => value.startsWith('https://'), 'APP_PUBLIC_URL exige HTTPS')
    .default('https://44.201.28.10'),
  // Pagamento (Checkout Pro do Mercado Pago). Desligado por padrão: sem token nada é exigido.
  PAYMENTS_ENABLED: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
  MP_ACCESS_TOKEN: z.string().optional(),
  // Ambiente esperado dos pagamentos. false = credenciais de teste (TEST-). true = credenciais APP_USR da conta
  // vendedora DE TESTE: o Mercado Pago marca esses pagamentos como live_mode=true, então o recebedor passa a ser obrigatório.
  MP_EXPECTED_LIVE_MODE: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
  MP_EXPECTED_COLLECTOR_ID: z.preprocess(value => value === '' ? undefined : value, z.string().regex(/^\d{1,20}$/).optional()),
  MP_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(10000),
  // SAC: credencial somente no servidor; FAQ por padrão.
  DEEPSEEK_MOCK: z.enum(['true', 'false']).default('true'),
  DEEPSEEK_API_KEY: z.string().optional().default(''),
  DEEPSEEK_BASE_URL: z.string().url().default('https://api.deepseek.com'),
  DEEPSEEK_MODEL: z.string().min(1).default('deepseek-flash'),
  DEEPSEEK_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(30000)
}).superRefine((value, ctx) => {
  // Sem MFA a API só escuta em 127.0.0.1: o banco também precisa ser o da própria máquina (o serviço `db` do Compose não vale aqui).
  if (!value.MFA_ENABLED && (value.NODE_ENV !== 'development' || !['127.0.0.1', 'localhost'].includes(value.DB_HOST)))
    ctx.addIssue({ code: 'custom', path: ['MFA_ENABLED'], message: 'Desativar MFA apenas em desenvolvimento com banco local' });
  if (value.MFA_MAIL_PROVIDER === 'mailpit' && (value.NODE_ENV !== 'development' || !LOCAL_DB_HOSTS.includes(value.DB_HOST)))
    ctx.addIssue({ code: 'custom', path: ['MFA_MAIL_PROVIDER'], message: 'Mailpit apenas em desenvolvimento local' });
  if (value.PASSWORD_RESET_ENABLED && !value.SES_FROM_EMAIL)
    ctx.addIssue({ code: 'custom', path: ['SES_FROM_EMAIL'], message: 'Obrigatorio com PASSWORD_RESET_ENABLED=true' });
  if (value.PAYMENTS_ENABLED && !/^[A-Za-z0-9_-]{20,300}$/.test(value.MP_ACCESS_TOKEN || ''))
    ctx.addIssue({ code: 'custom', path: ['MP_ACCESS_TOKEN'], message: 'Obrigatorio com PAYMENTS_ENABLED=true' });
  // Com live_mode=true, só o recebedor configurado impede que um pagamento de outra conta confirme a reserva.
  if (value.PAYMENTS_ENABLED && value.MP_EXPECTED_LIVE_MODE && !value.MP_EXPECTED_COLLECTOR_ID)
    ctx.addIssue({ code: 'custom', path: ['MP_EXPECTED_COLLECTOR_ID'], message: 'Obrigatorio com MP_EXPECTED_LIVE_MODE=true' });
});
const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const names = parsed.error.issues.map(issue => issue.path.join('.')).join(', ');
  throw new Error(`Variaveis de ambiente invalidas: ${names}. Consulte .env.example.`);
}
module.exports = parsed.data;
module.exports.LOCAL_DB_HOSTS = LOCAL_DB_HOSTS;
