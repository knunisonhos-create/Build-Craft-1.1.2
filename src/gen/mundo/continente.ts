/**
 * Gerador puro e determinístico de um grande continente finito com formato
 * orgânico aleatório (harmônicos radiais + alongamento + warping de costa),
 * cercado por ilhas satélites e mar aberto além delas.
 *
 * Garante que pelo menos 20 biomas distintos apareçam no continente
 * (na prática, todos os 22 biomas interiores + faixa costeira costa_dunas = 23).
 */

import {
  CENTRO_CONTINENTE_X,
  CENTRO_CONTINENTE_Z,
  FAIXA_BORDA_OCEANO,
  MUNDO_MAX_X,
  MUNDO_MAX_Z,
  MUNDO_METADE_BLOCOS,
  MUNDO_MIN_X,
  MUNDO_MIN_Z,
} from '../../tipos';
import { RuidoSimplex2D, clamp, hashSeed } from '../ruido';
import {
  LIMITES_ALTURA_BIOMA,
  PERFIS_COM_BARRANCO,
  hash3D,
  type AncoraBioma,
  type HarmonicaContorno,
  type IlhaMacro,
  type MacicoTectonico,
  type PerfilMacico,
} from './macrocelulas';

import {
  BIOMA_MANGUEZAL,
  BIOMA_OASIS_TROPICAL,
  BIOMA_PICO_ALPINO,
  VIZINHOS_BIOMAS,
} from './regrasBiomas';

export { CENTRO_CONTINENTE_X, CENTRO_CONTINENTE_Z };

/** Faixa de raio médio do continente em tiles (com ilhas satélites ≈ 8.000 × 8.000 tiles de terra). */
export const RAIO_CONTINENTE_MIN = 2050;
export const RAIO_CONTINENTE_MAX = 2350;

/** Quantidade mínima exigida de biomas distintos sobre o continente. */
export const MIN_BIOMAS_CONTINENTE = 20;

/**
 * Os 23 biomas interiores usados como âncoras iniciais no continente.
 * Exclui 8 (costa_dunas, faixa litorânea) e 19 (oasis_tropical, gerado por último
 * como pequena mancha dentro de deserto ou dunas conforme Regra 4 do Guia de Biomas).
 */
export const BIOMAS_CONTINENTE_INTERIORES: readonly number[] = [
  0,  // floresta_temperada
  1,  // floresta_tropical
  2,  // savana
  3,  // deserto
  4,  // planicie
  5,  // pantano
  6,  // taiga
  7,  // montanha_roxa
  9,  // floresta_outonal
  10, // floresta_bambu
  11, // manguezal (posicionado no litoral quente e úmido)
  12, // tundra
  13, // geleira
  14, // floresta_nevada (taiga nevada)
  15, // estepe
  16, // chapada
  17, // canion_vermelho
  18, // deserto_salgado (salar)
  20, // pradaria_florida
  21, // pico_alpino (mantido no interior longe do mar)
  22, // terras_vulcanicas
  23, // floresta_sombria
  24, // dunas_deserto
];

/**
 * Índice climático alinhado às 5 faixas sobrepostas do Guia de Biomas
 * (0 = sul polar/frio, 1 = norte tropical/quente) para ordenar âncoras do continente.
 */
const ORDEM_CLIMATICA_BIOMA: Readonly<Record<number, number>> = {
  // Polar (lat 0.82–1.00 -> ordem 0.00–0.18)
  13: 0.03, // geleira
  12: 0.09, // tundra
  14: 0.14, // floresta_nevada (taiga nevada)
  21: 0.17, // pico_alpino (interior frio/alto)
  // Fria (lat 0.65–0.85 -> ordem 0.15–0.35)
  6:  0.22, // taiga
  23: 0.28, // floresta_sombria
  15: 0.34, // estepe (separador frio/temperado/árido)
  // Temperada (lat 0.40–0.70 -> ordem 0.30–0.60)
  7:  0.39, // montanha_roxa
  9:  0.43, // floresta_outonal
  0:  0.47, // floresta_temperada
  20: 0.51, // pradaria_florida
  4:  0.54, // planicie
  10: 0.58, // floresta_bambu
  // Árida (lat 0.20–0.45 -> ordem 0.55–0.80)
  16: 0.62, // chapada
  17: 0.66, // canion_vermelho
  18: 0.70, // deserto_salgado (salar)
  3:  0.74, // deserto
  24: 0.78, // dunas_deserto
  22: 0.80, // terras_vulcanicas (adjacente a deserto/savana/tropical/montanha)
  // Tropical (lat 0.00–0.25 -> ordem 0.75–1.00)
  2:  0.84, // savana
  5:  0.88, // pantano
  1:  0.93, // floresta_tropical
  11: 0.97, // manguezal (litoral quente e úmido)
  19: 0.76, // oasis_tropical (apenas referência climática; gerado por último)
};

/** Ajustes suaves de temperatura e umidade por bioma para coerência física e neve correta. */
const CLIMA_BIOMA_OFFSET: Readonly<Record<number, readonly [number, number]>> = {
  0:  [-0.02, 0.06],
  1:  [0.16, 0.24],
  2:  [0.18, -0.18],
  3:  [0.28, -0.34],
  4:  [0.02, -0.06],
  5:  [0.08, 0.32],
  6:  [-0.24, 0.02],
  7:  [-0.08, 0.02],
  9:  [-0.05, 0.02],
  10: [0.10, 0.18],
  11: [0.16, 0.32],
  12: [-0.30, -0.08],
  13: [-0.42, 0.10],
  14: [-0.32, 0.08],
  15: [-0.08, -0.22],
  16: [0.16, -0.14],
  17: [0.24, -0.28],
  18: [0.22, -0.32],
  19: [0.16, 0.18],
  20: [0.02, 0.04],
  21: [-0.26, 0.08],
  22: [0.18, -0.16],
  23: [-0.08, 0.16],
  24: [0.34, -0.40],
};

export interface MundoContinenteGerado {
  continente: IlhaMacro;
  ilhasSatelite: IlhaMacro[];
  /** Lista unificada [continente, ...ilhasSatelite]. */
  todasMassas: IlhaMacro[];
  /** Ponto sugerido de spawn dentro do biomaInicial escolhido. */
  spawnSugerido: [number, number];
  /** Limites globais (com folga oceânica) cobrindo continente + ilhas satélites. */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

/** Gera harmônicos radiais aleatórios para criar penínsulas, baías e golfos únicos por seed. */
export function gerarHarmonicosContinente(seedNum: number): HarmonicaContorno[] {
  const freqs = [2, 3, 4, 5, 7];
  const ampsBase = [0.16, 0.13, 0.10, 0.075, 0.045];
  return freqs.map((freq, i) => ({
    freq,
    amp: ampsBase[i] * (0.62 + hash3D(i, 17, 29, seedNum) * 0.72),
    fase: hash3D(i, 41, 59, seedNum) * Math.PI * 2,
  }));
}

/** Fator radial ∈ [0.58, 1.46] do contorno do continente para o ângulo polar `theta`. */
export function avaliarFatorRadialContinente(
  theta: number,
  harmonicos?: readonly HarmonicaContorno[],
): number {
  if (!harmonicos || harmonicos.length === 0) return 1;
  let soma = 0;
  for (let i = 0; i < harmonicos.length; i++) {
    const h = harmonicos[i];
    soma += Math.sin(h.freq * theta + h.fase) * h.amp;
  }
  return clamp(1.0 + soma, 0.58, 1.46);
}

function escolherPerfilPorBioma(biomaLocal: number, seedM: number, idx: number): PerfilMacico {
  const r = hash3D(idx, 103, 199, seedM);
  if (biomaLocal === 16 || biomaLocal === 17) {
    if (r < 0.38) return 'mesa_plato';
    if (r < 0.72) return 'canion_fendido';
    if (r < 0.90) return 'cordilheira_degraus';
    return 'serra_crista';
  }
  if (biomaLocal === 22) {
    return 'pico_vulcanico';
  }
  if (biomaLocal === 24) {
    return r < 0.72 ? 'macico_arredondado' : 'cordilheira_degraus';
  }
  if (biomaLocal === 3 || biomaLocal === 2 || biomaLocal === 18) {
    if (r < 0.30) return 'mesa_plato';
    if (r < 0.52) return 'canion_fendido';
    if (r < 0.72) return 'cordilheira_degraus';
    return 'macico_arredondado';
  }
  if (biomaLocal === 7 || biomaLocal === 21 || biomaLocal === 13) {
    if (r < 0.28) return 'serra_crista';
    if (r < 0.48) return 'cordilheira_degraus';
    if (r < 0.66) return 'macico_arredondado';
    if (r < 0.82) return 'canion_fendido';
    if (r < 0.92) return 'mesa_plato';
    return 'pico_vulcanico';
  }
  if (r < 0.34) return 'macico_arredondado';
  if (r < 0.56) return 'serra_crista';
  if (r < 0.74) return 'cordilheira_degraus';
  if (r < 0.88) return 'mesa_plato';
  if (r < 0.96) return 'canion_fendido';
  return 'pico_vulcanico';
}

function criarMacicoParaAncora(
  ilhaId: number,
  ancora: AncoraBioma,
  id: number,
  raioMassa: number,
  ehContinente: boolean,
  ehGrande: boolean,
  fatorRelevo: number,
  seedBase: number,
): MacicoTectonico {
  const seedM = (seedBase ^ Math.imul(id + 1, 0x9e3779b1)) >>> 0;
  const bLocal = ancora.bioma;
  const [minH, maxHBase, maxHRaro] = LIMITES_ALTURA_BIOMA[bLocal] ?? [8, 24, 30];

  const angPos = hash3D(id, 43, 53, seedM) * Math.PI * 2;
  const distAnc = hash3D(id, 67, 79, seedM) * (ehContinente ? 85 : raioMassa * 0.22);
  const mx0 = ancora.x + Math.cos(angPos) * distAnc;
  const mz0 = ancora.z + Math.sin(angPos) * distAnc;

  const perfil = escolherPerfilPorBioma(bLocal, seedM, id);
  const temBarranco = PERFIS_COM_BARRANCO.has(perfil);

  const podeGigante = ehGrande && (bLocal === 7 || bLocal === 21 || bLocal === 22 || bLocal === 6 || bLocal === 14);
  const ehGigante100 = podeGigante && hash3D(id, 211, 307, seedM) < (bLocal === 7 || bLocal === 21 ? 0.28 : 0.12);

  let H: number;
  if (ehGigante100) {
    H = 86 + hash3D(id, 401, 509, seedM) * 14;
  } else if (!ehGrande) {
    H = Math.min(18, minH * 0.45 + hash3D(id, 127, 131, seedM) * (maxHBase * 0.36)) * fatorRelevo;
  } else {
    const tH = hash3D(id, 127, 131, seedM);
    H = (minH + Math.pow(tH, 1.1) * (maxHBase - minH)) * (0.72 + fatorRelevo * 0.28);
    H = Math.min(H, maxHRaro);
  }

  const fatorRaioMin = temBarranco ? 1.32 : 2.08;
  const raioMaxPermitido = ehContinente ? 195 : Math.max(26, raioMassa * 0.62);
  const hMaxPermitido = raioMaxPermitido / fatorRaioMin;
  if (H > hMaxPermitido) H = Math.max(4, hMaxPermitido);

  const rExtra = 1.0 + hash3D(id, 149, 163, seedM) * 0.38;
  const raioBase = Math.max(26, Math.min(raioMaxPermitido * 1.12, H * fatorRaioMin * rExtra));

  const angEsp = hash3D(id, 173, 181, seedM) * Math.PI * 2;
  const comprimento =
    perfil === 'pico_vulcanico' || perfil === 'macico_arredondado'
      ? raioBase * (0.22 + hash3D(id, 191, 197, seedM) * 0.42)
      : raioBase * (0.55 + hash3D(id, 191, 197, seedM) * 0.85);
  const halfL = comprimento * 0.5;
  const dx = Math.cos(angEsp) * halfL;
  const dz = Math.sin(angEsp) * halfL;

  const x0 = mx0 - dx;
  const z0 = mz0 - dz;
  const x1 = mx0 + dx;
  const z1 = mz0 + dz;
  const pad = raioBase * 1.3;

  return {
    id,
    ilhaId,
    perfil,
    x0,
    z0,
    x1,
    z1,
    comprimento,
    alturaBlocos: Math.max(3, Math.min(100, H)),
    raioBase,
    ehGigante100,
    seedMacico: seedM,
    patamares: hash3D(id, 227, 233, seedM) > 0.45 ? 3 : 2,
    perpX: -Math.sin(angEsp),
    perpZ: Math.cos(angEsp),
    minX: Math.min(x0, x1) - pad,
    maxX: Math.max(x0, x1) + pad,
    minZ: Math.min(z0, z1) - pad,
    maxZ: Math.max(z0, z1) + pad,
  };
}

function escolherBiomaPorClima(
  climaAlvo: number,
  seedNum: number,
  idx: number,
  candidatos: readonly number[] = BIOMAS_CONTINENTE_INTERIORES,
  evitar?: number,
): number {
  const ordenados = [...candidatos]
    .filter((b) => b !== evitar)
    .sort((a, b) => {
      const da = Math.abs((ORDEM_CLIMATICA_BIOMA[a] ?? 0.5) - climaAlvo);
      const db = Math.abs((ORDEM_CLIMATICA_BIOMA[b] ?? 0.5) - climaAlvo);
      return da - db;
    });
  if (ordenados.length === 0) return candidatos[0] ?? 0;
  const top = Math.min(4, ordenados.length);
  return ordenados[Math.floor(hash3D(idx, 71, 97, seedNum) * top) % top];
}

/**
 * Gera o único continente grande aleatório + 12..18 ilhas satélites ao redor,
 * garantindo a presença de todos os 22 biomas interiores (+ costa_dunas = 23).
 */
export function gerarMundoContinente(
  seedNum: number,
  tempGlobal = 0,
  umidGlobal = 0,
  direcaoVento = 40,
  biomaInicial?: number,
): MundoContinenteGerado {
  const seedCont = (seedNum ^ 0x9b4f21a3) >>> 0;
  const cx = CENTRO_CONTINENTE_X;
  const cz = CENTRO_CONTINENTE_Z;
  const raio =
    RAIO_CONTINENTE_MIN +
    hash3D(1, 3, 5, seedCont) * (RAIO_CONTINENTE_MAX - RAIO_CONTINENTE_MIN);

  const rot = hash3D(2, 13, 29, seedCont) * Math.PI * 2;
  const escalaX = 0.86 + hash3D(3, 31, 47, seedCont) * 0.34;
  const escalaZ = 0.86 + hash3D(4, 53, 59, seedCont) * 0.34;
  const cosRot = Math.cos(rot);
  const sinRot = Math.sin(rot);
  const harmonicosContorno = gerarHarmonicosContinente(seedCont);

  const biomaIniEfetivo =
    biomaInicial !== undefined && BIOMAS_CONTINENTE_INTERIORES.includes(biomaInicial)
      ? biomaInicial
      : 0;

  // Gera 28 posições internas bem espalhadas dentro do contorno orgânico do continente
  // usando espiral áurea (filotaxia) + jitter determinístico.
  // Eixo climático FIXO: Norte (-Z) quente -> Sul (+Z) frio.
  const totalAncoras = 28;
  const posicoes: Array<{ x: number; z: number; dist: number; climProj: number }> = [];
  const eixoCX = 0;
  const eixoCZ = -1;
  const angBase = hash3D(11, 23, 43, seedCont) * Math.PI * 2;

  for (let i = 0; i < totalAncoras; i++) {
    const t = i / (totalAncoras - 1);
    const angLocal = angBase + i * 2.3999632297 + (hash3D(i, 101, 107, seedCont) - 0.5) * 0.28;
    const rHarm = avaliarFatorRadialContinente(angLocal, harmonicosContorno);
    // Distribui até ~62% do raio efetivo no ângulo -> sempre bem dentro da terra firme!
    const fracRaio =
      i === 0
        ? 0.04 + hash3D(i, 113, 127, seedCont) * 0.05
        : (0.16 + Math.sqrt(t) * 0.46) * (0.90 + hash3D(i, 113, 127, seedCont) * 0.16);
    const rDist = raio * rHarm * Math.min(0.66, fracRaio);
    const lx = Math.cos(angLocal) * rDist * escalaX;
    const lz = Math.sin(angLocal) * rDist * escalaZ;
    // Rotaciona de volta para espaço de mundo (mesma transformação inversa de ilhas.ts)
    const wx = cx + (lx * cosRot - lz * sinRot);
    const wz = cz + (lx * sinRot + lz * cosRot);
    const climProj = (wx - cx) * eixoCX + (wz - cz) * eixoCZ;
    posicoes.push({ x: wx, z: wz, dist: rDist, climProj });
  }

  // Ordena TODOS os 24 biomas interiores do mais frio (Sul) ao mais quente (Norte)
  const biomasOrdenados = [...BIOMAS_CONTINENTE_INTERIORES].sort((a, b) => {
    const ca = (ORDEM_CLIMATICA_BIOMA[a] ?? 0.5) + (hash3D(a, 151, 157, seedCont) - 0.5) * 0.05;
    const cb = (ORDEM_CLIMATICA_BIOMA[b] ?? 0.5) + (hash3D(b, 151, 157, seedCont) - 0.5) * 0.05;
    return ca - cb;
  });

  // Ordena as 28 posições do Sul (climProj menor = mais frio) para o Norte (climProj maior = mais quente)
  const indicesOrdenados = Array.from({ length: totalAncoras }, (_, k) => k);
  indicesOrdenados.sort((ia, ib) => posicoes[ia].climProj - posicoes[ib].climProj);
  const minProj = posicoes[indicesOrdenados[0]].climProj;
  const maxProj = posicoes[indicesOrdenados[totalAncoras - 1]].climProj;
  const spanProj = Math.max(1, maxProj - minProj);

  const biomaPorPosicao = new Int16Array(totalAncoras);
  const nSlots = indicesOrdenados.length; // 28
  const usados = new Set<number>();

  // Distribui os 24 biomas em ordem ESTRITAMENTE monotônica Sul (frio) -> Norte (quente),
  // deslocados pela temperatura global da ilha (ilha quente abre slots extras quentes ao sul;
  // ilha fria abre slots extras frios ao norte, sem jamais inverter um deserto com bioma mais frio).
  const totalBiomas = biomasOrdenados.length;
  let slotMin = 0;
  for (let k = 0; k < totalBiomas; k++) {
    const b = biomasOrdenados[k];
    const ordem = ORDEM_CLIMATICA_BIOMA[b] ?? 0.5;
    const restantes = totalBiomas - 1 - k;
    const slotMax = nSlots - 1 - restantes;
    const fracAlvo = clamp(ordem - tempGlobal * 0.35, 0, 1);
    const slotDesejado = Math.round(fracAlvo * (nSlots - 1));
    const slotEscolhido = clamp(slotDesejado, slotMin, slotMax);
    const posIdx = indicesOrdenados[slotEscolhido];
    usados.add(posIdx);
    biomaPorPosicao[posIdx] = b;
    slotMin = slotEscolhido + 1;
  }

  // Preenche as 4 âncoras extras com biomas compatíveis com a latitude e temperatura global
  for (let i = 0; i < totalAncoras; i++) {
    if (!usados.has(i)) {
      const latFrac = clamp((posicoes[i].climProj - minProj) / spanProj, 0, 1);
      const climaAlvo = clamp(latFrac + tempGlobal * 0.35, 0.02, 0.99);
      biomaPorPosicao[i] = escolherBiomaPorClima(climaAlvo, seedCont ^ 0x4d3c2b1a, i);
    }
  }

  const ancoras: AncoraBioma[] = [];
  let idxSpawn = 0;
  for (let i = 0; i < totalAncoras; i++) {
    const b = biomaPorPosicao[i];
    if (b === biomaIniEfetivo) {
      idxSpawn = i;
    }
    let ax = posicoes[i].x;
    let az = posicoes[i].z;

    // Regra 2: mantém Pico Alpino bem afastado da costa (<= 45% do raio efetivo)
    if (b === BIOMA_PICO_ALPINO) {
      const dxC = ax - cx;
      const dzC = az - cz;
      const distC = Math.hypot(dxC, dzC);
      const maxDistAlpino = raio * 0.45 * Math.min(escalaX, escalaZ);
      if (distC > maxDistAlpino && distC > 1) {
        const s = maxDistAlpino / distC;
        ax = cx + dxC * s;
        az = cz + dzC * s;
      }
    }

    const [tOff, uOff] = CLIMA_BIOMA_OFFSET[b] ?? [0, 0];
    ancoras.push({
      x: ax,
      z: az,
      bioma: b,
      tempOffset: tOff + (hash3D(i, 163, 167, seedCont) - 0.5) * 0.04,
      umidOffset: uOff + (hash3D(i, 173, 179, seedCont) - 0.5) * 0.06,
    });
  }

  const ventoRad = (direcaoVento * Math.PI) / 180;
  const fatorRelevoCont = 0.84 + hash3D(5, 6, 7, seedCont) * 0.16;

  // Cria 1 maciço por âncora (garante mesas em chapadas/cânions, picos em montanhas/vulcões, relevo variado)
  const macicos: MacicoTectonico[] = [];
  for (let i = 0; i < ancoras.length; i++) {
    macicos.push(
      criarMacicoParaAncora(
        1,
        ancoras[i],
        i,
        raio,
        true,
        true,
        fatorRelevoCont,
        seedCont,
      ),
    );
  }

  const maxEsc = Math.max(escalaX, escalaZ);
  const padCont = raio * maxEsc * 1.56 + 150;
  const continente: IlhaMacro = {
    id: 1,
    mx: 0,
    mz: 0,
    cx,
    cz,
    raio,
    escalaX,
    escalaZ,
    cosRot,
    sinRot,
    ehGrande: true,
    ehContinente: true,
    harmonicosContorno,
    tempBase: clamp(0.50 + tempGlobal * 0.45, 0.10, 0.90),
    umidBase: clamp(0.52 + umidGlobal * 0.45, 0.12, 0.90),
    ventoCos: Math.cos(ventoRad),
    ventoSin: Math.sin(ventoRad),
    fatorRelevo: fatorRelevoCont,
    biomaDominante: biomaIniEfetivo,
    biomasSecundarios: BIOMAS_CONTINENTE_INTERIORES.filter((b) => b !== biomaIniEfetivo),
    ancoras,
    macicos,
    minX: cx - padCont,
    maxX: cx + padCont,
    minZ: cz - padCont,
    maxZ: cz + padCont,
    seedIlha: seedCont,
  };

  // Ilhas satélites ao redor do continente (12..18 ilhas de tamanhos variados)
  const numIlhas = 12 + Math.floor(hash3D(33, 44, 55, seedCont) * 7);
  const ilhasSatelite: IlhaMacro[] = [];
  let minXGlobal = continente.minX;
  let maxXGlobal = continente.maxX;
  let minZGlobal = continente.minZ;
  let maxZGlobal = continente.maxZ;

  for (let i = 0; i < numIlhas; i++) {
    const seedIlha = (hashSeed(`${seedNum}:sat:${i}`) ^ 0x85ebca6b) >>> 0;
    const angBaseSat = (i / numIlhas) * Math.PI * 2 + (hash3D(i, 19, 23, seedIlha) - 0.5) * 0.34;
    const diametro = 260 + hash3D(i, 29, 31, seedIlha) * 320; // 260..580 tiles
    const rIlha = diametro * 0.5;

    // Canal oceânico natural entre o continente e a ilha (150..340 tiles, sempre cruzável com limite de 500 tiles da costa)
    const folgaCanal = 150 + hash3D(i, 37, 41, seedIlha) * 190;
    const rotI = hash3D(i, 43, 47, seedIlha) * Math.PI * 2;
    const escIX = 0.78 + hash3D(i, 53, 59, seedIlha) * 0.44;
    const escIZ = 0.78 + hash3D(i, 61, 67, seedIlha) * 0.44;
    const padI = rIlha * Math.max(escIX, escIZ) * 1.48 + 90;
    const limSat = MUNDO_METADE_BLOCOS - FAIXA_BORDA_OCEANO - padI;

    // Tenta ângulo original e, se uma península empurrar para a faixa de borda, desloca suavemente para uma baía vizinha
    let icx = cx;
    let icz = cz;
    let dentroLimSat = false;
    const desviosAng = [0, 0.22, -0.22, 0.44, -0.44, 0.68, -0.68, 0.96, -0.96, 1.3, -1.3];
    for (const dAng of desviosAng) {
      const ang = angBaseSat + dAng;
      const rHarm = avaliarFatorRadialContinente(ang, harmonicosContorno);
      const distLocal = raio * rHarm + rIlha + folgaCanal;
      const lx = Math.cos(ang) * distLocal * escalaX;
      const lz = Math.sin(ang) * distLocal * escalaZ;
      const candX = cx + (lx * cosRot - lz * sinRot);
      const candZ = cz + (lx * sinRot + lz * cosRot);
      if (Math.abs(candX - cx) <= limSat && Math.abs(candZ - cz) <= limSat) {
        icx = candX;
        icz = candZ;
        dentroLimSat = true;
        break;
      }
    }
    // Se ainda assim todas as direções próximas passarem da borda, ajusta radialmente para caber dentro de limSat
    if (!dentroLimSat && limSat > 0) {
      const rHarm = avaliarFatorRadialContinente(angBaseSat, harmonicosContorno);
      const distLocal = raio * rHarm + rIlha + folgaCanal;
      const lx = Math.cos(angBaseSat) * distLocal * escalaX;
      const lz = Math.sin(angBaseSat) * distLocal * escalaZ;
      const candX = cx + (lx * cosRot - lz * sinRot);
      const candZ = cz + (lx * sinRot + lz * cosRot);
      const maxD = Math.max(Math.abs(candX - cx), Math.abs(candZ - cz), 1);
      const escLim = Math.min(1, limSat / maxD);
      icx = cx + (candX - cx) * escLim;
      icz = cz + (candZ - cz) * escLim;
      dentroLimSat = true;
    }
    if (!dentroLimSat) {
      continue;
    }

    // Escolhe biomas da ilha satélite respeitando a latitude (Norte quente, Sul frio) e tempGlobal
    const latSat = clamp((cz - icz) / Math.max(1, raio * maxEsc * 1.15), -1, 1);
    const climaSat = clamp(0.5 + latSat * 0.48 + tempGlobal * 0.30, 0.02, 0.99);
    const biomaDom = escolherBiomaPorClima(climaSat, seedIlha, i);
    const [tOff, uOff] = CLIMA_BIOMA_OFFSET[biomaDom] ?? [0, 0];
    const ehGrandeIlha = diametro >= 290;
    const numAnc = ehGrandeIlha ? 2 : 1;
    const ancorasIlha: AncoraBioma[] = [
      {
        x: icx,
        z: icz,
        bioma: biomaDom,
        tempOffset: tOff,
        umidOffset: uOff,
      },
    ];
    const secundarios: number[] = [];
    if (numAnc === 2) {
      const vizCompat = (VIZINHOS_BIOMAS[biomaDom] ?? []).filter(
        (b) => b !== 8 && b !== BIOMA_OASIS_TROPICAL && b !== BIOMA_MANGUEZAL && b !== biomaDom,
      );
      const b2 =
        vizCompat.length > 0
          ? escolherBiomaPorClima(climaSat, seedIlha ^ 0x517cc1b7, i + 17, vizCompat, biomaDom)
          : escolherBiomaPorClima(climaSat, seedIlha ^ 0x517cc1b7, i + 17, BIOMAS_CONTINENTE_INTERIORES, biomaDom);
      secundarios.push(b2);
      const [t2, u2] = CLIMA_BIOMA_OFFSET[b2] ?? [0, 0];
      const ang2 = hash3D(i, 97, 101, seedIlha) * Math.PI * 2;
      ancorasIlha.push({
        x: icx + Math.cos(ang2) * rIlha * 0.38,
        z: icz + Math.sin(ang2) * rIlha * 0.38,
        bioma: b2,
        tempOffset: t2,
        umidOffset: u2,
      });
    }

    const macicosIlha: MacicoTectonico[] = [];
    for (let k = 0; k < ancorasIlha.length; k++) {
      macicosIlha.push(
        criarMacicoParaAncora(
          i + 2,
          ancorasIlha[k],
          k,
          rIlha,
          false,
          ehGrandeIlha,
          0.62 + hash3D(i, 103, 107, seedIlha) * 0.28,
          seedIlha,
        ),
      );
    }
    const ilha: IlhaMacro = {
      id: i + 2,
      mx: 0,
      mz: 0,
      cx: icx,
      cz: icz,
      raio: rIlha,
      escalaX: escIX,
      escalaZ: escIZ,
      cosRot: Math.cos(rotI),
      sinRot: Math.sin(rotI),
      ehGrande: ehGrandeIlha,
      tempBase: clamp(0.50 + tempGlobal * 0.4, 0.08, 0.92),
      umidBase: clamp(0.54 + umidGlobal * 0.4, 0.12, 0.92),
      ventoCos: Math.cos(ventoRad),
      ventoSin: Math.sin(ventoRad),
      fatorRelevo: 0.65,
      biomaDominante: biomaDom,
      biomasSecundarios: secundarios,
      ancoras: ancorasIlha,
      macicos: macicosIlha,
      minX: icx - padI,
      maxX: icx + padI,
      minZ: icz - padI,
      maxZ: icz + padI,
      seedIlha,
    };
    ilhasSatelite.push(ilha);
    minXGlobal = Math.min(minXGlobal, ilha.minX);
    maxXGlobal = Math.max(maxXGlobal, ilha.maxX);
    minZGlobal = Math.min(minZGlobal, ilha.minZ);
    maxZGlobal = Math.max(maxZGlobal, ilha.maxZ);
  }

  return {
    continente,
    ilhasSatelite,
    todasMassas: [continente, ...ilhasSatelite],
    spawnSugerido: [Math.round(ancoras[idxSpawn].x), Math.round(ancoras[idxSpawn].z)],
    bounds: {
      minX: Math.max(MUNDO_MIN_X, minXGlobal - 120),
      maxX: Math.min(MUNDO_MAX_X, maxXGlobal + 120),
      minZ: Math.max(MUNDO_MIN_Z, minZGlobal - 120),
      maxZ: Math.min(MUNDO_MAX_Z, maxZGlobal + 120),
    },
  };
}

/** Cria uma instância leve de ruído para avaliar contornos fora do worker se necessário. */
export function criarRuidoContinente(seedNum: number): RuidoSimplex2D {
  return new RuidoSimplex2D((seedNum ^ 0x41a7e291) >>> 0);
}
