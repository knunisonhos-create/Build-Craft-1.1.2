/**
 * Regras puras do sistema de pesca:
 * - Probabilidade progressiva (1% inicial, ou 20% com buff de minhoca, +1%/s até 50%).
 * - Alcance da vara (até 3 tiles).
 * - Densidade e tamanho de peixes por largura do corpo d'água.
 * - Buff consumível da minhoca (60s).
 */

export const CHANCE_PESCA_INICIAL = 1;
export const CHANCE_PESCA_INICIAL_MINHOCA = 20;
export const CHANCE_PESCA_INCREMENTO_SEG = 1;
export const CHANCE_PESCA_MAX = 50;
export const INTERVALO_TENTATIVA_PESCA_SEG = 1.0;
export const ALCANCE_VARA_PESCA_TILES = 3.0;
export const DURACAO_BUFF_MINHOCA_SEG = 60;
export const CHANCE_MINHOCA_AO_CAVAR = 0.30;

export interface EstadoBuffMinhoca {
  restanteSeg: number;
}

export const BUFF_MINHOCA_INATIVO: EstadoBuffMinhoca = { restanteSeg: 0 };

export function ativarBuffMinhoca(): EstadoBuffMinhoca {
  return { restanteSeg: DURACAO_BUFF_MINHOCA_SEG };
}

export function avancarBuffMinhoca(buff: EstadoBuffMinhoca, dtSeg: number): EstadoBuffMinhoca {
  if (buff.restanteSeg <= 0) return buff.restanteSeg === 0 ? buff : BUFF_MINHOCA_INATIVO;
  return { restanteSeg: Math.max(0, buff.restanteSeg - Math.max(0, dtSeg)) };
}

export function buffMinhocaAtivo(buff: EstadoBuffMinhoca | null | undefined): boolean {
  return Boolean(buff && buff.restanteSeg > 0);
}

/** Chance inicial de pesca (%) para cada tentativa. */
export function chanceInicialPesca(comMinhoca: boolean): number {
  return comMinhoca ? CHANCE_PESCA_INICIAL_MINHOCA : CHANCE_PESCA_INICIAL;
}

/** Avança a chance após uma tentativa sem sucesso (+1%, teto de 50%). */
export function avancarChancePesca(chanceAtual: number): number {
  return Math.min(CHANCE_PESCA_MAX, Math.max(CHANCE_PESCA_INICIAL, chanceAtual + CHANCE_PESCA_INCREMENTO_SEG));
}

export interface RegraSpawnPeixeLargura {
  tipoPreferido: 'p' | 'm' | 'g_ou_mix';
  distanciaMinima: number;
}

/**
 * Classifica o tamanho do peixe e o espaçamento mínimo entre peixes
 * de acordo com a largura (em tiles) do córrego, rio ou lago:
 *   - 1 tile de largura: somente peixe pequeno ('p'), 1 a cada 20 tiles
 *   - 2 ou 3 tiles de largura: peixe médio ('m'), 1 a cada 10 tiles
 *   - >= 4 tiles (lago/rio > 4x4 ou mar): permite peixe grande com densidade padrão
 */
export function classificarSpawnPeixePorLargura(larguraTiles: number): RegraSpawnPeixeLargura {
  if (larguraTiles <= 1) {
    return { tipoPreferido: 'p', distanciaMinima: 20 };
  }
  if (larguraTiles <= 3) {
    return { tipoPreferido: 'm', distanciaMinima: 10 };
  }
  return { tipoPreferido: 'g_ou_mix', distanciaMinima: 0 };
}
