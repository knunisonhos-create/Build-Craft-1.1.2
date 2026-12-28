/**
 * Planejamento determinístico dos ~100 "Vilarejos em Ruínas" espalhados pelo mundo:
 * - 4 casas em ruínas SEM telhado com muretas de tijolos, pilares, colunas e pedras quebradas
 * - 1 baú escondido dentro de uma das 4 casas com itens aleatórios escalados pela força dos monstros
 * - Monstros variados protegendo cada ruína (esqueletos, lobos, lobisomens, ladrões, goblins, trolls, bruxas, etc.)
 * - Construção sob demanda (lazy) quando o jogador se aproxima, nunca instanciando 100 grupos 3D de uma vez
 */

import { LISTA_BIOMAS } from '../dados/biomas';
import {
  MUNDO_MAX_X,
  MUNDO_MAX_Z,
  MUNDO_MIN_X,
  MUNDO_MIN_Z,
  type ParametrosGeracao,
} from '../tipos';
import type { TipoCriatura } from '../render/criaturas/catalogo';
import { criarContextoGeracaoMundo } from '../gen/mundo/alturaChunk';
import { avaliarBiomaAncoras } from '../gen/mundo/biomasIlha';
import { avaliarCampoRio } from '../gen/mundo/campoRios';
import { avaliarEnvelopeNoPonto } from '../gen/mundo/envelope';
import { avaliarIlhasNoPonto } from '../gen/mundo/ilhas';
import { hashSeed } from '../gen/ruido';
import { alturaNaLaje } from './iaVilaLogica';
import {
  CATALOGO_ITENS,
  criarBauTesteInicial,
  type SlotInventario,
  type TipoItemId,
} from './inventarioLogica';

export const NOME_VILAREJO_RUINAS = 'Vilarejo em Ruínas';
export const ID_VILAREJO_RUINAS_INICIAL = 'vilarejo_ruinas_inicial';
export const COR_MAPA_VILAREJO_RUINAS = '#9ca3af';
export const RAIO_PLANO_VILAREJO_RUINAS = 15.5;
export const RAIO_CENTRO_LIVRE_RUINAS = 4.2;
export const TOTAL_CASAS_VILAREJO_RUINAS = 4;
export const TOTAL_VILAREJOS_RUINAS_MUNDO = 100;
export const RAIO_CONSTRUCAO_VILAREJO_RUINAS = 165;
export const PREFIXO_BAU_RUINA = 'ruina_bau_';

export type TierRuina = 1 | 2 | 3 | 4;

export interface InfoVilarejoRuinasMapa {
  ruinasId: string;
  nome: string;
  mundoX: number;
  mundoZ: number;
  alturaBase: number;
  corMapa: string;
  tier: TierRuina;
}

export interface BlocoMuretaRuina {
  x: number;
  z: number;
  largura: number;
  profundidade: number;
  altura: number;
}

export interface PilarRuina {
  x: number;
  z: number;
  largura: number;
  altura: number;
  temCapitel: boolean;
}

export interface CasaRuinaPlano {
  indice: number;
  localX: number;
  localZ: number;
  yaw: number;
  largura: number;
  profundidade: number;
  muretas: BlocoMuretaRuina[];
  pilares: PilarRuina[];
  pedrasLocais: Array<{
    x: number;
    z: number;
    escalaX: number;
    escalaY: number;
    escalaZ: number;
    rotY: number;
  }>;
}

export interface ColunaEspalhadaPlano {
  localX: number;
  localZ: number;
  raio: number;
  altura: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  caida: boolean;
}

export interface PedraEspalhadaPlano {
  localX: number;
  localZ: number;
  escalaX: number;
  escalaY: number;
  escalaZ: number;
  rotY: number;
  rotX: number;
}

export interface BauRuinaPlano {
  bauId: string;
  casaIndice: number;
  localX: number;
  localZ: number;
  yaw: number;
}

export interface GuardaRuinaSpawn {
  tipo: TipoCriatura;
  localX: number;
  localZ: number;
  yaw: number;
}

export interface VilarejoRuinasPlanejado extends InfoVilarejoRuinasMapa {
  yaw: number;
  biomaId: string;
  casas: CasaRuinaPlano[];
  colunas: ColunaEspalhadaPlano[];
  pedras: PedraEspalhadaPlano[];
  bau: BauRuinaPlano;
  guardas: GuardaRuinaSpawn[];
}

const POOL_GUARDAS_POR_TIER: Record<TierRuina, readonly TipoCriatura[]> = {
  1: ['esqueleto', 'lobo', 'goblin', 'slime', 'gosma', 'javali'],
  2: ['ladra', 'esqueleto', 'lobo', 'goblin', 'goblin_neve', 'escorpiao', 'cacto'],
  3: ['lobisomem_quad', 'lobisomem_bipe', 'bruxa', 'crocodilo', 'monstro_pantano', 'harpia', 'verme_areia'],
  4: ['troll', 'monstro_neves', 'lobisomem_bipe', 'bruxa', 'ladra', 'esqueleto'],
};

export const POOL_LOOT_POR_TIER: Record<TierRuina, ReadonlyArray<{ id: TipoItemId; min: number; max: number }>> = {
  1: [
    { id: 'pao', min: 2, max: 5 },
    { id: 'carne_crua', min: 2, max: 4 },
    { id: 'madeira', min: 4, max: 10 },
    { id: 'pedra', min: 4, max: 10 },
    { id: 'tijolo_argila', min: 3, max: 8 },
    { id: 'tabua_madeira', min: 3, max: 8 },
    { id: 'silex', min: 2, max: 6 },
    { id: 'carvao', min: 2, max: 6 },
    { id: 'erva_medicinal', min: 2, max: 5 },
    { id: 'couro', min: 2, max: 5 },
    { id: 'osso', min: 2, max: 6 },
    { id: 'adaga', min: 1, max: 1 },
    { id: 'lanca_madeira', min: 1, max: 1 },
    { id: 'arco_simples', min: 1, max: 1 },
    { id: 'escudo_madeira', min: 1, max: 1 },
  ],
  2: [
    { id: 'minerio_cobre', min: 3, max: 8 },
    { id: 'barra_cobre', min: 2, max: 5 },
    { id: 'minerio_ferro', min: 2, max: 6 },
    { id: 'bloco_pedra', min: 4, max: 10 },
    { id: 'resina', min: 2, max: 5 },
    { id: 'amora_azul', min: 2, max: 5 },
    { id: 'cogumelo_luminoso', min: 1, max: 4 },
    { id: 'adaga_ferro', min: 1, max: 1 },
    { id: 'espada', min: 1, max: 1 },
    { id: 'machado_cobre', min: 1, max: 1 },
    { id: 'picareta_cobre', min: 1, max: 1 },
    { id: 'elmo_couro', min: 1, max: 1 },
    { id: 'armadura_couro', min: 1, max: 1 },
    { id: 'botas_couro', min: 1, max: 1 },
    { id: 'escudo_cobre', min: 1, max: 1 },
    { id: 'anel_prata', min: 1, max: 1 },
    { id: 'bracelete_prata', min: 1, max: 1 },
  ],
  3: [
    { id: 'barra_ferro', min: 3, max: 8 },
    { id: 'espada_ferro', min: 1, max: 1 },
    { id: 'martelo_ferro', min: 1, max: 1 },
    { id: 'lanca_militar', min: 1, max: 1 },
    { id: 'arco_ferro', min: 1, max: 1 },
    { id: 'escudo_ferro', min: 1, max: 1 },
    { id: 'picareta_ferro', min: 1, max: 1 },
    { id: 'foice_ferro', min: 1, max: 1 },
    { id: 'colar_lunar_prata', min: 1, max: 1 },
    { id: 'brincos_prata', min: 1, max: 1 },
    { id: 'essencia_sombria', min: 1, max: 3 },
    { id: 'fragmento_sombrio', min: 2, max: 4 },
    { id: 'garra_fera', min: 1, max: 3 },
    { id: 'pelo_lunar', min: 1, max: 3 },
    { id: 'amora_dourada', min: 1, max: 3 },
    { id: 'flor_lunar', min: 1, max: 3 },
    { id: 'pedra_lua', min: 1, max: 2 },
    { id: 'encantamento_igneo', min: 1, max: 1 },
    { id: 'encantamento_vital', min: 1, max: 1 },
    { id: 'encantamento_veloz', min: 1, max: 1 },
  ],
  4: [
    { id: 'osso_amaldicoado', min: 1, max: 2 },
    { id: 'cajado_nivel_2', min: 1, max: 1 },
    { id: 'anel_ouro', min: 1, max: 1 },
    { id: 'colar_solar_ouro', min: 1, max: 1 },
    { id: 'tiara_ouro', min: 1, max: 1 },
    { id: 'bracelete_ouro', min: 1, max: 1 },
    { id: 'sangue_troll', min: 1, max: 3 },
    { id: 'coracao_gelo', min: 1, max: 2 },
    { id: 'presa_ancestral', min: 1, max: 2 },
    { id: 'pluma_dourada', min: 1, max: 2 },
    { id: 'escama', min: 2, max: 4 },
    { id: 'gel_azul', min: 2, max: 4 },
    { id: 'encantamento_guardiao', min: 1, max: 1 },
    { id: 'encantamento_sombrio', min: 1, max: 1 },
    { id: 'encantamento_gelido', min: 1, max: 1 },
    { id: 'encantamento_venenoso', min: 1, max: 1 },
    { id: 'encantamento_luminoso', min: 1, max: 1 },
    { id: 'encantamento_sereno', min: 1, max: 1 },
    { id: 'espada_ferro', min: 1, max: 1 },
    { id: 'escudo_ferro', min: 1, max: 1 },
    { id: 'arco_ferro', min: 1, max: 1 },
  ],
};

function hashDet(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function construirMuretasCasa(
  largura: number,
  profundidade: number,
  seedIdx: number,
): BlocoMuretaRuina[] {
  const muretas: BlocoMuretaRuina[] = [];
  const esp = 0.44;
  const hw = largura * 0.5;
  const hd = profundidade * 0.5;
  const larguraPorta = 1.65;

  const ladoFrontal = (largura - larguraPorta) * 0.5;
  muretas.push({
    x: -(hw - ladoFrontal * 0.5),
    z: hd - esp * 0.5,
    largura: ladoFrontal,
    profundidade: esp,
    altura: 0.9 + hashDet(seedIdx * 31 + 1) * 0.65,
  });
  muretas.push({
    x: hw - ladoFrontal * 0.5,
    z: hd - esp * 0.5,
    largura: ladoFrontal,
    profundidade: esp,
    altura: 0.6 + hashDet(seedIdx * 31 + 2) * 0.75,
  });

  const segT = (largura - esp * 2) / 3;
  for (let i = 0; i < 3; i++) {
    const cx = -hw + esp + segT * (i + 0.5);
    const ehBaixo = i === 1 && hashDet(seedIdx * 31 + 10) > 0.35;
    const alt = ehBaixo
      ? 0.48 + hashDet(seedIdx * 31 + 11 + i) * 0.45
      : 1.05 + hashDet(seedIdx * 31 + 15 + i) * 0.85;
    muretas.push({
      x: cx,
      z: -hd + esp * 0.5,
      largura: segT + 0.04,
      profundidade: esp,
      altura: alt,
    });
  }

  const segE = (profundidade - esp * 2) / 3;
  for (let i = 0; i < 3; i++) {
    const cz = -hd + esp + segE * (i + 0.5);
    const hBase = i === 1 ? 0.55 : 0.95;
    const alt = hBase + hashDet(seedIdx * 31 + 20 + i) * 0.85;
    muretas.push({
      x: -hw + esp * 0.5,
      z: cz,
      largura: esp,
      profundidade: segE + 0.04,
      altura: alt,
    });
  }

  const segD = (profundidade - esp * 2) / 3;
  for (let i = 0; i < 3; i++) {
    const cz = -hd + esp + segD * (i + 0.5);
    const desmoronado = i === 2 && seedIdx % 2 === 1;
    const alt = desmoronado
      ? 0.42 + hashDet(seedIdx * 31 + 26) * 0.35
      : 0.72 + hashDet(seedIdx * 31 + 27 + i) * 1.05;
    muretas.push({
      x: hw - esp * 0.5,
      z: cz,
      largura: esp,
      profundidade: segD + 0.04,
      altura: alt,
    });
  }

  return muretas;
}

function escolherTierPorSeed(seedBase: number, biomaId: string): TierRuina {
  const r = hashDet(seedBase * 101 + 7);
  // Biomas perigosos elevam ligeiramente a chance de ruínas mais fortes/raras
  const bonusPerigo =
    biomaId === 'floresta_sombria' ||
    biomaId === 'pico_alpino' ||
    biomaId === 'terras_vulcanicas' ||
    biomaId === 'geleira' ||
    biomaId === 'montanha_roxa'
      ? 0.22
      : biomaId === 'pantano' || biomaId === 'deserto' || biomaId === 'taiga'
        ? 0.1
        : 0;
  const v = Math.min(0.999, r + bonusPerigo);
  if (v < 0.36) return 1;
  if (v < 0.67) return 2;
  if (v < 0.88) return 3;
  return 4;
}

function criarGuardasRuina(tier: TierRuina, seedBase: number): GuardaRuinaSpawn[] {
  const pool = POOL_GUARDAS_POR_TIER[tier];
  const qtdBase = tier === 1 ? 2 : tier === 2 ? 3 : tier === 3 ? 3 : 4;
  const extra = hashDet(seedBase * 59 + 13) > 0.45 ? 1 : 0;
  const qtd = Math.min(5, qtdBase + extra);
  const posicoes: ReadonlyArray<[number, number]> = [
    [0, 2.2],
    [-3.1, -2.1],
    [3.1, -2.2],
    [-2.8, 3.0],
    [2.9, 2.8],
  ];
  const guardas: GuardaRuinaSpawn[] = [];
  for (let i = 0; i < qtd; i++) {
    const tipo = pool[Math.floor(hashDet(seedBase * 73 + i * 11 + 5) * pool.length)];
    const [px, pz] = posicoes[i];
    const jitterX = (hashDet(seedBase * 89 + i * 17) - 0.5) * 1.4;
    const jitterZ = (hashDet(seedBase * 97 + i * 23) - 0.5) * 1.4;
    const lx = px + jitterX;
    const lz = pz + jitterZ;
    guardas.push({
      tipo,
      localX: lx,
      localZ: lz,
      yaw: Math.atan2(lx, lz),
    });
  }
  return guardas;
}

export function gerarPlanoVilarejoRuinas(
  mundoX: number,
  mundoZ: number,
  alturaBase: number,
  yaw = 0,
  opcoes?: {
    ruinasId?: string;
    tier?: TierRuina;
    biomaId?: string;
    seedHash?: number;
  },
): VilarejoRuinasPlanejado {
  const ruinasId = opcoes?.ruinasId ?? ID_VILAREJO_RUINAS_INICIAL;
  const seedBase = opcoes?.seedHash ?? (hashSeed(`${ruinasId}:${mundoX}:${mundoZ}`) & 0x7fffffff);
  const biomaId = opcoes?.biomaId ?? 'floresta_temperada';
  const tier: TierRuina = opcoes?.tier ?? escolherTierPorSeed(seedBase, biomaId);

  const specs = [
    { x: -7.8, z: -7.4, w: 5.2, d: 4.5 },
    { x: 7.6, z: -7.6, w: 4.9, d: 4.8 },
    { x: -7.6, z: 7.8, w: 5.0, d: 4.4 },
    { x: 7.8, z: 7.4, w: 4.8, d: 4.9 },
  ];

  const casas: CasaRuinaPlano[] = specs.map((sp, idx) => {
    const yawCasa = Math.atan2(-sp.x, -sp.z);
    const hw = sp.w * 0.5 - 0.28;
    const hd = sp.d * 0.5 - 0.28;
    const sIdx = seedBase + idx * 17;

    const pilares: PilarRuina[] = [
      { x: -hw, z: -hd, largura: 0.58, altura: 1.85 + hashDet(sIdx + 1) * 0.75, temCapitel: true },
      { x: hw, z: -hd, largura: 0.58, altura: 1.25 + hashDet(sIdx + 2) * 0.95, temCapitel: hashDet(sIdx + 3) > 0.35 },
      { x: -hw, z: hd, largura: 0.58, altura: 1.55 + hashDet(sIdx + 4) * 0.85, temCapitel: hashDet(sIdx + 5) > 0.3 },
      { x: hw, z: hd, largura: 0.58, altura: 1.15 + hashDet(sIdx + 6) * 0.95, temCapitel: false },
    ];

    const muretas = construirMuretasCasa(sp.w, sp.d, sIdx + 1);

    const pedrasLocais = Array.from({ length: 5 }, (_, pi) => {
      const a = hashDet(sIdx * 43 + pi * 7 + 1) * Math.PI * 2;
      const dist = 0.7 + hashDet(sIdx * 43 + pi * 7 + 2) * 1.9;
      return {
        x: Math.cos(a) * Math.min(sp.w * 0.48, dist),
        z: Math.sin(a) * Math.min(sp.d * 0.48, dist),
        escalaX: 0.32 + hashDet(sIdx * 43 + pi * 7 + 3) * 0.42,
        escalaY: 0.18 + hashDet(sIdx * 43 + pi * 7 + 4) * 0.24,
        escalaZ: 0.28 + hashDet(sIdx * 43 + pi * 7 + 5) * 0.38,
        rotY: hashDet(sIdx * 43 + pi * 7 + 6) * Math.PI,
      };
    });

    return {
      indice: idx,
      localX: sp.x,
      localZ: sp.z,
      yaw: yawCasa,
      largura: sp.w,
      profundidade: sp.d,
      muretas,
      pilares,
      pedrasLocais,
    };
  });

  // Baú escondido no canto interno traseiro de uma das 4 casas
  const casaBauIdx = Math.floor(hashDet(seedBase * 41 + 9) * casas.length);
  const casaBau = casas[casaBauIdx];
  const cantoSinalX = hashDet(seedBase * 47 + 3) < 0.5 ? -1 : 1;
  const localBauCasaX = cantoSinalX * (casaBau.largura * 0.5 - 1.05);
  const localBauCasaZ = -(casaBau.profundidade * 0.5 - 1.05);
  const cC = Math.cos(casaBau.yaw);
  const sC = Math.sin(casaBau.yaw);
  const bau: BauRuinaPlano = {
    bauId: `${PREFIXO_BAU_RUINA}${ruinasId}`,
    casaIndice: casaBauIdx,
    localX: casaBau.localX + localBauCasaX * cC + localBauCasaZ * sC,
    localZ: casaBau.localZ - localBauCasaX * sC + localBauCasaZ * cC,
    yaw: casaBau.yaw,
  };

  const colunas: ColunaEspalhadaPlano[] = [
    { localX: -3.2, localZ: -6.2, raio: 0.31, altura: 2.35, rotX: 0, rotY: 0.2, rotZ: 0.04, caida: false },
    { localX: 3.1, localZ: -6.1, raio: 0.31, altura: 1.55, rotX: 0.03, rotY: 0.8, rotZ: 0, caida: false },
    { localX: -5.4, localZ: 0.4, raio: 0.29, altura: 2.1, rotX: Math.PI * 0.48, rotY: 0.52, rotZ: 0.12, caida: true },
    { localX: 5.6, localZ: -1.1, raio: 0.3, altura: 1.85, rotX: 0, rotY: -0.4, rotZ: -0.05, caida: false },
    { localX: 4.9, localZ: 3.6, raio: 0.28, altura: 2.25, rotX: Math.PI * 0.49, rotY: -0.95, rotZ: 0.08, caida: true },
    { localX: -1.9, localZ: 6.4, raio: 0.3, altura: 1.25, rotX: 0, rotY: 1.1, rotZ: 0.02, caida: false },
  ];

  const pedras: PedraEspalhadaPlano[] = [];
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2 + (hashDet(seedBase + i * 19 + 3) - 0.5) * 0.28;
    const dist = 4.5 + hashDet(seedBase + i * 19 + 5) * 7.8;
    pedras.push({
      localX: Math.cos(ang) * dist,
      localZ: Math.sin(ang) * dist,
      escalaX: 0.34 + hashDet(seedBase + i * 19 + 7) * 0.52,
      escalaY: 0.2 + hashDet(seedBase + i * 19 + 11) * 0.28,
      escalaZ: 0.3 + hashDet(seedBase + i * 19 + 13) * 0.46,
      rotY: hashDet(seedBase + i * 19 + 17) * Math.PI * 2,
      rotX: (hashDet(seedBase + i * 19 + 23) - 0.5) * 0.24,
    });
  }

  return {
    ruinasId,
    nome: NOME_VILAREJO_RUINAS,
    mundoX,
    mundoZ,
    alturaBase,
    corMapa: COR_MAPA_VILAREJO_RUINAS,
    tier,
    biomaId,
    yaw,
    casas,
    colunas,
    pedras,
    bau,
    guardas: criarGuardasRuina(tier, seedBase),
  };
}

/**
 * Gera os itens aleatórios do baú escondido da ruína.
 * Quanto maior o tier dos monstros que protegem a ruína, mais raros e valiosos os itens.
 */
export function gerarLootBauRuina(
  tier: TierRuina,
  seedHash: number,
): Array<SlotInventario | null> {
  const slots = criarBauTesteInicial();
  const minItens = tier === 1 ? 3 : tier === 2 ? 4 : tier === 3 ? 5 : 6;
  const maxItens = tier === 1 ? 4 : tier === 2 ? 5 : tier === 3 ? 6 : 8;
  const qtdSlots = minItens + Math.floor(hashDet(seedHash * 37 + 1) * (maxItens - minItens + 1));

  const poolPrincipal = POOL_LOOT_POR_TIER[tier];
  const poolSecundario = tier > 1 ? POOL_LOOT_POR_TIER[(tier - 1) as TierRuina] : poolPrincipal;
  const usados = new Set<number>();

  for (let i = 0; i < qtdSlots && i < slots.length; i++) {
    const usarPrincipal = hashDet(seedHash * 53 + i * 13 + 2) < 0.78;
    const pool = usarPrincipal ? poolPrincipal : poolSecundario;
    const pick = pool[Math.floor(hashDet(seedHash * 67 + i * 19 + 3) * pool.length)];
    const def = CATALOGO_ITENS[pick.id];
    if (!def) continue;

    const qtd = pick.min + Math.floor(hashDet(seedHash * 79 + i * 29 + 4) * (pick.max - pick.min + 1));
    let slotIdx = Math.floor(hashDet(seedHash * 97 + i * 31 + 5) * slots.length);
    while (usados.has(slotIdx)) {
      slotIdx = (slotIdx + 1) % slots.length;
    }
    usados.add(slotIdx);

    slots[slotIdx] = {
      itemId: pick.id,
      quantidade: Math.max(1, Math.min(def.maxStack, qtd)),
      ...(typeof def.durabilidadeMax === 'number' ? { durabilidade: def.durabilidadeMax } : {}),
    };
  }

  return slots;
}

/**
 * Gera os itens do baú no fim de uma caverna.
 * Quanto maior a profundidade (1 = Rasa, 2 = Média, 3 = Profunda, 4 = Abissal),
 * mais raros e valiosos os itens garantidos no baú.
 */
export function gerarLootBauCaverna(
  profundidade: TierRuina,
  seedHash: number,
): Array<SlotInventario | null> {
  const slots = criarBauTesteInicial();
  const minItens = profundidade === 1 ? 2 : profundidade === 2 ? 3 : profundidade === 3 ? 4 : 5;
  const maxItens = profundidade === 1 ? 3 : profundidade === 2 ? 4 : profundidade === 3 ? 5 : 7;
  const qtdSlots = minItens + Math.floor(hashDet(seedHash * 41 + 3) * (maxItens - minItens + 1));

  const poolPrincipal = POOL_LOOT_POR_TIER[profundidade];
  const poolSecundario = profundidade > 1 ? POOL_LOOT_POR_TIER[(profundidade - 1) as TierRuina] : poolPrincipal;
  const usados = new Set<number>();

  // Garante pelo menos 1 item raro da faixa exata da profundidade (2 no nível Abissal)
  const garantidosPrincipal = profundidade === 4 ? 2 : 1;
  for (let i = 0; i < qtdSlots && i < slots.length; i++) {
    const usarPrincipal = i < garantidosPrincipal || hashDet(seedHash * 61 + i * 17 + 7) < 0.72;
    const pool = usarPrincipal ? poolPrincipal : poolSecundario;
    const pick = pool[Math.floor(hashDet(seedHash * 73 + i * 23 + 11) * pool.length)];
    const def = CATALOGO_ITENS[pick.id];
    if (!def) continue;

    const qtd = pick.min + Math.floor(hashDet(seedHash * 83 + i * 31 + 13) * (pick.max - pick.min + 1));
    let slotIdx = Math.floor(hashDet(seedHash * 101 + i * 37 + 17) * slots.length);
    while (usados.has(slotIdx)) {
      slotIdx = (slotIdx + 1) % slots.length;
    }
    usados.add(slotIdx);

    slots[slotIdx] = {
      itemId: pick.id,
      quantidade: Math.max(1, Math.min(def.maxStack, qtd)),
      ...(typeof def.durabilidadeMax === 'number' ? { durabilidade: def.durabilidadeMax } : {}),
    };
  }

  return slots;
}

/**
 * Espalha de forma determinística cerca de 100 Vilarejos em Ruínas por todo o mundo
 * em terreno seco e relativamente plano, evitando rios, mar, spawn e cidades/vilas.
 */
export function planejarVilarejosRuinasNoMundo(
  parametros: ParametrosGeracao,
  pontosEvitar: ReadonlyArray<{ x: number; z: number; distMin?: number }> = [],
  metaTotal = TOTAL_VILAREJOS_RUINAS_MUNDO,
): VilarejoRuinasPlanejado[] {
  const seedBase = hashSeed(parametros.seed) ^ 0x3b7a91d5;
  const ctx = criarContextoGeracaoMundo(parametros.seed, hashSeed(parametros.seed), parametros);
  const todasMassas = ctx.cacheMacro.mundoContinente.todasMassas;

  const escolhidos: VilarejoRuinasPlanejado[] = [];
  const minX = MUNDO_MIN_X + 90;
  const maxX = MUNDO_MAX_X - 90;
  const minZ = MUNDO_MIN_Z + 90;
  const maxZ = MUNDO_MAX_Z - 90;
  const larg = maxX - minX;
  const alt = maxZ - minZ;

  const tentarAdicionar = (
    gx: number,
    gz: number,
    distMinRuinas: number,
    permitirDecliveMaior: boolean,
  ): boolean => {
    for (let i = 0; i < pontosEvitar.length; i++) {
      const p = pontosEvitar[i];
      const lim = p.distMin ?? 75;
      if (Math.hypot(gx - p.x, gz - p.z) < lim) return false;
    }
    for (let i = 0; i < escolhidos.length; i++) {
      if (Math.hypot(gx - escolhidos[i].mundoX, gz - escolhidos[i].mundoZ) < distMinRuinas) {
        return false;
      }
    }

    const il = avaliarIlhasNoPonto(
      todasMassas,
      ctx.ctxIlhas,
      gx,
      gz,
      parametros.escalaRuido,
      parametros.nivelMar,
    );
    if (!il.ehTerra || !il.ilhaPrincipal || il.margemCosta < 18) return false;

    const amBioma = avaliarBiomaAncoras(
      il.ilhaPrincipal,
      ctx.ctxBiomas,
      gx,
      gz,
      il.mascara,
      il.margemCosta,
      parametros.temperaturaGlobal,
      parametros.umidadeGlobal,
    );
    const bIdx = amBioma.bioma;
    const biomaId = LISTA_BIOMAS[bIdx]?.id ?? 'planicie';

    const env = avaliarEnvelopeNoPonto(
      il.ilhaPrincipal,
      ctx.ctxEnvelope,
      gx,
      gz,
      il.mascara,
      parametros.escalaRuido,
      amBioma.altMaxRaroBioma,
    );
    if (env.mascaraEscarpa !== 0) return false;
    const declive = Math.hypot(env.gradX, env.gradZ);
    if (declive > (permitirDecliveMaior ? 0.36 : 0.24)) return false;
    if (env.envelopeBlocos < 2 || env.envelopeBlocos > 34) return false;

    for (const [ox, oz] of [
      [0, 0],
      [9, 9],
      [-9, 9],
      [9, -9],
      [-9, -9],
    ]) {
      const amRio = avaliarCampoRio(
        ctx.ctxCampoRios,
        gx + ox,
        gz + oz,
        env.envelopeBlocos,
        il.margemCosta,
        bIdx,
        parametros.numRios,
      );
      if (
        amRio.ehRioPrincipal ||
        amRio.ehAfluente ||
        amRio.influenciaCanal > 0.1 ||
        amRio.influenciaVale > 0.65
      ) {
        return false;
      }
    }

    const idx = escolhidos.length;
    const ruinasId = `ruina_${idx}`;
    const seedRuina = (seedBase + Math.imul(idx + 1, 7919)) & 0x7fffffff;
    const yaw = hashDet(seedRuina + 11) * Math.PI * 2;
    const alturaBase = alturaNaLaje(Math.max(1.0, Math.min(34, env.envelopeBlocos)));

    escolhidos.push(
      gerarPlanoVilarejoRuinas(gx, gz, alturaBase, yaw, {
        ruinasId,
        biomaId,
        seedHash: seedRuina,
      }),
    );
    return true;
  };

  // Passagem 1: grade estratificada (cobre todo o continente e biomas com espaçamento amplo)
  const passos = 14;
  for (let rz = 0; rz < passos && escolhidos.length < metaTotal; rz++) {
    for (let rx = 0; rx < passos && escolhidos.length < metaTotal; rx++) {
      const n = rz * passos + rx + 1;
      const gx = Math.round(minX + ((rx + 0.15 + hashDet(seedBase + n * 13) * 0.7) / passos) * larg);
      const gz = Math.round(minZ + ((rz + 0.15 + hashDet(seedBase + n * 29) * 0.7) / passos) * alt);
      tentarAdicionar(gx, gz, 240, false);
    }
  }

  // Passagem 2: preenchimento determinístico caso algum setor fosse oceano/montanha íngreme
  const maxTentativas = 1200;
  for (let t = 0; t < maxTentativas && escolhidos.length < metaTotal; t++) {
    const gx = Math.round(minX + hashDet(seedBase + 5000 + t * 37) * larg);
    const gz = Math.round(minZ + hashDet(seedBase + 9000 + t * 53) * alt);
    const distMin = t < 600 ? 190 : 130;
    tentarAdicionar(gx, gz, distMin, t >= 400);
  }

  return escolhidos;
}
