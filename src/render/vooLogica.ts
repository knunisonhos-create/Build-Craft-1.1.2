import { clamp } from '../gen/ruido';

/** Altura fixa de voo acima do terreno de referência (em blocos/unidades de mundo). */
export const ALTURA_VOO_BLOCOS = 30.0;

/** Raio de renderização de chunks em voo (14 chunks = 224 blocos) apoiado pelo horizonte distante. */
export const RAIO_RENDER_CHUNKS_VOO = 14;

/** Velocidade vertical máxima suave durante decolagem, acompanhamento de relevo e pouso (blocos/s). */
export const VEL_VOO_VERTICAL_MAX = 20.0;

/** Calcula o raio efetivo de chunks: no solo usa a configuração normal; no voo expande para >= 14 chunks. */
export function calcularRaioRenderEfetivo(raioBase: number, voando: boolean): number {
  return voando ? Math.max(raioBase, RAIO_RENDER_CHUNKS_VOO) : raioBase;
}

/**
 * Amostragem 4×4 espaçada cobrindo a área de 6×6 tiles sob o jogador ([-2.5 .. +2.5]).
 * Com espaçamento de ~1.67 blocos entre pontos, buracos de 1 a 2 blocos não derrubam a
 * altura de voo e a consulta permanece leve (16 leituras em vez de 36).
 */
export const OFFSETS_AMOSTRA_VOO_6X6: ReadonlyArray<readonly [number, number]> = [
  [-2.5, -2.5], [-0.83, -2.5], [0.83, -2.5], [2.5, -2.5],
  [-2.5, -0.83], [-0.83, -0.83], [0.83, -0.83], [2.5, -0.83],
  [-2.5, 0.83], [-0.83, 0.83], [0.83, 0.83], [2.5, 0.83],
  [-2.5, 2.5], [-0.83, 2.5], [0.83, 2.5], [2.5, 2.5],
];

export type AlvoVoo = 'solo' | 'voando';

export interface EstadoTransicaoVoo {
  voando: boolean;
  alvo: AlvoVoo;
  velY: number;
  alturaSoloSuave: number;
}

/**
 * Calcula a altura de referência do terreno nos 6×6 tiles sob (wx, wz).
 * Usa o máximo sobre a grade 4×4 espaçada para:
 * - Ignorar buracos/valas de 1 a 2 blocos abaixo do jogador sem causar quedas bruscas;
 * - Acompanhar suavemente o topo de montanhas ao sobrevoá-las (+30 blocos acima do solo);
 * - Evitar tremedeira/sobe-e-desce por microvariações de um único tile.
 */
export function calcularAlturaReferenciaVoo6x6(
  wx: number,
  wz: number,
  amostrarAltura: (x: number, z: number) => number,
): number {
  let maxH = -Infinity;
  for (let i = 0; i < OFFSETS_AMOSTRA_VOO_6X6.length; i++) {
    const off = OFFSETS_AMOSTRA_VOO_6X6[i];
    const h = amostrarAltura(wx + off[0], wz + off[1]);
    if (Number.isFinite(h) && h > maxH) {
      maxH = h;
    }
  }
  return maxH > -Infinity ? maxH : amostrarAltura(wx, wz);
}

/**
 * Avança suavemente a altitude vertical (`footY`) em direção a `alvoY` usando rampa
 * de velocidade amortecida (ease-in na partida e ease-out na chegada), eliminando
 * trancos e tremedeiras.
 */
export function avancarVooVertical(
  footY: number,
  velVooY: number,
  alvoY: number,
  dt: number,
): { footY: number; velVooY: number } {
  const dtLim = Math.min(Math.max(dt, 0), 0.06);
  if (dtLim <= 0) return { footY, velVooY };
  const diff = alvoY - footY;
  const velDesejada = clamp(diff * 3.2, -VEL_VOO_VERTICAL_MAX, VEL_VOO_VERTICAL_MAX);
  const fator = 1 - Math.exp(-8.5 * dtLim);
  const novaVel = velVooY + (velDesejada - velVooY) * fator;
  return {
    footY: footY + novaVel * dtLim,
    velVooY: novaVel,
  };
}
