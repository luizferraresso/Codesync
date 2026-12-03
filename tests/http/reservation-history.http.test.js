const request=require('supertest');
jest.mock('../../src/repositories/user.repository',()=>({byId:jest.fn()}));
jest.mock('../../src/repositories/reservation.repository',()=>({find:jest.fn()}));
jest.mock('../../src/repositories/reservation-history.repository',()=>({watermarks:jest.fn(),page:jest.fn()}));
jest.mock('../../src/services/reservation-context.service',()=>({read:jest.fn()}));
jest.mock('../../src/services/domain-audit.service',()=>({independent:jest.fn(async()=>{})}));
const users=require('../../src/repositories/user.repository');
const reservations=require('../../src/repositories/reservation.repository');
const history=require('../../src/repositories/reservation-history.repository');
const {signToken}=require('../../src/utils/security');
const app=require('../../src/app');
const profiles={6:'CLIENTE',2:'ADMIN',3:'GESTOR_HOSPEDAGEM',7:'CLIENTE'};
beforeEach(()=>{
  jest.clearAllMocks();
  users.byId.mockImplementation(async id=>({id_usuario:String(id),tipo_usuario:profiles[id],status:'ATIVO',token_version:0}));
  reservations.find.mockResolvedValue({id_usuario:'6',status_codigo:'CONFIRMADA'});
  history.watermarks.mockResolvedValue({reserva:'1',pagamento:'0',estorno:'0'});
  history.page.mockResolvedValue([{fonte:'RESERVA',id:'1',momento:'2026-12-03 20:00:00',estado:'CONFIRMADA',ator:null}]);
});
test.each(['6','2'])('titular ou ADMIN %s le historico sem efeito de negocio',async id=>{
  const response=await request(app).get('/api/v1/reservas/3/historico').set('Authorization',`Bearer ${signToken({id_usuario:id},true)}`);
  expect(response.status).toBe(200);expect(response.headers['cache-control']).toBe('no-store');
  expect(response.body.data.items[0].label).toBe('Reserva confirmada');
});
test.each(['3','7'])('outro cliente ou gestor %s nao acessa reserva por ID',async id=>{
  const response=await request(app).get('/api/v1/reservas/3/historico').set('Authorization',`Bearer ${signToken({id_usuario:id},true)}`);
  expect(response.status).toBe(403);expect(history.page).not.toHaveBeenCalled();
});
test('visitante nao le historico',async()=>{
  expect((await request(app).get('/api/v1/reservas/3/historico')).status).toBe(401);
});
