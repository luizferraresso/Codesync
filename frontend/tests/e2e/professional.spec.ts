import {test,expect,type Page} from '@playwright/test';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jH0cAAAAASUVORK5CYII=','base64');
async function fixture(page:Page,role='CLIENTE') {
  // Fontes externas não participam do fluxo e não devem atrasar os testes locais/CI.
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.abort());
  const user={id_usuario:'5',nome:'Pessoa de teste',email:'teste@example.test',telefone:null,data_nascimento:null,tipo_usuario:role,status:'ATIVO'};
  const hotel={id_hotel:'7',dados:{nome:'Pousada de teste',descricao:'Descrição de teste',categoria:'POUSADA',comodidades:['Wi-Fi'],checkin_inicio:'14:00',checkout_fim:'12:00'},endereco:{rua:'Rua de teste',numero:'10',cidade:'Uberaba',estado:'MG',cep:'38000000',pais:'BR'},fotos:[],estado:'RASCUNHO',versao:1};
  const guide={id_guia:'21',dados:{nome:'Guia de teste',descricao:'Apresentação original',especialidade:'Cultura',area_atuacao:'Uberaba',servicos_oferecidos:'Passeios',valor_diaria:'180.00'},fotos:[],estado:'APROVADA',status_aprovacao:'APROVADO',versao:1};
  const app={id:'3',hotel,quartos:[] as any[],estado:'RASCUNHO',versao:1};
  const state={user,hotel,guide,app,created:false,photo:false,conflict:false,disabledRecovery:false,requests:[] as {path:string;method:string;body:any;key?:string;contentType?:string}[]};
  await page.addInitScript(()=>sessionStorage.setItem('hospedja.session','fixture-session-not-real'));
  await page.route('**/api/v1/**',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname.replace('/api/v1',''),method=req.method(),contentType=req.headers()['content-type']||'';
    const body=method==='GET'||contentType.startsWith('multipart/form-data')?null:req.postDataJSON();
    state.requests.push({path,method,body,key:req.headers()['idempotency-key'],contentType});
    const respond=(data:unknown,status=200)=>route.fulfill({status,json:{data}});
    const fail=(code:number,message:string)=>route.fulfill({status:code,json:{error:{code:'TESTE',message}}});
    const pageOf=(items:any[])=>({items,limit:20,offset:0,hasMore:false});
    const photo=()=>({id:'1',principal:true,ordem:0,legenda:'Foto de teste',url_leitura:'/api/v1/media/GUIA/1',thumbnail_url:'/api/v1/media/GUIA/1/thumbnail'});
    if(path==='/hoteis/cidades')return respond({items:state.hotel.estado==='APROVADA'&&state.app.quartos.length?[{chave:'uberaba|MG',cidade:'Uberaba',uf:'MG',hoteis:1}]:[],total:state.hotel.estado==='APROVADA'&&state.app.quartos.length?1:0,limit:24,offset:0,hasMore:false});
    if(path==='/usuarios/me')return respond(state.user);
    if(path==='/auth/login')return respond({user:state.user,token:'fixture-session-not-real'});
    if(path==='/hoteis')return respond(state.hotel.estado==='APROVADA'?[{...state.hotel.dados,id_hotel:'7',status:'ATIVO',estado_publicacao:'APROVADA',versao:state.hotel.versao}]:[]);
    if(path==='/quartos')return respond([]);
    if(path==='/guias')return respond(state.guide.estado==='APROVADA'?[{...state.guide.dados,id_guia:'21',status:'ATIVO',status_aprovacao:'APROVADO',estado_publicacao:'APROVADA'}]:[]);
    if(path.startsWith('/media/'))return route.fulfill({status:200,contentType:'image/png',body:png});
    if(path.endsWith('/fotos')&&method==='GET')return respond({...pageOf(state.photo?[photo()]:[]),versao_recurso:state.guide.versao});
    if(path.endsWith('/fotos')&&method==='POST'){state.photo=true;state.guide.versao++;state.guide.estado='RASCUNHO';return respond({foto:photo(),versao_recurso:state.guide.versao},201);}
    if(path==='/guias/me'&&method==='GET')return respond(state.guide);
    if(path==='/guias/me'&&method==='PATCH'){
      if(state.conflict)return fail(409,'O cadastro foi alterado em outra sessão. Atualize antes de salvar.');
      Object.assign(state.guide.dados,body.alteracoes);state.guide.versao++;state.guide.estado='RASCUNHO';return respond(state.guide);
    }
    if(path==='/guias/me/enviar'){state.guide.estado='ENVIADA';state.guide.versao++;return respond(state.guide);}
    if(path==='/solicitacoes-hospedagem'&&method==='GET')return respond(pageOf(state.created?[state.app]:[]));
    if(path==='/solicitacoes-hospedagem'&&method==='POST'){state.created=true;Object.assign(state.hotel.dados,body.hotel);return respond(state.app,201);}
    if(path==='/solicitacoes-hospedagem/3'&&method==='GET')return respond(state.app);
    if(path==='/solicitacoes-hospedagem/3'&&method==='PATCH'){if(body.hotel)Object.assign(state.hotel.dados,body.hotel);if(body.endereco)Object.assign(state.hotel.endereco,body.endereco);state.app.versao++;state.hotel.versao++;return respond(state.app);}
    if(path==='/solicitacoes-hospedagem/3/quartos'&&method==='POST'){const room={id_tipo_quarto:'9',id_hotel:'7',dados:body.quarto,fotos:[],versao:1,estado:'RASCUNHO'};state.app.quartos.push(room);state.app.versao++;return respond(room,201);}
    if(path==='/solicitacoes-hospedagem/3/enviar'){state.app.estado='ENVIADA';state.hotel.estado='ENVIADA';state.app.versao++;state.hotel.versao=state.app.versao;return respond(state.app);}
    if(path==='/minhas-hospedagens')return respond(pageOf([state.hotel]));
    if(path==='/admin/cadastros')return respond(pageOf([{id:'7',dominio:'HOTEL',nome:state.hotel.dados.nome,estado:state.hotel.estado,versao:state.hotel.versao}]));
    if(path==='/admin/cadastros/HOTEL/7'&&method==='GET')return respond({domain:'HOTEL',hotel:state.hotel,quartos:state.app.quartos});
    if(path==='/admin/cadastros/HOTEL/7/decisao'){state.hotel.estado=body.decisao;state.hotel.versao++;return respond({domain:'HOTEL',hotel:state.hotel,quartos:state.app.quartos});}
    if(path==='/auth/forgot-password')return state.disabledRecovery?fail(503,'Recuperação de senha temporariamente indisponível.'):respond({message:'Se houver uma conta elegível, enviaremos as instruções de recuperação.'},202);
    if(path==='/auth/reset-password')return respond({message:'Senha redefinida.'});
    return fail(404,'Registro não encontrado.');
  });
  return state;
}

test('cliente salva cadastro de hospedagem em etapas e envia com idempotência',async({page})=>{
  const state=await fixture(page);
  await page.goto('/#/hotel');
  await page.getByRole('link',{name:'Cadastrar minha hospedagem',exact:true}).click();
  await page.getByLabel('Nome da hospedagem').fill('Hospedagem criada na interface');
  await page.getByLabel('Descrição',{exact:true}).fill('Descrição profissional para aprovação.');
  await page.getByRole('button',{name:'Salvar dados e continuar'}).click();
  await expect(page).toHaveURL(/solicitacoes\/3/);
  await expect(page.getByRole('heading',{name:'Endereço comercial'})).toBeVisible();
  await page.getByLabel('Rua ou logradouro',{exact:true}).fill('Rua da apresentação');
  await page.getByRole('button',{name:'Salvar endereço e continuar'}).click();
  await page.getByRole('button',{name:'Adicionar tipo de quarto'}).click();
  await page.getByLabel('Nome do tipo de quarto').fill('Quarto família');
  await page.getByLabel('Capacidade de hóspedes').fill('4');
  await page.getByLabel('Diária (R$)',{exact:true}).fill('250');
  await page.getByLabel('Quantidade disponível').fill('2');
  await page.getByRole('button',{name:'Salvar novo quarto'}).click();
  await expect(page.getByRole('heading',{name:'Quarto família',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'5. Revisar e enviar'}).click();
  await page.getByRole('button',{name:'Enviar para aprovação',exact:true}).click();
  await expect(page.getByText('Cadastro enviado para aprovação.',{exact:true})).toBeVisible();
  expect(state.app.estado).toBe('ENVIADA');
  expect(state.requests.find(item=>item.path.endsWith('/enviar'))?.key).toMatch(/^[0-9a-f-]{36}$/);
  expect(state.requests.find(item=>item.path==='/solicitacoes-hospedagem'&&item.method==='POST')?.body.hotel.nome).toBe('Hospedagem criada na interface');
});

test('guia edita somente os campos alterados e reenvia a ficha',async({page})=>{
  const state=await fixture(page,'GUIA');
  await page.goto('/#/guia');await page.getByRole('button',{name:'Editar meu cadastro'}).click();
  await page.getByLabel('Apresentação profissional').fill('Apresentação revisada pelo próprio guia.');
  await page.getByRole('button',{name:'Salvar alterações',exact:true}).click();
  await expect(page.getByText('Situação: Rascunho')).toBeVisible();
  const body=state.requests.find(item=>item.path==='/guias/me'&&item.method==='PATCH')?.body;
  expect(body).toEqual({versao_esperada:1,alteracoes:{descricao:'Apresentação revisada pelo próprio guia.'}});
  await page.getByRole('button',{name:'Situação da aprovação',exact:true}).click();await page.getByRole('button',{name:'Enviar para aprovação',exact:true}).click();
  await expect(page.getByText('Situação: Enviado para aprovação')).toBeVisible();
});

test('conflito de versão preserva formulário e mostra erro ao guia',async({page})=>{
  const state=await fixture(page,'GUIA');state.conflict=true;
  await page.goto('/#/guia');await page.getByRole('button',{name:'Editar meu cadastro'}).click();await page.getByLabel('Apresentação profissional').fill('Alteração não salva.');await page.getByRole('button',{name:'Salvar alterações',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('outra sessão');await expect(page.getByLabel('Apresentação profissional')).toHaveValue('Alteração não salva.');
});

test('admin aprova hospedagem na fila e ela aparece no catálogo',async({page})=>{
  const state=await fixture(page,'ADMIN');state.hotel.estado='ENVIADA';
  state.app.quartos.push({id_tipo_quarto:'9',id_hotel:'7',dados:{nome:'Quarto publicado',capacidade:2,valor_diaria:'150.00',quantidade_disponivel:1},estado:'APROVADA',versao:1});
  await page.goto('/#/app/admin/cadastros');await page.getByRole('link',{name:/Pousada de teste/}).click();
  await page.getByRole('button',{name:'Aprovar ou reprovar',exact:true}).click();await page.getByRole('button',{name:'Aprovar cadastro',exact:true}).click();
  await expect(page.getByText('Cadastro aprovado e publicado.',{exact:true})).toBeVisible();
  expect(state.requests.find(item=>item.path.endsWith('/decisao'))?.key).toMatch(/^[0-9a-f-]{36}$/);
  await page.goto('/#/app/home');await page.getByRole('link',{name:'Ver hospedagens em Uberaba, MG'}).click();await expect(page.getByRole('heading',{name:'Pousada de teste'})).toBeVisible();
});

test('foto inválida é recusada e imagem válida usa multipart com prévia',async({page})=>{
  const state=await fixture(page,'GUIA');
  await page.goto('/#/guia');await page.getByRole('button',{name:'Fotos',exact:true}).click();
  await page.getByLabel('Selecionar foto').setInputFiles({name:'arquivo.txt',mimeType:'text/plain',buffer:Buffer.from('texto')});
  await expect(page.getByRole('alert')).toContainText('JPEG, PNG ou WebP');
  expect(state.requests.filter(item=>item.method==='POST'&&item.path.endsWith('/fotos'))).toHaveLength(0);
  await page.getByLabel('Selecionar foto').setInputFiles({name:'foto.png',mimeType:'image/png',buffer:png});
  await expect(page.getByAltText('Prévia da foto selecionada')).toBeVisible();await page.getByRole('button',{name:'Enviar foto',exact:true}).click();
  await expect(page.getByText('Foto enviada.',{exact:false})).toBeVisible();
  expect(state.requests.find(item=>item.method==='POST'&&item.path.endsWith('/fotos'))?.contentType).toMatch(/^multipart\/form-data; boundary=/);
  await expect(page.getByAltText('Foto de teste')).toBeVisible();
});

test('foto de câmera de 16 MP é reduzida no aparelho antes do envio',async({page})=>{
  const state=await fixture(page,'GUIA');let uploaded:Buffer|null=null;
  await page.route('**/api/v1/guias/me/fotos',async route=>{if(route.request().method()==='POST')uploaded=route.request().postDataBuffer();return route.fallback();});
  await page.goto('/#/guia');await page.getByRole('button',{name:'Fotos',exact:true}).click();
  const big=await page.evaluate(async()=>{const c=document.createElement('canvas');c.width=4624;c.height=3472;const x=c.getContext('2d')!;
    const g=x.createLinearGradient(0,0,4624,3472);g.addColorStop(0,'#7c3aed');g.addColorStop(1,'#f59e0b');x.fillStyle=g;x.fillRect(0,0,4624,3472);
    const b:Blob=await new Promise(r=>c.toBlob(v=>r(v!),'image/jpeg',0.92));return Array.from(new Uint8Array(await b.arrayBuffer()));});
  await page.getByLabel('Selecionar foto').setInputFiles({name:'IMG_camera.jpg',mimeType:'image/jpeg',buffer:Buffer.from(big)});
  await expect(page.getByAltText('Prévia da foto selecionada')).toBeVisible();
  const size=await page.getByAltText('Prévia da foto selecionada').evaluate((img:HTMLImageElement)=>new Promise<[number,number]>(r=>{const done=()=>r([img.naturalWidth,img.naturalHeight]);img.complete?done():img.onload=done;}));
  expect(size).toEqual([2560,1922]);
  await page.getByRole('button',{name:'Enviar foto',exact:true}).click();
  await expect(page.getByText('Foto enviada.',{exact:false})).toBeVisible();
  expect(uploaded).not.toBeNull();const body=uploaded!.toString('latin1');
  expect(body).toContain('filename="IMG_camera.jpg"');expect(body).toContain('Content-Type: image/jpeg');
  expect(uploaded!.length).toBeLessThan(5*1024*1024);
  expect(state.requests.filter(item=>item.method==='POST'&&item.path.endsWith('/fotos'))).toHaveLength(1);
});

test('ficha de guia em rascunho explica o próximo passo e não oferece decisão ao ADMIN',async({page})=>{
  const state=await fixture(page,'ADMIN');
  await page.route('**/api/v1/admin/cadastros/GUIA/2',route=>route.fulfill({json:{data:{domain:'GUIA',guia:{...state.guide,id_guia:'2',estado:'RASCUNHO',status_aprovacao:'PENDENTE'}}}}));
  await page.goto('/#/app/admin/cadastros/GUIA/2');await page.getByRole('button',{name:'Aprovar ou reprovar',exact:true}).click();
  await expect(page.getByText('Este cadastro ainda está em rascunho',{exact:false})).toBeVisible();
  await expect(page.getByRole('button',{name:'Aprovar cadastro',exact:true})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Reprovar cadastro',exact:true})).toBeDisabled();
  expect(state.requests.filter(item=>item.path.endsWith('/decisao'))).toHaveLength(0);
});

test('recuperação usa resposta genérica e reset remove token do endereço',async({page})=>{
  const state=await fixture(page);
  await page.goto('/#/forgot-password');await page.getByLabel('E-mail da conta').fill('teste@example.test');await page.getByRole('button',{name:'Enviar instruções'}).click();await expect(page.getByRole('status')).toContainText('Se houver uma conta elegível');
  await page.goto('/#/reset-password?token=token-ficticio-somente-fixture');
  await expect(page).toHaveURL(/#\/reset-password$/);await page.getByLabel('Nova senha',{exact:true}).fill('NovaSenhaTeste123!');await page.getByLabel('Confirmar nova senha').fill('NovaSenhaTeste123!');await page.getByRole('button',{name:'Salvar nova senha'}).click();
  await expect(page.getByRole('status')).toContainText('Senha redefinida com sucesso');
  expect(state.requests.find(item=>item.path==='/auth/reset-password')?.body.token).toBe('token-ficticio-somente-fixture');
  expect(state.requests.find(item=>item.path==='/auth/reset-password')?.key).toMatch(/^[0-9a-f-]{36}$/);
  expect(await page.evaluate(()=>sessionStorage.getItem('hospedja.session'))).toBeNull();
});

test('recuperação desabilitada mostra indisponibilidade e perfil indevido não monta painel',async({page})=>{
  const state=await fixture(page,'GUIA');state.disabledRecovery=true;
  await page.goto('/#/forgot-password');await page.getByLabel('E-mail da conta').fill('teste@example.test');await page.getByRole('button',{name:'Enviar instruções'}).click();await expect(page.getByRole('alert')).toContainText('indisponível');
  await page.goto('/#/hotel');await expect(page.getByRole('heading',{name:'Acesso restrito'})).toBeVisible();expect(state.requests.some(item=>item.path==='/solicitacoes-hospedagem')).toBe(false);
});
