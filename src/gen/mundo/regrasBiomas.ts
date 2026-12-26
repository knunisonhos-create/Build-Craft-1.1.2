/**
 * Regras canônicas de organização climática, adjacência bidirecional,
 * resolução de conflitos por BFS e pós-processamento regional dos 25 biomas,
 * seguindo exatamente o "Guia de Biomas: características e vizinhanças".
 *
 * - Norte (lat = 0) quente -> Sul (lat = 1) frio.
 * - 5 faixas latitudinais sobrepostas x 3 níveis de umidade (seco, médio, úmido).
 * - Adjacência estritamente simétrica (A -> B <=> B -> A).
 * - Apenas Costa (8), Manguezal (11), Tundra (12) e Geleira (13) tocam o mar.
 * - Pico Alpino (21) nunca toca o mar (mínimo de 3 células de margem) e exige altitude mínima.
 * - Oásis (19) é gerado por último como pequena mancha dentro de Deserto (3) ou Dunas (24).
 * - Manguezal (11) apenas em litoral quente e úmido (preferindo foz de rios).
 * - BFS de reparo nunca usa Oásis (19), Manguezal (11) ou Costa (8) como intermediário no interior.
 * - Tamanho mínimo de região (exceto Oásis) para evitar manchas isoladas de 1 célula.
 */

import { RuidoSimplex2D, clamp, smoothstep } from '../ruido';
import { avaliarFatorRadialContinente } from './continente';
import type { IlhaMacro } from './macrocelulas';

export const BIOMA_FLORESTA_TEMPERADA = 0;
export const BIOMA_FLORESTA_TROPICAL = 1;
export const BIOMA_SAVANA = 2;
export const BIOMA_DESERTO = 3;
export const BIOMA_PLANICIE = 4;
export const BIOMA_PANTANO = 5;
export const BIOMA_TAIGA = 6;
export const BIOMA_MONTANHA_ROXA = 7;
export const BIOMA_COSTA_DUNAS = 8;
export const BIOMA_FLORESTA_OUTONAL = 9;
export const BIOMA_FLORESTA_BAMBU = 10;
export const BIOMA_MANGUEZAL = 11;
export const BIOMA_TUNDRA = 12;
export const BIOMA_GELEIRA = 13;
export const BIOMA_FLORESTA_NEVADA = 14; // Taiga Nevada
export const BIOMA_ESTEPE = 15;
export const BIOMA_CHAPADA = 16;
export const BIOMA_CANION_VERMELHO = 17;
export const BIOMA_DESERTO_SALGADO = 18; // Salar
export const BIOMA_OASIS_TROPICAL = 19;
export const BIOMA_PRADARIA_FLORIDA = 20;
export const BIOMA_PICO_ALPINO = 21;
export const BIOMA_TERRAS_VULCANICAS = 22;
export const BIOMA_FLORESTA_SOMBRIA = 23;
export const BIOMA_DUNAS_DESERTO = 24;

export const TOTAL_BIOMAS_REGRAS = 25;

/** Tabela oficial bidirecional de vizinhança entre os 25 biomas (Guia de Biomas, p. 1–4). */
export const VIZINHOS_BIOMAS: Readonly<Record<number, readonly number[]>> = {
  // 0: Floresta Temperada
  [BIOMA_FLORESTA_TEMPERADA]: [4, 20, 5, 10, 9, 7, 8],
  // 1: Floresta Tropical
  [BIOMA_FLORESTA_TROPICAL]: [11, 5, 2, 10, 22, 8],
  // 2: Savana
  [BIOMA_SAVANA]: [1, 3, 16, 4, 15, 22, 8],
  // 3: Deserto e Terras Áridas
  [BIOMA_DESERTO]: [2, 24, 18, 17, 19, 15, 22, 8],
  // 4: Planície e Campos
  [BIOMA_PLANICIE]: [2, 5, 16, 20, 0, 15, 8],
  // 5: Pântano
  [BIOMA_PANTANO]: [1, 11, 0, 4, 10, 23],
  // 6: Taiga
  [BIOMA_TAIGA]: [9, 23, 15, 14, 7, 8],
  // 7: Montanha Rochosa Roxa
  [BIOMA_MONTANHA_ROXA]: [0, 20, 10, 9, 23, 6, 15, 21, 22],
  // 8: Costa e Dunas (+ mar)
  [BIOMA_COSTA_DUNAS]: [1, 11, 2, 3, 24, 4, 0, 6],
  // 9: Floresta Outonal
  [BIOMA_FLORESTA_OUTONAL]: [0, 20, 6, 23, 7],
  // 10: Floresta de Bambu
  [BIOMA_FLORESTA_BAMBU]: [1, 0, 5, 7],
  // 11: Manguezal (+ mar)
  [BIOMA_MANGUEZAL]: [1, 5, 8],
  // 12: Tundra Ártica (+ mar)
  [BIOMA_TUNDRA]: [14, 15, 13, 21],
  // 13: Geleira (+ mar)
  [BIOMA_GELEIRA]: [12, 21],
  // 14: Taiga Nevada (floresta_nevada)
  [BIOMA_FLORESTA_NEVADA]: [6, 12, 21],
  // 15: Estepe
  [BIOMA_ESTEPE]: [3, 18, 17, 16, 2, 4, 6, 12, 7],
  // 16: Chapada
  [BIOMA_CHAPADA]: [2, 17, 4, 15],
  // 17: Cânion Vermelho
  [BIOMA_CANION_VERMELHO]: [3, 18, 16, 15],
  // 18: Salar (deserto_salgado)
  [BIOMA_DESERTO_SALGADO]: [3, 24, 15, 17],
  // 19: Oásis Tropical
  [BIOMA_OASIS_TROPICAL]: [3, 24],
  // 20: Pradaria Florida
  [BIOMA_PRADARIA_FLORIDA]: [4, 0, 9, 7],
  // 21: Pico Alpino
  [BIOMA_PICO_ALPINO]: [7, 14, 12, 13],
  // 22: Terras Vulcânicas
  [BIOMA_TERRAS_VULCANICAS]: [1, 2, 3, 7],
  // 23: Floresta Sombria
  [BIOMA_FLORESTA_SOMBRIA]: [9, 5, 6, 7],
  // 24: Dunas do Deserto
  [BIOMA_DUNAS_DESERTO]: [3, 18, 19, 8],
};

/** Sets pré-computados para verificação O(1) de vizinhança. */
const VIZINHOS_SETS: ReadonlyArray<ReadonlySet<number>> = Array.from(
  { length: TOTAL_BIOMAS_REGRAS },
  (_, i) => new Set(VIZINHOS_BIOMAS[i] ?? []),
);

/** Regra 3: Apenas Costa e Dunas, Manguezal, Tundra e Geleira podem encostar no mar. */
export const BIOMAS_COSTEIROS_PERMITIDOS: ReadonlySet<number> = new Set([
  BIOMA_COSTA_DUNAS,
  BIOMA_MANGUEZAL,
  BIOMA_TUNDRA,
  BIOMA_GELEIRA,
]);

/** Biomas proibidos como nós intermediários no BFS de reparo do interior. */
export const BIOMAS_PROIBIDOS_INTERMEDIARIO_BFS: ReadonlySet<number> = new Set([
  BIOMA_COSTA_DUNAS,
  BIOMA_MANGUEZAL,
  BIOMA_OASIS_TROPICAL,
]);

/** Regra 2: distância mínima em células entre Pico Alpino e o mar (>= 3 células intermediárias -> dist >= 4). */
export const DIST_MIN_CELULAS_PICO_ALPINO_MAR = 4;

/** Limiar normalizado de altitude para ocorrência de Pico Alpino. */
export const LIMIAR_ALTITUDE_PICO_ALPINO = 0.62;

/** Tamanho mínimo padrão de região contínua (exceto Oásis). */
export const TAMANHO_MIN_REGIAO_BIOMA = 4;

export interface FaixaLatitudeBiomas {
  nome: 'tropical' | 'arida' | 'temperada' | 'fria' | 'polar';
  latMin: number;
  latMax: number;
  secos: readonly number[];
  medios: readonly number[];
  umidos: readonly number[];
}

/** 5 faixas latitudinais sobrepostas (0 = norte quente, 1 = sul frio) do Guia de Biomas (p. 1). */
export const FAIXAS_LATITUDE_BIOMAS: readonly FaixaLatitudeBiomas[] = [
  {
    nome: 'tropical',
    latMin: 0.00,
    latMax: 0.25,
    secos: [BIOMA_SAVANA],
    medios: [BIOMA_FLORESTA_TROPICAL],
    umidos: [BIOMA_PANTANO, BIOMA_MANGUEZAL],
  },
  {
    nome: 'arida',
    latMin: 0.20,
    latMax: 0.45,
    secos: [BIOMA_DESERTO, BIOMA_DUNAS_DESERTO, BIOMA_DESERTO_SALGADO, BIOMA_CANION_VERMELHO],
    medios: [BIOMA_SAVANA, BIOMA_CHAPADA],
    umidos: [BIOMA_OASIS_TROPICAL], // ponto isolado gerado por último
  },
  {
    nome: 'temperada',
    latMin: 0.40,
    latMax: 0.70,
    secos: [BIOMA_ESTEPE],
    medios: [BIOMA_PLANICIE, BIOMA_PRADARIA_FLORIDA, BIOMA_FLORESTA_OUTONAL],
    umidos: [BIOMA_FLORESTA_TEMPERADA, BIOMA_FLORESTA_BAMBU, BIOMA_PANTANO],
  },
  {
    nome: 'fria',
    latMin: 0.65,
    latMax: 0.85,
    secos: [BIOMA_ESTEPE],
    medios: [BIOMA_TAIGA],
    umidos: [BIOMA_FLORESTA_SOMBRIA],
  },
  {
    nome: 'polar',
    latMin: 0.82,
    latMax: 1.00,
    secos: [BIOMA_TUNDRA],
    medios: [BIOMA_FLORESTA_NEVADA],
    umidos: [BIOMA_GELEIRA],
  },
];

/** Verifica se A e B podem encostar diretamente (A == B é sempre válido). */
export function saoBiomasVizinhos(a: number, b: number): boolean {
  if (a === b) return true;
  if (a < 0 || a >= TOTAL_BIOMAS_REGRAS || b < 0 || b >= TOTAL_BIOMAS_REGRAS) return false;
  return VIZINHOS_SETS[a].has(b);
}

/** Valida simetria total da tabela (útil em testes unitários). */
export function validarSimetriaVizinhos(): string[] {
  const erros: string[] = [];
  for (let a = 0; a < TOTAL_BIOMAS_REGRAS; a++) {
    const lista = VIZINHOS_BIOMAS[a] ?? [];
    for (const b of lista) {
      if (b < 0 || b >= TOTAL_BIOMAS_REGRAS) {
        erros.push(`Bioma ${a} lista vizinho inválido ${b}`);
      } else if (!VIZINHOS_SETS[b].has(a)) {
        erros.push(`Assimetria: ${a} -> ${b}, mas ${b} não lista ${a}`);
      }
    }
  }
  return erros;
}

const CACHE_BFS_PADRAO = new Map<number, number[]>();
const CACHE_BFS_FRIO = new Map<number, number[]>();

const ORDEM_CLIMA_BIOMA_BFS: ReadonlyArray<number> = [
  // Quanto menor, mais frio (usado apenas para desempate entre caminhos BFS de MESMO comprimento)
  55, // 0: floresta_temperada
  85, // 1: floresta_tropical
  78, // 2: savana
  75, // 3: deserto
  58, // 4: planicie
  65, // 5: pantano
  25, // 6: taiga
  45, // 7: montanha_roxa
  50, // 8: costa_dunas
  48, // 9: floresta_outonal
  62, // 10: floresta_bambu
  88, // 11: manguezal
  10, // 12: tundra
  4,  // 13: geleira
  16, // 14: floresta_nevada
  36, // 15: estepe
  70, // 16: chapada
  74, // 17: canion_vermelho
  76, // 18: deserto_salgado
  80, // 19: oasis_tropical
  56, // 20: pradaria_florida
  18, // 21: pico_alpino
  72, // 22: terras_vulcanicas
  40, // 23: floresta_sombria
  79, // 24: dunas_deserto
];

/**
 * Menor caminho por BFS entre `origem` e `destino` usando `VIZINHOS_BIOMAS`,
 * evitando `proibidos` como nós intermediários no interior.
 * Quando `preferirFrio` é verdadeiro, desempata caminhos de mesmo comprimento
 * escolhendo biomas mais frios (ex.: Costa -> Taiga -> Taiga Nevada -> Tundra, nunca Savana).
 */
export function menorCaminhoBiomasBFS(
  origem: number,
  destino: number,
  proibidos: ReadonlySet<number> = BIOMAS_PROIBIDOS_INTERMEDIARIO_BFS,
  preferirFrio = false,
): number[] {
  if (origem === destino) return [origem];
  if (saoBiomasVizinhos(origem, destino)) return [origem, destino];

  const usaCachePadrao = proibidos === BIOMAS_PROIBIDOS_INTERMEDIARIO_BFS;
  const cache = preferirFrio ? CACHE_BFS_FRIO : CACHE_BFS_PADRAO;
  const chave = origem * 32 + destino;
  if (usaCachePadrao) {
    const cached = cache.get(chave);
    if (cached) return cached;
  }

  const visitado = new Uint8Array(TOTAL_BIOMAS_REGRAS);
  const pai = new Int8Array(TOTAL_BIOMAS_REGRAS).fill(-1);
  const fila: number[] = [origem];
  visitado[origem] = 1;

  let head = 0;
  let achou = false;
  while (head < fila.length) {
    const atual = fila[head++];
    if (atual === destino) {
      achou = true;
      break;
    }
    const vizBase = VIZINHOS_BIOMAS[atual] ?? [];
    const viz = preferirFrio
      ? [...vizBase].sort((x, y) => ORDEM_CLIMA_BIOMA_BFS[x] - ORDEM_CLIMA_BIOMA_BFS[y])
      : vizBase;
    for (let i = 0; i < viz.length; i++) {
      const prox = viz[i];
      if (visitado[prox]) continue;
      if (prox !== destino && proibidos.has(prox)) continue;
      visitado[prox] = 1;
      pai[prox] = atual;
      fila.push(prox);
    }
  }

  // Fallback de segurança caso algum conjunto customizado desconecte os extremos
  if (!achou) {
    return menorCaminhoBiomasBFS(origem, destino, new Set(), preferirFrio);
  }

  const caminho: number[] = [];
  for (let cur = destino; cur !== -1; cur = pai[cur]) {
    caminho.push(cur);
  }
  caminho.reverse();
  if (usaCachePadrao) {
    cache.set(chave, caminho);
  }
  return caminho;
}

/** Hash determinístico leve ∈ [0, 1). */
function hash01(a: number, b: number, seed: number): number {
  let h =
    Math.imul(a | 0, 374761393) +
    Math.imul(b | 0, 668265263) +
    Math.imul(seed | 0, 1442695041);
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Escolhe um bioma interior compatível com latitude (0 = norte quente, 1 = sul frio),
 * umidade (0..1) e altitude (0..1), respeitando as 5 faixas sobrepostas do PDF.
 */
export function escolherBiomaPorFaixaClimatica(
  lat: number,
  umidade: number,
  altitude: number,
  distMarCelulas: number,
  seed: number,
  idx: number,
  incluirOasis = false,
): number {
  // Pico Alpino apenas bem acima do limiar de altitude e longe do mar (>= 3 células de margem)
  if (altitude >= LIMIAR_ALTITUDE_PICO_ALPINO && distMarCelulas >= DIST_MIN_CELULAS_PICO_ALPINO_MAR) {
    if (lat >= 0.62) return BIOMA_PICO_ALPINO;
    return hash01(idx, 19, seed) < 0.45 ? BIOMA_PICO_ALPINO : BIOMA_MONTANHA_ROXA;
  }

  // Montanha Rochosa Roxa em cadeias elevadas no interior
  if (altitude >= 0.44 && distMarCelulas >= 2 && lat >= 0.16 && lat <= 0.86) {
    return BIOMA_MONTANHA_ROXA;
  }

  const latClamped = clamp(lat, 0, 1);
  const candidatas = FAIXAS_LATITUDE_BIOMAS.filter(
    (f) => latClamped >= f.latMin && latClamped <= f.latMax,
  );
  const faixa =
    candidatas.length === 0
      ? FAIXAS_LATITUDE_BIOMAS[Math.min(4, Math.floor(latClamped * 5))]
      : candidatas.length === 1
        ? candidatas[0]
        : candidatas[Math.floor(hash01(idx, 37, seed) * candidatas.length)];

  let lista: readonly number[];
  if (umidade < 0.36) {
    lista = faixa.secos;
  } else if (umidade < 0.66) {
    lista = faixa.medios;
  } else {
    lista = faixa.umidos;
  }

  // Nunca sorteia oásis diretamente no mapa base; oásis nasce por último dentro de deserto/dunas.
  // E manguezal só nasce no litoral quente e úmido.
  const filtrada = lista.filter((b) => {
    if (b === BIOMA_OASIS_TROPICAL && !incluirOasis) return false;
    if (b === BIOMA_MANGUEZAL && distMarCelulas > 1) return false;
    return true;
  });

  const escolhaLista =
    filtrada.length > 0
      ? filtrada
      : faixa.nome === 'arida'
        ? [BIOMA_DESERTO]
        : [BIOMA_FLORESTA_TROPICAL];

  const pos = Math.floor(hash01(idx, 73, seed) * escolhaLista.length) % escolhaLista.length;
  return escolhaLista[pos];
}

export interface OpcoesCorrecaoGradeBiomas {
  /** 1 = terra, 0 = mar. Mesmo tamanho largura * altura. */
  mascaraTerra: Uint8Array;
  /** Latitude normalizada [0=norte quente, 1=sul frio] por célula. */
  latitude: Float32Array;
  /** Umidade normalizada [0..1] por célula. */
  umidade: Float32Array;
  /** Altitude normalizada [0..1] por célula. */
  altitude: Float32Array;
  /** Células travadas (ex.: âncora de spawn) que não devem ser sobrescritas pelo BFS se evitável. */
  travadas?: Uint8Array;
  /** Seed determinística para posicionar manchas de Oásis. */
  seed: number;
  /** Número máximo de passadas do reparo BFS. */
  maxPassadas?: number;
  /** Tamanho mínimo de região contínua (exceto Oásis). */
  tamanhoMinRegiao?: number;
  /** Quantidade máxima de manchas de Oásis geradas no final. */
  maxOasis?: number;
  /** Se verdadeiro, permite que o litoral polar use Tundra/Geleira (ilhas satélites polares). */
  litoralPolarPermitido?: boolean;
  /** Máscara opcional [0..1] de preferência de foz de rio para manguezais. */
  preferenciaFozRio?: Uint8Array;
}

const DIRS_4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/**
 * Calcula distância BFS em células de cada célula de terra até o mar mais próximo:
 * - mar = 0
 * - terra tocando mar (4-vizinhos) = 1
 * - uma célula para o interior = 2, ...
 */
export function calcularDistanciaMarCelulas(
  mascaraTerra: Uint8Array,
  largura: number,
  altura: number,
): Int16Array {
  const total = largura * altura;
  const dist = new Int16Array(total);
  dist.fill(-1);
  const fila = new Int32Array(total);
  let head = 0;
  let tail = 0;

  for (let i = 0; i < total; i++) {
    if (mascaraTerra[i] === 0) {
      dist[i] = 0;
      fila[tail++] = i;
    }
  }
  // Caso raro: grade 100% terra -> distância considerada alta no interior
  if (tail === 0) {
    dist.fill(99);
    return dist;
  }

  while (head < tail) {
    const idx = fila[head++];
    const x = idx % largura;
    const z = (idx - x) / largura;
    const dNext = dist[idx] + 1;
    for (let d = 0; d < 4; d++) {
      const nx = x + DIRS_4[d][0];
      const nz = z + DIRS_4[d][1];
      if (nx < 0 || nx >= largura || nz < 0 || nz >= altura) continue;
      const nIdx = nz * largura + nx;
      if (dist[nIdx] !== -1) continue;
      dist[nIdx] = dNext;
      fila[tail++] = nIdx;
    }
  }
  return dist;
}

function substituirCelulaConflito(
  grade: Int16Array,
  iA: number,
  iB: number,
  travadas: Uint8Array,
  prioridadeFixa: Uint8Array,
  distMar: Int16Array,
  latitude: Float32Array,
  altitude: Float32Array,
): boolean {
  const a = grade[iA];
  const b = grade[iB];
  if (a === b || saoBiomasVizinhos(a, b)) return false;

  const pA = prioridadeFixa[iA] || (travadas[iA] ? 2 : 0);
  const pB = prioridadeFixa[iB] || (travadas[iB] ? 2 : 0);
  const preferirFrio = (latitude[iA] + latitude[iB]) * 0.5 >= 0.52;

  const aplicar = (alvo: number, novo: number): boolean => {
    if (distMar[alvo] > 1 && (novo === BIOMA_COSTA_DUNAS || novo === BIOMA_MANGUEZAL || novo === BIOMA_OASIS_TROPICAL)) {
      return false;
    }
    if (novo === BIOMA_PICO_ALPINO && (distMar[alvo] < DIST_MIN_CELULAS_PICO_ALPINO_MAR || altitude[alvo] < LIMIAR_ALTITUDE_PICO_ALPINO)) {
      return false;
    }
    grade[alvo] = novo;
    return true;
  };

  // Move a célula de menor prioridade; em empate, move a mais distante do mar (evita 2-ciclos!)
  const moverB = pB < pA || (pB === pA && distMar[iB] >= distMar[iA]);
  if (moverB) {
    const caminho = menorCaminhoBiomasBFS(a, b, BIOMAS_PROIBIDOS_INTERMEDIARIO_BFS, preferirFrio);
    if (caminho.length > 2) return aplicar(iB, caminho[1]);
    return false;
  }
  const caminhoRev = menorCaminhoBiomasBFS(b, a, BIOMAS_PROIBIDOS_INTERMEDIARIO_BFS, preferirFrio);
  if (caminhoRev.length > 2) return aplicar(iA, caminhoRev[1]);
  return false;
}

/**
 * Resolve todas as regras obrigatórias do Guia de Biomas numa grade 2D:
 * 1) Remove Oásis prematuro e restringe Manguezal ao litoral quente e úmido.
 * 2) Mantém Pico Alpino longe do mar (>= 3 células) e acima do limiar de altitude.
 * 3) Garante que apenas Costa (8), Manguezal (11), Tundra (12) e Geleira (13) toquem o mar.
 * 4) Executa passadas de reparo BFS nas fronteiras incompatíveis (sem usar 8, 11 ou 19 no interior).
 * 5) Elimina regiões muito pequenas (exceto Oásis) absorvendo-as num vizinho compatível.
 * 6) Reconfirma BFS se a fusão de micro-regiões introduzir alguma borda inválida.
 * 7) Gera pequenas manchas de Oásis por último exclusivamente dentro de Deserto ou Dunas.
 */
export function corrigirConflitosGradeBiomas(
  grade: Int16Array,
  largura: number,
  altura: number,
  opcoes: OpcoesCorrecaoGradeBiomas,
): { distMar: Int16Array; passadasBFS: number; oasisCriados: number } {
  const {
    mascaraTerra,
    latitude,
    umidade,
    altitude,
    seed,
    maxPassadas = 24,
    tamanhoMinRegiao = TAMANHO_MIN_REGIAO_BIOMA,
    maxOasis = 4,
    litoralPolarPermitido = false,
    preferenciaFozRio,
  } = opcoes;
  const total = largura * altura;
  const travadas = opcoes.travadas ?? new Uint8Array(total);
  const distMar = calcularDistanciaMarCelulas(mascaraTerra, largura, altura);

  // Prioridade: 3 = faixa costeira obrigatória (distMar === 1), 2 = célula travada (spawn), 0 = normal
  const prioridade = new Uint8Array(total);

  // Passo 1 & 2: higieniza oásis, manguezal interior, pico alpino próximo ao mar ou baixo
  for (let i = 0; i < total; i++) {
    if (mascaraTerra[i] === 0) {
      grade[i] = -1;
      continue;
    }
    let b = grade[i];
    const lat = latitude[i];
    const umid = umidade[i];
    const alt = altitude[i];
    const dM = distMar[i];

    // Oásis é sempre gerado por último (Regra 4)
    if (b === BIOMA_OASIS_TROPICAL) {
      b = lat < 0.34 ? BIOMA_DESERTO : BIOMA_DUNAS_DESERTO;
    }

    // Manguezal só no litoral quente e úmido (Regra 5)
    if (b === BIOMA_MANGUEZAL) {
      const podeMangue =
        dM === 1 &&
        lat <= 0.34 &&
        umid >= 0.56;
      if (!podeMangue) {
        b = dM === 1 ? BIOMA_COSTA_DUNAS : (lat <= 0.36 ? BIOMA_PANTANO : BIOMA_FLORESTA_TEMPERADA);
      }
    }

    // Pico Alpino nunca perto do mar nem abaixo do limiar de altitude (Regra 2)
    if (b === BIOMA_PICO_ALPINO && (dM < DIST_MIN_CELULAS_PICO_ALPINO_MAR || alt < LIMIAR_ALTITUDE_PICO_ALPINO)) {
      if (lat >= 0.86) b = BIOMA_GELEIRA;
      else if (lat >= 0.78) b = BIOMA_TUNDRA;
      else if (lat >= 0.68) b = BIOMA_FLORESTA_NEVADA;
      else b = BIOMA_MONTANHA_ROXA;
    }

    grade[i] = b;
  }

  // Passo 3: garante regra costeira (Regra 3: só 8, 11, 12, 13 tocam o mar)
  // Nota topológica: na tabela do PDF, {8, 11} e {12, 13} não têm aresta direta entre si.
  // Portanto, numa linha costeira única contínua (continente principal), mantemos {8, 11}
  // na margem do mar e as regiões polares (Tundra/Geleira) crescem imediatamente atrás da faixa costeira
  // passando por Taiga -> Estepe/Taiga Nevada -> Tundra/Geleira (0 conflitos!).
  // Em ilhas satélites polares isoladas, litoralPolarPermitido permite {12, 13} encostar no mar.
  for (let i = 0; i < total; i++) {
    if (mascaraTerra[i] === 0 || distMar[i] !== 1) continue;
    prioridade[i] = 3;
    const b = grade[i];
    const lat = latitude[i];
    const umid = umidade[i];
    const foz = preferenciaFozRio ? preferenciaFozRio[i] === 1 : false;

    if (litoralPolarPermitido && lat >= 0.78) {
      grade[i] = b === BIOMA_GELEIRA || umid >= 0.66 ? BIOMA_GELEIRA : BIOMA_TUNDRA;
      continue;
    }
    if (lat <= 0.30 && umid >= 0.60 && (b === BIOMA_MANGUEZAL || b === BIOMA_PANTANO || b === BIOMA_FLORESTA_TROPICAL || foz)) {
      // Só cria manguezal se o interior adjacente não for árido (sem deserto/dunas/savana encostados!)
      const xC = i % largura;
      const zC = (i - xC) / largura;
      let temInteriorUmido = false;
      for (let d = 0; d < 4; d++) {
        const nx = xC + DIRS_4[d][0];
        const nz = zC + DIRS_4[d][1];
        if (nx < 0 || nx >= largura || nz < 0 || nz >= altura) continue;
        const nIdx = nz * largura + nx;
        if (mascaraTerra[nIdx] === 0 || distMar[nIdx] < 2) continue;
        const nb = grade[nIdx];
        if (nb === BIOMA_FLORESTA_TROPICAL || nb === BIOMA_PANTANO) {
          temInteriorUmido = true;
          break;
        }
      }
      if (temInteriorUmido) {
        grade[i] = BIOMA_MANGUEZAL;
        continue;
      }
    }
    if (b === BIOMA_COSTA_DUNAS) {
      grade[i] = b;
      continue;
    }
    grade[i] = BIOMA_COSTA_DUNAS;
  }

  // Passo 3b: evita que costa_dunas (8) ou manguezal (11) encostem em tundra/geleira na linha costeira
  // e garante gradiente de profundidade mínimo no continente para 8 -> 6 -> 14/15 -> 12 -> 13 (zero ciclos!)
  if (!litoralPolarPermitido) {
    for (let i = 0; i < total; i++) {
      if (mascaraTerra[i] === 0) continue;
      const d = distMar[i];
      if (d === 1 && (grade[i] === BIOMA_TUNDRA || grade[i] === BIOMA_GELEIRA)) {
        grade[i] = BIOMA_COSTA_DUNAS;
      } else if (d === 2 && !travadas[i] && (grade[i] === BIOMA_TUNDRA || grade[i] === BIOMA_GELEIRA || grade[i] === BIOMA_FLORESTA_NEVADA)) {
        grade[i] = BIOMA_TAIGA;
      } else if (d === 3 && !travadas[i] && (grade[i] === BIOMA_TUNDRA || grade[i] === BIOMA_GELEIRA)) {
        grade[i] = BIOMA_FLORESTA_NEVADA;
      } else if (d === 4 && !travadas[i] && grade[i] === BIOMA_GELEIRA) {
        grade[i] = BIOMA_TUNDRA;
      }
    }
  } else {
    // Em ilhas satélites polares, garante consistência da costa em um único componente
    let contPolar = 0;
    let contTemp = 0;
    for (let i = 0; i < total; i++) {
      if (mascaraTerra[i] === 0 || distMar[i] !== 1) continue;
      if (grade[i] === BIOMA_TUNDRA || grade[i] === BIOMA_GELEIRA) contPolar++;
      else contTemp++;
    }
    const manterPolar = contPolar >= contTemp;
    for (let i = 0; i < total; i++) {
      if (mascaraTerra[i] === 0 || distMar[i] !== 1) continue;
      if (manterPolar && (grade[i] === BIOMA_COSTA_DUNAS || grade[i] === BIOMA_MANGUEZAL)) {
        grade[i] = BIOMA_TUNDRA;
      } else if (!manterPolar && (grade[i] === BIOMA_TUNDRA || grade[i] === BIOMA_GELEIRA)) {
        grade[i] = BIOMA_COSTA_DUNAS;
      }
    }
  }

  // Passo 4: algoritmo oficial de reparo BFS em fronteiras incompatíveis
  const executarPassadasBFS = (limite: number): number => {
    let passadas = 0;
    for (let p = 0; p < limite; p++) {
      passadas = p + 1;
      let trocas = 0;
      const inverter = (p & 1) === 1;
      for (let zRaw = 0; zRaw < altura; zRaw++) {
        const z = inverter ? altura - 1 - zRaw : zRaw;
        for (let xRaw = 0; xRaw < largura; xRaw++) {
          const x = inverter ? largura - 1 - xRaw : xRaw;
          const iA = z * largura + x;
          if (mascaraTerra[iA] === 0) continue;

          if (x + 1 < largura) {
            const iB = iA + 1;
            if (mascaraTerra[iB] !== 0 && substituirCelulaConflito(grade, iA, iB, travadas, prioridade, distMar, latitude, altitude)) {
              trocas++;
            }
          }
          if (z + 1 < altura) {
            const iB = iA + largura;
            if (mascaraTerra[iB] !== 0 && substituirCelulaConflito(grade, iA, iB, travadas, prioridade, distMar, latitude, altitude)) {
              trocas++;
            }
          }
        }
      }
      if (trocas === 0) break;
    }
    return passadas;
  };

  let passadasBFS = executarPassadasBFS(maxPassadas);

  // Passo 4b: relaxamento convergente (energia de conflitos estritamente decrescente)
  // Resolve eventuais 2-ciclos/cantos de 3 biomas que sobrariam após as passadas puras de BFS.
  const contarConflitosCelula = (idx: number, cand: number): number => {
    const cx = idx % largura;
    const cz = (idx - cx) / largura;
    let c = 0;
    for (let d = 0; d < 4; d++) {
      const nx = cx + DIRS_4[d][0];
      const nz = cz + DIRS_4[d][1];
      if (nx < 0 || nx >= largura || nz < 0 || nz >= altura) continue;
      const nIdx = nz * largura + nx;
      if (mascaraTerra[nIdx] === 0) continue;
      if (!saoBiomasVizinhos(cand, grade[nIdx])) c++;
    }
    return c;
  };

  const garantirZeroConflitos = (limiteOps = total * 2): void => {
    const naFila = new Uint8Array(total);
    const fila: number[] = [];
    const enfileirar = (i: number) => {
      if (i < 0 || i >= total || naFila[i] || mascaraTerra[i] === 0) return;
      if (prioridade[i] === 3 || travadas[i] === 1) return;
      naFila[i] = 1;
      fila.push(i);
    };

    for (let i = 0; i < total; i++) {
      if (mascaraTerra[i] !== 0 && contarConflitosCelula(i, grade[i]) > 0) {
        enfileirar(i);
      }
    }

    let head = 0;
    let ops = 0;
    while (head < fila.length && ops < limiteOps) {
      const idx = fila[head++];
      naFila[idx] = 0;
      ops++;

      const atual = grade[idx];
      const confAtual = contarConflitosCelula(idx, atual);
      if (confAtual === 0) continue;

      const x = idx % largura;
      const z = (idx - x) / largura;
      const dM = distMar[idx];
      const podeAlpino = dM >= DIST_MIN_CELULAS_PICO_ALPINO_MAR && altitude[idx] >= LIMIAR_ALTITUDE_PICO_ALPINO;
      const preferirFrio = latitude[idx] >= 0.52;

      let melhor = atual;
      let melhorConf = confAtual;
      let melhorDistClima = Infinity;

      const testar = (cand: number) => {
        if (dM > 1 && (cand === BIOMA_COSTA_DUNAS || cand === BIOMA_MANGUEZAL || cand === BIOMA_OASIS_TROPICAL)) {
          return;
        }
        if (cand === BIOMA_PICO_ALPINO && !podeAlpino) return;
        const cc = contarConflitosCelula(idx, cand);
        const distClima = Math.abs(ORDEM_CLIMA_BIOMA_BFS[cand] - ORDEM_CLIMA_BIOMA_BFS[atual]);
        // Aceita somente se REDUZ estritamente os conflitos locais (elimina oscilações de fila!)
        if (cc < melhorConf || (cc < confAtual && cc === melhorConf && distClima < melhorDistClima)) {
          melhor = cand;
          melhorConf = cc;
          melhorDistClima = distClima;
        }
      };

      // 1) Tenta o passo intermediário oficial do BFS a partir de cada vizinho em conflito
      for (let d = 0; d < 4; d++) {
        const nx = x + DIRS_4[d][0];
        const nz = z + DIRS_4[d][1];
        if (nx < 0 || nx >= largura || nz < 0 || nz >= altura) continue;
        const nIdx = nz * largura + nx;
        if (mascaraTerra[nIdx] === 0) continue;
        const nb = grade[nIdx];
        if (saoBiomasVizinhos(atual, nb)) continue;
        const cam = menorCaminhoBiomasBFS(nb, atual, BIOMAS_PROIBIDOS_INTERMEDIARIO_BFS, preferirFrio);
        if (cam.length >= 2) testar(cam[1]);
      }

      // 2) Se não reduziu via BFS direto, testa todos os biomas interiores permitidos
      if (melhorConf >= confAtual) {
        for (let cand = 0; cand < TOTAL_BIOMAS_REGRAS; cand++) {
          testar(cand);
        }
      }

      // 3) Se ainda não houver queda estrita (mínimo local), absorve a célula na maioria válida dos vizinhos
      if (melhorConf >= confAtual) {
        let melhorViz = -1;
        let melhorFreq = -1;
        for (let d = 0; d < 4; d++) {
          const nx = x + DIRS_4[d][0];
          const nz = z + DIRS_4[d][1];
          if (nx < 0 || nx >= largura || nz < 0 || nz >= altura) continue;
          const nIdx = nz * largura + nx;
          if (mascaraTerra[nIdx] === 0) continue;
          const nb = grade[nIdx];
          if (nb === atual) continue;
          if (dM > 1 && (nb === BIOMA_COSTA_DUNAS || nb === BIOMA_MANGUEZAL || nb === BIOMA_OASIS_TROPICAL)) {
            continue;
          }
          if (nb === BIOMA_PICO_ALPINO && !podeAlpino) continue;
          const freq = 4 - contarConflitosCelula(idx, nb);
          if (freq > melhorFreq) {
            melhorFreq = freq;
            melhorViz = nb;
          }
        }
        if (melhorViz !== -1) {
          melhor = melhorViz;
        }
      }

      if (melhor !== atual) {
        grade[idx] = melhor;
        for (let d = 0; d < 4; d++) {
          const nx = x + DIRS_4[d][0];
          const nz = z + DIRS_4[d][1];
          if (nx < 0 || nx >= largura || nz < 0 || nz >= altura) continue;
          const nIdx = nz * largura + nx;
          if (mascaraTerra[nIdx] !== 0 && contarConflitosCelula(nIdx, grade[nIdx]) > 0) {
            enfileirar(nIdx);
          }
        }
      }
    }
    passadasBFS += Math.max(1, Math.ceil(ops / Math.max(1, largura)));
  };

  // Passo 4c: corrige eventuais vazamentos de 8/11/19 no interior ou pico alpino perto do mar e converge para 0 conflitos
  for (let i = 0; i < total; i++) {
    if (mascaraTerra[i] === 0) continue;
    if (grade[i] === BIOMA_PICO_ALPINO && distMar[i] < DIST_MIN_CELULAS_PICO_ALPINO_MAR) {
      grade[i] = BIOMA_MONTANHA_ROXA;
    } else if (distMar[i] > 1 && (grade[i] === BIOMA_COSTA_DUNAS || grade[i] === BIOMA_MANGUEZAL)) {
      grade[i] = latitude[i] <= 0.34 ? BIOMA_PANTANO : BIOMA_PLANICIE;
    }
  }
  garantirZeroConflitos();

  // Passo 4d: se algum manguezal costeiro ainda ficar encostado em bioma incompatível (ex.: deserto/dunas/savana),
  // relaxa aquele ponto de praia para costa_dunas (8) — mais realista e zera qualquer conflito costeiro.
  let relaxouMangue = false;
  for (let i = 0; i < total; i++) {
    if (mascaraTerra[i] === 0 || distMar[i] !== 1 || grade[i] !== BIOMA_MANGUEZAL) continue;
    if (contarConflitosCelula(i, BIOMA_MANGUEZAL) > 0) {
      grade[i] = BIOMA_COSTA_DUNAS;
      relaxouMangue = true;
    }
  }
  if (relaxouMangue) {
    garantirZeroConflitos();
  }

  // Passo 5: garante novamente distMar >= 4 e altitude mínima para Pico Alpino antes de limpar micro-regiões
  let reajustouAlpino = false;
  for (let i = 0; i < total; i++) {
    if (mascaraTerra[i] === 0) continue;
    if (
      grade[i] === BIOMA_PICO_ALPINO &&
      (distMar[i] < DIST_MIN_CELULAS_PICO_ALPINO_MAR || altitude[i] < LIMIAR_ALTITUDE_PICO_ALPINO)
    ) {
      grade[i] = latitude[i] >= 0.80 ? BIOMA_TUNDRA : BIOMA_MONTANHA_ROXA;
      reajustouAlpino = true;
    }
  }
  if (reajustouAlpino) {
    garantirZeroConflitos();
  }

  // Passo 6: remove manchas muito pequenas (< tamanhoMinRegiao, exceto Oásis e células costeiras travadas)
  const limparMicroRegioes = (): number => {
    if (tamanhoMinRegiao <= 1) return 0;
    const visitado = new Uint8Array(total);
    const fila = new Int32Array(total);
    let absorvidas = 0;
    for (let i = 0; i < total; i++) {
      if (mascaraTerra[i] === 0 || visitado[i]) continue;
      const bReg = grade[i];
      if (bReg === BIOMA_OASIS_TROPICAL) continue;

      let head = 0;
      let tail = 0;
      fila[tail++] = i;
      visitado[i] = 1;
      let temTravada = travadas[i] === 1 || distMar[i] === 1;
      const contagemVizinhos = new Map<number, number>();

      while (head < tail) {
        const cur = fila[head++];
        const cx = cur % largura;
        const cz = (cur - cx) / largura;
        if (travadas[cur] === 1 || distMar[cur] === 1) temTravada = true;

        for (let d = 0; d < 4; d++) {
          const nx = cx + DIRS_4[d][0];
          const nz = cz + DIRS_4[d][1];
          if (nx < 0 || nx >= largura || nz < 0 || nz >= altura) continue;
          const nIdx = nz * largura + nx;
          if (mascaraTerra[nIdx] === 0) continue;
          const bViz = grade[nIdx];
          if (bViz === bReg) {
            if (!visitado[nIdx]) {
              visitado[nIdx] = 1;
              fila[tail++] = nIdx;
            }
          } else if (
            bViz !== BIOMA_OASIS_TROPICAL &&
            bViz !== BIOMA_COSTA_DUNAS &&
            bViz !== BIOMA_MANGUEZAL
          ) {
            contagemVizinhos.set(bViz, (contagemVizinhos.get(bViz) ?? 0) + 1);
          }
        }
      }

      if (!temTravada && tail < tamanhoMinRegiao && contagemVizinhos.size > 0) {
        // Primeiro tenta um vizinho compatível com TODA a borda (zero conflitos novos)
        let melhor = -1;
        let melhorCount = -1;
        for (const [bViz, cnt] of contagemVizinhos) {
          if (bViz === BIOMA_PICO_ALPINO) {
            let invalido = false;
            for (let k = 0; k < tail; k++) {
              const cIdx = fila[k];
              if (distMar[cIdx] < DIST_MIN_CELULAS_PICO_ALPINO_MAR || altitude[cIdx] < LIMIAR_ALTITUDE_PICO_ALPINO) {
                invalido = true;
                break;
              }
            }
            if (invalido) continue;
          }
          let compativelComBorda = true;
          for (let k = 0; k < tail && compativelComBorda; k++) {
            const cur = fila[k];
            const cx = cur % largura;
            const cz = (cur - cx) / largura;
            for (let d = 0; d < 4; d++) {
              const nx = cx + DIRS_4[d][0];
              const nz = cz + DIRS_4[d][1];
              if (nx < 0 || nx >= largura || nz < 0 || nz >= altura) continue;
              const nIdx = nz * largura + nx;
              if (mascaraTerra[nIdx] === 0) continue;
              const nb = grade[nIdx];
              if (nb !== bReg && !saoBiomasVizinhos(bViz, nb)) {
                compativelComBorda = false;
                break;
              }
            }
          }
          if (compativelComBorda && cnt > melhorCount) {
            melhorCount = cnt;
            melhor = bViz;
          }
        }
        // Para manchas de apenas 1 célula isolada, se for ponte obrigatória entre dois biomas incompatíveis,
        // expande a ponte em 1 célula vizinha (mantém 0 conflitos E evita mancha de 1 célula!).
        if (melhor === -1 && tail === 1) {
          const cur = fila[0];
          const cx = cur % largura;
          const cz = (cur - cx) / largura;
          let expandiu = false;
          for (let d = 0; d < 4; d++) {
            const nx = cx + DIRS_4[d][0];
            const nz = cz + DIRS_4[d][1];
            if (nx < 0 || nx >= largura || nz < 0 || nz >= altura) continue;
            const nIdx = nz * largura + nx;
            if (mascaraTerra[nIdx] === 0 || prioridade[nIdx] === 3 || travadas[nIdx] === 1) continue;
            if (bReg === BIOMA_PICO_ALPINO && (distMar[nIdx] < DIST_MIN_CELULAS_PICO_ALPINO_MAR || altitude[nIdx] < LIMIAR_ALTITUDE_PICO_ALPINO)) {
              continue;
            }
            if (bReg === BIOMA_COSTA_DUNAS || bReg === BIOMA_MANGUEZAL || bReg === BIOMA_OASIS_TROPICAL) {
              continue;
            }
            // Só expande se a célula expandida continuar sem conflitos com a nova borda
            if (contarConflitosCelula(nIdx, bReg) === 0) {
              grade[nIdx] = bReg;
              absorvidas++;
              expandiu = true;
              break;
            }
          }
          if (!expandiu) {
            for (const [bViz, cnt] of contagemVizinhos) {
              if (bViz === BIOMA_PICO_ALPINO && (distMar[cur] < DIST_MIN_CELULAS_PICO_ALPINO_MAR || altitude[cur] < LIMIAR_ALTITUDE_PICO_ALPINO)) {
                continue;
              }
              if (cnt > melhorCount) {
                melhorCount = cnt;
                melhor = bViz;
              }
            }
          }
        }
        if (melhor !== -1) {
          for (let k = 0; k < tail; k++) {
            grade[fila[k]] = melhor;
          }
          absorvidas++;
        }
      }
    }
    return absorvidas;
  };

  for (let round = 0; round < 4; round++) {
    const abs = limparMicroRegioes();
    if (abs === 0) break;
    if (contarConflitosAdjacenciaGrade(grade, mascaraTerra, largura, altura) > 0) {
      garantirZeroConflitos();
    }
  }

  // Passo 7: gera pequenas manchas de Oásis por último exclusivamente dentro de Deserto ou Dunas (Regra 4)
  let oasisCriados = 0;
  if (maxOasis > 0) {
    const candidatosOasis: number[] = [];
    for (let z = 1; z < altura - 1; z++) {
      for (let x = 1; x < largura - 1; x++) {
        const i = z * largura + x;
        if (mascaraTerra[i] === 0 || travadas[i] === 1 || distMar[i] < 3) continue;
        const b = grade[i];
        if (b !== BIOMA_DESERTO && b !== BIOMA_DUNAS_DESERTO) continue;
        // Todos os 4 vizinhos ortogonais precisam ser Deserto ou Dunas
        let cercado = true;
        for (let d = 0; d < 4; d++) {
          const nIdx = (z + DIRS_4[d][1]) * largura + (x + DIRS_4[d][0]);
          const nb = grade[nIdx];
          if (mascaraTerra[nIdx] === 0 || (nb !== BIOMA_DESERTO && nb !== BIOMA_DUNAS_DESERTO)) {
            cercado = false;
            break;
          }
        }
        if (cercado) {
          candidatosOasis.push(i);
        }
      }
    }

    const centrosUsados: Array<[number, number]> = [];
    // Ordenação determinística pseudo-aleatória
    candidatosOasis.sort((a, b) => hash01(a, 11, seed) - hash01(b, 11, seed));
    for (const idx of candidatosOasis) {
      if (oasisCriados >= maxOasis) break;
      const ox = idx % largura;
      const oz = (idx - ox) / largura;
      let longe = true;
      for (const [cx, cz] of centrosUsados) {
        if (Math.hypot(ox - cx, oz - cz) < 5) {
          longe = false;
          break;
        }
      }
      if (!longe) continue;
      grade[idx] = BIOMA_OASIS_TROPICAL;
      centrosUsados.push([ox, oz]);
      oasisCriados++;
    }
  }

  return { distMar, passadasBFS, oasisCriados };
}

/**
 * Conta conflitos de vizinhança 4-conectados numa grade (0 = 100% conforme ao PDF).
 */
export function contarConflitosAdjacenciaGrade(
  grade: Int16Array,
  mascaraTerra: Uint8Array,
  largura: number,
  altura: number,
): number {
  let conflitos = 0;
  for (let z = 0; z < altura; z++) {
    for (let x = 0; x < largura; x++) {
      const i = z * largura + x;
      if (mascaraTerra[i] === 0) continue;
      const a = grade[i];
      if (x + 1 < largura && mascaraTerra[i + 1] !== 0 && !saoBiomasVizinhos(a, grade[i + 1])) {
        conflitos++;
      }
      if (z + 1 < altura && mascaraTerra[i + largura] !== 0 && !saoBiomasVizinhos(a, grade[i + largura])) {
        conflitos++;
      }
    }
  }
  return conflitos;
}

export interface GradeBiomasContinente {
  minX: number;
  minZ: number;
  passo: number;
  largura: number;
  altura: number;
  biomas: Int16Array;
  mascaraTerra: Uint8Array;
  distMar: Int16Array;
  latitude: Float32Array;
  umidade: Float32Array;
  altitude: Float32Array;
  passadasBFS: number;
  oasisCriados: number;
}

const CACHE_GRADE_CONTINENTE = new WeakMap<IlhaMacro, GradeBiomasContinente>();

/** Avaliação rápida e determinística da máscara aproximada do continente para a macrograde. */
function avaliarTerraAproximadaContinente(ilha: IlhaMacro, x: number, z: number): boolean {
  const rx = x - ilha.cx;
  const rz = z - ilha.cz;
  const lx = (rx * ilha.cosRot + rz * ilha.sinRot) / ilha.escalaX;
  const lz = (-rx * ilha.sinRot + rz * ilha.cosRot) / ilha.escalaZ;
  const dist = Math.hypot(lx, lz);
  const fatorRadial = ilha.ehContinente
    ? avaliarFatorRadialContinente(Math.atan2(lz, lx), ilha.harmonicosContorno)
    : 1.0;
  const rEfetivo = ilha.raio * fatorRadial;
  return dist <= rEfetivo;
}

/**
 * Constrói (ou recupera do WeakMap) a grade macro resolvida do continente,
 * garantindo que todas as regras do PDF sejam aplicadas exatamente uma vez por seed.
 */
export function obterOuGerarGradeBiomasContinente(
  ilha: IlhaMacro,
  passo = 60,
): GradeBiomasContinente {
  const cached = CACHE_GRADE_CONTINENTE.get(ilha);
  if (cached) return cached;

  const minX = Math.floor(ilha.minX / passo) * passo;
  const minZ = Math.floor(ilha.minZ / passo) * passo;
  const maxX = Math.ceil(ilha.maxX / passo) * passo;
  const maxZ = Math.ceil(ilha.maxZ / passo) * passo;
  const largura = Math.max(8, Math.round((maxX - minX) / passo) + 1);
  const altura = Math.max(8, Math.round((maxZ - minZ) / passo) + 1);
  const total = largura * altura;

  const mascaraTerra = new Uint8Array(total);
  const biomas = new Int16Array(total);
  const latitude = new Float32Array(total);
  const umidade = new Float32Array(total);
  const altitude = new Float32Array(total);
  const travadas = new Uint8Array(total);
  const preferenciaFozRio = new Uint8Array(total);

  biomas.fill(-1);

  const ruidoUmid = new RuidoSimplex2D((ilha.seedIlha ^ 0x6c8e9cf5) >>> 0);
  const ruidoAlt = new RuidoSimplex2D((ilha.seedIlha ^ 0x2f6e2b1) >>> 0);
  const ruidoLat = new RuidoSimplex2D((ilha.seedIlha ^ 0x5f3759df) >>> 0);

  let zMinTerra = Infinity;
  let zMaxTerra = -Infinity;
  for (let gz = 0; gz < altura; gz++) {
    const wz = minZ + gz * passo;
    for (let gx = 0; gx < largura; gx++) {
      const wx = minX + gx * passo;
      if (avaliarTerraAproximadaContinente(ilha, wx, wz)) {
        mascaraTerra[gz * largura + gx] = 1;
        if (wz < zMinTerra) zMinTerra = wz;
        if (wz > zMaxTerra) zMaxTerra = wz;
      }
    }
  }
  const spanZ = Math.max(1, zMaxTerra - zMinTerra);
  const distMarPrelim = calcularDistanciaMarCelulas(mascaraTerra, largura, altura);

  // Calcula campos físicos base (latitude 0=norte quente -> 1=sul frio, umidade costeira, altitude interior)
  for (let gz = 0; gz < altura; gz++) {
    const wz = minZ + gz * passo;
    const latGeo = clamp((wz - zMinTerra) / spanZ, 0, 1);
    for (let gx = 0; gx < largura; gx++) {
      const idx = gz * largura + gx;
      if (mascaraTerra[idx] === 0) continue;
      const wx = minX + gx * passo;

      const jitterLat = ruidoLat.ruidoSigned(wx * 0.00075 + 4.1, wz * 0.00075 - 2.3) * 0.06;
      const lat = clamp(latGeo + jitterLat, 0, 1);
      latitude[idx] = lat;

      const dMarNorm = clamp(distMarPrelim[idx] / 14, 0, 1);
      const bonusMar = (1 - smoothstep(0.0, 0.45, dMarNorm)) * 0.24;
      const nUmid = ruidoUmid.fbm(wx * 0.00055 - 8.2, wz * 0.00055 + 5.7, 2);
      umidade[idx] = clamp(0.18 + nUmid * 0.68 + bonusMar + (ilha.umidBase - 0.52) * 0.3, 0.02, 0.98);

      // Cadeias de altitude crescem gradualmente longe da costa
      const crista = 1 - Math.abs(ruidoAlt.ruidoSigned(wx * 0.0008 + 11.4, wz * 0.0008 - 7.9));
      const baseAlt = smoothstep(0.08, 0.72, dMarNorm) * 0.56;
      altitude[idx] = clamp(baseAlt + Math.pow(crista, 1.8) * 0.44 * smoothstep(0.08, 0.55, dMarNorm), 0, 1);

      // Marca potenciais faixas de foz de rio (para priorizar manguezais quentes e úmidos)
      if (distMarPrelim[idx] === 1 && lat <= 0.30) {
        const ang = Math.atan2(wz - ilha.cz, wx - ilha.cx);
        if (Math.sin(ang * 5 + (ilha.seedIlha & 31) * 0.2) > 0.55) {
          preferenciaFozRio[idx] = 1;
        }
      }
    }
  }

  // Semeia o bioma inicial usando as âncoras do continente (Voronoi inicial)
  const ancoras = ilha.ancoras;
  for (let gz = 0; gz < altura; gz++) {
    const wz = minZ + gz * passo;
    for (let gx = 0; gx < largura; gx++) {
      const idx = gz * largura + gx;
      if (mascaraTerra[idx] === 0) continue;
      const wx = minX + gx * passo;

      let melhorD = Infinity;
      let bEscolhido = BIOMA_PLANICIE;
      for (let i = 0; i < ancoras.length; i++) {
        const a = ancoras[i];
        const dx = wx - a.x;
        const dz = wz - a.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < melhorD) {
          melhorD = dSq;
          bEscolhido = a.bioma;
        }
      }

      // Garante presença orgânica das faixas de latitude se alguma âncora tiver caído longe
      if (bEscolhido === BIOMA_OASIS_TROPICAL) {
        bEscolhido = BIOMA_DESERTO;
      }
      if (bEscolhido === BIOMA_PICO_ALPINO && altitude[idx] < LIMIAR_ALTITUDE_PICO_ALPINO) {
        altitude[idx] = Math.max(altitude[idx], LIMIAR_ALTITUDE_PICO_ALPINO + 0.08);
      }
      biomas[idx] = bEscolhido;
    }
  }

  // Trava a região de spawn (biomaDominante) para preservar o biomaInicial escolhido pelo jogador
  let ancoraSpawn = ancoras.find((a) => a.bioma === ilha.biomaDominante);
  if (!ancoraSpawn && ancoras.length > 0) ancoraSpawn = ancoras[0];
  if (ancoraSpawn) {
    const sx = clamp(Math.round((ancoraSpawn.x - minX) / passo), 0, largura - 1);
    const sz = clamp(Math.round((ancoraSpawn.z - minZ) / passo), 0, altura - 1);
    const sIdx = sz * largura + sx;
    if (mascaraTerra[sIdx] !== 0) {
      biomas[sIdx] = ancoraSpawn.bioma;
      travadas[sIdx] = 1;
      if (ancoraSpawn.bioma === BIOMA_PICO_ALPINO) {
        altitude[sIdx] = Math.max(altitude[sIdx], LIMIAR_ALTITUDE_PICO_ALPINO + 0.14);
      }
    }
  }

  const res = corrigirConflitosGradeBiomas(biomas, largura, altura, {
    mascaraTerra,
    latitude,
    umidade,
    altitude,
    travadas,
    seed: ilha.seedIlha,
    maxPassadas: 28,
    tamanhoMinRegiao: TAMANHO_MIN_REGIAO_BIOMA,
    maxOasis: 4,
    litoralPolarPermitido: false,
    preferenciaFozRio,
  });

  const grade: GradeBiomasContinente = {
    minX,
    minZ,
    passo,
    largura,
    altura,
    biomas,
    mascaraTerra,
    distMar: res.distMar,
    latitude,
    umidade,
    altitude,
    passadasBFS: res.passadasBFS,
    oasisCriados: res.oasisCriados,
  };
  CACHE_GRADE_CONTINENTE.set(ilha, grade);
  return grade;
}

/**
 * Amostra a grade macro resolvida em coordenadas de mundo (x, z), retornando
 * o bioma válido mais próximo se a coordenada cair levemente numa célula de mar na borda real.
 */
export function amostrarGradeBiomasContinente(
  grade: GradeBiomasContinente,
  wx: number,
  wz: number,
): number {
  const gx = clamp(Math.round((wx - grade.minX) / grade.passo), 0, grade.largura - 1);
  const gz = clamp(Math.round((wz - grade.minZ) / grade.passo), 0, grade.altura - 1);
  const idx = gz * grade.largura + gx;
  if (grade.mascaraTerra[idx] !== 0 && grade.biomas[idx] >= 0) {
    return grade.biomas[idx];
  }
  // Busca em anel pequeno (raio 1..2) para pontas de penínsulas recortadas pelo ruído de costa
  for (let r = 1; r <= 3; r++) {
    for (let dz = -r; dz <= r; dz++) {
      const nz = gz + dz;
      if (nz < 0 || nz >= grade.altura) continue;
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const nx = gx + dx;
        if (nx < 0 || nx >= grade.largura) continue;
        const nIdx = nz * grade.largura + nx;
        if (grade.mascaraTerra[nIdx] !== 0 && grade.biomas[nIdx] >= 0) {
          return grade.biomas[nIdx];
        }
      }
    }
  }
  return BIOMA_COSTA_DUNAS;
}
