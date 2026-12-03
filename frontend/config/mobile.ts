// Endereço público, sem credenciais. O modo web continua usando a mesma origem.
export const androidOrigin = 'https://localhost';
export const defaultAndroidApiBase = 'https://44.201.28.10/api/v1';
export function androidApiBase(override?: string): string {
  const url = new URL(override || defaultAndroidApiBase);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || !/^\/api\/v1\/?$/.test(url.pathname)) {
    throw new Error('O build Android exige uma API HTTPS remota terminada em /api/v1, sem credenciais ou parâmetros.');
  }
  return url.href.replace(/\/$/, '');
}
