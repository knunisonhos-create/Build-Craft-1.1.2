import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  RAIO_CHUNKS_MAX,
  RAIO_CHUNKS_MIN,
  RAIO_CHUNKS_PADRAO,
  RAIO_PRE_MODELO_MAX,
  RAIO_PRE_MODELO_MIN,
  RAIO_PRE_MODELO_PADRAO,
  calcularRaioPequenosEColetaveisChunks,
  limitarRaioChunks,
  limitarRaioPreModeloChunks,
} from './otimizacaoDinamicaLogica';
import { quadHorizonteCobertoPorChunk } from './horizonteLogica';

describe('Limites de alcance de chunks e distância de arbustos/coletáveis/frutos', () => {
  it('limita o raio configurado dentro do intervalo permitido até 25 chunks', () => {
    assert.equal(RAIO_CHUNKS_MAX, 25);
    assert.equal(RAIO_CHUNKS_PADRAO, 10);
    assert.equal(limitarRaioChunks(10), 10);
    assert.equal(limitarRaioChunks(25), 25);
    assert.equal(limitarRaioChunks(1), RAIO_CHUNKS_MIN);
    assert.equal(limitarRaioChunks(30), RAIO_CHUNKS_MAX);
    assert.equal(limitarRaioChunks(Number.NaN), RAIO_CHUNKS_PADRAO);
    assert.equal(RAIO_PRE_MODELO_PADRAO, 6);
    assert.equal(limitarRaioPreModeloChunks(6), 6);
    assert.equal(limitarRaioPreModeloChunks(0), RAIO_PRE_MODELO_MIN);
    assert.equal(limitarRaioPreModeloChunks(40), RAIO_PRE_MODELO_MAX);
    assert.equal(limitarRaioPreModeloChunks(Number.NaN), RAIO_PRE_MODELO_PADRAO);
  });

  it('calcula a distância de arbustos, coletáveis e frutos como metade dos chunks (ou 0 em voo)', () => {
    assert.equal(calcularRaioPequenosEColetaveisChunks(25, false), 12.5);
    assert.equal(calcularRaioPequenosEColetaveisChunks(10, false), 5);
    assert.equal(calcularRaioPequenosEColetaveisChunks(8, false), 4);
    assert.equal(calcularRaioPequenosEColetaveisChunks(6, false), 3);
    assert.equal(calcularRaioPequenosEColetaveisChunks(4, false), 2);
    assert.equal(calcularRaioPequenosEColetaveisChunks(25, true), 0);
  });

  it('permite que o horizonte pré-renderizado cubra quads externos com raio mínimo de 4 chunks', () => {
    const cobertoDist7 = quadHorizonteCobertoPorChunk(7, 0, 0, 0, 4, true, false);
    assert.equal(cobertoDist7, false);

    const cobertoDist3 = quadHorizonteCobertoPorChunk(3, 0, 0, 0, 4, true, false);
    assert.equal(cobertoDist3, true);
  });
});
