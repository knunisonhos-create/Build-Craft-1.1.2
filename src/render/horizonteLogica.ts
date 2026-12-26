/**
 * Lógica pura da malha pré-renderizada de horizonte:
 * - Cor exata do bioma representado (sem tint/override fixo verde)
 * - Triangulação por quad com corte limpo pelas arestas quando dois biomas se encontram
 */

import { LISTA_BIOMAS } from '../dados/biomas';
import { TILES } from '../dados/tiles';
import { hexParaRgb, rgbParaHex } from '../gen/ruido';

export const COR_HORIZONTE_MAR = '#1f5a7a';

/** Cota vertical do plano de fundo contínuo por baixo do terreno e dos chunks (abaixo do fundo oceânico -3.80). */
export const PLANO_FUNDO_Y = -4.2;

/** Cor média ponderada exata dos tiles pertencentes a cada bioma do catálogo. */
export const CORES_MEDIA_TILES_BIOMA: readonly string[] = LISTA_BIOMAS.map((b) => {
  let somaR = 0;
  let somaG = 0;
  let somaB = 0;
  let somaPeso = 0;
  for (let i = 0; i < b.tiles.length; i++) {
    const regra = b.tiles[i];
    const defTile = TILES[regra.id];
    if (!defTile) continue;
    const [r, g, bl] = hexParaRgb(defTile.cor);
    const peso = regra.peso > 0 ? regra.peso : 1;
    somaR += r * peso;
    somaG += g * peso;
    somaB += bl * peso;
    somaPeso += peso;
  }
  if (somaPeso <= 0) return b.corMapa;
  return rgbParaHex(
    Math.round(somaR / somaPeso),
    Math.round(somaG / somaPeso),
    Math.round(somaB / somaPeso),
  );
});

export interface VerticeHorizonte {
  x: number;
  y: number;
  z: number;
  ehTerra: boolean;
  bioma: number;
}

export interface TrianguloHorizonte {
  v0: VerticeHorizonte;
  v1: VerticeHorizonte;
  v2: VerticeHorizonte;
  ehTerra: boolean;
  bioma: number;
}

/** Chave única de região para comparação de arestas (-1 representa oceano). */
export function chaveRegiaoHorizonte(ehTerra: boolean, bioma: number): number {
  return ehTerra ? bioma : -1;
}

/** Retorna a cor hexadecimal exata do bioma (ou do mar quando água oceânica). */
export function corExataHorizontePorAmostra(ehTerra: boolean, bioma: number): string {
  if (!ehTerra) return COR_HORIZONTE_MAR;
  const def = LISTA_BIOMAS[bioma];
  return def ? def.corMapa : '#5a7f4c';
}

/** Retorna a cor média exata dos tiles do bioma para o plano de fundo inferior (ou cor do mar no oceano). */
export function corMediaTilesPorAmostra(ehTerra: boolean, bioma: number): string {
  if (!ehTerra) return COR_HORIZONTE_MAR;
  return CORES_MEDIA_TILES_BIOMA[bioma] ?? corExataHorizontePorAmostra(true, bioma);
}

/**
 * Indica se o quad 16×16 do horizonte já está coberto por uma malha real renderizada
 * (chunk de streaming ATIVO ou chunk da janela inicial visível). Chunks ainda em
 * carregamento permanecem cobertos pelo horizonte pré-renderizado sem abrir vão vazio.
 */
export function quadHorizonteCobertoPorChunk(
  quadCx: number,
  quadCz: number,
  camCx: number,
  camCz: number,
  raioRender: number,
  dentroExclusao: boolean,
  chunkStreamingAtivo: boolean,
): boolean {
  if (chunkStreamingAtivo) return true;
  if (dentroExclusao) {
    return Math.hypot(quadCx - camCx, quadCz - camCz) <= Math.max(raioRender + 1.5, 12.5);
  }
  return false;
}

function escolherRegiaoTriangulo(
  a: VerticeHorizonte,
  b: VerticeHorizonte,
  c: VerticeHorizonte,
  amostrarCentro?: (wx: number, wz: number) => { ehTerra: boolean; biomaDom: number },
): { ehTerra: boolean; bioma: number } {
  const ka = chaveRegiaoHorizonte(a.ehTerra, a.bioma);
  const kb = chaveRegiaoHorizonte(b.ehTerra, b.bioma);
  const kc = chaveRegiaoHorizonte(c.ehTerra, c.bioma);

  if (ka === kb && kb === kc) {
    return { ehTerra: a.ehTerra, bioma: a.bioma };
  }

  if (amostrarCentro) {
    const cx = (a.x + b.x + c.x) / 3;
    const cz = (a.z + b.z + c.z) / 3;
    const am = amostrarCentro(cx, cz);
    return { ehTerra: am.ehTerra, bioma: am.biomaDom };
  }

  if (ka === kb || ka === kc) return { ehTerra: a.ehTerra, bioma: a.bioma };
  if (kb === kc) return { ehTerra: b.ehTerra, bioma: b.bioma };
  return { ehTerra: a.ehTerra, bioma: a.bioma };
}

/**
 * Divide um quad (A=NW, B=NE, C=SW, D=SE) em 2 triângulos sem índice compartilhado,
 * escolhendo a diagonal que melhor acompanha a divisa entre dois biomas e atribuindo
 * cor plana exata do bioma em cada triângulo (corte limpo pelas edges).
 */
export function triangularQuadHorizonte(
  a: VerticeHorizonte,
  b: VerticeHorizonte,
  c: VerticeHorizonte,
  d: VerticeHorizonte,
  amostrarCentro?: (wx: number, wz: number) => { ehTerra: boolean; biomaDom: number },
): [TrianguloHorizonte, TrianguloHorizonte] {
  const ka = chaveRegiaoHorizonte(a.ehTerra, a.bioma);
  const kb = chaveRegiaoHorizonte(b.ehTerra, b.bioma);
  const kc = chaveRegiaoHorizonte(c.ehTerra, c.bioma);
  const kd = chaveRegiaoHorizonte(d.ehTerra, d.bioma);

  // Escolhe diagonal A-D quando A e D pertencem ao mesmo bioma e B/C diferem,
  // ou diagonal B-C quando B e C pertencem ao mesmo bioma (corte limpo pela aresta diagonal).
  const usarDiagonalAD =
    (ka === kd && kb !== kc) ||
    (ka === kd && kb === kc && ka !== kb && Math.abs(a.y - d.y) <= Math.abs(b.y - c.y));

  if (usarDiagonalAD) {
    const r0 = escolherRegiaoTriangulo(a, c, d, amostrarCentro);
    const r1 = escolherRegiaoTriangulo(a, d, b, amostrarCentro);
    return [
      { v0: a, v1: c, v2: d, ehTerra: r0.ehTerra, bioma: r0.bioma },
      { v0: a, v1: d, v2: b, ehTerra: r1.ehTerra, bioma: r1.bioma },
    ];
  }

  const r0 = escolherRegiaoTriangulo(a, c, b, amostrarCentro);
  const r1 = escolherRegiaoTriangulo(b, c, d, amostrarCentro);
  return [
    { v0: a, v1: c, v2: b, ehTerra: r0.ehTerra, bioma: r0.bioma },
    { v0: b, v1: c, v2: d, ehTerra: r1.ehTerra, bioma: r1.bioma },
  ];
}
