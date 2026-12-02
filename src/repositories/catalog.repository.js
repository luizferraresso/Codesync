'use strict';
const pool=require('../config/database');
const sql=require('./sql.repository');
const professional=require('./professional.repository');
function config(type){return professional.model(type);}
const find=(type,id)=>{const c=config(type);return sql.findById(c.table,c.pk,id);};
const create=(type,data)=>sql.create(config(type).table,data);
const update=(type,id,data)=>{const c=config(type);return sql.update(c.table,c.pk,id,data);};
const listAdmin=(type,pagination)=>sql.list(config(type).table,{},pool,pagination);
const findHotel=id=>sql.findById('tb_hotel','id_hotel',id);
const findUser=id=>sql.findById('tb_usuario','id_usuario',id);
module.exports={find,create,update,listAdmin,findHotel,findUser,publicList:professional.publicList,publicItem:professional.publicItem};
