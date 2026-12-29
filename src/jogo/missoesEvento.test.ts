import test from 'node:test';
import assert from 'node:assert/strict';
import { PARAMETROS_PADRAO } from '../tipos';
import { CATALOGO_CRIATURAS } from '../render/criaturas/catalogo';
import {
  adicionarItemNaMochila,
  contarItemNaMochila,
  criarEstadoInventarioInicial,
} from './inventarioLogica';
import {
  BUFF_CHEFE_NIVEL_3,
  DIAS_APENAS_NIVEL_1,
  DIAS_ATE_NIVEL_3,
  INTERVALO_RESPAWN_MISSAO_COMBATE_SEG,
  PASSOS_TUTORIAL_VILA,
  TIPOS_MISSAO_NIVEL_1,
  aceitarMissaoEvento,
  atualizarPosicaoEscoltaMissao,
  avancarTempoMissoesEvento,
  calcularFaltantesRespawnMissao,
  criarEstadoMissoesInicial,
  desistirMissaoEvento,
  deveMostrarExclamacaoNpc,
  escanearBiomasAoRedorVila,
  escolherLocalBeiraRioNoMundo,
  escolherLocalOutraVilaNoMundo,
  filtrarAnimaisCacaParaBioma,
  filtrarCriaturasComunsParaBioma,
  filtrarCriaturasGrandesParaBioma,
  formatarResumoHudMissao,
  garantirAreaMissaoCacada,
  garantirAreaMissaoColeta,
  gerarMissaoEventoParaDia,
  iniciarEscoltaMissao,
  itemColetaExisteNoBioma,
  missaoProntaParaEntrega,
  nivelMaximoParaDia,
  pularTutorialMissaoEvento,
  registrarAbateCriaturaMissao,
  registrarBauRuinaMissao,
  registrarColetaItemPerdidoMissao,
  registrarCristalSombrioDestruidoMissao,
  registrarEntregaMensagemOutraVilaMissao,
  registrarEstacaoConstruidaMissao,
  registrarVendaLojaMissao,
  resgatarRecompensaMissaoEvento,
  sanitizarEstadoMissoesEvento,
  type EstadoMissoesEvento,
} from './missoesEventoLogica';
import { xpRecompensaMissao } from './vilaProgressoLogica';

test('slime_sombrio usa floresta_sombria (id real de bioma) e não bosque_sombrio', () => {
  const biomas = CATALOGO_CRIATURAS.slime_sombrio.biomas;
  assert.ok(biomas.includes('floresta_sombria'));
  assert.ok(!biomas.includes('bosque_sombrio'));
});

test('regras de desbloqueio dos 3 níveis e XP (60 / 100 / 180)', () => {
  assert.equal(nivelMaximoParaDia(1), 1);
  assert.equal(nivelMaximoParaDia(DIAS_APENAS_NIVEL_1), 1);
  assert.equal(nivelMaximoParaDia(6), 2);
  assert.equal(nivelMaximoParaDia(DIAS_ATE_NIVEL_3), 2);
  assert.equal(nivelMaximoParaDia(16), 3);
  assert.equal(nivelMaximoParaDia(40), 3);
  assert.equal(xpRecompensaMissao(1), 60);
  assert.equal(xpRecompensaMissao(2), 100);
  assert.equal(xpRecompensaMissao(3), 180);
});

test('scanner e filtro de bioma: deserto nunca pede javali nem cogumelo; verme_areia só em deserto/dunas', () => {
  assert.ok(!filtrarAnimaisCacaParaBioma('deserto').includes('javali'));
  assert.equal(itemColetaExisteNoBioma('cogumelo', 'deserto'), false);
  assert.equal(itemColetaExisteNoBioma('cogumelo', 'floresta_temperada'), true);
  assert.ok(filtrarCriaturasGrandesParaBioma('dunas_deserto').includes('verme_areia'));
  assert.ok(!filtrarCriaturasGrandesParaBioma('floresta_temperada').includes('verme_areia'));
  assert.ok(filtrarCriaturasComunsParaBioma('bioma_inexistente_xyz').includes('esqueleto'));

  const params = { ...PARAMETROS_PADRAO, seed: 'seed-scan-biomas' };
  const scan = escanearBiomasAoRedorVila(params, 0, 0, 'planicie');
  assert.ok(typeof scan.biomaVila === 'string' && scan.biomaVila.length > 0);
  assert.ok(Array.isArray(scan.biomasVizinhos));
});

test('dias 1 a 5 sorteiam APENAS missões de Nível 1 na vila secundária', () => {
  const tiposVistos = new Set<string>();
  for (let s = 0; s < 30; s++) {
    const seed = 'seed-lvl1-' + s;
    for (let dia = 1; dia <= DIAS_APENAS_NIVEL_1; dia++) {
      const { missao } = gerarMissaoEventoParaDia(dia, seed, 20, 30);
      assert.equal(missao.nivel, 1);
      assert.ok((TIPOS_MISSAO_NIVEL_1 as readonly string[]).includes(missao.tipo));
      tiposVistos.add(missao.tipo);
    }
  }
  assert.ok(tiposVistos.size >= 4);
});

test('vila principal inicia no tutorial fixo de 10 passos; vila secundária pula o tutorial', () => {
  assert.equal(PASSOS_TUTORIAL_VILA.length, 10);
  const principal = criarEstadoMissoesInicial('seed-tut', 0, 0, undefined, 1, true);
  assert.equal(principal.missao?.tipo, 'tutorial_vila');
  assert.equal(principal.missao?.tutorialPasso, 1);
  assert.ok(/Zefa/.test(principal.missao?.historia ?? ''));

  const secundaria = criarEstadoMissoesInicial('seed-tut', 100, 100, undefined, 1, false);
  assert.notEqual(secundaria.missao?.tipo, 'tutorial_vila');

  // Aceitar, entregar 4 cordas e avançar para passo 2
  let est = aceitarMissaoEvento(principal);
  assert.equal(est.status, 'ativa');
  let inv = adicionarItemNaMochila(criarEstadoInventarioInicial(), 'corda', 4).inv;
  assert.equal(missaoProntaParaEntrega(est, inv), true);
  const res = resgatarRecompensaMissaoEvento(est, inv);
  assert.equal(res.ok, true);
  assert.equal(contarItemNaMochila(res.inv, 'corda'), 0);
  assert.equal(res.estado.tutorialPasso, 1);
  assert.equal(res.estado.missao?.tutorialPasso, 2);

  // Pular etapa avança direto para o passo 3
  const pulado = pularTutorialMissaoEvento(res.estado, 'seed-tut', 0, 0);
  assert.equal(pulado.tutorialPasso, 2);
  assert.equal(pulado.missao?.tutorialPasso, 3);

  // Concluir o último passo (10) já libera missão normal no mesmo dia
  let quaseFim = pulado;
  while ((quaseFim.missao?.tutorialPasso ?? 0) < PASSOS_TUTORIAL_VILA.length) {
    quaseFim = pularTutorialMissaoEvento(quaseFim, 'seed-tut', 0, 0);
  }
  assert.equal(quaseFim.missao?.tutorialPasso, PASSOS_TUTORIAL_VILA.length);
  const fimPronto: EstadoMissoesEvento = {
    ...aceitarMissaoEvento(quaseFim),
    status: 'pronta_entrega',
  };
  let invFim = criarEstadoInventarioInicial();
  for (const req of fimPronto.missao!.requisitosTutorial ?? []) {
    invFim = adicionarItemNaMochila(invFim, req.itemId, req.qtd).inv;
  }
  const posTut = resgatarRecompensaMissaoEvento(fimPronto, invFim, undefined, {
    seed: 'seed-tut',
    vilaMundoX: 0,
    vilaMundoZ: 0,
  });
  assert.equal(posTut.ok, true);
  assert.equal(posTut.estado.status, 'disponivel');
  assert.ok(posTut.estado.missao);
  assert.notEqual(posTut.estado.missao!.tipo, 'tutorial_vila');
});

test('apoio de material no tutorial quando bioma é escasso em madeira', () => {
  const scanDeserto = {
    biomaVila: 'deserto',
    nomeBiomaVila: 'Deserto',
    biomasVizinhos: [],
    versaoScan: 1,
  };
  const { missao } = gerarMissaoEventoParaDia(1, 's-des', 0, 0, undefined, undefined, null, undefined, {
    scanBiomas: scanDeserto,
    ehVilaPrincipal: true,
    tutorialPasso: 0,
  });
  const est: EstadoMissoesEvento = {
    diaAtual: 1,
    horasAcumuladas: 0,
    status: 'disponivel',
    missao,
    scanBiomas: scanDeserto,
    ehVilaPrincipal: true,
    tutorialPasso: 0,
  };
  const res = aceitarMissaoEvento(est, criarEstadoInventarioInicial());
  assert.equal(res.status, 'ativa');
  assert.ok(res.apoioEntregue && res.apoioEntregue.length > 0);
  assert.ok(contarItemNaMochila(res.invAtualizado!, 'fibra_grama') >= 8);
});

test('Nível 2 (locais especiais gated) e Nível 3 (chefes fortalecidos, picareta_ferro gating)', () => {
  const scanComVizinhos = {
    biomaVila: 'planicie',
    nomeBiomaVila: 'Planície',
    biomasVizinhos: [
      { biomaId: 'dunas_deserto', nome: 'Dunas do Deserto', amostrasSecas: 10, refMundoX: 250, refMundoZ: 0 },
      { biomaId: 'geleira', nome: 'Geleira', amostrasSecas: 8, refMundoX: 0, refMundoZ: 260 },
      { biomaId: 'pantano', nome: 'Pântano', amostrasSecas: 9, refMundoX: -250, refMundoZ: 0 },
    ],
    versaoScan: 1,
  };

  // Sem picareta de ferro, coracao_sombrio é substituído por chefe_expedicao
  const semPic = gerarMissaoEventoParaDia(18, 's-n3', 0, 0, undefined, undefined, null, 'coracao_sombrio', {
    scanBiomas: scanComVizinhos,
    contextoLocais: {
      podeFabricarPicaretaFerro: false,
      cristaisDisponiveis: [{ id: 'c1', mundoX: 210, mundoZ: 40 }],
    },
  });
  assert.equal(semPic.missao.tipo, 'chefe_expedicao');
  assert.equal(semPic.missao.nivel, 3);
  assert.equal(semPic.missao.buffChefe?.multVida, BUFF_CHEFE_NIVEL_3.multVida);
  assert.equal(semPic.missao.buffChefe?.multDano, BUFF_CHEFE_NIVEL_3.multDano);
  assert.equal(semPic.missao.buffChefe?.multEscala, BUFF_CHEFE_NIVEL_3.multEscala);

  // Com picareta de ferro e cristal ativo, coracao_sombrio é gerado e conclui ao destruir cristal
  const comPic = gerarMissaoEventoParaDia(18, 's-n3', 0, 0, undefined, undefined, null, 'coracao_sombrio', {
    scanBiomas: scanComVizinhos,
    contextoLocais: {
      podeFabricarPicaretaFerro: true,
      cristaisDisponiveis: [{ id: 'c1', mundoX: 210, mundoZ: 40 }],
    },
  });
  assert.equal(comPic.missao.tipo, 'coracao_sombrio');
  let estC = aceitarMissaoEvento({
    diaAtual: 18,
    horasAcumuladas: 0,
    status: 'disponivel',
    missao: comPic.missao,
    scanBiomas: scanComVizinhos,
  });
  estC = registrarCristalSombrioDestruidoMissao(estC, 'c1');
  assert.equal(estC.status, 'pronta_entrega');

  // Baú de ruína conclui heranca_ruinas
  const ruina = gerarMissaoEventoParaDia(9, 's-ruina', 0, 0, undefined, undefined, null, 'heranca_ruinas', {
    scanBiomas: scanComVizinhos,
    contextoLocais: {
      ruinasDisponiveis: [{ ruinasId: 'r1', bauId: 'ruina_bau_1', mundoX: 120, mundoZ: 80 }],
    },
  });
  assert.equal(ruina.missao.tipo, 'heranca_ruinas');
  let estR = aceitarMissaoEvento({ diaAtual: 9, horasAcumuladas: 0, status: 'disponivel', missao: ruina.missao });
  estR = registrarBauRuinaMissao(estR, 'ruina_bau_1');
  assert.equal(estR.status, 'pronta_entrega');
});

test('máquina de estado de resgate/escolta: esperando -> seguindo -> entregue ou caido', () => {
  const { missao } = gerarMissaoEventoParaDia(8, 's-esc', 0, 0, undefined, undefined, null, 'herbalista_perdido');
  assert.ok(missao.escolta);
  let est = aceitarMissaoEvento({ diaAtual: 8, horasAcumuladas: 0, status: 'disponivel', missao });
  assert.equal(est.missao?.escolta?.estado, 'esperando');

  est = iniciarEscoltaMissao(est);
  assert.equal(est.missao?.escolta?.estado, 'seguindo');
  assert.ok((formatarResumoHudMissao(est) ?? '').includes('Escolte'));

  // Chega perto do destino -> entregue e pronta para entrega
  const entregue = atualizarPosicaoEscoltaMissao(est, est.missao!.escolta!.destinoX + 4, est.missao!.escolta!.destinoZ, 50);
  assert.equal(entregue.missao?.escolta?.estado, 'entregue');
  assert.equal(entregue.status, 'pronta_entrega');

  // Se cair em combate -> falhou_dia
  const caida = atualizarPosicaoEscoltaMissao(est, 50, 50, 0);
  assert.equal(caida.missao?.escolta?.estado, 'caido');
  assert.equal(caida.status, 'falhou_dia');
  assert.equal(deveMostrarExclamacaoNpc(caida), false);
});

test('ciclo completo construir_estacao, combate, venda, caça, item perdido e mensagem', () => {
  const { missao: mEst } = gerarMissaoEventoParaDia(1, 's-est', 10, 10, undefined, undefined, null, 'construir_estacao');
  let est = aceitarMissaoEvento({ diaAtual: 1, horasAcumuladas: 0, status: 'disponivel', missao: mEst });
  assert.equal(registrarEstacaoConstruidaMissao(est, mEst.itemAlvo!, 200, 200, 10, 10).status, 'ativa');
  est = registrarEstacaoConstruidaMissao(est, mEst.itemAlvo!, 18, 14, 10, 10);
  assert.equal(est.status, 'pronta_entrega');
  const rEst = resgatarRecompensaMissaoEvento(est, criarEstadoInventarioInicial(), undefined, {
    seed: 's-est',
    vilaMundoX: 10,
    vilaMundoZ: 10,
  });
  assert.equal(rEst.ok, true);
  assert.equal(rEst.estado.status, 'disponivel');
  assert.ok(rEst.estado.missao);
  assert.notEqual(rEst.estado.missao!.id, mEst.id);
  assert.equal(deveMostrarExclamacaoNpc(rEst.estado), true);

  // Concluir segunda missão no mesmo dia também gera imediatamente outra missão distinta
  const proxAceita = aceitarMissaoEvento({
    ...rEst.estado,
    missao: { ...rEst.estado.missao!, progresso: rEst.estado.missao!.alvo },
    status: 'disponivel',
  });
  const proxPronta: EstadoMissoesEvento = { ...proxAceita, status: 'pronta_entrega' };
  const invRico = adicionarItemNaMochila(
    adicionarItemNaMochila(criarEstadoInventarioInicial(), 'carne_crua', 20).inv,
    'terra_seca',
    20,
  ).inv;
  const rEst2 = resgatarRecompensaMissaoEvento(proxPronta, invRico, undefined, {
    seed: 's-est',
    vilaMundoX: 10,
    vilaMundoZ: 10,
  });
  assert.equal(rEst2.ok, true);
  assert.equal(rEst2.estado.status, 'disponivel');
  assert.ok(rEst2.estado.missao);
  assert.notEqual(rEst2.estado.missao!.id, rEst.estado.missao!.id);

  // Apenas ao desistir a missão só volta no dia seguinte
  const desDia = desistirMissaoEvento(aceitarMissaoEvento(rEst2.estado));
  assert.equal(desDia.status, 'desistida_dia');
  assert.equal(desDia.missao, null);
  assert.equal(deveMostrarExclamacaoNpc(desDia), false);

  const diaSeg = avancarTempoMissoesEvento(desDia, 21, 9, 's-est', 10, 10);
  assert.equal(diaSeg.novoDia, true);
  assert.equal(diaSeg.estado.status, 'disponivel');
  assert.ok(diaSeg.estado.missao);

  // Combate
  for (const tipo of ['eliminar_goblins', 'eliminar_lobos'] as const) {
    const { missao } = gerarMissaoEventoParaDia(2, 's-comb', 0, 0, undefined, undefined, null, tipo);
    let e = aceitarMissaoEvento({ diaAtual: 2, horasAcumuladas: 0, status: 'disponivel', missao });
    for (let k = 0; k < missao.alvo; k++) {
      e = registrarAbateCriaturaMissao(e, missao.criaturaAlvo!, missao.areaMapa!.mundoX + 3, missao.areaMapa!.mundoZ - 2);
    }
    assert.equal(e.status, 'pronta_entrega');
  }

  // Venda + garantia de área legada
  const { missao: mVenda } = gerarMissaoEventoParaDia(3, 's-venda', 0, 0, undefined, undefined, null, 'vender_loja');
  assert.ok(garantirAreaMissaoColeta({ ...mVenda, areaMapa: undefined }, 's-venda', 0, 0).areaMapa);
  let eV = aceitarMissaoEvento({ diaAtual: 3, horasAcumuladas: 0, status: 'disponivel', missao: mVenda });
  eV = registrarVendaLojaMissao(eV, mVenda.itemAlvo!, mVenda.alvo);
  assert.equal(eV.status, 'pronta_entrega');

  // Caça + argila rio
  const { missao: mCarne } = gerarMissaoEventoParaDia(4, 's-carne', 0, 0, undefined, undefined, null, 'trazer_carne');
  assert.ok(garantirAreaMissaoCacada({ ...mCarne, areaMapa: undefined, criaturaAlvo: undefined }, 's-carne', 0, 0).areaMapa);
  assert.ok(Number.isFinite(escolherLocalBeiraRioNoMundo(PARAMETROS_PADRAO, 0, 0).mundoX));

  // Item perdido e mensagem outra vila
  const { missao: mItem } = gerarMissaoEventoParaDia(7, 's-ip', 0, 0, undefined, undefined, null, 'item_perdido');
  assert.equal(registrarColetaItemPerdidoMissao(aceitarMissaoEvento({ diaAtual: 7, horasAcumuladas: 0, status: 'disponivel', missao: mItem })).status, 'pronta_entrega');

  const { missao: mMsg, outraVilaGerada } = gerarMissaoEventoParaDia(8, 's-msg', 0, 0, undefined, undefined, null, 'mensagem_outra_vila');
  assert.ok(outraVilaGerada);
  assert.ok(escolherLocalOutraVilaNoMundo(undefined, 0, 0).distDaVilaOrigem >= 180);
  assert.equal(registrarEntregaMensagemOutraVilaMissao(aceitarMissaoEvento({ diaAtual: 8, horasAcumuladas: 0, status: 'disponivel', missao: mMsg })).status, 'pronta_entrega');

  // Desistência, respawn e sanitização retrocompatível
  const des = desistirMissaoEvento(aceitarMissaoEvento({ diaAtual: 2, horasAcumuladas: 0, status: 'disponivel', missao: mEst }));
  assert.equal(des.status, 'desistida_dia');
  assert.equal(INTERVALO_RESPAWN_MISSAO_COMBATE_SEG, 60);
  assert.equal(calcularFaltantesRespawnMissao(4, 1, 1), 2);
  const san = sanitizarEstadoMissoesEvento({ diaAtual: 3, horasAcumuladas: 10, status: 'disponivel', missao: mEst });
  assert.equal(san?.diaAtual, 3);
  assert.ok(Array.isArray(san?.ultimosModelos));
});
