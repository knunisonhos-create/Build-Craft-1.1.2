/**
 * Tocha Improvisada — equipamento da MÃO ESQUERDA.
 *
 * - Fica num slot próprio da mão esquerda, independente da arma/ferramenta/arco da mão direita.
 * - Acesa, ilumina ao redor do jogador por 5 minutos (300 s) e depois se apaga (é consumida).
 * - Pode ser apagada/reacesa sem perder o tempo restante.
 */

import {
  contarItemNaMochila,
  jogadorPossuiItem,
  removerItemDaMochila,
  type EstadoInventario,
} from './inventarioLogica';

export const DURACAO_TOCHA_SEG = 300;
export const ITEM_TOCHA = 'tocha_improvisada' as const;
export const ITEM_PEDERNEIRA = 'pederneira_pedra' as const;

export function temPederneira(inv: EstadoInventario): boolean {
  return jogadorPossuiItem(inv, ITEM_PEDERNEIRA);
}

export interface EstadoTocha {
  /** Há uma tocha na mão esquerda (acesa ou apagada). */
  equipada: boolean;
  /** A tocha está acesa (iluminando). */
  acesa: boolean;
  /** Segundos restantes de queima. */
  restanteSeg: number;
}

export const TOCHA_INATIVA: EstadoTocha = { equipada: false, acesa: false, restanteSeg: 0 };

export interface ResultadoTocha {
  estado: EstadoTocha;
  inv: EstadoInventario;
  ok: boolean;
  mensagem: string;
}

/** Equipa/acende uma Tocha Improvisada da mochila na mão esquerda (começa em 5:00). Exige pederneira. */
export function equiparTochaDaMochila(estado: EstadoTocha, inv: EstadoInventario): ResultadoTocha {
  if (contarItemNaMochila(inv, ITEM_TOCHA) <= 0) {
    return { estado, inv, ok: false, mensagem: 'Você não tem Tocha Improvisada na mochila.' };
  }
  if (!temPederneira(inv)) {
    return {
      estado,
      inv,
      ok: false,
      mensagem: 'Você precisa de uma Pederneira na mochila para acender a tocha.',
    };
  }
  const rem = removerItemDaMochila(inv, ITEM_TOCHA, 1);
  if (!rem.ok) {
    return { estado, inv, ok: false, mensagem: 'Você não tem Tocha Improvisada na mochila.' };
  }
  return {
    estado: { equipada: true, acesa: true, restanteSeg: DURACAO_TOCHA_SEG },
    inv: rem.inv,
    ok: true,
    mensagem: 'Tocha Improvisada acesa na mão esquerda (5:00).',
  };
}

/** Alterna a tocha que já está na mão esquerda entre acesa e apagada (mantém o tempo restante). */
export function alternarTochaMaoEsquerda(estado: EstadoTocha): EstadoTocha {
  if (!estado.equipada || estado.restanteSeg <= 0) return estado;
  return { ...estado, acesa: !estado.acesa };
}

/** Avança o tempo. Quando chega a 0 a tocha se apaga e é consumida. */
export function avancarTocha(
  estado: EstadoTocha,
  dtSeg: number,
): { estado: EstadoTocha; apagou: boolean } {
  if (!estado.equipada || !estado.acesa) return { estado, apagou: false };
  const restante = estado.restanteSeg - Math.max(0, dtSeg);
  if (restante <= 1e-6) {
    return { estado: { ...TOCHA_INATIVA }, apagou: true };
  }
  return { estado: { ...estado, restanteSeg: restante }, apagou: false };
}

/** A tocha deve aparecer acesa na mão esquerda e iluminar o mundo. */
export function tochaIluminando(estado: EstadoTocha): boolean {
  return estado.equipada && estado.acesa && estado.restanteSeg > 0;
}
