import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gerarChunk } from '../gen/geracao';
import { PARAMETROS_PADRAO, TAMANHO_CHUNK } from '../tipos';
import { temSpritePixelArt } from '../ui/pixelArtSprites';
import { comprarItemLoja } from './iaVilaLogica';
import { fabricarNaForja, obterReceitasForja } from './recursosForjasLogica';
import {
  CATALOGO_ITENS,
  RECEITAS_MANUAIS,
  adicionarItemNaMochila,
  alternarArmaAB,
  calcularCapacidadeMochila,
  contarItemNaMochila,
  criarEstadoInventarioInicial,
  equiparItemDaMochila,
  fabricarReceitaManual,
  obterQtdConsumivelBarra,
  receitasCriacaoDaSubAba,
  type TipoItemId,
} from './inventarioLogica';
import { RECEITAS_MESA_ARTESANATO } from './recursosForjasLogica';
import {
  DURACAO_TOCHA_SEG,
  TOCHA_INATIVA,
  alternarTochaMaoEsquerda,
  avancarTocha,
  equiparTochaDaMochila,
  tochaIluminando,
} from './tochaLogica';

function invCom(itens: Array<[TipoItemId, number]>) {
  let inv = criarEstadoInventarioInicial();
  for (const [id, q] of itens) inv = adicionarItemNaMochila(inv, id, q).inv;
  return inv;
}

test('arbustos de espinhos com amoras roxas nascem na floresta tropical com densidade encontrável', () => {
  for (const seed of ['abc', 'adenilson']) {
    let tilesTrop = 0;
    let espinhos = 0;
    for (let cz = -12; cz < 12; cz++) {
      for (let cx = -12; cx < 12; cx++) {
        const res = gerarChunk(cx, cz, seed, 1, { ...PARAMETROS_PADRAO, seed });
        const d = res.dados;
        for (let i = 0; i < TAMANHO_CHUNK * TAMANHO_CHUNK; i++) if (d.bioma[i] === 1) tilesTrop++;
        for (const lote of res.lotesProps ?? []) {
          if (lote.tipo !== 'arbusto_espinhos') continue;
          for (let k = 0; k < lote.quantidade; k++) {
            const o = k * 9;
            const lx = Math.min(TAMANHO_CHUNK - 1, Math.max(0, Math.floor(lote.dados[o]) - cx * TAMANHO_CHUNK));
            const lz = Math.min(TAMANHO_CHUNK - 1, Math.max(0, Math.floor(lote.dados[o + 2]) - cz * TAMANHO_CHUNK));
            if (d.bioma[lz * TAMANHO_CHUNK + lx] === 1) espinhos++;
          }
        }
      }
    }
    if (tilesTrop < 500) continue;
    assert.ok(espinhos > 0, `seed ${seed}: deve haver arbustos de espinhos na floresta tropical`);
    const tilesPorArbusto = tilesTrop / espinhos;
    assert.ok(
      tilesPorArbusto <= 300,
      `seed ${seed}: arbustos raros demais na floresta tropical (1 a cada ${tilesPorArbusto.toFixed(0)} tiles)`,
    );
  }
});

test('jogador começa sem flechas e a flecha simples é feita só com madeira na sub-aba Equipamentos', () => {
  const inv0 = criarEstadoInventarioInicial();
  assert.equal(contarItemNaMochila(inv0, 'flecha'), 0);
  assert.equal(inv0.consumiveisBarra[0], 'pao');
  assert.equal(obterQtdConsumivelBarra(inv0, 0), 3, 'os 3 pães iniciais continuam equipados no atalho');
  assert.equal(contarItemNaMochila(inv0, 'pao'), 0, 'pão equipado no atalho não ocupa espaço na mochila');

  const receita = RECEITAS_MANUAIS.find((r) => r.id === 'flecha_simples');
  assert.ok(receita, 'receita manual da flecha simples');
  assert.equal(receita!.resultadoId, 'flecha');
  assert.deepEqual(receita!.ingredientes, [{ itemId: 'madeira', quantidade: 1 }]);
  assert.equal(receita!.equipamentoNecessario, undefined);
  assert.ok(receitasCriacaoDaSubAba('equipamentos').some((r) => r.id === 'flecha_simples'));

  const feito = fabricarReceitaManual(invCom([['madeira', 1]]), receita!);
  assert.equal(feito.ok, true);
  assert.ok(contarItemNaMochila(feito.inv, 'flecha') >= 4);
  assert.equal(contarItemNaMochila(feito.inv, 'madeira'), 0);

  const mesa = RECEITAS_MESA_ARTESANATO.find((r) => r.resultadoId === 'flecha');
  assert.ok(mesa);
  assert.ok(mesa!.ingredientes.every((i) => i.itemId === 'madeira'), 'mesa também faz flechas só com madeira');
});

test('Tocha Improvisada: receita madeira + seiva + corda em Equipamentos, mão esquerda, 300 s e convive com a arma', () => {
  const receita = RECEITAS_MANUAIS.find((r) => r.resultadoId === 'tocha_improvisada');
  assert.ok(receita);
  assert.deepEqual(
    receita!.ingredientes.map((i) => [i.itemId, i.quantidade]).sort(),
    [['corda', 1], ['madeira', 1], ['resina', 1]].sort(),
  );
  assert.ok(receitasCriacaoDaSubAba('equipamentos').some((r) => r.resultadoId === 'tocha_improvisada'));
  assert.equal(CATALOGO_ITENS.tocha_improvisada.nome, 'Tocha Improvisada');
  assert.equal(temSpritePixelArt('tocha_improvisada'), true);

  const feito = fabricarReceitaManual(invCom([['madeira', 1], ['resina', 1], ['corda', 1]]), receita!);
  assert.equal(feito.ok, true);
  assert.equal(contarItemNaMochila(feito.inv, 'tocha_improvisada'), 1);

  assert.equal(DURACAO_TOCHA_SEG, 300);
  let inv = adicionarItemNaMochila(feito.inv, 'machado_pedra', 1).inv;
  const idxMachado = inv.mochila.findIndex((s) => s?.itemId === 'machado_pedra');
  inv = equiparItemDaMochila(inv, idxMachado);
  const armaAntes = inv.equipados.arma;
  assert.equal(armaAntes, 'machado_pedra');

  const eqSemPederneira = equiparTochaDaMochila(TOCHA_INATIVA, inv);
  assert.equal(eqSemPederneira.ok, false, 'sem pederneira não pode acender a tocha');
  assert.equal(contarItemNaMochila(eqSemPederneira.inv, 'tocha_improvisada'), 1);

  inv = adicionarItemNaMochila(inv, 'pederneira_pedra', 1).inv;
  const eq = equiparTochaDaMochila(TOCHA_INATIVA, inv);
  assert.equal(eq.ok, true);
  assert.equal(eq.estado.restanteSeg, 300);
  assert.equal(tochaIluminando(eq.estado), true);
  assert.equal(contarItemNaMochila(eq.inv, 'tocha_improvisada'), 0);
  assert.equal(contarItemNaMochila(eq.inv, 'pederneira_pedra'), 1, 'pederneira não é consumida');
  assert.equal(eq.inv.equipados.arma, 'machado_pedra', 'equipar a tocha não tira a arma da mão direita');

  // Trocar arma A/B e usar ferramentas não apaga a tocha (estado separado do inventário)
  const trocado = alternarArmaAB(eq.inv);
  assert.ok(trocado);
  let t = eq.estado;
  t = avancarTocha(t, 1).estado;
  assert.ok(Math.abs(t.restanteSeg - 299) < 1e-6);

  // Apagar/acender guarda o tempo restante
  const apagada = alternarTochaMaoEsquerda(t);
  assert.equal(apagada.acesa, false);
  assert.equal(tochaIluminando(apagada), false);
  assert.equal(avancarTocha(apagada, 50).estado.restanteSeg, apagada.restanteSeg);
  const reacesa = alternarTochaMaoEsquerda(apagada);
  assert.equal(tochaIluminando(reacesa), true);

  const quase = avancarTocha(reacesa, 298);
  assert.equal(quase.apagou, false);
  const fim = avancarTocha(quase.estado, 2);
  assert.equal(fim.apagou, true);
  assert.deepEqual(fim.estado, TOCHA_INATIVA);

  // Nova tocha começa de novo em 5:00
  const outra = equiparTochaDaMochila(fim.estado, adicionarItemNaMochila(eq.inv, 'tocha_improvisada', 1).inv);
  assert.equal(outra.estado.restanteSeg, 300);
});

test('Bolsa de Couro (3 couros) e Bolsa da Loja permitem até 15 slots no total, sem somar +15', () => {
  // A Bolsa de Couro NÃO fica no menu de criação simples: só é feita na Mesa de Artesanato.
  assert.equal(RECEITAS_MANUAIS.some((r) => r.resultadoId === 'bolsa_couro'), false, 'bolsa_couro fora da criação manual');
  assert.equal(RECEITAS_MANUAIS.some((r) => (r.resultadoId as string) === 'bolsa_simples'), false);
  for (const sub of ['equipamentos', 'construcao', 'fabricacao'] as const) {
    assert.equal(receitasCriacaoDaSubAba(sub).some((r) => r.resultadoId === 'bolsa_couro'), false, sub);
  }
  const mesa = obterReceitasForja('mesa_artesanato').find((r) => r.resultadoId === 'bolsa_couro');
  assert.ok(mesa, 'bolsa de couro fabricável na mesa de artesanato');
  assert.deepEqual(mesa!.ingredientes, [{ itemId: 'couro', quantidade: 3 }]);
  assert.equal(temSpritePixelArt('bolsa_couro'), true);

  const feito = fabricarNaForja(invCom([['couro', 3]]), mesa!);
  assert.equal(feito.ok, true);
  const idx = feito.inv.mochila.findIndex((s) => s?.itemId === 'bolsa_couro');
  const eqCouro = equiparItemDaMochila(feito.inv, idx);
  assert.equal(calcularCapacidadeMochila(eqCouro).slotsMax, 15);
  assert.equal(eqCouro.mochila.length, 15);

  let inv = invCom([['bolsa_mercador_15', 1]]);
  const idxLoja = inv.mochila.findIndex((s) => s?.itemId === 'bolsa_mercador_15');
  inv = equiparItemDaMochila(inv, idxLoja);
  assert.equal(calcularCapacidadeMochila(inv).slotsMax, 18);

  // Trocar bolsa de 18 pela bolsa de fibra (13) ou couro (15) usa o valor da nova bolsa (sem acumular)
  const comFibra = adicionarItemNaMochila(inv, 'bolsa_fibra', 1).inv;
  const idxF = comFibra.mochila.findIndex((s) => s?.itemId === 'bolsa_fibra');
  const eqFibra = equiparItemDaMochila(comFibra, idxF);
  assert.equal(calcularCapacidadeMochila(eqFibra).slotsMax, 13);

  const comCouro = adicionarItemNaMochila(inv, 'bolsa_couro', 1).inv;
  const idxC = comCouro.mochila.findIndex((s) => s?.itemId === 'bolsa_couro');
  const trocada = equiparItemDaMochila(comCouro, idxC);
  assert.equal(calcularCapacidadeMochila(trocada).slotsMax, 15);

  assert.equal(calcularCapacidadeMochila(criarEstadoInventarioInicial()).slotsMax, 10);

  assert.match(CATALOGO_ITENS.bolsa_fibra.descricao, /até 13 slots/);
  assert.match(CATALOGO_ITENS.bolsa_couro.descricao, /até 15 slots/);
  assert.match(CATALOGO_ITENS.bolsa_mercador_15.descricao, /até 18 slots/);
  const loja = readFileSync(new URL('../ui/MenuLojaVila.tsx', import.meta.url), 'utf8');
  assert.ok(loja.includes('Já liberada (até 18 slots)'));

  // Loja não vende a bolsa para quem já tem 18 slots
  let rico = adicionarItemNaMochila(inv, 'moeda', 200).inv;
  const compra = comprarItemLoja(rico, 'loja_bolsa_15');
  assert.equal(compra.sucesso, false);
  rico = compra.inventario;
  assert.ok(rico);
});

test('janela do inventário tem tamanho máximo fixo e o card de detalhes tem altura fixa com rolagem', () => {
  const src = readFileSync(new URL('../ui/MenuInventario.tsx', import.meta.url), 'utf8');
  assert.ok(src.includes('h-[min(92vh,760px)] w-[min(97vw,1280px)]'));
  assert.ok(!src.includes('max-w-5xl max-h-[92vh] overflow-y-auto'));
  assert.ok(src.includes('data-card-detalhes="altura-fixa"'));
  assert.ok(/data-card-detalhes="altura-fixa"[^>]*h-\[210px\][^>]*overflow-y-auto/.test(src));
});
