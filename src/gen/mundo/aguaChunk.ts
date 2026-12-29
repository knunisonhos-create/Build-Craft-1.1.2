/**
 * Hidrologia local pura e determinística por chunk (com halo H = 12).
 *
 * Sistema de água baseado na rede hidrográfica global (rios curvilíneos multi-escala),
 * lagoas/oásis nivelados e blocos 3D de água:
 * - Os rios vêm exclusivamente do campo global `campoRios` (meandros largos e contínuos entre chunks).
 * - Lagos/oásis e trechos planos nivelam toda a superfície d'água em altura plana;
 *   onde há queda/degrau, o desnível é preservado para expor a face lateral vertical (cachoeira).
 */

import { LIMITE_RAMPA } from '../../tipos';
import {
  AGUA_FOZ,
  AGUA_LAGOA,
  AGUA_MAR,
  AGUA_NENHUMA,
  AGUA_OASIS,
  AGUA_RIO,
  transformadaDistancia,
} from '../rios';
import { RuidoSimplex2D, clamp, hash2D } from '../ruido';
import { conterNivelAguaPorMargem } from '../../render/cachoeiraLogica';
import {
  PROF_CORREGO_LAJES,
  nivelSemPicoIsolado,
} from './hidrologiaLogica';

export interface AmostraMacroAgua {
  ehTerra: boolean;
  mascara: number;
  lajesBase: number;
  bioma: number;
  gradX: number;
  gradZ: number;
  /** Atração suave para vales de rios principais (drenagem em árvore). */
  atracaoVale?: number;
  /** Verdadeiro se o ponto está dentro do canal de um rio principal/afluente do campo global. */
  ehCanalRio?: boolean;
  /** Nível-alvo (em lajes) do rio principal/afluente no ponto, quando aplicável. */
  nivelRioLajes?: number;
}

export interface CampoRiosChunk {
  canal: Float32Array;
  nivelLajes: Int16Array;
  tanX: Float32Array;
  tanZ: Float32Array;
  ehPrincipal: Uint8Array;
  gradEnvX: Float32Array;
  gradEnvZ: Float32Array;
}

export interface ContextoRuidoAgua {
  ruidoLago: RuidoSimplex2D;
  ruidoDetalheRio: RuidoSimplex2D;
}

export function criarContextoRuidoAgua(seedNum: number): ContextoRuidoAgua {
  return {
    ruidoLago: new RuidoSimplex2D((seedNum ^ 0x54f2a6c3) >>> 0),
    ruidoDetalheRio: new RuidoSimplex2D((seedNum ^ 0x7314a9b1) >>> 0),
  };
}

export interface ResultadoAguaChunk {
  tipoAgua: Uint8Array;
  /** Altura da superfície do bloco 3D de água em lajes (-1 = seco, 0 = mar/foz, >= 1 = água doce). */
  aguaLajes: Int16Array;
  /** Leito escavado desejado (-1 = não alterar). */
  leitoLajes: Int16Array;
  /** Altura mínima de margem/anel da nascente (-1 = não alterar). */
  rimMinLajes: Int16Array;
  /** 1 nos tiles da bacia da nascente. */
  ehNascente: Uint8Array;
  /** 1 nos tiles secos ao redor de toda a nascente (pedras 3D obrigatórias). */
  ehAnelNascente: Uint8Array;
  fluxo: Float32Array;
  fluxoDirX: Float32Array;
  fluxoDirY: Float32Array;
  ehCachoeiraTopo: Uint8Array;
  ehCachoeiraBase: Uint8Array;
  ehCorredeira: Uint8Array;
  ehMargemRio: Uint8Array;
  ehMargemLagoa: Uint8Array;
  /** 1 nos tiles que compõem um patamar horizontal de rio em descida diagonal (>= 3 tiles adjacentes). */
  ehPatamarAgua: Uint8Array;
  distMar: Float32Array;
  distAgua: Float32Array;
  distRio: Float32Array;
  distMargemLagoa: Float32Array;
}

const DX4 = [1, -1, 0, 0];
const DZ4 = [0, 0, 1, -1];
const PROF_CANAL_LAJES = 2;

function chaveCoord(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

/**
 * Classificação pura e determinística de lagoas/oásis em um ponto de terra firme.
 * Compartilhada entre `aguaChunk.ts` e `estradas.ts` para garantir fonte única da verdade.
 */
export function avaliarLagoaOuOasisNoPonto(
  ruidoLago: RuidoSimplex2D,
  seedNum: number,
  gx: number,
  gz: number,
  bioma: number,
  umidade: number,
  envelopeBlocos: number,
  mascaraTerra: number,
): { ehOasis: boolean; ehLagoa: boolean; fluxo: number } {
  if (bioma === 24) {
    return { ehOasis: false, ehLagoa: false, fluxo: 0 };
  }
  const nLago = ruidoLago.fbm(gx * 0.018 + 3.1, gz * 0.018 - 7.7, 2, 2.0, 0.5);
  const baciaX = Math.floor(gx / 64);
  const baciaZ = Math.floor(gz / 64);
  const hBacia = hash2D(baciaX, baciaZ, (seedNum ^ 0x3b4d2a1f) >>> 0);

  if ((bioma === 3 || bioma === 19) && envelopeBlocos < 12 && mascaraTerra > 0.48 && nLago > (bioma === 19 ? 0.77 : 0.805) && hBacia > 0.50) {
    return { ehOasis: true, ehLagoa: false, fluxo: 0.35 };
  }

  const ehPantano = bioma === 5 || bioma === 11;
  const ehArido = bioma === 3 || bioma === 17 || bioma === 18;
  const limiarLago = ehPantano ? 0.68 : ehArido ? 0.99 : envelopeBlocos > 24 ? 0.79 : 0.755;
  if (mascaraTerra > 0.42 && nLago > limiarLago && (ehPantano || (umidade > 0.38 && hBacia > 0.30))) {
    return {
      ehOasis: false,
      ehLagoa: true,
      fluxo: clamp((nLago - limiarLago) * 8, 0.25, 0.7),
    };
  }
  return { ehOasis: false, ehLagoa: false, fluxo: 0 };
}

/**
 * Avalia água, rede global de rios curvilíneos, lagoas/oásis nivelados,
 * leito escavado e distâncias locais no buffer dim×dim.
 */
export function calcularAguaChunkHalo(
  origemX: number,
  origemZ: number,
  dim: number,
  mascaraTerra: Float32Array,
  ehTerra: Uint8Array,
  lajes: Int16Array,
  envelopeBlocos: Float32Array,
  bioma: Uint8Array,
  umidade: Float32Array,
  _numRios: number,
  seedNum: number,
  ctx: ContextoRuidoAgua,
  amostrarMacro: (gx: number, gz: number) => AmostraMacroAgua,
  campoRios?: CampoRiosChunk,
): ResultadoAguaChunk {
  const n = dim * dim;
  const ehRioCampo = new Uint8Array(n);
  const tipoAgua = new Uint8Array(n);
  const aguaLajes = new Int16Array(n);
  aguaLajes.fill(-1);
  const leitoLajes = new Int16Array(n);
  leitoLajes.fill(-1);
  const rimMinLajes = new Int16Array(n);
  rimMinLajes.fill(-1);
  const ehNascente = new Uint8Array(n);
  const ehAnelNascente = new Uint8Array(n);
  const fluxo = new Float32Array(n);
  const fluxoDirX = new Float32Array(n);
  const fluxoDirY = new Float32Array(n);
  const ehCachoeiraTopo = new Uint8Array(n);
  const ehCachoeiraBase = new Uint8Array(n);
  const ehCorredeira = new Uint8Array(n);
  const ehMargemRio = new Uint8Array(n);
  const ehMargemLagoa = new Uint8Array(n);

  // 1. Oceano e lagoas/oásis de baixa frequência
  for (let lz = 0; lz < dim; lz++) {
    const gz = origemZ + lz;
    const row = lz * dim;
    for (let lx = 0; lx < dim; lx++) {
      const gx = origemX + lx;
      const i = row + lx;

      if (!ehTerra[i]) {
        tipoAgua[i] = AGUA_MAR;
        aguaLajes[i] = 0;
        continue;
      }

      const resLago = avaliarLagoaOuOasisNoPonto(
        ctx.ruidoLago,
        seedNum,
        gx,
        gz,
        bioma[i],
        umidade[i],
        envelopeBlocos[i],
        mascaraTerra[i],
      );
      if (resLago.ehOasis) {
        tipoAgua[i] = AGUA_OASIS;
        fluxo[i] = resLago.fluxo;
      } else if (resLago.ehLagoa) {
        tipoAgua[i] = AGUA_LAGOA;
        fluxo[i] = resLago.fluxo;
      }
    }
  }

  // 2. Níveis planos para cada componente conectada de lagoa/oásis (superfície 100% plana em todos os chunks)
  const visLago = new Uint8Array(n);
  for (let lz = 0; lz < dim; lz++) {
    for (let lx = 0; lx < dim; lx++) {
      const start = lz * dim + lx;
      if (visLago[start]) continue;
      const taStart = tipoAgua[start];
      if (taStart !== AGUA_LAGOA && taStart !== AGUA_OASIS) continue;

      const comp: number[] = [];
      const fila: number[] = [start];
      visLago[start] = 1;
      let minBorda = 9999;
      let maxBorda = -9999;
      let somaBorda = 0;
      let contBorda = 0;
      const bordasLago: number[] = [];
      let cab = 0;
      let tocouBordaHalo = false;
      const ehChapadaLago = bioma[start] === 16 || bioma[start] === 17;

      while (cab < fila.length) {
        const cur = fila[cab++];
        comp.push(cur);
        const cx = cur % dim;
        const cz = (cur / dim) | 0;
        if (cx === 0 || cz === 0 || cx === dim - 1 || cz === dim - 1) {
          tocouBordaHalo = true;
        }
        for (let d = 0; d < 4; d++) {
          const nx = cx + DX4[d];
          const nz = cz + DZ4[d];
          if (nx < 0 || nz < 0 || nx >= dim || nz >= dim) {
            tocouBordaHalo = true;
            continue;
          }
          const ni = nz * dim + nx;
          if (tipoAgua[ni] === taStart) {
            if (!visLago[ni]) {
              visLago[ni] = 1;
              fila.push(ni);
            }
          } else if (tipoAgua[ni] === AGUA_NENHUMA) {
            const hl = campoRios && campoRios.canal[ni] > 0 && campoRios.nivelLajes[ni] >= 1
              ? campoRios.nivelLajes[ni] + 1
              : lajes[ni];
            if (hl < minBorda) minBorda = hl;
            if (hl > maxBorda) maxBorda = hl;
            somaBorda += hl;
            contBorda++;
            bordasLago.push(hl);
          } else if (tipoAgua[ni] === AGUA_MAR || tipoAgua[ni] === AGUA_FOZ) {
            if (0 < minBorda) minBorda = 0;
            if (0 > maxBorda) maxBorda = 0;
            contBorda++;
            bordasLago.push(0);
          }
        }
      }

      // Em terreno comum (fora de chapadas), usa sempre a menor borda para nunca flutuar acima da encosta ou da praia.
      let spreadLago = contBorda > 0 ? maxBorda - minBorda : 0;
      let baseLago = contBorda > 0 ? minBorda : lajes[start];
      if (contBorda > 0 && ehChapadaLago) {
        bordasLago.sort((a, b) => a - b);
        baseLago = bordasLago[bordasLago.length >> 1];
      }
      if (tocouBordaHalo) {
        const gsx = origemX + (start % dim);
        const gsz = origemZ + ((start / dim) | 0);
        const visGlobal = new Set<string>();
        const filaG: Array<[number, number]> = [[gsx, gsz]];
        visGlobal.add(chaveCoord(gsx, gsz));
        let minGlobal = 9999;
        let maxGlobal = -9999;
        const bordasGlobal: number[] = [];
        let cabG = 0;
        while (cabG < filaG.length && visGlobal.size < 400) {
          const [ux, uz] = filaG[cabG++];
          for (let d = 0; d < 4; d++) {
            const vx = ux + DX4[d];
            const vz = uz + DZ4[d];
            const vk = chaveCoord(vx, vz);
            if (visGlobal.has(vk)) continue;
            const av = amostrarMacro(vx, vz);
            if (!av.ehTerra) {
              if (0 < minGlobal) minGlobal = 0;
              if (0 > maxGlobal) maxGlobal = 0;
              bordasGlobal.push(0);
              continue;
            }
            if (av.bioma === 24) continue;
            const nLagoV = ctx.ruidoLago.fbm(vx * 0.018 + 3.1, vz * 0.018 - 7.7, 2, 2.0, 0.5);
            const ehPantV = av.bioma === 5 || av.bioma === 11;
            const limiarV = taStart === AGUA_OASIS
              ? (av.bioma === 19 ? 0.77 : 0.805)
              : (ehPantV ? 0.68 : 0.755);
            if (av.mascara > 0.42 && nLagoV > limiarV) {
              visGlobal.add(vk);
              filaG.push([vx, vz]);
            } else {
              if (av.lajesBase < minGlobal) minGlobal = av.lajesBase;
              if (av.lajesBase > maxGlobal) maxGlobal = av.lajesBase;
              bordasGlobal.push(av.lajesBase);
            }
          }
        }
        if (bordasGlobal.length > 0) {
          spreadLago = maxGlobal - minGlobal;
          if (ehChapadaLago) {
            bordasGlobal.sort((a, b) => a - b);
            baseLago = bordasGlobal[bordasGlobal.length >> 1];
          } else {
            baseLago = minGlobal;
          }
        }
      }

      // Evita lagos pendurados em encostas íngremes/praias inclinadas onde uma margem fica muito abaixo da outra.
      if (!ehChapadaLago && (baseLago <= 1 || spreadLago > 6)) {
        for (let k = 0; k < comp.length; k++) {
          const idx = comp[k];
          tipoAgua[idx] = AGUA_NENHUMA;
          aguaLajes[idx] = -1;
          fluxo[idx] = 0;
        }
        continue;
      }

      const nivelLago = Math.max(1, baseLago - 1);
      const bedLago = Math.max(0, nivelLago - PROF_CANAL_LAJES);

      for (let k = 0; k < comp.length; k++) {
        const idx = comp[k];
        aguaLajes[idx] = nivelLago;
        leitoLajes[idx] = bedLago;
        fluxoDirX[idx] = 0.7;
        fluxoDirY[idx] = 0.7;
      }
    }
  }

  // 2b. Rede hidrográfica global multi-escala (rios principais e afluentes contínuos entre chunks)
  if (campoRios) {
    for (let lz = 0; lz < dim; lz++) {
      const row = lz * dim;
      for (let lx = 0; lx < dim; lx++) {
        const i = row + lx;
        if (!ehTerra[i]) continue;
        // Preserva integralmente lagoas, oásis e mar: o rio deságua no lago em vez de erguer muro ou abrir vala dentro dele
        if (tipoAgua[i] === AGUA_LAGOA || tipoAgua[i] === AGUA_OASIS || tipoAgua[i] === AGUA_MAR) continue;
        const infCanal = campoRios.canal[i];
        if (infCanal <= 0) continue;

        const ehPrinc = campoRios.ehPrincipal[i] === 1;
        const nivelL = campoRios.nivelLajes[i];

        // Orienta a tangente do canal na direção de descida longitudinal ao longo do próprio canal (±tan)
        let fx = campoRios.tanX[i];
        let fz = campoRios.tanZ[i];
        const tLen = Math.hypot(fx, fz);
        if (tLen > 0.01) {
          fx /= tLen;
          fz /= tLen;
          const maxAxis = Math.max(Math.abs(fx), Math.abs(fz), 0.01);
          const stepX = fx / maxAxis;
          const stepZ = fz / maxAxis;
          let deltaCanal = 0;
          let deltaEnvLongo = 0;
          for (let step = 1; step <= 8; step++) {
            const px = Math.round(lx + stepX * step);
            const pz = Math.round(lz + stepZ * step);
            const nx = Math.round(lx - stepX * step);
            const nz = Math.round(lz - stepZ * step);
            const okP = px >= 0 && pz >= 0 && px < dim && pz < dim && ehTerra[pz * dim + px];
            const okN = nx >= 0 && nz >= 0 && nx < dim && nz < dim && ehTerra[nz * dim + nx];
            const pi = pz * dim + px;
            const ni = nz * dim + nx;
            const temRioP = okP && campoRios.nivelLajes[pi] >= 0;
            const temRioN = okN && campoRios.nivelLajes[ni] >= 0;
            if (temRioP || temRioN) {
              const vP = temRioP ? campoRios.nivelLajes[pi] : nivelL;
              const vN = temRioN ? campoRios.nivelLajes[ni] : nivelL;
              deltaCanal += vP - vN;
            }
            if (okP && okN) {
              deltaEnvLongo += (envelopeBlocos[pi] - envelopeBlocos[ni]) * 4;
            }
          }
          if (deltaCanal > 0.01) {
            fx = -fx;
            fz = -fz;
          } else if (Math.abs(deltaCanal) <= 0.01 && deltaEnvLongo > 0.05) {
            fx = -fx;
            fz = -fz;
          } else if (Math.abs(deltaCanal) <= 0.01 && Math.abs(deltaEnvLongo) <= 0.05) {
            const gxD = -campoRios.gradEnvX[i];
            const gzD = -campoRios.gradEnvZ[i];
            if (fx * gxD + fz * gzD < 0) {
              fx = -fx;
              fz = -fz;
            }
          }
        } else {
          fx = 0.707;
          fz = 0.707;
        }

        if (nivelL <= 0) {
          tipoAgua[i] = AGUA_FOZ;
          aguaLajes[i] = 0;
          leitoLajes[i] = 0;
        } else {
          tipoAgua[i] = AGUA_RIO;
          aguaLajes[i] = nivelL;
          const prof = ehPrinc ? (infCanal > 0.55 ? 2 : 1) : PROF_CORREGO_LAJES;
          const bed = Math.max(0, nivelL - prof);
          leitoLajes[i] = leitoLajes[i] >= 0 ? Math.min(leitoLajes[i], bed) : bed;
        }
        ehRioCampo[i] = 1;
        fluxoDirX[i] = fx;
        fluxoDirY[i] = fz;
        fluxo[i] = Math.max(fluxo[i], (ehPrinc ? 3.2 : 2.1) + infCanal * 1.1);
      }
    }
  }

  // 4. Escava o leito dos rios/lagoas
  for (let i = 0; i < n; i++) {
    if (leitoLajes[i] >= 0) {
      lajes[i] = Math.min(lajes[i], leitoLajes[i]);
    }
  }

  // Garante leito sempre abaixo da superfície inicial da água
  for (let i = 0; i < n; i++) {
    const ta = tipoAgua[i];
    if (ta === AGUA_RIO || ta === AGUA_LAGOA || ta === AGUA_OASIS) {
      if (aguaLajes[i] < 1) aguaLajes[i] = 1;
      const maxBed = Math.max(0, aguaLajes[i] - 1);
      if (lajes[i] > maxBed) lajes[i] = maxBed;
    }
  }

  // 5b. Contenção de margem cardinal e diagonal em encostas e remoção de pontas sobre penhascos (raio = 1)
  const aguaPos5b = new Int16Array(aguaLajes);
  const tipoPos5b = new Uint8Array(tipoAgua);
  for (let lz = 1; lz < dim - 1; lz++) {
    const row = lz * dim;
    for (let lx = 1; lx < dim - 1; lx++) {
      const i = row + lx;
      const ta = tipoPos5b[i];
      if (ta !== AGUA_RIO && ta !== AGUA_LAGOA && ta !== AGUA_OASIS) continue;
      const ehChapadaTile = bioma[i] === 16 || bioma[i] === 17;
      let minVizSeco = Number.POSITIVE_INFINITY;
      let penhascoCard = false;
      for (let d = 0; d < 4; d++) {
        const ni = i + DX4[d] + DZ4[d] * dim;
        if (tipoPos5b[ni] === AGUA_NENHUMA) {
          const lCard = lajes[ni];
          if (ehChapadaTile && aguaPos5b[i] - lCard > LIMITE_RAMPA) {
            penhascoCard = true;
          } else if (lCard < minVizSeco) {
            minVizSeco = lCard;
          }
        }
      }
      let penhascoDiag = false;
      for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const ni = (lz + oz) * dim + (lx + ox);
        if (tipoPos5b[ni] !== AGUA_NENHUMA) continue;
        const lDiag = lajes[ni];
        if (lDiag < aguaPos5b[i]) {
          if (aguaPos5b[i] - lDiag <= LIMITE_RAMPA) {
            const alvo = lDiag - 1;
            if (alvo < minVizSeco) minVizSeco = alvo;
          } else {
            penhascoDiag = true;
          }
        }
      }
      // Se um tile de água na borda de chapada/penhasco fica suspenso sobre uma queda vertical (> LIMITE_RAMPA),
      // remove apenas esse tile saliente para nunca puxar o nível da água da chapada inteira para baixo.
      const ehAguaDoce = ta === AGUA_RIO || ta === AGUA_LAGOA || ta === AGUA_OASIS;
      if (((penhascoDiag && ehAguaDoce) || (penhascoCard && ehChapadaTile)) && !ehNascente[i]) {
        tipoAgua[i] = AGUA_NENHUMA;
        aguaLajes[i] = -1;
        let maxVizAgua = 0;
        for (let d = 0; d < 4; d++) {
          const ni = i + DX4[d] + DZ4[d] * dim;
          if (tipoPos5b[ni] !== AGUA_NENHUMA && aguaPos5b[ni] > maxVizAgua) {
            maxVizAgua = aguaPos5b[ni];
          }
        }
        if (maxVizAgua > lajes[i]) lajes[i] = maxVizAgua;
        continue;
      }
      const contido = conterNivelAguaPorMargem(aguaPos5b[i], minVizSeco);
      if (contido < aguaLajes[i]) {
        aguaLajes[i] = contido;
      }
    }
  }

  // 5c + 5d. Remove picos isolados, poças soltas de 1–2 tiles e esporões laterais de 1 tile (raio = 2 no total)
  const limparPoçasSoltas = () => {
    const tipoSnap = new Uint8Array(tipoAgua);
    const aguaSnap = new Int16Array(aguaLajes);
    const deg4 = new Uint8Array(n);
    for (let lz = 1; lz < dim - 1; lz++) {
      const row = lz * dim;
      for (let lx = 1; lx < dim - 1; lx++) {
        const i = row + lx;
        if (tipoSnap[i] === AGUA_NENHUMA) continue;
        let c = 0;
        for (let d = 0; d < 4; d++) {
          if (tipoSnap[i + DX4[d] + DZ4[d] * dim] !== AGUA_NENHUMA) c++;
        }
        deg4[i] = c;
      }
    }
    for (let lz = 2; lz < dim - 2; lz++) {
      const row = lz * dim;
      for (let lx = 2; lx < dim - 2; lx++) {
        const i = row + lx;
        const ta = tipoSnap[i];
        if (ta !== AGUA_RIO && ta !== AGUA_LAGOA && ta !== AGUA_OASIS) continue;
        let maxVizAgua = -1;
        let soleNb = -1;
        let contVizAgua = 0;
        for (let d = 0; d < 4; d++) {
          const ni = i + DX4[d] + DZ4[d] * dim;
          const taV = tipoSnap[ni];
          if (taV === AGUA_NENHUMA) continue;
          const hV = taV === AGUA_MAR || taV === AGUA_FOZ ? 0 : aguaSnap[ni];
          if (hV > maxVizAgua) maxVizAgua = hV;
          soleNb = ni;
          contVizAgua++;
        }
        const ehPoca1 = contVizAgua === 0 && !ehNascente[i];
        const ehEsporaoLago = contVizAgua <= 1 && (ta === AGUA_LAGOA || ta === AGUA_OASIS);
        // Remove poças isoladas de 2 tiles (ambos deg4 === 1) e esporões soltos laterais de rio (deg4 === 1 colado em rio largo deg4 >= 3)
        const ehPoca2 = contVizAgua === 1 && !ehNascente[i] && soleNb >= 0 && deg4[soleNb] <= 1;
        const ehEsporaoRio =
          contVizAgua === 1 &&
          ta === AGUA_RIO &&
          !ehNascente[i] &&
          soleNb >= 0 &&
          tipoSnap[soleNb] === AGUA_RIO &&
          deg4[soleNb] >= 3;
        if (ehPoca1 || ehEsporaoLago || ehPoca2 || ehEsporaoRio) {
          tipoAgua[i] = AGUA_NENHUMA;
          aguaLajes[i] = -1;
          let minSeco = Number.POSITIVE_INFINITY;
          let maxVizAguaNivel = 0;
          for (let d = 0; d < 4; d++) {
            const nIdx = i + DX4[d] + DZ4[d] * dim;
            if (tipoSnap[nIdx] === AGUA_NENHUMA) {
              if (lajes[nIdx] < minSeco) minSeco = lajes[nIdx];
            } else if (aguaSnap[nIdx] > maxVizAguaNivel) {
              maxVizAguaNivel = aguaSnap[nIdx];
            }
          }
          const piso = minSeco !== Number.POSITIVE_INFINITY ? minSeco : lajes[i];
          const alvoTerra = Math.max(piso, maxVizAguaNivel);
          if (lajes[i] < alvoTerra) lajes[i] = alvoTerra;
          continue;
        }
        const hNivel = nivelSemPicoIsolado(aguaSnap[i], maxVizAgua, contVizAgua);
        if (hNivel < aguaLajes[i]) {
          aguaLajes[i] = hNivel;
        }
      }
    }
  };
  limparPoçasSoltas();

  const nivelarSecoesRio = (alcance: number) => {
    const aguaSnap = new Int16Array(aguaLajes);
    for (let lz = alcance; lz < dim - alcance; lz++) {
      const row = lz * dim;
      for (let lx = alcance; lx < dim - alcance; lx++) {
        const i = row + lx;
        if (tipoAgua[i] !== AGUA_RIO) continue;
        const fx = fluxoDirX[i];
        const fz = fluxoDirY[i];
        const fLen = Math.hypot(fx, fz);
        const ux = fLen > 0.01 ? fx / fLen : 1;
        const uz = fLen > 0.01 ? fz / fLen : 0;
        const pRawX = -uz;
        const pRawZ = ux;
        const pMax = Math.max(Math.abs(pRawX), Math.abs(pRawZ), 0.01);
        const pStepX = pRawX / pMax;
        const pStepZ = pRawZ / pMax;

        let minAguaSecao = aguaSnap[i];
        for (const sinal of [-1, 1]) {
          for (let step = 1; step <= alcance; step++) {
            const sx = Math.round(lx + pStepX * sinal * step);
            const sz = Math.round(lz + pStepZ * sinal * step);
            if (sx < 0 || sz < 0 || sx >= dim || sz >= dim) break;
            const si = sz * dim + sx;
            if (tipoAgua[si] !== AGUA_RIO) break;
            if (aguaSnap[si] >= 1 && aguaSnap[si] < minAguaSecao && aguaSnap[i] - aguaSnap[si] <= LIMITE_RAMPA) {
              minAguaSecao = aguaSnap[si];
            }
          }
        }
        if (minAguaSecao >= 1 && minAguaSecao < aguaLajes[i]) {
          aguaLajes[i] = minAguaSecao;
        }
      }
    }
  };

  const propagarMonotonicidadeRio = (passes: number) => {
    for (let pass = 0; pass < passes; pass++) {
      const aguaSnap = new Int16Array(aguaLajes);
      for (let lz = 1; lz < dim - 1; lz++) {
        const row = lz * dim;
        for (let lx = 1; lx < dim - 1; lx++) {
          const i = row + lx;
          if (tipoAgua[i] !== AGUA_RIO || aguaSnap[i] < 1) continue;
          const fx = fluxoDirX[i];
          const fz = fluxoDirY[i];
          if (Math.abs(fx) < 0.05 && Math.abs(fz) < 0.05) continue;
          const dx = Math.abs(fx) >= Math.abs(fz) ? Math.sign(fx) : 0;
          const dz = Math.abs(fz) > Math.abs(fx) ? Math.sign(fz) : 0;
          const ni = (lz + dz) * dim + (lx + dx);
          if (tipoAgua[ni] === AGUA_RIO && aguaSnap[ni] > aguaSnap[i]) {
            const diff = aguaSnap[ni] - aguaSnap[i];
            if (diff <= LIMITE_RAMPA) {
              if (aguaLajes[ni] > aguaSnap[i]) aguaLajes[ni] = aguaSnap[i];
            } else if (bioma[ni] !== 16 && bioma[ni] !== 17) {
              const tetoSuave = aguaSnap[i] + LIMITE_RAMPA;
              if (aguaLajes[ni] > tetoSuave) aguaLajes[ni] = tetoSuave;
            }
          }
          if (Math.min(Math.abs(fx), Math.abs(fz)) > 0.25) {
            const dx2 = dx !== 0 ? 0 : Math.sign(fx);
            const dz2 = dz !== 0 ? 0 : Math.sign(fz);
            const ni2 = (lz + dz2) * dim + (lx + dx2);
            if (tipoAgua[ni2] === AGUA_RIO && aguaSnap[ni2] > aguaSnap[i]) {
              const diff2 = aguaSnap[ni2] - aguaSnap[i];
              if (diff2 <= LIMITE_RAMPA) {
                if (aguaLajes[ni2] > aguaSnap[i]) aguaLajes[ni2] = aguaSnap[i];
              } else if (bioma[ni2] !== 16 && bioma[ni2] !== 17) {
                const tetoSuave2 = aguaSnap[i] + LIMITE_RAMPA;
                if (aguaLajes[ni2] > tetoSuave2) aguaLajes[ni2] = tetoSuave2;
              }
            }
          }
          // Evita paredões abruptos de rio (> LIMITE_RAMPA) contra qualquer vizinho cardinal de rio fora de chapadas
          if (bioma[i] !== 16 && bioma[i] !== 17) {
            const tetoCard = aguaSnap[i] + LIMITE_RAMPA;
            for (let d = 0; d < 4; d++) {
              const nc = i + DX4[d] + DZ4[d] * dim;
              if (
                tipoAgua[nc] === AGUA_RIO &&
                bioma[nc] !== 16 &&
                bioma[nc] !== 17 &&
                aguaSnap[nc] > tetoCard &&
                aguaLajes[nc] > tetoCard
              ) {
                aguaLajes[nc] = tetoCard;
              }
            }
          }
        }
      }
    }
  };

  // Identifica se um tile de rio faz parte de um trecho diagonal (fluxo diagonal ou variação de altura em X e Z)
  const ehTrechoDiagonal = (
    idx: number,
    lx: number,
    lz: number,
    aguaRef: Int16Array,
  ): boolean => {
    const fx = fluxoDirX[idx];
    const fz = fluxoDirY[idx];
    if (Math.abs(fx) > 0.25 && Math.abs(fz) > 0.25) return true;
    let varX = false;
    let varZ = false;
    const h0 = aguaRef[idx];
    if (lx > 0 && tipoAgua[idx - 1] === AGUA_RIO && aguaRef[idx - 1] !== h0) varX = true;
    if (lx < dim - 1 && tipoAgua[idx + 1] === AGUA_RIO && aguaRef[idx + 1] !== h0) varX = true;
    if (lz > 0 && tipoAgua[idx - dim] === AGUA_RIO && aguaRef[idx - dim] !== h0) varZ = true;
    if (lz < dim - 1 && tipoAgua[idx + dim] === AGUA_RIO && aguaRef[idx + dim] !== h0) varZ = true;
    return varX && varZ;
  };

  // 5f-patamar: em descidas diagonais suaves (1..2 lajes), nivela ao menos 3 tiles cardinais adjacentes
  // no nível mais baixo em contato com a margem para criar um pequeno patamar horizontal de repouso.
  const nivelarPatamaresDiagonais = () => {
    const aguaSnap = new Int16Array(aguaLajes);
    const nivelAlvo = new Int16Array(aguaLajes);

    for (let lz = 1; lz < dim - 1; lz++) {
      const row = lz * dim;
      for (let lx = 1; lx < dim - 1; lx++) {
        const i = row + lx;
        if (tipoAgua[i] !== AGUA_RIO) continue;
        const hL = aguaSnap[i];
        if (hL < 1) continue;
        if (!ehTrechoDiagonal(i, lx, lz, aguaSnap)) continue;

        let tocaMargem = false;
        let temVizinhoMaisAltoSuave = false;
        const candidatos: Array<{ ni: number; score: number }> = [];

        for (let d = 0; d < 4; d++) {
          const nx = lx + DX4[d];
          const nz = lz + DZ4[d];
          const ni = nz * dim + nx;
          const taV = tipoAgua[ni];
          if (taV === AGUA_NENHUMA) {
            tocaMargem = true;
            continue;
          }
          if (taV !== AGUA_RIO) continue;
          const hV = aguaSnap[ni];
          if (hV >= hL && hV <= hL + 2) {
            if (hV > hL) temVizinhoMaisAltoSuave = true;
            // Prioriza tiles que também tocam a margem e têm nível igual ou próximo ao lado mais baixo
            let vizTocaMargem = false;
            if (nx > 0 && tipoAgua[ni - 1] === AGUA_NENHUMA) vizTocaMargem = true;
            if (nx < dim - 1 && tipoAgua[ni + 1] === AGUA_NENHUMA) vizTocaMargem = true;
            if (nz > 0 && tipoAgua[ni - dim] === AGUA_NENHUMA) vizTocaMargem = true;
            if (nz < dim - 1 && tipoAgua[ni + dim] === AGUA_NENHUMA) vizTocaMargem = true;
            const score = (hV - hL) * 4 + (vizTocaMargem ? 0 : 2);
            candidatos.push({ ni, score });
          }
        }

        // Só forma patamar onde há degrau diagonal real e pelo menos 2 vizinhos adjacentes (3 tiles no total)
        if (candidatos.length < 2) continue;
        if (!temVizinhoMaisAltoSuave && !tocaMargem) continue;

        // Ordena determinísticamente pelos melhores candidatos (margem + menor desnível)
        candidatos.sort((a, b) => (a.score !== b.score ? a.score - b.score : a.ni - b.ni));
        const escolhido1 = candidatos[0].ni;
        const escolhido2 = candidatos[1].ni;
        if (hL < nivelAlvo[i]) nivelAlvo[i] = hL;
        if (hL < nivelAlvo[escolhido1]) nivelAlvo[escolhido1] = hL;
        if (hL < nivelAlvo[escolhido2]) nivelAlvo[escolhido2] = hL;
      }
    }

    for (let i = 0; i < n; i++) {
      if (tipoAgua[i] === AGUA_RIO && nivelAlvo[i] >= 1 && nivelAlvo[i] < aguaLajes[i]) {
        aguaLajes[i] = nivelAlvo[i];
      }
    }
  };

  // Orçamento estrito para H=32 (terreno=13 + 5b=1 + 5c5d=2 + 5f_sec=1 + 5f_patamar=1 + 5f_prop=11 + detecPatamar=2 -> raio 31 <= 31):
  nivelarSecoesRio(1);
  nivelarPatamaresDiagonais();
  propagarMonotonicidadeRio(11);

  // Detecta patamares horizontais (>= 3 tiles cardinais conectados no mesmo nível) em trechos diagonais
  const ehHubPatamar = new Uint8Array(n);
  const ehPatamarAgua = new Uint8Array(n);
  for (let lz = 1; lz < dim - 1; lz++) {
    const row = lz * dim;
    for (let lx = 1; lx < dim - 1; lx++) {
      const i = row + lx;
      if (tipoAgua[i] !== AGUA_RIO) continue;
      const h0 = aguaLajes[i];
      if (h0 < 1) continue;
      if (!ehTrechoDiagonal(i, lx, lz, aguaLajes)) continue;
      let iguaisCard = 0;
      for (let d = 0; d < 4; d++) {
        const ni = i + DX4[d] + DZ4[d] * dim;
        if (tipoAgua[ni] === AGUA_RIO && aguaLajes[ni] === h0) {
          iguaisCard++;
        }
      }
      if (iguaisCard >= 2) {
        ehHubPatamar[i] = 1;
      }
    }
  }
  for (let lz = 2; lz < dim - 2; lz++) {
    const row = lz * dim;
    for (let lx = 2; lx < dim - 2; lx++) {
      const i = row + lx;
      if (ehHubPatamar[i] !== 1) continue;
      const h0 = aguaLajes[i];
      ehPatamarAgua[i] = 1;
      for (let d = 0; d < 4; d++) {
        const ni = i + DX4[d] + DZ4[d] * dim;
        if (tipoAgua[ni] === AGUA_RIO && aguaLajes[ni] === h0) {
          ehPatamarAgua[ni] = 1;
        }
      }
    }
  }

  // 5g. Batimetria em degraus nos rios via BFS 4-vizinhos a partir da margem seca:
  //     1º tile tocando a margem = 1 laje abaixo da água; cada tile mais ao centro = +1 laje mais fundo.
  const distMargemRio = new Int16Array(n);
  distMargemRio.fill(-1);
  const filaRio = new Int32Array(n);
  let cabRio = 0;
  let caudaRio = 0;

  for (let lz = 0; lz < dim; lz++) {
    const row = lz * dim;
    for (let lx = 0; lx < dim; lx++) {
      const i = row + lx;
      const ta = tipoAgua[i];
      if (ta !== AGUA_RIO && ta !== AGUA_FOZ) continue;
      let tocaMargem = false;
      for (let d = 0; d < 4; d++) {
        const nx = lx + DX4[d];
        const nz = lz + DZ4[d];
        if (nx < 0 || nz < 0 || nx >= dim || nz >= dim) continue;
        if (tipoAgua[nz * dim + nx] === AGUA_NENHUMA) {
          tocaMargem = true;
          break;
        }
      }
      if (tocaMargem) {
        distMargemRio[i] = 1;
        filaRio[caudaRio++] = i;
      }
    }
  }

  while (cabRio < caudaRio) {
    const cur = filaRio[cabRio++];
    const cx = cur % dim;
    const cz = (cur - cx) / dim;
    const proxDist = distMargemRio[cur] + 1;
    for (let d = 0; d < 4; d++) {
      const nx = cx + DX4[d];
      const nz = cz + DZ4[d];
      if (nx < 0 || nz < 0 || nx >= dim || nz >= dim) continue;
      const ni = nz * dim + nx;
      if (distMargemRio[ni] !== -1) continue;
      const taN = tipoAgua[ni];
      if (taN !== AGUA_RIO && taN !== AGUA_FOZ) continue;
      distMargemRio[ni] = proxDist;
      filaRio[caudaRio++] = ni;
    }
  }

  for (let lz = 1; lz < dim - 1; lz++) {
    const row = lz * dim;
    for (let lx = 1; lx < dim - 1; lx++) {
      const i = row + lx;
      const ta = tipoAgua[i];
      if (ta !== AGUA_RIO && ta !== AGUA_LAGOA && ta !== AGUA_OASIS) continue;
      if (ta === AGUA_RIO) {
        const profAlvo = distMargemRio[i] >= 1 ? distMargemRio[i] : 1;
        lajes[i] = Math.max(0, aguaLajes[i] - profAlvo);
      } else {
        const maxBed = Math.max(0, aguaLajes[i] - 1);
        if (lajes[i] > maxBed) lajes[i] = maxBed;
      }
    }
  }

  // 6. Marca margens imediatas de rios e lagoas (sem jamais elevar blocos de terra acima da margem natural!)
  for (let lz = 1; lz < dim - 1; lz++) {
    const row = lz * dim;
    for (let lx = 1; lx < dim - 1; lx++) {
      const i = row + lx;
      if (tipoAgua[i] !== AGUA_NENHUMA) continue;
      let pertoRio = false;
      let pertoLagoa = false;
      for (let d = 0; d < 4; d++) {
        const ni = i + DX4[d] + DZ4[d] * dim;
        const taV = tipoAgua[ni];
        if (taV === AGUA_RIO || taV === AGUA_FOZ) pertoRio = true;
        if (taV === AGUA_LAGOA || taV === AGUA_OASIS) pertoLagoa = true;
      }
      if (pertoRio) ehMargemRio[i] = 1;
      if (pertoLagoa) ehMargemLagoa[i] = 1;
    }
  }

  // 7. Marca fozes adicionais e classifica corredeiras / cachoeiras pela diferença real de blocos de água
  for (let lz = 1; lz < dim - 1; lz++) {
    const row = lz * dim;
    for (let lx = 1; lx < dim - 1; lx++) {
      const i = row + lx;
      const ta = tipoAgua[i];
      if (ta !== AGUA_RIO && ta !== AGUA_LAGOA && ta !== AGUA_OASIS) continue;

      const hA = aguaLajes[i];
      let tocaMar = false;
      let maiorQueda = 0;
      for (let d = 0; d < 4; d++) {
        const ni = i + DX4[d] + DZ4[d] * dim;
        const taV = tipoAgua[ni];
        if (taV === AGUA_MAR) {
          tocaMar = true;
        }
        if (taV !== AGUA_NENHUMA) {
          const queda = hA - (taV === AGUA_MAR ? 0 : aguaLajes[ni]);
          if (queda > maiorQueda) maiorQueda = queda;
        }
      }
      if (ta === AGUA_RIO && tocaMar) {
        tipoAgua[i] = AGUA_FOZ;
        aguaLajes[i] = 0;
      } else if (maiorQueda >= LIMITE_RAMPA + 1) {
        ehCachoeiraTopo[i] = 1;
      } else if (maiorQueda >= 2) {
        ehCorredeira[i] = 1;
      }
    }
  }

  // 8. Transformadas de distância estritamente LOCAIS no halo (16 + 2H)²
  const distMar = transformadaDistancia(dim, dim, (i) => tipoAgua[i] === AGUA_MAR || tipoAgua[i] === AGUA_FOZ);
  const distRio = transformadaDistancia(dim, dim, (i) => tipoAgua[i] === AGUA_RIO || tipoAgua[i] === AGUA_FOZ);
  const distAgua = transformadaDistancia(dim, dim, (i) => tipoAgua[i] !== AGUA_NENHUMA);
  const distMargemLagoa = transformadaDistancia(
    dim,
    dim,
    (i) => tipoAgua[i] !== AGUA_LAGOA && tipoAgua[i] !== AGUA_OASIS,
  );

  return {
    tipoAgua,
    aguaLajes,
    leitoLajes,
    rimMinLajes,
    ehNascente,
    ehAnelNascente,
    fluxo,
    fluxoDirX,
    fluxoDirY,
    ehCachoeiraTopo,
    ehCachoeiraBase,
    ehCorredeira,
    ehMargemRio,
    ehMargemLagoa,
    ehPatamarAgua,
    distMar,
    distAgua,
    distRio,
    distMargemLagoa,
  };
}
