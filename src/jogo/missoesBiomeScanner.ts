/**
 * Escaneamento determinístico de biomas ao redor de cada vila para o sistema de missões em 3 níveis.
 *
 * Regras (alinhadas a REGRAS_OTIMIZACAO.md):
 * - Executado uma única vez por vila e salvo no estado de missões (`scanBiomas`).
 * - Usa cache de chunks locais durante o cálculo (nunca varre o mundo por frame).
 * - Filtra criaturas e recursos diretamente pelo catálogo oficial de biomas.
 * - Esqueletos servem de reserva quando um bioma não possui candidato específico.
 */

import { LISTA_BIOMAS } from '../dados/biomas';
import { LISTA_TILES } from '../dados/tiles';
import {
  criarContextoGeracaoMundo,
  gerarDadosChunkPuro,
} from '../gen/mundo/alturaChunk';
import { AGUA_NENHUMA } from '../gen/rios';
import { hashSeed, mulberry32 } from '../gen/ruido';
import { CATALOGO_CRIATURAS, type TipoCriatura } from '../render/criaturas/catalogo';
import {
  ALTURA_LAJE,
  MUNDO_MAX_X,
  MUNDO_MAX_Z,
  MUNDO_MIN_X,
  MUNDO_MIN_Z,
  TAMANHO_CHUNK,
  type DadosChunkPuro,
  type ParametrosGeracao,
} from '../tipos';
import { alturaNaLaje } from './iaVilaLogica';
import type { TipoItemId } from './inventarioLogica';

export interface BiomaVizinhoScan {
  biomaId: string;
  nome: string;
  amostrasSecas: number;
  /** Ponto seco representativo dentro deste bioma encontrado durante o scan. */
  refMundoX: number;
  refMundoZ: number;
}

export interface ScanBiomasVila {
  biomaVila: string;
  nomeBiomaVila: string;
  biomasVizinhos: BiomaVizinhoScan[];
  /** Seed/versão para saber se precisa reescanear (ex.: mudança de versão). */
  versaoScan: number;
}

export const VERSAO_SCAN_BIOMAS_VILA = 1;
export const RAIO_SCAN_BIOMA_VILA = 60;
export const RAIO_SCAN_VIZINHOS_MIN = 100;
export const RAIO_SCAN_VIZINHOS_MAX = 350;
export const MIN_AMOSTRAS_SECAS_VIZINHO = 3;

const MAPA_NOME_BIOMA = new Map<string, string>(LISTA_BIOMAS.map((b) => [b.id, b.nome]));
const MAPA_IDX_BIOMA = new Map<string, number>(LISTA_BIOMAS.map((b, i) => [b.id, i]));

export function obterNomeBiomaExibicao(biomaId: string): string {
  return MAPA_NOME_BIOMA.get(biomaId) ?? biomaId.replace(/_/g, ' ');
}

export function obterIndiceBioma(biomaId: string): number {
  return MAPA_IDX_BIOMA.get(biomaId) ?? -1;
}

/** Criaturas comuns válidas para missões Nível 2 (Rastros na trilha / O ninho). */
export const CRIATURAS_COMUNS_MISSAO: readonly TipoCriatura[] = [
  'escorpiao',
  'formiga',
  'goblin_neve',
  'lobo',
  'slime',
  'slime_sombrio',
  'crocodilo',
  'bruxa',
  'goblin',
  'harpia',
  'esqueleto',
];

/** Criaturas grandes / chefes válidas para missões Nível 3. */
export const CRIATURAS_GRANDES_MISSAO: readonly TipoCriatura[] = [
  'verme_areia',
  'cacto',
  'monstro_neves',
  'lobisomem_bipe',
  'lobisomem_quad',
  'monstro_pantano',
  'troll',
];

/** Animais de caça para missões de carne. */
export const ANIMAIS_CACA_MISSAO: readonly TipoCriatura[] = [
  'javali',
  'coelho',
  'vaca',
  'galinha',
];

/** Verifica se o catálogo oficial lista o bioma para a criatura (esqueleto vale em todos). */
export function criaturaExisteNoBioma(tipo: TipoCriatura, biomaId: string): boolean {
  if (tipo === 'esqueleto') return true;
  const def = CATALOGO_CRIATURAS[tipo];
  if (!def) return false;
  return def.biomas.includes(biomaId);
}

/** Retorna as criaturas comuns disponíveis no bioma; garante `esqueleto` como reserva. */
export function filtrarCriaturasComunsParaBioma(biomaId: string): TipoCriatura[] {
  const lista = CRIATURAS_COMUNS_MISSAO.filter(
    (tipo) => tipo !== 'esqueleto' && criaturaExisteNoBioma(tipo, biomaId),
  );
  return lista.length > 0 ? lista : ['esqueleto'];
}

/** Retorna as criaturas grandes disponíveis no bioma (sem esqueleto — Nível 3 exige monstro grande). */
export function filtrarCriaturasGrandesParaBioma(biomaId: string): TipoCriatura[] {
  return CRIATURAS_GRANDES_MISSAO.filter((tipo) => criaturaExisteNoBioma(tipo, biomaId));
}

/** Retorna os animais de caça disponíveis no bioma (vila no deserto nunca pede javali). */
export function filtrarAnimaisCacaParaBioma(biomaId: string): TipoCriatura[] {
  return ANIMAIS_CACA_MISSAO.filter((tipo) => criaturaExisteNoBioma(tipo, biomaId));
}

/** Biomas adequados para cada item de coleta/venda na loja (evita cogumelo no deserto, etc.). */
const BIOMAS_ITEM_COLETA_SEGUROS: Readonly<Partial<Record<TipoItemId, ReadonlySet<string>>>> = {
  cogumelo: new Set([
    'floresta_temperada',
    'floresta_tropical',
    'floresta_outonal',
    'floresta_bambu',
    'floresta_nevada',
    'floresta_sombria',
    'pantano',
    'manguezal',
    'taiga',
  ]),
  amora_roxa: new Set([
    'floresta_temperada',
    'floresta_tropical',
    'floresta_outonal',
    'floresta_bambu',
    'planicie',
    'pradaria_florida',
    'oasis_tropical',
  ]),
  madeira: new Set([
    'floresta_temperada',
    'floresta_tropical',
    'floresta_outonal',
    'floresta_bambu',
    'floresta_nevada',
    'floresta_sombria',
    'taiga',
    'savana',
    'manguezal',
    'planicie',
    'pradaria_florida',
    'oasis_tropical',
    'chapada',
  ]),
  pedra: new Set(LISTA_BIOMAS.map((b) => b.id)),
  couro: new Set([
    'planicie',
    'pradaria_florida',
    'savana',
    'estepe',
    'floresta_temperada',
    'floresta_outonal',
    'floresta_bambu',
    'taiga',
    'tundra',
    'floresta_nevada',
    'chapada',
  ]),
};

export function itemColetaExisteNoBioma(itemId: TipoItemId, biomaId: string): boolean {
  const permitidos = BIOMAS_ITEM_COLETA_SEGUROS[itemId];
  if (!permitidos) return true;
  return permitidos.has(biomaId);
}

/** Verifica se um bioma é árido/escasso de madeira e fibra (usado para o tutorial oferecer apoio). */
export function biomaEscassoEmMadeira(biomaId: string): boolean {
  return (
    biomaId === 'deserto' ||
    biomaId === 'dunas_deserto' ||
    biomaId === 'deserto_salgado' ||
    biomaId === 'geleira' ||
    biomaId === 'pico_alpino' ||
    biomaId === 'terras_vulcanicas' ||
    biomaId === 'canion_vermelho'
  );
}

export function biomaEscassoEmArgila(biomaId: string): boolean {
  return (
    biomaId === 'dunas_deserto' ||
    biomaId === 'deserto_salgado' ||
    biomaId === 'geleira' ||
    biomaId === 'pico_alpino' ||
    biomaId === 'terras_vulcanicas'
  );
}

function ehTileAguaChunk(dados: DadosChunkPuro, lx: number, lz: number): boolean {
  const i = lz * TAMANHO_CHUNK + lx;
  if (dados.tipoAgua[i] !== AGUA_NENHUMA) return true;
  const def = LISTA_TILES[dados.tile[i]];
  return Boolean(!def || def.ehAgua || !def.andavel);
}

function criarLeitorChunks(parametros: ParametrosGeracao) {
  const seedNum = hashSeed(parametros.seed);
  const ctx = criarContextoGeracaoMundo(parametros.seed, seedNum, parametros);
  const cache = new Map<string, DadosChunkPuro>();
  const obterChunk = (cx: number, cz: number): DadosChunkPuro => {
    const chave = cx + ',' + cz;
    let c = cache.get(chave);
    if (!c) {
      c = gerarDadosChunkPuro(cx, cz, 0, parametros, ctx);
      cache.set(chave, c);
    }
    return c;
  };
  return (gx: number, gz: number) => {
    const cx = Math.floor(gx / TAMANHO_CHUNK);
    const cz = Math.floor(gz / TAMANHO_CHUNK);
    const c = obterChunk(cx, cz);
    const lx = gx - cx * TAMANHO_CHUNK;
    const lz = gz - cz * TAMANHO_CHUNK;
    const i = lz * TAMANHO_CHUNK + lx;
    return {
      agua: ehTileAguaChunk(c, lx, lz),
      laje: c.lajes[i],
      biomaIdx: c.bioma[i],
      biomaId: LISTA_BIOMAS[c.bioma[i]]?.id ?? 'planicie',
    };
  };
}

/**
 * Escaneia uma única vez:
 * 1. Bioma predominante num raio de 60 blocos ao redor da vila.
 * 2. Biomas vizinhos distintos em anéis de 100 a 350 blocos com área seca suficiente.
 */
export function escanearBiomasAoRedorVila(
  parametros: ParametrosGeracao | undefined,
  vilaMundoX: number,
  vilaMundoZ: number,
  biomaFallback = 'planicie',
): ScanBiomasVila {
  if (!parametros) {
    return {
      biomaVila: biomaFallback,
      nomeBiomaVila: obterNomeBiomaExibicao(biomaFallback),
      biomasVizinhos: [],
      versaoScan: VERSAO_SCAN_BIOMAS_VILA,
    };
  }

  const lerTile = criarLeitorChunks(parametros);

  // 1) Bioma da vila: raio 60 blocos
  const contagemVila = new Map<string, number>();
  const raiosVila = [0, 20, 40, RAIO_SCAN_BIOMA_VILA];
  for (const r of raiosVila) {
    const passos = r === 0 ? 1 : Math.max(8, Math.round(r * 0.4));
    for (let k = 0; k < passos; k++) {
      const ang = (k / passos) * Math.PI * 2;
      const gx = Math.round(
        Math.max(MUNDO_MIN_X + 16, Math.min(MUNDO_MAX_X - 16, vilaMundoX + Math.cos(ang) * r)),
      );
      const gz = Math.round(
        Math.max(MUNDO_MIN_Z + 16, Math.min(MUNDO_MAX_Z - 16, vilaMundoZ + Math.sin(ang) * r)),
      );
      const t = lerTile(gx, gz);
      if (t.agua) continue;
      contagemVila.set(t.biomaId, (contagemVila.get(t.biomaId) ?? 0) + 1);
    }
  }

  let biomaVila = biomaFallback;
  let maxContagem = -1;
  for (const [bId, qtd] of contagemVila.entries()) {
    if (qtd > maxContagem) {
      maxContagem = qtd;
      biomaVila = bId;
    }
  }

  // 2) Biomas vizinhos: anéis entre 100 e 350 blocos
  const vizinhosMap = new Map<
    string,
    { amostras: number; refX: number; refZ: number; distRef: number }
  >();
  const raiosViz = [120, 180, 240, 300, 345];
  for (const r of raiosViz) {
    const passos = Math.max(18, Math.min(36, Math.round((Math.PI * 2 * r) / 48)));
    for (let k = 0; k < passos; k++) {
      const ang = (k / passos) * Math.PI * 2 + r * 0.013;
      const gx = Math.round(
        Math.max(MUNDO_MIN_X + 32, Math.min(MUNDO_MAX_X - 32, vilaMundoX + Math.cos(ang) * r)),
      );
      const gz = Math.round(
        Math.max(MUNDO_MIN_Z + 32, Math.min(MUNDO_MAX_Z - 32, vilaMundoZ + Math.sin(ang) * r)),
      );
      const t = lerTile(gx, gz);
      if (t.agua || t.biomaId === biomaVila) continue;
      const cur = vizinhosMap.get(t.biomaId);
      if (!cur) {
        vizinhosMap.set(t.biomaId, {
          amostras: 1,
          refX: gx + 0.5,
          refZ: gz + 0.5,
          distRef: r,
        });
      } else {
        cur.amostras += 1;
        // Prefere ponto próximo de ~240 blocos para expedições Nível 3
        if (Math.abs(r - 240) < Math.abs(cur.distRef - 240)) {
          cur.refX = gx + 0.5;
          cur.refZ = gz + 0.5;
          cur.distRef = r;
        }
      }
    }
  }

  const biomasVizinhos: BiomaVizinhoScan[] = [];
  for (const [bId, info] of vizinhosMap.entries()) {
    if (info.amostras < MIN_AMOSTRAS_SECAS_VIZINHO) continue;
    biomasVizinhos.push({
      biomaId: bId,
      nome: obterNomeBiomaExibicao(bId),
      amostrasSecas: info.amostras,
      refMundoX: info.refX,
      refMundoZ: info.refZ,
    });
  }
  biomasVizinhos.sort((a, b) => b.amostrasSecas - a.amostrasSecas);

  return {
    biomaVila,
    nomeBiomaVila: obterNomeBiomaExibicao(biomaVila),
    biomasVizinhos,
    versaoScan: VERSAO_SCAN_BIOMAS_VILA,
  };
}

/**
 * Escolhe um ponto de terra seca que pertença EXATAMENTE ao bioma alvo (quando encontrado no raio),
 * garantindo que o marcador de missão caia dentro do bioma do monstro solicitado.
 */
export function escolherLocalNoBioma(
  parametros: ParametrosGeracao | undefined,
  origemMundoX: number,
  origemMundoZ: number,
  distMin: number,
  distMax: number,
  biomaAlvoId: string,
  seedSal: string,
  raioCheck = 4,
): { mundoX: number; mundoZ: number; alturaBase: number; biomaEncontrado: string; exato: boolean } | null {
  if (!parametros) {
    return null;
  }
  const rng = mulberry32(hashSeed(parametros.seed + '::' + seedSal));
  const angBase = rng() * Math.PI * 2;
  const lerTile = criarLeitorChunks(parametros);

  let melhor: {
    mundoX: number;
    mundoZ: number;
    alturaBase: number;
    biomaEncontrado: string;
    aguaCount: number;
  } | null = null;

  const tentativas = 56;
  for (let t = 0; t < tentativas; t++) {
    const anel = t % 4;
    const dist = distMin + (anel / 3) * (distMax - distMin) * 0.92 + rng() * Math.max(4, (distMax - distMin) * 0.08);
    const ang = angBase + (t / tentativas) * Math.PI * 2 + (rng() - 0.5) * 0.14;
    const gx = Math.round(
      Math.max(MUNDO_MIN_X + 48, Math.min(MUNDO_MAX_X - 48, origemMundoX + Math.cos(ang) * dist)),
    );
    const gz = Math.round(
      Math.max(MUNDO_MIN_Z + 48, Math.min(MUNDO_MAX_Z - 48, origemMundoZ + Math.sin(ang) * dist)),
    );
    const centro = lerTile(gx, gz);
    if (centro.agua || centro.biomaId !== biomaAlvoId) continue;

    let aguaCount = 0;
    for (let dz = -raioCheck; dz <= raioCheck; dz += 2) {
      for (let dx = -raioCheck; dx <= raioCheck; dx += 2) {
        if (dx * dx + dz * dz > raioCheck * raioCheck) continue;
        if (lerTile(gx + dx, gz + dz).agua) aguaCount++;
      }
    }

    if (!melhor || aguaCount < melhor.aguaCount) {
      melhor = {
        mundoX: gx + 0.5,
        mundoZ: gz + 0.5,
        alturaBase: alturaNaLaje(Math.max(0.5, centro.laje * ALTURA_LAJE)),
        biomaEncontrado: centro.biomaId,
        aguaCount,
      };
      if (aguaCount === 0) {
        return {
          mundoX: melhor.mundoX,
          mundoZ: melhor.mundoZ,
          alturaBase: melhor.alturaBase,
          biomaEncontrado: melhor.biomaEncontrado,
          exato: true,
        };
      }
    }
  }

  if (melhor) {
    return {
      mundoX: melhor.mundoX,
      mundoZ: melhor.mundoZ,
      alturaBase: melhor.alturaBase,
      biomaEncontrado: melhor.biomaEncontrado,
      exato: true,
    };
  }
  return null;
}

export function sanitizarScanBiomasVila(raw: unknown): ScanBiomasVila | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<ScanBiomasVila>;
  if (typeof r.biomaVila !== 'string' || !r.biomaVila) return null;
  const vizinhos: BiomaVizinhoScan[] = [];
  if (Array.isArray(r.biomasVizinhos)) {
    for (const v of r.biomasVizinhos) {
      if (!v || typeof v !== 'object') continue;
      const vo = v as Partial<BiomaVizinhoScan>;
      if (
        typeof vo.biomaId === 'string' &&
        typeof vo.refMundoX === 'number' &&
        typeof vo.refMundoZ === 'number' &&
        Number.isFinite(vo.refMundoX) &&
        Number.isFinite(vo.refMundoZ)
      ) {
        vizinhos.push({
          biomaId: vo.biomaId,
          nome: typeof vo.nome === 'string' ? vo.nome : obterNomeBiomaExibicao(vo.biomaId),
          amostrasSecas: typeof vo.amostrasSecas === 'number' ? Math.max(0, Math.floor(vo.amostrasSecas)) : 1,
          refMundoX: vo.refMundoX,
          refMundoZ: vo.refMundoZ,
        });
      }
    }
  }
  return {
    biomaVila: r.biomaVila,
    nomeBiomaVila: typeof r.nomeBiomaVila === 'string' ? r.nomeBiomaVila : obterNomeBiomaExibicao(r.biomaVila),
    biomasVizinhos: vizinhos,
    versaoScan: typeof r.versaoScan === 'number' ? r.versaoScan : VERSAO_SCAN_BIOMAS_VILA,
  };
}
