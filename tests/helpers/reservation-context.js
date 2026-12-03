const data = () => ({
  reservation: { checkin:'2099-01-10',checkout:'2099-01-12',quantidade_hospedes:2,valor_total:'200.00',taxas:'0.00' },
  items: [{ id_item_reserva:'1',id_tipo_quarto:'2',id_hotel:'3',hotel:'Pousada Histórica',quarto:'Quarto duplo',hotel_versao:1,quarto_versao:2,
    quantidade:1,valor_diaria:'100.00',valor_total:'200.00',rua:'Rua Comercial',numero:'10',complemento:null,bairro:'Centro',cidade:'Manaus',estado:'AM',cep:'69000000',checkin_inicio:'14:00:00',checkout_fim:'12:00:00' }], tours:[]
});
module.exports = { data };
