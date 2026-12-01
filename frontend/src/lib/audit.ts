import type { AuditDomain, AuditEvent, AuditResult } from '../api/types';

export const auditDomains: Record<AuditDomain, string> = {
  REDE: 'Redes', HOTEL: 'Hotéis', GESTOR: 'Gestores', QUARTO: 'Quartos', RESERVA: 'Reservas', PAGAMENTO: 'Pagamentos',
  MENSAGEM: 'Mensagens', PENALIDADE: 'Penalidades', GUIA: 'Guias', USUARIO: 'Usuários', SEGURANCA: 'Segurança', OCORRENCIA: 'Ocorrências', ATENDIMENTO: 'Atendimentos',
};
export const auditEvents: [string, AuditDomain, string][] = [
  ['USUARIO_CADASTRADO', 'USUARIO', 'Usuário cadastrado'], ['USUARIO_PERFIL_ALTERADO', 'USUARIO', 'Perfil atualizado'], ['USUARIO_STATUS_ALTERADO', 'USUARIO', 'Situação do usuário alterada'],
  ['AUTENTICACAO', 'SEGURANCA', 'Autenticação'], ['ALTERACAO_SENHA', 'SEGURANCA', 'Senha alterada'], ['REQUISICAO_RECUSADA', 'SEGURANCA', 'Requisição recusada'],
  ['ACESSO_NEGADO', 'SEGURANCA', 'Acesso negado'], ['SESSAO_REVOGADA', 'SEGURANCA', 'Sessão revogada'],
  ['HOTEL_CADASTRADO', 'HOTEL', 'Hotel cadastrado'], ['HOTEL_ALTERADO', 'HOTEL', 'Hotel atualizado'], ['HOTEL_DESATIVADO', 'HOTEL', 'Hotel desativado'],
  ['QUARTO_CADASTRADO', 'QUARTO', 'Quarto cadastrado'], ['QUARTO_ALTERADO', 'QUARTO', 'Quarto atualizado'], ['QUARTO_DESATIVADO', 'QUARTO', 'Quarto desativado'],
  ['GUIA_CADASTRADO', 'GUIA', 'Guia cadastrado'], ['GUIA_ALTERADO', 'GUIA', 'Guia atualizado'], ['GUIA_DESATIVADO', 'GUIA', 'Guia desativado'],
  ['GUIA_APROVACAO', 'GUIA', 'Guia aprovado'], ['GUIA_REPROVACAO', 'GUIA', 'Guia reprovado'],
  ['VINCULO_GESTOR', 'GESTOR', 'Gestor vinculado'], ['DESVINCULO_GESTOR', 'GESTOR', 'Gestor desvinculado'],
  ['RESERVA_RASCUNHO_CRIADO', 'RESERVA', 'Rascunho de reserva criado'], ['RESERVA_ALTERADA', 'RESERVA', 'Reserva atualizada'], ['RESERVA_CANCELADA', 'RESERVA', 'Reserva cancelada'],
  ['PAGAMENTO_PRELIMINAR_CRIADO', 'PAGAMENTO', 'Pagamento preliminar registrado'], ['OCORRENCIA_CRIADA', 'OCORRENCIA', 'Ocorrência registrada'], ['OCORRENCIA_ANALISADA', 'OCORRENCIA', 'Ocorrência analisada'],
  ['REDE_CRIADO', 'REDE', 'Rede cadastrada'], ['REDE_ALTERADO', 'REDE', 'Rede atualizada'], ['REDE_ENCERRADO', 'REDE', 'Rede encerrada'],
  ['ATENDIMENTO_CRIADO', 'ATENDIMENTO', 'Atendimento iniciado'], ['ATENDIMENTO_ALTERADO', 'ATENDIMENTO', 'Atendimento atualizado'], ['ATENDIMENTO_ENCERRADO', 'ATENDIMENTO', 'Atendimento encerrado'],
  ['MENSAGEM_CRIADO', 'MENSAGEM', 'Mensagem registrada'], ['MENSAGEM_ALTERADO', 'MENSAGEM', 'Mensagem atualizada'], ['MENSAGEM_ENCERRADO', 'MENSAGEM', 'Mensagem encerrada'],
  ['PENALIDADE_CRIADO', 'PENALIDADE', 'Penalidade registrada'], ['PENALIDADE_ALTERADO', 'PENALIDADE', 'Penalidade atualizada'], ['PENALIDADE_ENCERRADO', 'PENALIDADE', 'Penalidade encerrada'],
  ['RESERVA_CONFIRMADA', 'RESERVA', 'Reserva confirmada'], ['PAGAMENTO_STATUS_ATUALIZADO', 'PAGAMENTO', 'Situação do pagamento atualizada'], ['PAGAMENTO_ESTORNO', 'PAGAMENTO', 'Estorno de pagamento registrado'],
];
export const eventLabel = (event: string) => auditEvents.find(([name]) => name === event)?.[2] || 'Evento histórico sem classificação';
export const resultLabel = (result: AuditResult | null) => result ? { SUCESSO: 'Sucesso', FALHA: 'Falha', NEGADO: 'Negado' }[result] : 'Não informado';
export const canReadAudit = (profile?: string) => profile === 'ADMIN' || profile === 'GESTOR_HOSPEDAGEM';
export const availableDomains = (profile?: string) => (Object.keys(auditDomains) as AuditDomain[]).filter(domain => profile === 'ADMIN' || ['HOTEL', 'QUARTO', 'GESTOR'].includes(domain));
export const actorLabel = (actor: AuditEvent['actor']) => actor.id ? `${({ ADMIN: 'Administrador', GESTOR_HOSPEDAGEM: 'Gestor', CLIENTE: 'Cliente', GUIA: 'Guia', OPERADOR_SAC: 'Atendente' } as Record<string, string>)[actor.profile || ''] || 'Usuário'} #${actor.id}` : 'Não identificado';
export function auditDate(value: string | null, utc: boolean) {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Data não informada';
  return new Intl.DateTimeFormat('pt-BR', { timeZone: utc ? 'UTC' : 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'medium' }).format(new Date(value));
}
export function defaultAuditPeriod() {
  const to = new Date(), from = new Date(to.getTime() - 7 * 86400000);
  return { from: from.toISOString().slice(0, 16), to: to.toISOString().slice(0, 16) };
}
export const safeEntityPath = (path: string | null) => path && /^\/app\/(hotel\/[1-9]\d*(\/room\/[1-9]\d*)?|guide\/[1-9]\d*)$/.test(path) ? path : null;
export function auditValue(value: unknown) {
  if (value === null || value === undefined) return 'Não informado';
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não';
  if (typeof value === 'number' && Number.isFinite(value)) return value.toLocaleString('pt-BR');
  if (typeof value === 'string' && value.length <= 80) return value;
  return 'Conteúdo omitido';
}
