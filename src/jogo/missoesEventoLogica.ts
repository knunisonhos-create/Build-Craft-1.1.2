/**
 * Lógica pura do sistema de Missões de Evento da Vila (3 níveis).
 *
 * Regras principais:
 * - Nível 1 (Dia 1+): na vila principal, sequência fixa de tutorial com 10 missões
 *   de coleta e fabricação (quem já tem os itens entrega na hora ou pode pular).
 *   Vilas secundárias pulam o tutorial automaticamente. (10–25 moedas / 60 XP)
 * - Nível 2 (Dia 6+): sair da cerca da vila (>= 80 blocos), monstros do bioma da vila
 *   e locais especiais existentes no mundo (caverna, ruína, acampamento, escolta, carta).
 *   (30–70 moedas / 100 XP)
 * - Nível 3 (Dia 16+, após 15 dias): expedições contra criaturas enormes fortalecidas
 *   (vida ×2, dano ×1.5, escala ×1.5) de biomas vizinhos (>= 200 blocos), cristal sombrio
 *   (somente se já for possível fabricar picareta de ferro) ou resgate profundo.
 *   (100–180 moedas / 180 XP)
 * - Escaneamento de biomas roda uma vez por vila e fica salvo em `scanBiomas`.
 * - Histórico `ultimosModelos` guarda os últimos 5 modelos por vila para evitar repetição.
 */

import { aplicarBonusMoedasAdorno } from './adornosLogica';
import { LISTA_BIOMAS } from '../dados/biomas';
import { LISTA_TILES } from '../dados/tiles';
import {
  criarContextoGeracaoMundo,
  gerarDadosChunkPuro,
} from '../gen/mundo/alturaChunk';
import { AGUA_FOZ, AGUA_LAGOA, AGUA_NENHUMA, AGUA_OASIS, AGUA_RIO } from '../gen/rios';
import { hashSeed, mulberry32 } from '../gen/ruido';
import { CATALOGO_CRIATURAS, type TipoCriatura } from '../render/criaturas/catalogo';
import {
  ALTURA_LAJE,
  MUNDO_MAX_X,
  MUNDO_MAX_Z,
  MUNDO_MIN_X,
  MUNDO_MIN_Z,
  TAMANHO_CHUNK,
  type DadosChunkPuro,
  type ParametrosGeracao,
} from '../tipos';
import { RAIO_CHECAGEM_VILA } from './escolhaLocalEstrutura';
import { alturaNaLaje } from './iaVilaLogica';
import {
  adicionarItemNaMochila,
  contarItemNaMochila,
  ehItemPosicionavelConstrucao,
  removerItemDaMochila,
  type EstadoInventario,
  type TipoItemId,
} from './inventarioLogica';
import {
  biomaEscassoEmArgila,
  biomaEscassoEmMadeira,
  escanearBiomasAoRedorVila,
  escolherLocalNoBioma,
  filtrarAnimaisCacaParaBioma,
  filtrarCriaturasComunsParaBioma,
  filtrarCriaturasGrandesParaBioma,
  itemColetaExisteNoBioma,
  obterNomeBiomaExibicao,
  sanitizarScanBiomasVila,
  VERSAO_SCAN_BIOMAS_VILA,
  type ScanBiomasVila,
} from './missoesBiomeScanner';
import {
  BUFF_CHEFE_NIVEL_3,
  CHEFES_NIVEL_3,
  MOTIVOS_CARTA,
  MOTIVOS_GAIOLA,
  MOTIVOS_NINHO,
  MOTIVOS_RASTROS_TRILHA,
  MOTIVOS_RUINA,
  NOMES_PRISIONEIRO_ESCOLTA,
  PASSOS_TUTORIAL_VILA,
  SOLICITANTES_HISTORIA,
  type RequisitoItemTutorial,
} from './missoesTemplates';

export type { ScanBiomasVila, BiomaVizinhoScan } from './missoesBiomeScanner';
export {
  escanearBiomasAoRedorVila,
  escolherLocalNoBioma,
  filtrarCriaturasComunsParaBioma,
  filtrarCriaturasGrandesParaBioma,
  filtrarAnimaisCacaParaBioma,
  itemColetaExisteNoBioma,
  obterNomeBiomaExibicao,
} from './missoesBiomeScanner';
export { PASSOS_TUTORIAL_VILA, BUFF_CHEFE_NIVEL_3, CHEFES_NIVEL_3 } from './missoesTemplates';

export type NivelMissaoEvento = 1 | 2 | 3;

export type TipoMissaoNivel1 =
  | 'tutorial_vila'
  | 'coletar_argila_rio'
  | 'construir_estacao'
  | 'eliminar_goblins'
  | 'eliminar_lobos'
  | 'vender_loja'
  | 'trazer_carne';

export type TipoMissaoNivel2 =
  | 'eliminar_monstros_fortes'
  | 'item_perdido'
  | 'mensagem_outra_vila'
  | 'rastros_trilha'
  | 'ninho_monstros'
  | 'caverna_que_respira'
  | 'heranca_ruinas'
  | 'lenco_gaiola'
  | 'herbalista_perdido'
  | 'caravana_pequena';

export type TipoMissaoNivel3 =
  | 'chefe_expedicao'
  | 'coracao_sombrio'
  | 'ultimo_sobrevivente';

export type TipoMissaoEvento = TipoMissaoNivel1 | TipoMissaoNivel2 | TipoMissaoNivel3;

export const TIPOS_MISSAO_NIVEL_1: readonly TipoMissaoNivel1[] = [
  'coletar_argila_rio',
  'construir_estacao',
  'eliminar_goblins',
  'eliminar_lobos',
  'vender_loja',
  'trazer_carne',
];

export const TIPOS_MISSAO_NIVEL_2: readonly TipoMissaoNivel2[] = [
  'rastros_trilha',
  'ninho_monstros',
  'caverna_que_respira',
  'heranca_ruinas',
  'lenco_gaiola',
  'herbalista_perdido',
  'mensagem_outra_vila',
  'caravana_pequena',
];

export const TIPOS_MISSAO_NIVEL_3: readonly TipoMissaoNivel3[] = [
  'chefe_expedicao',
  'coracao_sombrio',
  'ultimo_sobrevivente',
];

export const DIAS_APENAS_NIVEL_1 = 5;
export const DIAS_ATE_NIVEL_3 = 15; // Nível 3 libera no Dia 16
export const LIMITE_ULTIMOS_MODELOS = 5;

/** Raio máximo a partir do centro da vila para uma estação construída contar para a missão. */
export const RAIO_VILA_CONSTRUCAO_MISSAO = 34;

export type StatusMissaoEvento =
  | 'disponivel'
  | 'ativa'
  | 'pronta_entrega'
  | 'concluida_dia'
  | 'desistida_dia'
  | 'falhou_dia';

export type EstadoNpcEscolta = 'esperando' | 'seguindo' | 'entregue' | 'caido';

export interface EstadoEscoltaMissao {
  npcNome: string;
  estado: EstadoNpcEscolta;
  mundoX: number;
  mundoZ: number;
  vida: number;
  vidaMax: number;
  destinoVilaNome: string;
  destinoX: number;
  destinoZ: number;
}

export interface BuffChefeMissao {
  nomeProprio: string;
  multVida: number;
  multDano: number;
  multEscala: number;
}

export interface AreaMapaMissao {
  mundoX: number;
  mundoZ: number;
  raio: number;
  tipoVisual: 'area_laranja' | 'coleta_recurso' | 'item_perdido' | 'outra_vila' | 'chefe' | 'escolta';
  rotulo: string;
}

export interface DadosOutraVila {
  mundoX: number;
  mundoZ: number;
  alturaBase: number;
  nome: string;
  aguaCount: number;
}

export interface CavernaLocalMissao {
  id: string;
  tema: string;
  mundoX: number;
  mundoZ: number;
  limpa?: boolean;
}

export interface RuinaLocalMissao {
  ruinasId: string;
  bauId: string;
  mundoX: number;
  mundoZ: number;
  limpa?: boolean;
}

export interface AcampamentoLocalMissao {
  acampamentoId: string;
  mundoX: number;
  mundoZ: number;
  limpo?: boolean;
}

export interface CristalLocalMissao {
  id: string;
  mundoX: number;
  mundoZ: number;
}

export interface VilaExistenteMissao {
  vilaId: string;
  nome: string;
  mundoX: number;
  mundoZ: number;
  alturaBase?: number;
  biomaId?: string;
}

export interface ContextoLocaisEspeciaisMissao {
  cavernasDisponiveis?: readonly CavernaLocalMissao[];
  ruinasDisponiveis?: readonly RuinaLocalMissao[];
  acampamentosDisponiveis?: readonly AcampamentoLocalMissao[];
  cristaisDisponiveis?: readonly CristalLocalMissao[];
  podeFabricarPicaretaFerro?: boolean;
  /** Estações/itens presentes fisicamente na vila/mundo (ex.: forno_tijolos, fogueira). */
  estacoesPresentes?: ReadonlySet<TipoItemId>;
  /** Vilas já existentes no mundo — missões de entrega/escolta usam estas em vez de gerar novas. */
  vilasExistentes?: readonly VilaExistenteMissao[];
}

export interface MissaoEvento {
  id: string;
  modeloId?: string;
  diaGerada: number;
  nivel: NivelMissaoEvento;
  tipo: TipoMissaoEvento;
  titulo: string;
  historia: string;
  pedidoResumo: string;
  recompensaMoedas: number;
  progresso: number;
  alvo: number;
  itemAlvo?: TipoItemId;
  nomeItemAlvo?: string;
  animalAlvoNome?: string;
  criaturaAlvo?: TipoCriatura;
  nomeCriaturaAlvo?: string;
  acompanhanteCriatura?: { tipo: TipoCriatura; qtd: number };
  biomaAlvoId?: string;
  nomeBiomaAlvo?: string;
  areaMapa?: AreaMapaMissao;
  nomeItemPerdido?: string;
  nomeOutraVila?: string;
  /** ID da vila destino já existente no mundo (quando aplicável). */
  destinoVilaId?: string;
  /** Distância em tiles até a vila destino (para transparência do XP). */
  distanciaVilasTiles?: number;
  /** XP fixo customizado (ex.: 1 XP a cada 20 tiles entre vilas). */
  xpRecompensa?: number;
  /** Tutorial Nível 1 (1..10). */
  tutorialPasso?: number;
  requisitosTutorial?: readonly RequisitoItemTutorial[];
  apoioItens?: ReadonlyArray<{ itemId: TipoItemId; qtd: number }>;
  apoioAviso?: string;
  apoioJaEntregue?: boolean;
  /** Chefe fortalecido de Nível 3. */
  buffChefe?: BuffChefeMissao;
  /** Estado persistente do NPC de resgate / escolta. */
  escolta?: EstadoEscoltaMissao;
  /** ID do local especial vinculado (caverna, ruína, acampamento ou cristal). */
  localEspecialId?: string;
}

export interface EstadoMissoesEvento {
  diaAtual: number;
  horasAcumuladas: number;
  status: StatusMissaoEvento;
  missao: MissaoEvento | null;
  ultimoTipo?: TipoMissaoEvento;
  /** Últimos 5 modelos sorteados para evitar repetição imediata. */
  ultimosModelos?: string[];
  /** Próximo passo do tutorial fixo na vila principal (0..10; >= 10 significa concluído/pulado). */
  tutorialPasso?: number;
  /** Se true, esta vila é a principal (executa tutorial de 10 passos antes das missões normais). */
  ehVilaPrincipal?: boolean;
  /** Resultado cacheado do escaneamento de biomas ao redor da vila. */
  scanBiomas?: ScanBiomasVila | null;
  outraVila?: DadosOutraVila | null;
  /** Contador de missões concluídas/geradas no mesmo dia para variar semente e IDs. */
  sequenciaDia?: number;
}

export interface ResultadoLocalOutraVila {
  mundoX: number;
  mundoZ: number;
  alturaBase: number;
  aguaCount: number;
  spanLajes: number;
  degrausIngremes: number;
  distDaVilaOrigem: number;
}

export interface ResultadoLocalDistante {
  mundoX: number;
  mundoZ: number;
  alturaBase: number;
}

const ESTACOES_NIVEL_1: ReadonlyArray<{
  itemId: TipoItemId;
  nome: string;
  historia: string;
  recompensa: number;
}> = [
  {
    itemId: 'bancada_culinaria',
    nome: 'Bancada Culinária',
    historia:
      'Os moradores estão cansados de comer só pão frio depois do trabalho na horta. Se você montar uma Bancada Culinária aqui na vila, vamos preparar sopas quentinhas para todos!',
    recompensa: 20,
  },
  {
    itemId: 'mesa_artesanato',
    nome: 'Mesa de Artesanato',
    historia:
      'Nossa antiga bancada rachou durante a última chuva forte e ninguém consegue consertar ferramentas. Pode construir e posicionar uma Mesa de Artesanato na vila?',
    recompensa: 18,
  },
  {
    itemId: 'forno_tijolos',
    nome: 'Forno de Tijolos Simples',
    historia:
      'Queremos reforçar os muros das casas com tijolos novos, mas falta um forno por aqui. Construa um Forno de Tijolos Simples na vila e eu pago bem pelo serviço!',
    recompensa: 22,
  },
  {
    itemId: 'forja_cobre',
    nome: 'Forja de Cobre',
    historia:
      'O guarda comentou que as lâminas da vila estão perdendo o fio rápido demais. Se você posicionar uma Forja de Cobre aqui na vila, vai ajudar todo mundo!',
    recompensa: 25,
  },
];

const VENDAS_LOJA_NIVEL_1: ReadonlyArray<{
  itemId: TipoItemId;
  nome: string;
  qtd: number;
  historia: string;
  recompensa: number;
}> = [
  {
    itemId: 'amora_roxa',
    nome: 'Amora Roxa',
    qtd: 6,
    historia:
      'A padaria da vila quer fazer geleia doce para o jantar, mas o estoque da loja zerou. Venda 6 un. de Amora Roxa na Loja da Vila e venha buscar seu pagamento!',
    recompensa: 16,
  },
  {
    itemId: 'cogumelo',
    nome: 'Cogumelo',
    qtd: 6,
    historia:
      'O cozinheiro prometeu um caldo reforçado para os capinadores hoje, só que faltam cogumelos na loja. Venda 6 un. de Cogumelo na Loja da Vila para ajudar!',
    recompensa: 16,
  },
  {
    itemId: 'madeira',
    nome: 'Madeira',
    qtd: 10,
    historia:
      'Estamos reformando as cercas da horta e o mercador precisa de madeira boa no estoque. Venda 10 un. de Madeira na Loja da Vila e eu te recompenso em moedas.',
    recompensa: 15,
  },
  {
    itemId: 'pedra',
    nome: 'Pedra',
    qtd: 10,
    historia:
      'Algumas pedras da borda do poço soltaram e precisamos repor o estoque da loja. Venda 10 un. de Pedra na Loja da Vila e volte falar comigo!',
    recompensa: 15,
  },
  {
    itemId: 'couro',
    nome: 'Couro',
    qtd: 4,
    historia:
      'O sapateiro da vila precisa de couro para remendar botas antes da próxima chuva. Venda 4 un. de Couro na Loja da Vila que eu pago pelo esforço!',
    recompensa: 20,
  },
];

const CACADAS_CARNE_NIVEL_1: ReadonlyArray<{
  animal: string;
  criaturaAlvo: TipoCriatura;
  qtd: number;
  historia: string;
  recompensa: number;
}> = [
  {
    animal: 'javali',
    criaturaAlvo: 'javali',
    qtd: 3,
    historia:
      'Um bando de javalis anda fuçando perto das trilhas e a despensa da vila está quase vazia. Marquei a área laranja no seu mapa — cace os javalis e traga 3 un. de Carne Crua para mim!',
    recompensa: 22,
  },
  {
    animal: 'coelho',
    criaturaAlvo: 'coelho',
    qtd: 3,
    historia:
      'As crianças adoram ensopado de caça no fim da tarde, mas ninguém teve tempo de ir ao campo. Marquei a área laranja no seu mapa — cace coelhos e me traga 3 un. de Carne Crua!',
    recompensa: 19,
  },
  {
    animal: 'vaca',
    criaturaAlvo: 'vaca',
    qtd: 4,
    historia:
      'Precisamos abastecer a cozinha comunitária da vila para os próximos dias. Marquei a área laranja no seu mapa — cace gado selvagem e traga 4 un. de Carne Crua para eu preparar a reserva!',
    recompensa: 24,
  },
  {
    animal: 'galinha',
    criaturaAlvo: 'galinha',
    qtd: 3,
    historia:
      'Nosso estoque de carnes acabou bem antes do esperado. Marquei a área laranja no seu mapa — cace aves e traga 3 un. de Carne Crua aqui para a vila!',
    recompensa: 18,
  },
];

const MONSTROS_FORTES_NIVEL_2: ReadonlyArray<{
  tipo: TipoCriatura;
  nome: string;
  qtd: number;
  historia: string;
  recompensa: number;
}> = [
  {
    tipo: 'troll',
    nome: 'Troll Gigante',
    qtd: 2,
    historia:
      'Viajantes chegaram assustados dizendo que Trolls Gigantes bloquearam a passagem além das colinas. Marquei a região em laranja no seu mapa — derrote-os antes que cheguem à vila!',
    recompensa: 62,
  },
  {
    tipo: 'monstro_pantano',
    nome: 'Monstro do Pântano',
    qtd: 2,
    historia:
      'Criaturas enormes saíram das águas turvas e estão atacando quem passa pela região marcada em laranja no mapa. Elimine esses Monstros do Pântano e a vila vai te recompensar muito bem!',
    recompensa: 58,
  },
  {
    tipo: 'monstro_neves',
    nome: 'Monstro das Neves',
    qtd: 2,
    historia:
      'Monstros das Neves desceram do norte e montaram toca na área marcada em laranja no mapa. Precisamos de alguém corajoso para acabar com eles!',
    recompensa: 56,
  },
  {
    tipo: 'lobisomem_bipe',
    nome: 'Lobisomem Alfa',
    qtd: 2,
    historia:
      'Uivos terríveis têm ecoado longe da praça — Lobisomens Alfa estão rondando a zona laranja do mapa. Se conseguir derrotá-los, pago uma bolsa cheia de moedas!',
    recompensa: 60,
  },
];

const ITENS_PERDIDOS_NIVEL_2: ReadonlyArray<{
  nome: string;
  historia: string;
  recompensa: number;
}> = [
  {
    nome: 'Bússola de Latão do Avô',
    historia:
      'Perdi a Bússola de Latão do meu avô numa expedição muito longe daqui, quando precisei fugir de monstros. Marquei o ponto exato no seu mapa — traga-a de volta e eu pago muito bem!',
    recompensa: 48,
  },
  {
    nome: 'Medalhão Antigo da Vila',
    historia:
      'Um mensageiro derrubou o Medalhão Antigo da Vila em terras distantes e não conseguiu voltar para buscar. Vá até o ponto marcado no mapa, recupere o medalhão e devolva para mim!',
    recompensa: 52,
  },
  {
    nome: 'Diário do Mercador',
    historia:
      'O mercador perdeu seu Diário de Rotas numa viagem longa e lá estão todas as anotações de comércio. Recupere o diário no local distante marcado no mapa e traga aqui!',
    recompensa: 50,
  },
];

const NOMES_OUTRA_VILA: readonly string[] = [
  'Vila do Horizonte',
  'Aldeia da Colina',
  'Vila das Brumas',
  'Aldeia do Vale',
];

const BIOMAS_PREFERIDOS_OUTRA_VILA = new Set<string>([
  'planicie',
  'pradaria_florida',
  'floresta_temperada',
  'savana',
]);

const BIOMAS_PENALIZADOS_OUTRA_VILA = new Set<string>([
  'pantano',
  'manguezal',
  'geleira',
  'pico_alpino',
  'terras_vulcanicas',
]);

export const NIVEL_VILA_MISSAO_NIVEL_2 = 4;
export const NIVEL_VILA_MISSAO_NIVEL_3 = 7;

/**
 * Retorna o nível máximo permitido para o dia informado:
 * - Dias 1..5: Nível 1
 * - Dias 6..15: Nível 2
 * - Dia 16+: Nível 3
 */
export function nivelMaximoParaDia(diaAtual: number): NivelMissaoEvento {
  if (diaAtual <= DIAS_APENAS_NIVEL_1) return 1;
  if (diaAtual <= DIAS_ATE_NIVEL_3) return 2;
  return 3;
}

/**
 * Retorna o nível máximo permitido considerando tanto os dias de jogo quanto o nível da vila:
 * - Vila nível 4+ libera missões de Nível 2 independentemente do dia.
 * - Vila nível 7+ libera missões de Nível 3 independentemente do dia.
 */
export function nivelMaximoMissao(diaAtual: number, nivelVila = 1): NivelMissaoEvento {
  const nVila = Math.max(1, Math.floor(Number.isFinite(nivelVila) ? nivelVila : 1));
  const porDia = nivelMaximoParaDia(diaAtual);
  const porVila: NivelMissaoEvento =
    nVila >= NIVEL_VILA_MISSAO_NIVEL_3
      ? 3
      : nVila >= NIVEL_VILA_MISSAO_NIVEL_2
        ? 2
        : 1;
  return (porVila > porDia ? porVila : porDia) as NivelMissaoEvento;
}

function registrarModeloRecente(
  ultimos: readonly string[] | undefined,
  modeloId: string | undefined,
): string[] {
  const base = Array.isArray(ultimos) ? [...ultimos] : [];
  if (!modeloId) return base.slice(-LIMITE_ULTIMOS_MODELOS);
  const filtrado = base.filter((m) => m !== modeloId);
  filtrado.push(modeloId);
  return filtrado.slice(-LIMITE_ULTIMOS_MODELOS);
}

function ehTileAguaChunk(dados: DadosChunkPuro, lx: number, lz: number): boolean {
  const i = lz * TAMANHO_CHUNK + lx;
  if (dados.tipoAgua[i] !== AGUA_NENHUMA) return true;
  const def = LISTA_TILES[dados.tile[i]];
  return Boolean(!def || def.ehAgua || !def.andavel);
}

export function garantirAreaMissaoCacada(
  missao: MissaoEvento,
  _seed: string,
  vilaMundoX: number,
  vilaMundoZ: number,
  parametros?: ParametrosGeracao,
): MissaoEvento {
  if (missao.tipo !== 'trazer_carne') return missao;
  const spec =
    CACADAS_CARNE_NIVEL_1.find((c) => c.animal === missao.animalAlvoNome) ??
    CACADAS_CARNE_NIVEL_1[0];
  const nomeCap = spec.animal.charAt(0).toUpperCase() + spec.animal.slice(1);
  if (missao.areaMapa && missao.criaturaAlvo) return missao;
  const loc = escolherLocalSecoDistanteNoMundo(
    parametros,
    vilaMundoX,
    vilaMundoZ,
    48,
    92,
    'dia-' + missao.diaGerada + '-cacada-' + spec.animal,
    4,
  );
  return {
    ...missao,
    criaturaAlvo: missao.criaturaAlvo ?? spec.criaturaAlvo,
    nomeCriaturaAlvo: missao.nomeCriaturaAlvo ?? nomeCap,
    areaMapa: missao.areaMapa ?? {
      mundoX: loc.mundoX,
      mundoZ: loc.mundoZ,
      raio: 16,
      tipoVisual: 'area_laranja',
      rotulo: nomeCap + ' (Caçada)',
    },
  };
}

export function garantirAreaMissaoColeta(
  missao: MissaoEvento,
  seed: string,
  vilaMundoX: number,
  vilaMundoZ: number,
  parametros?: ParametrosGeracao,
): MissaoEvento {
  if (missao.tipo === 'trazer_carne') {
    return garantirAreaMissaoCacada(missao, seed, vilaMundoX, vilaMundoZ, parametros);
  }
  if (missao.areaMapa) return missao;
  if (missao.tipo === 'coletar_argila_rio') {
    const loc = escolherLocalBeiraRioNoMundo(
      parametros,
      vilaMundoX,
      vilaMundoZ,
      16,
      128,
      'dia-' + missao.diaGerada + '-argila-rio',
    );
    return {
      ...missao,
      areaMapa: {
        mundoX: loc.mundoX,
        mundoZ: loc.mundoZ,
        raio: 16,
        tipoVisual: 'coleta_recurso',
        rotulo: 'Argila (Beira do Rio)',
      },
    };
  }
  if (missao.tipo === 'vender_loja' && missao.itemAlvo) {
    const nome = missao.nomeItemAlvo ?? missao.itemAlvo;
    const loc = escolherLocalRecursoNoMundo(
      parametros,
      missao.itemAlvo,
      vilaMundoX,
      vilaMundoZ,
      'dia-' + missao.diaGerada + '-recurso-' + missao.itemAlvo,
    );
    return {
      ...missao,
      areaMapa: {
        mundoX: loc.mundoX,
        mundoZ: loc.mundoZ,
        raio: 16,
        tipoVisual: 'coleta_recurso',
        rotulo: nome + ' (Coleta)',
      },
    };
  }
  return missao;
}

export function escolherLocalSecoDistanteNoMundo(
  parametros: ParametrosGeracao | undefined,
  origemMundoX: number,
  origemMundoZ: number,
  distMin: number,
  distMax: number,
  seedSal: string,
  raioCheck = 4,
): ResultadoLocalDistante {
  const rng = mulberry32(hashSeed((parametros?.seed ?? 'mundo') + '::' + seedSal));
  const angBase = rng() * Math.PI * 2;

  if (!parametros) {
    const dist = (distMin + distMax) * 0.5;
    return {
      mundoX: Math.round(origemMundoX + Math.cos(angBase) * dist),
      mundoZ: Math.round(origemMundoZ + Math.sin(angBase) * dist),
      alturaBase: 1.5,
    };
  }

  const seedNum = hashSeed(parametros.seed);
  const ctx = criarContextoGeracaoMundo(parametros.seed, seedNum, parametros);
  const cacheChunks = new Map<string, DadosChunkPuro>();
  const obterChunk = (cx: number, cz: number): DadosChunkPuro => {
    const chave = cx + ',' + cz;
    let c = cacheChunks.get(chave);
    if (!c) {
      c = gerarDadosChunkPuro(cx, cz, 0, parametros, ctx);
      cacheChunks.set(chave, c);
    }
    return c;
  };
  const lerTile = (gx: number, gz: number) => {
    const cx = Math.floor(gx / TAMANHO_CHUNK);
    const cz = Math.floor(gz / TAMANHO_CHUNK);
    const c = obterChunk(cx, cz);
    const lx = gx - cx * TAMANHO_CHUNK;
    const lz = gz - cz * TAMANHO_CHUNK;
    const i = lz * TAMANHO_CHUNK + lx;
    return {
      agua: ehTileAguaChunk(c, lx, lz),
      laje: c.lajes[i],
    };
  };

  let melhor: ResultadoLocalDistante | null = null;
  let melhorAgua = Infinity;

  const tentativas = 28;
  for (let t = 0; t < tentativas; t++) {
    const ang = angBase + (t / tentativas) * Math.PI * 2 + (rng() - 0.5) * 0.2;
    const dist = distMin + rng() * (distMax - distMin);
    const gx = Math.round(
      Math.max(MUNDO_MIN_X + 48, Math.min(MUNDO_MAX_X - 48, origemMundoX + Math.cos(ang) * dist)),
    );
    const gz = Math.round(
      Math.max(MUNDO_MIN_Z + 48, Math.min(MUNDO_MAX_Z - 48, origemMundoZ + Math.sin(ang) * dist)),
    );
    const centro = lerTile(gx, gz);
    if (centro.agua && melhorAgua === 0) continue;

    let aguaCount = centro.agua ? 1 : 0;
    for (let dz = -raioCheck; dz <= raioCheck; dz += 2) {
      for (let dx = -raioCheck; dx <= raioCheck; dx += 2) {
        if (dx * dx + dz * dz > raioCheck * raioCheck) continue;
        if (lerTile(gx + dx, gz + dz).agua) aguaCount++;
      }
    }

    if (aguaCount < melhorAgua) {
      melhorAgua = aguaCount;
      melhor = {
        mundoX: gx + 0.5,
        mundoZ: gz + 0.5,
        alturaBase: alturaNaLaje(Math.max(0.5, centro.laje * ALTURA_LAJE)),
      };
      if (aguaCount === 0) return melhor;
    }
  }

  return (
    melhor ?? {
      mundoX: Math.round(origemMundoX + Math.cos(angBase) * ((distMin + distMax) * 0.5)) + 0.5,
      mundoZ: Math.round(origemMundoZ + Math.sin(angBase) * ((distMin + distMax) * 0.5)) + 0.5,
      alturaBase: 1.5,
    }
  );
}

const BIOMAS_RECURSO_MISSAO: Partial<Record<TipoItemId, ReadonlySet<number>>> = {
  cogumelo: new Set([0, 1, 5, 6, 9, 10, 13]),
  amora_roxa: new Set([0, 1, 4, 9, 20]),
  madeira: new Set([0, 1, 6, 9, 10, 14, 23]),
  pedra: new Set([3, 7, 15, 16, 17, 21, 22]),
  couro: new Set([0, 2, 4, 15, 20]),
};

export function escolherLocalBeiraRioNoMundo(
  parametros: ParametrosGeracao | undefined,
  origemMundoX: number,
  origemMundoZ: number,
  distMin = 16,
  distMax = 128,
  seedSal = 'argila-rio',
): ResultadoLocalDistante {
  const rng = mulberry32(hashSeed((parametros?.seed ?? 'mundo') + '::' + seedSal));
  const angBase = rng() * Math.PI * 2;

  if (!parametros) {
    const dist = Math.min(distMax, Math.max(distMin, 34));
    return {
      mundoX: Math.round(origemMundoX + Math.cos(angBase) * dist) + 0.5,
      mundoZ: Math.round(origemMundoZ + Math.sin(angBase) * dist) + 0.5,
      alturaBase: 1.5,
    };
  }

  const seedNum = hashSeed(parametros.seed);
  const ctx = criarContextoGeracaoMundo(parametros.seed, seedNum, parametros);
  const cacheChunks = new Map<string, DadosChunkPuro>();
  const obterChunk = (cx: number, cz: number): DadosChunkPuro => {
    const chave = cx + ',' + cz;
    let c = cacheChunks.get(chave);
    if (!c) {
      c = gerarDadosChunkPuro(cx, cz, 0, parametros, ctx);
      cacheChunks.set(chave, c);
    }
    return c;
  };
  const lerTile = (gx: number, gz: number) => {
    const cx = Math.floor(gx / TAMANHO_CHUNK);
    const cz = Math.floor(gz / TAMANHO_CHUNK);
    const c = obterChunk(cx, cz);
    const lx = gx - cx * TAMANHO_CHUNK;
    const lz = gz - cz * TAMANHO_CHUNK;
    const i = lz * TAMANHO_CHUNK + lx;
    return {
      agua: ehTileAguaChunk(c, lx, lz),
      tipoAgua: c.tipoAgua[i],
      laje: c.lajes[i],
    };
  };

  let melhor: ResultadoLocalDistante | null = null;
  let melhorScore = -Infinity;

  const passoAnel = 8;
  for (let raio = distMin; raio <= distMax; raio += passoAnel) {
    const amostras = Math.max(16, Math.min(48, Math.round((Math.PI * 2 * raio) / 6)));
    for (let k = 0; k < amostras; k++) {
      const ang = angBase + (k / amostras) * Math.PI * 2;
      const gx = Math.round(origemMundoX + Math.cos(ang) * raio);
      const gz = Math.round(origemMundoZ + Math.sin(ang) * raio);
      if (
        gx < MUNDO_MIN_X + 24 ||
        gx > MUNDO_MAX_X - 24 ||
        gz < MUNDO_MIN_Z + 24 ||
        gz > MUNDO_MAX_Z - 24
      ) {
        continue;
      }
      const centro = lerTile(gx, gz);
      if (centro.agua) continue;

      let prioridadeAgua = 0;
      const vizinhos = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [2, 0],
        [-2, 0],
        [0, 2],
        [0, -2],
        [3, 0],
        [-3, 0],
        [0, 3],
        [0, -3],
      ];
      for (let vi = 0; vi < vizinhos.length; vi++) {
        const t = lerTile(gx + vizinhos[vi][0], gz + vizinhos[vi][1]);
        if (!t.agua) continue;
        const pertoBonus = vi < 4 ? 20 : vi < 8 ? 10 : 0;
        let p = 100;
        if (t.tipoAgua === AGUA_RIO) p = 300;
        else if (t.tipoAgua === AGUA_FOZ || t.tipoAgua === AGUA_LAGOA || t.tipoAgua === AGUA_OASIS) p = 220;
        prioridadeAgua = Math.max(prioridadeAgua, p + pertoBonus);
      }

      if (prioridadeAgua <= 0) continue;
      const score = prioridadeAgua - raio * 0.5;
      if (score > melhorScore) {
        melhorScore = score;
        melhor = {
          mundoX: gx + 0.5,
          mundoZ: gz + 0.5,
          alturaBase: alturaNaLaje(Math.max(0.5, centro.laje * ALTURA_LAJE)),
        };
        if (prioridadeAgua >= 310 && raio <= 64) {
          return melhor;
        }
      }
    }
    if (melhor && melhorScore >= 240) return melhor;
  }

  return melhor ?? escolherLocalSecoDistanteNoMundo(parametros, origemMundoX, origemMundoZ, 26, 56, seedSal, 3);
}

export function escolherLocalRecursoNoMundo(
  parametros: ParametrosGeracao | undefined,
  itemId: TipoItemId,
  origemMundoX: number,
  origemMundoZ: number,
  seedSal: string,
): ResultadoLocalDistante {
  const rng = mulberry32(hashSeed((parametros?.seed ?? 'mundo') + '::' + seedSal));
  const angBase = rng() * Math.PI * 2;
  const distMin = 28;
  const distMax = 96;

  if (!parametros) {
    const dist = 42 + rng() * 24;
    return {
      mundoX: Math.round(origemMundoX + Math.cos(angBase) * dist) + 0.5,
      mundoZ: Math.round(origemMundoZ + Math.sin(angBase) * dist) + 0.5,
      alturaBase: 1.5,
    };
  }

  const preferidos = BIOMAS_RECURSO_MISSAO[itemId];
  const seedNum = hashSeed(parametros.seed);
  const ctx = criarContextoGeracaoMundo(parametros.seed, seedNum, parametros);
  const cacheChunks = new Map<string, DadosChunkPuro>();
  const obterChunk = (cx: number, cz: number): DadosChunkPuro => {
    const chave = cx + ',' + cz;
    let c = cacheChunks.get(chave);
    if (!c) {
      c = gerarDadosChunkPuro(cx, cz, 0, parametros, ctx);
      cacheChunks.set(chave, c);
    }
    return c;
  };
  const lerTile = (gx: number, gz: number) => {
    const cx = Math.floor(gx / TAMANHO_CHUNK);
    const cz = Math.floor(gz / TAMANHO_CHUNK);
    const c = obterChunk(cx, cz);
    const lx = gx - cx * TAMANHO_CHUNK;
    const lz = gz - cz * TAMANHO_CHUNK;
    const i = lz * TAMANHO_CHUNK + lx;
    return {
      agua: ehTileAguaChunk(c, lx, lz),
      laje: c.lajes[i],
      biomaIdx: c.bioma[i],
    };
  };

  let melhor: ResultadoLocalDistante | null = null;
  let melhorScore = -Infinity;

  const tentativas = 36;
  for (let t = 0; t < tentativas; t++) {
    const ang = angBase + (t / tentativas) * Math.PI * 2 + (rng() - 0.5) * 0.15;
    const dist = distMin + ((t % 3) / 2) * (distMax - distMin) * 0.85 + rng() * 10;
    const gx = Math.round(
      Math.max(MUNDO_MIN_X + 32, Math.min(MUNDO_MAX_X - 32, origemMundoX + Math.cos(ang) * dist)),
    );
    const gz = Math.round(
      Math.max(MUNDO_MIN_Z + 32, Math.min(MUNDO_MAX_Z - 32, origemMundoZ + Math.sin(ang) * dist)),
    );
    const centro = lerTile(gx, gz);
    if (centro.agua) continue;

    let score = 0;
    if (preferidos?.has(centro.biomaIdx)) {
      score += 200;
    }
    if (itemId === 'pedra') {
      score += Math.min(40, centro.laje * 1.5);
    }
    score -= Math.abs(dist - 52) * 0.35;

    if (score > melhorScore) {
      melhorScore = score;
      melhor = {
        mundoX: gx + 0.5,
        mundoZ: gz + 0.5,
        alturaBase: alturaNaLaje(Math.max(0.5, centro.laje * ALTURA_LAJE)),
      };
      if (score >= 190) return melhor;
    }
  }

  return melhor ?? escolherLocalSecoDistanteNoMundo(parametros, origemMundoX, origemMundoZ, 30, 72, seedSal, 3);
}

export function escolherLocalOutraVilaNoMundo(
  parametros: ParametrosGeracao | undefined,
  vilaOrigemMundoX: number,
  vilaOrigemMundoZ: number,
  distMin = 180,
  distMax = 280,
  seedSal = 'outra-vila-v1',
): ResultadoLocalOutraVila {
  const rng = mulberry32(hashSeed((parametros?.seed ?? 'mundo') + '::' + seedSal));
  const angBase = rng() * Math.PI * 2;

  if (!parametros) {
    const dist = (distMin + distMax) * 0.5;
    const mx = Math.round(vilaOrigemMundoX + Math.cos(angBase) * dist) + 0.5;
    const mz = Math.round(vilaOrigemMundoZ + Math.sin(angBase) * dist) + 0.5;
    return {
      mundoX: mx,
      mundoZ: mz,
      alturaBase: 1.5,
      aguaCount: 0,
      spanLajes: 1,
      degrausIngremes: 0,
      distDaVilaOrigem: Math.hypot(mx - vilaOrigemMundoX, mz - vilaOrigemMundoZ),
    };
  }

  const seedNum = hashSeed(parametros.seed);
  const ctx = criarContextoGeracaoMundo(parametros.seed, seedNum, parametros);
  const cacheChunks = new Map<string, DadosChunkPuro>();
  const obterChunk = (cx: number, cz: number): DadosChunkPuro => {
    const chave = cx + ',' + cz;
    let c = cacheChunks.get(chave);
    if (!c) {
      c = gerarDadosChunkPuro(cx, cz, 0, parametros, ctx);
      cacheChunks.set(chave, c);
    }
    return c;
  };
  const lerTile = (gx: number, gz: number) => {
    const cx = Math.floor(gx / TAMANHO_CHUNK);
    const cz = Math.floor(gz / TAMANHO_CHUNK);
    const c = obterChunk(cx, cz);
    const lx = gx - cx * TAMANHO_CHUNK;
    const lz = gz - cz * TAMANHO_CHUNK;
    const i = lz * TAMANHO_CHUNK + lx;
    return {
      agua: ehTileAguaChunk(c, lx, lz),
      laje: c.lajes[i],
      biomaId: LISTA_BIOMAS[c.bioma[i]]?.id ?? 'planicie',
    };
  };

  const raioCheck = RAIO_CHECAGEM_VILA;
  const r2 = raioCheck * raioCheck;
  let melhor: ResultadoLocalOutraVila | null = null;
  let melhorCusto = Infinity;
  let achouSeco = false;

  const raios = [distMin + 20, (distMin + distMax) * 0.5, distMax - 18];
  const direcoes = 18;

  for (let ri = 0; ri < raios.length; ri++) {
    const dist = raios[ri];
    for (let di = 0; di < direcoes; di++) {
      const ang = angBase + (di / direcoes) * Math.PI * 2 + ri * 0.17;
      const gx = Math.round(vilaOrigemMundoX + Math.cos(ang) * dist);
      const gz = Math.round(vilaOrigemMundoZ + Math.sin(ang) * dist);
      if (
        gx < MUNDO_MIN_X + raioCheck + 16 ||
        gx > MUNDO_MAX_X - raioCheck - 16 ||
        gz < MUNDO_MIN_Z + raioCheck + 16 ||
        gz > MUNDO_MAX_Z - raioCheck - 16
      ) {
        continue;
      }

      const centro = lerTile(gx, gz);
      let aguaRapida = centro.agua ? 4 : 0;
      for (const r of [12, 20, raioCheck - 1]) {
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          const tx = Math.round(gx + Math.cos(a) * r);
          const tz = Math.round(gz + Math.sin(a) * r);
          if (lerTile(tx, tz).agua) aguaRapida++;
        }
      }
      if (achouSeco && aguaRapida > 0) continue;

      let aguaCount = 0;
      let minLaje = centro.laje;
      let maxLaje = centro.laje;
      let somaDesvio = 0;
      let degrausIngremes = 0;
      let totalTiles = 0;

      for (let dz = -raioCheck; dz <= raioCheck; dz++) {
        for (let dx = -raioCheck; dx <= raioCheck; dx++) {
          if (dx * dx + dz * dz > r2) continue;
          const t = lerTile(gx + dx, gz + dz);
          totalTiles++;
          if (t.agua) aguaCount++;
          if (t.laje < minLaje) minLaje = t.laje;
          if (t.laje > maxLaje) maxLaje = t.laje;
          somaDesvio += Math.abs(t.laje - centro.laje);
          if (dx < raioCheck) {
            const tx = lerTile(gx + dx + 1, gz + dz);
            if (Math.abs(tx.laje - t.laje) >= 3) degrausIngremes++;
          }
          if (dz < raioCheck) {
            const tz = lerTile(gx + dx, gz + dz + 1);
            if (Math.abs(tz.laje - t.laje) >= 3) degrausIngremes++;
          }
        }
      }

      if (aguaCount === 0) achouSeco = true;
      const spanLajes = Math.max(0, maxLaje - minLaje);
      const mediaDesvio = totalTiles > 0 ? somaDesvio / totalTiles : 0;
      const bonusBioma = BIOMAS_PREFERIDOS_OUTRA_VILA.has(centro.biomaId)
        ? -14
        : BIOMAS_PENALIZADOS_OUTRA_VILA.has(centro.biomaId)
          ? 28
          : 0;
      const custo =
        aguaCount * 10000 +
        degrausIngremes * 65 +
        spanLajes * 10 +
        mediaDesvio * 16 +
        bonusBioma;

      if (custo < melhorCusto) {
        melhorCusto = custo;
        const mx = gx + 0.5;
        const mz = gz + 0.5;
        melhor = {
          mundoX: mx,
          mundoZ: mz,
          alturaBase: alturaNaLaje(Math.max(0.5, centro.laje * ALTURA_LAJE)),
          aguaCount,
          spanLajes,
          degrausIngremes,
          distDaVilaOrigem: Math.hypot(mx - vilaOrigemMundoX, mz - vilaOrigemMundoZ),
        };
        if (aguaCount === 0 && degrausIngremes === 0 && spanLajes <= 6) {
          return melhor;
        }
      }
    }
  }

  return (
    melhor ?? {
      mundoX: Math.round(vilaOrigemMundoX + Math.cos(angBase) * distMin) + 0.5,
      mundoZ: Math.round(vilaOrigemMundoZ + Math.sin(angBase) * distMin) + 0.5,
      alturaBase: 1.5,
      aguaCount: 0,
      spanLajes: 0,
      degrausIngremes: 0,
      distDaVilaOrigem: distMin,
    }
  );
}

/** Cria uma missão do tutorial fixo de 10 passos (apenas vila principal). */
export function criarMissaoTutorialPasso(
  passoIdx: number,
  diaAtual: number,
  biomaVilaId: string,
): MissaoEvento | null {
  const spec = PASSOS_TUTORIAL_VILA[passoIdx];
  if (!spec) return null;

  let apoioItens: ReadonlyArray<{ itemId: TipoItemId; qtd: number }> | undefined;
  let apoioAviso: string | undefined;
  if (spec.apoioBiomaEscasso) {
    if (
      (spec.apoioBiomaEscasso.tipo === 'madeira' && biomaEscassoEmMadeira(biomaVilaId)) ||
      (spec.apoioBiomaEscasso.tipo === 'argila' && biomaEscassoEmArgila(biomaVilaId))
    ) {
      apoioItens = spec.apoioBiomaEscasso.itens;
      apoioAviso = spec.apoioBiomaEscasso.aviso;
    }
  }

  return {
    id: `tut-p${spec.passo}-d${diaAtual}`,
    modeloId: spec.modeloId,
    diaGerada: diaAtual,
    nivel: 1,
    tipo: 'tutorial_vila',
    titulo: `${spec.passo}/10 · ${spec.titulo}`,
    historia: spec.historia,
    pedidoResumo: spec.pedidoResumo,
    recompensaMoedas: spec.recompensaMoedas,
    progresso: 0,
    alvo: spec.requisitos.length,
    tutorialPasso: spec.passo,
    requisitosTutorial: spec.requisitos,
    apoioItens,
    apoioAviso,
    apoioJaEntregue: false,
  };
}

/** Verifica quantas unidades de um item o jogador possui (mochila + equipado + estações na vila). */
export function contarPosseParaRequisitoTutorial(
  req: RequisitoItemTutorial,
  inventario: EstadoInventario,
  estacoesPresentes?: ReadonlySet<TipoItemId>,
): number {
  if (req.somenteNaVila || ehItemPosicionavelConstrucao(req.itemId)) {
    return estacoesPresentes?.has(req.itemId) ? req.qtd : 0;
  }
  let total = contarItemNaMochila(inventario, req.itemId);
  if (estacoesPresentes?.has(req.itemId)) {
    total = Math.max(total, req.qtd);
  }
  const eq = inventario.equipados;
  if (eq.arma === req.itemId || eq.escudo === req.itemId || eq.elmo === req.itemId || eq.armadura === req.itemId || eq.botas === req.itemId) {
    total = Math.max(total, 1);
  }
  for (const ab of inventario.armasAB) {
    if (ab === req.itemId) total = Math.max(total, 1);
  }
  return total;
}

/** Verifica se todos os requisitos da missão de tutorial já foram cumpridos. */
export function requisitosTutorialAtendidos(
  missao: MissaoEvento,
  inventario?: EstadoInventario,
  estacoesPresentes?: ReadonlySet<TipoItemId>,
): boolean {
  if (missao.tipo !== 'tutorial_vila' || !missao.requisitosTutorial || !inventario) {
    return false;
  }
  return missao.requisitosTutorial.every(
    (req) => contarPosseParaRequisitoTutorial(req, inventario, estacoesPresentes) >= req.qtd,
  );
}

function garantirScanBiomas(
  parametros: ParametrosGeracao | undefined,
  vilaMundoX: number,
  vilaMundoZ: number,
  scanExistente?: ScanBiomasVila | null,
): ScanBiomasVila {
  if (scanExistente && scanExistente.versaoScan === VERSAO_SCAN_BIOMAS_VILA) {
    return scanExistente;
  }
  return escanearBiomasAoRedorVila(parametros, vilaMundoX, vilaMundoZ, 'planicie');
}

function escolherItem<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

/** Calcula o XP de uma missão entre duas vilas: 1 XP a cada 20 tiles de distância (mínimo 1). */
export function calcularXpDistanciaVilas(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
): number {
  const dist = Math.hypot(x2 - x1, z2 - z1);
  return Math.max(1, Math.floor(dist / 20));
}

/** Escolhe uma vila já existente diferente da vila de origem (distância >= 40 tiles). */
export function escolherVilaExistenteParaMissao(
  vilasExistentes: readonly VilaExistenteMissao[] | undefined,
  vilaOrigemX: number,
  vilaOrigemZ: number,
  rng: () => number,
): VilaExistenteMissao | null {
  if (!vilasExistentes || vilasExistentes.length === 0) return null;
  const candidatas = vilasExistentes.filter(
    (v) => Math.hypot(v.mundoX - vilaOrigemX, v.mundoZ - vilaOrigemZ) >= 40,
  );
  if (candidatas.length === 0) return null;
  return escolherItem(candidatas, rng);
}

function resolverOutraVilaExistenteOuFallback(
  vilasExistentes: readonly VilaExistenteMissao[] | undefined,
  outraVilaExistente: DadosOutraVila | null | undefined,
  parametros: ParametrosGeracao | undefined,
  vilaMundoX: number,
  vilaMundoZ: number,
  diaAtual: number,
  rng: () => number,
): { outraVila: DadosOutraVila; foiGerada: boolean; destinoVilaId?: string; distTiles: number; xpDistancia: number } {
  const existente = escolherVilaExistenteParaMissao(vilasExistentes, vilaMundoX, vilaMundoZ, rng);
  if (existente) {
    const distTiles = Math.round(Math.hypot(existente.mundoX - vilaMundoX, existente.mundoZ - vilaMundoZ));
    return {
      outraVila: {
        mundoX: existente.mundoX,
        mundoZ: existente.mundoZ,
        alturaBase: existente.alturaBase ?? 2,
        nome: existente.nome,
        aguaCount: 0,
      },
      foiGerada: false,
      destinoVilaId: existente.vilaId,
      distTiles,
      xpDistancia: calcularXpDistanciaVilas(vilaMundoX, vilaMundoZ, existente.mundoX, existente.mundoZ),
    };
  }
  if (outraVilaExistente) {
    const distTiles = Math.round(Math.hypot(outraVilaExistente.mundoX - vilaMundoX, outraVilaExistente.mundoZ - vilaMundoZ));
    return {
      outraVila: outraVilaExistente,
      foiGerada: false,
      distTiles,
      xpDistancia: calcularXpDistanciaVilas(vilaMundoX, vilaMundoZ, outraVilaExistente.mundoX, outraVilaExistente.mundoZ),
    };
  }
  const localOutra = escolherLocalOutraVilaNoMundo(
    parametros,
    vilaMundoX,
    vilaMundoZ,
    180,
    280,
    'outra-vila-d' + diaAtual,
  );
  const nomeVila = escolherItem(NOMES_OUTRA_VILA, rng);
  const distTiles = Math.round(Math.hypot(localOutra.mundoX - vilaMundoX, localOutra.mundoZ - vilaMundoZ));
  return {
    outraVila: {
      mundoX: localOutra.mundoX,
      mundoZ: localOutra.mundoZ,
      alturaBase: localOutra.alturaBase,
      nome: nomeVila,
      aguaCount: localOutra.aguaCount,
    },
    foiGerada: true,
    distTiles,
    xpDistancia: calcularXpDistanciaVilas(vilaMundoX, vilaMundoZ, localOutra.mundoX, localOutra.mundoZ),
  };
}

/** Calcula os candidatos válidos de Nível 3 a partir dos biomas vizinhos escaneados e locais especiais. */
function listarCandidatosNivel3(
  scan: ScanBiomasVila,
  contextoLocais?: ContextoLocaisEspeciaisMissao,
): Array<
  | { tipo: 'chefe_expedicao'; modeloId: string; biomaId: string; nomeBioma: string; refX: number; refZ: number; specIdx: number }
  | { tipo: 'coracao_sombrio'; modeloId: string; cristal: CristalLocalMissao }
  | { tipo: 'ultimo_sobrevivente'; modeloId: string; caverna?: CavernaLocalMissao; ruina?: RuinaLocalMissao }
> {
  const out: Array<
    | { tipo: 'chefe_expedicao'; modeloId: string; biomaId: string; nomeBioma: string; refX: number; refZ: number; specIdx: number }
    | { tipo: 'coracao_sombrio'; modeloId: string; cristal: CristalLocalMissao }
    | { tipo: 'ultimo_sobrevivente'; modeloId: string; caverna?: CavernaLocalMissao; ruina?: RuinaLocalMissao }
  > = [];

  for (const viz of scan.biomasVizinhos) {
    const grandes = filtrarCriaturasGrandesParaBioma(viz.biomaId);
    for (let i = 0; i < CHEFES_NIVEL_3.length; i++) {
      const spec = CHEFES_NIVEL_3[i];
      if (!grandes.includes(spec.criatura)) continue;
      if (spec.biomasPreferidos && !spec.biomasPreferidos.includes(viz.biomaId)) continue;
      out.push({
        tipo: 'chefe_expedicao',
        modeloId: spec.modeloId,
        biomaId: viz.biomaId,
        nomeBioma: viz.nome,
        refX: viz.refMundoX,
        refZ: viz.refMundoZ,
        specIdx: i,
      });
    }
  }

  // Coração Sombrio: só oferece se já houver cristal ativo E o jogador puder fabricar picareta de ferro
  if (
    contextoLocais?.podeFabricarPicaretaFerro &&
    contextoLocais.cristaisDisponiveis &&
    contextoLocais.cristaisDisponiveis.length > 0
  ) {
    out.push({
      tipo: 'coracao_sombrio',
      modeloId: 'n3_coracao_sombrio',
      cristal: contextoLocais.cristaisDisponiveis[0],
    });
  }

  // O Último Sobrevivente: resgate em caverna ou ruína já existente no mundo
  const cavs = (contextoLocais?.cavernasDisponiveis ?? []).filter((c) => !c.limpa);
  const ruinas = (contextoLocais?.ruinasDisponiveis ?? []).filter((r) => !r.limpa);
  if (cavs.length > 0 || ruinas.length > 0) {
    out.push({
      tipo: 'ultimo_sobrevivente',
      modeloId: 'n3_ultimo_sobrevivente',
      caverna: cavs[0],
      ruina: ruinas[0],
    });
  }

  return out;
}

export interface OpcoesGerarMissao {
  ultimoTipo?: TipoMissaoEvento;
  ultimosModelos?: readonly string[];
  parametros?: ParametrosGeracao;
  outraVilaExistente?: DadosOutraVila | null;
  tipoForcado?: TipoMissaoEvento;
  scanBiomas?: ScanBiomasVila | null;
  contextoLocais?: ContextoLocaisEspeciaisMissao;
  ehVilaPrincipal?: boolean;
  tutorialPasso?: number;
  sequenciaDia?: number;
  /** Nível atual da vila (4+ libera Nível 2; 7+ libera Nível 3). */
  nivelVila?: number;
}

/**
 * Sorteia uma Missão de Evento respeitando:
 * - Regras dos 3 níveis (Dia 1 / Dia 6 / Dia 16)
 * - Escaneamento de biomas (criaturas e recursos reais do bioma)
 * - Disponibilidade de locais especiais (caverna, ruína, acampamento, cristal)
 * - Não repetição dos últimos 5 modelos da vila
 */
export function gerarMissaoEventoParaDia(
  diaAtual: number,
  seed: string,
  vilaMundoX: number,
  vilaMundoZ: number,
  ultimoTipo?: TipoMissaoEvento,
  parametros?: ParametrosGeracao,
  outraVilaExistente?: DadosOutraVila | null,
  tipoForcado?: TipoMissaoEvento,
  extras?: Omit<OpcoesGerarMissao, 'ultimoTipo' | 'parametros' | 'outraVilaExistente' | 'tipoForcado'>,
): { missao: MissaoEvento; outraVilaGerada?: DadosOutraVila; scanBiomas: ScanBiomasVila } {
  const seqDia = Math.max(0, Math.floor(extras?.sequenciaDia ?? 0));
  const sufixoSeq = seqDia > 0 ? '::seq-' + seqDia : '';
  const rng = mulberry32(hashSeed(seed + '::missao-evento::dia-' + diaAtual + sufixoSeq));
  const scan = garantirScanBiomas(parametros, vilaMundoX, vilaMundoZ, extras?.scanBiomas);
  const biomaVila = scan.biomaVila;
  const nomeBiomaVila = scan.nomeBiomaVila;
  const ultimosSet = new Set(extras?.ultimosModelos ?? []);
  const ctxLocais = extras?.contextoLocais;

  // Tutorial fixo de 10 passos (somente na vila principal quando não for tipoForcado)
  const ehPrincipal = extras?.ehVilaPrincipal ?? false;
  const tutPasso = extras?.tutorialPasso ?? 0;
  if (!tipoForcado && ehPrincipal && tutPasso < PASSOS_TUTORIAL_VILA.length) {
    const mTut = criarMissaoTutorialPasso(tutPasso, diaAtual, biomaVila);
    if (mTut) {
      return { missao: mTut, scanBiomas: scan };
    }
  }

  const nivelMax = nivelMaximoMissao(diaAtual, extras?.nivelVila ?? 1);

  // Escolha de nível e tipo
  let tipo: TipoMissaoEvento;
  let escolhaNivel3: ReturnType<typeof listarCandidatosNivel3>[number] | null = null;

  if (tipoForcado) {
    tipo = tipoForcado;
  } else {
    const roll = rng();
    const querNivel3 = nivelMax >= 3 && roll < 0.38;
    const querNivel2 = !querNivel3 && nivelMax >= 2 && roll < 0.78;

    if (querNivel3) {
      const cands3 = listarCandidatosNivel3(scan, ctxLocais);
      const filtrados3 = cands3.filter((c) => !ultimosSet.has(c.modeloId));
      const pool3 = filtrados3.length > 0 ? filtrados3 : cands3;
      if (pool3.length > 0) {
        escolhaNivel3 = escolherItem(pool3, rng);
        tipo = escolhaNivel3.tipo;
      } else {
        tipo = 'eliminar_monstros_fortes';
      }
    } else if (querNivel2) {
      const cands2: TipoMissaoEvento[] = ['rastros_trilha', 'ninho_monstros', 'herbalista_perdido', 'mensagem_outra_vila', 'caravana_pequena'];
      const cavs = (ctxLocais?.cavernasDisponiveis ?? []).filter((c) => !c.limpa);
      const ruinas = (ctxLocais?.ruinasDisponiveis ?? []).filter((r) => !r.limpa);
      const camps = (ctxLocais?.acampamentosDisponiveis ?? []).filter((a) => !a.limpo);
      if (cavs.length > 0) cands2.push('caverna_que_respira');
      if (ruinas.length > 0) cands2.push('heranca_ruinas');
      if (camps.length > 0 || cavs.length > 0 || ruinas.length > 0) cands2.push('lenco_gaiola');

      const semUltTipo = ultimoTipo ? cands2.filter((t) => t !== ultimoTipo) : cands2;
      const semRecentes = semUltTipo.filter((t) => !ultimosSet.has('n2_' + t));
      const pool2 = semRecentes.length > 0 ? semRecentes : semUltTipo.length > 0 ? semUltTipo : cands2;
      tipo = escolherItem(pool2, rng);
    } else {
      // Nível 1 comum (respeitando bioma da vila para caça e venda)
      const cands1: TipoMissaoEvento[] = [...TIPOS_MISSAO_NIVEL_1];
      const animaisBioma = filtrarAnimaisCacaParaBioma(biomaVila);
      const itensVendaBioma = VENDAS_LOJA_NIVEL_1.filter((v) => itemColetaExisteNoBioma(v.itemId, biomaVila));
      const pool1 = cands1.filter((t) => {
        if (t === 'trazer_carne' && animaisBioma.length === 0) return false;
        if (t === 'vender_loja' && itensVendaBioma.length === 0) return false;
        return true;
      });
      const semUlt = ultimoTipo ? pool1.filter((t) => t !== ultimoTipo) : pool1;
      const semRec = semUlt.filter((t) => !ultimosSet.has('n1_' + t));
      const lista = semRec.length > 0 ? semRec : semUlt.length > 0 ? semUlt : pool1;
      tipo = escolherItem(lista, rng);
    }
  }

  const id = 'evento-d' + diaAtual + '-' + tipo + (seqDia > 0 ? '-s' + seqDia : '');

  // ======== TUTORIAL FORÇADO ========
  if (tipo === 'tutorial_vila') {
    const passo = Math.min(PASSOS_TUTORIAL_VILA.length - 1, Math.max(0, tutPasso));
    return {
      missao: criarMissaoTutorialPasso(passo, diaAtual, biomaVila)!,
      scanBiomas: scan,
    };
  }

  // ======== NÍVEL 1 ========
  if (tipo === 'coletar_argila_rio') {
    const loc = escolherLocalBeiraRioNoMundo(parametros, vilaMundoX, vilaMundoZ, 16, 128, 'dia-' + diaAtual + '-argila-rio' + sufixoSeq);
    return {
      scanBiomas: scan,
      missao: {
        id,
        modeloId: 'n1_coletar_argila_rio',
        diaGerada: diaAtual,
        nivel: 1,
        tipo,
        titulo: 'Argila na Beira do Rio',
        historia:
          'Precisamos reforçar as casas da vila com tijolos novos! Construa uma pá e pegue argila na beira do rio. Marquei o local no seu mapa — volte com 4 un. de Terra seca (Argila)!',
        pedidoResumo: 'Construa uma pá e pegue 4 un. de argila na beira do rio',
        recompensaMoedas: 18,
        progresso: 0,
        alvo: 4,
        itemAlvo: 'terra_seca',
        nomeItemAlvo: 'Terra seca (Argila)',
        areaMapa: { mundoX: loc.mundoX, mundoZ: loc.mundoZ, raio: 16, tipoVisual: 'coleta_recurso', rotulo: 'Argila (Beira do Rio)' },
      },
    };
  }

  if (tipo === 'construir_estacao') {
    const est = escolherItem(ESTACOES_NIVEL_1, rng);
    return {
      scanBiomas: scan,
      missao: {
        id,
        modeloId: 'n1_construir_' + est.itemId,
        diaGerada: diaAtual,
        nivel: 1,
        tipo,
        titulo: 'Construir ' + est.nome,
        historia: est.historia,
        pedidoResumo: 'Posicione 1 un. de ' + est.nome + ' na vila',
        recompensaMoedas: est.recompensa,
        progresso: 0,
        alvo: 1,
        itemAlvo: est.itemId,
        nomeItemAlvo: est.nome,
      },
    };
  }

  if (tipo === 'eliminar_goblins' || tipo === 'eliminar_lobos') {
    const criatura: TipoCriatura = tipo === 'eliminar_goblins' ? 'goblin' : 'lobo';
    const qtd = rng() < 0.5 ? 3 : 4;
    const loc = escolherLocalSecoDistanteNoMundo(parametros, vilaMundoX, vilaMundoZ, 45, 85, 'dia-' + diaAtual + '-' + criatura + sufixoSeq, 4);
    const ehGoblin = criatura === 'goblin';
    return {
      scanBiomas: scan,
      missao: {
        id,
        modeloId: 'n1_' + tipo,
        diaGerada: diaAtual,
        nivel: 1,
        tipo,
        titulo: ehGoblin ? 'Bando de Goblins' : 'Alcateia de Lobos',
        historia: ehGoblin
          ? 'Um grupo de goblins está causando pânico perto da vila! Marquei a área laranja no seu mapa onde eles foram vistos.'
          : 'Uma alcateia de lobos anda rondando os arredores e assustando o gado! Marquei a área laranja no seu mapa.',
        pedidoResumo: 'Derrote ' + qtd + (ehGoblin ? ' Goblins' : ' Lobos') + ' na área laranja',
        recompensaMoedas: qtd === 4 ? 25 : 21,
        progresso: 0,
        alvo: qtd,
        criaturaAlvo: criatura,
        nomeCriaturaAlvo: ehGoblin ? 'Goblin' : 'Lobo Cinzento',
        areaMapa: {
          mundoX: loc.mundoX,
          mundoZ: loc.mundoZ,
          raio: 16,
          tipoVisual: 'area_laranja',
          rotulo: (ehGoblin ? 'Goblins' : 'Lobos') + ' (Missão)',
        },
      },
    };
  }

  if (tipo === 'vender_loja') {
    const permitidos = VENDAS_LOJA_NIVEL_1.filter((v) => itemColetaExisteNoBioma(v.itemId, biomaVila));
    const v = escolherItem(permitidos.length > 0 ? permitidos : [VENDAS_LOJA_NIVEL_1[3]], rng);
    const loc = escolherLocalRecursoNoMundo(parametros, v.itemId, vilaMundoX, vilaMundoZ, 'dia-' + diaAtual + '-recurso-' + v.itemId + sufixoSeq);
    return {
      scanBiomas: scan,
      missao: {
        id,
        modeloId: 'n1_vender_' + v.itemId,
        diaGerada: diaAtual,
        nivel: 1,
        tipo,
        titulo: 'Abastecer a Loja: ' + v.nome,
        historia: v.historia + ' Marquei no mapa a área onde você pode encontrar esse recurso.',
        pedidoResumo: 'Venda ' + v.qtd + ' un. de ' + v.nome + ' na Loja da Vila',
        recompensaMoedas: v.recompensa,
        progresso: 0,
        alvo: v.qtd,
        itemAlvo: v.itemId,
        nomeItemAlvo: v.nome,
        areaMapa: { mundoX: loc.mundoX, mundoZ: loc.mundoZ, raio: 16, tipoVisual: 'coleta_recurso', rotulo: v.nome + ' (Coleta)' },
      },
    };
  }

  if (tipo === 'trazer_carne') {
    const animaisBioma = filtrarAnimaisCacaParaBioma(biomaVila);
    const cands = CACADAS_CARNE_NIVEL_1.filter((c) => animaisBioma.includes(c.criaturaAlvo));
    const c = escolherItem(cands.length > 0 ? cands : [CACADAS_CARNE_NIVEL_1[1]], rng);
    const nomeCap = c.animal.charAt(0).toUpperCase() + c.animal.slice(1);
    const locExato = escolherLocalNoBioma(parametros, vilaMundoX, vilaMundoZ, 48, 92, biomaVila, 'dia-' + diaAtual + '-cacada-' + c.animal + sufixoSeq, 4);
    const loc = locExato ?? escolherLocalSecoDistanteNoMundo(parametros, vilaMundoX, vilaMundoZ, 48, 92, 'dia-' + diaAtual + '-cacada-' + c.animal + sufixoSeq, 4);
    return {
      scanBiomas: scan,
      missao: {
        id,
        modeloId: 'n1_cacada_' + c.animal,
        diaGerada: diaAtual,
        nivel: 1,
        tipo,
        titulo: 'Caçada de ' + nomeCap,
        historia: c.historia,
        pedidoResumo: 'Traga ' + c.qtd + ' un. de Carne Crua (caça de ' + c.animal + ' na área laranja)',
        recompensaMoedas: c.recompensa,
        progresso: 0,
        alvo: c.qtd,
        itemAlvo: 'carne_crua',
        nomeItemAlvo: 'Carne Crua',
        animalAlvoNome: c.animal,
        criaturaAlvo: c.criaturaAlvo,
        nomeCriaturaAlvo: nomeCap,
        biomaAlvoId: biomaVila,
        nomeBiomaAlvo: nomeBiomaVila,
        areaMapa: { mundoX: loc.mundoX, mundoZ: loc.mundoZ, raio: 16, tipoVisual: 'area_laranja', rotulo: nomeCap + ' (Caçada)' },
      },
    };
  }

  // ======== NÍVEL 2 (8 TIPOS + compatibilidade legado) ========
  if (tipo === 'rastros_trilha' || tipo === 'ninho_monstros') {
    const comuns = filtrarCriaturasComunsParaBioma(biomaVila);
    const criatura = escolherItem(comuns, rng);
    const nomeMonstro = CATALOGO_CRIATURAS[criatura]?.nome ?? criatura;
    const qtd = tipo === 'rastros_trilha' ? 3 + Math.floor(rng() * 3) : 4;
    const solicitante = escolherItem(SOLICITANTES_HISTORIA, rng);
    const motivo = escolherItem(tipo === 'rastros_trilha' ? MOTIVOS_RASTROS_TRILHA : MOTIVOS_NINHO, rng);
    const locExato = escolherLocalNoBioma(parametros, vilaMundoX, vilaMundoZ, 82, 148, biomaVila, 'dia-' + diaAtual + '-' + tipo + '-' + criatura + sufixoSeq, 4);
    const loc = locExato ?? escolherLocalSecoDistanteNoMundo(parametros, vilaMundoX, vilaMundoZ, 82, 148, 'dia-' + diaAtual + '-' + tipo + sufixoSeq, 4);

    return {
      scanBiomas: scan,
      missao: {
        id,
        modeloId: 'n2_' + tipo + '_' + criatura,
        diaGerada: diaAtual,
        nivel: 2,
        tipo,
        titulo: tipo === 'rastros_trilha' ? `Rastros na trilha: ${nomeMonstro}` : `O ninho de ${nomeMonstro}`,
        historia:
          tipo === 'rastros_trilha'
            ? `${solicitante} pediu ajuda: ${motivo}. Seguimos as pistas até ${nomeBiomaVila} e encontramos ${nomeMonstro}! Derrote ${qtd} deles na área marcada.`
            : `${solicitante} veio avisar que ${motivo} em ${nomeBiomaVila}! É um ninho de ${nomeMonstro}. Limpe o local marcado no mapa!`,
        pedidoResumo: `Derrote ${qtd} ${nomeMonstro} em ${nomeBiomaVila}`,
        recompensaMoedas: 44 + qtd * 4,
        progresso: 0,
        alvo: qtd,
        criaturaAlvo: criatura,
        nomeCriaturaAlvo: nomeMonstro,
        biomaAlvoId: biomaVila,
        nomeBiomaAlvo: nomeBiomaVila,
        areaMapa: { mundoX: loc.mundoX, mundoZ: loc.mundoZ, raio: 18, tipoVisual: 'area_laranja', rotulo: `${nomeMonstro} (${nomeBiomaVila})` },
      },
    };
  }

  if (tipo === 'caverna_que_respira') {
    const cavs = (ctxLocais?.cavernasDisponiveis ?? []).filter((c) => !c.limpa);
    const cav = cavs.length > 0 ? escolherItem(cavs, rng) : null;
    if (cav) {
      const temaNome = cav.tema.replace(/_/g, ' ');
      return {
        scanBiomas: scan,
        missao: {
          id,
          modeloId: 'n2_caverna_' + cav.id,
          diaGerada: diaAtual,
          nivel: 2,
          tipo,
          titulo: 'A caverna que respira',
          historia: `Um mineiro ouviu o próprio nome ecoando lá dentro! A caverna de ${temaNome} está cheia de monstros. Entre lá e derrote as criaturas que rondam a entrada.`,
          pedidoResumo: `Limpe a caverna (${temaNome}) eliminando 3 monstros lá dentro`,
          recompensaMoedas: 58,
          progresso: 0,
          alvo: 3,
          criaturaAlvo: filtrarCriaturasComunsParaBioma(biomaVila)[0] ?? 'esqueleto',
          nomeCriaturaAlvo: 'Monstro da Caverna',
          localEspecialId: cav.id,
          areaMapa: { mundoX: cav.mundoX, mundoZ: cav.mundoZ, raio: 18, tipoVisual: 'area_laranja', rotulo: `Caverna (${temaNome})` },
        },
      };
    }
    // Sem caverna disponível, troca automaticamente por rastros_trilha
    return gerarMissaoEventoParaDia(diaAtual, seed, vilaMundoX, vilaMundoZ, ultimoTipo, parametros, outraVilaExistente, 'rastros_trilha', extras);
  }

  if (tipo === 'heranca_ruinas') {
    const ruinas = (ctxLocais?.ruinasDisponiveis ?? []).filter((r) => !r.limpa);
    const ruina = ruinas.length > 0 ? escolherItem(ruinas, rng) : null;
    if (ruina) {
      const motivo = escolherItem(MOTIVOS_RUINA, rng);
      const solicitante = escolherItem(SOLICITANTES_HISTORIA, rng);
      return {
        scanBiomas: scan,
        missao: {
          id,
          modeloId: 'n2_ruina_' + ruina.ruinasId,
          diaGerada: diaAtual,
          nivel: 2,
          tipo,
          titulo: 'Herança nas ruínas',
          historia: `${solicitante} contou que ${motivo}. Vá até as ruínas marcadas no mapa, abra o baú antigo e traga a relíquia de volta!`,
          pedidoResumo: 'Abra o baú nas ruínas marcadas e recupere a relíquia',
          recompensaMoedas: 56,
          progresso: 0,
          alvo: 1,
          nomeItemPerdido: 'Relíquia das Ruínas',
          localEspecialId: ruina.bauId,
          areaMapa: { mundoX: ruina.mundoX, mundoZ: ruina.mundoZ, raio: 14, tipoVisual: 'item_perdido', rotulo: 'Ruínas (Relíquia)' },
        },
      };
    }
    return gerarMissaoEventoParaDia(diaAtual, seed, vilaMundoX, vilaMundoZ, ultimoTipo, parametros, outraVilaExistente, 'item_perdido', extras);
  }

  if (tipo === 'lenco_gaiola') {
    const camps = (ctxLocais?.acampamentosDisponiveis ?? []).filter((a) => !a.limpo);
    const cavs = (ctxLocais?.cavernasDisponiveis ?? []).filter((c) => !c.limpa);
    const ruinas = (ctxLocais?.ruinasDisponiveis ?? []).filter((r) => !r.limpa);
    const motivo = escolherItem(MOTIVOS_GAIOLA, rng);
    const nomePrisioneiro = escolherItem(NOMES_PRISIONEIRO_ESCOLTA, rng);
    const destinos: Array<AcampamentoLocalMissao | CavernaLocalMissao | RuinaLocalMissao> = [
      ...camps,
      ...cavs,
      ...ruinas,
    ];
    const destino = destinos.length > 0 ? escolherItem(destinos, rng) : undefined;
    if (destino) {
      const ehAcamp = 'acampamentoId' in destino;
      const ehRuina = 'ruinasId' in destino;
      const idLocal = ehAcamp ? destino.acampamentoId : ehRuina ? destino.ruinasId : destino.id;
      const localTexto = ehAcamp
        ? 'acampamento de bandidos'
        : ehRuina
          ? 'abrigo nas ruínas'
          : 'esconderijo na caverna';
      return {
        scanBiomas: scan,
        missao: {
          id,
          modeloId: 'n2_lenco_gaiola_' + idLocal,
          diaGerada: diaAtual,
          nivel: 2,
          tipo,
          titulo: 'Lenço na gaiola',
          historia: `Um lenço rasgado apareceu na estrada — ${motivo}! Ataque o ${localTexto} marcado no mapa, fale com ${nomePrisioneiro} e traga-o de volta vivo!`,
          pedidoResumo: `Resgate ${nomePrisioneiro} e escolte até a vila`,
          recompensaMoedas: 68,
          progresso: 0,
          alvo: 1,
          localEspecialId: idLocal,
          escolta: {
            npcNome: nomePrisioneiro,
            estado: 'esperando',
            mundoX: destino.mundoX,
            mundoZ: destino.mundoZ,
            vida: 60,
            vidaMax: 60,
            destinoVilaNome: 'Vila',
            destinoX: vilaMundoX,
            destinoZ: vilaMundoZ,
          },
          areaMapa: {
            mundoX: destino.mundoX,
            mundoZ: destino.mundoZ,
            raio: 16,
            tipoVisual: 'escolta',
            rotulo: `Resgate: ${nomePrisioneiro}`,
          },
        },
      };
    }
    return gerarMissaoEventoParaDia(diaAtual, seed, vilaMundoX, vilaMundoZ, ultimoTipo, parametros, outraVilaExistente, 'herbalista_perdido', extras);
  }

  if (tipo === 'herbalista_perdido') {
    const loc = escolherLocalSecoDistanteNoMundo(parametros, vilaMundoX, vilaMundoZ, 88, 155, 'dia-' + diaAtual + '-herbalista' + sufixoSeq, 4);
    const nomeNpc = 'Lívia, a herbalista';
    return {
      scanBiomas: scan,
      missao: {
        id,
        modeloId: 'n2_herbalista_perdido',
        diaGerada: diaAtual,
        nivel: 2,
        tipo,
        titulo: 'O herbalista perdido',
        historia: `Nossa herbalista foi atrás de uma flor rara e anoiteceu antes de ela voltar! Encontre ${nomeNpc} no local marcado no mapa, fale com ela e escolte-a viva até a vila.`,
        pedidoResumo: `Encontre ${nomeNpc} e traga-a viva até a vila`,
        recompensaMoedas: 54,
        progresso: 0,
        alvo: 1,
        escolta: {
          npcNome: nomeNpc,
          estado: 'esperando',
          mundoX: loc.mundoX,
          mundoZ: loc.mundoZ,
          vida: 55,
          vidaMax: 55,
          destinoVilaNome: 'Vila',
          destinoX: vilaMundoX,
          destinoZ: vilaMundoZ,
        },
        areaMapa: { mundoX: loc.mundoX, mundoZ: loc.mundoZ, raio: 14, tipoVisual: 'escolta', rotulo: nomeNpc },
      },
    };
  }

  if (tipo === 'caravana_pequena') {
    const dest = resolverOutraVilaExistenteOuFallback(
      ctxLocais?.vilasExistentes,
      outraVilaExistente,
      parametros,
      vilaMundoX,
      vilaMundoZ,
      diaAtual,
      rng,
    );
    const { outraVila } = dest;
    const loc = escolherLocalSecoDistanteNoMundo(parametros, vilaMundoX, vilaMundoZ, 18, 28, 'dia-' + diaAtual + '-mercador-saida' + sufixoSeq, 3);
    const nomeNpc = 'Mário, o mercador';
    return {
      outraVilaGerada: dest.foiGerada ? outraVila : undefined,
      scanBiomas: scan,
      missao: {
        id,
        modeloId: 'n2_caravana_pequena',
        diaGerada: diaAtual,
        nivel: 2,
        tipo,
        titulo: 'Caravana pequena',
        historia: `O mercador jura que a carga é só queijo, mas a estrada anda perigosa. Escolte ${nomeNpc} em segurança até ${outraVila.nome} (${dest.distTiles} tiles · ${dest.xpDistancia} XP)!`,
        pedidoResumo: `Escolte ${nomeNpc} até ${outraVila.nome} (${dest.distTiles} tiles)`,
        recompensaMoedas: 66,
        xpRecompensa: dest.xpDistancia,
        distanciaVilasTiles: dest.distTiles,
        destinoVilaId: dest.destinoVilaId,
        progresso: 0,
        alvo: 1,
        nomeOutraVila: outraVila.nome,
        escolta: {
          npcNome: nomeNpc,
          estado: 'esperando',
          mundoX: loc.mundoX,
          mundoZ: loc.mundoZ,
          vida: 65,
          vidaMax: 65,
          destinoVilaNome: outraVila.nome,
          destinoX: outraVila.mundoX,
          destinoZ: outraVila.mundoZ,
        },
        areaMapa: { mundoX: outraVila.mundoX, mundoZ: outraVila.mundoZ, raio: 18, tipoVisual: 'outra_vila', rotulo: outraVila.nome },
      },
    };
  }

  if (tipo === 'eliminar_monstros_fortes') {
    const m = escolherItem(MONSTROS_FORTES_NIVEL_2, rng);
    const loc = escolherLocalSecoDistanteNoMundo(parametros, vilaMundoX, vilaMundoZ, 82, 138, 'dia-' + diaAtual + '-monstro-forte' + sufixoSeq, 5);
    return {
      scanBiomas: scan,
      missao: {
        id,
        modeloId: 'n2_fortes_' + m.tipo,
        diaGerada: diaAtual,
        nivel: 2,
        tipo,
        titulo: 'Ameaça: ' + m.nome,
        historia: m.historia,
        pedidoResumo: 'Derrote ' + m.qtd + ' ' + m.nome + ' na área laranja',
        recompensaMoedas: m.recompensa,
        progresso: 0,
        alvo: m.qtd,
        criaturaAlvo: m.tipo,
        nomeCriaturaAlvo: m.nome,
        areaMapa: { mundoX: loc.mundoX, mundoZ: loc.mundoZ, raio: 18, tipoVisual: 'area_laranja', rotulo: m.nome + ' (Nível 2)' },
      },
    };
  }

  if (tipo === 'item_perdido') {
    const item = escolherItem(ITENS_PERDIDOS_NIVEL_2, rng);
    const loc = escolherLocalSecoDistanteNoMundo(parametros, vilaMundoX, vilaMundoZ, 145, 215, 'dia-' + diaAtual + '-item-perdido' + sufixoSeq, 4);
    return {
      scanBiomas: scan,
      missao: {
        id,
        modeloId: 'n2_item_perdido',
        diaGerada: diaAtual,
        nivel: 2,
        tipo,
        titulo: 'Recuperar: ' + item.nome,
        historia: item.historia,
        pedidoResumo: 'Recupere ' + item.nome + ' no ponto distante do mapa',
        recompensaMoedas: item.recompensa,
        progresso: 0,
        alvo: 1,
        nomeItemPerdido: item.nome,
        areaMapa: { mundoX: loc.mundoX, mundoZ: loc.mundoZ, raio: 12, tipoVisual: 'item_perdido', rotulo: item.nome },
      },
    };
  }

  // ======== NÍVEL 3 (8 TIPOS: 6 chefes, coração sombrio, último sobrevivente) ========
  if (tipo === 'coracao_sombrio') {
    const cristal = ctxLocais?.cristaisDisponiveis?.[0];
    if (cristal && ctxLocais?.podeFabricarPicaretaFerro) {
      return {
        scanBiomas: scan,
        missao: {
          id,
          modeloId: 'n3_coracao_sombrio',
          diaGerada: diaAtual,
          nivel: 3,
          tipo,
          titulo: 'Coração Sombrio',
          historia:
            'Um Cristal Sombrio começou a corromper criaturas distantes! Use sua picareta de ferro para estilhaçar o cristal marcado no mapa antes que a praga avance até a vila.',
          pedidoResumo: 'Destrua o Cristal Sombrio marcado no mapa',
          recompensaMoedas: 175,
          progresso: 0,
          alvo: 1,
          localEspecialId: cristal.id,
          areaMapa: { mundoX: cristal.mundoX, mundoZ: cristal.mundoZ, raio: 18, tipoVisual: 'chefe', rotulo: 'Cristal Sombrio (Nível 3)' },
        },
      };
    }
    return gerarMissaoEventoParaDia(diaAtual, seed, vilaMundoX, vilaMundoZ, ultimoTipo, parametros, outraVilaExistente, 'chefe_expedicao', extras);
  }

  if (tipo === 'ultimo_sobrevivente') {
    const cavs = (ctxLocais?.cavernasDisponiveis ?? []).filter((c) => !c.limpa);
    const ruinas = (ctxLocais?.ruinasDisponiveis ?? []).filter((r) => !r.limpa);
    const destinos: Array<CavernaLocalMissao | RuinaLocalMissao> = [...cavs, ...ruinas];
    const destino = destinos.length > 0 ? escolherItem(destinos, rng) : undefined;
    if (destino) {
      const ehRuina = 'ruinasId' in destino;
      const localId = ehRuina ? destino.ruinasId : destino.id;
      const dest = resolverOutraVilaExistenteOuFallback(
        ctxLocais?.vilasExistentes,
        outraVilaExistente,
        parametros,
        vilaMundoX,
        vilaMundoZ,
        diaAtual,
        rng,
      );
      const { outraVila } = dest;
      const nomeNpc = 'Rui, o explorador';
      const historiaLocal = ehRuina
        ? `Um explorador ficou preso nas ruínas antigas marcadas! Resgate ${nomeNpc} lá e escolte-o em segurança até ${outraVila.nome} (${dest.distTiles} tiles · ${dest.xpDistancia} XP).`
        : `Um explorador ficou preso nas profundezas da caverna marcada! Resgate ${nomeNpc} lá dentro e escolte-o em segurança até ${outraVila.nome} (${dest.distTiles} tiles · ${dest.xpDistancia} XP).`;
      return {
        outraVilaGerada: dest.foiGerada ? outraVila : undefined,
        scanBiomas: scan,
        missao: {
          id,
          modeloId: 'n3_ultimo_sobrevivente',
          diaGerada: diaAtual,
          nivel: 3,
          tipo,
          titulo: 'O Último Sobrevivente',
          historia: historiaLocal,
          pedidoResumo: `Resgate ${nomeNpc} e leve-o até ${outraVila.nome} (${dest.distTiles} tiles)`,
          recompensaMoedas: 168,
          xpRecompensa: dest.xpDistancia,
          distanciaVilasTiles: dest.distTiles,
          destinoVilaId: dest.destinoVilaId,
          progresso: 0,
          alvo: 1,
          nomeOutraVila: outraVila.nome,
          localEspecialId: localId,
          escolta: {
            npcNome: nomeNpc,
            estado: 'esperando',
            mundoX: destino.mundoX,
            mundoZ: destino.mundoZ,
            vida: 85,
            vidaMax: 85,
            destinoVilaNome: outraVila.nome,
            destinoX: outraVila.mundoX,
            destinoZ: outraVila.mundoZ,
          },
          areaMapa: { mundoX: destino.mundoX, mundoZ: destino.mundoZ, raio: 16, tipoVisual: 'escolta', rotulo: nomeNpc },
        },
      };
    }
    return gerarMissaoEventoParaDia(diaAtual, seed, vilaMundoX, vilaMundoZ, ultimoTipo, parametros, outraVilaExistente, 'chefe_expedicao', extras);
  }

  if (tipo === 'chefe_expedicao') {
    let specIdx = 3; // Troll fallback
    let biomaAlvoId = biomaVila;
    let nomeBiomaAlvo = nomeBiomaVila;
    let refX = vilaMundoX;
    let refZ = vilaMundoZ;

    if (escolhaNivel3 && escolhaNivel3.tipo === 'chefe_expedicao') {
      specIdx = escolhaNivel3.specIdx;
      biomaAlvoId = escolhaNivel3.biomaId;
      nomeBiomaAlvo = escolhaNivel3.nomeBioma;
      refX = escolhaNivel3.refX;
      refZ = escolhaNivel3.refZ;
    } else {
      const cands = listarCandidatosNivel3(scan, ctxLocais).filter((c) => c.tipo === 'chefe_expedicao');
      if (cands.length > 0) {
        const pick = escolherItem(cands, rng);
        if (pick.tipo === 'chefe_expedicao') {
          specIdx = pick.specIdx;
          biomaAlvoId = pick.biomaId;
          nomeBiomaAlvo = pick.nomeBioma;
          refX = pick.refX;
          refZ = pick.refZ;
        }
      }
    }

    const spec = CHEFES_NIVEL_3[specIdx] ?? CHEFES_NIVEL_3[3];
    const locExato = escolherLocalNoBioma(parametros, vilaMundoX, vilaMundoZ, 200, 320, biomaAlvoId, 'dia-' + diaAtual + '-chefe-' + spec.criatura + sufixoSeq, 5);
    const distRef = Math.hypot(refX - vilaMundoX, refZ - vilaMundoZ);
    const loc =
      locExato ??
      (distRef >= 200
        ? { mundoX: refX, mundoZ: refZ, alturaBase: 1.5 }
        : escolherLocalSecoDistanteNoMundo(parametros, vilaMundoX, vilaMundoZ, 205, 310, 'dia-' + diaAtual + '-chefe' + sufixoSeq, 5));

    return {
      scanBiomas: scan,
      missao: {
        id,
        modeloId: spec.modeloId,
        diaGerada: diaAtual,
        nivel: 3,
        tipo: 'chefe_expedicao',
        titulo: spec.titulo,
        historia: spec.historia.replace('{bioma}', nomeBiomaAlvo),
        pedidoResumo: `Derrote ${spec.nomeChefe} em ${nomeBiomaAlvo}`,
        recompensaMoedas: spec.recompensaMoedas,
        progresso: 0,
        alvo: 1,
        criaturaAlvo: spec.criatura,
        nomeCriaturaAlvo: spec.nomeChefe,
        acompanhanteCriatura: spec.acompanhante,
        biomaAlvoId,
        nomeBiomaAlvo,
        buffChefe: {
          nomeProprio: spec.nomeChefe,
          multVida: BUFF_CHEFE_NIVEL_3.multVida,
          multDano: BUFF_CHEFE_NIVEL_3.multDano,
          multEscala: BUFF_CHEFE_NIVEL_3.multEscala,
        },
        areaMapa: {
          mundoX: loc.mundoX,
          mundoZ: loc.mundoZ,
          raio: 22,
          tipoVisual: 'chefe',
          rotulo: `${spec.nomeChefe} (Chefe)`,
        },
      },
    };
  }

  // Fallback padrão: mensagem_outra_vila / carta_lacrada (Nível 2)
  const destMsg = resolverOutraVilaExistenteOuFallback(
    ctxLocais?.vilasExistentes,
    outraVilaExistente,
    parametros,
    vilaMundoX,
    vilaMundoZ,
    diaAtual,
    rng,
  );
  const { outraVila } = destMsg;
  const motivoCarta = escolherItem(MOTIVOS_CARTA, rng);
  return {
    outraVilaGerada: destMsg.foiGerada ? outraVila : undefined,
    scanBiomas: scan,
    missao: {
      id,
      modeloId: 'n2_mensagem_outra_vila',
      diaGerada: diaAtual,
      nivel: 2,
      tipo: 'mensagem_outra_vila',
      titulo: 'Carta lacrada: ' + outraVila.nome,
      historia: `Precisamos enviar uma carta selada para os moradores de ${outraVila.nome} (${destMsg.distTiles} tiles · ${destMsg.xpDistancia} XP) — ${motivoCarta}! Marquei a vila existente no seu mapa: entregue a mensagem a um morador lá e volte para receber suas moedas e XP!`,
      pedidoResumo: `Entregue a mensagem em ${outraVila.nome} (${destMsg.distTiles} tiles)`,
      recompensaMoedas: 64,
      xpRecompensa: destMsg.xpDistancia,
      distanciaVilasTiles: destMsg.distTiles,
      destinoVilaId: destMsg.destinoVilaId,
      progresso: 0,
      alvo: 1,
      nomeOutraVila: outraVila.nome,
      areaMapa: { mundoX: outraVila.mundoX, mundoZ: outraVila.mundoZ, raio: 18, tipoVisual: 'outra_vila', rotulo: outraVila.nome },
    },
  };
}

/** Cria o estado inicial de Missões de Evento (com scan de biomas cacheado e tutorial opcional na principal). */
export function criarEstadoMissoesInicial(
  seed: string,
  vilaMundoX: number,
  vilaMundoZ: number,
  parametros?: ParametrosGeracao,
  diaInicial = 1,
  ehVilaPrincipal = false,
  contextoLocais?: ContextoLocaisEspeciaisMissao,
): EstadoMissoesEvento {
  const scan = escanearBiomasAoRedorVila(parametros, vilaMundoX, vilaMundoZ, 'planicie');
  const { missao, outraVilaGerada } = gerarMissaoEventoParaDia(
    diaInicial,
    seed,
    vilaMundoX,
    vilaMundoZ,
    undefined,
    parametros,
    undefined,
    undefined,
    { scanBiomas: scan, contextoLocais, ehVilaPrincipal, tutorialPasso: 0 },
  );
  return {
    diaAtual: diaInicial,
    horasAcumuladas: 0,
    status: 'disponivel',
    missao,
    ultimosModelos: missao.modeloId ? [missao.modeloId] : [],
    tutorialPasso: ehVilaPrincipal ? 0 : PASSOS_TUTORIAL_VILA.length,
    ehVilaPrincipal,
    scanBiomas: scan,
    outraVila: outraVilaGerada ?? null,
  };
}

/** Aceita a missão disponível do dia (se for tutorial em bioma escasso, entrega o apoio uma única vez). */
export function aceitarMissaoEvento(
  estado: EstadoMissoesEvento,
  inventario?: EstadoInventario,
): EstadoMissoesEvento & { apoioEntregue?: Array<{ itemId: TipoItemId; qtd: number }>; invAtualizado?: EstadoInventario } {
  if (estado.status !== 'disponivel' || !estado.missao) return estado;
  let inv = inventario;
  const apoioEntregue: Array<{ itemId: TipoItemId; qtd: number }> = [];
  let apoioJaEntregue = estado.missao.apoioJaEntregue ?? false;

  if (inv && !apoioJaEntregue && estado.missao.apoioItens && estado.missao.apoioItens.length > 0) {
    for (const ap of estado.missao.apoioItens) {
      const add = adicionarItemNaMochila(inv, ap.itemId, ap.qtd);
      if (add.adicionados > 0) {
        inv = add.inv;
        apoioEntregue.push({ itemId: ap.itemId, qtd: add.adicionados });
      }
    }
    apoioJaEntregue = true;
  }

  return {
    ...estado,
    status: 'ativa',
    missao: { ...estado.missao, apoioJaEntregue },
    ...(apoioEntregue.length > 0 ? { apoioEntregue, invAtualizado: inv } : {}),
  };
}

/** Pula o passo atual do tutorial fixo da vila principal e já prepara o próximo passo (ou encerra o tutorial). */
export function pularTutorialMissaoEvento(
  estado: EstadoMissoesEvento,
  seed: string,
  vilaMundoX: number,
  vilaMundoZ: number,
  parametros?: ParametrosGeracao,
  contextoLocais?: ContextoLocaisEspeciaisMissao,
  nivelVila?: number,
): EstadoMissoesEvento {
  if (!estado.missao || estado.missao.tipo !== 'tutorial_vila') return estado;
  const proxPasso = (estado.tutorialPasso ?? (estado.missao.tutorialPasso ?? 1) - 1) + 1;
  const ultimos = registrarModeloRecente(estado.ultimosModelos, estado.missao.modeloId);

  if (proxPasso < PASSOS_TUTORIAL_VILA.length) {
    const biomaVila = estado.scanBiomas?.biomaVila ?? 'planicie';
    const proxMissao = criarMissaoTutorialPasso(proxPasso, estado.diaAtual, biomaVila);
    return {
      ...estado,
      status: 'disponivel',
      tutorialPasso: proxPasso,
      ultimosModelos: ultimos,
      missao: proxMissao,
    };
  }

  // Concluiu/pulou o último passo: libera missões normais de Nível 1/2/3 imediatamente
  const gerada = gerarMissaoEventoParaDia(
    estado.diaAtual,
    seed,
    vilaMundoX,
    vilaMundoZ,
    estado.ultimoTipo,
    parametros,
    estado.outraVila,
    undefined,
    {
      scanBiomas: estado.scanBiomas,
      contextoLocais,
      ehVilaPrincipal: false,
      tutorialPasso: proxPasso,
      ultimosModelos: ultimos,
      nivelVila,
    },
  );
  return {
    ...estado,
    status: 'disponivel',
    tutorialPasso: proxPasso,
    ultimosModelos: ultimos,
    missao: gerada.missao,
    scanBiomas: gerada.scanBiomas,
    outraVila: gerada.outraVilaGerada ?? estado.outraVila ?? null,
  };
}

/** Desiste da missão atual (no dia seguinte surge uma nova missão). */
export function desistirMissaoEvento(estado: EstadoMissoesEvento): EstadoMissoesEvento {
  if (
    estado.status === 'concluida_dia' ||
    estado.status === 'desistida_dia' ||
    estado.status === 'falhou_dia' ||
    !estado.missao
  ) {
    return estado;
  }
  return {
    ...estado,
    status: 'desistida_dia',
    ultimoTipo: estado.missao.tipo,
    ultimosModelos: registrarModeloRecente(estado.ultimosModelos, estado.missao.modeloId),
    missao: null,
  };
}

/** Verifica se a missão está pronta para entrega ao NPC. */
export function missaoProntaParaEntrega(
  estado: EstadoMissoesEvento,
  inventario?: EstadoInventario,
  estacoesPresentes?: ReadonlySet<TipoItemId>,
): boolean {
  if (!estado.missao) return false;
  if (estado.status === 'pronta_entrega') return true;
  if (estado.status === 'ativa' && estado.missao.tipo === 'tutorial_vila') {
    return requisitosTutorialAtendidos(estado.missao, inventario, estacoesPresentes);
  }
  if (
    estado.status === 'ativa' &&
    (estado.missao.tipo === 'trazer_carne' || estado.missao.tipo === 'coletar_argila_rio') &&
    estado.missao.itemAlvo &&
    inventario
  ) {
    return contarItemNaMochila(inventario, estado.missao.itemAlvo) >= estado.missao.alvo;
  }
  return false;
}

export function deveMostrarExclamacaoNpc(
  estado: EstadoMissoesEvento,
  inventario?: EstadoInventario,
  estacoesPresentes?: ReadonlySet<TipoItemId>,
): boolean {
  if (
    estado.status === 'concluida_dia' ||
    estado.status === 'desistida_dia' ||
    estado.status === 'falhou_dia'
  ) {
    return false;
  }
  if (estado.status === 'disponivel' && estado.missao !== null) return true;
  return missaoProntaParaEntrega(estado, inventario, estacoesPresentes);
}

export function registrarEstacaoConstruidaMissao(
  estado: EstadoMissoesEvento,
  itemId: TipoItemId,
  posMundoX: number,
  posMundoZ: number,
  vilaMundoX: number,
  vilaMundoZ: number,
): EstadoMissoesEvento {
  if (estado.status !== 'ativa' || !estado.missao) return estado;
  if (estado.missao.tipo !== 'construir_estacao') return estado;
  if (estado.missao.itemAlvo !== itemId) return estado;
  const dist = Math.hypot(posMundoX - vilaMundoX, posMundoZ - vilaMundoZ);
  if (dist > RAIO_VILA_CONSTRUCAO_MISSAO) return estado;
  const progresso = Math.min(estado.missao.alvo, estado.missao.progresso + 1);
  return {
    ...estado,
    status: progresso >= estado.missao.alvo ? 'pronta_entrega' : 'ativa',
    missao: { ...estado.missao, progresso },
  };
}

export const INTERVALO_RESPAWN_MISSAO_COMBATE_SEG = 60;

export function calcularFaltantesRespawnMissao(
  alvo: number,
  progresso: number,
  vivosNaArea: number,
): number {
  const restantes = Math.max(0, Math.floor(alvo) - Math.max(0, Math.floor(progresso)));
  return Math.max(0, restantes - Math.max(0, Math.floor(vivosNaArea)));
}

/** Registra o abate de uma criatura hostil para missões de combate (Nível 1, 2 e 3). */
export function registrarAbateCriaturaMissao(
  estado: EstadoMissoesEvento,
  tipoCriatura: TipoCriatura,
  posMundoX: number,
  posMundoZ: number,
  ehCriaturaMissao = false,
  missaoId?: string,
): EstadoMissoesEvento {
  if (estado.status !== 'ativa' || !estado.missao) return estado;
  const { tipo, criaturaAlvo, areaMapa } = estado.missao;
  const ehTipoCombate =
    tipo === 'eliminar_goblins' ||
    tipo === 'eliminar_lobos' ||
    tipo === 'eliminar_monstros_fortes' ||
    tipo === 'rastros_trilha' ||
    tipo === 'ninho_monstros' ||
    tipo === 'caverna_que_respira' ||
    tipo === 'chefe_expedicao';
  if (!ehTipoCombate) return estado;

  if (ehCriaturaMissao && missaoId !== undefined && missaoId !== estado.missao.id) {
    return estado;
  }

  const pertenceAMissaoAtual =
    ehCriaturaMissao && (missaoId === undefined || missaoId === estado.missao.id);

  if (tipo !== 'caverna_que_respira' && criaturaAlvo) {
    const correspondeTipo =
      tipoCriatura === criaturaAlvo ||
      (criaturaAlvo === 'goblin' && tipoCriatura === 'goblin_neve') ||
      (criaturaAlvo === 'lobisomem_bipe' && tipoCriatura === 'lobisomem_quad');
    if (!correspondeTipo) return estado;
  }

  if (!pertenceAMissaoAtual && areaMapa) {
    const dist = Math.hypot(posMundoX - areaMapa.mundoX, posMundoZ - areaMapa.mundoZ);
    if (dist > areaMapa.raio + 52) return estado;
  }

  const progresso = Math.min(estado.missao.alvo, estado.missao.progresso + 1);
  return {
    ...estado,
    status: progresso >= estado.missao.alvo ? 'pronta_entrega' : 'ativa',
    missao: { ...estado.missao, progresso },
  };
}

export function registrarVendaLojaMissao(
  estado: EstadoMissoesEvento,
  itemId: TipoItemId,
  quantidade: number,
): EstadoMissoesEvento {
  if (estado.status !== 'ativa' || !estado.missao) return estado;
  if (estado.missao.tipo !== 'vender_loja') return estado;
  if (estado.missao.itemAlvo !== itemId || quantidade <= 0) return estado;
  const progresso = Math.min(estado.missao.alvo, estado.missao.progresso + quantidade);
  return {
    ...estado,
    status: progresso >= estado.missao.alvo ? 'pronta_entrega' : 'ativa',
    missao: { ...estado.missao, progresso },
  };
}

export function registrarColetaItemPerdidoMissao(estado: EstadoMissoesEvento): EstadoMissoesEvento {
  if (estado.status !== 'ativa' || !estado.missao) return estado;
  if (estado.missao.tipo !== 'item_perdido') return estado;
  return {
    ...estado,
    status: 'pronta_entrega',
    missao: { ...estado.missao, progresso: estado.missao.alvo },
  };
}

/** Registra abertura/saque de baú de ruína na missão 'heranca_ruinas'. */
export function registrarBauRuinaMissao(
  estado: EstadoMissoesEvento,
  bauId: string,
): EstadoMissoesEvento {
  if (estado.status !== 'ativa' || !estado.missao) return estado;
  if (estado.missao.tipo !== 'heranca_ruinas') return estado;
  if (estado.missao.localEspecialId && estado.missao.localEspecialId !== bauId) return estado;
  return {
    ...estado,
    status: 'pronta_entrega',
    missao: { ...estado.missao, progresso: estado.missao.alvo },
  };
}

/** Registra destruição de um Cristal Sombrio na missão 'coracao_sombrio'. */
export function registrarCristalSombrioDestruidoMissao(
  estado: EstadoMissoesEvento,
  cristalId?: string,
): EstadoMissoesEvento {
  if (estado.status !== 'ativa' || !estado.missao) return estado;
  if (estado.missao.tipo !== 'coracao_sombrio') return estado;
  if (cristalId && estado.missao.localEspecialId && estado.missao.localEspecialId !== cristalId) {
    return estado;
  }
  return {
    ...estado,
    status: 'pronta_entrega',
    missao: { ...estado.missao, progresso: estado.missao.alvo },
  };
}

export function registrarEntregaMensagemOutraVilaMissao(estado: EstadoMissoesEvento): EstadoMissoesEvento {
  if (estado.status !== 'ativa' || !estado.missao) return estado;
  if (estado.missao.tipo !== 'mensagem_outra_vila') return estado;
  return {
    ...estado,
    status: 'pronta_entrega',
    missao: { ...estado.missao, progresso: estado.missao.alvo },
  };
}

// ======== MÁQUINA DE ESTADO DE RESGATE / ESCOLTA ========

export function iniciarEscoltaMissao(estado: EstadoMissoesEvento): EstadoMissoesEvento {
  if (estado.status !== 'ativa' || !estado.missao?.escolta) return estado;
  if (estado.missao.escolta.estado !== 'esperando') return estado;
  const esc = estado.missao.escolta;
  return {
    ...estado,
    missao: {
      ...estado.missao,
      escolta: { ...esc, estado: 'seguindo' },
      areaMapa: {
        mundoX: esc.destinoX,
        mundoZ: esc.destinoZ,
        raio: 16,
        tipoVisual: 'escolta',
        rotulo: `Escoltar ${esc.npcNome} -> ${esc.destinoVilaNome}`,
      },
    },
  };
}

export function atualizarPosicaoEscoltaMissao(
  estado: EstadoMissoesEvento,
  mundoX: number,
  mundoZ: number,
  vida: number,
): EstadoMissoesEvento {
  if (estado.status !== 'ativa' || !estado.missao?.escolta) return estado;
  const esc = estado.missao.escolta;
  if (esc.estado === 'entregue' || esc.estado === 'caido') return estado;

  if (vida <= 0) {
    return {
      ...estado,
      status: 'falhou_dia',
      ultimoTipo: estado.missao.tipo,
      ultimosModelos: registrarModeloRecente(estado.ultimosModelos, estado.missao.modeloId),
      missao: {
        ...estado.missao,
        escolta: { ...esc, mundoX, mundoZ, vida: 0, estado: 'caido' },
      },
    };
  }

  const distDest = Math.hypot(mundoX - esc.destinoX, mundoZ - esc.destinoZ);
  if (esc.estado === 'seguindo' && distDest <= 14) {
    return {
      ...estado,
      status: 'pronta_entrega',
      missao: {
        ...estado.missao,
        progresso: estado.missao.alvo,
        escolta: { ...esc, mundoX, mundoZ, vida, estado: 'entregue' },
      },
    };
  }

  return {
    ...estado,
    missao: {
      ...estado.missao,
      escolta: { ...esc, mundoX, mundoZ, vida: Math.min(esc.vidaMax, vida) },
    },
  };
}

export interface OpcoesProximaMissao {
  seed?: string;
  vilaMundoX?: number;
  vilaMundoZ?: number;
  parametros?: ParametrosGeracao;
  contextoLocais?: ContextoLocaisEspeciaisMissao;
  nivelVila?: number;
}

/**
 * Conclui a missão ao falar novamente com o NPC, consome itens exigidos, paga moedas
 * e imediatamente deixa uma nova missão disponível (somente desistir espera o dia seguinte).
 */
export function resgatarRecompensaMissaoEvento(
  estado: EstadoMissoesEvento,
  inventario: EstadoInventario,
  estacoesPresentes?: ReadonlySet<TipoItemId>,
  opcoesProxima?: OpcoesProximaMissao,
): {
  ok: boolean;
  motivo?: string;
  estado: EstadoMissoesEvento;
  inv: EstadoInventario;
  moedasPagas: number;
} {
  if (!estado.missao) {
    return { ok: false, motivo: 'Nenhuma missão ativa.', estado, inv: inventario, moedasPagas: 0 };
  }
  if (!missaoProntaParaEntrega(estado, inventario, estacoesPresentes)) {
    return {
      ok: false,
      motivo: 'Você ainda não concluiu o pedido da missão.',
      estado,
      inv: inventario,
      moedasPagas: 0,
    };
  }

  let invAtual = inventario;
  if (estado.missao.tipo === 'tutorial_vila' && estado.missao.requisitosTutorial) {
    for (const req of estado.missao.requisitosTutorial) {
      if (!req.consumir) continue;
      const rem = removerItemDaMochila(invAtual, req.itemId, req.qtd);
      if (!rem.ok) {
        return {
          ok: false,
          motivo: `Você precisa de ${req.qtd} un. de ${req.nome}.`,
          estado,
          inv: inventario,
          moedasPagas: 0,
        };
      }
      invAtual = rem.inv;
    }
  } else if (
    (estado.missao.tipo === 'trazer_carne' || estado.missao.tipo === 'coletar_argila_rio') &&
    estado.missao.itemAlvo
  ) {
    const rem = removerItemDaMochila(invAtual, estado.missao.itemAlvo, estado.missao.alvo);
    if (!rem.ok) {
      return {
        ok: false,
        motivo:
          'Você precisa de ' +
          estado.missao.alvo +
          ' un. de ' +
          (estado.missao.nomeItemAlvo ??
            (estado.missao.tipo === 'coletar_argila_rio' ? 'Terra seca (Argila)' : 'Carne Crua')) +
          '.',
        estado,
        inv: inventario,
        moedasPagas: 0,
      };
    }
    invAtual = rem.inv;
  }

  const recompensa = aplicarBonusMoedasAdorno(
    estado.missao.recompensaMoedas,
    invAtual.equipados.adorno,
  );
  const add = adicionarItemNaMochila(invAtual, 'moeda', recompensa);
  if (add.adicionados <= 0) {
    return {
      ok: false,
      motivo: 'Mochila cheia! Libere um espaço para receber as moedas.',
      estado,
      inv: inventario,
      moedasPagas: 0,
    };
  }

  const ultimos = registrarModeloRecente(estado.ultimosModelos, estado.missao.modeloId);
  const proxSeq = Math.max(0, Math.floor(estado.sequenciaDia ?? 0)) + 1;

  // No tutorial fixo da vila principal, já avança imediatamente para o próximo passo!
  if (estado.missao.tipo === 'tutorial_vila') {
    const proxPasso = (estado.tutorialPasso ?? (estado.missao.tutorialPasso ?? 1) - 1) + 1;
    if (proxPasso < PASSOS_TUTORIAL_VILA.length) {
      const biomaVila = estado.scanBiomas?.biomaVila ?? 'planicie';
      return {
        ok: true,
        estado: {
          ...estado,
          status: 'disponivel',
          tutorialPasso: proxPasso,
          ultimoTipo: 'tutorial_vila',
          ultimosModelos: ultimos,
          sequenciaDia: proxSeq,
          missao: criarMissaoTutorialPasso(proxPasso, estado.diaAtual, biomaVila),
        },
        inv: add.inv,
        moedasPagas: add.adicionados,
      };
    }
    const geradaPosTut = gerarMissaoEventoParaDia(
      estado.diaAtual,
      opcoesProxima?.seed ?? 'mundo',
      opcoesProxima?.vilaMundoX ?? 0,
      opcoesProxima?.vilaMundoZ ?? 0,
      'tutorial_vila',
      opcoesProxima?.parametros,
      estado.outraVila,
      undefined,
      {
        scanBiomas: estado.scanBiomas,
        contextoLocais: opcoesProxima?.contextoLocais,
        ehVilaPrincipal: false,
        tutorialPasso: proxPasso,
        ultimosModelos: ultimos,
        sequenciaDia: proxSeq,
        nivelVila: opcoesProxima?.nivelVila,
      },
    );
    return {
      ok: true,
      estado: {
        ...estado,
        status: 'disponivel',
        tutorialPasso: proxPasso,
        ultimoTipo: 'tutorial_vila',
        ultimosModelos: ultimos,
        sequenciaDia: proxSeq,
        missao: geradaPosTut.missao,
        scanBiomas: geradaPosTut.scanBiomas,
        outraVila: geradaPosTut.outraVilaGerada ?? estado.outraVila ?? null,
      },
      inv: add.inv,
      moedasPagas: add.adicionados,
    };
  }

  // Qualquer outra missão concluída já gera a próxima missão imediatamente disponível!
  const geradaProx = gerarMissaoEventoParaDia(
    estado.diaAtual,
    opcoesProxima?.seed ?? 'mundo',
    opcoesProxima?.vilaMundoX ?? 0,
    opcoesProxima?.vilaMundoZ ?? 0,
    estado.missao.tipo,
    opcoesProxima?.parametros,
    estado.outraVila,
    undefined,
    {
      scanBiomas: estado.scanBiomas,
      contextoLocais: opcoesProxima?.contextoLocais,
      ehVilaPrincipal: false,
      tutorialPasso: estado.tutorialPasso,
      ultimosModelos: ultimos,
      sequenciaDia: proxSeq,
      nivelVila: opcoesProxima?.nivelVila,
    },
  );
  return {
    ok: true,
    estado: {
      ...estado,
      status: 'disponivel',
      ultimoTipo: estado.missao.tipo,
      ultimosModelos: ultimos,
      sequenciaDia: proxSeq,
      missao: geradaProx.missao,
      scanBiomas: geradaProx.scanBiomas,
      outraVila: geradaProx.outraVilaGerada ?? estado.outraVila ?? null,
    },
    inv: add.inv,
    moedasPagas: add.adicionados,
  };
}

export function avancarTempoMissoesEvento(
  estado: EstadoMissoesEvento,
  horaAnterior: number,
  horasPassadas: number,
  seed: string,
  vilaMundoX: number,
  vilaMundoZ: number,
  parametros?: ParametrosGeracao,
  contextoLocais?: ContextoLocaisEspeciaisMissao,
  nivelVila?: number,
): { estado: EstadoMissoesEvento; novoDia: boolean; outraVilaGerada?: DadosOutraVila } {
  if (horasPassadas <= 0 || !Number.isFinite(horasPassadas)) {
    return { estado, novoDia: false };
  }

  const hNorm = ((horaAnterior % 24) + 24) % 24;
  const diasInteiros = Math.floor((hNorm + horasPassadas + 1e-9) / 24);
  const horasAcumuladas = estado.horasAcumuladas + horasPassadas;

  if (diasInteiros <= 0) {
    return {
      estado: { ...estado, horasAcumuladas },
      novoDia: false,
    };
  }

  const novoDiaAtual = estado.diaAtual + diasInteiros;

  if (estado.status === 'ativa' || estado.status === 'pronta_entrega') {
    return {
      estado: {
        ...estado,
        diaAtual: novoDiaAtual,
        horasAcumuladas,
      },
      novoDia: true,
    };
  }

  const { missao, outraVilaGerada, scanBiomas } = gerarMissaoEventoParaDia(
    novoDiaAtual,
    seed,
    vilaMundoX,
    vilaMundoZ,
    estado.ultimoTipo ?? estado.missao?.tipo,
    parametros,
    estado.outraVila,
    undefined,
    {
      scanBiomas: estado.scanBiomas,
      ultimosModelos: estado.ultimosModelos,
      contextoLocais,
      ehVilaPrincipal: estado.ehVilaPrincipal,
      tutorialPasso: estado.tutorialPasso,
      sequenciaDia: 0,
      nivelVila,
    },
  );

  return {
    estado: {
      ...estado,
      diaAtual: novoDiaAtual,
      horasAcumuladas,
      status: 'disponivel',
      sequenciaDia: 0,
      missao,
      scanBiomas,
      outraVila: outraVilaGerada ?? estado.outraVila ?? null,
    },
    novoDia: true,
    outraVilaGerada,
  };
}

export function formatarResumoHudMissao(
  estado: EstadoMissoesEvento,
  inventario?: EstadoInventario,
  estacoesPresentes?: ReadonlySet<TipoItemId>,
): string | null {
  if (!estado.missao) return null;
  if (estado.status !== 'ativa' && estado.status !== 'pronta_entrega') return null;

  const m = estado.missao;
  if (missaoProntaParaEntrega(estado, inventario, estacoesPresentes)) {
    return 'Missão: ' + m.titulo + ' · Volte ao aldeão da vila';
  }

  if (m.escolta) {
    if (m.escolta.estado === 'esperando') {
      return `Missão: ${m.titulo} · Encontre ${m.escolta.npcNome}`;
    }
    if (m.escolta.estado === 'seguindo') {
      return `Missão: Escolte ${m.escolta.npcNome} (${Math.round(m.escolta.vida)}/${m.escolta.vidaMax} HP)`;
    }
  }

  if (
    (m.tipo === 'trazer_carne' || m.tipo === 'coletar_argila_rio') &&
    m.itemAlvo &&
    inventario
  ) {
    const atual = Math.min(m.alvo, contarItemNaMochila(inventario, m.itemAlvo));
    return 'Missão: ' + m.titulo + ' (' + atual + '/' + m.alvo + ' un.)';
  }

  if (m.alvo > 1 && m.tipo !== 'tutorial_vila') {
    const sufixo = m.tipo === 'vender_loja' ? ' un.' : '';
    return 'Missão: ' + m.titulo + ' (' + m.progresso + '/' + m.alvo + sufixo + ')';
  }

  return 'Missão: ' + m.pedidoResumo;
}

export function sanitizarEstadoMissoesEvento(raw: unknown): EstadoMissoesEvento | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<EstadoMissoesEvento>;
  if (typeof r.diaAtual !== 'number' || r.diaAtual < 1) return null;
  const statusValidos: ReadonlySet<string> = new Set([
    'disponivel',
    'ativa',
    'pronta_entrega',
    'concluida_dia',
    'desistida_dia',
    'falhou_dia',
  ]);
  const status: StatusMissaoEvento =
    typeof r.status === 'string' && statusValidos.has(r.status)
      ? (r.status as StatusMissaoEvento)
      : 'disponivel';
  const ultimosModelos = Array.isArray(r.ultimosModelos)
    ? r.ultimosModelos.filter((m): m is string => typeof m === 'string').slice(-LIMITE_ULTIMOS_MODELOS)
    : [];
  const missaoSan = r.missao && typeof r.missao === 'object' ? (r.missao as MissaoEvento) : null;
  return {
    diaAtual: Math.floor(r.diaAtual),
    horasAcumuladas: typeof r.horasAcumuladas === 'number' ? Math.max(0, r.horasAcumuladas) : 0,
    status,
    missao: missaoSan,
    ultimoTipo: r.ultimoTipo,
    ultimosModelos,
    tutorialPasso:
      typeof r.tutorialPasso === 'number' && Number.isFinite(r.tutorialPasso)
        ? Math.max(0, Math.floor(r.tutorialPasso))
        : undefined,
    ehVilaPrincipal: typeof r.ehVilaPrincipal === 'boolean' ? r.ehVilaPrincipal : undefined,
    scanBiomas: sanitizarScanBiomasVila(r.scanBiomas),
    outraVila:
      r.outraVila &&
      typeof r.outraVila === 'object' &&
      typeof r.outraVila.mundoX === 'number' &&
      typeof r.outraVila.mundoZ === 'number'
        ? r.outraVila
        : null,
    sequenciaDia:
      typeof r.sequenciaDia === 'number' && Number.isFinite(r.sequenciaDia)
        ? Math.max(0, Math.floor(r.sequenciaDia))
        : undefined,
  };
}
