import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DIST_ORIGEM_ATAQUE_VILA,
  INIMIGOS_ATAQUE_DIA_1,
  INIMIGOS_ATAQUE_DIA_20,
  calcularQuantidadeInimigosAtaque,
  criarEstadoAtaqueVilaInicial,
  deveDispararAtaqueVila,
  gerarComposicaoAtaqueVila,
  obterPontoOrigemAtaqueVila,
  sanitizarEstadoAtaqueVila,
  sincronizarHoraAtaqueDia,
  sortearHoraAtaqueDia,
} from './ataqueVilaLogica';

test('ponto de origem do ataque é sempre fixo a 200 tiles da vila e na mesma direção', () => {
  const p1 = obterPontoOrigemAtaqueVila('seed_abc', 'principal', 500, -300);
  const p2 = obterPontoOrigemAtaqueVila('seed_abc', 'principal', 500, -300);
  assert.deepEqual(p1, p2);
  const dist = Math.hypot(p1.origemX - 500, p1.origemZ - -300);
  assert.ok(Math.abs(dist - DIST_ORIGEM_ATAQUE_VILA) <= 1.5, `distância esperada ~200, obtida ${dist}`);
  assert.ok(p1.direcaoTexto.length > 0);
});

test('hora diária do ataque pode cair em qualquer uma das 24 horas e dispara só uma vez por dia', () => {
  let viuMadrugada = false;
  let viuDia = false;
  let viuNoite = false;
  for (let d = 1; d <= 120; d++) {
    const h = sortearHoraAtaqueDia('seed_horas', 'principal', d);
    assert.ok(h >= 0 && h < 24);
    if (h < 6) viuMadrugada = true;
    else if (h < 18) viuDia = true;
    else viuNoite = true;
  }
  assert.ok(viuMadrugada && viuDia && viuNoite, 'deve cobrir madrugada, dia e noite');

  const st0 = criarEstadoAtaqueVilaInicial();
  const st1 = sincronizarHoraAtaqueDia(st0, 'seed_xyz', 'principal', 3);
  assert.equal(deveDispararAtaqueVila(st1, 3, Math.max(0, st1.horaAtaqueDia - 0.1)), st1.horaAtaqueDia === 0);
  assert.equal(deveDispararAtaqueVila(st1, 3, st1.horaAtaqueDia), true);
  const stDisparado = { ...st1, ultimoDiaAtaque: 3 };
  assert.equal(deveDispararAtaqueVila(stDisparado, 3, 23.9), false);
});

test('escala diária atinge 30 inimigos no dia 20 e começa com inimigos fracos do bioma', () => {
  assert.equal(calcularQuantidadeInimigosAtaque(1), INIMIGOS_ATAQUE_DIA_1);
  assert.equal(calcularQuantidadeInimigosAtaque(20), INIMIGOS_ATAQUE_DIA_20);

  const d1Floresta = gerarComposicaoAtaqueVila(1, 'floresta_temperada', 'seed_1');
  assert.equal(d1Floresta.length, INIMIGOS_ATAQUE_DIA_1);
  assert.ok(d1Floresta.every((id) => id === 'goblin'));

  const d20Floresta = gerarComposicaoAtaqueVila(20, 'floresta_temperada', 'seed_1');
  assert.equal(d20Floresta.length, 30);
  const goblins = d20Floresta.filter((id) => id === 'goblin').length;
  assert.ok(goblins >= 15, `esperado maioria goblin no dia 20, obtido ${goblins}`);

  const d1Neve = gerarComposicaoAtaqueVila(1, 'tundra', 'seed_1');
  assert.ok(d1Neve.every((id) => id === 'goblin_neve'));

  const d1Deserto = gerarComposicaoAtaqueVila(1, 'deserto', 'seed_1');
  assert.ok(d1Deserto.every((id) => id === 'formiga'));
});

test('sanitizarEstadoAtaqueVila recupera dados inválidos sem quebrar', () => {
  const s = sanitizarEstadoAtaqueVila({
    ultimoDiaAtaque: -5,
    horaAtaqueDia: 27.5,
    origemX: Number.NaN,
    direcaoTexto: '',
  });
  assert.equal(s.ultimoDiaAtaque, 0);
  assert.ok(s.horaAtaqueDia >= 0 && s.horaAtaqueDia < 24);
  assert.equal(s.origemX, 0);
  assert.equal(s.direcaoTexto, 'Norte');
});
