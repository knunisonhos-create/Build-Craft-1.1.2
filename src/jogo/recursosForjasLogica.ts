/**
 * Regras de coleta ativa de recursos (árvores, rochas, veios de minério, arbustos com espinhos),
 * multiplicadores por tier de ferramenta, regra estrita de não-regeneração (apenas moitas reaparecem)
 * e sistema das duas forjas (Forja de Cobre e Forja de Ferro) com exigência de martelo.
 */

import type { TipoProp } from '../tipos';
import {
  CATALOGO_ITENS,
  adicionarItemNaMochila,
  type EstadoInventario,
  type IngredienteReceita,
  type SlotInventario,
  type TipoFerramentaColeta,
  type TipoItemId,
} from './inventarioLogica';
import {
  consumirIngredientesComBaus,
  contarItemComBaus,
  jogadorPossuiItemComBaus,
  type BauProximoDados,
} from './bausProximosLogica';

export type TipoForja =
  | 'forja_cobre'
  | 'forja_ferro'
  | 'mesa_artesanato'
  | 'mesa_encantamento'
  | 'bancada_culinaria'
  | 'barril_fermentacao'
  | 'bancada_alquimia'
  | 'bancada_magia'
  | 'forno_tijolos_profissional'
  | 'coletor_agua'
  | 'colmeia'
  | 'galinheiro'
  | 'cerca_espinhos'
  | 'torre_vigia'
  | 'braseiro'
  | 'altar_lunar'
  | 'mesa_cartografia'
  | 'caixa_fria'
  | 'totem_ossos'
  | 'cama_peles'
  | 'armadilha_pegajosa';

export function ehEstacaoFabricacao(tipo: TipoForja): boolean {
  return (
    tipo === 'forja_cobre' ||
    tipo === 'forja_ferro' ||
    tipo === 'mesa_artesanato' ||
    tipo === 'mesa_encantamento' ||
    tipo === 'bancada_culinaria' ||
    tipo === 'barril_fermentacao' ||
    tipo === 'bancada_alquimia' ||
    tipo === 'bancada_magia' ||
    tipo === 'forno_tijolos_profissional'
  );
}

export interface ReceitaForja {
  id: string;
  forja: TipoForja;
  categoriaForja: 'fundicao' | 'forja';
  resultadoId: TipoItemId;
  resultadoQtd: number;
  ingredientes: IngredienteReceita[];
  requerMartelo: boolean;
  nota: string;
}

export interface DropColeta {
  itemId: TipoItemId;
  quantidade: number;
}

export interface InfoNodoColeta {
  nome: string;
  categoria: 'arvore' | 'arvore_nobre' | 'rocha' | 'carvao' | 'cobre' | 'ferro' | 'prata' | 'ouro' | 'cristal_sombrio' | 'moita' | 'moita_frutas' | 'moita_espinhos' | 'cogumelo' | 'pedra_mao' | 'erva_medicinal' | 'junco';
  ferramentaEsperada: TipoFerramentaColeta | 'qualquer' | 'foice';
  tierMinimo: 0 | 1 | 2 | 3;
  vidaMaxima: number;
  reaparece: boolean;
  dica: string;
}

export interface ResultadoAvaliacaoColeta {
  permitido: boolean;
  danoJogador: number;
  causaDano?: string;
  aviso?: string;
  multiplicador: number;
  danoAoNodo: number;
}

/** Todos os nodos coletáveis são esgotáveis permanentemente (sem respawn). */
export const HORAS_RESPAWN_MOITA = 0;

export const DANO_ARBUSTO_ESPINHOS = 2;

export const MARTELOS_VALIDOS: ReadonlyArray<TipoItemId> = [
  'martelo_pedra',
  'martelo_cobre',
  'martelo_ferro',
];

export const FOICES_VALIDAS: ReadonlyArray<TipoItemId> = [
  'foice_pedra',
  'foice_cobre',
  'foice_ferro',
  'foice_mandibula',
];

const ARVORES_NORMAIS = new Set<TipoProp>([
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
  'arvore_outonal',
  'arvore_salgueiro',
  'arvore_sombria',
  'arvore_sombria_cipo',
  'arvore_seca',
  'tronco',
]);

const ROCHAS_COMUNS = new Set<TipoProp>([
  'pedra_grande',
  'rocha_grande',
  'mesa_rocha',
]);

export type ExtraVisualArvore = 'noz' | 'maca_silvestre' | 'coco' | 'mel_silvestre';

const MOITAS_NORMAIS = new Set<TipoProp>(['arbusto']);

export const MOITAS_FRUTAS = new Set<TipoProp>([
  'arbusto_frutas',
  'arbusto_amora_azul',
  'arbusto_banana',
  'arbusto_amora_branca',
  'arbusto_amora_dourada',
]);

export const MOITAS_ESPINHOS = new Set<TipoProp>([
  'arbusto_espinhos',
  'arbusto_espinhos_negra',
  'arbusto_espinhos_cacto',
]);

const ARVORES_CONIFERAS = new Set<TipoProp>(['pinheiro', 'pinheiro_neve', 'cipreste']);
const ARVORES_SECAS_MORTAS = new Set<TipoProp>(['arvore_morta', 'arvore_seca']);

function hashPosicaoArvore(ix: number, iz: number, sal: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(sal, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

/**
 * Determina de forma puramente determinística pela posição (gx, gz) quais itens
 * visuais estão presentes na árvore e devem aparecer no 3D e dropar ao derrubar.
 */
export function obterExtrasVisuaisArvore(tipo: TipoProp, gx: number, gz: number): ExtraVisualArvore[] {
  if (tipo === 'bambu' || tipo === 'tronco') return [];
  const ix = Math.round(gx * 10);
  const iz = Math.round(gz * 10);

  if (tipo === 'arvore_nobre') {
    return hashPosicaoArvore(ix, iz, 0x27d4eb2f) < 0.07 ? ['mel_silvestre'] : [];
  }
  if (!ARVORES_NORMAIS.has(tipo)) return [];

  const extras: ExtraVisualArvore[] = [];
  if (ARVORES_SECAS_MORTAS.has(tipo)) {
    if (hashPosicaoArvore(ix, iz, 0x27d4eb2f) < 0.04) extras.push('mel_silvestre');
    return extras;
  }

  if (tipo === 'palmeira') {
    if (hashPosicaoArvore(ix, iz, 0xc2b2ae35) < 0.58) extras.push('coco');
    if (hashPosicaoArvore(ix, iz, 0x27d4eb2f) < 0.02) extras.push('mel_silvestre');
    return extras;
  }

  if (ARVORES_CONIFERAS.has(tipo)) {
    if (hashPosicaoArvore(ix, iz, 0x9e3779b1) < 0.28) extras.push('noz');
    if (hashPosicaoArvore(ix, iz, 0x27d4eb2f) < 0.04) extras.push('mel_silvestre');
    return extras;
  }

  if (tipo === 'arvore_tropical') {
    if (hashPosicaoArvore(ix, iz, 0x9e3779b1) < 0.20) extras.push('noz');
    if (hashPosicaoArvore(ix, iz, 0x85ebca6b) < 0.20) extras.push('maca_silvestre');
    if (hashPosicaoArvore(ix, iz, 0xc2b2ae35) < 0.24) extras.push('coco');
    if (hashPosicaoArvore(ix, iz, 0x27d4eb2f) < 0.04) extras.push('mel_silvestre');
    return extras;
  }

  // Demais árvores comuns (temperada, carvalho, bétula, acácia, baobá, outonal, salgueiro, sombrias)
  if (hashPosicaoArvore(ix, iz, 0x9e3779b1) < 0.25) extras.push('noz');
  if (hashPosicaoArvore(ix, iz, 0x85ebca6b) < 0.22) extras.push('maca_silvestre');
  if (hashPosicaoArvore(ix, iz, 0x27d4eb2f) < 0.04) extras.push('mel_silvestre');
  return extras;
}

export function obterInfoFerramenta(itemId: TipoItemId | null): {
  tipo: TipoFerramentaColeta | null;
  tier: 0 | 1 | 2 | 3;
  multiplicador: number;
} {
  if (!itemId) return { tipo: null, tier: 0, multiplicador: 1 };
  const def = CATALOGO_ITENS[itemId];
  if (!def || !def.tipoFerramenta) {
    return { tipo: null, tier: 0, multiplicador: 1 };
  }
  const tier = def.tierFerramenta ?? 1;
  const multiplicador = def.multiplicadorColeta ?? tier;
  return { tipo: def.tipoFerramenta, tier, multiplicador };
}

export function ehFoice(itemId: TipoItemId | null): boolean {
  return itemId !== null && FOICES_VALIDAS.includes(itemId);
}

export function ehMartelo(itemId: TipoItemId | null): boolean {
  return itemId !== null && MARTELOS_VALIDOS.includes(itemId);
}

/** Verifica se o jogador tem um martelo equipado (mão A/B ou slot arma), na mochila ou em baús próximos. */
export function obterMarteloDoJogador(
  inv: EstadoInventario,
  bausProximos?: ReadonlyArray<BauProximoDados>,
): TipoItemId | null {
  for (const m of MARTELOS_VALIDOS) {
    if (jogadorPossuiItemComBaus(inv, bausProximos, m)) return m;
  }
  return null;
}

export function jogadorPossuiMartelo(
  inv: EstadoInventario,
  bausProximos?: ReadonlyArray<BauProximoDados>,
): boolean {
  return obterMarteloDoJogador(inv, bausProximos) !== null;
}

/** Nenhum nodo reaparece após ser coletado (libera memória e evita acúmulo de cálculos). */
export function nodoReaparece(_tipo: TipoProp | 'graveto' | 'pedregulho'): boolean {
  return false;
}

/**
 * Dano por golpe de machado em árvores.
 * Árvore comum (vida 70): pedra 7/golpe → 10 golpes; cobre 10/golpe → 7 golpes; ferro 14/golpe → 5 golpes.
 * Árvore nobre (vida 70): cobre 7/golpe → 10 golpes; ferro 10/golpe → 7 golpes.
 */
export function calcularDanoMachadoArvore(tier: number, nobre: boolean): number {
  if (nobre) return tier >= 3 ? 10 : 7;
  if (tier >= 3) return 14;
  if (tier >= 2) return 10;
  return 7;
}

/** Madeira obtida ao derrubar uma árvore comum conforme o tier do machado. */
export function obterRendimentoMadeiraArvore(tier: number): number {
  if (tier >= 3) return 18;
  if (tier >= 2) return 13;
  return 10;
}

/**
 * Dano por golpe de picareta ou martelo em rochas e veios.
 * Rocha comum / carvão / cobre (vida 70): pedra 7 → 10 golpes; cobre 10 → 7 golpes; ferro 14 → 5 golpes.
 * Veios raros (ferro / prata / ouro, vida 70, Tier 2+): cobre 7 → 10 golpes; ferro 10 → 7 golpes.
 */
export function calcularDanoMineracaoRocha(tier: number, raro: boolean): number {
  if (raro) return tier >= 3 ? 10 : 7;
  if (tier >= 3) return 14;
  if (tier >= 2) return 10;
  return 7;
}

/** Pedras obtidas ao quebrar uma rocha grande ou veio conforme o tier da ferramenta. */
export function obterRendimentoPedraRocha(tier: number): number {
  if (tier >= 3) return 18;
  if (tier >= 2) return 13;
  return 10;
}

export function obterInfoNodoColeta(tipo: TipoProp): InfoNodoColeta | null {
  if (tipo === 'arvore_nobre') {
    return {
      nome: 'Árvore grande (madeira nobre)',
      categoria: 'arvore_nobre',
      ferramentaEsperada: 'machado',
      tierMinimo: 2,
      vidaMaxima: 70,
      reaparece: false,
      dica: 'Requer machado de cobre ou ferro (Tier 2+)',
    };
  }
  if (ARVORES_NORMAIS.has(tipo)) {
    return {
      nome: 'Árvore',
      categoria: 'arvore',
      ferramentaEsperada: 'machado',
      tierMinimo: 1,
      vidaMaxima: 70,
      reaparece: false,
      dica: 'Use um machado para derrubar',
    };
  }
  if (tipo === 'cristal_sombrio') {
    return {
      nome: 'Cristal Sombrio',
      categoria: 'cristal_sombrio',
      ferramentaEsperada: 'picareta',
      tierMinimo: 3,
      vidaMaxima: 70,
      reaparece: false,
      dica: 'Requer picareta de ferro',
    };
  }
  if (tipo === 'veio_ouro') {
    return {
      nome: 'Veio de ouro',
      categoria: 'ouro',
      ferramentaEsperada: 'picareta',
      tierMinimo: 2,
      vidaMaxima: 70,
      reaparece: false,
      dica: 'Requer picareta ou martelo de cobre/ferro (Tier 2+)',
    };
  }
  if (tipo === 'veio_prata') {
    return {
      nome: 'Veio de prata',
      categoria: 'prata',
      ferramentaEsperada: 'picareta',
      tierMinimo: 2,
      vidaMaxima: 70,
      reaparece: false,
      dica: 'Requer picareta ou martelo de cobre/ferro (Tier 2+)',
    };
  }
  if (tipo === 'veio_ferro') {
    return {
      nome: 'Veio de ferro',
      categoria: 'ferro',
      ferramentaEsperada: 'picareta',
      tierMinimo: 2,
      vidaMaxima: 70,
      reaparece: false,
      dica: 'Requer picareta ou martelo de cobre/ferro (Tier 2+)',
    };
  }
  if (tipo === 'veio_cobre' || tipo === 'veio_minerio') {
    return {
      nome: 'Veio de cobre',
      categoria: 'cobre',
      ferramentaEsperada: 'picareta',
      tierMinimo: 1,
      vidaMaxima: 70,
      reaparece: false,
      dica: 'Use picareta ou martelo para extrair cobre',
    };
  }
  if (tipo === 'veio_carvao') {
    return {
      nome: 'Veio de carvão',
      categoria: 'carvao',
      ferramentaEsperada: 'picareta',
      tierMinimo: 1,
      vidaMaxima: 70,
      reaparece: false,
      dica: 'Use picareta ou martelo para extrair carvão',
    };
  }
  if (ROCHAS_COMUNS.has(tipo)) {
    return {
      nome: tipo === 'rocha_grande' ? 'Rocha grande de mineração' : 'Rocha',
      categoria: 'rocha',
      ferramentaEsperada: 'picareta',
      tierMinimo: 1,
      vidaMaxima: 70,
      reaparece: false,
      dica: 'Use picareta ou martelo para quebrar pedra e sílex',
    };
  }
  if (MOITAS_ESPINHOS.has(tipo)) {
    const nome =
      tipo === 'arbusto_espinhos_negra'
        ? 'Arbusto com espinhos (amora negra)'
        : tipo === 'arbusto_espinhos_cacto'
          ? 'Arbusto com espinhos (fruta de cacto)'
          : 'Arbusto com espinhos';
    return {
      nome,
      categoria: 'moita_espinhos',
      ferramentaEsperada: 'foice',
      tierMinimo: 1,
      vidaMaxima: 1,
      reaparece: false,
      dica: 'Use uma foice para colher sem sofrer dano',
    };
  }
  if (tipo === 'cogumelo') {
    return {
      nome: 'Cogumelos',
      categoria: 'cogumelo',
      ferramentaEsperada: 'qualquer',
      tierMinimo: 0,
      vidaMaxima: 1,
      reaparece: false,
      dica: 'Colha com a mão',
    };
  }
  if (MOITAS_FRUTAS.has(tipo)) {
    const nomesFrutas: Record<string, { nome: string; dica: string }> = {
      arbusto_frutas: {
        nome: 'Arbusto de amora vermelha',
        dica: 'Colha com a mão para pegar 1 amora vermelha',
      },
      arbusto_amora_azul: {
        nome: 'Arbusto de amora azul',
        dica: 'Colha com a mão para pegar 1 amora azul',
      },
      arbusto_banana: {
        nome: 'Bananeira selvagem',
        dica: 'Colha com a mão para pegar 1 banana selvagem',
      },
      arbusto_amora_branca: {
        nome: 'Arbusto de amora branca',
        dica: 'Colha com a mão para pegar 1 amora branca',
      },
      arbusto_amora_dourada: {
        nome: 'Arbusto de amora dourada',
        dica: 'Colha com a mão para pegar 1 amora dourada',
      },
    };
    const meta = nomesFrutas[tipo] ?? nomesFrutas.arbusto_frutas;
    return {
      nome: meta.nome,
      categoria: 'moita_frutas',
      ferramentaEsperada: 'qualquer',
      tierMinimo: 0,
      vidaMaxima: 1,
      reaparece: false,
      dica: meta.dica,
    };
  }
  if (MOITAS_NORMAIS.has(tipo)) {
    return {
      nome: 'Moita',
      categoria: 'moita',
      ferramentaEsperada: 'qualquer',
      tierMinimo: 0,
      vidaMaxima: 1,
      reaparece: false,
      dica: 'Colha com a mão ou use foice para maior rendimento',
    };
  }
  if (tipo === 'pedra') {
    return {
      nome: 'Pedra solta',
      categoria: 'pedra_mao',
      ferramentaEsperada: 'qualquer',
      tierMinimo: 0,
      vidaMaxima: 1,
      reaparece: false,
      dica: 'Colete com a mão',
    };
  }
  if (tipo === 'erva_medicinal') {
    return {
      nome: 'Erva medicinal',
      categoria: 'erva_medicinal',
      ferramentaEsperada: 'qualquer',
      tierMinimo: 0,
      vidaMaxima: 1,
      reaparece: false,
      dica: 'Colete com a mão',
    };
  }
  if (tipo === 'junco') {
    return {
      nome: 'Junco / Capim',
      categoria: 'junco',
      ferramentaEsperada: 'qualquer',
      tierMinimo: 0,
      vidaMaxima: 1,
      reaparece: false,
      dica: 'Colete com a mão ou foice',
    };
  }
  return null;
}

export type AlvoInteracaoColeta = 'recurso' | 'grama' | 'nodo' | null;

export function ferramentaPesadaCombinaComNodo(
  ferramentaEquipada: TipoItemId | null,
  tipoNodo: TipoProp | null | undefined,
): boolean {
  if (!ferramentaEquipada || !tipoNodo) return false;
  const f = obterInfoFerramenta(ferramentaEquipada);
  const info = obterInfoNodoColeta(tipoNodo);
  if (!info || !f.tipo) return false;
  if (f.tipo === 'machado') {
    return info.categoria === 'arvore' || info.categoria === 'arvore_nobre';
  }
  if (f.tipo === 'picareta' || f.tipo === 'martelo') {
    return (
      info.categoria === 'rocha' ||
      info.categoria === 'carvao' ||
      info.categoria === 'cobre' ||
      info.categoria === 'ferro' ||
      info.categoria === 'prata' ||
      info.categoria === 'ouro' ||
      info.categoria === 'cristal_sombrio'
    );
  }
  return false;
}

export function selecionarAlvoInteracaoColeta(params: {
  ferramentaEquipada: TipoItemId | null;
  distRecurso: number | null;
  distGrama: number | null;
  nodoTipo: TipoProp | null | undefined;
  distNodo: number | null;
}): AlvoInteracaoColeta {
  const { ferramentaEquipada, distRecurso, distGrama, nodoTipo, distNodo } = params;
  let alvoChao: 'recurso' | 'grama' | null = null;
  let distChao: number | null = null;

  if (distRecurso !== null && distGrama !== null) {
    if (distGrama + 0.25 < distRecurso) {
      alvoChao = 'grama';
      distChao = distGrama;
    } else {
      alvoChao = 'recurso';
      distChao = distRecurso;
    }
  } else if (distRecurso !== null) {
    alvoChao = 'recurso';
    distChao = distRecurso;
  } else if (distGrama !== null) {
    alvoChao = 'grama';
    distChao = distGrama;
  }

  const temNodo = Boolean(nodoTipo && distNodo !== null);
  if (!temNodo) return alvoChao;
  if (!alvoChao || distChao === null) return 'nodo';

  if (ferramentaPesadaCombinaComNodo(ferramentaEquipada, nodoTipo)) {
    return distNodo! <= distChao + 0.3 ? 'nodo' : alvoChao;
  }

  const infoNodo = obterInfoNodoColeta(nodoTipo!);
  const ehColetaLeve =
    infoNodo?.categoria === 'pedra_mao' ||
    infoNodo?.categoria === 'erva_medicinal' ||
    infoNodo?.categoria === 'junco' ||
    infoNodo?.categoria === 'cogumelo' ||
    infoNodo?.categoria === 'moita' ||
    infoNodo?.categoria === 'moita_frutas' ||
    infoNodo?.categoria === 'moita_espinhos';
  if (ehColetaLeve && distNodo! + 0.15 < distChao) {
    return 'nodo';
  }

  return alvoChao;
}

export function avaliarColetaNodo(
  tipo: TipoProp,
  ferramentaEquipada: TipoItemId | null,
): ResultadoAvaliacaoColeta {
  const info = obterInfoNodoColeta(tipo);
  if (!info) {
    return { permitido: false, danoJogador: 0, multiplicador: 1, danoAoNodo: 0 };
  }

  const f = obterInfoFerramenta(ferramentaEquipada);

  // Arbusto com espinhos: só foice colhe sem dano!
  if (info.categoria === 'moita_espinhos') {
    if (f.tipo === 'foice') {
      return {
        permitido: true,
        danoJogador: 0,
        multiplicador: f.multiplicador,
        danoAoNodo: 1,
      };
    }
    return {
      permitido: false,
      danoJogador: DANO_ARBUSTO_ESPINHOS,
      causaDano: 'Arbusto com espinhos',
      aviso: 'Use uma foice para colher arbustos com espinhos sem se ferir!',
      multiplicador: 1,
      danoAoNodo: 0,
    };
  }

  // Arbusto de amora vermelha (sem espinhos): mão colhe 1 amora vermelha sem dano
  if (info.categoria === 'moita_frutas') {
    return {
      permitido: true,
      danoJogador: 0,
      multiplicador: 1,
      danoAoNodo: 1,
    };
  }

  // Moita normal: mão funciona (1×), foice multiplica (1×/2×/3×)
  if (info.categoria === 'moita') {
    return {
      permitido: true,
      danoJogador: 0,
      multiplicador: f.tipo === 'foice' ? f.multiplicador : 1,
      danoAoNodo: 1,
    };
  }

  if (
    info.categoria === 'pedra_mao' ||
    info.categoria === 'erva_medicinal' ||
    info.categoria === 'junco'
  ) {
    return { permitido: true, danoJogador: 0, multiplicador: 1, danoAoNodo: 1 };
  }

  // Árvores exigem machado
  if (info.categoria === 'arvore' || info.categoria === 'arvore_nobre') {
    if (f.tipo !== 'machado') {
      return {
        permitido: false,
        danoJogador: 0,
        aviso:
          info.categoria === 'arvore_nobre'
            ? 'Árvore de madeira nobre exige machado de cobre ou ferro!'
            : 'Use um machado para derrubar árvores!',
        multiplicador: 1,
        danoAoNodo: 0,
      };
    }
    if (f.tier < info.tierMinimo) {
      return {
        permitido: false,
        danoJogador: 0,
        aviso: 'Esta árvore nobre exige machado de cobre ou ferro (Tier 2+)!',
        multiplicador: 1,
        danoAoNodo: 0,
      };
    }
    return {
      permitido: true,
      danoJogador: 0,
      multiplicador: f.multiplicador,
      danoAoNodo: calcularDanoMachadoArvore(f.tier, info.categoria === 'arvore_nobre'),
    };
  }

  // Cogumelos: coletáveis com a mão
  if (info.categoria === 'cogumelo') {
    return { permitido: true, danoJogador: 0, multiplicador: 1, danoAoNodo: 1 };
  }

  // Cristal Sombrio: só pode ser destruído especificamente com picareta de ferro!
  if (info.categoria === 'cristal_sombrio') {
    if (ferramentaEquipada !== 'picareta_ferro') {
      return {
        permitido: false,
        danoJogador: 0,
        aviso: 'O Cristal Sombrio só pode ser destruído com uma picareta de ferro!',
        multiplicador: 1,
        danoAoNodo: 0,
      };
    }
    return {
      permitido: true,
      danoJogador: 0,
      multiplicador: f.multiplicador,
      danoAoNodo: 14, // 5 golpes com picareta de ferro
    };
  }

  // Rochas e veios minerais exigem picareta ou martelo
  const ferramentaMineral = f.tipo === 'picareta' || f.tipo === 'martelo';
  if (!ferramentaMineral) {
    return {
      permitido: false,
      danoJogador: 0,
      aviso:
        info.categoria === 'ferro'
          ? 'Veio de ferro exige picareta ou martelo de cobre/ferro!'
          : 'Use uma picareta ou martelo para minerar esta rocha!',
      multiplicador: 1,
      danoAoNodo: 0,
    };
  }
  const ehRaro = info.categoria === 'ferro' || info.categoria === 'prata' || info.categoria === 'ouro';
  if (f.tier < info.tierMinimo) {
    return {
      permitido: false,
      danoJogador: 0,
      aviso: `${info.nome} exige picareta ou martelo de cobre ou ferro (Tier 2+)!`,
      multiplicador: 1,
      danoAoNodo: 0,
    };
  }

  return {
    permitido: true,
    danoJogador: 0,
    multiplicador: f.multiplicador,
    danoAoNodo: calcularDanoMineracaoRocha(f.tier, ehRaro),
  };
}

/** Chance padrão de cair 1 semente (1 em 10). */
export const CHANCE_DROP_SEMENTE = 0.10;

export function calcularDropsColetaNodo(
  tipo: TipoProp,
  ferramentaEquipada: TipoItemId | null,
  sementeAleatoria = 0.5,
  extrasArvore?: readonly ExtraVisualArvore[],
): DropColeta[] {
  const info = obterInfoNodoColeta(tipo);
  if (!info) return [];
  const f = obterInfoFerramenta(ferramentaEquipada);
  const mult = Math.max(1, f.multiplicador);

  switch (info.categoria) {
    case 'pedra_mao':
      return [{ itemId: 'pedra', quantidade: 1 + (sementeAleatoria > 0.5 ? 1 : 0) }];
    case 'erva_medicinal':
      return [{ itemId: 'erva_medicinal', quantidade: 1 }];
    case 'junco':
      return [
        { itemId: 'fibra_grama', quantidade: 1 + (sementeAleatoria > 0.6 ? 1 : 0) },
        ...(sementeAleatoria < CHANCE_DROP_SEMENTE ? [{ itemId: 'semente' as TipoItemId, quantidade: 1 }] : []),
      ];
    case 'arvore': {
      const drops: DropColeta[] = [
        { itemId: 'madeira', quantidade: obterRendimentoMadeiraArvore(f.tipo === 'machado' ? f.tier : 1) },
      ];
      if (sementeAleatoria < 0.45) {
        drops.push({ itemId: 'resina', quantidade: mult });
      }
      if (extrasArvore !== undefined) {
        for (const extra of extrasArvore) {
          drops.push({ itemId: extra, quantidade: 1 });
        }
      } else {
        if (sementeAleatoria >= 0.96) {
          drops.push({ itemId: 'mel_silvestre', quantidade: 1 });
        }
        if (sementeAleatoria >= 0.25 && sementeAleatoria < 0.5) {
          drops.push({ itemId: 'noz', quantidade: 1 });
        }
        if (sementeAleatoria >= 0.5 && sementeAleatoria < 0.68) {
          drops.push({ itemId: 'maca_silvestre', quantidade: 1 });
        }
        if (sementeAleatoria >= 0.68 && sementeAleatoria < 0.78) {
          drops.push({ itemId: 'coco', quantidade: 1 });
        }
      }
      return drops;
    }
    case 'arvore_nobre': {
      const tierNobre = f.tipo === 'machado' ? Math.max(2, f.tier) : 2;
      const drops: DropColeta[] = [
        { itemId: 'madeira_nobre', quantidade: tierNobre >= 3 ? 14 : 10 },
        { itemId: 'madeira', quantidade: tierNobre >= 3 ? 5 : 3 },
        { itemId: 'resina', quantidade: tierNobre >= 3 ? 3 : 2 },
      ];
      if (extrasArvore !== undefined) {
        if (extrasArvore.includes('mel_silvestre')) {
          drops.push({ itemId: 'mel_silvestre', quantidade: 1 });
        }
      } else if (sementeAleatoria >= 0.93) {
        drops.push({ itemId: 'mel_silvestre', quantidade: 1 });
      }
      return drops;
    }
    case 'rocha': {
      const tierMin = f.tipo === 'picareta' || f.tipo === 'martelo' ? f.tier : 1;
      const drops: DropColeta[] = [
        { itemId: 'pedra', quantidade: obterRendimentoPedraRocha(tierMin) },
      ];
      if (sementeAleatoria < 0.55) {
        drops.push({ itemId: 'silex', quantidade: mult });
      }
      return drops;
    }
    case 'carvao': {
      const tierMin = f.tipo === 'picareta' || f.tipo === 'martelo' ? f.tier : 1;
      return [
        { itemId: 'pedra', quantidade: obterRendimentoPedraRocha(tierMin) },
        { itemId: 'carvao', quantidade: tierMin >= 3 ? 10 : tierMin >= 2 ? 7 : 4 },
      ];
    }
    case 'cobre': {
      const tierMin = f.tipo === 'picareta' || f.tipo === 'martelo' ? f.tier : 1;
      return [
        { itemId: 'pedra', quantidade: obterRendimentoPedraRocha(tierMin) },
        { itemId: 'minerio_cobre', quantidade: tierMin >= 3 ? 9 : tierMin >= 2 ? 6 : 3 },
      ];
    }
    case 'ferro': {
      const tierMin = f.tipo === 'picareta' || f.tipo === 'martelo' ? Math.max(2, f.tier) : 2;
      return [
        { itemId: 'pedra', quantidade: obterRendimentoPedraRocha(tierMin) },
        { itemId: 'minerio_ferro', quantidade: tierMin >= 3 ? 7 : 4 },
      ];
    }
    case 'prata': {
      const tierMin = f.tipo === 'picareta' || f.tipo === 'martelo' ? Math.max(2, f.tier) : 2;
      return [
        { itemId: 'pedra', quantidade: obterRendimentoPedraRocha(tierMin) },
        { itemId: 'minerio_prata', quantidade: tierMin >= 3 ? 6 : 3 },
      ];
    }
    case 'ouro': {
      const tierMin = f.tipo === 'picareta' || f.tipo === 'martelo' ? Math.max(2, f.tier) : 2;
      return [
        { itemId: 'pedra', quantidade: obterRendimentoPedraRocha(tierMin) },
        { itemId: 'minerio_ouro', quantidade: tierMin >= 3 ? 5 : 2 },
      ];
    }
    case 'cristal_sombrio':
      return [
        { itemId: 'fragmento_sombrio', quantidade: 2 + (sementeAleatoria < 0.5 ? 1 : 0) },
      ];
    case 'cogumelo': {
      const drops: DropColeta[] = [
        { itemId: 'cogumelo', quantidade: 1 + (sementeAleatoria < 0.35 ? 1 : 0) },
      ];
      if (sementeAleatoria > 0.72) {
        drops.push({ itemId: 'cogumelo_luminoso', quantidade: 1 });
      }
      if (sementeAleatoria < 0.14) {
        drops.push({ itemId: 'flor_lunar', quantidade: 1 });
      }
      return drops;
    }
    case 'moita_frutas': {
      const mapaFruta: Record<string, TipoItemId> = {
        arbusto_frutas: 'amora_vermelha',
        arbusto_amora_azul: 'amora_azul',
        arbusto_banana: 'banana_selvagem',
        arbusto_amora_branca: 'amora_branca',
        arbusto_amora_dourada: 'amora_dourada',
      };
      return [{ itemId: mapaFruta[tipo] ?? 'amora_vermelha', quantidade: 1 }];
    }
    case 'moita_espinhos': {
      const dropFruta: DropColeta =
        tipo === 'arbusto_espinhos_negra'
          ? { itemId: 'amora_negra', quantidade: 1 }
          : tipo === 'arbusto_espinhos_cacto'
            ? { itemId: 'fruta_cacto', quantidade: 1 }
            : { itemId: 'amora_roxa', quantidade: 2 * mult };
      return [
        dropFruta,
        { itemId: 'fibra_grama', quantidade: 2 * mult },
        { itemId: 'erva_medicinal', quantidade: mult },
        ...(sementeAleatoria < CHANCE_DROP_SEMENTE ? [{ itemId: 'semente' as TipoItemId, quantidade: 1 }] : []),
      ];
    }
    case 'moita': {
      const m = f.tipo === 'foice' ? mult : 1;
      const drops: DropColeta[] = [
        { itemId: 'fibra_grama', quantidade: 2 * m },
        ...(sementeAleatoria < CHANCE_DROP_SEMENTE ? [{ itemId: 'semente' as TipoItemId, quantidade: 1 }] : []),
      ];
      if (f.tipo === 'foice' || sementeAleatoria < 0.4) {
        drops.push({ itemId: 'erva_medicinal', quantidade: 1 });
      }
      if (sementeAleatoria > 0.62) {
        drops.push({ itemId: 'musgo', quantidade: 1 });
      }
      if (sementeAleatoria >= 0.4 && sementeAleatoria <= 0.62) {
        drops.push({ itemId: 'hortela', quantidade: 1 });
      }
      return drops;
    }
  }
}

/** Receitas da Forja de Cobre (temperatura média: funde cobre com madeira ou carvão, forja Tier 2 com martelo). */
export const RECEITAS_FORJA_COBRE: ReceitaForja[] = [
  {
    id: 'cobre_fundir_carvao',
    forja: 'forja_cobre',
    categoriaForja: 'fundicao',
    resultadoId: 'barra_cobre',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'minerio_cobre', quantidade: 2 },
      { itemId: 'carvao', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fundição eficiente de cobre usando carvão mineral.',
  },
  {
    id: 'cobre_fundir_madeira',
    forja: 'forja_cobre',
    categoriaForja: 'fundicao',
    resultadoId: 'barra_cobre',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'minerio_cobre', quantidade: 2 },
      { itemId: 'madeira', quantidade: 3 },
    ],
    requerMartelo: false,
    nota: 'Forja de cobre opera em temperatura menor e aceita lenha.',
  },
  {
    id: 'forjar_picareta_cobre',
    forja: 'forja_cobre',
    categoriaForja: 'forja',
    resultadoId: 'picareta_cobre',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_cobre', quantidade: 3 },
      { itemId: 'madeira', quantidade: 4 },
      { itemId: 'corda', quantidade: 2 },
    ],
    requerMartelo: true,
    nota: 'Tier 2 (×2). Permite extrair minério de ferro.',
  },
  {
    id: 'forjar_machado_cobre',
    forja: 'forja_cobre',
    categoriaForja: 'forja',
    resultadoId: 'machado_cobre',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_cobre', quantidade: 3 },
      { itemId: 'madeira', quantidade: 4 },
      { itemId: 'corda', quantidade: 2 },
    ],
    requerMartelo: true,
    nota: 'Tier 2 (×2). Permite derrubar árvores grandes de madeira nobre.',
  },
  {
    id: 'forjar_martelo_cobre',
    forja: 'forja_cobre',
    categoriaForja: 'forja',
    resultadoId: 'martelo_cobre',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_cobre', quantidade: 4 },
      { itemId: 'madeira', quantidade: 4 },
    ],
    requerMartelo: true,
    nota: 'Tier 2 (×2). Martelo reforçado para mineração e forja.',
  },
  {
    id: 'forjar_foice_cobre',
    forja: 'forja_cobre',
    categoriaForja: 'forja',
    resultadoId: 'foice_cobre',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_cobre', quantidade: 2 },
      { itemId: 'madeira', quantidade: 3 },
      { itemId: 'corda', quantidade: 2 },
    ],
    requerMartelo: true,
    nota: 'Tier 2 (×2). Colhe arbustos com espinhos em dobro sem dano.',
  },
  {
    id: 'forjar_espada_cobre',
    forja: 'forja_cobre',
    categoriaForja: 'forja',
    resultadoId: 'espada_cobre',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_cobre', quantidade: 4 },
      { itemId: 'madeira', quantidade: 2 },
      { itemId: 'couro', quantidade: 1 },
    ],
    requerMartelo: true,
    nota: 'Espada resistente de cobre (+10 de dano).',
  },
  {
    id: 'forjar_lanca_cobre',
    forja: 'forja_cobre',
    categoriaForja: 'forja',
    resultadoId: 'lanca_cobre',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_cobre', quantidade: 3 },
      { itemId: 'madeira', quantidade: 5 },
      { itemId: 'corda', quantidade: 2 },
    ],
    requerMartelo: true,
    nota: 'Lança de cobre com alcance estendido (+11 de dano).',
  },
  {
    id: 'forjar_tesoura_la',
    forja: 'forja_cobre',
    categoriaForja: 'forja',
    resultadoId: 'tesoura_la',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_cobre', quantidade: 2 },
      { itemId: 'madeira', quantidade: 1 },
      { itemId: 'couro', quantidade: 1 },
    ],
    requerMartelo: true,
    nota: 'Ferramenta de cobre para podar a lã de ovelhas vivas.',
  },
  {
    id: 'forjar_escudo_cobre',
    forja: 'forja_cobre',
    categoriaForja: 'forja',
    resultadoId: 'escudo_cobre',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_cobre', quantidade: 4 },
      { itemId: 'madeira', quantidade: 2 },
      { itemId: 'couro', quantidade: 2 },
    ],
    requerMartelo: true,
    nota: 'Escudo metálico reforçado em cobre (+9 proteção).',
  },
  // === Armaduras de cobre ===
  {
    id: 'forjar_elmo_cobre',
    forja: 'forja_cobre',
    categoriaForja: 'forja',
    resultadoId: 'elmo_cobre',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_cobre', quantidade: 3 },
      { itemId: 'couro', quantidade: 1 },
    ],
    requerMartelo: true,
    nota: 'Elmo de cobre (+4 proteção).',
  },
  {
    id: 'forjar_armadura_cobre',
    forja: 'forja_cobre',
    categoriaForja: 'forja',
    resultadoId: 'armadura_cobre',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_cobre', quantidade: 6 },
      { itemId: 'couro', quantidade: 3 },
    ],
    requerMartelo: true,
    nota: 'Armadura de cobre (+9 proteção).',
  },
  {
    id: 'forjar_botas_cobre',
    forja: 'forja_cobre',
    categoriaForja: 'forja',
    resultadoId: 'botas_cobre',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_cobre', quantidade: 3 },
      { itemId: 'couro', quantidade: 2 },
    ],
    requerMartelo: true,
    nota: 'Botas de cobre (+3 proteção).',
  },
  // === Exploração (Forja de Cobre) ===
  {
    id: 'forjar_luneta',
    forja: 'forja_cobre',
    categoriaForja: 'forja',
    resultadoId: 'luneta',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_cobre', quantidade: 2 },
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'couro', quantidade: 1 },
    ],
    requerMartelo: true,
    nota: 'Vê longe e revela uma grande área do mapa à frente.',
  },
  // === Fabricação Monstros (Forja de Cobre) ===
  {
    id: 'cobre_reciclar_sucata_goblin',
    forja: 'forja_cobre',
    categoriaForja: 'fundicao',
    resultadoId: 'barra_cobre',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'sucata_goblin', quantidade: 4 },
      { itemId: 'carvao', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Recicla 4 sucatas goblin com carvão em 1 barra de cobre.',
  },
  {
    id: 'forjar_lanterna_azul',
    forja: 'forja_cobre',
    categoriaForja: 'forja',
    resultadoId: 'lanterna_azul',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'nucleo_azul', quantidade: 1 },
      { itemId: 'barra_cobre', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Adorno luminoso permanente.',
  },
  {
    id: 'forjar_chave_restaurada',
    forja: 'forja_cobre',
    categoriaForja: 'forja',
    resultadoId: 'chave_restaurada',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'chave_enferrujada', quantidade: 1 },
      { itemId: 'barra_cobre', quantidade: 1 },
    ],
    requerMartelo: true,
    nota: 'Abre baús de ruínas.',
  },
];

/** Receitas da Forja de Ferro (alta temperatura: exige carvão para ferro, forja Tier 3 com martelo). */
export const RECEITAS_FORJA_FERRO: ReceitaForja[] = [
  {
    id: 'ferro_fundir_carvao',
    forja: 'forja_ferro',
    categoriaForja: 'fundicao',
    resultadoId: 'barra_ferro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'minerio_ferro', quantidade: 2 },
      { itemId: 'carvao', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: 'Alta temperatura com carvão mineral para purificar ferro.',
  },
  {
    id: 'ferro_fundir_cobre_rapido',
    forja: 'forja_ferro',
    categoriaForja: 'fundicao',
    resultadoId: 'barra_cobre',
    resultadoQtd: 2,
    ingredientes: [
      { itemId: 'minerio_cobre', quantidade: 3 },
      { itemId: 'carvao', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Funde cobre em lote com melhor rendimento.',
  },
  {
    id: 'forjar_picareta_ferro',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'picareta_ferro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_ferro', quantidade: 3 },
      { itemId: 'madeira_nobre', quantidade: 2 },
    ],
    requerMartelo: true,
    nota: 'Tier 3 (×3). Máxima extração de rochas e minérios.',
  },
  {
    id: 'forjar_machado_ferro',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'machado_ferro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_ferro', quantidade: 3 },
      { itemId: 'madeira_nobre', quantidade: 2 },
    ],
    requerMartelo: true,
    nota: 'Tier 3 (×3). Corte pesado de árvores comuns e nobres.',
  },
  {
    id: 'forjar_martelo_ferro',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'martelo_ferro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_ferro', quantidade: 4 },
      { itemId: 'madeira_nobre', quantidade: 2 },
    ],
    requerMartelo: true,
    nota: 'Tier 3 (×3). Martelo mestre para forja e mineração.',
  },
  {
    id: 'forjar_foice_ferro',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'foice_ferro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_ferro', quantidade: 2 },
      { itemId: 'madeira_nobre', quantidade: 2 },
    ],
    requerMartelo: true,
    nota: 'Tier 3 (×3). Colheita tripla de fibras, ervas e espinheiros.',
  },
  {
    id: 'forjar_espada_ferro',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'espada_ferro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_ferro', quantidade: 4 },
      { itemId: 'madeira_nobre', quantidade: 1 },
      { itemId: 'couro', quantidade: 2 },
    ],
    requerMartelo: true,
    nota: 'Lâmina pesada de ferro forjado (+14 de dano).',
  },
  {
    id: 'forjar_adaga_ferro',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'adaga_ferro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_ferro', quantidade: 2 },
      { itemId: 'couro', quantidade: 1 },
    ],
    requerMartelo: true,
    nota: 'Adaga rápida de ferro (+6 de dano).',
  },
  {
    id: 'forjar_lanca_militar',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'lanca_militar',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_ferro', quantidade: 3 },
      { itemId: 'madeira_nobre', quantidade: 3 },
      { itemId: 'couro', quantidade: 1 },
    ],
    requerMartelo: true,
    nota: 'Lança militar de ferro com alcance estendido (+15 de dano).',
  },
  {
    id: 'forjar_arco_ferro',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'arco_ferro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_ferro', quantidade: 2 },
      { itemId: 'madeira_nobre', quantidade: 3 },
      { itemId: 'corda', quantidade: 2 },
    ],
    requerMartelo: true,
    nota: 'Arco composto reforçado em ferro (+11 de dano).',
  },
  {
    id: 'forjar_escudo_ferro',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'escudo_ferro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_ferro', quantidade: 5 },
      { itemId: 'madeira_nobre', quantidade: 1 },
      { itemId: 'couro', quantidade: 2 },
    ],
    requerMartelo: true,
    nota: 'Escudo pesado em brasão de ferro forjado (+14 proteção).',
  },
  // === Fundição de prata e ouro (Forja de Ferro) ===
  {
    id: 'prata_fundir_carvao',
    forja: 'forja_ferro',
    categoriaForja: 'fundicao',
    resultadoId: 'barra_prata',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'minerio_prata', quantidade: 2 },
      { itemId: 'carvao', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: 'Funde 2 minérios de prata com carvão para criar uma barra de prata.',
  },
  {
    id: 'ouro_fundir_carvao',
    forja: 'forja_ferro',
    categoriaForja: 'fundicao',
    resultadoId: 'barra_ouro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'minerio_ouro', quantidade: 2 },
      { itemId: 'carvao', quantidade: 3 },
    ],
    requerMartelo: false,
    nota: 'Funde 2 minérios de ouro com carvão para criar uma barra de ouro.',
  },
  // === Adornos de prata (Forja de Ferro) ===
  {
    id: 'forjar_anel_prata',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'anel_prata',
    resultadoQtd: 1,
    ingredientes: [{ itemId: 'barra_prata', quantidade: 1 }],
    requerMartelo: true,
    nota: 'Feitiços gastam 10% menos energia.',
  },
  {
    id: 'forjar_colar_lunar_prata',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'colar_lunar_prata',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_prata', quantidade: 2 },
      { itemId: 'pedra_lua', quantidade: 1 },
    ],
    requerMartelo: true,
    nota: '+20% de dano à noite.',
  },
  {
    id: 'forjar_brincos_prata',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'brincos_prata',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_prata', quantidade: 1 },
      { itemId: 'olho_vidro', quantidade: 1 },
    ],
    requerMartelo: true,
    nota: 'Mostra monstros próximos no mapa.',
  },
  {
    id: 'forjar_bracelete_prata',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'bracelete_prata',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_prata', quantidade: 2 },
      { itemId: 'escama', quantidade: 4 },
    ],
    requerMartelo: true,
    nota: '+4 de proteção.',
  },
  // === Adornos de ouro (Forja de Ferro) ===
  {
    id: 'forjar_anel_ouro',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'anel_ouro',
    resultadoQtd: 1,
    ingredientes: [{ itemId: 'barra_ouro', quantidade: 1 }],
    requerMartelo: true,
    nota: '+15% de moedas ganhas.',
  },
  {
    id: 'forjar_colar_solar_ouro',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'colar_solar_ouro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_ouro', quantidade: 2 },
      { itemId: 'amora_dourada', quantidade: 1 },
    ],
    requerMartelo: true,
    nota: '+20 de energia máxima.',
  },
  {
    id: 'forjar_tiara_ouro',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'tiara_ouro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_ouro', quantidade: 3 },
      { itemId: 'flor_lunar', quantidade: 1 },
    ],
    requerMartelo: true,
    nota: '+20 de vida máxima.',
  },
  {
    id: 'forjar_bracelete_ouro',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'bracelete_ouro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_ouro', quantidade: 2 },
      { itemId: 'garra_fera', quantidade: 2 },
    ],
    requerMartelo: true,
    nota: '+3 de dano.',
  },
  // === Armaduras de ferro ===
  {
    id: 'forjar_elmo_ferro',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'elmo_ferro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_ferro', quantidade: 3 },
      { itemId: 'couro', quantidade: 1 },
    ],
    requerMartelo: true,
    nota: 'Elmo de ferro (+6 proteção).',
  },
  {
    id: 'forjar_armadura_ferro',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'armadura_ferro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_ferro', quantidade: 7 },
      { itemId: 'couro', quantidade: 3 },
    ],
    requerMartelo: true,
    nota: 'Armadura de ferro (+13 proteção).',
  },
  {
    id: 'forjar_botas_ferro',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'botas_ferro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_ferro', quantidade: 3 },
      { itemId: 'couro', quantidade: 2 },
    ],
    requerMartelo: true,
    nota: 'Botas de ferro (+4 proteção).',
  },
  // === Armaduras de prata ===
  {
    id: 'forjar_elmo_prata',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'elmo_prata',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_prata', quantidade: 3 },
      { itemId: 'couro', quantidade: 1 },
    ],
    requerMartelo: true,
    nota: '+5 proteção · -10% de dano de monstros da noite.',
  },
  {
    id: 'forjar_armadura_prata',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'armadura_prata',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_prata', quantidade: 6 },
      { itemId: 'couro', quantidade: 3 },
    ],
    requerMartelo: true,
    nota: '+11 proteção · -15% de dano de monstros da noite.',
  },
  {
    id: 'forjar_botas_prata',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'botas_prata',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_prata', quantidade: 3 },
      { itemId: 'couro', quantidade: 2 },
    ],
    requerMartelo: true,
    nota: '+4 proteção · -5% de dano de monstros da noite.',
  },
  // === Exploração (Forja de Ferro) ===
  {
    id: 'forjar_bussola',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'bussola',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_cobre', quantidade: 1 },
      { itemId: 'barra_ferro', quantidade: 1 },
    ],
    requerMartelo: true,
    nota: 'Aponta direção e distância até a base ou um local marcado.',
  },
  {
    id: 'forjar_corda_gancho',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'corda_gancho',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'corda', quantidade: 3 },
      { itemId: 'barra_ferro', quantidade: 1 },
    ],
    requerMartelo: true,
    nota: 'Sobe e desce paredes sem escada.',
  },
  // === Fabricação Monstros e Construções (Forja de Ferro) ===
  {
    id: 'forjar_lanterna_sombria',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'lanterna_sombria',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'nucleo_viscoso', quantidade: 1 },
      { itemId: 'barra_ferro', quantidade: 2 },
    ],
    requerMartelo: true,
    nota: 'Adorno que emite luz e revela inimigos/rastros no mapa.',
  },
  {
    id: 'forjar_manoplas_garras',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'manoplas_garras',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'garra_fera', quantidade: 2 },
      { itemId: 'barra_ferro', quantidade: 2 },
    ],
    requerMartelo: true,
    nota: 'Garras rápidas (+12 dano).',
  },
  {
    id: 'forjar_espada_lunar',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'espada_lunar',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'pedra_lua', quantidade: 1 },
      { itemId: 'barra_prata', quantidade: 3 },
      { itemId: 'madeira_nobre', quantidade: 1 },
    ],
    requerMartelo: true,
    nota: '+18 dano; dobra o dano contra monstros à noite!',
  },
  {
    id: 'forjar_braseiro',
    forja: 'forja_ferro',
    categoriaForja: 'forja',
    resultadoId: 'braseiro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'bloco_pedra', quantidade: 6 },
      { itemId: 'barra_ferro', quantidade: 1 },
      { itemId: 'carvao', quantidade: 2 },
    ],
    requerMartelo: true,
    nota: 'Luz e calor por 24 horas.',
  },
];

/** Receitas da estação Mesa de Encantamento (todos os 9 encantamentos de adorno). */
export const RECEITAS_MESA_ENCANTAMENTO: ReceitaForja[] = [
  {
    id: 'encantar_igneo',
    forja: 'mesa_encantamento',
    categoriaForja: 'forja',
    resultadoId: 'encantamento_igneo',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'nucleo_viscoso', quantidade: 1 },
      { itemId: 'resina', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: 'Aquece: protege do frio.',
  },
  {
    id: 'encantar_vital',
    forja: 'mesa_encantamento',
    categoriaForja: 'forja',
    resultadoId: 'encantamento_vital',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'sangue_troll', quantidade: 1 },
      { itemId: 'amora_dourada', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Regenera vida lentamente.',
  },
  {
    id: 'encantar_sereno',
    forja: 'mesa_encantamento',
    categoriaForja: 'forja',
    resultadoId: 'encantamento_sereno',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'pelo_lunar', quantidade: 2 },
      { itemId: 'flor_lunar', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Regenera energia 25% mais rápido.',
  },
  {
    id: 'encantar_gelido',
    forja: 'mesa_encantamento',
    categoriaForja: 'forja',
    resultadoId: 'encantamento_gelido',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'coracao_gelo', quantidade: 1 },
      { itemId: 'amora_azul', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: 'Protege do calor.',
  },
  {
    id: 'encantar_venenoso',
    forja: 'mesa_encantamento',
    categoriaForja: 'forja',
    resultadoId: 'encantamento_venenoso',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'glandula', quantidade: 2 },
      { itemId: 'essencia_sombria', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Imunidade a veneno.',
  },
  {
    id: 'encantar_veloz',
    forja: 'mesa_encantamento',
    categoriaForja: 'forja',
    resultadoId: 'encantamento_veloz',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'pluma_dourada', quantidade: 2 },
      { itemId: 'essencia_sombria', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: '+10% de velocidade.',
  },
  {
    id: 'encantar_luminoso',
    forja: 'mesa_encantamento',
    categoriaForja: 'forja',
    resultadoId: 'encantamento_luminoso',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'cogumelo_luminoso', quantidade: 2 },
      { itemId: 'gel_azul', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Luz suave ao redor.',
  },
  {
    id: 'encantar_guardiao',
    forja: 'mesa_encantamento',
    categoriaForja: 'forja',
    resultadoId: 'encantamento_guardiao',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'escama', quantidade: 5 },
      { itemId: 'essencia_sombria', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: '+3 de proteção.',
  },
  {
    id: 'encantar_sombrio',
    forja: 'mesa_encantamento',
    categoriaForja: 'forja',
    resultadoId: 'encantamento_sombrio',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'fragmento_sombrio', quantidade: 1 },
      { itemId: 'presa_ancestral', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Adorno: furtividade (-10 vida máx). Arma: +40% dano, mas custa vida.',
  },
  // === Cajados ===
  {
    id: 'encantar_cajado_aprendiz',
    forja: 'mesa_encantamento',
    categoriaForja: 'forja',
    resultadoId: 'cajado_aprendiz',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'madeira_nobre', quantidade: 6 },
      { itemId: 'essencia_sombria', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: '+4 de dano mágico; 3 slots de feitiço (bloqueia mão esquerda).',
  },
  {
    id: 'encantar_cajado_lunar',
    forja: 'mesa_encantamento',
    categoriaForja: 'forja',
    resultadoId: 'cajado_lunar',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'madeira_nobre', quantidade: 4 },
      { itemId: 'pedra_lua', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: '+8 de dano mágico; 3 slots de feitiço (bloqueia mão esquerda).',
  },
  {
    id: 'encantar_cajado_cristal',
    forja: 'mesa_encantamento',
    categoriaForja: 'forja',
    resultadoId: 'cajado_cristal',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'madeira_nobre', quantidade: 4 },
      { itemId: 'barra_ouro', quantidade: 2 },
      { itemId: 'fragmento_sombrio', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: '+12 de dano mágico; 3 slots de feitiço (bloqueia mão esquerda).',
  },
  // === Feitiços ===
  {
    id: 'encantar_feitico_bola_fogo',
    forja: 'mesa_encantamento',
    categoriaForja: 'forja',
    resultadoId: 'feitico_bola_fogo',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'pagina', quantidade: 1 },
      { itemId: 'resina', quantidade: 2 },
      { itemId: 'carvao', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: '20 energia · 4s recarga · Dano 14 em área.',
  },
  {
    id: 'encantar_feitico_lanca_gelo',
    forja: 'mesa_encantamento',
    categoriaForja: 'forja',
    resultadoId: 'feitico_lanca_gelo',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'pagina', quantidade: 1 },
      { itemId: 'coracao_gelo', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: '18 energia · 3s recarga · Dano 10 e lentidão.',
  },
  {
    id: 'encantar_feitico_cura',
    forja: 'mesa_encantamento',
    categoriaForja: 'forja',
    resultadoId: 'feitico_cura',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'pagina', quantidade: 1 },
      { itemId: 'erva_medicinal', quantidade: 3 },
    ],
    requerMartelo: false,
    nota: '30 energia · 15s recarga · +20 de vida.',
  },
  {
    id: 'encantar_feitico_luz_guia',
    forja: 'mesa_encantamento',
    categoriaForja: 'forja',
    resultadoId: 'feitico_luz_guia',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'pagina', quantidade: 1 },
      { itemId: 'cogumelo_luminoso', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: '8 energia · 2s recarga · Ilumina e revela rastros/monstros.',
  },
  {
    id: 'encantar_feitico_raizes',
    forja: 'mesa_encantamento',
    categoriaForja: 'forja',
    resultadoId: 'feitico_raizes',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'pagina', quantidade: 1 },
      { itemId: 'musgo', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: '22 energia · 12s recarga · Prende inimigos por 3s.',
  },
  {
    id: 'encantar_feitico_passo_sombrio',
    forja: 'mesa_encantamento',
    categoriaForja: 'forja',
    resultadoId: 'feitico_passo_sombrio',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'pagina', quantidade: 1 },
      { itemId: 'essencia_sombria', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: '25 energia · 8s recarga · Teleporte curto.',
  },
  {
    id: 'encantar_feitico_escudo_arcano',
    forja: 'mesa_encantamento',
    categoriaForja: 'forja',
    resultadoId: 'feitico_escudo_arcano',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'pagina', quantidade: 1 },
      { itemId: 'quitina', quantidade: 4 },
    ],
    requerMartelo: false,
    nota: '25 energia · 20s recarga · +12 proteção por 8s.',
  },
  {
    id: 'encantar_feitico_erguer_pedra',
    forja: 'mesa_encantamento',
    categoriaForja: 'forja',
    resultadoId: 'feitico_erguer_pedra',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'pagina', quantidade: 1 },
      { itemId: 'pedra', quantidade: 5 },
    ],
    requerMartelo: false,
    nota: '15 energia · 5s recarga · Cria um bloco temporário.',
  },
];

export const RECEITAS_MESA_ARTESANATO: ReceitaForja[] = [
  {
    id: 'artesanato_bolsa_fibra',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'bolsa_fibra',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'corda', quantidade: 12 },
      { itemId: 'madeira', quantidade: 3 },
    ],
    requerMartelo: false,
    nota: 'Expande sua mochila em +6 espaços.',
  },
  {
    id: 'artesanato_bolsa_couro',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'bolsa_couro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'couro', quantidade: 3 },
    ],
    requerMartelo: false,
    nota: 'Bolsa de couro com 3 un. de couro animal: permite até 15 slots na mochila.',
  },
  {
    id: 'artesanato_mochila_aventureiro',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'mochila_aventureiro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'couro', quantidade: 10 },
      { itemId: 'corda', quantidade: 10 },
      { itemId: 'barra_cobre', quantidade: 3 },
    ],
    requerMartelo: false,
    nota: 'Expande sua mochila em +18 espaços.',
  },
  {
    id: 'artesanato_mochila_expedicao',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'mochila_expedicao',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'couro', quantidade: 14 },
      { itemId: 'barra_ferro', quantidade: 4 },
      { itemId: 'barra_prata', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: 'Mochila máxima: +24 espaços.',
  },
  {
    id: 'artesanato_flechas',
    forja: 'mesa_artesanato',
    categoriaForja: 'fundicao',
    resultadoId: 'flecha',
    resultadoQtd: 10,
    ingredientes: [
      { itemId: 'madeira', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: 'Fabrica um pacote com 10 flechas simples só com 2 un. de madeira.',
  },
  {
    id: 'artesanato_arco_simples',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'arco_simples',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'madeira', quantidade: 6 },
      { itemId: 'corda', quantidade: 3 },
    ],
    requerMartelo: false,
    nota: 'Arco de madeira leve (segure para puxar, solte para disparar).',
  },
  {
    id: 'artesanato_elmo_couro',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'elmo_couro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'couro', quantidade: 4 },
      { itemId: 'corda', quantidade: 3 },
    ],
    requerMartelo: false,
    nota: 'Proteção leve para a cabeça (+3 proteção).',
  },
  {
    id: 'artesanato_armadura_couro',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'armadura_couro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'couro', quantidade: 8 },
      { itemId: 'corda', quantidade: 6 },
    ],
    requerMartelo: false,
    nota: 'Armadura de couro curtido (+6 proteção).',
  },
  {
    id: 'artesanato_botas_couro',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'botas_couro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'couro', quantidade: 4 },
      { itemId: 'corda', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: 'Botas resistentes de couro (+2 proteção).',
  },
  {
    id: 'artesanato_escudo_madeira',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'escudo_madeira',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'madeira', quantidade: 8 },
      { itemId: 'couro', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: 'Escudo de madeira reforçado (+5 proteção).',
  },
  {
    id: 'artesanato_cinto_equipamentos',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'cinto_equipamentos',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'couro', quantidade: 10 },
    ],
    requerMartelo: false,
    nota: 'Equipado no slot de adorno (fica na cintura). Amplia ferramentas de 2 para 4 slots.',
  },
  {
    id: 'artesanato_amuleto_ouro',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'amuleto',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'barra_ouro', quantidade: 1 },
      { itemId: 'corda', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: 'Amuleto de viagem forjado com ouro (+1 proteção).',
  },
  {
    id: 'artesanato_saco_dormir',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'saco_dormir',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'la', quantidade: 4 },
      { itemId: 'couro', quantidade: 4 },
    ],
    requerMartelo: false,
    nota: 'Saco de dormir posicionável feito com 4 lãs e 4 couros.',
  },
  {
    id: 'artesanato_bau_madeira',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'bau_madeira',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'madeira', quantidade: 6 },
      { itemId: 'barra_ferro', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: 'Baú posicionável feito com madeira e ferro. Se estiver vazio, pode ser recolhido e reposicionado.',
  },
  {
    id: 'artesanato_tabua_madeira',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'tabua_madeira',
    resultadoQtd: 2,
    ingredientes: [
      { itemId: 'madeira', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: 'Serra 2 un. de madeira em 2 tábuas de madeira para construção.',
  },
  {
    id: 'artesanato_casa_pequena_madeira',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'casa_pequena_madeira',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'tabua_madeira', quantidade: 40 },
      { itemId: 'pedra', quantidade: 20 },
      { itemId: 'barra_cobre', quantidade: 3 },
      { itemId: 'corda', quantidade: 5 },
    ],
    requerMartelo: false,
    nota: 'Casa pequena de madeira posicionável. Interaja com a porta para dormir.',
  },
  {
    id: 'artesanato_tenda_grande',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'tenda_grande',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'madeira', quantidade: 8 },
      { itemId: 'la', quantidade: 6 },
      { itemId: 'couro', quantidade: 4 },
      { itemId: 'corda', quantidade: 4 },
    ],
    requerMartelo: false,
    nota: 'Tenda grande posicionável que aquece ao dormir e protege do frio sem fogueira.',
  },
  {
    id: 'artesanato_gaiola_grande',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'gaiola_grande',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'madeira', quantidade: 10 },
      { itemId: 'barra_ferro', quantidade: 4 },
    ],
    requerMartelo: false,
    nota: 'Gaiola grande feita de madeira e ferro (ocupa cruz 3×3 aberta). Captura animais de médio porte.',
  },
  // === Exploração (Mesa de Artesanato) ===
  {
    id: 'artesanato_barco',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'barco',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'tabua_madeira', quantidade: 20 },
      { itemId: 'corda', quantidade: 4 },
      { itemId: 'resina', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: 'Navega rápido sobre a água e melhora a pesca em água funda.',
  },
  {
    id: 'artesanato_sela',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'sela',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'couro', quantidade: 5 },
      { itemId: 'barra_cobre', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: 'Permite montar (+45% velocidade de viagem).',
  },
  {
    id: 'artesanato_barril_fermentacao',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'barril_fermentacao',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'tabua_madeira', quantidade: 10 },
      { itemId: 'barra_cobre', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: 'Desbloqueia a aba Fermentação na Bancada Culinária para produzir vinhos, hidromel e sidra.',
  },
  // === Fabricação Monstros (Mesa de Artesanato) ===
  {
    id: 'artesanato_armadura_quitina',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'armadura_quitina',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'quitina', quantidade: 6 },
      { itemId: 'corda', quantidade: 3 },
    ],
    requerMartelo: false,
    nota: '+8 proteção, leve.',
  },
  {
    id: 'artesanato_foice_mandibula',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'foice_mandibula',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'mandibula', quantidade: 2 },
      { itemId: 'madeira', quantidade: 3 },
    ],
    requerMartelo: false,
    nota: 'Foice de colheita 2×.',
  },
  {
    id: 'artesanato_lanca_presas',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'lanca_presas',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'presa_javali', quantidade: 2 },
      { itemId: 'madeira', quantidade: 4 },
    ],
    requerMartelo: false,
    nota: '+9 dano, longo alcance.',
  },
  {
    id: 'artesanato_amuleto_inverno',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'amuleto_inverno',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'amuleto_congelado', quantidade: 1 },
      { itemId: 'corda', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: 'Protege do frio intenso.',
  },
  {
    id: 'artesanato_escudo_escamas',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'escudo_escamas',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'escama', quantidade: 5 },
      { itemId: 'madeira', quantidade: 4 },
    ],
    requerMartelo: false,
    nota: '+11 proteção.',
  },
  {
    id: 'artesanato_adaga_dentes',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'adaga_dentes',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'dente_crocodilo', quantidade: 3 },
      { itemId: 'couro', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: '+7 dano, rápida.',
  },
  {
    id: 'artesanato_flecha_perfurante',
    forja: 'mesa_artesanato',
    categoriaForja: 'fundicao',
    resultadoId: 'flecha_perfurante',
    resultadoQtd: 5,
    ingredientes: [
      { itemId: 'espinho_gigante', quantidade: 1 },
      { itemId: 'madeira', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: '5 flechas perfurantes (+3 dano).',
  },
  {
    id: 'artesanato_arco_harpia',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'arco_harpia',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'garra_harpia', quantidade: 2 },
      { itemId: 'arco_simples', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: '+9 dano, puxada rápida.',
  },
  {
    id: 'artesanato_botas_vento',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'botas_vento',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'pluma_dourada', quantidade: 2 },
      { itemId: 'botas_couro', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: '+15% velocidade e +3 proteção.',
  },
  {
    id: 'artesanato_caixa_fria',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'caixa_fria',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'coracao_gelo', quantidade: 1 },
      { itemId: 'tabua_madeira', quantidade: 8 },
    ],
    requerMartelo: false,
    nota: 'Conserva comida fresca.',
  },
  {
    id: 'artesanato_manto_neve',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'manto_neve',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'pelagem_branca', quantidade: 3 },
      { itemId: 'couro', quantidade: 4 },
    ],
    requerMartelo: false,
    nota: '+7 proteção e protege do frio.',
  },
  {
    id: 'artesanato_mochila_troll',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'mochila_troll',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'pele_troll', quantidade: 2 },
      { itemId: 'bolsa_couro', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Mochila ultra-resistente com 24 espaços.',
  },
  {
    id: 'artesanato_totem_ossos',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'totem_ossos',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'cranio', quantidade: 1 },
      { itemId: 'osso', quantidade: 4 },
    ],
    requerMartelo: false,
    nota: 'Afasta lobos da base (raio 10 tiles).',
  },
  {
    id: 'artesanato_colar_cacador',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'colar_cacador',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'presa_lobo', quantidade: 3 },
      { itemId: 'corda', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Adorno: +3 de dano.',
  },
  {
    id: 'artesanato_cama_peles',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'cama_peles',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'pele_lobo', quantidade: 3 },
      { itemId: 'madeira', quantidade: 6 },
    ],
    requerMartelo: false,
    nota: 'Dormir recupera energia máxima.',
  },
  {
    id: 'artesanato_kit_arrombamento',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'kit_arrombamento',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'gazua', quantidade: 2 },
      { itemId: 'couro', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Abre baús comuns.',
  },
  {
    id: 'artesanato_armadilha_pegajosa',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'armadilha_pegajosa',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'lodo_negro', quantidade: 2 },
      { itemId: 'tabua_madeira', quantidade: 3 },
    ],
    requerMartelo: false,
    nota: 'Deixa inimigos lentos.',
  },
  {
    id: 'artesanato_grimorio_sombrio',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'grimorio_sombrio',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'pagina', quantidade: 5 },
      { itemId: 'couro', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Reúne receitas mágicas e história.',
  },
  {
    id: 'artesanato_bola_cristal',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'bola_cristal',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'olho_vidro', quantidade: 1 },
      { itemId: 'fragmento_sombrio', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Mostra o Cristal Sombrio no mapa.',
  },
  {
    id: 'artesanato_capa_lunar',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'capa_lunar',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'pelo_lunar', quantidade: 4 },
      { itemId: 'couro', quantidade: 3 },
    ],
    requerMartelo: false,
    nota: 'Furtividade à noite (+5 proteção).',
  },
  {
    id: 'artesanato_talisma_ancestral',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'talisma_ancestral',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'presa_ancestral', quantidade: 1 },
      { itemId: 'barra_ouro', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Adorno: +20 de vida máxima.',
  },
  // === Construções (Mesa de Artesanato) ===
  {
    id: 'artesanato_bancada_alquimia',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'bancada_alquimia',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'tabua_madeira', quantidade: 8 },
      { itemId: 'bloco_pedra', quantidade: 10 },
      { itemId: 'barra_cobre', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: 'Estação de poções e frascos.',
  },
  {
    id: 'artesanato_bancada_magia',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'bancada_magia',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'bloco_pedra', quantidade: 10 },
      { itemId: 'essencia_sombria', quantidade: 3 },
      { itemId: 'fragmento_sombrio', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Libera Altar Lunar e Obelisco de Retorno na aba Magia.',
  },
  {
    id: 'artesanato_colmeia',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'colmeia',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'tabua_madeira', quantidade: 10 },
      { itemId: 'corda', quantidade: 4 },
    ],
    requerMartelo: false,
    nota: 'Gera 1 mel silvestre por dia.',
  },
  {
    id: 'artesanato_galinheiro',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'galinheiro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'tabua_madeira', quantidade: 15 },
      { itemId: 'corda', quantidade: 5 },
    ],
    requerMartelo: false,
    nota: 'Gera 1 ovo por dia.',
  },
  {
    id: 'artesanato_torre_vigia',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'torre_vigia',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'tabua_madeira', quantidade: 30 },
      { itemId: 'corda', quantidade: 10 },
    ],
    requerMartelo: false,
    nota: 'Amplia a visão e o mapa.',
  },
  {
    id: 'artesanato_mesa_cartografia',
    forja: 'mesa_artesanato',
    categoriaForja: 'forja',
    resultadoId: 'mesa_cartografia',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'tabua_madeira', quantidade: 8 },
      { itemId: 'couro', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: 'Junta fragmentos e marca locais no mapa.',
  },
];

/** Receitas da Bancada Culinária. */
export const RECEITAS_BANCADA_CULINARIA: ReceitaForja[] = [
  {
    id: 'culinaria_sopa_cogumelo_roxa',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'sopa_cogumelo_roxa',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'tigela_madeira', quantidade: 1 },
      { itemId: 'cogumelo', quantidade: 1 },
      { itemId: 'amora_roxa', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -40 · Energia +25 · Vida +6 · -50% energia em madeira/pedra (5 min).',
  },
  {
    id: 'culinaria_geleia_amora',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'geleia_amora',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'amora_vermelha', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Regenera energia 2× mais rápido por 1 minuto.',
  },
  // === Alquimia ===
  {
    id: 'alquimia_pocao_vida',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'pocao_vida',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'erva_medicinal', quantidade: 2 },
      { itemId: 'amora_branca', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: '+45 de vida imediato.',
  },
  {
    id: 'alquimia_pocao_energia',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'pocao_energia',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'amora_azul', quantidade: 2 },
      { itemId: 'mel_silvestre', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: '+75 de energia imediato.',
  },
  {
    id: 'alquimia_pocao_regeneracao',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'pocao_regeneracao',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'sangue_troll', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Regenera vida continuamente por 1 minuto.',
  },
  {
    id: 'alquimia_antidoto',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'antidoto',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'glandula', quantidade: 1 },
      { itemId: 'amora_branca', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Cura veneno imediatamente e restaura +15 de vida.',
  },
  {
    id: 'alquimia_pocao_visao_noturna',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'pocao_visao_noturna',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'cogumelo_luminoso', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Enxerga no escuro por 5 minutos.',
  },
  {
    id: 'alquimia_pocao_invisibilidade',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'pocao_invisibilidade',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'flor_lunar', quantidade: 1 },
      { itemId: 'essencia_sombria', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: 'Monstros não veem você por 1 minuto (atacar cancela).',
  },
  {
    id: 'alquimia_pocao_forca',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'pocao_forca',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'presa_lobo', quantidade: 1 },
      { itemId: 'amora_negra', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: '+8 de dano por 5 minutos.',
  },
  {
    id: 'alquimia_pocao_pele_pedra',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'pocao_pele_pedra',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'quitina', quantidade: 4 },
      { itemId: 'pedra', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: '+12 de proteção por 5 minutos.',
  },
  {
    id: 'alquimia_pocao_purificadora',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'pocao_purificadora',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'fragmento_sombrio', quantidade: 1 },
      { itemId: 'flor_lunar', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Remove a corrupção em raio amplo e restaura +20 de vida.',
  },
  {
    id: 'alquimia_bomba_fogo',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'bomba_fogo',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'resina', quantidade: 1 },
      { itemId: 'carvao', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Arremesso com dano de fogo em área (28 de dano).',
  },
  // === CULINÁRIA NOVA (17 receitas da Bancada Culinária) ===
  {
    id: 'culinaria_ensopado_viajante',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'ensopado_viajante',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'tigela_madeira', quantidade: 1 },
      { itemId: 'carne_crua', quantidade: 1 },
      { itemId: 'batata', quantidade: 1 },
      { itemId: 'cenoura', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -70 · Energia +40 · Vida +14 · Fome cai 30% mais devagar (10 min).',
  },
  {
    id: 'culinaria_caldo_ossos',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'caldo_ossos',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'tigela_madeira', quantidade: 1 },
      { itemId: 'osso', quantidade: 2 },
      { itemId: 'erva_medicinal', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -40 · Energia +20 · Vida +18 · Regenera 1 de vida/10s (4 min).',
  },
  {
    id: 'culinaria_cha_amora_azul',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'cha_amora_azul',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'tigela_madeira', quantidade: 1 },
      { itemId: 'amora_azul', quantidade: 2 },
      { itemId: 'hortela', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -20 · Energia +35 · Vida +8 · Proteção contra frio (7 min).',
  },
  {
    id: 'culinaria_arroz_coco',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'arroz_coco',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'tigela_madeira', quantidade: 1 },
      { itemId: 'arroz', quantidade: 1 },
      { itemId: 'coco', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -55 · Energia +50 · Vida +8 · -30% energia ao atacar (6 min).',
  },
  {
    id: 'culinaria_feijoada_javali',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'feijoada_javali',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'tigela_madeira', quantidade: 1 },
      { itemId: 'feijao', quantidade: 2 },
      { itemId: 'carne_crua', quantidade: 1 },
      { itemId: 'tomate', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -85 · Energia +25 · Vida +16 · +5 de proteção (8 min).',
  },
  {
    id: 'culinaria_nectar_pescador',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'nectar_pescador',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'fruta_cacto', quantidade: 1 },
      { itemId: 'mel_silvestre', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -25 · Energia +45 · Vida +8 · Chance inicial de pesca 25% (4 min).',
  },
  {
    id: 'culinaria_geleia_dourada',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'geleia_dourada',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'amora_dourada', quantidade: 1 },
      { itemId: 'mel_silvestre', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -40 · Energia +70 · Vida +15 · Energia infinita (45s).',
  },
  {
    id: 'culinaria_sopa_lumina',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'sopa_lumina',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'tigela_madeira', quantidade: 1 },
      { itemId: 'cogumelo_luminoso', quantidade: 1 },
      { itemId: 'brocolis', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -40 · Energia +30 · Vida +8 · Emite luz como tocha (7 min).',
  },
  {
    id: 'culinaria_cha_lua',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'cha_lua',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'tigela_madeira', quantidade: 1 },
      { itemId: 'flor_lunar', quantidade: 1 },
      { itemId: 'amora_branca', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -15 · Energia +35 · Vida +12 · Revela segredos e rastros (5 min).',
  },
  {
    id: 'culinaria_elixir_fragmento',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'elixir_fragmento',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'fragmento_sombrio', quantidade: 1 },
      { itemId: 'flor_lunar', quantidade: 1 },
      { itemId: 'mel_silvestre', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Energia +65 · Vida -10 · 2× dano (1:30); depois zera a energia.',
  },
  {
    id: 'culinaria_antidoto_amora_branca',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'antidoto_amora_branca',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'amora_branca', quantidade: 2 },
      { itemId: 'erva_medicinal', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -20 · Energia +20 · Vida +25 · Remove corrupção e veneno.',
  },
  {
    id: 'culinaria_vitamina_construtor',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'vitamina_construtor',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'banana_selvagem', quantidade: 1 },
      { itemId: 'leite', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -50 · Energia +60 · Vida +10 · -50% energia ao construir/madeira (7 min).',
  },
  {
    id: 'culinaria_pure_abobora',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'pure_abobora',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'tigela_madeira', quantidade: 1 },
      { itemId: 'abobora', quantidade: 1 },
      { itemId: 'leite', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -65 · Energia +30 · Vida +12 · Purê cremoso e nutritivo.',
  },
  {
    id: 'culinaria_salada_minerador',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'salada_minerador',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'tigela_madeira', quantidade: 1 },
      { itemId: 'beterraba', quantidade: 1 },
      { itemId: 'pepino', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -40 · Energia +45 · Vida +8 · 20% chance de minério extra (6 min).',
  },
  {
    id: 'culinaria_suco_coco_banana',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'suco_coco_banana',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'coco', quantidade: 1 },
      { itemId: 'banana_selvagem', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -45 · Energia +55 · Vida +8 · -30% energia ao correr e coletar (5 min).',
  },
  {
    id: 'culinaria_refresco_cacto_hortela',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'refresco_cacto_hortela',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'fruta_cacto', quantidade: 2 },
      { itemId: 'hortela', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -25 · Energia +50 · Vida +8 · Proteção contra o calor (10 min).',
  },
  {
    id: 'culinaria_compota_maca',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'compota_maca',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'maca_silvestre', quantidade: 2 },
      { itemId: 'mel_silvestre', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -55 · Energia +40 · Vida +12 · Regenera 1 de vida/10s (4 min).',
  },
  // === Fabricação Monstros (Bancada Culinária / Alquimia) ===
  {
    id: 'culinaria_cola_slime',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'cola_slime',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'gel_azul', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: 'Material de construção reforçada.',
  },
  {
    id: 'culinaria_perfume_deserto',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'perfume_deserto',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'flor_cacto', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: 'Proteção contra o calor por 8 min.',
  },
  {
    id: 'culinaria_flecha_envenenada',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'flecha_envenenada',
    resultadoQtd: 5,
    ingredientes: [
      { itemId: 'glandula', quantidade: 1 },
      { itemId: 'flecha', quantidade: 5 },
    ],
    requerMartelo: false,
    nota: '5 flechas envenenadas (veneno por 5s).',
  },
  {
    id: 'culinaria_curativo_musgo',
    forja: 'bancada_culinaria',
    categoriaForja: 'forja',
    resultadoId: 'curativo_musgo',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'musgo', quantidade: 2 },
      { itemId: 'erva_medicinal', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: '+25 de vida imediato.',
  },
];

/** Receitas exclusivas da Bancada de Magia (aba Magia na Mesa de Encantamento / Bancada Culinária). */
export const RECEITAS_BANCADA_MAGIA: ReceitaForja[] = [
  {
    id: 'magia_altar_lunar',
    forja: 'bancada_magia',
    categoriaForja: 'forja',
    resultadoId: 'altar_lunar',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'bloco_pedra', quantidade: 12 },
      { itemId: 'pedra_lua', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'À noite, recarrega feitiços 2× mais rápido.',
  },
  {
    id: 'magia_obelisco_retorno',
    forja: 'bancada_magia',
    categoriaForja: 'forja',
    resultadoId: 'obelisco_retorno',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'bloco_pedra', quantidade: 20 },
      { itemId: 'essencia_sombria', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: 'Teletransporta até a base/vila ao usar.',
  },
];

/** Receitas do Barril de Fermentação (desbloqueadas na Bancada Culinária ao possuir o Barril). */
export const RECEITAS_BARRIL_FERMENTACAO: ReceitaForja[] = [
  {
    id: 'ferm_vinho_amora',
    forja: 'barril_fermentacao',
    categoriaForja: 'forja',
    resultadoId: 'vinho_amora',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'amora_vermelha', quantidade: 4 },
    ],
    requerMartelo: false,
    nota: 'Fome -5 · Energia +35 · +2 de proteção (4 min).',
  },
  {
    id: 'ferm_vinho_amora_azul',
    forja: 'barril_fermentacao',
    categoriaForja: 'forja',
    resultadoId: 'vinho_amora_azul',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'amora_azul', quantidade: 4 },
    ],
    requerMartelo: false,
    nota: 'Fome -5 · Energia +30 · Proteção contra frio (8 min).',
  },
  {
    id: 'ferm_vinho_dourado',
    forja: 'barril_fermentacao',
    categoriaForja: 'forja',
    resultadoId: 'vinho_dourado',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'amora_dourada', quantidade: 3 },
      { itemId: 'mel_silvestre', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -20 · Energia +80 · Vida +15 · 20% chance de item raro (8 min).',
  },
  {
    id: 'ferm_vinho_sombrio',
    forja: 'barril_fermentacao',
    categoriaForja: 'forja',
    resultadoId: 'vinho_sombrio',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'amora_negra', quantidade: 4 },
      { itemId: 'essencia_sombria', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -15 · Energia +50 · Vida -6 · +6 de dano (4 min).',
  },
  {
    id: 'ferm_vinho_lua',
    forja: 'barril_fermentacao',
    categoriaForja: 'forja',
    resultadoId: 'vinho_lua',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'amora_branca', quantidade: 3 },
      { itemId: 'flor_lunar', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -15 · Energia +45 · Vida +12 · Visão noturna (8 min).',
  },
  {
    id: 'ferm_hidromel',
    forja: 'barril_fermentacao',
    categoriaForja: 'forja',
    resultadoId: 'hidromel',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'mel_silvestre', quantidade: 2 },
    ],
    requerMartelo: false,
    nota: 'Fome -10 · Energia +40 · Vida +5 · 2× regeneração de energia (2 min).',
  },
  {
    id: 'ferm_sidra_maca',
    forja: 'barril_fermentacao',
    categoriaForja: 'forja',
    resultadoId: 'sidra_maca',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'frasco_vidro', quantidade: 1 },
      { itemId: 'maca_silvestre', quantidade: 3 },
    ],
    requerMartelo: false,
    nota: 'Fome -15 · Energia +35 · Vida +2 · +15% velocidade ao andar (3 min).',
  },
];

/**
 * Receitas do Forno de Tijolos Profissional (queima instantânea, sem exigir martelo).
 * Mais eficiente que o forno simples (4 un. terra seca + 3 un. madeira -> 1 tijolo):
 * aqui 3 un. terra seca + 1 un. madeira rendem 2 tijolos.
 */
export const RECEITAS_FORNO_TIJOLOS_PROFISSIONAL: ReceitaForja[] = [
  {
    id: 'forno_prof_tijolo_argila',
    forja: 'forno_tijolos_profissional',
    categoriaForja: 'fundicao',
    resultadoId: 'tijolo_argila',
    resultadoQtd: 2,
    ingredientes: [
      { itemId: 'terra_seca', quantidade: 3 },
      { itemId: 'madeira', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Queima eficiente: 3 un. de terra seca + 1 un. de madeira rendem 2 un. de tijolo de argila.',
  },
  {
    id: 'forno_prof_carvao_vegetal',
    forja: 'forno_tijolos_profissional',
    categoriaForja: 'fundicao',
    resultadoId: 'carvao',
    resultadoQtd: 2,
    ingredientes: [{ itemId: 'madeira', quantidade: 4 }],
    requerMartelo: false,
    nota: 'Carboniza 4 un. de madeira em 2 un. de carvão vegetal para as forjas.',
  },
  {
    id: 'forno_prof_lote_tijolos',
    forja: 'forno_tijolos_profissional',
    categoriaForja: 'fundicao',
    resultadoId: 'tijolo_argila',
    resultadoQtd: 6,
    ingredientes: [
      { itemId: 'terra_seca', quantidade: 8 },
      { itemId: 'madeira', quantidade: 2 },
      { itemId: 'carvao', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Lote grande: 8 un. de terra seca + 2 un. de madeira + 1 un. de carvão rendem 6 un. de tijolo de argila.',
  },
  {
    id: 'forno_prof_tijolo_barro',
    forja: 'forno_tijolos_profissional',
    categoriaForja: 'fundicao',
    resultadoId: 'tijolo_barro',
    resultadoQtd: 2,
    ingredientes: [
      { itemId: 'terra_seca', quantidade: 2 },
      { itemId: 'madeira', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Cozinha 2 un. de terra seca com lenha para produzir 2 un. de tijolo de barro.',
  },
  {
    id: 'forno_prof_tijolo_pedra',
    forja: 'forno_tijolos_profissional',
    categoriaForja: 'fundicao',
    resultadoId: 'bloco_pedra',
    resultadoQtd: 2,
    ingredientes: [
      { itemId: 'pedra', quantidade: 3 },
      { itemId: 'madeira', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Molda 3 un. de pedra no forno para produzir 2 un. de tijolo de pedra.',
  },
  {
    id: 'forno_prof_frasco_vidro',
    forja: 'forno_tijolos_profissional',
    categoriaForja: 'fundicao',
    resultadoId: 'frasco_vidro',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'terra_seca', quantidade: 2 },
      { itemId: 'carvao', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Funde terra seca com carvão para produzir 1 Frasco de Vidro (base das poções).',
  },
  {
    id: 'forno_prof_pao_nozes',
    forja: 'forno_tijolos_profissional',
    categoriaForja: 'fundicao',
    resultadoId: 'pao_nozes',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'trigo', quantidade: 3 },
      { itemId: 'noz', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -45 · Energia +25 · Vida +4 · Pão nutritivo e revigorante.',
  },
  {
    id: 'forno_prof_torta_veu_sombrio',
    forja: 'forno_tijolos_profissional',
    categoriaForja: 'fundicao',
    resultadoId: 'torta_veu_sombrio',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'trigo', quantidade: 2 },
      { itemId: 'amora_negra', quantidade: 2 },
      { itemId: 'essencia_sombria', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -40 · Energia +20 · Vida -5 · Furtividade (2 min).',
  },
  {
    id: 'forno_prof_torta_maca_noz',
    forja: 'forno_tijolos_profissional',
    categoriaForja: 'fundicao',
    resultadoId: 'torta_maca_noz',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'trigo', quantidade: 2 },
      { itemId: 'maca_silvestre', quantidade: 1 },
      { itemId: 'noz', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -50 · Energia +35 · Vida +5 · -25% gasto de durabilidade (5 min).',
  },
  {
    id: 'forno_prof_torta_tres_amoras',
    forja: 'forno_tijolos_profissional',
    categoriaForja: 'fundicao',
    resultadoId: 'torta_tres_amoras',
    resultadoQtd: 1,
    ingredientes: [
      { itemId: 'trigo', quantidade: 2 },
      { itemId: 'amora_vermelha', quantidade: 1 },
      { itemId: 'amora_roxa', quantidade: 1 },
      { itemId: 'amora_azul', quantidade: 1 },
    ],
    requerMartelo: false,
    nota: 'Fome -55 · Energia +35 · Vida +6 · +10 energia máxima (6 min).',
  },
];

export function obterReceitasForja(tipo: TipoForja): ReceitaForja[] {
  if (tipo === 'forno_tijolos_profissional') return RECEITAS_FORNO_TIJOLOS_PROFISSIONAL;
  if (tipo === 'mesa_artesanato') return RECEITAS_MESA_ARTESANATO;
  if (tipo === 'mesa_encantamento') return RECEITAS_MESA_ENCANTAMENTO;
  if (tipo === 'bancada_culinaria' || tipo === 'bancada_alquimia') return RECEITAS_BANCADA_CULINARIA;
  if (tipo === 'barril_fermentacao') return RECEITAS_BARRIL_FERMENTACAO;
  if (tipo === 'bancada_magia') return RECEITAS_BANCADA_MAGIA;
  if (tipo === 'forja_cobre') return RECEITAS_FORJA_COBRE;
  if (tipo === 'forja_ferro') return RECEITAS_FORJA_FERRO;
  return [];
}

export function podeFabricarNaForja(
  inv: EstadoInventario,
  receita: ReceitaForja,
  opcoes?: { custoZero?: boolean; bausProximos?: ReadonlyArray<BauProximoDados> },
): { ok: boolean; motivo?: string } {
  if (opcoes?.custoZero) return { ok: true };
  if (receita.requerMartelo && !jogadorPossuiMartelo(inv, opcoes?.bausProximos)) {
    return {
      ok: false,
      motivo: 'Requer um martelo (pedra, cobre ou ferro) na mochila ou em baú próximo.',
    };
  }
  for (const ing of receita.ingredientes) {
    const tem = contarItemComBaus(inv, opcoes?.bausProximos, ing.itemId);
    if (tem < ing.quantidade) {
      const def = CATALOGO_ITENS[ing.itemId];
      return {
        ok: false,
        motivo: `Falta ${def.nome} (${tem}/${ing.quantidade}).`,
      };
    }
  }
  return { ok: true };
}

export function fabricarNaForja(
  inv: EstadoInventario,
  receita: ReceitaForja,
  opcoes?: {
    custoZero?: boolean;
    forjaQualidadeChance?: number;
    rng?: () => number;
    bausProximos?: ReadonlyArray<BauProximoDados>;
  },
): {
  inv: EstadoInventario;
  bausAtualizados?: Record<string, Array<SlotInventario | null>>;
  ok: boolean;
  erro?: string;
  qualidadeMelhorada?: boolean;
} {
  const check = podeFabricarNaForja(inv, receita, opcoes);
  if (!check.ok) return { inv, ok: false, erro: check.motivo };

  let atual = inv;
  let bausAtualizados: Record<string, Array<SlotInventario | null>> = {};
  if (!opcoes?.custoZero) {
    const consumo = consumirIngredientesComBaus(atual, opcoes?.bausProximos, receita.ingredientes);
    if (!consumo.ok) return { inv, ok: false, erro: 'Ingredientes insuficientes.' };
    atual = consumo.inv;
    bausAtualizados = consumo.bausAtualizados;
  }

  const defRes = CATALOGO_ITENS[receita.resultadoId];
  const chance = opcoes?.forjaQualidadeChance ?? 0;
  const rng = opcoes?.rng ?? Math.random;
  const qualidadeMelhorada =
    chance > 0 &&
    defRes.categoria === 'equipamento' &&
    Boolean(defRes.durabilidadeMax) &&
    rng() < chance;
  const durExtra =
    qualidadeMelhorada && defRes.durabilidadeMax
      ? Math.round(defRes.durabilidadeMax * 1.25)
      : undefined;

  const add = adicionarItemNaMochila(atual, receita.resultadoId, receita.resultadoQtd, durExtra);
  if (add.adicionados < receita.resultadoQtd) {
    return { inv, ok: false, erro: 'Mochila cheia ou sem espaço para o item forjado.' };
  }
  return { inv: add.inv, bausAtualizados, ok: true, qualidadeMelhorada };
}

export const TEMPO_PRODUCAO_ESTACAO_MS = 2000;
export const TEMPO_FABRICACAO_MESA_MS = TEMPO_PRODUCAO_ESTACAO_MS;
export const MAX_SLOTS_SAIDA_ESTACAO = 4;

export interface EstadoFilaEstacao {
  filaRestante: number;
  progressoMs: number;
  receitaId?: string;
  prontosPorItem?: Partial<Record<TipoItemId, number>>;
}

export type EstadoFilaMesaArtesanato = EstadoFilaEstacao;

export function encontrarReceitaEstacaoPorId(receitaId?: string): ReceitaForja | undefined {
  if (!receitaId) return undefined;
  return (
    RECEITAS_MESA_ARTESANATO.find((r) => r.id === receitaId) ??
    RECEITAS_MESA_ENCANTAMENTO.find((r) => r.id === receitaId) ??
    RECEITAS_BANCADA_CULINARIA.find((r) => r.id === receitaId) ??
    RECEITAS_BARRIL_FERMENTACAO.find((r) => r.id === receitaId) ??
    RECEITAS_BANCADA_MAGIA.find((r) => r.id === receitaId) ??
    RECEITAS_FORNO_TIJOLOS_PROFISSIONAL.find((r) => r.id === receitaId) ??
    RECEITAS_FORJA_COBRE.find((r) => r.id === receitaId) ??
    RECEITAS_FORJA_FERRO.find((r) => r.id === receitaId)
  );
}

export function maxFabricavelNaForja(
  inv: EstadoInventario,
  receita: ReceitaForja,
  opcoes?: { custoZero?: boolean; bausProximos?: ReadonlyArray<BauProximoDados> },
): number {
  if (opcoes?.custoZero) return 99;
  if (receita.requerMartelo && !jogadorPossuiMartelo(inv, opcoes?.bausProximos)) return 0;
  if (receita.ingredientes.length === 0) return 0;
  let max = Infinity;
  for (const ing of receita.ingredientes) {
    const tem = contarItemComBaus(inv, opcoes?.bausProximos, ing.itemId);
    max = Math.min(max, Math.floor(tem / Math.max(1, ing.quantidade)));
  }
  return Number.isFinite(max) ? Math.max(0, max) : 0;
}

export function obterListaProntosEstacao(
  prontosPorItem?: Partial<Record<TipoItemId, number>>,
): Array<{ itemId: TipoItemId; quantidade: number }> {
  if (!prontosPorItem) return [];
  const lista: Array<{ itemId: TipoItemId; quantidade: number }> = [];
  for (const [k, qtd] of Object.entries(prontosPorItem)) {
    if (typeof qtd === 'number' && qtd > 0) {
      lista.push({ itemId: k as TipoItemId, quantidade: qtd });
    }
  }
  return lista;
}

export function contarProntosEstacao(
  prontosPorItem?: Partial<Record<TipoItemId, number>>,
): number {
  if (!prontosPorItem) return 0;
  let total = 0;
  for (const qtd of Object.values(prontosPorItem)) {
    if (typeof qtd === 'number' && qtd > 0) total += qtd;
  }
  return total;
}

export const contarProntosMesaArtesanato = contarProntosEstacao;

export function iniciarFilaEstacao<T extends EstadoFilaEstacao>(
  inv: EstadoInventario,
  estacao: T,
  receita: ReceitaForja,
  quantidade: number,
  opcoes?: { custoZero?: boolean; bausProximos?: ReadonlyArray<BauProximoDados> },
): {
  inv: EstadoInventario;
  bausAtualizados?: Record<string, Array<SlotInventario | null>>;
  estacao: T;
  ok: boolean;
  erro?: string;
} {
  const qtd = Math.max(0, Math.floor(quantidade));
  if (qtd <= 0) {
    return { inv, estacao, ok: false, erro: 'Quantidade inválida.' };
  }
  if ((estacao.filaRestante ?? 0) > 0 && estacao.receitaId && estacao.receitaId !== receita.id) {
    return { inv, estacao, ok: false, erro: 'Aguarde a bancada terminar a fila atual.' };
  }
  const saidaAtual = estacao.prontosPorItem ?? {};
  const jaTemMesmoItem = (saidaAtual[receita.resultadoId] ?? 0) > 0;
  const slotsOcupados = obterListaProntosEstacao(saidaAtual).length;
  if (!jaTemMesmoItem && slotsOcupados >= MAX_SLOTS_SAIDA_ESTACAO) {
    return {
      inv,
      estacao,
      ok: false,
      erro: 'Saída cheia (4 slots). Clique em Pegar para recolher os itens.',
    };
  }
  const check = podeFabricarNaForja(inv, receita, opcoes);
  if (!check.ok) {
    return { inv, estacao, ok: false, erro: check.motivo };
  }
  const max = maxFabricavelNaForja(inv, receita, opcoes);
  if (qtd > max) {
    return { inv, estacao, ok: false, erro: 'Recursos insuficientes.' };
  }
  let atual = inv;
  let bausAtualizados: Record<string, Array<SlotInventario | null>> = {};
  if (!opcoes?.custoZero) {
    const consumo = consumirIngredientesComBaus(
      atual,
      opcoes?.bausProximos,
      receita.ingredientes.map((ing) => ({
        itemId: ing.itemId,
        quantidade: ing.quantidade * qtd,
      })),
    );
    if (!consumo.ok) return { inv, estacao, ok: false, erro: 'Ingredientes insuficientes.' };
    atual = consumo.inv;
    bausAtualizados = consumo.bausAtualizados;
  }
  return {
    inv: atual,
    bausAtualizados,
    estacao: {
      ...estacao,
      receitaId: receita.id,
      filaRestante: (estacao.filaRestante ?? 0) + qtd,
      progressoMs: estacao.progressoMs ?? 0,
      prontosPorItem: { ...(estacao.prontosPorItem ?? {}) },
    },
    ok: true,
  };
}

export function avancarFilaEstacao<T extends EstadoFilaEstacao>(
  estacao: T,
  dtMs: number,
): { estacao: T; mudou: boolean; concluiuAlgum: boolean } {
  const filaAtual = estacao.filaRestante ?? 0;
  if (filaAtual <= 0 || dtMs <= 0) {
    return { estacao, mudou: false, concluiuAlgum: false };
  }
  const receita = encontrarReceitaEstacaoPorId(estacao.receitaId);
  if (!receita) {
    return {
      estacao: { ...estacao, filaRestante: 0, progressoMs: 0 },
      mudou: true,
      concluiuAlgum: false,
    };
  }
  let progressoMs = (estacao.progressoMs ?? 0) + dtMs;
  let filaRestante = filaAtual;
  let concluiuAlgum = false;
  const prontos: Partial<Record<TipoItemId, number>> = { ...(estacao.prontosPorItem ?? {}) };

  while (progressoMs >= TEMPO_PRODUCAO_ESTACAO_MS && filaRestante > 0) {
    progressoMs -= TEMPO_PRODUCAO_ESTACAO_MS;
    filaRestante -= 1;
    prontos[receita.resultadoId] = (prontos[receita.resultadoId] ?? 0) + receita.resultadoQtd;
    concluiuAlgum = true;
  }
  if (filaRestante <= 0) {
    progressoMs = 0;
  }
  return {
    estacao: {
      ...estacao,
      filaRestante,
      progressoMs,
      prontosPorItem: prontos,
    },
    mudou: true,
    concluiuAlgum,
  };
}

export function coletarProntosEstacao<T extends EstadoFilaEstacao>(
  inv: EstadoInventario,
  estacao: T,
  opcoes?: { forjaQualidadeChance?: number; rng?: () => number },
): {
  inv: EstadoInventario;
  estacao: T;
  coletadoTotal: number;
  ultimoItemNome: string;
  itensQualidadeMelhorada: number;
} {
  const mapa: Partial<Record<TipoItemId, number>> = { ...(estacao.prontosPorItem ?? {}) };
  let invAtual = inv;
  let coletadoTotal = 0;
  let itensQualidadeMelhorada = 0;
  let ultimoItemNome = 'item';
  const chance = opcoes?.forjaQualidadeChance ?? 0;
  const rng = opcoes?.rng ?? Math.random;

  for (const [k, v] of Object.entries(mapa)) {
    const itemId = k as TipoItemId;
    const qtd = typeof v === 'number' ? v : 0;
    if (qtd <= 0) {
      delete mapa[itemId];
      continue;
    }
    const defItem = CATALOGO_ITENS[itemId];
    if (chance > 0 && defItem.categoria === 'equipamento' && defItem.durabilidadeMax) {
      let coletadosEste = 0;
      for (let u = 0; u < qtd; u++) {
        const melhor = rng() < chance;
        const dur = melhor ? Math.round(defItem.durabilidadeMax * 1.25) : undefined;
        const add = adicionarItemNaMochila(invAtual, itemId, 1, dur);
        if (add.adicionados <= 0) break;
        invAtual = add.inv;
        coletadoTotal += add.adicionados;
        coletadosEste += add.adicionados;
        if (melhor) itensQualidadeMelhorada += 1;
        ultimoItemNome = defItem.nome.toLowerCase();
      }
      const rest = qtd - coletadosEste;
      if (rest > 0) mapa[itemId] = rest;
      else delete mapa[itemId];
      continue;
    }
    const add = adicionarItemNaMochila(invAtual, itemId, qtd);
    if (add.adicionados > 0) {
      invAtual = add.inv;
      coletadoTotal += add.adicionados;
      ultimoItemNome = defItem.nome.toLowerCase();
      const rest = qtd - add.adicionados;
      if (rest > 0) mapa[itemId] = rest;
      else delete mapa[itemId];
    }
  }

  return {
    inv: invAtual,
    estacao: { ...estacao, prontosPorItem: mapa },
    coletadoTotal,
    ultimoItemNome,
    itensQualidadeMelhorada,
  };
}

export function iniciarFilaMesaArtesanato<T extends EstadoFilaMesaArtesanato>(
  inv: EstadoInventario,
  mesa: T,
  receita: ReceitaForja,
  quantidade: number,
): { inv: EstadoInventario; mesa: T; ok: boolean; erro?: string } {
  if (receita.forja !== 'mesa_artesanato') {
    return { inv, mesa, ok: false, erro: 'Receita não pertence à Mesa de Artesanato.' };
  }
  const r = iniciarFilaEstacao(inv, mesa, receita, quantidade);
  return { inv: r.inv, mesa: r.estacao, ok: r.ok, erro: r.erro };
}

export function avancarFilaMesaArtesanato<T extends EstadoFilaMesaArtesanato>(
  mesa: T,
  dtMs: number,
): { mesa: T; mudou: boolean; concluiuAlgum: boolean } {
  const r = avancarFilaEstacao(mesa, dtMs);
  return { mesa: r.estacao, mudou: r.mudou, concluiuAlgum: r.concluiuAlgum };
}

export function coletarProntosMesaArtesanato<T extends EstadoFilaMesaArtesanato>(
  inv: EstadoInventario,
  mesa: T,
): { inv: EstadoInventario; mesa: T; coletadoTotal: number; ultimoItemNome: string } {
  const r = coletarProntosEstacao(inv, mesa);
  return {
    inv: r.inv,
    mesa: r.estacao,
    coletadoTotal: r.coletadoTotal,
    ultimoItemNome: r.ultimoItemNome,
  };
}
