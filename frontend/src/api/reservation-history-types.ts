export type Place = { bairro: string | null; cidade: string | null; uf: string | null };
export interface ReservationContext {
  reservationId: string; source: 'HISTORICO' | 'CADASTRO_ATUAL'; version: number | null; capturedAt: string | null;
  data: {
    schemaVersion: 1; tipo: 'HOSPEDAGEM' | 'PASSEIO' | 'RASCUNHO'; checkin: string; checkout: string; hospedes: number; valor: string; taxas: string;
    itens: { id: string; quartoId: string; hotelId: string; hotel: string; quarto: string; hotelVersao: number; quartoVersao: number;
      quantidade: number; diaria: string; valor: string; localizacao: Place;
      endereco: (Place & { rua: string | null; numero: string | null; complemento: string | null; cep: string | null }) | null;
      entrada: string | null; saida: string | null; fuso: null }[];
    passeio: { id: string; guiaId: string; guia: string; guiaVersao: number; data: string; inicio: string | null; fim: string | null; local: null; fuso: null } | null;
  };
}
export interface ReservationHistory {
  reservationId: string; context: ReservationContext | null; incomplete: boolean; nextCursor: string | null;
  items: { id: string; source: string; status: string; execution: string | null; label: string; occurredAt: string; actor: string; value: string | null; simulation: boolean }[];
}
