'use strict';
jest.mock('../../src/config/env',()=>({...jest.requireActual('../../src/config/env'),CORS_ORIGINS:'https://44.201.28.10,https://localhost'}));
jest.mock('../../src/services/domain-audit.service',()=>({independent:jest.fn(async()=>{})}));
jest.mock('../../src/config/database',()=>({query:jest.fn(async()=>[[{connected:1}]])}));
const request=require('supertest'),app=require('../../src/app');
test.each(['https://44.201.28.10','https://localhost'])('preflight permite origem explícita %s com JSON e Bearer',async origin=>{
  const response=await request(app).options('/api/v1/auth/login').set('Origin',origin)
    .set('Access-Control-Request-Method','POST').set('Access-Control-Request-Headers','content-type,authorization');
  expect(response.status).toBe(204);expect(response.headers['access-control-allow-origin']).toBe(origin);
  expect(response.headers['access-control-allow-headers']).toContain('authorization');expect(response.headers['access-control-allow-credentials']).toBeUndefined();
});
test.each(['https://example.invalid','http://localhost','https://localhost.example.invalid'])('origem não autorizada %s não recebe permissão CORS',async origin=>{
  const response=await request(app).get('/health').set('Origin',origin);expect(response.status).toBe(200);expect(response.headers['access-control-allow-origin']).toBeUndefined();
});
