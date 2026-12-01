'use strict';
jest.mock('../../src/audit/transaction',()=>({run:jest.fn()}));
jest.mock('../../src/audit/control',()=>({get:jest.fn()}));
jest.mock('../../src/repositories/audit-backfill.repository',()=>({insert:jest.fn()}));
jest.mock('../../src/services/audit-reconciliation.service',()=>({reconcile:jest.fn()}));
const transaction=require('../../src/audit/transaction'),control=require('../../src/audit/control'),backfill=require('../../src/repositories/audit-backfill.repository');
const transition=require('../../src/services/audit-transition.service'),reconciliation=require('../../src/services/audit-reconciliation.service');
const {randomUUID}=require('node:crypto');
let tx,checkpoint,rows;
beforeEach(()=>{
  jest.resetAllMocks();checkpoint={name:'tb_log_v1',high_watermark:'2',last_id:'0',status:'PENDENTE'};rows=[];
  tx={execute:jest.fn(async sql=>{
    if(sql.includes('FROM tb_audit_backfill_checkpoint'))return [[checkpoint]];
    if(sql.includes('MAX(id_log)'))return [[{maximum:'2'}]];
    if(sql.includes('FROM tb_log WHERE'))return [rows];
    return [{affectedRows:1}];
  }),query:jest.fn(async sql=>sql.includes('DATABASE()')?[[{database:'hospedja'}]]:[[{Grants:'GRANT SELECT ON `hospedja`.* TO app'}]])};
  transaction.run.mockImplementation(fn=>fn(tx));control.get.mockResolvedValue({write_mode:'DUAL',cutover_utc:null,cutover_max_id:null});
  backfill.insert.mockResolvedValue('IMPORTED');reconciliation.reconcile.mockResolvedValue({readyForReadonly:true});
});
test('cutover fixa o máximo e solicita lock exclusivo',async()=>{
  await transition.markCutover();expect(control.get).toHaveBeenCalledWith(tx,true);
  expect(tx.execute).toHaveBeenCalledWith(expect.stringContaining("write_mode='DOMAIN_ONLY'"),['2']);
});
test('cutover repetido preserva marco original',async()=>{
  control.get.mockResolvedValue({write_mode:'DOMAIN_ONLY',cutover_utc:'2026-12-01 10:00:00'});
  await transition.markCutover();expect(tx.execute).not.toHaveBeenCalled();
});
test('preparação estende high watermark sem retroceder checkpoint',async()=>{
  checkpoint.high_watermark='1';await transition.prepareBackfill();
  expect(tx.execute).toHaveBeenCalledWith(expect.stringContaining("status='EXECUTANDO'"),['2','tb_log_v1']);
});
test('lote grava resultado por linha e checkpoint juntos',async()=>{
  rows=[{id_log:'1',event_id:randomUUID(),acao:'UNKNOWN_POST',entidade:'UNKNOWN',operacao:'POST',resultado:'FALHA'}];
  const result=await transition.batch(2);expect(result).toMatchObject({processed:1,unmapped:1,done:true,lastId:'2'});
  expect(tx.execute).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO tb_audit_backfill_result'),['1',null,null,'NAO_MAPEADO','UNKNOWN_PRODUCER']);
});
test('falha de importação impede atualização do checkpoint',async()=>{
  rows=[{id_log:'1',event_id:randomUUID(),acao:'HOTEIS_PATCH',entidade:'HOTEIS',operacao:'PATCH',id_registro:'1',resultado:'SUCESSO',data_hora:'2020-01-01 00:00:00',diff:null}];
  backfill.insert.mockRejectedValueOnce(new Error('falha'));await expect(transition.batch()).rejects.toThrow('falha');
  expect(tx.execute.mock.calls.some(([sql])=>sql.startsWith('UPDATE tb_audit_backfill_checkpoint'))).toBe(false);
});
test('limites de lote e ausência de checkpoint são recusados',async()=>{
  await expect(transition.batch(1001)).rejects.toThrow('INVALID_BATCH_SIZE');
  checkpoint=undefined;await expect(transition.batch()).rejects.toThrow('BACKFILL_NOT_PREPARED');
  await expect(transition.run({maxBatches:0})).rejects.toThrow('INVALID_BATCH_COUNT');
});
test('runner permite parada após lote persistido e chama observador',async()=>{
  const onBatch=jest.fn();const result=await transition.run({batchSize:2,maxBatches:1,onBatch});expect(result.done).toBe(true);expect(onBatch).toHaveBeenCalledTimes(1);
});
test('somente leitura exige reconciliação e verificação da conta real',async()=>{
  await transition.confirmReadonly();expect(tx.execute).toHaveBeenCalledWith(expect.stringContaining('legacy_readonly=1'));
  reconciliation.reconcile.mockResolvedValueOnce({readyForReadonly:false});await expect(transition.confirmReadonly()).rejects.toThrow('READONLY_RECONCILIATION_REQUIRED');
  tx.query.mockImplementation(async sql=>sql.includes('DATABASE()')?[[{database:'hospedja'}]]:[[{Grants:'GRANT INSERT ON `hospedja`.* TO app'}]]);
  await expect(transition.confirmReadonly()).rejects.toThrow('LEGACY_STILL_WRITABLE');
});
