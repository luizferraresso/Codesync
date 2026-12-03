jest.mock('../../src/services/restriction.service',()=>({...jest.requireActual('../../src/services/restriction.service'),guard:async()=>{},assertAllowed:async()=>{},blocked:async()=>false,reservationAllowed:async()=>true}));
// Fixture de negócio: atomicidade real coberta por docs/auditoria/test-l2.cjs.
jest.mock('../../src/audit/mutation',()=>({wrap:fn=>fn}));
jest.mock('../../src/config/database',()=>({query:jest.fn(),execute:jest.fn()}));
jest.mock('../../src/repositories/sql.repository');
jest.mock('../../src/repositories/access.repository');
const pool=require('../../src/config/database'),sql=require('../../src/repositories/sql.repository'),access=require('../../src/repositories/access.repository');
const service=require('../../src/services/catalog.service');
const professional=require('../../src/repositories/professional.repository');
const admin={id_usuario:'1',tipo_usuario:'ADMIN'},manager={id_usuario:'2',tipo_usuario:'GESTOR_HOSPEDAGEM'},guide={id_usuario:'3',tipo_usuario:'GUIA'};
beforeEach(()=>{jest.resetAllMocks();access.managesHotel.mockResolvedValue(false);sql.findById.mockResolvedValue({id_hotel:'4',status:'ATIVO'});});
test('guia publica omite documento, contato e usuario',async()=>{
  pool.execute.mockResolvedValue([[{id_guia:'5',id_usuario:'3',documento_identidade:'privado',telefone:'privado',email:'privado',status:'ATIVO',status_aprovacao:'APROVADO'}]]);
  const [row]=await service.list('guias');
  expect(row).toEqual({id_guia:'5',status:'ATIVO',status_aprovacao:'APROVADO',contratavel:false});
  expect(pool.execute).toHaveBeenCalledWith(expect.stringContaining("g.status_aprovacao='APROVADO'"),['100','0']);
});
test('hotel publico traz so bairro, cidade e UF do endereco, nunca rua, numero ou CEP',async()=>{
  pool.execute.mockResolvedValue([[{id_hotel:'4',nome:'Hotel',status:'ATIVO',cnpj:'privado',email:'privado',localizacao_bairro:'Centro',localizacao_cidade:'Uberaba',localizacao_uf:'MG'},{id_hotel:'5',nome:'Sem endereco',status:'ATIVO',localizacao_bairro:null,localizacao_cidade:null,localizacao_uf:null}]]);
  const [withAddress,withoutAddress]=await service.list('hoteis');
  expect(withAddress).toEqual({id_hotel:'4',nome:'Hotel',status:'ATIVO',localizacao:{bairro:'Centro',cidade:'Uberaba',uf:'MG'}});
  expect(withoutAddress.localizacao).toBeNull();
  const sqlText=pool.execute.mock.calls[0][0];
  expect(sqlText).toContain('LEFT JOIN tb_endereco');expect(sqlText).not.toMatch(/e\.(rua|numero|complemento|cep|latitude|longitude)/);
});
test('detalhe publico do hotel inclui a localizacao sem bairro quando ausente',async()=>{
  pool.execute.mockResolvedValue([[{localizacao_bairro:null,localizacao_cidade:'Araxa',localizacao_uf:'MG'}]]);
  const hotel=await service.get('hoteis','4');
  expect(hotel.localizacao).toEqual({bairro:null,cidade:'Araxa',uf:'MG'});
  expect(pool.execute).toHaveBeenCalledWith(expect.stringContaining('FROM tb_endereco WHERE id_hotel=?'),['4']);
  pool.execute.mockResolvedValue([[]]);
  expect((await service.get('hoteis','4')).localizacao).toBeNull();
});
test('admin nao contorna filtro do catalogo publico',async()=>{pool.execute.mockResolvedValue([[]]);expect(await service.list('hoteis',admin)).toEqual([]);expect(pool.execute.mock.calls[0][0]).toContain("h.estado_publicacao='APROVADA'");});
test('quartos publicos exigem hotel ativo e publicado antes de paginar',async()=>{pool.execute.mockResolvedValue([[]]);await service.list('quartos',null,{limit:5,offset:10});expect(pool.execute).toHaveBeenCalledWith(expect.stringContaining("h.status='ATIVO'"),['5','10']);expect(pool.execute.mock.calls[0][0]).toContain("h.estado_publicacao='APROVADA'");});
test('hotel inativo oculto para visitante',async()=>{sql.findById.mockResolvedValue({id_hotel:'4',status:'INATIVO'});await expect(service.get('hoteis','4')).rejects.toMatchObject({status:404});});
test('hotel inativo do gestor fica restrito a area privada',async()=>{sql.findById.mockResolvedValue({id_hotel:'4',status:'INATIVO'});access.managesHotel.mockResolvedValue(true);await expect(service.get('hoteis','4',manager)).rejects.toMatchObject({status:404});});
test('quarto de hotel inativo fica oculto',async()=>{sql.findById.mockResolvedValueOnce({id_hotel:'4',status:'DISPONIVEL'}).mockResolvedValueOnce({status:'INATIVO'});await expect(service.get('quartos','5')).rejects.toMatchObject({status:404});});
test('guia pendente usa me privado e nao aparece no endpoint publico',async()=>{sql.findById.mockResolvedValue({id_usuario:'3',status:'ATIVO',status_aprovacao:'PENDENTE',documento_identidade:'privado'});await expect(service.get('guias','5',guide)).rejects.toMatchObject({status:404});});
test('registro inexistente retorna 404',async()=>{sql.findById.mockResolvedValue(null);await expect(service.get('hoteis','4')).rejects.toMatchObject({status:404});});
test.each(['hoteis','guias'])('gestor nao cria %s',async type=>await expect(service.create(type,manager,{})).rejects.toMatchObject({status:403}));
test('gestor nao cria quarto em hotel alheio',async()=>await expect(service.create('quartos',manager,{id_hotel:'4'})).rejects.toMatchObject({status:403}));
test('gestor vinculado cria quarto',async()=>{access.managesHotel.mockResolvedValue(true);sql.create.mockResolvedValue('5');await service.create('quartos',manager,{id_hotel:'4'});expect(sql.create).toHaveBeenCalled();});
test.each([{tipo_guia:'INTERNO'},{tipo_guia:'EXTERNO',id_usuario:'3'},{tipo_guia:'INTERNO',id_usuario:'3'}])('rejeita vinculo de guia invalido %j',async body=>{sql.findById.mockResolvedValue({tipo_usuario:'CLIENTE'});await expect(service.create('guias',admin,body)).rejects.toMatchObject({status:422});});
test('admin cria hotel com comodidades JSON',async()=>{sql.create.mockResolvedValue('4');await service.create('hoteis',admin,{nome:'Hotel',comodidades:['WiFi']});expect(sql.create).toHaveBeenCalledWith('tb_hotel',{nome:'Hotel',comodidades:'["WiFi"]'});});
test.each([{status:'INATIVO'},{id_rede:'7'}])('gestor nao altera campo administrativo %j',async body=>{access.managesHotel.mockResolvedValue(true);await expect(service.patch('hoteis',manager,'4',body)).rejects.toMatchObject({status:403});});
test('guia nao aprova a si proprio',async()=>{sql.findById.mockResolvedValue({id_usuario:'3'});await expect(service.patch('guias',guide,'5',{status_aprovacao:'APROVADO'})).rejects.toMatchObject({status:403});});
test('guia pode atualizar descricao',async()=>{sql.findById.mockResolvedValue({id_usuario:'3'});await service.patch('guias',guide,'5',{descricao:'Atualizado'});expect(sql.update).toHaveBeenCalledWith('tb_guia','id_guia','5',{descricao:'Atualizado'});});
test('patch vazio rejeitado',async()=>await expect(service.patch('hoteis',admin,'4',{})).rejects.toMatchObject({status:422}));
test('gestor nao desativa hotel',async()=>{access.managesHotel.mockResolvedValue(true);await expect(service.deactivate('hoteis',manager,'4')).rejects.toMatchObject({status:403});});
test.each([['quartos','INDISPONIVEL'],['hoteis','INATIVO']])('desativacao preserva registro %s',async(type,status)=>{await expect(service.deactivate(type,admin,'4')).resolves.toEqual({id:'4',status});expect(sql.update).toHaveBeenCalledWith(expect.any(String),expect.any(String),'4',{status});});
test('gestor sem vinculo nao altera registro e nao confirma existencia',async()=>await expect(service.patch('hoteis',manager,'4',{nome:'Outro'})).rejects.toMatchObject({status:404}));

test('schema005 exige versao e recusa formulario desatualizado',async()=>{
  sql.findById.mockResolvedValue({id_hotel:'4',status:'ATIVO',versao:2,estado_publicacao:'APROVADA'});
  await expect(service.patch('hoteis',admin,'4',{nome:'Novo'})).rejects.toMatchObject({status:422});
  await expect(service.patch('hoteis',admin,'4',{nome:'Novo',versao_esperada:1})).rejects.toMatchObject({status:409});
  expect(sql.update).not.toHaveBeenCalled();
});
test('alteracao editorial retira publicacao enquanto diaria nao muda aprovacao',async()=>{
  const update=jest.spyOn(professional,'updateVersioned').mockResolvedValue(1);
  sql.findById.mockResolvedValue({id_guia:'5',status:'ATIVO',versao:1,estado_publicacao:'APROVADA'});
  await service.patch('guias',admin,'5',{descricao:'Revisado',versao_esperada:1});
  expect(update).toHaveBeenLastCalledWith('guias','5',{descricao:'Revisado',estado_publicacao:'RASCUNHO',publicado_legado:0,status_aprovacao:'PENDENTE'},1);
  await service.patch('guias',admin,'5',{valor_diaria:120,versao_esperada:1});
  expect(update).toHaveBeenLastCalledWith('guias','5',{valor_diaria:120},1);
  update.mockRestore();
});
test('concorrencia detectada pelo UPDATE condicional retorna409',async()=>{
  const update=jest.spyOn(professional,'updateVersioned').mockResolvedValue(0);
  sql.findById.mockResolvedValue({id_guia:'5',versao:1});
  await expect(service.patch('guias',admin,'5',{valor_diaria:120,versao_esperada:1})).rejects.toMatchObject({status:409});
  update.mockRestore();
});
test('DTO de ficha propria nao devolve documento ou id de identidade',async()=>{
  const own=jest.spyOn(professional,'ownGuide').mockResolvedValue({id_guia:'5',id_usuario:'3',documento_identidade:'NAO_EXIBIR',nome:'Ficha',valor_diaria:'20.00',status:'ATIVO',status_aprovacao:'PENDENTE',versao:1,estado_publicacao:'RASCUNHO'});
  const result=await service.me(guide);expect(result.id_guia).toBe('5');expect(result.dados.valor_diaria).toBe('20.00');
  expect(JSON.stringify(result)).not.toContain('NAO_EXIBIR');expect(result).not.toHaveProperty('id_usuario');
  own.mockRestore();
});
test('guia interno com diaria e contratavel; externo ou sem diaria nao',async()=>{
  pool.execute.mockResolvedValue([[{id_guia:'5',id_usuario:'3',tipo_guia:'INTERNO',valor_diaria:'150.00',status:'ATIVO',status_aprovacao:'APROVADO'},
    {id_guia:'6',id_usuario:null,tipo_guia:'EXTERNO',valor_diaria:'150.00',status:'ATIVO',status_aprovacao:'APROVADO'},
    {id_guia:'7',id_usuario:'4',tipo_guia:'INTERNO',valor_diaria:null,status:'ATIVO',status_aprovacao:'APROVADO'}]]);
  expect((await service.list('guias')).map(g=>g.contratavel)).toEqual([true,false,false]);
});
