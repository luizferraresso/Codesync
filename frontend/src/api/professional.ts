import {request} from './index';
import type {HotelReservationPage} from './types';

// Até 5 MiB de upload mais a fila de processamento: 15 s não bastam em conexões lentas.
export const UPLOAD_TIMEOUT_MS = 120000;

export type PublicationState = 'RASCUNHO'|'ENVIADA'|'APROVADA'|'REPROVADA'|'EM_ANALISE';
export type Fields = Record<string, unknown>;
export interface Photo { id:string; legenda?:string|null; principal:boolean; ordem:number; url_leitura?:string|null; thumbnail_url?:string|null; versao?:number; versao_recurso?:number }
export interface ProfessionalRecord { dados:Fields; fotos:Photo[]; versao:number; estado?:PublicationState; estado_publicacao?:PublicationState; motivo?:string|null; motivo_reprovacao?:string|null }
export interface ManagedHotel extends ProfessionalRecord {id_hotel:string;endereco?:Fields}
export interface ManagedRoom extends ProfessionalRecord {id_tipo_quarto:string;id_hotel:string}
export interface ManagedGuide extends ProfessionalRecord {id_guia:string;status_aprovacao?:string}
export interface HotelApplication {id:string;id_solicitante?:string;hotel:ManagedHotel;quartos:ManagedRoom[];estado:PublicationState;versao:number;motivo?:string|null}
export interface ResultPage<T> {items:T[];limit:number;offset:number;hasMore:boolean}
export interface AdminEntry {id:string;dominio:'HOTEL'|'GUIA';nome:string;estado:PublicationState;versao:number;motivo?:string|null}
export interface AdminDetail {domain:'HOTEL'|'GUIA';hotel?:ManagedHotel;guia?:ManagedGuide;quartos?:ManagedRoom[];solicitante?:{nome?:string;id_usuario?:string}}
const id=(value:string)=>encodeURIComponent(value);
const json=(method:string,body:unknown,key?:string)=>({method,body:JSON.stringify(body),...(key?{headers:{'Idempotency-Key':key}}:{})});
export const operationKey=()=>crypto.randomUUID();
export const stateOf=(record:ProfessionalRecord):PublicationState=>record.estado||record.estado_publicacao||((record as ManagedGuide).status_aprovacao==='APROVADO'?'APROVADA':'RASCUNHO');
export const professional = {
  applications:()=>request<ResultPage<HotelApplication>>('/solicitacoes-hospedagem'),
  application:(value:string)=>request<HotelApplication>(`/solicitacoes-hospedagem/${id(value)}`),
  createApplication:(body:Fields)=>request<HotelApplication>('/solicitacoes-hospedagem',json('POST',body)),
  patchApplication:(value:string,body:Fields)=>request<HotelApplication>(`/solicitacoes-hospedagem/${id(value)}`,json('PATCH',body)),
  createApplicationRoom:(value:string,quarto:Fields)=>request<ManagedRoom>(`/solicitacoes-hospedagem/${id(value)}/quartos`,json('POST',{quarto})),
  patchApplicationRoom:(application:string,room:string,body:Fields)=>request<ManagedRoom>(`/solicitacoes-hospedagem/${id(application)}/quartos/${id(room)}`,json('PATCH',body)),
  submitApplication:(value:string,version:number,key:string)=>request<HotelApplication>(`/solicitacoes-hospedagem/${id(value)}/enviar`,json('POST',{versao_esperada:version},key)),
  hotels:()=>request<ResultPage<ManagedHotel>>('/minhas-hospedagens'),
  hotel:(value:string)=>request<ManagedHotel>(`/minhas-hospedagens/${id(value)}`),
  rooms:(value:string)=>request<ResultPage<ManagedRoom>>(`/minhas-hospedagens/${id(value)}/quartos`),
  hotelReservations:(value:string,filters:{de?:string;ate?:string;status?:string}={},signal?:AbortSignal)=>{const query=new URLSearchParams(Object.entries(filters).filter(([,v])=>v) as [string,string][]).toString();return request<HotelReservationPage>(`/minhas-hospedagens/${id(value)}/reservas${query?`?${query}`:''}`,{signal});},
  patchHotel:(value:string,body:Fields)=>request<ManagedHotel>(`/minhas-hospedagens/${id(value)}/dados`,json('PATCH',body)),
  createRoom:(value:string,quarto:Fields)=>request<ManagedRoom>(`/minhas-hospedagens/${id(value)}/quartos`,json('POST',{quarto})),
  patchRoom:(hotel:string,room:string,body:Fields)=>request<ManagedRoom>(`/minhas-hospedagens/${id(hotel)}/quartos/${id(room)}`,json('PATCH',body)),
  submitHotel:(value:string,version:number,key:string)=>request<ManagedHotel>(`/minhas-hospedagens/${id(value)}/enviar`,json('POST',{versao_esperada:version},key)),
  myGuide:()=>request<ManagedGuide>('/guias/me'),
  patchGuide:(body:Fields)=>request<ManagedGuide>('/guias/me',json('PATCH',body)),
  submitGuide:(version:number,key:string)=>request<ManagedGuide>('/guias/me/enviar',json('POST',{versao_esperada:version},key)),
  adminEntries:(type:string,state:string,offset=0)=>request<ResultPage<AdminEntry>>(`/admin/cadastros?tipo=${encodeURIComponent(type)}&estado=${encodeURIComponent(state)}&limit=20&offset=${offset}`),
  adminDetail:(domain:string,value:string)=>request<AdminDetail>(`/admin/cadastros/${id(domain)}/${id(value)}`),
  adminPatch:(domain:string,value:string,body:Fields)=>request<AdminDetail>(`/admin/cadastros/${id(domain)}/${id(value)}`,json('PATCH',body)),
  decide:(domain:string,value:string,version:number,decision:string,reason:string,key:string)=>request<AdminDetail>(`/admin/cadastros/${id(domain)}/${id(value)}/decisao`,json('POST',{versao_esperada:version,decisao:decision,...(decision==='REPROVADA'?{motivo:reason}:{})},key)),
  photos:(path:string)=>request<ResultPage<Photo>>(path),
  uploadPhoto:(path:string,file:File,version:number,caption:string)=>{const body=new FormData();body.append('arquivo',file);body.append('versao_esperada',String(version));if(caption)body.append('legenda',caption);return request<{foto:Photo;versao_recurso:number}>(path,{method:'POST',body,timeoutMs:UPLOAD_TIMEOUT_MS});},
  patchPhoto:(path:string,value:string,body:Fields)=>request<{foto:Photo;versao_recurso:number}>(`${path}/${id(value)}`,json('PATCH',body)),
  removePhoto:(path:string,value:string,version:number)=>request<{message:string}>(`${path}/${id(value)}`,json('DELETE',{versao_esperada:version})),
  forgotPassword:(email:string)=>request<{message:string}>('/auth/forgot-password',json('POST',{email})),
  resetPassword:(token:string,nova:string,confirmacao:string,key:string)=>request<{message:string}>('/auth/reset-password',json('POST',{token,nova,confirmacao},key)),
};
