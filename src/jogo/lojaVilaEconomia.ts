/**
 * Lógica pura da economia dinâmica das lojas das vilas.
 *
 * Regras oficiais:
 * - Preço de compra de item fabricável = (soma do preço de venda de cada recurso da receita) + 100% (× 2).
 * - Preço de compra de recurso puro = preço de venda do recurso + 100% (× 2), mínimo 1 moeda.
 * - Nível 1 (inicial): recursos básicos (pedra, madeira, fibra_grama) + todos os itens de criação simples
 *   (RECEITAS_MANUAIS) + Bolsa da Loja (18 slots) + vegetais frescos da fazenda da vila.
 * - Nível 4: adiciona carnes, couro, lã, pena, osso, frutas, cogumelo, erva medicinal e terra seca.
 * - Nível 6: adiciona minérios de cobre, ferro, prata, ouro, carvão e barras de prata/ouro.
 * - Estações construídas DENTRO do perímetro da vila (RAIO_PLANO_VILA) adicionam suas receitas
 *   à lista de venda dessa vila, com o mesmo cálculo custo × 2.
 */

import {
  CATALOGO_ITENS,
  RECEITAS_FORNO_SIMPLES,
  RECEITAS_MANUAIS,
  type ReceitaFabricacao,
  type TipoItemId,
} from './inventarioLogica';
import {
  RECEITAS_BANCADA_CULINARIA,
  RECEITAS_FORJA_COBRE,
  RECEITAS_FORJA_FERRO,
  RECEITAS_FORNO_TIJOLOS_PROFISSIONAL,
  RECEITAS_MESA_ARTESANATO,
  type TipoForja,
} from './recursosForjasLogica';
import {
  RAIO_PLANO_VILA,
  calcularValorVendaItem,
  type CategoriaLojaVila,
  type OfertaLojaVila,
} from './iaVilaLogica';

export type TipoEstacaoLoja = 'forno_tijolos' | TipoForja;

export const NIVEL_LOJA_RECURSOS_ANIMAIS_FRUTAS = 4;
export const NIVEL_LOJA_METAIS_MINERIOS = 6;

export const RECURSOS_LOJA_BASICOS: ReadonlyArray<TipoItemId> = [
  'pedra',
  'madeira',
  'fibra_grama',
];

export const RECURSOS_LOJA_NIVEL_4: ReadonlyArray<TipoItemId> = [
  'terra_seca',
  'carne_crua',
  'carne_ave_crua',
  'peixe_cru',
  'couro',
  'la',
  'pena',
  'osso',
  'amora_vermelha',
  'amora_roxa',
  'cogumelo',
  'erva_medicinal',
];

export const RECURSOS_LOJA_NIVEL_6: ReadonlyArray<TipoItemId> = [
  'carvao',
  'minerio_cobre',
  'minerio_ferro',
  'minerio_prata',
  'minerio_ouro',
  'barra_prata',
  'barra_ouro',
];

const ESTACOES_RECEITAS: ReadonlyArray<{
  tipo: TipoEstacaoLoja;
  receitas: ReadonlyArray<ReceitaFabricacao>;
}> = [
  { tipo: 'forno_tijolos', receitas: RECEITAS_FORNO_SIMPLES },
  { tipo: 'forno_tijolos_profissional', receitas: RECEITAS_FORNO_TIJOLOS_PROFISSIONAL },
  { tipo: 'mesa_artesanato', receitas: RECEITAS_MESA_ARTESANATO },
  { tipo: 'bancada_culinaria', receitas: RECEITAS_BANCADA_CULINARIA },
  { tipo: 'forja_cobre', receitas: RECEITAS_FORJA_COBRE },
  { tipo: 'forja_ferro', receitas: RECEITAS_FORJA_FERRO },
];

/** Verifica se uma posição (em coordenadas globais do mundo) está dentro do perímetro da vila. */
export function estaNoPerimetroVila(
  px: number,
  pz: number,
  vilaX: number,
  vilaZ: number,
  raio: number = RAIO_PLANO_VILA,
): boolean {
  return Math.hypot(px - vilaX, pz - vilaZ) <= raio;
}

/**
 * Calcula a soma do preço de venda de cada ingrediente da receita.
 * Aceita função customizada de preço de venda (padrão: calcularValorVendaItem).
 */
export function calcularCustoMateriaisReceita(
  receita: Pick<ReceitaFabricacao, 'ingredientes'>,
  obterValorVenda: (itemId: TipoItemId) => number = calcularValorVendaItem,
): number {
  let soma = 0;
  for (let i = 0; i < receita.ingredientes.length; i++) {
    const ing = receita.ingredientes[i];
    soma += obterValorVenda(ing.itemId) * ing.quantidade;
  }
  return Math.round(soma * 100) / 100;
}

/**
 * Calcula o preço de compra na loja da vila para um item fabricável:
 * (soma do preço de venda dos recursos de fabricação) + 100% (× 2).
 */
export function calcularPrecoLojaPorReceita(
  receita: Pick<ReceitaFabricacao, 'ingredientes'>,
  obterValorVenda: (itemId: TipoItemId) => number = calcularValorVendaItem,
): { custoMateriais: number; precoMoedas: number } {
  const custoMateriais = calcularCustoMateriaisReceita(receita, obterValorVenda);
  const precoMoedas = Math.max(1, Math.round(custoMateriais * 2));
  return { custoMateriais, precoMoedas };
}

/**
 * Calcula o preço de compra na loja da vila para um recurso bruto:
 * preço de venda do recurso + 100% (× 2), mínimo 1 moeda.
 */
export function calcularPrecoLojaRecurso(
  itemId: TipoItemId,
  obterValorVenda: (itemId: TipoItemId) => number = calcularValorVendaItem,
): { custoMateriais: number; precoMoedas: number } {
  const valorVenda = obterValorVenda(itemId);
  const custoMateriais = Math.round(valorVenda * 100) / 100;
  const precoMoedas = Math.max(1, Math.round(valorVenda * 2));
  return { custoMateriais, precoMoedas };
}

function classificarCategoriaLojaItem(itemId: TipoItemId): CategoriaLojaVila {
  const def = CATALOGO_ITENS[itemId];
  if (def.slotEquip === 'mochila') return 'bolsa';
  if (def.categoriaEconomia === 'alimento') return 'comida';
  if (def.categoriaEconomia === 'construcao') return 'construcao';
  if (
    def.categoriaEconomia === 'ferramenta' ||
    def.categoriaEconomia === 'arma' ||
    def.categoriaEconomia === 'equipamento'
  ) {
    return 'ferramenta';
  }
  return 'recurso';
}

export interface EstacaoMundoPos {
  tipo: TipoEstacaoLoja;
  mundoX: number;
  mundoZ: number;
}

/**
 * Filtra os tipos únicos de estações construídas dentro do perímetro da vila.
 * Deve ser chamada sob demanda (ao abrir a loja ou mudar estações), nunca por frame.
 */
export function listarTiposEstacoesNaVila(
  estacoes: ReadonlyArray<EstacaoMundoPos>,
  vilaX: number,
  vilaZ: number,
  raio: number = RAIO_PLANO_VILA,
): TipoEstacaoLoja[] {
  const encontrados = new Set<TipoEstacaoLoja>();
  for (let i = 0; i < estacoes.length; i++) {
    const e = estacoes[i];
    if (estaNoPerimetroVila(e.mundoX, e.mundoZ, vilaX, vilaZ, raio)) {
      encontrados.add(e.tipo);
    }
  }
  return Array.from(encontrados);
}

export interface OpcoesCatalogoLojaVila {
  nivelVila: number;
  estacoesNoPerimetro?: ReadonlyArray<TipoEstacaoLoja>;
  obterValorVenda?: (itemId: TipoItemId) => number;
}

/**
 * Monta o catálogo completo de compra de uma loja da vila, deduplicado por itemId
 * (para evitar ícones repetidos na grade Y×Y):
 * - Nível 1+: recursos básicos (pedra, madeira, fibra_grama) + criação simples + bolsa_mercador_15.
 * - Nível 4+: carnes, couro, lã, pena, osso, frutas, cogumelo, erva medicinal e terra seca.
 * - Nível 6+: carvão, minérios de cobre/ferro/prata/ouro e barras de prata/ouro.
 * - Estações no perímetro: adiciona as receitas daquela estação com preço custo × 2.
 *   Quando o mesmo item tem mais de uma receita (ex.: forno simples vs profissional, ou manual vs mesa),
 *   mantém a opção de melhor preço por unidade.
 */
export function montarCatalogoLojaVila(opcoes: OpcoesCatalogoLojaVila): OfertaLojaVila[] {
  const nivel = Math.max(1, Math.floor(opcoes.nivelVila));
  const estacoesSet = new Set<TipoEstacaoLoja>(opcoes.estacoesNoPerimetro ?? []);
  const obterVenda = opcoes.obterValorVenda ?? calcularValorVendaItem;

  const ofertas: OfertaLojaVila[] = [];
  const indicePorItem = new Map<TipoItemId, number>();

  const registrar = (oferta: OfertaLojaVila, substituirSeMaisBarata = false): void => {
    const idxExistente = indicePorItem.get(oferta.itemId);
    if (idxExistente === undefined) {
      indicePorItem.set(oferta.itemId, ofertas.length);
      ofertas.push(oferta);
      return;
    }
    if (!substituirSeMaisBarata) return;
    const atual = ofertas[idxExistente];
    const precoUnitAtual = atual.precoMoedas / Math.max(1, atual.quantidade);
    const precoUnitNovo = oferta.precoMoedas / Math.max(1, oferta.quantidade);
    if (precoUnitNovo < precoUnitAtual) {
      ofertas[idxExistente] = oferta;
    }
  };

  // 1) Recursos básicos (Nível 1+)
  for (const itemId of RECURSOS_LOJA_BASICOS) {
    const { custoMateriais, precoMoedas } = calcularPrecoLojaRecurso(itemId, obterVenda);
    registrar({
      id: `loja_rec_${itemId}`,
      itemId,
      quantidade: 1,
      precoMoedas,
      custoMateriais,
      categoriaLoja: 'recurso',
      origem: 'basico',
    });
  }

  // 1b) Pão como alimento inicial garantido em toda loja (Nível 1+)
  const { custoMateriais: custoPao, precoMoedas: precoPao } = calcularPrecoLojaRecurso('pao', obterVenda);
  registrar({
    id: 'loja_pao',
    itemId: 'pao',
    quantidade: 1,
    precoMoedas: precoPao,
    custoMateriais: custoPao,
    categoriaLoja: 'comida',
    origem: 'basico',
  });

  // 2) Recursos desbloqueados no Nível 4 (carnes, couro, frutas, etc.)
  if (nivel >= NIVEL_LOJA_RECURSOS_ANIMAIS_FRUTAS) {
    for (const itemId of RECURSOS_LOJA_NIVEL_4) {
      const { custoMateriais, precoMoedas } = calcularPrecoLojaRecurso(itemId, obterVenda);
      registrar({
        id: `loja_nv4_${itemId}`,
        itemId,
        quantidade: 1,
        precoMoedas,
        custoMateriais,
        categoriaLoja: classificarCategoriaLojaItem(itemId),
        origem: 'nivel_4',
      });
    }
  }

  // 3) Recursos desbloqueados no Nível 6 (cobre, ferro, ouro, prata e carvão)
  if (nivel >= NIVEL_LOJA_METAIS_MINERIOS) {
    for (const itemId of RECURSOS_LOJA_NIVEL_6) {
      const { custoMateriais, precoMoedas } = calcularPrecoLojaRecurso(itemId, obterVenda);
      registrar({
        id: `loja_nv6_${itemId}`,
        itemId,
        quantidade: 1,
        precoMoedas,
        custoMateriais,
        categoriaLoja: 'recurso',
        origem: 'nivel_6',
      });
    }
  }

  // 4) Todos os itens de criação simples (RECEITAS_MANUAIS) — Nível 1+
  for (const receita of RECEITAS_MANUAIS) {
    const { custoMateriais, precoMoedas } = calcularPrecoLojaPorReceita(receita, obterVenda);
    registrar(
      {
        id: `loja_manual_${receita.id}`,
        itemId: receita.resultadoId,
        quantidade: receita.resultadoQtd,
        precoMoedas,
        custoMateriais,
        categoriaLoja: classificarCategoriaLojaItem(receita.resultadoId),
        origem: 'criacao_simples',
        ingredientesReceita: receita.ingredientes,
      },
      true,
    );
  }

  // 5) Itens desbloqueados por estações construídas dentro do perímetro da vila
  for (const { tipo, receitas } of ESTACOES_RECEITAS) {
    if (!estacoesSet.has(tipo)) continue;
    for (const receita of receitas) {
      const { custoMateriais, precoMoedas } = calcularPrecoLojaPorReceita(receita, obterVenda);
      registrar(
        {
          id: `loja_est_${receita.id}`,
          itemId: receita.resultadoId,
          quantidade: receita.resultadoQtd,
          precoMoedas,
          custoMateriais,
          categoriaLoja: 'estacao',
          origem: 'estacao',
          estacaoOrigem: tipo,
          ingredientesReceita: receita.ingredientes,
        },
        true,
      );
    }
  }

  // 6) Bolsa especial da loja (18 slots)
  registrar({
    id: 'loja_bolsa_15',
    itemId: 'bolsa_mercador_15',
    quantidade: 1,
    precoMoedas: 85,
    categoriaLoja: 'bolsa',
    origem: 'especial',
  });

  return ofertas;
}

/**
 * Itens raros/místicos/lendários excluídos do vendedor das grandes cidades.
 * (`moeda` também é ignorada pois é a própria moeda de troca.)
 */
export const ITENS_RAROS_OU_LENDARIOS_LOJA_CIDADE: ReadonlySet<TipoItemId> = new Set<TipoItemId>([
  'semente',
  'fragmento_sombrio',
  'essencia_sombria',
  'minerio_ouro',
  'barra_ouro',
  'amuleto',
  'mochila_expedicao',
]);

/**
 * Monta o catálogo completo do vendedor da loja das grandes cidades muradas:
 * inclui TODOS os itens do jogo (`CATALOGO_ITENS`) exceto `moeda` e itens raros/lendários.
 */
export function montarCatalogoLojaCidade(
  obterValorVenda: (itemId: TipoItemId) => number = calcularValorVendaItem,
): OfertaLojaVila[] {
  // Mapeia a receita de melhor preço unitário para cada item fabricável
  const melhorReceitaPorItem = new Map<
    TipoItemId,
    {
      receita: ReceitaFabricacao;
      estacaoOrigem?: TipoEstacaoLoja;
      origem: 'criacao_simples' | 'estacao';
      custoMateriais: number;
      precoMoedas: number;
    }
  >();

  const registrarReceita = (
    receita: ReceitaFabricacao,
    origem: 'criacao_simples' | 'estacao',
    estacaoOrigem?: TipoEstacaoLoja,
  ): void => {
    const { custoMateriais, precoMoedas } = calcularPrecoLojaPorReceita(receita, obterValorVenda);
    const atual = melhorReceitaPorItem.get(receita.resultadoId);
    const precoUnitNovo = precoMoedas / Math.max(1, receita.resultadoQtd);
    if (!atual || precoUnitNovo < atual.precoMoedas / Math.max(1, atual.receita.resultadoQtd)) {
      melhorReceitaPorItem.set(receita.resultadoId, {
        receita,
        estacaoOrigem,
        origem,
        custoMateriais,
        precoMoedas,
      });
    }
  };

  for (const r of RECEITAS_MANUAIS) {
    registrarReceita(r, 'criacao_simples');
  }
  for (const { tipo, receitas } of ESTACOES_RECEITAS) {
    for (const r of receitas) {
      registrarReceita(r, 'estacao', tipo);
    }
  }

  const ofertas: OfertaLojaVila[] = [];
  const todosIds = Object.keys(CATALOGO_ITENS) as TipoItemId[];

  for (const itemId of todosIds) {
    if (itemId === 'moeda') continue;
    if (ITENS_RAROS_OU_LENDARIOS_LOJA_CIDADE.has(itemId)) continue;

    if (itemId === 'bolsa_mercador_15') {
      ofertas.push({
        id: 'cidade_bolsa_15',
        itemId,
        quantidade: 1,
        precoMoedas: 85,
        categoriaLoja: 'bolsa',
        origem: 'especial',
      });
      continue;
    }

    const recInfo = melhorReceitaPorItem.get(itemId);
    if (recInfo) {
      ofertas.push({
        id: `cidade_${itemId}`,
        itemId,
        quantidade: recInfo.receita.resultadoQtd,
        precoMoedas: recInfo.precoMoedas,
        custoMateriais: recInfo.custoMateriais,
        categoriaLoja:
          recInfo.origem === 'estacao' ? 'estacao' : classificarCategoriaLojaItem(itemId),
        origem: recInfo.origem,
        estacaoOrigem: recInfo.estacaoOrigem,
        ingredientesReceita: recInfo.receita.ingredientes,
      });
      continue;
    }

    const { custoMateriais, precoMoedas } = calcularPrecoLojaRecurso(itemId, obterValorVenda);
    ofertas.push({
      id: `cidade_${itemId}`,
      itemId,
      quantidade: 1,
      precoMoedas,
      custoMateriais,
      categoriaLoja: classificarCategoriaLojaItem(itemId),
      origem: 'basico',
    });
  }

  return ofertas;
}

