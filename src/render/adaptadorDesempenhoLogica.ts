/**
 * Controlador adaptativo de desempenho gráfico (puro, sem dependências de DOM/WebGL).
 *
 * Prioriza a estabilidade do FPS reduzindo primeiro o custo de preenchimento e passes
 * caros (FXAA -> EffectComposer -> pixelRatio -> cadência de sombras) antes de
 * reduzir a distância de visão dos chunks.
 *
 * Níveis:
 *   0 = qualidade configurada completa
 *   1 = FXAA desligado (-1 passe de tela cheia)
 *   2 = EffectComposer desligado (ACESFilmic + sRGB nativo, -3 passes) e pixelRatio <= 1.0
 *   3 = pixelRatio <= 0.85 e sombras com cadência reduzida (100 ms)
 *   4 = pixelRatio <= 0.75 e sombras com cadência reduzida (150 ms)
 */

import type { QualidadeGrafica } from '../tipos';

export type NivelAdaptativoGpu = 0 | 1 | 2 | 3 | 4;

export const FPS_ALVO_MIN_ADAPT = 30;
export const FPS_ALVO_RECUPERACAO_ADAPT = 46;
export const AMOSTRAS_REDUZIR_ADAPT = 2;
export const AMOSTRAS_RECUPERAR_ADAPT = 6;
export const COOLDOWN_REDUZIR_ADAPT_MS = 1200;
export const COOLDOWN_RECUPERAR_ADAPT_MS = 2800;

export interface EstadoAdaptadorGpu {
  nivel: NivelAdaptativoGpu;
  amostrasAbaixo: number;
  amostrasAcima: number;
  ultimoAjusteMs: number;
}

export interface ConfigAdaptativaRender {
  nivel: NivelAdaptativoGpu;
  pixelRatio: number;
  usarComposer: boolean;
  usarFxaa: boolean;
  /** Intervalo mínimo entre atualizações do shadowMap em movimento (ms). */
  intervaloSombraMovMs: number;
  /** Intervalo mínimo entre atualizações do shadowMap parado (ms). */
  intervaloSombraParadoMs: number;
}

export function criarEstadoAdaptadorGpu(): EstadoAdaptadorGpu {
  return {
    nivel: 0,
    amostrasAbaixo: 0,
    amostrasAcima: 0,
    ultimoAjusteMs: 0,
  };
}

export function resetarEstadoAdaptadorGpu(agoraMs = 0): EstadoAdaptadorGpu {
  return {
    nivel: 0,
    amostrasAbaixo: 0,
    amostrasAcima: 0,
    ultimoAjusteMs: agoraMs,
  };
}

/**
 * Calcula a configuração efetiva de pixelRatio, pós-processamento e cadência de sombras
 * para um dado nível adaptativo, qualidade escolhida e dispositivo.
 */
export function obterConfigAdaptativaRender(
  nivel: NivelAdaptativoGpu,
  qualidade: QualidadeGrafica,
  devicePixelRatio: number,
  isSoftwareGl: boolean,
): ConfigAdaptativaRender {
  if (isSoftwareGl) {
    return {
      nivel: 0,
      pixelRatio: 1,
      usarComposer: false,
      usarFxaa: false,
      intervaloSombraMovMs: 0,
      intervaloSombraParadoMs: 0,
    };
  }

  const dprBase = Math.max(1, Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1);
  const prMaxQualidade = qualidade === 'alta' ? Math.min(dprBase, 1.5) : 1.0;

  let pixelRatio = prMaxQualidade;
  if (nivel >= 4) pixelRatio = Math.min(prMaxQualidade, 0.75);
  else if (nivel >= 3) pixelRatio = Math.min(prMaxQualidade, 0.85);
  else if (nivel >= 2) pixelRatio = Math.min(prMaxQualidade, 1.0);

  const usarComposer = qualidade === 'alta' && nivel < 2;
  const usarFxaa = usarComposer && nivel < 1;

  const intervaloSombraMovMs = nivel >= 4 ? 150 : nivel >= 3 ? 100 : nivel >= 2 ? 60 : 33;
  const intervaloSombraParadoMs = nivel >= 4 ? 320 : nivel >= 3 ? 260 : 180;

  return {
    nivel,
    pixelRatio,
    usarComposer,
    usarFxaa,
    intervaloSombraMovMs,
    intervaloSombraParadoMs,
  };
}

/**
 * Atualiza o nível adaptativo com histerese e cooldown para evitar oscilações.
 */
export function atualizarEstadoAdaptadorGpu(
  estado: EstadoAdaptadorGpu,
  fps: number,
  agoraMs: number,
  habilitado = true,
): { estado: EstadoAdaptadorGpu; mudouNivel: boolean } {
  if (!habilitado || !Number.isFinite(fps) || fps <= 0) {
    return { estado, mudouNivel: false };
  }

  if (fps < FPS_ALVO_MIN_ADAPT) {
    const amostrasAbaixo = estado.amostrasAbaixo + 1;
    if (
      estado.nivel < 4 &&
      amostrasAbaixo >= AMOSTRAS_REDUZIR_ADAPT &&
      agoraMs - estado.ultimoAjusteMs >= COOLDOWN_REDUZIR_ADAPT_MS
    ) {
      return {
        estado: {
          nivel: (estado.nivel + 1) as NivelAdaptativoGpu,
          amostrasAbaixo: 0,
          amostrasAcima: 0,
          ultimoAjusteMs: agoraMs,
        },
        mudouNivel: true,
      };
    }
    return {
      estado: { ...estado, amostrasAbaixo, amostrasAcima: 0 },
      mudouNivel: false,
    };
  }

  if (fps >= FPS_ALVO_RECUPERACAO_ADAPT && estado.nivel > 0) {
    const amostrasAcima = estado.amostrasAcima + 1;
    if (
      amostrasAcima >= AMOSTRAS_RECUPERAR_ADAPT &&
      agoraMs - estado.ultimoAjusteMs >= COOLDOWN_RECUPERAR_ADAPT_MS
    ) {
      return {
        estado: {
          nivel: (estado.nivel - 1) as NivelAdaptativoGpu,
          amostrasAbaixo: 0,
          amostrasAcima: 0,
          ultimoAjusteMs: agoraMs,
        },
        mudouNivel: true,
      };
    }
    return {
      estado: { ...estado, amostrasAbaixo: 0, amostrasAcima },
      mudouNivel: false,
    };
  }

  if (estado.amostrasAbaixo === 0 && estado.amostrasAcima === 0) {
    return { estado, mudouNivel: false };
  }
  return {
    estado: { ...estado, amostrasAbaixo: 0, amostrasAcima: 0 },
    mudouNivel: false,
  };
}

/**
 * Decide se o shadowMap deve ser re-renderizado neste frame (evita re-rasterizar
 * sombras a 60–120 Hz quando câmera, sol e mundo estão estáveis).
 */
export function deveAtualizarShadowMap(
  agoraMs: number,
  ultimaAtualizacaoMs: number,
  moveuOuSolMudou: boolean,
  intervaloMovMs: number,
  intervaloParadoMs: number,
): boolean {
  if (ultimaAtualizacaoMs < 0) return true;
  const decorrido = agoraMs - ultimaAtualizacaoMs;
  return moveuOuSolMudou ? decorrido >= intervaloMovMs : decorrido >= intervaloParadoMs;
}
