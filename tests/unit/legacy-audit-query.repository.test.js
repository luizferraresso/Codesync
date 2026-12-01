'use strict';
jest.mock('../../src/config/database',()=>({query:jest.fn()}));
const pool=require('../../src/config/database'),repo=require('../../src/repositories/legacy-audit-query.repository');
beforeEach(()=>{jest.resetAllMocks();pool.query.mockResolvedValue([[]]);});
test('consulta somente leitura usa tabelas fixas, parâmetros e timeout',async()=>{
  await repo.list({id:'22',userId:'6',result:'FALHA',classification:'NAO_MAPEADO',from:'2001-01-01',to:'2001-02-01'},'303','40',31);
  const {sql,values,timeout}=pool.query.mock.calls[0][0];expect(sql).toContain('FROM tb_log l LEFT JOIN tb_audit_backfill_result');
  expect(sql).toContain('MAX_EXECUTION_TIME(2000)');expect(timeout).toBe(3000);expect(values).toContain('22');expect(values.at(-1)).toBe(31);
  expect(sql).not.toMatch(/l\.(motivo|detalhes|diff|metadados|ip)\b/);expect(sql).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP)\b/);
});
test('contagens não têm paginação e incluem pendentes',async()=>{
  await repo.summary('303',{classification:'PENDENTE'});const {sql}=pool.query.mock.calls[0][0];expect(sql).toContain('r.status IS NULL');expect(sql).toContain('COUNT(*)');expect(sql).not.toContain('LIMIT');
});
test('marco usa controle e detalhe respeita o limite superior',async()=>{
  await repo.boundary();expect(pool.query.mock.calls[0][0].sql).toContain('cutover_max_id');
  expect(await repo.detail('304','303')).toBeNull();expect(pool.query.mock.calls.at(-1)[0].values).toEqual(['304','303']);
});
test('timeout gera 504 controlado',async()=>{pool.query.mockRejectedValue({code:'ER_QUERY_TIMEOUT'});await expect(repo.list({},'303',null,31)).rejects.toMatchObject({status:504});});
