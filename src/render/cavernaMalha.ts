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
  obterCavernaNaCelula,
  obterCavernasNoChunk,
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
  const iFallback = acharIndice('costao_rochoso', 0);
  const iPiso = acharIndice('estrada_pedra_cinza', iFallback);
  const iParede = acharIndice('afloramento_rochoso', iFallback);
  const iTeto = acharIndice('costao_rochoso', iParede);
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
  if (!plano || (obterCavernasNoChunk(plano, cx, cz).length === 0 && !chunkInterceptaCaverna(plano, cx, cz))) {
    return { vCount, minY, maxY, triangulosEmitidos: 0, celulasEmitidas: 0 };
  }

  const { pos, norm, uv, col, idxArr, attrTrans } = buf;
  const { uvPiso, uvParede, uvTeto } = obterUvsCaverna();
  let tr = 1.0;
  let tg = 1.0;
  let tb = 1.0;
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

  /** Garante winding CCW voltado na direção `(nx, ny, nz)` em qualquer orientação cardinal da caverna. */
  const emitirQuadOrientado = (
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
    const e1x = p1x - p0x;
    const e1y = p1y - p0y;
    const e1z = p1z - p0z;
    const e2x = p2x - p0x;
    const e2y = p2y - p0y;
    const e2z = p2z - p0z;
    const cxN = e1y * e2z - e1z * e2y;
    const cyN = e1z * e2x - e1x * e2z;
    const czN = e1x * e2y - e1y * e2x;
    const dot = cxN * nx + cyN * ny + czN * nz;
    if (dot >= 0) {
      emitirQuad(
        p0x, p0y, p0z,
        p1x, p1y, p1z,
        p2x, p2y, p2z,
        p3x, p3y, p3z,
        nx, ny, nz,
        uvRect,
        c0, c1, c2, c3,
        escalaV,
      );
    } else {
      emitirQuad(
        p0x, p0y, p0z,
        p3x, p3y, p3z,
        p2x, p2y, p2z,
        p1x, p1y, p1z,
        nx, ny, nz,
        uvRect,
        c0, c3, c2, c1,
        escalaV,
      );
    }
  };

  /** Emite uma rocha low-poly facetada de pedra cinza mesclada diretamente na malha do chunk (0 draw calls extras). */
  const emitirRochaFlanco = (
    cxR: number,
    ySolo: number,
    czR: number,
    raioX: number,
    altura: number,
    raioZ: number,
    yaw: number,
    semente: number,
    lumR: number,
  ) => {
    const lados = 6;
    const yBase = ySolo - 1.5;
    const yTopo = ySolo + altura;
    const basePts: Array<[number, number, number]> = [];
    const topoPts: Array<[number, number, number]> = [];
    for (let i = 0; i < lados; i++) {
      const ang = yaw + (i / lados) * Math.PI * 2;
      const jitB = 0.86 + hash2D(i * 13 + semente, semente, seedNum ^ 0x51a3) * 0.28;
      const jitT = 0.56 + hash2D(i * 17 + semente, semente ^ 7, seedNum ^ 0x2c91) * 0.26;
      const jitH = (hash2D(i * 7, semente + 3, seedNum ^ 0x4129) - 0.5) * 0.34 * Math.min(1.0, altura * 0.55);
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      basePts.push([cxR + ca * raioX * jitB, yBase, czR + sa * raioZ * jitB]);
      topoPts.push([cxR + ca * raioX * jitT, yTopo + jitH, czR + sa * raioZ * jitT]);
    }
    const cTopo: [number, number, number] = [
      clamp(lumR * 1.02 * tr, 0.46, 0.98),
      clamp(lumR * 1.02 * tg, 0.46, 0.98),
      clamp(lumR * 1.04 * tb, 0.48, 0.99),
    ];
    const cBase: [number, number, number] = [
      clamp(lumR * 0.68 * tr, 0.30, 0.78),
      clamp(lumR * 0.68 * tg, 0.30, 0.78),
      clamp(lumR * 0.70 * tb, 0.31, 0.80),
    ];
    const midY = (yBase + yTopo) * 0.5;
    for (let i = 0; i < lados; i++) {
      const ni = (i + 1) % lados;
      const b0 = basePts[i];
      const b1 = basePts[ni];
      const t0 = topoPts[i];
      const t1 = topoPts[ni];
      const mx = (b0[0] + b1[0] + t0[0] + t1[0]) * 0.25 - cxR;
      const my = (b0[1] + b1[1] + t0[1] + t1[1]) * 0.25 - midY;
      const mz = (b0[2] + b1[2] + t0[2] + t1[2]) * 0.25 - czR;
      const nLen = Math.hypot(mx, my * 0.4, mz) || 1;
      const shade = 0.86 + hash2D(i + semente, semente + 19, seedNum ^ 0x19d1) * 0.20;
      const ct: [number, number, number] = [cTopo[0] * shade, cTopo[1] * shade, cTopo[2] * shade];
      const cb: [number, number, number] = [cBase[0] * shade, cBase[1] * shade, cBase[2] * shade];
      emitirQuadOrientado(
        t0[0], t0[1], t0[2],
        b0[0], b0[1], b0[2],
        b1[0], b1[1], b1[2],
        t1[0], t1[1], t1[2],
        mx / nLen, (my * 0.4) / nLen, mz / nLen,
        uvParede,
        ct, cb, cb, ct,
        0.85,
      );
    }
    // Tampa superior angular em 2 quads formando coroa natural
    const cApex: [number, number, number] = [
      clamp(lumR * 1.06 * tr, 0.50, 1.0),
      clamp(lumR * 1.06 * tg, 0.50, 1.0),
      clamp(lumR * 1.08 * tb, 0.52, 1.0),
    ];
    const apexY = yTopo + 0.18 + hash2D(semente, semente ^ 0x33, seedNum ^ 0x7a1) * 0.22;
    emitirQuadOrientado(
      topoPts[0][0], topoPts[0][1], topoPts[0][2],
      topoPts[1][0], topoPts[1][1], topoPts[1][2],
      topoPts[2][0], topoPts[2][1], topoPts[2][2],
      cxR, apexY, czR,
      0, 1, 0,
      uvTeto,
      cTopo, cTopo, cTopo, cApex,
      0.55,
    );
    emitirQuadOrientado(
      topoPts[2][0], topoPts[2][1], topoPts[2][2],
      topoPts[3][0], topoPts[3][1], topoPts[3][2],
      topoPts[4][0], topoPts[4][1], topoPts[4][2],
      cxR, apexY, czR,
      0, 1, 0,
      uvTeto,
      cTopo, cTopo, cTopo, cApex,
      0.55,
    );
    emitirQuadOrientado(
      topoPts[4][0], topoPts[4][1], topoPts[4][2],
      topoPts[5][0], topoPts[5][1], topoPts[5][2],
      topoPts[0][0], topoPts[0][1], topoPts[0][2],
      cxR, apexY, czR,
      0, 1, 0,
      uvTeto,
      cTopo, cTopo, cTopo, cApex,
      0.55,
    );
  };

  for (let lz = 0; lz < TAMANHO_CHUNK; lz++) {
    const gz = origemZ + lz;
    const z0 = gz;
    const z1 = gz + 1;
    for (let lx = 0; lx < TAMANHO_CHUNK; lx++) {
      const gx = origemX + lx;
      const cel = obterCelulaCaverna(plano, gx, gz);
      if (!cel || !cel.temTeto) continue;

      const cavCel = obterCavernaNaCelula(plano, gx, gz);
      if (cavCel) {
        const tint = TINT_ROCHA_CAVERNA[cavCel.tipoCaverna];
        tr = tint[0];
        tg = tint[1];
        tb = tint[2];
      }

      celulasEmitidas++;
      const x0 = gx;
      const x1 = gx + 1;

      const [pNW, tNW] = calcularCantoCaverna(plano, gx, gz, cel);
      const [pSW, tSW] = calcularCantoCaverna(plano, gx, gz + 1, cel);
      const [pSE, tSE] = calcularCantoCaverna(plano, gx + 1, gz + 1, cel);
      const [pNE, tNE] = calcularCantoCaverna(plano, gx + 1, gz, cel);

      // Mantém cor de vértice neutra em pedra cinza equilibrada para não escurecer como terra preta dentro da caverna.
      const fatorBoca = clamp(1 - (cel.localU - 7) / 6.0, 0, 1);
      const jitter = (hash2D(gx, gz, seedNum ^ 0x3b71) - 0.5) * 0.05;
      const lumBase = 0.78 + fatorBoca * 0.18 + jitter;

      // 1) Piso (normal apontando para cima +Y; inclinação acompanha a rampa automaticamente)
      const dxP = ((pNE - pNW) + (pSE - pSW)) * 0.5;
      const dzP = ((pSW - pNW) + (pSE - pNE)) * 0.5;
      const lenP = Math.hypot(-dxP, 1, -dzP) || 1;
      const corPiso: [number, number, number] = [
        clamp(lumBase * 0.98 * tr, 0.52, 1.0),
        clamp(lumBase * 0.98 * tg, 0.52, 1.0),
        clamp(lumBase * 0.99 * tb, 0.53, 1.0),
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
      const lumTeto = clamp(lumBase * 0.80, 0.44, 0.90);
      const corTeto: [number, number, number] = [
        clamp(lumTeto * 0.97 * tr, 0.42, 0.92),
        clamp(lumTeto * 0.97 * tg, 0.42, 0.92),
        clamp(lumTeto * 0.99 * tb, 0.43, 0.94),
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
        const ayTe = ayT + 0.18;
        const byTe = byT + 0.18;
        const ayPe = ayP - 0.18;
        const byPe = byP - 0.18;
        const lumTopo = clamp(lumBase * 0.92 * sombraFace, 0.46, 0.96);
        const lumBaseP = clamp(lumBase * 0.74 * sombraFace, 0.36, 0.84);
        const corT: [number, number, number] = [
          clamp(lumTopo * 0.98 * tr, 0.44, 0.98),
          clamp(lumTopo * 0.98 * tg, 0.44, 0.98),
          clamp(lumTopo * 0.99 * tb, 0.45, 0.99),
        ];
        const corB: [number, number, number] = [
          clamp(lumBaseP * 0.97 * tr, 0.34, 0.86),
          clamp(lumBaseP * 0.97 * tg, 0.34, 0.86),
          clamp(lumBaseP * 0.98 * tb, 0.35, 0.88),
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

      // 4) Arco maciço 3D projetado para fora do paredão da montanha (ehBocaPortal).
      //    Nenhuma face coincide com o plano inteiro da malha da montanha, eliminando 100% do Z-fighting.
      if (cel.ehBocaPortal && cavCel) {
        const cav = cavCel;
        const fx = -cav.dirX; // direção para fora (em direção à estrada/jogador)
        const fz = -cav.dirZ;
        const lumFrame = clamp(lumBase * 0.90, 0.50, 0.98);
        const corFrameT: [number, number, number] = [
          clamp(lumFrame * 0.99 * tr, 0.48, 0.99),
          clamp(lumFrame * 0.99 * tg, 0.48, 0.99),
          clamp(lumFrame * 1.00 * tb, 0.50, 1.00),
        ];
        const corFrameB: [number, number, number] = [
          clamp(lumFrame * 0.78 * tr, 0.36, 0.84),
          clamp(lumFrame * 0.78 * tg, 0.36, 0.84),
          clamp(lumFrame * 0.80 * tb, 0.37, 0.86),
        ];

        // Aresta frontal da célula no plano do portal
        const p1x = fx === -1 ? x0 : fx === 1 ? x1 : fz === -1 ? x1 : x0;
        const p1z = fx === -1 ? z0 : fx === 1 ? z1 : fz === -1 ? z0 : z1;
        const p2x = fx === -1 ? x0 : fx === 1 ? x1 : fz === -1 ? x0 : x1;
        const p2z = fx === -1 ? z1 : fx === 1 ? z0 : fz === -1 ? z0 : z1;
        const pFloor1 = fx === -1 ? pNW : fx === 1 ? pSE : fz === -1 ? pNE : pSW;
        const pFloor2 = fx === -1 ? pSW : fx === 1 ? pNE : fz === -1 ? pNW : pSE;
        const t1 = fx === -1 ? tNW : fx === 1 ? tSE : fz === -1 ? tNE : tSW;
        const t2 = fx === -1 ? tSW : fx === 1 ? tNE : fz === -1 ? tNW : tSE;

        // Direção unitária ao longo da largura do portal (p1 -> p2)
        const txW = p2x - p1x;
        const tzW = p2z - p1z;
        const ex = 0.03; // leve sobreposição entre os 4 segmentos do arco para vedar emendas

        // Lintel 3D projetado para fora (de -0.22 dentro da rocha até +0.72 à frente do paredão)
        const lintRecuo = -0.22;
        const lintSal = 0.72;
        const yLintBot1 = t1 - 0.06;
        const yLintBot2 = t2 - 0.06;
        const yLintTop1 = t1 + 0.92;
        const yLintTop2 = t2 + 0.92;
        const lp1x = p1x - txW * ex;
        const lp1z = p1z - tzW * ex;
        const lp2x = p2x + txW * ex;
        const lp2z = p2z + tzW * ex;

        // Face frontal do lintel (projetada +0.72 à frente da montanha)
        emitirQuadOrientado(
          lp1x + fx * lintSal, yLintTop1, lp1z + fz * lintSal,
          lp1x + fx * lintSal, yLintBot1, lp1z + fz * lintSal,
          lp2x + fx * lintSal, yLintBot2, lp2z + fz * lintSal,
          lp2x + fx * lintSal, yLintTop2, lp2z + fz * lintSal,
          fx, 0, fz,
          uvParede,
          corFrameT, corFrameB, corFrameB, corFrameT,
          0.55,
        );
        // Face inferior (soffit) ligando ao teto interno sem frestas
        emitirQuadOrientado(
          lp1x + fx * lintRecuo, yLintBot1, lp1z + fz * lintRecuo,
          lp2x + fx * lintRecuo, yLintBot2, lp2z + fz * lintRecuo,
          lp2x + fx * lintSal, yLintBot2, lp2z + fz * lintSal,
          lp1x + fx * lintSal, yLintBot1, lp1z + fz * lintSal,
          0, -1, 0,
          uvTeto,
          corTeto, corTeto, corFrameB, corFrameB,
          0.45,
        );
        // Tampa superior cobrindo a junta com o paredão da montanha
        emitirQuadOrientado(
          lp1x + fx * lintRecuo, yLintTop1, lp1z + fz * lintRecuo,
          lp1x + fx * lintSal, yLintTop1, lp1z + fz * lintSal,
          lp2x + fx * lintSal, yLintTop2, lp2z + fz * lintSal,
          lp2x + fx * lintRecuo, yLintTop2, lp2z + fz * lintRecuo,
          0, 1, 0,
          uvTeto,
          corFrameT, corFrameT, corFrameT, corFrameT,
          0.45,
        );

        // Soleira de pedra rebaixada na entrada (evita qualquer z-fighting na junção piso/estrada)
        const solRecuo = -0.10;
        const solSal = 0.56;
        emitirQuadOrientado(
          p1x + fx * solRecuo, pFloor1 + 0.03, p1z + fz * solRecuo,
          p2x + fx * solRecuo, pFloor2 + 0.03, p2z + fz * solRecuo,
          p2x + fx * solSal, pFloor2 - 0.14, p2z + fz * solSal,
          p1x + fx * solSal, pFloor1 - 0.14, p1z + fz * solSal,
          fx * 0.25, 0.97, fz * 0.25,
          uvPiso,
          corPiso, corPiso, corFrameB, corFrameB,
          0.4,
        );

        // Ombreiras maciças 3D e pedras laterais externas onde a boca encosta em ROCHA
        const checarOmbreira = (dx: number, dz: number) => {
          const viz = obterCelulaCaverna(plano, gx + dx, gz + dz);
          if (viz && viz.ehAndavel) return;
          const ax = fx === -1 ? x0 : fx === 1 ? x1 : dx === 1 ? x1 : x0;
          const az = fz === -1 ? z0 : fz === 1 ? z1 : dz === 1 ? z1 : z0;
          const pA = fx === -1 ? (dz === 1 ? pSW : pNW) : fx === 1 ? (dz === 1 ? pSE : pNE) : fz === -1 ? (dx === 1 ? pNE : pNW) : (dx === 1 ? pSE : pSW);
          const tA = fx === -1 ? (dz === 1 ? tSW : tNW) : fx === 1 ? (dz === 1 ? tSE : tNE) : fz === -1 ? (dx === 1 ? tNE : tNW) : (dx === 1 ? tSE : tSW);

          const ombRecuo = -0.26; // ancora dentro da rocha da montanha
          const ombSal = 0.84;    // projeta além do lintel para silhueta forte
          const insetIn = -0.05;  // avança 5 cm para dentro do vão, evitando plano coincidente com a montanha
          const largOut = 1.05;   // enterra lateralmente no maciço rochoso
          const yBot = pA - 2.2;
          const yTop = tA + 1.08;

          const inX = ax + dx * insetIn;
          const inZ = az + dz * insetIn;
          const outX = ax + dx * largOut;
          const outZ = az + dz * largOut;

          // Face frontal da ombreira (+fx, 0, +fz)
          emitirQuadOrientado(
            inX + fx * ombSal, yTop, inZ + fz * ombSal,
            inX + fx * ombSal, yBot, inZ + fz * ombSal,
            outX + fx * ombSal, yBot, outZ + fz * ombSal,
            outX + fx * ombSal, yTop, outZ + fz * ombSal,
            fx, 0, fz,
            uvParede,
            corFrameT, corFrameB, corFrameB, corFrameT,
            0.9,
          );
          // Face interna da ombreira voltada para o vão (-dx, 0, -dz)
          emitirQuadOrientado(
            inX + fx * ombSal, yTop, inZ + fz * ombSal,
            inX + fx * ombRecuo, yTop, inZ + fz * ombRecuo,
            inX + fx * ombRecuo, yBot, inZ + fz * ombRecuo,
            inX + fx * ombSal, yBot, inZ + fz * ombSal,
            -dx, 0, -dz,
            uvParede,
            corFrameT, corFrameT, corFrameB, corFrameB,
            0.9,
          );
          // Face lateral externa da ombreira (+dx, 0, +dz)
          emitirQuadOrientado(
            outX + fx * ombSal, yTop, outZ + fz * ombSal,
            outX + fx * ombRecuo, yTop, outZ + fz * ombRecuo,
            outX + fx * ombRecuo, yBot, outZ + fz * ombRecuo,
            outX + fx * ombSal, yBot, outZ + fz * ombSal,
            dx, 0, dz,
            uvParede,
            corFrameT, corFrameT, corFrameB, corFrameB,
            0.9,
          );
          // Tampa superior da ombreira (0, 1, 0)
          emitirQuadOrientado(
            inX + fx * ombRecuo, yTop, inZ + fz * ombRecuo,
            inX + fx * ombSal, yTop, inZ + fz * ombSal,
            outX + fx * ombSal, yTop, outZ + fz * ombSal,
            outX + fx * ombRecuo, yTop, outZ + fz * ombRecuo,
            0, 1, 0,
            uvTeto,
            corFrameT, corFrameT, corFrameT, corFrameT,
            0.5,
          );

          // Pedras externas low-poly de pedra cinza flanqueando os lados da entrada (fora do vão/estrada)
          const ladoSeed = (gx * 31 + gz * 17 + dx * 5 + dz * 11) & 0x7fff;
          const lumRocha = clamp(lumBase * 0.90, 0.50, 0.94);
          emitirRochaFlanco(
            ax + fx * 1.18 + dx * 1.48,
            pA + 0.05,
            az + fz * 1.18 + dz * 1.48,
            0.92,
            2.65,
            0.88,
            hash2D(ladoSeed, 1, seedNum) * Math.PI,
            ladoSeed + 3,
            lumRocha,
          );
          emitirRochaFlanco(
            ax + fx * 2.28 + dx * 1.98,
            pA - 0.12,
            az + fz * 2.28 + dz * 1.98,
            0.84,
            1.72,
            0.78,
            hash2D(ladoSeed, 2, seedNum) * Math.PI,
            ladoSeed + 11,
            lumRocha * 0.95,
          );
          emitirRochaFlanco(
            ax + fx * 3.55 + dx * 2.18,
            pA - 0.28,
            az + fz * 3.55 + dz * 2.18,
            0.68,
            1.12,
            0.64,
            hash2D(ladoSeed, 3, seedNum) * Math.PI,
            ladoSeed + 23,
            lumRocha * 0.92,
          );
        };

        if (cav.dirX !== 0) {
          checarOmbreira(0, -1);
          checarOmbreira(0, 1);
        } else {
          checarOmbreira(-1, 0);
          checarOmbreira(1, 0);
        }
      }
    }
  }

  attrTrans.sincronizar(vCount);
  return { vCount, minY, maxY, triangulosEmitidos, celulasEmitidas };
}
