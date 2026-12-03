import {test,expect,type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
type Fixture={refund:any;occurrence:any;penalties:any[];calls:{path:string;body:any}[];foreign:boolean};
async function fixture(page:Page,role='CLIENTE') {
  const state:Fixture={refund:null,occurrence:{id_ocorrencia:'8',versao:1,status:'ABERTA',tipo_alvo:'HOTEL',id_hotel_alvo:'7',id_usuario_alvo:null,id_guia_alvo:null,id_reserva:'12',descricao:'Relato fictício para análise humana',historico:[]},penalties:[],calls:[],foreign:false};
  const refund=()=>({id_estorno:'9',id_reserva:'12',id_pagamento:'77',motivo:'Solicitação fictícia de devolução',motivo_decisao:null,valor_centavos:'10000',moeda:'BRL',versao:1,decisao:'SOLICITADA',execucao:'PENDENTE'});
  await page.addInitScript(()=>sessionStorage.setItem('hospedja.session','fixture-not-a-real-token'));
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!==`http://127.0.0.1:${process.env.PLAYWRIGHT_PORT||4173}`)return route.abort();
    if(!url.pathname.startsWith('/api/v1/'))return route.continue();
    const path=url.pathname.replace('/api/v1',''),body=req.postDataJSON();state.calls.push({path,body});
    const send=(data:unknown)=>route.fulfill({json:{data}});
    if(path==='/usuarios/me')return send({id_usuario:'5',nome:'Pessoa de teste',email:'teste@example.test',tipo_usuario:role,status:'ATIVO'});
    if(['/hoteis','/quartos','/guias','/favoritos'].includes(path))return send([]);
    if(path==='/reservas/12/estorno'){
      if(state.foreign)return route.fulfill({status:404,json:{error:{code:'NAO_ENCONTRADO',message:'Reserva não encontrada'}}});
      if(req.method()==='POST')state.refund=refund();return send(state.refund);
    }
    if(path==='/admin/estornos'){if(!state.refund)state.refund=refund();return send([state.refund]);}
    if(path==='/admin/estornos/9')return send({...state.refund,historico:[{id:'1',id_ator:'5',decisao:'APROVADA',execucao:'PROCESSANDO',criado_em:'2026-12-03 10:00:00'}]});
    if(path==='/admin/estornos/9/decisao'){state.refund={...state.refund,decisao:body.decisao,motivo_decisao:body.motivo,versao:2};return send(state.refund);}
    if(path==='/admin/estornos/9/executar'){state.refund={...state.refund,execucao:'RESULTADO_DESCONHECIDO',versao:3};return send(state.refund);}
    if(path==='/admin/estornos/9/conciliar'){state.refund={...state.refund,execucao:'CONFIRMADA',versao:4};return send(state.refund);}
    if(path==='/ocorrencias')return send([state.occurrence]);
    if(path==='/ocorrencias/8')return send(state.occurrence);
    if(path==='/ocorrencias/8/analise'){state.occurrence={...state.occurrence,status:body.status,versao:2,historico:[{id_analise:'3',versao:2,id_analista:'5',status:body.status,analise:body.analise,criado_em:'2026-12-03 10:00:00'}]};return send(state.occurrence);}
    if(path==='/ocorrencias/8/penalidades'){state.penalties=[{...body,id_penalidade:'11',id_ocorrencia:'8',tipo_alvo:'HOTEL',id_hotel_alvo:'7',versao:1,status:'ATIVA',data_aplicacao:'2026-12-03 10:00:00',data_fim_suspensao:body.fim||null}];return send(state.penalties[0]);}
    if(path==='/penalidades/me')return send(state.penalties);
    if(path==='/admin/penalidades/11/revogar'){state.penalties[0]={...state.penalties[0],status:'REVOGADA',motivo_revogacao:body.motivo};return send(state.penalties[0]);}
    return route.fulfill({status:404,json:{error:{code:'ROTA_NAO_ENCONTRADA',message:'Endpoint não encontrado'}}});
  });return state;
}
async function layout(page:Page){for(const width of [360,1280]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(0);const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa']).exclude('.logo-wordmark').analyze();expect(result.violations.map(v=>v.id)).toEqual([]);}}
test('cliente solicita estorno e distingue pedido, conferência e confirmação',async({page})=>{
  const state=await fixture(page);await page.goto('/#/app/refunds/12');await page.getByLabel('Motivo do pedido').fill('Solicito análise de devolução total');await page.getByRole('button',{name:'Solicitar análise de estorno total'}).click();
  await expect(page.getByText('Pedido aguardando análise humana')).toBeVisible();expect(state.calls.some(c=>c.path.includes('/executar'))).toBe(false);
  state.refund={...state.refund,decisao:'APROVADA',execucao:'RESULTADO_DESCONHECIDO'};await page.getByRole('button',{name:'Atualizar situação'}).click();await expect(page.getByText('Resultado em conferência')).toBeVisible();
  state.refund.execucao='CONFIRMADA';await page.getByRole('button',{name:'Atualizar situação'}).click();await expect(page.getByText('Reembolso confirmado pelo Mercado Pago')).toBeVisible();await layout(page);
});
test('reserva de terceiro não abre formulário nem expõe informação financeira',async({page})=>{const state=await fixture(page);state.foreign=true;await page.goto('/#/app/refunds/12');await expect(page.getByText('Reserva não encontrada',{exact:true})).toBeVisible();await expect(page.getByLabel('Motivo do pedido')).toHaveCount(0);});
test('ADMIN registra análise e aplica suspensão somente após ação humana explícita',async({page})=>{
  const state=await fixture(page,'ADMIN');await page.goto('/#/app/admin/workflows');await page.getByRole('button',{name:'#8 · HOTEL #7 · ABERTA'}).click();await page.getByLabel('Resultado da análise').selectOption('PROCEDENTE');await page.getByLabel('Análise fundamentada').fill('Evidências fictícias verificadas por pessoa autorizada');await page.getByRole('button',{name:'Registrar análise humana sem aplicar pena'}).click();
  await expect(page.getByRole('heading',{name:'Aplicação explícita de penalidade'})).toBeVisible();expect(state.calls.filter(c=>c.path==='/ocorrencias/8/penalidades')).toHaveLength(0);
  await page.getByLabel('Justificativa (mínimo de 10 caracteres)').fill('Suspensão fundamentada neste caso fictício');await page.getByLabel('Tipo de penalidade').selectOption('SUSPENSAO_TEMPORARIA');await page.getByLabel('Término (horário deste aparelho)').fill('2027-01-15T12:00');
  await expect(page.getByRole('button',{name:'Aplicar penalidade validada'})).toBeDisabled();await page.getByLabel('Confirmo a decisão humana').check();await page.getByRole('button',{name:'Aplicar penalidade validada'}).click();await expect(page.getByText('#11 · HOTEL #7 · SUSPENSAO_TEMPORARIA')).toBeVisible();
  const call=state.calls.find(c=>c.path==='/ocorrencias/8/penalidades')!;expect(call.body.versao_esperada).toBe(2);expect(call.body.id_analista).toBeUndefined();
  await layout(page);await page.getByRole('button',{name:'Revogar penalidade #11 com a justificativa informada'}).click();await expect(page.getByText('· REVOGADA',{exact:false})).toBeVisible();
});
test('ADMIN autoriza, executa e concilia sem confundir resultado desconhecido com falha definitiva',async({page})=>{
  const state=await fixture(page,'ADMIN');await page.goto('/#/app/admin/workflows');await page.getByLabel('Justificativa (mínimo de 10 caracteres)').fill('Devolução total autorizada após análise humana');await page.getByRole('button',{name:'Autorizar estorno total de R$ 100,00'}).click();
  await expect(page.getByText('Autorizado, aguardando execução')).toBeVisible();await page.getByRole('button',{name:'Executar ou retomar estorno total'}).click();await expect(page.getByText('Resultado em conferência')).toBeVisible();await page.getByRole('button',{name:'Conciliar com o provedor'}).click();await expect(page.getByText('Reembolso confirmado pelo Mercado Pago')).toBeVisible();expect(state.calls.filter(c=>c.path==='/admin/estornos/9/executar')).toHaveLength(1);await page.getByRole('button',{name:'Consultar histórico do pedido #9'}).click();await expect(page.getByText('ADMIN/solicitante #5',{exact:false})).toBeVisible();
});
test('cliente consulta situação sem dados do denunciante e formulário funciona por teclado',async({page})=>{
  const state=await fixture(page);state.penalties=[{id_penalidade:'11',id_ocorrencia:'8',tipo_alvo:'HOTEL',id_hotel_alvo:'7',tipo:'ADVERTENCIA',motivo:'Advertência fictícia sem bloqueio',status:'ATIVA',data_aplicacao:'2026-12-03 10:00:00',data_fim_suspensao:null}];await page.goto('/#/app/cases');await expect(page.getByText('Advertência sem bloqueio.',{exact:true})).toBeVisible();await page.getByLabel('Tipo do alvo').focus();await page.keyboard.press('Tab');await expect(page.getByLabel('Número do alvo')).toBeFocused();await layout(page);
});
test('GUIA não acessa fila administrativa pela URL direta',async({page})=>{const state=await fixture(page,'GUIA');await page.goto('/#/app/admin/workflows');await expect(page.getByText('Sua conta não tem acesso a esta área.')).toBeVisible();expect(state.calls.some(c=>c.path==='/admin/estornos')).toBe(false);});
