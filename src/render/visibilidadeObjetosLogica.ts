/**
 * Regras puras (zero dependências de GPU/DOM) para distâncias independentes de
 * renderização, troca com histerese entre malha detalhada e proxy distante
 * simplificado, e cortes de distância de sombras e animação de vento.
 */

import type { TipoProp } from '../tipos';

export type CategoriaObjetoVisivel =
  | 'arvore'
  | 'rocha_grande'
  | 'arbusto'
  | 'grama'
  | 'recurso_pequeno';

export type ModoPropChunk = 'detalhe' | 'distante' | 'oculto';

export interface DistanciasVisibilidadeObjetos {
  /** Distância máxima (chunks) onde árvores aparecem (proxy distante). */
  arvore: number;
  /** Distância (chunks) onde árvores usam malha completa + vento. */
  arvoreDetalhe: number;
  /** Distância máxima (chunks) onde árvores projetam sombra. */
  arvoreSombra: number;
  /** Distância máxima (chunks) onde rochas grandes/estruturas aparecem (proxy distante). */
  rocha: number;
  /** Distância (chunks) onde rochas grandes usam malha completa + shader triplanar. */
  rochaDetalhe: number;
  /** Distância máxima (chunks) onde rochas grandes projetam sombra. */
  rochaSombra: number;
  /** Distância máxima (chunks) onde arbustos aparecem (proxy opaco sem alphaTest). */
  arbusto: number;
  /** Distância (chunks) onde arbustos usam malha completa com folhas/frutas. */
  arbustoDetalhe: number;
  /** Distância máxima (chunks) onde arbustos projetam sombra. */
  arbustoSombra: number;
  /** Distância máxima (chunks) onde tufos de grama aparecem (sem sombra). */
  grama: number;
  /** Distância máxima (chunks) onde recursos pequenos e extras de árvore aparecem (sem sombra). */
  recursoPequeno: number;
}

/** Início e fim (em blocos) da atenuação do vento nas copas de árvores (interpolado no GLSL). */
export const DIST_ANIM_VENTO_ARVORE_INICIO = 50;
export const DIST_ANIM_VENTO_ARVORE_FIM = 72;

/** Início e fim (em blocos) da atenuação do vento em grama e sprites rasteiros (interpolado no GLSL). */
export const DIST_ANIM_VENTO_GRAMA_INICIO = 36;
export const DIST_ANIM_VENTO_GRAMA_FIM = 55;

/** Banda de histerese em chunks para visibilidade (evita flicker e recriações na borda). */
export const HISTERESE_VIS_OBJETOS_CHUNKS = 0.85;
/** Banda de histerese em chunks para troca entre versão detalhada e proxy distante. */
export const HISTERESE_LOD_OBJETOS_CHUNKS = 0.85;

/** Acomodação vertical barata (sem transparência) para proxies distantes recém-surgidos. */
export const DURACAO_SETTLE_OBJETOS_MS = 240;
export const OFFSET_SETTLE_OBJETOS_BLOCOS = 1.1;
export const DIST_MIN_SETTLE_OBJETOS_CHUNKS = 6.5;

const clamp = (v: number, min: number, max: number): number =>
  v < min ? min : v > max ? max : v;

/** Classifica todos os 48 tipos de prop em uma das categorias de visibilidade independentes. */
export function classificarCategoriaProp(tipo: TipoProp): CategoriaObjetoVisivel {
  switch (tipo) {
    case 'arvore_temperada':
    case 'arvore_carvalho':
    case 'pinheiro':
    case 'pinheiro_neve':
    case 'betula':
    case 'arvore_tropical':
    case 'palmeira':
    case 'bambu':
    case 'acacia':
    case 'baoba':
    case 'cipreste':
    case 'arvore_morta':
    case 'arvore_nobre':
    case 'arvore_outonal':
    case 'arvore_salgueiro':
    case 'arvore_sombria':
    case 'arvore_sombria_cipo':
    case 'arvore_seca':
      return 'arvore';

    case 'pedra_grande':
    case 'rocha_grande':
    case 'mesa_rocha':
    case 'veio_minerio':
    case 'veio_carvao':
    case 'veio_cobre':
    case 'veio_ferro':
    case 'veio_prata':
    case 'veio_ouro':
    case 'cristal':
    case 'cristal_sombrio':
    case 'ruina':
    case 'cacto':
      return 'rocha_grande';

    case 'arbusto':
    case 'arbusto_frutas':
    case 'arbusto_espinhos':
    case 'arbusto_amora_azul':
    case 'arbusto_banana':
    case 'arbusto_amora_branca':
    case 'arbusto_amora_dourada':
    case 'arbusto_espinhos_negra':
    case 'arbusto_espinhos_cacto':
      return 'arbusto';

    case 'pedra':
    case 'tronco':
    case 'cogumelo':
    case 'junco':
    case 'erva_medicinal':
    case 'conchas':
    case 'vitoria_regia':
    case 'banco_argila':
      return 'recurso_pequeno';
  }
}

export function ehTipoArvoreConifera(tipo: TipoProp): boolean {
  return tipo === 'pinheiro' || tipo === 'pinheiro_neve' || tipo === 'cipreste';
}

export function ehArvoreSemCopa(tipo: TipoProp): boolean {
  return tipo === 'arvore_morta' || tipo === 'arvore_seca';
}

/** Apenas árvores e rochas grandes recebem proxies distantes em chunks LOD 2 e LOD 4. */
export function ehPropElegivelDistante(tipo: TipoProp): boolean {
  const cat = classificarCategoriaProp(tipo);
  return cat === 'arvore' || cat === 'rocha_grande';
}

export interface ModificadoresVisibilidadeObjetos {
  escalaGrandes?: number;
  escalaPequenos?: number;
  escalaGrama?: number;
  sombrasAtivas?: boolean;
}

/**
 * Calcula distâncias independentes (em chunks) para cada categoria visual.
 * Valores de referência em `raioEfetivo = 15` (caminhando):
 * - Árvores: 14.1 chunks (226m), detalhe 6.5 (104m), sombra 4.2 (67m)
 * - Pedras grandes: 12.6 chunks (202m), detalhe 6.0 (96m), sombra 4.0 (64m)
 * - Arbustos: 8.1 chunks (130m), detalhe 4.8 (77m), sombra 3.0 (48m)
 * - Recursos pequenos: 6.3 chunks (101m), sem sombra
 * - Grama: 5.7 chunks (91m), sem sombra
 */
export function calcularDistanciasVisibilidadeObjetos(
  raioEfetivo: number,
  modoVooAtivo: boolean,
  modificadores?: ModificadoresVisibilidadeObjetos,
): DistanciasVisibilidadeObjetos {
  const r = Math.max(4, Number.isFinite(raioEfetivo) ? raioEfetivo : 10);
  const escGrandes = clamp(modificadores?.escalaGrandes ?? 1, 0.45, 1.25);
  const escPequenos = clamp(modificadores?.escalaPequenos ?? 1, 0, 1.15);
  const escGrama = clamp(modificadores?.escalaGrama ?? 1, 0, 1.15);
  const sombrasAtivas = modificadores?.sombrasAtivas ?? true;

  if (modoVooAtivo) {
    const arvore = clamp(r * 0.72 * escGrandes, 6.0, 20.0);
    const arvoreDetalhe = Math.min(arvore, clamp(arvore * 0.42, 3.0, 6.5));
    const arvoreSombra = sombrasAtivas ? Math.min(arvoreDetalhe, 3.5) : 0;
    const rocha = clamp(r * 0.56 * escGrandes, 5.0, 16.0);
    const rochaDetalhe = Math.min(rocha, clamp(rocha * 0.45, 2.5, 6.0));
    const rochaSombra = sombrasAtivas ? Math.min(rochaDetalhe, 3.2) : 0;
    return {
      arvore,
      arvoreDetalhe,
      arvoreSombra,
      rocha,
      rochaDetalhe,
      rochaSombra,
      arbusto: 0,
      arbustoDetalhe: 0,
      arbustoSombra: 0,
      grama: 0,
      recursoPequeno: 0,
    };
  }

  const arvore = clamp(r * 0.94 * escGrandes, 4.5, 20.5);
  const arvoreDetalhe = Math.min(arvore, clamp(r * 0.433 * Math.min(1.05, escGrandes), 3.0, 6.8));
  const arvoreSombra = sombrasAtivas ? Math.min(arvoreDetalhe, clamp(r * 0.28, 2.2, 4.5)) : 0;

  const rocha = clamp(r * 0.84 * escGrandes, 4.0, 18.0);
  const rochaDetalhe = Math.min(rocha, clamp(r * 0.4 * Math.min(1.05, escGrandes), 2.8, 6.2));
  const rochaSombra = sombrasAtivas ? Math.min(rochaDetalhe, clamp(r * 0.267, 2.0, 4.2)) : 0;

  const arbusto = escPequenos <= 0.02 ? 0 : clamp(r * 0.54 * escPequenos, 2.0, 8.5);
  const arbustoDetalhe = arbusto <= 0 ? 0 : Math.min(arbusto, clamp(r * 0.32 * escPequenos, 1.5, 5.0));
  const arbustoSombra = sombrasAtivas && arbustoDetalhe > 0
    ? Math.min(arbustoDetalhe, clamp(r * 0.2, 1.5, 3.2))
    : 0;

  const recursoPequeno = escPequenos <= 0.02 ? 0 : clamp(r * 0.42 * escPequenos, 1.4, 6.5);
  const grama = escGrama <= 0.02
    ? 0
    : Math.min(recursoPequeno > 0 ? recursoPequeno : 6.0, clamp(r * 0.38 * escGrama, 1.2, 6.0));

  return {
    arvore,
    arvoreDetalhe,
    arvoreSombra,
    rocha,
    rochaDetalhe,
    rochaSombra,
    arbusto,
    arbustoDetalhe,
    arbustoSombra,
    grama: Math.max(0, grama),
    recursoPequeno,
  };
}

/**
 * Avalia se uma categoria de props de um chunk deve renderizar a malha detalhada,
 * o proxy distante simplificado ou permanecer oculta, com histerese para evitar cintilação.
 */
export function avaliarModoPropChunk(
  distChunks: number,
  modoAtual: ModoPropChunk,
  distDetalhe: number,
  distTotal: number,
  histereseVis = HISTERESE_VIS_OBJETOS_CHUNKS,
  histereseLod = HISTERESE_LOD_OBJETOS_CHUNKS,
): ModoPropChunk {
  if (distTotal <= 0) return 'oculto';

  const limiteOcultar = modoAtual === 'oculto' ? distTotal : distTotal + histereseVis;
  if (distChunks > limiteOcultar) return 'oculto';

  if (distDetalhe <= 0) return 'distante';
  if (distDetalhe >= distTotal) return 'detalhe';

  const limiteSairDetalhe = modoAtual === 'detalhe' ? distDetalhe + histereseLod : distDetalhe;
  return distChunks <= limiteSairDetalhe ? 'detalhe' : 'distante';
}

/** Avalia se uma categoria de objeto pode projetar sombra à distância informada (com histerese). */
export function avaliarSombraObjetoComHisterese(
  sombraAtual: boolean,
  distChunks: number,
  distSombra: number,
  histerese = 0.5,
): boolean {
  if (distSombra <= 0) return false;
  return distChunks <= (sombraAtual ? distSombra + histerese : distSombra);
}

/**
 * Calcula o deslocamento vertical (blocos, negativo -> 0) para acomodação barata de proxies distantes,
 * sem transparência nem recriação de matrizes de instância.
 */
export function calcularOffsetSettleObjeto(
  decorridoMs: number,
  duracaoMs = DURACAO_SETTLE_OBJETOS_MS,
  offsetInicial = OFFSET_SETTLE_OBJETOS_BLOCOS,
): number {
  if (duracaoMs <= 0 || decorridoMs >= duracaoMs) return 0;
  if (decorridoMs <= 0) return -offsetInicial;
  const t = decorridoMs / duracaoMs;
  const inv = 1 - t;
  return -offsetInicial * inv * inv * inv;
}
