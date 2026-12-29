/**
 * Lógica pura (sem Three.js) das Zonas de Perigo (ameaça 1 e 2), placas de aviso
 * e itens únicos dos esqueletos caídos.
 *
 * Convenção de direção (coincide com src/ui/Minimapa.tsx):
 *   -Z = norte (cima no minimapa)
 *   +Z = sul (baixo no minimapa)
 *   +X = leste (direita no minimapa)
 *   -X = oeste (esquerda no minimapa)
 */

import {
  MUNDO_MAX_X,
  MUNDO_MAX_Z,
  MUNDO_MIN_X,
  MUNDO_MIN_Z,
  type EstradaSerializada,
  type ParametrosGeracao,
} from '../tipos';
import { avaliarBiomaAncoras } from '../gen/mundo/biomasIlha';
import { avaliarCampoRio } from '../gen/mundo/campoRios';
import { avaliarEnvelopeNoPonto } from '../gen/mundo/envelope';
import { avaliarIlhasNoPonto } from '../gen/mundo/ilhas';
import {
  criarContextoGeracaoMundo,
  type ContextoGeracaoMundo,
} from '../gen/mundo/alturaChunk';
import { hashSeed } from '../gen/ruido';
import {
  DANO_BASE_MINIMO_CORROMPIDO,
  MULTIPLICADOR_DANO_CORROMPIDO,
} from './cristalSombrioLogica';
import type { TipoItemId } from './inventarioLogica';

export type NivelAmeaca = 0 | 1 | 2;
export type DirecaoCardeal = 'norte' | 'sul' | 'leste' | 'oeste';

export const TOTAL_ZONAS_PERIGO = 200;
export const TOTAL_ZONAS_AMEACA_1 = 140;
export const TOTAL_ZONAS_AMEACA_2 = 60;
export const LADO_ZONA_PERIGO = 250;
export const MEIO_LADO_ZONA_PERIGO = LADO_ZONA_PERIGO / 2;
export const MEIO_LADO_ZONA_SEGURA_SPAWN = 375; // 750 × 750 centrado no início
export const DIST_MIN_AMEACA_2_SPAWN = 1500;
export const DIST_MAX_PLACA_BORDA = 20;
export const RAIO_PROTEC_VILA_PADRAO = 45;
export const RAIO_PROTEC_ESTRUTURA_PADRAO = 30;
export const MULT_VIDA_AMEACA_1 = 1.5;
export const MULT_DANO_AMEACA_1 = 1.5;
export const MULT_VIDA_AMEACA_2 = 2;
export const MULT_DANO_AMEACA_2 = 2;

export const TAMANHO_CELULA_INDICE_ZONAS = 250;
export const TAMANHO_CELULA_INDICE_PLACAS = 64;

export interface ItemLootEsqueleto {
  itemId: TipoItemId;
  quantidade: number;
}

export interface PlacaZonaPerigo {
  id: string;
  zonaId: string;
  mundoX: number;
  mundoZ: number;
  ameaca: 1 | 2;
  direcao: DirecaoCardeal;
  mensagem: string;
  esqueletoX: number;
  esqueletoZ: number;
  loot: ItemLootEsqueleto;
}

export interface ZonaPerigo {
  id: string;
  ameaca: 1 | 2;
  centroX: number;
  centroZ: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  placa: PlacaZonaPerigo;
}

export interface PontoProtegidoZona {
  x: number;
  z: number;
  raio?: number;
}

export interface OpcoesGerarZonasPerigo {
  parametros: ParametrosGeracao;
  spawnX: number;
  spawnZ: number;
  vilas?: ReadonlyArray<PontoProtegidoZona>;
  estruturas?: ReadonlyArray<PontoProtegidoZona>;
  /** Estradas do mundo: quando informadas, posiciona as zonas ao lado ou sobre elas com placas na margem seca antes da entrada. */
  estradas?: ReadonlyArray<EstradaSerializada>;
  /** Amostrador opcional (para testes unitários rápidos e determinísticos). */
  ehTerraSeca?: (mundoX: number, mundoZ: number) => boolean;
  /** Sobrescreve os limites do mundo (apenas para testes). */
  limitesMundo?: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export interface RelatorioZonasPerigo {
  zonas: ZonaPerigo[];
  totalColocadas: number;
  totalAmeaca1: number;
  totalAmeaca2: number;
  metaTotal: number;
  couberamTodas: boolean;
  aviso?: string;
}

export interface IndiceZonasPerigo {
  zonas: readonly ZonaPerigo[];
  celulasZonas: Map<string, ZonaPerigo[]>;
  celulasPlacas: Map<string, PlacaZonaPerigo[]>;
}

function criarRng(seed: number): () => number {
  let s = seed >>> 0;
  if (s === 0) s = 0x6d2b79f5;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function obterMultiplicadoresAmeaca(ameaca: NivelAmeaca): {
  multVida: number;
  multDano: number;
} {
  if (ameaca === 2) return { multVida: MULT_VIDA_AMEACA_2, multDano: MULT_DANO_AMEACA_2 };
  if (ameaca === 1) return { multVida: MULT_VIDA_AMEACA_1, multDano: MULT_DANO_AMEACA_1 };
  return { multVida: 1, multDano: 1 };
}

/**
 * Calcula o dano final considerando zona de perigo e cristal sombrio SEM acumular:
 * usa o maior valor entre o reforço da zona e o reforço do cristal (respeitando o
 * dano mínimo 12 do cristal após dobrar). O multiplicador de chefe aplica-se por cima.
 */
export function calcularDanoEfetivoCriatura(
  danoBase: number,
  opcoes: {
    multDanoZona?: number;
    multDanoChefe?: number;
    corrompidoCristal?: boolean;
  } = {},
): number {
  const base = Math.max(0, danoBase);
  const multZona = Math.max(1, opcoes.multDanoZona ?? 1);
  const multChefe = Math.max(1, opcoes.multDanoChefe ?? 1);
  const danoZona = base * multZona;
  const danoCristal = opcoes.corrompidoCristal
    ? Math.max(DANO_BASE_MINIMO_CORROMPIDO, base) * MULTIPLICADOR_DANO_CORROMPIDO
    : base;
  return Math.max(danoZona, danoCristal) * multChefe;
}

/** Calcula a vida máxima final sem acumular zona e cristal (cristal não altera vida). */
export function calcularVidaMaximaCriatura(
  vidaBase: number,
  opcoes: {
    multVidaZona?: number;
    multVidaChefe?: number;
  } = {},
): number {
  const base = Math.max(1, vidaBase);
  const multZona = Math.max(1, opcoes.multVidaZona ?? 1);
  const multChefe = Math.max(1, opcoes.multVidaChefe ?? 1);
  return base * multZona * multChefe;
}

export function formatarMensagemPlaca(ameaca: 1 | 2, direcao: DirecaoCardeal): string {
  return ameaca === 2
    ? `Cuidado, monstros muito fortes ao ${direcao}`
    : `Cuidado, monstros fortes ao ${direcao}`;
}

export function direcaoParaZona(
  placaX: number,
  placaZ: number,
  zona: Pick<ZonaPerigo, 'minX' | 'maxX' | 'minZ' | 'maxZ' | 'centroX' | 'centroZ'>,
): DirecaoCardeal {
  if (placaZ > zona.maxZ) return 'norte';
  if (placaZ < zona.minZ) return 'sul';
  if (placaX < zona.minX) return 'leste';
  if (placaX > zona.maxX) return 'oeste';
  const dx = zona.centroX - placaX;
  const dz = zona.centroZ - placaZ;
  if (Math.abs(dz) >= Math.abs(dx)) return dz <= 0 ? 'norte' : 'sul';
  return dx >= 0 ? 'leste' : 'oeste';
}

export function sortearLootEsqueleto(ameaca: 1 | 2, rng: () => number): ItemLootEsqueleto {
  if (ameaca === 1) {
    const r = Math.floor(rng() * 4);
    if (r === 0) return { itemId: 'flecha', quantidade: 8 };
    if (r === 1) return { itemId: 'tocha_improvisada', quantidade: 1 };
    if (r === 2) return { itemId: 'carne_crua', quantidade: 3 };
    return { itemId: 'barra_cobre', quantidade: 2 };
  }
  const roll = rng();
  if (roll < 0.05) {
    return { itemId: 'pedra_lua', quantidade: 1 };
  }
  const r2 = Math.floor(((roll - 0.05) / 0.95) * 3);
  if (r2 === 0) return { itemId: 'barra_ferro', quantidade: 2 };
  if (r2 === 1) return { itemId: 'armadura_couro', quantidade: 1 };
  return { itemId: 'fragmento_mapa', quantidade: 1 };
}

function retangulosSobrepoem(
  minAX: number,
  maxAX: number,
  minAZ: number,
  maxAZ: number,
  minBX: number,
  maxBX: number,
  minBZ: number,
  maxBZ: number,
): boolean {
  return minAX <= maxBX && maxAX >= minBX && minAZ <= maxBZ && maxAZ >= minBZ;
}

function pontoDentroRetangulo(
  x: number,
  z: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): boolean {
  return x >= minX && x <= maxX && z >= minZ && z <= maxZ;
}

function distanciaMinimaPontoRetangulo(
  px: number,
  pz: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): number {
  const dx = px < minX ? minX - px : px > maxX ? px - maxX : 0;
  const dz = pz < minZ ? minZ - pz : pz > maxZ ? pz - maxZ : 0;
  return Math.hypot(dx, dz);
}

export function criarAmostradorSecoComContexto(
  ctx: ContextoGeracaoMundo,
  parametros: ParametrosGeracao,
): (mx: number, mz: number) => boolean {
  const todasMassas = ctx.cacheMacro.mundoContinente.todasMassas;
  const cache = new Map<string, boolean>();

  return (mx: number, mz: number): boolean => {
    const qx = Math.round(mx);
    const qz = Math.round(mz);
    const chave = `${qx},${qz}`;
    const cached = cache.get(chave);
    if (cached !== undefined) return cached;

    const il = avaliarIlhasNoPonto(
      todasMassas,
      ctx.ctxIlhas,
      qx,
      qz,
      parametros.escalaRuido,
      parametros.nivelMar,
    );
    if (!il.ehTerra || !il.ilhaPrincipal || il.margemCosta < 4) {
      if (cache.size < 60000) cache.set(chave, false);
      return false;
    }
    const amBioma = avaliarBiomaAncoras(
      il.ilhaPrincipal,
      ctx.ctxBiomas,
      qx,
      qz,
      il.mascara,
      il.margemCosta,
      parametros.temperaturaGlobal,
      parametros.umidadeGlobal,
    );
    const env = avaliarEnvelopeNoPonto(
      il.ilhaPrincipal,
      ctx.ctxEnvelope,
      qx,
      qz,
      il.mascara,
      parametros.escalaRuido,
      amBioma.altMaxRaroBioma,
    );
    const amRio = avaliarCampoRio(
      ctx.ctxCampoRios,
      qx,
      qz,
      env.envelopeBlocos,
      il.margemCosta,
      amBioma.bioma,
      parametros.numRios,
    );
    const emRio =
      amRio.ehRioPrincipal ||
      amRio.ehAfluente ||
      amRio.influenciaCanal > 0.1;
    const seco = !emRio && env.envelopeBlocos >= 0.5;
    if (cache.size < 60000) cache.set(chave, seco);
    return seco;
  };
}

function criarAmostradorSecoReal(parametros: ParametrosGeracao): (mx: number, mz: number) => boolean {
  const ctx = criarContextoGeracaoMundo(parametros.seed, hashSeed(parametros.seed), parametros);
  return criarAmostradorSecoComContexto(ctx, parametros);
}

/**
 * Amostrador determinístico de campo aberto em terra firme (longe de oceano, rios e escarpas)
 * para qualquer coordenada do mundo, mesmo em chunks ainda não carregados.
 */
export function criarAmostradorCampoAbertoComContexto(
  ctx: ContextoGeracaoMundo,
  parametros: ParametrosGeracao,
): (mx: number, mz: number) => boolean {
  const todasMassas = ctx.cacheMacro.mundoContinente.todasMassas;
  const cache = new Map<string, boolean>();

  const verificar = (qx: number, qz: number): boolean => {
    const il = avaliarIlhasNoPonto(
      todasMassas,
      ctx.ctxIlhas,
      qx,
      qz,
      parametros.escalaRuido,
      parametros.nivelMar,
    );
    if (!il.ehTerra || !il.ilhaPrincipal || il.margemCosta < 14) return false;

    const amBioma = avaliarBiomaAncoras(
      il.ilhaPrincipal,
      ctx.ctxBiomas,
      qx,
      qz,
      il.mascara,
      il.margemCosta,
      parametros.temperaturaGlobal,
      parametros.umidadeGlobal,
    );
    const env = avaliarEnvelopeNoPonto(
      il.ilhaPrincipal,
      ctx.ctxEnvelope,
      qx,
      qz,
      il.mascara,
      parametros.escalaRuido,
      amBioma.altMaxRaroBioma,
    );
    if (env.mascaraEscarpa !== 0) return false;
    if (Math.hypot(env.gradX, env.gradZ) > 0.25) return false;
    if (env.envelopeBlocos < 1.5 || env.envelopeBlocos > 34) return false;

    for (const [ox, oz] of [
      [0, 0],
      [8, 0],
      [-8, 0],
      [0, 8],
      [0, -8],
    ]) {
      const amRio = avaliarCampoRio(
        ctx.ctxCampoRios,
        qx + ox,
        qz + oz,
        env.envelopeBlocos,
        il.margemCosta,
        amBioma.bioma,
        parametros.numRios,
      );
      if (amRio.ehRioPrincipal || amRio.ehAfluente || amRio.influenciaCanal > 0.08) {
        return false;
      }
    }
    return true;
  };

  return (mx: number, mz: number): boolean => {
    const qx = Math.round(mx);
    const qz = Math.round(mz);
    const chave = `${qx},${qz}`;
    const cached = cache.get(chave);
    if (cached !== undefined) return cached;
    const ok = verificar(qx, qz);
    if (cache.size < 20000) cache.set(chave, ok);
    return ok;
  };
}

const DIST_SEGURO_LEITO_MARGEM_PLACA = 2.25;
const TAMANHO_CELULA_SEG_ESTRADA = 128;

interface SegmentoIndexadoEstrada {
  estradaIdx: number;
  segIdx: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  ehAgua: boolean;
  len: number;
  ux: number;
  uz: number;
}

interface IndiceEspacialEstradasZonas {
  estradas: ReadonlyArray<EstradaSerializada>;
  segmentos: SegmentoIndexadoEstrada[];
  celulas: Map<string, SegmentoIndexadoEstrada[]>;
}

function construirIndiceEspacialEstradas(
  estradas: ReadonlyArray<EstradaSerializada>,
): IndiceEspacialEstradasZonas {
  const segmentos: SegmentoIndexadoEstrada[] = [];
  const celulas = new Map<string, SegmentoIndexadoEstrada[]>();

  for (let ei = 0; ei < estradas.length; ei++) {
    const pts = estradas[ei].pontos;
    for (let si = 0; si < pts.length - 1; si++) {
      const a = pts[si];
      const b = pts[si + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 1e-4) continue;
      const seg: SegmentoIndexadoEstrada = {
        estradaIdx: ei,
        segIdx: si,
        ax: a.x,
        az: a.z,
        bx: b.x,
        bz: b.z,
        ehAgua: Boolean(a.ehAgua || b.ehAgua),
        len,
        ux: dx / len,
        uz: dz / len,
      };
      segmentos.push(seg);

      const minCx = Math.floor((Math.min(a.x, b.x) - 8) / TAMANHO_CELULA_SEG_ESTRADA);
      const maxCx = Math.floor((Math.max(a.x, b.x) + 8) / TAMANHO_CELULA_SEG_ESTRADA);
      const minCz = Math.floor((Math.min(a.z, b.z) - 8) / TAMANHO_CELULA_SEG_ESTRADA);
      const maxCz = Math.floor((Math.max(a.z, b.z) + 8) / TAMANHO_CELULA_SEG_ESTRADA);
      for (let cz = minCz; cz <= maxCz; cz++) {
        for (let cx = minCx; cx <= maxCx; cx++) {
          const chave = `${cx},${cz}`;
          let arr = celulas.get(chave);
          if (!arr) {
            arr = [];
            celulas.set(chave, arr);
          }
          arr.push(seg);
        }
      }
    }
  }

  return { estradas, segmentos, celulas };
}

function distanciaMinimaPontoEstradas(
  indice: IndiceEspacialEstradasZonas,
  px: number,
  pz: number,
): number {
  const cx = Math.floor(px / TAMANHO_CELULA_SEG_ESTRADA);
  const cz = Math.floor(pz / TAMANHO_CELULA_SEG_ESTRADA);
  let bestSq = Infinity;
  for (let dzC = -1; dzC <= 1; dzC++) {
    for (let dxC = -1; dxC <= 1; dxC++) {
      const lista = indice.celulas.get(`${cx + dxC},${cz + dzC}`);
      if (!lista) continue;
      for (let i = 0; i < lista.length; i++) {
        const s = lista[i];
        const vx = s.bx - s.ax;
        const vz = s.bz - s.az;
        const lenSq = vx * vx + vz * vz;
        let t = lenSq > 1e-6 ? ((px - s.ax) * vx + (pz - s.az) * vz) / lenSq : 0;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const dx = px - (s.ax + vx * t);
        const dz = pz - (s.az + vz * t);
        const dSq = dx * dx + dz * dz;
        if (dSq < bestSq) bestSq = dSq;
      }
    }
  }
  return Math.sqrt(bestSq);
}

/** Recorte de segmento contra retângulo (Liang-Barsky), retornando `[t0, t1]` ou `null`. */
function recortarSegmentoRetangulo(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): [number, number] | null {
  const dx = bx - ax;
  const dz = bz - az;
  let t0 = 0;
  let t1 = 1;

  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-9) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };

  if (
    clip(-dx, ax - minX) &&
    clip(dx, maxX - ax) &&
    clip(-dz, az - minZ) &&
    clip(dz, maxZ - az)
  ) {
    return t0 <= t1 ? [t0, t1] : null;
  }
  return null;
}

/** Caminha `distancia` metros ao longo da polilinha da estrada a partir de `(segIdx, t)` na direção `passo` (-1 = trás, +1 = frente). */
function caminharNaPolilinha(
  pts: ReadonlyArray<{ x: number; z: number; ehAgua?: boolean }>,
  segIdxInicial: number,
  tInicial: number,
  passo: -1 | 1,
  distancia: number,
): { x: number; z: number; tx: number; tz: number; ehAgua: boolean } | null {
  if (segIdxInicial < 0 || segIdxInicial >= pts.length - 1) return null;
  let idx = segIdxInicial;
  const a0 = pts[idx];
  const b0 = pts[idx + 1];
  let cx = a0.x + (b0.x - a0.x) * tInicial;
  let cz = a0.z + (b0.z - a0.z) * tInicial;
  let restante = distancia;

  while (restante > 1e-4) {
    if (idx < 0 || idx >= pts.length - 1) return null;
    const alvo = passo === -1 ? pts[idx] : pts[idx + 1];
    const dx = alvo.x - cx;
    const dz = alvo.z - cz;
    const segRest = Math.hypot(dx, dz);
    if (segRest >= restante && segRest > 1e-6) {
      const f = restante / segRest;
      const rx = cx + dx * f;
      const rz = cz + dz * f;
      // Tangente apontando PARA A ENTRADA na zona (sentido contrário ao recuo!)
      const tx = -dx / segRest;
      const tz = -dz / segRest;
      return {
        x: rx,
        z: rz,
        tx,
        tz,
        ehAgua: Boolean(pts[idx].ehAgua || pts[idx + 1].ehAgua),
      };
    }
    restante -= segRest;
    cx = alvo.x;
    cz = alvo.z;
    idx += passo;
  }

  const s = Math.max(0, Math.min(pts.length - 2, idx));
  const sa = pts[s];
  const sb = pts[s + 1];
  const len = Math.max(1e-6, Math.hypot(sb.x - sa.x, sb.z - sa.z));
  const dir = passo === -1 ? 1 : -1;
  return {
    x: cx,
    z: cz,
    tx: ((sb.x - sa.x) / len) * dir,
    tz: ((sb.z - sa.z) / len) * dir,
    ehAgua: Boolean(sa.ehAgua || sb.ehAgua),
  };
}

/**
 * Gera de forma determinística as zonas de perigo independentes (meta: 200, 70% ameaça 1 / 30% ameaça 2),
 * posicionando-as ao lado ou sobre as estradas quando fornecidas, com placa e esqueleto na margem seca
 * antes da entrada pela estrada; e reporta se todas as 200 couberam.
 */
export function gerarZonasPerigoComRelatorio(opcoes: OpcoesGerarZonasPerigo): RelatorioZonasPerigo {
  const {
    parametros,
    spawnX,
    spawnZ,
    vilas = [],
    estruturas = [],
    estradas,
    limitesMundo = {
      minX: MUNDO_MIN_X,
      maxX: MUNDO_MAX_X,
      minZ: MUNDO_MIN_Z,
      maxZ: MUNDO_MAX_Z,
    },
  } = opcoes;

  const seedBase = (hashSeed(parametros.seed) ^ 0x51c7e9a3) >>> 0;
  const rng = criarRng(seedBase);
  const ehTerraSeca = opcoes.ehTerraSeca ?? criarAmostradorSecoReal(parametros);

  // Área segura 750×750 centrada no spawn
  const safeMinX = spawnX - MEIO_LADO_ZONA_SEGURA_SPAWN;
  const safeMaxX = spawnX + MEIO_LADO_ZONA_SEGURA_SPAWN;
  const safeMinZ = spawnZ - MEIO_LADO_ZONA_SEGURA_SPAWN;
  const safeMaxZ = spawnZ + MEIO_LADO_ZONA_SEGURA_SPAWN;

  const zonas: ZonaPerigo[] = [];

  const longevidadeVila = (p: PontoProtegidoZona) => p.raio ?? RAIO_PROTEC_VILA_PADRAO;
  const longevidadeEst = (p: PontoProtegidoZona) => p.raio ?? RAIO_PROTEC_ESTRUTURA_PADRAO;

  const pontoLongeDeConstrucoes = (px: number, pz: number, margemExtra = 0): boolean => {
    for (let i = 0; i < vilas.length; i++) {
      const v = vilas[i];
      if (Math.hypot(px - v.x, pz - v.z) < longevidadeVila(v) + margemExtra) return false;
    }
    for (let i = 0; i < estruturas.length; i++) {
      const est = estruturas[i];
      if (Math.hypot(px - est.x, pz - est.z) < longevidadeEst(est) + margemExtra) return false;
    }
    return true;
  };

  const zonaTocaVilaOuCidade = (minX: number, maxX: number, minZ: number, maxZ: number): boolean => {
    for (let i = 0; i < vilas.length; i++) {
      const v = vilas[i];
      const r = longevidadeVila(v);
      if (distanciaMinimaPontoRetangulo(v.x, v.z, minX, maxX, minZ, maxZ) <= r) return true;
    }
    for (let i = 0; i < estruturas.length; i++) {
      const est = estruturas[i];
      const r = longevidadeEst(est);
      if (r >= 40 && distanciaMinimaPontoRetangulo(est.x, est.z, minX, maxX, minZ, maxZ) <= r) {
        return true;
      }
    }
    return false;
  };

  const zonaColideComExistentes = (
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
  ): boolean => {
    for (let i = 0; i < zonas.length; i++) {
      const z = zonas[i];
      if (retangulosSobrepoem(minX, maxX, minZ, maxZ, z.minX, z.maxX, z.minZ, z.maxZ)) {
        return true;
      }
      if (pontoDentroRetangulo(z.placa.mundoX, z.placa.mundoZ, minX, maxX, minZ, maxZ)) {
        return true;
      }
      if (pontoDentroRetangulo(z.placa.esqueletoX, z.placa.esqueletoZ, minX, maxX, minZ, maxZ)) {
        return true;
      }
    }
    return false;
  };

  const contarTerraSecaZona = (minX: number, minZ: number): number => {
    let secos = 0;
    for (let iz = 0; iz < 3; iz++) {
      const pz = minZ + 45 + iz * 80;
      for (let ix = 0; ix < 3; ix++) {
        const px = minX + 45 + ix * 80;
        if (ehTerraSeca(px, pz)) secos++;
      }
    }
    return secos;
  };

  const pontoForaDeTodasZonas = (px: number, pz: number): boolean => {
    for (let i = 0; i < zonas.length; i++) {
      const z = zonas[i];
      if (pontoDentroRetangulo(px, pz, z.minX, z.maxX, z.minZ, z.maxZ)) return false;
    }
    return true;
  };

  const placaSecaSemIlhota = (px: number, pz: number, ex: number, ez: number): boolean => {
    if (!ehTerraSeca(px, pz) || !ehTerraSeca(ex, ez)) return false;
    return (
      ehTerraSeca(px + 2, pz) ||
      ehTerraSeca(px - 2, pz) ||
      ehTerraSeca(px, pz + 2) ||
      ehTerraSeca(px, pz - 2)
    );
  };

  // ── Modo com estradas (Etapa 5): zonas ao lado ou sobre as estradas + placa na margem antes da entrada ──
  if (estradas && estradas.length > 0) {
    const indiceEstradas = construirIndiceEspacialEstradas(estradas);

    const tentarPosicionarPlacaMargemEstrada = (
      minX: number,
      maxX: number,
      minZ: number,
      maxZ: number,
      centroX: number,
      centroZ: number,
      ameaca: 1 | 2,
      zonaId: string,
      indice: number,
    ): PlacaZonaPerigo | null => {
      // Encontra todos os pontos de entrada em que segmentos de estrada cruzam a borda da zona
      const entradas: Array<{
        estradaIdx: number;
        segIdx: number;
        tEntrada: number;
        passoFora: -1 | 1;
      }> = [];

      const gx0 = Math.floor((minX - 4) / TAMANHO_CELULA_SEG_ESTRADA);
      const gx1 = Math.floor((maxX + 4) / TAMANHO_CELULA_SEG_ESTRADA);
      const gz0 = Math.floor((minZ - 4) / TAMANHO_CELULA_SEG_ESTRADA);
      const gz1 = Math.floor((maxZ + 4) / TAMANHO_CELULA_SEG_ESTRADA);
      const segsVistos = new Set<SegmentoIndexadoEstrada>();

      for (let gz = gz0; gz <= gz1; gz++) {
        for (let gx = gx0; gx <= gx1; gx++) {
          const lista = indiceEstradas.celulas.get(`${gx},${gz}`);
          if (!lista) continue;
          for (let i = 0; i < lista.length; i++) {
            const s = lista[i];
            if (segsVistos.has(s)) continue;
            segsVistos.add(s);
            const clip = recortarSegmentoRetangulo(s.ax, s.az, s.bx, s.bz, minX, maxX, minZ, maxZ);
            if (!clip) continue;
            const [t0, t1] = clip;
            if (t0 > 1e-4 && t0 < 1 - 1e-4) {
              entradas.push({ estradaIdx: s.estradaIdx, segIdx: s.segIdx, tEntrada: t0, passoFora: -1 });
            }
            if (t1 > 1e-4 && t1 < 1 - 1e-4) {
              entradas.push({ estradaIdx: s.estradaIdx, segIdx: s.segIdx, tEntrada: t1, passoFora: 1 });
            }
          }
        }
      }

      if (entradas.length === 0) return null;

      // Prefere entradas mais próximas do centro do spawn (onde o jogador normalmente aborda)
      entradas.sort((a, b) => {
        const sa = estradas[a.estradaIdx].pontos[a.segIdx];
        const sb = estradas[b.estradaIdx].pontos[b.segIdx];
        const da = Math.hypot(sa.x - spawnX, sa.z - spawnZ);
        const db = Math.hypot(sb.x - spawnX, sb.z - spawnZ);
        return da - db;
      });

      const recuos = [5, 8, 12, 3.5, 16];
      const margensLat = [3.1, 3.7, 2.7, 4.3];

      for (let ei = 0; ei < entradas.length; ei++) {
        const ent = entradas[ei];
        const pts = estradas[ent.estradaIdx].pontos;
        for (const recuo of recuos) {
          const base = caminharNaPolilinha(pts, ent.segIdx, ent.tEntrada, ent.passoFora, recuo);
          if (!base || base.ehAgua || !ehTerraSeca(base.x, base.z)) continue;

          // Normal perpendicular à tangente da estrada
          const nx = -base.tz;
          const nz = base.tx;
          const lados = (ei + Math.floor(rng() * 2)) % 2 === 0 ? ([1, -1] as const) : ([-1, 1] as const);

          for (const lat of margensLat) {
            for (const side of lados) {
              const px = Math.round((base.x + nx * side * lat) * 10) / 10;
              const pz = Math.round((base.z + nz * side * lat) * 10) / 10;
              const ex = Math.round((base.x + nx * side * (lat + 0.45) - base.tx * 1.4) * 10) / 10;
              const ez = Math.round((base.z + nz * side * (lat + 0.45) - base.tz * 1.4) * 10) / 10;

              if (
                px <= limitesMundo.minX + 6 ||
                px >= limitesMundo.maxX - 6 ||
                pz <= limitesMundo.minZ + 6 ||
                pz >= limitesMundo.maxZ - 6
              ) {
                continue;
              }
              if (pontoDentroRetangulo(px, pz, minX, maxX, minZ, maxZ)) continue;
              if (pontoDentroRetangulo(ex, ez, minX, maxX, minZ, maxZ)) continue;
              const distBorda = distanciaMinimaPontoRetangulo(px, pz, minX, maxX, minZ, maxZ);
              if (distBorda <= 0.1 || distBorda > DIST_MAX_PLACA_BORDA) continue;
              if (!pontoForaDeTodasZonas(px, pz) || !pontoForaDeTodasZonas(ex, ez)) continue;
              if (!pontoLongeDeConstrucoes(px, pz, 0) || !pontoLongeDeConstrucoes(ex, ez, 0)) continue;
              if (!placaSecaSemIlhota(px, pz, ex, ez)) continue;
              if (
                distanciaMinimaPontoEstradas(indiceEstradas, px, pz) < DIST_SEGURO_LEITO_MARGEM_PLACA ||
                distanciaMinimaPontoEstradas(indiceEstradas, ex, ez) < DIST_SEGURO_LEITO_MARGEM_PLACA - 0.1
              ) {
                continue;
              }

              const dir = direcaoParaZona(px, pz, { minX, maxX, minZ, maxZ, centroX, centroZ });
              return {
                id: `placa_zona_${indice}`,
                zonaId,
                mundoX: px,
                mundoZ: pz,
                ameaca,
                direcao: dir,
                mensagem: formatarMensagemPlaca(ameaca, dir),
                esqueletoX: ex,
                esqueletoZ: ez,
                loot: sortearLootEsqueleto(ameaca, rng),
              };
            }
          }
        }
      }

      return null;
    };

    interface EstacaoEstrada {
      x: number;
      z: number;
      nx: number;
      nz: number;
      distSpawn: number;
      estradaIdx: number;
    }

    const estacoesPorEstrada: EstacaoEstrada[][] = Array.from({ length: estradas.length }, () => []);
    const passoAmostraEstacao = 10;

    for (let ei = 0; ei < estradas.length; ei++) {
      const pts = estradas[ei].pontos;
      let acum = 0;
      let proxMarco = 10;
      for (let pi = 0; pi < pts.length - 1; pi++) {
        const a = pts[pi];
        const b = pts[pi + 1];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (len < 1e-4) continue;
        const ux = (b.x - a.x) / len;
        const uz = (b.z - a.z) / len;
        while (proxMarco <= acum + len) {
          const dLocal = proxMarco - acum;
          const sx = a.x + ux * dLocal;
          const sz = a.z + uz * dLocal;
          if (!a.ehAgua && !b.ehAgua && ehTerraSeca(sx, sz)) {
            const dSpawn = Math.hypot(sx - spawnX, sz - spawnZ);
            estacoesPorEstrada[ei].push({
              x: sx,
              z: sz,
              nx: -uz,
              nz: ux,
              distSpawn: dSpawn,
              estradaIdx: ei,
            });
          }
          proxMarco += passoAmostraEstacao;
        }
        acum += len;
      }
    }

    const embaralhar = <T>(arr: T[]): void => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
    };

    // Ordem das estradas embaralhada por semente, preservando a sequência contínua ao longo de cada estrada
    const ordemEstradas = estradas.map((_, i) => i);
    embaralhar(ordemEstradas);

    const estacoesA1Perto: EstacaoEstrada[] = [];
    const estacoesLonge: EstacaoEstrada[] = [];
    const todasEstacoesOrdenadas: EstacaoEstrada[] = [];

    for (const ei of ordemEstradas) {
      const lista = estacoesPorEstrada[ei];
      for (let i = 0; i < lista.length; i++) {
        const est = lista[i];
        todasEstacoesOrdenadas.push(est);
        if (est.distSpawn <= DIST_MIN_AMEACA_2_SPAWN + 140) {
          estacoesA1Perto.push(est);
        } else {
          estacoesLonge.push(est);
        }
      }
    }

    let countA1 = 0;
    let countA2 = 0;

    const tentarColocarEmEstacao = (
      est: EstacaoEstrada,
      ameaca: 1 | 2,
      deslocLat: number,
      minSecos: number,
    ): boolean => {
      const centroX = Math.round(est.x + est.nx * deslocLat);
      const centroZ = Math.round(est.z + est.nz * deslocLat);
      const minX = centroX - MEIO_LADO_ZONA_PERIGO;
      const maxX = centroX + MEIO_LADO_ZONA_PERIGO;
      const minZ = centroZ - MEIO_LADO_ZONA_PERIGO;
      const maxZ = centroZ + MEIO_LADO_ZONA_PERIGO;

      if (minX < limitesMundo.minX || maxX > limitesMundo.maxX || minZ < limitesMundo.minZ || maxZ > limitesMundo.maxZ) {
        return false;
      }
      if (retangulosSobrepoem(minX, maxX, minZ, maxZ, safeMinX, safeMaxX, safeMinZ, safeMaxZ)) {
        return false;
      }
      if (
        ameaca === 2 &&
        distanciaMinimaPontoRetangulo(spawnX, spawnZ, minX, maxX, minZ, maxZ) <= DIST_MIN_AMEACA_2_SPAWN
      ) {
        return false;
      }
      if (zonaTocaVilaOuCidade(minX, maxX, minZ, maxZ)) return false;
      if (zonaColideComExistentes(minX, maxX, minZ, maxZ)) return false;
      if (contarTerraSecaZona(minX, minZ) < minSecos) return false;

      const idx = zonas.length;
      const zonaId = `zona_a${ameaca}_${idx}`;
      const placa = tentarPosicionarPlacaMargemEstrada(
        minX,
        maxX,
        minZ,
        maxZ,
        centroX,
        centroZ,
        ameaca,
        zonaId,
        idx,
      );
      if (!placa) return false;

      zonas.push({
        id: zonaId,
        ameaca,
        centroX,
        centroZ,
        minX,
        maxX,
        minZ,
        maxZ,
        placa,
      });
      if (ameaca === 2) countA2++;
      else countA1++;
      return true;
    };

    const padroesLat: ReadonlyArray<ReadonlyArray<number>> = [
      [0, -85, 85, -118, 118],
      [-85, 0, 85, -118, 118],
      [85, 0, -85, 118, -118],
      [-118, -75, 0, 75, 118],
      [118, 75, 0, -75, -118],
    ];
    const padraoPass2 = [0, -105, 105];
    const tentarEstacaoQualquerDesloc = (
      est: EstacaoEstrada,
      ameaca: 1 | 2,
      minSecos: number,
      offsets?: ReadonlyArray<number>,
    ): boolean => {
      const lista = offsets ?? padroesLat[(zonas.length + est.estradaIdx) % padroesLat.length];
      for (let di = 0; di < lista.length; di++) {
        if (tentarColocarEmEstacao(est, ameaca, lista[di], minSecos)) return true;
      }
      return false;
    };

    // Passada 1 (sequencial por estrada, minSecos=3): empacota zonas sem desperdiçar vãos, equilibrando ~70% A1 / ~30% A2
    {
      let ptrPerto = 0;
      let ptrLonge = 0;
      while (zonas.length < TOTAL_ZONAS_PERIGO) {
        const querA2 =
          countA2 < TOTAL_ZONAS_AMEACA_2 &&
          (countA1 >= TOTAL_ZONAS_AMEACA_1 || (countA2 + 1) / (zonas.length + 1) <= 0.305);

        let colocou = false;
        if (querA2) {
          while (ptrLonge < estacoesLonge.length) {
            const est = estacoesLonge[ptrLonge++];
            if (tentarEstacaoQualquerDesloc(est, 2, 3)) {
              colocou = true;
              break;
            }
          }
          if (!colocou && countA1 < TOTAL_ZONAS_AMEACA_1) {
            while (ptrPerto < estacoesA1Perto.length) {
              if (tentarEstacaoQualquerDesloc(estacoesA1Perto[ptrPerto++], 1, 3)) {
                colocou = true;
                break;
              }
            }
          }
        } else if (countA1 < TOTAL_ZONAS_AMEACA_1) {
          while (ptrPerto < estacoesA1Perto.length) {
            if (tentarEstacaoQualquerDesloc(estacoesA1Perto[ptrPerto++], 1, 3)) {
              colocou = true;
              break;
            }
          }
          if (!colocou) {
            while (ptrLonge < estacoesLonge.length) {
              if (tentarEstacaoQualquerDesloc(estacoesLonge[ptrLonge++], 1, 3)) {
                colocou = true;
                break;
              }
            }
          }
        }

        if (!colocou) break;
      }
    }

    // Passada 2 (varredura de preenchimento sequencial, minSecos=1): aproveita eventuais lacunas costeiras/curvas
    if (zonas.length < TOTAL_ZONAS_PERIGO) {
      for (let i = 0; i < todasEstacoesOrdenadas.length && zonas.length < TOTAL_ZONAS_PERIGO; i++) {
        const est = todasEstacoesOrdenadas[i];
        const querA2 =
          countA2 < TOTAL_ZONAS_AMEACA_2 &&
          (countA1 >= TOTAL_ZONAS_AMEACA_1 || (countA2 + 1) / (zonas.length + 1) <= 0.305);

        if (querA2 && est.distSpawn > DIST_MIN_AMEACA_2_SPAWN + 140) {
          if (tentarEstacaoQualquerDesloc(est, 2, 1, padraoPass2)) continue;
        }
        if (countA1 < TOTAL_ZONAS_AMEACA_1) {
          if (tentarEstacaoQualquerDesloc(est, 1, 1, padraoPass2)) continue;
        }
        if (countA2 < TOTAL_ZONAS_AMEACA_2 && est.distSpawn > DIST_MIN_AMEACA_2_SPAWN + 140) {
          tentarEstacaoQualquerDesloc(est, 2, 1, padraoPass2);
        }
      }
    }

    const couberamTodas = zonas.length >= TOTAL_ZONAS_PERIGO;
    const aviso = couberamTodas
      ? undefined
      : `Couberam ${zonas.length} de ${TOTAL_ZONAS_PERIGO} zonas de perigo nas estradas (${countA1} ameaça 1 / ${countA2} ameaça 2).`;
    return {
      zonas,
      totalColocadas: zonas.length,
      totalAmeaca1: countA1,
      totalAmeaca2: countA2,
      metaTotal: TOTAL_ZONAS_PERIGO,
      couberamTodas,
      aviso,
    };
  }

  // ── Modo padrão sem estradas (compatibilidade / fallback) ──
  const tentarPosicionarPlaca = (
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    centroX: number,
    centroZ: number,
    ameaca: 1 | 2,
    zonaId: string,
    indice: number,
  ): PlacaZonaPerigo | null => {
    const lados: DirecaoCardeal[] = ['norte', 'sul', 'leste', 'oeste'];
    for (let i = lados.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = lados[i];
      lados[i] = lados[j];
      lados[j] = tmp;
    }

    const offsetsAoLongo = [0, -30, 30, -60, 60, -90, 90, -115, 115];
    const distanciasBorda = [6, 11, 16, 3, 19];

    for (const lado of lados) {
      for (const dist of distanciasBorda) {
        if (dist > DIST_MAX_PLACA_BORDA) continue;
        for (const off of offsetsAoLongo) {
          let px = centroX;
          let pz = centroZ;
          let ex = centroX;
          let ez = centroZ;
          if (lado === 'norte') {
            px = centroX + off;
            pz = maxZ + dist;
            ex = px + 2.2;
            ez = pz + 0.6;
          } else if (lado === 'sul') {
            px = centroX + off;
            pz = minZ - dist;
            ex = px + 2.2;
            ez = pz - 0.6;
          } else if (lado === 'leste') {
            px = minX - dist;
            pz = centroZ + off;
            ex = px - 0.6;
            ez = pz + 2.2;
          } else {
            px = maxX + dist;
            pz = centroZ + off;
            ex = px + 0.6;
            ez = pz + 2.2;
          }

          if (
            px <= limitesMundo.minX + 6 ||
            px >= limitesMundo.maxX - 6 ||
            pz <= limitesMundo.minZ + 6 ||
            pz >= limitesMundo.maxZ - 6
          ) {
            continue;
          }
          if (pontoDentroRetangulo(px, pz, minX, maxX, minZ, maxZ)) continue;
          if (!pontoForaDeTodasZonas(px, pz) || !pontoForaDeTodasZonas(ex, ez)) continue;
          if (!pontoLongeDeConstrucoes(px, pz, 0) || !pontoLongeDeConstrucoes(ex, ez, 0)) continue;
          if (!placaSecaSemIlhota(px, pz, ex, ez)) continue;

          const dir = direcaoParaZona(px, pz, { minX, maxX, minZ, maxZ, centroX, centroZ });
          return {
            id: `placa_zona_${indice}`,
            zonaId,
            mundoX: Math.round(px),
            mundoZ: Math.round(pz),
            ameaca,
            direcao: dir,
            mensagem: formatarMensagemPlaca(ameaca, dir),
            esqueletoX: Math.round(ex * 10) / 10,
            esqueletoZ: Math.round(ez * 10) / 10,
            loot: sortearLootEsqueleto(ameaca, rng),
          };
        }
      }
    }
    return null;
  };

  const margemBorda = MEIO_LADO_ZONA_PERIGO + DIST_MAX_PLACA_BORDA + 4;
  const faixaMinX = limitesMundo.minX + margemBorda;
  const faixaMaxX = limitesMundo.maxX - margemBorda;
  const faixaMinZ = limitesMundo.minZ + margemBorda;
  const faixaMaxZ = limitesMundo.maxZ - margemBorda;
  const larg = Math.max(1, faixaMaxX - faixaMinX);
  const alt = Math.max(1, faixaMaxZ - faixaMinZ);

  const posicionarGrupo = (ameaca: 1 | 2, meta: number): void => {
    let colocadas = 0;

    const tentarColocar = (centroX: number, centroZ: number, minSecos: number): boolean => {
      const minX = centroX - MEIO_LADO_ZONA_PERIGO;
      const maxX = centroX + MEIO_LADO_ZONA_PERIGO;
      const minZ = centroZ - MEIO_LADO_ZONA_PERIGO;
      const maxZ = centroZ + MEIO_LADO_ZONA_PERIGO;

      if (minX < limitesMundo.minX || maxX > limitesMundo.maxX || minZ < limitesMundo.minZ || maxZ > limitesMundo.maxZ) {
        return false;
      }
      if (retangulosSobrepoem(minX, maxX, minZ, maxZ, safeMinX, safeMaxX, safeMinZ, safeMaxZ)) {
        return false;
      }
      if (
        ameaca === 2 &&
        distanciaMinimaPontoRetangulo(spawnX, spawnZ, minX, maxX, minZ, maxZ) <= DIST_MIN_AMEACA_2_SPAWN
      ) {
        return false;
      }
      if (zonaTocaVilaOuCidade(minX, maxX, minZ, maxZ)) return false;
      if (zonaColideComExistentes(minX, maxX, minZ, maxZ)) return false;
      if (contarTerraSecaZona(minX, minZ) < minSecos) return false;

      const idx = zonas.length;
      const zonaId = `zona_a${ameaca}_${idx}`;
      const placa = tentarPosicionarPlaca(
        minX,
        maxX,
        minZ,
        maxZ,
        centroX,
        centroZ,
        ameaca,
        zonaId,
        idx,
      );
      if (!placa) return false;

      zonas.push({
        id: zonaId,
        ameaca,
        centroX,
        centroZ,
        minX,
        maxX,
        minZ,
        maxZ,
        placa,
      });
      colocadas++;
      return true;
    };

    const minSecosPassadas = [5, 3, 2, 1];
    const tentativasPorPassada = [9000, 14000, 18000, 22000];

    for (let passada = 0; passada < minSecosPassadas.length && colocadas < meta; passada++) {
      const minSecos = minSecosPassadas[passada];
      const maxTent = tentativasPorPassada[passada];
      for (let t = 0; t < maxTent && colocadas < meta; t++) {
        const centroX = Math.round(faixaMinX + rng() * larg);
        const centroZ = Math.round(faixaMinZ + rng() * alt);
        tentarColocar(centroX, centroZ, minSecos);
      }
    }

    if (colocadas < meta) {
      const distsBorda = [LADO_ZONA_PERIGO + 2, LADO_ZONA_PERIGO + 14, LADO_ZONA_PERIGO + 42, LADO_ZONA_PERIGO + 96];
      const offsetsTang = [0, -125, 125, -60, 60, -200, 200];
      for (let minSecos = 2; minSecos >= 1 && colocadas < meta; minSecos--) {
        for (let zi = 0; zi < zonas.length && colocadas < meta; zi++) {
          const ref = zonas[zi];
          for (const dist of distsBorda) {
            if (colocadas >= meta) break;
            for (const off of offsetsTang) {
              if (colocadas >= meta) break;
              tentarColocar(ref.centroX + dist, ref.centroZ + off, minSecos);
              if (colocadas >= meta) break;
              tentarColocar(ref.centroX - dist, ref.centroZ + off, minSecos);
              if (colocadas >= meta) break;
              tentarColocar(ref.centroX + off, ref.centroZ + dist, minSecos);
              if (colocadas >= meta) break;
              tentarColocar(ref.centroX + off, ref.centroZ - dist, minSecos);
            }
          }
        }
      }
    }
  };

  posicionarGrupo(2, TOTAL_ZONAS_AMEACA_2);
  posicionarGrupo(1, TOTAL_ZONAS_AMEACA_1);

  const a1 = zonas.filter((z) => z.ameaca === 1).length;
  const a2 = zonas.filter((z) => z.ameaca === 2).length;
  const couberamTodas = zonas.length >= TOTAL_ZONAS_PERIGO;
  return {
    zonas,
    totalColocadas: zonas.length,
    totalAmeaca1: a1,
    totalAmeaca2: a2,
    metaTotal: TOTAL_ZONAS_PERIGO,
    couberamTodas,
    aviso: couberamTodas ? undefined : `Couberam ${zonas.length} de ${TOTAL_ZONAS_PERIGO} zonas de perigo.`,
  };
}

/**
 * Gera de forma determinística as zonas de perigo independentes (140 de ameaça 1 e
 * 60 de ameaça 2), não sobrepostas, dentro dos limites do mundo, fora da área segura
 * do spawn (750×750) e fora das vilas, cada uma com sua placa e esqueleto em terra seca
 * fora da borda (até 20 blocos).
 */
export function gerarZonasPerigoNoMundo(opcoes: OpcoesGerarZonasPerigo): ZonaPerigo[] {
  return gerarZonasPerigoComRelatorio(opcoes).zonas;
}

/** Cria índices espaciais O(1) para consulta rápida de zona de ameaça e streaming de placas. */
export function criarIndiceZonasPerigo(zonas: ReadonlyArray<ZonaPerigo>): IndiceZonasPerigo {
  const celulasZonas = new Map<string, ZonaPerigo[]>();
  const celulasPlacas = new Map<string, PlacaZonaPerigo[]>();

  for (let i = 0; i < zonas.length; i++) {
    const z = zonas[i];
    const gx0 = Math.floor(z.minX / TAMANHO_CELULA_INDICE_ZONAS);
    const gx1 = Math.floor(z.maxX / TAMANHO_CELULA_INDICE_ZONAS);
    const gz0 = Math.floor(z.minZ / TAMANHO_CELULA_INDICE_ZONAS);
    const gz1 = Math.floor(z.maxZ / TAMANHO_CELULA_INDICE_ZONAS);
    for (let gz = gz0; gz <= gz1; gz++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const chave = `${gx},${gz}`;
        let lista = celulasZonas.get(chave);
        if (!lista) {
          lista = [];
          celulasZonas.set(chave, lista);
        }
        lista.push(z);
      }
    }

    const px = Math.floor(z.placa.mundoX / TAMANHO_CELULA_INDICE_PLACAS);
    const pz = Math.floor(z.placa.mundoZ / TAMANHO_CELULA_INDICE_PLACAS);
    const chavePlaca = `${px},${pz}`;
    let listaPlaca = celulasPlacas.get(chavePlaca);
    if (!listaPlaca) {
      listaPlaca = [];
      celulasPlacas.set(chavePlaca, listaPlaca);
    }
    listaPlaca.push(z.placa);
  }

  return { zonas, celulasZonas, celulasPlacas };
}

/** Consulta O(1) da zona de perigo que contém o ponto (mundoX, mundoZ). */
export function obterZonaPerigoNoPonto(
  indice: IndiceZonasPerigo | null | undefined,
  mundoX: number,
  mundoZ: number,
): ZonaPerigo | null {
  if (!indice || indice.zonas.length === 0) return null;
  const gx = Math.floor(mundoX / TAMANHO_CELULA_INDICE_ZONAS);
  const gz = Math.floor(mundoZ / TAMANHO_CELULA_INDICE_ZONAS);
  const lista = indice.celulasZonas.get(`${gx},${gz}`);
  if (!lista) return null;
  for (let i = 0; i < lista.length; i++) {
    const z = lista[i];
    if (pontoDentroRetangulo(mundoX, mundoZ, z.minX, z.maxX, z.minZ, z.maxZ)) {
      return z;
    }
  }
  return null;
}

export function obterAmeacaNoPonto(
  indice: IndiceZonasPerigo | null | undefined,
  mundoX: number,
  mundoZ: number,
): NivelAmeaca {
  return obterZonaPerigoNoPonto(indice, mundoX, mundoZ)?.ameaca ?? 0;
}

/** Consulta local por grade espacial das placas/esqueletos próximos ao jogador. */
export function listarPlacasProximas(
  indice: IndiceZonasPerigo | null | undefined,
  mundoX: number,
  mundoZ: number,
  raio: number,
): PlacaZonaPerigo[] {
  if (!indice || indice.zonas.length === 0) return [];
  const r2 = raio * raio;
  const gx0 = Math.floor((mundoX - raio) / TAMANHO_CELULA_INDICE_PLACAS);
  const gx1 = Math.floor((mundoX + raio) / TAMANHO_CELULA_INDICE_PLACAS);
  const gz0 = Math.floor((mundoZ - raio) / TAMANHO_CELULA_INDICE_PLACAS);
  const gz1 = Math.floor((mundoZ + raio) / TAMANHO_CELULA_INDICE_PLACAS);
  const res: PlacaZonaPerigo[] = [];
  for (let gz = gz0; gz <= gz1; gz++) {
    for (let gx = gx0; gx <= gx1; gx++) {
      const lista = indice.celulasPlacas.get(`${gx},${gz}`);
      if (!lista) continue;
      for (let i = 0; i < lista.length; i++) {
        const p = lista[i];
        const dx = p.mundoX - mundoX;
        const dz = p.mundoZ - mundoZ;
        if (dx * dx + dz * dz <= r2) res.push(p);
      }
    }
  }
  return res;
}
