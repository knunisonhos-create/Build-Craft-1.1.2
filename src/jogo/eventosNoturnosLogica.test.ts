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
  obterIndiceNoiteMundo,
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

test('obterIndiceNoiteMundo mantém a mesma noite de 18:00 até 05:59 sem reiniciar à meia-noite', () => {
  // Ciclo começa às 06:00 (horasNoMundo = 0). Noite 1 vai de 12h (18:00) até <24h (05:59)
  assert.equal(obterIndiceNoiteMundo(12.0), 1);
  assert.equal(obterIndiceNoiteMundo(17.99), 1); // 23:59
  assert.equal(obterIndiceNoiteMundo(18.0), 1); // 00:00 (meia-noite)
  assert.equal(obterIndiceNoiteMundo(23.99), 1); // 05:59 (antes do amanhecer)
  assert.equal(obterIndiceNoiteMundo(24.0), 2); // 06:00 (amanhecer do Dia 2)

  // Noite 2 (18:00 do Dia 2 até 05:59 antes do Dia 3): índice permanece 2 antes e depois de 00:00
  assert.equal(obterIndiceNoiteMundo(36.0), 2);
  assert.equal(obterIndiceNoiteMundo(41.99), 2);
  assert.equal(obterIndiceNoiteMundo(42.0), 2);
  assert.equal(obterIndiceNoiteMundo(47.99), 2);
  assert.equal(obterIndiceNoiteMundo(48.0), 3);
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

test('Ritual de Sacrifício instancia fila pendente, acorda todos moradores e vendedor das casas e todos marcham com tocha', async () => {
  const ctxStub: any = new Proxy(
    {},
    {
      get: (_t, k) =>
        k === 'createImageData' || k === 'getImageData'
          ? (_a: number, _b: number, w: number, h: number) => ({
              data: new Uint8ClampedArray(Math.max(4, w * h * 4)),
            })
          : typeof k === 'string'
            ? () => {}
            : undefined,
      set: () => true,
    },
  );
  (globalThis as any).document ??= {
    createElement: () => ({ width: 0, height: 0, getContext: () => ctxStub, style: {} }),
  };

  const { VilaHexagonal } = await import('../render/vila');
  const { GerenciadorCriaturas } = await import('../render/gerenciadorCriaturas');

  const v = new VilaHexagonal();
  v.construir(0, 0, () => 2, false, () => false, 2);

  // Caso 1: iniciado com moradores ainda na filaAldeia
  const gcFila = new GerenciadorCriaturas();
  const amostrar = () => ({ altura: 2, ehAgua: false, biomaId: 'planicie' as const });
  gcFila.popularAldeia(v, amostrar, false);
  assert.ok((gcFila as any).filaAldeia.length > 0);
  const okFila = gcFila.iniciarSacrificio({
    vilaId: 'principal',
    centroVilaX: 0,
    centroVilaZ: 0,
    ritualX: 120,
    ritualZ: 0,
    ritualY: 2,
    caminho: [{ x: 40, z: 0 }, { x: 120, z: 0 }],
    usarSombras: false,
    vilaRef: v,
    amostrarMundo: amostrar,
  });
  assert.equal(okFila, true);
  assert.equal((gcFila as any).filaAldeia.length, 0);
  const sacFila = (gcFila as any).entidades.filter((e: any) => e.emSacrificio);
  assert.equal(sacFila.length, 10);

  // Caso 2: moradores já dormindo dentro das casas às 22h + vendedor na loja
  const gcNoite = new GerenciadorCriaturas();
  gcNoite.popularAldeia(v, amostrar, false);
  const ctx: any = {
    dt: 0.1,
    tempo: 0,
    hora: 22,
    jogadorX: 5,
    jogadorY: 2,
    jogadorZ: 5,
    jogadorMorto: false,
    modoAtivo: true,
    isSoftwareGl: true,
    usarSombras: false,
    vila: v,
    amostrarMundo: amostrar,
    onDanoJogador: () => {},
  };
  for (let i = 0; i < 40; i++) {
    ctx.tempo += 0.1;
    gcNoite.atualizar(ctx);
  }
  const aldeoesAntes = (gcNoite as any).entidades.filter(
    (e: any) => e.ehAldeia && e.def.comportamento === 'aldeao',
  );
  for (const e of aldeoesAntes) {
    e.dormindoNaCasa = true;
    e.inst.root.visible = false;
  }

  const okNoite = gcNoite.iniciarSacrificio({
    vilaId: 'principal',
    centroVilaX: 0,
    centroVilaZ: 0,
    ritualX: 120,
    ritualZ: 0,
    ritualY: 2,
    caminho: [{ x: 40, z: 0 }, { x: 120, z: 0 }],
    usarSombras: false,
    vilaRef: v,
    amostrarMundo: amostrar,
  });
  assert.equal(okNoite, true);

  const participantes = (gcNoite as any).entidades.filter((e: any) => e.emSacrificio);
  assert.equal(participantes.length, 10);
  const distInicial = new Map<number, number>();
  for (const p of participantes) {
    assert.equal(p.dormindoNaCasa, false);
    assert.equal(p.inst.root.visible, true);
    assert.ok(p.tochaSacrificio);
    distInicial.set(p.uid, Math.hypot(120 - p.x, 0 - p.z));
  }

  for (let i = 0; i < 30; i++) {
    ctx.tempo += 0.1;
    gcNoite.atualizar(ctx);
  }
  for (const p of participantes) {
    assert.equal(p.dormindoNaCasa, false, `${p.papelVila ?? p.def.id} não pode voltar a dormir`);
    assert.equal(p.inst.root.visible, true, `${p.papelVila ?? p.def.id} deve continuar visível`);
    const distAtual = Math.hypot(120 - p.x, 0 - p.z);
    assert.ok(
      distAtual < (distInicial.get(p.uid) ?? Infinity) - 0.5,
      `${p.papelVila ?? p.def.id} deveria marchar em direção ao ritual`,
    );
  }
});
