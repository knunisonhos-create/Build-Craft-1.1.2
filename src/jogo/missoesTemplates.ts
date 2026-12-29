/**
 * Catálogo modular de missões de vila em 3 níveis:
 * - Nível 1 (Tutorial fixo na vila principal): 10 missões sequenciais de coleta e fabricação.
 * - Nível 2 (Dia 6+): 8 missões de expedição fora da cerca (>= 80 blocos).
 * - Nível 3 (Dia 16+): 8 expedições contra chefes fortalecidos de biomas vizinhos (>= 200 blocos).
 *
 * Histórias de Nível 2/3 são compostas sorteando solicitante, motivo e alvo separadamente.
 */

import type { TipoCriatura } from '../render/criaturas/catalogo';
import type { TipoItemId } from './inventarioLogica';

export interface RequisitoItemTutorial {
  itemId: TipoItemId;
  nome: string;
  qtd: number;
  /** Se true, o item é consumido na entrega ao NPC; se false, basta possuir na mochila/equipado/estação. */
  consumir: boolean;
  /** Se true, o item não conta no inventário/barra — precisa estar colocado (e aceso, no caso de fogueira) na vila. */
  somenteNaVila?: boolean;
}

export interface PassoTutorialVila {
  passo: number; // 1..10
  modeloId: string;
  titulo: string;
  solicitante: string;
  ensina: string;
  historia: string;
  pedidoResumo: string;
  requisitos: readonly RequisitoItemTutorial[];
  recompensaMoedas: number; // 10..25
  /** Apoio opcional entregue pelo aldeão ao aceitar caso o bioma seja escasso em madeira/argila. */
  apoioBiomaEscasso?: {
    tipo: 'madeira' | 'argila';
    itens: ReadonlyArray<{ itemId: TipoItemId; qtd: number }>;
    aviso: string;
  };
}

export const PASSOS_TUTORIAL_VILA: readonly PassoTutorialVila[] = [
  {
    passo: 1,
    modeloId: 'tut_01_cordas',
    titulo: 'Nós que seguram a vila',
    solicitante: 'Dona Zefa',
    ensina: 'Fibra de grama → 4 cordas',
    historia:
      'A ventania da noite soltou as amarras do telhado de Dona Zefa! Junte fibras de grama e trance 4 Cordas para reforçar a casa antes da próxima chuva.',
    pedidoResumo: 'Tenha 4 Cordas (feitas de fibra de grama)',
    requisitos: [{ itemId: 'corda', nome: 'Corda', qtd: 4, consumir: true }],
    recompensaMoedas: 12,
    apoioBiomaEscasso: {
      tipo: 'madeira',
      itens: [{ itemId: 'fibra_grama', qtd: 8 }],
      aviso: 'Dona Zefa entregou 8 Fibras de Grama por esta região ser árida.',
    },
  },
  {
    passo: 2,
    modeloId: 'tut_02_machado',
    titulo: 'A primeira machadada',
    solicitante: 'Lenhador',
    ensina: 'Machado de pedra (5 pedra, 5 madeira, 3 corda)',
    historia:
      'O lenhador machucou o braço e a lenha da vila está no fim. Fabrique um Machado de Pedra para ajudar nos cortes e abrir caminho na mata.',
    pedidoResumo: 'Fabrique 1 Machado de Pedra',
    requisitos: [{ itemId: 'machado_pedra', nome: 'Machado de Pedra', qtd: 1, consumir: false }],
    recompensaMoedas: 14,
    apoioBiomaEscasso: {
      tipo: 'madeira',
      itens: [{ itemId: 'madeira', qtd: 5 }],
      aviso: 'O lenhador cedeu 5 Madeiras da reserva por esta região ter poucas árvores.',
    },
  },
  {
    passo: 3,
    modeloId: 'tut_03_horta',
    titulo: 'A horta atolada',
    solicitante: 'Seu Bento',
    ensina: 'Pá de madeira e 4 de terra seca',
    historia:
      'Seu Bento quer refazer os canteiros da horta antes do plantio. Faça uma Pá de Madeira e traga 4 unidades de Terra Seca para nivelar os sulcos.',
    pedidoResumo: 'Tenha 1 Pá de Madeira e traga 4 Terra Seca',
    requisitos: [
      { itemId: 'pa_madeira', nome: 'Pá de Madeira', qtd: 1, consumir: false },
      { itemId: 'terra_seca', nome: 'Terra Seca', qtd: 4, consumir: true },
    ],
    recompensaMoedas: 16,
    apoioBiomaEscasso: {
      tipo: 'argila',
      itens: [{ itemId: 'terra_seca', qtd: 2 }],
      aviso: 'Seu Bento deu 2 Terras Secas da horta antiga para ajudar.',
    },
  },
  {
    passo: 4,
    modeloId: 'tut_04_fogueira',
    titulo: 'Noite sem frio',
    solicitante: 'Anciã da Vila',
    ensina: 'Fogueira acesa na vila e pederneira',
    historia:
      'As crianças pedem histórias ao redor do fogo quando a noite cai. Posicione e acenda uma Fogueira dentro da vila usando uma Pederneira de Pedra para manter a praça aquecida.',
    pedidoResumo: 'Acenda 1 Fogueira na vila e tenha 1 Pederneira de Pedra',
    requisitos: [
      {
        itemId: 'fogueira',
        nome: 'Fogueira acesa na vila',
        qtd: 1,
        consumir: false,
        somenteNaVila: true,
      },
      { itemId: 'pederneira_pedra', nome: 'Pederneira de Pedra', qtd: 1, consumir: false },
    ],
    recompensaMoedas: 18,
    apoioBiomaEscasso: {
      tipo: 'madeira',
      itens: [{ itemId: 'madeira', qtd: 4 }],
      aviso: 'A anciã cedeu 4 Madeiras secas guardadas junto à fogueira.',
    },
  },
  {
    passo: 5,
    modeloId: 'tut_05_lanca',
    titulo: 'A lança do vigia',
    solicitante: 'Vigia da Vila',
    ensina: 'Lança de madeira e 2 de carne crua',
    historia:
      'O vigia dormiu no posto e um bicho levou o jantar inteiro! Fabrique uma Lança de Madeira para se defender e traga 2 Carnes Cruas para repor a refeição.',
    pedidoResumo: 'Tenha 1 Lança de Madeira e traga 2 Carne Crua',
    requisitos: [
      { itemId: 'lanca_madeira', nome: 'Lança de Madeira', qtd: 1, consumir: false },
      { itemId: 'carne_crua', nome: 'Carne Crua', qtd: 2, consumir: true },
    ],
    recompensaMoedas: 18,
  },
  {
    passo: 6,
    modeloId: 'tut_06_sopa',
    titulo: 'Sopa para todos',
    solicitante: 'Cozinheira',
    ensina: 'Bancada culinária na vila e tigela',
    historia:
      'A cozinheira promete sua receita secreta a quem ajudar a equipar a cozinha. Construa uma Bancada Culinária na vila e faça uma Tigela de Madeira para servir a aldeia.',
    pedidoResumo: 'Construa 1 Bancada Culinária na vila e tenha 1 Tigela de Madeira',
    requisitos: [
      {
        itemId: 'bancada_culinaria',
        nome: 'Bancada Culinária na vila',
        qtd: 1,
        consumir: false,
        somenteNaVila: true,
      },
      { itemId: 'tigela_madeira', nome: 'Tigela de Madeira', qtd: 1, consumir: false },
    ],
    recompensaMoedas: 20,
    apoioBiomaEscasso: {
      tipo: 'madeira',
      itens: [{ itemId: 'madeira', qtd: 6 }],
      aviso: 'A cozinheira ofereceu 6 Madeiras de caixotes antigos.',
    },
  },
  {
    passo: 7,
    modeloId: 'tut_07_artesao',
    titulo: 'O canto do artesão',
    solicitante: 'Velho Artesão',
    ensina: 'Mesa de artesanato na vila',
    historia:
      'Um velho artesão quer voltar a trabalhar, mas a antiga bancada quebrou. Construa uma Mesa de Artesanato na vila para liberar receitas melhores para toda a aldeia.',
    pedidoResumo: 'Construa 1 Mesa de Artesanato na vila',
    requisitos: [
      {
        itemId: 'mesa_artesanato',
        nome: 'Mesa de Artesanato na vila',
        qtd: 1,
        consumir: false,
        somenteNaVila: true,
      },
    ],
    recompensaMoedas: 20,
    apoioBiomaEscasso: {
      tipo: 'madeira',
      itens: [{ itemId: 'madeira', qtd: 6 }],
      aviso: 'O artesão cedeu 6 tábuas guardadas de sua antiga oficina.',
    },
  },
  {
    passo: 8,
    modeloId: 'tut_08_olhos',
    titulo: 'Olhos na escuridão',
    solicitante: 'Guarda Noturno',
    ensina: 'Arco, flechas e tocha improvisada',
    historia:
      'Alguém viu olhos brilhando perto do poço depois que escureceu! Prepare um Arco Simples, 5 Flechas e uma Tocha Improvisada para enfrentar a noite com segurança.',
    pedidoResumo: 'Tenha 1 Arco Simples, 5 Flechas e 1 Tocha Improvisada',
    requisitos: [
      { itemId: 'arco_simples', nome: 'Arco Simples', qtd: 1, consumir: false },
      { itemId: 'flecha', nome: 'Flecha', qtd: 5, consumir: false },
      { itemId: 'tocha_improvisada', nome: 'Tocha Improvisada', qtd: 1, consumir: false },
    ],
    recompensaMoedas: 22,
    apoioBiomaEscasso: {
      tipo: 'madeira',
      itens: [{ itemId: 'madeira', qtd: 5 }],
      aviso: 'O guarda separou 5 Madeiras para ajudar nas flechas e no arco.',
    },
  },
  {
    passo: 9,
    modeloId: 'tut_09_forno',
    titulo: 'Barro vira parede',
    solicitante: 'Pedreiro',
    ensina: 'Forno de tijolos na vila e argila',
    historia:
      'A casa dos recém-casados ainda está sem paredes! Construa um Forno de Tijolos Simples na vila e junte 4 unidades de Terra Seca (argila) para começar a queima.',
    pedidoResumo: 'Construa 1 Forno de Tijolos na vila e traga 4 Terra Seca',
    requisitos: [
      {
        itemId: 'forno_tijolos',
        nome: 'Forno de Tijolos na vila',
        qtd: 1,
        consumir: false,
        somenteNaVila: true,
      },
      { itemId: 'terra_seca', nome: 'Terra Seca', qtd: 4, consumir: true },
    ],
    recompensaMoedas: 24,
    apoioBiomaEscasso: {
      tipo: 'argila',
      itens: [{ itemId: 'terra_seca', qtd: 2 }],
      aviso: 'O pedreiro trouxe 2 Terras Secas extras do depósito.',
    },
  },
  {
    passo: 10,
    modeloId: 'tut_10_forja',
    titulo: 'O calor do cobre',
    solicitante: 'Ferreiro Aprendiz',
    ensina: 'Forja de cobre na vila',
    historia:
      'A vila precisa de um ferreiro antes que os perigos maiores cheguem além da cerca! Construa uma Forja de Cobre na vila para inaugurar a metalurgia da aldeia.',
    pedidoResumo: 'Construa 1 Forja de Cobre na vila',
    requisitos: [
      {
        itemId: 'forja_cobre',
        nome: 'Forja de Cobre na vila',
        qtd: 1,
        consumir: false,
        somenteNaVila: true,
      },
    ],
    recompensaMoedas: 25,
  },
];

export const SOLICITANTES_HISTORIA: readonly string[] = [
  'Dona Zefa',
  'Seu Bento',
  'A padeira',
  'O guarda do portão',
  'A anciã',
  'O mercador',
  'O ferreiro',
  'O carteiro',
  'A herbalista',
];

export const MOTIVOS_RASTROS_TRILHA: readonly string[] = [
  'o leite sumiu durante a madrugada',
  'o carteiro voltou correndo sem sapatos',
  'o guarda achou pegadas fundas perto da cerca',
];

export const MOTIVOS_NINHO: readonly string[] = [
  'crianças acharam ovos estranhos no caminho',
  'um barulho terrível ecoa toda noite daquele ponto',
  'sai fumaça sem fogo entre as pedras',
];

export const MOTIVOS_RUINA: readonly string[] = [
  'a anciã nasceu naquela vila antes de ela ruir',
  'um mapa rasgado apontava para um baú esquecido',
  'existe uma dívida antiga de família guardada ali',
];

export const MOTIVOS_GAIOLA: readonly string[] = [
  'o filho do padeiro foi capturado na estrada',
  'uma mercadora ficou presa após a emboscada',
  'um guarda orgulhoso demais caiu numa armadilha',
];

export const MOTIVOS_CARTA: readonly string[] = [
  'é um pedido de casamento urgente',
  'é um aviso de praga na colheita',
  'é uma carta tentando acabar com uma briga entre irmãos',
];

export const NOMES_PRISIONEIRO_ESCOLTA: readonly string[] = [
  'Téo, o aprendiz',
  'Lívia, a herbalista',
  'Mário, o mercador',
  'Bela, a exploradora',
  'Rui, o mineiro',
];

export interface SpecChefeNivel3 {
  modeloId: string;
  titulo: string;
  nomeChefe: string;
  criatura: TipoCriatura;
  /** Biomas aceitos (se omitido, usa o catálogo oficial da criatura). */
  biomasPreferidos?: readonly string[];
  /** Acompanhantes menores que escoltam o chefe. */
  acompanhante?: { tipo: TipoCriatura; qtd: number };
  historia: string;
  recompensaMoedas: number; // 100..180
}

export const CHEFES_NIVEL_3: readonly SpecChefeNivel3[] = [
  {
    modeloId: 'n3_devorador_caravanas',
    titulo: 'O Devorador de Caravanas',
    nomeChefe: 'Verme da Areia Colossal',
    criatura: 'verme_areia',
    biomasPreferidos: ['deserto', 'dunas_deserto'],
    historia:
      'Três carroças sumiram em {bioma}, e só as rodas voltaram à superfície! Enfrente o Verme da Areia Colossal antes que ninguém mais atravesse a região.',
    recompensaMoedas: 165,
  },
  {
    modeloId: 'n3_inverno_anda',
    titulo: 'O Inverno que Anda',
    nomeChefe: 'Monstro das Neves Ancião',
    criatura: 'monstro_neves',
    historia:
      'A geada chega mais perto da vila a cada manhã vindo de {bioma}. Derrube o Monstro das Neves Ancião para que o frio recue!',
    recompensaMoedas: 160,
  },
  {
    modeloId: 'n3_mae_lodo',
    titulo: 'A Mãe do Lodo',
    nomeChefe: 'Monstro do Pântano Matriarca',
    criatura: 'monstro_pantano',
    historia:
      'A água escureceu em {bioma} e até os sapos fugiram. Derrote o Monstro do Pântano Matriarca que envenena a nascente!',
    recompensaMoedas: 155,
  },
  {
    modeloId: 'n3_quebra_pontes',
    titulo: 'O Quebra-Pontes',
    nomeChefe: 'Troll de Guerra',
    criatura: 'troll',
    acompanhante: { tipo: 'goblin', qtd: 2 },
    historia:
      'Um Troll de Guerra em {bioma} começou a cobrar pedágio em gente junto aos seus goblins! Acabe com ele e libere a estrada.',
    recompensaMoedas: 150,
  },
  {
    modeloId: 'n3_lua_partida',
    titulo: 'Lua Partida',
    nomeChefe: 'Lobisomem Alfa',
    criatura: 'lobisomem_bipe',
    acompanhante: { tipo: 'lobo', qtd: 2 },
    historia:
      'O caçador que feriu o Lobisomem Alfa nunca mais dormiu. Ele agora ronda {bioma} com sua alcateia — encerre a caçada de uma vez!',
    recompensaMoedas: 158,
  },
  {
    modeloId: 'n3_gigante_espinhos',
    titulo: 'Gigante de Espinhos',
    nomeChefe: 'Cacto Corcunda Ancestral',
    criatura: 'cacto',
    historia:
      'O oásis perto de {bioma} está cercado e a água não chega às caravanas. Derrote o Cacto Corcunda Ancestral que guarda a passagem!',
    recompensaMoedas: 145,
  },
];

export const BUFF_CHEFE_NIVEL_3 = {
  multVida: 2.0,
  multDano: 1.5,
  multEscala: 1.5,
} as const;
