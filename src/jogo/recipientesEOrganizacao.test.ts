import assert from 'node:assert/strict';
import test from 'node:test';
import { CATALOGO_ITENS, type TipoItemId } from './inventarioLogica';
import {
  RECEITAS_BANCADA_CULINARIA,
  RECEITAS_BARRIL_FERMENTACAO,
  RECEITAS_MESA_ARTESANATO,
  RECEITAS_FORJA_COBRE,
  RECEITAS_FORJA_FERRO,
  RECEITAS_FORNO_TIJOLOS_PROFISSIONAL,
  RECEITAS_MESA_ENCANTAMENTO,
  RECEITAS_BANCADA_MAGIA,
} from './recursosForjasLogica';
import { DURACOES_ALQUIMIA_SEG, calcularDanoBonusAlquimia, calcularProtecaoBonusAtiva, ESTADO_MAGIA_INICIAL } from './magiaLogica';
import { ESTADO_CULINARIA_INICIAL, aplicarBuffCulinario } from './culinariaNovaLogica';
import {
  agruparPorCategoriaAplicacao,
  classificarGrupoItem,
  obterAplicacaoItem,
} from './organizacaoItensLogica';

const TODAS_RECEITAS_ESTACAO = [
  ...RECEITAS_BANCADA_CULINARIA,
  ...RECEITAS_BARRIL_FERMENTACAO,
  ...RECEITAS_MESA_ARTESANATO,
  ...RECEITAS_FORJA_COBRE,
  ...RECEITAS_FORJA_FERRO,
  ...RECEITAS_FORNO_TIJOLOS_PROFISSIONAL,
  ...RECEITAS_MESA_ENCANTAMENTO,
  ...RECEITAS_BANCADA_MAGIA,
];

const ITENS_SPRITE_FRASCO_VIDRO: TipoItemId[] = [
  'geleia_amora',
  'geleia_dourada',
  'compota_maca',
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
  'nectar_pescador',
  'elixir_fragmento',
  'vitamina_construtor',
  'perfume_deserto',
  'vinho_amora',
  'vinho_amora_azul',
  'vinho_dourado',
  'vinho_sombrio',
  'vinho_lua',
  'hidromel',
  'sidra_maca',
  'suco_coco_banana',
  'refresco_cacto_hortela',
  'bomba_fogo',
];

const ITENS_SPRITE_TIGELA_MADEIRA: TipoItemId[] = [
  'sopa_cogumelo_roxa',
  'ensopado_viajante',
  'caldo_ossos',
  'cha_amora_azul',
  'cha_lua',
  'sopa_lumina',
  'arroz_coco',
  'feijoada_javali',
  'pure_abobora',
  'salada_minerador',
];

test('todo item fabricável com sprite de frasco de vidro usa frasco_vidro + pelo menos 1 ingrediente', () => {
  for (const id of ITENS_SPRITE_FRASCO_VIDRO) {
    const rec = TODAS_RECEITAS_ESTACAO.find((r) => r.resultadoId === id);
    assert.ok(rec, `Receita ausente para ${id}`);
    const temFrasco = rec!.ingredientes.some((i) => i.itemId === 'frasco_vidro' && i.quantidade >= 1);
    const outros = rec!.ingredientes.filter((i) => i.itemId !== 'frasco_vidro');
    assert.equal(temFrasco, true, `${id} deve usar frasco_vidro na receita`);
    assert.ok(outros.length >= 1, `${id} deve ter pelo menos 1 ingrediente além do frasco`);
    assert.equal(
      rec!.ingredientes.some((i) => i.itemId === 'tigela_madeira'),
      false,
      `${id} não deve usar tigela_madeira`,
    );
  }
});

test('todo item fabricável com sprite de tigela usa tigela_madeira + pelo menos 1 ingrediente', () => {
  for (const id of ITENS_SPRITE_TIGELA_MADEIRA) {
    const rec = TODAS_RECEITAS_ESTACAO.find((r) => r.resultadoId === id);
    assert.ok(rec, `Receita ausente para ${id}`);
    const temTigela = rec!.ingredientes.some((i) => i.itemId === 'tigela_madeira' && i.quantidade >= 1);
    const outros = rec!.ingredientes.filter((i) => i.itemId !== 'tigela_madeira');
    assert.equal(temTigela, true, `${id} deve usar tigela_madeira na receita`);
    assert.ok(outros.length >= 1, `${id} deve ter pelo menos 1 ingrediente além da tigela`);
  }
});

test('itens com recipiente + 2 ou mais ingredientes são mais poderosos que itens simples (+1)', () => {
  // Alquimia frasco + 2
  assert.ok((CATALOGO_ITENS.pocao_vida.vidaRestaura ?? 0) >= 45);
  assert.ok((CATALOGO_ITENS.pocao_energia.energiaRestaura ?? 0) >= 75);
  assert.ok((CATALOGO_ITENS.antidoto.vidaRestaura ?? 0) >= 15);
  assert.ok(DURACOES_ALQUIMIA_SEG.invisibilidade >= 60);
  assert.ok(DURACOES_ALQUIMIA_SEG.forca >= 300);
  assert.ok(DURACOES_ALQUIMIA_SEG.pelePedra >= 300);
  assert.equal(calcularDanoBonusAlquimia({ ...ESTADO_MAGIA_INICIAL, forcaSeg: 10 }), 8);
  assert.equal(calcularProtecaoBonusAtiva({ ...ESTADO_MAGIA_INICIAL, pelePedraSeg: 10 }, null), 12);

  // Comparação direta: recipiente + 2 supera recipiente + 1 no mesmo efeito
  const calorSimples = aplicarBuffCulinario(ESTADO_CULINARIA_INICIAL, 'perfume_deserto').estado.protegeCalorSeg;
  const calorDuplo = aplicarBuffCulinario(ESTADO_CULINARIA_INICIAL, 'refresco_cacto_hortela').estado.protegeCalorSeg;
  assert.ok(calorDuplo > calorSimples, 'Refresco (+2) deve superar Perfume (+1) em proteção contra o calor');

  const visaoDuplo = aplicarBuffCulinario(ESTADO_CULINARIA_INICIAL, 'vinho_lua').estado.visaoNoturnaSeg;
  assert.ok(visaoDuplo > DURACOES_ALQUIMIA_SEG.visaoNoturna, 'Vinho da Lua (+2) deve superar Poção de Visão Noturna (+1)');

  const regenVidaDuplo = aplicarBuffCulinario(ESTADO_CULINARIA_INICIAL, 'compota_maca').estado.regenVidaSeg;
  assert.ok(regenVidaDuplo > DURACOES_ALQUIMIA_SEG.regeneracao);

  const danoVinhoSombrio = aplicarBuffCulinario(ESTADO_CULINARIA_INICIAL, 'vinho_sombrio').estado;
  assert.ok(danoVinhoSombrio.danoBonus >= 6 && danoVinhoSombrio.danoBonusSeg >= 240);

  const elixir = aplicarBuffCulinario(ESTADO_CULINARIA_INICIAL, 'elixir_fragmento').estado;
  assert.ok(elixir.danoDobroSeg >= 90);
  assert.ok((CATALOGO_ITENS.geleia_dourada.energiaRestaura ?? 0) > (CATALOGO_ITENS.geleia_amora.energiaRestaura ?? 0));
});

test('agruparPorCategoriaAplicacao preserva todos os itens e rotula aplicação de todo o catálogo', () => {
  const gruposCulinaria = agruparPorCategoriaAplicacao(RECEITAS_BANCADA_CULINARIA, (r) => r.resultadoId);
  const totalAgrupado = gruposCulinaria.reduce((acc, g) => acc + g.itens.length, 0);
  assert.equal(totalAgrupado, RECEITAS_BANCADA_CULINARIA.length);
  assert.ok(gruposCulinaria.length >= 3, 'Bancada culinária deve ter múltiplas categorias');

  for (let i = 1; i < gruposCulinaria.length; i++) {
    assert.ok(gruposCulinaria[i].ordem >= gruposCulinaria[i - 1].ordem);
  }

  for (const id of Object.keys(CATALOGO_ITENS) as TipoItemId[]) {
    const grupo = classificarGrupoItem(id);
    const app = obterAplicacaoItem(id);
    assert.ok(grupo.length > 0, id);
    assert.ok(app.length > 0, id);
  }
});
