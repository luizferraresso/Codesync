'use strict';
// Tabelas do schema base em que a API grava: favoritos da conta e reserva com pagamento
// (item da reserva, pagamento e históricos). Sem GRANT, o deploy para aqui em vez de quebrar em produção.
const baseWritableTables=['tb_favorito','tb_reserva','tb_reserva_status','tb_item_reserva','tb_pagamento','tb_pagamento_status',
  // SAC (chatbot): grava atendimento e mensagens.
  'tb_atendimento','tb_mensagem',
  // Passeio com guia: contratação ligada à reserva do passeio.
  'tb_reserva_guia',
  // Busca: histórico das últimas buscas na conta.
  'tb_pesquisa','tb_ocorrencia','tb_penalidade','tb_workflow_control','tb_ocorrencia_analise','tb_estorno','tb_estorno_historico'];
async function preflight(pool, env) {
  if(env.NODE_ENV==='production' && !env.DB_SSL_CA_PATH)
    throw new Error('RDS exige DB_SSL_CA_PATH para validar o certificado TLS');
  if(env.NODE_ENV==='production' && (env.MFA_MAIL_PROVIDER!=='ses' || !env.SES_FROM_EMAIL || !/^[0-9a-fA-F]{64}$/.test(env.MFA_ENCRYPTION_KEY||'')))
    throw new Error('MFA_CONFIG_PENDENTE: configure SES_FROM_EMAIL, MFA_MAIL_PROVIDER=ses e MFA_ENCRYPTION_KEY');
  await pool.query('SELECT 1');
  const [workflowColumns]=await pool.execute(`SELECT COUNT(*) AS workflow_total FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND
    ((TABLE_NAME='tb_ocorrencia' AND COLUMN_NAME='versao') OR (TABLE_NAME='tb_penalidade' AND COLUMN_NAME='id_decisao') OR
    (TABLE_NAME='tb_reserva' AND COLUMN_NAME='requer_revisao') OR (TABLE_NAME='tb_estorno' AND COLUMN_NAME='chave_provedor') OR
    (TABLE_NAME='tb_ocorrencia_analise' AND COLUMN_NAME='id_analise') OR (TABLE_NAME='tb_workflow_control' AND COLUMN_NAME='id') OR
    (TABLE_NAME='tb_estorno_historico' AND COLUMN_NAME='id'))`);
  if(Number(workflowColumns[0]?.workflow_total)!==7) throw new Error('MIGRACAO_PENDENTE: aplique 007_human_decisions_refunds antes do deploy');
  const [columns]=await pool.execute(`SELECT 1 FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='tb_usuario' AND column_name='token_version'`);
  if(!columns.length) throw new Error('MIGRACAO_PENDENTE: aplique 001_token_version com o usuario de migracao antes do deploy');
  const [cpfColumns]=await pool.query(`SELECT IS_NULLABLE FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='tb_usuario' AND column_name='cpf'`);
  const [logColumns]=await pool.query(`SELECT 1 FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='tb_log' AND column_name='motivo'`);
  const [checks]=await pool.query(`SELECT CONSTRAINT_NAME FROM information_schema.table_constraints
    WHERE CONSTRAINT_SCHEMA=DATABASE() AND CONSTRAINT_TYPE='CHECK'
      AND ENFORCED='YES' AND CONSTRAINT_NAME IN ('ck_usuario_cpf_dv','ck_admin_hotel_cnpj_dv')`);
  const [uniqueCpf]=await pool.query(`SELECT INDEX_NAME FROM information_schema.statistics
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='tb_usuario' AND NON_UNIQUE=0
    GROUP BY INDEX_NAME HAVING COUNT(*)=1 AND MAX(COLUMN_NAME)='cpf'`);
  if(cpfColumns[0]?.IS_NULLABLE!=='NO' || !logColumns.length || checks.length!==2 || !uniqueCpf.length)
    throw new Error('MIGRACAO_PENDENTE: aplique 002_documentos_e_motivo_log antes do deploy');
  const [guideReasonColumns]=await pool.execute(`SELECT 1 FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='tb_guia' AND column_name='motivo_reprovacao'`);
  if(!guideReasonColumns.length)
    throw new Error('MIGRACAO_PENDENTE: aplique 003_motivo_reprovacao_guia antes do deploy');
  const auditTables=['tb_log',...Object.values(require('../src/audit/domains')).map(d=>d.table)];
  const placeholders=auditTables.map(()=>'?').join(',');
  const [[auditColumns]]=await pool.execute(`SELECT COUNT(*) AS total FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN (${placeholders})
    AND COLUMN_NAME IN ('event_id','metadados','diff','actor_id','legacy_id_log','ocorrido_em')`,auditTables);
  if(Number(auditColumns?.total)!==auditTables.length*6)
    throw new Error('MIGRACAO_PENDENTE: aplique 004_domain_audit antes do deploy');
  const [[control]]=await pool.query('SELECT schema_version FROM tb_audit_control WHERE id=1');
  if(Number(control?.schema_version)!==4)
    throw new Error('MIGRACAO_PENDENTE: controle da auditoria 004 ausente ou divergente');
  const professional=require('../database/migrations/005_professional_areas');
  const professionalParts=[],professionalValues=[];
  let professionalExpected=0;
  for(const [table,names] of Object.entries(professional.requiredColumns)) {
    professionalParts.push(`(TABLE_NAME=? AND COLUMN_NAME IN (${names.map(()=>'?').join(',')}))`);
    professionalValues.push(table,...names);professionalExpected+=names.length;
  }
  const [[professionalColumns]]=await pool.execute(`SELECT COUNT(*) AS professional_total FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA=DATABASE() AND (${professionalParts.join(' OR ')})`,professionalValues);
  if(Number(professionalColumns?.professional_total)!==professionalExpected)
    throw new Error('MIGRACAO_PENDENTE: aplique 005_professional_areas antes do deploy');
  const [[professionalControl]]=await pool.query('SELECT schema_version FROM tb_professional_control WHERE id=1');
  if(Number(professionalControl?.schema_version)!==5)
    throw new Error('MIGRACAO_PENDENTE: controle profissional 005 ausente ou divergente');
  const [[mfaColumns]]=await pool.execute(`SELECT COUNT(*) AS mfa_total FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='tb_usuario_mfa_email'
    AND COLUMN_NAME IN ('id_usuario','challenge_hash','code_mac','challenge_expires','challenge_version','attempts','attempt_until','last_sent')`);
  if(Number(mfaColumns?.mfa_total)!==8)
    throw new Error('MIGRACAO_PENDENTE: aplique 008_email_mfa antes do deploy');
  const [[contextColumns]]=await pool.execute(`SELECT COUNT(*) AS context_total FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='tb_reserva_contexto'
    AND COLUMN_NAME IN ('id_contexto','id_reserva','versao','capturado_em','conteudo')`);
  if(Number(contextColumns?.context_total)!==5)
    throw new Error('MIGRACAO_PENDENTE: aplique 009_reservation_context antes do deploy');
  // Desde a L3 a conta da aplicação recebe escrita por tabela: tabelas novas exigem GRANT explícito.
  const [[{database}]]=await pool.query('SELECT DATABASE() AS `database`');
  const [grantRows]=await pool.query('SHOW GRANTS FOR CURRENT_USER()');
  const missing=require('../src/audit/grants').missingWrites(grantRows,database,[...professional.writableTables,...baseWritableTables]);
  if(missing.length)throw new Error('GRANT_PENDENTE: conceda INSERT, UPDATE, DELETE em '+missing.join(', '));
  const mfaMissing=require('../src/audit/grants').missingWrites(grantRows,database,['tb_usuario_mfa_email'],['SELECT','INSERT','UPDATE']);
  if(mfaMissing.length)throw new Error('GRANT_PENDENTE: conceda SELECT, INSERT, UPDATE em tb_usuario_mfa_email');
  const contextMissing=require('../src/audit/grants').missingWrites(grantRows,database,['tb_reserva_contexto'],['SELECT','INSERT']);
  if(contextMissing.length)throw new Error('GRANT_PENDENTE: conceda SELECT, INSERT em tb_reserva_contexto');
  for(const table of ['tb_status_reserva','tb_status_pagamento']) {
    const [rows]=await pool.query(`SELECT 1 FROM ${table} WHERE codigo='PENDENTE' LIMIT 1`);
    if(!rows.length) throw new Error('STATUS_PENDENTE_AUSENTE: confira aws/02_status_basicos.sql');
  }
}
module.exports = preflight;
module.exports.baseWritableTables = baseWritableTables;
if (require.main === module) {
  const pool=require('../src/config/database');
  preflight(pool, require('../src/config/env'))
    .then(()=>console.log('Preflight OK: conexao TLS/configuracao, sessao, CPF/CNPJ, migracoes 003/004/005/007/008, configuracao MFA e status basicos.'))
    .catch(err=>{console.error('Preflight falhou:',err.code||err.message);process.exitCode=1;})
    .finally(()=>pool.end());
}
