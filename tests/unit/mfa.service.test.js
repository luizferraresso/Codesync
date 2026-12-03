'use strict';
const crypto=require('node:crypto');
let mockUser,mockRow,mockNow,mockCode;
const mockRecord=jest.fn(),mockIndependent=jest.fn();
const mockSend=jest.fn(async(_to,code)=>{mockCode=code;});
const mockTx={execute:jest.fn(async(sql,values)=>{
  if(sql.includes('SELECT id_usuario,email,status,token_version'))return [[mockUser]];
  if(sql.includes('SELECT * FROM tb_usuario_mfa_email'))return [[mockRow]];
  if(sql.startsWith('INSERT INTO')){mockRow={attempts:0,attempt_until:0,last_sent:0};return [{affectedRows:1}];}
  if(sql.includes('SET challenge_hash=')){
    [mockRow.challenge_hash,mockRow.code_mac,mockRow.challenge_expires,mockRow.challenge_version,mockRow.last_sent]=values;return [{affectedRows:1}];
  }
  if(sql.includes('SET attempts=?,attempt_until=?')){[mockRow.attempts,mockRow.attempt_until]=values;return [{affectedRows:1}];}
  if(sql.includes('SET attempts=0')){Object.assign(mockRow,{attempts:0,attempt_until:0,challenge_hash:null,code_mac:null,challenge_expires:null,challenge_version:null});return [{affectedRows:1}];}
  throw new Error('SQL inesperado: '+sql);
})};
jest.mock('../../src/config/env',()=>({MFA_ENCRYPTION_KEY:'ab'.repeat(32),JWT_EXPIRES_IN:'1h'}));
jest.mock('../../src/config/database',()=>({execute:jest.fn(async(sql,values)=>{
  if(sql.startsWith('UPDATE')){if(mockRow?.challenge_hash?.equals(values[1]))Object.assign(mockRow,{challenge_hash:null,code_mac:null});return [{affectedRows:1}];}
  return [[...(mockRow?.challenge_hash?.equals(values[0])?[{id_usuario:'16'}]:[])]];
})}));
jest.mock('../../src/repositories/user.repository',()=>({byId:jest.fn(async()=>({id_usuario:'16',tipo_usuario:'ADMIN',status:'ATIVO'}))}));
jest.mock('../../src/audit/transaction',()=>({run:fn=>fn(mockTx)}));
jest.mock('../../src/audit/context',()=>({failed:new WeakSet(),setActor:jest.fn()}));
jest.mock('../../src/services/domain-audit.service',()=>({record:(...args)=>mockRecord(...args),independent:(...args)=>mockIndependent(...args)}));
jest.mock('../../src/services/mfa-mail.service',()=>({sendCode:(...args)=>mockSend(...args)}));
jest.mock('../../src/utils/security',()=>({signToken:jest.fn((_user,verified)=>{if(verified!==true)throw Error('MFA ausente');return 'token-test';})}));
const mfa=require('../../src/services/mfa.service');
const {signToken}=require('../../src/utils/security');
beforeEach(()=>{
  jest.clearAllMocks();mockNow=1700000000000;jest.spyOn(Date,'now').mockImplementation(()=>mockNow);
  mockUser={id_usuario:'16',email:'teste@example.com',status:'ATIVO',token_version:0};mockRow=null;mockCode=null;
});
afterEach(()=>jest.restoreAllMocks());
const wrong=()=>mockCode==='000000'?'000001':'000000';
test('conta sem cadastro MFA recebe código no email; token só após verificar; uso único',async()=>{
  const initial=await mfa.begin(mockUser);
  expect(initial).not.toHaveProperty('token');expect(initial).not.toHaveProperty('code');expect(mockCode).toMatch(/^\d{6}$/);
  expect(mockSend).toHaveBeenCalledWith(mockUser.email,mockCode);expect(signToken).not.toHaveBeenCalled();
  expect(mockRow.code_mac).not.toEqual(crypto.createHash('sha256').update(mockCode).digest());
  expect((await mfa.verify({challenge:initial.challenge,code:mockCode})).token).toBe('token-test');
  await expect(mfa.verify({challenge:initial.challenge,code:mockCode})).rejects.toMatchObject({code:'MFA_INVALIDO'});
});
test('limita envios por conta e invalida desafio anterior',async()=>{
  const first=await mfa.begin(mockUser);await expect(mfa.begin(mockUser)).rejects.toMatchObject({code:'MUITAS_TENTATIVAS'});
  mockNow+=60001;const next=await mfa.begin(mockUser);expect(next.challenge).not.toBe(first.challenge);
  await expect(mfa.verify({challenge:first.challenge,code:mockCode})).rejects.toMatchObject({code:'MFA_INVALIDO'});
  expect(mockSend).toHaveBeenCalledTimes(2);
});
test('bloqueio por conta após 5 erros persiste mesmo com novo login',async()=>{
  const initial=await mfa.begin(mockUser);
  for(let i=0;i<5;i++)await expect(mfa.verify({challenge:initial.challenge,code:wrong()})).rejects.toMatchObject({code:i===4?'MUITAS_TENTATIVAS':'MFA_INVALIDO'});
  mockNow+=60001;await expect(mfa.begin(mockUser)).rejects.toMatchObject({code:'MUITAS_TENTATIVAS'});expect(signToken).not.toHaveBeenCalled();
});
test('expiração e troca de senha invalidam desafio',async()=>{
  const first=await mfa.begin(mockUser);mockNow+=300001;
  await expect(mfa.verify({challenge:first.challenge,code:mockCode})).rejects.toMatchObject({code:'MFA_INVALIDO'});
  const next=await mfa.begin(mockUser);mockUser.token_version++;
  await expect(mfa.verify({challenge:next.challenge,code:mockCode})).rejects.toMatchObject({code:'MFA_INVALIDO'});
  expect(signToken).not.toHaveBeenCalled();
});
test('falha de envio não libera acesso e revoga desafio',async()=>{
  mockSend.mockRejectedValueOnce(new Error('SES indisponível'));
  await expect(mfa.begin(mockUser)).rejects.toMatchObject({code:'MFA_ENVIO_FALHOU'});
  expect(mockRow.challenge_hash).toBeNull();expect(signToken).not.toHaveBeenCalled();
});
