'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const req = createRequire(path.resolve(__dirname, '../../frontend/package.json'));
const { chromium, expect } = req('@playwright/test');
(async () => {
  const base = 'https://44.201.28.10';
  const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const pageErrors = [], apiResponses = [];
    page.on('pageerror', e => pageErrors.push(e.message));
    page.on('response', r => { if (r.url().startsWith(base + '/api/')) apiResponses.push({ path: new URL(r.url()).pathname, status: r.status() }); });
    await page.goto(base + '/#/app/home');
    await expect(page.getByRole('heading', { name: 'Para onde vamos hoje?' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Atualizar catálogo' })).toBeVisible();
    await page.screenshot({ path: path.join(__dirname, 'evidencias/aws-frontend-desktop.png'), fullPage: true });
    const navigation = await page.getByRole('navigation', { name: 'Navegação principal' }).boundingBox();
    if (navigation.y !== 0) throw new Error('Navegação desktop fora do topo');
    await page.getByRole('navigation').getByRole('button', { name: 'Guias', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Guias locais' })).toBeVisible();
    await page.goto(base + '/#/register/guia');
    await expect(page.getByRole('heading', { name: 'Cadastro de Guia' })).toBeVisible();
    await expect(page.getByLabel('Especialidade')).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(base + '/#/login');
    await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible();
    await page.screenshot({ path: path.join(__dirname, 'evidencias/aws-frontend-mobile.png'), fullPage: true });
    if (pageErrors.length) throw new Error(JSON.stringify(pageErrors));
    if (!apiResponses.some(r => r.path.endsWith('/hoteis') && r.status === 200)) throw new Error('Catálogo real não foi consultado');
    if (apiResponses.some(r => r.status >= 500)) throw new Error('Erro na API pública');
    const report = { checkedAt: new Date().toISOString(), base, writes: false, apiMocked: false, tlsVerification: true, navigation, pageErrors, apiResponses, result: 'PASS' };
    fs.writeFileSync(path.join(__dirname, 'evidencias/aws-browser.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
  } finally { await browser.close(); }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
