/**
 * Paletas arquitetônicas e texturas procedurais pixel-art das vilas por bioma.
 * Cada um dos 23 biomas possui padrões próprios de parede, telhado, madeira,
 * pedra e porta, além de nomes temáticos em português.
 */

export type PadraoParedeVila =
  | 'reboco'
  | 'madeira'
  | 'pedra'
  | 'tijolo_barro'
  | 'bambu'
  | 'gelo'
  | 'basalto';

export type PadraoTelhadoVila =
  | 'telha'
  | 'palha'
  | 'ardosia'
  | 'neve'
  | 'bambu'
  | 'adobe'
  | 'basalto';

export interface PaletaVilaBioma {
  biomaId: string;
  parede: [number, number, number];
  paredeVar: number;
  paredePadrao: PadraoParedeVila;
  telhado: [number, number, number];
  telhadoVar: number;
  telhadoPadrao: PadraoTelhadoVila;
  madeira: [number, number, number];
  madeiraVar: number;
  pedra: [number, number, number];
  pedraVar: number;
  portaHex: number;
  corMapa: string;
  nomesSugeridos: readonly string[];
}

const PALETA_PADRAO: PaletaVilaBioma = {
  biomaId: 'planicie',
  parede: [222, 209, 180],
  paredeVar: 10,
  paredePadrao: 'reboco',
  telhado: [164, 72, 52],
  telhadoVar: 14,
  telhadoPadrao: 'telha',
  madeira: [138, 96, 62],
  madeiraVar: 12,
  pedra: [136, 138, 142],
  pedraVar: 15,
  portaHex: 0x5c3820,
  corMapa: '#d97757',
  nomesSugeridos: ['Vila do Campo', 'Aldeia Verde', 'Morada da Planície'],
};

export const PALETAS_VILA_POR_BIOMA: Readonly<Record<string, PaletaVilaBioma>> = {
  floresta_temperada: {
    biomaId: 'floresta_temperada',
    parede: [214, 198, 166],
    paredeVar: 11,
    paredePadrao: 'reboco',
    telhado: [142, 68, 48],
    telhadoVar: 14,
    telhadoPadrao: 'telha',
    madeira: [122, 82, 50],
    madeiraVar: 12,
    pedra: [126, 130, 128],
    pedraVar: 16,
    portaHex: 0x4f2e18,
    corMapa: '#b85d43',
    nomesSugeridos: ['Vila do Carvalho', 'Refúgio da Mata', 'Bosque Velho'],
  },
  floresta_tropical: {
    biomaId: 'floresta_tropical',
    parede: [152, 108, 66],
    paredeVar: 14,
    paredePadrao: 'madeira',
    telhado: [116, 126, 56],
    telhadoVar: 16,
    telhadoPadrao: 'palha',
    madeira: [104, 68, 38],
    madeiraVar: 13,
    pedra: [112, 118, 106],
    pedraVar: 16,
    portaHex: 0x422612,
    corMapa: '#7a9442',
    nomesSugeridos: ['Vila da Selva', 'Aldeia Esmeralda', 'Rancho Tropical'],
  },
  floresta_outonal: {
    biomaId: 'floresta_outonal',
    parede: [222, 200, 168],
    paredeVar: 11,
    paredePadrao: 'reboco',
    telhado: [176, 84, 34],
    telhadoVar: 16,
    telhadoPadrao: 'telha',
    madeira: [134, 78, 44],
    madeiraVar: 12,
    pedra: [134, 126, 118],
    pedraVar: 15,
    portaHex: 0x5c2c14,
    corMapa: '#cf6b2d',
    nomesSugeridos: ['Vila do Outono', 'Folha Dourada', 'Aldeia Âmbar'],
  },
  floresta_bambu: {
    biomaId: 'floresta_bambu',
    parede: [194, 188, 122],
    paredeVar: 12,
    paredePadrao: 'bambu',
    telhado: [74, 114, 72],
    telhadoVar: 14,
    telhadoPadrao: 'bambu',
    madeira: [164, 152, 88],
    madeiraVar: 12,
    pedra: [122, 128, 118],
    pedraVar: 14,
    portaHex: 0x5d5628,
    corMapa: '#4e8a52',
    nomesSugeridos: ['Vale do Bambu', 'Vila de Jade', 'Recanto Verdejante'],
  },
  savana: {
    biomaId: 'savana',
    parede: [196, 148, 92],
    paredeVar: 13,
    paredePadrao: 'tijolo_barro',
    telhado: [194, 160, 74],
    telhadoVar: 15,
    telhadoPadrao: 'palha',
    madeira: [128, 86, 48],
    madeiraVar: 12,
    pedra: [148, 134, 114],
    pedraVar: 16,
    portaHex: 0x5e3b1c,
    corMapa: '#c9a344',
    nomesSugeridos: ['Vila da Acácia', 'Aldeia Dourada', 'Pouso da Savana'],
  },
  deserto: {
    biomaId: 'deserto',
    parede: [224, 194, 136],
    paredeVar: 11,
    paredePadrao: 'tijolo_barro',
    telhado: [198, 144, 88],
    telhadoVar: 12,
    telhadoPadrao: 'adobe',
    madeira: [152, 114, 68],
    madeiraVar: 12,
    pedra: [194, 168, 126],
    pedraVar: 13,
    portaHex: 0x734924,
    corMapa: '#d9a452',
    nomesSugeridos: ['Vila das Areias', 'Forte de Dunas', 'Sombra do Sol'],
  },
  dunas_deserto: {
    biomaId: 'dunas_deserto',
    parede: [236, 206, 146],
    paredeVar: 10,
    paredePadrao: 'tijolo_barro',
    telhado: [212, 162, 98],
    telhadoVar: 11,
    telhadoPadrao: 'adobe',
    madeira: [164, 124, 74],
    madeiraVar: 10,
    pedra: [208, 180, 134],
    pedraVar: 11,
    portaHex: 0x7a4e24,
    corMapa: '#ecc979',
    nomesSugeridos: ['Duna Dourada', 'Miragem do Sul', 'Refúgio da Areia'],
  },
  deserto_salgado: {
    biomaId: 'deserto_salgado',
    parede: [232, 228, 218],
    paredeVar: 9,
    paredePadrao: 'reboco',
    telhado: [182, 178, 162],
    telhadoVar: 11,
    telhadoPadrao: 'adobe',
    madeira: [156, 142, 118],
    madeiraVar: 12,
    pedra: [200, 196, 188],
    pedraVar: 12,
    portaHex: 0x6e604a,
    corMapa: '#c7c3b2',
    nomesSugeridos: ['Vila do Sal', 'Brisa Branca', 'Aldeia Cristalina'],
  },
  oasis_tropical: {
    biomaId: 'oasis_tropical',
    parede: [234, 212, 166],
    paredeVar: 10,
    paredePadrao: 'tijolo_barro',
    telhado: [46, 148, 152],
    telhadoVar: 14,
    telhadoPadrao: 'telha',
    madeira: [138, 102, 64],
    madeiraVar: 11,
    pedra: [188, 172, 138],
    pedraVar: 13,
    portaHex: 0x5c3e1e,
    corMapa: '#2ea0a6',
    nomesSugeridos: ['Vila do Oásis', 'Fonte Turquesa', 'Palmeiras do Sul'],
  },
  planicie: PALETA_PADRAO,
  pradaria_florida: {
    biomaId: 'pradaria_florida',
    parede: [234, 222, 192],
    paredeVar: 9,
    paredePadrao: 'reboco',
    telhado: [154, 118, 72],
    telhadoVar: 13,
    telhadoPadrao: 'palha',
    madeira: [154, 116, 74],
    madeiraVar: 11,
    pedra: [156, 154, 144],
    pedraVar: 13,
    portaHex: 0x6e4726,
    corMapa: '#d4a359',
    nomesSugeridos: ['Vila das Flores', 'Prado Alegre', 'Jardim do Vento'],
  },
  pantano: {
    biomaId: 'pantano',
    parede: [98, 92, 66],
    paredeVar: 15,
    paredePadrao: 'madeira',
    telhado: [68, 92, 58],
    telhadoVar: 16,
    telhadoPadrao: 'palha',
    madeira: [78, 66, 46],
    madeiraVar: 13,
    pedra: [94, 104, 88],
    pedraVar: 18,
    portaHex: 0x382c1c,
    corMapa: '#547347',
    nomesSugeridos: ['Vila do Musgo', 'Cais da Neblina', 'Brejo Antigo'],
  },
  manguezal: {
    biomaId: 'manguezal',
    parede: [118, 92, 66],
    paredeVar: 14,
    paredePadrao: 'madeira',
    telhado: [92, 102, 54],
    telhadoVar: 15,
    telhadoPadrao: 'palha',
    madeira: [92, 68, 44],
    madeiraVar: 13,
    pedra: [108, 110, 96],
    pedraVar: 16,
    portaHex: 0x3d2814,
    corMapa: '#6a783d',
    nomesSugeridos: ['Vila do Mangue', 'Raízes do Mar', 'Baía Verde'],
  },
  taiga: {
    biomaId: 'taiga',
    parede: [112, 82, 58],
    paredeVar: 13,
    paredePadrao: 'madeira',
    telhado: [68, 86, 106],
    telhadoVar: 13,
    telhadoPadrao: 'ardosia',
    madeira: [94, 68, 46],
    madeiraVar: 12,
    pedra: [114, 118, 124],
    pedraVar: 16,
    portaHex: 0x3b2412,
    corMapa: '#526b87',
    nomesSugeridos: ['Vila do Pinheiro', 'Abrigo da Taiga', 'Norte Verde'],
  },
  floresta_nevada: {
    biomaId: 'floresta_nevada',
    parede: [132, 106, 86],
    paredeVar: 12,
    paredePadrao: 'madeira',
    telhado: [216, 228, 238],
    telhadoVar: 10,
    telhadoPadrao: 'neve',
    madeira: [112, 86, 66],
    madeiraVar: 12,
    pedra: [138, 146, 156],
    pedraVar: 15,
    portaHex: 0x452c1b,
    corMapa: '#c8dce8',
    nomesSugeridos: ['Vila da Neve', 'Pinhal Gelado', 'Refúgio Branco'],
  },
  tundra: {
    biomaId: 'tundra',
    parede: [148, 152, 154],
    paredeVar: 14,
    paredePadrao: 'pedra',
    telhado: [168, 184, 198],
    telhadoVar: 12,
    telhadoPadrao: 'neve',
    madeira: [122, 114, 102],
    madeiraVar: 12,
    pedra: [124, 130, 134],
    pedraVar: 16,
    portaHex: 0x4c4034,
    corMapa: '#9fb4c4',
    nomesSugeridos: ['Vila da Tundra', 'Vento Frio', 'Aldeia Cinzenta'],
  },
  geleira: {
    biomaId: 'geleira',
    parede: [158, 206, 232],
    paredeVar: 11,
    paredePadrao: 'gelo',
    telhado: [228, 240, 250],
    telhadoVar: 8,
    telhadoPadrao: 'neve',
    madeira: [128, 154, 178],
    madeiraVar: 11,
    pedra: [132, 172, 198],
    pedraVar: 12,
    portaHex: 0x3b5870,
    corMapa: '#7cc4ea',
    nomesSugeridos: ['Vila da Geada', 'Porto Glacial', 'Coroa de Gelo'],
  },
  pico_alpino: {
    biomaId: 'pico_alpino',
    parede: [138, 140, 148],
    paredeVar: 15,
    paredePadrao: 'pedra',
    telhado: [198, 208, 222],
    telhadoVar: 12,
    telhadoPadrao: 'neve',
    madeira: [106, 86, 70],
    madeiraVar: 12,
    pedra: [112, 116, 124],
    pedraVar: 17,
    portaHex: 0x402d20,
    corMapa: '#b8c6d9',
    nomesSugeridos: ['Vila Alpina', 'Mirante do Pico', 'Ninho das Nuvens'],
  },
  montanha_roxa: {
    biomaId: 'montanha_roxa',
    parede: [128, 112, 144],
    paredeVar: 14,
    paredePadrao: 'pedra',
    telhado: [98, 62, 128],
    telhadoVar: 14,
    telhadoPadrao: 'ardosia',
    madeira: [96, 78, 102],
    madeiraVar: 12,
    pedra: [108, 96, 122],
    pedraVar: 16,
    portaHex: 0x3c274a,
    corMapa: '#8e5bb8',
    nomesSugeridos: ['Vila Ametista', 'Serra Roxa', 'Cume Violeta'],
  },
  terras_vulcanicas: {
    biomaId: 'terras_vulcanicas',
    parede: [78, 72, 74],
    paredeVar: 14,
    paredePadrao: 'basalto',
    telhado: [134, 52, 34],
    telhadoVar: 16,
    telhadoPadrao: 'basalto',
    madeira: [86, 62, 52],
    madeiraVar: 12,
    pedra: [62, 58, 60],
    pedraVar: 15,
    portaHex: 0x3d2219,
    corMapa: '#c9492c',
    nomesSugeridos: ['Forja de Cinzas', 'Vila do Basalto', 'Boca da Brasa'],
  },
  chapada: {
    biomaId: 'chapada',
    parede: [204, 166, 124],
    paredeVar: 13,
    paredePadrao: 'pedra',
    telhado: [164, 92, 58],
    telhadoVar: 14,
    telhadoPadrao: 'adobe',
    madeira: [136, 92, 58],
    madeiraVar: 12,
    pedra: [162, 128, 96],
    pedraVar: 15,
    portaHex: 0x5c341d,
    corMapa: '#c47247',
    nomesSugeridos: ['Vila da Chapada', 'Alto da Mesa', 'Pedra Alta'],
  },
  canion_vermelho: {
    biomaId: 'canion_vermelho',
    parede: [188, 108, 74],
    paredeVar: 13,
    paredePadrao: 'tijolo_barro',
    telhado: [142, 62, 42],
    telhadoVar: 14,
    telhadoPadrao: 'adobe',
    madeira: [128, 72, 46],
    madeiraVar: 12,
    pedra: [158, 86, 58],
    pedraVar: 15,
    portaHex: 0x4f2414,
    corMapa: '#b85032',
    nomesSugeridos: ['Pedra Vermelha', 'Vila do Cânion', 'Mesa Escarlate'],
  },
  estepe: {
    biomaId: 'estepe',
    parede: [198, 178, 142],
    paredeVar: 12,
    paredePadrao: 'tijolo_barro',
    telhado: [146, 128, 88],
    telhadoVar: 14,
    telhadoPadrao: 'palha',
    madeira: [126, 104, 72],
    madeiraVar: 12,
    pedra: [144, 136, 118],
    pedraVar: 15,
    portaHex: 0x594426,
    corMapa: '#a89262',
    nomesSugeridos: ['Vila da Estepe', 'Horizonte Seco', 'Aldeia do Vento'],
  },
  costa_dunas: {
    biomaId: 'costa_dunas',
    parede: [232, 228, 214],
    paredeVar: 9,
    paredePadrao: 'reboco',
    telhado: [56, 118, 162],
    telhadoVar: 13,
    telhadoPadrao: 'telha',
    madeira: [152, 132, 104],
    madeiraVar: 12,
    pedra: [176, 168, 148],
    pedraVar: 14,
    portaHex: 0x3b5870,
    corMapa: '#4389bd',
    nomesSugeridos: ['Vila das Dunas', 'Porto da Brisa', 'Enseada Azul'],
  },
};

export function obterPaletaVilaBioma(biomaId?: string): PaletaVilaBioma {
  if (!biomaId) return PALETA_PADRAO;
  return PALETAS_VILA_POR_BIOMA[biomaId.toLowerCase()] ?? PALETA_PADRAO;
}

export function corHexTelhadoVilaBioma(biomaId?: string): string {
  return obterPaletaVilaBioma(biomaId).corMapa;
}

export function gerarNomeVilaPorBioma(
  biomaId: string,
  indice: number,
  nomesUsados?: ReadonlySet<string>,
): string {
  const paleta = obterPaletaVilaBioma(biomaId);
  const lista = paleta.nomesSugeridos;
  for (let k = 0; k < lista.length; k++) {
    const candidato = lista[(indice + k) % lista.length];
    if (!nomesUsados || !nomesUsados.has(candidato)) return candidato;
  }
  return `${lista[indice % lista.length]} ${indice + 1}`;
}

export function preencherPixelsTexturaVila(
  data: Uint8ClampedArray,
  lado: number,
  corBase: [number, number, number],
  variacao: number,
  padrao: PadraoParedeVila | PadraoTelhadoVila | 'tabua' | 'rocha',
  seedExtra = 0,
): void {
  let s = 13 + corBase[0] * 7 + corBase[1] * 3 + seedExtra * 31;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

  for (let j = 0; j < lado; j++) {
    for (let i = 0; i < lado; i++) {
      const k = (j * lado + i) * 4;
      let delta = rnd() * variacao;
      let dr = 0;
      let dg = 0;
      let db = 0;

      if (padrao === 'tabua' || padrao === 'madeira') {
        if (j % 8 === 0) delta -= 22;
        else if (j % 8 === 1) delta += 6;
        if ((i + Math.floor(j / 8) * 11) % 24 === 0) delta -= 12;
      } else if (padrao === 'bambu') {
        if (i % 4 === 0) delta -= 20;
        else if (i % 4 === 2) delta += 10;
        if ((j + Math.floor(i / 4) * 5) % 12 === 0) delta -= 18;
      } else if (padrao === 'pedra' || padrao === 'rocha') {
        const linha = Math.floor(j / 8);
        const off = (linha % 2) * 8;
        if (j % 8 === 0 || (i + off) % 16 === 0) delta -= 24;
        else if ((j % 8 === 1) || ((i + off) % 16 === 1)) delta += 6;
      } else if (padrao === 'tijolo_barro') {
        const linha = Math.floor(j / 6);
        const off = (linha % 2) * 6;
        if (j % 6 === 0 || (i + off) % 12 === 0) delta -= 18;
        else delta += ((linha * 7 + Math.floor((i + off) / 12)) % 3 - 1) * 5;
      } else if (padrao === 'basalto') {
        const linha = Math.floor(j / 8);
        const off = (linha % 2) * 5;
        if (j % 8 === 0 || (i + off) % 10 === 0) {
          delta -= 20;
          // Brilho sutil alaranjado nas fendas raras de rocha vulcânica
          if (rnd() > 0.86) {
            dr += 36;
            dg += 10;
            db -= 8;
          }
        }
      } else if (padrao === 'gelo') {
        const diag = (i + j) % 10;
        if (diag === 0 || diag === 1) {
          dr += 18;
          dg += 22;
          db += 26;
        }
        if ((i - j + 64) % 16 === 0) delta -= 14;
      } else if (padrao === 'telha') {
        const linha = Math.floor(j / 5);
        const off = (linha % 2) * 4;
        if (j % 5 === 0) delta -= 24;
        if ((i + off) % 8 === 0) delta -= 14;
        else if (j % 5 === 2) delta += 8;
      } else if (padrao === 'palha') {
        if ((i + (j % 3)) % 3 === 0) delta -= 16;
        if (j % 9 === 0) delta -= 12;
        if (rnd() > 0.65) {
          dr += 10;
          dg += 8;
        }
      } else if (padrao === 'ardosia') {
        const linha = Math.floor(j / 6);
        const off = (linha % 2) * 4;
        if (j % 6 === 0 || (i + off) % 8 === 0) delta -= 20;
        else if (j % 6 === 1) delta += 9;
      } else if (padrao === 'neve') {
        // Camada espessa de neve sobre telhado escuro nas bordas
        const baseNeve = j >= 24 && (i * 3 + j) % 5 < 2;
        if (baseNeve) {
          dr -= 45;
          dg -= 38;
          db -= 24;
        } else if (j % 6 === 0) {
          delta -= 10;
        }
      } else if (padrao === 'adobe') {
        if (j % 12 === 0) delta -= 10;
        delta += Math.sin((i + j * 0.5) * 0.45) * 4;
      } else {
        // reboco suave com manchas leves
        if (j % 16 === 0) delta -= 8;
      }

      data[k] = clampByte(corBase[0] + delta + dr);
      data[k + 1] = clampByte(corBase[1] + delta + dg);
      data[k + 2] = clampByte(corBase[2] + delta + db);
      data[k + 3] = 255;
    }
  }
}
