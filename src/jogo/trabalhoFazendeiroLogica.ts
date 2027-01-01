/**
 * Lógica pura do trabalho de colheita oferecido pelo Agricultor da vila
 * e agregação das missões ativas (limite máximo de 4 simultâneas).
 */

import {
  CATALOGO_ITENS,
  contarItemNaMochila,
  type EstadoInventario,
  type TipoItemId,
} from './inventarioLogica';
import { HORTA_COLUNAS, HORTA_LINHAS } from './iaVilaLogica';
import {
  formatarResumoHudMissao,
  missaoProntaParaEntrega,
  type EstadoMissoesEvento,
} from './missoesEventoLogica';
import type { EstadoPlantacaoVila } from './plantacaoVilaLogica';
import type { EstadoProgressoVilas } from './vilaProgressoLogica';
import type { EstadoAtaqueVila } from './ataqueVilaLogica';
import type { EstadoEventosDiurnos } from './eventosDiurnosLogica';
import type { EstadoEventosNoturnos } from './eventosNoturnosLogica';

export const MAX_MISSOES_ATIVAS = 4;
export const QTD_ITEM_RECOMPENSA_FAZENDEIRO = 4;
export const TOTAL_CELULAS_HORTA = HORTA_COLUNAS * HORTA_LINHAS;

export type RaridadeCulturaFazendeiro = 'Comum' | 'Incomum' | 'Raro' | 'Muito Raro';

export interface RecompensaTrabalhoFazendeiro {
  raridade: RaridadeCulturaFazendeiro;
  moedas: number;
  qtdItem: number;
}

const TABELA_RECOMPENSA_CULTURA: Partial<
  Record<TipoItemId, { raridade: RaridadeCulturaFazendeiro; moedas: number }>
> = {
  trigo: { raridade: 'Comum', moedas: 35 },
  pepino: { raridade: 'Comum', moedas: 35 },
  cenoura: { raridade: 'Comum', moedas: 45 },
  batata: { raridade: 'Comum', moedas: 45 },
  tomate: { raridade: 'Comum', moedas: 45 },
  beterraba: { raridade: 'Incomum', moedas: 60 },
  arroz: { raridade: 'Incomum', moedas: 60 },
  feijao: { raridade: 'Incomum', moedas: 60 },
  brocolis: { raridade: 'Raro', moedas: 75 },
  abobora: { raridade: 'Muito Raro', moedas: 100 },
};

/** Retorna raridade e pagamento (moedas + 4 un. do item) conforme a cultura colhida. */
export function obterRecompensaTrabalhoFazendeiro(
  cultura: TipoItemId,
): RecompensaTrabalhoFazendeiro {
  const entry = TABELA_RECOMPENSA_CULTURA[cultura];
  if (entry) {
    return {
      raridade: entry.raridade,
      moedas: entry.moedas,
      qtdItem: QTD_ITEM_RECOMPENSA_FAZENDEIRO,
    };
  }
  const valorBase = CATALOGO_ITENS[cultura]?.valorBase ?? 6;
  const moedas = Math.max(35, Math.round(valorBase * 8));
  const raridade: RaridadeCulturaFazendeiro =
    valorBase >= 12 ? 'Muito Raro' : valorBase >= 8 ? 'Raro' : valorBase >= 7 ? 'Incomum' : 'Comum';
  return {
    raridade,
    moedas,
    qtdItem: QTD_ITEM_RECOMPENSA_FAZENDEIRO,
  };
}

export interface EstadoTrabalhoFazendeiro {
  vilaId: string;
  nomeVila: string;
  plantacaoId: string;
  cultura: TipoItemId;
  alvo: number;
  progresso: number;
  recompensaMoedas: number;
  recompensaQtdItem: number;
  raridade: RaridadeCulturaFazendeiro;
}

/** Verifica se há uma plantação madura disponível para aceitar trabalho do agricultor. */
export function obterPlantacaoProntaParaTrabalho(
  plantacoes: readonly EstadoPlantacaoVila[],
  trabalhosAtivos: readonly EstadoTrabalhoFazendeiro[],
  vilaId: string,
): EstadoPlantacaoVila | null {
  for (const p of plantacoes) {
    if (p.estagio !== 2) continue;
    if (p.celulasColhidas.length >= TOTAL_CELULAS_HORTA) continue;
    const jaAtivo = trabalhosAtivos.some(
      (t) => t.vilaId === vilaId && t.plantacaoId === p.id,
    );
    if (!jaAtivo) return p;
  }
  return null;
}

export function criarTrabalhoFazendeiro(
  vilaId: string,
  nomeVila: string,
  plantacao: EstadoPlantacaoVila,
): EstadoTrabalhoFazendeiro | null {
  if (plantacao.estagio !== 2) return null;
  const restantes = TOTAL_CELULAS_HORTA - plantacao.celulasColhidas.length;
  if (restantes <= 0) return null;
  const rec = obterRecompensaTrabalhoFazendeiro(plantacao.cultura);
  return {
    vilaId,
    nomeVila,
    plantacaoId: plantacao.id,
    cultura: plantacao.cultura,
    alvo: restantes,
    progresso: 0,
    recompensaMoedas: rec.moedas,
    recompensaQtdItem: rec.qtdItem,
    raridade: rec.raridade,
  };
}

export function buscarTrabalhoFazendeiroAtivo(
  trabalhos: readonly EstadoTrabalhoFazendeiro[],
  vilaId: string,
  plantacaoId: string,
): EstadoTrabalhoFazendeiro | null {
  return (
    trabalhos.find((t) => t.vilaId === vilaId && t.plantacaoId === plantacaoId) ?? null
  );
}

/**
 * Registra a colheita de 1 célula sob contrato do agricultor.
 * Retorna `concluido = true` quando todas as células da missão foram colhidas.
 */
export function registrarColheitaTrabalhoFazendeiro(
  trabalhos: readonly EstadoTrabalhoFazendeiro[],
  vilaId: string,
  plantacaoId: string,
  totalColhidasNaHorta: number,
): {
  trabalhos: EstadoTrabalhoFazendeiro[];
  trabalhoAtualizado: EstadoTrabalhoFazendeiro | null;
  concluido: boolean;
  trabalhoConcluido: EstadoTrabalhoFazendeiro | null;
} {
  const idx = trabalhos.findIndex(
    (t) => t.vilaId === vilaId && t.plantacaoId === plantacaoId,
  );
  if (idx < 0) {
    return {
      trabalhos: trabalhos as EstadoTrabalhoFazendeiro[],
      trabalhoAtualizado: null,
      concluido: false,
      trabalhoConcluido: null,
    };
  }
  const atual = trabalhos[idx];
  const proxProgresso = Math.min(atual.alvo, atual.progresso + 1);
  const concluido =
    proxProgresso >= atual.alvo || totalColhidasNaHorta >= TOTAL_CELULAS_HORTA;
  const atualizado: EstadoTrabalhoFazendeiro = {
    ...atual,
    progresso: proxProgresso,
  };
  if (concluido) {
    return {
      trabalhos: trabalhos.filter((_, i) => i !== idx),
      trabalhoAtualizado: null,
      concluido: true,
      trabalhoConcluido: atualizado,
    };
  }
  const lista = [...trabalhos];
  lista[idx] = atualizado;
  return {
    trabalhos: lista,
    trabalhoAtualizado: atualizado,
    concluido: false,
    trabalhoConcluido: null,
  };
}

/** Reinicia a plantação após o jogador concluir o trabalho completo de colheita. */
export function concluirPlantacaoPorTrabalho(
  plantacoes: readonly EstadoPlantacaoVila[],
  plantacaoId: string,
): EstadoPlantacaoVila[] {
  return plantacoes.map((p) => {
    if (p.id !== plantacaoId) return p;
    return {
      ...p,
      estagio: 0,
      horasNoEstagio: 0,
      celulasColhidas: [],
      cultura: p.proximaCultura ?? p.cultura,
      proximaCultura: null,
    };
  });
}

/** Remove trabalhos cuja plantação não está mais madura (ex.: agricultores colheram após dormir). */
export function limparTrabalhosPlantacoesInvalidas(
  trabalhos: readonly EstadoTrabalhoFazendeiro[],
  progressoVilas: EstadoProgressoVilas,
): { trabalhos: EstadoTrabalhoFazendeiro[]; removidos: EstadoTrabalhoFazendeiro[] } {
  if (trabalhos.length === 0) return { trabalhos: trabalhos as EstadoTrabalhoFazendeiro[], removidos: [] };
  const mantidos: EstadoTrabalhoFazendeiro[] = [];
  const removidos: EstadoTrabalhoFazendeiro[] = [];
  for (const t of trabalhos) {
    const v = progressoVilas[t.vilaId];
    const p = v?.plantacoes.find((pl) => pl.id === t.plantacaoId);
    if (!p || p.estagio !== 2 || p.cultura !== t.cultura) {
      removidos.push(t);
    } else {
      mantidos.push(t);
    }
  }
  if (removidos.length === 0) {
    return { trabalhos: trabalhos as EstadoTrabalhoFazendeiro[], removidos: [] };
  }
  return { trabalhos: mantidos, removidos };
}

export function sanitizarTrabalhosFazendeiro(raw: unknown): EstadoTrabalhoFazendeiro[] {
  if (!Array.isArray(raw)) return [];
  const out: EstadoTrabalhoFazendeiro[] = [];
  for (const it of raw) {
    if (!it || typeof it !== 'object') continue;
    const o = it as Record<string, unknown>;
    if (
      typeof o.vilaId !== 'string' ||
      typeof o.plantacaoId !== 'string' ||
      typeof o.cultura !== 'string' ||
      !(o.cultura in CATALOGO_ITENS)
    ) {
      continue;
    }
    const cultura = o.cultura as TipoItemId;
    const rec = obterRecompensaTrabalhoFazendeiro(cultura);
    const alvo =
      typeof o.alvo === 'number' && Number.isFinite(o.alvo) && o.alvo >= 1
        ? Math.min(TOTAL_CELULAS_HORTA, Math.floor(o.alvo))
        : TOTAL_CELULAS_HORTA;
    const progresso =
      typeof o.progresso === 'number' && Number.isFinite(o.progresso) && o.progresso >= 0
        ? Math.min(alvo, Math.floor(o.progresso))
        : 0;
    out.push({
      vilaId: o.vilaId,
      nomeVila: typeof o.nomeVila === 'string' ? o.nomeVila : 'Vila Principal',
      plantacaoId: o.plantacaoId,
      cultura,
      alvo,
      progresso,
      recompensaMoedas: rec.moedas,
      recompensaQtdItem: rec.qtdItem,
      raridade: rec.raridade,
    });
    if (out.length >= MAX_MISSOES_ATIVAS) break;
  }
  return out;
}

export type CategoriaMissaoHud = 'vila' | 'fazendeiro' | 'evento';

export interface ItemMissaoHud {
  id: string;
  categoria: CategoriaMissaoHud;
  etiqueta: string;
  titulo: string;
  progressoTexto: string;
  pronta?: boolean;
}

export interface ParamsListaMissoesHud {
  progressoVilas: EstadoProgressoVilas;
  missoesEventoFallback?: EstadoMissoesEvento | null;
  trabalhosFazendeiro: readonly EstadoTrabalhoFazendeiro[];
  ataqueVila?: EstadoAtaqueVila | null;
  eventoNoturno?: EstadoEventosNoturnos | null;
  eventoDiurno?: EstadoEventosDiurnos | null;
  inventario?: EstadoInventario;
  obterEstacoesVila?: (vilaId: string) => ReadonlySet<TipoItemId> | undefined;
}

function obterResumoEventoAtivo(
  ataqueVila?: EstadoAtaqueVila | null,
  eventoNoturno?: EstadoEventosNoturnos | null,
  eventoDiurno?: EstadoEventosDiurnos | null,
): ItemMissaoHud | null {
  if (ataqueVila?.ataqueAtivo) {
    const rest = Math.max(0, ataqueVila.totalInimigos - ataqueVila.derrotados);
    return {
      id: `evento-ataque-d${ataqueVila.ultimoDiaAtaque}`,
      categoria: 'evento',
      etiqueta: 'Evento · Invasão',
      titulo: `Ataque à vila (${ataqueVila.direcaoTexto})`,
      progressoTexto:
        ataqueVila.totalInimigos > 0
          ? `${ataqueVila.derrotados}/${ataqueVila.totalInimigos} inimigos (${rest} rest.)`
          : 'Defenda a vila!',
    };
  }
  if (eventoNoturno && eventoNoturno.evento !== 'nenhum') {
    if (eventoNoturno.evento === 'lua_sangrenta') {
      return {
        id: 'evento-lua-sangrenta',
        categoria: 'evento',
        etiqueta: 'Evento · Noite',
        titulo: 'Lua Sangrenta',
        progressoTexto: 'Sobreviva até o amanhecer',
      };
    }
    if (eventoNoturno.evento === 'sinal_ceu' && !eventoNoturno.anjoReclamado) {
      return {
        id: 'evento-sinal-ceu',
        categoria: 'evento',
        etiqueta: 'Evento · Noite',
        titulo: 'Sinal no Céu',
        progressoTexto: 'Procure o anjo sob o feixe de luz',
      };
    }
    if (eventoNoturno.evento === 'sacrificio' && !eventoNoturno.sacrificioEncerrado) {
      return {
        id: 'evento-sacrificio',
        categoria: 'evento',
        etiqueta: 'Evento · Noite',
        titulo: 'Ritual de Sacrifício',
        progressoTexto: 'Impeça a bruxa na vila',
      };
    }
  }
  if (eventoDiurno && eventoDiurno.evento !== 'nenhum') {
    if (
      eventoDiurno.evento === 'mercador_amaldicoado' &&
      ((eventoDiurno.mercadorAtivo && !eventoDiurno.mercadorEncerrado) ||
        (eventoDiurno.maldicaoAtiva && !eventoDiurno.cacadorEncerrado))
    ) {
      return {
        id: 'evento-mercador',
        categoria: 'evento',
        etiqueta: 'Evento',
        titulo: eventoDiurno.maldicaoAtiva ? 'Caçador Amaldiçoado' : 'Mercador Amaldiçoado',
        progressoTexto: eventoDiurno.maldicaoAtiva
          ? 'Derrote o caçador amaldiçoado'
          : 'Visite o mercador na vila',
      };
    }
    if (eventoDiurno.evento === 'lobisomem_disfarcado' && !eventoDiurno.lobisomemEncerrado) {
      return {
        id: 'evento-lobisomem',
        categoria: 'evento',
        etiqueta: 'Evento',
        titulo: 'Lobisomem Disfarçado',
        progressoTexto: eventoDiurno.lobisomemTransformado
          ? 'Derrote o lobisomem na vila'
          : 'Descubra a ameaça na vila',
      };
    }
  }
  return null;
}

/**
 * Monta a lista empilhada de missões ativas (até 4 simultâneas) para o canto esquerdo da tela:
 * missões de vila, trabalhos de fazendeiro e evento ativo.
 */
export function montarListaMissoesAtivasHud(
  params: ParamsListaMissoesHud,
): ItemMissaoHud[] {
  const itens: ItemMissaoHud[] = [];
  const vilasVistas = new Set<string>();

  const adicionarMissaoVila = (
    vilaId: string,
    nomeVila: string,
    estado: EstadoMissoesEvento,
  ) => {
    if (vilasVistas.has(vilaId)) return;
    if (!estado.missao) return;
    if (estado.status !== 'ativa' && estado.status !== 'pronta_entrega') return;
    vilasVistas.add(vilaId);
    const estacoes = params.obterEstacoesVila?.(vilaId);
    const pronta = missaoProntaParaEntrega(estado, params.inventario, estacoes);
    const m = estado.missao;
    let progressoTexto = m.pedidoResumo;
    if (pronta) {
      progressoTexto = 'Volte ao aldeão para receber';
    } else if (
      (m.tipo === 'trazer_carne' || m.tipo === 'coletar_argila_rio') &&
      m.itemAlvo &&
      params.inventario
    ) {
      const atual = Math.min(m.alvo, contarItemNaMochila(params.inventario, m.itemAlvo));
      progressoTexto = `${atual}/${m.alvo} un.`;
    } else if (m.alvo > 1 && m.tipo !== 'tutorial_vila') {
      const suf = m.tipo === 'vender_loja' ? ' un.' : '';
      progressoTexto = `${m.progresso}/${m.alvo}${suf}`;
    } else {
      const resumo = formatarResumoHudMissao(estado, params.inventario, estacoes);
      if (resumo) progressoTexto = resumo.replace(/^Missão:\s*/i, '');
    }
    itens.push({
      id: `vila-${vilaId}-${m.id}`,
      categoria: 'vila',
      etiqueta: `Missão · ${nomeVila}`,
      titulo: m.titulo,
      progressoTexto,
      pronta,
    });
  };

  for (const [vilaId, pv] of Object.entries(params.progressoVilas)) {
    adicionarMissaoVila(vilaId, pv.nomeVila, pv.missao);
  }
  if (!vilasVistas.has('principal') && params.missoesEventoFallback) {
    adicionarMissaoVila('principal', 'Vila Principal', params.missoesEventoFallback);
  }

  for (const t of params.trabalhosFazendeiro) {
    const nomeItem = CATALOGO_ITENS[t.cultura]?.nome ?? t.cultura;
    itens.push({
      id: `fazendeiro-${t.vilaId}-${t.plantacaoId}`,
      categoria: 'fazendeiro',
      etiqueta: `Fazendeiro · ${t.nomeVila}`,
      titulo: `Colher ${nomeItem}`,
      progressoTexto: `${t.progresso}/${t.alvo} un. · +${t.recompensaQtdItem}× / ${t.recompensaMoedas}m`,
    });
  }

  const evento = obterResumoEventoAtivo(
    params.ataqueVila,
    params.eventoNoturno,
    params.eventoDiurno,
  );
  if (evento) {
    itens.push(evento);
  }

  return itens.slice(0, MAX_MISSOES_ATIVAS);
}

/** Conta quantas missões ativas (vila + fazendeiro + evento) o jogador possui atualmente. */
export function contarMissoesAtivasTotal(params: ParamsListaMissoesHud): number {
  return montarListaMissoesAtivasHud(params).length;
}
