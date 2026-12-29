import assert from 'node:assert/strict';
import test from 'node:test';
import {
  aplicarBencaoAnjo,
  calcularBonusBencaosAnjo,
  calcularDirecaoCardeal,
  calcularIndiceNoite,
  CHANCE_LUA_SANGRENTA,
  CHANCE_SINAL_CEU,
  criarEstadoBencaosAnjoInicial,
  ehHorarioDiabretesLuaSangrenta,
  ehNoiteEvento,
  escolherLocalSinalCeu,
  sanitizarEstadoBencaosAnjo,
  sanitizarEstadoEventosNoturnos,
  sortearEventoNoite,
} from './eventosNoturnosLogica';

test('sortearEventoNoite respeita exatamente 10% para Lua Sangrenta e 10% para Sinal no Céu', () => {
  assert.equal(CHANCE_LUA_SANGRENTA, 0.10);
  assert.equal(CHANCE_SINAL_CEU, 0.10);
  assert.equal(sortearEventoNoite(() => 0.0), 'lua_sangrenta');
  assert.equal(sortearEventoNoite(() => 0.099), 'lua_sangrenta');
  assert.equal(sortearEventoNoite(() => 0.10), 'sinal_ceu');
  assert.equal(sortearEventoNoite(() => 0.199), 'sinal_ceu');
  assert.equal(sortearEventoNoite(() => 0.20), 'nenhum');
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
});
