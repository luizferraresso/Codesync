'use strict';
jest.mock('../../src/config/database',()=>({execute:jest.fn()}));
const pool=require('../../src/config/database');
const repository=require('../../src/repositories/professional.repository');
beforeEach(()=>{jest.clearAllMocks();pool.execute.mockResolvedValue([[]]);});
test('recurso desconhecido nao escolhe tabela SQL',async()=>{
  await expect(repository.find('tb_usuario;DELETE','1')).rejects.toMatchObject({status:422});
  expect(pool.execute).not.toHaveBeenCalled();
});
test('consulta publica filtra estado aprovado e pai antes da paginacao',async()=>{
  await repository.publicList('quartos',{limit:2,offset:4});
  const [sql,values]=pool.execute.mock.calls[0];
  expect(sql).toContain("q.estado_publicacao='APROVADA'");expect(sql).toContain("h.estado_publicacao='APROVADA'");
  expect(sql).toContain('q.publicado_legado=1');expect(values).toEqual(['2','4']);
});
test('ficha de guia requer titular, conta ativa e perfil vigente',async()=>{
  await repository.ownGuide('3',pool,true);
  const [sql,values]=pool.execute.mock.calls[0];expect(sql).toContain("u.tipo_usuario='GUIA'");
  expect(sql).toContain("u.status='ATIVO'");expect(sql).toContain('FOR UPDATE');expect(values).toEqual(['3']);
});
test('vinculo de hotel e bloqueado para alteracao concorrente quando solicitado',async()=>{
  await expect(repository.managesHotel('2','7',pool,true)).resolves.toBe(false);
  const [sql,values]=pool.execute.mock.calls[0];expect(sql).toContain('a.ativo=1');expect(sql).toContain('FOR SHARE');expect(values).toEqual(['2','7']);
});
test('consulta privada usa hotel e titular na mesma condicao SQL',async()=>{
  pool.execute.mockResolvedValueOnce([[{id_hotel:'7',status:'INATIVO'}]]).mockResolvedValueOnce([[]]);
  await expect(repository.managedHotel('2','7')).resolves.toMatchObject({status:'INATIVO'});
  await expect(repository.managedHotel('2','8')).resolves.toBeNull();
  const [sql,values]=pool.execute.mock.calls[0];expect(sql).toContain('h.id_hotel=? AND a.id_usuario=?');expect(values).toEqual(['7','2']);
});
test('lista privada filtra vinculos ativos e perfil de gestor antes de paginar',async()=>{
  await expect(repository.listManagedHotels('2',{limit:3,offset:6})).resolves.toEqual([]);
  const [sql,values]=pool.execute.mock.calls[0];expect(sql).toContain('a.ativo=1');expect(sql).toContain("u.tipo_usuario='GESTOR_HOSPEDAGEM'");expect(values).toEqual(['2','3','6']);
});
test.each(['hoteis','quartos','guias'])('detalhe publico de %s exige publicacao aprovada',async type=>{
  await expect(repository.publicItem(type,'8')).resolves.toBeNull();
  expect(pool.execute.mock.calls[0][0]).toContain("estado_publicacao='APROVADA'");
});
test('guia interno com usuario bloqueado fica fora do catalogo',async()=>{
  await repository.publicList('guias');expect(pool.execute.mock.calls[0][0]).toContain("u.status='ATIVO'");
  pool.execute.mockResolvedValueOnce([[{id_usuario:'2'}]]).mockResolvedValueOnce([[]]);
  await expect(repository.activeGuide('2')).resolves.toBe(true);await expect(repository.activeGuide('3')).resolves.toBe(false);
});
test('busca interna com trava e ausencia de item usam placeholders',async()=>{
  pool.execute.mockResolvedValueOnce([[{id_hotel:'7'}]]).mockResolvedValueOnce([[]]);
  await expect(repository.find('hoteis','7',pool,true)).resolves.toMatchObject({id_hotel:'7'});
  expect(pool.execute.mock.calls[0][0]).toContain('FOR UPDATE');
  await expect(repository.find('hoteis','8')).resolves.toBeNull();
});
test('atualizacao usa whitelist e condicao de versao, mantendo dados nos parametros',async()=>{
  pool.execute.mockResolvedValue([{affectedRows:1}]);
  await expect(repository.updateVersioned('guias','3',{descricao:"texto' ; --"},4)).resolves.toBe(1);
  const [sql,values]=pool.execute.mock.calls[0];expect(sql).toContain('versao=versao+1');expect(sql).toContain('id_guia=? AND versao=?');
  expect(sql).not.toContain("texto'");expect(values).toEqual(["texto' ; --",'3',4]);
  await expect(repository.updateVersioned('guias','3',{'senha_hash':'NAO_PERMITIDO'},4)).rejects.toThrow('mapeamento');
});
