import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { RecursosChao } from './recursosChao';
import { ehDropAnimalHex } from './dropsAnimaisHex';

test('drops de animais (carne_crua, carne_ave_crua, pena, couro) usam grupos 3D hexagonais e são coletáveis', () => {
  const rc = new RecursosChao();
  const ids: Array<{ id: number; item: 'carne_crua' | 'carne_ave_crua' | 'pena' | 'couro' }> = [
    { id: rc.adicionarDrop('carne_crua', 1, 2, 0, 0), item: 'carne_crua' },
    { id: rc.adicionarDrop('carne_ave_crua', 1, 4, 0, 0), item: 'carne_ave_crua' },
    { id: rc.adicionarDrop('pena', 2, 6, 0, 0), item: 'pena' },
    { id: rc.adicionarDrop('couro', 1, 8, 0, 0), item: 'couro' },
  ];

  assert.equal(ehDropAnimalHex('carne_crua'), true);
  assert.equal(ehDropAnimalHex('carne_ave_crua'), true);
  assert.equal(ehDropAnimalHex('pena'), true);
  assert.equal(ehDropAnimalHex('couro'), true);
  assert.equal(ehDropAnimalHex('osso'), false);

  assert.equal(rc.grupo.children.length, 4);
  for (const child of rc.grupo.children) {
    assert.ok(child instanceof THREE.Group, 'cada drop animal deve ser um THREE.Group multi-partes');
    assert.ok(child.children.length >= 1);
  }

  rc.atualizarDrops(1.5);
  const alvo = rc.buscarDropAlvo(new THREE.Vector3(0, 0.2, 0), new THREE.Vector3(1, 0, 0), 4.2);
  assert.ok(alvo !== null);
  assert.equal(alvo.itemId, 'carne_crua');

  for (const entry of ids) {
    const col = rc.coletarDrop(entry.id);
    assert.deepEqual(col?.itemId, entry.item);
  }
  assert.equal(rc.grupo.children.length, 0);
  rc.dispose();
});
