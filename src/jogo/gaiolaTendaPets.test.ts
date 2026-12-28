import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DIAS_CARNE_PARA_DOMAR,
  ITENS_PET,
  RAIO_ATIVACAO_GAIOLA_TILES,
  alimentarAnimalNaGaiola,
  ehAnimalHostilDomavel,
  ehAnimalMedioCapturavel,
  obterPetDoAnimal,
  podeCapturarOffscreen,
  pontoNaCruzGaiola,
  sortearAnimalMedioBioma,
  type EstadoGaiolaDados,
} from './gaiolaLogica';
import {
  CATALOGO_ITENS,
  adicionarItemNaMochila,
  consumirCordaEquipadaAtiva,
  criarEstadoInventarioInicial,
  equiparItemDaMochila,
} from './inventarioLogica';
import { RECEITAS_MESA_ARTESANATO } from './recursosForjasLogica';
import { temSpritePixelArt } from '../ui/pixelArtSprites';

function criarGaiolaBase(overrides: Partial<EstadoGaiolaDados> = {}): EstadoGaiolaDados {
  return {
    id: 'gaiola_1',
    x: 10,
    y: 0,
    z: 10,
    yaw: 0,
    estado: 'aberta',
    animalTipo: null,
    diasAlimentado: 0,
    ultimoDiaAlimentado: null,
    domado: false,
    ...overrides,
  };
}

test('pontoNaCruzGaiola reconhece a cruz 3x3 e rejeita cantos diagonais', () => {
  assert.equal(pontoNaCruzGaiola(10, 10, 10, 10, 0), true);
  assert.equal(pontoNaCruzGaiola(11, 10, 10, 10, 0), true);
  assert.equal(pontoNaCruzGaiola(9, 10, 10, 10, 0), true);
  assert.equal(pontoNaCruzGaiola(10, 11, 10, 10, 0), true);
  assert.equal(pontoNaCruzGaiola(10, 9, 10, 10, 0), true);
  // Cantos da diagonal ficam fora da cruz
  assert.equal(pontoNaCruzGaiola(11.1, 11.1, 10, 10, 0), false);
  assert.equal(pontoNaCruzGaiola(8.9, 11.1, 10, 10, 0), false);
  // Fora do alcance
  assert.equal(pontoNaCruzGaiola(12, 10, 10, 10, 0), false);
});

test('podeCapturarOffscreen respeita raio de 30 tiles, proximidade mínima e direção do olhar', () => {
  // Fora do raio de 30 tiles: não calcula captura
  assert.equal(podeCapturarOffscreen(0, 0, -1, 0, RAIO_ATIVACAO_GAIOLA_TILES + 1, 0), false);
  // Muito perto (< 3.5 tiles): evita spawn na frente do jogador
  assert.equal(podeCapturarOffscreen(0, 0, -1, 0, 2, 0), false);
  // Dentro de 30 tiles mas olhando diretamente para a gaiola
  assert.equal(podeCapturarOffscreen(0, 0, 1, 0, 15, 0), false);
  // Dentro de 30 tiles e olhando para o lado oposto
  assert.equal(podeCapturarOffscreen(0, 0, -1, 0, 15, 0), true);
});

test('sortearAnimalMedioBioma retorna apenas animais médios capturáveis', () => {
  const biomas = ['planicie', 'floresta_temperada', 'pantano', 'taiga', 'deserto', 'savana'];
  for (const b of biomas) {
    for (let i = 0; i < 10; i++) {
      const tipo = sortearAnimalMedioBioma(b, 12, () => i / 10);
      assert.equal(ehAnimalMedioCapturavel(tipo), true);
    }
  }
  assert.equal(sortearAnimalMedioBioma('pantano', 12, () => 0.05), 'crocodilo');
});

test('alimentarAnimalNaGaiola doma animal hostil após 3 dias distintos de carne', () => {
  let inv = criarEstadoInventarioInicial();
  inv = adicionarItemNaMochila(inv, 'carne_crua', 5).inv;
  let gaiola = criarGaiolaBase({ estado: 'capturada', animalTipo: 'lobo' });

  // Dia 1: aceita primeira alimentação
  const r1 = alimentarAnimalNaGaiola(gaiola, inv, 1);
  assert.equal(r1.ok, true);
  assert.equal(r1.gaiola.diasAlimentado, 1);
  assert.equal(r1.gaiola.domado, false);
  gaiola = r1.gaiola;
  inv = r1.inv;

  // Mesmo dia 1: bloqueado
  const r1dup = alimentarAnimalNaGaiola(gaiola, inv, 1);
  assert.equal(r1dup.ok, false);
  assert.equal(r1dup.gaiola.diasAlimentado, 1);

  // Dia 2
  const r2 = alimentarAnimalNaGaiola(gaiola, inv, 2);
  assert.equal(r2.ok, true);
  assert.equal(r2.gaiola.diasAlimentado, 2);
  assert.equal(r2.gaiola.domado, false);
  gaiola = r2.gaiola;
  inv = r2.inv;

  // Dia 3: doma completamente
  const r3 = alimentarAnimalNaGaiola(gaiola, inv, 3);
  assert.equal(r3.ok, true);
  assert.equal(r3.gaiola.diasAlimentado, DIAS_CARNE_PARA_DOMAR);
  assert.equal(r3.gaiola.domado, true);
  assert.equal(obterPetDoAnimal(r3.gaiola.animalTipo), 'pet_lobo');
  assert.equal(ehAnimalHostilDomavel('lobo'), true);
  assert.equal(ehAnimalHostilDomavel('ovelha'), false);
});

test('alimentarAnimalNaGaiola aceita redução para 2 dias e 1 dia (Domador de Feras)', () => {
  let inv = criarEstadoInventarioInicial();
  inv = adicionarItemNaMochila(inv, 'carne_crua', 5).inv;

  const g2 = criarGaiolaBase({ estado: 'capturada', animalTipo: 'lobo' });
  const d1 = alimentarAnimalNaGaiola(g2, inv, 1, undefined, 2);
  assert.equal(d1.ok, true);
  assert.equal(d1.gaiola.domado, false);
  const d2 = alimentarAnimalNaGaiola(d1.gaiola, d1.inv, 2, undefined, 2);
  assert.equal(d2.ok, true);
  assert.equal(d2.gaiola.domado, true);

  const g1 = criarGaiolaBase({ estado: 'capturada', animalTipo: 'crocodilo' });
  const dUnico = alimentarAnimalNaGaiola(g1, d2.inv, 5, undefined, 1);
  assert.equal(dUnico.ok, true);
  assert.equal(dUnico.gaiola.diasAlimentado, 1);
  assert.equal(dUnico.gaiola.domado, true);
});

test('corda pode ser equipada nas ferramentas e consumida sem quebrar maxStack 99', () => {
  assert.equal(CATALOGO_ITENS.corda.maxStack, 99);
  let inv = criarEstadoInventarioInicial();
  inv = adicionarItemNaMochila(inv, 'corda', 3).inv;
  const slotIdx = inv.mochila.findIndex((s) => s?.itemId === 'corda');
  assert.ok(slotIdx >= 0);

  inv = equiparItemDaMochila(inv, slotIdx);
  assert.equal(inv.armasAB[inv.armaAtivaIdx], 'corda');
  assert.equal(inv.mochila[slotIdx]?.quantidade, 2);

  const cons = consumirCordaEquipadaAtiva(inv);
  assert.equal(cons.consumiu, true);
  assert.equal(cons.inv.armasAB[cons.inv.armaAtivaIdx], null);
  assert.equal(cons.inv.mochila[slotIdx]?.quantidade, 2);
});

test('slot de pet, receitas da mesa de artesanato e ícones pixel-art existem', () => {
  assert.equal(CATALOGO_ITENS.esqueleto_ajudante.slotEquip, 'pet');
  for (const petId of ITENS_PET) {
    assert.equal(CATALOGO_ITENS[petId].slotEquip, 'pet');
    assert.equal(temSpritePixelArt(petId), true, `Sprite ausente para ${petId}`);
  }
  assert.equal(temSpritePixelArt('tenda_grande'), true);
  assert.equal(temSpritePixelArt('gaiola_grande'), true);

  const receitasIds = new Set(RECEITAS_MESA_ARTESANATO.map((r) => r.resultadoId));
  assert.equal(receitasIds.has('tenda_grande'), true);
  assert.equal(receitasIds.has('gaiola_grande'), true);

  let inv = criarEstadoInventarioInicial();
  inv = adicionarItemNaMochila(inv, 'pet_lobo', 1).inv;
  const slotPet = inv.mochila.findIndex((s) => s?.itemId === 'pet_lobo');
  inv = equiparItemDaMochila(inv, slotPet);
  assert.equal(inv.equipados.pet, 'pet_lobo');
});

test('raposa capturada na gaiola pode ser domesticada em 3 dias virando pet_raposa', () => {
  assert.equal(ehAnimalMedioCapturavel('raposa'), true);
  assert.equal(ehAnimalHostilDomavel('raposa'), true);
  assert.equal(obterPetDoAnimal('raposa'), 'pet_raposa');
  assert.equal(CATALOGO_ITENS.pet_raposa.slotEquip, 'pet');
  assert.equal(temSpritePixelArt('pet_raposa'), true);

  let inv = criarEstadoInventarioInicial();
  inv = adicionarItemNaMochila(inv, 'carne_crua', 3).inv;
  let gaiola = criarGaiolaBase({ estado: 'capturada', animalTipo: 'raposa' });

  for (let dia = 1; dia <= DIAS_CARNE_PARA_DOMAR; dia++) {
    const res = alimentarAnimalNaGaiola(gaiola, inv, dia);
    assert.equal(res.ok, true);
    gaiola = res.gaiola;
    inv = res.inv;
  }

  assert.equal(gaiola.domado, true);
  assert.equal(obterPetDoAnimal(gaiola.animalTipo), 'pet_raposa');

  inv = adicionarItemNaMochila(inv, 'pet_raposa', 1).inv;
  const slotPet = inv.mochila.findIndex((s) => s?.itemId === 'pet_raposa');
  inv = equiparItemDaMochila(inv, slotPet);
  assert.equal(inv.equipados.pet, 'pet_raposa');
});

