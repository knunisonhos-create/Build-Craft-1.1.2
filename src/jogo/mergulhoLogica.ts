/**
 * Regras puras do sistema de mergulho e oxigênio debaixo d'água.
 * - O jogador tem exatamente 10s de ar ao mergulhar (cabeça/câmera abaixo da lâmina d'água).
 * - Ao emergir, o ar recupera rapidamente até o máximo.
 * - Com o ar zerado debaixo d'água, sofre dano periódico por afogamento.
 */

export const AR_MAX_SUBMERSO_SEG = 10;
export const RECUPERACAO_AR_POR_SEG = 3.5;
export const INTERVALO_DANO_AFOGAMENTO_SEG = 1.0;
export const DANO_AFOGAMENTO_POR_TICK = 4;
export const HISTERESE_SUBMERSAO_METROS = 0.04;

export interface EstadoMergulho {
  submerso: boolean;
  arSeg: number;
  acumuloDanoSeg: number;
}

export interface ResultadoAtualizacaoMergulho {
  estado: EstadoMergulho;
  danoAfogamento: number;
}

export function criarEstadoMergulhoInicial(): EstadoMergulho {
  return {
    submerso: false,
    arSeg: AR_MAX_SUBMERSO_SEG,
    acumuloDanoSeg: 0,
  };
}

/**
 * Avalia se os olhos/câmera do jogador estão realmente submersos sob a superfície da água.
 * Usa histerese leve para evitar piscar o filtro azul devido à ondulação/bobbing.
 */
export function estaCameraSubmersa(params: {
  naAgua: boolean;
  ehGelo: boolean;
  voando: boolean;
  eyeY: number;
  nivelAgua: number | null | undefined;
  jaSubmerso: boolean;
}): boolean {
  if (!params.naAgua || params.ehGelo || params.voando) return false;
  if (typeof params.nivelAgua !== 'number' || !Number.isFinite(params.nivelAgua)) return false;
  if (!Number.isFinite(params.eyeY)) return false;
  const limiar = params.jaSubmerso
    ? params.nivelAgua + HISTERESE_SUBMERSAO_METROS
    : params.nivelAgua - HISTERESE_SUBMERSAO_METROS;
  return params.eyeY < limiar;
}

export function atualizarEstadoMergulho(
  estado: EstadoMergulho,
  submerso: boolean,
  dtSeg: number,
): ResultadoAtualizacaoMergulho {
  const dt = Number.isFinite(dtSeg) && dtSeg > 0 ? Math.min(dtSeg, 0.5) : 0;
  if (dt === 0 && submerso === estado.submerso) {
    return { estado, danoAfogamento: 0 };
  }

  if (submerso) {
    let arSeg = Math.max(0, estado.arSeg - dt);
    let acumuloDanoSeg = estado.acumuloDanoSeg;
    let danoAfogamento = 0;

    if (arSeg <= 0) {
      acumuloDanoSeg += dt;
      while (acumuloDanoSeg >= INTERVALO_DANO_AFOGAMENTO_SEG) {
        acumuloDanoSeg -= INTERVALO_DANO_AFOGAMENTO_SEG;
        danoAfogamento += DANO_AFOGAMENTO_POR_TICK;
      }
    } else {
      acumuloDanoSeg = 0;
    }

    return {
      estado: { submerso: true, arSeg, acumuloDanoSeg },
      danoAfogamento,
    };
  }

  const novoAr = Math.min(AR_MAX_SUBMERSO_SEG, estado.arSeg + dt * RECUPERACAO_AR_POR_SEG);
  if (
    !estado.submerso &&
    novoAr === estado.arSeg &&
    estado.acumuloDanoSeg === 0
  ) {
    return { estado, danoAfogamento: 0 };
  }

  return {
    estado: { submerso: false, arSeg: novoAr, acumuloDanoSeg: 0 },
    danoAfogamento: 0,
  };
}

export function formatarArRestanteSeg(arSeg: number): string {
  const clamped = Math.max(0, Math.min(AR_MAX_SUBMERSO_SEG, arSeg));
  return `${Math.ceil(clamped)}s`;
}
