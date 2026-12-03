import {test,expect,type Page,type Route} from '@playwright/test';

// O ViaCEP é sempre simulado: o CI não depende do serviço externo. Qualquer chamada não prevista falha o teste.
type CepReply={status?:number;body?:unknown;delay?:number;abort?:boolean};
const found=(cep:string,rua:string,bairro:string,cidade:string,uf:string)=>({body:{cep:`${cep.slice(0,5)}-${cep.slice(5)}`,logradouro:rua,complemento:'',bairro,localidade:cidade,uf,ddd:'11'}});
const SE=found('01001000','Praça da Sé','Sé','São Paulo','SP');
const PAULISTA=found('01310100','Avenida Paulista','Bela Vista','São Paulo','SP');

async function setup(page:Page,{endereco={},role='CLIENTE',cep={}}:{endereco?:Record<string,string>;role?:string;cep?:Record<string,CepReply>}={}) {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.abort());
  const user={id_usuario:'5',nome:'Pessoa de teste',email:'teste@example.test',telefone:null,data_nascimento:null,tipo_usuario:role,status:'ATIVO'};
  const hotel={id_hotel:'7',dados:{nome:'Pousada de teste',descricao:'Descrição',categoria:'POUSADA',comodidades:[],checkin_inicio:'14:00',checkout_fim:'12:00'},endereco,fotos:[],estado:'RASCUNHO',versao:1};
  const app={id:'3',hotel,quartos:[],estado:'RASCUNHO',versao:1};
  const state={viaCep:[] as string[],patches:[] as any[]};
  await page.addInitScript(()=>sessionStorage.setItem('hospedja.session','fixture-session-not-real'));
  await page.route('https://viacep.com.br/**',async(route:Route)=>{
    const digits=new URL(route.request().url()).pathname.split('/')[2];
    state.viaCep.push(digits);
    const reply=cep[digits];
    if(!reply)return route.fulfill({status:500,body:'não previsto'});
    if(reply.delay)await new Promise(resolve=>setTimeout(resolve,reply.delay));
    if(reply.abort)return route.abort('failed');
    return route.fulfill({status:reply.status||200,json:reply.body??{erro:'true'},headers:{'Access-Control-Allow-Origin':'*'}});
  });
  await page.route('**/api/v1/**',async route=>{
    const req=route.request(),path=new URL(req.url()).pathname.replace('/api/v1',''),method=req.method();
    const respond=(data:unknown)=>route.fulfill({status:200,json:{data}});
    const page_=(items:unknown[])=>({items,limit:20,offset:0,hasMore:false});
    if(path==='/usuarios/me')return respond(user);
    if(['/hoteis','/quartos','/guias','/favoritos'].includes(path))return respond([]);
    if(path==='/solicitacoes-hospedagem/3'&&method==='GET')return respond(app);
    if(path==='/solicitacoes-hospedagem/3'&&method==='PATCH'){const body=req.postDataJSON();state.patches.push(body);Object.assign(hotel.endereco,body.endereco||{});app.versao++;return respond(app);}
    if(path==='/minhas-hospedagens/7'&&method==='GET')return respond(hotel);
    if(path==='/minhas-hospedagens/7/quartos')return respond(page_([]));
    if(path==='/minhas-hospedagens/7/dados'){const body=req.postDataJSON();state.patches.push(body);return respond(hotel);}
    if(path.endsWith('/fotos'))return respond({...page_([]),versao_recurso:1});
    return route.fulfill({status:404,json:{error:{code:'TESTE',message:'Registro não encontrado.'}}});
  });
  return state;
}
async function openAddress(page:Page) {
  await page.goto('/#/hotel/solicitacoes/3');
  await page.getByRole('button',{name:'2. Endereço'}).click();
  await expect(page.getByRole('heading',{name:'Endereço comercial'})).toBeVisible();
}
const field=(page:Page,label:string)=>page.getByLabel(label,{exact:true});

test('CEP é o primeiro campo, preenche rua, bairro, cidade e UF e não salva sozinho',async({page})=>{
  const state=await setup(page,{cep:{'01001000':{...SE,delay:400}}});
  await openAddress(page);
  const labels=await page.locator('.professional-form label').allTextContents();
  expect(labels[0]).toBe('CEP');
  const cep=field(page,'CEP');
  await expect(cep).toHaveAttribute('inputmode','numeric');
  await expect(cep).toHaveAttribute('autocomplete','postal-code');
  await cep.fill('01001000');
  await expect(cep).toHaveValue('01001-000');
  await expect(page.getByText('Buscando endereço...')).toBeVisible();
  await expect(field(page,'Rua ou logradouro')).toHaveValue('Praça da Sé');
  await expect(field(page,'Bairro')).toHaveValue('Sé');
  await expect(field(page,'Cidade')).toHaveValue('São Paulo');
  await expect(field(page,'UF')).toHaveValue('SP');
  await expect(field(page,'Número')).toHaveValue('');
  await expect(field(page,'Complemento')).toHaveValue('');
  await expect(page.getByText('Endereço encontrado. Confira os dados e informe o número.')).toBeVisible();
  // Nada é enviado ao backend até o clique em salvar; todos os campos seguem editáveis.
  await page.waitForTimeout(300);
  expect(state.patches).toHaveLength(0);
  await field(page,'Rua ou logradouro').fill('Praça da Sé (lado ímpar)');
  await field(page,'Número').fill('100');
  await page.getByRole('button',{name:'Salvar endereço e continuar'}).click();
  await expect.poll(()=>state.patches.length).toBe(1);
  expect(state.patches[0].endereco).toEqual({cep:'01001000',rua:'Praça da Sé (lado ímpar)',numero:'100',bairro:'Sé',cidade:'São Paulo',estado:'SP',pais:'BR'});
  expect(state.viaCep).toEqual(['01001000']);
});

test('aceita CEP com hífen, colado e digitado tecla a tecla, com uma consulta por CEP',async({page})=>{
  const state=await setup(page,{cep:{'01001000':SE}});
  await openAddress(page);
  const cep=field(page,'CEP');
  await cep.fill('01001-000');
  await expect(field(page,'Cidade')).toHaveValue('São Paulo');
  await cep.fill('');
  await cep.pressSequentially('01001000',{delay:30});
  await expect(cep).toHaveValue('01001-000');
  await page.evaluate(()=>{const input=document.querySelector<HTMLInputElement>('input[name="cep"]')!;input.focus();const data=new DataTransfer();data.setData('text/plain',' 01.001-000 ');input.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));});
  await expect(cep).toHaveValue('01001-000');
  await page.waitForTimeout(500);
  expect(state.viaCep).toEqual(['01001000']);
});

test('CEP incompleto não consulta e mostra o erro junto ao campo ao salvar',async({page})=>{
  const state=await setup(page);
  await openAddress(page);
  const cep=field(page,'CEP');
  await cep.fill('0100100');
  await field(page,'Número').click();
  await expect(page.getByText('CEP incompleto: informe os 8 dígitos.')).toBeVisible();
  await page.getByRole('button',{name:'Salvar endereço e continuar'}).click();
  await expect(page.getByText('O CEP precisa ter 8 dígitos.')).toBeVisible();
  await expect(cep).toBeFocused();
  await expect(cep).toHaveAttribute('aria-invalid','true');
  expect(state.patches).toHaveLength(0);
  expect(state.viaCep).toHaveLength(0);
});

test('CEP inválido e não encontrado informam o problema e permitem preencher à mão',async({page})=>{
  const state=await setup(page,{cep:{'00000000':{status:400,body:{}},'99999999':{body:{erro:'true'}}}});
  await openAddress(page);
  await field(page,'CEP').fill('00000000');
  await expect(page.getByText('CEP inválido. Confira os 8 dígitos ou preencha o endereço manualmente.')).toBeVisible();
  await field(page,'CEP').fill('99999999');
  await expect(page.getByText('CEP não encontrado. Confira o número ou preencha o endereço manualmente.')).toBeVisible();
  await field(page,'Rua ou logradouro').fill('Rua Manual');
  await field(page,'Cidade').fill('Cidade Manual');
  await field(page,'UF').selectOption('MG');
  await page.getByRole('button',{name:'Salvar endereço e continuar'}).click();
  await expect.poll(()=>state.patches.length).toBe(1);
  expect(state.patches[0].endereco).toMatchObject({cep:'99999999',rua:'Rua Manual',cidade:'Cidade Manual',estado:'MG'});
});

test('retorno parcial deixa rua e bairro para preenchimento manual',async({page})=>{
  await setup(page,{cep:{'38180000':found('38180000','','','Araxá','MG')}});
  await openAddress(page);
  await field(page,'CEP').fill('38180-000');
  await expect(field(page,'Cidade')).toHaveValue('Araxá');
  await expect(field(page,'UF')).toHaveValue('MG');
  await expect(page.getByText('O CEP não informa rua e bairro: preencha manualmente.')).toBeVisible();
  await expect(field(page,'Rua ou logradouro')).toBeEditable();
});

test('falha ou timeout do serviço não bloqueia o formulário e permite tentar de novo',async({page})=>{
  const replies:Record<string,CepReply>={'01001000':{abort:true}};
  const state=await setup(page,{cep:replies});
  await openAddress(page);
  await field(page,'CEP').fill('01001000');
  await expect(page.getByText('Não foi possível consultar o CEP agora. Preencha o endereço manualmente ou tente de novo.')).toBeVisible();
  await expect(field(page,'Rua ou logradouro')).toBeEditable();
  replies['01001000']=SE;
  await page.getByRole('button',{name:'Tentar novamente'}).click();
  await expect(field(page,'Rua ou logradouro')).toHaveValue('Praça da Sé');
  expect(state.viaCep).toEqual(['01001000','01001000']);
});

test('troca rápida de CEP ignora a resposta atrasada do CEP anterior',async({page})=>{
  await setup(page,{cep:{'01001000':{...SE,delay:1500},'01310100':PAULISTA}});
  await openAddress(page);
  await field(page,'CEP').fill('01001000');
  await expect(page.getByText('Buscando endereço...')).toBeVisible();
  await field(page,'CEP').fill('01310-100');
  await expect(field(page,'Rua ou logradouro')).toHaveValue('Avenida Paulista');
  await page.waitForTimeout(1800);
  await expect(field(page,'Rua ou logradouro')).toHaveValue('Avenida Paulista');
  await expect(field(page,'Bairro')).toHaveValue('Bela Vista');
});

test('edição manual feita durante a consulta é preservada e o conflito é decidido pelo usuário',async({page})=>{
  await setup(page,{cep:{'01001000':{...SE,delay:800}}});
  await openAddress(page);
  await field(page,'CEP').fill('01001000');
  await field(page,'Rua ou logradouro').fill('Rua que eu digitei');
  await expect(field(page,'Cidade')).toHaveValue('São Paulo');
  await expect(field(page,'Rua ou logradouro')).toHaveValue('Rua que eu digitei');
  await expect(page.getByText(/Você digitou Rua que eu digitei em rua; o CEP indica Praça da Sé/)).toBeVisible();
  await page.getByRole('button',{name:'Usar o do CEP'}).click();
  await expect(field(page,'Rua ou logradouro')).toHaveValue('Praça da Sé');
  await expect(page.getByRole('button',{name:'Usar o do CEP'})).toHaveCount(0);
});

test('endereço salvo abre sem consulta; trocar o CEP substitui o endereço e pede conferência do número',async({page})=>{
  const state=await setup(page,{role:'GESTOR_HOSPEDAGEM',endereco:{rua:'Rua de teste',numero:'10',complemento:'Sala 2',bairro:'Centro',cidade:'Uberaba',estado:'MG',cep:'38010000',pais:'BR'},cep:{'01001000':SE}});
  await page.goto('/#/hotel/gerenciar/7');
  await page.getByRole('button',{name:'Endereço'}).click();
  await expect(field(page,'CEP')).toHaveValue('38010-000');
  await page.waitForTimeout(500);
  expect(state.viaCep).toHaveLength(0);
  await field(page,'CEP').fill('01001-000');
  await expect(field(page,'Rua ou logradouro')).toHaveValue('Praça da Sé');
  await expect(field(page,'Cidade')).toHaveValue('São Paulo');
  await expect(field(page,'Número')).toHaveValue('10');
  await expect(field(page,'Complemento')).toHaveValue('Sala 2');
  await expect(page.getByText('O CEP mudou:')).toBeVisible();
  expect(state.patches).toHaveLength(0);
  await page.getByRole('button',{name:'Salvar endereço'}).click();
  await expect.poll(()=>state.patches.length).toBe(1);
  expect(state.patches[0].endereco).toEqual({cep:'01001000',rua:'Praça da Sé',bairro:'Sé',cidade:'São Paulo',estado:'SP'});
});
