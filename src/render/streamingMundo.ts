/**
 * Sistema de streaming infinito por chunks (16×16) com:
 * - Pool de Web Workers (navigator.hardwareConcurrency - 1, mín 1, máx 6)
 * - Fila de prioridade ordenada por distância + alinhamento com a frente da câmera
 * - Cancelamento automático de requisições que saíram do alcance
 * - Máquina de estados explícita:
 *     NAO_GERADO -> GERANDO -> PRONTO_DADOS -> PRONTO_MALHA -> ATIVO -> DESCARREGANDO
 * - Cache LRU em memória com teto em MB (default 64 MB)
 * - Descarte explícito de GPU (`geometry.dispose()`) fora de raioRender + 2
 * - Orçamento configurável de uploads de malha por frame (default 2)
 * - LOD por distância (1 próximo, 2 médio, 4 externo com saias/skirts)
 * - Terreno macro de horizonte barato (passo 12 tiles via amostrarEnvelopeMacro)
 * - Telemetria agregada em tempo real (histograma Δ, contagens de filtros, tempos/etapa)
 */

import { anexarAtributosTransicao } from './atributosTransicao';
import { chunkDentroExclusaoJanela } from './exclusaoJanelaLogica';
import { gerarLotesPropsChunk } from './malhaChunks';
import * as THREE from 'three';
import { LISTA_BIOMAS } from '../dados/biomas';
import { LISTA_TILES } from '../dados/tiles';
import { criarContextoGeracaoMundo, amostrarEnvelopeMacro, amostrarBiomaRealMacro, gerarChunk } from '../gen/geracao';
import {
  PLANO_FUNDO_Y,
  corExataHorizontePorAmostra,
  corMediaTilesPorAmostra,
  quadHorizonteCobertoPorChunk,
  triangularQuadHorizonte,
  type VerticeHorizonte,
} from './horizonteLogica';
import GeradorMundoWorker from '../gen/worker.ts?worker';
import {
  gerarDadosChunkPuro,
  obterPlanoCavernasMundo,
  type ContextoGeracaoMundo,
} from '../gen/mundo/alturaChunk';
import {
  consultarCavernaEmMundo,
  resolverMovimentoHorizontalCaverna,
  type PlanoCavernasMundo,
  type ResultadoConsultaCaverna3D,
} from '../gen/mundo/cavernas';
import {
  executarPlanejamentoEstradasSerializado,
  indexarPlanoEstradasPorChunk,
  planejarGrafoEstradasMundo,
  tracarESuavizarTodasEstradas,
  type PlanoEstradasMundo,
} from '../gen/mundo/estradas';
import {
  criarAmostradorCampoAbertoComContexto,
  criarAmostradorSecoComContexto,
  gerarZonasPerigoComRelatorio,
  type RelatorioZonasPerigo,
} from '../jogo/zonasPerigoLogica';
import { estaDentroLimiteOceanoCosta as verificarLimiteOceanoCosta } from '../gen/mundo/ilhas';
import { carregarEdicoesChunk } from '../mundo/edicoesIndexedDB';
import { avancarOverviewMundoRgba, type EstadoOverviewMundo } from '../ui/mapaTerrenoLogica';
import { calcularRaioRenderEfetivo } from './vooLogica';
import {
  limitarRaioChunks,
  limitarRaioPreModeloChunks,
  RAIO_CHUNKS_PADRAO,
  RAIO_PRE_MODELO_PADRAO,
} from './otimizacaoDinamicaLogica';
import {
  DIST_MIN_SETTLE_OBJETOS_CHUNKS,
  DURACAO_SETTLE_OBJETOS_MS,
  OFFSET_SETTLE_OBJETOS_BLOCOS,
  avaliarModoPropChunk,
  avaliarSombraObjetoComHisterese,
  calcularDistanciasVisibilidadeObjetos,
  calcularOffsetSettleObjeto,
  type DistanciasVisibilidadeObjetos,
  type ModoPropChunk,
} from './visibilidadeObjetosLogica';
import {
  DIST_MIN_SETTLE_ENTRADA_CHUNKS,
  DIST_URGENTE_PROXIMO_CHUNKS,
  DURACAO_GIRO_BRUSCO_MS,
  DURACAO_SETTLE_ENTRADA_MS,
  HISTERESE_LOD_CHUNKS,
  INTERVALO_MIN_HORIZONTE_MS,
  INTERVALO_SCAN_MOVIMENTO_RAPIDO_MS,
  LIMIAR_COS_GIRO_BRUSCO,
  MAX_RESTAURACOES_VOO_POR_FRAME,
  OFFSET_SETTLE_ENTRADA_BLOCOS,
  RESERVA_CHUNKS_EXTRA_DIST,
  avaliarVisibilidadeComHisterese,
  calcularLimitesLod,
  calcularLodAlvoComHisterese,
  calcularOffsetSettleEntrada,
  calcularOrcamentoUploadAdaptativo,
  calcularPredicaoPrefetch,
  calcularPrioridadePrefetch,
  deveAceitarResultadoWorker,
  deveDespacharTrabalhoWorker,
  deveRequisitarChunkLod,
  tarefaEhObsoleta,
} from './streamingLodLogica';
import {
  avaliarAlturaNaSuperficie,
  calcularGeometriaTopTileHalo,
  criarGeometriaTopTileVazia,
  type DadosRelevoChunkHalo,
} from '../gen/relevoSuperficie';
import { hashSeed, lerp } from '../gen/ruido';
import {
  ALTURA_AGUA_MAR,
  ALTURA_LAJE,
  DISTANCIA_MAX_OCEANO_COSTA,
  MUNDO_MAX_X,
  MUNDO_MAX_Z,
  MUNDO_MIN_X,
  MUNDO_MIN_Z,
  TAMANHO_CHUNK,
  chunkForaDoMundo,
  type BufferChunkAgua,
  type BufferChunkTerreno,
  type DadosChunkPuro,
  type EdicaoTileSalva,
  type EntradaRequisicaoEstradas,
  type EstadoChunk,
  type InfoTileInspecionado,
  type LotePropInstancias,
  type MensagemDoWorker,
  type MensagemParaWorker,
  type ParametrosGeracao,
  type PlanoEstradasSerializado,
  type SegmentoEstradaLocal,
  type ZonaAplanamento,
  type ZonaCidadeNivelada,
  type ResultadoChunkWorker,
  type TemposEtapaChunk,
} from '../tipos';

export interface TelemetriaStreaming {
  chunksAtivos: number;
  chunksGerando: number;
  /** Tamanho da fila de geração/remesh nos Web Workers (mantém compatibilidade com `chunksFila`). */
  chunksFila: number;
  chunksFilaGeracao: number;
  /** Quantidade de chunks já gerados em RAM aguardando upload para GPU. */
  chunksFilaUpload: number;
  /** Quantidade de chunks prontos em RAM na reserva além do raio visível. */
  chunksReservaProntos: number;
  chunksGeradosTotal: number;
  chunksEnviadosGpuTotal: number;
  chunksReaproveitadosTotal: number;
  tarefasCanceladasTotal: number;
  uploadsUltimoFrame: number;
  tempoMedioGeracaoMs: number;
  tempoMedioUploadMs: number;
  orcamentoUploadMsAtual: number;
  maxUploadsFrameAtual: number;
  fpsEstimado: number;
  chunksLru: number;
  memoriaLruMb: number;
  geometriasVivas: number;
  tempoMedioChunkMs: number;
  histogramaDelta: number[];
  bordasTerra: number;
  bordasBarranco: number;
  tilesAlteradosAbertura: number;
  tilesAlteradosEsbeltez: number;
  tilesAlteradosEspigao: number;
  temposEtapas: TemposEtapaChunk;
}

interface EntradaChunk {
  cx: number;
  cz: number;
  chave: string;
  estado: EstadoChunk;
  /** LOD atualmente renderizado na GPU (0 = sem malha ativa). */
  lodAtual: number;
  /** LOD dos buffers pendentes aguardando upload (0 = nenhum). */
  lodPendente: number;
  /** LOD da requisição em voo no worker (0 = nenhuma). */
  lodEmVoo: number;
  ultimaTrocaLodMs: number;
  settleInicioMs: number;
  settleOffsetInicial: number;
  precisaRestaurarDetalhesVoo: boolean;
  dados: DadosChunkPuro | null;
  malhaTerreno: THREE.Mesh | null;
  malhaAgua: THREE.Mesh | null;
  malhaGrama: THREE.InstancedMesh | null;
  grupoRecursos: THREE.Group | null;
  grupoProps: THREE.Group | null;
  propsDisposables: THREE.BufferGeometry[];
  modoArvoreAtual: ModoPropChunk;
  modoRochaAtual: ModoPropChunk;
  modoArbustoAtual: ModoPropChunk;
  pendenteTerreno: BufferChunkTerreno | null;
  pendenteAgua: BufferChunkAgua | null;
  pendenteProps: LotePropInstancias[] | null;
  bytesDados: number;
  ultimoAcessoMs: number;
  falhas: number;
}

interface RequisicaoFila {
  cx: number;
  cz: number;
  chave: string;
  lod: number;
  prioridade: number;
}

interface EmVoo {
  id: number;
  chave: string;
  cx: number;
  cz: number;
  lod: number;
  workerIdx: number;
}

function chaveChunk(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

function estimarBytesDados(d: DadosChunkPuro): number {
  return (
    d.altitude.byteLength +
    d.lajes.byteLength +
    d.elevacao.byteLength +
    d.inclinacao.byteLength +
    d.temperatura.byteLength +
    d.umidade.byteLength +
    d.bioma.byteLength +
    d.vegetacao.byteLength +
    d.fertilidade.byteLength +
    d.pedregosidade.byteLength +
    d.fluxo.byteLength +
    d.tipoAgua.byteLength +
    d.tile.byteLength +
    d.escarpa.byteLength +
    d.fluxoDirX.byteLength +
    d.fluxoDirY.byteLength +
    d.aguaLajes.byteLength +
    d.ehNascente.byteLength +
    d.ehAnelNascente.byteLength +
    d.haloLajes.byteLength +
    d.haloElevacao.byteLength +
    d.haloAltitude.byteLength +
    d.haloTipoAgua.byteLength +
    d.haloTile.byteLength +
    d.haloAguaLajes.byteLength
  );
}

export class StreamingMundo {
  readonly grupo = new THREE.Group();
  readonly grupoTerreno = new THREE.Group();
  readonly grupoAgua = new THREE.Group();
  private meshHorizonte: THREE.Mesh | null = null;
  private meshPlanoFundo: THREE.Mesh | null = null;
  private matHorizonte: THREE.MeshLambertMaterial;

  private readonly matTerreno: THREE.MeshLambertMaterial;
  private readonly matAgua: THREE.ShaderMaterial;
  private readonly workers: Worker[] = [];
  private readonly workerOcupado: boolean[] = [];
  private readonly workerMorto: boolean[] = [];
  private readonly workerReqId: Array<number | null> = [];
  private fallbackAgendado = false;
  private fallbackTimer: number | null = null;
  private avisouFallback = false;

  private readonly chunks = new Map<string, EntradaChunk>();
  private readonly lruDados = new Map<string, { dados: DadosChunkPuro; bytes: number }>();
  private bytesLruTotal = 0;
  private readonly maxBytesLru = 64 * 1024 * 1024; // 64 MB
  private readonly minimapTilesCache = new Map<string, Uint16Array>();
  private readonly maxMinimapTilesCache = 2400;

  // Fila dedicada de geração/remesh (somente Web Workers)
  private readonly fila: RequisicaoFila[] = [];
  private readonly filaMap = new Map<string, RequisicaoFila>();
  // Fila dedicada e persistente de upload para GPU (evita varredura global por frame)
  private readonly filaUpload: Array<{ entrada: EntradaChunk; dist: number; prio: number; visivel: boolean }> = [];
  private readonly filaUploadSet = new Set<EntradaChunk>();
  private filaUploadSujo = false;
  private readonly emVoo = new Map<number, EmVoo>();
  private readonly emVooPorChave = new Map<string, number>();
  private nextReqId = 1;

  private modoVooAtivo = false;

  definirModoVoo(ativo: boolean): void {
    if (this.modoVooAtivo === ativo) return;
    this.modoVooAtivo = ativo;
    if (ativo) {
      this.chunksEmSettle.clear();
      this.limparPropsEmSettle();
      for (const c of this.chunks.values()) {
        if (c.malhaTerreno && c.settleInicioMs !== 0) {
          c.malhaTerreno.position.y = 0;
          c.settleInicioMs = 0;
        }
        if (c.malhaGrama) {
          this.grupo.remove(c.malhaGrama);
          c.malhaGrama.geometry.dispose();
          c.malhaGrama.dispose();
          c.malhaGrama = null;
          this.geometriasVivas = Math.max(0, this.geometriasVivas - 1);
          this.callbacksMundo?.aoRemoverGramaChunk?.(c.chave);
        }
        if (c.grupoRecursos) {
          this.grupo.remove(c.grupoRecursos);
          c.grupoRecursos.traverse((obj) => {
            if (obj instanceof THREE.InstancedMesh) {
              obj.dispose();
            }
          });
          c.grupoRecursos = null;
          this.callbacksMundo?.aoRemoverRecursosChunk?.(c.chave);
        }
        if (c.grupoProps) {
          const liberadas =
            this.callbacksMundo?.limparPropsPequenosGrupo?.(c.grupoProps, c.propsDisposables) ?? 0;
          if (liberadas > 0) {
            this.geometriasVivas = Math.max(0, this.geometriasVivas - liberadas);
          }
          if (c.grupoProps.children.length === 0) {
            this.grupo.remove(c.grupoProps);
            c.grupoProps = null;
          }
        }
        c.precisaRestaurarDetalhesVoo = false;
        if (c.lodAtual > 1 && c.dados) {
          c.dados = null;
          c.bytesDados = 0;
        }
      }
      this.ultimoCamCx = Number.NaN;
      this.ultimoCamCz = Number.NaN;
      this.ultimoHorizonteCx = Number.NaN;
      this.ultimoHorizonteCz = Number.NaN;
    } else {
      // Ao sair do modo voo, mantém terreno/água visíveis e restaura grama, recursos e pequenos props de forma incremental
      for (const c of this.chunks.values()) {
        if (c.estado === 'ATIVO' && c.lodAtual === 1) {
          if (!c.dados) {
            const cached = this.lruDados.get(c.chave);
            if (cached) {
              c.dados = cached.dados;
              c.bytesDados = cached.bytes;
            }
          }
          c.precisaRestaurarDetalhesVoo = true;
        }
      }
      this.ultimoCamCx = Number.NaN;
      this.ultimoCamCz = Number.NaN;
      this.ultimoHorizonteCx = Number.NaN;
      this.ultimoHorizonteCz = Number.NaN;
    }
  }

  obterRaioRenderEfetivo(): number {
    return calcularRaioRenderEfetivo(this.raioRender, this.modoVooAtivo);
  }

  private parametros: ParametrosGeracao | null = null;
  private seedAtual = '';
  private ctxHorizonte: ContextoGeracaoMundo | null = null;
  private amostradorCampoAberto: ((mx: number, mz: number) => boolean) | null = null;
  private overviewMundoCache: EstadoOverviewMundo | null = null;
  private planoEstradas: PlanoEstradasMundo | null = null;
  private estradaWorkerAtivo: Worker | null = null;
  private estradaFallbackTimer: number | null = null;
  private reqEstradasSeq = 0;
  private ultimoHorizonteCx = Number.NaN;
  private ultimoHorizonteCz = Number.NaN;
  private ultimoHorizonteVersaoChunks = -1;
  private ultimoHorizonteUpdateMs = -1000;
  private horizonteSujo = false;
  private horizonteGeo: THREE.BufferGeometry | null = null;
  private horizontePosAttr: THREE.BufferAttribute | null = null;
  private horizonteColAttr: THREE.BufferAttribute | null = null;
  private horizonteNormAttr: THREE.BufferAttribute | null = null;
  private readonly chunksEmSettle = new Set<EntradaChunk>();
  private cacheHorizonte: {
    lado: number;
    totalQuads: number;
    quadCx: Int32Array;
    quadCz: Int32Array;
    quadEmitir: Uint8Array;
    posAll: Float32Array;
    colAll: Float32Array;
    normAll: Float32Array;
    posScratch: Float32Array;
    colScratch: Float32Array;
    normScratch: Float32Array;
  } | null = null;
  private ultimoCamCx = Number.NaN;
  private ultimoCamCz = Number.NaN;
  private ultimoFwdX = 0;
  private ultimoFwdZ = 0;
  private ultimoMundoX = Number.NaN;
  private ultimoMundoZ = Number.NaN;
  private ultimoUpdateMs = -1;
  private velSuaveX = 0;
  private velSuaveZ = 0;
  private ultimoFwdGiroX = 0;
  private ultimoFwdGiroZ = 0;
  private giroBruscoAteMs = -1;
  private fpsEstimado = 60;
  private orcamentoUploadMsAtual = 4.4;
  private maxUploadsFrameAtual = 3;
  private chunksGeradosTotal = 0;
  private chunksEnviadosGpuTotal = 0;
  private chunksReaproveitadosTotal = 0;
  private tarefasCanceladasTotal = 0;
  private uploadsUltimoFrame = 0;
  private amostrasUpload = 0;
  private somaTempoUploadMs = 0;
  private chunksReservaProntosAtual = 0;

  private offsetMundoX = 0;
  private offsetMundoZ = 0;
  private raioRender = RAIO_CHUNKS_PADRAO;
  private raioPreModelo = RAIO_PRE_MODELO_PADRAO;
  private uploadsPorFrame = 2;
  private usarSombras = false;
  private geometriasVivas = 0;
  private versaoChunks = 0;

  private readonly propsEmSettle = new Set<{
    obj: THREE.Object3D;
    inicioMs: number;
    offset: number;
  }>();
  private readonly propsEmSettleObj = new Set<THREE.Object3D>();
  private readonly auxGeoAltura = criarGeometriaTopTileVazia();
  private readonly auxHaloAltura: DadosRelevoChunkHalo = {
    dimHalo1: TAMANHO_CHUNK + 2,
    haloLajes: new Int16Array(0),
    haloElevacao: new Float32Array(0),
    haloAltitude: new Float32Array(0),
    haloTipoAgua: new Uint8Array(0),
    haloTile: new Uint16Array(0),
    nivelMar: 0.2,
    tamanhoPlanicies: 0.35,
  };
  private readonly corMacroTemp = new THREE.Color();
  private readonly auxAmostraMundo = {
    altura: 0,
    ehAgua: false,
    tipoAgua: 0,
    aguaLaje: -1,
    biomaId: 'planicie',
    tileId: 'grama_baixa',
  };

  // Caixa de exclusão opcional (usada quando a janela inicial fixa já desenha os chunks centrais)
  private caixaExclusao: { cxMin: number; cxMax: number; czMin: number; czMax: number } | null = null;
  /**
   * Chunks da janela inicial cuja malha fixa foi removida (ex.: zona aplanada da vila/acampamento).
   * Esses chunks passam a ser desenhados pelo streaming (versão regenerada/aplanada).
   */
  private readonly chunksLiberadosJanela = new Set<string>();

  // Telemetria rolante dos chunks carregados/gerados
  private amostrasTempo = 0;
  private somaTempoMs = 0;
  private readonly somaEtapas: TemposEtapaChunk = {
    macroMs: 0, biomasMs: 0, envelopeMs: 0, alturaMs: 0, aguaMs: 0,
    tilesMs: 0, posProcMs: 0, malhaMs: 0, propsMs: 0, totalMs: 0,
  };
  private readonly histogramaDelta = new Uint32Array(8);
  private bordasTerra = 0;
  private bordasBarranco = 0;
  private tilesAlteradosAbertura = 0;
  private tilesAlteradosEsbeltez = 0;
  private tilesAlteradosEspigao = 0;

  private destruido = false;
  private ultimoScanMs = -1000;
  private readonly edicoesCache = new Map<string, EdicaoTileSalva[]>();

  constructor(
    matTerreno: THREE.MeshLambertMaterial,
    matAgua: THREE.ShaderMaterial,
    private readonly criarGrupoProps?: (
      lotes: LotePropInstancias[],
      sombras: boolean,
      modoVoo: boolean,
      modoDetalhe?: 'completo' | 'distante',
    ) => { grupo: THREE.Group; disposables: THREE.BufferGeometry[] },
    private readonly callbacksMundo?: {
      criarGramaChunk?: (
        chave: string,
        dados: DadosChunkPuro,
        seedNum: number,
        offsetX: number,
        offsetZ: number,
        nivelMar: number,
        tamanhoPlanicies: number,
        lotesProps?: LotePropInstancias[],
      ) => THREE.InstancedMesh | null;
      criarRecursosChunk?: (
        chave: string,
        dados: DadosChunkPuro,
        lotesProps: LotePropInstancias[] | null,
        offsetX: number,
        offsetZ: number,
        seedNum: number,
        nivelMar: number,
        tamanhoPlanicies: number,
      ) => THREE.Group | null;
      aoCarregarPropsChunk?: (chave: string, lotes: LotePropInstancias[], offsetX: number, offsetZ: number, grupoProps?: THREE.Group) => void;
      aoRemoverChunk?: (chave: string) => void;
      aoRemoverGramaChunk?: (chave: string) => void;
      aoRemoverRecursosChunk?: (chave: string) => void;
      limparPropsPequenosGrupo?: (grupoProps: THREE.Group, disposables: THREE.BufferGeometry[]) => number;
    },
  ) {
    this.matTerreno = matTerreno;
    this.matAgua = matAgua;
    this.matHorizonte = new THREE.MeshLambertMaterial({
      vertexColors: true,
    });
    this.grupo.add(this.grupoTerreno);
    this.grupo.add(this.grupoAgua);

    // Inicializa pool limitado de Web Workers (mín 1, máx 3) com fallback automático
    const cores = typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency || 4) : 2;
    const qtdWorkers = Math.max(1, Math.min(3, cores - 1));
    for (let i = 0; i < qtdWorkers; i++) {
      try {
        const w = new GeradorMundoWorker();
        w.onmessage = (ev: MessageEvent<MensagemDoWorker>) => this.aoMensagemWorker(i, ev.data);
        w.onmessageerror = () => {
          this.desativarWorker(i, 'erro ao desserializar mensagem do worker');
        };
        w.onerror = (ev) => {
          ev.preventDefault();
          const detalhe = ev.message
            ? `${ev.message}${ev.filename ? ` (${ev.filename}:${ev.lineno})` : ''}`
            : 'falha ao carregar módulo do worker';
          this.desativarWorker(i, detalhe);
        };
        this.workers.push(w);
        this.workerOcupado.push(false);
        this.workerMorto.push(false);
        this.workerReqId.push(null);
      } catch (err) {
        this.avisarFallbackUmaVez(err instanceof Error ? err.message : 'indisponível');
        break;
      }
    }
    if (!this.temWorkerVivo()) {
      this.avisarFallbackUmaVez('nenhum worker disponível');
    }
  }

  private temWorkerVivo(): boolean {
    for (let i = 0; i < this.workers.length; i++) {
      if (!this.workerMorto[i]) return true;
    }
    return false;
  }

  private avisarFallbackUmaVez(motivo: string): void {
    if (this.avisouFallback) return;
    this.avisouFallback = true;
    console.warn(`[StreamingMundo] Usando geração na thread principal (${motivo}).`);
  }

  private desativarWorker(workerIdx: number, motivo: string): void {
    if (this.workerMorto[workerIdx]) return;
    this.workerMorto[workerIdx] = true;
    this.workerOcupado[workerIdx] = false;
    const w = this.workers[workerIdx];
    try {
      w?.terminate();
    } catch {
      // ignora erro ao encerrar worker já falho
    }
    const reqId = this.workerReqId[workerIdx];
    this.workerReqId[workerIdx] = null;
    if (reqId !== null) {
      this.tratarFalhaRequisicao(reqId, false);
    }
    if (!this.temWorkerVivo()) {
      this.avisarFallbackUmaVez(motivo);
    }
  }

  configurarMundo(
    parametros: ParametrosGeracao,
    offsetCenaX: number,
    offsetCenaZ: number,
    usarSombras: boolean,
    caixaExclusao: { cxMin: number; cxMax: number; czMin: number; czMax: number } | null = null,
  ): void {
    const mudouSeed = this.seedAtual !== parametros.seed || !this.parametros ||
      this.parametros.nivelMar !== parametros.nivelMar ||
      this.parametros.escalaRuido !== parametros.escalaRuido ||
      this.parametros.numRios !== parametros.numRios ||
      this.parametros.direcaoVento !== parametros.direcaoVento ||
      this.parametros.temperaturaGlobal !== parametros.temperaturaGlobal ||
      this.parametros.umidadeGlobal !== parametros.umidadeGlobal ||
      this.parametros.formato !== parametros.formato ||
      this.parametros.biomaInicial !== parametros.biomaInicial ||
      this.parametros.espacamentoFloresta !== parametros.espacamentoFloresta;

    this.parametros = { ...parametros };
    this.seedAtual = parametros.seed;
    this.raioRender = limitarRaioChunks(parametros.raioRenderChunks ?? RAIO_CHUNKS_PADRAO);
    this.raioPreModelo = limitarRaioPreModeloChunks(
      parametros.raioPreModeloChunks ?? RAIO_PRE_MODELO_PADRAO,
    );
    this.uploadsPorFrame = Math.max(1, Math.min(8, Math.round(parametros.uploadsPorFrame ?? 2)));
    this.usarSombras = usarSombras;
    this.offsetMundoX = offsetCenaX;
    this.offsetMundoZ = offsetCenaZ;
    this.caixaExclusao = caixaExclusao;
    this.chunksLiberadosJanela.clear();
    this.grupo.position.set(offsetCenaX, 0, offsetCenaZ);

    if (mudouSeed) {
      this.limparTudo();
      this.ctxHorizonte = criarContextoGeracaoMundo(parametros.seed, hashSeed(parametros.seed), parametros);
      this.amostradorCampoAberto = null;
      this.overviewMundoCache = null;
      this.ultimoHorizonteCx = Number.NaN;
      this.ultimoHorizonteCz = Number.NaN;
    }
  }

  private aplicarChunkRegeneradoPreservandoMalha(
    cx: number,
    cz: number,
    res: ResultadoChunkWorker,
  ): void {
    const chave = chaveChunk(cx, cz);
    const bytes = estimarBytesDados(res.dados);
    const existente = this.chunks.get(chave);
    const agora = performance.now();
    if (existente) {
      // Mantém malha anterior visível até o upload atômico no próximo frame (zero buracos!)
      existente.dados = res.dados;
      existente.bytesDados = bytes;
      existente.lodPendente = 1;
      existente.lodEmVoo = 0;
      existente.pendenteTerreno = res.malhaTerreno;
      existente.pendenteAgua = res.malhaAgua;
      existente.pendenteProps = res.lotesProps;
      existente.estado = 'PRONTO_MALHA';
      existente.precisaRestaurarDetalhesVoo = false;
      existente.ultimoAcessoMs = agora;
      existente.falhas = 0;
      this.enfileirarUpload(existente);
    } else {
      const nova: EntradaChunk = {
        cx,
        cz,
        chave,
        estado: 'PRONTO_MALHA',
        lodAtual: 0,
        lodPendente: 1,
        lodEmVoo: 0,
        ultimaTrocaLodMs: 0,
        settleInicioMs: 0,
        settleOffsetInicial: 0,
        precisaRestaurarDetalhesVoo: false,
        dados: res.dados,
        bytesDados: bytes,
        pendenteTerreno: res.malhaTerreno,
        pendenteAgua: res.malhaAgua,
        pendenteProps: res.lotesProps,
        malhaTerreno: null,
        malhaAgua: null,
        malhaGrama: null,
        grupoRecursos: null,
        grupoProps: null,
        propsDisposables: [],
        modoArvoreAtual: 'oculto',
        modoRochaAtual: 'oculto',
        modoArbustoAtual: 'oculto',
        ultimoAcessoMs: agora,
        falhas: 0,
      };
      this.chunks.set(chave, nova);
      this.enfileirarUpload(nova);
    }
    this.inserirLru(chave, res.dados, bytes);
  }

  /**
   * Registra uma zona de aplanamento (acampamento inicial, vila) nos parâmetros do mundo
   * e regenera imediatamente os chunks afetados preservando a malha anterior até o upload atômico.
   */
  registrarZonaAplanamento(zona: ZonaAplanamento): Array<{ cx: number; cz: number; dados: DadosChunkPuro }> {
    if (!this.parametros) return [];
    const existentes = this.parametros.zonasAplanadas ? [...this.parametros.zonasAplanadas] : [];
    existentes.push(zona);
    this.parametros = { ...this.parametros, zonasAplanadas: existentes };

    const raioTotal = zona.raioPlano + zona.raioTransicao + 3;
    const cxMin = Math.floor((zona.mundoX - raioTotal) / TAMANHO_CHUNK);
    const cxMax = Math.floor((zona.mundoX + raioTotal) / TAMANHO_CHUNK);
    const czMin = Math.floor((zona.mundoZ - raioTotal) / TAMANHO_CHUNK);
    const czMax = Math.floor((zona.mundoZ + raioTotal) / TAMANHO_CHUNK);
    const seedSnap = this.seedAtual;
    const regenerados: Array<{ cx: number; cz: number; dados: DadosChunkPuro }> = [];

    for (let cz = czMin; cz <= czMax; cz++) {
      for (let cx = cxMin; cx <= cxMax; cx++) {
        const chave = chaveChunk(cx, cz);
        this.minimapTilesCache.delete(chave);
        const lru = this.lruDados.get(chave);
        if (lru) {
          this.bytesLruTotal = Math.max(0, this.bytesLruTotal - lru.bytes);
          this.lruDados.delete(chave);
        }
        const emVooId = this.emVooPorChave.get(chave);
        if (emVooId !== undefined) {
          this.emVoo.delete(emVooId);
          this.emVooPorChave.delete(chave);
        }
        const res = gerarChunk(cx, cz, seedSnap, 1, this.parametros, this.ctxHorizonte ?? undefined);
        this.aplicarChunkRegeneradoPreservandoMalha(cx, cz, res);
        regenerados.push({ cx, cz, dados: res.dados });
      }
    }
    this.limparCacheWorkers();
    this.versaoChunks++;
    return regenerados;
  }

  /**
   * Registra várias zonas de aplanamento em lote (ex.: um disco pequeno por casa/prédio de uma
   * cidade murada adaptada ao terreno) e regenera cada chunk afetado apenas uma vez.
   */
  registrarZonasAplanamentoEmLote(
    zonas: readonly ZonaAplanamento[],
  ): Array<{ cx: number; cz: number; dados: DadosChunkPuro }> {
    if (!this.parametros || zonas.length === 0) return [];
    const existentes = this.parametros.zonasAplanadas ? [...this.parametros.zonasAplanadas] : [];
    for (let i = 0; i < zonas.length; i++) existentes.push(zonas[i]);
    this.parametros = { ...this.parametros, zonasAplanadas: existentes };

    const chunksUnicos = new Map<string, [number, number]>();
    for (let i = 0; i < zonas.length; i++) {
      const z = zonas[i];
      const raioTotal = z.raioPlano + z.raioTransicao + 3;
      const cxMin = Math.floor((z.mundoX - raioTotal) / TAMANHO_CHUNK);
      const cxMax = Math.floor((z.mundoX + raioTotal) / TAMANHO_CHUNK);
      const czMin = Math.floor((z.mundoZ - raioTotal) / TAMANHO_CHUNK);
      const czMax = Math.floor((z.mundoZ + raioTotal) / TAMANHO_CHUNK);
      for (let cz = czMin; cz <= czMax; cz++) {
        for (let cx = cxMin; cx <= cxMax; cx++) {
          const chave = chaveChunk(cx, cz);
          if (!chunksUnicos.has(chave)) chunksUnicos.set(chave, [cx, cz]);
        }
      }
    }

    const seedSnap = this.seedAtual;
    const regenerados: Array<{ cx: number; cz: number; dados: DadosChunkPuro }> = [];
    for (const [chave, [cx, cz]] of chunksUnicos.entries()) {
      this.minimapTilesCache.delete(chave);
      const lru = this.lruDados.get(chave);
      if (lru) {
        this.bytesLruTotal = Math.max(0, this.bytesLruTotal - lru.bytes);
        this.lruDados.delete(chave);
      }
      const emVooId = this.emVooPorChave.get(chave);
      if (emVooId !== undefined) {
        this.emVoo.delete(emVooId);
        this.emVooPorChave.delete(chave);
      }
      const res = gerarChunk(cx, cz, seedSnap, 1, this.parametros, this.ctxHorizonte ?? undefined);
      this.aplicarChunkRegeneradoPreservandoMalha(cx, cz, res);
      regenerados.push({ cx, cz, dados: res.dados });
    }
    this.limparCacheWorkers();
    this.versaoChunks++;
    return regenerados;
  }

  /**
   * Registra uma grade terraceada de cidade murada (max 2 lajes entre tiles vizinhos) e
   * regenera imediatamente todos os chunks afetados apenas uma vez.
   */
  registrarZonaCidadeNivelada(
    zona: ZonaCidadeNivelada,
  ): Array<{ cx: number; cz: number; dados: DadosChunkPuro }> {
    if (!this.parametros) return [];
    const existentes = this.parametros.zonasCidadeNivelada
      ? this.parametros.zonasCidadeNivelada.filter((z) => z.cidadeId !== zona.cidadeId)
      : [];
    existentes.push(zona);
    this.parametros = { ...this.parametros, zonasCidadeNivelada: existentes };

    const cxMin = Math.floor((zona.origemX - 2) / TAMANHO_CHUNK);
    const cxMax = Math.floor((zona.origemX + zona.largura + 2) / TAMANHO_CHUNK);
    const czMin = Math.floor((zona.origemZ - 2) / TAMANHO_CHUNK);
    const czMax = Math.floor((zona.origemZ + zona.altura + 2) / TAMANHO_CHUNK);
    const seedSnap = this.seedAtual;
    const regenerados: Array<{ cx: number; cz: number; dados: DadosChunkPuro }> = [];

    for (let cz = czMin; cz <= czMax; cz++) {
      for (let cx = cxMin; cx <= cxMax; cx++) {
        const chave = chaveChunk(cx, cz);
        this.minimapTilesCache.delete(chave);
        const lru = this.lruDados.get(chave);
        if (lru) {
          this.bytesLruTotal = Math.max(0, this.bytesLruTotal - lru.bytes);
          this.lruDados.delete(chave);
        }
        const emVooId = this.emVooPorChave.get(chave);
        if (emVooId !== undefined) {
          this.emVoo.delete(emVooId);
          this.emVooPorChave.delete(chave);
        }
        const res = gerarChunk(
          cx,
          cz,
          seedSnap,
          1,
          this.obterParametrosParaChunk(this.parametros, cx, cz),
          this.ctxHorizonte ?? undefined,
        );
        this.aplicarChunkRegeneradoPreservandoMalha(cx, cz, res);
        regenerados.push({ cx, cz, dados: res.dados });
      }
    }
    this.limparCacheWorkers();
    this.versaoChunks++;
    return regenerados;
  }

  /**
   * Garante de forma síncrona que os chunks de um retângulo do mundo existam no cache LRU/chunks
   * para permitir amostragem exata do terreno ao construir uma cidade logo no spawn de teste.
   */
  garantirChunksAreaParaAmostra(minX: number, minZ: number, maxX: number, maxZ: number): void {
    if (!this.parametros) return;
    const cxMin = Math.floor(minX / TAMANHO_CHUNK);
    const cxMax = Math.floor(maxX / TAMANHO_CHUNK);
    const czMin = Math.floor(minZ / TAMANHO_CHUNK);
    const czMax = Math.floor(maxZ / TAMANHO_CHUNK);
    const seedSnap = this.seedAtual;
    for (let cz = czMin; cz <= czMax; cz++) {
      for (let cx = cxMin; cx <= cxMax; cx++) {
        const chave = chaveChunk(cx, cz);
        if (this.chunks.get(chave)?.dados || this.lruDados.has(chave)) continue;
        const res = gerarChunk(
          cx,
          cz,
          seedSnap,
          1,
          this.obterParametrosParaChunk(this.parametros, cx, cz),
          this.ctxHorizonte ?? undefined,
        );
        const bytes = estimarBytesDados(res.dados);
        this.inserirLru(chave, res.dados, bytes);
      }
    }
  }

  /**
   * Libera um chunk da janela inicial fixa para o streaming: usado quando a malha original
   * desse chunk foi removida (aplanamento da vila/acampamento). Sem isso o chunk ficava sem
   * chão, pois a janela inicial não o desenha mais e a caixa de exclusão impedia o streaming.
   */
  liberarChunkJanelaInicial(cx: number, cz: number): void {
    const chave = chaveChunk(cx, cz);
    if (this.chunksLiberadosJanela.has(chave)) return;
    this.chunksLiberadosJanela.add(chave);
    this.versaoChunks++;
  }

  /** Indica se o streaming é responsável por desenhar o chunk (fora da janela inicial ou liberado). */
  chunkDesenhadoPeloStreaming(cx: number, cz: number): boolean {
    return !this.dentroExclusao(cx, cz);
  }

  definirParametrosStreaming(
    raioRenderChunks: number,
    uploadsPorFrame: number,
    usarSombras: boolean,
    raioPreModeloChunks?: number,
  ): void {
    const novoRaio = limitarRaioChunks(raioRenderChunks);
    if (novoRaio !== this.raioRender) {
      this.raioRender = novoRaio;
      this.ultimoCamCx = Number.NaN;
      this.ultimoCamCz = Number.NaN;
      this.ultimoHorizonteCx = Number.NaN;
      this.ultimoHorizonteCz = Number.NaN;
    }
    if (raioPreModeloChunks !== undefined) {
      const novoPreModelo = limitarRaioPreModeloChunks(raioPreModeloChunks);
      if (novoPreModelo !== this.raioPreModelo) {
        this.raioPreModelo = novoPreModelo;
        this.ultimoCamCx = Number.NaN;
        this.ultimoCamCz = Number.NaN;
        this.ultimoScanMs = 0;
      }
    }
    this.uploadsPorFrame = Math.max(1, Math.min(8, Math.round(uploadsPorFrame)));
    if (usarSombras !== this.usarSombras) {
      this.ultimoCamCx = Number.NaN;
      this.ultimoCamCz = Number.NaN;
    }
    this.usarSombras = usarSombras;
    this.ultimoHorizonteVersaoChunks = -1;
    for (const c of this.chunks.values()) {
      if (c.malhaTerreno) c.malhaTerreno.castShadow = usarSombras && c.lodAtual === 1;
    }
  }

  limparTudo(): void {
    for (const c of this.chunks.values()) {
      this.descartarMalhasEntrada(c);
    }
    this.chunks.clear();
    this.chunksEmSettle.clear();
    this.limparPropsEmSettle();
    this.lruDados.clear();
    this.bytesLruTotal = 0;
    this.fila.length = 0;
    this.filaMap.clear();
    this.filaUpload.length = 0;
    this.filaUploadSet.clear();
    this.filaUploadSujo = false;
    this.emVoo.clear();
    this.emVooPorChave.clear();
    this.amostradorCampoAberto = null;
    this.limparCacheWorkers();
    for (let i = 0; i < this.workerReqId.length; i++) this.workerReqId[i] = null;
    if (this.fallbackTimer !== null) {
      window.clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    this.fallbackAgendado = false;
    this.edicoesCache.clear();
    this.minimapTilesCache.clear();
    this.versaoChunks++;
    this.ultimoCamCx = Number.NaN;
    this.ultimoCamCz = Number.NaN;
    this.ultimoMundoX = Number.NaN;
    this.ultimoMundoZ = Number.NaN;
    this.ultimoUpdateMs = -1;
    this.velSuaveX = 0;
    this.velSuaveZ = 0;
    this.ultimoFwdGiroX = 0;
    this.ultimoFwdGiroZ = 0;
    this.giroBruscoAteMs = -1;
    this.ultimoHorizonteCx = Number.NaN;
    this.ultimoHorizonteCz = Number.NaN;
    this.ultimoHorizonteVersaoChunks = -1;
    this.ultimoHorizonteUpdateMs = -1000;
    this.horizonteSujo = false;
    this.cacheHorizonte = null;
    this.overviewMundoCache = null;
    this.cancelarPlanejamentoEstradas();
    this.planoEstradas = null;
    if (this.meshHorizonte) {
      this.grupo.remove(this.meshHorizonte);
      this.meshHorizonte.geometry.dispose();
      this.meshHorizonte = null;
      this.geometriasVivas = Math.max(0, this.geometriasVivas - 1);
    }
    this.horizonteGeo = null;
    this.horizontePosAttr = null;
    this.horizonteColAttr = null;
    this.horizonteNormAttr = null;
    if (this.meshPlanoFundo) {
      this.grupo.remove(this.meshPlanoFundo);
      this.meshPlanoFundo.geometry.dispose();
      this.meshPlanoFundo = null;
      this.geometriasVivas = Math.max(0, this.geometriasVivas - 1);
    }
    this.amostrasTempo = 0;
    this.somaTempoMs = 0;
    this.amostrasUpload = 0;
    this.somaTempoUploadMs = 0;
    this.chunksGeradosTotal = 0;
    this.chunksEnviadosGpuTotal = 0;
    this.chunksReaproveitadosTotal = 0;
    this.tarefasCanceladasTotal = 0;
    this.uploadsUltimoFrame = 0;
    this.chunksReservaProntosAtual = 0;
    this.histogramaDelta.fill(0);
    this.bordasTerra = 0;
    this.bordasBarranco = 0;
    this.tilesAlteradosAbertura = 0;
    this.tilesAlteradosEsbeltez = 0;
    this.tilesAlteradosEspigao = 0;
    for (const k of Object.keys(this.somaEtapas) as Array<keyof TemposEtapaChunk>) {
      this.somaEtapas[k] = 0;
    }
  }

  private limparCacheWorkers(): void {
    for (let i = 0; i < this.workers.length; i++) {
      if (this.workerMorto[i]) continue;
      try {
        this.workers[i].postMessage({ tipo: 'limparCache' } satisfies MensagemParaWorker);
      } catch {
        // ignora erro se o worker já estiver encerrando
      }
    }
  }

  private enfileirarUpload(entrada: EntradaChunk): void {
    if (this.filaUploadSet.has(entrada)) {
      this.filaUploadSujo = true;
      return;
    }
    this.filaUploadSet.add(entrada);
    this.filaUpload.push({ entrada, dist: Number.POSITIVE_INFINITY, prio: 0, visivel: true });
    this.filaUploadSujo = true;
  }

  private removerDaFilaUpload(entrada: EntradaChunk): void {
    if (!this.filaUploadSet.delete(entrada)) return;
    for (let i = this.filaUpload.length - 1; i >= 0; i--) {
      if (this.filaUpload[i].entrada === entrada) {
        this.filaUpload.splice(i, 1);
        break;
      }
    }
  }

  /**
   * Informa o FPS estimado mais recente do loop de renderização para adaptar o orçamento
   * de upload para GPU e o paralelismo dos Web Workers.
   */
  informarFps(fps: number): void {
    if (!Number.isFinite(fps) || fps <= 0) return;
    const fpsClamped = Math.max(1, Math.min(240, fps));
    this.fpsEstimado = this.fpsEstimado > 0 ? this.fpsEstimado * 0.65 + fpsClamped * 0.35 : fpsClamped;
  }

  private limparPropsEmSettle(): void {
    for (const item of this.propsEmSettle) {
      item.obj.position.y = 0;
    }
    this.propsEmSettle.clear();
    this.propsEmSettleObj.clear();
  }

  private removerGrupoPropsDeSettle(grupo: THREE.Group): void {
    if (this.propsEmSettle.size === 0) return;
    const filhos = grupo.children;
    for (let i = 0; i < filhos.length; i++) {
      const f = filhos[i];
      if (!this.propsEmSettleObj.has(f)) continue;
      for (const item of this.propsEmSettle) {
        if (item.obj === f) {
          f.position.y = 0;
          this.propsEmSettle.delete(item);
          this.propsEmSettleObj.delete(f);
          break;
        }
      }
    }
  }

  private agendarSettleProp(obj: THREE.Object3D, agoraMs: number): void {
    if (this.propsEmSettleObj.has(obj)) return;
    obj.position.y = -OFFSET_SETTLE_OBJETOS_BLOCOS;
    this.propsEmSettleObj.add(obj);
    this.propsEmSettle.add({
      obj,
      inicioMs: agoraMs,
      offset: OFFSET_SETTLE_OBJETOS_BLOCOS,
    });
  }

  private aplicarVisibilidadePropsChunk(
    entrada: EntradaChunk,
    dist: number,
    dists: DistanciasVisibilidadeObjetos,
    agoraMs: number,
    permitirSettle: boolean,
  ): void {
    const grupo = entrada.grupoProps;
    if (!grupo) return;
    const temDetalhe = entrada.lodAtual === 1;

    const novoModoArvore = avaliarModoPropChunk(
      dist,
      entrada.modoArvoreAtual,
      temDetalhe ? dists.arvoreDetalhe : 0,
      dists.arvore,
    );
    const novoModoRocha = avaliarModoPropChunk(
      dist,
      entrada.modoRochaAtual,
      temDetalhe ? dists.rochaDetalhe : 0,
      dists.rocha,
    );
    const novoModoArbusto: ModoPropChunk = this.modoVooAtivo
      ? 'oculto'
      : avaliarModoPropChunk(
          dist,
          entrada.modoArbustoAtual,
          temDetalhe ? dists.arbustoDetalhe : 0,
          dists.arbusto,
        );

    entrada.modoArvoreAtual = novoModoArvore;
    entrada.modoRochaAtual = novoModoRocha;
    entrada.modoArbustoAtual = novoModoArbusto;

    const algumVisivel =
      novoModoArvore !== 'oculto' ||
      novoModoRocha !== 'oculto' ||
      novoModoArbusto !== 'oculto' ||
      (!this.modoVooAtivo && dist <= dists.recursoPequeno);
    grupo.visible = algumVisivel;
    if (!algumVisivel) return;

    const filhos = grupo.children;
    for (let fi = 0; fi < filhos.length; fi++) {
      const filho = filhos[fi];
      const ud = filho.userData;
      const ehProxy = Boolean(ud?.ehProxyDistante);
      const cat = ud?.categoriaProp as string | undefined;

      if (cat === 'arvore') {
        const estavaVisivel = filho.visible;
        const visivel = ehProxy ? novoModoArvore === 'distante' : novoModoArvore === 'detalhe';
        filho.visible = visivel;
        if (!ehProxy && filho instanceof THREE.InstancedMesh && ud?.podeSombra) {
          filho.castShadow =
            this.usarSombras &&
            visivel &&
            avaliarSombraObjetoComHisterese(filho.castShadow, dist, dists.arvoreSombra);
        } else if (
          ehProxy &&
          visivel &&
          !estavaVisivel &&
          permitirSettle &&
          !this.modoVooAtivo &&
          dist >= DIST_MIN_SETTLE_OBJETOS_CHUNKS
        ) {
          this.agendarSettleProp(filho, agoraMs);
        }
      } else if (cat === 'rocha_grande') {
        const estavaVisivel = filho.visible;
        const visivel = ehProxy ? novoModoRocha === 'distante' : novoModoRocha === 'detalhe';
        filho.visible = visivel;
        if (!ehProxy && filho instanceof THREE.InstancedMesh && ud?.podeSombra) {
          filho.castShadow =
            this.usarSombras &&
            visivel &&
            avaliarSombraObjetoComHisterese(filho.castShadow, dist, dists.rochaSombra);
        } else if (
          ehProxy &&
          visivel &&
          !estavaVisivel &&
          permitirSettle &&
          !this.modoVooAtivo &&
          dist >= DIST_MIN_SETTLE_OBJETOS_CHUNKS
        ) {
          this.agendarSettleProp(filho, agoraMs);
        }
      } else if (cat === 'arbusto') {
        const visivel = ehProxy ? novoModoArbusto === 'distante' : novoModoArbusto === 'detalhe';
        filho.visible = visivel;
        if (!ehProxy && filho instanceof THREE.InstancedMesh && ud?.podeSombra) {
          filho.castShadow =
            this.usarSombras &&
            visivel &&
            avaliarSombraObjetoComHisterese(filho.castShadow, dist, dists.arbustoSombra);
        }
      } else if (cat === 'recurso_pequeno' || ud?.ehPequeno || ud?.ehExtraArvore) {
        filho.visible =
          !this.modoVooAtivo &&
          avaliarVisibilidadeComHisterese(filho.visible, dist, dists.recursoPequeno);
        if (filho instanceof THREE.InstancedMesh) {
          filho.castShadow = false;
        }
      }
    }
  }

  private descartarMalhasEntrada(c: EntradaChunk, limparPendentes = true): void {
    if (c.settleInicioMs !== 0) {
      this.chunksEmSettle.delete(c);
      c.settleInicioMs = 0;
    }
    if (c.malhaTerreno) {
      this.grupoTerreno.remove(c.malhaTerreno);
      c.malhaTerreno.geometry.dispose();
      c.malhaTerreno = null;
      this.geometriasVivas = Math.max(0, this.geometriasVivas - 1);
    }
    if (c.malhaAgua) {
      this.grupoAgua.remove(c.malhaAgua);
      c.malhaAgua.geometry.dispose();
      c.malhaAgua = null;
      this.geometriasVivas = Math.max(0, this.geometriasVivas - 1);
    }
    if (c.malhaGrama) {
      this.grupo.remove(c.malhaGrama);
      c.malhaGrama.geometry.dispose();
      c.malhaGrama.dispose();
      c.malhaGrama = null;
      this.geometriasVivas = Math.max(0, this.geometriasVivas - 1);
    }
    if (c.grupoRecursos) {
      this.grupo.remove(c.grupoRecursos);
      c.grupoRecursos.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) {
          obj.dispose();
        }
      });
      c.grupoRecursos = null;
    }
    if (c.grupoProps) {
      this.removerGrupoPropsDeSettle(c.grupoProps);
      this.grupo.remove(c.grupoProps);
      c.grupoProps.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) {
          obj.dispose();
        }
      });
      for (let i = 0; i < c.propsDisposables.length; i++) {
        c.propsDisposables[i].dispose();
        this.geometriasVivas = Math.max(0, this.geometriasVivas - 1);
      }
      c.grupoProps = null;
      c.propsDisposables = [];
      c.modoArvoreAtual = 'oculto';
      c.modoRochaAtual = 'oculto';
      c.modoArbustoAtual = 'oculto';
    }
    this.callbacksMundo?.aoRemoverChunk?.(c.chave);
    if (limparPendentes) {
      this.removerDaFilaUpload(c);
      c.pendenteTerreno = null;
      c.pendenteAgua = null;
      c.pendenteProps = null;
      c.lodPendente = 0;
    }
  }

  private inserirLru(chave: string, dados: DadosChunkPuro, bytes: number): void {
    const prev = this.lruDados.get(chave);
    if (prev) {
      // Preserva cache LOD 1 (que inclui cristaisSombriosPlanejados) para reuso sem regenerar dados
      if (prev.dados.lod === 1 && dados.lod > 1) {
        this.lruDados.delete(chave);
        this.lruDados.set(chave, prev);
        return;
      }
      this.bytesLruTotal -= prev.bytes;
      this.lruDados.delete(chave);
    }
    this.lruDados.set(chave, { dados, bytes });
    this.bytesLruTotal += bytes;
    while (this.bytesLruTotal > this.maxBytesLru && this.lruDados.size > 0) {
      const oldestKey = this.lruDados.keys().next().value;
      if (oldestKey === undefined) break;
      const old = this.lruDados.get(oldestKey);
      if (old) this.bytesLruTotal -= old.bytes;
      this.lruDados.delete(oldestKey);
    }
  }

  private aplicarEdicoesLocais(dados: DadosChunkPuro, edicoes: EdicaoTileSalva[]): void {
    if (edicoes.length === 0) return;
    for (let i = 0; i < edicoes.length; i++) {
      const e = edicoes[i];
      if (e.lx < 0 || e.lz < 0 || e.lx >= TAMANHO_CHUNK || e.lz >= TAMANHO_CHUNK) continue;
      const ci = e.lz * TAMANHO_CHUNK + e.lx;
      const hi = (e.lz + 1) * dados.dimHalo1 + (e.lx + 1);
      if (e.lajes !== undefined) {
        dados.lajes[ci] = e.lajes;
        dados.haloLajes[hi] = e.lajes;
      }
      if (e.tile !== undefined) {
        dados.tile[ci] = e.tile;
        dados.haloTile[hi] = e.tile;
      }
      if (e.tipoAgua !== undefined) {
        dados.tipoAgua[ci] = e.tipoAgua;
        dados.haloTipoAgua[hi] = e.tipoAgua;
      }
    }
  }

  private tratarFalhaRequisicao(reqId: number, contarFalha = true): void {
    const req = this.emVoo.get(reqId);
    if (!req) return;
    this.emVoo.delete(reqId);
    if (this.emVooPorChave.get(req.chave) === reqId) {
      this.emVooPorChave.delete(req.chave);
    }
    const entrada = this.chunks.get(req.chave);
    if (!entrada || entrada.estado === 'DESCARREGANDO') return;
    entrada.lodEmVoo = 0;
    if (contarFalha) entrada.falhas++;
    if (entrada.falhas <= 3) {
      if (entrada.pendenteTerreno) {
        entrada.estado = 'PRONTO_MALHA';
        this.enfileirarUpload(entrada);
      } else {
        entrada.estado = entrada.malhaTerreno ? 'ATIVO' : 'NAO_GERADO';
      }
    }
  }

  private aoMensagemWorker(workerIdx: number, msg: MensagemDoWorker): void {
    this.workerOcupado[workerIdx] = false;
    if (this.workerReqId[workerIdx] === msg.idRequisicao) {
      this.workerReqId[workerIdx] = null;
    }
    if (msg.tipo !== 'chunkPronto') {
      this.tratarFalhaRequisicao(msg.idRequisicao);
      return;
    }
    this.processarChunkPronto(msg.idRequisicao, msg.resultado, msg.reaproveitado === true);
  }

  private processarChunkPronto(idRequisicao: number, res: ResultadoChunkWorker, reaproveitado = false): void {
    const req = this.emVoo.get(idRequisicao);
    if (!req) return; // Requisição cancelada por sair do alcance ou giro brusco

    this.emVoo.delete(idRequisicao);
    if (this.emVooPorChave.get(req.chave) === idRequisicao) {
      this.emVooPorChave.delete(req.chave);
    }

    if (this.destruido) return;
    if (res.seed !== this.seedAtual) return;

    const entrada = this.chunks.get(req.chave);
    if (!entrada || entrada.estado === 'DESCARREGANDO') return;
    entrada.lodEmVoo = 0;
    entrada.falhas = 0;

    if (!deveAceitarResultadoWorker(entrada.estado, entrada.lodPendente, res.lod, req.lod)) {
      return;
    }

    // Aplica edições do jogador carregadas do IndexedDB (nunca terreno procedural)
    const edits = this.edicoesCache.get(req.chave);
    if (edits && edits.length > 0) {
      this.aplicarEdicoesLocais(res.dados, edits);
    }

    const bytes = estimarBytesDados(res.dados);
    entrada.dados = res.dados;
    entrada.bytesDados = bytes;
    // Preserva entrada.lodAtual refletindo a malha REALMENTE renderizada até o upload atômico!
    entrada.lodPendente = res.lod;
    entrada.pendenteTerreno = res.malhaTerreno;
    entrada.pendenteAgua = res.malhaAgua;
    entrada.pendenteProps = res.lotesProps;
    entrada.ultimoAcessoMs = performance.now();
    entrada.estado = 'PRONTO_MALHA';
    this.enfileirarUpload(entrada);
    if (res.lod <= 2) {
      this.inserirLru(req.chave, res.dados, bytes);
    }

    // Contabiliza separadamente chunks GERADOS/REMESHADOS (em RAM) dos efetivamente enviados à GPU
    this.chunksGeradosTotal++;
    if (reaproveitado) this.chunksReaproveitadosTotal++;

    // Acumula telemetria de geração
    const est = res.dados.estatisticas;
    this.amostrasTempo++;
    this.somaTempoMs += est.tempos.totalMs;
    this.somaEtapas.macroMs += est.tempos.macroMs;
    this.somaEtapas.biomasMs += est.tempos.biomasMs;
    this.somaEtapas.envelopeMs += est.tempos.envelopeMs;
    this.somaEtapas.alturaMs += est.tempos.alturaMs;
    this.somaEtapas.aguaMs += est.tempos.aguaMs;
    this.somaEtapas.tilesMs += est.tempos.tilesMs;
    this.somaEtapas.posProcMs += est.tempos.posProcMs;
    this.somaEtapas.malhaMs += est.tempos.malhaMs;
    this.somaEtapas.propsMs += est.tempos.propsMs;
    this.somaEtapas.totalMs += est.tempos.totalMs;
    for (let b = 0; b < 8; b++) this.histogramaDelta[b] += est.histogramaDelta[b];
    this.bordasTerra += est.bordasTerra;
    this.bordasBarranco += est.bordasBarranco;
    this.tilesAlteradosAbertura += est.tilesAlteradosAbertura;
    this.tilesAlteradosEsbeltez += est.tilesAlteradosEsbeltez;
    this.tilesAlteradosEspigao += est.tilesAlteradosEspigao;
  }

  private dentroExclusao(cx: number, cz: number): boolean {
    const ex = this.caixaExclusao;
    return chunkDentroExclusaoJanela(ex, cx, cz, this.chunksLiberadosJanela);
  }

  /**
   * Atualiza o streaming por frame com base na posição e direção da câmera em coordenadas de cena.
   * Mantém fila de geração (Web Workers) separada da fila de upload para GPU, com prefetch por
   * velocidade/direção e orçamento adaptativo baseado em tempo e FPS.
   */
  atualizar(cenaCamX: number, cenaCamZ: number, fwdX: number, fwdZ: number): void {
    if (!this.parametros || this.destruido) return;

    const agoraScan = performance.now();
    const mundoX = cenaCamX - this.offsetMundoX;
    const mundoZ = cenaCamZ - this.offsetMundoZ;
    const camCx = Math.floor(mundoX / TAMANHO_CHUNK);
    const camCz = Math.floor(mundoZ / TAMANHO_CHUNK);
    const raioEfetivo = this.obterRaioRenderEfetivo();
    const raioGen = raioEfetivo + (this.modoVooAtivo ? 1 : RESERVA_CHUNKS_EXTRA_DIST);
    const raioVisivelSq = (raioEfetivo + 0.5) * (raioEfetivo + 0.5);
    const raioDescarteSq = (raioGen + 0.6) * (raioGen + 0.6);

    const flen = Math.hypot(fwdX, fwdZ) || 1;
    const fnx = fwdX / flen;
    const fnz = fwdZ / flen;

    // Rastreia velocidade contínua suavizada (reseta em teleporte >= 128 tiles)
    if (this.ultimoUpdateMs >= 0 && Number.isFinite(this.ultimoMundoX) && Number.isFinite(this.ultimoMundoZ)) {
      const dtSeg = Math.max(0.004, Math.min(0.5, (agoraScan - this.ultimoUpdateMs) * 0.001));
      const dmx = mundoX - this.ultimoMundoX;
      const dmz = mundoZ - this.ultimoMundoZ;
      if (dmx * dmx + dmz * dmz >= 128 * 128) {
        this.velSuaveX = 0;
        this.velSuaveZ = 0;
      } else {
        const vxInst = dmx / dtSeg;
        const vzInst = dmz / dtSeg;
        const alpha = Math.min(1, dtSeg * 6);
        this.velSuaveX += (vxInst - this.velSuaveX) * alpha;
        this.velSuaveZ += (vzInst - this.velSuaveZ) * alpha;
      }
    }
    this.ultimoMundoX = mundoX;
    this.ultimoMundoZ = mundoZ;
    this.ultimoUpdateMs = agoraScan;

    // Detecta giro brusco (~70°) para cancelar tarefas obsoletas atrás da câmera
    const hadFwdGiro = this.ultimoFwdGiroX !== 0 || this.ultimoFwdGiroZ !== 0;
    const cosGiro = hadFwdGiro ? fnx * this.ultimoFwdGiroX + fnz * this.ultimoFwdGiroZ : 1;
    if (!hadFwdGiro) {
      this.ultimoFwdGiroX = fnx;
      this.ultimoFwdGiroZ = fnz;
    } else if (cosGiro < LIMIAR_COS_GIRO_BRUSCO) {
      this.giroBruscoAteMs = agoraScan + DURACAO_GIRO_BRUSCO_MS;
      this.ultimoFwdGiroX = fnx;
      this.ultimoFwdGiroZ = fnz;
    } else if (cosGiro < 0.94) {
      this.ultimoFwdGiroX = fnx;
      this.ultimoFwdGiroZ = fnz;
    }
    const giroBruscoAtivo = agoraScan <= this.giroBruscoAteMs;

    const pred = calcularPredicaoPrefetch(
      mundoX,
      mundoZ,
      this.velSuaveX,
      this.velSuaveZ,
      fnx,
      fnz,
      raioEfetivo,
      TAMANHO_CHUNK,
      this.modoVooAtivo,
    );

    const mudouCelula = camCx !== this.ultimoCamCx || camCz !== this.ultimoCamCz;
    const mudouDirecao = fnx * this.ultimoFwdX + fnz * this.ultimoFwdZ < 0.94;
    const recalcularFila = mudouCelula || mudouDirecao || giroBruscoAtivo;
    if (mudouCelula || mudouDirecao) {
      this.ultimoCamCx = camCx;
      this.ultimoCamCz = camCz;
      this.ultimoFwdX = fnx;
      this.ultimoFwdZ = fnz;
      this.filaUploadSujo = true;
    }

    const calcularPrioridade = (dx: number, dz: number, dist: number, lod: number, visivel: boolean): number => {
      return calcularPrioridadePrefetch(dx, dz, dist, pred.dirX, pred.dirZ, pred.velNorm, lod, visivel);
    };

    const workersVivos = this.workers.reduce((acc, _w, idx) => acc + (this.workerMorto[idx] ? 0 : 1), 0);
    const orcamento = calcularOrcamentoUploadAdaptativo(
      this.fpsEstimado,
      this.uploadsPorFrame,
      this.modoVooAtivo,
      workersVivos,
    );
    this.orcamentoUploadMsAtual = orcamento.orcamentoMs;
    this.maxUploadsFrameAtual = orcamento.maxUploads;

    const intervaloScan = pred.emMovimentoRapido || giroBruscoAtivo
      ? INTERVALO_SCAN_MOVIMENTO_RAPIDO_MS
      : this.modoVooAtivo
        ? 220
        : 160;
    const executarScanGrade = recalcularFila || agoraScan - this.ultimoScanMs >= intervaloScan;

    if (executarScanGrade) {
      this.ultimoScanMs = agoraScan;

      // 1. Agenda chunks ausentes ou que mudaram de LOD dentro do raio visível + pequena reserva,
      //    usando centro de prefetch deslocado pela velocidade para preparar terreno antes de entrar na visão
      const { limLod1, limLod2 } = calcularLimitesLod(
        this.raioRender,
        raioEfetivo,
        this.modoVooAtivo,
        this.raioPreModelo,
      );
      const centroScanCx = pred.lookaheadChunks >= 0.75 ? pred.predCx : camCx;
      const centroScanCz = pred.lookaheadChunks >= 0.75 ? pred.predCz : camCz;
      const minScanCx = Math.min(camCx, centroScanCx) - raioGen;
      const maxScanCx = Math.max(camCx, centroScanCx) + raioGen;
      const minScanCz = Math.min(camCz, centroScanCz) - raioGen;
      const maxScanCz = Math.max(camCz, centroScanCz) + raioGen;

      for (let cz = minScanCz; cz <= maxScanCz; cz++) {
        for (let cx = minScanCx; cx <= maxScanCx; cx++) {
          const dx = cx - camCx;
          const dz = cz - camCz;
          const d2 = dx * dx + dz * dz;
          if (d2 > raioDescarteSq) continue;
          if (chunkForaDoMundo(cx, cz) || this.dentroExclusao(cx, cz)) continue;

          const dist = Math.sqrt(d2);
          const visivel = d2 <= raioVisivelSq;
          // Fora do raio visível, só pré-gera o cone à frente da velocidade/visão (reserva enxuta)
          if (!visivel && pred.lookaheadChunks >= 0.5 && dist > 0.5) {
            const dotPref = (dx * pred.dirX + dz * pred.dirZ) / dist;
            if (dotPref < -0.1) continue;
          }

          const chave = chaveChunk(cx, cz);
          let entrada = this.chunks.get(chave);

          if (!entrada) {
            entrada = {
              cx,
              cz,
              chave,
              estado: 'NAO_GERADO',
              lodAtual: 0,
              lodPendente: 0,
              lodEmVoo: 0,
              ultimaTrocaLodMs: 0,
              settleInicioMs: 0,
              settleOffsetInicial: 0,
              precisaRestaurarDetalhesVoo: false,
              dados: null,
              malhaTerreno: null,
              malhaAgua: null,
              malhaGrama: null,
              grupoRecursos: null,
              grupoProps: null,
              propsDisposables: [],
              modoArvoreAtual: 'oculto',
              modoRochaAtual: 'oculto',
              modoArbustoAtual: 'oculto',
              pendenteTerreno: null,
              pendenteAgua: null,
              pendenteProps: null,
              bytesDados: 0,
              ultimoAcessoMs: agoraScan,
              falhas: 0,
            };
            this.chunks.set(chave, entrada);
            if (dist <= 16) {
              // Pré-carrega edições salvas do IndexedDB de forma assíncrona apenas dentro da zona próxima
              void carregarEdicoesChunk(this.seedAtual, cx, cz).then((edits) => {
                if (edits.length > 0 && !this.destruido) {
                  if (this.edicoesCache.size >= 256 && !this.edicoesCache.has(chave)) {
                    const primeiraChave = this.edicoesCache.keys().next().value;
                    if (primeiraChave !== undefined) this.edicoesCache.delete(primeiraChave);
                  }
                  this.edicoesCache.set(chave, edits);
                }
              });
            }
          }

          const lodAlvo = calcularLodAlvoComHisterese(
            dist,
            entrada.lodAtual,
            limLod1,
            limLod2,
            entrada.ultimaTrocaLodMs > 0 ? agoraScan - entrada.ultimaTrocaLodMs : Number.POSITIVE_INFINITY,
            HISTERESE_LOD_CHUNKS,
          );

          const itemFila = this.filaMap.get(chave);
          if (itemFila) {
            const limiteAtual = itemFila.lod === 1 ? limLod1 : limLod2;
            const precisaAtualizarLod =
              lodAlvo < itemFila.lod ||
              (lodAlvo > itemFila.lod && dist > limiteAtual + HISTERESE_LOD_CHUNKS);
            if (precisaAtualizarLod) {
              itemFila.lod = lodAlvo;
              itemFila.prioridade = calcularPrioridade(dx, dz, dist, lodAlvo, visivel);
            } else if (recalcularFila) {
              itemFila.prioridade = calcularPrioridade(dx, dz, dist, itemFila.lod, visivel);
            }
            continue;
          }

          const precisaGerar = deveRequisitarChunkLod(
            entrada.estado,
            entrada.lodAtual,
            entrada.lodPendente,
            lodAlvo,
            entrada.falhas,
          );

          if (precisaGerar && !this.emVooPorChave.has(chave)) {
            const item: RequisicaoFila = {
              cx,
              cz,
              chave,
              lod: lodAlvo,
              prioridade: calcularPrioridade(dx, dz, dist, lodAlvo, visivel),
            };
            this.fila.push(item);
            this.filaMap.set(chave, item);
          }
        }
      }

      // 2. Cancela requisições obsoletas (fora do alcance OU atrás da câmera após giro brusco)
      for (let i = this.fila.length - 1; i >= 0; i--) {
        const item = this.fila[i];
        const dx = item.cx - camCx;
        const dz = item.cz - camCz;
        const dist = Math.hypot(dx, dz);
        if (
          tarefaEhObsoleta(dx, dz, dist, pred.dirX, pred.dirZ, raioGen, giroBruscoAtivo) ||
          chunkForaDoMundo(item.cx, item.cz) ||
          this.dentroExclusao(item.cx, item.cz)
        ) {
          this.filaMap.delete(item.chave);
          this.fila.splice(i, 1);
          this.tarefasCanceladasTotal++;
        } else if (recalcularFila) {
          item.prioridade = calcularPrioridade(dx, dz, dist, item.lod, dist * dist <= raioVisivelSq);
        }
      }

      for (const [id, v] of this.emVoo.entries()) {
        const dx = v.cx - camCx;
        const dz = v.cz - camCz;
        const dist = Math.hypot(dx, dz);
        const obsoleto =
          dist > raioGen + 1.5 ||
          (giroBruscoAtivo && tarefaEhObsoleta(dx, dz, dist, pred.dirX, pred.dirZ, raioGen, true));
        if (obsoleto) {
          this.emVoo.delete(id);
          this.emVooPorChave.delete(v.chave);
          this.tarefasCanceladasTotal++;
          const entVoo = this.chunks.get(v.chave);
          if (entVoo) {
            entVoo.lodEmVoo = 0;
            if (entVoo.estado === 'GERANDO') {
              entVoo.estado = entVoo.pendenteTerreno ? 'PRONTO_MALHA' : entVoo.malhaTerreno ? 'ATIVO' : 'NAO_GERADO';
            }
          }
        }
      }

      const distsVis = calcularDistanciasVisibilidadeObjetos(
        raioEfetivo,
        this.modoVooAtivo,
        this.raioPreModelo,
      );
      for (const [chave, entrada] of this.chunks.entries()) {
        const dx = entrada.cx - camCx;
        const dz = entrada.cz - camCz;
        const d2 = dx * dx + dz * dz;
        if (
          d2 > (raioGen + 1.5) ** 2 ||
          chunkForaDoMundo(entrada.cx, entrada.cz) ||
          this.dentroExclusao(entrada.cx, entrada.cz)
        ) {
          entrada.estado = 'DESCARREGANDO';
          this.descartarMalhasEntrada(entrada);
          this.chunks.delete(chave);
          continue;
        }
        // Terreno e montanhas sempre renderizam mais longe que objetos, com histerese para evitar cintilação
        const dist = Math.sqrt(d2);
        if (entrada.malhaTerreno) entrada.malhaTerreno.visible = true;
        if (entrada.malhaAgua) entrada.malhaAgua.visible = true;
        if (entrada.grupoProps) {
          this.aplicarVisibilidadePropsChunk(entrada, dist, distsVis, agoraScan, false);
        }
        if (entrada.grupoRecursos) {
          entrada.grupoRecursos.visible = !this.modoVooAtivo && avaliarVisibilidadeComHisterese(
            entrada.grupoRecursos.visible,
            dist,
            distsVis.recursoPequeno,
          );
        }
        if (entrada.malhaGrama) {
          entrada.malhaGrama.visible = !this.modoVooAtivo && avaliarVisibilidadeComHisterese(
            entrada.malhaGrama.visible,
            dist,
            distsVis.grama,
          );
        }
      }

      if (this.fila.length > 1) {
        this.fila.sort((a, b) => a.prioridade - b.prioridade);
      }
    }

    // Atualiza métricas/ordenação da fila persistente de upload GPU (zero varredura global em this.chunks!)
    let reservaProntos = 0;
    if (this.filaUpload.length > 0 && (this.filaUploadSujo || recalcularFila)) {
      for (let i = this.filaUpload.length - 1; i >= 0; i--) {
        const item = this.filaUpload[i];
        const ent = item.entrada;
        if (ent.estado !== 'PRONTO_MALHA' || (!ent.pendenteTerreno && !ent.pendenteAgua)) {
          this.filaUploadSet.delete(ent);
          this.filaUpload.splice(i, 1);
          continue;
        }
        const dx = ent.cx - camCx;
        const dz = ent.cz - camCz;
        const d2 = dx * dx + dz * dz;
        const dist = Math.sqrt(d2);
        const visivel = d2 <= raioVisivelSq;
        const lodUpload = ent.lodPendente > 0 ? ent.lodPendente : ent.lodAtual;
        item.dist = dist;
        item.visivel = visivel;
        item.prio = calcularPrioridade(dx, dz, dist, lodUpload, visivel);
        if (!visivel) reservaProntos++;
      }
      if (this.filaUpload.length > 1) {
        this.filaUpload.sort((a, b) => a.prio - b.prio);
      }
      this.filaUploadSujo = false;
    } else if (this.filaUpload.length > 0) {
      for (let i = 0; i < this.filaUpload.length; i++) {
        if (!this.filaUpload[i].visivel) reservaProntos++;
      }
    }
    this.chunksReservaProntosAtual = reservaProntos;

    // 3. Despacha geração/remesh exclusivamente para Web Workers livres (sem bloquear a thread principal),
    //    respeitando o limite adaptativo de workers ativos e o teto de reserva pronta
    if (this.temWorkerVivo()) {
      let ocupadosAgora = 0;
      for (let wi = 0; wi < this.workers.length; wi++) {
        if (!this.workerMorto[wi] && this.workerOcupado[wi]) ocupadosAgora++;
      }

      for (let wi = 0; wi < this.workers.length && this.fila.length > 0; wi++) {
        if (ocupadosAgora >= orcamento.maxWorkersAtivos) break;
        if (this.workerMorto[wi] || this.workerOcupado[wi]) continue;

        const prox = this.fila[0];
        const entrada = this.chunks.get(prox.chave);
        if (!entrada || entrada.estado === 'DESCARREGANDO') {
          this.fila.shift();
          this.filaMap.delete(prox.chave);
          continue;
        }
        const d2Prox = (prox.cx - camCx) ** 2 + (prox.cz - camCz) ** 2;
        const proximoEhVisivel = d2Prox <= raioVisivelSq;
        const dadosCache = entrada.dados ?? this.lruDados.get(prox.chave)?.dados;
        const podeRemeshCache = Boolean(dadosCache && dadosCache.lod <= prox.lod);

        // Nunca aumenta carga de worker só para encher a fila quando a reserva já está cheia
        if (!deveDespacharTrabalhoWorker(reservaProntos, orcamento.maxReservaPronta, proximoEhVisivel, podeRemeshCache)) {
          break;
        }

        this.fila.shift();
        this.filaMap.delete(prox.chave);

        const id = this.nextReqId++;
        this.workerOcupado[wi] = true;
        this.workerReqId[wi] = id;
        ocupadosAgora++;
        this.emVoo.set(id, { id, chave: prox.chave, cx: prox.cx, cz: prox.cz, lod: prox.lod, workerIdx: wi });
        this.emVooPorChave.set(prox.chave, id);
        entrada.estado = 'GERANDO';
        entrada.lodEmVoo = prox.lod;

        const paramsChunk = this.obterParametrosParaChunk(this.parametros, prox.cx, prox.cz);
        const msg: MensagemParaWorker = podeRemeshCache
          ? {
              tipo: 'remesharChunk',
              idRequisicao: id,
              cx: prox.cx,
              cz: prox.cz,
              seed: this.seedAtual,
              lod: prox.lod,
              parametros: paramsChunk,
              dados: dadosCache,
            }
          : {
              tipo: 'gerarChunk',
              idRequisicao: id,
              cx: prox.cx,
              cz: prox.cz,
              seed: this.seedAtual,
              lod: prox.lod,
              parametros: paramsChunk,
            };
        try {
          this.workers[wi].postMessage(msg);
        } catch (err) {
          this.desativarWorker(wi, err instanceof Error ? err.message : 'erro ao enviar mensagem');
          ocupadosAgora = Math.max(0, ocupadosAgora - 1);
        }
      }
    } else if (this.fila.length > 0 && !this.fallbackAgendado) {
      const prox = this.fila.shift()!;
      this.filaMap.delete(prox.chave);
      const entrada = this.chunks.get(prox.chave);
      if (entrada && entrada.estado !== 'DESCARREGANDO') {
        const id = this.nextReqId++;
        const paramsSnap = this.obterParametrosParaChunk(this.parametros, prox.cx, prox.cz);
        const seedSnap = this.seedAtual;
        const ctxSnap = this.ctxHorizonte ?? undefined;
        this.emVoo.set(id, { id, chave: prox.chave, cx: prox.cx, cz: prox.cz, lod: prox.lod, workerIdx: -1 });
        this.emVooPorChave.set(prox.chave, id);
        entrada.estado = 'GERANDO';
        entrada.lodEmVoo = prox.lod;
        this.fallbackAgendado = true;
        this.fallbackTimer = window.setTimeout(() => {
          this.fallbackAgendado = false;
          this.fallbackTimer = null;
          if (this.destruido || seedSnap !== this.seedAtual) {
            this.emVoo.delete(id);
            if (this.emVooPorChave.get(prox.chave) === id) {
              this.emVooPorChave.delete(prox.chave);
            }
            return;
          }
          try {
            const res = gerarChunk(prox.cx, prox.cz, seedSnap, prox.lod, paramsSnap, ctxSnap);
            this.processarChunkPronto(id, res, false);
          } catch (err) {
            console.warn('[StreamingMundo] Falha ao gerar chunk:', err);
            this.tratarFalhaRequisicao(id);
          }
        }, 0);
      }
    }

    // 4. Upload atômico para GPU a partir da fila dedicada, respeitando orçamento de tempo e FPS
    const distsUpload = calcularDistanciasVisibilidadeObjetos(
      raioEfetivo,
      this.modoVooAtivo,
      this.raioPreModelo,
    );
    const seedNumUpload = hashSeed(this.seedAtual);

    const tUploadInicio = performance.now();
    let uploads = 0;
    const bonusUrgenteMax = this.fpsEstimado < 30 ? 1 : 2;
    let idxUpload = 0;
    while (idxUpload < this.filaUpload.length) {
      const item = this.filaUpload[idxUpload];
      const { entrada, dist, visivel } = item;

      if (entrada.estado !== 'PRONTO_MALHA') {
        this.filaUploadSet.delete(entrada);
        this.filaUpload.splice(idxUpload, 1);
        continue;
      }

      // Em FPS baixo, mantém chunks de reserva prontos em RAM sem enviá-los à GPU antes de precisar
      if (!visivel && !orcamento.permitirUploadReserva) {
        break;
      }

      const urgenteProximo = dist <= DIST_URGENTE_PROXIMO_CHUNKS && uploads < orcamento.maxUploads + bonusUrgenteMax;
      const tempoGastoMs = performance.now() - tUploadInicio;
      if (!urgenteProximo && (uploads >= orcamento.maxUploads || (uploads > 0 && tempoGastoMs >= orcamento.orcamentoMs))) {
        break;
      }

      const tChunkUpload0 = performance.now();
      const tinhaTerrenoAntes = entrada.malhaTerreno !== null;
      const novoLod = entrada.lodPendente > 0 ? entrada.lodPendente : entrada.lodAtual;

      // Constrói as novas malhas de terreno e água ANTES de remover as antigas (troca atômica sem buraco!)
      let novaMalhaTerreno: THREE.Mesh | null = null;
      if (entrada.pendenteTerreno) {
        const c = entrada.pendenteTerreno;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(c.positions, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(c.normals, 3));
        geo.setAttribute('uv', new THREE.BufferAttribute(c.uvs, 2));
        geo.setAttribute('color', new THREE.BufferAttribute(c.colors, 3));
        anexarAtributosTransicao(geo, c);
        geo.setIndex(new THREE.BufferAttribute(c.indices, 1));
        const x0 = c.cx * TAMANHO_CHUNK;
        const z0 = c.cz * TAMANHO_CHUNK;
        geo.boundingBox = new THREE.Box3(
          new THREE.Vector3(x0, c.minY, z0),
          new THREE.Vector3(x0 + TAMANHO_CHUNK, c.maxY, z0 + TAMANHO_CHUNK),
        );
        geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
        novaMalhaTerreno = new THREE.Mesh(geo, this.matTerreno);
        novaMalhaTerreno.castShadow = this.usarSombras && novoLod === 1;
        novaMalhaTerreno.receiveShadow = true;
        novaMalhaTerreno.frustumCulled = true;
      }

      let novaMalhaAgua: THREE.Mesh | null = null;
      if (entrada.pendenteAgua) {
        const w = entrada.pendenteAgua;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(w.positions, 3));
        geo.setAttribute('aTipo', new THREE.BufferAttribute(w.tipos, 1));
        geo.setAttribute('aProfundidade', new THREE.BufferAttribute(w.profundidades, 1));
        geo.setAttribute('aFluxo', new THREE.BufferAttribute(w.fluxos, 2));
        geo.setAttribute('aEspuma', new THREE.BufferAttribute(w.espumas, 1));
        geo.setIndex(new THREE.BufferAttribute(w.indices, 1));
        const x0 = w.cx * TAMANHO_CHUNK;
        const z0 = w.cz * TAMANHO_CHUNK;
        geo.boundingBox = new THREE.Box3(
          new THREE.Vector3(x0, w.minY - 0.2, z0),
          new THREE.Vector3(x0 + TAMANHO_CHUNK, w.maxY + 0.2, z0 + TAMANHO_CHUNK),
        );
        geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
        novaMalhaAgua = new THREE.Mesh(geo, this.matAgua);
        novaMalhaAgua.renderOrder = 1;
        novaMalhaAgua.frustumCulled = true;
      }

      if (novaMalhaTerreno) {
        this.grupoTerreno.add(novaMalhaTerreno);
        this.geometriasVivas++;
      }
      if (novaMalhaAgua) {
        novaMalhaAgua.matrixAutoUpdate = false;
        novaMalhaAgua.updateMatrix();
        this.grupoAgua.add(novaMalhaAgua);
        this.geometriasVivas++;
      }

      // Remove e descarta as malhas antigas + limpa registros do chunk ANTES de anexar os novos props/grama/recursos
      this.descartarMalhasEntrada(entrada, false);

      entrada.malhaTerreno = novaMalhaTerreno;
      entrada.malhaAgua = novaMalhaAgua;
      entrada.lodAtual = novoLod;
      entrada.lodPendente = 0;
      entrada.ultimaTrocaLodMs = agoraScan;
      entrada.precisaRestaurarDetalhesVoo = false;

      // Acomodação vertical leve SOMENTE na entrada de chunks novos distantes (nunca em trocas de LOD)
      if (!tinhaTerrenoAntes && novaMalhaTerreno && !this.modoVooAtivo && dist >= DIST_MIN_SETTLE_ENTRADA_CHUNKS) {
        novaMalhaTerreno.position.y = -OFFSET_SETTLE_ENTRADA_BLOCOS;
        entrada.settleInicioMs = agoraScan;
        entrada.settleOffsetInicial = OFFSET_SETTLE_ENTRADA_BLOCOS;
        this.chunksEmSettle.add(entrada);
      } else {
        if (novaMalhaTerreno) {
          novaMalhaTerreno.matrixAutoUpdate = false;
          novaMalhaTerreno.updateMatrix();
        }
        entrada.settleInicioMs = 0;
        entrada.settleOffsetInicial = 0;
        this.chunksEmSettle.delete(entrada);
      }

      if (entrada.pendenteProps && entrada.pendenteProps.length > 0) {
        let grupoPropsCriado: THREE.Group | undefined;
        const modoDetalheUpload: 'completo' | 'distante' = novoLod === 1 ? 'completo' : 'distante';
        if (this.criarGrupoProps) {
          const resProps = this.criarGrupoProps(
            entrada.pendenteProps,
            this.usarSombras,
            this.modoVooAtivo,
            modoDetalheUpload,
          );
          if (resProps.grupo.children.length > 0) {
            entrada.grupoProps = resProps.grupo;
            entrada.propsDisposables = resProps.disposables;
            entrada.modoArvoreAtual = 'oculto';
            entrada.modoRochaAtual = 'oculto';
            entrada.modoArbustoAtual = 'oculto';
            this.aplicarVisibilidadePropsChunk(
              entrada,
              dist,
              distsUpload,
              agoraScan,
              !tinhaTerrenoAntes,
            );
            this.grupo.add(resProps.grupo);
            this.geometriasVivas += resProps.disposables.length;
            grupoPropsCriado = resProps.grupo;
          }
        }
        // Colisões e nodos de coleta apenas em chunks LOD 1 próximos ao jogador
        if (novoLod === 1) {
          this.callbacksMundo?.aoCarregarPropsChunk?.(
            entrada.chave,
            entrada.pendenteProps,
            this.offsetMundoX,
            this.offsetMundoZ,
            grupoPropsCriado,
          );
        }
      }

      if (!this.modoVooAtivo && novoLod === 1 && entrada.dados && this.callbacksMundo?.criarGramaChunk) {
        const meshGrama = this.callbacksMundo.criarGramaChunk(
          entrada.chave,
          entrada.dados,
          seedNumUpload ^ 0x51a7c3d1,
          this.offsetMundoX,
          this.offsetMundoZ,
          this.parametros?.nivelMar ?? 0.2,
          this.parametros?.tamanhoPlanicies ?? 0.35,
          entrada.pendenteProps ?? undefined,
        );
        if (meshGrama) {
          meshGrama.visible = dist <= distsUpload.grama;
          entrada.malhaGrama = meshGrama;
          this.grupo.add(meshGrama);
          this.geometriasVivas++;
        }
      }

      if (!this.modoVooAtivo && novoLod === 1 && entrada.dados && this.callbacksMundo?.criarRecursosChunk) {
        const grupoRec = this.callbacksMundo.criarRecursosChunk(
          entrada.chave,
          entrada.dados,
          entrada.pendenteProps,
          this.offsetMundoX,
          this.offsetMundoZ,
          seedNumUpload,
          this.parametros?.nivelMar ?? 0.2,
          this.parametros?.tamanhoPlanicies ?? 0.35,
        );
        if (grupoRec) {
          grupoRec.visible = dist <= distsUpload.recursoPequeno;
          entrada.grupoRecursos = grupoRec;
          this.grupo.add(grupoRec);
        }
      }

      if (entrada.dados) {
        if (!this.minimapTilesCache.has(entrada.chave)) {
          this.minimapTilesCache.set(entrada.chave, new Uint16Array(entrada.dados.tile));
          while (this.minimapTilesCache.size > this.maxMinimapTilesCache) {
            const oldest = this.minimapTilesCache.keys().next().value;
            if (oldest === undefined) break;
            this.minimapTilesCache.delete(oldest);
          }
        }
        // Mantém `dados` apenas em LOD 1 na entrada ativa; LOD 2/4 continuam acessíveis via LRU
        if (novoLod > 1) {
          entrada.dados = null;
          entrada.bytesDados = 0;
        }
      }
      entrada.pendenteTerreno = null;
      entrada.pendenteAgua = null;
      entrada.pendenteProps = null;
      entrada.estado = 'ATIVO';
      this.filaUploadSet.delete(entrada);
      this.filaUpload.splice(idxUpload, 1);
      if (!visivel && this.chunksReservaProntosAtual > 0) this.chunksReservaProntosAtual--;
      this.versaoChunks++;
      this.chunksEnviadosGpuTotal++;
      this.amostrasUpload++;
      this.somaTempoUploadMs += performance.now() - tChunkUpload0;
      uploads++;
    }
    this.uploadsUltimoFrame = uploads;

    // 4.2. Restaura grama/recursos/props de chunks LOD 1 após sair do modo voo dentro do orçamento restante
    if (!this.modoVooAtivo && this.ctxHorizonte && performance.now() - tUploadInicio < orcamento.orcamentoMs) {
      let restauracoes = 0;
      for (const entrada of this.chunks.values()) {
        if (restauracoes >= MAX_RESTAURACOES_VOO_POR_FRAME) break;
        if (restauracoes > 0 && performance.now() - tUploadInicio >= orcamento.orcamentoMs) break;
        if (!entrada.precisaRestaurarDetalhesVoo || entrada.estado !== 'ATIVO' || entrada.lodAtual !== 1) continue;
        const dadosRef = entrada.dados ?? this.lruDados.get(entrada.chave)?.dados;
        if (!dadosRef) {
          entrada.precisaRestaurarDetalhesVoo = false;
          if (!this.emVooPorChave.has(entrada.chave) && !this.filaMap.has(entrada.chave)) {
            const dx = entrada.cx - camCx;
            const dz = entrada.cz - camCz;
            const dist = Math.hypot(dx, dz);
            const item: RequisicaoFila = {
              cx: entrada.cx,
              cz: entrada.cz,
              chave: entrada.chave,
              lod: 1,
              prioridade: calcularPrioridade(dx, dz, dist, 1, dist * dist <= raioVisivelSq),
            };
            this.fila.push(item);
            this.filaMap.set(entrada.chave, item);
          }
          continue;
        }
        const dist = Math.hypot(entrada.cx - camCx, entrada.cz - camCz);
        const paramsChunk = this.obterParametrosParaChunk(this.parametros, entrada.cx, entrada.cz);
        const planoCav = this.obterPlanoCavernas() ?? undefined;
        const lotesProps = gerarLotesPropsChunk(dadosRef, seedNumUpload, paramsChunk, planoCav);
        if (entrada.grupoProps) {
          this.removerGrupoPropsDeSettle(entrada.grupoProps);
          this.grupo.remove(entrada.grupoProps);
          entrada.grupoProps.traverse((obj) => {
            if (obj instanceof THREE.InstancedMesh) obj.dispose();
          });
          for (let k = 0; k < entrada.propsDisposables.length; k++) {
            entrada.propsDisposables[k].dispose();
            this.geometriasVivas = Math.max(0, this.geometriasVivas - 1);
          }
          entrada.grupoProps = null;
          entrada.propsDisposables = [];
          entrada.modoArvoreAtual = 'oculto';
          entrada.modoRochaAtual = 'oculto';
          entrada.modoArbustoAtual = 'oculto';
        }
        this.callbacksMundo?.aoRemoverChunk?.(entrada.chave);
        if (lotesProps.length > 0) {
          let grupoPropsCriado: THREE.Group | undefined;
          if (this.criarGrupoProps) {
            const resProps = this.criarGrupoProps(lotesProps, this.usarSombras, false, 'completo');
            if (resProps.grupo.children.length > 0) {
              entrada.grupoProps = resProps.grupo;
              entrada.propsDisposables = resProps.disposables;
              this.aplicarVisibilidadePropsChunk(entrada, dist, distsUpload, agoraScan, false);
              this.grupo.add(resProps.grupo);
              this.geometriasVivas += resProps.disposables.length;
              grupoPropsCriado = resProps.grupo;
            }
          }
          this.callbacksMundo?.aoCarregarPropsChunk?.(
            entrada.chave,
            lotesProps,
            this.offsetMundoX,
            this.offsetMundoZ,
            grupoPropsCriado,
          );
        }
        if (this.callbacksMundo?.criarGramaChunk) {
          const meshGrama = this.callbacksMundo.criarGramaChunk(
            entrada.chave,
            dadosRef,
            seedNumUpload ^ 0x51a7c3d1,
            this.offsetMundoX,
            this.offsetMundoZ,
            this.parametros.nivelMar ?? 0.2,
            this.parametros.tamanhoPlanicies ?? 0.35,
            lotesProps,
          );
          if (meshGrama) {
            meshGrama.visible = dist <= distsUpload.grama;
            entrada.malhaGrama = meshGrama;
            this.grupo.add(meshGrama);
            this.geometriasVivas++;
          }
        }
        if (this.callbacksMundo?.criarRecursosChunk) {
          const grupoRec = this.callbacksMundo.criarRecursosChunk(
            entrada.chave,
            dadosRef,
            lotesProps,
            this.offsetMundoX,
            this.offsetMundoZ,
            seedNumUpload,
            this.parametros.nivelMar ?? 0.2,
            this.parametros.tamanhoPlanicies ?? 0.35,
          );
          if (grupoRec) {
            grupoRec.visible = dist <= distsUpload.recursoPequeno;
            entrada.grupoRecursos = grupoRec;
            this.grupo.add(grupoRec);
          }
        }
        entrada.precisaRestaurarDetalhesVoo = false;
        restauracoes++;
      }
    }

    // 4.5. Atualiza acomodação vertical leve somente dos chunks atualmente em entrada (O(0) em repouso)
    if (this.chunksEmSettle.size > 0) {
      for (const entrada of this.chunksEmSettle) {
        if (!entrada.malhaTerreno) {
          entrada.settleInicioMs = 0;
          this.chunksEmSettle.delete(entrada);
          continue;
        }
        const offsetY = calcularOffsetSettleEntrada(
          agoraScan - entrada.settleInicioMs,
          DURACAO_SETTLE_ENTRADA_MS,
          entrada.settleOffsetInicial,
        );
        entrada.malhaTerreno.position.y = offsetY;
        if (offsetY === 0) {
          entrada.malhaTerreno.matrixAutoUpdate = false;
          entrada.malhaTerreno.updateMatrix();
          entrada.settleInicioMs = 0;
          this.chunksEmSettle.delete(entrada);
          this.horizonteSujo = true;
        }
      }
    }

    if (this.propsEmSettle.size > 0) {
      for (const item of this.propsEmSettle) {
        const offsetY = calcularOffsetSettleObjeto(
          agoraScan - item.inicioMs,
          DURACAO_SETTLE_OBJETOS_MS,
          item.offset,
        );
        item.obj.position.y = offsetY;
        if (offsetY === 0) {
          this.propsEmSettleObj.delete(item.obj);
          this.propsEmSettle.delete(item);
        }
      }
    }

    // 5. Atualiza cache macro e consolida a malha de horizonte (reaproveitando buffers sem alocar por upload)
    const precisaReconstruirCache =
      !this.cacheHorizonte ||
      !Number.isFinite(this.ultimoHorizonteCx) ||
      Math.hypot(camCx - this.ultimoHorizonteCx, camCz - this.ultimoHorizonteCz) >= 2;
    if (precisaReconstruirCache) {
      this.ultimoHorizonteCx = camCx;
      this.ultimoHorizonteCz = camCz;
      this.reconstruirCacheHorizonte(camCx * TAMANHO_CHUNK, camCz * TAMANHO_CHUNK);
      this.horizonteSujo = true;
    }
    if (this.versaoChunks !== this.ultimoHorizonteVersaoChunks) {
      this.ultimoHorizonteVersaoChunks = this.versaoChunks;
      this.horizonteSujo = true;
    }
    const lotePendenteTerminou = this.filaUpload.length === 0;
    const intervaloAtingido = agoraScan - this.ultimoHorizonteUpdateMs >= INTERVALO_MIN_HORIZONTE_MS;
    if (
      this.horizonteSujo &&
      (precisaReconstruirCache || this.ultimoHorizonteUpdateMs < 0 || intervaloAtingido || lotePendenteTerminou)
    ) {
      this.horizonteSujo = false;
      this.ultimoHorizonteUpdateMs = agoraScan;
      this.atualizarMalhaHorizonteVisivel(camCx, camCz);
    }
  }

  private reconstruirCacheHorizonte(centroX: number, centroZ: number): void {
    if (!this.parametros || !this.ctxHorizonte) return;
    if (this.meshPlanoFundo) {
      this.grupo.remove(this.meshPlanoFundo);
      this.meshPlanoFundo.geometry.dispose();
      this.meshPlanoFundo = null;
      this.geometriasVivas = Math.max(0, this.geometriasVivas - 1);
    }

    const ctxH = this.ctxHorizonte;
    const params = this.parametros;
    const passo = TAMANHO_CHUNK;
    const raioTiles = this.modoVooAtivo ? 880 : 720;
    const lado = Math.floor((raioTiles * 2) / passo);
    const baseX = Math.floor((centroX - raioTiles) / passo) * passo;
    const baseZ = Math.floor((centroZ - raioTiles) / passo) * passo;

    const verts = (lado + 1) * (lado + 1);
    const gridX = new Float32Array(verts);
    const gridY = new Float32Array(verts);
    const gridZ = new Float32Array(verts);
    const gridTerra = new Uint8Array(verts);
    const gridBioma = new Uint8Array(verts);

    for (let gz = 0; gz <= lado; gz++) {
      const wz = baseZ + gz * passo;
      for (let gx = 0; gx <= lado; gx++) {
        const wx = baseX + gx * passo;
        const idx = gz * (lado + 1) + gx;
        const am = amostrarBiomaRealMacro(wx, wz, ctxH, params);
        gridX[idx] = wx;
        gridY[idx] = am.ehTerra ? am.alturaBlocos : ALTURA_AGUA_MAR - 0.8;
        gridZ[idx] = wz;
        gridTerra[idx] = am.ehTerra ? 1 : 0;
        gridBioma[idx] = am.biomaDom;
      }
    }

    const totalQuads = lado * lado;
    const maxFloats = totalQuads * 18;
    const posAll = new Float32Array(maxFloats);
    const colAll = new Float32Array(maxFloats);
    const normAll = new Float32Array(maxFloats);
    const fundoPos = new Float32Array(maxFloats);
    const fundoCol = new Float32Array(maxFloats);
    const fundoNorm = new Float32Array(maxFloats);
    const quadCx = new Int32Array(totalQuads);
    const quadCz = new Int32Array(totalQuads);
    const quadEmitir = new Uint8Array(totalQuads);

    const corHoriz = new THREE.Color();
    const corFundo = new THREE.Color();
    const amostrarCentroTri = (wx: number, wz: number) =>
      amostrarBiomaRealMacro(wx, wz, ctxH, params);

    const vA: VerticeHorizonte = { x: 0, y: 0, z: 0, ehTerra: false, bioma: 8 };
    const vB: VerticeHorizonte = { x: 0, y: 0, z: 0, ehTerra: false, bioma: 8 };
    const vC: VerticeHorizonte = { x: 0, y: 0, z: 0, ehTerra: false, bioma: 8 };
    const vD: VerticeHorizonte = { x: 0, y: 0, z: 0, ehTerra: false, bioma: 8 };
    const preencherVertice = (out: VerticeHorizonte, idx: number): void => {
      out.x = gridX[idx];
      out.y = gridY[idx];
      out.z = gridZ[idx];
      out.ehTerra = gridTerra[idx] === 1;
      out.bioma = gridBioma[idx];
    };

    const baseCx = Math.round(baseX / TAMANHO_CHUNK);
    const baseCz = Math.round(baseZ / TAMANHO_CHUNK);

    for (let gz = 0; gz < lado; gz++) {
      const wz = baseZ + (gz + 0.5) * passo;
      for (let gx = 0; gx < lado; gx++) {
        const wx = baseX + (gx + 0.5) * passo;
        const q = gz * lado + gx;
        quadCx[q] = baseCx + gx;
        quadCz[q] = baseCz + gz;

        const a = gz * (lado + 1) + gx;
        const b = a + 1;
        const c = a + (lado + 1);
        const d = c + 1;

        preencherVertice(vA, a);
        preencherVertice(vB, b);
        preencherVertice(vC, c);
        preencherVertice(vD, d);

        const dentroMundo =
          wx > MUNDO_MIN_X && wx < MUNDO_MAX_X && wz > MUNDO_MIN_Z && wz < MUNDO_MAX_Z;
        const temTerraAcimaMar =
          gridY[a] >= 0 || gridY[b] >= 0 || gridY[c] >= 0 || gridY[d] >= 0;
        quadEmitir[q] = dentroMundo && temTerraAcimaMar ? 1 : 0;

        const tris = triangularQuadHorizonte(vA, vB, vC, vD, amostrarCentroTri);
        const offBase = q * 18;
        for (let t = 0; t < 2; t++) {
          const tri = tris[t];
          const off = offBase + t * 9;

          // 1. Plano de fundo contínuo abaixo de todo o mundo (sem recorte interno)
          corFundo.set(corMediaTilesPorAmostra(tri.ehTerra, tri.bioma));
          const fr = corFundo.r;
          const fg = corFundo.g;
          const fb = corFundo.b;

          fundoPos[off] = tri.v0.x;
          fundoPos[off + 1] = PLANO_FUNDO_Y;
          fundoPos[off + 2] = tri.v0.z;
          fundoPos[off + 3] = tri.v1.x;
          fundoPos[off + 4] = PLANO_FUNDO_Y;
          fundoPos[off + 5] = tri.v1.z;
          fundoPos[off + 6] = tri.v2.x;
          fundoPos[off + 7] = PLANO_FUNDO_Y;
          fundoPos[off + 8] = tri.v2.z;

          fundoCol[off] = fr;
          fundoCol[off + 1] = fg;
          fundoCol[off + 2] = fb;
          fundoCol[off + 3] = fr;
          fundoCol[off + 4] = fg;
          fundoCol[off + 5] = fb;
          fundoCol[off + 6] = fr;
          fundoCol[off + 7] = fg;
          fundoCol[off + 8] = fb;

          fundoNorm[off + 1] = 1;
          fundoNorm[off + 4] = 1;
          fundoNorm[off + 7] = 1;

          // 2. Superfície macro 3D de horizonte (cobre toda terra não coberta por chunks ativos)
          if (quadEmitir[q] === 1) {
            corHoriz.set(corExataHorizontePorAmostra(tri.ehTerra, tri.bioma));
            const hr = corHoriz.r;
            const hg = corHoriz.g;
            const hb = corHoriz.b;

            posAll[off] = tri.v0.x;
            posAll[off + 1] = tri.v0.y;
            posAll[off + 2] = tri.v0.z;
            posAll[off + 3] = tri.v1.x;
            posAll[off + 4] = tri.v1.y;
            posAll[off + 5] = tri.v1.z;
            posAll[off + 6] = tri.v2.x;
            posAll[off + 7] = tri.v2.y;
            posAll[off + 8] = tri.v2.z;

            colAll[off] = hr;
            colAll[off + 1] = hg;
            colAll[off + 2] = hb;
            colAll[off + 3] = hr;
            colAll[off + 4] = hg;
            colAll[off + 5] = hb;
            colAll[off + 6] = hr;
            colAll[off + 7] = hg;
            colAll[off + 8] = hb;

            const e1x = tri.v1.x - tri.v0.x;
            const e1y = tri.v1.y - tri.v0.y;
            const e1z = tri.v1.z - tri.v0.z;
            const e2x = tri.v2.x - tri.v0.x;
            const e2y = tri.v2.y - tri.v0.y;
            const e2z = tri.v2.z - tri.v0.z;
            let nx = e1y * e2z - e1z * e2y;
            let ny = e1z * e2x - e1x * e2z;
            let nz = e1x * e2y - e1y * e2x;
            const nLen = Math.hypot(nx, ny, nz) || 1;
            nx /= nLen;
            ny /= nLen;
            nz /= nLen;

            normAll[off] = nx;
            normAll[off + 1] = ny;
            normAll[off + 2] = nz;
            normAll[off + 3] = nx;
            normAll[off + 4] = ny;
            normAll[off + 5] = nz;
            normAll[off + 6] = nx;
            normAll[off + 7] = ny;
            normAll[off + 8] = nz;
          }
        }
      }
    }

    const geoFundo = new THREE.BufferGeometry();
    geoFundo.setAttribute('position', new THREE.BufferAttribute(fundoPos, 3));
    geoFundo.setAttribute('color', new THREE.BufferAttribute(fundoCol, 3));
    geoFundo.setAttribute('normal', new THREE.BufferAttribute(fundoNorm, 3));
    geoFundo.computeBoundingSphere();

    this.meshPlanoFundo = new THREE.Mesh(geoFundo, this.matHorizonte);
    this.meshPlanoFundo.frustumCulled = false;
    this.grupo.add(this.meshPlanoFundo);
    this.geometriasVivas++;

    const prevScratchOk = this.cacheHorizonte && this.cacheHorizonte.totalQuads === totalQuads;
    if (!prevScratchOk && this.meshHorizonte) {
      this.grupo.remove(this.meshHorizonte);
      this.meshHorizonte.geometry.dispose();
      this.meshHorizonte = null;
      this.horizonteGeo = null;
      this.horizontePosAttr = null;
      this.horizonteColAttr = null;
      this.horizonteNormAttr = null;
      this.geometriasVivas = Math.max(0, this.geometriasVivas - 1);
    }
    this.cacheHorizonte = {
      lado,
      totalQuads,
      quadCx,
      quadCz,
      quadEmitir,
      posAll,
      colAll,
      normAll,
      posScratch: prevScratchOk ? this.cacheHorizonte!.posScratch : new Float32Array(maxFloats),
      colScratch: prevScratchOk ? this.cacheHorizonte!.colScratch : new Float32Array(maxFloats),
      normScratch: prevScratchOk ? this.cacheHorizonte!.normScratch : new Float32Array(maxFloats),
    };
  }

  private atualizarMalhaHorizonteVisivel(camCx: number, camCz: number): void {
    const cache = this.cacheHorizonte;
    if (!cache) return;

    const {
      totalQuads,
      quadCx,
      quadCz,
      quadEmitir,
      posAll,
      colAll,
      normAll,
      posScratch,
      colScratch,
      normScratch,
    } = cache;
    const raioEfetivo = this.obterRaioRenderEfetivo();
    const raioCheck = Math.max(raioEfetivo + 2, 6);

    let floatCursor = 0;
    for (let q = 0; q < totalQuads; q++) {
      if (quadEmitir[q] === 0) continue;
      const cx = quadCx[q];
      const cz = quadCz[q];
      if (Math.abs(cx - camCx) <= raioCheck && Math.abs(cz - camCz) <= raioCheck) {
        const ent = this.chunks.get(chaveChunk(cx, cz));
        // Mantém o horizonte cobrindo o chunk enquanto carrega OU termina a acomodação inicial
        const ativo = Boolean(
          ent && ent.estado === 'ATIVO' && ent.malhaTerreno !== null && ent.settleInicioMs === 0,
        );
        if (
          quadHorizonteCobertoPorChunk(
            cx,
            cz,
            camCx,
            camCz,
            raioEfetivo,
            this.dentroExclusao(cx, cz),
            ativo,
          )
        ) {
          continue;
        }
      }

      const off = q * 18;
      for (let k = 0; k < 18; k++) {
        posScratch[floatCursor + k] = posAll[off + k];
        colScratch[floatCursor + k] = colAll[off + k];
        normScratch[floatCursor + k] = normAll[off + k];
      }
      floatCursor += 18;
    }

    const vertCount = floatCursor / 3;
    if (vertCount === 0) {
      if (this.meshHorizonte) {
        this.meshHorizonte.visible = false;
      }
      return;
    }

    if (!this.horizonteGeo || !this.horizontePosAttr || !this.horizonteColAttr || !this.horizonteNormAttr) {
      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(posScratch, 3);
      const colAttr = new THREE.BufferAttribute(colScratch, 3);
      const normAttr = new THREE.BufferAttribute(normScratch, 3);
      posAttr.setUsage(THREE.DynamicDrawUsage);
      colAttr.setUsage(THREE.DynamicDrawUsage);
      normAttr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', posAttr);
      geo.setAttribute('color', colAttr);
      geo.setAttribute('normal', normAttr);
      geo.setDrawRange(0, vertCount);
      this.horizonteGeo = geo;
      this.horizontePosAttr = posAttr;
      this.horizonteColAttr = colAttr;
      this.horizonteNormAttr = normAttr;
      this.meshHorizonte = new THREE.Mesh(geo, this.matHorizonte);
      this.meshHorizonte.frustumCulled = false;
      this.grupo.add(this.meshHorizonte);
      this.geometriasVivas++;
    } else {
      this.horizontePosAttr.needsUpdate = true;
      this.horizonteColAttr.needsUpdate = true;
      this.horizonteNormAttr.needsUpdate = true;
      this.horizonteGeo.setDrawRange(0, vertCount);
      if (this.meshHorizonte) {
        this.meshHorizonte.visible = true;
      }
    }
  }

  /** Consulta informações de um tile em qualquer chunk carregado no LRU/ativos. */
  obterInfoTileGlobal(gx: number, gz: number): InfoTileInspecionado | null {
    const cx = Math.floor(gx / TAMANHO_CHUNK);
    const cz = Math.floor(gz / TAMANHO_CHUNK);
    const chave = chaveChunk(cx, cz);
    const dados = this.chunks.get(chave)?.dados ?? this.lruDados.get(chave)?.dados;
    if (!dados) return null;
    const lx = gx - cx * TAMANHO_CHUNK;
    const lz = gz - cz * TAMANHO_CHUNK;
    const i = lz * TAMANHO_CHUNK + lx;
    const tDef = LISTA_TILES[dados.tile[i]];
    const bDef = LISTA_BIOMAS[dados.bioma[i]];
    return {
      x: gx,
      y: gz,
      tileId: tDef.id,
      tileNome: tDef.nome,
      tileCor: tDef.cor,
      andavel: tDef.andavel,
      ehAgua: Boolean(tDef.ehAgua || dados.tipoAgua[i] !== 0),
      tipoAgua: dados.tipoAgua[i],
      aguaLaje: dados.aguaLajes[i],
      biomaId: bDef.id,
      biomaNome: dados.tipoAgua[i] === 1 ? 'Oceano' : bDef.nome,
      biomaCor: dados.tipoAgua[i] === 1 ? tDef.cor : bDef.corMapa,
      altitude: dados.altitude[i],
      lajes: dados.lajes[i],
      elevacao: dados.elevacao[i],
      inclinacao: dados.inclinacao[i],
      temperatura: dados.temperatura[i],
      umidade: dados.umidade[i],
      vegetacao: dados.vegetacao[i],
      fertilidade: dados.fertilidade[i],
      pedregosidade: dados.pedregosidade[i],
      fluxo: dados.fluxo[i],
    };
  }

  /** Versão incremental incrementada sempre que um novo chunk entra em estado ATIVO ou é limpo. */
  obterVersaoChunks(): number {
    return this.versaoChunks;
  }

  /** Retorna o array `tile` (16×16) do chunk em coordenadas de chunk, caso esteja ativo, no LRU ou no cache do mapa. */
  obterTilesChunkGlobal(cx: number, cz: number): Uint16Array | null {
    const chave = chaveChunk(cx, cz);
    const dados = this.chunks.get(chave)?.dados ?? this.lruDados.get(chave)?.dados;
    if (dados) return dados.tile;
    return this.minimapTilesCache.get(chave) ?? null;
  }

  /**
   * Gera apenas os dados de tiles (sem malha 3D/props) para um chunk explorado fora da janela
   * e armazena no cache leve de mapa (máx. 1200 chunks), mantendo detalhes fiéis após recarregar o save.
   */
  refinarTilesChunkMinimapSobDemanda(cx: number, cz: number): boolean {
    if (!this.parametros || chunkForaDoMundo(cx, cz)) return false;
    const chave = chaveChunk(cx, cz);
    if (this.chunks.get(chave)?.dados || this.lruDados.get(chave)?.dados || this.minimapTilesCache.has(chave)) {
      return false;
    }
    if (!this.ctxHorizonte) {
      this.ctxHorizonte = criarContextoGeracaoMundo(
        this.parametros.seed,
        hashSeed(this.parametros.seed),
        this.parametros,
      );
    }
    const paramsChunk = this.obterParametrosParaChunk(this.parametros, cx, cz);
    const dados = gerarDadosChunkPuro(cx, cz, 1, paramsChunk, this.ctxHorizonte);
    this.minimapTilesCache.set(chave, new Uint16Array(dados.tile));
    while (this.minimapTilesCache.size > this.maxMinimapTilesCache) {
      const oldest = this.minimapTilesCache.keys().next().value;
      if (oldest === undefined) break;
      this.minimapTilesCache.delete(oldest);
    }
    this.versaoChunks++;
    return true;
  }

  /** Aplica uma operação nos grupos de props dos chunks atualmente carregados no streaming. */
  aplicarEmGruposProps(
    cb: (grupoProps: THREE.Group, offsetX: number, offsetZ: number, chaveChunk: string) => void,
  ): void {
    for (const c of this.chunks.values()) {
      if (c.grupoProps) {
        cb(c.grupoProps, this.offsetMundoX, this.offsetMundoZ, c.chave);
      }
    }
  }

  /**
   * Preenche um buffer RGBA 16×16 com uma prévia macro do chunk usando `amostrarBiomaRealMacro`
   * (amostragem 4×4 expandida para 16×16) para que o minimapa e o mapa expandido mostrem
   * os biomas reais de todo o mundo desde o início.
   */
  preencherRgbaMacroChunk(cx: number, cz: number, outRgba: Uint8ClampedArray): boolean {
    if (!this.ctxHorizonte || !this.parametros) return false;
    const baseX = cx * TAMANHO_CHUNK;
    const baseZ = cz * TAMANHO_CHUNK;
    const passo = 4; // 4×4 amostras cobrindo 16×16 tiles
    const cores4x4 = new Uint8Array(16 * 3);
    const c = this.corMacroTemp;

    for (let sz = 0; sz < 4; sz++) {
      const wz = baseZ + sz * passo + 2;
      for (let sx = 0; sx < 4; sx++) {
        const wx = baseX + sx * passo + 2;
        const am = amostrarBiomaRealMacro(wx, wz, this.ctxHorizonte, this.parametros);
        if (!am.ehTerra) {
          c.set('#1f5a7a');
        } else if (am.alturaBlocos >= 56) {
          c.set('#d8e2eb');
        } else if (am.alturaBlocos >= 32) {
          c.set('#6d6a7c');
        } else {
          const b = LISTA_BIOMAS[am.biomaDom];
          c.set(b ? b.corMapa : '#5a7f4c');
        }
        const fAlt = am.ehTerra ? lerp(0.84, 1.08, Math.min(1, am.alturaBlocos / 70)) : 0.92;
        const o3 = (sz * 4 + sx) * 3;
        cores4x4[o3] = Math.max(0, Math.min(255, Math.round(c.r * fAlt * 255)));
        cores4x4[o3 + 1] = Math.max(0, Math.min(255, Math.round(c.g * fAlt * 255)));
        cores4x4[o3 + 2] = Math.max(0, Math.min(255, Math.round(c.b * fAlt * 255)));
      }
    }

    for (let lz = 0; lz < TAMANHO_CHUNK; lz++) {
      const sz = lz >> 2;
      for (let lx = 0; lx < TAMANHO_CHUNK; lx++) {
        const sx = lx >> 2;
        const o3 = (sz * 4 + sx) * 3;
        const o4 = (lz * TAMANHO_CHUNK + lx) * 4;
        outRgba[o4] = cores4x4[o3];
        outRgba[o4 + 1] = cores4x4[o3 + 1];
        outRgba[o4 + 2] = cores4x4[o3 + 2];
        outRgba[o4 + 3] = 255;
      }
    }
    return true;
  }

  /**
   * Gera (uma única vez por seed) uma visão geral 512×512 RGBA de TODO o mundo
   * com os biomas reais, praias/costa, rios principais, relevo e oceano, refinada
   * progressivamente em fatias leves para abrir o Mapa Expandido sem travamentos.
   */
  obterOverviewMundoRgba(): EstadoOverviewMundo | null {
    if (!this.parametros) return null;
    if (!this.ctxHorizonte) {
      this.ctxHorizonte = criarContextoGeracaoMundo(
        this.parametros.seed,
        hashSeed(this.parametros.seed),
        this.parametros,
      );
    }
    const seedKeyBase = `${this.parametros.seed}|${this.parametros.biomaInicial ?? ''}|${this.parametros.nivelMar}|${this.parametros.numRios}`;
    this.overviewMundoCache = avancarOverviewMundoRgba(
      this.overviewMundoCache,
      seedKeyBase,
      this.ctxHorizonte,
      this.parametros,
      32,
    );
    return this.overviewMundoCache;
  }

  /** Retorna dados essenciais de um tile vizinho fora da janela inicial (para costurar física na borda). */
  obterAmostraBordaGlobal(gx: number, gz: number): {
    laje: number;
    aguaLaje: number;
    elevacao: number;
    altitude: number;
    tipoAgua: number;
    tile: number;
  } | null {
    const cx = Math.floor(gx / TAMANHO_CHUNK);
    const cz = Math.floor(gz / TAMANHO_CHUNK);
    const chave = chaveChunk(cx, cz);
    const dados = this.chunks.get(chave)?.dados ?? this.lruDados.get(chave)?.dados;
    if (!dados) return null;
    const lx = gx - cx * TAMANHO_CHUNK;
    const lz = gz - cz * TAMANHO_CHUNK;
    const i = lz * TAMANHO_CHUNK + lx;
    return {
      laje: dados.lajes[i],
      aguaLaje: dados.aguaLajes[i],
      elevacao: dados.elevacao[i],
      altitude: dados.altitude[i],
      tipoAgua: dados.tipoAgua[i],
      tile: dados.tile[i],
    };
  }

  /** Retorna a elevação em coordenadas globais de tile a partir dos chunks carregados/LRU. */
  obterElevacaoGlobal(gx: number, gz: number): number | null {
    const cx = Math.floor(gx / TAMANHO_CHUNK);
    const cz = Math.floor(gz / TAMANHO_CHUNK);
    const chave = chaveChunk(cx, cz);
    const dados = this.chunks.get(chave)?.dados ?? this.lruDados.get(chave)?.dados;
    if (!dados) return null;
    const lx = gx - cx * TAMANHO_CHUNK;
    const lz = gz - cz * TAMANHO_CHUNK;
    return dados.elevacao[lz * TAMANHO_CHUNK + lx];
  }

  /**
   * Consulta O(1) de elevação por tile (sem reconstrução de halo) para amostragem 6×6 no modo voo,
   * com fallback macro se o chunk ainda estiver em carregamento.
   */
  obterElevacaoRapidaGlobal(mundoX: number, mundoZ: number): number | null {
    const gx = Math.floor(mundoX);
    const gz = Math.floor(mundoZ);
    const elev = this.obterElevacaoGlobal(gx, gz);
    if (elev !== null) return elev;
    if (this.ctxHorizonte && this.parametros) {
      const am = amostrarEnvelopeMacro(mundoX, mundoZ, this.ctxHorizonte, this.parametros);
      return am.ehTerra ? am.alturaBlocos : ALTURA_AGUA_MAR;
    }
    return null;
  }

  /**
   * Retorna a altura exata da superfície renderizada do tile em coordenadas globais de mundo
   * (usando `calcularGeometriaTopTileHalo` + `avaliarAlturaNaSuperficie`, sem interpolar
   * atravessando penhascos ou bordas de bloco). Usa fallback macro apenas se o chunk não estiver carregado.
   */
  obterElevacaoInterpoladaGlobal(mundoX: number, mundoZ: number): number | null {
    const gx = Math.floor(mundoX);
    const gz = Math.floor(mundoZ);
    const cx = Math.floor(gx / TAMANHO_CHUNK);
    const cz = Math.floor(gz / TAMANHO_CHUNK);
    const chave = chaveChunk(cx, cz);
    const dados = this.chunks.get(chave)?.dados ?? this.lruDados.get(chave)?.dados;
    if (dados && this.parametros) {
      const lx = gx - cx * TAMANHO_CHUNK;
      const lz = gz - cz * TAMANHO_CHUNK;
      const u = mundoX - gx;
      const v = mundoZ - gz;
      const hRef = this.auxHaloAltura;
      hRef.dimHalo1 = dados.dimHalo1;
      hRef.haloLajes = dados.haloLajes;
      hRef.haloAguaLajes = dados.haloAguaLajes;
      hRef.haloElevacao = dados.haloElevacao;
      hRef.haloAltitude = dados.haloAltitude;
      hRef.haloTipoAgua = dados.haloTipoAgua;
      hRef.haloTile = dados.haloTile;
      hRef.nivelMar = this.parametros.nivelMar;
      hRef.tamanhoPlanicies = this.parametros.tamanhoPlanicies;
      calcularGeometriaTopTileHalo(hRef, lx, lz, this.auxGeoAltura, ALTURA_LAJE);
      return avaliarAlturaNaSuperficie(this.auxGeoAltura, u, v);
    }
    if (this.ctxHorizonte && this.parametros) {
      const am = amostrarEnvelopeMacro(mundoX, mundoZ, this.ctxHorizonte, this.parametros);
      return am.ehTerra ? am.alturaBlocos : ALTURA_AGUA_MAR;
    }
    return null;
  }

  /** Retorna true se a coordenada global estiver em terra ou até 500 tiles da costa mais próxima. */
  estaDentroLimiteOceanoCosta(mundoX: number, mundoZ: number): boolean {
    if (!this.ctxHorizonte || !this.parametros) return true;
    const todasMassas = this.ctxHorizonte.cacheMacro.mundoContinente.todasMassas;
    return verificarLimiteOceanoCosta(
      todasMassas,
      this.ctxHorizonte.ctxIlhas,
      mundoX,
      mundoZ,
      this.parametros.escalaRuido,
      this.parametros.nivelMar,
      DISTANCIA_MAX_OCEANO_COSTA,
    );
  }

  private obterParametrosParaChunk(
    params: ParametrosGeracao,
    cx: number,
    cz: number,
  ): ParametrosGeracao {
    const zonas = params.zonasAplanadas;
    const cidades = params.zonasCidadeNivelada;
    const segmentosEstrada = this.planoEstradas?.segmentosPorChunk.get(`${cx},${cz}`);
    if ((!zonas || zonas.length === 0) && (!cidades || cidades.length === 0)) {
      return segmentosEstrada && segmentosEstrada.length > 0
        ? { ...params, segmentosEstrada }
        : params;
    }

    const minX = cx * TAMANHO_CHUNK;
    const maxX = minX + TAMANHO_CHUNK;
    const minZ = cz * TAMANHO_CHUNK;
    const maxZ = minZ + TAMANHO_CHUNK;

    let filtradas: ZonaAplanamento[] | null = null;
    let todosBatemZonas = true;
    if (zonas && zonas.length > 0) {
      for (let i = 0; i < zonas.length; i++) {
        const z = zonas[i];
        const alcance = z.raioPlano + z.raioTransicao + 24;
        const intercepta =
          z.mundoX + alcance >= minX &&
          z.mundoX - alcance <= maxX &&
          z.mundoZ + alcance >= minZ &&
          z.mundoZ - alcance <= maxZ;
        if (intercepta) {
          if (filtradas) filtradas.push(z);
        } else {
          if (!filtradas) {
            filtradas = zonas.slice(0, i);
          }
          todosBatemZonas = false;
        }
      }
    }

    let cidadesFiltradas: ZonaCidadeNivelada[] | null = null;
    let todosBatemCidades = true;
    if (cidades && cidades.length > 0) {
      for (let i = 0; i < cidades.length; i++) {
        const c = cidades[i];
        const intercepta =
          c.origemX + c.largura + 4 >= minX &&
          c.origemX - 4 <= maxX &&
          c.origemZ + c.altura + 4 >= minZ &&
          c.origemZ - 4 <= maxZ;
        if (intercepta) {
          if (cidadesFiltradas) cidadesFiltradas.push(c);
        } else {
          if (!cidadesFiltradas) {
            cidadesFiltradas = cidades.slice(0, i);
          }
          todosBatemCidades = false;
        }
      }
    }

    if (todosBatemZonas && todosBatemCidades && (!segmentosEstrada || segmentosEstrada.length === 0)) {
      return params;
    }
    return {
      ...params,
      zonasAplanadas: todosBatemZonas
        ? zonas
        : filtradas && filtradas.length > 0
          ? filtradas
          : undefined,
      zonasCidadeNivelada: todosBatemCidades
        ? cidades
        : cidadesFiltradas && cidadesFiltradas.length > 0
          ? cidadesFiltradas
          : undefined,
      segmentosEstrada: segmentosEstrada && segmentosEstrada.length > 0 ? segmentosEstrada : undefined,
    };
  }

  private cancelarPlanejamentoEstradas(): void {
    this.reqEstradasSeq++;
    if (this.estradaWorkerAtivo) {
      try {
        this.estradaWorkerAtivo.terminate();
      } catch {
        // ignora erro ao encerrar worker dedicado
      }
      this.estradaWorkerAtivo = null;
    }
    if (this.estradaFallbackTimer !== null) {
      window.clearTimeout(this.estradaFallbackTimer);
      this.estradaFallbackTimer = null;
    }
  }

  obterPlanoEstradas(): PlanoEstradasMundo | null {
    return this.planoEstradas;
  }

  /**
   * Calcula o plano completo de estradas uma vez por semente fora da thread principal (Web Worker)
   * e re-carimba os chunks já carregados/em cache que interceptam as estradas.
   */
  planejarEstradasOffMainThread(
    entrada: EntradaRequisicaoEstradas,
    aoConcluir: (
      plano: PlanoEstradasMundo,
      chunksRegenerados: Array<{ cx: number; cz: number; dados: DadosChunkPuro }>,
      relatorioZonasPerigo?: RelatorioZonasPerigo,
    ) => void,
  ): void {
    this.cancelarPlanejamentoEstradas();
    const reqId = ++this.reqEstradasSeq;
    const seedSnap = entrada.parametros.seed;

    const finalizar = (
      serializado: PlanoEstradasSerializado,
      relatorioZonasPerigo?: RelatorioZonasPerigo,
    ) => {
      if (this.destruido || reqId !== this.reqEstradasSeq || seedSnap !== this.seedAtual) {
        return;
      }
      const segmentosPorChunk = indexarPlanoEstradasPorChunk(serializado);
      const grafoStub =
        this.ctxHorizonte && this.parametros
          ? planejarGrafoEstradasMundo(this.parametros, entrada.vilas, entrada.cidades, this.ctxHorizonte)
          : { lugares: [], arestas: [], componentesTerraDistintos: 1 };
      const planoCompleto: PlanoEstradasMundo = {
        ...serializado,
        lugares: grafoStub.lugares,
        arestas: grafoStub.arestas,
        segmentosPorChunk,
      };
      const regenerados = this.aplicarPlanoEstradas(planoCompleto);
      aoConcluir(planoCompleto, regenerados, relatorioZonasPerigo);
    };

    const executarFallbackSync = () => {
      const serializado = executarPlanejamentoEstradasSerializado(entrada, this.ctxHorizonte ?? undefined);
      const zpCfg = entrada.zonasPerigo;
      const relatorio = zpCfg
        ? gerarZonasPerigoComRelatorio({
            parametros: entrada.parametros,
            spawnX: zpCfg.spawnX,
            spawnZ: zpCfg.spawnZ,
            vilas: zpCfg.vilas,
            estruturas: zpCfg.estruturas,
            estradas: serializado.estradas,
            ehTerraSeca: this.ctxHorizonte
              ? criarAmostradorSecoComContexto(this.ctxHorizonte, entrada.parametros)
              : undefined,
          })
        : undefined;
      finalizar(serializado, relatorio);
    };

    if (typeof Worker !== 'undefined') {
      try {
        const worker = new GeradorMundoWorker();
        this.estradaWorkerAtivo = worker;
        worker.onmessage = (ev: MessageEvent<MensagemDoWorker>) => {
          const msg = ev.data;
          if (msg.tipo === 'estradasProntas' && msg.idRequisicao === reqId) {
            try {
              worker.terminate();
            } catch {
              // ignora
            }
            if (this.estradaWorkerAtivo === worker) this.estradaWorkerAtivo = null;
            finalizar(msg.plano, msg.relatorioZonasPerigo);
          } else if (msg.tipo === 'erro' && msg.idRequisicao === reqId) {
            try {
              worker.terminate();
            } catch {
              // ignora
            }
            if (this.estradaWorkerAtivo === worker) this.estradaWorkerAtivo = null;
            console.warn('[StreamingMundo] Falha no worker de estradas:', msg.mensagem);
          }
        };
        worker.onerror = () => {
          try {
            worker.terminate();
          } catch {
            // ignora
          }
          if (this.estradaWorkerAtivo === worker) this.estradaWorkerAtivo = null;
          if (!this.destruido && reqId === this.reqEstradasSeq) {
            this.estradaFallbackTimer = window.setTimeout(() => {
              this.estradaFallbackTimer = null;
              if (this.destruido || reqId !== this.reqEstradasSeq) return;
              executarFallbackSync();
            }, 0);
          }
        };
        const msgReq: MensagemParaWorker = {
          tipo: 'planejarEstradas',
          idRequisicao: reqId,
          entrada,
        };
        worker.postMessage(msgReq);
        return;
      } catch {
        this.estradaWorkerAtivo = null;
      }
    }

    this.estradaFallbackTimer = window.setTimeout(() => {
      this.estradaFallbackTimer = null;
      if (this.destruido || reqId !== this.reqEstradasSeq) return;
      executarFallbackSync();
    }, 0);
  }

  private aplicarPlanoEstradas(
    plano: PlanoEstradasMundo,
  ): Array<{ cx: number; cz: number; dados: DadosChunkPuro }> {
    this.planoEstradas = plano;
    const regenerados: Array<{ cx: number; cz: number; dados: DadosChunkPuro }> = [];
    if (!this.parametros) return regenerados;

    // Remove do cache LRU / minimapa qualquer chunk interceptado por estrada
    for (const chave of plano.segmentosPorChunk.keys()) {
      this.minimapTilesCache.delete(chave);
      const lru = this.lruDados.get(chave);
      if (lru) {
        this.bytesLruTotal = Math.max(0, this.bytesLruTotal - lru.bytes);
        this.lruDados.delete(chave);
      }
      const emVooId = this.emVooPorChave.get(chave);
      if (emVooId !== undefined) {
        this.emVoo.delete(emVooId);
        this.emVooPorChave.delete(chave);
      }
    }

    // Regenera imediatamente os chunks já carregados/ativos ao redor do jogador que interceptam estradas
    const seedSnap = this.seedAtual;
    for (const [chave, c] of this.chunks.entries()) {
      if (!plano.segmentosPorChunk.has(chave)) continue;
      if (c.estado === 'DESCARREGANDO') continue;
      const res = gerarChunk(
        c.cx,
        c.cz,
        seedSnap,
        1,
        this.obterParametrosParaChunk(this.parametros, c.cx, c.cz),
        this.ctxHorizonte ?? undefined,
      );
      this.aplicarChunkRegeneradoPreservandoMalha(c.cx, c.cz, res);
      regenerados.push({ cx: c.cx, cz: c.cz, dados: res.dados });
    }

    this.limparCacheWorkers();
    this.versaoChunks++;
    void tracarESuavizarTodasEstradas;
    void (0 as unknown as SegmentoEstradaLocal);
    return regenerados;
  }

  /** Retorna o plano determinístico de cavernas da seed atual (gerado uma única vez e em cache). */
  obterPlanoCavernas(): PlanoCavernasMundo | null {
    if (!this.ctxHorizonte || !this.parametros) return null;
    return obterPlanoCavernasMundo(this.ctxHorizonte, this.parametros);
  }

  /** Consulta espacial 3D O(1) da caverna em coordenadas globais de mundo `(wx, footY, wz)`. */
  consultarCavernaGlobal(
    wx: number,
    footY: number,
    wz: number,
  ): ResultadoConsultaCaverna3D | null {
    const plano = this.obterPlanoCavernas();
    if (!plano) return null;
    return consultarCavernaEmMundo(plano, wx, footY, wz);
  }

  /** Resolve colisão horizontal contra paredes rochosas e teto baixo da caverna em coordenadas de mundo. */
  resolverMovimentoCavernaGlobal(
    candX: number,
    candZ: number,
    oldX: number,
    oldZ: number,
    footY: number,
    alturaEntidade: number,
    raioEntidade: number,
  ): [number, number] {
    const plano = this.obterPlanoCavernas();
    if (!plano) return [candX, candZ];
    return resolverMovimentoHorizontalCaverna(
      plano,
      candX,
      candZ,
      oldX,
      oldZ,
      footY,
      alturaEntidade,
      raioEntidade,
    );
  }

  /**
   * Amostragem unificada de mundo em uma única consulta de chunk (altura, água e bioma),
   * reutilizando um objeto temporário para evitar alocações por frame.
   */
  obterAmostraMundoGlobal(mundoX: number, mundoZ: number): {
    altura: number;
    ehAgua: boolean;
    tipoAgua: number;
    aguaLaje: number;
    biomaId: string;
    tileId: string;
  } | null {
    const gx = Math.floor(mundoX);
    const gz = Math.floor(mundoZ);
    const cx = Math.floor(gx / TAMANHO_CHUNK);
    const cz = Math.floor(gz / TAMANHO_CHUNK);
    const chave = chaveChunk(cx, cz);
    const dados = this.chunks.get(chave)?.dados ?? this.lruDados.get(chave)?.dados;
    if (!dados || !this.parametros) return null;

    const lx = gx - cx * TAMANHO_CHUNK;
    const lz = gz - cz * TAMANHO_CHUNK;
    const idx = lz * TAMANHO_CHUNK + lx;
    const u = mundoX - gx;
    const v = mundoZ - gz;

    const hRef = this.auxHaloAltura;
    hRef.dimHalo1 = dados.dimHalo1;
    hRef.haloLajes = dados.haloLajes;
    hRef.haloAguaLajes = dados.haloAguaLajes;
    hRef.haloElevacao = dados.haloElevacao;
    hRef.haloAltitude = dados.haloAltitude;
    hRef.haloTipoAgua = dados.haloTipoAgua;
    hRef.haloTile = dados.haloTile;
    hRef.nivelMar = this.parametros.nivelMar;
    hRef.tamanhoPlanicies = this.parametros.tamanhoPlanicies;
    calcularGeometriaTopTileHalo(hRef, lx, lz, this.auxGeoAltura, ALTURA_LAJE);

    const altura = avaliarAlturaNaSuperficie(this.auxGeoAltura, u, v);
    if (!Number.isFinite(altura)) return null;

    const tDef = LISTA_TILES[dados.tile[idx]];
    const bDef = LISTA_BIOMAS[dados.bioma[idx]];
    const ta = dados.tipoAgua[idx];
    const out = this.auxAmostraMundo;
    out.altura = altura;
    out.ehAgua = Boolean(tDef?.ehAgua || ta !== 0);
    out.tipoAgua = ta;
    out.aguaLaje = dados.aguaLajes[idx];
    out.biomaId = bDef?.id ?? 'planicie';
    out.tileId = tDef?.id ?? 'grama_baixa';
    return out;
  }

  /**
   * Verifica deterministicamente se `(mundoX, mundoZ)` está em campo aberto e terra firme
   * (longe de oceano, rios e encostas íngremes), funcionando inclusive a >1000 blocos em chunks não carregados.
   */
  ehCampoAbertoSecoGlobal(mundoX: number, mundoZ: number): boolean {
    if (!this.parametros) return true;
    if (!this.ctxHorizonte) {
      this.ctxHorizonte = criarContextoGeracaoMundo(
        this.parametros.seed,
        hashSeed(this.parametros.seed),
        this.parametros,
      );
      this.amostradorCampoAberto = null;
    }
    if (!this.amostradorCampoAberto) {
      this.amostradorCampoAberto = criarAmostradorCampoAbertoComContexto(
        this.ctxHorizonte,
        this.parametros,
      );
    }
    return this.amostradorCampoAberto(mundoX, mundoZ);
  }

  obterTelemetria(): TelemetriaStreaming {
    let ativos = 0;
    for (const c of this.chunks.values()) {
      if (c.estado === 'ATIVO') ativos++;
    }
    const inv = this.amostrasTempo > 0 ? 1 / this.amostrasTempo : 0;
    const invUpload = this.amostrasUpload > 0 ? 1 / this.amostrasUpload : 0;
    const tempoMedioGeracao = Number((this.somaTempoMs * inv).toFixed(2));
    return {
      chunksAtivos: ativos,
      chunksGerando: this.emVoo.size,
      chunksFila: this.fila.length,
      chunksFilaGeracao: this.fila.length,
      chunksFilaUpload: this.filaUpload.length,
      chunksReservaProntos: this.chunksReservaProntosAtual,
      chunksGeradosTotal: this.chunksGeradosTotal,
      chunksEnviadosGpuTotal: this.chunksEnviadosGpuTotal,
      chunksReaproveitadosTotal: this.chunksReaproveitadosTotal,
      tarefasCanceladasTotal: this.tarefasCanceladasTotal,
      uploadsUltimoFrame: this.uploadsUltimoFrame,
      tempoMedioGeracaoMs: tempoMedioGeracao,
      tempoMedioUploadMs: Number((this.somaTempoUploadMs * invUpload).toFixed(2)),
      orcamentoUploadMsAtual: Number(this.orcamentoUploadMsAtual.toFixed(2)),
      maxUploadsFrameAtual: this.maxUploadsFrameAtual,
      fpsEstimado: Math.round(this.fpsEstimado),
      chunksLru: this.lruDados.size,
      memoriaLruMb: Number((this.bytesLruTotal / (1024 * 1024)).toFixed(2)),
      geometriasVivas: this.geometriasVivas,
      tempoMedioChunkMs: tempoMedioGeracao,
      histogramaDelta: Array.from(this.histogramaDelta),
      bordasTerra: this.bordasTerra,
      bordasBarranco: this.bordasBarranco,
      tilesAlteradosAbertura: this.tilesAlteradosAbertura,
      tilesAlteradosEsbeltez: this.tilesAlteradosEsbeltez,
      tilesAlteradosEspigao: this.tilesAlteradosEspigao,
      temposEtapas: {
        macroMs: Number((this.somaEtapas.macroMs * inv).toFixed(2)),
        biomasMs: Number((this.somaEtapas.biomasMs * inv).toFixed(2)),
        envelopeMs: Number((this.somaEtapas.envelopeMs * inv).toFixed(2)),
        alturaMs: Number((this.somaEtapas.alturaMs * inv).toFixed(2)),
        aguaMs: Number((this.somaEtapas.aguaMs * inv).toFixed(2)),
        tilesMs: Number((this.somaEtapas.tilesMs * inv).toFixed(2)),
        posProcMs: Number((this.somaEtapas.posProcMs * inv).toFixed(2)),
        malhaMs: Number((this.somaEtapas.malhaMs * inv).toFixed(2)),
        propsMs: Number((this.somaEtapas.propsMs * inv).toFixed(2)),
        totalMs: Number((this.somaEtapas.totalMs * inv).toFixed(2)),
      },
    };
  }

  dispose(): void {
    this.destruido = true;
    this.limparTudo();
    for (const w of this.workers) {
      try {
        w.terminate();
      } catch {
        // ignora erro ao encerrar worker
      }
    }
    this.workers.length = 0;
    this.workerMorto.length = 0;
    this.workerOcupado.length = 0;
    this.workerReqId.length = 0;
    this.matHorizonte.dispose();
  }
}
