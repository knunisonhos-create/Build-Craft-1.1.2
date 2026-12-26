/**
 * Fonte única de verdade para os bônus e efeitos passivos dos adornos (prata/ouro)
 * e encantamentos de adorno do catálogo oficial (CSV de Adornos).
 *
 * Efeitos com sistemas já existentes no jogo (dano fixo, dano à noite, proteção,
 * vida máxima, energia máxima, regeneração de energia, regeneração lenta de vida,
 * velocidade, moedas ganhas, radar de monstros no mapa, luz suave e furtividade)
 * são aplicados em tempo real.
 *
 * Efeitos de sistemas planejados para o futuro (desconto em feitiços, frio, calor e
 * imunidade a veneno) ficam estruturados aqui prontos para consumo direto.
 */

import type { TipoItemId } from './inventarioLogica';

export interface EfeitosAdorno {
  danoBonusFixo: number;
  multDanoNoite: number;
  protecaoBonus: number;
  vidaMaxBonus: number;
  energiaMaxBonus: number;
  multRegenEnergia: number;
  multVelocidade: number;
  multMoedasGanhas: number;
  descontoCustoFeiticoPct: number;
  mostraMonstrosMapa: boolean;
  regenVidaLenta: boolean;
  luzSuaveAoRedor: boolean;
  furtividade: boolean;
  protegeFrio: boolean;
  protegeCalor: boolean;
  imunidadeVeneno: boolean;
}

export const EFEITOS_ADORNO_NEUTRO: Readonly<EfeitosAdorno> = {
  danoBonusFixo: 0,
  multDanoNoite: 1,
  protecaoBonus: 0,
  vidaMaxBonus: 0,
  energiaMaxBonus: 0,
  multRegenEnergia: 1,
  multVelocidade: 1,
  multMoedasGanhas: 1,
  descontoCustoFeiticoPct: 0,
  mostraMonstrosMapa: false,
  regenVidaLenta: false,
  luzSuaveAoRedor: false,
  furtividade: false,
  protegeFrio: false,
  protegeCalor: false,
  imunidadeVeneno: false,
};

const MAPA_EFEITOS_ADORNO: Partial<Record<TipoItemId, Partial<EfeitosAdorno>>> = {
  // Adornos de prata (Forja de Ferro)
  anel_prata: {
    descontoCustoFeiticoPct: 10,
  },
  colar_lunar_prata: {
    multDanoNoite: 1.2,
  },
  brincos_prata: {
    mostraMonstrosMapa: true,
  },
  bracelete_prata: {
    protecaoBonus: 4,
  },

  // Adornos de ouro (Forja de Ferro)
  anel_ouro: {
    multMoedasGanhas: 1.15,
  },
  colar_solar_ouro: {
    energiaMaxBonus: 20,
  },
  tiara_ouro: {
    vidaMaxBonus: 20,
  },
  bracelete_ouro: {
    danoBonusFixo: 3,
  },

  // Encantamentos de adorno (Mesa de Encantamento)
  encantamento_igneo: {
    protegeFrio: true,
  },
  encantamento_vital: {
    regenVidaLenta: true,
  },
  encantamento_sereno: {
    multRegenEnergia: 1.25,
  },
  encantamento_gelido: {
    protegeCalor: true,
  },
  encantamento_venenoso: {
    imunidadeVeneno: true,
  },
  encantamento_veloz: {
    multVelocidade: 1.1,
  },
  encantamento_luminoso: {
    luzSuaveAoRedor: true,
  },
  encantamento_guardiao: {
    protecaoBonus: 3,
  },
  encantamento_sombrio: {
    furtividade: true,
    vidaMaxBonus: -10,
  },

  // Adornos fabricados com drops de monstros
  lanterna_azul: {
    luzSuaveAoRedor: true,
  },
  amuleto_inverno: {
    protegeFrio: true,
  },
  colar_cacador: {
    danoBonusFixo: 3,
  },
  lanterna_sombria: {
    luzSuaveAoRedor: true,
    mostraMonstrosMapa: true,
  },
  talisma_ancestral: {
    vidaMaxBonus: 20,
  },
};

export function obterEfeitosAdorno(itemId: TipoItemId | null | undefined): EfeitosAdorno {
  if (!itemId) return { ...EFEITOS_ADORNO_NEUTRO };
  const parcial = MAPA_EFEITOS_ADORNO[itemId];
  if (!parcial) return { ...EFEITOS_ADORNO_NEUTRO };
  return { ...EFEITOS_ADORNO_NEUTRO, ...parcial };
}

/** Aplica o bônus fixo (+3 Bracelete de ouro) e o multiplicador noturno (×1.2 Colar lunar de prata). */
export function calcularDanoComAdorno(
  danoBase: number,
  adornoId: TipoItemId | null | undefined,
  ehNoite: boolean,
): number {
  const e = obterEfeitosAdorno(adornoId);
  const base = Math.max(0, danoBase) + e.danoBonusFixo;
  if (ehNoite && e.multDanoNoite > 1) {
    return Math.max(1, Math.round(base * e.multDanoNoite));
  }
  return base;
}

/** Aplica o bônus de +15% de moedas ganhas (Anel de ouro) preservando valores mínimos. */
export function aplicarBonusMoedasAdorno(
  valorBase: number,
  adornoId: TipoItemId | null | undefined,
): number {
  if (valorBase <= 0) return 0;
  const e = obterEfeitosAdorno(adornoId);
  if (e.multMoedasGanhas <= 1) return Math.round(valorBase);
  return Math.max(valorBase, Math.round(valorBase * e.multMoedasGanhas));
}

/** Aplica o desconto de energia de feitiços (Anel de prata: -10%). Pronto para o futuro sistema de magia. */
export function calcularCustoFeiticoComAdorno(
  custoBase: number,
  adornoId: TipoItemId | null | undefined,
): number {
  const e = obterEfeitosAdorno(adornoId);
  if (e.descontoCustoFeiticoPct <= 0) return Math.max(0, custoBase);
  return Math.max(0, custoBase * (1 - e.descontoCustoFeiticoPct / 100));
}

/** Fator multiplicador sobre o raio de detecção dos inimigos (Sombrio: 50% menor). */
export function obterMultiplicadorDeteccaoFurtividade(furtividadeAtiva: boolean): number {
  return furtividadeAtiva ? 0.5 : 1;
}

/** Raio de varredura (em metros/tiles) para o radar de monstros dos Brincos de prata. */
export const RAIO_RADAR_MONSTROS_BRINCOS = 48;

/** Intervalo de regeneração lenta extra (segundos/pixel) quando o encantamento Vital está ativo. */
export const INTERVALO_REGEN_VITAL_SEG = 2.0;

/** Itens de adorno e encantamento vindos do catálogo de adornos. */
export const IDS_ITENS_ADORNOS_CATALOGO: readonly TipoItemId[] = [
  'anel_prata',
  'colar_lunar_prata',
  'brincos_prata',
  'bracelete_prata',
  'anel_ouro',
  'colar_solar_ouro',
  'tiara_ouro',
  'bracelete_ouro',
  'encantamento_igneo',
  'encantamento_vital',
  'encantamento_sereno',
  'encantamento_gelido',
  'encantamento_venenoso',
  'encantamento_veloz',
  'encantamento_luminoso',
  'encantamento_guardiao',
  'encantamento_sombrio',
];

export type ClimaBioma = 'frio' | 'calor' | 'neutro';

const BIOMAS_FRIOS = new Set<string>(['tundra', 'geleira', 'floresta_nevada', 'pico_alpino']);
const BIOMAS_QUENTES = new Set<string>(['deserto', 'dunas_deserto', 'deserto_salgado', 'terras_vulcanicas', 'canion_vermelho']);

/** Classifica o clima efetivo de um bioma/hora para Ígneo (frio) e Gélido (calor). */
export function classificarClimaBioma(biomaId: string, ehNoite: boolean): ClimaBioma {
  if (BIOMAS_FRIOS.has(biomaId) || (biomaId === 'taiga' && ehNoite)) return 'frio';
  if (BIOMAS_QUENTES.has(biomaId) && !ehNoite) return 'calor';
  return 'neutro';
}

/** Indica se a fonte de dano aplica veneno leve (bloqueável pelo encantamento Venenoso). */
export function fonteAplicaVeneno(fonte: string): boolean {
  const f = fonte.toLowerCase();
  return f.includes('formiga') || f.includes('escorpi') || f.includes('pântano') || f.includes('pantano') || f.includes('slime') || f.includes('gosma');
}

export const DURACAO_VENENO_SEG = 6;

