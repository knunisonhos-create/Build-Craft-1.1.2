import test from 'node:test';
import assert from 'node:assert/strict';
import { PARAMETROS_PADRAO } from '../tipos';
import { CATALOGO_CRIATURAS } from '../render/criaturas/catalogo';
import {
  ITENS_POSICIONAVEIS_CONSTRUCAO,
  adicionarItemNaMochila,
  contarItemNaMochila,
  criarEstadoInventarioInicial,
  ehItemPosicionavelConstrucao,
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
  contarPosseParaRequisitoTutorial,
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
  NIVEL_VILA_MISSAO_NIVEL_2,
  NIVEL_VILA_MISSAO_NIVEL_3,
  nivelMaximoMissao,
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
  assert.equal(NIVEL_VILA_MISSAO_NIVEL_2, 4);
  assert.equal(NIVEL_VILA_MISSAO_NIVEL_3, 7);
  assert.equal(nivelMaximoMissao(1, 1), 1);
  assert.equal(nivelMaximoMissao(1, 3), 1);
  assert.equal(nivelMaximoMissao(1, 4), 2);
  assert.equal(nivelMaximoMissao(1, 6), 2);
  assert.equal(nivelMaximoMissao(1, 7), 3);
  assert.equal(nivelMaximoMissao(1, 8), 3);
  assert.equal(nivelMaximoMissao(6, 1), 2);
  assert.equal(nivelMaximoMissao(16, 1), 3);
  assert.equal(xpRecompensaMissao(1), 60);
  assert.equal(xpRecompensaMissao(2), 100);
  assert.equal(xpRecompensaMissao(3), 180);
});

test('vilas nível 4+ oferecem missões de Nível 2 e nível 7+ oferecem Nível 3 mesmo no dia 1', () => {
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
  const niveisVila4 = new Set<number>();
  const niveisVila7 = new Set<number>();
  for (let s = 0; s < 40; s++) {
    const seed = 'seed-vila-lvl-' + s;
    const m4 = gerarMissaoEventoParaDia(1, seed, 20, 30, undefined, undefined, null, undefined, {
      nivelVila: 4,
      scanBiomas: scanComVizinhos,
    }).missao;
    assert.ok(m4.nivel <= 2);
    niveisVila4.add(m4.nivel);

    const m7 = gerarMissaoEventoParaDia(1, seed, 20, 30, undefined, undefined, null, undefined, {
      nivelVila: 7,
      scanBiomas: scanComVizinhos,
    }).missao;
    assert.ok(m7.nivel <= 3);
    niveisVila7.add(m7.nivel);
  }
  assert.ok(niveisVila4.has(2), 'vila nível 4 deve oferecer missões de Nível 2 no dia 1');
  assert.ok(niveisVila7.has(3), 'vila nível 7 deve oferecer missões de Nível 3 no dia 1');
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

  // Resgate pós-game (ultimo_sobrevivente) reutiliza ruína já existente quando não há caverna
  const resgateRuina = gerarMissaoEventoParaDia(20, 's-resg-ruina', 0, 0, undefined, undefined, null, 'ultimo_sobrevivente', {
    scanBiomas: scanComVizinhos,
    contextoLocais: {
      cavernasDisponiveis: [],
      ruinasDisponiveis: [{ ruinasId: 'ruina_existente_7', bauId: 'ruina_bau_7', mundoX: 190, mundoZ: -140 }],
    },
  });
  assert.equal(resgateRuina.missao.tipo, 'ultimo_sobrevivente');
  assert.equal(resgateRuina.missao.localEspecialId, 'ruina_existente_7');
  assert.equal(resgateRuina.missao.escolta?.mundoX, 190);
  assert.equal(resgateRuina.missao.escolta?.mundoZ, -140);
  assert.ok(resgateRuina.missao.historia.toLowerCase().includes('ruínas'));

  // Resgate nível 2 (lenco_gaiola) também reutiliza ruína existente sem criar novo local
  const gaiolaRuina = gerarMissaoEventoParaDia(10, 's-gaiola-ruina', 0, 0, undefined, undefined, null, 'lenco_gaiola', {
    scanBiomas: scanComVizinhos,
    contextoLocais: {
      acampamentosDisponiveis: [],
      cavernasDisponiveis: [],
      ruinasDisponiveis: [{ ruinasId: 'ruina_existente_3', bauId: 'ruina_bau_3', mundoX: -120, mundoZ: 95 }],
    },
  });
  assert.equal(gaiolaRuina.missao.tipo, 'lenco_gaiola');
  assert.equal(gaiolaRuina.missao.localEspecialId, 'ruina_existente_3');
  assert.equal(gaiolaRuina.missao.escolta?.mundoX, -120);
  assert.equal(gaiolaRuina.missao.escolta?.mundoZ, 95);
});

test('máquina de estado de resgate/escolta: esperando -> seguindo -> entregue ou caido', () => {
  const { missao } = gerarMissaoEventoParaDia(8, 's-esc', 0, 0, undefined, undefined, null, 'herbalista_perdido');
  assert.ok(missao.escolta);
  let est = aceitarMissaoEvento({ diaAtual: 8, horasAcumuladas: 0, status: 'disponivel', missao });
  assert.equal(est.missao?.escolta?.estado, 'esperando');

  est = iniciarEscoltaMissao(est);
  assert.equal(est.missao?.escolta?.estado, 'seguindo');
  assert.equal(est.missao?.areaMapa?.mundoX, est.missao?.escolta?.destinoX);
  assert.equal(est.missao?.areaMapa?.mundoZ, est.missao?.escolta?.destinoZ);
  assert.equal(est.missao?.areaMapa?.tipoVisual, 'escolta');
  assert.ok((est.missao?.areaMapa?.rotulo ?? '').includes('Escoltar'));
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

test('missão da fogueira (tut_04_fogueira) exige fogueira acesa na vila e não apenas no inventário', () => {
  let est = criarEstadoMissoesInicial('seed-fog', 0, 0, undefined, 1, true);
  while ((est.missao?.tutorialPasso ?? 0) < 4) {
    est = pularTutorialMissaoEvento(est, 'seed-fog', 0, 0);
  }
  assert.equal(est.missao?.modeloId, 'tut_04_fogueira');
  est = aceitarMissaoEvento(est);

  // Ter fogueira e pederneira apenas na mochila/barra NÃO conclui a missão
  let inv = adicionarItemNaMochila(criarEstadoInventarioInicial(), 'fogueira', 1).inv;
  inv = adicionarItemNaMochila(inv, 'pederneira_pedra', 1).inv;
  inv = { ...inv, construcaoBarra: ['fogueira', null, null, null, null] };
  assert.equal(missaoProntaParaEntrega(est, inv), false);
  assert.equal(missaoProntaParaEntrega(est, inv, new Set()), false);
  assert.equal(resgatarRecompensaMissaoEvento(est, inv, new Set()).ok, false);

  // Fogueira posicionada e acesa na vila + pederneira na mochila conclui e permite entregar
  const estacoesComFogueiraAcesa = new Set(['fogueira'] as const);
  assert.equal(missaoProntaParaEntrega(est, inv, estacoesComFogueiraAcesa), true);
  assert.equal(deveMostrarExclamacaoNpc(est, inv, estacoesComFogueiraAcesa), true);
  const res = resgatarRecompensaMissaoEvento(est, inv, estacoesComFogueiraAcesa);
  assert.equal(res.ok, true);
  assert.equal(res.estado.missao?.tutorialPasso, 5);
});

test('todas as missões de vila com item de construção exigem construção na vila (nunca apenas no inventário)', () => {
  const passosConstrucao = [4, 6, 7, 9, 10] as const;

  for (const passoAlvo of passosConstrucao) {
    let est = criarEstadoMissoesInicial('seed-constr-' + passoAlvo, 0, 0, undefined, 1, true);
    while ((est.missao?.tutorialPasso ?? 0) < passoAlvo) {
      est = pularTutorialMissaoEvento(est, 'seed-constr-' + passoAlvo, 0, 0);
    }
    est = aceitarMissaoEvento(est);
    const reqs = est.missao?.requisitosTutorial ?? [];
    const reqsConstrucao = reqs.filter((r) => ehItemPosicionavelConstrucao(r.itemId));
    assert.ok(reqsConstrucao.length > 0, `Passo ${passoAlvo} deve possuir item de construção`);

    let invApenasBolsa = criarEstadoInventarioInicial();
    let invSemConstrucao = criarEstadoInventarioInicial();
    for (const req of reqs) {
      invApenasBolsa = adicionarItemNaMochila(invApenasBolsa, req.itemId, req.qtd).inv;
      if (ehItemPosicionavelConstrucao(req.itemId)) {
        assert.equal(req.somenteNaVila, true, `Passo ${passoAlvo} (${req.itemId}) deve ter somenteNaVila`);
        invApenasBolsa = {
          ...invApenasBolsa,
          construcaoBarra: [req.itemId, null, null, null, null],
        };
      } else {
        invSemConstrucao = adicionarItemNaMochila(invSemConstrucao, req.itemId, req.qtd).inv;
      }
    }

    // Apenas ter o item de construção na mochila/barra NÃO conclui
    assert.equal(missaoProntaParaEntrega(est, invApenasBolsa), false);
    assert.equal(missaoProntaParaEntrega(est, invApenasBolsa, new Set()), false);
    assert.equal(deveMostrarExclamacaoNpc(est, invApenasBolsa, new Set()), false);
    assert.equal(resgatarRecompensaMissaoEvento(est, invApenasBolsa, new Set()).ok, false);

    // Construído na vila (presente em estacoesPresentes) + demais itens não-construção conclui
    const estacoesVila = new Set(reqsConstrucao.map((r) => r.itemId));
    assert.equal(missaoProntaParaEntrega(est, invSemConstrucao, estacoesVila), true);
    assert.equal(deveMostrarExclamacaoNpc(est, invSemConstrucao, estacoesVila), true);
    const entregue = resgatarRecompensaMissaoEvento(est, invSemConstrucao, estacoesVila, {
      seed: 'seed-constr-' + passoAlvo,
      vilaMundoX: 0,
      vilaMundoZ: 0,
    });
    assert.equal(entregue.ok, true);
  }

  // Qualquer item de construção em contarPosseParaRequisitoTutorial ignora mochila/barra mesmo sem flag manual
  for (const itemConstrucao of ITENS_POSICIONAVEIS_CONSTRUCAO) {
    let invItem = adicionarItemNaMochila(criarEstadoInventarioInicial(), itemConstrucao, 2).inv;
    invItem = { ...invItem, construcaoBarra: [itemConstrucao, null, null, null, null] };
    const req = { itemId: itemConstrucao, nome: itemConstrucao, qtd: 1, consumir: false };
    assert.equal(contarPosseParaRequisitoTutorial(req, invItem, new Set()), 0);
    assert.equal(contarPosseParaRequisitoTutorial(req, invItem, new Set([itemConstrucao])), 1);
  }

  // Missão normal construir_estacao também não conclui apenas tendo o item na mochila/barra
  const { missao: mEst } = gerarMissaoEventoParaDia(2, 's-est-inv', 50, 50, undefined, undefined, null, 'construir_estacao');
  const estNormal = aceitarMissaoEvento({
    diaAtual: 2,
    horasAcumuladas: 0,
    status: 'disponivel',
    missao: mEst,
  });
  let invEst = adicionarItemNaMochila(criarEstadoInventarioInicial(), mEst.itemAlvo!, 1).inv;
  if (ehItemPosicionavelConstrucao(mEst.itemAlvo)) {
    invEst = { ...invEst, construcaoBarra: [mEst.itemAlvo, null, null, null, null] };
  }
  assert.equal(missaoProntaParaEntrega(estNormal, invEst), false);
  assert.equal(resgatarRecompensaMissaoEvento(estNormal, invEst).ok, false);
});

test('missões para outra vila reutilizam vila existente sem gerar nova e dão 1 XP por 20 tiles', () => {
  const vilaExistente = {
    vilaId: 'vila_remota_2',
    nome: 'Aldeia do Norte',
    biomaId: 'taiga',
    mundoX: 300,
    mundoZ: 400,
    alturaBase: 5,
  };
  const res = gerarMissaoEventoParaDia(10, 'seed-reuso-vila', 0, 0, undefined, undefined, null, 'mensagem_outra_vila', {
    nivelVila: 5,
    contextoLocais: {
      vilasExistentes: [vilaExistente],
    },
  });
  assert.equal(res.outraVilaGerada, undefined, 'não deve gerar nova vila quando já existe vila no mapa');
  assert.equal(res.missao.destinoVilaId, 'vila_remota_2');
  const distEsperada = Math.hypot(300, 400); // 500 tiles
  assert.equal(res.missao.distanciaVilasTiles, Math.round(distEsperada));
  assert.equal(res.missao.xpRecompensa, Math.floor(distEsperada / 20)); // 25 XP
});


