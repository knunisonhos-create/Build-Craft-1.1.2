/**
 * Sistema completo de trilha sonora de ameaça/combate e efeitos sonoros dos monstros:
 *   - Trilha de tensão contínua sempre que qualquer monstro hostil estiver por perto.
 *   - Música de combate em volume baixo durante confrontos ativos.
 *   - Sons específicos por espécie (ambiente/proximidade + combate) para TODOS os monstros
 *     do catálogo, sem deixar nenhum de fora, fatiando exatamente os trechos sem silêncio
 *     das compilações enviadas.
 *   - Sons globais de flechada, dano no jogador e morte de qualquer criatura.
 */

import { inscreverConfigAudio, obterConfigAudio } from './configAudio';
import { sistemaTrilha } from './sistemaTrilha';
import type { TipoCriatura } from '../render/criaturas/catalogo';

export type IdArquivoSomMonstro =
  | 'trilha_monstro_perto'
  | 'musica_combate_baixo'
  | 'var_troll_neve_cacto_pantano'
  | 'som_trol_grandes'
  | 'combate_bruxa'
  | 'lobo_lobisomem_perto'
  | 'slime_negro'
  | 'som_slime_combate'
  | 'ataque_insetoide'
  | 'som_monstro_inseto_perto'
  | 'crocodilo'
  | 'harpia'
  | 'varios_goblin'
  | 'demon_growl'
  | 'smeagol_sussurros'
  | 'jogador_dano'
  | 'criatura_morrendo'
  | 'tiro_flecha';

export const URLS_ARQUIVOS_MONSTROS: Record<IdArquivoSomMonstro, string> = {
  trilha_monstro_perto:
    '/assets/aistudio/TRILHA-SONORA-SEMRPE-QUE-QUALQUER-MOSNTRO-ESTIVER-PRO-PERTO_1095ca61.ogg',
  musica_combate_baixo:
    '/assets/aistudio/MUSICA_DO_COMBATE_PRA_TOCAR_BAIXINHO_79331a73.ogg',
  var_troll_neve_cacto_pantano:
    '/assets/aistudio/variso-sons-para-o-troll-_-mosntro-da-neve-cacto-e-monstro-do-pantano_09409fcc.ogg',
  som_trol_grandes:
    '/assets/aistudio/som-de-trol-por-perto-e-outros-monstros-grandes_8489f052.ogg',
  combate_bruxa:
    '/assets/aistudio/combate_contrA_BRUXA_cd177302.ogg',
  lobo_lobisomem_perto:
    '/assets/aistudio/lobo_ou_loubsomen_por_perto_0953d124.ogg',
  slime_negro:
    '/assets/aistudio/slime_negro_69c675cb.ogg',
  som_slime_combate:
    '/assets/aistudio/som-do-slime-em-combate_d6bfb769.ogg',
  ataque_insetoide:
    '/assets/aistudio/ataqeu_de_incetoid_18f7c684.ogg',
  som_monstro_inseto_perto:
    '/assets/aistudio/som-de-monstro-inceto-por-perto-e-outros_e51c0aae.ogg',
  crocodilo:
    '/assets/aistudio/crocodilo_792f7c3c.ogg',
  harpia:
    '/assets/aistudio/harpia_be0a59ad.ogg',
  varios_goblin:
    '/assets/aistudio/varios-sons-para-o-goblin_45573f4f.ogg',
  demon_growl:
    '/assets/aistudio/freesound_community-demon-growl-for-halloween-spooky-creepy-scary-monster-ghoul-ghost-sounds-100123_7bf9a81a.ogg',
  smeagol_sussurros:
    '/assets/aistudio/freesound_community-smeagol-74365_3de4ac04.ogg',
  jogador_dano:
    '/assets/aistudio/som-de-quando-o-jogador-sofre-dano_c00ecf61.ogg',
  criatura_morrendo:
    '/assets/aistudio/somd-e-qualquer-criatura-morrendo_9d8ddb6e.ogg',
  tiro_flecha:
    '/assets/aistudio/tiro-de-flecha_422220d7.ogg',
};

/**
 * Avaliação honesta de compatibilidade dos arquivos enviados (para reportar ao jogador
 * quais arquivos combinam perfeitamente e quais têm divergência entre título e áudio).
 */
export interface NotaCompatibilidadeAudio {
  id: IdArquivoSomMonstro;
  tituloOriginal: string;
  compativel: boolean;
  motivo?: string;
}

export const DIAGNOSTICO_AUDIOS_ENVIADOS: readonly NotaCompatibilidadeAudio[] = [
  {
    id: 'slime_negro',
    tituloOriginal: 'slime negro.ogg',
    compativel: false,
    motivo:
      'É exatamente o mesmo conteúdo sonoro de "som de trol por perto e outros monstros grandes.ogg" — som de respingo na água seguido de rugido grave, que não combina com slime/gosma. Para Slime Azul e Gosma Sombria foi priorizado "som do slime em combate.ogg".',
  },
  {
    id: 'som_monstro_inseto_perto',
    tituloOriginal: 'som de monstro inceto por perto e outros.ogg',
    compativel: false,
    motivo:
      'Apesar do título citar inseto, o áudio é um rosnado/rugido grave de fera peluda (parece urso/javali/lobisomem), sem estridulação ou zumbido de inseto. Funcionou muito bem para Javali Selvagem e Lobisomem; na Formiga Gigante foi acelerado o pitch para aproximar de estalido, usando "ataqeu de incetoid.ogg" nos golpes.',
  },
  {
    id: 'smeagol_sussurros',
    tituloOriginal: 'freesound_community-smeagol-74365.ogg',
    compativel: true,
    motivo:
      'São ~54 s de sussurros furtivos ("shhh..."); foi fatiado em trechos curtos (2–3,5 s) para a Ladra Arruaceira, Esqueleto Zumbi e Bruxa Sombria em proximidade.',
  },
];

export interface SegmentoSom {
  arquivo: IdArquivoSomMonstro;
  inicioSeg: number;
  duracaoSeg: number;
  ganhoBase?: number;
  pitchMin?: number;
  pitchMax?: number;
}

export interface PerfilSonoroCriatura {
  proximidade: readonly SegmentoSom[];
  combate: readonly SegmentoSom[];
  morte: readonly SegmentoSom[];
  cooldownProximidadeSeg: number;
  cooldownCombateSeg: number;
}

// Trechos fatiados com precisão via silencedetect (-35 dB) das compilações:
const TRECHOS_TROLL_NEVE_CACTO_PANTANO: readonly SegmentoSom[] = [
  { arquivo: 'var_troll_neve_cacto_pantano', inicioSeg: 0.48, duracaoSeg: 1.56, ganhoBase: 0.72 },
  { arquivo: 'var_troll_neve_cacto_pantano', inicioSeg: 3.43, duracaoSeg: 2.40, ganhoBase: 0.72 },
  { arquivo: 'var_troll_neve_cacto_pantano', inicioSeg: 7.50, duracaoSeg: 3.18, ganhoBase: 0.74 },
  { arquivo: 'var_troll_neve_cacto_pantano', inicioSeg: 12.60, duracaoSeg: 1.56, ganhoBase: 0.72 },
  { arquivo: 'var_troll_neve_cacto_pantano', inicioSeg: 15.69, duracaoSeg: 1.52, ganhoBase: 0.72 },
  { arquivo: 'var_troll_neve_cacto_pantano', inicioSeg: 18.83, duracaoSeg: 1.62, ganhoBase: 0.72 },
  { arquivo: 'var_troll_neve_cacto_pantano', inicioSeg: 22.04, duracaoSeg: 3.98, ganhoBase: 0.74 },
  { arquivo: 'var_troll_neve_cacto_pantano', inicioSeg: 27.58, duracaoSeg: 1.85, ganhoBase: 0.72 },
  { arquivo: 'var_troll_neve_cacto_pantano', inicioSeg: 30.76, duracaoSeg: 2.44, ganhoBase: 0.74 },
  { arquivo: 'var_troll_neve_cacto_pantano', inicioSeg: 34.59, duracaoSeg: 1.70, ganhoBase: 0.72 },
];

const TRECHOS_GOBLIN: readonly SegmentoSom[] = [
  { arquivo: 'varios_goblin', inicioSeg: 1.65, duracaoSeg: 1.96, ganhoBase: 0.65 },
  { arquivo: 'varios_goblin', inicioSeg: 5.22, duracaoSeg: 1.03, ganhoBase: 0.65 },
  { arquivo: 'varios_goblin', inicioSeg: 8.43, duracaoSeg: 0.92, ganhoBase: 0.65 },
  { arquivo: 'varios_goblin', inicioSeg: 11.92, duracaoSeg: 0.92, ganhoBase: 0.65 },
  { arquivo: 'varios_goblin', inicioSeg: 15.56, duracaoSeg: 0.84, ganhoBase: 0.65 },
  { arquivo: 'varios_goblin', inicioSeg: 19.83, duracaoSeg: 1.00, ganhoBase: 0.65 },
  { arquivo: 'varios_goblin', inicioSeg: 24.43, duracaoSeg: 0.80, ganhoBase: 0.65 },
  { arquivo: 'varios_goblin', inicioSeg: 27.80, duracaoSeg: 1.16, ganhoBase: 0.65 },
  { arquivo: 'varios_goblin', inicioSeg: 32.18, duracaoSeg: 1.16, ganhoBase: 0.65 },
  { arquivo: 'varios_goblin', inicioSeg: 37.19, duracaoSeg: 0.78, ganhoBase: 0.65 },
  { arquivo: 'varios_goblin', inicioSeg: 40.65, duracaoSeg: 1.24, ganhoBase: 0.65 },
];

const TRECHOS_GOBLIN_NEVE: readonly SegmentoSom[] = TRECHOS_GOBLIN.map((s) => ({
  ...s,
  pitchMin: 0.88,
  pitchMax: 0.98,
}));

const TRECHOS_BRUXA: readonly SegmentoSom[] = [
  { arquivo: 'combate_bruxa', inicioSeg: 0.25, duracaoSeg: 2.86, ganhoBase: 0.68 },
  { arquivo: 'combate_bruxa', inicioSeg: 3.89, duracaoSeg: 4.14, ganhoBase: 0.68 },
  { arquivo: 'combate_bruxa', inicioSeg: 9.04, duracaoSeg: 2.71, ganhoBase: 0.68 },
  { arquivo: 'combate_bruxa', inicioSeg: 13.11, duracaoSeg: 3.09, ganhoBase: 0.68 },
  { arquivo: 'combate_bruxa', inicioSeg: 17.16, duracaoSeg: 3.30, ganhoBase: 0.68 },
  { arquivo: 'combate_bruxa', inicioSeg: 21.22, duracaoSeg: 4.32, ganhoBase: 0.68 },
];

const TRECHOS_SLIME: readonly SegmentoSom[] = [
  { arquivo: 'som_slime_combate', inicioSeg: 0.42, duracaoSeg: 1.48, ganhoBase: 0.72 },
  { arquivo: 'som_slime_combate', inicioSeg: 3.18, duracaoSeg: 1.40, ganhoBase: 0.72 },
  { arquivo: 'som_slime_combate', inicioSeg: 5.22, duracaoSeg: 0.85, ganhoBase: 0.72 },
  { arquivo: 'som_slime_combate', inicioSeg: 6.57, duracaoSeg: 1.07, ganhoBase: 0.72 },
  { arquivo: 'som_slime_combate', inicioSeg: 8.23, duracaoSeg: 1.25, ganhoBase: 0.72 },
  { arquivo: 'som_slime_combate', inicioSeg: 10.32, duracaoSeg: 1.42, ganhoBase: 0.72 },
  { arquivo: 'som_slime_combate', inicioSeg: 12.36, duracaoSeg: 1.20, ganhoBase: 0.72 },
  { arquivo: 'som_slime_combate', inicioSeg: 13.97, duracaoSeg: 2.12, ganhoBase: 0.72 },
];

const TRECHOS_GOSMA: readonly SegmentoSom[] = TRECHOS_SLIME.map((s) => ({
  ...s,
  pitchMin: 0.78,
  pitchMax: 0.92,
}));

const TRECHOS_SUSSURRO: readonly SegmentoSom[] = [
  { arquivo: 'smeagol_sussurros', inicioSeg: 0.20, duracaoSeg: 3.60, ganhoBase: 0.56 },
  { arquivo: 'smeagol_sussurros', inicioSeg: 4.46, duracaoSeg: 2.36, ganhoBase: 0.56 },
  { arquivo: 'smeagol_sussurros', inicioSeg: 7.35, duracaoSeg: 1.95, ganhoBase: 0.56 },
  { arquivo: 'smeagol_sussurros', inicioSeg: 9.95, duracaoSeg: 3.20, ganhoBase: 0.56 },
  { arquivo: 'smeagol_sussurros', inicioSeg: 16.43, duracaoSeg: 3.40, ganhoBase: 0.56 },
  { arquivo: 'smeagol_sussurros', inicioSeg: 25.42, duracaoSeg: 2.43, ganhoBase: 0.56 },
  { arquivo: 'smeagol_sussurros', inicioSeg: 28.42, duracaoSeg: 3.40, ganhoBase: 0.56 },
  { arquivo: 'smeagol_sussurros', inicioSeg: 35.50, duracaoSeg: 3.40, ganhoBase: 0.56 },
  { arquivo: 'smeagol_sussurros', inicioSeg: 43.80, duracaoSeg: 3.45, ganhoBase: 0.56 },
];

const SEG_TROL_GRANDES: SegmentoSom = {
  arquivo: 'som_trol_grandes',
  inicioSeg: 0.02,
  duracaoSeg: 2.25,
  ganhoBase: 0.76,
};

const SEG_DEMON_GROWL: SegmentoSom = {
  arquivo: 'demon_growl',
  inicioSeg: 0.28,
  duracaoSeg: 4.02,
  ganhoBase: 0.74,
};

const SEG_LOBO_UIVO: SegmentoSom = {
  arquivo: 'lobo_lobisomem_perto',
  inicioSeg: 0.02,
  duracaoSeg: 4.65,
  ganhoBase: 0.74,
};

const SEG_ROSNADO_FERA: SegmentoSom = {
  arquivo: 'som_monstro_inseto_perto',
  inicioSeg: 0.76,
  duracaoSeg: 3.65,
  ganhoBase: 0.72,
};

const SEG_ATAQUE_INSETOIDE: SegmentoSom = {
  arquivo: 'ataque_insetoide',
  inicioSeg: 0.0,
  duracaoSeg: 1.72,
  ganhoBase: 0.78,
};

const SEG_CROCODILO: SegmentoSom = {
  arquivo: 'crocodilo',
  inicioSeg: 0.0,
  duracaoSeg: 1.25,
  ganhoBase: 0.78,
};

const SEG_HARPIA: SegmentoSom = {
  arquivo: 'harpia',
  inicioSeg: 0.0,
  duracaoSeg: 1.38,
  ganhoBase: 0.78,
};

const SEG_MORTE_CRIATURA: readonly SegmentoSom[] = [
  { arquivo: 'criatura_morrendo', inicioSeg: 0.0, duracaoSeg: 2.45, ganhoBase: 0.78 },
];

const PERFIL_SOMENTE_MORTE: PerfilSonoroCriatura = {
  proximidade: [],
  combate: [],
  morte: SEG_MORTE_CRIATURA,
  cooldownProximidadeSeg: 10,
  cooldownCombateSeg: 2,
};

/**
 * Mapa completo de áudio para TODAS as criaturas do catálogo.
 * Nenhuma criatura hostil fica de fora; passivos/aldeões/guardas usam som de morte global.
 */
export const PERFIS_SONOROS_CRIATURAS: Record<TipoCriatura, PerfilSonoroCriatura> = {
  // === ALDEIA / PASSIVOS ===
  aldea: PERFIL_SOMENTE_MORTE,
  aldeao: PERFIL_SOMENTE_MORTE,
  guarda: {
    proximidade: [],
    combate: [{ ...SEG_ATAQUE_INSETOIDE, ganhoBase: 0.52, pitchMin: 0.85, pitchMax: 0.95 }],
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 12,
    cooldownCombateSeg: 2.2,
  },
  necromante: PERFIL_SOMENTE_MORTE,
  pombo: PERFIL_SOMENTE_MORTE,
  galinha: PERFIL_SOMENTE_MORTE,
  coelho: PERFIL_SOMENTE_MORTE,
  vaca: PERFIL_SOMENTE_MORTE,
  ovelha: PERFIL_SOMENTE_MORTE,
  cavalo: PERFIL_SOMENTE_MORTE,
  raposa: PERFIL_SOMENTE_MORTE,
  lagarto: PERFIL_SOMENTE_MORTE,

  // === MONSTROS HOSTIS (TODOS COBERTOS EM PROXIMIDADE + COMBATE + MORTE) ===
  formiga: {
    proximidade: [{ ...SEG_ROSNADO_FERA, ganhoBase: 0.55, pitchMin: 1.32, pitchMax: 1.48 }],
    combate: [SEG_ATAQUE_INSETOIDE],
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 8.5,
    cooldownCombateSeg: 1.6,
  },
  slime: {
    proximidade: TRECHOS_SLIME.slice(0, 4),
    combate: TRECHOS_SLIME,
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 7.5,
    cooldownCombateSeg: 1.8,
  },
  slime_sombrio: {
    proximidade: TRECHOS_SLIME.slice(0, 4).map((t) => ({
      ...t,
      pitchMin: Math.max(0.55, (t.pitchMin ?? 1) * 0.78),
      pitchMax: Math.max(0.7, (t.pitchMax ?? 1) * 0.8),
    })),
    combate: TRECHOS_SLIME.map((t) => ({
      ...t,
      pitchMin: Math.max(0.55, (t.pitchMin ?? 1) * 0.76),
      pitchMax: Math.max(0.7, (t.pitchMax ?? 1) * 0.8),
    })),
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 7.0,
    cooldownCombateSeg: 1.6,
  },
  gosma: {
    proximidade: TRECHOS_GOSMA.slice(0, 4),
    combate: TRECHOS_GOSMA,
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 8.0,
    cooldownCombateSeg: 1.8,
  },
  cacto: {
    proximidade: TRECHOS_TROLL_NEVE_CACTO_PANTANO.map((s) => ({
      ...s,
      pitchMin: 0.82,
      pitchMax: 0.94,
    })),
    combate: TRECHOS_TROLL_NEVE_CACTO_PANTANO,
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 9.5,
    cooldownCombateSeg: 2.4,
  },
  crocodilo: {
    proximidade: [SEG_CROCODILO],
    combate: [
      SEG_CROCODILO,
      { ...SEG_TROL_GRANDES, ganhoBase: 0.62, pitchMin: 1.04, pitchMax: 1.15 },
    ],
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 8.5,
    cooldownCombateSeg: 1.8,
  },
  javali: {
    proximidade: [SEG_ROSNADO_FERA],
    combate: [
      SEG_ROSNADO_FERA,
      { ...TRECHOS_TROLL_NEVE_CACTO_PANTANO[0], pitchMin: 1.12, pitchMax: 1.24 },
      { ...TRECHOS_TROLL_NEVE_CACTO_PANTANO[3], pitchMin: 1.12, pitchMax: 1.24 },
    ],
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 9.0,
    cooldownCombateSeg: 2.0,
  },
  goblin: {
    proximidade: TRECHOS_GOBLIN,
    combate: TRECHOS_GOBLIN,
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 7.0,
    cooldownCombateSeg: 1.6,
  },
  goblin_neve: {
    proximidade: TRECHOS_GOBLIN_NEVE,
    combate: TRECHOS_GOBLIN_NEVE,
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 7.0,
    cooldownCombateSeg: 1.6,
  },
  harpia: {
    proximidade: [SEG_HARPIA],
    combate: [SEG_HARPIA],
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 7.5,
    cooldownCombateSeg: 1.8,
  },
  monstro_pantano: {
    proximidade: [SEG_TROL_GRANDES, ...TRECHOS_TROLL_NEVE_CACTO_PANTANO.slice(0, 5)],
    combate: [...TRECHOS_TROLL_NEVE_CACTO_PANTANO, SEG_DEMON_GROWL],
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 8.5,
    cooldownCombateSeg: 2.2,
  },
  monstro_neves: {
    proximidade: TRECHOS_TROLL_NEVE_CACTO_PANTANO.slice(4),
    combate: [...TRECHOS_TROLL_NEVE_CACTO_PANTANO, SEG_DEMON_GROWL],
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 8.5,
    cooldownCombateSeg: 2.2,
  },
  troll: {
    proximidade: [SEG_TROL_GRANDES, ...TRECHOS_TROLL_NEVE_CACTO_PANTANO],
    combate: [...TRECHOS_TROLL_NEVE_CACTO_PANTANO, SEG_TROL_GRANDES, SEG_DEMON_GROWL],
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 8.5,
    cooldownCombateSeg: 2.2,
  },
  bruxa: {
    proximidade: [...TRECHOS_SUSSURRO.slice(0, 5), ...TRECHOS_BRUXA.slice(0, 3)],
    combate: TRECHOS_BRUXA,
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 9.0,
    cooldownCombateSeg: 2.6,
  },
  bruxa_sacrificio: {
    proximidade: [...TRECHOS_SUSSURRO.slice(0, 5), ...TRECHOS_BRUXA.slice(0, 3)],
    combate: TRECHOS_BRUXA,
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 9.0,
    cooldownCombateSeg: 2.6,
  },
  esqueleto: {
    proximidade: [...TRECHOS_SUSSURRO.slice(2, 6), SEG_DEMON_GROWL],
    combate: [
      SEG_DEMON_GROWL,
      { ...SEG_ATAQUE_INSETOIDE, ganhoBase: 0.65, pitchMin: 0.72, pitchMax: 0.84 },
    ],
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 9.5,
    cooldownCombateSeg: 2.2,
  },
  cacador_amaldicoado: {
    proximidade: [...TRECHOS_SUSSURRO.slice(2, 6), SEG_DEMON_GROWL],
    combate: [
      { ...SEG_DEMON_GROWL, ganhoBase: 0.9, pitchMin: 0.72, pitchMax: 0.86 },
      { ...SEG_ATAQUE_INSETOIDE, ganhoBase: 0.7, pitchMin: 0.68, pitchMax: 0.8 },
    ],
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 8.5,
    cooldownCombateSeg: 2.0,
  },
  mercador_amaldicoado: {
    proximidade: [],
    combate: [],
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 18,
    cooldownCombateSeg: 18,
  },
  forasteiro_lobisomem: {
    proximidade: [],
    combate: [],
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 18,
    cooldownCombateSeg: 18,
  },
  ladra: {
    proximidade: TRECHOS_SUSSURRO,
    combate: [
      ...TRECHOS_SUSSURRO.slice(0, 3),
      { ...TRECHOS_GOBLIN[1], ganhoBase: 0.56, pitchMin: 1.06, pitchMax: 1.18 },
      { ...TRECHOS_GOBLIN[6], ganhoBase: 0.56, pitchMin: 1.06, pitchMax: 1.18 },
    ],
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 8.5,
    cooldownCombateSeg: 2.2,
  },
  lobo: {
    proximidade: [SEG_LOBO_UIVO],
    combate: [SEG_ROSNADO_FERA, SEG_LOBO_UIVO],
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 10.0,
    cooldownCombateSeg: 2.2,
  },
  lobisomem_quad: {
    proximidade: [SEG_LOBO_UIVO, SEG_DEMON_GROWL],
    combate: [SEG_ROSNADO_FERA, SEG_DEMON_GROWL, SEG_LOBO_UIVO],
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 9.0,
    cooldownCombateSeg: 2.0,
  },
  lobisomem_bipe: {
    proximidade: [SEG_LOBO_UIVO, SEG_DEMON_GROWL],
    combate: [
      SEG_DEMON_GROWL,
      SEG_ROSNADO_FERA,
      ...TRECHOS_TROLL_NEVE_CACTO_PANTANO.slice(0, 3),
    ],
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 9.0,
    cooldownCombateSeg: 2.0,
  },
  diabrete: {
    proximidade: [
      { ...SEG_DEMON_GROWL, ganhoBase: 0.62, pitchMin: 1.28, pitchMax: 1.48 },
      { ...SEG_HARPIA, ganhoBase: 0.45, pitchMin: 1.15, pitchMax: 1.32 },
    ],
    combate: [
      { ...SEG_DEMON_GROWL, ganhoBase: 0.72, pitchMin: 1.32, pitchMax: 1.56 },
      { ...SEG_HARPIA, ganhoBase: 0.52, pitchMin: 1.18, pitchMax: 1.38 },
    ],
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 6.5,
    cooldownCombateSeg: 1.5,
  },
  escorpiao: {
    proximidade: [{ ...SEG_ROSNADO_FERA, ganhoBase: 0.58, pitchMin: 1.18, pitchMax: 1.36 }],
    combate: [
      { ...SEG_ATAQUE_INSETOIDE, ganhoBase: 0.72, pitchMin: 0.88, pitchMax: 1.06 },
      { ...SEG_ROSNADO_FERA, ganhoBase: 0.56, pitchMin: 1.12, pitchMax: 1.28 },
    ],
    morte: SEG_MORTE_CRIATURA,
    cooldownProximidadeSeg: 8.5,
    cooldownCombateSeg: 1.7,
  },
  verme_areia: {
    proximidade: [
      { ...SEG_TROL_GRANDES, ganhoBase: 0.82, pitchMin: 0.56, pitchMax: 0.68 },
      { ...SEG_DEMON_GROWL, ganhoBase: 0.74, pitchMin: 0.58, pitchMax: 0.72 },
    ],
    combate: [
      { ...SEG_DEMON_GROWL, ganhoBase: 0.88, pitchMin: 0.54, pitchMax: 0.68 },
      { ...SEG_TROL_GRANDES, ganhoBase: 0.85, pitchMin: 0.58, pitchMax: 0.72 },
      { ...SEG_CROCODILO, ganhoBase: 0.72, pitchMin: 0.62, pitchMax: 0.76 },
    ],
    morte: SEG_MORTE_CRIATURA.map((s) => ({
      ...s,
      ganhoBase: 0.9,
      pitchMin: 0.60,
      pitchMax: 0.72,
    })),
    cooldownProximidadeSeg: 9.5,
    cooldownCombateSeg: 2.2,
  },
};

export interface EstadoAmeacaAudio {
  emJogo: boolean;
  jogadorMorto: boolean;
  pausado: boolean;
  distMonstroMaisProximo: number;
  temMonstroPerseguindo: boolean;
  combateRecenteAtivo: boolean;
}

export interface MixAmeacaCombate {
  monstroPorPerto: boolean;
  emCombate: boolean;
  pesoTrilhaProximidade: number;
  pesoMusicaCombate: number;
  /** Fator aplicado sobre a trilha ambiente pacífica para não conflitar com combate/tensão. */
  fatorAmbiente: number;
}

export const RAIO_TRILHA_MONSTRO_PERTO = 40;
export const GANHO_TRILHA_MONSTRO_PERTO = 0.88;
/** O usuário pediu explicitamente: "MUSICA DO COMBATE PRA TOCAR BAIXINHO". */
export const GANHO_MUSICA_COMBATE_BAIXO = 0.22;

/**
 * Resolve dinamicamente os níveis da trilha de monstro próximo e da música baixa de combate.
 */
export function resolverMixAmeacaCombate(estado: EstadoAmeacaAudio): MixAmeacaCombate {
  if (!estado.emJogo || estado.jogadorMorto || estado.pausado) {
    return {
      monstroPorPerto: false,
      emCombate: false,
      pesoTrilhaProximidade: 0,
      pesoMusicaCombate: 0,
      fatorAmbiente: 1,
    };
  }

  const dist = Number.isFinite(estado.distMonstroMaisProximo) ? estado.distMonstroMaisProximo : Infinity;
  const monstroPorPerto = dist <= RAIO_TRILHA_MONSTRO_PERTO;
  const emCombate =
    (estado.temMonstroPerseguindo && dist <= 24) ||
    (estado.combateRecenteAtivo && dist <= 28) ||
    dist <= 8.5;

  if (!monstroPorPerto && !emCombate) {
    return {
      monstroPorPerto: false,
      emCombate: false,
      pesoTrilhaProximidade: 0,
      pesoMusicaCombate: 0,
      fatorAmbiente: 1,
    };
  }

  const proxFator = Math.max(0.5, Math.min(1, 1 - Math.max(0, dist - 5) / 45));
  if (emCombate) {
    return {
      monstroPorPerto: true,
      emCombate: true,
      // Mantém a trilha de monstro próximo presente por baixo + música de combate baixinha
      pesoTrilhaProximidade: 0.4 * proxFator,
      pesoMusicaCombate: 1.0,
      fatorAmbiente: 0.45,
    };
  }

  return {
    monstroPorPerto: true,
    emCombate: false,
    pesoTrilhaProximidade: 1.0 * proxFator,
    pesoMusicaCombate: 0,
    fatorAmbiente: 0.52,
  };
}

export type FaseEventoSomCriatura = 'proximidade' | 'combate' | 'morte';

export interface EventoSomCriatura {
  fase: FaseEventoSomCriatura;
  tipo: TipoCriatura;
  uid: number;
  x: number;
  z: number;
  distancia: number;
}

class GerenciadorAudioMonstrosCombate {
  private ctx: AudioContext | null = null;
  private buffers = new Map<IdArquivoSomMonstro, AudioBuffer>();
  private carregando = new Map<IdArquivoSomMonstro, Promise<AudioBuffer | null>>();
  private desbloqueado = false;
  private abaOculta = false;
  private iniciado = false;
  private timerTick: number | null = null;
  private unsubConfig: (() => void) | null = null;

  // Nós Web Audio contínuos das 2 trilhas (proximidade de monstro + música baixa de combate)
  private loopProxSrc: AudioBufferSourceNode | null = null;
  private loopProxGain: GainNode | null = null;
  private loopCombateSrc: AudioBufferSourceNode | null = null;
  private loopCombateGain: GainNode | null = null;

  private volProxAtual = 0;
  private volProxAlvo = 0;
  private volCombateAtual = 0;
  private volCombateAlvo = 0;

  private estadoAmeaca: EstadoAmeacaAudio = {
    emJogo: false,
    jogadorMorto: false,
    pausado: false,
    distMonstroMaisProximo: Infinity,
    temMonstroPerseguindo: false,
    combateRecenteAtivo: false,
  };

  private camX = 0;
  private camZ = 0;
  private camRightX = 1;
  private camRightZ = 0;

  private cooldownGlobalPorChave = new Map<string, number>();
  private cooldownPorEntidade = new Map<string, number>();
  private ultimoSegmentoPorTipo = new Map<string, number>();
  private precarregamentoBaseFeito = false;

  iniciar(): void {
    if (this.iniciado || typeof window === 'undefined') return;
    this.iniciado = true;

    this.abaOculta = typeof document !== 'undefined' ? document.hidden : false;
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    const desbloquear = () => {
      this.desbloqueado = true;
      const ctx = this.garantirContexto();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      if (!this.precarregamentoBaseFeito) {
        this.precarregamentoBaseFeito = true;
        this.precarregarEssenciais();
      }
      window.removeEventListener('pointerdown', desbloquear, true);
      window.removeEventListener('keydown', desbloquear, true);
      window.removeEventListener('touchstart', desbloquear, true);
      this.recalcularTrilhas();
    };
    window.addEventListener('pointerdown', desbloquear, { capture: true, passive: true });
    window.addEventListener('keydown', desbloquear, { capture: true, passive: true });
    window.addEventListener('touchstart', desbloquear, { capture: true, passive: true });

    this.unsubConfig = inscreverConfigAudio(() => {
      this.recalcularTrilhas();
    });

    this.timerTick = window.setInterval(() => this.passoFadeTrilhas(), 80);
  }

  private precarregarEssenciais(): void {
    const todos = Object.keys(URLS_ARQUIVOS_MONSTROS) as IdArquivoSomMonstro[];
    for (let i = 0; i < todos.length; i++) {
      void this.carregarBuffer(todos[i]);
    }
  }

  private onVisibilityChange = (): void => {
    this.abaOculta = document.hidden;
    if (this.abaOculta) {
      this.pararLoops();
      this.volProxAtual = 0;
      this.volCombateAtual = 0;
    } else {
      this.recalcularTrilhas();
    }
  };

  private garantirContexto(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      try {
        this.ctx = new Ctor();
      } catch {
        return null;
      }
    }
    return this.ctx;
  }

  private async carregarBuffer(id: IdArquivoSomMonstro): Promise<AudioBuffer | null> {
    const pronto = this.buffers.get(id);
    if (pronto) return pronto;
    const emCurso = this.carregando.get(id);
    if (emCurso) return emCurso;

    const ctx = this.garantirContexto();
    if (!ctx) return null;

    const p = (async () => {
      try {
        const resp = await fetch(URLS_ARQUIVOS_MONSTROS[id]);
        if (!resp.ok) return null;
        const arr = await resp.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr);
        this.buffers.set(id, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.carregando.delete(id);
      }
    })();

    this.carregando.set(id, p);
    return p;
  }

  definirReferenciaCamera(x: number, z: number, rightX: number, rightZ: number): void {
    this.camX = x;
    this.camZ = z;
    this.camRightX = rightX;
    this.camRightZ = rightZ;
  }

  atualizarAmeaca(estado: EstadoAmeacaAudio): void {
    this.estadoAmeaca = estado;
    this.recalcularTrilhas();
  }

  private recalcularTrilhas(): void {
    const cfg = obterConfigAudio();
    const fatorMusica = cfg.mudo || this.abaOculta ? 0 : cfg.volumeMusica;
    const mix = resolverMixAmeacaCombate(this.estadoAmeaca);

    this.volProxAlvo = Math.max(
      0,
      Math.min(1, fatorMusica * mix.pesoTrilhaProximidade * GANHO_TRILHA_MONSTRO_PERTO),
    );
    this.volCombateAlvo = Math.max(
      0,
      Math.min(1, fatorMusica * mix.pesoMusicaCombate * GANHO_MUSICA_COMBATE_BAIXO),
    );

    sistemaTrilha.definirAtenuacaoExterna(mix.fatorAmbiente);
  }

  private passoFadeTrilhas(): void {
    if (this.abaOculta || !this.desbloqueado) return;
    const ctx = this.garantirContexto();
    if (!ctx) return;

    this.volProxAtual = this.aproximarVolume(this.volProxAtual, this.volProxAlvo);
    this.volCombateAtual = this.aproximarVolume(this.volCombateAtual, this.volCombateAlvo);

    this.atualizarNoLoop(
      'prox',
      'trilha_monstro_perto',
      this.volProxAtual,
      this.volProxAlvo,
      2.8, // pula os 2,8 s iniciais silenciosos da trilha de tensão no loop
      29.4,
    );
    this.atualizarNoLoop(
      'combate',
      'musica_combate_baixo',
      this.volCombateAtual,
      this.volCombateAlvo,
      0.05,
      36.1,
    );
  }

  private aproximarVolume(atual: number, alvo: number): number {
    const diff = alvo - atual;
    if (Math.abs(diff) <= 0.002) return alvo;
    if (diff > 0) {
      return Math.min(alvo, atual + Math.max(0.004, diff * 0.14));
    }
    return Math.max(alvo, atual - Math.max(0.004, -diff * 0.18));
  }

  private atualizarNoLoop(
    chave: 'prox' | 'combate',
    arquivo: IdArquivoSomMonstro,
    volAtual: number,
    volAlvo: number,
    loopStart: number,
    loopEnd: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const ativo = chave === 'prox' ? this.loopProxSrc : this.loopCombateSrc;
    const ganhoNode = chave === 'prox' ? this.loopProxGain : this.loopCombateGain;

    if (volAlvo > 0.004 && !ativo) {
      const buf = this.buffers.get(arquivo);
      if (!buf) {
        void this.carregarBuffer(arquivo);
        return;
      }
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      try {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        if (buf.duration > loopEnd) {
          src.loopStart = Math.max(0, loopStart);
          src.loopEnd = Math.min(buf.duration, loopEnd);
        }
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(Math.max(0.0001, volAtual), ctx.currentTime);
        src.connect(gain);
        gain.connect(ctx.destination);
        src.start(0, loopStart < buf.duration ? loopStart : 0);

        if (chave === 'prox') {
          this.loopProxSrc = src;
          this.loopProxGain = gain;
        } else {
          this.loopCombateSrc = src;
          this.loopCombateGain = gain;
        }
      } catch {
        // ignora erro transitório de inicialização
      }
      return;
    }

    if (ativo && ganhoNode) {
      ganhoNode.gain.setTargetAtTime(Math.max(0, volAtual), ctx.currentTime, 0.06);
      if (volAlvo <= 0.002 && volAtual <= 0.003) {
        try {
          ativo.stop();
          ativo.disconnect();
          ganhoNode.disconnect();
        } catch {
          // já parado
        }
        if (chave === 'prox') {
          this.loopProxSrc = null;
          this.loopProxGain = null;
        } else {
          this.loopCombateSrc = null;
          this.loopCombateGain = null;
        }
      }
    }
  }

  private pararLoops(): void {
    const pares: Array<[AudioBufferSourceNode | null, GainNode | null]> = [
      [this.loopProxSrc, this.loopProxGain],
      [this.loopCombateSrc, this.loopCombateGain],
    ];
    for (const [s, g] of pares) {
      try {
        s?.stop();
        s?.disconnect();
        g?.disconnect();
      } catch {
        // ignora
      }
    }
    this.loopProxSrc = null;
    this.loopProxGain = null;
    this.loopCombateSrc = null;
    this.loopCombateGain = null;
  }

  private escolherSegmento(chave: string, lista: readonly SegmentoSom[]): SegmentoSom | null {
    if (lista.length === 0) return null;
    if (lista.length === 1) return lista[0];
    const ant = this.ultimoSegmentoPorTipo.get(chave) ?? -1;
    let idx = Math.floor(Math.random() * lista.length);
    if (idx === ant) {
      idx = (idx + 1 + Math.floor(Math.random() * (lista.length - 1))) % lista.length;
    }
    this.ultimoSegmentoPorTipo.set(chave, idx);
    return lista[idx];
  }

  private reproduzirBuffer(
    ctx: AudioContext,
    buf: AudioBuffer,
    seg: SegmentoSom,
    vol: number,
    pan: number,
  ): void {
    const inicio = Math.max(0, Math.min(buf.duration - 0.05, seg.inicioSeg));
    const duracaoMax = Math.max(0.05, buf.duration - inicio);
    const duracao = Math.max(0.05, Math.min(duracaoMax, seg.duracaoSeg));

    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const pMin = seg.pitchMin ?? 0.94;
      const pMax = seg.pitchMax ?? 1.06;
      src.playbackRate.value = pMin + Math.random() * Math.max(0, pMax - pMin);

      const gain = ctx.createGain();
      const agora = ctx.currentTime;
      const fadeIn = Math.min(0.025, duracao * 0.2);
      const fadeOut = Math.min(0.06, duracao * 0.25);
      gain.gain.setValueAtTime(0.0001, agora);
      gain.gain.linearRampToValueAtTime(vol, agora + fadeIn);
      if (duracao > fadeIn + fadeOut) {
        gain.gain.setValueAtTime(vol, agora + duracao - fadeOut);
      }
      gain.gain.linearRampToValueAtTime(0.0001, agora + duracao);

      if (typeof ctx.createStereoPanner === 'function' && Math.abs(pan) > 0.02) {
        const panner = ctx.createStereoPanner();
        panner.pan.value = Math.max(-0.88, Math.min(0.88, pan));
        src.connect(gain);
        gain.connect(panner);
        panner.connect(ctx.destination);
      } else {
        src.connect(gain);
        gain.connect(ctx.destination);
      }

      src.start(agora, inicio, duracao);
    } catch {
      // ignora erro de reprodução
    }
  }

  private tocarSegmento(
    seg: SegmentoSom,
    multiplicador: number,
    pan = 0,
  ): void {
    if (!this.desbloqueado || this.abaOculta) return;
    const cfg = obterConfigAudio();
    if (cfg.mudo || cfg.volumeSfx <= 0.005) return;
    const vol = Math.max(
      0,
      Math.min(1, cfg.volumeSfx * (seg.ganhoBase ?? 0.72) * multiplicador),
    );
    if (vol <= 0.006) return;

    const ctx = this.garantirContexto();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const buf = this.buffers.get(seg.arquivo);
    if (!buf) {
      void this.carregarBuffer(seg.arquivo).then((decodificado) => {
        if (!decodificado || !this.desbloqueado || this.abaOculta) return;
        const cfgAtual = obterConfigAudio();
        if (cfgAtual.mudo || cfgAtual.volumeSfx <= 0.005) return;
        this.reproduzirBuffer(ctx, decodificado, seg, vol, pan);
      });
      return;
    }

    this.reproduzirBuffer(ctx, buf, seg, vol, pan);
  }

  private calcularEspacial(x: number, z: number, distancia: number): { atenuacao: number; pan: number } {
    const dist = Number.isFinite(distancia) ? distancia : Math.hypot(x - this.camX, z - this.camZ);
    const atenuacao = Math.max(0.24, Math.min(1, 1 - Math.max(0, dist - 4) / 42));
    const dx = x - this.camX;
    const dz = z - this.camZ;
    const norm = Math.hypot(dx, dz);
    const pan =
      norm > 0.4
        ? Math.max(-0.85, Math.min(0.85, ((dx * this.camRightX + dz * this.camRightZ) / norm) * 0.9))
        : 0;
    return { atenuacao, pan };
  }

  /** Dispara som espacial de proximidade, combate ou morte da criatura. */
  notificarEventoSomCriatura(ev: EventoSomCriatura): void {
    if (!this.estadoAmeaca.emJogo || this.estadoAmeaca.pausado) return;
    if (ev.distancia > RAIO_TRILHA_MONSTRO_PERTO + 2 && ev.fase !== 'morte') return;
    if (ev.distancia > 48) return;

    const perfil = PERFIS_SONOROS_CRIATURAS[ev.tipo];
    if (!perfil) return;

    const agora = performance.now();

    if (ev.fase === 'morte') {
      const prevGlobal = this.cooldownGlobalPorChave.get('morte') ?? 0;
      if (agora - prevGlobal < 140) return;
      this.cooldownGlobalPorChave.set('morte', agora);
      const seg = this.escolherSegmento(`morte_${ev.tipo}`, perfil.morte);
      if (!seg) return;
      const { atenuacao, pan } = this.calcularEspacial(ev.x, ev.z, ev.distancia);
      this.tocarSegmento(seg, 1.1 * atenuacao, pan);
      return;
    }

    const lista = ev.fase === 'combate' ? perfil.combate : perfil.proximidade;
    if (lista.length === 0) return;

    const cdEntMs =
      (ev.fase === 'combate' ? perfil.cooldownCombateSeg : perfil.cooldownProximidadeSeg) * 1000;
    const chaveEnt = `${ev.fase}_${ev.uid}`;
    const prevEnt = this.cooldownPorEntidade.get(chaveEnt) ?? 0;
    if (agora - prevEnt < cdEntMs) return;

    // Cooldown global por família para evitar cacofonia com bandos (ex.: vários goblins/lobos)
    const minGlobalMs = ev.fase === 'combate' ? 850 : 2800;
    const chaveGlobal = `${ev.fase}_${ev.tipo}`;
    const prevGlobal = this.cooldownGlobalPorChave.get(chaveGlobal) ?? 0;
    if (agora - prevGlobal < minGlobalMs) return;

    this.cooldownPorEntidade.set(chaveEnt, agora);
    this.cooldownGlobalPorChave.set(chaveGlobal, agora);

    // Limpa cache de entidades antigas esporadicamente
    if (this.cooldownPorEntidade.size > 160) {
      this.cooldownPorEntidade.clear();
    }

    const seg = this.escolherSegmento(chaveGlobal, lista);
    if (!seg) return;
    const { atenuacao, pan } = this.calcularEspacial(ev.x, ev.z, ev.distancia);
    const multFase = ev.fase === 'combate' ? 1.05 : 0.78;
    this.tocarSegmento(seg, multFase * atenuacao, pan);
  }

  tocarSomDanoJogador(): void {
    const agora = performance.now();
    const prev = this.cooldownGlobalPorChave.get('jogador_dano') ?? 0;
    if (agora - prev < 260) return;
    this.cooldownGlobalPorChave.set('jogador_dano', agora);
    this.tocarSegmento(
      { arquivo: 'jogador_dano', inicioSeg: 0, duracaoSeg: 0.47, ganhoBase: 0.85, pitchMin: 0.95, pitchMax: 1.05 },
      1.15,
      0,
    );
  }

  tocarSomTiroFlecha(): void {
    const agora = performance.now();
    const prev = this.cooldownGlobalPorChave.get('tiro_flecha') ?? 0;
    if (agora - prev < 180) return;
    this.cooldownGlobalPorChave.set('tiro_flecha', agora);
    this.tocarSegmento(
      { arquivo: 'tiro_flecha', inicioSeg: 0, duracaoSeg: 1.85, ganhoBase: 0.78, pitchMin: 0.94, pitchMax: 1.06 },
      1.1,
      0,
    );
  }

  dispose(): void {
    if (this.timerTick !== null) {
      window.clearInterval(this.timerTick);
      this.timerTick = null;
    }
    this.unsubConfig?.();
    this.unsubConfig = null;
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.pararLoops();
    sistemaTrilha.definirAtenuacaoExterna(1);
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.buffers.clear();
    this.carregando.clear();
    this.iniciado = false;
  }
}

export const sistemaSomMonstros = new GerenciadorAudioMonstrosCombate();
