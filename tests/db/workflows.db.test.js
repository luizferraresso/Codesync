'use strict';
// Banco real isolado; rede financeira inteiramente simulada.
jest.mock('../../src/config/env',()=>({...jest.requireActual('../../src/config/env'),PAYMENTS_ENABLED:true,MP_EXPECTED_LIVE_MODE:false,MP_EXPECTED_COLLECTOR_ID:'555'}));
jest.mock('../../src/integrations/mercadopago.client',()=>({getPayment:jest.fn(),searchPayments:jest.fn(),listRefunds:jest.fn(),getRefund:jest.fn(),createRefund:jest.fn(),createPreference:jest.fn()}));
const pool=require('../../src/config/database');
const mp=require('../../src/integrations/mercadopago.client');
const refunds=require('../../src/services/refund.service');
const penalties=require('../../src/services/penalty.service');
const occurrences=require('../../src/services/occurrence.service');
const restrictions=require('../../src/services/restriction.service');
const checkout=require('../../src/services/checkout.service');
const reservations=require('../../src/services/reservation.service');
const audit=require('../../src/services/domain-audit.service');
const context=require('../../src/audit/context');
const {randomUUID}=require('crypto');
const {hashPassword}=require('../../src/utils/security');
const {ApiError}=require('../../src/utils/errors');
const run=process.env.RUN_DB_TESTS==='1';
const nonce=randomUUID();const cpfSeed=Math.floor(Math.random()*8000000);let admin,admin2,client,other,manager,guideUser,hotel,room,guide,externalGuide;
let sequence=Date.now()*10;const remote=new Map(),remoteRefunds=new Map(),keys=new Map();
const reason='Motivo ficticio registrado por pessoa autorizada';
const day=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10);
function cpf(n){let s=String(880000000+n).slice(-9);for(let len=10;len<=11;len++){let sum=0;for(let i=0;i<s.length;i++)sum+=Number(s[i])*(len-i);const d=11-sum%11;s+=d>=10?'0':String(d);}return s;}
async function user(role,n){const [x]=await pool.execute('INSERT INTO tb_usuario (nome,email,senha_hash,tipo_usuario,cpf) VALUES (?,?,?,?,?)',['Teste',`${nonce}-${n}@example.test`,await hashPassword('TesteWorkflow#2026'),role,cpf(cpfSeed+n)]);return{id_usuario:String(x.insertId),tipo_usuario:role,status:'ATIVO',token_version:0};}
async function booking({tour=false,owner=client,paid=true,amount='100.00'}={}){
  const [x]=await pool.execute(`INSERT INTO tb_reserva (id_usuario,id_status_reserva,codigo_confirmacao,checkin,checkout,quantidade_hospedes,valor_total)
    SELECT ?,id_status_reserva,?,?,?,1,? FROM tb_status_reserva WHERE codigo=?`,[owner.id_usuario,randomUUID().slice(0,25),day(30),day(31),amount,paid?'CONFIRMADA':'PENDENTE']);
  const id=String(x.insertId);
  if(tour)await pool.execute("INSERT INTO tb_reserva_guia (id_reserva,id_guia,data_servico,valor,status) VALUES (?,?,?,?,'CONFIRMADA')",[id,guide,day(30),amount]);
  else await pool.execute('INSERT INTO tb_item_reserva (id_reserva,id_tipo_quarto,quantidade,valor_diaria,valor_total) VALUES (?,?,1,?,?)',[id,room,amount,amount]);
  const external=String(++sequence+810000);
  const [p]=await pool.execute(`INSERT INTO tb_pagamento (id_reserva,id_status_pagamento,valor,transacao_externa_id)
    SELECT ?,id_status_pagamento,?,? FROM tb_status_pagamento WHERE codigo=?`,[id,amount,paid?external:null,paid?'APROVADO':'PENDENTE']);
  const pid=String(p.insertId);
  if(paid)remote.set(external,{id:external,status:'approved',transaction_amount:Number(amount),transaction_amount_refunded:0,currency_id:'BRL',external_reference:`hj-pag-${pid}`,live_mode:false,collector_id:'555'});
  return{id,pid,external};
}
async function asked(opts){const b=await booking(opts);const request=await refunds.request(client,b.id,{motivo:reason});return{...b,request};}
async function approved(opts){const b=await asked(opts);b.request=await refunds.decide(admin,b.request.id_estorno,{versao_esperada:b.request.versao,decisao:'APROVADA',motivo:reason});return b;}
async function occurrence(type='CLIENTE',target=client.id_usuario,actor=other){return occurrences.create(actor,{tipo_alvo:type,id_alvo:target,tipo_ocorrencia:'RELATO',descricao:reason});}
async function reviewed(type='CLIENTE',target=client.id_usuario){const o=await occurrence(type,target);return occurrences.review(admin,o.id_ocorrencia,{versao_esperada:o.versao,status:'PROCEDENTE',analise:reason});}
async function penalty(o,data={}){return penalties.apply(admin,o.id_ocorrencia,{versao_esperada:o.versao,tipo:'BLOQUEIO',motivo:reason,...data});}
async function revoke(p){return penalties.revoke(admin,p.id_penalidade,{versao_esperada:p.versao,motivo:reason});}
const statuses=async b=>{const [[x]]=await pool.execute(`SELECT sr.codigo AS reserva,sp.codigo AS pagamento,r.requer_revisao FROM tb_reserva r JOIN tb_status_reserva sr USING(id_status_reserva)
  JOIN tb_pagamento p USING(id_reserva) JOIN tb_status_pagamento sp USING(id_status_pagamento) WHERE p.id_pagamento=?`,[b.pid]);return x;};
(run?describe:describe.skip)('Decisoes humanas e estornos com persistencia MySQL',()=>{
  beforeAll(async()=>{
    [admin,admin2,client,other,manager,guideUser]=await Promise.all(['ADMIN','ADMIN','CLIENTE','CLIENTE','GESTOR_HOSPEDAGEM','GUIA'].map((r,i)=>user(r,i+51)));
    const [h]=await pool.execute("INSERT INTO tb_hotel (nome,status,estado_publicacao) VALUES (?,'ATIVO','APROVADA')",[nonce]);hotel=String(h.insertId);
    const [q]=await pool.execute("INSERT INTO tb_tipo_quarto (id_hotel,nome,tipo,capacidade,valor_diaria,quantidade_disponivel,status,estado_publicacao) VALUES (?,'Quarto','STANDARD',2,100,1000,'DISPONIVEL','APROVADA')",[hotel]);room=String(q.insertId);
    const [g]=await pool.execute("INSERT INTO tb_guia (id_usuario,nome,tipo_guia,status_aprovacao,estado_publicacao,valor_diaria) VALUES (?,'Guia ficticio','INTERNO','APROVADO','APROVADA',100)",[guideUser.id_usuario]);guide=String(g.insertId);
    const [eg]=await pool.execute("INSERT INTO tb_guia (nome,tipo_guia,status_aprovacao,estado_publicacao) VALUES ('Guia externo ficticio','EXTERNO','APROVADO','APROVADA')");externalGuide=String(eg.insertId);
    await pool.execute("INSERT INTO tb_admin_hotel (id_usuario,id_hotel,cnpj) VALUES (?,?,?)",[manager.id_usuario,hotel,'11222333000181']);
  });
  beforeEach(()=>{
    mp.getPayment.mockImplementation(async id=>{expect(context.transactions.getStore()).toBeUndefined();return{...remote.get(id)};});
    mp.searchPayments.mockImplementation(async ref=>[...remote.values()].filter(p=>p.external_reference===ref).map(p=>({...p})));
    mp.listRefunds.mockImplementation(async id=>(remoteRefunds.get(id)||[]).map(p=>({...p})));
    mp.getRefund.mockImplementation(async(id,rid)=>({...remoteRefunds.get(id)?.find(p=>p.id===rid)}));
    mp.createRefund.mockImplementation(async(id,key)=>{expect(context.transactions.getStore()).toBeUndefined();if(keys.has(key))return keys.get(key);const p=remote.get(id);const refund={id:String(++sequence+910000),payment_id:id,amount:p.transaction_amount,status:'approved'};keys.set(key,refund);remoteRefunds.set(id,[refund]);p.status='refunded';p.transaction_amount_refunded=p.transaction_amount;return{...refund};});
    mp.createRefund.mockClear();
  });
  afterAll(()=>pool.end());
  test.each([false,true])('estorno total confirmado separa hospedagem/passeio (%s)',async tour=>{
    const b=await approved({tour});const untouched=await booking({tour:!tour});
    const before=(await pool.execute('SELECT quantidade_disponivel FROM tb_tipo_quarto WHERE id_tipo_quarto=?',[room]))[0][0].quantidade_disponivel;
    const result=await refunds.execute(admin,b.request.id_estorno);
    expect(result.execucao).toBe('CONFIRMADA');expect(await statuses(b)).toMatchObject({reserva:'CANCELADA',pagamento:'ESTORNADO'});
    expect(await statuses(untouched)).toMatchObject({reserva:'CONFIRMADA',pagamento:'APROVADO'});
    expect((await pool.execute('SELECT quantidade_disponivel FROM tb_tipo_quarto WHERE id_tipo_quarto=?',[room]))[0][0].quantidade_disponivel).toBe(before);
    if(tour)expect((await pool.execute('SELECT status FROM tb_reserva_guia WHERE id_reserva=?',[b.id]))[0][0].status).toBe('CANCELADA');
    expect(JSON.stringify(result)).not.toMatch(/transacao_externa|chave_provedor|recebedor/);
  });
  test('clique duplo concorrente e repeticao nao duplicam pedido nem reembolso',async()=>{
    const b=await booking();const requests=await Promise.all([refunds.request(client,b.id,{motivo:reason}),refunds.request(client,b.id,{motivo:reason})]);
    expect(requests[0].id_estorno).toBe(requests[1].id_estorno);
    await refunds.decide(admin,requests[0].id_estorno,{versao_esperada:1,decisao:'APROVADA',motivo:reason});
    const results=await Promise.allSettled([refunds.execute(admin,requests[0].id_estorno),refunds.execute(admin,requests[0].id_estorno)]);
    expect(results.some(r=>r.status==='fulfilled')).toBe(true);await refunds.execute(admin,requests[0].id_estorno);expect(mp.createRefund).toHaveBeenCalledTimes(1);
  });
  test('tentativa anterior aprovada prevalece sobre tentativa recente recusada',async()=>{
    const b=await booking();await pool.execute("INSERT INTO tb_pagamento (id_reserva,id_status_pagamento,valor) SELECT ?,id_status_pagamento,100 FROM tb_status_pagamento WHERE codigo='RECUSADO'",[b.id]);
    const r=await refunds.request(client,b.id,{motivo:reason});expect(r.id_pagamento).toBe(b.pid);
  });
  test('pagamento preliminar/pendente e rascunho zero nao geram reembolso',async()=>{
    for(const amount of ['0.00','100.00']){const b=await booking({paid:false,amount});await expect(refunds.request(client,b.id,{motivo:reason})).rejects.toMatchObject({code:'PAGAMENTO_NAO_REEMBOLSAVEL'});}
    expect(mp.createRefund).not.toHaveBeenCalled();
  });
  test('reserva alheia nao e consultada ou estornada; profissional so ve proprio vinculo',async()=>{
    const b=await booking();await expect(refunds.request(other,b.id,{motivo:reason})).rejects.toMatchObject({status:404});
    expect(await refunds.get(manager,b.id)).toBeNull();const r=await refunds.request(manager,b.id,{motivo:reason});expect(r.decisao).toBe('SOLICITADA');
    await expect(refunds.decide(manager,r.id_estorno,{versao_esperada:1,decisao:'APROVADA',motivo:reason})).rejects.toMatchObject({status:403});
    const t=await booking({tour:true});expect(await refunds.get(guideUser,t.id)).toBeNull();
  });
  test.each(['transaction_amount','currency_id','collector_id','live_mode','id','external_reference'])('divergencia de %s impede refund',async field=>{
    const b=await booking();remote.get(b.external)[field]=field==='transaction_amount'?99:field==='live_mode'?true:'invalido';
    await expect(refunds.request(client,b.id,{motivo:reason})).rejects.toMatchObject({code:'PAGAMENTO_DIVERGENTE'});expect(mp.createRefund).not.toHaveBeenCalled();
  });
  test('multipla cobranca aprovada exige conciliacao sem refund em lote',async()=>{
    const b=await booking();const p={...remote.get(b.external),id:'88776655'};
    mp.searchPayments.mockResolvedValue([remote.get(b.external),p]);await expect(refunds.request(client,b.id,{motivo:reason})).rejects.toMatchObject({code:'MULTIPLAS_COBRANCAS'});
  });
  test('recusa administrativa e conflito de interesse nao executam dinheiro',async()=>{
    const b=await asked();await refunds.decide(admin,b.request.id_estorno,{versao_esperada:1,decisao:'RECUSADA',motivo:reason});
    await expect(refunds.execute(admin,b.request.id_estorno)).rejects.toMatchObject({code:'AUTORIZACAO_OBRIGATORIA'});
    const self=await booking({owner:admin});const r=await refunds.request(admin,self.id,{motivo:reason});await expect(refunds.decide(admin,r.id_estorno,{versao_esperada:1,decisao:'APROVADA',motivo:reason})).rejects.toMatchObject({code:'CONFLITO_INTERESSE'});
  });
  test.each([['PROVEDOR_TEMPO_ESGOTADO',false],['PROVEDOR_RECUSOU',true]])('resposta perdida/ambigua %s depois do efeito remoto e recuperada sem segunda devolucao',async(code,ambiguous)=>{
    const b=await approved();const send=mp.createRefund.getMockImplementation();mp.createRefund.mockImplementationOnce(async(...args)=>{await send(...args);const error=new ApiError(502,code,'Falha simulada');error.ambiguous=ambiguous;throw error;});
    expect((await refunds.execute(admin,b.request.id_estorno)).execucao).toBe('RESULTADO_DESCONHECIDO');
    expect((await refunds.execute(admin2,b.request.id_estorno,true)).execucao).toBe('CONFIRMADA');expect(mp.createRefund).toHaveBeenCalledTimes(1);
  });
  test('timeout antes do efeito usa a mesma chave persistida na retomada',async()=>{
    const b=await approved();mp.createRefund.mockRejectedValueOnce(new ApiError(502,'PROVEDOR_TEMPO_ESGOTADO','Timeout simulado'));
    expect((await refunds.execute(admin,b.request.id_estorno)).execucao).toBe('RESULTADO_DESCONHECIDO');
    expect((await refunds.execute(admin2,b.request.id_estorno)).execucao).toBe('CONFIRMADA');expect(mp.createRefund.mock.calls[0][1]).toBe(mp.createRefund.mock.calls[1][1]);
  });
  test('sucesso externo seguido de falha de auditoria permanece recuperavel',async()=>{
    const b=await approved();const record=audit.record;const spy=jest.spyOn(audit,'record').mockImplementation(async(input,tx)=>{if(input.event==='RESERVA_CANCELADA')throw new Error('Falha local simulada');return record(input,tx);});
    await expect(refunds.execute(admin,b.request.id_estorno)).rejects.toThrow('Falha local');spy.mockRestore();
    expect(await statuses(b)).toMatchObject({reserva:'CONFIRMADA',pagamento:'APROVADO'});
    await pool.execute('UPDATE tb_estorno SET lease_ate=UTC_TIMESTAMP()-INTERVAL 1 SECOND WHERE id_estorno=?',[b.request.id_estorno]);
    expect((await refunds.execute(admin2,b.request.id_estorno,true)).execucao).toBe('CONFIRMADA');expect(mp.createRefund).toHaveBeenCalledTimes(1);
  });
  test.each(['PROVEDOR_CREDENCIAL_INVALIDA','PROVEDOR_RECUSOU'])('falha tecnica %s nao cancela o servico',async code=>{
    const b=await approved();mp.createRefund.mockRejectedValueOnce(new ApiError(502,code,'Recusa simulada'));expect((await refunds.execute(admin,b.request.id_estorno)).execucao).toBe('FALHA');expect((await statuses(b)).reserva).toBe('CONFIRMADA');
  });
  test.each([50,100])('devolucao externa anterior de %s e conciliada sem novo envio',async amount=>{
    const b=await approved();remote.get(b.external).transaction_amount_refunded=amount;remote.get(b.external).status=amount===100?'refunded':'approved';
    remoteRefunds.set(b.external,[{id:String(++sequence+990000),payment_id:b.external,amount,status:'approved'}]);
    const result=await refunds.execute(admin,b.request.id_estorno);expect(result.execucao).toBe(amount===100?'CONFIRMADA':'CONCILIACAO_NECESSARIA');expect(mp.createRefund).not.toHaveBeenCalled();
  });
  test('resposta inconsistente nao finge confirmacao',async()=>{
    const b=await approved();mp.getRefund.mockResolvedValueOnce({id:'999',payment_id:'outro',amount:100,status:'approved'});
    expect((await refunds.execute(admin,b.request.id_estorno)).execucao).toBe('CONCILIACAO_NECESSARIA');expect((await statuses(b)).reserva).toBe('CONFIRMADA');
  });
  test('cliente restrito nao impede conciliacao por administrador',async()=>{
    const b=await approved();const p=await penalty(await reviewed());expect(await restrictions.blocked('CLIENTE',client.id_usuario)).toBe(true);
    expect((await refunds.execute(admin,b.request.id_estorno)).execucao).toBe('CONFIRMADA');await revoke(p);
  });
  test('denuncia nasce aberta e nao aplica pena; alvo CLIENTE nao aceita ADMIN',async()=>{
    const o=await occurrence();expect(o.status).toBe('ABERTA');expect(await restrictions.blocked('CLIENTE',client.id_usuario)).toBe(false);
    await expect(occurrence('CLIENTE',admin.id_usuario)).rejects.toMatchObject({code:'ALVO_INVALIDO'});
    await expect(penalty(o)).rejects.toMatchObject({code:'DECISAO_HUMANA_OBRIGATORIA'});
  });
  test('analises concorrentes preservam uma decisao e rejeitam versao velha',async()=>{
    const o=await occurrence();const data={versao_esperada:1,status:'PROCEDENTE',analise:reason};
    const result=await Promise.allSettled([occurrences.review(admin,o.id_ocorrencia,data),occurrences.review(admin2,o.id_ocorrencia,{...data,status:'IMPROCEDENTE'})]);
    expect(result.filter(x=>x.status==='fulfilled')).toHaveLength(1);expect((await occurrences.get(admin,o.id_ocorrencia)).historico).toHaveLength(1);
  });
  test('reenvio da analise e aplicacao concorrente sao idempotentes',async()=>{
    const o=await reviewed();const again=await occurrences.review(admin,o.id_ocorrencia,{versao_esperada:1,status:'PROCEDENTE',analise:reason});expect(again.historico).toHaveLength(1);
    const [a,b]=await Promise.all([penalty(o),penalty(o)]);expect(a.id_penalidade).toBe(b.id_penalidade);
    await expect(occurrences.review(admin,o.id_ocorrencia,{versao_esperada:o.versao,status:'IMPROCEDENTE',analise:reason})).rejects.toMatchObject({code:'DECISAO_EM_USO'});
    await revoke(a);
  });
  test('perfis nao administrativos e administrador inativo nao validam',async()=>{
    const o=await occurrence();await expect(occurrences.review(client,o.id_ocorrencia,{versao_esperada:1,status:'PROCEDENTE',analise:reason})).rejects.toMatchObject({status:403});
    await pool.execute("UPDATE tb_usuario SET status='INATIVO' WHERE id_usuario=?",[admin2.id_usuario]);
    try{await expect(penalties.apply(admin2,o.id_ocorrencia,{versao_esperada:1,tipo:'BLOQUEIO',motivo:reason})).rejects.toMatchObject({status:403});}finally{await pool.execute("UPDATE tb_usuario SET status='ATIVO' WHERE id_usuario=?",[admin2.id_usuario]);}
  });
  test('autor nao julga o proprio relato; improcedente/encerrada nao autorizam pena',async()=>{
    const o=await occurrence('CLIENTE',client.id_usuario,admin);await expect(occurrences.review(admin,o.id_ocorrencia,{versao_esperada:1,status:'PROCEDENTE',analise:reason})).rejects.toMatchObject({code:'CONFLITO_INTERESSE'});
    const otherCase=await occurrence();await occurrences.review(admin,otherCase.id_ocorrencia,{versao_esperada:1,status:'ENCERRADA',analise:reason});
    await expect(occurrences.review(admin,otherCase.id_ocorrencia,{versao_esperada:2,status:'PROCEDENTE',analise:reason})).rejects.toMatchObject({code:'OCORRENCIA_ENCERRADA'});
  });
  test('advertencia nao bloqueia; suspensao exige fim e expira sem job',async()=>{
    const warning=await penalty(await reviewed(),{tipo:'ADVERTENCIA'});expect(await restrictions.blocked('CLIENTE',client.id_usuario)).toBe(false);await revoke(warning);
    const o=await reviewed();await expect(penalty(o,{tipo:'SUSPENSAO_TEMPORARIA'})).rejects.toMatchObject({code:'PERIODO_INVALIDO'});
    const p=await penalty(o,{tipo:'SUSPENSAO_TEMPORARIA',fim:new Date(Date.now()+3600000).toISOString()});expect(await restrictions.blocked('CLIENTE',client.id_usuario)).toBe(true);
    await pool.execute('UPDATE tb_penalidade SET data_aplicacao=UTC_TIMESTAMP()-INTERVAL 2 HOUR,data_fim_suspensao=UTC_TIMESTAMP()-INTERVAL 1 HOUR WHERE id_penalidade=?',[p.id_penalidade]);
    expect(await restrictions.blocked('CLIENTE',client.id_usuario)).toBe(false);expect((await penalties.list(client)).find(x=>x.id_penalidade===p.id_penalidade).status).toBe('CUMPRIDA');await revoke(p);
  });
  test('restricoes sobrepostas e estado administrativo sao preservados na revogacao',async()=>{
    const a=await penalty(await reviewed()),b=await penalty(await reviewed());await revoke(a);expect(await restrictions.blocked('CLIENTE',client.id_usuario)).toBe(true);await revoke(b);
    const p=await penalty(await reviewed('HOTEL',hotel));await pool.execute("UPDATE tb_hotel SET status='INATIVO' WHERE id_hotel=?",[hotel]);await revoke(p);
    expect((await pool.execute('SELECT status FROM tb_hotel WHERE id_hotel=?',[hotel]))[0][0].status).toBe('INATIVO');await pool.execute("UPDATE tb_hotel SET status='ATIVO' WHERE id_hotel=?",[hotel]);
  });
  test.each([['HOTEL',()=>hotel],['GUIA',()=>externalGuide]])('catalogo/detalhe direto ocultam %s sem alterar outros recursos',async(type,targetId)=>{
    const catalog=require('../../src/services/catalog.service');const p=await penalty(await reviewed(type,targetId()));const resource=type==='HOTEL'?'hoteis':'guias';
    await expect(catalog.get(resource,targetId())).rejects.toMatchObject({status:404});expect((await catalog.list(resource)).some(x=>(x.id_hotel||x.id_guia)===targetId())).toBe(false);await revoke(p);
  });
  test('API rejeita nova reserva e checkout durante restricao, sem apagar consultas',async()=>{
    const b=await booking({paid:false});const p=await penalty(await reviewed());
    await expect(reservations.create(client,{checkin:day(50),checkout:day(51),quantidade_hospedes:1,id_tipo_quarto:room})).rejects.toMatchObject({code:'RESTRICAO_VIGENTE'});
    await expect(checkout.startCheckout(client,b.id,randomUUID())).rejects.toMatchObject({code:'RESTRICAO_VIGENTE'});
    expect((await reservations.get(client,b.id)).id_reserva).toBe(b.id);await revoke(p);
  });
  test('falha na auditoria reverte aplicacao e revogacao local',async()=>{
    const o=await reviewed();const record=audit.record;const spy=jest.spyOn(audit,'record').mockImplementation(async(input,tx)=>{if(input.event==='PENALIDADE_CRIADO')throw new Error('Auditoria simulada');return record(input,tx);});
    await expect(penalty(o)).rejects.toThrow('Auditoria simulada');spy.mockRestore();expect(await restrictions.blocked('CLIENTE',client.id_usuario)).toBe(false);
    const p=await penalty(o);const revokeSpy=jest.spyOn(audit,'record').mockImplementation(async(input,tx)=>{if(input.event==='PENALIDADE_ENCERRADO')throw new Error('Revogacao simulada');return record(input,tx);});
    await expect(revoke(p)).rejects.toThrow('Revogacao simulada');revokeSpy.mockRestore();expect(await restrictions.blocked('CLIENTE',client.id_usuario)).toBe(true);await revoke(p);
  });
  test('legado sem decisao humana nao produz efeitos retroativos',async()=>{
    const o=await occurrence();await pool.execute("INSERT INTO tb_penalidade (id_ocorrencia,id_usuario_penalizador,tipo,descricao) VALUES (?,?,'BLOQUEIO',?)",[o.id_ocorrencia,admin.id_usuario,reason]);expect(await restrictions.blocked('CLIENTE',client.id_usuario)).toBe(false);
    const reviewed=await occurrences.review(admin,o.id_ocorrencia,{versao_esperada:1,status:'PROCEDENTE',analise:reason});
    expect(reviewed.historico).toHaveLength(1);expect(await restrictions.blocked('CLIENTE',client.id_usuario)).toBe(false);
  });
  test('restricao de hotel cobre quarto, foto publica, favoritos, bot, cotacao e caminho generico de status',async()=>{
    const p=await penalty(await reviewed('HOTEL',hotel));
    const catalog=require('../../src/services/catalog.service');
    await expect(catalog.get('quartos',room)).rejects.toMatchObject({status:404});
    await expect(require('../../src/services/media.service').publicPhotos('HOTEL',hotel)).rejects.toMatchObject({status:404});
    await pool.execute('INSERT IGNORE INTO tb_favorito (id_usuario,id_hotel) VALUES (?,?)',[client.id_usuario,hotel]);
    expect((await require('../../src/services/favorite.service').list(client)).some(x=>x.id_hotel===hotel)).toBe(false);
    await expect(require('../../src/services/favorite.service').add(client,hotel)).rejects.toMatchObject({status:404});
    expect((await require('../../src/services/chatbot-database.service').buscarHoteis()).some(x=>x.id_hotel===hotel)).toBe(false);
    await expect(reservations.create(client,{checkin:day(60),checkout:day(61),id_tipo_quarto:room,quantidade_hospedes:1})).rejects.toMatchObject({code:'RESTRICAO_VIGENTE'});
    const [[h]]=await pool.execute('SELECT versao FROM tb_hotel WHERE id_hotel=?',[hotel]);
    await catalog.patch('hoteis',admin,hotel,{versao_esperada:Number(h.versao),status:'ATIVO'});
    await expect(catalog.get('hoteis',hotel)).rejects.toMatchObject({status:404});await revoke(p);
  });
  test('restricao do guia impede aceite por chamada direta',async()=>{
    const b=await booking({tour:true,paid:false});await pool.execute("UPDATE tb_reserva_guia SET status='PENDENTE' WHERE id_reserva=?",[b.id]);
    const [[rg]]=await pool.execute('SELECT id_reserva_guia FROM tb_reserva_guia WHERE id_reserva=?',[b.id]);
    const p=await penalty(await reviewed('GUIA',guide));await expect(require('../../src/services/tour.service').accept(guideUser,rg.id_reserva_guia)).rejects.toMatchObject({code:'RESTRICAO_VIGENTE'});await revoke(p);
  });
  test('aprovacao tardia com cliente restrito registra dinheiro e exige revisao sem confirmar servico',async()=>{
    const b=await booking({paid:false});remote.set(b.external,{id:b.external,status:'approved',transaction_amount:100,transaction_amount_refunded:0,currency_id:'BRL',external_reference:`hj-pag-${b.pid}`,live_mode:false,collector_id:'555'});
    const p=await penalty(await reviewed());const result=await checkout.paymentStatus(client,b.id);expect(result.requer_revisao).toBe(true);expect(await statuses(b)).toMatchObject({reserva:'PENDENTE',pagamento:'APROVADO',requer_revisao:1});await revoke(p);
  });
  test('aprovacao apos perda de disponibilidade nao confirma overbooking',async()=>{
    const b=await booking({paid:false});remote.set(b.external,{id:b.external,status:'approved',transaction_amount:100,transaction_amount_refunded:0,currency_id:'BRL',external_reference:`hj-pag-${b.pid}`,live_mode:false,collector_id:'555'});
    await pool.execute('UPDATE tb_tipo_quarto SET quantidade_disponivel=1 WHERE id_tipo_quarto=?',[room]);
    try{expect((await checkout.paymentStatus(client,b.id)).requer_revisao).toBe(true);expect((await statuses(b)).reserva).toBe('PENDENTE');}
    finally{await pool.execute('UPDATE tb_tipo_quarto SET quantidade_disponivel=1000 WHERE id_tipo_quarto=?',[room]);}
  });
  test('fluxo HTTP autenticado grava decisao, devolucao e DTO publico no banco real',async()=>{
    const request=require('supertest'),app=require('../../src/app'),{signToken}=require('../../src/utils/security');
    const headers=user=>({Authorization:`Bearer ${signToken(user,true)}`});
    const b=await booking();const asked=await request(app).post(`/api/v1/reservas/${b.id}/estorno`).set(headers(client)).send({motivo:reason});expect(asked.status).toBe(200);
    const id=asked.body.data.id_estorno;
    expect((await request(app).post(`/api/v1/admin/estornos/${id}/decisao`).set(headers(client)).send({versao_esperada:1,decisao:'APROVADA',motivo:reason})).status).toBe(403);
    expect((await request(app).post(`/api/v1/admin/estornos/${id}/decisao`).set(headers(admin)).send({versao_esperada:1,decisao:'APROVADA',motivo:reason})).status).toBe(200);
    const executed=await request(app).post(`/api/v1/admin/estornos/${id}/executar`).set(headers(admin)).send({});expect(executed.status).toBe(200);expect(executed.body.data.execucao).toBe('CONFIRMADA');
    const read=await request(app).get(`/api/v1/reservas/${b.id}/estorno`).set(headers(client));expect(JSON.stringify(read.body)).not.toMatch(/chave_provedor|refund_externo|transacao_externa|recebedor_id/);
    const history=await request(app).get(`/api/v1/admin/estornos/${id}`).set(headers(admin));expect(history.body.data.historico).toHaveLength(4);
    const o=await request(app).post('/api/v1/ocorrencias').set(headers(other)).send({tipo_alvo:'HOTEL',id_alvo:hotel,tipo_ocorrencia:'RELATO',descricao:reason});expect(o.status).toBe(201);
    const oid=o.body.data.id_ocorrencia;
    const reviewed=await request(app).patch(`/api/v1/ocorrencias/${oid}/analise`).set(headers(admin)).send({versao_esperada:1,status:'PROCEDENTE',analise:reason});expect(reviewed.status).toBe(200);
    const p=await request(app).post(`/api/v1/ocorrencias/${oid}/penalidades`).set(headers(admin)).send({versao_esperada:2,tipo:'ADVERTENCIA',motivo:reason});expect(p.status).toBe(200);expect(p.body.data.motivo).toBe(reason);expect(p.body.data.tipo_alvo).toBe('HOTEL');
    expect((await request(app).post(`/api/v1/admin/penalidades/${p.body.data.id_penalidade}/revogar`).set(headers(admin)).send({versao_esperada:1,motivo:reason})).status).toBe(200);
  });
});
