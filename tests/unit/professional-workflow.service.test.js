jest.mock('../../src/services/restriction.service',()=>({...jest.requireActual('../../src/services/restriction.service'),guard:async()=>{},assertAllowed:async()=>{},blocked:async()=>false,reservationAllowed:async()=>true}));
'use strict';
// Regras do fluxo profissional (P4–P6) com um repositório em memória: permissões, versões,
// idempotência, completude antes do envio, decisão do ADMIN e auditoria de cada desfecho.
jest.mock('../../src/repositories/professional-workflow.repository', () => ({}));
jest.mock('../../src/services/domain-audit.service', () => ({ record: jest.fn(), independent: jest.fn() }));
jest.mock('../../src/audit/transaction', () => ({ run: jest.fn(fn => fn({ tx: true })) }));

const repo = require('../../src/repositories/professional-workflow.repository');
const audit = require('../../src/services/domain-audit.service');
const service = require('../../src/services/professional-workflow.service');

const KEY = '11111111-1111-4111-8111-111111111111';
const OTHER_KEY = '22222222-2222-4222-8222-222222222222';
const users = {
  cliente: { id_usuario: '1', tipo_usuario: 'CLIENTE', status: 'ATIVO' },
  outro: { id_usuario: '2', tipo_usuario: 'CLIENTE', status: 'ATIVO' },
  gestor: { id_usuario: '3', tipo_usuario: 'GESTOR_HOSPEDAGEM', status: 'ATIVO' },
  guia: { id_usuario: '5', tipo_usuario: 'GUIA', status: 'ATIVO' },
  admin: { id_usuario: '9', tipo_usuario: 'ADMIN', status: 'ATIVO' }
};
const fullAddress = { rua: 'Rua A', numero: '10', cidade: 'Curitiba', estado: 'PR', cep: '80000000', pais: 'BR' };
let db;

function seed() {
  db = {
    users: Object.fromEntries(Object.values(users).map(u => [u.id_usuario, { ...u }])),
    hoteis: {
      10: { id_hotel: '10', nome: 'Pousada Sol', descricao: 'Vista para o mar', categoria: 'POUSADA', checkin_inicio: '14:00', checkout_fim: '11:00',
        comodidades: '["wifi"]', email: null, telefone: null, publicar_email: 0, publicar_telefone: 0, status: 'INATIVO', versao: 1, estado_publicacao: 'RASCUNHO' },
      11: { id_hotel: '11', nome: 'Hotel Legado', descricao: 'Antigo', categoria: 'HOTEL', checkin_inicio: '14:00', checkout_fim: '12:00',
        comodidades: null, status: 'ATIVO', versao: 3, estado_publicacao: null }
    },
    quartos: {
      30: { id_tipo_quarto: '30', id_hotel: '10', nome: 'Duplo', tipo: 'STANDARD', descricao: 'Cama de casal', capacidade: 2, valor_diaria: '100.00', quantidade_disponivel: 3, status: 'DISPONIVEL', versao: 1, estado_publicacao: 'RASCUNHO' },
      31: { id_tipo_quarto: '31', id_hotel: '11', nome: 'Simples', tipo: 'STANDARD', descricao: 'Solteiro', capacidade: 1, valor_diaria: '80.00', versao: 1, estado_publicacao: null }
    },
    guias: {
      40: { id_guia: '40', id_usuario: '5', nome: 'Ana', descricao: 'Trilhas', especialidade: 'Ecoturismo', area_atuacao: 'Serra', servicos_oferecidos: 'Passeios',
        valor_diaria: '200.00', status: 'ATIVO', status_aprovacao: 'PENDENTE', versao: 1, estado_publicacao: 'RASCUNHO' }
    },
    apps: { 20: { id_solicitacao: '20', id_usuario: '1', id_hotel: '10', endereco_rascunho: JSON.stringify(fullAddress), cnpj: null, vinculo_concedido: 0 } },
    addresses: { 11: { rua: 'Rua B', numero: '5', cidade: 'Lapa', estado: 'PR', cep: '83750000', pais: 'BR' } },
    managers: new Set(['3:11']),
    photos: {},
    idem: new Map(),
    next: 100
  };
}

function installRepo() {
  Object.assign(repo, {
    find: jest.fn(async (type, rowId) => db[type][rowId] ? { ...db[type][rowId] } : null),
    updateVersioned: jest.fn(async (type, rowId, data, expected) => {
      const row = db[type][rowId];
      if (!row || Number(row.versao) !== expected) return false;
      Object.assign(row, data, { versao: row.versao + 1 });
      return true;
    }),
    managesHotel: jest.fn(async (userId, hotelId) => db.managers.has(`${userId}:${hotelId}`)),
    ownGuide: jest.fn(async userId => Object.values(db.guias).find(g => g.id_usuario === String(userId)) || null),
    listManagedHotels: jest.fn(async userId => Object.values(db.hoteis).filter(h => db.managers.has(`${userId}:${h.id_hotel}`))),
    insertHotel: jest.fn(async data => { const n = String(db.next++); db.hoteis[n] = { ...data, id_hotel: n, status: 'INATIVO', versao: 1, estado_publicacao: 'RASCUNHO' }; return n; }),
    insertApplication: jest.fn(async (userId, hotelId, address, cnpj, linked) => {
      const n = String(db.next++);
      db.apps[n] = { id_solicitacao: n, id_usuario: String(userId), id_hotel: String(hotelId), endereco_rascunho: address ? JSON.stringify(address) : null, cnpj, vinculo_concedido: linked ? 1 : 0 };
      return n;
    }),
    application: jest.fn(async appId => db.apps[appId] ? { ...db.apps[appId] } : null),
    applicationForHotel: jest.fn(async hotelId => Object.values(db.apps).find(a => a.id_hotel === String(hotelId)) || null),
    listApplications: jest.fn(async userId => Object.values(db.apps).filter(a => a.id_usuario === String(userId)).map(a => ({ id_solicitacao: a.id_solicitacao }))),
    updateApplication: jest.fn(async (appId, address, cnpj) => {
      if (address !== undefined) db.apps[appId].endereco_rascunho = JSON.stringify(address);
      if (cnpj !== undefined) db.apps[appId].cnpj = cnpj;
    }),
    address: jest.fn(async hotelId => db.addresses[hotelId] || null),
    saveAddress: jest.fn(async (hotelId, data) => { db.addresses[hotelId] = data; }),
    rooms: jest.fn(async hotelId => Object.values(db.quartos).filter(q => q.id_hotel === String(hotelId)).map(q => ({ ...q }))),
    insertRoom: jest.fn(async (hotelId, data) => { const n = String(db.next++); db.quartos[n] = { ...data, id_tipo_quarto: n, id_hotel: String(hotelId), versao: 1, estado_publicacao: 'RASCUNHO' }; return n; }),
    actor: jest.fn(async userId => db.users[userId] ? { ...db.users[userId] } : null),
    photoCount: jest.fn(async (type, rowId) => db.photos[`${type}:${rowId}`] ?? 1),
    getIdempotency: jest.fn(async (userId, operation, key) => db.idem.get(`${userId}|${operation}|${key}`) || null),
    saveIdempotency: jest.fn(async (userId, operation, key, fingerprint, result) => {
      db.idem.set(`${userId}|${operation}|${key}`, { request_fingerprint: fingerprint, result: JSON.stringify(result) });
    }),
    grantManager: jest.fn(async app => ({ id_usuario: app.id_usuario, tipo_usuario: 'CLIENTE', linkId: '77' })),
    queue: jest.fn(async () => [
      { dominio: 'HOTEL', id: 10, nome: 'Pousada Sol', estado: 'ENVIADA', versao: '2' },
      { dominio: 'GUIA', id: 40, nome: 'Ana', estado: 'ENVIADA', versao: '1' }
    ])
  });
}

const events = () => audit.record.mock.calls.map(([fact]) => fact.event);
const rejects = (promise, status, code) => expect(promise).rejects.toMatchObject(code ? { status, code } : { status });

beforeEach(() => {
  seed();
  installRepo();
  audit.record.mockReset().mockResolvedValue(undefined);
  audit.independent.mockReset().mockResolvedValue(undefined);
});

describe('solicitação de hospedagem (cliente)', () => {
  test('cria rascunho com endereço e contatos, auditado como HOTEL_SOLICITACAO_CRIADA', async () => {
    const out = await service.newApplication(users.cliente, {
      hotel: { nome: 'Chalé Novo', comodidades: ['wifi'], contatos: { email: 'Contato@Exemplo.com', publicar_email: true } },
      endereco: { cidade: 'Morretes' }
    });
    expect(out).toMatchObject({ id_solicitante: '1', estado: 'RASCUNHO', versao: 1, quartos: [] });
    expect(out.hotel.endereco).toEqual({ cidade: 'Morretes' });
    expect(repo.insertHotel.mock.calls[0][0]).toMatchObject({ email: 'contato@exemplo.com', publicar_email: true, comodidades: '["wifi"]' });
    expect(events()).toEqual(['HOTEL_SOLICITACAO_CRIADA']);
  });

  test('guia não pode solicitar hospedagem: 403 e tentativa auditada como NEGADO', async () => {
    await rejects(service.newApplication(users.guia, { hotel: { nome: 'X' } }), 403, 'ACESSO_NEGADO');
    expect(audit.independent).toHaveBeenCalledWith(expect.objectContaining({ event: 'HOTEL_SOLICITACAO_CRIADA', result: 'NEGADO', reason: 'ACESSO_NEGADO' }));
  });

  test('dados inválidos respondem 422 antes de abrir transação', async () => {
    await rejects(service.newApplication(users.cliente, { hotel: {} }), 422, 'DADOS_INVALIDOS');
    expect(repo.insertHotel).not.toHaveBeenCalled();
  });

  test('conta inativa é recusada dentro da transação', async () => {
    db.users[1].status = 'BLOQUEADO';
    await rejects(service.newApplication(users.cliente, { hotel: { nome: 'X' } }), 401, 'USUARIO_INATIVO');
    expect(audit.independent).toHaveBeenCalledWith(expect.objectContaining({ result: 'NEGADO' }));
  });

  test('falha da auditoria independente vira 503 AUDITORIA_INDISPONIVEL', async () => {
    audit.independent.mockRejectedValue(new Error('db fora'));
    await rejects(service.newApplication(users.guia, { hotel: { nome: 'X' } }), 503, 'AUDITORIA_INDISPONIVEL');
  });

  test('erro inesperado é auditado como FALHA e propagado', async () => {
    repo.insertHotel.mockRejectedValue(Object.assign(new Error('boom'), { code: 'ER_X' }));
    await expect(service.newApplication(users.cliente, { hotel: { nome: 'X' } })).rejects.toThrow('boom');
    expect(audit.independent).toHaveBeenCalledWith(expect.objectContaining({ result: 'FALHA', reason: 'ER_X' }));
  });

  test('só o titular ou o ADMIN veem a solicitação; terceiro recebe 404', async () => {
    await expect(service.getApplication(users.cliente, '20')).resolves.toMatchObject({ id: '20', hotel: { endereco: fullAddress } });
    await expect(service.getApplication(users.admin, '20')).resolves.toMatchObject({ id: '20' });
    await rejects(service.getApplication(users.outro, '20'), 404);
    await rejects(service.getApplication(users.cliente, '999'), 404);
  });

  test('solicitação com vínculo concedido exige que o titular ainda gerencie o hotel', async () => {
    db.apps[20].vinculo_concedido = 1;
    await rejects(service.getApplication(users.cliente, '20'), 404);
    db.managers.add('1:10');
    await expect(service.getApplication(users.cliente, '20')).resolves.toMatchObject({ id: '20' });
  });

  test('solicitação cujo hotel sumiu responde 404', async () => {
    delete db.hoteis[10];
    await rejects(service.getApplication(users.cliente, '20'), 404, 'NAO_ENCONTRADO');
  });

  test('listagem pagina, indica hasMore e ignora itens que deixaram de ser acessíveis', async () => {
    await service.newApplication(users.cliente, { hotel: { nome: 'Segundo' } });
    let page = await service.listApplications(users.cliente, { limit: 1, offset: 0 });
    expect(page).toMatchObject({ limit: 1, hasMore: true });
    expect(page.items).toHaveLength(1);
    db.apps[20].vinculo_concedido = 1;
    page = await service.listApplications(users.cliente, { limit: 5, offset: 0 });
    expect(page.items.map(i => i.id)).not.toContain('20');
    repo.application.mockRejectedValueOnce(Object.assign(new Error('x'), { status: 500 }));
    await expect(service.listApplications(users.cliente, { limit: 5, offset: 0 })).rejects.toThrow('x');
  });

  test('alteração volta para rascunho, mescla endereço e controla versão', async () => {
    db.hoteis[10].estado_publicacao = 'REPROVADA';
    const out = await service.patchApplication(users.cliente, '20', { versao_esperada: 1, hotel: { descricao: 'Nova' }, endereco: { numero: '22' } });
    expect(out).toMatchObject({ estado: 'RASCUNHO', versao: 2, hotel: { dados: { descricao: 'Nova' }, endereco: { ...fullAddress, numero: '22' } } });
    await rejects(service.patchApplication(users.cliente, '20', { versao_esperada: 1, hotel: { descricao: 'Velha' } }), 409, 'VERSAO_DESATUALIZADA');
    await rejects(service.patchApplication(users.cliente, '20', { versao_esperada: 2 }), 422);
  });

  test('alteração sem endereço novo preserva o rascunho e aceita endereço base do hotel', async () => {
    db.apps[20].endereco_rascunho = null;
    db.addresses[10] = { ...fullAddress, rua: 'Base' };
    const out = await service.patchApplication(users.cliente, '20', { versao_esperada: 1, endereco: { numero: '7' } });
    expect(out.hotel.endereco).toMatchObject({ rua: 'Base', numero: '7' });
    await service.patchApplication(users.cliente, '20', { versao_esperada: 2, hotel: { nome: 'Outro' } });
    expect(repo.updateApplication).toHaveBeenLastCalledWith('20', undefined, undefined, expect.anything());
  });

  test('CNPJ da solicitação já vinculada só pode ser trocado pelo ADMIN', async () => {
    db.apps[20].vinculo_concedido = 1;
    db.managers.add('1:10');
    await rejects(service.patchApplication(users.cliente, '20', { versao_esperada: 1, cnpj: '11.222.333/0001-81' }), 403, 'CAMPO_PROTEGIDO');
    await expect(service.patchApplication(users.admin, '20', { versao_esperada: 1, cnpj: '11.222.333/0001-81' })).resolves.toMatchObject({ id: '20' });
    expect(db.apps[20].cnpj).toBe('11222333000181');
  });

  test('atualização concorrente detectada no UPDATE também responde 409', async () => {
    repo.updateVersioned.mockResolvedValueOnce(false);
    await rejects(service.patchApplication(users.cliente, '20', { versao_esperada: 1, hotel: { nome: 'X' } }), 409, 'VERSAO_DESATUALIZADA');
  });
});

describe('hospedagens administradas (gestor)', () => {
  test('gestor vê só os hotéis que administra; cliente recebe 403', async () => {
    await expect(service.getHotel(users.gestor, '11')).resolves.toMatchObject({ id_hotel: '11', estado: 'APROVADA', publicado: true, endereco: db.addresses[11] });
    await rejects(service.getHotel(users.gestor, '10'), 404);
    await rejects(service.getHotel(users.cliente, '11'), 403);
    const page = await service.listHotels(users.gestor, { limit: 20, offset: 0 });
    expect(page.items.map(h => h.id_hotel)).toEqual(['11']);
  });

  test('ADMIN lista hotéis aprovados pela fila', async () => {
    repo.queue.mockResolvedValueOnce([{ id: 11 }]);
    const page = await service.listHotels(users.admin, { limit: 20, offset: 0 });
    expect(repo.queue).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'HOTEL', estado: 'APROVADA' }));
    expect(page.items[0].id_hotel).toBe('11');
  });

  test('quartos do hotel com paginação em memória', async () => {
    const page = await service.listRooms(users.gestor, '11', { limit: 1, offset: 0 });
    expect(page).toMatchObject({ hasMore: false, items: [{ id_tipo_quarto: '31', estado: 'APROVADA', dados: { valor_diaria: '80.00' } }] });
  });

  test('editar hotel legado cria a solicitação que guarda o rascunho do endereço', async () => {
    const out = await service.patchHotel(users.gestor, '11', { versao_esperada: 3, endereco: { numero: '6' } });
    expect(repo.insertApplication).toHaveBeenCalledWith('3', '11', db.addresses[11], null, true, expect.anything());
    expect(out).toMatchObject({ estado: 'RASCUNHO', versao: 4, endereco: { rua: 'Rua B', numero: '6' } });
    await rejects(service.patchHotel(users.gestor, '11', { versao_esperada: 3, hotel: { nome: 'X' } }), 409);
  });

  test('editar hotel com solicitação existente reaproveita o rascunho', async () => {
    db.managers.add('3:10');
    await service.patchHotel(users.gestor, '10', { versao_esperada: 1, hotel: { nome: 'Sol Nascente' } });
    expect(repo.insertApplication).not.toHaveBeenCalled();
    expect(db.hoteis[10].nome).toBe('Sol Nascente');
  });

  test('novo quarto pela solicitação ou pelo hotel devolve o hotel para rascunho', async () => {
    const quarto = { nome: 'Triplo', tipo: 'FAMILIA', capacidade: 3, valor_diaria: 150 };
    const room = await service.createRoom(users.cliente, '20', { quarto }, true);
    expect(room).toMatchObject({ id_hotel: '10', estado: 'RASCUNHO', dados: { nome: 'Triplo', valor_diaria: '150' } });
    expect(events()).toEqual(['QUARTO_CADASTRADO', 'HOTEL_ALTERADO']);
    await service.createRoom(users.gestor, '11', { quarto });
    expect(db.hoteis[11]).toMatchObject({ estado_publicacao: 'RASCUNHO', versao: 4 });
  });

  test('diária, quantidade e situação mudam sem nova aprovação', async () => {
    db.hoteis[11].estado_publicacao = 'APROVADA';
    const room = await service.patchRoom(users.gestor, '11', '31', { versao_esperada: 1, quarto: { valor_diaria: 90, status: 'INDISPONIVEL' } });
    expect(room).toMatchObject({ dados: { valor_diaria: '90' }, estado: 'APROVADA' });
    expect(db.hoteis[11].estado_publicacao).toBe('APROVADA');
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ event: 'QUARTO_ALTERADO', safeChanges: { valor_diaria: { before: '80.00', after: 90 }, status: { before: undefined, after: 'INDISPONIVEL' } } }), expect.anything());
  });

  test('mudança editorial do quarto devolve quarto e hotel para rascunho', async () => {
    await service.patchRoom(users.cliente, '20', '30', { versao_esperada: 1, quarto: { descricao: 'Reformado' } }, true);
    expect(db.quartos[30]).toMatchObject({ descricao: 'Reformado', estado_publicacao: 'RASCUNHO' });
    expect(events()).toEqual(['HOTEL_ALTERADO', 'QUARTO_ALTERADO']);
  });

  test('quarto de outro hotel responde 404', async () => {
    await rejects(service.patchRoom(users.gestor, '11', '30', { versao_esperada: 1, quarto: { valor_diaria: 1 } }), 404, 'NAO_ENCONTRADO');
    await rejects(service.patchRoom(users.gestor, '11', '999', { versao_esperada: 1, quarto: { valor_diaria: 1 } }), 404);
  });
});

describe('ficha do guia', () => {
  test('mudança editorial volta para rascunho e pendente; diária não', async () => {
    db.guias[40].estado_publicacao = 'APROVADA';
    db.guias[40].status_aprovacao = 'APROVADO';
    let out = await service.patchGuide(users.guia, { versao_esperada: 1, alteracoes: { valor_diaria: 250 } });
    expect(out).toMatchObject({ estado: 'APROVADA', publicado: true, dados: { valor_diaria: '250' } });
    out = await service.patchGuide(users.guia, { versao_esperada: 2, alteracoes: { descricao: 'Novas trilhas', contatos: { telefone: '41999990000' } } });
    expect(out).toMatchObject({ estado: 'RASCUNHO', status_aprovacao: 'PENDENTE', publicado: false, dados: { contatos: { telefone: '41999990000' } } });
  });

  test('guia não altera a ficha de outra pessoa e cliente não tem acesso', async () => {
    db.guias[41] = { ...db.guias[40], id_guia: '41', id_usuario: '6' };
    await rejects(service.patchGuide(users.guia, { versao_esperada: 1, alteracoes: { nome: 'X' } }, '41'), 404);
    await rejects(service.patchGuide(users.cliente, { versao_esperada: 1, alteracoes: { nome: 'X' } }), 403);
    db.guias = {};
    await rejects(service.patchGuide(users.guia, { versao_esperada: 1, alteracoes: { nome: 'X' } }), 404);
  });

  test('envio exige dados e foto, é idempotente e recusa reenvio da mesma ficha', async () => {
    db.photos['guias:40'] = 0;
    await rejects(service.submitGuide(users.guia, { versao_esperada: 1 }, KEY), 422, 'FOTO_OBRIGATORIA');
    db.photos['guias:40'] = 1;
    db.guias[40].especialidade = ' ';
    await rejects(service.submitGuide(users.guia, { versao_esperada: 1 }, KEY), 422, 'CADASTRO_INCOMPLETO');
    db.guias[40].especialidade = 'Ecoturismo';
    const first = await service.submitGuide(users.guia, { versao_esperada: 1 }, KEY);
    expect(first).toMatchObject({ estado: 'ENVIADA', versao: 2 });
    await expect(service.submitGuide(users.guia, { versao_esperada: 1 }, KEY)).resolves.toEqual(first);
    await rejects(service.submitGuide(users.guia, { versao_esperada: 2 }, KEY), 409, 'IDEMPOTENCIA_CONFLITO');
    await rejects(service.submitGuide(users.guia, { versao_esperada: 2 }, OTHER_KEY), 409, 'ESTADO_INVALIDO');
    await rejects(service.submitGuide(users.guia, { versao_esperada: 2 }, 'nao-e-uuid'), 422);
  });

  test('estado legado do guia é derivado do status de aprovação', () => {
    const base = { id_guia: 1, valor_diaria: null, versao: 1, estado_publicacao: null, status: 'ATIVO' };
    expect(service.guideDto({ ...base, status_aprovacao: 'PENDENTE' }).estado).toBe('ENVIADA');
    expect(service.guideDto({ ...base, status_aprovacao: 'REPROVADO' }).estado).toBe('REPROVADA');
    expect(service.guideDto({ ...base, status_aprovacao: 'APROVADO' })).toMatchObject({ estado: 'APROVADA', publicado: true, dados: { valor_diaria: null } });
  });
});

describe('envio da hospedagem', () => {
  const submit = (user = users.cliente, body = { versao_esperada: 1 }, key = KEY) => service.submitHotel(user, '20', body, key, true);

  test.each([
    ['descrição do hotel', () => { db.hoteis[10].descricao = ''; }, 'CADASTRO_INCOMPLETO'],
    ['endereço', () => { db.apps[20].endereco_rascunho = JSON.stringify({ rua: 'A' }); }, 'DADOS_INVALIDOS'],
    ['endereço em branco', () => { db.apps[20].endereco_rascunho = JSON.stringify({ ...fullAddress, rua: ' ' }); }, 'CADASTRO_INCOMPLETO'],
    ['foto do hotel', () => { db.photos['hoteis:10'] = 0; }, 'FOTO_OBRIGATORIA'],
    ['quarto', () => { delete db.quartos[30]; }, 'QUARTO_OBRIGATORIO'],
    ['descrição do quarto', () => { db.quartos[30].descricao = null; }, 'CADASTRO_INCOMPLETO'],
    ['foto do quarto', () => { db.photos['quartos:30'] = 0; }, 'FOTO_OBRIGATORIA']
  ])('recusa envio sem %s', async (_name, change, code) => {
    change();
    await rejects(submit(), 422, code);
    expect(db.hoteis[10].estado_publicacao).toBe('RASCUNHO');
  });

  test('envio completo grava o endereço, fica ENVIADA e repete a resposta com a mesma chave', async () => {
    const out = await submit();
    expect(out).toMatchObject({ estado: 'ENVIADA', versao: 2 });
    expect(repo.saveAddress).toHaveBeenCalledWith('10', fullAddress, expect.anything());
    await expect(submit()).resolves.toEqual(out);
    await rejects(submit(users.cliente, { versao_esperada: 2 }, OTHER_KEY), 409, 'ESTADO_INVALIDO');
  });

  test('gestor envia hotel próprio pela área de hospedagens', async () => {
    db.addresses[11] = fullAddress;
    db.hoteis[11].estado_publicacao = 'REPROVADA';
    const out = await service.submitHotel(users.gestor, '11', { versao_esperada: 3 }, KEY);
    expect(out).toMatchObject({ id_hotel: '11', estado: 'ENVIADA' });
  });
});

describe('administração de cadastros', () => {
  test('fila só para ADMIN, com ids em texto e versão numérica', async () => {
    await rejects(service.queue(users.gestor, { limit: 1, offset: 0 }), 403);
    const page = await service.queue(users.admin, { limit: 1, offset: 0 });
    expect(page).toEqual({ items: [{ dominio: 'HOTEL', id: '10', nome: 'Pousada Sol', estado: 'ENVIADA', versao: 2 }], limit: 1, offset: 0, hasMore: true });
  });

  test('detalhe de hotel traz quartos e solicitante; inexistente responde 404', async () => {
    const hotel = await service.adminDetail(users.admin, 'HOTEL', '10');
    expect(hotel).toMatchObject({ domain: 'HOTEL', quartos: [{ id_tipo_quarto: '30' }], solicitante: { id_usuario: '1' } });
    expect((await service.adminDetail(users.admin, 'HOTEL', '11')).solicitante).toBeNull();
    expect(await service.adminDetail(users.admin, 'GUIA', '40')).toMatchObject({ guia: { id_guia: '40' } });
    await rejects(service.adminDetail(users.admin, 'GUIA', '999'), 404);
    await rejects(service.adminDetail(users.admin, 'HOTEL', '999'), 404);
  });

  test('aprovação do hotel habilita o gestor, aprova quartos e publica', async () => {
    await service.submitHotel(users.cliente, '20', { versao_esperada: 1 }, KEY, true);
    audit.record.mockClear();
    const out = await service.decide(users.admin, 'HOTEL', '10', { versao_esperada: 2, decisao: 'APROVADA' }, KEY);
    expect(out.hotel).toMatchObject({ estado: 'APROVADA', publicado: true });
    expect(db.quartos[30].estado_publicacao).toBe('APROVADA');
    expect(events()).toEqual(['USUARIO_PERFIL_ALTERADO', 'VINCULO_GESTOR', 'QUARTO_ALTERADO', 'HOTEL_APROVACAO']);
    await rejects(service.decide(users.admin, 'HOTEL', '10', { versao_esperada: 3, decisao: 'APROVADA' }, OTHER_KEY), 409, 'ESTADO_INVALIDO');
  });

  test('aprovação de gestor já habilitado não repete auditoria de perfil', async () => {
    db.hoteis[10].estado_publicacao = 'ENVIADA';
    repo.grantManager.mockResolvedValueOnce({ id_usuario: '1', tipo_usuario: 'GESTOR_HOSPEDAGEM', linkId: null });
    await service.decide(users.admin, 'HOTEL', '10', { versao_esperada: 1, decisao: 'APROVADA' }, KEY);
    expect(events()).toEqual(['QUARTO_ALTERADO', 'HOTEL_APROVACAO']);
  });

  test('solicitante que não pode virar gestor bloqueia a aprovação', async () => {
    db.hoteis[10].estado_publicacao = 'ENVIADA';
    repo.grantManager.mockResolvedValueOnce(null);
    await rejects(service.decide(users.admin, 'HOTEL', '10', { versao_esperada: 1, decisao: 'APROVADA' }, KEY), 409, 'PERFIL_INVALIDO');
  });

  test('hotel sem solicitação é aprovado sem mexer em perfis', async () => {
    Object.assign(db.hoteis[11], { estado_publicacao: 'ENVIADA', status: 'INATIVO' });
    db.addresses[11] = fullAddress;
    await service.decide(users.admin, 'HOTEL', '11', { versao_esperada: 3, decisao: 'APROVADA' }, KEY);
    expect(repo.grantManager).not.toHaveBeenCalled();
    expect(db.hoteis[11].status).toBe('ATIVO');
  });

  test('reprovação exige motivo e devolve a ficha do guia com o motivo', async () => {
    db.guias[40].estado_publicacao = 'ENVIADA';
    await rejects(service.decide(users.admin, 'GUIA', '40', { versao_esperada: 1, decisao: 'REPROVADA' }, KEY), 422);
    const out = await service.decide(users.admin, 'GUIA', '40', { versao_esperada: 1, decisao: 'REPROVADA', motivo: 'Faltam fotos nítidas' }, KEY);
    expect(out.guia).toMatchObject({ estado: 'REPROVADA', status_aprovacao: 'REPROVADO', motivo: 'Faltam fotos nítidas' });
    expect(events()).toEqual(['GUIA_REPROVACAO']);
  });

  test('aprovação do guia confere a completude e audita GUIA_APROVACAO', async () => {
    db.guias[40].estado_publicacao = 'ENVIADA';
    const out = await service.decide(users.admin, 'GUIA', '40', { versao_esperada: 1, decisao: 'APROVADA' }, KEY);
    expect(out.guia).toMatchObject({ estado: 'APROVADA', status_aprovacao: 'APROVADO' });
    expect(events()).toEqual(['GUIA_APROVACAO']);
  });

  test('hotel reprovado mantém o status e decisão de não-ADMIN é negada', async () => {
    db.hoteis[10].estado_publicacao = 'ENVIADA';
    await rejects(service.decide(users.gestor, 'HOTEL', '10', { versao_esperada: 1, decisao: 'APROVADA' }, KEY), 403);
    await rejects(service.decide(users.admin, 'HOTEL', '999', { versao_esperada: 1, decisao: 'APROVADA' }, KEY), 404);
    await service.decide(users.admin, 'HOTEL', '10', { versao_esperada: 1, decisao: 'REPROVADA', motivo: 'Endereço não confere' }, KEY);
    expect(db.hoteis[10]).toMatchObject({ estado_publicacao: 'REPROVADA', status: 'INATIVO', motivo_reprovacao: 'Endereço não confere' });
  });

  test('correção do ADMIN reaproveita as regras do titular em cada domínio', async () => {
    const hotel = await service.adminPatch(users.admin, 'HOTEL', '10', { versao_esperada: 1, hotel: { nome: 'Corrigido' } });
    expect(hotel.hotel.dados.nome).toBe('Corrigido');
    const guide = await service.adminPatch(users.admin, 'GUIA', '40', { versao_esperada: 1, alteracoes: { nome: 'Ana Maria' } });
    expect(guide.guia.dados.nome).toBe('Ana Maria');
    await rejects(service.adminPatch(users.admin, 'HOTEL', '10', { versao_esperada: 2, alteracoes: { nome: 'X' } }), 422);
    await rejects(service.adminPatch(users.admin, 'GUIA', '40', { versao_esperada: 2, hotel: { nome: 'X' } }), 422);
    await rejects(service.adminPatch(users.admin, 'GUIA', '40', { versao_esperada: 2 }), 422);
    await rejects(service.adminPatch(users.gestor, 'GUIA', '40', { versao_esperada: 2 }), 403);
  });
});
