/**
 * Lógica pura da sequência de morte das criaturas:
 * - Bípedes caem para frente (+X) e ficam 2 s caídos antes de explodir.
 * - Quadrúpedes caem de lado (±Z) e ficam 2 s caídos antes de explodir.
 */

import type { TipoCriatura } from './catalogo';

export type PosturaCriatura = 'bipede' | 'quadrupede';

/** Tempo (s) que a criatura leva para tombar no chão ao morrer. */
export const DURACAO_QUEDA_MORTE_SEG = 0.28;

/** Tempo (s) que a criatura permanece caída no chão antes de explodir. */
export const TEMPO_CAIDO_ANTES_EXPLOSAO_SEG = 2.0;

/** Tempo total (s) desde o golpe mortal até a explosão final. */
export const DURACAO_TOTAL_MORTE_SEG = DURACAO_QUEDA_MORTE_SEG + TEMPO_CAIDO_ANTES_EXPLOSAO_SEG;

/** Janela final (s) antes da explosão para pulso/aviso visual. */
export const JANELA_AVISO_EXPLOSAO_SEG = 0.45;

export const POSTURA_POR_CRIATURA: Record<TipoCriatura, PosturaCriatura> = {
  // Bípedes (caem para frente)
  aldea: 'bipede',
  aldeao: 'bipede',
  mercador_amaldicoado: 'bipede',
  forasteiro_lobisomem: 'bipede',
  guarda: 'bipede',
  necromante: 'bipede',
  pombo: 'bipede',
  galinha: 'bipede',
  cacto: 'bipede',
  goblin: 'bipede',
  goblin_neve: 'bipede',
  harpia: 'bipede',
  monstro_pantano: 'bipede',
  monstro_neves: 'bipede',
  troll: 'bipede',
  bruxa: 'bipede',
  bruxa_sacrificio: 'bipede',
  esqueleto: 'bipede',
  cacador_amaldicoado: 'bipede',
  ladra: 'bipede',
  lobisomem_bipe: 'bipede',
  diabrete: 'bipede',

  // Quadrúpedes e rastejantes/baixos (caem de lado)
  coelho: 'quadrupede',
  vaca: 'quadrupede',
  ovelha: 'quadrupede',
  cavalo: 'quadrupede',
  raposa: 'quadrupede',
  lagarto: 'quadrupede',
  formiga: 'quadrupede',
  slime: 'quadrupede',
  slime_sombrio: 'quadrupede',
  crocodilo: 'quadrupede',
  escorpiao: 'quadrupede',
  verme_areia: 'quadrupede',
  javali: 'quadrupede',
  gosma: 'quadrupede',
  lobo: 'quadrupede',
  lobisomem_quad: 'quadrupede',
};

export function obterPosturaCriatura(tipo: TipoCriatura): PosturaCriatura {
  return POSTURA_POR_CRIATURA[tipo] ?? 'bipede';
}

export interface PoseMorteCriatura {
  rotX: number;
  rotZ: number;
  offsetY: number;
  progressoQueda: number;
  emAvisoExplosao: boolean;
  piscarExplosao: boolean;
  escalaPulso: number;
  prontoParaExplodir: boolean;
}

/**
 * Calcula a rotação e deslocamento vertical da criatura durante a queda e espera de 2 s no chão.
 * Convenção dos modelos: frente = +Z, topo = +Y, pés em y = 0, ordem de rotação 'YXZ'.
 */
export function calcularPoseMorte(
  tempoDecorrido: number,
  postura: PosturaCriatura,
  ladoQueda: 1 | -1,
  raioCorpo: number,
): PoseMorteCriatura {
  const t = Math.max(0, tempoDecorrido);
  const pLinear = Math.min(1, t / DURACAO_QUEDA_MORTE_SEG);
  // Aceleração tipo gravidade com leve assentamento no impacto final
  const pQueda =
    pLinear < 0.85
      ? Math.pow(pLinear / 0.85, 2) * 1.04
      : 1.04 - ((pLinear - 0.85) / 0.15) * 0.04;
  const ang = (Math.PI * 0.5) * Math.min(1.04, Math.max(0, pQueda));

  const rotX = postura === 'bipede' ? ang : 0;
  const rotZ = postura === 'quadrupede' ? ladoQueda * ang : 0;

  const baseEspessura =
    postura === 'bipede'
      ? Math.min(0.45, Math.max(0.14, raioCorpo * 0.45))
      : Math.min(0.45, Math.max(0.14, raioCorpo * 0.58));
  const offsetY = Math.abs(Math.sin(Math.min(Math.PI * 0.5, ang))) * baseEspessura;

  const restante = DURACAO_TOTAL_MORTE_SEG - t;
  const emAvisoExplosao = t >= DURACAO_QUEDA_MORTE_SEG && restante <= JANELA_AVISO_EXPLOSAO_SEG && restante > 0;
  let piscarExplosao = false;
  let escalaPulso = 1;
  if (emAvisoExplosao) {
    const u = 1 - Math.max(0, restante) / JANELA_AVISO_EXPLOSAO_SEG;
    const freq = 10 + u * 16;
    piscarExplosao = Math.sin(t * freq * Math.PI) > 0.25;
    escalaPulso = 1 + u * 0.12 + (piscarExplosao ? 0.03 : 0);
  }

  return {
    rotX,
    rotZ,
    offsetY,
    progressoQueda: pLinear,
    emAvisoExplosao,
    piscarExplosao,
    escalaPulso,
    prontoParaExplodir: t >= DURACAO_TOTAL_MORTE_SEG,
  };
}
