
import type { ReservationContext } from './reservation-history-types';
export type { ReservationContext, ReservationHistory } from './reservation-history-types';
export interface User {
  id_usuario: string;
  nome: string;
  email: string;
  telefone: string | null;
  data_nascimento: string | null;
  tipo_usuario: 'CLIENTE' | 'GUIA' | 'GESTOR_HOSPEDAGEM' | 'OPERADOR_SAC' | 'ADMIN';
  status: string;
}
export interface CityDestination {chave:string;cidade:string;uf:string;hoteis:number}
export interface CityPage {items:CityDestination[];total:number;limit:number;offset:number;hasMore:boolean}

export type AuditDomain = 'REDE' | 'HOTEL' | 'GESTOR' | 'QUARTO' | 'RESERVA' | 'PAGAMENTO' | 'MENSAGEM' | 'PENALIDADE' | 'GUIA' | 'USUARIO' | 'SEGURANCA' | 'OCORRENCIA' | 'ATENDIMENTO';
export type AuditResult = 'SUCESSO' | 'FALHA' | 'NEGADO';
export interface LegacyAuditFilters {
  id?: string; userId?: string; result?: AuditResult; classification?: 'IMPORTADO' | 'NAO_MAPEADO' | 'PENDENTE';
  from?: string; to?: string; limit?: number; cursor?: string;
}
export interface LegacyAuditEvent {
  id: string; legacyId: string; source: 'tb_log'; occurredAt: string | null; event: string | null;
  originalEntity: string | null; operation: string | null; result: AuditResult | null;
  actor: { id: string | null; profile: string | null }; entityId: string | null; origin: string | null;
  requestId: string | null; operationId: string | null; classification: 'IMPORTADO' | 'NAO_MAPEADO' | 'PENDENTE';
  classificationReason: string; mappedEvent: { domain: AuditDomain; eventId: string } | null; privacyNotice: string;
}
export interface LegacyAuditPage {
  items: LegacyAuditEvent[]; nextCursor: string | null; filters: LegacyAuditFilters; limit: number;
  summary: { total: number; classified: number; unmapped: number; pending: number; matching: number;
    oldestAt: string | null; newestAt: string | null; highWatermark: string; readonly: boolean };
}
export interface AuditFilters {
  domain?: AuditDomain; entityId?: string; event?: string; result?: AuditResult; userId?: string;
  hotelId?: string; requestId?: string; from?: string; to?: string; limit?: number; cursor?: string;
}
export interface AuditEvent {
  id: string; domain: AuditDomain; eventId: string; event: string; result: AuditResult | null; reason: string | null;
  origin: string | null; actor: { id: string | null; profile: string | null }; entityId: string | null;
  hotelId: string | null; subjectId: string | null; occurredAt: string | null; recordedAt: string | null;
  requestId: string | null; operationId: string | null; legacy: { source: string; id: string | null } | null;
}
export interface AuditPage { items: AuditEvent[]; nextCursor: string | null; filters: AuditFilters; limit: number }
export interface AuditChange { before?: string | number | boolean | null; after?: string | number | boolean | null; changed?: boolean }
export interface AuditDetail extends AuditEvent {
  reservationContext?: ReservationContext | null;
  statusLabels?: Record<string, string>;
  safeChanges: Record<string, AuditChange> | null;
  metadata: { method?: string; routeTemplate?: string; httpStatus?: number; reasonCode?: string; changesOmitted?: boolean; reservationContext?: { id: string; version: number; reservationId: string } };
  entity: { id: string | null; state: 'ATIVO' | 'INATIVO' | 'EXCLUIDO' | 'DESCONHECIDO'; href: string | null };
  correlation: { items: AuditEvent[]; truncated: boolean };
  conversation?: {
    atendimento: string;
    messages: {
      id: string;
      atendimento: string;
      remetente: 'CLIENTE' | 'BOT' | 'OPERADOR';
      conteudo: string;
      origem: 'WEB' | 'SAC' | 'DEEPSEEK';
      usuario: string | null;
      status: string | null;
      data_hora: string;
    }[];
    truncated: boolean;
  } | null;
}

export interface Registration {
  nome: string;
  email: string;
  cpf: string;
  senha: string;
  telefone?: string | null;
  data_nascimento?: string | null;
}

export interface GuideRegistration extends Registration {
  descricao?: string;
  especialidade?: string;
  area_atuacao?: string;
  servicos_oferecidos?: string;
}

export interface GuideRegistrationResult {
  user: User;
  status_aprovacao: 'PENDENTE';
  message: string;
}

export type ProfilePatch = Pick<User, 'nome' | 'telefone' | 'data_nascimento'>;

export interface HotelOffer {
  id_tipo_quarto: string; nome: string; capacidade: number; quartos: number;
  valor_diaria: string; noites: number | null; total: string | null;
}
export interface Destination {
  tipo: 'CIDADE' | 'BAIRRO'; cidade: string; uf: string; bairro: string | null; hoteis: number; rotulo: string;
}
export interface SearchHistoryItem {
  id_pesquisa: string; cidade: string; uf: string; bairro: string | null; checkin: string; checkout: string; hospedes: number;
}

export interface HotelRecord {
  oferta?: HotelOffer;
  versao?: number;
  estado_publicacao?: string | null;
  publicado_legado?: boolean | number;
  id_hotel: string;
  nome: string;
  descricao: string | null;
  categoria: string;
  classificacao: number | null;
  comodidades: string[] | string | null;
  checkin_inicio: string | null;
  checkout_fim: string | null;
  status: string;
  // Só bairro, cidade e UF do endereço comercial aprovado; ausente em versões antigas da API.
  localizacao?: { bairro: string | null; cidade: string; uf: string } | null;
}

export interface RoomRecord {
  versao?: number;
  estado_publicacao?: string | null;
  publicado_legado?: boolean | number;
  id_tipo_quarto: string;
  id_hotel: string;
  nome: string;
  tipo: string;
  descricao: string | null;
  capacidade: number;
  quantidade_camas: number | null;
  tamanho_m2: number | string | null;
  valor_diaria: string | number;
  quantidade_disponivel: number;
  status: string;
}

export interface GuideRecord {
  versao?: number;
  estado_publicacao?: string | null;
  publicado_legado?: boolean | number;
  id_guia: string;
  nome: string;
  descricao: string | null;
  especialidade: string | null;
  area_atuacao: string | null;
  servicos_oferecidos: string | null;
  valor_diaria: string | number | null;
  status: string;
  status_aprovacao: string;
  // Guia interno com diária: pode receber solicitação de passeio pelo HospedJá.
  contratavel?: boolean;
}

// Situação do passeio, derivada no servidor.
export type TourSituation = 'AGUARDANDO_ACEITE' | 'AGUARDANDO_PAGAMENTO' | 'PAGA' | 'CANCELADA' | 'VENCIDA';

// Passeio com guia visto pelo cliente (bloco `passeio` da reserva do passeio).
export interface TourBooking {
  id_contratacao: string;
  id_guia: string;
  guia_nome: string;
  data_servico: string;
  horario_inicio: string | null;
  horario_fim: string | null;
  valor: string | number;
  status: string;
  situacao: TourSituation;
  // Só depois do pagamento confirmado.
  contato_guia: { email: string | null; telefone: string | null } | null;
}

// O valor nunca é enviado: o servidor usa a diária do guia.
export interface TourRequest {
  id_guia: string;
  data_servico: string;
  quantidade_pessoas: number;
  horario_inicio?: string;
  horario_fim?: string;
  observacoes?: string | null;
}

// Contratação vista pelo guia na Área do guia.
export interface GuideBooking {
  id_contratacao: string;
  id_reserva: string;
  data_servico: string;
  horario_inicio: string | null;
  horario_fim: string | null;
  valor: string | number;
  pessoas: number;
  observacoes: string | null;
  solicitado_em: string;
  situacao: TourSituation;
  // Antes do pagamento, só o primeiro nome.
  cliente: { nome: string; email?: string | null; telefone?: string | null };
}

export interface ReservationRecord {
  requer_revisao?: boolean | number;
  id_reserva: string;
  codigo_confirmacao: string;
  status_codigo: string;
  checkin: string;
  checkout: string;
  quantidade_hospedes: number;
  valor_total: number | string;
  taxas: number | string;
  observacoes: string | null;
  itens?: ReservationItem[];
  passeio?: TourBooking;
  // Só no detalhe (GET /reservas/:id).
  data_reserva?: string;
  hospedagem?: StayInfo | null;
  pago_em?: string | null;
}

// Hospedagem da reserva: endereço completo e contato só depois do pagamento.
export interface StayInfo {
  id_hotel: string;
  nome: string;
  checkin_inicio: string | null;
  checkout_fim: string | null;
  localizacao: { bairro: string | null; cidade: string; uf: string } | null;
  endereco: { rua: string; numero: string; complemento: string | null; bairro: string | null; cidade: string; uf: string; cep: string } | null;
  contato: { telefone: string | null; email: string | null } | null;
}

// Reserva vista pelo gestor do hotel: contatos do hóspede só nas pagas; nunca CPF.
export interface HotelReservation {
  id_reserva: string;
  codigo_confirmacao: string;
  status_codigo: string;
  checkin: string;
  checkout: string;
  quantidade_hospedes: number;
  valor_total: string | number;
  solicitada_em: string;
  observacoes: string | null;
  pago: boolean;
  quartos: { id_tipo_quarto: string; nome: string; quantidade: number }[];
  hospede: { nome: string; email?: string | null; telefone?: string | null };
}
export interface HotelReservationPage {
  hotel: { id_hotel: string; nome: string; checkin_inicio: string | null; checkout_fim: string | null };
  filtros: { de: string; ate: string; status: string | null };
  hoje: string;
  items: HotelReservation[];
  limite: number;
}

export type ReservationDraft = Pick<
  ReservationRecord,
  'checkin' | 'checkout' | 'quantidade_hospedes' | 'observacoes'
> & {
  // O preço nunca é enviado: o servidor calcula a partir do quarto escolhido.
  id_tipo_quarto?: string;
  quantidade_quartos?: number;
};

export interface ReservationItem {
  id_tipo_quarto: string;
  quantidade: number;
  valor_diaria: string | number;
  valor_total: string | number;
  quarto_nome: string;
  id_hotel: string;
  hotel_nome: string;
}

export interface CheckoutResult {
  id_reserva: string;
  id_pagamento: string;
  checkout_url: string;
}

export interface PaymentState {
  id_reserva: string;
  status_reserva: string;
  valor_total: string | number;
  pagamentos_habilitados: boolean;
  consulta: 'ATUALIZADA' | 'LOCAL' | 'INDISPONIVEL';
  requer_revisao?: boolean;
  pagamento: null | {
    id_pagamento: string;
    status: 'PENDENTE' | 'APROVADO' | 'RECUSADO' | 'ESTORNADO' | 'EXPIRADO';
    valor: string | number;
    metodo: string | null;
    data_pagamento: string | null;
    criado_em: string;
  };
}

export interface PaymentConfig {
  habilitado: boolean;
  provedor: string;
  modo_teste: boolean;
}
