import assert from 'node:assert/strict';
import test from 'node:test';
import {
  adicionarItemNaMochila,
  criarEstadoInventarioInicial,
} from './inventarioLogica';
import { calcularValorVendaItem, contarMoedas } from './iaVilaLogica';
import {
  VALOR_VENDA_SEMENTE_AGRICULTOR,
  venderSementeAgricultor,
} from './plantacaoVilaLogica';
import { montarCatalogoLojaCidade } from './lojaVilaEconomia';

test('semente vale 1 moeda na loja, 5 moedas com agricultores e não é vendida pela loja da cidade', () => {
  assert.equal(calcularValorVendaItem('semente'), 1);
  assert.equal(VALOR_VENDA_SEMENTE_AGRICULTOR, 5);

  const catCidade = montarCatalogoLojaCidade();
  assert.equal(catCidade.some((o) => o.itemId === 'semente'), false);

  let inv = criarEstadoInventarioInicial();
  inv = adicionarItemNaMochila(inv, 'semente', 4).inv;
  const venda = venderSementeAgricultor(inv, 3);
  assert.equal(venda.sucesso, true);
  assert.equal(venda.moedasRecebidas, 15);
  assert.equal(contarMoedas(venda.inventario), 15);
});
