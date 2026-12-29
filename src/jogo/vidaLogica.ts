/**
 * Sistema de vida do jogador em bloco único de 40 pontos:
 * - Exibição em 4 corações de pixel 10×10 (total = 40 pontos de vida).
 * - Todo dano é descontado continuamente do bloco único de 40.
 * - A cada 10 pontos perdidos (ou quando um coração zera), 1 coração explode permanentemente
 *   e não regenera passivamente (ex.: perder 25 de vida em um golpe explode 2 corações e deixa 1 pela metade).
 * - Regeneração automática (lenta): vida faltante dentro do teto não explodido recupera +1 ponto a cada
 *   INTERVALO_REGEN_VIDA_SEG segundos após ATRASO_REGEN_VIDA_APOS_DANO_SEG segundos sem dano.
 * - Dormir perto da fogueira restaura 1 coração (+10 de vida no teto).
 * - Chegar a 0 de vida mata o jogador.
 */

export const TOTAL_CORACOES = 4;
export const VIDA_POR_CORACAO = 10;
export const VIDA_MAX_BASE = TOTAL_CORACOES * VIDA_POR_CORACAO;

export interface EventoExplosaoCoracao {
  id: number;
  indice: number;
}

export interface EstadoVida {
  coracoes: [number, number, number, number];
  explodido: [boolean, boolean, boolean, boolean];
  morto: boolean;
  seqExplosao: number;
  explosoes: EventoExplosaoCoracao[];
  seqDano: number;
  ultimoDanoValor: number;
  ultimoDanoFonte: string;
  /** Segundos desde o último dano recebido (conta o atraso antes de voltar a regenerar). */
  segundosSemDano: number;
  /** Segundos acumulados rumo ao próximo pixel de regeneração. */
  acumuloRegenSeg: number;
  /** Pontos de vida bônus vindos de adornos (ex.: Tiara de ouro +20). */
  vidaBonusExtra?: number;
}

/** Regeneração passiva: +1 pixel a cada 4 s. */
export const INTERVALO_REGEN_VIDA_SEG = 4;
/** Depois de levar dano, a regeneração passiva fica pausada por 6 s. */
export const ATRASO_REGEN_VIDA_APOS_DANO_SEG = 6;

function distribuirVidaNosCoracoes(
  vidaBase: number,
  explodido: readonly [boolean, boolean, boolean, boolean],
): [number, number, number, number] {
  const coracoes: [number, number, number, number] = [0, 0, 0, 0];
  let restante = Math.max(0, Math.min(VIDA_MAX_BASE, vidaBase));
  if (restante <= 1e-6) restante = 0;
  else if (VIDA_MAX_BASE - restante <= 1e-6) restante = VIDA_MAX_BASE;
  for (let i = 0; i < TOTAL_CORACOES; i++) {
    if (explodido[i]) {
      coracoes[i] = 0;
      continue;
    }
    const fatia = Math.min(VIDA_POR_CORACAO, restante);
    coracoes[i] = fatia <= 1e-6 ? 0 : fatia;
    restante = Math.max(0, restante - fatia);
  }
  return coracoes;
}

function calcularVidaBaseSemBonus(estado: Pick<EstadoVida, 'coracoes' | 'explodido'>): number {
  let soma = 0;
  for (let i = 0; i < TOTAL_CORACOES; i++) {
    if (!estado.explodido[i]) soma += Math.max(0, estado.coracoes[i]);
  }
  return Math.min(VIDA_MAX_BASE, soma);
}

function calcularTetoVidaNaoExplodida(explodido: readonly [boolean, boolean, boolean, boolean]): number {
  let vivos = 0;
  for (let i = 0; i < TOTAL_CORACOES; i++) {
    if (!explodido[i]) vivos++;
  }
  return vivos * VIDA_POR_CORACAO;
}

export function criarEstadoVidaInicial(): EstadoVida {
  return {
    coracoes: [VIDA_POR_CORACAO, VIDA_POR_CORACAO, VIDA_POR_CORACAO, VIDA_POR_CORACAO],
    explodido: [false, false, false, false],
    morto: false,
    seqExplosao: 0,
    explosoes: [],
    seqDano: 0,
    ultimoDanoValor: 0,
    ultimoDanoFonte: '',
    segundosSemDano: ATRASO_REGEN_VIDA_APOS_DANO_SEG,
    acumuloRegenSeg: 0,
  };
}

export function contarCoracoesVivos(estado: EstadoVida): number {
  let total = 0;
  for (let i = 0; i < TOTAL_CORACOES; i++) {
    if (!estado.explodido[i] && estado.coracoes[i] > 0) total++;
  }
  return total;
}

export function calcularVidaTotal(estado: EstadoVida): number {
  return calcularVidaBaseSemBonus(estado) + Math.max(0, estado.vidaBonusExtra ?? 0);
}

/**
 * Aplica um único golpe de dano ao bloco único de 40 pontos de vida.
 * A cada 10 pontos perdidos (cruzando o limite de cada coração da direita para a esquerda),
 * o coração correspondente explode.
 */
export function aplicarDanoVida(estado: EstadoVida, dano: number, fonte = ''): EstadoVida {
  if (estado.morto || dano <= 0 || !Number.isFinite(dano)) {
    return estado;
  }

  const danoBruto = dano;
  let valor = danoBruto;
  let vidaBonusExtra = Math.max(0, estado.vidaBonusExtra ?? 0);
  if (vidaBonusExtra > 0) {
    const absorvido = Math.min(vidaBonusExtra, valor);
    vidaBonusExtra -= absorvido;
    valor -= absorvido;
    if (valor <= 0) {
      return {
        ...estado,
        vidaBonusExtra,
        seqDano: estado.seqDano + 1,
        ultimoDanoValor: danoBruto,
        ultimoDanoFonte: fonte,
        segundosSemDano: 0,
        acumuloRegenSeg: 0,
        explosoes: [],
      };
    }
  }

  const vidaAntes = calcularVidaBaseSemBonus(estado);
  const vidaDepoisRaw = Math.max(0, vidaAntes - valor);
  const vidaDepois = vidaDepoisRaw <= 1e-6 ? 0 : vidaDepoisRaw;
  const explodido: [boolean, boolean, boolean, boolean] = [...estado.explodido];
  let seqExplosao = estado.seqExplosao;
  const novasExplosoes: EventoExplosaoCoracao[] = [];

  // Cada coração representa uma faixa de 10 pontos na ordem visual:
  // coração 3 -> (30..40], coração 2 -> (20..30], coração 1 -> (10..20], coração 0 -> (0..10]
  // Sempre que a vida restante não alcança um coração ainda vivo, ele explode.
  const coracoesNecessarios = vidaDepois <= 0 ? 0 : Math.ceil((vidaDepois - 1e-6) / VIDA_POR_CORACAO);
  for (let i = TOTAL_CORACOES - 1; i >= 0; i--) {
    if (explodido[i]) continue;
    let vivosAteAqui = 0;
    for (let j = 0; j <= i; j++) {
      if (!explodido[j]) vivosAteAqui++;
    }
    if (vivosAteAqui > coracoesNecessarios) {
      explodido[i] = true;
      seqExplosao += 1;
      novasExplosoes.push({ id: seqExplosao, indice: i });
    }
  }

  const coracoes = distribuirVidaNosCoracoes(vidaDepois, explodido);
  const morto = vidaDepois <= 0 || explodido.every(Boolean);

  return {
    coracoes,
    explodido,
    morto,
    seqExplosao,
    explosoes: novasExplosoes,
    seqDano: estado.seqDano + 1,
    ultimoDanoValor: valor,
    ultimoDanoFonte: fonte,
    // Levar dano reinicia o atraso e o progresso da regeneração
    segundosSemDano: 0,
    acumuloRegenSeg: 0,
    vidaBonusExtra,
  };
}

/**
 * Cura vida continuamente dentro dos corações não explodidos.
 */
export function curarVidaEstado(estado: EstadoVida, quantidade: number): EstadoVida {
  if (estado.morto || quantidade <= 0 || !Number.isFinite(quantidade)) return estado;
  const teto = calcularTetoVidaNaoExplodida(estado.explodido);
  const vidaAtual = calcularVidaBaseSemBonus(estado);
  const novaVida = Math.min(teto, vidaAtual + Math.round(quantidade));
  if (novaVida <= vidaAtual) return estado;
  return {
    ...estado,
    coracoes: distribuirVidaNosCoracoes(novaVida, estado.explodido),
    explosoes: [],
  };
}

/**
 * Passo de 1 segundo da regeneração automática (lenta):
 * - Espera ATRASO_REGEN_VIDA_APOS_DANO_SEG segundos após o último dano.
 * - Depois disso, recupera +1 ponto a cada INTERVALO_REGEN_VIDA_SEG s até o teto não explodido.
 * - Corações explodidos nunca regeneram passivamente.
 */
export function regenerarVidaSegundo(
  estado: EstadoVida,
  intervaloRegenSeg = INTERVALO_REGEN_VIDA_SEG,
  vidaMaxBonus = 0,
): EstadoVida {
  if (estado.morto) return estado;

  const semDanoAntes = estado.segundosSemDano ?? ATRASO_REGEN_VIDA_APOS_DANO_SEG;
  const segundosSemDano = Math.min(ATRASO_REGEN_VIDA_APOS_DANO_SEG, semDanoAntes + 1);

  const bonusMax = Math.max(0, vidaMaxBonus);
  const bonusAtual = Math.max(0, Math.min(bonusMax, estado.vidaBonusExtra ?? 0));
  const teto = calcularTetoVidaNaoExplodida(estado.explodido);
  const vidaAtual = calcularVidaBaseSemBonus(estado);
  const precisaRegen = vidaAtual < teto || bonusAtual < bonusMax;

  if (!precisaRegen) {
    const bonusMudou = (estado.vidaBonusExtra ?? 0) !== bonusAtual;
    if (!bonusMudou && segundosSemDano === semDanoAntes && (estado.acumuloRegenSeg ?? 0) === 0) return estado;
    return { ...estado, vidaBonusExtra: bonusAtual, segundosSemDano, acumuloRegenSeg: 0 };
  }

  if (segundosSemDano < ATRASO_REGEN_VIDA_APOS_DANO_SEG) {
    return { ...estado, vidaBonusExtra: bonusAtual, segundosSemDano, acumuloRegenSeg: 0 };
  }

  const acumulo = (estado.acumuloRegenSeg ?? 0) + 1;
  const intervalo = Math.max(1, intervaloRegenSeg);
  if (acumulo < intervalo) {
    return { ...estado, vidaBonusExtra: bonusAtual, segundosSemDano, acumuloRegenSeg: acumulo };
  }

  let novoBonus = bonusAtual;
  let novaVida = vidaAtual;
  if (novaVida < teto) {
    novaVida = Math.min(teto, novaVida + 1);
  } else if (novoBonus < bonusMax) {
    novoBonus = Math.min(bonusMax, novoBonus + 1);
  }

  return {
    ...estado,
    coracoes: distribuirVidaNosCoracoes(novaVida, estado.explodido),
    vidaBonusExtra: novoBonus,
    segundosSemDano,
    acumuloRegenSeg: 0,
    explosoes: [],
  };
}

/**
 * Restaura 1 coração ao dormir (+10 pontos no bloco de 40 e libera 1 coração explodido se houver).
 */
export function restaurarUmCoracao(estado: EstadoVida): EstadoVida {
  const explodido: [boolean, boolean, boolean, boolean] = [...estado.explodido];
  for (let i = 0; i < TOTAL_CORACOES; i++) {
    if (explodido[i]) {
      explodido[i] = false;
      break;
    }
  }
  const teto = calcularTetoVidaNaoExplodida(explodido);
  const vidaAtual = calcularVidaBaseSemBonus(estado);
  const novaVida = Math.min(teto, vidaAtual + VIDA_POR_CORACAO);
  if (novaVida === vidaAtual && explodido.every((v, idx) => v === estado.explodido[idx])) {
    return estado;
  }
  return {
    ...estado,
    coracoes: distribuirVidaNosCoracoes(novaVida, explodido),
    explodido,
    morto: false,
    explosoes: [],
  };
}


/** Altura mínima de queda (em tiles verticais) em que o jogador perde toda a energia (2 blocos = 8 tiles). */
export const ALTURA_QUEDA_ENERGIA_TILES = 8;

/** Altura mínima de queda (em tiles verticais) a partir da qual o jogador sofre dano de vida (3 blocos = 12 tiles). */
export const ALTURA_QUEDA_DANO_TILES = 12;

/** Alias legado mantido para compatibilidade. */
export const ALTURA_QUEDA_SEGURA_BLOCOS = ALTURA_QUEDA_DANO_TILES;

export interface ResultadoImpactoQueda {
  danoVida: number;
  zeraEnergia: boolean;
}

/**
 * Avalia o impacto de uma queda em tiles verticais (1 tile = ALTURA_LAJE = 0.25 u; 4 tiles = 1 bloco):
 * - Na água: 0 dano, 0 perda de energia.
 * - < 8 tiles (< 2 blocos): 0 dano, 0 perda de energia.
 * - 8 a < 12 tiles (2 a < 3 blocos): 0 dano de vida, mas zera toda a energia.
 * - >= 12 tiles (>= 3 blocos): dano progressivo de vida (~4,5 por tile a partir do 12º) + zera toda a energia.
 */
export function avaliarImpactoQueda(alturaQuedaTiles: number, naAgua: boolean): ResultadoImpactoQueda {
  if (naAgua || !Number.isFinite(alturaQuedaTiles) || alturaQuedaTiles < ALTURA_QUEDA_ENERGIA_TILES) {
    return { danoVida: 0, zeraEnergia: false };
  }
  if (alturaQuedaTiles < ALTURA_QUEDA_DANO_TILES) {
    return { danoVida: 0, zeraEnergia: true };
  }
  const danoVida = Math.max(1, Math.round((alturaQuedaTiles - (ALTURA_QUEDA_DANO_TILES - 1)) * 4.5));
  return { danoVida, zeraEnergia: true };
}

/**
 * Retorna apenas o dano de vida da queda (0 abaixo de 12 tiles ou na água).
 */
export function calcularDanoQueda(alturaQuedaTiles: number, naAgua: boolean): number {
  return avaliarImpactoQueda(alturaQuedaTiles, naAgua).danoVida;
}
