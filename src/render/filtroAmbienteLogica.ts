/**
 * Calcula o filtro leve de escurecimento de tela conforme vegetação (florestas/bosques)
 * e intensidade de chuva sob o jogador. Zero custo WebGL e compatível com qualquer qualidade.
 */

export interface EntradaFiltroAmbiente {
  biomaId: string;
  tileId?: string | null;
  intensidadeChuva: number;
}

export interface EstadoFiltroAmbiente {
  /** Opacidade do véu de escurecimento (0..0.24). */
  opacidade: number;
  /** Cor base em formato "r, g, b" para uso em rgba(). */
  corRgb: string;
}

export const FILTRO_AMBIENTE_NEUTRO: EstadoFiltroAmbiente = {
  opacidade: 0,
  corRgb: '8, 14, 14',
};

const BIOMAS_FLORESTAIS = new Set([
  'floresta_temperada',
  'floresta_tropical',
  'floresta_outonal',
  'floresta_bambu',
  'floresta_nevada',
  'floresta_sombria',
  'taiga',
  'pantano',
  'manguezal',
]);

const TILES_FLORESTA_DENSA = new Set([
  'floresta_densa',
  'selva_fechada',
  'dossel_alto',
  'floresta_alagada_densa',
  'floresta_densa_de_abetos',
  'bambuzal',
  'floresta_sombria_fechada',
  'floresta_sombria_cipos',
]);

const TILES_FLORESTA = new Set([
  'floresta',
  'floresta_de_carvalhos',
  'floresta_tropical',
  'floresta_jovem',
  'floresta_de_cipreste',
  'floresta_de_pinheiros',
  'floresta_de_betulas',
  'palmeiral',
]);

const TILES_BOSQUE = new Set([
  'bosque',
  'bosque_ralo',
  'bosque_tropical',
  'bosque_alagado',
  'bosque_de_pinheiros',
  'bosque_de_pinheiros_ralo',
  'bosque_ralo_de_acacias',
  'bosque_sombrio',
  'coqueiral',
  'mangue_ralo',
]);

export const OPACIDADE_MAX_FILTRO_AMBIENTE = 0.26;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function calcularFiltroAmbiente(entrada: EntradaFiltroAmbiente): EstadoFiltroAmbiente {
  const tile = entrada.tileId ?? '';
  let sombraVegetacao = 0;

  if (tile && TILES_FLORESTA_DENSA.has(tile)) {
    sombraVegetacao = entrada.biomaId === 'floresta_sombria' ? 0.17 : 0.14;
  } else if (tile && TILES_FLORESTA.has(tile)) {
    sombraVegetacao = 0.11;
  } else if (tile && TILES_BOSQUE.has(tile)) {
    sombraVegetacao = entrada.biomaId === 'floresta_sombria' ? 0.12 : 0.08;
  } else if (BIOMAS_FLORESTAIS.has(entrada.biomaId)) {
    // Clareiras ou trilhas dentro de um bioma de floresta ainda recebem uma sombra leve
    sombraVegetacao = entrada.biomaId === 'floresta_sombria' ? 0.10 : 0.07;
  }

  const chuva = clamp01(entrada.intensidadeChuva);
  const sombraChuva = chuva * 0.15;

  if (sombraVegetacao <= 0 && sombraChuva <= 0) {
    return FILTRO_AMBIENTE_NEUTRO;
  }

  // Combinação suave com teto baixo para manter a leitura confortável
  const combinada = 1 - (1 - sombraVegetacao) * (1 - sombraChuva);
  const opacidade = Math.min(OPACIDADE_MAX_FILTRO_AMBIENTE, Math.round(combinada * 1000) / 1000);

  // Mistura tom verde-escuro de copa (6, 14, 10) com azul-ardósia de chuva (8, 16, 26)
  const pesoChuva = sombraChuva / Math.max(1e-6, sombraVegetacao + sombraChuva);
  const r = Math.round(6 + (8 - 6) * pesoChuva);
  const g = Math.round(14 + (16 - 14) * pesoChuva);
  const b = Math.round(10 + (26 - 10) * pesoChuva);

  return {
    opacidade,
    corRgb: `${r}, ${g}, ${b}`,
  };
}
