import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { obterDropsCriatura } from './combateLogica';
import { ehDropAnimalHex } from './dropsAnimaisHex';
import {
  FabricaDropsCriaturasHex,
  IDS_DROPS_CRIATURAS_HEX,
  ehDropCriaturaHex,
} from './dropsCriaturasHex';
import { RecursosChao } from './recursosChao';

const TODOS_TIPOS_CRIATURAS = [
  'aldea', 'aldeao', 'mercador_amaldicoado', 'forasteiro_lobisomem', 'guarda', 'necromante',
  'pombo', 'galinha', 'coelho', 'vaca', 'ovelha', 'cavalo', 'raposa', 'lagarto',
  'formiga', 'slime', 'slime_sombrio', 'cacto', 'crocodilo', 'escorpiao', 'verme_areia',
  'javali', 'goblin', 'goblin_neve', 'harpia', 'monstro_pantano', 'monstro_neves', 'troll',
  'bruxa', 'bruxa_sacrificio', 'esqueleto', 'cacador_amaldicoado', 'gosma', 'ladra',
  'lobo', 'lobisomem_quad', 'lobisomem_bipe', 'diabrete',
] as const;

test('todos os drops de todas as criaturas possuem modelo 3D hexagonal', () => {
  const faltando: string[] = [];
  const verificados = new Set<string>();
  for (const tipo of TODOS_TIPOS_CRIATURAS) {
    for (const drop of obterDropsCriatura(tipo)) {
      if (verificados.has(drop.itemId)) continue;
      verificados.add(drop.itemId);
      if (!ehDropAnimalHex(drop.itemId) && !ehDropCriaturaHex(drop.itemId)) {
        faltando.push(`${tipo}:${drop.itemId}`);
      }
    }
  }
  assert.deepEqual(faltando, [], `drops sem modelo 3D: ${faltando.join(', ')}`);
});

test('FabricaDropsCriaturasHex cria grupos válidos para todos os IDs e integra com RecursosChao', () => {
  const fab = new FabricaDropsCriaturasHex();
  for (const id of IDS_DROPS_CRIATURAS_HEX) {
    const grp = fab.criarDrop(id);
    assert.ok(grp instanceof THREE.Group, `${id} deve ser THREE.Group`);
    assert.ok(grp.children.length >= 1, `${id} deve ter ao menos 1 malha`);
  }
  fab.dispose();

  const rc = new RecursosChao();
  const idDrop = rc.adicionarDrop('cranio', 1, 1, 0, 0);
  assert.equal(rc.grupo.children.length, 1);
  assert.ok(rc.grupo.children[0] instanceof THREE.Group);
  const col = rc.coletarDrop(idDrop);
  assert.equal(col?.itemId, 'cranio');
  assert.equal(rc.grupo.children.length, 0);
  rc.dispose();
});
