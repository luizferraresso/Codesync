import {request} from './index';
export type Refund={id_estorno:string;id_reserva:string;id_pagamento:string;motivo:string;motivo_decisao:string|null;versao:number;valor_centavos:string|number;moeda:string;decisao:string;execucao:string;erro_codigo:string|null};
export type RefundHistory={id:string;id_ator:string;decisao:string;execucao:string;criado_em:string};
export type Decision={id_analise:string;versao:number;id_analista:string;status:string;analise:string;criado_em:string};
export type Occurrence={id_ocorrencia:string;versao:number;status:string;tipo_alvo:string;id_usuario_alvo:string|null;id_hotel_alvo:string|null;id_guia_alvo:string|null;id_reserva:string|null;descricao:string;analise:string|null;historico?:Decision[]};
export type Penalty={id_penalidade:string;id_ocorrencia:string;tipo:string;motivo:string;data_aplicacao:string;data_fim_suspensao:string|null;status:string;versao:number;tipo_alvo:string;id_usuario_alvo:string|null;id_hotel_alvo:string|null;id_guia_alvo:string|null;motivo_revogacao:string|null};
const post=<T>(path:string,body:unknown={})=>request<T>(path,{method:'POST',body:JSON.stringify(body)});
export const workflow={
  refund:(id:string)=>request<Refund|null>(`/reservas/${id}/estorno`),
  requestRefund:(id:string,motivo:string)=>post<Refund>(`/reservas/${id}/estorno`,{motivo}),
  refunds:()=>request<Refund[]>('/admin/estornos'),
  refundDetail:(id:string)=>request<Refund&{historico:RefundHistory[]}>(`/admin/estornos/${id}`),
  decideRefund:(r:Refund,decisao:string,motivo:string)=>post<Refund>(`/admin/estornos/${r.id_estorno}/decisao`,{versao_esperada:r.versao,decisao,motivo}),
  executeRefund:(r:Refund,reconcile=false)=>post<Refund>(`/admin/estornos/${r.id_estorno}/${reconcile?'conciliar':'executar'}`),
  occurrences:()=>request<Occurrence[]>('/ocorrencias'),
  occurrence:(id:string)=>request<Occurrence>(`/ocorrencias/${id}`),
  report:(body:unknown)=>post<Occurrence>('/ocorrencias',body),
  review:(o:Occurrence,status:string,analise:string)=>request<Occurrence>(`/ocorrencias/${o.id_ocorrencia}/analise`,{method:'PATCH',body:JSON.stringify({versao_esperada:o.versao,status,analise})}),
  apply:(o:Occurrence,tipo:string,motivo:string,fim?:string)=>post<Penalty>(`/ocorrencias/${o.id_ocorrencia}/penalidades`,{versao_esperada:o.versao,tipo,motivo,...(fim?{fim}:{})}),
  penalties:()=>request<Penalty[]>('/penalidades/me'),
  revoke:(p:Penalty,motivo:string)=>post<Penalty>(`/admin/penalidades/${p.id_penalidade}/revogar`,{versao_esperada:p.versao,motivo}),
};
