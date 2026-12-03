'use strict';
// Inventario documental somente leitura. Nao carrega env, banco ou integracoes.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const yaml=require(process.env.DOCS_YAML_MODULE||'yamljs');
const spec=yaml.parse(read('src/docs/openapi.yaml'));
const git=(...args)=>cp.execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const walk=directory=>fs.readdirSync(path.join(root,directory),{withFileTypes:true}).flatMap(item=>item.isDirectory()?walk(directory+'/'+item.name):[directory+'/'+item.name]);
const operations=[];
for(const [url,item]of Object.entries(spec.paths))for(const [method,op]of Object.entries(item))if(['get','post','put','patch','delete'].includes(method))operations.push({method:method.toUpperCase(),path:url,summary:op.summary||'',tags:op.tags||[],security:op.security||[],parameters:(op.parameters||[]).map(p=>({name:p.name,in:p.in,required:p.required||false,schema:p.schema||p.$ref})),responses:Object.keys(op.responses||{})});
function sqlParts(sql){const parts=[];let start=0,depth=0,quote=null;for(let i=0;i<sql.length;i++){const ch=sql[i];if(quote){if(ch===quote&&sql[i-1]!=='\\')quote=null;}else if(ch==="'"||ch==='"'||ch==='`')quote=ch;else if(ch==='(')depth++;else if(ch===')')depth--;else if(ch===','&&depth===0){parts.push(sql.slice(start,i).trim());start=i+1;}}parts.push(sql.slice(start).trim());return parts;}
const tables=[];
for(const file of ['database/01_schema.sql',...fs.readdirSync(path.join(root,'database/migrations')).map(n=>'database/migrations/'+n)])for(const match of read(file).matchAll(/CREATE TABLE(?: IF NOT EXISTS)?\s+`?(tb_\w+)`?\s*\(([\s\S]*?)\)\s*ENGINE\s*=\s*InnoDB/gi)){
 if(tables.some(t=>t.name===match[1]))continue;
 tables.push({name:match[1],source:file,columns:sqlParts(match[2]).flatMap(part=>{const m=part.match(/^\s*`?(\w+)`?\s+((?:BIGINT|INT|SMALLINT|TINYINT|VARCHAR|CHAR|TEXT|LONGTEXT|MEDIUMTEXT|JSON|DATE|DATETIME|TIMESTAMP|TIME|DECIMAL|BOOLEAN|BOOL|ENUM|BINARY|VARBINARY)[\s\S]*)/i);return m?[{name:m[1],definition:m[2].replace(/\s+/g,' ').trim()}]:[];}),references:[...match[2].matchAll(/FOREIGN KEY\s*\(([^)]+)\)\s*REFERENCES\s+`?(tb_\w+)`?\s*\(([^)]+)\)/gi)].map(m=>({column:m[1],table:m[2],target:m[3]}))});
}
const prof=require(path.join(root,'database/migrations/005_professional_areas'));
const migration=read('database/migrations/005_professional_areas.js');
const additions={};for(const group of ['business','photo']){const block=migration.match(new RegExp('const '+group+' = \\{([\\s\\S]*?)\\n\\};'))?.[1]||'';for(const m of block.matchAll(/(\w+): '([^']+)'/g))additions[m[1]]=m[2];}
additions.estado_publicacao="ENUM('RASCUNHO','ENVIADA','APROVADA','REPROVADA') NULL DEFAULT NULL; novos registros usam RASCUNHO apos migracao";
additions.publicar_email=additions.publicar_telefone='BOOLEAN NOT NULL DEFAULT FALSE';
for(const [name,columns] of Object.entries(prof.requiredColumns||{})){const table=tables.find(t=>t.name===name);for(const column of columns)if(table&&!table.columns.some(c=>c.name===column))table.columns.push({name:column,definition:additions[column]||'Definicao na migracao 005.'});}
const packages={};for(const dir of ['', 'frontend/']){const pkg=JSON.parse(read(dir+'package.json')),lock=JSON.parse(read(dir+'package-lock.json'));packages[dir?'frontend':'backend']={name:pkg.name,version:pkg.version,engines:pkg.engines,scripts:pkg.scripts,dependencies:Object.entries(pkg.dependencies||{}).map(([name,range])=>({name,range,locked:lock.packages?.['node_modules/'+name]?.version||null})),devDependencies:Object.entries(pkg.devDependencies||{}).map(([name,range])=>({name,range,locked:lock.packages?.['node_modules/'+name]?.version||null}))};}
const domains=require(path.join(root,'src/audit/domains'));
const result={date:'2026-12-03',commit:git('rev-parse','HEAD'),branch:git('branch','--show-current'),operations,tables,domains,packages,migrations:fs.readdirSync(path.join(root,'database/migrations')).sort(),routes:walk('src/routes'),services:walk('src/services'),screens:walk('frontend/src/screens'),components:walk('frontend/src/components'),scripts:walk('scripts').filter(p=>!p.includes('/pdf/')),workflows:walk('.github/workflows'),testFiles:['unit','http','db'].map(kind=>({kind,files:walk('tests/'+kind)})),browserSpecs:walk('frontend/tests/e2e'),schemaNames:Object.keys(spec.components?.schemas||{}),auditCatalog:JSON.parse(read('src/audit/catalog.json'))};
result.backendModules=walk('src').filter(file=>file.endsWith('.js'));
result.frontendModules=walk('frontend/src').filter(file=>/\.(ts|tsx|css)$/.test(file));
result.configuration=[...read('src/config/env.js').matchAll(/^  ([A-Z][A-Z0-9_]+):/gm)].map(match=>match[1]);
result.compose=fs.readdirSync(root).filter(file=>/^compose.*\.yaml$/.test(file));
const output=path.join(root,'docs/entrega-final/inventario.json');fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({commit:result.commit,apiPaths:Object.keys(spec.paths).length,operations:operations.length,tables:tables.length,migrations:result.migrations.length,services:result.services.length,screens:result.screens.length,components:result.components.length,auditDomains:Object.keys(domains).length}));
