// Atalhos de outras telas (ex.: Perfil) abrem o mesmo chatbot flutuante, sem rota nem estado global.
export const OPEN_SAC_EVENT = 'hospedja:abrir-sac';

export function openSac(): void {
  window.dispatchEvent(new Event(OPEN_SAC_EVENT));
}
