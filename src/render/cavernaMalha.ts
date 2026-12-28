/**
 * Construtor de geometria interna 3D de cavernas por chunk.
 *
 * Emite piso, teto abobadado, rampas e paredes internas rochosas diretamente nos buffers
 * compartilhados da malha de terreno do chunk (`matTerreno`), mantendo zero draw calls extras
 * e garantindo vedação estanque entre chunks vizinhos através da planta global 1:1.
 */

import { LISTA_TILES, obterUvCelula } from '../dados/tiles';
import {
  TINT_ROCHA_CAVERNA,
  chunkInterceptaCaverna,
  obterCelulaCaverna,
  type CelulaCaverna,
  type PlanoCavernasMundo,
} from '../gen/mundo/cavernas';
import { clamp, hash2D } from '../gen/ruido';
import { ALTURA_LAJE, TAMANHO_CHUNK } from '../tipos';
import type { AtributosTransicao } from './transicaoTerreno';

export interface BuffersMalhaCaverna {
  pos: number[];
  norm: number[];
  uv: number[];
  col: number[];
  idxArr: number[];
  attrTrans: AtributosTransicao;
  vCount: number;
  minY: number;
  maxY: number;
}

export interface ResultadoEmissaoCaverna {
  vCount: number;
  minY: number;
  maxY: number;
  triangulosEmitidos: number;
  celulasEmitidas: number;
}

interface CacheUvsCaverna {
  uvPiso: [number, number, number, number];
  uvParede: [number, number, number, number];
  uvTeto: [number, number, number, number];
}

let cacheUvsCaverna: CacheUvsCaverna | null = null;

function obterUvsCaverna(): CacheUvsCaverna {
  if (cacheUvsCaverna) return cacheUvsCaverna;
  const acharIndice = (id: string, fallback: number): number => {
    const idx = LISTA_TILES.findIndex((t) => t.id === id);
    return idx >= 0 ? idx : fallback;
  };
  const iPiso = acharIndice('rocha_escura', 0);
  const iParede = acharIndice('rocha_escura', iPiso);
  const iTeto = acharIndice('rocha_roxa_rachada', iParede);
  cacheUvsCaverna = {
    uvPiso: obterUvCelula(iPiso),
    uvParede: obterUvCelula(iParede),
    uvTeto: obterUvCelula(iTeto),
  };
  return cacheUvsCaverna;
}

/** Calcula as alturas compartilhadas (piso, teto) em um vértice inteiro `(vx, vz)` da grade. */
export function calcularCantoCaverna(
  plano: PlanoCavernasMundo,
  vx: number,
  vz: number,
  celFallback: CelulaCaverna,
): [number, number] {
  let somaPiso = 0;
  let somaTeto = 0;
  let contPiso = 0;
  let contTeto = 0;

  for (let dz = -1; dz <= 0; dz++) {
    for (let dx = -1; dx <= 0; dx++) {
      const nb = obterCelulaCaverna(plano, vx + dx, vz + dz);
      if (!nb || !nb.ehAndavel) continue;
      somaPiso += nb.pisoLajes * ALTURA_LAJE;
      contPiso++;
      if (nb.temTeto) {
        somaTeto += nb.tetoLajes * ALTURA_LAJE;
        contTeto++;
      }
    }
  }

  const pisoY = contPiso > 0 ? somaPiso / contPiso : celFallback.pisoLajes * ALTURA_LAJE;
  const tetoY = contTeto > 0 ? somaTeto / contTeto : celFallback.tetoLajes * ALTURA_LAJE;
  return [pisoY, tetoY];
}

/**
 * Emite os quads de piso, teto e paredes internas das células cobertas da caverna
 * pertencentes ao chunk `(cx, cz)` diretamente nos buffers do terreno.
 */
export function emitirGeometriaCavernaChunk(
  plano: PlanoCavernasMundo | null | undefined,
  cx: number,
  cz: number,
  seedNum: number,
  buf: BuffersMalhaCaverna,
): ResultadoEmissaoCaverna {
  let { vCount, minY, maxY } = buf;
  if (!chunkInterceptaCaverna(plano, cx, cz) || !plano?.cavernaPrincipal) {
    return { vCount, minY, maxY, triangulosEmitidos: 0, celulasEmitidas: 0 };
  }

  const { pos, norm, uv, col, idxArr, attrTrans } = buf;
  const { uvPiso, uvParede, uvTeto } = obterUvsCaverna();
  const [tr, tg, tb] = TINT_ROCHA_CAVERNA[plano.cavernaPrincipal.tipoCaverna];
  const origemX = cx * TAMANHO_CHUNK;
  const origemZ = cz * TAMANHO_CHUNK;
  let triangulosEmitidos = 0;
  let celulasEmitidas = 0;

  const emitirQuad = (
    p0x: number, p0y: number, p0z: number,
    p1x: number, p1y: number, p1z: number,
    p2x: number, p2y: number, p2z: number,
    p3x: number, p3y: number, p3z: number,
    nx: number, ny: number, nz: number,
    uvRect: [number, number, number, number],
    c0: [number, number, number],
    c1: [number, number, number],
    c2: [number, number, number],
    c3: [number, number, number],
    escalaV = 1,
  ) => {
    const [u0, v0, u1, v1] = uvRect;
    const vSpan = (v1 - v0) * clamp(escalaV, 0.25, 1.0);
    const vBot = v1 - vSpan;
    attrTrans.sincronizar(vCount);
    pos.push(
      p0x, p0y, p0z,
      p1x, p1y, p1z,
      p2x, p2y, p2z,
      p3x, p3y, p3z,
    );
    norm.push(
      nx, ny, nz,
      nx, ny, nz,
      nx, ny, nz,
      nx, ny, nz,
    );
    uv.push(
      u0, v1,
      u0, vBot,
      u1, vBot,
      u1, v1,
    );
    col.push(
      c0[0], c0[1], c0[2],
      c1[0], c1[1], c1[2],
      c2[0], c2[1], c2[2],
      c3[0], c3[1], c3[2],
    );
    idxArr.push(vCount, vCount + 1, vCount + 2, vCount, vCount + 2, vCount + 3);
    vCount += 4;
    triangulosEmitidos += 2;

    const lo = Math.min(p0y, p1y, p2y, p3y);
    const hi = Math.max(p0y, p1y, p2y, p3y);
    if (lo < minY) minY = lo;
    if (hi > maxY) maxY = hi;
  };

  for (let lz = 0; lz < TAMANHO_CHUNK; lz++) {
    const gz = origemZ + lz;
    const z0 = gz;
    const z1 = gz + 1;
    for (let lx = 0; lx < TAMANHO_CHUNK; lx++) {
      const gx = origemX + lx;
      const cel = obterCelulaCaverna(plano, gx, gz);
      if (!cel || !cel.temTeto) continue;

      celulasEmitidas++;
      const x0 = gx;
      const x1 = gx + 1;

      const [pNW, tNW] = calcularCantoCaverna(plano, gx, gz, cel);
      const [pSW, tSW] = calcularCantoCaverna(plano, gx, gz + 1, cel);
      const [pSE, tSE] = calcularCantoCaverna(plano, gx + 1, gz + 1, cel);
      const [pNE, tNE] = calcularCantoCaverna(plano, gx + 1, gz, cel);

      // Mantém cor de vértice equilibrada para não escurecer duplamente com a iluminação noturna aplicada no engine.
      const fatorBoca = clamp(1 - (cel.localU - 7) / 6.0, 0, 1);
      const jitter = (hash2D(gx, gz, seedNum ^ 0x3b71) - 0.5) * 0.05;
      const lumBase = 0.58 + fatorBoca * 0.28 + jitter;

      // 1) Piso (normal apontando para cima +Y; inclinação acompanha a rampa automaticamente)
      const dxP = ((pNE - pNW) + (pSE - pSW)) * 0.5;
      const dzP = ((pSW - pNW) + (pSE - pNE)) * 0.5;
      const lenP = Math.hypot(-dxP, 1, -dzP) || 1;
      const corPiso: [number, number, number] = [
        clamp(lumBase * 0.90 * tr, 0.28, 0.96),
        clamp(lumBase * 0.88 * tg, 0.27, 0.94),
        clamp(lumBase * 0.98 * tb, 0.30, 0.98),
      ];
      emitirQuad(
        x0, pNW, z0,
        x0, pSW, z1,
        x1, pSE, z1,
        x1, pNE, z0,
        -dxP / lenP, 1 / lenP, -dzP / lenP,
        uvPiso,
        corPiso, corPiso, corPiso, corPiso,
      );

      // 2) Teto (normal apontando para baixo -Y; abobadado suave no corredor e no salão)
      const dxT = ((tNE - tNW) + (tSE - tSW)) * 0.5;
      const dzT = ((tSW - tNW) + (tSE - tNE)) * 0.5;
      const lenT = Math.hypot(dxT, -1, dzT) || 1;
      const lumTeto = clamp(lumBase * 0.68, 0.24, 0.82);
      const corTeto: [number, number, number] = [
        clamp(lumTeto * 0.88 * tr, 0.22, 0.86),
        clamp(lumTeto * 0.85 * tg, 0.22, 0.84),
        clamp(lumTeto * 0.98 * tb, 0.26, 0.90),
      ];
      emitirQuad(
        x0, tNW, z0,
        x1, tNE, z0,
        x1, tSE, z1,
        x0, tSW, z1,
        dxT / lenT, -1 / lenT, dzT / lenT,
        uvTeto,
        corTeto, corTeto, corTeto, corTeto,
      );

      // 3) Paredes internas contra células não-andáveis (ROCHA) — sem paredes nas emendas de chunk!
      const emitirParedeCaverna = (
        ax: number, ayT: number, ayP: number, az: number,
        bx: number, byT: number, byP: number, bz: number,
        nx: number, nz: number,
        sombraFace: number,
      ) => {
        // Estende levemente topo e base para impedir frestas finas entre parede, piso e teto
        const ayTe = ayT + 0.15;
        const byTe = byT + 0.15;
        const ayPe = ayP - 0.15;
        const byPe = byP - 0.15;
        const lumTopo = clamp(lumBase * 0.84 * sombraFace, 0.26, 0.90);
        const lumBaseP = clamp(lumBase * 0.62 * sombraFace, 0.20, 0.78);
        const corT: [number, number, number] = [
          clamp(lumTopo * 0.92 * tr, 0.24, 0.92),
          clamp(lumTopo * 0.86 * tg, 0.22, 0.88),
          clamp(lumTopo * 1.02 * tb, 0.28, 0.96),
        ];
        const corB: [number, number, number] = [
          clamp(lumBaseP * 0.90 * tr, 0.18, 0.80),
          clamp(lumBaseP * 0.82 * tg, 0.18, 0.76),
          clamp(lumBaseP * 1.00 * tb, 0.22, 0.84),
        ];
        const hMedia = Math.max(0.5, ((ayTe - ayPe) + (byTe - byPe)) * 0.5);
        // Subdivide paredes altas em faixas verticais para evitar esticamento extremo de textura
        const faixas = Math.max(1, Math.min(4, Math.ceil(hMedia / 2.0)));
        for (let f = 0; f < faixas; f++) {
          const r0 = f / faixas;
          const r1 = (f + 1) / faixas;
          const a0 = ayTe + (ayPe - ayTe) * r0;
          const a1 = ayTe + (ayPe - ayTe) * r1;
          const b0 = byTe + (byPe - byTe) * r0;
          const b1 = byTe + (byPe - byTe) * r1;
          const c0: [number, number, number] = [
            corT[0] + (corB[0] - corT[0]) * r0,
            corT[1] + (corB[1] - corT[1]) * r0,
            corT[2] + (corB[2] - corT[2]) * r0,
          ];
          const c1: [number, number, number] = [
            corT[0] + (corB[0] - corT[0]) * r1,
            corT[1] + (corB[1] - corT[1]) * r1,
            corT[2] + (corB[2] - corT[2]) * r1,
          ];
          emitirQuad(
            ax, a0, az,
            ax, a1, az,
            bx, b1, bz,
            bx, b0, bz,
            nx, 0, nz,
            uvParede,
            c0, c1, c1, c0,
            Math.min(1, ((a0 - a1) + (b0 - b1)) * 0.5 / 2.0),
          );
        }
      };

      const vizSul = obterCelulaCaverna(plano, gx, gz + 1);
      if (!vizSul || !vizSul.ehAndavel) {
        emitirParedeCaverna(x1, tSE, pSE, z1, x0, tSW, pSW, z1, 0, -1, 0.94);
      }
      const vizNorte = obterCelulaCaverna(plano, gx, gz - 1);
      if (!vizNorte || !vizNorte.ehAndavel) {
        emitirParedeCaverna(x0, tNW, pNW, z0, x1, tNE, pNE, z0, 0, 1, 0.86);
      }
      const vizLeste = obterCelulaCaverna(plano, gx + 1, gz);
      if (!vizLeste || !vizLeste.ehAndavel) {
        emitirParedeCaverna(x1, tNE, pNE, z0, x1, tSE, pSE, z1, -1, 0, 0.90);
      }
      const vizOeste = obterCelulaCaverna(plano, gx - 1, gz);
      if (!vizOeste || !vizOeste.ehAndavel) {
        emitirParedeCaverna(x0, tSW, pSW, z1, x0, tNW, pNW, z0, 1, 0, 0.82);
      }

      // 4) Moldura espessa e maciça do portal na entrada (ehBocaPortal) — elimina paredes finas
      //    e fecha completamente as ombreiras/lintel contra a encosta natural da montanha.
      if (cel.ehBocaPortal && plano.cavernaPrincipal) {
        const cav = plano.cavernaPrincipal;
        const fx = -cav.dirX;
        const fz = -cav.dirZ;
        const lumFrame = clamp(lumBase * 0.82, 0.24, 0.92);
        const corFrameT: [number, number, number] = [
          clamp(lumFrame * 0.92 * tr, 0.20, 0.96),
          clamp(lumFrame * 0.86 * tg, 0.18, 0.92),
          clamp(lumFrame * 1.00 * tb, 0.22, 0.98),
        ];
        const corFrameB: [number, number, number] = [
          clamp(lumFrame * 0.62 * tr, 0.14, 0.76),
          clamp(lumFrame * 0.56 * tg, 0.12, 0.72),
          clamp(lumFrame * 0.72 * tb, 0.16, 0.80),
        ];
        const espessura = 0.85;
        const fundacao = 2.0;

        // Fecha ombreira externa esquerda/direita onde a boca encosta em ROCHA
        const checarOmbreira = (dx: number, dz: number, ehLadoPositivo: boolean) => {
          const viz = obterCelulaCaverna(plano, gx + dx, gz + dz);
          if (viz && viz.ehAndavel) return;
          // Posição exata da quina frontal do portal (lado voltado para o exterior)
          const ax = fx === -1 ? x0 : fx === 1 ? x1 : dx === 1 ? x1 : x0;
          const az = fz === -1 ? z0 : fz === 1 ? z1 : dz === 1 ? z1 : z0;
          const bx = ax + dx * espessura;
          const bz = az + dz * espessura;
          const pA = fx === -1 ? (dz === 1 ? pSW : pNW) : fx === 1 ? (dz === 1 ? pSE : pNE) : fz === -1 ? (dx === 1 ? pNE : pNW) : (dx === 1 ? pSE : pSW);
          const tA = fx === -1 ? (dz === 1 ? tSW : tNW) : fx === 1 ? (dz === 1 ? tSE : tNE) : fz === -1 ? (dx === 1 ? tNE : tNW) : (dx === 1 ? tSE : tSW);
          const yBot = pA - fundacao;
          const yTop = tA + 0.55;
          // Face frontal voltada para o exterior (-dirX, -dirZ), fechando a espessura da parede
          if (ehLadoPositivo) {
            emitirQuad(
              ax, yTop, az,
              ax, yBot, az,
              bx, yBot, bz,
              bx, yTop, bz,
              fx, 0, fz,
              uvParede,
              corFrameT, corFrameB, corFrameB, corFrameT,
              0.9,
            );
          } else {
            emitirQuad(
              bx, yTop, bz,
              bx, yBot, bz,
              ax, yBot, az,
              ax, yTop, az,
              fx, 0, fz,
              uvParede,
              corFrameT, corFrameB, corFrameB, corFrameT,
              0.9,
            );
          }
          // Face lateral de vedação recuada para dentro do terreno
          emitirQuad(
            ax, yTop, az,
            ax + cav.dirX * espessura, yTop, az + cav.dirZ * espessura,
            ax + cav.dirX * espessura, yBot, az + cav.dirZ * espessura,
            ax, yBot, az,
            -dx, 0, -dz,
            uvParede,
            corFrameT, corFrameT, corFrameB, corFrameB,
            0.9,
          );
        };

        if (cav.dirX !== 0) {
          checarOmbreira(0, -1, cav.dirX < 0);
          checarOmbreira(0, 1, cav.dirX > 0);
        } else {
          checarOmbreira(-1, 0, cav.dirZ > 0);
          checarOmbreira(1, 0, cav.dirZ < 0);
        }

        // Lintel frontal espesso sobre a boca do portal fechando a junta entre teto interno e talude externo
        const p1x = fx === -1 ? x0 : fx === 1 ? x1 : fz === -1 ? x1 : x0;
        const p1z = fx === -1 ? z0 : fx === 1 ? z1 : fz === -1 ? z0 : z1;
        const p2x = fx === -1 ? x0 : fx === 1 ? x1 : fz === -1 ? x0 : x1;
        const p2z = fx === -1 ? z1 : fx === 1 ? z0 : fz === -1 ? z0 : z1;
        const t1 = fx === -1 ? tNW : fx === 1 ? tSE : fz === -1 ? tNE : tSW;
        const t2 = fx === -1 ? tSW : fx === 1 ? tNE : fz === -1 ? tNW : tSE;
        const yLint1 = t1 + 0.55;
        const yLint2 = t2 + 0.55;
        emitirQuad(
          p1x, yLint1, p1z,
          p1x, t1, p1z,
          p2x, t2, p2z,
          p2x, yLint2, p2z,
          fx, 0, fz,
          uvParede,
          corFrameT, corFrameB, corFrameB, corFrameT,
          0.4,
        );
      }
    }
  }

  attrTrans.sincronizar(vCount);
  return { vCount, minY, maxY, triangulosEmitidos, celulasEmitidas };
}
