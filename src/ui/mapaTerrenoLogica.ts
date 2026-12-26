/**
 * Lógica compartilhada de cores do mapa (minimapa e mapa expandido).
 * O mapa expandido desenha o terreno real por chunks usando o mesmo resolvedor
 * de chunks (`preencherChunkMinimapRgba`) que o minimapa, em coordenadas globais de mundo.
 */

import { LISTA_BIOMAS } from '../dados/biomas';
import { amostrarBiomaRealMacro } from '../gen/geracao';
import type { ContextoGeracaoMundo } from '../gen/mundo/alturaChunk';
import { avaliarCampoRio } from '../gen/mundo/campoRios';
import { lerp } from '../gen/ruido';
import { TAMANHO_CELULA_NEVOA } from '../jogo/sobrevivenciaLogica';
import {
  MUNDO_MAX_X,
  MUNDO_MAX_Z,
  MUNDO_MIN_X,
  MUNDO_MIN_Z,
  TAMANHO_CHUNK,
  type ParametrosGeracao,
} from '../tipos';

export const OVERVIEW_MUNDO_LADO = 512;
const OVERVIEW_BASE_LADO = 128;

function hexParaRgb(hex: string): [number, number, number] {
  const limpo = hex.startsWith('#') ? hex.slice(1) : hex;
  const n = Number.parseInt(limpo, 16);
  if (!Number.isFinite(n)) return [90, 127, 76];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const TABELA_RGB_BIOMAS = (() => {
  const out = new Uint8Array(LISTA_BIOMAS.length * 3);
  for (let i = 0; i < LISTA_BIOMAS.length; i++) {
    const [r, g, b] = hexParaRgb(LISTA_BIOMAS[i].corMapa);
    out[i * 3] = r;
    out[i * 3 + 1] = g;
    out[i * 3 + 2] = b;
  }
  return out;
})();

export interface EstadoOverviewMundo {
  seedKeyBase: string;
  seedKey: string;
  rgba: Uint8ClampedArray;
  lado: number;
  minX: number;
  minZ: number;
  larguraMundo: number;
  alturaMundo: number;
  proximaLinha: number;
  versao: number;
  completo: boolean;
}

function amostrarPixelOverviewMundo(
  wx: number,
  wz: number,
  ctxH: ContextoGeracaoMundo,
  params: ParametrosGeracao,
): [number, number, number] {
  const am = amostrarBiomaRealMacro(wx, wz, ctxH, params);
  let r = 90;
  let g = 127;
  let b = 76;
  let fatorAlto = 0.92;

  if (!am.ehTerra) {
    if (am.alturaBlocos > -1.25) {
      r = 38;
      g = 109;
      b = 147;
    } else {
      r = 23;
      g = 72;
      b = 102;
    }
  } else {
    fatorAlto = lerp(0.84, 1.08, Math.min(1, am.alturaBlocos / 70));
    const ehPraia = am.mascara < 0.14 && am.alturaBlocos <= 2.4 && am.biomaDom !== 5;
    if (ehPraia) {
      r = 220;
      g = 201;
      b = 148;
    } else if (am.alturaBlocos >= 56) {
      r = 216;
      g = 226;
      b = 235;
    } else if (am.alturaBlocos >= 32) {
      r = 109;
      g = 106;
      b = 124;
    } else {
      const idxB = am.biomaDom * 3;
      if (idxB >= 0 && idxB + 2 < TABELA_RGB_BIOMAS.length) {
        r = TABELA_RGB_BIOMAS[idxB];
        g = TABELA_RGB_BIOMAS[idxB + 1];
        b = TABELA_RGB_BIOMAS[idxB + 2];
      }
    }
    if (params.numRios > 0 && am.alturaBlocos < 38) {
      const rio = avaliarCampoRio(
        ctxH.ctxCampoRios,
        wx,
        wz,
        am.alturaBlocos,
        am.margemCosta,
        am.biomaDom,
        params.numRios,
      );
      if (rio.ehRioPrincipal || rio.influenciaCanal > 0.08) {
        r = 44;
        g = 120;
        b = 188;
        fatorAlto = 1.0;
      } else if (rio.influenciaMargem > 0.55) {
        r = Math.round(r * 0.48 + 59 * 0.52);
        g = Math.round(g * 0.48 + 133 * 0.52);
        b = Math.round(b * 0.48 + 191 * 0.52);
        fatorAlto = 0.96;
      }
    }
  }

  return [
    Math.max(0, Math.min(255, Math.round(r * fatorAlto))),
    Math.max(0, Math.min(255, Math.round(g * fatorAlto))),
    Math.max(0, Math.min(255, Math.round(b * fatorAlto))),
  ];
}

/**
 * Gera e refina progressivamente o overview 512×512 do mapa mundi:
 * - Na criação, preenche rapidamente uma base 128×128 (~50 ms) para abertura imediata sem travar.
 * - Em chamadas subsequentes (`maxLinhas`), refina faixas reais de 512×512 até completar.
 */
export function avancarOverviewMundoRgba(
  atual: EstadoOverviewMundo | null,
  seedKeyBase: string,
  ctxH: ContextoGeracaoMundo,
  params: ParametrosGeracao,
  maxLinhas = 32,
): EstadoOverviewMundo {
  const lado = OVERVIEW_MUNDO_LADO;
  const minX = MUNDO_MIN_X;
  const minZ = MUNDO_MIN_Z;
  const larguraMundo = MUNDO_MAX_X - MUNDO_MIN_X;
  const alturaMundo = MUNDO_MAX_Z - MUNDO_MIN_Z;

  if (!atual || atual.seedKeyBase !== seedKeyBase) {
    const rgba = new Uint8ClampedArray(lado * lado * 4);
    const escala = lado / OVERVIEW_BASE_LADO;
    for (let bz = 0; bz < OVERVIEW_BASE_LADO; bz++) {
      const wz = minZ + ((bz + 0.5) / OVERVIEW_BASE_LADO) * alturaMundo;
      for (let bx = 0; bx < OVERVIEW_BASE_LADO; bx++) {
        const wx = minX + ((bx + 0.5) / OVERVIEW_BASE_LADO) * larguraMundo;
        const [cr, cg, cb] = amostrarPixelOverviewMundo(wx, wz, ctxH, params);
        const pz0 = bz * escala;
        const px0 = bx * escala;
        for (let dz = 0; dz < escala; dz++) {
          const row = (pz0 + dz) * lado;
          for (let dx = 0; dx < escala; dx++) {
            const o4 = (row + px0 + dx) * 4;
            rgba[o4] = cr;
            rgba[o4 + 1] = cg;
            rgba[o4 + 2] = cb;
            rgba[o4 + 3] = 255;
          }
        }
      }
    }
    return {
      seedKeyBase,
      seedKey: `${seedKeyBase}#v1`,
      rgba,
      lado,
      minX,
      minZ,
      larguraMundo,
      alturaMundo,
      proximaLinha: 0,
      versao: 1,
      completo: false,
    };
  }

  if (atual.completo) return atual;

  const fimLinha = Math.min(lado, atual.proximaLinha + Math.max(1, maxLinhas));
  const rgba = atual.rgba;
  for (let pz = atual.proximaLinha; pz < fimLinha; pz++) {
    const wz = minZ + ((pz + 0.5) / lado) * alturaMundo;
    for (let px = 0; px < lado; px++) {
      const wx = minX + ((px + 0.5) / lado) * larguraMundo;
      const [cr, cg, cb] = amostrarPixelOverviewMundo(wx, wz, ctxH, params);
      const o4 = (pz * lado + px) * 4;
      rgba[o4] = cr;
      rgba[o4 + 1] = cg;
      rgba[o4 + 2] = cb;
      rgba[o4 + 3] = 255;
    }
  }

  atual.proximaLinha = fimLinha;
  atual.versao++;
  atual.completo = fimLinha >= lado;
  atual.seedKey = `${seedKeyBase}#v${atual.versao}${atual.completo ? 'ok' : ''}`;
  return atual;
}

export interface RetanguloChunkMapa {
  cx: number;
  cz: number;
}

/** Lista os chunks que intersectam a área visível do mapa expandido. */
export function chunksVisiveisMapa(
  centroX: number,
  centroZ: number,
  larguraPx: number,
  alturaPx: number,
  pxPorTile: number,
): RetanguloChunkMapa[] {
  const meioX = larguraPx / (2 * pxPorTile);
  const meioZ = alturaPx / (2 * pxPorTile);
  const cx0 = Math.floor((centroX - meioX) / TAMANHO_CHUNK);
  const cx1 = Math.floor((centroX + meioX) / TAMANHO_CHUNK);
  const cz0 = Math.floor((centroZ - meioZ) / TAMANHO_CHUNK);
  const cz1 = Math.floor((centroZ + meioZ) / TAMANHO_CHUNK);
  const out: RetanguloChunkMapa[] = [];
  for (let cz = cz0; cz <= cz1; cz++) {
    for (let cx = cx0; cx <= cx1; cx++) out.push({ cx, cz });
  }
  return out;
}

/** Células de névoa (4×4 tiles) contidas em um chunk 16×16. */
export function celulasNevoaDoChunk(cx: number, cz: number): string[] {
  const porChunk = TAMANHO_CHUNK / TAMANHO_CELULA_NEVOA;
  const out: string[] = [];
  for (let z = 0; z < porChunk; z++) {
    for (let x = 0; x < porChunk; x++) out.push(`${cx * porChunk + x},${cz * porChunk + z}`);
  }
  return out;
}

/** Conta cores distintas (RGB) em um buffer RGBA, ignorando pixels transparentes. */
export function contarCoresDistintas(rgba: ArrayLike<number>): number {
  const cores = new Set<number>();
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] === 0) continue;
    cores.add((rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2]);
  }
  return cores.size;
}
