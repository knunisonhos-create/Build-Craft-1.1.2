/**
 * Sistema de sprites em pixel art 32×32 detalhada (estilo RPG 3/4 com contorno
 * escuro colorido, rampas de sombreamento e brilho) para TODOS os 291 itens do catálogo.
 *
 * - `madeira`, `machado_pedra`, `fibra_grama` e `pao` usam os sprites 32×32 extraídos
 *   diretamente da imagem de referência enviada pelo usuário (`pixelArtRef32.ts`).
 * - 191 itens usam sprites artesanais exclusivos extraídos de 12 folhas 4×4 geradas no mesmo estilo
 *   (`pixelArtSheets32.ts` + `pixelArtSheets2_32.ts`).
 * - 96 variações de material/líquido/cor derivam desses sprites (`pixelArtVariantes32.ts`).
 * - Total: 291/291 itens em pixel art 32×32 fiel à referência.
 * - Renderização em canvas offscreen com cache em memória por `itemId` (zero alocação por frame).
 */

import type { TipoItemId } from '../jogo/inventarioLogica';
import { SPRITES_PIXEL_ART_32 } from './pixelArt32';
import { TAM_SPRITE_32 } from './pixelArt32Base';

export interface SpritePixelArtDef {
  /** 32 linhas de 32 caracteres ('.' = transparente). */
  grid: readonly string[];
  /** Mapa de caractere -> cor hexadecimal. */
  paleta: Record<string, string>;
}

export const SPRITES_PIXEL_ART: Record<TipoItemId, SpritePixelArtDef> = SPRITES_PIXEL_ART_32;

const cacheDataUrl = new Map<TipoItemId, string>();

export function temSpritePixelArt(itemId: TipoItemId): boolean {
  const def = SPRITES_PIXEL_ART[itemId];
  return Boolean(
    def &&
      def.grid.length === TAM_SPRITE_32 &&
      def.grid.every((row) => row.length === TAM_SPRITE_32),
  );
}

function renderizarSvgDataUrl(def: SpritePixelArtDef): string {
  const rects: string[] = [];
  for (let y = 0; y < def.grid.length; y++) {
    const row = def.grid[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      const cor = def.paleta[ch];
      if (!cor) continue;
      rects.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="${cor}"/>`);
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${TAM_SPRITE_32} ${TAM_SPRITE_32}" shape-rendering="crispEdges">${rects.join('')}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function obterDataUrlSpritePixelArt(itemId: TipoItemId): string {
  const cached = cacheDataUrl.get(itemId);
  if (cached) return cached;

  const def = SPRITES_PIXEL_ART[itemId];
  if (!def) return '';

  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = TAM_SPRITE_32;
    canvas.height = TAM_SPRITE_32;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, TAM_SPRITE_32, TAM_SPRITE_32);
      for (let y = 0; y < def.grid.length; y++) {
        const row = def.grid[y];
        for (let x = 0; x < row.length; x++) {
          const ch = row[x];
          if (ch === '.') continue;
          const cor = def.paleta[ch];
          if (!cor) continue;
          ctx.fillStyle = cor;
          ctx.fillRect(x, y, 1, 1);
        }
      }
      const url = canvas.toDataURL('image/png');
      cacheDataUrl.set(itemId, url);
      return url;
    }
  }

  const fallback = renderizarSvgDataUrl(def);
  cacheDataUrl.set(itemId, fallback);
  return fallback;
}

/** Desenha o sprite pixel art 32×32 diretamente em um contexto 2D de canvas (síncrono). */
export function desenharSpritePixelArtNoCanvas(
  ctx: CanvasRenderingContext2D,
  itemId: TipoItemId,
  x: number,
  y: number,
  tamanho: number,
): boolean {
  const def = SPRITES_PIXEL_ART[itemId];
  if (!def) return false;
  const px = tamanho / TAM_SPRITE_32;
  for (let row = 0; row < def.grid.length; row++) {
    const line = def.grid[row];
    for (let col = 0; col < line.length; col++) {
      const ch = line[col];
      if (ch === '.') continue;
      const cor = def.paleta[ch];
      if (!cor) continue;
      ctx.fillStyle = cor;
      ctx.fillRect(x + col * px, y + row * px, Math.ceil(px), Math.ceil(px));
    }
  }
  return true;
}
