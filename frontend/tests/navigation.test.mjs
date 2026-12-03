import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loginDestination} from '../src/lib/navigation.ts';

test('retorno do login aceita somente telas internas conhecidas',()=>{
  for(const path of ['/hotel','/hotel/cadastrar','/hotel/solicitacoes/12','/hotel/gerenciar/7','/guia','/app/admin/cadastros/HOTEL/7','/app/profile','/app/payment-status?reserva=12','/app/booking?quarto=9'])assert.equal(loginDestination(path),path);
  for(const path of ['https://example.test','//example.test','/hotel/../admin','/app/profile?next=https://example.test','/app/desconhecido','javascript:alert(1)','/app/payment-status?reserva=12&x=1','/app/payment-status?reserva=0','/app/booking?quarto=9#x',null])assert.equal(loginDestination(path),'/app/home');
});

test('favorito retorna à cidade e preserva filtros depois do login',()=>{
  assert.equal(loginDestination('/app/home?cidade=Ubatuba&uf=SP&hospedes=2'),'/app/home?cidade=Ubatuba&uf=SP&hospedes=2');
  for(const path of ['/app/home?next=https://example.test','/app/home?cidade=A&cidade=B','/app/home?checkin=2020-01-01','/app/home?cidade=Ubatuba&uf=X1'])assert.equal(loginDestination(path),'/app/home');
});

test('reserva do visitante mantém quarto, datas e hóspedes após login, com parâmetros estritos',()=>{
  const day=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10);
  const path=`/app/booking?quarto=9&checkin=${day(10)}&checkout=${day(12)}&hospedes=3`;
  assert.equal(loginDestination(path),path);
  for(const suffix of ['&next=https://example.test','&quarto=10','&hospedes=1'])assert.equal(loginDestination(path+suffix),'/app/home');
  for(const value of ['/app/booking?quarto=0','/app/booking?quarto=9&checkin=2020-01-01','/app/booking?quarto=9&cidade=Ubatuba'])assert.equal(loginDestination(value),'/app/home');
});
