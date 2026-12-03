'use strict';
// Telas das áreas profissionais (P2–P6) no Android físico, com a sessão ADMIN já aberta pelo responsável.
// SOMENTE LEITURA: não cria cadastro, não envia foto, não decide aprovação e não dispara e-mail no RDS de produção.
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module'),{createHash}=require('node:crypto');
const req=createRequire(path.resolve(__dirname,'../../frontend/package.json'));
const {_android}=req('playwright'),expect=req('@playwright/test').expect.configure({timeout:20000});
(async()=>{
  const devices=await _android.devices({omitDriverInstall:true});if(devices.length!==1)throw Error('Conecte apenas o celular autorizado.');
  const device=devices[0];device.setDefaultTimeout(20000);let page;
  const apkPath=path.resolve(__dirname,'../../frontend/android/app/build/outputs/apk/debug/app-debug.apk');
  const result={checkedAtUtc:new Date().toISOString(),physicalDevice:true,model:device.model(),
    apkSha256:createHash('sha256').update(fs.readFileSync(apkPath)).digest('hex'),
    credentialsRead:false,productionBusinessWrites:false,emailSent:false,checks:[]};
  const navigate=async hash=>page.evaluate(value=>{location.hash=value;},hash);
  const check=name=>{result.checks.push({name,status:'PASS'});console.log('PASS: '+name);};
  const noHorizontalScroll=async label=>{if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))throw Error(label+' desloca a página no celular');};
  try {
    await device.shell('am start -n br.com.codesync.hospedja/.MainActivity');
    await new Promise(resolve=>setTimeout(resolve,1600));
    page=await(await device.webView({pkg:'br.com.codesync.hospedja'})).page();
    await page.waitForFunction(()=>Boolean(document.getElementById('root')?.children.length));
    await navigate('/app/profile');
    const admin=page.getByText('Administrador',{exact:true}),retry=page.getByRole('button',{name:'Tentar novamente',exact:true});
    const login=page.getByRole('button',{name:'Entrar',exact:true});
    await expect(admin.or(retry).or(login).first()).toBeVisible();
    if(await login.isVisible())throw Error('Sessão ausente: entre com a conta ADMIN no próprio celular e repita.');
    if(await retry.isVisible())await retry.click();
    await expect(admin).toBeVisible();
    check('Sessão ADMIN válida após a troca de senha (novo login)');

    await expect(page.getByRole('link',{name:/Administração de cadastros/})).toBeVisible();
    await expect(page.getByRole('link',{name:/Área da hospedagem/})).toBeVisible();
    check('Perfil mostra os atalhos das áreas profissionais para o ADMIN');

    await page.getByRole('link',{name:/Administração de cadastros/}).click();
    await expect(page.getByRole('heading',{name:'Administração de cadastros'})).toBeVisible();
    await page.getByLabel('Situação').selectOption('');
    const queue=page.getByText('Nenhum cadastro corresponde aos filtros.').or(page.getByRole('link',{name:/Analisar cadastro/}).first());
    await expect(queue).toBeVisible();
    await noHorizontalScroll('Fila de cadastros');
    check('Fila administrativa carrega da API AWS com filtro "Todas"');

    await navigate('/hotel');
    await expect(page.getByRole('heading',{name:'Área da hospedagem'})).toBeVisible();
    await expect(page.getByRole('heading',{name:'Minhas solicitações'})).toBeVisible();
    await expect(page.getByRole('heading',{name:'Hospedagens que administro'})).toBeVisible();
    await noHorizontalScroll('Área da hospedagem');
    check('Área da hospedagem lista solicitações e hospedagens do ADMIN');

    await page.getByRole('link',{name:'Cadastrar minha hospedagem'}).click();
    await expect(page.getByRole('navigation',{name:'Etapas do cadastro'})).toBeVisible();
    await expect(page.getByLabel(/Nome da hospedagem/)).toBeVisible();
    await page.getByLabel(/Nome da hospedagem/).click();
    await new Promise(resolve=>setTimeout(resolve,800));
    await device.shell('input keyevent 4'); // fecha o teclado virtual sem enviar nada
    await noHorizontalScroll('Formulário de hospedagem');
    check('Formulário em etapas abre e aceita foco com teclado virtual (nada foi salvo)');

    await device.shell('input keyevent 4');
    await page.waitForFunction(()=>location.hash==='#/hotel');
    check('Botão Voltar retorna do formulário para a área da hospedagem');

    await navigate('/app/home');
    await expect(page.getByRole('button',{name:'Atualizar catálogo',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Atualizar catálogo',exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('[aria-label^="Carregando fotos de"], [data-photo-state="loading"]'));
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('img[src^="blob:"]')).every(img=>img.complete&&img.naturalWidth>0));
    const photos=await page.locator('img[src^="blob:"]').count();
    result.catalogPhotosRendered=photos;
    check(`Catálogo atualizado na AWS (${photos} foto(s) publicada(s) exibida(s))`);

    await navigate('/forgot-password');
    await expect(page.getByLabel(/E-mail/).first()).toBeVisible();
    await noHorizontalScroll('Recuperação de senha');
    check('Tela de recuperação de senha abre no app (sem enviar pedido)');

    await navigate('/app/profile');result.success=true;
    fs.writeFileSync(path.join(__dirname,'evidencias/professional-phone-ui.json'),JSON.stringify(result,null,2));
    console.log(JSON.stringify({success:true,checks:result.checks.length,model:result.model}));
  } finally { await device.close(); }
})().catch(error=>{console.error(error.name+': '+error.message);process.exitCode=1;});
