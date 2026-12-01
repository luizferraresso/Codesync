'use strict';
const fs = require('node:fs');
const path = require('node:path');
(async () => {
  const base = 'https://44.201.28.10';
  const paths = ['/', '/health', '/api-docs/', '/openapi.json', '/api/v1/hoteis', '/api/v1/quartos', '/api/v1/guias', '/api/v1/usuarios/me', '/api/v1/admin/guias/pendentes', '/api/v1/hoteis?limit=101'];
  const results = [];
  for (const endpoint of paths) {
    const started = Date.now();
    try {
      const r = await fetch(base + endpoint, { signal: AbortSignal.timeout(10000), redirect: 'manual' });
      const body = await r.text();
      let parsed; try { parsed = JSON.parse(body); } catch {}
      const result = { endpoint, status: r.status, ms: Date.now() - started, contentType: r.headers.get('content-type'), location: r.headers.get('location') };
      if (endpoint === '/health') result.health = parsed;
      if (Array.isArray(parsed?.data)) result.count = parsed.data.length;
      if (parsed?.error) result.errorCode = parsed.error.code;
      if (endpoint === '/') result.hasFrontend = /<html|<script[^>]+src=.*assets/i.test(body);
      if (endpoint === '/openapi.json') result.guideRegistrationDocumented = Boolean(parsed?.paths?.['/auth/register/guide'] || Object.keys(parsed?.paths || {}).some(p => p.endsWith('/auth/register/guide')));
      results.push(result);
    } catch (e) { results.push({ endpoint, error: e.cause?.code || e.code || e.message, ms: Date.now() - started }); }
  }
  try {
    const r = await fetch('http://44.201.28.10/health', { signal: AbortSignal.timeout(10000), redirect: 'manual' });
    results.push({ endpoint: 'HTTP /health', status: r.status, location: r.headers.get('location') });
  } catch (e) { results.push({ endpoint: 'HTTP /health', error: e.cause?.code || e.message }); }
  const report = { checkedAt: new Date().toISOString(), base, tlsVerification: true, mode: 'GET only; no production data changes', results };
  fs.writeFileSync(path.join(__dirname, 'evidencias/aws-publico.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
})().catch(e => { console.error(e.message); process.exitCode = 1; });
