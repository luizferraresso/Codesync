'use strict';
const { z } = require('zod');
const id = z.string().regex(/^[1-9]\d{0,19}$/);
const text = z.string().max(500);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const time = z.string().regex(/^\d{2}:\d{2}(?::\d{2})?$/).nullable();
const money = z.string().regex(/^\d{1,10}\.\d{2}$/);
const place = z.object({ bairro: text.nullable(), cidade: text.nullable(), uf: z.string().max(2).nullable() });
const address = place.extend({ rua: text.nullable(), numero: text.nullable(), complemento: text.nullable(), cep: text.nullable() });
const schema = z.object({
  schemaVersion: z.literal(1), tipo: z.enum(['HOSPEDAGEM', 'PASSEIO', 'RASCUNHO']),
  checkin: day, checkout: day, hospedes: z.number().int().positive(), valor: money, taxas: money,
  itens: z.array(z.object({
    id: id, quartoId: id, hotelId: id, hotel: text, quarto: text,
    hotelVersao: z.number().int().positive(), quartoVersao: z.number().int().positive(),
    quantidade: z.number().int().positive(), diaria: money, valor: money,
    localizacao: place, endereco: address.nullable(), entrada: time, saida: time,
    fuso: z.null()
  })).max(100),
  passeio: z.object({ id: id, guiaId: id, guia: text, guiaVersao: z.number().int().positive(),
    data: day, inicio: time, fim: time, local: z.null(), fuso: z.null() }).nullable()
});
module.exports = { schema, id };
