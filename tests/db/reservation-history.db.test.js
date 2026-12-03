'use strict';
// Fixtures inteiramente revertidas: nao altera reservas existentes nem chama provedores.
const pool=require('../../src/config/database');
const context=require('../../src/audit/context');
const transaction=require('../../src/audit/transaction');
const reservations=require('../../src/services/reservation.service');
const contexts=require('../../src/services/reservation-context.service');
const audits=require('../../src/services/domain-audit.service');
const migration=require('../../database/migrations/009_reservation_context');
const run=process.env.RUN_DB_TESTS==='1';
const {randomUUID}=require('node:crypto');
const rollback=new Error('ROLLBACK_FIXTURE');
let reservationId;

async function fixture(tx) {
  const suffix=randomUUID();
  const [user]=await tx.execute("INSERT INTO tb_usuario (nome,email,senha_hash,cpf,tipo_usuario) VALUES (?,?,?,'39053344705','CLIENTE')",['Teste contexto',suffix+'@example.test','hash-nao-utilizado']);
  const [hotel]=await tx.execute("INSERT INTO tb_hotel (nome,status,checkin_inicio,checkout_fim,estado_publicacao) VALUES (?,'ATIVO','14:00:00','12:00:00','APROVADA')",['Hotel '+suffix]);
  await tx.execute("INSERT INTO tb_endereco (id_hotel,rua,numero,bairro,cidade,estado,cep) VALUES (?,'Rua Comercial','10','Centro','Manaus','AM','69000000')",[hotel.insertId]);
  const [room]=await tx.execute("INSERT INTO tb_tipo_quarto (id_hotel,nome,tipo,capacidade,valor_diaria,quantidade_disponivel,estado_publicacao) VALUES (?,'Quarto teste','STANDARD',2,'100.00',10,'APROVADA')",[hotel.insertId]);
  return {user:{id_usuario:String(user.insertId),tipo_usuario:'CLIENTE'},hotelId:String(hotel.insertId),roomId:String(room.insertId)};
}
(run?describe:describe.skip)('Contexto e historico com MySQL real e rollback',()=>{
  afterAll(()=>pool.end());
  test('migracao 009 e retomavel e nao cria snapshots retroativos',async()=>{
    const [[before]]=await pool.query('SELECT COUNT(*) AS total FROM tb_reserva_contexto');
    await migration(pool);await migration(pool);
    const [[after]]=await pool.query('SELECT COUNT(*) AS total FROM tb_reserva_contexto');
    expect(after.total).toEqual(before.total);
  });
  test('reserva, snapshot e referencia auditada confirmam juntos; cadastro alterado nao reescreve contexto',async()=>{
    await expect(context.run({origin:'OPERADOR'},()=>transaction.run(async tx=>{
      const f=await fixture(tx);context.setActor(f.user);
      const r=await reservations.create(f.user,{id_tipo_quarto:f.roomId,checkin:'2099-01-10',checkout:'2099-01-12',quantidade_hospedes:2});
      reservationId=r.id_reserva;
      const frozen=await contexts.read(r.id_reserva,'CONFIRMADA');
      expect(frozen.source).toBe('HISTORICO');expect(frozen.data.itens[0].hotelId).toBe(f.hotelId);
      await tx.execute('UPDATE tb_hotel SET nome=?,checkin_inicio=? WHERE id_hotel=?',['Nome posterior','18:00:00',f.hotelId]);
      expect((await contexts.read(r.id_reserva,'CONFIRMADA')).data).toEqual(frozen.data);
      expect((await contexts.read(r.id_reserva,'CANCELADA')).data.itens[0].endereco).toBeNull();
      const [[log]]=await tx.execute("SELECT metadados,hotel_id_original FROM tb_log_reserva WHERE entidade_id_original=? AND evento='RESERVA_RASCUNHO_CRIADO'",[r.id_reserva]);
      const meta=typeof log.metadados==='string'?JSON.parse(log.metadados):log.metadados;
      expect(meta.reservation_context).toMatchObject({reservationId:r.id_reserva,version:1});expect(String(log.hotel_id_original)).toBe(f.hotelId);
      const history=await require('../../src/services/reservation-history.service').read(f.user,r.id_reserva,{limit:1});
      expect(history.items).toHaveLength(1);expect(history.context.data.checkin).toBe('2099-01-10');
      throw rollback;
    }))).rejects.toBe(rollback);
    expect((await pool.execute('SELECT 1 FROM tb_reserva WHERE id_reserva=?',[reservationId]))[0]).toHaveLength(0);
    expect((await pool.execute('SELECT 1 FROM tb_reserva_contexto WHERE id_reserva=?',[reservationId]))[0]).toHaveLength(0);
  });
  test('falha da auditoria reverte tambem o snapshot',async()=>{
    let failedId;
    const record=audits.record;
    await expect(context.run({origin:'OPERADOR'},()=>transaction.run(async tx=>{
      const f=await fixture(tx);context.setActor(f.user);
      audits.record=async(input,...args)=>{
        if(input.event==='RESERVA_RASCUNHO_CRIADO'){failedId=input.entityId;throw Error('Falha auditada simulada');}
        return record(input,...args);
      };
      try{await reservations.create(f.user,{id_tipo_quarto:f.roomId,checkin:'2099-01-10',checkout:'2099-01-12',quantidade_hospedes:2});}
      finally{audits.record=record;}
    }))).rejects.toBeTruthy();
    expect(failedId).toBeTruthy();
    expect((await pool.execute('SELECT 1 FROM tb_reserva_contexto WHERE id_reserva=?',[failedId]))[0]).toHaveLength(0);
    expect((await pool.execute('SELECT 1 FROM tb_reserva WHERE id_reserva=?',[failedId]))[0]).toHaveLength(0);
  });
});
