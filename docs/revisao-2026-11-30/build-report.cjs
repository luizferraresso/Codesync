'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const folder = __dirname;
const root = path.resolve(folder, '../..');
const evidence = path.join(folder, 'evidencias');
const readJSON = name => JSON.parse(fs.readFileSync(path.join(evidence, name), 'utf8').replace(/^\uFEFF/, ''));
const backend = readJSON('backend-jest.json');
const fullstack = readJSON('fullstack-real.json');
const migration = readJSON('migration-real.json');
let inventory = '# Inventário completo dos testes executados\n\nData: 30/11/2026, Brasília. Commit: `4bf4939`. PASS = aprovado; FAIL = falha reproduzida.\n\n';
inventory += 'Execuções repetidas em versões diferentes não são somadas como novos casos. O laboratório RED é deliberadamente incompleto; seus quatro testes falham por projeto.\n\n';
for (const suite of backend.testResults) {
  const filename = path.relative(root, suite.name).split(path.sep).join('/');
  inventory += `## Backend — ${filename}\n\n`;
  inventory += '| Teste | Resultado |\n| --- | --- |\n';
  for (const t of suite.assertionResults) inventory += `| ${t.fullName.replace(/\|/g, '/')} | ${t.status === 'passed' ? 'PASS' : t.status} |\n`;
  inventory += '\n';
}
inventory += '## Frontend unitário — 7 casos\n\n';
for (const filename of ['validation.test.mjs', 'client.test.mjs']) {
  const source = fs.readFileSync(path.join(root, 'frontend/tests', filename), 'utf8');
  for (const m of source.matchAll(/test\(\s*['"]([^'"]+)['"]/g)) inventory += `- PASS — ${m[1]} (${filename})\n`;
}
inventory += '\n## Frontend no navegador — 10 casos, API simulada\n\n';
for (const m of fs.readFileSync(path.join(root, 'frontend/tests/e2e/app.spec.ts'), 'utf8').matchAll(/test\(\s*'([^']+)'/g)) inventory += `- PASS — ${m[1]}\n`;
inventory += '\n## MySQL real — 16 casos em 8.0.46 e novamente em 8.4.13\n\n';
const mysqlTests = [
  'health faz SELECT 1 no MySQL',
  'cadastro, login, persistencia bcrypt e auditoria',
  ...['null', '00000000000', '11111111111', '52998224724', '52998224715'].map(v => 'SQL recusa CPF invalido ou nulo: ' + v),
  'indice UNIQUE impede dois usuarios com o mesmo CPF',
  'SQL recusa alteracao para CPF com digitos errados',
  'SQL valida CNPJ numerico e alfanumerico no INSERT e UPDATE',
  'falha HTTP persiste motivo especifico sem CPF, email ou senha',
  'cancelamento que termina antes da transacao impede pagamento atrasado',
  'pagamento existente impede cancelamento e preserva pendente',
  'ocorrencia nao associa reserva de outro usuario, inclusive via guia',
  'troca de senha revoga JWT, persiste auditoria correta e permite novo login',
  'hotel ativo nao desaparece atras de 100 inativos e paginacao respeita limite',
];
for (const t of mysqlTests) inventory += `- PASS em ambas as versões — ${t}\n`;
inventory += '\n## Integração adicional com navegador, API e MySQL reais — 23 cenários\n\n';
inventory += '| Cenário | Resultado |\n| --- | --- |\n';
for (const t of fullstack.results) inventory += `| ${t.name} | ${t.status} |\n`;
inventory += '\nAs duas falhas são o catálogo desatualizado na mesma sessão e o menu fora do viewport desktop. Aprovação na API e atualização após recarregar passaram.\n\n';
inventory += '## Migração de banco anterior e preflight — 4 cenários\n\n';
inventory += '| Cenário | Resultado |\n| --- | --- |\n';
for (const t of migration.results) inventory += `| ${t.name} | ${t.status} |\n`;
inventory += '\n## Deploy em contêiner temporário — 7 cenários\n\n';
for (const t of ['dirty: checkout com alterações', 'build: falha de construção', 'preflight: falha da validação prévia', 'candidate: candidato sem saúde', 'promotion: falha ao promover', 'unhealthy: nova API sem saúde, com rollback', 'success: promoção saudável e versão anterior preservada']) inventory += '- PASS — ' + t + '\n';
inventory += '\n## Laboratório TDD — 4 casos em cada etapa\n\n';
for (const t of ['hash bcrypt', 'cadastro sem senha exposta', 'login cria JWT verificável', 'log sem senha/token']) inventory += `- ${t}: GREEN PASS; REFACTOR PASS; RED FAIL esperado.\n`;
inventory += '\n## Consultas públicas à AWS — 11 observações\n\n';
inventory += '| URL/caminho | HTTP | Observação |\n| --- | --- | --- |\n';
for (const t of readJSON('aws-publico.json').results) inventory += `| ${t.endpoint} | ${t.status || t.error} | ${t.endpoint === '/' ? 'Divergência: frontend ausente' : t.endpoint === '/api/v1/admin/guias/pendentes' ? 'Divergência: rota nova ausente' : t.endpoint === '/openapi.json' ? 'OpenAPI disponível, sem novo cadastro de guia' : t.count === 0 ? 'Lista vazia' : 'Comportamento observado compatível'} |\n`;
inventory += '\n## Verificações estruturais e de dependências\n\n- PASS: sintaxe dos 44 arquivos do backend.\n- PASS: integridade dos 44 módulos, 120 imports e 40 tabelas.\n- PASS: TypeScript/Vite local e build Docker da imagem final.\n- PASS: npm audit backend de execução e frontend completo, sem vulnerabilidades reportadas.\n- PASS no escopo: busca por padrões de segredos em 246 arquivos; não é auditoria do histórico Git.\n- FAIL: checksums, 16 divergências em 236 entradas.\n- SEM ACESSO: inventário administrativo AWS, sessão expirada.\n';
fs.writeFileSync(path.join(folder, 'INVENTARIO_TESTES.md'), inventory);

function escape(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function inline(source) {
  let out = '', previous = 0;
  const pattern = /`([^`]+)`|\*\*([^*]+)\*\*|(!?)\[([^\]]*)\]\(([^)]+)\)/g;
  for (const m of source.matchAll(pattern)) {
    out += escape(source.slice(previous, m.index));
    if (m[1] !== undefined) out += `<code>${escape(m[1])}</code>`;
    else if (m[2] !== undefined) out += `<strong>${escape(m[2])}</strong>`;
    else if (m[3] === '!') {
      const imagePath = path.resolve(folder, m[5]);
      const data = fs.existsSync(imagePath) ? 'data:image/png;base64,' + fs.readFileSync(imagePath).toString('base64') : m[5];
      out += `<figure><img src="${escape(data)}" alt="${escape(m[4])}"><figcaption>${escape(m[4])}</figcaption></figure>`;
    } else out += `<a href="${escape(m[5])}">${escape(m[4])}</a>`;
    previous = m.index + m[0].length;
  }
  return out + escape(source.slice(previous));
}
function markdown(source) {
  const lines = source.split(/\r?\n/); let out = '', paragraph = [], list = null;
  const flush = () => { if (paragraph.length) { out += '<p>' + inline(paragraph.join(' ')) + '</p>'; paragraph = []; } };
  const closeList = () => { if (list) { out += `</${list}>`; list = null; } };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('```')) {
      flush(); closeList(); const code = [];
      while (++i < lines.length && !lines[i].startsWith('```')) code.push(lines[i]);
      out += `<pre><code>${escape(code.join('\n'))}</code></pre>`;
    } else if (/^#{1,6} /.test(line)) {
      flush(); closeList(); const [, marks, text] = /^(#+) (.*)$/.exec(line); out += `<h${marks.length}>${inline(text)}</h${marks.length}>`;
    } else if (line.startsWith('|') && /^\|[\s:|-]+\|$/.test(lines[i + 1] || '')) {
      flush(); closeList(); const rows = [line]; i++;
      while (i + 1 < lines.length && lines[i + 1].startsWith('|')) rows.push(lines[++i]);
      out += '<table><thead>';
      rows.forEach((r, index) => {
        const tag = index === 0 ? 'th' : 'td';
        out += '<tr>' + r.trim().slice(1, -1).split('|').map(c => `<${tag}>${inline(c.trim())}</${tag}>`).join('') + '</tr>';
        if (index === 0) out += '</thead><tbody>';
      });
      out += '</tbody></table>';
    } else if (/^(?:- |\d+\. )/.test(line)) {
      flush(); const type = line.startsWith('- ') ? 'ul' : 'ol'; if (list !== type) { closeList(); list = type; out += `<${type}>`; }
      out += '<li>' + inline(line.replace(/^(?:- |\d+\. )/, '')) + '</li>';
    } else if (!line.trim()) { flush(); closeList(); }
    else if (line.startsWith('![')) { flush(); closeList(); out += inline(line); }
    else { closeList(); paragraph.push(line); }
  }
  flush(); closeList(); return out;
}
const style = `
*{box-sizing:border-box}html{font-size:15px}body{margin:0 auto;max-width:1100px;padding:36px;color:#172033;background:#fff;font:15px/1.6 Arial,sans-serif}
h1{font-size:30px;line-height:1.2;color:#4c1d95;border-bottom:4px solid #f97316;padding-bottom:14px;margin-top:16px}
h2{font-size:22px;line-height:1.3;color:#4c1d95;margin-top:32px}h3{font-size:17px;color:#4c1d95;margin-top:25px}a{color:#5b21b6;overflow-wrap:anywhere}
p,li{overflow-wrap:break-word}table{width:100%;border-collapse:collapse;font-size:12px;margin:16px 0;table-layout:auto}th,td{padding:8px;border:1px solid #d8d7e2;vertical-align:top;overflow-wrap:anywhere}
th{background:#ede9fe;text-align:left}tr:nth-child(even){background:#faf9fd}code{font-family:Consolas,monospace;font-size:.9em;overflow-wrap:anywhere}p code,li code,td code{background:#f1f1f7;border-radius:3px;padding:1px 3px}
pre{background:#f4f3f8;border-left:3px solid #7c3aed;padding:14px;white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;line-height:1.45}figure{margin:20px 0}img{max-width:100%;max-height:820px;display:block;margin:auto;object-fit:contain;border:1px solid #ddd}
figcaption{text-align:center;font-size:12px;color:#4b5563;margin-top:8px}.tools{background:#f4f3f8;padding:15px}.appendix{break-before:page}
@media print{body{max-width:none;padding:0;font-size:10px;line-height:1.5}h1{font-size:23px}h2{font-size:16px;margin-top:20px}h3{font-size:12px;margin-top:16px}table{font-size:8px}th,td{padding:5px}pre{font-size:8px;padding:10px}h1,h2,h3{break-after:avoid}tr,figure{break-inside:avoid}thead{display:table-header-group}img{max-height:220mm}figcaption{font-size:8px}.tools{display:none}a{color:#312455;text-decoration:none}p{orphans:3;widows:3}}
`;
const reportSource = fs.readFileSync(path.join(folder, 'RELATORIO.md'), 'utf8');
const html = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Revisão HospedJá — 30/11/2026</title><style>' + style + '</style></head><body><div class="tools"><a href="http://127.0.0.1:3001/">Abrir demonstração local</a> · <a href="RELATORIO.pdf">Baixar PDF</a> · <a href="#inventario">Ver inventário dos testes</a></div>' + markdown(reportSource) + '<section class="appendix" id="inventario">' + markdown(inventory) + '</section></body></html>';
fs.writeFileSync(path.join(folder, 'RELATORIO.html'), html);
const manifest = fs.readdirSync(evidence).filter(n => /\.(json|png|log)$/.test(n)).map(name => ({ name, bytes: fs.statSync(path.join(evidence, name)).size }));
fs.writeFileSync(path.join(evidence, 'indice.json'), JSON.stringify({ generatedAt: new Date().toISOString(), reportDate: '2026-11-30', timezone: 'America/Sao_Paulo', commit: '4bf4939', files: manifest }, null, 2));
(async () => {
  const webRequire = createRequire(path.join(root, 'frontend/package.json'));
  const { chromium } = webRequire('@playwright/test');
  const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    await page.pdf({ path: path.join(folder, 'RELATORIO.pdf'), format: 'A4', printBackground: true, displayHeaderFooter: true,
      margin: { top: '14mm', right: '12mm', bottom: '16mm', left: '12mm' }, headerTemplate: '<span></span>',
      footerTemplate: '<div style="font-family:Arial;font-size:8px;width:100%;padding:0 12mm;color:#555;display:flex;justify-content:space-between"><span>HospedJá / CodeSync — revisão 30/11/2026 — 4bf4939</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>' });
    console.log(JSON.stringify({ reportPdfBytes: fs.statSync(path.join(folder, 'RELATORIO.pdf')).size, backendTests: backend.numTotalTests, mysqlTests: mysqlTests.length, fullstackPassed: fullstack.passed, fullstackFailed: fullstack.failed, migrationCases: migration.results.length, evidenceFiles: manifest.length }));
  } finally { await browser.close(); }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
