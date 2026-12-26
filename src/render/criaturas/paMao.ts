/**
 * Pá 3D dos ajudantes de vila que coletam terra seca na beira do rio,
 * presa diretamente no joint da mão direita (handR).
 */

import * as THREE from 'three';

export const NOME_PA = 'pa';
export const COMPRIMENTO_CABO_PA = 0.88;

export function criarMalhaPaMao(): THREE.Group {
  const grp = new THREE.Group();
  grp.name = NOME_PA;
  const matCabo = new THREE.MeshStandardMaterial({ color: 0x7d4f24, roughness: 0.9, flatShading: true });
  const matMetal = new THREE.MeshStandardMaterial({
    color: 0xaab4c2,
    roughness: 0.5,
    metalness: 0.45,
    flatShading: true,
  });

  const topo = 0.16;
  const ponta = topo - COMPRIMENTO_CABO_PA;

  const cabo = new THREE.Mesh(new THREE.BoxGeometry(0.055, COMPRIMENTO_CABO_PA, 0.055), matCabo);
  cabo.name = 'pa_cabo';
  cabo.position.set(0, (topo + ponta) * 0.5, 0);
  grp.add(cabo);

  // Alça em T no topo do cabo
  const alca = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.045, 0.05), matCabo);
  alca.position.set(0, topo + 0.02, 0);
  grp.add(alca);

  // Colar metálico
  const colar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.08), matMetal);
  colar.position.set(0, ponta + 0.08, 0);
  grp.add(colar);

  // Concha / lâmina larga da pá
  const lamina = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.035), matMetal);
  lamina.name = 'pa_lamina';
  lamina.position.set(0, ponta - 0.08, -0.02);
  lamina.rotation.x = 0.18;
  grp.add(lamina);

  return grp;
}
