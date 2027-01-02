import {
  CATALOGO_ITENS,
  adicionarItemNaMochila,
  consumirItemAtivo,
  type EstadoInventario,
  type TipoItemId,
} from './inventarioLogica';

export const DIAS_MACA_PARA_DOMAR = 3;
export const ENERGIA_MAX_CAVALO = 100;
export const RECARGA_MACA_CAVALO_PCT = 20;

export const ITENS_MACA_DOMACAO: readonly TipoItemId[] = ['maca_silvestre'];

export interface EstadoCavaloDados {
  uid: number;
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  amarrado: boolean;
  ancoraX?: number;
  ancoraY?: number;
  ancoraZ?: number;
  diasAlimentadoMaca: number;
  ultimoDiaAlimentadoMaca: number | null;
  domado: boolean;
  selado: boolean;
  energia?: number;
}

export interface EstadoCavaloSalvo {
  id: string;
  mundoX: number;
  y: number;
  mundoZ: number;
  yaw: number;
  amarrado: boolean;
  ancoraMundoX?: number;
  ancoraMundoY?: number;
  ancoraMundoZ?: number;
  diasAlimentadoMaca: number;
  ultimoDiaAlimentadoMaca: number | null;
  domado: boolean;
  selado: boolean;
  energia?: number;
}

export function obterEnergiaCavalo(cavalo: Pick<EstadoCavaloDados, 'energia'> | null | undefined): number {
  if (!cavalo || typeof cavalo.energia !== 'number' || !Number.isFinite(cavalo.energia)) {
    return ENERGIA_MAX_CAVALO;
  }
  return Math.max(0, Math.min(ENERGIA_MAX_CAVALO, cavalo.energia));
}

export function encontrarMacaDisponivelParaCavalo(inv: EstadoInventario): TipoItemId | null {
  for (const macaId of ITENS_MACA_DOMACAO) {
    for (let i = 0; i < inv.mochila.length; i++) {
      const s = inv.mochila[i];
      if (s && s.itemId === macaId && s.quantidade > 0) return macaId;
    }
    for (let b = 0; b < inv.consumiveisBarra.length; b++) {
      if (inv.consumiveisBarra[b] === macaId && (inv.consumiveisBarraQtd?.[b] ?? 0) > 0) {
        return macaId;
      }
    }
  }
  return null;
}

function consumirMacaDaMochilaOuBarra(
  inv: EstadoInventario,
  macaId: TipoItemId,
): { inv: EstadoInventario; consumiu: boolean } {
  const def = CATALOGO_ITENS[macaId];
  if (def.categoria === 'consumivel') {
    const res = consumirItemAtivo(inv, macaId);
    if (res.consumiu) {
      // Alimentou o cavalo, não o jogador: mantém fome inalterada
      return { inv: { ...res.inv, fome: inv.fome }, consumiu: true };
    }
  }
  const idx = inv.mochila.findIndex((s) => s !== null && s.itemId === macaId && s.quantidade > 0);
  if (idx < 0) return { inv, consumiu: false };
  const slot = inv.mochila[idx]!;
  const mochila = inv.mochila.slice();
  mochila[idx] = slot.quantidade <= 1 ? null : { ...slot, quantidade: slot.quantidade - 1 };
  return { inv: { ...inv, mochila }, consumiu: true };
}

export function contarItemNaMochila(inv: EstadoInventario, itemId: TipoItemId): number {
  let total = 0;
  for (let i = 0; i < inv.mochila.length; i++) {
    const s = inv.mochila[i];
    if (s && s.itemId === itemId) total += s.quantidade;
  }
  return total;
}

/**
 * Alimenta um cavalo amarrado com maçã silvestre (máximo 1× por dia, 3 dias para domar).
 */
export function alimentarCavaloComMaca(
  cavalo: EstadoCavaloDados,
  inv: EstadoInventario,
  diaAtual: number,
  diasNecessarios: number = DIAS_MACA_PARA_DOMAR,
): {
  ok: boolean;
  cavalo: EstadoCavaloDados;
  inv: EstadoInventario;
  mensagem: string;
} {
  const metaDias = Math.max(1, Math.round(diasNecessarios));
  if (!cavalo.amarrado && !cavalo.domado) {
    return {
      ok: false,
      cavalo,
      inv,
      mensagem: 'Amarre o cavalo com uma corda em uma árvore ou outro apoio antes de alimentá-lo.',
    };
  }
  if (cavalo.domado || cavalo.diasAlimentadoMaca >= metaDias) {
    return {
      ok: false,
      cavalo: { ...cavalo, domado: true },
      inv,
      mensagem: 'Este cavalo já está domado! Coloque uma Sela para transformá-lo em montaria.',
    };
  }
  if (cavalo.ultimoDiaAlimentadoMaca !== null && cavalo.ultimoDiaAlimentadoMaca >= diaAtual) {
    return {
      ok: false,
      cavalo,
      inv,
      mensagem: `Já foi alimentado hoje (dia ${diaAtual}). Volte amanhã com outra maçã!`,
    };
  }

  const macaId = encontrarMacaDisponivelParaCavalo(inv);
  if (!macaId) {
    return {
      ok: false,
      cavalo,
      inv,
      mensagem: 'Você precisa de Maçã silvestre na mochila ou na barra para alimentar o cavalo.',
    };
  }

  const rem = consumirMacaDaMochilaOuBarra(inv, macaId);
  if (!rem.consumiu) {
    return {
      ok: false,
      cavalo,
      inv,
      mensagem: 'Não foi possível usar a Maçã silvestre.',
    };
  }

  const novosDias = Math.min(metaDias, cavalo.diasAlimentadoMaca + 1);
  const domado = novosDias >= metaDias;
  return {
    ok: true,
    cavalo: {
      ...cavalo,
      diasAlimentadoMaca: novosDias,
      ultimoDiaAlimentadoMaca: diaAtual,
      domado,
    },
    inv: rem.inv,
    mensagem: domado
      ? `Dia ${novosDias}/${metaDias}: o cavalo foi domado! Agora você pode colocar a Sela.`
      : `Cavalo alimentado com ${CATALOGO_ITENS[macaId].nome} (${novosDias}/${metaDias} dias).`,
  };
}

/**
 * Coloca uma Sela da mochila em um cavalo já domado (alimentado com maçãs por 3 dias).
 */
export function colocarSelaNoCavalo(
  cavalo: EstadoCavaloDados,
  inv: EstadoInventario,
): {
  ok: boolean;
  cavalo: EstadoCavaloDados;
  inv: EstadoInventario;
  mensagem: string;
} {
  if (!cavalo.domado) {
    return {
      ok: false,
      cavalo,
      inv,
      mensagem: `Alimente o cavalo amarrado com maçãs por ${DIAS_MACA_PARA_DOMAR} dias antes de colocar a Sela.`,
    };
  }
  if (cavalo.selado) {
    return {
      ok: false,
      cavalo,
      inv,
      mensagem: 'Este cavalo já está selado e pronto para montar!',
    };
  }
  const idx = inv.mochila.findIndex((s) => s !== null && s.itemId === 'sela' && s.quantidade > 0);
  if (idx < 0) {
    return {
      ok: false,
      cavalo,
      inv,
      mensagem: 'Você precisa de uma Sela na mochila para colocar no cavalo.',
    };
  }
  const slot = inv.mochila[idx]!;
  const mochila = inv.mochila.slice();
  mochila[idx] = slot.quantidade <= 1 ? null : { ...slot, quantidade: slot.quantidade - 1 };

  return {
    ok: true,
    cavalo: {
      ...cavalo,
      selado: true,
    },
    inv: { ...inv, mochila },
    mensagem: 'Sela colocada! O cavalo agora é sua montaria.',
  };
}

/**
 * Remove a Sela do cavalo e devolve para a mochila do jogador.
 */
export function retirarSelaDoCavalo(
  cavalo: EstadoCavaloDados,
  inv: EstadoInventario,
): {
  ok: boolean;
  cavalo: EstadoCavaloDados;
  inv: EstadoInventario;
  mensagem: string;
} {
  if (!cavalo.selado) {
    return {
      ok: false,
      cavalo,
      inv,
      mensagem: 'Este cavalo não está usando sela.',
    };
  }
  const add = adicionarItemNaMochila(inv, 'sela', 1);
  if (add.adicionados <= 0) {
    return {
      ok: false,
      cavalo,
      inv,
      mensagem: 'Mochila cheia para guardar a Sela!',
    };
  }
  return {
    ok: true,
    cavalo: {
      ...cavalo,
      selado: false,
    },
    inv: add.inv,
    mensagem: 'Sela removida e guardada na mochila.',
  };
}

/**
 * Alimenta um cavalo domado (desmontado) com Maçã silvestre para recarregar +20% de sua barra de energia/fome.
 */
export function recarregarEnergiaCavaloComMaca(
  cavalo: EstadoCavaloDados,
  inv: EstadoInventario,
): {
  ok: boolean;
  cavalo: EstadoCavaloDados;
  inv: EstadoInventario;
  mensagem: string;
} {
  if (!cavalo.domado && cavalo.diasAlimentadoMaca < DIAS_MACA_PARA_DOMAR) {
    return {
      ok: false,
      cavalo,
      inv,
      mensagem: 'Dome este cavalo primeiro antes de recarregar sua energia.',
    };
  }
  const energiaAtual = obterEnergiaCavalo(cavalo);
  if (energiaAtual >= ENERGIA_MAX_CAVALO - 0.05) {
    return {
      ok: false,
      cavalo: { ...cavalo, energia: ENERGIA_MAX_CAVALO },
      inv,
      mensagem: 'O cavalo já está satisfeito com energia cheia (100%).',
    };
  }
  const macaId = encontrarMacaDisponivelParaCavalo(inv);
  if (!macaId) {
    return {
      ok: false,
      cavalo,
      inv,
      mensagem: 'Você precisa de Maçã silvestre na mochila ou na barra para alimentar o cavalo.',
    };
  }
  const rem = consumirMacaDaMochilaOuBarra(inv, macaId);
  if (!rem.consumiu) {
    return {
      ok: false,
      cavalo,
      inv,
      mensagem: 'Não foi possível usar a Maçã silvestre.',
    };
  }
  const novaEnergia = Math.min(ENERGIA_MAX_CAVALO, energiaAtual + RECARGA_MACA_CAVALO_PCT);
  const pct = Math.round(novaEnergia);
  return {
    ok: true,
    cavalo: {
      ...cavalo,
      domado: true,
      energia: novaEnergia,
    },
    inv: rem.inv,
    mensagem: `Cavalo alimentado com ${CATALOGO_ITENS[macaId].nome}! Energia: ${pct}% (+${RECARGA_MACA_CAVALO_PCT}%).`,
  };
}
