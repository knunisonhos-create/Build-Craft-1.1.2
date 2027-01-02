/**
 * Sistema Procedural de Cavernas — Multi-nível com múltiplas salas e minérios.
 *
 * Integra-se diretamente ao pipeline determinístico do mundo (`ContextoGeracaoMundo`):
 * - Seleciona uma montanha real (`MacicoTectonico`) compatível a partir da seed.
 * - Planeja uma planta 2D multi-nível (68×42 tiles) alinhada à grade global (1:1):
 *   ABERTURA (rampa suave integrada à encosta) -> ENTRADA (portal recuado em rocha sólida)
 *   -> CORREDOR -> SALA 1 (Nível 0) -> RAMPA 1 -> SALA 2 (Nível -1, Salão Central)
 *   -> Galeria + SALA 3 (Nível -1, Câmara dos Minérios)
 *   -> RAMPA 2 -> SALA 4 (Nível -2, Câmara Profunda do Ouro).
 * - Garante cobertura rochosa natural real acima de todo o portal, ombros laterais e salas,
 *   eliminando caixas salientes ou paredes finas fora da montanha.
 * - Espalha pedras e veios mineráveis (pedra, cobre, ferro, prata, ouro) pelo piso e
 *   meio embutidos nas paredes internas da caverna.
 */

import {
  ALTURA_AGUA_MAR,
  ALTURA_LAJE,
  MUNDO_MAX_X,
  MUNDO_MAX_Z,
  MUNDO_MIN_X,
  MUNDO_MIN_Z,
  TAMANHO_CHUNK,
  type ParametrosGeracao,
  type TipoProp,
} from '../../tipos';
import { clamp, hash2D, smoothstep } from '../ruido';
import { avaliarLagoaOuOasisNoPonto, criarContextoRuidoAgua, type ContextoRuidoAgua } from './aguaChunk';
import { avaliarBiomaAncoras, criarContextoRuidoBiomas, type ContextoRuidoBiomas } from './biomasIlha';
import { avaliarCampoRio, criarContextoCampoRios, type ContextoCampoRios } from './campoRios';
import { avaliarEnvelopeMacroRapido, type ContextoRuidoEnvelope } from './envelope';
import { avaliarIlhasNoPonto, type ContextoRuidoIlhas } from './ilhas';
import type { CacheMacroCelulas, MacicoTectonico } from './macrocelulas';

export interface ContextoHydroCavernas {
  ctxBiomas: ContextoRuidoBiomas;
  ctxAgua: ContextoRuidoAgua;
  ctxCampoRios: ContextoCampoRios;
}

export type TipoCelulaCaverna =
  | 'ROCHA'
  | 'ENTRADA'
  | 'CORREDOR'
  | 'RAMPA'
  | 'SALA'
  | 'ABERTURA';

export const CODIGO_CELULA_CAVERNA: Readonly<Record<TipoCelulaCaverna, number>> = {
  ROCHA: 0,
  ENTRADA: 1,
  CORREDOR: 2,
  RAMPA: 3,
  SALA: 4,
  ABERTURA: 5,
};

export const TIPO_POR_CODIGO_CAVERNA: readonly TipoCelulaCaverna[] = [
  'ROCHA',
  'ENTRADA',
  'CORREDOR',
  'RAMPA',
  'SALA',
  'ABERTURA',
];

export type EstadoVerticalCaverna = 'superficie' | 'entrada' | 'interior';

export type TipoCaverna = 'carvao' | 'cobre' | 'ferro' | 'prata' | 'ouro';

export const NOME_TIPO_CAVERNA: Readonly<Record<TipoCaverna, string>> = {
  carvao: 'Caverna de Carvão',
  cobre: 'Caverna de Cobre',
  ferro: 'Caverna de Ferro',
  prata: 'Caverna de Prata',
  ouro: 'Caverna de Ouro',
};

/** Tint neutro em pedra cinza aplicado às rochas internas da caverna. */
export const TINT_ROCHA_CAVERNA: Readonly<Record<TipoCaverna, readonly [number, number, number]>> = {
  carvao: [0.96, 0.96, 0.97],
  cobre: [1.00, 0.99, 0.98],
  ferro: [0.97, 0.98, 1.00],
  prata: [0.99, 1.00, 1.01],
  ouro: [1.00, 0.99, 0.97],
};

export type TipoMinerioCaverna =
  | 'pedra_grande'
  | 'veio_carvao'
  | 'veio_cobre'
  | 'veio_ferro'
  | 'veio_prata'
  | 'veio_ouro';

export interface MinerioCaverna {
  tipo: TipoMinerioCaverna & TipoProp;
  gx: number;
  gz: number;
  x: number;
  y: number;
  z: number;
  escala: number;
  rotY: number;
  r: number;
  g: number;
  b: number;
  metadeNaParede: boolean;
  nivel: number;
}

export type TipoInimigoCaverna =
  | 'slime'
  | 'goblin'
  | 'lobo'
  | 'esqueleto'
  | 'slime_sombrio'
  | 'ladra'
  | 'bruxa'
  | 'lobisomem_quad'
  | 'lobisomem_bipe';

export type TemaInimigoCaverna =
  | 'slimes'
  | 'goblins'
  | 'lobos'
  | 'esqueletos'
  | 'slimes_sombrios'
  | 'bandidos'
  | 'bruxa'
  | 'lobisomem';

export const NOME_TEMA_INIMIGO_CAVERNA: Readonly<Record<TemaInimigoCaverna, string>> = {
  slimes: 'Caverna de Slimes',
  goblins: 'Caverna de Goblins',
  lobos: 'Toca de Lobos',
  esqueletos: 'Catacumba de Esqueletos',
  slimes_sombrios: 'Caverna de Slimes Sombrios',
  bandidos: 'Esconderijo de Bandidos',
  bruxa: 'Covil da Bruxa',
  lobisomem: 'Toca do Lobisomem',
};

export interface SpawnInimigoCaverna {
  id: string;
  tipo: TipoInimigoCaverna;
  gx: number;
  gz: number;
  pisoY: number;
  nivel: number;
  salaNome: string;
}

export interface CelulaCaverna {
  gx: number;
  gz: number;
  localU: number;
  localV: number;
  tipo: TipoCelulaCaverna;
  pisoLajes: number;
  tetoLajes: number;
  alturaLivreLajes: number;
  superficieLajes: number;
  temTeto: boolean;
  ehAcessoExterior: boolean;
  ehBocaPortal: boolean;
  ehAndavel: boolean;
}

export interface SalaCavernaInfo {
  nome: string;
  nivel: number;
  centroGx: number;
  centroGz: number;
  pisoY: number;
  tetoY: number;
}

export type ProfundidadeCaverna = 1 | 2 | 3 | 4;

export const NOMES_PROFUNDIDADE_CAVERNA: Readonly<Record<ProfundidadeCaverna, string>> = {
  1: 'Rasa',
  2: 'Média',
  3: 'Profunda',
  4: 'Abissal',
};

export interface BauCavernaInfo {
  bauId: string;
  cavernaId: string;
  gx: number;
  gz: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  profundidade: ProfundidadeCaverna;
  nomeProfundidade: string;
}

export interface CavernaPlanejada {
  id: string;
  tipoCaverna: TipoCaverna;
  nomeTipoCaverna: string;
  temaInimigoCaverna: TemaInimigoCaverna;
  nomeTemaInimigoCaverna: string;
  profundidade: ProfundidadeCaverna;
  profundidadeBlocos: number;
  seedNum: number;
  macicoId: number;
  perfilMacico: string;
  macicoAlturaBlocos: number;
  dirX: -1 | 0 | 1;
  dirZ: -1 | 0 | 1;
  perpX: number;
  perpZ: number;
  uMax: number;
  vMax: number;
  origemGx: number;
  origemGz: number;
  minGx: number;
  maxGx: number;
  minGz: number;
  maxGz: number;
  minGxTotal: number;
  maxGxTotal: number;
  minGzTotal: number;
  maxGzTotal: number;
  entradaGx: number;
  entradaGz: number;
  entradaY: number;
  entradaTetoY: number;
  acessoGx: number;
  acessoGz: number;
  salaCentroGx: number;
  salaCentroGz: number;
  salaPisoY: number;
  salaTetoY: number;
  salas: SalaCavernaInfo[];
  bau: BauCavernaInfo;
  minerios: MinerioCaverna[];
  inimigos: SpawnInimigoCaverna[];
  grade: Uint8Array;
  pisoLajes: Int16Array;
  tetoLajes: Int16Array;
  superficieLajes: Int16Array;
  acessoExterior: Uint8Array;
  bocaPortal: Uint8Array;
  /** Perfil de alturas (lajes) da estrada externa u = -ESTRADA_CAVERNA_COMPRIMENTO .. -1. */
  estradaLajes: Int16Array;
}

export interface PlanoCavernasMundo {
  cavernaPrincipal: CavernaPlanejada | null;
  cavernas: CavernaPlanejada[];
  /** Índice espacial por chunk `(cx, cz)` para lookup O(1). */
  porChunk: Map<number, CavernaPlanejada[]>;
  /** Índice espacial grosso por balde 64×64 tiles para consultas 3D O(1). */
  porBalde: Map<number, CavernaPlanejada[]>;
  minCx: number;
  maxCx: number;
  minCz: number;
  maxCz: number;
}

export interface ResultadoConsultaCaverna3D {
  estado: EstadoVerticalCaverna;
  emCaverna: boolean;
  tipo: TipoCelulaCaverna;
  andavel: boolean;
  pisoY: number;
  tetoY: number;
  ehAcessoExterior: boolean;
  ehBocaPortal: boolean;
  localU: number;
  temTeto: boolean;
  distanciaCentroSala: number;
}

export const TOTAL_CAVERNAS_MUNDO = 100;
export const PREFIXO_BAU_CAVERNA = 'caverna_bau_';
export const GRADE_CAVERNA_U = 68;
export const GRADE_CAVERNA_V = 42;
/** Coluna U onde começa o portal coberto da caverna (recuado para dentro da montanha). */
export const ENTRADA_CAVERNA_U = 8;
/** Eixo central V da entrada e da estrada (portal ocupa v = 20..23, centro = 21.5). */
export const CAVERNA_CENTRO_V = 21;
/** Comprimento em tiles da estrada livre externa antes de u=0 (total >= 12 tiles até o acesso). */
export const ESTRADA_CAVERNA_COMPRIMENTO = 12;
/** Distância (em tiles) do jogador à boca do portal ao iniciar um Novo Jogo. */
export const SPAWN_DIST_ENTRADA_CAVERNA = 11;

const PISO_MIN_LAJES = Math.round(ALTURA_AGUA_MAR / ALTURA_LAJE) + 10; // >= 2.5 blocos acima do mar
const PISO_MIN_LAJES_INTERIOR = Math.round(ALTURA_AGUA_MAR / ALTURA_LAJE) + 3; // >= 0.75 bloco acima do mar
const BALDE_SHIFT = 6; // baldes espaciais de 64×64 tiles

function chaveBalde(bx: number, bz: number): number {
  return (bx + 2048) * 4096 + (bz + 2048);
}

function chaveChunk(cx: number, cz: number): number {
  return (cx + 4096) * 8192 + (cz + 4096);
}

function uvParaMundo(
  origemGx: number,
  origemGz: number,
  dirX: number,
  dirZ: number,
  perpX: number,
  perpZ: number,
  u: number,
  v: number,
): [number, number] {
  return [
    origemGx + u * dirX + v * perpX,
    origemGz + u * dirZ + v * perpZ,
  ];
}

function mundoParaUv(
  c: CavernaPlanejada,
  gx: number,
  gz: number,
): [number, number] {
  const dx = gx - c.origemGx;
  const dz = gz - c.origemGz;
  const u = dx * c.dirX + dz * c.dirZ;
  const v = dx * c.perpX + dz * c.perpZ;
  return [u, v];
}

function amostrarEnvelopeMundoLajes(
  cacheMacro: CacheMacroCelulas,
  ctxIlhas: ContextoRuidoIlhas,
  ctxEnvelope: ContextoRuidoEnvelope,
  parametros: ParametrosGeracao,
  gx: number,
  gz: number,
): { ehTerra: boolean; lajesEnv: number } {
  if (gx <= MUNDO_MIN_X + 16 || gx >= MUNDO_MAX_X - 16 || gz <= MUNDO_MIN_Z + 16 || gz >= MUNDO_MAX_Z - 16) {
    return { ehTerra: false, lajesEnv: 0 };
  }
  const ilhas = cacheMacro.coletarIlhasNaRegiao(gx - 12, gz - 12, gx + 12, gz + 12);
  const am = avaliarIlhasNoPonto(ilhas, ctxIlhas, gx, gz, parametros.escalaRuido, parametros.nivelMar);
  if (!am.ehTerra || !am.ilhaPrincipal || (am.margemCosta >= 0 && am.margemCosta < 12)) {
    return { ehTerra: false, lajesEnv: 0 };
  }
  const E = avaliarEnvelopeMacroRapido(
    ilhas,
    am.ilhaPrincipal,
    am.mascara,
    gx,
    gz,
    parametros.escalaRuido,
    ctxEnvelope,
  );
  return {
    ehTerra: true,
    lajesEnv: Math.max(1, Math.round(E / ALTURA_LAJE)),
  };
}

interface GradeConstruida {
  grade: Uint8Array;
  pisoLajes: Int16Array;
  tetoLajes: Int16Array;
  acessoExterior: Uint8Array;
  bocaPortal: Uint8Array;
  entradaU: number;
  entradaV: number;
  salasLocal: Array<{ nome: string; nivel: number; u: number; v: number; pisoLajes: number; tetoLajes: number }>;
  pisoBase: number;
  pisoNivel1: number;
  pisoNivel2: number;
}

function construirGradeMultiNivel(
  seedNum: number,
  pisoEntradaLajes: number,
  dropExtraNivel = 0,
): GradeConstruida {
  const uMax = GRADE_CAVERNA_U;
  const vMax = GRADE_CAVERNA_V;
  const n = uMax * vMax;
  const grade = new Uint8Array(n);
  const pisoLajes = new Int16Array(n);
  const tetoLajes = new Int16Array(n);
  const acessoExterior = new Uint8Array(n);
  const bocaPortal = new Uint8Array(n);

  const centroV = 21;
  const entradaU = ENTRADA_CAVERNA_U; // 8
  const entradaV = centroV;

  // Garante margem confortável para 2 descidas de nível sem invadir o nível do mar
  const pisoBase = Math.max(PISO_MIN_LAJES_INTERIOR + 11, pisoEntradaLajes);
  const drop1Base = pisoBase >= 36 ? 8 : 6;
  const drop2Base = pisoBase >= 36 ? 8 : 5;
  const pisoNivel1 = Math.max(
    PISO_MIN_LAJES_INTERIOR + 6,
    pisoBase - (drop1Base + Math.min(4, Math.floor(dropExtraNivel * 0.5))),
  );
  const pisoSala3 = Math.max(PISO_MIN_LAJES_INTERIOR + 4, pisoNivel1 - 2);
  const pisoNivel2 = Math.max(
    PISO_MIN_LAJES_INTERIOR,
    pisoNivel1 - (drop2Base + Math.min(5, Math.ceil(dropExtraNivel * 0.5))),
  );

  const setCel = (
    u: number,
    v: number,
    cod: number,
    piso: number,
    teto: number,
    sobrescreverApenasRocha = false,
  ) => {
    if (u < 0 || u >= uMax || v < 0 || v >= vMax) return;
    const idx = v * uMax + u;
    if (sobrescreverApenasRocha && grade[idx] !== CODIGO_CELULA_CAVERNA.ROCHA) return;
    grade[idx] = cod;
    pisoLajes[idx] = piso;
    tetoLajes[idx] = teto;
  };

  // 1) Bolsão de acesso externo suave (u = 0..7): interpolado depois com a superfície real da encosta
  for (let u = 0; u <= entradaU - 1; u++) {
    const meiaLarg = u <= 3 ? 3 : 2;
    for (let dv = -meiaLarg; dv <= meiaLarg + (u >= 4 ? 0 : 1); dv++) {
      const v = centroV + dv;
      if (v < 2 || v >= vMax - 2) continue;
      const idx = v * uMax + u;
      grade[idx] = CODIGO_CELULA_CAVERNA.ABERTURA;
      acessoExterior[idx] = 1;
      pisoLajes[idx] = pisoBase;
      tetoLajes[idx] = pisoBase + 13;
    }
  }

  // 2) Portal / Entrada coberta e recuada (u = 8..11): 4 tiles de largura (v = 20..23)
  for (let u = entradaU; u <= entradaU + 3; u++) {
    for (let dv = -1; dv <= 2; dv++) {
      const v = centroV + dv;
      const idx = v * uMax + u;
      grade[idx] = CODIGO_CELULA_CAVERNA.ENTRADA;
      if (u === entradaU) bocaPortal[idx] = 1;
      pisoLajes[idx] = pisoBase;
      const arco = dv === 0 || dv === 1 ? 14 : 12;
      tetoLajes[idx] = pisoBase + arco;
    }
  }

  // 3) Corredor 1 orgânico (u = 12..19) -> Sala 1 (Nível 0)
  const dirMeandro = hash2D(17, 29, seedNum ^ 0x4b12d3) > 0.5 ? 1 : -1;
  for (let u = 12; u <= 19; u++) {
    const t = (u - 12) / 7;
    const cv = centroV + Math.round(Math.sin(t * Math.PI) * dirMeandro * 1.1);
    for (let dv = -1; dv <= 2; dv++) {
      const v = clamp(cv + dv, 3, vMax - 4);
      const arco = dv === 0 || dv === 1 ? 14 : 12;
      setCel(u, v, CODIGO_CELULA_CAVERNA.CORREDOR, pisoBase, pisoBase + arco);
    }
  }

  // Helper de sala orgânica com teto abobadado
  const escavarSala = (
    cu: number,
    cv: number,
    rx: number,
    rz: number,
    piso: number,
    altBase: number,
    domoExtra: number,
    salt: number,
  ) => {
    const u0 = Math.max(entradaU + 2, Math.floor(cu - rx - 1));
    const u1 = Math.min(uMax - 3, Math.ceil(cu + rx + 1));
    const v0 = Math.max(3, Math.floor(cv - rz - 1));
    const v1 = Math.min(vMax - 4, Math.ceil(cv + rz + 1));
    for (let u = u0; u <= u1; u++) {
      for (let v = v0; v <= v1; v++) {
        const rNorm = Math.hypot((u - cu) / rx, (v - cv) / rz);
        const jitter = (hash2D(u, v, seedNum ^ salt) - 0.5) * 0.14;
        if (rNorm > 1.0 + jitter) continue;
        const domo = Math.round((1 - clamp(rNorm, 0, 1) * 0.85) * domoExtra);
        setCel(u, v, CODIGO_CELULA_CAVERNA.SALA, piso, piso + altBase + domo);
      }
    }
  };

  // 4) Sala 1 (Nível 0 — Antecâmara): centro (24, 21), ~5.0–5.75 blocos de altura
  escavarSala(24, centroV, 5.4, 5.0, pisoBase, 19, 3, 0x8d4c);

  // 5) Rampa 1 (u = 29..36): desce continuamente de pisoBase até pisoNivel1
  for (let u = 29; u <= 36; u++) {
    const passo = u - 28; // 1..8
    const tR1 = passo / 8;
    const pisoR = Math.round(pisoBase + (pisoNivel1 - pisoBase) * tR1);
    const altLivre = Math.round(14 + 10 * smoothstep(0.1, 1.0, tR1));
    for (let dv = -1; dv <= 2; dv++) {
      const arco = dv === 0 || dv === 1 ? 1 : 0;
      setCel(u, centroV + dv, CODIGO_CELULA_CAVERNA.RAMPA, pisoR, pisoR + altLivre + arco);
    }
  }

  // 6) Sala 2 (Nível -1 — Salão Central): centro (42, 21), ~6.25–7.0 blocos de altura
  escavarSala(42, centroV, 6.2, 5.6, pisoNivel1, 24, 4, 0x2f1a);
  // Garante encaixe total da Rampa 1 na Sala 2
  for (let u = 35; u <= 38; u++) {
    for (let dv = -1; dv <= 2; dv++) {
      setCel(u, centroV + dv, CODIGO_CELULA_CAVERNA.SALA, pisoNivel1, pisoNivel1 + 24, true);
    }
  }

  // 7) Galeria Lateral Norte + Sala 3 (Nível -1 — Câmara dos Minérios)
  for (let v = 11; v <= 16; v++) {
    const t = (16 - v) / 5; // 0 (Sala 2) -> 1 (Sala 3)
    const pisoG = Math.round(pisoNivel1 + (pisoSala3 - pisoNivel1) * t);
    for (let u = 41; u <= 43; u++) {
      setCel(u, v, CODIGO_CELULA_CAVERNA.CORREDOR, pisoG, pisoG + (u === 42 ? 16 : 14), true);
    }
  }
  escavarSala(42, 7, 5.4, 4.1, pisoSala3, 21, 3, 0x6b93);
  for (let v = 10; v <= 12; v++) {
    for (let u = 41; u <= 43; u++) {
      setCel(u, v, CODIGO_CELULA_CAVERNA.SALA, pisoSala3, pisoSala3 + 21, true);
    }
  }

  // 8) Rampa 2 (u = 48..55, curvando suavemente para o sul) -> Sala 4 (Nível -2 — Câmara Profunda)
  for (let u = 48; u <= 55; u++) {
    const passo = u - 47; // 1..8
    const t = passo / 8;
    const pisoR = Math.round(pisoNivel1 + (pisoNivel2 - pisoNivel1) * t);
    const cvR = centroV + Math.round(t * 6); // 21 -> 27
    const altLivre = Math.round(16 + 10 * smoothstep(0.1, 1.0, t));
    for (let dv = -1; dv <= 2; dv++) {
      const arco = dv === 0 || dv === 1 ? 1 : 0;
      setCel(u, cvR + dv, CODIGO_CELULA_CAVERNA.RAMPA, pisoR, pisoR + altLivre + arco);
    }
  }
  // Conector suave da saída da Sala 2 à Rampa 2
  for (let u = 46; u <= 49; u++) {
    for (let dv = -1; dv <= 2; dv++) {
      setCel(u, centroV + dv, CODIGO_CELULA_CAVERNA.RAMPA, pisoNivel1, pisoNivel1 + 17, true);
    }
  }

  // 9) Sala 4 (Nível -2 — Câmara Profunda do Ouro): centro (58, 28), ~7.0–7.75 blocos de altura
  escavarSala(58, 28, 6.4, 5.6, pisoNivel2, 26, 4, 0x9c3d);
  for (let u = 54; u <= 57; u++) {
    for (let v = 26; v <= 29; v++) {
      setCel(u, v, CODIGO_CELULA_CAVERNA.SALA, pisoNivel2, pisoNivel2 + 26, true);
    }
  }

  return {
    grade,
    pisoLajes,
    tetoLajes,
    acessoExterior,
    bocaPortal,
    entradaU,
    entradaV,
    salasLocal: [
      { nome: 'Antecâmara', nivel: 0, u: 24, v: centroV, pisoLajes: pisoBase, tetoLajes: pisoBase + 22 },
      { nome: 'Salão Central', nivel: -1, u: 42, v: centroV, pisoLajes: pisoNivel1, tetoLajes: pisoNivel1 + 28 },
      { nome: 'Câmara dos Minérios', nivel: -1, u: 42, v: 7, pisoLajes: pisoSala3, tetoLajes: pisoSala3 + 24 },
      { nome: 'Câmara Profunda', nivel: -2, u: 58, v: 28, pisoLajes: pisoNivel2, tetoLajes: pisoNivel2 + 30 },
    ],
    pisoBase,
    pisoNivel1,
    pisoNivel2,
  };
}

function sortearTipoCaverna(seedNum: number, macicoSeed: number): TipoCaverna {
  const r = hash2D(macicoSeed & 0xffff, (macicoSeed >>> 16) & 0xffff, seedNum ^ 0x6f2d91);
  if (r < 0.24) return 'carvao';
  if (r < 0.48) return 'cobre';
  if (r < 0.70) return 'ferro';
  if (r < 0.87) return 'prata';
  return 'ouro';
}

/**
 * Fator contínuo de escuridão noturna dentro da caverna (`0` na superfície/rampa externa,
 * transição suave logo após a boca do portal até `1` no interior coberto).
 */
export function calcularFatorEscuridaoCaverna(
  localU: number,
  temTeto: boolean,
  ehAcessoExterior: boolean,
): number {
  if (!temTeto || ehAcessoExterior) return 0;
  return smoothstep(ENTRADA_CAVERNA_U - 0.5, ENTRADA_CAVERNA_U + 4.5, localU);
}

/**
 * Fator contínuo de escuridão noturna baseado na posição real contínua (float) do jogador
 * ao longo do túnel da caverna — elimina qualquer piscada ao girar a câmera ou cruzar a boca.
 */
export function calcularFatorEscuridaoCavernaPosicao(
  plano: PlanoCavernasMundo | null | undefined,
  wx: number,
  footY: number,
  wz: number,
): number {
  const c = obterCavernaNaCelula(plano, Math.floor(wx), Math.floor(wz));
  if (!c) return 0;
  const uFloat = (wx - (c.origemGx + 0.5)) * c.dirX + (wz - (c.origemGz + 0.5)) * c.dirZ;
  const vFloat = (wx - (c.origemGx + 0.5)) * c.perpX + (wz - (c.origemGz + 0.5)) * c.perpZ;
  if (vFloat < 1 || vFloat > c.vMax - 2) return 0;
  if (uFloat <= ENTRADA_CAVERNA_U + 0.05) return 0;
  // Fade suave longitudinal: corta a luz solar logo após entrar sob o arco de pedra
  const fLong = smoothstep(ENTRADA_CAVERNA_U + 0.05, ENTRADA_CAVERNA_U + 3.4, uFloat);
  if (fLong <= 0) return 0;
  // Garante que caminhar no topo da montanha sobre a caverna nunca escureça a tela
  const cons = consultarCavernaEmMundo(plano, wx, footY, wz);
  const tetoRef = cons?.temTeto ? cons.tetoY : c.entradaTetoY + 2.0;
  const fVert = smoothstep(tetoRef + 0.7, tetoRef - 0.6, footY);
  // Perto da boca do portal, fade lateral evita escurecer ao caminhar nas encostas externas laterais;
  // mais fundo dentro da montanha (ex.: Câmara dos Minérios em v=7), mantém escuridão noturna total.
  const fLatPortal = vFloat < 14 ? smoothstep(6, 14, vFloat) : vFloat > c.vMax - 14 ? smoothstep(c.vMax - 6, c.vMax - 14, vFloat) : 1;
  const tFundo = smoothstep(ENTRADA_CAVERNA_U + 5.0, ENTRADA_CAVERNA_U + 12.0, uFloat);
  const fLat = cons?.temTeto ? fLatPortal + (1 - fLatPortal) * tFundo : fLatPortal;
  return clamp(fLong * fVert * fLat, 0, 1);
}

function sortearTemaInimigoCaverna(seedNum: number, macicoSeed: number): TemaInimigoCaverna {
  const r = hash2D((macicoSeed >>> 8) & 0xffff, (macicoSeed ^ 0x9e37) & 0xffff, seedNum ^ 0x3c51b7);
  if (r < 0.17) return 'goblins';
  if (r < 0.33) return 'slimes';
  if (r < 0.48) return 'lobos';
  if (r < 0.63) return 'esqueletos';
  if (r < 0.75) return 'slimes_sombrios';
  if (r < 0.85) return 'bandidos';
  if (r < 0.93) return 'bruxa';
  return 'lobisomem';
}

interface ConfigTemaCaverna {
  tipos: TipoInimigoCaverna[];
  /** Quantidade desejada em cada uma das 4 salas [Antecâmara, Salão Central, Minérios, Profunda]. */
  qtdPorSala: readonly [number, number, number, number];
  espacamentoMin: number;
}

const CONFIG_TEMA_INIMIGO_CAVERNA: Readonly<Record<TemaInimigoCaverna, ConfigTemaCaverna>> = {
  // Mais fracos -> bandos maiores (~3-4 por sala)
  slimes: { tipos: ['slime'], qtdPorSala: [3, 4, 3, 3], espacamentoMin: 2.1 },
  goblins: { tipos: ['goblin'], qtdPorSala: [3, 3, 3, 3], espacamentoMin: 2.2 },
  // Intermediários -> grupos moderados (~2-3 por sala)
  lobos: { tipos: ['lobo'], qtdPorSala: [2, 3, 2, 2], espacamentoMin: 2.4 },
  esqueletos: { tipos: ['esqueleto'], qtdPorSala: [2, 3, 2, 2], espacamentoMin: 2.4 },
  slimes_sombrios: { tipos: ['slime_sombrio'], qtdPorSala: [2, 2, 2, 2], espacamentoMin: 2.5 },
  // Fortes -> poucos inimigos perigosos (~1-2 por sala)
  bandidos: { tipos: ['ladra'], qtdPorSala: [1, 2, 1, 1], espacamentoMin: 2.8 },
  bruxa: { tipos: ['bruxa'], qtdPorSala: [1, 1, 1, 1], espacamentoMin: 3.0 },
  lobisomem: { tipos: ['lobisomem_quad', 'lobisomem_bipe'], qtdPorSala: [0, 1, 1, 1], espacamentoMin: 3.4 },
};

function gerarSpawnsInimigosCaverna(
  tema: TemaInimigoCaverna,
  layout: GradeConstruida,
  origemGx: number,
  origemGz: number,
  dirX: -1 | 0 | 1,
  dirZ: -1 | 0 | 1,
  perpX: number,
  perpZ: number,
  seedNum: number,
): SpawnInimigoCaverna[] {
  const spawns: SpawnInimigoCaverna[] = [];
  const cfg = CONFIG_TEMA_INIMIGO_CAVERNA[tema];
  const uMax = GRADE_CAVERNA_U;
  const vMax = GRADE_CAVERNA_V;

  const ehLocalLivre = (u: number, v: number): boolean => {
    if (u <= ENTRADA_CAVERNA_U + 4 || u >= uMax - 2 || v < 2 || v >= vMax - 2) return false;
    if (Math.hypot(u - 60, v - 28) < 1.9) return false;
    const cod = layout.grade[v * uMax + u];
    if (cod !== CODIGO_CELULA_CAVERNA.SALA && cod !== CODIGO_CELULA_CAVERNA.CORREDOR) return false;
    // Evita colar imediatamente na parede rochosa
    for (let dv = -1; dv <= 1; dv++) {
      for (let du = -1; du <= 1; du++) {
        if (layout.grade[(v + dv) * uMax + (u + du)] === CODIGO_CELULA_CAVERNA.ROCHA) {
          return false;
        }
      }
    }
    return true;
  };

  const offsets: Array<[number, number]> = [
    [0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1],
    [2, 0], [-2, 0], [0, 2], [0, -2],
    [2, 2], [-2, 2], [2, -2], [-2, -2],
    [3, 0], [-3, 0], [0, 3], [0, -3],
    [3, 1], [-3, -1], [1, 3], [-1, -3],
    [3, 2], [-3, 2], [2, 3], [-2, -3],
  ];

  const tentarAdicionar = (
    uBase: number,
    vBase: number,
    tipo: TipoInimigoCaverna,
    salaNome: string,
    nivel: number,
    tentativaSeed: number,
  ): boolean => {
    for (let k = 0; k < offsets.length; k++) {
      const idxOff = (k + (tentativaSeed % offsets.length)) % offsets.length;
      const u = uBase + offsets[idxOff][0];
      const v = vBase + offsets[idxOff][1];
      if (!ehLocalLivre(u, v)) continue;
      const [gx, gz] = uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, u, v);
      let muitoPerto = false;
      for (let i = 0; i < spawns.length; i++) {
        if (Math.hypot(spawns[i].gx - gx, spawns[i].gz - gz) < cfg.espacamentoMin) {
          muitoPerto = true;
          break;
        }
      }
      if (muitoPerto) continue;
      const pisoY = layout.pisoLajes[v * uMax + u] * ALTURA_LAJE;
      spawns.push({
        id: `cav_inimigo_${spawns.length}_${tipo}`,
        tipo,
        gx: gx + 0.5,
        gz: gz + 0.5,
        pisoY,
        nivel,
        salaNome,
      });
      return true;
    }
    return false;
  };

  layout.salasLocal.forEach((sala, sIdx) => {
    const qtd = cfg.qtdPorSala[sIdx] ?? 1;
    for (let j = 0; j < qtd; j++) {
      const tipo = cfg.tipos.length === 1
        ? cfg.tipos[0]
        : cfg.tipos[sIdx === layout.salasLocal.length - 1 ? cfg.tipos.length - 1 : j % cfg.tipos.length];
      const ang = (j / Math.max(1, qtd)) * Math.PI * 2 + hash2D(sIdx + 1, j * 7 + 3, seedNum ^ 0x2f81) * 0.9;
      const dist = qtd === 1 ? 0.5 : 1.8 + (j % 2) * 1.4;
      const u = Math.round(sala.u + Math.cos(ang) * dist);
      const v = Math.round(sala.v + Math.sin(ang) * dist);
      tentarAdicionar(u, v, tipo, sala.nome, sala.nivel, sIdx * 17 + j * 5);
    }
  });

  return spawns;
}

function veioPrincipalPorTipoCaverna(tipo: TipoCaverna): TipoMinerioCaverna {
  switch (tipo) {
    case 'carvao':
      return 'veio_carvao';
    case 'cobre':
      return 'veio_cobre';
    case 'ferro':
      return 'veio_ferro';
    case 'prata':
      return 'veio_prata';
    case 'ouro':
      return 'veio_ouro';
  }
}

function escolherTipoMinerioPorCaverna(
  tipoCaverna: TipoCaverna,
  nivel: number,
  metadeNaParede: boolean,
  r: number,
): TipoMinerioCaverna {
  const primario = veioPrincipalPorTipoCaverna(tipoCaverna);
  const chancePrimario = metadeNaParede ? (nivel <= -2 ? 0.64 : 0.56) : (nivel <= -2 ? 0.52 : 0.44);
  if (r < chancePrimario) return primario;

  const r2 = (r - chancePrimario) / Math.max(0.01, 1 - chancePrimario);
  if (r2 < 0.44) return 'pedra_grande';

  // Minérios secundários coerentes com a classe e profundidade da caverna
  if (tipoCaverna === 'carvao') {
    return r2 < 0.78 ? 'veio_cobre' : 'veio_ferro';
  }
  if (tipoCaverna === 'cobre') {
    return r2 < 0.72 ? 'veio_carvao' : r2 < 0.92 ? 'veio_ferro' : 'veio_prata';
  }
  if (tipoCaverna === 'ferro') {
    return r2 < 0.68 ? 'veio_carvao' : r2 < 0.88 ? 'veio_cobre' : 'veio_prata';
  }
  if (tipoCaverna === 'prata') {
    return r2 < 0.70 ? 'veio_ferro' : r2 < 0.88 ? 'veio_cobre' : 'veio_ouro';
  }
  // Caverna de ouro: acompanha prata e ferro
  return r2 < 0.74 ? 'veio_prata' : 'veio_ferro';
}

function corBaseMinerio(tipo: TipoMinerioCaverna, variacao: number): [number, number, number] {
  if (tipo === 'veio_ouro') return [clamp(0.95 * variacao, 0.5, 1), clamp(0.84 * variacao, 0.4, 1), clamp(0.68 * variacao, 0.3, 1)];
  if (tipo === 'veio_prata') return [clamp(0.92 * variacao, 0.5, 1), clamp(0.94 * variacao, 0.5, 1), clamp(0.98 * variacao, 0.5, 1)];
  if (tipo === 'veio_ferro') return [clamp(0.84 * variacao, 0.4, 1), clamp(0.82 * variacao, 0.4, 1), clamp(0.86 * variacao, 0.4, 1)];
  if (tipo === 'veio_cobre') return [clamp(0.92 * variacao, 0.45, 1), clamp(0.80 * variacao, 0.4, 1), clamp(0.74 * variacao, 0.35, 1)];
  if (tipo === 'veio_carvao') return [clamp(0.74 * variacao, 0.38, 0.95), clamp(0.74 * variacao, 0.38, 0.95), clamp(0.78 * variacao, 0.40, 0.98)];
  return [clamp(0.78 * variacao, 0.4, 1), clamp(0.76 * variacao, 0.4, 1), clamp(0.82 * variacao, 0.4, 1)];
}

/**
 * Gera pedras e veios mineráveis determinísticos de acordo com a classificação da caverna
 * (carvão, cobre, ferro, prata ou ouro):
 * - Veios embutidos mais para dentro das paredes rochosas internas (ainda acessíveis à picareta).
 * - Pedras e veios espalhados no piso das salas (mantendo o corredor central livre).
 */
function gerarMineriosCaverna(
  tipoCaverna: TipoCaverna,
  layout: GradeConstruida,
  origemGx: number,
  origemGz: number,
  dirX: number,
  dirZ: number,
  perpX: number,
  perpZ: number,
  seedNum: number,
): MinerioCaverna[] {
  const uMax = GRADE_CAVERNA_U;
  const vMax = GRADE_CAVERNA_V;
  const resultado: MinerioCaverna[] = [];
  const ocupados = new Set<string>();

  const nivelPorPiso = (piso: number): number => {
    if (piso <= layout.pisoNivel2 + 2) return -2;
    if (piso <= layout.pisoNivel1 + 2) return -1;
    return 0;
  };

  const ehAndavelUV = (u: number, v: number): boolean => {
    if (u < 0 || u >= uMax || v < 0 || v >= vMax) return false;
    const cod = layout.grade[v * uMax + u];
    return cod !== CODIGO_CELULA_CAVERNA.ROCHA && cod !== CODIGO_CELULA_CAVERNA.ABERTURA;
  };

  const tentarInserir = (
    u: number,
    v: number,
    tipo: TipoMinerioCaverna,
    shiftU: number,
    shiftV: number,
    elevExtra: number,
    metadeNaParede: boolean,
    nivel: number,
    escalaBase: number,
  ) => {
    const chave = `${u},${v}`;
    if (ocupados.has(chave)) return;
    ocupados.add(chave);
    const idx = v * uMax + u;
    const [gx, gz] = uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, u, v);
    const wx = gx + 0.5 + shiftU * dirX + shiftV * perpX;
    const wz = gz + 0.5 + shiftU * dirZ + shiftV * perpZ;
    const pisoY = layout.pisoLajes[idx] * ALTURA_LAJE;
    const esc = escalaBase + hash2D(u * 13 + 7, v * 17 + 3, seedNum ^ 0x51fa) * 0.28;
    const rotY = hash2D(u * 7 + 19, v * 11 + 23, seedNum ^ 0x39cb) * Math.PI * 2;
    const variacao = 0.88 + hash2D(u, v, seedNum ^ 0x7712) * 0.22;
    const [r, g, b] = corBaseMinerio(tipo, variacao);
    resultado.push({
      tipo,
      gx,
      gz,
      x: wx,
      y: pisoY + elevExtra,
      z: wz,
      escala: esc,
      rotY,
      r,
      g,
      b,
      metadeNaParede,
      nivel,
    });
  };

  // 1) Veios e pedras metade embutidos na parede e metade para fora dentro da caverna
  const dirsParede: ReadonlyArray<[number, number]> = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
  ];
  for (let u = ENTRADA_CAVERNA_U + 2; u < uMax - 1; u++) {
    for (let v = 1; v < vMax - 1; v++) {
      const idx = v * uMax + u;
      const cod = layout.grade[idx];
      if (cod === CODIGO_CELULA_CAVERNA.ROCHA || cod === CODIGO_CELULA_CAVERNA.ABERTURA || cod === CODIGO_CELULA_CAVERNA.ENTRADA) {
        continue;
      }
      // Checa vizinhos de rocha sólida
      let pu = 0;
      let pv = 0;
      let encostaParede = false;
      for (const [du, dv] of dirsParede) {
        if (!ehAndavelUV(u + du, v + dv)) {
          pu = du;
          pv = dv;
          encostaParede = true;
          break;
        }
      }
      if (!encostaParede) continue;
      // Mantém espaçamento natural para não entulhar túneis
      const chance = cod === CODIGO_CELULA_CAVERNA.SALA ? 0.34 : 0.22;
      if (hash2D(u, v, seedNum ^ 0x4b91e2) > chance) continue;
      // Em corredores estreitos, evita colocar dois opostos na mesma seção
      if (cod === CODIGO_CELULA_CAVERNA.CORREDOR || cod === CODIGO_CELULA_CAVERNA.RAMPA) {
        if (ocupados.has(`${u - 1},${v}`) || ocupados.has(`${u},${v - 1}`) || ocupados.has(`${u},${v + 1}`)) {
          continue;
        }
      }
      const nivel = nivelPorPiso(layout.pisoLajes[idx]);
      const rTipo = hash2D(u * 3 + 5, v * 5 + 11, seedNum ^ 0xc821);
      const tipo = escolherTipoMinerioPorCaverna(tipoCaverna, nivel, true, rTipo);
      // Desloca 0.72..0.82 tiles para dentro da parede ROCHA -> firmemente cravado na rocha, sem parecer flutuante
      const proj = 0.72 + hash2D(u + 13, v + 7, seedNum ^ 0x19a3) * 0.10;
      // Coloca próximo à base da parede ou a meia altura alcançável pela picareta
      const elev = hash2D(u + 29, v + 3, seedNum ^ 0x62f1) > 0.60 ? 0.32 : -0.05;
      tentarInserir(u, v, tipo, pu * proj, pv * proj, elev, true, nivel, 0.92);
    }
  }

  // 2) Pedras e veios mineráveis livres no piso das salas (sem bloquear a entrada nem o eixo principal)
  for (let u = ENTRADA_CAVERNA_U + 4; u < uMax - 2; u++) {
    for (let v = 2; v < vMax - 2; v++) {
      const idx = v * uMax + u;
      if (layout.grade[idx] !== CODIGO_CELULA_CAVERNA.SALA) continue;
      // Mantém 1 tile de folga do centro de cada sala e do local do baú (u=60, v=28)
      if (Math.hypot(u - 60, v - 28) < 2.2) continue;
      let pertoCentro = false;
      for (const s of layout.salasLocal) {
        if (Math.hypot(u - s.u, v - s.v) < 1.8) {
          pertoCentro = true;
          break;
        }
      }
      if (pertoCentro) continue;
      // Precisa ter todos os 4 vizinhos andáveis para ficar livre no piso
      if (!ehAndavelUV(u + 1, v) || !ehAndavelUV(u - 1, v) || !ehAndavelUV(u, v + 1) || !ehAndavelUV(u, v - 1)) {
        continue;
      }
      if (hash2D(u + 41, v + 17, seedNum ^ 0x93d4a7) > 0.14) continue;
      // Evita aglomeração colada
      if (
        ocupados.has(`${u - 1},${v}`) ||
        ocupados.has(`${u + 1},${v}`) ||
        ocupados.has(`${u},${v - 1}`) ||
        ocupados.has(`${u},${v + 1}`)
      ) {
        continue;
      }
      const nivel = nivelPorPiso(layout.pisoLajes[idx]);
      const rTipo = hash2D(u * 11 + 2, v * 7 + 13, seedNum ^ 0x44f8);
      const tipo = escolherTipoMinerioPorCaverna(tipoCaverna, nivel, false, rTipo);
      const jU = (hash2D(u + 3, v + 21, seedNum ^ 0x22ab) - 0.5) * 0.28;
      const jV = (hash2D(u + 17, v + 5, seedNum ^ 0x77cd) - 0.5) * 0.28;
      tentarInserir(u, v, tipo, jU, jV, -0.06, false, nivel, 0.85);
    }
  }

  // Garante presença abundante do minério principal da caverna + pedra comum
  const primario = veioPrincipalPorTipoCaverna(tipoCaverna);
  const tiposObrigatorios: TipoMinerioCaverna[] = [primario, 'pedra_grande'];
  const presentes = new Set(resultado.map((m) => m.tipo));
  const fallbackSalas = [
    { u: 26, v: 23, nivel: 0 },
    { u: 44, v: 24, nivel: -1 },
  ];
  for (let i = 0; i < tiposObrigatorios.length; i++) {
    const t = tiposObrigatorios[i];
    if (presentes.has(t)) continue;
    const f = fallbackSalas[i];
    const idx = f.v * uMax + f.u;
    if (layout.grade[idx] !== CODIGO_CELULA_CAVERNA.ROCHA) {
      tentarInserir(f.u, f.v, t, 0, 0, -0.05, false, f.nivel, 0.95);
    }
  }

  return resultado;
}

/**
 * Seleciona uma montanha real adequada do continente e gera o plano determinístico
 * da caverna multi-nível com portal recuado em rocha sólida e rampa externa contínua.
 */
export function gerarPlanoCavernasMundo(
  cacheMacro: CacheMacroCelulas,
  ctxIlhas: ContextoRuidoIlhas,
  ctxEnvelope: ContextoRuidoEnvelope,
  parametros: ParametrosGeracao,
  seedNum: number,
  ctxHydro?: ContextoHydroCavernas,
): PlanoCavernasMundo {
  const hydro: ContextoHydroCavernas = ctxHydro ?? {
    ctxBiomas: criarContextoRuidoBiomas(seedNum),
    ctxAgua: criarContextoRuidoAgua(seedNum),
    ctxCampoRios: criarContextoCampoRios(seedNum),
  };
  const todasMassas = cacheMacro.mundoContinente.todasMassas;
  const [spawnX, spawnZ] = cacheMacro.spawnSugerido;

  // Verifica se um ponto da entrada/estrada intercepta lago, oásis, rio ou costa alagada.
  const pontoBloqueadoPorAgua = (gx: number, gz: number, envBlocosHint?: number): boolean => {
    if (gx <= MUNDO_MIN_X + 16 || gx >= MUNDO_MAX_X - 16 || gz <= MUNDO_MIN_Z + 16 || gz >= MUNDO_MAX_Z - 16) {
      return true;
    }
    const ilhas = cacheMacro.coletarIlhasNaRegiao(gx - 12, gz - 12, gx + 12, gz + 12);
    const amIlha = avaliarIlhasNoPonto(ilhas, ctxIlhas, gx, gz, parametros.escalaRuido, parametros.nivelMar);
    if (!amIlha.ehTerra || !amIlha.ilhaPrincipal || (amIlha.margemCosta >= 0 && amIlha.margemCosta < 12)) {
      return true;
    }
    const envBlocos =
      envBlocosHint !== undefined
        ? envBlocosHint
        : avaliarEnvelopeMacroRapido(
            ilhas,
            amIlha.ilhaPrincipal,
            amIlha.mascara,
            gx,
            gz,
            parametros.escalaRuido,
            ctxEnvelope,
          );
    const amB = avaliarBiomaAncoras(
      amIlha.ilhaPrincipal,
      hydro.ctxBiomas,
      gx,
      gz,
      amIlha.mascara,
      amIlha.margemCosta,
      parametros.temperaturaGlobal,
      parametros.umidadeGlobal,
    );
    if (amB.bioma === 22) return true;
    const resLago = avaliarLagoaOuOasisNoPonto(
      hydro.ctxAgua.ruidoLago,
      seedNum,
      gx,
      gz,
      amB.bioma,
      amB.umidade,
      envBlocos,
      amIlha.mascara,
    );
    if (resLago.ehLagoa || resLago.ehOasis) return true;
    const amRio = avaliarCampoRio(
      hydro.ctxCampoRios,
      gx,
      gz,
      envBlocos,
      amIlha.margemCosta,
      amB.bioma,
      parametros.numRios,
    );
    if (amRio.ehRioPrincipal || amRio.ehAfluente || amRio.influenciaCanal > 0) {
      return true;
    }
    return false;
  };

  // Rejeita candidatos cuja estrada de acesso, boca do portal ou entorno imediato caiam em lago, oásis ou rio.
  const entradaOuEstradaTemAgua = (
    origemGx: number,
    origemGz: number,
    dirX: number,
    dirZ: number,
    perpX: number,
    perpZ: number,
  ): boolean => {
    const uInicio = -ESTRADA_CAVERNA_COMPRIMENTO - 2;
    const uFim = ENTRADA_CAVERNA_U + 4;
    // Checagem rápida no eixo central (boca, rampa e estrada)
    for (const u of [ENTRADA_CAVERNA_U, 0, -6, -ESTRADA_CAVERNA_COMPRIMENTO, uInicio, uFim]) {
      const [gx, gz] = uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, u, centroV);
      if (pontoBloqueadoPorAgua(gx, gz)) return true;
    }
    // Varredura lateral na margem imediata da entrada, estrada e topo da boca
    const offsetsV = [-4, 0, 4];
    for (let u = uInicio; u <= uFim; u += 4) {
      for (let vi = 0; vi < offsetsV.length; vi++) {
        const [gx, gz] = uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, u, centroV + offsetsV[vi]);
        if (pontoBloqueadoPorAgua(gx, gz)) return true;
      }
    }
    return false;
  };

  interface CandidatoMacico {
    macico: MacicoTectonico;
    score: number;
  }
  const candidatos: CandidatoMacico[] = [];

  // Seleciona montanhas proceduralmente por todo o continente (sem fixar caverna próxima ao spawn/Vila 1)
  for (let ii = 0; ii < todasMassas.length; ii++) {
    const ilha = todasMassas[ii];
    if (!ilha.ehContinente && ilha.raio < 220) continue;
    for (let mi = 0; mi < ilha.macicos.length; mi++) {
      const m = ilha.macicos[mi];
      if (m.perfil === 'pico_vulcanico') continue;
      if (m.alturaBlocos < 24 || m.raioBase < 38) continue;
      const mx = (m.x0 + m.x1) * 0.5;
      const mz = (m.z0 + m.z1) * 0.5;
      const distSpawn = Math.hypot(mx - spawnX, mz - spawnZ);
      // Mantém distância segura mínima do spawn/Vila 1 para não nascer colada à vila inicial
      if (distSpawn < (parametros.iniciarNaEntradaCaverna ? 56 : 140)) continue;
      const bonusAltura = Math.min(34, m.alturaBlocos) * 0.55 - Math.max(0, m.alturaBlocos - 44) * 0.35;
      const bonusPerfil =
        m.perfil === 'macico_arredondado' || m.perfil === 'cordilheira_degraus' || m.perfil === 'serra_crista'
          ? 12
          : 4;
      const jitter = hash2D(m.id, 71, seedNum ^ 0x913b) * 32;
      const penDist = parametros.iniciarNaEntradaCaverna
        ? (distSpawn < 70 ? (70 - distSpawn) * 5 : distSpawn * 0.14)
        : 0;
      candidatos.push({
        macico: m,
        score: bonusAltura + bonusPerfil + jitter - penDist,
      });
    }
  }

  candidatos.sort((a, b) => b.score - a.score);

  const dirsCardeais: ReadonlyArray<[-1 | 0 | 1, -1 | 0 | 1]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const rotStart = (seedNum >>> 4) & 3;
  const centroV = CAVERNA_CENTRO_V;
  const pisoBaixoRapidoLajes = PISO_MIN_LAJES + 24; // ~8.5 blocos: encosta baixa ideal perto do pé da montanha

  // Passa 1: prioriza estritamente a base/parte mais baixa da montanha (<= 38% da altura do maciço).
  // Passa 2: relaxa para até 50% da altura caso a seed não encaixe no pé da montanha.
  // Passa 3: fallback amplo de segurança para garantir caverna em todas as seeds.
  const passes: ReadonlyArray<{
    margemPortal: number;
    margemOmbro: number;
    margemMiolo: number;
    maxDiffAprox: number;
    maxRatioAltura: number;
    maxEntradaLajesAbs: number;
  }> = [
    { margemPortal: 10, margemOmbro: 8, margemMiolo: 16, maxDiffAprox: 14, maxRatioAltura: 0.38, maxEntradaLajesAbs: PISO_MIN_LAJES + 38 },
    { margemPortal: 8, margemOmbro: 6, margemMiolo: 14, maxDiffAprox: 18, maxRatioAltura: 0.50, maxEntradaLajesAbs: PISO_MIN_LAJES + 64 },
    { margemPortal: 6, margemOmbro: 4, margemMiolo: 12, maxDiffAprox: 20, maxRatioAltura: 1.0, maxEntradaLajesAbs: 220 },
  ];

  // Pontos-chave para rejeição rápida antes de varrer toda a grade 68×42
  const pontosChaveSala: ReadonlyArray<[number, number]> = [
    [ENTRADA_CAVERNA_U, centroV],
    [ENTRADA_CAVERNA_U + 3, centroV],
    [24, centroV],
    [42, centroV],
    [42, 7],
    [58, 28],
  ];

  interface MelhorCandidatoCav {
    scoreBaixa: number;
    m: MacicoTectonico;
    dirX: -1 | 0 | 1;
    dirZ: -1 | 0 | 1;
    perpX: number;
    perpZ: number;
    origemGx: number;
    origemGz: number;
    entGx: number;
    entGz: number;
    layout: GradeConstruida;
    superficieLajes: Int16Array;
  }

  const calcularProfundidadeCaverna = (
    alturaMacico: number,
    distSpawn: number,
    seedItem: number,
  ): ProfundidadeCaverna => {
    const r = hash2D(seedItem & 0xffff, (seedItem >>> 16) & 0xffff, seedNum ^ 0x517cc1b7);
    const fAlt = clamp((alturaMacico - 14) / 68, 0, 1);
    const fDist = clamp(distSpawn / 2400, 0, 1);
    const score = fAlt * 0.36 + fDist * 0.24 + r * 0.40;
    if (score >= 0.72) return 4;
    if (score >= 0.56) return 3;
    if (score >= 0.40) return 2;
    return 1;
  };

  const construirCavernaDeCandidato = (
    cand: MelhorCandidatoCav,
    indiceCav: number,
    profundidadeForcada?: ProfundidadeCaverna,
  ): CavernaPlanejada => {
    const { m, dirX, dirZ, perpX, perpZ, origemGx, origemGz, entGx, entGz, layout, superficieLajes } = cand;

    // 1) Esculpe o piso da ABERTURA (u = 0..7) em rampa MONOTÔNICA suave sem lombada nem fosso bloqueando a entrada
    const pU0Nat = superficieLajes[centroV * GRADE_CAVERNA_U + 0];
    const pInicioBase = clamp(pU0Nat, Math.max(PISO_MIN_LAJES_INTERIOR + 2, layout.pisoBase - 12), layout.pisoBase + 10);
    for (let u = 0; u < ENTRADA_CAVERNA_U; u++) {
      const tRamp = smoothstep(0, ENTRADA_CAVERNA_U, u);
      const hEixo = Math.round(pInicioBase * (1 - tRamp) + layout.pisoBase * tRamp);
      for (let v = 0; v < GRADE_CAVERNA_V; v++) {
        const idx = v * GRADE_CAVERNA_U + u;
        if (layout.acessoExterior[idx] !== 1) continue;
        const distCentro = Math.abs(v - (centroV + 0.5));
        const tOmbro = distCentro <= 1.8 ? 0 : smoothstep(1.8, 3.6, distCentro);
        const hAlvo = Math.round(hEixo * (1 - tOmbro * 0.45) + superficieLajes[idx] * (tOmbro * 0.45));
        layout.pisoLajes[idx] = Math.max(PISO_MIN_LAJES + 2, hAlvo);
        layout.tetoLajes[idx] = layout.pisoLajes[idx] + 14;
      }
    }

    // Garante passo máximo <= 2 lajes/tile de u=7 até u=0
    for (let v = 0; v < GRADE_CAVERNA_V; v++) {
      for (let u = ENTRADA_CAVERNA_U - 1; u >= 0; u--) {
        const idx = v * GRADE_CAVERNA_U + u;
        if (layout.acessoExterior[idx] !== 1) continue;
        const proxLajes = u === ENTRADA_CAVERNA_U - 1
          ? layout.pisoBase
          : layout.acessoExterior[v * GRADE_CAVERNA_U + (u + 1)] === 1
            ? layout.pisoLajes[v * GRADE_CAVERNA_U + (u + 1)]
            : layout.pisoBase;
        if (layout.pisoLajes[idx] < proxLajes - 2) {
          layout.pisoLajes[idx] = proxLajes - 2;
        } else if (layout.pisoLajes[idx] > proxLajes + 2) {
          layout.pisoLajes[idx] = proxLajes + 2;
        }
        layout.tetoLajes[idx] = layout.pisoLajes[idx] + 14;
      }
    }

    // 2) Pré-calcula perfil da estrada externa (u = -ESTRADA_CAVERNA_COMPRIMENTO .. -1) acompanhando o terreno
    const estradaLajes = new Int16Array(ESTRADA_CAVERNA_COMPRIMENTO);
    const pisoU0 = layout.pisoLajes[centroV * GRADE_CAVERNA_U + 0];
    for (let k = ESTRADA_CAVERNA_COMPRIMENTO - 1; k >= 0; k--) {
      const uEst = k - ESTRADA_CAVERNA_COMPRIMENTO;
      const [egx, egz] = uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, uEst, centroV);
      const amE = amostrarEnvelopeMundoLajes(cacheMacro, ctxIlhas, ctxEnvelope, parametros, egx, egz);
      const prox = k === ESTRADA_CAVERNA_COMPRIMENTO - 1 ? pisoU0 : estradaLajes[k + 1];
      const nat = amE.ehTerra ? Math.max(PISO_MIN_LAJES - 4, amE.lajesEnv) : prox;
      const distU0 = -uEst;
      const pesoProx = 1 - smoothstep(1, 7, distU0);
      const hBlend = Math.round(nat * (1 - pesoProx * 0.55) + prox * (pesoProx * 0.55));
      estradaLajes[k] = Math.max(1, clamp(hBlend, prox - 2, prox + 2));
    }

    const cantos = [
      uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, -ESTRADA_CAVERNA_COMPRIMENTO - 2, 0),
      uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, GRADE_CAVERNA_U - 1, 0),
      uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, -ESTRADA_CAVERNA_COMPRIMENTO - 2, GRADE_CAVERNA_V - 1),
      uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, GRADE_CAVERNA_U - 1, GRADE_CAVERNA_V - 1),
    ];
    const minGx = Math.min(cantos[0][0], cantos[1][0], cantos[2][0], cantos[3][0]);
    const maxGx = Math.max(cantos[0][0], cantos[1][0], cantos[2][0], cantos[3][0]);
    const minGz = Math.min(cantos[0][1], cantos[1][1], cantos[2][1], cantos[3][1]);
    const maxGz = Math.max(cantos[0][1], cantos[1][1], cantos[2][1], cantos[3][1]);

    const cantosGrade = [
      uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, 0, 0),
      uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, GRADE_CAVERNA_U - 1, 0),
      uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, 0, GRADE_CAVERNA_V - 1),
      uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, GRADE_CAVERNA_U - 1, GRADE_CAVERNA_V - 1),
    ];
    const minGxG = Math.min(cantosGrade[0][0], cantosGrade[1][0], cantosGrade[2][0], cantosGrade[3][0]);
    const maxGxG = Math.max(cantosGrade[0][0], cantosGrade[1][0], cantosGrade[2][0], cantosGrade[3][0]);
    const minGzG = Math.min(cantosGrade[0][1], cantosGrade[1][1], cantosGrade[2][1], cantosGrade[3][1]);
    const maxGzG = Math.max(cantosGrade[0][1], cantosGrade[1][1], cantosGrade[2][1], cantosGrade[3][1]);

    const [acessoGx, acessoGz] = uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, 3, centroV);
    const salas: SalaCavernaInfo[] = layout.salasLocal.map((s) => {
      const [sgx, sgz] = uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, s.u, s.v);
      return {
        nome: s.nome,
        nivel: s.nivel,
        centroGx: sgx,
        centroGz: sgz,
        pisoY: s.pisoLajes * ALTURA_LAJE,
        tetoY: s.tetoLajes * ALTURA_LAJE,
      };
    });
    const salaPrincipal = salas[1] ?? salas[0];
    const salaFinal = salas[salas.length - 1] ?? salaPrincipal;
    const cavSeed = (seedNum ^ m.seedMacico ^ Math.imul(indiceCav + 1, 0x9e3779b1)) >>> 0;
    const tipoCaverna = sortearTipoCaverna(seedNum, cavSeed);
    const temaInimigoCaverna = sortearTemaInimigoCaverna(seedNum, cavSeed);
    const distSpawn = Math.hypot(entGx - spawnX, entGz - spawnZ);
    const profundidade = profundidadeForcada ?? calcularProfundidadeCaverna(m.alturaBlocos, distSpawn, cavSeed);
    const profundidadeBlocos = Math.max(1, (layout.pisoBase - layout.pisoNivel2) * ALTURA_LAJE);

    const cavernaId = indiceCav === 0
      ? `caverna_${tipoCaverna}_${m.id}`
      : `caverna_${tipoCaverna}_${m.id}_${indiceCav}`;

    // Baú de tesouro no fundo da última sala (Câmara Profunda), voltado para quem entra na sala
    const [bauGx, bauGz] = uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, 60, 28);
    const bau: BauCavernaInfo = {
      bauId: `${PREFIXO_BAU_CAVERNA}${cavernaId}`,
      cavernaId,
      gx: bauGx,
      gz: bauGz,
      x: bauGx + 0.5,
      y: salaFinal.pisoY,
      z: bauGz + 0.5,
      yaw: Math.atan2(-dirX, -dirZ),
      profundidade,
      nomeProfundidade: NOMES_PROFUNDIDADE_CAVERNA[profundidade],
    };

    const minerios = gerarMineriosCaverna(
      tipoCaverna,
      layout,
      origemGx,
      origemGz,
      dirX,
      dirZ,
      perpX,
      perpZ,
      cavSeed,
    );
    const inimigos = gerarSpawnsInimigosCaverna(
      temaInimigoCaverna,
      layout,
      origemGx,
      origemGz,
      dirX,
      dirZ,
      perpX,
      perpZ,
      cavSeed,
    );

    return {
      id: cavernaId,
      tipoCaverna,
      nomeTipoCaverna: NOME_TIPO_CAVERNA[tipoCaverna],
      temaInimigoCaverna,
      nomeTemaInimigoCaverna: NOME_TEMA_INIMIGO_CAVERNA[temaInimigoCaverna],
      profundidade,
      profundidadeBlocos,
      seedNum,
      macicoId: m.id,
      perfilMacico: m.perfil,
      macicoAlturaBlocos: m.alturaBlocos,
      dirX,
      dirZ,
      perpX,
      perpZ,
      uMax: GRADE_CAVERNA_U,
      vMax: GRADE_CAVERNA_V,
      origemGx,
      origemGz,
      minGx: minGxG,
      maxGx: maxGxG,
      minGz: minGzG,
      maxGz: maxGzG,
      minGxTotal: minGx,
      maxGxTotal: maxGx,
      minGzTotal: minGz,
      maxGzTotal: maxGz,
      entradaGx: entGx,
      entradaGz: entGz,
      entradaY: layout.pisoBase * ALTURA_LAJE,
      entradaTetoY: (layout.pisoBase + 14) * ALTURA_LAJE,
      acessoGx,
      acessoGz,
      salaCentroGx: salaPrincipal.centroGx,
      salaCentroGz: salaPrincipal.centroGz,
      salaPisoY: salaPrincipal.pisoY,
      salaTetoY: salaPrincipal.tetoY,
      salas,
      bau,
      minerios,
      inimigos,
      grade: layout.grade,
      pisoLajes: layout.pisoLajes,
      tetoLajes: layout.tetoLajes,
      superficieLajes,
      acessoExterior: layout.acessoExterior,
      bocaPortal: layout.bocaPortal,
      estradaLajes,
    };
  };

  const montarPlanoFinal = (lista: CavernaPlanejada[]): PlanoCavernasMundo => {
    const porChunk = new Map<number, CavernaPlanejada[]>();
    const porBalde = new Map<number, CavernaPlanejada[]>();
    let minCx = Infinity;
    let maxCx = -Infinity;
    let minCz = Infinity;
    let maxCz = -Infinity;

    for (let i = 0; i < lista.length; i++) {
      const c = lista[i];
      const cMinCx = Math.floor((c.minGxTotal - 3) / TAMANHO_CHUNK);
      const cMaxCx = Math.floor((c.maxGxTotal + 3) / TAMANHO_CHUNK);
      const cMinCz = Math.floor((c.minGzTotal - 3) / TAMANHO_CHUNK);
      const cMaxCz = Math.floor((c.maxGzTotal + 3) / TAMANHO_CHUNK);
      if (cMinCx < minCx) minCx = cMinCx;
      if (cMaxCx > maxCx) maxCx = cMaxCx;
      if (cMinCz < minCz) minCz = cMinCz;
      if (cMaxCz > maxCz) maxCz = cMaxCz;
      for (let cz = cMinCz; cz <= cMaxCz; cz++) {
        for (let cx = cMinCx; cx <= cMaxCx; cx++) {
          const kc = chaveChunk(cx, cz);
          let arr = porChunk.get(kc);
          if (!arr) {
            arr = [];
            porChunk.set(kc, arr);
          }
          arr.push(c);
        }
      }
      const bMinX = (c.minGxTotal - 3) >> BALDE_SHIFT;
      const bMaxX = (c.maxGxTotal + 3) >> BALDE_SHIFT;
      const bMinZ = (c.minGzTotal - 3) >> BALDE_SHIFT;
      const bMaxZ = (c.maxGzTotal + 3) >> BALDE_SHIFT;
      for (let bz = bMinZ; bz <= bMaxZ; bz++) {
        for (let bx = bMinX; bx <= bMaxX; bx++) {
          const kb = chaveBalde(bx, bz);
          let arr = porBalde.get(kb);
          if (!arr) {
            arr = [];
            porBalde.set(kb, arr);
          }
          arr.push(c);
        }
      }
    }

    if (lista.length === 0) {
      return {
        cavernaPrincipal: null,
        cavernas: [],
        porChunk,
        porBalde,
        minCx: 0,
        maxCx: -1,
        minCz: 0,
        maxCz: -1,
      };
    }

    return {
      cavernaPrincipal: lista[0],
      cavernas: lista,
      porChunk,
      porBalde,
      minCx,
      maxCx,
      minCz,
      maxCz,
    };
  };

  const cavernasAceitas: CavernaPlanejada[] = [];
  const baldesSobreposicao = new Map<number, CavernaPlanejada[]>();

  const sobrepoeAlgumaCaverna = (
    minGx: number,
    maxGx: number,
    minGz: number,
    maxGz: number,
    margem = 14,
  ): boolean => {
    const b0x = (minGx - margem) >> BALDE_SHIFT;
    const b1x = (maxGx + margem) >> BALDE_SHIFT;
    const b0z = (minGz - margem) >> BALDE_SHIFT;
    const b1z = (maxGz + margem) >> BALDE_SHIFT;
    for (let bz = b0z; bz <= b1z; bz++) {
      for (let bx = b0x; bx <= b1x; bx++) {
        const arr = baldesSobreposicao.get(chaveBalde(bx, bz));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const c = arr[i];
          if (
            maxGx + margem >= c.minGxTotal &&
            minGx - margem <= c.maxGxTotal &&
            maxGz + margem >= c.minGzTotal &&
            minGz - margem <= c.maxGzTotal
          ) {
            return true;
          }
        }
      }
    }
    return false;
  };

  const registrarCavernaAceita = (cav: CavernaPlanejada) => {
    cavernasAceitas.push(cav);
    const margem = 16;
    const b0x = (cav.minGxTotal - margem) >> BALDE_SHIFT;
    const b1x = (cav.maxGxTotal + margem) >> BALDE_SHIFT;
    const b0z = (cav.minGzTotal - margem) >> BALDE_SHIFT;
    const b1z = (cav.maxGzTotal + margem) >> BALDE_SHIFT;
    for (let bz = b0z; bz <= b1z; bz++) {
      for (let bx = b0x; bx <= b1x; bx++) {
        const kb = chaveBalde(bx, bz);
        let arr = baldesSobreposicao.get(kb);
        if (!arr) {
          arr = [];
          baldesSobreposicao.set(kb, arr);
        }
        arr.push(cav);
      }
    }
  };

  const tentarEncaixarCaverna = (
    m: MacicoTectonico,
    cxMac: number,
    czMac: number,
    dirX: -1 | 0 | 1,
    dirZ: -1 | 0 | 1,
    distIni: number,
    passe: {
      margemPortal: number;
      margemOmbro: number;
      margemMiolo: number;
      maxDiffAprox: number;
      maxRatioAltura: number;
      maxEntradaLajesAbs: number;
    },
    seedExtra: number,
    verificarSobreposicao: boolean,
    profundidadeForcada?: ProfundidadeCaverna,
    melhorAtual?: MelhorCandidatoCav | null,
  ): MelhorCandidatoCav | null => {
    const perpX = -dirZ;
    const perpZ = dirX;
    const origemGx = cxMac - dirX * distIni - perpX * centroV;
    const origemGz = czMac - dirZ * distIni - perpZ * centroV;

    const maxLajesPorRatio = passe.maxRatioAltura >= 1
      ? passe.maxEntradaLajesAbs
      : Math.max(
          PISO_MIN_LAJES + 26,
          Math.round((m.alturaBlocos * passe.maxRatioAltura) / ALTURA_LAJE),
        );
    const limiteEntradaLajes = Math.min(passe.maxEntradaLajesAbs, maxLajesPorRatio);

    const [entGx, entGz] = uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, ENTRADA_CAVERNA_U, centroV);
    if (Math.hypot(entGx - spawnX, entGz - spawnZ) < 42) return null;

    if (verificarSobreposicao) {
      const c0 = uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, -ESTRADA_CAVERNA_COMPRIMENTO - 2, 0);
      const c1 = uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, GRADE_CAVERNA_U - 1, 0);
      const c2 = uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, -ESTRADA_CAVERNA_COMPRIMENTO - 2, GRADE_CAVERNA_V - 1);
      const c3 = uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, GRADE_CAVERNA_U - 1, GRADE_CAVERNA_V - 1);
      const minGxC = Math.min(c0[0], c1[0], c2[0], c3[0]);
      const maxGxC = Math.max(c0[0], c1[0], c2[0], c3[0]);
      const minGzC = Math.min(c0[1], c1[1], c2[1], c3[1]);
      const maxGzC = Math.max(c0[1], c1[1], c2[1], c3[1]);
      if (minGxC < MUNDO_MIN_X + 20 || maxGxC > MUNDO_MAX_X - 20 || minGzC < MUNDO_MIN_Z + 20 || maxGzC > MUNDO_MAX_Z - 20) {
        return null;
      }
      if (sobrepoeAlgumaCaverna(minGxC, maxGxC, minGzC, maxGzC, 3)) return null;
    }

    const minLajeSolo = verificarSobreposicao ? PISO_MIN_LAJES_INTERIOR + 5 : PISO_MIN_LAJES + 2;
    const [peGx, peGz] = uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, 0, centroV);
    const amPe = amostrarEnvelopeMundoLajes(cacheMacro, ctxIlhas, ctxEnvelope, parametros, peGx, peGz);
    if (!amPe.ehTerra || amPe.lajesEnv < minLajeSolo || amPe.lajesEnv > limiteEntradaLajes) return null;

    const [bocaExtGx, bocaExtGz] = uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, ENTRADA_CAVERNA_U - 2, centroV);
    const amExt = amostrarEnvelopeMundoLajes(cacheMacro, ctxIlhas, ctxEnvelope, parametros, bocaExtGx, bocaExtGz);
    if (!amExt.ehTerra || amExt.lajesEnv < minLajeSolo || amExt.lajesEnv > limiteEntradaLajes + 10) return null;

    if (Math.abs(amExt.lajesEnv - amPe.lajesEnv) > passe.maxDiffAprox) return null;
    if (amPe.lajesEnv > amExt.lajesEnv + 6) return null;

    if (!verificarSobreposicao) {
      const [meioGx, meioGz] = uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, 3, centroV);
      const amMeio = amostrarEnvelopeMundoLajes(cacheMacro, ctxIlhas, ctxEnvelope, parametros, meioGx, meioGz);
      if (!amMeio.ehTerra || amMeio.lajesEnv < minLajeSolo || amMeio.lajesEnv > limiteEntradaLajes + 8) return null;
      if (Math.abs(amMeio.lajesEnv - (amPe.lajesEnv + amExt.lajesEnv) * 0.5) > 8) return null;
    }

    const pisoEntrada = verificarSobreposicao
      ? Math.max(PISO_MIN_LAJES_INTERIOR + 11, Math.min(amPe.lajesEnv, amExt.lajesEnv) - 9)
      : Math.max(PISO_MIN_LAJES + 20, Math.round(amPe.lajesEnv * 0.55 + amExt.lajesEnv * 0.45) - 1);
    if (pisoEntrada > limiteEntradaLajes) return null;

    const ratioH = (pisoEntrada * ALTURA_LAJE) / Math.max(1, m.alturaBlocos);
    const scoreBaixa = pisoEntrada + ratioH * 28;
    if (melhorAtual && scoreBaixa >= melhorAtual.scoreBaixa) return null;

    for (const [ku, kv] of pontosChaveSala) {
      const [kgx, kgz] = uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, ku, kv);
      const amK = amostrarEnvelopeMundoLajes(cacheMacro, ctxIlhas, ctxEnvelope, parametros, kgx, kgz);
      const reqMin = ku === ENTRADA_CAVERNA_U
        ? pisoEntrada + 14 + passe.margemPortal
        : ku <= ENTRADA_CAVERNA_U + 3
          ? pisoEntrada + 14 + passe.margemPortal + 4
          : pisoEntrada + 14 + Math.min(passe.margemMiolo, 6);
      if (!amK.ehTerra || amK.lajesEnv < reqMin) return null;
    }

    if (entradaOuEstradaTemAgua(origemGx, origemGz, dirX, dirZ, perpX, perpZ)) return null;

    const dropExtra = profundidadeForcada ? (profundidadeForcada - 1) * 3 : 0;
    const layout = construirGradeMultiNivel((seedNum ^ m.seedMacico ^ seedExtra) >>> 0, pisoEntrada, dropExtra);

    const superficieLajes = new Int16Array(GRADE_CAVERNA_U * GRADE_CAVERNA_V);
    for (let v = 0; v < GRADE_CAVERNA_V; v++) {
      for (let u = 0; u < GRADE_CAVERNA_U; u++) {
        const idx = v * GRADE_CAVERNA_U + u;
        const cod = layout.grade[idx];
        const ehOmbro = u >= ENTRADA_CAVERNA_U && u <= ENTRADA_CAVERNA_U + 3 && Math.abs(v - centroV) <= 4;
        if (verificarSobreposicao && cod === CODIGO_CELULA_CAVERNA.ROCHA && !ehOmbro) {
          superficieLajes[idx] = layout.tetoLajes[idx];
          continue;
        }
        const [gx, gz] = uvParaMundo(origemGx, origemGz, dirX, dirZ, perpX, perpZ, u, v);
        const am = amostrarEnvelopeMundoLajes(cacheMacro, ctxIlhas, ctxEnvelope, parametros, gx, gz);
        if (!am.ehTerra) return null;
        superficieLajes[idx] = am.lajesEnv;

        if (ehOmbro) {
          const dv = v - centroV;
          if (dv === -3 || dv === -2 || dv === 3 || dv === 4) {
            if (am.lajesEnv < layout.pisoBase + passe.margemOmbro + 10) return null;
          }
        }

        if (cod !== CODIGO_CELULA_CAVERNA.ROCHA && cod !== CODIGO_CELULA_CAVERNA.ABERTURA) {
          const margemMin = u === ENTRADA_CAVERNA_U
            ? passe.margemPortal
            : u <= ENTRADA_CAVERNA_U + 3
              ? passe.margemPortal + 4
              : passe.margemMiolo;
          if (am.lajesEnv - layout.tetoLajes[idx] < margemMin) return null;
        }
      }
    }

    return {
      scoreBaixa,
      m,
      dirX,
      dirZ,
      perpX,
      perpZ,
      origemGx,
      origemGz,
      entGx,
      entGz,
      layout,
      superficieLajes,
    };
  };

  // FASE 1: Seleciona a cavernaPrincipal (index 0) exatamente como antes (perto do spawn, entrada baixa).
  let cavPrincipalCand: MelhorCandidatoCav | null = null;
  for (const passe of passes) {
    let melhor: MelhorCandidatoCav | null = null;
    const limiteMontanhas = Math.min(candidatos.length, passe.maxRatioAltura < 1 ? 48 : 64);

    for (let ci = 0; ci < limiteMontanhas; ci++) {
      const m = candidatos[ci].macico;
      const cxMac = Math.round((m.x0 + m.x1) * 0.5);
      const czMac = Math.round((m.z0 + m.z1) * 0.5);
      const distBase = Math.round(clamp(m.raioBase * 0.92, 34, m.raioBase * 1.18));

      for (let di = 0; di < 4; di++) {
        const [dirX, dirZ] = dirsCardeais[(rotStart + di) & 3];
        for (const deltaDist of [28, 24, 20, 16, 12, 8, 4, 0, -4, -8, -12, -16, -20]) {
          const cand = tentarEncaixarCaverna(
            m,
            cxMac,
            czMac,
            dirX,
            dirZ,
            distBase + deltaDist,
            passe,
            0,
            false,
            undefined,
            melhor,
          );
          if (!cand) continue;
          melhor = cand;
          const ratioH = (cand.layout.pisoBase * ALTURA_LAJE) / Math.max(1, m.alturaBlocos);
          if (cand.layout.pisoBase <= pisoBaixoRapidoLajes && ratioH <= 0.34) {
            cavPrincipalCand = melhor;
            break;
          }
        }
        if (cavPrincipalCand) break;
      }
      if (cavPrincipalCand || (melhor && ci >= 5)) {
        cavPrincipalCand = cavPrincipalCand ?? melhor;
        break;
      }
    }
    if (!cavPrincipalCand && melhor) cavPrincipalCand = melhor;
    if (cavPrincipalCand) break;
  }

  if (cavPrincipalCand) {
    registrarCavernaAceita(construirCavernaDeCandidato(cavPrincipalCand, 0));
  }

  // FASE 2: Espalha cavernas em rodadas (round-robin) por TODOS os maciços do mundo para evitar aglomeração.
  const passeExtra = {
    margemPortal: 2,
    margemOmbro: 1,
    margemMiolo: 2,
    maxDiffAprox: 28,
    maxRatioAltura: 1.0,
    maxEntradaLajesAbs: 220,
  };
  const todosMacicos: MacicoTectonico[] = [];
  for (let ii = 0; ii < todasMassas.length; ii++) {
    const ilha = todasMassas[ii];
    for (let mi = 0; mi < ilha.macicos.length; mi++) {
      const m = ilha.macicos[mi];
      if (m.perfil === 'pico_vulcanico') continue;
      if (m.alturaBlocos < 14 || m.raioBase < 26) continue;
      todosMacicos.push(m);
    }
  }
  todosMacicos.sort((a, b) => b.raioBase - a.raioBase || a.id - b.id);

  const colocadasPorMacico = new Int16Array(todosMacicos.length);
  const shiftsPorRodada: ReadonlyArray<ReadonlyArray<number>> = [
    [0],
    [-46, 46],
    [-92, 92, -138, 138],
  ];
  const deltasPorRodada: ReadonlyArray<ReadonlyArray<number>> = [
    [28, 10, -8, -26],
    [44, 24, 4, -16, -36, -56, -76],
    [44, 24, 4, -16, -36, -56, -76],
  ];
  for (let rodada = 0; rodada < shiftsPorRodada.length && cavernasAceitas.length < TOTAL_CAVERNAS_MUNDO; rodada++) {
    const shifts = shiftsPorRodada[rodada];
    const deltas = deltasPorRodada[rodada];
    const tetoMacicoRodada = rodada === 0 ? 2 : rodada === 1 ? 6 : 16;

    for (let mi = 0; mi < todosMacicos.length && cavernasAceitas.length < TOTAL_CAVERNAS_MUNDO; mi++) {
      const m = todosMacicos[mi];
      const maxMac = m.raioBase >= 110 ? 16 : m.raioBase >= 80 ? 10 : m.raioBase >= 55 ? 6 : 3;
      const limite = Math.min(tetoMacicoRodada, maxMac);
      if (colocadasPorMacico[mi] >= limite) continue;

      const cxMac = Math.round((m.x0 + m.x1) * 0.5);
      const czMac = Math.round((m.z0 + m.z1) * 0.5);
      const distBase = Math.round(clamp(m.raioBase * 0.90, 24, m.raioBase * 1.18));

      for (let si = 0; si < shifts.length; si++) {
        const shiftLat = shifts[si];
        if (Math.abs(shiftLat) > m.raioBase * 1.2) continue;
        if (colocadasPorMacico[mi] >= limite || cavernasAceitas.length >= TOTAL_CAVERNAS_MUNDO) break;

        for (let di = 0; di < 4; di++) {
          if (colocadasPorMacico[mi] >= limite || cavernasAceitas.length >= TOTAL_CAVERNAS_MUNDO) break;
          const [dirX, dirZ] = dirsCardeais[(rotStart + di + mi) & 3];
          const perpX = -dirZ;
          const perpZ = dirX;
          const cxS = cxMac + perpX * shiftLat;
          const czS = czMac + perpZ * shiftLat;

          for (let dd = 0; dd < deltas.length; dd++) {
            const deltaDist = deltas[dd];
            const seedExtra = (mi * 97 + di * 31 + shiftLat * 7 + deltaDist * 3) & 0x7fff;
            const distSpawn = Math.hypot(cxS - spawnX, czS - spawnZ);
            const prof = calcularProfundidadeCaverna(m.alturaBlocos, distSpawn, m.seedMacico ^ seedExtra);
            const cand = tentarEncaixarCaverna(
              m,
              cxS,
              czS,
              dirX,
              dirZ,
              distBase + deltaDist,
              passeExtra,
              seedExtra,
              true,
              prof,
            );
            if (!cand) continue;
            registrarCavernaAceita(construirCavernaDeCandidato(cand, cavernasAceitas.length, prof));
            colocadasPorMacico[mi]++;
            if (colocadasPorMacico[mi] >= limite || cavernasAceitas.length >= TOTAL_CAVERNAS_MUNDO) break;
          }
        }
      }
    }
  }

  // FASE 3: Completa até ~100 cavernas varrendo encostas e morros secundários em todas as massas continentais.
  if (cavernasAceitas.length < TOTAL_CAVERNAS_MUNDO && todosMacicos.length > 0) {
    const passo = 24;
    const macFallbackBase = todosMacicos[0];
    const passeColina = {
      margemPortal: 2,
      margemOmbro: 1,
      margemMiolo: 2,
      maxDiffAprox: 28,
      maxRatioAltura: 1.0,
      maxEntradaLajesAbs: 230,
    };
    const massaCount = todasMassas.length;
    for (let ii = 0; ii < massaCount && cavernasAceitas.length < TOTAL_CAVERNAS_MUNDO; ii++) {
      const ilha = todasMassas[ii];
      if (!ilha.ehContinente && ilha.raio < 120) continue;
      const rSpan = Math.min(ilha.raio * 0.95, 3200);
      for (let dz = -rSpan; dz <= rSpan && cavernasAceitas.length < TOTAL_CAVERNAS_MUNDO; dz += passo) {
        for (let dx = -rSpan; dx <= rSpan && cavernasAceitas.length < TOTAL_CAVERNAS_MUNDO; dx += passo) {
          const tx = Math.round(ilha.cx + dx);
          const tz = Math.round(ilha.cz + dz);
          const amC = amostrarEnvelopeMundoLajes(cacheMacro, ctxIlhas, ctxEnvelope, parametros, tx, tz);
          if (!amC.ehTerra || amC.lajesEnv < 24) continue;

          const altEstBlocos = Math.max(16, amC.lajesEnv * ALTURA_LAJE);
          const fakeMac: MacicoTectonico = {
            ...macFallbackBase,
            id: 9000 + cavernasAceitas.length,
            alturaBlocos: altEstBlocos,
            seedMacico: (seedNum ^ Math.imul(tx, 73856093) ^ Math.imul(tz, 19349663)) >>> 0,
            x0: tx - 60,
            x1: tx + 60,
            z0: tz - 60,
            z1: tz + 60,
            raioBase: 60,
          };
          const distSpawn = Math.hypot(tx - spawnX, tz - spawnZ);
          const prof = calcularProfundidadeCaverna(altEstBlocos, distSpawn, fakeMac.seedMacico);
          for (let di = 0; di < 4; di++) {
            const [dirX, dirZ] = dirsCardeais[(rotStart + di + cavernasAceitas.length) & 3];
            let colocou = false;
            for (const distIni of [12, 26, 40, 54]) {
              const cand = tentarEncaixarCaverna(
                fakeMac,
                tx,
                tz,
                dirX,
                dirZ,
                distIni,
                passeColina,
                cavernasAceitas.length * 13 + di,
                true,
                prof,
              );
              if (!cand) continue;
              registrarCavernaAceita(construirCavernaDeCandidato(cand, cavernasAceitas.length, prof));
              colocou = true;
              break;
            }
            if (colocou) break;
          }
        }
      }
    }
  }

  return montarPlanoFinal(cavernasAceitas);
}

/** Retorna a lista de cavernas que interceptam o chunk `(cx, cz)` em O(1). */
export function obterCavernasNoChunk(
  plano: PlanoCavernasMundo | null | undefined,
  cx: number,
  cz: number,
): readonly CavernaPlanejada[] {
  if (!plano || plano.cavernas.length === 0) return [];
  return plano.porChunk.get(chaveChunk(cx, cz)) ?? [];
}

/** Retorna cavernas próximas a `(wx, wz)` usando exclusivamente os baldes espaciais locais (zero varredura global). */
export function obterCavernasProximas(
  plano: PlanoCavernasMundo | null | undefined,
  wx: number,
  wz: number,
  raioBlocos = 110,
): CavernaPlanejada[] {
  if (!plano || plano.cavernas.length === 0) return [];
  const b0x = Math.floor(wx - raioBlocos) >> BALDE_SHIFT;
  const b1x = Math.floor(wx + raioBlocos) >> BALDE_SHIFT;
  const b0z = Math.floor(wz - raioBlocos) >> BALDE_SHIFT;
  const b1z = Math.floor(wz + raioBlocos) >> BALDE_SHIFT;
  const vistas = new Set<string>();
  const out: CavernaPlanejada[] = [];
  for (let bz = b0z; bz <= b1z; bz++) {
    for (let bx = b0x; bx <= b1x; bx++) {
      const arr = plano.porBalde.get(chaveBalde(bx, bz));
      if (!arr) continue;
      for (let i = 0; i < arr.length; i++) {
        const c = arr[i];
        if (vistas.has(c.id)) continue;
        vistas.add(c.id);
        out.push(c);
      }
    }
  }
  return out;
}

/** Verifica em O(1) se o chunk `(cx, cz)` cruza alguma caverna (incluindo estrada e halo). */
export function chunkInterceptaCaverna(
  plano: PlanoCavernasMundo | null | undefined,
  cx: number,
  cz: number,
): boolean {
  if (!plano || plano.cavernas.length === 0) return false;
  return plano.porChunk.has(chaveChunk(cx, cz));
}

/** Retorna a caverna dona da célula `(gx, gz)` (AABB estrita da grade 68×42) em O(1). */
export function obterCavernaNaCelula(
  plano: PlanoCavernasMundo | null | undefined,
  gx: number,
  gz: number,
): CavernaPlanejada | null {
  if (!plano || plano.cavernas.length === 0) return null;
  const arr = plano.porBalde.get(chaveBalde(gx >> BALDE_SHIFT, gz >> BALDE_SHIFT));
  if (!arr) return null;
  for (let i = 0; i < arr.length; i++) {
    const c = arr[i];
    if (gx >= c.minGx && gx <= c.maxGx && gz >= c.minGz && gz <= c.maxGz) {
      return c;
    }
  }
  return null;
}

/** Consulta O(1) a célula inteira `(gx, gz)` na planta das cavernas. Retorna `null` fora das AABBs. */
export function obterCelulaCaverna(
  plano: PlanoCavernasMundo | null | undefined,
  gx: number,
  gz: number,
): CelulaCaverna | null {
  const c = obterCavernaNaCelula(plano, gx, gz);
  if (!c) return null;
  const [u, v] = mundoParaUv(c, gx, gz);
  if (u < 0 || u >= c.uMax || v < 0 || v >= c.vMax) return null;
  const idx = v * c.uMax + u;
  const tipo = TIPO_POR_CODIGO_CAVERNA[c.grade[idx]] ?? 'ROCHA';
  const ehAcessoExterior = c.acessoExterior[idx] === 1;
  const ehBocaPortal = c.bocaPortal[idx] === 1;
  const temTeto =
    tipo === 'ENTRADA' || tipo === 'CORREDOR' || tipo === 'RAMPA' || tipo === 'SALA';
  const pisoL = c.pisoLajes[idx];
  const tetoL = c.tetoLajes[idx];
  return {
    gx,
    gz,
    localU: u,
    localV: v,
    tipo,
    pisoLajes: pisoL,
    tetoLajes: tetoL,
    alturaLivreLajes: Math.max(0, tetoL - pisoL),
    superficieLajes: c.superficieLajes[idx],
    temTeto,
    ehAcessoExterior,
    ehBocaPortal,
    ehAndavel: temTeto || ehAcessoExterior,
  };
}

/**
 * Consulta O(1) se `(gx, gz)` pertence à estrada livre que conduz à entrada de alguma caverna.
 */
export function obterInfoEstradaEntradaCaverna(
  plano: PlanoCavernasMundo | null | undefined,
  gx: number,
  gz: number,
): { u: number; v: number; lajeAlvo: number; ehLeito: boolean; ehMargem: boolean } | null {
  if (!plano || plano.cavernas.length === 0) return null;
  const arr = plano.porBalde.get(chaveBalde(gx >> BALDE_SHIFT, gz >> BALDE_SHIFT));
  if (!arr) return null;
  for (let i = 0; i < arr.length; i++) {
    const c = arr[i];
    if (gx < c.minGxTotal - 1 || gx > c.maxGxTotal + 1 || gz < c.minGzTotal - 1 || gz > c.maxGzTotal + 1) continue;
    const [u, v] = mundoParaUv(c, gx, gz);
    if (u < -ESTRADA_CAVERNA_COMPRIMENTO || u >= 0) continue;
    if (v < CAVERNA_CENTRO_V - 2 || v > CAVERNA_CENTRO_V + 3) continue;
    const idxE = u + ESTRADA_CAVERNA_COMPRIMENTO;
    const lajeAlvo = c.estradaLajes[idxE] ?? Math.round(c.entradaY / ALTURA_LAJE);
    const ehLeito = v >= CAVERNA_CENTRO_V - 1 && v <= CAVERNA_CENTRO_V + 2;
    return { u, v, lajeAlvo, ehLeito, ehMargem: !ehLeito };
  }
  return null;
}

/** Retorna true se `(gx, gz)` pertence à estrada livre ou à área esculpida da entrada externa de alguma caverna. */
export function pontoEmAcessoEntradaCaverna(
  plano: PlanoCavernasMundo | null | undefined,
  gx: number,
  gz: number,
): boolean {
  if (!plano || plano.cavernas.length === 0) return false;
  if (obterInfoEstradaEntradaCaverna(plano, gx, gz)) return true;
  const c = obterCavernaNaCelula(plano, gx, gz);
  if (!c) return false;
  const [u, v] = mundoParaUv(c, gx, gz);
  if (u < 0 || u >= c.uMax || v < 0 || v >= c.vMax) return false;
  const idx = v * c.uMax + u;
  return c.acessoExterior[idx] === 1 || c.bocaPortal[idx] === 1;
}

/**
 * Avalia em tempo O(1) a altura interpolada exata (piso e teto) no ponto contínuo `(wx, wz)`
 * dentro de células andáveis da caverna. Retorna `null` se não estiver sobre uma célula andável.
 */
export function amostrarAlturasCavernaInterpolada(
  plano: PlanoCavernasMundo | null | undefined,
  wx: number,
  wz: number,
): { pisoY: number; tetoY: number; cel: CelulaCaverna } | null {
  const gx = Math.floor(wx);
  const gz = Math.floor(wz);
  const cel = obterCelulaCaverna(plano, gx, gz);
  if (!cel || !cel.ehAndavel) return null;

  const u = clamp(wx - gx, 0, 1);
  const v = clamp(wz - gz, 0, 1);

  const alturaCanto = (vx: number, vz: number): [number, number] => {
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
    const p = contPiso > 0 ? somaPiso / contPiso : cel.pisoLajes * ALTURA_LAJE;
    const t = contTeto > 0 ? somaTeto / contTeto : cel.tetoLajes * ALTURA_LAJE;
    return [p, t];
  };

  const [pNW, tNW] = alturaCanto(gx, gz);
  const [pSW, tSW] = alturaCanto(gx, gz + 1);
  const [pSE, tSE] = alturaCanto(gx + 1, gz + 1);
  const [pNE, tNE] = alturaCanto(gx + 1, gz);

  const pN = pNW * (1 - u) + pNE * u;
  const pS = pSW * (1 - u) + pSE * u;
  const pisoY = pN * (1 - v) + pS * v;

  const tN = tNW * (1 - u) + tNE * u;
  const tS = tSW * (1 - u) + tSE * u;
  const tetoY = tN * (1 - v) + tS * v;

  return { pisoY, tetoY, cel };
}

/**
 * Consulta espacial 3D O(1) para física de jogador, câmera e criaturas.
 */
export function consultarCavernaEmMundo(
  plano: PlanoCavernasMundo | null | undefined,
  wx: number,
  footY: number,
  wz: number,
): ResultadoConsultaCaverna3D | null {
  const gx = Math.floor(wx);
  const gz = Math.floor(wz);
  const c = obterCavernaNaCelula(plano, gx, gz);
  if (!c) return null;

  const cel = obterCelulaCaverna(plano, gx, gz);
  if (!cel) return null;

  const distCentroSala = Math.hypot(wx - (c.salaCentroGx + 0.5), wz - (c.salaCentroGz + 0.5));

  if (!cel.ehAndavel) {
    return {
      estado: 'superficie',
      emCaverna: false,
      tipo: cel.tipo,
      andavel: false,
      pisoY: cel.superficieLajes * ALTURA_LAJE,
      tetoY: cel.tetoLajes * ALTURA_LAJE,
      ehAcessoExterior: false,
      ehBocaPortal: false,
      localU: cel.localU,
      temTeto: cel.temTeto,
      distanciaCentroSala: distCentroSala,
    };
  }

  const interp = amostrarAlturasCavernaInterpolada(plano, wx, wz);
  const pisoY = interp ? interp.pisoY : cel.pisoLajes * ALTURA_LAJE;
  const tetoY = interp ? interp.tetoY : cel.tetoLajes * ALTURA_LAJE;

  if (cel.ehAcessoExterior) {
    const pertoEntrada = footY <= pisoY + 2.4 && footY >= pisoY - 2.0;
    return {
      estado: pertoEntrada ? 'entrada' : 'superficie',
      emCaverna: pertoEntrada,
      tipo: cel.tipo,
      andavel: true,
      pisoY,
      tetoY,
      ehAcessoExterior: true,
      ehBocaPortal: false,
      localU: cel.localU,
      temTeto: cel.temTeto,
      distanciaCentroSala: distCentroSala,
    };
  }

  const dentroVertical = footY < tetoY - 0.15;
  if (!dentroVertical) {
    return {
      estado: 'superficie',
      emCaverna: false,
      tipo: cel.tipo,
      andavel: true,
      pisoY,
      tetoY,
      ehAcessoExterior: false,
      ehBocaPortal: cel.ehBocaPortal,
      localU: cel.localU,
      temTeto: cel.temTeto,
      distanciaCentroSala: distCentroSala,
    };
  }

  return {
    estado: cel.tipo === 'ENTRADA' ? 'entrada' : 'interior',
    emCaverna: true,
    tipo: cel.tipo,
    andavel: true,
    pisoY,
    tetoY,
    ehAcessoExterior: false,
    ehBocaPortal: cel.ehBocaPortal,
    localU: cel.localU,
    temTeto: cel.temTeto,
    distanciaCentroSala: distCentroSala,
  };
}

/**
 * Resolve colisão horizontal contra as paredes rochosas e altura mínima livre da caverna
 * quando o jogador/entidade está dentro do volume de qualquer caverna.
 */
export function resolverMovimentoHorizontalCaverna(
  plano: PlanoCavernasMundo | null | undefined,
  candX: number,
  candZ: number,
  oldX: number,
  oldZ: number,
  footY: number,
  alturaEntidade: number,
  raioEntidade: number,
): [number, number] {
  const c =
    obterCavernaNaCelula(plano, Math.floor(oldX), Math.floor(oldZ)) ??
    obterCavernaNaCelula(plano, Math.floor(candX), Math.floor(candZ));
  if (!c) return [candX, candZ];

  const podeOcupar = (px: number, pz: number): boolean => {
    const consOld = consultarCavernaEmMundo(plano, oldX, footY, oldZ);
    const naAproximacao = !consOld || consOld.ehAcessoExterior || consOld.ehBocaPortal;
    const r = naAproximacao ? Math.min(raioEntidade, 0.22) : raioEntidade;
    const d = r * 0.7071;
    const offsetsX = [0, r, -r, 0, 0, d, -d, d, -d];
    const offsetsZ = [0, 0, 0, r, -r, d, d, -d, -d];
    for (let k = 0; k < 9; k++) {
      const tx = Math.floor(px + offsetsX[k]);
      const tz = Math.floor(pz + offsetsZ[k]);
      const cel = obterCelulaCaverna(plano, tx, tz);
      if (!cel) continue;
      if (cel.tipo === 'ROCHA') {
        if (cel.localU < ENTRADA_CAVERNA_U) continue;
        const dentroVolume = Boolean(consOld?.emCaverna && !consOld.ehAcessoExterior);
        const naFaixaVerticalTunel = footY < c.entradaTetoY - 0.1;
        if (dentroVolume) return false;
        if (consOld?.ehAcessoExterior && naFaixaVerticalTunel && cel.localU >= ENTRADA_CAVERNA_U) {
          const [oldU] = mundoParaUv(c, Math.floor(oldX), Math.floor(oldZ));
          if (oldU < ENTRADA_CAVERNA_U) {
            const [, tv] = mundoParaUv(c, tx, tz);
            if (tv >= CAVERNA_CENTRO_V - 1 && tv <= CAVERNA_CENTRO_V + 2) continue;
          }
          return false;
        }
        continue;
      }
      if (cel.temTeto) {
        const pisoT = cel.pisoLajes * ALTURA_LAJE;
        const tetoT = cel.tetoLajes * ALTURA_LAJE;
        if (footY < tetoT - 0.15) {
          if (footY + alturaEntidade > tetoT + 0.08) return false;
          if (pisoT > footY + 1.05) return false;
        }
      }
    }
    return true;
  };

  if (podeOcupar(candX, candZ)) return [candX, candZ];
  if (podeOcupar(candX, oldZ)) return [candX, oldZ];
  if (podeOcupar(oldX, candZ)) return [oldX, candZ];
  return [oldX, oldZ];
}
