'use strict';
// Somente GETs. Confirma frontend compilado e contratos novos antes da promoção.
async function checkRelease(baseUrl) {
  const base = new URL(baseUrl);
  async function get(path, expected = 200) {
    const url = new URL(path, base);
    if (url.origin !== base.origin) throw new Error('Asset fora da origem da aplicação');
    const response = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: 'manual' });
    if (response.status !== expected) throw new Error(`${url.pathname}: esperado ${expected}, recebido ${response.status}`);
    return response;
  }
  const health = await (await get('/health')).json();
  if (health.status !== 'ok') throw new Error('Health não confirmou o banco');
  const response = await get('/');
  if (!response.headers.get('content-type')?.includes('text/html')) throw new Error('Frontend não retornou HTML');
  const html = await response.text();
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(m => m[1]);
  if (!scripts.length) throw new Error('Frontend sem bundle JavaScript');
  for (const asset of scripts) {
    const assetResponse = await get(asset);
    if (!/javascript/.test(assetResponse.headers.get('content-type') || '')) throw new Error('Bundle não retornou JavaScript');
  }
  await get('/api-docs/');
  const spec = await (await get('/openapi.json')).json();
  for (const endpoint of ['/api/v1/auth/register/guide', '/api/v1/admin/guias/pendentes',
    '/api/v1/solicitacoes-hospedagem', '/api/v1/minhas-hospedagens', '/api/v1/guias/me',
    '/api/v1/admin/cadastros', '/api/v1/guias/me/fotos', '/api/v1/auth/forgot-password']) {
    if (!spec.paths?.[endpoint]) throw new Error(`Contrato ausente: ${endpoint}`);
  }
  await get('/api/v1/admin/guias/pendentes', 401);
  await get('/api/v1/usuarios/me', 401);
  // Áreas profissionais montadas e protegidas (404 aqui indicaria rotas ausentes na imagem).
  for (const path of ['/api/v1/minhas-hospedagens', '/api/v1/solicitacoes-hospedagem', '/api/v1/admin/cadastros', '/api/v1/guias/me'])
    await get(path, 401);
  return { base: base.origin, frontend: true, assets: scripts.length, databaseHealth: true, guideRoutes: true, professionalRoutes: true };
}
module.exports = checkRelease;
if (require.main === module) {
  checkRelease(process.argv[2] || 'http://127.0.0.1:3000')
    .then(result => console.log('Release HTTP OK:', JSON.stringify(result)))
    .catch(error => { console.error('Release HTTP falhou:', error.message); process.exitCode = 1; });
}
