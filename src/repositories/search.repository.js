'use strict';
const pool=require('../config/database');
const {published}=require('./professional.repository');
const PAGE_SIZE=1000;
// Identificadores internos fixos; argumentos do usuário são sempre parâmetros SQL.
const place=column=>`CONVERT(REGEXP_REPLACE(TRIM(${column}), '[[:space:]]+', ' ') USING utf8mb4) COLLATE utf8mb4_0900_ai_ci`;
async function candidates(query,after='0') {
  const where=["h.status='ATIVO'",published('h'),"q.status='DISPONIVEL'",published('q'),
    'q.capacidade>0','q.valor_diaria>0','q.quantidade_disponivel>0','q.id_tipo_quarto>?'];
  const values=[after];
  for(const [key,column] of [['cidade','e.cidade'],['bairro','e.bairro']]) {
    if(query[key]) { where.push(`${place(column)}=?`);values.push(query[key]); }
  }
  if(query.uf){where.push('UPPER(TRIM(e.estado))=?');values.push(query.uf);}
  if(query.q){where.push(`(LOCATE(?,${place('e.cidade')})>0 OR LOCATE(?,${place('e.bairro')})>0)`);values.push(query.q,query.q);}
  const guests=query.hospedes??1;
  where.push('CEIL(?/q.capacidade)<=LEAST(10,q.quantidade_disponivel)');values.push(guests);
  values.push(String(PAGE_SIZE));
  const [rows]=await pool.execute(`SELECT h.id_hotel,h.nome,h.descricao,h.categoria,h.classificacao,h.comodidades,
    h.checkin_inicio,h.checkout_fim,h.status,h.email,h.telefone,h.publicar_email,h.publicar_telefone,
    REGEXP_REPLACE(TRIM(e.cidade),'[[:space:]]+',' ') AS localizacao_cidade,
    UPPER(TRIM(e.estado)) AS localizacao_uf,TRIM(e.bairro) AS localizacao_bairro,
    q.id_tipo_quarto,q.nome AS quarto_nome,q.capacidade,q.valor_diaria,q.quantidade_disponivel
    FROM tb_tipo_quarto q JOIN tb_hotel h ON h.id_hotel=q.id_hotel LEFT JOIN tb_endereco e ON e.id_hotel=h.id_hotel
    WHERE ${where.join(' AND ')} ORDER BY q.id_tipo_quarto ASC LIMIT ?`,values);
  return rows;
}
module.exports={candidates,PAGE_SIZE};
