/**
 * Lógica pura dos ataques inimigos diários contra a vila.
 * - Ocorre uma vez por dia, em qualquer uma das 24 horas ([0, 24)).
 * - Os inimigos sempre marcham a partir do mesmo ponto fixo a 200 tiles da vila
 *   (exposto e salvo em `origemX`/`origemZ` para uso futuro, ex.: acampamento/base inimiga).
 * - A composição parte dos inimigos mais fracos da região/bioma e escala dia a dia,
 *   podendo chegar a 30 goblins (ou equivalente regional) no dia 20.
 */

import {
  MUNDO_MAX_X,
  MUNDO_MAX_Z,
  MUNDO_MIN_X,
  MUNDO_MIN_Z,
} from '../tipos';
import { calcularDirecaoCardeal } from './eventosNoturnosLogica';

export const DIST_ORIGEM_ATAQUE_VILA = 200;
export const RAIO_CHEGADA_ATAQUE_VILA = 28;
export const INIMIGOS_ATAQUE_DIA_1 = 2;
export const INIMIGOS_ATAQUE_DIA_20 = 30;
export const MAX_INIMIGOS_ATAQUE_DIA = 40;

export type TipoInimigoAtaqueVila =
  | 'goblin'
  | 'goblin_neve'
  | 'slime'
  | 'slime_sombrio'
  | 'formiga'
  | 'esqueleto'
  | 'gosma'
  | 'lobo'
  | 'javali'
  | 'harpia'
  | 'ladra'
  | 'escorpiao'
  | 'cacto'
  | 'crocodilo'
  | 'bruxa'
  | 'lobisomem_quad'
  | 'lobisomem_bipe'
  | 'troll'
  | 'monstro_pantano'
  | 'monstro_neves'
  | 'verme_areia';

export interface PontoOrigemAtaqueVila {
  vilaId: string;
  origemX: number;
  origemZ: number;
  anguloRad: number;
  direcaoTexto: string;
}

export interface EstadoAtaqueVila {
  /** Último dia em que o alerta/ataque já foi disparado (0 = nenhum). */
  ultimoDiaAtaque: number;
  /** Dia para o qual `horaAtaqueDia` foi sorteada. */
  diaHoraSorteada: number;
  /** Hora do dia [0, 24) em que o alerta será disparado. */
  horaAtaqueDia: number;
  /** Indica se há uma leva marchando/atacando atualmente. */
  ataqueAtivo: boolean;
  /** ID da vila alvo (ex.: 'principal'). */
  vilaId: string;
  /** Ponto fixo de partida (200 tiles da vila) — mantido para uso futuro. */
  origemX: number;
  origemZ: number;
  /** Ângulo fixo da direção de onde os inimigos sempre vêm (radianos). */
  anguloRad: number;
  /** Direção cardeal legível (ex.: 'Norte', 'Sudeste'). */
  direcaoTexto: string;
  /** Quantidade total de inimigos enviados no último ataque. */
  totalInimigos: number;
  /** Quantos inimigos do ataque atual já foram derrotados. */
  derrotados: number;
}

interface TierInimigosBioma {
  fraco: TipoInimigoAtaqueVila[];
  medio: TipoInimigoAtaqueVila[];
  forte: TipoInimigoAtaqueVila[];
}

const TABELA_PADRAO: TierInimigosBioma = {
  fraco: ['goblin', 'esqueleto'],
  medio: ['ladra'],
  forte: ['troll'],
};

const BIOMAS_NEVE_SET = new Set([
  'tundra',
  'geleira',
  'floresta_nevada',
  'pico_alpino',
  'taiga',
]);

const BIOMAS_ARIDOS_SET = new Set([
  'deserto',
  'dunas_deserto',
  'canion_vermelho',
  'deserto_salgado',
]);

const BIOMAS_UMIDOS_SET = new Set([
  'pantano',
  'manguezal',
]);

const BIOMAS_FLORESTA_SET = new Set([
  'floresta_temperada',
  'floresta_tropical',
  'floresta_outonal',
  'floresta_bambu',
  'floresta_sombria',
]);

const BIOMAS_CAMPO_SET = new Set([
  'planicie',
  'pradaria_florida',
  'savana',
  'estepe',
  'chapada',
  'oasis_tropical',
  'costa_dunas',
]);

const BIOMAS_MONTANHA_SET = new Set([
  'montanha_roxa',
  'terras_vulcanicas',
]);

export function obterTiersInimigosBioma(biomaId: string): TierInimigosBioma {
  if (BIOMAS_NEVE_SET.has(biomaId)) {
    return {
      fraco: ['goblin_neve', 'lobo', 'esqueleto'],
      medio: ['lobisomem_quad'],
      forte: ['monstro_neves', 'troll'],
    };
  }
  if (BIOMAS_ARIDOS_SET.has(biomaId)) {
    return {
      fraco: ['formiga', 'esqueleto', 'gosma'],
      medio: ['escorpiao', 'cacto', 'ladra'],
      forte: ['verme_areia'],
    };
  }
  if (BIOMAS_UMIDOS_SET.has(biomaId)) {
    return {
      fraco: ['slime', 'slime_sombrio', 'gosma', 'esqueleto'],
      medio: ['crocodilo', 'bruxa'],
      forte: ['monstro_pantano'],
    };
  }
  if (BIOMAS_MONTANHA_SET.has(biomaId)) {
    return {
      fraco: ['goblin', 'harpia', 'slime_sombrio', 'esqueleto'],
      medio: ['bruxa', 'lobisomem_bipe'],
      forte: ['troll'],
    };
  }
  if (BIOMAS_FLORESTA_SET.has(biomaId)) {
    return {
      fraco: ['goblin', 'lobo', 'javali', 'esqueleto'],
      medio: ['ladra', 'bruxa', 'lobisomem_quad'],
      forte: ['troll'],
    };
  }
  if (BIOMAS_CAMPO_SET.has(biomaId)) {
    return {
      fraco: ['goblin', 'slime', 'esqueleto', 'javali'],
      medio: ['ladra'],
      forte: ['troll'],
    };
  }
  return TABELA_PADRAO;
}

function hashDeterministico(texto: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function criarRngLocal(semente: number): () => number {
  let s = (semente >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function criarEstadoAtaqueVilaInicial(): EstadoAtaqueVila {
  return {
    ultimoDiaAtaque: 0,
    diaHoraSorteada: 0,
    horaAtaqueDia: 0,
    ataqueAtivo: false,
    vilaId: 'principal',
    origemX: 0,
    origemZ: 0,
    anguloRad: 0,
    direcaoTexto: 'Norte',
    totalInimigos: 0,
    derrotados: 0,
  };
}

export function sanitizarEstadoAtaqueVila(raw: unknown): EstadoAtaqueVila {
  const base = criarEstadoAtaqueVilaInicial();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<EstadoAtaqueVila>;
  const hora = typeof r.horaAtaqueDia === 'number' && Number.isFinite(r.horaAtaqueDia)
    ? ((r.horaAtaqueDia % 24) + 24) % 24
    : 0;
  return {
    ultimoDiaAtaque:
      typeof r.ultimoDiaAtaque === 'number' && Number.isFinite(r.ultimoDiaAtaque)
        ? Math.max(0, Math.floor(r.ultimoDiaAtaque))
        : 0,
    diaHoraSorteada:
      typeof r.diaHoraSorteada === 'number' && Number.isFinite(r.diaHoraSorteada)
        ? Math.max(0, Math.floor(r.diaHoraSorteada))
        : 0,
    horaAtaqueDia: hora,
    ataqueAtivo: Boolean(r.ataqueAtivo),
    vilaId: typeof r.vilaId === 'string' && r.vilaId.trim().length > 0 ? r.vilaId : 'principal',
    origemX: typeof r.origemX === 'number' && Number.isFinite(r.origemX) ? r.origemX : 0,
    origemZ: typeof r.origemZ === 'number' && Number.isFinite(r.origemZ) ? r.origemZ : 0,
    anguloRad: typeof r.anguloRad === 'number' && Number.isFinite(r.anguloRad) ? r.anguloRad : 0,
    direcaoTexto:
      typeof r.direcaoTexto === 'string' && r.direcaoTexto.trim().length > 0
        ? r.direcaoTexto
        : 'Norte',
    totalInimigos:
      typeof r.totalInimigos === 'number' && Number.isFinite(r.totalInimigos)
        ? Math.max(0, Math.floor(r.totalInimigos))
        : 0,
    derrotados:
      typeof r.derrotados === 'number' && Number.isFinite(r.derrotados)
        ? Math.max(0, Math.floor(r.derrotados))
        : 0,
  };
}

/**
 * Calcula o ponto fixo de partida dos inimigos a exatamente 200 tiles da vila.
 * Sempre usa a mesma direção determinística para o par (seed, vilaId).
 */
export function obterPontoOrigemAtaqueVila(
  seed: number | string,
  vilaId: string,
  vilaX: number,
  vilaZ: number,
  limites?: { minX: number; maxX: number; minZ: number; maxZ: number },
): PontoOrigemAtaqueVila {
  const minX = limites?.minX ?? MUNDO_MIN_X + 32;
  const maxX = limites?.maxX ?? MUNDO_MAX_X - 32;
  const minZ = limites?.minZ ?? MUNDO_MIN_Z + 32;
  const maxZ = limites?.maxZ ?? MUNDO_MAX_Z - 32;

  const h = hashDeterministico(`ataque_vila_origem:${seed}:${vilaId}`);
  const angBase = ((h % 36000) / 36000) * Math.PI * 2;

  // Se o ângulo base cair fora do mapa, gira em passos de 15° até achar um ponto válido
  for (let i = 0; i < 24; i++) {
    const ang = angBase + i * (Math.PI / 12);
    const ox = Math.round(vilaX + Math.cos(ang) * DIST_ORIGEM_ATAQUE_VILA);
    const oz = Math.round(vilaZ + Math.sin(ang) * DIST_ORIGEM_ATAQUE_VILA);
    if (ox >= minX && ox <= maxX && oz >= minZ && oz <= maxZ) {
      return {
        vilaId,
        origemX: ox,
        origemZ: oz,
        anguloRad: ang,
        direcaoTexto: calcularDirecaoCardeal(vilaX, vilaZ, ox, oz),
      };
    }
  }

  const ox = Math.max(minX, Math.min(maxX, Math.round(vilaX + Math.cos(angBase) * DIST_ORIGEM_ATAQUE_VILA)));
  const oz = Math.max(minZ, Math.min(maxZ, Math.round(vilaZ + Math.sin(angBase) * DIST_ORIGEM_ATAQUE_VILA)));
  return {
    vilaId,
    origemX: ox,
    origemZ: oz,
    anguloRad: angBase,
    direcaoTexto: calcularDirecaoCardeal(vilaX, vilaZ, ox, oz),
  };
}

/**
 * Sorteia de forma determinística a hora do dia [0, 24) em que ocorrerá o ataque diário.
 */
export function sortearHoraAtaqueDia(
  seed: number | string,
  vilaId: string,
  dia: number,
): number {
  const d = Math.max(1, Math.floor(dia));
  const h = hashDeterministico(`ataque_vila_hora:${seed}:${vilaId}:${d}`);
  // Qualquer uma das 24 horas (com resolução de minutos)
  const fracao = (h % 1440) / 1440;
  return fracao * 24;
}

/**
 * Calcula a quantidade de inimigos do ataque do dia:
 * Dia 1 = 2 inimigos, subindo gradualmente até exatamente 30 inimigos no dia 20.
 */
export function calcularQuantidadeInimigosAtaque(dia: number): number {
  const d = Math.max(1, Math.floor(dia));
  const calc = Math.round(
    INIMIGOS_ATAQUE_DIA_1 +
      ((d - 1) * (INIMIGOS_ATAQUE_DIA_20 - INIMIGOS_ATAQUE_DIA_1)) / 19,
  );
  return Math.max(INIMIGOS_ATAQUE_DIA_1, Math.min(MAX_INIMIGOS_ATAQUE_DIA, calc));
}

/**
 * Garante que o estado possui a hora sorteada para o dia atual (uma vez por dia).
 */
export function sincronizarHoraAtaqueDia(
  estado: EstadoAtaqueVila,
  seed: number | string,
  vilaId: string,
  dia: number,
): EstadoAtaqueVila {
  const d = Math.max(1, Math.floor(dia));
  if (estado.diaHoraSorteada === d && estado.vilaId === vilaId) {
    return estado;
  }
  return {
    ...estado,
    vilaId,
    diaHoraSorteada: d,
    horaAtaqueDia: sortearHoraAtaqueDia(seed, vilaId, d),
  };
}

/**
 * Verifica se o ataque inimigo diário deve ser disparado agora (máximo 1 vez por dia).
 */
export function deveDispararAtaqueVila(
  estado: EstadoAtaqueVila,
  dia: number,
  hora: number,
): boolean {
  const d = Math.max(1, Math.floor(dia));
  const h = ((hora % 24) + 24) % 24;
  if (estado.ultimoDiaAtaque >= d) return false;
  if (estado.diaHoraSorteada !== d) return false;
  return h >= estado.horaAtaqueDia;
}

/**
 * Monta a composição do ataque diário:
 * - Começa apenas com o inimigo mais fraco da região (ex.: goblin/goblin_neve/formiga/slime).
 * - Escala a variedade e dificuldade a cada dia.
 * - No dia 20, produz 30 inimigos com predominância do inimigo base regional (ex.: goblins).
 */
export function gerarComposicaoAtaqueVila(
  dia: number,
  biomaId: string,
  seed: number | string,
): TipoInimigoAtaqueVila[] {
  const d = Math.max(1, Math.floor(dia));
  const total = calcularQuantidadeInimigosAtaque(d);
  const tiers = obterTiersInimigosBioma(biomaId);
  const rng = criarRngLocal(hashDeterministico(`ataque_vila_comp:${seed}:${biomaId}:${d}`));

  const lista: TipoInimigoAtaqueVila[] = [];
  const basePrincipal = tiers.fraco[0] ?? 'goblin';

  for (let i = 0; i < total; i++) {
    // Dias 1..4: apenas inimigos mais fracos da região (principal predominante)
    if (d <= 4) {
      if (d <= 2 || tiers.fraco.length === 1 || rng() < 0.72) {
        lista.push(basePrincipal);
      } else {
        const idx = 1 + Math.floor(rng() * (tiers.fraco.length - 1));
        lista.push(tiers.fraco[idx] ?? basePrincipal);
      }
      continue;
    }

    // Dias 5..11: maioria fracos + até ~15% médios
    if (d <= 11) {
      const chanceMedio = Math.min(0.18, (d - 4) * 0.025);
      const roll = rng();
      if (roll < chanceMedio && tiers.medio.length > 0) {
        lista.push(tiers.medio[Math.floor(rng() * tiers.medio.length)]);
      } else if (roll < 0.78 || tiers.fraco.length === 1) {
        lista.push(basePrincipal);
      } else {
        const idx = 1 + Math.floor(rng() * (tiers.fraco.length - 1));
        lista.push(tiers.fraco[idx] ?? basePrincipal);
      }
      continue;
    }

    // Dia 12+: horda pesada liderada pelo inimigo base (ex.: ~22-26 goblins no dia 20)
    // com escolta de médios e raros fortes
    const chanceForte = Math.min(0.08, (d - 11) * 0.008);
    const chanceMedio = Math.min(0.22, 0.14 + (d - 11) * 0.007);
    const roll = rng();
    if (roll < chanceForte && tiers.forte.length > 0) {
      lista.push(tiers.forte[Math.floor(rng() * tiers.forte.length)]);
    } else if (roll < chanceForte + chanceMedio && tiers.medio.length > 0) {
      lista.push(tiers.medio[Math.floor(rng() * tiers.medio.length)]);
    } else if (roll < 0.85 || tiers.fraco.length === 1) {
      lista.push(basePrincipal);
    } else {
      const idx = 1 + Math.floor(rng() * (tiers.fraco.length - 1));
      lista.push(tiers.fraco[idx] ?? basePrincipal);
    }
  }

  return lista;
}

export function formatarHoraAlerta(hora: number): string {
  const h = ((hora % 24) + 24) % 24;
  const hh = Math.floor(h);
  const mm = Math.floor((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
