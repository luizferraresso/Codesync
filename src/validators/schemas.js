
'use strict';

const { z } = require('zod');
const {
  normalizeCpf,
  normalizeCnpj,
  isValidCpf,
  isValidCnpj
} = require('../utils/documents');

const cpf = z.string({ error: 'CPF obrigatorio' })
  .transform(normalizeCpf)
  .refine(isValidCpf, 'CPF invalido');

const cnpj = z.string()
  .transform(normalizeCnpj)
  .refine(isValidCnpj, 'CNPJ invalido');

const required = (max = 150) => z.string().trim().min(1).max(max);
const optional = (max = 255) => z.string().trim().max(max).nullable().optional();

const bigintId = z.string()
  .regex(/^[1-9]\d{0,19}$/, 'ID invalido')
  .refine(
    value => /^[1-9]\d{0,19}$/.test(value) &&
      BigInt(value) <= 18446744073709551615n,
    'ID fora do intervalo'
  );

const nonnegative = z.number().finite().nonnegative().max(9999999999.99);
const positiveInt = z.number().int().positive();
const email = z.string().trim().toLowerCase().email().max(190);

const password = z.string().min(10).max(72)
  .refine(
    value => Buffer.byteLength(value, 'utf8') <= 72,
    'Senha deve ter no maximo 72 bytes UTF-8'
  );

const pagination = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(100),
  offset: z.coerce.number().int().min(0).max(1000000).default(0)
}).strict();

const date = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    x => !Number.isNaN(Date.parse(`${x}T00:00:00Z`)) &&
      new Date(`${x}T00:00:00Z`).toISOString().slice(0, 10) === x,
    'Data invalida'
  );

const time = z.string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/)
  .nullable()
  .optional();

const registration = z.object({
  nome: required(120),
  email,
  cpf,
  senha: password,
  telefone: optional(20),
  data_nascimento: date.nullable().optional()
}).strict();

// Cadastro público de guia.
// O perfil e o status de aprovação são definidos pelo servidor.
const guideRegistration = registration.extend({
  descricao: optional(20000),
  especialidade: optional(150),
  area_atuacao: optional(150),
  servicos_oferecidos: optional(20000)
}).strict();

const staffCreate = registration.extend({
  tipo_usuario: z.enum(['GUIA', 'GESTOR_HOSPEDAGEM', 'OPERADOR_SAC'])
}).strict();

const login = z.object({
  email,
  senha: z.string().min(1).max(200)
}).strict();

const managerAttach = z.object({
  id_usuario: bigintId,
  cnpj: cnpj.nullable().optional()
}).strict();

const profilePatch = z.object({
  nome: required(120).optional(),
  telefone: optional(20),
  data_nascimento: date.nullable().optional()
}).strict().refine(x => Object.keys(x).length > 0, 'Nenhuma alteracao enviada');

const passwordPatch = z.object({
  atual: z.string().min(1).max(200),
  nova: password
}).strict();

const hotelCreate = z.object({
  id_rede: bigintId.nullable().optional(),
  nome: required(150),
  descricao: optional(20000),
  comodidades: z.array(required(80)).max(100).nullable().optional(),
  categoria: z.enum(['HOTEL', 'POUSADA', 'RESORT', 'APART_HOTEL', 'HOSTEL', 'OUTRO']).optional(),
  classificacao: z.number().int().min(1).max(5).nullable().optional(),
  telefone: optional(20),
  email: email.nullable().optional(),
  checkin_inicio: time,
  checkout_fim: time
}).strict();

const hotelPatch = hotelCreate.partial()
  .extend({ status: z.enum(['ATIVO', 'INATIVO']).optional(),versao_esperada:z.number().int().positive().max(2147483647).optional() })
  .strict();

const quartoCreate = z.object({
  id_hotel: bigintId,
  nome: required(120),
  tipo: required(80),
  descricao: optional(20000),
  capacidade: positiveInt.max(500),
  quantidade_camas: positiveInt.max(500).nullable().optional(),
  tamanho_m2: z.number().positive().max(99999.99).nullable().optional(),
  valor_diaria: nonnegative,
  quantidade_disponivel: z.number().int().nonnegative().max(65535).optional(),
  status: z.enum(['DISPONIVEL', 'INDISPONIVEL', 'MANUTENCAO']).optional()
}).strict();

const quartoPatch = quartoCreate.omit({ id_hotel: true }).partial().extend({versao_esperada:z.number().int().positive().max(2147483647).optional()}).strict();

const guiaCreate = z.object({
  id_usuario: bigintId.nullable().optional(),
  id_hotel: bigintId.nullable().optional(),
  nome: required(120),
  documento_identidade: optional(35),
  email: email.nullable().optional(),
  telefone: optional(20),
  tipo_guia: z.enum(['INTERNO', 'EXTERNO']),
  descricao: optional(20000),
  especialidade: optional(150),
  area_atuacao: optional(150),
  servicos_oferecidos: optional(20000),
  valor_diaria: nonnegative.nullable().optional(),
  status_aprovacao: z.enum(['PENDENTE', 'APROVADO', 'REPROVADO']).optional(),
  status: z.enum(['ATIVO', 'INATIVO', 'BLOQUEADO']).optional()
}).strict();

const guiaPatch = guiaCreate
  .omit({ id_usuario: true, id_hotel: true, tipo_guia: true })
  .partial()
  .extend({versao_esperada:z.number().int().positive().max(2147483647).optional()})
  .strict();

const reservaCreate = z.object({
  checkin: date,
  checkout: date,
  quantidade_hospedes: positiveInt.max(100),
  observacoes: optional(2000),
  // Quarto escolhido: o preço é sempre calculado no servidor; o cliente nunca envia valores.
  id_tipo_quarto: bigintId.optional(),
  quantidade_quartos: positiveInt.max(10).optional()
}).strict().refine(x => x.checkout > x.checkin, 'Checkout deve ser posterior ao checkin')
  .refine(x => x.quantidade_quartos === undefined || x.id_tipo_quarto !== undefined, 'Informe o quarto');

// Busca de hospedagens (Onde, Quando, Quem): só dados de lugar, período e número de pessoas.
const SEARCH_MAX_NIGHTS = 30, SEARCH_MAX_DAYS_AHEAD = 365;
const isoToday = () => new Date().toISOString().slice(0, 10);
const plusDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
// 70 + 70 + separadores cabem em tb_pesquisa.destino (VARCHAR 150).
const placeName = z.string().trim().min(2).max(70)
  .regex(/^[\p{L}\p{N} .'()-]+$/u, 'Use apenas letras, numeros e espacos');
const uf = z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, 'UF invalida');
function searchPeriod(x, ctx) {
  if ((x.checkin === undefined) !== (x.checkout === undefined))
    return ctx.addIssue({ code: 'custom', path: ['checkout'], message: 'Informe check-in e check-out juntos' });
  if (x.checkin === undefined) return;
  const today = isoToday();
  if (x.checkin <= today) ctx.addIssue({ code: 'custom', path: ['checkin'], message: 'Check-in precisa ser a partir de amanha' });
  if (x.checkin > plusDays(today, SEARCH_MAX_DAYS_AHEAD)) ctx.addIssue({ code: 'custom', path: ['checkin'], message: `Check-in em ate ${SEARCH_MAX_DAYS_AHEAD} dias` });
  if (x.checkout <= x.checkin) ctx.addIssue({ code: 'custom', path: ['checkout'], message: 'Checkout deve ser posterior ao checkin' });
  else if (x.checkout > plusDays(x.checkin, SEARCH_MAX_NIGHTS)) ctx.addIssue({ code: 'custom', path: ['checkout'], message: `No maximo ${SEARCH_MAX_NIGHTS} noites` });
}
const searchPlace = { cidade: placeName.optional(), uf: uf.optional(), bairro: placeName.optional() };
const hotelSearch = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(100),
  offset: z.coerce.number().int().min(0).max(1000000).default(0),
  ...searchPlace,
  checkin: date.optional(),
  checkout: date.optional(),
  hospedes: z.coerce.number().int().min(1).max(50).optional()
}).strict().superRefine((x, ctx) => {
  if ((x.uf || x.bairro) && !x.cidade) ctx.addIssue({ code: 'custom', path: ['cidade'], message: 'Informe a cidade' });
  searchPeriod(x, ctx);
});
const cityQuery=z.object({
  limit:z.coerce.number().int().min(1).max(100).default(24),
  offset:z.coerce.number().int().min(0).max(1000000).default(0),
  checkin:date.optional(),checkout:date.optional(),hospedes:z.coerce.number().int().min(1).max(50).optional()
}).strict().superRefine(searchPeriod);
const destinationQuery = z.object({ q: z.string().trim().min(2).max(60),uf:uf.optional(),checkin:date.optional(),checkout:date.optional(),hospedes:z.coerce.number().int().min(1).max(50).optional() }).strict().superRefine(searchPeriod);
// Histórico na conta: destino escolhido, datas e hóspedes (nunca texto livre).
const searchHistoryCreate = z.object({
  cidade: placeName,
  uf,
  bairro: placeName.nullable().optional(),
  checkin: date,
  checkout: date,
  hospedes: z.number().int().min(1).max(50)
}).strict().superRefine(searchPeriod);

const reservaPatch = z.object({
  observacoes: optional(2000)
}).strict();

// Passeio com guia: o valor vem da diária do guia, lida no servidor; o cliente nunca envia preço.
const hhmm = value => (value ? value.slice(0, 5) : value);
const passeioCreate = z.object({
  id_guia: bigintId,
  data_servico: date,
  quantidade_pessoas: positiveInt.max(50),
  horario_inicio: time,
  horario_fim: time,
  observacoes: optional(1000)
}).strict().refine(x => !x.horario_inicio || !x.horario_fim || hhmm(x.horario_fim) > hhmm(x.horario_inicio),
  'O horario de fim deve ser depois do inicio');

const pagamentoCreate = z.object({
  id_reserva: bigintId,
  valor: nonnegative,
  metodo: z.enum(['CARTAO_CREDITO', 'CARTAO_DEBITO', 'PIX', 'BOLETO']).nullable().optional()
}).strict();

// Justificativa obrigatória para reprovação administrativa.
const guideReject = z.object({
  motivo_reprovacao: z.string().trim().min(10).max(500)
}).strict();

const occurrenceCreate = z.object({
  tipo_alvo: z.enum(['CLIENTE', 'HOTEL', 'GUIA']),
  id_alvo: bigintId,
  tipo_ocorrencia: required(80),
  descricao: required(5000),
  id_reserva: bigintId.nullable().optional(),
  id_reserva_guia: bigintId.nullable().optional()
}).strict();

const occurrenceReview = z.object({
  versao_esperada: z.number().int().min(1),
  status: z.enum(['EM_ANALISE', 'PROCEDENTE', 'IMPROCEDENTE', 'ENCERRADA']),
  analise: required(5000)
}).strict();

module.exports = {
  bigintId,
  password,
  cpf,
  cnpj,
  managerAttach,
  pagination,
  registration,
  guideRegistration,
  staffCreate,
  login,
  profilePatch,
  passwordPatch,
  hotelCreate,
  hotelPatch,
  quartoCreate,
  quartoPatch,
  guiaCreate,
  guiaPatch,
  reservaCreate,
  hotelSearch,
  destinationQuery,
  cityQuery,
  searchHistoryCreate,
  reservaPatch,
  passeioCreate,
  pagamentoCreate,
  guideReject,
  occurrenceCreate,
  occurrenceReview
};
