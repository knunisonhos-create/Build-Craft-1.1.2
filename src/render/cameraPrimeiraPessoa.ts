/**
 * Controlador de câmera e física em primeira pessoa (PerspectiveCamera).
 *
 * Física do personagem (1 tile vertical = ALTURA_LAJE = 0.25):
 *   - Pés iniciam no tile 1 (`footY`); altura total = 7 tiles (1.75 u); câmera no tile 6 (1.50 u acima dos pés)
 *   - Na água: pés afundam até metade do tile 5 (4.5 tiles abaixo da água), velocidade muito lenta e gasta energia
 *   - 3 velocidades:
 *       normal (plano / inclinação ≤ 2)
 *       lento (inclinação 3)
 *       muito lento (inclinação 4 ou água)
 *   - Correr (Shift): 1.5× velocidade normal, gasta energia
 *   - Inclinação 4: subir gasta energia; parar de se mover faz escorregar para baixo
 *   - Inclinação > 4: bloqueada a pé (só é possível subir pulando)
 *   - Pulo (Space): altura de 3 tiles (0.75 u), gasta energia
 *   - Colisão 3D cilíndrica contra árvores e objetos sólidos (permite pular/subir em pedras e troncos)
 */

import * as THREE from 'three';
import {
  avaliarAlturaSuperficieMapa,
  type AmostraBordaRelevo,
} from '../gen/relevoSuperficie';
import {
  ENTRADA_CAVERNA_U,
  type EstadoVerticalCaverna,
  type ResultadoConsultaCaverna3D,
} from '../gen/mundo/cavernas';
import { clamp } from '../gen/ruido';
import {
  CUSTO_ENERGIA_CORRER_SEG,
  DURACAO_IMUNIDADE_ESQUIVA_SEG,
  ENERGIA_MAX_CAVALO,
  ENERGIA_MIN_RETOMAR_CORRIDA,
  PAUSA_EXAUSTAO_CORRIDA_SEG,
  PAUSA_RECUPERACAO_ATAQUE_SEG,
  VEL_MOV_CORRER,
  VEL_MOV_LENTO,
  VEL_MOV_MUITO_LENTO,
  VEL_MOV_NORMAL,
  atualizarRegenEnergia,
  avancarDirecaoCavaloMontado,
  avancarEnergiaCavalo,
  avancarTimerImunidade,
  avaliarMovimentoEnergiaTerreno,
  calcularLookAtEsquiva,
  criarEstadoDuploToqueEsquiva,
  jogadorImuneADano,
  registrarToqueEsquiva,
  type EstadoDuploToqueEsquiva,
} from './combateLogica';
import { avaliarImpactoQueda } from '../jogo/vidaLogica';
import {
  ALTURA_VOO_BLOCOS,
  avancarVooVertical,
  calcularAlturaReferenciaVoo6x6,
  type AlvoVoo,
} from './vooLogica';
import { ALTURA_AGUA_MAR, ALTURA_LAJE, ALTURA_LAJE as ALTURA_LAJE_QUEDA, type ResultadoGeracaoWorker } from '../tipos';

export const FOV_PRIMEIRA_PESSOA = 70;
/** Altura total do personagem: 7 tiles verticais (1.75 u). */
export const ALTURA_PERSONAGEM = 7 * ALTURA_LAJE;
/** Câmera posicionada no tile 6 acima dos pés (1.50 u). */
export const OLHO_ALTURA = 6 * ALTURA_LAJE;
/** Na água, os pés afundam até metade do tile 5 (4.5 tiles abaixo da superfície). */
const PROFUNDIDADE_AGUA_CORPO = 4.5 * ALTURA_LAJE;
/** Raio horizontal do cilindro do jogador para colisão 3D. */
const RAIO_JOGADOR = 0.34;
/** Raio da base de apoio dos pés para não cair de um precipício antes de cruzar a borda do último tile. */
const RAIO_PES = 0.24;
export const PITCH_FP_MAX = 1.38;
export const DISTANCIA_INTERACAO_FP = 6.5;

const VEL_NORMAL = VEL_MOV_NORMAL;
const VEL_CORRER = VEL_MOV_CORRER;
const VEL_LENTO = VEL_MOV_LENTO;
const VEL_MUITO_LENTO = VEL_MOV_MUITO_LENTO;
const VEL_DESLIZE = 2.65;

const ALTURA_PULO = 3 * ALTURA_LAJE; // 3 tiles verticais (0.75 u)
const ALTURA_MAX_ESCALADA = 6 * ALTURA_LAJE; // até 6 tiles verticais ao escalar pulando (1.50 u)
const DURACAO_ESCALADA = 0.54;
const ENERGIA_MIN_ESCALADA = 25;
const VEL_SUBIDA_ESCADA = 3.2;
const DURACAO_TOPO_ESCADA = 0.28;
const PITCH_MIN_SUBIDA_ESCADA = THREE.MathUtils.degToRad(14);
const GRAVIDADE = 22.0;
const VEL_PULO = Math.sqrt(2 * GRAVIDADE * ALTURA_PULO);

const CUSTO_ENERGIA_CORRER = CUSTO_ENERGIA_CORRER_SEG;   // por segundo
const CUSTO_ENERGIA_PULO = 14;     // por pulo
const REGEN_ENERGIA_PARADO = 28;   // por segundo
const REGEN_ENERGIA_ANDANDO = 12;  // por segundo

const _ray = new THREE.Ray();
const _ndc = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const _planoMar = new THREE.Plane(new THREE.Vector3(0, 1, 0), -ALTURA_AGUA_MAR);
const _hit = new THREE.Vector3();
const _frente = new THREE.Vector3();
const _direita = new THREE.Vector3();

export interface InfoTerrenoFP {
  naAgua: boolean;
  naPonte: boolean;
  naJangada: boolean;
  lentoFloresta: boolean;
  lentoSubida: boolean;
}

export interface InfoEscadaParede {
  x: number;
  z: number;
  yBase: number;
  yTopo: number;
  normalX: number;
  normalZ: number;
}

export interface CallbacksPrimeiraPessoa {
  onHoverTile: (gx: number, gz: number) => void;
  onCliqueTile: (gx: number, gz: number) => void;
  onTentarCruzarTile: (novoX: number, novoZ: number, antigoX: number, antigoZ: number) => boolean;
  onObterInfoTerreno: (gx: number, gz: number) => InfoTerrenoFP;
  onAvaliarAguaTerreno?: (x: number, z: number, footY: number) => boolean;
  /** Retorna a altura da superfície do gelo (água congelada) se (x, z) for gelo sólido, ou null caso contrário. */
  onAvaliarGeloTerreno?: (x: number, z: number) => number | null;
  onPointerLockChange: (ativo: boolean) => void;
  onAvaliarAlturaGlobal?: (wx: number, wz: number) => number | null;
  onAvaliarElevacaoRapidaGlobal?: (wx: number, wz: number) => number | null;
  onAmostraBordaGlobal?: (gx: number, gz: number) => AmostraBordaRelevo | null;
  onResolverColisao3D?: (
    x: number,
    z: number,
    footY: number,
    alturaJogador: number,
    raioJogador: number,
  ) => [number, number];
  /** Consulta espacial 3D da caverna (coordenadas de cena). */
  onConsultarCaverna?: (
    sx: number,
    footY: number,
    sz: number,
  ) => ResultadoConsultaCaverna3D | null;
  /** Resolve colisão horizontal contra paredes e teto baixo da caverna (coordenadas de cena). */
  onResolverMovimentoCaverna?: (
    candX: number,
    candZ: number,
    oldX: number,
    oldZ: number,
    footY: number,
    alturaJogador: number,
    raioJogador: number,
  ) => [number, number];
  onObterTopoObjeto3D?: (
    x: number,
    z: number,
    footY: number,
    raioJogador: number,
  ) => number | null;
  /** Retorna true se o jogador estiver sobre ponte, tabuleiro ou escada subível (sem drenar energia de inclinação). */
  onAvaliarSobrePonte?: (
    x: number,
    z: number,
    footY: number,
    raioJogador: number,
  ) => boolean;
  onConsultarEscadaParede?: (
    x: number,
    footY: number,
    z: number,
    dirFrenteX: number,
    dirFrenteZ: number,
  ) => InfoEscadaParede | null;
  onEnergiaChange?: (energia: number) => void;
  onEnergiaCavaloChange?: (energia: number) => void;
  onBotaoDireito?: () => void;
  onCliqueEsquerdoEspecial?: (clientX: number, clientY: number, usarCentro: boolean) => boolean;
  onBotaoEsquerdoSolto?: () => void;
  onPermitirPosicaoMundo?: (x: number, z: number) => boolean;
  onAtingirLimiteMundo?: () => void;
  /** Chamado ao aterrissar depois de uma queda com impacto (zera energia a partir de 8 tiles; tira vida a partir de 12 tiles). */
  onQuedaComDano?: (alturaTiles: number, dano: number, zeraEnergia: boolean) => void;
  /** Retorna a posição 3D do inimigo mais próximo em combate para permitir dash lateral (A/D) com look-at. */
  onObterAlvoCombate?: () => { uid?: number; x: number; y: number; z: number } | null;
  /** Retorna a posição ao vivo do inimigo travado durante a esquiva pelo seu uid. */
  onObterAlvoPorUid?: (uid: number) => { uid?: number; x: number; y: number; z: number } | null;
  /** Emite o tempo restante da esquiva ativa em segundos (0 = inativa). */
  onEsquivaEstadoChange?: (restanteSeg: number) => void;
  /** Chamado ao alcançar o tile travado pelo gancho para remover a corda e consumir o item. */
  onGanchoConcluido?: () => void;
}

export class ControladorPrimeiraPessoa {
  readonly camera: THREE.PerspectiveCamera;
  readonly dirParaCamera = new THREE.Vector3(0, 0.35, 1).normalize();
  readonly posicao = new THREE.Vector3(0, OLHO_ALTURA, 0);

  ativo = false;
  permitirPointerLock = true;
  pointerLockAtivo = false;
  yaw = 0;
  pitch = -0.06;
  energia = 100;
  energiaMax = 100;
  private bloqueadoInput = false;
  private sonoOffsetY = 0;
  private sonoOffsetPitch = 0;

  private readonly dom: HTMLElement;
  private readonly callbacks: CallbacksPrimeiraPessoa;
  private mapa: ResultadoGeracaoWorker | null = null;
  private tamanhoMapa = 256;
  private elevacao: Float32Array | null = null;
  private largura = 1280;
  private altura = 720;
  private limMinX = -100000;
  private limMaxX = 100000;
  private limMinZ = -100000;
  private limMaxZ = 100000;
  private ultimoAvisoLimiteMs = 0;

  private footY = 0;
  private velY = 0;
  private noChao = true;
  private naAguaAtual = false;
  private noGeloAtual = false;
  private estadoCaverna: EstadoVerticalCaverna = 'superficie';
  private velGeloX = 0;
  private velGeloZ = 0;
  /** Maior altura dos pés desde que saiu do chão (para dano de queda). */
  private alturaInicioQueda: number | null = null;
  private eyeYAtual = OLHO_ALTURA;
  private yawInicial = 0;
  private tempoAcum = 0;
  private fasePasso = 0;
  private pesoMovimento = 0;
  private pesoAgua = 0;
  private ultimaEnergiaEmitida = 100;
  private energiaTravadaSobrevivencia = false;
  private multiplicadorRegenEnergia = 1;
  private multiplicadorVelocidade = 1;
  private multiplicadorCustoEnergia = 1;
  private multiplicadorDistanciaPulo = 1;
  private multiplicadorSubirEncostas = 1;
  private multiplicadorCustoNado = 1;
  private modoMontaria = false;
  private cavaloYaw = 0;
  private energiaCavalo = ENERGIA_MAX_CAVALO;
  private ultimaEnergiaCavaloEmitida = ENERGIA_MAX_CAVALO;
  private movimentoCavaloCorrendo = false;
  private emPulo = false;
  private pausaRegenEnergiaSeg = 0;
  private exaustoCorrida = false;

  private dashAtivo = false;
  private dashTimer = 0;
  private readonly dashDuracao = 0.24;
  private dashCooldown = 0;
  private dashDirX = 0;
  private dashDirZ = 0;
  private readonly dashVelocidade = 13.5;
  private dashLado: 1 | -1 = 1;
  private dashAlvoCombate: { uid?: number; x: number; y: number; z: number } | null = null;
  private imunidadeEsquivaSeg = 0;
  private ultimaImunidadeEmitida = 0;
  private duploToqueEsquiva: EstadoDuploToqueEsquiva = criarEstadoDuploToqueEsquiva();

  private escalando = false;
  private escaladaT = 0;
  private escInicioX = 0;
  private escInicioZ = 0;
  private escInicioFootY = 0;
  private escAlvoX = 0;
  private escAlvoZ = 0;
  private escAlvoFootY = 0;
  private escPitchOffset = 0;
  private escRollOffset = 0;

  private subindoEscada = false;
  private escadaAtiva: InfoEscadaParede | null = null;
  private escadaAlinhandoTopo = false;
  private escadaTopoT = 0;
  private escadaTopoIniX = 0;
  private escadaTopoIniZ = 0;
  private escadaTopoIniY = 0;
  private escadaTopoAlvoX = 0;
  private escadaTopoAlvoZ = 0;
  private escadaTopoAlvoY = 0;
  private escadaPitchOffset = 0;

  private ganchoAtivo = false;
  private ganchoAncoraX = 0;
  private ganchoAncoraY = 0;
  private ganchoAncoraZ = 0;
  private ganchoAlvoX = 0;
  private ganchoAlvoY = 0;
  private ganchoAlvoZ = 0;
  private ganchoSwayFase = 0;

  private readonly teclas = new Set<string>();
  private arrastando = false;
  private moveuNoArraste = false;
  private inicioDragX = 0;
  private inicioDragY = 0;
  private ultimoPointerX = 0;
  private ultimoPointerY = 0;
  private ultimoCursorX = 0;
  private ultimoCursorY = 0;
  private ultimoPickMs = 0;
  private toqueIdAtivo: number | null = null;

  private readonly cantosVisiveis: Array<[number, number]> = [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
  ];
  private readonly cantosVisiveisCena: Array<[number, number]> = [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
  ];

  private readonly infoPadrao: InfoTerrenoFP = {
    naAgua: false,
    naPonte: false,
    naJangada: false,
    lentoFloresta: false,
    lentoSubida: false,
  };

  constructor(
    dom: HTMLElement,
    largura: number,
    altura: number,
    callbacks: CallbacksPrimeiraPessoa,
  ) {
    this.dom = dom;
    this.largura = Math.max(1, largura);
    this.altura = Math.max(1, altura);
    this.callbacks = callbacks;

    this.camera = new THREE.PerspectiveCamera(
      FOV_PRIMEIRA_PESSOA,
      this.largura / this.altura,
      0.05,
      1200,
    );
    this.camera.rotation.order = 'YXZ';
    this.camera.position.copy(this.posicao);
    this.aplicarOrientacao();

    this.vincularEventos();
  }

  definirFarVoo(voando: boolean): void {
    const novoFar = voando ? 1650 : 1200;
    if (this.camera.far !== novoFar) {
      this.camera.far = novoFar;
      this.camera.updateProjectionMatrix();
    }
  }

  configurarMapa(tamanho: number, mapa: ResultadoGeracaoWorker): void {
    this.tamanhoMapa = tamanho;
    this.mapa = mapa;
    this.elevacao = mapa.elevacao;
    const metade = tamanho * 0.5;
    this.posicionarNoTile(Math.floor(metade), Math.floor(metade), this.yaw);
  }

  definirLimitesMundo(minX: number, maxX: number, minZ: number, maxZ: number): void {
    this.limMinX = Math.min(minX, maxX);
    this.limMaxX = Math.max(minX, maxX);
    this.limMinZ = Math.min(minZ, maxZ);
    this.limMaxZ = Math.max(minZ, maxZ);
    this.posicao.x = clamp(this.posicao.x, this.limMinX, this.limMaxX);
    this.posicao.z = clamp(this.posicao.z, this.limMinZ, this.limMaxZ);
  }

  definirAtivo(ativo: boolean): void {
    if (this.ativo === ativo) return;
    this.ativo = ativo;
    this.teclas.clear();
    this.arrastando = false;
    this.toqueIdAtivo = null;
    if (!ativo) {
      this.sairPointerLock();
      this.dom.style.cursor = 'grab';
      this.voando = false;
      this.vooAlvo = 'solo';
      this.velVooY = 0;
      this.ultimoTileVooGx = Number.NaN;
      this.ultimoTileVooGz = Number.NaN;
    } else {
      this.dom.style.cursor = 'crosshair';
      this.escalando = false;
      this.subindoEscada = false;
      this.escadaAtiva = null;
      this.escadaAlinhandoTopo = false;
      this.escadaPitchOffset = 0;
      this.escPitchOffset = 0;
      this.escRollOffset = 0;
      this.imunidadeEsquivaSeg = 0;
      this.duploToqueEsquiva = criarEstadoDuploToqueEsquiva();
      this.emitirImunidadeEsquiva(true);
      this.ganchoAtivo = false;
      this.emPulo = false;
      this.voando = false;
      this.vooAlvo = 'solo';
      this.velVooY = 0;
      this.ultimoTileVooGx = Number.NaN;
      this.ultimoTileVooGz = Number.NaN;
      this.energia = 100;
      this.emitirEnergia(true);
      this.aplicarOrientacao();
    }
  }

  definirPermitirPointerLock(permitir: boolean): void {
    this.permitirPointerLock = permitir;
    if (!permitir && this.pointerLockAtivo) {
      this.sairPointerLock();
    }
  }

  sairPointerLock(): void {
    if (typeof document !== 'undefined' && document.pointerLockElement === this.dom) {
      try {
        document.exitPointerLock?.();
      } catch {
        // Ignora erro caso navegador/iframe impeça saída
      }
    }
  }

  solicitarPointerLock(): void {
    if (!this.ativo || !this.permitirPointerLock) return;
    if (typeof document === 'undefined' || document.pointerLockElement === this.dom) return;
    try {
      const req = this.dom.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (req && typeof req.catch === 'function') {
        req.catch(() => {
          // Iframe ou navegador pode bloquear pointer lock; drag-to-look continua ativo
        });
      }
    } catch {
      // Fallback silencioso para drag-to-look
    }
  }

  definirEnergiaTravadaSobrevivencia(travada: boolean): void {
    if (this.modoVooPermitido) {
      this.energiaTravadaSobrevivencia = false;
      if (this.energia < this.energiaMax) {
        this.energia = this.energiaMax;
        this.emitirEnergia(true);
      }
      return;
    }
    this.energiaTravadaSobrevivencia = travada;
    if (travada && this.energia > 0) {
      this.energia = 0;
      this.emitirEnergia(true);
    }
  }

  private energiaInfinita = false;
  private modoVooPermitido = false;
  private voando = false;
  private vooAlvo: AlvoVoo = 'solo';
  private velVooY = 0;
  private alturaSoloVoo6x6Cache = 0;
  private alturaSoloVooSuave = 0;
  private ultimoTileVooGx = Number.NaN;
  private ultimoTileVooGz = Number.NaN;
  private equilibrioMinPct = 0;
  private emMovimentoAtual = false;

  definirEnergiaInfinita(ativo: boolean): void {
    this.energiaInfinita = ativo;
  }

  definirEquilibrioMinPct(pct: number): void {
    this.equilibrioMinPct = Number.isFinite(pct) && pct > 0 ? clamp(pct, 0, 100) : 0;
  }

  estaEmMovimento(): boolean {
    return this.emMovimentoAtual;
  }

  definirModoVooPermitido(ativo: boolean): void {
    this.modoVooPermitido = ativo;
    if (ativo) {
      this.energia = this.energiaMax;
      this.energiaTravadaSobrevivencia = false;
      this.emitirEnergia(true);
    } else {
      this.voando = false;
      this.emPulo = false;
      this.vooAlvo = 'solo';
      this.velVooY = 0;
      this.ultimoTileVooGx = Number.NaN;
      this.ultimoTileVooGz = Number.NaN;
    }
  }

  estaVoando(): boolean {
    return this.voando;
  }

  definirMultiplicadorRegenEnergia(mult: number): void {
    this.multiplicadorRegenEnergia = Number.isFinite(mult) && mult > 0 ? mult : 1;
  }

  definirMultiplicadorVelocidade(mult: number): void {
    this.multiplicadorVelocidade = Number.isFinite(mult) && mult > 0 ? mult : 1;
  }

  definirMultiplicadorCustoEnergia(mult: number): void {
    this.multiplicadorCustoEnergia = Number.isFinite(mult) && mult > 0 ? mult : 1;
  }

  definirMultiplicadorDistanciaPulo(mult: number): void {
    this.multiplicadorDistanciaPulo = Number.isFinite(mult) && mult > 0 ? mult : 1;
  }

  definirMultiplicadorSubirEncostas(mult: number): void {
    this.multiplicadorSubirEncostas = Number.isFinite(mult) && mult > 0 ? mult : 1;
  }

  definirMultiplicadorCustoNado(mult: number): void {
    this.multiplicadorCustoNado = Number.isFinite(mult) && mult > 0 ? mult : 1;
  }

  obterEnergia(): number {
    return this.energia;
  }

  estaNaAgua(): boolean {
    return this.naAguaAtual;
  }

  estaImuneEsquiva(): boolean {
    return jogadorImuneADano(this.imunidadeEsquivaSeg);
  }

  consumirEnergia(custo: number, pausaRegenSeg = PAUSA_RECUPERACAO_ATAQUE_SEG): boolean {
    if (this.energiaInfinita || this.modoVooPermitido) return true;
    if (this.energiaTravadaSobrevivencia) {
      if (this.energia > 0) {
        this.energia = 0;
        this.emitirEnergia(true);
      }
      return false;
    }
    if (custo <= 0) return true;
    const custoEf = custo * this.multiplicadorCustoEnergia;
    if (this.energia < custoEf) return false;
    this.energia = Math.max(0, this.energia - custoEf);
    if (pausaRegenSeg > 0) {
      this.pausaRegenEnergiaSeg = Math.max(this.pausaRegenEnergiaSeg, pausaRegenSeg);
    }
    this.emitirEnergia(true);
    return true;
  }

  private avaliarDanoQueda(pisoFinal: number, naAgua: boolean): void {
    const inicio = this.alturaInicioQueda;
    this.alturaInicioQueda = null;
    if (inicio === null || this.modoVooPermitido) return;
    const tiles = (inicio - pisoFinal) / ALTURA_LAJE_QUEDA;
    const impacto = avaliarImpactoQueda(tiles, naAgua);
    if (impacto.zeraEnergia) {
      this.energia = 0;
      this.pausaRegenEnergiaSeg = Math.max(this.pausaRegenEnergiaSeg, 1.0);
      this.emitirEnergia(true);
    }
    if (impacto.danoVida > 0 || impacto.zeraEnergia) {
      this.callbacks.onQuedaComDano?.(tiles, impacto.danoVida, impacto.zeraEnergia);
    }
  }

  private emitirEnergia(forcar = false): void {
    if (forcar || Math.abs(this.energia - this.ultimaEnergiaEmitida) >= 0.4 || (this.energia >= 99.9 && this.ultimaEnergiaEmitida < 100)) {
      this.ultimaEnergiaEmitida = this.energia;
      this.callbacks.onEnergiaChange?.(this.energia);
    }
  }

  private emitirEnergiaCavalo(forcar = false): void {
    if (
      forcar ||
      Math.abs(this.energiaCavalo - this.ultimaEnergiaCavaloEmitida) >= 0.4 ||
      (this.energiaCavalo <= 0 && this.ultimaEnergiaCavaloEmitida > 0) ||
      (this.energiaCavalo >= 99.9 && this.ultimaEnergiaCavaloEmitida < 100)
    ) {
      this.ultimaEnergiaCavaloEmitida = this.energiaCavalo;
      this.callbacks.onEnergiaCavaloChange?.(this.energiaCavalo);
    }
  }

  private emitirImunidadeEsquiva(forcar = false): void {
    if (
      forcar ||
      (this.imunidadeEsquivaSeg === 0 && this.ultimaImunidadeEmitida > 0) ||
      Math.abs(this.imunidadeEsquivaSeg - this.ultimaImunidadeEmitida) >= 0.03
    ) {
      this.ultimaImunidadeEmitida = this.imunidadeEsquivaSeg;
      this.callbacks.onEsquivaEstadoChange?.(this.imunidadeEsquivaSeg);
    }
  }

  posicionarNoTile(gx: number, gz: number, yawOpcional?: number, pitchOpcional?: number): void {
    const metade = this.tamanhoMapa * 0.5;
    this.posicao.x = gx - metade + 0.5;
    this.posicao.z = gz - metade + 0.5;
    if (yawOpcional !== undefined) {
      this.yaw = yawOpcional;
      this.yawInicial = yawOpcional;
    }
    if (pitchOpcional !== undefined) {
      this.pitch = clamp(pitchOpcional, -PITCH_FP_MAX, PITCH_FP_MAX);
    }
    const hSolo = this.avaliarAlturaSolo(this.posicao.x, this.posicao.z);
    const naAgua = hSolo < ALTURA_AGUA_MAR - 0.02;
    this.footY = naAgua ? Math.max(hSolo, ALTURA_AGUA_MAR - PROFUNDIDADE_AGUA_CORPO) : Math.max(ALTURA_AGUA_MAR, hSolo);
    this.velY = 0;
    this.noChao = true;
    this.alturaInicioQueda = null;
    this.naAguaAtual = naAgua;
    this.noGeloAtual = false;
    this.velGeloX = 0;
    this.velGeloZ = 0;
    this.pesoAgua = naAgua ? 1 : 0;
    this.escalando = false;
    this.subindoEscada = false;
    this.escadaAtiva = null;
    this.escadaAlinhandoTopo = false;
    this.escadaPitchOffset = 0;
    this.escPitchOffset = 0;
    this.escRollOffset = 0;
    this.imunidadeEsquivaSeg = 0;
    this.duploToqueEsquiva = criarEstadoDuploToqueEsquiva();
    this.emitirImunidadeEsquiva(true);
    this.ganchoAtivo = false;
    this.emPulo = false;
    this.dashAtivo = false;
    this.dashAlvoCombate = null;
    this.voando = false;
    this.vooAlvo = 'solo';
    this.velVooY = 0;
    this.ultimoTileVooGx = Number.NaN;
    this.ultimoTileVooGz = Number.NaN;
    this.eyeYAtual = this.footY + OLHO_ALTURA;
    this.posicao.y = this.eyeYAtual;
    this.energia = 100;
    this.exaustoCorrida = false;
    this.pausaRegenEnergiaSeg = 0;
    this.emitirEnergia(true);
    this.aplicarOrientacao();
  }

  posicionarNoMundo(cenaX: number, cenaZ: number, yawOpcional?: number, pitchOpcional?: number): void {
    this.posicao.x = cenaX;
    this.posicao.z = cenaZ;
    if (yawOpcional !== undefined) {
      this.yaw = yawOpcional;
      this.yawInicial = yawOpcional;
      this.cavaloYaw = yawOpcional;
    }
    if (pitchOpcional !== undefined) {
      this.pitch = clamp(pitchOpcional, -PITCH_FP_MAX, PITCH_FP_MAX);
    }
    const hSolo = this.avaliarAlturaSolo(this.posicao.x, this.posicao.z);
    const naAgua = hSolo < ALTURA_AGUA_MAR - 0.02;
    this.footY = naAgua ? Math.max(hSolo, ALTURA_AGUA_MAR - PROFUNDIDADE_AGUA_CORPO) : Math.max(ALTURA_AGUA_MAR, hSolo);
    this.velY = 0;
    this.noChao = true;
    this.alturaInicioQueda = null;
    this.naAguaAtual = naAgua;
    this.noGeloAtual = false;
    this.velGeloX = 0;
    this.velGeloZ = 0;
    this.pesoAgua = naAgua ? 1 : 0;
    this.escalando = false;
    this.subindoEscada = false;
    this.escadaAtiva = null;
    this.escadaAlinhandoTopo = false;
    this.escadaPitchOffset = 0;
    this.escPitchOffset = 0;
    this.escRollOffset = 0;
    this.imunidadeEsquivaSeg = 0;
    this.duploToqueEsquiva = criarEstadoDuploToqueEsquiva();
    this.emitirImunidadeEsquiva(true);
    this.ganchoAtivo = false;
    this.emPulo = false;
    this.dashAtivo = false;
    this.dashAlvoCombate = null;
    this.voando = false;
    this.vooAlvo = 'solo';
    this.velVooY = 0;
    this.ultimoTileVooGx = Number.NaN;
    this.ultimoTileVooGz = Number.NaN;
    this.eyeYAtual = this.footY + OLHO_ALTURA;
    this.posicao.y = this.eyeYAtual;
    this.energia = 100;
    this.exaustoCorrida = false;
    this.pausaRegenEnergiaSeg = 0;
    this.emitirEnergia(true);
    this.aplicarOrientacao();
  }

  obterTileAtual(): [number, number] {
    const metade = this.tamanhoMapa * 0.5;
    return [
      Math.floor(this.posicao.x + metade),
      Math.floor(this.posicao.z + metade),
    ];
  }

  obterFrenteHorizontal(out: THREE.Vector3): THREE.Vector3 {
    out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    return out;
  }

  girar(deltaYawRad: number): void {
    this.yaw += deltaYawRad;
    this.aplicarOrientacao();
  }

  resetarOrientacao(): void {
    this.yaw = this.yawInicial;
    this.pitch = -0.05;
    this.aplicarOrientacao();
  }

  redimensionar(largura: number, altura: number): void {
    this.largura = Math.max(1, largura);
    this.altura = Math.max(1, altura);
    this.camera.aspect = this.largura / this.altura;
    this.camera.updateProjectionMatrix();
  }

  obterEstadoCaverna(): EstadoVerticalCaverna {
    return this.estadoCaverna;
  }

  private avaliarAlturaSolo(wx: number, wz: number, yRef?: number): number {
    if (this.callbacks.onConsultarCaverna && (yRef !== undefined || this.estadoCaverna !== 'superficie')) {
      const refY = yRef ?? this.footY;
      const cav = this.callbacks.onConsultarCaverna(wx, refY, wz);
      if (cav?.emCaverna) {
        return cav.pisoY;
      }
    }
    let hBase: number;
    if (!this.mapa || !this.elevacao) {
      hBase = ALTURA_AGUA_MAR;
    } else {
      const tam = this.tamanhoMapa;
      const metade = tam * 0.5;
      const fx = wx + metade;
      const fz = wz + metade;
      if (fx < 0 || fz < 0 || fx >= tam - 0.001 || fz >= tam - 0.001) {
        hBase = this.callbacks.onAvaliarAlturaGlobal?.(wx, wz) ?? ALTURA_AGUA_MAR;
      } else {
        const gx = Math.floor(fx);
        const gz = Math.floor(fz);
        const u = clamp(fx - gx, 0, 1);
        const v = clamp(fz - gz, 0, 1);
        hBase = avaliarAlturaSuperficieMapa(this.mapa, gx, gz, u, v, this.callbacks.onAmostraBordaGlobal);
      }
    }
    const hGelo = this.callbacks.onAvaliarGeloTerreno?.(wx, wz) ?? null;
    return hGelo !== null && hGelo > hBase ? hGelo : hBase;
  }

  /** Estima o gradiente contínuo (dh/dx, dh/dz) ao redor de (wx, wz). */
  private avaliarGradiente(wx: number, wz: number): [number, number, number] {
    const eps = 0.28;
    const hE = this.avaliarAlturaSolo(wx + eps, wz);
    const hW = this.avaliarAlturaSolo(wx - eps, wz);
    const hS = this.avaliarAlturaSolo(wx, wz + eps);
    const hN = this.avaliarAlturaSolo(wx, wz - eps);
    const dhdx = (hE - hW) / (2 * eps);
    const dhdz = (hS - hN) / (2 * eps);
    const inclLajes = Math.hypot(dhdx, dhdz) / ALTURA_LAJE;
    return [dhdx, dhdz, inclLajes];
  }

  private avaliarElevacaoRapidaEm(wx: number, wz: number): number {
    if (this.mapa && this.elevacao) {
      const tam = this.tamanhoMapa;
      const metade = tam * 0.5;
      const fx = wx + metade;
      const fz = wz + metade;
      if (fx >= 0 && fz >= 0 && fx < tam - 0.001 && fz < tam - 0.001) {
        const gx = Math.floor(fx);
        const gz = Math.floor(fz);
        return Math.max(ALTURA_AGUA_MAR, this.elevacao[gz * tam + gx]);
      }
    }
    return this.callbacks.onAvaliarElevacaoRapidaGlobal?.(wx, wz) ?? ALTURA_AGUA_MAR;
  }

  private aplicarOrientacao(): void {
    // Empurra a posição visual da câmera para fora de paredes próximas (suspenso durante escalada/voo para evitar custo e trancos)
    let cx = this.posicao.x;
    let cz = this.posicao.z;
    const cavAtual = this.callbacks.onConsultarCaverna?.(cx, this.footY, cz) ?? null;
    const dentroCav = Boolean(cavAtual?.emCaverna && !cavAtual.ehAcessoExterior);
    const hCentro = cavAtual?.emCaverna
      ? cavAtual.pisoY
      : this.voando
        ? this.avaliarElevacaoRapidaEm(cx, cz)
        : this.avaliarAlturaSolo(cx, cz);
    let cy = Math.max(this.posicao.y, hCentro + 0.36);
    if (dentroCav && cavAtual) {
      const tetoOlho = cavAtual.tetoY - 0.18;
      if (cy > tetoOlho) cy = Math.max(hCentro + 0.36, tetoOlho);
    }

    if (!this.voando && !this.escalando && !this.subindoEscada && !this.escadaAlinhandoTopo && !this.ganchoAtivo) {
      const rClip = 0.22;
      const limY = cy - 0.06;
      const diag = rClip * 0.7071;
      let pushX = 0;
      let pushZ = 0;
      const checarParede = (ox: number, oz: number) => {
        if (dentroCav && this.callbacks.onConsultarCaverna) {
          const cv = this.callbacks.onConsultarCaverna(cx + ox, this.footY, cz + oz);
          if (cv && !cv.andavel) {
            const len = Math.hypot(ox, oz) || 1;
            pushX -= (ox / len) * 0.09;
            pushZ -= (oz / len) * 0.09;
          }
          return;
        }
        const h = this.avaliarAlturaSolo(cx + ox, cz + oz);
        if (h > limY) {
          const len = Math.hypot(ox, oz) || 1;
          pushX -= (ox / len) * 0.09;
          pushZ -= (oz / len) * 0.09;
        }
      };
      checarParede(rClip, 0);
      checarParede(-rClip, 0);
      checarParede(0, rClip);
      checarParede(0, -rClip);
      checarParede(diag, diag);
      checarParede(-diag, diag);
      checarParede(diag, -diag);
      checarParede(-diag, -diag);

      const pLen = Math.hypot(pushX, pushZ);
      if (pLen > 1e-4) {
        const maxPush = 0.22;
        const esc = pLen > maxPush ? maxPush / pLen : 1;
        const nx = cx + pushX * esc;
        const nz = cz + pushZ * esc;
        if (dentroCav && this.callbacks.onConsultarCaverna) {
          const cvN = this.callbacks.onConsultarCaverna(nx, this.footY, nz);
          if (!cvN || cvN.andavel) {
            cx = nx;
            cz = nz;
          }
        } else if (this.avaliarAlturaSolo(nx, nz) <= cy - 0.08) {
          cx = nx;
          cz = nz;
        }
      }
    }

    const pitchEfetivo = clamp(
      this.pitch + this.escPitchOffset + this.escadaPitchOffset + this.sonoOffsetPitch,
      -PITCH_FP_MAX,
      PITCH_FP_MAX,
    );
    this.camera.position.set(cx, cy + this.sonoOffsetY, cz);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = pitchEfetivo;
    this.camera.rotation.z = this.escRollOffset;
    this.camera.updateMatrixWorld();

    const cosP = Math.cos(pitchEfetivo);
    this.dirParaCamera.set(
      Math.sin(this.yaw) * cosP,
      Math.max(0.15, -Math.sin(pitchEfetivo)),
      Math.cos(this.yaw) * cosP,
    ).normalize();
  }

  obterTileNaTela(clientX: number, clientY: number, usarCentro = false): [number, number] | null {
    if (!this.elevacao) return null;
    if (usarCentro) {
      _ndc.set(0, 0);
    } else {
      const rect = this.dom.getBoundingClientRect();
      _ndc.set(
        ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
        -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1,
      );
    }
    _raycaster.setFromCamera(_ndc, this.camera);
    _ray.copy(_raycaster.ray);

    const tam = this.tamanhoMapa;
    const metade = tam * 0.5;
    const maxDist = 28;
    const passo = 0.22;

    for (let t = 0.4; t <= maxDist; t += passo) {
      const px = _ray.origin.x + _ray.direction.x * t;
      const py = _ray.origin.y + _ray.direction.y * t;
      const pz = _ray.origin.z + _ray.direction.z * t;
      const gx = Math.floor(px + metade);
      const gz = Math.floor(pz + metade);
      let h: number;
      if (gx < 0 || gz < 0 || gx >= tam || gz >= tam) {
        const hg = this.callbacks.onAvaliarAlturaGlobal?.(px, pz);
        if (hg === null || hg === undefined) continue;
        h = Math.max(ALTURA_AGUA_MAR, hg);
      } else {
        const u = clamp(px + metade - gx, 0, 1);
        const v = clamp(pz + metade - gz, 0, 1);
        h = this.mapa
          ? Math.max(
              ALTURA_AGUA_MAR,
              avaliarAlturaSuperficieMapa(this.mapa, gx, gz, u, v, this.callbacks.onAmostraBordaGlobal),
            )
          : Math.max(ALTURA_AGUA_MAR, this.elevacao[gz * tam + gx]);
      }
      if (py <= h + 0.08) {
        return [gx, gz];
      }
    }

    if (_ray.direction.y < -0.02 && _ray.intersectPlane(_planoMar, _hit)) {
      const dist = _hit.distanceTo(_ray.origin);
      if (dist <= 40) {
        const gx = Math.floor(_hit.x + metade);
        const gz = Math.floor(_hit.z + metade);
        return [gx, gz];
      }
    }
    return null;
  }

  obterCantosVisiveis(): Array<[number, number]> {
    const metade = this.tamanhoMapa * 0.5;
    const inv = 1 / this.tamanhoMapa;
    const alcance = Math.min(28, this.tamanhoMapa * 0.22);
    const meiaAbertura = 0.62;

    const px = this.posicao.x;
    const pz = this.posicao.z;

    const fx0 = px - Math.sin(this.yaw - meiaAbertura) * alcance;
    const fz0 = pz - Math.cos(this.yaw - meiaAbertura) * alcance;
    const fx1 = px - Math.sin(this.yaw + meiaAbertura) * alcance;
    const fz1 = pz - Math.cos(this.yaw + meiaAbertura) * alcance;

    const bx0 = px + Math.cos(this.yaw) * 1.4;
    const bz0 = pz - Math.sin(this.yaw) * 1.4;
    const bx1 = px - Math.cos(this.yaw) * 1.4;
    const bz1 = pz + Math.sin(this.yaw) * 1.4;

    this.cantosVisiveis[0][0] = (fx0 + metade) * inv;
    this.cantosVisiveis[0][1] = (fz0 + metade) * inv;
    this.cantosVisiveis[1][0] = (fx1 + metade) * inv;
    this.cantosVisiveis[1][1] = (fz1 + metade) * inv;
    this.cantosVisiveis[2][0] = (bx1 + metade) * inv;
    this.cantosVisiveis[2][1] = (bz1 + metade) * inv;
    this.cantosVisiveis[3][0] = (bx0 + metade) * inv;
    this.cantosVisiveis[3][1] = (bz0 + metade) * inv;
    return this.cantosVisiveis;
  }

  /** Retorna os 4 cantos do cone de visão em coordenadas de cena (para conversão direta ao mundo infinito no minimapa). */
  obterCantosVisiveisCena(): Array<[number, number]> {
    const alcance = Math.min(28, this.tamanhoMapa * 0.22);
    const meiaAbertura = 0.62;
    const px = this.posicao.x;
    const pz = this.posicao.z;

    this.cantosVisiveisCena[0][0] = px - Math.sin(this.yaw - meiaAbertura) * alcance;
    this.cantosVisiveisCena[0][1] = pz - Math.cos(this.yaw - meiaAbertura) * alcance;
    this.cantosVisiveisCena[1][0] = px - Math.sin(this.yaw + meiaAbertura) * alcance;
    this.cantosVisiveisCena[1][1] = pz - Math.cos(this.yaw + meiaAbertura) * alcance;
    this.cantosVisiveisCena[2][0] = px - Math.cos(this.yaw) * 1.4;
    this.cantosVisiveisCena[2][1] = pz + Math.sin(this.yaw) * 1.4;
    this.cantosVisiveisCena[3][0] = px + Math.cos(this.yaw) * 1.4;
    this.cantosVisiveisCena[3][1] = pz - Math.sin(this.yaw) * 1.4;
    return this.cantosVisiveisCena;
  }

  private podeSubirPara(
    nx: number,
    nz: number,
    oldX: number,
    oldZ: number,
    baseFootY: number,
  ): boolean {
    const limite = this.noChao
      ? baseFootY + 4.0 * this.multiplicadorSubirEncostas * ALTURA_LAJE + 0.08
      : baseFootY + 2.5 * this.multiplicadorSubirEncostas * ALTURA_LAJE + 0.05;

    const dx = nx - oldX;
    const dz = nz - oldZ;

    // Testa o centro e 8 pontos ao redor do corpo contra paredes.
    // Se um ponto já estava encostado/sobreposto à parede (costas ou lateral),
    // permite sair/afastar-se ou deslizar paralelamente em vez de travar o jogador.
    const r = 0.26;
    const d = r * 0.7071;
    const pontos: ReadonlyArray<readonly [number, number]> = [
      [0, 0],
      [r, 0], [-r, 0], [0, r], [0, -r],
      [d, d], [-d, d], [d, -d], [-d, -d],
    ];

    for (let i = 0; i < pontos.length; i++) {
      const ox = pontos[i][0];
      const oz = pontos[i][1];
      if (this.estadoCaverna !== 'superficie' && this.callbacks.onConsultarCaverna) {
        const cvNew = this.callbacks.onConsultarCaverna(nx + ox, baseFootY, nz + oz);
        if (cvNew && !cvNew.andavel && !cvNew.ehAcessoExterior && cvNew.localU >= ENTRADA_CAVERNA_U) {
          const cvOld = this.callbacks.onConsultarCaverna(oldX + ox, baseFootY, oldZ + oz);
          if (cvOld?.andavel && !cvOld.ehAcessoExterior) return false;
          if (dx * ox + dz * oz > 1e-5 && baseFootY < cvNew.tetoY - 0.1) return false;
          continue;
        }
        if (cvNew?.emCaverna) {
          if (cvNew.pisoY > limite) return false;
          continue;
        }
      }
      const hNew = this.avaliarAlturaSolo(nx + ox, nz + oz, baseFootY);
      if (hNew <= limite) continue;
      if (ox === 0 && oz === 0) {
        // Permite recuar para um ponto mais baixo mesmo se já estiver dentro de uma encosta íngreme
        const hOldCentro = this.avaliarAlturaSolo(oldX, oldZ, baseFootY);
        if (hNew >= hOldCentro - 0.005) return false;
        continue;
      }
      const hOld = this.avaliarAlturaSolo(oldX + ox, oldZ + oz, baseFootY);
      if (hOld <= limite) {
        // Novo contato com parede: bloqueia penetração
        return false;
      }
      // Já estava encostado nessa direção: só bloqueia se estiver avançando MAIS contra a parede
      if (dx * ox + dz * oz > 1e-5) {
        return false;
      }
    }
    return true;
  }

  private tentarIniciarEscalada(baseFootY: number): boolean {
    if (this.modoMontaria || this.energia < ENERGIA_MIN_ESCALADA) return false;
    _frente.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));

    const minSubida = ALTURA_PULO + 0.02;
    const maxSubida = ALTURA_MAX_ESCALADA * this.multiplicadorSubirEncostas + 0.14;
    const distancias = [0.65, 0.95, 1.25];

    for (let k = 0; k < distancias.length; k++) {
      const d = distancias[k];
      const ax = this.posicao.x + _frente.x * d;
      const az = this.posicao.z + _frente.z * d;
      if (this.callbacks.onAvaliarSobrePonte?.(ax, az, baseFootY, RAIO_JOGADOR)) {
        continue;
      }
      const hAlvo = this.avaliarAlturaSolo(ax, az);
      const subida = hAlvo - baseFootY;
      if (subida > minSubida && subida <= maxSubida) {
        // Garante que o topo do tile adjacente superior seja relativamente apoiável
        const alvoFinalX = this.posicao.x + _frente.x * Math.max(d, 0.85);
        const alvoFinalZ = this.posicao.z + _frente.z * Math.max(d, 0.85);
        if (this.callbacks.onAvaliarSobrePonte?.(alvoFinalX, alvoFinalZ, baseFootY, RAIO_JOGADOR)) {
          continue;
        }
        const hFinal = this.avaliarAlturaSolo(alvoFinalX, alvoFinalZ);
        if (hFinal - hAlvo > 0.38) continue;

        this.escalando = true;
        this.escaladaT = 0;
        this.escInicioX = this.posicao.x;
        this.escInicioZ = this.posicao.z;
        this.escInicioFootY = this.footY;
        this.escAlvoX = alvoFinalX;
        this.escAlvoZ = alvoFinalZ;
        this.escAlvoFootY = Math.max(hAlvo, hFinal);
        this.velY = 0;
        this.noChao = false;
        this.emPulo = false;
        // Escalada sempre consome toda a barra de energia
        this.energia = 0;
        this.emitirEnergia(true);
        return true;
      }
    }
    return false;
  }

  definirBloqueadoInput(bloqueado: boolean): void {
    this.bloqueadoInput = bloqueado;
    if (bloqueado) {
      this.teclas.clear();
      this.arrastando = false;
    }
  }

  definirEnergiaMax(max: number): void {
    this.energiaMax = clamp(max, 0, 300);
    if (this.energia > this.energiaMax) {
      this.energia = this.energiaMax;
      this.emitirEnergia();
    }
  }

  definirModoMontaria(ativo: boolean): void {
    const mudouParaAtivo = ativo && !this.modoMontaria;
    this.modoMontaria = ativo;
    if (ativo) {
      if (mudouParaAtivo) {
        this.cavaloYaw = this.yaw;
      }
      this.subindoEscada = false;
      this.escadaAtiva = null;
      this.escadaAlinhandoTopo = false;
      this.escalando = false;
      this.escPitchOffset = 0;
      this.escRollOffset = 0;
      this.escadaPitchOffset = 0;
      this.dashAtivo = false;
    } else {
      this.movimentoCavaloCorrendo = false;
    }
  }

  iniciarMontaria(cavaloMundoYaw: number, energiaInicial: number, manterCameraYaw = false): void {
    const cavYawCam = cavaloMundoYaw + Math.PI;
    this.cavaloYaw = cavYawCam;
    if (!manterCameraYaw) {
      this.yaw = cavYawCam;
    }
    this.energiaCavalo = clamp(energiaInicial, 0, ENERGIA_MAX_CAVALO);
    this.modoMontaria = true;
    this.subindoEscada = false;
    this.escadaAtiva = null;
    this.escadaAlinhandoTopo = false;
    this.escalando = false;
    this.escPitchOffset = 0;
    this.escRollOffset = 0;
    this.escadaPitchOffset = 0;
    this.dashAtivo = false;
    this.movimentoCavaloCorrendo = false;
    this.emitirEnergiaCavalo(true);
    this.aplicarOrientacao();
  }

  restaurarCavaloMontado(energiaInicial: number): void {
    this.cavaloYaw = this.yaw;
    this.energiaCavalo = clamp(energiaInicial, 0, ENERGIA_MAX_CAVALO);
    this.modoMontaria = true;
    this.dashAtivo = false;
    this.movimentoCavaloCorrendo = false;
    this.emitirEnergiaCavalo(true);
  }

  estaEmMontaria(): boolean {
    return this.modoMontaria;
  }

  obterCavaloYaw(): number {
    return this.cavaloYaw;
  }

  obterFootY(): number {
    return this.footY;
  }

  obterEnergiaCavalo(): number {
    return this.energiaCavalo;
  }

  obterVelocidadeVertical(): number {
    return this.velY;
  }

  estaCorrendoMontaria(): boolean {
    return this.movimentoCavaloCorrendo;
  }

  estaEmMovimentoMontaria(): boolean {
    return this.modoMontaria && this.emMovimentoAtual;
  }

  adicionarEnergia(delta: number): void {
    if ((this.modoVooPermitido || this.energiaInfinita) && delta < 0) return;
    this.energia = clamp(this.energia + delta, 0, this.energiaMax);
    this.emitirEnergia();
  }

  definirEstadoSonoAnim(frac: number): void {
    const f = clamp(frac, 0, 1);
    const ease = f * f * (3 - 2 * f);
    this.sonoOffsetY = -1.18 * ease;
    this.sonoOffsetPitch = -0.34 * ease;
    this.aplicarOrientacao();
  }

  atualizar(dt: number, desabilitarDamping = false): void {
    if (!this.ativo) return;
    if (this.bloqueadoInput) {
      this.aplicarOrientacao();
      return;
    }
    const dtLim = Math.min(dt, 0.06);
    this.tempoAcum += dtLim;
    if (this.imunidadeEsquivaSeg > 0) {
      this.imunidadeEsquivaSeg = avancarTimerImunidade(this.imunidadeEsquivaSeg, dtLim);
      this.emitirImunidadeEsquiva();
    }

    // Animação contínua de escalada (sobe inclinando a câmera suavemente para cima e se alinha no topo)
    if (this.escalando) {
      this.escaladaT = Math.min(1, this.escaladaT + dtLim / DURACAO_ESCALADA);
      const t = this.escaladaT;

      const faseSubida = 0.56;
      let horizFrac: number;
      let vertFrac: number;
      if (t <= faseSubida) {
        const u = t / faseSubida;
        vertFrac = 1 - Math.pow(1 - u, 3); // easeOutCubic rápido para cima
        horizFrac = u * 0.24;
      } else {
        const u = (t - faseSubida) / (1 - faseSubida);
        const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        vertFrac = 1.0 + Math.sin(u * Math.PI) * 0.04;
        horizFrac = 0.24 + ease * 0.76;
      }

      this.posicao.x = THREE.MathUtils.lerp(this.escInicioX, this.escAlvoX, horizFrac);
      this.posicao.z = THREE.MathUtils.lerp(this.escInicioZ, this.escAlvoZ, horizFrac);
      this.footY = THREE.MathUtils.lerp(this.escInicioFootY, this.escAlvoFootY, vertFrac);
      this.eyeYAtual = this.footY + OLHO_ALTURA;
      this.posicao.y = this.eyeYAtual;

      // Balanço suave: inclina para cima ao subir e realinha exatamente para frente ao pousar
      this.escPitchOffset = Math.sin(Math.pow(t, 0.72) * Math.PI) * 0.36;
      this.escRollOffset = Math.sin(t * Math.PI * 2) * 0.042;
      this.energia = 0;
      this.emitirEnergia();
      this.aplicarOrientacao();

      if (t >= 1) {
        this.escalando = false;
        this.escPitchOffset = 0;
        this.escRollOffset = 0;
        this.footY = this.escAlvoFootY;
        this.eyeYAtual = this.footY + OLHO_ALTURA;
        this.posicao.y = this.eyeYAtual;
        this.velY = 0;
        this.noChao = true;
        this.emPulo = false;
        this.alturaInicioQueda = null;
        this.aplicarOrientacao();
      }
      return;
    }

    // Transição suave dando um passo para frente sobre a borda ao concluir a escada de parede
    if (this.escadaAlinhandoTopo) {
      this.escadaTopoT = Math.min(1, this.escadaTopoT + dtLim / DURACAO_TOPO_ESCADA);
      const t = this.escadaTopoT;
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      this.posicao.x = THREE.MathUtils.lerp(this.escadaTopoIniX, this.escadaTopoAlvoX, ease);
      this.posicao.z = THREE.MathUtils.lerp(this.escadaTopoIniZ, this.escadaTopoAlvoZ, ease);
      this.footY = THREE.MathUtils.lerp(
        this.escadaTopoIniY,
        this.escadaTopoAlvoY,
        Math.min(1, t * 1.15),
      );
      this.eyeYAtual = this.footY + OLHO_ALTURA;
      this.posicao.y = this.eyeYAtual;
      this.escadaPitchOffset = THREE.MathUtils.lerp(
        this.escadaPitchOffset,
        0,
        1 - Math.exp(-9 * dtLim),
      );
      this.aplicarOrientacao();

      if (t >= 1) {
        this.escadaAlinhandoTopo = false;
        this.escadaAtiva = null;
        this.footY = this.escadaTopoAlvoY;
        this.eyeYAtual = this.footY + OLHO_ALTURA;
        this.posicao.y = this.eyeYAtual;
        this.velY = 0;
        this.noChao = true;
        this.emPulo = false;
        this.alturaInicioQueda = null;
      }
      return;
    }

    // Subida em corda com gancho: aperta W para subir em direção ao tile travado, nunca desce, balanço leve e consumo suave de energia
    if (this.ganchoAtivo) {
      const segurandoSubir = this.teclas.has('KeyW') || this.teclas.has('ArrowUp');
      const dx = this.ganchoAlvoX - this.posicao.x;
      const dy = this.ganchoAlvoY - this.footY;
      const dz = this.ganchoAlvoZ - this.posicao.z;
      const dHoriz = Math.hypot(dx, dz);
      const distTotal = Math.hypot(dx, dy, dz);

      if (segurandoSubir) {
        if (!this.energiaInfinita && !this.energiaTravadaSobrevivencia && this.energia > 0) {
          this.energia = Math.max(0, this.energia - 5.0 * this.multiplicadorCustoEnergia * dtLim);
          this.pausaRegenEnergiaSeg = Math.max(this.pausaRegenEnergiaSeg, 0.25);
          this.emitirEnergia();
        }
        const velCorda = 4.4;
        if (dy > 0.35 && dHoriz > 0.35) {
          // Sobe verticalmente primeiro perto do paredão para não atravessar a borda antes do topo
          const passoY = Math.min(dy, velCorda * 1.15 * dtLim);
          const avHoriz = Math.min(dHoriz, velCorda * 0.42 * dtLim);
          this.footY += passoY;
          this.posicao.x = clamp(this.posicao.x + (dx / dHoriz) * avHoriz, this.limMinX, this.limMaxX);
          this.posicao.z = clamp(this.posicao.z + (dz / dHoriz) * avHoriz, this.limMinZ, this.limMaxZ);
        } else if (distTotal > 0.001) {
          const passo = Math.min(distTotal, velCorda * dtLim);
          const nx = this.posicao.x + (dx / distTotal) * passo;
          const nz = this.posicao.z + (dz / distTotal) * passo;
          // Nunca desce abaixo do pé atual enquanto estiver subindo até o tile
          const ny = dy > 0 ? this.footY + (dy / distTotal) * passo : this.footY;
          this.posicao.x = clamp(nx, this.limMinX, this.limMaxX);
          this.posicao.z = clamp(nz, this.limMinZ, this.limMaxZ);
          this.footY = ny;
        }
        this.ganchoSwayFase += dtLim * 8.4;
        this.escRollOffset = THREE.MathUtils.lerp(
          this.escRollOffset,
          Math.sin(this.ganchoSwayFase) * 0.065,
          1 - Math.exp(-10 * dtLim),
        );
        this.escPitchOffset = THREE.MathUtils.lerp(
          this.escPitchOffset,
          0.06 + Math.sin(this.ganchoSwayFase * 2) * 0.028,
          1 - Math.exp(-8 * dtLim),
        );
      } else {
        // Suspenso parado na corda: nunca desce e mantém leve balanço pendular
        this.escRollOffset = THREE.MathUtils.lerp(
          this.escRollOffset,
          Math.sin(this.tempoAcum * 2.1) * 0.018,
          1 - Math.exp(-6 * dtLim),
        );
        this.escPitchOffset = THREE.MathUtils.lerp(
          this.escPitchOffset,
          0.03,
          1 - Math.exp(-6 * dtLim),
        );
      }

      const dRestHoriz = Math.hypot(this.ganchoAlvoX - this.posicao.x, this.ganchoAlvoZ - this.posicao.z);
      const dRestY = Math.abs(this.ganchoAlvoY - this.footY);
      const bobCorda = segurandoSubir ? Math.sin(this.ganchoSwayFase * 2) * 0.036 : 0;
      this.velY = 0;
      this.noChao = false;
      this.alturaInicioQueda = null;
      this.eyeYAtual = THREE.MathUtils.lerp(
        this.eyeYAtual,
        this.footY + OLHO_ALTURA,
        1 - Math.exp(-16 * dtLim),
      );
      this.posicao.y = this.eyeYAtual + bobCorda;
      this.aplicarOrientacao();

      if (dRestHoriz <= 0.34 && dRestY <= 0.34) {
        const hSoloFinal = this.avaliarAlturaSolo(this.ganchoAlvoX, this.ganchoAlvoZ);
        const topoObjFinal =
          this.callbacks.onObterTopoObjeto3D?.(this.ganchoAlvoX, this.ganchoAlvoZ, this.ganchoAlvoY + 0.5, RAIO_JOGADOR) ?? null;
        this.posicao.x = clamp(this.ganchoAlvoX, this.limMinX, this.limMaxX);
        this.posicao.z = clamp(this.ganchoAlvoZ, this.limMinZ, this.limMaxZ);
        this.footY = Math.max(this.ganchoAlvoY, hSoloFinal, topoObjFinal ?? -Infinity);
        this.eyeYAtual = this.footY + OLHO_ALTURA;
        this.posicao.y = this.eyeYAtual;
        this.velY = 0;
        this.noChao = true;
        this.emPulo = false;
        this.alturaInicioQueda = null;
        this.ganchoAtivo = false;
        this.escRollOffset = 0;
        this.escPitchOffset = 0;
        this.aplicarOrientacao();
        this.callbacks.onGanchoConcluido?.();
      }
      return;
    }

    const teclaFrente = this.teclas.has('KeyW') || this.teclas.has('ArrowUp');
    const teclaTras = this.teclas.has('KeyS') || this.teclas.has('ArrowDown');
    const teclaDireita = this.teclas.has('KeyD') || this.teclas.has('ArrowRight');
    const teclaEsquerda = this.teclas.has('KeyA') || this.teclas.has('ArrowLeft');

    let fwd = 0;
    let strafe = 0;
    let tentandoMover = false;
    if (this.modoMontaria) {
      const dirCav = avancarDirecaoCavaloMontado({
        cavaloYaw: this.cavaloYaw,
        cameraYaw: this.yaw,
        teclaFrente,
        teclaTras,
        teclaEsquerda,
        teclaDireita,
        dt: dtLim,
      });
      this.cavaloYaw = dirCav.cavaloYaw;
      this.yaw = dirCav.cameraYaw;
      fwd = dirCav.fwd;
      strafe = 0;
      tentandoMover = dirCav.tentandoDeslocar;
    } else {
      if (teclaFrente) fwd += 1;
      if (teclaTras) fwd -= 1;
      if (teclaDireita) strafe += 1;
      if (teclaEsquerda) strafe -= 1;
      tentandoMover = fwd !== 0 || strafe !== 0;
    }
    const querPular = this.teclas.has('Space');
    const querCorrer = this.teclas.has('ShiftLeft') || this.teclas.has('ShiftRight');

    // 0. Entrada e movimentação vertical na escada de madeira amarrada fixada na parede (bloqueada em montaria)
    if (
      !this.voando &&
      !this.modoMontaria &&
      !this.subindoEscada &&
      fwd > 0 &&
      !querPular &&
      this.callbacks.onConsultarEscadaParede
    ) {
      _frente.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      const esc = this.callbacks.onConsultarEscadaParede(
        this.posicao.x,
        this.footY,
        this.posicao.z,
        _frente.x,
        _frente.z,
      );
      if (esc) {
        this.subindoEscada = true;
        this.escadaAtiva = esc;
        this.velY = 0;
        this.noChao = false;
        this.emPulo = false;
      }
    }

    if (this.subindoEscada && this.escadaAtiva) {
      const esc = this.escadaAtiva;

      // Soltar/pular ou recuar com S encerra a subida naturalmente
      if (querPular) {
        this.subindoEscada = false;
        this.escadaAtiva = null;
        this.velY = VEL_PULO * 0.78;
        this.noChao = false;
        this.emPulo = true;
        this.posicao.x = clamp(this.posicao.x + esc.normalX * 0.14, this.limMinX, this.limMaxX);
        this.posicao.z = clamp(this.posicao.z + esc.normalZ * 0.14, this.limMinZ, this.limMaxZ);
      } else if (fwd < 0) {
        this.subindoEscada = false;
        this.escadaAtiva = null;
        this.velY = 0;
      } else {
        // Permite deslocamento lateral suave; se afastar demais, sai da escada
        if (strafe !== 0) {
          _direita.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
          this.posicao.x = clamp(
            this.posicao.x + _direita.x * strafe * 1.9 * dtLim,
            this.limMinX,
            this.limMaxX,
          );
          this.posicao.z = clamp(
            this.posicao.z + _direita.z * strafe * 1.9 * dtLim,
            this.limMinZ,
            this.limMaxZ,
          );
        }

        const distEsc = Math.hypot(this.posicao.x - esc.x, this.posicao.z - esc.z);
        if (distEsc > 0.85 || this.footY < esc.yBase - 0.5) {
          this.subindoEscada = false;
          this.escadaAtiva = null;
        } else {
          // Mantém o jogador alinhado próximo à face da escada
          const alvoAlinhaX = esc.x + esc.normalX * 0.42;
          const alvoAlinhaZ = esc.z + esc.normalZ * 0.42;
          const kAlinha = 1 - Math.exp(-8 * dtLim);
          this.posicao.x = THREE.MathUtils.lerp(this.posicao.x, alvoAlinhaX, kAlinha);
          this.posicao.z = THREE.MathUtils.lerp(this.posicao.z, alvoAlinhaZ, kAlinha);

          // Sobe suavemente com W sem cair por gravidade
          if (fwd > 0) {
            this.footY += VEL_SUBIDA_ESCADA * dtLim;
            this.fasePasso += dtLim * 9.0;
          }
          this.velY = 0;
          this.noChao = false;

          // Inclina suavemente a câmera para ~+14° acima do horizonte se estiver olhando reto/baixo,
          // sem travar caso o jogador queira olhar ainda mais para cima
          const alvoOffsetPitch = Math.max(0, PITCH_MIN_SUBIDA_ESCADA - this.pitch);
          this.escadaPitchOffset = THREE.MathUtils.lerp(
            this.escadaPitchOffset,
            alvoOffsetPitch,
            1 - Math.exp(-5.5 * dtLim),
          );

          // Ao atingir o topo da coluna empilhada, dá um pequeno passo sobre a borda
          if (this.footY >= esc.yTopo - 0.08) {
            const topoX = clamp(esc.x - esc.normalX * 0.58, this.limMinX, this.limMaxX);
            const topoZ = clamp(esc.z - esc.normalZ * 0.58, this.limMinZ, this.limMaxZ);
            const hSoloTopo = this.avaliarAlturaSolo(topoX, topoZ);
            const topoObj =
              this.callbacks.onObterTopoObjeto3D?.(topoX, topoZ, esc.yTopo, RAIO_JOGADOR) ?? null;
            const apoio = topoObj !== null ? Math.max(hSoloTopo, topoObj) : hSoloTopo;
            const alvoY =
              apoio >= esc.yTopo - 0.65 && apoio <= esc.yTopo + 0.55 ? apoio : esc.yTopo;

            this.subindoEscada = false;
            this.escadaAlinhandoTopo = true;
            this.escadaTopoT = 0;
            this.escadaTopoIniX = this.posicao.x;
            this.escadaTopoIniZ = this.posicao.z;
            this.escadaTopoIniY = this.footY;
            this.escadaTopoAlvoX = topoX;
            this.escadaTopoAlvoZ = topoZ;
            this.escadaTopoAlvoY = alvoY;
            return;
          }

          const bobSubida = fwd > 0 ? Math.sin(this.fasePasso) * 0.035 : 0;
          this.eyeYAtual = THREE.MathUtils.lerp(
            this.eyeYAtual,
            this.footY + OLHO_ALTURA,
            1 - Math.exp(-16 * dtLim),
          );
          this.posicao.y = this.eyeYAtual + bobSubida;
          this.aplicarOrientacao();
          return;
        }
      }
    }

    // Devolve suavemente o pitch extra ao sair da escada (sem tranco)
    if (Math.abs(this.escadaPitchOffset) > 0.0005) {
      this.escadaPitchOffset = THREE.MathUtils.lerp(
        this.escadaPitchOffset,
        0,
        1 - Math.exp(-7 * dtLim),
      );
    } else {
      this.escadaPitchOffset = 0;
    }

    // 1. Amostra relevo, caverna e água atuais (em voo de cruzeiro dispensa gradiente/água para máxima eficiência)
    const emVooCruzeiro = this.voando && this.vooAlvo === 'voando';
    const cavAtualFrame = !emVooCruzeiro
      ? (this.callbacks.onConsultarCaverna?.(this.posicao.x, this.footY, this.posicao.z) ?? null)
      : null;
    this.estadoCaverna = cavAtualFrame?.emCaverna ? cavAtualFrame.estado : 'superficie';
    const emCavernaAtual = this.estadoCaverna !== 'superficie';

    const hSoloAtual = cavAtualFrame?.emCaverna
      ? cavAtualFrame.pisoY
      : emVooCruzeiro
        ? this.avaliarElevacaoRapidaEm(this.posicao.x, this.posicao.z)
        : this.avaliarAlturaSolo(this.posicao.x, this.posicao.z, this.footY);
    const [dhdx, dhdz, inclLajes] = emVooCruzeiro
      ? [0, 0, 0]
      : this.avaliarGradiente(this.posicao.x, this.posicao.z);
    const [gxAtual, gzAtual] = this.obterTileAtual();
    const dentro = gxAtual >= 0 && gzAtual >= 0 && gxAtual < this.tamanhoMapa && gzAtual < this.tamanhoMapa;
    const info = !emVooCruzeiro && !emCavernaAtual && dentro
      ? (this.callbacks.onObterInfoTerreno(gxAtual, gzAtual) ?? this.infoPadrao)
      : this.infoPadrao;

    const alturaGeloAtual = this.voando || emCavernaAtual
      ? null
      : (this.callbacks.onAvaliarGeloTerreno?.(this.posicao.x, this.posicao.z) ?? null);
    const emGelo = alturaGeloAtual !== null && !this.voando;
    const naAguaTerreno = this.voando || emCavernaAtual
      ? false
      : this.callbacks.onAvaliarAguaTerreno
        ? this.callbacks.onAvaliarAguaTerreno(this.posicao.x, this.posicao.z, this.footY)
        : hSoloAtual < ALTURA_AGUA_MAR - 0.03;
    const sobrePonte =
      info.naPonte ||
      (!emVooCruzeiro &&
        !emCavernaAtual &&
        Boolean(this.callbacks.onAvaliarSobrePonte?.(this.posicao.x, this.posicao.z, this.footY, RAIO_JOGADOR)));
    const naAgua =
      !this.voando && !emCavernaAtual && !emGelo && (naAguaTerreno || info.naAgua) && !sobrePonte && !info.naJangada;
    this.naAguaAtual = naAgua;

    const inclEfetiva = inclLajes / this.multiplicadorSubirEncostas;
    const emInclinacao3 = !this.voando && !naAgua && !sobrePonte && inclEfetiva >= 2.55 && inclEfetiva < 3.55;
    const emInclinacao4 = !this.voando && !naAgua && !sobrePonte && inclEfetiva >= 3.55;

    // 2. Energia e velocidade efetiva (na água nunca corre; mover na água gasta energia como corrida)
    if (this.energiaInfinita || this.modoVooPermitido) {
      this.exaustoCorrida = false;
    } else if (this.energia <= 1) {
      this.exaustoCorrida = true;
    } else if (this.exaustoCorrida) {
      const limiarRetomar = Math.min(this.energiaMax, ENERGIA_MIN_RETOMAR_CORRIDA);
      if (this.energia >= limiarRetomar && this.energia > 1) {
        this.exaustoCorrida = false;
      }
    }
    const mov = avaliarMovimentoEnergiaTerreno({
      naAgua,
      emInclinacao3,
      emInclinacao4,
      tentandoMover,
      querCorrer,
      energia: this.energia,
      dt: dtLim,
      multCustoGlobal: this.multiplicadorCustoEnergia,
      multCustoNado: this.multiplicadorCustoNado,
      exaustoCorrida: this.exaustoCorrida,
      modoMontaria: this.modoMontaria,
    });
    let gastandoEnergia = mov.gastandoEnergia;
    let correndo = mov.correndo;
    let velBase = mov.vel * this.multiplicadorVelocidade;
    if (this.modoMontaria && !this.voando) {
      const movCav = avancarEnergiaCavalo({
        energiaCavalo: this.energiaCavalo,
        tentandoDeslocar: tentandoMover,
        querCorrer,
        emInclinacao4,
        naAgua,
        dt: dtLim,
      });
      this.energiaCavalo = movCav.energiaCavalo;
      this.movimentoCavaloCorrendo = movCav.correndo;
      correndo = movCav.correndo;
      velBase = movCav.velCavalo * this.multiplicadorVelocidade;
      this.emitirEnergiaCavalo();
    } else {
      this.movimentoCavaloCorrendo = false;
    }
    const vel = this.voando ? velBase * 4 : velBase;
    if (this.energiaInfinita || this.modoVooPermitido) {
      this.energia = this.energiaMax;
      gastandoEnergia = false;
      this.exaustoCorrida = false;
    } else {
      this.energia = mov.energia;
      if (mov.esgotouCorrida) {
        this.exaustoCorrida = true;
        this.pausaRegenEnergiaSeg = Math.max(
          this.pausaRegenEnergiaSeg,
          PAUSA_EXAUSTAO_CORRIDA_SEG,
        );
        this.emitirEnergia(true);
      }
    }

    // 3. Escalada ao saltar + frente em paredes de até 6 tiles (consome toda a energia; desativada sobre pontes)
    if (!this.voando && !sobrePonte && querPular && fwd > 0 && this.tentarIniciarEscalada(this.footY)) {
      return;
    }

    // 3b. Pulo normal (Space): altura = 3 tiles, gasta energia (também impulsiona na água)
    const custoPulo =
      CUSTO_ENERGIA_PULO *
      this.multiplicadorCustoEnergia *
      (naAgua ? this.multiplicadorCustoNado : 1);
    if (!this.voando && querPular && (this.noChao || naAgua) && this.energia >= custoPulo * 0.45 && this.velY <= 0.25) {
      this.velY = naAgua ? VEL_PULO * 0.88 : VEL_PULO;
      this.noChao = false;
      this.emPulo = true;
      if (!this.energiaInfinita && !this.modoVooPermitido) {
        this.energia = Math.max(0, this.energia - custoPulo);
        gastandoEnergia = true;
      }
    }

    if (this.energiaTravadaSobrevivencia) {
      this.energia = 0;
      this.pausaRegenEnergiaSeg = Math.max(0, this.pausaRegenEnergiaSeg - dtLim);
    } else if (!gastandoEnergia) {
      const prox = atualizarRegenEnergia(
        this.energia,
        this.energiaMax,
        this.pausaRegenEnergiaSeg,
        dtLim,
        tentandoMover,
        false,
        this.multiplicadorRegenEnergia,
      );
      this.energia = prox.energia;
      this.pausaRegenEnergiaSeg = prox.pausaRestanteSeg;
    }
    this.emMovimentoAtual = tentandoMover;
    if (!this.energiaTravadaSobrevivencia && this.equilibrioMinPct > 0 && tentandoMover) {
      const pisoEq = (this.energiaMax * this.equilibrioMinPct) / 100;
      if (this.energia < pisoEq) {
        this.energia = pisoEq;
      }
    }
    this.emitirEnergia();

    // 4. Deslocamento horizontal (inclui dash lateral de combate e deslize em inclinação 4)
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dtLim);
    let moveX = 0;
    let moveZ = 0;
    let dashAlvoAtualFrame: { uid?: number; x: number; y: number; z: number } | null = null;
    const velHoriz =
      !this.noChao && !this.voando && this.emPulo && !naAgua
        ? vel * this.multiplicadorDistanciaPulo
        : vel;
    const yawMovimento = this.modoMontaria ? this.cavaloYaw : this.yaw;
    if (this.dashAtivo) {
      this.dashTimer -= dtLim;
      const frac = Math.max(0, this.dashTimer / this.dashDuracao);
      const velDash = this.dashVelocidade * (0.45 + 0.85 * frac);
      dashAlvoAtualFrame =
        (this.dashAlvoCombate?.uid !== undefined
          ? this.callbacks.onObterAlvoPorUid?.(this.dashAlvoCombate.uid)
          : null) ??
        this.callbacks.onObterAlvoCombate?.() ??
        this.dashAlvoCombate;
      if (dashAlvoAtualFrame) {
        this.dashAlvoCombate = dashAlvoAtualFrame;
        const dxOrb = dashAlvoAtualFrame.x - this.posicao.x;
        const dzOrb = dashAlvoAtualFrame.z - this.posicao.z;
        const dOrb = Math.hypot(dxOrb, dzOrb);
        if (dOrb > 0.05) {
          const fx = dxOrb / dOrb;
          const fz = dzOrb / dOrb;
          this.dashDirX = -fz * this.dashLado;
          this.dashDirZ = fx * this.dashLado;
        }
      }
      moveX = this.dashDirX * velDash * dtLim;
      moveZ = this.dashDirZ * velDash * dtLim;
    } else if (emGelo) {
      // Física de gelo: baixo atrito e deslize contínuo mesmo quando nenhuma tecla está pressionada
      let desX = 0;
      let desZ = 0;
      if (tentandoMover && velHoriz > 0) {
        const mag = Math.hypot(fwd, strafe);
        const nf = fwd / mag;
        const ns = strafe / mag;
        _frente.set(-Math.sin(yawMovimento), 0, -Math.cos(yawMovimento));
        _direita.set(Math.cos(yawMovimento), 0, -Math.sin(yawMovimento));
        const velGeloMax = velHoriz * 1.18;
        desX = (_frente.x * nf + _direita.x * ns) * velGeloMax;
        desZ = (_frente.z * nf + _direita.z * ns) * velGeloMax;
      }
      if (!this.noGeloAtual && tentandoMover && velHoriz > 0) {
        // Preserva imediatamente a velocidade de entrada ao pisar no gelo
        this.velGeloX = desX;
        this.velGeloZ = desZ;
      } else if (tentandoMover && velHoriz > 0) {
        const grip = 1 - Math.exp(-2.2 * dtLim);
        this.velGeloX += (desX - this.velGeloX) * grip;
        this.velGeloZ += (desZ - this.velGeloZ) * grip;
      } else {
        // Mesmo sem apertar teclas, continua deslizando com arrasto muito baixo
        const arrasto = Math.exp(-0.42 * dtLim);
        this.velGeloX *= arrasto;
        this.velGeloZ *= arrasto;
      }
      // Se o gelo tiver inclinação, a gravidade acelera suavemente o deslize na descida
      if (inclLajes > 0.08 && this.noChao) {
        const gLen = Math.hypot(dhdx, dhdz);
        if (gLen > 0.01) {
          this.velGeloX += (-dhdx / gLen) * 3.2 * dtLim;
          this.velGeloZ += (-dhdz / gLen) * 3.2 * dtLim;
        }
      }
      if (Math.hypot(this.velGeloX, this.velGeloZ) < 0.02) {
        this.velGeloX = 0;
        this.velGeloZ = 0;
      }
      moveX = this.velGeloX * dtLim;
      moveZ = this.velGeloZ * dtLim;
    } else if (!this.noChao && !this.voando && !naAgua && (this.velGeloX !== 0 || this.velGeloZ !== 0)) {
      // Saltou de cima do gelo: mantém embalo horizontal no ar
      if (tentandoMover && velHoriz > 0) {
        const mag = Math.hypot(fwd, strafe);
        const nf = fwd / mag;
        const ns = strafe / mag;
        _frente.set(-Math.sin(yawMovimento), 0, -Math.cos(yawMovimento));
        _direita.set(Math.cos(yawMovimento), 0, -Math.sin(yawMovimento));
        const gripAr = 1 - Math.exp(-1.5 * dtLim);
        this.velGeloX += ((_frente.x * nf + _direita.x * ns) * velHoriz - this.velGeloX) * gripAr;
        this.velGeloZ += ((_frente.z * nf + _direita.z * ns) * velHoriz - this.velGeloZ) * gripAr;
      }
      moveX = this.velGeloX * dtLim;
      moveZ = this.velGeloZ * dtLim;
    } else if (tentandoMover && velHoriz > 0) {
      this.velGeloX = 0;
      this.velGeloZ = 0;
      const mag = Math.hypot(fwd, strafe);
      const nf = fwd / mag;
      const ns = strafe / mag;
      _frente.set(-Math.sin(yawMovimento), 0, -Math.cos(yawMovimento));
      _direita.set(Math.cos(yawMovimento), 0, -Math.sin(yawMovimento));
      const fatorFrente = this.modoMontaria ? Math.abs(fwd) : 1;
      moveX = (_frente.x * nf + _direita.x * ns) * velHoriz * fatorFrente * dtLim;
      moveZ = (_frente.z * nf + _direita.z * ns) * velHoriz * fatorFrente * dtLim;
    } else if (emInclinacao4 && this.noChao) {
      this.velGeloX = 0;
      this.velGeloZ = 0;
      // Parou de se mover na inclinação 4: cai escorregando na direção da descida
      const gLen = Math.hypot(dhdx, dhdz);
      if (gLen > 0.01) {
        moveX = (-dhdx / gLen) * VEL_DESLIZE * dtLim;
        moveZ = (-dhdz / gLen) * VEL_DESLIZE * dtLim;
      }
    } else {
      this.velGeloX = 0;
      this.velGeloZ = 0;
    }
    this.noGeloAtual = emGelo;

    const brutoX = this.posicao.x + moveX;
    const brutoZ = this.posicao.z + moveZ;
    let bateuLimiteMundo =
      (brutoX < this.limMinX && moveX < -1e-4) ||
      (brutoX > this.limMaxX && moveX > 1e-4) ||
      (brutoZ < this.limMinZ && moveZ < -1e-4) ||
      (brutoZ > this.limMaxZ && moveZ > 1e-4);
    let candX = clamp(brutoX, this.limMinX, this.limMaxX);
    let candZ = clamp(brutoZ, this.limMinZ, this.limMaxZ);

    // Bloqueia subir inclinação > 4 tiles no chão (deslizando nos eixos independentemente)
    const oldX = this.posicao.x;
    const oldZ = this.posicao.z;
    if (!this.voando) {
      if (candX !== oldX && !this.podeSubirPara(candX, oldZ, oldX, oldZ, this.footY)) {
        candX = oldX;
      }
      if (candZ !== oldZ && !this.podeSubirPara(candX, candZ, candX, oldZ, this.footY)) {
        candZ = oldZ;
      }

      // Colisão 3D real contra árvores, pedras, cactos, cristais, minérios, ruínas e troncos
      if (this.callbacks.onResolverColisao3D) {
        const [rx, rz] = this.callbacks.onResolverColisao3D(
          candX,
          candZ,
          this.footY,
          ALTURA_PERSONAGEM,
          RAIO_JOGADOR,
        );
        if (rx < this.limMinX || rx > this.limMaxX || rz < this.limMinZ || rz > this.limMaxZ) {
          bateuLimiteMundo = true;
        }
        candX = clamp(rx, this.limMinX, this.limMaxX);
        candZ = clamp(rz, this.limMinZ, this.limMaxZ);
      }

      // Colisão horizontal contra paredes rochosas e altura mínima do teto da caverna
      if (this.callbacks.onResolverMovimentoCaverna) {
        const [cxCav, czCav] = this.callbacks.onResolverMovimentoCaverna(
          candX,
          candZ,
          oldX,
          oldZ,
          this.footY,
          ALTURA_PERSONAGEM,
          RAIO_JOGADOR,
        );
        candX = clamp(cxCav, this.limMinX, this.limMaxX);
        candZ = clamp(czCav, this.limMinZ, this.limMaxZ);
      }
    }

    if (
      (candX !== oldX || candZ !== oldZ) &&
      this.callbacks.onPermitirPosicaoMundo &&
      !this.callbacks.onPermitirPosicaoMundo(candX, candZ)
    ) {
      // Só bloqueia se a posição atual ainda estiver dentro do limite (evita prender o jogador fora)
      if (this.callbacks.onPermitirPosicaoMundo(oldX, oldZ)) {
        bateuLimiteMundo = true;
        if (candX !== oldX && this.callbacks.onPermitirPosicaoMundo(candX, oldZ)) {
          candZ = oldZ;
        } else if (candZ !== oldZ && this.callbacks.onPermitirPosicaoMundo(oldX, candZ)) {
          candX = oldX;
        } else {
          candX = oldX;
          candZ = oldZ;
        }
      }
    }

    if (bateuLimiteMundo && this.callbacks.onAtingirLimiteMundo) {
      const agora = performance.now();
      if (agora - this.ultimoAvisoLimiteMs > 3000) {
        this.ultimoAvisoLimiteMs = agora;
        this.callbacks.onAtingirLimiteMundo();
      }
    }

    if (emGelo || this.velGeloX !== 0 || this.velGeloZ !== 0) {
      if (candX === oldX && Math.abs(moveX) > 1e-4) this.velGeloX = 0;
      if (candZ === oldZ && Math.abs(moveZ) > 1e-4) this.velGeloZ = 0;
    }

    this.posicao.x = candX;
    this.posicao.z = candZ;

    if (this.dashAtivo) {
      if (dashAlvoAtualFrame) {
        const look = calcularLookAtEsquiva({
          jogadorX: candX,
          jogadorY: this.posicao.y,
          jogadorZ: candZ,
          alvoX: dashAlvoAtualFrame.x,
          alvoY: dashAlvoAtualFrame.y,
          alvoZ: dashAlvoAtualFrame.z,
        });
        if (look) {
          const diffYaw = Math.atan2(
            Math.sin(look.yaw - this.yaw),
            Math.cos(look.yaw - this.yaw),
          );
          this.yaw += diffYaw * Math.min(1, dtLim * 34);
          this.pitch += (look.pitch - this.pitch) * Math.min(1, dtLim * 22);
        }
      }
      if (this.dashTimer <= 0) {
        this.dashAtivo = false;
        this.dashAlvoCombate = null;
      }
    }

    // 5. Física vertical (gravidade, superfície do terreno, piso/teto da caverna, apoio em precipícios e água)
    const cavNovaFrame = !emVooCruzeiro
      ? (this.callbacks.onConsultarCaverna?.(this.posicao.x, this.footY, this.posicao.z) ?? null)
      : null;
    this.estadoCaverna = cavNovaFrame?.emCaverna ? cavNovaFrame.estado : 'superficie';
    const dentroCavNova = Boolean(cavNovaFrame?.emCaverna);

    const hSoloCentro = dentroCavNova && cavNovaFrame
      ? cavNovaFrame.pisoY
      : emVooCruzeiro
        ? hSoloAtual
        : this.avaliarAlturaSolo(this.posicao.x, this.posicao.z, this.footY);
    let hSoloSuporte = hSoloCentro;

    // Se houver queda brusca sob o centro, verifica os 8 pontos da borda dos pés (RAIO_PES)
    // para que o jogador só caia quando realmente atravessar a borda do último tile sólido.
    const limQueda = this.noChao ? 0.48 : 0.16;
    if (!this.voando && !dentroCavNova && this.velY <= 0 && this.footY - hSoloCentro > limQueda) {
      const diag = RAIO_PES * Math.SQRT1_2;
      let melhorApoio = -Infinity;
      const checarApoio = (ox: number, oz: number) => {
        const h = this.avaliarAlturaSolo(this.posicao.x + ox, this.posicao.z + oz, this.footY);
        const validoAgua = h >= ALTURA_AGUA_MAR - 0.03 || sobrePonte || info.naJangada;
        if (validoAgua && h >= this.footY - limQueda && h <= this.footY + 0.08 && h > melhorApoio) {
          melhorApoio = h;
        }
      };
      checarApoio(RAIO_PES, 0);
      checarApoio(-RAIO_PES, 0);
      checarApoio(0, RAIO_PES);
      checarApoio(0, -RAIO_PES);
      checarApoio(diag, diag);
      checarApoio(-diag, diag);
      checarApoio(diag, -diag);
      checarApoio(-diag, -diag);
      if (melhorApoio > -Infinity) {
        hSoloSuporte = melhorApoio;
      }
    }

    const topoObjeto = dentroCavNova
      ? null
      : (this.callbacks.onObterTopoObjeto3D?.(
          this.posicao.x,
          this.posicao.z,
          this.footY,
          RAIO_JOGADOR,
        ) ?? null);
    const sobrePonteNova =
      info.naPonte ||
      (!emVooCruzeiro &&
        !dentroCavNova &&
        Boolean(this.callbacks.onAvaliarSobrePonte?.(this.posicao.x, this.posicao.z, this.footY, RAIO_JOGADOR)));

    const alturaGeloNova = dentroCavNova
      ? null
      : (this.callbacks.onAvaliarGeloTerreno?.(this.posicao.x, this.posicao.z) ?? null);
    const emGeloNovo = alturaGeloNova !== null && !this.voando;
    if (alturaGeloNova !== null && alturaGeloNova > hSoloSuporte) {
      hSoloSuporte = alturaGeloNova;
    }
    const naAguaNovaTerreno = emVooCruzeiro || dentroCavNova
      ? false
      : this.callbacks.onAvaliarAguaTerreno
        ? this.callbacks.onAvaliarAguaTerreno(this.posicao.x, this.posicao.z, this.footY)
        : hSoloSuporte < ALTURA_AGUA_MAR - 0.03;
    const naAguaNova =
      !emVooCruzeiro && !dentroCavNova && !emGeloNovo && (naAguaNovaTerreno || info.naAgua) && !sobrePonteNova && !info.naJangada;
    this.naAguaAtual = this.voando ? false : naAguaNova;
    const pisoTerreno = naAguaNova
      ? Math.max(hSoloSuporte, ALTURA_AGUA_MAR - PROFUNDIDADE_AGUA_CORPO)
      : hSoloSuporte;
    const pisoFinal = topoObjeto !== null ? Math.max(pisoTerreno, topoObjeto) : pisoTerreno;

    const limiteSubida = topoObjeto !== null && pisoFinal === topoObjeto ? 0.46 : 0.08;
    if (this.voando) {
      this.velY = 0;
      this.alturaInicioQueda = null;
      this.subindoEscada = false;
      this.escadaAtiva = null;
      this.noChao = false;

      if (this.vooAlvo === 'voando') {
        if (gxAtual !== this.ultimoTileVooGx || gzAtual !== this.ultimoTileVooGz) {
          this.ultimoTileVooGx = gxAtual;
          this.ultimoTileVooGz = gzAtual;
          this.alturaSoloVoo6x6Cache = calcularAlturaReferenciaVoo6x6(
            this.posicao.x,
            this.posicao.z,
            (sx, sz) => this.avaliarElevacaoRapidaEm(sx, sz),
          );
        }
        const hAlvoTerreno = Math.max(this.alturaSoloVoo6x6Cache, pisoFinal);
        this.alturaSoloVooSuave = THREE.MathUtils.lerp(
          this.alturaSoloVooSuave,
          hAlvoTerreno,
          1 - Math.exp(-3.5 * dtLim),
        );
        const alvoAlturaVoo = this.alturaSoloVooSuave + ALTURA_VOO_BLOCOS;
        const passo = avancarVooVertical(this.footY, this.velVooY, alvoAlturaVoo, dtLim);
        this.footY = passo.footY;
        this.velVooY = passo.velVooY;
        if (this.footY < pisoFinal) {
          this.footY = pisoFinal;
          if (this.velVooY < 0) this.velVooY = 0;
        }
      } else {
        const passo = avancarVooVertical(this.footY, this.velVooY, pisoFinal, dtLim);
        this.footY = passo.footY;
        this.velVooY = passo.velVooY;
        if (
          this.footY <= pisoFinal ||
          (this.footY <= pisoFinal + 0.08 && Math.abs(this.velVooY) < 2.2)
        ) {
          this.footY = pisoFinal;
          this.velVooY = 0;
          this.voando = false;
          this.vooAlvo = 'solo';
          this.noChao = true;
          this.emPulo = false;
          this.naAguaAtual = naAguaNova;
        }
      }
    } else if (this.noChao && pisoFinal <= this.footY + limiteSubida && this.footY - pisoFinal <= 0.48 && !naAguaNova) {
      // Acompanha suavemente rampas, descidas e degraus construídos sem ficar "flutuando"
      this.footY = pisoFinal;
      this.velY = 0;
      this.emPulo = false;
    } else {
      const grav = naAguaNova ? GRAVIDADE * 0.42 : GRAVIDADE;
      this.velY -= grav * dtLim;
      this.footY += this.velY * dtLim;
      if (this.footY <= pisoFinal) {
        this.footY = pisoFinal;
        this.velY = 0;
        this.noChao = true;
        this.emPulo = false;
        this.avaliarDanoQueda(pisoFinal, naAguaNova);
      } else {
        this.noChao = false;
        if (this.alturaInicioQueda === null) {
          this.alturaInicioQueda = this.footY;
        } else if (this.footY > this.alturaInicioQueda) {
          this.alturaInicioQueda = this.footY;
        }
        // Entrar na água no meio da queda já amortece o impacto
        if (naAguaNova) {
          this.alturaInicioQueda = this.footY;
          if (this.velY <= 0) this.emPulo = false;
        }
      }
    }

    // Garante contenção física contra o teto sólido da caverna durante pulos
    if (!this.voando && dentroCavNova && cavNovaFrame && !cavNovaFrame.ehAcessoExterior) {
      const maxFootCav = Math.max(pisoFinal, cavNovaFrame.tetoY - ALTURA_PERSONAGEM);
      if (this.footY > maxFootCav) {
        this.footY = maxFootCav;
        if (this.velY > 0) this.velY = 0;
      }
    }

    // 6. Animação de passo e altura final da câmera (tile 6 acima dos pés)
    const alvoMov = tentandoMover && vel > 0 ? 1 : 0;
    this.pesoMovimento = desabilitarDamping
      ? alvoMov
      : THREE.MathUtils.lerp(this.pesoMovimento, alvoMov, 1 - Math.exp(-10 * dtLim));
    const alvoAgua = naAguaNova && !this.voando ? 1 : 0;
    this.pesoAgua = desabilitarDamping
      ? alvoAgua
      : THREE.MathUtils.lerp(this.pesoAgua, alvoAgua, 1 - Math.exp(-7 * dtLim));

    if (this.pesoMovimento > 0.02 && this.noChao) {
      const freq = correndo ? 11.4 : naAguaNova ? 4.0 : emInclinacao4 ? 5.2 : 8.2;
      this.fasePasso += dtLim * freq;
    }

    const bobPasso =
      this.voando
        ? 0
        : (1 - this.pesoAgua) * (this.noChao ? 1 : 0) * this.pesoMovimento * Math.sin(this.fasePasso) * 0.044;
    const bobAgua = this.voando ? 0 : this.pesoAgua * Math.sin(this.tempoAcum * 2.8) * 0.035;

    const extraMontariaOlho = this.modoMontaria && !this.voando ? 0.30 : 0;
    const alturaBrutaOlho = this.footY + OLHO_ALTURA + extraMontariaOlho;
    const alturaAlvoOlho =
      !this.voando && dentroCavNova && cavNovaFrame && !cavNovaFrame.ehAcessoExterior
        ? Math.min(alturaBrutaOlho, Math.max(this.footY + OLHO_ALTURA, cavNovaFrame.tetoY - 0.25))
        : alturaBrutaOlho;
    const eyeLambda = this.voando ? 24 : 16;
    this.eyeYAtual = desabilitarDamping
      ? alturaAlvoOlho
      : THREE.MathUtils.lerp(this.eyeYAtual, alturaAlvoOlho, 1 - Math.exp(-eyeLambda * dtLim));

    this.posicao.y = this.eyeYAtual + bobPasso + bobAgua;
    this.aplicarOrientacao();

    if (this.pointerLockAtivo) {
      const agora = performance.now();
      if (agora - this.ultimoPickMs > 55) {
        this.ultimoPickMs = agora;
        const tile = this.obterTileNaTela(0, 0, true);
        if (tile) {
          this.callbacks.onHoverTile(tile[0], tile[1]);
        } else {
          this.callbacks.onHoverTile(-1, -1);
        }
      }
    }
  }

  private digitandoEmInput(alvo: EventTarget | null): boolean {
    if (!(alvo instanceof HTMLElement)) return false;
    const tag = alvo.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || alvo.isContentEditable;
  }

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (!this.ativo || this.bloqueadoInput) return;
    if (this.digitandoEmInput(e.target) || e.metaKey || e.ctrlKey) return;
    if (
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'Space'
    ) {
      e.preventDefault();
    }
    if (!e.repeat && !this.modoMontaria && (e.code === 'KeyA' || e.code === 'KeyD')) {
      const alvo = this.callbacks.onObterAlvoCombate?.() ?? null;
      const toque = registrarToqueEsquiva(this.duploToqueEsquiva, e.code, performance.now());
      this.duploToqueEsquiva = toque.proximo;
      if (
        toque.ativarEsquiva &&
        alvo &&
        !this.naAguaAtual &&
        !this.dashAtivo &&
        this.dashCooldown <= 0 &&
        !this.escalando &&
        !this.subindoEscada &&
        !this.ganchoAtivo &&
        this.consumirEnergia(40)
      ) {
        const lado: 1 | -1 = e.code === 'KeyD' ? 1 : -1;
        this.dashLado = lado;
        const dx = alvo.x - this.posicao.x;
        const dz = alvo.z - this.posicao.z;
        const len = Math.hypot(dx, dz);
        if (len > 0.05) {
          const fx = dx / len;
          const fz = dz / len;
          this.dashDirX = -fz * lado;
          this.dashDirZ = fx * lado;
        } else {
          this.dashDirX = Math.cos(this.yaw) * lado;
          this.dashDirZ = -Math.sin(this.yaw) * lado;
        }
        this.dashAtivo = true;
        this.dashTimer = this.dashDuracao;
        this.dashCooldown = 0.35;
        this.dashAlvoCombate = alvo;
        this.imunidadeEsquivaSeg = DURACAO_IMUNIDADE_ESQUIVA_SEG;
        this.emitirImunidadeEsquiva(true);
      }
    } else if (
      !e.repeat &&
      (e.code === 'KeyW' || e.code === 'KeyS' || e.code === 'Space' || e.code.startsWith('Arrow'))
    ) {
      this.duploToqueEsquiva = criarEstadoDuploToqueEsquiva();
    }
    if (!e.repeat && this.modoVooPermitido) {
      if (e.code === 'KeyY') {
        if (!this.voando) {
          this.voando = true;
          this.velVooY = 0;
          this.alturaSoloVooSuave = this.footY;
        }
        this.vooAlvo = 'voando';
        this.ultimoTileVooGx = Number.NaN;
        this.ultimoTileVooGz = Number.NaN;
        this.noChao = false;
        this.emPulo = false;
        this.velY = 0;
        this.alturaInicioQueda = null;
        this.subindoEscada = false;
        this.escadaAtiva = null;
        this.escalando = false;
      } else if (e.code === 'KeyG' && this.voando) {
        this.vooAlvo = 'solo';
      }
    }
    this.teclas.add(e.code);
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    this.teclas.delete(e.code);
  };

  private readonly onBlur = () => {
    this.teclas.clear();
    this.arrastando = false;
    this.toqueIdAtivo = null;
    this.duploToqueEsquiva = criarEstadoDuploToqueEsquiva();
  };

  private readonly onPointerLockChange = () => {
    const travado = typeof document !== 'undefined' && document.pointerLockElement === this.dom;
    this.pointerLockAtivo = travado;
    if (this.ativo) {
      this.dom.style.cursor = travado ? 'none' : 'default';
    }
    this.callbacks.onPointerLockChange(travado);
  };

  private readonly onMouseMove = (e: MouseEvent) => {
    if (!this.ativo || this.bloqueadoInput || !this.pointerLockAtivo) return;
    const sens = 0.0023;
    this.yaw -= e.movementX * sens;
    this.pitch = clamp(this.pitch - e.movementY * sens, -PITCH_FP_MAX, PITCH_FP_MAX);
  };

  private readonly onContextMenu = (e: MouseEvent) => {
    if (this.ativo) e.preventDefault();
  };

  private readonly onPointerDown = (e: PointerEvent) => {
    if (!this.ativo || this.bloqueadoInput) return;

    if (this.pointerLockAtivo) {
      if (e.button === 0) {
        if (this.callbacks.onCliqueEsquerdoEspecial?.(0, 0, true)) return;
        const tile = this.obterTileNaTela(0, 0, true);
        if (tile) this.callbacks.onCliqueTile(tile[0], tile[1]);
      } else if (e.button === 2) {
        // Clique direito durante o controle de câmera libera o mouse e desliga o controle de câmera
        e.preventDefault();
        this.sairPointerLock();
        this.dom.style.cursor = 'default';
      }
      return;
    }

    if (e.pointerType === 'touch') {
      if (this.toqueIdAtivo === null) {
        this.toqueIdAtivo = e.pointerId;
        this.arrastando = true;
        this.moveuNoArraste = false;
        this.inicioDragX = e.clientX;
        this.inicioDragY = e.clientY;
        this.ultimoPointerX = e.clientX;
        this.ultimoPointerY = e.clientY;
        this.dom.setPointerCapture(e.pointerId);
      }
      return;
    }

    // Com o mouse solto, clicar com botão esquerdo ou direito fora de qualquer botão (no canvas)
    // retoma imediatamente o controle de câmera sem cursor (e entra em tela cheia se permitido)
    if (e.button === 0 || e.button === 2) {
      if (e.button === 2) e.preventDefault();
      if (this.permitirPointerLock) {
        if (typeof document !== 'undefined' && !document.fullscreenElement) {
          document.documentElement.requestFullscreen?.().catch(() => {});
        }
        this.solicitarPointerLock();
      }
      return;
    }
  };

  private readonly onPointerMove = (e: PointerEvent) => {
    if (!this.ativo || this.pointerLockAtivo) return;
    this.ultimoCursorX = e.clientX;
    this.ultimoCursorY = e.clientY;

    if (e.pointerType === 'touch' && this.toqueIdAtivo !== e.pointerId) return;

    if (this.arrastando) {
      const dx = e.clientX - this.ultimoPointerX;
      const dy = e.clientY - this.ultimoPointerY;
      this.ultimoPointerX = e.clientX;
      this.ultimoPointerY = e.clientY;
      if (Math.hypot(e.clientX - this.inicioDragX, e.clientY - this.inicioDragY) > 5) {
        this.moveuNoArraste = true;
      }
      const sens = e.pointerType === 'touch' ? 0.0052 : 0.0042;
      this.yaw -= dx * sens;
      this.pitch = clamp(this.pitch - dy * sens, -PITCH_FP_MAX, PITCH_FP_MAX);
      return;
    }

    const agora = performance.now();
    if (agora - this.ultimoPickMs > 45) {
      this.ultimoPickMs = agora;
      const tile = this.obterTileNaTela(e.clientX, e.clientY, false);
      if (tile) this.callbacks.onHoverTile(tile[0], tile[1]);
      else this.callbacks.onHoverTile(-1, -1);
    }
  };

  /**
   * Soltar o botão esquerdo é escutado na JANELA (e não só no canvas): com o pointer lock
   * ativo o alvo do evento pode variar entre navegadores, e soltar fora do canvas (sobre o
   * HUD, por exemplo) também precisa disparar a flecha do arco. tratarSolturaArco é
   * idempotente, então receber o evento duas vezes não dispara duas flechas.
   */
  private readonly onSolturaBotaoEsquerdoGlobal = (e: PointerEvent | MouseEvent) => {
    if (!this.ativo) return;
    if (e.button !== 0) return;
    this.callbacks.onBotaoEsquerdoSolto?.();
  };

  private readonly onPointerUp = (e: PointerEvent) => {
    if (!this.ativo) return;
    if (e.pointerType === 'touch' && this.toqueIdAtivo === e.pointerId) {
      this.toqueIdAtivo = null;
      this.arrastando = false;
      if (!this.moveuNoArraste) {
        const tile = this.obterTileNaTela(e.clientX, e.clientY, false);
        if (tile) this.callbacks.onCliqueTile(tile[0], tile[1]);
      }
      return;
    }
    if (this.arrastando) {
      this.arrastando = false;
      if (this.dom.hasPointerCapture(e.pointerId)) {
        this.dom.releasePointerCapture(e.pointerId);
      }
      this.dom.style.cursor = 'crosshair';
      if (!this.moveuNoArraste && e.button === 0) {
        const cx = this.ultimoCursorX || e.clientX;
        const cy = this.ultimoCursorY || e.clientY;
        if (this.callbacks.onCliqueEsquerdoEspecial?.(cx, cy, false)) {
          return;
        }
        const tile = this.obterTileNaTela(cx, cy, false);
        if (tile) this.callbacks.onCliqueTile(tile[0], tile[1]);
        if (this.permitirPointerLock && !this.bloqueadoInput) {
          this.solicitarPointerLock();
        }
      } else if (!this.moveuNoArraste && e.button === 2) {
        this.callbacks.onBotaoDireito?.();
      }
    }
  };

  private vincularEventos(): void {
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    window.addEventListener('mousemove', this.onMouseMove);
    this.dom.addEventListener('contextmenu', this.onContextMenu);
    this.dom.addEventListener('pointerdown', this.onPointerDown);
    this.dom.addEventListener('pointermove', this.onPointerMove);
    this.dom.addEventListener('pointerup', this.onPointerUp);
    this.dom.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('pointerup', this.onSolturaBotaoEsquerdoGlobal);
    window.addEventListener('mouseup', this.onSolturaBotaoEsquerdoGlobal);
    window.addEventListener('pointercancel', this.onSolturaBotaoEsquerdoGlobal);
  }

  estaEmGancho(): boolean {
    return this.ganchoAtivo;
  }

  obterAncoraGancho(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.ganchoAncoraX, this.ganchoAncoraY, this.ganchoAncoraZ);
  }

  obterOrigemCordaGancho(out: THREE.Vector3): THREE.Vector3 {
    return out.set(
      this.posicao.x - Math.sin(this.yaw) * 0.24,
      this.posicao.y - 0.34,
      this.posicao.z - Math.cos(this.yaw) * 0.24,
    );
  }

  cancelarGancho(): void {
    this.ganchoAtivo = false;
    this.escRollOffset = 0;
    this.escPitchOffset = 0;
  }

  /** Trava o gancho em um tile/parede até 10 tiles à frente para subir segurando W (nunca desce). */
  iniciarGancho(
    ancoraX: number,
    ancoraY: number,
    ancoraZ: number,
    destX: number,
    destY: number,
    destZ: number,
  ): boolean {
    const cx = clamp(destX, this.limMinX, this.limMaxX);
    const cz = clamp(destZ, this.limMinZ, this.limMaxZ);
    const dist = Math.hypot(ancoraX - this.posicao.x, ancoraY - this.footY, ancoraZ - this.posicao.z);
    if (dist < 0.6) return false;
    this.ganchoAncoraX = ancoraX;
    this.ganchoAncoraY = ancoraY;
    this.ganchoAncoraZ = ancoraZ;
    this.ganchoAlvoX = cx;
    this.ganchoAlvoY = destY;
    this.ganchoAlvoZ = cz;
    this.ganchoAtivo = true;
    this.ganchoSwayFase = 0;
    this.escalando = false;
    this.subindoEscada = false;
    this.escadaAtiva = null;
    this.escadaAlinhandoTopo = false;
    this.dashAtivo = false;
    this.velY = 0;
    this.noChao = false;
    this.emPulo = false;
    this.alturaInicioQueda = null;
    return true;
  }

  /** Impulsiona o jogador para cima e para frente (fallback). */
  aplicarImpulsoGancho(): void {
    this.camera.getWorldDirection(_frente);
    const lenXZ = Math.hypot(_frente.x, _frente.z) || 1;
    this.posicao.x = clamp(this.posicao.x + (_frente.x / lenXZ) * 2.2, this.limMinX, this.limMaxX);
    this.posicao.z = clamp(this.posicao.z + (_frente.z / lenXZ) * 2.2, this.limMinZ, this.limMaxZ);
    this.velY = Math.max(this.velY, VEL_PULO * 1.65);
    this.noChao = false;
    this.footY = Math.max(this.footY, this.avaliarAlturaSolo(this.posicao.x, this.posicao.z) + 0.15);
    this.eyeYAtual = this.footY + OLHO_ALTURA;
    this.posicao.y = this.eyeYAtual;
  }

  /** Teleporte curto para frente respeitando limites e altura do solo (Passo Sombrio). */
  teleportarFrenteCurto(distancia = 7): void {
    this.camera.getWorldDirection(_frente);
    const lenXZ = Math.hypot(_frente.x, _frente.z) || 1;
    const nx = clamp(this.posicao.x + (_frente.x / lenXZ) * distancia, this.limMinX, this.limMaxX);
    const nz = clamp(this.posicao.z + (_frente.z / lenXZ) * distancia, this.limMinZ, this.limMaxZ);
    const hSolo = this.avaliarAlturaSolo(nx, nz);
    this.posicao.x = nx;
    this.posicao.z = nz;
    this.footY = Math.max(hSolo, this.footY);
    this.velY = 0;
    this.eyeYAtual = this.footY + OLHO_ALTURA;
    this.posicao.y = this.eyeYAtual;
    this.camera.position.copy(this.posicao);
  }

  dispose(): void {
    this.sairPointerLock();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    window.removeEventListener('mousemove', this.onMouseMove);
    this.dom.removeEventListener('contextmenu', this.onContextMenu);
    this.dom.removeEventListener('pointerdown', this.onPointerDown);
    this.dom.removeEventListener('pointermove', this.onPointerMove);
    this.dom.removeEventListener('pointerup', this.onPointerUp);
    this.dom.removeEventListener('pointercancel', this.onPointerUp);
    window.removeEventListener('pointerup', this.onSolturaBotaoEsquerdoGlobal);
    window.removeEventListener('mouseup', this.onSolturaBotaoEsquerdoGlobal);
    window.removeEventListener('pointercancel', this.onSolturaBotaoEsquerdoGlobal);
  }
}

export { DISTANCIA_INTERACAO_FP as ALCANCE_INTERACAO_FP };
