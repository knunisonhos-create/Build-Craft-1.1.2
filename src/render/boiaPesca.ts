/**
 * Boia de pesca 3D flutuando na superfície da água e linha ligando à vara.
 * Modelo composto low-poly (parte superior vermelha, base branca, pino escuro e anel d'água).
 */

import * as THREE from 'three';

export class BoiaPesca3D {
  readonly grupo = new THREE.Group();
  private readonly boia = new THREE.Group();
  private readonly anel: THREE.Mesh;
  private readonly linha: THREE.Line;
  private readonly posLinha: Float32Array;
  private readonly geoLinha: THREE.BufferGeometry;
  private readonly matVermelho: THREE.MeshPhongMaterial;
  private readonly matBranco: THREE.MeshPhongMaterial;
  private readonly matPino: THREE.MeshPhongMaterial;
  private readonly matAnel: THREE.MeshBasicMaterial;
  private readonly matLinha: THREE.LineBasicMaterial;
  private readonly geometrias: THREE.BufferGeometry[] = [];

  private x = 0;
  private nivelAgua = 0;
  private z = 0;
  private visivel = false;

  constructor() {
    this.matVermelho = new THREE.MeshPhongMaterial({ color: 0xd93838, flatShading: true, shininess: 20 });
    this.matBranco = new THREE.MeshPhongMaterial({ color: 0xf2eee4, flatShading: true, shininess: 10 });
    this.matPino = new THREE.MeshPhongMaterial({ color: 0x3b2a1c, flatShading: true, shininess: 0 });
    this.matAnel = new THREE.MeshBasicMaterial({
      color: 0xd9f2ff,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.matLinha = new THREE.LineBasicMaterial({ color: 0xeee9dc, transparent: true, opacity: 0.8 });

    const gTopo = new THREE.CylinderGeometry(0.032, 0.085, 0.095, 6);
    const gBase = new THREE.CylinderGeometry(0.085, 0.025, 0.09, 6);
    const gPino = new THREE.CylinderGeometry(0.012, 0.016, 0.14, 4);
    const gAnel = new THREE.RingGeometry(0.11, 0.16, 12);
    gAnel.rotateX(-Math.PI * 0.5);
    this.geometrias.push(gTopo, gBase, gPino, gAnel);

    const topo = new THREE.Mesh(gTopo, this.matVermelho);
    topo.position.y = 0.055;
    const base = new THREE.Mesh(gBase, this.matBranco);
    base.position.y = -0.035;
    const pino = new THREE.Mesh(gPino, this.matPino);
    pino.position.y = 0.145;

    this.boia.add(topo, base, pino);
    this.anel = new THREE.Mesh(gAnel, this.matAnel);
    this.anel.position.y = 0.015;

    this.posLinha = new Float32Array(12 * 3);
    this.geoLinha = new THREE.BufferGeometry();
    this.geoLinha.setAttribute('position', new THREE.BufferAttribute(this.posLinha, 3));
    this.linha = new THREE.Line(this.geoLinha, this.matLinha);
    this.linha.frustumCulled = false;

    this.grupo.add(this.boia, this.anel, this.linha);
    this.grupo.visible = false;
  }

  mostrar(x: number, nivelAgua: number, z: number): void {
    this.x = x;
    this.nivelAgua = nivelAgua;
    this.z = z;
    this.visivel = true;
    this.grupo.visible = true;
    this.boia.position.set(x, nivelAgua, z);
    this.anel.position.set(x, nivelAgua + 0.018, z);
  }

  esconder(): void {
    this.visivel = false;
    this.grupo.visible = false;
  }

  atualizar(tempo: number, pontaVara: THREE.Vector3): void {
    if (!this.visivel) return;
    const bob = Math.sin(tempo * 3.1) * 0.025;
    const yBoia = this.nivelAgua + bob;
    this.boia.position.set(this.x, yBoia, this.z);
    this.boia.rotation.z = Math.sin(tempo * 2.2) * 0.06;
    this.boia.rotation.x = Math.cos(tempo * 1.9) * 0.05;

    // Anel sutil pulsando na água ao redor da boia
    const ciclo = (tempo * 0.65) % 1;
    const escAnel = 0.7 + ciclo * 2.3;
    this.anel.position.set(this.x, this.nivelAgua + 0.02, this.z);
    this.anel.scale.setScalar(escAnel);
    this.matAnel.opacity = (1 - ciclo) * 0.55;

    // Linha com leve curva de catenária entre a ponta da vara e o pino da boia
    const bx = this.x;
    const by = yBoia + 0.20;
    const bz = this.z;
    const segs = 11;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const lx = pontaVara.x + (bx - pontaVara.x) * t;
      const lz = pontaVara.z + (bz - pontaVara.z) * t;
      const barriga = Math.sin(t * Math.PI) * 0.26;
      const ly = pontaVara.y + (by - pontaVara.y) * t - barriga;
      const k = i * 3;
      this.posLinha[k] = lx;
      this.posLinha[k + 1] = ly;
      this.posLinha[k + 2] = lz;
    }
    (this.geoLinha.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    for (const g of this.geometrias) g.dispose();
    this.geoLinha.dispose();
    this.matVermelho.dispose();
    this.matBranco.dispose();
    this.matPino.dispose();
    this.matAnel.dispose();
    this.matLinha.dispose();
  }
}
