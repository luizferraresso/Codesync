'use strict';
async function get(tx,exclusive=false) {
  const [rows]=await tx.execute(`SELECT schema_version,write_mode,legacy_readonly,cutover_utc,cutover_max_id FROM tb_audit_control WHERE id=1 FOR ${exclusive?'UPDATE':'SHARE'}`);
  const control=rows[0];
  if(!control || Number(control.schema_version)!==4 || !['DUAL','DOMAIN_ONLY'].includes(control.write_mode) ||
    (control.write_mode==='DUAL' && Number(control.legacy_readonly)!==0)) throw new Error('AUDIT_CONTROL_INVALID');
  return control;
}
module.exports={get};
