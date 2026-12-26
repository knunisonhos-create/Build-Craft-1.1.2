/**
 * Variações cromáticas fiéis derivadas diretamente dos sprites 32×32 artesanais
 * (`SPRITES_REF_32` e `SPRITES_SHEETS_32`). Preserva integralmente silhueta,
 * contorno, sombreamento e partes neutras (cabos de madeira, vidro, rolha,
 * tigela e folhas verdes), recolorindo apenas a região-alvo do material/líquido.
 */

import { SPRITES_REF_32 } from './pixelArtRef32';
import { SPRITES_SHEETS_32 } from './pixelArtSheets32';
import { SPRITES_SHEETS2_32 } from './pixelArtSheets2_32';
import type { SpritePixelArtDef } from './pixelArtSprites';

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

function rgbParaHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }
  return [h, s, l];
}

function hslParaRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = l - c / 2;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hn < 60) [rp, gp, bp] = [c, x, 0];
  else if (hn < 120) [rp, gp, bp] = [x, c, 0];
  else if (hn < 180) [rp, gp, bp] = [0, c, x];
  else if (hn < 240) [rp, gp, bp] = [0, x, c];
  else if (hn < 300) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];
  return [(rp + m) * 255, (gp + m) * 255, (bp + m) * 255];
}

type FiltroCor = (h: number, s: number, l: number) => boolean;

/** Recolore seletivamente os pixels que passam no filtro (com posição x,y) para novo matiz/saturação/luminosidade. */
function recolorir(
  base: SpritePixelArtDef,
  filtro: FiltroCor,
  novoH: number,
  fatorS: number,
  fatorL = 1,
  deslocL = 0,
  sFixo?: number,
): SpritePixelArtDef {
  const paleta: Record<string, string> = {};
  for (const [k, hex] of Object.entries(base.paleta)) {
    const [r, g, b] = hexParaRgb(hex);
    const [h, s, l] = rgbParaHsl(r, g, b);
    if (filtro(h, s, l)) {
      const ns = Math.max(0, Math.min(1, sFixo !== undefined ? sFixo : s * fatorS));
      const nl = Math.max(0.05, Math.min(0.96, l * fatorL + deslocL));
      const [nr, ng, nb] = hslParaRgb(novoH, ns, nl);
      paleta[k] = rgbParaHex(nr, ng, nb);
    } else {
      paleta[k] = hex;
    }
  }
  return { grid: base.grid, paleta };
}

/** Recolore apenas a região da cabeça do machado (sem mexer no cabo de madeira). */
function recolorirMachadoFerro(base: SpritePixelArtDef): SpritePixelArtDef {
  const paleta: Record<string, string> = { ...base.paleta };
  const mapBlade = new Map<string, string>();
  const usedKeys = new Set(Object.keys(paleta));
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&*+-/:;<=>?@^_~';
  const nextKey = (): string => {
    for (const ch of chars) {
      if (!usedKeys.has(ch)) {
        usedKeys.add(ch);
        return ch;
      }
    }
    return 'z';
  };
  const grid = base.grid.map((row, y) => {
    let out = '';
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      // Cabeça do machado ocupa o quadrante superior direito em machado_cobre
      if (ch !== '.' && x >= 17 && y <= 17) {
        const hex = base.paleta[ch];
        const [r, g, b] = hexParaRgb(hex);
        const [, , l] = rgbParaHsl(r, g, b);
        if (l > 0.16) {
          let nk = mapBlade.get(ch);
          if (!nk) {
            nk = nextKey();
            const [nr, ng, nb] = hslParaRgb(212, 0.16, Math.max(0.18, Math.min(0.95, l * 0.98 + 0.02)));
            paleta[nk] = rgbParaHex(nr, ng, nb);
            mapBlade.set(ch, nk);
          }
          out += nk;
          continue;
        }
      }
      out += ch;
    }
    return out;
  });
  return { grid, paleta };
}

/** Recolore todos os pixels (mantendo contorno escuro quase preto intacto). */
function tintGlobal(
  base: SpritePixelArtDef,
  novoH: number,
  fatorS: number,
  fatorL = 1,
  deslocL = 0,
  sFixo?: number,
): SpritePixelArtDef {
  return recolorir(base, (_h, _s, l) => l > 0.14, novoH, fatorS, fatorL, deslocL, sFixo);
}

/** Somente pixels de líquido vermelho (poções). Preserva vidro, rolha e contorno. */
const ehLiquidoVermelho: FiltroCor = (h, s, l) => (h < 22 || h > 338) && s > 0.35 && l > 0.15;

/** Somente pixels de amora roxa (preserva folhas verdes e contorno). */
const ehAmoraRoxa: FiltroCor = (h, s, l) => h >= 215 && h <= 330 && s > 0.12 && l > 0.08;

/** Somente pixels de caldo roxo (preserva tigela de madeira marrom e vapor). */
const ehCaldoRoxo: FiltroCor = (h, s, l) => h >= 245 && h <= 340 && s > 0.15 && l > 0.15;

/** Somente pixels de chama laranja/amarela (preserva cabo da tocha / tijolos do forno). */
const ehChama: FiltroCor = (h, s, l) => h >= 12 && h <= 62 && s > 0.65 && l > 0.45;

/** Somente pixels de brilho azul da lanterna (preserva moldura metálica). */
const ehLuzAzul: FiltroCor = (h, s, l) => h >= 175 && h <= 245 && s > 0.35 && l > 0.22;

/** Somente pixels de folha verde (preserva caule se escuro). */
const ehFolhaVerde: FiltroCor = (h, s, l) => h >= 65 && h <= 165 && s > 0.2 && l > 0.16;

const baseRef = (id: string): SpritePixelArtDef => {
  const s = SPRITES_REF_32[id] ?? SPRITES_SHEETS_32[id] ?? SPRITES_SHEETS2_32[id];
  if (!s) throw new Error(`Sprite base ausente: ${id}`);
  return s;
};

/** Somente pixels brilhantes da runa laranja/amarela (preserva a pedra escura da tabuleta). */
const ehRunaFogo: FiltroCor = (h, s, l) => h >= 4 && h <= 62 && s > 0.42 && l > 0.24;

/** Somente recheio roxo-azulado da torta de amoras (preserva crosta dourada trançada). */
const ehRecheioAmora: FiltroCor = (h, s, l) => h >= 210 && h <= 330 && s > 0.16 && l > 0.08;

export function construirVariantes32(): Partial<Record<string, SpritePixelArtDef>> {
  const machadoCobre = baseRef('machado_cobre');
  const escudoFerro = baseRef('escudo_ferro');
  const adaga = baseRef('adaga');
  const lancaMadeira = baseRef('lanca_madeira');
  const arcoSimples = baseRef('arco_simples');
  const cajadoAprendiz = baseRef('cajado_aprendiz');
  const flecha = baseRef('flecha');
  const elmoFerro = baseRef('elmo_ferro');
  const armaduraFerro = baseRef('armadura_ferro');
  const botasFerro = baseRef('botas_ferro');
  const botasCouro = baseRef('botas_couro');
  const mochilaSimples = baseRef('mochila_simples');
  const bolsaCouro = baseRef('bolsa_couro');
  const tocha = baseRef('tocha_improvisada');
  const lanternaAzul = baseRef('lanterna_azul');
  const amoraRoxa = baseRef('amora_roxa');
  const pocaoVida = baseRef('pocao_vida');
  const sopaRoxa = baseRef('sopa_cogumelo_roxa');
  const madeira = baseRef('madeira');
  const pao = baseRef('pao');
  const tijoloArgila = baseRef('tijolo_argila');
  const couro = baseRef('couro');
  const carneCrua = baseRef('carne_crua');
  const carneAssada = baseRef('carne_assada');
  const erva = baseRef('erva_medicinal');
  const osso = baseRef('osso');
  const forno = baseRef('forno_tijolos');
  const bau = baseRef('bau_madeira');
  const sacoDormir = baseRef('saco_dormir');
  const mesa = baseRef('mesa_artesanato');

  return {
    // Ferramentas / Armas
    machado_ferro: recolorirMachadoFerro(machadoCobre),
    escudo_cobre: tintGlobal(escudoFerro, 22, 1, 0.96, 0, 0.62),
    escudo_escamas: tintGlobal(escudoFerro, 152, 1, 0.92, 0, 0.48),
    adaga_dentes: tintGlobal(adaga, 40, 0.45, 1.18, 0.08),
    lanca_presas: recolorir(lancaMadeira, (_h, s, l) => s < 0.28 && l > 0.35, 42, 0.35, 1.25, 0.1),
    arco_harpia: tintGlobal(arcoSimples, 44, 0.65, 1.25, 0.08),
    cajado_cristal: recolorir(cajadoAprendiz, ehLuzAzul, 178, 1.15, 1.12, 0.04),
    flecha_perfurante: tintGlobal(flecha, 8, 1.35, 0.98),
    flecha_envenenada: tintGlobal(flecha, 108, 1.55, 1.02),

    // Armaduras, mochilas, bolsas e luzes
    elmo_prata: tintGlobal(elmoFerro, 214, 0.45, 1.18, 0.08),
    armadura_prata: tintGlobal(armaduraFerro, 214, 0.45, 1.18, 0.08),
    botas_prata: tintGlobal(botasFerro, 214, 0.45, 1.18, 0.08),
    armadura_quitina: tintGlobal(armaduraFerro, 268, 2.1, 0.85, -0.02, 0.44),
    botas_vento: tintGlobal(botasCouro, 182, 1.2, 1.12, 0.05),
    mochila_aventureiro: tintGlobal(mochilaSimples, 18, 1.15, 0.88),
    mochila_expedicao: tintGlobal(mochilaSimples, 98, 0.95, 0.94),
    mochila_troll: tintGlobal(mochilaSimples, 132, 0.95, 0.92),
    bolsa_mercador_15: tintGlobal(bolsaCouro, 355, 1.45, 0.98),
    tocha_banha: recolorir(tocha, ehChama, 50, 1.05, 1.12, 0.08),
    lanterna_sombria: recolorir(lanternaAzul, ehLuzAzul, 278, 1.15, 0.96),

    // Amoras (folhas verdes preservadas!)
    amora_branca: recolorir(amoraRoxa, ehAmoraRoxa, 215, 0.16, 1.8, 0.34),
    amora_negra: recolorir(amoraRoxa, ehAmoraRoxa, 245, 0.18, 0.52, -0.04),
    amora_azul: recolorir(amoraRoxa, ehAmoraRoxa, 218, 1.25, 1.15, 0.04),
    amora_dourada: recolorir(amoraRoxa, ehAmoraRoxa, 45, 1.45, 1.55, 0.18),

    // Poções e elixires (vidro e rolha preservados!)
    pocao_regeneracao: recolorir(pocaoVida, ehLiquidoVermelho, 330, 1.0, 1.08),
    antidoto: recolorir(pocaoVida, ehLiquidoVermelho, 108, 1.05, 1.02),
    antidoto_amora_branca: recolorir(pocaoVida, ehLiquidoVermelho, 196, 0.35, 1.38, 0.12),
    pocao_visao_noturna: recolorir(pocaoVida, ehLiquidoVermelho, 226, 1.08, 0.94),
    pocao_invisibilidade: recolorir(pocaoVida, ehLiquidoVermelho, 200, 0.2, 1.42, 0.15),
    pocao_forca: recolorir(pocaoVida, ehLiquidoVermelho, 24, 1.1, 1.08),
    pocao_pele_pedra: recolorir(pocaoVida, ehLiquidoVermelho, 215, 0.14, 0.92),
    pocao_purificadora: recolorir(pocaoVida, ehLiquidoVermelho, 174, 1.05, 1.12),
    nectar_pescador: recolorir(pocaoVida, ehLiquidoVermelho, 202, 1.0, 1.06),
    elixir_fragmento: recolorir(pocaoVida, ehLiquidoVermelho, 272, 1.0, 0.85),
    vitamina_construtor: recolorir(pocaoVida, ehLiquidoVermelho, 36, 1.08, 1.08),
    perfume_deserto: recolorir(pocaoVida, ehLiquidoVermelho, 312, 0.92, 1.14),
    sangue_troll: recolorir(pocaoVida, ehLiquidoVermelho, 134, 0.85, 0.78),

    // Sopas, chás e tigelas (tigela de madeira preservada!)
    cha_amora_azul: recolorir(sopaRoxa, ehCaldoRoxo, 216, 1.18, 1.08),
    cha_lua: recolorir(sopaRoxa, ehCaldoRoxo, 218, 0.35, 1.35, 0.12),
    sopa_lumina: recolorir(sopaRoxa, ehCaldoRoxo, 178, 1.25, 1.2, 0.06),
    ensopado_viajante: recolorir(sopaRoxa, ehCaldoRoxo, 22, 1.15, 0.96),
    caldo_ossos: recolorir(sopaRoxa, ehCaldoRoxo, 42, 0.55, 1.28, 0.1),
    pure_abobora: recolorir(sopaRoxa, ehCaldoRoxo, 28, 1.35, 1.16),
    feijoada_javali: recolorir(sopaRoxa, ehCaldoRoxo, 16, 0.95, 0.72),
    arroz_coco: recolorir(sopaRoxa, ehCaldoRoxo, 40, 0.12, 1.48, 0.16),
    salada_minerador: recolorir(sopaRoxa, ehCaldoRoxo, 108, 1.2, 1.08),

    // Geleias, vinhos e bebidas (frasco de vidro limpo com rolha, sem favo de mel!)
    geleia_amora: recolorir(pocaoVida, ehLiquidoVermelho, 282, 0.92, 0.78),
    geleia_dourada: recolorir(pocaoVida, ehLiquidoVermelho, 46, 1.12, 1.12),
    compota_maca: recolorir(pocaoVida, ehLiquidoVermelho, 6, 0.95, 0.9),
    hidromel: recolorir(pocaoVida, ehLiquidoVermelho, 38, 1.08, 1.06),
    vinho_amora: recolorir(pocaoVida, ehLiquidoVermelho, 326, 0.88, 0.72),
    vinho_amora_azul: recolorir(pocaoVida, ehLiquidoVermelho, 232, 0.95, 0.78),
    vinho_dourado: recolorir(pocaoVida, ehLiquidoVermelho, 50, 0.88, 1.16),
    vinho_sombrio: recolorir(pocaoVida, ehLiquidoVermelho, 274, 0.78, 0.58),
    vinho_lua: recolorir(pocaoVida, ehLiquidoVermelho, 212, 0.55, 1.24, 0.08),
    sidra_maca: recolorir(pocaoVida, ehLiquidoVermelho, 22, 1.05, 0.98),
    suco_coco_banana: recolorir(pocaoVida, ehLiquidoVermelho, 54, 0.82, 1.22, 0.08),
    refresco_cacto_hortela: recolorir(pocaoVida, ehLiquidoVermelho, 146, 0.88, 1.04),

    // Materiais, carnes, plantas & estações
    madeira_nobre: tintGlobal(madeira, 14, 1.25, 0.82),
    pao_nozes: tintGlobal(pao, 24, 0.92, 0.84),
    tijolo_barro: tintGlobal(tijoloArgila, 28, 0.72, 0.82),
    bloco_pedra: tintGlobal(tijoloArgila, 215, 0.12, 1.05),
    pele_lobo: tintGlobal(couro, 212, 0.15, 1.02),
    pele_troll: tintGlobal(couro, 128, 0.78, 0.9),
    pelagem_branca: tintGlobal(couro, 210, 0.12, 1.65, 0.25),
    pelo_lunar: tintGlobal(couro, 218, 0.52, 1.48, 0.18),
    carne_ave_crua: tintGlobal(carneCrua, 14, 0.55, 1.32, 0.12),
    carne_ave_assada: tintGlobal(carneAssada, 32, 1.18, 1.24, 0.06),
    hortela: recolorir(erva, ehFolhaVerde, 152, 1.12, 1.06),
    osso_amaldicoado: tintGlobal(osso, 272, 1.85, 0.85),
    forno_tijolos_profissional: tintGlobal(forno, 216, 0.28, 0.88),
    forja_cobre: tintGlobal(forno, 24, 1.18, 1.02),
    forja_ferro: tintGlobal(forno, 215, 0.24, 0.78),
    caixa_fria: tintGlobal(bau, 198, 0.85, 1.18),
    cama_peles: tintGlobal(sacoDormir, 28, 1.05, 0.96),
    mesa_encantamento: tintGlobal(mesa, 274, 1.25, 0.92),
    bancada_alquimia: tintGlobal(mesa, 142, 0.95, 0.96),
    bancada_magia: tintGlobal(mesa, 206, 1.25, 0.98),
    bancada_culinaria: tintGlobal(mesa, 36, 1.08, 1.08),
    mesa_cartografia: tintGlobal(mesa, 42, 0.92, 1.05),

    // Encantamentos (tabuleta de pedra preservada, apenas a runa brilhante muda de cor!)
    encantamento_vital: recolorir(baseRef('encantamento_igneo'), ehRunaFogo, 344, 1.0, 1.02, 0, 0.9),
    encantamento_sereno: recolorir(baseRef('encantamento_igneo'), ehRunaFogo, 206, 1.0, 1.06, 0, 0.88),
    encantamento_gelido: recolorir(baseRef('encantamento_igneo'), ehRunaFogo, 186, 1.0, 1.12, 0.04, 0.92),
    encantamento_venenoso: recolorir(baseRef('encantamento_igneo'), ehRunaFogo, 108, 1.0, 1.05, 0, 0.9),
    encantamento_veloz: recolorir(baseRef('encantamento_igneo'), ehRunaFogo, 52, 1.0, 1.14, 0.05, 0.95),
    encantamento_luminoso: recolorir(baseRef('encantamento_igneo'), ehRunaFogo, 48, 1.0, 1.24, 0.14, 0.8),
    encantamento_guardiao: recolorir(baseRef('encantamento_igneo'), ehRunaFogo, 224, 1.0, 1.12, 0.04, 0.52),
    encantamento_sombrio: recolorir(baseRef('encantamento_igneo'), ehRunaFogo, 276, 1.0, 1.04, 0.02, 0.88),

    // Torta, presas, cristal, géis e capa lunar
    torta_veu_sombrio: recolorir(baseRef('torta_tres_amoras'), ehRecheioAmora, 278, 1.0, 0.72, -0.02, 0.55),
    presa_javali: tintGlobal(baseRef('presa_lobo'), 38, 0.85, 0.94),
    dente_crocodilo: tintGlobal(baseRef('presa_lobo'), 200, 0.12, 1.08, 0.04),
    nucleo_azul: tintGlobal(baseRef('coracao_gelo'), 222, 1.0, 0.94, 0, 0.85),
    gel_azul: tintGlobal(baseRef('nucleo_viscoso'), 204, 1.0, 1.02, 0, 0.82),
    cola_slime: tintGlobal(baseRef('nucleo_viscoso'), 172, 1.0, 1.04, 0, 0.78),
    glandula: tintGlobal(baseRef('nucleo_viscoso'), 298, 1.0, 0.94, 0, 0.72),
    capa_lunar: recolorir(baseRef('manto_neve'), (_h, _s, l) => l > 0.14 && l < 0.72, 232, 1.0, 0.88, -0.04, 0.52),
  };
}
