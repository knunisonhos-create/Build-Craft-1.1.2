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
import { gerarDadosChunkPuro, type ContextoGeracaoMundo } from '../gen/mundo/alturaChunk';
import { estaDentroLimiteOceanoCosta as verificarLimiteOceanoCosta } from '../gen/mundo/ilhas';
import { carregarEdicoesChunk } from '../mundo/edicoesIndexedDB';
import { avancarOverviewMundoRgba, type EstadoOverviewMundo } from '../ui/mapaTerrenoLogica';
import { calcularRaioRenderEfetivo } from './vooLogica';
import {
  RAIO_HORIZONTE_PADRAO,
  limitarRaioChunks,
  limitarRaioHorizonteChunks,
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
  type ModificadoresVisibilidadeObjetos,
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
  calcularJanelaReusoCacheHorizonte,
  calcularLimitesLod,
  calcularLodAlvoComHisterese,
  calcularMargemRecenterHorizonte,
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
  type EstadoChunk,
  type InfoTileInspecionado,
  type LotePropInstancias,
  type MensagemDoWorker,
  type MensagemParaWorker,
  type ParametrosGeracao,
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
  raioHorizonteChunks: number;
  horizonteReconstrucoes: number;
  horizonteReusos: number;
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

interface CacheGradeHorizonte {
  passoTiles: number;
  passoChunks: number;
  lado: number;
  baseCelX: number;
  baseCelZ: number;
  yBias: number;
  totalQuads: number;
  quadEmitir: Uint8Array;
  quadEmitirAlt: Uint8Array;
  quadCentroX: Float32Array;
  quadCentroXAlt: Float32Array;
  quadCentroZ: Float32Array;
  quadCentroZAlt: Float32Array;
  gridX: Float32Array;
  gridY: Float32Array;
  gridZ: Float32Array;
  gridTerra: Uint8Array;
  gridBioma: Uint8Array;
  gridXAlt: Float32Array;
  gridYAlt: Float32Array;
  gridZAlt: Float32Array;
  gridTerraAlt: Uint8Array;
  gridBiomaAlt: Uint8Array;
  posAll: Float32Array;
  colAll: Float32Array;
  normAll: Float32Array;
  posAllAlt: Float32Array;
  colAllAlt: Float32Array;
  normAllAlt: Float32Array;
  posScratch: Float32Array;
  colScratch: Float32Array;
  normScratch: Float32Array;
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
  private meshHorizonteExt: THREE.Mesh | null = null;
  private meshPlanoFundo: THREE.Mesh | null = null;
  private planoFundoGeo: THREE.BufferGeometry | null = null;
  private planoFundoPosAttr: THREE.BufferAttribute | null = null;
  private planoFundoColAttr: THREE.BufferAttribute | null = null;
  private planoFundoNormAttr: THREE.BufferAttribute | null = null;
  private matHorizonte: THREE.MeshStandardMaterial;

  private readonly matTerreno: THREE.MeshStandardMaterial;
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
      this.ultimoHorizonteExtCx = Number.NaN;
      this.ultimoHorizonteExtCz = Number.NaN;
      this.forcarVisibilidadeSujo = true;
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
  private overviewMundoCache: EstadoOverviewMundo | null = null;
  private ultimoHorizonteCx = Number.NaN;
  private ultimoHorizonteCz = Number.NaN;
  private ultimoHorizonteExtCx = Number.NaN;
  private ultimoHorizonteExtCz = Number.NaN;
  private ultimoHorizonteVersaoChunks = -1;
  private ultimoHorizonteUpdateMs = -1000;
  private horizonteSujo = false;
  private horizonteGeo: THREE.BufferGeometry | null = null;
  private horizontePosAttr: THREE.BufferAttribute | null = null;
  private horizonteColAttr: THREE.BufferAttribute | null = null;
  private horizonteNormAttr: THREE.BufferAttribute | null = null;
  private horizonteExtGeo: THREE.BufferGeometry | null = null;
  private horizonteExtPosAttr: THREE.BufferAttribute | null = null;
  private horizonteExtColAttr: THREE.BufferAttribute | null = null;
  private horizonteExtNormAttr: THREE.BufferAttribute | null = null;
  private readonly chunksEmSettle = new Set<EntradaChunk>();
  private cacheHorizonte: CacheGradeHorizonte | null = null;
  private cacheHorizonteExt: CacheGradeHorizonte | null = null;
  private fundoPosBuf: Float32Array | null = null;
  private fundoColBuf: Float32Array | null = null;
  private fundoNormBuf: Float32Array | null = null;
  private raioHorizonteChunks = RAIO_HORIZONTE_PADRAO;
  private horizonteReconstrucoes = 0;
  private horizonteReusos = 0;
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
  private raioRender = 15;
  private uploadsPorFrame = 2;
  private usarSombras = false;
  private escalaGrandes = 1.0;
  private escalaPequenos = 1.0;
  private escalaGrama = 1.0;
  private sombrasPermitidas = true;
  private permitirUploadReserva = true;
  private reduzirTarefasSecundarias = false;
  private forcarVisibilidadeSujo = false;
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
    matTerreno: THREE.MeshStandardMaterial,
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
    this.matHorizonte = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.16,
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
    this.raioRender = limitarRaioChunks(parametros.raioRenderChunks ?? 15);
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
      this.overviewMundoCache = null;
      this.ultimoHorizonteCx = Number.NaN;
      this.ultimoHorizonteCz = Number.NaN;
      this.ultimoHorizonteExtCx = Number.NaN;
      this.ultimoHorizonteExtCz = Number.NaN;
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

  definirAlcanceHorizonte(raioHorizonteChunks: number): void {
    const novo = limitarRaioHorizonteChunks(raioHorizonteChunks, this.modoVooAtivo);
    if (novo !== this.raioHorizonteChunks) {
      this.raioHorizonteChunks = novo;
      this.horizonteSujo = true;
    }
  }

  definirPerfilAdaptativo(perfil: {
    escalaGrandes?: number;
    escalaPequenos?: number;
    escalaGrama?: number;
    sombrasPermitidas?: boolean;
    permitirUploadReserva?: boolean;
    reduzirTarefasSecundarias?: boolean;
  }): void {
    let mudouVis = false;
    if (perfil.escalaGrandes !== undefined && Math.abs(perfil.escalaGrandes - this.escalaGrandes) > 0.01) {
      this.escalaGrandes = perfil.escalaGrandes;
      mudouVis = true;
    }
    if (perfil.escalaPequenos !== undefined && Math.abs(perfil.escalaPequenos - this.escalaPequenos) > 0.01) {
      this.escalaPequenos = perfil.escalaPequenos;
      mudouVis = true;
    }
    if (perfil.escalaGrama !== undefined && Math.abs(perfil.escalaGrama - this.escalaGrama) > 0.01) {
      this.escalaGrama = perfil.escalaGrama;
      mudouVis = true;
    }
    if (perfil.sombrasPermitidas !== undefined && perfil.sombrasPermitidas !== this.sombrasPermitidas) {
      this.sombrasPermitidas = perfil.sombrasPermitidas;
      const sombrasEfetivas = this.usarSombras && this.sombrasPermitidas;
      for (const c of this.chunks.values()) {
        if (c.malhaTerreno) c.malhaTerreno.castShadow = sombrasEfetivas && c.lodAtual === 1;
      }
      mudouVis = true;
    }
    if (perfil.permitirUploadReserva !== undefined) {
      this.permitirUploadReserva = perfil.permitirUploadReserva;
    }
    if (perfil.reduzirTarefasSecundarias !== undefined) {
      this.reduzirTarefasSecundarias = perfil.reduzirTarefasSecundarias;
    }
    if (mudouVis) {
      this.forcarVisibilidadeSujo = true;
    }
  }

  private obterModificadoresVisibilidade(): ModificadoresVisibilidadeObjetos {
    return {
      escalaGrandes: this.escalaGrandes,
      escalaPequenos: this.escalaPequenos,
      escalaGrama: this.escalaGrama,
      sombrasAtivas: this.usarSombras && this.sombrasPermitidas,
    };
  }

  definirParametrosStreaming(raioRenderChunks: number, uploadsPorFrame: number, usarSombras: boolean): void {
    const novoRaio = limitarRaioChunks(raioRenderChunks);
    if (novoRaio !== this.raioRender) {
      this.raioRender = novoRaio;
      this.ultimoCamCx = Number.NaN;
      this.ultimoCamCz = Number.NaN;
      this.forcarVisibilidadeSujo = true;
    }
    this.uploadsPorFrame = Math.max(1, Math.min(8, Math.round(uploadsPorFrame)));
    if (usarSombras !== this.usarSombras) {
      this.forcarVisibilidadeSujo = true;
    }
    this.usarSombras = usarSombras;
    this.ultimoHorizonteVersaoChunks = -1;
    const sombrasEfetivas = usarSombras && this.sombrasPermitidas;
    for (const c of this.chunks.values()) {
      if (c.malhaTerreno) c.malhaTerreno.castShadow = sombrasEfetivas && c.lodAtual === 1;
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
    this.ultimoHorizonteExtCx = Number.NaN;
    this.ultimoHorizonteExtCz = Number.NaN;
    this.ultimoHorizonteVersaoChunks = -1;
    this.ultimoHorizonteUpdateMs = -1000;
    this.horizonteSujo = false;
    this.cacheHorizonte = null;
    this.cacheHorizonteExt = null;
    this.fundoPosBuf = null;
    this.fundoColBuf = null;
    this.fundoNormBuf = null;
    this.overviewMundoCache = null;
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
    if (this.meshHorizonteExt) {
      this.grupo.remove(this.meshHorizonteExt);
      this.meshHorizonteExt.geometry.dispose();
      this.meshHorizonteExt = null;
      this.geometriasVivas = Math.max(0, this.geometriasVivas - 1);
    }
    this.horizonteExtGeo = null;
    this.horizonteExtPosAttr = null;
    this.horizonteExtColAttr = null;
    this.horizonteExtNormAttr = null;
    if (this.meshPlanoFundo) {
      this.grupo.remove(this.meshPlanoFundo);
      this.meshPlanoFundo.geometry.dispose();
      this.meshPlanoFundo = null;
      this.geometriasVivas = Math.max(0, this.geometriasVivas - 1);
    }
    this.planoFundoGeo = null;
    this.planoFundoPosAttr = null;
    this.planoFundoColAttr = null;
    this.planoFundoNormAttr = null;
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
    this.horizonteReconstrucoes = 0;
    this.horizonteReusos = 0;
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
    const novoModoArbusto: ModoPropChunk =
      this.modoVooAtivo || !temDetalhe
        ? 'oculto'
        : avaliarModoPropChunk(dist, entrada.modoArbustoAtual, dists.arbustoDetalhe, dists.arbusto);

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

    const sombrasEfetivas = this.usarSombras && this.sombrasPermitidas;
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
            sombrasEfetivas &&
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
            sombrasEfetivas &&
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
            sombrasEfetivas &&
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
      {
        permitirReserva: this.permitirUploadReserva,
        reduzirSecundarias: this.reduzirTarefasSecundarias,
      },
    );
    this.orcamentoUploadMsAtual = orcamento.orcamentoMs;
    this.maxUploadsFrameAtual = orcamento.maxUploads;

    const intervaloScan = pred.emMovimentoRapido || giroBruscoAtivo
      ? INTERVALO_SCAN_MOVIMENTO_RAPIDO_MS
      : this.modoVooAtivo
        ? 220
        : 160;
    const executarScanGrade =
      recalcularFila || this.forcarVisibilidadeSujo || agoraScan - this.ultimoScanMs >= intervaloScan;

    if (executarScanGrade) {
      this.ultimoScanMs = agoraScan;
      this.forcarVisibilidadeSujo = false;

      // 1. Agenda chunks ausentes ou que mudaram de LOD dentro do raio visível + pequena reserva,
      //    usando centro de prefetch deslocado pela velocidade para preparar terreno antes de entrar na visão
      const { limLod1, limLod2 } = calcularLimitesLod(this.raioRender, raioEfetivo, this.modoVooAtivo);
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

      const modVis = this.obterModificadoresVisibilidade();
      const distsVis = calcularDistanciasVisibilidadeObjetos(raioEfetivo, this.modoVooAtivo, modVis);
      const sombrasEfetivasScan = this.usarSombras && this.sombrasPermitidas;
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
        if (entrada.malhaTerreno) {
          entrada.malhaTerreno.visible = true;
          entrada.malhaTerreno.castShadow = sombrasEfetivasScan && entrada.lodAtual === 1;
        }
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
      this.obterModificadoresVisibilidade(),
    );
    const sombrasEfetivasUpload = this.usarSombras && this.sombrasPermitidas;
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
        novaMalhaTerreno.castShadow = sombrasEfetivasUpload && novoLod === 1;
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
            sombrasEfetivasUpload,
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
    const maxRestauracoes = this.reduzirTarefasSecundarias ? 1 : MAX_RESTAURACOES_VOO_POR_FRAME;
    if (!this.modoVooAtivo && this.ctxHorizonte && performance.now() - tUploadInicio < orcamento.orcamentoMs) {
      let restauracoes = 0;
      for (const entrada of this.chunks.values()) {
        if (restauracoes >= maxRestauracoes) break;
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
        const lotesProps = gerarLotesPropsChunk(dadosRef, seedNumUpload, paramsChunk);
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
            const resProps = this.criarGrupoProps(lotesProps, sombrasEfetivasUpload, false, 'completo');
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

    // 5. Atualiza cache macro em duas camadas (16m interno + 32m externo até raioHorizonteChunks)
    //    com reuso por janela deslizante e plano de fundo simplificado (64m)
    const margemRecenterInterno = calcularMargemRecenterHorizonte(36, Math.min(28, raioEfetivo));
    const precisaAtualizarInterno =
      !this.cacheHorizonte ||
      !Number.isFinite(this.ultimoHorizonteCx) ||
      Math.hypot(camCx - this.ultimoHorizonteCx, camCz - this.ultimoHorizonteCz) >= margemRecenterInterno;
    if (precisaAtualizarInterno) {
      this.ultimoHorizonteCx = camCx;
      this.ultimoHorizonteCz = camCz;
      this.cacheHorizonte = this.atualizarOuCriarCacheHorizonte(
        this.cacheHorizonte,
        camCx * TAMANHO_CHUNK,
        camCz * TAMANHO_CHUNK,
        TAMANHO_CHUNK,
        1,
        36,
        -0.22,
      );
      this.horizonteSujo = true;
    }

    const margemRecenterExterno = calcularMargemRecenterHorizonte(96, this.raioHorizonteChunks);
    const precisaAtualizarExterno =
      !this.cacheHorizonteExt ||
      !Number.isFinite(this.ultimoHorizonteExtCx) ||
      Math.hypot(camCx - this.ultimoHorizonteExtCx, camCz - this.ultimoHorizonteExtCz) >= margemRecenterExterno;
    if (precisaAtualizarExterno) {
      this.ultimoHorizonteExtCx = camCx;
      this.ultimoHorizonteExtCz = camCz;
      this.cacheHorizonteExt = this.atualizarOuCriarCacheHorizonte(
        this.cacheHorizonteExt,
        camCx * TAMANHO_CHUNK,
        camCz * TAMANHO_CHUNK,
        TAMANHO_CHUNK * 2,
        2,
        96,
        -0.52,
      );
      this.atualizarPlanoFundoPorCacheExterno(this.cacheHorizonteExt);
      this.horizonteSujo = true;
    }

    if (this.versaoChunks !== this.ultimoHorizonteVersaoChunks) {
      this.ultimoHorizonteVersaoChunks = this.versaoChunks;
      this.horizonteSujo = true;
    }
    const lotePendenteTerminou = this.filaUpload.length === 0;
    const intervaloMinHoriz = this.reduzirTarefasSecundarias
      ? INTERVALO_MIN_HORIZONTE_MS * 1.6
      : INTERVALO_MIN_HORIZONTE_MS;
    const intervaloAtingido = agoraScan - this.ultimoHorizonteUpdateMs >= intervaloMinHoriz;
    if (
      this.horizonteSujo &&
      (precisaAtualizarInterno ||
        precisaAtualizarExterno ||
        this.ultimoHorizonteUpdateMs < 0 ||
        intervaloAtingido ||
        lotePendenteTerminou)
    ) {
      this.horizonteSujo = false;
      this.ultimoHorizonteUpdateMs = agoraScan;
      this.atualizarMalhaHorizonteVisivel(camCx, camCz);
    }
  }

  private criarCacheGradeHorizonteVazio(
    passoTiles: number,
    passoChunks: number,
    lado: number,
    yBias: number,
  ): CacheGradeHorizonte {
    const verts = (lado + 1) * (lado + 1);
    const totalQuads = lado * lado;
    const maxFloats = totalQuads * 18;
    return {
      passoTiles,
      passoChunks,
      lado,
      baseCelX: Number.NaN,
      baseCelZ: Number.NaN,
      yBias,
      totalQuads,
      quadEmitir: new Uint8Array(totalQuads),
      quadEmitirAlt: new Uint8Array(totalQuads),
      quadCentroX: new Float32Array(totalQuads),
      quadCentroXAlt: new Float32Array(totalQuads),
      quadCentroZ: new Float32Array(totalQuads),
      quadCentroZAlt: new Float32Array(totalQuads),
      gridX: new Float32Array(verts),
      gridY: new Float32Array(verts),
      gridZ: new Float32Array(verts),
      gridTerra: new Uint8Array(verts),
      gridBioma: new Uint8Array(verts),
      gridXAlt: new Float32Array(verts),
      gridYAlt: new Float32Array(verts),
      gridZAlt: new Float32Array(verts),
      gridTerraAlt: new Uint8Array(verts),
      gridBiomaAlt: new Uint8Array(verts),
      posAll: new Float32Array(maxFloats),
      colAll: new Float32Array(maxFloats),
      normAll: new Float32Array(maxFloats),
      posAllAlt: new Float32Array(maxFloats),
      colAllAlt: new Float32Array(maxFloats),
      normAllAlt: new Float32Array(maxFloats),
      posScratch: new Float32Array(maxFloats),
      colScratch: new Float32Array(maxFloats),
      normScratch: new Float32Array(maxFloats),
    };
  }

  private atualizarOuCriarCacheHorizonte(
    cacheExistente: CacheGradeHorizonte | null,
    centroX: number,
    centroZ: number,
    passoTiles: number,
    passoChunks: number,
    raioChunksGrid: number,
    yBias: number,
  ): CacheGradeHorizonte | null {
    if (!this.parametros || !this.ctxHorizonte) return cacheExistente;

    const ctxH = this.ctxHorizonte;
    const params = this.parametros;
    const lado = Math.floor((raioChunksGrid * 2) / passoChunks);
    const raioTiles = (lado * passoTiles) * 0.5;
    const novoBaseCelX = Math.floor((centroX - raioTiles) / passoTiles);
    const novoBaseCelZ = Math.floor((centroZ - raioTiles) / passoTiles);

    const cache =
      cacheExistente && cacheExistente.lado === lado && cacheExistente.passoTiles === passoTiles
        ? cacheExistente
        : this.criarCacheGradeHorizonteVazio(passoTiles, passoChunks, lado, yBias);

    const temBaseAnterior = Number.isFinite(cache.baseCelX) && Number.isFinite(cache.baseCelZ);
    if (temBaseAnterior && cache.baseCelX === novoBaseCelX && cache.baseCelZ === novoBaseCelZ) {
      return cache;
    }

    const winX = temBaseAnterior
      ? calcularJanelaReusoCacheHorizonte(cache.baseCelX, novoBaseCelX, lado)
      : { shiftX: 0, srcXIni: 0, dstXIni: 0, largura: 0 };
    const winZ = temBaseAnterior
      ? calcularJanelaReusoCacheHorizonte(cache.baseCelZ, novoBaseCelZ, lado)
      : { shiftX: 0, srcXIni: 0, dstXIni: 0, largura: 0 };
    const podeReusar = winX.largura > 0 && winZ.largura > 0;
    const ladoVerts = lado + 1;

    this.horizonteReconstrucoes++;
    if (podeReusar) {
      this.horizonteReusos++;
      // Copia vértices preservados em bloco (ping-pong sem sobrescrever antes de ler)
      const vLarg = winX.largura + 1;
      const vAlt = winZ.largura + 1;
      for (let r = 0; r < vAlt; r++) {
        const srcRow = (winZ.srcXIni + r) * ladoVerts + winX.srcXIni;
        const dstRow = (winZ.dstXIni + r) * ladoVerts + winX.dstXIni;
        cache.gridXAlt.set(cache.gridX.subarray(srcRow, srcRow + vLarg), dstRow);
        cache.gridYAlt.set(cache.gridY.subarray(srcRow, srcRow + vLarg), dstRow);
        cache.gridZAlt.set(cache.gridZ.subarray(srcRow, srcRow + vLarg), dstRow);
        cache.gridTerraAlt.set(cache.gridTerra.subarray(srcRow, srcRow + vLarg), dstRow);
        cache.gridBiomaAlt.set(cache.gridBioma.subarray(srcRow, srcRow + vLarg), dstRow);
      }
      // Copia quads já triangulados para os buffers Alt
      for (let r = 0; r < winZ.largura; r++) {
        const srcQ = (winZ.srcXIni + r) * lado + winX.srcXIni;
        const dstQ = (winZ.dstXIni + r) * lado + winX.dstXIni;
        cache.quadEmitirAlt.set(cache.quadEmitir.subarray(srcQ, srcQ + winX.largura), dstQ);
        cache.quadCentroXAlt.set(cache.quadCentroX.subarray(srcQ, srcQ + winX.largura), dstQ);
        cache.quadCentroZAlt.set(cache.quadCentroZ.subarray(srcQ, srcQ + winX.largura), dstQ);
        const srcF = srcQ * 18;
        const dstF = dstQ * 18;
        const lenF = winX.largura * 18;
        cache.posAllAlt.set(cache.posAll.subarray(srcF, srcF + lenF), dstF);
        cache.colAllAlt.set(cache.colAll.subarray(srcF, srcF + lenF), dstF);
        cache.normAllAlt.set(cache.normAll.subarray(srcF, srcF + lenF), dstF);
      }
      // Swap ping-pong
      [cache.gridX, cache.gridXAlt] = [cache.gridXAlt, cache.gridX];
      [cache.gridY, cache.gridYAlt] = [cache.gridYAlt, cache.gridY];
      [cache.gridZ, cache.gridZAlt] = [cache.gridZAlt, cache.gridZ];
      [cache.gridTerra, cache.gridTerraAlt] = [cache.gridTerraAlt, cache.gridTerra];
      [cache.gridBioma, cache.gridBiomaAlt] = [cache.gridBiomaAlt, cache.gridBioma];
      [cache.quadEmitir, cache.quadEmitirAlt] = [cache.quadEmitirAlt, cache.quadEmitir];
      [cache.quadCentroX, cache.quadCentroXAlt] = [cache.quadCentroXAlt, cache.quadCentroX];
      [cache.quadCentroZ, cache.quadCentroZAlt] = [cache.quadCentroZAlt, cache.quadCentroZ];
      [cache.posAll, cache.posAllAlt] = [cache.posAllAlt, cache.posAll];
      [cache.colAll, cache.colAllAlt] = [cache.colAllAlt, cache.colAll];
      [cache.normAll, cache.normAllAlt] = [cache.normAllAlt, cache.normAll];
    }

    const baseX = novoBaseCelX * passoTiles;
    const baseZ = novoBaseCelZ * passoTiles;
    const gridX = cache.gridX;
    const gridY = cache.gridY;
    const gridZ = cache.gridZ;
    const gridTerra = cache.gridTerra;
    const gridBioma = cache.gridBioma;

    const vXIniReuso = podeReusar ? winX.dstXIni : -1;
    const vXFimReuso = podeReusar ? winX.dstXIni + winX.largura : -1;
    const vZIniReuso = podeReusar ? winZ.dstXIni : -1;
    const vZFimReuso = podeReusar ? winZ.dstXIni + winZ.largura : -1;

    for (let gz = 0; gz <= lado; gz++) {
      const wz = baseZ + gz * passoTiles;
      const linhaReusada = podeReusar && gz >= vZIniReuso && gz <= vZFimReuso;
      for (let gx = 0; gx <= lado; gx++) {
        if (linhaReusada && gx >= vXIniReuso && gx <= vXFimReuso) continue;
        const wx = baseX + gx * passoTiles;
        const idx = gz * ladoVerts + gx;
        const am = amostrarBiomaRealMacro(wx, wz, ctxH, params);
        gridX[idx] = wx;
        gridY[idx] = (am.ehTerra ? am.alturaBlocos : ALTURA_AGUA_MAR - 0.8) + yBias;
        gridZ[idx] = wz;
        gridTerra[idx] = am.ehTerra ? 1 : 0;
        gridBioma[idx] = am.biomaDom;
      }
    }

    const posAll = cache.posAll;
    const colAll = cache.colAll;
    const normAll = cache.normAll;
    const quadEmitir = cache.quadEmitir;
    const quadCentroX = cache.quadCentroX;
    const quadCentroZ = cache.quadCentroZ;
    const corHoriz = new THREE.Color();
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

    const qXIniReuso = podeReusar ? winX.dstXIni : -1;
    const qXFimReuso = podeReusar ? winX.dstXIni + winX.largura - 1 : -1;
    const qZIniReuso = podeReusar ? winZ.dstXIni : -1;
    const qZFimReuso = podeReusar ? winZ.dstXIni + winZ.largura - 1 : -1;

    for (let gz = 0; gz < lado; gz++) {
      const wz = baseZ + (gz + 0.5) * passoTiles;
      const linhaReusada = podeReusar && gz >= qZIniReuso && gz <= qZFimReuso;
      for (let gx = 0; gx < lado; gx++) {
        if (linhaReusada && gx >= qXIniReuso && gx <= qXFimReuso) continue;
        const wx = baseX + (gx + 0.5) * passoTiles;
        const q = gz * lado + gx;
        quadCentroX[q] = wx / TAMANHO_CHUNK;
        quadCentroZ[q] = wz / TAMANHO_CHUNK;

        const a = gz * ladoVerts + gx;
        const b = a + 1;
        const c = a + ladoVerts;
        const d = c + 1;

        const dentroMundo =
          wx > MUNDO_MIN_X && wx < MUNDO_MAX_X && wz > MUNDO_MIN_Z && wz < MUNDO_MAX_Z;
        const temTerraAcimaMar =
          gridTerra[a] === 1 || gridTerra[b] === 1 || gridTerra[c] === 1 || gridTerra[d] === 1;
        quadEmitir[q] = dentroMundo && temTerraAcimaMar ? 1 : 0;
        if (quadEmitir[q] === 0) continue;

        preencherVertice(vA, a);
        preencherVertice(vB, b);
        preencherVertice(vC, c);
        preencherVertice(vD, d);

        const tris = triangularQuadHorizonte(vA, vB, vC, vD, amostrarCentroTri);
        const offBase = q * 18;
        for (let t = 0; t < 2; t++) {
          const tri = tris[t];
          const off = offBase + t * 9;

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

    cache.baseCelX = novoBaseCelX;
    cache.baseCelZ = novoBaseCelZ;
    return cache;
  }

  /** Atualiza o plano inferior contínuo (subamostrado 2×2 = 64m) reaproveitando a mesma BufferGeometry. */
  private atualizarPlanoFundoPorCacheExterno(cacheExt: CacheGradeHorizonte | null): void {
    if (!cacheExt) return;
    const step = 2;
    const ladoGrosso = Math.floor(cacheExt.lado / step);
    const totalQuadsFundo = ladoGrosso * ladoGrosso;
    const maxFloats = totalQuadsFundo * 18;
    if (!this.fundoPosBuf || this.fundoPosBuf.length !== maxFloats) {
      this.fundoPosBuf = new Float32Array(maxFloats);
      this.fundoColBuf = new Float32Array(maxFloats);
      this.fundoNormBuf = new Float32Array(maxFloats);
      if (this.meshPlanoFundo) {
        this.grupo.remove(this.meshPlanoFundo);
        this.meshPlanoFundo.geometry.dispose();
        this.meshPlanoFundo = null;
        this.geometriasVivas = Math.max(0, this.geometriasVivas - 1);
      }
      this.planoFundoGeo = null;
      this.planoFundoPosAttr = null;
      this.planoFundoColAttr = null;
      this.planoFundoNormAttr = null;
    }

    const pos = this.fundoPosBuf;
    const col = this.fundoColBuf!;
    const norm = this.fundoNormBuf!;
    const ladoVerts = cacheExt.lado + 1;
    const corFundo = new THREE.Color();

    let cur = 0;
    for (let gz = 0; gz < ladoGrosso; gz++) {
      const vz0 = gz * step;
      const vz1 = vz0 + step;
      for (let gx = 0; gx < ladoGrosso; gx++) {
        const vx0 = gx * step;
        const vx1 = vx0 + step;
        const a = vz0 * ladoVerts + vx0;
        const b = vz0 * ladoVerts + vx1;
        const c = vz1 * ladoVerts + vx0;
        const d = vz1 * ladoVerts + vx1;

        const ax = cacheExt.gridX[a];
        const az = cacheExt.gridZ[a];
        const bx = cacheExt.gridX[b];
        const bz = cacheExt.gridZ[b];
        const cx = cacheExt.gridX[c];
        const cz = cacheExt.gridZ[c];
        const dx = cacheExt.gridX[d];
        const dz = cacheExt.gridZ[d];

        const aTerra = cacheExt.gridTerra[a] === 1;
        const bTerra = cacheExt.gridTerra[b] === 1;
        const cTerra = cacheExt.gridTerra[c] === 1;
        const dTerra = cacheExt.gridTerra[d] === 1;

        // Triângulo 0: A-C-B
        const t0Terra = aTerra || cTerra;
        const t0Bioma = aTerra ? cacheExt.gridBioma[a] : cacheExt.gridBioma[c];
        corFundo.set(corMediaTilesPorAmostra(t0Terra, t0Bioma));
        pos[cur] = ax; pos[cur + 1] = PLANO_FUNDO_Y; pos[cur + 2] = az;
        pos[cur + 3] = cx; pos[cur + 4] = PLANO_FUNDO_Y; pos[cur + 5] = cz;
        pos[cur + 6] = bx; pos[cur + 7] = PLANO_FUNDO_Y; pos[cur + 8] = bz;
        col[cur] = corFundo.r; col[cur + 1] = corFundo.g; col[cur + 2] = corFundo.b;
        col[cur + 3] = corFundo.r; col[cur + 4] = corFundo.g; col[cur + 5] = corFundo.b;
        col[cur + 6] = corFundo.r; col[cur + 7] = corFundo.g; col[cur + 8] = corFundo.b;
        norm[cur] = 0; norm[cur + 1] = 1; norm[cur + 2] = 0;
        norm[cur + 3] = 0; norm[cur + 4] = 1; norm[cur + 5] = 0;
        norm[cur + 6] = 0; norm[cur + 7] = 1; norm[cur + 8] = 0;
        cur += 9;

        // Triângulo 1: B-C-D
        const t1Terra = bTerra || dTerra;
        const t1Bioma = dTerra ? cacheExt.gridBioma[d] : cacheExt.gridBioma[b];
        corFundo.set(corMediaTilesPorAmostra(t1Terra, t1Bioma));
        pos[cur] = bx; pos[cur + 1] = PLANO_FUNDO_Y; pos[cur + 2] = bz;
        pos[cur + 3] = cx; pos[cur + 4] = PLANO_FUNDO_Y; pos[cur + 5] = cz;
        pos[cur + 6] = dx; pos[cur + 7] = PLANO_FUNDO_Y; pos[cur + 8] = dz;
        col[cur] = corFundo.r; col[cur + 1] = corFundo.g; col[cur + 2] = corFundo.b;
        col[cur + 3] = corFundo.r; col[cur + 4] = corFundo.g; col[cur + 5] = corFundo.b;
        col[cur + 6] = corFundo.r; col[cur + 7] = corFundo.g; col[cur + 8] = corFundo.b;
        norm[cur] = 0; norm[cur + 1] = 1; norm[cur + 2] = 0;
        norm[cur + 3] = 0; norm[cur + 4] = 1; norm[cur + 5] = 0;
        norm[cur + 6] = 0; norm[cur + 7] = 1; norm[cur + 8] = 0;
        cur += 9;
      }
    }

    if (!this.planoFundoGeo || !this.planoFundoPosAttr || !this.planoFundoColAttr || !this.planoFundoNormAttr) {
      const geoFundo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(pos, 3);
      const colAttr = new THREE.BufferAttribute(col, 3);
      const normAttr = new THREE.BufferAttribute(norm, 3);
      posAttr.setUsage(THREE.DynamicDrawUsage);
      colAttr.setUsage(THREE.DynamicDrawUsage);
      geoFundo.setAttribute('position', posAttr);
      geoFundo.setAttribute('color', colAttr);
      geoFundo.setAttribute('normal', normAttr);
      this.planoFundoGeo = geoFundo;
      this.planoFundoPosAttr = posAttr;
      this.planoFundoColAttr = colAttr;
      this.planoFundoNormAttr = normAttr;
      this.meshPlanoFundo = new THREE.Mesh(geoFundo, this.matHorizonte);
      this.meshPlanoFundo.frustumCulled = false;
      this.grupo.add(this.meshPlanoFundo);
      this.geometriasVivas++;
    } else {
      this.planoFundoPosAttr.needsUpdate = true;
      this.planoFundoColAttr.needsUpdate = true;
    }
  }

  private atualizarMalhaHorizonteVisivel(camCx: number, camCz: number): void {
    const cache = this.cacheHorizonte;
    if (!cache) return;

    const raioEfetivo = this.obterRaioRenderEfetivo();
    const raioCheck = Math.max(raioEfetivo + 2, 6);
    const raioAnelInternoSq = 25 * 25;
    const raioAnelExternoMinSq = 22 * 22;
    const raioHorizonteMaxSq = (this.raioHorizonteChunks + 2) * (this.raioHorizonteChunks + 2);

    // 1. Anel interno de 16m (transição contínua colada às saias dos chunks carregados)
    let floatCursor = 0;
    const {
      totalQuads,
      quadEmitir,
      quadCentroX,
      quadCentroZ,
      posAll,
      colAll,
      normAll,
      posScratch,
      colScratch,
      normScratch,
    } = cache;

    for (let q = 0; q < totalQuads; q++) {
      if (quadEmitir[q] === 0) continue;
      const cx = Math.floor(quadCentroX[q]);
      const cz = Math.floor(quadCentroZ[q]);
      const dx = quadCentroX[q] - (camCx + 0.5);
      const dz = quadCentroZ[q] - (camCz + 0.5);
      const d2 = dx * dx + dz * dz;
      if (d2 > raioAnelInternoSq) continue;

      if (Math.abs(cx - camCx) <= raioCheck && Math.abs(cz - camCz) <= raioCheck) {
        const ent = this.chunks.get(chaveChunk(cx, cz));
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
      posScratch.set(posAll.subarray(off, off + 18), floatCursor);
      colScratch.set(colAll.subarray(off, off + 18), floatCursor);
      normScratch.set(normAll.subarray(off, off + 18), floatCursor);
      floatCursor += 18;
    }

    const vertCount = floatCursor / 3;
    if (vertCount === 0) {
      if (this.meshHorizonte) this.meshHorizonte.visible = false;
    } else if (!this.horizonteGeo || !this.horizontePosAttr || !this.horizonteColAttr || !this.horizonteNormAttr) {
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
      if (this.meshHorizonte) this.meshHorizonte.visible = true;
    }

    // 2. Anel externo de 32m (expande alcance até raioHorizonteChunks sem sobrecarregar chunks detalhados)
    const cacheExt = this.cacheHorizonteExt;
    if (!cacheExt) return;
    let floatCursorExt = 0;
    const totalExt = cacheExt.totalQuads;
    const emitExt = cacheExt.quadEmitir;
    const qxExt = cacheExt.quadCentroX;
    const qzExt = cacheExt.quadCentroZ;
    const posExtAll = cacheExt.posAll;
    const colExtAll = cacheExt.colAll;
    const normExtAll = cacheExt.normAll;
    const posExtScr = cacheExt.posScratch;
    const colExtScr = cacheExt.colScratch;
    const normExtScr = cacheExt.normScratch;

    for (let q = 0; q < totalExt; q++) {
      if (emitExt[q] === 0) continue;
      const dx = qxExt[q] - (camCx + 0.5);
      const dz = qzExt[q] - (camCz + 0.5);
      const d2 = dx * dx + dz * dz;
      if (d2 < raioAnelExternoMinSq || d2 > raioHorizonteMaxSq) continue;
      const off = q * 18;
      posExtScr.set(posExtAll.subarray(off, off + 18), floatCursorExt);
      colExtScr.set(colExtAll.subarray(off, off + 18), floatCursorExt);
      normExtScr.set(normExtAll.subarray(off, off + 18), floatCursorExt);
      floatCursorExt += 18;
    }

    const vertCountExt = floatCursorExt / 3;
    if (vertCountExt === 0) {
      if (this.meshHorizonteExt) this.meshHorizonteExt.visible = false;
    } else if (
      !this.horizonteExtGeo ||
      !this.horizonteExtPosAttr ||
      !this.horizonteExtColAttr ||
      !this.horizonteExtNormAttr
    ) {
      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(posExtScr, 3);
      const colAttr = new THREE.BufferAttribute(colExtScr, 3);
      const normAttr = new THREE.BufferAttribute(normExtScr, 3);
      posAttr.setUsage(THREE.DynamicDrawUsage);
      colAttr.setUsage(THREE.DynamicDrawUsage);
      normAttr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', posAttr);
      geo.setAttribute('color', colAttr);
      geo.setAttribute('normal', normAttr);
      geo.setDrawRange(0, vertCountExt);
      this.horizonteExtGeo = geo;
      this.horizonteExtPosAttr = posAttr;
      this.horizonteExtColAttr = colAttr;
      this.horizonteExtNormAttr = normAttr;
      this.meshHorizonteExt = new THREE.Mesh(geo, this.matHorizonte);
      this.meshHorizonteExt.frustumCulled = false;
      this.grupo.add(this.meshHorizonteExt);
      this.geometriasVivas++;
    } else {
      this.horizonteExtPosAttr.needsUpdate = true;
      this.horizonteExtColAttr.needsUpdate = true;
      this.horizonteExtNormAttr.needsUpdate = true;
      this.horizonteExtGeo.setDrawRange(0, vertCountExt);
      if (this.meshHorizonteExt) this.meshHorizonteExt.visible = true;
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
    if ((!zonas || zonas.length === 0) && (!cidades || cidades.length === 0)) return params;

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

    if (todosBatemZonas && todosBatemCidades) return params;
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
    };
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
      raioHorizonteChunks: this.raioHorizonteChunks,
      horizonteReconstrucoes: this.horizonteReconstrucoes,
      horizonteReusos: this.horizonteReusos,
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
