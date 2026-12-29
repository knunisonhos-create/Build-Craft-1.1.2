import assert from 'node:assert/strict';
import test from 'node:test';
import {
  acionarCombateSacrificio,
  aplicarBencaoAnjo,
  avancarTimerMorteSacrificio,
  calcularBonusBencaosAnjo,
  calcularDirecaoCardeal,
  calcularIndiceNoite,
  CHANCE_LUA_SANGRENTA,
  CHANCE_SACRIFICIO,
  CHANCE_SINAL_CEU,
  criarEstadoBencaosAnjoInicial,
  criarEstadoEventosNoturnosInicial,
  deveCancelarSacrificioPendente,
  ehHorarioDiabretesLuaSangrenta,
  ehJanelaInicioSacrificio,
  ehNoiteEvento,
  escolherLocalRitualSacrificio,
  escolherLocalSinalCeu,
  INTERVALO_MORTE_SACRIFICIO_SEG,
  reclamarRecompensaSacrificio,
  sanitizarEstadoBencaosAnjo,
  sanitizarEstadoEventosNoturnos,
  sortearEventoNoite,
  XP_RECOMPENSA_SACRIFICIO,
} from './eventosNoturnosLogica';

test('sortearEventoNoite respeita exatamente 10% para cada um dos três eventos', () => {
  assert.equal(CHANCE_LUA_SANGRENTA, 0.10);
  assert.equal(CHANCE_SINAL_CEU, 0.10);
  assert.equal(CHANCE_SACRIFICIO, 0.10);
  assert.equal(sortearEventoNoite(() => 0.0), 'lua_sangrenta');
  assert.equal(sortearEventoNoite(() => 0.099), 'lua_sangrenta');
  assert.equal(sortearEventoNoite(() => 0.10), 'sinal_ceu');
  assert.equal(sortearEventoNoite(() => 0.199), 'sinal_ceu');
  assert.equal(sortearEventoNoite(() => 0.20), 'sacrificio');
  assert.equal(sortearEventoNoite(() => 0.299), 'sacrificio');
  assert.equal(sortearEventoNoite(() => 0.30), 'nenhum');
  assert.equal(sortearEventoNoite(() => 0.99), 'nenhum');
});

test('ehNoiteEvento e calcularIndiceNoite agrupam 18h..05h59 na mesma noite', () => {
  assert.equal(ehNoiteEvento(17.99), false);
  assert.equal(ehNoiteEvento(18.0), true);
  assert.equal(ehNoiteEvento(23.5), true);
  assert.equal(ehNoiteEvento(0.0), true);
  assert.equal(ehNoiteEvento(5.99), true);
  assert.equal(ehNoiteEvento(6.0), false);

  assert.equal(ehHorarioDiabretesLuaSangrenta(18.0), false);
  assert.equal(ehHorarioDiabretesLuaSangrenta(20.99), false);
  assert.equal(ehHorarioDiabretesLuaSangrenta(21.0), true);
  assert.equal(ehHorarioDiabretesLuaSangrenta(23.5), true);
  assert.equal(ehHorarioDiabretesLuaSangrenta(2.0), true);
  assert.equal(ehHorarioDiabretesLuaSangrenta(5.99), true);
  assert.equal(ehHorarioDiabretesLuaSangrenta(6.0), false);

  assert.equal(calcularIndiceNoite(3, 19), 3);
  assert.equal(calcularIndiceNoite(4, 2), 3);
  assert.equal(calcularIndiceNoite(4, 18), 4);
});

test('calcularDirecaoCardeal segue referencial Three.js (-Z Norte, +X Leste)', () => {
  assert.equal(calcularDirecaoCardeal(0, 0, 0, -100), 'Norte');
  assert.equal(calcularDirecaoCardeal(0, 0, 100, 0), 'Leste');
  assert.equal(calcularDirecaoCardeal(0, 0, 0, 100), 'Sul');
  assert.equal(calcularDirecaoCardeal(0, 0, -100, 0), 'Oeste');
  assert.equal(calcularDirecaoCardeal(0, 0, 100, -100), 'Nordeste');
});

test('escolherLocalSinalCeu respeita >= 1000 blocos de distância e evita ruínas/zonas bloqueadas', () => {
  const ruina = { x: 800, z: -800, raio: 250 };
  const local = escolherLocalSinalCeu(
    10,
    20,
    (x, z) => x > 0 && z < 0 && Math.hypot(x - ruina.x, z - ruina.z) >= ruina.raio,
    () => 0.5,
  );
  const dist = Math.hypot(local.mundoX - 10, local.mundoZ - 20);
  assert.ok(dist >= 1000, `esperado >= 1000 blocos, obteve ${dist}`);
  assert.ok(Math.hypot(local.mundoX - ruina.x, local.mundoZ - ruina.z) >= ruina.raio);
  assert.ok(local.direcaoTexto.length > 0);
});

test('bênçãos permanentes acumulam +20 vida, +15% dano e +25 energia', () => {
  let b = criarEstadoBencaosAnjoInicial();
  b = aplicarBencaoAnjo(b, 'vida');
  b = aplicarBencaoAnjo(b, 'dano');
  b = aplicarBencaoAnjo(b, 'dano');
  b = aplicarBencaoAnjo(b, 'energia');

  const bonus = calcularBonusBencaosAnjo(b);
  assert.equal(bonus.vidaBonusPermanente, 20);
  assert.equal(bonus.energiaBonusPermanente, 25);
  assert.ok(Math.abs(bonus.multDanoPermanente - 1.30) < 1e-6);

  assert.deepEqual(sanitizarEstadoBencaosAnjo({ vida: 2, dano: -5, energia: 1.9 }), {
    vida: 2,
    dano: 0,
    energia: 1,
  });
  const ev = sanitizarEstadoEventosNoturnos({ noiteSorteada: 7, evento: 'sinal_ceu', estrelaMundoX: 50, estrelaMundoZ: -90, direcaoTexto: 'Nordeste', anjoReclamado: false });
  assert.equal(ev.evento, 'sinal_ceu');
  assert.equal(ev.noiteSorteada, 7);
  assert.equal(ev.sacrificioRecompensaConcedida, false);
  assert.equal(ev.sacrificioVilaId, '');
});

test('O Sacrifício respeita janela 20:00..20:59, intervalo de 10s, início do combate e recompensa única', () => {
  assert.equal(ehJanelaInicioSacrificio(19.99), false);
  assert.equal(ehJanelaInicioSacrificio(20.0), true);
  assert.equal(ehJanelaInicioSacrificio(20.99), true);
  assert.equal(ehJanelaInicioSacrificio(21.0), false);
  assert.equal(deveCancelarSacrificioPendente(20.5), false);
  assert.equal(deveCancelarSacrificioPendente(21.0), true);
  assert.equal(deveCancelarSacrificioPendente(2.0), true);

  // Timer só avança na fase ritual e dispara a cada 10s
  assert.equal(INTERVALO_MORTE_SACRIFICIO_SEG, 10);
  const proc = avancarTimerMorteSacrificio(9, 5, 'procissao');
  assert.equal(proc.deveSacrificar, false);
  assert.equal(proc.novoTimerSeg, 9);

  const antes = avancarTimerMorteSacrificio(0, 9.9, 'ritual');
  assert.equal(antes.deveSacrificar, false);
  const disparo = avancarTimerMorteSacrificio(antes.novoTimerSeg, 0.2, 'ritual');
  assert.equal(disparo.deveSacrificar, true);
  assert.ok(Math.abs(disparo.novoTimerSeg - 0.1) < 1e-6);

  // Combate para o ritual
  assert.equal(acionarCombateSacrificio('ritual'), 'combate');
  assert.equal(acionarCombateSacrificio('procissao'), 'combate');
  assert.equal(acionarCombateSacrificio('encerrado'), 'encerrado');
  const emCombate = avancarTimerMorteSacrificio(9.5, 5, 'combate');
  assert.equal(emCombate.deveSacrificar, false);

  // Local do ritual ~200 tiles da vila
  const local = escolherLocalRitualSacrificio(
    100,
    -50,
    (x, z) => Math.hypot(x - 100, z + 50) >= 180,
    () => 0.25,
    { minX: -500, maxX: 500, minZ: -500, maxZ: 500 },
  );
  assert.ok(local !== null);
  const dist = Math.hypot(local.mundoX - 100, local.mundoZ + 50);
  assert.ok(dist >= 180 && dist <= 220, `distância esperada ~200, obteve ${dist}`);

  // Recompensa única (200 XP vila + 200 XP jogador) e persistência após sanitização
  const inicial = {
    ...criarEstadoEventosNoturnosInicial(),
    noiteSorteada: 4,
    evento: 'sacrificio' as const,
    sacrificioVilaId: 'vila_1',
    sacrificioIniciado: true,
  };
  const r1 = reclamarRecompensaSacrificio(inicial);
  assert.equal(r1.concedida, true);
  assert.equal(r1.xpVila, XP_RECOMPENSA_SACRIFICIO);
  assert.equal(r1.xpJogador, XP_RECOMPENSA_SACRIFICIO);
  assert.equal(r1.estado.sacrificioRecompensaConcedida, true);

  const recarregado = sanitizarEstadoEventosNoturnos(r1.estado);
  assert.equal(recarregado.evento, 'sacrificio');
  assert.equal(recarregado.sacrificioRecompensaConcedida, true);

  const r2 = reclamarRecompensaSacrificio(recarregado);
  assert.equal(r2.concedida, false);
  assert.equal(r2.xpVila, 0);
  assert.equal(r2.xpJogador, 0);
});
