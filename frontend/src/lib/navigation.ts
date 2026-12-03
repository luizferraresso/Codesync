import {parseSearch,searchError,searchToParams} from './search.ts';
// Destinos internos conhecidos; nunca aceitar protocolo, host ou caminho arbitrário.
export function loginDestination(value:unknown) {
  if(typeof value==='string'&&value.startsWith('/app/booking?')&&value.length<=2048){
    const params=new URLSearchParams(value.slice('/app/booking?'.length)),allowed=['quarto','checkin','checkout','hospedes'];
    if([...params.keys()].every(key=>allowed.includes(key)&&params.getAll(key).length===1)&&/^[1-9]\d{0,19}$/.test(params.get('quarto')||'')){
      const criteria=parseSearch(params);
      if(!searchError(criteria))return `/app/booking?quarto=${params.get('quarto')}${searchToParams(criteria).size?`&${searchToParams(criteria)}`:''}`;
    }
    return '/app/home';
  }
  if(typeof value==='string'&&value.startsWith('/app/home?')&&value.length<=2048){
    const params=new URLSearchParams(value.slice('/app/home?'.length)),allowed=['cidade','uf','bairro','checkin','checkout','hospedes'];
    if([...params.keys()].every(key=>allowed.includes(key)&&params.getAll(key).length===1)){
      const criteria=parseSearch(params);if(!searchError(criteria))return `/app/home?${searchToParams(criteria)}`;
    }
    return '/app/home';
  }
  if(typeof value!=='string')return '/app/home';
  const patterns=[/^\/app\/(home|explore|search|favorites|guides|profile|edit-profile|security|reservations|booking)$/,/^\/app\/payment-status\?reserva=[1-9]\d{0,19}$/,/^\/app\/booking\?quarto=[1-9]\d{0,19}$/,/^\/app\/(hotel|guide)\/[1-9]\d*(?:\/rooms|\/room\/[1-9]\d*)?$/,/^\/app\/admin\/(logs(?:\/legacy)?|cadastros(?:\/(HOTEL|GUIA)\/[1-9]\d*)?)$/,/^\/guia(?:\/(resumo|cadastro|fotos|situacao))?$/,/^\/hotel(?:\/cadastrar|\/solicitacoes\/[1-9]\d*|\/gerenciar\/[1-9]\d*)?$/];
  patterns.push(/^\/app\/(cases|admin\/workflows)$/,/^\/app\/refunds\/[1-9]\d{0,19}$/);
  return patterns.some(pattern=>pattern.test(value))?value:'/app/home';
}
