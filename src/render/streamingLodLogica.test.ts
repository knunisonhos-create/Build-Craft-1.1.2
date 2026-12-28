import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import { criarContextoGeracaoMundo } from '../gen/mundo/alturaChunk';
import { gerarChunk, obterCentroIlhaInicial } from '../gen/geracao';
import { hashSeed } from '../gen/ruido';
import { PARAMETROS_PADRAO, TAMANHO_CHUNK } from '../tipos';
import { construirMalhaChunk } from './malhaChunks';
import {
  COOLDOWN_TROCA_LOD_MS,
  DURACAO_SETTLE_ENTRADA_MS,
  HISTERESE_LOD_CHUNKS,
  OFFSET_SETTLE_ENTRADA_BLOCOS,
  RAIO_SEGURANCA_SEM_CANCELAR,
  avaliarVisibilidadeComHisterese,
  calcularJanelaReusoCacheHorizonte,
  calcularLimitesLod,
  calcularLodAlvoComHisterese,
  calcularMargemRecenterHorizonte,
  calcularOffsetSettleEntrada,
  calcularOrcamentoUploadAdaptativo,
  calcularPredicaoPrefetch,
  calcularPrioridadePrefetch,
  deveAceitarResultadoWorker,
  deveDespacharTrabalhoWorker,
  deveRequisitarChunkLod,
  tarefaEhObsoleta,
} from './streamingLodLogica';

test('histerese e cooldown impedem thrashing em bordas de LOD e permitem upgrade rápido', () => {
  const { limLod1, limLod2 } = calcularLimitesLod(15, 15, false);
  // Chunk ainda sem malha recebe LOD puro imediato
  assert.equal(calcularLodAlvoComHisterese(limLod1 + 0.5, 0, limLod1, limLod2, 0), 2);
  // Chunk em LOD 1 permanece em LOD 1 dentro da banda de histerese
  assert.equal(
    calcularLodAlvoComHisterese(limLod1 + HISTERESE_LOD_CHUNKS * 0.5, 1, limLod1, limLod2, COOLDOWN_TROCA_LOD_MS + 10),
    1,
  );
  // Mesmo além da histerese, respeita cooldown antes de degradar
  assert.equal(
    calcularLodAlvoComHisterese(limLod1 + HISTERESE_LOD_CHUNKS + 0.5, 1, limLod1, limLod2, COOLDOWN_TROCA_LOD_MS * 0.5),
    1,
  );
  // Após cooldown e fora da banda, degrada para LOD 2
  assert.equal(
    calcularLodAlvoComHisterese(limLod1 + HISTERESE_LOD_CHUNKS + 0.5, 1, limLod1, limLod2, COOLDOWN_TROCA_LOD_MS + 1),
    2,
  );
  // Ao se aproximar de volta, upgrade 2->1 acontece sem esperar cooldown
  assert.equal(calcularLodAlvoComHisterese(limLod1 - 0.3, 2, limLod1, limLod2, 10), 1);
  // Upgrade 4->2 também responde imediatamente
  assert.equal(calcularLodAlvoComHisterese(limLod2 - 0.3, 4, limLod1, limLod2, 10), 2);
});

test('visibilidade de props/grama/recursos aplica histerese sem cintilar no limite', () => {
  assert.equal(avaliarVisibilidadeComHisterese(false, 8.0, 8.0), true);
  assert.equal(avaliarVisibilidadeComHisterese(false, 8.2, 8.0), false);
  assert.equal(avaliarVisibilidadeComHisterese(true, 8.5, 8.0), true);
  assert.equal(avaliarVisibilidadeComHisterese(true, 9.2, 8.0), false);
  assert.equal(avaliarVisibilidadeComHisterese(true, 1.0, 0), false);
});

test('deduplicação impede reconstruções repetidas e rejeita resposta atrasada de menor detalhe', () => {
  assert.equal(deveRequisitarChunkLod('GERANDO', 1, 0, 2, 0), false);
  assert.equal(deveRequisitarChunkLod('ATIVO', 1, 0, 1, 0), false);
  assert.equal(deveRequisitarChunkLod('ATIVO', 1, 0, 2, 0), true);
  assert.equal(deveRequisitarChunkLod('PRONTO_MALHA', 4, 1, 2, 0), false);
  assert.equal(deveRequisitarChunkLod('PRONTO_MALHA', 4, 4, 1, 0), true);
  assert.equal(deveAceitarResultadoWorker('PRONTO_MALHA', 1, 4, 1), false);
  assert.equal(deveAceitarResultadoWorker('PRONTO_MALHA', 4, 1, 1), true);
  assert.equal(deveAceitarResultadoWorker('DESCARREGANDO', 0, 1, 1), false);
});

test('acomodação vertical de entrada suaviza de -offset até 0 com ease-out cúbico', () => {
  const o0 = calcularOffsetSettleEntrada(0);
  const oMid = calcularOffsetSettleEntrada(DURACAO_SETTLE_ENTRADA_MS * 0.5);
  const oEnd = calcularOffsetSettleEntrada(DURACAO_SETTLE_ENTRADA_MS);
  assert.equal(o0, -OFFSET_SETTLE_ENTRADA_BLOCOS);
  assert.ok(oMid > o0 && oMid < 0, `meio deve estar entre ${o0} e 0, recebeu ${oMid}`);
  assert.equal(oEnd, 0);
});

test('lodOverride remesha dados em cache sem mutar dados.lod e mantém continuidade/baixa contagem de triângulos', () => {
  const params = { ...PARAMETROS_PADRAO, seed: 'bench-lod-2026' };
  const ctx = criarContextoGeracaoMundo(params.seed, hashSeed(params.seed), params);
  const [sx, sz] = obterCentroIlhaInicial(params);
  const ccx = Math.floor(sx / TAMANHO_CHUNK);
  const ccz = Math.floor(sz / TAMANHO_CHUNK);

  const base = gerarChunk(ccx, ccz, params.seed, 1, params, ctx);
  assert.equal(base.dados.lod, 1);

  const t2 = performance.now();
  const r2 = construirMalhaChunk(base.dados, ctx.seedNum, ctx.ruidoCor, params, false, 2);
  const msLod2 = performance.now() - t2;

  const t4 = performance.now();
  const r4 = construirMalhaChunk(base.dados, ctx.seedNum, ctx.ruidoCor, params, false, 4);
  const msLod4 = performance.now() - t4;

  assert.equal(base.dados.lod, 1, 'lodOverride não pode mutar dados.lod');
  assert.ok(r2.malhaTerreno && r4.malhaTerreno && base.malhaTerreno);

  const tris1 = base.malhaTerreno.indices.length / 3;
  const tris2 = r2.malhaTerreno.indices.length / 3;
  const tris4 = r4.malhaTerreno.indices.length / 3;
  assert.ok(tris2 < tris1 && tris4 < tris2, `esperado tris4 < tris2 < tris1, obtido ${tris4}, ${tris2}, ${tris1}`);
  assert.ok(msLod2 < 50 && msLod4 < 50, `remesh LOD 2/4 em cache deve ser rápido (${msLod2.toFixed(2)}ms, ${msLod4.toFixed(2)}ms)`);
});

test('prefetch por velocidade desloca centro e prioriza cone frontal, urgentes e área visível', () => {
  // Parado: sem lookahead, segue apenas direção da câmera
  const parado = calcularPredicaoPrefetch(0, 0, 0, 0, 1, 0, 15, TAMANHO_CHUNK, false);
  assert.equal(parado.lookaheadChunks, 0);
  assert.equal(parado.dirX, 1);
  assert.equal(parado.dirZ, 0);
  assert.equal(parado.emMovimentoRapido, false);

  // Correndo para +Z enquanto olha em diagonal: vetor de velocidade domina o lookahead
  const rapido = calcularPredicaoPrefetch(0, 0, 0, 18, 0.2, 0.98, 15, TAMANHO_CHUNK, false);
  assert.ok(rapido.lookaheadChunks > 1.5, `esperado lookahead > 1.5, recebeu ${rapido.lookaheadChunks}`);
  assert.ok(rapido.predCz >= 1, `esperado predCz >= 1, recebeu ${rapido.predCz}`);
  assert.equal(rapido.emMovimentoRapido, true);

  // Prioridade: imediato > visível à frente > visível atrás > reserva à frente
  const pUrgente = calcularPrioridadePrefetch(0, 2, 2, rapido.dirX, rapido.dirZ, rapido.velNorm, 1, true);
  const pFrente = calcularPrioridadePrefetch(0, 8, 8, rapido.dirX, rapido.dirZ, rapido.velNorm, 1, true);
  const pTras = calcularPrioridadePrefetch(0, -8, 8, rapido.dirX, rapido.dirZ, rapido.velNorm, 1, true);
  const pReserva = calcularPrioridadePrefetch(0, 16, 16, rapido.dirX, rapido.dirZ, rapido.velNorm, 4, false);
  assert.ok(pUrgente < pFrente && pFrente < pTras && pFrente < pReserva);
});

test('cancelamento de tarefas obsoletas poda atrás da câmera em giro brusco mas poupa raio seguro', () => {
  const raioGen = 12;
  // Fora do alcance sempre cancela
  assert.equal(tarefaEhObsoleta(15, 0, 15, 1, 0, raioGen, false), true);
  // Sem giro brusco, mantém chunk atrás dentro do alcance
  assert.equal(tarefaEhObsoleta(-9, 0, 9, 1, 0, raioGen, false), false);
  // Em giro brusco, poda chunk distante atrás da nova direção
  assert.equal(tarefaEhObsoleta(-9, 0, 9, 1, 0, raioGen, true), true);
  // Em giro brusco, poupa chunks colados ao jogador (sem buracos ao olhar para trás)
  assert.equal(
    tarefaEhObsoleta(-RAIO_SEGURANCA_SEM_CANCELAR, 0, RAIO_SEGURANCA_SEM_CANCELAR, 1, 0, raioGen, true),
    false,
  );
  // Em giro brusco, mantém chunks à frente
  assert.equal(tarefaEhObsoleta(9, 0, 9, 1, 0, raioGen, true), false);
});

test('orçamento adaptativo reduz uploads e reserva quando FPS cai e controla despacho de reserva', () => {
  const critico = calcularOrcamentoUploadAdaptativo(20, 4, false, 3);
  const baixo = calcularOrcamentoUploadAdaptativo(28, 4, false, 3);
  const estavel = calcularOrcamentoUploadAdaptativo(38, 4, false, 3);
  const alto = calcularOrcamentoUploadAdaptativo(60, 4, false, 3);

  assert.equal(critico.maxUploads, 1);
  assert.equal(critico.permitirUploadReserva, false);
  assert.equal(critico.maxWorkersAtivos, 1);
  assert.ok(critico.orcamentoMs < baixo.orcamentoMs && baixo.orcamentoMs < estavel.orcamentoMs && estavel.orcamentoMs < alto.orcamentoMs);
  assert.equal(estavel.permitirUploadReserva, true);
  assert.ok(alto.maxUploads >= estavel.maxUploads);

  // Nunca despacha geração extra de reserva quando fila de reserva atingiu o limite
  assert.equal(deveDespacharTrabalhoWorker(critico.maxReservaPronta, critico.maxReservaPronta, false, false), false);
  // Chunks visíveis ou remeshes baratos continuam sendo despachados
  assert.equal(deveDespacharTrabalhoWorker(critico.maxReservaPronta, critico.maxReservaPronta, true, false), true);
  assert.equal(deveDespacharTrabalhoWorker(critico.maxReservaPronta, critico.maxReservaPronta, false, true), true);
});

test('geração procedural permanece determinística após remesh de LOD e não altera dados base', () => {
  const params = { ...PARAMETROS_PADRAO, seed: 'det-stream-check' };
  const ctx = criarContextoGeracaoMundo(params.seed, hashSeed(params.seed), params);
  const [sx, sz] = obterCentroIlhaInicial(params);
  const ccx = Math.floor(sx / TAMANHO_CHUNK);
  const ccz = Math.floor(sz / TAMANHO_CHUNK);

  const a = gerarChunk(ccx, ccz, params.seed, 1, params, ctx);
  const b = gerarChunk(ccx, ccz, params.seed, 1, params, ctx);
  assert.deepEqual(a.dados.lajes, b.dados.lajes);
  assert.deepEqual(a.dados.tile, b.dados.tile);
  assert.deepEqual(a.dados.tipoAgua, b.dados.tipoAgua);

  const remesh2 = construirMalhaChunk(a.dados, ctx.seedNum, ctx.ruidoCor, params, false, 2);
  assert.ok(remesh2.malhaTerreno);
  // Dados base continuam bit-a-bit idênticos à geração original
  assert.deepEqual(a.dados.lajes, b.dados.lajes);
  assert.deepEqual(a.dados.tile, b.dados.tile);
});

test('limites de LOD concentram detalhe próximo e cache de horizonte reaproveita janela deslizante', () => {
  const lim = calcularLimitesLod(25, 25, false);
  assert.ok(lim.limLod1 <= 7.5, `LOD 1 deve permanecer próximo ao jogador (recebeu ${lim.limLod1})`);
  assert.ok(lim.limLod2 > lim.limLod1);

  const margem = calcularMargemRecenterHorizonte(36, 15);
  assert.ok(margem >= 6 && margem <= 18);

  // Deslocamento positivo de +6 células numa grade 72x72 reaproveita 66 células de largura (>91%)
  const posShift = calcularJanelaReusoCacheHorizonte(10, 16, 72);
  assert.equal(posShift.srcXIni, 6);
  assert.equal(posShift.dstXIni, 0);
  assert.equal(posShift.largura, 66);

  // Deslocamento negativo de -6 células reaproveita 66 células em destino deslocado
  const negShift = calcularJanelaReusoCacheHorizonte(16, 10, 72);
  assert.equal(negShift.srcXIni, 0);
  assert.equal(negShift.dstXIni, 6);
  assert.equal(negShift.largura, 66);

  // Teleporte maior que lado descarta cache antigo
  const tele = calcularJanelaReusoCacheHorizonte(0, 100, 72);
  assert.equal(tele.largura, 0);
});

