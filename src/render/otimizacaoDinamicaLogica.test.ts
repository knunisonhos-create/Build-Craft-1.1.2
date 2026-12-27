import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AMOSTRAS_ABAIXO_PARA_REDUZIR,
  AMOSTRAS_ACIMA_PARA_RESTAURAR,
  COOLDOWN_REDUCAO_MS,
  COOLDOWN_RESTAURACAO_MS,
  FPS_LIMITE_OTIMIZACAO,
  PASSO_AJUSTE_CHUNKS,
  RAIO_CHUNKS_MAX,
  RAIO_CHUNKS_MIN,
  RAIO_CHUNKS_PADRAO,
  atualizarOtimizacaoDinamicaFps,
  calcularRaioPequenosEColetaveisChunks,
  criarEstadoOtimizacaoDinamica,
  definirHabilitadaOtimizacaoDinamica,
  definirRaioBaseOtimizacao,
  limitarRaioChunks,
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
    // Quad a distância 7 chunks não pertence ao streaming ativo e, fora da janela de 5.5,
    // deve ser coberto pela malha de horizonte (retorno false => não suprimir horizonte)
    const cobertoDist7 = quadHorizonteCobertoPorChunk(7, 0, 0, 0, 4, true, false);
    assert.equal(cobertoDist7, false);

    // Quad próximo dentro da janela inicial (dist 3 <= 5.5) permanece suprimido pelo terreno real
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

    // Mesmo com FPS baixo, não reduz enquanto estiver desativado
    const r1 = atualizarOtimizacaoDinamicaFps(estado, 15, 8000);
    const r2 = atualizarOtimizacaoDinamicaFps(r1.estado, 15, 8400);
    assert.equal(r2.mudouRaio, false);
    assert.equal(r2.estado.raioAtualChunks, 15);

    // Ao reativar, volta a responder normalmente a quedas de FPS
    estado = definirHabilitadaOtimizacaoDinamica(r2.estado, true, 9000);
    assert.equal(estado.habilitada, true);
    const r3 = atualizarOtimizacaoDinamicaFps(estado, 20, 11000);
    const r4 = atualizarOtimizacaoDinamicaFps(r3.estado, 20, 11400);
    assert.equal(r4.mudouRaio, true);
    assert.equal(r4.estado.raioAtualChunks, 13);
  });
});
