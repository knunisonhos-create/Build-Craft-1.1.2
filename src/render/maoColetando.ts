/**
 * Mão direita articulada em primeira pessoa para coleta de itens no chão e colheitas.
 * Porte fiel do modelo de referência `mao_coletando_197053b7.html`.
 */

import * as THREE from 'three';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

const ALVO_X = 0;
const ALVO_ALTURA = 0.25;
const DURACAO = 0.7;
const DIST = 0.95;
const TAN_METADE_FOV = Math.tan(Math.PI / 6);

const ez = (x: number) => x * x * (3 - 2 * x);
function key(p: number, k: Array<[number, number]>): number {
  for (let i = 1; i < k.length; i++) {
    if (p <= k[i][0]) {
      const a = k[i - 1];
      const b = k[i];
      const u = ez((p - a[0]) / Math.max(0.0001, b[0] - a[0]));
      return a[1] + (b[1] - a[1]) * u;
    }
  }
  return k[k.length - 1][1];
}

function stretch(q: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void {
  const d = b.clone().sub(a);
  const len = Math.max(0.0001, d.length());
  q.position.copy(a).addScaledVector(d, 0.5);
  q.scale.y = len;
  q.quaternion.setFromUnitVectors(UP, d.normalize());
}

export class MaoColetandoPrimeiraPessoa {
  private readonly cena: THREE.Scene;
  private readonly hand = new THREE.Group();
  private readonly arm = new THREE.Group();
  private readonly upper: THREE.Mesh;
  private readonly fore: THREE.Mesh;
  private readonly elbowM: THREE.Mesh;
  private readonly fingers: Array<{ x: number; j: THREE.Group[] }> = [];
  private readonly t1: THREE.Group;
  private readonly t2: THREE.Group;

  private readonly texturas: THREE.Texture[] = [];
  private readonly materiais: THREE.Material[] = [];
  private readonly geometrias: THREE.BufferGeometry[] = [];

  private readonly gripLocal = V(0, -0.032, -0.082);
  private readonly qReach = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.72, 0.55, -0.3, 'YXZ'));
  private readonly qOut = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, 0.9, -0.6, 'YXZ'));

  private tempo = 0;
  private start = -10;

  constructor(cena: THREE.Scene) {
    this.cena = cena;

    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const n = (a: number) => (rnd() - 0.5) * 2 * a;

    const tex = (fn: (x: number, y: number) => [number, number, number], rep?: number) => {
      const c = document.createElement('canvas');
      c.width = c.height = 32;
      const ctx = c.getContext('2d')!;
      const im = ctx.createImageData(32, 32);
      for (let j = 0; j < 32; j++) {
        for (let i = 0; i < 32; i++) {
          const p = fn(i, j);
          const k = (j * 32 + i) * 4;
          im.data[k] = p[0];
          im.data[k + 1] = p[1];
          im.data[k + 2] = p[2];
          im.data[k + 3] = 255;
        }
      }
      ctx.putImageData(im, 0, 0);
      const t = new THREE.CanvasTexture(c);
      t.magFilter = t.minFilter = THREE.NearestFilter;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rep ?? 6, 1);
      t.colorSpace = THREE.SRGBColorSpace;
      this.texturas.push(t);
      return t;
    };

    const M = (fn: (x: number, y: number) => [number, number, number], rep?: number) => {
      const m = new THREE.MeshPhongMaterial({
        map: tex(fn, rep),
        flatShading: true,
        shininess: 0,
        specular: 0x000000,
      });
      this.materiais.push(m);
      return m;
    };

    const skin = M(() => {
      const v = n(9);
      return [214 + v, 160 + v, 122 + v * 0.9];
    }, 3);
    const sleeve = M((x, y) => {
      const v = n(8) + ((x + y) % 2 ? 5 : -5);
      return [128 + v, 90 + v * 0.8, 58 + v * 0.6];
    });

    const bar = (p: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, m: THREE.Material) => {
      const geo = new THREE.CylinderGeometry(rb, ra, 1, 6);
      this.geometrias.push(geo);
      const q = new THREE.Mesh(geo, m);
      stretch(q, a, b);
      p.add(q);
      return q;
    };

    this.hand.scale.setScalar(1.4);
    bar(this.hand, V(0, 0, 0.015), V(0, 0, -0.035), 0.04, 0.052, skin).scale.z = 0.55;

    const defs: Array<[number, number[]]> = [
      [-0.036, [0.042, 0.03, 0.025]],
      [-0.012, [0.047, 0.033, 0.026]],
      [0.012, [0.044, 0.031, 0.025]],
      [0.035, [0.035, 0.025, 0.022]],
    ];
    for (const [x, lens] of defs) {
      bar(this.hand, V(x * 0.55, 0, 0), V(x, 0, -0.085), 0.022, 0.017, skin);
      let p: THREE.Object3D = this.hand;
      const j = lens.map((l, i) => {
        const g = new THREE.Group();
        g.position.set(i ? 0 : x, 0, i ? -lens[i - 1] : -0.085);
        p.add(g);
        const r = 0.0158 - i * 0.0016;
        bar(g, V(0, 0, 0.004), V(0, 0, -l), r, r * 0.88, skin);
        p = g;
        return g;
      });
      this.fingers.push({ x, j });
    }

    this.t1 = new THREE.Group();
    this.t1.position.set(-0.033, -0.008, -0.012);
    this.hand.add(this.t1);
    this.t2 = new THREE.Group();
    this.t2.position.set(0, 0, -0.05);
    this.t1.add(this.t2);
    bar(this.t1, V(0, 0, 0.01), V(0, 0, -0.05), 0.026, 0.018, skin);
    bar(this.t2, V(0, 0, 0.004), V(0, 0, -0.037), 0.018, 0.014, skin);

    const link = (ra: number, rb: number, m: THREE.Material) => {
      const geo = new THREE.CylinderGeometry(rb, ra, 1, 6);
      this.geometrias.push(geo);
      const q = new THREE.Mesh(geo, m);
      this.arm.add(q);
      return q;
    };
    this.upper = link(0.08, 0.06, sleeve);
    this.fore = link(0.062, 0.039, skin);
    this.elbowM = link(0.066, 0.066, sleeve);

    this.hand.visible = false;
    this.arm.visible = false;
    this.cena.add(this.hand);
    this.cena.add(this.arm);
  }

  private pose(o: number, c: number): void {
    const mix = (r: number, a: number, f: number) => {
      const x = r + (a - r) * o;
      return x + (f - x) * c;
    };
    this.fingers.forEach((f, i) => {
      f.j[0].rotation.set(mix(-0.35 - i * 0.07, 0.06, -1.15), mix(-f.x * 1.5, -f.x * 6, -f.x * 0.8), 0);
      f.j[1].rotation.x = mix(-0.55, -0.08, -1.4);
      f.j[2].rotation.x = mix(-0.35, -0.06, -1.05);
    });
    this.t1.rotation.set(mix(-0.25, 0, -0.6), mix(0.55, 1.1, 0.12), 0);
    this.t2.rotation.set(mix(-0.3, -0.05, -0.55), mix(-0.15, 0, -0.45), 0);
  }

  disparar(): void {
    const p = (this.tempo - this.start) / DURACAO;
    if (p < 0 || p >= 0.85) {
      this.start = this.tempo;
    }
  }

  emAnimacao(): boolean {
    const p = (this.tempo - this.start) / DURACAO;
    return p >= 0 && p < 1;
  }

  atualizar(dt: number, aspect: number): boolean {
    this.tempo += Math.min(0.05, dt);
    const p = (this.tempo - this.start) / DURACAO;
    const on = p >= 0 && p < 1;
    this.hand.visible = on;
    this.arm.visible = on;
    if (!on) return false;

    const halfW = TAN_METADE_FOV * Math.max(0.5, aspect);
    const go = key(p, [
      [0, 0],
      [0.42, 1],
      [0.6, 1],
      [1, 0],
    ]);
    const open = key(p, [
      [0, 0],
      [0.3, 1],
      [1, 1],
    ]);
    const close = key(p, [
      [0, 0],
      [0.42, 0],
      [0.56, 1],
      [1, 1],
    ]);
    this.pose(open, close);

    const target = V(ALVO_X * halfW * DIST, (ALVO_ALTURA * 2 - 1) * TAN_METADE_FOV * DIST, -DIST);
    this.hand.quaternion.copy(this.qOut).slerp(this.qReach, go);
    const grip = this.gripLocal.clone().multiplyScalar(this.hand.scale.x).applyQuaternion(this.qReach);
    const near = target.clone().sub(grip);
    const far = V(halfW * DIST + 0.3, -TAN_METADE_FOV * DIST - 0.25, -0.7);
    this.hand.position.copy(far).lerp(near, go);
    this.hand.position.y += Math.sin(go * Math.PI) * 0.05;
    this.hand.updateMatrixWorld(true);

    const wrist = this.hand.localToWorld(V(0, 0, 0.01));
    const shoulder = V(halfW * 0.9 + 0.25, -0.85, 0);
    const elbow = wrist.clone().add(shoulder.clone().sub(wrist).setLength(0.46));
    stretch(this.upper, shoulder, elbow);
    stretch(this.fore, elbow, wrist);
    this.elbowM.position.copy(elbow);
    this.elbowM.scale.y = 0.08;
    this.elbowM.quaternion.copy(this.fore.quaternion);
    return true;
  }

  dispose(): void {
    this.cena.remove(this.hand);
    this.cena.remove(this.arm);
    for (const g of this.geometrias) g.dispose();
    for (const m of this.materiais) m.dispose();
    for (const t of this.texturas) t.dispose();
  }
}
