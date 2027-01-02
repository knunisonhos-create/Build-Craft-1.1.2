import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { CavaloPrimeiraPessoa } from './cavaloPrimeiraPessoa';
import { validarPesoObjeto3D } from './guardaPesoObjetos';

function instalarCanvasMock(): void {
  const noop = () => {};
  const ctx = {
    createImageData: (w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h,
    }),
    putImageData: noop,
  };
  (globalThis as Record<string, unknown>).document = {
    createElement: () => ({
      width: 32,
      height: 32,
      getContext: () => ctx,
    }),
  };
}

test('CavaloPrimeiraPessoa exibe o corpo inteiro (frente, sela, garupa, cauda e patas até o chão) dentro do orçamento 3D', () => {
  instalarCanvasMock();
  const cena = new THREE.Scene();
  const cavalo = new CavaloPrimeiraPessoa(cena, false);

  assert.equal(cena.children.length, 1);
  const raiz = cena.children[0];
  const peso = validarPesoObjeto3D(raiz, 'CavaloPrimeiraPessoa');
  assert.equal(peso.permitido, true, peso.motivo);

  cavalo.atualizar(0.016, true, 12, 5, -8, Math.PI * 0.25, true, true, 0);
  assert.equal(raiz.visible, true);

  // Alinha ao eixo padrão para medir comprimento frente/trás e altura dos cascos
  cavalo.atualizar(0.016, true, 0, 0, 0, 0, false, false, 0);
  raiz.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(raiz);

  // Parte frontal (cabeça/focinho em -Z) e traseira completa (garupa/cauda em +Z)
  assert.ok(box.min.z < -0.9, `esperava frente estendida em -Z, obteve min.z=${box.min.z}`);
  assert.ok(box.max.z > 0.7, `esperava corpo traseiro/cauda em +Z, obteve max.z=${box.max.z}`);
  // Cascos tocam próximo de y=0 e cabeça/orelhas alcançam ~1.6m
  assert.ok(box.min.y <= 0.08 && box.min.y >= -0.15, `cascos fora do solo: min.y=${box.min.y}`);
  assert.ok(box.max.y >= 1.5, `altura da cabeça insuficiente: max.y=${box.max.y}`);

  cavalo.dispose();
  assert.equal(cena.children.length, 0);
});
