/**
 * Lógica pura dos indicadores visuais de dano (sem dependência de Three.js/DOM):
 * - Formatação de dano recebido por inimigos (laranja, subindo por 2 s) e pelo jogador (vermelho, lado esquerdo).
 * - Cálculo do ponto de colisão 3D seguro para projeção em tela.
 * - Projeção NDC -> pixels de tela com guarda contra câmera invertida.
 * - Curva de subida, escala inicial e esmaecimento em 2 segundos.
 */

export const DURACAO_DANO_INIMIGO_MS = 2000;
export const DURACAO_DANO_JOGADOR_MS = 2000;
export const MAX_INDICADORES_DANO_INIMIGO = 24;
export const MAX_INDICADORES_DANO_JOGADOR = 10;
export const DESLOCAMENTO_SUBIDA_INIMIGO_PX = 68;

export interface Ponto3D {
  x: number;
  y: number;
  z: number;
}

export interface ProjecaoTela {
  sx: number;
  sy: number;
  naFrente: boolean;
}

export interface EstadoAnimacaoDano {
  progresso: number;
  deslocamentoYPx: number;
  opacidade: number;
  escala: number;
  concluido: boolean;
}

/**
 * Formata o valor de dano exibido no HUD (ex.: 10 -> "-10").
 * Valores decimais (ex.: dano mitigado por armadura) são arredondados apenas na exibição,
 * garantindo mínimo de "-1" para qualquer dano positivo.
 */
export function formatarTextoDano(dano: number): string {
  if (!Number.isFinite(dano) || dano <= 0) return '';
  const arredondado = Math.max(1, Math.round(dano));
  return `-${arredondado}`;
}

/**
 * Calcula um ponto 3D seguro próximo à colisão real entre ataque e criatura,
 * evitando pontos exatamente sobre o olho da câmera quando o alvo está encostado.
 */
export function calcularPontoColisaoAtaque(params: {
  origem: Ponto3D;
  direcao: Ponto3D;
  alcance: number;
  t: number;
  alvoX: number;
  alvoY: number;
  alvoZ: number;
  alvoAltura: number;
}): Ponto3D {
  const { origem, direcao, alcance, t, alvoX, alvoY, alvoZ, alvoAltura } = params;
  const alt = Math.max(0.45, alvoAltura);
  const yMin = alvoY + 0.15;
  const yMax = alvoY + alt + 0.12;
  const yMeioAlvo = alvoY + alt * 0.65;

  const dirLen = Math.hypot(direcao.x, direcao.y, direcao.z) || 1;
  const dxN = direcao.x / dirLen;
  const dyN = direcao.y / dirLen;
  const dzN = direcao.z / dirLen;

  const tClamped = Math.max(0, Math.min(1, t));
  const dist = tClamped * Math.max(0, alcance);

  if (dist >= 0.45) {
    const px = origem.x + dxN * dist;
    const py = Math.max(yMin, Math.min(yMax, origem.y + dyN * dist));
    const pz = origem.z + dzN * dist;
    return { x: px, y: py, z: pz };
  }

  const distAlvo = Math.hypot(alvoX - origem.x, yMeioAlvo - origem.y, alvoZ - origem.z);
  if (distAlvo >= 0.45) {
    return { x: alvoX, y: yMeioAlvo, z: alvoZ };
  }

  return {
    x: origem.x + dxN * 0.55,
    y: Math.max(yMin, Math.min(yMax, origem.y + dyN * 0.55)),
    z: origem.z + dzN * 0.55,
  };
}

/**
 * Converte coordenadas NDC (-1..1) e profundidade no espaço da câmera (`camSpaceZ < 0` = na frente)
 * em coordenadas CSS de tela (px).
 */
export function converterNdcParaTela(
  ndcX: number,
  ndcY: number,
  camSpaceZ: number,
  largura: number,
  altura: number,
): ProjecaoTela {
  if (
    !Number.isFinite(ndcX) ||
    !Number.isFinite(ndcY) ||
    !Number.isFinite(camSpaceZ) ||
    camSpaceZ >= -0.15 ||
    largura <= 0 ||
    altura <= 0
  ) {
    return { sx: largura * 0.5, sy: altura * 0.45, naFrente: false };
  }
  const sx = (ndcX * 0.5 + 0.5) * largura;
  const sy = (-ndcY * 0.5 + 0.5) * altura;
  return { sx, sy, naFrente: true };
}

/**
 * Calcula estado visual do número de dano subindo por `duracaoMs` (padrão 2000 ms).
 */
export function calcularEstadoAnimacaoDano(
  decorridoMs: number,
  duracaoMs: number = DURACAO_DANO_INIMIGO_MS,
): EstadoAnimacaoDano {
  const dur = Math.max(1, duracaoMs);
  const p = Math.max(0, Math.min(1, decorridoMs / dur));
  // Subida com leve desaceleração (ease-out cúbico suave)
  const easeOut = 1 - Math.pow(1 - p, 2.2);
  const deslocamentoYPx = easeOut * DESLOCAMENTO_SUBIDA_INIMIGO_PX;
  // Mantém leitura plena nos primeiros 65% e esmaece até 2 s
  const opacidade = p < 0.65 ? 1 : Math.max(0, 1 - (p - 0.65) / 0.35);
  // Pequeno pop inicial nos primeiros 120 ms
  const escala = p < 0.06 ? 1.2 - (p / 0.06) * 0.2 : 1;
  return {
    progresso: p,
    deslocamentoYPx,
    opacidade,
    escala,
    concluido: decorridoMs >= dur,
  };
}
