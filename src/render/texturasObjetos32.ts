/**
 * Gerador de mapas 32x32 em pixel-art no mesmo modelo de `texturasBlocos.ts`
 * (CanvasTexture NearestFilter em SRGBColorSpace + bumpMap em escala de cinza
 * e ClampToEdgeWrapping para mapas pintados face a face sem costura indevida).
 *
 * Cada face (topo, frente, laterais, base, chaminé) recebe um desenho específico
 * demarcando exatamente cada área do objeto — nunca um padrão genérico repetido igual.
 */

import * as THREE from 'three';
import { MATERIAL_BLOCO_PADRAO } from './texturasBlocos';

export type Pintor32 = (ctx: CanvasRenderingContext2D, rnd: () => number) => void;

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function criarRng(seedInicial: number): () => number {
  let s = seedInicial >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function gerarBumpDeCanvas(origem: HTMLCanvasElement): HTMLCanvasElement {
  const b = document.createElement('canvas');
  b.width = 32;
  b.height = 32;
  const bctx = b.getContext('2d')!;
  const octx = origem.getContext('2d')!;
  const src = octx.getImageData(0, 0, 32, 32);
  const dst = bctx.createImageData(32, 32);
  for (let i = 0; i < src.data.length; i += 4) {
    const luma = src.data[i] * 0.299 + src.data[i + 1] * 0.587 + src.data[i + 2] * 0.114;
    const v = clampByte(luma);
    dst.data[i] = v;
    dst.data[i + 1] = v;
    dst.data[i + 2] = v;
    dst.data[i + 3] = 255;
  }
  bctx.putImageData(dst, 0, 0);
  return b;
}

export class ColecaoMateriais32 {
  readonly texturas: THREE.CanvasTexture[] = [];
  readonly materiais: THREE.MeshStandardMaterial[] = [];

  criar(
    seed: number,
    corFallback: number,
    pintar: Pintor32,
    opts?: {
      roughness?: number;
      metalness?: number;
      repeat?: number;
      bumpScale?: number;
      emissive?: number;
      emissiveIntensity?: number;
    },
  ): THREE.MeshStandardMaterial {
    if (typeof document === 'undefined') {
      const m = new THREE.MeshStandardMaterial({
        color: corFallback,
        roughness: opts?.roughness ?? MATERIAL_BLOCO_PADRAO.roughness,
        metalness: opts?.metalness ?? MATERIAL_BLOCO_PADRAO.metalness,
        emissive: opts?.emissive ?? 0x000000,
        emissiveIntensity: opts?.emissiveIntensity ?? 0,
        envMapIntensity: 0,
        flatShading: true,
      });
      this.materiais.push(m);
      return m;
    }

    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    pintar(ctx, criarRng(seed));

    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    const rep = opts?.repeat ?? 1;
    const wrap = rep > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.wrapS = wrap;
    tex.wrapT = wrap;
    if (rep > 1) tex.repeat.set(rep, rep);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.texturas.push(tex);

    const bc = gerarBumpDeCanvas(c);
    const bump = new THREE.CanvasTexture(bc);
    bump.magFilter = THREE.NearestFilter;
    bump.minFilter = THREE.NearestFilter;
    bump.generateMipmaps = false;
    bump.wrapS = wrap;
    bump.wrapT = wrap;
    if (rep > 1) bump.repeat.set(rep, rep);
    bump.colorSpace = THREE.NoColorSpace;
    bump.needsUpdate = true;
    this.texturas.push(bump);

    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      bumpMap: bump,
      bumpScale: opts?.bumpScale ?? MATERIAL_BLOCO_PADRAO.bumpScale * 1.6,
      roughness: opts?.roughness ?? MATERIAL_BLOCO_PADRAO.roughness,
      metalness: opts?.metalness ?? MATERIAL_BLOCO_PADRAO.metalness,
      emissive: opts?.emissive ?? 0x000000,
      emissiveIntensity: opts?.emissiveIntensity ?? 0,
      envMapIntensity: 0,
      flatShading: true,
    });
    this.materiais.push(mat);
    return mat;
  }

  dispose(): void {
    for (const m of this.materiais) m.dispose();
    this.materiais.length = 0;
    for (const t of this.texturas) t.dispose();
    this.texturas.length = 0;
  }
}

/* ────────────────────── Primitivas pixel-art 32×32 ────────────────────── */

export function preencherRuido(
  ctx: CanvasRenderingContext2D,
  rnd: () => number,
  rgb: readonly [number, number, number],
  varAmp = 14,
  x0 = 0,
  y0 = 0,
  w = 32,
  h = 32,
): void {
  const img = ctx.getImageData(x0, y0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = (rnd() - 0.5) * 2 * varAmp;
    img.data[i] = clampByte(rgb[0] + v);
    img.data[i + 1] = clampByte(rgb[1] + v * 0.94);
    img.data[i + 2] = clampByte(rgb[2] + v * 0.88);
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, x0, y0);
}

export function ret(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, cor: string): void {
  ctx.fillStyle = cor;
  ctx.fillRect(x, y, w, h);
}

export function moldura32(ctx: CanvasRenderingContext2D, escura: string, clara: string): void {
  ret(ctx, 0, 0, 32, 1, clara);
  ret(ctx, 0, 0, 1, 32, clara);
  ret(ctx, 0, 31, 32, 1, escura);
  ret(ctx, 31, 0, 1, 32, escura);
}

export function pintarTijolos(
  ctx: CanvasRenderingContext2D,
  rnd: () => number,
  base: readonly [number, number, number],
  rejunte: string,
  alt = 8,
  larg = 16,
  varAmp = 16,
): void {
  preencherRuido(ctx, rnd, base, varAmp);
  for (let y = 0; y < 32; y += alt) {
    const row = Math.floor(y / alt);
    const off = (row % 2) * (larg >> 1);
    ret(ctx, 0, y, 32, 1, rejunte);
    if (y + 1 < 32) {
      ctx.fillStyle = 'rgba(255,245,230,0.16)';
      ctx.fillRect(0, y + 1, 32, 1);
    }
    if (y + alt - 1 < 32) {
      ctx.fillStyle = 'rgba(20,14,10,0.22)';
      ctx.fillRect(0, y + alt - 1, 32, 1);
    }
    for (let x = -off; x < 32; x += larg) {
      if (x >= 0) ret(ctx, x, y, 1, alt, rejunte);
      const bx = Math.max(0, x + 1);
      const bw = Math.min(32 - bx, larg - 1);
      if (bw > 0) {
        const shift = (((row * 7 + Math.floor((x + larg) / larg) * 13) % 5) - 2) * 12;
        ctx.fillStyle = shift >= 0 ? `rgba(255,235,215,${(shift / 255).toFixed(3)})` : `rgba(20,14,12,${(-shift / 255).toFixed(3)})`;
        ctx.fillRect(bx, y + 1, bw, Math.max(1, alt - 2));
      }
    }
  }
}

export function pintarTabuas(
  ctx: CanvasRenderingContext2D,
  rnd: () => number,
  base: readonly [number, number, number],
  fenda: string,
  passo = 8,
  horizontal = true,
): void {
  preencherRuido(ctx, rnd, base, 14);
  const img = ctx.getImageData(0, 0, 32, 32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const idx = (horizontal ? y : x);
      const coord = (horizontal ? x : y);
      const faixa = Math.floor(idx / passo);
      const onda = Math.sin(coord * 0.42 + faixa * 2.1) * 13 + (((faixa * 7) % 3) - 1) * 12;
      const k = (y * 32 + x) * 4;
      img.data[k] = clampByte(img.data[k] + onda);
      img.data[k + 1] = clampByte(img.data[k + 1] + onda * 0.86);
      img.data[k + 2] = clampByte(img.data[k + 2] + onda * 0.68);
    }
  }
  ctx.putImageData(img, 0, 0);
  for (let i = 0; i < 32; i += passo) {
    if (horizontal) {
      ret(ctx, 0, i, 32, 1, fenda);
      if (i + 1 < 32) {
        ctx.fillStyle = 'rgba(255,232,190,0.16)';
        ctx.fillRect(0, i + 1, 32, 1);
      }
    } else {
      ret(ctx, i, 0, 1, 32, fenda);
      if (i + 1 < 32) {
        ctx.fillStyle = 'rgba(255,232,190,0.16)';
        ctx.fillRect(i + 1, 0, 1, 32);
      }
    }
  }
}

export function pintarBordaSolo(ctx: CanvasRenderingContext2D, rnd: () => number, cor: string): void {
  ctx.fillStyle = cor;
  for (let x = 0; x < 32; x++) {
    const h = 2 + Math.floor(rnd() * 3);
    ctx.fillRect(x, 32 - h, 1, h);
  }
}

export function pintarFuligemTopo(ctx: CanvasRenderingContext2D, rnd: () => number): void {
  for (let y = 0; y < 9; y++) {
    const alpha = Math.max(0, 0.72 - y * 0.08);
    for (let x = 0; x < 32; x++) {
      if (rnd() < 0.82 - y * 0.06) {
        ctx.fillStyle = `rgba(22,16,14,${alpha.toFixed(2)})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
}

/* ────────────────────── Pinturas dedicadas por face ────────────────────── */

/** Topo da bancada de artesanato: moldura de madeira, grade 3x3 embutida, esquadro azul e martelo. */
export const pintarMesaArtesanatoTopo: Pintor32 = (ctx, rnd) => {
  pintarTabuas(ctx, rnd, [172, 114, 62], '#4b2c13', 8, true);
  // Moldura chanfrada escura ao redor da bancada
  ret(ctx, 0, 0, 32, 3, '#5a3518');
  ret(ctx, 0, 29, 32, 3, '#44260f');
  ret(ctx, 0, 0, 3, 32, '#5a3518');
  ret(ctx, 29, 0, 3, 32, '#44260f');
  moldura32(ctx, '#2f1909', '#9c6a3c');
  // Pinos de madeira nos 4 cantos
  for (const [px, py] of [[1, 1], [29, 1], [1, 29], [29, 29]]) {
    ret(ctx, px, py, 2, 2, '#d1a874');
  }
  // Grade 3x3 de encaixe/artesanato à esquerda
  ret(ctx, 4, 5, 16, 16, '#5c381b');
  for (let gy = 0; gy < 3; gy++) {
    for (let gx = 0; gx < 3; gx++) {
      ret(ctx, 5 + gx * 5, 6 + gy * 5, 4, 4, '#c78c52');
      ret(ctx, 5 + gx * 5, 6 + gy * 5, 4, 1, '#e0ac70');
      ret(ctx, 5 + gx * 5, 9 + gy * 5, 4, 1, '#996432');
    }
  }
  // Rascunho/planta azul no canto direito
  ret(ctx, 21, 5, 7, 10, '#2563eb');
  ret(ctx, 22, 6, 5, 8, '#3b82f6');
  ret(ctx, 23, 8, 3, 1, '#dbeafe');
  ret(ctx, 23, 10, 4, 1, '#dbeafe');
  ret(ctx, 23, 12, 2, 1, '#dbeafe');
  // Régua/esquadro de ferro na frente
  ret(ctx, 5, 24, 14, 2, '#94a3b8');
  ret(ctx, 5, 24, 14, 1, '#e2e8f0');
  for (let x = 6; x < 18; x += 3) ret(ctx, x, 25, 1, 1, '#334155');
  // Martelo desenhado no canto inferior direito
  ret(ctx, 22, 20, 2, 7, '#6b3e1b');
  ret(ctx, 20, 18, 6, 3, '#64748b');
  ret(ctx, 20, 18, 6, 1, '#cbd5e1');
};

/** Lateral/frente da bancada de artesanato: travessa, ripas verticais e encaixes. */
export const pintarMesaArtesanatoLado: Pintor32 = (ctx, rnd) => {
  pintarTabuas(ctx, rnd, [132, 82, 42], '#3f230d', 8, false);
  ret(ctx, 0, 0, 32, 5, '#8f592c');
  ret(ctx, 0, 5, 32, 2, '#3d220c');
  ret(ctx, 0, 27, 32, 5, '#683f1d');
  moldura32(ctx, '#2b1607', '#b57b47');
  // Pinos/cravos ao longo da travessa superior
  for (const x of [3, 11, 20, 28]) {
    ret(ctx, x, 2, 2, 2, '#e0c092');
  }
};

/** Tapete de couro costurado da bancada de artesanato. */
export const pintarCouroCosturado: Pintor32 = (ctx, rnd) => {
  preencherRuido(ctx, rnd, [128, 72, 34], 16);
  ret(ctx, 1, 1, 30, 30, 'rgba(60,30,10,0.28)');
  preencherRuido(ctx, rnd, [142, 82, 40], 12, 3, 3, 26, 26);
  for (let i = 2; i < 30; i += 3) {
    ret(ctx, i, 2, 2, 1, '#ecd094');
    ret(ctx, i, 29, 2, 1, '#ecd094');
    ret(ctx, 2, i, 1, 2, '#ecd094');
    ret(ctx, 29, i, 1, 2, '#ecd094');
  }
  for (const [rx, ry] of [[1, 1], [29, 1], [1, 29], [29, 29]]) {
    ret(ctx, rx, ry, 2, 2, '#cbd5e1');
  }
};

/** Topo da bancada culinária: zona de pedra à esquerda, tábua no meio e cerâmica/preparação à direita. */
export const pintarBancadaCulinariaTopo: Pintor32 = (ctx, rnd) => {
  // Zona esquerda (pedra do fogão)
  preencherRuido(ctx, rnd, [128, 122, 116], 18, 0, 0, 12, 32);
  pintarTijolos(ctx, rnd, [130, 124, 118], '#3b3733', 8, 12, 12);
  // Zona central e direita (madeira quente de cozinha)
  pintarTabuas(ctx, rnd, [176, 122, 70], '#4e2f15', 8, true);
  // Reaplica pedra à esquerda com moldura metálica
  preencherRuido(ctx, rnd, [112, 108, 102], 18, 0, 0, 11, 32);
  ret(ctx, 11, 0, 1, 32, '#334155');
  ret(ctx, 2, 4, 7, 24, '#3c3834');
  ret(ctx, 3, 5, 5, 22, '#221f1c');
  // Mancha clara de farinha na direita
  ret(ctx, 16, 14, 11, 9, '#c9a677');
  ret(ctx, 18, 16, 7, 5, '#e6d3b3');
  // Borda do tampo
  moldura32(ctx, '#3e230e', '#c9935a');
};

/** Frente da porta do armário culinário: almofada rebaixada, sombra e dobradiças. */
export const pintarPortaArmario: Pintor32 = (ctx, rnd) => {
  pintarTabuas(ctx, rnd, [154, 98, 50], '#4a2c13', 8, false);
  // Moldura externa
  ret(ctx, 0, 0, 32, 4, '#7a4a22');
  ret(ctx, 0, 28, 32, 4, '#5e3717');
  ret(ctx, 0, 0, 4, 32, '#7a4a22');
  ret(ctx, 28, 0, 4, 32, '#5e3717');
  // Almofada rebaixada
  ret(ctx, 6, 6, 20, 20, '#8d572a');
  ret(ctx, 6, 6, 20, 2, '#b97e47');
  ret(ctx, 6, 6, 2, 20, '#b97e47');
  ret(ctx, 6, 24, 20, 2, '#4a2c13');
  ret(ctx, 24, 6, 2, 20, '#4a2c13');
  // Dobradiças de ferro na borda esquerda
  ret(ctx, 1, 5, 4, 4, '#475569');
  ret(ctx, 2, 6, 1, 1, '#cbd5e1');
  ret(ctx, 1, 23, 4, 4, '#475569');
  ret(ctx, 2, 24, 1, 1, '#cbd5e1');
  moldura32(ctx, '#2c1708', '#c68a52');
};

/** Tábua de corte xadrez (end-grain butcher block) com marcas de faca. */
export const pintarTabuaCorteMapa: Pintor32 = (ctx, rnd) => {
  for (let gy = 0; gy < 4; gy++) {
    for (let gx = 0; gx < 4; gx++) {
      const claro = (gx + gy) % 2 === 0;
      preencherRuido(ctx, rnd, claro ? [224, 184, 128] : [192, 142, 86], 10, gx * 8, gy * 8, 8, 8);
    }
  }
  // Ranhura de suco ao redor
  ret(ctx, 2, 2, 28, 1, '#7d4d24');
  ret(ctx, 2, 29, 28, 1, '#7d4d24');
  ret(ctx, 2, 2, 1, 28, '#7d4d24');
  ret(ctx, 29, 2, 1, 28, '#7d4d24');
  // Marcas de corte diagonais
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = 'rgba(104,64,28,0.65)';
    ctx.fillRect(8 + i * 2, 12 + (i % 3) * 3, 5, 1);
  }
  moldura32(ctx, '#6b421f', '#ebd0a2');
};

/** Frente do forno / fogão de pedra ou tijolos com arco desenhado, boca escura, brasa e fuligem. */
export const pintarFrenteBocaForno = (
  corTijolo: readonly [number, number, number],
  corRejunte: string,
  corArco: string,
): Pintor32 => (ctx, rnd) => {
  pintarTijolos(ctx, rnd, corTijolo, corRejunte, 8, 16, 18);
  pintarFuligemTopo(ctx, rnd);
  // Arco de pedra/tijolo ao redor da boca
  ret(ctx, 5, 9, 22, 23, corArco);
  ret(ctx, 7, 7, 18, 4, corArco);
  // Boca escura em arco
  ret(ctx, 8, 12, 16, 20, '#1d1411');
  ret(ctx, 10, 10, 12, 3, '#1d1411');
  // Fundo com fuligem e brilho de brasa na base
  ret(ctx, 9, 24, 14, 7, '#3f1b10');
  ret(ctx, 10, 27, 12, 4, '#a63a14');
  ret(ctx, 12, 28, 8, 3, '#f97316');
  ret(ctx, 14, 29, 4, 2, '#fde047');
  // Peitoril de pedra na base
  ret(ctx, 4, 30, 24, 2, '#57534e');
  moldura32(ctx, '#29211d', '#d6c6b2');
};

/** Parede cilíndrica da forja (cobre ou ferro) com placas, rebites, respiro quente e fuligem no topo. */
export const pintarParedeForja = (
  base: readonly [number, number, number],
  rejunte: string,
  cinta: string,
  rebite: string,
): Pintor32 => (ctx, rnd) => {
  pintarTijolos(ctx, rnd, base, rejunte, 8, 16, 20);
  // Faixa de cinta metálica horizontal no meio
  ret(ctx, 0, 13, 32, 6, cinta);
  ret(ctx, 0, 13, 32, 1, rebite);
  ret(ctx, 0, 18, 32, 1, '#1e1916');
  for (let x = 2; x < 32; x += 6) {
    ret(ctx, x, 15, 2, 2, rebite);
  }
  // Pequenos respiros com brilho quente
  for (const x of [7, 23]) {
    ret(ctx, x, 22, 3, 3, '#1c120e');
    ret(ctx, x, 24, 3, 1, '#f97316');
  }
  pintarFuligemTopo(ctx, rnd);
  pintarBordaSolo(ctx, rnd, '#3a3026');
};

/** Chaminé com transição clara de pedra/tijolo limpo na base até fuligem preta no topo. */
export const pintarChamineGradiente = (
  base: readonly [number, number, number],
  rejunte: string,
): Pintor32 => (ctx, rnd) => {
  pintarTijolos(ctx, rnd, base, rejunte, 8, 16, 18);
  for (let y = 0; y < 14; y++) {
    const alpha = Math.max(0, 0.88 - y * 0.062);
    ctx.fillStyle = `rgba(20,16,14,${alpha.toFixed(2)})`;
    ctx.fillRect(0, y, 32, 1);
  }
  ret(ctx, 0, 0, 32, 2, '#14100f');
};

/** Cinta metálica com rebites destacados. */
export const pintarCintaRebitada = (
  base: readonly [number, number, number],
  clara: string,
  escura: string,
): Pintor32 => (ctx, rnd) => {
  preencherRuido(ctx, rnd, base, 14);
  ret(ctx, 0, 0, 32, 3, clara);
  ret(ctx, 0, 29, 32, 3, escura);
  for (let x = 2; x < 32; x += 8) {
    ret(ctx, x, 11, 3, 3, clara);
    ret(ctx, x + 2, 13, 1, 1, escura);
    ret(ctx, x, 20, 3, 3, clara);
    ret(ctx, x + 2, 22, 1, 1, escura);
  }
};

/** Base de pedra com faixa de terra/musgo nos 4 px inferiores (mesma regra das laterais de terreno). */
export const pintarBasePedraSolo = (
  pedra: readonly [number, number, number],
  rejunte: string,
  terra = '#4b3b2a',
): Pintor32 => (ctx, rnd) => {
  pintarTijolos(ctx, rnd, pedra, rejunte, 8, 12, 20);
  pintarBordaSolo(ctx, rnd, terra);
};

/** Topo da mesa de encantamento: obsidiana com cantoneiras douradas e circuito rúnico violeta. */
export const pintarObsidianaTopo: Pintor32 = (ctx, rnd) => {
  preencherRuido(ctx, rnd, [32, 24, 46], 12);
  // Borda rúnica violeta
  ret(ctx, 2, 2, 28, 2, '#7c3aed');
  ret(ctx, 2, 28, 28, 2, '#7c3aed');
  ret(ctx, 2, 2, 2, 28, '#7c3aed');
  ret(ctx, 28, 2, 2, 28, '#7c3aed');
  // Diamantes dourados nos 4 cantos
  for (const [cx, cy] of [[1, 1], [27, 1], [1, 27], [27, 27]]) {
    ret(ctx, cx, cy, 4, 4, '#d4a336');
    ret(ctx, cx + 1, cy + 1, 2, 2, '#fde68a');
  }
  // Circuito rúnico central
  ret(ctx, 10, 10, 12, 12, '#4c1d95');
  ret(ctx, 12, 12, 8, 8, '#1e1629');
  ret(ctx, 14, 14, 4, 4, '#c084fc');
  moldura32(ctx, '#120b1a', '#5b4275');
};

/** Lateral da base de obsidiana com glifos rúnicos entalhados. */
export const pintarObsidianaLado: Pintor32 = (ctx, rnd) => {
  preencherRuido(ctx, rnd, [30, 22, 42], 12);
  ret(ctx, 0, 0, 32, 3, '#c4922c');
  ret(ctx, 0, 29, 32, 3, '#4c1d95');
  // Glifos verticais
  for (const x of [6, 15, 24]) {
    ret(ctx, x, 8, 2, 16, '#8b5cf6');
    ret(ctx, x - 2, 11, 6, 2, '#c084fc');
    ret(ctx, x - 1, 19, 4, 2, '#a78bfa');
  }
  moldura32(ctx, '#110a18', '#584170');
};

/** Topo do pano roxo da mesa de encantamento: estrela rúnica dourada e borda bordada. */
export const pintarPanoEncantamentoTopo: Pintor32 = (ctx, rnd) => {
  preencherRuido(ctx, rnd, [104, 34, 206], 10);
  // Borda dourada dupla
  ret(ctx, 1, 1, 30, 2, '#eab308');
  ret(ctx, 1, 29, 30, 2, '#eab308');
  ret(ctx, 1, 1, 2, 30, '#eab308');
  ret(ctx, 29, 1, 2, 30, '#eab308');
  // Estrela de 8 pontas no centro
  ret(ctx, 14, 6, 4, 20, '#fde047');
  ret(ctx, 6, 14, 20, 4, '#fde047');
  for (let i = -6; i <= 6; i++) {
    ret(ctx, 15 + i, 15 + i, 2, 2, '#facc15');
    ret(ctx, 15 + i, 15 - i, 2, 2, '#facc15');
  }
  ret(ctx, 13, 13, 6, 6, '#e9d5ff');
};

/** Lateral do pano roxo com franja dourada inferior. */
export const pintarPanoEncantamentoLado: Pintor32 = (ctx, rnd) => {
  preencherRuido(ctx, rnd, [98, 30, 192], 10);
  ret(ctx, 0, 0, 32, 4, '#eab308');
  for (let x = 0; x < 32; x += 2) {
    ret(ctx, x, 26, 1, 6, '#facc15');
  }
};
