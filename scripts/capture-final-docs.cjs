'use strict';
// Capturas locais do build real, com API totalmente simulada e rede externa bloqueada.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require(process.env.DOCS_PLAYWRIGHT_MODULE||'../frontend/node_modules/@playwright/test');
const root=path.resolve(__dirname,'..');
const dist=path.resolve(process.env.DOCS_FRONTEND_DIST||path.join(root,'frontend/dist'));
const output=path.join(root,'docs/entrega-final/imagens');fs.mkdirSync(output,{recursive:true});
const port=4196,origin=`http://127.0.0.1:${port}`;
const day=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10);
const location={bairro:'Centro',cidade:'Ubatuba',uf:'SP'};
const contacts={email:'contato@example.test',telefone:null,publicar_email:false,publicar_telefone:false};
const hotel={id_hotel:'7',nome:'Hospedagem Exemplo',categoria:'POUSADA',descricao:'Apresentação ilustrativa de uma hospedagem usada somente nas capturas do manual.',comodidades:['Wi-Fi','Estacionamento'],checkin_inicio:'14:00',checkout_fim:'12:00',status:'ATIVO',localizacao:location,oferta:{id_tipo_quarto:'9',nome:'Duplo Exemplo',capacidade:2,quartos:1,valor_diaria:'150.00',total:null,noites:null}};
const room={id_tipo_quarto:'9',id_hotel:'7',nome:'Duplo Exemplo',tipo:'STANDARD',descricao:'Quarto fictício para demonstração do formulário.',capacidade:2,quantidade_camas:1,tamanho_m2:'25.00',valor_diaria:'150.00',quantidade_disponivel:3,status:'DISPONIVEL'};
const managedHotel={id_hotel:'7',dados:{...hotel,contatos:contacts},endereco:{cep:'11680000',rua:'Rua Exemplo',numero:'100',bairro:'Centro',cidade:'Ubatuba',estado:'SP',pais:'BR'},fotos:[],versao:1,estado:'RASCUNHO',publicado:false};
const managedRoom={id_tipo_quarto:'9',id_hotel:'7',dados:room,fotos:[],versao:1,estado:'RASCUNHO'};
const guide={id_guia:'21',nome:'Guia Exemplo',descricao:'Apresentação ilustrativa do serviço de guia.',especialidade:'Cultura e roteiros locais',area_atuacao:'Ubatuba e região',servicos_oferecidos:'Passeios culturais de um dia.',valor_diaria:'180.00',status:'ATIVO',status_aprovacao:'APROVADO',contratavel:true};
const managedGuide={id_guia:'21',dados:{...guide,contatos:contacts},fotos:[],versao:1,estado:'RASCUNHO',status_aprovacao:'PENDENTE'};
const reservation={id_reserva:'12',codigo_confirmacao:'HJ-EXEMPLO',status_codigo:'CONFIRMADA',checkin:day(10),checkout:day(12),quantidade_hospedes:2,valor_total:'300.00',taxas:'0.00',observacoes:null,data_reserva:day(-2)+' 10:00:00',pago_em:day(-1)+' 10:00:00',itens:[{...room,quantidade:1,valor_total:'300.00',quarto_nome:room.nome,hotel_nome:hotel.nome}],hospedagem:{id_hotel:'7',nome:hotel.nome,checkin_inicio:'14:00:00',checkout_fim:'12:00:00',localizacao:location,endereco:{rua:'Rua Exemplo',numero:'100',...location,estado:'SP',cep:'11680000'},contato:{email:'contato@example.test',telefone:null}}};
const booked=(id,offset,paid)=>({id_reserva:id,codigo_confirmacao:'HJ-EXEMPLO'+id,status_codigo:paid?'CONFIRMADA':'PENDENTE',checkin:day(offset),checkout:day(offset+2),quantidade_hospedes:2,valor_total:'300.00',solicitada_em:day(-2)+' 10:00:00',observacoes:paid?'Exemplo: chegada após as 18h.':null,pago:paid,quartos:[{id_tipo_quarto:'9',nome:room.nome,quantidade:1}],hospede:paid?{nome:'Cliente Exemplo',email:'cliente@example.test',telefone:null}:{nome:'Cliente'}});
const tour=(id,offset,situacao)=>({id_contratacao:id,id_reserva:'9'+id,data_servico:day(offset),horario_inicio:'09:00:00',horario_fim:'12:00:00',valor:'180.00',pessoas:2,observacoes:'Exemplo de roteiro cultural.',solicitado_em:day(-2)+' 10:00:00',situacao,cliente:situacao==='PAGA'?{nome:'Cliente Exemplo',email:'cliente@example.test',telefone:null}:{nome:'Cliente'}});
const cityImages=JSON.parse(fs.readFileSync(path.join(root,'frontend/public/images/cities/manifest.json'),'utf8')).images;
const cities=cityImages.map(c=>({chave:c.key,cidade:c.cidade,uf:c.uf,hoteis:1}));
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{const url=new URL(req.url,origin),file=path.resolve(dist,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));if(!file.startsWith(dist+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);});
const captures=[
 {name:'inicio-cidades',route:'/app/home',role:null,title:'Escolha seu destino'},
 {name:'reserva-cliente',route:'/app/booking?quarto=9',role:'CLIENTE',title:'Reservar quarto',setup:async page=>{await page.getByLabel('Check-in',{exact:true}).fill(day(10));await page.getByLabel('Check-out',{exact:true}).fill(day(12));await page.getByLabel('Hóspedes',{exact:true}).fill('2');}},
 {name:'detalhe-reserva',route:'/app/reservations/12',role:'CLIENTE',title:null},
 {name:'hotel-cadastro',route:'/hotel/cadastrar',role:'CLIENTE',title:'Cadastrar minha hospedagem'},
 {name:'hotel-quartos',route:'/hotel/gerenciar/7',role:'GESTOR_HOSPEDAGEM',title:'Gerenciar hospedagem',setup:async page=>{await page.getByRole('button',{name:'Quartos',exact:true}).click();await page.getByRole('button',{name:'Editar quarto e fotos',exact:true}).click();}},
 {name:'hotel-reservas',route:'/hotel/gerenciar/7',role:'GESTOR_HOSPEDAGEM',title:'Gerenciar hospedagem',setup:async page=>{await page.getByRole('navigation',{name:'Seções do cadastro'}).getByRole('button',{name:'Reservas',exact:true}).click();}},
 {name:'guia-cadastro',route:'/guia/cadastro',role:'GUIA',title:'Área do guia'},
 {name:'guia-agenda',route:'/guia/contratacoes',role:'GUIA',title:'Área do guia'}
];
(async()=>{
 await new Promise(resolve=>server.listen(port,'127.0.0.1',resolve));
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const records=[];
 try{
  for(const item of captures){
   const context=await browser.newContext({viewport:{width:1280,height:1050},colorScheme:'light',locale:'pt-BR'});
   if(item.role)await context.addInitScript(()=>sessionStorage.setItem('hospedja.session','sessao-ficticia-exclusiva-captura-local'));
   const page=await context.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.route('**/*',async route=>{
    const url=new URL(route.request().url());if(url.origin!==origin)return route.abort();if(!url.pathname.startsWith('/api/v1/'))return route.continue();
    if(route.request().method()!=='GET')throw Error('Captura tentou operacao mutante: '+url.pathname);
    const p=url.pathname.replace('/api/v1',''),send=data=>route.fulfill({json:{data}});
    if(p==='/usuarios/me')return send({id_usuario:'5',nome:'Pessoa Exemplo',email:'pessoa@example.test',telefone:null,data_nascimento:'1990-01-01',tipo_usuario:item.role,status:'ATIVO'});
    if(p==='/hoteis/cidades')return send({items:cities,total:cities.length,limit:24,offset:0,hasMore:false});
    if(p==='/hoteis')return send([hotel]);if(p==='/hoteis/7')return send(hotel);
    if(p==='/quartos')return send([room]);if(p==='/quartos/9')return send(room);if(p==='/guias')return send([guide]);
    if(p==='/guias/me')return send(managedGuide);if(p==='/guias/me/contratacoes')return send([tour('1',0,'PAGA'),tour('2',4,'AGUARDANDO_ACEITE'),tour('3',7,'AGUARDANDO_PAGAMENTO')]);
    if(p==='/reservas')return send([reservation]);if(p==='/reservas/12')return send(reservation);
    if(p==='/reservas/12/estorno')return send(null);
    if(p==='/minhas-hospedagens')return send({items:[managedHotel],limit:20,offset:0,hasMore:false});
    if(p==='/minhas-hospedagens/7')return send(managedHotel);if(p==='/minhas-hospedagens/7/quartos')return send({items:[managedRoom],limit:20,offset:0,hasMore:false});
    if(p==='/minhas-hospedagens/7/reservas')return send({hotel,items:[booked('12',0,true),booked('13',4,true),booked('14',6,false)],limite:100,hoje:day(0),filtros:{de:day(-30),ate:day(180),status:null}});
    if(p==='/solicitacoes-hospedagem')return send({items:[],limit:20,offset:0,hasMore:false});
    if(p.endsWith('/fotos'))return send({items:[],versao_recurso:1});if(p==='/pagamentos/configuracao')return send({habilitado:true,modo_teste:true,provedor:'MERCADO_PAGO'});
    if(p==='/pesquisas'||p==='/favoritos'||p==='/penalidades/me'||p==='/ocorrencias')return send([]);
    return send([]);
   });
   await page.goto(origin+'/#'+item.route);if(item.title)await page.getByRole('heading',{name:item.title,level:1,exact:true}).waitFor();
   await page.waitForLoadState('networkidle');if(item.setup)await item.setup(page);await page.waitForLoadState('networkidle');
   await page.evaluate(()=>{document.activeElement?.blur();window.scrollTo({top:0,behavior:'instant'});});
   if(errors.length)throw Error(item.name+': '+errors.join('; '));
   await page.screenshot({path:path.join(output,item.name+'.png'),fullPage:false});records.push({file:item.name+'.png',route:item.route,role:item.role,viewport:[1280,1050],data:'fictitious',externalNetwork:'blocked',mutatingApi:'blocked'});
   await context.close();console.log('Captura:',item.name);
  }
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
 fs.writeFileSync(path.join(output,'capturas.json'),JSON.stringify({sourceBuild:'929bf72-compatible frontend from 50b818c',captures:records},null,2)+'\n');
})().catch(error=>{console.error(error.message);server.close();process.exitCode=1;});
