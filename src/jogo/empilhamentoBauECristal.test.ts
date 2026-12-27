import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  adicionarItemNaMochila,
  compactarPilhasEmSlots,
  criarEstadoInventarioInicial,
  transferirDaMochilaParaBau,
  transferirDoBauParaMochila,
  transferirTodosDoBauParaMochila,
  type SlotInventario,
} from './inventarioLogica';

test('transferirDoBauParaMochila soma itens do mesmo tipo no slot existente em vez de abrir novo slot', () => {
  let inv = criarEstadoInventarioInicial();
  inv = adicionarItemNaMochila(inv, 'madeira', 5).inv;
  inv = adicionarItemNaMochila(inv, 'pedra', 3).inv;
  const bau: Array<SlotInventario | null> = [
    { itemId: 'madeira', quantidade: 7 },
    { itemId: 'pedra', quantidade: 4 },
    null,
  ];

  const r1 = transferirDoBauParaMochila(inv, bau, 0);
  assert.equal(r1.transferiu, true);
  assert.equal(r1.bau[0], null);
  assert.equal(r1.inv.mochila.filter((s) => s?.itemId === 'madeira').length, 1);
  assert.equal(r1.inv.mochila.find((s) => s?.itemId === 'madeira')?.quantidade, 12);

  // Pegar todos também soma e não duplica slots
  const rTodos = transferirTodosDoBauParaMochila(r1.inv, r1.bau);
  assert.equal(rTodos.qtd, 1);
  assert.equal(rTodos.bau[1], null);
  assert.equal(rTodos.inv.mochila.filter((s) => s?.itemId === 'pedra').length, 1);
  assert.equal(rTodos.inv.mochila.find((s) => s?.itemId === 'pedra')?.quantidade, 7);
});

test('transferirDaMochilaParaBau soma itens no mesmo slot do baú e respeita limite com sobra', () => {
  let inv = criarEstadoInventarioInicial();
  inv = adicionarItemNaMochila(inv, 'madeira', 30).inv;
  const idxMad = inv.mochila.findIndex((s) => s?.itemId === 'madeira');
  const bau: Array<SlotInventario | null> = [{ itemId: 'madeira', quantidade: 80 }];

  const r = transferirDaMochilaParaBau(inv, bau, idxMad);
  assert.equal(r.transferiu, true);
  assert.equal(r.bau[0]?.quantidade, 99);
  // 19 couberam, 11 sobraram no mesmo slot da mochila
  assert.equal(r.inv.mochila[idxMad]?.quantidade, 11);
});

test('compactarPilhasEmSlots junta pilhas parciais sem mesclar itens duráveis', () => {
  const slots: Array<SlotInventario | null> = [
    { itemId: 'madeira', quantidade: 4 },
    { itemId: 'espada_ferro', quantidade: 1, durabilidade: 80 },
    { itemId: 'madeira', quantidade: 9 },
    { itemId: 'espada_ferro', quantidade: 1, durabilidade: 40 },
    { itemId: 'madeira', quantidade: 95 },
  ];
  const comp = compactarPilhasEmSlots(slots);
  assert.equal(comp[0]?.itemId, 'madeira');
  assert.equal(comp[0]?.quantidade, 99);
  assert.equal(comp[1]?.durabilidade, 80);
  assert.equal(comp[2], null);
  assert.equal(comp[3]?.durabilidade, 40);
  assert.equal(comp[4]?.itemId, 'madeira');
  assert.equal(comp[4]?.quantidade, 9);
});

test('cristal_sombrio em props.ts não cria mais a base hexagonal plana', () => {
  const src = readFileSync(new URL('../render/props.ts', import.meta.url), 'utf8');
  const ini = src.indexOf('cristal_sombrio: (() => {');
  assert.ok(ini > 0);
  const fim = src.indexOf('return {', ini);
  const bloco = src.slice(ini, fim);
  assert.equal(bloco.includes('baseGeo'), false);
  assert.equal(bloco.includes('CylinderGeometry(1.35, 1.4, 0.16, 6)'), false);
});
