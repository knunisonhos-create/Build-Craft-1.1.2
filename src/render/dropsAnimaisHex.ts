/**
 * Modelos 3D hexagonais low-poly dos drops de animais, portados fielmente de
 * `/public/assets/aistudio/itens_animais_hexagonais_16ec0c94.html`:
 *   - carne_crua      -> Carne vermelha (bife T-bone com borda de gordura e osso)
 *   - carne_ave_crua  -> Carne de ave (coxa de ave com osso exposto)
 *   - pena            -> Penas (leque com 3 penas, 2 claras e 1 de ponta escura)
 *   - couro           -> Couro (pele esticada com borda escura)
 *
 * Texturas 32x32 NearestFilter em SRGBColorSpace e cache de materiais/geometrias
 * com `dispose()` para evitar vazamento de memória ao trocar de mapa.
 */

import * as THREE from 'three';
import type { TipoItemId } from '../jogo/inventarioLogica';

export type TipoDropAnimalHex = 'carne_crua' | 'carne_ave_crua' | 'pena' | 'couro';

export function ehDropAnimalHex(itemId: TipoItemId): itemId is TipoDropAnimalHex {
  return (
    itemId === 'carne_crua' ||
    itemId === 'carne_ave_crua' ||
    itemId === 'pena' ||
    itemId === 'couro'
  );
}

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

type Pt2 = readonly [number, number];

const scalePts = (pts: readonly Pt2[], k: number, dx = 0, dy = 0): Pt2[] =>
  pts.map((a) => [a[0] * k + dx, a[1] * k + dy]);

export class FabricaDropsAnimaisHex {
  private seed = 7;
  private readonly texturas: THREE.CanvasTexture[] = [];
  private readonly materiais: THREE.MeshPhongMaterial[] = [];
  private readonly geometrias: THREE.BufferGeometry[] = [];
  private inicializado = false;

  private matMeat!: THREE.MeshPhongMaterial;
  private matFat!: THREE.MeshPhongMaterial;
  private matBone!: THREE.MeshPhongMaterial;
  private matSkin!: THREE.MeshPhongMaterial;
  private matFea!: THREE.MeshPhongMaterial;
  private matQuill!: THREE.MeshPhongMaterial;
  private matTip!: THREE.MeshPhongMaterial;
  private matLea!: THREE.MeshPhongMaterial;
  private matEdge!: THREE.MeshPhongMaterial;

  private readonly cacheGrupos = new Map<TipoDropAnimalHex, THREE.Group>();

  private rnd(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  private ruido(a: number): number {
    return (this.rnd() - 0.5) * 2 * a;
  }

  private criarTextura(fn: (x: number, y: number) => [number, number, number], rep = 1): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const im = ctx.createImageData(32, 32);
    for (let j = 0; j < 32; j++) {
      for (let i = 0; i < 32; i++) {
        const p = fn(i, j);
        const k = (j * 32 + i) * 4;
        im.data[k] = Math.max(0, Math.min(255, Math.round(p[0])));
        im.data[k + 1] = Math.max(0, Math.min(255, Math.round(p[1])));
        im.data[k + 2] = Math.max(0, Math.min(255, Math.round(p[2])));
        im.data[k + 3] = 255;
      }
    }
    ctx.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rep, 1);
    t.colorSpace = THREE.SRGBColorSpace;
    this.texturas.push(t);
    return t;
  }

  private criarMat(
    fn: (x: number, y: number) => [number, number, number],
    rep = 1,
    corFallback = 0xd4a373,
  ): THREE.MeshPhongMaterial {
    const map = this.criarTextura((x, y) => {
      const v = this.ruido(9);
      const c = fn(x, y);
      return [c[0] + v, c[1] + v * 0.8, c[2] + v * 0.6];
    }, rep);
    const m = new THREE.MeshPhongMaterial({
      color: map ? 0xffffff : corFallback,
      map: map ?? undefined,
      flatShading: true,
      shininess: 6,
      specular: 0x111111,
    });
    this.materiais.push(m);
    return m;
  }

  private garantirRecursos(): void {
    if (this.inicializado) return;
    this.inicializado = true;
    this.seed = 7;

    this.matMeat = this.criarMat(
      (x, y) =>
        Math.abs((x + Math.round(4 * Math.sin(y / 5))) % 13 - 6) < 1 && this.rnd() < 0.8
          ? [232, 170, 160]
          : [172, 34, 42],
      2,
      0xac222a,
    );
    this.matFat = this.criarMat(() => [240, 218, 190], 2, 0xf0dabe);
    this.matBone = this.criarMat(() => [236, 228, 204], 2, 0xece4cc);
    this.matSkin = this.criarMat(
      (x, y) => (x % 6 === 0 && y % 5 === 0 ? [206, 142, 112] : [238, 180, 142]),
      2,
      0xeeb48e,
    );
    this.matFea = this.criarMat(
      (x, y) => ((x + y) % 5 === 0 ? [190, 194, 200] : [244, 244, 240]),
      3,
      0xf4f4f0,
    );
    this.matQuill = this.criarMat(() => [222, 200, 150], 1, 0xdec896);
    this.matTip = this.criarMat(
      (x, y) => ((x + y) % 5 === 0 ? [92, 74, 62] : [140, 112, 90]),
      3,
      0x8c705a,
    );
    this.matLea = this.criarMat(
      () => (this.rnd() < 0.12 ? [132, 76, 38] : [160, 96, 48]),
      2,
      0xa06030,
    );
    this.matEdge = this.criarMat(() => [104, 60, 32], 2, 0x683c20);
  }

  private bar(
    p: THREE.Object3D,
    a: THREE.Vector3,
    b: THREE.Vector3,
    ra: number,
    rb: number,
    m: THREE.Material,
  ): THREE.Mesh {
    const d = b.clone().sub(a);
    const len = d.length();
    const geo = new THREE.CylinderGeometry(rb, ra, len, 6);
    this.geometrias.push(geo);
    const q = new THREE.Mesh(geo, m);
    q.position.copy(a).addScaledVector(d, 0.5);
    q.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
    q.castShadow = false;
    q.receiveShadow = true;
    p.add(q);
    return q;
  }

  private grp(p: THREE.Object3D, x: number, y: number, z: number): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    p.add(g);
    return g;
  }

  /** Corpo arredondado de três faixas hexagonais. */
  private blob(
    p: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    m: THREE.Material,
    rz?: number,
  ): THREE.Group {
    const g = this.grp(p, x, y, z);
    const sz = (rz ?? rx) / rx;
    const s = (a: number, b: number, ra: number, rb: number) => {
      this.bar(g, V(0, a, 0), V(0, b, 0), rx * ra, rx * rb, m).scale.z = sz;
    };
    s(-ry, -0.5 * ry, 0.55, 0.95);
    s(-0.5 * ry, 0.5 * ry, 0.95, 0.95);
    s(0.5 * ry, ry, 0.95, 0.55);
    return g;
  }

  /** Placa de contorno poligonal com espessura h e bevel leve. */
  private slab(
    p: THREE.Object3D,
    pts: readonly Pt2[],
    h: number,
    m: THREE.Material,
    y = 0,
  ): THREE.Mesh {
    const sh = new THREE.Shape(pts.map((a) => new THREE.Vector2(a[0], a[1])));
    const geo = new THREE.ExtrudeGeometry(sh, {
      depth: h,
      bevelEnabled: true,
      bevelSize: h * 0.15,
      bevelThickness: h * 0.15,
      bevelSegments: 1,
    });
    this.geometrias.push(geo);
    const q = new THREE.Mesh(geo, m);
    q.rotation.x = -Math.PI * 0.5;
    q.position.y = y;
    q.castShadow = false;
    q.receiveShadow = true;
    p.add(q);
    return q;
  }

  private construirTemplate(itemId: TipoDropAnimalHex): THREE.Group {
    this.garantirRecursos();
    const g = new THREE.Group();

    if (itemId === 'carne_crua') {
      const interno = new THREE.Group();
      const o: Pt2[] = [
        [-0.62, -0.12],
        [-0.38, 0.36],
        [0.18, 0.46],
        [0.62, 0.14],
        [0.46, -0.34],
        [-0.2, -0.42],
      ];
      this.slab(interno, o, 0.18, this.matFat, 0);
      this.slab(interno, scalePts(o, 0.84, 0.02, -0.03), 0.21, this.matMeat, 0);
      // Osso em T
      this.bar(interno, V(-0.3, 0.23, -0.04), V(0.2, 0.23, -0.04), 0.035, 0.03, this.matBone);
      this.bar(interno, V(-0.02, 0.23, -0.26), V(-0.02, 0.23, 0.18), 0.03, 0.035, this.matBone);
      this.blob(interno, -0.02, 0.23, -0.04, 0.06, 0.025, this.matBone);
      interno.position.y = -0.04;
      interno.scale.setScalar(0.38);
      g.add(interno);
    } else if (itemId === 'carne_ave_crua') {
      const c = this.grp(g, 0, 0.04, 0);
      c.rotation.z = -1.15;
      this.blob(c, 0, 0.2, 0, 0.27, 0.24, this.matSkin);
      this.bar(c, V(0, -0.28, 0), V(0, 0.02, 0), 0.075, 0.21, this.matSkin);
      this.bar(c, V(0, -0.55, 0), V(0, -0.26, 0), 0.05, 0.06, this.matBone);
      for (const k of [-1, 1]) {
        this.blob(c, k * 0.048, -0.57, 0, 0.065, 0.055, this.matBone);
      }
      c.scale.setScalar(0.42);
    } else if (itemId === 'pena') {
      const leque = new THREE.Group();
      const specs: Array<[number, number, number, THREE.MeshPhongMaterial]> = [
        [-0.3, -0.02, 0.42, this.matFea],
        [0, 0.12, 0, this.matFea],
        [0.3, 0, -0.42, this.matTip],
      ];
      const contornoPena: Pt2[] = [
        [0, -0.28],
        [0.1, -0.18],
        [0.16, 0.08],
        [0.11, 0.1],
        [0.15, 0.16],
        [0.11, 0.36],
        [0, 0.52],
        [-0.1, 0.38],
        [-0.15, 0.12],
        [-0.08, 0.08],
        [-0.14, 0.02],
        [-0.09, -0.18],
      ];
      specs.forEach(([x, y, a, m], i) => {
        const f = this.grp(leque, x, y, i * 0.04 - 0.04);
        f.rotation.z = a;
        const v = this.grp(f, 0, 0, 0);
        v.rotation.x = Math.PI * 0.5;
        this.slab(v, contornoPena, 0.016, m, -0.008);
        // Cálamo central visível dos dois lados ao girar
        this.bar(f, V(0, -0.52, 0), V(0, 0.02, 0), 0.02, 0.015, this.matQuill);
        this.bar(f, V(0, 0.02, 0), V(0, 0.48, 0), 0.015, 0.004, this.matQuill);
      });
      leque.position.y = 0.08;
      leque.scale.setScalar(0.36);
      g.add(leque);
    } else if (itemId === 'couro') {
      const c = this.grp(g, 0, 0.06, 0);
      const v = this.grp(c, 0, 0, 0);
      v.rotation.x = Math.PI * 0.5;
      const o: Pt2[] = [
        [-0.14, 0.55],
        [0.14, 0.55],
        [0.2, 0.34],
        [0.52, 0.46],
        [0.58, 0.3],
        [0.34, 0.14],
        [0.3, -0.16],
        [0.56, -0.36],
        [0.46, -0.52],
        [0.18, -0.36],
        [0, -0.5],
        [-0.18, -0.36],
        [-0.46, -0.52],
        [-0.56, -0.36],
        [-0.3, -0.16],
        [-0.34, 0.14],
        [-0.58, 0.3],
        [-0.52, 0.46],
        [-0.2, 0.34],
      ];
      this.slab(v, o, 0.035, this.matEdge, 0);
      this.slab(v, scalePts(o, 0.9), 0.05, this.matLea, 0);
      c.scale.setScalar(0.36);
    }

    return g;
  }

  /** Clona o modelo hexagonal do drop compartilhando geometrias e materiais. */
  criarDrop(itemId: TipoDropAnimalHex): THREE.Group {
    let tpl = this.cacheGrupos.get(itemId);
    if (!tpl) {
      tpl = this.construirTemplate(itemId);
      this.cacheGrupos.set(itemId, tpl);
    }
    return tpl.clone(true);
  }

  dispose(): void {
    this.cacheGrupos.clear();
    for (const g of this.geometrias) g.dispose();
    this.geometrias.length = 0;
    for (const m of this.materiais) m.dispose();
    this.materiais.length = 0;
    for (const t of this.texturas) t.dispose();
    this.texturas.length = 0;
    this.inicializado = false;
  }
}
