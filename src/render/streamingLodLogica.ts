/**
 * Lógica pura de agendamento, histerese e transições leves de LOD do streaming de chunks.
 * Projetada para zero alocações no loop de renderização e testes diretos em Node.
 */

import type { EstadoChunk } from '../tipos';

/** Banda de histerese (em chunks) aplicada ao reduzir detalhe (1→2 ou 2→4) para evitar thrashing. */
export const HISTERESE_LOD_CHUNKS = 1.6;

/** Cooldown mínimo (ms) entre trocas de LOD degradando o mesmo chunk. */
export const COOLDOWN_TROCA_LOD_MS = 900;

/** Banda de histerese (em chunks) para alternar visibilidade de props, pequenos objetos, recursos e grama. */
export const HISTERESE_VISIBILIDADE_CHUNKS = 0.85;

/** Margem interna (em chunks) para priorizar upgrades de detalhe sem esperar cooldown. */
export const MARGEM_UPGRADE_LOD_IMEDIATO = 0.15;

/** Duração curta (ms) da acomodação vertical leve na entrada de chunks novos distantes. */
export const DURACAO_SETTLE_ENTRADA_MS = 240;

/** Deslocamento vertical inicial (blocos) na entrada de chunks novos distantes (emerge sob o horizonte). */
export const OFFSET_SETTLE_ENTRADA_BLOCOS = 0.65;

/** Distância mínima (em chunks) para aplicar acomodação vertical de entrada (chunks próximos entram planos). */
export const DIST_MIN_SETTLE_ENTRADA_CHUNKS = 4;

/** Intervalo mínimo (ms) para consolidar reconstruções da malha visível do horizonte durante streaming. */
export const INTERVALO_MIN_HORIZONTE_MS = 140;

/** Limite de remeshes rápidos de LOD 2/4 em cache por frame para nunca travar a thread principal. */
export const MAX_REMESH_CACHE_POR_FRAME = 1;

/** Limite de chunks que restauram grama/recursos/props por frame ao sair do modo voo. */
export const MAX_RESTAURACOES_VOO_POR_FRAME = 2;

export interface LimitesLod {
  limLod1: number;
  limLod2: number;
}

/** Calcula os limiares de distância (em chunks) entre LOD 1, LOD 2 e LOD 4. */
export function calcularLimitesLod(
  raioRender: number,
  raioEfetivo: number,
  modoVooAtivo: boolean,
): LimitesLod {
  if (modoVooAtivo) {
    const limLod1 = Math.min(7.0, Math.max(3.5, raioRender * 0.45));
    const limLod2 = Math.min(14.5, Math.max(limLod1 + 3.0, raioRender));
    return { limLod1, limLod2 };
  }
  const limLod1 = Math.min(7.5, Math.max(3.2, raioEfetivo * 0.45));
  const limLod2 = Math.max(limLod1 + 2.0, raioEfetivo * 0.78);
  return { limLod1, limLod2 };
}

/** Retorna o LOD geométrico puro pela distância, sem histerese. */
export function calcularLodPuro(dist: number, limLod1: number, limLod2: number): 1 | 2 | 4 {
  if (dist <= limLod1) return 1;
  if (dist <= limLod2) return 2;
  return 4;
}

/**
 * Calcula o LOD alvo com histerese espacial e cooldown temporal para trocas de redução de detalhe.
 * - Chunks sem malha (`lodRenderizado === 0`) usam o LOD puro imediatamente.
 * - Upgrades (maior detalhe: 4→2, 2→1, 4→1) respondem assim que cruzam `lim - MARGEM_UPGRADE_LOD_IMEDIATO`.
 * - Degradações (1→2, 2→4) exigem ultrapassar `lim + histerese` e cumprir o cooldown.
 */
export function calcularLodAlvoComHisterese(
  dist: number,
  lodRenderizado: number,
  limLod1: number,
  limLod2: number,
  tempoDesdeUltimaTrocaMs: number,
  histerese = HISTERESE_LOD_CHUNKS,
  cooldownMs = COOLDOWN_TROCA_LOD_MS,
): 1 | 2 | 4 {
  if (lodRenderizado === 0) {
    return calcularLodPuro(dist, limLod1, limLod2);
  }

  const podeDegradar = tempoDesdeUltimaTrocaMs >= cooldownMs;

  if (lodRenderizado === 1) {
    if (dist <= limLod1 + histerese || !podeDegradar) return 1;
    if (dist <= limLod2 + histerese) return 2;
    return 4;
  }

  if (lodRenderizado === 2) {
    if (dist <= limLod1 - MARGEM_UPGRADE_LOD_IMEDIATO) return 1;
    if (dist <= limLod2 + histerese || !podeDegradar) return 2;
    return 4;
  }

  // lodRenderizado === 4
  if (dist <= limLod1 - MARGEM_UPGRADE_LOD_IMEDIATO) return 1;
  if (dist <= limLod2 - MARGEM_UPGRADE_LOD_IMEDIATO) return 2;
  return 4;
}

/**
 * Alterna visibilidade com histerese para impedir cintilação de árvores, arbustos, recursos e grama
 * quando o jogador caminha exatamente sobre o limite de distância.
 */
export function avaliarVisibilidadeComHisterese(
  estavaVisivel: boolean,
  dist: number,
  raio: number,
  histerese = HISTERESE_VISIBILIDADE_CHUNKS,
): boolean {
  if (raio <= 0) return false;
  if (estavaVisivel) {
    return dist <= raio + histerese;
  }
  return dist <= raio;
}

/**
 * Decide se um chunk precisa entrar na fila de geração/remesh, evitando reconstruções duplicadas
 * enquanto uma versão compatível já está pronta ou sendo exibida.
 */
export function deveRequisitarChunkLod(
  estado: EstadoChunk,
  lodRenderizado: number,
  lodPendente: number,
  lodAlvo: number,
  falhas: number,
): boolean {
  if (falhas > 3 || estado === 'DESCARREGANDO' || estado === 'GERANDO') {
    return false;
  }
  if (estado === 'NAO_GERADO') {
    return true;
  }
  if (estado === 'PRONTO_MALHA') {
    // Se já existe um buffer pendente com detalhe igual ou melhor ao alvo, não reconstrói.
    if (lodPendente > 0 && lodPendente <= lodAlvo) {
      return false;
    }
    // Se está prestes a subir um buffer de detalhe pior do que o necessário agora, agenda o upgrade.
    return lodPendente !== lodAlvo;
  }
  // estado === 'ATIVO' ou 'PRONTO_DADOS'
  return lodRenderizado !== lodAlvo;
}

/**
 * Retorna o deslocamento vertical (negativo -> 0) de acomodação leve na entrada de um chunk distante.
 * Usa ease-out cúbico sem custo de shader nem aumento de polígonos.
 */
export function calcularOffsetSettleEntrada(
  tempoDecorridoMs: number,
  duracaoMs = DURACAO_SETTLE_ENTRADA_MS,
  offsetInicial = OFFSET_SETTLE_ENTRADA_BLOCOS,
): number {
  if (duracaoMs <= 0 || tempoDecorridoMs >= duracaoMs) return 0;
  if (tempoDecorridoMs <= 0) return -offsetInicial;
  const inv = 1 - tempoDecorridoMs / duracaoMs;
  return -offsetInicial * inv * inv * inv;
}

/**
 * Decide se um resultado recebido do worker deve substituir o buffer pendente atual,
 * evitando que uma resposta atrasada de menor detalhe sobrescreva um buffer melhor já pronto.
 */
export function deveAceitarResultadoWorker(
  estado: EstadoChunk,
  lodPendente: number,
  lodResultado: number,
  lodDesejado: number,
): boolean {
  if (estado === 'DESCARREGANDO') return false;
  if (estado !== 'PRONTO_MALHA' || lodPendente <= 0) return true;
  const distAtual = Math.abs(lodPendente - lodDesejado);
  const distNovo = Math.abs(lodResultado - lodDesejado);
  if (distNovo < distAtual) return true;
  if (distNovo === distAtual && lodResultado <= lodPendente) return true;
  return false;
}

/** Cosseno abaixo do qual uma mudança de direção é tratada como giro brusco (~70°). */
export const LIMIAR_COS_GIRO_BRUSCO = 0.35;

/** Janela (ms) em que a poda de tarefas obsoletas após giro brusco permanece mais ativa. */
export const DURACAO_GIRO_BRUSCO_MS = 450;

/** Velocidade mínima (tiles/s) para que o vetor de movimento domine o lookahead de prefetch. */
export const VELOCIDADE_MIN_PREFETCH = 1.5;

/** Velocidade máxima considerada (tiles/s) para evitar saltos extremos em teleporte. */
export const VELOCIDADE_MAX_PREFETCH = 64;

/** Horizonte temporal (segundos) de antecipação para carregamento à frente do jogador. */
export const HORIZONTE_PREFETCH_SEG = 1.8;

/** Limite máximo (em chunks) de deslocamento do centro de prefetch. */
export const MAX_LOOKAHEAD_CHUNKS = 5;

/** Raio de segurança (em chunks) ao redor do jogador cujas tarefas nunca são canceladas em giros. */
export const RAIO_SEGURANCA_SEM_CANCELAR = 3.0;

/** Raio (em chunks) considerado urgente para evitar buracos visuais colados ao jogador. */
export const DIST_URGENTE_PROXIMO_CHUNKS = 2.5;

/** Intervalo de varredura (ms) quando a câmera está em movimento rápido. */
export const INTERVALO_SCAN_MOVIMENTO_RAPIDO_MS = 90;

/** Quantidade mínima de chunks na frente da câmera considerados reserva além do raio visível. */
export const RESERVA_CHUNKS_EXTRA_DIST = 2;

export interface PredicaoPrefetch {
  dirX: number;
  dirZ: number;
  velTilesSeg: number;
  velNorm: number;
  lookaheadChunks: number;
  predCx: number;
  predCz: number;
  emMovimentoRapido: boolean;
}

/**
 * Calcula a direção combinada (frente da câmera + velocidade suavizada) e o centro previsto
 * de chunks que o jogador provavelmente verá nos próximos instantes.
 */
export function calcularPredicaoPrefetch(
  mundoX: number,
  mundoZ: number,
  velX: number,
  velZ: number,
  fwdX: number,
  fwdZ: number,
  raioEfetivo: number,
  tamanhoChunk: number,
  modoVooAtivo: boolean,
): PredicaoPrefetch {
  const flen = Math.hypot(fwdX, fwdZ) || 1;
  const fnx = fwdX / flen;
  const fnz = fwdZ / flen;

  const velBruta = Math.hypot(velX, velZ);
  const velTilesSeg = Math.min(VELOCIDADE_MAX_PREFETCH, velBruta);
  const velNorm = Math.max(0, Math.min(1, velTilesSeg / (modoVooAtivo ? 40 : 12)));

  let dirX = fnx;
  let dirZ = fnz;
  if (velBruta >= VELOCIDADE_MIN_PREFETCH) {
    const vnx = velX / velBruta;
    const vnz = velZ / velBruta;
    // Peso maior para o vetor de movimento real, preservando parte da direção da visão
    const pesoVel = 0.55 + velNorm * 0.3;
    const mx = vnx * pesoVel + fnx * (1 - pesoVel);
    const mz = vnz * pesoVel + fnz * (1 - pesoVel);
    const mlen = Math.hypot(mx, mz);
    if (mlen > 0.001) {
      dirX = mx / mlen;
      dirZ = mz / mlen;
    }
  }

  const maxLook = Math.min(MAX_LOOKAHEAD_CHUNKS, Math.max(1, Math.floor(raioEfetivo * 0.45)));
  const lookTiles = velTilesSeg * HORIZONTE_PREFETCH_SEG;
  const lookBase = Math.min(maxLook, lookTiles / Math.max(1, tamanhoChunk));
  const lookaheadChunks = velBruta >= VELOCIDADE_MIN_PREFETCH ? lookBase : 0;

  const predCx = Math.floor((mundoX + dirX * lookaheadChunks * tamanhoChunk) / tamanhoChunk);
  const predCz = Math.floor((mundoZ + dirZ * lookaheadChunks * tamanhoChunk) / tamanhoChunk);
  const emMovimentoRapido = velTilesSeg >= (modoVooAtivo ? 18 : 6);

  return { dirX, dirZ, velTilesSeg, velNorm, lookaheadChunks, predCx, predCz, emMovimentoRapido };
}

/**
 * Ordena filas de geração e upload priorizando:
 * 1) Chunks imediatamente ao redor do jogador (sem buracos),
 * 2) Chunks dentro do raio visível antes da reserva externa,
 * 3) Chunks no cone da direção de visão + trajetória de velocidade,
 * 4) Menor distância e maior detalhe (LOD 1 antes de 2 e 4).
 */
export function calcularPrioridadePrefetch(
  dx: number,
  dz: number,
  dist: number,
  dirPrefX: number,
  dirPrefZ: number,
  velNorm: number,
  lod: number,
  dentroRaioVisivel: boolean,
): number {
  const dirDot = dist > 0.5 ? (dx * dirPrefX + dz * dirPrefZ) / dist : 1;
  const bonusDirecao = dirDot * (2.6 + velNorm * 3.4);
  const bonusLod = lod === 1 ? 0 : lod === 2 ? 1.2 : 2.6;
  const penalidadeReserva = dentroRaioVisivel ? 0 : 8.0;
  const bonusUrgente = dist <= DIST_URGENTE_PROXIMO_CHUNKS ? -6.0 : 0;
  return dist - bonusDirecao + bonusLod + penalidadeReserva + bonusUrgente;
}

/**
 * Detecta tarefas obsoletas que devem ser canceladas da fila (ou descartadas ao retornar do worker):
 * - Fora do raio máximo de geração, OU
 * - Após um giro brusco, chunks distantes que ficaram claramente atrás da nova direção da câmera.
 */
export function tarefaEhObsoleta(
  dx: number,
  dz: number,
  dist: number,
  fwdX: number,
  fwdZ: number,
  raioGen: number,
  giroBrusco: boolean,
): boolean {
  const limiteFora = raioGen + 0.6;
  if (dist > limiteFora) return true;
  if (!giroBrusco) return false;
  if (dist <= RAIO_SEGURANCA_SEM_CANCELAR) return false;
  const raioMinPoda = Math.max(RAIO_SEGURANCA_SEM_CANCELAR + 1.5, raioGen * 0.52);
  if (dist <= raioMinPoda) return false;
  const flen = Math.hypot(fwdX, fwdZ) || 1;
  const dot = (dx * (fwdX / flen) + dz * (fwdZ / flen)) / dist;
  return dot < -0.25;
}

export interface OrcamentoUploadAdaptativo {
  /** Limite máximo de uploads de chunks neste frame. */
  maxUploads: number;
  /** Orçamento máximo (ms) na thread principal para uploads de GPU neste frame. */
  orcamentoMs: number;
  /** Limite de chunks prontos aguardando upload além da área visível (reserva controlada). */
  maxReservaPronta: number;
  /** Quantidade máxima de Web Workers trabalhando simultaneamente. */
  maxWorkersAtivos: number;
  /** Se chunks da reserva além do raio visível podem subir para GPU quando há orçamento livre. */
  permitirUploadReserva: boolean;
}

/**
 * Ajusta o orçamento de upload e preparação conforme o FPS estimado:
 * - Abaixo de 25 FPS: modo econômico estrito (1 upload, 1.4 ms, pausa reserva).
 * - 25–30 FPS: conservador (1 upload, 2.0 ms, sem upload de reserva).
 * - 30–48 FPS: estável (até 2 uploads, 3.2 ms, reserva moderada).
 * - Acima de 48 FPS: folga para preparação mais rápida (até 4 uploads em solo / 6 em voo).
 */
export function calcularOrcamentoUploadAdaptativo(
  fpsSuave: number,
  uploadsBase: number,
  modoVooAtivo: boolean,
  totalWorkers: number,
  opcoes?: { permitirReserva?: boolean; reduzirSecundarias?: boolean },
): OrcamentoUploadAdaptativo {
  const workersDisp = Math.max(1, totalWorkers);
  const fpsValido = Number.isFinite(fpsSuave) && fpsSuave > 0 ? fpsSuave : 45;
  const baseSegura = Math.max(1, Math.min(8, Math.round(uploadsBase)));
  const bloquearReserva = opcoes?.permitirReserva === false;
  const modoEconomico = opcoes?.reduzirSecundarias === true;

  if (fpsValido < 25) {
    return {
      maxUploads: 1,
      orcamentoMs: 1.4,
      maxReservaPronta: 6,
      maxWorkersAtivos: 1,
      permitirUploadReserva: false,
    };
  }
  if (fpsValido < 30 || bloquearReserva) {
    return {
      maxUploads: 1,
      orcamentoMs: fpsValido < 30 ? 2.0 : 2.6,
      maxReservaPronta: 8,
      maxWorkersAtivos: Math.min(workersDisp, 2),
      permitirUploadReserva: false,
    };
  }
  if (fpsValido < 48 || modoEconomico) {
    return {
      maxUploads: Math.min(modoVooAtivo ? Math.max(baseSegura, 3) : baseSegura, modoVooAtivo ? 4 : 2),
      orcamentoMs: modoVooAtivo ? 3.8 : 3.0,
      maxReservaPronta: modoEconomico ? 9 : 12,
      maxWorkersAtivos: modoEconomico ? Math.min(workersDisp, 2) : workersDisp,
      permitirUploadReserva: !modoEconomico,
    };
  }
  return {
    maxUploads: Math.min(Math.max(baseSegura, 3), modoVooAtivo ? 6 : 4),
    orcamentoMs: modoVooAtivo ? 5.2 : 4.4,
    maxReservaPronta: 16,
    maxWorkersAtivos: workersDisp,
    permitirUploadReserva: true,
  };
}

/**
 * Evita disparar novas gerações nos workers apenas para encher a fila quando a reserva pronta
 * já atingiu o teto e o próximo item da fila está fora do raio visível.
 */
export function deveDespacharTrabalhoWorker(
  chunksReservaProntos: number,
  maxReservaPronta: number,
  proximoEhVisivel: boolean,
  proximoEhRemesh: boolean,
): boolean {
  if (proximoEhVisivel || proximoEhRemesh) return true;
  return chunksReservaProntos < maxReservaPronta;
}

/**
 * Calcula a margem mínima (em chunks) para recentrar o cache da grade do horizonte,
 * evitando reconstruções frequentes a cada 2 chunks.
 */
export function calcularMargemRecenterHorizonte(
  raioCacheChunks: number,
  raioEfetivoChunks: number,
): number {
  return Math.max(6, Math.min(18, Math.floor(raioCacheChunks - raioEfetivoChunks - 2)));
}

/**
 * Calcula o intervalo de índices [min, max] na nova grade de horizonte que já existe
 * no cache anterior quando a câmera desloca em múltiplos de células do grid.
 */
export function calcularJanelaReusoCacheHorizonte(
  prevBaseCel: number,
  novoBaseCel: number,
  lado: number,
): {
  shiftX: number;
  srcXIni: number;
  dstXIni: number;
  largura: number;
} {
  const shift = novoBaseCel - prevBaseCel;
  if (Math.abs(shift) >= lado) {
    return { shiftX: shift, srcXIni: 0, dstXIni: 0, largura: 0 };
  }
  if (shift >= 0) {
    return {
      shiftX: shift,
      srcXIni: shift,
      dstXIni: 0,
      largura: lado - shift,
    };
  }
  return {
    shiftX: shift,
    srcXIni: 0,
    dstXIni: -shift,
    largura: lado + shift,
  };
}

