'use strict';
const {isDeepStrictEqual}=require('node:util');
module.exports=(saved,event)=>{
  if(!saved)return false;
  const diff=typeof saved.diff==='string'?JSON.parse(saved.diff):saved.diff;
  return saved.evento===event.event && saved.resultado===event.result &&
    String(saved.entidade_id_original)===String(event.entityId) && String(saved.actor_id_original)===String(event.actorId) &&
    saved.actor_profile===event.actorProfile && String(saved.subject_id_original)===String(event.subjectId) &&
    String(saved.hotel_id_original)===String(event.hotelId) && saved.origem===event.origin &&
    saved.motivo===event.reason && isDeepStrictEqual(diff,event.safeChanges);
};
