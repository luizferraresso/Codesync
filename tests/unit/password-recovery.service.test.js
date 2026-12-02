'use strict';
jest.mock('../../src/repositories/password-recovery.repository',()=>Object.fromEntries(
  ['userByEmail','revoke','create','find','lockUser','lockToken','keyOwner','changePassword','consume'].map(name=>[name,jest.fn()])));
jest.mock('../../src/services/domain-audit.service',()=>({record:jest.fn(),independent:jest.fn()}));
const {randomUUID}=require('node:crypto');
const factory=require('../../src/services/password-recovery.service');
const schemas=require('../../src/validators/password-recovery.schemas');
let repo,audit,service,sent,scheduled;
const stamp=Date.UTC(2026,11,1,12),token='A'.repeat(43),password='SomenteTestes#2026';
beforeEach(()=>{
  repo=Object.fromEntries(['userByEmail','revoke','create','find','lockUser','lockToken','keyOwner','changePassword','consume'].map(name=>[name,jest.fn()]));
  audit={record:jest.fn(),independent:jest.fn().mockResolvedValue({eventId:'error'})};sent=[];scheduled=[];
  service=factory.createService({repository:repo,audit,transaction:{run:fn=>fn({execute:jest.fn()})},now:()=>stamp,
    hashPassword:jest.fn().mockResolvedValue('HASH_APENAS_MOCK'),sendMail:async message=>sent.push(message),schedule:fn=>scheduled.push(fn)});
  repo.lockUser.mockResolvedValue({id_usuario:'7',email:'teste@example.test',tipo_usuario:'CLIENTE',status:'ATIVO'});
  repo.find.mockResolvedValue({id_usuario:'7'});repo.lockToken.mockResolvedValue({id_recuperacao:'request',id_usuario:'7',expira_em:'2026-12-01 12:20:00',usado_em:null,revogado_em:null});
});
test('cadastro existente e inexistente retornam a mesma mensagem sem token',async()=>{
  repo.userByEmail.mockResolvedValueOnce({id_usuario:'7',email:'teste@example.test',status:'ATIVO'}).mockResolvedValueOnce(null);
  const first=await service.requestRecovery({email:'teste@example.test'}),second=await service.requestRecovery({email:'ausente@example.test'});
  expect(first).toEqual(second);expect(JSON.stringify(first)).not.toMatch(/token|senha_hash/);expect(repo.create).toHaveBeenCalledTimes(1);
  const stored=repo.create.mock.calls[0][0];expect(Buffer.isBuffer(stored.hash)).toBe(true);expect(stored.hash.length).toBe(32);expect(stored).not.toHaveProperty('token');
  expect(sent).toHaveLength(0);expect(scheduled).toHaveLength(1);await scheduled[0]();expect(sent[0].token).toHaveLength(43);
});
test('pedido e auditoria confirmam antes de agendar email',async()=>{
  const order=[];repo.userByEmail.mockResolvedValue({id_usuario:'7',email:'teste@example.test',status:'ATIVO'});
  audit.record.mockImplementation(async()=>{order.push('audit');});
  const local=factory.createService({repository:repo,audit,transaction:{run:async fn=>{const result=await fn({});order.push('commit');return result;}},schedule:()=>order.push('mail'),now:()=>stamp});
  await local.requestRecovery({email:'teste@example.test'});expect(order).toEqual(['audit','commit','mail']);
});
test('recuperacao nao cria token para conta bloqueada',async()=>{
  repo.userByEmail.mockResolvedValue({id_usuario:'7',email:'teste@example.test',status:'BLOQUEADO'});
  await service.requestRecovery({email:'teste@example.test'});expect(repo.create).not.toHaveBeenCalled();expect(scheduled).toHaveLength(0);
});
test('limita por HMAC sem guardar email cru na chave de limitacao',async()=>{
  expect(factory.accountKey('teste@example.test')).toMatch(/^[a-f0-9]{64}$/);
  for(let i=0;i<4;i++)await service.requestRecovery({email:'teste@example.test'});
  expect(repo.userByEmail).toHaveBeenCalledTimes(3);expect(audit.independent).toHaveBeenCalledWith(expect.objectContaining({event:'RECUPERACAO_RECUSADA',reason:'MUITAS_TENTATIVAS'}));
});
test('reseta em uma transacao com auditoria sem senha/hash/token nos diffs',async()=>{
  await service.resetPassword({token,nova:password,confirmacao:password},randomUUID());
  expect(repo.changePassword).toHaveBeenCalledWith('7','HASH_APENAS_MOCK',expect.any(Object));expect(repo.consume).toHaveBeenCalled();
  expect(audit.record).toHaveBeenCalledWith({event:'SENHA_RECUPERADA',entityId:'7',subjectId:'7',safeChanges:{}},expect.any(Object));
});
test.each(['expirado','revogado','consumido'])('recusa token %s sem modificar senha',async kind=>{
  const record={id_recuperacao:'request',id_usuario:'7',expira_em:'2026-12-01 12:20:00',usado_em:null,revogado_em:null};
  if(kind==='expirado')record.expira_em='2026-12-01 11:59:59';else if(kind==='revogado')record.revogado_em='2026-12-01 11:59:59';else record.usado_em='2026-12-01 11:59:59';
  repo.lockToken.mockResolvedValue(record);
  await expect(service.resetPassword({token,nova:password,confirmacao:password},randomUUID())).rejects.toMatchObject({status:400});
  expect(repo.changePassword).not.toHaveBeenCalled();expect(audit.independent).toHaveBeenCalledWith(expect.objectContaining({event:'RECUPERACAO_RECUSADA',result:'NEGADO'}));
});
test('replay com mesma chave e corpo nao altera senha novamente',async()=>{
  const key=randomUUID(),body={token,nova:password,confirmacao:password};
  repo.lockToken.mockResolvedValue({id_recuperacao:'request',id_usuario:'7',usado_em:'2026-12-01 12:00:00',idempotency_key:key,payload_fingerprint:factory.fingerprint(body)});
  await expect(service.resetPassword(body,key)).resolves.toHaveProperty('message');expect(repo.changePassword).not.toHaveBeenCalled();
});
test('falha da auditoria e propagada e nao agenda email de sucesso',async()=>{
  audit.record.mockRejectedValueOnce(Error('indisponivel'));
  await expect(service.resetPassword({token,nova:password,confirmacao:password},randomUUID())).rejects.toMatchObject({status:503});expect(scheduled).toHaveLength(0);
});
test('schema recusa senha diferente, CPF e excesso de bytes UTF-8',()=>{
  expect(schemas.request.safeParse({email:'teste@example.test',cpf:'NAO_ENVIAR'}).success).toBe(false);
  expect(schemas.reset.safeParse({token,nova:password,confirmacao:'OutraSenha#2026'}).success).toBe(false);
  expect(schemas.reset.safeParse({token,nova:'a'.repeat(71)+'é',confirmacao:'a'.repeat(71)+'é'}).success).toBe(false);
});
