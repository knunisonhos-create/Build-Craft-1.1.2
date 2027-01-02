/**
 * Fonte única de verdade para:
 * - Alquimia (buffs temporários de poções e bomba de fogo)
 * - Magia (cajados, 8 feitiços, recargas, encantamentos de arma)
 * - Armaduras de prata (redução de dano de monstros da noite)
 * - Exploração (bússola, luneta, corda com gancho, barco, sela)
 */

import { obterEfeitosAdorno } from './adornosLogica';
import type { TipoItemId } from './inventarioLogica';

export const IDS_CAJADOS: readonly TipoItemId[] = [
  'cajado_nivel_2',
  'cajado_aprendiz',
  'cajado_lunar',
  'cajado_cristal',
] as const;

export const IDS_FEITICOS: readonly TipoItemId[] = [
  'feitico_bola_fogo',
  'feitico_lanca_gelo',
  'feitico_cura',
  'feitico_luz_guia',
  'feitico_raizes',
  'feitico_passo_sombrio',
  'feitico_escudo_arcano',
  'feitico_erguer_pedra',
] as const;

export const IDS_ENCANTAMENTOS: readonly TipoItemId[] = [
  'encantamento_igneo',
  'encantamento_vital',
  'encantamento_sereno',
  'encantamento_gelido',
  'encantamento_venenoso',
  'encantamento_veloz',
  'encantamento_luminoso',
  'encantamento_guardiao',
  'encantamento_sombrio',
] as const;

export const IDS_EXPLORACAO: readonly TipoItemId[] = [
  'bussola',
  'luneta',
  'corda_gancho',
  'barco',
  'sela',
] as const;

export function ehCajado(itemId: TipoItemId | null | undefined): boolean {
  return !!itemId && (IDS_CAJADOS as readonly string[]).includes(itemId);
}

export function ehFeitico(itemId: TipoItemId | null | undefined): boolean {
  return !!itemId && (IDS_FEITICOS as readonly string[]).includes(itemId);
}

export function ehEncantamento(itemId: TipoItemId | null | undefined): boolean {
  return !!itemId && (IDS_ENCANTAMENTOS as readonly string[]).includes(itemId);
}

export function ehItemExploracao(itemId: TipoItemId | null | undefined): boolean {
  return !!itemId && (IDS_EXPLORACAO as readonly string[]).includes(itemId);
}

export interface DefinicaoFeitico {
  id: TipoItemId;
  nome: string;
  energia: number;
  recargaSeg: number;
  danoBase: number;
  efeito: string;
  alcanceRaio?: number;
  duracaoSeg?: number;
}

export const DEFINICOES_FEITICOS: Partial<Record<TipoItemId, DefinicaoFeitico>> = {
  feitico_bola_fogo: {
    id: 'feitico_bola_fogo',
    nome: 'Bola de Fogo',
    energia: 20,
    recargaSeg: 4,
    danoBase: 14,
    efeito: 'Dano 14 em área (raio 4.5m).',
    alcanceRaio: 4.5,
  },
  feitico_lanca_gelo: {
    id: 'feitico_lanca_gelo',
    nome: 'Lança de Gelo',
    energia: 18,
    recargaSeg: 3,
    danoBase: 10,
    efeito: 'Dano 10 e lentidão por 4s.',
    alcanceRaio: 5,
    duracaoSeg: 4,
  },
  feitico_cura: {
    id: 'feitico_cura',
    nome: 'Cura',
    energia: 30,
    recargaSeg: 15,
    danoBase: 0,
    efeito: 'Restaura +20 de vida.',
  },
  feitico_luz_guia: {
    id: 'feitico_luz_guia',
    nome: 'Luz Guia',
    energia: 8,
    recargaSeg: 2,
    danoBase: 0,
    efeito: 'Ilumina ao redor e revela monstros próximos no mapa por 45s.',
    duracaoSeg: 45,
  },
  feitico_raizes: {
    id: 'feitico_raizes',
    nome: 'Raízes',
    energia: 22,
    recargaSeg: 12,
    danoBase: 0,
    efeito: 'Prende inimigos próximos por 3s.',
    alcanceRaio: 6,
    duracaoSeg: 3,
  },
  feitico_passo_sombrio: {
    id: 'feitico_passo_sombrio',
    nome: 'Passo Sombrio',
    energia: 25,
    recargaSeg: 8,
    danoBase: 0,
    efeito: 'Teleporte curto para frente (7m).',
  },
  feitico_escudo_arcano: {
    id: 'feitico_escudo_arcano',
    nome: 'Escudo Arcano',
    energia: 25,
    recargaSeg: 20,
    danoBase: 0,
    efeito: '+12 de proteção por 8s.',
    duracaoSeg: 8,
  },
  feitico_erguer_pedra: {
    id: 'feitico_erguer_pedra',
    nome: 'Erguer Pedra',
    energia: 15,
    recargaSeg: 5,
    danoBase: 0,
    efeito: 'Cria um bloco de pedra temporário (+1 Bloco de pedra para construção).',
  },
};

export function obterDanoMagicoCajado(itemId: TipoItemId | null | undefined): number {
  switch (itemId) {
    case 'cajado_aprendiz':
      return 4;
    case 'cajado_lunar':
    case 'cajado_nivel_2':
      return 8;
    case 'cajado_cristal':
      return 12;
    default:
      return 0;
  }
}

export function obterDescricaoEncantoArma(itemId: TipoItemId | null | undefined): string | null {
  switch (itemId) {
    case 'encantamento_igneo':
      return 'Golpes queimam (3s)';
    case 'encantamento_vital':
      return 'Recupera +4 de vida ao derrotar inimigos';
    case 'encantamento_sereno':
      return '-20% de energia em ataques e feitiços';
    case 'encantamento_gelido':
      return 'Golpes deixam o inimigo lento (4s)';
    case 'encantamento_venenoso':
      return 'Golpes envenenam por 5s';
    case 'encantamento_veloz':
      return 'Ataques 25% mais rápidos · -25% recarga no cajado';
    case 'encantamento_luminoso':
      return 'A arma ilumina como uma tocha';
    case 'encantamento_guardiao':
      return '+4 de proteção com a arma na mão';
    case 'encantamento_sombrio':
      return '+40% de dano, mas cada ataque custa 2 de vida';
    default:
      return null;
  }
}

/** Calcula custo de energia de feitiço aplicando Anel de prata (-10%) e Encanto Sereno (-20%). */
export function calcularCustoEnergiaFeitico(
  feiticoId: TipoItemId,
  adornoId: TipoItemId | null | undefined,
  encantoArmaId: TipoItemId | null | undefined,
): number {
  const def = DEFINICOES_FEITICOS[feiticoId];
  if (!def) return 0;
  let custo = def.energia;
  const eAdorno = obterEfeitosAdorno(adornoId);
  if (eAdorno.descontoCustoFeiticoPct > 0) {
    custo *= 1 - eAdorno.descontoCustoFeiticoPct / 100;
  }
  if (encantoArmaId === 'encantamento_sereno') {
    custo *= 0.8;
  }
  return Math.max(1, Math.round(custo));
}

/** Calcula recarga de feitiço aplicando Encanto Veloz (-25% no cajado). */
export function calcularRecargaFeitico(
  feiticoId: TipoItemId,
  encantoArmaId: TipoItemId | null | undefined,
): number {
  const def = DEFINICOES_FEITICOS[feiticoId];
  if (!def) return 0;
  const mult = encantoArmaId === 'encantamento_veloz' ? 0.75 : 1;
  return Math.max(0.5, Math.round(def.recargaSeg * mult * 10) / 10);
}

/** Redução percentual de dano de monstros à noite pelas armaduras de prata (0..0.30). */
export function calcularReducaoDanoNoiteArmadura(equipados: {
  elmo?: TipoItemId | null;
  armadura?: TipoItemId | null;
  botas?: TipoItemId | null;
}): number {
  let pct = 0;
  if (equipados.elmo === 'elmo_prata') pct += 0.1;
  if (equipados.armadura === 'armadura_prata') pct += 0.15;
  if (equipados.botas === 'botas_prata') pct += 0.05;
  return Math.min(0.3, pct);
}

export interface EstadoBuffsMagiaAlquimia {
  regeneracaoSeg: number;
  visaoNoturnaSeg: number;
  invisibilidadeSeg: number;
  forcaSeg: number;
  pelePedraSeg: number;
  escudoArcanoSeg: number;
  luzGuiaSeg: number;
  modoBarco: boolean;
  modoMontaria: boolean;
  recargasFeiticos: Partial<Record<TipoItemId, number>>;
}

export const ESTADO_MAGIA_INICIAL: EstadoBuffsMagiaAlquimia = {
  regeneracaoSeg: 0,
  visaoNoturnaSeg: 0,
  invisibilidadeSeg: 0,
  forcaSeg: 0,
  pelePedraSeg: 0,
  escudoArcanoSeg: 0,
  luzGuiaSeg: 0,
  modoBarco: false,
  modoMontaria: false,
  recargasFeiticos: {},
};

export function haTimersMagiaAtivos(e: EstadoBuffsMagiaAlquimia): boolean {
  if (
    e.regeneracaoSeg > 0 ||
    e.visaoNoturnaSeg > 0 ||
    e.invisibilidadeSeg > 0 ||
    e.forcaSeg > 0 ||
    e.pelePedraSeg > 0 ||
    e.escudoArcanoSeg > 0 ||
    e.luzGuiaSeg > 0
  ) {
    return true;
  }
  for (const k in e.recargasFeiticos) {
    if ((e.recargasFeiticos[k as TipoItemId] ?? 0) > 0) return true;
  }
  return false;
}

export function avancarEstadoMagiaAtiva(
  e: EstadoBuffsMagiaAlquimia,
  dtSeg: number,
): EstadoBuffsMagiaAlquimia {
  if (dtSeg <= 0 || !haTimersMagiaAtivos(e)) return e;
  const dec = (v: number) => (v > 0 ? Math.max(0, v - dtSeg) : 0);
  const proxRecargas: Partial<Record<TipoItemId, number>> = {};
  for (const k in e.recargasFeiticos) {
    const id = k as TipoItemId;
    const rem = (e.recargasFeiticos[id] ?? 0) - dtSeg;
    if (rem > 0) proxRecargas[id] = rem;
  }
  return {
    ...e,
    regeneracaoSeg: dec(e.regeneracaoSeg),
    visaoNoturnaSeg: dec(e.visaoNoturnaSeg),
    invisibilidadeSeg: dec(e.invisibilidadeSeg),
    forcaSeg: dec(e.forcaSeg),
    pelePedraSeg: dec(e.pelePedraSeg),
    escudoArcanoSeg: dec(e.escudoArcanoSeg),
    luzGuiaSeg: dec(e.luzGuiaSeg),
    recargasFeiticos: proxRecargas,
  };
}

/** Calcula proteção bônus ativa vinda de poções/feitiços + encantamento Guardião na arma. */
export function calcularProtecaoBonusAtiva(
  e: EstadoBuffsMagiaAlquimia,
  encantoArmaId: TipoItemId | null | undefined,
): number {
  let bonus = 0;
  if (e.pelePedraSeg > 0) bonus += 12;
  if (e.escudoArcanoSeg > 0) bonus += 12;
  if (encantoArmaId === 'encantamento_guardiao') bonus += 4;
  return bonus;
}

/** Dano bônus vindo de poção de força. */
export function calcularDanoBonusAlquimia(e: EstadoBuffsMagiaAlquimia): number {
  return e.forcaSeg > 0 ? 8 : 0;
}

export function obterEncantoArmaAtiva(inv: {
  armaAtivaIdx: number;
  encantosArmas?: ReadonlyArray<TipoItemId | null>;
}): TipoItemId | null {
  return inv.encantosArmas?.[inv.armaAtivaIdx] ?? null;
}

export const DURACOES_ALQUIMIA_SEG = {
  regeneracao: 60,
  visaoNoturna: 300,
  invisibilidade: 60,
  forca: 300,
  pelePedra: 300,
} as const;
