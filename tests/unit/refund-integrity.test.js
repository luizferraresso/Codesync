'use strict';
const {verifyPayment,dto}=require('../../src/services/refund.service');
const expected={transacao_externa_id:'42',id_pagamento:'7',valor_centavos:'10000',live_mode:0,recebedor_id:'555'};
const payment={id:'42',external_reference:'hj-pag-7',transaction_amount:100,currency_id:'BRL',live_mode:false,collector_id:'555'};
test.each([100.001,99.999,'100.00',null,NaN,Infinity])('valor do provedor %s nao e arredondado/coagido para um total valido',transaction_amount=>{
  expect(()=>verifyPayment({...payment,transaction_amount},expected)).toThrow('Pagamento exige conciliacao');
});
test('valor exato em centavos confere e DTO nao inclui dados externos',()=>{
  expect(()=>verifyPayment(payment,expected)).not.toThrow();
  const result=dto({id_estorno:'8',transacao_externa_id:'42',chave_provedor:'privado',recebedor_id:'555',refund_externo_id:'9'});
  expect(result.id_estorno).toBe('8');expect(result).not.toHaveProperty('chave_provedor');expect(result).not.toHaveProperty('transacao_externa_id');expect(dto(null)).toBeNull();
});
