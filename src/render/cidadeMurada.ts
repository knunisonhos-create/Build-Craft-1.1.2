/**
 * Cidade Murada adaptada ao terreno real (3 instâncias únicas no mundo).
 *
 * Princípios de design (fiel ao modelo hexagonal/voxel do jogo e ao pedido do usuário):
 *  - NÃO cria um platô gigante: emite apenas micro-zonas de aplanamento (`zonasAplanamento`)
 *    debaixo de cada casa, loja, praça e casarão, cada um na PRÓPRIA altura natural do terreno!
 *  - As muralhas e torres acompanham a inclinação real da montanha/encosta (cada segmento
 *    de ~1,5 tiles amostra `yA` e `yB` diretamente do solo, com saias profundas de fundação
 *    para nunca flutuar mesmo em penhascos ou leitos de rio).
 *  - Onde um rio atravessa a muralha, o segmento vira arco/ponte sobre a água (sem tapar o rio).
 *  - Onde um rio atravessa o interior da cidade, nenhuma casa é colocada sobre a água e
 *    pontes arqueadas de pedra ligam as duas margens.
 *  - Todas as texturas (paredes, telhados, madeira, pedra, porta, calçada e flâmulas)
 *    combinam automaticamente com o bioma local via `vilaPaletasBioma.ts`.
 *  - Geometrias são mescladas por material (`mergeGeometries`) para manter pouquíssimas draw calls.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { InfoCidadeMapa } from '../jogo/distribuicaoCidadesMundo';
import { alturaNaLaje } from '../jogo/iaVilaLogica';
import {
  criarZonaCirculo,
  type ZonaExclusaoConstrucao,
} from '../jogo/zonasExclusaoConstrucao';
import { ALTURA_AGUA_MAR, ALTURA_LAJE, type ZonaAplanamento, type ZonaCidadeNivelada } from '../tipos';
import type { CilindroColisao3D } from './colisaoProps';
import {
  LARGURA_NAVIO_MEDIO,
  atualizarAnimacaoNaviosPorto,
  coletarCilindrosColisaoNavio,
  criarInstanciaNavioMedio,
  criarPacoteAssetsNavioMedio,
  type InstanciaNavioRender,
  type PacoteAssetsNavioMedio,
} from './navio';
import {
  obterPaletaVilaBioma,
  preencherPixelsTexturaVila,
  type PaletaVilaBioma,
} from './vilaPaletasBioma';

export interface Vertice2D {
  x: number;
  z: number;
}

export interface CasaPlanejadaCidade {
  lx: number;
  lz: number;
  mundoX: number;
  mundoZ: number;
  altura: number;
  yaw: number;
  alta: boolean;
  telhaAlt: boolean;
}

export interface LojaPlanejadaCidade {
  lx: number;
  lz: number;
  mundoX: number;
  mundoZ: number;
  altura: number;
  yaw: number;
}

export interface CasaraoPlanejadoCidade {
  lx: number;
  lz: number;
  mundoX: number;
  mundoZ: number;
  altura: number;
  yaw: number;
}

export interface PracaPlanejadaCidade {
  lx: number;
  lz: number;
  mundoX: number;
  mundoZ: number;
  altura: number;
  yaw: number;
}

export interface SegmentoMuralhaCidade {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  mx: number;
  mz: number;
  yA: number;
  yB: number;
  yBase: number;
  /** Cota horizontal do topo da muralha (muralha SEMPRE 100% vertical, nivelada em degraus). */
  yTopo: number;
  /** Cota profunda da fundação vertical para selar qualquer penhasco abaixo do muro. */
  yFundo: number;
  comprimento: number;
  yaw: number;
  /** Mantido em 0: muralhas seguem nivelamento estritamente vertical. */
  inclinacao: number;
  sobreAgua: boolean;
  ehPortao: boolean;
}

export interface TorreMuralhaCidade {
  mundoX: number;
  mundoZ: number;
  yBase: number;
  /** Cota do topo da alvenaria da torre (sempre acima das muralhas vizinhas). */
  yTopo: number;
  /** Cota profunda da base da torre. */
  yFundo: number;
  raio: number;
  ehPortao: boolean;
}

export interface EscadaPonteCidade {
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

export interface PonteRioCidade {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  mx: number;
  mz: number;
  yPiso: number;
  yTopoTabuleiro: number;
  yFundoRio: number;
  comprimento: number;
  yaw: number;
  largura: number;
  escadaA: EscadaPonteCidade;
  escadaB: EscadaPonteCidade;
}

export interface LampiaoCidade {
  mundoX: number;
  mundoZ: number;
  yBase: number;
}

export interface ArvoreCidade {
  mundoX: number;
  mundoZ: number;
  yBase: number;
  escala: number;
}

export interface PortaoCidade {
  mundoX: number;
  mundoZ: number;
  yBase: number;
  yaw: number;
  largura: number;
}

export type TipoPlatoCidade = 'castelo' | 'casa' | 'loja' | 'praca' | 'extra';

export interface PlatoCidade {
  id: string;
  tipo: TipoPlatoCidade;
  mundoX: number;
  mundoZ: number;
  /** Meia-largura em tiles (10×10 → meioX = 5). */
  meioX: number;
  /** Meia-profundidade em tiles (10×10 → meioZ = 5). */
  meioZ: number;
  /** Altura final nivelada do platô (m). */
  altura: number;
  /** Cota inteira em lajes do platô (plana em todo o retângulo seco). */
  laje: number;
}

export interface TileEstradaCidade {
  gx: number;
  gz: number;
  yBase: number;
  /** true = estrada principal (portão → praça → platôs → castelo). */
  principal: boolean;
  /** Menor altura entre vizinhos secos (desenha o degrau vertical sem fresta). */
  yMinViz: number;
}

export interface FaixaEstrada3xInfo {
  tiles: Array<{ gx: number; gz: number; laje: number }>;
  principal: boolean;
  externa: boolean;
}

export interface PierMadeiraCidade {
  inicioX: number;
  inicioZ: number;
  fimX: number;
  fimZ: number;
  centroX: number;
  centroZ: number;
  dirX: number;
  dirZ: number;
  comprimento: number;
  largura: number;
  yaw: number;
  yDeck: number;
  ySoloInicio: number;
  yFundoAgua: number;
  ehPierMar: boolean;
  degrausEntrada: number;
}

export interface NavioPlanejadoCidade {
  mundoX: number;
  mundoZ: number;
  yaw: number;
  atracado: boolean;
  fase: number;
}

export interface PlanoCidadeMurada {
  verticesMundo: Vertice2D[];
  casas: CasaPlanejadaCidade[];
  loja: LojaPlanejadaCidade | null;
  casarao: CasaraoPlanejadoCidade | null;
  praca: PracaPlanejadaCidade | null;
  portao: PortaoCidade;
  segmentosMuralha: SegmentoMuralhaCidade[];
  torres: TorreMuralhaCidade[];
  pontes: PonteRioCidade[];
  piersPorto: PierMadeiraCidade[];
  navios: NavioPlanejadoCidade[];
  ehCosteira?: boolean;
  direcaoMar?: { x: number; z: number };
  lampioes: LampiaoCidade[];
  arvores: ArvoreCidade[];
  /** Platôs planos dentro da cidade (10×10 por casa, extras e grande platô do castelo). */
  platos: PlatoCidade[];
  /** Tiles da estrada em pedra conectando portão, casas, platôs extras e castelo. */
  estradas: TileEstradaCidade[];
  /** Faixas transversais 3×1 (sempre com os 3 tiles horizontais na mesma altura em lajes). */
  faixasEstrada: FaixaEstrada3xInfo[];
  /** Ponto seguro e plano na base da rampa externa de acesso ao portão. */
  pontoAcessoPortao?: { mundoX: number; mundoZ: number };
  /** Micro-zonas de aplanamento SOMENTE sob cada prédio/praça (compatibilidade). */
  zonasAplanamento: ZonaAplanamento[];
  /** Grade pré-nivelada do interior da cidade garantindo Δ <= 2 lajes entre tiles vizinhos. */
  zonaNivelada: ZonaCidadeNivelada;
}

const FIADAS_MURALHA = 11;
const ALTURA_FIADA = 0.42;
const TOPO_MURALHA = FIADAS_MURALHA * ALTURA_FIADA; // 4.62
const MAX_DIF_LAJES_INTERIOR = 2; // Máximo 2 tijolos (0,50 m) entre tiles vizinhos dentro da cidade
const MARGEM_SAIA_CIDADE = 40;

function criarPrng(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/** Verifica se (px, pz) está dentro de um polígono convexo/orgânico simples. */
function pontoNoPoligono(px: number, pz: number, poly: readonly Vertice2D[]): boolean {
  let dentro = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const zi = poly[i].z;
    const xj = poly[j].x;
    const zj = poly[j].z;
    const intersecta = zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi;
    if (intersecta) dentro = !dentro;
  }
  return dentro;
}

/** Distância mínima de (px, pz) até a borda mais próxima do polígono. */
function distanciaBordaPoligono(px: number, pz: number, poly: readonly Vertice2D[]): number {
  let min = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const len2 = abx * abx + abz * abz;
    const t = len2 > 1e-6 ? Math.max(0, Math.min(1, ((px - a.x) * abx + (pz - a.z) * abz) / len2)) : 0;
    const qx = a.x + abx * t;
    const qz = a.z + abz * t;
    const d = Math.hypot(px - qx, pz - qz);
    if (d < min) min = d;
  }
  return min;
}

/** Verifica se um disco de raio `raio` está 100% em terra seca (evita aplanar rios!). */
function discoSeco(
  cx: number,
  cz: number,
  raio: number,
  amostrarAgua: (mx: number, mz: number) => boolean,
): boolean {
  if (amostrarAgua(cx, cz)) return false;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    if (amostrarAgua(cx + Math.cos(a) * raio, cz + Math.sin(a) * raio)) return false;
  }
  if (raio > 3.8) {
    const rMeio = raio * 0.55;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.25;
      if (amostrarAgua(cx + Math.cos(a) * rMeio, cz + Math.sin(a) * rMeio)) return false;
    }
  }
  return true;
}

/** Verifica se um retângulo alinhado ao eixo está 100% em terra seca. */
function retanguloSeco(
  cx: number,
  cz: number,
  meioX: number,
  meioZ: number,
  amostrarAgua: (mx: number, mz: number) => boolean,
): boolean {
  const passo = Math.max(2.0, Math.min(meioX, meioZ) * 0.5);
  for (let dz = -meioZ; dz <= meioZ + 0.001; dz += passo) {
    const pz = cz + Math.min(meioZ, dz);
    for (let dx = -meioX; dx <= meioX + 0.001; dx += passo) {
      const px = cx + Math.min(meioX, dx);
      if (amostrarAgua(px, pz)) return false;
    }
  }
  if (amostrarAgua(cx + meioX, cz + meioZ)) return false;
  if (amostrarAgua(cx - meioX, cz + meioZ)) return false;
  if (amostrarAgua(cx + meioX, cz - meioZ)) return false;
  if (amostrarAgua(cx - meioX, cz - meioZ)) return false;
  return true;
}

/** Verifica se todos os cantos e o centro de um retângulo ficam dentro do polígono com folga. */
function retanguloNoPoligono(
  cx: number,
  cz: number,
  meioX: number,
  meioZ: number,
  poly: readonly Vertice2D[],
  folgaBorda: number,
): boolean {
  const pts: Array<[number, number]> = [
    [cx, cz],
    [cx - meioX, cz - meioZ],
    [cx + meioX, cz - meioZ],
    [cx + meioX, cz + meioZ],
    [cx - meioX, cz + meioZ],
    [cx, cz - meioZ],
    [cx, cz + meioZ],
    [cx - meioX, cz],
    [cx + meioX, cz],
  ];
  for (let i = 0; i < pts.length; i++) {
    const [px, pz] = pts[i];
    if (!pontoNoPoligono(px, pz, poly)) return false;
    if (distanciaBordaPoligono(px, pz, poly) < folgaBorda) return false;
  }
  return true;
}

interface RectPlatoGrade {
  pl: PlatoCidade;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  laje: number;
}

interface ResultadoGradeNivelada {
  zonaNivelada: ZonaCidadeNivelada;
  amostrarAlturaNivelada: (mx: number, mz: number) => number;
  origemX: number;
  origemZ: number;
  largura: number;
  altura: number;
  dentro: Uint8Array;
  seco: Uint8Array;
  lajesOut: Uint16Array;
  lajesOrig: Uint16Array;
  distFora: Float32Array;
  platosRects: RectPlatoGrade[];
}

/**
 * Constrói uma grade pré-nivelada cobrindo toda a cidade orgânica + saia externa:
 *  - Carimba platôs retangulares 100% planos (10×10 por casa, extras e grande platô do castelo).
 *  - Ajusta previamente as cotas entre platôs para que mantenham diferença compatível com Δ <= 2
 *    lajes por tile nas rampas entre eles, preservando os platôs planos.
 *  - Em cidades de montanha, impede rebaixamento abaixo da altura base da montanha (evitando panela/cratera).
 *  - Preserva o leito de rios intacto e suaviza a transição externa de volta à montanha.
 */
function construirGradeNiveladaCidade(
  cidadeId: string,
  verticesMundo: readonly Vertice2D[],
  platos: PlatoCidade[],
  amostrarAlturaNatural: (mx: number, mz: number) => number,
  amostrarAgua: (mx: number, mz: number) => boolean,
  ehMontanha: boolean,
  altBaseCidade: number,
): ResultadoGradeNivelada {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < verticesMundo.length; i++) {
    const v = verticesMundo[i];
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.z < minZ) minZ = v.z;
    if (v.z > maxZ) maxZ = v.z;
  }

  const origemX = Math.floor(minX) - MARGEM_SAIA_CIDADE;
  const origemZ = Math.floor(minZ) - MARGEM_SAIA_CIDADE;
  const largura = Math.ceil(maxX) + MARGEM_SAIA_CIDADE - origemX + 1;
  const altura = Math.ceil(maxZ) + MARGEM_SAIA_CIDADE - origemZ + 1;
  const total = largura * altura;

  const lajes = new Float32Array(total);
  const lajesOrig = new Uint16Array(total);
  const dentro = new Uint8Array(total);
  const seco = new Uint8Array(total);
  const fixo = new Uint8Array(total);
  const peso = new Uint8Array(total);
  const distFora = new Float32Array(total);

  for (let cz = 0; cz < altura; cz++) {
    const gz = origemZ + cz + 0.5;
    const row = cz * largura;
    for (let cx = 0; cx < largura; cx++) {
      const gx = origemX + cx + 0.5;
      const i = row + cx;
      const h = Math.max(0.25, amostrarAlturaNatural(gx, gz));
      const lj = Math.max(1, Math.round(h / ALTURA_LAJE));
      lajes[i] = lj;
      lajesOrig[i] = lj;
      const ehAgua = amostrarAgua(gx, gz);
      seco[i] = ehAgua ? 0 : 1;

      const noPoligono = pontoNoPoligono(gx, gz, verticesMundo);
      const dBorda = distanciaBordaPoligono(gx, gz, verticesMundo);
      if (noPoligono || dBorda <= 1.2) {
        dentro[i] = 1;
        distFora[i] = 0;
      } else {
        dentro[i] = 0;
        distFora[i] = dBorda;
      }
    }
  }

  // Em cidades sobre montanha, eleva depressões localizadas para perto da altura base
  // da montanha antes de nivelar, evitando que um buraco/penhasco cave toda a cidade.
  if (ehMontanha) {
    const lajeBaseMontanha = Math.max(2, Math.round(altBaseCidade / ALTURA_LAJE));
    const lajePisoMontanha = Math.max(2, lajeBaseMontanha - 32);
    for (let i = 0; i < total; i++) {
      if (dentro[i] && seco[i] && lajes[i] < lajePisoMontanha) {
        lajes[i] = lajePisoMontanha;
      }
    }
  }

  // 1. Suavização leve inicial dentro da cidade para eliminar espigões agudos de montanha
  const tmp = new Float32Array(total);
  for (let passe = 0; passe < 4; passe++) {
    tmp.set(lajes);
    for (let cz = 1; cz < altura - 1; cz++) {
      const row = cz * largura;
      for (let cx = 1; cx < largura - 1; cx++) {
        const i = row + cx;
        if (!dentro[i] || !seco[i]) continue;
        let soma = tmp[i] * 2;
        let n = 2;
        const viz = [i - 1, i + 1, i - largura, i + largura];
        for (let k = 0; k < 4; k++) {
          const vi = viz[k];
          if (seco[vi]) {
            soma += tmp[vi];
            n++;
          }
        }
        lajes[i] = soma / n;
      }
    }
  }

  // 2. Arredonda levemente para patamares pares (2 lajes = 0,5 m) formando pequenos platôs orgânicos
  for (let i = 0; i < total; i++) {
    if (!dentro[i] || !seco[i]) continue;
    lajes[i] = Math.max(2, Math.round(lajes[i] / 2) * 2);
  }

  // 3. Calcula os retângulos exatos dos platôs (ex.: 10×10 por casa, 18×18 pro castelo)
  //    e harmoniza as cotas entre pares de platôs para que as rampas nunca excedam 2 lajes/tile.
  const rects: RectPlatoGrade[] = [];
  for (let pi = 0; pi < platos.length; pi++) {
    const pl = platos[pi];
    const wTiles = Math.max(2, Math.round(pl.meioX * 2));
    const hTiles = Math.max(2, Math.round(pl.meioZ * 2));
    const rawX0 = Math.round(pl.mundoX - pl.meioX - origemX);
    const rawZ0 = Math.round(pl.mundoZ - pl.meioZ - origemZ);
    const x0 = Math.max(0, Math.min(largura - 1, rawX0));
    const x1 = Math.max(x0, Math.min(largura - 1, rawX0 + wTiles - 1));
    const z0 = Math.max(0, Math.min(altura - 1, rawZ0));
    const z1 = Math.max(z0, Math.min(altura - 1, rawZ0 + hTiles - 1));

    let soma = 0;
    let cnt = 0;
    for (let cz = z0; cz <= z1; cz++) {
      const row = cz * largura;
      for (let cx = x0; cx <= x1; cx++) {
        const i = row + cx;
        if (!dentro[i] || !seco[i]) continue;
        soma += lajes[i];
        cnt++;
      }
    }
    if (cnt === 0) continue;
    let lajePlato = Math.max(2, Math.round((soma / cnt) / 2) * 2);
    // Eleva levemente o grande platô do castelo para coroar a cidade
    if (pl.tipo === 'castelo') {
      lajePlato += 2;
    }
    rects.push({ pl, x0, x1, z0, z1, laje: lajePlato });
  }

  // Relaxa cotas entre platôs para caber dentro do limite de 2 lajes por tile no espaço entre eles
  for (let it = 0; it < 36; it++) {
    let mudou = false;
    for (let a = 0; a < rects.length; a++) {
      const ra = rects[a];
      for (let b = a + 1; b < rects.length; b++) {
        const rb = rects[b];
        const dx = Math.max(0, Math.max(ra.x0 - rb.x1, rb.x0 - ra.x1));
        const dz = Math.max(0, Math.max(ra.z0 - rb.z1, rb.z0 - ra.z1));
        const passos = dx + dz;
        const maxDif = Math.max(0, passos) * MAX_DIF_LAJES_INTERIOR;
        const dif = ra.laje - rb.laje;
        if (Math.abs(dif) <= maxDif) continue;
        const excesso = Math.abs(dif) - maxDif;
        const sinal = dif > 0 ? 1 : -1;
        // Prioriza preservar o grande platô do castelo um pouco mais alto
        if (ra.pl.tipo === 'castelo' && rb.pl.tipo !== 'castelo') {
          rb.laje = Math.max(2, rb.laje + sinal * excesso);
        } else if (rb.pl.tipo === 'castelo' && ra.pl.tipo !== 'castelo') {
          ra.laje = Math.max(2, ra.laje - sinal * excesso);
        } else {
          const metA = Math.ceil(excesso * 0.5);
          const metB = excesso - metA;
          ra.laje = Math.max(2, ra.laje - sinal * metA);
          rb.laje = Math.max(2, rb.laje + sinal * metB);
        }
        mudou = true;
      }
    }
    if (!mudou) break;
  }

  // Carimba cada platô no mapa como 100% plano e fixo
  for (let ri = 0; ri < rects.length; ri++) {
    const r = rects[ri];
    for (let cz = r.z0; cz <= r.z1; cz++) {
      const row = cz * largura;
      for (let cx = r.x0; cx <= r.x1; cx++) {
        const i = row + cx;
        if (!dentro[i] || !seco[i]) continue;
        lajes[i] = r.laje;
        fixo[i] = 1;
      }
    }
  }

  // Converte para inteiros antes da relaxação estrita de declive
  const lajesInt = new Int32Array(total);
  for (let i = 0; i < total; i++) {
    lajesInt[i] = Math.max(1, Math.round(lajes[i]));
  }

  // 4. Garante matematicamente |Δ| <= 2 lajes entre TODOS os tiles secos vizinhos dentro da cidade
  //    (primeiro preserva 100% dos platôs planos e rampa apenas os corredores entre eles)
  const relaxarPar = (a: number, b: number, maxDif: number, respeitarFixo: boolean): boolean => {
    if (!seco[a] || !seco[b]) return false;
    const dif = lajesInt[a] - lajesInt[b];
    if (Math.abs(dif) <= maxDif) return false;
    const excesso = Math.abs(dif) - maxDif;
    const sinal = dif > 0 ? 1 : -1;
    const aFixo = respeitarFixo && fixo[a] === 1;
    const bFixo = respeitarFixo && fixo[b] === 1;
    if (aFixo && !bFixo) {
      lajesInt[b] += sinal * excesso;
    } else if (!aFixo && bFixo) {
      lajesInt[a] -= sinal * excesso;
    } else {
      const metA = Math.ceil(excesso * 0.5);
      const metB = excesso - metA;
      lajesInt[a] -= sinal * metA;
      lajesInt[b] += sinal * metB;
    }
    if (lajesInt[a] < 1) lajesInt[a] = 1;
    if (lajesInt[b] < 1) lajesInt[b] = 1;
    return true;
  };

  // Passadas respeitando integralmente os platôs planos
  for (let it = 0; it < 120; it++) {
    let mudou = false;
    for (let cz = 0; cz < altura; cz++) {
      const row = cz * largura;
      for (let cx = 0; cx < largura; cx++) {
        const i = row + cx;
        if (!dentro[i] || !seco[i]) continue;
        if (cx + 1 < largura && dentro[i + 1] && relaxarPar(i, i + 1, MAX_DIF_LAJES_INTERIOR, true)) {
          mudou = true;
        }
        if (cz + 1 < altura && dentro[i + largura] && relaxarPar(i, i + largura, MAX_DIF_LAJES_INTERIOR, true)) {
          mudou = true;
        }
      }
    }
    if (!mudou) break;
  }

  // Nota: a garantia final estrita de |Δ| <= 2 lajes (respeitando 100% dos platôs rígidos
  //       e faixas horizontais 3×Y das estradas) é aplicada via Union-Find + envelope 2-Lipschitz
  //       em `planejarEstradasCidade`, evitando qualquer rampa cruzando dentro dos platôs.

  // 5. Inicializa pesos da saia externa; a suavização final da saia roda depois das estradas/rampa
  const lajesOut = new Uint16Array(total);
  for (let i = 0; i < total; i++) {
    if (dentro[i]) {
      peso[i] = seco[i] ? 255 : 0;
      lajesOut[i] = Math.max(1, lajesInt[i]);
    } else if (distFora[i] <= MARGEM_SAIA_CIDADE && seco[i]) {
      const t = Math.max(0, Math.min(1, (distFora[i] - 1.2) / (MARGEM_SAIA_CIDADE - 1.2)));
      const s = 1 - t * t * (3 - 2 * t);
      peso[i] = Math.min(254, Math.round(s * 255));
      lajesOut[i] = lajesOrig[i];
    } else {
      peso[i] = 0;
      lajesOut[i] = lajesOrig[i];
    }
  }

  const zonaNivelada: ZonaCidadeNivelada = {
    cidadeId,
    origemX,
    origemZ,
    largura,
    altura,
    lajes: lajesOut,
    peso,
  };

  const amostrarAlturaNivelada = (mx: number, mz: number): number => {
    const cx = Math.floor(mx - origemX);
    const cz = Math.floor(mz - origemZ);
    if (cx >= 0 && cx < largura && cz >= 0 && cz < altura) {
      const i = cz * largura + cx;
      const p = peso[i];
      if (p >= 255) return lajesOut[i] * ALTURA_LAJE;
      if (p > 0 && seco[i]) {
        const w = p / 255;
        const nat = Math.max(0.25, amostrarAlturaNatural(mx, mz));
        return lajesOut[i] * ALTURA_LAJE * w + nat * (1 - w);
      }
    }
    return amostrarAlturaNatural(mx, mz);
  };

  // Sincroniza a altura final real de cada platô após a relaxação
  for (let ri = 0; ri < rects.length; ri++) {
    const r = rects[ri];
    const cx = Math.max(0, Math.min(largura - 1, Math.round((r.x0 + r.x1) * 0.5)));
    const cz = Math.max(0, Math.min(altura - 1, Math.round((r.z0 + r.z1) * 0.5)));
    const lj = Math.max(1, lajesOut[cz * largura + cx]);
    r.pl.laje = lj;
    r.pl.altura = lj * ALTURA_LAJE;
  }

  return {
    zonaNivelada,
    amostrarAlturaNivelada,
    origemX,
    origemZ,
    largura,
    altura,
    dentro,
    seco,
    lajesOut,
    lajesOrig,
    distFora,
    platosRects: rects,
  };
}

interface NoEstrada {
  id: string;
  gx: number;
  gz: number;
  ehPrincipal: boolean;
  prioridade: number;
}

interface FaixaEstradaRaw {
  indices: number[]; // sempre até 3 índices transversais alinhados na horizontal
  ombros: number[]; // tiles laterais ±2 (quando livres) para manter os cantos da malha sob a estrada 100% horizontais
  eixoTransversal: 'x' | 'z';
  principal: boolean;
  externa: boolean;
  laje: number;
}

/**
 * Traça estradas em linha 3×Y (3 tiles na horizontal SEMPRE no mesmo nível) conectando:
 *  - rampa acessível externa (no nível do solo) → soleira plana do portão
 *  - portão → praça → platôs intermediários → grande platô do castelo (estrada principal)
 *  - vias secundárias ligando todas as casas e demais platôs
 * E aplica as cotas niveladas diretamente em `grade.lajesOut` e `grade.zonaNivelada.peso`.
 */
function planejarEstradasCidade(
  grade: ResultadoGradeNivelada,
  nos: readonly NoEstrada[],
  ocupadoPredio: Uint8Array,
  portaoInfo: { mundoX: number; mundoZ: number; outX: number; outZ: number },
  pontoPortao: { gx: number; gz: number },
  pontoCastelo: { gx: number; gz: number } | null,
  amostrarAlturaNatural: (mx: number, mz: number) => number,
  aoCruzarRio: (ax: number, az: number, bx: number, bz: number, largura: number) => void,
  ehMontanha: boolean,
  altBaseCidade: number,
): {
  estradas: TileEstradaCidade[];
  faixasEstrada: FaixaEstrada3xInfo[];
  mascaraEstrada: Uint8Array;
  pontoAcessoPortao: { mundoX: number; mundoZ: number };
  lajePortao: number;
} {
  const { origemX, origemZ, largura, altura, dentro, seco, lajesOut } = grade;
  const peso = grade.zonaNivelada.peso;
  const total = largura * altura;
  const inSoleira = new Uint8Array(total);
  const mascaraEstrada = new Uint8Array(total); // 0=não, 1=secundária, 2=principal
  const mascaraExterna = new Uint8Array(total);
  const fixoEstrada = new Uint8Array(total);
  const faixasRaw: FaixaEstradaRaw[] = [];
  const chavesFaixa = new Set<string>();

  const paraIdx = (mx: number, mz: number): [number, number] => [
    Math.max(1, Math.min(largura - 2, Math.floor(mx - origemX))),
    Math.max(1, Math.min(altura - 2, Math.floor(mz - origemZ))),
  ];

  // Garante um tile seco próximo (evita travar caso a porta caia numa borda ocupada)
  const ajustarParaLivre = (mx: number, mz: number): number => {
    const [bx, bz] = paraIdx(mx, mz);
    const bi = bz * largura + bx;
    if (dentro[bi] && seco[bi] && !ocupadoPredio[bi]) return bi;
    let melhor = bi;
    let melhorDist = Infinity;
    for (let r = 1; r <= 7; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          const cx = bx + dx;
          const cz = bz + dz;
          if (cx < 0 || cx >= largura || cz < 0 || cz >= altura) continue;
          const i = cz * largura + cx;
          if (!dentro[i] || !seco[i] || ocupadoPredio[i]) continue;
          const d = dx * dx + dz * dz;
          if (d < melhorDist) {
            melhorDist = d;
            melhor = i;
          }
        }
      }
      if (melhorDist < Infinity) return melhor;
    }
    return bi;
  };

  // Adiciona uma faixa transversal de 3 tiles horizontais em (cx, cz)
  const adicionarFaixa3 = (
    cx: number,
    cz: number,
    eixoTransversal: 'x' | 'z',
    principal: boolean,
    externa: boolean,
    lajeForcada?: number,
  ): FaixaEstradaRaw | null => {
    const nivel = principal ? 2 : 1;
    const indices: number[] = [];
    let somaLaje = 0;
    for (let off = -1; off <= 1; off++) {
      const tx = eixoTransversal === 'x' ? cx + off : cx;
      const tz = eixoTransversal === 'z' ? cz + off : cz;
      if (tx < 0 || tx >= largura || tz < 0 || tz >= altura) continue;
      const ti = tz * largura + tx;
      if (!seco[ti]) continue;
      if (!externa && !dentro[ti]) continue;
      // Evita sobrepor núcleo físico de casas na lateral da estrada
      if (!externa && ocupadoPredio[ti] && off !== 0) continue;
      indices.push(ti);
      somaLaje += lajesOut[ti];
    }
    if (indices.length === 0) return null;

    const laje =
      lajeForcada !== undefined
        ? Math.max(1, Math.round(lajeForcada))
        : Math.max(1, Math.round(somaLaje / indices.length));

    const chave = `${cx},${cz},${eixoTransversal}`;
    if (chavesFaixa.has(chave)) {
      const ex = faixasRaw.find(
        (f) => f.eixoTransversal === eixoTransversal && f.indices.includes(cz * largura + cx),
      );
      if (ex) {
        if (principal) ex.principal = true;
        if (externa) ex.externa = true;
        if (lajeForcada !== undefined) ex.laje = laje;
        for (let k = 0; k < indices.length; k++) {
          const idx = indices[k];
          if (mascaraEstrada[idx] < nivel) mascaraEstrada[idx] = nivel;
          if (externa) mascaraExterna[idx] = 1;
        }
        return ex;
      }
    }
    chavesFaixa.add(chave);

    for (let k = 0; k < indices.length; k++) {
      const idx = indices[k];
      if (mascaraEstrada[idx] < nivel) mascaraEstrada[idx] = nivel;
      if (externa) mascaraExterna[idx] = 1;
    }
    const ombros: number[] = [];
    for (const off of [-2, 2]) {
      const ox = eixoTransversal === 'x' ? cx + off : cx;
      const oz = eixoTransversal === 'z' ? cz + off : cz;
      if (ox < 0 || ox >= largura || oz < 0 || oz >= altura) continue;
      const oi = oz * largura + ox;
      if (!seco[oi]) continue;
      if (!externa && !dentro[oi]) continue;
      if (!externa && ocupadoPredio[oi]) continue;
      ombros.push(oi);
    }
    const f: FaixaEstradaRaw = { indices, ombros, eixoTransversal, principal, externa, laje };
    faixasRaw.push(f);
    return f;
  };

  // --- A. Soleira plana do portão (coerente com a altura da montanha / terreno local) ---
  const [pgx, pgz] = paraIdx(portaoInfo.mundoX, portaoInfo.mundoZ);
  let somaAltPortaoExt = 0;
  let cntAltPortaoExt = 0;
  for (let d = 0; d <= 6; d += 2) {
    const sx = portaoInfo.mundoX + portaoInfo.outX * d;
    const sz = portaoInfo.mundoZ + portaoInfo.outZ * d;
    somaAltPortaoExt += Math.max(0.5, amostrarAlturaNatural(sx, sz));
    cntAltPortaoExt++;
  }
  const altExtPortao = somaAltPortaoExt / Math.max(1, cntAltPortaoExt);
  const [igx, igz] = paraIdx(
    portaoInfo.mundoX - portaoInfo.outX * 4,
    portaoInfo.mundoZ - portaoInfo.outZ * 4,
  );
  const altIntPortao = lajesOut[igz * largura + igx] * ALTURA_LAJE;
  let lajePortao = Math.max(
    2,
    Math.round(
      (ehMontanha
        ? Math.abs(altExtPortao - altIntPortao) <= 8
          ? altExtPortao * 0.72 + altIntPortao * 0.28
          : altExtPortao * 0.45 + altIntPortao * 0.55
        : altExtPortao) / ALTURA_LAJE,
    ),
  );
  if (ehMontanha) {
    const lajePisoPortao = Math.max(2, Math.round(altBaseCidade / ALTURA_LAJE) - 32);
    if (lajePortao < lajePisoPortao) lajePortao = lajePisoPortao;
  }
  const eixoSoleira: 'x' | 'z' = Math.abs(portaoInfo.outZ) >= Math.abs(portaoInfo.outX) ? 'x' : 'z';

  // Carimba a soleira plana cobrindo os dois lados do portão (portas + torres flanqueadoras no mesmo nível)
  for (let dz = -3; dz <= 3; dz++) {
    for (let dx = -3; dx <= 3; dx++) {
      const tx = pgx + dx;
      const tz = pgz + dz;
      if (tx < 0 || tx >= largura || tz < 0 || tz >= altura) continue;
      const ti = tz * largura + tx;
      if (!seco[ti]) continue;
      lajesOut[ti] = lajePortao;
      peso[ti] = 255;
      inSoleira[ti] = 1;
      fixoEstrada[ti] = 1;
    }
  }
  // Marca a passagem interna do portão como estrada principal (rampa externa é gerada no Passo D após o 2-Lipschitz)
  for (let d = -2; d <= 0; d++) {
    const cx = pgx + Math.round(portaoInfo.outX * d);
    const cz = pgz + Math.round(portaoInfo.outZ * d);
    adicionarFaixa3(cx, cz, eixoSoleira, true, false, lajePortao);
  }
  const pontoAcessoPortao = {
    mundoX: portaoInfo.mundoX + portaoInfo.outX * 8,
    mundoZ: portaoInfo.mundoZ + portaoInfo.outZ * 8,
  };

  // --- B. A* para o traçado interno das estradas ---
  const gScore = new Float32Array(total);
  const fScore = new Float32Array(total);
  const veioDe = new Int32Array(total);
  const visitado = new Uint32Array(total);
  let carimbo = 1;

  const tracarRota = (iniIdx: number, ehAlvo: (idx: number) => boolean, txHint: number, tzHint: number): number[] => {
    carimbo++;
    veioDe.fill(-1);
    const heapIdx: number[] = [];
    const heapF: number[] = [];

    const push = (idx: number, f: number): void => {
      heapIdx.push(idx);
      heapF.push(f);
      let k = heapIdx.length - 1;
      while (k > 0) {
        const pai = (k - 1) >> 1;
        if (heapF[pai] <= heapF[k]) break;
        const ti = heapIdx[pai];
        heapIdx[pai] = heapIdx[k];
        heapIdx[k] = ti;
        const tf = heapF[pai];
        heapF[pai] = heapF[k];
        heapF[k] = tf;
        k = pai;
      }
    };

    const pop = (): number => {
      const top = heapIdx[0];
      const ultIdx = heapIdx.pop()!;
      const ultF = heapF.pop()!;
      if (heapIdx.length > 0) {
        heapIdx[0] = ultIdx;
        heapF[0] = ultF;
        let k = 0;
        const n = heapIdx.length;
        while (true) {
          let m = k;
          const l = (k << 1) + 1;
          const r = l + 1;
          if (l < n && heapF[l] < heapF[m]) m = l;
          if (r < n && heapF[r] < heapF[m]) m = r;
          if (m === k) break;
          const ti = heapIdx[m];
          heapIdx[m] = heapIdx[k];
          heapIdx[k] = ti;
          const tf = heapF[m];
          heapF[m] = heapF[k];
          heapF[k] = tf;
          k = m;
        }
      }
      return top;
    };

    const ix0 = iniIdx % largura;
    const iz0 = Math.floor(iniIdx / largura);
    gScore[iniIdx] = 0;
    fScore[iniIdx] = (Math.abs(ix0 - txHint) + Math.abs(iz0 - tzHint)) * 0.4;
    visitado[iniIdx] = carimbo;
    push(iniIdx, fScore[iniIdx]);

    let fimIdx = -1;
    let expandidos = 0;
    const dirs = [-1, 1, -largura, largura];

    while (heapIdx.length > 0 && expandidos < total) {
      const cur = pop();
      if (ehAlvo(cur)) {
        fimIdx = cur;
        break;
      }
      expandidos++;
      const cx = cur % largura;
      const cz = Math.floor(cur / largura);
      const gc = gScore[cur];

      for (let d = 0; d < 4; d++) {
        const nx = cx + (d === 0 ? -1 : d === 1 ? 1 : 0);
        const nz = cz + (d === 2 ? -1 : d === 3 ? 1 : 0);
        if (nx < 0 || nx >= largura || nz < 0 || nz >= altura) continue;
        const ni = cur + dirs[d];
        if (!dentro[ni] && ni !== iniIdx) continue;

        let custo = 1.0;
        if (ocupadoPredio[ni] && !ehAlvo(ni)) {
          custo += 95;
        } else if (!seco[ni]) {
          custo += 14;
        }
        // Pequena preferência para manter 1 tile de folga das paredes das casas (comporta estrada 3×Y!)
        if (
          !ocupadoPredio[ni] &&
          (ocupadoPredio[ni - 1] || ocupadoPredio[ni + 1] || ocupadoPredio[ni - largura] || ocupadoPredio[ni + largura]) &&
          !ehAlvo(ni)
        ) {
          custo += 3.2;
        }
        if (mascaraEstrada[ni] === 2) {
          custo *= 0.42;
        } else if (mascaraEstrada[ni] === 1) {
          custo *= 0.55;
        }
        const dl = Math.abs(lajesOut[ni] - lajesOut[cur]);
        custo += dl * 3.5;

        const tentG = gc + custo;
        if (visitado[ni] !== carimbo || tentG < gScore[ni]) {
          visitado[ni] = carimbo;
          gScore[ni] = tentG;
          veioDe[ni] = cur;
          const h = (Math.abs(nx - txHint) + Math.abs(nz - tzHint)) * 0.4;
          fScore[ni] = tentG + h;
          push(ni, fScore[ni]);
        }
      }
    }

    const caminho: number[] = [];
    if (fimIdx >= 0) {
      let p = fimIdx;
      while (p >= 0 && p !== iniIdx) {
        caminho.push(p);
        p = veioDe[p];
      }
      caminho.push(iniIdx);
      caminho.reverse();
    }
    return caminho;
  };

  const pintarCaminho3x = (caminho: number[], principal: boolean): void => {
    let emAgua = false;
    let iniAgua = 0;

    for (let k = 0; k < caminho.length; k++) {
      const idx = caminho[k];
      const cx = idx % largura;
      const cz = Math.floor(idx / largura);
      const aguado = !seco[idx];

      if (aguado && !emAgua) {
        emAgua = true;
        iniAgua = Math.max(0, k - 1);
      } else if (!aguado && emAgua) {
        emAgua = false;
        const aIdx = caminho[iniAgua];
        const bIdx = caminho[Math.min(caminho.length - 1, k)];
        aoCruzarRio(
          origemX + (aIdx % largura) + 0.5,
          origemZ + Math.floor(aIdx / largura) + 0.5,
          origemX + (bIdx % largura) + 0.5,
          origemZ + Math.floor(bIdx / largura) + 0.5,
          3.4,
        );
      }

      if (!seco[idx] || !dentro[idx]) continue;

      // Determina o eixo de movimento cardinal neste passo para criar a faixa horizontal 3×1 perpendicular!
      const refIdx = k + 1 < caminho.length ? caminho[k + 1] : k > 0 ? caminho[k - 1] : idx;
      const rx = refIdx % largura;
      const rz = Math.floor(refIdx / largura);
      const dx = rx - cx;
      const dz = rz - cz;
      const eixoTransversal: 'x' | 'z' = Math.abs(dx) >= Math.abs(dz) ? 'z' : 'x';

      adicionarFaixa3(cx, cz, eixoTransversal, principal, false);
    }
  };

  const nosRede = nos.map((n) => ({
    ...n,
    idx: ajustarParaLivre(n.gx, n.gz),
  }));
  const portaoIdx = ajustarParaLivre(pontoPortao.gx, pontoPortao.gz);
  const casteloIdx = pontoCastelo ? ajustarParaLivre(pontoCastelo.gx, pontoCastelo.gz) : -1;

  // Marca o portão como ponto inicial conectado
  adicionarFaixa3(portaoIdx % largura, Math.floor(portaoIdx / largura), eixoSoleira, true, false, lajePortao);

  // 1. Estrada Principal Real (3×Y): Portão → Praça → platôs intermediários → Grande Platô do Castelo
  const nosPrincipais = nosRede
    .filter((n) => n.ehPrincipal)
    .sort((a, b) => a.prioridade - b.prioridade);

  const conectados = new Set<string>();
  let curIdx = portaoIdx;
  for (let i = 0; i < nosPrincipais.length; i++) {
    const alvo = nosPrincipais[i];
    const tx = alvo.idx % largura;
    const tz = Math.floor(alvo.idx / largura);
    const cam = tracarRota(curIdx, (idx) => idx === alvo.idx, tx, tz);
    if (cam.length > 0) {
      pintarCaminho3x(cam, true);
      curIdx = alvo.idx;
      conectados.add(alvo.id);
    }
  }
  if (casteloIdx >= 0) {
    const tx = casteloIdx % largura;
    const tz = Math.floor(casteloIdx / largura);
    const cam = tracarRota(curIdx, (idx) => idx === casteloIdx, tx, tz);
    if (cam.length > 0) {
      pintarCaminho3x(cam, true);
    }
  }

  // 2. Estradas Secundárias (3×Y via Prim MST): conecta TODOS os platôs e casas restantes
  const pendentes = nosRede.filter((n) => !conectados.has(n.id));
  while (pendentes.length > 0) {
    let melhorPi = 0;
    let melhorDist = Infinity;
    let melhorTx = portaoIdx % largura;
    let melhorTz = Math.floor(portaoIdx / largura);

    for (let pi = 0; pi < pendentes.length; pi++) {
      const no = pendentes[pi];
      const nx = no.idx % largura;
      const nz = Math.floor(no.idx / largura);
      let dMin = Infinity;
      let tx = portaoIdx % largura;
      let tz = Math.floor(portaoIdx / largura);
      for (let z = 0; z < altura; z += 2) {
        const row = z * largura;
        for (let x = 0; x < largura; x += 2) {
          if (mascaraEstrada[row + x] === 0 || mascaraExterna[row + x] === 1) continue;
          const d = (x - nx) * (x - nx) + (z - nz) * (z - nz);
          if (d < dMin) {
            dMin = d;
            tx = x;
            tz = z;
          }
        }
      }
      if (dMin < melhorDist) {
        melhorDist = dMin;
        melhorPi = pi;
        melhorTx = tx;
        melhorTz = tz;
      }
    }

    const alvo = pendentes.splice(melhorPi, 1)[0];
    if (mascaraEstrada[alvo.idx] > 0) {
      conectados.add(alvo.id);
      continue;
    }
    const cam = tracarRota(
      alvo.idx,
      (idx) => mascaraEstrada[idx] > 0 && mascaraExterna[idx] === 0,
      melhorTx,
      melhorTz,
    );
    if (cam.length > 0) {
      pintarCaminho3x(cam, false);
    }
    conectados.add(alvo.id);
  }

  // --- C. Union-Find + envelope 2-Lipschitz APENAS no interior + soleira ---
  //     (desacoplado da rampa externa para não puxar o alto da montanha para dentro de uma panela!)
  //     1) TODO platô (10×10 das casas/loja, 12×12 da praça, extras e 18×18 do castelo) é 100% PLANO (Δ = 0)
  //     2) TODO corte horizontal 3×1 da estrada (+ acostamentos ±2 livres) tem EXATAMENTE a mesma altura (Δ_horizontal = 0)
  //     3) TODO par de tiles secos vizinhos com peso 255 tem Δ <= 2 lajes!
  const mascaraPlato = new Uint8Array(total);
  for (let ri = 0; ri < grade.platosRects.length; ri++) {
    const r = grade.platosRects[ri];
    for (let cz = r.z0; cz <= r.z1; cz++) {
      const row = cz * largura;
      for (let cx = r.x0; cx <= r.x1; cx++) {
        const ti = row + cx;
        if (!dentro[ti] || !seco[ti]) continue;
        mascaraPlato[ti] = 1;
        peso[ti] = 255;
      }
    }
  }

  for (let fi = 0; fi < faixasRaw.length; fi++) {
    const f = faixasRaw[fi];
    for (let k = 0; k < f.indices.length; k++) {
      const idx = f.indices[k];
      peso[idx] = 255;
      fixoEstrada[idx] = 1;
    }
  }

  const noGrafoInterior = (i: number): boolean =>
    (dentro[i] === 1 || inSoleira[i] === 1) && seco[i] === 1 && peso[i] >= 255;

  const pai = new Int32Array(total);
  for (let i = 0; i < total; i++) pai[i] = i;
  const find = (x: number): number => {
    while (pai[x] !== x) {
      pai[x] = pai[pai[x]];
      x = pai[x];
    }
    return x;
  };
  const unir = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) pai[rb] = ra;
  };

  // 1) Une cada platô retangular em UM ÚNICO componente rígido (garante platô 100% liso)
  const ancoraPlato: number[] = [];
  for (let ri = 0; ri < grade.platosRects.length; ri++) {
    const r = grade.platosRects[ri];
    let ancora = -1;
    for (let cz = r.z0; cz <= r.z1; cz++) {
      const row = cz * largura;
      for (let cx = r.x0; cx <= r.x1; cx++) {
        const ti = row + cx;
        if (!dentro[ti] || !seco[ti]) continue;
        if (ancora < 0) ancora = ti;
        else unir(ancora, ti);
      }
    }
    ancoraPlato.push(ancora);
  }

  // 2) Une os 3 tiles horizontais de cada faixa de estrada (+ acostamento ±2 exclusivo e livre)
  const donoOmbro = new Int32Array(total);
  donoOmbro.fill(-1);
  for (let fi = 0; fi < faixasRaw.length; fi++) {
    const f = faixasRaw[fi];
    const baseIdx = f.indices[0];
    for (let k = 1; k < f.indices.length; k++) {
      unir(baseIdx, f.indices[k]);
    }
    for (let k = 0; k < f.ombros.length; k++) {
      const oi = f.ombros[k];
      if (!dentro[oi]) continue;
      if (mascaraPlato[oi] === 1 || mascaraEstrada[oi] > 0 || donoOmbro[oi] >= 0) continue;
      donoOmbro[oi] = fi;
      peso[oi] = 255;
      unir(baseIdx, oi);
    }
  }

  // 3) Une a soleira plana do portão
  const soleiraCentroIdx = pgz * largura + pgx;
  for (let dz = -3; dz <= 3; dz++) {
    for (let dx = -3; dx <= 3; dx++) {
      const tx = pgx + dx;
      const tz = pgz + dz;
      if (tx < 0 || tx >= largura || tz < 0 || tz >= altura) continue;
      const ti = tz * largura + tx;
      if (inSoleira[ti] && seco[ti]) {
        unir(soleiraCentroIdx, ti);
      }
    }
  }

  // Média inicial de altura por componente
  const somaComp = new Float64Array(total);
  const cntComp = new Int32Array(total);
  for (let i = 0; i < total; i++) {
    if (!noGrafoInterior(i)) continue;
    const r = find(i);
    somaComp[r] += lajesOut[i];
    cntComp[r]++;
  }
  const lajeComp = new Int32Array(total);
  const adj: number[][] = new Array(total);
  for (let i = 0; i < total; i++) {
    if (cntComp[i] > 0) {
      lajeComp[i] = Math.max(1, Math.round(somaComp[i] / cntComp[i]));
      adj[i] = [];
    }
  }
  // Preserva a cota alvo planejada de cada platô (com o castelo ligeiramente mais alto)
  for (let ri = 0; ri < grade.platosRects.length; ri++) {
    const ancora = ancoraPlato[ri];
    if (ancora < 0) continue;
    const rComp = find(ancora);
    if (cntComp[rComp] > 0) {
      lajeComp[rComp] = Math.max(1, grade.platosRects[ri].laje);
    }
  }
  const rootSoleira = find(soleiraCentroIdx);
  if (cntComp[rootSoleira] > 0) {
    lajeComp[rootSoleira] = Math.max(1, lajePortao);
  }

  // Grafo deduplicado de adjacência entre componentes distintos no interior
  const arestaVista = new Set<number>();
  const registrarAresta = (a: number, b: number): void => {
    const u = a < b ? a : b;
    const v = a < b ? b : a;
    const chave = u * total + v;
    if (arestaVista.has(chave)) return;
    arestaVista.add(chave);
    adj[u].push(v);
    adj[v].push(u);
  };
  for (let cz = 0; cz < altura; cz++) {
    const row = cz * largura;
    for (let cx = 0; cx < largura; cx++) {
      const i = row + cx;
      if (!noGrafoInterior(i)) continue;
      const ri = find(i);
      if (cx + 1 < largura && noGrafoInterior(i + 1)) {
        const rj = find(i + 1);
        if (ri !== rj) registrarAresta(ri, rj);
      }
      if (cz + 1 < altura && noGrafoInterior(i + largura)) {
        const rj = find(i + largura);
        if (ri !== rj) registrarAresta(ri, rj);
      }
    }
  }

  // Envelopes 2-Lipschitz duplos (inferior e superior):
  // - lajeDown propaga para baixo (cap[v] = min(cap[v], cap[u] + 2))
  // - lajeUp propaga para cima (floor[v] = max(floor[v], floor[u] - 2))
  // Em montanhas usamos lajeUp (nunca cava os cumes para dentro de uma panela!);
  // em cidades planas/vale usamos a média exata (50% Down + 50% Up), que também preserva Δ <= 2.
  const lajeDown = new Int32Array(lajeComp);
  const lajeUp = new Int32Array(lajeComp);
  const naFila = new Uint8Array(total);
  const filaComp: number[] = [];
  let headFila = 0;
  for (let i = 0; i < total; i++) {
    if (cntComp[i] > 0) {
      naFila[i] = 1;
      filaComp.push(i);
    }
  }
  while (headFila < filaComp.length) {
    const u = filaComp[headFila++];
    naFila[u] = 0;
    const tetoViz = lajeDown[u] + MAX_DIF_LAJES_INTERIOR;
    const viz = adj[u];
    for (let k = 0; k < viz.length; k++) {
      const v = viz[k];
      if (lajeDown[v] > tetoViz) {
        lajeDown[v] = tetoViz;
        if (!naFila[v]) {
          naFila[v] = 1;
          filaComp.push(v);
        }
      }
    }
  }

  naFila.fill(0);
  filaComp.length = 0;
  headFila = 0;
  for (let i = 0; i < total; i++) {
    if (cntComp[i] > 0) {
      naFila[i] = 1;
      filaComp.push(i);
    }
  }
  while (headFila < filaComp.length) {
    const u = filaComp[headFila++];
    naFila[u] = 0;
    const pisoViz = Math.max(1, lajeUp[u] - MAX_DIF_LAJES_INTERIOR);
    const viz = adj[u];
    for (let k = 0; k < viz.length; k++) {
      const v = viz[k];
      if (lajeUp[v] < pisoViz) {
        lajeUp[v] = pisoViz;
        if (!naFila[v]) {
          naFila[v] = 1;
          filaComp.push(v);
        }
      }
    }
  }

  // Em montanha, ancora a soleira em lajePortao via passe descendente 2-Lipschitz a partir do portão:
  // preserva |Δ| <= 2 em todo o grafo e impede que o cume puxe a soleira acima do solo externo da entrada.
  if (ehMontanha) {
    const rSoleira = find(soleiraCentroIdx);
    if (lajeUp[rSoleira] > lajePortao) {
      lajeUp[rSoleira] = lajePortao;
      naFila.fill(0);
      filaComp.length = 0;
      headFila = 0;
      naFila[rSoleira] = 1;
      filaComp.push(rSoleira);
      while (headFila < filaComp.length) {
        const u = filaComp[headFila++];
        naFila[u] = 0;
        const tetoViz = lajeUp[u] + MAX_DIF_LAJES_INTERIOR;
        const viz = adj[u];
        for (let k = 0; k < viz.length; k++) {
          const v = viz[k];
          if (lajeUp[v] > tetoViz) {
            lajeUp[v] = tetoViz;
            if (!naFila[v]) {
              naFila[v] = 1;
              filaComp.push(v);
            }
          }
        }
      }
    }
  }

  // Aplica a cota final do componente em TODOS os tiles interiores + soleira
  for (let i = 0; i < total; i++) {
    if (!noGrafoInterior(i)) continue;
    const r = find(i);
    const finalLaje = ehMontanha
      ? lajeUp[r]
      : Math.round((lajeDown[r] + lajeUp[r]) * 0.5);
    lajesOut[i] = Math.max(1, finalLaje);
  }
  const lajePortaoFinal = lajesOut[soleiraCentroIdx] || lajePortao;

  // --- D. Rampa externa 3×Y seguindo a normal REAL do portão (eixo principal único + eixo transversal fixo) ---
  // Traçada DEPOIS de travar lajePortaoFinal para garantir descida/subida contínua, desbloqueada e |Δ| <= 2.
  {
    const dirX = portaoInfo.outX;
    const dirZ = portaoInfo.outZ;
    const moverEmX = Math.abs(dirX) >= Math.abs(dirZ);
    const eixoTransversal: 'x' | 'z' = moverEmX ? 'z' : 'x';
    const passoPrim = (moverEmX ? dirX : dirZ) >= 0 ? 1 : -1;
    const inclinacaoSec = moverEmX
      ? dirZ / Math.max(1e-6, Math.abs(dirX))
      : dirX / Math.max(1e-6, Math.abs(dirZ));

    let lajeAtualRampa = lajePortaoFinal;
    let fimRampaX = pgx;
    let fimRampaZ = pgz;
    let passosFora = 0;

    const checarVizinhosFixos = (
      cx: number,
      cz: number,
      limites: { min: number; max: number },
    ): void => {
      const dirs: Array<[number, number]> = [
        [cx - 1, cz],
        [cx + 1, cz],
        [cx, cz - 1],
        [cx, cz + 1],
      ];
      for (let k = 0; k < 4; k++) {
        const vx = dirs[k][0];
        const vz = dirs[k][1];
        if (vx < 0 || vx >= largura || vz < 0 || vz >= altura) continue;
        const vi = vz * largura + vx;
        if (!seco[vi] || peso[vi] < 255) continue;
        const lo = Math.max(1, lajesOut[vi] - MAX_DIF_LAJES_INTERIOR);
        const hi = lajesOut[vi] + MAX_DIF_LAJES_INTERIOR;
        if (lo > limites.min) limites.min = lo;
        if (hi < limites.max) limites.max = hi;
      }
    };

    const vizinhoFixoCompativel = (cx: number, cz: number, lajeCand: number): boolean => {
      const dirs: Array<[number, number]> = [
        [cx - 1, cz],
        [cx + 1, cz],
        [cx, cz - 1],
        [cx, cz + 1],
      ];
      for (let k = 0; k < 4; k++) {
        const vx = dirs[k][0];
        const vz = dirs[k][1];
        if (vx < 0 || vx >= largura || vz < 0 || vz >= altura) continue;
        const vi = vz * largura + vx;
        if (!seco[vi] || peso[vi] < 255) continue;
        if (Math.abs(lajeCand - lajesOut[vi]) > MAX_DIF_LAJES_INTERIOR) return false;
      }
      return true;
    };

    for (let s = 1; s <= 56; s++) {
      const nx = moverEmX ? pgx + passoPrim * s : Math.round(pgx + inclinacaoSec * s);
      const nz = moverEmX ? Math.round(pgz + inclinacaoSec * s) : pgz + passoPrim * s;
      if (nx < 2 || nx >= largura - 2 || nz < 2 || nz >= altura - 2) break;
      const ni = nz * largura + nx;
      if (!seco[ni]) break;

      if (dentro[ni] || inSoleira[ni]) {
        // Ainda atravessando a soleira / borda interna do portão
        if (mascaraEstrada[ni] < 2) mascaraEstrada[ni] = 2;
        if (lajesOut[ni] > 0) lajeAtualRampa = lajesOut[ni];
        fimRampaX = nx;
        fimRampaZ = nz;
        continue;
      }

      passosFora++;
      const hNat = Math.max(0.5, amostrarAlturaNatural(origemX + nx + 0.5, origemZ + nz + 0.5));
      const lajeNat = Math.max(1, Math.round(hNat / ALTURA_LAJE));
      const dif = lajeNat - lajeAtualRampa;
      const delta = Math.max(-MAX_DIF_LAJES_INTERIOR, Math.min(MAX_DIF_LAJES_INTERIOR, dif));
      let alvo = Math.max(1, lajeAtualRampa + delta);

      const limCentro = { min: 1, max: 100000 };
      const limTodos = { min: 1, max: 100000 };
      if (!fixoEstrada[ni]) {
        checarVizinhosFixos(nx, nz, limCentro);
        checarVizinhosFixos(nx, nz, limTodos);
      }
      for (const off of [-1, 1]) {
        const tx = eixoTransversal === 'x' ? nx + off : nx;
        const tz = eixoTransversal === 'z' ? nz + off : nz;
        if (tx < 0 || tx >= largura || tz < 0 || tz >= altura) continue;
        const ti = tz * largura + tx;
        if (!seco[ti] || dentro[ti] || inSoleira[ti] || fixoEstrada[ti]) continue;
        checarVizinhosFixos(tx, tz, limTodos);
      }

      if (limTodos.min <= limTodos.max) {
        alvo = Math.max(limTodos.min, Math.min(limTodos.max, alvo));
      } else if (limCentro.min <= limCentro.max) {
        alvo = Math.max(limCentro.min, Math.min(limCentro.max, alvo));
      }
      lajeAtualRampa = Math.max(1, alvo);

      // Carimba centro primeiro (garante f.indices[0] == ni) e laterais compatíveis no mesmo nível
      const indicesRampa: number[] = [];
      for (const off of [0, -1, 1]) {
        const tx = eixoTransversal === 'x' ? nx + off : nx;
        const tz = eixoTransversal === 'z' ? nz + off : nz;
        if (tx < 0 || tx >= largura || tz < 0 || tz >= altura) continue;
        const ti = tz * largura + tx;
        if (!seco[ti] || dentro[ti]) continue;
        if (inSoleira[ti] && off !== 0) continue;
        if (!fixoEstrada[ti]) {
          if (off !== 0 && !vizinhoFixoCompativel(tx, tz, lajeAtualRampa)) continue;
          lajesOut[ti] = lajeAtualRampa;
          peso[ti] = 255;
          fixoEstrada[ti] = 1;
        }
        if (mascaraEstrada[ti] < 2) mascaraEstrada[ti] = 2;
        mascaraExterna[ti] = 1;
        if (lajesOut[ti] === lajeAtualRampa) {
          indicesRampa.push(ti);
        }
      }
      if (indicesRampa.length > 0) {
        faixasRaw.push({
          indices: indicesRampa,
          ombros: [],
          eixoTransversal,
          principal: true,
          externa: true,
          laje: lajeAtualRampa,
        });
      }

      // Saia lateral suave (5 tiles de cada lado) para não criar paredão ao lado da rampa de entrada
      for (const side of [-1, 1]) {
        let lajeFlanco = lajeAtualRampa;
        for (let d = 2; d <= 6; d++) {
          const fx = eixoTransversal === 'x' ? nx + side * d : nx;
          const fz = eixoTransversal === 'z' ? nz + side * d : nz;
          if (fx < 0 || fx >= largura || fz < 0 || fz >= altura) break;
          const fi = fz * largura + fx;
          if (dentro[fi] || inSoleira[fi] || !seco[fi] || fixoEstrada[fi]) break;
          const fNat = Math.max(
            1,
            Math.round(Math.max(0.5, amostrarAlturaNatural(origemX + fx + 0.5, origemZ + fz + 0.5)) / ALTURA_LAJE),
          );
          const t = (d - 1) / 6;
          const alvoFlanco = Math.round(lajeFlanco * (1 - t * 0.55) + fNat * (t * 0.55));
          lajeFlanco = Math.max(1, lajeFlanco + Math.max(-2, Math.min(2, alvoFlanco - lajeFlanco)));
          lajesOut[fi] = lajeFlanco;
          peso[fi] = Math.max(peso[fi], Math.round((1 - t * 0.78) * 245));
        }
      }

      fimRampaX = nx;
      fimRampaZ = nz;
      if (passosFora >= 5 && Math.abs(lajeNat - lajeAtualRampa) <= 1) {
        break;
      }
      if (passosFora >= 38) break;
    }

    pontoAcessoPortao.mundoX = origemX + fimRampaX + 0.5;
    pontoAcessoPortao.mundoZ = origemZ + fimRampaZ + 0.5;
  }

  // --- E. Suavização final da saia externa (após interior, platôs, soleira e rampa finalizados) ---
  {
    const lajesSaia = new Int32Array(total);
    for (let i = 0; i < total; i++) lajesSaia[i] = lajesOut[i];
    for (let it = 0; it < 18; it++) {
      for (let cz = 1; cz < altura - 1; cz++) {
        const row = cz * largura;
        for (let cx = 1; cx < largura - 1; cx++) {
          const i = row + cx;
          if (dentro[i] || inSoleira[i] || fixoEstrada[i] || peso[i] === 0 || !seco[i]) continue;
          const viz = [i - 1, i + 1, i - largura, i + largura];
          for (let k = 0; k < 4; k++) {
            const vi = viz[k];
            if (!seco[vi] || peso[vi] === 0) continue;
            const dif = lajesSaia[vi] - lajesSaia[i];
            if (Math.abs(dif) > 3) {
              const passo = dif > 0 ? dif - 3 : dif + 3;
              lajesSaia[i] = Math.max(1, lajesSaia[i] + Math.round(passo * 0.65));
            }
          }
        }
      }
    }
    for (let i = 0; i < total; i++) {
      if (!dentro[i] && !inSoleira[i] && !fixoEstrada[i] && peso[i] > 0 && seco[i]) {
        lajesOut[i] = Math.max(1, lajesSaia[i]);
      }
    }
  }

  const faixasEstrada: FaixaEstrada3xInfo[] = faixasRaw.map((f) => {
    const lajeFinal = lajesOut[f.indices[0]];
    const tiles: Array<{ gx: number; gz: number; laje: number }> = [];
    for (let k = 0; k < f.indices.length; k++) {
      const idx = f.indices[k];
      tiles.push({
        gx: origemX + (idx % largura) + 0.5,
        gz: origemZ + Math.floor(idx / largura) + 0.5,
        laje: lajeFinal,
      });
    }
    return {
      tiles,
      principal: f.principal,
      externa: f.externa,
    };
  });

  // 3. Converte a máscara final em tiles de estrada com degrau vertical sem frestas
  const estradas: TileEstradaCidade[] = [];
  for (let cz = 0; cz < altura; cz++) {
    const row = cz * largura;
    for (let cx = 0; cx < largura; cx++) {
      const i = row + cx;
      const m = mascaraEstrada[i];
      if (m === 0 || !seco[i]) continue;
      if (!dentro[i] && mascaraExterna[i] === 0) continue;
      const yBase = lajesOut[i] * ALTURA_LAJE;
      let yMinViz = yBase;
      if (cx > 0 && seco[i - 1]) yMinViz = Math.min(yMinViz, lajesOut[i - 1] * ALTURA_LAJE);
      if (cx + 1 < largura && seco[i + 1]) yMinViz = Math.min(yMinViz, lajesOut[i + 1] * ALTURA_LAJE);
      if (cz > 0 && seco[i - largura]) yMinViz = Math.min(yMinViz, lajesOut[i - largura] * ALTURA_LAJE);
      if (cz + 1 < altura && seco[i + largura]) yMinViz = Math.min(yMinViz, lajesOut[i + largura] * ALTURA_LAJE);
      estradas.push({
        gx: origemX + cx + 0.5,
        gz: origemZ + cz + 0.5,
        yBase,
        principal: m === 2,
        yMinViz,
      });
    }
  }

  return { estradas, faixasEstrada, mascaraEstrada, pontoAcessoPortao, lajePortao: lajePortaoFinal };
}

/** Calcula um ponto seguro fora do portão principal (sobre a rampa acessível) olhando direto para a entrada. */
export function obterPontoForaPortao(
  plano: PlanoCidadeMurada,
  centroCidadeX: number,
  centroCidadeZ: number,
  distancia = 22,
): { mundoX: number; mundoZ: number; yawParaCidade: number } {
  let mundoX: number;
  let mundoZ: number;
  if (plano.pontoAcessoPortao) {
    mundoX = plano.pontoAcessoPortao.mundoX;
    mundoZ = plano.pontoAcessoPortao.mundoZ;
  } else {
    const vx = plano.portao.mundoX - centroCidadeX;
    const vz = plano.portao.mundoZ - centroCidadeZ;
    const len = Math.hypot(vx, vz) || 1;
    mundoX = plano.portao.mundoX + (vx / len) * distancia;
    mundoZ = plano.portao.mundoZ + (vz / len) * distancia;
  }
  // Yaw em cameraPrimeiraPessoa: frente é (-sin(yaw), -cos(yaw))
  const yawParaCidade = Math.atan2(-(plano.portao.mundoX - mundoX), -(plano.portao.mundoZ - mundoZ));
  return { mundoX, mundoZ, yawParaCidade };
}

export interface RotaNpcCidade {
  inicio: { x: number; z: number };
  pontos: Array<{ x: number; z: number }>;
}

export interface RotasNpcsCidade {
  pontosGerais: Array<{ x: number; z: number }>;
  guardas: RotaNpcCidade[];
  aldeoes: RotaNpcCidade[];
}

function diferencaAngular(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

/**
 * Gera rotas e pontos iniciais distribuídos por toda a cidade (bairros, frentes de casas,
 * pátios extras, vias externas e anel interno da muralha) para impedir aglomeração no centro.
 */
export function gerarRotasNpcsCidadeMurada(
  info: InfoCidadeMapa,
  plano: PlanoCidadeMurada,
  ehSecoValido: (mx: number, mz: number) => boolean,
  qtdGuardas = 6,
  qtdAldeoes = 10,
): RotasNpcsCidade {
  const pontoCaminhavel = (mx: number, mz: number): boolean => {
    if (!pontoNoPoligono(mx, mz, plano.verticesMundo)) return false;
    if (!ehSecoValido(mx, mz)) return false;
    for (let i = 0; i < plano.casas.length; i++) {
      const c = plano.casas[i];
      if (Math.hypot(mx - c.mundoX, mz - c.mundoZ) < 4.0) return false;
    }
    if (plano.loja && Math.hypot(mx - plano.loja.mundoX, mz - plano.loja.mundoZ) < 4.4) {
      return false;
    }
    if (plano.casarao && Math.hypot(mx - plano.casarao.mundoX, mz - plano.casarao.mundoZ) < 7.6) {
      return false;
    }
    return true;
  };

  interface Cand {
    x: number;
    z: number;
    distCentro: number;
    ang: number;
  }
  const candidatos: Cand[] = [];
  const tentarAdicionar = (mx: number, mz: number, minDist = 3.6): void => {
    if (!pontoCaminhavel(mx, mz)) return;
    for (let i = 0; i < candidatos.length; i++) {
      if (Math.hypot(mx - candidatos[i].x, mz - candidatos[i].z) < minDist) return;
    }
    const dx = mx - info.mundoX;
    const dz = mz - info.mundoZ;
    candidatos.push({
      x: mx,
      z: mz,
      distCentro: Math.hypot(dx, dz),
      ang: Math.atan2(dz, dx),
    });
  };

  // 1. Frentes e laterais das casas (espalhadas pelos quarteirões da cidade)
  for (let i = 0; i < plano.casas.length; i++) {
    const c = plano.casas[i];
    const fx = Math.sin(c.yaw);
    const fz = Math.cos(c.yaw);
    tentarAdicionar(c.mundoX + fx * 5.3, c.mundoZ + fz * 5.3, 4.0);
    tentarAdicionar(c.mundoX - fz * 5.3, c.mundoZ + fx * 5.3, 4.8);
  }

  // 2. Platôs extras / mirantes pelos bairros
  for (let i = 0; i < plano.platos.length; i++) {
    const pl = plano.platos[i];
    if (pl.tipo !== 'extra') continue;
    tentarAdicionar(pl.mundoX, pl.mundoZ, 4.2);
    tentarAdicionar(pl.mundoX + 2.4, pl.mundoZ - 2.4, 4.2);
  }

  // 3. Estradas internas ordenadas de fora para dentro (evita excesso de pontos no miolo central)
  const estradasOrdenadas = plano.estradas
    .map((t) => ({
      x: t.gx,
      z: t.gz,
      d: Math.hypot(t.gx - info.mundoX, t.gz - info.mundoZ),
    }))
    .sort((a, b) => b.d - a.d);
  for (let i = 0; i < estradasOrdenadas.length; i++) {
    tentarAdicionar(estradasOrdenadas[i].x, estradasOrdenadas[i].z, 5.6);
  }

  // 4. Anel interno ao longo das muralhas (12 direções) para patrulhas e passeios periféricos
  const nVerts = info.radiosPoligono.length;
  for (let k = 0; k < 12; k++) {
    const angLocal = (k / 12) * Math.PI * 2;
    const fIdx = (angLocal / (Math.PI * 2)) * nVerts;
    const i0 = Math.floor(fIdx) % nVerts;
    const i1 = (i0 + 1) % nVerts;
    const frac = fIdx - Math.floor(fIdx);
    const rVert = info.radiosPoligono[i0] * (1 - frac) + info.radiosPoligono[i1] * frac;
    const cosR = Math.cos(info.rotacaoRad);
    const sinR = Math.sin(info.rotacaoRad);
    for (const escalaR of [0.76, 0.56]) {
      const lx = Math.cos(angLocal) * rVert * escalaR;
      const lz = Math.sin(angLocal) * rVert * escalaR;
      const wx = info.mundoX + lx * cosR - lz * sinR;
      const wz = info.mundoZ + lx * sinR + lz * cosR;
      tentarAdicionar(wx, wz, 5.6);
    }
  }

  // 5. Frente do casarão, loja e borda da praça (sem pesar o centro)
  if (plano.casarao) {
    tentarAdicionar(
      plano.casarao.mundoX + Math.sin(plano.casarao.yaw) * 9.2,
      plano.casarao.mundoZ + Math.cos(plano.casarao.yaw) * 9.2,
      4.5,
    );
  }
  if (plano.loja) {
    tentarAdicionar(
      plano.loja.mundoX + Math.sin(plano.loja.yaw) * 6.4,
      plano.loja.mundoZ + Math.cos(plano.loja.yaw) * 6.4,
      4.5,
    );
  }
  if (plano.praca) {
    tentarAdicionar(plano.praca.mundoX + 4.0, plano.praca.mundoZ - 3.5, 4.5);
  }

  if (candidatos.length === 0) {
    candidatos.push({ x: info.mundoX, z: info.mundoZ, distCentro: 0, ang: 0 });
  }

  const pontosGerais = candidatos.map((c) => ({ x: c.x, z: c.z }));

  // --- Rotas dos guardas patrulheiros (divididos em setores angulares por toda a cidade) ---
  const raioAnelGuarda = Math.min(18, info.raioMedio * 0.36);
  const usadosGuarda = new Set<number>();
  const guardas: RotaNpcCidade[] = [];
  for (let s = 0; s < qtdGuardas; s++) {
    const angAlvo = info.rotacaoRad + (s / Math.max(1, qtdGuardas)) * Math.PI * 2;
    const ranqueados = candidatos
      .map((c, idx) => {
        const dAng = diferencaAngular(c.ang, angAlvo);
        const penalCentro = c.distCentro < raioAnelGuarda ? 2.4 : 0;
        const penalUsado = usadosGuarda.has(idx) ? 0.55 : 0;
        return { idx, c, score: dAng + penalCentro + penalUsado - Math.min(1.0, c.distCentro / info.raioMedio) * 0.35 };
      })
      .sort((a, b) => a.score - b.score);

    const selecao = ranqueados.slice(0, Math.min(5, ranqueados.length));
    for (let k = 0; k < selecao.length; k++) usadosGuarda.add(selecao[k].idx);
    selecao.sort((a, b) => a.c.ang - b.c.ang);
    const pontos = selecao.map((item) => ({ x: item.c.x, z: item.c.z }));
    guardas.push({
      inicio: pontos[s % pontos.length],
      pontos,
    });
  }

  // --- Rotas dos aldeões (âncoras espaçadas por amostragem de ponto mais distante) ---
  const raioBairroExterno = info.raioMedio * 0.32;
  const ancorasIdx: number[] = [];
  const aldeoes: RotaNpcCidade[] = [];
  for (let i = 0; i < qtdAldeoes; i++) {
    const preferirForaCentro = i < Math.max(1, qtdAldeoes - 2);
    let melhorIdx = 0;
    let melhorScore = -Infinity;
    for (let ci = 0; ci < candidatos.length; ci++) {
      const c = candidatos[ci];
      let minDist = Infinity;
      for (let a = 0; a < ancorasIdx.length; a++) {
        const ac = candidatos[ancorasIdx[a]];
        const d = Math.hypot(c.x - ac.x, c.z - ac.z);
        if (d < minDist) minDist = d;
      }
      if (!Number.isFinite(minDist)) {
        // Primeira âncora começa bem longe do centro (na metade externa da cidade)
        minDist = c.distCentro;
      }
      let bonus = 0;
      if (preferirForaCentro) {
        bonus = c.distCentro >= raioBairroExterno ? 10 : -14;
      }
      const score = minDist + bonus;
      if (score > melhorScore) {
        melhorScore = score;
        melhorIdx = ci;
      }
    }
    ancorasIdx.push(melhorIdx);
    const ancora = candidatos[melhorIdx];

    // Cada aldeão passeia apenas pelos 4–5 pontos mais próximos de sua própria vizinhança
    const vizinhos = candidatos
      .map((c) => ({
        x: c.x,
        z: c.z,
        d: Math.hypot(c.x - ancora.x, c.z - ancora.z),
      }))
      .sort((a, b) => a.d - b.d);

    const raioLocal = Math.max(20, info.raioMedio * 0.45);
    let pontosLocais = vizinhos.filter((v) => v.d <= raioLocal).slice(0, 5);
    if (pontosLocais.length < 3) {
      pontosLocais = vizinhos.slice(0, Math.min(4, vizinhos.length));
    }
    aldeoes.push({
      inicio: { x: ancora.x, z: ancora.z },
      pontos: pontosLocais.map((v) => ({ x: v.x, z: v.z })),
    });
  }

  return { pontosGerais, guardas, aldeoes };
}

/**
 * Planeja todas as estruturas de uma cidade murada adaptada ao terreno real.
 * Função pura (sem WebGL) — permite testar com terrenos inclinados e rios em testes unitários.
 */
export function planejarEstruturasCidadeMurada(
  info: InfoCidadeMapa,
  amostrarAltura: (mx: number, mz: number) => number,
  amostrarAgua: (mx: number, mz: number) => boolean,
): PlanoCidadeMurada {
  const rnd = criarPrng(info.semear ^ 0x71e5b9);
  const cosR = Math.cos(info.rotacaoRad);
  const sinR = Math.sin(info.rotacaoRad);

  const localParaMundo = (lx: number, lz: number): [number, number] => [
    info.mundoX + lx * cosR - lz * sinR,
    info.mundoZ + lx * sinR + lz * cosR,
  ];

  // 1. Vértices orgânicos exclusivos da muralha desta cidade
  const nVerts = info.radiosPoligono.length;
  const verticesMundo: Vertice2D[] = [];
  for (let i = 0; i < nVerts; i++) {
    const ang = (i / nVerts) * Math.PI * 2;
    const r = info.radiosPoligono[i];
    const [wx, wz] = localParaMundo(Math.cos(ang) * r, Math.sin(ang) * r);
    verticesMundo.push({ x: wx, z: wz });
  }

  // Amostra o terreno natural seco dentro do polígono para conhecer a cota base real da montanha/região
  const amostrasSecas: number[] = [];
  let minVx = Infinity;
  let maxVx = -Infinity;
  let minVz = Infinity;
  let maxVz = -Infinity;
  for (let i = 0; i < verticesMundo.length; i++) {
    const v = verticesMundo[i];
    if (v.x < minVx) minVx = v.x;
    if (v.x > maxVx) maxVx = v.x;
    if (v.z < minVz) minVz = v.z;
    if (v.z > maxVz) maxVz = v.z;
  }
  for (let sz = minVz; sz <= maxVz; sz += 3) {
    for (let sx = minVx; sx <= maxVx; sx += 3) {
      if (!pontoNoPoligono(sx, sz, verticesMundo)) continue;
      if (amostrarAgua(sx, sz)) continue;
      amostrasSecas.push(Math.max(0.5, amostrarAltura(sx, sz)));
    }
  }
  amostrasSecas.sort((a, b) => a - b);
  const altMedianaSeca =
    amostrasSecas.length > 0 ? amostrasSecas[Math.floor(amostrasSecas.length * 0.5)] : info.alturaBase;
  const altP65Seca =
    amostrasSecas.length > 0 ? amostrasSecas[Math.floor(amostrasSecas.length * 0.65)] : info.alturaBase;
  const altMaxSeca =
    amostrasSecas.length > 0 ? amostrasSecas[amostrasSecas.length - 1] : info.alturaBase;

  const ehMontanha = info.arquetipo === 'montanha';
  const ehCosteira = info.arquetipo === 'costeira';
  const altBaseCidade = ehMontanha
    ? Math.max(
        altMedianaSeca,
        Math.min(altMaxSeca, (Math.max(info.alturaBase, altP65Seca) + altP65Seca) * 0.5),
      )
    : altMedianaSeca;

  // Para cidade costeira, determina a direção real do mar aberto e restringe a muralha à metade voltada para a terra
  let marX = info.direcaoMarX ?? 0;
  let marZ = info.direcaoMarZ ?? 0;
  if (ehCosteira && Math.hypot(marX, marZ) < 0.2) {
    let sx = 0;
    let sz = 0;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const ux = Math.cos(a);
      const uz = Math.sin(a);
      let aguaPeso = 0;
      for (const dist of [24, 42, 62]) {
        if (amostrarAgua(info.mundoX + ux * dist, info.mundoZ + uz * dist)) aguaPeso++;
      }
      sx += ux * aguaPeso;
      sz += uz * aguaPeso;
    }
    const norm = Math.hypot(sx, sz);
    if (norm > 0.1) {
      marX = sx / norm;
      marZ = sz / norm;
    } else {
      marX = Math.cos(info.rotacaoRad);
      marZ = Math.sin(info.rotacaoRad);
    }
  }
  const lenMar = Math.hypot(marX, marZ) || 1;
  marX /= lenMar;
  marZ /= lenMar;

  const ehSegmentoNoMarCosteiro = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    mx: number,
    mz: number,
  ): boolean => {
    if (!ehCosteira) return false;
    // Se qualquer ponto do segmento tocar terra firme, fecha com muralha (contorna toda parte de terra!).
    if (!amostrarAgua(mx, mz) || !amostrarAgua(ax, az) || !amostrarAgua(bx, bz)) {
      return false;
    }
    const projM = (mx - info.mundoX) * marX + (mz - info.mundoZ) * marZ;
    // Água na metade da terra só é aberta se realmente der saída direta para o mar aberto.
    const aguaFrente =
      amostrarAgua(mx + marX * 6, mz + marZ * 6) &&
      amostrarAgua(mx + marX * 14, mz + marZ * 14);
    return projM >= 0 || aguaFrente;
  };

  const bordaTemMuralha: boolean[] = new Array(nVerts).fill(true);
  if (ehCosteira) {
    for (let i = 0; i < nVerts; i++) {
      const a = verticesMundo[i];
      const b = verticesMundo[(i + 1) % nVerts];
      const comp = Math.hypot(b.x - a.x, b.z - a.z);
      const nSeg = Math.max(2, Math.ceil(comp / 2.6));
      let temMuralha = false;
      for (let k = 0; k < nSeg; k++) {
        const t0 = k / nSeg;
        const t1 = (k + 1) / nSeg;
        const tm = (k + 0.5) / nSeg;
        const ax = a.x + (b.x - a.x) * t0;
        const az = a.z + (b.z - a.z) * t0;
        const bx = a.x + (b.x - a.x) * t1;
        const bz = a.z + (b.z - a.z) * t1;
        const mx = a.x + (b.x - a.x) * tm;
        const mz = a.z + (b.z - a.z) * tm;
        if (!ehSegmentoNoMarCosteiro(ax, az, bx, bz, mx, mz)) {
          temMuralha = true;
          break;
        }
      }
      bordaTemMuralha[i] = temMuralha;
    }
  }

  // Escolhe a aresta de portão seca, com acesso externo suave (sem paredão subindo na frente!)
  // e, em cidades de montanha, próxima da altura base da montanha (sem cair em um abismo de borda).
  let idxPortao = 0;
  let melhorScorePortao = Infinity;
  let melhorOutX = 0;
  let melhorOutZ = 1;
  for (let i = 0; i < nVerts; i++) {
    if (ehCosteira && !bordaTemMuralha[i]) continue;
    const a = verticesMundo[i];
    const b = verticesMundo[(i + 1) % nVerts];
    const mx = (a.x + b.x) * 0.5;
    const mz = (a.z + b.z) * 0.5;
    const comp = Math.hypot(b.x - a.x, b.z - a.z);
    if (comp < 9.0) continue;
    const ovx = mx - info.mundoX;
    const ovz = mz - info.mundoZ;
    const olen = Math.hypot(ovx, ovz) || 1;
    const ox = ovx / olen;
    const oz = ovz / olen;
    const molhado =
      !discoSeco(mx, mz, 2.8, amostrarAgua) ||
      amostrarAgua(mx + ox * 5, mz + oz * 5) ||
      amostrarAgua(mx + ox * 10, mz + oz * 10) ||
      amostrarAgua(mx + ox * 16, mz + oz * 16);
    const h = amostrarAltura(mx, mz);
    const hOut4 = amostrarAltura(mx + ox * 4, mz + oz * 4);
    const hOut8 = amostrarAltura(mx + ox * 8, mz + oz * 8);
    const hOut14 = amostrarAltura(mx + ox * 14, mz + oz * 14);
    const hOut20 = amostrarAltura(mx + ox * 20, mz + oz * 20);
    const decliveAcesso =
      Math.abs(h - hOut4) * 2.2 +
      Math.abs(hOut4 - hOut8) * 1.6 +
      Math.abs(hOut8 - hOut14) * 1.1 +
      Math.abs(hOut14 - hOut20) * 0.7;
    const maxFora = Math.max(hOut4, hOut8, hOut14, hOut20);
    const subidaFora = Math.max(0, maxFora - h - 1.5) * 7.5;
    const dotMar = ox * marX + oz * marZ;
    const penCosteiraPortao = ehCosteira && dotMar > -0.2 ? 400 + dotMar * 200 : 0;

    let score: number;
    if (ehMontanha) {
      const penalBaixo = Math.max(0, altBaseCidade - h - 6.0) * 4.5;
      const penalAlto = Math.max(0, h - altBaseCidade - 8.0) * 2.5;
      score =
        (molhado ? 800 : 0) +
        decliveAcesso +
        subidaFora +
        penalBaixo +
        penalAlto +
        Math.abs(h - altBaseCidade) * 0.5;
    } else {
      score = (molhado ? 800 : 0) + penCosteiraPortao + h + decliveAcesso + subidaFora;
    }
    if (score < melhorScorePortao) {
      melhorScorePortao = score;
      idxPortao = i;
      melhorOutX = ox;
      melhorOutZ = oz;
    }
  }
  const vPortaoA = verticesMundo[idxPortao];
  const vPortaoB = verticesMundo[(idxPortao + 1) % nVerts];
  const portaoMx = (vPortaoA.x + vPortaoB.x) * 0.5;
  const portaoMz = (vPortaoA.z + vPortaoB.z) * 0.5;
  const yawPortao = Math.atan2(vPortaoB.z - vPortaoA.z, vPortaoB.x - vPortaoA.x);
  const portao: PortaoCidade = {
    mundoX: portaoMx,
    mundoZ: portaoMz,
    yBase: amostrarAltura(portaoMx, portaoMz),
    yaw: yawPortao,
    largura: 6.4,
  };

  // Controle de ocupação de platôs retangulares (evita sobreposição e mantém corredor para estradas)
  const ocupados: Array<{ x: number; z: number; r: number }> = [
    { x: portaoMx, z: portaoMz, r: 5.5 },
  ];
  const platosOcupados: Array<{ x: number; z: number; mx: number; mz: number }> = [
    { x: portaoMx, z: portaoMz, mx: 3.5, mz: 3.5 },
  ];
  const platos: PlatoCidade[] = [];
  const zonasAplanamento: ZonaAplanamento[] = [];

  const cabeLivre = (wx: number, wz: number, raio: number, folgaBorda = 4.6): boolean => {
    if (!pontoNoPoligono(wx, wz, verticesMundo)) return false;
    if (distanciaBordaPoligono(wx, wz, verticesMundo) < folgaBorda) return false;
    if (!discoSeco(wx, wz, raio, amostrarAgua)) return false;
    for (let i = 0; i < ocupados.length; i++) {
      const o = ocupados[i];
      if (Math.hypot(wx - o.x, wz - o.z) < raio + o.r) return false;
    }
    return true;
  };

  const retanguloLivre = (
    wx: number,
    wz: number,
    meioX: number,
    meioZ: number,
    folgaBorda = 2.6,
    folgaEntre = 1.6,
  ): boolean => {
    if (!retanguloNoPoligono(wx, wz, meioX, meioZ, verticesMundo, folgaBorda)) return false;
    if (!retanguloSeco(wx, wz, meioX, meioZ, amostrarAgua)) return false;
    for (let i = 0; i < platosOcupados.length; i++) {
      const o = platosOcupados[i];
      if (
        Math.abs(wx - o.x) < meioX + o.mx + folgaEntre &&
        Math.abs(wz - o.z) < meioZ + o.mz + folgaEntre
      ) {
        return false;
      }
    }
    return true;
  };

  const registrarPlato = (
    id: string,
    tipo: TipoPlatoCidade,
    wx: number,
    wz: number,
    meioX: number,
    meioZ: number,
    altNatural: number,
    raioMicro: number,
  ): number => {
    const h = alturaNaLaje(Math.max(0.5, altNatural));
    platos.push({
      id,
      tipo,
      mundoX: wx,
      mundoZ: wz,
      meioX,
      meioZ,
      altura: h,
      laje: Math.max(2, Math.round(h / ALTURA_LAJE)),
    });
    platosOcupados.push({ x: wx, z: wz, mx: meioX, mz: meioZ });
    if (tipo !== 'extra') {
      zonasAplanamento.push({
        mundoX: wx,
        mundoZ: wz,
        alturaAlvo: h,
        raioPlano: Math.min(6.0, raioMicro),
        raioTransicao: 2.4,
      });
    }
    return h;
  };

  // 2. Casarão/Castelo do Senhor — grande platô (~18×18) no ponto seco MAIS ALTO da cidade
  let casarao: CasaraoPlanejadoCidade | null = null;
  let melhorAltCasarao = -Infinity;
  let melhorPosCasarao: { wx: number; wz: number; lx: number; lz: number; meio: number } | null = null;
  const meioCasteloTentativas = info.raioMedio >= 38 ? [9, 8, 7] : [7, 6];
  for (const meioC of meioCasteloTentativas) {
    for (let lz = -info.raioMedio * 0.72; lz <= info.raioMedio * 0.72; lz += 3.0) {
      for (let lx = -info.raioMedio * 0.72; lx <= info.raioMedio * 0.72; lx += 3.0) {
        const [wx, wz] = localParaMundo(lx, lz);
        if (Math.hypot(wx - portaoMx, wz - portaoMz) < 20) continue;
        if (!retanguloLivre(wx, wz, meioC, meioC, 2.8, 2.0)) continue;
        const h = amostrarAltura(wx, wz);
        if (h > melhorAltCasarao) {
          melhorAltCasarao = h;
          melhorPosCasarao = { wx, wz, lx, lz, meio: meioC };
        }
      }
    }
    if (melhorPosCasarao) break;
  }
  if (melhorPosCasarao) {
    const { wx, wz, lx, lz, meio } = melhorPosCasarao;
    const hCasarao = registrarPlato('plato_castelo', 'castelo', wx, wz, meio, meio, melhorAltCasarao, 5.8);
    const yawCasarao = Math.atan2(portaoMx - wx, portaoMz - wz);
    casarao = { lx, lz, mundoX: wx, mundoZ: wz, altura: hCasarao, yaw: yawCasarao };
    ocupados.push({ x: wx, z: wz, r: meio + 0.5 });
  }

  // 3. Praça central (poço + 3 barracas) — platô 12×12 próximo do centro da cidade
  let praca: PracaPlanejadaCidade | null = null;
  const candidatosPraca: Array<[number, number]> = [[0, 0]];
  const maxRPraca = ehCosteira ? 34 : 24;
  for (let r = 4; r <= maxRPraca; r += 4) {
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 + rnd() * 0.25;
      candidatosPraca.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
  }
  for (const [lx, lz] of candidatosPraca) {
    const [wx, wz] = localParaMundo(lx, lz);
    if (!retanguloLivre(wx, wz, 6, 6, 2.6, 1.8)) continue;
    const h = registrarPlato('plato_praca', 'praca', wx, wz, 6, 6, amostrarAltura(wx, wz), 4.8);
    const yawPraca = Math.atan2(portaoMx - wx, portaoMz - wz);
    praca = { lx, lz, mundoX: wx, mundoZ: wz, altura: h, yaw: yawPraca };
    ocupados.push({ x: wx, z: wz, r: 6.2 });
    break;
  }

  // 4. Loja oca com balcão e placa "Loja" — platô 10×10 perto da praça
  let loja: LojaPlanejadaCidade | null = null;
  const refX = praca ? praca.mundoX : info.mundoX;
  const refZ = praca ? praca.mundoZ : info.mundoZ;
  for (let r = 12.5; r <= 34; r += 2.5) {
    let colocada = false;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2 + rnd() * 0.35;
      const wx = refX + Math.cos(a) * r;
      const wz = refZ + Math.sin(a) * r;
      if (!retanguloLivre(wx, wz, 5, 5, 2.4, 1.5)) continue;
      const h = registrarPlato('plato_loja', 'loja', wx, wz, 5, 5, amostrarAltura(wx, wz), 3.4);
      const yawLoja = Math.atan2(refX - wx, refZ - wz);
      const dx = wx - info.mundoX;
      const dz = wz - info.mundoZ;
      loja = {
        lx: dx * cosR + dz * sinR,
        lz: -dx * sinR + dz * cosR,
        mundoX: wx,
        mundoZ: wz,
        altura: h,
        yaw: yawLoja,
      };
      ocupados.push({ x: wx, z: wz, r: 5.2 });
      colocada = true;
      break;
    }
    if (colocada) break;
  }

  // 5. Casas hexagonais orgânicas (10 a 13 casas) — CADA UMA no seu próprio platô 10×10!
  const casas: CasaPlanejadaCidade[] = [];
  const metaCasas = ehCosteira ? 10 + (info.semear % 3) : info.raioMedio >= 38 ? 11 + (info.semear % 3) : 10;
  const centroRuaX = praca ? praca.mundoX : portaoMx;
  const centroRuaZ = praca ? praca.mundoZ : portaoMz;
  const maxTentCasas = ehCosteira ? 950 : 650;

  for (let tentativa = 0; tentativa < maxTentCasas && casas.length < metaCasas; tentativa++) {
    const ang = rnd() * Math.PI * 2;
    const frac = 0.22 + Math.sqrt(rnd()) * 0.68;
    const rMax = info.raioMedio * frac;
    const lx = Math.cos(ang) * rMax;
    const lz = Math.sin(ang) * rMax;
    const [wx, wz] = localParaMundo(lx, lz);
    const folgaEntre = tentativa < 380 ? 3.2 : 2.2;
    const folgaBorda = tentativa < 380 ? 2.8 : 2.0;
    if (!retanguloLivre(wx, wz, 5, 5, folgaBorda, folgaEntre)) continue;

    const alta = rnd() < 0.34;
    const altNatural = amostrarAltura(wx, wz);
    const h = registrarPlato(
      `plato_casa_${casas.length}`,
      'casa',
      wx,
      wz,
      5,
      5,
      altNatural,
      alta ? 3.2 : 3.0,
    );
    const yawCasa = Math.atan2(centroRuaX - wx, centroRuaZ - wz) + (rnd() - 0.5) * 0.45;
    casas.push({
      lx,
      lz,
      mundoX: wx,
      mundoZ: wz,
      altura: h,
      yaw: yawCasa,
      alta,
      telhaAlt: rnd() < 0.35,
    });
    ocupados.push({ x: wx, z: wz, r: 5.2 });
  }

  // 5a. Espalha 4 a 6 platôs extras (pátios/mirantes planos de 6×6 a 10×10) pela cidade
  const metaExtras = 4 + (info.semear % 3);
  let numExtras = 0;
  for (let tentativa = 0; tentativa < 750 && numExtras < metaExtras; tentativa++) {
    const ang = rnd() * Math.PI * 2;
    const frac = 0.16 + Math.sqrt(rnd()) * 0.72;
    const rMax = info.raioMedio * frac;
    const lx = Math.cos(ang) * rMax;
    const lz = Math.sin(ang) * rMax;
    const [wx, wz] = localParaMundo(lx, lz);
    const meio = tentativa < 240 ? 5 : tentativa < 520 ? 4 : 3;
    const folgaBorda = tentativa < 320 ? 2.4 : 1.6;
    const folgaEntre = tentativa < 320 ? 2.6 : 1.6;
    if (!retanguloLivre(wx, wz, meio, meio, folgaBorda, folgaEntre)) continue;
    registrarPlato(
      `plato_extra_${numExtras}`,
      'extra',
      wx,
      wz,
      meio,
      meio,
      amostrarAltura(wx, wz),
      meio,
    );
    numExtras++;
  }

  // 5b. Calcula a grade terraceada de TODA a cidade garantindo:
  //     - platôs 10×10 planos sob cada casa, platôs extras e grande platô do castelo
  //     - máximo de 2 lajes (2 tijolos = 0,5 m) de diferença entre tiles vizinhos dentro da cidade
  //     - leito de rios intacto
  const grade = construirGradeNiveladaCidade(
    info.cidadeId,
    verticesMundo,
    platos,
    amostrarAltura,
    amostrarAgua,
    ehMontanha,
    altBaseCidade,
  );
  const { zonaNivelada, amostrarAlturaNivelada } = grade;

  const cruzamentosRioEstrada: Array<{ ax: number; az: number; bx: number; bz: number; largura: number }> = [];
  const pontes: PonteRioCidade[] = [];

  const ALTURA_DEGRAU_PONTE = 0.22;
  const PROF_DEGRAU_PONTE = 0.58;

  const distanciaPontoSegmento2D = (
    px: number,
    pz: number,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
  ): number => {
    const abx = x1 - x0;
    const abz = z1 - z0;
    const len2 = abx * abx + abz * abz;
    const t = len2 > 1e-6 ? Math.max(0, Math.min(1, ((px - x0) * abx + (pz - z0) * abz) / len2)) : 0;
    return Math.hypot(px - (x0 + abx * t), pz - (z0 + abz * t));
  };

  const tentarPontePerpendicularEm = (
    wx: number,
    wz: number,
    largura: number,
    minDistDuplicada: number,
  ): boolean => {
    if (!amostrarAgua(wx, wz)) return false;
    if (!pontoNoPoligono(wx, wz, verticesMundo)) return false;
    if (pontes.length >= 5) return false;
    if (pontes.some((p) => Math.hypot(p.mx - wx, p.mz - wz) < minDistDuplicada)) return false;

    const avaliarAngulo = (
      theta: number,
      passo: number,
    ): {
      score: number;
      ux: number;
      uz: number;
      ax: number;
      az: number;
      bx: number;
      bz: number;
      mx: number;
      mz: number;
      spanAgua: number;
    } | null => {
      const ux = Math.cos(theta);
      const uz = Math.sin(theta);
      const tx = -uz;
      const tz = ux;
      const maxMeio = 15.0;

      let dPos = -1;
      for (let d = passo; d <= maxMeio; d += passo) {
        if (!amostrarAgua(wx + ux * d, wz + uz * d)) {
          let lo = Math.max(0, d - passo);
          let hi = d;
          for (let b = 0; b < 4; b++) {
            const mid = (lo + hi) * 0.5;
            if (amostrarAgua(wx + ux * mid, wz + uz * mid)) lo = mid;
            else hi = mid;
          }
          dPos = hi;
          break;
        }
      }
      if (dPos < 0) return null;

      let dNeg = -1;
      for (let d = passo; d <= maxMeio; d += passo) {
        if (!amostrarAgua(wx - ux * d, wz - uz * d)) {
          let lo = Math.max(0, d - passo);
          let hi = d;
          for (let b = 0; b < 4; b++) {
            const mid = (lo + hi) * 0.5;
            if (amostrarAgua(wx - ux * mid, wz - uz * mid)) lo = mid;
            else hi = mid;
          }
          dNeg = hi;
          break;
        }
      }
      if (dNeg < 0) return null;

      const spanAgua = dPos + dNeg;
      if (spanAgua < 1.6 || spanAgua > 22.0) return null;

      const ax = wx - ux * dNeg;
      const az = wz - uz * dNeg;
      const bx = wx + ux * dPos;
      const bz = wz + uz * dPos;
      const mx = (ax + bx) * 0.5;
      const mz = (az + bz) * 0.5;

      if (!pontoNoPoligono(ax, az, verticesMundo) || !pontoNoPoligono(bx, bz, verticesMundo)) return null;
      if (distanciaBordaPoligono(ax, az, verticesMundo) < 2.5) return null;
      if (distanciaBordaPoligono(bx, bz, verticesMundo) < 2.5) return null;
      if (
        !pontoNoPoligono(ax - ux * 2.4, az - uz * 2.4, verticesMundo) ||
        !pontoNoPoligono(bx + ux * 2.4, bz + uz * 2.4, verticesMundo)
      ) {
        return null;
      }

      // Garante terra seca sólida desde a borda (d=0) até atrás das duas margens
      const meiaLarg = largura * 0.44;
      for (const distBanco of [0.0, 0.8, 1.6, 2.6, 3.6]) {
        for (const lat of [0, -meiaLarg, meiaLarg]) {
          if (amostrarAgua(ax - ux * distBanco + tx * lat, az - uz * distBanco + tz * lat)) return null;
          if (amostrarAgua(bx + ux * distBanco + tx * lat, bz + uz * distBanco + tz * lat)) return null;
        }
      }

      // Confirma que o tabuleiro realmente cruza água no centro
      if (!amostrarAgua(mx, mz)) return null;
      if (
        !amostrarAgua(mx + tx * (largura * 0.25), mz + tz * (largura * 0.25)) &&
        !amostrarAgua(mx - tx * (largura * 0.25), mz - tz * (largura * 0.25))
      ) {
        return null;
      }

      // Verifica continuidade do rio na direção perpendicular ao tabuleiro (garante que NÃO siga o rio!)
      let aguaTangPos = 0;
      let aguaTangNeg = 0;
      for (const dT of [1.5, 3.0, 4.5]) {
        if (amostrarAgua(mx + tx * dT, mz + tz * dT)) aguaTangPos++;
        if (amostrarAgua(mx - tx * dT, mz - tz * dT)) aguaTangNeg++;
      }
      if (aguaTangPos < 1 || aguaTangNeg < 1 || aguaTangPos + aguaTangNeg < 3) return null;

      let spanTang = 0;
      for (const sgn of [-1, 1]) {
        let alc = 0;
        for (let d = 0.5; d <= 16.0; d += 0.5) {
          if (!amostrarAgua(mx + tx * sgn * d, mz + tz * sgn * d)) break;
          alc = d;
        }
        spanTang += alc;
      }
      if (spanTang < spanAgua * 1.2) return null;

      const score = spanAgua - Math.min(24.0, spanTang) * 0.01;
      return { score, ux, uz, ax, az, bx, bz, mx, mz, spanAgua };
    };

    let melhor: ReturnType<typeof avaliarAngulo> = null;
    let melhorTheta = 0;
    for (let k = 0; k < 36; k++) {
      const theta = (k / 36) * Math.PI;
      const res = avaliarAngulo(theta, 0.5);
      if (res && (!melhor || res.score < melhor.score)) {
        melhor = res;
        melhorTheta = theta;
      }
    }
    if (!melhor) return false;

    // Refino fino em ±4° (passos de 1° e amostragem de 0,25 m nas margens)
    for (let deg = -4; deg <= 4; deg++) {
      const theta = melhorTheta + (deg * Math.PI) / 180;
      const res = avaliarAngulo(theta, 0.25);
      if (res && res.score < melhor.score) {
        melhor = res;
      }
    }

    const { ux, uz, ax, az, bx, bz, mx, mz, spanAgua } = melhor;
    if (pontes.some((p) => Math.hypot(p.mx - mx, p.mz - mz) < minDistDuplicada)) return false;

    // Evita colidir o tabuleiro ou as escadas com casas, loja, castelo, praça ou portão
    const meiaLarg = largura * 0.5;
    const extCheque = 3.4;
    const segAx = ax - ux * extCheque;
    const segAz = az - uz * extCheque;
    const segBx = bx + ux * extCheque;
    const segBz = bz + uz * extCheque;

    for (const c of casas) {
      if (distanciaPontoSegmento2D(c.mundoX, c.mundoZ, segAx, segAz, segBx, segBz) < 2.75 + meiaLarg) {
        return false;
      }
    }
    if (loja && distanciaPontoSegmento2D(loja.mundoX, loja.mundoZ, segAx, segAz, segBx, segBz) < 2.9 + meiaLarg) {
      return false;
    }
    if (casarao && distanciaPontoSegmento2D(casarao.mundoX, casarao.mundoZ, segAx, segAz, segBx, segBz) < 5.6 + meiaLarg) {
      return false;
    }
    if (praca && distanciaPontoSegmento2D(praca.mundoX, praca.mundoZ, segAx, segAz, segBx, segBz) < 1.8 + meiaLarg) {
      return false;
    }
    if (distanciaPontoSegmento2D(portaoMx, portaoMz, segAx, segAz, segBx, segBz) < 3.6 + meiaLarg) {
      return false;
    }

    const tx = -uz;
    const tz = ux;
    const amostrarFaixaBanco = (
      bx0: number,
      bz0: number,
      dirX: number,
      dirZ: number,
    ): { yBordaMax: number; yMin: number; yMax: number } => {
      let yBordaMax = -Infinity;
      let yMin = Infinity;
      let yMax = -Infinity;
      for (let d = 0.4; d <= 4.0; d += 0.6) {
        for (const lat of [0, -meiaLarg * 0.8, meiaLarg * 0.8]) {
          const sx = bx0 + dirX * d + tx * lat;
          const sz = bz0 + dirZ * d + tz * lat;
          if (amostrarAgua(sx, sz)) continue;
          const h = amostrarAlturaNivelada(sx, sz);
          if (d <= 1.2 && h > yBordaMax) yBordaMax = h;
          if (h < yMin) yMin = h;
          if (h > yMax) yMax = h;
        }
      }
      if (!Number.isFinite(yBordaMax)) yBordaMax = amostrarAlturaNivelada(bx0 + dirX * 0.8, bz0 + dirZ * 0.8);
      if (!Number.isFinite(yMin)) yMin = yBordaMax;
      if (!Number.isFinite(yMax)) yMax = yBordaMax;
      return { yBordaMax, yMin, yMax };
    };

    const bancoA = amostrarFaixaBanco(ax, az, -ux, -uz);
    const bancoB = amostrarFaixaBanco(bx, bz, ux, uz);

    let yFundoRio = Infinity;
    for (let s = 0; s <= 6; s++) {
      const f = s / 6;
      const sx = ax + (bx - ax) * f;
      const sz = az + (bz - az) * f;
      const h = amostrarAltura(sx, sz);
      if (h < yFundoRio) yFundoRio = h;
    }
    if (!Number.isFinite(yFundoRio)) yFundoRio = Math.min(bancoA.yMin, bancoB.yMin) - 1.5;

    const comprimento = spanAgua + 0.6;
    const altMaxBorda = Math.max(bancoA.yBordaMax, bancoB.yBordaMax);
    const yTopoTabuleiro = Math.max(altMaxBorda + 0.72, yFundoRio + 1.2);
    const yPiso = yTopoTabuleiro - 0.22;

    const construirEscada = (
      inicioX: number,
      inicioZ: number,
      dirX: number,
      dirZ: number,
      ySoloMinIni: number,
      ySoloMaxIni: number,
    ): EscadaPonteCidade | null => {
      let ySoloMin = ySoloMinIni;
      let ySoloMax = ySoloMaxIni;
      let numDegraus = Math.max(4, Math.min(20, Math.ceil((yTopoTabuleiro - (ySoloMin - 0.35)) / ALTURA_DEGRAU_PONTE)));
      // Garante que o pé real da escada permaneça em terra seca e atravesse o chão dessa distância
      for (let passe = 0; passe < 2; passe++) {
        const compEsc = numDegraus * PROF_DEGRAU_PONTE;
        for (let d = 0.4; d <= compEsc + 0.4; d += 0.6) {
          const sx = inicioX + dirX * d;
          const sz = inicioZ + dirZ * d;
          if (amostrarAgua(sx, sz) || !pontoNoPoligono(sx, sz, verticesMundo)) return null;
          for (const lat of [0, -meiaLarg * 0.8, meiaLarg * 0.8]) {
            const lx = sx + tx * lat;
            const lz = sz + tz * lat;
            if (amostrarAgua(lx, lz)) continue;
            const h = amostrarAlturaNivelada(lx, lz);
            if (h < ySoloMin) ySoloMin = h;
            if (h > ySoloMax) ySoloMax = h;
          }
        }
        numDegraus = Math.max(4, Math.min(20, Math.ceil((yTopoTabuleiro - (ySoloMin - 0.35)) / ALTURA_DEGRAU_PONTE)));
      }
      return { dirX, dirZ, inicioX, inicioZ, ySoloMin, ySoloMax, numDegraus };
    };

    const escadaA = construirEscada(
      mx - ux * (comprimento * 0.5),
      mz - uz * (comprimento * 0.5),
      -ux,
      -uz,
      bancoA.yMin,
      bancoA.yMax,
    );
    const escadaB = construirEscada(
      mx + ux * (comprimento * 0.5),
      mz + uz * (comprimento * 0.5),
      ux,
      uz,
      bancoB.yMin,
      bancoB.yMax,
    );
    if (!escadaA || !escadaB) return false;

    pontes.push({
      ax,
      az,
      bx,
      bz,
      mx,
      mz,
      yPiso,
      yTopoTabuleiro,
      yFundoRio,
      comprimento,
      yaw: Math.atan2(-uz, ux),
      largura,
      escadaA,
      escadaB,
    });
    return true;
  };

  const tentarPontesNoEixo = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    largura: number,
    minDistDuplicada = 9.0,
  ): void => {
    const total = Math.hypot(x1 - x0, z1 - z0);
    if (total < 1.5) return;
    const passos = Math.max(4, Math.ceil(total * 2));
    let emAgua = false;
    let iniIdx = -1;

    for (let s = 0; s <= passos; s++) {
      const t = s / passos;
      const px = x0 + (x1 - x0) * t;
      const pz = z0 + (z1 - z0) * t;
      const agua = s < passos && amostrarAgua(px, pz);
      if (agua && !emAgua) {
        emAgua = true;
        iniIdx = s;
      } else if (!agua && emAgua) {
        emAgua = false;
        const tMid = ((iniIdx + s - 1) * 0.5) / passos;
        const wx = x0 + (x1 - x0) * tMid;
        const wz = z0 + (z1 - z0) * tMid;
        tentarPontePerpendicularEm(wx, wz, largura, minDistDuplicada);
      }
    }
  };

  // 5c. Planeja estradas 3×Y (3 tiles horizontais SEMPRE no mesmo nível) + soleira plana e rampa
  //     externa acessível no nível do solo ANTES de calcular alturas finais de muralhas/torres!
  const ocupadoPredio = new Uint8Array(grade.largura * grade.altura);
  const marcarDiscoPredio = (mx: number, mz: number, raio: number): void => {
    const x0 = Math.max(0, Math.floor(mx - raio - grade.origemX));
    const x1 = Math.min(grade.largura - 1, Math.ceil(mx + raio - grade.origemX));
    const z0 = Math.max(0, Math.floor(mz - raio - grade.origemZ));
    const z1 = Math.min(grade.altura - 1, Math.ceil(mz + raio - grade.origemZ));
    for (let cz = z0; cz <= z1; cz++) {
      const gz = grade.origemZ + cz + 0.5;
      for (let cx = x0; cx <= x1; cx++) {
        const gx = grade.origemX + cx + 0.5;
        if (Math.hypot(gx - mx, gz - mz) <= raio) {
          ocupadoPredio[cz * grade.largura + cx] = 1;
        }
      }
    }
  };
  for (const c of casas) marcarDiscoPredio(c.mundoX, c.mundoZ, 2.75);
  if (loja) marcarDiscoPredio(loja.mundoX, loja.mundoZ, 2.8);
  if (casarao) {
    marcarDiscoPredio(casarao.mundoX, casarao.mundoZ, 3.6);
    const cosC = Math.cos(casarao.yaw);
    const sinC = Math.sin(casarao.yaw);
    for (const s of [-3.4, 3.4]) {
      marcarDiscoPredio(casarao.mundoX + s * cosC, casarao.mundoZ - s * sinC, 2.8);
    }
  }
  if (praca) marcarDiscoPredio(praca.mundoX, praca.mundoZ, 1.35);

  const pontoPortao = {
    gx: portaoMx - melhorOutX * 2.5,
    gz: portaoMz - melhorOutZ * 2.5,
  };
  const pontoCastelo = casarao
    ? {
        gx: casarao.mundoX + Math.sin(casarao.yaw) * 5.6,
        gz: casarao.mundoZ + Math.cos(casarao.yaw) * 5.6,
      }
    : null;

  const nosEstrada: NoEstrada[] = [];
  if (praca) {
    nosEstrada.push({
      id: 'praca',
      gx: praca.mundoX + Math.sin(praca.yaw) * 3.0,
      gz: praca.mundoZ + Math.cos(praca.yaw) * 3.0,
      ehPrincipal: true,
      prioridade: 0,
    });
  }
  if (loja) {
    nosEstrada.push({
      id: 'loja',
      gx: loja.mundoX + Math.sin(loja.yaw) * 3.2,
      gz: loja.mundoZ + Math.cos(loja.yaw) * 3.2,
      ehPrincipal: false,
      prioridade: 1,
    });
  }
  for (let i = 0; i < casas.length; i++) {
    const c = casas[i];
    nosEstrada.push({
      id: `casa_${i}`,
      gx: c.mundoX + Math.sin(c.yaw) * 3.1,
      gz: c.mundoZ + Math.cos(c.yaw) * 3.1,
      ehPrincipal: false,
      prioridade: 2,
    });
  }
  const extrasLista = platos.filter((p) => p.tipo === 'extra');
  const distPC = pontoCastelo ? Math.hypot(pontoCastelo.gx - pontoPortao.gx, pontoCastelo.gz - pontoPortao.gz) : 1;
  const extrasOrdenados = extrasLista
    .map((p) => {
      const t = pontoCastelo
        ? ((p.mundoX - pontoPortao.gx) * (pontoCastelo.gx - pontoPortao.gx) +
            (p.mundoZ - pontoPortao.gz) * (pontoCastelo.gz - pontoPortao.gz)) /
          Math.max(1, distPC * distPC)
        : 0.5;
      return { p, t };
    })
    .sort((a, b) => a.t - b.t);
  let principaisExtras = 0;
  for (let i = 0; i < extrasOrdenados.length; i++) {
    const { p, t } = extrasOrdenados[i];
    const virarPrincipal = principaisExtras < 2 && t > 0.15 && t < 0.85;
    if (virarPrincipal) principaisExtras++;
    nosEstrada.push({
      id: p.id,
      gx: p.mundoX,
      gz: p.mundoZ,
      ehPrincipal: virarPrincipal,
      prioridade: virarPrincipal ? 10 + t * 100 : 3,
    });
  }

  // Para cidades costeiras, encontra a linha da costa central e liga a avenida principal até o cais do porto
  const tanMarX = -marZ;
  const tanMarZ = marX;
  const encontrarCostaAoLongo = (baseX: number, baseZ: number): number => {
    let ultimoSeco = -12;
    for (let d = -12; d <= 52; d += 1) {
      const sx = baseX + marX * d;
      const sz = baseZ + marZ * d;
      if (!amostrarAgua(sx, sz)) {
        ultimoSeco = d;
      } else if (amostrarAgua(sx + marX * 2, sz + marZ * 2)) {
        return ultimoSeco;
      }
    }
    return Math.min(26, Math.max(4, info.raioMedio * 0.45));
  };
  const tCostaCentro = ehCosteira ? encontrarCostaAoLongo(info.mundoX, info.mundoZ) : 0;
  if (ehCosteira) {
    const pxCais = info.mundoX + marX * Math.max(-8, tCostaCentro - 2.2);
    const pzCais = info.mundoZ + marZ * Math.max(-8, tCostaCentro - 2.2);
    if (!amostrarAgua(pxCais, pzCais)) {
      nosEstrada.push({
        id: 'porto_cais',
        gx: pxCais,
        gz: pzCais,
        ehPrincipal: true,
        prioridade: 2,
      });
    }
  }

  const { estradas, faixasEstrada, mascaraEstrada, pontoAcessoPortao, lajePortao } =
    planejarEstradasCidade(
      grade,
      nosEstrada,
      ocupadoPredio,
      { mundoX: portaoMx, mundoZ: portaoMz, outX: melhorOutX, outZ: melhorOutZ },
      pontoPortao,
      pontoCastelo,
      amostrarAltura,
      (ax, az, bx, bz, larg) => cruzamentosRioEstrada.push({ ax, az, bx, bz, largura: larg }),
      ehMontanha,
      altBaseCidade,
    );

  // Atualiza a altura exata de cada estrutura para sentar perfeitamente no patamar final
  if (casarao) casarao.altura = amostrarAlturaNivelada(casarao.mundoX, casarao.mundoZ);
  if (praca) praca.altura = amostrarAlturaNivelada(praca.mundoX, praca.mundoZ);
  if (loja) loja.altura = amostrarAlturaNivelada(loja.mundoX, loja.mundoZ);
  for (let i = 0; i < casas.length; i++) {
    casas[i].altura = amostrarAlturaNivelada(casas[i].mundoX, casas[i].mundoZ);
  }
  for (let i = 0; i < platos.length; i++) {
    const pl = platos[i];
    pl.altura = amostrarAlturaNivelada(pl.mundoX, pl.mundoZ);
    pl.laje = Math.max(1, Math.round(pl.altura / ALTURA_LAJE));
  }
  // Portão sentado exatamente na soleira plana acessível!
  portao.yBase = lajePortao * ALTURA_LAJE;

  // 6. Muralha ESTRITAMENTE VERTICAL (degraus horizontais limpos em múltiplos de 0,5 m, zero inclinação!)
  const segmentosMuralha: SegmentoMuralhaCidade[] = [];
  const torres: TorreMuralhaCidade[] = [];

  // Mapa para garantir que cada torre fique mais alta que qualquer muro conectado a ela
  const topoMaxPorVertice = new Float32Array(nVerts);
  topoMaxPorVertice.fill(-Infinity);

  for (let i = 0; i < nVerts; i++) {
    if (ehCosteira && !bordaTemMuralha[i]) continue;
    const a = verticesMundo[i];
    const b = verticesMundo[(i + 1) % nVerts];
    const comp = Math.hypot(b.x - a.x, b.z - a.z);
    // Segmentos horizontais em degraus (~2,6 tiles) ficam limpos, retos e com ameias nítidas
    const nSeg = Math.max(2, Math.ceil(comp / 2.6));
    const ehArestaPortao = i === idxPortao;
    const yawSeg = Math.atan2(-(b.z - a.z), b.x - a.x);

    for (let k = 0; k < nSeg; k++) {
      const t0 = k / nSeg;
      const t1 = (k + 1) / nSeg;
      const tm = (k + 0.5) / nSeg;
      const ax = a.x + (b.x - a.x) * t0;
      const az = a.z + (b.z - a.z) * t0;
      const bx = a.x + (b.x - a.x) * t1;
      const bz = a.z + (b.z - a.z) * t1;
      const mx = a.x + (b.x - a.x) * tm;
      const mz = a.z + (b.z - a.z) * tm;
      const sl = comp / nSeg;

      const distPortao = Math.hypot(mx - portaoMx, mz - portaoMz);
      if (ehArestaPortao && distPortao < portao.largura * 0.5 + 1.2) {
        continue;
      }

      if (ehSegmentoNoMarCosteiro(ax, az, bx, bz, mx, mz)) {
        continue;
      }

      const yA = amostrarAlturaNivelada(ax, az);
      const yB = amostrarAlturaNivelada(bx, bz);
      const yM = amostrarAlturaNivelada(mx, mz);
      const yAExt = amostrarAltura(ax, az);
      const yBExt = amostrarAltura(bx, bz);
      const yMin = Math.min(yA, yB, yM, yAExt, yBExt);
      const yMax = Math.max(
        yA,
        yB,
        yM,
        Math.min(yAExt, yA + 3.0),
        Math.min(yBExt, yB + 3.0),
      );

      // Nivelamento vertical em degraus de 0,5 m (2 tijolos) — ZERO inclinação Z!
      const yTopo = Math.ceil((yMax + TOPO_MURALHA) * 2) / 2;
      // Fundação profunda até 16 m abaixo do ponto mais baixo (nem em penhasco de montanha ou leito de rio flutua!)
      const yFundo = yMin - 16.0;
      const sobreAgua = amostrarAgua(mx, mz) || amostrarAgua(ax, az) || amostrarAgua(bx, bz);

      if (k === 0 && yTopo > topoMaxPorVertice[i]) topoMaxPorVertice[i] = yTopo;
      if (k === nSeg - 1 && yTopo > topoMaxPorVertice[(i + 1) % nVerts]) {
        topoMaxPorVertice[(i + 1) % nVerts] = yTopo;
      }

      segmentosMuralha.push({
        ax,
        az,
        bx,
        bz,
        mx,
        mz,
        yA,
        yB,
        yBase: (yA + yB) * 0.5,
        yTopo,
        yFundo,
        comprimento: sl,
        yaw: yawSeg,
        inclinacao: 0, // SEMPRE estritamente vertical
        sobreAgua,
        ehPortao: false,
      });
    }
  }

  for (let i = 0; i < nVerts; i++) {
    const a = verticesMundo[i];
    if (ehCosteira) {
      // Só ergue torres nos vértices que conectam pelo menos um trecho real de muralha em terra
      if (topoMaxPorVertice[i] === -Infinity) continue;
    }
    const yBase = amostrarAlturaNivelada(a.x, a.z);
    const yExt = amostrarAltura(a.x, a.z);
    const yTopoMuro = topoMaxPorVertice[i] > -Infinity ? topoMaxPorVertice[i] : yBase + TOPO_MURALHA;
    const yTopo = Math.max(yBase + TOPO_MURALHA + 2.2, yTopoMuro + 2.0);
    torres.push({
      mundoX: a.x,
      mundoZ: a.z,
      yBase,
      yTopo,
      yFundo: Math.min(yBase, yExt) - 14.0,
      raio: i % 3 === 0 ? 2.15 : 1.85,
      ehPortao: false,
    });
  }

  // Torres flanqueando o portão principal (sempre bem alinhadas acima da viga do portão)
  const dirX = Math.cos(yawPortao);
  const dirZ = Math.sin(yawPortao);
  const topoPortao = Math.ceil((portao.yBase + TOPO_MURALHA + 1.0) * 2) / 2;
  for (const s of [-1, 1]) {
    const tx = portaoMx + dirX * s * (portao.largura * 0.5 + 1.0);
    const tz = portaoMz + dirZ * s * (portao.largura * 0.5 + 1.0);
    const yBase = amostrarAlturaNivelada(tx, tz);
    const yExt = amostrarAltura(tx, tz);
    torres.push({
      mundoX: tx,
      mundoZ: tz,
      yBase,
      yTopo: Math.max(yBase + TOPO_MURALHA + 2.4, topoPortao + 2.2),
      yFundo: Math.min(yBase, yExt) - 14.0,
      raio: 2.05,
      ehPortao: true,
    });
  }

  // 7. Pontes perpendiculares cruzando o rio de margem a margem (NUNCA seguindo o curso do rio)
  for (const cr of cruzamentosRioEstrada) {
    tentarPontesNoEixo(cr.ax, cr.az, cr.bx, cr.bz, cr.largura, 7.5);
  }
  if (praca) {
    tentarPontesNoEixo(portaoMx, portaoMz, praca.mundoX, praca.mundoZ, 3.4, 9.0);
  }
  if (casarao && praca) {
    tentarPontesNoEixo(praca.mundoX, praca.mundoZ, casarao.mundoX, casarao.mundoZ, 3.2, 9.0);
  }
  if (loja && praca) {
    tentarPontesNoEixo(praca.mundoX, praca.mundoZ, loja.mundoX, loja.mundoZ, 3.0, 9.0);
  }
  // Varredura em grade interna para encontrar trechos de rio dentro da cidade (apenas cidades não costeiras)
  if (!ehCosteira) {
    const candidatosRio: Array<{ wx: number; wz: number; dist: number }> = [];
    const rLim = info.raioMedio * 0.78;
    for (let lz = -rLim; lz <= rLim; lz += 5.0) {
      for (let lx = -rLim; lx <= rLim; lx += 5.0) {
        const [wx, wz] = localParaMundo(lx, lz);
        if (!amostrarAgua(wx, wz)) continue;
        if (!pontoNoPoligono(wx, wz, verticesMundo)) continue;
        candidatosRio.push({ wx, wz, dist: Math.hypot(wx - info.mundoX, wz - info.mundoZ) });
      }
    }
    candidatosRio.sort((a, b) => a.dist - b.dist);
    for (let i = 0; i < candidatosRio.length && pontes.length < 5; i++) {
      tentarPontePerpendicularEm(candidatosRio[i].wx, candidatosRio[i].wz, 3.2, 12.5);
    }
  }

  // 7b. Portos de madeira (cais + trapiches) e Navios Médios para a 5ª cidade costeira
  const piersPorto: PierMadeiraCidade[] = [];
  const navios: NavioPlanejadoCidade[] = [];
  if (ehCosteira) {
    const caisCentroT = tCostaCentro + 0.5;
    const caisMeioComp = 17.5;
    const caisAx = info.mundoX + marX * caisCentroT - tanMarX * caisMeioComp;
    const caisAz = info.mundoZ + marZ * caisCentroT - tanMarZ * caisMeioComp;
    const caisBx = info.mundoX + marX * caisCentroT + tanMarX * caisMeioComp;
    const caisBz = info.mundoZ + marZ * caisCentroT + tanMarZ * caisMeioComp;
    const caisCx = (caisAx + caisBx) * 0.5;
    const caisCz = (caisAz + caisBz) * 0.5;
    const hCostaCais = amostrarAlturaNivelada(
      info.mundoX + marX * Math.max(-8, tCostaCentro - 2.0),
      info.mundoZ + marZ * Math.max(-8, tCostaCentro - 2.0),
    );
    const yDeckPorto = Math.max(ALTURA_AGUA_MAR + 1.05, Math.min(ALTURA_AGUA_MAR + 2.2, hCostaCais + 0.25));
    let yFundoCais = ALTURA_AGUA_MAR - 2.5;
    for (let f = 0; f <= 6; f++) {
      const s = f / 6;
      const hx = caisAx + (caisBx - caisAx) * s;
      const hz = caisAz + (caisBz - caisAz) * s;
      const h = amostrarAltura(hx, hz);
      if (h < yFundoCais) yFundoCais = h;
    }
    piersPorto.push({
      inicioX: caisAx,
      inicioZ: caisAz,
      fimX: caisBx,
      fimZ: caisBz,
      centroX: caisCx,
      centroZ: caisCz,
      dirX: tanMarX,
      dirZ: tanMarZ,
      comprimento: caisMeioComp * 2,
      largura: 3.6,
      yaw: Math.atan2(-tanMarZ, tanMarX),
      yDeck: yDeckPorto,
      ySoloInicio: hCostaCais,
      yFundoAgua: yFundoCais,
      ehPierMar: false,
      degrausEntrada: Math.max(0, Math.min(6, Math.ceil((yDeckPorto - hCostaCais) / 0.22))),
    });

    // 3 trapiches de madeira avançando da orla/cais para dentro do mar
    for (const latOff of [-13.5, 0.0, 13.5]) {
      const baseX = info.mundoX + tanMarX * latOff;
      const baseZ = info.mundoZ + tanMarZ * latOff;
      const tLocal = encontrarCostaAoLongo(baseX, baseZ);
      const tInicio = Math.min(tLocal - 1.5, caisCentroT);
      const compPier = latOff === 0 ? 29.0 : 24.5;
      const largPier = latOff === 0 ? 4.2 : 3.4;
      const tFim = tInicio + compPier;
      const pIniX = baseX + marX * tInicio;
      const pIniZ = baseZ + marZ * tInicio;
      const pFimX = baseX + marX * tFim;
      const pFimZ = baseZ + marZ * tFim;

      // Confirma que a metade externa do trapiche entra em água real do mar
      let pontosAgua = 0;
      let yFundoPier = ALTURA_AGUA_MAR - 2.0;
      for (const frac of [0.45, 0.65, 0.85, 1.0]) {
        const sx = pIniX + (pFimX - pIniX) * frac;
        const sz = pIniZ + (pFimZ - pIniZ) * frac;
        if (amostrarAgua(sx, sz)) pontosAgua++;
        const hf = amostrarAltura(sx, sz);
        if (hf < yFundoPier) yFundoPier = hf;
      }
      if (pontosAgua < 2) continue;

      const ySolo = amostrarAlturaNivelada(pIniX, pIniZ);
      piersPorto.push({
        inicioX: pIniX,
        inicioZ: pIniZ,
        fimX: pFimX,
        fimZ: pFimZ,
        centroX: (pIniX + pFimX) * 0.5,
        centroZ: (pIniZ + pFimZ) * 0.5,
        dirX: marX,
        dirZ: marZ,
        comprimento: compPier,
        largura: largPier,
        yaw: Math.atan2(-marZ, marX),
        yDeck: yDeckPorto,
        ySoloInicio: ySolo,
        yFundoAgua: yFundoPier,
        ehPierMar: true,
        degrausEntrada: Math.max(0, Math.min(6, Math.ceil((yDeckPorto - ySolo) / 0.22))),
      });
    }

    const areaNavioLimpaNaAgua = (mx: number, mz: number, yawN: number): boolean => {
      const fx = Math.sin(yawN);
      const fz = Math.cos(yawN);
      const lx = fz;
      const lz = -fx;
      for (const dLong of [-7.5, 0, 7.5]) {
        for (const dLat of [-2.0, 0, 2.0]) {
          if (!amostrarAgua(mx + fx * dLong + lx * dLat, mz + fz * dLong + lz * dLat)) {
            return false;
          }
        }
      }
      return true;
    };

    const longeDePiers = (mx: number, mz: number, folga: number): boolean => {
      for (let i = 0; i < piersPorto.length; i++) {
        const pr = piersPorto[i];
        const d = distanciaPontoSegmento2D(mx, mz, pr.inicioX, pr.inicioZ, pr.fimX, pr.fimZ);
        if (d < pr.largura * 0.5 + folga) return false;
      }
      return true;
    };

    // Navios médios atracados paralelos aos trapiches de madeira do porto
    const piersMar = piersPorto.filter((p) => p.ehPierMar);
    let atracados = 0;
    for (let pi = 0; pi < piersMar.length && atracados < 2; pi++) {
      const pier = piersMar[pi];
      const latPierX = -pier.dirZ;
      const latPierZ = pier.dirX;
      const distLateral = pier.largura * 0.5 + LARGURA_NAVIO_MEDIO * 0.5 + 1.15;
      const along = Math.max(11.0, pier.comprimento * 0.58);
      const basePosX = pier.inicioX + pier.dirX * along;
      const basePosZ = pier.inicioZ + pier.dirZ * along;
      const lados = pi % 2 === 0 ? [1, -1] : [-1, 1];
      for (const side of lados) {
        const nx = basePosX + latPierX * side * distLateral;
        const nz = basePosZ + latPierZ * side * distLateral;
        const yawNavio =
          atracados % 2 === 0
            ? Math.atan2(pier.dirX, pier.dirZ)
            : Math.atan2(-pier.dirX, -pier.dirZ);
        if (!areaNavioLimpaNaAgua(nx, nz, yawNavio)) continue;
        if (navios.some((nv) => Math.hypot(nv.mundoX - nx, nv.mundoZ - nz) < 11.0)) continue;
        navios.push({
          mundoX: nx,
          mundoZ: nz,
          yaw: yawNavio,
          atracado: true,
          fase: (atracados + 1) * 1.37,
        });
        atracados++;
        break;
      }
    }

    // Navios médios ancorados/navegando nas águas próximas à cidade costeira
    const candidatosMar: Array<[number, number, number]> = [
      [54, -28, 0.35],
      [66, 26, -0.55],
      [82, -6, 0.92],
      [62, -46, -0.25],
      [74, 44, 0.65],
      [94, 14, -0.85],
    ];
    let noMar = 0;
    for (let i = 0; i < candidatosMar.length && noMar < 3; i++) {
      const [dMar, dTan, deltaYaw] = candidatosMar[i];
      const wx = info.mundoX + marX * (tCostaCentro + dMar) + tanMarX * dTan;
      const wz = info.mundoZ + marZ * (tCostaCentro + dMar) + tanMarZ * dTan;
      const yawNavio = Math.atan2(marX, marZ) + deltaYaw;
      if (!areaNavioLimpaNaAgua(wx, wz, yawNavio)) continue;
      if (!longeDePiers(wx, wz, 14.0)) continue;
      if (navios.some((nv) => Math.hypot(nv.mundoX - wx, nv.mundoZ - wz) < 22.0)) continue;
      navios.push({
        mundoX: wx,
        mundoZ: wz,
        yaw: yawNavio,
        atracado: false,
        fase: (noMar + 3) * 1.91,
      });
      noMar++;
    }
  }

  const estaNaEstrada = (wx: number, wz: number, folga = 0): boolean => {
    const cx0 = Math.floor(wx - grade.origemX - folga);
    const cx1 = Math.floor(wx - grade.origemX + folga);
    const cz0 = Math.floor(wz - grade.origemZ - folga);
    const cz1 = Math.floor(wz - grade.origemZ + folga);
    for (let cz = cz0; cz <= cz1; cz++) {
      if (cz < 0 || cz >= grade.altura) continue;
      for (let cx = cx0; cx <= cx1; cx++) {
        if (cx < 0 || cx >= grade.largura) continue;
        if (mascaraEstrada[cz * grade.largura + cx] > 0) return true;
      }
    }
    return false;
  };

  const estaEmPonteOuEscada = (wx: number, wz: number, folga = 1.1): boolean => {
    for (let i = 0; i < pontes.length; i++) {
      const p = pontes[i];
      const dA = p.escadaA.numDegraus * PROF_DEGRAU_PONTE;
      const dB = p.escadaB.numDegraus * PROF_DEGRAU_PONTE;
      const x0 = p.escadaA.inicioX + p.escadaA.dirX * dA;
      const z0 = p.escadaA.inicioZ + p.escadaA.dirZ * dA;
      const x1 = p.escadaB.inicioX + p.escadaB.dirX * dB;
      const z1 = p.escadaB.inicioZ + p.escadaB.dirZ * dB;
      if (distanciaPontoSegmento2D(wx, wz, x0, z0, x1, z1) <= p.largura * 0.5 + folga) {
        return true;
      }
    }
    return false;
  };

  const estaEmPierPorto = (wx: number, wz: number, folga = 1.0): boolean => {
    for (let i = 0; i < piersPorto.length; i++) {
      const pr = piersPorto[i];
      if (distanciaPontoSegmento2D(wx, wz, pr.inicioX, pr.inicioZ, pr.fimX, pr.fimZ) <= pr.largura * 0.5 + folga) {
        return true;
      }
    }
    return false;
  };

  // 8. Lampiões acolhedores (portão, praça, loja, castelo, ao longo da estrada principal e nos platôs extras)
  const lampioes: LampiaoCidade[] = [];
  const tentarLampiao = (wx: number, wz: number, evitarEstrada = false): void => {
    if (!discoSeco(wx, wz, 0.4, amostrarAgua)) return;
    if (estaEmPonteOuEscada(wx, wz, 0.9)) return;
    if (estaEmPierPorto(wx, wz, 0.9)) return;
    if (evitarEstrada && estaNaEstrada(wx, wz, 0.35)) return;
    if (lampioes.some((l) => Math.hypot(l.mundoX - wx, l.mundoZ - wz) < 4.5)) return;
    lampioes.push({ mundoX: wx, mundoZ: wz, yBase: amostrarAlturaNivelada(wx, wz) });
  };
  for (const s of [-1, 1]) {
    tentarLampiao(portaoMx + dirX * s * 3.1 - dirZ * 3.0, portaoMz + dirZ * s * 3.1 + dirX * 3.0);
  }
  if (praca) {
    tentarLampiao(praca.mundoX + 4.8, praca.mundoZ + 2.2);
    tentarLampiao(praca.mundoX - 4.8, praca.mundoZ + 2.2);
  }
  if (loja) {
    tentarLampiao(loja.mundoX + Math.sin(loja.yaw) * 3.4, loja.mundoZ + Math.cos(loja.yaw) * 3.4);
  }
  if (casarao) {
    tentarLampiao(casarao.mundoX + Math.sin(casarao.yaw) * 5.8 + 3.0, casarao.mundoZ + Math.cos(casarao.yaw) * 5.8);
    tentarLampiao(casarao.mundoX + Math.sin(casarao.yaw) * 5.8 - 3.0, casarao.mundoZ + Math.cos(casarao.yaw) * 5.8);
    // Lanternas nos 4 cantos do grande platô do castelo
    const plCastelo = platos.find((p) => p.tipo === 'castelo');
    if (plCastelo) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          tentarLampiao(
            plCastelo.mundoX + sx * (plCastelo.meioX - 0.8),
            plCastelo.mundoZ + sz * (plCastelo.meioZ - 0.8),
          );
        }
      }
    }
  }
  // Lampiões ao longo das bordas da estrada principal
  for (let i = 0; i < estradas.length && lampioes.length < 24; i += 14) {
    const st = estradas[i];
    if (!st.principal) continue;
    for (const [ox, oz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
      if (!estaNaEstrada(st.gx + ox, st.gz + oz, 0.2)) {
        tentarLampiao(st.gx + ox, st.gz + oz, true);
        break;
      }
    }
  }
  for (const ex of extrasLista) {
    if (lampioes.length >= 28) break;
    tentarLampiao(ex.mundoX + ex.meioX - 1.2, ex.mundoZ + ex.meioZ - 1.2, true);
  }

  // 9. Árvores decorativas nos pátios internos e cantos dos platôs extras (NUNCA sobre a estrada ou ponte!)
  const arvores: ArvoreCidade[] = [];
  for (const ex of extrasLista) {
    const ax = ex.mundoX - ex.meioX + 1.5;
    const az = ex.mundoZ - ex.meioZ + 1.5;
    if (
      discoSeco(ax, az, 1.0, amostrarAgua) &&
      !estaNaEstrada(ax, az, 1.2) &&
      !estaEmPonteOuEscada(ax, az, 1.2) &&
      !estaEmPierPorto(ax, az, 1.2)
    ) {
      arvores.push({
        mundoX: ax,
        mundoZ: az,
        yBase: amostrarAlturaNivelada(ax, az),
        escala: 0.78 + rnd() * 0.3,
      });
      ocupados.push({ x: ax, z: az, r: 1.4 });
    }
  }
  for (let t = 0; t < 110 && arvores.length < 16; t++) {
    const ang = rnd() * Math.PI * 2;
    const r = (0.28 + rnd() * 0.58) * info.raioMedio;
    const [wx, wz] = localParaMundo(Math.cos(ang) * r, Math.sin(ang) * r);
    if (!cabeLivre(wx, wz, 1.3, 3.6)) continue;
    if (estaNaEstrada(wx, wz, 1.2)) continue;
    if (estaEmPonteOuEscada(wx, wz, 1.2)) continue;
    if (estaEmPierPorto(wx, wz, 1.2)) continue;
    arvores.push({
      mundoX: wx,
      mundoZ: wz,
      yBase: amostrarAlturaNivelada(wx, wz),
      escala: 0.72 + rnd() * 0.35,
    });
    ocupados.push({ x: wx, z: wz, r: 1.4 });
  }

  return {
    verticesMundo,
    casas,
    loja,
    casarao,
    praca,
    portao,
    segmentosMuralha,
    torres,
    pontes,
    piersPorto,
    navios,
    ehCosteira,
    direcaoMar: { x: marX, z: marZ },
    lampioes,
    arvores,
    platos,
    estradas,
    faixasEstrada,
    pontoAcessoPortao,
    zonasAplanamento,
    zonaNivelada,
  };
}

/** Cria uma textura pixel-art procedural para partes da cidade casada ao bioma. */
function criarTexturaPixel(
  corBase: [number, number, number],
  variacao: number,
  padrao: Parameters<typeof preencherPixelsTexturaVila>[4],
  lado = 32,
  seedExtra = 0,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = lado;
  canvas.height = lado;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(lado, lado);
    preencherPixelsTexturaVila(img.data, lado, corBase, variacao, padrao, seedExtra);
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

/** Cria placa "Loja" desenhada em canvas. */
function criarTexturaPlacaLoja(paleta: PaletaVilaBioma): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = `rgb(${Math.max(20, paleta.madeira[0] - 42)},${Math.max(15, paleta.madeira[1] - 32)},${Math.max(10, paleta.madeira[2] - 24)})`;
    g.fillRect(0, 0, 256, 96);
    g.strokeStyle = '#d4a246';
    g.lineWidth = 8;
    g.strokeRect(6, 6, 244, 84);
    g.fillStyle = '#fff1c1';
    g.font = 'bold 54px serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('Loja', 128, 52);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function deslocarCor(rgb: [number, number, number], dr: number, dg: number, db: number): [number, number, number] {
  const cl = (v: number) => Math.max(24, Math.min(242, Math.round(v)));
  return [cl(rgb[0] + dr), cl(rgb[1] + dg), cl(rgb[2] + db)];
}

/**
 * Gerencia a geometria 3D mesclada, colisões, zonas de exclusão e luzes noturnas
 * de uma das 3 cidades muradas únicas do mundo.
 */
export class CidadeMurada {
  readonly grupo = new THREE.Group();
  ativa = false;
  cidadeId = '';
  nome = '';
  centroX = 0;
  centroZ = 0;

  private texturas: THREE.Texture[] = [];
  private materiais: THREE.Material[] = [];
  private geometrias: THREE.BufferGeometry[] = [];
  private matJanela: THREE.MeshBasicMaterial | null = null;
  private matChama: THREE.MeshBasicMaterial | null = null;
  private ehDesabitada = false;
  private pontosLuz: Array<{ x: number; y: number; z: number }> = [];
  private intensidadeLuzAtual = 0;
  private cilindrosColisao: CilindroColisao3D[] = [];
  private zonasConstrucao: ZonaExclusaoConstrucao[] = [];
  private assetsNavio: PacoteAssetsNavioMedio | null = null;
  private naviosPorto: InstanciaNavioRender[] = [];

  construir(
    info: InfoCidadeMapa,
    plano: PlanoCidadeMurada,
    offsetCenaX: number,
    offsetCenaZ: number,
    usarSombras: boolean,
  ): void {
    this.limpar();
    this.ativa = true;
    this.cidadeId = info.cidadeId;
    this.nome = info.nome;
    this.ehDesabitada = Boolean(info.ehDesabitada || info.arquetipo === 'desabitada');
    this.centroX = info.mundoX + offsetCenaX;
    this.centroZ = info.mundoZ + offsetCenaZ;

    const paleta = obterPaletaVilaBioma(info.biomaId);
    const seedTex = (info.semear % 97) + 1;

    const regTex = (t: THREE.CanvasTexture) => {
      this.texturas.push(t);
      return t;
    };
    const regMat = <T extends THREE.Material>(m: T): T => {
      this.materiais.push(m);
      return m;
    };

    const tParede = regTex(criarTexturaPixel(paleta.parede, paleta.paredeVar, paleta.paredePadrao, 32, seedTex));
    const tMadeira = regTex(criarTexturaPixel(paleta.madeira, paleta.madeiraVar, 'tabua', 32, seedTex + 3));
    const tTelha = regTex(criarTexturaPixel(paleta.telhado, paleta.telhadoVar, paleta.telhadoPadrao, 32, seedTex + 5));
    const tTelha2 = regTex(
      criarTexturaPixel(
        deslocarCor(paleta.telhado, -42, 18, 56),
        paleta.telhadoVar,
        paleta.telhadoPadrao === 'neve' ? 'ardosia' : paleta.telhadoPadrao,
        32,
        seedTex + 11,
      ),
    );
    const tPedra = regTex(criarTexturaPixel(paleta.pedra, paleta.pedraVar, 'pedra', 32, seedTex + 7));
    const tMuro = regTex(criarTexturaPixel(deslocarCor(paleta.pedra, 10, 6, -4), paleta.pedraVar, 'pedra', 32, seedTex + 13));
    const tEstradaPrincipal = regTex(criarTexturaPixel(deslocarCor(paleta.pedra, 28, 20, 4), Math.max(8, paleta.pedraVar * 0.8), 'pedra', 32, seedTex + 17));
    const tEstrada = regTex(criarTexturaPixel(deslocarCor(paleta.pedra, 14, 10, -4), Math.max(8, paleta.pedraVar * 0.9), 'pedra', 32, seedTex + 19));
    const tPlaca = regTex(criarTexturaPlacaLoja(paleta));

    const matStd = (map: THREE.Texture | null, extra: THREE.MeshStandardMaterialParameters = {}) =>
      regMat(
        new THREE.MeshStandardMaterial({
          map,
          roughness: 0.92,
          metalness: 0,
          flatShading: true,
          ...extra,
        }),
      );

    const mParede = matStd(tParede);
    const mMadeira = matStd(tMadeira);
    const mTelha = matStd(tTelha);
    const mTelha2 = matStd(tTelha2);
    const mPedra = matStd(tPedra);
    const mMuro = matStd(tMuro);
    const mEstradaPrincipal = matStd(tEstradaPrincipal, { roughness: 0.95 });
    const mEstrada = matStd(tEstrada, { roughness: 0.96 });
    const mPorta = matStd(null, { color: paleta.portaHex, roughness: 0.85 });
    const mFolha = matStd(null, { color: info.biomaId === 'floresta_outonal' ? 0xc05e28 : info.biomaId === 'floresta_nevada' ? 0xd0e2ec : 0x4c7f3b });
    const mPano = matStd(null, { color: 0xb8463a, roughness: 0.96 });
    const mPano2 = matStd(null, { color: 0xd6aa46, roughness: 0.96 });
    const mPlaca = matStd(tPlaca, { roughness: 0.8 });
    const mAgua = regMat(new THREE.MeshBasicMaterial({ color: 0x3b86b8 }));
    let mJanelaConstrucao: THREE.Material;
    let mChamaConstrucao: THREE.Material;
    if (this.ehDesabitada) {
      // Cidade assombrada: nenhuma luz acesa — vidros e lampiões apagados reagem normalmente à escuridão
      this.matJanela = null;
      this.matChama = null;
      mJanelaConstrucao = matStd(null, { color: 0x161b22, roughness: 0.94 });
      mChamaConstrucao = matStd(null, { color: 0x1c2026, roughness: 0.92 });
    } else {
      this.matJanela = regMat(new THREE.MeshBasicMaterial({ color: 0x6f8fa8 }));
      this.matChama = regMat(new THREE.MeshBasicMaterial({ color: 0xffb347 }));
      mJanelaConstrucao = this.matJanela;
      mChamaConstrucao = this.matChama;
    }

    const balde = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const addGeo = (
      mat: THREE.Material,
      geo: THREE.BufferGeometry,
      wx: number,
      wy: number,
      wz: number,
      ry = 0,
      rz = 0,
    ): void => {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      geo.dispose();
      // Garante presença de position, normal e uv para mergeGeometries não falhar
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      if (!g.getAttribute('uv')) {
        const count = g.getAttribute('position').count;
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
      }
      if (rz !== 0) g.rotateZ(rz);
      if (ry !== 0) g.rotateY(ry);
      g.translate(wx + offsetCenaX, wy, wz + offsetCenaZ);
      let arr = balde.get(mat);
      if (!arr) {
        arr = [];
        balde.set(mat, arr);
      }
      arr.push(g);
    };

    const caixa = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
    const hex = (rt: number, rb: number, h: number, s = 6) => new THREE.CylinderGeometry(rt, rb, h, s);

    // 1. Casas hexagonais (cada uma com fundação funda de pedra para não flutuar nas bordas inclinadas!)
    for (const c of plano.casas) {
      const y = c.altura;
      const r = Math.PI / 6;
      const extra = c.alta ? 2.2 : 0;
      const cosY = Math.cos(c.yaw);
      const sinY = Math.sin(c.yaw);
      const local = (lx: number, lz: number): [number, number] => [
        c.mundoX + lx * cosY + lz * sinY,
        c.mundoZ - lx * sinY + lz * cosY,
      ];
      const p = (m: THREE.Material, g: THREE.BufferGeometry, lx: number, ly: number, lz: number, ry = 0) => {
        const [px, pz] = local(lx, lz);
        addGeo(m, g, px, y + ly, pz, c.yaw + ry);
      };

      // Base de pedra estendida 3.5 tiles para baixo para selar qualquer encosta
      p(mPedra, hex(2.35, 2.75, 4.0), 0, -1.95, 0, r);
      p(mParede, hex(2.15, 2.25, 2.6), 0, 1.3, 0, r);
      if (c.alta) {
        p(mMadeira, hex(2.4, 2.4, 0.22), 0, 2.65, 0, r);
        p(mParede, hex(2.15, 2.15, 2.2), 0, 3.7, 0, r);
      }
      p(c.telhaAlt ? mTelha2 : mTelha, hex(0.18, 2.85, 1.9), 0, 3.45 + extra, 0, r);
      p(mPedra, hex(0.26, 0.3, 1.25), 0.95, 3.6 + extra, -0.5);
      p(mPorta, caixa(0.85, 1.45, 0.16), 0, 0.72, 1.92);
      for (const s of [-1, 1]) {
        const a = (s * Math.PI) / 3;
        p(mJanelaConstrucao, caixa(0.52, 0.52, 0.12), Math.sin(a) * 1.92, 1.55, Math.cos(a) * 1.92, a);
        if (c.alta) {
          p(mJanelaConstrucao, caixa(0.52, 0.52, 0.12), Math.sin(a) * 1.88, 3.8, Math.cos(a) * 1.88, a);
        }
      }

      this.cilindrosColisao.push({
        x: c.mundoX + offsetCenaX,
        z: c.mundoZ + offsetCenaZ,
        yBase: y - 1,
        raio: 2.35,
        altura: 5.5 + extra,
      });
      this.zonasConstrucao.push(criarZonaCirculo(c.mundoX + offsetCenaX, c.mundoZ + offsetCenaZ, 3.5));
    }

    // 2. Loja oca com balcão e placa "Loja"
    if (plano.loja) {
      const lj = plano.loja;
      const y = lj.altura;
      const cosY = Math.cos(lj.yaw);
      const sinY = Math.sin(lj.yaw);
      const p = (m: THREE.Material, g: THREE.BufferGeometry, lx: number, ly: number, lz: number, ry = 0) => {
        addGeo(
          m,
          g,
          lj.mundoX + lx * cosY + lz * sinY,
          y + ly,
          lj.mundoZ - lx * sinY + lz * cosY,
          lj.yaw + ry,
        );
      };
      p(mPedra, caixa(4.8, 3.0, 4.2), 0, -1.5, 0);
      p(mMadeira, caixa(4.4, 0.14, 3.8), 0, 0.06, 0);
      p(mParede, caixa(4.4, 2.65, 0.24), 0, 1.35, -1.8);
      for (const s of [-1, 1]) {
        p(mParede, caixa(0.24, 2.65, 3.6), s * 2.08, 1.35, 0);
        p(mMadeira, caixa(0.3, 2.7, 0.3), s * 2.05, 1.35, 1.75);
      }
      p(mMadeira, caixa(3.8, 1.0, 0.45), 0, 0.55, 1.5);
      p(mParede, caixa(4.4, 0.6, 0.24), 0, 2.4, 1.78);
      p(mTelha, hex(0.2, 3.5, 1.8, 4), 0, 3.55, 0, Math.PI / 4);
      p(mPlaca, new THREE.PlaneGeometry(1.8, 0.68), 0, 2.5, 1.93);

      this.cilindrosColisao.push({
        x: lj.mundoX + offsetCenaX,
        z: lj.mundoZ + offsetCenaZ,
        yBase: y - 1,
        raio: 2.5,
        altura: 4.5,
      });
      this.zonasConstrucao.push(criarZonaCirculo(lj.mundoX + offsetCenaX, lj.mundoZ + offsetCenaZ, 3.8));
    }

    // 3. Casarão do Senhor com 2 torres laterais e flâmulas
    if (plano.casarao) {
      const cs = plano.casarao;
      const y = cs.altura;
      const cosY = Math.cos(cs.yaw);
      const sinY = Math.sin(cs.yaw);
      const p = (m: THREE.Material, g: THREE.BufferGeometry, lx: number, ly: number, lz: number) => {
        addGeo(
          m,
          g,
          cs.mundoX + lx * cosY + lz * sinY,
          y + ly,
          cs.mundoZ - lx * sinY + lz * cosY,
          cs.yaw,
        );
      };
      // Fundação profunda para encosta de montanha
      p(mPedra, caixa(10.6, 5.2, 6.6), 0, -2.55, 0);
      p(mPedra, caixa(10.0, 2.6, 6.0), 0, 1.3, 0);
      p(mParede, caixa(9.6, 2.4, 5.6), 0, 3.8, 0);
      p(mMadeira, caixa(10.1, 0.22, 6.1), 0, 2.65, 0);
      const telhCas = hex(0.2, 4.6, 2.8, 4);
      telhCas.rotateY(Math.PI / 4);
      telhCas.scale(1.6, 1, 1);
      p(mTelha2, telhCas, 0, 6.35, 0);
      p(mPorta, caixa(1.6, 2.0, 0.16), 0, 1.0, 3.02);
      for (const i of [-3.4, -1.7, 1.7, 3.4]) {
        p(mJanelaConstrucao, caixa(0.6, 0.7, 0.12), i, 3.9, 2.83);
        p(mJanelaConstrucao, caixa(0.5, 0.6, 0.12), i, 1.5, 3.02);
      }
      for (const s of [-1, 1]) {
        p(mMuro, hex(1.4, 1.65, 11.0), s * 5.3, 1.5, 1.5);
        p(mTelha2, hex(0.05, 1.85, 2.4), s * 5.3, 8.2, 1.5);
        p(mPano, caixa(0.9, 2.2, 0.1), s * 2.6, 3.7, 2.9);
        this.cilindrosColisao.push({
          x: cs.mundoX + s * 5.3 * cosY + 1.5 * sinY + offsetCenaX,
          z: cs.mundoZ - s * 5.3 * sinY + 1.5 * cosY + offsetCenaZ,
          yBase: y - 1,
          raio: 1.6,
          altura: 8.5,
        });
      }
      for (const s of [-3, 0, 3]) {
        this.cilindrosColisao.push({
          x: cs.mundoX + s * cosY + offsetCenaX,
          z: cs.mundoZ - s * sinY + offsetCenaZ,
          yBase: y - 1,
          raio: 3.1,
          altura: 7.5,
        });
      }
      this.zonasConstrucao.push(criarZonaCirculo(cs.mundoX + offsetCenaX, cs.mundoZ + offsetCenaZ, 6.8));
    }

    // 4. Praça: poço hexagonal + 3 barracas coloridas
    if (plano.praca) {
      const pr = plano.praca;
      const y = pr.altura;
      const cosY = Math.cos(pr.yaw);
      const sinY = Math.sin(pr.yaw);
      const p = (m: THREE.Material, g: THREE.BufferGeometry, lx: number, ly: number, lz: number) => {
        addGeo(
          m,
          g,
          pr.mundoX + lx * cosY + lz * sinY,
          y + ly,
          pr.mundoZ - lx * sinY + lz * cosY,
          pr.yaw,
        );
      };
      p(mPedra, hex(0.95, 1.15, 2.2), 0, -0.25, 0);
      p(mAgua, hex(0.75, 0.75, 0.08), 0, 0.83, 0);
      for (const s of [-1, 1]) {
        p(mMadeira, hex(0.08, 0.09, 2.2), s * 0.82, 1.1, 0);
      }
      p(mTelha, hex(0.25, 1.35, 0.8), 0, 2.45, 0);
      this.cilindrosColisao.push({
        x: pr.mundoX + offsetCenaX,
        z: pr.mundoZ + offsetCenaZ,
        yBase: y - 1,
        raio: 1.15,
        altura: 3.0,
      });

      const barracas: Array<[number, number, THREE.Material]> = [
        [-3.4, -2.6, mPano],
        [3.4, -2.6, mPano2],
        [0, -4.2, mPano],
      ];
      for (const [bx, bz, mp] of barracas) {
        p(mMadeira, caixa(2.0, 0.9, 1.0), bx, 0.45, bz);
        for (const s of [-1, 1]) {
          p(mMadeira, caixa(0.12, 2.1, 0.12), bx + s * 0.95, 1.05, bz);
        }
        p(mp, caixa(2.3, 0.16, 1.5), bx, 2.15, bz);
        this.cilindrosColisao.push({
          x: pr.mundoX + bx * cosY + bz * sinY + offsetCenaX,
          z: pr.mundoZ - bx * sinY + bz * cosY + offsetCenaZ,
          yBase: y - 1,
          raio: 1.0,
          altura: 2.5,
        });
      }
      this.zonasConstrucao.push(criarZonaCirculo(pr.mundoX + offsetCenaX, pr.mundoZ + offsetCenaZ, 5.2));
    }

    // 5. Muralhas ESTRITAMENTE VERTICAIS niveladas em degraus horizontais (zero inclinação Z e sem vãos sobre rios!)
    for (const seg of plano.segmentosMuralha) {
      const compMesh = seg.comprimento + 0.34;
      const yTopo = seg.yTopo;
      const yFundo = seg.yFundo;
      // Corpo 100% sólido e vertical indo de yFundo até yTopo (inclusive onde o rio cruza — sem arcos abertos!)
      const hCorpo = Math.max(4.0, yTopo - yFundo);
      addGeo(mMuro, caixa(compMesh, hCorpo, 1.4), seg.mx, (yTopo + yFundo) * 0.5, seg.mz, seg.yaw, 0);
      addGeo(mPedra, caixa(compMesh + 0.08, 0.24, 1.72), seg.mx, yTopo + 0.12, seg.mz, seg.yaw, 0);

      // Ameias verticais horizontais bem espaçadas ao longo do segmento
      const nAmeias = Math.max(1, Math.round(seg.comprimento / 1.35));
      const cosS = Math.cos(-seg.yaw);
      const sinS = Math.sin(-seg.yaw);
      for (let ai = 0; ai < nAmeias; ai++) {
        const off = ((ai + 0.5) / nAmeias - 0.5) * seg.comprimento;
        addGeo(
          mMuro,
          caixa(0.68, 0.68, 1.52),
          seg.mx + cosS * off,
          yTopo + 0.58,
          seg.mz + sinS * off,
          seg.yaw,
          0,
        );
      }

      // Colisão contínua fechada ao longo de todo o segmento (incluindo sobre rios)
      const nCol = Math.max(2, Math.ceil(seg.comprimento / 0.9));
      for (let ci = 0; ci <= nCol; ci++) {
        const t = ci / nCol;
        const cx = seg.ax + (seg.bx - seg.ax) * t;
        const cz = seg.az + (seg.bz - seg.az) * t;
        this.cilindrosColisao.push({
          x: cx + offsetCenaX,
          z: cz + offsetCenaZ,
          yBase: yFundo,
          raio: 0.85,
          altura: yTopo - yFundo + 1.5,
        });
      }
      this.zonasConstrucao.push(criarZonaCirculo(seg.mx + offsetCenaX, seg.mz + offsetCenaZ, 1.25));
    }

    // 6. Torres hexagonais verticais sempre acima das muralhas vizinhas
    for (const tr of plano.torres) {
      const hTotal = Math.max(8.0, tr.yTopo - tr.yFundo);
      addGeo(mMuro, hex(tr.raio, tr.raio + 0.35, hTotal), tr.mundoX, (tr.yTopo + tr.yFundo) * 0.5, tr.mundoZ);
      addGeo(mPedra, hex(tr.raio + 0.38, tr.raio + 0.38, 0.42), tr.mundoX, tr.yTopo + 0.18, tr.mundoZ);
      addGeo(mTelha, hex(0.06, tr.raio + 0.62, 3.0), tr.mundoX, tr.yTopo + 1.88, tr.mundoZ);
      addGeo(
        mJanelaConstrucao,
        caixa(0.35, 0.85, tr.raio * 1.92),
        tr.mundoX,
        tr.yTopo - 1.35,
        tr.mundoZ,
        Math.atan2(-(tr.mundoZ - info.mundoZ), tr.mundoX - info.mundoX),
      );
      this.cilindrosColisao.push({
        x: tr.mundoX + offsetCenaX,
        z: tr.mundoZ + offsetCenaZ,
        yBase: tr.yFundo,
        raio: tr.raio + 0.18,
        altura: hTotal + 3,
      });
      this.zonasConstrucao.push(criarZonaCirculo(tr.mundoX + offsetCenaX, tr.mundoZ + offsetCenaZ, tr.raio + 0.85));
    }

    // 7. Portão principal vertical sentado na soleira plana acessível com portas apoiadas no chão
    {
      const pt = plano.portao;
      const cosP = Math.cos(pt.yaw);
      const sinP = Math.sin(pt.yaw);
      const yTopoP = Math.ceil((pt.yBase + TOPO_MURALHA + 0.5) * 2) / 2;
      // Soleira plana de pedra cobrindo toda a passagem do portão
      addGeo(mEstradaPrincipal, caixa(pt.largura + 1.4, 0.24, 5.2), pt.mundoX, pt.yBase - 0.04, pt.mundoZ, -pt.yaw, 0);
      addGeo(mMuro, caixa(pt.largura + 1.4, 1.9, 1.95), pt.mundoX, yTopoP - 0.5, pt.mundoZ, -pt.yaw, 0);
      addGeo(mPedra, caixa(pt.largura + 1.5, 0.24, 2.1), pt.mundoX, yTopoP + 0.55, pt.mundoZ, -pt.yaw, 0);
      for (let i = -3; i <= 3; i += 1.5) {
        addGeo(
          mMuro,
          caixa(0.7, 0.62, 2.0),
          pt.mundoX + cosP * i,
          yTopoP + 0.98,
          pt.mundoZ + sinP * i,
          -pt.yaw,
          0,
        );
      }
      // Duas portas abertas apoiadas diretamente no nível da soleira plana (pt.yBase)
      for (const s of [-1, 1]) {
        const px = pt.mundoX + cosP * (s * (pt.largura * 0.5 - 0.35));
        const pz = pt.mundoZ + sinP * (s * (pt.largura * 0.5 - 0.35));
        addGeo(mMadeira, caixa(0.28, 4.4, 2.4), px, pt.yBase + 2.2, pz, -pt.yaw, 0);
        // Colisão lateral das portas abertas (mantendo o vão central totalmente livre)
        for (const offZ of [-0.7, 0.7]) {
          this.cilindrosColisao.push({
            x: px - sinP * offZ + offsetCenaX,
            z: pz + cosP * offZ + offsetCenaZ,
            yBase: pt.yBase - 0.5,
            raio: 0.45,
            altura: 5.0,
          });
        }
      }
      // Garante que nenhuma árvore/rocha/prop bloqueie o vão do portão ou a rampa externa de acesso
      const dirForaX = pt.mundoX - info.mundoX;
      const dirForaZ = pt.mundoZ - info.mundoZ;
      const lenFora = Math.hypot(dirForaX, dirForaZ) || 1;
      const uxFora = dirForaX / lenFora;
      const uzFora = dirForaZ / lenFora;
      for (let d = -2; d <= 16; d += 3) {
        this.zonasConstrucao.push(
          criarZonaCirculo(
            pt.mundoX + uxFora * d + offsetCenaX,
            pt.mundoZ + uzFora * d + offsetCenaZ,
            3.2,
          ),
        );
      }
    }

    // 8. Pontes de pedra perpendiculares ao rio com escadas dos dois lados descendo direto até o chão
    const ALTURA_DEGRAU = 0.22;
    const PROF_DEGRAU = 0.58;
    for (const pon of plano.pontes) {
      const yTopo = pon.yTopoTabuleiro;
      // Vetores unitários: (ux, uz) ao longo da ponte e (nx, nz) perpendicular à largura
      const ux = Math.cos(pon.yaw);
      const uz = -Math.sin(pon.yaw);
      const nx = Math.sin(pon.yaw);
      const nz = Math.cos(pon.yaw);

      // Tabuleiro principal plano
      addGeo(mPedra, caixa(pon.comprimento, 0.44, pon.largura), pon.mx, yTopo - 0.22, pon.mz, pon.yaw);

      // Guarda-corpos laterais + pilaretes nos 4 cantos do tabuleiro
      const offLat = pon.largura * 0.5 - 0.14;
      for (const s of [-1, 1]) {
        addGeo(
          mMuro,
          caixa(pon.comprimento, 0.62, 0.28),
          pon.mx + nx * s * offLat,
          yTopo + 0.31,
          pon.mz + nz * s * offLat,
          pon.yaw,
        );
        for (const endS of [-1, 1]) {
          addGeo(
            mPedra,
            caixa(0.42, 0.88, 0.42),
            pon.mx + ux * endS * (pon.comprimento * 0.5 - 0.21) + nx * s * offLat,
            yTopo + 0.44,
            pon.mz + uz * endS * (pon.comprimento * 0.5 - 0.21) + nz * s * offLat,
            pon.yaw,
          );
        }
      }

      // Pilares de apoio entrando profundamente no leito do rio
      const tsPilar = pon.comprimento > 12 ? [0.08, 0.36, 0.64, 0.92] : [0.08, 0.5, 0.92];
      const yBasePilar = pon.yFundoRio - 1.5;
      const yTopoPilar = yTopo - 0.4;
      const hPilar = Math.max(1.2, yTopoPilar - yBasePilar);
      for (const t of tsPilar) {
        const px = pon.mx + ux * ((t - 0.5) * pon.comprimento);
        const pz = pon.mz + uz * ((t - 0.5) * pon.comprimento);
        addGeo(mMuro, caixa(0.65, hPilar, pon.largura + 0.2), px, (yTopoPilar + yBasePilar) * 0.5, pz, pon.yaw);
      }

      // Colisão subível no tabuleiro plano (cilindros compactos em grade para não transbordar sobre as escadas)
      const larguraUtil = Math.max(1.2, pon.largura - 0.68);
      const nLat = Math.max(3, Math.ceil(larguraUtil / 0.48));
      const passosDeck = Math.max(2, Math.ceil((pon.comprimento - 0.4) / 0.58));
      for (let s = 0; s < passosDeck; s++) {
        const frac = (s + 0.5) / passosDeck - 0.5;
        const along = frac * Math.max(0.4, pon.comprimento - 0.55);
        for (let li = 0; li < nLat; li++) {
          const latFrac = nLat > 1 ? li / (nLat - 1) - 0.5 : 0;
          const latOff = latFrac * (larguraUtil - 0.2);
          this.cilindrosColisao.push({
            x: pon.mx + ux * along + nx * latOff + offsetCenaX,
            z: pon.mz + uz * along + nz * latOff + offsetCenaZ,
            yBase: yTopo - 0.45,
            raio: 0.32,
            altura: 0.45,
            subivel: true,
          });
        }
      }

      // Colisão dos guarda-corpos laterais do tabuleiro (mantendo as entradas das escadas livres)
      const passosGuarda = Math.max(2, Math.ceil(pon.comprimento / 0.65));
      for (let s = 0; s < passosGuarda; s++) {
        const along = ((s + 0.5) / passosGuarda - 0.5) * Math.max(0.5, pon.comprimento - 0.4);
        for (const side of [-1, 1]) {
          this.cilindrosColisao.push({
            x: pon.mx + ux * along + nx * side * offLat + offsetCenaX,
            z: pon.mz + uz * along + nz * side * offLat + offsetCenaZ,
            yBase: yTopo - 0.2,
            raio: 0.18,
            altura: 0.9,
          });
        }
      }

      // Escadas de descida nos DOIS lados da ponte, passando direto pelo chão para conexão garantida
      for (const esc of [pon.escadaA, pon.escadaB]) {
        const yBaseFundacao = esc.ySoloMin - 1.1;
        for (let k = 1; k <= esc.numDegraus; k++) {
          const yDegrauTopo = yTopo - k * ALTURA_DEGRAU;
          const yDegrauBase = Math.min(yBaseFundacao, yDegrauTopo - 0.45);
          const hDegrau = Math.max(0.45, yDegrauTopo - yDegrauBase);
          const dist = (k - 0.5) * PROF_DEGRAU;
          const sx = esc.inicioX + esc.dirX * dist;
          const sz = esc.inicioZ + esc.dirZ * dist;

          // Bloco sólido do degrau (desce até abaixo do solo da margem)
          addGeo(mPedra, caixa(PROF_DEGRAU + 0.04, hDegrau, pon.largura), sx, (yDegrauTopo + yDegrauBase) * 0.5, sz, pon.yaw);

          // Meia-mureta lateral acompanhando os degraus
          for (const side of [-1, 1]) {
            addGeo(
              mMuro,
              caixa(PROF_DEGRAU + 0.02, 0.34, 0.26),
              sx + nx * side * offLat,
              yDegrauTopo + 0.17,
              sz + nz * side * offLat,
              pon.yaw,
            );
          }

          // Cilindros subíveis para o jogador subir e descer suavemente pela escada
          if (yDegrauTopo >= esc.ySoloMin - 0.5) {
            for (let li = 0; li < nLat; li++) {
              const latFrac = nLat > 1 ? li / (nLat - 1) - 0.5 : 0;
              const latOff = latFrac * (larguraUtil - 0.2);
              this.cilindrosColisao.push({
                x: sx + nx * latOff + offsetCenaX,
                z: sz + nz * latOff + offsetCenaZ,
                yBase: yDegrauTopo - 0.45,
                raio: 0.3,
                altura: 0.45,
                subivel: true,
              });
            }
          }
        }

        // Zona de exclusão de props ao longo de toda a escada
        const compEscada = esc.numDegraus * PROF_DEGRAU;
        for (let d = 0; d <= compEscada + 0.5; d += 1.6) {
          this.zonasConstrucao.push(
            criarZonaCirculo(
              esc.inicioX + esc.dirX * d + offsetCenaX,
              esc.inicioZ + esc.dirZ * d + offsetCenaZ,
              pon.largura * 0.65,
            ),
          );
        }
      }

      // Zona de exclusão de props sobre o tabuleiro
      const passosZona = Math.max(2, Math.ceil(pon.comprimento / 2.0));
      for (let s = 0; s <= passosZona; s++) {
        const along = (s / passosZona - 0.5) * pon.comprimento;
        this.zonasConstrucao.push(
          criarZonaCirculo(pon.mx + ux * along + offsetCenaX, pon.mz + uz * along + offsetCenaZ, pon.largura * 0.65),
        );
      }
    }

    // 9. Lampiões (com brilho quente à noite, ou totalmente apagados na cidade assombrada)
    for (const lp of plano.lampioes) {
      addGeo(mMadeira, hex(0.08, 0.12, 2.7), lp.mundoX, lp.yBase + 1.2, lp.mundoZ);
      addGeo(mChamaConstrucao, hex(0.18, 0.16, 0.34), lp.mundoX, lp.yBase + 2.62, lp.mundoZ);
      addGeo(mPedra, hex(0.05, 0.28, 0.22), lp.mundoX, lp.yBase + 2.9, lp.mundoZ);
      this.cilindrosColisao.push({
        x: lp.mundoX + offsetCenaX,
        z: lp.mundoZ + offsetCenaZ,
        yBase: lp.yBase - 0.5,
        raio: 0.22,
        altura: 3.1,
      });
    }

    // 10. Árvores decorativas nos pátios internos
    for (const ar of plano.arvores) {
      const e = ar.escala;
      addGeo(mMadeira, hex(0.22 * e, 0.3 * e, 2.0 * e), ar.mundoX, ar.yBase + e, ar.mundoZ);
      addGeo(mFolha, hex(0.9 * e, 1.5 * e, 1.3 * e), ar.mundoX, ar.yBase + 2.3 * e, ar.mundoZ);
      addGeo(mFolha, hex(0.1, 1.15 * e, 1.3 * e), ar.mundoX, ar.yBase + 3.5 * e, ar.mundoZ);
      this.cilindrosColisao.push({
        x: ar.mundoX + offsetCenaX,
        z: ar.mundoZ + offsetCenaZ,
        yBase: ar.yBase - 0.5,
        raio: 0.4,
        altura: 3.8 * e,
      });
    }

    // 10b. Estradas em pedra (em degraus horizontais sem fresta) ligando portão → platôs → castelo
    for (let i = 0; i < plano.estradas.length; i++) {
      const st = plano.estradas[i];
      const yTopo = st.yBase + (st.principal ? 0.08 : 0.06);
      const yFundo = st.yMinViz - 0.14;
      const h = Math.max(0.22, yTopo - yFundo);
      const w = st.principal ? 1.08 : 1.04;
      addGeo(
        st.principal ? mEstradaPrincipal : mEstrada,
        caixa(w, h, w),
        st.gx,
        (yTopo + yFundo) * 0.5,
        st.gz,
      );
    }

    // 10c. Pátio real calçado e balaustres baixos no grande platô do castelo + bordas nos platôs extras
    for (const pl of plano.platos) {
      if (pl.tipo === 'castelo') {
        const w = pl.meioX * 2 - 0.4;
        const d = pl.meioZ * 2 - 0.4;
        addGeo(mEstradaPrincipal, caixa(w, 0.2, d), pl.mundoX, pl.altura - 0.04, pl.mundoZ);
        // Pilaretes de pedra nos 4 cantos do grande platô do castelo
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            addGeo(
              mMuro,
              caixa(0.95, 1.35, 0.95),
              pl.mundoX + sx * (pl.meioX - 0.65),
              pl.altura + 0.55,
              pl.mundoZ + sz * (pl.meioZ - 0.65),
            );
          }
        }
      } else if (pl.tipo === 'extra') {
        // Pequeno pátio central de pedra num platô extra (sem obstruir o caminho)
        addGeo(mEstrada, caixa(3.4, 0.14, 3.4), pl.mundoX, pl.altura + 0.01, pl.mundoZ);
      }
    }

    // 10d. Portos de madeira (cais na orla e trapiches sobre a água com estacas e lampiões)
    for (const pier of plano.piersPorto) {
      const ux = pier.dirX;
      const uz = pier.dirZ;
      const nx = -uz;
      const nz = ux;
      const yDeck = pier.yDeck;
      const yBasePilar = pier.yFundoAgua - 1.4;
      const yTopoPilar = yDeck - 0.14;
      const hPilar = Math.max(1.2, yTopoPilar - yBasePilar);

      // Tabuleiro principal de tábuas de madeira + vigas laterais
      addGeo(mMadeira, caixa(pier.comprimento, 0.26, pier.largura), pier.centroX, yDeck - 0.13, pier.centroZ, pier.yaw);
      for (const s of [-1, 1]) {
        const latOff = s * (pier.largura * 0.5 - 0.12);
        addGeo(
          mMadeira,
          caixa(pier.comprimento, 0.14, 0.22),
          pier.centroX + nx * latOff,
          yDeck + 0.05,
          pier.centroZ + nz * latOff,
          pier.yaw,
        );
      }

      // Estacas verticais de sustentação descendo até o fundo do mar
      const nEstacas = Math.max(3, Math.ceil(pier.comprimento / 3.5) + 1);
      const offEstacaLat = pier.largura * 0.5 - 0.26;
      for (let ei = 0; ei < nEstacas; ei++) {
        const frac = nEstacas > 1 ? ei / (nEstacas - 1) - 0.5 : 0;
        const along = frac * Math.max(0.5, pier.comprimento - 0.8);
        for (const s of [-1, 1]) {
          const ex = pier.centroX + ux * along + nx * s * offEstacaLat;
          const ez = pier.centroZ + uz * along + nz * s * offEstacaLat;
          addGeo(mMadeira, hex(0.17, 0.21, hPilar, 6), ex, (yTopoPilar + yBasePilar) * 0.5, ez);
        }
      }

      // Cabeços de amarração e detalhes portuários nos trapiches
      if (pier.ehPierMar) {
        const nCabecos = Math.max(2, Math.floor(pier.comprimento / 6.0));
        for (let ci = 1; ci <= nCabecos; ci++) {
          const along = (ci / (nCabecos + 0.5) - 0.5) * pier.comprimento;
          for (const s of [-1, 1]) {
            const bx = pier.centroX + ux * along + nx * s * (pier.largura * 0.5 - 0.28);
            const bz = pier.centroZ + uz * along + nz * s * (pier.largura * 0.5 - 0.28);
            addGeo(mMadeira, hex(0.15, 0.18, 0.58, 6), bx, yDeck + 0.29, bz);
            this.cilindrosColisao.push({
              x: bx + offsetCenaX,
              z: bz + offsetCenaZ,
              yBase: yDeck - 0.1,
              raio: 0.22,
              altura: 0.8,
            });
          }
        }
        // Lampião portuário na ponta do trapiche
        const lx = pier.fimX - ux * 0.55;
        const lz = pier.fimZ - uz * 0.55;
        addGeo(mMadeira, hex(0.08, 0.11, 2.5), lx, yDeck + 1.25, lz);
        addGeo(mChamaConstrucao, hex(0.18, 0.16, 0.32), lx, yDeck + 2.6, lz);
        addGeo(mPedra, hex(0.05, 0.26, 0.2), lx, yDeck + 2.86, lz);
        this.cilindrosColisao.push({
          x: lx + offsetCenaX,
          z: lz + offsetCenaZ,
          yBase: yDeck - 0.1,
          raio: 0.22,
          altura: 2.9,
        });
        // Caixotes portuários na base
        addGeo(mMadeira, caixa(0.95, 0.72, 0.95), pier.inicioX + ux * 2.2 + nx * 0.9, yDeck + 0.36, pier.inicioZ + uz * 2.2 + nz * 0.9, pier.yaw + 0.2);
      }

      // Escada curta na entrada terrestre do cais/trapiche quando há degrau
      if (pier.degrausEntrada > 0) {
        const altDeg = 0.22;
        const profDeg = 0.55;
        const largEsc = Math.min(pier.largura, 3.2);
        for (let k = 1; k <= pier.degrausEntrada; k++) {
          const yDeg = yDeck - k * altDeg;
          const dist = (k - 0.5) * profDeg;
          const sx = pier.inicioX - ux * dist;
          const sz = pier.inicioZ - uz * dist;
          addGeo(mMadeira, caixa(profDeg + 0.04, 0.36, largEsc), sx, yDeg - 0.18, sz, pier.yaw);
          for (let li = 0; li < 4; li++) {
            const latFrac = li / 3 - 0.5;
            const latOff = latFrac * (largEsc - 0.4);
            this.cilindrosColisao.push({
              x: sx + nx * latOff + offsetCenaX,
              z: sz + nz * latOff + offsetCenaZ,
              yBase: yDeg - 0.45,
              raio: 0.32,
              altura: 0.45,
              subivel: true,
            });
          }
        }
      }

      // Colisão subível sobre todo o deck do cais e dos trapiches (jogador anda livremente até os navios)
      const nLong = Math.max(3, Math.ceil(pier.comprimento / 0.65));
      const nLat = Math.max(3, Math.ceil((pier.largura - 0.4) / 0.62));
      for (let si = 0; si < nLong; si++) {
        const along = ((si + 0.5) / nLong - 0.5) * Math.max(0.5, pier.comprimento - 0.4);
        for (let li = 0; li < nLat; li++) {
          const latFrac = nLat > 1 ? li / (nLat - 1) - 0.5 : 0;
          const latOff = latFrac * Math.max(0.4, pier.largura - 0.65);
          this.cilindrosColisao.push({
            x: pier.centroX + ux * along + nx * latOff + offsetCenaX,
            z: pier.centroZ + uz * along + nz * latOff + offsetCenaZ,
            yBase: yDeck - 0.45,
            raio: 0.36,
            altura: 0.45,
            subivel: true,
          });
        }
      }

      const nZonas = Math.max(2, Math.ceil(pier.comprimento / 2.2));
      for (let zi = 0; zi <= nZonas; zi++) {
        const along = (zi / nZonas - 0.5) * pier.comprimento;
        this.zonasConstrucao.push(
          criarZonaCirculo(
            pier.centroX + ux * along + offsetCenaX,
            pier.centroZ + uz * along + offsetCenaZ,
            pier.largura * 0.75,
          ),
        );
      }
    }

    // Mescla todas as geometrias por material em pouquíssimas draw calls!
    for (const [mat, lista] of balde.entries()) {
      if (lista.length === 0) continue;
      const merged = mergeGeometries(lista, false);
      for (let i = 0; i < lista.length; i++) lista[i].dispose();
      if (!merged) continue;
      merged.computeBoundingSphere();
      this.geometrias.push(merged);
      const mesh = new THREE.Mesh(merged, mat);
      const ehBasico = mat instanceof THREE.MeshBasicMaterial;
      const ehPisoEstrada = mat === mEstradaPrincipal || mat === mEstrada;
      mesh.castShadow = usarSombras && !ehBasico && !ehPisoEstrada;
      mesh.receiveShadow = usarSombras && !ehBasico;
      this.grupo.add(mesh);
    }

    // 10e. Navios Médios (atracados nos portos de madeira e ancorados nas águas próximas à cidade)
    if (plano.navios.length > 0) {
      this.assetsNavio = criarPacoteAssetsNavioMedio(seedTex + 41, usarSombras);
      for (let i = 0; i < plano.navios.length; i++) {
        const nv = plano.navios[i];
        const instancia = criarInstanciaNavioMedio(
          this.assetsNavio,
          nv.mundoX,
          nv.mundoZ,
          nv.yaw,
          nv.atracado,
          nv.fase,
          offsetCenaX,
          offsetCenaZ,
        );
        if (!instancia) continue;
        this.grupo.add(instancia.grupo);
        this.naviosPorto.push(instancia);
        const colNavio = coletarCilindrosColisaoNavio(
          nv.mundoX,
          nv.mundoZ,
          nv.yaw,
          offsetCenaX,
          offsetCenaZ,
        );
        for (let c = 0; c < colNavio.length; c++) {
          this.cilindrosColisao.push(colNavio[c]);
        }
        this.zonasConstrucao.push(criarZonaCirculo(instancia.xCena, instancia.zCena, 8.5));
      }
    }

    // Luzes reais de ponto para a noite (apenas cidades habitadas — cidade assombrada fica 100% apagada)
    if (!this.ehDesabitada) {
      const pontosLuz: Array<{ x: number; y: number; z: number }> = [
        { x: plano.portao.mundoX, y: plano.portao.yBase + 4.2, z: plano.portao.mundoZ },
      ];
      if (plano.praca) {
        pontosLuz.push({ x: plano.praca.mundoX, y: plano.praca.altura + 3.5, z: plano.praca.mundoZ });
      }
      if (plano.loja) {
        pontosLuz.push({ x: plano.loja.mundoX, y: plano.loja.altura + 3.2, z: plano.loja.mundoZ });
      }
      if (plano.casarao) {
        pontosLuz.push({ x: plano.casarao.mundoX, y: plano.casarao.altura + 4.8, z: plano.casarao.mundoZ });
      }
      for (const pier of plano.piersPorto) {
        if (pier.ehPierMar) {
          pontosLuz.push({ x: pier.fimX, y: pier.yDeck + 3.1, z: pier.fimZ });
          break;
        }
      }
      for (const p of pontosLuz) {
        this.pontosLuz.push({
          x: p.x + offsetCenaX,
          y: p.y,
          z: p.z + offsetCenaZ,
        });
      }
    }
  }

  atualizarNoite(
    fatorNoite: number,
    tempo: number,
    camX: number,
    camZ: number,
    animar = true,
  ): void {
    if (!this.ativa) return;
    if (this.naviosPorto.length > 0 && animar) {
      atualizarAnimacaoNaviosPorto(this.naviosPorto, tempo, camX, camZ);
    }
    if (this.assetsNavio) {
      this.assetsNavio.matLanterna.color.setHex(fatorNoite > 0.25 ? 0xffd27a : 0xffb347);
    }
    if (this.ehDesabitada) return;
    const perto = Math.hypot(camX - this.centroX, camZ - this.centroZ) < 160;
    const oscila = 0.92 + Math.sin(tempo * 4.7) * 0.08;
    this.intensidadeLuzAtual = perto && fatorNoite > 0.05 ? fatorNoite * 26 * oscila : 0;
    if (this.matJanela) {
      if (fatorNoite > 0.28) {
        this.matJanela.color.setHex(0xffd27a);
      } else {
        this.matJanela.color.setHex(0x6f8fa8);
      }
    }
    if (this.matChama) {
      this.matChama.color.setHex(fatorNoite > 0.1 ? 0xffcc66 : 0xffb347);
    }
  }

  coletarFontesLuzNoite(out: Array<{ x: number; y: number; z: number; cor: number; intensidade: number; distancia: number; decay: number }>, maxOut: number): void {
    if (!this.ativa || this.ehDesabitada || this.intensidadeLuzAtual <= 0.01) return;
    for (let i = 0; i < this.pontosLuz.length && out.length < maxOut; i++) {
      const p = this.pontosLuz[i];
      out.push({
        x: p.x,
        y: p.y,
        z: p.z,
        cor: 0xffb55a,
        intensidade: this.intensidadeLuzAtual,
        distancia: 38,
        decay: 1.3,
      });
    }
  }

  obterCilindrosColisao(): CilindroColisao3D[] {
    return this.cilindrosColisao;
  }

  obterZonasConstrucao(): readonly ZonaExclusaoConstrucao[] {
    return this.zonasConstrucao;
  }

  limpar(): void {
    while (this.grupo.children.length > 0) {
      this.grupo.remove(this.grupo.children[0]);
    }
    for (const g of this.geometrias) g.dispose();
    for (const m of this.materiais) m.dispose();
    for (const t of this.texturas) t.dispose();
    if (this.assetsNavio) {
      this.assetsNavio.dispose();
      this.assetsNavio = null;
    }
    this.naviosPorto = [];
    this.geometrias = [];
    this.materiais = [];
    this.texturas = [];
    this.pontosLuz = [];
    this.intensidadeLuzAtual = 0;
    this.matJanela = null;
    this.matChama = null;
    this.ehDesabitada = false;
    this.cilindrosColisao = [];
    this.zonasConstrucao = [];
    this.ativa = false;
  }

  dispose(): void {
    this.limpar();
  }
}
