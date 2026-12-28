import type { TipoCriatura } from '../render/criaturas/catalogo';
import {
  CATALOGO_ITENS,
  consumirItemAtivo,
  type EstadoInventario,
  type TipoItemId,
} from './inventarioLogica';

export type EstadoGaiolaTipo = 'aberta' | 'capturada';

export interface EstadoGaiolaDados {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  estado: EstadoGaiolaTipo;
  animalTipo: TipoCriatura | null;
  diasAlimentado: number;
  ultimoDiaAlimentado: number | null;
  domado: boolean;
}

export const RAIO_ATIVACAO_GAIOLA_TILES = 30;
export const DIAS_CARNE_PARA_DOMAR = 3;
export const COS_LIMITE_OLHAR_GAIOLA = 0.25;
export const CHANCE_CAPTURA_OFFSCREEN = 0.55;

/** Animais de médio porte que a Gaiola Grande pode capturar. */
export const ANIMAIS_MEDIOS_CAPTURAVEIS: readonly TipoCriatura[] = [
  'ovelha',
  'raposa',
  'lobo',
  'javali',
  'crocodilo',
];

/** Animais de médio porte que podem ser domados com carne por 3 dias na gaiola (hostis + raposa arisca). */
export const ANIMAIS_HOSTIS_DOMAVEIS: readonly TipoCriatura[] = [
  'lobo',
  'javali',
  'crocodilo',
  'raposa',
];

/** Todos os itens que ocupam o slot de equipamento de Pet. */
export const ITENS_PET: readonly TipoItemId[] = [
  'esqueleto_ajudante',
  'pet_lobo',
  'pet_javali',
  'pet_crocodilo',
  'pet_raposa',
];

export const MAPA_CRIATURA_PARA_PET: Partial<Record<TipoCriatura, TipoItemId>> = {
  lobo: 'pet_lobo',
  javali: 'pet_javali',
  crocodilo: 'pet_crocodilo',
  raposa: 'pet_raposa',
};

export const MAPA_PET_PARA_CRIATURA: Partial<Record<TipoItemId, TipoCriatura>> = {
  esqueleto_ajudante: 'esqueleto',
  pet_lobo: 'lobo',
  pet_javali: 'javali',
  pet_crocodilo: 'crocodilo',
  pet_raposa: 'raposa',
};

/** Carnes aceitas para alimentar e domar um animal hostil capturado na gaiola. */
export const ITENS_CARNE_DOMACAO: readonly TipoItemId[] = [
  'carne_crua',
  'carne_assada',
  'carne_ave_crua',
  'carne_ave_assada',
];

export function ehAnimalMedioCapturavel(tipo: TipoCriatura): boolean {
  return (ANIMAIS_MEDIOS_CAPTURAVEIS as readonly string[]).includes(tipo);
}

export function ehAnimalHostilDomavel(tipo: TipoCriatura | null | undefined): boolean {
  return !!tipo && (ANIMAIS_HOSTIS_DOMAVEIS as readonly string[]).includes(tipo);
}

export function ehItemPet(itemId: TipoItemId | null | undefined): boolean {
  return !!itemId && (ITENS_PET as readonly string[]).includes(itemId);
}

export function obterPetDoAnimal(tipo: TipoCriatura | null | undefined): TipoItemId | null {
  if (!tipo) return null;
  return MAPA_CRIATURA_PARA_PET[tipo] ?? null;
}

export function obterCriaturaDoPet(itemId: TipoItemId | null | undefined): TipoCriatura | null {
  if (!itemId) return null;
  return MAPA_PET_PARA_CRIATURA[itemId] ?? null;
}

/**
 * Verifica se um ponto (px, pz) está sobre a cruz 3×3 tiles ocupada pela gaiola aberta:
 * centro (0,0) + 4 braços cardinais (±1 tile) considerando a rotação yaw da gaiola.
 */
export function pontoNaCruzGaiola(
  px: number,
  pz: number,
  cx: number,
  cz: number,
  yaw = 0,
): boolean {
  const dx = px - cx;
  const dz = pz - cz;
  if (Math.abs(dx) > 1.65 && Math.abs(dz) > 1.65) return false;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  return (
    (Math.abs(lx) <= 1.52 && Math.abs(lz) <= 0.54) ||
    (Math.abs(lx) <= 0.54 && Math.abs(lz) <= 1.52)
  );
}

/**
 * Retorna true se o jogador está dentro do raio de ativação (30 tiles) e NÃO está olhando para a gaiola.
 * A uma distância menor que 3.5 tiles, considera-se que o jogador está bem ao lado/olhando para evitar aparição na cara.
 */
export function podeCapturarOffscreen(
  jogX: number,
  jogZ: number,
  olharX: number,
  olharZ: number,
  gaiolaX: number,
  gaiolaZ: number,
): boolean {
  const dx = gaiolaX - jogX;
  const dz = gaiolaZ - jogZ;
  const distSq = dx * dx + dz * dz;
  if (distSq > RAIO_ATIVACAO_GAIOLA_TILES * RAIO_ATIVACAO_GAIOLA_TILES) return false;
  if (distSq < 3.5 * 3.5) return false;

  const dist = Math.sqrt(distSq);
  const normOlhar = Math.hypot(olharX, olharZ);
  if (normOlhar < 1e-4) return false;
  const dot = (dx / dist) * (olharX / normOlhar) + (dz / dist) * (olharZ / normOlhar);
  return dot < COS_LIMITE_OLHAR_GAIOLA;
}

/**
 * Sorteia um animal de médio porte coerente com o bioma onde a gaiola está posicionada.
 */
export function sortearAnimalMedioBioma(
  biomaId: string,
  _horaDia: number,
  rng: () => number = Math.random,
): TipoCriatura {
  const candidatos: Array<{ tipo: TipoCriatura; peso: number }> = [];

  if (
    biomaId === 'pantano' ||
    biomaId === 'manguezal' ||
    biomaId === 'floresta_tropical' ||
    biomaId === 'oasis_tropical' ||
    biomaId === 'costa_dunas'
  ) {
    candidatos.push({ tipo: 'crocodilo', peso: 4.0 });
  }

  if (
    biomaId === 'floresta_temperada' ||
    biomaId === 'floresta_outonal' ||
    biomaId === 'savana' ||
    biomaId === 'floresta_bambu' ||
    biomaId === 'estepe'
  ) {
    candidatos.push({ tipo: 'javali', peso: 3.6 });
  }

  if (
    biomaId === 'floresta_temperada' ||
    biomaId === 'taiga' ||
    biomaId === 'tundra' ||
    biomaId === 'floresta_nevada' ||
    biomaId === 'montanha_roxa' ||
    biomaId === 'floresta_sombria' ||
    biomaId === 'planicie'
  ) {
    candidatos.push({ tipo: 'lobo', peso: 3.8 });
  }

  if (
    biomaId === 'planicie' ||
    biomaId === 'pradaria_florida' ||
    biomaId === 'savana' ||
    biomaId === 'estepe' ||
    biomaId === 'chapada' ||
    biomaId === 'floresta_temperada' ||
    biomaId === 'floresta_outonal' ||
    biomaId === 'costa_dunas'
  ) {
    candidatos.push({ tipo: 'ovelha', peso: 2.2 });
  }

  if (
    biomaId === 'floresta_temperada' ||
    biomaId === 'floresta_outonal' ||
    biomaId === 'taiga' ||
    biomaId === 'floresta_nevada' ||
    biomaId === 'pradaria_florida' ||
    biomaId === 'floresta_bambu'
  ) {
    candidatos.push({ tipo: 'raposa', peso: 2.0 });
  }

  if (candidatos.length === 0) {
    // Biomas extremos (deserto/vulcão/geleira): permite lobo/javali/raposa adaptados
    candidatos.push(
      { tipo: 'lobo', peso: 3.0 },
      { tipo: 'javali', peso: 2.5 },
      { tipo: 'raposa', peso: 1.5 },
    );
  }

  let total = 0;
  for (const c of candidatos) total += c.peso;
  let r = rng() * total;
  for (const c of candidatos) {
    r -= c.peso;
    if (r <= 0) return c.tipo;
  }
  return candidatos[candidatos.length - 1].tipo;
}

/** Encontra a melhor carne disponível (mochila ou barra de consumíveis) para alimentar na gaiola. */
export function encontrarCarneDisponivelParaGaiola(inv: EstadoInventario): TipoItemId | null {
  for (const carneId of ITENS_CARNE_DOMACAO) {
    for (let i = 0; i < inv.mochila.length; i++) {
      const s = inv.mochila[i];
      if (s && s.itemId === carneId && s.quantidade > 0) return carneId;
    }
    for (let b = 0; b < inv.consumiveisBarra.length; b++) {
      if (inv.consumiveisBarra[b] === carneId && (inv.consumiveisBarraQtd?.[b] ?? 0) > 0) {
        return carneId;
      }
    }
  }
  return null;
}

function consumirCarneDaMochilaOuBarra(
  inv: EstadoInventario,
  carneId: TipoItemId,
): { inv: EstadoInventario; consumiu: boolean } {
  const def = CATALOGO_ITENS[carneId];
  if (def.categoria === 'consumivel') {
    const res = consumirItemAtivo(inv, carneId);
    if (res.consumiu) {
      // Alimentou o animal, não o jogador: mantém fome inalterada
      return { inv: { ...res.inv, fome: inv.fome }, consumiu: true };
    }
  }
  const idx = inv.mochila.findIndex((s) => s !== null && s.itemId === carneId && s.quantidade > 0);
  if (idx < 0) return { inv, consumiu: false };
  const slot = inv.mochila[idx]!;
  const mochila = inv.mochila.slice();
  mochila[idx] = slot.quantidade <= 1 ? null : { ...slot, quantidade: slot.quantidade - 1 };
  return { inv: { ...inv, mochila }, consumiu: true };
}

export function resolverDiasCarneParaDomar(diasCustom?: number): number {
  if (typeof diasCustom !== 'number' || !Number.isFinite(diasCustom)) {
    return DIAS_CARNE_PARA_DOMAR;
  }
  return Math.max(1, Math.min(DIAS_CARNE_PARA_DOMAR, Math.round(diasCustom)));
}

/**
 * Alimenta com carne um animal hostil capturado na gaiola (máximo 1× por dia do mundo; padrão 3 dias, reduzido por Domador de Feras).
 */
export function alimentarAnimalNaGaiola(
  gaiola: EstadoGaiolaDados,
  inv: EstadoInventario,
  diaAtual: number,
  carnePreferida?: TipoItemId,
  diasNecessarios: number = DIAS_CARNE_PARA_DOMAR,
): {
  ok: boolean;
  gaiola: EstadoGaiolaDados;
  inv: EstadoInventario;
  mensagem: string;
} {
  const metaDias = resolverDiasCarneParaDomar(diasNecessarios);
  if (gaiola.estado !== 'capturada' || !gaiola.animalTipo) {
    return { ok: false, gaiola, inv, mensagem: 'Não há animal preso nesta gaiola.' };
  }
  if (!ehAnimalHostilDomavel(gaiola.animalTipo)) {
    return {
      ok: false,
      gaiola,
      inv,
      mensagem: 'Este animal não pode ser domado na gaiola — apenas lobo, javali, crocodilo e raposa viram pet.',
    };
  }
  if (gaiola.domado || gaiola.diasAlimentado >= metaDias) {
    return {
      ok: false,
      gaiola: { ...gaiola, domado: true },
      inv,
      mensagem: 'Este animal já está completamente domesticado! Recolha seu novo pet.',
    };
  }
  if (gaiola.ultimoDiaAlimentado !== null && gaiola.ultimoDiaAlimentado >= diaAtual) {
    return {
      ok: false,
      gaiola,
      inv,
      mensagem: `Já foi alimentado hoje (dia ${diaAtual}). Volte amanhã!`,
    };
  }

  const carneId =
    carnePreferida && (ITENS_CARNE_DOMACAO as readonly string[]).includes(carnePreferida)
      ? carnePreferida
      : encontrarCarneDisponivelParaGaiola(inv);
  if (!carneId) {
    return {
      ok: false,
      gaiola,
      inv,
      mensagem: 'Você precisa de carne (crua ou assada) para alimentar o animal.',
    };
  }

  const rem = consumirCarneDaMochilaOuBarra(inv, carneId);
  if (!rem.consumiu) {
    return {
      ok: false,
      gaiola,
      inv,
      mensagem: 'Não foi possível usar a carne para alimentar o animal.',
    };
  }

  const novosDias = Math.min(metaDias, gaiola.diasAlimentado + 1);
  const domado = novosDias >= metaDias;
  const proximaGaiola: EstadoGaiolaDados = {
    ...gaiola,
    diasAlimentado: novosDias,
    ultimoDiaAlimentado: diaAtual,
    domado,
  };

  return {
    ok: true,
    gaiola: proximaGaiola,
    inv: rem.inv,
    mensagem: domado
      ? `Dia ${novosDias}/${metaDias}: o animal foi domesticado e virou um Pet!`
      : `Alimentado com ${CATALOGO_ITENS[carneId].nome} (${novosDias}/${metaDias} dias).`,
  };
}
