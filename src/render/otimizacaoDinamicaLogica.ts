/**
 * Constantes de alcance de chunks e regras de distância de renderização
 * para arbustos, coletáveis e frutos (metade da distância dos chunks).
 */

export const RAIO_CHUNKS_MIN = 4;
export const RAIO_CHUNKS_MAX = 25;
export const RAIO_CHUNKS_PADRAO = 10;

export const RAIO_PRE_MODELO_MIN = 2;
export const RAIO_PRE_MODELO_MAX = 25;
export const RAIO_PRE_MODELO_PADRAO = 6;

export function limitarRaioChunks(raio: number): number {
  if (!Number.isFinite(raio)) return RAIO_CHUNKS_PADRAO;
  return Math.max(RAIO_CHUNKS_MIN, Math.min(RAIO_CHUNKS_MAX, Math.round(raio)));
}

export function limitarRaioPreModeloChunks(raio: number): number {
  if (!Number.isFinite(raio)) return RAIO_PRE_MODELO_PADRAO;
  return Math.max(RAIO_PRE_MODELO_MIN, Math.min(RAIO_PRE_MODELO_MAX, Math.round(raio)));
}

/**
 * Distância de renderização de arbustos, coletáveis e frutos:
 * exatamente metade da distância de renderização dos chunks (desativada em voo).
 */
export function calcularRaioPequenosEColetaveisChunks(
  raioRenderChunks: number,
  modoVoo = false,
): number {
  if (modoVoo) return 0;
  if (!Number.isFinite(raioRenderChunks) || raioRenderChunks <= 0) return 0;
  return Math.max(1.5, raioRenderChunks * 0.5);
}
