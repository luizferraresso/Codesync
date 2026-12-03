'use strict';
jest.mock('../../src/config/database',()=>({execute:jest.fn(async()=>[[]])}));
const db=require('../../src/config/database'),repository=require('../../src/repositories/search.repository');
test('consulta somente publicados sem restrição, com preço/capacidade e lote limitado por chave BIGINT',async()=>{
  await repository.candidates({cidade:"x' OR 1=1",uf:'MG',bairro:'centro',q:'%_',hospedes:4},'9007199254740997');
  const [sql,values]=db.execute.mock.calls.at(-1);
  expect(sql).toContain("h.status='ATIVO'");expect(sql).toContain('q.valor_diaria>0');expect(sql).toContain('tb_penalidade');expect(sql).toContain('CEIL(?/q.capacidade)');expect(sql).toContain('ORDER BY q.id_tipo_quarto ASC LIMIT ?');
  expect(sql).not.toContain("x' OR 1=1");expect(values).toEqual(['9007199254740997',"x' OR 1=1",'centro','MG','%_','%_',4,'1000']);
});
test('sem lugar não exige endereço e não cria cláusulas de termo vazio',async()=>{
  await repository.candidates({});expect(db.execute.mock.calls.at(-1)[0]).toContain('LEFT JOIN tb_endereco');expect(db.execute.mock.calls.at(-1)[1]).toEqual(['0',1,'1000']);
});
