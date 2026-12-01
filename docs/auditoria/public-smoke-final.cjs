'use strict';
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const root=path.resolve(__dirname,'../..'),req=createRequire(path.join(root,'frontend/package.json'));
const {chromium,expect}=req('@playwright/test');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
 const context=await browser.newContext();const page=await context.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const report={checkedAtUtc:new Date().toISOString(),base:'https://44.201.28.10',tlsValidated:true,realUserLoginPerformed:false,views:[]};
 try{
   for(const width of [1440,390]){
     await page.setViewportSize({width,height:900});await page.goto(report.base+'/#/app/admin/logs');
     await expect(page).toHaveURL(/#\/login/);await expect(page.locator('input[type="password"]')).toBeVisible();
     const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth);if(overflow)throw new Error('PUBLIC_LAYOUT_OVERFLOW');
     await page.screenshot({path:path.join(__dirname,`evidencias/L6-public-login-${width}.png`),fullPage:true});
     report.views.push({width,anonymousRedirectToLogin:true,horizontalOverflow:false});
   }
   const health=await context.request.get(report.base+'/health');if(health.status()!==200)throw new Error('PUBLIC_HEALTH_FAILED');
   const logs=await context.request.get(report.base+'/api/v1/admin/logs');if(logs.status()!==401)throw new Error('PUBLIC_LOGS_AUTH_FAILED');
   const docs=await context.request.get(report.base+'/openapi.json'),api=await docs.json();
   if(!api.paths['/api/v1/admin/logs']||!api.paths['/api/v1/admin/logs/{domain}/{eventId}'])throw new Error('PUBLIC_OPENAPI_FAILED');
   if(errors.length)throw new Error('PUBLIC_JAVASCRIPT_ERROR');
   Object.assign(report,{health:await health.json(),anonymousLogsStatus:logs.status(),openapiLogs:true,javascriptErrors:errors});
   fs.writeFileSync(path.join(__dirname,'evidencias/L6-public-smoke.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
 }finally{await browser.close();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
