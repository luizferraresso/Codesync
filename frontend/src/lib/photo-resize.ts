// Prepara a foto no próprio aparelho antes do envio: câmeras de celular passam de 16 MP,
// limite do servidor. O servidor reduz tudo para 1920 px, então 2560 px não perde qualidade.
export const MAX_UPLOAD_PIXELS = 12_000_000;
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
// Acima disto, recomprime: o servidor reduz para 1920 px de qualquer jeito, e arquivo menor sobe rápido em rede lenta.
export const COMFORT_UPLOAD_BYTES = 2 * 1024 * 1024;
export const TARGET_LONG_SIDE = 2560;
const accepted = ['image/jpeg', 'image/png', 'image/webp'];

export function needsResize(width: number, height: number, bytes: number, type: string): boolean {
  return !accepted.includes(type) || bytes > COMFORT_UPLOAD_BYTES || width * height > MAX_UPLOAD_PIXELS;
}

/** Dimensões finais: lado maior até 2560 px e nunca acima de 12 MP, sem ampliar. */
export function targetSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, TARGET_LONG_SIDE / Math.max(width, height), Math.sqrt(MAX_UPLOAD_PIXELS / (width * height)));
  return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
}

export function resizedName(name: string): string {
  return (name.replace(/\.[^./\\]+$/, '') || 'foto') + '.jpg';
}

type Source = { image: CanvasImageSource; width: number; height: number; close: () => void };

// createImageBitmap é o caminho rápido; <img> tolera arquivos levemente fora do padrão que o navegador ainda exibe.
async function decode(file: File): Promise<Source> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return { image: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
  } catch {
    const url = URL.createObjectURL(file);
    const image = new Image();
    try {
      image.src = url;
      await image.decode();
      return { image, width: image.naturalWidth, height: image.naturalHeight, close: () => URL.revokeObjectURL(url) };
    } catch {
      URL.revokeObjectURL(url);
      throw new Error('Não foi possível abrir esta imagem. Use uma foto JPEG, PNG ou WebP.');
    }
  }
}

/** Devolve a própria foto quando já cabe nos limites; senão, uma cópia JPEG reduzida (sem EXIF). */
export async function preparePhoto(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) throw new Error('Escolha uma imagem JPEG, PNG ou WebP.');
  const source = await decode(file);
  try {
    if (!needsResize(source.width, source.height, file.size, file.type)) return file;
    const size = targetSize(source.width, source.height);
    const canvas = document.createElement('canvas');
    canvas.width = size.width; canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Não foi possível preparar a foto neste aparelho.');
    context.imageSmoothingQuality = 'high';
    context.fillStyle = '#ffffff'; // PNG com transparência vira JPEG com fundo branco
    context.fillRect(0, 0, size.width, size.height);
    context.drawImage(source.image, 0, 0, size.width, size.height);
    for (const quality of [0.9, 0.8, 0.7]) {
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= MAX_UPLOAD_BYTES) return new File([blob], resizedName(file.name), { type: 'image/jpeg', lastModified: Date.now() });
    }
    throw new Error('Não foi possível reduzir esta foto para 5 MiB. Escolha outra imagem.');
  } finally { source.close(); }
}
