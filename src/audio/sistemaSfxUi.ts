/**
 * Sistema de efeitos sonoros de interface (botões, abas, menus, inventário,
 * coleta e fabricação). Utiliza os arquivos WAV 48 kHz da biblioteca externa
 * "Small Hours — Cozy & RPG UI SFX" (MIT License), baixados localmente em
 * /assets/sfx/, com variação sutil de pitch para resposta orgânica e única.
 */

import { obterConfigAudio } from './configAudio';

export type TipoSfxUi =
  | 'click'
  | 'hover'
  | 'pebble'
  | 'confirm'
  | 'start'
  | 'latch'
  | 'cancel'
  | 'close'
  | 'denied'
  | 'tab'
  | 'menu_open'
  | 'equip'
  | 'craft'
  | 'gather'
  | 'drop';

const URLS_SFX: Record<TipoSfxUi, string> = {
  click: '/assets/sfx/click.wav',
  hover: '/assets/sfx/hover.wav',
  pebble: '/assets/sfx/pebble.wav',
  confirm: '/assets/sfx/confirm.wav',
  start: '/assets/sfx/start.wav',
  latch: '/assets/sfx/latch.wav',
  cancel: '/assets/sfx/cancel.wav',
  close: '/assets/sfx/close.wav',
  denied: '/assets/sfx/denied.wav',
  tab: '/assets/sfx/tab.wav',
  menu_open: '/assets/sfx/menu_open.wav',
  equip: '/assets/sfx/equip.wav',
  craft: '/assets/sfx/craft.wav',
  gather: '/assets/sfx/gather.wav',
  drop: '/assets/sfx/drop.wav',
};

const GANHO_SFX: Record<TipoSfxUi, number> = {
  click: 0.24,
  hover: 0.08,
  pebble: 0.22,
  confirm: 0.28,
  start: 0.34,
  latch: 0.24,
  cancel: 0.22,
  close: 0.22,
  denied: 0.26,
  tab: 0.22,
  menu_open: 0.26,
  equip: 0.28,
  craft: 0.34,
  gather: 0.28,
  drop: 0.26,
};

const COOLDOWN_MS: Partial<Record<TipoSfxUi, number>> = {
  hover: 85,
  click: 45,
  pebble: 45,
  gather: 90,
};

const JITTER_PITCH: Partial<Record<TipoSfxUi, number>> = {
  click: 0.045,
  hover: 0.06,
  pebble: 0.055,
  gather: 0.06,
  craft: 0.04,
  drop: 0.05,
};

let audioCtx: AudioContext | null = null;
const buffers = new Map<TipoSfxUi, AudioBuffer>();
const carregando = new Set<TipoSfxUi>();
const fallbackEls = new Map<TipoSfxUi, HTMLAudioElement>();
const ultimoDisparo = new Map<TipoSfxUi, number>();
let contextoDesbloqueado = false;
let listenerGlobalAtivo = false;
let ultimoBotaoHover: Element | null = null;

function garantirAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  return audioCtx;
}

async function carregarBuffer(tipo: TipoSfxUi): Promise<void> {
  if (buffers.has(tipo) || carregando.has(tipo)) return;
  const ctx = garantirAudioContext();
  if (!ctx) return;
  carregando.add(tipo);
  try {
    const resp = await fetch(URLS_SFX[tipo]);
    if (!resp.ok) return;
    const arr = await resp.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arr);
    buffers.set(tipo, decoded);
  } catch {
    // fallback HTMLAudioElement será usado caso necessário
  } finally {
    carregando.delete(tipo);
  }
}

export function precarregarSfxUi(): void {
  const todos = Object.keys(URLS_SFX) as TipoSfxUi[];
  for (let i = 0; i < todos.length; i++) {
    void carregarBuffer(todos[i]);
  }
}

function tocarFallback(tipo: TipoSfxUi, volFinal: number): void {
  try {
    let base = fallbackEls.get(tipo);
    if (!base) {
      base = new Audio(URLS_SFX[tipo]);
      base.preload = 'auto';
      fallbackEls.set(tipo, base);
    }
    const clone = base.cloneNode(true) as HTMLAudioElement;
    clone.volume = Math.max(0, Math.min(1, volFinal));
    void clone.play().catch(() => {});
  } catch {
    // ignora
  }
}

export function tocarSfxUi(tipo: TipoSfxUi, multiplicadorVolume = 1): void {
  const cfg = obterConfigAudio();
  if (cfg.mudo || cfg.volumeSfx <= 0.005) return;

  const agora = performance.now();
  const minGap = COOLDOWN_MS[tipo] ?? 30;
  const prev = ultimoDisparo.get(tipo) ?? 0;
  if (agora - prev < minGap) return;
  ultimoDisparo.set(tipo, agora);

  const volFinal = Math.max(0, Math.min(1, cfg.volumeSfx * GANHO_SFX[tipo] * multiplicadorVolume));
  if (volFinal <= 0.005) return;

  const ctx = garantirAudioContext();
  if (!ctx) {
    tocarFallback(tipo, volFinal);
    return;
  }

  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  const buf = buffers.get(tipo);
  if (!buf) {
    void carregarBuffer(tipo);
    tocarFallback(tipo, volFinal);
    return;
  }

  try {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const jitter = JITTER_PITCH[tipo] ?? 0;
    if (jitter > 0) {
      src.playbackRate.value = 1 + (Math.random() * 2 - 1) * jitter;
    }
    const gain = ctx.createGain();
    gain.gain.value = volFinal;
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(0);
  } catch {
    tocarFallback(tipo, volFinal);
  }
}

function obterAlvoInterativo(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const el = target.closest(
    'button, [role="button"], [role="tab"], [role="switch"], [data-sfx]',
  );
  return el instanceof HTMLElement ? el : null;
}

function resolverSfxPorElemento(el: HTMLElement): TipoSfxUi | 'none' {
  const custom = el.dataset.sfx;
  if (custom === 'none') return 'none';
  if (custom && custom in URLS_SFX) {
    return custom as TipoSfxUi;
  }

  if (el instanceof HTMLButtonElement && el.disabled) {
    return 'denied';
  }
  if (el.getAttribute('aria-disabled') === 'true') {
    return 'denied';
  }
  if (el.getAttribute('role') === 'tab') {
    return 'tab';
  }
  if (el.getAttribute('role') === 'switch') {
    return 'latch';
  }

  const aria = (el.getAttribute('aria-label') || '').toLowerCase();
  const texto = (el.textContent || '').trim().toLowerCase();

  if (
    aria.includes('fechar') ||
    texto === 'fechar' ||
    texto === 'não' ||
    texto === 'cancelar'
  ) {
    return 'close';
  }
  if (texto === 'voltar' || texto === 'voltar ao menu') {
    return 'cancel';
  }
  if (
    texto.includes('pressione para iniciar') ||
    texto === 'novo jogo' ||
    texto === 'renascer'
  ) {
    return 'start';
  }
  if (
    texto === 'sim' ||
    texto === 'concluir' ||
    texto === 'confirmar' ||
    texto === 'iniciar'
  ) {
    return 'confirm';
  }
  if (texto === 'menu' || texto.includes('opções')) {
    return 'menu_open';
  }

  return 'click';
}

/**
 * Instala ouvintes delegados globais para que todos os botões, abas e switches
 * da interface recebam feedback tátil sonoro consistente.
 */
export function iniciarSfxGlobalUi(): () => void {
  if (listenerGlobalAtivo) return () => {};
  listenerGlobalAtivo = true;

  const onFirstGesture = () => {
    contextoDesbloqueado = true;
    const ctx = garantirAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    precarregarSfxUi();
    window.removeEventListener('pointerdown', onFirstGesture, true);
    window.removeEventListener('keydown', onFirstGesture, true);
  };

  const onClickCapture = (ev: MouseEvent) => {
    const el = obterAlvoInterativo(ev.target);
    if (!el) return;
    contextoDesbloqueado = true;
    const sfx = resolverSfxPorElemento(el);
    if (sfx !== 'none') {
      tocarSfxUi(sfx);
    }
  };

  const onPointerOver = (ev: PointerEvent) => {
    if (!contextoDesbloqueado || ev.pointerType === 'touch') return;
    const el = obterAlvoInterativo(ev.target);
    if (!el || el === ultimoBotaoHover) {
      if (!el) ultimoBotaoHover = null;
      return;
    }
    ultimoBotaoHover = el;
    if (el instanceof HTMLButtonElement && el.disabled) return;
    if (el.dataset.sfx === 'none') return;
    tocarSfxUi('hover');
  };

  window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
  window.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });
  window.addEventListener('click', onClickCapture, { capture: true, passive: true });
  window.addEventListener('pointerover', onPointerOver, { passive: true });

  return () => {
    listenerGlobalAtivo = false;
    window.removeEventListener('pointerdown', onFirstGesture, true);
    window.removeEventListener('keydown', onFirstGesture, true);
    window.removeEventListener('click', onClickCapture, true);
    window.removeEventListener('pointerover', onPointerOver);
  };
}

let ultimoSomBatidaMs = 0;

/**
 * Som tátil de batida da ferramenta na rocha/minério (sintetizado via Web Audio, sem dependências externas).
 * Varia pitch/timbre entre pedra bruta, carvão e minérios metálicos (cobre, ferro, prata, ouro).
 */
export function tocarSomBatidaRocha(
  material: 'pedra' | 'carvao' | 'cobre' | 'ferro' | 'prata' | 'ouro' = 'pedra',
  quebrou = false,
): void {
  const cfg = obterConfigAudio();
  if (cfg.mudo || cfg.volumeSfx <= 0.005) return;

  const agoraMs = performance.now();
  if (!quebrou && agoraMs - ultimoSomBatidaMs < 65) return;
  ultimoSomBatidaMs = agoraMs;

  const ctx = garantirAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime;
  const volBase = Math.max(0.05, Math.min(1, cfg.volumeSfx * 0.55));
  const jitter = 0.92 + Math.random() * 0.16;

  try {
    // 1. Impacto grave seco ("toc/pum" da pedra)
    const osc = ctx.createOscillator();
    const gOsc = ctx.createGain();
    osc.type = 'triangle';
    const freqIni = (material === 'carvao' ? 165 : 220) * jitter;
    osc.frequency.setValueAtTime(freqIni, now);
    osc.frequency.exponentialRampToValueAtTime(62 * jitter, now + 0.095);
    gOsc.gain.setValueAtTime(0.001, now);
    gOsc.gain.linearRampToValueAtTime(volBase * 0.65, now + 0.006);
    gOsc.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gOsc);
    gOsc.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);

    // 2. Transiente de estilhaço / atrito (ruído filtrado em faixa)
    const durRuido = quebrou ? 0.24 : 0.085;
    const tam = Math.max(1, Math.floor(ctx.sampleRate * durRuido));
    const buf = ctx.createBuffer(1, tam, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < tam; i++) {
      const env = Math.pow(1 - i / tam, quebrou ? 1.6 : 2.8);
      ch[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime((material === 'carvao' ? 1100 : 1950) * jitter, now);
    bp.Q.setValueAtTime(quebrou ? 0.9 : 1.8, now);
    const gNoise = ctx.createGain();
    gNoise.gain.setValueAtTime(volBase * (quebrou ? 0.72 : 0.48), now);
    gNoise.gain.exponentialRampToValueAtTime(0.001, now + durRuido);
    noise.connect(bp);
    bp.connect(gNoise);
    gNoise.connect(ctx.destination);
    noise.start(now);

    // 3. Tintilar metálico quando atinge minérios (cobre, ferro, prata, ouro)
    if (material !== 'pedra' && material !== 'carvao') {
      const freqPing =
        material === 'ouro'
          ? 1680
          : material === 'prata'
            ? 2050
            : material === 'ferro'
              ? 1380
              : 1120;
      const ping = ctx.createOscillator();
      const gPing = ctx.createGain();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(freqPing * jitter, now);
      ping.frequency.exponentialRampToValueAtTime(freqPing * 0.94 * jitter, now + 0.16);
      gPing.gain.setValueAtTime(0.001, now);
      gPing.gain.linearRampToValueAtTime(volBase * 0.24, now + 0.004);
      gPing.gain.exponentialRampToValueAtTime(0.001, now + (quebrou ? 0.24 : 0.15));
      ping.connect(gPing);
      gPing.connect(ctx.destination);
      ping.start(now);
      ping.stop(now + (quebrou ? 0.25 : 0.16));
    }

    // 4. Desmoronamento extra ao quebrar a rocha completamente
    if (quebrou) {
      const crumble = ctx.createOscillator();
      const gCr = ctx.createGain();
      crumble.type = 'sawtooth';
      crumble.frequency.setValueAtTime(125 * jitter, now + 0.03);
      crumble.frequency.exponentialRampToValueAtTime(42, now + 0.24);
      gCr.gain.setValueAtTime(volBase * 0.22, now + 0.03);
      gCr.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      crumble.connect(gCr);
      gCr.connect(ctx.destination);
      crumble.start(now + 0.03);
      crumble.stop(now + 0.27);
    }
  } catch {
    // Fallback silencioso caso Web Audio não esteja pronto
  }
}

/** Som seco de impacto de machado em árvore. */
export function tocarSomBatidaMadeira(quebrou = false): void {
  const cfg = obterConfigAudio();
  if (cfg.mudo || cfg.volumeSfx <= 0.005) return;
  const ctx = garantirAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  const now = ctx.currentTime;
  const volBase = Math.max(0.05, Math.min(1, cfg.volumeSfx * 0.45));
  const jitter = 0.92 + Math.random() * 0.16;
  try {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150 * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(52 * jitter, now + 0.11);
    g.gain.setValueAtTime(volBase * 0.72, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (quebrou ? 0.22 : 0.13));
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (quebrou ? 0.23 : 0.14));
  } catch {
    // ignora
  }
}

/**
 * Efeito sonoro específico para o momento em que o peixe fisga a isca na vara de pesca:
 * mergulho da boia ("plop/blup"), respingo d'água, estalo da linha e toque curto de captura.
 */
export function tocarSomFisgadaPeixe(): void {
  const cfg = obterConfigAudio();
  if (cfg.mudo || cfg.volumeSfx <= 0.005) return;

  const ctx = garantirAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime;
  const volBase = Math.max(0.08, Math.min(1, cfg.volumeSfx * 0.72));
  const jitter = 0.94 + Math.random() * 0.12;

  try {
    // 1. Mergulho da boia ("blup/plop" rápido na água)
    const blup = ctx.createOscillator();
    const gBlup = ctx.createGain();
    blup.type = 'sine';
    blup.frequency.setValueAtTime(540 * jitter, now);
    blup.frequency.exponentialRampToValueAtTime(205 * jitter, now + 0.065);
    blup.frequency.exponentialRampToValueAtTime(420 * jitter, now + 0.145);
    gBlup.gain.setValueAtTime(0.001, now);
    gBlup.gain.linearRampToValueAtTime(volBase * 0.65, now + 0.01);
    gBlup.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    blup.connect(gBlup);
    gBlup.connect(ctx.destination);
    blup.start(now);
    blup.stop(now + 0.19);

    // 2. Respingo d'água (ruído em faixa varrendo para baixo)
    const durSplash = 0.28;
    const tam = Math.max(1, Math.floor(ctx.sampleRate * durSplash));
    const buf = ctx.createBuffer(1, tam, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < tam; i++) {
      const t = i / tam;
      const env = Math.sin(Math.min(1, t * 7) * Math.PI * 0.5) * Math.pow(1 - t, 1.55);
      ch[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1750 * jitter, now + 0.015);
    bp.frequency.exponentialRampToValueAtTime(620 * jitter, now + durSplash);
    bp.Q.setValueAtTime(1.15, now + 0.015);
    const gNoise = ctx.createGain();
    gNoise.gain.setValueAtTime(volBase * 0.62, now + 0.015);
    gNoise.gain.exponentialRampToValueAtTime(0.001, now + durSplash);
    noise.connect(bp);
    bp.connect(gNoise);
    gNoise.connect(ctx.destination);
    noise.start(now + 0.015);

    // 3. Estalo curto da linha / fisgada (puxão seco)
    const estalo = ctx.createOscillator();
    const gEstalo = ctx.createGain();
    estalo.type = 'triangle';
    estalo.frequency.setValueAtTime(980 * jitter, now + 0.04);
    estalo.frequency.exponentialRampToValueAtTime(360 * jitter, now + 0.11);
    gEstalo.gain.setValueAtTime(0.001, now + 0.04);
    gEstalo.gain.linearRampToValueAtTime(volBase * 0.34, now + 0.048);
    gEstalo.gain.exponentialRampToValueAtTime(0.001, now + 0.125);
    estalo.connect(gEstalo);
    gEstalo.connect(ctx.destination);
    estalo.start(now + 0.04);
    estalo.stop(now + 0.13);

    // 4. Toque agudo alegre sinalizando que o peixe foi fisgado
    const notas = [660, 880];
    for (let i = 0; i < notas.length; i++) {
      const tIni = now + 0.08 + i * 0.065;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(notas[i] * jitter, tIni);
      g.gain.setValueAtTime(0.001, tIni);
      g.gain.linearRampToValueAtTime(volBase * 0.24, tIni + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, tIni + 0.22);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(tIni);
      osc.stop(tIni + 0.23);
    }
  } catch {
    // Fallback silencioso caso Web Audio não esteja pronto
  }
}
