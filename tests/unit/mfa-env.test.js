jest.mock('dotenv', () => ({ config: jest.fn() }));

const originalEnv = process.env;
beforeEach(() => {
  process.env = { ...originalEnv, NODE_ENV: 'development', DB_HOST: '127.0.0.1', MFA_MAIL_PROVIDER: 'ses' };
  delete process.env.MFA_ENABLED;
});
afterEach(() => { process.env = originalEnv; });

function config() {
  let env;
  jest.isolateModules(() => { env = require('../../src/config/env'); });
  return env;
}

test('MFA permanece obrigatorio por padrao', () => {
  expect(config().MFA_ENABLED).toBe(true);
  Object.assign(process.env, { NODE_ENV: 'production', DB_HOST: 'banco.example.rds.amazonaws.com' });
  expect(config().MFA_ENABLED).toBe(true);
});

test.each(['127.0.0.1', 'localhost'])('permite login sem MFA em desenvolvimento com banco %s', host => {
  process.env.MFA_ENABLED = 'false';
  process.env.DB_HOST = host;
  expect(config().MFA_ENABLED).toBe(false);
});

test.each([
  ['production', '127.0.0.1'],
  ['test', '127.0.0.1'],
  ['development', 'banco.example.rds.amazonaws.com'],
  ['development', 'db']
])('bloqueia MFA desativado em %s com banco %s', (mode, host) => {
  Object.assign(process.env, { MFA_ENABLED: 'false', NODE_ENV: mode, DB_HOST: host });
  expect(config).toThrow('MFA_ENABLED');
});

test('recusa valor ambiguo da opcao MFA_ENABLED', () => {
  process.env.MFA_ENABLED = '0';
  expect(config).toThrow('MFA_ENABLED');
});
