'use strict';
const normalizar = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const conhecimento = {
  CANCELAMENTO: 'Em Meu perfil > Minhas reservas, você pode cancelar um rascunho pendente sem pagamento. Cancelamento de reservas confirmadas ou com pagamento ainda não está disponível nesta versão.',
  REEMBOLSO: 'O aplicativo ainda não processa estornos ou reembolsos. Não há prazo de reembolso confirmado nesta versão. Não envie dados bancários pelo chat.',
  PAGAMENTO: 'O sistema prevê Pix, boleto, cartão de crédito e débito, mas o pagamento de reservas ainda não está disponível no aplicativo. Nenhuma cobrança é realizada nesta etapa.',
  ATENDIMENTO: 'Você está no SAC automático do HospedJá. Ainda não há encaminhamento humano nem canal oficial de suporte confirmado nesta versão. Não compartilhe senhas ou dados de cartão.',
  RESERVA: 'Use a área de reservas do aplicativo para salvar suas datas e hóspedes como rascunho. Nesta versão, a confirmação de hospedagem e o pagamento ainda não estão disponíveis. O SAC não realiza reservas.',
};
function assuntoDe(mensagem) {
  const t = normalizar(mensagem);
  if (/reembolso|estorno|devolu/.test(t)) return 'REEMBOLSO';
  if (/cancel|desist/.test(t)) return 'CANCELAMENTO';
  if (/pagament|pagar|pix|cartao|boleto|cobranca/.test(t)) return 'PAGAMENTO';
  if (/suporte|atendente|humano|contato|sac|ajuda/.test(t)) return 'ATENDIMENTO';
  if (/hotel|hoteis|pousada|hospedag|resort|hostel|barat|econom|preco|diaria|classifica|estrela|comodidade|melhor|valor/.test(t)) return 'HOSPEDAGENS';
  if (/reserv/.test(t)) return 'RESERVA';
  return 'OUTROS';
}
function responderFAQ(mensagem, historico = [], hoteis = []) {
  const t = normalizar(mensagem);
  let assunto = assuntoDe(mensagem);
  const anterior = [...historico].reverse().find(m => m.remetente === 'CLIENTE');
  if (assunto === 'OUTROS' && anterior && /^(e\b|qual|quais|quanto|como|essa|esse|ela|ele)/.test(t)) assunto = assuntoDe(anterior.conteudo);
  if (conhecimento[assunto]) return { resposta: conhecimento[assunto], assunto, modo:'faq' };
  if (assunto === 'HOSPEDAGENS') {
    let lista = [...hoteis];
    const nomes = lista.filter(h => t.includes(normalizar(h.nome)));
    const cidades = lista.filter(h => h.cidade && t.includes(normalizar(h.cidade)));
    if (nomes.length) lista = nomes;
    else if (cidades.length) lista = cidades;
    else if (/\bpousadas?\b/.test(t)) lista = lista.filter(h => h.categoria === 'POUSADA');
    else if (/\bresorts?\b/.test(t)) lista = lista.filter(h => h.categoria === 'RESORT');
    else if (/\bhostels?\b/.test(t)) lista = lista.filter(h => h.categoria === 'HOSTEL');
    const porPreco = /barat|econom|preco|diaria|valor|quanto/.test(t);
    lista.sort((a,b) => porPreco ? (a.diaria_minima == null ? Infinity : Number(a.diaria_minima)) - (b.diaria_minima == null ? Infinity : Number(b.diaria_minima)) : (Number(b.classificacao)||0)-(Number(a.classificacao)||0));
    const moeda = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
    const linhas = lista.slice(0,5).map(h => `${h.nome}${h.cidade ? ` (${h.cidade}/${h.estado})` : ''}: ${h.classificacao == null ? 'classificação não informada' : `classificação ${h.classificacao}/5`}; ${h.diaria_minima == null ? 'diária não informada' : `diária de referência a partir de ${moeda.format(Number(h.diaria_minima))}`}.`);
    return { assunto, modo:'faq', resposta: linhas.length ? `Opções cadastradas${porPreco ? ' por menor diária de referência' : ' por classificação'}:\n${linhas.join('\n')}\nConsulte os detalhes no aplicativo. Preços de referência não garantem disponibilidade. Para uma cidade específica, informe o destino.` : 'Não encontrei opções cadastradas para essa categoria. Consulte a busca do aplicativo.' };
  }
  return { assunto, modo:'faq', resposta:'Sou o SAC do HospedJá. Posso esclarecer dúvidas sobre hospedagens, preços, pagamentos, cancelamentos e suporte. Qual é sua dúvida?' };
}
module.exports = { responderFAQ, assuntoDe, conhecimento };
