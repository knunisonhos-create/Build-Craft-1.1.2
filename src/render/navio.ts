/**
 * Modelo 3D procedural de Navio Médio para a cidade costeira portuária.
 *
 * Otimizado conforme REGRAS_OTIMIZACAO.md:
 *  - Todas as peças são mescladas por material (`mergeGeometries`), resultando em apenas
 *    7 meshes por navio (~850 triângulos, bem abaixo do limite de 12 peças / 4.000 triângulos).
 *  - Geometrias, texturas e materiais são compartilhados entre os navios do porto e
 *    validados por `bloquearSeObjetoPesado`.
 *  - Animação suave de balanço na água é pausada automaticamente quando longe da câmera.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ALTURA_AGUA_MAR } from '../tipos';
import type { CilindroColisao3D } from './colisaoProps';
import { bloquearSeObjetoPesado } from './guardaPesoObjetos';

export const COMPRIMENTO_NAVIO_MEDIO = 15.6;
export const LARGURA_NAVIO_MEDIO = 4.2;

export interface InstanciaNavioRender {
  grupo: THREE.Group;
  xCena: number;
  zCena: number;
  yBase: number;
  yawBase: number;
  fase: number;
  atracado: boolean;
}

export interface PacoteAssetsNavioMedio {
  geometriasPorMat: Array<{
    geometria: THREE.BufferGeometry;
    material: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
  }>;
  matLanterna: THREE.MeshBasicMaterial;
  texturas: THREE.Texture[];
  materiais: THREE.Material[];
  geometrias: THREE.BufferGeometry[];
  dispose: () => void;
}

function criarTexturaTabuasNavio(
  corBase: [number, number, number],
  variacao: number,
  seedInit: number,
): THREE.CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    let s = (seedInit >>> 0) || 1;
    const rnd = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 0x100000000;
    };
    for (let y = 0; y < size; y++) {
      const linhaJunta = y % 8 === 0;
      const juntaVert = ((y >> 3) * 11 + 5) % size;
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const escuro = linhaJunta || (x === juntaVert && y % 8 !== 0) ? -22 : 0;
        const grao = (rnd() - 0.5) * variacao + Math.sin(x * 0.45 + y * 0.15) * 4;
        img.data[idx] = Math.max(12, Math.min(245, Math.round(corBase[0] + escuro + grao)));
        img.data[idx + 1] = Math.max(12, Math.min(245, Math.round(corBase[1] + escuro + grao)));
        img.data[idx + 2] = Math.max(12, Math.min(245, Math.round(corBase[2] + escuro + grao)));
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function criarTexturaVelaNavio(): THREE.CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      const costuraH = y === 0 || y === size - 1 || y % 10 === 0;
      for (let x = 0; x < size; x++) {
        const costuraV = x === 0 || x === size - 1 || x % 16 === 0;
        const tecido = ((x + y) % 2 === 0 ? 3 : -3) + (costuraH || costuraV ? -14 : 0);
        const idx = (y * size + x) * 4;
        img.data[idx] = Math.max(150, Math.min(248, 234 + tecido));
        img.data[idx + 1] = Math.max(145, Math.min(242, 224 + tecido));
        img.data[idx + 2] = Math.max(130, Math.min(230, 198 + tecido));
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function normalizarGeo(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  geo.dispose();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return g;
}

/** Cria uma vela retangular estufada pelo vento (malha compacta 4×3 = 24 triângulos). */
function criarGeometriaVelaEstufada(
  larguraTopo: number,
  larguraBase: number,
  altura: number,
  estufamento: number,
): THREE.BufferGeometry {
  const cols = 4;
  const rows = 3;
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const v = r / rows; // 0 = topo, 1 = base
    const y = (0.5 - v) * altura;
    const larg = larguraTopo + (larguraBase - larguraTopo) * v;
    const arcoV = Math.sin(v * Math.PI);
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const x = (u - 0.5) * larg;
      const arcoU = Math.sin(u * Math.PI);
      const z = arcoU * arcoV * estufamento;
      pos.push(x, y, z);
      uvs.push(u, 1 - v);
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = (r + 1) * (cols + 1) + c;
      const e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Cria uma vela triangular de proa (bujarrona) estufada. */
function criarGeometriaVelaTriangular(comprimento: number, altura: number): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const vertices = new Float32Array([
    0, 0, 0,
    0, altura, -comprimento * 0.85,
    0, altura * 0.12, -comprimento,
    0.26, altura * 0.35, -comprimento * 0.45,
  ]);
  // 2 faces com leve curvatura central
  const nonIdx = new Float32Array([
    vertices[0], vertices[1], vertices[2],
    vertices[3], vertices[4], vertices[5],
    vertices[9], vertices[10], vertices[11],

    vertices[0], vertices[1], vertices[2],
    vertices[9], vertices[10], vertices[11],
    vertices[6], vertices[7], vertices[8],

    vertices[3], vertices[4], vertices[5],
    vertices[6], vertices[7], vertices[8],
    vertices[9], vertices[10], vertices[11],
  ]);
  const uvs = new Float32Array([
    0, 0, 0.5, 1, 0.5, 0.4,
    0, 0, 0.5, 0.4, 1, 0.1,
    0.5, 1, 1, 0.1, 0.5, 0.4,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(nonIdx, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Cria o pacote compartilhado de geometrias mescladas (7 materiais/meshes) para Navios Médios.
 * Eixo local do navio: frente (proa) em +Z, popa em -Z, linha d'água em Y = 0.
 */
export function criarPacoteAssetsNavioMedio(
  seedTex = 707,
  usarSombras = true,
): PacoteAssetsNavioMedio {
  const texCasco = criarTexturaTabuasNavio([96, 62, 38], 18, seedTex);
  const texConves = criarTexturaTabuasNavio([154, 114, 72], 14, seedTex + 11);
  const texMastro = criarTexturaTabuasNavio([118, 82, 48], 12, seedTex + 23);
  const texVela = criarTexturaVelaNavio();

  const mCasco = new THREE.MeshStandardMaterial({
    map: texCasco,
    roughness: 0.9,
    metalness: 0.02,
    flatShading: true,
  });
  const mConves = new THREE.MeshStandardMaterial({
    map: texConves,
    roughness: 0.88,
    metalness: 0,
    flatShading: true,
  });
  const mMastros = new THREE.MeshStandardMaterial({
    map: texMastro,
    roughness: 0.88,
    metalness: 0,
    flatShading: true,
  });
  const mVelas = new THREE.MeshStandardMaterial({
    map: texVela,
    roughness: 0.94,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  const mBandeira = new THREE.MeshStandardMaterial({
    color: 0xb9382e,
    roughness: 0.92,
    side: THREE.DoubleSide,
    flatShading: true,
  });
  const mMetal = new THREE.MeshStandardMaterial({
    color: 0x39424b,
    roughness: 0.55,
    metalness: 0.38,
    flatShading: true,
  });
  const mLanterna = new THREE.MeshBasicMaterial({ color: 0xffc668 });

  const materiais: THREE.Material[] = [
    mCasco,
    mConves,
    mMastros,
    mVelas,
    mBandeira,
    mMetal,
    mLanterna,
  ];
  const texturas: THREE.Texture[] = [texCasco, texConves, texMastro, texVela];

  const balde = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const add = (
    mat: THREE.Material,
    geo: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ): void => {
    const g = normalizarGeo(geo);
    if (rx !== 0) g.rotateX(rx);
    if (ry !== 0) g.rotateY(ry);
    if (rz !== 0) g.rotateZ(rz);
    g.translate(x, y, z);
    let arr = balde.get(mat);
    if (!arr) {
      arr = [];
      balde.set(mat, arr);
    }
    arr.push(g);
  };

  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
  const cyl = (rt: number, rb: number, h: number, s = 6) => new THREE.CylinderGeometry(rt, rb, h, s);

  // 1. Casco estilizado em camadas (quilha submersa + corpo principal + proa afilada + popa elevada)
  add(mCasco, box(1.2, 0.9, 12.6), 0, -0.45, 0); // quilha
  add(mCasco, box(3.3, 1.35, 10.2), 0, 0.28, -0.2); // casco inferior
  add(mCasco, box(4.0, 1.05, 8.8), 0, 1.15, -0.4); // casco superior
  // Proa afilada em degraus rumo a +Z
  add(mCasco, box(2.8, 1.85, 2.2), 0, 0.72, 4.9);
  add(mCasco, box(1.65, 1.95, 1.8), 0, 0.85, 6.2);
  add(mCasco, box(0.75, 1.65, 1.3), 0, 1.05, 7.25);
  // Popa e castelo de ré (-Z)
  add(mCasco, box(3.6, 1.7, 2.6), 0, 0.95, -5.6);
  add(mCasco, box(3.8, 1.1, 3.2), 0, 2.15, -5.2);
  // Leme na popa
  add(mCasco, box(0.26, 1.9, 1.1), 0, -0.15, -6.95);
  // Amuradas laterais do convés principal
  for (const s of [-1, 1]) {
    add(mCasco, box(0.28, 0.72, 8.6), s * 1.9, 1.92, -0.35);
    add(mCasco, box(0.26, 0.62, 3.1), s * 1.8, 2.95, -5.2);
  }
  add(mCasco, box(3.8, 0.65, 0.28), 0, 2.95, -6.75); // balaustrada traseira

  // 2. Convés claro, cabine do capitão, carga e gurupés
  add(mConves, box(3.65, 0.18, 8.6), 0, 1.68, -0.2); // convés principal
  add(mConves, box(2.4, 0.18, 2.2), 0, 1.75, 4.9); // castelo de proa
  add(mConves, box(3.45, 0.18, 3.1), 0, 2.72, -5.2); // tombadilho de popa
  // Cabine do capitão sob o tombadilho (com moldura frontal e janelas)
  add(mConves, box(3.15, 1.15, 2.6), 0, 2.08, -5.35);
  add(mLanterna, box(0.55, 0.42, 0.1), -0.85, 2.25, -6.68);
  add(mLanterna, box(0.55, 0.42, 0.1), 0.85, 2.25, -6.68);
  // Escadinhas laterais para o tombadilho
  add(mConves, box(0.95, 0.35, 0.7), -1.15, 1.88, -3.45);
  add(mConves, box(0.95, 0.55, 0.55), -1.15, 2.18, -3.72);
  // Caixotes e barris de carga no convés
  add(mConves, box(0.95, 0.85, 0.95), 0.95, 2.18, 1.4, 0, 0.22);
  add(mConves, box(0.78, 0.68, 0.78), 0.65, 2.10, 2.45, 0, -0.15);
  add(mConves, cyl(0.32, 0.32, 0.78, 6), -1.05, 2.15, -1.6);
  add(mConves, cyl(0.32, 0.32, 0.78, 6), -0.45, 2.15, -1.85);

  // 3. Mastros, vergas, gávea, gurupés e estais
  // Gurupés inclinado na proa (+Z)
  add(mMastros, cyl(0.09, 0.18, 4.4, 6), 0, 2.45, 8.2, Math.PI * 0.38);
  // Mastro Principal (centro)
  add(mMastros, cyl(0.14, 0.24, 10.6, 6), 0, 6.8, -0.2);
  add(mMastros, box(1.25, 0.22, 1.15), 0, 8.4, -0.2); // cesto da gávea
  add(mMastros, cyl(0.09, 0.11, 6.4, 6), 0, 7.6, 0.15, 0, 0, Math.PI * 0.5); // verga inferior principal
  add(mMastros, cyl(0.07, 0.09, 4.6, 6), 0, 10.5, 0.12, 0, 0, Math.PI * 0.5); // verga superior principal
  // Mastro da Proa (traquete)
  add(mMastros, cyl(0.11, 0.19, 8.2, 6), 0, 5.6, 3.6);
  add(mMastros, cyl(0.08, 0.10, 5.0, 6), 0, 6.5, 3.9, 0, 0, Math.PI * 0.5); // verga inferior proa
  add(mMastros, cyl(0.06, 0.08, 3.6, 6), 0, 8.85, 3.88, 0, 0, Math.PI * 0.5); // verga superior proa
  // Estais simples (cabos esticados entre mastros e proa/popa)
  add(mMastros, cyl(0.03, 0.03, 6.4, 4), 0, 6.3, 6.45, -0.78);
  add(mMastros, cyl(0.03, 0.03, 5.8, 4), 0, 9.6, 1.7, -1.16);
  add(mMastros, cyl(0.03, 0.03, 7.5, 4), 0, 7.4, -3.1, 0.72);

  // 4. Velas estufadas pelo vento (curvas, visíveis de ambos os lados)
  add(mVelas, criarGeometriaVelaEstufada(6.0, 5.6, 3.5, 0.72), 0, 5.8, 0.25);
  add(mVelas, criarGeometriaVelaEstufada(4.3, 4.5, 2.3, 0.55), 0, 9.3, 0.20);
  add(mVelas, criarGeometriaVelaEstufada(4.6, 4.4, 2.8, 0.62), 0, 5.05, 3.98);
  add(mVelas, criarGeometriaVelaEstufada(3.3, 3.5, 1.9, 0.45), 0, 7.85, 3.95);
  add(mVelas, criarGeometriaVelaTriangular(4.6, 5.1), 0, 3.2, 9.45);

  // 5. Bandeiras e flâmulas (mastro principal + popa)
  add(mBandeira, box(0.08, 0.55, 1.75), 0, 12.0, -1.05);
  add(mMastros, cyl(0.04, 0.06, 2.2, 4), 0, 3.85, -6.7, -0.18);
  add(mBandeira, box(0.08, 0.68, 1.35), 0, 4.55, -7.52);

  // 6. Ferragens e âncora metálica
  add(mMetal, box(0.75, 0.9, 0.75), 0, 2.05, -0.6); // cabrestante do convés
  add(mMetal, box(0.22, 1.05, 0.26), 1.45, 1.15, 5.75); // haste da âncora
  add(mMetal, box(0.85, 0.24, 0.24), 1.45, 0.72, 5.75); // braço da âncora
  // Cabeços de amarração / anéis no convés
  for (const [bx, bz] of [
    [-1.75, 3.1],
    [1.75, 3.1],
    [-1.75, -3.2],
    [1.75, -3.2],
  ]) {
    add(mMetal, cyl(0.14, 0.16, 0.42, 6), bx, 2.05, bz);
  }

  // 7. Lanternas de navegação (popa + gávea)
  add(mMetal, cyl(0.05, 0.05, 0.75, 4), 0, 3.45, -6.72);
  add(mLanterna, box(0.26, 0.34, 0.26), 0, 3.92, -6.72);
  add(mLanterna, box(0.22, 0.28, 0.22), 0, 8.72, 0.45);

  const geometriasPorMat: PacoteAssetsNavioMedio['geometriasPorMat'] = [];
  const geometrias: THREE.BufferGeometry[] = [];
  for (const [mat, lista] of balde.entries()) {
    if (lista.length === 0) continue;
    const merged = mergeGeometries(lista, false);
    for (let i = 0; i < lista.length; i++) lista[i].dispose();
    if (!merged) continue;
    merged.computeBoundingSphere();
    geometrias.push(merged);
    const ehLanterna = mat === mLanterna;
    geometriasPorMat.push({
      geometria: merged,
      material: mat,
      castShadow: usarSombras && !ehLanterna,
      receiveShadow: usarSombras && !ehLanterna,
    });
  }

  return {
    geometriasPorMat,
    matLanterna: mLanterna,
    texturas,
    materiais,
    geometrias,
    dispose: () => {
      for (const g of geometrias) g.dispose();
      for (const m of materiais) m.dispose();
      for (const t of texturas) t.dispose();
    },
  };
}

/** Constrói uma instância leve de Navio Médio usando geometrias/materiais compartilhados. */
export function criarInstanciaNavioMedio(
  assets: PacoteAssetsNavioMedio,
  mundoX: number,
  mundoZ: number,
  yaw: number,
  atracado: boolean,
  fase: number,
  offsetCenaX: number,
  offsetCenaZ: number,
): InstanciaNavioRender | null {
  const grupo = new THREE.Group();
  for (let i = 0; i < assets.geometriasPorMat.length; i++) {
    const item = assets.geometriasPorMat[i];
    const mesh = new THREE.Mesh(item.geometria, item.material);
    mesh.castShadow = item.castShadow;
    mesh.receiveShadow = item.receiveShadow;
    mesh.userData.geoCompartilhada = true;
    grupo.add(mesh);
  }

  if (bloquearSeObjetoPesado(grupo, 'navio_medio_costeiro')) {
    return null;
  }

  const xCena = mundoX + offsetCenaX;
  const zCena = mundoZ + offsetCenaZ;
  const yBase = ALTURA_AGUA_MAR;
  grupo.position.set(xCena, yBase, zCena);
  grupo.rotation.set(0, yaw, 0);

  return {
    grupo,
    xCena,
    zCena,
    yBase,
    yawBase: yaw,
    fase,
    atracado,
  };
}

/** Registra cilindros de colisão para que o jogador não atravesse o casco do navio médio. */
export function coletarCilindrosColisaoNavio(
  mundoX: number,
  mundoZ: number,
  yaw: number,
  offsetCenaX: number,
  offsetCenaZ: number,
): CilindroColisao3D[] {
  const cilindros: CilindroColisao3D[] = [];
  const dirX = Math.sin(yaw);
  const dirZ = Math.cos(yaw);
  for (const [dLong, raio] of [
    [-5.0, 1.85],
    [-2.4, 2.0],
    [0.2, 2.05],
    [2.8, 1.9],
    [5.2, 1.45],
  ]) {
    cilindros.push({
      x: mundoX + dirX * dLong + offsetCenaX,
      z: mundoZ + dirZ * dLong + offsetCenaZ,
      yBase: ALTURA_AGUA_MAR - 1.2,
      raio,
      altura: 4.4,
    });
  }
  return cilindros;
}

/** Atualiza balanço suave na água apenas quando os navios estão próximos da câmera. */
export function atualizarAnimacaoNaviosPorto(
  navios: readonly InstanciaNavioRender[],
  tempo: number,
  camX: number,
  camZ: number,
): void {
  for (let i = 0; i < navios.length; i++) {
    const n = navios[i];
    const dist = Math.hypot(camX - n.xCena, camZ - n.zCena);
    if (dist > 95) {
      n.grupo.position.y = n.yBase;
      n.grupo.rotation.x = 0;
      n.grupo.rotation.z = 0;
      continue;
    }
    const ampY = n.atracado ? 0.05 : 0.14;
    const ampRoll = n.atracado ? 0.015 : 0.036;
    const ampPitch = n.atracado ? 0.01 : 0.022;
    const s1 = Math.sin(tempo * 1.15 + n.fase);
    const s2 = Math.cos(tempo * 0.88 + n.fase * 1.7);
    n.grupo.position.y = n.yBase + s1 * ampY;
    n.grupo.rotation.z = s2 * ampRoll;
    n.grupo.rotation.x = s1 * ampPitch;
  }
}
