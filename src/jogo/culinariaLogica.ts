/**
 * Lógica da culinária, dos slots de consumíveis e dos espinhos:
 * - Botão "Equipar" de todo consumível nos 4 slots de consumíveis.
 * - Buff da Sopa de Cogumelo Roxa (5 min, -50% de energia em trabalhos de madeira/pedra).
 * - Dano dos arbustos com espinhos ao atravessá-los.
 */
import {
  CATALOGO_ITENS,
  adicionarItemNaMochila,
  normalizarConsumiveisBarraQtd,
  obterQtdConsumivelBarra,
  type EstadoInventario,
  type SlotInventario,
  type TipoItemId,
} from './inventarioLogica';
import {
  consumirIngredientesComBaus,
  contarItemComBaus,
  type BauProximoDados,
} from './bausProximosLogica';
import type { TipoProp } from '../tipos';

export type IndiceConsumivel = 0 | 1 | 2 | 3;

export function ehItemConsumivel(itemId: TipoItemId | null | undefined): boolean {
  if (!itemId) return false;
  return CATALOGO_ITENS[itemId]?.categoria === 'consumivel';
}

export function ehEquipavelBarraRapida(itemId: TipoItemId | null | undefined): boolean {
  if (!itemId) return false;
  return ehItemConsumivel(itemId) || itemId === 'corda_gancho';
}

/** Todos os consumíveis do catálogo podem ser equipados nos 4 slots de consumíveis. */
export function listarConsumiveisDoCatalogo(): TipoItemId[] {
  return (Object.keys(CATALOGO_ITENS) as TipoItemId[]).filter((id) => ehItemConsumivel(id));
}

export interface ResultadoEquiparConsumivel {
  inv: EstadoInventario;
  ok: boolean;
  slot?: IndiceConsumivel;
  /** true quando o item já estava equipado (empilha até o máximo e seleciona o slot). */
  jaEquipado?: boolean;
  /** Item que foi substituído quando todos os 4 slots estavam ocupados. */
  substituiu?: TipoItemId | null;
  erro?: string;
}

/**
 * Equipa um consumível movendo a pilha da mochila para um dos 4 slots de atalhos
 * (não ocupa mais espaço na mochila).
 * Ordem: se já estiver equipado, empilha até o máximo do stack e seleciona esse slot;
 * senão usa o primeiro slot vazio; se todos estiverem ocupados, substitui o slot alvo
 * (ou o slot ativo), devolvendo o item anterior para a mochila.
 */
export function equiparConsumivelDaMochila(
  inv: EstadoInventario,
  slotMochilaIdx: number,
  slotAlvo?: IndiceConsumivel,
): ResultadoEquiparConsumivel {
  const slot = inv.mochila[slotMochilaIdx];
  if (!slot || slot.quantidade <= 0) return { inv, ok: false, erro: 'Slot vazio.' };
  if (!ehEquipavelBarraRapida(slot.itemId)) {
    return { inv, ok: false, erro: 'Este item não pode ser equipado no atalho.' };
  }
  const mochila = inv.mochila.slice();
  const barra = [...inv.consumiveisBarra] as EstadoInventario['consumiveisBarra'];
  const qtds = normalizarConsumiveisBarraQtd(inv);
  // Limpa qualquer referência fantasma sem quantidade
  for (let i = 0; i < 4; i++) {
    if (barra[i] && qtds[i]! <= 0) {
      barra[i] = null;
      qtds[i] = 0;
    }
  }

  const def = CATALOGO_ITENS[slot.itemId];
  const existente = barra.findIndex((id) => id === slot.itemId);
  if (existente >= 0 && (slotAlvo === undefined || slotAlvo === existente)) {
    const espaco = Math.max(0, def.maxStack - qtds[existente]!);
    const mover = Math.min(espaco, slot.quantidade);
    if (mover > 0) {
      qtds[existente] = qtds[existente]! + mover;
      mochila[slotMochilaIdx] = mover >= slot.quantidade
        ? null
        : { ...slot, quantidade: slot.quantidade - mover };
    }
    return {
      inv: {
        ...inv,
        mochila,
        consumiveisBarra: barra,
        consumiveisBarraQtd: qtds,
        consumivelAtivoIdx: existente as IndiceConsumivel,
      },
      ok: true,
      slot: existente as IndiceConsumivel,
      jaEquipado: true,
    };
  }

  let destino: number;
  if (slotAlvo !== undefined) {
    destino = slotAlvo;
  } else {
    const vazio = barra.findIndex((id) => id === null);
    destino = vazio >= 0 ? vazio : inv.consumivelAtivoIdx;
  }

  const substituiu = barra[destino];
  const anteriorQtd = qtds[destino]!;
  if (substituiu && anteriorQtd > 0) {
    mochila[slotMochilaIdx] = { itemId: substituiu, quantidade: anteriorQtd };
  } else {
    mochila[slotMochilaIdx] = null;
  }
  barra[destino] = slot.itemId;
  qtds[destino] = slot.quantidade;

  return {
    inv: {
      ...inv,
      mochila,
      consumiveisBarra: barra,
      consumiveisBarraQtd: qtds,
      consumivelAtivoIdx: destino as IndiceConsumivel,
    },
    ok: true,
    slot: destino as IndiceConsumivel,
    substituiu,
  };
}

/** Devolve o consumível de um dos 4 slots para a mochila (recusa se a mochila estiver cheia). */
export function desequiparConsumivel(inv: EstadoInventario, idx: IndiceConsumivel): EstadoInventario {
  const itemId = inv.consumiveisBarra[idx];
  if (itemId === null) return inv;
  const qtd = obterQtdConsumivelBarra(inv, idx);
  let mochila = inv.mochila;
  if (qtd > 0) {
    const add = adicionarItemNaMochila(inv, itemId, qtd);
    if (add.adicionados < qtd) return inv;
    mochila = add.inv.mochila;
  }
  const barra = [...inv.consumiveisBarra] as EstadoInventario['consumiveisBarra'];
  const qtds = normalizarConsumiveisBarraQtd(inv);
  barra[idx] = null;
  qtds[idx] = 0;
  return { ...inv, mochila, consumiveisBarra: barra, consumiveisBarraQtd: qtds };
}

// ---------------------------------------------------------------------------
// Buff da Sopa de Cogumelo Roxa
// ---------------------------------------------------------------------------

export const DURACAO_BUFF_SOPA_ROXA_SEG = 300;
export const MULTIPLICADOR_ENERGIA_SOPA_ROXA = 0.5;

export interface EstadoBuffSopaRoxa {
  /** Segundos restantes (0 = inativo). */
  restanteSeg: number;
}

export const BUFF_SOPA_ROXA_INATIVO: EstadoBuffSopaRoxa = { restanteSeg: 0 };

/** Consumir a sopa (re)inicia o buff em 5 minutos. */
export function ativarBuffSopaRoxa(): EstadoBuffSopaRoxa {
  return { restanteSeg: DURACAO_BUFF_SOPA_ROXA_SEG };
}

export function avancarBuffSopaRoxa(buff: EstadoBuffSopaRoxa, dtSeg: number): EstadoBuffSopaRoxa {
  if (buff.restanteSeg <= 0) return buff.restanteSeg === 0 ? buff : BUFF_SOPA_ROXA_INATIVO;
  const restante = Math.max(0, buff.restanteSeg - Math.max(0, dtSeg));
  return { restanteSeg: restante };
}

export function buffSopaRoxaAtivo(buff: EstadoBuffSopaRoxa | null | undefined): boolean {
  return Boolean(buff && buff.restanteSeg > 0);
}

// ---------------------------------------------------------------------------
// Buff da Geleia de Amora (2× regeneração de energia por 1 minuto)
// ---------------------------------------------------------------------------

export const DURACAO_BUFF_GELEIA_AMORA_SEG = 60;
export const MULTIPLICADOR_REGEN_GELEIA_AMORA = 2;

export interface EstadoBuffGeleiaAmora {
  /** Segundos restantes (0 = inativo). */
  restanteSeg: number;
}

export const BUFF_GELEIA_AMORA_INATIVO: EstadoBuffGeleiaAmora = { restanteSeg: 0 };

/** Consumir a geleia (re)inicia o buff em 1 minuto. */
export function ativarBuffGeleiaAmora(): EstadoBuffGeleiaAmora {
  return { restanteSeg: DURACAO_BUFF_GELEIA_AMORA_SEG };
}

export function avancarBuffGeleiaAmora(buff: EstadoBuffGeleiaAmora, dtSeg: number): EstadoBuffGeleiaAmora {
  if (buff.restanteSeg <= 0) return buff.restanteSeg === 0 ? buff : BUFF_GELEIA_AMORA_INATIVO;
  const restante = Math.max(0, buff.restanteSeg - Math.max(0, dtSeg));
  return { restanteSeg: restante };
}

export function buffGeleiaAmoraAtivo(buff: EstadoBuffGeleiaAmora | null | undefined): boolean {
  return Boolean(buff && buff.restanteSeg > 0);
}

export type TipoTrabalhoEnergia = 'madeira' | 'pedra' | 'outro';

const NODOS_MADEIRA = new Set<string>([
  'arvore_temperada',
  'arvore_carvalho',
  'pinheiro',
  'pinheiro_neve',
  'betula',
  'arvore_tropical',
  'palmeira',
  'bambu',
  'acacia',
  'baoba',
  'cipreste',
  'arvore_morta',
  'arvore_nobre',
  'arvore_outonal',
  'arvore_salgueiro',
  'arvore_sombria',
  'arvore_sombria_cipo',
  'arvore_seca',
  'tronco',
]);

const NODOS_PEDRA = new Set<string>([
  'pedra_grande',
  'rocha_grande',
  'mesa_rocha',
  'veio_minerio',
  'veio_carvao',
  'veio_cobre',
  'veio_ferro',
  'veio_prata',
  'veio_ouro',
  'cristal_sombrio',
]);

export function classificarTrabalhoNodo(tipo: TipoProp | string): TipoTrabalhoEnergia {
  if (NODOS_MADEIRA.has(tipo)) return 'madeira';
  if (NODOS_PEDRA.has(tipo)) return 'pedra';
  return 'outro';
}

/** Custo de energia de um golpe após aplicar o buff (só madeira/pedra são reduzidos). */
export function custoEnergiaComBuffSopaRoxa(
  custoBase: number,
  buffAtivo: boolean,
  trabalho: TipoTrabalhoEnergia,
): number {
  if (!buffAtivo) return custoBase;
  if (trabalho !== 'madeira' && trabalho !== 'pedra') return custoBase;
  return custoBase * MULTIPLICADOR_ENERGIA_SOPA_ROXA;
}

/** "4:59" */
export function formatarTempoBuff(seg: number): string {
  const s = Math.max(0, Math.ceil(seg));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

// ---------------------------------------------------------------------------
// Arbustos com espinhos: dano ao atravessar
// ---------------------------------------------------------------------------

export const DANO_ESPINHOS_PASSAGEM = 1;
export const COOLDOWN_ESPINHOS_PASSAGEM_MS = 1100;

export interface ResultadoPassagemEspinhos {
  dano: number;
  ultimoDanoMs: number;
}

/**
 * Avalia se o jogador, dentro de um arbusto com espinhos, deve levar dano agora.
 * `distHorizontal` é a distância do jogador ao centro do arbusto.
 */
export function avaliarPassagemArbustoEspinhos(
  distHorizontal: number,
  raioArbusto: number,
  agoraMs: number,
  ultimoDanoMs: number,
): ResultadoPassagemEspinhos {
  if (distHorizontal > raioArbusto) return { dano: 0, ultimoDanoMs };
  if (agoraMs - ultimoDanoMs < COOLDOWN_ESPINHOS_PASSAGEM_MS) return { dano: 0, ultimoDanoMs };
  return { dano: DANO_ESPINHOS_PASSAGEM, ultimoDanoMs: agoraMs };
}

// ---------------------------------------------------------------------------
// Fogueira (12h acesa + preparo de carnes e peixes)
// ---------------------------------------------------------------------------

export const DURACAO_FOGUEIRA_HORAS = 12;

export interface EstadoFogueira {
  acesa: boolean;
  horasRestantes: number;
}

export interface ReceitaFogueira {
  id: string;
  nome: string;
  ingredienteId: TipoItemId;
  ingredienteQtd: number;
  ingredientesExtras?: ReadonlyArray<{ itemId: TipoItemId; qtd: number }>;
  resultadoId: TipoItemId;
  resultadoQtd: number;
  descricao: string;
}

export const RECEITAS_FOGUEIRA: readonly ReceitaFogueira[] = [
  {
    id: 'assar_carne_vermelha',
    nome: 'Assar carne vermelha',
    ingredienteId: 'carne_crua',
    ingredienteQtd: 1,
    resultadoId: 'carne_assada',
    resultadoQtd: 1,
    descricao: 'Fome -38 · Energia +24',
  },
  {
    id: 'assar_carne_ave',
    nome: 'Assar carne de ave',
    ingredienteId: 'carne_ave_crua',
    ingredienteQtd: 1,
    resultadoId: 'carne_ave_assada',
    resultadoQtd: 1,
    descricao: 'Fome -30 · Energia +20',
  },
  {
    id: 'assar_peixe',
    nome: 'Assar peixe',
    ingredienteId: 'peixe_cru',
    ingredienteQtd: 1,
    resultadoId: 'peixe_assado',
    resultadoQtd: 1,
    descricao: 'Fome -34 · Energia +22',
  },
  {
    id: 'fogueira_peixe_folha_hortela',
    nome: 'Peixe na Folha com Hortelã',
    ingredienteId: 'peixe_cru',
    ingredienteQtd: 1,
    ingredientesExtras: [{ itemId: 'hortela', qtd: 1 }],
    resultadoId: 'peixe_folha_hortela',
    resultadoQtd: 1,
    descricao: 'Fome -40 · Energia +30 · Vida +4 · 2× regen energia (1 min)',
  },
  {
    id: 'fogueira_carne_defumada_trilha',
    nome: 'Carne Defumada de Trilha',
    ingredienteId: 'carne_crua',
    ingredienteQtd: 2,
    ingredientesExtras: [{ itemId: 'madeira', qtd: 1 }],
    resultadoId: 'carne_defumada_trilha',
    resultadoQtd: 1,
    descricao: 'Fome -45 · Energia +15 · Ração de viagem',
  },
  {
    id: 'fogueira_espetinho_cacador',
    nome: 'Espetinho do Caçador',
    ingredienteId: 'carne_ave_crua',
    ingredienteQtd: 1,
    ingredientesExtras: [
      { itemId: 'tomate', qtd: 1 },
      { itemId: 'pepino', qtd: 1 },
    ],
    resultadoId: 'espetinho_cacador',
    resultadoQtd: 1,
    descricao: 'Fome -40 · Energia +28 · Vida +3 · +2 dano (3 min)',
  },
  {
    id: 'fogueira_omelete_explorador',
    nome: 'Omelete do Explorador',
    ingredienteId: 'ovo',
    ingredienteQtd: 2,
    ingredientesExtras: [{ itemId: 'tomate', qtd: 1 }],
    resultadoId: 'omelete_explorador',
    resultadoQtd: 1,
    descricao: 'Fome -35 · Energia +30 · Vida +5 · +15% velocidade (3 min)',
  },
  {
    id: 'fogueira_banana_assada_mel',
    nome: 'Banana Assada com Mel',
    ingredienteId: 'banana_selvagem',
    ingredienteQtd: 1,
    ingredientesExtras: [{ itemId: 'mel_silvestre', qtd: 1 }],
    resultadoId: 'banana_assada_mel',
    resultadoQtd: 1,
    descricao: 'Fome -30 · Energia +30 · Vida +2',
  },
] as const;

export function criarEstadoFogueiraInicial(): EstadoFogueira {
  return { acesa: true, horasRestantes: DURACAO_FOGUEIRA_HORAS };
}

export function avancarFogueira(estado: EstadoFogueira, deltaHoras: number): EstadoFogueira {
  if (!estado.acesa) return estado;
  const dh = Math.max(0, Number.isFinite(deltaHoras) ? deltaHoras : 0);
  const prox = Math.max(0, estado.horasRestantes - dh);
  if (prox <= 0) {
    return { acesa: false, horasRestantes: 0 };
  }
  return { acesa: true, horasRestantes: prox };
}

export function formatarHorasFogueira(horasRestantes: number): string {
  const clampH = Math.max(0, Math.min(DURACAO_FOGUEIRA_HORAS, horasRestantes));
  const totalMin = Math.round(clampH * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}h ${m.toString().padStart(2, '0')}m`;
}

export function podeAssarNaFogueira(
  inv: EstadoInventario,
  receita: ReceitaFogueira,
  fogueiraAcesa: boolean,
  opcoes?: { bausProximos?: ReadonlyArray<BauProximoDados> },
): { ok: boolean; motivo?: string } {
  if (!fogueiraAcesa) {
    return { ok: false, motivo: 'A fogueira está apagada. Acenda-a para assar.' };
  }
  const baus = opcoes?.bausProximos;
  const tem = contarItemComBaus(inv, baus, receita.ingredienteId);
  if (tem < receita.ingredienteQtd) {
    const def = CATALOGO_ITENS[receita.ingredienteId];
    return {
      ok: false,
      motivo: `Falta ${def.nome} (${tem}/${receita.ingredienteQtd}).`,
    };
  }
  for (const extra of receita.ingredientesExtras ?? []) {
    const temEx = contarItemComBaus(inv, baus, extra.itemId);
    if (temEx < extra.qtd) {
      const def = CATALOGO_ITENS[extra.itemId];
      return {
        ok: false,
        motivo: `Falta ${def.nome} (${temEx}/${extra.qtd}).`,
      };
    }
  }
  return { ok: true };
}

export function assarNaFogueira(
  inv: EstadoInventario,
  receita: ReceitaFogueira,
  fogueiraAcesa: boolean,
  opcoes?: { bausProximos?: ReadonlyArray<BauProximoDados> },
): {
  inv: EstadoInventario;
  bausAtualizados?: Record<string, Array<SlotInventario | null>>;
  ok: boolean;
  erro?: string;
} {
  const check = podeAssarNaFogueira(inv, receita, fogueiraAcesa, opcoes);
  if (!check.ok) return { inv, ok: false, erro: check.motivo };
  const ingredientes: Array<{ itemId: TipoItemId; quantidade: number }> = [
    { itemId: receita.ingredienteId, quantidade: receita.ingredienteQtd },
    ...(receita.ingredientesExtras ?? []).map((ex) => ({
      itemId: ex.itemId,
      quantidade: ex.qtd,
    })),
  ];
  const consumo = consumirIngredientesComBaus(inv, opcoes?.bausProximos, ingredientes);
  if (!consumo.ok) return { inv, ok: false, erro: 'Ingredientes insuficientes.' };

  const add = adicionarItemNaMochila(consumo.inv, receita.resultadoId, receita.resultadoQtd);
  if (add.adicionados < receita.resultadoQtd) {
    return { inv, ok: false, erro: 'Mochila cheia para guardar o prato preparado.' };
  }
  return { inv: add.inv, bausAtualizados: consumo.bausAtualizados, ok: true };
}

export const RAIO_AQUECIMENTO_FOGUEIRA = 8.0;
export const MENSAGEM_SONO_FRIO = 'Você dormiu ao relento no frio... não recuperou seus ferimentos.';

export function estaPertoDeFogueiraAcesa(
  pontoX: number,
  pontoZ: number,
  fogueiras: ReadonlyArray<{ x: number; z: number; acesa: boolean }>,
  raio = RAIO_AQUECIMENTO_FOGUEIRA,
): boolean {
  const raioSq = raio * raio;
  for (let i = 0; i < fogueiras.length; i++) {
    const f = fogueiras[i];
    if (!f.acesa) continue;
    const dx = pontoX - f.x;
    const dz = pontoZ - f.z;
    if (dx * dx + dz * dz <= raioSq) return true;
  }
  return false;
}
