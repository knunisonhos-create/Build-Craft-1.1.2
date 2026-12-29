/**
 * Cálculo puro e determinístico da silhueta da muralha, portão da frente e ponto
 * de acesso externo (`pontoAcessoPortao`) das cidades muradas.
 *
 * Sem dependência de Three.js — compartilhado entre `cidadeMurada.ts` e `estradas.ts`
 * para garantir que as estradas mundiais terminem exatamente no acesso do portão da cidade.
 */

import type { InfoCidadeMapa } from '../../jogo/distribuicaoCidadesMundo';
import { ALTURA_LAJE } from '../../tipos';

export interface VerticeCidade2D {
  x: number;
  z: number;
}

export interface ResultadoPortaoCidade {
  verticesMundo: VerticeCidade2D[];
  bordaTemMuralha: boolean[];
  altMedianaSeca: number;
  altBaseCidade: number;
  marX: number;
  marZ: number;
  idxPortao: number;
  portaoMx: number;
  portaoMz: number;
  yawPortao: number;
  outX: number;
  outZ: number;
  pontoAcessoPortao: { mundoX: number; mundoZ: number };
}

export function pontoNoPoligonoCidade(px: number, pz: number, poly: readonly VerticeCidade2D[]): boolean {
  let dentro = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const zi = poly[i].z;
    const xj = poly[j].x;
    const zj = poly[j].z;
    const intersecta = zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi;
    if (intersecta) dentro = !dentro;
  }
  return dentro;
}

export function discoSecoCidade(
  cx: number,
  cz: number,
  raio: number,
  amostrarAgua: (mx: number, mz: number) => boolean,
): boolean {
  if (amostrarAgua(cx, cz)) return false;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    if (amostrarAgua(cx + Math.cos(a) * raio, cz + Math.sin(a) * raio)) return false;
  }
  if (raio > 3.8) {
    const rMeio = raio * 0.55;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.25;
      if (amostrarAgua(cx + Math.cos(a) * rMeio, cz + Math.sin(a) * rMeio)) return false;
    }
  }
  return true;
}

/**
 * Calcula exatamente os mesmos vértices, direção do mar, aresta do portão da frente
 * (`idxPortao`, `portaoMx`, `portaoMz`, `outX`, `outZ`) e estimativa fiel de `pontoAcessoPortao`
 * usados em `planejarEstruturasCidadeMurada`.
 */
export function calcularSilhuetaEPortaoCidade(
  info: InfoCidadeMapa,
  amostrarAltura: (mx: number, mz: number) => number,
  amostrarAgua: (mx: number, mz: number) => boolean,
): ResultadoPortaoCidade {
  const cosR = Math.cos(info.rotacaoRad);
  const sinR = Math.sin(info.rotacaoRad);

  const localParaMundo = (lx: number, lz: number): [number, number] => [
    info.mundoX + lx * cosR - lz * sinR,
    info.mundoZ + lx * sinR + lz * cosR,
  ];

  const nVerts = info.radiosPoligono.length;
  const verticesMundo: VerticeCidade2D[] = [];
  for (let i = 0; i < nVerts; i++) {
    const ang = (i / nVerts) * Math.PI * 2;
    const r = info.radiosPoligono[i];
    const [wx, wz] = localParaMundo(Math.cos(ang) * r, Math.sin(ang) * r);
    verticesMundo.push({ x: wx, z: wz });
  }

  const amostrasSecas: number[] = [];
  let minVx = Infinity;
  let maxVx = -Infinity;
  let minVz = Infinity;
  let maxVz = -Infinity;
  for (let i = 0; i < verticesMundo.length; i++) {
    const v = verticesMundo[i];
    if (v.x < minVx) minVx = v.x;
    if (v.x > maxVx) maxVx = v.x;
    if (v.z < minVz) minVz = v.z;
    if (v.z > maxVz) maxVz = v.z;
  }
  for (let sz = minVz; sz <= maxVz; sz += 3) {
    for (let sx = minVx; sx <= maxVx; sx += 3) {
      if (!pontoNoPoligonoCidade(sx, sz, verticesMundo)) continue;
      if (amostrarAgua(sx, sz)) continue;
      amostrasSecas.push(Math.max(0.5, amostrarAltura(sx, sz)));
    }
  }
  amostrasSecas.sort((a, b) => a - b);
  const altMedianaSeca =
    amostrasSecas.length > 0 ? amostrasSecas[Math.floor(amostrasSecas.length * 0.5)] : info.alturaBase;
  const altP65Seca =
    amostrasSecas.length > 0 ? amostrasSecas[Math.floor(amostrasSecas.length * 0.65)] : info.alturaBase;
  const altMaxSeca =
    amostrasSecas.length > 0 ? amostrasSecas[amostrasSecas.length - 1] : info.alturaBase;

  const ehMontanha = info.arquetipo === 'montanha';
  const ehCosteira = info.arquetipo === 'costeira';
  const altBaseCidade = ehMontanha
    ? Math.max(
        altMedianaSeca,
        Math.min(altMaxSeca, (Math.max(info.alturaBase, altP65Seca) + altP65Seca) * 0.5),
      )
    : altMedianaSeca;

  let marX = info.direcaoMarX ?? 0;
  let marZ = info.direcaoMarZ ?? 0;
  if (ehCosteira && Math.hypot(marX, marZ) < 0.2) {
    let sx = 0;
    let sz = 0;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const ux = Math.cos(a);
      const uz = Math.sin(a);
      let aguaPeso = 0;
      for (const dist of [24, 42, 62]) {
        if (amostrarAgua(info.mundoX + ux * dist, info.mundoZ + uz * dist)) aguaPeso++;
      }
      sx += ux * aguaPeso;
      sz += uz * aguaPeso;
    }
    const norm = Math.hypot(sx, sz);
    if (norm > 0.1) {
      marX = sx / norm;
      marZ = sz / norm;
    } else {
      marX = Math.cos(info.rotacaoRad);
      marZ = Math.sin(info.rotacaoRad);
    }
  }
  const lenMar = Math.hypot(marX, marZ) || 1;
  marX /= lenMar;
  marZ /= lenMar;

  const ehSegmentoNoMarCosteiro = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    mx: number,
    mz: number,
  ): boolean => {
    if (!ehCosteira) return false;
    if (!amostrarAgua(mx, mz) || !amostrarAgua(ax, az) || !amostrarAgua(bx, bz)) {
      return false;
    }
    const projM = (mx - info.mundoX) * marX + (mz - info.mundoZ) * marZ;
    const aguaFrente =
      amostrarAgua(mx + marX * 6, mz + marZ * 6) &&
      amostrarAgua(mx + marX * 14, mz + marZ * 14);
    return projM >= 0 || aguaFrente;
  };

  const bordaTemMuralha: boolean[] = new Array(nVerts).fill(true);
  if (ehCosteira) {
    for (let i = 0; i < nVerts; i++) {
      const a = verticesMundo[i];
      const b = verticesMundo[(i + 1) % nVerts];
      const comp = Math.hypot(b.x - a.x, b.z - a.z);
      const nSeg = Math.max(2, Math.ceil(comp / 2.6));
      let temMuralha = false;
      for (let k = 0; k < nSeg; k++) {
        const t0 = k / nSeg;
        const t1 = (k + 1) / nSeg;
        const tm = (k + 0.5) / nSeg;
        const ax = a.x + (b.x - a.x) * t0;
        const az = a.z + (b.z - a.z) * t0;
        const bx = a.x + (b.x - a.x) * t1;
        const bz = a.z + (b.z - a.z) * t1;
        const mx = a.x + (b.x - a.x) * tm;
        const mz = a.z + (b.z - a.z) * tm;
        if (!ehSegmentoNoMarCosteiro(ax, az, bx, bz, mx, mz)) {
          temMuralha = true;
          break;
        }
      }
      bordaTemMuralha[i] = temMuralha;
    }
  }

  let idxPortao = 0;
  let melhorScorePortao = Infinity;
  let melhorOutX = 0;
  let melhorOutZ = 1;
  for (let i = 0; i < nVerts; i++) {
    if (ehCosteira && !bordaTemMuralha[i]) continue;
    const a = verticesMundo[i];
    const b = verticesMundo[(i + 1) % nVerts];
    const mx = (a.x + b.x) * 0.5;
    const mz = (a.z + b.z) * 0.5;
    const comp = Math.hypot(b.x - a.x, b.z - a.z);
    if (comp < 9.0) continue;
    const ovx = mx - info.mundoX;
    const ovz = mz - info.mundoZ;
    const olen = Math.hypot(ovx, ovz) || 1;
    const ox = ovx / olen;
    const oz = ovz / olen;
    const molhado =
      !discoSecoCidade(mx, mz, 2.8, amostrarAgua) ||
      amostrarAgua(mx + ox * 5, mz + oz * 5) ||
      amostrarAgua(mx + ox * 10, mz + oz * 10) ||
      amostrarAgua(mx + ox * 16, mz + oz * 16);
    const h = amostrarAltura(mx, mz);
    const hOut4 = amostrarAltura(mx + ox * 4, mz + oz * 4);
    const hOut8 = amostrarAltura(mx + ox * 8, mz + oz * 8);
    const hOut14 = amostrarAltura(mx + ox * 14, mz + oz * 14);
    const hOut20 = amostrarAltura(mx + ox * 20, mz + oz * 20);
    const decliveAcesso =
      Math.abs(h - hOut4) * 2.2 +
      Math.abs(hOut4 - hOut8) * 1.6 +
      Math.abs(hOut8 - hOut14) * 1.1 +
      Math.abs(hOut14 - hOut20) * 0.7;
    const maxFora = Math.max(hOut4, hOut8, hOut14, hOut20);
    const subidaFora = Math.max(0, maxFora - h - 1.5) * 7.5;
    const dotMar = ox * marX + oz * marZ;
    const penCosteiraPortao = ehCosteira && dotMar > -0.2 ? 400 + dotMar * 200 : 0;

    let score: number;
    if (ehMontanha) {
      const penalBaixo = Math.max(0, altBaseCidade - h - 6.0) * 4.5;
      const penalAlto = Math.max(0, h - altBaseCidade - 8.0) * 2.5;
      score =
        (molhado ? 800 : 0) +
        decliveAcesso +
        subidaFora +
        penalBaixo +
        penalAlto +
        Math.abs(h - altBaseCidade) * 0.5;
    } else {
      score = (molhado ? 800 : 0) + penCosteiraPortao + h + decliveAcesso + subidaFora;
    }
    if (score < melhorScorePortao) {
      melhorScorePortao = score;
      idxPortao = i;
      melhorOutX = ox;
      melhorOutZ = oz;
    }
  }

  const vPortaoA = verticesMundo[idxPortao];
  const vPortaoB = verticesMundo[(idxPortao + 1) % nVerts];
  const portaoMx = (vPortaoA.x + vPortaoB.x) * 0.5;
  const portaoMz = (vPortaoA.z + vPortaoB.z) * 0.5;
  const yawPortao = Math.atan2(vPortaoB.z - vPortaoA.z, vPortaoB.x - vPortaoA.x);

  // Espelha exatamente a lógica de parada da rampa externa em `planejarEstruturasCidade` (passosFora 5..38)
  const pgx = Math.floor(portaoMx);
  const pgz = Math.floor(portaoMz);
  const moverEmX = Math.abs(melhorOutX) >= Math.abs(melhorOutZ);
  const passoPrim = (moverEmX ? melhorOutX : melhorOutZ) >= 0 ? 1 : -1;
  const inclinacaoSec = moverEmX
    ? melhorOutZ / Math.max(1e-6, Math.abs(melhorOutX))
    : melhorOutX / Math.max(1e-6, Math.abs(melhorOutZ));

  let lajeAtual = Math.max(1, Math.round(Math.max(0.5, amostrarAltura(portaoMx, portaoMz)) / ALTURA_LAJE));
  let fimRampaGx = pgx;
  let fimRampaGz = pgz;
  let passosFora = 0;

  for (let s = 1; s <= 56; s++) {
    const nx = moverEmX ? pgx + passoPrim * s : Math.round(pgx + inclinacaoSec * s);
    const nz = moverEmX ? Math.round(pgz + inclinacaoSec * s) : pgz + passoPrim * s;
    const wx = nx + 0.5;
    const wz = nz + 0.5;
    if (amostrarAgua(wx, wz)) break;
    if (pontoNoPoligonoCidade(wx, wz, verticesMundo)) continue;

    passosFora++;
    const hNat = Math.max(0.5, amostrarAltura(wx, wz));
    const lajeNat = Math.max(1, Math.round(hNat / ALTURA_LAJE));
    const dif = lajeNat - lajeAtual;
    const delta = Math.max(-2, Math.min(2, dif));
    lajeAtual = Math.max(1, lajeAtual + delta);
    fimRampaGx = nx;
    fimRampaGz = nz;
    if (passosFora >= 5 && Math.abs(lajeNat - lajeAtual) <= 1) {
      break;
    }
    if (passosFora >= 38) break;
  }

  return {
    verticesMundo,
    bordaTemMuralha,
    altMedianaSeca,
    altBaseCidade,
    marX,
    marZ,
    idxPortao,
    portaoMx,
    portaoMz,
    yawPortao,
    outX: melhorOutX,
    outZ: melhorOutZ,
    pontoAcessoPortao: {
      mundoX: fimRampaGx + 0.5,
      mundoZ: fimRampaGz + 0.5,
    },
  };
}
