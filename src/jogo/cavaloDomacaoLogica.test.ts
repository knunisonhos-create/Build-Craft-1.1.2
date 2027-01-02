import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DIAS_MACA_PARA_DOMAR,
  RECARGA_MACA_CAVALO_PCT,
  alimentarCavaloComMaca,
  colocarSelaNoCavalo,
  obterEnergiaCavalo,
  recarregarEnergiaCavaloComMaca,
  retirarSelaDoCavalo,
  type EstadoCavaloDados,
} from './cavaloDomacaoLogica';
import {
  adicionarItemNaMochila,
  criarEstadoInventarioInicial,
} from './inventarioLogica';

function criarCavaloBase(overrides: Partial<EstadoCavaloDados> = {}): EstadoCavaloDados {
  return {
    uid: 101,
    id: 'cav_1',
    x: 12,
    y: 1,
    z: 18,
    yaw: 0,
    amarrado: true,
    ancoraX: 13,
    ancoraY: 2,
    ancoraZ: 18,
    diasAlimentadoMaca: 0,
    ultimoDiaAlimentadoMaca: null,
    domado: false,
    selado: false,
    ...overrides,
  };
}

test('cavalo exige estar amarrado, ser alimentado com maçãs por 3 dias distintos e só então aceita sela', () => {
  let inv = criarEstadoInventarioInicial();
  inv = adicionarItemNaMochila(inv, 'maca_silvestre', 5).inv;
  inv = adicionarItemNaMochila(inv, 'sela', 1).inv;

  // Cavalo solto não pode iniciar doma
  const cavSolto = criarCavaloBase({ amarrado: false });
  assert.equal(alimentarCavaloComMaca(cavSolto, inv, 1).ok, false);

  let cavalo = criarCavaloBase({ amarrado: true });

  // Antes dos 3 dias não aceita sela
  assert.equal(colocarSelaNoCavalo(cavalo, inv).ok, false);

  // Dia 1
  const r1 = alimentarCavaloComMaca(cavalo, inv, 1);
  assert.equal(r1.ok, true);
  assert.equal(r1.cavalo.diasAlimentadoMaca, 1);
  assert.equal(r1.cavalo.domado, false);
  cavalo = r1.cavalo;
  inv = r1.inv;

  // Repetir no mesmo dia é bloqueado
  assert.equal(alimentarCavaloComMaca(cavalo, inv, 1).ok, false);

  // Dia 2
  const r2 = alimentarCavaloComMaca(cavalo, inv, 2);
  assert.equal(r2.ok, true);
  assert.equal(r2.cavalo.diasAlimentadoMaca, 2);
  assert.equal(r2.cavalo.domado, false);
  assert.equal(colocarSelaNoCavalo(r2.cavalo, r2.inv).ok, false);
  cavalo = r2.cavalo;
  inv = r2.inv;

  // Dia 3: doma completa
  const r3 = alimentarCavaloComMaca(cavalo, inv, 3);
  assert.equal(r3.ok, true);
  assert.equal(r3.cavalo.diasAlimentadoMaca, DIAS_MACA_PARA_DOMAR);
  assert.equal(r3.cavalo.domado, true);
  cavalo = r3.cavalo;
  inv = r3.inv;

  // Alimentar no cavalo não restaura/altera fome do jogador
  assert.equal(inv.fome, criarEstadoInventarioInicial().fome);

  // Agora pode colocar a sela e depois retirar
  const selar = colocarSelaNoCavalo(cavalo, inv);
  assert.equal(selar.ok, true);
  assert.equal(selar.cavalo.selado, true);
  assert.equal(selar.inv.mochila.some((s) => s?.itemId === 'sela'), false);

  const retirar = retirarSelaDoCavalo(selar.cavalo, selar.inv);
  assert.equal(retirar.ok, true);
  assert.equal(retirar.cavalo.selado, false);
  assert.equal(retirar.inv.mochila.some((s) => s?.itemId === 'sela'), true);
});

test('cavalo domado desmontado recarrega +20% de energia/fome por maçã sem alterar fome do jogador', () => {
  let inv = criarEstadoInventarioInicial();
  inv = adicionarItemNaMochila(inv, 'maca_silvestre', 3).inv;
  const fomeInicial = inv.fome;

  // Não domado não usa recarga de energia
  const naoDomado = criarCavaloBase({ domado: false, energia: 40 });
  assert.equal(recarregarEnergiaCavaloComMaca(naoDomado, inv).ok, false);

  let cavalo = criarCavaloBase({ domado: true, selado: true, energia: 55 });
  const r1 = recarregarEnergiaCavaloComMaca(cavalo, inv);
  assert.equal(r1.ok, true);
  assert.equal(obterEnergiaCavalo(r1.cavalo), 55 + RECARGA_MACA_CAVALO_PCT);
  assert.equal(r1.inv.fome, fomeInicial);

  cavalo = r1.cavalo;
  inv = r1.inv;

  const r2 = recarregarEnergiaCavaloComMaca(cavalo, inv);
  assert.equal(r2.ok, true);
  assert.equal(obterEnergiaCavalo(r2.cavalo), 95);

  const r3 = recarregarEnergiaCavaloComMaca(r2.cavalo, r2.inv);
  assert.equal(r3.ok, true);
  assert.equal(obterEnergiaCavalo(r3.cavalo), 100);

  // Com energia cheia (100%), não consome maçã extra
  inv = adicionarItemNaMochila(r3.inv, 'maca_silvestre', 1).inv;
  const rCheio = recarregarEnergiaCavaloComMaca(r3.cavalo, inv);
  assert.equal(rCheio.ok, false);
});
