import test from 'node:test';
import assert from 'node:assert/strict';
import { PARAMETROS_PADRAO } from '../tipos';
import {
  adicionarItemNaMochila,
  contarItemNaMochila,
  criarEstadoInventarioInicial,
} from './inventarioLogica';
import {
  DIAS_APENAS_NIVEL_1,
  INTERVALO_RESPAWN_MISSAO_COMBATE_SEG,
  TIPOS_MISSAO_NIVEL_1,
  TIPOS_MISSAO_NIVEL_2,
  aceitarMissaoEvento,
  avancarTempoMissoesEvento,
  calcularFaltantesRespawnMissao,
  criarEstadoMissoesInicial,
  desistirMissaoEvento,
  deveMostrarExclamacaoNpc,
  escolherLocalBeiraRioNoMundo,
  escolherLocalOutraVilaNoMundo,
  formatarResumoHudMissao,
  garantirAreaMissaoCacada,
  garantirAreaMissaoColeta,
  gerarMissaoEventoParaDia,
  missaoProntaParaEntrega,
  nivelMaximoParaDia,
  registrarAbateCriaturaMissao,
  registrarColetaItemPerdidoMissao,
  registrarEntregaMensagemOutraVilaMissao,
  registrarEstacaoConstruidaMissao,
  registrarVendaLojaMissao,
  resgatarRecompensaMissaoEvento,
  sanitizarEstadoMissoesEvento,
  type EstadoMissoesEvento,
} from './missoesEventoLogica';

test('dias 1 a 5 sorteiam APENAS missões de Nível 1 (6 tipos) e nunca Nível 2', () => {
  const tiposVistos = new Set<string>();
  for (let s = 0; s < 40; s++) {
    const seed = 'seed-lvl1-' + s;
    for (let dia = 1; dia <= DIAS_APENAS_NIVEL_1; dia++) {
      assert.equal(nivelMaximoParaDia(dia), 1);
      const { missao } = gerarMissaoEventoParaDia(dia, seed, 20, 30);
      assert.equal(missao.nivel, 1);
      assert.ok(
        (TIPOS_MISSAO_NIVEL_1 as readonly string[]).includes(missao.tipo),
        'Tipo inesperado nos dias 1-5: ' + missao.tipo,
      );
      assert.ok(!/\bkg\b/i.test(missao.pedidoResumo), 'Pedido não deve usar kg: ' + missao.pedidoResumo);
      tiposVistos.add(missao.tipo);
    }
  }
  // Garante que todos os 6 tipos de Nível 1 aparecem no sorteio (incluindo argila no rio, lobos e carne)
  for (const t of TIPOS_MISSAO_NIVEL_1) {
    assert.ok(tiposVistos.has(t), 'Tipo de Nível 1 não apareceu no sorteio: ' + t);
  }
});

test('a partir do dia 6 sorteia aleatoriamente entre Nível 1 e Nível 2 (com recompensas maiores no Nível 2)', () => {
  const niveisVistos = new Set<number>();
  const tiposLvl2Vistos = new Set<string>();
  let maxRecompensaLvl1 = 0;
  let minRecompensaLvl2 = Infinity;

  for (let s = 0; s < 30; s++) {
    const seed = 'seed-lvl2-' + s;
    for (let dia = 6; dia <= 12; dia++) {
      assert.equal(nivelMaximoParaDia(dia), 2);
      const { missao } = gerarMissaoEventoParaDia(dia, seed, 0, 0);
      niveisVistos.add(missao.nivel);
      if (missao.nivel === 1) {
        maxRecompensaLvl1 = Math.max(maxRecompensaLvl1, missao.recompensaMoedas);
      } else {
        tiposLvl2Vistos.add(missao.tipo);
        minRecompensaLvl2 = Math.min(minRecompensaLvl2, missao.recompensaMoedas);
      }
    }
  }

  assert.ok(niveisVistos.has(1), 'Dia 6+ deve continuar sorteando missões de Nível 1');
  assert.ok(niveisVistos.has(2), 'Dia 6+ deve sortear missões de Nível 2');
  for (const t of TIPOS_MISSAO_NIVEL_2) {
    assert.ok(tiposLvl2Vistos.has(t), 'Tipo de Nível 2 não apareceu no sorteio: ' + t);
  }
  assert.ok(
    minRecompensaLvl2 > maxRecompensaLvl1,
    'Missões de Nível 2 devem pagar mais moedas que Nível 1',
  );
});

test('ciclo completo Nível 1A (construir_estacao): aceitar -> posicionar na vila -> pagar moedas -> ! some até o dia seguinte', () => {
  const { missao } = gerarMissaoEventoParaDia(1, 's-est', 10, 10, undefined, undefined, null, 'construir_estacao');
  let est: EstadoMissoesEvento = {
    diaAtual: 1,
    horasAcumuladas: 0,
    status: 'disponivel',
    missao,
  };
  let inv = criarEstadoInventarioInicial();

  // '!' amarelo aparece quando há missão disponível
  assert.equal(deveMostrarExclamacaoNpc(est, inv), true);

  est = aceitarMissaoEvento(est);
  assert.equal(est.status, 'ativa');
  assert.equal(deveMostrarExclamacaoNpc(est, inv), false);

  // Posicionar muito longe da vila não conta
  const longe = registrarEstacaoConstruidaMissao(est, missao.itemAlvo!, 200, 200, 10, 10);
  assert.equal(longe.status, 'ativa');

  // Posicionar dentro da vila conclui
  est = registrarEstacaoConstruidaMissao(est, missao.itemAlvo!, 18, 14, 10, 10);
  assert.equal(est.status, 'pronta_entrega');
  assert.equal(deveMostrarExclamacaoNpc(est, inv), true);

  const res = resgatarRecompensaMissaoEvento(est, inv);
  assert.equal(res.ok, true);
  assert.equal(res.moedasPagas, missao.recompensaMoedas);
  assert.equal(contarItemNaMochila(res.inv, 'moeda'), missao.recompensaMoedas);
  est = res.estado;
  inv = res.inv;

  // Após pagar, o '!' some pelo resto do dia
  assert.equal(est.status, 'concluida_dia');
  assert.equal(deveMostrarExclamacaoNpc(est, inv), false);

  // Avançar 3 horas no mesmo dia (10:00 -> 13:00) NÃO traz nova missão
  const mesmoDia = avancarTempoMissoesEvento(est, 10, 3, 's-est', 10, 10);
  assert.equal(mesmoDia.novoDia, false);
  assert.equal(deveMostrarExclamacaoNpc(mesmoDia.estado, inv), false);

  // Dormir/passar da meia-noite (21:00 + 9h -> 06:00 do Dia 2) traz nova missão e '!' volta!
  const diaSeguinte = avancarTempoMissoesEvento(mesmoDia.estado, 21, 9, 's-est', 10, 10);
  assert.equal(diaSeguinte.novoDia, true);
  assert.equal(diaSeguinte.estado.diaAtual, 2);
  assert.equal(diaSeguinte.estado.status, 'disponivel');
  assert.ok(diaSeguinte.estado.missao !== null);
  assert.equal(deveMostrarExclamacaoNpc(diaSeguinte.estado, inv), true);
});

test('ciclo completo Nível 1B e 1E (eliminar_goblins e eliminar_lobos): área laranja no mapa + contagem de abates', () => {
  for (const tipo of ['eliminar_goblins', 'eliminar_lobos'] as const) {
    const { missao } = gerarMissaoEventoParaDia(2, 's-comb', 0, 0, undefined, undefined, null, tipo);
    assert.ok(missao.areaMapa);
    assert.equal(missao.areaMapa.tipoVisual, 'area_laranja');
    const criaturaEsperada = tipo === 'eliminar_goblins' ? 'goblin' : 'lobo';
    assert.equal(missao.criaturaAlvo, criaturaEsperada);

    let est: EstadoMissoesEvento = aceitarMissaoEvento({
      diaAtual: 2,
      horasAcumuladas: 0,
      status: 'disponivel',
      missao,
    });
    for (let k = 0; k < missao.alvo; k++) {
      est = registrarAbateCriaturaMissao(
        est,
        criaturaEsperada,
        missao.areaMapa.mundoX + 3,
        missao.areaMapa.mundoZ - 2,
      );
    }
    assert.equal(est.status, 'pronta_entrega');
    const res = resgatarRecompensaMissaoEvento(est, criarEstadoInventarioInicial());
    assert.equal(res.ok, true);
    assert.equal(contarItemNaMochila(res.inv, 'moeda'), missao.recompensaMoedas);
  }
});

test('ciclo completo Nível 1C (vender_loja): marca área de coleta no mapa, vender incrementa progresso e paga moedas', () => {
  const { missao } = gerarMissaoEventoParaDia(3, 's-venda', 0, 0, undefined, undefined, null, 'vender_loja');
  assert.ok(missao.areaMapa, 'missão de venda/coleta deve marcar área no mapa');
  assert.equal(missao.areaMapa.tipoVisual, 'coleta_recurso');

  const legadaVenda = garantirAreaMissaoColeta(
    { ...missao, areaMapa: undefined },
    's-venda',
    0,
    0,
  );
  assert.ok(legadaVenda.areaMapa, 'missão salva de venda sem área deve ser reparada');
  assert.equal(legadaVenda.areaMapa.tipoVisual, 'coleta_recurso');

  let est: EstadoMissoesEvento = aceitarMissaoEvento({
    diaAtual: 3,
    horasAcumuladas: 0,
    status: 'disponivel',
    missao,
  });

  est = registrarVendaLojaMissao(est, missao.itemAlvo!, 2);
  assert.equal(est.status, 'ativa');
  assert.equal(est.missao?.progresso, 2);

  est = registrarVendaLojaMissao(est, missao.itemAlvo!, missao.alvo);
  assert.equal(est.status, 'pronta_entrega');
  const res = resgatarRecompensaMissaoEvento(est, criarEstadoInventarioInicial());
  assert.equal(res.ok, true);
  assert.equal(contarItemNaMochila(res.inv, 'moeda'), missao.recompensaMoedas);
});

test('primeira missão da vila (coletar_argila_rio): pede pá e argila na beira do rio com área marcada no mapa', () => {
  const params = { ...PARAMETROS_PADRAO, seed: 'seed-argila-rio-1' };
  const inicial = criarEstadoMissoesInicial(params.seed, 0, 0, params, 1);
  assert.equal(inicial.missao?.tipo, 'coletar_argila_rio');
  assert.equal(inicial.missao?.itemAlvo, 'terra_seca');
  assert.ok(/p[aá]/i.test(inicial.missao?.historia ?? ''), 'história deve orientar construir uma pá');
  assert.ok(/rio/i.test(inicial.missao?.historia ?? ''), 'história deve mencionar o rio');
  assert.ok(inicial.missao?.areaMapa, 'missão de argila deve ter área marcada no mapa');
  assert.equal(inicial.missao?.areaMapa?.tipoVisual, 'coleta_recurso');

  const loc = escolherLocalBeiraRioNoMundo(params, 0, 0, 16, 128, 'teste-beira-rio');
  assert.ok(Number.isFinite(loc.mundoX) && Number.isFinite(loc.mundoZ));

  let est = aceitarMissaoEvento(inicial);
  let inv = criarEstadoInventarioInicial();
  assert.equal(missaoProntaParaEntrega(est, inv), false);

  inv = adicionarItemNaMochila(inv, 'terra_seca', 6).inv;
  assert.equal(missaoProntaParaEntrega(est, inv), true);
  assert.equal(deveMostrarExclamacaoNpc(est, inv), true);
  assert.ok((formatarResumoHudMissao(est, inv) ?? '').includes('Volte ao aldeão'));

  const res = resgatarRecompensaMissaoEvento(est, inv);
  assert.equal(res.ok, true);
  assert.equal(contarItemNaMochila(res.inv, 'terra_seca'), 2);
  assert.equal(contarItemNaMochila(res.inv, 'moeda'), inicial.missao!.recompensaMoedas);
});

test('ciclo completo Nível 1D (trazer_carne): gera área laranja de caça, consome carne crua da mochila e paga moedas', () => {
  const { missao } = gerarMissaoEventoParaDia(4, 's-carne', 0, 0, undefined, undefined, null, 'trazer_carne');
  assert.equal(missao.itemAlvo, 'carne_crua');
  assert.ok(missao.areaMapa, 'missão de caça deve exibir área laranja no mapa');
  assert.equal(missao.areaMapa.tipoVisual, 'area_laranja');
  assert.ok(missao.criaturaAlvo, 'missão de caça deve definir criaturaAlvo para spawn');

  const legada = garantirAreaMissaoCacada(
    { ...missao, areaMapa: undefined, criaturaAlvo: undefined },
    's-carne',
    0,
    0,
  );
  assert.ok(legada.areaMapa, 'missão salva antiga sem área deve ser reparada');
  assert.equal(legada.areaMapa.tipoVisual, 'area_laranja');
  assert.ok(legada.criaturaAlvo, 'missão salva antiga deve receber criaturaAlvo');

  let est: EstadoMissoesEvento = aceitarMissaoEvento({
    diaAtual: 4,
    horasAcumuladas: 0,
    status: 'disponivel',
    missao,
  });
  let inv = criarEstadoInventarioInicial();

  // Sem carne ainda não está pronta
  assert.equal(missaoProntaParaEntrega(est, inv), false);
  assert.equal(deveMostrarExclamacaoNpc(est, inv), false);

  // Com carne suficiente, fica pronta para entregar e acende o '!'
  inv = adicionarItemNaMochila(inv, 'carne_crua', missao.alvo + 2).inv;
  assert.equal(missaoProntaParaEntrega(est, inv), true);
  assert.equal(deveMostrarExclamacaoNpc(est, inv), true);
  assert.ok((formatarResumoHudMissao(est, inv) ?? '').includes('Volte ao aldeão'));

  const res = resgatarRecompensaMissaoEvento(est, inv);
  assert.equal(res.ok, true);
  assert.equal(contarItemNaMochila(res.inv, 'carne_crua'), 2);
  assert.equal(contarItemNaMochila(res.inv, 'moeda'), missao.recompensaMoedas);
});

test('ciclo completo Nível 2 (eliminar_monstros_fortes, item_perdido e mensagem_outra_vila)', () => {
  // 2A: Monstros fortes
  const mForte = gerarMissaoEventoParaDia(7, 's-lvl2', 0, 0, undefined, undefined, null, 'eliminar_monstros_fortes').missao;
  assert.equal(mForte.nivel, 2);
  assert.equal(mForte.areaMapa?.tipoVisual, 'area_laranja');
  let estF = aceitarMissaoEvento({ diaAtual: 7, horasAcumuladas: 0, status: 'disponivel', missao: mForte });
  for (let i = 0; i < mForte.alvo; i++) {
    estF = registrarAbateCriaturaMissao(estF, mForte.criaturaAlvo!, mForte.areaMapa!.mundoX, mForte.areaMapa!.mundoZ);
  }
  assert.equal(estF.status, 'pronta_entrega');

  // 2B: Item perdido longe
  const mItem = gerarMissaoEventoParaDia(8, 's-lvl2', 0, 0, undefined, undefined, null, 'item_perdido').missao;
  assert.equal(mItem.nivel, 2);
  assert.equal(mItem.areaMapa?.tipoVisual, 'item_perdido');
  assert.ok(Math.hypot(mItem.areaMapa!.mundoX, mItem.areaMapa!.mundoZ) >= 135);
  let estI = aceitarMissaoEvento({ diaAtual: 8, horasAcumuladas: 0, status: 'disponivel', missao: mItem });
  estI = registrarColetaItemPerdidoMissao(estI);
  assert.equal(estI.status, 'pronta_entrega');

  // 2C: Mensagem para outra vila distante
  const { missao: mVila, outraVilaGerada } = gerarMissaoEventoParaDia(
    9,
    's-lvl2',
    0,
    0,
    undefined,
    undefined,
    null,
    'mensagem_outra_vila',
  );
  assert.equal(mVila.nivel, 2);
  assert.equal(mVila.areaMapa?.tipoVisual, 'outra_vila');
  assert.ok(outraVilaGerada);
  assert.ok(Math.hypot(outraVilaGerada.mundoX, outraVilaGerada.mundoZ) >= 175);
  let estV = aceitarMissaoEvento({
    diaAtual: 9,
    horasAcumuladas: 0,
    status: 'disponivel',
    missao: mVila,
    outraVila: outraVilaGerada,
  });
  estV = registrarEntregaMensagemOutraVilaMissao(estV);
  assert.equal(estV.status, 'pronta_entrega');
  const resV = resgatarRecompensaMissaoEvento(estV, criarEstadoInventarioInicial());
  assert.equal(resV.ok, true);
  assert.equal(contarItemNaMochila(resV.inv, 'moeda'), mVila.recompensaMoedas);
});

test('escolherLocalOutraVilaNoMundo encontra terreno seco (0 água) longe da vila principal', () => {
  const params = { ...PARAMETROS_PADRAO, seed: 'teste-outra-vila-42' };
  const local = escolherLocalOutraVilaNoMundo(params, 0, 0, 180, 280, 'outra-vila-test');
  assert.ok(local.distDaVilaOrigem >= 175, 'Outra vila deve ficar bem longe: ' + local.distDaVilaOrigem);
  assert.equal(local.aguaCount, 0, 'Outra vila deve seguir a regra oficial de 0 tiles de água no raio de 27 tiles');
  assert.ok(local.alturaBase >= 0.25);
});

test('sanitizarEstadoMissoesEvento preserva saves válidos e ignora saves antigos/inválidos', () => {
  assert.equal(sanitizarEstadoMissoesEvento(null), null);
  assert.equal(sanitizarEstadoMissoesEvento(undefined), null);
  assert.equal(sanitizarEstadoMissoesEvento({}), null);
  const inicial = criarEstadoMissoesInicial('save-ok', 12, -8);
  const restaurado = sanitizarEstadoMissoesEvento(JSON.parse(JSON.stringify(inicial)));
  assert.ok(restaurado);
  assert.equal(restaurado.diaAtual, 1);
  assert.equal(restaurado.status, 'disponivel');
  assert.equal(restaurado.missao?.id, inicial.missao?.id);
});

test('Bando de Goblins (4): conta todos os 4 goblins da missão mesmo após perseguição longa e isola por missaoId', () => {
  const base = gerarMissaoEventoParaDia(2, 'seed-goblins-4', 0, 0, undefined, undefined, null, 'eliminar_goblins').missao;
  const missao4 = { ...base, alvo: 4, progresso: 0 };
  let est = aceitarMissaoEvento({
    diaAtual: 2,
    horasAcumuladas: 0,
    status: 'disponivel',
    missao: missao4,
  });

  // Goblin de outra missão antiga não deve contar
  est = registrarAbateCriaturaMissao(
    est,
    'goblin',
    missao4.areaMapa!.mundoX + 90,
    missao4.areaMapa!.mundoZ + 90,
    true,
    'outra-missao-id',
  );
  assert.equal(est.missao?.progresso, 0);

  // Todos os 4 goblins da missão contam mesmo se perseguirem o jogador 95m além da área laranja
  for (let k = 0; k < 4; k++) {
    est = registrarAbateCriaturaMissao(
      est,
      k === 3 ? 'goblin_neve' : 'goblin',
      missao4.areaMapa!.mundoX + 95,
      missao4.areaMapa!.mundoZ - 70,
      true,
      missao4.id,
    );
  }
  assert.equal(est.missao?.progresso, 4);
  assert.equal(est.status, 'pronta_entrega');
});

test('respawn silencioso na área da missão ocorre a cada 60s e repõe apenas monstros faltantes', () => {
  assert.equal(INTERVALO_RESPAWN_MISSAO_COMBATE_SEG, 60);
  assert.equal(calcularFaltantesRespawnMissao(4, 0, 4), 0);
  assert.equal(calcularFaltantesRespawnMissao(4, 1, 1), 2);
  assert.equal(calcularFaltantesRespawnMissao(4, 4, 0), 0);
});

test('desistir da missão encerra a tarefa do dia e gera nova missão no dia seguinte', () => {
  const { missao } = gerarMissaoEventoParaDia(2, 'seed-desistir', 0, 0, undefined, undefined, null, 'eliminar_goblins');
  let est: EstadoMissoesEvento = aceitarMissaoEvento({
    diaAtual: 2,
    horasAcumuladas: 0,
    status: 'disponivel',
    missao,
  });
  const inv = criarEstadoInventarioInicial();

  assert.equal(est.status, 'ativa');
  assert.ok(formatarResumoHudMissao(est, inv) !== null);

  est = desistirMissaoEvento(est);
  assert.equal(est.status, 'desistida_dia');
  assert.equal(est.missao, null);
  assert.equal(est.ultimoTipo, 'eliminar_goblins');
  assert.equal(deveMostrarExclamacaoNpc(est, inv), false);
  assert.equal(formatarResumoHudMissao(est, inv), null);

  // Eventos pós-desistência não reativam a missão abandonada
  const posAbate = registrarAbateCriaturaMissao(est, 'goblin', 0, 0, true, missao.id);
  assert.equal(posAbate.status, 'desistida_dia');

  // Save/load preserva o status desistida_dia
  const restaurado = sanitizarEstadoMissoesEvento(JSON.parse(JSON.stringify(est)));
  assert.ok(restaurado);
  assert.equal(restaurado.status, 'desistida_dia');

  // Mesmo dia não gera nova missão
  const mesmoDia = avancarTempoMissoesEvento(restaurado, 10, 4, 'seed-desistir', 0, 0);
  assert.equal(mesmoDia.novoDia, false);
  assert.equal(mesmoDia.estado.status, 'desistida_dia');
  assert.equal(deveMostrarExclamacaoNpc(mesmoDia.estado, inv), false);

  // Virando o dia (passando da meia-noite), surge uma nova missão disponível no NPC
  const diaSeguinte = avancarTempoMissoesEvento(mesmoDia.estado, 22, 8, 'seed-desistir', 0, 0);
  assert.equal(diaSeguinte.novoDia, true);
  assert.equal(diaSeguinte.estado.diaAtual, 3);
  assert.equal(diaSeguinte.estado.status, 'disponivel');
  assert.ok(diaSeguinte.estado.missao !== null);
  assert.notEqual(diaSeguinte.estado.missao.tipo, 'eliminar_goblins');
  assert.equal(deveMostrarExclamacaoNpc(diaSeguinte.estado, inv), true);
});


