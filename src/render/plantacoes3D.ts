/**
 * Modelos 3D hexagonais das 10 culturas do jogo em duas versões:
 * - pequena/verde (nascendo, estágio 1)
 * - grande/madura (pronta para colheita, estágio 2)
 *
 * Porte fiel de `colheitas_hexagonais__1__acb0257b.html`.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { TipoItemId } from '../jogo/inventarioLogica';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;

interface MateriaisCulturas {
  LS: THREE.MeshPhongMaterial;
  LR: THREE.MeshPhongMaterial;
  LB: THREE.MeshPhongMaterial;
  ST: THREE.MeshPhongMaterial;
  STR: THREE.MeshPhongMaterial;
  DK: THREE.MeshPhongMaterial;
  WOOD: THREE.MeshPhongMaterial;
  CAR: THREE.MeshPhongMaterial;
  POT: THREE.MeshPhongMaterial;
  PF: THREE.MeshPhongMaterial;
  BR: THREE.MeshPhongMaterial;
  BS: THREE.MeshPhongMaterial;
  PUM: THREE.MeshPhongMaterial;
  PS: THREE.MeshPhongMaterial;
  CUC: THREE.MeshPhongMaterial;
  CUL: THREE.MeshPhongMaterial;
  FY: THREE.MeshPhongMaterial;
  TOM: THREE.MeshPhongMaterial;
  TOG: THREE.MeshPhongMaterial;
  BRO: THREE.MeshPhongMaterial;
  BROS: THREE.MeshPhongMaterial;
  GOLD: THREE.MeshPhongMaterial;
  GR: THREE.MeshPhongMaterial;
  WH: THREE.MeshPhongMaterial;
  POD: THREE.MeshPhongMaterial;
  PODR: THREE.MeshPhongMaterial;
}

let cacheMateriais: MateriaisCulturas | null = null;
const cacheTexturas: THREE.CanvasTexture[] = [];

function obterMateriais(): MateriaisCulturas {
  if (cacheMateriais) return cacheMateriais;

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
        im.data[k] = Math.max(0, Math.min(255, p[0]));
        im.data[k + 1] = Math.max(0, Math.min(255, p[1]));
        im.data[k + 2] = Math.max(0, Math.min(255, p[2]));
        im.data[k + 3] = 255;
      }
    }
    ctx.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rep ?? 1, 1);
    t.colorSpace = THREE.SRGBColorSpace;
    cacheTexturas.push(t);
    return t;
  };

  const mt = (r: number, g: number, b: number, rep = 2, j = 10, st = 0) =>
    new THREE.MeshPhongMaterial({
      map: tex((x) => {
        let v = n(j) + (st && x % st < 1 ? -20 : 0);
        if (rnd() < 0.04) v += 18;
        return [r + v, g + v * 0.9, b + v * 0.6];
      }, rep),
      flatShading: true,
      shininess: 0,
      specular: 0x000000,
    });

  cacheMateriais = {
    LS: mt(124, 196, 82),
    LR: mt(58, 128, 48, 2, 10, 5),
    LB: mt(64, 124, 100, 2, 10, 6),
    ST: mt(98, 158, 70, 3),
    STR: mt(74, 128, 52, 3),
    DK: mt(84, 58, 40, 4, 14),
    WOOD: mt(124, 86, 50, 3, 9, 4),
    CAR: mt(232, 118, 26, 3, 10, 6),
    POT: mt(198, 158, 102, 2, 14),
    PF: mt(236, 232, 246, 1),
    BR: mt(142, 24, 74, 3, 10, 5),
    BS: mt(190, 44, 66, 3, 8, 4),
    PUM: mt(236, 122, 24, 3, 8, 6),
    PS: mt(120, 124, 56, 3),
    CUC: mt(52, 112, 40, 3, 10, 5),
    CUL: mt(156, 184, 96),
    FY: mt(248, 212, 52, 1),
    TOM: mt(216, 44, 36, 2, 8),
    TOG: mt(126, 166, 64),
    BRO: mt(44, 112, 66, 2, 14),
    BROS: mt(142, 184, 110),
    GOLD: mt(228, 186, 72, 3, 10, 4),
    GR: mt(240, 212, 116),
    WH: mt(216, 172, 66, 3, 10, 4),
    POD: mt(150, 184, 64, 3, 8, 5),
    PODR: mt(190, 176, 84, 3, 8, 5),
  };
  return cacheMateriais;
}

function grp(p: THREE.Object3D, x: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  p.add(g);
  return g;
}

function bar(
  p: THREE.Object3D,
  a: THREE.Vector3,
  b: THREE.Vector3,
  ra: number,
  rb: number,
  m: THREE.Material,
): THREE.Mesh {
  const d = b.clone().sub(a);
  const len = Math.max(0.0001, d.length());
  const q = new THREE.Mesh(new THREE.CylinderGeometry(rb, ra, len, 6), m);
  q.position.copy(a).addScaledVector(d, 0.5);
  q.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  p.add(q);
  return q;
}

function stem(
  p: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  yaw: number,
  tilt: number,
  len: number,
  r1: number,
  r2: number,
  m: THREE.Material,
): THREE.Group & { start: THREE.Group } {
  const g = grp(p, x, y, z);
  g.rotation.order = 'YXZ';
  g.rotation.y = yaw;
  g.rotation.x = tilt;
  bar(g, V(0, 0, 0), V(0, len, 0), r1, r2, m);
  const e = grp(g, 0, len, 0) as THREE.Group & { start: THREE.Group };
  e.start = g;
  return e;
}

function leaf(
  p: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  yaw: number,
  tilt: number,
  len: number,
  w: number,
  m: THREE.Material,
  droop = 0,
): THREE.Group {
  const g = grp(p, x, y, z);
  g.rotation.order = 'YXZ';
  g.rotation.y = yaw;
  g.rotation.x = tilt;
  bar(g, V(0, 0, 0), V(0, len * 0.5, 0), w * 0.3, w, m).scale.z = 0.22;
  const e = grp(g, 0, len * 0.5, 0);
  e.rotation.x = droop;
  bar(e, V(0, 0, 0), V(0, len * 0.5, 0), w, 0, m).scale.z = 0.22;
  return g;
}

function blob(
  p: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  m: THREE.Material,
  rz?: number,
): THREE.Group {
  const g = grp(p, x, y, z);
  const scaleZ = (rz ?? rx) / rx;
  const s = (a: number, b: number, ra: number, rb: number) => {
    bar(g, V(0, a, 0), V(0, b, 0), rx * ra, rx * rb, m).scale.z = scaleZ;
  };
  s(-ry, -0.5 * ry, 0.55, 0.95);
  s(-0.5 * ry, 0.5 * ry, 0.95, 0.95);
  s(0.5 * ry, ry, 0.95, 0.55);
  return g;
}

function compound(
  p: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  yaw: number,
  tilt: number,
  len: number,
  w: number,
  L: THREE.Material,
  ST: THREE.Material,
): THREE.Group {
  const s1 = stem(p, x, y, z, yaw, tilt, len * 0.5, 0.012, 0.01, ST);
  for (const k of [-1, 1]) leaf(s1, 0, 0, 0, k * 1.4, 0.9, len * 0.42, w, L, 0.4);
  const s2 = stem(s1, 0, 0, 0, 0, 0.35, len * 0.5, 0.01, 0.008, ST);
  for (const k of [-1, 0, 1]) leaf(s2, 0, 0, 0, k * 0.9, 0.7, len * 0.42, w, L, 0.4);
  return s2;
}

interface ParteCulturaCache {
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
}

const cacheTemplatesCulturas = new Map<string, ParteCulturaCache[]>();

/**
 * Constrói (uma única vez por cultura+estágio) e retorna uma cópia leve usando
 * geometrias mescladas por material e compartilhadas na placa de vídeo.
 * Exemplo: trigo maduro cai de 432 malhas separadas para apenas 2.
 */
function obterTemplateCultura(cultura: TipoItemId, madura: boolean): ParteCulturaCache[] {
  const chave = `${cultura}:${madura ? 2 : 1}`;
  const existente = cacheTemplatesCulturas.get(chave);
  if (existente) return existente;

  const bruto = construirMalhaCulturaHexBruta(cultura, madura);
  bruto.updateMatrixWorld(true);

  const porMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const rawGeos: THREE.BufferGeometry[] = [];
  bruto.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const mat = child.material as THREE.Material;
    const gBase = child.geometry;
    rawGeos.push(gBase);

    const gTmp = gBase.index ? gBase.toNonIndexed() : gBase.clone();
    gTmp.applyMatrix4(child.matrixWorld);
    if (!gTmp.getAttribute('normal')) {
      gTmp.computeVertexNormals();
    }
    // Mantém apenas atributos presentes em todos os cilindros para mergeGeometries nunca falhar
    for (const nomeAttr of Object.keys(gTmp.attributes)) {
      if (nomeAttr !== 'position' && nomeAttr !== 'normal' && nomeAttr !== 'uv') {
        gTmp.deleteAttribute(nomeAttr);
      }
    }
    let lista = porMaterial.get(mat);
    if (!lista) {
      lista = [];
      porMaterial.set(mat, lista);
    }
    lista.push(gTmp);
  });

  const partes: ParteCulturaCache[] = [];
  for (const [mat, lista] of porMaterial) {
    if (lista.length === 1) {
      partes.push({ geo: lista[0], mat });
      continue;
    }
    const merged = mergeGeometries(lista, false);
    for (const g of lista) g.dispose();
    if (merged) {
      merged.computeBoundingSphere();
      partes.push({ geo: merged, mat });
    }
  }
  for (const g of rawGeos) g.dispose();

  cacheTemplatesCulturas.set(chave, partes);
  return partes;
}

/** Constrói a malha 3D hexagonal otimizada de qualquer um dos 10 vegetais (pequena ou madura). */
export function construirMalhaCulturaHex(cultura: TipoItemId, madura: boolean): THREE.Group {
  const g = new THREE.Group();
  const partes = obterTemplateCultura(cultura, madura);
  for (let i = 0; i < partes.length; i++) {
    const p = partes[i];
    const mesh = new THREE.Mesh(p.geo, p.mat);
    mesh.userData.geoCompartilhada = true;
    g.add(mesh);
  }
  return g;
}

/** Constrói a malha 3D hexagonal bruta de qualquer um dos 10 vegetais (pequena ou madura). */
function construirMalhaCulturaHexBruta(cultura: TipoItemId, madura: boolean): THREE.Group {
  const M = obterMateriais();
  const g = new THREE.Group();
  const r = madura;
  const L = r ? M.LR : M.LS;

  switch (cultura) {
    case 'cenoura': {
      const H = r ? 0.5 : 0.2;
      const N = r ? 9 : 5;
      if (r) blob(g, 0, 0.005, 0, 0.085, 0.035, M.CAR);
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU + i;
        const e = stem(g, Math.sin(a) * 0.03, 0.02, Math.cos(a) * 0.03, a, 0.25 + 0.15 * (i % 3), H * 0.6, 0.012, 0.008, M.ST);
        for (const k of [-1, 0, 1]) leaf(e, 0, 0, 0, k * 0.9, 0.45, H * 0.55, 0.04, L, 0.5);
      }
      break;
    }
    case 'batata': {
      const N = r ? 7 : 3;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU;
        const e = compound(g, Math.sin(a) * 0.05, 0, Math.cos(a) * 0.05, a, 0.25 + 0.1 * (i % 2), r ? 0.55 : 0.24, r ? 0.07 : 0.045, L, M.ST);
        if (r && i % 2) {
          blob(e, 0, 0.03, 0, 0.035, 0.015, M.PF);
          blob(e, 0, 0.05, 0, 0.012, 0.01, M.FY);
        }
      }
      if (r) {
        blob(g, 0.1, 0, 0.07, 0.06, 0.04, M.POT);
        blob(g, -0.09, 0, -0.08, 0.05, 0.035, M.POT);
      }
      break;
    }
    case 'beterraba': {
      const N = r ? 8 : 4;
      if (r) blob(g, 0, 0.03, 0, 0.13, 0.09, M.BR);
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU;
        const e = stem(g, Math.sin(a) * 0.05, r ? 0.08 : 0.02, Math.cos(a) * 0.05, a, 0.4, r ? 0.32 : 0.1, 0.014, 0.01, M.BS);
        leaf(e, 0, 0, 0, 0, 0.2, r ? 0.4 : 0.16, r ? 0.11 : 0.06, L, 0.7);
      }
      break;
    }
    case 'abobora': {
      if (r) {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU;
          blob(g, Math.sin(a) * 0.1, 0.17, Math.cos(a) * 0.1, 0.1, 0.17, M.PUM);
        }
        blob(g, 0, 0.17, 0, 0.1, 0.17, M.PUM);
        const e = stem(g, 0, 0.34, 0, 0, 0.2, 0.1, 0.03, 0.02, M.PS);
        stem(e, 0, 0, 0, 0, 0.6, 0.06, 0.02, 0.018, M.PS);
      } else {
        blob(g, 0.16, 0.04, 0.08, 0.045, 0.035, M.TOG);
      }
      for (let i = 0; i < (r ? 4 : 3); i++) {
        const a = i * (r ? 1.6 : 2.1) + 0.5;
        const e = stem(g, Math.sin(a) * 0.12, 0.02, Math.cos(a) * 0.12, a, r ? 0.95 : 0.8, r ? 0.35 : 0.14, 0.015, 0.012, M.PS);
        leaf(e, 0, 0, 0, 0, 0.9, r ? 0.34 : 0.14, r ? 0.17 : 0.07, L, 0.6);
      }
      bar(g, V(0.1, 0.01, 0.2), V(0.3, 0.012, 0.35), 0.012, 0.01, M.PS);
      bar(g, V(0.3, 0.012, 0.35), V(0.4, 0.012, 0.2), 0.01, 0.008, M.PS);
      break;
    }
    case 'pepino': {
      const H = r ? 1 : 0.32;
      const m = r ? 12 : 4;
      bar(g, V(0, 0, 0), V(0, H, 0), 0.012, 0.012, M.WOOD);
      let prev = V(0.05, 0.02, 0);
      for (let i = 1; i <= m; i++) {
        const a = i * 1.1;
        const y = (i / m) * H * 0.95;
        const p = V(Math.cos(a) * 0.05, y, Math.sin(a) * 0.05);
        bar(g, prev, p, 0.01, 0.01, M.STR);
        prev = p;
        if (i % 2 || !r) leaf(g, p.x, p.y, p.z, Math.PI * 0.5 - a, 1, r ? 0.2 : 0.1, r ? 0.08 : 0.05, L, 0.5);
        if (r && i % 4 === 0) {
          blob(g, p.x + Math.cos(a) * 0.05, p.y - 0.12, p.z + Math.sin(a) * 0.05, 0.035, 0.11, M.CUC);
          blob(g, p.x + Math.cos(a) * 0.05, p.y - 0.235, p.z + Math.sin(a) * 0.05, 0.02, 0.014, M.CUL);
        }
        if (r && i % 4 === 2) blob(g, p.x + Math.cos(a) * 0.06, p.y, p.z + Math.sin(a) * 0.06, 0.03, 0.012, M.FY);
      }
      break;
    }
    case 'tomate': {
      const H = r ? 1 : 0.3;
      const m = r ? 6 : 2;
      bar(g, V(0.05, 0, 0), V(0.05, H, 0), 0.012, 0.012, M.WOOD);
      let prev = V(0, 0, 0);
      for (let i = 1; i <= m; i++) {
        const a = i * 2.2;
        const y = (i / m) * H * 0.92;
        const p = V(Math.cos(a) * 0.03, y, Math.sin(a) * 0.03);
        bar(g, prev, p, 0.011, 0.01, M.STR);
        prev = p;
        compound(g, p.x, p.y, p.z, Math.PI * 0.5 - a, 1.05, r ? 0.3 : 0.14, r ? 0.07 : 0.04, L, M.ST);
        if (r && i > 1) {
          const c = V(Math.cos(a) * 0.09, y - 0.04, Math.sin(a) * 0.09);
          bar(g, p, c, 0.006, 0.006, M.STR);
          for (let k = 0; k < 2; k++) {
            const ok = k || i < 5;
            const q = blob(g, c.x + Math.cos(a) * 0.04 * k, c.y - 0.06 - k * 0.05, c.z + Math.sin(a) * 0.04 * k + 0.03 * k, 0.055, 0.05, ok ? M.TOM : M.TOG);
            blob(q, 0, 0.055, 0, 0.03, 0.008, M.TOG);
          }
        }
      }
      break;
    }
    case 'brocolis': {
      const LB = r ? M.LB : M.LS;
      const N = r ? 6 : 4;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU;
        const e = stem(g, Math.sin(a) * 0.04, 0.03, Math.cos(a) * 0.04, a, 0.75, r ? 0.22 : 0.08, 0.02, 0.015, M.BROS);
        leaf(e, 0, 0, 0, 0, 0.35, r ? 0.38 : 0.14, r ? 0.13 : 0.06, LB, 0.7);
      }
      if (r) {
        bar(g, V(0, 0, 0), V(0, 0.18, 0), 0.055, 0.045, M.BROS);
        const h = grp(g, 0, 0.22, 0);
        blob(h, 0, 0.05, 0, 0.13, 0.07, M.BRO);
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * TAU;
          blob(h, Math.sin(a) * 0.1, 0.04, Math.cos(a) * 0.1, 0.06, 0.06, M.BRO);
        }
      } else {
        blob(g, 0, 0.05, 0, 0.05, 0.035, M.BRO);
      }
      break;
    }
    case 'arroz': {
      const N = r ? 16 : 9;
      for (let i = 0; i < N; i++) {
        const a = i * 2.4;
        const d = 0.02 + (i % 4) * 0.025;
        const x = Math.sin(a) * d;
        const z = Math.cos(a) * d;
        if (r && i % 3 === 0) {
          const s1 = stem(g, x, 0, z, a, 0.15, 0.5, 0.008, 0.006, M.WH);
          const s2 = stem(s1, 0, 0, 0, 0, 0.95, 0.3, 0.006, 0.004, M.WH);
          for (let k = 0; k < 8; k++) blob(s2.start, 0, 0.02 + k * 0.034, 0, 0.014, 0.022, M.GR);
        } else {
          leaf(g, x, 0, z, a, 0.12 + 0.1 * (i % 3), r ? 0.5 : 0.22, r ? 0.025 : 0.018, r ? M.GOLD : M.LS, 0.7);
        }
      }
      break;
    }
    case 'feijao': {
      const H = r ? 0.9 : 0.25;
      const m = r ? 10 : 3;
      bar(g, V(0, 0, 0), V(0, H, 0), 0.012, 0.012, M.WOOD);
      let prev = V(0.04, 0.02, 0);
      for (let i = 1; i <= m; i++) {
        const a = i * 1.3;
        const y = (i / m) * H * 0.95;
        const p = V(Math.cos(a) * 0.04, y, Math.sin(a) * 0.04);
        bar(g, prev, p, 0.008, 0.008, M.STR);
        prev = p;
        if (i % 2 || !r) compound(g, p.x, p.y, p.z, Math.PI * 0.5 - a, 1, r ? 0.2 : 0.1, r ? 0.05 : 0.035, L, M.ST);
        if (r && i % 3 === 1) {
          const q = V(p.x + Math.cos(a) * 0.03, p.y - 0.09, p.z + Math.sin(a) * 0.03);
          const w = V(q.x + Math.cos(a) * 0.02, q.y - 0.1, q.z + Math.sin(a) * 0.02);
          bar(g, p, q, 0.016, 0.02, i % 2 ? M.POD : M.PODR);
          bar(g, q, w, 0.02, 0.006, i % 2 ? M.POD : M.PODR);
        }
      }
      break;
    }
    case 'trigo':
    default: {
      const N = r ? 18 : 14;
      for (let i = 0; i < N; i++) {
        const a = i * 2.4;
        const d = 0.03 + (i % 5) * 0.03;
        const x = Math.sin(a) * d;
        const z = Math.cos(a) * d;
        if (r) {
          const e = stem(g, x, 0, z, a, 0.06 + 0.08 * (i % 3), 0.7 + (0.1 * (i % 4)) / 3, 0.008, 0.006, M.WH);
          for (let k = 0; k < 7; k++) blob(e, 0, k * 0.03 + 0.01, 0, 0.026 - k * 0.0015, 0.02, M.WH);
          for (const s of [-1, 1]) bar(e, V(s * 0.012, 0.06, 0), V(s * 0.03, 0.3, 0), 0.003, 0.001, M.GR);
        } else {
          leaf(g, x, 0, z, a, 0.1 + 0.1 * (i % 3), 0.2, 0.02, M.LS, 0.6);
        }
      }
      break;
    }
  }

  return g;
}

/** Descarta apenas geometrias próprias de um grupo de cultura (preserva templates e materiais compartilhados). */
export function descartarGeometriasCultura(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh && !child.userData.geoCompartilhada) {
      (child as THREE.Mesh).geometry.dispose();
    }
  });
}

export function descartarMateriaisCulturas(): void {
  for (const partes of cacheTemplatesCulturas.values()) {
    for (const p of partes) p.geo.dispose();
  }
  cacheTemplatesCulturas.clear();
  if (!cacheMateriais) return;
  for (const m of Object.values(cacheMateriais)) {
    m.dispose();
  }
  cacheMateriais = null;
  for (const t of cacheTexturas) t.dispose();
  cacheTexturas.length = 0;
}
