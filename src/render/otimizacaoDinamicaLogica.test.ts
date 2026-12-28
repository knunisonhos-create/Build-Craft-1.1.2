import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AMOSTRAS_ABAIXO_PARA_REDUZIR,
  AMOSTRAS_ACIMA_PARA_RESTAURAR,
  COOLDOWN_EXPANSAO_HORIZONTE_MS,
  COOLDOWN_RECUPERACAO_PROTECAO_MS,
  COOLDOWN_REDUCAO_MS,
  COOLDOWN_REDUCAO_PROTECAO_MS,
  COOLDOWN_RESTAURACAO_MS,
  FPS_LIMITE_OTIMIZACAO,
  PASSO_AJUSTE_CHUNKS,
  RAIO_CHUNKS_MAX,
  RAIO_CHUNKS_MIN,
  RAIO_CHUNKS_PADRAO,
  RAIO_HORIZONTE_MAX,
  RAIO_HORIZONTE_PADRAO,
  atualizarControladorAlcance,
  atualizarOtimizacaoDinamicaFps,
  calcularConfigReflexoAgua,
  calcularRaioPequenosEColetaveisChunks,
  criarControladorAlcance,
  criarEstadoOtimizacaoDinamica,
  definirHabilitadaOtimizacaoDinamica,
  definirRaioBaseOtimizacao,
  limitarRaioChunks,
  suavizarAlcanceVisual,
} from './otimizacaoDinamicaLogica';
import { quadHorizonteCobertoPorChunk } from './horizonteLogica';

describe('Otimização Dinâmica de FPS e distância de arbustos/coletáveis/frutos', () => {
  it('limita o raio configurado dentro do intervalo permitido até 25 chunks', () => {
    assert.equal(RAIO_CHUNKS_MAX, 25);
    assert.equal(RAIO_CHUNKS_PADRAO, 15);
    assert.equal(limitarRaioChunks(10), 10);
    assert.equal(limitarRaioChunks(25), 25);
    assert.equal(limitarRaioChunks(1), RAIO_CHUNKS_MIN);
    assert.equal(limitarRaioChunks(30), RAIO_CHUNKS_MAX);
    assert.equal(limitarRaioChunks(Number.NaN), RAIO_CHUNKS_PADRAO);
    assert.equal(criarEstadoOtimizacaoDinamica().raioBaseChunks, 15);
  });

  it('reduz progressivamente a distância de chunks quando FPS cai abaixo de 30 e respeita o mínimo', () => {
    let estado = criarEstadoOtimizacaoDinamica(10);
    let tempo = 5000;

    // Primeira amostra abaixo de 30 acumula sem reduzir imediatamente (anti-jitter)
    let res = atualizarOtimizacaoDinamicaFps(estado, 24, tempo);
    estado = res.estado;
    assert.equal(res.mudouRaio, false);
    assert.equal(estado.raioAtualChunks, 10);
    assert.equal(estado.amostrasAbaixo30, 1);

    // Segunda amostra consecutiva abaixo de 30 reduz em PASSO_AJUSTE_CHUNKS (10 -> 8)
    tempo += 400;
    res = atualizarOtimizacaoDinamicaFps(estado, 25, tempo);
    estado = res.estado;
    assert.equal(res.mudouRaio, true);
    assert.equal(estado.raioAtualChunks, 10 - PASSO_AJUSTE_CHUNKS);
    assert.equal(estado.otimizacaoAtiva, true);

    // Dentro do cooldown de redução, mesmo com amostras extras, aguarda COOLDOWN_REDUCAO_MS
    for (let i = 0; i < AMOSTRAS_ABAIXO_PARA_REDUZIR; i++) {
      res = atualizarOtimizacaoDinamicaFps(estado, 22, tempo + 200 * (i + 1));
      estado = res.estado;
      assert.equal(res.mudouRaio, false);
    }

    // Após cooldown, reduz até o piso RAIO_CHUNKS_MIN (8 -> 6 -> 4)
    tempo += COOLDOWN_REDUCAO_MS + 100;
    res = atualizarOtimizacaoDinamicaFps(estado, 20, tempo);
    estado = res.estado;
    assert.equal(res.mudouRaio, true);
    assert.equal(estado.raioAtualChunks, 6);

    tempo += COOLDOWN_REDUCAO_MS + 100;
    for (let i = 0; i < AMOSTRAS_ABAIXO_PARA_REDUZIR; i++) {
      res = atualizarOtimizacaoDinamicaFps(estado, 18, tempo + i * 350);
      estado = res.estado;
    }
    assert.equal(estado.raioAtualChunks, RAIO_CHUNKS_MIN);

    // Não cai abaixo de RAIO_CHUNKS_MIN
    tempo += COOLDOWN_REDUCAO_MS * 2;
    for (let i = 0; i < AMOSTRAS_ABAIXO_PARA_REDUZIR + 2; i++) {
      res = atualizarOtimizacaoDinamicaFps(estado, 12, tempo + i * 400);
      estado = res.estado;
      assert.equal(res.mudouRaio, false);
      assert.equal(estado.raioAtualChunks, RAIO_CHUNKS_MIN);
    }
  });

  it('mantém o raio estável exatamente em 30 FPS sem oscilar', () => {
    let estado = criarEstadoOtimizacaoDinamica(10);
    const res1 = atualizarOtimizacaoDinamicaFps(estado, 24, 5000);
    estado = res1.estado;
    assert.equal(estado.amostrasAbaixo30, 1);

    const resExact = atualizarOtimizacaoDinamicaFps(estado, FPS_LIMITE_OTIMIZACAO, 5500);
    estado = resExact.estado;
    assert.equal(resExact.mudouRaio, false);
    assert.equal(estado.raioAtualChunks, 10);
    assert.equal(estado.amostrasAbaixo30, 0);
    assert.equal(estado.amostrasAcima30, 0);
  });

  it('restaura progressivamente até a configuração normal quando FPS sobe acima de 30', () => {
    let estado = criarEstadoOtimizacaoDinamica(10);
    let tempo = 5000;

    // Força redução até 6 chunks
    for (let passo = 0; passo < 2; passo++) {
      tempo += COOLDOWN_REDUCAO_MS + 100;
      for (let i = 0; i < AMOSTRAS_ABAIXO_PARA_REDUZIR; i++) {
        tempo += 400;
        estado = atualizarOtimizacaoDinamicaFps(estado, 22, tempo).estado;
      }
    }
    assert.equal(estado.raioAtualChunks, 6);
    assert.equal(estado.otimizacaoAtiva, true);

    // Sobe FPS acima de 30: exige AMOSTRAS_ACIMA_PARA_RESTAURAR e COOLDOWN_RESTAURACAO_MS
    tempo += COOLDOWN_RESTAURACAO_MS + 100;
    for (let i = 0; i < AMOSTRAS_ACIMA_PARA_RESTAURAR - 1; i++) {
      const r = atualizarOtimizacaoDinamicaFps(estado, 48, tempo + i * 350);
      estado = r.estado;
      assert.equal(r.mudouRaio, false);
    }
    const rRestaura1 = atualizarOtimizacaoDinamicaFps(estado, 55, tempo + 1500);
    estado = rRestaura1.estado;
    assert.equal(rRestaura1.mudouRaio, true);
    assert.equal(estado.raioAtualChunks, 8);
    assert.equal(estado.otimizacaoAtiva, true);

    // Segundo degrau de restauração volta exatamente para a configuração normal (10)
    tempo += 1500 + COOLDOWN_RESTAURACAO_MS + 100;
    for (let i = 0; i < AMOSTRAS_ACIMA_PARA_RESTAURAR; i++) {
      estado = atualizarOtimizacaoDinamicaFps(estado, 60, tempo + i * 400).estado;
    }
    assert.equal(estado.raioAtualChunks, 10);
    assert.equal(estado.otimizacaoAtiva, false);
  });

  it('atualiza a configuração normal do jogador via definirRaioBaseOtimizacao', () => {
    let estado = criarEstadoOtimizacaoDinamica(10);
    estado = atualizarOtimizacaoDinamicaFps(estado, 20, 5000).estado;
    estado = atualizarOtimizacaoDinamicaFps(estado, 20, 5400).estado;
    assert.equal(estado.raioAtualChunks, 8);

    const redefinido = definirRaioBaseOtimizacao(estado, 25, 6000);
    assert.equal(redefinido.raioBaseChunks, 25);
    assert.equal(redefinido.raioAtualChunks, 25);
    assert.equal(redefinido.otimizacaoAtiva, false);
  });

  it('calcula a distância de arbustos, coletáveis e frutos como metade dos chunks (ou 0 em voo)', () => {
    assert.equal(calcularRaioPequenosEColetaveisChunks(25, false), 12.5);
    assert.equal(calcularRaioPequenosEColetaveisChunks(10, false), 5);
    assert.equal(calcularRaioPequenosEColetaveisChunks(8, false), 4);
    assert.equal(calcularRaioPequenosEColetaveisChunks(6, false), 3);
    assert.equal(calcularRaioPequenosEColetaveisChunks(4, false), 2);
    assert.equal(calcularRaioPequenosEColetaveisChunks(25, true), 0);
  });

  it('permite que o horizonte pré-renderizado cubra quads externos quando o raio cai para 4 chunks', () => {
    const cobertoDist7 = quadHorizonteCobertoPorChunk(7, 0, 0, 0, 4, true, false);
    assert.equal(cobertoDist7, false);

    const cobertoDist3 = quadHorizonteCobertoPorChunk(3, 0, 0, 0, 4, true, false);
    assert.equal(cobertoDist3, true);
  });

  it('restaura o raio base imediatamente ao desativar o modo dinâmico e ignora quedas de FPS', () => {
    let estado = criarEstadoOtimizacaoDinamica(15);
    estado = atualizarOtimizacaoDinamicaFps(estado, 20, 5000).estado;
    estado = atualizarOtimizacaoDinamicaFps(estado, 20, 5400).estado;
    assert.equal(estado.raioAtualChunks, 13);
    assert.equal(estado.otimizacaoAtiva, true);

    estado = definirHabilitadaOtimizacaoDinamica(estado, false, 6000);
    assert.equal(estado.habilitada, false);
    assert.equal(estado.raioAtualChunks, 15);
    assert.equal(estado.otimizacaoAtiva, false);

    const r1 = atualizarOtimizacaoDinamicaFps(estado, 15, 8000);
    const r2 = atualizarOtimizacaoDinamicaFps(r1.estado, 15, 8400);
    assert.equal(r2.mudouRaio, false);
    assert.equal(r2.estado.raioAtualChunks, 15);

    estado = definirHabilitadaOtimizacaoDinamica(r2.estado, true, 9000);
    assert.equal(estado.habilitada, true);
    const r3 = atualizarOtimizacaoDinamicaFps(estado, 20, 11000);
    const r4 = atualizarOtimizacaoDinamicaFps(r3.estado, 20, 11400);
    assert.equal(r4.mudouRaio, true);
    assert.equal(r4.estado.raioAtualChunks, 13);
  });
});

describe('Controlador Adaptativo Unificado (Horizonte, Chunks Detalhados e Proteção de FPS)', () => {
  it('expande apenas o horizonte macro acima de 40 FPS quando há margem de CPU/GPU/uploads/memória', () => {
    let ctrl = criarControladorAlcance(15, true, RAIO_HORIZONTE_PADRAO);
    let t = 5000;

    // Sem margem (CPU alta / uploads pendentes), não expande mesmo acima de 50 FPS
    for (let i = 0; i < 4; i++) {
      t += COOLDOWN_EXPANSAO_HORIZONTE_MS;
      ctrl = atualizarControladorAlcance(
        ctrl,
        { fps: 55, cpuFrameMs: 19, gpuFrameMs: 10, uploadsPendentes: 9, chunksAtivos: 800, pressaoMemoria: 0.4 },
        t,
      ).estado;
    }
    assert.equal(ctrl.raioHorizonteChunks, RAIO_HORIZONTE_PADRAO);
    assert.equal(ctrl.raioChunksDetalhados, 15);

    // Com margem real e > 40 FPS, expande gradualmente o horizonte mantendo chunks detalhados enxutos
    for (let i = 0; i < 12; i++) {
      t += COOLDOWN_EXPANSAO_HORIZONTE_MS + 100;
      ctrl = atualizarControladorAlcance(
        ctrl,
        { fps: 58, cpuFrameMs: 7.5, gpuFrameMs: 8.0, uploadsPendentes: 1, chunksAtivos: 900, pressaoMemoria: 0.35 },
        t,
      ).estado;
    }
    assert.ok(ctrl.raioHorizonteChunks > RAIO_HORIZONTE_PADRAO);
    assert.ok(ctrl.raioHorizonteChunks <= RAIO_HORIZONTE_MAX);
    assert.equal(ctrl.raioChunksDetalhados, 15);
  });

  it('mantém alcance entre 35 e 40 FPS e trava aumento + reduz secundárias entre 30 e 35 FPS', () => {
    let ctrl = criarControladorAlcance(15, true, RAIO_HORIZONTE_PADRAO);
    let t = 3000;

    // Entre 35 e 40 FPS: estável sem mudanças
    for (let i = 0; i < 6; i++) {
      t += 1200;
      const res = atualizarControladorAlcance(
        ctrl,
        { fps: 38, cpuFrameMs: 12, gpuFrameMs: 12, uploadsPendentes: 2, chunksAtivos: 800, pressaoMemoria: 0.4 },
        t,
      );
      ctrl = res.estado;
      assert.equal(res.mudouHorizonte, false);
      assert.equal(res.mudouChunks, false);
    }
    assert.equal(ctrl.faixaAtual, 'estavel');
    assert.equal(ctrl.nivelProtecao, 0);

    // Entre 30 e 35 FPS: modo preventivo ativa redução de tarefas secundárias sem cortar chunks
    t += COOLDOWN_REDUCAO_PROTECAO_MS + 100;
    for (let i = 0; i < 3; i++) {
      t += 450;
      ctrl = atualizarControladorAlcance(
        ctrl,
        { fps: 32, cpuFrameMs: 16, gpuFrameMs: 16, uploadsPendentes: 4, chunksAtivos: 900, pressaoMemoria: 0.5 },
        t,
      ).estado;
    }
    assert.equal(ctrl.faixaAtual, 'preventivo');
    assert.equal(ctrl.nivelProtecao, 1);
    assert.equal(ctrl.reduzirTarefasSecundarias, true);
    assert.equal(ctrl.raioChunksDetalhados, 15);
  });

  it('abaixo de 30 FPS corta custos na ordem correta antes de reduzir chunks detalhados e recupera gradualmente', () => {
    let ctrl = criarControladorAlcance(14, true, RAIO_HORIZONTE_PADRAO);
    let t = 5000;
    const niveisVistos: number[] = [];

    // Degraus progressivos abaixo de 30 FPS
    for (let passo = 0; passo < 7; passo++) {
      t += COOLDOWN_REDUCAO_PROTECAO_MS + 100;
      ctrl = atualizarControladorAlcance(
        ctrl,
        { fps: 22, cpuFrameMs: 26, gpuFrameMs: 25, uploadsPendentes: 10, chunksAtivos: 1200, pressaoMemoria: 0.6 },
        t,
      ).estado;
      t += 400;
      ctrl = atualizarControladorAlcance(
        ctrl,
        { fps: 22, cpuFrameMs: 26, gpuFrameMs: 25, uploadsPendentes: 10, chunksAtivos: 1200, pressaoMemoria: 0.6 },
        t,
      ).estado;
      niveisVistos.push(ctrl.nivelProtecao);

      if (ctrl.nivelProtecao === 2) {
        assert.ok(ctrl.escalaObjetosPequenos < 0.5);
        assert.equal(ctrl.permitirUploadReserva, false);
        assert.equal(ctrl.sombrasPermitidas, true);
        assert.equal(ctrl.raioChunksDetalhados, 14);
      }
      if (ctrl.nivelProtecao === 3) {
        assert.equal(ctrl.escalaObjetosPequenos, 0);
        assert.equal(ctrl.sombrasPermitidas, false);
        assert.equal(ctrl.escalaGrama, 0);
        assert.equal(ctrl.raioChunksDetalhados, 14);
      }
      if (ctrl.nivelProtecao === 4) {
        assert.ok(ctrl.escalaObjetosGrandes < 1);
        assert.ok(ctrl.raioHorizonteChunks < RAIO_HORIZONTE_PADRAO);
      }
    }
    assert.ok(niveisVistos.includes(2));
    assert.ok(niveisVistos.includes(3));
    assert.ok(niveisVistos.includes(4));
    assert.equal(ctrl.nivelProtecao, 5);
    assert.ok(ctrl.raioChunksDetalhados < 14, 'No nível crítico deve reduzir chunks detalhados');

    // Recuperação gradual ao subir acima de 40 FPS
    const chunksCritico = ctrl.raioChunksDetalhados;
    for (let passo = 0; passo < 10; passo++) {
      t += COOLDOWN_RECUPERACAO_PROTECAO_MS + 100;
      for (let s = 0; s < 4; s++) {
        t += 400;
        ctrl = atualizarControladorAlcance(
          ctrl,
          { fps: 58, cpuFrameMs: 7, gpuFrameMs: 7, uploadsPendentes: 1, chunksAtivos: 700, pressaoMemoria: 0.3 },
          t,
        ).estado;
      }
    }
    assert.ok(ctrl.raioChunksDetalhados > chunksCritico);
    assert.equal(ctrl.raioChunksDetalhados, 14);
    assert.equal(ctrl.nivelProtecao, 0);
    assert.equal(ctrl.sombrasPermitidas, true);
    assert.equal(ctrl.escalaGrama, 1);
  });

  it('suavizarAlcanceVisual converge monotonicamente sem saltos abruptos', () => {
    let val = 56;
    for (let i = 0; i < 10; i++) {
      const prox = suavizarAlcanceVisual(val, 80, 0.05);
      assert.ok(prox > val && prox <= 80);
      val = prox;
    }
  });

  it('ajusta reflexo da água, vento da vegetação, partículas e bump conforme o degrau de FPS e tipo de GPU', () => {
    // Qualidade alta com folga (> 40 FPS): reflexo planar nítido e vento ativo
    const ctrlFolga = criarControladorAlcance(15, true);
    assert.equal(ctrlFolga.nivelReflexoAgua, 3);
    assert.equal(ctrlFolga.ventoVegetacaoPermitido, true);
    assert.equal(ctrlFolga.particulasExtrasEscala, 1.0);
    assert.equal(ctrlFolga.bumpTerrenoPermitido, true);

    const cfgAlta = calcularConfigReflexoAgua(ctrlFolga.nivelReflexoAgua, 'alta', false, false, true);
    assert.equal(cfgAlta.modo, 'planar');
    assert.ok(cfgAlta.escalaResolucao >= 0.3 && cfgAlta.intervaloMs <= 60);

    // Software GL ou qualidade baixa usa fallback analítico de céu (sem RT planar extra)
    const cfgSw = calcularConfigReflexoAgua(3, 'alta', true, false, true);
    assert.equal(cfgSw.modo, 'ceu');
    const cfgBaixa = calcularConfigReflexoAgua(3, 'baixa', false, false, true);
    assert.equal(cfgBaixa.modo, 'ceu');

    // Submerso desliga reflexo de superfície
    const cfgSubmerso = calcularConfigReflexoAgua(3, 'alta', false, true, true);
    assert.equal(cfgSubmerso.modo, 'desligado');

    // Faixa preventiva (30–35 FPS): pausa vento e reduz partículas antes de desligar reflexo planar
    let ctrl = criarControladorAlcance(15, true);
    let t = 2000;
    for (let i = 0; i < 3; i++) {
      t += 650;
      ctrl = atualizarControladorAlcance(
        ctrl,
        { fps: 32, cpuFrameMs: 17, gpuFrameMs: 16, uploadsPendentes: 3, chunksAtivos: 800, pressaoMemoria: 0.45 },
        t,
      ).estado;
    }
    assert.equal(ctrl.nivelProtecao, 1);
    assert.equal(ctrl.ventoVegetacaoPermitido, false);
    assert.equal(ctrl.nivelReflexoAgua, 2);
    assert.ok(ctrl.particulasExtrasEscala < 1.0 && ctrl.particulasExtrasEscala > 0);
    const cfgPreventivo = calcularConfigReflexoAgua(ctrl.nivelReflexoAgua, 'alta', false, false, true);
    assert.equal(cfgPreventivo.modo, 'planar');
    assert.ok(cfgPreventivo.escalaResolucao < cfgAlta.escalaResolucao);

    // Em proteção severa (nível >= 3), reflexo planar cai para modo céu econômico
    for (let p = 0; p < 3; p++) {
      t += COOLDOWN_REDUCAO_PROTECAO_MS + 100;
      ctrl = atualizarControladorAlcance(
        ctrl,
        { fps: 22, cpuFrameMs: 26, gpuFrameMs: 25, uploadsPendentes: 8, chunksAtivos: 950, pressaoMemoria: 0.6 },
        t,
      ).estado;
      t += 400;
      ctrl = atualizarControladorAlcance(
        ctrl,
        { fps: 22, cpuFrameMs: 26, gpuFrameMs: 25, uploadsPendentes: 8, chunksAtivos: 950, pressaoMemoria: 0.6 },
        t,
      ).estado;
    }
    assert.ok(ctrl.nivelProtecao >= 3);
    assert.equal(ctrl.nivelReflexoAgua, 0);
    assert.equal(ctrl.particulasExtrasEscala, 0);
    assert.equal(ctrl.bumpTerrenoPermitido, false);
    const cfgProtegido = calcularConfigReflexoAgua(ctrl.nivelReflexoAgua, 'alta', false, false, true);
    assert.equal(cfgProtegido.modo, 'ceu');
  });
});

