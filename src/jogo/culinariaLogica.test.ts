
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CATALOGO_ITENS,
  RECEITAS_MANUAIS,
  adicionarItemNaMochila,
  calcularPesoTotal,
  consumirItemAtivo,
  contarItemNaMochila,
  criarEstadoInventarioInicial,
  equiparFeiticoNaBarra,
  desequiparFeiticoBarra,
  fabricarReceitaManual,
  jogadorPossuiItem,
  obterQtdConsumivelBarra,
  type TipoItemId,
} from './inventarioLogica';
import {
  DANO_ARBUSTO_ESPINHOS,
  RECEITAS_BANCADA_CULINARIA,
  avaliarColetaNodo,
  calcularDropsColetaNodo,
  fabricarNaForja,
  nodoReaparece,
  obterReceitasForja,
} from './recursosForjasLogica';
import {
  COOLDOWN_ESPINHOS_PASSAGEM_MS,
  DANO_ESPINHOS_PASSAGEM,
  DURACAO_BUFF_SOPA_ROXA_SEG,
  ativarBuffSopaRoxa,
  avaliarPassagemArbustoEspinhos,
  avancarBuffSopaRoxa,
  buffSopaRoxaAtivo,
  classificarTrabalhoNodo,
  custoEnergiaComBuffSopaRoxa,
  desequiparConsumivel,
  ehItemConsumivel,
  equiparConsumivelDaMochila,
  formatarTempoBuff,
  listarConsumiveisDoCatalogo,
  BUFF_SOPA_ROXA_INATIVO,
} from './culinariaLogica';
import { temSpritePixelArt } from '../ui/pixelArtSprites';

function invCom(itens: Array<[TipoItemId, number]>) {
  let inv = criarEstadoInventarioInicial();
  inv = {
    ...inv,
    mochila: inv.mochila.map(() => null),
    consumiveisBarra: [null, null, null, null],
    consumiveisBarraQtd: [0, 0, 0, 0],
  };
  for (const [id, q] of itens) inv = adicionarItemNaMochila(inv, id, q).inv;
  return inv;
}

test('todo consumível do catálogo pode ser equipado com Equipar em um dos 4 slots sem ocupar espaço na mochila', () => {
  const consumiveis = listarConsumiveisDoCatalogo();
  for (const id of ['pao', 'erva_medicinal', 'cogumelo', 'amora_roxa', 'sopa_cogumelo_roxa'] as TipoItemId[]) {
    assert.ok(consumiveis.includes(id), id + ' deveria ser consumível');
  }
  for (const id of consumiveis) {
    assert.ok(ehItemConsumivel(id));
    const maxStack = CATALOGO_ITENS[id].maxStack;
    const inv = invCom([[id, 3]]);
    const pesoAntes = calcularPesoTotal(inv);
    const idx = inv.mochila.findIndex((s) => s?.itemId === id);
    const qtdNoSlot = inv.mochila[idx]!.quantidade;
    const res = equiparConsumivelDaMochila(inv, idx);
    assert.equal(res.ok, true, id);
    assert.equal(res.slot, 0);
    assert.equal(res.inv.consumiveisBarra[0], id);
    assert.equal(obterQtdConsumivelBarra(res.inv, 0), qtdNoSlot);
    assert.equal(res.inv.consumivelAtivoIdx, 0);
    // o slot equipado sai da mochila e mantém o peso e a posse
    assert.equal(res.inv.mochila[idx], null);
    assert.equal(contarItemNaMochila(res.inv, id), 3 - qtdNoSlot);
    assert.equal(jogadorPossuiItem(res.inv, id), true);
    assert.equal(calcularPesoTotal(res.inv), pesoAntes);

    // outra pilha do mesmo item empilha no atalho existente quando maxStack > 1
    const comMais = adicionarItemNaMochila(res.inv, id, 2).inv;
    const idx2 = comMais.mochila.findIndex((s) => s?.itemId === id);
    const res2 = equiparConsumivelDaMochila(comMais, idx2);
    assert.equal(res2.jaEquipado, true);
    assert.equal(res2.inv.consumiveisBarra.filter((x) => x === id).length, 1);
    const esperadoAposEmpilhar = Math.min(maxStack, qtdNoSlot + 2);
    assert.equal(obterQtdConsumivelBarra(res2.inv, 0), esperadoAposEmpilhar);

    // consumir pelo slot funciona e decrementa a quantidade do atalho
    const uso = consumirItemAtivo(res2.inv, res2.inv.consumiveisBarra[0]!);
    assert.equal(uso.consumiu, true, id);
    assert.equal(obterQtdConsumivelBarra(uso.inv, 0), esperadoAposEmpilhar - 1);
  }
  // não consumíveis não podem ser equipados
  const invPedra = invCom([['pedra', 2]]);
  const ip = invPedra.mochila.findIndex((s) => s?.itemId === 'pedra');
  assert.equal(equiparConsumivelDaMochila(invPedra, ip).ok, false);
});

test('equipar consumíveis preenche slots livres, substitui devolvendo para a mochila e respeita mochila cheia ao desequipar', () => {
  let inv = invCom([['pao', 1], ['erva_medicinal', 1], ['cogumelo', 1], ['amora_roxa', 1], ['sopa_cogumelo_roxa', 1]]);
  const ordem: TipoItemId[] = ['pao', 'erva_medicinal', 'cogumelo', 'amora_roxa'];
  ordem.forEach((id, i) => {
    const idx = inv.mochila.findIndex((s) => s?.itemId === id);
    const r = equiparConsumivelDaMochila(inv, idx);
    assert.equal(r.slot, i);
    inv = r.inv;
  });
  assert.deepEqual(inv.consumiveisBarra, ordem);
  assert.equal(inv.mochila.filter((s) => s !== null).length, 1, 'só a sopa sobrou na mochila');

  const idxSopa = inv.mochila.findIndex((s) => s?.itemId === 'sopa_cogumelo_roxa');
  inv = { ...inv, consumivelAtivoIdx: 2 };
  const cheio = equiparConsumivelDaMochila(inv, idxSopa);
  assert.equal(cheio.substituiu, 'cogumelo');
  assert.equal(cheio.inv.consumiveisBarra[2], 'sopa_cogumelo_roxa');
  assert.equal(contarItemNaMochila(cheio.inv, 'cogumelo'), 1, 'item substituído voltou para a mochila');

  const alvo = equiparConsumivelDaMochila(inv, idxSopa, 3);
  assert.equal(alvo.inv.consumiveisBarra[3], 'sopa_cogumelo_roxa');
  assert.equal(alvo.inv.consumivelAtivoIdx, 3);
  assert.equal(contarItemNaMochila(alvo.inv, 'amora_roxa'), 1);

  const semSlot = desequiparConsumivel(alvo.inv, 0);
  assert.equal(semSlot.consumiveisBarra[0], null);
  assert.equal(obterQtdConsumivelBarra(semSlot, 0), 0);
  assert.equal(contarItemNaMochila(semSlot, 'pao'), 1);

  // Feitiços equipados no cajado também saem da mochila e voltam ao desequipar
  let invF = invCom([['feitico_bola_fogo', 1], ['feitico_cura', 1]]);
  const eqF = equiparFeiticoNaBarra(invF, 0);
  assert.equal(eqF.ok, true);
  assert.equal(eqF.inv.feiticosBarra?.[0], 'feitico_bola_fogo');
  assert.equal(contarItemNaMochila(eqF.inv, 'feitico_bola_fogo'), 0);
  assert.equal(jogadorPossuiItem(eqF.inv, 'feitico_bola_fogo'), true);
  const desF = desequiparFeiticoBarra(eqF.inv, 0);
  assert.equal(desF.feiticosBarra?.[0], null);
  assert.equal(contarItemNaMochila(desF, 'feitico_bola_fogo'), 1);
});

test('arbusto com espinhos: dano ao atravessar e ao colher sem foice; com foice rende amora roxa sem dano', () => {
  // atravessar
  const dentro = avaliarPassagemArbustoEspinhos(0.3, 0.6, 5000, -1e9);
  assert.equal(dentro.dano, DANO_ESPINHOS_PASSAGEM);
  assert.ok(dentro.dano > 0);
  const logoDepois = avaliarPassagemArbustoEspinhos(0.3, 0.6, 5000 + 16, dentro.ultimoDanoMs);
  assert.equal(logoDepois.dano, 0, 'não pode causar dano a cada frame');
  const depoisCooldown = avaliarPassagemArbustoEspinhos(0.3, 0.6, 5000 + COOLDOWN_ESPINHOS_PASSAGEM_MS, dentro.ultimoDanoMs);
  assert.equal(depoisCooldown.dano, DANO_ESPINHOS_PASSAGEM);
  assert.equal(avaliarPassagemArbustoEspinhos(1.5, 0.6, 9000, -1e9).dano, 0, 'fora do arbusto não há dano');

  // colher sem foice
  for (const ferr of [null, 'machado_pedra', 'martelo_pedra'] as Array<TipoItemId | null>) {
    const r = avaliarColetaNodo('arbusto_espinhos', ferr);
    assert.equal(r.permitido, false);
    assert.equal(r.danoJogador, DANO_ARBUSTO_ESPINHOS);
    assert.equal(r.danoAoNodo, 0);
  }
  // colher com foice
  const foice = avaliarColetaNodo('arbusto_espinhos', 'foice_pedra');
  assert.equal(foice.permitido, true);
  assert.equal(foice.danoJogador, 0);
  const drops = calcularDropsColetaNodo('arbusto_espinhos', 'foice_pedra');
  assert.ok((drops.find((d) => d.itemId === 'amora_roxa')?.quantidade ?? 0) >= 1);
});

test('cogumelos do mundo são coletáveis com a mão e rendem o item cogumelo', () => {
  const r = avaliarColetaNodo('cogumelo', null);
  assert.equal(r.permitido, true);
  assert.equal(r.danoJogador, 0);
  assert.ok(calcularDropsColetaNodo('cogumelo', null).some((d) => d.itemId === 'cogumelo' && d.quantidade >= 1));
  assert.equal(nodoReaparece('cogumelo'), false);
});

test('fabricar tigela de madeira, odre de couro e bancada culinária; sopa só na bancada culinária', () => {
  for (const id of ['cogumelo', 'amora_roxa', 'tigela_madeira', 'odre_couro', 'bancada_culinaria', 'sopa_cogumelo_roxa'] as TipoItemId[]) {
    const def = CATALOGO_ITENS[id];
    assert.ok(def, id);
    assert.ok(def.categoriaEconomia);
    assert.ok(def.valorBase > 0);
    assert.equal(temSpritePixelArt(id), true, id + ' sem sprite 16x16');
  }
  for (const id of ['tigela_madeira', 'odre_couro', 'bancada_culinaria'] as TipoItemId[]) {
    const receita = RECEITAS_MANUAIS.find((r) => r.resultadoId === id);
    assert.ok(receita, 'receita manual de ' + id);
    let inv = invCom(receita!.ingredientes.map((g) => [g.itemId, g.quantidade] as [TipoItemId, number]));
    const res = fabricarReceitaManual(inv, receita!);
    assert.equal(res.ok, true, res.erro);
    assert.ok(contarItemNaMochila(res.inv, id) >= 1);
  }

  const receitas = obterReceitasForja('bancada_culinaria');
  assert.equal(receitas, RECEITAS_BANCADA_CULINARIA);
  const sopa = receitas.find((r) => r.resultadoId === 'sopa_cogumelo_roxa')!;
  assert.deepEqual(
    sopa.ingredientes.map((g) => [g.itemId, g.quantidade]).sort(),
    [['amora_roxa', 1], ['cogumelo', 1], ['tigela_madeira', 1]],
  );
  assert.equal(sopa.requerMartelo, false);
  // sopa não está nas receitas manuais nem em outras estações
  assert.ok(!RECEITAS_MANUAIS.some((r) => r.resultadoId === 'sopa_cogumelo_roxa'));
  for (const est of ['mesa_artesanato', 'forja_cobre', 'forja_ferro'] as const) {
    assert.ok(!obterReceitasForja(est).some((r) => r.resultadoId === 'sopa_cogumelo_roxa'));
  }
  const inv = invCom([['tigela_madeira', 1], ['cogumelo', 1], ['amora_roxa', 1]]);
  const feito = fabricarNaForja(inv, sopa);
  assert.equal(feito.ok, true, feito.erro);
  assert.equal(contarItemNaMochila(feito.inv, 'sopa_cogumelo_roxa'), 1);
  assert.equal(contarItemNaMochila(feito.inv, 'tigela_madeira'), 0);
  assert.equal(contarItemNaMochila(feito.inv, 'cogumelo'), 0);
  assert.equal(contarItemNaMochila(feito.inv, 'amora_roxa'), 0);
  const semAmora = fabricarNaForja(invCom([['tigela_madeira', 1], ['cogumelo', 1]]), sopa);
  assert.equal(semAmora.ok, false);
});

test('Sopa de Cogumelo Roxa: buff de 300s reduz pela metade a energia de trabalho em madeira/pedra e expira', () => {
  const inv = invCom([['sopa_cogumelo_roxa', 1]]);
  const uso = consumirItemAtivo(inv, 'sopa_cogumelo_roxa');
  assert.equal(uso.consumiu, true);
  assert.ok((uso.def?.fomeAlivio ?? 0) > 0);

  let buff = ativarBuffSopaRoxa();
  assert.equal(buff.restanteSeg, 300);
  assert.equal(DURACAO_BUFF_SOPA_ROXA_SEG, 300);
  assert.equal(buffSopaRoxaAtivo(buff), true);

  assert.equal(classificarTrabalhoNodo('arvore_carvalho'), 'madeira');
  assert.equal(classificarTrabalhoNodo('arvore_nobre'), 'madeira');
  assert.equal(classificarTrabalhoNodo('rocha_grande'), 'pedra');
  assert.equal(classificarTrabalhoNodo('veio_ferro'), 'pedra');
  assert.equal(classificarTrabalhoNodo('arbusto_espinhos'), 'outro');

  const ativo = buffSopaRoxaAtivo(buff);
  assert.equal(custoEnergiaComBuffSopaRoxa(10, ativo, 'madeira'), 5);
  assert.equal(custoEnergiaComBuffSopaRoxa(10, ativo, 'pedra'), 5);
  assert.equal(custoEnergiaComBuffSopaRoxa(10, ativo, 'outro'), 10, 'não reduz energia fora de madeira/pedra');

  buff = avancarBuffSopaRoxa(buff, 1);
  assert.equal(formatarTempoBuff(buff.restanteSeg), '4:59');
  buff = avancarBuffSopaRoxa(buff, 298);
  assert.equal(buff.restanteSeg, 1);
  assert.equal(buffSopaRoxaAtivo(buff), true);
  buff = avancarBuffSopaRoxa(buff, 1);
  assert.equal(buff.restanteSeg, 0);
  assert.equal(buffSopaRoxaAtivo(buff), false);
  assert.equal(custoEnergiaComBuffSopaRoxa(10, buffSopaRoxaAtivo(buff), 'madeira'), 10);
  assert.equal(custoEnergiaComBuffSopaRoxa(10, buffSopaRoxaAtivo(BUFF_SOPA_ROXA_INATIVO), 'pedra'), 10);
});

test('arbusto sem espinho (arbusto_frutas) dá exatamente 1 amora vermelha apenas', () => {
  const consumiveis = listarConsumiveisDoCatalogo();
  assert.ok(consumiveis.includes('amora_vermelha'));
  assert.equal(CATALOGO_ITENS.amora_vermelha.nome, 'Amora vermelha');
  assert.equal(ehItemConsumivel('amora_vermelha'), true);

  const avalMao = avaliarColetaNodo('arbusto_frutas', null);
  assert.equal(avalMao.permitido, true);
  assert.equal(avalMao.danoJogador, 0);

  const dropsMao = calcularDropsColetaNodo('arbusto_frutas', null);
  assert.deepEqual(dropsMao, [{ itemId: 'amora_vermelha', quantidade: 1 }]);

  const dropsFoice = calcularDropsColetaNodo('arbusto_frutas', 'foice_ferro');
  assert.deepEqual(dropsFoice, [{ itemId: 'amora_vermelha', quantidade: 1 }]);
});

test('desequipar consumível, construção ou feitiço com mochila cheia não perde o item', () => {
  let inv = invCom([['pao', 2]]);
  inv = equiparConsumivelDaMochila(inv, 0).inv;
  inv = equiparFeiticoNaBarra(adicionarItemNaMochila(inv, 'feitico_cura', 1).inv, 0).inv;
  // Preenche todos os 10 slots da mochila com itens sem empilhamento compatível
  for (let i = 0; i < inv.mochila.length; i++) {
    inv.mochila[i] = { itemId: 'madeira', quantidade: 1 };
  }
  const semCons = desequiparConsumivel(inv, 0);
  assert.equal(semCons.consumiveisBarra[0], 'pao');
  assert.equal(obterQtdConsumivelBarra(semCons, 0), 2);
  const semFeit = desequiparFeiticoBarra(inv, 0);
  assert.equal(semFeit.feiticosBarra?.[0], 'feitico_cura');
});


