import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FATOR_ZOOM_MAPA_EM_0,
  FATOR_ZOOM_MAPA_EM_40,
  FATOR_ZOOM_MAPA_EM_MENOS_40,
  PASSO_ZOOM_MAPA_BOTAO,
  PASSO_ZOOM_MAPA_RODA,
  ZOOM_MAPA_PCT_MAX,
  ZOOM_MAPA_PCT_MIN,
  ZOOM_MAPA_PCT_PADRAO,
  fatorZoomMapa,
  limitarZoomMapaPct,
  passoZoomMapa,
  pxPorTileMapa,
  rotuloZoomMapa,
} from './mapaZoomLogica';

test('limites do zoom do mapa: -40% a 40%, padrão dentro do intervalo', () => {
  assert.equal(ZOOM_MAPA_PCT_MIN, -40);
  assert.equal(ZOOM_MAPA_PCT_MAX, 40);
  assert.ok(ZOOM_MAPA_PCT_PADRAO >= -40 && ZOOM_MAPA_PCT_PADRAO <= 40);
  assert.equal(limitarZoomMapaPct(-75), -40);
  assert.equal(limitarZoomMapaPct(-40), -40);
  assert.equal(limitarZoomMapaPct(-15), -15);
  assert.equal(limitarZoomMapaPct(0), 0);
  assert.equal(limitarZoomMapaPct(22), 22);
  assert.equal(limitarZoomMapaPct(40), 40);
  assert.equal(limitarZoomMapaPct(180), 40);
  assert.equal(limitarZoomMapaPct(Number.NaN), ZOOM_MAPA_PCT_PADRAO);
});

test('-40% enquadra o mapa mundi de 10.000 blocos e 40% mantém o antigo máximo 0,4', () => {
  assert.ok(fatorZoomMapa(-40) > 0);
  assert.ok(pxPorTileMapa(-40) > 0);
  assert.ok(Math.abs(fatorZoomMapa(-40) - FATOR_ZOOM_MAPA_EM_MENOS_40) < 1e-12);
  assert.ok(Math.abs(fatorZoomMapa(0) - FATOR_ZOOM_MAPA_EM_0) < 1e-12);
  assert.ok(Math.abs(fatorZoomMapa(40) - FATOR_ZOOM_MAPA_EM_40) < 1e-12);
  assert.ok(Math.abs(fatorZoomMapa(40) - 0.4) < 1e-12);
  // Em -40%, 10.000 blocos ocupam ~480px (cabe inteiro na tela).
  assert.ok(10000 * pxPorTileMapa(-40) <= 520);
  // Em 0% a escala continua 5× menor que em 40%.
  assert.ok(Math.abs(pxPorTileMapa(40) / pxPorTileMapa(0) - 5) < 1e-9);
  // Escala cresce de forma estritamente monotônica de -40% a 40%.
  let anterior = pxPorTileMapa(-40);
  for (let p = -39; p <= 40; p++) {
    const atual = pxPorTileMapa(p);
    assert.ok(atual > anterior, `escala deve crescer em ${p}%`);
    anterior = atual;
  }
  assert.equal(pxPorTileMapa(-100), pxPorTileMapa(-40));
  assert.equal(pxPorTileMapa(1000), pxPorTileMapa(40));
});

test('passos dos botões e da roda respeitam -40% e 40%', () => {
  assert.equal(passoZoomMapa(40, 1, PASSO_ZOOM_MAPA_BOTAO), 40);
  assert.equal(passoZoomMapa(-40, -1, PASSO_ZOOM_MAPA_BOTAO), -40);
  assert.equal(passoZoomMapa(40, -1, PASSO_ZOOM_MAPA_BOTAO), 36);
  assert.equal(passoZoomMapa(-40, 1, PASSO_ZOOM_MAPA_BOTAO), -36);
  assert.equal(passoZoomMapa(39, 1, PASSO_ZOOM_MAPA_RODA), 40);
  assert.equal(passoZoomMapa(-39, -1, PASSO_ZOOM_MAPA_RODA), -40);

  let p = ZOOM_MAPA_PCT_PADRAO;
  const vistos = new Set<number>([p]);
  for (let i = 0; i < 40; i++) {
    p = passoZoomMapa(p, -1, PASSO_ZOOM_MAPA_BOTAO);
    vistos.add(p);
    assert.ok(p >= -40 && p <= 40);
  }
  assert.equal(p, -40);
  for (let i = 0; i < 50; i++) {
    p = passoZoomMapa(p, 1, PASSO_ZOOM_MAPA_RODA);
    vistos.add(p);
    assert.ok(p >= -40 && p <= 40);
  }
  assert.equal(p, 40);
  assert.ok(vistos.has(-40) && vistos.has(0) && vistos.has(40));
});

test('rótulo exibido fica sempre entre -40% e 40%', () => {
  assert.equal(rotuloZoomMapa(-40), '-40%');
  assert.equal(rotuloZoomMapa(0), '0%');
  assert.equal(rotuloZoomMapa(40), '40%');
  assert.equal(rotuloZoomMapa(-63), '-40%');
  assert.equal(rotuloZoomMapa(180), '40%');
  for (let p = -80; p <= 700; p += 0.5) {
    const n = Number(rotuloZoomMapa(p).replace('%', ''));
    assert.ok(n >= -40 && n <= 40, `rótulo fora do intervalo para ${p}: ${n}`);
  }
});
