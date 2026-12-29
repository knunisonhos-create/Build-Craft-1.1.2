import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AVISO_MERCADOR_AMALDICOADO,
  calcularPrecoMercadorAmaldicoado,
  CHANCE_LOBISOMEM_DISFARCADO,
  CHANCE_MERCADOR_AMALDICOADO,
  confiscarItensCompradosMercador,
  criarEstadoEventosDiurnosInicial,
  DANO_BASE_ESQUELETO,
  DANO_CACADOR_AMALDICOADO,
  devePartirMercador,
  deveSpawnarCacadorAmaldicoado,
  deveTransformarLobisomem,
  DIA_MINIMO_EVENTOS_DIURNOS,
  ehHorarioMercadorPresente,
  ehJanelaAtaqueLobisomem,
  ehJanelaCacadorAmaldicoado,
  ehJanelaChegadaForasteiro,
  ehJanelaChegadaMercador,
  ESCALA_BASE_ESQUELETO,
  ESCALA_CACADOR_AMALDICOADO,
  MAX_MORTES_LOBISOMEM_VILA,
  obterPrecoNormalItemRaro,
  PISTAS_PARA_EXPULSAR,
  podeExpulsarForasteiro,
  POOL_ITENS_RAROS_MERCADOR,
  QTD_OFERTAS_MERCADOR_AMALDICOADO,
  reclamarRecompensaCacadorAmaldicoado,
  reclamarRecompensaExpulsaoLobisomem,
  reclamarRecompensaMorteLobisomem,
  registrarCompraMercadorAmaldicoado,
  registrarPistaLobisomem,
  sanitizarEstadoEventosDiurnos,
  sortearEventoDia,
  sortearOfertasMercadorAmaldicoado,
  verificarInterrupcaoSonoPorCacador,
  verificarInterrupcaoSonoPorLobisomem,
  VIDA_BASE_ESQUELETO,
  VIDA_CACADOR_AMALDICOADO,
  XP_EXPULSAO_JOGADOR,
  XP_EXPULSAO_VILA,
  XP_MORTE_LOBISOMEM_JOGADOR,
  XP_MORTE_LOBISOMEM_VILA,
  XP_RECOMPENSA_CACADOR_AMALDICOADO,
  type EstadoEventosDiurnos,
} from './eventosDiurnosLogica';
import { criarEstadoInventarioInicial, adicionarItemNaMochila } from './inventarioLogica';

test('sortearEventoDia respeita Dia >= 2 e 10% de chance para cada evento diurno', () => {
  assert.equal(DIA_MINIMO_EVENTOS_DIURNOS, 2);
  assert.equal(CHANCE_MERCADOR_AMALDICOADO, 0.10);
  assert.equal(CHANCE_LOBISOMEM_DISFARCADO, 0.10);
  assert.equal(sortearEventoDia(1, () => 0.0), 'nenhum');
  assert.equal(sortearEventoDia(1, () => 0.15), 'nenhum');
  assert.equal(sortearEventoDia(2, () => 0.0), 'mercador_amaldicoado');
  assert.equal(sortearEventoDia(2, () => 0.099), 'mercador_amaldicoado');
  assert.equal(sortearEventoDia(2, () => 0.10), 'lobisomem_disfarcado');
  assert.equal(sortearEventoDia(2, () => 0.199), 'lobisomem_disfarcado');
  assert.equal(sortearEventoDia(2, () => 0.20), 'nenhum');
  assert.equal(sortearEventoDia(5, () => 0.99), 'nenhum');
});

test('horários do mercador (08:00..12:00 chegada, até 17:00) e do caçador (21:00..05:59)', () => {
  assert.equal(ehJanelaChegadaMercador(7.99), false);
  assert.equal(ehJanelaChegadaMercador(8.0), true);
  assert.equal(ehJanelaChegadaMercador(11.99), true);
  assert.equal(ehJanelaChegadaMercador(12.0), false);

  assert.equal(ehHorarioMercadorPresente(7.99), false);
  assert.equal(ehHorarioMercadorPresente(8.0), true);
  assert.equal(ehHorarioMercadorPresente(16.99), true);
  assert.equal(ehHorarioMercadorPresente(17.0), false);
  assert.equal(devePartirMercador(16.5), false);
  assert.equal(devePartirMercador(17.0), true);

  assert.equal(ehJanelaCacadorAmaldicoado(20.99), false);
  assert.equal(ehJanelaCacadorAmaldicoado(21.0), true);
  assert.equal(ehJanelaCacadorAmaldicoado(2.0), true);
  assert.equal(ehJanelaCacadorAmaldicoado(5.99), true);
  assert.equal(ehJanelaCacadorAmaldicoado(6.0), false);
});

test('ofertas trazem 3 itens raros distintos por 40% do preço normal', () => {
  assert.ok(AVISO_MERCADOR_AMALDICOADO.length > 0);
  const ofertas = sortearOfertasMercadorAmaldicoado(() => 0.37);
  assert.equal(ofertas.length, QTD_OFERTAS_MERCADOR_AMALDICOADO);
  const ids = new Set(ofertas.map((o) => o.itemId));
  assert.equal(ids.size, 3);
  for (const o of ofertas) {
    assert.ok(POOL_ITENS_RAROS_MERCADOR.includes(o.itemId));
    assert.equal(o.precoNormal, obterPrecoNormalItemRaro(o.itemId));
    assert.equal(o.precoMoedas, calcularPrecoMercadorAmaldicoado(o.precoNormal));
    assert.equal(o.precoMoedas, Math.max(1, Math.round(o.precoNormal * 0.4)));
    assert.equal(o.comprado, false);
  }
});

test('maldição spawna apenas um caçador (1,5x tam, 3x vida, 1,5x dano) mesmo com várias compras', () => {
  assert.equal(ESCALA_CACADOR_AMALDICOADO, Math.round(ESCALA_BASE_ESQUELETO * 1.5 * 100) / 100);
  assert.equal(VIDA_CACADOR_AMALDICOADO, VIDA_BASE_ESQUELETO * 3);
  assert.equal(DANO_CACADOR_AMALDICOADO, Math.round(DANO_BASE_ESQUELETO * 1.5));

  const ofertas = sortearOfertasMercadorAmaldicoado(() => 0.25);
  let st: EstadoEventosDiurnos = {
    ...criarEstadoEventosDiurnosInicial(),
    diaSorteado: 3,
    evento: 'mercador_amaldicoado',
    mercadorVilaId: 'principal',
    mercadorAtivo: true,
    ofertas,
  };

  assert.equal(deveSpawnarCacadorAmaldicoado(st, 3, 21.0), false);

  const c1 = registrarCompraMercadorAmaldicoado(st, ofertas[0].id, 3, 10.5);
  assert.equal(c1.ok, true);
  st = c1.estado;
  assert.equal(st.maldicaoAtiva, true);
  assert.equal(st.noiteMaldicao, 3);

  const c2 = registrarCompraMercadorAmaldicoado(st, ofertas[1].id, 3, 11.0);
  assert.equal(c2.ok, true);
  st = c2.estado;
  assert.equal(st.itensComprados.length, 2);
  assert.equal(st.noiteMaldicao, 3);

  // Não pode recomprar o mesmo slot
  assert.equal(registrarCompraMercadorAmaldicoado(st, ofertas[0].id, 3, 11.2).ok, false);

  assert.equal(deveSpawnarCacadorAmaldicoado(st, 3, 20.5), false);
  assert.equal(deveSpawnarCacadorAmaldicoado(st, 3, 21.0), true);
  assert.equal(deveSpawnarCacadorAmaldicoado(st, 4, 1.0), true);

  // Depois de spawnado uma vez, não spawna segundo
  const jaSpawnado = { ...st, cacadorSpawnado: true };
  assert.equal(deveSpawnarCacadorAmaldicoado(jaSpawnado, 3, 22.0), false);
});

test('dormir não pula a caçada e acorda às 21:00 quando o caçador chega', () => {
  const ofertas = sortearOfertasMercadorAmaldicoado(() => 0.1);
  const st = registrarCompraMercadorAmaldicoado(
    {
      ...criarEstadoEventosDiurnosInicial(),
      diaSorteado: 2,
      evento: 'mercador_amaldicoado',
      ofertas,
    },
    ofertas[0].id,
    2,
    12,
  ).estado;

  // Dormindo às 15:00 rumo às 19:00 ainda não chegou às 21:00
  const tarde = verificarInterrupcaoSonoPorCacador(st, 2, 15, 19);
  assert.equal(tarde.interromper, false);

  // Dormindo às 19:00 rumo às 06:00 deve acordar às 21:00
  const noite = verificarInterrupcaoSonoPorCacador(st, 2, 19, 6);
  assert.equal(noite.interromper, true);
  assert.equal(noite.horaDespertar, 21);
  assert.equal(noite.horasDormidas, 2);

  // Se já estiver ativo, interrompe na hora
  const ativo = { ...st, cacadorSpawnado: true };
  const emLuta = verificarInterrupcaoSonoPorCacador(ativo, 2, 22, 6);
  assert.equal(emLuta.interromper, true);
  assert.equal(emLuta.cacadorJaAtivo, true);
  assert.equal(emLuta.horasDormidas, 0);
});

test('recompensa única de 150 XP, confisco de itens e sanitização de saves antigos', () => {
  assert.deepEqual(sanitizarEstadoEventosDiurnos(undefined), criarEstadoEventosDiurnosInicial());

  const st = {
    ...criarEstadoEventosDiurnosInicial(),
    diaSorteado: 4,
    evento: 'mercador_amaldicoado' as const,
    maldicaoAtiva: true,
    noiteMaldicao: 4,
    cacadorSpawnado: true,
    itensComprados: ['pocao_forca' as const, 'armadura_prata' as const],
  };

  const r1 = reclamarRecompensaCacadorAmaldicoado(st);
  assert.equal(r1.concedida, true);
  assert.equal(r1.xpJogador, XP_RECOMPENSA_CACADOR_AMALDICOADO);
  assert.equal(r1.xpJogador, 150);

  const recarregado = sanitizarEstadoEventosDiurnos(r1.estado);
  assert.equal(recarregado.cacadorRecompensaConcedida, true);
  const r2 = reclamarRecompensaCacadorAmaldicoado(recarregado);
  assert.equal(r2.concedida, false);
  assert.equal(r2.xpJogador, 0);

  // Confisco remove tanto da mochila quanto dos equipados
  let inv = criarEstadoInventarioInicial();
  inv = adicionarItemNaMochila(inv, 'pocao_forca', 2).inv;
  inv = {
    ...inv,
    equipados: { ...inv.equipados, armadura: 'armadura_prata' },
  };
  const conf = confiscarItensCompradosMercador(inv, ['pocao_forca', 'armadura_prata', 'anel_ouro']);
  assert.deepEqual(conf.confiscados, ['pocao_forca', 'armadura_prata']);
  assert.equal(conf.inv.equipados.armadura, null);
  const pocaoRestante = conf.inv.mochila.find((s) => s?.itemId === 'pocao_forca');
  assert.equal(pocaoRestante?.quantidade, 1);
});

test('O Lobisomem Disfarçado: janelas, 2 pistas liberam expulsão, transformação 18:30, sono e recompensas únicas', () => {
  assert.equal(ehJanelaChegadaForasteiro(7.99), false);
  assert.equal(ehJanelaChegadaForasteiro(8.0), true);
  assert.equal(ehJanelaChegadaForasteiro(10.99), true);
  assert.equal(ehJanelaChegadaForasteiro(11.0), false);

  assert.equal(ehJanelaAtaqueLobisomem(18.49), false);
  assert.equal(ehJanelaAtaqueLobisomem(18.5), true);
  assert.equal(ehJanelaAtaqueLobisomem(2.0), true);
  assert.equal(ehJanelaAtaqueLobisomem(6.0), false);
  assert.equal(PISTAS_PARA_EXPULSAR, 2);
  assert.equal(MAX_MORTES_LOBISOMEM_VILA, 2);

  let st: EstadoEventosDiurnos = {
    ...criarEstadoEventosDiurnosInicial(),
    diaSorteado: 3,
    evento: 'lobisomem_disfarcado',
    lobisomemVilaId: 'principal',
    forasteiroAtivo: true,
    noiteLobisomem: 3,
  };

  assert.equal(podeExpulsarForasteiro(st, 12.0), false);
  const p1 = registrarPistaLobisomem(st, 'garras');
  assert.equal(p1.nova, true);
  assert.equal(p1.liberouExpulsao, false);
  st = p1.estado;
  assert.equal(podeExpulsarForasteiro(st, 12.0), false);

  // Pista repetida não soma
  const p1Dup = registrarPistaLobisomem(st, 'garras');
  assert.equal(p1Dup.nova, false);
  assert.equal(p1Dup.total, 1);

  const p2 = registrarPistaLobisomem(st, 'pelos');
  assert.equal(p2.liberouExpulsao, true);
  st = p2.estado;
  assert.equal(podeExpulsarForasteiro(st, 18.4), true);
  assert.equal(podeExpulsarForasteiro(st, 18.5), false);

  // Dormir com o forasteiro na vila interrompe às 18:30
  const sono = verificarInterrupcaoSonoPorLobisomem(st, 3, 12.0, 19.0);
  assert.equal(sono.interromper, true);
  assert.equal(sono.horaDespertar, 18.5);
  assert.equal(sono.horasDormidas, 6.5);

  // Recompensa de expulsão: 120 XP jogador + 120 XP vila, única
  const exp1 = reclamarRecompensaExpulsaoLobisomem(st);
  assert.equal(exp1.concedida, true);
  assert.equal(exp1.xpJogador, XP_EXPULSAO_JOGADOR);
  assert.equal(exp1.xpVila, XP_EXPULSAO_VILA);
  assert.equal(exp1.xpJogador, 120);
  assert.equal(exp1.xpVila, 120);

  const expReload = sanitizarEstadoEventosDiurnos(exp1.estado);
  assert.equal(expReload.evento, 'lobisomem_disfarcado');
  assert.equal(expReload.lobisomemRecompensaConcedida, true);
  assert.deepEqual(expReload.pistasLobisomem, ['garras', 'pelos']);
  const exp2 = reclamarRecompensaExpulsaoLobisomem(expReload);
  assert.equal(exp2.concedida, false);

  // Transformação às 18:30 e recompensa de derrota (150 XP jogador + 80 XP vila, única)
  const stTransf = {
    ...st,
    lobisomemEncerrado: false,
    lobisomemRecompensaConcedida: false,
  };
  assert.equal(deveTransformarLobisomem(stTransf, 3, 18.4), false);
  assert.equal(deveTransformarLobisomem(stTransf, 3, 18.5), true);

  const m1 = reclamarRecompensaMorteLobisomem(stTransf);
  assert.equal(m1.concedida, true);
  assert.equal(m1.xpJogador, XP_MORTE_LOBISOMEM_JOGADOR);
  assert.equal(m1.xpVila, XP_MORTE_LOBISOMEM_VILA);
  assert.equal(m1.xpJogador, 150);
  assert.equal(m1.xpVila, 80);

  const m2 = reclamarRecompensaMorteLobisomem(sanitizarEstadoEventosDiurnos(m1.estado));
  assert.equal(m2.concedida, false);
});
