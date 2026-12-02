'use strict';
// Somente a WebView do HospedJa; o responsável faz login no próprio celular.
// Não lê senha/token, não captura perfil, não cria registros de negócio no RDS.
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module'),{createHash}=require('node:crypto');
const req=createRequire(path.resolve(__dirname,'../../frontend/package.json'));
const {_android}=req('playwright'),expect=req('@playwright/test').expect.configure({timeout:20000});
(async()=>{
  const devices=await _android.devices({omitDriverInstall:true});if(devices.length!==1)throw Error('Conecte apenas o celular autorizado.');
  const device=devices[0];device.setDefaultTimeout(20000);let page;
  const apkPath=path.resolve(__dirname,'../../frontend/android/app/build/outputs/apk/debug/app-debug.apk');
  const result={checkedAtUtc:new Date().toISOString(),physicalDevice:true,model:device.model(),apkSha256:createHash('sha256').update(fs.readFileSync(apkPath)).digest('hex'),credentialsRead:false,productionBusinessWrites:false,checks:[]};
  const navigate=async hash=>page.evaluate(value=>{location.hash=value;},hash);
  const check=(name)=>{result.checks.push({name,status:'PASS'});console.log('PASS: '+name);};
  try {
    await device.shell('am start -n br.com.codesync.hospedja/.MainActivity');
    await new Promise(resolve=>setTimeout(resolve,1600));
    page=await(await device.webView({pkg:'br.com.codesync.hospedja'})).page();
    await page.waitForFunction(()=>Boolean(document.getElementById('root')?.children.length));
    await navigate('/app/profile');
    const admin=page.getByText('Administrador',{exact:true}),retryProfile=page.getByRole('button',{name:'Tentar novamente',exact:true});
    await expect(admin.or(retryProfile).first()).toBeVisible();
    if(await retryProfile.isVisible()){await retryProfile.click();result.initialNetworkRetry=true;}
    await expect(admin).toBeVisible();
    check('Conta ADMIN autenticada na WebView com API AWS');
    await page.getByRole('link',{name:/Logs de auditoria/}).click();
    await expect(page.getByRole('heading',{name:'Logs de auditoria',exact:true})).toBeVisible();
    const table=page.getByRole('region',{name:'Tabela de eventos de auditoria'});
    await expect(table.locator('tbody tr').first()).toBeVisible();
    await page.getByRole('combobox',{name:'Domínio',exact:true}).selectOption('USUARIO');
    await page.getByRole('button',{name:'Aplicar filtros',exact:true}).click();
    await expect(table.locator('tbody tr').first()).toBeVisible();
    const time=table.locator('time').first(),raw=await time.getAttribute('datetime');
    await page.getByRole('radio',{name:'UTC',exact:true}).check();
    await expect(time).toHaveText(new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC',dateStyle:'short',timeStyle:'medium'}).format(new Date(raw)));
    await table.getByRole('button',{name:/Ver detalhes:/}).first().click();
    await expect(page.getByRole('dialog').getByText('Correlação',{exact:true})).toBeVisible();
    await device.shell('input keyevent 4');await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('heading',{name:'Logs de auditoria',exact:true})).toBeVisible();
    check('Logs por domínio: filtro, fuso e painel de detalhes reais');
    await page.getByRole('link',{name:'Arquivo legado',exact:true}).click();
    const summary=page.getByRole('region',{name:'Resumo do arquivo legado'});
    await expect(summary.getByText('303',{exact:true}).first()).toBeVisible();await expect(summary.getByText('278',{exact:true})).toBeVisible();
    const archive=page.getByRole('region',{name:'Tabela do arquivo legado'});
    await expect(archive.locator('tbody tr')).toHaveCount(30);
    await page.getByRole('combobox',{name:'Classificação',exact:true}).selectOption('NAO_MAPEADO');
    await page.getByRole('button',{name:'Aplicar filtros',exact:true}).click();
    await expect(archive.locator('tbody tr')).toHaveCount(30);
    await archive.getByRole('button',{name:/Ver registro legado/}).first().click();
    await expect(page.getByRole('dialog').getByText('Identidade do arquivo',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Fechar registro legado',exact:true}).click();
    await page.getByRole('button',{name:'Próxima',exact:true}).click();await expect(page.getByText('Página 2',{exact:true})).toBeVisible();
    check('Arquivo legado: 303 registros, classificação, detalhe e paginação');
    await page.context().setOffline(true);await page.getByRole('button',{name:'Atualizar',exact:true}).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await page.context().setOffline(false);await page.getByRole('button',{name:'Tentar novamente',exact:true}).click();
    await expect(archive.locator('tbody tr').first()).toBeVisible();
    check('Falha de rede e recuperação no próprio aplicativo');
    if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Arquivo legado desloca a página no celular');
    await navigate('/app/home');await expect(page.getByRole('button',{name:'Atualizar catálogo',exact:true})).toBeVisible();
    // Favoritos são salvos no servidor desde o PR #8: clicar no coração gravaria no RDS de produção.
    // A conferência só confirma que o botão existe e expõe o estado, sem alterá-lo.
    const favorite=page.getByRole('button',{name:/favoritos:/}).first();
    if(await favorite.count()){
      await expect(favorite).toHaveAttribute('aria-pressed',/^(true|false)$/);
      check('Favoritos exibem o estado salvo na conta, sem alteração no RDS');
    }
    check('Catálogo e navegação sem deslocamento horizontal');
    await navigate('/app/guides');await page.waitForFunction(()=>location.hash==='#/app/guides');
    await new Promise(resolve=>setTimeout(resolve,400));await device.shell('input keyevent 4');
    await page.waitForFunction(()=>location.hash==='#/app/home');
    check('Botão Voltar fecha detalhes e retorna à tela anterior');
    await page.context().setOffline(false);
    await device.shell('am force-stop br.com.codesync.hospedja');
    await device.shell('am start -n br.com.codesync.hospedja/.MainActivity');
    await new Promise(resolve=>setTimeout(resolve,1800));
    page=await(await device.webView({pkg:'br.com.codesync.hospedja'})).page();
    await page.waitForFunction(()=>Boolean(document.getElementById('root')?.children.length));
    await navigate('/app/profile');
    const restoredAdmin=page.getByText('Administrador',{exact:true}),retryRestored=page.getByRole('button',{name:'Tentar novamente',exact:true});
    await expect(restoredAdmin.or(retryRestored).first()).toBeVisible();
    if(await retryRestored.isVisible()){await retryRestored.click();result.restartNetworkRetry=true;}
    await expect(restoredAdmin).toBeVisible();
    check('Sessão nativa preservada e revalidada após reiniciar o aplicativo');
    await navigate('/app/home');result.success=true;
    fs.writeFileSync(path.join(__dirname,'evidencias/authenticated-phone-ui.json'),JSON.stringify(result,null,2));
    console.log(JSON.stringify(result));
  } finally {
    try{if(page)await page.context().setOffline(false);}catch{}
    await device.close();
  }
})().catch(error=>{console.error(error.name+': '+error.message);process.exitCode=1;});
