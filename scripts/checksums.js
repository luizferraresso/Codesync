'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {isUtf8}=require('node:buffer');
const root=path.resolve(__dirname,'..');
const manifest=path.join(root,'SHA256SUMS.txt');
const excluded=new Set(['.git','node_modules','coverage','logs','.npm-cache','.aws','.codex','.agents','dist','test-results','playwright-report','__pycache__']);
const examples=new Set(['.env.example','.env.compose.example','.env.integration.example']);
const binary=new Set(['.png','.jpg','.jpeg','.gif','.pdf','.docx','.zip']);
function digest(file) {
  let content=fs.readFileSync(path.join(root,file));
  if(!binary.has(path.extname(file).toLowerCase()) && isUtf8(content))
    content=Buffer.from(content.toString('utf8').replace(/\r\n/g,'\n'));
  return createHash('sha256').update(content).digest('hex');
}
function walk(dir) {
  // Evidências de execuções são mutáveis; os relatórios e fontes continuam no manifesto.
  const relative=path.relative(root,dir).split(path.sep).join('/');
  if(/^docs\/(?:revisao|correcoes)-[^/]+\/evidencias(?:\/|$)/.test(relative)) return [];
  if(/^docs\/auditoria\/evidencias(?:\/|$)/.test(relative)) return [];
  if(/^docs\/mobile\/evidencias(?:\/|$)/.test(relative)) return [];
  if(/^frontend\/android\/(?:\.gradle|\.idea|build|app\/build|capacitor-cordova-android-plugins|app\/src\/main\/assets\/public)(?:\/|$)/.test(relative)) return [];
  return fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
    if(excluded.has(entry.name) || entry.isSymbolicLink()) return [];
    const full=path.join(dir,entry.name);
    // ZIP original do Figma é uma entrada local; o fonte integrado fica em frontend/.
    if(dir===root && entry.name==='figma') return [];
    if(entry.isDirectory()) return walk(full);
    if(entry.name==='SHA256SUMS.txt' || entry.name.endsWith('.log') ||
      (entry.name.startsWith('.env') && !examples.has(entry.name))) return [];
    if(relative==='frontend/android' && entry.name==='local.properties') return [];
    if(relative==='frontend/android/app/src/main/res/xml' && entry.name==='config.xml') return [];
    if(relative==='frontend/android/app/src/main/assets' && ['capacitor.config.json','capacitor.plugins.json'].includes(entry.name)) return [];
    return [path.relative(root,full).split(path.sep).join('/')];
  });
}
if(process.argv.includes('--write')) {
  const files=walk(root).sort();
  fs.writeFileSync(manifest,'# Texto UTF-8 normalizado para LF; binarios em bytes originais.\n'+
    files.map(file=>`${digest(file)}  ${file}`).join('\n')+'\n');
  console.log(`Manifesto atualizado: ${files.length} arquivos; .env e artefatos temporarios excluidos.`);
} else {
  let count=0,failures=0;
  const listed=new Set();
  for(const line of fs.readFileSync(manifest,'utf8').split(/\r?\n/)) {
    const match=/^([a-f0-9]{64}) {2}(.+)$/.exec(line);
    if(!match) continue;
    const [,expected,file]=match;
    listed.add(file);
    const resolved=path.resolve(root,file);
    if(!resolved.startsWith(root+path.sep) || !fs.existsSync(resolved) || digest(file)!==expected) {
      console.error('Divergencia:',file);failures++;
    }
    count++;
  }
  for(const file of walk(root)) {
    if(!listed.has(file)) {console.error('Arquivo sem checksum:',file);failures++;}
  }
  console.log(`Checksums: ${count} arquivos, ${failures} divergencias.`);
  process.exitCode=failures?1:0;
}
