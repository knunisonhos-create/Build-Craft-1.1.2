import test from 'node:test';
import assert from 'node:assert/strict';
import {
  obterInfoNodoColeta,
  avaliarColetaNodo,
  calcularDropsColetaNodo,
  nodoReaparece,
} from './recursosForjasLogica';

test('coleta manual de pedra, erva medicinal e junco ao redor da vila funciona perfeitamente', () => {
  for (const tipo of ['pedra', 'erva_medicinal', 'junco'] as const) {
    const info = obterInfoNodoColeta(tipo);
    assert.ok(info !== null);
    assert.equal(info.tierMinimo, 0);
    assert.equal(info.ferramentaEsperada, 'qualquer');

    const aval = avaliarColetaNodo(tipo, null);
    assert.equal(aval.permitido, true);
    assert.equal(aval.danoJogador, 0);

    const drops = calcularDropsColetaNodo(tipo, null, 0.5);
    assert.ok(drops.length > 0);
  }

  assert.equal(nodoReaparece('pedra'), false);
  assert.equal(nodoReaparece('erva_medicinal'), false);
  assert.equal(nodoReaparece('junco'), false);
});
