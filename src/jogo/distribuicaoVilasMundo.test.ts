import assert from 'node:assert/strict';
import test from 'node:test';
import { LISTA_BIOMAS } from '../dados/biomas';
import {
  PALETAS_VILA_POR_BIOMA,
  obterPaletaVilaBioma,
  preencherPixelsTexturaVila,
} from '../render/vilaPaletasBioma';
import {
  MUNDO_MAX_X,
  MUNDO_MAX_Z,
  MUNDO_MIN_X,
  MUNDO_MIN_Z,
  PARAMETROS_PADRAO,
} from '../tipos';
import { TOTAL_VILAS_MUNDO, planejarVilasDistribuidasNoMundo } from './distribuicaoVilasMundo';

test('distribui 9 vilas extras (= 10 no total) bem espacadas e com nomes/IDs unicos', () => {
  const extras = planejarVilasDistribuidasNoMundo(
    { ...PARAMETROS_PADRAO, seed: 'tropico-415' },
    0,
    0,
    'floresta_temperada',
    TOTAL_VILAS_MUNDO - 1,
  );

  assert.equal(extras.length, 9);

  const ids = new Set(extras.map((v) => v.vilaId));
  assert.equal(ids.size, 9);
  assert.ok(ids.has('outra'));
  assert.ok(ids.has('vila_3'));
  assert.ok(ids.has('vila_10'));

  const nomes = new Set(extras.map((v) => v.nome));
  assert.equal(nomes.size, 9);

  const biomas = new Set(extras.map((v) => v.biomaId));
  assert.ok(biomas.size >= 6, `Esperava >= 6 biomas distintos, veio ${biomas.size}`);

  for (const v of extras) {
    assert.ok(v.mundoX >= MUNDO_MIN_X && v.mundoX <= MUNDO_MAX_X);
    assert.ok(v.mundoZ >= MUNDO_MIN_Z && v.mundoZ <= MUNDO_MAX_Z);
    assert.ok(Math.hypot(v.mundoX, v.mundoZ) >= 700, `${v.vilaId} ficou perto demais do spawn`);
  }

  // Distancia minima entre qualquer par de vilas extras
  for (let i = 0; i < extras.length; i++) {
    for (let j = i + 1; j < extras.length; j++) {
      const d = Math.hypot(extras[i].mundoX - extras[j].mundoX, extras[i].mundoZ - extras[j].mundoZ);
      assert.ok(d >= 500, `Par ${extras[i].vilaId}/${extras[j].vilaId} muito proximo: ${d.toFixed(0)}`);
    }
  }
});

test('cobre todos os 23 biomas com paletas proprias de parede e telhado', () => {
  for (const b of LISTA_BIOMAS) {
    assert.ok(PALETAS_VILA_POR_BIOMA[b.id], `Falta paleta arquitetonica para o bioma ${b.id}`);
    const pal = obterPaletaVilaBioma(b.id);
    assert.equal(pal.biomaId, b.id);
    assert.match(pal.corMapa, /^#[0-9a-fA-F]{6}$/);
  }

  const deserto = obterPaletaVilaBioma('deserto');
  const geleira = obterPaletaVilaBioma('geleira');
  const vulcanico = obterPaletaVilaBioma('terras_vulcanicas');
  const bambu = obterPaletaVilaBioma('floresta_bambu');

  assert.notEqual(deserto.paredePadrao, geleira.paredePadrao);
  assert.notEqual(vulcanico.telhadoPadrao, bambu.telhadoPadrao);
  assert.notEqual(deserto.corMapa, geleira.corMapa);
  assert.notEqual(vulcanico.corMapa, bambu.corMapa);

  // Verifica geracao de textura RGBA para um par de biomas distintos
  const bufA = new Uint8ClampedArray(32 * 32 * 4);
  const bufB = new Uint8ClampedArray(32 * 32 * 4);
  preencherPixelsTexturaVila(bufA, 32, deserto.parede, deserto.paredeVar, deserto.paredePadrao, 1);
  preencherPixelsTexturaVila(bufB, 32, geleira.parede, geleira.paredeVar, geleira.paredePadrao, 1);
  assert.notDeepEqual(Array.from(bufA.slice(0, 64)), Array.from(bufB.slice(0, 64)));
});
