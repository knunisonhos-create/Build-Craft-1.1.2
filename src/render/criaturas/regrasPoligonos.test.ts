import assert from 'node:assert/strict';
import test from 'node:test';
import { CATALOGO_CRIATURAS } from './catalogo';
import { GerenciadorPeixes } from '../peixes';
import {
  LIMITE_POLIGONOS_CRIATURA_EM_CENA,
  LIMITE_POLIGONOS_CRIATURA_INDIVIDUAL,
  validarOrcamentoPoligonosCriatura,
} from './regrasPoligonos';

function instalarCanvasMock(): void {
  const noop = () => {};
  const ctx = {
    createImageData: (w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h,
    }),
    putImageData: noop,
    fillRect: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    fill: noop,
    stroke: noop,
    drawImage: noop,
    getImageData: (x: number, y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h,
    }),
  };
  (globalThis as Record<string, unknown>).document = {
    createElement: () => ({
      width: 32,
      height: 32,
      getContext: () => ctx,
    }),
  };
}

test('nenhum inimigo ou animal ultrapassa 6.000 triângulos (individual ou em cena)', () => {
  instalarCanvasMock();

  const violacoes: string[] = [];

  for (const def of Object.values(CATALOGO_CRIATURAS)) {
    const cache = { cache: new Map(), materiais: [], texturas: [], dispor: () => {} };
    const inst = def.criarModelo(cache, true);
    const rel = validarOrcamentoPoligonosCriatura(def.id, inst.root, def.maxAtivos);
    assert.equal(rel.limiteIndividual, LIMITE_POLIGONOS_CRIATURA_INDIVIDUAL);
    assert.equal(rel.limiteEmCena, LIMITE_POLIGONOS_CRIATURA_EM_CENA);
    if (!rel.aprovado) {
      violacoes.push(`${rel.id}: ${rel.motivo}`);
    }
  }

  const gp = new GerenciadorPeixes() as unknown as {
    criarModeloPeixe: (tipo: 'p' | 'm' | 'g') => { root: import('three').Object3D };
    dispose: () => void;
  };
  const peixeMod = gp.criarModeloPeixe('m');
  const relPeixe = validarOrcamentoPoligonosCriatura('peixe', peixeMod.root, 18);
  if (!relPeixe.aprovado) {
    violacoes.push(`${relPeixe.id}: ${relPeixe.motivo}`);
  }
  gp.dispose();

  assert.deepEqual(
    violacoes,
    [],
    `Criaturas acima do limite de 6.000 polígonos:\n${violacoes.join('\n')}`,
  );
});
