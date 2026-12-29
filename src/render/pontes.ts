/**
 * Sistema unificado de geração de geometria, colisão subível e streaming de pontes.
 *
 * Reutilizado por:
 * - `cidadeMurada.ts` (pontes de pedra internas das cidades)
 * - `GerenciadorPontesEstrada` (pontes de madeira nas travessias de rio das estradas mundiais)
 *
 * Otimizações (REGRAS_OTIMIZACAO.md):
 * - Geometrias mescladas por material (`mergeGeometries`, <= 2 draw calls por ponte).
 * - Validação obrigatória por `bloquearSeObjetoPesado` (<= 12 peças, <= 4.000 triângulos).
 * - Streaming por grade espacial local (128m), ocultando além de 160m e descarregando além de 240m.
 * - Limpeza explícita em `dispose()`.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  criarZonaCaixaRotacionada,
  criarZonaCirculo,
  type ZonaExclusaoConstrucao,
} from '../jogo/zonasExclusaoConstrucao';
import { ALTURA_AGUA_MAR, type PonteEstradaSerializada } from '../tipos';
import type { CilindroColisao3D, ColisaoProps3D } from './colisaoProps';
import { bloquearSeObjetoPesado } from './guardaPesoObjetos';
import { preencherPixelsTexturaVila } from './vilaPaletasBioma';

export const ALTURA_DEGRAU_PONTE = 0.22;
export const PROF_DEGRAU_PONTE = 0.58;

const TAMANHO_CELULA_PONTE = 128;
const RAIO_CARREGAR_PONTE = 190;
const RAIO_OCULTAR_PONTE = 160;
const RAIO_DESCARREGAR_PONTE = 240;
const DIST_MIN_CHECK_SQ = 5 * 5;
const INTERVALO_CHECK_MS = 450;

export interface EscadaPonte {
  /** Direção unitária apontando PARA FORA da ponte em direção ao chão da margem. */
  dirX: number;
  dirZ: number;
  /** Ponto de início da escada na extremidade do tabuleiro da ponte. */
  inicioX: number;
  inicioZ: number;
  /** Cota mínima e máxima do solo sob a faixa da escada nesta margem. */
  ySoloMin: number;
  ySoloMax: number;
  /** Número de degraus descendo até atravessar o chão com segurança. */
  numDegraus: number;
}

export interface EspecificacaoPonteRender {
  mx: number;
  mz: number;
  yTopoTabuleiro: number;
  yFundoRio: number;
  comprimento: number;
  yaw: number;
  largura: number;
  escadaA: EscadaPonte;
  escadaB: EscadaPonte;
  estilo: 'pedra' | 'madeira';
  offsetCenaX: number;
  offsetCenaZ: number;
  /** Quando informado, cria uma única zona rotacionada com este ID cobrindo tabuleiro + escadas. */
  zonaUnicaId?: string;
}

export interface MateriaisPonteRender {
  mTabuleiro: THREE.Material;
  mGuarda: THREE.Material;
  mPilar: THREE.Material;
  mPoste: THREE.Material;
  mDegrau: THREE.Material;
}

export type CallbackAddGeoPonte = (
  mat: THREE.Material,
  geo: THREE.BufferGeometry,
  wx: number,
  wy: number,
  wz: number,
  ry?: number,
  rz?: number,
) => void;

const caixa = (w: number, h: number, d: number): THREE.BoxGeometry => new THREE.BoxGeometry(w, h, d);

/**
 * Emite todas as peças geométricas, cilindros de colisão (`subivel: true` no piso/escadas
 * e barreiras laterais nos guarda-corpos) e zonas de exclusão para uma ponte reta com
 * escadas/rampas nas duas cabeceiras.
 */
export function emitirGeometriaEColisaoPonte(
  pon: EspecificacaoPonteRender,
  mats: MateriaisPonteRender,
  addGeo: CallbackAddGeoPonte,
  cilindrosOut: CilindroColisao3D[],
  zonasOut: ZonaExclusaoConstrucao[],
): void {
  const yTopo = pon.yTopoTabuleiro;
  const ux = Math.cos(pon.yaw);
  const uz = -Math.sin(pon.yaw);
  const nx = Math.sin(pon.yaw);
  const nz = Math.cos(pon.yaw);
  const { offsetCenaX, offsetCenaZ } = pon;

  if (pon.estilo === 'pedra') {
    // ── Ponte de pedra (cidades muradas) ──────────────────────────────────
    addGeo(mats.mTabuleiro, caixa(pon.comprimento, 0.44, pon.largura), pon.mx, yTopo - 0.22, pon.mz, pon.yaw);

    const offLat = pon.largura * 0.5 - 0.14;
    for (const s of [-1, 1]) {
      addGeo(
        mats.mGuarda,
        caixa(pon.comprimento, 0.62, 0.28),
        pon.mx + nx * s * offLat,
        yTopo + 0.31,
        pon.mz + nz * s * offLat,
        pon.yaw,
      );
      for (const endS of [-1, 1]) {
        addGeo(
          mats.mPoste,
          caixa(0.42, 0.88, 0.42),
          pon.mx + ux * endS * (pon.comprimento * 0.5 - 0.21) + nx * s * offLat,
          yTopo + 0.44,
          pon.mz + uz * endS * (pon.comprimento * 0.5 - 0.21) + nz * s * offLat,
          pon.yaw,
        );
      }
    }

    const tsPilar = pon.comprimento > 12 ? [0.08, 0.36, 0.64, 0.92] : [0.08, 0.5, 0.92];
    const yBasePilar = pon.yFundoRio - 1.5;
    const yTopoPilar = yTopo - 0.4;
    const hPilar = Math.max(1.2, yTopoPilar - yBasePilar);
    for (const t of tsPilar) {
      const px = pon.mx + ux * ((t - 0.5) * pon.comprimento);
      const pz = pon.mz + uz * ((t - 0.5) * pon.comprimento);
      addGeo(mats.mPilar, caixa(0.65, hPilar, pon.largura + 0.2), px, (yTopoPilar + yBasePilar) * 0.5, pz, pon.yaw);
    }
  } else {
    // ── Ponte de madeira (estradas mundiais) ────────────────────────────────
    // Tabuleiro principal em tábuas + 2 longarinas inferiores + 2 guias laterais no piso
    addGeo(mats.mTabuleiro, caixa(pon.comprimento, 0.26, pon.largura - 0.12), pon.mx, yTopo - 0.13, pon.mz, pon.yaw);

    const offViga = Math.max(0.45, pon.largura * 0.5 - 0.34);
    for (const s of [-1, 1]) {
      addGeo(
        mats.mPilar,
        caixa(pon.comprimento + 0.2, 0.22, 0.2),
        pon.mx + nx * s * offViga,
        yTopo - 0.34,
        pon.mz + nz * s * offViga,
        pon.yaw,
      );
      addGeo(
        mats.mGuarda,
        caixa(pon.comprimento, 0.1, 0.16),
        pon.mx + nx * s * (pon.largura * 0.5 - 0.1),
        yTopo + 0.05,
        pon.mz + nz * s * (pon.largura * 0.5 - 0.1),
        pon.yaw,
      );
    }

    // Travessas inferiores sob o tabuleiro (limitadas em quantidade para manter < 2.000 triângulos)
    const nTravessas = Math.min(20, Math.max(3, Math.floor(pon.comprimento / 1.8) + 1));
    for (let ti = 0; ti < nTravessas; ti++) {
      const along = nTravessas > 1 ? (ti / (nTravessas - 1) - 0.5) * Math.max(0.4, pon.comprimento - 0.6) : 0;
      addGeo(
        mats.mPilar,
        caixa(0.18, 0.16, pon.largura + 0.16),
        pon.mx + ux * along,
        yTopo - 0.28,
        pon.mz + uz * along,
        pon.yaw,
      );
    }

    // Guarda-corpos laterais em madeira (2 travessões + postes espaçados)
    const offLat = pon.largura * 0.5 - 0.12;
    for (const s of [-1, 1]) {
      addGeo(
        mats.mGuarda,
        caixa(pon.comprimento, 0.1, 0.11),
        pon.mx + nx * s * offLat,
        yTopo + 0.84,
        pon.mz + nz * s * offLat,
        pon.yaw,
      );
      addGeo(
        mats.mGuarda,
        caixa(pon.comprimento, 0.08, 0.09),
        pon.mx + nx * s * offLat,
        yTopo + 0.44,
        pon.mz + nz * s * offLat,
        pon.yaw,
      );
      const nPostes = Math.min(18, Math.max(2, Math.ceil(pon.comprimento / 2.6) + 1));
      for (let pi = 0; pi < nPostes; pi++) {
        const along = (pi / (nPostes - 1) - 0.5) * Math.max(0.4, pon.comprimento - 0.32);
        addGeo(
          mats.mPoste,
          caixa(0.15, 0.96, 0.15),
          pon.mx + ux * along + nx * s * offLat,
          yTopo + 0.46,
          pon.mz + uz * along + nz * s * offLat,
          pon.yaw,
        );
      }
    }

    // Estacas de sustentação descendo até o leito do rio + viga-chapéu transversal
    const nEstacas = Math.min(8, Math.max(3, Math.ceil(pon.comprimento / 5.5) + 1));
    const yBasePilar = pon.yFundoRio - 0.9;
    const yTopoPilar = yTopo - 0.36;
    const hPilar = Math.max(1.2, yTopoPilar - yBasePilar);
    const offEstaca = Math.max(0.45, pon.largura * 0.5 - 0.24);
    for (let ei = 0; ei < nEstacas; ei++) {
      const frac = nEstacas > 1 ? ei / (nEstacas - 1) - 0.5 : 0;
      const along = frac * Math.max(0.5, pon.comprimento - 0.7);
      const px = pon.mx + ux * along;
      const pz = pon.mz + uz * along;
      for (const s of [-1, 1]) {
        addGeo(
          mats.mPilar,
          caixa(0.24, hPilar, 0.24),
          px + nx * s * offEstaca,
          (yTopoPilar + yBasePilar) * 0.5,
          pz + nz * s * offEstaca,
          pon.yaw,
        );
      }
      addGeo(mats.mPilar, caixa(0.26, 0.22, pon.largura + 0.24), px, yTopoPilar - 0.06, pz, pon.yaw);
    }
  }

  // Colisão subível sobre todo o tabuleiro plano
  const offLat = pon.largura * 0.5 - (pon.estilo === 'pedra' ? 0.14 : 0.12);
  const larguraUtil = Math.max(1.2, pon.largura - 0.68);
  const nLat = Math.max(3, Math.ceil(larguraUtil / 0.48));
  const passosDeck = Math.max(2, Math.ceil((pon.comprimento - 0.4) / 0.58));
  for (let s = 0; s < passosDeck; s++) {
    const frac = (s + 0.5) / passosDeck - 0.5;
    const along = frac * Math.max(0.4, pon.comprimento - 0.55);
    for (let li = 0; li < nLat; li++) {
      const latFrac = nLat > 1 ? li / (nLat - 1) - 0.5 : 0;
      const latOff = latFrac * (larguraUtil - 0.2);
      cilindrosOut.push({
        x: pon.mx + ux * along + nx * latOff + offsetCenaX,
        z: pon.mz + uz * along + nz * latOff + offsetCenaZ,
        yBase: yTopo - 0.45,
        raio: 0.32,
        altura: 0.45,
        subivel: true,
        ehPonte: true,
      });
    }
  }

  // Colisão dos guarda-corpos laterais do tabuleiro (entradas das escadas ficam livres)
  const passosGuarda = Math.max(2, Math.ceil(pon.comprimento / 0.65));
  for (let s = 0; s < passosGuarda; s++) {
    const along = ((s + 0.5) / passosGuarda - 0.5) * Math.max(0.5, pon.comprimento - 0.4);
    for (const side of [-1, 1]) {
      cilindrosOut.push({
        x: pon.mx + ux * along + nx * side * offLat + offsetCenaX,
        z: pon.mz + uz * along + nz * side * offLat + offsetCenaZ,
        yBase: yTopo - 0.2,
        raio: 0.18,
        altura: 0.9,
      });
    }
  }

  // Escadas/rampas em degraus suaves nas duas margens
  for (const esc of [pon.escadaA, pon.escadaB]) {
    const yBaseFundacao = esc.ySoloMin - 1.1;
    for (let k = 1; k <= esc.numDegraus; k++) {
      const yDegrauTopo = yTopo - k * ALTURA_DEGRAU_PONTE;
      const yDegrauBase = Math.min(yBaseFundacao, yDegrauTopo - 0.45);
      const hDegrau = Math.max(0.45, yDegrauTopo - yDegrauBase);
      const dist = (k - 0.5) * PROF_DEGRAU_PONTE;
      const sx = esc.inicioX + esc.dirX * dist;
      const sz = esc.inicioZ + esc.dirZ * dist;

      addGeo(mats.mDegrau, caixa(PROF_DEGRAU_PONTE + 0.04, hDegrau, pon.largura), sx, (yDegrauTopo + yDegrauBase) * 0.5, sz, pon.yaw);

      for (const side of [-1, 1]) {
        if (pon.estilo === 'pedra') {
          addGeo(
            mats.mGuarda,
            caixa(PROF_DEGRAU_PONTE + 0.02, 0.34, 0.26),
            sx + nx * side * offLat,
            yDegrauTopo + 0.17,
            sz + nz * side * offLat,
            pon.yaw,
          );
        } else {
          addGeo(
            mats.mPoste,
            caixa(PROF_DEGRAU_PONTE + 0.02, 0.28, 0.12),
            sx + nx * side * offLat,
            yDegrauTopo + 0.14,
            sz + nz * side * offLat,
            pon.yaw,
          );
        }
      }

      if (yDegrauTopo >= esc.ySoloMin - 0.5) {
        for (let li = 0; li < nLat; li++) {
          const latFrac = nLat > 1 ? li / (nLat - 1) - 0.5 : 0;
          const latOff = latFrac * (larguraUtil - 0.2);
          cilindrosOut.push({
            x: sx + nx * latOff + offsetCenaX,
            z: sz + nz * latOff + offsetCenaZ,
            yBase: yDegrauTopo - 0.45,
            raio: 0.3,
            altura: 0.45,
            subivel: true,
            ehPonte: true,
          });
        }
      }
    }

    if (pon.estilo === 'madeira') {
      const compEsc = esc.numDegraus * PROF_DEGRAU_PONTE;
      const yPe = Math.max(esc.ySoloMin - 0.1, yTopo - esc.numDegraus * ALTURA_DEGRAU_PONTE);
      for (const side of [-1, 1]) {
        addGeo(
          mats.mPoste,
          caixa(0.16, 0.84, 0.16),
          esc.inicioX + esc.dirX * compEsc + nx * side * offLat,
          yPe + 0.36,
          esc.inicioZ + esc.dirZ * compEsc + nz * side * offLat,
          pon.yaw,
        );
      }
    }
  }

  if (pon.zonaUnicaId) {
    const compA = pon.escadaA.numDegraus * PROF_DEGRAU_PONTE;
    const compB = pon.escadaB.numDegraus * PROF_DEGRAU_PONTE;
    const deslocCentro = (compB - compA) * 0.5;
    const meiaCompTotal = (pon.comprimento + compA + compB) * 0.5 + 0.4;
    zonasOut.push(
      criarZonaCaixaRotacionada(
        pon.mx + ux * deslocCentro + offsetCenaX,
        pon.mz + uz * deslocCentro + offsetCenaZ,
        meiaCompTotal,
        pon.largura * 0.5 + 0.45,
        pon.yaw,
        pon.zonaUnicaId,
      ),
    );
  } else {
    for (const esc of [pon.escadaA, pon.escadaB]) {
      const compEscada = esc.numDegraus * PROF_DEGRAU_PONTE;
      for (let d = 0; d <= compEscada + 0.5; d += 1.6) {
        zonasOut.push(
          criarZonaCirculo(
            esc.inicioX + esc.dirX * d + offsetCenaX,
            esc.inicioZ + esc.dirZ * d + offsetCenaZ,
            pon.largura * 0.65,
          ),
        );
      }
    }
    const passosZona = Math.max(2, Math.ceil(pon.comprimento / 2.0));
    for (let s = 0; s <= passosZona; s++) {
      const along = (s / passosZona - 0.5) * pon.comprimento;
      zonasOut.push(
        criarZonaCirculo(pon.mx + ux * along + offsetCenaX, pon.mz + uz * along + offsetCenaZ, pon.largura * 0.65),
      );
    }
  }
}

/**
 * Calcula a elevação exata do tabuleiro e das duas escadas/rampas nas cabeceiras
 * de uma ponte de estrada mundial usando o relevo real das margens.
 */
export function planejarEspecificacaoPonteEstrada(
  ponte: PonteEstradaSerializada,
  amostrarAlturaMundo: (mundoX: number, mundoZ: number) => number,
  offsetCenaX: number,
  offsetCenaZ: number,
): EspecificacaoPonteRender {
  const dx = ponte.bx - ponte.ax;
  const dz = ponte.bz - ponte.az;
  const spanBase = Math.max(2.5, Math.hypot(dx, dz));
  const ux = dx / spanBase;
  const uz = dz / spanBase;
  const nx = -uz;
  const nz = ux;
  const comprimento = spanBase + 0.8;
  const mx = (ponte.ax + ponte.bx) * 0.5;
  const mz = (ponte.az + ponte.bz) * 0.5;
  const meiaLarg = ponte.largura * 0.5;

  const amostrarBanco = (bx0: number, bz0: number, dirX: number, dirZ: number): { yBorda: number; yMin: number } => {
    let yBorda = -Infinity;
    let yMin = Infinity;
    for (let d = 0.3; d <= 3.6; d += 0.6) {
      for (const lat of [0, -meiaLarg * 0.75, meiaLarg * 0.75]) {
        const sx = bx0 + dirX * d + nx * lat;
        const sz = bz0 + dirZ * d + nz * lat;
        const h = amostrarAlturaMundo(sx, sz);
        if (d <= 1.2 && h > yBorda) yBorda = h;
        if (h < yMin) yMin = h;
      }
    }
    if (!Number.isFinite(yBorda)) yBorda = ponte.yBaseA;
    if (!Number.isFinite(yMin)) yMin = yBorda;
    return { yBorda, yMin };
  };

  const bancoA = amostrarBanco(ponte.ax, ponte.az, -ux, -uz);
  const bancoB = amostrarBanco(ponte.bx, ponte.bz, ux, uz);
  const maxBorda = Math.max(bancoA.yBorda, bancoB.yBorda, ponte.yBaseA, ponte.yBaseB);
  const yTopoTabuleiro = Math.max(
    ponte.yTabuleiro,
    ALTURA_AGUA_MAR + 1.05,
    Math.round((maxBorda + 0.48) / ALTURA_DEGRAU_PONTE) * ALTURA_DEGRAU_PONTE,
  );

  const construirEscada = (
    inicioX: number,
    inicioZ: number,
    dirX: number,
    dirZ: number,
    yMinInicial: number,
  ): EscadaPonte => {
    let ySoloMin = yMinInicial;
    let ySoloMax = yMinInicial;
    let numDegraus = Math.max(2, Math.min(18, Math.ceil((yTopoTabuleiro - (ySoloMin - 0.35)) / ALTURA_DEGRAU_PONTE)));
    for (let passe = 0; passe < 2; passe++) {
      const compEsc = numDegraus * PROF_DEGRAU_PONTE;
      for (let d = 0.4; d <= compEsc + 0.6; d += 0.6) {
        const sx = inicioX + dirX * d;
        const sz = inicioZ + dirZ * d;
        for (const lat of [0, -meiaLarg * 0.75, meiaLarg * 0.75]) {
          const h = amostrarAlturaMundo(sx + nx * lat, sz + nz * lat);
          if (h < ySoloMin) ySoloMin = h;
          if (h > ySoloMax) ySoloMax = h;
        }
      }
      numDegraus = Math.max(2, Math.min(18, Math.ceil((yTopoTabuleiro - (ySoloMin - 0.35)) / ALTURA_DEGRAU_PONTE)));
    }
    return { dirX, dirZ, inicioX, inicioZ, ySoloMin, ySoloMax, numDegraus };
  };

  const escadaA = construirEscada(
    mx - ux * (comprimento * 0.5),
    mz - uz * (comprimento * 0.5),
    -ux,
    -uz,
    bancoA.yMin,
  );
  const escadaB = construirEscada(
    mx + ux * (comprimento * 0.5),
    mz + uz * (comprimento * 0.5),
    ux,
    uz,
    bancoB.yMin,
  );

  return {
    mx,
    mz,
    yTopoTabuleiro,
    yFundoRio: ponte.yFundoMin,
    comprimento,
    yaw: Math.atan2(-uz, ux),
    largura: ponte.largura,
    escadaA,
    escadaB,
    estilo: 'madeira',
    offsetCenaX,
    offsetCenaZ,
    zonaUnicaId: `ponte_estrada:${ponte.id}`,
  };
}

function criarTexturaMadeiraPonte(corBase: [number, number, number], variacao: number, seedExtra: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(32, 32);
    preencherPixelsTexturaVila(img.data, 32, corBase, variacao, 'tabua', seedExtra);
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function prepararGeometriaParaMescla(
  geo: THREE.BufferGeometry,
  wx: number,
  wy: number,
  wz: number,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  geo.dispose();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  if (rz !== 0) g.rotateZ(rz);
  if (ry !== 0) g.rotateY(ry);
  g.translate(wx, wy, wz);
  return g;
}

export interface PonteConstruidaResultado {
  grupo: THREE.Group;
  geometrias: THREE.BufferGeometry[];
  cilindros: CilindroColisao3D[];
  zonas: ZonaExclusaoConstrucao[];
  spec: EspecificacaoPonteRender;
}

/**
 * Constrói uma única ponte de madeira mesclada por material (<= 2 meshes) pronta para cena
 * e já validada por `bloquearSeObjetoPesado`.
 */
export function construirGrupoPonteMadeira(
  ponte: PonteEstradaSerializada,
  amostrarAlturaMundo: (mundoX: number, mundoZ: number) => number,
  offsetCenaX: number,
  offsetCenaZ: number,
  matTabuaClara: THREE.Material,
  matVigaEscura: THREE.Material,
  usarSombras: boolean,
): PonteConstruidaResultado | null {
  const spec = planejarEspecificacaoPonteEstrada(ponte, amostrarAlturaMundo, offsetCenaX, offsetCenaZ);
  const balde = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const cilindros: CilindroColisao3D[] = [];
  const zonas: ZonaExclusaoConstrucao[] = [];

  const addGeo: CallbackAddGeoPonte = (mat, geo, wx, wy, wz, ry = 0, rz = 0) => {
    const g = prepararGeometriaParaMescla(geo, wx + offsetCenaX, wy, wz + offsetCenaZ, ry, rz);
    let arr = balde.get(mat);
    if (!arr) {
      arr = [];
      balde.set(mat, arr);
    }
    arr.push(g);
  };

  emitirGeometriaEColisaoPonte(
    spec,
    {
      mTabuleiro: matTabuaClara,
      mDegrau: matTabuaClara,
      mGuarda: matVigaEscura,
      mPilar: matVigaEscura,
      mPoste: matVigaEscura,
    },
    addGeo,
    cilindros,
    zonas,
  );

  const grupo = new THREE.Group();
  grupo.name = `ponte_estrada_${ponte.id}`;
  const geometrias: THREE.BufferGeometry[] = [];

  for (const [mat, lista] of balde.entries()) {
    if (lista.length === 0) continue;
    const merged = mergeGeometries(lista, false);
    for (let i = 0; i < lista.length; i++) lista[i].dispose();
    if (!merged) continue;
    merged.computeBoundingSphere();
    geometrias.push(merged);
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = usarSombras;
    mesh.receiveShadow = usarSombras;
    mesh.userData = { geoPropria: true };
    grupo.add(mesh);
  }

  if (bloquearSeObjetoPesado(grupo, `ponte_estrada_${ponte.id}`)) {
    for (const g of geometrias) g.dispose();
    return null;
  }

  return { grupo, geometrias, cilindros, zonas, spec };
}

interface EntradaPonteAtiva {
  ponte: PonteEstradaSerializada;
  mx: number;
  mz: number;
  grupo: THREE.Group;
  geometrias: THREE.BufferGeometry[];
  zonaId: string;
}

/**
 * Gerenciador de streaming por distância das pontes de madeira das estradas mundiais.
 * Usa grade espacial local (128m), oculta pontes além de 160m e descarrega além de 240m.
 */
export class GerenciadorPontesEstrada {
  readonly grupo = new THREE.Group();
  private readonly buckets = new Map<string, PonteEstradaSerializada[]>();
  private readonly ativas = new Map<string, EntradaPonteAtiva>();
  private readonly candidatasTemp: PonteEstradaSerializada[] = [];
  private readonly chavesVistasTemp = new Set<string>();

  private texTabua: THREE.CanvasTexture | null = null;
  private texViga: THREE.CanvasTexture | null = null;
  private matTabuaClara: THREE.MeshStandardMaterial | null = null;
  private matVigaEscura: THREE.MeshStandardMaterial | null = null;

  private totalPontes = 0;
  private ultJogX = Number.NaN;
  private ultJogZ = Number.NaN;
  private ultCheckMs = 0;

  private garantirMateriais(): { matTabuaClara: THREE.Material; matVigaEscura: THREE.Material } {
    if (!this.texTabua) {
      this.texTabua = criarTexturaMadeiraPonte([162, 114, 66], 16, 11);
    }
    if (!this.texViga) {
      this.texViga = criarTexturaMadeiraPonte([104, 68, 38], 14, 29);
    }
    if (!this.matTabuaClara) {
      this.matTabuaClara = new THREE.MeshStandardMaterial({
        map: this.texTabua,
        roughness: 0.9,
        metalness: 0,
        flatShading: true,
      });
    }
    if (!this.matVigaEscura) {
      this.matVigaEscura = new THREE.MeshStandardMaterial({
        map: this.texViga,
        roughness: 0.94,
        metalness: 0,
        flatShading: true,
      });
    }
    return { matTabuaClara: this.matTabuaClara, matVigaEscura: this.matVigaEscura };
  }

  configurar(
    pontes: readonly PonteEstradaSerializada[] | null,
    colisaoProps?: ColisaoProps3D,
    onRemoverZona?: (id: string) => void,
  ): void {
    this.limpar(colisaoProps, onRemoverZona);
    if (!pontes || pontes.length === 0) return;
    this.totalPontes = pontes.length;
    for (let i = 0; i < pontes.length; i++) {
      const p = pontes[i];
      const mx = (p.ax + p.bx) * 0.5;
      const mz = (p.az + p.bz) * 0.5;
      const bx = Math.floor(mx / TAMANHO_CELULA_PONTE);
      const bz = Math.floor(mz / TAMANHO_CELULA_PONTE);
      const chave = `${bx},${bz}`;
      let arr = this.buckets.get(chave);
      if (!arr) {
        arr = [];
        this.buckets.set(chave, arr);
      }
      arr.push(p);
    }
  }

  atualizarProximidade(
    agoraMs: number,
    jogadorCenaX: number,
    jogadorCenaZ: number,
    offsetCenaX: number,
    offsetCenaZ: number,
    amostrarAlturaCena: (cenaX: number, cenaZ: number) => number,
    usarSombras: boolean,
    colisaoProps: ColisaoProps3D,
    onRegistrarZonas: (zonas: readonly ZonaExclusaoConstrucao[]) => void,
    onRemoverZona: (id: string) => void,
  ): void {
    if (this.totalPontes === 0) return;

    const mundoX = jogadorCenaX - offsetCenaX;
    const mundoZ = jogadorCenaZ - offsetCenaZ;
    const mudouDist =
      Number.isNaN(this.ultJogX) ||
      (mundoX - this.ultJogX) * (mundoX - this.ultJogX) +
        (mundoZ - this.ultJogZ) * (mundoZ - this.ultJogZ) >=
        DIST_MIN_CHECK_SQ;

    if (!mudouDist && agoraMs - this.ultCheckMs < INTERVALO_CHECK_MS) {
      return;
    }
    this.ultJogX = mundoX;
    this.ultJogZ = mundoZ;
    this.ultCheckMs = agoraMs;

    const bx0 = Math.floor((mundoX - RAIO_CARREGAR_PONTE) / TAMANHO_CELULA_PONTE);
    const bx1 = Math.floor((mundoX + RAIO_CARREGAR_PONTE) / TAMANHO_CELULA_PONTE);
    const bz0 = Math.floor((mundoZ - RAIO_CARREGAR_PONTE) / TAMANHO_CELULA_PONTE);
    const bz1 = Math.floor((mundoZ + RAIO_CARREGAR_PONTE) / TAMANHO_CELULA_PONTE);

    this.candidatasTemp.length = 0;
    this.chavesVistasTemp.clear();
    const rLoadSq = RAIO_CARREGAR_PONTE * RAIO_CARREGAR_PONTE;

    for (let bz = bz0; bz <= bz1; bz++) {
      for (let bx = bx0; bx <= bx1; bx++) {
        const lista = this.buckets.get(`${bx},${bz}`);
        if (!lista) continue;
        for (let i = 0; i < lista.length; i++) {
          const p = lista[i];
          if (this.chavesVistasTemp.has(p.id)) continue;
          const mx = (p.ax + p.bx) * 0.5;
          const mz = (p.az + p.bz) * 0.5;
          const dx = mx - mundoX;
          const dz = mz - mundoZ;
          if (dx * dx + dz * dz <= rLoadSq) {
            this.chavesVistasTemp.add(p.id);
            this.candidatasTemp.push(p);
          }
        }
      }
    }

    if (this.candidatasTemp.length > 0) {
      const { matTabuaClara, matVigaEscura } = this.garantirMateriais();
      const amostrarAlturaMundo = (wx: number, wz: number): number =>
        amostrarAlturaCena(wx + offsetCenaX, wz + offsetCenaZ);

      for (let i = 0; i < this.candidatasTemp.length; i++) {
        const p = this.candidatasTemp[i];
        if (this.ativas.has(p.id)) continue;

        const construida = construirGrupoPonteMadeira(
          p,
          amostrarAlturaMundo,
          offsetCenaX,
          offsetCenaZ,
          matTabuaClara,
          matVigaEscura,
          usarSombras,
        );
        if (!construida) continue;

        const mx = (p.ax + p.bx) * 0.5;
        const mz = (p.az + p.bz) * 0.5;
        this.grupo.add(construida.grupo);
        colisaoProps.registrarCilindros(`ponte_estrada_${p.id}`, construida.cilindros);
        onRegistrarZonas(construida.zonas);
        this.ativas.set(p.id, {
          ponte: p,
          mx,
          mz,
          grupo: construida.grupo,
          geometrias: construida.geometrias,
          zonaId: `ponte_estrada:${p.id}`,
        });
      }
    }

    const rHideSq = RAIO_OCULTAR_PONTE * RAIO_OCULTAR_PONTE;
    const rUnloadSq = RAIO_DESCARREGAR_PONTE * RAIO_DESCARREGAR_PONTE;
    for (const [id, entry] of this.ativas.entries()) {
      const dx = entry.mx - mundoX;
      const dz = entry.mz - mundoZ;
      const dSq = dx * dx + dz * dz;
      if (dSq > rUnloadSq) {
        this.grupo.remove(entry.grupo);
        for (let i = 0; i < entry.geometrias.length; i++) entry.geometrias[i].dispose();
        colisaoProps.removerGrupo(`ponte_estrada_${id}`);
        onRemoverZona(entry.zonaId);
        this.ativas.delete(id);
      } else {
        entry.grupo.visible = dSq <= rHideSq;
      }
    }
  }

  limpar(colisaoProps?: ColisaoProps3D, onRemoverZona?: (id: string) => void): void {
    for (const [id, entry] of this.ativas.entries()) {
      this.grupo.remove(entry.grupo);
      for (let i = 0; i < entry.geometrias.length; i++) entry.geometrias[i].dispose();
      colisaoProps?.removerGrupo(`ponte_estrada_${id}`);
      onRemoverZona?.(entry.zonaId);
    }
    this.ativas.clear();
    this.buckets.clear();
    this.totalPontes = 0;
    this.ultJogX = Number.NaN;
    this.ultJogZ = Number.NaN;
    this.ultCheckMs = 0;
  }

  dispose(colisaoProps?: ColisaoProps3D, onRemoverZona?: (id: string) => void): void {
    this.limpar(colisaoProps, onRemoverZona);
    this.matTabuaClara?.dispose();
    this.matVigaEscura?.dispose();
    this.texTabua?.dispose();
    this.texViga?.dispose();
    this.matTabuaClara = null;
    this.matVigaEscura = null;
    this.texTabua = null;
    this.texViga = null;
  }
}
