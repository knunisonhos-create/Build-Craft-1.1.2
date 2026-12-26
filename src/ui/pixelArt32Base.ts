/**
 * Motor rasterizador 32×32 em pixel art detalhada (estilo RPG 3/4 com contorno escuro
 * colorido, rampas de 5–6 tons, iluminação superior esquerda e pontilhado orgânico).
 * Puramente em memória (funciona no navegador e em testes Node sem DOM).
 */

import type { SpritePixelArtDef } from './pixelArtSprites';

export const TAM_SPRITE_32 = 32;

/** Rampa de 5 tons: [sombraProfunda, sombra, base, luz, brilho] */
export type RampaCor = readonly [string, string, string, string, string];

export const RAMPA = {
  madeira: ['#3d2312', '#5f371d', '#87512b', '#b57242', '#d99b66'] as RampaCor,
  madeiraNobre: ['#2e1610', '#4d261b', '#753928', '#a3563e', '#d18061'] as RampaCor,
  madeiraClara: ['#5c3b20', '#855832', '#b07b4a', '#d6a46e', '#f0cb98'] as RampaCor,
  pedra: ['#2d3138', '#4c515c', '#737985', '#a0a6b3', '#cfd4de'] as RampaCor,
  silex: ['#1f2229', '#383d47', '#585f6e', '#848c9e', '#b8c0d1'] as RampaCor,
  carvao: ['#121217', '#202129', '#343642', '#4f5263', '#73788f'] as RampaCor,
  terra: ['#3b2415', '#5e3a23', '#875636', '#b07850', '#d1a079'] as RampaCor,
  argila: ['#592919', '#873e26', '#b55a3b', '#d97e59', '#f0a986'] as RampaCor,
  barro: ['#452d1d', '#69452c', '#8f6240', '#b5845d', '#d6ab84'] as RampaCor,
  cobre: ['#4d1e0c', '#853818', '#bf5b29', '#e38a4d', '#ffc991'] as RampaCor,
  ferro: ['#222b36', '#3d4a5c', '#63738a', '#96a8bf', '#dce6f2'] as RampaCor,
  prata: ['#3c4657', '#67748a', '#9aa8bd', '#cdd7e6', '#f7fbff'] as RampaCor,
  ouro: ['#5e3806', '#99600e', '#d1921d', '#f5c647', '#fff0a3'] as RampaCor,
  couro: ['#2e1a0e', '#522f19', '#7a4929', '#a6683d', '#cf9061'] as RampaCor,
  couroClaro: ['#523520', '#7a5233', '#a6744c', '#cf9c6f', '#ecc59b'] as RampaCor,
  corda: ['#4a341c', '#73532d', '#a17843', '#cca064', '#edd09a'] as RampaCor,
  fibra: ['#213815', '#3d5e21', '#668c32', '#99ba4c', '#cde07b'] as RampaCor,
  folha: ['#163318', '#255726', '#3d823b', '#66b058', '#9ee082'] as RampaCor,
  musgo: ['#1b2e16', '#314f22', '#4f7531', '#759e48', '#a8c973'] as RampaCor,
  hortela: ['#133b2d', '#1f634b', '#369470', '#63c49a', '#a6ebcb'] as RampaCor,
  osso: ['#5e5446', '#8f826e', '#bfb299', '#e3d9c3', '#fffaf0'] as RampaCor,
  ossoVelho: ['#3b3629', '#5c5540', '#857c5e', '#b0a682', '#d6cca6'] as RampaCor,
  quitina: ['#241f38', '#3c345e', '#5e528a', '#8c7eb8', '#beb3e0'] as RampaCor,
  escama: ['#15382e', '#225c4b', '#35876e', '#5ab596', '#94dec2'] as RampaCor,
  pao: ['#5c2e12', '#8f4d1f', '#bf7230', '#e3a252', '#f7cf88'] as RampaCor,
  miolo: ['#78532f', '#a67c4c', '#cfa972', '#edd29f', '#fff1cf'] as RampaCor,
  carneCrua: ['#4d1118', '#801f29', '#b83540', '#e0636a', '#f7a6a3'] as RampaCor,
  carneAssada: ['#33140b', '#5c2614', '#8c4022', '#ba663b', '#de9364'] as RampaCor,
  aveCrua: ['#6b4238', '#9c685a', '#c99383', '#e8beb0', '#fce2d9'] as RampaCor,
  peixe: ['#243a4d', '#3e6280', '#648fb0', '#96bcd9', '#cfe6f7'] as RampaCor,
  vidro: ['#2b4759', '#4a748f', '#78a9c4', '#b0d8ed', '#e8f7ff'] as RampaCor,
  agua: ['#10355c', '#1a5a94', '#2e88cf', '#63b8f2', '#bae6ff'] as RampaCor,
  fogo: ['#69120c', '#b0280e', '#e85b15', '#ffa429', '#fff291'] as RampaCor,
  gelo: ['#1d4269', '#326da6', '#5aa4db', '#9ad3f5', '#e3f7ff'] as RampaCor,
  veneno: ['#1c3d11', '#316b1b', '#54a62d', '#86db4d', '#d0ff99'] as RampaCor,
  sombrio: ['#140d1f', '#26183d', '#452b6e', '#744aad', '#b584ed'] as RampaCor,
  lunar: ['#2a3559', '#485a8f', '#768ec9', '#b3c7f5', '#edf3ff'] as RampaCor,
  solar: ['#6e3808', '#b06410', '#e89d1e', '#ffd452', '#fff7ba'] as RampaCor,
  vermelho: ['#4f0e16', '#851825', '#c4293b', '#ed5562', '#ff9ea6'] as RampaCor,
  roxo: ['#2e0e47', '#541b80', '#8532bf', '#b366e6', '#e0b3ff'] as RampaCor,
  azul: ['#102254', '#1d4094', '#336bd1', '#699ef2', '#b8d6ff'] as RampaCor,
  branco: ['#525866', '#848c9e', '#b8c0d1', '#e2e8f2', '#ffffff'] as RampaCor,
  neve: ['#4b5e78', '#7892b5', '#a9c2de', '#d8e9f7', '#ffffff'] as RampaCor,
  mel: ['#5e3305', '#99570c', '#d18315', '#f5b32f', '#ffe382'] as RampaCor,
  laranja: ['#5e2206', '#9c3b0e', '#d65f1a', '#f7913e', '#ffcf8f'] as RampaCor,
  amarelo: ['#5e4506', '#99740f', '#cfa51f', '#f5d442', '#fff49c'] as RampaCor,
  rosa: ['#591b35', '#912e57', '#c94f82', '#ed82ad', '#ffc2da'] as RampaCor,
  marrom: ['#29180d', '#472a17', '#6b4226', '#94613d', '#bd8b64'] as RampaCor,
  preto: ['#0e0d12', '#1c1a24', '#2e2b38', '#484557', '#6b677d'] as RampaCor,
  turquesa: ['#0e3d3d', '#186b6b', '#2aa19c', '#57d1c7', '#a8f5ed'] as RampaCor,
  vinho: ['#2b0914', '#521227', '#821f40', '#b53860', '#e37496'] as RampaCor,
  cacto: ['#1f381a', '#355c2b', '#528741', '#7ab562', '#addb93'] as RampaCor,
  lodo: ['#141712', '#262b21', '#3f4737', '#5d6951', '#859476'] as RampaCor,
  cenoura: ['#5c2008', '#99390e', '#d45c17', '#f58833', '#ffc178'] as RampaCor,
  abobora: ['#5e2405', '#993e0b', '#d16115', '#f58f2f', '#ffc97d'] as RampaCor,
  beterraba: ['#3b0d24', '#691840', '#9e2660', '#cf4887', '#f08bb8'] as RampaCor,
  trigo: ['#5e4012', '#8f6420', '#c49035', '#e8be5a', '#fae096'] as RampaCor,
  areia: ['#5e4a2b', '#8f7446', '#bfa067', '#e3cc96', '#f7ebd0'] as RampaCor,
  troll: ['#1e3824', '#335c3c', '#4e8558', '#75b07c', '#a8d9aa'] as RampaCor,
};

export function hashPx(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function hexParaRgb(hex: string): [number, number, number] {
  const h = hex.startsWith('#') ? hex.slice(1) : hex;
  return [
    parseInt(h.slice(0, 2), 16) || 0,
    parseInt(h.slice(2, 4), 16) || 0,
    parseInt(h.slice(4, 6), 16) || 0,
  ];
}

function rgbParaHex(r: number, g: number, b: number): string {
  const cl = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${cl(r)}${cl(g)}${cl(b)}`;
}

/** Mistura uma cor com o contorno escuro quente (#18110c) para outline rico de RPG. */
function corContorno(hex: string, fator = 0.28): string {
  const [r, g, b] = hexParaRgb(hex);
  const or = 0x18;
  const og = 0x11;
  const ob = 0x0c;
  return rgbParaHex(
    r * fator + or * (1 - fator),
    g * fator + og * (1 - fator),
    b * fator + ob * (1 - fator),
  );
}

/** Seleciona um tom da rampa a partir de lum [0..1] com leve pontilhado Bayer 2×2. */
export function tomRampa(r: RampaCor, lum: number, x: number, y: number, dither = 0.08): string {
  const bayer = ((x & 1) * 2 + (y & 1) * 3) / 4 - 0.5;
  const v = lum + bayer * dither;
  if (v < 0.2) return r[0];
  if (v < 0.4) return r[1];
  if (v < 0.63) return r[2];
  if (v < 0.84) return r[3];
  return r[4];
}

const CHARS_PAL =
  'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&*+-/:;<=>?@^_~';

export class Tela32 {
  readonly buf: (string | null)[];
  readonly w = TAM_SPRITE_32;
  readonly h = TAM_SPRITE_32;

  constructor() {
    this.buf = new Array<string | null>(32 * 32).fill(null);
  }

  px(x: number, y: number, cor: string | null): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= 32 || iy < 0 || iy >= 32) return;
    this.buf[iy * 32 + ix] = cor;
  }

  get(x: number, y: number): string | null {
    if (x < 0 || x >= 32 || y < 0 || y >= 32) return null;
    return this.buf[y * 32 + x];
  }

  rect(x: number, y: number, w: number, h: number, rampa: RampaCor, seed = 0, lumBias = 0): void {
    for (let yy = Math.floor(y); yy < Math.ceil(y + h); yy++) {
      for (let xx = Math.floor(x); xx < Math.ceil(x + w); xx++) {
        const u = (xx - x) / Math.max(1, w);
        const v = (yy - y) / Math.max(1, h);
        const lum = 0.72 - u * 0.25 - v * 0.35 + lumBias + (hashPx(xx, yy, seed) - 0.5) * 0.12;
        this.px(xx, yy, tomRampa(rampa, lum, xx, yy));
      }
    }
  }

  elipse(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    rampa: RampaCor,
    seed = 0,
    rotDeg = 0,
    brilho = true,
  ): void {
    const rad = (-rotDeg * Math.PI) / 180;
    const cs = Math.cos(rad);
    const sn = Math.sin(rad);
    const lim = Math.ceil(Math.max(rx, ry)) + 2;
    for (let yy = Math.floor(cy - lim); yy <= Math.ceil(cy + lim); yy++) {
      for (let xx = Math.floor(cx - lim); xx <= Math.ceil(cx + lim); xx++) {
        const dx = xx - cx;
        const dy = yy - cy;
        const lx = (dx * cs - dy * sn) / rx;
        const ly = (dx * sn + dy * cs) / ry;
        const d2 = lx * lx + ly * ly;
        if (d2 > 1.0) continue;
        const nz = Math.sqrt(Math.max(0, 1 - d2));
        // Luz superior esquerda (-0.5, -0.55, 0.65)
        const dot = Math.max(0, -(dx / rx) * 0.45 - (dy / ry) * 0.5 + nz * 0.7);
        const spec = brilho && dot > 0.9 && d2 < 0.5 ? 0.18 : 0;
        const ruido = (hashPx(xx, yy, seed) - 0.5) * 0.1;
        this.px(xx, yy, tomRampa(rampa, dot + spec + ruido, xx, yy));
      }
    }
  }

  disco(cx: number, cy: number, r: number, rampa: RampaCor, seed = 0, brilho = true): void {
    this.elipse(cx, cy, r, r, rampa, seed, 0, brilho);
  }

  capsula(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    raio: number,
    rampa: RampaCor,
    seed = 0,
    texturaV = false,
  ): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len2 = Math.max(1e-4, dx * dx + dy * dy);
    const len = Math.sqrt(len2);
    const nxSeg = -dy / len;
    const nySeg = dx / len;
    const pad = Math.ceil(raio) + 1;
    const minX = Math.floor(Math.min(x0, x1) - pad);
    const maxX = Math.ceil(Math.max(x0, x1) + pad);
    const minY = Math.floor(Math.min(y0, y1) - pad);
    const maxY = Math.ceil(Math.max(y0, y1) + pad);
    for (let yy = minY; yy <= maxY; yy++) {
      for (let xx = minX; xx <= maxX; xx++) {
        const t = Math.max(0, Math.min(1, ((xx - x0) * dx + (yy - y0) * dy) / len2));
        const px = x0 + dx * t;
        const py = y0 + dy * t;
        const ox = xx - px;
        const oy = yy - py;
        const dist = Math.hypot(ox, oy);
        if (dist > raio) continue;
        const lateral = (ox * nxSeg + oy * nySeg) / Math.max(0.5, raio);
        const nz = Math.sqrt(Math.max(0, 1 - (dist / raio) ** 2));
        let lum = 0.52 - lateral * 0.28 + nz * 0.34;
        if (texturaV) lum += Math.sin(lateral * 8 + seed) * 0.08;
        lum += (hashPx(xx, yy, seed) - 0.5) * 0.1;
        this.px(xx, yy, tomRampa(rampa, lum, xx, yy));
      }
    }
  }

  poligono(pts: ReadonlyArray<[number, number]>, rampa: RampaCor, seed = 0, modo: 'plano' | 'lamina' = 'plano'): void {
    let minX = 32, maxX = 0, minY = 32, maxY = 0;
    for (const [px, py] of pts) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    const w = Math.max(1, maxX - minX);
    const h = Math.max(1, maxY - minY);
    for (let yy = Math.floor(minY); yy <= Math.ceil(maxY); yy++) {
      for (let xx = Math.floor(minX); xx <= Math.ceil(maxX); xx++) {
        if (!pontoNoPoligono(xx + 0.5, yy + 0.5, pts)) continue;
        const u = (xx - minX) / w;
        const v = (yy - minY) / h;
        let lum = 0.78 - u * 0.34 - v * 0.32;
        if (modo === 'lamina') {
          const borda = u < 0.22 || v < 0.2 ? 0.22 : 0;
          lum += borda;
        }
        lum += (hashPx(xx, yy, seed) - 0.5) * 0.1;
        this.px(xx, yy, tomRampa(rampa, lum, xx, yy));
      }
    }
  }

  linha(x0: number, y0: number, x1: number, y1: number, cor: string): void {
    const passos = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= passos; i++) {
      const t = i / passos;
      this.px(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, cor);
    }
  }

  /** Caixa isométrica 3/4 com face superior, esquerda e direita sombreadas. */
  caixaIso(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    alt: number,
    rTopo: RampaCor,
    rEsq: RampaCor,
    rDir: RampaCor,
    seed = 0,
  ): void {
    const top: [number, number][] = [
      [cx, cy - ry],
      [cx + rx, cy],
      [cx, cy + ry],
      [cx - rx, cy],
    ];
    const esq: [number, number][] = [
      [cx - rx, cy],
      [cx, cy + ry],
      [cx, cy + ry + alt],
      [cx - rx, cy + alt],
    ];
    const dir: [number, number][] = [
      [cx, cy + ry],
      [cx + rx, cy],
      [cx + rx, cy + alt],
      [cx, cy + ry + alt],
    ];
    this.poligono(esq, rEsq, seed + 1);
    this.poligono(dir, rDir, seed + 2);
    this.poligono(top, rTopo, seed);
    // Realce na quina frontal
    this.linha(cx - rx + 1, cy, cx, cy + ry - 1, rTopo[4]);
    this.linha(cx, cy + ry, cx, cy + ry + alt - 1, rEsq[3]);
  }

  /** Brilho suave atrás de itens mágicos / encantados / cristais. */
  aura(cx: number, cy: number, r: number, corHex: string): void {
    if (r <= 0) return;
    for (let yy = Math.floor(cy - r); yy <= Math.ceil(cy + r); yy++) {
      for (let xx = Math.floor(cx - r); xx <= Math.ceil(cx + r); xx++) {
        if (this.get(xx, yy)) continue;
        const d = Math.hypot(xx - cx, yy - cy) / r;
        if (d > 1) continue;
        if (((xx + yy) & 1) === 0 && d > 0.6) continue;
        if (d < 0.85) this.px(xx, yy, corHex);
      }
    }
  }

  /** Aplica contorno colorido escuro 1px ao redor da silhueta (sem invadir pixels internos). */
  aplicarContorno(): void {
    const copia = this.buf.slice();
    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        if (copia[y * 32 + x] !== null) continue;
        let viz: string | null = null;
        for (const [dx, dy] of dirs) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || nx >= 32 || ny < 0 || ny >= 32) continue;
          const c = copia[ny * 32 + nx];
          if (c) {
            viz = c;
            break;
          }
        }
        if (viz) {
          this.buf[y * 32 + x] = corContorno(viz, 0.25);
        }
      }
    }
  }

  /** Exporta para SpritePixelArtDef compactando para <= ~70 cores. */
  exportar(): SpritePixelArtDef {
    const palRev = new Map<string, string>();
    const paleta: Record<string, string> = {};
    const grid: string[] = [];

    const quantizar = (hex: string): string => {
      const [r, g, b] = hexParaRgb(hex);
      return rgbParaHex(
        Math.round(r / 8) * 8,
        Math.round(g / 8) * 8,
        Math.round(b / 8) * 8,
      );
    };

    const palEntries: Array<[string, number, number, number]> = [];
    const maisProxima = (hex: string): string => {
      const [r, g, b] = hexParaRgb(hex);
      let melhorCh = palEntries[0][0];
      let melhorD = Infinity;
      for (const [k, pr, pg, pb] of palEntries) {
        const d = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
        if (d < melhorD) {
          melhorD = d;
          melhorCh = k;
        }
      }
      return melhorCh;
    };

    for (let y = 0; y < 32; y++) {
      let row = '';
      for (let x = 0; x < 32; x++) {
        const raw = this.buf[y * 32 + x];
        if (!raw) {
          row += '.';
          continue;
        }
        const cor = raw;
        let ch = palRev.get(cor);
        if (!ch) {
          if (palRev.size >= CHARS_PAL.length) {
            const q = quantizar(cor);
            ch = palRev.get(q) ?? maisProxima(cor);
          } else {
            ch = CHARS_PAL[palRev.size];
            palRev.set(cor, ch);
            paleta[ch] = cor;
            const [r, g, b] = hexParaRgb(cor);
            palEntries.push([ch, r, g, b]);
          }
        }
        row += ch;
      }
      grid.push(row);
    }
    return { grid, paleta };
  }
}

function pontoNoPoligono(x: number, y: number, pts: ReadonlyArray<[number, number]>): boolean {
  let dentro = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1];
    const xj = pts[j][0], yj = pts[j][1];
    const cruza = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (cruza) dentro = !dentro;
  }
  return dentro;
}

export function criarSprite(fn: (t: Tela32) => void, comContorno = true): SpritePixelArtDef {
  const t = new Tela32();
  fn(t);
  if (comContorno) t.aplicarContorno();
  return t.exportar();
}
