import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RECEITAS_MANUAIS,
  adicionarItemNaMochila,
  contarItemNaMochila,
  criarEstadoInventarioInicial,
  type TipoItemId,
} from './inventarioLogica';
import {
  RAIO_PLANO_VILA,
  calcularValorVendaItem,
  comprarItemLoja,
  contarMoedas,
} from './iaVilaLogica';
import {
  RECURSOS_LOJA_BASICOS,
  RECURSOS_LOJA_NIVEL_4,
  RECURSOS_LOJA_NIVEL_6,
  calcularPrecoLojaPorReceita,
  listarTiposEstacoesNaVila,
  montarCatalogoLojaVila,
  type EstacaoMundoPos,
} from './lojaVilaEconomia';

test('fórmula custo dos materiais + 100% bate com o exemplo do machado de pedra (23 -> 46)', () => {
  const machado = RECEITAS_MANUAIS.find((r) => r.resultadoId === 'machado_pedra')!;
  assert.ok(machado);
  const precosExemplo: Partial<Record<TipoItemId, number>> = {
    pedra: 2,
    madeira: 2,
    corda: 1,
  };
  const calc = calcularPrecoLojaPorReceita(machado, (id) => precosExemplo[id] ?? 0);
  assert.equal(calc.custoMateriais, 23);
  assert.equal(calc.precoMoedas, 46);
});

test('Nível 1 inclui recursos básicos + todas criações simples e bloqueia itens de Nível 4, Nível 6 e estações não construídas', () => {
  const cat = montarCatalogoLojaVila({ nivelVila: 1, estacoesNoPerimetro: [] });
  const ids = new Set(cat.map((o) => o.itemId));

  // Sem ícones duplicados na grade Y×Y
  assert.equal(ids.size, cat.length, 'Não deve haver itemId duplicado no catálogo da loja');

  // Básicos Nível 1 e pão inicial
  for (const r of RECURSOS_LOJA_BASICOS) {
    assert.ok(ids.has(r), `Recurso básico ausente no nível 1: ${r}`);
  }
  assert.ok(ids.has('pao'), 'Pão deve ser item inicial em toda loja no nível 1');
  const ofertaPao = cat.find((o) => o.itemId === 'pao')!;
  assert.equal(ofertaPao.precoMoedas, 8);
  assert.equal(ofertaPao.origem, 'basico');

  // Todos os itens de criação simples
  for (const rec of RECEITAS_MANUAIS) {
    assert.ok(ids.has(rec.resultadoId), `Criação simples ausente no nível 1: ${rec.resultadoId}`);
  }
  // Bolsa especial preservada
  assert.ok(ids.has('bolsa_mercador_15'));

  // Nível 4 e Nível 6 não aparecem ainda
  for (const r4 of RECURSOS_LOJA_NIVEL_4) {
    assert.equal(ids.has(r4), false, `Item nível 4 não deveria aparecer no nível 1: ${r4}`);
  }
  for (const r6 of RECURSOS_LOJA_NIVEL_6) {
    assert.equal(ids.has(r6), false, `Item nível 6 não deveria aparecer no nível 1: ${r6}`);
  }

  // Itens exclusivos de estação não aparecem sem construir a estação
  for (const est of ['tijolo_argila', 'tijolo_barro', 'bloco_pedra', 'tabua_madeira', 'bau_madeira', 'sopa_cogumelo_roxa', 'picareta_cobre', 'picareta_ferro'] as const) {
    assert.equal(ids.has(est), false, `Item de estação não deveria aparecer sem estação: ${est}`);
  }
});

test('Nível 4 libera carnes, couro, frutas etc.; Nível 6 libera cobre, ferro, prata e ouro', () => {
  const cat4 = montarCatalogoLojaVila({ nivelVila: 4, estacoesNoPerimetro: [] });
  const ids4 = new Set(cat4.map((o) => o.itemId));
  for (const r4 of RECURSOS_LOJA_NIVEL_4) {
    assert.ok(ids4.has(r4), `Item nível 4 ausente no nível 4: ${r4}`);
  }
  for (const r6 of RECURSOS_LOJA_NIVEL_6) {
    assert.equal(ids4.has(r6), false, `Item nível 6 não deveria aparecer no nível 4: ${r6}`);
  }

  const cat6 = montarCatalogoLojaVila({ nivelVila: 6, estacoesNoPerimetro: [] });
  const ids6 = new Set(cat6.map((o) => o.itemId));
  for (const r6 of RECURSOS_LOJA_NIVEL_6) {
    assert.ok(ids6.has(r6), `Item nível 6 ausente no nível 6: ${r6}`);
  }
});

test('estações dentro do perímetro da vila adicionam itens à loja; fora do perímetro não', () => {
  const estacoes: EstacaoMundoPos[] = [
    { tipo: 'mesa_artesanato', mundoX: 100 + 3, mundoZ: 200 + 2 }, // dentro
    { tipo: 'forno_tijolos', mundoX: 100 - 4, mundoZ: 200 + 1 }, // dentro
    { tipo: 'forja_ferro', mundoX: 100 + RAIO_PLANO_VILA - 1, mundoZ: 200 }, // dentro
    { tipo: 'bancada_culinaria', mundoX: 100 + RAIO_PLANO_VILA + 15, mundoZ: 200 }, // fora
  ];
  const tiposDentro = listarTiposEstacoesNaVila(estacoes, 100, 200);
  assert.ok(tiposDentro.includes('mesa_artesanato'));
  assert.ok(tiposDentro.includes('forno_tijolos'));
  assert.ok(tiposDentro.includes('forja_ferro'));
  assert.equal(tiposDentro.includes('bancada_culinaria'), false);

  const cat = montarCatalogoLojaVila({ nivelVila: 1, estacoesNoPerimetro: tiposDentro });
  const ids = new Set(cat.map((o) => o.itemId));
  assert.equal(ids.size, cat.length);
  assert.ok(ids.has('bau_madeira'));
  assert.ok(ids.has('tabua_madeira'));
  assert.ok(ids.has('tijolo_argila'));
  assert.ok(ids.has('tijolo_barro'));
  assert.ok(ids.has('bloco_pedra'));
  assert.ok(ids.has('picareta_ferro'));
  assert.equal(ids.has('sopa_cogumelo_roxa'), false);
});

test('sem lucro por comprar na loja e revender imediatamente em todo o catálogo máximo', () => {
  const cat = montarCatalogoLojaVila({
    nivelVila: 6,
    estacoesNoPerimetro: [
      'forno_tijolos',
      'forno_tijolos_profissional',
      'mesa_artesanato',
      'bancada_culinaria',
      'forja_cobre',
      'forja_ferro',
    ],
  });
  for (const oferta of cat) {
    const vendaTotal = calcularValorVendaItem(oferta.itemId) * oferta.quantidade;
    assert.ok(
      vendaTotal < oferta.precoMoedas,
      `Exploit detectado em ${oferta.itemId}: compra ${oferta.precoMoedas} vs venda ${vendaTotal}`,
    );
  }
});

test('comprarItemLoja usa o catálogo dinâmico e cobra o preço calculado exato', () => {
  const cat = montarCatalogoLojaVila({ nivelVila: 1, estacoesNoPerimetro: [] });
  const ofertaMachado = cat.find((o) => o.itemId === 'machado_pedra')!;
  assert.ok(ofertaMachado);
  assert.ok(ofertaMachado.custoMateriais && ofertaMachado.custoMateriais > 0);
  assert.equal(ofertaMachado.precoMoedas, Math.max(1, Math.round(ofertaMachado.custoMateriais * 2)));

  let inv = criarEstadoInventarioInicial();
  inv = adicionarItemNaMochila(inv, 'moeda', ofertaMachado.precoMoedas + 5).inv;
  const compra = comprarItemLoja(inv, ofertaMachado.id, cat);
  assert.equal(compra.sucesso, true);
  assert.equal(contarItemNaMochila(compra.inventario, 'machado_pedra'), 1);
  assert.equal(contarMoedas(compra.inventario), 5);
});
