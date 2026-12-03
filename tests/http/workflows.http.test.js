'use strict';
jest.mock('../../src/repositories/user.repository');
jest.mock('../../src/services/refund.service',()=>({request:jest.fn(),get:jest.fn(),list:jest.fn(),decide:jest.fn(),execute:jest.fn()}));
jest.mock('../../src/services/penalty.service',()=>({apply:jest.fn(),revoke:jest.fn(),list:jest.fn()}));
jest.mock('../../src/services/domain-audit.service',()=>({independent:jest.fn(async()=>{})}));
const request=require('supertest');
const users=require('../../src/repositories/user.repository');
const refunds=require('../../src/services/refund.service');
const penalties=require('../../src/services/penalty.service');
const {signToken}=require('../../src/utils/security');
const app=require('../../src/app');
const actor={id_usuario:'994',tipo_usuario:'ADMIN',status:'ATIVO',token_version:0};
const auth=()=>({Authorization:`Bearer ${signToken(actor,true)}`});
const reason='Justificativa humana do caso ficticio';
beforeEach(()=>{jest.clearAllMocks();users.byId.mockResolvedValue({...actor});});
test('fila e mutacoes exigem login e GET nao executa estorno',async()=>{
  expect((await request(app).get('/api/v1/admin/estornos')).status).toBe(401);
  refunds.get.mockResolvedValue({decisao:'SOLICITADA'});
  const result=await request(app).get('/api/v1/reservas/8/estorno').set(auth());expect(result.status).toBe(200);expect(refunds.execute).not.toHaveBeenCalled();
});
test.each(['CLIENTE','GUIA','GESTOR_HOSPEDAGEM','OPERADOR_SAC'])('perfil %s nao valida/aplica/revoga nem executa devolucao',async tipo_usuario=>{
  users.byId.mockResolvedValue({...actor,tipo_usuario});
  for(const path of ['/ocorrencias/8/penalidades','/admin/penalidades/8/revogar','/admin/estornos/8/decisao','/admin/estornos/8/executar','/admin/estornos/8/conciliar']){
    expect((await request(app).post(`/api/v1${path}`).set(auth()).send({})).status).toBe(403);
  }
  expect(penalties.apply).not.toHaveBeenCalled();expect(refunds.execute).not.toHaveBeenCalled();
});
test('ADMIN ativo aplica com versao; analista/data/alvo forjados sao recusados',async()=>{
  const body={versao_esperada:2,tipo:'BLOQUEIO',motivo:reason};penalties.apply.mockResolvedValue({id_penalidade:'10'});
  expect((await request(app).post('/api/v1/ocorrencias/8/penalidades').set(auth()).send(body)).status).toBe(200);
  expect(penalties.apply).toHaveBeenCalledWith(expect.objectContaining({id_usuario:'994'}),'8',body);
  for(const extra of [{id_alvo:'99'},{id_analista:'99'},{data_aplicacao:'2026-12-01'},{resultado:'PROCEDENTE'}])expect((await request(app).post('/api/v1/ocorrencias/8/penalidades').set(auth()).send({...body,...extra})).status).toBe(422);
});
test('id externo, valor, destino e token nao sao aceitos na solicitacao',async()=>{
  for(const extra of [{valor:1},{payment_id:'123'},{token:'falso'},{destino:'outro'}])expect((await request(app).post('/api/v1/reservas/8/estorno').set(auth()).send({motivo:reason,...extra})).status).toBe(422);
  expect(refunds.request).not.toHaveBeenCalled();
});
test('execucao e conciliacao sao POSTs explicitos separados',async()=>{
  refunds.execute.mockResolvedValue({execucao:'RESULTADO_DESCONHECIDO'});
  expect((await request(app).post('/api/v1/admin/estornos/8/executar').set(auth()).send({})).status).toBe(200);
  expect(refunds.execute).toHaveBeenLastCalledWith(expect.anything(),'8');
  expect((await request(app).post('/api/v1/admin/estornos/8/conciliar').set(auth()).send({})).status).toBe(200);
  expect(refunds.execute).toHaveBeenLastCalledWith(expect.anything(),'8',true);
});
test('ADMIN inativo nao atua mesmo com token anterior valido',async()=>{
  users.byId.mockResolvedValue({...actor,status:'INATIVO'});expect((await request(app).post('/api/v1/admin/estornos/8/executar').set(auth()).send({})).status).toBe(401);expect(refunds.execute).not.toHaveBeenCalled();
});
