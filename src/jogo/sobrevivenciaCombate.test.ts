import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CUSTO_ENERGIA_CORRER_SEG,
  DURACAO_IMUNIDADE_ESQUIVA_SEG,
  ENERGIA_MIN_RETOMAR_CORRIDA,
  PAUSA_RECUPERACAO_ATAQUE_SEG,
  VEL_MOV_CORRER,
  VEL_MOV_MUITO_LENTO,
  VEL_MOV_NORMAL,
  atualizarPuxadaArco,
  atualizarRegenEnergia,
  avaliarColisaoArmaMonstro,
  avaliarMovimentoEnergiaTerreno,
  avancarTimerImunidade,
  calcularLookAtEsquiva,
  cancelarPuxadaArco,
  criarEstadoDuploToqueEsquiva,
  criarEstadoTensaoArco,
  estaPontoProjetadoVisivelNaTela,
  iniciarPuxadaArco,
  jogadorImuneADano,
  obterParametrosAtaqueArma,
  obterTamanhoBandoCriatura,
  registrarToqueEsquiva,
  sanitizarPosicaoEAlturaCriatura,
  soltarPuxadaArco,
  sortearPontoFugaAleatorio,
} from '../render/combateLogica';
import { CATALOGO_CRIATURAS } from '../render/criaturas/catalogo';
import {
  aplicarComidaSobrevivencia,
  aplicarSonoSobrevivencia,
  avancarSobrevivencia,
  calcularEnergiaMaximaSobrevivencia,
  calcularPenalidadeLaranjaSobrevivencia,
  energiaTravadaPorSobrevivencia,
  revelarAreaExplorada,
} from './sobrevivenciaLogica';

describe('combateLogica — estamina, exaustão, arco, bandos e colisão de arma', () => {
  it('calcula cooldown e custo de estamina distintos por tipo de arma', () => {
    const desarmado = obterParametrosAtaqueArma(null);
    const adaga = obterParametrosAtaqueArma('adaga');
    const machado = obterParametrosAtaqueArma('machado_pedra');
    const espada = obterParametrosAtaqueArma('espada_ferro');

    assert.ok(desarmado.custoEnergia > 0 && desarmado.cooldownSeg > 0);
    assert.ok(adaga.cooldownSeg < machado.cooldownSeg, 'adaga deve ser mais rápida que machado');
    assert.ok(adaga.custoEnergia < machado.custoEnergia, 'adaga deve gastar menos estamina que machado');
    assert.ok(espada.custoEnergia >= 15 && espada.cooldownSeg >= 0.45);
  });

  it('ataques rápidos consecutivos drenam a energia até 0 e pausam regeneração durante janela de exaustão', () => {
    const params = obterParametrosAtaqueArma('espada_ferro');
    let energia = 100;
    let pausa = 0;
    let golpes = 0;
    while (energia >= params.custoEnergia && golpes < 10) {
      energia -= params.custoEnergia;
      pausa = PAUSA_RECUPERACAO_ATAQUE_SEG;
      golpes++;
      // Simula tempo entre golpes (cooldown) — não deve regenerar durante a pausa!
      const pos = atualizarRegenEnergia(energia, 100, pausa, params.cooldownSeg, false, false);
      assert.equal(pos.energia, energia, 'não deve regenerar energia enquanto estiver na pausa pós-ataque');
      energia = pos.energia;
      pausa = pos.pausaRestanteSeg;
    }
    assert.ok(golpes >= 5 && golpes <= 7, `esperava 5..7 golpes até cansar, deu ${golpes}`);
    assert.ok(energia < params.custoEnergia, 'energia deve acabar após golpes seguidos');

    // Após esperar a pausa acabar, volta a regenerar gradualmente
    const aposPausa = atualizarRegenEnergia(energia, 100, 0, 1.0, false, false);
    assert.ok(aposPausa.energia > energia);
  });

  it('arco: exige pelo menos metade da puxada para disparar e cancela abaixo disso', () => {
    let arco = criarEstadoTensaoArco();
    arco = iniciarPuxadaArco(arco, 'arco_simples', true, true);
    assert.equal(arco.puxando, true);

    // Antes da metade da corda (< 0.5) cancela o disparo sem atirar
    const curto = soltarPuxadaArco(atualizarPuxadaArco(arco, 0.2), 10);
    assert.equal(curto.disparou, false);
    assert.equal(curto.proximo.puxando, false);

    // A partir da metade da puxada (>= 0.5) dispara, com força proporcional até a puxada cheia
    const meio = soltarPuxadaArco(atualizarPuxadaArco(arco, 0.42), 10);
    const cheio = soltarPuxadaArco(atualizarPuxadaArco(arco, 1.0), 10);
    assert.equal(meio.disparou, true);
    assert.equal(cheio.disparou, true);
    assert.ok(cheio.velocidade > meio.velocidade && cheio.dano > meio.dano);

    // Trocar de arma / cancelar zera puxada e soltar depois não dispara
    const cancelado = cancelarPuxadaArco();
    assert.equal(cancelado.puxando, false);
    assert.equal(soltarPuxadaArco(cancelado, 10).disparou, false);
  });

  it('gera bandos de 3 a 5 goblins e 2 a 3 lobos', () => {
    for (const r of [0, 0.25, 0.5, 0.99]) {
      const g = obterTamanhoBandoCriatura('goblin', () => r);
      const gn = obterTamanhoBandoCriatura('goblin_neve', () => r);
      const l = obterTamanhoBandoCriatura('lobo', () => r);
      const t = obterTamanhoBandoCriatura('troll', () => r);
      assert.ok(g >= 3 && g <= 5);
      assert.ok(gn >= 3 && gn <= 5);
      assert.ok(l >= 2 && l <= 3);
      assert.equal(t, 1);
    }
  });

  it('só aplica dano de monstro na janela ativa do golpe e quando a arma alcança o jogador', () => {
    const base = {
      monstroX: 0,
      monstroY: 0,
      monstroZ: 0,
      monstroYaw: 0,
      escala: 1.0,
      alcanceArma: 1.45,
      progressoAnim: 0.5,
      jogadorX: 0,
      jogadorY: 0.9,
      jogadorZ: 1.35,
    };

    assert.equal(avaliarColisaoArmaMonstro({ ...base, progressoAnim: 0.15 }).acertou, false);
    assert.equal(avaliarColisaoArmaMonstro({ ...base, progressoAnim: 0.85 }).acertou, false);
    assert.equal(avaliarColisaoArmaMonstro(base).acertou, true);
    assert.equal(avaliarColisaoArmaMonstro({ ...base, jogadorX: 2.8, jogadorZ: 0 }).acertou, false);
  });

  it('esquiva concede 1s de imunidade e exige inimigo visível dentro da tela', () => {
    assert.equal(DURACAO_IMUNIDADE_ESQUIVA_SEG, 1.0);
    let imu = DURACAO_IMUNIDADE_ESQUIVA_SEG;
    assert.equal(jogadorImuneADano(imu), true);
    imu = avancarTimerImunidade(imu, 0.5);
    assert.equal(jogadorImuneADano(imu), true);
    imu = avancarTimerImunidade(imu, 0.5);
    assert.equal(imu, 0);
    assert.equal(jogadorImuneADano(imu), false);

    assert.equal(estaPontoProjetadoVisivelNaTela(0, 0, 0.5), true);
    assert.equal(estaPontoProjetadoVisivelNaTela(0.95, -0.9, 0.2), true);
    assert.equal(estaPontoProjetadoVisivelNaTela(1.2, 0, 0.5), false);
    assert.equal(estaPontoProjetadoVisivelNaTela(0, 0, 1.2), false);
    assert.equal(estaPontoProjetadoVisivelNaTela(NaN, 0, 0.5), false);

    const lookDireito = calcularLookAtEsquiva({
      jogadorX: 3,
      jogadorY: 1.5,
      jogadorZ: 0,
      alvoX: 0,
      alvoY: 1.5,
      alvoZ: -4,
    });
    assert.ok(lookDireito);
    // Jogador foi para +X (direita), câmera precisa olhar para -X e -Z
    const frenteX = -Math.sin(lookDireito.yaw);
    const frenteZ = -Math.cos(lookDireito.yaw);
    assert.ok(frenteX < -0.5 && frenteZ < -0.6);

    // Duplo toque em A ou D ativa esquiva; toque único ou lento não ativa
    let estToque = criarEstadoDuploToqueEsquiva();
    const t1 = registrarToqueEsquiva(estToque, 'KeyA', 1000);
    assert.equal(t1.ativarEsquiva, false);
    estToque = t1.proximo;

    // Segundo toque em A dentro da janela ativa esquiva e limpa o estado
    const t2 = registrarToqueEsquiva(estToque, 'KeyA', 1180);
    assert.equal(t2.ativarEsquiva, true);
    estToque = t2.proximo;

    // Trocar de lado (A -> D) ou demorar mais que a janela não ativa
    const t3 = registrarToqueEsquiva(estToque, 'KeyA', 2000);
    const t4 = registrarToqueEsquiva(t3.proximo, 'KeyD', 2100);
    assert.equal(t4.ativarEsquiva, false);
    const t5 = registrarToqueEsquiva(t4.proximo, 'KeyD', 2600);
    assert.equal(t5.ativarEsquiva, false);
    const t6 = registrarToqueEsquiva(t5.proximo, 'KeyD', 2780);
    assert.equal(t6.ativarEsquiva, true);
  });

  it('recupera criatura que caiu em buraco infinito ou área fora do mapa para solo firme', () => {
    const recSemChao = sanitizarPosicaoEAlturaCriatura({
      x: 999,
      y: -35,
      z: 999,
      velY: -22,
      knockX: 4,
      knockZ: -3,
      ySoloCache: 2.25,
      ultSecoX: 12,
      ultSecoZ: -8,
      origemX: 10,
      origemZ: -10,
      alturaAmostra: null,
      ehAguaAmostra: false,
      centroVisual: 0.7,
    });
    assert.equal(recSemChao.recuperouAbismo, true);
    assert.equal(recSemChao.x, 12);
    assert.equal(recSemChao.z, -8);
    assert.equal(recSemChao.velY, 0);
    assert.equal(recSemChao.knockX, 0);

    const recQuedaSubsolo = sanitizarPosicaoEAlturaCriatura({
      x: 15,
      y: -4,
      z: 10,
      velY: -18,
      knockX: 0,
      knockZ: 0,
      ySoloCache: 2.0,
      ultSecoX: 15,
      ultSecoZ: 10,
      origemX: 10,
      origemZ: 10,
      alturaAmostra: 2.0,
      ehAguaAmostra: false,
      centroVisual: 0.7,
    });
    assert.equal(recQuedaSubsolo.recuperouAbismo, true);
    assert.equal(recQuedaSubsolo.y, 2.0);
    assert.equal(recQuedaSubsolo.velY, 0);
  });

  it('mover na água drena energia na mesma taxa da corrida e impede correr na água', () => {
    const correndoSeco = avaliarMovimentoEnergiaTerreno({
      naAgua: false,
      emInclinacao3: false,
      emInclinacao4: false,
      tentandoMover: true,
      querCorrer: true,
      energia: 100,
      dt: 1,
    });
    assert.equal(correndoSeco.correndo, true);
    assert.equal(correndoSeco.vel, VEL_MOV_CORRER);
    assert.equal(correndoSeco.energia, 100 - CUSTO_ENERGIA_CORRER_SEG);

    const movendoAguaComShift = avaliarMovimentoEnergiaTerreno({
      naAgua: true,
      emInclinacao3: false,
      emInclinacao4: false,
      tentandoMover: true,
      querCorrer: true,
      energia: 100,
      dt: 1,
    });
    assert.equal(movendoAguaComShift.correndo, false);
    assert.equal(movendoAguaComShift.vel, VEL_MOV_MUITO_LENTO);
    assert.equal(movendoAguaComShift.gastandoEnergia, true);
    assert.equal(movendoAguaComShift.energia, correndoSeco.energia);

    const paradoNaAgua = avaliarMovimentoEnergiaTerreno({
      naAgua: true,
      emInclinacao3: false,
      emInclinacao4: false,
      tentandoMover: false,
      querCorrer: true,
      energia: 80,
      dt: 1,
    });
    assert.equal(paradoNaAgua.correndo, false);
    assert.equal(paradoNaAgua.gastandoEnergia, false);
    assert.equal(paradoNaAgua.energia, 80);

    // Nadador (-30% e -60%) + penalidade climática (+50%)
    const nadoNivel1 = avaliarMovimentoEnergiaTerreno({
      naAgua: true,
      emInclinacao3: false,
      emInclinacao4: false,
      tentandoMover: true,
      querCorrer: false,
      energia: 100,
      dt: 1,
      multCustoGlobal: 1,
      multCustoNado: 0.7,
    });
    assert.ok(Math.abs(nadoNivel1.energia - (100 - CUSTO_ENERGIA_CORRER_SEG * 0.7)) < 1e-6);

    const nadoPotComFrio = avaliarMovimentoEnergiaTerreno({
      naAgua: true,
      emInclinacao3: false,
      emInclinacao4: false,
      tentandoMover: true,
      querCorrer: false,
      energia: 100,
      dt: 1,
      multCustoGlobal: 1.5,
      multCustoNado: 0.4,
    });
    assert.ok(
      Math.abs(nadoPotComFrio.energia - (100 - CUSTO_ENERGIA_CORRER_SEG * 1.5 * 0.4)) < 1e-6,
    );
  });

  it('para a corrida imediatamente ao esgotar energia e bloqueia retomada enquanto exausto', () => {
    const ultimoPasso = avaliarMovimentoEnergiaTerreno({
      naAgua: false,
      emInclinacao3: false,
      emInclinacao4: false,
      tentandoMover: true,
      querCorrer: true,
      energia: 1.5,
      dt: 0.05,
    });
    assert.equal(ultimoPasso.esgotouCorrida, true);
    assert.equal(ultimoPasso.correndo, false);
    assert.equal(ultimoPasso.vel, VEL_MOV_NORMAL);
    assert.equal(ultimoPasso.energia, 0);

    // Mesmo se regenerar um pouco abaixo do mínimo de retomada, exausto continua impedindo corrida
    const aindaExausto = avaliarMovimentoEnergiaTerreno({
      naAgua: false,
      emInclinacao3: false,
      emInclinacao4: false,
      tentandoMover: true,
      querCorrer: true,
      energia: ENERGIA_MIN_RETOMAR_CORRIDA - 2,
      dt: 0.05,
      exaustoCorrida: true,
    });
    assert.equal(aindaExausto.correndo, false);
    assert.equal(aindaExausto.vel, VEL_MOV_NORMAL);
    assert.equal(aindaExausto.gastandoEnergia, false);

    // Ao sair da exaustão com energia >= mínimo, pode voltar a correr normalmente
    const recuperado = avaliarMovimentoEnergiaTerreno({
      naAgua: false,
      emInclinacao3: false,
      emInclinacao4: false,
      tentandoMover: true,
      querCorrer: true,
      energia: ENERGIA_MIN_RETOMAR_CORRIDA,
      dt: 0.05,
      exaustoCorrida: false,
    });
    assert.equal(recuperado.correndo, true);
    assert.equal(recuperado.vel, VEL_MOV_CORRER);
    assert.equal(recuperado.esgotouCorrida, false);
  });

  it('montado a cavalo corre na velocidade de corrida sem gastar energia mesmo com energia baixa', () => {
    const montariaCorrendo = avaliarMovimentoEnergiaTerreno({
      naAgua: false,
      emInclinacao3: false,
      emInclinacao4: false,
      tentandoMover: true,
      querCorrer: true,
      energia: 0.2,
      dt: 1,
      exaustoCorrida: true,
      modoMontaria: true,
    });
    assert.equal(montariaCorrendo.correndo, true);
    assert.equal(montariaCorrendo.vel, VEL_MOV_CORRER);
    assert.equal(montariaCorrendo.gastandoEnergia, false);
    assert.equal(montariaCorrendo.energia, 0.2);
    assert.equal(montariaCorrendo.esgotouCorrida, false);

    const montariaNaAgua = avaliarMovimentoEnergiaTerreno({
      naAgua: true,
      emInclinacao3: false,
      emInclinacao4: false,
      tentandoMover: true,
      querCorrer: true,
      energia: 50,
      dt: 1,
      modoMontaria: true,
    });
    assert.equal(montariaNaAgua.correndo, false);
    assert.equal(montariaNaAgua.vel, VEL_MOV_MUITO_LENTO);
    assert.equal(montariaNaAgua.gastandoEnergia, true);
  });

  it('monstro_neves possui dobro de tamanho, vida e força e aldeão atacado sorteia fuga em qualquer direção', () => {
    const snow = CATALOGO_CRIATURAS.monstro_neves;
    assert.equal(snow.escala, 2.36);
    assert.equal(snow.vida, 250);
    assert.equal(snow.dano, 24);

    const pNorte = sortearPontoFugaAleatorio(10, 20, 14, () => 0);
    assert.ok(Math.abs((10 - pNorte.origemX) - 14) < 1e-6);
    assert.ok(Math.abs(20 - pNorte.origemZ) < 1e-6);

    const pOposto = sortearPontoFugaAleatorio(10, 20, 14, () => 0.5);
    assert.ok(Math.abs((10 - pOposto.origemX) + 14) < 1e-6);
    assert.ok(Math.abs(20 - pOposto.origemZ) < 1e-6);

    const pDiag = sortearPontoFugaAleatorio(10, 20, 14, () => 0.25);
    assert.ok(Math.abs((20 - pDiag.origemZ) - 14) < 1e-6);
  });
});

describe('sobrevivenciaLogica — fome (24h), sono (48h), barrinha laranja progressiva (150%) e névoa', () => {
  it('zera fome em 24h e sono em 48h de jogo', () => {
    const apos24h = avancarSobrevivencia({ fome: 100, sono: 100 }, 24);
    assert.equal(apos24h.fome, 0);
    assert.ok(Math.abs(apos24h.sono - 50) < 0.01);

    const apos48h = avancarSobrevivencia({ fome: 100, sono: 100 }, 48);
    assert.equal(apos48h.fome, 0);
    assert.equal(apos48h.sono, 0);
  });

  it('limita energia com barrinha laranja da direita para esquerda zerando aos 150% combinados faltando', () => {
    // 100/100 -> 0% laranja, max 100
    assert.equal(calcularPenalidadeLaranjaSobrevivencia({ fome: 100, sono: 100 }), 0);
    assert.equal(calcularEnergiaMaximaSobrevivencia({ fome: 100, sono: 100 }), 100);
    assert.equal(energiaTravadaPorSobrevivencia({ fome: 100, sono: 100 }), false);

    // 50/75 -> falta 50 + 25 = 75 -> 50% laranja, max 50
    assert.ok(Math.abs(calcularPenalidadeLaranjaSobrevivencia({ fome: 50, sono: 75 }) - 0.5) < 0.001);
    assert.ok(Math.abs(calcularEnergiaMaximaSobrevivencia({ fome: 50, sono: 75 }) - 50) < 0.01);
    assert.equal(energiaTravadaPorSobrevivencia({ fome: 50, sono: 75 }), false);

    // 0/50 -> falta 100 + 50 = 150 -> 100% laranja, max 0 (travada)
    assert.equal(calcularPenalidadeLaranjaSobrevivencia({ fome: 0, sono: 50 }), 1);
    assert.equal(calcularEnergiaMaximaSobrevivencia({ fome: 0, sono: 50 }), 0);
    assert.equal(energiaTravadaPorSobrevivencia({ fome: 0, sono: 50 }), true);

    // 25/25 -> falta 75 + 75 = 150 -> 100% laranja, max 0 (travada)
    assert.equal(calcularPenalidadeLaranjaSobrevivencia({ fome: 25, sono: 25 }), 1);
    assert.equal(calcularEnergiaMaximaSobrevivencia({ fome: 25, sono: 25 }), 0);
    assert.equal(energiaTravadaPorSobrevivencia({ fome: 25, sono: 25 }), true);
  });

  it('comer recupera fome rapidamente sem passar de 100', () => {
    const pos = aplicarComidaSobrevivencia({ fome: 30, sono: 60 }, 22);
    assert.ok(pos.fome > 60 && pos.fome <= 100);
    assert.equal(pos.sono, 60);
  });

  it('dormir restaura sono para 100% e desconta fome normalmente pelas horas dormidas', () => {
    const pos = aplicarSonoSobrevivencia({ fome: 80, sono: 20 }, 12);
    assert.equal(pos.sono, 100);
    assert.ok(Math.abs(pos.fome - 30) < 0.01);
  });

  it('revela células de névoa de guerra ao redor do jogador', () => {
    const set = new Set<string>();
    assert.equal(revelarAreaExplorada(set, 0, 0), true);
    assert.ok(set.size >= 9);
    assert.equal(revelarAreaExplorada(set, 0.5, 0.5), false);
  });
});
