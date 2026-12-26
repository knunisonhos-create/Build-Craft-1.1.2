import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  adicionarItemNaMochila,
  criarEstadoInventarioInicial,
  equiparConstrucaoDaMochila,
  equiparItemDaMochila,
  verificarPodeDesequipar,
} from './inventarioLogica';
import { equiparConsumivelDaMochila } from './culinariaLogica';

test('verificarPodeDesequipar valida espaço na mochila para equipamentos, armas, consumíveis e construção', () => {
  let inv = criarEstadoInventarioInicial();
  inv = adicionarItemNaMochila(inv, 'elmo_couro', 1).inv;
  inv = equiparItemDaMochila(inv, inv.mochila.findIndex((s) => s?.itemId === 'elmo_couro'));
  inv = adicionarItemNaMochila(inv, 'machado_pedra', 1).inv;
  inv = equiparItemDaMochila(inv, inv.mochila.findIndex((s) => s?.itemId === 'machado_pedra'));
  inv = adicionarItemNaMochila(inv, 'amora_vermelha', 2).inv;
  const eqCons = equiparConsumivelDaMochila(inv, inv.mochila.findIndex((s) => s?.itemId === 'amora_vermelha'));
  inv = eqCons.inv;
  const consIdx = (eqCons.slot ?? 0) as 0 | 1 | 2 | 3;
  inv = adicionarItemNaMochila(inv, 'fogueira', 1).inv;
  const eqConst = equiparConstrucaoDaMochila(inv, inv.mochila.findIndex((s) => s?.itemId === 'fogueira'));
  inv = eqConst.inv;
  const constIdx = (eqConst.slot ?? 0) as 0 | 1 | 2 | 3 | 4;

  // Com espaço livre na mochila, todos podem ser desequipados
  assert.equal(verificarPodeDesequipar(inv, { tipo: 'equip', slot: 'elmo' }).pode, true);
  assert.equal(verificarPodeDesequipar(inv, { tipo: 'arma', idx: 0 }).pode, true);
  assert.equal(verificarPodeDesequipar(inv, { tipo: 'consumivel', idx: consIdx }).pode, true);
  assert.equal(verificarPodeDesequipar(inv, { tipo: 'construcao', idx: constIdx }).pode, true);

  // Lotar todos os slots com itens não empilháveis entre si (pedra cheia)
  const mochilaCheia = inv.mochila.map(() => ({ itemId: 'pedra' as const, quantidade: 99 }));
  const invCheio = { ...inv, mochila: mochilaCheia };
  assert.equal(verificarPodeDesequipar(invCheio, { tipo: 'equip', slot: 'elmo' }).pode, false);
  assert.equal(verificarPodeDesequipar(invCheio, { tipo: 'arma', idx: 0 }).pode, false);
  assert.equal(verificarPodeDesequipar(invCheio, { tipo: 'consumivel', idx: consIdx }).pode, false);
  assert.equal(verificarPodeDesequipar(invCheio, { tipo: 'construcao', idx: constIdx }).pode, false);

  // Consumível pode desequipar mesmo sem slot vazio se houver pilha parcial com espaço
  const mochilaComPilha: typeof inv.mochila = mochilaCheia.slice();
  mochilaComPilha[0] = { itemId: 'amora_vermelha', quantidade: 1 };
  const invPilha = { ...inv, mochila: mochilaComPilha };
  assert.equal(verificarPodeDesequipar(invPilha, { tipo: 'consumivel', idx: consIdx }).pode, true);
});

test('MenuInventario posiciona Mochila, Braço esq., Arma 1 e Arma 2 à esquerda do modelo 3D', () => {
  const src = readFileSync(new URL('../ui/MenuInventario.tsx', import.meta.url), 'utf8');
  const idxColEsq = src.indexOf('data-slots-esquerda-modelo="4"');
  const idxModelo = src.indexOf('<PreviaPersonagem3D');
  assert.ok(idxColEsq > 0, 'coluna esquerda dos 4 slots não encontrada');
  assert.ok(idxModelo > idxColEsq, 'coluna dos 4 slots deve vir antes do modelo 3D');

  const trecho = src.slice(idxColEsq, idxModelo);
  const iMochila = trecho.indexOf('label="Mochila"');
  const iBraco = trecho.indexOf('label="Braço esq."');
  const iArma1 = trecho.indexOf('label="Arma 1"');
  const iArma2 = trecho.indexOf('label="Arma 2"');
  assert.ok(iMochila > 0 && iBraco > iMochila && iArma1 > iBraco && iArma2 > iArma1);
  assert.ok(src.includes('Desequipar'));
  assert.ok(src.includes('verificarPodeDesequipar'));
});
