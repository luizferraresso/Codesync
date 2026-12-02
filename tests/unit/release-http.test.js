'use strict';
const http = require('node:http');
const checkRelease = require('../../scripts/check-release-http');
let server, base, missingRoot, badAsset, missingContract;
beforeAll(async () => {
  server = http.createServer((req, res) => {
    const json = body => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(body)); };
    if (req.url === '/health') return json({ status: 'ok' });
    if (req.url === '/') {
      if (missingRoot) { res.statusCode = 404; return json({ error: 'missing' }); }
      res.setHeader('content-type', 'text/html'); return res.end('<html><script src="/assets/app.js"></script></html>');
    }
    if (req.url === '/assets/app.js') { res.setHeader('content-type', badAsset ? 'text/html' : 'application/javascript'); return res.end('app'); }
    if (req.url === '/openapi.json') return json({ paths: missingContract ? {} : Object.fromEntries(['/api/v1/auth/register/guide',
      '/api/v1/admin/guias/pendentes', '/api/v1/solicitacoes-hospedagem', '/api/v1/minhas-hospedagens', '/api/v1/guias/me',
      '/api/v1/admin/cadastros', '/api/v1/guias/me/fotos', '/api/v1/auth/forgot-password'].map(path => [path, {}])) });
    if (req.url === '/api-docs/') return res.end('swagger');
    res.statusCode = 401; json({ error: 'requires auth' });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
beforeEach(() => { missingRoot = false; badAsset = false; missingContract = false; });
afterAll(() => new Promise(resolve => server.close(resolve)));
test('release exige frontend, assets, health e rotas novas', async () => {
  await expect(checkRelease(base)).resolves.toMatchObject({ frontend: true, assets: 1, guideRoutes: true, professionalRoutes: true });
});
test('release recusa backend que retorna 404 na página inicial', async () => {
  missingRoot = true;
  await expect(checkRelease(base)).rejects.toThrow('esperado 200, recebido 404');
});
test('release recusa fallback HTML no lugar do bundle', async () => {
  badAsset = true;
  await expect(checkRelease(base)).rejects.toThrow('Bundle não retornou JavaScript');
});
test('release recusa contrato antigo sem cadastro/aprovação de guias', async () => {
  missingContract = true;
  await expect(checkRelease(base)).rejects.toThrow('Contrato ausente');
});
