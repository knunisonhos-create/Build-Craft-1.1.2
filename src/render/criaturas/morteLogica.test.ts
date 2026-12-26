import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOGO_ITENS } from '../../jogo/inventarioLogica';
import {
  DURACAO_QUEDA_MORTE_SEG,
  DURACAO_TOTAL_MORTE_SEG,
  POSTURA_POR_CRIATURA,
  TEMPO_CAIDO_ANTES_EXPLOSAO_SEG,
  calcularPoseMorte,
  obterPosturaCriatura,
} from './morteLogica';
import { CATALOGO_CRIATURAS, type TipoCriatura } from './catalogo';

test('todas as criaturas possuem classificação explícita entre bípede e quadrúpede', () => {
  const tipos = Object.keys(CATALOGO_CRIATURAS) as TipoCriatura[];
  assert.ok(tipos.length >= 29);
  for (const tipo of tipos) {
    const p = POSTURA_POR_CRIATURA[tipo];
    assert.ok(p === 'bipede' || p === 'quadrupede', `postura ausente para ${tipo}`);
  }
  // Amostras chave
  for (const bip of ['aldeao', 'aldea', 'guarda', 'goblin', 'esqueleto', 'troll', 'lobisomem_bipe', 'galinha', 'pombo', 'harpia'] as const) {
    assert.equal(obterPosturaCriatura(bip), 'bipede');
  }
  for (const quad of ['vaca', 'ovelha', 'cavalo', 'coelho', 'raposa', 'lobo', 'javali', 'crocodilo', 'lobisomem_quad'] as const) {
    assert.equal(obterPosturaCriatura(quad), 'quadrupede');
  }
});

test('bípedes caem para frente, ficam 2 segundos caídos e depois explodem', () => {
  const inicio = calcularPoseMorte(0, 'bipede', 1, 0.45);
  assert.equal(inicio.rotX, 0);
  assert.equal(inicio.rotZ, 0);
  assert.equal(inicio.prontoParaExplodir, false);

  const caido = calcularPoseMorte(DURACAO_QUEDA_MORTE_SEG, 'bipede', 1, 0.45);
  assert.ok(Math.abs(caido.rotX - Math.PI * 0.5) < 0.01);
  assert.equal(caido.rotZ, 0);
  assert.ok(caido.offsetY > 0.1);
  assert.equal(caido.prontoParaExplodir, false);

  const quaseExplodindo = calcularPoseMorte(DURACAO_QUEDA_MORTE_SEG + TEMPO_CAIDO_ANTES_EXPLOSAO_SEG - 0.1, 'bipede', 1, 0.45);
  assert.equal(quaseExplodindo.emAvisoExplosao, true);
  assert.equal(quaseExplodindo.prontoParaExplodir, false);

  const explosao = calcularPoseMorte(DURACAO_TOTAL_MORTE_SEG, 'bipede', 1, 0.45);
  assert.equal(explosao.prontoParaExplodir, true);
  assert.equal(TEMPO_CAIDO_ANTES_EXPLOSAO_SEG, 2.0);
});

test('quadrúpedes caem de lado, ficam 2 segundos caídos e depois explodem', () => {
  const esq = calcularPoseMorte(DURACAO_QUEDA_MORTE_SEG, 'quadrupede', 1, 0.5);
  assert.equal(esq.rotX, 0);
  assert.ok(Math.abs(esq.rotZ - Math.PI * 0.5) < 0.01);
  assert.ok(esq.offsetY > 0.1);
  assert.equal(esq.prontoParaExplodir, false);

  const dir = calcularPoseMorte(DURACAO_QUEDA_MORTE_SEG, 'quadrupede', -1, 0.5);
  assert.equal(dir.rotX, 0);
  assert.ok(Math.abs(dir.rotZ + Math.PI * 0.5) < 0.01);

  const explosao = calcularPoseMorte(DURACAO_TOTAL_MORTE_SEG + 0.05, 'quadrupede', -1, 0.5);
  assert.equal(explosao.prontoParaExplodir, true);
});

test('martelo simples é descrito como martelo de pedra rústico e não de ferro', () => {
  const martelo = CATALOGO_ITENS.martelo_pedra;
  assert.equal(martelo.nome, 'Martelo simples');
  assert.match((martelo.material ?? '').toLowerCase(), /pedra/);
  assert.doesNotMatch((martelo.material ?? '').toLowerCase(), /ferro/);
  assert.match(martelo.descricao.toLowerCase(), /pedra r[uú]stic/);
  assert.doesNotMatch(martelo.descricao.toLowerCase(), /ferro/);
});
