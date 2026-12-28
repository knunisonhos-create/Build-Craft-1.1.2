/**
 * Estrutura 3D da Casa do Necromante:
 * - Casa principal quadrada em pedra escura e vigas de madeira sombria
 * - Pequena torre hexagonal acoplada em uma quina lateral
 * - Pequena horta próxima com terra negra e ervas/cogumelos sombrios
 * - Peças mescladas por material e validadas pela guarda de peso (`bloquearSeObjetoPesado`)
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CasaNecromantePlanejada } from '../jogo/casaNecromanteLogica';
import {
  criarZonaCaixaRotacionada,
  criarZonaCirculo,
  type ZonaExclusaoConstrucao,
} from '../jogo/zonasExclusaoConstrucao';
import type { CilindroColisao3D } from './colisaoProps';
import { bloquearSeObjetoPesado } from './guardaPesoObjetos';

function mesclar(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const norm = geos.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g.clone();
    if (!ni.hasAttribute('uv')) {
      const cnt = ni.getAttribute('position').count;
      ni.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(cnt * 2), 2));
    }
    if (ni.hasAttribute('tangent')) ni.deleteAttribute('tangent');
    ni.computeVertexNormals();
    g.dispose();
    return ni;
  });
  const res = mergeGeometries(norm, false);
  for (const g of norm) g.dispose();
  if (!res) {
    throw new Error('Falha ao mesclar geometrias da Casa do Necromante.');
  }
  res.computeBoundingSphere();
  return res;
}

function caixa(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rotY = 0,
  rotX = 0,
  rotZ = 0,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotX) g.rotateX(rotX);
  if (rotZ) g.rotateZ(rotZ);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
}

function cilindroHex(
  rTop: number,
  rBot: number,
  h: number,
  x: number,
  y: number,
  z: number,
  lados = 6,
  rotY = 0,
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, lados, 1);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
}

function coneHex(
  raio: number,
  h: number,
  x: number,
  y: number,
  z: number,
  lados = 6,
  rotY = 0,
): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(raio, h, lados, 1);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
}

export class CasaNecromante3D {
  readonly grupo = new THREE.Group();
  readonly casaId: string;
  readonly mundoX: number;
  readonly mundoZ: number;
  readonly cenaX: number;
  readonly cenaZ: number;
  readonly alturaBase: number;
  readonly yaw: number;
  readonly hortaLocalX: number;
  readonly hortaLocalZ: number;

  private luzArcanaInt = 0;
  private readonly matBrilhoArcano: THREE.MeshStandardMaterial;
  private readonly geometrias: THREE.BufferGeometry[] = [];
  private readonly materiais: THREE.Material[] = [];

  constructor(
    planejada: CasaNecromantePlanejada,
    offsetCenaX = 0,
    offsetCenaZ = 0,
    projetarSombras = true,
  ) {
    this.casaId = planejada.casaId;
    this.mundoX = planejada.mundoX;
    this.mundoZ = planejada.mundoZ;
    this.cenaX = planejada.mundoX + offsetCenaX;
    this.cenaZ = planejada.mundoZ + offsetCenaZ;
    this.alturaBase = planejada.alturaBase;
    this.yaw = planejada.yaw;
    this.hortaLocalX = planejada.hortaLocalX;
    this.hortaLocalZ = planejada.hortaLocalZ;

    this.grupo.position.set(this.cenaX, this.alturaBase, this.cenaZ);
    this.grupo.rotation.y = this.yaw;

    const hx = this.hortaLocalX;
    const hz = this.hortaLocalZ;

    // 1) Pedra escura (fundação quadrada + pequena torre hexagonal acoplada + pilares)
    const geoPedra = mesclar([
      // Alicerce quadrado 5.2 x 5.2
      caixa(5.3, 0.42, 5.3, 0, 0.14, 0),
      // Degrau da entrada
      caixa(1.85, 0.24, 0.92, 0, 0.08, 2.95),
      // Torre pequena hexagonal acoplada na lateral esquerda/fundo
      cilindroHex(1.38, 1.46, 5.6, -2.95, 2.80, -1.65, 6, Math.PI / 6),
      // Anel/cornija da torre hexagonal
      cilindroHex(1.50, 1.42, 0.28, -2.95, 5.62, -1.65, 6, Math.PI / 6),
      // Base da torre
      cilindroHex(1.62, 1.68, 0.40, -2.95, 0.16, -1.65, 6, Math.PI / 6),
      // Chaminé lateral em pedra
      caixa(0.74, 4.9, 0.74, 2.15, 2.45, -1.85),
    ]);
    const matPedra = new THREE.MeshStandardMaterial({
      color: '#34363d',
      roughness: 0.95,
      metalness: 0.04,
      flatShading: true,
    });

    // 2) Paredes quadradas da casa + vigas sombrias + moldura da horta
    const geoParedes = mesclar([
      // Corpo quadrado 4.8 x 4.8
      caixa(4.8, 3.05, 4.8, 0, 1.84, 0),
      // Vigas verticais nos cantos da casa quadrada
      caixa(0.28, 3.16, 0.28, -2.36, 1.88, -2.36),
      caixa(0.28, 3.16, 0.28, 2.36, 1.88, -2.36),
      caixa(0.28, 3.16, 0.28, -2.36, 1.88, 2.36),
      caixa(0.28, 3.16, 0.28, 2.36, 1.88, 2.36),
      // Vigas horizontais (beiral)
      caixa(5.05, 0.22, 0.24, 0, 3.30, 2.38),
      caixa(5.05, 0.22, 0.24, 0, 3.30, -2.38),
      // Cerca baixa / canteiro retangular da pequena horta próxima
      caixa(2.85, 0.34, 0.16, hx, 0.16, hz - 1.12),
      caixa(2.85, 0.34, 0.16, hx, 0.16, hz + 1.12),
      caixa(0.16, 0.34, 2.10, hx - 1.35, 0.16, hz),
      caixa(0.16, 0.34, 2.10, hx + 1.35, 0.16, hz),
      // Pequeno poste com gancho da lanterna na entrada
      caixa(0.14, 2.45, 0.14, 1.25, 1.22, 2.72),
      caixa(0.68, 0.12, 0.12, 0.96, 2.38, 2.72),
    ]);
    const matParedes = new THREE.MeshStandardMaterial({
      color: '#252126',
      roughness: 0.92,
      metalness: 0.02,
      flatShading: true,
    });

    // 3) Telhado escuro da casa quadrada + chapéu pontiagudo hexagonal da torre
    const geoTelhado = mesclar([
      // Telhado piramidal quadrado baixo-pontudo cobrindo a casa quadrada
      coneHex(3.85, 2.15, 0, 4.35, 0, 4, Math.PI / 4),
      // Chapéu cônico hexagonal da torre acoplada
      coneHex(1.75, 2.35, -2.95, 6.85, -1.65, 6, Math.PI / 6),
      // Pequeno telhado sobre a entrada
      caixa(1.85, 0.16, 0.95, 0, 2.68, 2.75, 0, 0.24, 0),
    ]);
    const matTelhado = new THREE.MeshStandardMaterial({
      color: '#1f1a28',
      roughness: 0.88,
      metalness: 0.06,
      flatShading: true,
    });

    // 4) Porta pesada e esquadrias de madeira envelhecida
    const geoPorta = mesclar([
      caixa(1.18, 2.15, 0.14, 0, 1.40, 2.42),
      // Molduras das janelas laterais
      caixa(0.14, 1.05, 0.96, 2.43, 1.95, 0.35),
      caixa(0.96, 1.05, 0.14, -1.35, 1.95, 2.43),
      caixa(0.96, 1.05, 0.14, 1.35, 1.95, 2.43),
    ]);
    const matPorta = new THREE.MeshStandardMaterial({
      color: '#3f2c22',
      roughness: 0.94,
      metalness: 0.0,
      flatShading: true,
    });

    // 5) Vidros arcanos e lanterna (roxo suave)
    const geoBrilho = mesclar([
      caixa(0.76, 0.82, 0.06, -1.35, 1.95, 2.46),
      caixa(0.76, 0.82, 0.06, 1.35, 1.95, 2.46),
      caixa(0.06, 0.82, 0.76, 2.46, 1.95, 0.35),
      // Fenda iluminada na torre hexagonal
      caixa(0.32, 0.96, 0.18, -2.95, 4.35, -0.32),
      // Lanterna suspensa junto à porta
      cilindroHex(0.16, 0.13, 0.32, 0.68, 2.12, 2.72, 6, 0),
    ]);
    this.matBrilhoArcano = new THREE.MeshStandardMaterial({
      color: '#9333ea',
      emissive: 0x7e22ce,
      emissiveIntensity: 0.65,
      roughness: 0.4,
      metalness: 0.05,
      flatShading: true,
    });

    // 6) Terra escura da pequena horta próxima
    const geoHortaTerra = mesclar([
      caixa(2.55, 0.18, 2.08, hx, 0.10, hz),
      caixa(2.25, 0.08, 0.36, hx, 0.21, hz - 0.56),
      caixa(2.25, 0.08, 0.36, hx, 0.21, hz),
      caixa(2.25, 0.08, 0.36, hx, 0.21, hz + 0.56),
    ]);
    const matHortaTerra = new THREE.MeshStandardMaterial({
      color: '#1b1715',
      roughness: 1.0,
      metalness: 0.0,
      flatShading: true,
    });

    // 7) Plantas sombrias e cogumelos na horta
    const pecasPlantas: THREE.BufferGeometry[] = [];
    for (let row = -1; row <= 1; row++) {
      for (let col = -1; col <= 1; col++) {
        const px = hx + col * 0.72;
        const pz = hz + row * 0.56;
        // Haste
        pecasPlantas.push(cilindroHex(0.05, 0.07, 0.34, px, 0.36, pz, 5, row + col));
        // Folhagem ou chapéu de cogumelo sombrio
        if ((row + col) % 2 === 0) {
          pecasPlantas.push(coneHex(0.24, 0.22, px, 0.56, pz, 6, col * 0.4));
        } else {
          pecasPlantas.push(cilindroHex(0.18, 0.10, 0.22, px, 0.52, pz, 5, row * 0.5));
        }
      }
    }
    const geoHortaPlantas = mesclar(pecasPlantas);
    const matHortaPlantas = new THREE.MeshStandardMaterial({
      color: '#4e2f6e',
      emissive: 0x3b0764,
      emissiveIntensity: 0.28,
      roughness: 0.75,
      metalness: 0.0,
      flatShading: true,
    });

    const montarMesh = (geo: THREE.BufferGeometry, mat: THREE.Material, sombra = true): void => {
      this.geometrias.push(geo);
      this.materiais.push(mat);
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = projetarSombras && sombra;
      m.receiveShadow = true;
      this.grupo.add(m);
    };

    montarMesh(geoPedra, matPedra, true);
    montarMesh(geoParedes, matParedes, true);
    montarMesh(geoTelhado, matTelhado, true);
    montarMesh(geoPorta, matPorta, true);
    montarMesh(geoBrilho, this.matBrilhoArcano, false);
    montarMesh(geoHortaTerra, matHortaTerra, false);
    montarMesh(geoHortaPlantas, matHortaPlantas, true);

    // Luz arcana da casa atendida pelo pool global de PointLights

    if (bloquearSeObjetoPesado(this.grupo, `CasaNecromante:${this.casaId}`)) {
      this.grupo.clear();
    }
  }

  private localParaCena(lx: number, lz: number): { x: number; z: number } {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    return {
      x: this.cenaX + (lx * c + lz * s),
      z: this.cenaZ + (-lx * s + lz * c),
    };
  }

  obterCilindrosColisao(): CilindroColisao3D[] {
    const lista: CilindroColisao3D[] = [];
    // Corpo quadrado da casa (anéis de colisão cobrindo 5.0 x 5.0m)
    for (const [lx, lz] of [
      [0, 0],
      [-1.45, -1.45],
      [1.45, -1.45],
      [-1.45, 1.45],
      [1.45, 1.45],
    ]) {
      const p = this.localParaCena(lx, lz);
      lista.push({
        x: p.x,
        z: p.z,
        yBase: this.alturaBase,
        raio: 1.55,
        altura: 4.2,
      });
    }
    // Torre hexagonal acoplada
    const pTorre = this.localParaCena(-2.95, -1.65);
    lista.push({
      x: pTorre.x,
      z: pTorre.z,
      yBase: this.alturaBase,
      raio: 1.52,
      altura: 6.2,
    });
    // Canteiro da pequena horta
    const pHorta = this.localParaCena(this.hortaLocalX, this.hortaLocalZ);
    lista.push({
      x: pHorta.x,
      z: pHorta.z,
      yBase: this.alturaBase,
      raio: 1.25,
      altura: 0.45,
      subivel: true,
    });
    return lista;
  }

  obterZonasConstrucao(idBase: string): ZonaExclusaoConstrucao[] {
    const pTorre = this.localParaCena(-2.95, -1.65);
    const pHorta = this.localParaCena(this.hortaLocalX, this.hortaLocalZ);
    return [
      criarZonaCaixaRotacionada(this.cenaX, this.cenaZ, 4.3, 4.3, this.yaw, `${idBase}_casa`),
      criarZonaCirculo(pTorre.x, pTorre.z, 2.2, `${idBase}_torre`),
      criarZonaCaixaRotacionada(pHorta.x, pHorta.z, 1.65, 1.45, this.yaw, `${idBase}_horta`),
    ];
  }

  atualizarDistancia(camCenaX: number, camCenaZ: number): void {
    const dx = this.cenaX - camCenaX;
    const dz = this.cenaZ - camCenaZ;
    const dSq = dx * dx + dz * dz;
    this.grupo.visible = dSq <= 165 * 165;
  }

  atualizarNoite(fatorNoite: number, tempo: number): void {
    if (!this.grupo.visible) {
      this.luzArcanaInt = 0;
      return;
    }
    const pulso = 0.88 + Math.sin(tempo * 3.1) * 0.12;
    this.matBrilhoArcano.emissiveIntensity = (0.45 + fatorNoite * 0.85) * pulso;
    this.luzArcanaInt = (0.55 + fatorNoite * 2.2) * pulso;
  }

  obterFonteLuzArcana(): { x: number; y: number; z: number; cor: number; intensidade: number; distancia: number; decay: number } | null {
    if (!this.grupo.visible || this.luzArcanaInt <= 0.01) return null;
    const pos = this.localParaCena(0.68, 2.95);
    return {
      x: pos.x,
      y: this.alturaBase + 2.15,
      z: pos.z,
      cor: 0xa855f7,
      intensidade: this.luzArcanaInt,
      distancia: 18,
      decay: 1.35,
    };
  }

  dispose(): void {
    this.luzArcanaInt = 0;
    this.grupo.clear();
    for (const g of this.geometrias) g.dispose();
    for (const m of this.materiais) m.dispose();
  }
}
