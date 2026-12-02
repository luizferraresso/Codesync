import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loginDestination} from '../src/lib/navigation.ts';

test('retorno do login aceita somente telas internas conhecidas',()=>{
  for(const path of ['/hotel','/hotel/cadastrar','/hotel/solicitacoes/12','/hotel/gerenciar/7','/guia','/app/admin/cadastros/HOTEL/7','/app/profile'])assert.equal(loginDestination(path),path);
  for(const path of ['https://example.test','//example.test','/hotel/../admin','/app/profile?next=https://example.test','/app/desconhecido','javascript:alert(1)',null])assert.equal(loginDestination(path),'/app/home');
});
