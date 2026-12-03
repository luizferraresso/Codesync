'use strict';
const normalizar = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const conhecimento = {
  CANCELAMENTO: 'Em Minhas reservas, você pode cancelar uma reserva pendente sem pagamento em andamento ou aprovado. Reservas confirmadas ou com pagamento em andamento não podem ser canceladas por esse fluxo. O SAC não realiza cancelamentos.',
  REEMBOLSO: 'No detalhe da reserva, use Solicitar ou acompanhar estorno para pedir a análise de uma devolução total ao cliente. Um ADMIN humano autoriza antes da execução. Hospedagem e passeio têm pagamentos separados; o serviço só é cancelado após confirmação do provedor. Resultado em conferência exige conciliação administrativa. O SAC não decide nem executa estornos ou penalidades. Não há prazo bancário garantido e não envie dados bancários pelo chat.',
  PAGAMENTO: 'O pagamento de reservas ainda não está disponível nesta configuração do aplicativo. Nenhuma cobrança é realizada nesta etapa. Quando habilitado, o checkout é realizado pelo Mercado Pago.',
  ATENDIMENTO: 'Você está no SAC automático do HospedJá. Ainda não há encaminhamento humano nem canal oficial de suporte confirmado nesta versão. Não compartilhe senhas ou dados de cartão.',
  RESERVA: 'Escolha uma hospedagem e um quarto, informe as datas e hóspedes e salve a reserva em Minhas reservas. Nesta configuração, o pagamento está desativado. O SAC não realiza reservas.',
  GUIA: 'Para contratar um guia, abra a aba Guias, escolha um guia e use Solicitar passeio: informe a data, quantas pessoas vão e, se quiser, o horário e uma mensagem. O guia é independente da hospedagem: você pode contratá-lo com ou sem uma reserva de hotel (em Minhas reservas, a reserva do hotel tem o atalho Contratar guia para esta estadia). O passeio aparece em Minhas reservas aguardando o aceite do guia; depois do aceite, você paga o passeio separadamente pelo Mercado Pago. Cada guia atende um passeio por dia. O SAC não contrata guias.',
};
function conhecimentoParaAmbiente(pagamentosHabilitados = process.env.PAYMENTS_ENABLED === 'true') {
  if (!pagamentosHabilitados) return conhecimento;
  return { ...conhecimento,
    PAGAMENTO: 'Em Minhas reservas, selecione uma reserva com quarto e use Pagar com Mercado Pago. O checkout desta versão é em ambiente de teste; os meios disponíveis são apresentados pelo provedor. O HospedJá não recebe dados de cartão. Volte ao aplicativo para verificar o pagamento. O SAC não realiza cobranças.',
    RESERVA: 'Escolha uma hospedagem e um quarto, informe as datas e hóspedes e salve a reserva. Em Minhas reservas, use o checkout de teste do Mercado Pago quando disponível. A confirmação depende da aprovação verificada pelo servidor. O SAC não realiza reservas nem pagamentos.'
  };
}
function assuntoDe(mensagem) {
  const t = normalizar(mensagem);
  if (/reembolso|estorno|devolu/.test(t)) return 'REEMBOLSO';
  if (/cancel|desist/.test(t)) return 'CANCELAMENTO';
  if (/guias?|passeio|contratar|contratacao/.test(t)) return 'GUIA';
  if (/pagament|pagar|pix|cartao|boleto|cobranca/.test(t)) return 'PAGAMENTO';
  if (/suporte|atendente|humano|contato|sac|ajuda/.test(t)) return 'ATENDIMENTO';
  if (/hotel|hoteis|pousada|hospedag|resort|hostel|barat|econom|preco|diaria|classifica|estrela|comodidade|melhor|valor/.test(t)) return 'HOSPEDAGENS';
  if (/reserv/.test(t)) return 'RESERVA';
  return 'OUTROS';
}
function responderFAQ(mensagem, historico = [], hoteis = [], politicas = conhecimentoParaAmbiente()) {
  const t = normalizar(mensagem);
  let assunto = assuntoDe(mensagem);
  const anterior = [...historico].reverse().find(m => m.remetente === 'CLIENTE');
  if (assunto === 'OUTROS' && anterior && /^(e\b|qual|quais|quanto|como|essa|esse|ela|ele)/.test(t)) assunto = assuntoDe(anterior.conteudo);
  if (politicas[assunto]) return { resposta: politicas[assunto], assunto, modo:'faq' };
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
module.exports = { responderFAQ, assuntoDe, conhecimento, conhecimentoParaAmbiente };
