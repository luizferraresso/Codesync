'use strict';
// Identificadores internos fixos. Nunca construir tabela/coluna a partir de HTTP.
const domains = {
  REDE: ['tb_log_rede_hotel','id_log_rede','tb_rede_hoteis','id_rede','id_rede','fk_log_rede','rede'],
  HOTEL: ['tb_log_hotel','id_log_hotel','tb_hotel','id_hotel','id_hotel','fk_log_hotel','hotel'],
  GESTOR: ['tb_log_admin_hotel','id_log_admin_hotel','tb_admin_hotel','id_admin_hotel','id_admin_hotel','fk_log_admin_hotel','gestor'],
  QUARTO: ['tb_log_tipo_quarto','id_log_tipo_quarto','tb_tipo_quarto','id_tipo_quarto','id_tipo_quarto','fk_log_quarto','quarto'],
  RESERVA: ['tb_log_reserva','id_log_reserva','tb_reserva','id_reserva','id_reserva','fk_log_reserva','reserva'],
  PAGAMENTO: ['tb_log_pagamento','id_log_pagamento','tb_pagamento','id_pagamento','id_pagamento','fk_log_pagamento','pagamento'],
  MENSAGEM: ['tb_log_mensagem','id_log_mensagem','tb_mensagem','id_mensagem','id_mensagem','fk_log_mensagem','mensagem'],
  PENALIDADE: ['tb_log_penalidade','id_log_penalidade','tb_penalidade','id_penalidade','id_penalidade','fk_log_penalidade','penalidade'],
  GUIA: ['tb_log_guia','id_log_guia','tb_guia','id_guia','id_guia','fk_log_guia','guia'],
  USUARIO: ['tb_log_usuario','id_log_usuario','tb_usuario','id_usuario','id_usuario_alvo','fk_log_usuario_alvo','usuario'],
  SEGURANCA: ['tb_log_seguranca','id_log_seguranca','tb_usuario','id_usuario','id_usuario_alvo','fk_log_seguranca_alvo','seguranca'],
  OCORRENCIA: ['tb_log_ocorrencia','id_log_ocorrencia','tb_ocorrencia','id_ocorrencia','id_ocorrencia','fk_log_ocorrencia','ocorrencia'],
  ATENDIMENTO: ['tb_log_atendimento','id_log_atendimento','tb_atendimento','id_atendimento','id_atendimento','fk_log_atendimento','atendimento']
};
module.exports = Object.freeze(Object.fromEntries(Object.entries(domains).map(([domain,v]) => [domain,Object.freeze({
  domain,table:v[0],pk:v[1],entityTable:v[2],entityPk:v[3],entityColumn:v[4],entityFk:v[5],short:v[6],
  managerRead:['HOTEL','QUARTO','GESTOR'].includes(domain)
})])));
