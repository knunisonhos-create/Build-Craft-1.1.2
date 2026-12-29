/**
 * Lógica pura de progressão independente por vila (Níveis 1 a 8):
 * - Nível 1: Vila inicial (5 casas, 10 moradores incl. 1 guarda noturno).
 * - Nível 2: +1 casa, +1 fazenda (horta_1).
 * - Nível 3: +1 casa, +1 ajudante versátil (Pedra/Fibra/Madeira), +1 guarda diurno.
 * - Nível 4: +1 casa, libera Terra e Fazenda no ajudante versátil + 2 novos ajudantes automáticos:
 *            Caçador de Animais (3–7 carne/couro/peixe) e Coletor de Frutas (3–7 frutas/cogumelos/vegetais).
 * - Nível 5: +1 casa, +3 soldados (total: 2 guardas de dia e 3 guardas de noite).
 * - Nível 6: +1 casa, +1 ajudante Minerador (coleta cobre/ferro/prata/ouro até 100 blocos).
 * - Nível 7: +1 casa, +1 ajudante Construtor de Tijolos (requer forno construído pelo jogador na vila;
 *            trabalha nos fornos pela manhã entregando tijolos e vai ao rio com a pá à tarde).
 * - Nível 8: +1 casa e muralha de pedra simples de 4 tijolos de altura ao redor de toda a vila com portão.
 * - Morte de aldeão: vila perde XP e leva 2 dias para aparecer um NPC substituto.
 */

import type { ParametrosGeracao } from '../tipos';
import {
  ITENS_LEGUMES,
  adicionarItemNaMochila,
  CATALOGO_ITENS,
  type EstadoInventario,
  type TipoItemId,
} from './inventarioLogica';
import {
  avancarTempoMissoesEvento,
  criarEstadoMissoesInicial,
  sanitizarEstadoMissoesEvento,
  type ContextoLocaisEspeciaisMissao,
  type EstadoMissoesEvento,
} from './missoesEventoLogica';
import {
  avancarPlantacoes,
  criarPlantacoesIniciaisParaVila,
  garantirPlantacoesParaNivel,
  sanitizarPlantacoes,
  type EstadoPlantacaoVila,
} from './plantacaoVilaLogica';

export type TarefaAjudanteVila = 'pedra' | 'fibra_grama' | 'madeira' | 'terra_seca' | 'fazenda';

export type EspecialidadeAjudanteVila =
  | 'versatil'
  | 'cacador'
  | 'coletor_frutas'
  | 'minerador'
  | 'construtor_tijolos';

export type PeriodoRotinaAjudante = 'manha' | 'tarde' | 'noite';

export const NIVEL_MAXIMO_DESBLOQUEIO_VILA = 8;
export const XP_PERDA_MORTE_ALDEAO = 50;
export const DIAS_REPOSICAO_MORTE_ALDEAO = 2;

export const TAREFAS_AJUDANTE_NIVEL_3: readonly TarefaAjudanteVila[] = [
  'pedra',
  'fibra_grama',
  'madeira',
] as const;

export const TAREFAS_AJUDANTE_NIVEL_4: readonly TarefaAjudanteVila[] = [
  'pedra',
  'fibra_grama',
  'madeira',
  'terra_seca',
  'fazenda',
] as const;

export const NOMES_TAREFA_AJUDANTE: Record<TarefaAjudanteVila, string> = {
  pedra: 'Pedra',
  fibra_grama: 'Fibra',
  madeira: 'Madeira',
  terra_seca: 'Terra',
  fazenda: 'Fazenda',
};

export const NOMES_ESPECIALIDADE_AJUDANTE: Record<EspecialidadeAjudanteVila, string> = {
  versatil: 'Ajudante de Coleta',
  cacador: 'Caçador de Animais',
  coletor_frutas: 'Coletor de Frutas',
  minerador: 'Minerador',
  construtor_tijolos: 'Construtor de Tijolos',
};

export const DESCRICAO_ESPECIALIDADE_AJUDANTE: Record<EspecialidadeAjudanteVila, string> = {
  versatil: 'Coleta o recurso escolhido à tarde (até 100 blocos) e entrega pela manhã.',
  cacador:
    'Caça animais à tarde pela região e entrega toda manhã de 3 a 7 unidades de carne, couro ou peixe.',
  coletor_frutas:
    'Colhe frutas silvestres, cogumelos e vegetais naturais à tarde e entrega toda manhã de 3 a 7 unidades.',
  minerador:
    'Explora veios e rochas à tarde (até 100 blocos) coletando minérios de cobre, ferro, prata ou ouro.',
  construtor_tijolos:
    'Precisa de pelo menos 1 forno construído na vila. Quando houver forno, trabalha nele pela manhã entregando tijolos e pega argila no rio com a pá à tarde.',
};

export const ITENS_CACADOR: readonly TipoItemId[] = [
  'carne_crua',
  'carne_ave_crua',
  'couro',
  'peixe_cru',
] as const;

export const ITENS_COLETOR_FRUTAS: readonly TipoItemId[] = [
  'amora_roxa',
  'amora_vermelha',
  'cogumelo',
  'erva_medicinal',
  'cenoura',
  'batata',
  'tomate',
  'abobora',
] as const;

export const ITENS_MINERADOR: readonly TipoItemId[] = [
  'minerio_cobre',
  'minerio_ferro',
  'minerio_prata',
  'minerio_ouro',
] as const;

export const ITENS_CONSTRUTOR_TIJOLOS: readonly TipoItemId[] = [
  'tijolo_argila',
  'tijolo_barro',
  'bloco_pedra',
] as const;

export interface EstadoAjudanteVila {
  id: string;
  vilaId: string;
  /** 0 = Nv3 versátil; 1 = Nv4 caçador; 2 = Nv4 coletor; 3 = Nv6 minerador; 4 = Nv7 construtor de tijolos. */
  slotIdx: number;
  nome: string;
  especialidade: EspecialidadeAjudanteVila;
  tarefa: TarefaAjudanteVila | null;
  estoque: Partial<Record<TipoItemId, number>>;
  /** Último dia do jogo em que este ajudante acumulou a coleta da tarde. */
  coletouTardeNoDia: number;
}

export interface EstadoMorteAldeaoVila {
  npcChave: string;
  nomeNpc: string;
  diasRestantes: number;
}

export type RaridadeRegiaoRecurso = 'abundante' | 'comum' | 'incomum' | 'raro';

export interface EstadoProgressoVila {
  vilaId: string;
  nomeVila: string;
  nivel: number;
  xp: number;
  /** Quantas casas extras já foram construídas ao redor desta vila por subida de nível. */
  casasExtras: number;
  /** Bioma da vila (usado na tabela fixa de produção diária, sem simular coleta real). */
  biomaId?: string;
  missao: EstadoMissoesEvento;
  ajudantes: EstadoAjudanteVila[];
  plantacoes: EstadoPlantacaoVila[];
  /** NPCs mortos por monstros aguardando 2 dias de reposição. */
  mortosPendentesReposicao: EstadoMorteAldeaoVila[];
}

export type EstadoProgressoVilas = Record<string, EstadoProgressoVila>;

const NOMES_AJUDANTES_ESPECIALIDADE: Record<
  EspecialidadeAjudanteVila,
  { principal: string; outra: string }
> = {
  versatil: { principal: 'Jonas', outra: 'Bento' },
  cacador: { principal: 'Dante', outra: 'Caio' },
  coletor_frutas: { principal: 'Helena', outra: 'Clara' },
  minerador: { principal: 'Gael', outra: 'Bruno' },
  construtor_tijolos: { principal: 'Mateus', outra: 'Olavo' },
};

/** XP necessário para subir do nível atual para o próximo. */
export function xpParaProximoNivelVila(nivel: number): number {
  const n = Math.max(1, Math.floor(nivel));
  if (n === 1) return 100;
  if (n === 2) return 150;
  if (n === 3) return 200;
  return 200 + (n - 3) * 50;
}

/** XP concedido à vila ao concluir uma missão de evento (Nível 1: 60, Nível 2: 100, Nível 3: 180). */
export function xpRecompensaMissao(nivelMissao: 1 | 2 | 3): number {
  if (nivelMissao === 3) return 180;
  return nivelMissao === 2 ? 100 : 60;
}

/** Seed independente por vila para que cada vila sorteie seu próprio esquema de missões. */
export function seedMissaoParaVila(seedMundo: string, vilaId: string): string {
  return vilaId === 'principal' ? seedMundo : `${seedMundo}::vila:${vilaId}`;
}

export function obterPeriodoDiaAjudante(hora: number): PeriodoRotinaAjudante {
  const h = ((hora % 24) + 24) % 24;
  if (h >= 6 && h < 12) return 'manha';
  if (h >= 12 && h < 18.5) return 'tarde';
  return 'noite';
}

export const RAIO_MIN_EXPLORACAO_AJUDANTE = 18;
export const RAIO_MAX_EXPLORACAO_AJUDANTE = 100;

export type ModoRotinaAjudanteColeta =
  | 'noite'
  | 'parado_vila'
  | 'horta'
  | 'beira_rio'
  | 'explorar_100';

/**
 * Define o comportamento visual do Ajudante de Coleta ('versatil') por período do dia:
 * - Manhã (06:00–11:59): fica parado na vila.
 * - Tarde (12:00–18:29): trabalha na horta/beira-rio ou anda pelo cenário ao redor da vila até 100 tiles em raio.
 */
export function obterModoRotinaAjudanteColeta(
  hora: number,
  tarefa: TarefaAjudanteVila | null,
): ModoRotinaAjudanteColeta {
  const periodo = obterPeriodoDiaAjudante(hora);
  if (periodo === 'noite') return 'noite';
  if (periodo === 'manha') return 'parado_vila';
  if (tarefa === 'fazenda') return 'horta';
  if (tarefa === 'terra_seca') return 'beira_rio';
  return 'explorar_100';
}

/** Calcula um ponto de exploração ao redor da vila dentro do raio [18, 100] tiles. */
export function calcularPontoExploracaoAjudante(
  vilaCentroX: number,
  vilaCentroZ: number,
  anguloRad: number,
  fatorRaio01: number,
  raioMin = RAIO_MIN_EXPLORACAO_AJUDANTE,
  raioMax = RAIO_MAX_EXPLORACAO_AJUDANTE,
): { x: number; z: number; raio: number } {
  const t = Math.max(0, Math.min(1, Number.isFinite(fatorRaio01) ? fatorRaio01 : 0.5));
  const rMin = Math.max(0, Math.min(raioMin, raioMax));
  const rMax = Math.max(rMin, raioMax);
  const raio = rMin + t * (rMax - rMin);
  return {
    x: vilaCentroX + Math.cos(anguloRad) * raio,
    z: vilaCentroZ + Math.sin(anguloRad) * raio,
    raio,
  };
}

export function ajudantePrecisaEscolherTarefa(ajudante: EstadoAjudanteVila): boolean {
  return ajudante.especialidade === 'versatil';
}

/** Quantidade de guardas diurnos e noturnos ativos conforme o nível da vila. */
export function contarGuardasEsperadosPorNivel(nivel: number): {
  dia: number;
  noite: number;
  total: number;
} {
  if (nivel >= 5) return { dia: 2, noite: 3, total: 5 };
  if (nivel >= 3) return { dia: 1, noite: 1, total: 2 };
  return { dia: 0, noite: 1, total: 1 };
}

export function opcoesTarefaAjudante(nivelVila: number): readonly TarefaAjudanteVila[] {
  return nivelVila >= 4 ? TAREFAS_AJUDANTE_NIVEL_4 : TAREFAS_AJUDANTE_NIVEL_3;
}

export function tarefaLiberadaParaNivel(tarefa: TarefaAjudanteVila, nivelVila: number): boolean {
  if (tarefa === 'terra_seca' || tarefa === 'fazenda') {
    return nivelVila >= 4;
  }
  return nivelVila >= 3;
}

export function chaveNpcAjudante(vilaId: string, ajudanteId: string): string {
  return `${vilaId}:ajudante:${ajudanteId}`;
}

export function criarAjudanteVila(
  vilaId: string,
  slotIdx: number,
  especialidade: EspecialidadeAjudanteVila = 'versatil',
): EstadoAjudanteVila {
  const nomes = NOMES_AJUDANTES_ESPECIALIDADE[especialidade];
  const baseNome = vilaId === 'principal' ? nomes.principal : nomes.outra;
  const id =
    especialidade === 'versatil'
      ? `${vilaId}_ajud_${slotIdx}`
      : `${vilaId}_ajud_${especialidade}`;
  return {
    id,
    vilaId,
    slotIdx,
    nome: baseNome,
    especialidade,
    tarefa: null,
    estoque: {},
    coletouTardeNoDia: 0,
  };
}

interface RequisitoAjudanteNivel {
  nivelMin: number;
  slotIdx: number;
  especialidade: EspecialidadeAjudanteVila;
}

const REQUISITOS_AJUDANTES_POR_NIVEL: readonly RequisitoAjudanteNivel[] = [
  { nivelMin: 3, slotIdx: 0, especialidade: 'versatil' },
  { nivelMin: 4, slotIdx: 1, especialidade: 'cacador' },
  { nivelMin: 4, slotIdx: 2, especialidade: 'coletor_frutas' },
  { nivelMin: 6, slotIdx: 3, especialidade: 'minerador' },
  { nivelMin: 7, slotIdx: 4, especialidade: 'construtor_tijolos' },
] as const;

/**
 * Garante todos os ajudantes desbloqueados até o nível atual da vila:
 * - Nv 3: 1º ajudante versátil
 * - Nv 4: Caçador de Animais + Coletor de Frutas
 * - Nv 6: Minerador
 * - Nv 7: Construtor de Tijolos
 */
export function garantirAjudantesParaNivel(vila: EstadoProgressoVila): {
  vila: EstadoProgressoVila;
  novosAjudantes: EstadoAjudanteVila[];
} {
  const existentes = vila.ajudantes;
  const novos: EstadoAjudanteVila[] = [];
  for (const req of REQUISITOS_AJUDANTES_POR_NIVEL) {
    if (vila.nivel < req.nivelMin) continue;
    const jaExiste =
      req.especialidade === 'versatil'
        ? existentes.some((a) => a.especialidade === 'versatil' && a.slotIdx === req.slotIdx)
        : existentes.some((a) => a.especialidade === req.especialidade);
    if (!jaExiste) {
      novos.push(criarAjudanteVila(vila.vilaId, req.slotIdx, req.especialidade));
    }
  }
  if (novos.length === 0) {
    return { vila, novosAjudantes: [] };
  }
  return {
    vila: {
      ...vila,
      ajudantes: [...existentes, ...novos].sort((a, b) => a.slotIdx - b.slotIdx),
    },
    novosAjudantes: novos,
  };
}

export function criarProgressoVilaInicial(
  vilaId: string,
  nomeVila: string,
  seedMundo: string,
  vilaMundoX: number,
  vilaMundoZ: number,
  params?: ParametrosGeracao,
  missaoExistente?: EstadoMissoesEvento | null,
): EstadoProgressoVila {
  const seedVila = seedMissaoParaVila(seedMundo, vilaId);
  const missao =
    missaoExistente ??
    criarEstadoMissoesInicial(
      seedVila,
      vilaMundoX,
      vilaMundoZ,
      params,
      1,
      vilaId === 'principal',
    );
  return {
    vilaId,
    nomeVila,
    nivel: 1,
    xp: 0,
    casasExtras: 0,
    missao,
    ajudantes: [],
    plantacoes: criarPlantacoesIniciaisParaVila(vilaId, seedMundo, 1),
    mortosPendentesReposicao: [],
  };
}

export interface ResultadoXpVila {
  vila: EstadoProgressoVila;
  subiuNivel: boolean;
  niveisGanhos: number;
  novosAjudantes: EstadoAjudanteVila[];
}

/** Aplica XP à vila, trata múltiplos níveis, incrementa casas extras e desbloqueia ajudantes. */
export function concederXpVila(vila: EstadoProgressoVila, xpGanho: number): ResultadoXpVila {
  if (xpGanho <= 0) {
    return { vila, subiuNivel: false, niveisGanhos: 0, novosAjudantes: [] };
  }
  let nivel = vila.nivel;
  let xp = vila.xp + Math.round(xpGanho);
  let niveisGanhos = 0;
  while (xp >= xpParaProximoNivelVila(nivel)) {
    xp -= xpParaProximoNivelVila(nivel);
    nivel += 1;
    niveisGanhos += 1;
  }
  let proxima: EstadoProgressoVila = {
    ...vila,
    nivel,
    xp,
    casasExtras: vila.casasExtras + niveisGanhos,
    plantacoes: garantirPlantacoesParaNivel(vila.plantacoes, vila.vilaId, vila.vilaId, nivel),
  };
  const { vila: comAjudantes, novosAjudantes } = garantirAjudantesParaNivel(proxima);
  proxima = comAjudantes;
  return {
    vila: proxima,
    subiuNivel: niveisGanhos > 0,
    niveisGanhos,
    novosAjudantes,
  };
}

export interface ResultadoMorteAldeaoVila {
  vila: EstadoProgressoVila;
  xpPerdido: number;
  registrado: boolean;
}

/**
 * Registra a morte de um morador/ajudante/guarda causada por monstros:
 * - A vila perde XP (limitado a 0 no nível atual para não destruir casas/mureta já erguidas).
 * - Agenda a chegada do NPC substituto para daqui a 2 dias de jogo.
 */
export function registrarMorteAldeaoVila(
  vila: EstadoProgressoVila,
  npcChave: string,
  nomeNpc: string,
  perdaXp = XP_PERDA_MORTE_ALDEAO,
): ResultadoMorteAldeaoVila {
  const jaPendente = vila.mortosPendentesReposicao.some((m) => m.npcChave === npcChave);
  if (jaPendente) {
    return {
      vila,
      xpPerdido: 0,
      registrado: false,
    };
  }
  const xpPerdido = Math.min(vila.xp, Math.max(0, Math.round(perdaXp)));
  const novaLista: EstadoMorteAldeaoVila[] = [
    ...vila.mortosPendentesReposicao,
    { npcChave, nomeNpc, diasRestantes: DIAS_REPOSICAO_MORTE_ALDEAO },
  ];
  return {
    vila: {
      ...vila,
      xp: Math.max(0, vila.xp - xpPerdido),
      mortosPendentesReposicao: novaLista,
    },
    xpPerdido,
    registrado: true,
  };
}

export function definirTarefaAjudante(
  vila: EstadoProgressoVila,
  ajudanteId: string,
  tarefa: TarefaAjudanteVila,
): { vila: EstadoProgressoVila; ok: boolean; motivo?: string } {
  const idx = vila.ajudantes.findIndex((a) => a.id === ajudanteId);
  if (idx < 0) {
    return { vila, ok: false, motivo: 'Ajudante não encontrado.' };
  }
  if (!ajudantePrecisaEscolherTarefa(vila.ajudantes[idx])) {
    return {
      vila,
      ok: false,
      motivo: 'Este ajudante já possui função própria automática.',
    };
  }
  if (!tarefaLiberadaParaNivel(tarefa, vila.nivel)) {
    return {
      vila,
      ok: false,
      motivo: 'Esta opção libera no nível 4 da vila.',
    };
  }
  const novos = vila.ajudantes.slice();
  novos[idx] = { ...novos[idx], tarefa };
  return {
    vila: { ...vila, ajudantes: novos },
    ok: true,
  };
}

function hashDeterministico(txt: string): number {
  let h = 2166136261;
  for (let i = 0; i < txt.length; i++) {
    h ^= txt.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Tabela fixa de produção diária por bioma (simulação leve sem contar cada item no mapa).
 * Valores base antes do ajuste de bioma e raridade regional.
 */
export const BASE_PRODUCAO_DIARIA_AJUDANTE: Record<TarefaAjudanteVila, number> = {
  pedra: 6,
  fibra_grama: 8,
  madeira: 6,
  terra_seca: 8,
  fazenda: 6,
};

export const MULTIPLICADOR_RARIDADE_REGIAO: Record<RaridadeRegiaoRecurso, number> = {
  abundante: 1.35,
  comum: 1.0,
  incomum: 0.75,
  raro: 0.5,
};

export const NOMES_RARIDADE_REGIAO: Record<RaridadeRegiaoRecurso, string> = {
  abundante: 'Abundante',
  comum: 'Comum',
  incomum: 'Incomum',
  raro: 'Raro',
};

const MULTIPLICADOR_BIOMA_RECURSO: Record<string, Partial<Record<TarefaAjudanteVila, number>>> = {
  floresta_temperada: { madeira: 1.5, fibra_grama: 1.3, terra_seca: 1.1, fazenda: 1.25 },
  floresta_tropical: { madeira: 1.7, fibra_grama: 1.5, pedra: 0.75, fazenda: 1.15 },
  floresta_outonal: { madeira: 1.45, fibra_grama: 1.2, terra_seca: 1.1, fazenda: 1.2 },
  floresta_bambu: { madeira: 1.6, fibra_grama: 1.6, pedra: 0.7, fazenda: 1.1 },
  savana: { fibra_grama: 1.1, pedra: 1.0, madeira: 0.85, terra_seca: 0.9, fazenda: 0.9 },
  deserto: { pedra: 1.35, madeira: 0.35, fibra_grama: 0.35, terra_seca: 0.65, fazenda: 0.4 },
  dunas_deserto: { pedra: 0.2, madeira: 0.15, fibra_grama: 0.15, terra_seca: 0.5, fazenda: 0.2 },
  planicie: { fibra_grama: 1.4, terra_seca: 1.3, fazenda: 1.4, pedra: 0.9, madeira: 0.85 },
  pradaria_florida: { fibra_grama: 1.5, terra_seca: 1.3, fazenda: 1.5, pedra: 0.85, madeira: 0.8 },
  pantano: { fibra_grama: 1.3, terra_seca: 1.45, madeira: 1.0, pedra: 0.55, fazenda: 0.8 },
  manguezal: { fibra_grama: 1.25, terra_seca: 1.4, madeira: 1.15, pedra: 0.5, fazenda: 0.7 },
  taiga: { madeira: 1.5, pedra: 1.1, fibra_grama: 0.85, terra_seca: 0.8, fazenda: 0.7 },
  floresta_nevada: { madeira: 1.35, pedra: 1.05, fibra_grama: 0.65, terra_seca: 0.65, fazenda: 0.5 },
  montanha_roxa: { pedra: 1.75, madeira: 0.45, fibra_grama: 0.5, terra_seca: 0.6, fazenda: 0.5 },
  pico_alpino: { pedra: 1.8, madeira: 0.35, fibra_grama: 0.4, terra_seca: 0.45, fazenda: 0.4 },
  terras_vulcanicas: { pedra: 1.85, madeira: 0.3, fibra_grama: 0.3, terra_seca: 0.5, fazenda: 0.35 },
  costa_dunas: { terra_seca: 0.85, pedra: 0.7, madeira: 0.6, fibra_grama: 0.6, fazenda: 0.6 },
  tundra: { pedra: 1.15, madeira: 0.4, fibra_grama: 0.5, terra_seca: 0.55, fazenda: 0.4 },
  geleira: { pedra: 0.85, madeira: 0.25, fibra_grama: 0.25, terra_seca: 0.35, fazenda: 0.3 },
  estepe: { fibra_grama: 1.0, pedra: 1.15, madeira: 0.55, terra_seca: 0.9, fazenda: 0.75 },
  chapada: { pedra: 1.4, madeira: 0.7, fibra_grama: 0.85, terra_seca: 0.95, fazenda: 0.75 },
  canion_vermelho: { pedra: 1.6, terra_seca: 1.05, madeira: 0.35, fibra_grama: 0.35, fazenda: 0.4 },
  deserto_salgado: { pedra: 1.1, madeira: 0.25, fibra_grama: 0.25, terra_seca: 0.4, fazenda: 0.3 },
  oasis_tropical: { madeira: 1.2, fibra_grama: 1.35, terra_seca: 1.35, fazenda: 1.35, pedra: 0.7 },
};

const MULTIPLICADOR_BIOMA_ESPECIALISTA: Record<
  string,
  Partial<Record<Exclude<EspecialidadeAjudanteVila, 'versatil'>, number>>
> = {
  floresta_temperada: { cacador: 1.2, coletor_frutas: 1.35, minerador: 0.95, construtor_tijolos: 1.1 },
  floresta_tropical: { cacador: 1.15, coletor_frutas: 1.45, minerador: 0.8, construtor_tijolos: 1.05 },
  floresta_outonal: { cacador: 1.15, coletor_frutas: 1.3, minerador: 0.95, construtor_tijolos: 1.1 },
  floresta_bambu: { cacador: 1.05, coletor_frutas: 1.3, minerador: 0.85, construtor_tijolos: 1.0 },
  savana: { cacador: 1.3, coletor_frutas: 0.95, minerador: 1.0, construtor_tijolos: 0.95 },
  deserto: { cacador: 0.65, coletor_frutas: 0.55, minerador: 1.2, construtor_tijolos: 0.9 },
  dunas_deserto: { cacador: 0.55, coletor_frutas: 0.2, minerador: 0.25, construtor_tijolos: 0.6 },
  planicie: { cacador: 1.25, coletor_frutas: 1.35, minerador: 0.9, construtor_tijolos: 1.2 },
  pradaria_florida: { cacador: 1.2, coletor_frutas: 1.45, minerador: 0.85, construtor_tijolos: 1.15 },
  pantano: { cacador: 1.1, coletor_frutas: 1.25, minerador: 0.65, construtor_tijolos: 1.25 },
  manguezal: { cacador: 1.15, coletor_frutas: 1.15, minerador: 0.6, construtor_tijolos: 1.2 },
  taiga: { cacador: 1.2, coletor_frutas: 0.9, minerador: 1.15, construtor_tijolos: 0.95 },
  floresta_nevada: { cacador: 1.0, coletor_frutas: 0.7, minerador: 1.1, construtor_tijolos: 0.85 },
  montanha_roxa: { cacador: 0.8, coletor_frutas: 0.65, minerador: 1.65, construtor_tijolos: 1.2 },
  pico_alpino: { cacador: 0.7, coletor_frutas: 0.55, minerador: 1.7, construtor_tijolos: 1.1 },
  terras_vulcanicas: { cacador: 0.6, coletor_frutas: 0.5, minerador: 1.75, construtor_tijolos: 1.15 },
  costa_dunas: { cacador: 1.05, coletor_frutas: 0.75, minerador: 0.8, construtor_tijolos: 0.95 },
  tundra: { cacador: 0.95, coletor_frutas: 0.55, minerador: 1.15, construtor_tijolos: 0.8 },
  geleira: { cacador: 0.7, coletor_frutas: 0.45, minerador: 0.9, construtor_tijolos: 0.65 },
  estepe: { cacador: 1.15, coletor_frutas: 0.9, minerador: 1.1, construtor_tijolos: 1.0 },
  chapada: { cacador: 1.0, coletor_frutas: 0.85, minerador: 1.35, construtor_tijolos: 1.15 },
  canion_vermelho: { cacador: 0.75, coletor_frutas: 0.6, minerador: 1.55, construtor_tijolos: 1.2 },
  deserto_salgado: { cacador: 0.55, coletor_frutas: 0.45, minerador: 1.1, construtor_tijolos: 0.75 },
  oasis_tropical: { cacador: 1.1, coletor_frutas: 1.4, minerador: 0.75, construtor_tijolos: 1.2 },
};

/**
 * Determina a raridade fixa da região para um recurso (calculada uma vez a partir
 * da vila, bioma e recurso — nunca depende de quanto o NPC andou no mapa).
 */
export function obterRaridadeRegiaoAjudante(
  vilaId: string,
  tarefa: TarefaAjudanteVila,
  biomaId?: string,
): RaridadeRegiaoRecurso {
  const b = (biomaId ?? 'planicie').toLowerCase();
  const multBioma = MULTIPLICADOR_BIOMA_RECURSO[b]?.[tarefa] ?? 1.0;
  if (multBioma >= 1.35) return 'abundante';
  if (multBioma <= 0.6) return 'raro';
  const h = hashDeterministico(`${vilaId}:${b}:${tarefa}`) % 100;
  if (multBioma >= 1.15 && h >= 55) return 'abundante';
  if (multBioma <= 0.85 && h < 45) return 'incomum';
  if (h < 18) return 'incomum';
  if (h >= 88) return 'abundante';
  return 'comum';
}

export function obterRaridadeEspecialista(
  vilaId: string,
  especialidade: Exclude<EspecialidadeAjudanteVila, 'versatil'>,
  biomaId?: string,
): RaridadeRegiaoRecurso {
  const b = (biomaId ?? 'planicie').toLowerCase();
  const multBioma = MULTIPLICADOR_BIOMA_ESPECIALISTA[b]?.[especialidade] ?? 1.0;
  if (multBioma >= 1.35) return 'abundante';
  if (multBioma <= 0.65) return 'raro';
  const h = hashDeterministico(`${vilaId}:${b}:${especialidade}`) % 100;
  if (multBioma >= 1.15 && h >= 50) return 'abundante';
  if (multBioma <= 0.85 && h < 45) return 'incomum';
  return 'comum';
}

/** Calcula a quantidade fixa diária de produção de um ajudante segundo bioma e raridade regional. */
export function calcularQuantidadeDiariaAjudante(
  vilaId: string,
  tarefa: TarefaAjudanteVila,
  biomaId?: string,
): { quantidade: number; raridade: RaridadeRegiaoRecurso; nomeRaridade: string } {
  const b = (biomaId ?? 'planicie').toLowerCase();
  const base = BASE_PRODUCAO_DIARIA_AJUDANTE[tarefa];
  const multBioma = MULTIPLICADOR_BIOMA_RECURSO[b]?.[tarefa] ?? 1.0;
  const raridade = obterRaridadeRegiaoAjudante(vilaId, tarefa, b);
  const multRaridade = MULTIPLICADOR_RARIDADE_REGIAO[raridade];
  const quantidade = Math.max(2, Math.round(base * multBioma * multRaridade));
  return {
    quantidade,
    raridade,
    nomeRaridade: NOMES_RARIDADE_REGIAO[raridade],
  };
}

/** Previsão fixa diária para os ajudantes especialistas automáticos (Nv 4, 6 e 7). */
export function calcularPrevisaoDiariaEspecialista(
  vilaId: string,
  especialidade: Exclude<EspecialidadeAjudanteVila, 'versatil'>,
  biomaId?: string,
): { minimo: number; maximo: number; raridade: RaridadeRegiaoRecurso; nomeRaridade: string } {
  const raridade = obterRaridadeEspecialista(vilaId, especialidade, biomaId);
  if (especialidade === 'cacador' || especialidade === 'coletor_frutas') {
    return {
      minimo: 3,
      maximo: 7,
      raridade,
      nomeRaridade: NOMES_RARIDADE_REGIAO[raridade],
    };
  }
  if (especialidade === 'minerador') {
    const baseMin = raridade === 'abundante' ? 4 : raridade === 'raro' ? 2 : 3;
    const baseMax = raridade === 'abundante' ? 7 : raridade === 'raro' ? 4 : 6;
    return {
      minimo: baseMin,
      maximo: baseMax,
      raridade,
      nomeRaridade: NOMES_RARIDADE_REGIAO[raridade],
    };
  }
  return {
    minimo: 5,
    maximo: 9,
    raridade,
    nomeRaridade: NOMES_RARIDADE_REGIAO[raridade],
  };
}

function gerarLoteCacador(
  vilaId: string,
  dia: number,
  biomaId: string,
): Partial<Record<TipoItemId, number>> {
  const b = biomaId.toLowerCase();
  const h = hashDeterministico(`${vilaId}:cacador:${b}:${dia}`);
  const raridade = obterRaridadeEspecialista(vilaId, 'cacador', b);
  const baseMin = raridade === 'abundante' ? 5 : raridade === 'comum' ? 4 : 3;
  const span = raridade === 'raro' ? 3 : 4;
  const quantidade = Math.min(7, Math.max(3, baseMin + (h % span)));

  // Biomas úmidos/costeiros favorecem peixe; savana/floresta favorecem carne e couro
  const ehUmido = b.includes('pantano') || b.includes('mangue') || b.includes('costa') || b.includes('oasis');
  const pool: TipoItemId[] = ehUmido
    ? ['peixe_cru', 'carne_crua', 'couro', 'carne_ave_crua']
    : ['carne_crua', 'couro', 'carne_ave_crua', 'peixe_cru'];
  const item = pool[(h >>> 5) % pool.length];
  return { [item]: quantidade };
}

function gerarLoteColetorFrutas(
  vilaId: string,
  dia: number,
  biomaId: string,
): Partial<Record<TipoItemId, number>> {
  const b = biomaId.toLowerCase();
  const h = hashDeterministico(`${vilaId}:coletor_frutas:${b}:${dia}`);
  const raridade = obterRaridadeEspecialista(vilaId, 'coletor_frutas', b);
  const baseMin = raridade === 'abundante' ? 5 : raridade === 'comum' ? 4 : 3;
  const span = raridade === 'raro' ? 3 : 4;
  const total = Math.min(7, Math.max(3, baseMin + (h % span)));

  const frutas: readonly TipoItemId[] = ['amora_roxa', 'amora_vermelha'];
  const cogumelosEErvas: readonly TipoItemId[] = ['cogumelo', 'erva_medicinal'];
  const vegetaisNat: readonly TipoItemId[] = ['cenoura', 'batata', 'tomate', 'abobora'];

  const escolhidos: TipoItemId[] = [
    frutas[(h >>> 3) % frutas.length],
    cogumelosEErvas[(h >>> 7) % cogumelosEErvas.length],
    vegetaisNat[(h >>> 11) % vegetaisNat.length],
  ];
  const qtdTipos = total >= 5 ? 3 : 2;
  const lote: Partial<Record<TipoItemId, number>> = {};
  for (let i = 0; i < total; i++) {
    const item = escolhidos[(i + (h % qtdTipos)) % qtdTipos];
    lote[item] = (lote[item] ?? 0) + 1;
  }
  return lote;
}

function gerarLoteMinerador(
  vilaId: string,
  dia: number,
  biomaId: string,
): Partial<Record<TipoItemId, number>> {
  const b = biomaId.toLowerCase();
  const h = hashDeterministico(`${vilaId}:minerador:${b}:${dia}`);
  const raridade = obterRaridadeEspecialista(vilaId, 'minerador', b);
  const ehRicoMinerios =
    b.includes('montanha') ||
    b.includes('pico') ||
    b.includes('vulcan') ||
    b.includes('canion') ||
    b.includes('chapada');

  const total =
    raridade === 'abundante'
      ? 4 + (h % 4)
      : raridade === 'comum'
        ? 3 + (h % 4)
        : raridade === 'incomum'
          ? 3 + (h % 3)
          : 2 + (h % 3);

  const tabela: TipoItemId[] = ehRicoMinerios
    ? [
        'minerio_cobre',
        'minerio_ferro',
        'minerio_ferro',
        'minerio_prata',
        'minerio_prata',
        'minerio_ouro',
      ]
    : [
        'minerio_cobre',
        'minerio_cobre',
        'minerio_cobre',
        'minerio_ferro',
        'minerio_ferro',
        'minerio_prata',
        'minerio_ouro',
      ];

  const lote: Partial<Record<TipoItemId, number>> = {};
  const principal = tabela[(h >>> 4) % tabela.length];
  const secundario = tabela[(h >>> 9) % tabela.length];
  if (principal === secundario || total <= 2) {
    lote[principal] = total;
  } else {
    const q1 = Math.ceil(total * 0.6);
    const q2 = total - q1;
    lote[principal] = q1;
    lote[secundario] = q2;
  }
  return lote;
}

function gerarLoteConstrutorTijolos(
  vilaId: string,
  dia: number,
  biomaId: string,
): Partial<Record<TipoItemId, number>> {
  const b = biomaId.toLowerCase();
  const h = hashDeterministico(`${vilaId}:tijolos:${b}:${dia}`);
  const raridade = obterRaridadeEspecialista(vilaId, 'construtor_tijolos', b);
  const bonus = raridade === 'abundante' ? 1 : 0;
  return {
    tijolo_argila: 2 + (h % 2) + bonus,
    tijolo_barro: 2 + ((h >>> 3) % 2),
    bloco_pedra: 1 + ((h >>> 6) % 3),
  };
}

function gerarLoteColetaTarde(
  ajudante: EstadoAjudanteVila,
  dia: number,
  biomaId?: string,
): Partial<Record<TipoItemId, number>> {
  const bioma = biomaId ?? 'planicie';
  if (ajudante.especialidade === 'cacador') {
    return gerarLoteCacador(ajudante.vilaId, dia, bioma);
  }
  if (ajudante.especialidade === 'coletor_frutas') {
    return gerarLoteColetorFrutas(ajudante.vilaId, dia, bioma);
  }
  if (ajudante.especialidade === 'minerador') {
    return gerarLoteMinerador(ajudante.vilaId, dia, bioma);
  }
  if (ajudante.especialidade === 'construtor_tijolos') {
    return gerarLoteConstrutorTijolos(ajudante.vilaId, dia, bioma);
  }

  const tarefa = ajudante.tarefa;
  if (!tarefa) return {};
  const { quantidade } = calcularQuantidadeDiariaAjudante(ajudante.vilaId, tarefa, bioma);
  if (tarefa === 'pedra') return { pedra: quantidade };
  if (tarefa === 'fibra_grama') return { fibra_grama: quantidade };
  if (tarefa === 'madeira') return { madeira: quantidade };
  if (tarefa === 'terra_seca') return { terra_seca: quantidade };

  // Fazenda: distribui a quantidade fixa diária (por bioma/raridade) em 3 legumes determinísticos da vila
  const h = hashDeterministico(`${ajudante.vilaId}:fazenda:${bioma.toLowerCase()}:${dia}`);
  const lote: Partial<Record<TipoItemId, number>> = {};
  const tipos = 3;
  const porTipoBase = Math.max(1, Math.floor(quantidade / tipos));
  let sobra = Math.max(0, quantidade - porTipoBase * tipos);
  for (let i = 0; i < tipos; i++) {
    const idx = (h + i * 3) % ITENS_LEGUMES.length;
    const legume = ITENS_LEGUMES[idx];
    const qtd = porTipoBase + (sobra > 0 ? 1 : 0);
    if (sobra > 0) sobra--;
    lote[legume] = (lote[legume] ?? 0) + qtd;
  }
  return lote;
}

function mesclarEstoque(
  base: Partial<Record<TipoItemId, number>>,
  adicao: Partial<Record<TipoItemId, number>>,
): Partial<Record<TipoItemId, number>> {
  const res: Partial<Record<TipoItemId, number>> = { ...base };
  for (const [k, v] of Object.entries(adicao) as Array<[TipoItemId, number | undefined]>) {
    if (!v || v <= 0) continue;
    res[k] = Math.min(99, (res[k] ?? 0) + v);
  }
  return res;
}

/**
 * Entrega a produção diária fixa dos ajudantes segundo o bioma e a raridade da região,
 * sem simular nem contabilizar cada item individual coletado pelo NPC no mapa.
 */
export function simularColetaAjudantes(
  vila: EstadoProgressoVila,
  hora: number,
  diaAtual: number,
  diasPulados = 0,
  biomaId?: string,
  temFornoNaVila = false,
): EstadoProgressoVila {
  if (vila.ajudantes.length === 0) return vila;
  const periodo = obterPeriodoDiaAjudante(hora);
  const biomaEfetivo = biomaId ?? vila.biomaId ?? 'planicie';
  const mortosSet = new Set(vila.mortosPendentesReposicao.map((m) => m.npcChave));
  let mudou = false;

  const novos = vila.ajudantes.map((a) => {
    if (a.especialidade === 'versatil' && !a.tarefa) return a;
    if (a.especialidade === 'construtor_tijolos' && !temFornoNaVila) return a;
    if (mortosSet.has(chaveNpcAjudante(vila.vilaId, a.id))) return a;
    // Dia alvo cuja tarde já ocorreu: hoje se já é tarde/noite, ou ontem se virou o dia dormindo
    const diaAlvo =
      periodo === 'tarde' || periodo === 'noite'
        ? diaAtual
        : diasPulados > 0
          ? diaAtual - 1
          : 0;
    if (diaAlvo <= 0 || a.coletouTardeNoDia >= diaAlvo) return a;
    const lote = gerarLoteColetaTarde(a, diaAlvo, biomaEfetivo);
    mudou = true;
    return {
      ...a,
      estoque: mesclarEstoque(a.estoque, lote),
      coletouTardeNoDia: diaAlvo,
    };
  });

  if (!mudou) return vila;
  return {
    ...vila,
    biomaId: biomaEfetivo,
    ajudantes: novos,
  };
}

export function totalItensEstoqueAjudante(ajudante: EstadoAjudanteVila): number {
  let total = 0;
  for (const v of Object.values(ajudante.estoque)) {
    if (typeof v === 'number' && v > 0) total += v;
  }
  return total;
}

export function listarItensEstoqueAjudante(
  ajudante: EstadoAjudanteVila,
): Array<{ itemId: TipoItemId; quantidade: number }> {
  const lista: Array<{ itemId: TipoItemId; quantidade: number }> = [];
  for (const [k, v] of Object.entries(ajudante.estoque) as Array<[TipoItemId, number | undefined]>) {
    if (v && v > 0 && CATALOGO_ITENS[k]) {
      lista.push({ itemId: k, quantidade: v });
    }
  }
  return lista;
}

export function deveMostrarTrianguloVerdeAjudante(
  ajudante: EstadoAjudanteVila,
  hora: number,
  temFornoNaVila = false,
): boolean {
  const periodo = obterPeriodoDiaAjudante(hora);
  if (periodo === 'noite') return false;
  if (ajudante.especialidade === 'versatil' && ajudante.tarefa === null) return true;
  if (ajudante.especialidade === 'construtor_tijolos' && !temFornoNaVila) return true;
  if (periodo === 'manha' && totalItensEstoqueAjudante(ajudante) > 0) return true;
  return false;
}

export interface ResultadoColetaAjudante {
  vila: EstadoProgressoVila;
  inv: EstadoInventario;
  coletados: Array<{ itemId: TipoItemId; quantidade: number }>;
  restanteSemEspaco: number;
}

/** Transfere o máximo possível do estoque do ajudante para a mochila respeitando apenas os slots. */
export function coletarEstoqueAjudante(
  vila: EstadoProgressoVila,
  ajudanteId: string,
  inv: EstadoInventario,
): ResultadoColetaAjudante {
  const idx = vila.ajudantes.findIndex((a) => a.id === ajudanteId);
  if (idx < 0) {
    return { vila, inv, coletados: [], restanteSemEspaco: 0 };
  }
  const ajudante = vila.ajudantes[idx];
  const itens = listarItensEstoqueAjudante(ajudante);
  if (itens.length === 0) {
    return { vila, inv, coletados: [], restanteSemEspaco: 0 };
  }

  let invAtual = inv;
  const novoEstoque: Partial<Record<TipoItemId, number>> = { ...ajudante.estoque };
  const coletados: Array<{ itemId: TipoItemId; quantidade: number }> = [];
  let restanteSemEspaco = 0;

  for (const { itemId, quantidade } of itens) {
    let adicionadosItem = 0;
    for (let u = 0; u < quantidade; u++) {
      const add = adicionarItemNaMochila(invAtual, itemId, 1);
      if (add.adicionados <= 0) {
        break;
      }
      invAtual = add.inv;
      adicionadosItem += 1;
    }
    if (adicionadosItem > 0) {
      coletados.push({ itemId, quantidade: adicionadosItem });
      const sobrou = quantidade - adicionadosItem;
      if (sobrou > 0) {
        novoEstoque[itemId] = sobrou;
        restanteSemEspaco += sobrou;
      } else {
        delete novoEstoque[itemId];
      }
    } else {
      restanteSemEspaco += quantidade;
    }
  }

  const novos = vila.ajudantes.slice();
  novos[idx] = { ...ajudante, estoque: novoEstoque };
  return {
    vila: { ...vila, ajudantes: novos },
    inv: invAtual,
    coletados,
    restanteSemEspaco,
  };
}

/** Avança tempo das missões, produção diária fixa dos ajudantes e contagem de 2 dias para reposição de NPCs mortos. */
export function avancarTempoVila(
  vila: EstadoProgressoVila,
  horaAnterior: number,
  deltaHoras: number,
  seedMundo: string,
  vilaMundoX: number,
  vilaMundoZ: number,
  params?: ParametrosGeracao,
  biomaId?: string,
  temFornoNaVila = false,
  plantacaoMult = 1,
  contextoLocais?: ContextoLocaisEspeciaisMissao,
): { vila: EstadoProgressoVila; novoDia: boolean; substitutosChegados: string[] } {
  const seedVila = seedMissaoParaVila(seedMundo, vila.vilaId);
  const av = avancarTempoMissoesEvento(
    vila.missao,
    horaAnterior,
    deltaHoras,
    seedVila,
    vilaMundoX,
    vilaMundoZ,
    params,
    contextoLocais,
  );
  const novaHora = ((horaAnterior + deltaHoras) % 24 + 24) % 24;
  const diasPulados = Math.max(0, av.estado.diaAtual - vila.missao.diaAtual);
  const novasPlantacoes = avancarPlantacoes(vila.plantacoes, deltaHoras, novaHora, plantacaoMult);
  const biomaEfetivo = biomaId ?? vila.biomaId;

  let mortosAtualizados = vila.mortosPendentesReposicao;
  const substitutosChegados: string[] = [];
  if (diasPulados > 0 && vila.mortosPendentesReposicao.length > 0) {
    const restantes: EstadoMorteAldeaoVila[] = [];
    for (const m of vila.mortosPendentesReposicao) {
      const novoDias = m.diasRestantes - diasPulados;
      if (novoDias <= 0) {
        substitutosChegados.push(m.nomeNpc);
      } else {
        restantes.push({ ...m, diasRestantes: novoDias });
      }
    }
    mortosAtualizados = restantes;
  }

  const baseVila: EstadoProgressoVila =
    av.estado !== vila.missao ||
    novasPlantacoes !== vila.plantacoes ||
    mortosAtualizados !== vila.mortosPendentesReposicao ||
    (biomaEfetivo && biomaEfetivo !== vila.biomaId)
      ? {
          ...vila,
          biomaId: biomaEfetivo,
          missao: av.estado,
          plantacoes: novasPlantacoes,
          mortosPendentesReposicao: mortosAtualizados,
        }
      : vila;
  const comColeta = simularColetaAjudantes(
    baseVila,
    novaHora,
    av.estado.diaAtual,
    diasPulados,
    biomaEfetivo,
    temFornoNaVila,
  );
  return {
    vila: comColeta,
    novoDia: av.novoDia,
    substitutosChegados,
  };
}

export function obterDescricaoProximoNivelVila(nivel: number): string {
  if (nivel < 2) return 'Nível 2: +1 casa e +1 fazenda';
  if (nivel === 2) return 'Nível 3: +1 casa, 1º ajudante e +1 guarda diurno';
  if (nivel === 3) return 'Nível 4: +1 casa, Caçador de Animais, Coletor de Frutas, Terra e Fazenda';
  if (nivel === 4) return 'Nível 5: +1 casa e +3 soldados (2 de dia, 3 de noite)';
  if (nivel === 5) return 'Nível 6: +1 casa e ajudante Minerador';
  if (nivel === 6) return 'Nível 7: +1 casa e Construtor de Tijolos (requer forno na vila)';
  if (nivel === 7) return 'Nível 8: +1 casa e muralha de pedra de 4 tijolos com portão';
  return 'Vila no auge · Todos os ajudantes, soldados e muralha de pedra liberados';
}

function sanitizarEspecialidade(raw: unknown): EspecialidadeAjudanteVila {
  if (
    raw === 'versatil' ||
    raw === 'cacador' ||
    raw === 'coletor_frutas' ||
    raw === 'minerador' ||
    raw === 'construtor_tijolos'
  ) {
    return raw;
  }
  return 'versatil';
}

function sanitizarAjudante(raw: unknown, vilaIdFallback: string): EstadoAjudanteVila | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || typeof obj.slotIdx !== 'number') return null;
  const especialidade = sanitizarEspecialidade(obj.especialidade);
  const tarefaValida: TarefaAjudanteVila | null =
    obj.tarefa === 'pedra' ||
    obj.tarefa === 'fibra_grama' ||
    obj.tarefa === 'madeira' ||
    obj.tarefa === 'terra_seca' ||
    obj.tarefa === 'fazenda'
      ? obj.tarefa
      : null;
  const estoque: Partial<Record<TipoItemId, number>> = {};
  if (obj.estoque && typeof obj.estoque === 'object') {
    for (const [k, v] of Object.entries(obj.estoque as Record<string, unknown>)) {
      if (typeof v === 'number' && v > 0 && k in CATALOGO_ITENS) {
        estoque[k as TipoItemId] = Math.floor(v);
      }
    }
  }
  return {
    id: obj.id,
    vilaId: typeof obj.vilaId === 'string' ? obj.vilaId : vilaIdFallback,
    slotIdx: Math.max(0, Math.floor(obj.slotIdx)),
    nome:
      typeof obj.nome === 'string'
        ? obj.nome
        : NOMES_AJUDANTES_ESPECIALIDADE[especialidade].principal,
    especialidade,
    tarefa: especialidade === 'versatil' ? tarefaValida : null,
    estoque,
    coletouTardeNoDia:
      typeof obj.coletouTardeNoDia === 'number' ? Math.max(0, Math.floor(obj.coletouTardeNoDia)) : 0,
  };
}

export function sanitizarEstadoProgressoVilas(raw: unknown): EstadoProgressoVilas | null {
  if (!raw || typeof raw !== 'object') return null;
  const out: EstadoProgressoVilas = {};
  let temAlguma = false;
  for (const [vilaId, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!val || typeof val !== 'object') continue;
    const obj = val as Record<string, unknown>;
    const missao = sanitizarEstadoMissoesEvento(obj.missao);
    if (!missao) continue;
    const nivel = typeof obj.nivel === 'number' && obj.nivel >= 1 ? Math.floor(obj.nivel) : 1;
    const xp = typeof obj.xp === 'number' && obj.xp >= 0 ? Math.floor(obj.xp) : 0;
    const casasExtras =
      typeof obj.casasExtras === 'number' && obj.casasExtras >= 0
        ? Math.floor(obj.casasExtras)
        : Math.max(0, nivel - 1);
    const ajudantesRaw = Array.isArray(obj.ajudantes) ? obj.ajudantes : [];
    const ajudantes: EstadoAjudanteVila[] = [];
    for (const a of ajudantesRaw) {
      const san = sanitizarAjudante(a, vilaId);
      if (san) ajudantes.push(san);
    }
    const plantacoesSan = sanitizarPlantacoes(obj.plantacoes);
    const plantacoes = plantacoesSan
      ? garantirPlantacoesParaNivel(plantacoesSan, vilaId, vilaId, nivel)
      : criarPlantacoesIniciaisParaVila(vilaId, vilaId, nivel);
    const mortosRaw = Array.isArray(obj.mortosPendentesReposicao)
      ? obj.mortosPendentesReposicao
      : [];
    const mortosPendentesReposicao: EstadoMorteAldeaoVila[] = [];
    const chavesMortosVistas = new Set<string>();
    for (const m of mortosRaw) {
      if (!m || typeof m !== 'object') continue;
      const mo = m as Record<string, unknown>;
      if (
        typeof mo.npcChave === 'string' &&
        mo.npcChave.length > 0 &&
        !chavesMortosVistas.has(mo.npcChave) &&
        typeof mo.diasRestantes === 'number' &&
        Number.isFinite(mo.diasRestantes) &&
        mo.diasRestantes > 0
      ) {
        chavesMortosVistas.add(mo.npcChave);
        mortosPendentesReposicao.push({
          npcChave: mo.npcChave,
          nomeNpc: typeof mo.nomeNpc === 'string' ? mo.nomeNpc : 'Aldeão',
          diasRestantes: Math.min(
            DIAS_REPOSICAO_MORTE_ALDEAO,
            Math.max(1, Math.floor(mo.diasRestantes)),
          ),
        });
      }
    }
    const base: EstadoProgressoVila = {
      vilaId,
      nomeVila:
        typeof obj.nomeVila === 'string'
          ? obj.nomeVila
          : vilaId === 'principal'
            ? 'Vila Principal'
            : 'Vila Vizinha',
      nivel,
      xp,
      casasExtras,
      biomaId: typeof obj.biomaId === 'string' ? obj.biomaId : undefined,
      missao,
      ajudantes,
      plantacoes,
      mortosPendentesReposicao,
    };
    out[vilaId] = garantirAjudantesParaNivel(base).vila;
    temAlguma = true;
  }
  return temAlguma ? out : null;
}
