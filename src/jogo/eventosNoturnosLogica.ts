/**
 * Lógica pura dos eventos noturnos:
 * 1. Lua Sangrenta (10% de chance por noite): lua e céu vermelhos, guardas não saem à noite,
 *    mundo cheio de diabretes voadores (50 HP, 10 dano) que dropam Fragmento da Lua de Sangue.
 * 2. Sinal no Céu (10% de chance por noite): estrela muito brilhante aponta uma direção;
 *    ao chegar durante a noite, um feixe de luz revela o Anjo flutuante, que concede
 *    uma bênção permanente (+20 vida, +15% dano ou +25 energia).
 * 3. O Sacrifício (10% de chance por noite): se o jogador estiver em uma vila entre 20:00 e 20:59,
 *    os NPCs pegam tochas, marcham ~200 tiles até uma fogueira com uma bruxa de vestes brancas
 *    e realizam um ritual onde 1 aldeão morre a cada 10s até a bruxa ser derrotada ou amanhecer.
 */

import {
  MUNDO_MAX_X,
  MUNDO_MAX_Z,
  MUNDO_MIN_X,
  MUNDO_MIN_Z,
} from '../tipos';

export const CHANCE_LUA_SANGRENTA = 0.10;
export const CHANCE_SINAL_CEU = 0.10;
export const CHANCE_SACRIFICIO = 0.10;

export const DIST_RITUAL_SACRIFICIO = 200;
export const INTERVALO_MORTE_SACRIFICIO_SEG = 10;
export const XP_RECOMPENSA_SACRIFICIO = 200;
export const DANO_MORADOR_SACRIFICIO = 3;
export const VIDA_BRUXA_SACRIFICIO = 120;
export const DANO_BRUXA_SACRIFICIO = 10;

export const VIDA_DIABRETE = 50;
export const DANO_DIABRETE = 10;

export const BENCAO_VIDA_VALOR = 20;
export const BENCAO_DANO_PCT = 0.15;
export const BENCAO_ENERGIA_VALOR = 25;

export const DIST_MIN_SINAL_CEU = 1000;
export const DIST_MAX_SINAL_CEU = 1650;
export const RAIO_INTERACAO_ANJO = 5.5;
export const RAIO_REVELACAO_FEIXE_ANJO = 240;

export type TipoEventoNoturno = 'nenhum' | 'lua_sangrenta' | 'sinal_ceu' | 'sacrificio';
export type FaseSacrificio = 'aguardando' | 'procissao' | 'ritual' | 'combate' | 'encerrado';
export type TipoBencaoAnjo = 'vida' | 'dano' | 'energia';

export interface EstadoBencaosAnjo {
  vida: number;
  dano: number;
  energia: number;
}

export interface BonusBencaosAnjo {
  vidaBonusPermanente: number;
  energiaBonusPermanente: number;
  multDanoPermanente: number;
}

export interface EstadoEventosNoturnos {
  /** Identificador inteiro da noite já sorteada (0 = nenhuma sorteada ainda). */
  noiteSorteada: number;
  evento: TipoEventoNoturno;
  /** Coordenadas de mundo do campo iluminado pelo Sinal no Céu. */
  estrelaMundoX: number;
  estrelaMundoZ: number;
  direcaoTexto: string;
  anjoReclamado: boolean;
  /** ID da vila afetada pelo evento O Sacrifício nesta noite. */
  sacrificioVilaId: string;
  /** Indica se a procissão de O Sacrifício já foi iniciada nesta noite. */
  sacrificioIniciado: boolean;
  /** Indica se O Sacrifício já terminou nesta noite (vitória, mortes ou amanhecer). */
  sacrificioEncerrado: boolean;
  /** Garante recompensa única de 200 XP (vila + jogador), inclusive após recarregar o save. */
  sacrificioRecompensaConcedida: boolean;
}

export function criarEstadoBencaosAnjoInicial(): EstadoBencaosAnjo {
  return { vida: 0, dano: 0, energia: 0 };
}

export function criarEstadoEventosNoturnosInicial(): EstadoEventosNoturnos {
  return {
    noiteSorteada: 0,
    evento: 'nenhum',
    estrelaMundoX: 0,
    estrelaMundoZ: 0,
    direcaoTexto: '',
    anjoReclamado: false,
    sacrificioVilaId: '',
    sacrificioIniciado: false,
    sacrificioEncerrado: false,
    sacrificioRecompensaConcedida: false,
  };
}

/**
 * Janela noturna oficial do jogo para eventos (18:00 até 05:59).
 */
export function ehNoiteEvento(hora: number): boolean {
  const h = ((hora % 24) + 24) % 24;
  return h >= 18 || h < 6;
}

/**
 * Janela de surgimento dos diabretes durante a Lua Sangrenta: após 21:00 até o amanhecer (05:59).
 */
export function ehHorarioDiabretesLuaSangrenta(hora: number): boolean {
  const h = ((hora % 24) + 24) % 24;
  return h >= 21 || h < 6;
}

/**
 * Janela para início de O Sacrifício: jogador dentro de uma vila entre 20:00 e 20:59.
 */
export function ehJanelaInicioSacrificio(hora: number): boolean {
  const h = ((hora % 24) + 24) % 24;
  return h >= 20 && h < 21;
}

/**
 * Se passar das 21:00 (ou amanhecer) sem o jogador estar em uma vila, O Sacrifício não acontece nessa noite.
 */
export function deveCancelarSacrificioPendente(hora: number): boolean {
  const h = ((hora % 24) + 24) % 24;
  return h >= 21 || h < 6;
}

/**
 * Calcula um índice estável para a noite atual (madrugada 00:00..05:59 pertence à mesma noite que começou às 18:00 do dia anterior).
 */
export function calcularIndiceNoite(dia: number, hora: number): number {
  const h = ((hora % 24) + 24) % 24;
  const d = Math.max(1, Math.floor(dia));
  return h < 6 ? Math.max(1, d - 1) : d;
}

/**
 * Calcula o índice estável da noite usando `horasNoMundo` (que inicia em 0 às 06:00 do Dia 1).
 * Como cada ciclo de 24h do mundo vai de 06:00 até 05:59 do dia seguinte, toda a janela noturna
 * (18:00..23:59 e 00:00..05:59) mantém o mesmo índice até o amanhecer real às 06:00.
 */
export function obterIndiceNoiteMundo(horasNoMundo: number): number {
  if (!Number.isFinite(horasNoMundo) || horasNoMundo <= 0) return 1;
  return Math.floor(horasNoMundo / 24) + 1;
}

/**
 * Sorteia o evento da noite. Cada um dos três eventos tem exatamente 10% de chance por noite (máx. 1 por noite).
 */
export function sortearEventoNoite(rng: () => number = Math.random): TipoEventoNoturno {
  const r = rng();
  const l1 = CHANCE_LUA_SANGRENTA;
  const l2 = Math.round((CHANCE_LUA_SANGRENTA + CHANCE_SINAL_CEU) * 1e6) / 1e6;
  const l3 = Math.round((CHANCE_LUA_SANGRENTA + CHANCE_SINAL_CEU + CHANCE_SACRIFICIO) * 1e6) / 1e6;
  if (r < l1) return 'lua_sangrenta';
  if (r < l2) return 'sinal_ceu';
  if (r < l3) return 'sacrificio';
  return 'nenhum';
}

/**
 * Avança o cronômetro de sacrifício apenas enquanto o círculo está formado e em ritual.
 * A cada INTERVALO_MORTE_SACRIFICIO_SEG (10s), sinaliza que o próximo aldeão deve caminhar até a fogueira.
 */
export function avancarTimerMorteSacrificio(
  timerAtualSeg: number,
  dtSeg: number,
  fase: FaseSacrificio,
): { novoTimerSeg: number; deveSacrificar: boolean } {
  if (fase !== 'ritual' || !Number.isFinite(dtSeg) || dtSeg <= 0) {
    return { novoTimerSeg: Math.max(0, timerAtualSeg), deveSacrificar: false };
  }
  const prox = Math.max(0, timerAtualSeg) + dtSeg;
  if (prox >= INTERVALO_MORTE_SACRIFICIO_SEG) {
    return {
      novoTimerSeg: prox - INTERVALO_MORTE_SACRIFICIO_SEG,
      deveSacrificar: true,
    };
  }
  return { novoTimerSeg: prox, deveSacrificar: false };
}

/**
 * Inicia o combate de O Sacrifício quando o jogador ataca a bruxa branca.
 */
export function acionarCombateSacrificio(faseAtual: FaseSacrificio): FaseSacrificio {
  if (faseAtual === 'encerrado') return 'encerrado';
  return 'combate';
}

/**
 * Concede uma única vez a recompensa de vitória de O Sacrifício (200 XP vila + 200 XP jogador).
 */
export function reclamarRecompensaSacrificio(estado: EstadoEventosNoturnos): {
  concedida: boolean;
  xpVila: number;
  xpJogador: number;
  estado: EstadoEventosNoturnos;
} {
  if (estado.sacrificioRecompensaConcedida) {
    return {
      concedida: false,
      xpVila: 0,
      xpJogador: 0,
      estado: {
        ...estado,
        sacrificioEncerrado: true,
      },
    };
  }
  return {
    concedida: true,
    xpVila: XP_RECOMPENSA_SACRIFICIO,
    xpJogador: XP_RECOMPENSA_SACRIFICIO,
    estado: {
      ...estado,
      sacrificioRecompensaConcedida: true,
      sacrificioEncerrado: true,
    },
  };
}

/**
 * Escolhe um local em terra firme, plano e livre a cerca de 200 tiles da vila para o ritual de O Sacrifício.
 */
export function escolherLocalRitualSacrificio(
  vilaX: number,
  vilaZ: number,
  ehLocalValido: (mundoX: number, mundoZ: number) => boolean,
  rng: () => number = Math.random,
  limites?: { minX: number; maxX: number; minZ: number; maxZ: number },
): { mundoX: number; mundoZ: number; direcaoTexto: string } | null {
  const minX = limites?.minX ?? MUNDO_MIN_X + 64;
  const maxX = limites?.maxX ?? MUNDO_MAX_X - 64;
  const minZ = limites?.minZ ?? MUNDO_MIN_Z + 64;
  const maxZ = limites?.maxZ ?? MUNDO_MAX_Z - 64;

  const raios = [DIST_RITUAL_SACRIFICIO, 185, 215, 170, 235, 155, 255];
  const faseBase = rng() * Math.PI * 2;
  for (let ri = 0; ri < raios.length; ri++) {
    const dist = raios[ri];
    const amostras = ri === 0 ? 24 : 20;
    for (let ai = 0; ai < amostras; ai++) {
      const ang = faseBase + (ai * Math.PI * 2) / amostras;
      const x = Math.round(vilaX + Math.cos(ang) * dist);
      const z = Math.round(vilaZ + Math.sin(ang) * dist);
      if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
      if (ehLocalValido(x, z)) {
        return {
          mundoX: x,
          mundoZ: z,
          direcaoTexto: calcularDirecaoCardeal(vilaX, vilaZ, x, z),
        };
      }
    }
  }
  return null;
}

/**
 * Retorna a direção cardeal (ex.: "Norte", "Sudeste") no referencial Three.js (-Z = Norte, +X = Leste).
 */
export function calcularDirecaoCardeal(
  deX: number,
  deZ: number,
  paraX: number,
  paraZ: number,
): string {
  const dx = paraX - deX;
  const dz = paraZ - deZ;
  if (Math.abs(dx) < 0.001 && Math.abs(dz) < 0.001) return 'Norte';
  // ângulo 0 = Norte (0, -1), sentido horário -> Leste (+1, 0), Sul (0, +1), Oeste (-1, 0)
  const ang = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
  const nomes = ['Norte', 'Nordeste', 'Leste', 'Sudeste', 'Sul', 'Sudoeste', 'Oeste', 'Noroeste'];
  return nomes[Math.round(ang / 45) % 8];
}

/**
 * Escolhe um local seguro e em terra firme a pelo menos DIST_MIN_SINAL_CEU (1000 blocos) do jogador para o Sinal no Céu.
 */
export function escolherLocalSinalCeu(
  jogadorX: number,
  jogadorZ: number,
  ehLocalValido?: (mundoX: number, mundoZ: number) => boolean,
  rng: () => number = Math.random,
  limites?: { minX: number; maxX: number; minZ: number; maxZ: number },
): { mundoX: number; mundoZ: number; direcaoTexto: string } {
  const minX = limites?.minX ?? MUNDO_MIN_X + 1050;
  const maxX = limites?.maxX ?? MUNDO_MAX_X - 1050;
  const minZ = limites?.minZ ?? MUNDO_MIN_Z + 1050;
  const maxZ = limites?.maxZ ?? MUNDO_MAX_Z - 1050;

  let melhorX = Math.max(minX, Math.min(maxX, jogadorX));
  let melhorZ = Math.max(minZ, Math.min(maxZ, jogadorZ - DIST_MIN_SINAL_CEU));
  let achou = false;

  for (let tentativa = 0; tentativa < 96; tentativa++) {
    const ang = rng() * Math.PI * 2;
    const dist = DIST_MIN_SINAL_CEU + rng() * (DIST_MAX_SINAL_CEU - DIST_MIN_SINAL_CEU);
    const x = Math.round(jogadorX + Math.cos(ang) * dist);
    const z = Math.round(jogadorZ + Math.sin(ang) * dist);
    if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
    if (!ehLocalValido || ehLocalValido(x, z)) {
      melhorX = x;
      melhorZ = z;
      achou = true;
      break;
    }
  }

  if (!achou) {
    // Varredura angular determinística para garantir ponto válido >= 1000 blocos mesmo perto da costa
    const fase = rng() * Math.PI * 2;
    const raiosSweep = [1020, 1180, 1380, 1620, 1950, 2350];
    for (let ri = 0; ri < raiosSweep.length && !achou; ri++) {
      const dist = raiosSweep[ri];
      for (let ai = 0; ai < 24; ai++) {
        const ang = fase + (ai * Math.PI * 2) / 24;
        const x = Math.round(jogadorX + Math.cos(ang) * dist);
        const z = Math.round(jogadorZ + Math.sin(ang) * dist);
        if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
        if (!ehLocalValido || ehLocalValido(x, z)) {
          melhorX = x;
          melhorZ = z;
          achou = true;
          break;
        }
      }
    }
  }

  if (!achou) {
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const dx = cx - jogadorX;
    const dz = cz - jogadorZ;
    const ang = Math.hypot(dx, dz) > 1 ? Math.atan2(dz, dx) : rng() * Math.PI * 2;
    melhorX = Math.max(minX, Math.min(maxX, Math.round(jogadorX + Math.cos(ang) * DIST_MIN_SINAL_CEU)));
    melhorZ = Math.max(minZ, Math.min(maxZ, Math.round(jogadorZ + Math.sin(ang) * DIST_MIN_SINAL_CEU)));
  }

  return {
    mundoX: melhorX,
    mundoZ: melhorZ,
    direcaoTexto: calcularDirecaoCardeal(jogadorX, jogadorZ, melhorX, melhorZ),
  };
}

export function aplicarBencaoAnjo(
  atual: EstadoBencaosAnjo,
  tipo: TipoBencaoAnjo,
): EstadoBencaosAnjo {
  return {
    vida: atual.vida + (tipo === 'vida' ? 1 : 0),
    dano: atual.dano + (tipo === 'dano' ? 1 : 0),
    energia: atual.energia + (tipo === 'energia' ? 1 : 0),
  };
}

export function calcularBonusBencaosAnjo(bencaos: EstadoBencaosAnjo): BonusBencaosAnjo {
  return {
    vidaBonusPermanente: Math.max(0, Math.floor(bencaos.vida)) * BENCAO_VIDA_VALOR,
    energiaBonusPermanente: Math.max(0, Math.floor(bencaos.energia)) * BENCAO_ENERGIA_VALOR,
    multDanoPermanente: 1 + Math.max(0, Math.floor(bencaos.dano)) * BENCAO_DANO_PCT,
  };
}

export function sanitizarEstadoBencaosAnjo(raw: unknown): EstadoBencaosAnjo {
  if (!raw || typeof raw !== 'object') return criarEstadoBencaosAnjoInicial();
  const r = raw as Record<string, unknown>;
  const num = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(999, Math.floor(v)) : 0;
  return {
    vida: num(r.vida),
    dano: num(r.dano),
    energia: num(r.energia),
  };
}

export function sanitizarEstadoEventosNoturnos(raw: unknown): EstadoEventosNoturnos {
  if (!raw || typeof raw !== 'object') return criarEstadoEventosNoturnosInicial();
  const r = raw as Record<string, unknown>;
  const ev = r.evento;
  const evento: TipoEventoNoturno =
    ev === 'lua_sangrenta' || ev === 'sinal_ceu' || ev === 'sacrificio' ? ev : 'nenhum';
  return {
    noiteSorteada:
      typeof r.noiteSorteada === 'number' && Number.isFinite(r.noiteSorteada) && r.noiteSorteada > 0
        ? Math.floor(r.noiteSorteada)
        : 0,
    evento,
    estrelaMundoX: typeof r.estrelaMundoX === 'number' && Number.isFinite(r.estrelaMundoX) ? r.estrelaMundoX : 0,
    estrelaMundoZ: typeof r.estrelaMundoZ === 'number' && Number.isFinite(r.estrelaMundoZ) ? r.estrelaMundoZ : 0,
    direcaoTexto: typeof r.direcaoTexto === 'string' ? r.direcaoTexto : '',
    anjoReclamado: Boolean(r.anjoReclamado),
    sacrificioVilaId: typeof r.sacrificioVilaId === 'string' ? r.sacrificioVilaId : '',
    sacrificioIniciado: Boolean(r.sacrificioIniciado),
    sacrificioEncerrado: Boolean(r.sacrificioEncerrado),
    sacrificioRecompensaConcedida: Boolean(r.sacrificioRecompensaConcedida),
  };
}
