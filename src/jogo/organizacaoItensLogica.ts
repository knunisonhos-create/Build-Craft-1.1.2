/**
 * Classificação e agrupamento canônico de itens por categoria e aplicação
 * para mesas de produção (artesanato, culinária, forjas, forno, fogueira,
 * fermentação, encantamento, magia) e lojas.
 */
import { CATALOGO_ITENS, type TipoItemId } from './inventarioLogica';

export type GrupoOrganizacaoItemId =
  | 'armas_municao'
  | 'armaduras_protecao'
  | 'ferramentas_coleta'
  | 'mochilas_utilidades'
  | 'adornos_encantos'
  | 'pocoes_alquimia'
  | 'bebidas_fermentados'
  | 'refeicoes_sopas'
  | 'paes_doces_ingredientes'
  | 'materiais_recipientes'
  | 'construcoes_estacoes';

export interface InfoGrupoOrganizacaoItem {
  id: GrupoOrganizacaoItemId;
  nome: string;
  ordem: number;
}

export const GRUPOS_ORGANIZACAO_ITENS: Readonly<
  Record<GrupoOrganizacaoItemId, InfoGrupoOrganizacaoItem>
> = {
  armas_municao: { id: 'armas_municao', nome: 'Combate & Munição', ordem: 1 },
  armaduras_protecao: { id: 'armaduras_protecao', nome: 'Armaduras & Proteção', ordem: 2 },
  ferramentas_coleta: { id: 'ferramentas_coleta', nome: 'Ferramentas & Trabalho', ordem: 3 },
  mochilas_utilidades: { id: 'mochilas_utilidades', nome: 'Mochilas & Utilidades', ordem: 4 },
  adornos_encantos: { id: 'adornos_encantos', nome: 'Adornos & Encantamentos', ordem: 5 },
  pocoes_alquimia: { id: 'pocoes_alquimia', nome: 'Poções & Alquimia', ordem: 6 },
  bebidas_fermentados: { id: 'bebidas_fermentados', nome: 'Bebidas & Fermentados', ordem: 7 },
  refeicoes_sopas: { id: 'refeicoes_sopas', nome: 'Refeições & Sopas', ordem: 8 },
  paes_doces_ingredientes: { id: 'paes_doces_ingredientes', nome: 'Pães, Tortas & Doces', ordem: 9 },
  materiais_recipientes: { id: 'materiais_recipientes', nome: 'Materiais & Recipientes', ordem: 10 },
  construcoes_estacoes: { id: 'construcoes_estacoes', nome: 'Construções & Estações', ordem: 11 },
};

const CONSTRUCOES_ESTACOES_IDS = new Set<string>([
  'saco_dormir',
  'cama_peles',
  'bau_madeira',
  'caixa_fria',
  'casa_pequena_madeira',
  'tenda_grande',
  'gaiola_grande',
  'barril_fermentacao',
  'bancada_alquimia',
  'bancada_magia',
  'bancada_culinaria',
  'mesa_artesanato',
  'mesa_encantamento',
  'mesa_cartografia',
  'forno_tijolos',
  'forno_tijolos_profissional',
  'forja_cobre',
  'forja_ferro',
  'colmeia',
  'galinheiro',
  'torre_vigia',
  'altar_lunar',
  'obelisco_retorno',
  'fogueira',
  'coletor_agua',
]);

const POCAOS_ALQUIMIA_IDS = new Set<string>([
  'pocao_vida',
  'pocao_energia',
  'pocao_regeneracao',
  'antidoto',
  'antidoto_amora_branca',
  'pocao_visao_noturna',
  'pocao_invisibilidade',
  'pocao_forca',
  'pocao_pele_pedra',
  'pocao_purificadora',
  'elixir_fragmento',
  'nectar_pescador',
  'vitamina_construtor',
  'perfume_deserto',
  'curativo_musgo',
]);

const BEBIDAS_FERMENTADOS_IDS = new Set<string>([
  'vinho_amora',
  'vinho_amora_azul',
  'vinho_dourado',
  'vinho_sombrio',
  'vinho_lua',
  'hidromel',
  'sidra_maca',
  'suco_coco_banana',
  'refresco_cacto_hortela',
  'cha_amora_azul',
  'cha_lua',
  'leite',
]);

const REFEICOES_SOPAS_IDS = new Set<string>([
  'sopa_cogumelo_roxa',
  'ensopado_viajante',
  'caldo_ossos',
  'sopa_lumina',
  'arroz_coco',
  'feijoada_javali',
  'pure_abobora',
  'salada_minerador',
  'carne_assada',
  'carne_ave_assada',
  'peixe_assado',
  'peixe_folha_hortela',
  'carne_defumada_trilha',
  'espetinho_cacador',
  'omelete_explorador',
]);

const PAES_DOCES_IDS = new Set<string>([
  'pao',
  'pao_nozes',
  'torta_veu_sombrio',
  'torta_maca_noz',
  'torta_tres_amoras',
  'geleia_amora',
  'geleia_dourada',
  'compota_maca',
  'banana_assada_mel',
]);

const MOCHILAS_UTILIDADES_IDS = new Set<string>([
  'bolsa_fibra',
  'bolsa_couro',
  'bolsa_mercador_15',
  'mochila_simples',
  'mochila_aventureiro',
  'mochila_expedicao',
  'mochila_troll',
  'cinto_equipamentos',
  'barco',
  'sela',
  'kit_arrombamento',
  'armadilha_pegajosa',
  'grimorio_sombrio',
  'bola_cristal',
  'mapa_tesouro',
  'chave_enferrujada',
  'chave_restaurada',
]);

const ARMAS_MUNICAO_IDS = new Set<string>([
  'bomba_fogo',
  'flecha',
  'flecha_perfurante',
  'flecha_envenenada',
  'espada_pedra',
  'espada_cobre',
  'espada_ferro',
  'espada_prata',
  'adaga',
  'adaga_dentes',
  'lanca_madeira',
  'lanca_presas',
  'arco_simples',
  'arco_harpia',
  'cajado_aprendiz',
  'cajado_cristal',
]);

const ARMADURAS_PROTECAO_IDS = new Set<string>([
  'escudo_madeira',
  'escudo_cobre',
  'escudo_ferro',
  'escudo_escamas',
  'elmo_couro',
  'elmo_ferro',
  'elmo_prata',
  'armadura_couro',
  'armadura_ferro',
  'armadura_prata',
  'armadura_quitina',
  'botas_couro',
  'botas_ferro',
  'botas_prata',
  'botas_vento',
  'manto_neve',
  'capa_lunar',
]);

const FERRAMENTAS_TRABALHO_IDS = new Set<string>([
  'machado_pedra',
  'machado_cobre',
  'machado_ferro',
  'picareta_pedra',
  'picareta_cobre',
  'picareta_ferro',
  'martelo_pedra',
  'martelo_cobre',
  'martelo_ferro',
  'foice_pedra',
  'foice_cobre',
  'foice_ferro',
  'foice_mandibula',
  'vara_pesca',
  'pederneira_pedra',
  'tocha_improvisada',
  'tocha_banha',
  'lanterna_azul',
  'lanterna_sombria',
  'corda_gancho',
]);

const ADORNOS_ENCANTOS_IDS = new Set<string>([
  'amuleto',
  'amuleto_inverno',
  'amuleto_congelado',
  'totem_ossos',
  'colar_cacador',
  'talisma_ancestral',
  'anel_ouro',
]);

export function classificarGrupoItem(itemId: TipoItemId): GrupoOrganizacaoItemId {
  if (CONSTRUCOES_ESTACOES_IDS.has(itemId)) return 'construcoes_estacoes';
  if (itemId.startsWith('encantamento_') || ADORNOS_ENCANTOS_IDS.has(itemId)) {
    return 'adornos_encantos';
  }
  if (POCAOS_ALQUIMIA_IDS.has(itemId)) return 'pocoes_alquimia';
  if (BEBIDAS_FERMENTADOS_IDS.has(itemId)) return 'bebidas_fermentados';
  if (REFEICOES_SOPAS_IDS.has(itemId)) return 'refeicoes_sopas';
  if (PAES_DOCES_IDS.has(itemId)) return 'paes_doces_ingredientes';
  if (ARMAS_MUNICAO_IDS.has(itemId)) return 'armas_municao';
  if (ARMADURAS_PROTECAO_IDS.has(itemId)) return 'armaduras_protecao';
  if (FERRAMENTAS_TRABALHO_IDS.has(itemId)) return 'ferramentas_coleta';
  if (MOCHILAS_UTILIDADES_IDS.has(itemId)) return 'mochilas_utilidades';

  const def = CATALOGO_ITENS[itemId];
  if (!def) return 'materiais_recipientes';
  if (def.categoriaEconomia === 'construcao') return 'construcoes_estacoes';
  if (def.categoriaEconomia === 'arma') return 'armas_municao';
  if (
    def.slotEquip === 'elmo' ||
    def.slotEquip === 'armadura' ||
    def.slotEquip === 'botas' ||
    def.slotEquip === 'escudo'
  ) {
    return 'armaduras_protecao';
  }
  if (def.categoriaEconomia === 'ferramenta') return 'ferramentas_coleta';
  if (def.categoria === 'consumivel') return 'paes_doces_ingredientes';
  return 'materiais_recipientes';
}

export function obterAplicacaoItem(itemId: TipoItemId): string {
  const def = CATALOGO_ITENS[itemId];
  if (!def) return 'Uso geral';

  // Aplicações específicas mais úteis para leitura imediata no painel inferior
  switch (itemId) {
    case 'frasco_vidro':
    case 'tigela_madeira':
    case 'odre_couro':
      return 'Recipiente de produção';
    case 'pocao_vida':
    case 'curativo_musgo':
    case 'pocao_regeneracao':
      return 'Cura & recuperação';
    case 'pocao_energia':
    case 'geleia_amora':
    case 'geleia_dourada':
    case 'hidromel':
      return 'Energia & fôlego';
    case 'antidoto':
    case 'antidoto_amora_branca':
    case 'pocao_purificadora':
      return 'Antídoto & purificação';
    case 'pocao_forca':
    case 'vinho_sombrio':
    case 'elixir_fragmento':
      return 'Combate ofensivo';
    case 'pocao_pele_pedra':
    case 'vinho_amora':
    case 'feijoada_javali':
      return 'Defesa & proteção';
    case 'pocao_visao_noturna':
    case 'vinho_lua':
    case 'sopa_lumina':
    case 'cha_lua':
    case 'tocha_improvisada':
    case 'tocha_banha':
    case 'lanterna_azul':
    case 'lanterna_sombria':
      return 'Iluminação & visão';
    case 'pocao_invisibilidade':
    case 'torta_veu_sombrio':
      return 'Furtividade';
    case 'cha_amora_azul':
    case 'vinho_amora_azul':
    case 'manto_neve':
    case 'amuleto_inverno':
      return 'Proteção contra frio';
    case 'refresco_cacto_hortela':
    case 'perfume_deserto':
      return 'Proteção contra calor';
    case 'sopa_cogumelo_roxa':
    case 'vitamina_construtor':
    case 'suco_coco_banana':
    case 'salada_minerador':
    case 'nectar_pescador':
    case 'torta_maca_noz':
      return 'Coleta & trabalho';
    case 'bomba_fogo':
      return 'Explosivo de área';
    case 'flecha':
    case 'flecha_perfurante':
    case 'flecha_envenenada':
      return 'Munição de arco';
    case 'vinho_dourado':
      return 'Sorte & coleta';
    case 'sidra_maca':
    case 'omelete_explorador':
    case 'botas_vento':
      return 'Mobilidade & exploração';
    case 'caldo_ossos':
    case 'compota_maca':
      return 'Nutrição & regeneração';
    case 'ensopado_viajante':
    case 'arroz_coco':
    case 'pure_abobora':
    case 'pao':
    case 'pao_nozes':
    case 'torta_tres_amoras':
      return 'Alimentação & sustento';
    default:
      break;
  }

  const grupo = classificarGrupoItem(itemId);
  switch (grupo) {
    case 'armas_municao':
      return itemId.startsWith('cajado_') ? 'Combate mágico' : 'Combate';
    case 'armaduras_protecao':
      return 'Defesa & proteção';
    case 'ferramentas_coleta':
      return 'Coleta & trabalho';
    case 'mochilas_utilidades':
      return 'Transporte & exploração';
    case 'adornos_encantos':
      return itemId.startsWith('encantamento_') ? 'Melhoria de equipamento' : 'Bônus passivo';
    case 'pocoes_alquimia':
      return 'Efeito alquímico';
    case 'bebidas_fermentados':
      return 'Bebida & buff';
    case 'refeicoes_sopas':
      return 'Refeição nutritiva';
    case 'paes_doces_ingredientes':
      return def.categoria === 'consumivel' ? 'Alimento & ingrediente' : 'Ingrediente';
    case 'construcoes_estacoes':
      return 'Estação & estrutura';
    default:
      return def.categoriaEconomia === 'minerio' || itemId.startsWith('barra_')
        ? 'Metalurgia & forja'
        : 'Material de fabricação';
  }
}

export interface GrupoItensOrganizados<T> {
  id: GrupoOrganizacaoItemId;
  nome: string;
  ordem: number;
  itens: T[];
}

/**
 * Agrupa e ordena itens por categoria/aplicação e, dentro de cada grupo,
 * em ordem alfabética pelo nome do item (preservando 100% dos itens).
 */
export function agruparPorCategoriaAplicacao<T>(
  itens: ReadonlyArray<T>,
  obterItemId: (item: T) => TipoItemId,
): GrupoItensOrganizados<T>[] {
  const mapa = new Map<GrupoOrganizacaoItemId, T[]>();
  for (const item of itens) {
    const id = classificarGrupoItem(obterItemId(item));
    let arr = mapa.get(id);
    if (!arr) {
      arr = [];
      mapa.set(id, arr);
    }
    arr.push(item);
  }
  const grupos: GrupoItensOrganizados<T>[] = [];
  for (const [id, lista] of mapa.entries()) {
    const info = GRUPOS_ORGANIZACAO_ITENS[id];
    const ordenados = lista.slice().sort((a, b) => {
      const nomeA = CATALOGO_ITENS[obterItemId(a)]?.nome ?? obterItemId(a);
      const nomeB = CATALOGO_ITENS[obterItemId(b)]?.nome ?? obterItemId(b);
      return nomeA.localeCompare(nomeB, 'pt-BR');
    });
    grupos.push({
      id,
      nome: info.nome,
      ordem: info.ordem,
      itens: ordenados,
    });
  }
  grupos.sort((a, b) => a.ordem - b.ordem);
  return grupos;
}
