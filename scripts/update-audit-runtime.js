'use strict';
// Fonte versionada L0 -> allowlists de execução. Teste compara os dois contratos.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),catalog=require('../docs/auditoria/catalogo-eventos.v1.json');
const runtime={domains:Object.fromEntries(Object.entries(catalog.domains).map(([name,domain])=>
  [name,{valueFields:domain.valueFields,changedOnlyFields:domain.changedOnlyFields}])),
events:catalog.events.map(({event,domain,operation})=>({event,domain,operation})),
routes:catalog.routes.map(({method,url})=>({method,url}))};
fs.writeFileSync(path.join(root,'src/audit/catalog.json'),JSON.stringify(runtime,null,2)+'\n');
