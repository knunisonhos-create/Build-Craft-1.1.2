/**
 * Sistema completo da Árvore de Habilidades Hexagonal:
 * - Hexágono central liberado desde o início (nível 1)
 * - 6 anéis (camadas) com 47 habilidades distribuídas por combate, arco, defesa,
 *   sobrevivência, coleta, magia, forja, culinária, pesca, construção, exploração e vila
 * - Para comprar uma habilidade é necessário 1 ponto e pelo menos 1 hexágono vizinho comprado
 * - Comprar TODOS os hexágonos vizinhos de uma habilidade potencializa o efeito dela
 * - XP obtido ao derrotar monstros e ao concluir missões da vila
 */

import type { TipoCriatura } from '../render/criaturas/catalogo';
import type { ClimaBioma } from './adornosLogica';

export type AnelHabilidade = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type CategoriaHabilidade =
  | 'centro'
  | 'combate'
  | 'sobrevivencia'
  | 'coleta'
  | 'magia'
  | 'oficio'
  | 'exploracao'
  | 'vila';

export type HabilidadeId =
  | 'centro'
  // Anel 1
  | 'golpe_preciso'
  | 'tiro_certo'
  | 'pele_dura'
  | 'folego'
  | 'vigor'
  | 'maos_habeis'
  | 'olho_cacador'
  // Anel 2
  | 'furia'
  | 'flecha_perfurante'
  | 'bloqueio_firme'
  | 'resistencia'
  | 'minerador'
  | 'lenhador'
  | 'passo_leve'
  | 'sentido_perigo'
  // Anel 3
  | 'chama_interna'
  | 'cura_rapida'
  | 'raizes_fortes'
  | 'forjador'
  | 'cozinheiro'
  | 'pescador'
  | 'construtor'
  | 'mensageiro'
  | 'cacador_noturno'
  // Anel 4
  | 'tempestade_arcana'
  | 'guardiao'
  | 'sangue_frio'
  | 'mestre_forja'
  | 'colheita_abundante'
  | 'explorador'
  | 'domador'
  | 'lider_vila'
  | 'passo_sombrio'
  // Anel 5
  | 'mestre_armas'
  | 'arcanista'
  | 'inquebravel'
  | 'eficiencia_total'
  | 'banquete'
  | 'cartografo'
  | 'heroi_vila'
  | 'cacador_chefes'
  | 'equilibrio'
  // Anel 6 (Exploração)
  | 'resistencia_frio'
  | 'resistencia_calor'
  | 'salto_longo'
  | 'alpinista'
  | 'nadador'
  | 'domador_feras';

export interface DefinicaoHabilidade {
  id: HabilidadeId;
  nome: string;
  anel: AnelHabilidade;
  categoria: CategoriaHabilidade;
  /** Coordenadas no canvas SVG da árvore (centro em 0, 0). */
  x: number;
  y: number;
  /** Descrição do efeito normal. */
  descricao: string;
  /** Descrição do bônus quando todos os hexágonos vizinhos estão comprados. */
  descricaoPotencializada: string;
  /** IDs dos hexágonos adjacentes no grafo (simétrico). */
  vizinhos: HabilidadeId[];
  custo: number;
}

export interface EstadoHabilidades {
  nivel: number;
  xp: number;
  pontos: number;
  desbloqueadas: HabilidadeId[];
  /** Último dia em que Herói da Vila concedeu ponto extra (máx. 1 por dia). */
  diaUltimoPontoHeroi: number;
}

export interface BonusHabilidades {
  xpMult: number;
  danoCorpoMult: number;
  danoArcoMult: number;
  arcoCargaVelMult: number;
  danoGlobalMult: number;
  danoNoturnoMult: number;
  danoChefeMult: number;
  furiaBonusPct: number;
  furiaDuracaoSeg: number;
  sangueFrioBonusPct: number;
  sangueFrioDuracaoSeg: number;
  flechaPerfurante: boolean;
  flechasExtraPerfuracao: number;
  danoRecebidoMult: number;
  escudoReducaoExtraPct: number;
  energiaRegenMult: number;
  energiaCustoMult: number;
  fomeSonoQuedaMult: number;
  coletaVelMult: number;
  picaretaVelMult: number;
  machadoVelMult: number;
  velocidadeForaCombateMult: number;
  olhoCacador: boolean;
  olhoCacadorAlcanceBonus: number;
  sentidoPerigo: boolean;
  sentidoPerigoMult: number;
  custoFogoGeloMult: number;
  custoTodosFeiticosMult: number;
  recargaFeiticosMult: number;
  curaFeiticoMult: number;
  raizesDuracaoMult: number;
  raioFogoGeloMult: number;
  escudoArcanoMult: number;
  passoSombrioCooldownMult: number;
  forjaQualidadeChance: number;
  encantoDuracaoMult: number;
  comidaRestauraMult: number;
  banquete: boolean;
  banqueteSonoMult: number;
  pescaRaroMult: number;
  construcaoVelMult: number;
  plantacaoVilaMult: number;
  mensageiroMoedasMult: number;
  liderVilaXpMult: number;
  heroiVilaPontoExtra: boolean;
  heroiVilaXpMult: number;
  exploradorMult: number;
  domadorMult: number;
  cartografoMult: number;
  inquebravel: boolean;
  inquebravelDuracaoSeg: number;
  equilibrio: boolean;
  equilibrioMinPct: number;
  frioReducaoPenalidade: number;
  calorReducaoPenalidade: number;
  saltoDistanciaMult: number;
  subirEncostasMult: number;
  nadoCustoEnergiaMult: number;
  diasParaDomarAnimal: number;
}

const MONSTROS_FORTES = new Set<string>([
  'troll',
  'monstro_neves',
  'monstro_pantano',
  'verme_areia',
  'cacto',
  'lobisomem_quad',
  'lobisomem_bipe',
  'bruxa',
  'harpia',
  'crocodilo',
]);

const CRIATURAS_NOTURNAS = new Set<string>([
  'esqueleto',
  'lobo',
  'goblin',
  'goblin_neve',
  'lobisomem_quad',
  'lobisomem_bipe',
  'bruxa',
  'cacto',
  'verme_areia',
  'monstro_neves',
  'monstro_pantano',
  'troll',
  'slime_sombrio',
  'diabrete',
]);

export function ehMonstroForte(tipo: TipoCriatura | string): boolean {
  return MONSTROS_FORTES.has(tipo);
}

export function ehCriaturaNoturna(tipo: TipoCriatura | string): boolean {
  return CRIATURAS_NOTURNAS.has(tipo);
}

export function calcularMultVelocidadeColeta(
  bonus: Pick<BonusHabilidades, 'coletaVelMult' | 'picaretaVelMult' | 'machadoVelMult'>,
  armaId: string | null | undefined,
): number {
  let mult = bonus.coletaVelMult;
  if (armaId?.startsWith('picareta_')) {
    mult *= bonus.picaretaVelMult;
  } else if (armaId?.startsWith('machado_')) {
    mult *= bonus.machadoVelMult;
  }
  return mult;
}

export const COR_CATEGORIA_HABILIDADE: Record<CategoriaHabilidade, { hex: string; borda: string; label: string }> = {
  centro: { hex: '#f4c668', borda: '#fef08a', label: 'Origem' },
  combate: { hex: '#f97316', borda: '#fdba74', label: 'Combate' },
  sobrevivencia: { hex: '#22c55e', borda: '#86efac', label: 'Sobrevivência' },
  coleta: { hex: '#eab308', borda: '#fde047', label: 'Coleta' },
  magia: { hex: '#a855f7', borda: '#d8b4fe', label: 'Magia' },
  oficio: { hex: '#38bdf8', borda: '#7dd3fc', label: 'Ofício' },
  exploracao: { hex: '#14b8a6', borda: '#5eead4', label: 'Exploração' },
  vila: { hex: '#fb7185', borda: '#fda4af', label: 'Vila' },
};

const RAIO_ANEL: Record<AnelHabilidade, number> = {
  0: 0,
  1: 96,
  2: 186,
  3: 278,
  4: 372,
  5: 464,
  6: 558,
};

function posAnel(anel: AnelHabilidade, idx: number, total: number, offsetRad = -Math.PI / 2): { x: number; y: number } {
  const r = RAIO_ANEL[anel];
  if (r === 0) return { x: 0, y: 0 };
  const ang = offsetRad + (idx / total) * Math.PI * 2;
  return {
    x: Math.round(Math.cos(ang) * r),
    y: Math.round(Math.sin(ang) * r),
  };
}

interface SpecSemVizinhos {
  id: HabilidadeId;
  nome: string;
  anel: AnelHabilidade;
  categoria: CategoriaHabilidade;
  x: number;
  y: number;
  descricao: string;
  descricaoPotencializada: string;
  custo?: number;
}

const ANEL_1: HabilidadeId[] = [
  'golpe_preciso',
  'tiro_certo',
  'pele_dura',
  'vigor',
  'folego',
  'maos_habeis',
  'olho_cacador',
];

const ANEL_2: HabilidadeId[] = [
  'furia',
  'flecha_perfurante',
  'bloqueio_firme',
  'resistencia',
  'minerador',
  'lenhador',
  'passo_leve',
  'sentido_perigo',
];

const ANEL_3: HabilidadeId[] = [
  'chama_interna',
  'cura_rapida',
  'raizes_fortes',
  'forjador',
  'cozinheiro',
  'pescador',
  'construtor',
  'mensageiro',
  'cacador_noturno',
];

const ANEL_4: HabilidadeId[] = [
  'tempestade_arcana',
  'guardiao',
  'sangue_frio',
  'mestre_forja',
  'colheita_abundante',
  'explorador',
  'domador',
  'lider_vila',
  'passo_sombrio',
];

const ANEL_5: HabilidadeId[] = [
  'mestre_armas',
  'arcanista',
  'inquebravel',
  'eficiencia_total',
  'banquete',
  'cartografo',
  'heroi_vila',
  'cacador_chefes',
  'equilibrio',
];

const ANEL_6: HabilidadeId[] = [
  'resistencia_frio',
  'resistencia_calor',
  'salto_longo',
  'alpinista',
  'nadador',
  'domador_feras',
];

const SPECS_BASE: SpecSemVizinhos[] = [
  // Centro
  {
    id: 'centro',
    nome: 'Coração do Aventureiro',
    anel: 0,
    categoria: 'centro',
    x: 0,
    y: 0,
    descricao: 'Origem da sua jornada. Concede +5% de XP ganho em combates e missões.',
    descricaoPotencializada: 'Potencializado (todos os 7 vizinhos): bônus de XP sobe para +15%!',
    custo: 0,
  },

  // Anel 1 (7)
  {
    id: 'golpe_preciso',
    nome: 'Golpe Preciso',
    anel: 1,
    categoria: 'combate',
    ...posAnel(1, 0, 7),
    descricao: '+8% de dano com armas corpo a corpo.',
    descricaoPotencializada: 'Potencializado: +16% de dano corpo a corpo.',
  },
  {
    id: 'tiro_certo',
    nome: 'Tiro Certo',
    anel: 1,
    categoria: 'combate',
    ...posAnel(1, 1, 7),
    descricao: 'Carrega o tiro de flecha 30% mais rápido.',
    descricaoPotencializada: 'Potencializado: carrega o tiro de flecha 50% mais rápido.',
  },
  {
    id: 'pele_dura',
    nome: 'Pele Dura',
    anel: 1,
    categoria: 'sobrevivencia',
    ...posAnel(1, 2, 7),
    descricao: '-6% de dano recebido.',
    descricaoPotencializada: 'Potencializado: -12% de dano recebido.',
  },
  {
    id: 'vigor',
    nome: 'Vigor',
    anel: 1,
    categoria: 'sobrevivencia',
    ...posAnel(1, 3, 7),
    descricao: 'Consome 25% menos energia em ações e combate.',
    descricaoPotencializada: 'Potencializado: consome 40% menos energia em ações e combate.',
  },
  {
    id: 'folego',
    nome: 'Fôlego',
    anel: 1,
    categoria: 'sobrevivencia',
    ...posAnel(1, 4, 7),
    descricao: 'Energia regenera 15% mais rápido.',
    descricaoPotencializada: 'Potencializado: energia regenera 30% mais rápido.',
  },
  {
    id: 'maos_habeis',
    nome: 'Mãos Hábeis',
    anel: 1,
    categoria: 'coleta',
    ...posAnel(1, 5, 7),
    descricao: 'Coleta de recursos 10% mais rápida.',
    descricaoPotencializada: 'Potencializado: coleta de recursos 20% mais rápida.',
  },
  {
    id: 'olho_cacador',
    nome: 'Olho de Caçador',
    anel: 1,
    categoria: 'exploracao',
    ...posAnel(1, 6, 7),
    descricao: 'Exibe barra de vida sobre monstros hostis próximos.',
    descricaoPotencializada: 'Potencializado: aumenta o alcance das barras de vida sobre monstros.',
  },

  // Anel 2 (8)
  {
    id: 'furia',
    nome: 'Fúria',
    anel: 2,
    categoria: 'combate',
    ...posAnel(2, 0, 8),
    descricao: 'Após matar um monstro, o próximo ataque causa +15% de dano (5 s).',
    descricaoPotencializada: 'Potencializado: bônus sobe para +28% de dano por 7 s.',
  },
  {
    id: 'flecha_perfurante',
    nome: 'Flecha Perfurante',
    anel: 2,
    categoria: 'combate',
    ...posAnel(2, 1, 8),
    descricao: 'Flechas atravessam o primeiro alvo.',
    descricaoPotencializada: 'Potencializado: flechas atravessam até 2 alvos.',
  },
  {
    id: 'bloqueio_firme',
    nome: 'Bloqueio Firme',
    anel: 2,
    categoria: 'combate',
    ...posAnel(2, 2, 8),
    descricao: 'Escudo reduz 20% mais dano.',
    descricaoPotencializada: 'Potencializado: escudo reduz 35% mais dano.',
  },
  {
    id: 'resistencia',
    nome: 'Resistência',
    anel: 2,
    categoria: 'sobrevivencia',
    ...posAnel(2, 3, 8),
    descricao: 'Fome e sono caem 12% mais devagar.',
    descricaoPotencializada: 'Potencializado: fome e sono caem 24% mais devagar.',
  },
  {
    id: 'minerador',
    nome: 'Minerador',
    anel: 2,
    categoria: 'coleta',
    ...posAnel(2, 4, 8),
    descricao: 'Picareta quebra blocos 15% mais rápido.',
    descricaoPotencializada: 'Potencializado: picareta quebra blocos 28% mais rápido.',
  },
  {
    id: 'lenhador',
    nome: 'Lenhador',
    anel: 2,
    categoria: 'coleta',
    ...posAnel(2, 5, 8),
    descricao: 'Machado corta árvores 15% mais rápido.',
    descricaoPotencializada: 'Potencializado: machado corta árvores 28% mais rápido.',
  },
  {
    id: 'passo_leve',
    nome: 'Passo Leve',
    anel: 2,
    categoria: 'exploracao',
    ...posAnel(2, 6, 8),
    descricao: 'Move 8% mais rápido fora de combate.',
    descricaoPotencializada: 'Potencializado: move 15% mais rápido fora de combate.',
  },
  {
    id: 'sentido_perigo',
    nome: 'Sentido do Perigo',
    anel: 2,
    categoria: 'exploracao',
    ...posAnel(2, 7, 8),
    descricao: 'Mostra monstros hostis próximos no minimapa e no mapa (16 tiles).',
    descricaoPotencializada: 'Potencializado: dobra o alcance de detecção de monstros no minimapa (32 tiles).',
  },

  // Anel 3 (9)
  {
    id: 'chama_interna',
    nome: 'Chama Interna',
    anel: 3,
    categoria: 'magia',
    ...posAnel(3, 0, 9),
    descricao: 'Feitiços de fogo e gelo custam 15% menos energia.',
    descricaoPotencializada: 'Potencializado: custam 28% menos energia.',
  },
  {
    id: 'cura_rapida',
    nome: 'Cura Rápida',
    anel: 3,
    categoria: 'magia',
    ...posAnel(3, 1, 9),
    descricao: 'Feitiço de cura restaura 20% mais vida.',
    descricaoPotencializada: 'Potencializado: restaura 40% mais vida.',
  },
  {
    id: 'raizes_fortes',
    nome: 'Raízes Fortes',
    anel: 3,
    categoria: 'magia',
    ...posAnel(3, 2, 9),
    descricao: 'Feitiço de raízes dura 30% mais.',
    descricaoPotencializada: 'Potencializado: dura 55% mais.',
  },
  {
    id: 'forjador',
    nome: 'Forjador',
    anel: 3,
    categoria: 'oficio',
    ...posAnel(3, 3, 9),
    descricao: 'Itens forjados têm 10% de chance de sair com qualidade melhor.',
    descricaoPotencializada: 'Potencializado: chance sobe para 22%.',
  },
  {
    id: 'cozinheiro',
    nome: 'Cozinheiro',
    anel: 3,
    categoria: 'oficio',
    ...posAnel(3, 4, 9),
    descricao: 'Comidas restauram 15% mais fome e energia.',
    descricaoPotencializada: 'Potencializado: restauram 30% mais fome e energia.',
  },
  {
    id: 'pescador',
    nome: 'Pescador',
    anel: 3,
    categoria: 'oficio',
    ...posAnel(3, 5, 9),
    descricao: 'Pesca tem 20% mais chance de peixe raro.',
    descricaoPotencializada: 'Potencializado: 40% mais chance de peixe raro.',
  },
  {
    id: 'construtor',
    nome: 'Construtor',
    anel: 3,
    categoria: 'oficio',
    ...posAnel(3, 6, 9),
    descricao: 'Estações e estruturas são construídas 20% mais rápido.',
    descricaoPotencializada: 'Potencializado: construções 35% mais rápidas.',
  },
  {
    id: 'mensageiro',
    nome: 'Mensageiro',
    anel: 3,
    categoria: 'vila',
    ...posAnel(3, 7, 9),
    descricao: 'Missões de levar mensagem dão 25% mais moedas.',
    descricaoPotencializada: 'Potencializado: dão 45% mais moedas.',
  },
  {
    id: 'cacador_noturno',
    nome: 'Caçador Noturno',
    anel: 3,
    categoria: 'combate',
    ...posAnel(3, 8, 9),
    descricao: '+12% de dano contra monstros da noite.',
    descricaoPotencializada: 'Potencializado: +24% de dano contra monstros da noite.',
  },

  // Anel 4 (9)
  {
    id: 'tempestade_arcana',
    nome: 'Tempestade Arcana',
    anel: 4,
    categoria: 'magia',
    ...posAnel(4, 0, 9),
    descricao: 'Bola de Fogo e Lança de Gelo têm raio 20% maior.',
    descricaoPotencializada: 'Potencializado: raio 38% maior.',
  },
  {
    id: 'guardiao',
    nome: 'Guardião',
    anel: 4,
    categoria: 'magia',
    ...posAnel(4, 1, 9),
    descricao: 'Escudo Arcano absorve 25% mais dano.',
    descricaoPotencializada: 'Potencializado: absorve 45% mais dano.',
  },
  {
    id: 'sangue_frio',
    nome: 'Sangue Frio',
    anel: 4,
    categoria: 'combate',
    ...posAnel(4, 2, 9),
    descricao: 'Ao ficar com menos de 30% de vida, ganha +10% de dano por 8 s.',
    descricaoPotencializada: 'Potencializado: +22% de dano por 12 s.',
  },
  {
    id: 'mestre_forja',
    nome: 'Mestre da Forja',
    anel: 4,
    categoria: 'oficio',
    ...posAnel(4, 3, 9),
    descricao: 'Encantamentos de arma duram 30% mais.',
    descricaoPotencializada: 'Potencializado: duram 55% mais.',
  },
  {
    id: 'colheita_abundante',
    nome: 'Colheita Abundante',
    anel: 4,
    categoria: 'vila',
    ...posAnel(4, 4, 9),
    descricao: 'Plantação da vila produz 20% mais.',
    descricaoPotencializada: 'Potencializado: produz 40% mais.',
  },
  {
    id: 'explorador',
    nome: 'Explorador',
    anel: 4,
    categoria: 'exploracao',
    ...posAnel(4, 5, 9),
    descricao: 'Luneta e bússola revelam pontos de interesse mais longe.',
    descricaoPotencializada: 'Potencializado: alcance ampliado em 60%.',
  },
  {
    id: 'domador',
    nome: 'Domador',
    anel: 4,
    categoria: 'sobrevivencia',
    ...posAnel(4, 6, 9),
    descricao: 'Animais domesticados (ovelha etc.) ficam mais tempo calmos.',
    descricaoPotencializada: 'Potencializado: permanecem calmos pelo dobro do tempo.',
  },
  {
    id: 'lider_vila',
    nome: 'Líder de Vila',
    anel: 4,
    categoria: 'vila',
    ...posAnel(4, 7, 9),
    descricao: 'Missões de eliminar monstros dão 30% mais XP.',
    descricaoPotencializada: 'Potencializado: dão 55% mais XP.',
  },
  {
    id: 'passo_sombrio',
    nome: 'Passo Sombrio',
    anel: 4,
    categoria: 'magia',
    ...posAnel(4, 8, 9),
    descricao: 'Feitiço Passo Sombrio tem cooldown 25% menor.',
    descricaoPotencializada: 'Potencializado: cooldown 40% menor.',
  },

  // Anel 5 (9)
  {
    id: 'mestre_armas',
    nome: 'Mestre de Armas',
    anel: 5,
    categoria: 'combate',
    ...posAnel(5, 0, 9),
    descricao: '+10% de dano com qualquer arma.',
    descricaoPotencializada: 'Potencializado: +20% de dano com qualquer arma.',
  },
  {
    id: 'arcanista',
    nome: 'Arcanista',
    anel: 5,
    categoria: 'magia',
    ...posAnel(5, 1, 9),
    descricao: 'Todos os feitiços custam 10% menos energia e recarregam 10% mais rápido.',
    descricaoPotencializada: 'Potencializado: 20% menos energia e recarga 20% mais rápida.',
  },
  {
    id: 'inquebravel',
    nome: 'Inquebrável',
    anel: 5,
    categoria: 'sobrevivencia',
    ...posAnel(5, 2, 9),
    descricao: 'Quando a vida chega a 1, ganha 2 s de invulnerabilidade (1× por combate).',
    descricaoPotencializada: 'Potencializado: 4 s de invulnerabilidade.',
  },
  {
    id: 'eficiencia_total',
    nome: 'Eficiência Total',
    anel: 5,
    categoria: 'coleta',
    ...posAnel(5, 3, 9),
    descricao: 'Todas as ferramentas quebram recursos 10% mais rápido.',
    descricaoPotencializada: 'Potencializado: 22% mais rápido.',
  },
  {
    id: 'banquete',
    nome: 'Banquete',
    anel: 5,
    categoria: 'sobrevivencia',
    ...posAnel(5, 4, 9),
    descricao: 'Comer restaura fome e sono ao mesmo tempo.',
    descricaoPotencializada: 'Potencializado: restaura +25% bônus de sono ao comer.',
  },
  {
    id: 'cartografo',
    nome: 'Cartógrafo',
    anel: 5,
    categoria: 'exploracao',
    ...posAnel(5, 5, 9),
    descricao: 'Mapa mostra biomas e estruturas a uma distância maior.',
    descricaoPotencializada: 'Potencializado: revela uma área muito mais ampla ao explorar.',
  },
  {
    id: 'heroi_vila',
    nome: 'Herói da Vila',
    anel: 5,
    categoria: 'vila',
    ...posAnel(5, 6, 9),
    descricao: 'Completar qualquer missão de vila dá 1 ponto de habilidade extra (máx. 1/dia).',
    descricaoPotencializada: 'Potencializado: também concede +25% de XP bônus em missões.',
  },
  {
    id: 'cacador_chefes',
    nome: 'Caçador de Chefes',
    anel: 5,
    categoria: 'combate',
    ...posAnel(5, 7, 9),
    descricao: '+20% de dano contra trolls e monstros fortes.',
    descricaoPotencializada: 'Potencializado: +35% de dano contra trolls e monstros fortes.',
  },
  {
    id: 'equilibrio',
    nome: 'Equilíbrio',
    anel: 5,
    categoria: 'sobrevivencia',
    ...posAnel(5, 8, 9),
    descricao: 'Fome, sono e energia nunca caem abaixo de 15% enquanto em movimento.',
    descricaoPotencializada: 'Potencializado: piso sobe para 22% em movimento.',
  },

  // Anel 6 (6 - Exploração)
  {
    id: 'resistencia_frio',
    nome: 'Sangue Ártico',
    anel: 6,
    categoria: 'exploracao',
    ...posAnel(6, 0, 6),
    descricao: 'Reduz pela metade a penalidade de +50% de energia do frio em qualquer ação (+25%).',
    descricaoPotencializada: 'Potencializado: elimina completamente a penalidade de energia do frio.',
  },
  {
    id: 'resistencia_calor',
    nome: 'Filho do Sol',
    anel: 6,
    categoria: 'exploracao',
    ...posAnel(6, 1, 6),
    descricao: 'Reduz pela metade a penalidade de +50% de energia do calor em qualquer ação (+25%).',
    descricaoPotencializada: 'Potencializado: elimina completamente a penalidade de energia do calor.',
  },
  {
    id: 'salto_longo',
    nome: 'Salto Longo',
    anel: 6,
    categoria: 'exploracao',
    ...posAnel(6, 2, 6),
    descricao: 'Salta 50% mais longe em qualquer direção.',
    descricaoPotencializada: 'Potencializado: salta 100% mais longe (dobro da distância).',
  },
  {
    id: 'alpinista',
    nome: 'Alpinista',
    anel: 6,
    categoria: 'exploracao',
    ...posAnel(6, 3, 6),
    descricao: 'Permite subir encostas 25% maiores.',
    descricaoPotencializada: 'Potencializado: permite subir encostas 50% maiores.',
  },
  {
    id: 'nadador',
    nome: 'Nadador',
    anel: 6,
    categoria: 'exploracao',
    ...posAnel(6, 4, 6),
    descricao: 'Nadar consome 30% menos energia.',
    descricaoPotencializada: 'Potencializado: nadar consome 60% menos energia.',
  },
  {
    id: 'domador_feras',
    nome: 'Domador de Feras',
    anel: 6,
    categoria: 'exploracao',
    ...posAnel(6, 5, 6),
    descricao: 'Doma animais na gaiola com apenas 2 dias de alimentação.',
    descricaoPotencializada: 'Potencializado: doma animais com apenas 1 único dia de alimentação.',
  },
];

function montarGrafoHabilidades(): {
  catalogo: Record<HabilidadeId, DefinicaoHabilidade>;
  lista: DefinicaoHabilidade[];
  arestas: Array<[HabilidadeId, HabilidadeId]>;
} {
  const mapaViz = new Map<HabilidadeId, Set<HabilidadeId>>();
  for (const s of SPECS_BASE) {
    mapaViz.set(s.id, new Set());
  }
  const ligar = (a: HabilidadeId, b: HabilidadeId) => {
    if (a === b) return;
    mapaViz.get(a)?.add(b);
    mapaViz.get(b)?.add(a);
  };

  // Centro <-> todos do Anel 1
  for (const id of ANEL_1) ligar('centro', id);

  // Ligações laterais dentro de cada anel
  const aneis: HabilidadeId[][] = [ANEL_1, ANEL_2, ANEL_3, ANEL_4, ANEL_5, ANEL_6];
  for (const anel of aneis) {
    for (let i = 0; i < anel.length; i++) {
      ligar(anel[i], anel[(i + 1) % anel.length]);
    }
  }

  // Ligações radiais entre anéis adjacentes (mais próximo angularmente)
  const specPorId = new Map(SPECS_BASE.map((s) => [s.id, s]));
  for (let ai = 0; ai < aneis.length - 1; ai++) {
    const interno = aneis[ai];
    const externo = aneis[ai + 1];
    for (const idExt of externo) {
      const sExt = specPorId.get(idExt)!;
      const aExt = Math.atan2(sExt.y, sExt.x);
      let melhor = interno[0];
      let melhorDiff = Infinity;
      for (const idInt of interno) {
        const sInt = specPorId.get(idInt)!;
        const aInt = Math.atan2(sInt.y, sInt.x);
        const diff = Math.abs(Math.atan2(Math.sin(aExt - aInt), Math.cos(aExt - aInt)));
        if (diff < melhorDiff) {
          melhorDiff = diff;
          melhor = idInt;
        }
      }
      ligar(idExt, melhor);
    }
    // Garante que cada nó interno também tenha ao menos 1 conexão para fora
    for (const idInt of interno) {
      const sInt = specPorId.get(idInt)!;
      const temExterno = Array.from(mapaViz.get(idInt) ?? []).some(
        (v) => (specPorId.get(v)?.anel ?? 0) === sInt.anel + 1,
      );
      if (!temExterno) {
        const aInt = Math.atan2(sInt.y, sInt.x);
        let melhor = externo[0];
        let melhorDiff = Infinity;
        for (const idExt of externo) {
          const sExt = specPorId.get(idExt)!;
          const aExt = Math.atan2(sExt.y, sExt.x);
          const diff = Math.abs(Math.atan2(Math.sin(aExt - aInt), Math.cos(aExt - aInt)));
          if (diff < melhorDiff) {
            melhorDiff = diff;
            melhor = idExt;
          }
        }
        ligar(idInt, melhor);
      }
    }
  }

  const catalogo = {} as Record<HabilidadeId, DefinicaoHabilidade>;
  const lista: DefinicaoHabilidade[] = [];
  const arestasVistas = new Set<string>();
  const arestas: Array<[HabilidadeId, HabilidadeId]> = [];

  for (const s of SPECS_BASE) {
    const vizinhos = Array.from(mapaViz.get(s.id) ?? []);
    const def: DefinicaoHabilidade = {
      ...s,
      custo: s.custo ?? 1,
      vizinhos,
    };
    catalogo[s.id] = def;
    lista.push(def);
    for (const v of vizinhos) {
      const k = s.id < v ? `${s.id}|${v}` : `${v}|${s.id}`;
      if (!arestasVistas.has(k)) {
        arestasVistas.add(k);
        arestas.push([s.id, v]);
      }
    }
  }

  return { catalogo, lista, arestas };
}

const GRAFO = montarGrafoHabilidades();

export const CATALOGO_HABILIDADES: Record<HabilidadeId, DefinicaoHabilidade> = GRAFO.catalogo;
export const LISTA_HABILIDADES: DefinicaoHabilidade[] = GRAFO.lista;
export const ARESTAS_HABILIDADES: ReadonlyArray<[HabilidadeId, HabilidadeId]> = GRAFO.arestas;

export function xpParaProximoNivel(nivel: number): number {
  const n = Math.max(1, Math.floor(nivel));
  return 60 + (n - 1) * 40;
}

export function criarEstadoHabilidadesInicial(): EstadoHabilidades {
  return {
    nivel: 1,
    xp: 0,
    pontos: 1,
    desbloqueadas: ['centro'],
    diaUltimoPontoHeroi: 0,
  };
}

export function sanitizarEstadoHabilidades(raw: unknown): EstadoHabilidades {
  if (!raw || typeof raw !== 'object') return criarEstadoHabilidadesInicial();
  const r = raw as Partial<EstadoHabilidades>;
  const set = new Set<HabilidadeId>(['centro']);
  if (Array.isArray(r.desbloqueadas)) {
    for (const id of r.desbloqueadas) {
      if (typeof id === 'string' && id in CATALOGO_HABILIDADES) {
        set.add(id as HabilidadeId);
      }
    }
  }
  const nivel =
    typeof r.nivel === 'number' && Number.isFinite(r.nivel)
      ? Math.max(1, Math.floor(r.nivel))
      : 1;
  const xp =
    typeof r.xp === 'number' && Number.isFinite(r.xp)
      ? Math.max(0, Math.floor(r.xp))
      : 0;
  const pontos =
    typeof r.pontos === 'number' && Number.isFinite(r.pontos)
      ? Math.max(0, Math.floor(r.pontos))
      : 0;
  const diaUltimoPontoHeroi =
    typeof r.diaUltimoPontoHeroi === 'number' && Number.isFinite(r.diaUltimoPontoHeroi)
      ? Math.max(0, Math.floor(r.diaUltimoPontoHeroi))
      : 0;
  return {
    nivel,
    xp,
    pontos,
    desbloqueadas: Array.from(set),
    diaUltimoPontoHeroi,
  };
}

export function temHabilidade(estado: EstadoHabilidades, id: HabilidadeId): boolean {
  return estado.desbloqueadas.includes(id);
}

/** Uma habilidade está potencializada quando ela E todos os seus hexágonos vizinhos estão comprados. */
export function estaPotencializada(estado: EstadoHabilidades, id: HabilidadeId): boolean {
  const def = CATALOGO_HABILIDADES[id];
  if (!def || def.vizinhos.length === 0) return false;
  if (!estado.desbloqueadas.includes(id)) return false;
  const set = new Set(estado.desbloqueadas);
  return def.vizinhos.every((v) => set.has(v));
}

export function contarVizinhosComprados(estado: EstadoHabilidades, id: HabilidadeId): { comprados: number; total: number } {
  const def = CATALOGO_HABILIDADES[id];
  if (!def) return { comprados: 0, total: 0 };
  const set = new Set(estado.desbloqueadas);
  let comprados = 0;
  for (const v of def.vizinhos) {
    if (set.has(v)) comprados++;
  }
  return { comprados, total: def.vizinhos.length };
}

export function podeComprarHabilidade(
  estado: EstadoHabilidades,
  id: HabilidadeId,
): { pode: boolean; motivo?: string } {
  const def = CATALOGO_HABILIDADES[id];
  if (!def) return { pode: false, motivo: 'Habilidade inválida.' };
  if (estado.desbloqueadas.includes(id)) {
    return { pode: false, motivo: 'Habilidade já desbloqueada.' };
  }
  const set = new Set(estado.desbloqueadas);
  const temVizinho = def.vizinhos.some((v) => set.has(v));
  if (!temVizinho) {
    return { pode: false, motivo: 'Desbloqueie um hexágono adjacente primeiro.' };
  }
  if (estado.pontos < def.custo) {
    return { pode: false, motivo: 'Pontos de habilidade insuficientes.' };
  }
  return { pode: true };
}

export function comprarHabilidade(
  estado: EstadoHabilidades,
  id: HabilidadeId,
): { ok: boolean; estado: EstadoHabilidades; motivo?: string } {
  const check = podeComprarHabilidade(estado, id);
  if (!check.pode) {
    return { ok: false, estado, motivo: check.motivo };
  }
  const def = CATALOGO_HABILIDADES[id];
  return {
    ok: true,
    estado: {
      ...estado,
      pontos: estado.pontos - def.custo,
      desbloqueadas: [...estado.desbloqueadas, id],
    },
  };
}

export function calcularXpMonstro(tipo: TipoCriatura | string): number {
  switch (tipo) {
    case 'troll':
    case 'monstro_neves':
      return 85;
    case 'lobisomem_quad':
    case 'lobisomem_bipe':
    case 'bruxa':
    case 'verme_areia':
      return 48;
    case 'monstro_pantano':
    case 'crocodilo':
    case 'harpia':
      return 40;
    case 'ladra':
    case 'escorpiao':
    case 'goblin_neve':
    case 'cacto':
      return 26;
    case 'diabrete':
      return 30;
    case 'esqueleto':
    case 'lobo':
    case 'goblin':
    case 'slime_sombrio':
      return 24;
    case 'slime':
    case 'gosma':
      return 20;
    case 'javali':
    case 'vaca':
    case 'ovelha':
    case 'cavalo':
    case 'raposa':
      return 12;
    case 'coelho':
    case 'galinha':
    case 'pombo':
    case 'sapo':
      return 6;
    default:
      return 16;
  }
}

export function concederXpHabilidades(
  estado: EstadoHabilidades,
  xpBruto: number,
  aplicarBonusCentro = true,
): {
  estado: EstadoHabilidades;
  xpGanho: number;
  subiuNivel: boolean;
  niveisGanhos: number;
} {
  if (xpBruto <= 0 || !Number.isFinite(xpBruto)) {
    return { estado, xpGanho: 0, subiuNivel: false, niveisGanhos: 0 };
  }
  const bonus = aplicarBonusCentro
    ? estaPotencializada(estado, 'centro')
      ? 1.15
      : 1.05
    : 1;
  const xpGanho = Math.max(1, Math.round(xpBruto * bonus));
  let nivel = estado.nivel;
  let xp = estado.xp + xpGanho;
  let pontos = estado.pontos;
  let niveisGanhos = 0;
  let req = xpParaProximoNivel(nivel);
  while (xp >= req) {
    xp -= req;
    nivel += 1;
    pontos += 1;
    niveisGanhos += 1;
    req = xpParaProximoNivel(nivel);
  }
  return {
    estado: {
      ...estado,
      nivel,
      xp,
      pontos,
    },
    xpGanho,
    subiuNivel: niveisGanhos > 0,
    niveisGanhos,
  };
}

export function concederPontoHeroiDaVila(
  estado: EstadoHabilidades,
  diaAtual: number,
): { estado: EstadoHabilidades; concedeu: boolean } {
  const dia = Math.max(1, Math.floor(diaAtual));
  if (!temHabilidade(estado, 'heroi_vila')) {
    return { estado, concedeu: false };
  }
  if (estado.diaUltimoPontoHeroi >= dia) {
    return { estado, concedeu: false };
  }
  return {
    estado: {
      ...estado,
      pontos: estado.pontos + 1,
      diaUltimoPontoHeroi: dia,
    },
    concedeu: true,
  };
}

export function calcularBonusHabilidades(estado: EstadoHabilidades): BonusHabilidades {
  const set = new Set(estado.desbloqueadas);
  const tem = (id: HabilidadeId) => set.has(id);
  const pot = (id: HabilidadeId) => estaPotencializada(estado, id);

  let danoCorpo = 1;
  if (tem('golpe_preciso')) danoCorpo += pot('golpe_preciso') ? 0.16 : 0.08;

  const danoArco = 1;
  const arcoCargaVel = tem('tiro_certo') ? (pot('tiro_certo') ? 1.5 : 1.3) : 1;

  let danoGlobal = 1;
  if (tem('mestre_armas')) danoGlobal += pot('mestre_armas') ? 0.2 : 0.1;

  let danoRecebido = 1;
  if (tem('pele_dura')) danoRecebido *= pot('pele_dura') ? 0.88 : 0.94;

  let coletaVel = 1;
  if (tem('maos_habeis')) coletaVel += pot('maos_habeis') ? 0.2 : 0.1;
  if (tem('eficiencia_total')) coletaVel += pot('eficiencia_total') ? 0.22 : 0.1;

  return {
    xpMult: pot('centro') ? 1.15 : 1.05,
    danoCorpoMult: danoCorpo,
    danoArcoMult: danoArco,
    arcoCargaVelMult: arcoCargaVel,
    danoGlobalMult: danoGlobal,
    danoNoturnoMult: tem('cacador_noturno') ? (pot('cacador_noturno') ? 1.24 : 1.12) : 1,
    danoChefeMult: tem('cacador_chefes') ? (pot('cacador_chefes') ? 1.35 : 1.2) : 1,
    furiaBonusPct: tem('furia') ? (pot('furia') ? 28 : 15) : 0,
    furiaDuracaoSeg: tem('furia') ? (pot('furia') ? 7 : 5) : 0,
    sangueFrioBonusPct: tem('sangue_frio') ? (pot('sangue_frio') ? 22 : 10) : 0,
    sangueFrioDuracaoSeg: tem('sangue_frio') ? (pot('sangue_frio') ? 12 : 8) : 0,
    flechaPerfurante: tem('flecha_perfurante'),
    flechasExtraPerfuracao: tem('flecha_perfurante') ? (pot('flecha_perfurante') ? 2 : 1) : 0,
    danoRecebidoMult: danoRecebido,
    escudoReducaoExtraPct: tem('bloqueio_firme') ? (pot('bloqueio_firme') ? 35 : 20) : 0,
    energiaRegenMult: tem('folego') ? (pot('folego') ? 1.3 : 1.15) : 1,
    energiaCustoMult: tem('vigor') ? (pot('vigor') ? 0.6 : 0.75) : 1,
    fomeSonoQuedaMult: tem('resistencia') ? (pot('resistencia') ? 0.76 : 0.88) : 1,
    coletaVelMult: coletaVel,
    picaretaVelMult: tem('minerador') ? (pot('minerador') ? 1.28 : 1.15) : 1,
    machadoVelMult: tem('lenhador') ? (pot('lenhador') ? 1.28 : 1.15) : 1,
    velocidadeForaCombateMult: tem('passo_leve') ? (pot('passo_leve') ? 1.15 : 1.08) : 1,
    olhoCacador: tem('olho_cacador'),
    olhoCacadorAlcanceBonus: tem('olho_cacador') ? (pot('olho_cacador') ? 16 : 8) : 0,
    sentidoPerigo: tem('sentido_perigo'),
    sentidoPerigoMult: tem('sentido_perigo') ? (pot('sentido_perigo') ? 2.0 : 1.45) : 1,
    custoFogoGeloMult: tem('chama_interna') ? (pot('chama_interna') ? 0.72 : 0.85) : 1,
    custoTodosFeiticosMult: tem('arcanista') ? (pot('arcanista') ? 0.8 : 0.9) : 1,
    recargaFeiticosMult: tem('arcanista') ? (pot('arcanista') ? 0.8 : 0.9) : 1,
    curaFeiticoMult: tem('cura_rapida') ? (pot('cura_rapida') ? 1.4 : 1.2) : 1,
    raizesDuracaoMult: tem('raizes_fortes') ? (pot('raizes_fortes') ? 1.55 : 1.3) : 1,
    raioFogoGeloMult: tem('tempestade_arcana') ? (pot('tempestade_arcana') ? 1.38 : 1.2) : 1,
    escudoArcanoMult: tem('guardiao') ? (pot('guardiao') ? 1.45 : 1.25) : 1,
    passoSombrioCooldownMult: tem('passo_sombrio') ? (pot('passo_sombrio') ? 0.6 : 0.75) : 1,
    forjaQualidadeChance: tem('forjador') ? (pot('forjador') ? 0.22 : 0.1) : 0,
    encantoDuracaoMult: tem('mestre_forja') ? (pot('mestre_forja') ? 1.55 : 1.3) : 1,
    comidaRestauraMult: tem('cozinheiro') ? (pot('cozinheiro') ? 1.3 : 1.15) : 1,
    banquete: tem('banquete'),
    banqueteSonoMult: tem('banquete') && pot('banquete') ? 1.25 : 1,
    pescaRaroMult: tem('pescador') ? (pot('pescador') ? 1.4 : 1.2) : 1,
    construcaoVelMult: tem('construtor') ? (pot('construtor') ? 1.35 : 1.2) : 1,
    plantacaoVilaMult: tem('colheita_abundante') ? (pot('colheita_abundante') ? 1.4 : 1.2) : 1,
    mensageiroMoedasMult: tem('mensageiro') ? (pot('mensageiro') ? 1.45 : 1.25) : 1,
    liderVilaXpMult: tem('lider_vila') ? (pot('lider_vila') ? 1.55 : 1.3) : 1,
    heroiVilaPontoExtra: tem('heroi_vila'),
    heroiVilaXpMult: tem('heroi_vila') && pot('heroi_vila') ? 1.25 : 1,
    exploradorMult: tem('explorador') ? (pot('explorador') ? 1.6 : 1.3) : 1,
    domadorMult: tem('domador') ? (pot('domador') ? 2.0 : 1.4) : 1,
    cartografoMult: tem('cartografo') ? (pot('cartografo') ? 1.85 : 1.4) : 1,
    inquebravel: tem('inquebravel'),
    inquebravelDuracaoSeg: tem('inquebravel') ? (pot('inquebravel') ? 4 : 2) : 0,
    equilibrio: tem('equilibrio'),
    equilibrioMinPct: tem('equilibrio') ? (pot('equilibrio') ? 22 : 15) : 0,
    frioReducaoPenalidade: tem('resistencia_frio') ? (pot('resistencia_frio') ? 1 : 0.5) : 0,
    calorReducaoPenalidade: tem('resistencia_calor') ? (pot('resistencia_calor') ? 1 : 0.5) : 0,
    saltoDistanciaMult: tem('salto_longo') ? (pot('salto_longo') ? 2.0 : 1.5) : 1,
    subirEncostasMult: tem('alpinista') ? (pot('alpinista') ? 1.5 : 1.25) : 1,
    nadoCustoEnergiaMult: tem('nadador') ? (pot('nadador') ? 0.4 : 0.7) : 1,
    diasParaDomarAnimal: tem('domador_feras') ? (pot('domador_feras') ? 1 : 2) : 3,
  };
}

export const PENALIDADE_CLIMA_ENERGIA_BASE = 0.5;

/**
 * Calcula o multiplicador de consumo de energia em qualquer ação de acordo com o clima atual:
 * - Sem proteção e sem habilidade, frio e calor consomem +50% mais energia (1.5×).
 * - Nível 1 da habilidade climática reduz a penalidade pela metade (1.25×).
 * - Potencializada (ou protegido por equipamento/buff/tenda) elimina a penalidade (1.0×).
 */
export function calcularMultiplicadorCustoEnergiaClima(params: {
  clima: ClimaBioma;
  protegidoFrioItem: boolean;
  protegidoCalorItem: boolean;
  frioReducaoPenalidade: number;
  calorReducaoPenalidade: number;
}): number {
  if (params.clima === 'frio' && !params.protegidoFrioItem) {
    const red = Math.max(0, Math.min(1, params.frioReducaoPenalidade));
    return 1 + PENALIDADE_CLIMA_ENERGIA_BASE * (1 - red);
  }
  if (params.clima === 'calor' && !params.protegidoCalorItem) {
    const red = Math.max(0, Math.min(1, params.calorReducaoPenalidade));
    return 1 + PENALIDADE_CLIMA_ENERGIA_BASE * (1 - red);
  }
  return 1;
}
