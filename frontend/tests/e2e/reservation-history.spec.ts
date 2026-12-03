import { test, expect } from '@playwright/test';

const event = { id:'RESERVA:11111111-1111-4111-8111-111111111111', domain:'RESERVA',eventId:'11111111-1111-4111-8111-111111111111',event:'RESERVA_CONFIRMADA',result:'SUCESSO',reason:'Operacao concluida',origin:'OPERADOR',actor:{id:'6',profile:'ADMIN'},entityId:'3',hotelId:'2',subjectId:'6',occurredAt:'2026-12-03T23:59:00.000000Z',recordedAt:'2026-12-03T23:59:01.000000Z',requestId:null,operationId:null,legacy:null };
const context = { reservationId:'3',source:'HISTORICO',version:1,capturedAt:'2026-12-03T23:58:00Z',data:{ schemaVersion:1,tipo:'HOSPEDAGEM',checkin:'2099-01-10',checkout:'2099-01-12',hospedes:2,valor:'200.00',taxas:'0.00',
  itens:[{id:'1',quartoId:'2',hotelId:'3',hotel:'Hotel Histórico',quarto:'Quarto duplo',hotelVersao:1,quartoVersao:1,quantidade:1,diaria:'100.00',valor:'200.00',localizacao:{bairro:'Centro',cidade:'Manaus',uf:'AM'},endereco:null,entrada:'14:00:00',saida:'12:00:00',fuso:null}],passeio:null } };

for (const width of [360,1280]) {
  test(`contexto e historico da reserva em ${width}px`,async({page})=>{
    await page.setViewportSize({width,height:900});
    await page.addInitScript(()=>sessionStorage.setItem('hospedja.session','token-ficticio'));
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==`http://127.0.0.1:${process.env.PLAYWRIGHT_PORT||4173}`)return route.abort();
      if(!url.pathname.startsWith('/api/v1/'))return route.continue();
      const respond=(data:unknown)=>route.fulfill({json:{data}});
      if(url.pathname==='/api/v1/usuarios/me')return respond({id_usuario:'6',nome:'Pessoa teste',email:'teste@example.test',tipo_usuario:'ADMIN',status:'ATIVO'});
      if(url.pathname==='/api/v1/admin/logs')return respond({items:[event],nextCursor:null,filters:{},limit:30});
      if(url.pathname.startsWith('/api/v1/admin/logs/RESERVA/'))return respond({...event,safeChanges:{id_status_reserva:{before:'1',after:'2'}},statusLabels:{1:'PENDENTE',2:'CONFIRMADA'},metadata:{},reservationContext:context,entity:{id:'3',state:'ATIVO',href:'/app/reservations/3'},correlation:{items:[],truncated:false}});
      if(url.pathname==='/api/v1/reservas/3')return respond({id_reserva:'3',codigo_confirmacao:'HJ-TESTE',status_codigo:'CONFIRMADA',checkin:'2099-01-10',checkout:'2099-01-12',quantidade_hospedes:2,valor_total:'200.00',taxas:'0.00',itens:[],hospedagem:null});
      if(url.pathname==='/api/v1/reservas/3/historico')return respond({reservationId:'3',context,incomplete:false,nextCursor:url.searchParams.has('cursor')?null:'pagina2',items:[{id:url.searchParams.has('cursor')?'PAGAMENTO:1':'RESERVA:1',source:'RESERVA',status:'CONFIRMADA',execution:null,label:url.searchParams.has('cursor')?'Pagamento aprovado · simulação local':'Reserva confirmada',occurredAt:'2026-12-03T23:59:00Z',actor:'Titular da reserva',value:null,simulation:false}]});
      if(url.pathname==='/api/v1/pagamentos/configuracao')return respond({habilitado:false});
      return respond([]);
    });
    await page.goto('/#/app/admin/logs');
    const trigger=page.getByRole('button',{name:'Ver detalhes: Reserva confirmada'});
    await trigger.focus();await page.keyboard.press('Enter');
    const panel=page.getByRole('dialog');
    await expect(panel.getByRole('heading',{name:'Contexto da reserva #3'})).toBeVisible();
    await expect(panel.getByText('Hotel Histórico · Quarto duplo')).toBeVisible();
    await expect(panel.getByText('Centro · Manaus – AM')).toBeVisible();
    await expect(panel.getByText('Pendente (#1)',{exact:true})).toBeVisible();
    await expect(panel.getByText('Confirmada (#2)',{exact:true})).toBeVisible();
    await expect(panel.getByText(/fuso não cadastrado/)).toBeVisible();
    await expect(panel.getByText('10/01/2099 a 12/01/2099')).toBeVisible();
    await page.screenshot({path:`test-results/reservation-context-${width}.png`});
    await page.keyboard.press('Escape');await expect(trigger).toBeFocused();await trigger.click();
    await panel.getByRole('link',{name:'Abrir reserva'}).click();
    await expect(page).toHaveURL(/#\/app\/reservations\/3$/);
    await expect(page.getByRole('heading',{name:'Histórico registrado'})).toBeVisible();
    await page.getByRole('button',{name:'Carregar mais eventos'}).click();
    await expect(page.getByText('Pagamento aprovado · simulação local',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'Carregar mais eventos'})).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  });
}
