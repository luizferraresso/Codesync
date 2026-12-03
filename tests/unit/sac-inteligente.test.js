const {responderFAQ} = require('../../src/services/sac-faq.service');
const {enviarMensagem} = require('../../src/services/deepseek.service');
const hoteis = [{nome:'Hotel Escola',categoria:'HOTEL',classificacao:4,diaria_minima:'240.00'},{nome:'Pousada Lab',categoria:'POUSADA',classificacao:3,diaria_minima:'180.00'}];
test('ordena preços reais',()=>{const r=responderFAQ('qual mais barata?',[],hoteis);expect(r.resposta.indexOf('Pousada Lab')).toBeLessThan(r.resposta.indexOf('Hotel Escola'));expect(r.resposta).toContain('180,00');});
test('filtra pousadas',()=>{expect(responderFAQ('melhores pousadas',[],hoteis).resposta).not.toContain('Hotel Escola');});
test('não promete pagamentos',()=>{expect(responderFAQ('pix', [], [], require('../../src/services/sac-faq.service').conhecimentoParaAmbiente(false)).resposta).toContain('ainda não está disponível');});
test('contexto local',()=>{expect(responderFAQ('E como funciona?', [{remetente:'CLIENTE',conteudo:'cancelamento'}]).assunto).toBe('CANCELAMENTO');});
test('sem chave usa FAQ',async()=>{expect((await enviarMensagem('reembolso',[],[],{env:{DEEPSEEK_MOCK:'false'}})).modo).toBe('faq');});
test('envia contexto e catálogo ao provedor',async()=>{const fetch=jest.fn(async()=>({ok:true,json:async()=>({choices:[{message:{content:'Resposta de teste'}}]})}));const r=await enviarMensagem('E qual?', [{remetente:'CLIENTE',conteudo:'hotel'}],hoteis,{env:{DEEPSEEK_MOCK:'false',DEEPSEEK_API_KEY:'fake'},fetch});expect(r.modo).toBe('deepseek');const body=JSON.parse(fetch.mock.calls[0][1].body);expect(body.messages.some(m=>m.content==='hotel')).toBe(true);expect(JSON.stringify(body)).toContain('180.00');});
test('falha do provedor usa FAQ',async()=>{expect((await enviarMensagem('pix',[],[],{env:{DEEPSEEK_MOCK:'false',DEEPSEEK_API_KEY:'fake'},fetch:async()=>{throw Error('offline')}})).modo).toBe('faq');});

test('pagamentos habilitados orientam para checkout de teste',async()=>{const r=await enviarMensagem('pix',[],[],{env:{DEEPSEEK_MOCK:'true',PAYMENTS_ENABLED:'true'}});expect(r.resposta).toContain('Mercado Pago');expect(r.resposta).toContain('ambiente de teste');});
test('FAQ local explica a contratação de guia, sem provedor externo',()=>{const r=responderFAQ('Como contrato um guia para um passeio?');expect(r).toMatchObject({assunto:'GUIA',modo:'faq'});expect(r.resposta).toContain('Solicitar passeio');expect(r.resposta).toContain('aceite do guia');expect(responderFAQ('quero contratar guia mas pagar com pix').assunto).toBe('GUIA');});
