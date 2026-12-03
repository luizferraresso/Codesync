"""Ajusta fixtures de testes de negócio antigos; transações são testadas sem mocks no test-l2.cjs."""
from pathlib import Path
root=Path(__file__).resolve().parents[2]
unit=['auth','catalog','management','reservation','payment','occurrence']
http=['auth.http','auth-guide-registration.http','admin-guide-approval.http','regressions.http']
for filename in [*(root/'tests/unit'/f'{name}.service.test.js' for name in unit),
                 *(root/'tests/http'/f'{name}.test.js' for name in http)]:
    text=filename.read_text(encoding='utf-8-sig')
    marker="jest.mock('../../src/audit/mutation',()=>({wrap:fn=>fn}));"
    if marker not in text:text='// Fixture de negócio: atomicidade real coberta por docs/auditoria/test-l2.cjs.\n'+marker+'\n'+text
    filename.write_text(text,encoding='utf-8')
for filename in (root/'tests/http').glob('*.test.js'):
    text=filename.read_text(encoding='utf-8-sig').replace('../../src/services/audit.service','../../src/services/domain-audit.service')
    text=text.replace('record:jest.fn(', 'independent:jest.fn(').replace('record: jest.fn(', 'independent: jest.fn(')
    text=text.replace('audit.record','audit.independent')
    text=text.replace("{reason:'Falha no cadastro: CPF invalido ou ausente'}","{reason:'CPF_INVALIDO'}")
    text=text.replace("{reason:'Falha no login: Senha incorreta'}","{reason:'SENHA_INCORRETA'}")
    text=text.replace("{reason:'Falha no login: Usuario nao encontrado'}","{reason:'USUARIO_NAO_ENCONTRADO'}")
    text=text.replace("{action:'VINCULO_GESTOR',reason:'Falha no vinculo de gestor: CNPJ invalido'}","{event:'REQUISICAO_RECUSADA',reason:'CNPJ_INVALIDO'}")
    text=text.replace("expect(audit.independent).toHaveBeenCalledWith(expect.objectContaining({action:'ALTERACAO_SENHA',operation:'PATCH'}));", "expect(audit.independent).not.toHaveBeenCalled(); // Sucesso auditado pelo serviço, nunca pelo middleware.")
    old="""expect(events).toEqual(expect.arrayContaining([
      expect.objectContaining({action:'CADASTRO',result:'SUCESSO'}),
      expect.objectContaining({action:'AUTENTICACAO',result:'SUCESSO'})]));"""
    text=text.replace(old,"expect(events).toEqual([]); // Sem duplicação de sucesso HTTP; contrato real validado na suíte L2 MySQL.")
    text=text.replace("test('login e registro enviam evento de auditoria sem corpo da requisicao'", "test('middleware nao duplica auditoria de sucessos dos servicos'")
    filename.write_text(text,encoding='utf-8')
