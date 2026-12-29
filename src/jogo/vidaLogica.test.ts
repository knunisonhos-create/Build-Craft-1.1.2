import assert from 'node:assert/strict';
import test from 'node:test';
import {
  type EstadoVida,
  aplicarDanoVida,
  calcularVidaTotal,
  contarCoracoesVivos,
  criarEstadoVidaInicial,
  curarVidaEstado,
  INTERVALO_REGEN_VIDA_SEG,
  ATRASO_REGEN_VIDA_APOS_DANO_SEG,
  regenerarVidaSegundo,
  restaurarUmCoracao,
} from './vidaLogica';

test('inicia com 4 corações cheios (bloco único de 40 pontos)', () => {
  const s = criarEstadoVidaInicial();
  assert.deepEqual(s.coracoes, [10, 10, 10, 10]);
  assert.deepEqual(s.explodido, [false, false, false, false]);
  assert.equal(s.morto, false);
  assert.equal(calcularVidaTotal(s), 40);
  assert.equal(contarCoracoesVivos(s), 4);
});

function passarSegundos(s: EstadoVida, n: number): EstadoVida {
  for (let i = 0; i < n; i++) s = regenerarVidaSegundo(s);
  return s;
}

test('dano menor que 10 desconta do bloco de 40 e regenera devagar (1 px a cada 4 s após 6 s sem dano)', () => {
  let s = criarEstadoVidaInicial();
  s = aplicarDanoVida(s, 4, 'slime');
  assert.deepEqual(s.coracoes, [10, 10, 10, 6]);
  assert.deepEqual(s.explodido, [false, false, false, false]);

  s = passarSegundos(s, 8);
  assert.deepEqual(s.coracoes, [10, 10, 10, 6]);
  s = regenerarVidaSegundo(s);
  assert.deepEqual(s.coracoes, [10, 10, 10, 7]);
  s = passarSegundos(s, 12);
  assert.deepEqual(s.coracoes, [10, 10, 10, 10]);
  s = regenerarVidaSegundo(s);
  assert.deepEqual(s.coracoes, [10, 10, 10, 10]);
});

test('a cada 10 pontos perdidos 1 coração explode permanentemente e não regenera passivamente', () => {
  let s = criarEstadoVidaInicial();
  s = aplicarDanoVida(s, 6, 'lobo');
  assert.deepEqual(s.coracoes, [10, 10, 10, 4]);
  s = aplicarDanoVida(s, 4, 'lobo');
  assert.deepEqual(s.coracoes, [10, 10, 10, 0]);
  assert.deepEqual(s.explodido, [false, false, false, true]);
  assert.equal(s.explosoes.length, 1);
  assert.equal(s.explosoes[0].indice, 3);

  s = regenerarVidaSegundo(s);
  assert.deepEqual(s.coracoes, [10, 10, 10, 0]);
  assert.equal(contarCoracoesVivos(s), 3);
});

test('golpe único de 25 de dano no bloco de 40 perde 2 corações e meio (2 explodidos e 1 pela metade)', () => {
  let s = criarEstadoVidaInicial();
  s = aplicarDanoVida(s, 25, 'troll');
  assert.equal(calcularVidaTotal(s), 15);
  assert.deepEqual(s.coracoes, [10, 5, 0, 0]);
  assert.deepEqual(s.explodido, [false, false, true, true]);
  assert.equal(s.explosoes.length, 2);
  assert.deepEqual(s.explosoes.map((e) => e.indice), [3, 2]);
  assert.equal(contarCoracoesVivos(s), 2);

  // Dormir restaura 1 coração (+10 pontos, mantendo continuidade)
  s = restaurarUmCoracao(s);
  assert.equal(calcularVidaTotal(s), 25);
  assert.deepEqual(s.coracoes, [10, 10, 5, 0]);
  assert.deepEqual(s.explodido, [false, false, false, true]);
});

test('golpes acima de 10 descontam o valor exato no bloco de 40 e explodem corações conforme os limites de 10', () => {
  let s = criarEstadoVidaInicial();
  s = aplicarDanoVida(s, 12, 'monstro_neves');
  assert.equal(calcularVidaTotal(s), 28);
  assert.deepEqual(s.coracoes, [10, 10, 8, 0]);
  assert.deepEqual(s.explodido, [false, false, false, true]);
  assert.equal(s.explosoes[0].indice, 3);

  s = aplicarDanoVida(s, 15, 'lobisomem');
  assert.equal(calcularVidaTotal(s), 13);
  assert.deepEqual(s.coracoes, [10, 3, 0, 0]);
  assert.deepEqual(s.explodido, [false, false, true, true]);
  assert.equal(s.explosoes[0].indice, 2);

  // Cura ativa respeita o teto não explodido (20)
  s = curarVidaEstado(s, 20);
  assert.equal(calcularVidaTotal(s), 20);
  assert.deepEqual(s.coracoes, [10, 10, 0, 0]);
});

test('perder os 40 pontos mata o jogador', () => {
  let s = criarEstadoVidaInicial();
  s = aplicarDanoVida(s, 40, 'lobisomem');
  assert.equal(s.morto, true);
  assert.equal(contarCoracoesVivos(s), 0);
  assert.equal(calcularVidaTotal(s), 0);
});

test('dano pequeno que ultrapassa o coração ativo explode e transborda para o próximo à esquerda', () => {
  let s = criarEstadoVidaInicial();
  s = aplicarDanoVida(s, 8, 'javali');
  assert.deepEqual(s.coracoes, [10, 10, 10, 2]);
  s = aplicarDanoVida(s, 5, 'javali');
  assert.deepEqual(s.coracoes, [10, 10, 7, 0]);
  assert.deepEqual(s.explodido, [false, false, false, true]);
  s = passarSegundos(s, 9);
  assert.deepEqual(s.coracoes, [10, 10, 8, 0]);
});

test('regeneração de vida lenta: taxa nova é 4x mais lenta e respeita o atraso pós-dano', () => {
  assert.equal(INTERVALO_REGEN_VIDA_SEG, 4);
  assert.equal(ATRASO_REGEN_VIDA_APOS_DANO_SEG, 6);

  let s = aplicarDanoVida(criarEstadoVidaInicial(), 3, 'lobo');
  assert.equal(calcularVidaTotal(s), 37);

  // Durante o atraso (6 s) nada regenera
  s = passarSegundos(s, ATRASO_REGEN_VIDA_APOS_DANO_SEG);
  assert.equal(calcularVidaTotal(s), 37);

  // Depois, +1 pixel a cada 4 s (1º pixel 9 s após o dano)
  s = passarSegundos(s, INTERVALO_REGEN_VIDA_SEG - 2);
  assert.equal(calcularVidaTotal(s), 37);
  s = regenerarVidaSegundo(s);
  assert.equal(calcularVidaTotal(s), 38);
  s = passarSegundos(s, INTERVALO_REGEN_VIDA_SEG);
  assert.equal(calcularVidaTotal(s), 39);

  // Em 20 s após o dano: antes recuperava 3 px (vida cheia em 3 s); agora só 3 px em 17 s
  let t = aplicarDanoVida(criarEstadoVidaInicial(), 3, 'lobo');
  t = passarSegundos(t, 8);
  assert.equal(calcularVidaTotal(t), 37);
  t = passarSegundos(t, 8);
  assert.equal(calcularVidaTotal(t), 39);
  t = passarSegundos(t, 4);
  assert.equal(calcularVidaTotal(t), 40);

  // Levar dano de novo reinicia o atraso
  t = aplicarDanoVida(t, 1, 'lobo');
  assert.equal(calcularVidaTotal(t), 39);
  t = passarSegundos(t, 8);
  assert.equal(calcularVidaTotal(t), 39);
  t = regenerarVidaSegundo(t);
  assert.equal(calcularVidaTotal(t), 40);
});

test('dano decimal não é arredondado e explode coração ao cruzar múltiplo de 10', () => {
  const danoComArmadura = (13 * 25) / (25 + 37); // ≈ 5.241935...
  let s = criarEstadoVidaInicial();
  s = aplicarDanoVida(s, danoComArmadura, 'troll');
  assert.ok(Math.abs(s.ultimoDanoValor - danoComArmadura) < 1e-6);
  assert.ok(Math.abs(calcularVidaTotal(s) - (40 - danoComArmadura)) < 1e-6);
  assert.equal(s.explodido[3], false);

  s = aplicarDanoVida(s, danoComArmadura, 'troll');
  assert.ok(Math.abs(calcularVidaTotal(s) - (40 - danoComArmadura * 2)) < 1e-6);
  assert.equal(s.explodido[3], true);
  assert.equal(s.explodido[2], false);
  assert.equal(contarCoracoesVivos(s), 3);
});

