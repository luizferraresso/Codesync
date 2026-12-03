jest.mock('../../src/services/restriction.service',()=>({...jest.requireActual('../../src/services/restriction.service'),guard:async()=>{},assertAllowed:async()=>{},blocked:async()=>false,reservationAllowed:async()=>true}));
'use strict';
jest.mock('../../src/config/env',()=>({...jest.requireActual('../../src/config/env'),
  MEDIA_ROOT:require('node:path').join(require('node:os').tmpdir(),'hospedja-media-unit-'+process.pid)}));
jest.mock('../../src/repositories/media.repository',()=>Object.fromEntries(
  ['activeUser','parent','ownGuide','application','ownUnlinkedApplication','manager','photos','photo','insert','update','remove','clearCovers','touch'].map(name=>[name,jest.fn()])));
jest.mock('../../src/audit/transaction',()=>({run:jest.fn(fn=>fn({execute:jest.fn()}))}));
jest.mock('../../src/services/domain-audit.service',()=>({record:jest.fn(),independent:jest.fn()}));
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),sharp=require('sharp');
const service=require('../../src/services/media.service'),repo=require('../../src/repositories/media.repository');
const audit=require('../../src/services/domain-audit.service'),env=require('../../src/config/env');
const user={id_usuario:'1',tipo_usuario:'GUIA',status:'ATIVO'};
let parent,photos;
beforeEach(()=>{
  jest.clearAllMocks();
  parent={id_guia:'10',id_usuario:'1',tipo_guia:'INTERNO',status:'ATIVO',status_aprovacao:'APROVADO',estado_publicacao:'APROVADA',publicado_legado:0,versao:2};photos=[];
  repo.activeUser.mockResolvedValue(user);repo.ownGuide.mockResolvedValue('10');repo.parent.mockImplementation(async()=>({...parent}));
  repo.photos.mockImplementation(async()=>photos.map(row=>({...row})));repo.photo.mockImplementation(async(_domain,id)=>photos.find(row=>row.id===String(id))||null);
  repo.insert.mockImplementation(async(_domain,id,data)=>{photos.push({id:'1',parent_id:id,...data});return '1';});
  repo.touch.mockImplementation(async(_domain,_id,editorial)=>{parent.versao++;if(editorial){parent.estado_publicacao='RASCUNHO';parent.publicado_legado=0;parent.status_aprovacao='PENDENTE';}});
  audit.record.mockResolvedValue({eventId:'record'});audit.independent.mockResolvedValue({eventId:'failure'});
});
afterAll(async()=>{
  const folder=path.resolve(env.MEDIA_ROOT);
  if(path.dirname(folder)!==path.resolve(os.tmpdir())||!path.basename(folder).startsWith('hospedja-media-unit-'))throw Error('Pasta de testes inesperada');
  await fs.rm(folder,{recursive:true,force:true});
});
async function jpeg(){return {buffer:await sharp({create:{width:640,height:480,channels:3,background:'#553388'}}).jpeg().withMetadata().toBuffer()};}
test('assinatura recusa SVG e JPEG truncado falha na decodificacao',async()=>{
  expect(()=>service.signature(Buffer.from('<svg></svg>'))).toThrow(expect.objectContaining({status:415}));
  await expect(service.processImage({buffer:Buffer.from([255,216,255,0])})).rejects.toMatchObject({status:415});
});
test('reprocessa JPEG para WebP, retira EXIF e cria miniatura',async()=>{
  const file=await jpeg();expect((await sharp(file.buffer).metadata()).exif).toBeTruthy();
  const result=await service.processImage(file);
  const image=await sharp(await fs.readFile(service.filePath(result.storage_key))).metadata(),thumb=await sharp(await fs.readFile(service.filePath(result.storage_key,true))).metadata();
  expect(image.format).toBe('webp');expect(image.exif).toBeUndefined();expect(Math.max(thumb.width,thumb.height)).toBeLessThanOrEqual(480);
});
test('recusa arquivo acima de 5 MiB antes de decodificar',async()=>{
  await expect(service.processImage({buffer:Buffer.alloc(5*1024*1024+1)})).rejects.toMatchObject({status:413});
});
test('recusa imagem comprimida acima de 16 megapixels',async()=>{
  const large=await sharp({create:{width:4097,height:4097,channels:3,background:'#ffffff'}}).png().toBuffer();
  await expect(service.processImage({buffer:large})).rejects.toMatchObject({status:413});
});
test('caminho nunca aceita nome fornecido pelo usuario ou traversal',()=>{
  expect(()=>service.filePath('../senha')).toThrow(expect.objectContaining({status:404}));
  expect(()=>service.filePath('https://example.org/foto')).toThrow(expect.objectContaining({status:404}));
});
test('upload retira guia publicado e audita no executor da operacao',async()=>{
  const result=await service.upload('ownGuide',{},user,{versao_esperada:2,legenda:'Imagem de teste'},await jpeg());
  expect(result.versao_recurso).toBe(3);expect(parent.estado_publicacao).toBe('RASCUNHO');expect(parent.status_aprovacao).toBe('PENDENTE');
  expect(result.foto).toMatchObject({principal:true,url_leitura:'/api/v1/media/GUIA/1'});
  expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({event:'GUIA_FOTO_ADICIONADA',entityId:'10',safeChanges:{}}),expect.any(Object));
});
test('versao antiga recusa mutacao sem criar arquivo ou registro',async()=>{
  await expect(service.upload('ownGuide',{},user,{versao_esperada:1},await jpeg())).rejects.toMatchObject({status:409});
  expect(repo.insert).not.toHaveBeenCalled();
});
test('foto pendente e invisivel para visitante',async()=>{
  const processed=await service.processImage(await jpeg());photos=[{id:'1',parent_id:'10',...processed}];parent.estado_publicacao='RASCUNHO';
  await expect(service.read('GUIA','1')).rejects.toMatchObject({status:404});
  await expect(service.read('GUIA','1',user)).resolves.toMatchObject({isPublic:false});
});
test('foto aprovada e publica apenas com conta do guia ativa',async()=>{
  const processed=await service.processImage(await jpeg());photos=[{id:'1',parent_id:'10',...processed}];
  await expect(service.read('GUIA','1')).resolves.toMatchObject({isPublic:true});
  repo.activeUser.mockResolvedValue({...user,status:'BLOQUEADO'});
  await expect(service.read('GUIA','1')).rejects.toMatchObject({status:404});
});
test('solicitacao nao contorna vinculo revogado de gestor',async()=>{
  repo.activeUser.mockResolvedValue({...user,tipo_usuario:'GESTOR_HOSPEDAGEM'});
  repo.application.mockResolvedValue({id_usuario:'1',id_hotel:'20',vinculo_concedido:1});repo.manager.mockResolvedValue(false);
  await expect(service.target('applicationHotel',{applicationId:'30'},user)).rejects.toMatchObject({status:404});
});
test('falha da auditoria e propagada e registra falha separadamente',async()=>{
  photos=[{id:'1',parent_id:'10',legenda:null,principal:true,ordem:0}];
  audit.record.mockRejectedValueOnce(Error('indisponivel'));
  await expect(service.patch('ownGuide',{photoId:'1'},user,{versao_esperada:2,legenda:'nova'})).rejects.toThrow('indisponivel');
  expect(audit.independent).toHaveBeenCalledWith(expect.objectContaining({event:'GUIA_FOTO_ALTERADA',result:'FALHA'}));
});

describe('mensagens especificas de imagem recusada',()=>{
  test('acima de 16 megapixels diz o limite de resolucao, nao "nao foi possivel ler"',async()=>{
    const large=await sharp({create:{width:4097,height:4097,channels:3,background:'#ffffff'}}).png().toBuffer();
    await expect(service.processImage({buffer:large})).rejects.toMatchObject({status:413,code:'FOTO_MUITO_GRANDE',message:expect.stringMatching(/16 megapixels/)});
  });
  test('imagem corrompida pede outra foto',async()=>{
    await expect(service.processImage({buffer:Buffer.from([255,216,255,0])})).rejects.toMatchObject({code:'FORMATO_FOTO_INVALIDO',message:expect.stringMatching(/outra foto/)});
  });
  test('sem arquivo pede a foto',async()=>{
    await expect(service.processImage(undefined)).rejects.toMatchObject({status:422,code:'FOTO_OBRIGATORIA'});
  });
});

describe('permissoes de quem envia foto',()=>{
  const admin={id_usuario:'9',tipo_usuario:'ADMIN',status:'ATIVO'};
  const gestor={id_usuario:'5',tipo_usuario:'GESTOR_HOSPEDAGEM',status:'ATIVO'};
  const cliente={id_usuario:'7',tipo_usuario:'CLIENTE',status:'ATIVO'};
  const hotel={id_hotel:'20',status:'ATIVO',estado_publicacao:'RASCUNHO',versao:4};
  beforeEach(()=>{repo.parent.mockImplementation(async(domain,id)=>domain==='HOTEL'?{...hotel,id_hotel:String(id)}:{id_tipo_quarto:String(id),id_hotel:id==='99'?'21':'20',status:'DISPONIVEL',versao:1});});
  test('conta inativa ou sem sessao recebe 401',async()=>{
    repo.activeUser.mockResolvedValue({...user,status:'BLOQUEADO'});
    await expect(service.target('ownGuide',{},user)).rejects.toMatchObject({status:401});
    await expect(service.target('ownGuide',{},undefined)).rejects.toMatchObject({status:401});
  });
  test('perfis errados recebem 403',async()=>{
    repo.activeUser.mockResolvedValue(cliente);
    await expect(service.target('ownGuide',{},cliente)).rejects.toMatchObject({status:403});
    await expect(service.target('adminGuide',{guideId:'10'},cliente)).rejects.toMatchObject({status:403});
    await expect(service.target('managedHotel',{hotelId:'20'},cliente)).rejects.toMatchObject({status:403});
    repo.activeUser.mockResolvedValue({...user,tipo_usuario:'GUIA'});
    await expect(service.target('applicationHotel',{applicationId:'30'},user)).rejects.toMatchObject({status:403});
  });
  test('ADMIN envia foto em hotel, quarto, guia e solicitacao sem vinculo',async()=>{
    repo.activeUser.mockResolvedValue(admin);repo.application.mockResolvedValue({id_usuario:'7',id_hotel:'20',vinculo_concedido:0});
    await expect(service.target('managedHotel',{hotelId:'20'},admin)).resolves.toMatchObject({domain:'HOTEL',id:'20',hotelId:'20'});
    await expect(service.target('managedRoom',{hotelId:'20',roomId:'40'},admin)).resolves.toMatchObject({domain:'QUARTO',id:'40',hotelId:'20'});
    await expect(service.target('adminGuide',{guideId:'10'},admin)).resolves.toMatchObject({domain:'GUIA',id:'10',hotelId:null});
    await expect(service.target('applicationHotel',{applicationId:'30'},admin)).resolves.toMatchObject({domain:'HOTEL',id:'20'});
    await expect(service.target('applicationRoom',{applicationId:'30',roomId:'40'},admin)).resolves.toMatchObject({domain:'QUARTO',id:'40'});
    expect(repo.manager).not.toHaveBeenCalled();
  });
  test('gestor sem vinculo, quarto de outro hotel e solicitacao alheia viram 404 (IDOR)',async()=>{
    repo.activeUser.mockResolvedValue(gestor);repo.manager.mockResolvedValue(false);
    await expect(service.target('managedHotel',{hotelId:'20'},gestor)).rejects.toMatchObject({status:404});
    repo.manager.mockResolvedValue(true);
    await expect(service.target('managedRoom',{hotelId:'20',roomId:'99'},gestor)).rejects.toMatchObject({status:404});
    repo.activeUser.mockResolvedValue(cliente);repo.application.mockResolvedValue({id_usuario:'8',id_hotel:'20',vinculo_concedido:0});
    await expect(service.target('applicationHotel',{applicationId:'30'},cliente)).rejects.toMatchObject({status:404});
    repo.application.mockResolvedValue(null);
    await expect(service.target('applicationHotel',{applicationId:'30'},cliente)).rejects.toMatchObject({status:404});
  });
  test('cadastro inexistente e contexto interno invalido',async()=>{
    repo.activeUser.mockResolvedValue(admin);repo.parent.mockResolvedValue(null);
    await expect(service.target('managedHotel',{hotelId:'20'},admin)).rejects.toMatchObject({status:404});
    repo.activeUser.mockResolvedValue(user);repo.ownGuide.mockResolvedValue(null);
    await expect(service.target('ownGuide',{},user)).rejects.toMatchObject({status:404});
    await expect(service.target('outro',{},user)).rejects.toThrow('Contexto interno');
  });
  test('ADMIN envia a segunda foto de hotel em rascunho e ela nao vira capa',async()=>{
    repo.activeUser.mockResolvedValue(admin);let version=4;
    repo.parent.mockImplementation(async()=>({...hotel,versao:version}));repo.touch.mockImplementation(async()=>{version++;});
    photos=[{id:'1',parent_id:'20',principal:1,ordem:0}];repo.insert.mockImplementation(async(_d,id,data)=>{photos.push({id:'2',parent_id:id,...data});return '2';});
    const result=await service.upload('managedHotel',{hotelId:'20'},admin,{versao_esperada:4},await jpeg());
    expect(result).toMatchObject({versao_recurso:5,foto:{id:'2',principal:false,ordem:1,dominio:'HOTEL'}});
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({event:'HOTEL_FOTO_ADICIONADA',hotelId:'20'}),expect.any(Object));
  });
});

describe('lista, limite, capa, ordem e remocao',()=>{
  const row=(id,extra={})=>({id,parent_id:'10',legenda:null,principal:false,ordem:Number(id)-1,storage_key:null,...extra});
  test('lista fotos do cadastro com a versao atual',async()=>{
    photos=[row('1',{principal:true})];
    await expect(service.list('ownGuide',{},user)).resolves.toMatchObject({items:[{id:'1',principal:true,url_leitura:null}],versao_recurso:2});
  });
  test('11a foto e recusada e o arquivo processado e apagado',async()=>{
    photos=Array.from({length:10},(_v,i)=>row(String(i+1)));
    const unlink=jest.spyOn(fs,'unlink');
    await expect(service.upload('ownGuide',{},user,{versao_esperada:2},await jpeg())).rejects.toMatchObject({status:409,code:'LIMITE_FOTOS'});
    expect(unlink).toHaveBeenCalledTimes(2);unlink.mockRestore();
    expect(audit.independent).toHaveBeenCalledWith(expect.objectContaining({event:'GUIA_FOTO_ADICIONADA',result:'FALHA',reason:'LIMITE_FOTOS'}));
  });
  test('corpo invalido e recusado antes de processar',async()=>{
    await expect(service.upload('ownGuide',{},user,{versao_esperada:'x'},await jpeg())).rejects.toMatchObject({status:422});
  });
  test('define capa e move a foto mantendo uma unica capa',async()=>{
    photos=[row('1',{principal:true}),row('2'),row('3')];
    await service.patch('ownGuide',{photoId:'3'},user,{versao_esperada:2,principal:true,ordem:0});
    expect(repo.clearCovers).toHaveBeenCalled();
    const updates=repo.update.mock.calls.map(([,id,data])=>[id,data.ordem,data.principal]);
    expect(updates).toEqual([['3',0,true],['1',1,false],['2',2,false]]);
  });
  test('capa nao pode ser desmarcada e foto inexistente e 404',async()=>{
    photos=[row('1',{principal:true})];
    await expect(service.patch('ownGuide',{photoId:'1'},user,{versao_esperada:2,principal:false})).rejects.toMatchObject({status:422,code:'CAPA_OBRIGATORIA'});
    await expect(service.patch('ownGuide',{photoId:'5'},user,{versao_esperada:2,legenda:'x'})).rejects.toMatchObject({status:404});
  });
  test('remover a capa promove a primeira restante',async()=>{
    photos=[row('1',{principal:true}),row('2'),row('3')];
    await expect(service.remove('ownGuide',{photoId:'1'},user,{versao_esperada:2})).resolves.toMatchObject({versao_recurso:3});
    expect(repo.remove).toHaveBeenCalledWith('GUIA','1',expect.any(Object));
    expect(repo.update.mock.calls.map(([,id,data])=>[id,data.ordem,data.principal])).toEqual([['2',0,true],['3',1,false]]);
    await expect(service.remove('ownGuide',{photoId:'9'},user,{versao_esperada:3})).rejects.toMatchObject({status:404});
  });
  test('falha ao registrar a falha na auditoria vira 503',async()=>{
    photos=[row('1',{principal:true})];audit.independent.mockRejectedValueOnce(Error('fora'));
    await expect(service.remove('ownGuide',{photoId:'9'},user,{versao_esperada:2})).rejects.toMatchObject({status:503,code:'AUDITORIA_INDISPONIVEL'});
  });
});

describe('leitura publica e privada',()=>{
  test('cadastro nao publicado nao tem galeria publica; publicado lista so fotos com arquivo',async()=>{
    parent.estado_publicacao='RASCUNHO';
    await expect(service.publicPhotos('GUIA','10')).rejects.toMatchObject({status:404});
    parent.estado_publicacao='APROVADA';photos=[{id:'1',parent_id:'10',principal:true,ordem:0,storage_key:null}];
    await expect(service.publicPhotos('GUIA','10')).resolves.toMatchObject({items:[]});
  });
  test('ADMIN, gestor vinculado e dono da solicitacao leem foto de hotel em rascunho',async()=>{
    const processed=await service.processImage(await jpeg());photos=[{id:'1',parent_id:'20',...processed}];
    repo.parent.mockImplementation(async()=>({id_hotel:'20',status:'ATIVO',estado_publicacao:'RASCUNHO',versao:1}));
    repo.activeUser.mockResolvedValue({id_usuario:'9',tipo_usuario:'ADMIN',status:'ATIVO'});
    await expect(service.read('HOTEL','1',{id_usuario:'9'})).resolves.toMatchObject({isPublic:false});
    repo.activeUser.mockResolvedValue({id_usuario:'5',tipo_usuario:'GESTOR_HOSPEDAGEM',status:'ATIVO'});repo.manager.mockResolvedValue(true);
    await expect(service.read('HOTEL','1',{id_usuario:'5'},true)).resolves.toMatchObject({isPublic:false});
    repo.activeUser.mockResolvedValue({id_usuario:'7',tipo_usuario:'CLIENTE',status:'ATIVO'});repo.ownUnlinkedApplication.mockResolvedValue(false);
    await expect(service.read('HOTEL','1',{id_usuario:'7'})).rejects.toMatchObject({status:404});
    repo.ownUnlinkedApplication.mockResolvedValue(true);
    await expect(service.read('HOTEL','1',{id_usuario:'7'})).resolves.toMatchObject({isPublic:false});
  });
  test('quarto so e publico com hotel publicado; foto sem arquivo e 404',async()=>{
    photos=[{id:'1',parent_id:'40',storage_key:null}];
    await expect(service.read('QUARTO','1')).rejects.toMatchObject({status:404});
    repo.parent.mockImplementation(async domain=>domain==='QUARTO'?{id_tipo_quarto:'40',id_hotel:'20',status:'DISPONIVEL',estado_publicacao:'APROVADA',versao:1}:null);
    await expect(service.publicPhotos('QUARTO','40')).rejects.toMatchObject({status:404});
  });
});
