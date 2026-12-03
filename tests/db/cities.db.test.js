'use strict';
// Dados fictícios em MySQL isolado. Nenhuma escrita ou chamada financeira remota.
const request=require('supertest'),{randomUUID}=require('crypto');
const pool=require('../../src/config/database'),app=require('../../src/app');
const {hashPassword}=require('../../src/utils/security');
const occurrences=require('../../src/services/occurrence.service'),penalties=require('../../src/services/penalty.service');
const run=process.env.RUN_DB_TESTS==='1';
const nonce=randomUUID();const day=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10);
// Nomes exclusivos: o teste pode ser repetido sem colidir com dados de outras suítes.
const cityName=`São Paulo ${nonce.slice(0,8)}`,cityKey=`sao paulo ${nonce.slice(0,8)}`;
const fixtureCity=name=>`${name} ${nonce.slice(0,8)}`;
let admin,client;const hotels={},rooms={};
function cpf(n){let text=String(800000000+Math.floor(Math.random()*90000000)+n).slice(0,9);for(const weight of [10,11]){let sum=0;for(let i=0;i<text.length;i++)sum+=Number(text[i])*(weight-i);const d=11-sum%11;text+=d>=10?'0':String(d);}return text;}
async function hotel(name,city,uf='SP',extra={}) {
  const [h]=await pool.execute('INSERT INTO tb_hotel (nome,status,estado_publicacao) VALUES (?,?,?)',[`${name}-${nonce}`,extra.status||'ATIVO','APROVADA']);const id=String(h.insertId);hotels[name]=id;
  await pool.execute("INSERT INTO tb_endereco (id_hotel,rua,numero,bairro,cidade,estado,cep) VALUES (?,'Rua ficticia','1','Centro',?,?,'01001000')",[id,fixtureCity(city),uf]);
  if(!extra.noRoom){const [q]=await pool.execute("INSERT INTO tb_tipo_quarto (id_hotel,nome,tipo,capacidade,valor_diaria,quantidade_disponivel,status,estado_publicacao) VALUES (?,'Quarto ficticio','STANDARD',2,?,?, 'DISPONIVEL',?)",[id,extra.price??'100.00',extra.quantity??1,extra.publication||'APROVADA']);rooms[name]=String(q.insertId);}
}
(run?describe:describe.skip)('Cidades com oferta elegível (MySQL real)',()=>{
  beforeAll(async()=>{
    const hash=await hashPassword('CidadesFicticias#2026');
    for(const [type,n] of [['ADMIN',1],['CLIENTE',2]]){const [u]=await pool.execute('INSERT INTO tb_usuario (nome,email,senha_hash,cpf,tipo_usuario) VALUES (?,?,?,?,?)',['Teste',`${nonce}-${n}@example.test`,hash,cpf(n),type]);const who={id_usuario:String(u.insertId),tipo_usuario:type,status:'ATIVO'};if(type==='ADMIN')admin=who;else client=who;}
    await hotel('a','São  Paulo');await hotel('b','sao paulo');await hotel('c','São Paulo','MG');
    await hotel('sem-quarto','Fantasma',undefined,{noRoom:true});await hotel('sem-vaga','Sem vaga',undefined,{quantity:0});
    await hotel('sem-preco','Sem preco',undefined,{price:'0.00'});await hotel('rascunho','Rascunho',undefined,{publication:'RASCUNHO'});
    await hotel('inativo','Inativo',undefined,{status:'INATIVO'});await hotel('restrito','Restrito');
    const o=await occurrences.create(client,{tipo_alvo:'HOTEL',id_alvo:hotels.restrito,tipo_ocorrencia:'TESTE',descricao:'Caso ficticio validado no teste'});
    const reviewed=await occurrences.review(admin,o.id_ocorrencia,{versao_esperada:1,status:'PROCEDENTE',analise:'Analise humana ficticia do teste'});
    await penalties.apply(admin,o.id_ocorrencia,{versao_esperada:reviewed.versao,tipo:'BLOQUEIO',motivo:'Restricao ficticia validada no teste'});
  });
  afterAll(()=>pool.end());
  test('cidades, sugestões e resultado concordam sobre publicação, preço, estoque e restrição',async()=>{
    const r=await request(app).get('/api/v1/hoteis/cidades?limit=100');expect(r.status).toBe(200);
    expect(r.body.data.items.find(c=>c.chave===`${cityKey}|SP`)).toMatchObject({hoteis:2,cidade:cityName,uf:'SP'});
    expect(r.body.data.items.find(c=>c.chave===`${cityKey}|MG`)).toMatchObject({hoteis:1});
    for(const name of ['Fantasma','Sem vaga','Sem preco','Rascunho','Inativo','Restrito']){
      expect(r.body.data.items.some(c=>c.cidade===fixtureCity(name))).toBe(false);
      expect((await request(app).get(`/api/v1/hoteis/destinos?q=${encodeURIComponent(fixtureCity(name))}`)).body.data).toEqual([]);
    }
    const hotelsResponse=await request(app).get(`/api/v1/hoteis?cidade=${encodeURIComponent(cityKey)}&uf=sp`);expect(hotelsResponse.status).toBe(200);expect(hotelsResponse.body.data.map(h=>h.id_hotel)).toEqual(expect.arrayContaining([hotels.a,hotels.b]));
    expect(hotelsResponse.body.data.some(h=>h.id_hotel===hotels.c)).toBe(false);expect(hotelsResponse.body.data[0].oferta).toMatchObject({valor_diaria:'100.00',total:null});
  });
  test('UF no autocomplete elimina escolha ambígua e endereço/contato não vazam no DTO',async()=>{
    const r=await request(app).get(`/api/v1/hoteis/destinos?q=${encodeURIComponent(cityKey)}&uf=SP`);expect(r.status).toBe(200);expect(r.body.data.length).toBeGreaterThan(0);expect(r.body.data.every(c=>c.uf==='SP')).toBe(true);
    expect(JSON.stringify(r.body)).not.toMatch(/Rua ficticia|01001000|senha|token|example.test/);
  });
  test('paginação não perde nem repete cidades agrupadas no banco',async()=>{
    const all=(await request(app).get('/api/v1/hoteis/cidades?limit=100')).body.data;
    const first=(await request(app).get('/api/v1/hoteis/cidades?limit=1')).body.data;
    const second=(await request(app).get('/api/v1/hoteis/cidades?limit=1&offset=1')).body.data;
    expect(first.total).toBe(all.total);expect(first.hasMore).toBe(true);
    expect([...first.items,...second.items]).toEqual(all.items.slice(0,2));
  });
  test('ocupação por datas remove a cidade só quando não resta nenhuma oferta',async()=>{
    const [r]=await pool.execute(`INSERT INTO tb_reserva (id_usuario,id_status_reserva,codigo_confirmacao,checkin,checkout,quantidade_hospedes,valor_total)
      SELECT ?,id_status_reserva,?,?,?,2,200 FROM tb_status_reserva WHERE codigo='CONFIRMADA'`,[client.id_usuario,nonce.slice(0,24),day(20),day(22)]);
    for(const name of ['a','b'])await pool.execute('INSERT INTO tb_item_reserva (id_reserva,id_tipo_quarto,quantidade,valor_diaria,valor_total) VALUES (?,?,1,100,200)',[String(r.insertId),rooms[name]]);
    const query=`checkin=${day(20)}&checkout=${day(22)}`;
    const cities=await request(app).get(`/api/v1/hoteis/cidades?limit=100&${query}`);expect(cities.status).toBe(200);expect(cities.body.data.items.some(c=>c.chave===`${cityKey}|SP`)).toBe(false);
    expect(cities.body.data.items.some(c=>c.chave===`${cityKey}|MG`)).toBe(true);
    const next=await request(app).get(`/api/v1/hoteis?cidade=${encodeURIComponent(cityKey)}&uf=SP&${query}`);expect(next.body.data).toEqual([]);
  });
});
