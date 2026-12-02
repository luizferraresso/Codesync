// Gerado por node scripts/p0-contracts.cjs --write. Não editar manualmente.
// Contratos futuros P0; não representam endpoints disponíveis. Sem integração com o cliente atual.

export type P0Id = string;

export type P0Version = number;

export type P0WorkflowState = "RASCUNHO" | "ENVIADA" | "EM_ANALISE" | "APROVADA" | "REPROVADA";

export type P0Domain = "GUIA" | "HOTEL" | "QUARTO";

export type P0Timestamp = string;

export type P0Price = number;

export type P0DecimalPrice = string;

export type P0PublicContacts = {
  "email"?: (string | null);
  "telefone"?: (string | null);
  "publicar_email"?: boolean;
  "publicar_telefone"?: boolean;
};

export type P0GuideDraft = {
  "nome"?: string;
  "descricao"?: string;
  "especialidade"?: string;
  "area_atuacao"?: string;
  "servicos_oferecidos"?: string;
  "valor_diaria"?: (number | null);
  "contatos"?: P0PublicContacts;
};

export type P0GuideForSubmission = {
  "nome": string;
  "descricao": string;
  "especialidade": string;
  "area_atuacao": string;
  "servicos_oferecidos": string;
  "valor_diaria"?: (number | null);
  "contatos"?: P0PublicContacts;
};

export type P0HotelDraft = {
  "nome"?: string;
  "descricao"?: string;
  "categoria"?: "HOTEL" | "POUSADA" | "RESORT" | "APART_HOTEL" | "HOSTEL" | "OUTRO";
  "classificacao"?: (number | null);
  "comodidades"?: Array<string>;
  "checkin_inicio"?: string;
  "checkout_fim"?: string;
  "contatos"?: P0PublicContacts;
};

export type P0HotelForSubmission = {
  "nome": string;
  "descricao": string;
  "categoria": "HOTEL" | "POUSADA" | "RESORT" | "APART_HOTEL" | "HOSTEL" | "OUTRO";
  "classificacao"?: (number | null);
  "comodidades": Array<string>;
  "checkin_inicio": string;
  "checkout_fim": string;
  "contatos"?: P0PublicContacts;
};

export type P0AddressDraft = {
  "rua"?: string;
  "numero"?: string;
  "complemento"?: (string | null);
  "bairro"?: (string | null);
  "cidade"?: string;
  "estado"?: "AC" | "AL" | "AP" | "AM" | "BA" | "CE" | "DF" | "ES" | "GO" | "MA" | "MT" | "MS" | "MG" | "PA" | "PB" | "PR" | "PE" | "PI" | "RJ" | "RN" | "RS" | "RO" | "RR" | "SC" | "SP" | "SE" | "TO";
  "cep"?: string;
  "pais"?: "BR";
  "latitude"?: (number | null);
  "longitude"?: (number | null);
};

export type P0AddressForSubmission = {
  "rua": string;
  "numero": string;
  "complemento"?: (string | null);
  "bairro"?: (string | null);
  "cidade": string;
  "estado": "AC" | "AL" | "AP" | "AM" | "BA" | "CE" | "DF" | "ES" | "GO" | "MA" | "MT" | "MS" | "MG" | "PA" | "PB" | "PR" | "PE" | "PI" | "RJ" | "RN" | "RS" | "RO" | "RR" | "SC" | "SP" | "SE" | "TO";
  "cep": string;
  "pais": "BR";
  "latitude"?: (number | null);
  "longitude"?: (number | null);
};

export type P0RoomDraft = {
  "nome"?: string;
  "tipo"?: string;
  "descricao"?: string;
  "capacidade"?: number;
  "quantidade_camas"?: (number | null);
  "tamanho_m2"?: (number | null);
  "valor_diaria"?: P0Price;
  "quantidade_disponivel"?: number;
  "status"?: "DISPONIVEL" | "INDISPONIVEL" | "MANUTENCAO";
};

export type P0RoomForSubmission = {
  "nome": string;
  "tipo": string;
  "descricao": string;
  "capacidade": number;
  "quantidade_camas"?: (number | null);
  "tamanho_m2"?: (number | null);
  "valor_diaria": P0Price;
  "quantidade_disponivel": number;
  "status": "DISPONIVEL" | "INDISPONIVEL" | "MANUTENCAO";
};

export type P0VersionRequest = {
  "versao_esperada": P0Version;
};

export type P0DecisionRequest = {
  "versao_esperada": P0Version;
  "decisao": "APROVADA" | "REPROVADA";
  "motivo"?: string;
};

export type P0ApplicationCreate = {
  "hotel": P0HotelDraft;
  "endereco"?: P0AddressDraft;
  "cnpj"?: (string | null);
};

export type P0ApplicationPatch = {
  "versao_esperada": P0Version;
  "hotel"?: P0HotelDraft;
  "endereco"?: P0AddressDraft;
  "cnpj"?: (string | null);
};

export type P0RoomDraftCreate = {
  "quarto": P0RoomDraft;
};

export type P0RoomDraftPatch = {
  "versao_esperada": P0Version;
  "quarto": P0RoomDraft;
};

export type P0Photo = {
  "id": P0Id;
  "dominio": P0Domain;
  "entidade_id": P0Id;
  "estado": "PROCESSANDO" | "PENDENTE" | "APROVADA" | "REJEITADA" | "REMOVIDA";
  "legenda"?: (string | null);
  "principal": boolean;
  "ordem": number;
  "largura": number;
  "altura": number;
  "bytes": number;
  "formato": "image/jpeg" | "image/png" | "image/webp";
  "url_leitura"?: (string | null);
  "url_expira_em"?: (string | null);
  "versao": P0Version;
};

export type P0PhotoUpload = {
  "arquivo": Blob;
  "versao_esperada": P0Version;
  "legenda"?: string;
};

export type P0PhotoPatch = {
  "versao_esperada": P0Version;
  "legenda"?: (string | null);
  "principal"?: boolean;
  "ordem"?: number;
};

export type P0GUIARevisionRequest = {
  "versao_esperada": P0Version;
  "alteracoes": P0GuideDraft;
};

export type P0GUIAProposal = {
  "dominio": "GUIA";
  "campos": P0GuideDraft;
};

export type P0HOTELRevisionRequest = {
  "versao_esperada": P0Version;
  "alteracoes": P0HotelDraft;
};

export type P0HOTELProposal = {
  "dominio": "HOTEL";
  "campos": P0HotelDraft;
};

export type P0QUARTORevisionRequest = {
  "versao_esperada": P0Version;
  "alteracoes": P0RoomDraft;
};

export type P0QUARTOProposal = {
  "dominio": "QUARTO";
  "campos": P0RoomDraft;
};

export type P0Revision = {
  "id": P0Id;
  "dominio": P0Domain;
  "entidade_id": P0Id;
  "estado": P0WorkflowState;
  "versao": P0Version;
  "versao_base": P0Version;
  "proposta": (P0GUIAProposal | P0HOTELProposal | P0QUARTOProposal);
  "motivo"?: (string | null);
  "criado_em": P0Timestamp;
  "atualizado_em": P0Timestamp;
};

export type P0RoomPrivate = {
  "id_tipo_quarto": P0Id;
  "id_hotel": P0Id;
  "dados": P0RoomData;
  "fotos": Array<P0Photo>;
  "publicado": boolean;
  "versao": P0Version;
};

export type P0HotelPrivate = {
  "id_hotel": P0Id;
  "dados": P0HotelDraft;
  "endereco"?: P0AddressDraft;
  "fotos": Array<P0Photo>;
  "publicado": boolean;
  "versao": P0Version;
};

export type P0GuidePrivate = {
  "id_guia": P0Id;
  "dados": P0GuideData;
  "status_aprovacao": "PENDENTE" | "APROVADO" | "REPROVADO";
  "publicado": boolean;
  "fotos": Array<P0Photo>;
  "versao": P0Version;
};

export type P0Application = {
  "id": P0Id;
  "id_solicitante": P0Id;
  "hotel": P0HotelPrivate;
  "quartos": Array<P0RoomPrivate>;
  "estado": P0WorkflowState;
  "versao": P0Version;
  "motivo"?: (string | null);
  "criado_em": P0Timestamp;
  "atualizado_em": P0Timestamp;
};

export type P0GuideImmediatePatch = {
  "versao_esperada": P0Version;
  "valor_diaria": (number | null);
};

export type P0RoomImmediatePatch = {
  "versao_esperada": P0Version;
  "valor_diaria"?: P0Price;
  "quantidade_disponivel"?: number;
  "status"?: "DISPONIVEL" | "INDISPONIVEL" | "MANUTENCAO";
};

export type P0HideContacts = {
  "versao_esperada": P0Version;
  "ocultar_email"?: boolean;
  "ocultar_telefone"?: boolean;
};

export type P0ForgotPasswordRequest = {
  "email": string;
};

export type P0ResetPasswordRequest = {
  "token": string;
  "nova": string;
  "confirmacao": string;
};

export type P0GenericRecovery = {
  "message": "Se houver uma conta elegível, enviaremos as instruções de recuperação.";
};

export type P0Message = {
  "message": string;
};

export type P0Error = {
  "error": {
  "code": string;
  "message": string;
};
};

export type P0GuideEnableRequest = {
  "perfil": "GUIA";
};

export type P0Enablement = {
  "id": P0Id;
  "perfil": "GUIA";
  "estado": "ENVIADA" | "APROVADA" | "REPROVADA";
  "versao": P0Version;
  "motivo"?: (string | null);
};

export type P0ApplicationPage = {
  "items": Array<P0Application>;
  "limit": number;
  "offset": number;
  "hasMore": boolean;
};

export type P0RevisionPage = {
  "items": Array<P0Revision>;
  "limit": number;
  "offset": number;
  "hasMore": boolean;
};

export type P0PhotoPage = {
  "items": Array<P0Photo>;
  "limit": number;
  "offset": number;
  "hasMore": boolean;
};

export type P0RoomPrivatePage = {
  "items": Array<P0RoomPrivate>;
  "limit": number;
  "offset": number;
  "hasMore": boolean;
};

export type P0HotelPrivatePage = {
  "items": Array<P0HotelPrivate>;
  "limit": number;
  "offset": number;
  "hasMore": boolean;
};

export type P0GuidePrivatePage = {
  "items": Array<P0GuidePrivate>;
  "limit": number;
  "offset": number;
  "hasMore": boolean;
};

export type P0EnablementPage = {
  "items": Array<P0Enablement>;
  "limit": number;
  "offset": number;
  "hasMore": boolean;
};

export type P0GuideData = {
  "nome"?: string;
  "descricao"?: string;
  "especialidade"?: string;
  "area_atuacao"?: string;
  "servicos_oferecidos"?: string;
  "valor_diaria"?: (string | null);
  "contatos"?: P0PublicContacts;
};

export type P0RoomData = {
  "nome"?: string;
  "tipo"?: string;
  "descricao"?: string;
  "capacidade"?: number;
  "quantidade_camas"?: (number | null);
  "tamanho_m2"?: (number | null);
  "valor_diaria"?: P0DecimalPrice;
  "quantidade_disponivel"?: number;
  "status"?: "DISPONIVEL" | "INDISPONIVEL" | "MANUTENCAO";
};
