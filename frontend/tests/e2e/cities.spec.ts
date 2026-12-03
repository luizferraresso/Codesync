import {test,expect,type Page,type TestInfo} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
const day=(n:number)=>new Date(Date.now()+n*86400000).toISOString().slice(0,10);
const cities=[{chave:'brasilia|DF',cidade:'Brasília',uf:'DF',hoteis:1},{chave:'recife|PE',cidade:'Recife',uf:'PE',hoteis:2},{chave:'sao paulo|SP',cidade:'São Paulo',uf:'SP',hoteis:1},{chave:'ubatuba|SP',cidade:'Ubatuba',uf:'SP',hoteis:1},{chave:'uberlandia|MG',cidade:'Uberlândia',uf:'MG',hoteis:1}];
async function fixture(page:Page) {
  const state={calls:[] as {path:string;query:URLSearchParams}[],failCities:false,failSearch:false,empty:false,paginate:false,ambiguous:false};
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());if(url.origin!==`http://127.0.0.1:${process.env.PLAYWRIGHT_PORT||4173}`)return route.abort();
    if(!url.pathname.startsWith('/api/v1/'))return route.continue();
    const path=url.pathname.replace('/api/v1','');state.calls.push({path,query:url.searchParams});
    const send=(data:unknown)=>route.fulfill({json:{data}}),error=()=>route.fulfill({status:503,json:{error:{code:'INDISPONIVEL',message:'Serviço temporariamente indisponível'}}});
    if(path==='/hoteis/cidades'){
      if(state.failCities)return error();const list=state.empty?[]:cities;const offset=Number(url.searchParams.get('offset')||0),limit=state.paginate?2:24;
      return send({items:list.slice(offset,offset+limit),total:list.length,limit,offset,hasMore:offset+limit<list.length});
    }
    if(path==='/hoteis/destinos')return send(state.ambiguous?[{tipo:'CIDADE',cidade:'São João',uf:'MG',bairro:null,hoteis:1,rotulo:'São João, MG'},{tipo:'CIDADE',cidade:'São João',uf:'SP',bairro:null,hoteis:1,rotulo:'São João, SP'}]:cities.filter(c=>c.cidade==='Ubatuba').map(c=>({...c,tipo:'CIDADE',bairro:null,rotulo:`${c.cidade}, ${c.uf}`})));
    const selected=url.searchParams.get('cidade')||'Ubatuba';
    const hotel={id_hotel:'7',nome:`Hospedagem em ${selected}`,categoria:'HOTEL',descricao:'Uma hospedagem fictícia para testar o fluxo.',status:'ATIVO',localizacao:{cidade:selected,uf:'SP',bairro:'Centro'},oferta:{id_tipo_quarto:'9',nome:'Duplo',capacidade:2,quartos:1,valor_diaria:'219.50',noites:url.searchParams.has('checkin')?2:null,total:url.searchParams.has('checkin')?'439.00':null}};
    if(path==='/hoteis')return state.failSearch?error():send([hotel]);
    if(path==='/quartos')return send([{id_tipo_quarto:'9',id_hotel:'7',nome:'Duplo',tipo:'STANDARD',status:'DISPONIVEL',capacidade:2,quantidade_disponivel:2,valor_diaria:'219.50'}]);
    if(path==='/guias'||path==='/favoritos')return send([]);
    if(path.endsWith('/fotos'))return send({items:[]});
    if(path==='/pagamentos/configuracao')return send({habilitado:false});
    return route.fulfill({status:404,json:{error:{code:'NAO_ENCONTRADO',message:'Não encontrado'}}});
  });return state;
}
async function check(page:Page,info:TestInfo,label:string) {
  for(const width of [360,1280]){
    await page.setViewportSize({width,height:900});await page.waitForLoadState('networkidle');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa']).exclude('.logo-wordmark').analyze();expect(result.violations.map(v=>v.id)).toEqual([]);
    // O axe e o carregamento lazy podem deixar foco/rolagem no meio da página.
    await page.evaluate(()=>{if(document.activeElement instanceof HTMLElement)document.activeElement.blur();window.scrollTo({top:0,behavior:'instant'});});
    await expect.poll(()=>page.evaluate(()=>scrollY)).toBe(0);
    if(width>=768)expect((await page.getByRole('navigation',{name:'Navegação principal'}).boundingBox())!.y).toBe(0);
    await page.screenshot({path:info.outputPath(`${label}-${width}.png`),fullPage:true});
  }
}
test('entrada oferece cidades reais com fotos locais e créditos sem carregar todos os quartos',async({page},info)=>{
  const state=await fixture(page);await page.goto('/#/app/home');await expect(page.getByRole('heading',{name:'Escolha seu destino',exact:true})).toBeVisible();
  await expect(page.locator('.city-card')).toHaveCount(5);expect(state.calls.some(c=>c.path==='/quartos'||c.path==='/hoteis')).toBe(false);
  for(const img of await page.locator('.city-card img').all()){await img.scrollIntoViewIfNeeded();await expect.poll(()=>img.evaluate((node:HTMLImageElement)=>node.naturalWidth)).toBeGreaterThan(0);}
  await page.getByText('Créditos da foto de Brasília',{exact:true}).click();await expect(page.getByRole('link',{name:'CC BY 2.0'})).toBeVisible();
  await check(page,info,'cidades');
});
test('card abre só a cidade escolhida e mostra diária sem inventar total; voltar restaura destinos',async({page})=>{
  await fixture(page);await page.goto('/#/app/home');await page.getByRole('link',{name:'Ver hospedagens em Ubatuba, SP'}).click();
  await expect(page).toHaveURL(/cidade=Ubatuba&uf=SP/);await expect(page.getByRole('heading',{name:'Hospedagens em Ubatuba, SP',exact:true})).toBeVisible();await expect(page.getByText('R$ 219,50',{exact:true})).toBeVisible();await expect(page.getByText(/no total \(/)).toHaveCount(0);
  await page.goBack();await expect(page.locator('.city-card')).toHaveCount(5);
});
test('datas e hóspedes seguem no card e trocar cidade preserva o período sem bairro antigo',async({page})=>{
  const state=await fixture(page);const period=`checkin=${day(10)}&checkout=${day(12)}&hospedes=2`;
  await page.goto(`/#/app/home?${period}`);await page.getByRole('link',{name:'Ver hospedagens em Ubatuba, SP'}).click();await expect(page.getByText('R$ 439,00 no total (2 noites)')).toBeVisible();
  const query=state.calls.find(c=>c.path==='/hoteis'&&c.query.get('cidade'));expect(query?.query.get('checkin')).toBe(day(10));
  await page.getByRole('button',{name:'Trocar cidade',exact:true}).click();await expect(page.locator('.city-card')).toHaveCount(5);expect(new URL(page.url().split('#')[1],'http://local').searchParams.has('cidade')).toBe(false);expect(page.url()).toContain(`checkin=${day(10)}`);
});
test('erro de cidades oferece nova tentativa, vazio é distinto de falha e imagem quebrada não troca de cidade',async({page})=>{
  const state=await fixture(page);state.failCities=true;await page.goto('/#/app/home');await expect(page.getByText('Serviço temporariamente indisponível',{exact:true})).toBeVisible();state.failCities=false;await page.getByRole('button',{name:'Tentar novamente'}).click();await expect(page.locator('.city-card')).toHaveCount(5);
  await page.route('**/images/cities/ubatuba-sp.webp',route=>route.abort());await page.reload();await expect(page.getByRole('link',{name:'Ver hospedagens em Ubatuba, SP'}).locator('.city-image-placeholder')).toBeVisible();
  state.empty=true;await page.getByRole('button',{name:'Atualizar destinos'}).click();await expect(page.getByText('Ainda não há cidades com hospedagens disponíveis. Volte em breve.')).toBeVisible();
});
test('paginação mantém todos os destinos sem duplicar cards',async({page})=>{
  const state=await fixture(page);state.paginate=true;await page.goto('/#/app/home');await expect(page.locator('.city-card')).toHaveCount(2);await page.getByRole('button',{name:'Ver mais cidades'}).click();await expect(page.locator('.city-card')).toHaveCount(4);await page.getByRole('button',{name:'Ver mais cidades'}).click();await expect(page.locator('.city-card')).toHaveCount(5);await expect(page.getByRole('button',{name:'Ver mais cidades'})).toHaveCount(0);
});
test('busca digitada ambígua exige escolha explícita e respeita UF',async({page})=>{
  const state=await fixture(page);state.ambiguous=true;await page.setViewportSize({width:1280,height:900});await page.goto('/#/app/home');
  await page.getByRole('combobox',{name:'Onde'}).fill('São João');await page.getByRole('button',{name:'Explorar',exact:true}).click();await expect(page.getByText('Escolha um destino da lista',{exact:true})).toBeVisible();
  await page.getByRole('combobox',{name:'Onde'}).fill('São João, SP');await page.getByRole('button',{name:'Explorar',exact:true}).click();await expect(page.getByRole('heading',{name:'Hospedagens em São João, SP',exact:true})).toBeVisible();
});
test('mudar de cidade limpa categoria oculta e busca vazia continua sem sugerir hospedagens alheias',async({page})=>{
  const state=await fixture(page);await page.goto('/#/app/home?cidade=Ubatuba&uf=SP');await page.getByRole('button',{name:'Resorts',exact:true}).click();
  await page.getByRole('button',{name:'Trocar cidade',exact:true}).click();await page.getByRole('link',{name:'Ver hospedagens em São Paulo, SP'}).click();await expect(page.getByRole('button',{name:'Todos',exact:true})).toHaveAttribute('aria-pressed','true');
  state.failSearch=true;await page.reload();await expect(page.getByText('Serviço temporariamente indisponível',{exact:true}).first()).toBeVisible();await expect(page.locator('.hotel-card')).toHaveCount(0);
});

test('card funciona por teclado e detalhes preservam destino e período ao voltar',async({page})=>{
  await fixture(page);
  const period=`checkin=${day(10)}&checkout=${day(12)}&hospedes=2`;
  await page.goto(`/#/app/home?${period}`);
  const card=page.getByRole('link',{name:'Ver hospedagens em Ubatuba, SP'});
  await card.focus();await expect(card).toBeFocused();await page.keyboard.press('Enter');
  await page.getByRole('link',{name:'Conhecer Hospedagem em Ubatuba'}).click();
  await expect(page.getByRole('heading',{level:1,name:'Hospedagem em Ubatuba'})).toBeVisible();
  await expect(page.getByRole('link',{name:'Voltar',exact:true})).toHaveAttribute('href',`#/app/home?cidade=Ubatuba&uf=SP&${period}`);
  await page.getByRole('link',{name:'Ver detalhes',exact:true}).click();
  await page.getByRole('link',{name:'Voltar',exact:true}).click();
  await page.getByRole('link',{name:'Voltar',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Hospedagens em Ubatuba, SP',exact:true})).toBeVisible();
  await page.goBack();await page.goForward();
  await expect(page.getByRole('heading',{name:'Hospedagens em Ubatuba, SP',exact:true})).toBeVisible();
});

test('resposta atrasada de outra cidade é descartada',async({page})=>{
  await fixture(page);
  let release!:()=>void,entered=false,finished=false;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/api/v1/hoteis?**',async route=>{
    if(new URL(route.request().url()).searchParams.get('cidade')==='Ubatuba'){
      entered=true;await gate;
      try{await route.fallback();}catch{/* A navegação cancelou esta requisição. */}
      finally{finished=true;}
    }else await route.fallback();
  });
  await page.goto('/#/app/home?cidade=Ubatuba&uf=SP');await expect.poll(()=>entered).toBe(true);
  await page.evaluate(()=>{location.hash='/app/home?cidade=Recife&uf=PE';});
  await expect(page.locator('.hotel-card h3')).toHaveText('Hospedagem em Recife');
  release();await expect.poll(()=>finished).toBe(true);
  await expect(page.locator('.hotel-card h3')).toHaveText('Hospedagem em Recife');
  await expect(page.getByText('Hospedagem em Ubatuba',{exact:true})).toHaveCount(0);
});
