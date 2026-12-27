import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  CATALOGO_ITENS,
  ITENS_POSICIONAVEIS_CONSTRUCAO,
  RECEITAS_FORNO_SIMPLES,
  RECEITAS_MANUAIS,
  adicionarItemNaMochila,
  calcularPesoTotal,
  consumirItemConstrucaoAtivo,
  contarItemNaMochila,
  criarEstadoInventarioInicial,
  desequiparConstrucao,
  ehEstacaoPosicionavel,
  ehItemPosicionavelConstrucao,
  equiparConstrucaoDaMochila,
  limparAtalhosConstrucaoSemEstoque,
  obterItemConstrucaoAtivo,
  obterQtdConstrucaoBarra,
  obterQtdConstrucaoNoAtalho,
  proximoAtalhoConstrucao,
  selecionarAtalhoConstrucao,
  type EstadoInventario,
  type TipoItemConstrucao,
  type TipoItemId,
} from './inventarioLogica';
import {
  RECEITAS_FORNO_TIJOLOS_PROFISSIONAL,
  RECEITAS_MESA_ARTESANATO,
} from './recursosForjasLogica';

function invCom(itens: Array<[TipoItemId, number]>): EstadoInventario {
  let inv = criarEstadoInventarioInicial();
  for (const [id, q] of itens) inv = adicionarItemNaMochila(inv, id, q).inv;
  return inv;
}
const idxDe = (inv: EstadoInventario, id: TipoItemId) => inv.mochila.findIndex((s) => s?.itemId === id);
const ler = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('modo construção começa vazio: nenhum tijolo infinito e nenhum tijolo de barro zerado', () => {
  const inv = criarEstadoInventarioInicial();
  assert.deepEqual(inv.construcaoBarra, [null, null, null, null, null]);
  assert.equal(obterItemConstrucaoAtivo(inv), null);
  const barra = ler('../ui/BarraAcoes.tsx');
  assert.ok(!barra.includes("tipo === 'tijolo_argila' || tipo === 'escada_madeira_amarrada'"), 'contagem só para alguns tipos (resto infinito)');
  assert.match(barra, /nenhum item equipado/);
});

test('equipar e desequipar itens posicionáveis nos atalhos de construção sem ocupar espaço na mochila', () => {
  const itens: TipoItemId[] = [
    'mesa_artesanato',
    'forno_tijolos_profissional',
    'bancada_culinaria',
    'escada_madeira_amarrada',
    'tijolo_argila',
  ];
  let inv = invCom(itens.map((id) => [id, 2] as [TipoItemId, number]));
  const pesoTotalAntes = calcularPesoTotal(inv);
  itens.forEach((id, i) => {
    const r = equiparConstrucaoDaMochila(inv, idxDe(inv, id));
    assert.equal(r.ok, true, id);
    assert.equal(r.slot, i, id);
    inv = r.inv;
    // equipar move o item para o atalho, liberando o espaço na mochila
    assert.equal(contarItemNaMochila(inv, id), 0, id);
    assert.equal(obterQtdConstrucaoBarra(inv, i as 0 | 1 | 2 | 3 | 4), 2, id);
  });
  assert.deepEqual(inv.construcaoBarra, itens);
  assert.equal(inv.mochila.filter((s) => s !== null).length, 0, 'mochila deve ficar livre');
  assert.equal(calcularPesoTotal(inv), pesoTotalAntes);

  // nova pilha do mesmo item empilha no atalho e libera a mochila
  inv = adicionarItemNaMochila(inv, 'mesa_artesanato', 3).inv;
  const rep = equiparConstrucaoDaMochila(inv, idxDe(inv, 'mesa_artesanato'));
  assert.equal(rep.jaEquipado, true);
  assert.equal(rep.inv.construcaoAtivaIdx, 0);
  assert.equal(obterQtdConstrucaoBarra(rep.inv, 0), 5);
  assert.equal(contarItemNaMochila(rep.inv, 'mesa_artesanato'), 0);

  // 6º item substitui o atalho ativo e devolve o anterior para a mochila
  inv = adicionarItemNaMochila(rep.inv, 'forja_cobre', 1).inv;
  inv = selecionarAtalhoConstrucao(inv, 3);
  const sexto = equiparConstrucaoDaMochila(inv, idxDe(inv, 'forja_cobre'));
  assert.equal(sexto.slot, 3);
  assert.equal(sexto.inv.construcaoBarra[3], 'forja_cobre');
  assert.equal(contarItemNaMochila(sexto.inv, 'escada_madeira_amarrada'), 2);

  // desequipar devolve para a mochila
  const des = desequiparConstrucao(sexto.inv, 1);
  assert.equal(des.construcaoBarra[1], null);
  assert.equal(contarItemNaMochila(des, 'forno_tijolos_profissional'), 2);

  // item não posicionável é recusado
  const comMadeira = adicionarItemNaMochila(des, 'madeira', 1).inv;
  const naoPos = equiparConstrucaoDaMochila(comMadeira, idxDe(comMadeira, 'madeira'));
  assert.equal(naoPos.ok, false);
});

test('todas as estações, escadas e blocos são posicionáveis; recursos comuns não', () => {
  const novasEstacoes: TipoItemId[] = [
    'barril_fermentacao',
    'bancada_alquimia',
    'bancada_magia',
    'coletor_agua',
    'colmeia',
    'galinheiro',
    'cerca_espinhos',
    'torre_vigia',
    'braseiro',
    'altar_lunar',
    'mesa_cartografia',
    'caixa_fria',
    'totem_ossos',
    'cama_peles',
    'armadilha_pegajosa',
  ];
  for (const id of [
    'mesa_artesanato',
    'mesa_encantamento',
    'bancada_culinaria',
    'forja_cobre',
    'forja_ferro',
    'forno_tijolos',
    'forno_tijolos_profissional',
    'saco_dormir',
    'fogueira',
    'bau_madeira',
    'casa_pequena_madeira',
    'tenda_grande',
    'gaiola_grande',
    ...novasEstacoes,
    'escada_madeira_amarrada',
    'tijolo_argila',
    'tijolo_barro',
    'bloco_pedra',
    'tabua_madeira',
  ] as TipoItemId[]) {
    assert.equal(ehItemPosicionavelConstrucao(id), true, id);
  }
  for (const id of [
    'mesa_artesanato',
    'mesa_encantamento',
    'bancada_culinaria',
    'forja_cobre',
    'forja_ferro',
    'forno_tijolos',
    'forno_tijolos_profissional',
    'saco_dormir',
    'fogueira',
    'bau_madeira',
    'casa_pequena_madeira',
    'tenda_grande',
    'gaiola_grande',
    ...novasEstacoes,
  ] as TipoItemId[]) {
    assert.equal(ehEstacaoPosicionavel(id), true, id);
  }
  assert.equal(ehEstacaoPosicionavel('tijolo_argila'), false);
  assert.equal(ehItemPosicionavelConstrucao('madeira'), false);
  assert.equal(ITENS_POSICIONAVEIS_CONSTRUCAO.length, 33);
});

test('posicionar consome 1 do atalho (nunca infinito) e limpa o atalho quando chega a 0', () => {
  for (const id of ['mesa_artesanato', 'tijolo_argila', 'tijolo_barro', 'bloco_pedra', 'tabua_madeira', 'escada_madeira_amarrada'] as TipoItemConstrucao[]) {
    let inv = invCom([[id, 2]]);
    inv = equiparConstrucaoDaMochila(inv, idxDe(inv, id)).inv;
    inv = consumirItemConstrucaoAtivo(inv, id, 1).inv;
    assert.equal(obterQtdConstrucaoNoAtalho(inv, id), 1, id);
    assert.ok(inv.construcaoBarra.includes(id), `${id} continua equipado com 1`);
    inv = consumirItemConstrucaoAtivo(inv, id, 1).inv;
    assert.equal(obterQtdConstrucaoNoAtalho(inv, id), 0, id);
    assert.ok(!inv.construcaoBarra.includes(id), `${id} sai do atalho ao zerar`);
    assert.equal(obterItemConstrucaoAtivo(inv), null);
    // sem estoque não dá para posicionar de novo
    assert.equal(consumirItemConstrucaoAtivo(inv, id, 1).ok, false);
  }
});

test('quando o último item do atalho acaba, o ativo pula para outro atalho ocupado', () => {
  let inv = invCom([['tijolo_argila', 1], ['mesa_artesanato', 1]]);
  inv = equiparConstrucaoDaMochila(inv, idxDe(inv, 'tijolo_argila')).inv;
  inv = equiparConstrucaoDaMochila(inv, idxDe(inv, 'mesa_artesanato')).inv;
  inv = selecionarAtalhoConstrucao(inv, 0);
  inv = consumirItemConstrucaoAtivo(inv, 'tijolo_argila', 1).inv;
  assert.equal(inv.construcaoBarra[0], null);
  assert.equal(obterItemConstrucaoAtivo(inv), 'mesa_artesanato');
  inv = equiparConstrucaoDaMochila(adicionarItemNaMochila(inv, 'bloco_pedra', 1).inv, 0).inv;
  assert.equal(proximoAtalhoConstrucao(inv).construcaoAtivaIdx, 1);
  assert.equal(limparAtalhosConstrucaoSemEstoque(inv), inv);
});

test('não existem itens "Parede de..." e tijolos/tábuas saíram da criação manual para forno e mesa de artesanato', () => {
  assert.equal(CATALOGO_ITENS.tijolo_barro.nome, 'Tijolo de barro');
  assert.equal(CATALOGO_ITENS.bloco_pedra.nome, 'Tijolo de pedra');
  assert.equal(CATALOGO_ITENS.tabua_madeira.nome, 'Tábua de madeira');
  for (const def of Object.values(CATALOGO_ITENS)) {
    assert.equal(/parede de/i.test(def.nome), false, `Nome proibido encontrado: ${def.nome}`);
  }
  for (const id of ['tijolo_barro', 'bloco_pedra', 'tabua_madeira']) {
    assert.equal(RECEITAS_MANUAIS.some((r) => r.resultadoId === id), false, `${id} não deve estar em RECEITAS_MANUAIS`);
  }
  for (const id of ['tijolo_argila', 'tijolo_barro', 'bloco_pedra']) {
    assert.ok(RECEITAS_FORNO_SIMPLES.some((r) => r.resultadoId === id), `${id} deve ser fabricável no forno simples`);
    assert.ok(RECEITAS_FORNO_TIJOLOS_PROFISSIONAL.some((r) => r.resultadoId === id), `${id} deve ser fabricável no forno profissional`);
  }
  assert.ok(RECEITAS_MESA_ARTESANATO.some((r) => r.resultadoId === 'tabua_madeira'));
  const app = ler('../App.tsx');
  assert.ok(!app.includes("if (tipo !== 'tijolo_argila') return true;"), 'blocos infinitos no App');
  assert.ok(app.includes('onColocarEstacaoConstrucao'));
});

test('menu do inventário não posiciona direto: oferece "Equipar na construção"', () => {
  const menu = ler('../ui/MenuInventario.tsx');
  assert.ok(!menu.includes('no chão'), 'botão de colocar direto ainda existe');
  assert.ok(!menu.includes('onColocarFornoSlot') && !menu.includes('onColocarForjaSlot'));
  assert.match(menu, /Equipar na construção/);
  assert.match(menu, /GradeItensPadrao/);
  const app = ler('../App.tsx');
  assert.ok(!app.includes('handleColocarFornoSlot') && !app.includes('handleColocarForjaSlot'));
});

test('inventário: janela fixa e larga, aba Equipamentos sem rolagem e criação na grade padrão', () => {
  const menu = ler('../ui/MenuInventario.tsx');
  assert.match(menu, /data-janela-inventario="tamanho-maximo-fixo"/);
  assert.match(menu, /w-\[min\(97vw,1280px\)\]/);
  assert.match(menu, /data-aba-equipamentos="sem-rolagem"/);
  assert.match(menu, /data-lista-criacao="grade-padrao"/);
});

test('SlotItemPadrao e todos os menus de itens exibem a quantidade no canto do slot', () => {
  const slotPadrao = ler('../ui/GradeItensPadrao.tsx');
  assert.match(slotPadrao, /quantidade\?: number \| null/);
  assert.match(slotPadrao, /data-qtd-slot=\{quantidade\}/);
  assert.match(slotPadrao, /absolute bottom-0\.5 right-0\.5/);

  for (const rel of [
    '../ui/MenuInventario.tsx',
    '../ui/MenuBau.tsx',
    '../ui/MenuForja.tsx',
    '../ui/MenuForno.tsx',
    '../ui/MenuFogueira.tsx',
    '../ui/MenuLojaVila.tsx',
    '../ui/DialogoAgricultor.tsx',
    '../ui/DialogoAjudanteVila.tsx',
  ]) {
    const src = ler(rel);
    assert.match(src, /quantidade=\{/, `${rel} deve passar quantidade para SlotItemPadrao`);
  }
});
