/**
 * Gerenciador de criaturas hexagonais, IA, ciclo dia/noite, combate e proteção da aldeia.
 *
 * - Usa cache compartilhado de texturas/materiais por espécie.
 * - Analisa o bioma sob cada ponto candidato (mapa inicial ou streaming infinito).
 * - Filtra monstros noturnos e diurnos automaticamente conforme a hora do dia.
 * - Espalha bastante pombos (pousados e voando) e mantém monstros raros realmente raros.
 * - Guardas da aldeia perseguem e derrotam monstros hostis próximos aos aldeões.
 */

import * as THREE from 'three';
import { LISTA_BIOMAS } from '../dados/biomas';
import type { AcampamentoBandidosPlanejado } from '../jogo/acampamentoBandidosLogica';
import type { CasaNecromantePlanejada } from '../jogo/casaNecromanteLogica';
import type { EstadoCavaloDados, EstadoCavaloSalvo } from '../jogo/cavaloDomacaoLogica';
import type { InfoCidadeMapa } from '../jogo/distribuicaoCidadesMundo';
import type { CavernaPlanejada } from '../gen/mundo/cavernas';
import {
  ehCriaturaNoturna,
  ehMonstroForte,
} from '../jogo/habilidadesLogica';
import {
  obterParametrosEncontroInimigos,
  type ParametrosEncontroInimigos,
} from '../jogo/encontroInimigosLogica';
import {
  acionarCombateSacrificio,
  avancarTimerMorteSacrificio,
  DANO_MORADOR_SACRIFICIO,
  ehHorarioDiabretesLuaSangrenta,
  ehNoiteEvento,
  type FaseSacrificio,
} from '../jogo/eventosNoturnosLogica';
import { MAX_MORTES_LOBISOMEM_VILA } from '../jogo/eventosDiurnosLogica';
import { gerarRotasNpcsCidadeMurada, type PlanoCidadeMurada } from './cidadeMurada';
import {
  CATALOGO_CRIATURAS,
  obterCandidatasParaBioma,
  type DefinicaoCriatura,
  type TipoCriatura,
} from './criaturas/catalogo';
import type { TipoProjetilMonstro } from './projeteis';
import {
  aplicarSombrasCriatura,
  compactarCriaturaHex,
  criarCacheMateriaisEspecie,
  descartarGeometriasCriatura,
  type CacheMateriaisEspecie,
  type InstanciaCriaturaHex,
  type ModoAnimacaoCriatura,
} from './criaturas/helpersHex';
import { bloquearSeObjetoPesado } from './guardaPesoObjetos';
import {
  calcularPoseMorte,
  obterPosturaCriatura,
} from './criaturas/morteLogica';
import {
  LIMITE_QUEDA_ABISMO_CRIATURA,
  RAIO_PRIORIDADE_NPC_MONSTRO,
  avaliarColisaoArmaMonstro,
  intersecarSegmentoCilindroVertical,
  obterTamanhoBandoCriatura,
  sanitizarPosicaoEAlturaCriatura,
  selecionarNpcAlvoMonstro,
  sortearPontoFugaAleatorio,
  testarAcertoCone,
  testarContatoCorpoGolpe,
} from './combateLogica';
import { calcularPontoColisaoAtaque } from '../jogo/indicadoresDanoLogica';
import { ALTURA_TOPO_PISO_LOJA, type VilaHexagonal } from './vila';
import {
  avaliarRotinaMorador,
  criarMoradoresVilaNivel1,
  escolherTufoCapinador,
  gerarPontosPatrulhaCapinador,
  impedirEntradaMonstroMureta,
  type PapelMoradorVila,
} from '../jogo/iaVilaLogica';
import {
  criarEstadoCaminhoAgente,
  proximoWaypointAgente,
  type ConsultaTilesPathfinder,
  type EstadoCaminhoAgente,
} from '../jogo/pathfinderTiles';
import { criarMalhaEnxadaMao } from './criaturas/enxadaMao';
import { criarMalhaPaMao } from './criaturas/paMao';
import { desenharSpritePixelArtNoCanvas } from '../ui/pixelArtSprites';
import type { TipoItemId } from '../jogo/inventarioLogica';
import {
  ehAnimalMedioCapturavel,
  MAPA_PET_PARA_CRIATURA,
} from '../jogo/gaiolaLogica';
import {
  MULTIPLICADOR_ESCALA_CORROMPIDO,
  RAIO_AURA_CRISTAL_SOMBRIO,
  calcularEscalaCorrompida,
  entidadeElegivelCorrupcaoCristal,
  pontoDentroAuraCristalSombrio,
  type PosicaoCristalSombrio,
} from '../jogo/cristalSombrioLogica';
import {
  calcularDanoEfetivoCriatura,
  calcularVidaMaximaCriatura,
  obterAmeacaNoPonto,
  obterMultiplicadoresAmeaca,
  type IndiceZonasPerigo,
  type NivelAmeaca,
} from '../jogo/zonasPerigoLogica';
import {
  NOMES_ESPECIALIDADE_AJUDANTE,
  RAIO_MAX_EXPLORACAO_AJUDANTE,
  RAIO_MIN_EXPLORACAO_AJUDANTE,
  calcularPontoExploracaoAjudante,
  chaveNpcAjudante,
  contarGuardasEsperadosPorNivel,
  deveMostrarTrianguloVerdeAjudante,
  obterModoRotinaAjudanteColeta,
  obterPeriodoDiaAjudante,
  type EspecialidadeAjudanteVila,
  type EstadoAjudanteVila,
  type TarefaAjudanteVila,
} from '../jogo/vilaProgressoLogica';

export interface ResultadoAtaque {
  uid: number;
  tipo: TipoCriatura;
  nome: string;
  dano: number;
  morreu: boolean;
  x: number;
  y: number;
  z: number;
  impactoX?: number;
  impactoY?: number;
  impactoZ?: number;
  ehCriaturaMissao?: boolean;
  missaoId?: string;
  reacaoFazendeiro?: boolean;
}

export interface InfoAmostraMundoCriatura {
  altura: number;
  ehAgua: boolean;
  biomaId: string;
  tileId?: string;
  /** Altura exata da superfície da água (mar = 0; rio/lago = topo do bloco de água). */
  alturaAgua?: number;
}

export interface ContextoAtualizacaoCriaturas {
  dt: number;
  tempo: number;
  hora: number;
  /** Horas de jogo decorridas desde o início do mundo (Dia 1 = < 24 h). */
  horasNoMundo?: number;
  jogadorX: number;
  jogadorY: number;
  jogadorZ: number;
  jogadorYaw?: number;
  jogadorMorto: boolean;
  /** Encantamento Sombrio: reduz raio de detecção de monstros pela metade. */
  furtividadeJogador?: boolean;
  modoAtivo: boolean;
  isSoftwareGl: boolean;
  usarSombras: boolean;
  vila: VilaHexagonal;
  outraVila?: VilaHexagonal;
  vilasExtras?: Array<{ id: string; vila: VilaHexagonal }>;
  acampamento?: { ativo: boolean; centroX: number; centroZ: number };
  amostrarMundo: (sx: number, sz: number, yRef?: number) => InfoAmostraMundoCriatura | null;
  estaBloqueadoCaverna?: (sx: number, sz: number, yRef: number) => boolean;
  resolverColisao?: (
    x: number,
    z: number,
    footY: number,
    altura: number,
    raio: number,
  ) => [number, number];
  onDanoJogador: (dano: number, fonte: string) => void;
  onAcertoAliado?: (resultado: ResultadoAtaque) => void;
  /** Busca um tufo de grama dentro da área da vila para os capinadores arrancarem. */
  buscarGramaNaVila?: (cx: number, cz: number, raio: number) => { id: number; x: number; z: number } | null;
  /** Remove um tufo de grama arrancado por um capinador da vila. */
  arrancarGramaNaVila?: (id: number) => boolean;
  /** Lista os tufos vivos dentro da área da vila (cada capinador escolhe um alcançável e não reservado). */
  listarGramaNaVila?: (cx: number, cz: number, raio: number) => Array<{ id: number; x: number; z: number }>;
  /** Consulta O(1) se um tufo alvo de capinador ainda está vivo. */
  obterGramaPorId?: (id: number) => { id: number; x: number; z: number } | null;
  /** Busca item de chão próximo (apenas para animação visual de ajudante perto do jogador). */
  buscarRecursoChaoProximo?: (
    cx: number,
    cz: number,
    raio: number,
    subtipo?: 'pedra' | 'madeira',
  ) => { id: number; x: number; z: number } | null;
  /** Esconde visualmente um item coletado na animação do ajudante (sem contar estoque nem save). */
  ocultarRecursoChaoVisual?: (id: number) => boolean;
  /** Emite partículas de sementes jogadas pelo cuidador de galinhas. */
  emitirParticulasSementes?: (x: number, y: number, z: number) => void;
  /** Notifica quando o modo de combate da vila termina por fuga ou morte do jogador. */
  onFimCombateVila?: () => void;
  /** Notifica quando um aldeão/ajudante/guarda da vila é morto por monstros. */
  onAldeaoMortoVila?: (evento: { vilaId: string; npcChave: string; nomeNpc: string }) => void;
  /** Notifica quando um NPC de missão de resgate/escolta cai em combate. */
  onEscoltaNpcMorreu?: (evento: { vilaId: string; missaoId: string; x: number; z: number }) => void;
  /** Notifica quando a bruxa branca de O Sacrifício é derrotada pelo jogador. */
  onSacrificioVitoria?: (vilaId: string) => void;
  /** Notifica quando O Sacrifício termina sem recompensa (todos morreram ou amanheceu). */
  onSacrificioFim?: (evento: { vilaId: string; motivo: 'mortes' | 'amanhecer' }) => void;
  /** Notifica quando o Caçador Amaldiçoado é derrotado pelo jogador. */
  onCacadorAmaldicoadoDerrotado?: () => void;
  /** Notifica quando o Lobisomem Disfarçado transformado é derrotado pelo jogador. */
  onLobisomemEventoDerrotado?: () => void;
  /** Notifica quando um morador é morto durante o ataque do Lobisomem Disfarçado. */
  onAldeaoMortoLobisomem?: () => void;
  /** Posições dos Cristais Sombrios ativos (não destruídos) no mundo carregado. */
  cristaisSombrios?: ReadonlyArray<PosicaoCristalSombrio>;
  /** Dispara eventos sonoros de ambiente/proximidade, combate e morte das criaturas. */
  onSomCriatura?: (evento: {
    fase: 'proximidade' | 'combate' | 'morte';
    tipo: TipoCriatura;
    uid: number;
    x: number;
    z: number;
    distancia: number;
  }) => void;
  /** Disparado quando a criatura explode após ficar 2 s caída no chão (partículas e drops). */
  onExplosaoMorte?: (evento: {
    tipo: TipoCriatura;
    x: number;
    y: number;
    z: number;
    ySolo?: number;
    ehCriaturaCaverna?: boolean;
    escala: number;
    mortoPeloJogador: boolean;
    ehAldeia: boolean;
  }) => void;
  /** Disparado quando o necromante hostil lança um projétil mágico em direção ao jogador. */
  onDisparoMagiaNecromante?: (evento: {
    origemX: number;
    origemY: number;
    origemZ: number;
    alvoX: number;
    alvoY: number;
    alvoZ: number;
    dano: number;
  }) => void;
  /** Disparado quando bruxa, necromante, troll, cacto ou formiga lançam um ataque à distância. */
  onDisparoProjetilMonstro?: (evento: {
    tipo: TipoProjetilMonstro;
    origemX: number;
    origemY: number;
    origemZ: number;
    alvoX: number;
    alvoY: number;
    alvoZ: number;
    dano: number;
    origemNome: string;
  }) => void;
  /** Emite rajada rápida de partículas em um ponto do mundo (ex.: pedra arrancada do chão pelo Troll). */
  onParticulasCriatura?: (x: number, y: number, z: number, corHex: number, quantidade?: number) => void;
  /** Efeito visual de invocação dos esqueletos pelo necromante. */
  onInvocacaoNecromante?: (x: number, y: number, z: number) => void;
  /** Disparado quando uma casa de necromante se torna hostil (fecha diálogo aberto). */
  onNecromanteHostil?: (casaId: string) => void;
  /** Notifica quando um inimigo da marcha de ataque diário à vila é derrotado. */
  onInimigoAtaqueVilaDerrotado?: (evento: { vilaId: string; tipo: TipoCriatura }) => void;
}

/** Raio do passeio pelo lado de fora da vila (fora das casas ~10.8, cerca 12.2 e da horta ~16.9). */
export function raioPerimetroExternoVila(raioVila: number): number {
  return Math.max(18.5, raioVila + 5.0);
}

const DIST_VACA_COMECAR_SEGUIR = 2.45;
const DIST_VACA_PARAR_SEGUIR = 2.05;

interface EntidadeAtiva {
  uid: number;
  def: DefinicaoCriatura;
  inst: InstanciaCriaturaHex;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vida: number;
  vidaMax: number;
  multDanoZona: number;
  multVidaZona: number;
  ameacaZona: NivelAmeaca;
  ehAldeia: boolean;
  faseAnim: number;
  modoAnim: ModoAnimacaoCriatura;
  alvoX: number;
  alvoZ: number;
  tempoDecisao: number;
  cooldownAtaque: number;
  tempoAtaqueAnim: number;
  ataqueEmAndamento: boolean;
  ataqueDuracao: number;
  ataqueProgresso: number;
  ataqueJaAcertou: boolean;
  arremessoTrollEmAndamento?: boolean;
  arremessoTrollProgresso?: number;
  arremessoTrollJaArrancou?: boolean;
  arremessoTrollJaLancou?: boolean;
  cooldownArremessoTroll?: number;
  tempoVoo: number;
  voando: boolean;
  alturaVoo: number;
  anguloVoo: number;
  raioVoo: number;
  knockX: number;
  knockZ: number;
  danoFlash: number;
  flashAtivo: boolean;
  sombraAtivaCache?: boolean;
  matsOriginais: Map<THREE.Mesh, THREE.Material | THREE.Material[]>;
  tempoFuga: number;
  fugaOrigemX: number;
  fugaOrigemZ: number;
  fugaCurvaAng: number;
  fugaCurvaDir: number;
  fugaCurvaTimer: number;
  fugaCurvaFreq: number;
  origemX: number;
  origemZ: number;
  estadoHostil: 'patrulha' | 'perseguindo' | 'retornando';
  tempoSemAcertarGolpe: number;
  cooldownReagressao: number;
  /** Tempo restante (s) em que a criatura foi provocada por um golpe do jogador e persegue mesmo de longe. */
  tempoProvocado: number;
  provocadoDeX: number;
  provocadoDeZ: number;
  cooldownCaca: number;
  ySoloCache: number;
  yAguaCache: number;
  temAlturaAgua: boolean;
  emAgua: boolean;
  velY: number;
  ultSoloX: number;
  ultSoloZ: number;
  ultSecoX: number;
  ultSecoZ: number;
  raioCorpo: number;
  alturaCorpo: number;
  centroCorpoY: number;
  papelVila?: PapelMoradorVila;
  casaVilaIdx?: number;
  dormindoNaCasa: boolean;
  mestreUid?: number;
  cordaMesh?: THREE.Mesh;
  tufoAlvoId?: number;
  /** Capinador: posição do tufo alvo (para detectar quando ele sumiu) e controle de travamento. */
  capinadorTravadoPor: number;
  capinadorUltX: number;
  capinadorUltZ: number;
  capinadorTempoSemMato: number;
  capinadorIgnorados?: Map<number, number>;
  hortaCelulaIdx: number;
  tempoTrabalhoVila: number;
  anguloPasseioVila: number;
  /** Vaca na corda: está caminhando para alcançar o condutor (histerese anti-tremor). */
  seguindoMestre: boolean;
  ultXSeguidor: number;
  ultZSeguidor: number;
  /** Caminho A* por tiles até o destino atual (waypoints). */
  caminho: EstadoCaminhoAgente;
  /** Direção lateral preferida ao contornar quina de pedra/barranco (evita zigue-zague). */
  desvioLado?: 1 | -1;
  /** Morador designado como NPC de Missões de Evento (fica parado perto da casa com '!' amarelo piscando). */
  ehNpcMissaoEvento?: boolean;
  /** NPC de missão de resgate/escolta no mapa (aguarda resgate e depois acompanha o jogador até a vila). */
  ehNpcEscoltaMissao?: boolean;
  escoltaMissaoId?: string;
  escoltaVilaId?: string;
  escoltaNome?: string;
  escoltaEstado?: 'esperando' | 'seguindo';
  escoltaDestinoNome?: string;
  escoltaUltX?: number;
  escoltaUltZ?: number;
  escoltaPresoSeg?: number;
  /** Morador destinatário na segunda vila distante (missão de mensagem). */
  ehNpcOutraVila?: boolean;
  /** Identificador da vila a que este NPC pertence ('principal' | 'outra'). */
  vilaId?: string;
  /** Chave única do NPC na vila para rastreamento de morte e reposição após 2 dias. */
  npcChave?: string;
  /** Turno de patrulha quando é guarda ('dia' | 'noite'). */
  turnoGuarda?: 'dia' | 'noite';
  /** NPC ajudante desbloqueado nos níveis 3, 4, 6 e 7 da vila. */
  ehCidadeNpc?: boolean;
  ehGuardaEstaticoCidade?: boolean;
  ehVendedorCidade?: boolean;
  ehEsqueletoCidade?: boolean;
  ehCriaturaCaverna?: boolean;
  cavernaId?: string;
  cidadeId?: string;
  cidadeNome?: string;
  cidadeCentroX?: number;
  cidadeCentroZ?: number;
  cidadeRaioPatrulha?: number;
  cidadePontosPatrulha?: Array<{ x: number; z: number }>;
  cidadePatrulhaIdx?: number;
  cidadePausaRestante?: number;
  yawFixo?: number;
  ehNpcAjudante?: boolean;
  ajudanteId?: string;
  especialidadeAjudante?: EspecialidadeAjudanteVila;
  tarefaAjudante?: TarefaAjudanteVila | null;
  mostrarTrianguloAjudante?: boolean;
  paAnexada?: THREE.Object3D;
  marcadorRecursoSprite?: THREE.Sprite;
  alvoAguaX?: number;
  alvoAguaZ?: number;
  tempoBuscaAgua?: number;
  /** Tempo restante de fuga de volta para a vila após ataque de monstro. */
  tempoFugaVila?: number;
  /** Se a vila possui pelo menos 1 forno construído pelo jogador (para o Construtor de Tijolos). */
  temFornoVila?: boolean;
  /** Índice do forno alvo na manhã do Construtor de Tijolos (Nível 7). */
  fornoAlvoIdx?: number;
  /** Alvo apenas visual para animação de coleta do ajudante quando o jogador está por perto. */
  alvoVisualColetaId?: number;
  alvoVisualColetaTipo?: 'pedra' | 'madeira' | 'fibra_grama';
  /** Detecção de travamento durante caminhada/retorno dos ajudantes. */
  ajudanteUltX?: number;
  ajudanteUltZ?: number;
  ajudanteTravadoPor?: number;
  /** Marcador vermelho de raiva acima da cabeça após furto na horta. */
  marcadorBravo?: THREE.Group;
  /** Quando true, o aldeão corre até o jogador, acerta 1 golpe e volta à rotina. */
  ataqueUnicoPendente?: boolean;
  /** Quando true, o NPC (agricultor ou guarda) está em modo combate contínuo da vila. */
  furiaVila?: boolean;
  /** Criatura gerada por uma Missão de Evento (não desaparece fora de horário nem despawna cedo). */
  ehCriaturaMissao?: boolean;
  /** Identificador da missão de evento à qual esta criatura pertence. */
  missaoId?: string;
  /** Dados de chefe fortalecido de missão Nível 3 (vida ×2, dano ×1.5, escala ×1.5). */
  nomeChefe?: string;
  vidaMaxChefe?: number;
  multDanoChefe?: number;
  multEscalaChefe?: number;
  /** Marcador 3D de ponto de exclamação amarelo ('!') ou triângulo verde flutuando sobre a cabeça do NPC. */
  marcadorExclamacao?: THREE.Group;
  /** Estado de lã das ovelhas (true = pronta para podar, false = tosquiada). */
  comLa?: boolean;
  /** Hora acumulada do mundo em que a ovelha foi tosquiada (a lã volta após 12h). */
  horaTosquia?: number;
  /** Cooldown individual (s) para emissão sonora ambiente/proximidade. */
  cooldownSomProximidade: number;
  /** Controla entrada imediata no raio de 40 tiles para tocar som do monstro junto com a trilha de tensão. */
  estavaNoRaioSom: boolean;
  /** True quando a criatura foi corrompida pela aura de um Cristal Sombrio (2× tamanho, 2× dano, hostil). */
  corrompidoCristal?: boolean;
  /** Aura rosa brilhante anexada ao corpo quando corrompida por um Cristal Sombrio. */
  auraCristalSprite?: THREE.Sprite;
  /** Mapeia materiais clonados com brilho rosa para restaurar após flash de dano. */
  matsCorrompidos?: Map<THREE.Mesh, THREE.Material | THREE.Material[]>;
  tempoLento?: number;
  tempoPreso?: number;
  tempoQueima?: number;
  tempoVeneno?: number;
  accDoTMagico?: number;
  morrendo?: boolean;
  tempoMorte?: number;
  ladoQuedaMorte?: 1 | -1;
  yInicialMorte?: number;
  ySoloMorte?: number;
  mortoPeloJogador?: boolean;
  /** Morador estranho e corcunda da Casa do Necromante (abre troca de ossos). */
  ehNpcNecromante?: boolean;
  casaNecromanteId?: string;
  /** Bandido fixo do Acampamento de Bandidos (hostil dia e noite, não despawna ao amanhecer). */
  ehBandidoAcampamento?: boolean;
  acampamentoBandidosId?: string;
  /** Esqueleto pacífico que acompanha a Casa do Necromante e nunca ataca o jogador. */
  ehEsqueletoAmigoNecromante?: boolean;
  /** Esqueleto invocado pelo adorno `esqueleto_ajudante` ou Pet equipado: segue o jogador e ajuda em combate. */
  ehAjudanteEsqueletoJogador?: boolean;
  petItemId?: TipoItemId | null;
  danoPet?: number;
  cooldownAjudanteAtaque?: number;
  /** Quando verdadeiro, o necromante está hostil e lança magia no jogador. */
  necromanteHostil?: boolean;
  cooldownMagiaNecromante?: number;
  /** Participante (NPC da vila) do evento noturno O Sacrifício. */
  emSacrificio?: boolean;
  /** Bruxa de vestes brancas que conduz o ritual de O Sacrifício. */
  ehBruxaSacrificio?: boolean;
  tochaSacrificio?: THREE.Group;
  indiceSacrificio?: number;
  waypointSacrificio?: number;
  anguloCirculoSacrificio?: number;
  caminhandoParaFogueiraSacrificio?: boolean;
  /** NPC do evento diurno O Mercador Amaldiçoado. */
  ehMercadorAmaldicoado?: boolean;
  /** Esqueleto perseguidor implacável do evento O Mercador Amaldiçoado. */
  ehCacadorAmaldicoado?: boolean;
  /** NPC forasteiro do evento diurno O Lobisomem Disfarçado. */
  ehForasteiroLobisomem?: boolean;
  /** Lobisomem bípede transformado do evento O Lobisomem Disfarçado (sem alterar lobisomem comum). */
  ehLobisomemEvento?: boolean;
  /** Morador marcado como pista de testemunho de uivos no evento O Lobisomem Disfarçado. */
  ehPistaMoradorLobisomem?: boolean;
  /** Inimigo pertencente à marcha diária de ataque à vila. */
  emAtaqueVila?: boolean;
  ataqueVilaId?: string;
  ataqueDestinoX?: number;
  ataqueDestinoZ?: number;
  /** Animal passivo laçado pela corda do jogador (segue o jogador). */
  lacoJogador?: boolean;
  /** Animal passivo preso em uma árvore ou cerca da vila por uma corda. */
  ancoraCorda?: { x: number; y: number; z: number };
  /** Dados de doma e sela quando a entidade é um cavalo interagível pelo jogador. */
  cavaloId?: string;
  diasAlimentadoMaca?: number;
  ultimoDiaAlimentadoMaca?: number | null;
  cavaloDomado?: boolean;
  cavaloSelado?: boolean;
  cavaloEnergia?: number;
  /** Acumulador de dt para throttling de IA em criaturas distantes (5–10 Hz). */
  aiDtAcumulado?: number;
  aiProximoTick?: number;
  /** Estado da investida em linha reta do javali. */
  investidaJavaliAtiva?: boolean;
  investidaJavaliDirX?: number;
  investidaJavaliDirZ?: number;
  investidaJavaliRestante?: number;
  investidaJavaliAcertou?: boolean;
  investidaJavaliPreparo?: number;
  cooldownInvestidaJavali?: number;
  javaliStrafeDir?: 1 | -1;
}

function ehCavaloProtegido(e: EntidadeAtiva): boolean {
  return (
    e.def.id === 'cavalo' &&
    (Boolean(e.ancoraCorda) ||
      Boolean(e.lacoJogador) ||
      Boolean(e.cavaloDomado) ||
      Boolean(e.cavaloSelado) ||
      (e.diasAlimentadoMaca ?? 0) > 0)
  );
}

function calcularRaioCorpo(def: DefinicaoCriatura): number {
  let base = 0.44;
  if (def.id === 'pombo' || def.id === 'galinha') base = 0.28;
  else if (def.id === 'aldeao' || def.id === 'aldea' || def.id === 'guarda' || def.id === 'esqueleto') base = 0.45;
  else if (def.id === 'lobisomem_quad' || def.id === 'crocodilo' || def.id === 'escorpiao') base = 0.56;
  else if (def.id === 'verme_areia') base = 0.82;
  else if (def.id === 'troll' || def.id === 'monstro_pantano') base = 0.50;
  return Math.max(0.28, Math.min(0.95, base * Math.max(0.85, def.escala * 0.92)));
}

const TEMPO_PROVOCADO_SEG = 30;
const RAIO_ALERTA_MATILHA = 15;
const CRIATURAS_DE_MATILHA: ReadonlySet<string> = new Set(['goblin', 'goblin_neve', 'lobo', 'lobisomem_quad', 'lobisomem_bipe', 'formiga']);
const CRIATURAS_GOLPE_DIAGONAL: ReadonlySet<string> = new Set(['troll', 'monstro_neves']);
const RAIO_SPAWN_MIN = 25;
const RAIO_SPAWN_MAX = 75;
const RAIO_MIN_HOSTIL_JOGADOR = 55;
const RAIO_SPAWN_HOSTIL_MAX = 100;
const RAIO_DESPAWN = 125;
const RAIO_SEGURO_ACAMPAMENTO = 24;
const RAIO_SEGURO_VILA = 20;
const DIST_ANIM_COMPLETA_SQ = 34 * 34;
const DIST_SOMBRA_CRIATURA_SQ = 30 * 30;
const DIST_VISIBILIDADE_CRIATURA_SQ = 82 * 82;
const COOLDOWN_DANO_JOGADOR = 0.85;
const TEMPO_DESISTENCIA_PADRAO = 30;
const COOLDOWN_REAGRESSAO_SEG = 6.5;
const RAIO_CACA_RAPOSA = 10;
const RAIO_CACA_LOBO = 12;
const DESVIOS_FUGA = [
  0,
  Math.PI / 4,
  -Math.PI / 4,
  Math.PI / 2,
  -Math.PI / 2,
  (3 * Math.PI) / 4,
  -(3 * Math.PI) / 4,
] as const;

function normalizarAngulo(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function aproximarAngulo(atual: number, alvo: number, passo: number): number {
  const diff = normalizarAngulo(alvo - atual);
  if (Math.abs(diff) <= passo) return alvo;
  return atual + Math.sign(diff) * passo;
}

/**
 * Calcula uma posição estritamente atrás da câmera do jogador no plano XZ.
 * No referencial Three.js usado por CameraPrimeiraPessoa, a frente é (-sin(yaw), -cos(yaw)),
 * portanto atrás do jogador é (+sin(yaw), +cos(yaw)).
 */
export function calcularPosicaoAtrasJogador(
  jogX: number,
  jogZ: number,
  yaw: number,
  angOffsetRad = 0,
  dist = 2.4,
): [number, number] {
  const trasX = Math.sin(yaw);
  const trasZ = Math.cos(yaw);
  const c = Math.cos(angOffsetRad);
  const s = Math.sin(angOffsetRad);
  const dx = trasX * c - trasZ * s;
  const dz = trasX * s + trasZ * c;
  return [jogX + dx * dist, jogZ + dz * dist];
}

export class GerenciadorCriaturas {
  readonly grupo = new THREE.Group();
  private readonly entidades: EntidadeAtiva[] = [];
  private readonly cachesPorEspecie = new Map<TipoCriatura, CacheMateriaisEspecie>();
  private readonly dimensoesPorEspecie = new Map<TipoCriatura, { altura: number; centroY: number }>();
  private readonly matFlashDano = new THREE.MeshLambertMaterial({
    color: 0xff6b5a,
    emissive: 0xff2211,
    emissiveIntensity: 0.72,
    flatShading: true,
  });
  private readonly orcamentoAStar = { restante: 2, prazoMs: 0 };
  private readonly cacheAndabilidadeChunks = new Map<string, Int8Array>();
  private cacheAndabilidadeUltimaLimpeza = 0;
  private proximoUid = 1;
  private acumuladorSpawn = 0;
  private acumuladorSpawnDiabrete = 0;
  private luaSangrenta = false;
  private cooldownSpawnHostil = 18;
  private cooldownGlobalDano = 0;
  private aldeiaPopulada = false;
  private frameCount = 0;
  private exclamacaoMissaoAtiva = true;
  private exclamacaoMissaoPorVila = new Map<string, boolean>([['principal', true]]);
  private exclamacaoOutraVilaAtiva = false;
  private plantacaoProntaPorVila = new Map<string, string | null>();
  private outraVilaPopulada = false;
  private vilasPopuladasSet = new Set<string>();
  private readonly cidadesPopuladasSet = new Set<string>();
  private readonly cavernasPopuladasSet = new Set<string>();
  private readonly cidadesSeguras: Array<{ cidadeId: string; x: number; z: number; raio: number }> = [];
  private mortosNpcChavesPorVila = new Map<string, Set<string>>();
  private furiaVilaId: string | null = null;
  private vilaInvadidaPrincipal = false;
  private vilaInvadidaOutra = false;
  private vilasInvadidasSet = new Set<string>();
  private cacheTexturasIconeRecurso = new Map<string, THREE.CanvasTexture>();
  private readonly cacheMateriaisCorrompidos = new Map<THREE.Material, THREE.Material>();
  private texAuraCristal: THREE.CanvasTexture | null = null;
  private matAuraCristal: THREE.SpriteMaterial | null = null;
  private readonly casasNecromantePopuladas = new Set<string>();
  private readonly casasNecromanteHostis = new Set<string>();
  private readonly acampamentosBandidosPopulados = new Set<string>();
  private readonly vilarejosRuinasPopulados = new Set<string>();
  private readonly invocacoesPendentesNecromante: Array<{
    casaId: string;
    jogadorX: number;
    jogadorZ: number;
  }> = [];
  private sacrificio: {
    ativo: boolean;
    vilaId: string;
    fase: FaseSacrificio;
    centroVilaX: number;
    centroVilaZ: number;
    ritualX: number;
    ritualZ: number;
    ritualY: number;
    caminho: Array<{ x: number; z: number }>;
    bruxaUid: number | null;
    participantesUids: number[];
    timerMorteSeg: number;
    vitimaUid: number | null;
  } | null = null;
  private geoCaboTochaSac: THREE.CylinderGeometry | null = null;
  private lobisomemEventoVilaId: string | null = null;
  private lobisomemEventoMortes = 0;
  private matCaboTochaSac: THREE.MeshLambertMaterial | null = null;
  private geoChamaTochaSac: THREE.ConeGeometry | null = null;
  private matChamaTochaSac: THREE.MeshBasicMaterial | null = null;
  private ajudanteEsqueletoUid: number | null = null;
  private petEquipadoItemId: TipoItemId | null = null;
  private habDanoNoturnoMult = 1;
  private habDanoChefeMult = 1;
  private ehNoiteAtual = false;
  private domadorMult = 1;
  private indiceZonasPerigo: IndiceZonasPerigo | null = null;
  private offsetCenaX = 0;
  private offsetCenaZ = 0;
  private exibirBarrasVidaInimigos = false;
  private alcanceBarrasVida = 20;
  private readonly grupoBarrasVida = new THREE.Group();
  private grupoBarrasVidaAnexado = false;
  private geoBarraVida: THREE.PlaneGeometry | null = null;
  private matBarraBorda: THREE.MeshBasicMaterial | null = null;
  private matBarraFundo: THREE.MeshBasicMaterial | null = null;
  private matBarraVidaAlta: THREE.MeshBasicMaterial | null = null;
  private matBarraVidaMedia: THREE.MeshBasicMaterial | null = null;
  private matBarraVidaBaixa: THREE.MeshBasicMaterial | null = null;
  private readonly poolBarrasVida: Array<{
    grupo: THREE.Group;
    borda: THREE.Mesh;
    fundo: THREE.Mesh;
    preenchimento: THREE.Mesh;
  }> = [];

  definirOlhoCacador(ativo: boolean, alcance: number): void {
    this.exibirBarrasVidaInimigos = ativo;
    this.alcanceBarrasVida = Number.isFinite(alcance) && alcance > 0 ? alcance : 20;
    if (!ativo) {
      this.ocultarBarrasVida();
    } else {
      this.garantirRecursosBarrasVida();
    }
  }

  private garantirRecursosBarrasVida(): void {
    if (!this.grupoBarrasVidaAnexado) {
      this.grupoBarrasVida.visible = false;
      this.grupo.add(this.grupoBarrasVida);
      this.grupoBarrasVidaAnexado = true;
    }
    if (!this.geoBarraVida) {
      this.geoBarraVida = new THREE.PlaneGeometry(1, 1);
      this.matBarraBorda = new THREE.MeshBasicMaterial({
        color: 0x0b0e14,
        transparent: true,
        opacity: 0.86,
        depthTest: true,
        depthWrite: false,
        fog: false,
      });
      this.matBarraFundo = new THREE.MeshBasicMaterial({
        color: 0x1f2937,
        transparent: true,
        opacity: 0.9,
        depthTest: true,
        depthWrite: false,
        fog: false,
      });
      this.matBarraVidaAlta = new THREE.MeshBasicMaterial({
        color: 0x22c55e,
        transparent: true,
        opacity: 0.95,
        depthTest: true,
        depthWrite: false,
        fog: false,
      });
      this.matBarraVidaMedia = new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.95,
        depthTest: true,
        depthWrite: false,
        fog: false,
      });
      this.matBarraVidaBaixa = new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.95,
        depthTest: true,
        depthWrite: false,
        fog: false,
      });
    }
  }

  private obterSlotBarraVida(indice: number) {
    let slot = this.poolBarrasVida[indice];
    if (!slot) {
      this.garantirRecursosBarrasVida();
      const grupo = new THREE.Group();
      const borda = new THREE.Mesh(this.geoBarraVida!, this.matBarraBorda!);
      const fundo = new THREE.Mesh(this.geoBarraVida!, this.matBarraFundo!);
      const preenchimento = new THREE.Mesh(this.geoBarraVida!, this.matBarraVidaAlta!);
      borda.renderOrder = 20;
      fundo.renderOrder = 21;
      preenchimento.renderOrder = 22;
      borda.frustumCulled = false;
      fundo.frustumCulled = false;
      preenchimento.frustumCulled = false;
      fundo.position.z = 0.001;
      preenchimento.position.z = 0.002;
      grupo.add(borda, fundo, preenchimento);
      this.grupoBarrasVida.add(grupo);
      slot = { grupo, borda, fundo, preenchimento };
      this.poolBarrasVida.push(slot);
    }
    return slot;
  }

  private ocultarBarrasVida(): void {
    this.grupoBarrasVida.visible = false;
    for (let i = 0; i < this.poolBarrasVida.length; i++) {
      this.poolBarrasVida[i].grupo.visible = false;
    }
  }

  /** Atualiza as barras de vida 3D flutuantes sobre monstros próximos (Olho de Caçador) e NPCs escoltados (sempre visível). */
  atualizarBarrasVida(
    jogadorX: number,
    jogadorZ: number,
    cameraQuaternion?: THREE.Quaternion,
  ): void {
    const MAX_BARRAS = 32;
    const alcanceInimigos2 = this.alcanceBarrasVida * this.alcanceBarrasVida;
    const alcanceEscolta = Math.max(this.alcanceBarrasVida, 48);
    const alcanceEscolta2 = alcanceEscolta * alcanceEscolta;
    let usados = 0;

    for (let i = 0; i < this.entidades.length && usados < MAX_BARRAS; i++) {
      const e = this.entidades[i];
      if (e.vida <= 0 || e.morrendo || !e.inst.root.visible) {
        continue;
      }
      const ehEscoltaBarra = Boolean(e.ehNpcEscoltaMissao);
      if (!ehEscoltaBarra) {
        if (!this.exibirBarrasVidaInimigos) continue;
        if (
          e.ehAldeia ||
          e.ehAjudanteEsqueletoJogador ||
          e.ehEsqueletoAmigoNecromante
        ) {
          continue;
        }
        const ehNecroHostil = Boolean(e.ehNpcNecromante && e.necromanteHostil);
        if (!ehNecroHostil && e.def.comportamento !== 'hostil' && !e.corrompidoCristal) {
          continue;
        }
      }
      const dx = e.x - jogadorX;
      const dz = e.z - jogadorZ;
      const d2 = dx * dx + dz * dz;
      const limite2 = ehEscoltaBarra ? alcanceEscolta2 : alcanceInimigos2;
      if (d2 > limite2) continue;

      if (usados === 0) {
        this.garantirRecursosBarrasVida();
      }
      const vidaMax = Math.max(1, e.vidaMaxChefe ?? e.vidaMax ?? e.def.vida);
      const pct = Math.max(0, Math.min(1, e.vida / vidaMax));
      const dist = Math.sqrt(d2);
      const escalaDist = Math.max(0.85, Math.min(1.5, 0.8 + dist * 0.025));
      const larguraBase = Math.max(0.85, Math.min(1.65, 0.72 + e.raioCorpo * 0.65));
      const largura = larguraBase * escalaDist;
      const altura = 0.13 * escalaDist;
      const bordaEsp = 0.045 * escalaDist;
      const topoY = e.y + Math.max(1.25, e.alturaCorpo * this.obterEscalaEfetiva(e)) + 0.42;

      const slot = this.obterSlotBarraVida(usados++);
      slot.grupo.visible = true;
      slot.grupo.position.set(e.x, topoY, e.z);
      if (cameraQuaternion) {
        slot.grupo.quaternion.copy(cameraQuaternion);
      }
      slot.borda.scale.set(largura + bordaEsp, altura + bordaEsp, 1);
      slot.fundo.scale.set(largura, altura, 1);
      slot.preenchimento.scale.set(Math.max(0.001, largura * pct), altura, 1);
      slot.preenchimento.position.x = -largura * (1 - pct) * 0.5;
      slot.preenchimento.material =
        pct > 0.6
          ? this.matBarraVidaAlta!
          : pct > 0.3
            ? this.matBarraVidaMedia!
            : this.matBarraVidaBaixa!;
    }

    if (usados === 0) {
      if (this.grupoBarrasVida.visible) this.ocultarBarrasVida();
      return;
    }

    for (let i = usados; i < this.poolBarrasVida.length; i++) {
      this.poolBarrasVida[i].grupo.visible = false;
    }
    this.grupoBarrasVida.visible = true;
  }

  definirBonusCombateHabilidades(opcoes: {
    danoNoturnoMult?: number;
    danoChefeMult?: number;
    ehNoite?: boolean;
  }): void {
    if (opcoes.danoNoturnoMult !== undefined) {
      this.habDanoNoturnoMult =
        Number.isFinite(opcoes.danoNoturnoMult) && opcoes.danoNoturnoMult >= 1
          ? opcoes.danoNoturnoMult
          : 1;
    }
    if (opcoes.danoChefeMult !== undefined) {
      this.habDanoChefeMult =
        Number.isFinite(opcoes.danoChefeMult) && opcoes.danoChefeMult >= 1
          ? opcoes.danoChefeMult
          : 1;
    }
    if (opcoes.ehNoite !== undefined) {
      this.ehNoiteAtual = opcoes.ehNoite;
    }
  }

  definirDomadorMult(mult: number): void {
    this.domadorMult = Number.isFinite(mult) && mult >= 1 ? mult : 1;
  }

  definirZonasPerigo(
    indice: IndiceZonasPerigo | null,
    offsetCenaX = 0,
    offsetCenaZ = 0,
  ): void {
    this.indiceZonasPerigo = indice;
    this.offsetCenaX = offsetCenaX;
    this.offsetCenaZ = offsetCenaZ;
  }

  atualizarOffsetCenaZonas(offsetCenaX: number, offsetCenaZ: number): void {
    this.offsetCenaX = offsetCenaX;
    this.offsetCenaZ = offsetCenaZ;
  }

  private calcularDanoAtaque(
    e: EntidadeAtiva,
    danoBase = e.def.dano,
    forcarCorrompido = false,
  ): number {
    return calcularDanoEfetivoCriatura(danoBase, {
      multDanoZona: e.multDanoZona,
      multDanoChefe: e.multDanoChefe,
      corrompidoCristal: forcarCorrompido || Boolean(e.corrompidoCristal),
    });
  }

  private calcularDanoContraEntidade(danoBase: number, e: EntidadeAtiva): number {
    if (danoBase <= 0) return 0;
    const multChefe = ehMonstroForte(e.def.id) ? this.habDanoChefeMult : 1;
    const multNoturno =
      this.ehNoiteAtual || ehCriaturaNoturna(e.def.id) ? this.habDanoNoturnoMult : 1;
    return Math.max(1, Math.round(danoBase * multChefe * multNoturno));
  }
  private filaAldeia: Array<{
    tipo: TipoCriatura;
    x: number;
    z: number;
    raio: number;
    ang: number;
    papelVila?: PapelMoradorVila;
    casaVilaIdx?: number;
    vincularAoPapel?: PapelMoradorVila;
    ehNpcMissaoEvento?: boolean;
    ehNpcOutraVila?: boolean;
    npcChave?: string;
    turnoGuarda?: 'dia' | 'noite';
    vilaId?: string;
  }> = [];

  private obterCache(tipo: TipoCriatura): CacheMateriaisEspecie {
    let c = this.cachesPorEspecie.get(tipo);
    if (!c) {
      c = criarCacheMateriaisEspecie();
      this.cachesPorEspecie.set(tipo, c);
    }
    return c;
  }

  limpar(): void {
    for (const e of this.entidades) {
      this.removerTochaSacrificio(e);
      if (e.cordaMesh) {
        this.grupo.remove(e.cordaMesh);
        e.cordaMesh.geometry.dispose();
        (e.cordaMesh.material as THREE.Material).dispose();
      }
      if (e.marcadorRecursoSprite) {
        e.inst.root.remove(e.marcadorRecursoSprite);
        e.marcadorRecursoSprite.material.dispose();
        e.marcadorRecursoSprite = undefined;
      }
      if (e.auraCristalSprite) {
        e.inst.root.remove(e.auraCristalSprite);
        e.auraCristalSprite = undefined;
      }
      e.matsCorrompidos?.clear();
      this.grupo.remove(e.inst.root);
      descartarGeometriasCriatura(e.inst.root);
    }
    this.entidades.length = 0;
    this.filaAldeia.length = 0;
    this.aldeiaPopulada = false;
    this.outraVilaPopulada = false;
    this.vilasPopuladasSet.clear();
    this.cidadesPopuladasSet.clear();
    this.cavernasPopuladasSet.clear();
    this.casasNecromantePopuladas.clear();
    this.casasNecromanteHostis.clear();
    this.acampamentosBandidosPopulados.clear();
    this.vilarejosRuinasPopulados.clear();
    this.invocacoesPendentesNecromante.length = 0;
    this.ajudanteEsqueletoUid = null;
    this.petEquipadoItemId = null;
    this.cidadesSeguras.length = 0;
    this.mortosNpcChavesPorVila.clear();
    this.vilasInvadidasSet.clear();
    this.cooldownGlobalDano = 0;
    this.ocultarBarrasVida();
    this.acumuladorSpawn = 0;
    this.cooldownSpawnHostil = 18;
  }

  /** Registra uma cidade habitada como zona totalmente segura (nenhum monstro pode nascer ou permanecer nela). */
  registrarCidadeSegura(cidadeId: string, x: number, z: number, raio: number): void {
    const idx = this.cidadesSeguras.findIndex((c) => c.cidadeId === cidadeId);
    if (idx >= 0) {
      this.cidadesSeguras[idx] = { cidadeId, x, z, raio };
    } else {
      this.cidadesSeguras.push({ cidadeId, x, z, raio });
    }
    for (let i = this.entidades.length - 1; i >= 0; i--) {
      const e = this.entidades[i];
      if ((e.def.comportamento === 'hostil' || e.corrompidoCristal) && !e.ehAldeia && !e.ehEsqueletoCidade) {
        const dx = e.x - x;
        const dz = e.z - z;
        if (dx * dx + dz * dz <= raio * raio) {
          this.removerEntidade(i);
        }
      }
    }
  }

  private estaEmCidadeSegura(sx: number, sz: number): boolean {
    for (let i = 0; i < this.cidadesSeguras.length; i++) {
      const c = this.cidadesSeguras[i];
      const dx = sx - c.x;
      const dz = sz - c.z;
      if (dx * dx + dz * dz <= c.raio * c.raio) return true;
    }
    return false;
  }

  private obterDimensoesEspecie(
    tipo: TipoCriatura,
    inst: InstanciaCriaturaHex,
    def: DefinicaoCriatura,
  ): { altura: number; centroY: number } {
    const cached = this.dimensoesPorEspecie.get(tipo);
    if (cached) return cached;
    const fallbackAlt = def.id === 'pombo' || def.id === 'galinha' ? 0.65 : 1.5;
    const sx = inst.root.scale.x;
    const sy = inst.root.scale.y;
    const sz = inst.root.scale.z;
    const px = inst.root.position.x;
    const py = inst.root.position.y;
    const pz = inst.root.position.z;
    const rx = inst.root.rotation.x;
    const ry = inst.root.rotation.y;
    const rz = inst.root.rotation.z;
    inst.root.position.set(0, 0, 0);
    inst.root.rotation.set(0, 0, 0);
    inst.root.scale.set(1, 1, 1);
    inst.atualizar(0, 'idle');
    inst.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(inst.root);
    inst.root.position.set(px, py, pz);
    inst.root.rotation.set(rx, ry, rz);
    inst.root.scale.set(sx, sy, sz);
    let dims = { altura: fallbackAlt, centroY: fallbackAlt * 0.5 };
    if (!box.isEmpty() && Number.isFinite(box.min.y) && Number.isFinite(box.max.y)) {
      const h = box.max.y - box.min.y;
      if (h > 0.1) {
        dims = {
          altura: h,
          centroY: (box.min.y + box.max.y) * 0.5,
        };
      }
    }
    this.dimensoesPorEspecie.set(tipo, dims);
    return dims;
  }

  private criarEntidade(
    tipo: TipoCriatura,
    x: number,
    z: number,
    yBase: number,
    ehAldeia: boolean,
    usarSombras: boolean,
  ): EntidadeAtiva {
    const def = CATALOGO_CRIATURAS[tipo];
    const cache = this.obterCache(tipo);
    const inst = def.criarModelo(cache, usarSombras);
    compactarCriaturaHex(inst.root, cache, usarSombras);
    // Respeita guarda de peso de objetos 3D também nas criaturas (após compactação em SkinnedMesh)
    bloquearSeObjetoPesado(inst.root, `criatura_${def.id}`, {
      maxPecas: 12,
      maxTriangulos: 4000,
    });
    const dims = this.obterDimensoesEspecie(tipo, inst, def);
    inst.root.scale.setScalar(def.escala);
    const voandoInicial = Boolean(def.voa && (tipo === 'harpia' || Math.random() < 0.65));
    const alturaVoo = def.voa
      ? (def.alturaVooMin ?? 2.5) + Math.random() * ((def.alturaVooMax ?? 6.5) - (def.alturaVooMin ?? 2.5))
      : 0;
    const y = voandoInicial ? yBase + alturaVoo : yBase;
    const yaw = Math.random() * Math.PI * 2;
    inst.root.position.set(x, y, z);
    inst.root.rotation.y = yaw;
    this.grupo.add(inst.root);

    const ameacaZona: NivelAmeaca =
      def.comportamento === 'hostil'
        ? obterAmeacaNoPonto(
            this.indiceZonasPerigo,
            x - this.offsetCenaX,
            z - this.offsetCenaZ,
          )
        : 0;
    const { multVida: multVidaZona, multDano: multDanoZona } =
      obterMultiplicadoresAmeaca(ameacaZona);
    const vidaMaxInicial = calcularVidaMaximaCriatura(def.vida, { multVidaZona });

    const entidade: EntidadeAtiva = {
      uid: this.proximoUid++,
      def,
      inst,
      x,
      y,
      z,
      yaw,
      vida: vidaMaxInicial,
      vidaMax: vidaMaxInicial,
      multDanoZona,
      multVidaZona,
      ameacaZona,
      ehAldeia,
      faseAnim: Math.random() * 100,
      modoAnim: voandoInicial ? 'fly' : 'idle',
      alvoX: x,
      alvoZ: z,
      tempoDecisao: 0.4 + Math.random() * 3.0,
      cooldownAtaque: 0,
      tempoAtaqueAnim: 0,
      ataqueEmAndamento: false,
      ataqueDuracao: 0.68,
      ataqueProgresso: 0,
      ataqueJaAcertou: false,
      tempoVoo: 3 + Math.random() * 7,
      voando: voandoInicial,
      alturaVoo,
      anguloVoo: Math.random() * Math.PI * 2,
      raioVoo: 6 + Math.random() * 9,
      knockX: 0,
      knockZ: 0,
      danoFlash: 0,
      flashAtivo: false,
      matsOriginais: new Map(),
      tempoFuga: 0,
      fugaOrigemX: x,
      fugaOrigemZ: z,
      fugaCurvaAng: 0,
      fugaCurvaDir: Math.random() < 0.5 ? -1 : 1,
      fugaCurvaTimer: 0.7 + Math.random() * 0.8,
      fugaCurvaFreq: 2.2 + Math.random() * 1.6,
      origemX: x,
      origemZ: z,
      estadoHostil: 'patrulha',
      tempoSemAcertarGolpe: 0,
      cooldownReagressao: 0,
      tempoProvocado: 0,
      provocadoDeX: 0,
      provocadoDeZ: 0,
      cooldownCaca: 0,
      ySoloCache: yBase,
      yAguaCache: yBase,
      temAlturaAgua: false,
      emAgua: false,
      velY: 0,
      ultSoloX: x,
      ultSoloZ: z,
      ultSecoX: x,
      ultSecoZ: z,
      raioCorpo: calcularRaioCorpo(def),
      alturaCorpo: dims.altura,
      centroCorpoY: dims.centroY,
      dormindoNaCasa: false,
      hortaCelulaIdx: 0,
      tempoTrabalhoVila: 0,
      capinadorTravadoPor: 0,
      capinadorUltX: x,
      capinadorUltZ: z,
      capinadorTempoSemMato: 0,
      anguloPasseioVila: yaw,
      seguindoMestre: false,
      ultXSeguidor: x,
      ultZSeguidor: z,
      caminho: criarEstadoCaminhoAgente(),
      comLa: def.id === 'ovelha' ? true : undefined,
      horaTosquia: undefined,
      cavaloId: def.id === 'cavalo' ? `cav_${this.proximoUid - 1}` : undefined,
      diasAlimentadoMaca: def.id === 'cavalo' ? 0 : undefined,
      ultimoDiaAlimentadoMaca: def.id === 'cavalo' ? null : undefined,
      cavaloDomado: def.id === 'cavalo' ? false : undefined,
      cavaloSelado: def.id === 'cavalo' ? false : undefined,
      cooldownSomProximidade: 0.4 + Math.random() * 2.5,
      estavaNoRaioSom: false,
    };
    this.entidades.push(entidade);
    return entidade;
  }

  private removerEntidade(idx: number): void {
    const e = this.entidades[idx];
    for (let k = 0; k < this.entidades.length; k++) {
      const o = this.entidades[k];
      if (o.mestreUid === e.uid) {
        o.mestreUid = undefined;
        if (o.cordaMesh) {
          this.grupo.remove(o.cordaMesh);
          o.cordaMesh.geometry.dispose();
          (o.cordaMesh.material as THREE.Material).dispose();
          o.cordaMesh = undefined;
        }
      }
    }
    this.restaurarMaterialFlash(e);
    e.matsOriginais.clear();
    if (e.cordaMesh) {
      this.grupo.remove(e.cordaMesh);
      e.cordaMesh.geometry.dispose();
      (e.cordaMesh.material as THREE.Material).dispose();
    }
    if (e.marcadorRecursoSprite) {
      e.inst.root.remove(e.marcadorRecursoSprite);
      e.marcadorRecursoSprite.material.dispose();
      e.marcadorRecursoSprite = undefined;
    }
    if (e.tochaSacrificio) {
      e.inst.root.remove(e.tochaSacrificio);
      e.tochaSacrificio = undefined;
    }
    if (e.auraCristalSprite) {
      e.inst.root.remove(e.auraCristalSprite);
      e.auraCristalSprite = undefined;
    }
    e.matsCorrompidos?.clear();
    this.grupo.remove(e.inst.root);
    descartarGeometriasCriatura(e.inst.root);
    this.entidades.splice(idx, 1);
  }

  private obterEscalaEfetiva(e: EntidadeAtiva): number {
    return calcularEscalaCorrompida(e.def.escala, Boolean(e.corrompidoCristal)) * (e.multEscalaChefe ?? 1);
  }

  private obterMaterialCorrompido(matBase: THREE.Material): THREE.Material {
    const cached = this.cacheMateriaisCorrompidos.get(matBase);
    if (cached) return cached;
    const clone = matBase.clone();
    if ('color' in clone && (clone as THREE.MeshStandardMaterial).color instanceof THREE.Color) {
      const c = (clone as THREE.MeshStandardMaterial).color;
      c.lerp(new THREE.Color(0xff55dd), 0.72);
    }
    if ('emissive' in clone && (clone as THREE.MeshStandardMaterial).emissive instanceof THREE.Color) {
      (clone as THREE.MeshStandardMaterial).emissive.setHex(0xe81cff);
      (clone as THREE.MeshStandardMaterial).emissiveIntensity = 0.62;
    }
    this.cacheMateriaisCorrompidos.set(matBase, clone);
    return clone;
  }

  private obterMaterialAuraCristal(): THREE.SpriteMaterial | null {
    if (this.matAuraCristal) return this.matAuraCristal;
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) return null;
    const grad = ctx2d.createRadialGradient(32, 32, 4, 32, 32, 31);
    grad.addColorStop(0, 'rgba(255, 115, 240, 0.72)');
    grad.addColorStop(0.45, 'rgba(232, 28, 255, 0.42)');
    grad.addColorStop(0.8, 'rgba(168, 85, 247, 0.14)');
    grad.addColorStop(1, 'rgba(168, 85, 247, 0)');
    ctx2d.fillStyle = grad;
    ctx2d.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.texAuraCristal = tex;
    this.matAuraCristal = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.85,
    });
    return this.matAuraCristal;
  }

  private aplicarCorrupcaoCristal(e: EntidadeAtiva): void {
    if (e.corrompidoCristal) return;
    e.corrompidoCristal = true;
    e.tempoFuga = 0;
    e.estadoHostil = 'perseguindo';
    e.tempoSemAcertarGolpe = 0;
    e.cooldownReagressao = 0;

    // Dobra tamanho visual e hitbox
    e.inst.root.scale.setScalar(this.obterEscalaEfetiva(e));
    e.raioCorpo = calcularRaioCorpo(e.def) * MULTIPLICADOR_ESCALA_CORROMPIDO;

    // Aplica textura/material rosa brilhante preservando UVs originais
    const mapaCorromp = (e.matsCorrompidos ??= new Map());
    e.inst.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (!e.matsOriginais.has(obj)) {
          e.matsOriginais.set(obj, obj.material);
        }
        const orig = e.matsOriginais.get(obj)!;
        const novoMat = Array.isArray(orig)
          ? orig.map((m) => this.obterMaterialCorrompido(m))
          : this.obterMaterialCorrompido(orig);
        mapaCorromp.set(obj, novoMat);
        if (!e.flashAtivo) {
          obj.material = novoMat;
        }
      }
    });

    // Aura luminosa rosa ao redor do corpo
    const matAura = this.obterMaterialAuraCristal();
    if (matAura && !e.auraCristalSprite) {
      const sprite = new THREE.Sprite(matAura);
      const tamBase = Math.max(1.85, e.alturaCorpo * 1.45);
      sprite.position.set(0, Math.max(0.55, e.centroCorpoY), 0);
      sprite.scale.set(tamBase, tamBase, 1);
      sprite.renderOrder = 3;
      e.inst.root.add(sprite);
      e.auraCristalSprite = sprite;
    }
  }

  private aplicarMaterialFlash(e: EntidadeAtiva): void {
    if (e.flashAtivo) return;
    e.flashAtivo = true;
    e.inst.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (!e.matsOriginais.has(obj)) {
          e.matsOriginais.set(obj, obj.material);
        }
        obj.material = this.matFlashDano;
      }
    });
  }

  private restaurarMaterialFlash(e: EntidadeAtiva): void {
    if (!e.flashAtivo) return;
    e.flashAtivo = false;
    e.inst.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const alvoMat = e.corrompidoCristal
          ? (e.matsCorrompidos?.get(obj) ?? e.matsOriginais.get(obj))
          : e.matsOriginais.get(obj);
        if (alvoMat) {
          obj.material = alvoMat;
        }
      }
    });
  }

  /** Remove corrupção do Cristal Sombrio das criaturas dentro do raio (Poção Purificadora). */
  purificarCristaisEmRaio(x: number, z: number, raio: number): number {
    let total = 0;
    const r2 = raio * raio;
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (!e.corrompidoCristal || e.vida <= 0) continue;
      const dx = e.x - x;
      const dz = e.z - z;
      if (dx * dx + dz * dz > r2) continue;
      e.corrompidoCristal = false;
      e.inst.root.scale.setScalar(this.obterEscalaEfetiva(e));
      e.raioCorpo = calcularRaioCorpo(e.def);
      if (e.auraCristalSprite) {
        e.inst.root.remove(e.auraCristalSprite);
        e.auraCristalSprite = undefined;
      }
      e.inst.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const orig = e.matsOriginais.get(obj);
          if (orig && !e.flashAtivo) obj.material = orig;
        }
      });
      if (e.def.comportamento === 'passivo') {
        e.estadoHostil = 'patrulha';
      }
      total++;
    }
    return total;
  }

  /** Aplica dano e/ou efeitos mágicos (lentidão, enraizamento, queimadura, veneno) em área radial. */
  aplicarEfeitoMagicoEmRaio(
    x: number,
    z: number,
    raio: number,
    dano: number,
    opcoes?: {
      lentoSeg?: number;
      presoSeg?: number;
      queimaSeg?: number;
      venenoSeg?: number;
    },
  ): ResultadoAtaque[] {
    const resultados: ResultadoAtaque[] = [];
    const r2 = raio * raio;
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (e.vida <= 0) continue;
      const ehAlvoSacrificio =
        Boolean(e.ehBruxaSacrificio) ||
        Boolean(e.emSacrificio && this.sacrificio?.fase === 'combate');
      if (
        !e.ehNpcNecromante &&
        !e.ehEsqueletoAmigoNecromante &&
        !ehAlvoSacrificio &&
        (e.def.comportamento === 'aldeao' ||
          e.def.comportamento === 'guarda' ||
          e.ehAjudanteEsqueletoJogador ||
          ehCavaloProtegido(e))
      ) {
        continue;
      }
      const dx = e.x - x;
      const dz = e.z - z;
      if (dx * dx + dz * dz > r2) continue;

      if (opcoes?.lentoSeg) {
        e.tempoLento = Math.max(e.tempoLento ?? 0, opcoes.lentoSeg);
      }
      if (opcoes?.presoSeg) {
        e.tempoPreso = Math.max(e.tempoPreso ?? 0, opcoes.presoSeg);
      }
      if (opcoes?.queimaSeg) {
        e.tempoQueima = Math.max(e.tempoQueima ?? 0, opcoes.queimaSeg);
      }
      if (opcoes?.venenoSeg) {
        e.tempoVeneno = Math.max(e.tempoVeneno ?? 0, opcoes.venenoSeg);
      }

      const danoFinal = dano > 0 ? this.calcularDanoContraEntidade(dano, e) : 0;
      let morreu = false;
      if (danoFinal > 0) {
        e.vida -= danoFinal;
        e.danoFlash = 0.22;
        this.aplicarMaterialFlash(e);
        if (e.ehBruxaSacrificio) {
          this.provocarSacrificio(x, z);
        }
        if (e.vida <= 0) {
          e.mortoPeloJogador = true;
          morreu = true;
        } else if (e.def.comportamento === 'hostil' || e.corrompidoCristal) {
          this.provocarPerseguicao(e, x, z, true);
        }
        const dist = Math.hypot(dx, dz) || 1;
        e.knockX = (dx / dist) * 5.8;
        e.knockZ = (dz / dist) * 5.8;
        if (e.vida > 0) {
          this.interromperAtaqueAoAcertar(e);
        }
      }
      const distImp = Math.hypot(dx, dz) || 1;
      const escImp = this.obterEscalaEfetiva(e);
      const offImp = Math.min(e.raioCorpo * 0.65, distImp * 0.4);
      resultados.push({
        uid: e.uid,
        tipo: e.def.id,
        nome: e.def.nome,
        dano: danoFinal,
        morreu,
        x: e.x,
        y: e.y + e.alturaCorpo * 0.5,
        z: e.z,
        impactoX: e.x - (dx / distImp) * offImp,
        impactoY: e.y + Math.max(0.4, e.alturaCorpo * escImp * 0.68),
        impactoZ: e.z - (dz / distImp) * offImp,
        missaoId: e.missaoId,
      });
    }
    return resultados;
  }

  /** Lista resumida dos monstros hostis (ou corrompidos por Cristal Sombrio) para combate/trilha. */
  listarHostisParaCombate(): Array<{ x: number; y: number; z: number; vivo: boolean; hostil: boolean; perseguindo: boolean }> {
    const lista: Array<{ x: number; y: number; z: number; vivo: boolean; hostil: boolean; perseguindo: boolean }> = [];
    for (const e of this.entidades) {
      const ehNecroHostil = Boolean(e.ehNpcNecromante && e.necromanteHostil);
      const ehSacHostil =
        Boolean(this.sacrificio?.fase === 'combate' && (e.ehBruxaSacrificio || e.emSacrificio));
      if (!ehSacHostil && (!ehNecroHostil && e.def.comportamento !== 'hostil' && !e.corrompidoCristal || e.ehAldeia)) continue;
      if (e.ehBruxaSacrificio && this.sacrificio?.fase !== 'combate') continue;
      lista.push({
        x: e.x,
        y: e.y,
        z: e.z,
        vivo: e.vida > 0,
        hostil: true,
        perseguindo: ehSacHostil || e.estadoHostil === 'perseguindo' || Boolean(e.corrompidoCristal),
      });
    }
    return lista;
  }

  /** Lista monstros hostis vivos próximos do jogador para o radar no minimapa e mapa. */
  listarMonstrosProximos(
    x: number,
    z: number,
    raio: number,
    offsetX = 0,
    offsetZ = 0,
  ): Array<{ mundoX: number; mundoZ: number }> {
    const r2 = raio * raio;
    const cenaX = x + offsetX;
    const cenaZ = z + offsetZ;
    const out: Array<{ mundoX: number; mundoZ: number }> = [];
    for (const e of this.entidades) {
      if (
        e.vida <= 0 ||
        e.morrendo ||
        e.ehAldeia ||
        e.ehEsqueletoAmigoNecromante ||
        e.ehAjudanteEsqueletoJogador
      ) {
        continue;
      }
      const ehNecroHostil = Boolean(e.ehNpcNecromante && e.necromanteHostil);
      if (!ehNecroHostil && e.def.comportamento !== 'hostil' && !e.corrompidoCristal) continue;
      const dx = e.x - cenaX;
      const dz = e.z - cenaZ;
      if (dx * dx + dz * dz <= r2) {
        out.push({ mundoX: e.x - offsetX, mundoZ: e.z - offsetZ });
      }
    }
    return out;
  }

  /** Resume a distância do monstro hostil vivo mais próximo e se algum está perseguindo o jogador. */
  obterResumoAmeacaHostil(
    jogadorX: number,
    jogadorZ: number,
  ): { distMaisProximo: number; temMonstroPerseguindo: boolean } {
    let distMaisProximo = Infinity;
    let temMonstroPerseguindo = false;
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (e.def.comportamento !== 'hostil' || e.ehAldeia || e.vida <= 0) continue;
      const d = Math.hypot(e.x - jogadorX, e.z - jogadorZ);
      if (d < distMaisProximo) distMaisProximo = d;
      if (e.estadoHostil === 'perseguindo' || e.tempoProvocado > 0) {
        temMonstroPerseguindo = true;
      }
    }
    return { distMaisProximo, temMonstroPerseguindo };
  }

  /** Retorna a posição 3D (com uid) do inimigo hostil visível mais próximo em combate, ou null se não houver combate visível. */
  obterInimigoEmCombate(
    jogadorX: number,
    jogadorZ: number,
    raio = 10,
    raioPerseguindo = 18,
    estaVisivel?: (x: number, yBase: number, z: number, alturaTotal: number, raioCorpo: number) => boolean,
  ): { uid: number; x: number; y: number; z: number } | null {
    let melhor: { uid: number; x: number; y: number; z: number } | null = null;
    let melhorDist = Infinity;
    for (const e of this.entidades) {
      if (e.def.comportamento !== 'hostil' || e.ehAldeia || e.vida <= 0) continue;
      const d = Math.hypot(e.x - jogadorX, e.z - jogadorZ);
      const emCombate =
        d <= raio ||
        (e.estadoHostil === 'perseguindo' && d <= raioPerseguindo) ||
        (e.tempoProvocado > 0 && d <= raioPerseguindo);
      if (!emCombate) continue;
      if (estaVisivel && !estaVisivel(e.x, e.y, e.z, e.alturaCorpo * this.obterEscalaEfetiva(e), e.raioCorpo)) {
        continue;
      }
      if (d < melhorDist) {
        melhorDist = d;
        melhor = { uid: e.uid, x: e.x, y: e.y + e.alturaCorpo * e.def.escala * 0.55, z: e.z };
      }
    }
    return melhor;
  }

  /** Retorna a posição atualizada de um inimigo em combate pelo seu uid para manter o look-at durante a esquiva. */
  obterPosicaoInimigoPorUid(uid: number): { uid: number; x: number; y: number; z: number } | null {
    for (const e of this.entidades) {
      if (e.uid === uid && e.vida > 0) {
        return { uid: e.uid, x: e.x, y: e.y + e.alturaCorpo * e.def.escala * 0.55, z: e.z };
      }
    }
    return null;
  }

  /** Verifica sem efeitos colaterais se algum golpe alcançará o corpo de alguma criatura. */
  temCriaturaAlcancavelNoGolpe(
    origem: THREE.Vector3,
    direcao: THREE.Vector3,
    alcance: number,
    raioGolpe = 0.28,
  ): boolean {
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (e.vida <= 0) continue;
      const ehAlvoSacrificio =
        Boolean(e.ehBruxaSacrificio) ||
        Boolean(e.emSacrificio && this.sacrificio?.fase === 'combate');
      if (
        !e.ehNpcNecromante &&
        !e.ehEsqueletoAmigoNecromante &&
        !ehAlvoSacrificio &&
        (e.ehAldeia ||
          e.def.comportamento === 'aldeao' ||
          e.def.comportamento === 'guarda' ||
          e.ehAjudanteEsqueletoJogador)
      ) {
        continue;
      }
      const teste = testarContatoCorpoGolpe(origem, direcao, alcance, raioGolpe, {
        x: e.x,
        y: e.y,
        z: e.z,
        raio: e.raioCorpo,
        altura: e.alturaCorpo * this.obterEscalaEfetiva(e),
      });
      if (teste.acertou) return true;
    }
    return false;
  }

  /** Cancela qualquer ataque em andamento e impede o inimigo de atacar por 0,5s ao levar golpe. */
  private interromperAtaqueAoAcertar(e: EntidadeAtiva): void {
    e.ataqueEmAndamento = false;
    e.ataqueProgresso = 0;
    e.ataqueJaAcertou = false;
    e.tempoAtaqueAnim = 0;
    e.arremessoTrollEmAndamento = false;
    e.arremessoTrollProgresso = 0;
    e.arremessoTrollJaArrancou = false;
    e.arremessoTrollJaLancou = false;
    e.cooldownAtaque = Math.max(e.cooldownAtaque, 0.5);
  }

  /**
   * Aplica dano corpo a corpo às criaturas hostis ou passivas somente quando o golpe
   * realmente toca no corpo da criatura. Aldeões e guardas nunca são atingidos pelo jogador.
   */
  atingirCriaturasNaArea(
    origem: THREE.Vector3,
    direcao: THREE.Vector3,
    alcance: number,
    _anguloCone: number,
    dano: number,
    forcaEmpurrao: number,
    raioGolpe = 0.30,
  ): ResultadoAtaque[] {
    const resultados: ResultadoAtaque[] = [];
    const dirLenXZ = Math.hypot(direcao.x, direcao.z);
    const dirEmpX = dirLenXZ > 1e-4 ? direcao.x / dirLenXZ : 0;
    const dirEmpZ = dirLenXZ > 1e-4 ? direcao.z / dirLenXZ : 0;

    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (e.vida <= 0) continue;
      const ehAlvoSacrificio =
        Boolean(e.ehBruxaSacrificio) ||
        Boolean(e.emSacrificio && this.sacrificio?.fase === 'combate');
      if (
        !e.ehNpcNecromante &&
        !e.ehEsqueletoAmigoNecromante &&
        !ehAlvoSacrificio &&
        (e.def.comportamento === 'aldeao' ||
          e.def.comportamento === 'guarda' ||
          e.ehAjudanteEsqueletoJogador ||
          ehCavaloProtegido(e))
      ) {
        continue;
      }

      const teste = testarContatoCorpoGolpe(origem, direcao, alcance, raioGolpe, {
        x: e.x,
        y: e.y,
        z: e.z,
        raio: e.raioCorpo,
        altura: e.alturaCorpo * this.obterEscalaEfetiva(e),
      });
      if (!teste.acertou) continue;

      const danoFinal = this.calcularDanoContraEntidade(dano, e);
      const acertouNecroOuAmigo = Boolean(e.ehNpcNecromante || e.ehEsqueletoAmigoNecromante);
      if (e.ehEsqueletoAmigoNecromante) {
        // Antes de sofrer dano real, sai da vida simbólica (9999) para a vida normal de esqueleto
        e.vida = Math.min(e.vida, e.vidaMax);
      }
      e.vida -= danoFinal;
      if (e.vida <= 0) e.mortoPeloJogador = true;
      e.danoFlash = 0.22;
      this.aplicarMaterialFlash(e);

      // Empurra na direção do golpe (fallback radial se golpe vertical)
      let kx = dirEmpX;
      let kz = dirEmpZ;
      if (Math.hypot(kx, kz) < 1e-3) {
        const rx = e.x - origem.x;
        const rz = e.z - origem.z;
        const rn = Math.hypot(rx, rz) || 1;
        kx = rx / rn;
        kz = rz / rn;
      }
      e.knockX = kx * forcaEmpurrao;
      e.knockZ = kz * forcaEmpurrao;
      if (e.vida > 0) {
        this.interromperAtaqueAoAcertar(e);
      }

      if (acertouNecroOuAmigo) {
        this.provocarCasaNecromante(e.casaNecromanteId ?? 'necromante_0', origem.x, origem.z);
      } else if (e.ehBruxaSacrificio) {
        this.provocarSacrificio(origem.x, origem.z);
      } else if (e.corrompidoCristal && e.vida > 0) {
        this.provocarPerseguicao(e, origem.x, origem.z, true);
      } else if (e.def.comportamento === 'passivo') {
        this.assustarEntidade(e, origem.x, origem.z, 4.5 + Math.random() * 2.5);
      } else if (e.def.comportamento === 'hostil' && e.vida > 0) {
        this.provocarPerseguicao(e, origem.x, origem.z, true);
      }
      const reacaoFazendeiro = this.reagirAgressaoVacaFazendeiro(e);

      const escGolpe = this.obterEscalaEfetiva(e);
      const pontoImpacto = calcularPontoColisaoAtaque({
        origem,
        direcao,
        alcance,
        t: teste.t,
        alvoX: e.x,
        alvoY: e.y,
        alvoZ: e.z,
        alvoAltura: e.alturaCorpo * escGolpe,
      });

      resultados.push({
        uid: e.uid,
        tipo: e.def.id,
        nome: e.def.nome,
        dano: danoFinal,
        morreu: e.vida <= 0,
        x: e.x,
        y: e.y,
        z: e.z,
        impactoX: pontoImpacto.x,
        impactoY: pontoImpacto.y,
        impactoZ: pontoImpacto.z,
        ehCriaturaMissao: e.ehCriaturaMissao,
        missaoId: e.missaoId,
        reacaoFazendeiro,
      });
    }

    return resultados;
  }

  /**
   * Testa impacto de um projétil (ex.: flecha) contra criaturas hostis ou passivas
   * ao longo do segmento [posAnterior, posAtual]. Aldeões e guardas são ignorados.
   */
  atingirCriaturaPorProjetil(
    posAnterior: THREE.Vector3,
    posAtual: THREE.Vector3,
    raio: number,
    dano: number,
    ignorarUids?: readonly number[],
  ): ResultadoAtaque | null {
    let melhor: EntidadeAtiva | null = null;
    let melhorT = Infinity;

    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (e.vida <= 0) continue;
      if (ignorarUids && ignorarUids.includes(e.uid)) continue;
      const ehAlvoSacrificio =
        Boolean(e.ehBruxaSacrificio) ||
        Boolean(e.emSacrificio && this.sacrificio?.fase === 'combate');
      if (
        !e.ehNpcNecromante &&
        !e.ehEsqueletoAmigoNecromante &&
        !ehAlvoSacrificio &&
        (e.def.comportamento === 'aldeao' ||
          e.def.comportamento === 'guarda' ||
          e.ehAjudanteEsqueletoJogador ||
          ehCavaloProtegido(e))
      ) {
        continue;
      }

      const t = intersecarSegmentoCilindroVertical(posAnterior, posAtual, raio, {
        x: e.x,
        y: e.y,
        z: e.z,
        raio: e.raioCorpo,
        altura: e.alturaCorpo * this.obterEscalaEfetiva(e),
      });
      if (t !== null && t < melhorT) {
        melhorT = t;
        melhor = e;
      }
    }

    if (!melhor) return null;

    const danoFinal = this.calcularDanoContraEntidade(dano, melhor);
    const acertouNecroOuAmigo = Boolean(melhor.ehNpcNecromante || melhor.ehEsqueletoAmigoNecromante);
    if (melhor.ehEsqueletoAmigoNecromante) {
      melhor.vida = Math.min(melhor.vida, melhor.vidaMax);
    }
    melhor.vida -= danoFinal;
    if (melhor.vida <= 0) melhor.mortoPeloJogador = true;
    melhor.danoFlash = 0.22;
    this.aplicarMaterialFlash(melhor);

    const vx = posAtual.x - posAnterior.x;
    const vz = posAtual.z - posAnterior.z;
    const vn = Math.hypot(vx, vz) || 1;
    melhor.knockX = (vx / vn) * 6.0;
    melhor.knockZ = (vz / vn) * 6.0;
    if (melhor.vida > 0) {
      this.interromperAtaqueAoAcertar(melhor);
    }

    if (acertouNecroOuAmigo) {
      this.provocarCasaNecromante(melhor.casaNecromanteId ?? 'necromante_0', posAnterior.x, posAnterior.z);
    } else if (melhor.ehBruxaSacrificio) {
      this.provocarSacrificio(posAnterior.x, posAnterior.z);
    } else if (melhor.corrompidoCristal && melhor.vida > 0) {
      this.provocarPerseguicao(melhor, melhor.x - vx, melhor.z - vz, true);
    } else if (melhor.def.comportamento === 'passivo') {
      this.assustarEntidade(melhor, posAnterior.x, posAnterior.z, 4.5 + Math.random() * 2.5);
    } else if (melhor.def.comportamento === 'hostil' && melhor.vida > 0) {
      // Flechada de longe: provoca a perseguição mesmo fora do raio normal de detecção
      this.provocarPerseguicao(melhor, melhor.x - vx, melhor.z - vz, true);
    }
    const reacaoFazendeiro = this.reagirAgressaoVacaFazendeiro(melhor);

    const escProj = this.obterEscalaEfetiva(melhor);
    const altProj = Math.max(0.45, melhor.alturaCorpo * escProj);
    const impX = posAnterior.x + (posAtual.x - posAnterior.x) * melhorT;
    const impY = Math.max(
      melhor.y + 0.15,
      Math.min(melhor.y + altProj + 0.15, posAnterior.y + (posAtual.y - posAnterior.y) * melhorT),
    );
    const impZ = posAnterior.z + (posAtual.z - posAnterior.z) * melhorT;

    return {
      uid: melhor.uid,
      tipo: melhor.def.id,
      nome: melhor.def.nome,
      dano: danoFinal,
      morreu: melhor.vida <= 0,
      x: melhor.x,
      y: melhor.y,
      z: melhor.z,
      impactoX: impX,
      impactoY: impY,
      impactoZ: impZ,
      ehCriaturaMissao: melhor.ehCriaturaMissao,
      missaoId: melhor.missaoId,
      reacaoFazendeiro,
    };
  }

  /**
   * Força uma criatura hostil a perseguir o jogador depois de levar dano dele,
   * mesmo que o ataque tenha vindo de longe (flecha) fora do raio de detecção.
   */
  private provocarPerseguicao(e: EntidadeAtiva, jogadorX: number, jogadorZ: number, alertarMatilha: boolean): void {
    e.estadoHostil = 'perseguindo';
    e.tempoSemAcertarGolpe = 0;
    e.tempoProvocado = TEMPO_PROVOCADO_SEG;
    e.cooldownReagressao = 0;
    e.provocadoDeX = jogadorX;
    e.provocadoDeZ = jogadorZ;
    if (alertarMatilha && CRIATURAS_DE_MATILHA.has(e.def.id)) {
      for (const o of this.entidades) {
        if (o === e || o.vida <= 0 || o.def.id !== e.def.id) continue;
        if (Math.hypot(o.x - e.x, o.z - e.z) <= RAIO_ALERTA_MATILHA) {
          this.provocarPerseguicao(o, jogadorX, jogadorZ, false);
        }
      }
    }
  }

  private contarPorTipo(tipo: TipoCriatura): number {
    let n = 0;
    for (const e of this.entidades) {
      if (e.def.id === tipo) n++;
    }
    return n;
  }

  popularAldeia(
    vila: VilaHexagonal,
    _amostrarMundo: (sx: number, sz: number) => InfoAmostraMundoCriatura | null,
    _usarSombras: boolean,
  ): void {
    if (!vila.ativa || this.aldeiaPopulada) return;
    this.aldeiaPopulada = true;

    const moradores = criarMoradoresVilaNivel1();
    this.filaAldeia.length = 0;

    for (const m of moradores) {
      const casa = vila.casas[m.casaIdx];
      const ang = (m.indice / moradores.length) * Math.PI * 2 + 0.2;
      let x = casa ? casa.portaX : vila.centroX + Math.cos(ang) * 5.0;
      let z = casa ? casa.portaZ : vila.centroZ + Math.sin(ang) * 5.0;
      let raio = 5.0;

      if (m.papel === 'vendedor' && casa) {
        x = casa.interiorX;
        z = casa.interiorZ;
        raio = 0;
      } else if (m.papel === 'guarda') {
        x = vila.centroX + 14.4;
        z = vila.centroZ;
        raio = 14.4;
      } else if (m.papel === 'agricultor' && vila.celulasHorta.length > 0) {
        const cel = vila.celulasHorta[m.indice % vila.celulasHorta.length];
        x = cel.x;
        z = cel.z;
        raio = 3.0;
      } else if (m.papel === 'condutor_animal') {
        x = vila.centroX + Math.cos(ang) * 11.0;
        z = vila.centroZ + Math.sin(ang) * 11.0;
        raio = 11.0;
      }

      const ehNpcMissaoEvento = m.papel === 'morador' && m.indice === 8;
      if (ehNpcMissaoEvento && casa) {
        // Fica parado perto da sua casa o dia todo com o ponto de exclamação amarelo piscando
        const angLado = casa.yaw + Math.PI * 0.35;
        x = casa.portaX + Math.sin(angLado) * 1.15;
        z = casa.portaZ + Math.cos(angLado) * 1.15;
        raio = 0;
      }

      const npcChave = `principal:morador:${m.indice}`;
      const mortosPrincipal = this.mortosNpcChavesPorVila.get('principal');
      if (mortosPrincipal?.has(npcChave)) {
        continue;
      }

      this.filaAldeia.push({
        tipo: m.modelo,
        x,
        z,
        raio,
        ang,
        papelVila: m.papel,
        casaVilaIdx: m.casaIdx,
        ehNpcMissaoEvento,
        npcChave,
        turnoGuarda: m.papel === 'guarda' ? 'noite' : undefined,
        vilaId: 'principal',
      });

      // Animais acompanhantes (vaca na corda para o condutor; 3 galinhas para a cuidadora)
      if (m.animalCompanheiro && m.qtdCompanheiros) {
        for (let k = 0; k < m.qtdCompanheiros; k++) {
          const aOff = ang - 0.18 - k * 0.22;
          const distOff = m.animalCompanheiro === 'galinha' ? 1.4 + k * 0.6 : 2.1;
          this.filaAldeia.push({
            tipo: m.animalCompanheiro,
            x: x - Math.cos(aOff) * distOff,
            z: z - Math.sin(aOff) * distOff,
            raio,
            ang: aOff,
            vincularAoPapel: m.papel,
          });
        }
      }
    }
  }

  private assustarEntidade(
    e: EntidadeAtiva,
    origemX: number,
    origemZ: number,
    duracao: number,
  ): void {
    const duracaoEfetiva =
      e.def.comportamento === 'passivo' && this.domadorMult > 1
        ? duracao / this.domadorMult
        : duracao;
    const inicioFuga = e.tempoFuga <= 0.1;
    e.tempoFuga = Math.max(e.tempoFuga, duracaoEfetiva);
    e.fugaOrigemX = origemX;
    e.fugaOrigemZ = origemZ;
    if (inicioFuga && (e.def.id === 'coelho' || e.def.id === 'raposa')) {
      e.fugaCurvaDir = Math.random() < 0.5 ? -1 : 1;
      e.fugaCurvaTimer = 0.65 + Math.random() * 0.75;
      e.fugaCurvaFreq = 2.2 + Math.random() * 1.6;
    }
    if (e.def.voa) {
      e.voando = true;
      e.tempoVoo = Math.max(e.tempoVoo, duracao + 2.0);
    }
  }

  private acionarFugaAldeao(alvo: EntidadeAtiva, duracao = 8.0): void {
    if (
      alvo.def.comportamento !== 'aldeao' ||
      alvo.ehNpcNecromante ||
      alvo.ehMercadorAmaldicoado ||
      alvo.ehForasteiroLobisomem ||
      alvo.papelVila === 'vendedor' ||
      alvo.ehVendedorCidade
    ) {
      return;
    }
    const inicioFuga = alvo.tempoFuga <= 0.25;
    alvo.tempoFuga = Math.max(alvo.tempoFuga, duracao);
    alvo.tempoTrabalhoVila = 0;
    if (inicioFuga) {
      const ponto = sortearPontoFugaAleatorio(alvo.x, alvo.z, 14);
      alvo.fugaOrigemX = ponto.origemX;
      alvo.fugaOrigemZ = ponto.origemZ;
    }
    if (alvo.ehNpcAjudante) {
      alvo.tempoFugaVila = Math.max(alvo.tempoFugaVila ?? 0, 12.0);
    }
  }

  private executarFugaAldeao(
    e: EntidadeAtiva,
    ctx: ContextoAtualizacaoCriaturas,
    dt: number,
  ): boolean {
    if (
      e.tempoFuga <= 0 ||
      e.dormindoNaCasa ||
      e.ehNpcNecromante ||
      e.papelVila === 'vendedor' ||
      e.ehVendedorCidade
    ) {
      return false;
    }
    if (e.paAnexada) {
      e.paAnexada.visible = false;
    }
    // Mantém o ponto virtual atrás da direção atual conforme o aldeão corre
    const dx = e.x - e.fugaOrigemX;
    const dz = e.z - e.fugaOrigemZ;
    const d = Math.hypot(dx, dz);
    if (d < 4 || d > 28) {
      if (d > 0.05) {
        e.fugaOrigemX = e.x - (dx / d) * 14;
        e.fugaOrigemZ = e.z - (dz / d) * 14;
      } else {
        const ponto = sortearPontoFugaAleatorio(e.x, e.z, 14);
        e.fugaOrigemX = ponto.origemX;
        e.fugaOrigemZ = ponto.origemZ;
      }
    }
    const velFuga = Math.max(2.8, e.def.velocidadePerseguicao * 1.75);
    let moveu = this.moverEmFuga(e, e.fugaOrigemX, e.fugaOrigemZ, velFuga, dt, ctx);
    if (!moveu) {
      const novoPonto = sortearPontoFugaAleatorio(e.x, e.z, 14);
      e.fugaOrigemX = novoPonto.origemX;
      e.fugaOrigemZ = novoPonto.origemZ;
      moveu = this.moverEmFuga(e, e.fugaOrigemX, e.fugaOrigemZ, velFuga, dt, ctx);
    }
    e.modoAnim = moveu ? 'run' : 'idle';
    return true;
  }

  /** Parâmetros do spawner de hostis conforme as horas decorridas no mundo (Dia 1 x Dia 2+). */
  private parametrosEncontro: ParametrosEncontroInimigos = obterParametrosEncontroInimigos(0);

  private estaLongeDeOutrosHostis(sx: number, sz: number): boolean {
    const distMin = this.parametrosEncontro.distMinEntreHostis;
    const distMinSq = distMin * distMin;
    for (let i = 0; i < this.entidades.length; i++) {
      const o = this.entidades[i];
      if (o.def.comportamento !== 'hostil') continue;
      const dx = o.x - sx;
      const dz = o.z - sz;
      if (dx * dx + dz * dz < distMinSq) return false;
    }
    return true;
  }

  private impedirMonstroNaMuretaVila(
    e: EntidadeAtiva,
    x: number,
    z: number,
    ctx: ContextoAtualizacaoCriaturas,
  ): { bloqueado: boolean; x: number; z: number } {
    if (e.def.comportamento !== 'hostil' || e.ehAldeia || e.ehCacadorAmaldicoado || e.ehLobisomemEvento) {
      return { bloqueado: false, x, z };
    }
    const margem = e.raioCorpo + 0.55;
    if (ctx.vila.ativa && ctx.vila.temMuretaNivel8 && ctx.vila.raioMureta > 0) {
      const res = impedirEntradaMonstroMureta(
        x,
        z,
        {
          centroX: ctx.vila.centroX,
          centroZ: ctx.vila.centroZ,
          raio: ctx.vila.raioMureta,
          angPortao: ctx.vila.angPortaoMureta,
        },
        margem,
      );
      if (res.bloqueado) return res;
    }
    if (ctx.outraVila?.ativa && ctx.outraVila.temMuretaNivel8 && ctx.outraVila.raioMureta > 0) {
      const res = impedirEntradaMonstroMureta(
        x,
        z,
        {
          centroX: ctx.outraVila.centroX,
          centroZ: ctx.outraVila.centroZ,
          raio: ctx.outraVila.raioMureta,
          angPortao: ctx.outraVila.angPortaoMureta,
        },
        margem,
      );
      if (res.bloqueado) return res;
    }
    if (ctx.vilasExtras) {
      for (const ve of ctx.vilasExtras) {
        if (!ve.vila.ativa || !ve.vila.temMuretaNivel8 || ve.vila.raioMureta <= 0) continue;
        const res = impedirEntradaMonstroMureta(
          x,
          z,
          {
            centroX: ve.vila.centroX,
            centroZ: ve.vila.centroZ,
            raio: ve.vila.raioMureta,
            angPortao: ve.vila.angPortaoMureta,
          },
          margem,
        );
        if (res.bloqueado) return res;
      }
    }
    return { bloqueado: false, x, z };
  }

  private estaEmZonaSegura(ctx: ContextoAtualizacaoCriaturas, sx: number, sz: number): boolean {
    const dvX = sx - ctx.vila.centroX;
    const dvZ = sz - ctx.vila.centroZ;
    const raioSeguroPrincipal =
      ctx.vila.ativa && ctx.vila.temMuretaNivel8 && ctx.vila.raioMureta > 0
        ? ctx.vila.raioMureta + 3.0
        : RAIO_SEGURO_VILA;
    if (ctx.vila.ativa && dvX * dvX + dvZ * dvZ < raioSeguroPrincipal * raioSeguroPrincipal) {
      return true;
    }
    if (ctx.vilasExtras) {
      for (const ve of ctx.vilasExtras) {
        if (!ve.vila.ativa) continue;
        const r =
          ve.vila.temMuretaNivel8 && ve.vila.raioMureta > 0
            ? ve.vila.raioMureta + 3.0
            : RAIO_SEGURO_VILA;
        const ex = sx - ve.vila.centroX;
        const ez = sz - ve.vila.centroZ;
        if (ex * ex + ez * ez < r * r) return true;
      }
    }
    const ac = ctx.acampamento;
    if (
      ac?.ativo &&
      (sx - ac.centroX) * (sx - ac.centroX) + (sz - ac.centroZ) * (sz - ac.centroZ) <
        RAIO_SEGURO_ACAMPAMENTO * RAIO_SEGURO_ACAMPAMENTO
    ) {
      return true;
    }
    if (this.estaEmCidadeSegura(sx, sz)) {
      return true;
    }
    return false;
  }

  prePopularArredores(ctx: ContextoAtualizacaoCriaturas): void {
    const qtdPassivos = ctx.isSoftwareGl ? 2 : 3;
    for (let i = 0; i < qtdPassivos; i++) {
      this.tentarSpawnAleatorio(ctx, 25, 60, false, 'passivo');
    }
    // Pré-popula 1–2 hostis distantes para ocuparem territórios antes da chegada do jogador
    const qtdHostis = ctx.isSoftwareGl ? 1 : 2;
    for (let i = 0; i < qtdHostis; i++) {
      this.tentarSpawnAleatorio(ctx, 60, 95, true, 'hostil');
    }
  }

  private tentarSpawnHostilDistante(
    ctx: ContextoAtualizacaoCriaturas,
    ehNoite: boolean,
    rMin: number,
    rMax: number,
    atualizarCooldown: boolean,
  ): boolean {
    for (let tentativa = 0; tentativa < 8; tentativa++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = rMin + Math.random() * (rMax - rMin);
      const sx = ctx.jogadorX + Math.cos(ang) * dist;
      const sz = ctx.jogadorZ + Math.sin(ang) * dist;

      const amostra = ctx.amostrarMundo(sx, sz);
      if (!amostra || amostra.ehAgua) continue;
      if (this.estaEmZonaSegura(ctx, sx, sz)) continue;
      if (!this.estaLongeDeOutrosHostis(sx, sz)) continue;

      const candidatasBase = obterCandidatasParaBioma(amostra.biomaId, ehNoite);
      const candidatas: DefinicaoCriatura[] = [];
      let pesoTotal = 0;
      for (let i = 0; i < candidatasBase.length; i++) {
        const c = candidatasBase[i];
        if (c.comportamento !== 'hostil') continue;
        if (this.contarPorTipo(c.id) >= c.maxAtivos) continue;
        candidatas.push(c);
        pesoTotal += c.pesoSpawn;
      }
      if (candidatas.length === 0) continue;

      let sorteio = Math.random() * pesoTotal;
      let escolhida = candidatas[0];
      for (let i = 0; i < candidatas.length; i++) {
        const c = candidatas[i];
        sorteio -= c.pesoSpawn;
        if (sorteio <= 0) {
          escolhida = c;
          break;
        }
      }

      if (atualizarCooldown) {
        this.cooldownSpawnHostil =
          this.parametrosEncontro.cooldownSpawnMin +
          Math.random() * this.parametrosEncontro.cooldownSpawnVar;
      }
      const tamBando = obterTamanhoBandoCriatura(escolhida.id);
      const restantesPermitidos = Math.max(1, escolhida.maxAtivos - this.contarPorTipo(escolhida.id));
      const qtdCriar = Math.min(tamBando, restantesPermitidos);
      this.criarEntidade(escolhida.id, sx, sz, amostra.altura, false, ctx.usarSombras);
      for (let b = 1; b < qtdCriar; b++) {
        const angB = (b / Math.max(1, qtdCriar - 1)) * Math.PI * 2 + Math.random() * 0.9;
        const raioB = 1.8 + Math.random() * 2.8;
        const bx = sx + Math.cos(angB) * raioB;
        const bz = sz + Math.sin(angB) * raioB;
        const amB = ctx.amostrarMundo(bx, bz);
        if (amB && !amB.ehAgua && !this.estaEmZonaSegura(ctx, bx, bz)) {
          this.criarEntidade(escolhida.id, bx, bz, amB.altura, false, ctx.usarSombras);
        }
      }
      return true;
    }
    return false;
  }

  private tentarSpawnAleatorio(
    ctx: ContextoAtualizacaoCriaturas,
    rMin = RAIO_SPAWN_MIN,
    rMax = RAIO_SPAWN_MAX,
    permitirHostis = true,
    modo: 'auto' | 'passivo' | 'hostil' = 'auto',
  ): boolean {
    const ehNoite = ctx.hora < 5.5 || ctx.hora >= 18.5;

    let hostisAtivos = 0;
    for (let i = 0; i < this.entidades.length; i++) {
      if (this.entidades[i].def.comportamento === 'hostil') hostisAtivos++;
    }

    if (modo === 'hostil') {
      if (!permitirHostis || hostisAtivos >= this.parametrosEncontro.maxHostisRegiao) return false;
      return this.tentarSpawnHostilDistante(
        ctx,
        ehNoite,
        Math.max(RAIO_MIN_HOSTIL_JOGADOR, rMin),
        Math.min(RAIO_SPAWN_HOSTIL_MAX, Math.max(RAIO_MIN_HOSTIL_JOGADOR, rMax)),
        false,
      );
    }

    if (
      modo === 'auto' &&
      permitirHostis &&
      hostisAtivos < this.parametrosEncontro.maxHostisRegiao &&
      this.cooldownSpawnHostil <= 0 &&
      Math.random() < this.parametrosEncontro.chancePermitirHostil
    ) {
      if (
        this.tentarSpawnHostilDistante(
          ctx,
          ehNoite,
          RAIO_MIN_HOSTIL_JOGADOR,
          RAIO_SPAWN_HOSTIL_MAX,
          true,
        )
      ) {
        return true;
      }
    }

    for (let tentativa = 0; tentativa < 6; tentativa++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = rMin + Math.random() * (rMax - rMin);
      const sx = ctx.jogadorX + Math.cos(ang) * dist;
      const sz = ctx.jogadorZ + Math.sin(ang) * dist;

      const amostra = ctx.amostrarMundo(sx, sz);
      if (!amostra) continue;
      if (amostra.ehAgua) {
        // Permite apenas pombo sobrevoando água
        if (Math.random() < 0.35 && this.contarPorTipo('pombo') < CATALOGO_CRIATURAS.pombo.maxAtivos) {
          const ySup = amostra.alturaAgua ?? Math.max(amostra.altura, 0);
          const pombo = this.criarEntidade('pombo', sx, sz, ySup, false, ctx.usarSombras);
          pombo.emAgua = true;
          pombo.yAguaCache = ySup;
          pombo.temAlturaAgua = amostra.alturaAgua !== undefined;
          pombo.voando = true;
          pombo.y = ySup + pombo.alturaVoo;
          return true;
        }
        continue;
      }

      const candidatasBase = obterCandidatasParaBioma(amostra.biomaId, ehNoite);
      const candidatas: DefinicaoCriatura[] = [];
      let pesoTotal = 0;
      for (let i = 0; i < candidatasBase.length; i++) {
        const c = candidatasBase[i];
        if (c.comportamento === 'hostil') continue;
        if (this.contarPorTipo(c.id) >= c.maxAtivos) continue;
        candidatas.push(c);
        pesoTotal += c.pesoSpawn;
      }
      if (candidatas.length === 0) continue;

      let sorteio = Math.random() * pesoTotal;
      let escolhida = candidatas[0];
      for (let i = 0; i < candidatas.length; i++) {
        const c = candidatas[i];
        sorteio -= c.pesoSpawn;
        if (sorteio <= 0) {
          escolhida = c;
          break;
        }
      }

      this.criarEntidade(escolhida.id, sx, sz, amostra.altura, false, ctx.usarSombras);
      return true;
    }
    return false;
  }

  atualizar(ctx: ContextoAtualizacaoCriaturas): void {
    if (!ctx.modoAtivo) return;
    this.parametrosEncontro = obterParametrosEncontroInimigos(ctx.horasNoMundo ?? 0);

    const dt = Math.min(0.08, ctx.dt);
    const ehNoite = ctx.hora < 5.5 || ctx.hora >= 18.5;
    if (this.cooldownGlobalDano > 0) this.cooldownGlobalDano -= dt;
    if (this.cooldownSpawnHostil > 0) this.cooldownSpawnHostil -= dt;

    if (ctx.vila.ativa && !this.aldeiaPopulada) {
      this.popularAldeia(ctx.vila, ctx.amostrarMundo, ctx.usarSombras);
    }

    // Instancia moradores da aldeia aos poucos (1 por frame) para evitar picos no WebGL
    if (this.filaAldeia.length > 0) {
      const item = this.filaAldeia.shift()!;
      this.spawnarItemFilaAldeia(item, ctx.vila, ctx.amostrarMundo, ctx.resolverColisao, ctx.usarSombras);
    }

    this.frameCount++;

    // Encerra modo combate da vila se o jogador morreu ou fugiu para longe (> 45 m)
    if (this.furiaVilaId !== null) {
      let vilaFuria = ctx.vila;
      if (this.furiaVilaId === 'outra' && ctx.outraVila?.ativa) {
        vilaFuria = ctx.outraVila;
      } else if (this.furiaVilaId !== 'principal' && ctx.vilasExtras) {
        const encontrada = ctx.vilasExtras.find((ve) => ve.id === this.furiaVilaId && ve.vila.ativa);
        if (encontrada) vilaFuria = encontrada.vila;
      }
      const distVilaFuria = Math.hypot(
        ctx.jogadorX - vilaFuria.centroX,
        ctx.jogadorZ - vilaFuria.centroZ,
      );
      if (ctx.jogadorMorto || distVilaFuria > 45) {
        this.encerrarCombateVila();
        ctx.onFimCombateVila?.();
      }
    }

    // Spawner contínuo conforme bioma atual e ciclo dia/noite
    const maxTotal = ctx.isSoftwareGl ? 12 : 20;
    this.acumuladorSpawn += dt;
    if (this.filaAldeia.length === 0 && this.acumuladorSpawn >= (ctx.isSoftwareGl ? 2.8 : 2.2)) {
      this.acumuladorSpawn = 0;
      let naoAldeia = 0;
      for (let i = 0; i < this.entidades.length; i++) {
        if (!this.entidades[i].ehAldeia) naoAldeia++;
      }
      if (naoAldeia < maxTotal) {
        this.tentarSpawnAleatorio(ctx);
      }
    }

    // Lua Sangrenta: diabretes voadores surgem ao redor do jogador somente após as 21:00
    if (this.luaSangrenta && ehHorarioDiabretesLuaSangrenta(ctx.hora)) {
      this.acumuladorSpawnDiabrete += dt;
      if (this.acumuladorSpawnDiabrete >= (ctx.isSoftwareGl ? 3.2 : 1.9)) {
        this.acumuladorSpawnDiabrete = 0;
        const maxDiabretes = CATALOGO_CRIATURAS.diabrete.maxAtivos;
        if (this.contarPorTipo('diabrete') < maxDiabretes) {
          for (let tentativa = 0; tentativa < 6; tentativa++) {
            const ang = Math.random() * Math.PI * 2;
            const dist = 18 + Math.random() * 28;
            const sx = ctx.jogadorX + Math.cos(ang) * dist;
            const sz = ctx.jogadorZ + Math.sin(ang) * dist;
            if (this.estaEmCidadeSegura(sx, sz)) continue;
            const am = ctx.amostrarMundo(sx, sz);
            if (!am) continue;
            const yBase = am.ehAgua ? (am.alturaAgua ?? am.altura) : am.altura;
            const imp = this.criarEntidade('diabrete', sx, sz, yBase, false, ctx.usarSombras);
            imp.voando = true;
            imp.y = yBase + imp.alturaVoo;
            break;
          }
        }
      }
    } else {
      this.acumuladorSpawnDiabrete = 0;
    }

    // Processa invocações pendentes dos necromantes provocados pelo jogador
    if (this.invocacoesPendentesNecromante.length > 0) {
      this.processarInvocacoesPendentesNecromante(ctx);
    }

    const rDespawnSq = RAIO_DESPAWN * RAIO_DESPAWN;

    // Verifica se algum monstro está invadindo a vila para despertar guardas de qualquer turno
    this.vilaInvadidaPrincipal = false;
    this.vilaInvadidaOutra = false;
    this.vilasInvadidasSet.clear();
    const raioInvPrincipal =
      ctx.vila.ativa
        ? Math.max(24, ctx.vila.temMuretaNivel8 && ctx.vila.raioMureta > 0 ? ctx.vila.raioMureta + 4 : ctx.vila.raio + 7)
        : 0;
    const raioInvOutra =
      ctx.outraVila?.ativa
        ? Math.max(24, ctx.outraVila.temMuretaNivel8 && ctx.outraVila.raioMureta > 0 ? ctx.outraVila.raioMureta + 4 : ctx.outraVila.raio + 7)
        : 0;
    for (let i = 0; i < this.entidades.length; i++) {
      const o = this.entidades[i];
      if ((o.def.comportamento !== 'hostil' && !o.corrompidoCristal) || o.ehAldeia || o.vida <= 0) continue;
      if (ctx.vila.ativa) {
        const dx = o.x - ctx.vila.centroX;
        const dz = o.z - ctx.vila.centroZ;
        if (dx * dx + dz * dz <= raioInvPrincipal * raioInvPrincipal) {
          this.vilaInvadidaPrincipal = true;
        }
      }
      if (ctx.outraVila?.ativa) {
        const dx = o.x - ctx.outraVila.centroX;
        const dz = o.z - ctx.outraVila.centroZ;
        if (dx * dx + dz * dz <= raioInvOutra * raioInvOutra) {
          this.vilaInvadidaOutra = true;
          this.vilasInvadidasSet.add('outra');
        }
      }
      if (ctx.vilasExtras) {
        for (const ve of ctx.vilasExtras) {
          if (!ve.vila.ativa) continue;
          const rInv = Math.max(24, ve.vila.temMuretaNivel8 && ve.vila.raioMureta > 0 ? ve.vila.raioMureta + 4 : ve.vila.raio + 7);
          const dx = o.x - ve.vila.centroX;
          const dz = o.z - ve.vila.centroZ;
          if (dx * dx + dz * dz <= rInv * rInv) {
            this.vilasInvadidasSet.add(ve.id);
          }
        }
      }
    }

    // Orçamento global de A* por frame (máx. 2 buscas ou 1,5 ms) + expiração do cache de andabilidade por chunk
    this.orcamentoAStar.restante = 2;
    this.orcamentoAStar.prazoMs =
      (typeof performance !== 'undefined' ? performance.now() : Date.now()) + 1.5;
    if (ctx.tempo - this.cacheAndabilidadeUltimaLimpeza >= 2.5) {
      this.cacheAndabilidadeChunks.clear();
      this.cacheAndabilidadeUltimaLimpeza = ctx.tempo;
    }

    if (this.sacrificio?.ativo) {
      this.avancarRelogioSacrificio(ctx, dt);
    }

    for (let i = this.entidades.length - 1; i >= 0; i--) {
      const e = this.entidades[i];

      // Morte: bípedes caem para frente, quadrúpedes caem de lado, ficam 2 s caídos e depois explodem
      if (e.vida <= 0) {
        if (!e.morrendo) {
          e.morrendo = true;
          e.tempoMorte = 0;
          e.ladoQuedaMorte = Math.random() < 0.5 ? 1 : -1;
          e.yInicialMorte = e.y;
          e.ySoloMorte = e.emAgua ? e.yAguaCache : e.ySoloCache;
          e.knockX = 0;
          e.knockZ = 0;
          e.velY = 0;
          e.ataqueEmAndamento = false;
          e.tempoAtaqueAnim = 0;
          e.danoFlash = 0;
          this.restaurarMaterialFlash(e);
          // Desliga marcadores flutuantes e solta animais presos na corda
          if (e.marcadorExclamacao) e.marcadorExclamacao.visible = false;
          if (e.marcadorBravo) e.marcadorBravo.visible = false;
          if (e.marcadorRecursoSprite) e.marcadorRecursoSprite.visible = false;
          if (e.auraCristalSprite) e.auraCristalSprite.visible = false;
          if (e.cordaMesh) {
            this.grupo.remove(e.cordaMesh);
            e.cordaMesh.geometry.dispose();
            (e.cordaMesh.material as THREE.Material).dispose();
            e.cordaMesh = undefined;
          }
          for (let k = 0; k < this.entidades.length; k++) {
            const o = this.entidades[k];
            if (o.mestreUid === e.uid) {
              o.mestreUid = undefined;
              if (o.cordaMesh) {
                this.grupo.remove(o.cordaMesh);
                o.cordaMesh.geometry.dispose();
                (o.cordaMesh.material as THREE.Material).dispose();
                o.cordaMesh = undefined;
              }
            }
          }
          if (e.ehNpcEscoltaMissao && e.escoltaMissaoId) {
            ctx.onEscoltaNpcMorreu?.({
              vilaId: e.escoltaVilaId ?? 'principal',
              missaoId: e.escoltaMissaoId,
              x: e.x,
              z: e.z,
            });
          } else if (
            e.ehAldeia &&
            e.npcChave &&
            (e.def.comportamento === 'aldeao' || e.def.comportamento === 'guarda')
          ) {
            const nomeNpc = e.ehNpcAjudante
              ? NOMES_ESPECIALIDADE_AJUDANTE[e.especialidadeAjudante ?? 'versatil']
              : e.papelVila === 'guarda'
                ? e.turnoGuarda === 'dia'
                  ? 'Guarda Diurno'
                  : 'Guarda Noturno'
                : e.def.nome;
            const vilaIdMorte = e.vilaId ?? (e.ehNpcOutraVila ? 'outra' : 'principal');
            if (ctx.onAldeaoMortoVila) {
              let setMortos = this.mortosNpcChavesPorVila.get(vilaIdMorte);
              if (!setMortos) {
                setMortos = new Set<string>();
                this.mortosNpcChavesPorVila.set(vilaIdMorte, setMortos);
              }
              setMortos.add(e.npcChave);
            }
            ctx.onAldeaoMortoVila?.({
              vilaId: vilaIdMorte,
              npcChave: e.npcChave,
              nomeNpc,
            });
            if (
              this.lobisomemEventoVilaId &&
              vilaIdMorte === this.lobisomemEventoVilaId &&
              this.temLobisomemEventoAtivo()
            ) {
              this.lobisomemEventoMortes += 1;
              ctx.onAldeaoMortoLobisomem?.();
            }
          }
          if (ctx.onSomCriatura && !ctx.jogadorMorto) {
            const distMorte = Math.hypot(e.x - ctx.jogadorX, e.z - ctx.jogadorZ);
            if (distMorte <= 34) {
              ctx.onSomCriatura({
                fase: 'morte',
                tipo: e.def.id,
                uid: e.uid,
                x: e.x,
                z: e.z,
                distancia: distMorte,
              });
            }
          }
          if (e.ehBruxaSacrificio && this.sacrificio?.ativo) {
            const vilaVit = this.sacrificio.vilaId;
            this.encerrarSacrificio('vitoria');
            ctx.onSacrificioVitoria?.(vilaVit);
          }
          if (e.ehCacadorAmaldicoado) {
            ctx.onCacadorAmaldicoadoDerrotado?.();
          }
          if (e.ehLobisomemEvento) {
            ctx.onLobisomemEventoDerrotado?.();
          }
          if (e.emAtaqueVila) {
            ctx.onInimigoAtaqueVilaDerrotado?.({
              vilaId: e.ataqueVilaId ?? 'principal',
              tipo: e.def.id,
            });
          }
          if (e.def.comportamento === 'hostil') {
            this.cooldownSpawnHostil = Math.max(
              this.cooldownSpawnHostil,
              this.parametrosEncontro.cooldownMorteMin +
                Math.random() * this.parametrosEncontro.cooldownMorteVar,
            );
          }
        }

        e.tempoMorte = (e.tempoMorte ?? 0) + dt;
        const postura = obterPosturaCriatura(e.def.id);
        const pose = calcularPoseMorte(
          e.tempoMorte,
          postura,
          e.ladoQuedaMorte ?? 1,
          e.raioCorpo,
        );
        const yIni = e.yInicialMorte ?? e.y;
        const ySolo = e.ySoloMorte ?? (e.emAgua ? e.yAguaCache : e.ySoloCache);
        const yBase = yIni + (ySolo - yIni) * (pose.progressoQueda * pose.progressoQueda);
        e.y = yBase;

        if (pose.prontoParaExplodir) {
          this.restaurarMaterialFlash(e);
          const escalaExp = this.obterEscalaEfetiva(e);
          ctx.onExplosaoMorte?.({
            tipo: e.def.id,
            x: e.x,
            y: yBase + pose.offsetY,
            z: e.z,
            ySolo,
            ehCriaturaCaverna: Boolean(e.ehCriaturaCaverna),
            escala: escalaExp,
            mortoPeloJogador: Boolean(e.mortoPeloJogador),
            ehAldeia: e.ehAldeia,
          });
          this.removerEntidade(i);
          continue;
        }

        const escalaEf = this.obterEscalaEfetiva(e) * pose.escalaPulso;
        e.inst.root.scale.setScalar(escalaEf);
        e.inst.root.position.set(e.x, yBase + pose.offsetY, e.z);
        e.inst.root.rotation.order = 'YXZ';
        e.inst.root.rotation.set(pose.rotX, e.yaw, pose.rotZ);
        if (pose.piscarExplosao) {
          this.aplicarMaterialFlash(e);
        } else {
          this.restaurarMaterialFlash(e);
        }
        continue;
      }

      // Nenhum monstro hostil externo pode permanecer dentro das cidades habitadas
      if (
        (e.def.comportamento === 'hostil' || e.corrompidoCristal) &&
        !e.ehAldeia &&
        !e.ehEsqueletoCidade &&
        !e.ehCacadorAmaldicoado &&
        !e.ehLobisomemEvento &&
        !e.emAtaqueVila &&
        this.cidadesSeguras.length > 0 &&
        this.estaEmCidadeSegura(e.x, e.z)
      ) {
        this.removerEntidade(i);
        continue;
      }

      // Remove criaturas não-aldeia muito distantes ou fora do horário permitido
      if (
        !e.ehAldeia &&
        !e.ehBruxaSacrificio &&
        !e.ehCacadorAmaldicoado &&
        !e.ehMercadorAmaldicoado &&
        !e.ehForasteiroLobisomem &&
        !e.ehLobisomemEvento &&
        !e.emAtaqueVila
      ) {
        const dxJ = e.x - ctx.jogadorX;
        const dzJ = e.z - ctx.jogadorZ;
        if (e.ehEsqueletoCidade || e.ehCriaturaCaverna) {
          // Esqueletos da 4ª cidade especial e inimigos residentes das cavernas nunca desaparecem por horário de dia
          if (dxJ * dxJ + dzJ * dzJ > 260 * 260) {
            this.removerEntidade(i);
            continue;
          }
        } else if (
          e.ehCriaturaMissao ||
          e.ehBandidoAcampamento ||
          e.lacoJogador ||
          e.ancoraCorda ||
          ehCavaloProtegido(e)
        ) {
          // Criaturas de missão, bandidos do acampamento, presas na corda ou cavalos domados/selados permanecem ativos
          if (dxJ * dxJ + dzJ * dzJ > 240 * 240 && !ehCavaloProtegido(e)) {
            this.removerEntidade(i);
            continue;
          }
        } else {
          if (dxJ * dxJ + dzJ * dzJ > rDespawnSq) {
            this.removerEntidade(i);
            continue;
          }
          const diabreteAtivoAgora = this.luaSangrenta && ehHorarioDiabretesLuaSangrenta(ctx.hora);
          const foraHorario =
            (e.def.id === 'diabrete' && !diabreteAtivoAgora) ||
            (e.def.id !== 'diabrete' && e.def.horario === 'noite' && !ehNoite) ||
            (e.def.horario === 'dia' && ehNoite && e.def.comportamento === 'hostil');
          if (foraHorario && dxJ * dxJ + dzJ * dzJ > 16 * 16) {
            this.removerEntidade(i);
            continue;
          }
        }
      }

      // Decrementa timers
      if (e.cooldownAtaque > 0) e.cooldownAtaque -= dt;
      if (e.cooldownArremessoTroll && e.cooldownArremessoTroll > 0) e.cooldownArremessoTroll -= dt;
      if (e.tempoAtaqueAnim > 0) e.tempoAtaqueAnim -= dt;
      if (e.tempoFuga > 0) e.tempoFuga -= dt;
      if (e.tempoFugaVila && e.tempoFugaVila > 0) e.tempoFugaVila -= dt;
      if (e.cooldownReagressao > 0) e.cooldownReagressao -= dt;
      if (e.tempoProvocado > 0) e.tempoProvocado -= dt;
      if (e.cooldownCaca > 0) e.cooldownCaca -= dt;
      if (e.cooldownSomProximidade > 0) e.cooldownSomProximidade -= dt;
      if (
        ctx.onSomCriatura &&
        e.def.comportamento === 'hostil' &&
        !e.ehAldeia &&
        !ctx.jogadorMorto
      ) {
        const dSom = Math.hypot(e.x - ctx.jogadorX, e.z - ctx.jogadorZ);
        const dentroRaioSom = dSom <= 40;
        if (dentroRaioSom) {
          if (!e.estavaNoRaioSom || e.cooldownSomProximidade <= 0) {
            e.estavaNoRaioSom = true;
            e.cooldownSomProximidade = 6.5 + Math.random() * 5.0;
            ctx.onSomCriatura({
              fase: e.estadoHostil === 'perseguindo' ? 'combate' : 'proximidade',
              tipo: e.def.id,
              uid: e.uid,
              x: e.x,
              z: e.z,
              distancia: dSom,
            });
          }
        } else {
          e.estavaNoRaioSom = false;
        }
      }
      if (e.danoFlash > 0) {
        e.danoFlash -= dt;
        this.aplicarMaterialFlash(e);
      } else if (e.flashAtivo) {
        this.restaurarMaterialFlash(e);
      }

      // Vendedor, guardas estáticos, necromante pacífico e esqueletos amigos nunca recebem knockback
      if (
        (!e.emSacrificio && e.papelVila === 'vendedor') ||
        e.ehVendedorCidade ||
        e.ehMercadorAmaldicoado ||
        e.ehForasteiroLobisomem ||
        e.ehGuardaEstaticoCidade ||
        (e.ehNpcNecromante && !e.necromanteHostil) ||
        e.ehEsqueletoAmigoNecromante
      ) {
        e.knockX = 0;
        e.knockZ = 0;
      }

      // Corrupção por Cristal Sombrio: monstros e animais que entram na aura dobram tamanho,
      // ficam rosa brilhantes e tornam-se hostis contra o jogador e qualquer criatura próxima.
      if (
        !e.corrompidoCristal &&
        ctx.cristaisSombrios &&
        ctx.cristaisSombrios.length > 0 &&
        entidadeElegivelCorrupcaoCristal(e.def.comportamento, e.ehAldeia) &&
        pontoDentroAuraCristalSombrio(e.x, e.z, ctx.cristaisSombrios, RAIO_AURA_CRISTAL_SOMBRIO)
      ) {
        this.aplicarCorrupcaoCristal(e);
      }

      // Knockback suave (permite empurrar criaturas para a água e penhascos)
      if (Math.abs(e.knockX) > 0.05 || Math.abs(e.knockZ) > 0.05) {
        let knx = e.x + e.knockX * dt;
        let knz = e.z + e.knockZ * dt;
        if (ctx.resolverColisao) {
          [knx, knz] = ctx.resolverColisao(knx, knz, e.ySoloCache, e.alturaCorpo * this.obterEscalaEfetiva(e), e.raioCorpo);
        }
        const amK = ctx.amostrarMundo(knx, knz, e.ySoloCache);
        if (amK && Number.isFinite(amK.altura) && amK.altura >= LIMITE_QUEDA_ABISMO_CRIATURA) {
          e.x = knx;
          e.z = knz;
        } else {
          e.knockX = 0;
          e.knockZ = 0;
        }
        const damp = Math.exp(-8 * dt);
        e.knockX *= damp;
        e.knockZ *= damp;
      }

      // Status mágicos e encantamentos (queima, veneno, lentidão, raízes)
      let dtEfetivo = dt;
      if ((e.tempoQueima ?? 0) > 0 || (e.tempoVeneno ?? 0) > 0) {
        e.tempoQueima = Math.max(0, (e.tempoQueima ?? 0) - dt);
        e.tempoVeneno = Math.max(0, (e.tempoVeneno ?? 0) - dt);
        e.accDoTMagico = (e.accDoTMagico ?? 0) + dt;
        if (e.accDoTMagico >= 1) {
          e.accDoTMagico -= 1;
          const danoDoT = ((e.tempoQueima ?? 0) > 0 ? 3 : 0) + ((e.tempoVeneno ?? 0) > 0 ? 2 : 0);
          if (danoDoT > 0 && e.vida > 0) {
            e.vida -= danoDoT;
            e.danoFlash = 0.14;
            this.aplicarMaterialFlash(e);
            if (e.vida <= 0) e.mortoPeloJogador = true;
          }
        }
      }
      if ((e.tempoPreso ?? 0) > 0) {
        e.tempoPreso = Math.max(0, (e.tempoPreso ?? 0) - dt);
        dtEfetivo = 0;
      } else if ((e.tempoLento ?? 0) > 0) {
        e.tempoLento = Math.max(0, (e.tempoLento ?? 0) - dt);
        dtEfetivo = dt * 0.45;
      }

      // Throttling de IA para criaturas distantes (28–52 m: ~10 Hz, >52 m: ~5 Hz)
      const dxAi = e.x - ctx.jogadorX;
      const dzAi = e.z - ctx.jogadorZ;
      const dAiSq = dxAi * dxAi + dzAi * dzAi;
      const ehPrioridadeAi =
        Boolean(e.emSacrificio) ||
        Boolean(e.ehBruxaSacrificio) ||
        Boolean(e.ehCacadorAmaldicoado) ||
        Boolean(e.ehMercadorAmaldicoado) ||
        Boolean(e.ehForasteiroLobisomem) ||
        Boolean(e.ehLobisomemEvento) ||
        Boolean(e.ehNpcEscoltaMissao) ||
        dAiSq <= 28 * 28 ||
        e.lacoJogador ||
        Boolean(e.ancoraCorda) ||
        ehCavaloProtegido(e) ||
        (e.estadoHostil === 'perseguindo' && dAiSq <= 38 * 38) ||
        Math.abs(e.knockX) > 0.05 ||
        Math.abs(e.knockZ) > 0.05;
      if (!ehPrioridadeAi) {
        const intervaloAi = dAiSq <= 52 * 52 ? 0.1 : 0.2;
        e.aiDtAcumulado = (e.aiDtAcumulado ?? 0) + dtEfetivo;
        if (ctx.tempo < (e.aiProximoTick ?? 0)) {
          continue;
        }
        dtEfetivo = Math.min(0.25, e.aiDtAcumulado);
        e.aiDtAcumulado = 0;
        e.aiProximoTick = ctx.tempo + intervaloAi + ((e.uid % 5) * 0.013);
      } else {
        e.aiDtAcumulado = 0;
      }

      // IA por comportamento
      if (e.ehMercadorAmaldicoado || e.ehForasteiroLobisomem) {
        const dJogM = Math.hypot(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
        if (dJogM < 7.5) {
          const yawAlvo = Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
          e.yaw = aproximarAngulo(e.yaw, yawAlvo, dtEfetivo * 3.8);
        }
        e.modoAnim = 'idle';
        e.inst.root.position.set(e.x, e.y, e.z);
        e.inst.root.rotation.y = e.yaw;
        e.inst.atualizar(ctx.tempo + e.faseAnim, 'idle');
      } else if (e.emAtaqueVila && e.ataqueDestinoX !== undefined && e.ataqueDestinoZ !== undefined && this.atualizarMarchaAtaqueVila(e, ctx, dtEfetivo)) {
        // Marcha leve em direção à vila antes de entrar no combate normal
      } else if (e.emSacrificio || e.ehBruxaSacrificio) {
        this.atualizarEntidadeSacrificio(e, ctx, dtEfetivo);
      } else if (e.ehNpcNecromante) {
        this.atualizarNpcNecromante(e, ctx, dtEfetivo);
      } else if (e.ehEsqueletoAmigoNecromante) {
        this.atualizarEsqueletoAmigoNecromante(e, ctx, dtEfetivo);
      } else if (e.ehAjudanteEsqueletoJogador) {
        this.atualizarAjudanteEsqueletoJogador(e, ctx, dtEfetivo);
      } else if (e.corrompidoCristal) {
        this.atualizarCorrompido(e, ctx, dtEfetivo);
      } else if (e.def.voa) {
        this.atualizarVoador(e, ctx, dtEfetivo);
      } else if (e.def.comportamento === 'guarda') {
        this.atualizarGuarda(e, ctx, dtEfetivo);
      } else if (e.def.comportamento === 'aldeao') {
        this.atualizarAldeao(e, ctx, dtEfetivo);
      } else if (e.def.comportamento === 'hostil') {
        this.atualizarHostil(e, ctx, dtEfetivo);
      } else {
        this.atualizarPassivo(e, ctx, dtEfetivo);
      }
    }

    // Separação física entre entidades terrestres (não atravessam uns aos outros nem o jogador)
    this.separarEntidades(ctx);

    // Alinha altura ao terreno/água e impede que criaturas caiam em buracos infinitos / fora dos limites
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (e.morrendo || e.vida <= 0) continue;

      if (e.dormindoNaCasa) {
        e.inst.root.visible = false;
        e.modoAnim = 'idle';
        e.velY = 0;
        e.knockX = 0;
        e.knockZ = 0;
        continue;
      }

      const bloqueioMureta = this.impedirMonstroNaMuretaVila(e, e.x, e.z, ctx);
      if (bloqueioMureta.bloqueado) {
        e.x = bloqueioMureta.x;
        e.z = bloqueioMureta.z;
        e.knockX = 0;
        e.knockZ = 0;
      }

      const vilaVend = e.papelVila === 'vendedor' ? this.obterVilaDaEntidade(e, ctx) : null;
      if (!e.emSacrificio && e.papelVila === 'vendedor' && vilaVend?.ativa && vilaVend.casas[0]) {
        const loja = vilaVend.casas[0];
        const yPiso = loja.y + ALTURA_TOPO_PISO_LOJA;
        e.x = loja.interiorX;
        e.z = loja.interiorZ;
        e.y = yPiso;
        e.ySoloCache = yPiso;
        e.velY = 0;
        e.emAgua = false;
        e.ultSoloX = e.x;
        e.ultSoloZ = e.z;
      } else {
        const amostra = ctx.amostrarMundo(e.x, e.z, e.ySoloCache);
        const centroVisual = e.centroCorpoY * this.obterEscalaEfetiva(e);

        if (amostra && Number.isFinite(amostra.altura) && amostra.altura >= LIMITE_QUEDA_ABISMO_CRIATURA) {
          e.ySoloCache = amostra.altura;
          e.emAgua = amostra.ehAgua;
          e.temAlturaAgua = amostra.alturaAgua !== undefined;
          e.yAguaCache = amostra.ehAgua
            ? (amostra.alturaAgua ?? Math.max(amostra.altura, 0))
            : amostra.altura;
          if (!amostra.ehAgua) {
            e.ultSecoX = e.x;
            e.ultSecoZ = e.z;
          }
          e.ultSoloX = e.x;
          e.ultSoloZ = e.z;
        }

        const san = sanitizarPosicaoEAlturaCriatura({
          x: e.x,
          y: e.y,
          z: e.z,
          velY: e.velY,
          knockX: e.knockX,
          knockZ: e.knockZ,
          ySoloCache: e.ySoloCache,
          ultSecoX: e.ultSecoX,
          ultSecoZ: e.ultSecoZ,
          origemX: e.origemX,
          origemZ: e.origemZ,
          alturaAmostra: amostra ? amostra.altura : null,
          ehAguaAmostra: Boolean(amostra?.ehAgua),
          alturaAguaAmostra: amostra?.alturaAgua,
          centroVisual,
        });
        if (san.recuperouAbismo) {
          e.x = san.x;
          e.z = san.z;
          e.velY = san.velY;
          e.knockX = san.knockX;
          e.knockZ = san.knockZ;
          e.ySoloCache = san.ySoloCache;
          const amRec = ctx.amostrarMundo(e.x, e.z, e.ySoloCache);
          if (amRec && Number.isFinite(amRec.altura) && amRec.altura >= LIMITE_QUEDA_ABISMO_CRIATURA) {
            e.y = amRec.altura;
            e.ySoloCache = amRec.altura;
            e.emAgua = amRec.ehAgua;
            e.ultSoloX = e.x;
            e.ultSoloZ = e.z;
          } else {
            e.y = san.y;
          }
        }

        const ySolo = e.ySoloCache;
        const ySuperficie = e.emAgua ? e.yAguaCache : ySolo;
        const pomboPousandoLocal = e.def.id === 'pombo' && !e.voando && e.y > ySuperficie + 0.08;
        if (e.def.voa && (e.voando || pomboPousandoLocal)) {
          e.velY = 0;
          if (e.voando) {
            const alvoY = Math.max(ySuperficie + 1.1, e.y);
            e.y += (alvoY - e.y) * Math.min(1, dt * 3);
          }
        } else {
          const yAlvo = e.emAgua
            ? (e.temAlturaAgua ? Math.max(ySolo, e.yAguaCache - centroVisual) : ySolo - centroVisual)
            : ySolo;

          if (e.y > yAlvo + 0.08) {
            // Queda livre real ao cair de penhascos ou degraus altos
            e.velY = Math.max(-28, e.velY - 22.0 * dt);
            e.y += e.velY * dt;
            if (e.y <= yAlvo) {
              e.y = yAlvo;
              e.velY = 0;
            }
          } else {
            e.velY = 0;
            const kY = Math.min(1, dt * 15);
            e.y += (yAlvo - e.y) * kY;
            if (Math.abs(e.y - yAlvo) < 0.012) e.y = yAlvo;
          }
        }
      }
      const pomboPousando =
        e.def.id === 'pombo' &&
        !e.voando &&
        e.y > (e.emAgua ? e.yAguaCache : e.ySoloCache) + 0.08;

      e.inst.root.position.set(e.x, e.y, e.z);
      e.inst.root.rotation.order = 'YXZ';
      e.inst.root.rotation.y = e.yaw;
      let pitchAlvo = pomboPousando ? 0.36 : 0;
      if (
        !pomboPousando &&
        e.ataqueEmAndamento &&
        e.def.comportamento === 'hostil' &&
        !e.ehAldeia &&
        !ctx.jogadorMorto
      ) {
        const escPitch = this.obterEscalaEfetiva(e);
        const distHorizPitch = Math.hypot(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
        const dyPitch = (ctx.jogadorY + 0.85) - (e.y + 0.85 * Math.max(0.75, escPitch));
        pitchAlvo = Math.max(-0.38, Math.min(0.38, Math.atan2(-dyPitch, Math.max(0.9, distHorizPitch))));
      }
      e.inst.root.rotation.x += (pitchAlvo - e.inst.root.rotation.x) * Math.min(1, dt * 8);

      // Crescimento natural da lã da ovelha após 12 horas de jogo
      if (
        e.def.id === 'ovelha' &&
        e.comLa === false &&
        typeof e.horaTosquia === 'number' &&
        typeof ctx.horasNoMundo === 'number' &&
        ctx.horasNoMundo - e.horaTosquia >= 12
      ) {
        e.comLa = true;
        e.horaTosquia = undefined;
        e.inst.definirLa?.(true);
      }

      const djx = e.x - ctx.jogadorX;
      const djz = e.z - ctx.jogadorZ;
      const dSq = djx * djx + djz * djz;
      const visivelDist = !e.dormindoNaCasa && dSq <= DIST_VISIBILIDADE_CRIATURA_SQ;
      if (e.inst.root.visible !== visivelDist) {
        e.inst.root.visible = visivelDist;
      }
      if (!visivelDist) continue;

      const sombraAtiva = ctx.usarSombras && dSq <= DIST_SOMBRA_CRIATURA_SQ;
      if (e.sombraAtivaCache !== sombraAtiva) {
        e.sombraAtivaCache = sombraAtiva;
        aplicarSombrasCriatura(e.inst.root, sombraAtiva);
      }

      if (dSq <= DIST_ANIM_COMPLETA_SQ) {
        const divisor = dSq < 18 * 18 ? 1 : dSq < 28 * 28 ? 2 : 4;
        if (divisor === 1 || (this.frameCount + e.uid) % divisor === 0) {
          const modoFinal: ModoAnimacaoCriatura =
            e.modoAnim === 'arremesso'
              ? 'arremesso'
              : e.tempoAtaqueAnim > 0 && !e.def.voa
                ? 'atk'
                : e.modoAnim;
          e.inst.atualizar(ctx.tempo + e.faseAnim, modoFinal);
        }
        if (e.auraCristalSprite) {
          const tamBase = Math.max(1.85, e.alturaCorpo * 1.45);
          const pulso = 0.94 + Math.sin(ctx.tempo * 3.8 + e.faseAnim) * 0.12;
          e.auraCristalSprite.scale.set(tamBase * pulso, tamBase * pulso, 1);
        }
      }
    }
  }

  /** Impede que NPCs, animais e monstros atravessem uns aos outros ou invadam o jogador. */
  private separarEntidades(ctx: ContextoAtualizacaoCriaturas): void {
    const n = this.entidades.length;
    for (let i = 0; i < n; i++) {
      const a = this.entidades[i];
      if (a.morrendo || a.vida <= 0 || a.dormindoNaCasa) continue;
      if (a.def.voa && a.voando) continue;
      if (!a.emSacrificio && a.papelVila === 'vendedor') continue;

      for (let j = i + 1; j < n; j++) {
        const b = this.entidades[j];
        if (b.morrendo || b.vida <= 0 || b.dormindoNaCasa) continue;
        if (b.def.voa && b.voando) continue;
        if (!b.emSacrificio && b.papelVila === 'vendedor') continue;
        // Animal preso pela corda/seguindo seu dono não é empurrado por ele (evita tremor)
        if (a.mestreUid === b.uid || b.mestreUid === a.uid) continue;

        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const somaR = a.raioCorpo + b.raioCorpo;
        const dSq = dx * dx + dz * dz;
        if (dSq >= somaR * somaR) continue;

        const d = Math.sqrt(dSq);
        const nx = d > 0.0001 ? dx / d : Math.cos((a.uid * 2.1 + b.uid) % (Math.PI * 2));
        const nz = d > 0.0001 ? dz / d : Math.sin((a.uid * 2.1 + b.uid) % (Math.PI * 2));
        const empurrao = (somaR - d) * 0.52;

        let ax = a.x - nx * empurrao;
        let az = a.z - nz * empurrao;
        let bx = b.x + nx * empurrao;
        let bz = b.z + nz * empurrao;

        if (ctx.resolverColisao) {
          [ax, az] = ctx.resolverColisao(ax, az, a.ySoloCache, a.alturaCorpo * a.def.escala, a.raioCorpo);
          [bx, bz] = ctx.resolverColisao(bx, bz, b.ySoloCache, b.alturaCorpo * b.def.escala, b.raioCorpo);
        }
        const amA = ctx.amostrarMundo(ax, az);
        if (amA && Number.isFinite(amA.altura) && amA.altura >= LIMITE_QUEDA_ABISMO_CRIATURA) {
          a.x = ax;
          a.z = az;
        }
        const amB = ctx.amostrarMundo(bx, bz);
        if (amB && Number.isFinite(amB.altura) && amB.altura >= LIMITE_QUEDA_ABISMO_CRIATURA) {
          b.x = bx;
          b.z = bz;
        }
      }

      // Evita que a criatura atravesse o corpo do jogador
      if (!ctx.jogadorMorto) {
        const dxJ = a.x - ctx.jogadorX;
        const dzJ = a.z - ctx.jogadorZ;
        const somaRJ = a.raioCorpo + 0.42;
        const dJSq = dxJ * dxJ + dzJ * dzJ;
        if (dJSq < somaRJ * somaRJ && Math.abs(ctx.jogadorY - a.y) < 1.8) {
          const dJ = Math.sqrt(dJSq);
          const nxJ = dJ > 0.0001 ? dxJ / dJ : 1;
          const nzJ = dJ > 0.0001 ? dzJ / dJ : 0;
          let ax = ctx.jogadorX + nxJ * somaRJ;
          let az = ctx.jogadorZ + nzJ * somaRJ;
          if (ctx.resolverColisao) {
            [ax, az] = ctx.resolverColisao(ax, az, a.ySoloCache, a.alturaCorpo * a.def.escala, a.raioCorpo);
          }
          if (ctx.estaBloqueadoCaverna?.(ax, az, a.ySoloCache)) {
            continue;
          }
          const amA = ctx.amostrarMundo(ax, az, a.ySoloCache);
          if (amA && Number.isFinite(amA.altura) && amA.altura >= LIMITE_QUEDA_ABISMO_CRIATURA) {
            a.x = ax;
            a.z = az;
          }
        }
      }
    }
  }

  private moverEmDirecao(
    e: EntidadeAtiva,
    tx: number,
    tz: number,
    vel: number,
    dt: number,
    ctx: ContextoAtualizacaoCriaturas,
    evitarAgua = true,
  ): number {
    const distDestino = Math.hypot(tx - e.x, tz - e.z);
    if (distDestino < 0.08) return 0;

    // Pathfinding A* por tiles: segue a rota planejada desviando de casas, poço, árvores,
    // rochas, água e barrancos íngremes considerando o raio real da criatura.
    let alvoMovX = tx;
    let alvoMovZ = tz;
    if (!e.def.voa && distDestino > 1.1) {
      const consulta = this.obterConsultaTiles(ctx, e, evitarAgua);
      const ehPerseguicao = e.estadoHostil === 'perseguindo';
      const wp = proximoWaypointAgente(e.caminho, e.x, e.z, tx, tz, ctx.tempo, consulta, {
        maxNos: ehPerseguicao ? 1200 : 800,
        margem: ehPerseguicao ? 12 : 8,
        desnivelMax: 1.25,
        permitirDesnivelAlto: false,
        raioChegada: Math.max(0.38, e.raioCorpo * 0.72),
        raioBuscaDestino: e.raioCorpo >= 0.65 ? 5 : 3,
        orcamento: this.orcamentoAStar,
      });
      if (wp) {
        alvoMovX = wp.x;
        alvoMovZ = wp.z;
      }
    } else if (distDestino <= 1.1) {
      e.caminho.pontos = [];
      e.caminho.indice = 0;
    }

    const dx = alvoMovX - e.x;
    const dz = alvoMovZ - e.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.04) return distDestino;

    const dirX = dx / dist;
    const dirZ = dz / dist;
    const naAgua = e.emAgua && !(e.def.voa && e.voando);
    const velEfetiva = naAgua ? vel * 0.7 : vel;
    const passo = Math.min(dist, velEfetiva * dt);
    const prevX = e.x;
    const prevZ = e.z;
    const alturaFisica = Math.max(0.8, e.alturaCorpo * e.def.escala);
    const baseAtual = e.emAgua ? Math.max(e.ySoloCache, e.yAguaCache) : e.ySoloCache;

    const tentarPasso = (ux: number, uz: number): { x: number; z: number; moveu: number; bloqueouBarranco: boolean } | null => {
      let cx = prevX + ux * passo;
      let cz = prevZ + uz * passo;
      const muro = this.impedirMonstroNaMuretaVila(e, cx, cz, ctx);
      if (muro.bloqueado) {
        return { x: cx, z: cz, moveu: 0, bloqueouBarranco: true };
      }
      if (ctx.resolverColisao) {
        [cx, cz] = ctx.resolverColisao(cx, cz, e.ySoloCache, alturaFisica, e.raioCorpo);
      }
      if (ctx.estaBloqueadoCaverna?.(cx, cz, e.ySoloCache)) {
        return { x: cx, z: cz, moveu: 0, bloqueouBarranco: true };
      }
      const am = ctx.amostrarMundo(cx, cz, e.ySoloCache);
      if (!am || !Number.isFinite(am.altura) || am.altura < LIMITE_QUEDA_ABISMO_CRIATURA) {
        return null;
      }
      if (evitarAgua) {
        const altDest = am.ehAgua && am.alturaAgua !== undefined
          ? Math.max(am.altura, am.alturaAgua)
          : am.altura;
        if (altDest - baseAtual > 1.45) {
          return { x: cx, z: cz, moveu: 0, bloqueouBarranco: true };
        }
      }
      return { x: cx, z: cz, moveu: Math.hypot(cx - prevX, cz - prevZ), bloqueouBarranco: false };
    };

    const direto = tentarPasso(dirX, dirZ);
    let finalX = direto ? direto.x : prevX;
    let finalZ = direto ? direto.z : prevZ;
    let moveu = direto && !direto.bloqueouBarranco ? direto.moveu : 0;
    let usouDesvio = false;

    if (!e.def.voa && (!direto || direto.bloqueouBarranco || direto.moveu < passo * 0.45)) {
      const angBase = Math.atan2(dirZ, dirX);
      const ladoPref = e.desvioLado ?? (e.uid % 2 === 0 ? 1 : -1);
      const angulosDesvio = [
        ladoPref * 0.65,
        -ladoPref * 0.65,
        ladoPref * 1.15,
        -ladoPref * 1.15,
        ladoPref * 1.52,
        -ladoPref * 1.52,
      ];
      let melhorCand: { x: number; z: number; moveu: number; lado: 1 | -1 } | null = null;
      for (let i = 0; i < angulosDesvio.length; i++) {
        const off = angulosDesvio[i];
        const ang = angBase + off;
        const res = tentarPasso(Math.cos(ang), Math.sin(ang));
        if (!res || res.bloqueouBarranco) continue;
        if (res.moveu >= passo * 0.45) {
          melhorCand = { x: res.x, z: res.z, moveu: res.moveu, lado: off >= 0 ? 1 : -1 };
          break;
        }
        if (res.moveu > (melhorCand?.moveu ?? 0)) {
          melhorCand = { x: res.x, z: res.z, moveu: res.moveu, lado: off >= 0 ? 1 : -1 };
        }
      }
      if (melhorCand && melhorCand.moveu > moveu + 0.001) {
        finalX = melhorCand.x;
        finalZ = melhorCand.z;
        moveu = melhorCand.moveu;
        e.desvioLado = melhorCand.lado;
        usouDesvio = true;
      } else if (!direto || direto.bloqueouBarranco) {
        e.tempoDecisao = 0.2;
        e.caminho.calculadoEm = Math.min(e.caminho.calculadoEm, ctx.tempo - 0.45);
        return dist;
      }
    } else if (!direto || direto.bloqueouBarranco) {
      e.tempoDecisao = 0.2;
      return dist;
    } else {
      e.desvioLado = undefined;
    }

    e.x = finalX;
    e.z = finalZ;
    if (moveu < passo * 0.35 && !e.def.voa) {
      // Obstáculo sólido bloqueando — agenda recálculo respeitando orçamento A* (sem cascata no mesmo frame)
      e.tempoDecisao = Math.min(e.tempoDecisao, 0.25);
      e.caminho.calculadoEm = Math.min(e.caminho.calculadoEm, ctx.tempo - 0.45);
    } else if (usouDesvio) {
      e.caminho.calculadoEm = Math.min(e.caminho.calculadoEm, ctx.tempo - 0.5);
    }
    const moveDx = finalX - prevX;
    const moveDz = finalZ - prevZ;
    const yawAlvo = moveu > 0.01 ? Math.atan2(moveDx, moveDz) : Math.atan2(dirX, dirZ);
    e.yaw = aproximarAngulo(e.yaw, yawAlvo, dt * 6.5);
    return distDestino;
  }

  private readonly consultasTiles = new WeakMap<
    EntidadeAtiva,
    ConsultaTilesPathfinder & { evitarAgua: boolean; ctx: ContextoAtualizacaoCriaturas }
  >();

  /** Consulta de tiles (obstáculos sólidos, água, desníveis) usada pelo A* de cada agente. */
  private obterConsultaTiles(
    ctx: ContextoAtualizacaoCriaturas,
    e: EntidadeAtiva,
    evitarAgua: boolean,
  ): ConsultaTilesPathfinder {
    const existente = this.consultasTiles.get(e);
    if (existente && existente.evitarAgua === evitarAgua) {
      existente.ctx = ctx;
      return existente;
    }
    const raioConsulta = Math.max(0.38, e.raioCorpo + 0.06);
    const alturaConsulta = Math.max(0.8, e.alturaCorpo * e.def.escala);
    const podeAgua = e.def.id === 'crocodilo';
    void podeAgua;
    const nova: ConsultaTilesPathfinder & { evitarAgua: boolean; ctx: ContextoAtualizacaoCriaturas } = {
      evitarAgua,
      ctx,
      bloqueado: (tx, tz) => {
        const cx = tx + 0.5;
        const cz = tz + 0.5;
        const cAtual = nova.ctx;
        if (this.impedirMonstroNaMuretaVila(e, cx, cz, cAtual).bloqueado) {
          return true;
        }
        const chX = Math.floor(tx / 16);
        const chZ = Math.floor(tz / 16);
        const lX = tx - chX * 16;
        const lZ = tz - chZ * 16;
        const idxCel = lZ * 16 + lX;
        const podeUsarCache = !cAtual.estaBloqueadoCaverna && e.raioCorpo <= 0.6;
        if (podeUsarCache) {
          const chaveCh = `${chX},${chZ}`;
          const grade = this.cacheAndabilidadeChunks.get(chaveCh);
          if (grade && grade[idxCel] !== -1) {
            return grade[idxCel] === 1;
          }
        }
        let bloq = false;
        if (cAtual.estaBloqueadoCaverna?.(cx, cz, e.ySoloCache)) {
          bloq = true;
        } else {
          const am = cAtual.amostrarMundo(cx, cz, e.ySoloCache);
          if (!am) {
            bloq = true;
          } else if (cAtual.resolverColisao) {
            const [rx, rz] = cAtual.resolverColisao(cx, cz, am.altura, alturaConsulta, raioConsulta);
            if (Math.hypot(rx - cx, rz - cz) > 0.03) bloq = true;
          }
        }
        if (podeUsarCache) {
          const chaveCh = `${chX},${chZ}`;
          let grade = this.cacheAndabilidadeChunks.get(chaveCh);
          if (!grade) {
            grade = new Int8Array(256);
            grade.fill(-1);
            this.cacheAndabilidadeChunks.set(chaveCh, grade);
          }
          grade[idxCel] = bloq ? 1 : 0;
        }
        return bloq;
      },
      altura: (tx, tz) => {
        const am = nova.ctx.amostrarMundo(tx + 0.5, tz + 0.5, e.ySoloCache);
        if (!am) return null;
        return am.ehAgua && am.alturaAgua !== undefined
          ? Math.max(am.altura, am.alturaAgua)
          : am.altura;
      },
    };
    this.consultasTiles.set(e, nova);
    return nova;
  }

  private moverEmFuga(
    e: EntidadeAtiva,
    origemX: number,
    origemZ: number,
    vel: number,
    dt: number,
    ctx: ContextoAtualizacaoCriaturas,
  ): boolean {
    const dx = e.x - origemX;
    const dz = e.z - origemZ;
    let angBase = Math.hypot(dx, dz) > 0.05 ? Math.atan2(dz, dx) : Math.random() * Math.PI * 2;
    const naAgua = e.emAgua && !(e.def.voa && e.voando);
    const velEfetiva = naAgua ? vel * 0.7 : vel;
    const passo = velEfetiva * dt;
    const distTeste = Math.max(passo, 0.75);
    const prevX = e.x;
    const prevZ = e.z;
    const baseAtual = e.emAgua ? Math.max(e.ySoloCache, e.yAguaCache) : e.ySoloCache;

    // Coelhos e raposas fazem curvas suaves durante a fuga para dificultar flechadas
    if (e.def.id === 'coelho' || e.def.id === 'raposa') {
      e.fugaCurvaTimer -= dt;
      if (e.fugaCurvaTimer <= 0) {
        if (Math.random() < 0.7) {
          e.fugaCurvaDir = -e.fugaCurvaDir;
        }
        e.fugaCurvaTimer = 0.6 + Math.random() * 0.75;
      }
      const alvoCurva =
        e.fugaCurvaDir * 0.58 + Math.sin(ctx.tempo * e.fugaCurvaFreq + e.faseAnim) * 0.42;
      e.fugaCurvaAng += (alvoCurva - e.fugaCurvaAng) * Math.min(1, dt * 3.8);
      angBase += e.fugaCurvaAng;
    }

    for (let i = 0; i < DESVIOS_FUGA.length; i++) {
      const ang = angBase + DESVIOS_FUGA[i];
      const dirX = Math.cos(ang);
      const dirZ = Math.sin(ang);

      const tx = prevX + dirX * distTeste;
      const tz = prevZ + dirZ * distTeste;
      const amTeste = ctx.amostrarMundo(tx, tz, e.ySoloCache);
      if (!amTeste || !Number.isFinite(amTeste.altura) || amTeste.altura < LIMITE_QUEDA_ABISMO_CRIATURA) {
        continue;
      }
      if (ctx.estaBloqueadoCaverna?.(tx, tz, e.ySoloCache)) {
        continue;
      }
      // Bloqueia apenas escalar paredão vertical; permite atravessar água e cair de penhascos
      const altTeste = amTeste.ehAgua && amTeste.alturaAgua !== undefined
        ? Math.max(amTeste.altura, amTeste.alturaAgua)
        : amTeste.altura;
      if (altTeste - baseAtual > 1.45) {
        continue;
      }

      let nx = prevX + dirX * passo;
      let nz = prevZ + dirZ * passo;
      if (ctx.resolverColisao) {
        [nx, nz] = ctx.resolverColisao(nx, nz, e.ySoloCache, e.alturaCorpo * e.def.escala, e.raioCorpo);
      }
      const amFinal = ctx.amostrarMundo(nx, nz, e.ySoloCache);
      if (!amFinal) {
        continue;
      }
      const altFinal = amFinal.ehAgua && amFinal.alturaAgua !== undefined
        ? Math.max(amFinal.altura, amFinal.alturaAgua)
        : amFinal.altura;
      if (altFinal - baseAtual > 1.45) {
        continue;
      }
      if (Math.hypot(nx - prevX, nz - prevZ) < passo * 0.35) {
        continue;
      }

      e.x = nx;
      e.z = nz;
      e.yaw = aproximarAngulo(e.yaw, Math.atan2(dirX, dirZ), dt * 8.0);
      return true;
    }

    return false;
  }

  private buscarPresaProxima(predador: EntidadeAtiva, raio: number): EntidadeAtiva | null {
    let melhor: EntidadeAtiva | null = null;
    let melhorDSq = raio * raio;
    for (let i = 0; i < this.entidades.length; i++) {
      const o = this.entidades[i];
      if (o === predador || o.vida <= 0) continue;
      if (o.def.id !== 'coelho' && o.def.id !== 'galinha') continue;
      const dx = o.x - predador.x;
      const dz = o.z - predador.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < melhorDSq) {
        melhorDSq = dSq;
        melhor = o;
      }
    }
    return melhor;
  }

  private tentarCacarPresa(
    e: EntidadeAtiva,
    raio: number,
    ctx: ContextoAtualizacaoCriaturas,
    dt: number,
  ): boolean {
    if (e.cooldownCaca > 0) return false;
    const presa = this.buscarPresaProxima(e, raio);
    if (!presa) return false;

    this.assustarEntidade(presa, e.x, e.z, 5.0);

    const d = this.moverEmDirecao(e, presa.x, presa.z, e.def.velocidadePerseguicao, dt, ctx);
    e.modoAnim = e.def.id === 'lobo' && d > 4.0 ? 'run' : 'walk';

    const alcanceCaca = Math.max(e.def.raioAtaque, 1.5);
    if (d <= alcanceCaca && e.cooldownAtaque <= 0) {
      e.cooldownAtaque = e.def.cooldownAtaque;
      e.tempoAtaqueAnim = 0.55;
      const danoCaca = Math.max(6, this.calcularDanoAtaque(e));
      presa.vida -= danoCaca;
      presa.danoFlash = 0.22;
      this.aplicarMaterialFlash(presa);
      const kx = presa.x - e.x;
      const kz = presa.z - e.z;
      const kn = Math.hypot(kx, kz) || 1;
      presa.knockX = (kx / kn) * 3.5;
      presa.knockZ = (kz / kn) * 3.5;
      e.cooldownCaca = 25 + Math.random() * 15;
    }
    return true;
  }

  private atualizarVoador(e: EntidadeAtiva, ctx: ContextoAtualizacaoCriaturas, dt: number): void {
    if (e.def.id === 'pombo') {
      const dJ = ctx.jogadorMorto
        ? Infinity
        : Math.hypot(e.x - ctx.jogadorX, e.z - ctx.jogadorZ);
      if (e.def.temperamento === 'arisco' && dJ < e.def.raioDeteccao / Math.sqrt(this.domadorMult)) {
        this.assustarEntidade(e, ctx.jogadorX, ctx.jogadorZ, e.tempoFuga < 3.0 ? 4.5 + Math.random() * 2.5 : 4.5);
      }

      if (e.tempoFuga > 0) {
        const dxF = e.x - e.fugaOrigemX;
        const dzF = e.z - e.fugaOrigemZ;
        const nF = Math.hypot(dxF, dzF) || 1;
        const tx = e.x + (dxF / nF) * 10;
        const tz = e.z + (dzF / nF) * 10;
        this.moverEmDirecao(e, tx, tz, e.def.velocidadePerseguicao, dt, ctx, false);
        const am = ctx.amostrarMundo(e.x, e.z);
        const solo = am ? (am.ehAgua ? (am.alturaAgua ?? Math.max(am.altura, 0)) : am.altura) : 0;
        e.y += (solo + e.alturaVoo - e.y) * Math.min(1, dt * 2.4);
        e.modoAnim = 'fly';
        return;
      }

      e.tempoVoo -= dt;
      if (e.tempoVoo <= 0) {
        e.voando = !e.voando;
        e.tempoVoo = e.voando ? 5 + Math.random() * 8 : 3 + Math.random() * 6;
      }
      if (e.voando) {
        e.anguloVoo += dt * 0.55;
        const cx = ctx.vila.ativa && dJ > 28 ? ctx.vila.centroX : e.origemX;
        const cz = ctx.vila.ativa && dJ > 28 ? ctx.vila.centroZ : e.origemZ;
        const tx = cx + Math.cos(e.anguloVoo) * e.raioVoo;
        const tz = cz + Math.sin(e.anguloVoo) * e.raioVoo;
        this.moverEmDirecao(e, tx, tz, e.def.velocidade, dt, ctx, false);
        const am = ctx.amostrarMundo(e.x, e.z);
        const solo = am ? (am.ehAgua ? (am.alturaAgua ?? Math.max(am.altura, 0)) : am.altura) : 0;
        e.y += (solo + e.alturaVoo - e.y) * Math.min(1, dt * 1.8);
        e.modoAnim = 'fly';
      } else {
        const am = ctx.amostrarMundo(e.x, e.z);
        if (am?.ehAgua) {
          // Pombo não pousa no fundo da água: volta a voar sobre a superfície
          e.voando = true;
          e.tempoVoo = 4 + Math.random() * 6;
          e.modoAnim = 'fly';
          return;
        }
        const solo = am ? am.altura : e.ySoloCache;
        if (e.y > solo + 0.08) {
          // Pouso suave em 45° como um avião: deslocamento horizontal igual à descida vertical
          const velPlaneio = Math.max(2.2, e.def.velocidade * 0.85);
          const dirX = Math.sin(e.yaw);
          const dirZ = Math.cos(e.yaw);
          const tx = e.x + dirX * 4.0;
          const tz = e.z + dirZ * 4.0;
          const xAntes = e.x;
          const zAntes = e.z;
          this.moverEmDirecao(e, tx, tz, velPlaneio, dt, ctx, false);
          const distHoriz = Math.hypot(e.x - xAntes, e.z - zAntes);
          const descida = Math.max(velPlaneio * dt * 0.7, distHoriz);
          e.y = Math.max(solo, e.y - descida);
          e.modoAnim = 'fly';
        } else {
          e.y = solo;
          e.modoAnim = 'idle';
        }
      }
      return;
    }

    // Harpia (hostil voadora territorial que mergulha sobre o jogador!)
    const dJ = ctx.jogadorMorto
      ? Infinity
      : Math.hypot(e.x - ctx.jogadorX, e.z - ctx.jogadorZ);

    if (e.estadoHostil === 'retornando' && e.tempoProvocado > 0 && !ctx.jogadorMorto) {
      e.estadoHostil = 'perseguindo';
      e.tempoSemAcertarGolpe = 0;
    }
    if (e.estadoHostil === 'retornando') {
      const distOrigem = Math.hypot(e.origemX - e.x, e.origemZ - e.z);
      if (distOrigem < 3.0) {
        e.estadoHostil = 'patrulha';
      } else {
        this.moverEmDirecao(e, e.origemX, e.origemZ, e.def.velocidade * 1.2, dt, ctx, false);
        const am = ctx.amostrarMundo(e.x, e.z);
        const solo = am ? (am.ehAgua ? (am.alturaAgua ?? Math.max(am.altura, 0)) : am.altura) : 0;
        e.y += (solo + e.alturaVoo - e.y) * Math.min(1, dt * 1.8);
        e.modoAnim = 'fly';
        return;
      }
    }

    if (e.def.comportamento === 'hostil') {
      const npcProximo4 = this.buscarNpcAlvoParaMonstro(e, ctx, RAIO_PRIORIDADE_NPC_MONSTRO);
      if (npcProximo4) {
        e.ataqueEmAndamento = false;
        this.atacarNpcComMonstro(e, npcProximo4, ctx, dt, true);
        return;
      }
    }

    const raioDetVoo = ctx.furtividadeJogador ? e.def.raioDeteccao * 0.5 : e.def.raioDeteccao;
    if (e.estadoHostil === 'patrulha' && !ctx.jogadorMorto && dJ <= raioDetVoo && e.cooldownReagressao <= 0) {
      e.estadoHostil = 'perseguindo';
      e.tempoSemAcertarGolpe = 0;
      ctx.onSomCriatura?.({
        fase: 'combate',
        tipo: e.def.id,
        uid: e.uid,
        x: e.x,
        z: e.z,
        distancia: dJ,
      });
    }

    if (e.estadoHostil === 'perseguindo') {
      e.tempoSemAcertarGolpe += dt;
      const tempoMax = e.def.tempoDesistenciaSeg ?? TEMPO_DESISTENCIA_PADRAO;
      if (ctx.jogadorMorto || e.tempoSemAcertarGolpe >= tempoMax || (dJ > e.def.raioDeteccao * 2.2 && e.tempoProvocado <= 0)) {
        e.estadoHostil = 'retornando';
        e.cooldownReagressao = COOLDOWN_REAGRESSAO_SEG;
        e.tempoSemAcertarGolpe = 0;
        e.tempoProvocado = 0;
        return;
      }

      const distMinHover = e.def.id === 'diabrete' ? 2.1 : 1.6;
      if (dJ > distMinHover) {
        this.moverEmDirecao(e, ctx.jogadorX, ctx.jogadorZ, e.def.velocidadePerseguicao, dt, ctx, false);
      }
      const alvoY = dJ < 7.0 ? ctx.jogadorY + 0.55 : ctx.jogadorY + 2.8;
      e.y += (alvoY - e.y) * Math.min(1, dt * (dJ < 7.0 ? 4.2 : 2.5));
      e.modoAnim = dJ < 7.0 ? 'swoop' : 'fly';

      if (e.ataqueEmAndamento) {
        e.ataqueProgresso += dt / Math.max(0.2, e.ataqueDuracao);
        const angAlvo = Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
        e.yaw = aproximarAngulo(e.yaw, angAlvo, dt * 6.0);
        e.modoAnim = 'atk';
        if (!e.ataqueJaAcertou && !ctx.jogadorMorto && this.cooldownGlobalDano <= 0) {
          const escVoo = this.obterEscalaEfetiva(e);
          // ctx.jogadorY é a altura dos pés; avaliarColisaoArmaMonstro subtrai 0.5, então +1.35 alinha ao centro do tronco (+0.85).
          const hit = avaliarColisaoArmaMonstro({
            monstroX: e.x,
            monstroY: e.y,
            monstroZ: e.z,
            monstroYaw: e.yaw,
            escala: escVoo,
            alcanceArma: e.def.raioAtaque,
            progressoAnim: e.ataqueProgresso,
            jogadorX: ctx.jogadorX,
            jogadorY: ctx.jogadorY + 1.35,
            jogadorZ: ctx.jogadorZ,
            golpeDiagonal: CRIATURAS_GOLPE_DIAGONAL.has(e.def.id),
          });
          const acertouVoo =
            hit.acertou ||
            (hit.emJanelaAtiva &&
              dJ <= e.def.raioAtaque + 0.35 &&
              Math.abs(e.y - (ctx.jogadorY + 0.85)) <= 1.85);
          if (acertouVoo) {
            e.ataqueJaAcertou = true;
            e.tempoSemAcertarGolpe = 0;
            this.cooldownGlobalDano = COOLDOWN_DANO_JOGADOR;
            ctx.onDanoJogador(this.calcularDanoAtaque(e), e.nomeChefe ?? e.def.nome);
          }
        }
        if (e.ataqueProgresso >= 1) {
          e.ataqueEmAndamento = false;
        }
      } else if (dJ <= e.def.raioAtaque && e.cooldownAtaque <= 0) {
        e.cooldownAtaque = e.def.cooldownAtaque;
        e.ataqueEmAndamento = true;
        e.ataqueDuracao = 0.65;
        e.ataqueProgresso = 0;
        e.ataqueJaAcertou = false;
        e.tempoAtaqueAnim = 0.65;
        e.modoAnim = 'atk';
        ctx.onSomCriatura?.({
          fase: 'combate',
          tipo: e.def.id,
          uid: e.uid,
          x: e.x,
          z: e.z,
          distancia: dJ,
        });
      }
      return;
    }

    // Patrulha aérea ao redor do território inicial
    e.anguloVoo += dt * 0.48;
    const tx = e.origemX + Math.cos(e.anguloVoo) * 11;
    const tz = e.origemZ + Math.sin(e.anguloVoo) * 11;
    this.moverEmDirecao(e, tx, tz, e.def.velocidade, dt, ctx, false);
    const am = ctx.amostrarMundo(e.x, e.z);
    const solo = am ? am.altura : 0;
    e.y += (solo + e.alturaVoo - e.y) * Math.min(1, dt * 1.5);
    e.modoAnim = 'fly';
  }

  /**
   * Enxada 3D do agricultor presa DIRETAMENTE na mão direita (joint handR), então acompanha
   * 100% o braço em qualquer animação. O cabo atravessa a mão e a lâmina (a parte que vai
   * na terra) fica na ponta, perpendicular ao cabo e apontando para baixo (-Y) durante o
   * movimento de capinar.
   */
  private anexarEnxada3D(e: EntidadeAtiva): void {
    const grp = criarMalhaEnxadaMao();
    const mao = e.inst.root.getObjectByName('handR');
    if (mao) {
      grp.position.set(0, -0.02, 0);
      grp.rotation.set(0, 0, 0);
      mao.add(grp);
    } else {
      grp.position.set(0.3, 0.78, 0.1);
      e.inst.root.add(grp);
    }
  }

  /** Liga ou desliga o ponto de exclamação amarelo piscando sobre o NPC de Missão de Evento da vila principal. */
  definirExclamacaoMissao(ativa: boolean): void {
    this.definirExclamacaoMissaoVila('principal', ativa);
  }

  /** Liga ou desliga o ponto de exclamação amarelo para uma vila específica ('principal' | 'outra'). */
  definirExclamacaoMissaoVila(vilaId: string, ativa: boolean): void {
    if (vilaId === 'principal') {
      this.exclamacaoMissaoAtiva = ativa;
    }
    this.exclamacaoMissaoPorVila.set(vilaId, ativa);
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      const eVila = e.vilaId ?? (e.ehNpcOutraVila ? 'outra' : 'principal');
      if (e.ehNpcMissaoEvento && eVila === vilaId && e.marcadorExclamacao) {
        const mostrarOutra = Boolean(e.ehNpcOutraVila && this.exclamacaoOutraVilaAtiva);
        e.marcadorExclamacao.visible = (ativa || mostrarOutra) && !e.dormindoNaCasa;
      }
    }
  }

  /** Liga ou desliga o indicador sobre o destinatário da segunda vila distante. */
  definirExclamacaoOutraVila(ativa: boolean): void {
    this.exclamacaoOutraVilaAtiva = ativa;
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (e.ehNpcOutraVila && e.marcadorExclamacao) {
        const missaoOutra = this.exclamacaoMissaoPorVila.get('outra') ?? false;
        e.marcadorExclamacao.visible = (ativa || (Boolean(e.ehNpcMissaoEvento) && missaoOutra)) && !e.dormindoNaCasa;
      }
    }
  }

  /** Define qual plantação está pronta para o agricultor oferecer trabalho de colheita (ou null). */
  definirPlantacaoProntaAgricultorVila(vilaId: string, plantacaoId: string | null): void {
    this.plantacaoProntaPorVila.set(vilaId, plantacaoId);
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (e.papelVila !== 'agricultor') continue;
      const eVila = e.vilaId ?? 'principal';
      if (eVila !== vilaId) continue;
      if (e.marcadorExclamacao && !plantacaoId) {
        e.marcadorExclamacao.visible = false;
      }
    }
  }

  /**
   * Sincroniza moradores mortos já repostos, guardas (dia/noite conforme o nível)
   * e NPCs ajudantes especialistas de uma vila.
   */
  sincronizarNivelVila(
    vilaId: string,
    vila: VilaHexagonal,
    nivel: number,
    ajudantes: readonly EstadoAjudanteVila[],
    mortosNpcChaves: ReadonlySet<string>,
    hora: number,
    amostrarMundo: (sx: number, sz: number) => InfoAmostraMundoCriatura | null,
    usarSombras: boolean,
  ): void {
    if (!vila.ativa) return;

    const setMortosVila = new Set(mortosNpcChaves);
    this.mortosNpcChavesPorVila.set(vilaId, setMortosVila);

    // 0. Garante que NPCs ainda pendentes do prazo de 2 dias não permaneçam ativos/enfileirados (ex.: ao recarregar save)
    if (setMortosVila.size > 0) {
      for (let i = this.entidades.length - 1; i >= 0; i--) {
        const e = this.entidades[i];
        const eVila = e.vilaId ?? (e.ehNpcOutraVila ? 'outra' : 'principal');
        if (!e.morrendo && eVila === vilaId && e.npcChave && setMortosVila.has(e.npcChave)) {
          this.removerEntidade(i);
        }
      }
      this.filaAldeia = this.filaAldeia.filter((f) => {
        const fVila = f.vilaId ?? (f.ehNpcOutraVila ? 'outra' : 'principal');
        return !(fVila === vilaId && f.npcChave && setMortosVila.has(f.npcChave));
      });
    }

    // 1. Reposição de moradores base Nível 1 quando o prazo de 2 dias termina
    if (vilaId === 'principal' && this.aldeiaPopulada) {
      const base = criarMoradoresVilaNivel1();
      for (const m of base) {
        const chave = `${vilaId}:morador:${m.indice}`;
        if (setMortosVila.has(chave)) continue;
        const jaExiste =
          this.entidades.some((e) => e.npcChave === chave) ||
          this.filaAldeia.some((f) => f.npcChave === chave);
        if (jaExiste) continue;
        const casa = vila.casas[m.casaIdx] ?? vila.casas[0];
        const ang = (m.indice / base.length) * Math.PI * 2 + 0.2;
        let rx = casa ? casa.portaX : vila.centroX + Math.cos(ang) * 5.0;
        let rz = casa ? casa.portaZ : vila.centroZ + Math.sin(ang) * 5.0;
        if (m.papel === 'vendedor' && casa) {
          rx = casa.interiorX;
          rz = casa.interiorZ;
        } else if (m.papel === 'guarda') {
          rx = vila.centroX + 14.4;
          rz = vila.centroZ;
        } else if (m.papel === 'agricultor' && vila.celulasHorta.length > 0) {
          const cel = vila.celulasHorta[m.indice % vila.celulasHorta.length];
          rx = cel.x;
          rz = cel.z;
        } else if (m.papel === 'condutor_animal') {
          rx = vila.centroX + Math.cos(ang) * 11.0;
          rz = vila.centroZ + Math.sin(ang) * 11.0;
        }
        const ehNpcMissaoEvento = m.papel === 'morador' && m.indice === 8;
        if (ehNpcMissaoEvento && casa) {
          const angLado = casa.yaw + Math.PI * 0.35;
          rx = casa.portaX + Math.sin(angLado) * 1.15;
          rz = casa.portaZ + Math.cos(angLado) * 1.15;
        }
        const am = amostrarMundo(rx, rz);
        const ent = this.criarEntidade(m.modelo, rx, rz, am ? am.altura : vila.alturaBase, true, usarSombras);
        ent.npcChave = chave;
        ent.vilaId = vilaId;
        ent.papelVila = m.papel;
        ent.casaVilaIdx = m.casaIdx;
        ent.anguloPasseioVila = ang;
        if (m.papel === 'guarda') ent.turnoGuarda = 'noite';
        if (m.papel === 'agricultor') {
          this.anexarEnxada3D(ent);
          ent.hortaCelulaIdx = m.casaIdx * 7;
        }
        if (ehNpcMissaoEvento) {
          ent.ehNpcMissaoEvento = true;
          ent.origemX = rx;
          ent.origemZ = rz;
          const marcador = this.criarMarcadorExclamacao3D(0xfacc15);
          ent.inst.root.add(marcador);
          ent.marcadorExclamacao = marcador;
          marcador.visible = this.exclamacaoMissaoPorVila.get('principal') ?? this.exclamacaoMissaoAtiva;
        }
      }
    } else if (vilaId !== 'principal' && (this.vilasPopuladasSet.has(vilaId) || (vilaId === 'outra' && this.outraVilaPopulada))) {
      const totalBase = Math.max(1, Math.min(4, vila.casas.length));
      for (let i = 0; i < totalBase; i++) {
        const chave = `${vilaId}:morador:${i}`;
        if (setMortosVila.has(chave)) continue;
        const jaExiste =
          this.entidades.some((e) => e.npcChave === chave) ||
          this.filaAldeia.some((f) => f.npcChave === chave);
        if (jaExiste) continue;
        const c = vila.casas[i] ?? vila.casas[0];
        const rx = c ? c.portaX : vila.centroX + 3.5;
        const rz = c ? c.portaZ : vila.centroZ + 3.5;
        const am = amostrarMundo(rx, rz);
        const modelo = i === 0 ? 'aldeao' : i % 2 === 0 ? 'aldeao' : 'aldea';
        const ent = this.criarEntidade(modelo, rx, rz, am ? am.altura : vila.alturaBase, true, usarSombras);
        ent.npcChave = chave;
        ent.vilaId = vilaId;
        ent.ehNpcOutraVila = vilaId === 'outra';
        ent.casaVilaIdx = Math.min(i, Math.max(0, vila.casas.length - 1));
        ent.origemX = rx;
        ent.origemZ = rz;
        if (c) ent.yaw = c.yaw;
        if (i === 0) {
          ent.ehNpcMissaoEvento = true;
          const marcador = this.criarMarcadorExclamacao3D(0xfacc15);
          ent.inst.root.add(marcador);
          ent.marcadorExclamacao = marcador;
          marcador.visible =
            (vilaId === 'outra' && this.exclamacaoOutraVilaAtiva) ||
            (this.exclamacaoMissaoPorVila.get(vilaId) ?? true);
        }
      }
    }

    // 2. Guardas esperados pelo nível da vila (Nível 3: +1 dia; Nível 5: 2 dia e 3 noite)
    const { dia: qtdDia, noite: qtdNoite } = contarGuardasEsperadosPorNivel(nivel);
    const garantirGuarda = (chave: string, turno: 'dia' | 'noite', idxOrdem: number) => {
      if (mortosNpcChaves.has(chave)) return;
      const jaExiste =
        this.entidades.some((e) => e.npcChave === chave) ||
        this.filaAldeia.some((f) => f.npcChave === chave);
      if (jaExiste) return;
      const ang = (idxOrdem * 1.9 + (turno === 'dia' ? 0.5 : 2.1)) % (Math.PI * 2);
      const r = vila.temMuretaNivel8 && vila.raioMureta > 0 ? Math.max(11, vila.raioMureta - 2.5) : 14.4;
      const gx = vila.centroX + Math.cos(ang) * r;
      const gz = vila.centroZ + Math.sin(ang) * r;
      const am = amostrarMundo(gx, gz);
      const ent = this.criarEntidade('guarda', gx, gz, am ? am.altura : vila.alturaBase, true, usarSombras);
      ent.npcChave = chave;
      ent.vilaId = vilaId;
      ent.papelVila = 'guarda';
      ent.turnoGuarda = turno;
      ent.casaVilaIdx = Math.min(1 + idxOrdem, Math.max(0, vila.casas.length - 1));
      ent.alvoX = gx;
      ent.alvoZ = gz;
    };

    for (let k = 0; k < qtdDia; k++) {
      garantirGuarda(`${vilaId}:guarda_dia:${k}`, 'dia', k);
    }
    for (let k = 1; k < qtdNoite; k++) {
      garantirGuarda(`${vilaId}:guarda_noite:${k}`, 'noite', k);
    }

    // 3. Ajudantes especialistas
    this.sincronizarAjudantesVila(
      vilaId,
      vila,
      ajudantes,
      hora,
      amostrarMundo,
      usarSombras,
      mortosNpcChaves,
    );
  }

  /** Sincroniza os NPCs ajudantes desbloqueados nos níveis 3, 4, 6 e 7 de uma vila. */
  sincronizarAjudantesVila(
    vilaId: string,
    vila: VilaHexagonal,
    ajudantes: readonly EstadoAjudanteVila[],
    hora: number,
    amostrarMundo: (sx: number, sz: number) => InfoAmostraMundoCriatura | null,
    usarSombras: boolean,
    mortosNpcChaves?: ReadonlySet<string>,
  ): void {
    if (!vila.ativa) return;
    for (let idx = 0; idx < ajudantes.length; idx++) {
      const aj = ajudantes[idx];
      const chaveAj = chaveNpcAjudante(vilaId, aj.id);
      if (mortosNpcChaves?.has(chaveAj)) continue;

      let ent = this.entidades.find(
        (e) => e.ehNpcAjudante && e.ajudanteId === aj.id && (e.vilaId ?? 'principal') === vilaId,
      );
      if (!ent) {
        const ang = 0.8 + aj.slotIdx * 1.45;
        const sx = vila.centroX + Math.cos(ang) * 4.4;
        const sz = vila.centroZ + Math.sin(ang) * 4.4;
        const am = amostrarMundo(sx, sz);
        const y0 = am ? am.altura : vila.alturaBase;
        ent = this.criarEntidade(
          aj.slotIdx % 2 === 0 ? 'aldeao' : 'aldea',
          sx,
          sz,
          y0,
          true,
          usarSombras,
        );
        ent.ehNpcAjudante = true;
        ent.ajudanteId = aj.id;
        ent.especialidadeAjudante = aj.especialidade;
        ent.npcChave = chaveAj;
        ent.vilaId = vilaId;
        ent.papelVila = 'morador';
        ent.casaVilaIdx = Math.min(Math.max(1, 1 + aj.slotIdx), Math.max(0, vila.casas.length - 1));
        ent.origemX = sx;
        ent.origemZ = sz;
        ent.alvoX = sx;
        ent.alvoZ = sz;
        ent.hortaCelulaIdx = aj.slotIdx * 7;
        ent.fornoAlvoIdx = 0;

        const tri = this.criarMarcadorTrianguloVerde3D();
        ent.inst.root.add(tri);
        ent.marcadorExclamacao = tri;

        const pa = criarMalhaPaMao();
        const mao = ent.inst.root.getObjectByName('handR');
        if (mao) {
          pa.position.set(0, -0.02, 0);
          mao.add(pa);
        } else {
          pa.position.set(0.3, 0.78, 0.1);
          ent.inst.root.add(pa);
        }
        pa.visible = false;
        ent.paAnexada = pa;
      }

      const mudouTarefa = ent.tarefaAjudante !== aj.tarefa;
      const mudouEsp = ent.especialidadeAjudante !== aj.especialidade;
      const temFornoNaVila = vila.fornosVila.length > 0;
      ent.especialidadeAjudante = aj.especialidade;
      ent.tarefaAjudante = aj.tarefa;
      ent.temFornoVila = temFornoNaVila;
      ent.mostrarTrianguloAjudante = deveMostrarTrianguloVerdeAjudante(aj, hora, temFornoNaVila);

      const ehEspecialistaAuto = aj.especialidade !== 'versatil';
      const temTrabalhoVisivel =
        aj.especialidade === 'construtor_tijolos'
          ? temFornoNaVila
          : ehEspecialistaAuto || aj.tarefa !== null;
      const chaveIcone: string | null = ehEspecialistaAuto
        ? aj.especialidade
        : aj.tarefa;

      if (ent.paAnexada) {
        const periodo = obterPeriodoDiaAjudante(hora);
        ent.paAnexada.visible =
          aj.tarefa === 'terra_seca' ||
          (aj.especialidade === 'construtor_tijolos' && temFornoNaVila && periodo === 'tarde');
      }

      if (mudouTarefa || mudouEsp || (chaveIcone !== null && !ent.marcadorRecursoSprite)) {
        if (ent.marcadorRecursoSprite) {
          ent.inst.root.remove(ent.marcadorRecursoSprite);
          ent.marcadorRecursoSprite.material.dispose();
          ent.marcadorRecursoSprite = undefined;
        }
        if (chaveIcone) {
          const sprite = this.criarSpriteIconeRecurso3D(chaveIcone);
          ent.inst.root.add(sprite);
          ent.marcadorRecursoSprite = sprite;
        }
        if (aj.tarefa !== 'terra_seca' && aj.especialidade !== 'construtor_tijolos') {
          ent.alvoAguaX = undefined;
          ent.alvoAguaZ = undefined;
        }
      }

      if (ent.marcadorExclamacao) {
        ent.marcadorExclamacao.visible = Boolean(ent.mostrarTrianguloAjudante) && !ent.dormindoNaCasa;
      }
      if (ent.marcadorRecursoSprite) {
        ent.marcadorRecursoSprite.visible = temTrabalhoVisivel && !ent.dormindoNaCasa;
      }
    }
  }

  /** Busca uma ovelha viva na mira para poda com tesoura de lã. */
  buscarOvelhaAlvo(
    orig: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist = 3.8,
  ): { uid: number; comLa: boolean; x: number; y: number; z: number; dist: number } | null {
    let melhor: { uid: number; comLa: boolean; x: number; y: number; z: number; dist: number } | null = null;
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (e.def.id !== 'ovelha' || e.vida <= 0 || !e.inst.root.visible) continue;
      const tHit = intersecarSegmentoCilindroVertical(
        orig,
        {
          x: orig.x + dir.x * maxDist,
          y: orig.y + dir.y * maxDist,
          z: orig.z + dir.z * maxDist,
        },
        0.22,
        {
          x: e.x,
          y: e.y,
          z: e.z,
          raio: Math.max(0.55, e.raioCorpo + 0.18),
          altura: Math.max(1.1, e.alturaCorpo * e.def.escala * 0.65),
        },
      );
      const dist = tHit !== null ? tHit * maxDist : null;
      if (dist !== null && (!melhor || dist < melhor.dist)) {
        melhor = { uid: e.uid, comLa: e.comLa !== false, x: e.x, y: e.y, z: e.z, dist };
      }
    }
    return melhor;
  }

  /** Poda a lã de uma ovelha, alternando seu modelo 3D imediatamente para o estado sem lã. */
  tosquiarOvelha(
    uid: number,
    horasNoMundo: number,
  ): { ok: boolean; qtdLa: number; x: number; y: number; z: number } {
    const e = this.entidades.find((item) => item.uid === uid);
    if (!e || e.def.id !== 'ovelha' || e.vida <= 0 || e.comLa === false) {
      return { ok: false, qtdLa: 0, x: 0, y: 0, z: 0 };
    }
    e.comLa = false;
    e.horaTosquia = horasNoMundo;
    e.inst.definirLa?.(false);
    const qtdLa = 2 + Math.floor(Math.random() * 2); // 2 a 3 lãs por poda
    return { ok: true, qtdLa, x: e.x, y: e.y + 0.6, z: e.z };
  }

  /** Busca o monstro hostil na mira para exibir vida aproximada com Olho do Caçador. */
  buscarMonstroAlvo(
    orig: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist = 14,
  ): { uid: number; nome: string; vida: number; vidaMax: number; dist: number } | null {
    let melhor: { uid: number; nome: string; vida: number; vidaMax: number; dist: number } | null = null;
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      const ehNecroHostil = Boolean(e.ehNpcNecromante && e.necromanteHostil);
      if (
        e.vida <= 0 ||
        e.morrendo ||
        !e.inst.root.visible ||
        e.ehAldeia ||
        e.ehAjudanteEsqueletoJogador ||
        e.ehEsqueletoAmigoNecromante
      ) {
        continue;
      }
      if (!ehNecroHostil && e.def.comportamento !== 'hostil' && !e.corrompidoCristal) {
        continue;
      }
      const tHit = intersecarSegmentoCilindroVertical(
        orig,
        {
          x: orig.x + dir.x * maxDist,
          y: orig.y + dir.y * maxDist,
          z: orig.z + dir.z * maxDist,
        },
        0.28,
        {
          x: e.x,
          y: e.y,
          z: e.z,
          raio: Math.max(0.45, e.raioCorpo + 0.15),
          altura: Math.max(1.2, e.alturaCorpo * this.obterEscalaEfetiva(e)),
        },
      );
      if (tHit === null) continue;
      const dist = tHit * maxDist;
      if (!melhor || dist < melhor.dist) {
        melhor = {
          uid: e.uid,
          nome: e.nomeChefe ?? e.def.nome,
          vida: Math.max(1, Math.round(e.vida)),
          vidaMax: e.vidaMaxChefe ?? e.vidaMax ?? e.def.vida,
          dist,
        };
      }
    }
    return melhor;
  }

  /** Busca um animal terrestre não-hostil na mira para laçar, desamarrar ou cuidar/montar (cavalo). */
  buscarPassivoAlvo(
    orig: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist = 4.2,
  ): {
    uid: number;
    tipo: TipoCriatura;
    nome: string;
    lacado: boolean;
    amarrado: boolean;
    cavaloDomado: boolean;
    cavaloSelado: boolean;
    diasAlimentadoMaca: number;
    ultimoDiaAlimentadoMaca: number | null;
    x: number;
    y: number;
    z: number;
    dist: number;
  } | null {
    let melhor: {
      uid: number;
      tipo: TipoCriatura;
      nome: string;
      lacado: boolean;
      amarrado: boolean;
      cavaloDomado: boolean;
      cavaloSelado: boolean;
      diasAlimentadoMaca: number;
      ultimoDiaAlimentadoMaca: number | null;
      x: number;
      y: number;
      z: number;
      dist: number;
    } | null = null;
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (
        e.vida <= 0 ||
        e.morrendo ||
        !e.inst.root.visible ||
        e.def.comportamento !== 'passivo' ||
        e.def.voa ||
        e.ehAldeia ||
        e.ehCidadeNpc ||
        e.ehAjudanteEsqueletoJogador ||
        e.mestreUid !== undefined
      ) {
        continue;
      }
      const tHit = intersecarSegmentoCilindroVertical(
        orig,
        {
          x: orig.x + dir.x * maxDist,
          y: orig.y + dir.y * maxDist,
          z: orig.z + dir.z * maxDist,
        },
        0.26,
        {
          x: e.x,
          y: e.y,
          z: e.z,
          raio: Math.max(0.55, e.raioCorpo + 0.2),
          altura: Math.max(1.1, e.alturaCorpo * e.def.escala * 0.72),
        },
      );
      const dist = tHit !== null ? tHit * maxDist : null;
      if (dist !== null && (!melhor || dist < melhor.dist)) {
        melhor = {
          uid: e.uid,
          tipo: e.def.id,
          nome: e.def.nome,
          lacado: Boolean(e.lacoJogador),
          amarrado: Boolean(e.ancoraCorda),
          cavaloDomado: Boolean(e.cavaloDomado),
          cavaloSelado: Boolean(e.cavaloSelado),
          diasAlimentadoMaca: e.diasAlimentadoMaca ?? 0,
          ultimoDiaAlimentadoMaca: e.ultimoDiaAlimentadoMaca ?? null,
          x: e.x,
          y: e.y,
          z: e.z,
          dist,
        };
      }
    }
    return melhor;
  }

  obterAnimalLacadoPeloJogador(): { uid: number; tipo: TipoCriatura; nome: string } | null {
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (e.lacoJogador && e.vida > 0 && !e.morrendo) {
        return { uid: e.uid, tipo: e.def.id, nome: e.def.nome };
      }
    }
    return null;
  }

  private limparCordaEntidade(e: EntidadeAtiva): void {
    e.lacoJogador = false;
    e.ancoraCorda = undefined;
    if (e.cordaMesh) {
      this.grupo.remove(e.cordaMesh);
      e.cordaMesh.geometry.dispose();
      (e.cordaMesh.material as THREE.Material).dispose();
      e.cordaMesh = undefined;
    }
  }

  soltarLacoJogador(): boolean {
    let soltou = false;
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (e.lacoJogador) {
        this.limparCordaEntidade(e);
        soltou = true;
      }
    }
    return soltou;
  }

  lacarAnimalPeloJogador(uid: number): { ok: boolean; nome: string } {
    const e = this.entidades.find((item) => item.uid === uid);
    if (
      !e ||
      e.vida <= 0 ||
      e.morrendo ||
      e.def.comportamento !== 'passivo' ||
      e.def.voa ||
      e.ehAjudanteEsqueletoJogador ||
      e.mestreUid !== undefined
    ) {
      return { ok: false, nome: '' };
    }
    this.soltarLacoJogador();
    e.ancoraCorda = undefined;
    e.lacoJogador = true;
    e.tempoFuga = 0;
    e.seguindoMestre = false;
    e.ultXSeguidor = e.x;
    e.ultZSeguidor = e.z;
    if (!e.cordaMesh) {
      e.cordaMesh = this.criarCorda3D();
      this.grupo.add(e.cordaMesh);
    }
    return { ok: true, nome: e.def.nome };
  }

  prenderAnimalLacadoEm(
    ax: number,
    ay: number,
    az: number,
  ): { ok: boolean; uid: number; nome: string } {
    const e = this.entidades.find((item) => item.lacoJogador && item.vida > 0 && !item.morrendo);
    if (!e) return { ok: false, uid: 0, nome: '' };
    e.lacoJogador = false;
    e.ancoraCorda = { x: ax, y: ay, z: az };
    e.tempoFuga = 0;
    if (!e.cordaMesh) {
      e.cordaMesh = this.criarCorda3D();
      this.grupo.add(e.cordaMesh);
    }
    return { ok: true, uid: e.uid, nome: e.def.nome };
  }

  desamarrarAnimal(uid: number): { ok: boolean; nome: string } {
    const e = this.entidades.find((item) => item.uid === uid);
    if (!e || (!e.ancoraCorda && !e.lacoJogador)) {
      return { ok: false, nome: '' };
    }
    const nome = e.def.nome;
    this.limparCordaEntidade(e);
    return { ok: true, nome };
  }

  private montarEstadoCavalo(e: EntidadeAtiva): EstadoCavaloDados {
    return {
      uid: e.uid,
      id: e.cavaloId ?? `cav_${e.uid}`,
      x: e.x,
      y: e.y,
      z: e.z,
      yaw: e.yaw,
      amarrado: Boolean(e.ancoraCorda),
      ancoraX: e.ancoraCorda?.x,
      ancoraY: e.ancoraCorda?.y,
      ancoraZ: e.ancoraCorda?.z,
      diasAlimentadoMaca: e.diasAlimentadoMaca ?? 0,
      ultimoDiaAlimentadoMaca: e.ultimoDiaAlimentadoMaca ?? null,
      domado: Boolean(e.cavaloDomado),
      selado: Boolean(e.cavaloSelado),
      energia: typeof e.cavaloEnergia === 'number' ? e.cavaloEnergia : 100,
    };
  }

  obterEstadoCavalo(uid: number): EstadoCavaloDados | null {
    const e = this.entidades.find(
      (item) => item.uid === uid && item.def.id === 'cavalo' && item.vida > 0 && !item.morrendo,
    );
    return e ? this.montarEstadoCavalo(e) : null;
  }

  atualizarEstadoCavalo(dados: EstadoCavaloDados): boolean {
    const e = this.entidades.find(
      (item) => item.uid === dados.uid && item.def.id === 'cavalo' && item.vida > 0 && !item.morrendo,
    );
    if (!e) return false;
    e.cavaloId = dados.id;
    e.diasAlimentadoMaca = dados.diasAlimentadoMaca;
    e.ultimoDiaAlimentadoMaca = dados.ultimoDiaAlimentadoMaca;
    e.cavaloDomado = dados.domado;
    e.cavaloSelado = dados.selado;
    if (typeof dados.energia === 'number' && Number.isFinite(dados.energia)) {
      e.cavaloEnergia = Math.max(0, Math.min(100, dados.energia));
    }
    e.inst.definirSelado?.(dados.selado);
    if (!dados.amarrado && (e.ancoraCorda || e.lacoJogador)) {
      this.limparCordaEntidade(e);
    }
    return true;
  }

  removerCavaloPorUid(uid: number): EstadoCavaloDados | null {
    const idx = this.entidades.findIndex(
      (item) => item.uid === uid && item.def.id === 'cavalo' && item.vida > 0 && !item.morrendo,
    );
    if (idx < 0) return null;
    const estado = this.montarEstadoCavalo(this.entidades[idx]);
    this.removerEntidade(idx);
    return {
      ...estado,
      amarrado: false,
      ancoraX: undefined,
      ancoraY: undefined,
      ancoraZ: undefined,
    };
  }

  spawnarCavaloPersistido(
    dados: {
      id?: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      ancoraCorda?: { x: number; y: number; z: number };
      diasAlimentadoMaca: number;
      ultimoDiaAlimentadoMaca: number | null;
      domado: boolean;
      selado: boolean;
      energia?: number;
    },
    usarSombras: boolean,
  ): number {
    const e = this.criarEntidade('cavalo', dados.x, dados.z, dados.y, false, usarSombras);
    e.cavaloId = dados.id || e.cavaloId;
    e.yaw = dados.yaw;
    e.inst.root.rotation.y = dados.yaw;
    e.origemX = dados.x;
    e.origemZ = dados.z;
    e.alvoX = dados.x;
    e.alvoZ = dados.z;
    e.diasAlimentadoMaca = Math.max(0, dados.diasAlimentadoMaca ?? 0);
    e.ultimoDiaAlimentadoMaca = dados.ultimoDiaAlimentadoMaca ?? null;
    e.cavaloDomado = Boolean(dados.domado);
    e.cavaloSelado = Boolean(dados.selado);
    e.cavaloEnergia =
      typeof dados.energia === 'number' && Number.isFinite(dados.energia)
        ? Math.max(0, Math.min(100, dados.energia))
        : 100;
    e.inst.definirSelado?.(Boolean(dados.selado));
    if (dados.ancoraCorda) {
      e.ancoraCorda = { ...dados.ancoraCorda };
      e.cordaMesh = this.criarCorda3D();
      this.grupo.add(e.cordaMesh);
    }
    return e.uid;
  }

  exportarCavalosPersistidos(offX: number, offZ: number): EstadoCavaloSalvo[] {
    const out: EstadoCavaloSalvo[] = [];
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (e.vida <= 0 || e.morrendo || !ehCavaloProtegido(e)) continue;
      out.push({
        id: e.cavaloId ?? `cav_${e.uid}`,
        mundoX: e.x - offX,
        y: e.y,
        mundoZ: e.z - offZ,
        yaw: e.yaw,
        amarrado: Boolean(e.ancoraCorda),
        ancoraMundoX: e.ancoraCorda ? e.ancoraCorda.x - offX : undefined,
        ancoraMundoY: e.ancoraCorda ? e.ancoraCorda.y : undefined,
        ancoraMundoZ: e.ancoraCorda ? e.ancoraCorda.z - offZ : undefined,
        diasAlimentadoMaca: e.diasAlimentadoMaca ?? 0,
        ultimoDiaAlimentadoMaca: e.ultimoDiaAlimentadoMaca ?? null,
        domado: Boolean(e.cavaloDomado),
        selado: Boolean(e.cavaloSelado),
        energia: typeof e.cavaloEnergia === 'number' ? e.cavaloEnergia : 100,
      });
    }
    return out;
  }

  restaurarCavalosPersistidos(
    lista: EstadoCavaloSalvo[],
    offX: number,
    offZ: number,
    amostrarMundo: (sx: number, sz: number) => InfoAmostraMundoCriatura | null,
    usarSombras: boolean,
  ): void {
    for (let i = this.entidades.length - 1; i >= 0; i--) {
      if (ehCavaloProtegido(this.entidades[i])) {
        this.removerEntidade(i);
      }
    }
    for (const c of lista) {
      const cx = c.mundoX + offX;
      const cz = c.mundoZ + offZ;
      const am = amostrarMundo(cx, cz);
      const y = am && Number.isFinite(am.altura) ? am.altura : c.y;
      const ancoraCorda =
        c.amarrado &&
        typeof c.ancoraMundoX === 'number' &&
        typeof c.ancoraMundoY === 'number' &&
        typeof c.ancoraMundoZ === 'number'
          ? {
              x: c.ancoraMundoX + offX,
              y: c.ancoraMundoY,
              z: c.ancoraMundoZ + offZ,
            }
          : undefined;
      this.spawnarCavaloPersistido(
        {
          id: c.id,
          x: cx,
          y,
          z: cz,
          yaw: c.yaw ?? 0,
          ancoraCorda,
          diasAlimentadoMaca: c.diasAlimentadoMaca ?? 0,
          ultimoDiaAlimentadoMaca: c.ultimoDiaAlimentadoMaca ?? null,
          domado: Boolean(c.domado),
          selado: Boolean(c.selado),
          energia: typeof c.energia === 'number' ? c.energia : 100,
        },
        usarSombras,
      );
    }
  }

  /** Lista animais de porte médio vivos e soltos dentro de um raio (para armadilha de gaiola). */
  listarAnimaisMediosProximos(
    cx: number,
    cz: number,
    raio: number,
  ): Array<{ uid: number; tipo: TipoCriatura; x: number; z: number }> {
    const out: Array<{ uid: number; tipo: TipoCriatura; x: number; z: number }> = [];
    const r2 = raio * raio;
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (
        e.vida <= 0 ||
        e.morrendo ||
        e.ehAldeia ||
        e.ehAjudanteEsqueletoJogador ||
        e.corrompidoCristal ||
        e.lacoJogador ||
        e.ancoraCorda ||
        e.mestreUid !== undefined
      ) {
        continue;
      }
      if (!ehAnimalMedioCapturavel(e.def.id)) continue;
      const dx = e.x - cx;
      const dz = e.z - cz;
      if (dx * dx + dz * dz <= r2) {
        out.push({ uid: e.uid, tipo: e.def.id, x: e.x, z: e.z });
      }
    }
    return out;
  }

  removerCriaturaPorUid(uid: number): boolean {
    const idx = this.entidades.findIndex((e) => e.uid === uid);
    if (idx < 0) return false;
    this.removerEntidade(idx);
    return true;
  }

  /** Verifica se o jogador está mirando no NPC de Missão, de resgate/escolta, da outra vila, ajudante, agricultor, vendedor da cidade ou necromante. */
  buscarNpcMissaoAlvo(
    orig: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist = 4.5,
  ):
    | { tipo: 'npc_missao_evento'; vilaId: string; dist: number }
    | {
        tipo: 'npc_escolta_missao';
        vilaId: string;
        missaoId: string;
        nome: string;
        estado: 'esperando' | 'seguindo';
        vida: number;
        vidaMax: number;
        destinoNome: string;
        dist: number;
      }
    | { tipo: 'npc_outra_vila'; vilaId: string; dist: number }
    | { tipo: 'npc_ajudante'; vilaId: string; ajudanteId: string; dist: number }
    | { tipo: 'npc_agricultor'; vilaId: string; dist: number }
    | { tipo: 'vendedor_cidade'; cidadeId: string; cidadeNome: string; dist: number }
    | { tipo: 'npc_necromante'; casaId: string; dist: number }
    | { tipo: 'mercador_amaldicoado'; vilaId: string; dist: number }
    | { tipo: 'forasteiro_lobisomem'; vilaId: string; dist: number }
    | { tipo: 'npc_pista_lobisomem'; vilaId: string; dist: number }
    | null {
    let melhor:
      | { tipo: 'npc_missao_evento'; vilaId: string; dist: number }
      | {
          tipo: 'npc_escolta_missao';
          vilaId: string;
          missaoId: string;
          nome: string;
          estado: 'esperando' | 'seguindo';
          vida: number;
          vidaMax: number;
          destinoNome: string;
          dist: number;
        }
      | { tipo: 'npc_outra_vila'; vilaId: string; dist: number }
      | { tipo: 'npc_ajudante'; vilaId: string; ajudanteId: string; dist: number }
      | { tipo: 'npc_agricultor'; vilaId: string; dist: number }
      | { tipo: 'vendedor_cidade'; cidadeId: string; cidadeNome: string; dist: number }
      | { tipo: 'npc_necromante'; casaId: string; dist: number }
      | { tipo: 'mercador_amaldicoado'; vilaId: string; dist: number }
      | { tipo: 'forasteiro_lobisomem'; vilaId: string; dist: number }
      | { tipo: 'npc_pista_lobisomem'; vilaId: string; dist: number }
      | null = null;
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      const ehEscolta = Boolean(e.ehNpcEscoltaMissao && e.escoltaMissaoId && e.vida > 0);
      const ehAgric = e.papelVila === 'agricultor';
      const ehVendCid = Boolean(e.ehVendedorCidade);
      const ehMercAmal = Boolean(e.ehMercadorAmaldicoado && e.vida > 0);
      const ehForast = Boolean(e.ehForasteiroLobisomem && e.vida > 0);
      const ehPistaMorador = Boolean(e.ehPistaMoradorLobisomem && e.vida > 0);
      const ehNecro = Boolean(
        e.ehNpcNecromante &&
          !e.necromanteHostil &&
          e.vida > 0 &&
          !this.casasNecromanteHostis.has(e.casaNecromanteId ?? 'necromante_0'),
      );
      if (
        !ehEscolta &&
        !e.ehNpcMissaoEvento &&
        !e.ehNpcOutraVila &&
        !e.ehNpcAjudante &&
        !ehAgric &&
        !ehVendCid &&
        !ehMercAmal &&
        !ehForast &&
        !ehPistaMorador &&
        !ehNecro
      ) {
        continue;
      }
      if (e.dormindoNaCasa || !e.inst.root.visible) continue;
      const tHit = intersecarSegmentoCilindroVertical(
        orig,
        {
          x: orig.x + dir.x * maxDist,
          y: orig.y + dir.y * maxDist,
          z: orig.z + dir.z * maxDist,
        },
        0.18,
        {
          x: e.x,
          y: e.y,
          z: e.z,
          raio: Math.max(0.65, e.raioCorpo + 0.25),
          altura: Math.max(1.9, e.alturaCorpo * e.def.escala + 0.3),
        },
      );
      const dist = tHit !== null ? tHit * maxDist : null;
      if (dist !== null && (!melhor || dist < melhor.dist)) {
        if (ehEscolta && e.escoltaMissaoId) {
          melhor = {
            tipo: 'npc_escolta_missao',
            vilaId: e.escoltaVilaId ?? 'principal',
            missaoId: e.escoltaMissaoId,
            nome: e.escoltaNome ?? 'Viajante',
            estado: e.escoltaEstado ?? 'esperando',
            vida: Math.max(0, Math.round(e.vida)),
            vidaMax: Math.max(1, Math.round(e.vidaMax)),
            destinoNome: e.escoltaDestinoNome ?? 'Vila',
            dist,
          };
        } else if (ehForast) {
          melhor = {
            tipo: 'forasteiro_lobisomem',
            vilaId: e.vilaId ?? 'principal',
            dist,
          };
        } else if (ehPistaMorador) {
          melhor = {
            tipo: 'npc_pista_lobisomem',
            vilaId: e.vilaId ?? 'principal',
            dist,
          };
        } else if (ehMercAmal) {
          melhor = {
            tipo: 'mercador_amaldicoado',
            vilaId: e.vilaId ?? 'principal',
            dist,
          };
        } else if (ehNecro) {
          melhor = {
            tipo: 'npc_necromante',
            casaId: e.casaNecromanteId ?? 'necromante_0',
            dist,
          };
        } else if (ehVendCid && e.cidadeId) {
          melhor = {
            tipo: 'vendedor_cidade',
            cidadeId: e.cidadeId,
            cidadeNome: e.cidadeNome ?? 'Cidade Murada',
            dist,
          };
        } else if (e.ehNpcAjudante && e.ajudanteId) {
          melhor = {
            tipo: 'npc_ajudante',
            vilaId: e.vilaId ?? 'principal',
            ajudanteId: e.ajudanteId,
            dist,
          };
        } else if (e.ehNpcOutraVila) {
          melhor = {
            tipo: 'npc_outra_vila',
            vilaId: e.vilaId ?? 'outra',
            dist,
          };
        } else if (e.ehNpcMissaoEvento) {
          melhor = {
            tipo: 'npc_missao_evento',
            vilaId: e.vilaId ?? 'principal',
            dist,
          };
        } else if (ehAgric) {
          melhor = {
            tipo: 'npc_agricultor',
            vilaId: e.vilaId ?? 'principal',
            dist,
          };
        }
      }
    }
    return melhor;
  }

  private garantirMarcadorBravo(e: EntidadeAtiva): THREE.Group {
    if (e.marcadorBravo) return e.marcadorBravo;
    const grp = this.criarMarcadorBravo3D();
    e.inst.root.add(grp);
    e.marcadorBravo = grp;
    return grp;
  }

  /**
   * Ao bater na vaca do fazendeiro (animal da vila), o dono (condutor_animal)
   * — ou o agricultor mais próximo se o dono não estiver disponível — fica bravo
   * e vai até o jogador para revidar o golpe.
   */
  private reagirAgressaoVacaFazendeiro(vaca: EntidadeAtiva): boolean {
    if (vaca.def.id !== 'vaca' || (!vaca.ehAldeia && vaca.mestreUid === undefined)) {
      return false;
    }
    const vilaIdVaca = vaca.vilaId ?? 'principal';
    let fazendeiro =
      vaca.mestreUid !== undefined
        ? this.entidades.find((o) => o.uid === vaca.mestreUid && o.vida > 0)
        : undefined;

    if (!fazendeiro) {
      let melhorDist = Infinity;
      for (const o of this.entidades) {
        if (o.vida <= 0 || !o.ehAldeia) continue;
        if ((o.vilaId ?? 'principal') !== vilaIdVaca) continue;
        if (o.papelVila !== 'condutor_animal' && o.papelVila !== 'agricultor') continue;
        const d = Math.hypot(o.x - vaca.x, o.z - vaca.z);
        if (d < melhorDist) {
          melhorDist = d;
          fazendeiro = o;
        }
      }
    }

    let reagiu = false;
    if (fazendeiro) {
      fazendeiro.dormindoNaCasa = false;
      fazendeiro.inst.root.visible = true;
      fazendeiro.ataqueUnicoPendente = true;
      this.garantirMarcadorBravo(fazendeiro).visible = true;
      reagiu = true;
    }

    if (vaca.vida <= 0) {
      for (const o of this.entidades) {
        if (o === fazendeiro || o.vida <= 0 || !o.ehAldeia) continue;
        if ((o.vilaId ?? 'principal') !== vilaIdVaca) continue;
        if (o.papelVila === 'condutor_animal' || o.papelVila === 'agricultor') {
          o.dormindoNaCasa = false;
          o.inst.root.visible = true;
          o.ataqueUnicoPendente = true;
          this.garantirMarcadorBravo(o).visible = true;
          reagiu = true;
        }
      }
    }

    return reagiu;
  }

  /**
   * Reage ao furto de 1 vegetal na horta da vila:
   * - Se nenhum aldeão acordado viu (raio 28m): sem punição.
   * - Até 3 furtos: aldeão mais próximo mostra sinal de bravo e ataca o jogador 1 vez.
   * - Mais de 3 furtos: os dois agricultores E o guarda entram em modo combate contínuo.
   */
  registrarFurtoVegetalVila(
    vilaId: string,
    jogadorX: number,
    jogadorZ: number,
    furtosAtuais: number,
  ): { viu: boolean; modoCombate: boolean; nomeAtacante?: string } {
    let testemunhaMaisProxima: EntidadeAtiva | null = null;
    let menorDist = Infinity;

    for (const e of this.entidades) {
      if (!e.ehAldeia || e.dormindoNaCasa || !e.inst.root.visible) continue;
      if (e.def.comportamento !== 'aldeao' && e.def.comportamento !== 'guarda') continue;
      const eVila = e.vilaId ?? 'principal';
      if (eVila !== vilaId) continue;
      const d = Math.hypot(e.x - jogadorX, e.z - jogadorZ);
      if (d <= 28 && d < menorDist) {
        menorDist = d;
        testemunhaMaisProxima = e;
      }
    }

    if (!testemunhaMaisProxima) {
      return { viu: false, modoCombate: false };
    }

    if (furtosAtuais > 3) {
      this.furiaVilaId = vilaId;
      for (const e of this.entidades) {
        if (!e.ehAldeia) continue;
        const eVila = e.vilaId ?? 'principal';
        if (eVila !== vilaId) continue;
        if (e.papelVila === 'agricultor' || e.def.comportamento === 'guarda') {
          e.dormindoNaCasa = false;
          e.inst.root.visible = true;
          e.furiaVila = true;
          e.ataqueUnicoPendente = false;
          const m = this.garantirMarcadorBravo(e);
          m.visible = true;
        }
      }
      return { viu: true, modoCombate: true, nomeAtacante: 'Agricultores e Guarda' };
    }

    testemunhaMaisProxima.ataqueUnicoPendente = true;
    const m = this.garantirMarcadorBravo(testemunhaMaisProxima);
    m.visible = true;
    return {
      viu: true,
      modoCombate: false,
      nomeAtacante: testemunhaMaisProxima.def.nome,
    };
  }

  /** Encerra o modo combate da vila e limpa todos os sinais de raiva. */
  encerrarCombateVila(): void {
    this.furiaVilaId = null;
    for (const e of this.entidades) {
      e.furiaVila = false;
      e.ataqueUnicoPendente = false;
      if (e.marcadorBravo) e.marcadorBravo.visible = false;
    }
  }

  /** Garante o spawn/respawn silencioso do grupo de inimigos de uma Missão de Evento dentro/próximo à área laranja. */
  spawnarGrupoMissao(
    tipo: TipoCriatura,
    quantidade: number,
    centroX: number,
    centroZ: number,
    amostrarMundo: (sx: number, sz: number) => InfoAmostraMundoCriatura | null,
    usarSombras: boolean,
    missaoId?: string,
    buffChefe?: { nomeProprio: string; multVida: number; multDano: number; multEscala: number },
    acompanhante?: { tipo: TipoCriatura; qtd: number },
  ): { criados: number; terrenoCarregado: boolean } {
    // Conta quantas criaturas vivas de missão desse tipo já estão naquela área
    let existentes = 0;
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (!e.ehCriaturaMissao || e.vida <= 0) continue;
      if (missaoId && e.missaoId && e.missaoId !== missaoId) continue;
      const mesmoTipo = e.def.id === tipo || (tipo === 'goblin' && e.def.id === 'goblin_neve');
      if (!mesmoTipo) continue;
      if (Math.hypot(e.x - centroX, e.z - centroZ) <= 42) existentes++;
    }
    const faltam = Math.max(0, quantidade - existentes);
    const amCentro = amostrarMundo(centroX, centroZ);
    if (faltam === 0) {
      return { criados: 0, terrenoCarregado: Boolean(amCentro) };
    }
    let criados = 0;
    let algumTerrenoCarregado = Boolean(amCentro);
    for (let k = 0; k < faltam; k++) {
      let sx = centroX;
      let sz = centroZ;
      let altura = 0;
      let achou = false;
      for (let t = 0; t < 20; t++) {
        const ang = ((k + t * 0.37) / Math.max(1, faltam)) * Math.PI * 2 + Math.random() * 0.5;
        const r = 2.5 + (t % 5) * 2.4 + Math.random() * 2.0;
        const cx = centroX + Math.cos(ang) * r;
        const cz = centroZ + Math.sin(ang) * r;
        const am = amostrarMundo(cx, cz);
        if (am && Number.isFinite(am.altura) && am.altura >= LIMITE_QUEDA_ABISMO_CRIATURA) {
          algumTerrenoCarregado = true;
          if (!am.ehAgua) {
            sx = cx;
            sz = cz;
            altura = am.altura;
            achou = true;
            break;
          }
        }
      }
      if (!achou) {
        if (
          amCentro &&
          Number.isFinite(amCentro.altura) &&
          amCentro.altura >= LIMITE_QUEDA_ABISMO_CRIATURA
        ) {
          altura = amCentro.altura;
          achou = true;
        }
      }
      if (!achou) continue;

      const ent = this.criarEntidade(tipo, sx, sz, altura, false, usarSombras);
      ent.ehCriaturaMissao = true;
      ent.missaoId = missaoId;
      if (buffChefe && k === 0) {
        ent.nomeChefe = buffChefe.nomeProprio;
        ent.vidaMaxChefe = calcularVidaMaximaCriatura(ent.def.vida, {
          multVidaZona: ent.multVidaZona,
          multVidaChefe: buffChefe.multVida,
        });
        ent.vidaMax = ent.vidaMaxChefe;
        ent.vida = ent.vidaMax;
        ent.multDanoChefe = buffChefe.multDano;
        ent.multEscalaChefe = buffChefe.multEscala;
        ent.inst.root.scale.setScalar(this.obterEscalaEfetiva(ent));
        ent.raioCorpo = calcularRaioCorpo(ent.def) * buffChefe.multEscala;
      }
      ent.origemX = centroX;
      ent.origemZ = centroZ;
      ent.ultSecoX = sx;
      ent.ultSecoZ = sz;
      ent.alvoX = sx;
      ent.alvoZ = sz;
      criados++;
    }
    if (criados > 0 && acompanhante && acompanhante.qtd > 0) {
      this.spawnarGrupoMissao(
        acompanhante.tipo,
        acompanhante.qtd,
        centroX,
        centroZ,
        amostrarMundo,
        usarSombras,
        missaoId ? missaoId + '_acomp' : undefined,
      );
    }
    return { criados, terrenoCarregado: algumTerrenoCarregado };
  }

  /** Garante o spawn de um NPC de missão de resgate/escolta em local caminhável (superfície ou caverna). */
  spawnarNpcEscolta(params: {
    vilaId: string;
    missaoId: string;
    nome: string;
    sx: number;
    sz: number;
    yInicial?: number;
    vida: number;
    vidaMax: number;
    estado: 'esperando' | 'seguindo';
    destinoNome: string;
    ehCaverna?: boolean;
    cavernaId?: string;
    amostrarMundo: (sx: number, sz: number, yRef?: number) => InfoAmostraMundoCriatura | null;
    deslocarForaColisao?: (sx: number, y: number, sz: number) => [number, number];
    usarSombras: boolean;
  }): boolean {
    for (let i = 0; i < this.entidades.length; i++) {
      const ex = this.entidades[i];
      if (ex.ehNpcEscoltaMissao && ex.escoltaMissaoId === params.missaoId && ex.vida > 0) {
        // Nunca regride de 'seguindo' de volta para 'esperando' em sincronizacoes atrasadas
        if (ex.escoltaEstado !== 'seguindo' || params.estado === 'seguindo') {
          ex.escoltaEstado = params.estado;
        }
        ex.escoltaNome = params.nome;
        ex.escoltaDestinoNome = params.destinoNome;
        if (ex.marcadorExclamacao) {
          ex.marcadorExclamacao.visible = ex.escoltaEstado === 'esperando';
        }
        return true;
      }
    }

    let spawnX = params.sx;
    let spawnZ = params.sz;
    let spawnY = params.yInicial ?? 1.5;
    let achou = false;

    const raios = params.ehCaverna
      ? [0, 1.5, 2.8, 4.0]
      : params.estado === 'seguindo'
        ? [0, 1.1, 2.0]
        : [2.4, 3.6, 4.8, 0, 1.4, 6.0, 8.0];
    outer: for (let rIdx = 0; rIdx < raios.length; rIdx++) {
      const r = raios[rIdx];
      const passos = r === 0 ? 1 : 8;
      for (let p = 0; p < passos; p++) {
        const ang = (p / passos) * Math.PI * 2 + 0.4;
        let cx = params.sx + Math.cos(ang) * r;
        let cz = params.sz + Math.sin(ang) * r;
        const am = params.amostrarMundo(cx, cz, params.yInicial);
        if (!am || !Number.isFinite(am.altura) || am.altura < LIMITE_QUEDA_ABISMO_CRIATURA) {
          continue;
        }
        if (am.ehAgua) continue;
        let cy = am.altura;
        if (params.deslocarForaColisao) {
          const [rx, rz] = params.deslocarForaColisao(cx, cy, cz);
          const amRes = params.amostrarMundo(rx, rz, params.yInicial);
          if (amRes && !amRes.ehAgua && Number.isFinite(amRes.altura)) {
            cx = rx;
            cz = rz;
            cy = amRes.altura;
          }
        }
        spawnX = cx;
        spawnZ = cz;
        spawnY = cy;
        achou = true;
        break outer;
      }
    }

    if (!achou) {
      if (params.ehCaverna && typeof params.yInicial === 'number' && Number.isFinite(params.yInicial)) {
        spawnY = params.yInicial;
        achou = true;
      } else {
        const amFallback = params.amostrarMundo(params.sx, params.sz, params.yInicial);
        if (amFallback && Number.isFinite(amFallback.altura)) {
          spawnY = amFallback.altura;
          achou = true;
        }
      }
    }
    if (!achou) return false;

    const primeiroNome = params.nome.split(/[\s,]+/)[0]?.toLowerCase() ?? '';
    const tipoNpc: TipoCriatura =
      primeiroNome === 'lívia' ||
      primeiroNome === 'livia' ||
      primeiroNome === 'bela' ||
      primeiroNome === 'clara' ||
      primeiroNome === 'sara' ||
      primeiroNome === 'helena'
        ? 'aldea'
        : 'aldeao';

    const ent = this.criarEntidade(tipoNpc, spawnX, spawnZ, spawnY, true, params.usarSombras);
    ent.ehAldeia = true;
    ent.ehNpcEscoltaMissao = true;
    ent.escoltaMissaoId = params.missaoId;
    ent.escoltaVilaId = params.vilaId;
    ent.escoltaNome = params.nome;
    ent.escoltaEstado = params.estado;
    ent.escoltaDestinoNome = params.destinoNome;
    ent.vilaId = params.vilaId;
    ent.ehCriaturaCaverna = Boolean(params.ehCaverna);
    ent.cavernaId = params.cavernaId;
    ent.vidaMax = Math.max(1, params.vidaMax);
    ent.vida = Math.max(1, Math.min(ent.vidaMax, params.vida));
    ent.y = spawnY;
    ent.ySoloCache = spawnY;
    ent.origemX = spawnX;
    ent.origemZ = spawnZ;
    ent.alvoX = spawnX;
    ent.alvoZ = spawnZ;
    ent.ultSecoX = spawnX;
    ent.ultSecoZ = spawnZ;
    ent.ultSoloX = spawnX;
    ent.ultSoloZ = spawnZ;

    const marcador = this.criarMarcadorExclamacao3D(0xa855f7);
    ent.inst.root.add(marcador);
    ent.marcadorExclamacao = marcador;
    marcador.visible = params.estado === 'esperando';
    return true;
  }

  iniciarSeguimentoNpcEscolta(missaoId: string): boolean {
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (e.ehNpcEscoltaMissao && e.escoltaMissaoId === missaoId && e.vida > 0) {
        e.escoltaEstado = 'seguindo';
        if (e.marcadorExclamacao) e.marcadorExclamacao.visible = false;
        return true;
      }
    }
    return false;
  }

  removerNpcEscoltaPorMissao(missaoId: string): void {
    for (let i = this.entidades.length - 1; i >= 0; i--) {
      const e = this.entidades[i];
      if (e.ehNpcEscoltaMissao && e.escoltaMissaoId === missaoId) {
        this.removerEntidade(i);
      }
    }
  }

  temNpcEscoltaAtivo(missaoId: string): boolean {
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (e.ehNpcEscoltaMissao && e.escoltaMissaoId === missaoId) {
        return true;
      }
    }
    return false;
  }

  emitirEstadoNpcEscolta(
    callback: (item: { vilaId: string; missaoId: string; sx: number; sz: number; vida: number }) => void,
  ): void {
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (!e.ehNpcEscoltaMissao || !e.escoltaMissaoId) continue;
      if (e.escoltaEstado !== 'seguindo' && e.vida > 0) continue;
      callback({
        vilaId: e.escoltaVilaId ?? 'principal',
        missaoId: e.escoltaMissaoId,
        sx: e.x,
        sz: e.z,
        vida: Math.max(0, e.vida),
      });
    }
  }

  /** Popula a segunda vila distante (compatibilidade com missão de mensagem). */
  popularOutraVila(
    vila: VilaHexagonal,
    amostrarMundo: (sx: number, sz: number) => InfoAmostraMundoCriatura | null,
    usarSombras: boolean,
  ): void {
    this.popularVilaRemota('outra', vila, amostrarMundo, usarSombras);
  }

  /** Popula qualquer uma das vilas distribuídas pelo mundo com NPC de missão + moradores básicos. */
  popularVilaRemota(
    vilaId: string,
    vila: VilaHexagonal,
    amostrarMundo: (sx: number, sz: number) => InfoAmostraMundoCriatura | null,
    usarSombras: boolean,
  ): void {
    if (!vila.ativa || this.vilasPopuladasSet.has(vilaId)) return;
    if (vilaId === 'outra' && this.outraVilaPopulada) return;
    this.vilasPopuladasSet.add(vilaId);
    if (vilaId === 'outra') this.outraVilaPopulada = true;

    const mortosVila = this.mortosNpcChavesPorVila.get(vilaId);
    const chaveDestinatario = `${vilaId}:morador:0`;
    if (!mortosVila?.has(chaveDestinatario)) {
      const casa0 = vila.casas[0];
      const rx = casa0 ? casa0.portaX : vila.centroX + 3.5;
      const rz = casa0 ? casa0.portaZ : vila.centroZ + 3.5;
      const am0 = amostrarMundo(rx, rz);
      const y0 = am0 ? am0.altura : vila.alturaBase;

      const destinatario = this.criarEntidade('aldeao', rx, rz, y0, true, usarSombras);
      destinatario.ehNpcOutraVila = vilaId === 'outra';
      destinatario.ehNpcMissaoEvento = true;
      destinatario.npcChave = chaveDestinatario;
      destinatario.vilaId = vilaId;
      destinatario.casaVilaIdx = 0;
      destinatario.origemX = rx;
      destinatario.origemZ = rz;
      const marcador = this.criarMarcadorExclamacao3D(0xfacc15);
      destinatario.inst.root.add(marcador);
      destinatario.marcadorExclamacao = marcador;
      marcador.visible =
        (vilaId === 'outra' && this.exclamacaoOutraVilaAtiva) ||
        (this.exclamacaoMissaoPorVila.get(vilaId) ?? true);
    }

    // Adiciona moradores estáticos nas portas das outras casas para dar vida à vila
    for (let i = 1; i < Math.min(4, vila.casas.length); i++) {
      const chaveMorador = `${vilaId}:morador:${i}`;
      if (mortosVila?.has(chaveMorador)) continue;
      const c = vila.casas[i];
      const am = amostrarMundo(c.portaX, c.portaZ);
      const ent = this.criarEntidade(
        i % 2 === 0 ? 'aldeao' : 'aldea',
        c.portaX,
        c.portaZ,
        am ? am.altura : vila.alturaBase,
        true,
        usarSombras,
      );
      ent.ehNpcOutraVila = vilaId === 'outra';
      ent.npcChave = chaveMorador;
      ent.vilaId = vilaId;
      ent.casaVilaIdx = i;
      ent.origemX = c.portaX;
      ent.origemZ = c.portaZ;
      ent.yaw = c.yaw;
    }
  }

  /**
   * Popula os inimigos residentes de uma caverna (lobos, esqueletos, lobisomens,
   * slimes e slimes sombrios) nos pontos determinísticos das 4 salas internas.
   */
  popularCaverna(
    caverna: CavernaPlanejada,
    offsetCenaX: number,
    offsetCenaZ: number,
    usarSombras: boolean,
  ): number {
    if (!caverna || !caverna.inimigos || caverna.inimigos.length === 0) return 0;
    if (this.cavernasPopuladasSet.has(caverna.id)) return 0;
    this.cavernasPopuladasSet.add(caverna.id);

    let criados = 0;
    for (let i = 0; i < caverna.inimigos.length; i++) {
      const sp = caverna.inimigos[i];
      const sx = sp.gx + offsetCenaX;
      const sz = sp.gz + offsetCenaZ;
      const ent = this.criarEntidade(sp.tipo, sx, sz, sp.pisoY, false, usarSombras);
      ent.ehCriaturaCaverna = true;
      ent.cavernaId = caverna.id;
      ent.y = sp.pisoY;
      ent.ySoloCache = sp.pisoY;
      ent.origemX = sx;
      ent.origemZ = sz;
      ent.alvoX = sx;
      ent.alvoZ = sz;
      ent.ultSecoX = sx;
      ent.ultSecoZ = sz;
      ent.ultSoloX = sx;
      ent.ultSoloZ = sz;
      ent.yaw = Math.random() * Math.PI * 2;
      ent.inst.root.position.set(sx, sp.pisoY, sz);
      criados++;
    }
    return criados;
  }

  /**
   * Popula uma cidade murada:
   *  - Cidades habitadas (3): 2 guardas parados na entrada, 2 guardas parados na estrada da porta do castelo,
   *    6 guardas patrulhando, 10 aldeões andando (5 mulheres + 5 homens) e 1 vendedor na loja.
   *    Também registra a cidade como zona segura livre de monstros.
   *  - 4ª cidade especial desabitada: ZERO guardas/aldeões/vendedor e 18 esqueletos dentro da cidade.
   */
  popularCidadeMurada(
    info: InfoCidadeMapa,
    plano: PlanoCidadeMurada,
    offsetCenaX: number,
    offsetCenaZ: number,
    amostrarMundo: (sx: number, sz: number) => InfoAmostraMundoCriatura | null,
    usarSombras: boolean,
  ): void {
    if (this.cidadesPopuladasSet.has(info.cidadeId)) return;
    this.cidadesPopuladasSet.add(info.cidadeId);

    const cxCena = info.mundoX + offsetCenaX;
    const czCena = info.mundoZ + offsetCenaZ;
    const paraCena = (mx: number, mz: number) => ({
      x: mx + offsetCenaX,
      z: mz + offsetCenaZ,
    });
    const alturaEm = (sx: number, sz: number, fallback: number): number => {
      const am = amostrarMundo(sx, sz);
      return am && !am.ehAgua && Number.isFinite(am.altura) ? am.altura : fallback;
    };

    const ehSecoValido = (sx: number, sz: number): boolean => {
      const am = amostrarMundo(sx, sz);
      return Boolean(am && !am.ehAgua && Number.isFinite(am.altura));
    };

    const rotasNpcs = gerarRotasNpcsCidadeMurada(
      info,
      plano,
      (mx, mz) => ehSecoValido(mx + offsetCenaX, mz + offsetCenaZ),
      6,
      10,
    );
    const pontosPatrulha = rotasNpcs.pontosGerais.map((p) => paraCena(p.x, p.z));

    // 4ª CIDADE ESPECIAL TOTALMENTE DESABITADA: cheia de esqueletos (18 >= 15)
    if (info.ehDesabitada) {
      const qtdEsqueletos = 18;
      let criados = 0;
      const usados: Array<{ x: number; z: number }> = [];

      const tentarCriarEsqueleto = (sx: number, sz: number, fallbackY: number): boolean => {
        if (!ehSecoValido(sx, sz)) return false;
        for (let u = 0; u < usados.length; u++) {
          if (Math.hypot(sx - usados[u].x, sz - usados[u].z) < 3.0) return false;
        }
        const y = alturaEm(sx, sz, fallbackY);
        const esq = this.criarEntidade('esqueleto', sx, sz, y, false, usarSombras);
        esq.ehEsqueletoCidade = true;
        esq.cidadeId = info.cidadeId;
        esq.cidadeCentroX = cxCena;
        esq.cidadeCentroZ = czCena;
        esq.cidadeRaioPatrulha = Math.max(22, info.raioMedio * 0.78);
        esq.origemX = sx;
        esq.origemZ = sz;
        esq.alvoX = sx;
        esq.alvoZ = sz;
        esq.yaw = Math.random() * Math.PI * 2;
        usados.push({ x: sx, z: sz });
        criados++;
        return true;
      };

      // Distribui primeiro nos pontos planejados da cidade (estradas, praça, platôs)
      for (let i = 0; i < pontosPatrulha.length && criados < qtdEsqueletos; i++) {
        const pt = pontosPatrulha[i];
        tentarCriarEsqueleto(
          pt.x + (Math.random() - 0.5) * 2.2,
          pt.z + (Math.random() - 0.5) * 2.2,
          info.alturaBase,
        );
      }
      // Completa até 18 espalhando em anel dentro da muralha
      for (let tent = 0; tent < 120 && criados < qtdEsqueletos; tent++) {
        const ang = (tent * 2.399963) + Math.random() * 0.4;
        const r = 6 + ((tent * 7.3) % Math.max(12, info.raioMedio * 0.72));
        tentarCriarEsqueleto(cxCena + Math.cos(ang) * r, czCena + Math.sin(ang) * r, info.alturaBase);
      }
      // Garantia final: se terreno difícil reduziu contagem, relaxa distância mínima
      for (let tent = 0; tent < 40 && criados < qtdEsqueletos; tent++) {
        const pt = pontosPatrulha[tent % pontosPatrulha.length];
        const sx = pt.x + (Math.random() - 0.5) * 4;
        const sz = pt.z + (Math.random() - 0.5) * 4;
        const y = alturaEm(sx, sz, info.alturaBase);
        const esq = this.criarEntidade('esqueleto', sx, sz, y, false, usarSombras);
        esq.ehEsqueletoCidade = true;
        esq.cidadeId = info.cidadeId;
        esq.cidadeCentroX = cxCena;
        esq.cidadeCentroZ = czCena;
        esq.cidadeRaioPatrulha = Math.max(22, info.raioMedio * 0.78);
        esq.origemX = sx;
        esq.origemZ = sz;
        esq.alvoX = sx;
        esq.alvoZ = sz;
        criados++;
      }
      return;
    }

    // CIDADE HABITADA: registra zona segura contra todos os monstros
    this.registrarCidadeSegura(info.cidadeId, cxCena, czCena, info.raioMedio + 14);

    // Direção de saída do portão (do centro para fora)
    const dirPortaoX = plano.portao.mundoX - info.mundoX;
    const dirPortaoZ = plano.portao.mundoZ - info.mundoZ;
    const normPortao = Math.hypot(dirPortaoX, dirPortaoZ) || 1;
    const outX = dirPortaoX / normPortao;
    const outZ = dirPortaoZ / normPortao;
    const latX = -outZ;
    const latZ = outX;
    const yawForaPortao = Math.atan2(outX, outZ);

    const criarGuardaCidade = (
      sx: number,
      sz: number,
      fallbackY: number,
      estatico: boolean,
      yawFixo?: number,
      rotaPontos?: Array<{ x: number; z: number }>,
    ): void => {
      const y = alturaEm(sx, sz, fallbackY);
      const ptsRota = rotaPontos && rotaPontos.length > 0 ? rotaPontos : pontosPatrulha;
      const g = this.criarEntidade('guarda', sx, sz, y, true, usarSombras);
      g.ehCidadeNpc = true;
      g.ehGuardaEstaticoCidade = estatico;
      g.cidadeId = info.cidadeId;
      g.cidadeNome = info.nome;
      g.cidadeCentroX = cxCena;
      g.cidadeCentroZ = czCena;
      g.cidadeRaioPatrulha = Math.max(24, info.raioMedio * 0.85);
      g.cidadePontosPatrulha = ptsRota;
      g.cidadePatrulhaIdx = 0;
      g.cidadePausaRestante = estatico ? 0 : Math.random() * 1.8;
      g.tempoDecisao = 14 + Math.random() * 6;
      g.origemX = sx;
      g.origemZ = sz;
      if (!estatico && ptsRota.length > 1) {
        g.cidadePatrulhaIdx = 1 % ptsRota.length;
        g.alvoX = ptsRota[g.cidadePatrulhaIdx].x;
        g.alvoZ = ptsRota[g.cidadePatrulhaIdx].z;
      } else {
        g.alvoX = sx;
        g.alvoZ = sz;
      }
      g.yawFixo = yawFixo;
      if (yawFixo !== undefined) g.yaw = yawFixo;
    };

    // 1) 2 guardas parados na entrada da cidade (ladeando o portão pelo lado de dentro/limiar)
    const gateCena = paraCena(plano.portao.mundoX, plano.portao.mundoZ);
    for (const lado of [-1, 1]) {
      const gx = gateCena.x - outX * 2.2 + latX * lado * 2.1;
      const gz = gateCena.z - outZ * 2.2 + latZ * lado * 2.1;
      criarGuardaCidade(gx, gz, plano.portao.yBase, true, yawForaPortao);
    }

    // 2) 2 guardas parados na estrada da porta do castelo
    if (plano.casarao) {
      const castCena = paraCena(plano.casarao.mundoX, plano.casarao.mundoZ);
      const fX = Math.sin(plano.casarao.yaw);
      const fZ = Math.cos(plano.casarao.yaw);
      const lX = -fZ;
      const lZ = fX;
      for (const lado of [-1, 1]) {
        const gx = castCena.x + fX * 6.8 + lX * lado * 2.4;
        const gz = castCena.z + fZ * 6.8 + lZ * lado * 2.4;
        criarGuardaCidade(gx, gz, plano.casarao.altura, true, plano.casarao.yaw);
      }
    }

    // 3) 6 guardas patrulhando setores distintos ao longo de toda a cidade e muralhas
    for (let i = 0; i < 6; i++) {
      const rota = rotasNpcs.guardas[i];
      const inicioCena = rota ? paraCena(rota.inicio.x, rota.inicio.z) : pontosPatrulha[i % pontosPatrulha.length];
      const pontosCena = rota
        ? rota.pontos.map((p) => paraCena(p.x, p.z))
        : pontosPatrulha;
      criarGuardaCidade(
        inicioCena.x,
        inicioCena.z,
        info.alturaBase,
        false,
        undefined,
        pontosCena,
      );
    }

    // 4) 10 aldeões espalhados por bairros distintos da cidade: 5 mulheres ('aldea') + 5 homens ('aldeao')
    for (let i = 0; i < 10; i++) {
      const modelo: TipoCriatura = i < 5 ? 'aldea' : 'aldeao';
      const rota = rotasNpcs.aldeoes[i];
      const inicioCena = rota ? paraCena(rota.inicio.x, rota.inicio.z) : pontosPatrulha[i % pontosPatrulha.length];
      const pontosCena = rota
        ? rota.pontos.map((p) => paraCena(p.x, p.z))
        : pontosPatrulha;
      const ax = inicioCena.x;
      const az = inicioCena.z;
      const y = alturaEm(ax, az, info.alturaBase);
      const ald = this.criarEntidade(modelo, ax, az, y, true, usarSombras);
      ald.ehCidadeNpc = true;
      ald.cidadeId = info.cidadeId;
      ald.cidadeNome = info.nome;
      ald.cidadeCentroX = cxCena;
      ald.cidadeCentroZ = czCena;
      ald.cidadeRaioPatrulha = Math.max(24, info.raioMedio * 0.85);
      ald.cidadePontosPatrulha = pontosCena;
      ald.cidadePatrulhaIdx = 1 % pontosCena.length;
      ald.cidadePausaRestante = Math.random() * 2.5;
      ald.tempoDecisao = 14 + Math.random() * 6;
      ald.origemX = ax;
      ald.origemZ = az;
      const proxPt = pontosCena[ald.cidadePatrulhaIdx];
      ald.alvoX = proxPt.x;
      ald.alvoZ = proxPt.z;
    }

    // 5) 1 vendedor na loja (logo na frente da porta da loja para interação imediata)
    const loja = plano.loja;
    if (loja) {
      const lCena = paraCena(loja.mundoX, loja.mundoZ);
      const fX = Math.sin(loja.yaw);
      const fZ = Math.cos(loja.yaw);
      const vx = lCena.x + fX * 4.4;
      const vz = lCena.z + fZ * 4.4;
      const vy = alturaEm(vx, vz, loja.altura);
      const vend = this.criarEntidade('aldeao', vx, vz, vy, true, usarSombras);
      vend.ehCidadeNpc = true;
      vend.ehVendedorCidade = true;
      vend.cidadeId = info.cidadeId;
      vend.cidadeNome = info.nome;
      vend.origemX = vx;
      vend.origemZ = vz;
      vend.alvoX = vx;
      vend.alvoZ = vz;
      vend.yawFixo = loja.yaw;
      vend.yaw = loja.yaw;
      // Marcador dourado sutil acima do vendedor da cidade para fácil identificação
      const marcadorLoja = this.criarMarcadorExclamacao3D(0xfacc15);
      marcadorLoja.visible = true;
      vend.inst.root.add(marcadorLoja);
      vend.marcadorExclamacao = marcadorLoja;
    }
  }

  private criarMarcadorExclamacao3D(corHex: number): THREE.Group {
    const grp = new THREE.Group();
    grp.position.set(0, 2.55, 0);

    const mat = new THREE.MeshBasicMaterial({
      color: corHex,
      transparent: true,
      opacity: 1,
    });
    const matBorda = new THREE.MeshBasicMaterial({
      color: 0x1a1204,
      transparent: true,
      opacity: 0.9,
    });

    // Barra vertical do '!'
    const barra = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.56, 0.16), mat);
    barra.position.y = 0.34;
    grp.add(barra);

    const barraBorda = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.62, 0.11), matBorda);
    barraBorda.position.set(0, 0.34, -0.02);
    grp.add(barraBorda);

    // Ponto inferior do '!'
    const ponto = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), mat);
    ponto.position.y = -0.08;
    grp.add(ponto);

    const pontoBorda = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.11), matBorda);
    pontoBorda.position.set(0, -0.08, -0.02);
    grp.add(pontoBorda);

    grp.userData.matExclamacao = mat;
    return grp;
  }

  private animarMarcadorExclamacao(grp: THREE.Group, tempo: number): void {
    // Pisca claramente (pulso de opacidade e escala) + flutuação suave
    const pulso = 0.5 + 0.5 * Math.sin(tempo * 7.0);
    grp.position.y = 2.52 + Math.sin(tempo * 3.5) * 0.1;
    grp.rotation.y = tempo * 1.4;
    const escala = 0.92 + pulso * 0.22;
    grp.scale.setScalar(escala);
    const mat = grp.userData.matExclamacao as THREE.MeshBasicMaterial | undefined;
    if (mat) {
      mat.opacity = 0.3 + pulso * 0.7;
    }
  }

  private criarMarcadorTrianguloVerde3D(): THREE.Group {
    const grp = new THREE.Group();
    grp.position.set(0, 2.55, 0);

    const matBorda = new THREE.MeshBasicMaterial({ color: 0x0f3d1e });
    const matVerde = new THREE.MeshBasicMaterial({ color: 0x22c55e });
    const matBranco = new THREE.MeshBasicMaterial({ color: 0xffffff });

    // Triângulo equilátero vertical (CylinderGeometry de 3 lados deitado no eixo X)
    const borda = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.08, 3), matBorda);
    borda.rotation.x = Math.PI * 0.5;
    borda.position.y = 0.06;
    grp.add(borda);

    const tri = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.11, 3), matVerde);
    tri.rotation.x = Math.PI * 0.5;
    tri.position.y = 0.06;
    grp.add(tri);

    // '!' branco visível dos dois lados do triângulo
    const barra = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.25, 0.15), matBranco);
    barra.position.y = 0.09;
    grp.add(barra);

    const ponto = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.15), matBranco);
    ponto.position.y = -0.1;
    grp.add(ponto);

    grp.userData.matTriangulo = matVerde;
    return grp;
  }

  private animarMarcadorTrianguloVerde(grp: THREE.Group, tempo: number, deslocamentoY = 0): void {
    const pulso = 0.5 + 0.5 * Math.sin(tempo * 5.2);
    grp.position.y = 2.58 + deslocamentoY + Math.sin(tempo * 3.2) * 0.08;
    grp.rotation.y = tempo * 1.1;
    grp.scale.setScalar(0.95 + pulso * 0.14);
  }

  private criarMarcadorBravo3D(): THREE.Group {
    const grp = new THREE.Group();
    grp.position.set(0, 2.52, 0);

    const matBorda = new THREE.MeshBasicMaterial({ color: 0x450a0a });
    const matVermelho = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const matBranco = new THREE.MeshBasicMaterial({ color: 0xffffff });

    const fundo = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.09), matBorda);
    fundo.rotation.z = Math.PI * 0.25;
    grp.add(fundo);

    const frente = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.11), matVermelho);
    frente.rotation.z = Math.PI * 0.25;
    grp.add(frente);

    // '!' branco visível dos dois lados + sobrancelhas bravas
    const barra = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.14), matBranco);
    barra.position.y = 0.06;
    grp.add(barra);

    const ponto = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.14), matBranco);
    ponto.position.y = -0.12;
    grp.add(ponto);

    grp.visible = false;
    return grp;
  }

  private animarMarcadorBravo(grp: THREE.Group, tempo: number): void {
    const pulso = 0.5 + 0.5 * Math.sin(tempo * 12);
    grp.position.y = 2.58 + Math.sin(tempo * 7.5) * 0.08;
    grp.rotation.y = tempo * 2.2;
    grp.scale.setScalar(0.96 + pulso * 0.22);
  }

  private executarAtaqueVila(
    e: EntidadeAtiva,
    ctx: ContextoAtualizacaoCriaturas,
    dt: number,
    dano: number,
    alcance: number,
    unico: boolean,
  ): boolean {
    if (ctx.jogadorMorto) return false;
    const dJog = this.moverEmDirecao(e, ctx.jogadorX, ctx.jogadorZ, Math.max(3.1, e.def.velocidade * 1.45), dt, ctx);
    e.modoAnim = 'walk';
    if (dJog <= alcance && e.cooldownAtaque <= 0) {
      e.cooldownAtaque = 1.05;
      e.tempoAtaqueAnim = 0.55;
      const yawAlvo = Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
      e.yaw = yawAlvo;
      if (this.cooldownGlobalDano <= 0) {
        this.cooldownGlobalDano = COOLDOWN_DANO_JOGADOR;
        const nomeAtacante =
          e.papelVila === 'condutor_animal'
            ? 'Fazendeiro'
            : e.papelVila === 'agricultor'
              ? 'Agricultor'
              : e.def.nome;
        ctx.onDanoJogador(dano, nomeAtacante);
        if (unico) {
          e.ataqueUnicoPendente = false;
          if (e.marcadorBravo) e.marcadorBravo.visible = false;
        }
        return true;
      }
      return false;
    }
    return false;
  }

  private obterTexturaIconeRecurso(chave: string): THREE.CanvasTexture {
    const cached = this.cacheTexturasIconeRecurso.get(chave);
    if (cached) return cached;

    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 64, 64);
      ctx.fillStyle = 'rgba(13, 22, 32, 0.9)';
      ctx.beginPath();
      ctx.arc(32, 32, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle =
        chave === 'fazenda' || chave === 'coletor_frutas'
          ? '#4ade80'
          : chave === 'cacador'
            ? '#f87171'
            : chave === 'minerador'
              ? '#60a5fa'
              : '#f5c451';
      ctx.stroke();

      let itemSprite: TipoItemId = 'pedra';
      if (chave === 'fazenda') itemSprite = 'cenoura';
      else if (chave === 'cacador') itemSprite = 'carne_crua';
      else if (chave === 'coletor_frutas') itemSprite = 'amora_roxa';
      else if (chave === 'minerador') itemSprite = 'minerio_ferro';
      else if (chave === 'construtor_tijolos') itemSprite = 'tijolo_argila';
      else itemSprite = chave as TipoItemId;

      ctx.imageSmoothingEnabled = false;
      desenharSpritePixelArtNoCanvas(ctx, itemSprite, 10, 10, 44);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.cacheTexturasIconeRecurso.set(chave, tex);
    return tex;
  }

  private criarSpriteIconeRecurso3D(chave: string): THREE.Sprite {
    const tex = this.obterTexturaIconeRecurso(chave);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(0.76, 0.76, 1);
    sp.position.set(0, 2.55, 0);
    return sp;
  }

  private buscarPontoBeiraRio(
    origemX: number,
    origemZ: number,
    amostrarMundo: (sx: number, sz: number) => InfoAmostraMundoCriatura | null,
    raioMax = 96,
  ): { x: number; z: number } | null {
    for (let r = 8; r <= raioMax; r += 6) {
      const passos = Math.max(12, Math.min(28, Math.floor(r * 0.45)));
      for (let i = 0; i < passos; i++) {
        const ang = (i / passos) * Math.PI * 2;
        const wx = origemX + Math.cos(ang) * r;
        const wz = origemZ + Math.sin(ang) * r;
        const am = amostrarMundo(wx, wz);
        if (!am?.ehAgua) continue;
        // Recua 2.0m para a margem seca da água
        const bx = origemX + Math.cos(ang) * Math.max(3, r - 2.0);
        const bz = origemZ + Math.sin(ang) * Math.max(3, r - 2.0);
        const amB = amostrarMundo(bx, bz);
        if (amB && !amB.ehAgua) {
          return { x: bx, z: bz };
        }
      }
    }
    return null;
  }

  private criarCorda3D(): THREE.Mesh {
    const geo = new THREE.CylinderGeometry(0.025, 0.025, 1.0, 5);
    const mat = new THREE.MeshStandardMaterial({ color: 0xc29b61, roughness: 0.95 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    return mesh;
  }

  private readonly _cordaUp = new THREE.Vector3(0, 1, 0);
  private readonly _cordaDir = new THREE.Vector3();

  private atualizarCordaEntre(corda: THREE.Mesh, ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const dist = Math.max(0.05, Math.hypot(dx, dy, dz));
    corda.position.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
    corda.scale.set(1, dist, 1);
    this._cordaDir.set(dx / dist, dy / dist, dz / dist);
    corda.quaternion.setFromUnitVectors(this._cordaUp, this._cordaDir);
  }

  private atualizarPassivo(e: EntidadeAtiva, ctx: ContextoAtualizacaoCriaturas, dt: number): void {
    if (e.mestreUid !== undefined) {
      const mestre = this.entidades.find((o) => o.uid === e.mestreUid);
      if (mestre) {
        if (mestre.dormindoNaCasa || mestre.emSacrificio) {
          if (e.cordaMesh) e.cordaMesh.visible = false;
          e.modoAnim = 'idle';
          return;
        }
        if (e.def.id !== 'galinha') {
          // Vaca na corda: segue o condutor com zona morta (histerese) e velocidade amortecida,
          // sem oscilar/tremer; anda com a animação normal de caminhada enquanto se move.
          const dxM = mestre.x - e.x;
          const dzM = mestre.z - e.z;
          const angM = Math.atan2(dxM, dzM);
          const d = Math.hypot(dxM, dzM);
          if (!e.seguindoMestre && d > DIST_VACA_COMECAR_SEGUIR) e.seguindoMestre = true;
          let moveu = 0;
          if (e.seguindoMestre) {
            if (d <= DIST_VACA_PARAR_SEGUIR) {
              e.seguindoMestre = false;
            } else {
              // Ponto desejado atrás do condutor, a ~2.1 unidades
              const alvoX = mestre.x - (dxM / Math.max(d, 1e-4)) * 2.1;
              const alvoZ = mestre.z - (dzM / Math.max(d, 1e-4)) * 2.1;
              const velDesejada = Math.min(e.def.velocidade * 1.35, Math.max(0.6, (d - 2.1) * 2.2));
              moveu = this.moverEmDirecao(e, alvoX, alvoZ, velDesejada, dt, ctx);
            }
          }
          const desloc = Math.hypot(e.x - e.ultXSeguidor, e.z - e.ultZSeguidor);
          e.ultXSeguidor = e.x;
          e.ultZSeguidor = e.z;
          const andando = e.seguindoMestre && desloc > dt * 0.25;
          e.yaw = aproximarAngulo(e.yaw, angM, dt * (andando ? 4.0 : 2.5));
          e.modoAnim = andando ? 'walk' : 'idle';
          void moveu;
        } else {
        const d = Math.hypot(mestre.x - e.x, mestre.z - e.z);
        const distAlvo = 1.35;
        if (d > distAlvo) {
          this.moverEmDirecao(e, mestre.x, mestre.z, e.def.velocidade * 1.25, dt, ctx);
          e.modoAnim = 'walk';
        } else {
          const angM = Math.atan2(mestre.x - e.x, mestre.z - e.z);
          e.yaw = aproximarAngulo(e.yaw, angM, dt * 3.0);
          e.modoAnim = mestre.modoAnim === 'semear' ? 'idle' : 'idle';
        }
        }
        if (e.cordaMesh) {
          e.cordaMesh.visible = true;
          const maoX = mestre.x - Math.cos(mestre.yaw) * 0.25 + Math.sin(mestre.yaw) * 0.2;
          const maoZ = mestre.z + Math.sin(mestre.yaw) * 0.25 + Math.cos(mestre.yaw) * 0.2;
          const pescX = e.x + Math.sin(e.yaw) * 0.48;
          const pescZ = e.z + Math.cos(e.yaw) * 0.48;
          this.atualizarCordaEntre(e.cordaMesh, maoX, mestre.y + 0.92, maoZ, pescX, e.y + 0.88, pescZ);
        }
        return;
      }
    }
    if (e.lacoJogador) {
      e.tempoFuga = 0;
      if (ctx.jogadorMorto) {
        this.limparCordaEntidade(e);
      } else {
        const dxJ = ctx.jogadorX - e.x;
        const dzJ = ctx.jogadorZ - e.z;
        const angJ = Math.atan2(dxJ, dzJ);
        const dJ = Math.hypot(dxJ, dzJ);
        if (dJ > 24) {
          const tx = ctx.jogadorX - (dxJ / Math.max(dJ, 1e-4)) * 2.4;
          const tz = ctx.jogadorZ - (dzJ / Math.max(dJ, 1e-4)) * 2.4;
          const amT = ctx.amostrarMundo(tx, tz);
          if (amT && !amT.ehAgua) {
            e.x = tx;
            e.z = tz;
            e.y = amT.altura;
            e.ySoloCache = amT.altura;
          }
        }
        if (!e.seguindoMestre && dJ > 2.65) e.seguindoMestre = true;
        if (e.seguindoMestre) {
          if (dJ <= 2.1) {
            e.seguindoMestre = false;
          } else {
            const alvoX = ctx.jogadorX - (dxJ / Math.max(dJ, 1e-4)) * 2.15;
            const alvoZ = ctx.jogadorZ - (dzJ / Math.max(dJ, 1e-4)) * 2.15;
            const velSeg = Math.max(e.def.velocidadePerseguicao, Math.min(5.2, (dJ - 2.0) * 2.4));
            this.moverEmDirecao(e, alvoX, alvoZ, velSeg, dt, ctx, true);
          }
        }
        const desloc = Math.hypot(e.x - e.ultXSeguidor, e.z - e.ultZSeguidor);
        e.ultXSeguidor = e.x;
        e.ultZSeguidor = e.z;
        const andando = e.seguindoMestre && desloc > dt * 0.2;
        e.yaw = aproximarAngulo(e.yaw, angJ, dt * (andando ? 5.0 : 3.0));
        e.modoAnim = andando ? 'walk' : 'idle';
        if (e.cordaMesh) {
          e.cordaMesh.visible = true;
          const jy = ctx.jogadorYaw ?? 0;
          const maoX = ctx.jogadorX + Math.cos(jy) * 0.24 - Math.sin(jy) * 0.18;
          const maoZ = ctx.jogadorZ - Math.sin(jy) * 0.24 - Math.cos(jy) * 0.18;
          const pescX = e.x + Math.sin(e.yaw) * 0.36;
          const pescZ = e.z + Math.cos(e.yaw) * 0.36;
          this.atualizarCordaEntre(
            e.cordaMesh,
            maoX,
            ctx.jogadorY + 1.15,
            maoZ,
            pescX,
            e.y + Math.min(0.86, Math.max(0.32, e.centroCorpoY)),
            pescZ,
          );
        }
        return;
      }
    }
    if (e.ancoraCorda) {
      e.tempoFuga = 0;
      const anc = e.ancoraCorda;
      const dAnc = Math.hypot(anc.x - e.x, anc.z - e.z);
      if (dAnc > 2.95) {
        this.moverEmDirecao(e, anc.x, anc.z, e.def.velocidade * 1.15, dt, ctx);
        e.modoAnim = 'walk';
      } else {
        e.tempoDecisao -= dt;
        const dAlvo = Math.hypot(e.alvoX - e.x, e.alvoZ - e.z);
        if (e.tempoDecisao <= 0) {
          if (Math.random() < 0.5) {
            e.alvoX = e.x;
            e.alvoZ = e.z;
            e.tempoDecisao = 2.2 + Math.random() * 3.0;
          } else {
            const ang = Math.random() * Math.PI * 2;
            const r = 0.6 + Math.random() * 1.95;
            e.alvoX = anc.x + Math.cos(ang) * r;
            e.alvoZ = anc.z + Math.sin(ang) * r;
            e.tempoDecisao = 2.8 + Math.random() * 2.5;
          }
        }
        if (dAlvo > 0.35) {
          this.moverEmDirecao(e, e.alvoX, e.alvoZ, e.def.velocidade * 0.85, dt, ctx);
          e.modoAnim = 'walk';
        } else {
          e.modoAnim = 'idle';
        }
      }
      if (e.cordaMesh) {
        e.cordaMesh.visible = true;
        const pescX = e.x + Math.sin(e.yaw) * 0.34;
        const pescZ = e.z + Math.cos(e.yaw) * 0.34;
        this.atualizarCordaEntre(
          e.cordaMesh,
          anc.x,
          anc.y,
          anc.z,
          pescX,
          e.y + Math.min(0.86, Math.max(0.32, e.centroCorpoY)),
          pescZ,
        );
      }
      return;
    }
    const distJ = ctx.jogadorMorto
      ? Infinity
      : Math.hypot(e.x - ctx.jogadorX, e.z - ctx.jogadorZ);

    // Cavalos domados ou selados ficam calmos perto do jogador e não fogem
    const cavaloCalmo =
      e.def.id === 'cavalo' && (Boolean(e.cavaloDomado) || Boolean(e.cavaloSelado));

    // Apenas animais ariscos fogem por proximidade; dóceis só fogem quando tomam dano
    if (
      !cavaloCalmo &&
      e.def.temperamento === 'arisco' &&
      distJ < (e.def.raioDeteccao * 0.85) / Math.sqrt(this.domadorMult)
    ) {
      const duracao = e.tempoFuga < 3.0 ? 4.5 + Math.random() * 2.5 : 4.5;
      this.assustarEntidade(e, ctx.jogadorX, ctx.jogadorZ, duracao);
    }

    // Continua fugindo com memória e desvio de obstáculos/água enquanto tempoFuga > 0
    if (!cavaloCalmo && e.tempoFuga > 0) {
      const moveu = this.moverEmFuga(
        e,
        e.fugaOrigemX,
        e.fugaOrigemZ,
        e.def.velocidadePerseguicao,
        dt,
        ctx,
      );
      e.modoAnim = moveu ? 'walk' : 'idle';
      return;
    }

    // Ecossistema: raposa caça coelho e galinha quando não está fugindo do jogador
    if (e.def.id === 'raposa' && this.tentarCacarPresa(e, RAIO_CACA_RAPOSA, ctx, dt)) {
      return;
    }

    e.tempoDecisao -= dt;
    const dAlvo = Math.hypot(e.alvoX - e.x, e.alvoZ - e.z);
    if (e.tempoDecisao <= 0) {
      if (Math.random() < (cavaloCalmo ? 0.72 : 0.45)) {
        e.alvoX = e.x;
        e.alvoZ = e.z;
        e.tempoDecisao = 2.2 + Math.random() * 3.5;
      } else {
        const ang = Math.random() * Math.PI * 2;
        const r = cavaloCalmo ? 1.2 + Math.random() * 2.4 : 4 + Math.random() * 8;
        const baseX = cavaloCalmo ? e.origemX : e.x;
        const baseZ = cavaloCalmo ? e.origemZ : e.z;
        e.alvoX = baseX + Math.cos(ang) * r;
        e.alvoZ = baseZ + Math.sin(ang) * r;
        e.tempoDecisao = 3.2 + Math.random() * 3.0;
      }
    }

    if (dAlvo > 0.45) {
      this.moverEmDirecao(e, e.alvoX, e.alvoZ, e.def.velocidade, dt, ctx);
      e.modoAnim = 'walk';
    } else {
      e.modoAnim = 'idle';
    }
  }

  private obterVilaDaEntidade(
    e: EntidadeAtiva,
    ctx: ContextoAtualizacaoCriaturas,
  ): VilaHexagonal {
    if (e.vilaId === 'outra' && ctx.outraVila?.ativa) {
      return ctx.outraVila;
    }
    if (e.vilaId && e.vilaId !== 'principal' && ctx.vilasExtras) {
      const extra = ctx.vilasExtras.find((ve) => ve.id === e.vilaId && ve.vila.ativa);
      if (extra) return extra.vila;
    }
    return ctx.vila;
  }

  private gerenciarSonoNaCasa(
    e: EntidadeAtiva,
    ctx: ContextoAtualizacaoCriaturas,
    dt: number,
    emergenciaInvasao = false,
  ): boolean {
    const papel = e.papelVila ?? (e.def.comportamento === 'guarda' ? 'guarda' : 'morador');
    let rotina = avaliarRotinaMorador(papel, ctx.hora, e.turnoGuarda ?? 'noite');
    const guardaRecolhidoLuaSangrenta =
      papel === 'guarda' && this.luaSangrenta && ehNoiteEvento(ctx.hora);
    if (guardaRecolhidoLuaSangrenta) {
      rotina = 'dormindo';
    } else if (papel === 'guarda' && emergenciaInvasao) {
      rotina = 'ativo';
    }
    const casa = e.casaVilaIdx !== undefined ? ctx.vila.casas[e.casaVilaIdx] : ctx.vila.casas[0];

    if (rotina === 'dormindo') {
      if (e.dormindoNaCasa) {
        e.inst.root.visible = false;
        e.modoAnim = 'idle';
        return true;
      }
      if (!casa || papel === 'vendedor') {
        e.dormindoNaCasa = true;
        e.inst.root.visible = false;
        e.modoAnim = 'idle';
        e.caminho.pontos = [];
        e.caminho.indice = 0;
        e.velY = 0;
        e.knockX = 0;
        e.knockZ = 0;
        return true;
      }
      const dPorta = Math.hypot(casa.portaX - e.x, casa.portaZ - e.z);
      if (dPorta <= 2.2) {
        e.dormindoNaCasa = true;
        e.x = casa.interiorX;
        e.z = casa.interiorZ;
        e.inst.root.visible = false;
        e.modoAnim = 'idle';
        e.caminho.pontos = [];
        e.caminho.indice = 0;
        e.velY = 0;
        e.knockX = 0;
        e.knockZ = 0;
      } else {
        this.moverEmDirecao(e, casa.portaX, casa.portaZ, e.def.velocidade * 1.15, dt, ctx);
        e.modoAnim = 'walk';
      }
      return true;
    }

    if (e.dormindoNaCasa) {
      e.dormindoNaCasa = false;
      e.inst.root.visible = true;
      if (casa) {
        if (papel === 'vendedor') {
          const yPiso = casa.y + ALTURA_TOPO_PISO_LOJA;
          e.x = casa.interiorX;
          e.z = casa.interiorZ;
          e.y = yPiso;
          e.ySoloCache = yPiso;
          e.velY = 0;
          e.yaw = casa.yaw;
        } else {
          e.x = casa.portaX;
          e.z = casa.portaZ;
          e.yaw = casa.yaw;
          const am = ctx.amostrarMundo(e.x, e.z);
          if (am) e.y = am.altura;
        }
      }
    }
    return false;
  }

  /**
   * Capinadores da vila: escolhem um tufo ALCANÇÁVEL (fora do poço, das casas e da horta) e ainda
   * não reservado pelo outro capinador, caminham até ele desviando de obstáculos, fazem a animação
   * de capinar e arrancam o tufo. Se ficarem travados contra um obstáculo, colocam o alvo na lista
   * negra temporária e escolhem outro. Sem mato, patrulham pontos livres ao redor da praça (nunca o poço).
   */
  private atualizarCapinador(e: EntidadeAtiva, ctx: ContextoAtualizacaoCriaturas, dt: number): void {
    const vila = ctx.vila;
    const agora = ctx.tempo;
    const ignorados = (e.capinadorIgnorados ??= new Map<number, number>());
    for (const [id, ate] of ignorados) if (ate <= agora) ignorados.delete(id);

    if (e.tempoTrabalhoVila > 0) {
      e.tempoTrabalhoVila -= dt;
      e.modoAnim = 'capinar';
      if (e.tempoTrabalhoVila <= 0 && e.tufoAlvoId !== undefined) {
        ctx.arrancarGramaNaVila?.(e.tufoAlvoId);
        e.tufoAlvoId = undefined;
        e.tempoDecisao = 0;
      }
      return;
    }

    const listar = (): Array<{ id: number; x: number; z: number }> => {
      if (ctx.listarGramaNaVila) return ctx.listarGramaNaVila(vila.centroX, vila.centroZ, vila.raio + 1.0);
      const t = ctx.buscarGramaNaVila?.(vila.centroX, vila.centroZ, vila.raio + 1.0);
      return t ? [t] : [];
    };

    // Alvo atual ainda existe? (usa lookup O(1) quando disponível, sem varrer toda a grama a cada frame)
    let tufos: Array<{ id: number; x: number; z: number }> | null = null;
    if (e.tufoAlvoId !== undefined) {
      let alvo: { id: number; x: number; z: number } | null | undefined;
      if (ctx.obterGramaPorId) {
        alvo = ctx.obterGramaPorId(e.tufoAlvoId);
      } else {
        tufos = listar();
        alvo = tufos.find((t) => t.id === e.tufoAlvoId);
      }
      if (!alvo) {
        e.tufoAlvoId = undefined;
        e.tempoDecisao = 0;
      } else {
        e.alvoX = alvo.x;
        e.alvoZ = alvo.z;
      }
    }

    if (e.tufoAlvoId === undefined) {
      e.tempoDecisao -= dt;
      if (e.tempoDecisao <= 0) {
        tufos ??= listar();
        const reservados = new Set<number>();
        for (const o of this.entidades) {
          if (o !== e && o.papelVila === 'capinador' && o.tufoAlvoId !== undefined) reservados.add(o.tufoAlvoId);
        }
        const tufo = escolherTufoCapinador(vila, tufos, e.x, e.z, reservados, new Set(ignorados.keys()));
        if (tufo) {
          e.tufoAlvoId = tufo.id;
          e.alvoX = tufo.x;
          e.alvoZ = tufo.z;
          e.capinadorTempoSemMato = 0;
        } else {
          // Sem mato alcançável: patrulha pontos livres ao redor da praça, longe do poço e das casas
          const pontos = gerarPontosPatrulhaCapinador(vila);
          if (pontos.length > 0) {
            const pt = pontos[Math.floor(Math.random() * pontos.length)];
            e.alvoX = pt.x;
            e.alvoZ = pt.z;
          } else {
            const ang = Math.random() * Math.PI * 2;
            e.alvoX = vila.centroX + Math.cos(ang) * 3.6;
            e.alvoZ = vila.centroZ + Math.sin(ang) * 3.6;
          }
        }
        e.tempoDecisao = 2.5 + Math.random() * 2.5;
        e.capinadorTravadoPor = 0;
        e.caminho.pontos = [];
        e.caminho.indice = 0;
        e.caminho.calculadoEm = -Infinity;
      }
    }

    const dAlvo = Math.hypot(e.alvoX - e.x, e.alvoZ - e.z);
    const alcance = e.tufoAlvoId !== undefined ? 0.75 : 0.6;
    if (dAlvo > alcance) {
      this.moverEmDirecao(e, e.alvoX, e.alvoZ, e.def.velocidade, dt, ctx);
      e.modoAnim = 'walk';
      // Mantém distância do poço: se o passo aproximou demais do poço central, desliza pela borda
      // (componente tangencial) em vez de raspar/empurrar contra ele.
      const raioSeguroPoco = 2.35;
      const dpx = e.x - vila.centroX;
      const dpz = e.z - vila.centroZ;
      const dp = Math.hypot(dpx, dpz);
      if (dp < raioSeguroPoco && dp > 1e-3) {
        const nx = dpx / dp;
        const nz = dpz / dp;
        let tx = -nz;
        let tz = nx;
        const paraAlvoX = e.alvoX - e.x;
        const paraAlvoZ = e.alvoZ - e.z;
        if (tx * paraAlvoX + tz * paraAlvoZ < 0) {
          tx = -tx;
          tz = -tz;
        }
        const avanco = e.def.velocidade * dt * 0.9;
        let sx = vila.centroX + nx * raioSeguroPoco + tx * avanco;
        let sz = vila.centroZ + nz * raioSeguroPoco + tz * avanco;
        if (ctx.resolverColisao) {
          [sx, sz] = ctx.resolverColisao(sx, sz, e.ySoloCache, e.alturaCorpo * e.def.escala, e.raioCorpo);
        }
        e.x = sx;
        e.z = sz;
      }
      const andou = Math.hypot(e.x - e.capinadorUltX, e.z - e.capinadorUltZ);
      if (andou < e.def.velocidade * dt * 0.25) e.capinadorTravadoPor += dt;
      else e.capinadorTravadoPor = Math.max(0, e.capinadorTravadoPor - dt * 0.5);
      if (e.capinadorTravadoPor > 1.8) {
        // Travado contra poço/casa/cerca: abandona este alvo por um tempo e escolhe outro
        if (e.tufoAlvoId !== undefined) ignorados.set(e.tufoAlvoId, agora + 45);
        e.tufoAlvoId = undefined;
        e.tempoDecisao = 0;
        e.capinadorTravadoPor = 0;
      }
    } else if (e.tufoAlvoId !== undefined) {
      e.tempoTrabalhoVila = 0.9;
      e.modoAnim = 'capinar';
      e.capinadorTravadoPor = 0;
      e.yaw = Math.atan2(e.alvoX - e.x, e.alvoZ - e.z);
    } else {
      e.modoAnim = 'idle';
      e.capinadorTravadoPor = 0;
    }
    e.capinadorUltX = e.x;
    e.capinadorUltZ = e.z;
  }

  private posicionarEscoltaAtrasDoJogador(
    e: EntidadeAtiva,
    ctx: ContextoAtualizacaoCriaturas,
  ): void {
    const yaw = ctx.jogadorYaw ?? 0;
    const frenteX = -Math.sin(yaw);
    const frenteZ = -Math.cos(yaw);
    const alturaFisica = Math.max(0.8, e.alturaCorpo * e.def.escala);
    const angulos = [0, 0.38, -0.38, 0.72, -0.72, 1.02, -1.02];
    const raios = [2.4, 3.2, 4.1, 1.7];

    for (let limitarDesnivel = 0; limitarDesnivel < 2; limitarDesnivel++) {
      const desnivelMax = limitarDesnivel === 0 ? 3.5 : Infinity;
      for (let rIdx = 0; rIdx < raios.length; rIdx++) {
        const raio = raios[rIdx];
        for (let aIdx = 0; aIdx < angulos.length; aIdx++) {
          let [tx, tz] = calcularPosicaoAtrasJogador(
            ctx.jogadorX,
            ctx.jogadorZ,
            yaw,
            angulos[aIdx],
            raio,
          );
          if (ctx.resolverColisao) {
            [tx, tz] = ctx.resolverColisao(tx, tz, ctx.jogadorY, alturaFisica, e.raioCorpo);
          }
          // Garante estritamente atras da camera mesmo apos resolver colisao
          if ((tx - ctx.jogadorX) * frenteX + (tz - ctx.jogadorZ) * frenteZ > -0.35) {
            continue;
          }
          if (ctx.estaBloqueadoCaverna?.(tx, tz, ctx.jogadorY)) {
            continue;
          }
          const am = ctx.amostrarMundo(tx, tz, ctx.jogadorY);
          if (
            !am ||
            !Number.isFinite(am.altura) ||
            am.altura < LIMITE_QUEDA_ABISMO_CRIATURA ||
            am.ehAgua
          ) {
            continue;
          }
          if (Math.abs(am.altura - ctx.jogadorY) > desnivelMax) {
            continue;
          }
          e.x = tx;
          e.z = tz;
          e.y = am.altura;
          e.ySoloCache = am.altura;
          e.velY = 0;
          e.emAgua = false;
          e.ultSecoX = tx;
          e.ultSecoZ = tz;
          e.ultSoloX = tx;
          e.ultSoloZ = tz;
          e.escoltaUltX = tx;
          e.escoltaUltZ = tz;
          e.escoltaPresoSeg = 0;
          e.caminho.pontos = [];
          e.caminho.indice = 0;
          e.yaw = Math.atan2(ctx.jogadorX - tx, ctx.jogadorZ - tz);
          e.modoAnim = 'idle';
          return;
        }
      }
    }

    // Fallback garantido atras do jogador (nunca na frente da camera)
    const [fx, fz] = calcularPosicaoAtrasJogador(ctx.jogadorX, ctx.jogadorZ, yaw, 0, 2.0);
    const amFallback = ctx.amostrarMundo(fx, fz, ctx.jogadorY);
    const fy =
      amFallback && Number.isFinite(amFallback.altura) && amFallback.altura >= LIMITE_QUEDA_ABISMO_CRIATURA
        ? amFallback.altura
        : ctx.jogadorY;
    e.x = fx;
    e.z = fz;
    e.y = fy;
    e.ySoloCache = fy;
    e.velY = 0;
    e.ultSoloX = fx;
    e.ultSoloZ = fz;
    e.escoltaUltX = fx;
    e.escoltaUltZ = fz;
    e.escoltaPresoSeg = 0;
    e.caminho.pontos = [];
    e.caminho.indice = 0;
    e.yaw = Math.atan2(ctx.jogadorX - fx, ctx.jogadorZ - fz);
    e.modoAnim = 'idle';
  }

  private atualizarNpcEscolta(
    e: EntidadeAtiva,
    ctx: ContextoAtualizacaoCriaturas,
    dt: number,
  ): void {
    if (e.dormindoNaCasa) {
      e.dormindoNaCasa = false;
      e.inst.root.visible = true;
    }

    const dJog = Math.hypot(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
    if (e.escoltaEstado !== 'seguindo') {
      if (e.marcadorExclamacao) {
        e.marcadorExclamacao.visible = true;
        this.animarMarcadorExclamacao(e.marcadorExclamacao, ctx.tempo);
      }
      if (!ctx.jogadorMorto && dJog < 10) {
        const yawAlvo = Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
        e.yaw = aproximarAngulo(e.yaw, yawAlvo, dt * 4.5);
      }
      e.modoAnim = 'idle';
      return;
    }

    if (e.marcadorExclamacao) e.marcadorExclamacao.visible = false;

    if (!ctx.jogadorMorto && (dJog > 26 || (dJog > 8.5 && (e.escoltaPresoSeg ?? 0) >= 2.8))) {
      this.posicionarEscoltaAtrasDoJogador(e, ctx);
      return;
    }

    if (!ctx.jogadorMorto && dJog > 2.8) {
      const xAntes = e.x;
      const zAntes = e.z;
      const velEscolta = Math.max(4.8, e.def.velocidadePerseguicao * 1.65);
      this.moverEmDirecao(e, ctx.jogadorX, ctx.jogadorZ, velEscolta, dt, ctx, !e.emAgua);
      const moveuDist = Math.hypot(e.x - xAntes, e.z - zAntes);
      if (dJog > 6.5 && moveuDist < Math.max(0.03, dt * 0.4)) {
        e.escoltaPresoSeg = (e.escoltaPresoSeg ?? 0) + dt;
      } else {
        e.escoltaPresoSeg = 0;
      }
      e.escoltaUltX = e.x;
      e.escoltaUltZ = e.z;
      e.modoAnim = dJog > 6.5 ? 'run' : 'walk';
    } else {
      e.escoltaPresoSeg = 0;
      if (!ctx.jogadorMorto && dJog > 0.25) {
        const yawAlvo = Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
        e.yaw = aproximarAngulo(e.yaw, yawAlvo, dt * 4.5);
      }
      e.modoAnim = 'idle';
    }
  }

  private atualizarAldeao(e: EntidadeAtiva, ctx: ContextoAtualizacaoCriaturas, dt: number): void {
    if (e.ehNpcEscoltaMissao) {
      this.atualizarNpcEscolta(e, ctx, dt);
      return;
    }

    const vilaNpcId = e.vilaId ?? 'principal';
    if (this.lobisomemEventoVilaId && vilaNpcId === this.lobisomemEventoVilaId) {
      const loboEv = this.entidades.find((o) => o.ehLobisomemEvento && o.vida > 0);
      if (loboEv) {
        const vilaAtaque =
          e.vilaId === 'outra' && ctx.outraVila?.ativa ? ctx.outraVila : ctx.vila;
        if (e.dormindoNaCasa) {
          e.dormindoNaCasa = false;
          e.inst.root.visible = true;
          const casa =
            e.casaVilaIdx !== undefined ? vilaAtaque.casas[e.casaVilaIdx] : vilaAtaque.casas[0];
          if (casa) {
            e.x = casa.portaX;
            e.z = casa.portaZ;
            const am = ctx.amostrarMundo(e.x, e.z);
            if (am) e.y = am.altura;
          }
        }
        if (e.papelVila !== 'vendedor' && !e.ehNpcMissaoEvento) {
          this.moverEmFuga(e, loboEv.x, loboEv.z, Math.max(1.8, e.def.velocidadePerseguicao * 1.15), dt, ctx);
          e.modoAnim = 'run';
          return;
        }
      }
    }

    if (this.executarFugaAldeao(e, ctx, dt)) {
      return;
    }

    const vilaAlvo = this.obterVilaDaEntidade(e, ctx);
    const ctxVila: ContextoAtualizacaoCriaturas =
      vilaAlvo === ctx.vila ? ctx : { ...ctx, vila: vilaAlvo };

    if (e.ehNpcAjudante) {
      const esp = e.especialidadeAjudante ?? 'versatil';
      const ehEspecialistaAuto = esp !== 'versatil';
      const temForno = Boolean(e.temFornoVila ?? vilaAlvo.fornosVila.length > 0);
      const periodo = obterPeriodoDiaAjudante(ctx.hora);

      if (e.paAnexada) {
        e.paAnexada.visible =
          !e.dormindoNaCasa &&
          (e.tarefaAjudante === 'terra_seca' ||
            (esp === 'construtor_tijolos' && temForno && periodo === 'tarde'));
      }

      if (periodo === 'noite') {
        this.gerenciarSonoNaCasa(e, ctxVila, dt);
        if (e.marcadorExclamacao) e.marcadorExclamacao.visible = false;
        if (e.marcadorRecursoSprite) e.marcadorRecursoSprite.visible = false;
        return;
      }

      if (e.dormindoNaCasa) {
        e.dormindoNaCasa = false;
        e.inst.root.visible = true;
        const casa =
          e.casaVilaIdx !== undefined ? vilaAlvo.casas[e.casaVilaIdx] : vilaAlvo.casas[0];
        if (casa) {
          e.x = casa.portaX;
          e.z = casa.portaZ;
          const am = ctx.amostrarMundo(e.x, e.z);
          if (am) e.y = am.altura;
        }
      }

      // Atualiza marcadores acima da cabeça
      const temTrabalho =
        esp === 'construtor_tijolos' ? temForno : ehEspecialistaAuto || Boolean(e.tarefaAjudante);
      const mostrarTri = Boolean(e.mostrarTrianguloAjudante);
      if (e.marcadorRecursoSprite) {
        e.marcadorRecursoSprite.visible = temTrabalho;
        e.marcadorRecursoSprite.position.y = 2.52 + Math.sin(ctx.tempo * 2.6 + e.uid) * 0.06;
      }
      if (e.marcadorExclamacao) {
        e.marcadorExclamacao.visible = mostrarTri;
        if (mostrarTri) {
          this.animarMarcadorTrianguloVerde(
            e.marcadorExclamacao,
            ctx.tempo,
            temTrabalho ? 0.82 : 0,
          );
        }
      }

      // Se foi atacado ou ameaçado por monstro fora da vila, corre de volta para a vila
      if ((e.tempoFugaVila ?? 0) > 0) {
        const distCentro = Math.hypot(vilaAlvo.centroX - e.x, vilaAlvo.centroZ - e.z);
        if (distCentro > 6.5) {
          this.moverEmDirecao(
            e,
            vilaAlvo.centroX,
            vilaAlvo.centroZ,
            Math.max(2.35, e.def.velocidadePerseguicao * 1.4),
            dt,
            ctx,
          );
          e.modoAnim = 'run';
        } else {
          e.modoAnim = 'idle';
        }
        return;
      }

      const espAjudante = esp;
      const modoRotinaVersatil =
        espAjudante === 'versatil'
          ? obterModoRotinaAjudanteColeta(ctx.hora, e.tarefaAjudante ?? null)
          : null;
      const deveFicarNaVilaAgora =
        periodo === 'manha' || (espAjudante === 'construtor_tijolos' && !temForno);

      // Manhã (ou Construtor sem forno): Construtor de tijolos trabalha nos fornos; demais ficam parados na vila
      if (deveFicarNaVilaAgora) {
        if (esp === 'construtor_tijolos' && temForno && vilaAlvo.fornosVila.length > 0) {
          const dJog = Math.hypot(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
          if (dJog < 4.5) {
            const yawAlvo = Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
            e.yaw = aproximarAngulo(e.yaw, yawAlvo, dt * 4.0);
            e.modoAnim = 'idle';
            return;
          }
          const fornos = vilaAlvo.fornosVila;
          const fIdx = (e.fornoAlvoIdx ?? 0) % fornos.length;
          const forno = fornos[fIdx];
          const tx = forno.x + Math.sin(forno.yaw) * 1.1;
          const tz = forno.z + Math.cos(forno.yaw) * 1.1;
          if (e.tempoTrabalhoVila > 0) {
            e.tempoTrabalhoVila -= dt;
            e.yaw = aproximarAngulo(e.yaw, Math.atan2(forno.x - e.x, forno.z - e.z), dt * 5.0);
            e.modoAnim = 'enxada';
            if (e.tempoTrabalhoVila <= 0) {
              e.fornoAlvoIdx = (fIdx + 1) % fornos.length;
            }
            return;
          }
          const dForno = Math.hypot(tx - e.x, tz - e.z);
          if (dForno > 0.55) {
            this.moverEmDirecao(e, tx, tz, e.def.velocidade * 0.95, dt, ctx);
            e.modoAnim = 'walk';
          } else {
            e.tempoTrabalhoVila = 2.4 + Math.random() * 1.2;
            e.modoAnim = 'enxada';
          }
          return;
        }

        // Limpa qualquer alvo pendente da tarde ao entrar/permanecer no período da manhã
        e.alvoVisualColetaId = undefined;
        e.alvoVisualColetaTipo = undefined;
        e.tempoTrabalhoVila = 0;
        e.tempoDecisao = 0;
        e.alvoAguaX = undefined;
        e.alvoAguaZ = undefined;
        e.alvoX = e.origemX;
        e.alvoZ = e.origemZ;

        const dCasa = Math.hypot(e.origemX - e.x, e.origemZ - e.z);
        if (dCasa > 0.75) {
          const distJogManha = Math.hypot(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
          if (distJogManha > 55 && dCasa > 16) {
            // Se voltou para a manhã estando longe da câmera e fora da vila, reposiciona direto na praça
            e.x = e.origemX;
            e.z = e.origemZ;
            const amOrig = ctx.amostrarMundo(e.x, e.z);
            if (amOrig) e.y = amOrig.altura;
            e.ajudanteTravadoPor = 0;
            e.modoAnim = 'idle';
            return;
          }
          const prevX = e.x;
          const prevZ = e.z;
          this.moverEmDirecao(e, e.origemX, e.origemZ, e.def.velocidade * 1.15, dt, ctx);
          e.modoAnim = 'walk';
          const andouManha = Math.hypot(e.x - prevX, e.z - prevZ);
          if (andouManha < e.def.velocidade * dt * 0.25) {
            e.ajudanteTravadoPor = (e.ajudanteTravadoPor ?? 0) + dt;
            if (e.ajudanteTravadoPor > 2.5) {
              e.x = e.origemX;
              e.z = e.origemZ;
              const amOrig = ctx.amostrarMundo(e.x, e.z);
              if (amOrig) e.y = amOrig.altura;
              e.ajudanteTravadoPor = 0;
              e.modoAnim = 'idle';
            }
          } else {
            e.ajudanteTravadoPor = Math.max(0, (e.ajudanteTravadoPor ?? 0) - dt * 0.5);
          }
        } else {
          e.ajudanteTravadoPor = 0;
          const dJog = Math.hypot(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
          if (dJog < 8.5) {
            const yawAlvo = Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
            e.yaw = aproximarAngulo(e.yaw, yawAlvo, dt * 4.0);
          }
          e.modoAnim = 'idle';
        }
        return;
      }

      // Rotina da tarde:
      // 1. Fazenda (apenas ajudante versátil quando configurado)
      if (
        !ehEspecialistaAuto &&
        modoRotinaVersatil === 'horta' &&
        vilaAlvo.celulasHorta.length > 0
      ) {
        const celulas = vilaAlvo.celulasHorta;
        const cel = celulas[e.hortaCelulaIdx % celulas.length];
        if (e.tempoTrabalhoVila > 0) {
          e.tempoTrabalhoVila -= dt;
          e.modoAnim = 'enxada';
          if (e.tempoTrabalhoVila <= 0) {
            e.hortaCelulaIdx = (e.hortaCelulaIdx + 1) % celulas.length;
          }
          return;
        }
        const dCel = Math.hypot(cel.x - e.x, cel.z - e.z);
        if (dCel > 0.55) {
          this.moverEmDirecao(e, cel.x, cel.z, e.def.velocidade * 0.95, dt, ctx);
          e.modoAnim = 'walk';
        } else {
          e.tempoTrabalhoVila = 1.6 + Math.random() * 0.9;
          e.modoAnim = 'enxada';
        }
        return;
      }

      // 2. Beira de rio com a pá (terra seca ou Construtor de Tijolos pegando argila à tarde)
      if (modoRotinaVersatil === 'beira_rio' || esp === 'construtor_tijolos') {
        e.tempoBuscaAgua = (e.tempoBuscaAgua ?? 0) - dt;
        if (e.alvoAguaX === undefined || e.alvoAguaZ === undefined) {
          if (e.tempoBuscaAgua <= 0) {
            e.tempoBuscaAgua = 3.0;
            const ponto = this.buscarPontoBeiraRio(
              vilaAlvo.centroX,
              vilaAlvo.centroZ,
              ctx.amostrarMundo,
              RAIO_MAX_EXPLORACAO_AJUDANTE,
            );
            if (ponto) {
              e.alvoAguaX = ponto.x;
              e.alvoAguaZ = ponto.z;
            }
          }
        }
        if (e.alvoAguaX !== undefined && e.alvoAguaZ !== undefined) {
          const dAgua = Math.hypot(e.alvoAguaX - e.x, e.alvoAguaZ - e.z);
          if (dAgua > 0.85) {
            this.moverEmDirecao(e, e.alvoAguaX, e.alvoAguaZ, e.def.velocidade * 1.15, dt, ctx);
            e.modoAnim = 'walk';
          } else {
            e.modoAnim = 'enxada';
          }
          return;
        }
      }

      // 3. Ajudantes que exploram pelo cenário ao redor da vila até 100 tiles em raio à tarde:
      //    ajudante de coleta ('versatil'), caçador, coletor de frutas e minerador.
      //    Buscas pesadas de cena só ocorrem perto do jogador (<= 45m).
      const distJogAj = Math.hypot(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
      if (distJogAj > 125) {
        e.modoAnim = 'idle';
        e.alvoVisualColetaId = undefined;
        e.alvoVisualColetaTipo = undefined;
        return;
      }

      const temTarefaColetaAtiva = ehEspecialistaAuto || Boolean(e.tarefaAjudante);
      if (e.tempoTrabalhoVila > 0) {
        e.tempoTrabalhoVila -= dt;
        e.modoAnim = temTarefaColetaAtiva ? 'enxada' : 'idle';
        if (e.tempoTrabalhoVila <= 0) {
          if (e.alvoVisualColetaId !== undefined) {
            if (e.alvoVisualColetaTipo === 'fibra_grama') {
              ctx.arrancarGramaNaVila?.(e.alvoVisualColetaId);
            } else {
              ctx.ocultarRecursoChaoVisual?.(e.alvoVisualColetaId);
            }
            e.alvoVisualColetaId = undefined;
            e.alvoVisualColetaTipo = undefined;
          }
          e.tempoDecisao = 0;
          e.alvoX = e.x;
          e.alvoZ = e.z;
          e.ajudanteTravadoPor = 0;
        }
        return;
      }

      const dAlvo = Math.hypot(e.alvoX - e.x, e.alvoZ - e.z);
      const temAlvoVisual = e.alvoVisualColetaId !== undefined;
      const distAlvoCentro = Math.hypot(e.alvoX - vilaAlvo.centroX, e.alvoZ - vilaAlvo.centroZ);
      const alvoExploracaoValido =
        temAlvoVisual ||
        (distAlvoCentro >= RAIO_MIN_EXPLORACAO_AJUDANTE - 2 &&
          distAlvoCentro <= RAIO_MAX_EXPLORACAO_AJUDANTE + 0.5);
      const raioChegada = temAlvoVisual ? 0.85 : 1.15;

      if (alvoExploracaoValido && dAlvo > raioChegada) {
        const prevX = e.x;
        const prevZ = e.z;
        this.moverEmDirecao(e, e.alvoX, e.alvoZ, e.def.velocidade * 1.35, dt, ctx);
        e.modoAnim = 'walk';
        e.tempoDecisao = Math.max(0, e.tempoDecisao - dt);
        const andou = Math.hypot(e.x - (e.ajudanteUltX ?? prevX), e.z - (e.ajudanteUltZ ?? prevZ));
        if (andou < e.def.velocidade * dt * 0.25) {
          e.ajudanteTravadoPor = (e.ajudanteTravadoPor ?? 0) + dt;
          if (e.ajudanteTravadoPor > 2.2) {
            e.alvoVisualColetaId = undefined;
            e.alvoVisualColetaTipo = undefined;
            e.alvoX = e.x;
            e.alvoZ = e.z;
            e.tempoDecisao = 0;
            e.ajudanteTravadoPor = 0;
          }
        } else {
          e.ajudanteTravadoPor = Math.max(0, (e.ajudanteTravadoPor ?? 0) - dt * 0.5);
        }
        e.ajudanteUltX = e.x;
        e.ajudanteUltZ = e.z;
        return;
      }

      if (alvoExploracaoValido && dAlvo <= raioChegada) {
        e.yaw = Math.atan2(e.alvoX - e.x, e.alvoZ - e.z);
        e.tempoTrabalhoVila = temAlvoVisual
          ? 1.9 + Math.random() * 1.1
          : temTarefaColetaAtiva
            ? 1.6 + Math.random() * 1.0
            : 1.1 + Math.random() * 0.9;
        e.modoAnim = temTarefaColetaAtiva ? 'enxada' : 'idle';
        e.ajudanteTravadoPor = 0;
        return;
      }

      // Sorteia novo ponto no cenário ao redor da vila (18 a 100 tiles em raio)
      let achouVisual = false;
      const distAtualCentro = Math.hypot(e.x - vilaAlvo.centroX, e.z - vilaAlvo.centroZ);
      if (
        distJogAj <= 45 &&
        !ehEspecialistaAuto &&
        distAtualCentro >= RAIO_MIN_EXPLORACAO_AJUDANTE - 2 &&
        Math.random() < 0.55
      ) {
        if (e.tarefaAjudante === 'pedra' || e.tarefaAjudante === 'madeira') {
          const item = ctx.buscarRecursoChaoProximo?.(
            e.x,
            e.z,
            20,
            e.tarefaAjudante,
          );
          if (
            item &&
            Math.hypot(item.x - vilaAlvo.centroX, item.z - vilaAlvo.centroZ) <=
              RAIO_MAX_EXPLORACAO_AJUDANTE
          ) {
            e.alvoVisualColetaId = item.id;
            e.alvoVisualColetaTipo = e.tarefaAjudante;
            e.alvoX = item.x;
            e.alvoZ = item.z;
            achouVisual = true;
          }
        } else if (e.tarefaAjudante === 'fibra_grama') {
          const tufo = ctx.buscarGramaNaVila?.(e.x, e.z, 20);
          if (
            tufo &&
            Math.hypot(tufo.x - vilaAlvo.centroX, tufo.z - vilaAlvo.centroZ) <=
              RAIO_MAX_EXPLORACAO_AJUDANTE
          ) {
            e.alvoVisualColetaId = tufo.id;
            e.alvoVisualColetaTipo = 'fibra_grama';
            e.alvoX = tufo.x;
            e.alvoZ = tufo.z;
            achouVisual = true;
          }
        }
      }

      if (!achouVisual) {
        e.alvoVisualColetaId = undefined;
        e.alvoVisualColetaTipo = undefined;
        let encontrouPonto = false;
        for (let tent = 0; tent < 12; tent++) {
          const pt = calcularPontoExploracaoAjudante(
            vilaAlvo.centroX,
            vilaAlvo.centroZ,
            Math.random() * Math.PI * 2,
            Math.random(),
          );
          const am = ctx.amostrarMundo(pt.x, pt.z);
          if (am && !am.ehAgua && Number.isFinite(am.altura)) {
            e.alvoX = pt.x;
            e.alvoZ = pt.z;
            encontrouPonto = true;
            break;
          }
        }
        if (!encontrouPonto) {
          e.tempoTrabalhoVila = 1.2;
          e.modoAnim = 'idle';
          return;
        }
      }

      e.tempoDecisao = 12;
      e.ajudanteTravadoPor = 0;
      e.ajudanteUltX = e.x;
      e.ajudanteUltZ = e.z;
      e.modoAnim = 'walk';
      return;
    }

    if (e.ehNpcOutraVila) {
      if (this.gerenciarSonoNaCasa(e, ctxVila, dt)) {
        if (e.marcadorExclamacao) e.marcadorExclamacao.visible = false;
        return;
      }
      const dJog = Math.hypot(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
      if (dJog < 9.0) {
        const yawAlvo = Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
        e.yaw = aproximarAngulo(e.yaw, yawAlvo, dt * 4.0);
      }
      e.modoAnim = 'idle';
      if (e.marcadorExclamacao) {
        const missaoOutra = this.exclamacaoMissaoPorVila.get('outra') ?? false;
        const visivel = this.exclamacaoOutraVilaAtiva || (Boolean(e.ehNpcMissaoEvento) && missaoOutra);
        e.marcadorExclamacao.visible = visivel;
        if (visivel) {
          this.animarMarcadorExclamacao(e.marcadorExclamacao, ctx.tempo);
        }
      }
      return;
    }

    // Reação a furto de vegetais da horta (ataque único ou combate contínuo)
    if (e.furiaVila || e.ataqueUnicoPendente) {
      if (e.marcadorBravo) {
        e.marcadorBravo.visible = true;
        this.animarMarcadorBravo(e.marcadorBravo, ctx.tempo);
      }
      const dJog = Math.hypot(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
      if (ctx.jogadorMorto || dJog > 45) {
        e.ataqueUnicoPendente = false;
        if (!e.furiaVila && e.marcadorBravo) e.marcadorBravo.visible = false;
      } else {
        this.executarAtaqueVila(e, ctx, dt, 6, 2.05, Boolean(e.ataqueUnicoPendente && !e.furiaVila));
        return;
      }
    } else if (e.marcadorBravo) {
      e.marcadorBravo.visible = false;
    }

    if (e.ehCidadeNpc) {
      if (e.ehVendedorCidade) {
        e.x = e.origemX;
        e.z = e.origemZ;
        const dJog = Math.hypot(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
        const yawAlvo =
          dJog < 7.5
            ? Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z)
            : (e.yawFixo ?? e.yaw);
        e.yaw = aproximarAngulo(e.yaw, yawAlvo, dt * 4.0);
        e.modoAnim = 'idle';
        if (e.marcadorExclamacao) {
          e.marcadorExclamacao.visible = true;
          this.animarMarcadorExclamacao(e.marcadorExclamacao, ctx.tempo);
        }
        return;
      }
      const dAlvo = Math.hypot(e.alvoX - e.x, e.alvoZ - e.z);
      e.tempoDecisao -= dt;
      if (dAlvo <= 0.75) {
        if ((e.cidadePausaRestante ?? 0) > 0) {
          e.cidadePausaRestante = (e.cidadePausaRestante ?? 0) - dt;
          e.modoAnim = 'idle';
          return;
        }
        const pts = e.cidadePontosPatrulha;
        if (pts && pts.length > 0) {
          const passo = pts.length > 2 && Math.random() < 0.35 ? 2 : 1;
          const idx = ((e.cidadePatrulhaIdx ?? 0) + passo) % pts.length;
          e.cidadePatrulhaIdx = idx;
          e.alvoX = pts[idx].x + (Math.random() - 0.5) * 1.8;
          e.alvoZ = pts[idx].z + (Math.random() - 0.5) * 1.8;
        }
        e.cidadePausaRestante = 1.6 + Math.random() * 2.8;
        e.tempoDecisao = 14 + Math.random() * 6;
      } else if (e.tempoDecisao <= 0) {
        // Fallback apenas se ficou travado tentando alcançar o destino
        const pts = e.cidadePontosPatrulha;
        if (pts && pts.length > 0) {
          const idx = ((e.cidadePatrulhaIdx ?? 0) + 1) % pts.length;
          e.cidadePatrulhaIdx = idx;
          e.alvoX = pts[idx].x + (Math.random() - 0.5) * 1.8;
          e.alvoZ = pts[idx].z + (Math.random() - 0.5) * 1.8;
        }
        e.tempoDecisao = 14 + Math.random() * 6;
      }
      if (dAlvo > 0.65) {
        this.moverEmDirecao(e, e.alvoX, e.alvoZ, e.def.velocidade, dt, ctx);
        e.modoAnim = 'walk';
      } else {
        e.modoAnim = 'idle';
      }
      return;
    }

    if (this.gerenciarSonoNaCasa(e, ctxVila, dt)) {
      if (e.marcadorExclamacao) e.marcadorExclamacao.visible = false;
      return;
    }

    if (e.ehNpcMissaoEvento) {
      // Fica parado próximo à casa durante todo o dia com o '!' amarelo piscando
      const dCasa = Math.hypot(e.origemX - e.x, e.origemZ - e.z);
      if (dCasa > 0.6) {
        this.moverEmDirecao(e, e.origemX, e.origemZ, e.def.velocidade * 0.9, dt, ctx);
        e.modoAnim = 'walk';
      } else {
        const dJog = Math.hypot(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
        if (dJog < 8.0) {
          const yawAlvo = Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
          e.yaw = aproximarAngulo(e.yaw, yawAlvo, dt * 4.0);
        }
        e.modoAnim = 'idle';
      }
      if (e.marcadorExclamacao) {
        const eVila = e.vilaId ?? 'principal';
        const ativa = this.exclamacaoMissaoPorVila.get(eVila) ?? this.exclamacaoMissaoAtiva;
        e.marcadorExclamacao.visible = ativa;
        if (ativa) {
          this.animarMarcadorExclamacao(e.marcadorExclamacao, ctx.tempo);
        }
      }
      return;
    }

    if (e.papelVila === 'vendedor') {
      const loja = vilaAlvo.casas[0];
      if (loja) {
        const yPiso = loja.y + ALTURA_TOPO_PISO_LOJA;
        e.x = loja.interiorX;
        e.z = loja.interiorZ;
        e.y = yPiso;
        e.ySoloCache = yPiso;
        e.velY = 0;
        const dJog = Math.hypot(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
        const yawAlvo = dJog < 7.0 ? Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z) : loja.yaw;
        e.yaw = aproximarAngulo(e.yaw, yawAlvo, dt * 4.0);
      }
      e.modoAnim = 'idle';
      return;
    }

    if (e.papelVila === 'capinador') {
      this.atualizarCapinador(e, ctx, dt);
      return;
    }

    if (e.papelVila === 'agricultor' && vilaAlvo.celulasHorta.length > 0) {
      const hortaProntaId = this.plantacaoProntaPorVila.get(vilaNpcId) ?? null;
      const ehAgricultorPrincipal =
        e.npcChave?.endsWith(':morador:4') ||
        !this.entidades.some(
          (o) =>
            o !== e &&
            o.vida > 0 &&
            o.papelVila === 'agricultor' &&
            (o.vilaId ?? 'principal') === vilaNpcId &&
            Boolean(o.npcChave?.endsWith(':morador:4')),
        );
      if (hortaProntaId && ehAgricultorPrincipal) {
        const horta =
          vilaAlvo.hortas.find((h) => h.id === hortaProntaId) ?? vilaAlvo.hortas[0];
        if (horta) {
          if (!e.marcadorExclamacao) {
            const marcador = this.criarMarcadorExclamacao3D(0xa3e635);
            e.inst.root.add(marcador);
            e.marcadorExclamacao = marcador;
          }
          e.marcadorExclamacao.visible = true;
          this.animarMarcadorExclamacao(e.marcadorExclamacao, ctx.tempo);
          const alvoX = horta.centroX + 3.05;
          const alvoZ = horta.centroZ;
          const dHorta = Math.hypot(alvoX - e.x, alvoZ - e.z);
          if (dHorta > 0.65) {
            this.moverEmDirecao(e, alvoX, alvoZ, e.def.velocidade * 0.95, dt, ctxVila);
            e.modoAnim = 'walk';
          } else {
            const dJog = Math.hypot(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
            const yawAlvo =
              dJog < 10.0
                ? Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z)
                : Math.atan2(horta.centroX - e.x, horta.centroZ - e.z);
            e.yaw = aproximarAngulo(e.yaw, yawAlvo, dt * 4.0);
            e.modoAnim = 'idle';
          }
          return;
        }
      }
      if (e.marcadorExclamacao) {
        e.marcadorExclamacao.visible = false;
      }
      const celulas = vilaAlvo.celulasHorta;
      const cel = celulas[e.hortaCelulaIdx % celulas.length];
      if (e.tempoTrabalhoVila > 0) {
        e.tempoTrabalhoVila -= dt;
        e.modoAnim = 'enxada';
        if (e.tempoTrabalhoVila <= 0) {
          e.hortaCelulaIdx = (e.hortaCelulaIdx + 1) % celulas.length;
        }
        return;
      }
      const dCel = Math.hypot(cel.x - e.x, cel.z - e.z);
      if (dCel > 0.48) {
        this.moverEmDirecao(e, cel.x, cel.z, e.def.velocidade * 0.92, dt, ctxVila);
        e.modoAnim = 'walk';
      } else {
        e.tempoTrabalhoVila = 1.6 + Math.random() * 0.9;
        e.modoAnim = 'enxada';
      }
      return;
    }

    if (e.papelVila === 'condutor_animal') {
      e.anguloPasseioVila += dt * 0.11;
      // Passeio com a vaca pelo lado de fora da vila (fora das casas, da cerca e da horta)
      const raioPasseio = raioPerimetroExternoVila(ctx.vila.raio);
      const tx = ctx.vila.centroX + Math.cos(e.anguloPasseioVila) * raioPasseio;
      const tz = ctx.vila.centroZ + Math.sin(e.anguloPasseioVila) * raioPasseio;
      this.moverEmDirecao(e, tx, tz, e.def.velocidade * 0.85, dt, ctx);
      e.modoAnim = 'walk';
      return;
    }

    if (e.papelVila === 'cuidador_galinhas') {
      if (e.tempoTrabalhoVila > 0) {
        e.tempoTrabalhoVila -= dt;
        e.modoAnim = 'semear';
        return;
      }
      e.tempoDecisao -= dt;
      const dAlvo = Math.hypot(e.alvoX - e.x, e.alvoZ - e.z);
      if (dAlvo > 0.55) {
        this.moverEmDirecao(e, e.alvoX, e.alvoZ, e.def.velocidade * 0.85, dt, ctx);
        e.modoAnim = 'walk';
      } else {
        e.tempoTrabalhoVila = 1.25;
        ctx.emitirParticulasSementes?.(
          e.x + Math.sin(e.yaw) * 0.7,
          e.y + 0.85,
          e.z + Math.cos(e.yaw) * 0.7,
        );
        // Volta pelo lado de fora da vila (fora do anel de casas, cerca e horta)
        e.anguloPasseioVila += 0.55 + Math.random() * 0.25;
        const raioFora = raioPerimetroExternoVila(ctx.vila.raio);
        e.alvoX = ctx.vila.centroX + Math.cos(e.anguloPasseioVila) * raioFora;
        e.alvoZ = ctx.vila.centroZ + Math.sin(e.anguloPasseioVila) * raioFora;
        e.tempoDecisao = 3.5 + Math.random() * 2.5;
        e.modoAnim = 'semear';
      }
      return;
    }
    // Se houver monstro muito perto, corre em direção à praça central da vila
    let ameaca: EntidadeAtiva | null = null;
    let menorDSq = 9.0 * 9.0;
    for (let i = 0; i < this.entidades.length; i++) {
      const o = this.entidades[i];
      if (o.def.comportamento !== 'hostil' || o.ehAldeia) continue;
      const dx = o.x - e.x;
      const dz = o.z - e.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < menorDSq) {
        menorDSq = dSq;
        ameaca = o;
      }
    }
    if (ameaca) {
      const fx = e.x + (e.x - ameaca.x) * 2;
      const fz = e.z + (e.z - ameaca.z) * 2;
      this.moverEmDirecao(e, fx, fz, e.def.velocidadePerseguicao, dt, ctx);
      e.modoAnim = 'walk';
      return;
    }

    e.tempoDecisao -= dt;
    const dAlvo = Math.hypot(e.alvoX - e.x, e.alvoZ - e.z);
    if (e.tempoDecisao <= 0) {
      const pts = ctx.vila.pontosPatrulha;
      if (pts.length > 0 && Math.random() < 0.72) {
        const pt = pts[Math.floor(Math.random() * pts.length)];
        e.alvoX = pt.x + (Math.random() - 0.5) * 3.0;
        e.alvoZ = pt.z + (Math.random() - 0.5) * 3.0;
      } else {
        const ang = Math.random() * Math.PI * 2;
        e.alvoX = ctx.vila.centroX + Math.cos(ang) * (2.5 + Math.random() * 5.0);
        e.alvoZ = ctx.vila.centroZ + Math.sin(ang) * (2.5 + Math.random() * 5.0);
      }
      e.tempoDecisao = 3.0 + Math.random() * 4.0;
    }

    if (dAlvo > 0.45) {
      this.moverEmDirecao(e, e.alvoX, e.alvoZ, e.def.velocidade, dt, ctx);
      e.modoAnim = 'walk';
    } else {
      e.modoAnim = 'idle';
    }
  }

  /** Ativa/desativa o evento Lua Sangrenta (nenhum guarda sai à noite e diabretes voam pelo mundo). */
  definirLuaSangrenta(ativo: boolean): void {
    this.luaSangrenta = ativo;
    if (!ativo) {
      this.acumuladorSpawnDiabrete = 0;
    }
  }

  private atualizarGuarda(e: EntidadeAtiva, ctx: ContextoAtualizacaoCriaturas, dt: number): void {
    if (e.ehCidadeNpc) {
      if (e.marcadorBravo) e.marcadorBravo.visible = false;
      if (this.luaSangrenta && ehNoiteEvento(ctx.hora)) {
        e.inst.root.visible = false;
        e.modoAnim = 'idle';
        return;
      }
      if (!e.inst.root.visible) {
        e.inst.root.visible = true;
      }
      if (e.ehGuardaEstaticoCidade) {
        // Guarda fixo (entrada da cidade ou estrada da porta do castelo)
        const dOrig = Math.hypot(e.origemX - e.x, e.origemZ - e.z);
        if (dOrig > 0.35) {
          this.moverEmDirecao(e, e.origemX, e.origemZ, e.def.velocidade, dt, ctx);
          e.modoAnim = 'walk';
        } else {
          const dJog = Math.hypot(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
          const yawAlvo =
            dJog < 4.5
              ? Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z)
              : (e.yawFixo ?? e.yaw);
          e.yaw = aproximarAngulo(e.yaw, yawAlvo, dt * 3.5);
          e.modoAnim = 'idle';
        }
        return;
      }
      // 6 guardas patrulhando em rota contínua pelos setores da cidade e muralhas
      const dAlvo = Math.hypot(e.alvoX - e.x, e.alvoZ - e.z);
      e.tempoDecisao -= dt;
      if (dAlvo <= 0.75) {
        if ((e.cidadePausaRestante ?? 0) > 0) {
          e.cidadePausaRestante = (e.cidadePausaRestante ?? 0) - dt;
          e.modoAnim = 'idle';
          return;
        }
        const pts = e.cidadePontosPatrulha;
        if (pts && pts.length > 0) {
          const idx = ((e.cidadePatrulhaIdx ?? 0) + 1) % pts.length;
          e.cidadePatrulhaIdx = idx;
          e.alvoX = pts[idx].x + (Math.random() - 0.5) * 1.4;
          e.alvoZ = pts[idx].z + (Math.random() - 0.5) * 1.4;
        }
        e.cidadePausaRestante = 1.0 + Math.random() * 1.8;
        e.tempoDecisao = 14 + Math.random() * 6;
      } else if (e.tempoDecisao <= 0) {
        const pts = e.cidadePontosPatrulha;
        if (pts && pts.length > 0) {
          const idx = ((e.cidadePatrulhaIdx ?? 0) + 1) % pts.length;
          e.cidadePatrulhaIdx = idx;
          e.alvoX = pts[idx].x + (Math.random() - 0.5) * 1.4;
          e.alvoZ = pts[idx].z + (Math.random() - 0.5) * 1.4;
        }
        e.tempoDecisao = 14 + Math.random() * 6;
      }
      if (dAlvo > 0.6) {
        this.moverEmDirecao(e, e.alvoX, e.alvoZ, e.def.velocidade * 1.05, dt, ctx);
        e.modoAnim = 'walk';
      } else {
        e.modoAnim = 'idle';
      }
      return;
    }

    // Em modo combate da vila (furto > 3 vegetais), o guarda acorda (exceto durante Lua Sangrenta à noite)
    if (e.furiaVila && !(this.luaSangrenta && ehNoiteEvento(ctx.hora))) {
      if (e.dormindoNaCasa) {
        e.dormindoNaCasa = false;
        e.inst.root.visible = true;
      }
      if (e.marcadorBravo) {
        e.marcadorBravo.visible = true;
        this.animarMarcadorBravo(e.marcadorBravo, ctx.tempo);
      }
      this.executarAtaqueVila(e, ctx, dt, Math.max(8, e.def.dano), Math.max(2.15, e.def.raioAtaque), false);
      return;
    }
    if (e.marcadorBravo) e.marcadorBravo.visible = false;

    let vilaAlvo = ctx.vila;
    if (e.vilaId === 'outra' && ctx.outraVila?.ativa) {
      vilaAlvo = ctx.outraVila;
    } else if (e.vilaId && e.vilaId !== 'principal' && ctx.vilasExtras) {
      const extra = ctx.vilasExtras.find((ve) => ve.id === e.vilaId && ve.vila.ativa);
      if (extra) vilaAlvo = extra.vila;
    }
    const ctxVila: ContextoAtualizacaoCriaturas =
      vilaAlvo === ctx.vila ? ctx : { ...ctx, vila: vilaAlvo };
    const emergenciaInvasao =
      (e.vilaId === 'outra'
        ? this.vilaInvadidaOutra
        : e.vilaId && e.vilaId !== 'principal'
          ? this.vilasInvadidasSet.has(e.vilaId)
          : this.vilaInvadidaPrincipal) ||
      (Boolean(this.lobisomemEventoVilaId) && (e.vilaId ?? 'principal') === this.lobisomemEventoVilaId);

    // Guarda vigia conforme turno ('dia' ou 'noite'), mas acorda na hora se houver invasão
    if (this.gerenciarSonoNaCasa(e, ctxVila, dt, emergenciaInvasao)) return;

    // Intercepta qualquer monstro hostil se aproximando do guarda ou da vila
    let alvoMonstro: EntidadeAtiva | null = null;
    let menorDistSq = Infinity;
    const raioDetSq = e.def.raioDeteccao * e.def.raioDeteccao;
    const raioProtecaoVila = Math.max(
      26,
      vilaAlvo.temMuretaNivel8 && vilaAlvo.raioMureta > 0
        ? vilaAlvo.raioMureta + 6
        : vilaAlvo.raio + 8,
    );
    const raioProtecaoSq = raioProtecaoVila * raioProtecaoVila;
    for (let i = 0; i < this.entidades.length; i++) {
      const o = this.entidades[i];
      if (o.def.comportamento !== 'hostil' || o.ehAldeia || o.ehCacadorAmaldicoado || o.vida <= 0) continue;
      if (o.def.voa && o.y - vilaAlvo.alturaBase > 4.2) continue;
      const dgx = o.x - e.x;
      const dgz = o.z - e.z;
      const distGuardaSq = dgx * dgx + dgz * dgz;
      const dvx = o.x - vilaAlvo.centroX;
      const dvz = o.z - vilaAlvo.centroZ;
      const distVilaSq = dvx * dvx + dvz * dvz;
      if (distGuardaSq <= raioDetSq || distVilaSq <= raioProtecaoSq) {
        if (distGuardaSq < menorDistSq) {
          menorDistSq = distGuardaSq;
          alvoMonstro = o;
        }
      }
    }

    if (alvoMonstro) {
      const d = this.moverEmDirecao(e, alvoMonstro.x, alvoMonstro.z, e.def.velocidadePerseguicao, dt, ctxVila);
      e.modoAnim = 'walk';
      if (d <= Math.max(1.85, e.def.raioAtaque) && e.cooldownAtaque <= 0) {
        e.cooldownAtaque = e.def.cooldownAtaque;
        e.tempoAtaqueAnim = 0.55;
        alvoMonstro.vida -= e.def.dano;
        const kx = alvoMonstro.x - e.x;
        const kz = alvoMonstro.z - e.z;
        const kn = Math.hypot(kx, kz) || 1;
        alvoMonstro.knockX = (kx / kn) * 5.5;
        alvoMonstro.knockZ = (kz / kn) * 5.5;
        alvoMonstro.danoFlash = 0.25;
        this.aplicarMaterialFlash(alvoMonstro);
      }
      return;
    }

    // Raio de patrulha acompanha expansão da vila ou lado interno da mureta nível 7
    const raioPatrulha =
      vilaAlvo.temMuretaNivel8 && vilaAlvo.raioMureta > 0
        ? Math.max(12.5, vilaAlvo.raioMureta - 2.3)
        : Math.max(14.4, vilaAlvo.raio + 1.0);

    const distVilaAtual = Math.hypot(e.x - vilaAlvo.centroX, e.z - vilaAlvo.centroZ);
    if (distVilaAtual < Math.max(11.5, raioPatrulha - 2.5)) {
      const dx = e.x - vilaAlvo.centroX;
      const dz = e.z - vilaAlvo.centroZ;
      const n = Math.hypot(dx, dz) || 1;
      e.alvoX = vilaAlvo.centroX + (dx / n) * raioPatrulha;
      e.alvoZ = vilaAlvo.centroZ + (dz / n) * raioPatrulha;
      this.moverEmDirecao(e, e.alvoX, e.alvoZ, e.def.velocidade, dt, ctxVila);
      e.modoAnim = 'walk';
      return;
    }

    e.tempoDecisao -= dt;
    const dAlvo = Math.hypot(e.alvoX - e.x, e.alvoZ - e.z);
    if (e.tempoDecisao <= 0 || dAlvo < 0.6) {
      if (!vilaAlvo.temMuretaNivel8 && vilaAlvo.pontosPatrulhaExternos.length > 0 && vilaAlvo.raio <= 15) {
        const pts = vilaAlvo.pontosPatrulhaExternos;
        const pt = pts[Math.floor(Math.random() * pts.length)];
        e.alvoX = pt.x + (Math.random() - 0.5) * 1.4;
        e.alvoZ = pt.z + (Math.random() - 0.5) * 1.4;
      } else {
        const ang = Math.random() * Math.PI * 2;
        e.alvoX = vilaAlvo.centroX + Math.cos(ang) * raioPatrulha;
        e.alvoZ = vilaAlvo.centroZ + Math.sin(ang) * raioPatrulha;
      }
      e.tempoDecisao = 4.5 + Math.random() * 4.0;
    }

    if (dAlvo > 0.45) {
      this.moverEmDirecao(e, e.alvoX, e.alvoZ, e.def.velocidade, dt, ctxVila);
      e.modoAnim = 'walk';
    } else {
      const angFora = Math.atan2(e.x - vilaAlvo.centroX, e.z - vilaAlvo.centroZ);
      e.yaw = aproximarAngulo(e.yaw, angFora, dt * 2.5);
      e.modoAnim = 'idle';
    }
  }

  private buscarNpcAlvoParaMonstro(
    e: EntidadeAtiva,
    ctx: ContextoAtualizacaoCriaturas,
    raioMax: number,
  ): EntidadeAtiva | null {
    if (e.ehLobisomemEvento && this.lobisomemEventoMortes >= MAX_MORTES_LOBISOMEM_VILA) {
      return null;
    }
    const candidatos: Array<{ uid: number; x: number; z: number; ehGuarda: boolean; ent: EntidadeAtiva }> = [];
    for (let i = 0; i < this.entidades.length; i++) {
      const o = this.entidades[i];
      if (!o.ehAldeia || o.vida <= 0 || o.dormindoNaCasa || !o.inst.root.visible) continue;
      if (o.def.comportamento !== 'guarda' && o.def.comportamento !== 'aldeao') continue;
      if (o.ehNpcEscoltaMissao && o.escoltaEstado !== 'seguindo') continue;
      if (o.papelVila === 'vendedor' || o.ehNpcMissaoEvento || o.ehNpcNecromante || o.ehEsqueletoAmigoNecromante || o.ehAjudanteEsqueletoJogador) continue;
      if (!e.ehLobisomemEvento && !o.ehNpcEscoltaMissao) {
        const vAlvo = o.vilaId === 'outra' && ctx.outraVila?.ativa ? ctx.outraVila : ctx.vila;
        if (
          vAlvo.ativa &&
          vAlvo.temMuretaNivel8 &&
          vAlvo.raioMureta > 0 &&
          Math.hypot(o.x - vAlvo.centroX, o.z - vAlvo.centroZ) < vAlvo.raioMureta - 0.5
        ) {
          continue;
        }
      } else if (e.ehLobisomemEvento && (o.vilaId ?? 'principal') !== this.lobisomemEventoVilaId) {
        continue;
      }
      candidatos.push({
        uid: o.uid,
        x: o.x,
        z: o.z,
        ehGuarda: o.def.comportamento === 'guarda',
        ent: o,
      });
    }
    return selecionarNpcAlvoMonstro(e.x, e.z, candidatos, raioMax)?.ent ?? null;
  }

  private atacarNpcComMonstro(
    e: EntidadeAtiva,
    alvoAldeia: EntidadeAtiva,
    ctx: ContextoAtualizacaoCriaturas,
    dt: number,
    ehVoador = false,
  ): void {
    if (alvoAldeia.ehNpcAjudante) {
      alvoAldeia.tempoFugaVila = Math.max(alvoAldeia.tempoFugaVila ?? 0, 10.0);
    }
    const distReal = this.moverEmDirecao(
      e,
      alvoAldeia.x,
      alvoAldeia.z,
      e.def.velocidadePerseguicao,
      dt,
      ctx,
      !ehVoador,
    );
    if (ehVoador) {
      const alvoY = distReal < 4.5 ? alvoAldeia.y + 1.0 : alvoAldeia.y + 3.2;
      e.y += (alvoY - e.y) * Math.min(1, dt * 2.8);
      e.modoAnim = e.tempoAtaqueAnim > 0 ? 'atk' : distReal < 5.0 ? 'swoop' : 'fly';
    } else {
      e.modoAnim =
        e.tempoAtaqueAnim > 0
          ? 'atk'
          : e.def.id === 'lobisomem_quad' || e.def.id === 'lobisomem_bipe'
            ? 'run'
            : 'walk';
    }
    const alcanceNpc = Math.max(1.55, e.def.raioAtaque);
    if (distReal <= alcanceNpc && e.cooldownAtaque <= 0) {
      e.cooldownAtaque = e.def.cooldownAtaque;
      e.tempoAtaqueAnim = 0.55;
      e.modoAnim = 'atk';
      const danoNpc = this.calcularDanoAtaque(e, Math.max(5, e.def.dano * 0.85));
      alvoAldeia.vida -= danoNpc;
      alvoAldeia.danoFlash = 0.25;
      this.aplicarMaterialFlash(alvoAldeia);
      const kx = alvoAldeia.x - e.x;
      const kz = alvoAldeia.z - e.z;
      const kn = Math.hypot(kx, kz) || 1;
      alvoAldeia.knockX = (kx / kn) * 3.8;
      alvoAldeia.knockZ = (kz / kn) * 3.8;
      if (!alvoAldeia.ehNpcEscoltaMissao) {
        this.acionarFugaAldeao(alvoAldeia, 8.0);
      }
    }
  }

  private atualizarHostil(e: EntidadeAtiva, ctx: ContextoAtualizacaoCriaturas, dt: number): void {
    const distJog = ctx.jogadorMorto
      ? Infinity
      : Math.hypot(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);

    // O Caçador Amaldiçoado ignora NPCs e persegue apenas o jogador sem nunca desistir.
    if (!e.ehCacadorAmaldicoado) {
      // Prioridade absoluta: se houver qualquer NPC próximo (até 4 tiles, ou 28 em ataque à vila), o monstro ataca o NPC
      const raioBuscaNpc = e.ehLobisomemEvento ? 18 : e.emAtaqueVila ? 28 : RAIO_PRIORIDADE_NPC_MONSTRO;
      const npcProximo4 = this.buscarNpcAlvoParaMonstro(e, ctx, raioBuscaNpc);
      if (npcProximo4) {
        e.ataqueEmAndamento = false;
        e.investidaJavaliAtiva = false;
        e.investidaJavaliPreparo = 0;
        this.atacarNpcComMonstro(e, npcProximo4, ctx, dt, false);
        return;
      }
    } else if (!ctx.jogadorMorto) {
      e.estadoHostil = 'perseguindo';
      e.tempoSemAcertarGolpe = 0;
    }
    if (e.ehLobisomemEvento && !ctx.jogadorMorto) {
      e.estadoHostil = 'perseguindo';
      e.tempoSemAcertarGolpe = 0;
    }

    // Retornando ao território inicial — ignora o jogador até chegar perto da origem
    if (e.estadoHostil === 'retornando' && e.tempoProvocado > 0 && !ctx.jogadorMorto) {
      e.estadoHostil = 'perseguindo';
      e.tempoSemAcertarGolpe = 0;
    }
    if (e.estadoHostil === 'retornando') {
      const distOrigem = Math.hypot(e.origemX - e.x, e.origemZ - e.z);
      if (distOrigem < 3.0) {
        e.estadoHostil = 'patrulha';
        e.tempoDecisao = 0.5;
      } else {
        const prevX = e.x;
        const prevZ = e.z;
        this.moverEmDirecao(e, e.origemX, e.origemZ, e.def.velocidade * 1.15, dt, ctx);
        if (Math.hypot(e.x - prevX, e.z - prevZ) < e.def.velocidade * dt * 0.3) {
          // Desvia de água/obstáculos rumo ao ponto de origem
          const espelhoX = e.x - (e.origemX - e.x);
          const espelhoZ = e.z - (e.origemZ - e.z);
          this.moverEmFuga(e, espelhoX, espelhoZ, e.def.velocidade * 1.15, dt, ctx);
        }
        e.modoAnim = 'walk';
        return;
      }
    }

    const raioDet = ctx.furtividadeJogador ? e.def.raioDeteccao * 0.5 : e.def.raioDeteccao;
    if (e.estadoHostil === 'patrulha' && !ctx.jogadorMorto && distJog <= raioDet && e.cooldownReagressao <= 0) {
      e.estadoHostil = 'perseguindo';
      e.tempoSemAcertarGolpe = 0;
      ctx.onSomCriatura?.({
        fase: 'combate',
        tipo: e.def.id,
        uid: e.uid,
        x: e.x,
        z: e.z,
        distancia: distJog,
      });
    }

    if (e.estadoHostil === 'perseguindo') {
      // Comportamento especial do javali: mantém distância ao seguir e investe em linha reta (4× vel, 15 tiles)
      if (e.def.id === 'javali') {
        this.atualizarCombateJavali(e, ctx, dt, distJog);
        return;
      }

      if (!e.ehCacadorAmaldicoado && !e.ehLobisomemEvento) {
        e.tempoSemAcertarGolpe += dt;
        const tempoMax = e.def.tempoDesistenciaSeg ?? TEMPO_DESISTENCIA_PADRAO;
        if (ctx.jogadorMorto || e.tempoSemAcertarGolpe >= tempoMax || (distJog > e.def.raioDeteccao * 2.2 && e.tempoProvocado <= 0)) {
          e.estadoHostil = 'retornando';
          e.cooldownReagressao = COOLDOWN_REAGRESSAO_SEG;
          e.tempoSemAcertarGolpe = 0;
          e.tempoProvocado = 0;
          return;
        }
      }

      const ehRangedBruxa = e.def.id === 'bruxa';
      const ehRangedCacto = e.def.id === 'cacto';
      const ehRangedInseto = e.def.id === 'formiga';
      const ehAtirador6Tiles = ehRangedBruxa || ehRangedCacto || ehRangedInseto;
      const esc = this.obterEscalaEfetiva(e);

      // Troll: se abaixa, arranca uma pedra do chão e arremessa no jogador até 10 tiles
      if (e.def.id === 'troll' && e.arremessoTrollEmAndamento) {
        e.arremessoTrollProgresso = (e.arremessoTrollProgresso ?? 0) + dt / 1.8;
        const angAlvo = Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
        e.yaw = aproximarAngulo(e.yaw, angAlvo, dt * 4.5);
        e.modoAnim = 'arremesso';

        const fwdX = Math.sin(e.yaw);
        const fwdZ = Math.cos(e.yaw);
        const leftX = fwdZ;
        const leftZ = -fwdX;

        if (!e.arremessoTrollJaArrancou && e.arremessoTrollProgresso >= 0.32) {
          e.arremessoTrollJaArrancou = true;
          ctx.onParticulasCriatura?.(
            e.x + fwdX * 0.85 * esc + leftX * 0.55 * esc,
            e.y + 0.2,
            e.z + fwdZ * 0.85 * esc + leftZ * 0.55 * esc,
            0x8c877c,
            12,
          );
        }

        if (!e.arremessoTrollJaLancou && !ctx.jogadorMorto && e.arremessoTrollProgresso >= 0.72) {
          e.arremessoTrollJaLancou = true;
          e.tempoSemAcertarGolpe = 0;
          const danoPedra = this.calcularDanoAtaque(e);
          ctx.onDisparoProjetilMonstro?.({
            tipo: 'pedra_troll',
            origemX: e.x + fwdX * 0.7 * esc + leftX * 0.45 * esc,
            origemY: e.y + 1.45 * esc,
            origemZ: e.z + fwdZ * 0.7 * esc + leftZ * 0.45 * esc,
            alvoX: ctx.jogadorX,
            alvoY: ctx.jogadorY + 1.10,
            alvoZ: ctx.jogadorZ,
            dano: danoPedra,
            origemNome: e.def.nome,
          });
        }

        if (e.arremessoTrollProgresso >= 1) {
          e.arremessoTrollEmAndamento = false;
        }
        return;
      }

      // Enquanto executa a animação de golpe (ou disparo à distância de bruxa/cacto/inseto), vira-se e avança para o jogador
      if (e.ataqueEmAndamento) {
        e.ataqueProgresso += dt / Math.max(0.2, e.ataqueDuracao);
        const angAlvo = Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
        e.yaw = aproximarAngulo(e.yaw, angAlvo, dt * 9.5);
        if (!ehAtirador6Tiles && !ctx.jogadorMorto && e.ataqueProgresso < 0.55) {
          const distPararGolpe = Math.max(0.8, e.def.raioAtaque * 0.52);
          if (distJog > distPararGolpe) {
            this.moverEmDirecao(e, ctx.jogadorX, ctx.jogadorZ, e.def.velocidadePerseguicao * 0.58, dt, ctx);
          }
        }
        e.modoAnim = 'atk';
        if (!e.ataqueJaAcertou && !ctx.jogadorMorto) {
          if (ehAtirador6Tiles) {
            if (e.ataqueProgresso >= 0.45) {
              e.ataqueJaAcertou = true;
              e.tempoSemAcertarGolpe = 0;
              const tipoProj: TipoProjetilMonstro = ehRangedBruxa
                ? 'energia_roxa'
                : ehRangedCacto
                  ? 'espinho_cacto'
                  : 'acido_inseto';
              const danoBase = ehRangedInseto ? Math.max(4, e.def.dano + 2) : e.def.dano;
              const danoProj = this.calcularDanoAtaque(e, danoBase);
              const fwdX = Math.sin(e.yaw);
              const fwdZ = Math.cos(e.yaw);
              const altOrig = ehRangedInseto ? 0.55 * esc : ehRangedCacto ? 1.05 * esc : 1.35 * esc;
              ctx.onDisparoProjetilMonstro?.({
                tipo: tipoProj,
                origemX: e.x + fwdX * 0.45 * esc,
                origemY: e.y + altOrig,
                origemZ: e.z + fwdZ * 0.45 * esc,
                alvoX: ctx.jogadorX,
                alvoY: ctx.jogadorY + 1.10,
                alvoZ: ctx.jogadorZ,
                dano: danoProj,
                origemNome: e.def.nome,
              });
            }
          } else if (this.cooldownGlobalDano <= 0) {
            // ctx.jogadorY é a altura dos pés; avaliarColisaoArmaMonstro subtrai 0.5, então +1.35 alinha ao centro do tronco (+0.85).
            const hit = avaliarColisaoArmaMonstro({
              monstroX: e.x,
              monstroY: e.y,
              monstroZ: e.z,
              monstroYaw: e.yaw,
              escala: esc,
              alcanceArma: e.def.raioAtaque,
              progressoAnim: e.ataqueProgresso,
              jogadorX: ctx.jogadorX,
              jogadorY: ctx.jogadorY + 1.35,
              jogadorZ: ctx.jogadorZ,
              golpeDiagonal: CRIATURAS_GOLPE_DIAGONAL.has(e.def.id),
            });
            if (hit.acertou) {
              e.ataqueJaAcertou = true;
              e.tempoSemAcertarGolpe = 0;
              this.cooldownGlobalDano = COOLDOWN_DANO_JOGADOR;
              ctx.onDanoJogador(this.calcularDanoAtaque(e), e.nomeChefe ?? e.def.nome);
            }
          }
        }
        if (e.ataqueProgresso >= 1) {
          e.ataqueEmAndamento = false;
        }
        return;
      }

      // Troll arremessa pedra se jogador estiver entre 4.2m e 10m (até 10 tiles)
      if (
        e.def.id === 'troll' &&
        distJog <= 10.0 &&
        distJog > 4.2 &&
        (e.cooldownArremessoTroll ?? 0) <= 0
      ) {
        e.cooldownArremessoTroll = 4.2;
        e.cooldownAtaque = Math.max(e.cooldownAtaque, 2.0);
        e.arremessoTrollEmAndamento = true;
        e.arremessoTrollProgresso = 0;
        e.arremessoTrollJaArrancou = false;
        e.arremessoTrollJaLancou = false;
        e.tempoSemAcertarGolpe = 0;
        e.modoAnim = 'arremesso';
        ctx.onSomCriatura?.({
          fase: 'combate',
          tipo: e.def.id,
          uid: e.uid,
          x: e.x,
          z: e.z,
          distancia: distJog,
        });
        return;
      }

      const alcanceEfetivo = ehAtirador6Tiles ? 6.0 : e.def.raioAtaque;
      const distParar = ehAtirador6Tiles ? 4.8 : Math.max(0.95, e.def.raioAtaque * 0.72);

      // Aproxima-se até a distância de ataque (mantendo folga mínima para não sobrepor o jogador)
      if (distJog > distParar) {
        this.moverEmDirecao(e, ctx.jogadorX, ctx.jogadorZ, e.def.velocidadePerseguicao, dt, ctx);
        e.modoAnim = e.def.id === 'lobisomem_quad' || e.def.id === 'lobisomem_bipe' ? 'run' : 'walk';
      } else if (ehRangedBruxa && distJog < 2.8 && distJog > 0.1) {
        const recX = e.x - ((ctx.jogadorX - e.x) / distJog) * 2.5;
        const recZ = e.z - ((ctx.jogadorZ - e.z) / distJog) * 2.5;
        this.moverEmDirecao(e, recX, recZ, e.def.velocidade * 0.9, dt, ctx);
        e.modoAnim = 'walk';
      } else {
        const angAlvo = Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
        e.yaw = aproximarAngulo(e.yaw, angAlvo, dt * 6.0);
        e.modoAnim = 'idle';
      }

      if (distJog <= alcanceEfetivo && e.cooldownAtaque <= 0) {
        e.cooldownAtaque = e.def.cooldownAtaque;
        e.ataqueEmAndamento = true;
        e.ataqueDuracao = 0.68;
        e.ataqueProgresso = 0;
        e.ataqueJaAcertou = false;
        e.tempoAtaqueAnim = 0.68;
        e.modoAnim = 'atk';
        ctx.onSomCriatura?.({
          fase: 'combate',
          tipo: e.def.id,
          uid: e.uid,
          x: e.x,
          z: e.z,
          distancia: distJog,
        });
      }
      return;
    }

    // Patrulha: ataca guardas ou aldeões/ajudantes expostos ao ar livre dentro do raio de detecção
    const raioPatrulhaNpc = Math.max(11.0, e.def.raioDeteccao * 0.85);
    const alvoAldeia = this.buscarNpcAlvoParaMonstro(e, ctx, raioPatrulhaNpc);
    if (alvoAldeia) {
      this.atacarNpcComMonstro(e, alvoAldeia, ctx, dt, false);
      return;
    }

    // Ecossistema: lobo caça coelho e galinha quando não está perseguindo o jogador
    if (e.def.id === 'lobo' && this.tentarCacarPresa(e, RAIO_CACA_LOBO, ctx, dt)) {
      return;
    }

    // Patrulha ao redor do território inicial (raio ~10–14 blocos)
    e.tempoDecisao -= dt;
    const dAlvo = Math.hypot(e.alvoX - e.x, e.alvoZ - e.z);
    if (e.tempoDecisao <= 0) {
      if (
        e.ehEsqueletoCidade &&
        e.cidadeCentroX !== undefined &&
        e.cidadeCentroZ !== undefined &&
        e.cidadeRaioPatrulha !== undefined
      ) {
        const dCentro = Math.hypot(e.x - e.cidadeCentroX, e.z - e.cidadeCentroZ);
        if (dCentro > e.cidadeRaioPatrulha) {
          e.alvoX = e.origemX + (Math.random() - 0.5) * 4;
          e.alvoZ = e.origemZ + (Math.random() - 0.5) * 4;
        } else {
          const ang = Math.random() * Math.PI * 2;
          const r = 3 + Math.random() * 8;
          e.alvoX = e.origemX + Math.cos(ang) * r;
          e.alvoZ = e.origemZ + Math.sin(ang) * r;
        }
      } else {
        const ang = Math.random() * Math.PI * 2;
        const r = 4 + Math.random() * 10;
        e.alvoX = e.origemX + Math.cos(ang) * r;
        e.alvoZ = e.origemZ + Math.sin(ang) * r;
      }
      e.tempoDecisao = 3.0 + Math.random() * 4.0;
    }

    if (dAlvo > 0.5) {
      this.moverEmDirecao(e, e.alvoX, e.alvoZ, e.def.velocidade, dt, ctx);
      e.modoAnim = 'walk';
    } else {
      e.modoAnim = 'idle';
    }
  }

  /**
   * Comportamento de combate exclusivo do javali:
   * - Não persegue para bater corpo a corpo: segue o jogador mantendo distância (6.5..10.5 tiles).
   * - Quando decide atacar, trava uma linha reta, abaixa as presas brevemente e dispara em
   *   4× a velocidade de perseguição por 15 tiles, causando dano alto ao acertar (1× por investida).
   * - Ao completar os 15 tiles (ou bater em obstáculo/água), para e volta a manter distância.
   */
  private atualizarCombateJavali(
    e: EntidadeAtiva,
    ctx: ContextoAtualizacaoCriaturas,
    dt: number,
    distJog: number,
  ): void {
    const DIST_MIN_MANTER = 6.5;
    const DIST_MAX_MANTER = 10.5;
    const DIST_INVESTIDA = 15.0;
    const MULT_VEL_INVESTIDA = 4.0;
    const TEMPO_PREPARO_INVESTIDA = 0.32;
    const COOLDOWN_INVESTIDA = 2.6;
    const RAIO_IMPACTO = 1.65;
    const esc = this.obterEscalaEfetiva(e);

    if (e.cooldownInvestidaJavali && e.cooldownInvestidaJavali > 0) {
      e.cooldownInvestidaJavali = Math.max(0, e.cooldownInvestidaJavali - dt);
    }

    // 1. Em investida ativa: corre em linha reta a 4× a velocidade de perseguição por 15 tiles
    if (e.investidaJavaliAtiva) {
      const dirX = e.investidaJavaliDirX ?? Math.sin(e.yaw);
      const dirZ = e.investidaJavaliDirZ ?? Math.cos(e.yaw);
      const velInvestida = e.def.velocidadePerseguicao * MULT_VEL_INVESTIDA;
      const distTotalPasso = Math.min(e.investidaJavaliRestante ?? 0, velInvestida * dt);
      const passos = Math.max(1, Math.ceil(distTotalPasso / 0.45));
      const tamPasso = distTotalPasso / passos;

      let andou = 0;
      let bloqueado = false;
      for (let i = 0; i < passos; i++) {
        let nx = e.x + dirX * tamPasso;
        let nz = e.z + dirZ * tamPasso;
        if (ctx.resolverColisao) {
          const [cx, cz] = ctx.resolverColisao(nx, nz, e.ySoloCache, e.alturaCorpo * esc, e.raioCorpo);
          if (Math.hypot(cx - nx, cz - nz) > 0.3) {
            bloqueado = true;
            break;
          }
          nx = cx;
          nz = cz;
        }
        if (ctx.estaBloqueadoCaverna?.(nx, nz, e.ySoloCache)) {
          bloqueado = true;
          break;
        }
        const am = ctx.amostrarMundo(nx, nz, e.ySoloCache);
        if (
          !am ||
          !Number.isFinite(am.altura) ||
          am.altura < LIMITE_QUEDA_ABISMO_CRIATURA ||
          am.ehAgua ||
          am.altura - e.ySoloCache > 1.45
        ) {
          bloqueado = true;
          break;
        }
        e.x = nx;
        e.z = nz;
        e.ySoloCache = am.altura;
        e.y = am.altura;
        andou += tamPasso;

        // Colisão da investida com o jogador (acerta no máximo 1 vez por investida)
        if (!e.investidaJavaliAcertou && !ctx.jogadorMorto && this.cooldownGlobalDano <= 0) {
          const dj = Math.hypot(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
          if (dj <= RAIO_IMPACTO * esc && Math.abs(ctx.jogadorY - e.y) < 1.9) {
            e.investidaJavaliAcertou = true;
            e.tempoSemAcertarGolpe = 0;
            this.cooldownGlobalDano = COOLDOWN_DANO_JOGADOR;
            ctx.onDanoJogador(this.calcularDanoAtaque(e), e.nomeChefe ?? e.def.nome);
            ctx.onParticulasCriatura?.(e.x, e.y + 0.55 * esc, e.z, 0xcabca0, 10);
          }
        }
      }

      e.yaw = Math.atan2(dirX, dirZ);
      e.modoAnim = 'run';
      e.investidaJavaliRestante = (e.investidaJavaliRestante ?? 0) - andou;

      if (bloqueado || e.investidaJavaliRestante <= 0.05) {
        e.investidaJavaliAtiva = false;
        e.investidaJavaliRestante = 0;
        e.cooldownInvestidaJavali = COOLDOWN_INVESTIDA;
        e.tempoSemAcertarGolpe = 0;
        e.modoAnim = 'idle';
        if (bloqueado) {
          ctx.onParticulasCriatura?.(e.x, e.y + 0.35, e.z, 0x9b8c74, 6);
        }
      }
      return;
    }

    // 2. Desistência normal (apenas quando NÃO está no meio da investida)
    e.tempoSemAcertarGolpe += dt;
    const tempoMax = e.def.tempoDesistenciaSeg ?? TEMPO_DESISTENCIA_PADRAO;
    if (ctx.jogadorMorto || e.tempoSemAcertarGolpe >= tempoMax || (distJog > e.def.raioDeteccao * 2.2 && e.tempoProvocado <= 0)) {
      e.estadoHostil = 'retornando';
      e.cooldownReagressao = COOLDOWN_REAGRESSAO_SEG;
      e.investidaJavaliPreparo = 0;
      e.investidaJavaliAtiva = false;
      e.tempoSemAcertarGolpe = 0;
      e.tempoProvocado = 0;
      return;
    }

    // 3. Preparação curta antes da investida (abaixa as presas e trava a direção reta)
    if (e.investidaJavaliPreparo && e.investidaJavaliPreparo > 0) {
      e.investidaJavaliPreparo -= dt;
      const angAlvo = Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
      e.yaw = aproximarAngulo(e.yaw, angAlvo, dt * 7.5);
      e.modoAnim = 'atk';
      if (e.investidaJavaliPreparo <= 0) {
        e.investidaJavaliPreparo = 0;
        const dx = ctx.jogadorX - e.x;
        const dz = ctx.jogadorZ - e.z;
        const d = Math.hypot(dx, dz);
        e.investidaJavaliDirX = d > 0.05 ? dx / d : Math.sin(e.yaw);
        e.investidaJavaliDirZ = d > 0.05 ? dz / d : Math.cos(e.yaw);
        e.yaw = Math.atan2(e.investidaJavaliDirX, e.investidaJavaliDirZ);
        e.investidaJavaliRestante = DIST_INVESTIDA;
        e.investidaJavaliAcertou = false;
        e.investidaJavaliAtiva = true;
        e.modoAnim = 'run';
        ctx.onParticulasCriatura?.(e.x, e.y + 0.15, e.z, 0x9b8c74, 8);
        ctx.onSomCriatura?.({
          fase: 'combate',
          tipo: e.def.id,
          uid: e.uid,
          x: e.x,
          z: e.z,
          distancia: distJog,
        });
      }
      return;
    }

    // 4. Segue o jogador apenas para manter distância de investida (6.5..10.5 tiles)
    const dirX = distJog > 0.05 ? (ctx.jogadorX - e.x) / distJog : Math.sin(e.yaw);
    const dirZ = distJog > 0.05 ? (ctx.jogadorZ - e.z) / distJog : Math.cos(e.yaw);

    if (distJog > DIST_MAX_MANTER) {
      this.moverEmDirecao(e, ctx.jogadorX, ctx.jogadorZ, e.def.velocidadePerseguicao, dt, ctx);
      e.modoAnim = 'walk';
    } else if (distJog < DIST_MIN_MANTER) {
      const recX = e.x - dirX * 4.5;
      const recZ = e.z - dirZ * 4.5;
      this.moverEmDirecao(e, recX, recZ, e.def.velocidadePerseguicao * 1.05, dt, ctx);
      e.yaw = aproximarAngulo(e.yaw, Math.atan2(dirX, dirZ), dt * 6.0);
      e.modoAnim = 'walk';
    } else {
      if (!e.javaliStrafeDir) e.javaliStrafeDir = Math.random() < 0.5 ? 1 : -1;
      const perpX = -dirZ * e.javaliStrafeDir;
      const perpZ = dirX * e.javaliStrafeDir;
      const alvoLatX = e.x + perpX * 2.5;
      const alvoLatZ = e.z + perpZ * 2.5;
      this.moverEmDirecao(e, alvoLatX, alvoLatZ, e.def.velocidade * 1.25, dt, ctx);
      e.yaw = aproximarAngulo(e.yaw, Math.atan2(dirX, dirZ), dt * 6.0);
      e.modoAnim = 'walk';
    }

    // Decide iniciar a investida reta quando o cooldown acaba e há espaço
    if ((e.cooldownInvestidaJavali ?? 0) <= 0 && distJog >= 3.0 && distJog <= 13.0) {
      e.investidaJavaliPreparo = TEMPO_PREPARO_INVESTIDA;
      e.javaliStrafeDir = e.javaliStrafeDir === 1 ? -1 : 1;
      e.modoAnim = 'atk';
      ctx.onSomCriatura?.({
        fase: 'combate',
        tipo: e.def.id,
        uid: e.uid,
        x: e.x,
        z: e.z,
        distancia: distJog,
      });
    }
  }

  /** IA hiperagressiva para qualquer monstro ou animal corrompido por um Cristal Sombrio. */
  private atualizarCorrompido(e: EntidadeAtiva, ctx: ContextoAtualizacaoCriaturas, dt: number): void {
    const raioAgro = Math.max(18, e.def.raioDeteccao * 1.65);
    const raioAgroSq = raioAgro * raioAgro;

    // Procura o alvo vivo mais próximo: jogador ou qualquer outra criatura/animal/NPC próximo
    let distJog = Infinity;
    if (!ctx.jogadorMorto) {
      const djx = ctx.jogadorX - e.x;
      const djz = ctx.jogadorZ - e.z;
      const djSq = djx * djx + djz * djz;
      if (djSq <= raioAgroSq) {
        distJog = Math.sqrt(djSq);
      }
    }

    let alvoEnt: EntidadeAtiva | null = null;
    let melhorDist = distJog;
    for (let i = 0; i < this.entidades.length; i++) {
      const o = this.entidades[i];
      if (o.uid === e.uid || o.vida <= 0 || o.dormindoNaCasa) continue;
      const ox = o.x - e.x;
      const oz = o.z - e.z;
      const dSq = ox * ox + oz * oz;
      if (dSq > raioAgroSq) continue;
      const d = Math.sqrt(dSq);
      if (d < melhorDist) {
        melhorDist = d;
        alvoEnt = o;
      }
    }

    const velPerseg = Math.max(3.6, e.def.velocidadePerseguicao * 1.18);
    const alcanceAtk = Math.max(2.05, e.def.raioAtaque * 1.35 + e.raioCorpo * 0.35);
    const danoCorrompido = this.calcularDanoAtaque(e, e.def.dano, true);

    if (alvoEnt) {
      e.estadoHostil = 'perseguindo';
      const distReal = this.moverEmDirecao(e, alvoEnt.x, alvoEnt.z, velPerseg, dt, ctx, !e.def.voa);
      if (e.def.voa) {
        const alvoY = distReal < 4.5 ? alvoEnt.y + 1.0 : alvoEnt.y + 2.8;
        e.y += (alvoY - e.y) * Math.min(1, dt * 2.8);
        e.modoAnim = e.tempoAtaqueAnim > 0 ? 'atk' : distReal < 5.0 ? 'swoop' : 'fly';
      } else {
        e.modoAnim = e.tempoAtaqueAnim > 0 ? 'atk' : 'walk';
      }
      if (distReal <= alcanceAtk && e.cooldownAtaque <= 0) {
        e.cooldownAtaque = Math.max(0.65, e.def.cooldownAtaque * 0.85);
        e.tempoAtaqueAnim = 0.55;
        e.modoAnim = 'atk';
        alvoEnt.vida -= danoCorrompido;
        alvoEnt.danoFlash = 0.25;
        this.aplicarMaterialFlash(alvoEnt);
        const kx = alvoEnt.x - e.x;
        const kz = alvoEnt.z - e.z;
        const kn = Math.hypot(kx, kz) || 1;
        alvoEnt.knockX = (kx / kn) * 4.8;
        alvoEnt.knockZ = (kz / kn) * 4.8;
        this.acionarFugaAldeao(alvoEnt, 8.0);
      }
      return;
    }

    if (distJog < Infinity) {
      e.estadoHostil = 'perseguindo';
      if (distJog > Math.max(1.25, alcanceAtk * 0.7)) {
        this.moverEmDirecao(e, ctx.jogadorX, ctx.jogadorZ, velPerseg, dt, ctx, !e.def.voa);
        e.modoAnim = e.def.voa ? 'swoop' : 'walk';
      } else {
        const angAlvo = Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
        e.yaw = aproximarAngulo(e.yaw, angAlvo, dt * 6.0);
        e.modoAnim = e.tempoAtaqueAnim > 0 ? 'atk' : 'idle';
      }
      if (e.def.voa) {
        const alvoY = distJog < 4.5 ? ctx.jogadorY + 1.0 : ctx.jogadorY + 2.8;
        e.y += (alvoY - e.y) * Math.min(1, dt * 2.8);
      }
      if (distJog <= alcanceAtk && e.cooldownAtaque <= 0 && this.cooldownGlobalDano <= 0) {
        e.cooldownAtaque = Math.max(0.65, e.def.cooldownAtaque * 0.85);
        e.tempoAtaqueAnim = 0.55;
        e.modoAnim = 'atk';
        this.cooldownGlobalDano = COOLDOWN_DANO_JOGADOR;
        ctx.onDanoJogador(danoCorrompido, `${e.def.nome} corrompido`);
      }
      return;
    }

    // Sem alvo próximo: patrulha agressivamente
    e.estadoHostil = 'patrulha';
    e.tempoDecisao -= dt;
    const dAlvo = Math.hypot(e.alvoX - e.x, e.alvoZ - e.z);
    if (e.tempoDecisao <= 0) {
      const ang = Math.random() * Math.PI * 2;
      const r = 5 + Math.random() * 9;
      e.alvoX = e.x + Math.cos(ang) * r;
      e.alvoZ = e.z + Math.sin(ang) * r;
      e.tempoDecisao = 2.0 + Math.random() * 2.0;
    }
    if (dAlvo > 0.5) {
      this.moverEmDirecao(e, e.alvoX, e.alvoZ, Math.max(2.4, e.def.velocidade * 1.15), dt, ctx, !e.def.voa);
      e.modoAnim = e.def.voa ? 'fly' : 'walk';
    } else {
      e.modoAnim = 'idle';
    }
  }

  /**
   * Popula a Casa do Necromante com o homem meio corcunda segurando cajado
   * e 1 esqueleto pacífico próximo que nunca ataca o jogador.
   */
  popularCasaNecromante(
    casa: CasaNecromantePlanejada,
    offsetCenaX: number,
    offsetCenaZ: number,
    amostrarMundo: (x: number, z: number) => InfoAmostraMundoCriatura | null,
    usarSombras: boolean,
  ): void {
    if (this.casasNecromantePopuladas.has(casa.casaId)) return;
    this.casasNecromantePopuladas.add(casa.casaId);

    const cx = casa.mundoX + offsetCenaX;
    const cz = casa.mundoZ + offsetCenaZ;
    const dirFrenteX = Math.sin(casa.yaw);
    const dirFrenteZ = Math.cos(casa.yaw);
    const dirLatX = Math.cos(casa.yaw);
    const dirLatZ = -Math.sin(casa.yaw);

    const nx = cx + dirFrenteX * 4.2 + dirLatX * 0.9;
    const nz = cz + dirFrenteZ * 4.2 + dirLatZ * 0.9;
    const amNecro = amostrarMundo(nx, nz);
    const ny = amNecro && Number.isFinite(amNecro.altura) ? amNecro.altura : casa.alturaBase;

    const nec = this.criarEntidade('necromante', nx, nz, ny, true, usarSombras);
    nec.ehNpcNecromante = true;
    nec.casaNecromanteId = casa.casaId;
    nec.origemX = nx;
    nec.origemZ = nz;
    nec.alvoX = nx;
    nec.alvoZ = nz;
    nec.yaw = casa.yaw;
    nec.vida = 85;
    nec.necromanteHostil = false;
    nec.cooldownMagiaNecromante = 1.2;

    // Esqueleto pacífico próximo ao necromante (fica hostil se ele ou o necromante forem atacados)
    const ex = cx + dirFrenteX * 3.8 - dirLatX * 1.65;
    const ez = cz + dirFrenteZ * 3.8 - dirLatZ * 1.65;
    const amEsq = amostrarMundo(ex, ez);
    const ey = amEsq && Number.isFinite(amEsq.altura) ? amEsq.altura : casa.alturaBase;

    const esq = this.criarEntidade('esqueleto', ex, ez, ey, true, usarSombras);
    esq.ehEsqueletoAmigoNecromante = true;
    esq.casaNecromanteId = casa.casaId;
    esq.origemX = ex;
    esq.origemZ = ez;
    esq.alvoX = ex;
    esq.alvoZ = ez;
    esq.yaw = casa.yaw;
    esq.vida = 9999;
  }

  /**
   * Popula o Acampamento de Bandidos com 6 bandidos hostis ao redor do acampamento
   * (permanecem ativos tanto de dia quanto de noite).
   */
  popularAcampamentoBandidos(
    acampamento: AcampamentoBandidosPlanejado,
    offsetCenaX: number,
    offsetCenaZ: number,
    amostrarMundo: (x: number, z: number) => InfoAmostraMundoCriatura | null,
    usarSombras: boolean,
  ): number {
    if (this.acampamentosBandidosPopulados.has(acampamento.acampamentoId)) return 0;
    this.acampamentosBandidosPopulados.add(acampamento.acampamentoId);

    const cx = acampamento.mundoX + offsetCenaX;
    const cz = acampamento.mundoZ + offsetCenaZ;
    const cosY = Math.cos(acampamento.yaw);
    const sinY = Math.sin(acampamento.yaw);

    let criados = 0;
    for (const spawn of acampamento.bandidos) {
      const bx = cx + (spawn.localX * cosY + spawn.localZ * sinY);
      const bz = cz + (-spawn.localX * sinY + spawn.localZ * cosY);
      const am = amostrarMundo(bx, bz);
      const by = am && Number.isFinite(am.altura) ? am.altura : acampamento.alturaBase;

      const bandido = this.criarEntidade('ladra', bx, bz, by, true, usarSombras);
      bandido.ehBandidoAcampamento = true;
      bandido.acampamentoBandidosId = acampamento.acampamentoId;
      bandido.origemX = bx;
      bandido.origemZ = bz;
      bandido.alvoX = bx;
      bandido.alvoZ = bz;
      bandido.yaw = acampamento.yaw + spawn.yaw;
      criados++;
    }
    return criados;
  }

  /**
   * Popula um Vilarejo em Ruínas com os monstros guardiões variados definidos pelo plano
   * (permanecem ativos dia e noite para proteger o baú escondido da ruína).
   */
  popularVilarejoRuinas(
    ruina: {
      ruinasId: string;
      mundoX: number;
      mundoZ: number;
      alturaBase: number;
      yaw: number;
      guardas: ReadonlyArray<{
        tipo: TipoCriatura;
        localX: number;
        localZ: number;
        yaw: number;
      }>;
    },
    offsetCenaX: number,
    offsetCenaZ: number,
    amostrarMundo: (x: number, z: number) => InfoAmostraMundoCriatura | null,
    usarSombras: boolean,
  ): number {
    if (this.vilarejosRuinasPopulados.has(ruina.ruinasId)) return 0;
    this.vilarejosRuinasPopulados.add(ruina.ruinasId);

    const cx = ruina.mundoX + offsetCenaX;
    const cz = ruina.mundoZ + offsetCenaZ;
    const cosY = Math.cos(ruina.yaw);
    const sinY = Math.sin(ruina.yaw);

    let criados = 0;
    for (const spawn of ruina.guardas) {
      const gx = cx + (spawn.localX * cosY + spawn.localZ * sinY);
      const gz = cz + (-spawn.localX * sinY + spawn.localZ * cosY);
      const am = amostrarMundo(gx, gz);
      const gy = am && Number.isFinite(am.altura) ? am.altura : ruina.alturaBase;

      const guarda = this.criarEntidade(spawn.tipo, gx, gz, gy, true, usarSombras);
      guarda.ehBandidoAcampamento = true;
      guarda.origemX = gx;
      guarda.origemZ = gz;
      guarda.alvoX = gx;
      guarda.alvoZ = gz;
      guarda.yaw = ruina.yaw + spawn.yaw;
      criados++;
    }
    return criados;
  }

  /** Indica se o necromante da casa já foi provocado e perdeu a opção de criar esqueletos. */
  ehCasaNecromanteHostil(casaId: string): boolean {
    return this.casasNecromanteHostis.has(casaId);
  }

  /**
   * Ao ser atingido (ele mesmo ou seu esqueleto), o necromante fica hostil,
   * torna seu esqueleto hostil, agenda a invocação de +9 esqueletos e bloqueia o diálogo.
   */
  private provocarCasaNecromante(casaId: string, jogadorX: number, jogadorZ: number): void {
    if (this.casasNecromanteHostis.has(casaId)) return;
    this.casasNecromanteHostis.add(casaId);

    for (let i = 0; i < this.entidades.length; i++) {
      const o = this.entidades[i];
      if (o.casaNecromanteId !== casaId) continue;
      if (o.ehNpcNecromante) {
        o.necromanteHostil = true;
        o.cooldownMagiaNecromante = 0.9;
        o.estadoHostil = 'perseguindo';
        o.tempoProvocado = 99999;
        o.alvoX = jogadorX;
        o.alvoZ = jogadorZ;
      } else if (o.ehEsqueletoAmigoNecromante) {
        o.ehEsqueletoAmigoNecromante = false;
        if (o.vida > o.vidaMax) o.vida = o.vidaMax;
        if (o.vida > 0) {
          o.estadoHostil = 'perseguindo';
          o.tempoProvocado = 99999;
          o.alvoX = jogadorX;
          o.alvoZ = jogadorZ;
        }
      }
    }

    this.invocacoesPendentesNecromante.push({ casaId, jogadorX, jogadorZ });
  }

  /** Invoca +9 esqueletos hostis ao redor do necromante provocado e avisa a UI para fechar o diálogo. */
  private processarInvocacoesPendentesNecromante(ctx: ContextoAtualizacaoCriaturas): void {
    while (this.invocacoesPendentesNecromante.length > 0) {
      const pend = this.invocacoesPendentesNecromante.shift()!;
      const nec = this.entidades.find(
        (o) => o.ehNpcNecromante && o.casaNecromanteId === pend.casaId,
      );
      const baseX = nec ? nec.x : pend.jogadorX;
      const baseZ = nec ? nec.z : pend.jogadorZ;
      const baseY = nec ? nec.y : ctx.jogadorY - 1.5;

      const totalInvocados = 9;
      for (let k = 0; k < totalInvocados; k++) {
        const ang = (k / totalInvocados) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
        const raio = 2.6 + (k % 3) * 0.95;
        let sx = baseX + Math.cos(ang) * raio;
        let sz = baseZ + Math.sin(ang) * raio;
        let am = ctx.amostrarMundo(sx, sz);
        if (!am || am.ehAgua) {
          sx = baseX + Math.cos(ang) * 2.2;
          sz = baseZ + Math.sin(ang) * 2.2;
          am = ctx.amostrarMundo(sx, sz);
        }
        const sy = am && Number.isFinite(am.altura) ? am.altura : baseY;
        const esq = this.criarEntidade('esqueleto', sx, sz, sy, true, ctx.usarSombras);
        esq.casaNecromanteId = pend.casaId;
        esq.estadoHostil = 'perseguindo';
        esq.tempoProvocado = 99999;
        esq.origemX = baseX;
        esq.origemZ = baseZ;
        esq.alvoX = pend.jogadorX;
        esq.alvoZ = pend.jogadorZ;
        esq.yaw = Math.atan2(pend.jogadorX - sx, pend.jogadorZ - sz);
        ctx.onInvocacaoNecromante?.(sx, sy + 0.85, sz);
      }

      ctx.onNecromanteHostil?.(pend.casaId);
    }
  }

  /**
   * Sincroniza o Pet equipado no slot de Pet (`esqueleto_ajudante`, `pet_lobo`, `pet_javali`, `pet_crocodilo`, `pet_raposa`).
   */
  sincronizarPetEquipado(
    petItemId: TipoItemId | null,
    jogX: number,
    jogY: number,
    jogZ: number,
    amostrarMundo: (x: number, z: number) => InfoAmostraMundoCriatura | null,
    usarSombras: boolean,
  ): void {
    const tipoCriatura = petItemId ? MAPA_PET_PARA_CRIATURA[petItemId] ?? null : null;
    const idxExistente =
      this.ajudanteEsqueletoUid !== null
        ? this.entidades.findIndex((e) => e.uid === this.ajudanteEsqueletoUid)
        : -1;

    if (!petItemId || !tipoCriatura) {
      if (idxExistente >= 0) {
        this.removerEntidade(idxExistente);
      }
      this.ajudanteEsqueletoUid = null;
      this.petEquipadoItemId = null;
      return;
    }

    if (idxExistente >= 0 && this.petEquipadoItemId === petItemId) {
      const atual = this.entidades[idxExistente];
      atual.vida = 9999;
      atual.morrendo = false;
      return;
    }

    if (idxExistente >= 0) {
      this.removerEntidade(idxExistente);
      this.ajudanteEsqueletoUid = null;
    }

    const sx = jogX + 1.8;
    const sz = jogZ + 1.8;
    const am = amostrarMundo(sx, sz);
    const sy = am && Number.isFinite(am.altura) ? am.altura : jogY;

    const pet = this.criarEntidade(tipoCriatura, sx, sz, sy, true, usarSombras);
    pet.ehAjudanteEsqueletoJogador = true;
    pet.petItemId = petItemId;
    pet.danoPet =
      petItemId === 'pet_crocodilo'
        ? 10
        : petItemId === 'esqueleto_ajudante'
          ? 9
          : petItemId === 'pet_javali'
            ? 8
            : petItemId === 'pet_raposa'
              ? 6
              : 7;
    pet.vida = 9999;
    pet.cooldownAjudanteAtaque = 0;
    pet.origemX = sx;
    pet.origemZ = sz;
    pet.alvoX = sx;
    pet.alvoZ = sz;
    if (petItemId === 'esqueleto_ajudante') {
      const matAura = this.obterMaterialAuraCristal();
      if (matAura) {
        const sprite = new THREE.Sprite(matAura);
        sprite.position.set(0, Math.max(0.55, pet.centroCorpoY), 0);
        sprite.scale.set(1.25, 1.25, 1);
        pet.inst.root.add(sprite);
        pet.auraCristalSprite = sprite;
      }
    }
    this.ajudanteEsqueletoUid = pet.uid;
    this.petEquipadoItemId = petItemId;
  }

  /** Compatibilidade legada: invoca o Esqueleto Ajudante quando ativo = true. */
  sincronizarAjudanteEsqueleto(
    ativo: boolean,
    jogX: number,
    jogY: number,
    jogZ: number,
    amostrarMundo: (x: number, z: number) => InfoAmostraMundoCriatura | null,
    usarSombras: boolean,
  ): void {
    this.sincronizarPetEquipado(
      ativo ? 'esqueleto_ajudante' : null,
      jogX,
      jogY,
      jogZ,
      amostrarMundo,
      usarSombras,
    );
  }

  private atualizarNpcNecromante(
    e: EntidadeAtiva,
    ctx: ContextoAtualizacaoCriaturas,
    dt: number,
  ): void {
    const dJog = Math.hypot(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
    if (e.necromanteHostil) {
      if (ctx.jogadorMorto) {
        e.modoAnim = 'idle';
        return;
      }
      const yawJog = Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
      e.yaw = aproximarAngulo(e.yaw, yawJog, dt * 6.0);

      e.cooldownMagiaNecromante = (e.cooldownMagiaNecromante ?? 1.4) - dt;
      if (e.cooldownMagiaNecromante <= 0 && dJog <= 6.0) {
        e.cooldownMagiaNecromante = 2.1;
        e.tempoAtaqueAnim = 0.45;
        ctx.onDisparoMagiaNecromante?.({
          origemX: e.x,
          origemY: e.y + 1.35,
          origemZ: e.z,
          alvoX: ctx.jogadorX,
          alvoY: ctx.jogadorY + 1.10,
          alvoZ: ctx.jogadorZ,
          dano: 14,
        });
      }

      if (e.tempoAtaqueAnim > 0) {
        e.modoAnim = 'atk';
      } else if (dJog > 5.5) {
        this.moverEmDirecao(e, ctx.jogadorX, ctx.jogadorZ, e.def.velocidadePerseguicao, dt, ctx);
        e.modoAnim = 'walk';
      } else if (dJog < 3.0 && dJog > 0.1) {
        const recX = e.x - ((ctx.jogadorX - e.x) / dJog) * 2.5;
        const recZ = e.z - ((ctx.jogadorZ - e.z) / dJog) * 2.5;
        this.moverEmDirecao(e, recX, recZ, e.def.velocidade * 0.9, dt, ctx);
        e.modoAnim = 'walk';
      } else {
        e.modoAnim = 'idle';
      }
      return;
    }

    if (dJog < 4.5 && !ctx.jogadorMorto) {
      const yawJog = Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
      e.yaw = aproximarAngulo(e.yaw, yawJog, dt * 4.2);
      e.modoAnim = 'idle';
      return;
    }

    e.tempoDecisao -= dt;
    const dAlvo = Math.hypot(e.alvoX - e.x, e.alvoZ - e.z);
    if (e.tempoDecisao <= 0) {
      const ang = Math.random() * Math.PI * 2;
      const raio = 1.5 + Math.random() * 3.8;
      const nx = e.origemX + Math.cos(ang) * raio;
      const nz = e.origemZ + Math.sin(ang) * raio;
      const am = ctx.amostrarMundo(nx, nz);
      if (am && !am.ehAgua) {
        e.alvoX = nx;
        e.alvoZ = nz;
      }
      e.tempoDecisao = 3.5 + Math.random() * 3.0;
    }

    if (dAlvo > 0.45) {
      this.moverEmDirecao(e, e.alvoX, e.alvoZ, e.def.velocidade * 0.85, dt, ctx);
      e.modoAnim = 'walk';
    } else {
      e.modoAnim = 'idle';
    }
  }

  private atualizarEsqueletoAmigoNecromante(
    e: EntidadeAtiva,
    ctx: ContextoAtualizacaoCriaturas,
    dt: number,
  ): void {
    if (this.casasNecromanteHostis.has(e.casaNecromanteId ?? 'necromante_0')) {
      e.ehEsqueletoAmigoNecromante = false;
      if (e.vida > e.vidaMax) e.vida = e.vidaMax;
      return;
    }
    e.vida = 9999;
    e.tempoDecisao -= dt;
    const dAlvo = Math.hypot(e.alvoX - e.x, e.alvoZ - e.z);
    if (e.tempoDecisao <= 0) {
      const ang = Math.random() * Math.PI * 2;
      const r = 1.0 + Math.random() * 2.8;
      const nx = e.origemX + Math.cos(ang) * r;
      const nz = e.origemZ + Math.sin(ang) * r;
      const am = ctx.amostrarMundo(nx, nz);
      if (am && !am.ehAgua) {
        e.alvoX = nx;
        e.alvoZ = nz;
      }
      e.tempoDecisao = 4.0 + Math.random() * 3.0;
    }
    if (dAlvo > 0.45) {
      this.moverEmDirecao(e, e.alvoX, e.alvoZ, 0.78, dt, ctx);
      e.modoAnim = 'walk';
    } else {
      const dJog = Math.hypot(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
      if (dJog < 6.0 && !ctx.jogadorMorto) {
        e.yaw = aproximarAngulo(e.yaw, Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z), dt * 3.5);
      }
      e.modoAnim = 'idle';
    }
  }

  private atualizarAjudanteEsqueletoJogador(
    e: EntidadeAtiva,
    ctx: ContextoAtualizacaoCriaturas,
    dt: number,
  ): void {
    e.vida = 9999;
    if ((e.cooldownAjudanteAtaque ?? 0) > 0) {
      e.cooldownAjudanteAtaque = Math.max(0, (e.cooldownAjudanteAtaque ?? 0) - dt);
    }

    const dJog = Math.hypot(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
    // Se ficou muito longe atrás de obstáculos ou teleporte, acompanha o jogador imediatamente
    if (dJog > 26 && !ctx.jogadorMorto) {
      const ang = Math.random() * Math.PI * 2;
      const tx = ctx.jogadorX + Math.cos(ang) * 2.2;
      const tz = ctx.jogadorZ + Math.sin(ang) * 2.2;
      const am = ctx.amostrarMundo(tx, tz);
      if (am && Number.isFinite(am.altura)) {
        e.x = tx;
        e.z = tz;
        e.y = am.altura;
        e.ySoloCache = am.altura;
      } else {
        e.x = ctx.jogadorX;
        e.z = ctx.jogadorZ;
        e.y = ctx.jogadorY;
      }
      e.modoAnim = 'idle';
      return;
    }

    // Procura o monstro hostil mais próximo num raio de 18m do jogador
    let alvoHostil: EntidadeAtiva | null = null;
    let melhorDistSq = 18 * 18;
    for (let i = 0; i < this.entidades.length; i++) {
      const o = this.entidades[i];
      if (
        o.vida <= 0 ||
        o.morrendo ||
        o.ehAldeia ||
        o.ehEsqueletoAmigoNecromante ||
        o.ehAjudanteEsqueletoJogador
      ) {
        continue;
      }
      if (o.def.comportamento !== 'hostil' && !o.corrompidoCristal) continue;
      if (o.def.voa && o.y - ctx.jogadorY > 3.5) continue;

      const dJogMonSq =
        (o.x - ctx.jogadorX) * (o.x - ctx.jogadorX) +
        (o.z - ctx.jogadorZ) * (o.z - ctx.jogadorZ);
      const dSelfSq = (o.x - e.x) * (o.x - e.x) + (o.z - e.z) * (o.z - e.z);
      const chaveDist = Math.min(dJogMonSq, dSelfSq);
      if (chaveDist < melhorDistSq) {
        melhorDistSq = chaveDist;
        alvoHostil = o;
      }
    }

    if (alvoHostil) {
      const velCombate = Math.max(3.85, e.def.velocidadePerseguicao);
      const distAlvo = this.moverEmDirecao(e, alvoHostil.x, alvoHostil.z, velCombate, dt, ctx, true);
      e.yaw = aproximarAngulo(e.yaw, Math.atan2(alvoHostil.x - e.x, alvoHostil.z - e.z), dt * 8.0);
      const alcanceAtk = Math.max(2.15, alvoHostil.raioCorpo + 1.45);
      if (distAlvo <= alcanceAtk) {
        if ((e.cooldownAjudanteAtaque ?? 0) <= 0) {
          e.cooldownAjudanteAtaque = 0.92;
          e.tempoAtaqueAnim = 0.55;
          const danoPet = e.danoPet ?? 9;
          alvoHostil.vida -= danoPet;
          if (alvoHostil.vida <= 0) {
            alvoHostil.mortoPeloJogador = true;
          }
          alvoHostil.danoFlash = 0.24;
          this.aplicarMaterialFlash(alvoHostil);
          const kx = alvoHostil.x - e.x;
          const kz = alvoHostil.z - e.z;
          const kn = Math.hypot(kx, kz) || 1;
          alvoHostil.knockX = (kx / kn) * 5.2;
          alvoHostil.knockZ = (kz / kn) * 5.2;
          if (
            danoPet > 0 &&
            Math.hypot(alvoHostil.x - ctx.jogadorX, alvoHostil.z - ctx.jogadorZ) <= 26
          ) {
            const escAlvo = this.obterEscalaEfetiva(alvoHostil);
            ctx.onAcertoAliado?.({
              uid: alvoHostil.uid,
              tipo: alvoHostil.def.id,
              nome: alvoHostil.def.nome,
              dano: danoPet,
              morreu: alvoHostil.vida <= 0,
              x: alvoHostil.x,
              y: alvoHostil.y,
              z: alvoHostil.z,
              impactoX: (e.x + alvoHostil.x) * 0.5,
              impactoY: alvoHostil.y + Math.max(0.4, alvoHostil.alturaCorpo * escAlvo * 0.65),
              impactoZ: (e.z + alvoHostil.z) * 0.5,
              ehCriaturaMissao: alvoHostil.ehCriaturaMissao,
              missaoId: alvoHostil.missaoId,
            });
          }
        }
        e.modoAnim = e.tempoAtaqueAnim > 0 ? 'atk' : 'idle';
      } else {
        e.modoAnim = e.tempoAtaqueAnim > 0 ? 'atk' : 'run';
      }
      return;
    }

    // Sem inimigos por perto: segue o jogador suavemente mantendo ~2.4m
    if (dJog > 2.55) {
      const velSeguir = dJog > 6.5 ? 5.1 : 3.25;
      this.moverEmDirecao(e, ctx.jogadorX, ctx.jogadorZ, velSeguir, dt, ctx, true);
      e.modoAnim = dJog > 6.5 ? 'run' : 'walk';
    } else {
      e.yaw = aproximarAngulo(e.yaw, Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z), dt * 4.0);
      e.modoAnim = 'idle';
    }
  }

  // =========================================================================
  // EVENTO NOTURNO: "O Sacrifício"
  // =========================================================================

  private garantirRecursosTochaSacrificio(): void {
    if (this.geoCaboTochaSac) return;
    this.geoCaboTochaSac = new THREE.CylinderGeometry(0.032, 0.025, 0.62, 5);
    this.matCaboTochaSac = new THREE.MeshLambertMaterial({ color: 0x5c3a21, flatShading: true });
    this.geoChamaTochaSac = new THREE.ConeGeometry(0.085, 0.24, 5);
    // Chama apenas emissiva (MeshBasicMaterial) — zero PointLight por tocha
    this.matChamaTochaSac = new THREE.MeshBasicMaterial({ color: 0xffa62b });
  }

  private anexarTochaSacrificio(e: EntidadeAtiva): void {
    if (e.tochaSacrificio) return;
    this.garantirRecursosTochaSacrificio();
    const g = new THREE.Group();
    const cabo = new THREE.Mesh(this.geoCaboTochaSac!, this.matCaboTochaSac!);
    cabo.position.set(0, 0.16, 0);
    const chama = new THREE.Mesh(this.geoChamaTochaSac!, this.matChamaTochaSac!);
    chama.position.set(0, 0.52, 0);
    chama.name = 'chama_tocha';
    g.add(cabo, chama);
    g.position.set(0.28, 0.92, 0.28);
    g.rotation.x = 0.28;
    e.inst.root.add(g);
    e.tochaSacrificio = g;
  }

  private removerTochaSacrificio(e: EntidadeAtiva): void {
    if (!e.tochaSacrificio) return;
    e.inst.root.remove(e.tochaSacrificio);
    e.tochaSacrificio = undefined;
  }

  estaVilaEmSacrificio(vilaId: string): boolean {
    return Boolean(this.sacrificio?.ativo && this.sacrificio.vilaId === vilaId);
  }

  obterEstadoSacrificio(): {
    ativo: boolean;
    vilaId: string;
    fase: FaseSacrificio;
    ritualX: number;
    ritualZ: number;
    ritualY: number;
    procissaoX: number;
    procissaoZ: number;
    procissaoY: number;
    vivosCount: number;
    bruxaViva: boolean;
  } | null {
    const s = this.sacrificio;
    if (!s || !s.ativo) return null;
    let somaX = 0;
    let somaY = 0;
    let somaZ = 0;
    let vivos = 0;
    let bruxaViva = false;
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (e.ehBruxaSacrificio && e.vida > 0) bruxaViva = true;
      if (e.emSacrificio && e.vida > 0) {
        somaX += e.x;
        somaY += e.y;
        somaZ += e.z;
        vivos++;
      }
    }
    return {
      ativo: true,
      vilaId: s.vilaId,
      fase: s.fase,
      ritualX: s.ritualX,
      ritualZ: s.ritualZ,
      ritualY: s.ritualY,
      procissaoX: vivos > 0 ? somaX / vivos : s.ritualX,
      procissaoZ: vivos > 0 ? somaZ / vivos : s.ritualZ,
      procissaoY: vivos > 0 ? somaY / vivos + 1.4 : s.ritualY + 1.4,
      vivosCount: vivos,
      bruxaViva,
    };
  }

  private spawnarItemFilaAldeia(
    item: (typeof this.filaAldeia)[number],
    vila: VilaHexagonal,
    amostrarMundo: (sx: number, sz: number) => InfoAmostraMundoCriatura | null,
    resolverColisao: ((x: number, z: number, footY: number, altura: number, raio: number) => [number, number]) | undefined,
    usarSombras: boolean,
  ): void {
    const ehMorador = item.tipo === 'aldeao' || item.tipo === 'aldea' || item.tipo === 'guarda';
    const defItem = CATALOGO_CRIATURAS[item.tipo];
    const raioItem = calcularRaioCorpo(defItem);

    let spawnX = item.x;
    let spawnZ = item.z;
    let info = amostrarMundo(spawnX, spawnZ);
    if (resolverColisao && info) {
      [spawnX, spawnZ] = resolverColisao(spawnX, spawnZ, info.altura, 1.7, raioItem);
      info = amostrarMundo(spawnX, spawnZ);
    }
    if (!defItem.voa && (!info || info.ehAgua)) {
      for (let k = 0; k < 12; k++) {
        const angT = (k / 12) * Math.PI * 2;
        const rT = 1.2 + (k % 3) * 1.1;
        let cx = item.x + Math.cos(angT) * rT;
        let cz = item.z + Math.sin(angT) * rT;
        let amT = amostrarMundo(cx, cz);
        if (!amT || amT.ehAgua) continue;
        if (resolverColisao) {
          [cx, cz] = resolverColisao(cx, cz, amT.altura, 1.7, raioItem);
          amT = amostrarMundo(cx, cz);
        }
        if (amT && !amT.ehAgua) {
          spawnX = cx;
          spawnZ = cz;
          info = amT;
          break;
        }
      }
    }

    if (info && (defItem.voa || !info.ehAgua)) {
      const ehVendedor = item.papelVila === 'vendedor';
      const pxFinal = ehVendedor ? item.x : spawnX;
      const pzFinal = ehVendedor ? item.z : spawnZ;
      const ent = this.criarEntidade(
        item.tipo,
        pxFinal,
        pzFinal,
        info.altura,
        ehMorador || Boolean(item.vincularAoPapel),
        usarSombras,
      );
      ent.papelVila = item.papelVila;
      ent.casaVilaIdx = item.casaVilaIdx;
      ent.anguloPasseioVila = item.ang;
      ent.ehNpcMissaoEvento = item.ehNpcMissaoEvento;
      ent.ehNpcOutraVila = item.ehNpcOutraVila;
      ent.npcChave = item.npcChave;
      ent.turnoGuarda = item.turnoGuarda;
      if (ehMorador && !ent.vilaId) {
        ent.vilaId = item.vilaId ?? (item.ehNpcOutraVila ? 'outra' : 'principal');
      }
      if (item.ehNpcMissaoEvento) {
        ent.vilaId = 'principal';
        ent.origemX = pxFinal;
        ent.origemZ = pzFinal;
        const marcador = this.criarMarcadorExclamacao3D(0xfacc15);
        ent.inst.root.add(marcador);
        ent.marcadorExclamacao = marcador;
        marcador.visible = this.exclamacaoMissaoPorVila.get('principal') ?? this.exclamacaoMissaoAtiva;
      } else if (item.ehNpcOutraVila) {
        ent.vilaId = 'outra';
        ent.origemX = pxFinal;
        ent.origemZ = pzFinal;
        const marcador = this.criarMarcadorExclamacao3D(0x38bdf8);
        ent.inst.root.add(marcador);
        ent.marcadorExclamacao = marcador;
        marcador.visible = this.exclamacaoOutraVilaAtiva;
      }
      if (item.papelVila === 'agricultor') {
        this.anexarEnxada3D(ent);
        ent.hortaCelulaIdx = (item.casaVilaIdx ?? 0) * 7;
      }
      if (item.vincularAoPapel) {
        const mestre = this.entidades.find((o) => o.papelVila === item.vincularAoPapel);
        if (mestre) {
          ent.mestreUid = mestre.uid;
          ent.vilaId = mestre.vilaId ?? item.vilaId ?? 'principal';
          if (item.vincularAoPapel === 'condutor_animal') {
            ent.cordaMesh = this.criarCorda3D();
            this.grupo.add(ent.cordaMesh);
          }
        }
      }
      if (ehMorador) {
        ent.alvoX = vila.centroX + Math.cos(item.ang + 1.0) * item.raio;
        ent.alvoZ = vila.centroZ + Math.sin(item.ang + 1.0) * item.raio;
      }
    }
  }

  iniciarSacrificio(params: {
    vilaId: string;
    centroVilaX: number;
    centroVilaZ: number;
    ritualX: number;
    ritualZ: number;
    ritualY: number;
    caminho: Array<{ x: number; z: number }>;
    usarSombras: boolean;
    vilaRef?: VilaHexagonal;
    amostrarMundo?: (sx: number, sz: number) => InfoAmostraMundoCriatura | null;
    resolverColisao?: (x: number, z: number, footY: number, altura: number, raio: number) => [number, number];
  }): boolean {
    if (this.sacrificio?.ativo) return false;

    // Garante que todos os NPCs pendentes da vila alvo sejam instanciados imediatamente
    if (params.vilaRef && params.amostrarMundo) {
      if (params.vilaId === 'principal' && !this.aldeiaPopulada && params.vilaRef.ativa) {
        this.popularAldeia(params.vilaRef, params.amostrarMundo, params.usarSombras);
      }
      if (this.filaAldeia.length > 0) {
        const restantes: typeof this.filaAldeia = [];
        for (let i = 0; i < this.filaAldeia.length; i++) {
          const item = this.filaAldeia[i];
          const itemVila = item.vilaId ?? (item.ehNpcOutraVila ? 'outra' : 'principal');
          const pertence = itemVila === params.vilaId || (params.vilaId === 'principal' && Boolean(item.vincularAoPapel));
          if (pertence) {
            this.spawnarItemFilaAldeia(
              item,
              params.vilaRef,
              params.amostrarMundo,
              params.resolverColisao,
              params.usarSombras,
            );
          } else {
            restantes.push(item);
          }
        }
        this.filaAldeia = restantes;
      }
    }

    const participantes: EntidadeAtiva[] = [];
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (!e.ehAldeia || e.vida <= 0) continue;
      if (e.def.comportamento !== 'aldeao' && e.def.comportamento !== 'guarda') continue;
      const vid = e.vilaId ?? (e.ehNpcOutraVila ? 'outra' : 'principal');
      if (vid !== params.vilaId) continue;
      participantes.push(e);
    }
    if (participantes.length === 0) return false;

    // Acorda quem estava dormindo/dentro das casas e coloca na porta da própria casa
    const contagemPorCasa = new Map<number, number>();
    for (let i = 0; i < participantes.length; i++) {
      const e = participantes[i];
      const estavaDentro = e.dormindoNaCasa || e.papelVila === 'vendedor';
      e.dormindoNaCasa = false;
      e.furiaVila = false;
      e.ataqueUnicoPendente = false;
      if (e.marcadorBravo) e.marcadorBravo.visible = false;
      if (e.ehNpcAjudante) {
        if (e.paAnexada) e.paAnexada.visible = false;
        if (e.marcadorExclamacao) e.marcadorExclamacao.visible = false;
        if (e.marcadorRecursoSprite) e.marcadorRecursoSprite.visible = false;
      }
      if (estavaDentro && params.vilaRef && params.vilaRef.casas.length > 0) {
        const casaIdx =
          e.casaVilaIdx !== undefined && params.vilaRef.casas[e.casaVilaIdx]
            ? e.casaVilaIdx
            : 0;
        const casa = params.vilaRef.casas[casaIdx];
        const ordemCasa = contagemPorCasa.get(casaIdx) ?? 0;
        contagemPorCasa.set(casaIdx, ordemCasa + 1);
        const offPorta = ordemCasa === 0 ? 0 : ((ordemCasa % 2 === 1 ? 1 : -1) * Math.ceil(ordemCasa / 2) * 0.48);
        e.x = casa.portaX + Math.cos(casa.yaw) * offPorta;
        e.z = casa.portaZ - Math.sin(casa.yaw) * offPorta;
        e.yaw = casa.yaw;
        const amPorta = params.amostrarMundo?.(e.x, e.z);
        if (amPorta && Number.isFinite(amPorta.altura)) {
          e.y = amPorta.altura;
          e.ySoloCache = amPorta.altura;
          e.emAgua = amPorta.ehAgua;
          e.ultSoloX = e.x;
          e.ultSoloZ = e.z;
          if (!amPorta.ehAgua) {
            e.ultSecoX = e.x;
            e.ultSecoZ = e.z;
          }
        }
        e.velY = 0;
        e.knockX = 0;
        e.knockZ = 0;
        e.caminho.pontos = [];
        e.caminho.indice = 0;
      }
    }

    // Ordena do mais próximo do ponto inicial do caminho para o mais distante, evitando travamentos na fila
    const wp0 = params.caminho[0] ?? { x: params.centroVilaX, z: params.centroVilaZ };
    participantes.sort(
      (a, b) =>
        Math.hypot(a.x - wp0.x, a.z - wp0.z) - Math.hypot(b.x - wp0.x, b.z - wp0.z),
    );

    const total = participantes.length;
    const participantesUids: number[] = [];
    for (let idx = 0; idx < total; idx++) {
      const e = participantes[idx];
      e.emSacrificio = true;
      e.indiceSacrificio = idx;
      e.waypointSacrificio = 0;
      e.anguloCirculoSacrificio = (idx / total) * Math.PI * 2;
      e.caminhandoParaFogueiraSacrificio = false;
      e.inst.root.visible = true;
      e.inst.root.position.set(e.x, e.y, e.z);
      e.inst.root.rotation.y = e.yaw;
      e.cooldownAtaque = 0.6;
      this.anexarTochaSacrificio(e);
      participantesUids.push(e.uid);
    }

    // Bruxa de vestes brancas posicionada ao lado da fogueira ritual
    const bx = params.ritualX + 2.6;
    const bz = params.ritualZ - 1.2;
    const bruxa = this.criarEntidade('bruxa_sacrificio', bx, bz, params.ritualY, false, params.usarSombras);
    bruxa.ehBruxaSacrificio = true;
    bruxa.estadoHostil = 'patrulha';
    bruxa.yaw = Math.atan2(params.ritualX - bx, params.ritualZ - bz);
    bruxa.inst.root.rotation.y = bruxa.yaw;

    this.sacrificio = {
      ativo: true,
      vilaId: params.vilaId,
      fase: 'procissao',
      centroVilaX: params.centroVilaX,
      centroVilaZ: params.centroVilaZ,
      ritualX: params.ritualX,
      ritualZ: params.ritualZ,
      ritualY: params.ritualY,
      caminho: params.caminho.length > 0 ? params.caminho : [{ x: params.ritualX, z: params.ritualZ }],
      bruxaUid: bruxa.uid,
      participantesUids,
      timerMorteSeg: 0,
      vitimaUid: null,
    };
    return true;
  }

  private provocarSacrificio(jogadorX: number, jogadorZ: number): void {
    const s = this.sacrificio;
    if (!s || !s.ativo || s.fase === 'combate') return;
    s.fase = acionarCombateSacrificio(s.fase);
    s.vitimaUid = null;
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (e.ehBruxaSacrificio) {
        e.estadoHostil = 'perseguindo';
        e.tempoProvocado = 99999;
        e.alvoX = jogadorX;
        e.alvoZ = jogadorZ;
      } else if (e.emSacrificio && e.vida > 0) {
        e.caminhandoParaFogueiraSacrificio = false;
        e.estadoHostil = 'perseguindo';
        e.tempoProvocado = 99999;
        e.alvoX = jogadorX;
        e.alvoZ = jogadorZ;
      }
    }
  }

  encerrarSacrificio(motivo: 'vitoria' | 'mortes' | 'amanhecer'): void {
    const s = this.sacrificio;
    if (!s) return;
    for (let i = this.entidades.length - 1; i >= 0; i--) {
      const e = this.entidades[i];
      if (e.emSacrificio) {
        this.removerTochaSacrificio(e);
        e.emSacrificio = false;
        e.caminhandoParaFogueiraSacrificio = false;
        e.estadoHostil = 'patrulha';
        e.tempoProvocado = 0;
        e.alvoX = s.centroVilaX;
        e.alvoZ = s.centroVilaZ;
      }
      if (e.ehBruxaSacrificio) {
        if (motivo !== 'vitoria') {
          this.removerEntidade(i);
        } else {
          e.ehBruxaSacrificio = false;
        }
      }
    }
    this.sacrificio = null;
  }

  private avancarRelogioSacrificio(ctx: ContextoAtualizacaoCriaturas, dt: number): void {
    const s = this.sacrificio;
    if (!s || !s.ativo) return;

    // Ao amanhecer (06:00), encerra sem recompensa
    if (!ehNoiteEvento(ctx.hora)) {
      const vilaFim = s.vilaId;
      this.encerrarSacrificio('amanhecer');
      ctx.onSacrificioFim?.({ vilaId: vilaFim, motivo: 'amanhecer' });
      return;
    }

    let vivos = 0;
    let todosNoCirculo = true;
    const candidatosVitima: EntidadeAtiva[] = [];
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (!e.emSacrificio || e.vida <= 0) continue;
      vivos++;
      if (!e.caminhandoParaFogueiraSacrificio) candidatosVitima.push(e);
      const ang = e.anguloCirculoSacrificio ?? 0;
      const rx = s.ritualX + Math.cos(ang) * 3.8;
      const rz = s.ritualZ + Math.sin(ang) * 3.8;
      if (Math.hypot(e.x - rx, e.z - rz) > 2.2) todosNoCirculo = false;
    }

    if (vivos === 0) {
      const vilaFim = s.vilaId;
      this.encerrarSacrificio('mortes');
      ctx.onSacrificioFim?.({ vilaId: vilaFim, motivo: 'mortes' });
      return;
    }

    if (s.fase === 'procissao' && todosNoCirculo) {
      s.fase = 'ritual';
      s.timerMorteSeg = 0;
    }

    if (s.fase === 'ritual') {
      const step = avancarTimerMorteSacrificio(s.timerMorteSeg, dt, s.fase);
      s.timerMorteSeg = step.novoTimerSeg;
      if (step.deveSacrificar && candidatosVitima.length > 0 && s.vitimaUid === null) {
        const vit = candidatosVitima[0];
        vit.caminhandoParaFogueiraSacrificio = true;
        s.vitimaUid = vit.uid;
      }
      if (s.vitimaUid !== null) {
        const vitViva = this.entidades.some(
          (o) => o.uid === s.vitimaUid && o.vida > 0 && o.caminhandoParaFogueiraSacrificio,
        );
        if (!vitViva) s.vitimaUid = null;
      }
    }
  }

  private atualizarEntidadeSacrificio(
    e: EntidadeAtiva,
    ctx: ContextoAtualizacaoCriaturas,
    dt: number,
  ): void {
    const s = this.sacrificio;
    if (!s || !s.ativo) return;

    // Pulso visual leve na chama emissiva (zero PointLight)
    if (e.tochaSacrificio) {
      const chama = e.tochaSacrificio.getObjectByName('chama_tocha');
      if (chama) {
        const pulso = 0.88 + Math.sin(ctx.tempo * 14 + e.uid * 1.7) * 0.14;
        chama.scale.set(1, pulso, 1);
      }
    }

    if (s.fase === 'combate') {
      const distJog = Math.hypot(ctx.jogadorX - e.x, ctx.jogadorZ - e.z);
      e.yaw = aproximarAngulo(e.yaw, Math.atan2(ctx.jogadorX - e.x, ctx.jogadorZ - e.z), dt * 6.5);
      const alcanceAtk = e.ehBruxaSacrificio ? 2.8 : e.def.comportamento === 'guarda' ? 2.2 : 1.75;
      const vel = e.ehBruxaSacrificio ? 2.6 : e.def.comportamento === 'guarda' ? 3.2 : 2.75;
      if (distJog > alcanceAtk) {
        const nx = e.x + ((ctx.jogadorX - e.x) / (distJog || 1)) * vel * dt;
        const nz = e.z + ((ctx.jogadorZ - e.z) / (distJog || 1)) * vel * dt;
        const am = ctx.amostrarMundo(nx, nz);
        if (am && Number.isFinite(am.altura) && am.altura >= LIMITE_QUEDA_ABISMO_CRIATURA) {
          e.x = nx;
          e.z = nz;
          e.ySoloCache = am.altura;
          e.y = am.altura;
        }
        e.modoAnim = 'walk';
      } else {
        e.modoAnim = 'atk';
        if (e.cooldownAtaque <= 0 && !ctx.jogadorMorto) {
          const dano = e.ehBruxaSacrificio
            ? e.def.dano
            : e.def.comportamento === 'guarda'
              ? Math.max(4, e.def.dano)
              : DANO_MORADOR_SACRIFICIO;
          ctx.onDanoJogador?.(dano, e.def.nome);
          e.cooldownAtaque = e.def.cooldownAtaque || 1.25;
        }
      }
      e.inst.root.position.set(e.x, e.y, e.z);
      e.inst.root.rotation.y = e.yaw;
      e.inst.atualizar(ctx.tempo + e.faseAnim, e.modoAnim);
      return;
    }

    if (e.ehBruxaSacrificio) {
      // Bruxa branca ao lado da fogueira com braços erguidos (animação ritual de mode === 'idle')
      e.yaw = aproximarAngulo(e.yaw, Math.atan2(s.ritualX - e.x, s.ritualZ - e.z), dt * 3.0);
      e.y = s.ritualY;
      e.inst.root.position.set(e.x, e.y, e.z);
      e.inst.root.rotation.y = e.yaw;
      e.inst.atualizar(ctx.tempo + e.faseAnim, 'idle');
      return;
    }

    // NPC em ritual caminhando até a fogueira para morrer
    if (e.caminhandoParaFogueiraSacrificio) {
      const dx = s.ritualX - e.x;
      const dz = s.ritualZ - e.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= 0.95) {
        e.vida = 0;
        return;
      }
      const vel = 1.6;
      const nx = e.x + (dx / dist) * vel * dt;
      const nz = e.z + (dz / dist) * vel * dt;
      const am = ctx.amostrarMundo(nx, nz);
      e.x = nx;
      e.z = nz;
      e.y = am && Number.isFinite(am.altura) ? am.altura : e.y;
      e.yaw = aproximarAngulo(e.yaw, Math.atan2(dx, dz), dt * 5.0);
      e.modoAnim = 'walk';
      e.inst.root.position.set(e.x, e.y, e.z);
      e.inst.root.rotation.y = e.yaw;
      e.inst.atualizar(ctx.tempo + e.faseAnim, e.modoAnim);
      return;
    }

    // Destino: segue o único caminho compartilhado em fila indiana até chegar ao círculo ao redor da fogueira
    const wp = e.waypointSacrificio ?? 0;
    const ang = e.anguloCirculoSacrificio ?? 0;
    const alvoCircX = s.ritualX + Math.cos(ang) * 3.8;
    const alvoCircZ = s.ritualZ + Math.sin(ang) * 3.8;
    let alvoX = alvoCircX;
    let alvoZ = alvoCircZ;
    if (wp < s.caminho.length) {
      alvoX = s.caminho[wp].x;
      alvoZ = s.caminho[wp].z;
      // Fila indiana: cada NPC aguarda o anterior avançar ~1.4 tiles
      const idx = e.indiceSacrificio ?? 0;
      if (idx > 0 && s.fase === 'procissao') {
        const lider = this.entidades.find(
          (o) => o.emSacrificio && o.vida > 0 && (o.indiceSacrificio ?? -1) === idx - 1,
        );
        if (lider && Math.hypot(lider.x - e.x, lider.z - e.z) < 1.35) {
          e.modoAnim = 'idle';
          e.inst.root.position.set(e.x, e.y, e.z);
          e.inst.root.rotation.y = e.yaw;
          e.inst.atualizar(ctx.tempo + e.faseAnim, 'idle');
          return;
        }
      }
      if (Math.hypot(alvoX - e.x, alvoZ - e.z) < 1.35) {
        e.waypointSacrificio = wp + 1;
      }
    }

    const dx = alvoX - e.x;
    const dz = alvoZ - e.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.35) {
      const vel = 2.45;
      const nx = e.x + (dx / dist) * Math.min(dist, vel * dt);
      const nz = e.z + (dz / dist) * Math.min(dist, vel * dt);
      const am = ctx.amostrarMundo(nx, nz);
      e.x = nx;
      e.z = nz;
      e.y = am && Number.isFinite(am.altura) ? am.altura : e.y;
      e.ySoloCache = e.y;
      e.yaw = aproximarAngulo(e.yaw, Math.atan2(dx, dz), dt * 6.0);
      e.modoAnim = 'walk';
    } else {
      e.yaw = aproximarAngulo(e.yaw, Math.atan2(s.ritualX - e.x, s.ritualZ - e.z), dt * 4.5);
      e.modoAnim = 'idle';
    }
    e.inst.root.position.set(e.x, e.y, e.z);
    e.inst.root.rotation.y = e.yaw;
    e.inst.atualizar(ctx.tempo + e.faseAnim, e.modoAnim);
  }

  /** Instancia o Mercador Amaldiçoado em uma vila (remove anterior se existir). */
  spawnarMercadorAmaldicoado(
    vilaId: string,
    x: number,
    y: number,
    z: number,
    usarSombras: boolean,
  ): boolean {
    this.removerMercadorAmaldicoado();
    const ent = this.criarEntidade('mercador_amaldicoado', x, z, y, true, usarSombras);
    if (!ent) return false;
    ent.ehMercadorAmaldicoado = true;
    ent.ehAldeia = false;
    ent.vilaId = vilaId;
    ent.origemX = x;
    ent.origemZ = z;
    ent.alvoX = x;
    ent.alvoZ = z;
    this.entidades.push(ent);
    return true;
  }

  removerMercadorAmaldicoado(): void {
    for (let i = this.entidades.length - 1; i >= 0; i--) {
      if (this.entidades[i].ehMercadorAmaldicoado) {
        this.removerEntidade(i);
      }
    }
  }

  temMercadorAmaldicoadoAtivo(): boolean {
    return this.entidades.some((e) => e.ehMercadorAmaldicoado && e.vida > 0);
  }

  /** Instancia exatamente 1 Caçador Amaldiçoado (remove anterior se existir). */
  spawnarCacadorAmaldicoado(
    x: number,
    y: number,
    z: number,
    usarSombras: boolean,
  ): boolean {
    this.removerCacadorAmaldicoado();
    const ent = this.criarEntidade('cacador_amaldicoado', x, z, y, false, usarSombras);
    if (!ent) return false;
    ent.ehCacadorAmaldicoado = true;
    ent.ehAldeia = false;
    ent.estadoHostil = 'perseguindo';
    ent.tempoSemAcertarGolpe = 0;
    ent.origemX = x;
    ent.origemZ = z;
    this.entidades.push(ent);
    return true;
  }

  removerCacadorAmaldicoado(): void {
    for (let i = this.entidades.length - 1; i >= 0; i--) {
      if (this.entidades[i].ehCacadorAmaldicoado) {
        this.removerEntidade(i);
      }
    }
  }

  temCacadorAmaldicoadoAtivo(): boolean {
    return this.entidades.some((e) => e.ehCacadorAmaldicoado && e.vida > 0);
  }

  /** Instancia o forasteiro do evento O Lobisomem Disfarçado em uma vila. */
  spawnarForasteiroLobisomem(
    vilaId: string,
    x: number,
    y: number,
    z: number,
    usarSombras: boolean,
  ): boolean {
    this.removerForasteiroLobisomem();
    const ent = this.criarEntidade('forasteiro_lobisomem', x, z, y, true, usarSombras);
    if (!ent) return false;
    ent.ehForasteiroLobisomem = true;
    ent.ehAldeia = false;
    ent.vilaId = vilaId;
    ent.origemX = x;
    ent.origemZ = z;
    ent.alvoX = x;
    ent.alvoZ = z;
    this.entidades.push(ent);
    return true;
  }

  removerForasteiroLobisomem(): void {
    for (let i = this.entidades.length - 1; i >= 0; i--) {
      if (this.entidades[i].ehForasteiroLobisomem) {
        this.removerEntidade(i);
      }
    }
  }

  temForasteiroLobisomemAtivo(): boolean {
    return this.entidades.some((e) => e.ehForasteiroLobisomem && e.vida > 0);
  }

  obterPosicaoForasteiroLobisomem(): { x: number; y: number; z: number; vilaId: string } | null {
    const f = this.entidades.find((e) => e.ehForasteiroLobisomem && e.vida > 0);
    if (!f) return null;
    return { x: f.x, y: f.y, z: f.z, vilaId: f.vilaId ?? 'principal' };
  }

  /** Marca um morador vivo da vila (que não seja vendedor nem NPC de missão) como pista de uivos. */
  marcarMoradorPistaLobisomem(vilaId: string): boolean {
    this.limparPistaMoradorLobisomem();
    const candidato = this.entidades.find(
      (e) =>
        e.ehAldeia &&
        e.vida > 0 &&
        (e.vilaId ?? 'principal') === vilaId &&
        e.def.comportamento === 'aldeao' &&
        e.papelVila !== 'vendedor' &&
        !e.ehNpcMissaoEvento &&
        !e.ehNpcAjudante &&
        !e.ehNpcNecromante,
    );
    if (!candidato) return false;
    candidato.ehPistaMoradorLobisomem = true;
    return true;
  }

  limparPistaMoradorLobisomem(): void {
    for (const e of this.entidades) {
      if (e.ehPistaMoradorLobisomem) {
        e.ehPistaMoradorLobisomem = false;
      }
    }
  }

  /** Transforma o forasteiro em lobisomem_bipe (sem alterar o lobisomem comum) e inicia o ataque. */
  transformarForasteiroEmLobisomem(
    vilaId: string,
    x: number,
    y: number,
    z: number,
    usarSombras: boolean,
    mortesJaRegistradas = 0,
  ): boolean {
    const posF = this.obterPosicaoForasteiroLobisomem();
    const sx = posF ? posF.x : x;
    const sy = posF ? posF.y : y;
    const sz = posF ? posF.z : z;
    this.removerForasteiroLobisomem();
    this.removerLobisomemEvento();
    const ent = this.criarEntidade('lobisomem_bipe', sx, sz, sy, false, usarSombras);
    if (!ent) return false;
    ent.ehLobisomemEvento = true;
    ent.ehAldeia = false;
    ent.vilaId = vilaId;
    ent.estadoHostil = 'perseguindo';
    ent.tempoSemAcertarGolpe = 0;
    ent.origemX = sx;
    ent.origemZ = sz;
    this.entidades.push(ent);
    this.lobisomemEventoVilaId = vilaId;
    this.lobisomemEventoMortes = Math.max(0, mortesJaRegistradas);
    return true;
  }

  removerLobisomemEvento(): void {
    for (let i = this.entidades.length - 1; i >= 0; i--) {
      if (this.entidades[i].ehLobisomemEvento) {
        this.removerEntidade(i);
      }
    }
  }

  temLobisomemEventoAtivo(): boolean {
    return this.entidades.some((e) => e.ehLobisomemEvento && e.vida > 0);
  }

  encerrarAtaqueLobisomem(): void {
    this.removerLobisomemEvento();
    this.removerForasteiroLobisomem();
    this.limparPistaMoradorLobisomem();
    this.lobisomemEventoVilaId = null;
    this.lobisomemEventoMortes = 0;
  }

  /**
   * Atualiza o deslocamento de marcha de um inimigo do ataque diário à vila.
   * Retorna true enquanto ele ainda está marchando de longe; ao chegar perto da vila,
   * retorna false para entrar no combate normal (atacando guardas/aldeões/jogador).
   */
  private atualizarMarchaAtaqueVila(
    e: EntidadeAtiva,
    ctx: ContextoAtualizacaoCriaturas,
    dt: number,
  ): boolean {
    const destX = e.ataqueDestinoX ?? e.origemX;
    const destZ = e.ataqueDestinoZ ?? e.origemZ;
    const dx = destX - e.x;
    const dz = destZ - e.z;
    const distDest = Math.hypot(dx, dz);
    if (distDest <= 26) {
      e.origemX = destX;
      e.origemZ = destZ;
      e.inst.root.visible = true;
      return false;
    }

    const dxJ = e.x - ctx.jogadorX;
    const dzJ = e.z - ctx.jogadorZ;
    const distJogSq = dxJ * dxJ + dzJ * dzJ;

    // Se o jogador estiver bem perto durante a marcha, reage ao jogador
    if (!ctx.jogadorMorto && distJogSq <= 16 * 16) {
      e.inst.root.visible = true;
      return false;
    }

    const velMarcha = Math.max(1.15, e.def.velocidade * 1.15);
    if (distJogSq > 64 * 64) {
      // Marcha leve longe da câmera: vetor direto sem colisão pesada nem animação 3D
      const inv = 1 / Math.max(0.001, distDest);
      const passo = Math.min(distDest, velMarcha * dt);
      e.x += dx * inv * passo;
      e.z += dz * inv * passo;
      e.yaw = Math.atan2(dx, dz);
      const visivel = distJogSq <= 145 * 145;
      e.inst.root.visible = visivel;
      if (visivel) {
        const am = ctx.amostrarMundo(e.x, e.z, e.y);
        if (am && Number.isFinite(am.altura)) {
          e.y = e.def.voa ? am.altura + (e.alturaVoo || 2.8) : am.altura;
        }
        e.inst.root.position.set(e.x, e.y, e.z);
        e.inst.root.rotation.y = e.yaw;
      }
      return true;
    }

    e.inst.root.visible = true;
    this.moverEmDirecao(e, destX, destZ, velMarcha, dt, ctx);
    e.modoAnim = e.def.voa ? 'fly' : 'walk';
    e.inst.root.position.set(e.x, e.y, e.z);
    e.inst.root.rotation.y = e.yaw;
    e.inst.atualizar(ctx.tempo + e.faseAnim, e.modoAnim);
    return true;
  }

  /**
   * Inicia uma leva diária de inimigos marchando de (origemX, origemZ) a 200 tiles até a vila.
   */
  iniciarAtaqueVila(params: {
    vilaId: string;
    origemX: number;
    origemZ: number;
    destinoX: number;
    destinoZ: number;
    destinoY: number;
    inimigos: TipoCriatura[];
    usarSombras: boolean;
    amostrarAltura?: (x: number, z: number) => number | null;
  }): number {
    const lista = params.inimigos;
    if (lista.length === 0) return 0;

    // Formação em grade/arco compacta ao redor do ponto fixo de partida (200 tiles)
    const angMarcha = Math.atan2(params.destinoZ - params.origemZ, params.destinoX - params.origemX);
    const perpX = -Math.sin(angMarcha);
    const perpZ = Math.cos(angMarcha);
    const fwdX = Math.cos(angMarcha);
    const fwdZ = Math.sin(angMarcha);
    const colunas = Math.max(2, Math.min(6, Math.ceil(Math.sqrt(lista.length))));

    let criados = 0;
    for (let i = 0; i < lista.length; i++) {
      const tipo = lista[i];
      if (!CATALOGO_CRIATURAS[tipo]) continue;
      const col = i % colunas;
      const row = Math.floor(i / colunas);
      const offLat = (col - (colunas - 1) * 0.5) * 2.2;
      const offBack = -row * 2.4;
      const sx = params.origemX + perpX * offLat + fwdX * offBack;
      const sz = params.origemZ + perpZ * offLat + fwdZ * offBack;
      const alt = params.amostrarAltura?.(sx, sz);
      const sy = typeof alt === 'number' && Number.isFinite(alt) ? alt : params.destinoY;

      const ent = this.criarEntidade(tipo, sx, sz, sy, false, params.usarSombras);
      ent.emAtaqueVila = true;
      ent.ataqueVilaId = params.vilaId;
      ent.ataqueDestinoX = params.destinoX;
      ent.ataqueDestinoZ = params.destinoZ;
      ent.origemX = params.destinoX;
      ent.origemZ = params.destinoZ;
      ent.ehAldeia = false;
      ent.estadoHostil = 'perseguindo';
      ent.tempoSemAcertarGolpe = 0;
      ent.yaw = Math.atan2(params.destinoX - sx, params.destinoZ - sz);
      ent.inst.root.rotation.y = ent.yaw;
      criados++;
    }
    return criados;
  }

  contarInimigosAtaqueVila(vilaId?: string): number {
    let n = 0;
    for (let i = 0; i < this.entidades.length; i++) {
      const e = this.entidades[i];
      if (!e.emAtaqueVila || e.vida <= 0) continue;
      if (vilaId && e.ataqueVilaId !== vilaId) continue;
      n++;
    }
    return n;
  }

  limparAtaqueVila(vilaId?: string): void {
    for (let i = this.entidades.length - 1; i >= 0; i--) {
      const e = this.entidades[i];
      if (!e.emAtaqueVila) continue;
      if (vilaId && e.ataqueVilaId !== vilaId) continue;
      this.removerEntidade(i);
    }
  }

  dispose(): void {
    this.encerrarSacrificio('amanhecer');
    this.removerMercadorAmaldicoado();
    this.removerCacadorAmaldicoado();
    this.encerrarAtaqueLobisomem();
    this.limparAtaqueVila();
    this.limpar();
    this.geoCaboTochaSac?.dispose();
    this.geoCaboTochaSac = null;
    this.matCaboTochaSac?.dispose();
    this.matCaboTochaSac = null;
    this.geoChamaTochaSac?.dispose();
    this.geoChamaTochaSac = null;
    this.matChamaTochaSac?.dispose();
    this.matChamaTochaSac = null;
    for (const tex of this.cacheTexturasIconeRecurso.values()) {
      tex.dispose();
    }
    this.cacheTexturasIconeRecurso.clear();
    for (const mat of this.cacheMateriaisCorrompidos.values()) {
      mat.dispose();
    }
    this.cacheMateriaisCorrompidos.clear();
    this.matAuraCristal?.dispose();
    this.matAuraCristal = null;
    this.texAuraCristal?.dispose();
    this.texAuraCristal = null;
    this.matFlashDano.dispose();
    for (const slot of this.poolBarrasVida) {
      this.grupoBarrasVida.remove(slot.grupo);
    }
    this.poolBarrasVida.length = 0;
    if (this.grupoBarrasVidaAnexado) {
      this.grupo.remove(this.grupoBarrasVida);
      this.grupoBarrasVidaAnexado = false;
    }
    this.geoBarraVida?.dispose();
    this.geoBarraVida = null;
    this.matBarraBorda?.dispose();
    this.matBarraBorda = null;
    this.matBarraFundo?.dispose();
    this.matBarraFundo = null;
    this.matBarraVidaAlta?.dispose();
    this.matBarraVidaAlta = null;
    this.matBarraVidaMedia?.dispose();
    this.matBarraVidaMedia = null;
    this.matBarraVidaBaixa?.dispose();
    this.matBarraVidaBaixa = null;
    for (const c of this.cachesPorEspecie.values()) {
      c.dispor();
    }
    this.cachesPorEspecie.clear();
  }
}

export function resolverIdBiomaPorIndice(indice: number): string {
  return LISTA_BIOMAS[indice]?.id ?? 'planicie';
}
