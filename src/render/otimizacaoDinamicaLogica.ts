/**
 * Lógica pura de Otimização Dinâmica baseada em FPS e regras de alcance
 * de renderização para arbustos, coletáveis e frutos (metade da distância dos chunks).
 */

export const FPS_LIMITE_OTIMIZACAO = 30;
export const RAIO_CHUNKS_MIN = 4;
export const RAIO_CHUNKS_MAX = 25;
export const RAIO_CHUNKS_PADRAO = 15;
export const PASSO_AJUSTE_CHUNKS = 2;
export const AMOSTRAS_ABAIXO_PARA_REDUZIR = 2;
export const AMOSTRAS_ACIMA_PARA_RESTAURAR = 4;
export const COOLDOWN_REDUCAO_MS = 1400;
export const COOLDOWN_RESTAURACAO_MS = 2000;

export interface EstadoOtimizacaoDinamica {
  habilitada: boolean;
  raioBaseChunks: number;
  raioAtualChunks: number;
  otimizacaoAtiva: boolean;
  amostrasAbaixo30: number;
  amostrasAcima30: number;
  ultimoAjusteMs: number;
}

export function limitarRaioChunks(raio: number): number {
  if (!Number.isFinite(raio)) return RAIO_CHUNKS_PADRAO;
  return Math.max(RAIO_CHUNKS_MIN, Math.min(RAIO_CHUNKS_MAX, Math.round(raio)));
}

export function criarEstadoOtimizacaoDinamica(
  raioBaseChunks = RAIO_CHUNKS_PADRAO,
  habilitada = true,
): EstadoOtimizacaoDinamica {
  const base = limitarRaioChunks(raioBaseChunks);
  return {
    habilitada,
    raioBaseChunks: base,
    raioAtualChunks: base,
    otimizacaoAtiva: false,
    amostrasAbaixo30: 0,
    amostrasAcima30: 0,
    ultimoAjusteMs: 0,
  };
}

export function definirRaioBaseOtimizacao(
  estado: EstadoOtimizacaoDinamica,
  novoRaioBaseChunks: number,
  agoraMs = 0,
): EstadoOtimizacaoDinamica {
  const base = limitarRaioChunks(novoRaioBaseChunks);
  return {
    habilitada: estado.habilitada,
    raioBaseChunks: base,
    raioAtualChunks: base,
    otimizacaoAtiva: false,
    amostrasAbaixo30: 0,
    amostrasAcima30: 0,
    ultimoAjusteMs: agoraMs,
  };
}

export function definirHabilitadaOtimizacaoDinamica(
  estado: EstadoOtimizacaoDinamica,
  habilitada: boolean,
  agoraMs = 0,
): EstadoOtimizacaoDinamica {
  if (!habilitada) {
    return {
      ...estado,
      habilitada: false,
      raioAtualChunks: estado.raioBaseChunks,
      otimizacaoAtiva: false,
      amostrasAbaixo30: 0,
      amostrasAcima30: 0,
      ultimoAjusteMs: agoraMs,
    };
  }
  return {
    ...estado,
    habilitada: true,
    amostrasAbaixo30: 0,
    amostrasAcima30: 0,
    ultimoAjusteMs: agoraMs,
  };
}

/**
 * Avalia uma nova amostra de FPS e ajusta a distância de renderização dos chunks:
 * - Quando FPS < 30 de forma sustentada, reduz progressivamente até o mínimo (4 chunks).
 * - Quando FPS > 30 de forma sustentada, restaura progressivamente até a configuração normal (`raioBaseChunks`).
 * - Quando FPS === 30, mantém o patamar atual sem oscilar.
 */
export function atualizarOtimizacaoDinamicaFps(
  estado: EstadoOtimizacaoDinamica,
  fps: number,
  agoraMs: number,
): { estado: EstadoOtimizacaoDinamica; mudouRaio: boolean } {
  if (!estado.habilitada || !Number.isFinite(fps) || fps <= 0) {
    return { estado, mudouRaio: false };
  }

  const base = estado.raioBaseChunks;
  if (fps < FPS_LIMITE_OTIMIZACAO) {
    const amostrasAbaixo30 = estado.amostrasAbaixo30 + 1;
    if (
      estado.raioAtualChunks > RAIO_CHUNKS_MIN &&
      amostrasAbaixo30 >= AMOSTRAS_ABAIXO_PARA_REDUZIR &&
      agoraMs - estado.ultimoAjusteMs >= COOLDOWN_REDUCAO_MS
    ) {
      const novoRaio = Math.max(RAIO_CHUNKS_MIN, estado.raioAtualChunks - PASSO_AJUSTE_CHUNKS);
      const mudou = novoRaio !== estado.raioAtualChunks;
      return {
        estado: {
          ...estado,
          raioAtualChunks: novoRaio,
          otimizacaoAtiva: novoRaio < base,
          amostrasAbaixo30: 0,
          amostrasAcima30: 0,
          ultimoAjusteMs: agoraMs,
        },
        mudouRaio: mudou,
      };
    }
    return {
      estado: {
        ...estado,
        amostrasAbaixo30,
        amostrasAcima30: 0,
      },
      mudouRaio: false,
    };
  }

  if (fps > FPS_LIMITE_OTIMIZACAO) {
    if (estado.raioAtualChunks >= base) {
      if (estado.amostrasAbaixo30 === 0 && estado.amostrasAcima30 === 0 && !estado.otimizacaoAtiva) {
        return { estado, mudouRaio: false };
      }
      return {
        estado: {
          ...estado,
          otimizacaoAtiva: false,
          amostrasAbaixo30: 0,
          amostrasAcima30: 0,
        },
        mudouRaio: false,
      };
    }

    const amostrasAcima30 = estado.amostrasAcima30 + 1;
    if (
      amostrasAcima30 >= AMOSTRAS_ACIMA_PARA_RESTAURAR &&
      agoraMs - estado.ultimoAjusteMs >= COOLDOWN_RESTAURACAO_MS
    ) {
      const novoRaio = Math.min(base, estado.raioAtualChunks + PASSO_AJUSTE_CHUNKS);
      const mudou = novoRaio !== estado.raioAtualChunks;
      return {
        estado: {
          ...estado,
          raioAtualChunks: novoRaio,
          otimizacaoAtiva: novoRaio < base,
          amostrasAbaixo30: 0,
          amostrasAcima30: 0,
          ultimoAjusteMs: agoraMs,
        },
        mudouRaio: mudou,
      };
    }

    return {
      estado: {
        ...estado,
        amostrasAbaixo30: 0,
        amostrasAcima30,
      },
      mudouRaio: false,
    };
  }

  // Exatamente 30 FPS: estabiliza contadores sem alterar o raio
  return {
    estado: {
      ...estado,
      amostrasAbaixo30: 0,
      amostrasAcima30: 0,
    },
    mudouRaio: false,
  };
}

/**
 * Distância de renderização de arbustos, coletáveis e frutos:
 * exatamente metade da distância de renderização dos chunks (desativada em voo).
 */
export function calcularRaioPequenosEColetaveisChunks(
  raioRenderChunks: number,
  modoVoo = false,
): number {
  if (modoVoo) return 0;
  if (!Number.isFinite(raioRenderChunks) || raioRenderChunks <= 0) return 0;
  return Math.max(1.5, raioRenderChunks * 0.5);
}
