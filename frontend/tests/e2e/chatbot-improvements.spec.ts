import { test, expect } from '@playwright/test';
test('chat mostra envio, recupera erro, abre filtros e devolve foco', async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem('hospedja.session','teste'));
  let attempts = 0;
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if(path.endsWith('/usuarios/me')) return route.fulfill({json:{data:{id_usuario:'6',nome:'Teste',tipo_usuario:'CLIENTE',status:'ATIVO'}}});
    if(path.endsWith('/chatbot/mensagem')) {
      attempts++;
      if(attempts===1) return route.fulfill({status:503,json:{erro:'Tente novamente'}});
      return route.fulfill({json:{id_atendimento:1,resposta:'Reserva confirmada',modo:'consulta',actions:[{label:'Ver reserva #3',href:'/app/reservations/3'},{label:'Inválido',href:'https://example.com'}]}});
    }
    return route.fulfill({json:{data:[]}});
  });
  await page.goto('/#/app/reservations');
  await page.getByRole('button',{name:'Abrir chatbot'}).click();
  const input = page.getByRole('textbox',{name:'Sua mensagem'});
  await expect(input).toBeFocused();
  await input.fill('Minha reserva #3');
  await page.getByRole('button',{name:'Enviar',exact:true}).click();
  await page.getByRole('button',{name:'Tentar novamente',exact:true}).click();
  await expect(page.getByRole('link',{name:'Ver reserva #3'})).toBeVisible();
  await expect(page.getByRole('link',{name:'Inválido'})).toHaveCount(0);
  await page.getByRole('button',{name:'Buscar hospedagem por datas'}).click();
  await expect(page.getByLabel('Cidade', {exact:true})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button',{name:'Abrir chatbot'})).toBeFocused();
});
