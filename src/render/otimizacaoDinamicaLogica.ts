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

// ─────────────────────────────────────────────────────────────────────────────
// Controlador Adaptativo Unificado:
// Separa distância do horizonte macro, chunks detalhados e objetos, tratando
// 30 FPS como piso mínimo de segurança (não meta) e reagindo a CPU/GPU/uploads/memória.
// ─────────────────────────────────────────────────────────────────────────────

export const FPS_ALVO_EXPANSAO = 40;
export const FPS_ALVO_MANTER_MIN = 35;
export const FPS_LIMITE_SECUNDARIO = 30;

export const RAIO_HORIZONTE_MIN = 36;
export const RAIO_HORIZONTE_PADRAO = 56;
export const RAIO_HORIZONTE_MAX = 80;
export const RAIO_HORIZONTE_VOO_MAX = 88;
export const PASSO_AJUSTE_HORIZONTE = 4;

export const CPU_FRAME_MARGEM_MAX_MS = 14.5;
export const GPU_FRAME_MARGEM_MAX_MS = 14.5;
export const CPU_FRAME_CRITICO_MS = 28.0;
export const GPU_FRAME_CRITICO_MS = 28.0;
export const UPLOADS_FOLGA_MAX = 6;
export const UPLOADS_ALTO_LIMITE = 14;
export const CHUNKS_ATIVOS_FOLGA_LIMITE = 2600;
export const PRESSAO_MEMORIA_ALTA = 0.78;
export const PRESSAO_MEMORIA_CRITICA = 0.9;

export const AMOSTRAS_EXPANSAO_ALCANCE = 3;
export const AMOSTRAS_REDUCAO_PROTECAO = 2;
export const AMOSTRAS_RECUPERACAO_PROTECAO = 4;
export const COOLDOWN_EXPANSAO_HORIZONTE_MS = 2200;
export const COOLDOWN_REDUCAO_PROTECAO_MS = 1100;
export const COOLDOWN_RECUPERACAO_PROTECAO_MS = 2400;

export type FaixaDesempenhoControlador = 'folga' | 'estavel' | 'preventivo' | 'protecao' | 'critico';

/**
 * Degraus de proteção abaixo de 30 FPS (em ordem crescente de corte):
 * 0 = qualidade normal (pode expandir horizonte se FPS > 40 e houver margem)
 * 1 = modo preventivo (30–35 FPS ou fila/memória alta): trava expansão e reduz tarefas secundárias
 * 2 = corta objetos pequenos/recursos e uploads de reserva
 * 3 = desativa sombras e reduz/oculta grama
 * 4 = reduz alcance de árvores/rochas distantes e encolhe horizonte macro
 * 5 = crítico: reduz raio de chunks detalhados e libera alívio máximo de GPU
 */
export type NivelProtecaoFps = 0 | 1 | 2 | 3 | 4 | 5;
export type NivelReflexoAgua = 0 | 1 | 2 | 3;
export type ModoReflexoAgua = 'desligado' | 'ceu' | 'planar';

export interface ConfigReflexoAgua {
  modo: ModoReflexoAgua;
  escalaResolucao: number;
  intervaloMs: number;
  farMax: number;
  intensidadePlanar: number;
}

export interface MetricasDesempenhoControlador {
  fps: number;
  cpuFrameMs: number;
  gpuFrameMs: number | null;
  uploadsPendentes: number;
  chunksAtivos: number;
  pressaoMemoria: number;
}

export interface EstadoControladorAlcance {
  habilitado: boolean;
  nivelProtecao: NivelProtecaoFps;
  faixaAtual: FaixaDesempenhoControlador;
  raioBaseChunksDetalhados: number;
  raioChunksDetalhados: number;
  raioBaseHorizonteChunks: number;
  raioHorizonteChunks: number;
  escalaObjetosGrandes: number;
  escalaObjetosPequenos: number;
  escalaGrama: number;
  sombrasPermitidas: boolean;
  reduzirTarefasSecundarias: boolean;
  permitirUploadReserva: boolean;
  nivelReflexoAgua: NivelReflexoAgua;
  ventoVegetacaoPermitido: boolean;
  particulasExtrasEscala: number;
  bumpTerrenoPermitido: boolean;
  fpsMedioRecente: number;
  cpuMedioMs: number;
  gpuMedioMs: number | null;
  amostrasAbaixo30: number;
  amostrasPreventivas: number;
  amostrasEstaveis: number;
  amostrasFolga: number;
  ultimoAjusteMs: number;
  ultimoAjusteHorizonteMs: number;
}

const clampNum = (v: number, min: number, max: number): number =>
  v < min ? min : v > max ? max : v;

export function limitarRaioHorizonteChunks(raio: number, modoVoo = false): number {
  const maxR = modoVoo ? RAIO_HORIZONTE_VOO_MAX : RAIO_HORIZONTE_MAX;
  if (!Number.isFinite(raio)) return RAIO_HORIZONTE_PADRAO;
  return Math.max(RAIO_HORIZONTE_MIN, Math.min(maxR, Math.round(raio)));
}

function calcularPerfilPorNivel(
  nivel: NivelProtecaoFps,
  escalaGrandesAtual: number,
): {
  escalaObjetosGrandes: number;
  escalaObjetosPequenos: number;
  escalaGrama: number;
  sombrasPermitidas: boolean;
  reduzirTarefasSecundarias: boolean;
  permitirUploadReserva: boolean;
  nivelReflexoAgua: NivelReflexoAgua;
  ventoVegetacaoPermitido: boolean;
  particulasExtrasEscala: number;
  bumpTerrenoPermitido: boolean;
} {
  switch (nivel) {
    case 0:
      return {
        escalaObjetosGrandes: Math.max(1.0, Math.min(1.12, escalaGrandesAtual)),
        escalaObjetosPequenos: 1.0,
        escalaGrama: 1.0,
        sombrasPermitidas: true,
        reduzirTarefasSecundarias: false,
        permitirUploadReserva: true,
        nivelReflexoAgua: 3,
        ventoVegetacaoPermitido: true,
        particulasExtrasEscala: 1.0,
        bumpTerrenoPermitido: true,
      };
    case 1:
      return {
        escalaObjetosGrandes: 1.0,
        escalaObjetosPequenos: 0.85,
        escalaGrama: 0.9,
        sombrasPermitidas: true,
        reduzirTarefasSecundarias: true,
        permitirUploadReserva: true,
        nivelReflexoAgua: 2,
        ventoVegetacaoPermitido: false,
        particulasExtrasEscala: 0.6,
        bumpTerrenoPermitido: true,
      };
    case 2:
      return {
        escalaObjetosGrandes: 0.95,
        escalaObjetosPequenos: 0.45,
        escalaGrama: 0.65,
        sombrasPermitidas: true,
        reduzirTarefasSecundarias: true,
        permitirUploadReserva: false,
        nivelReflexoAgua: 1,
        ventoVegetacaoPermitido: false,
        particulasExtrasEscala: 0.25,
        bumpTerrenoPermitido: true,
      };
    case 3:
      return {
        escalaObjetosGrandes: 0.85,
        escalaObjetosPequenos: 0.0,
        escalaGrama: 0.0,
        sombrasPermitidas: false,
        reduzirTarefasSecundarias: true,
        permitirUploadReserva: false,
        nivelReflexoAgua: 0,
        ventoVegetacaoPermitido: false,
        particulasExtrasEscala: 0.0,
        bumpTerrenoPermitido: false,
      };
    case 4:
      return {
        escalaObjetosGrandes: 0.72,
        escalaObjetosPequenos: 0.0,
        escalaGrama: 0.0,
        sombrasPermitidas: false,
        reduzirTarefasSecundarias: true,
        permitirUploadReserva: false,
        nivelReflexoAgua: 0,
        ventoVegetacaoPermitido: false,
        particulasExtrasEscala: 0.0,
        bumpTerrenoPermitido: false,
      };
    case 5:
      return {
        escalaObjetosGrandes: 0.62,
        escalaObjetosPequenos: 0.0,
        escalaGrama: 0.0,
        sombrasPermitidas: false,
        reduzirTarefasSecundarias: true,
        permitirUploadReserva: false,
        nivelReflexoAgua: 0,
        ventoVegetacaoPermitido: false,
        particulasExtrasEscala: 0.0,
        bumpTerrenoPermitido: false,
      };
  }
}

export function calcularConfigReflexoAgua(
  nivelReflexo: NivelReflexoAgua,
  qualidade: 'baixa' | 'media' | 'alta',
  isSoftwareGl: boolean,
  submerso: boolean,
  modoJogo: boolean,
): ConfigReflexoAgua {
  if (submerso) {
    return { modo: 'desligado', escalaResolucao: 0, intervaloMs: 0, farMax: 0, intensidadePlanar: 0 };
  }
  if (isSoftwareGl || qualidade === 'baixa' || !modoJogo || nivelReflexo <= 0) {
    return { modo: 'ceu', escalaResolucao: 0, intervaloMs: 0, farMax: 0, intensidadePlanar: 0 };
  }
  if (qualidade === 'media') {
    if (nivelReflexo >= 3) {
      return { modo: 'planar', escalaResolucao: 0.28, intervaloMs: 85, farMax: 240, intensidadePlanar: 0.72 };
    }
    if (nivelReflexo === 2) {
      return { modo: 'planar', escalaResolucao: 0.24, intervaloMs: 130, farMax: 200, intensidadePlanar: 0.62 };
    }
    return { modo: 'ceu', escalaResolucao: 0, intervaloMs: 0, farMax: 0, intensidadePlanar: 0 };
  }
  if (nivelReflexo >= 3) {
    return { modo: 'planar', escalaResolucao: 0.34, intervaloMs: 55, farMax: 320, intensidadePlanar: 0.88 };
  }
  if (nivelReflexo === 2) {
    return { modo: 'planar', escalaResolucao: 0.27, intervaloMs: 95, farMax: 250, intensidadePlanar: 0.76 };
  }
  return { modo: 'planar', escalaResolucao: 0.21, intervaloMs: 165, farMax: 190, intensidadePlanar: 0.62 };
}

export function criarControladorAlcance(
  raioBaseChunks = RAIO_CHUNKS_PADRAO,
  habilitada = true,
  raioBaseHorizonte = RAIO_HORIZONTE_PADRAO,
): EstadoControladorAlcance {
  const baseChunks = limitarRaioChunks(raioBaseChunks);
  const baseHoriz = limitarRaioHorizonteChunks(Math.max(raioBaseHorizonte, baseChunks + 24));
  return {
    habilitado: habilitada,
    nivelProtecao: 0,
    faixaAtual: 'estavel',
    raioBaseChunksDetalhados: baseChunks,
    raioChunksDetalhados: baseChunks,
    raioBaseHorizonteChunks: baseHoriz,
    raioHorizonteChunks: baseHoriz,
    escalaObjetosGrandes: 1.0,
    escalaObjetosPequenos: 1.0,
    escalaGrama: 1.0,
    sombrasPermitidas: true,
    reduzirTarefasSecundarias: false,
    permitirUploadReserva: true,
    nivelReflexoAgua: 3,
    ventoVegetacaoPermitido: true,
    particulasExtrasEscala: 1.0,
    bumpTerrenoPermitido: true,
    fpsMedioRecente: 0,
    cpuMedioMs: 0,
    gpuMedioMs: null,
    amostrasAbaixo30: 0,
    amostrasPreventivas: 0,
    amostrasEstaveis: 0,
    amostrasFolga: 0,
    ultimoAjusteMs: 0,
    ultimoAjusteHorizonteMs: 0,
  };
}

export function definirBaseControladorAlcance(
  estado: EstadoControladorAlcance,
  novoRaioBaseChunks: number,
  agoraMs = 0,
): EstadoControladorAlcance {
  const baseChunks = limitarRaioChunks(novoRaioBaseChunks);
  const baseHoriz = limitarRaioHorizonteChunks(Math.max(RAIO_HORIZONTE_PADRAO, baseChunks + 24));
  const perfil = calcularPerfilPorNivel(0, 1.0);
  return {
    ...estado,
    nivelProtecao: 0,
    faixaAtual: 'estavel',
    raioBaseChunksDetalhados: baseChunks,
    raioChunksDetalhados: baseChunks,
    raioBaseHorizonteChunks: baseHoriz,
    raioHorizonteChunks: baseHoriz,
    ...perfil,
    amostrasAbaixo30: 0,
    amostrasPreventivas: 0,
    amostrasEstaveis: 0,
    amostrasFolga: 0,
    ultimoAjusteMs: agoraMs,
    ultimoAjusteHorizonteMs: agoraMs,
  };
}

export function definirHabilitadoControladorAlcance(
  estado: EstadoControladorAlcance,
  habilitado: boolean,
  agoraMs = 0,
): EstadoControladorAlcance {
  if (!habilitado) {
    const perfil = calcularPerfilPorNivel(0, 1.0);
    return {
      ...estado,
      habilitado: false,
      nivelProtecao: 0,
      faixaAtual: 'estavel',
      raioChunksDetalhados: estado.raioBaseChunksDetalhados,
      raioHorizonteChunks: estado.raioBaseHorizonteChunks,
      ...perfil,
      amostrasAbaixo30: 0,
      amostrasPreventivas: 0,
      amostrasEstaveis: 0,
      amostrasFolga: 0,
      ultimoAjusteMs: agoraMs,
      ultimoAjusteHorizonteMs: agoraMs,
    };
  }
  return {
    ...estado,
    habilitado: true,
    amostrasAbaixo30: 0,
    amostrasPreventivas: 0,
    amostrasEstaveis: 0,
    amostrasFolga: 0,
    ultimoAjusteMs: agoraMs,
    ultimoAjusteHorizonteMs: agoraMs,
  };
}

export function avaliarMargemProcessamento(
  estado: Pick<EstadoControladorAlcance, 'fpsMedioRecente' | 'cpuMedioMs' | 'gpuMedioMs'>,
  metricas: Pick<MetricasDesempenhoControlador, 'uploadsPendentes' | 'chunksAtivos' | 'pressaoMemoria'>,
): boolean {
  if (estado.fpsMedioRecente <= FPS_ALVO_EXPANSAO) return false;
  if (estado.cpuMedioMs > CPU_FRAME_MARGEM_MAX_MS) return false;
  if (estado.gpuMedioMs !== null && estado.gpuMedioMs > GPU_FRAME_MARGEM_MAX_MS) return false;
  if (metricas.uploadsPendentes > UPLOADS_FOLGA_MAX) return false;
  if (metricas.chunksAtivos > CHUNKS_ATIVOS_FOLGA_LIMITE) return false;
  if (metricas.pressaoMemoria >= PRESSAO_MEMORIA_ALTA) return false;
  return true;
}

/**
 * Atualiza o controlador adaptativo unificado de distância visual e proteção de FPS:
 * - > 40 FPS (com margem de CPU/GPU/uploads/memória): recupera qualidade e expande horizonte gradualmente.
 * - 35–40 FPS: mantém alcance atual.
 * - 30–35 FPS: bloqueia expansão e reduz tarefas secundárias.
 * - < 30 FPS (ou pressão crítica de CPU/GPU/memória): reduz progressivamente objetos pequenos -> sombras -> grama -> uploads -> objetos grandes/horizonte -> raio de chunks detalhados.
 */
export function atualizarControladorAlcance(
  estado: EstadoControladorAlcance,
  metricas: MetricasDesempenhoControlador,
  agoraMs: number,
  modoVoo = false,
): {
  estado: EstadoControladorAlcance;
  mudouChunks: boolean;
  mudouHorizonte: boolean;
  mudouQualidade: boolean;
} {
  if (!Number.isFinite(metricas.fps) || metricas.fps <= 0) {
    return { estado, mudouChunks: false, mudouHorizonte: false, mudouQualidade: false };
  }

  const fpsClamped = clampNum(metricas.fps, 1, 240);
  const cpuValido = Number.isFinite(metricas.cpuFrameMs) && metricas.cpuFrameMs > 0
    ? clampNum(metricas.cpuFrameMs, 0.2, 200)
    : (estado.cpuMedioMs > 0 ? estado.cpuMedioMs : 8);
  const gpuValido = metricas.gpuFrameMs !== null && Number.isFinite(metricas.gpuFrameMs) && metricas.gpuFrameMs > 0
    ? clampNum(metricas.gpuFrameMs, 0.2, 200)
    : null;

  const fpsMedioRecente = estado.fpsMedioRecente > 0
    ? estado.fpsMedioRecente * 0.55 + fpsClamped * 0.45
    : fpsClamped;
  const cpuMedioMs = estado.cpuMedioMs > 0
    ? estado.cpuMedioMs * 0.6 + cpuValido * 0.4
    : cpuValido;
  const gpuMedioMs = gpuValido !== null
    ? (estado.gpuMedioMs !== null ? estado.gpuMedioMs * 0.6 + gpuValido * 0.4 : gpuValido)
    : estado.gpuMedioMs;

  if (!estado.habilitado) {
    return {
      estado: {
        ...estado,
        fpsMedioRecente,
        cpuMedioMs,
        gpuMedioMs,
      },
      mudouChunks: false,
      mudouHorizonte: false,
      mudouQualidade: false,
    };
  }

  const pressaoMem = clampNum(Number.isFinite(metricas.pressaoMemoria) ? metricas.pressaoMemoria : 0, 0, 1);
  const uploads = Math.max(0, Math.round(metricas.uploadsPendentes));
  const chunksAtivos = Math.max(0, Math.round(metricas.chunksAtivos));

  const pressaoCritica =
    pressaoMem >= PRESSAO_MEMORIA_CRITICA ||
    cpuMedioMs >= CPU_FRAME_CRITICO_MS ||
    (gpuMedioMs !== null && gpuMedioMs >= GPU_FRAME_CRITICO_MS);
  const pressaoModerada =
    pressaoMem >= PRESSAO_MEMORIA_ALTA ||
    uploads >= UPLOADS_ALTO_LIMITE ||
    cpuMedioMs > 20 ||
    (gpuMedioMs !== null && gpuMedioMs > 20);

  // 1. Abaixo de 30 FPS (ou pressão crítica de CPU/GPU/memória): proteção progressiva
  if (fpsMedioRecente < FPS_LIMITE_SECUNDARIO || pressaoCritica) {
    const amostrasAbaixo30 = estado.amostrasAbaixo30 + 1;
    const critico = estado.nivelProtecao >= 5 || (fpsMedioRecente < 22 && estado.nivelProtecao >= 4);
    const faixaAtual: FaixaDesempenhoControlador = critico ? 'critico' : 'protecao';

    if (
      amostrasAbaixo30 >= AMOSTRAS_REDUCAO_PROTECAO &&
      agoraMs - estado.ultimoAjusteMs >= COOLDOWN_REDUCAO_PROTECAO_MS
    ) {
      let novoNivel = estado.nivelProtecao;
      let novoRaioChunks = estado.raioChunksDetalhados;
      let novoRaioHorizonte = estado.raioHorizonteChunks;

      if (estado.nivelProtecao < 2) {
        novoNivel = 2;
      } else if (estado.nivelProtecao < 5) {
        novoNivel = (estado.nivelProtecao + 1) as NivelProtecaoFps;
      } else if (estado.raioChunksDetalhados > RAIO_CHUNKS_MIN) {
        novoRaioChunks = Math.max(RAIO_CHUNKS_MIN, estado.raioChunksDetalhados - PASSO_AJUSTE_CHUNKS);
      }

      if (novoNivel >= 4) {
        const pisoHoriz = limitarRaioHorizonteChunks(Math.max(RAIO_HORIZONTE_MIN, novoRaioChunks + 18), modoVoo);
        if (novoRaioHorizonte > pisoHoriz) {
          novoRaioHorizonte = Math.max(pisoHoriz, novoRaioHorizonte - PASSO_AJUSTE_HORIZONTE);
        }
      }

      const perfil = calcularPerfilPorNivel(novoNivel, 1.0);
      const mudouChunks = novoRaioChunks !== estado.raioChunksDetalhados;
      const mudouHorizonte = novoRaioHorizonte !== estado.raioHorizonteChunks;
      const mudouQualidade =
        novoNivel !== estado.nivelProtecao ||
        perfil.sombrasPermitidas !== estado.sombrasPermitidas ||
        perfil.escalaGrama !== estado.escalaGrama ||
        perfil.escalaObjetosPequenos !== estado.escalaObjetosPequenos ||
        perfil.nivelReflexoAgua !== estado.nivelReflexoAgua ||
        perfil.ventoVegetacaoPermitido !== estado.ventoVegetacaoPermitido ||
        perfil.particulasExtrasEscala !== estado.particulasExtrasEscala ||
        perfil.bumpTerrenoPermitido !== estado.bumpTerrenoPermitido;

      return {
        estado: {
          ...estado,
          nivelProtecao: novoNivel,
          faixaAtual: novoNivel >= 5 && novoRaioChunks < estado.raioBaseChunksDetalhados ? 'critico' : faixaAtual,
          raioChunksDetalhados: novoRaioChunks,
          raioHorizonteChunks: novoRaioHorizonte,
          ...perfil,
          fpsMedioRecente,
          cpuMedioMs,
          gpuMedioMs,
          amostrasAbaixo30: 0,
          amostrasPreventivas: 0,
          amostrasEstaveis: 0,
          amostrasFolga: 0,
          ultimoAjusteMs: agoraMs,
          ultimoAjusteHorizonteMs: mudouHorizonte ? agoraMs : estado.ultimoAjusteHorizonteMs,
        },
        mudouChunks,
        mudouHorizonte,
        mudouQualidade,
      };
    }

    return {
      estado: {
        ...estado,
        faixaAtual,
        fpsMedioRecente,
        cpuMedioMs,
        gpuMedioMs,
        amostrasAbaixo30,
        amostrasPreventivas: 0,
        amostrasEstaveis: 0,
        amostrasFolga: 0,
      },
      mudouChunks: false,
      mudouHorizonte: false,
      mudouQualidade: false,
    };
  }

  // 2. Entre 30 e 35 FPS (ou pressão moderada de fila/memória): impedir aumento e reduzir tarefas secundárias
  if (fpsMedioRecente < FPS_ALVO_MANTER_MIN || pressaoModerada) {
    const amostrasPreventivas = estado.amostrasPreventivas + 1;
    let novoNivel = estado.nivelProtecao;
    let mudouQualidade = false;
    let ultimoAjusteMs = estado.ultimoAjusteMs;

    if (
      estado.nivelProtecao === 0 &&
      amostrasPreventivas >= 2 &&
      agoraMs - estado.ultimoAjusteMs >= COOLDOWN_REDUCAO_PROTECAO_MS
    ) {
      novoNivel = 1;
      mudouQualidade = true;
      ultimoAjusteMs = agoraMs;
    }

    const perfil = calcularPerfilPorNivel(novoNivel, estado.escalaObjetosGrandes);
    return {
      estado: {
        ...estado,
        nivelProtecao: novoNivel,
        faixaAtual: 'preventivo',
        ...perfil,
        reduzirTarefasSecundarias: true,
        permitirUploadReserva: novoNivel <= 1 && uploads <= 4,
        fpsMedioRecente,
        cpuMedioMs,
        gpuMedioMs,
        amostrasAbaixo30: 0,
        amostrasPreventivas: mudouQualidade ? 0 : amostrasPreventivas,
        amostrasEstaveis: 0,
        amostrasFolga: 0,
        ultimoAjusteMs,
      },
      mudouChunks: false,
      mudouHorizonte: false,
      mudouQualidade,
    };
  }

  // 3. Entre 35 e 40 FPS: manter o alcance atual sem mudanças bruscas
  if (fpsMedioRecente <= FPS_ALVO_EXPANSAO) {
    return {
      estado: {
        ...estado,
        faixaAtual: 'estavel',
        fpsMedioRecente,
        cpuMedioMs,
        gpuMedioMs,
        amostrasAbaixo30: 0,
        amostrasPreventivas: 0,
        amostrasEstaveis: estado.amostrasEstaveis + 1,
        amostrasFolga: 0,
      },
      mudouChunks: false,
      mudouHorizonte: false,
      mudouQualidade: false,
    };
  }

  // 4. Acima de 40 FPS: recuperar qualidade gradualmente e expandir horizonte se houver margem
  const amostrasFolga = estado.amostrasFolga + 1;
  const temMargem = avaliarMargemProcessamento(
    { fpsMedioRecente, cpuMedioMs, gpuMedioMs },
    { uploadsPendentes: uploads, chunksAtivos, pressaoMemoria: pressaoMem },
  );

  // 4a. Recupera primeiro o raio de chunks detalhados se havia sido reduzido em estado crítico
  if (
    estado.raioChunksDetalhados < estado.raioBaseChunksDetalhados &&
    amostrasFolga >= AMOSTRAS_RECUPERACAO_PROTECAO &&
    agoraMs - estado.ultimoAjusteMs >= COOLDOWN_RECUPERACAO_PROTECAO_MS
  ) {
    const novoRaioChunks = Math.min(
      estado.raioBaseChunksDetalhados,
      estado.raioChunksDetalhados + PASSO_AJUSTE_CHUNKS,
    );
    return {
      estado: {
        ...estado,
        faixaAtual: 'folga',
        raioChunksDetalhados: novoRaioChunks,
        fpsMedioRecente,
        cpuMedioMs,
        gpuMedioMs,
        amostrasAbaixo30: 0,
        amostrasPreventivas: 0,
        amostrasEstaveis: 0,
        amostrasFolga: 0,
        ultimoAjusteMs: agoraMs,
      },
      mudouChunks: novoRaioChunks !== estado.raioChunksDetalhados,
      mudouHorizonte: false,
      mudouQualidade: false,
    };
  }

  // 4b. Recupera gradualmente 1 degrau de proteção por vez (sombras/grama/objetos)
  if (
    estado.nivelProtecao > 0 &&
    amostrasFolga >= AMOSTRAS_RECUPERACAO_PROTECAO &&
    agoraMs - estado.ultimoAjusteMs >= COOLDOWN_RECUPERACAO_PROTECAO_MS
  ) {
    const novoNivel = (estado.nivelProtecao - 1) as NivelProtecaoFps;
    const perfil = calcularPerfilPorNivel(novoNivel, 1.0);
    return {
      estado: {
        ...estado,
        nivelProtecao: novoNivel,
        faixaAtual: 'folga',
        ...perfil,
        fpsMedioRecente,
        cpuMedioMs,
        gpuMedioMs,
        amostrasAbaixo30: 0,
        amostrasPreventivas: 0,
        amostrasEstaveis: 0,
        amostrasFolga: 0,
        ultimoAjusteMs: agoraMs,
      },
      mudouChunks: false,
      mudouHorizonte: false,
      mudouQualidade: true,
    };
  }

  // 4c. Quando qualidade está restaurada e há margem real de CPU/GPU/uploads/memória, expande horizonte macro
  const maxHoriz = modoVoo ? RAIO_HORIZONTE_VOO_MAX : RAIO_HORIZONTE_MAX;
  if (
    estado.nivelProtecao === 0 &&
    temMargem &&
    amostrasFolga >= AMOSTRAS_EXPANSAO_ALCANCE &&
    agoraMs - estado.ultimoAjusteHorizonteMs >= COOLDOWN_EXPANSAO_HORIZONTE_MS
  ) {
    let novoHorizonte = estado.raioHorizonteChunks;
    let novaEscalaGrandes = estado.escalaObjetosGrandes;
    if (estado.raioHorizonteChunks < maxHoriz) {
      novoHorizonte = Math.min(maxHoriz, estado.raioHorizonteChunks + PASSO_AJUSTE_HORIZONTE);
    }
    if (estado.escalaObjetosGrandes < 1.12) {
      novaEscalaGrandes = Math.min(1.12, Number((estado.escalaObjetosGrandes + 0.04).toFixed(2)));
    }
    const mudouHorizonte = novoHorizonte !== estado.raioHorizonteChunks;
    const mudouQualidade = novaEscalaGrandes !== estado.escalaObjetosGrandes;
    return {
      estado: {
        ...estado,
        faixaAtual: 'folga',
        raioHorizonteChunks: novoHorizonte,
        escalaObjetosGrandes: novaEscalaGrandes,
        fpsMedioRecente,
        cpuMedioMs,
        gpuMedioMs,
        amostrasAbaixo30: 0,
        amostrasPreventivas: 0,
        amostrasEstaveis: 0,
        amostrasFolga: 0,
        ultimoAjusteHorizonteMs: agoraMs,
      },
      mudouChunks: false,
      mudouHorizonte,
      mudouQualidade,
    };
  }

  return {
    estado: {
      ...estado,
      faixaAtual: 'folga',
      fpsMedioRecente,
      cpuMedioMs,
      gpuMedioMs,
      amostrasAbaixo30: 0,
      amostrasPreventivas: 0,
      amostrasEstaveis: 0,
      amostrasFolga,
    },
    mudouChunks: false,
    mudouHorizonte: false,
    mudouQualidade: false,
  };
}

/** Suaviza transições de distância visual (fog / horizonte) sem saltos abruptos. */
export function suavizarAlcanceVisual(
  atual: number,
  alvo: number,
  dtSeg: number,
  taxa = 2.6,
): number {
  if (!Number.isFinite(alvo)) return atual;
  if (!Number.isFinite(atual) || Math.abs(alvo - atual) <= 0.02) return alvo;
  const f = 1 - Math.exp(-Math.max(0.1, taxa) * clampNum(dtSeg, 0, 0.25));
  return atual + (alvo - atual) * f;
}
