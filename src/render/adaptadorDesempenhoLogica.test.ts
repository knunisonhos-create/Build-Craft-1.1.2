import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AMOSTRAS_RECUPERAR_ADAPT,
  AMOSTRAS_REDUZIR_ADAPT,
  COOLDOWN_RECUPERAR_ADAPT_MS,
  COOLDOWN_REDUZIR_ADAPT_MS,
  atualizarEstadoAdaptadorGpu,
  criarEstadoAdaptadorGpu,
  deveAtualizarShadowMap,
  obterConfigAdaptativaRender,
  resetarEstadoAdaptadorGpu,
} from './adaptadorDesempenhoLogica';

test('níveis adaptativos escalam FXAA -> composer -> pixelRatio -> cadência de sombras', () => {
  const c0 = obterConfigAdaptativaRender(0, 'alta', 2, false);
  assert.equal(c0.pixelRatio, 1.5);
  assert.equal(c0.usarComposer, true);
  assert.equal(c0.usarFxaa, true);

  const c1 = obterConfigAdaptativaRender(1, 'alta', 2, false);
  assert.equal(c1.usarComposer, true);
  assert.equal(c1.usarFxaa, false);
  assert.equal(c1.pixelRatio, 1.5);

  const c2 = obterConfigAdaptativaRender(2, 'alta', 2, false);
  assert.equal(c2.usarComposer, false);
  assert.equal(c2.usarFxaa, false);
  assert.equal(c2.pixelRatio, 1.0);

  const c3 = obterConfigAdaptativaRender(3, 'alta', 2, false);
  assert.equal(c3.pixelRatio, 0.85);
  assert.ok(c3.intervaloSombraMovMs > c2.intervaloSombraMovMs);

  const c4 = obterConfigAdaptativaRender(4, 'alta', 2, false);
  assert.equal(c4.pixelRatio, 0.75);
  assert.ok(c4.intervaloSombraMovMs >= 150);

  // Software WebGL permanece estável sem composer/FXAA e pixelRatio 1
  const sw = obterConfigAdaptativaRender(4, 'alta', 2, true);
  assert.equal(sw.pixelRatio, 1);
  assert.equal(sw.usarComposer, false);
  assert.equal(sw.usarFxaa, false);

  // Qualidade média/baixa nunca ativa composer nem excede DPR 1.0
  const m0 = obterConfigAdaptativaRender(0, 'media', 2, false);
  assert.equal(m0.pixelRatio, 1.0);
  assert.equal(m0.usarComposer, false);
});

test('adaptador GPU sobe e desce níveis com histerese e cooldown', () => {
  let est = criarEstadoAdaptadorGpu();
  let t = 5000;

  // 1 amostra ruim não altera nível imediatamente
  let r = atualizarEstadoAdaptadorGpu(est, 22, t);
  est = r.estado;
  assert.equal(r.mudouNivel, false);
  assert.equal(est.nivel, 0);

  // Sustentar abaixo de 30 FPS sobe nível após AMOSTRAS_REDUZIR_ADAPT
  for (let i = 1; i < AMOSTRAS_REDUZIR_ADAPT; i++) {
    r = atualizarEstadoAdaptadorGpu(est, 22, t + i * 400);
    est = r.estado;
  }
  assert.equal(r.mudouNivel, true);
  assert.equal(est.nivel, 1);

  // Dentro do cooldown não sobe novamente
  r = atualizarEstadoAdaptadorGpu(est, 20, t + 600);
  est = r.estado;
  assert.equal(est.nivel, 1);

  // Após cooldown sobe para nível 2
  t += COOLDOWN_REDUZIR_ADAPT_MS + 1000;
  for (let i = 0; i < AMOSTRAS_REDUZIR_ADAPT; i++) {
    r = atualizarEstadoAdaptadorGpu(est, 20, t + i * 400);
    est = r.estado;
  }
  assert.equal(est.nivel, 2);

  // Recuperação gradual quando FPS >= 46
  t += COOLDOWN_RECUPERAR_ADAPT_MS + 1000;
  for (let i = 0; i < AMOSTRAS_RECUPERAR_ADAPT; i++) {
    r = atualizarEstadoAdaptadorGpu(est, 58, t + i * 400);
    est = r.estado;
  }
  assert.equal(r.mudouNivel, true);
  assert.equal(est.nivel, 1);

  const reset = resetarEstadoAdaptadorGpu(t + 5000);
  assert.equal(reset.nivel, 0);
});

test('deveAtualizarShadowMap reduz atualizações paradas sem perder resposta em movimento', () => {
  assert.equal(deveAtualizarShadowMap(100, -1, false, 33, 180), true);
  assert.equal(deveAtualizarShadowMap(150, 100, false, 33, 180), false);
  assert.equal(deveAtualizarShadowMap(290, 100, false, 33, 180), true);
  assert.equal(deveAtualizarShadowMap(120, 100, true, 33, 180), false);
  assert.equal(deveAtualizarShadowMap(140, 100, true, 33, 180), true);
});
