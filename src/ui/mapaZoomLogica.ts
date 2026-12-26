/**
 * Zoom da janela do mapa expandido.
 *
 * O rótulo vai de -40% a 40%:
 * - 40% = maior aproximação permitida (fator 0,4 ≈ 1,68 px por tile).
 * - 0% = afastamento regional (fator 0,08 ≈ 0,336 px por tile, 5× menor que 40%).
 * - -40% = mapa mundi inteiro visível na tela (fator 0,08/7 ≈ 0,048 px por tile -> 10.000 blocos = 480 px).
 */

export const ZOOM_MAPA_PCT_MIN = -40;
export const ZOOM_MAPA_PCT_MAX = 40;
/** Abre no maior nível de detalhe permitido (equivalente ao antigo mínimo de 40%). */
export const ZOOM_MAPA_PCT_PADRAO = 40;

/** Pixels por tile = PX_POR_TILE_BASE_MAPA × fator (mesma base usada antes). */
export const PX_POR_TILE_BASE_MAPA = 4.2;

/** Fator em 40%: antigo mínimo (0,4). */
export const FATOR_ZOOM_MAPA_EM_40 = 0.4;
/** Fator em 0%: 5× mais afastado que em 40%. */
export const FATOR_ZOOM_MAPA_EM_0 = FATOR_ZOOM_MAPA_EM_40 / 5;
/** Fator em -40%: exibe todo o mundo de 10.000×10.000 blocos confortavelmente na janela. */
export const FATOR_ZOOM_MAPA_EM_MENOS_40 = FATOR_ZOOM_MAPA_EM_0 / 7;

export const PASSO_ZOOM_MAPA_BOTAO = 4;
export const PASSO_ZOOM_MAPA_RODA = 2;

/** Limita a porcentagem ao intervalo [-40, 40]; valores inválidos voltam ao padrão. */
export function limitarZoomMapaPct(pct: number): number {
  if (!Number.isFinite(pct)) return ZOOM_MAPA_PCT_PADRAO;
  return Math.min(ZOOM_MAPA_PCT_MAX, Math.max(ZOOM_MAPA_PCT_MIN, pct));
}

/** Converte a porcentagem exibida (-40..40) no fator de escala interno (> 0). */
export function fatorZoomMapa(pct: number): number {
  const p = limitarZoomMapaPct(pct);
  if (p >= 0) {
    const t = p / ZOOM_MAPA_PCT_MAX;
    return FATOR_ZOOM_MAPA_EM_0 * Math.pow(FATOR_ZOOM_MAPA_EM_40 / FATOR_ZOOM_MAPA_EM_0, t);
  }
  const tNeg = -p / Math.abs(ZOOM_MAPA_PCT_MIN);
  return FATOR_ZOOM_MAPA_EM_0 * Math.pow(FATOR_ZOOM_MAPA_EM_MENOS_40 / FATOR_ZOOM_MAPA_EM_0, tNeg);
}

/** Pixels por tile do mundo no mapa expandido para a porcentagem dada. */
export function pxPorTileMapa(pct: number): number {
  return PX_POR_TILE_BASE_MAPA * fatorZoomMapa(pct);
}

/** Avança (+) ou recua (−) o zoom em `passo` pontos percentuais, mantendo [-40, 40]. */
export function passoZoomMapa(pct: number, direcao: 1 | -1, passo: number): number {
  return limitarZoomMapaPct(Math.round((limitarZoomMapaPct(pct) + direcao * passo) * 100) / 100);
}

/** Rótulo exibido, ex.: "-40%", "0%", "40%". */
export function rotuloZoomMapa(pct: number): string {
  return `${Math.round(limitarZoomMapaPct(pct))}%`;
}
