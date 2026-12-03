'use strict';
// Mailpit só pode receber o código em ambiente local; produção usa o SES.
jest.mock('../../src/config/env', () => ({ ...jest.requireActual('../../src/config/env') }));
const env = require('../../src/config/env');
const service = require('../../src/services/mfa-mail.service');

const saved = { ...env };
beforeEach(() => { global.fetch = jest.fn(async () => ({ ok: true })); });
afterEach(() => { Object.assign(env, saved); delete global.fetch; });

test.each([
  ['127.0.0.1', 'http://127.0.0.1:8025'],
  ['db', 'http://mailpit:8025'],
])('mailpit local (banco %s) recebe o código em %s', async (host, url) => {
  Object.assign(env, { MFA_MAIL_PROVIDER: 'mailpit', NODE_ENV: 'development', DB_HOST: host, MFA_MAILPIT_URL: url });
  await service.sendCode('cliente@example.com', '123456');
  expect(global.fetch).toHaveBeenCalledWith(`${url}/api/v1/send`, expect.objectContaining({ method: 'POST', redirect: 'error' }));
  expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toMatchObject({ To: [{ Email: 'cliente@example.com' }] });
});

test.each([
  ['production', 'db'],
  ['development', 'hospedja.abc123.us-east-1.rds.amazonaws.com'],
])('mailpit é recusado com NODE_ENV=%s e banco %s', async (nodeEnv, host) => {
  Object.assign(env, { MFA_MAIL_PROVIDER: 'mailpit', NODE_ENV: nodeEnv, DB_HOST: host });
  await expect(service.sendCode('cliente@example.com', '123456')).rejects.toThrow('Mailpit permitido somente em desenvolvimento local');
  expect(global.fetch).not.toHaveBeenCalled();
});

test('falha do mailpit não é silenciosa', async () => {
  Object.assign(env, { MFA_MAIL_PROVIDER: 'mailpit', NODE_ENV: 'development', DB_HOST: 'localhost', MFA_MAILPIT_URL: 'http://127.0.0.1:8025' });
  global.fetch.mockResolvedValue({ ok: false });
  await expect(service.sendCode('cliente@example.com', '123456')).rejects.toThrow('Falha no envio local');
});
