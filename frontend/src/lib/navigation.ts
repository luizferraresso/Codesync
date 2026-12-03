// Destinos internos conhecidos; nunca aceitar protocolo, host ou caminho arbitrário.
export function loginDestination(value:unknown) {
  if(typeof value!=='string')return '/app/home';
  const patterns=[/^\/app\/(home|explore|search|favorites|guides|profile|edit-profile|security|reservations|booking)$/,/^\/app\/payment-status\?reserva=[1-9]\d{0,19}$/,/^\/app\/booking\?quarto=[1-9]\d{0,19}$/,/^\/app\/(hotel|guide)\/[1-9]\d*(?:\/rooms|\/room\/[1-9]\d*)?$/,/^\/app\/admin\/(logs(?:\/legacy)?|cadastros(?:\/(HOTEL|GUIA)\/[1-9]\d*)?)$/,/^\/guia(?:\/(resumo|cadastro|fotos|situacao))?$/,/^\/hotel(?:\/cadastrar|\/solicitacoes\/[1-9]\d*|\/gerenciar\/[1-9]\d*)?$/];
  patterns.push(/^\/app\/(cases|admin\/workflows)$/,/^\/app\/refunds\/[1-9]\d{0,19}$/);
  return patterns.some(pattern=>pattern.test(value))?value:'/app/home';
}
