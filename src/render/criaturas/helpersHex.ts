/**
 * Utilitários compartilhados para todos os modelos hexagonais procedurais
 * (texturas 32×32 em SRGBColorSpace com cache por espécie, compactação via
 * SkinnedMesh com vertex colors, ossos e interpolação).
 */

import * as THREE from 'three';

export type ModoAnimacaoCriatura =
  | 'idle'
  | 'walk'
  | 'atk'
  | 'arremesso'
  | 'fly'
  | 'swoop'
  | 'run'
  | 'howl'
  | 'capinar'
  | 'semear'
  | 'enxada';

export interface InstanciaCriaturaHex {
  root: THREE.Group;
  atualizar: (t: number, modo: ModoAnimacaoCriatura) => void;
  definirLa?: (comLa: boolean) => void;
  definirSelado?: (selado: boolean) => void;
}

export interface CacheMateriaisEspecie {
  materiais: THREE.Material[];
  texturas: THREE.Texture[];
  cache: Map<string, THREE.Material>;
  dispor: () => void;
}

export function criarCacheMateriaisEspecie(): CacheMateriaisEspecie {
  const materiais: THREE.Material[] = [];
  const texturas: THREE.Texture[] = [];
  const cache = new Map<string, THREE.Material>();
  return {
    materiais,
    texturas,
    cache,
    dispor() {
      for (const m of materiais) m.dispose();
      for (const tx of texturas) tx.dispose();
      materiais.length = 0;
      texturas.length = 0;
      cache.clear();
    },
  };
}

export type FabricaCriaturaHex = (
  cache: CacheMateriaisEspecie,
  usarSombras: boolean,
) => InstanciaCriaturaHex;

/**
 * Configura sombra em todos os meshes de uma criatura hexagonal.
 */
export function aplicarSombrasCriatura(root: THREE.Object3D, castShadow: boolean): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.castShadow !== castShadow) obj.castShadow = castShadow;
      if (!obj.receiveShadow) obj.receiveShadow = true;
    }
  });
}

/**
 * Libera todas as geometrias alocadas por uma instância de criatura.
 */
export function descartarGeometriasCriatura(root: THREE.Object3D): void {
  const vistas = new Set<THREE.BufferGeometry>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry && !vistas.has(obj.geometry)) {
      vistas.add(obj.geometry);
      obj.geometry.dispose();
    }
    if (obj instanceof THREE.SkinnedMesh && obj.skeleton) {
      obj.skeleton.dispose();
    }
  });
}

/**
 * Cria textura procedural 32×32 com NearestFilter e SRGBColorSpace.
 * Armazena a cor média sRGB (0..1) em `userData.corMediaRgb` para bake rápido em vertex colors.
 */
export function criarTex32(
  fn: (x: number, y: number) => number[],
  rep: number | undefined,
  cache: CacheMateriaisEspecie,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d');
  let somaR = 0;
  let somaG = 0;
  let somaB = 0;
  let amostras = 0;
  if (ctx) {
    const im = ctx.createImageData(32, 32);
    for (let j = 0; j < 32; j++) {
      for (let i = 0; i < 32; i++) {
        const p = fn(i, j);
        const r = Math.max(0, Math.min(255, Math.round(p[0] ?? 180)));
        const g = Math.max(0, Math.min(255, Math.round(p[1] ?? 180)));
        const b = Math.max(0, Math.min(255, Math.round(p[2] ?? 180)));
        const k = (j * 32 + i) * 4;
        im.data[k] = r;
        im.data[k + 1] = g;
        im.data[k + 2] = b;
        im.data[k + 3] = 255;
        somaR += r;
        somaG += g;
        somaB += b;
        amostras++;
      }
    }
    ctx.putImageData(im, 0, 0);
  }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  const repVal = rep || 6;
  t.repeat.set(repVal, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData.corMediaRgb = amostras > 0
    ? [somaR / (amostras * 255), somaG / (amostras * 255), somaB / (amostras * 255)]
    : [0.7, 0.7, 0.7];
  t.userData.ehDetalheUnico = rep === 1;
  cache.texturas.push(t);
  return t;
}

const _corTemp = new THREE.Color();
const _matTemp = new THREE.Matrix4();
const _invRootTemp = new THREE.Matrix4();
const _normalMatTemp = new THREE.Matrix3();
const _vTemp = new THREE.Vector3();
const _nTemp = new THREE.Vector3();

function obterToggleAncestral(obj: THREE.Object3D, root: THREE.Object3D): 'la' | 'pelada' | '' {
  let atual: THREE.Object3D | null = obj;
  while (atual && atual !== root) {
    const tag = atual.userData?.grupoToggle;
    if (tag === 'la' || tag === 'pelada') return tag;
    atual = atual.parent;
  }
  return '';
}

function temNaoMesclar(obj: THREE.Object3D, root: THREE.Object3D): boolean {
  let atual: THREE.Object3D | null = obj;
  while (atual && atual !== root) {
    if (atual.userData?.naoMesclar) return true;
    atual = atual.parent;
  }
  return false;
}

function obterCorLinearMaterial(mat: THREE.Material, out: THREE.Color): void {
  const m = mat as THREE.MeshLambertMaterial & {
    map?: THREE.Texture | null;
    color?: THREE.Color;
  };
  const corMedia = m.map?.userData?.corMediaRgb as [number, number, number] | undefined;
  if (corMedia) {
    out.setRGB(corMedia[0], corMedia[1], corMedia[2], THREE.SRGBColorSpace);
    if (m.color) out.multiply(m.color);
    return;
  }
  if (m.color) {
    out.copy(m.color);
    return;
  }
  out.setRGB(0.65, 0.65, 0.65, THREE.SRGBColorSpace);
}

function obterOuCriarMaterialBucket(
  cache: CacheMateriaisEspecie,
  chave: string,
  criar: () => THREE.Material,
): THREE.Material {
  const existente = cache.cache.get(chave);
  if (existente) return existente;
  const mat = criar();
  cache.cache.set(chave, mat);
  cache.materiais.push(mat);
  return mat;
}

interface BucketSkin {
  chave: string;
  toggle: 'la' | 'pelada' | '';
  material: THREE.Material;
  manterUv: boolean;
  positions: number[];
  normals: number[];
  colors: number[];
  uvs: number[];
  skinIndices: number[];
  skinWeights: number[];
}

/**
 * Compacta um modelo hexagonal articulado (de 13 a 189 malhas separadas) em 1 a 4
 * `THREE.SkinnedMesh` compartilhando o mesmo esqueleto de articulações (`THREE.Group`).
 * Preserva 100% das animações `tick(t)` existentes e derruba drasticamente os draw calls.
 */
export function compactarCriaturaHex(
  root: THREE.Group,
  cache: CacheMateriaisEspecie,
  usarSombras: boolean,
): void {
  if (root.userData.compactado) return;
  root.userData.compactado = true;

  // Garante bind pose limpa com root em identidade
  const prevPos = root.position.clone();
  const prevRot = root.rotation.clone();
  const prevScale = root.scale.clone();
  root.position.set(0, 0, 0);
  root.rotation.set(0, 0, 0);
  root.scale.set(1, 1, 1);
  root.updateMatrixWorld(true);
  _invRootTemp.copy(root.matrixWorld).invert();

  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj instanceof THREE.SkinnedMesh || obj instanceof THREE.InstancedMesh) return;
    if (!obj.geometry || !obj.parent) return;
    if (temNaoMesclar(obj, root)) return;
    meshes.push(obj);
  });

  if (meshes.length <= 2) {
    root.position.copy(prevPos);
    root.rotation.copy(prevRot);
    root.scale.copy(prevScale);
    aplicarSombrasCriatura(root, usarSombras);
    return;
  }

  // Mapeia cada Group pai único para um THREE.Bone filho dele (mantém hierarquia intacta)
  const bonePorPai = new Map<THREE.Object3D, number>();
  const bones: THREE.Bone[] = [];
  const boneInverses: THREE.Matrix4[] = [];

  const obterBoneIdx = (pai: THREE.Object3D): number => {
    const existente = bonePorPai.get(pai);
    if (existente !== undefined) return existente;
    const bone = new THREE.Bone();
    bone.name = `bone_${bones.length}`;
    pai.add(bone);
    bone.updateMatrixWorld(true);
    const inv = bone.matrixWorld.clone().invert();
    const idx = bones.length;
    bones.push(bone);
    boneInverses.push(inv);
    bonePorPai.set(pai, idx);
    return idx;
  };

  const buckets = new Map<string, BucketSkin>();
  const obterBucket = (
    mat: THREE.Material,
    toggle: 'la' | 'pelada' | '',
  ): BucketSkin => {
    const ehBasic = mat instanceof THREE.MeshBasicMaterial;
    const mAny = mat as THREE.MeshLambertMaterial & {
      map?: THREE.Texture | null;
      emissive?: THREE.Color;
      emissiveIntensity?: number;
      side?: THREE.Side;
      transparent?: boolean;
      opacity?: number;
      depthWrite?: boolean;
    };
    const ehDetalheUnico = Boolean(mAny.map?.userData?.ehDetalheUnico);
    const emHex = !ehBasic && mAny.emissive ? mAny.emissive.getHex() : 0;
    const emInt = !ehBasic && emHex !== 0 ? Math.round((mAny.emissiveIntensity ?? 1) * 100) : 0;
    const transp = Boolean(mAny.transparent);
    const opKey = transp ? Math.round((mAny.opacity ?? 1) * 100) : 100;
    const dwKey = mAny.depthWrite === false ? 0 : 1;
    const dsKey = mAny.side === THREE.DoubleSide ? 1 : 0;

    let chave: string;
    let manterUv = false;
    let matBucket: THREE.Material;

    if (ehDetalheUnico && mAny.map) {
      // Mantém texturas únicas 1:1 (ex.: pupilas/íris de olhos) em 1 draw call separado
      manterUv = true;
      chave = `det|${toggle}|${mat.uuid}`;
      matBucket = mat;
    } else if (ehBasic) {
      chave = `basic|${toggle}|${transp ? 1 : 0}|${opKey}|${dsKey}`;
      matBucket = obterOuCriarMaterialBucket(cache, `skin_${chave}`, () =>
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: transp,
          opacity: transp ? opKey / 100 : 1,
          side: dsKey ? THREE.DoubleSide : THREE.FrontSide,
        }),
      );
    } else {
      chave = `lam|${toggle}|${transp ? 1 : 0}|${opKey}|${dwKey}|${dsKey}|${emHex}|${emInt}`;
      matBucket = obterOuCriarMaterialBucket(cache, `skin_${chave}`, () =>
        new THREE.MeshLambertMaterial({
          vertexColors: true,
          flatShading: true,
          transparent: transp,
          opacity: transp ? opKey / 100 : 1,
          depthWrite: dwKey === 1,
          side: dsKey ? THREE.DoubleSide : THREE.FrontSide,
          emissive: emHex !== 0 ? new THREE.Color(emHex) : new THREE.Color(0x000000),
          emissiveIntensity: emHex !== 0 ? emInt / 100 : 0,
        }),
      );
    }

    let b = buckets.get(chave);
    if (!b) {
      b = {
        chave,
        toggle,
        material: matBucket,
        manterUv,
        positions: [],
        normals: [],
        colors: [],
        uvs: [],
        skinIndices: [],
        skinWeights: [],
      };
      buckets.set(chave, b);
    }
    return b;
  };

  // Acumula geometrias de cada mesh nos buckets mantendo o vínculo ao bone pai
  for (let mi = 0; mi < meshes.length; mi++) {
    const mesh = meshes[mi];
    const pai = mesh.parent!;
    const boneIdx = obterBoneIdx(pai);
    const toggle = obterToggleAncestral(mesh, root);

    _matTemp.multiplyMatrices(_invRootTemp, mesh.matrixWorld);
    _normalMatTemp.getNormalMatrix(_matTemp);

    const geo = mesh.geometry;
    const posAttr = geo.getAttribute('position');
    if (!posAttr) continue;
    const normAttr = geo.getAttribute('normal');
    const uvAttr = geo.getAttribute('uv');
    const indexAttr = geo.index;
    const totalVerts = indexAttr ? indexAttr.count : posAttr.count;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const groups =
      Array.isArray(mesh.material) && geo.groups.length > 0
        ? geo.groups
        : [{ start: 0, count: totalVerts, materialIndex: 0 }];

    for (let gi = 0; gi < groups.length; gi++) {
      const grp = groups[gi];
      const mat = mats[grp.materialIndex ?? 0] ?? mats[0];
      if (!mat) continue;
      const bucket = obterBucket(mat, toggle);
      obterCorLinearMaterial(mat, _corTemp);

      const start = Math.max(0, grp.start);
      const end = Math.min(totalVerts, grp.start + (grp.count === Infinity ? totalVerts : grp.count));

      for (let v = start; v < end; v++) {
        const vi = indexAttr ? indexAttr.getX(v) : v;
        _vTemp.fromBufferAttribute(posAttr, vi).applyMatrix4(_matTemp);
        bucket.positions.push(_vTemp.x, _vTemp.y, _vTemp.z);

        if (normAttr) {
          _nTemp.fromBufferAttribute(normAttr, vi).applyMatrix3(_normalMatTemp).normalize();
          bucket.normals.push(_nTemp.x, _nTemp.y, _nTemp.z);
        } else {
          bucket.normals.push(0, 1, 0);
        }

        if (bucket.manterUv && uvAttr) {
          bucket.uvs.push(uvAttr.getX(vi), uvAttr.getY(vi));
        } else {
          // Microvariação por triângulo dá leitura crisp low-poly sem precisar de textura
          const triIdx = Math.floor(v / 3);
          const jitter = 0.96 + (((triIdx * 37 + mi * 17) & 7) / 7) * 0.08;
          bucket.colors.push(
            Math.min(1, _corTemp.r * jitter),
            Math.min(1, _corTemp.g * jitter),
            Math.min(1, _corTemp.b * jitter),
          );
        }

        bucket.skinIndices.push(boneIdx, 0, 0, 0);
        bucket.skinWeights.push(1, 0, 0, 0);
      }
    }
  }

  if (buckets.size === 0 || bones.length === 0) {
    root.position.copy(prevPos);
    root.rotation.copy(prevRot);
    root.scale.copy(prevScale);
    aplicarSombrasCriatura(root, usarSombras);
    return;
  }

  // Remove e libera os meshes originais antes de anexar os SkinnedMeshes mesclados
  for (let mi = 0; mi < meshes.length; mi++) {
    const m = meshes[mi];
    m.parent?.remove(m);
    m.geometry.dispose();
  }

  const skeleton = new THREE.Skeleton(bones, boneInverses);
  const bindIdentity = new THREE.Matrix4();
  const meshesLa: THREE.Object3D[] = [];
  const meshesPelada: THREE.Object3D[] = [];

  for (const b of buckets.values()) {
    if (b.positions.length === 0) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.normals, 3));
    if (b.manterUv) {
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uvs, 2));
    } else {
      geo.setAttribute('color', new THREE.Float32BufferAttribute(b.colors, 3));
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(b.skinIndices, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(b.skinWeights, 4));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();

    const skinned = new THREE.SkinnedMesh(geo, b.material);
    skinned.castShadow = usarSombras;
    skinned.receiveShadow = true;
    // Margem folgada para o frustum culling acompanhar animações de braços/cauda/pulo
    if (geo.boundingSphere) {
      geo.boundingSphere.radius = Math.max(geo.boundingSphere.radius * 1.45, 0.8);
    }
    skinned.bind(skeleton, bindIdentity);
    root.add(skinned);

    if (b.toggle === 'la') {
      meshesLa.push(skinned);
      skinned.visible = true;
    } else if (b.toggle === 'pelada') {
      meshesPelada.push(skinned);
      skinned.visible = false;
    }
  }

  if (meshesLa.length > 0) root.userData.meshesLa = meshesLa;
  if (meshesPelada.length > 0) root.userData.meshesPelada = meshesPelada;

  root.position.copy(prevPos);
  root.rotation.copy(prevRot);
  root.scale.copy(prevScale);
  root.updateMatrixWorld(true);
}

export function ez(x: number): number {
  return x * x * (3 - 2 * x);
}

export function key(p: number, k: Array<[number, number]>): number {
  for (let i = 1; i < k.length; i++) {
    if (p <= k[i][0]) {
      const a = k[i - 1];
      const b = k[i];
      const u = ez((p - a[0]) / (b[0] - a[0]));
      return a[1] + (b[1] - a[1]) * u;
    }
  }
  return k[k.length - 1][1];
}
