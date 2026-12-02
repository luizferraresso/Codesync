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
  await expect(service.processImage({buffer:large})).rejects.toMatchObject({status:415});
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
