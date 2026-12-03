'use strict';
jest.mock('../../src/repositories/search.repository',()=>({candidates:jest.fn(),PAGE_SIZE:1000}));
const repository=require('../../src/repositories/search.repository'),search=require('../../src/services/search.service');
test('cidade e resultado após o antigo limite 5000 não desaparecem; paginação de quartos não duplica hotéis',async()=>{
  const rows=Array.from({length:6001},(_,i)=>({id_tipo_quarto:String(i+1),id_hotel:i<6000?'1':'9007199254740997',nome:i<6000?'Primeiro':'Último',status:'ATIVO',localizacao_cidade:i<6000?'Cidade A':'Cidade Z',localizacao_uf:'MG',capacidade:2,valor_diaria:'10.00',quantidade_disponivel:1,quarto_nome:'Duplo'}));
  repository.candidates.mockImplementation(async(_q,after)=>rows.filter(row=>BigInt(row.id_tipo_quarto)>BigInt(after)).slice(0,1000));
  const page=await search.cities(null,{limit:1,offset:1});expect(page).toMatchObject({total:2,hasMore:false,items:[{cidade:'Cidade Z',hoteis:1}]});expect(repository.candidates).toHaveBeenCalledTimes(7);
  const hotels=await search.search(null,{});expect(hotels[0].id_hotel).toBe('9007199254740997');
});
