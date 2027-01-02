import assert from 'node:assert/strict';
import test from 'node:test';
import { VEL_MOV_CORRER } from '../combateLogica';
import { CATALOGO_CRIATURAS } from './catalogo';

test('lobisomens perseguem o jogador 3x mais rápido que a velocidade base anterior e mais rápido que o sprint do jogador', () => {
  const quad = CATALOGO_CRIATURAS.lobisomem_quad;
  const bipe = CATALOGO_CRIATURAS.lobisomem_bipe;

  assert.equal(quad.velocidadePerseguicao, 12.0);
  assert.equal(bipe.velocidadePerseguicao, 11.1);
  assert.ok(quad.velocidadePerseguicao > VEL_MOV_CORRER);
  assert.ok(bipe.velocidadePerseguicao > VEL_MOV_CORRER);
});
