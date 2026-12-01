'use strict';
// Segredo entra exclusivamente por stdin em contêiner efêmero e nunca é exibido.
let input='';process.stdin.setEncoding('utf8');process.stdin.on('data',chunk=>input+=chunk);
process.stdin.on('end',async()=>{
 const payload=JSON.parse(input);input='';
 const appUser=process.env.DB_USER;
 process.env.DB_USER=payload.credentials.username;process.env.DB_PASSWORD=payload.credentials.password;
 payload.credentials=null;
 const pool=require('./src/config/database'),crypto=require('node:crypto'),fs=require('node:fs');
 let connection,locked=false;
 try{
  if(process.env.DB_HOST!=='hospedja-db.ci1qwsq42xet.us-east-1.rds.amazonaws.com'||process.env.DB_NAME!=='hospedja')throw new Error('RDS_TARGET_DIVERGENT');
  const metadata=payload.metadata,sql=payload.sql;
  if(metadata.database!=='hospedja' || metadata.account.split('@')[0]!==appUser || crypto.createHash('sha256').update(sql).digest('hex')!==metadata.planSha)throw new Error('GRANT_PLAN_DIVERGENT');
  const account=/^([a-zA-Z0-9_]+)@([a-zA-Z0-9_.:%-]+)$/.exec(metadata.account);
  if(!account)throw new Error('INVALID_ACCOUNT');
  const target="'"+account[1]+"'@'"+account[2]+"'";
  connection=await pool.getConnection();
  const [[lock]]=await connection.query("SELECT GET_LOCK('hospedja_audit_transition',30) AS ok");
  if(Number(lock.ok)!==1)throw new Error('TRANSITION_LOCK_UNAVAILABLE');locked=true;
  let [adminGrants]=await connection.query('SHOW GRANTS');
  const [[role]]=await connection.query('SELECT CURRENT_ROLE() AS roles');
  if(String(role.roles).includes('rds_superuser_role')){const [effective]=await connection.query("SHOW GRANTS FOR CURRENT_USER USING 'rds_superuser_role'@'%'");adminGrants=adminGrants.concat(effective);}
  const authority=adminGrants.some(row=>{const match=/^GRANT (.+) ON (.+) TO /i.exec(Object.values(row)[0]);return match&&['*.*','`hospedja`.*','hospedja.*'].includes(match[2])&&/(?:^|, )(?:ALL PRIVILEGES|TRIGGER)(?:,|$)/.test(match[1]);});
  if(!authority)throw new Error('TRIGGER_METADATA_PRIVILEGE_NOT_CONFIRMED');
  const [triggers]=await connection.query('SELECT TRIGGER_NAME FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE()');
  if(triggers.length)throw new Error('TRIGGERS_CHANGED_REVIEW_REQUIRED');
  const report=await require('./src/services/audit-reconciliation.service').reconcile();
  if(!report.readyForReadonly)throw new Error('RECONCILIATION_NO_LONGER_READY');
  const [grants]=await connection.query('SHOW GRANTS FOR '+target);
  const tables=[...fs.readFileSync('./database/01_schema.sql','utf8').matchAll(/CREATE TABLE IF NOT EXISTS\s+(tb_[a-z0-9_]+)/g)].map(match=>match[1]);
  const [actual]=await connection.query('SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()');
  if(actual.length!==tables.length || actual.some(row=>!tables.includes(row.name)))throw new Error('SCHEMA_CHANGED');
  const expected=require('./src/audit/grants').plan({rows:grants,database:'hospedja',account:metadata.account,tables});
  if(expected!==sql)throw new Error('GRANTS_CHANGED_SINCE_PLAN');
  const statements=sql.split('\n').filter(line=>line.trim()&&!line.startsWith('--'));
  if(statements.some(line=>!line.startsWith('GRANT ')&&!line.startsWith('REVOKE ')))throw new Error('UNEXPECTED_STATEMENT');
  for(const statement of statements)await connection.query(statement);
  const [after]=await connection.query('SHOW GRANTS FOR '+target);
  const effective=require('./src/audit/grants').analyze(after,'hospedja');
  if(effective.manualReview||effective.schemaWrites.length||effective.legacyWrites.length)throw new Error('LEGACY_STILL_WRITABLE');
  console.log(JSON.stringify({stage:'GRANTS_APPLIED',account:metadata.account,statements:statements.length,planSha:metadata.planSha,
    triggerCount:triggers.length,legacyWritePrivileges:[],otherTablesPreserved:true}));
 }catch(error){console.error(error.code||error.message||'L3_GRANT_FAILED');process.exitCode=1;}
 finally{if(connection){if(locked)await connection.query("SELECT RELEASE_LOCK('hospedja_audit_transition')");connection.release();}await pool.end();}
});
