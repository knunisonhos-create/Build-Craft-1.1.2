/**
 * Lógica pura dos eventos diurnos.
 *
 * Base comum:
 * - Cada evento diurno tem 10% de chance por dia, no máximo 1 por dia, a partir do Dia 2.
 * - Acontece na vila onde o jogador estiver durante a janela de início.
 * - Estado persistível no save, compatível com saves antigos e protegido contra recompensa duplicada.
 *
 * Evento 1: "O Mercador Amaldiçoado"
 * - Chega à vila entre 08:00 e 12:00 e permanece até as 17:00.
 * - Oferece 3 itens raros sorteados, 1 unidade de cada, por 40% do preço normal da loja.
 * - Antes da primeira compra, exibe aviso misterioso.
 * - Se o jogador comprar ao menos 1 item, às 21:00 da mesma noite surge 1 Caçador Amaldiçoado
 *   (esqueleto 1,5× maior, 3× vida, 1,5× dano) que persegue o jogador sem desistir (inclusive na vila).
 * - Dormir não pula a caçada: o jogador acorda às 21:00 quando o caçador chega.
 * - Derrotar o caçador concede uma única vez 150 XP (concederXpHabilidades) e mantém os itens.
 * - Morrer ou deixar o caçador sobreviver até as 06:00 remove do jogador os itens comprados que
 *   ainda estiverem com ele e encerra o evento.
 */

import {
  CATALOGO_ITENS,
  type EstadoInventario,
  type TipoItemId,
} from './inventarioLogica';
import {
  RECEITAS_BANCADA_CULINARIA,
  RECEITAS_FORJA_FERRO,
  RECEITAS_MESA_ENCANTAMENTO,
  type ReceitaForja,
} from './recursosForjasLogica';
import {
  calcularPrecoLojaPorReceita,
  calcularPrecoLojaRecurso,
} from './lojaVilaEconomia';
import {
  calcularIndiceNoite,
} from './eventosNoturnosLogica';

export const CHANCE_MERCADOR_AMALDICOADO = 0.10;
export const CHANCE_LOBISOMEM_DISFARCADO = 0.10;
export const DIA_MINIMO_EVENTOS_DIURNOS = 2;

export const HORA_INICIO_FORASTEIRO = 8;
export const HORA_FIM_JANELA_CHEGADA_FORASTEIRO = 11;
export const HORA_TRANSFORMACAO_LOBISOMEM = 18.5; // 18:30
export const HORA_FIM_LOBISOMEM = 6;
export const PISTAS_PARA_EXPULSAR = 2;
export const MAX_MORTES_LOBISOMEM_VILA = 2;
export const XP_EXPULSAO_JOGADOR = 120;
export const XP_EXPULSAO_VILA = 120;
export const XP_MORTE_LOBISOMEM_JOGADOR = 150;
export const XP_MORTE_LOBISOMEM_VILA = 80;

export type PistaLobisomemId = 'garras' | 'pelos' | 'morador';

export const HORA_INICIO_MERCADOR = 8;
export const HORA_FIM_JANELA_CHEGADA_MERCADOR = 12;
export const HORA_PARTIDA_MERCADOR = 17;
export const HORA_CHEGADA_CACADOR = 21;
export const HORA_FIM_CACADOR = 6;

export const QTD_OFERTAS_MERCADOR_AMALDICOADO = 3;
export const DESCONTO_PRECO_MERCADOR_AMALDICOADO = 0.4;
export const XP_RECOMPENSA_CACADOR_AMALDICOADO = 150;

export const ESCALA_BASE_ESQUELETO = 0.98;
export const VIDA_BASE_ESQUELETO = 30;
export const DANO_BASE_ESQUELETO = 4;

export const ESCALA_CACADOR_AMALDICOADO = Math.round(ESCALA_BASE_ESQUELETO * 1.5 * 100) / 100;
export const VIDA_CACADOR_AMALDICOADO = Math.round(VIDA_BASE_ESQUELETO * 3);
export const DANO_CACADOR_AMALDICOADO = Math.round(DANO_BASE_ESQUELETO * 1.5);

export const AVISO_MERCADOR_AMALDICOADO =
  'Meus preços são baixos, mas alguém sempre vem cobrar à noite.';

export const POOL_ITENS_RAROS_MERCADOR: ReadonlyArray<TipoItemId> = [
  'pocao_forca',
  'pocao_invisibilidade',
  'pocao_pele_pedra',
  'anel_ouro',
  'armadura_prata',
  'cajado_cristal',
];

export type TipoEventoDiurno = 'nenhum' | 'mercador_amaldicoado' | 'lobisomem_disfarcado';

export interface OfertaMercadorAmaldicoado {
  id: string;
  itemId: TipoItemId;
  precoNormal: number;
  precoMoedas: number;
  comprado: boolean;
}

export interface EstadoEventosDiurnos {
  /** Dia inteiro já sorteado (0 = nenhum). */
  diaSorteado: number;
  evento: TipoEventoDiurno;
  /** Vila onde o mercador apareceu neste dia. */
  mercadorVilaId: string;
  /** Indica se o mercador já foi instanciado na vila hoje. */
  mercadorAtivo: boolean;
  /** Indica se o mercador já foi embora (17:00) ou encerrado. */
  mercadorEncerrado: boolean;
  /** As 3 ofertas sorteadas (1 unidade de cada, 40% do preço normal). */
  ofertas: OfertaMercadorAmaldicoado[];
  /** Itens efetivamente comprados pelo jogador (para cobrança na morte/amanhecer). */
  itensComprados: TipoItemId[];
  /** Indica se ao menos 1 compra já ocorreu (ativa a maldição). */
  maldicaoAtiva: boolean;
  /** Índice da noite (calcularIndiceNoite) em que o Caçador deve surgir às 21:00. */
  noiteMaldicao: number;
  /** Indica se o Caçador Amaldiçoado já surgiu nesta maldição (no máximo 1). */
  cacadorSpawnado: boolean;
  /** Indica se o Caçador Amaldiçoado já foi derrotado ou encerrou a caçada. */
  cacadorEncerrado: boolean;
  /** Garante recompensa única de 150 XP mesmo após recarregar o save. */
  cacadorRecompensaConcedida: boolean;
  /** Vila onde o Forasteiro (Lobisomem Disfarçado) apareceu. */
  lobisomemVilaId: string;
  /** Indica se o forasteiro humano está presente na vila. */
  forasteiroAtivo: boolean;
  /** Indica se o jogador já falou / escolheu investigar. */
  investigacaoIniciada: boolean;
  /** Pistas descobertas ('garras' | 'pelos' | 'morador'). */
  pistasLobisomem: PistaLobisomemId[];
  /** Indica se o forasteiro já se transformou em lobisomem_bipe às 18:30. */
  lobisomemTransformado: boolean;
  /** Índice da noite em que o ataque do lobisomem acontece. */
  noiteLobisomem: number;
  /** Quantidade de moradores mortos pelo lobisomem neste evento (máx. 2). */
  mortesMoradoresLobisomem: number;
  /** Indica se o evento do lobisomem já foi encerrado (expulso, derrotado ou amanheceu). */
  lobisomemEncerrado: boolean;
  /** Impede recompensa duplicada (expulsão ou morte do lobisomem), inclusive após recarregar save. */
  lobisomemRecompensaConcedida: boolean;
}

export function criarEstadoEventosDiurnosInicial(): EstadoEventosDiurnos {
  return {
    diaSorteado: 0,
    evento: 'nenhum',
    mercadorVilaId: '',
    mercadorAtivo: false,
    mercadorEncerrado: false,
    ofertas: [],
    itensComprados: [],
    maldicaoAtiva: false,
    noiteMaldicao: 0,
    cacadorSpawnado: false,
    cacadorEncerrado: false,
    cacadorRecompensaConcedida: false,
    lobisomemVilaId: '',
    forasteiroAtivo: false,
    investigacaoIniciada: false,
    pistasLobisomem: [],
    lobisomemTransformado: false,
    noiteLobisomem: 0,
    mortesMoradoresLobisomem: 0,
    lobisomemEncerrado: false,
    lobisomemRecompensaConcedida: false,
  };
}

/** Sorteia o evento diurno. Disponível apenas a partir do Dia 2, máx. 1 evento por dia, 10% por evento. */
export function sortearEventoDia(
  dia: number,
  rng: () => number = Math.random,
): TipoEventoDiurno {
  if (!Number.isFinite(dia) || Math.floor(dia) < DIA_MINIMO_EVENTOS_DIURNOS) {
    return 'nenhum';
  }
  const r = rng();
  const l1 = Math.round(CHANCE_MERCADOR_AMALDICOADO * 1e6) / 1e6;
  const l2 = Math.round((CHANCE_MERCADOR_AMALDICOADO + CHANCE_LOBISOMEM_DISFARCADO) * 1e6) / 1e6;
  if (r < l1) return 'mercador_amaldicoado';
  if (r < l2) return 'lobisomem_disfarcado';
  return 'nenhum';
}

/** Janela de chegada do forasteiro na vila: 08:00 até 10:59. */
export function ehJanelaChegadaForasteiro(hora: number): boolean {
  const h = ((hora % 24) + 24) % 24;
  return h >= HORA_INICIO_FORASTEIRO && h < HORA_FIM_JANELA_CHEGADA_FORASTEIRO;
}

/** Janela em que o lobisomem transformado permanece atacando: 18:30 até 05:59. */
export function ehJanelaAtaqueLobisomem(hora: number): boolean {
  const h = ((hora % 24) + 24) % 24;
  return h >= HORA_TRANSFORMACAO_LOBISOMEM || h < HORA_FIM_LOBISOMEM;
}

/** Retorna verdadeiro quando o forasteiro ainda pode ser expulso (antes das 18:30). */
export function podeExpulsarForasteiro(
  estado: EstadoEventosDiurnos,
  hora: number,
): boolean {
  if (
    !estado.forasteiroAtivo ||
    estado.lobisomemTransformado ||
    estado.lobisomemEncerrado
  ) {
    return false;
  }
  if (estado.pistasLobisomem.length < PISTAS_PARA_EXPULSAR) return false;
  const h = ((hora % 24) + 24) % 24;
  return h >= HORA_FIM_LOBISOMEM && h < HORA_TRANSFORMACAO_LOBISOMEM;
}

/** Registra uma pista única encontrada (garras, pelos ou morador). */
export function registrarPistaLobisomem(
  estado: EstadoEventosDiurnos,
  pista: PistaLobisomemId,
): { nova: boolean; total: number; liberouExpulsao: boolean; estado: EstadoEventosDiurnos } {
  if (estado.pistasLobisomem.includes(pista)) {
    return {
      nova: false,
      total: estado.pistasLobisomem.length,
      liberouExpulsao: estado.pistasLobisomem.length >= PISTAS_PARA_EXPULSAR,
      estado,
    };
  }
  const pistas = [...estado.pistasLobisomem, pista];
  return {
    nova: true,
    total: pistas.length,
    liberouExpulsao: pistas.length >= PISTAS_PARA_EXPULSAR,
    estado: {
      ...estado,
      investigacaoIniciada: true,
      pistasLobisomem: pistas,
    },
  };
}

/** Verifica se chegou a hora de transformar o forasteiro em lobisomem_bipe (18:30). */
export function deveTransformarLobisomem(
  estado: EstadoEventosDiurnos,
  dia: number,
  hora: number,
): boolean {
  if (!estado.forasteiroAtivo || estado.lobisomemTransformado || estado.lobisomemEncerrado) {
    return false;
  }
  if (!ehJanelaAtaqueLobisomem(hora)) return false;
  const indiceAtual = calcularIndiceNoite(dia, hora);
  return estado.noiteLobisomem === 0 || indiceAtual === estado.noiteLobisomem;
}

/**
 * Concede uma única vez a recompensa de expulsão (120 XP jogador + 120 XP vila).
 */
export function reclamarRecompensaExpulsaoLobisomem(
  estado: EstadoEventosDiurnos,
): { concedida: boolean; xpJogador: number; xpVila: number; estado: EstadoEventosDiurnos } {
  if (estado.lobisomemRecompensaConcedida) {
    return {
      concedida: false,
      xpJogador: 0,
      xpVila: 0,
      estado: {
        ...estado,
        forasteiroAtivo: false,
        lobisomemEncerrado: true,
      },
    };
  }
  return {
    concedida: true,
    xpJogador: XP_EXPULSAO_JOGADOR,
    xpVila: XP_EXPULSAO_VILA,
    estado: {
      ...estado,
      forasteiroAtivo: false,
      lobisomemEncerrado: true,
      lobisomemRecompensaConcedida: true,
    },
  };
}

/**
 * Concede uma única vez a recompensa de derrota do lobisomem (150 XP jogador + 80 XP vila).
 */
export function reclamarRecompensaMorteLobisomem(
  estado: EstadoEventosDiurnos,
): { concedida: boolean; xpJogador: number; xpVila: number; estado: EstadoEventosDiurnos } {
  if (estado.lobisomemRecompensaConcedida) {
    return {
      concedida: false,
      xpJogador: 0,
      xpVila: 0,
      estado: {
        ...estado,
        forasteiroAtivo: false,
        lobisomemTransformado: false,
        lobisomemEncerrado: true,
      },
    };
  }
  return {
    concedida: true,
    xpJogador: XP_MORTE_LOBISOMEM_JOGADOR,
    xpVila: XP_MORTE_LOBISOMEM_VILA,
    estado: {
      ...estado,
      forasteiroAtivo: false,
      lobisomemTransformado: false,
      lobisomemEncerrado: true,
      lobisomemRecompensaConcedida: true,
    },
  };
}

/**
 * Verifica se dormir com o forasteiro/lobisomem ativo na vila deve acordar o jogador com o ataque (18:30).
 */
export function verificarInterrupcaoSonoPorLobisomem(
  estado: EstadoEventosDiurnos,
  dia: number,
  horaInicio: number,
  novaHora: number,
): { interromper: boolean; horaDespertar: number; horasDormidas: number; ataqueJaAtivo: boolean } {
  const hIni = ((horaInicio % 24) + 24) % 24;
  const hAlvo = ((novaHora % 24) + 24) % 24;
  const horasOrig = ((hAlvo - hIni) % 24 + 24) % 24 || 8;

  if (estado.lobisomemEncerrado) {
    return { interromper: false, horaDespertar: hAlvo, horasDormidas: horasOrig, ataqueJaAtivo: false };
  }
  if (estado.lobisomemTransformado) {
    return { interromper: true, horaDespertar: hIni, horasDormidas: 0, ataqueJaAtivo: true };
  }
  if (!estado.forasteiroAtivo) {
    return { interromper: false, horaDespertar: hAlvo, horasDormidas: horasOrig, ataqueJaAtivo: false };
  }

  const indiceAtual = calcularIndiceNoite(dia, hIni);
  if (estado.noiteLobisomem !== 0 && indiceAtual !== estado.noiteLobisomem) {
    return { interromper: false, horaDespertar: hAlvo, horasDormidas: horasOrig, ataqueJaAtivo: false };
  }

  if (hIni >= HORA_FIM_LOBISOMEM && hIni < HORA_TRANSFORMACAO_LOBISOMEM) {
    const ateTransformacao = HORA_TRANSFORMACAO_LOBISOMEM - hIni;
    if (horasOrig >= ateTransformacao) {
      return {
        interromper: true,
        horaDespertar: HORA_TRANSFORMACAO_LOBISOMEM,
        horasDormidas: ateTransformacao,
        ataqueJaAtivo: false,
      };
    }
  } else if (ehJanelaAtaqueLobisomem(hIni)) {
    return { interromper: true, horaDespertar: hIni, horasDormidas: 0, ataqueJaAtivo: false };
  }

  return { interromper: false, horaDespertar: hAlvo, horasDormidas: horasOrig, ataqueJaAtivo: false };
}

/** Janela de chegada do mercador na vila: 08:00 até 11:59. */
export function ehJanelaChegadaMercador(hora: number): boolean {
  const h = ((hora % 24) + 24) % 24;
  return h >= HORA_INICIO_MERCADOR && h < HORA_FIM_JANELA_CHEGADA_MERCADOR;
}

/** Janela em que o mercador pode permanecer aberto na vila: 08:00 até 16:59. */
export function ehHorarioMercadorPresente(hora: number): boolean {
  const h = ((hora % 24) + 24) % 24;
  return h >= HORA_INICIO_MERCADOR && h < HORA_PARTIDA_MERCADOR;
}

/** Após 17:00 (ou antes das 08:00) o mercador vai embora. */
export function devePartirMercador(hora: number): boolean {
  return !ehHorarioMercadorPresente(hora);
}

/** Janela em que o Caçador Amaldiçoado pode caçar: 21:00 até 05:59. */
export function ehJanelaCacadorAmaldicoado(hora: number): boolean {
  const h = ((hora % 24) + 24) % 24;
  return h >= HORA_CHEGADA_CACADOR || h < HORA_FIM_CACADOR;
}

/** Verifica se chegou a hora de spawnar o único Caçador Amaldiçoado para a maldição ativa. */
export function deveSpawnarCacadorAmaldicoado(
  estado: EstadoEventosDiurnos,
  dia: number,
  hora: number,
): boolean {
  if (!estado.maldicaoAtiva || estado.cacadorSpawnado || estado.cacadorEncerrado) {
    return false;
  }
  if (!ehJanelaCacadorAmaldicoado(hora)) return false;
  const indiceNoiteAtual = calcularIndiceNoite(dia, hora);
  return indiceNoiteAtual === estado.noiteMaldicao;
}

/**
 * Calcula se dormir a partir de (dia, horaInicio) rumo a (novaHora) deve ser interrompido
 * às 21:00 para o jogador acordar quando o Caçador Amaldiçoado chegar.
 */
export function verificarInterrupcaoSonoPorCacador(
  estado: EstadoEventosDiurnos,
  dia: number,
  horaInicio: number,
  novaHora: number,
): { interromper: boolean; horaDespertar: number; horasDormidas: number; cacadorJaAtivo: boolean } {
  const hIni = ((horaInicio % 24) + 24) % 24;
  const hAlvo = ((novaHora % 24) + 24) % 24;
  const horasOrig = ((hAlvo - hIni) % 24 + 24) % 24 || 8;

  if (!estado.maldicaoAtiva || estado.cacadorEncerrado) {
    return {
      interromper: false,
      horaDespertar: hAlvo,
      horasDormidas: horasOrig,
      cacadorJaAtivo: false,
    };
  }

  const indiceNoiteAtual = calcularIndiceNoite(dia, hIni);
  if (estado.cacadorSpawnado) {
    return {
      interromper: true,
      horaDespertar: hIni,
      horasDormidas: 0,
      cacadorJaAtivo: true,
    };
  }

  // Se é o mesmo dia da maldição e está antes das 21:00, e o sono alcança/ultrapassa as 21:00:
  if (indiceNoiteAtual === estado.noiteMaldicao && hIni >= 6 && hIni < HORA_CHEGADA_CACADOR) {
    const ate21 = HORA_CHEGADA_CACADOR - hIni;
    if (horasOrig >= ate21) {
      return {
        interromper: true,
        horaDespertar: HORA_CHEGADA_CACADOR,
        horasDormidas: ate21,
        cacadorJaAtivo: false,
      };
    }
  }

  // Se já passou das 21:00 da noite da maldição (pendente de spawn imediato):
  if (indiceNoiteAtual === estado.noiteMaldicao && ehJanelaCacadorAmaldicoado(hIni)) {
    return {
      interromper: true,
      horaDespertar: hIni,
      horasDormidas: 0,
      cacadorJaAtivo: false,
    };
  }

  return {
    interromper: false,
    horaDespertar: hAlvo,
    horasDormidas: horasOrig,
    cacadorJaAtivo: false,
  };
}

function encontrarReceitaItemRaro(itemId: TipoItemId): ReceitaForja | null {
  return (
    RECEITAS_BANCADA_CULINARIA.find((r) => r.resultadoId === itemId) ??
    RECEITAS_FORJA_FERRO.find((r) => r.resultadoId === itemId) ??
    RECEITAS_MESA_ENCANTAMENTO.find((r) => r.resultadoId === itemId) ??
    null
  );
}

/** Calcula o preço normal da loja (sem alterar nenhuma tabela da loja normal). */
export function obterPrecoNormalItemRaro(itemId: TipoItemId): number {
  const rec = encontrarReceitaItemRaro(itemId);
  if (rec) return calcularPrecoLojaPorReceita(rec).precoMoedas;
  return calcularPrecoLojaRecurso(itemId).precoMoedas;
}

/** Calcula 40% do preço normal, mínimo 1 moeda. */
export function calcularPrecoMercadorAmaldicoado(precoNormal: number): number {
  if (!Number.isFinite(precoNormal) || precoNormal <= 0) return 1;
  return Math.max(1, Math.round(precoNormal * DESCONTO_PRECO_MERCADOR_AMALDICOADO));
}

/** Sorteia 3 itens raros distintos (1 unidade de cada) por 40% do preço normal. */
export function sortearOfertasMercadorAmaldicoado(
  rng: () => number = Math.random,
): OfertaMercadorAmaldicoado[] {
  const pool = [...POOL_ITENS_RAROS_MERCADOR];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  const selecionados = pool.slice(0, QTD_OFERTAS_MERCADOR_AMALDICOADO);
  return selecionados.map((itemId, idx) => {
    const precoNormal = obterPrecoNormalItemRaro(itemId);
    const precoMoedas = calcularPrecoMercadorAmaldicoado(precoNormal);
    return {
      id: `mercador_amaldicoado_${idx}_${itemId}`,
      itemId,
      precoNormal,
      precoMoedas,
      comprado: false,
    };
  });
}

/** Registra a compra de uma oferta do mercador e ativa a maldição para as 21:00 da mesma noite. */
export function registrarCompraMercadorAmaldicoado(
  estado: EstadoEventosDiurnos,
  ofertaId: string,
  dia: number,
  hora: number,
): { ok: boolean; estado: EstadoEventosDiurnos; itemId?: TipoItemId } {
  const idx = estado.ofertas.findIndex((o) => o.id === ofertaId);
  if (idx < 0) return { ok: false, estado };
  const oferta = estado.ofertas[idx];
  if (oferta.comprado) return { ok: false, estado };

  const novasOfertas = estado.ofertas.map((o, i) =>
    i === idx ? { ...o, comprado: true } : o,
  );
  const novosComprados = [...estado.itensComprados, oferta.itemId];
  const noiteMaldicao = estado.maldicaoAtiva
    ? estado.noiteMaldicao
    : calcularIndiceNoite(dia, Math.max(hora, 6));

  return {
    ok: true,
    itemId: oferta.itemId,
    estado: {
      ...estado,
      ofertas: novasOfertas,
      itensComprados: novosComprados,
      maldicaoAtiva: true,
      noiteMaldicao,
    },
  };
}

/** Concede uma única vez os 150 XP por derrotar o Caçador Amaldiçoado. */
export function reclamarRecompensaCacadorAmaldicoado(estado: EstadoEventosDiurnos): {
  concedida: boolean;
  xpJogador: number;
  estado: EstadoEventosDiurnos;
} {
  if (estado.cacadorRecompensaConcedida) {
    return {
      concedida: false,
      xpJogador: 0,
      estado: {
        ...estado,
        cacadorEncerrado: true,
        maldicaoAtiva: false,
      },
    };
  }
  return {
    concedida: true,
    xpJogador: XP_RECOMPENSA_CACADOR_AMALDICOADO,
    estado: {
      ...estado,
      cacadorRecompensaConcedida: true,
      cacadorEncerrado: true,
      maldicaoAtiva: false,
    },
  };
}

/**
 * Remove do jogador (mochila, equipados, armasAB, consumiveisBarra e construcaoBarra)
 * até 1 unidade por ocorrência em `itensComprados` quando o jogador morre ou chega 06:00.
 */
export function confiscarItensCompradosMercador(
  inv: EstadoInventario,
  itensComprados: ReadonlyArray<TipoItemId>,
): { inv: EstadoInventario; confiscados: TipoItemId[] } {
  if (itensComprados.length === 0) return { inv, confiscados: [] };

  const mochila = inv.mochila.map((s) => (s ? { ...s } : null));
  const equipados = { ...inv.equipados };
  const durabilidadesEquip = { ...inv.durabilidadesEquip };
  const armasAB = [...inv.armasAB];
  const armasABDur = [...inv.armasABDur];
  const consumiveisBarra: EstadoInventario['consumiveisBarra'] = [...inv.consumiveisBarra];
  const consumiveisBarraQtd: [number, number, number, number] | undefined = inv.consumiveisBarraQtd
    ? [...inv.consumiveisBarraQtd]
    : undefined;
  const confiscados: TipoItemId[] = [];

  for (const itemId of itensComprados) {
    let removeu = false;

    // 1) Mochila
    for (let i = 0; i < mochila.length; i++) {
      const s = mochila[i];
      if (!s || s.itemId !== itemId) continue;
      if (s.quantidade > 1) {
        s.quantidade -= 1;
      } else {
        mochila[i] = null;
      }
      removeu = true;
      break;
    }

    // 2) Equipados (armadura, adorno, etc.)
    if (!removeu) {
      for (const chave of Object.keys(equipados) as Array<keyof typeof equipados>) {
        if (equipados[chave] === itemId) {
          equipados[chave] = null;
          durabilidadesEquip[chave] = null;
          removeu = true;
          break;
        }
      }
    }

    // 3) Armas/Cajados equipados (A..D)
    if (!removeu) {
      for (let i = 0; i < armasAB.length; i++) {
        if (armasAB[i] === itemId) {
          armasAB[i] = null;
          armasABDur[i] = null;
          removeu = true;
          break;
        }
      }
    }

    // 4) Barra de consumíveis (poções)
    if (!removeu) {
      for (let i = 0; i < consumiveisBarra.length; i++) {
        if (consumiveisBarra[i] === itemId) {
          if (consumiveisBarraQtd && consumiveisBarraQtd[i] > 1) {
            consumiveisBarraQtd[i] -= 1;
          } else {
            consumiveisBarra[i] = null;
            if (consumiveisBarraQtd) consumiveisBarraQtd[i] = 0;
          }
          removeu = true;
          break;
        }
      }
    }

    if (removeu) confiscados.push(itemId);
  }

  if (confiscados.length === 0) return { inv, confiscados };

  return {
    inv: {
      ...inv,
      mochila,
      equipados,
      durabilidadesEquip,
      armasAB,
      armasABDur,
      consumiveisBarra,
      ...(consumiveisBarraQtd ? { consumiveisBarraQtd } : {}),
    },
    confiscados,
  };
}

function ehItemIdValido(valor: unknown): valor is TipoItemId {
  return typeof valor === 'string' && valor in CATALOGO_ITENS;
}

export function sanitizarEstadoEventosDiurnos(raw: unknown): EstadoEventosDiurnos {
  if (!raw || typeof raw !== 'object') return criarEstadoEventosDiurnosInicial();
  const r = raw as Record<string, unknown>;
  const evento: TipoEventoDiurno =
    r.evento === 'mercador_amaldicoado' || r.evento === 'lobisomem_disfarcado'
      ? r.evento
      : 'nenhum';
  const numInt = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;

  const ofertas: OfertaMercadorAmaldicoado[] = [];
  if (Array.isArray(r.ofertas)) {
    for (const item of r.ofertas) {
      if (!item || typeof item !== 'object') continue;
      const o = item as Record<string, unknown>;
      if (!ehItemIdValido(o.itemId)) continue;
      const precoNormal =
        typeof o.precoNormal === 'number' && Number.isFinite(o.precoNormal) && o.precoNormal > 0
          ? Math.round(o.precoNormal)
          : obterPrecoNormalItemRaro(o.itemId);
      const precoMoedas =
        typeof o.precoMoedas === 'number' && Number.isFinite(o.precoMoedas) && o.precoMoedas > 0
          ? Math.round(o.precoMoedas)
          : calcularPrecoMercadorAmaldicoado(precoNormal);
      ofertas.push({
        id: typeof o.id === 'string' && o.id ? o.id : `mercador_amaldicoado_${ofertas.length}_${o.itemId}`,
        itemId: o.itemId,
        precoNormal,
        precoMoedas,
        comprado: Boolean(o.comprado),
      });
      if (ofertas.length >= QTD_OFERTAS_MERCADOR_AMALDICOADO) break;
    }
  }

  const itensComprados: TipoItemId[] = [];
  if (Array.isArray(r.itensComprados)) {
    for (const id of r.itensComprados) {
      if (ehItemIdValido(id)) itensComprados.push(id);
    }
  }

  const pistasLobisomem: PistaLobisomemId[] = [];
  if (Array.isArray(r.pistasLobisomem)) {
    for (const p of r.pistasLobisomem) {
      if ((p === 'garras' || p === 'pelos' || p === 'morador') && !pistasLobisomem.includes(p)) {
        pistasLobisomem.push(p);
      }
    }
  }

  return {
    diaSorteado: numInt(r.diaSorteado),
    evento,
    mercadorVilaId: typeof r.mercadorVilaId === 'string' ? r.mercadorVilaId : '',
    mercadorAtivo: Boolean(r.mercadorAtivo),
    mercadorEncerrado: Boolean(r.mercadorEncerrado),
    ofertas,
    itensComprados,
    maldicaoAtiva: Boolean(r.maldicaoAtiva),
    noiteMaldicao: numInt(r.noiteMaldicao),
    cacadorSpawnado: Boolean(r.cacadorSpawnado),
    cacadorEncerrado: Boolean(r.cacadorEncerrado),
    cacadorRecompensaConcedida: Boolean(r.cacadorRecompensaConcedida),
    lobisomemVilaId: typeof r.lobisomemVilaId === 'string' ? r.lobisomemVilaId : '',
    forasteiroAtivo: Boolean(r.forasteiroAtivo),
    investigacaoIniciada: Boolean(r.investigacaoIniciada),
    pistasLobisomem,
    lobisomemTransformado: Boolean(r.lobisomemTransformado),
    noiteLobisomem: numInt(r.noiteLobisomem),
    mortesMoradoresLobisomem: Math.min(MAX_MORTES_LOBISOMEM_VILA, numInt(r.mortesMoradoresLobisomem)),
    lobisomemEncerrado: Boolean(r.lobisomemEncerrado),
    lobisomemRecompensaConcedida: Boolean(r.lobisomemRecompensaConcedida),
  };
}
