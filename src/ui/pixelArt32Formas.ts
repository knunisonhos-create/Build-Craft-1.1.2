/**
 * Formas e arquétipos 32×32 detalhados em pixel art (estilo RPG 3/4, inspirado na
 * imagem de referência enviada pelo usuário).
 */

import { criarSprite, hashPx, RAMPA, tomRampa, type RampaCor, type Tela32 } from './pixelArt32Base';
import type { SpritePixelArtDef } from './pixelArtSprites';

function amarracao(t: Tela32, cx: number, cy: number, r: RampaCor = RAMPA.corda): void {
  t.linha(cx - 2, cy - 2, cx + 2, cy + 2, r[3]);
  t.linha(cx - 2, cy + 2, cx + 2, cy - 2, r[2]);
  t.px(cx, cy, r[4]);
  t.px(cx - 1, cy - 1, r[2]);
  t.px(cx + 1, cy + 1, r[1]);
}

function brilhoMetal(t: Tela32, x: number, y: number, cor: string): void {
  t.px(x, y, cor);
  t.px(x + 1, y, cor);
  t.px(x, y + 1, cor);
}

// ---------------------------------------------------------------------------
// FERRAMENTAS E ARMAS
// ---------------------------------------------------------------------------

export function pMachado(lamina: RampaCor, cabo: RampaCor, seed = 1, duplo = false): SpritePixelArtDef {
  return criarSprite((t) => {
    t.capsula(7, 25, 22, 10, 2.0, cabo, seed, true);
    t.disco(7, 25, 2.2, cabo, seed + 1, false);
    if (duplo) {
      t.poligono([[16, 8], [24, 3], [27, 9], [22, 16]], lamina, seed + 2, 'lamina');
      t.poligono([[15, 11], [9, 6], [6, 12], [11, 18]], lamina, seed + 3, 'lamina');
    } else {
      t.poligono([[15, 9], [21, 5], [27, 11], [26, 18], [19, 20], [16, 14]], lamina, seed + 2, 'lamina');
      t.elipse(16, 10, 3.0, 2.4, lamina, seed + 3, -35);
      // Fio brilhante
      t.linha(22, 6, 26, 11, lamina[4]);
      t.linha(26, 12, 25, 17, lamina[4]);
    }
    amarracao(t, 18, 12);
  });
}

export function pPicareta(lamina: RampaCor, cabo: RampaCor, seed = 2): SpritePixelArtDef {
  return criarSprite((t) => {
    t.capsula(7, 25, 21, 11, 1.9, cabo, seed, true);
    t.disco(7, 25, 2.1, cabo, seed + 1, false);
    t.poligono(
      [[10, 6], [17, 4], [25, 7], [28, 13], [25, 16], [22, 11], [17, 9], [12, 10], [8, 12]],
      lamina,
      seed + 2,
      'lamina',
    );
    t.linha(12, 5, 22, 6, lamina[4]);
    t.linha(24, 8, 27, 13, lamina[4]);
    amarracao(t, 19, 9);
  });
}

export function pMartelo(cabeca: RampaCor, cabo: RampaCor, seed = 3): SpritePixelArtDef {
  return criarSprite((t) => {
    t.capsula(8, 25, 21, 12, 1.9, cabo, seed, true);
    t.disco(8, 25, 2.1, cabo, seed + 1, false);
    t.poligono([[14, 7], [22, 4], [27, 11], [19, 16]], cabeca, seed + 2, 'lamina');
    t.poligono([[19, 16], [27, 11], [27, 15], [19, 20]], cabeca, seed + 3);
    t.linha(15, 7, 22, 5, cabeca[4]);
    amarracao(t, 19, 12);
  });
}

export function pFoice(lamina: RampaCor, cabo: RampaCor, seed = 4, osso = false): SpritePixelArtDef {
  return criarSprite((t) => {
    t.capsula(8, 25, 19, 14, 1.8, cabo, seed, true);
    t.poligono(
      [[17, 12], [11, 8], [8, 13], [12, 17], [15, 12], [20, 6], [26, 7], [27, 13], [22, 14], [19, 10]],
      lamina,
      seed + 2,
      'lamina',
    );
    t.linha(19, 6, 25, 7, lamina[4]);
    if (osso) {
      t.px(25, 11, RAMPA.osso[4]);
      t.px(21, 11, RAMPA.osso[3]);
    }
    amarracao(t, 18, 13);
  });
}

export function pPa(lamina: RampaCor, cabo: RampaCor, seed = 5): SpritePixelArtDef {
  return criarSprite((t) => {
    t.capsula(9, 24, 21, 12, 1.6, cabo, seed, true);
    t.poligono([[18, 8], [24, 4], [28, 7], [24, 13], [19, 12]], lamina, seed + 1, 'lamina');
    t.linha(20, 7, 26, 5, lamina[4]);
    t.disco(8, 25, 2.5, cabo, seed + 2, false);
    t.px(8, 25, null);
  });
}

export function pTesoura(lamina: RampaCor, seed = 6): SpritePixelArtDef {
  return criarSprite((t) => {
    t.poligono([[11, 18], [22, 5], [24, 7], [14, 20]], lamina, seed, 'lamina');
    t.poligono([[14, 18], [26, 13], [27, 15], [15, 21]], lamina, seed + 1, 'lamina');
    t.disco(9, 22, 4.0, RAMPA.couro, seed + 2);
    t.disco(9, 22, 1.8, RAMPA.preto, seed + 3, false);
    t.disco(16, 24, 3.6, RAMPA.couro, seed + 4);
    t.disco(16, 24, 1.5, RAMPA.preto, seed + 5, false);
    t.px(15, 18, RAMPA.ouro[3]);
  });
}

export function pVaraPesca(seed = 7): SpritePixelArtDef {
  return criarSprite((t) => {
    t.capsula(6, 26, 25, 5, 1.3, RAMPA.madeira, seed, true);
    t.capsula(6, 26, 10, 22, 2.0, RAMPA.couro, seed + 1);
    t.disco(11, 22, 2.2, RAMPA.prata, seed + 2);
    t.linha(25, 5, 25, 21, RAMPA.branco[3]);
    t.px(24, 22, RAMPA.ferro[4]);
    t.px(23, 22, RAMPA.ferro[3]);
    t.px(22, 21, RAMPA.ferro[4]);
    t.disco(25, 18, 2.0, RAMPA.vermelho, seed + 3);
    t.px(25, 19, RAMPA.branco[4]);
  });
}

export function pEspada(lamina: RampaCor, guarda: RampaCor, cabo: RampaCor = RAMPA.couro, brilho?: string, seed = 8): SpritePixelArtDef {
  return criarSprite((t) => {
    if (brilho) t.aura(21, 10, 8, brilho);
    // Lâmina diagonal larga com sulco central
    t.poligono([[11, 18], [24, 4], [28, 4], [28, 8], [14, 21]], lamina, seed, 'lamina');
    t.linha(14, 17, 26, 5, lamina[4]);
    t.linha(13, 19, 24, 8, lamina[1]);
    // Guarda
    t.capsula(9, 14, 18, 23, 1.7, guarda, seed + 1);
    // Cabo e pomo
    t.capsula(7, 25, 12, 20, 1.8, cabo, seed + 2);
    t.disco(6, 26, 2.4, guarda, seed + 3);
  });
}

export function pAdaga(lamina: RampaCor, guarda: RampaCor, cabo: RampaCor = RAMPA.couro, seed = 9, serrilhada = false): SpritePixelArtDef {
  return criarSprite((t) => {
    t.poligono([[13, 17], [24, 6], [26, 7], [25, 10], [16, 20]], lamina, seed, 'lamina');
    t.linha(15, 17, 25, 7, lamina[4]);
    if (serrilhada) {
      t.px(21, 13, lamina[4]);
      t.px(19, 16, lamina[4]);
    }
    t.capsula(11, 14, 18, 21, 1.4, guarda, seed + 1);
    t.capsula(8, 24, 13, 19, 1.7, cabo, seed + 2);
    t.disco(8, 24, 2.0, guarda, seed + 3);
  });
}

export function pLanca(ponta: RampaCor, haste: RampaCor = RAMPA.madeira, seed = 10, presas = false): SpritePixelArtDef {
  return criarSprite((t) => {
    t.capsula(5, 27, 22, 10, 1.4, haste, seed, true);
    t.poligono([[19, 10], [27, 4], [28, 5], [22, 13]], ponta, seed + 1, 'lamina');
    t.linha(21, 9, 27, 5, ponta[4]);
    if (presas) {
      t.linha(19, 12, 17, 8, RAMPA.osso[4]);
      t.linha(21, 14, 24, 16, RAMPA.osso[4]);
    }
    amarracao(t, 20, 11);
  });
}

export function pArco(madeira: RampaCor, pena: RampaCor = RAMPA.branco, seed = 11): SpritePixelArtDef {
  return criarSprite((t) => {
    // Corda
    t.linha(7, 23, 23, 7, RAMPA.branco[3]);
    // Arco curvo
    for (let i = 0; i <= 24; i++) {
      const a = -Math.PI * 0.78 + (i / 24) * Math.PI * 0.96;
      const x = 19 - Math.cos(a) * 12;
      const y = 19 + Math.sin(a) * 12;
      t.disco(x, y, 1.6, madeira, seed);
    }
    // Empunhadura
    t.capsula(9, 9, 12, 12, 1.9, RAMPA.couro, seed + 1);
    // Flecha engatada opcional
    t.linha(10, 21, 24, 8, RAMPA.madeiraClara[3]);
    t.poligono([[22, 7], [26, 6], [25, 10]], RAMPA.ferro, seed + 2, 'lamina');
    t.px(9, 22, pena[3]);
    t.px(8, 20, pena[4]);
  });
}

export function pCajado(haste: RampaCor, gema: RampaCor, brilho: string, seed = 12): SpritePixelArtDef {
  return criarSprite((t) => {
    t.aura(23, 8, 7, brilho);
    t.capsula(6, 26, 21, 11, 1.6, haste, seed, true);
    // Garras da ponta
    t.linha(19, 10, 21, 5, haste[3]);
    t.linha(22, 13, 27, 11, haste[3]);
    t.disco(23, 8, 3.8, gema, seed + 1);
    brilhoMetal(t, 21, 6, gema[4]);
  });
}

export function pManopla(cor: RampaCor, garra: RampaCor, seed = 13): SpritePixelArtDef {
  return criarSprite((t) => {
    t.elipse(14, 18, 7.5, 6.5, cor, seed, -25);
    t.rect(7, 21, 11, 5, RAMPA.couro, seed + 1);
    for (let i = 0; i < 3; i++) {
      const ox = 16 + i * 3;
      const oy = 11 + i * 2;
      t.poligono([[ox - 1, oy + 4], [ox + 6, oy - 3], [ox + 4, oy + 1], [ox + 1, oy + 6]], garra, seed + 2 + i, 'lamina');
    }
  });
}

export function pFlecha(ponta: RampaCor, pena: RampaCor, seed = 14, veneno = false): SpritePixelArtDef {
  return criarSprite((t) => {
    t.capsula(6, 26, 23, 9, 1.2, RAMPA.madeiraClara, seed);
    t.poligono([[20, 9], [27, 4], [24, 12]], ponta, seed + 1, 'lamina');
    if (veneno) t.px(25, 6, RAMPA.veneno[4]);
    t.poligono([[5, 25], [8, 22], [11, 25], [7, 28]], pena, seed + 2);
    t.linha(6, 26, 9, 23, pena[4]);
  });
}

// ---------------------------------------------------------------------------
// ARMADURAS, ESCUDOS, MOCHILAS E BOLSAS
// ---------------------------------------------------------------------------

export function pElmo(r: RampaCor, detalhe: RampaCor = RAMPA.ouro, seed = 20): SpritePixelArtDef {
  return criarSprite((t) => {
    t.elipse(16, 15, 9.5, 8.8, r, seed);
    t.rect(7, 17, 18, 7, r, seed + 1);
    // Viseira escura
    t.rect(10, 17, 12, 4, RAMPA.preto, seed + 2);
    t.rect(15, 16, 2, 7, detalhe, seed + 3);
    t.linha(11, 9, 18, 8, r[4]);
    // Crista
    t.elipse(16, 6, 3.0, 2.2, detalhe, seed + 4);
  });
}

export function pArmadura(r: RampaCor, detalhe: RampaCor = RAMPA.couro, seed = 21): SpritePixelArtDef {
  return criarSprite((t) => {
    // Peitoral + ombreiras
    t.poligono([[9, 6], [23, 6], [25, 16], [22, 26], [10, 26], [7, 16]], r, seed);
    t.elipse(8, 10, 4.2, 4.2, r, seed + 1);
    t.elipse(24, 10, 4.2, 4.2, r, seed + 2);
    // Decote
    t.elipse(16, 6, 3.6, 2.4, RAMPA.preto, seed + 3, 0, false);
    // Cinto
    t.rect(9, 19, 14, 3, detalhe, seed + 4);
    t.rect(14, 19, 4, 3, RAMPA.ouro, seed + 5);
    // Relevo do peitoral
    t.linha(12, 10, 19, 10, r[4]);
    t.linha(16, 10, 16, 18, r[1]);
  });
}

export function pBotas(r: RampaCor, detalhe: RampaCor = RAMPA.couro, seed = 22, asa = false): SpritePixelArtDef {
  return criarSprite((t) => {
    // Par de botas 3/4
    t.rect(6, 10, 7, 12, r, seed);
    t.elipse(11, 22, 5.2, 3.2, r, seed + 1);
    t.rect(15, 12, 7, 12, r, seed + 2);
    t.elipse(21, 24, 5.5, 3.3, r, seed + 3);
    t.rect(6, 10, 7, 3, detalhe, seed + 4);
    t.rect(15, 12, 7, 3, detalhe, seed + 5);
    if (asa) {
      t.poligono([[5, 14], [1, 8], [7, 10]], RAMPA.ouro, seed + 6);
      t.poligono([[22, 15], [29, 9], [25, 16]], RAMPA.ouro, seed + 7);
    }
  });
}

export function pEscudo(r: RampaCor, borda: RampaCor, seed = 23): SpritePixelArtDef {
  return criarSprite((t) => {
    t.poligono([[7, 6], [25, 6], [25, 17], [16, 27], [7, 17]], borda, seed);
    t.poligono([[9, 8], [23, 8], [23, 16], [16, 24], [9, 16]], r, seed + 1);
    // Cruz/umbo central
    t.linha(16, 9, 16, 23, borda[3]);
    t.linha(10, 14, 22, 14, borda[3]);
    t.disco(16, 14, 3.2, borda, seed + 2);
    brilhoMetal(t, 14, 12, borda[4]);
  });
}

export function pCinto(seed = 24): SpritePixelArtDef {
  return criarSprite((t) => {
    t.elipse(16, 16, 11.5, 6.2, RAMPA.couro, seed);
    t.elipse(16, 16, 7.8, 3.6, RAMPA.preto, seed + 1, 0, false);
    t.rect(12, 19, 8, 5, RAMPA.ouro, seed + 2);
    t.rect(14, 20, 4, 3, RAMPA.preto, seed + 3);
    t.rect(5, 15, 5, 6, RAMPA.couroClaro, seed + 4);
    t.rect(22, 15, 5, 6, RAMPA.couroClaro, seed + 5);
  });
}

export function pMochila(r: RampaCor, tira: RampaCor = RAMPA.couro, seed = 25, rolo = true): SpritePixelArtDef {
  return criarSprite((t) => {
    if (rolo) {
      t.capsula(9, 7, 23, 7, 3.0, RAMPA.corda, seed);
    }
    t.elipse(16, 18, 9.5, 9.5, r, seed + 1);
    t.rect(7, 13, 18, 12, r, seed + 2);
    t.poligono([[7, 11], [25, 11], [23, 18], [9, 18]], r, seed + 3);
    // Tiras e fivelas
    t.rect(11, 13, 2, 11, tira, seed + 4);
    t.rect(19, 13, 2, 11, tira, seed + 5);
    t.rect(10, 17, 4, 3, RAMPA.ouro, seed + 6);
    t.rect(18, 17, 4, 3, RAMPA.ouro, seed + 7);
    // Bolso frontal
    t.rect(12, 20, 8, 6, tira, seed + 8);
  });
}

export function pBolsa(r: RampaCor, corda: RampaCor = RAMPA.corda, seed = 26): SpritePixelArtDef {
  return criarSprite((t) => {
    t.elipse(16, 19, 8.8, 7.6, r, seed);
    t.poligono([[11, 12], [21, 12], [18, 7], [14, 7]], r, seed + 1);
    t.rect(11, 11, 10, 2, corda, seed + 2);
    t.linha(12, 11, 10, 15, corda[3]);
    t.linha(20, 11, 22, 15, corda[3]);
    t.disco(16, 19, 2.0, RAMPA.ouro, seed + 3);
  });
}

export function pCapa(r: RampaCor, borda: RampaCor, seed = 27): SpritePixelArtDef {
  return criarSprite((t) => {
    t.poligono([[11, 5], [21, 5], [26, 26], [16, 23], [6, 26]], r, seed);
    t.poligono([[11, 5], [21, 5], [22, 10], [10, 10]], borda, seed + 1);
    t.disco(16, 8, 2.3, RAMPA.ouro, seed + 2);
    t.linha(12, 11, 9, 24, r[4]);
  });
}

// ---------------------------------------------------------------------------
// JOIAS, CHAVES, LIVROS, MAPAS, LUZES E EXPLORAÇÃO
// ---------------------------------------------------------------------------

export function pAnel(metal: RampaCor, gema: RampaCor, seed = 30): SpritePixelArtDef {
  return criarSprite((t) => {
    t.disco(16, 18, 8.2, metal, seed);
    t.disco(16, 18, 4.6, RAMPA.preto, seed + 1, false);
    // Recorte interno real transparente
    for (let y = 13; y <= 23; y++) {
      for (let x = 11; x <= 21; x++) {
        if ((x - 16) ** 2 + (y - 18) ** 2 < 22) t.px(x, y, null);
      }
    }
    t.poligono([[16, 6], [21, 10], [16, 14], [11, 10]], gema, seed + 2);
    brilhoMetal(t, 14, 8, gema[4]);
  });
}

export function pColar(metal: RampaCor, gema: RampaCor, seed = 31, aura?: string): SpritePixelArtDef {
  return criarSprite((t) => {
    if (aura) t.aura(16, 21, 7, aura);
    for (let i = 0; i <= 26; i++) {
      const a = Math.PI * 0.1 + (i / 26) * Math.PI * 0.8;
      t.px(16 + Math.cos(a) * 9, 5 + Math.sin(a) * 11, metal[3]);
      t.px(16 + Math.cos(a) * 9, 6 + Math.sin(a) * 11, metal[2]);
    }
    t.poligono([[16, 15], [21, 20], [16, 26], [11, 20]], gema, seed);
    brilhoMetal(t, 14, 18, gema[4]);
  });
}

export function pBracelete(metal: RampaCor, gema?: RampaCor, seed = 32): SpritePixelArtDef {
  return criarSprite((t) => {
    t.elipse(16, 16, 10.5, 7.0, metal, seed);
    for (let y = 10; y <= 22; y++) {
      for (let x = 7; x <= 25; x++) {
        if (((x - 16) / 6.8) ** 2 + ((y - 16) / 3.8) ** 2 < 1) t.px(x, y, null);
      }
    }
    if (gema) {
      t.disco(16, 21, 2.5, gema, seed + 1);
      t.px(15, 20, gema[4]);
    }
  });
}

export function pTiara(metal: RampaCor, gema: RampaCor, seed = 33): SpritePixelArtDef {
  return criarSprite((t) => {
    t.poligono([[5, 20], [8, 12], [12, 16], [16, 8], [20, 16], [24, 12], [27, 20], [23, 23], [9, 23]], metal, seed);
    t.disco(16, 15, 2.6, gema, seed + 1);
    t.px(15, 14, gema[4]);
    t.disco(9, 17, 1.5, gema, seed + 2);
    t.disco(23, 17, 1.5, gema, seed + 3);
  });
}

export function pBrincos(metal: RampaCor, gema: RampaCor, seed = 34): SpritePixelArtDef {
  return criarSprite((t) => {
    for (const cx of [10, 22]) {
      t.disco(cx, 10, 2.2, metal, seed);
      t.linha(cx, 12, cx, 16, metal[3]);
      t.poligono([[cx, 16], [cx + 4, 21], [cx, 26], [cx - 4, 21]], gema, seed + 1);
      t.px(cx - 1, 19, gema[4]);
    }
  });
}

export function pChave(metal: RampaCor, seed = 35): SpritePixelArtDef {
  return criarSprite((t) => {
    t.disco(10, 21, 5.8, metal, seed);
    for (let y = 17; y <= 25; y++) {
      for (let x = 6; x <= 14; x++) {
        if ((x - 10) ** 2 + (y - 21) ** 2 < 7) t.px(x, y, null);
      }
    }
    t.capsula(13, 18, 25, 6, 1.6, metal, seed + 1);
    t.rect(22, 8, 5, 2, metal, seed + 2);
    t.rect(19, 11, 5, 2, metal, seed + 3);
  });
}

export function pTocha(chama: RampaCor = RAMPA.fogo, seed = 36): SpritePixelArtDef {
  return criarSprite((t) => {
    t.aura(21, 9, 8, chama[3]);
    t.capsula(7, 25, 19, 13, 2.1, RAMPA.madeira, seed, true);
    t.capsula(16, 16, 20, 12, 2.6, RAMPA.corda, seed + 1);
    t.poligono([[18, 12], [19, 5], [23, 3], [26, 8], [23, 14]], chama, seed + 2);
    t.elipse(21, 9, 2.2, 3.0, RAMPA.amarelo, seed + 3);
    t.px(21, 9, '#ffffff');
  });
}

export function pLanterna(luz: RampaCor, metal: RampaCor = RAMPA.ferro, seed = 37): SpritePixelArtDef {
  return criarSprite((t) => {
    t.aura(16, 17, 9, luz[3]);
    t.linha(12, 6, 20, 6, metal[3]);
    t.rect(9, 8, 14, 3, metal, seed);
    t.rect(10, 11, 12, 12, luz, seed + 1);
    t.rect(14, 14, 4, 6, RAMPA.branco, seed + 2);
    t.rect(10, 11, 2, 12, metal, seed + 3);
    t.rect(20, 11, 2, 12, metal, seed + 4);
    t.rect(9, 23, 14, 3, metal, seed + 5);
  });
}

export function pLivro(capa: RampaCor, detalhe: RampaCor = RAMPA.ouro, seed = 38): SpritePixelArtDef {
  return criarSprite((t) => {
    t.poligono([[6, 10], [19, 4], [27, 9], [14, 15]], capa, seed);
    t.poligono([[6, 10], [14, 15], [14, 27], [6, 22]], capa, seed + 1);
    t.poligono([[14, 15], [27, 9], [27, 21], [14, 27]], RAMPA.miolo, seed + 2);
    t.linha(14, 17, 26, 11, RAMPA.miolo[1]);
    t.linha(14, 21, 26, 15, RAMPA.miolo[1]);
    t.disco(17, 10, 2.2, detalhe, seed + 3);
  });
}

export function pMapa(marcado = false, seed = 39): SpritePixelArtDef {
  return criarSprite((t) => {
    t.poligono([[5, 8], [13, 6], [20, 9], [27, 6], [27, 24], [19, 26], [12, 23], [5, 25]], RAMPA.areia, seed);
    t.linha(12, 8, 12, 22, RAMPA.areia[1]);
    t.linha(19, 10, 19, 25, RAMPA.areia[1]);
    t.linha(9, 17, 17, 14, RAMPA.terra[2]);
    if (marcado) {
      t.linha(20, 12, 24, 16, RAMPA.vermelho[3]);
      t.linha(24, 12, 20, 16, RAMPA.vermelho[3]);
    }
  });
}

// ---------------------------------------------------------------------------
// MINÉRIOS, BARRAS, TIJOLOS, BLOCOS E MATERIAIS
// ---------------------------------------------------------------------------

export function pBarra(r: RampaCor, seed = 40): SpritePixelArtDef {
  return criarSprite((t) => {
    t.poligono([[5, 19], [16, 10], [27, 14], [16, 23]], r, seed);
    t.poligono([[5, 19], [16, 23], [16, 26], [5, 22]], r, seed + 1);
    t.poligono([[16, 23], [27, 14], [27, 17], [16, 26]], r, seed + 2);
    t.linha(8, 17, 16, 11, r[4]);
    brilhoMetal(t, 15, 13, r[4]);
  });
}

export function pMinerio(rocha: RampaCor, veio: RampaCor, seed = 41): SpritePixelArtDef {
  return criarSprite((t) => {
    t.elipse(16, 17, 10.5, 9.0, rocha, seed, -12);
    t.poligono([[10, 12], [17, 7], [24, 11], [20, 19], [11, 18]], rocha, seed + 1);
    t.disco(12, 13, 2.8, veio, seed + 2);
    t.disco(20, 16, 3.0, veio, seed + 3);
    t.disco(16, 21, 2.4, veio, seed + 4);
    t.disco(17, 11, 2.0, veio, seed + 5);
    brilhoMetal(t, 11, 12, veio[4]);
    brilhoMetal(t, 19, 15, veio[4]);
  });
}

export function pTijolo(r: RampaCor, seed = 42): SpritePixelArtDef {
  return criarSprite((t) => {
    t.caixaIso(16, 13, 11, 5.5, 8, r, r, r, seed);
    t.linha(12, 10, 18, 13, r[0]);
    t.px(10, 14, r[4]);
  });
}

export function pBloco(r: RampaCor, seed = 43): SpritePixelArtDef {
  return criarSprite((t) => {
    t.caixaIso(16, 12, 10, 6, 10, r, r, r, seed);
    t.linha(11, 16, 16, 18, r[0]);
    t.linha(16, 22, 23, 18, r[0]);
  });
}

export function pCristal(r: RampaCor, aura: string, seed = 44): SpritePixelArtDef {
  return criarSprite((t) => {
    t.aura(16, 15, 10, aura);
    t.poligono([[16, 3], [22, 11], [20, 26], [12, 26], [10, 11]], r, seed, 'lamina');
    t.poligono([[16, 3], [16, 26], [12, 26], [10, 11]], r, seed + 1);
    t.poligono([[7, 17], [11, 11], [13, 25], [8, 26]], r, seed + 2);
    t.poligono([[25, 15], [22, 11], [19, 25], [24, 26]], r, seed + 3);
    t.linha(15, 5, 12, 12, r[4]);
    brilhoMetal(t, 14, 9, '#ffffff');
  });
}

export function pMoeda(seed = 45): SpritePixelArtDef {
  return criarSprite((t) => {
    t.elipse(16, 17, 10.2, 10.2, RAMPA.ouro, seed);
    t.elipse(16, 16, 9.6, 9.6, RAMPA.ouro, seed + 1);
    t.elipse(16, 16, 7.2, 7.2, RAMPA.solar, seed + 2);
    t.rect(14, 11, 4, 10, RAMPA.ouro, seed + 3);
    brilhoMetal(t, 10, 10, '#ffffff');
  });
}

export function pTabua(r: RampaCor = RAMPA.madeiraClara, seed = 46): SpritePixelArtDef {
  return criarSprite((t) => {
    t.poligono([[4, 19], [19, 7], [28, 12], [13, 24]], r, seed);
    t.poligono([[4, 19], [13, 24], [13, 27], [4, 22]], r, seed + 1);
    t.poligono([[13, 24], [28, 12], [28, 15], [13, 27]], r, seed + 2);
    t.linha(8, 17, 22, 9, r[1]);
    t.linha(11, 20, 25, 12, r[1]);
    t.px(7, 19, RAMPA.ferro[2]);
    t.px(24, 12, RAMPA.ferro[2]);
  });
}

export function pTronco(r: RampaCor, seed = 47): SpritePixelArtDef {
  return criarSprite((t) => {
    t.capsula(10, 22, 22, 9, 6.2, r, seed, true);
    t.elipse(10, 22, 5.8, 5.6, RAMPA.miolo, seed + 1, 25);
    t.elipse(10, 22, 3.6, 3.4, r, seed + 2, 25, false);
    t.px(10, 22, RAMPA.miolo[1]);
    // Galho lateral
    t.capsula(14, 13, 12, 8, 1.3, r, seed + 3);
    t.capsula(20, 18, 25, 17, 1.2, r, seed + 4);
  });
}

export function pCorda(r: RampaCor = RAMPA.corda, gancho = false, seed = 48): SpritePixelArtDef {
  return criarSprite((t) => {
    for (let i = 0; i < 3; i++) {
      t.elipse(16, 17 + i * 2, 9.5 - i * 0.6, 5.6, r, seed + i);
      for (let y = 13 + i * 2; y <= 21 + i * 2; y++) {
        for (let x = 9; x <= 23; x++) {
          if (((x - 16) / (6.4 - i * 0.6)) ** 2 + ((y - (17 + i * 2)) / 2.8) ** 2 < 1) {
            t.px(x, y, null);
          }
        }
      }
    }
    if (gancho) {
      t.poligono([[16, 4], [22, 6], [24, 12], [20, 11], [19, 8], [13, 11], [11, 8]], RAMPA.ferro, seed + 4, 'lamina');
    }
  });
}

export function pCouro(r: RampaCor = RAMPA.couro, seed = 49): SpritePixelArtDef {
  return criarSprite((t) => {
    t.poligono(
      [[8, 6], [16, 9], [24, 6], [26, 14], [23, 21], [26, 26], [16, 24], [6, 26], [9, 20], [6, 13]],
      r,
      seed,
    );
    t.linha(12, 11, 16, 15, r[4]);
    t.linha(16, 15, 20, 11, r[4]);
  });
}

// ---------------------------------------------------------------------------
// DROPS DE MONSTROS
// ---------------------------------------------------------------------------

export function pOsso(r: RampaCor = RAMPA.osso, aura?: string, seed = 50): SpritePixelArtDef {
  return criarSprite((t) => {
    if (aura) t.aura(16, 16, 9, aura);
    t.capsula(9, 23, 23, 9, 2.3, r, seed);
    t.disco(8, 21, 2.8, r, seed + 1);
    t.disco(11, 24, 2.8, r, seed + 2);
    t.disco(21, 8, 2.8, r, seed + 3);
    t.disco(24, 11, 2.8, r, seed + 4);
  });
}

export function pCranio(r: RampaCor = RAMPA.osso, olhoCor = RAMPA.preto[0], seed = 51): SpritePixelArtDef {
  return criarSprite((t) => {
    t.elipse(16, 13, 8.8, 8.0, r, seed);
    t.rect(10, 19, 12, 6, r, seed + 1);
    t.disco(12, 15, 2.4, RAMPA.preto, seed + 2, false);
    t.disco(20, 15, 2.4, RAMPA.preto, seed + 3, false);
    t.px(12, 15, olhoCor);
    t.px(20, 15, olhoCor);
    t.px(16, 18, RAMPA.preto[0]);
    t.px(12, 23, RAMPA.preto[0]);
    t.px(15, 23, RAMPA.preto[0]);
    t.px(18, 23, RAMPA.preto[0]);
  });
}

export function pPresa(r: RampaCor = RAMPA.osso, seed = 52): SpritePixelArtDef {
  return criarSprite((t) => {
    t.poligono([[8, 25], [9, 16], [15, 9], [25, 5], [20, 15], [14, 25]], r, seed, 'lamina');
    t.linha(11, 18, 23, 7, r[4]);
    t.rect(7, 22, 8, 4, RAMPA.vermelho, seed + 1);
  });
}

export function pPena(r: RampaCor, seed = 53): SpritePixelArtDef {
  return criarSprite((t) => {
    t.poligono([[9, 23], [14, 10], [25, 4], [24, 14], [14, 24]], r, seed);
    t.linha(7, 26, 23, 6, RAMPA.branco[4]);
    t.linha(14, 15, 19, 13, r[0]);
    t.linha(17, 11, 22, 9, r[0]);
  });
}

export function pEscama(r: RampaCor, seed = 54): SpritePixelArtDef {
  return criarSprite((t) => {
    t.poligono([[16, 5], [25, 12], [23, 24], [16, 27], [9, 24], [7, 12]], r, seed);
    t.linha(11, 11, 16, 7, r[4]);
    t.linha(10, 17, 16, 22, r[1]);
    t.linha(22, 17, 16, 22, r[1]);
  });
}

export function pGel(r: RampaCor, brilho = '#ffffff', seed = 55): SpritePixelArtDef {
  return criarSprite((t) => {
    t.elipse(16, 19, 9.6, 7.6, r, seed);
    t.elipse(16, 13, 6.2, 5.2, r, seed + 1);
    brilhoMetal(t, 12, 12, brilho);
    t.px(20, 18, r[4]);
  });
}

// ---------------------------------------------------------------------------
// PLANTAS, FRUTAS, AMORAS, VEGETAIS, COGUMELOS
// ---------------------------------------------------------------------------

export function pAmora(r: RampaCor, brilho = '#ffffff', seed = 60): SpritePixelArtDef {
  return criarSprite((t) => {
    // Ramalhete de frutinhas
    t.disco(12, 17, 5.2, r, seed);
    t.disco(20, 17, 5.2, r, seed + 1);
    t.disco(16, 21, 5.5, r, seed + 2);
    t.disco(16, 13, 4.6, r, seed + 3);
    // Folhas no topo
    t.elipse(12, 9, 4.5, 2.5, RAMPA.folha, seed + 4, -25);
    t.elipse(20, 9, 4.5, 2.5, RAMPA.folha, seed + 5, 25);
    t.linha(16, 6, 16, 11, RAMPA.madeira[2]);
    t.px(11, 15, brilho);
    t.px(15, 19, brilho);
    t.px(19, 15, brilho);
  });
}

export function pFrutaRedonda(r: RampaCor, cabo = RAMPA.madeira, folha = true, seed = 61): SpritePixelArtDef {
  return criarSprite((t) => {
    t.elipse(16, 18, 9.2, 8.6, r, seed);
    t.linha(16, 10, 17, 5, cabo[2]);
    if (folha) t.elipse(21, 8, 4.4, 2.3, RAMPA.folha, seed + 1, -25);
    brilhoMetal(t, 11, 14, r[4]);
  });
}

export function pCogumelo(chapeu: RampaCor, aura?: string, seed = 62): SpritePixelArtDef {
  return criarSprite((t) => {
    if (aura) t.aura(16, 14, 10, aura);
    t.capsula(16, 15, 16, 25, 3.8, RAMPA.osso, seed);
    t.elipse(16, 13, 10.2, 6.8, chapeu, seed + 1);
    t.rect(7, 15, 18, 3, chapeu, seed + 2);
    // Pintas claras
    t.disco(12, 11, 1.8, RAMPA.branco, seed + 3, false);
    t.disco(20, 12, 1.6, RAMPA.branco, seed + 4, false);
    t.disco(16, 9, 1.4, RAMPA.branco, seed + 5, false);
  });
}

export function pFlor(petalas: RampaCor, miolo: RampaCor, aura?: string, seed = 63): SpritePixelArtDef {
  return criarSprite((t) => {
    if (aura) t.aura(16, 12, 9, aura);
    t.capsula(16, 14, 16, 27, 1.2, RAMPA.folha, seed);
    t.elipse(12, 22, 4.0, 2.0, RAMPA.folha, seed + 1, -30);
    t.elipse(20, 20, 4.0, 2.0, RAMPA.folha, seed + 2, 30);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      t.disco(16 + Math.cos(a) * 5.2, 11 + Math.sin(a) * 5.2, 3.4, petalas, seed + 3 + i);
    }
    t.disco(16, 11, 2.8, miolo, seed + 10);
  });
}

export function pErva(r: RampaCor = RAMPA.hortela, seed = 64): SpritePixelArtDef {
  return criarSprite((t) => {
    t.capsula(16, 26, 16, 10, 1.2, r, seed);
    t.elipse(10, 19, 5.2, 2.8, r, seed + 1, -35);
    t.elipse(22, 17, 5.2, 2.8, r, seed + 2, 35);
    t.elipse(12, 12, 4.5, 2.4, r, seed + 3, -40);
    t.elipse(20, 11, 4.5, 2.4, r, seed + 4, 40);
    t.disco(16, 7, 2.8, r, seed + 5);
  });
}

export function pSemente(seed = 65): SpritePixelArtDef {
  return criarSprite((t) => {
    for (const [cx, cy, rot] of [[11, 18, -30], [18, 12, 20], [20, 21, -15]]) {
      t.elipse(cx, cy, 4.2, 2.7, RAMPA.trigo, seed + cx, rot);
      t.px(cx - 1, cy - 1, RAMPA.trigo[4]);
    }
  });
}

// ---------------------------------------------------------------------------
// COMIDAS, CARNES, SOPAS, TORTAS, PÃES, POÇÕES E VINHOS
// ---------------------------------------------------------------------------

export function pCarne(r: RampaCor, assada = false, seed = 70): SpritePixelArtDef {
  return criarSprite((t) => {
    t.elipse(15, 17, 9.8, 7.6, r, seed, -22);
    if (!assada) {
      t.elipse(15, 17, 5.4, 3.6, RAMPA.branco, seed + 1, -22, false);
      t.elipse(15, 17, 3.2, 2.2, r, seed + 2, -22);
    } else {
      t.linha(11, 14, 15, 20, RAMPA.preto[0]);
      t.linha(16, 12, 20, 18, RAMPA.preto[0]);
    }
    t.capsula(20, 10, 25, 6, 1.8, RAMPA.osso, seed + 3);
    t.disco(25, 5, 2.0, RAMPA.osso, seed + 4);
  });
}

export function pPeixe(r: RampaCor, seed = 71): SpritePixelArtDef {
  return criarSprite((t) => {
    t.elipse(17, 16, 9.6, 5.6, r, seed, -15);
    t.poligono([[9, 18], [4, 14], [5, 24]], r, seed + 1);
    t.elipse(17, 19, 6.2, 2.0, RAMPA.branco, seed + 2, -15, false);
    t.px(23, 14, RAMPA.preto[0]);
    t.px(22, 13, '#ffffff');
    t.linha(14, 11, 18, 10, r[4]);
  });
}

export function pTigelaComida(caldo: RampaCor, guarnicao?: RampaCor, vapor = false, seed = 72): SpritePixelArtDef {
  return criarSprite((t) => {
    // Tigela de madeira 3/4
    t.elipse(16, 19, 10.6, 7.2, RAMPA.madeira, seed);
    t.elipse(16, 14, 10.4, 5.0, RAMPA.madeiraClara, seed + 1);
    // Líquido interno
    t.elipse(16, 14, 8.6, 3.8, caldo, seed + 2);
    if (guarnicao) {
      t.disco(13, 14, 1.8, guarnicao, seed + 3);
      t.disco(19, 13, 1.6, guarnicao, seed + 4);
      t.disco(16, 16, 1.4, RAMPA.hortela, seed + 5);
    }
    if (vapor) {
      t.linha(13, 8, 14, 5, RAMPA.branco[3]);
      t.linha(18, 9, 19, 4, RAMPA.branco[3]);
    }
  });
}

export function pTorta(recheio: RampaCor, seed = 73): SpritePixelArtDef {
  return criarSprite((t) => {
    t.elipse(16, 19, 11.2, 6.6, RAMPA.pao, seed);
    t.elipse(16, 16, 10.6, 5.8, recheio, seed + 1);
    // Grade de massa
    for (let d = -6; d <= 6; d += 4) {
      t.linha(16 + d - 4, 13, 16 + d + 4, 19, RAMPA.pao[3]);
      t.linha(16 + d + 4, 13, 16 + d - 4, 19, RAMPA.pao[2]);
    }
  });
}

export function pPao(crosta: RampaCor, extra?: RampaCor, seed = 74): SpritePixelArtDef {
  return criarSprite((t) => {
    t.elipse(17, 16, 10.2, 7.2, crosta, seed, -28);
    t.elipse(11, 20, 6.2, 5.2, RAMPA.miolo, seed + 1, -28);
    t.linha(15, 11, 20, 15, RAMPA.miolo[4]);
    t.linha(19, 9, 24, 13, RAMPA.miolo[4]);
    if (extra) {
      t.disco(14, 13, 1.5, extra, seed + 2);
      t.disco(21, 14, 1.4, extra, seed + 3);
    }
  });
}

export function pPocao(liquido: RampaCor, aura?: string, alta = false, seed = 75): SpritePixelArtDef {
  return criarSprite((t) => {
    if (aura) t.aura(16, 18, 9, aura);
    // Corpo de vidro
    if (alta) {
      t.elipse(16, 19, 6.6, 8.2, RAMPA.vidro, seed);
      t.elipse(16, 21, 5.5, 5.6, liquido, seed + 1);
    } else {
      t.disco(16, 20, 8.0, RAMPA.vidro, seed);
      t.elipse(16, 21, 6.6, 5.6, liquido, seed + 1);
    }
    // Gargalo e rolha
    t.rect(13, 8, 6, 5, RAMPA.vidro, seed + 2);
    t.rect(12, 7, 8, 2, RAMPA.vidro, seed + 3);
    t.rect(13, 4, 6, 4, RAMPA.couroClaro, seed + 4);
    brilhoMetal(t, 12, 16, '#ffffff');
    t.px(11, 19, '#ffffff');
  });
}

export function pGarrafa(liquido: RampaCor, rotulo: RampaCor = RAMPA.areia, seed = 76): SpritePixelArtDef {
  return criarSprite((t) => {
    t.rect(10, 13, 12, 14, liquido, seed);
    t.elipse(16, 13, 6.0, 4.0, liquido, seed + 1);
    t.rect(13, 5, 6, 8, RAMPA.vidro, seed + 2);
    t.rect(13, 3, 6, 3, RAMPA.couro, seed + 3);
    t.rect(11, 17, 10, 6, rotulo, seed + 4);
    t.linha(12, 14, 12, 24, liquido[4]);
  });
}

// ---------------------------------------------------------------------------
// FEITIÇOS, ENCANTAMENTOS E CONSTRUÇÕES
// ---------------------------------------------------------------------------

export function pEncantamento(r: RampaCor, aura: string, seed = 80): SpritePixelArtDef {
  return criarSprite((t) => {
    t.aura(16, 16, 11, aura);
    t.poligono([[16, 4], [25, 11], [23, 25], [9, 25], [7, 11]], RAMPA.pedra, seed);
    t.poligono([[16, 7], [22, 12], [20, 22], [12, 22], [10, 12]], r, seed + 1);
    t.linha(16, 9, 16, 20, '#ffffff');
    t.linha(12, 14, 20, 14, '#ffffff');
  });
}

export function pFeitico(r: RampaCor, aura: string, seed = 81): SpritePixelArtDef {
  return criarSprite((t) => {
    t.aura(16, 16, 12, aura);
    t.disco(16, 16, 8.2, r, seed);
    t.disco(16, 16, 4.8, RAMPA.branco, seed + 1);
    for (let i = 0; i < 4; i++) {
      const a = i * (Math.PI / 2) + Math.PI / 4;
      t.px(16 + Math.cos(a) * 11, 16 + Math.sin(a) * 11, r[4]);
    }
  });
}

export function pEstacao(base: RampaCor, topo: RampaCor, chama?: RampaCor, seed = 90): SpritePixelArtDef {
  return criarSprite((t) => {
    t.caixaIso(16, 14, 11, 6, 10, topo, base, base, seed);
    if (chama) {
      t.elipse(16, 21, 3.6, 3.2, chama, seed + 1);
      t.px(16, 20, '#ffffff');
    } else {
      t.rect(12, 9, 8, 3, topo, seed + 2);
      t.px(15, 10, RAMPA.ouro[4]);
    }
  });
}

export function pBau(r: RampaCor = RAMPA.madeira, metal: RampaCor = RAMPA.ouro, seed = 91): SpritePixelArtDef {
  return criarSprite((t) => {
    t.caixaIso(16, 13, 11, 5.5, 9, r, r, r, seed);
    t.rect(14, 18, 4, 5, metal, seed + 1);
    t.px(16, 20, RAMPA.preto[0]);
    t.linha(8, 13, 16, 17, metal[3]);
    t.linha(16, 17, 24, 13, metal[2]);
  });
}

export function pCasa(telhado: RampaCor = RAMPA.argila, parede: RampaCor = RAMPA.madeira, seed = 92): SpritePixelArtDef {
  return criarSprite((t) => {
    t.rect(7, 15, 18, 12, parede, seed);
    t.poligono([[4, 16], [16, 5], [28, 16]], telhado, seed + 1);
    t.rect(13, 19, 6, 8, RAMPA.couro, seed + 2);
    t.rect(8, 18, 3, 3, RAMPA.solar, seed + 3);
    t.rect(21, 18, 3, 3, RAMPA.solar, seed + 4);
  });
}

export function pCama(manta: RampaCor, seed = 93): SpritePixelArtDef {
  return criarSprite((t) => {
    t.poligono([[4, 18], [18, 10], [28, 16], [14, 24]], manta, seed);
    t.poligono([[4, 18], [14, 24], [14, 27], [4, 21]], RAMPA.madeira, seed + 1);
    t.poligono([[14, 24], [28, 16], [28, 19], [14, 27]], RAMPA.madeira, seed + 2);
    t.elipse(18, 13, 4.2, 2.2, RAMPA.branco, seed + 3, -25);
  });
}

export function pFogueira(seed = 94): SpritePixelArtDef {
  return criarSprite((t) => {
    t.aura(16, 12, 9, RAMPA.fogo[3]);
    t.capsula(7, 24, 25, 19, 2.3, RAMPA.madeira, seed, true);
    t.capsula(7, 19, 25, 24, 2.3, RAMPA.madeira, seed + 1, true);
    t.poligono([[11, 20], [10, 12], [16, 4], [22, 12], [21, 20]], RAMPA.fogo, seed + 2);
    t.elipse(16, 15, 3.6, 4.6, RAMPA.amarelo, seed + 3);
    t.px(16, 16, '#ffffff');
  });
}

export function pEscada(seed = 95): SpritePixelArtDef {
  return criarSprite((t) => {
    t.capsula(10, 4, 10, 28, 1.5, RAMPA.madeira, seed, true);
    t.capsula(22, 4, 22, 28, 1.5, RAMPA.madeira, seed + 1, true);
    for (let y = 7; y <= 25; y += 6) {
      t.capsula(10, y, 22, y, 1.2, RAMPA.madeiraClara, seed + y);
      t.px(10, y, RAMPA.corda[3]);
      t.px(22, y, RAMPA.corda[3]);
    }
  });
}

export function pBarco(seed = 96): SpritePixelArtDef {
  return criarSprite((t) => {
    t.poligono([[3, 16], [29, 16], [24, 25], [8, 25]], RAMPA.madeira, seed);
    t.poligono([[5, 16], [27, 16], [24, 19], [8, 19]], RAMPA.madeiraClara, seed + 1);
    t.capsula(16, 16, 16, 5, 1.0, RAMPA.madeiraNobre, seed + 2);
    t.poligono([[17, 6], [25, 11], [17, 14]], RAMPA.branco, seed + 3);
  });
}

export function pCompostoVegetal(corBase: RampaCor, seed = 97): SpritePixelArtDef {
  return criarSprite((t) => {
    t.elipse(16, 16, 10, 9, corBase, seed);
    for (let i = 0; i < 6; i++) {
      const a = hashPx(i, 1, seed) * Math.PI * 2;
      t.disco(16 + Math.cos(a) * 5, 16 + Math.sin(a) * 4, 2.2, corBase, seed + i);
    }
  });
}

export function pItemColorido(r: RampaCor, extra: RampaCor, seed = 98): SpritePixelArtDef {
  return criarSprite((t) => {
    t.elipse(16, 17, 9.5, 8.2, r, seed, -18);
    t.disco(19, 12, 3.6, extra, seed + 1);
    t.px(12, 13, r[4]);
  });
}
