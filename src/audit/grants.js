'use strict';
const write=['INSERT','UPDATE','DELETE'];
function analyze(rows,database) {
  if(!/^[a-zA-Z0-9_]+$/.test(database))throw new Error('INVALID_DATABASE_IDENTIFIER');
  const result={manualReview:false,schemaWrites:[],legacyWrites:[],schemaScope:null};
  for(const row of rows) {
    const grant=Object.values(row)[0];
    const match=/^GRANT (.+) ON (.+) TO /i.exec(grant);
    if(!match){result.manualReview=true;continue;}
    const scope=match[2].replace(/`/g,'').replace(/\\_/g,'_');
    const rights=match[1].split(', ').map(value=>value.toUpperCase());
    if(scope==='*.*' && rights.some(right=>right!=='USAGE' && right!=='SELECT'))result.manualReview=true;
    if(![database+'.*',database+'.tb_log'].includes(scope))continue;
    if(rights.some(right=>!['SELECT',...write].includes(right)))result.manualReview=true;
    const target=scope.endsWith('.*')?result.schemaWrites:result.legacyWrites;
    if(scope.endsWith('.*'))result.schemaScope=match[2];
    for(const privilege of write)if(rights.includes(privilege))target.push(privilege);
  }
  return result;
}
function plan({rows,database,account,tables}) {
  const grants=analyze(rows,database);
  if(grants.manualReview)throw new Error('GRANTS_REQUIRE_MANUAL_REVIEW');
  const match=/^([a-zA-Z0-9_]+)@([a-zA-Z0-9_.:%-]+)$/.exec(account);
  if(!match || !tables.includes('tb_log') || tables.some(table=>!/^tb_[a-z0-9_]+$/.test(table)))throw new Error('INVALID_GRANT_TARGET');
  const target="'"+match[1]+"'@'"+match[2]+"'",scope='`'+database+'`';
  const statements=[`-- Conta conferida: ${target}; somente executar após snapshot, cutover e reconciliação aprovada.`];
  if(grants.schemaWrites.length)for(const table of [...tables].sort())if(table!=='tb_log')
    statements.push(`GRANT ${grants.schemaWrites.join(', ')} ON ${scope}.\`${table}\` TO ${target};`);
  statements.push(`GRANT SELECT ON ${scope}.\`tb_log\` TO ${target};`);
  if(grants.legacyWrites.length)statements.push(`REVOKE ${grants.legacyWrites.join(', ')} ON ${scope}.\`tb_log\` FROM ${target};`);
  if(grants.schemaWrites.length)statements.push(`REVOKE ${grants.schemaWrites.join(', ')} ON ${grants.schemaScope} FROM ${target};`);
  statements.push('-- Reconectar a aplicação; conferir SHOW GRANTS e testar leitura permitida/escrita negada. Não executar FLUSH PRIVILEGES.');
  return statements.join('\n')+'\n';
}
// Tabelas sem INSERT/UPDATE/DELETE efetivos para a conta atual (schema, *.* ou tabela; ALL PRIVILEGES conta).
function missingWrites(rows,database,tables,required=write) {
  if(!/^[a-zA-Z0-9_]+$/.test(database))throw new Error('INVALID_DATABASE_IDENTIFIER');
  const granted=new Map();
  for(const row of rows) {
    const match=/^GRANT (.+) ON (\S+) TO /i.exec(String(Object.values(row)[0]));
    if(!match)continue;
    const scope=match[2].replace(/`/g,'').replace(/\\_/g,'_');
    const rights=match[1].split(',').map(value=>value.trim().toUpperCase());
    const all=rights.includes('ALL PRIVILEGES')||rights.includes('ALL');
    for(const privilege of required)if(all||rights.includes(privilege)){
      if(!granted.has(scope))granted.set(scope,new Set());granted.get(scope).add(privilege);
    }
  }
  const has=(table,privilege)=>['*.*',database+'.*',database+'.'+table].some(scope=>granted.get(scope)?.has(privilege));
  return tables.filter(table=>required.some(privilege=>!has(table,privilege)));
}
module.exports={analyze,plan,missingWrites};
