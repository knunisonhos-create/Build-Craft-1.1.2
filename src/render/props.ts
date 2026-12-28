/**
 * Sistema de props 3D procedurais compostos (árvores, pinheiros, palmeiras,
 * acácias, baobás, ciprestes, bambus, arbustos, cactos, pedras, cristais roxos,
 * cogumelos, juncos, troncos caídos, ruínas e vitórias-régias) usando InstancedMesh.
 *
 * Cada prop combina múltiplas sub-peças esculpidas (pivô em y = 0, nada flutuando)
 * e a folhagem balança suavemente no vertex shader de acordo com o vento do bioma.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { LotePropInstancias, TipoProp } from '../tipos';
import {
  criarGeometriaSpriteCruzado,
  criarMaterialSpriteVegetacao,
  criarTexturaErvaSprite,
  criarTexturaJuncoSprite,
  type UniformsVentoSprite,
} from './spritesVegetacao';
import {
  pontoEmZonasConstrucao,
  type ZonaExclusaoConstrucao,
} from '../jogo/zonasExclusaoConstrucao';
import {
  obterExtrasVisuaisArvore,
  type ExtraVisualArvore,
} from '../jogo/recursosForjasLogica';
import {
  DIST_ANIM_VENTO_ARVORE_FIM,
  DIST_ANIM_VENTO_ARVORE_INICIO,
  classificarCategoriaProp,
  ehArvoreSemCopa,
  ehTipoArvoreConifera,
} from './visibilidadeObjetosLogica';

const _matZeroProp = new THREE.Matrix4().makeScale(0, 0, 0);
const _matTmpProp = new THREE.Matrix4();


const TIPOS_PROP_ROCHA: ReadonlySet<string> = new Set([
  'pedra',
  'pedra_grande',
  'rocha_grande',
  'mesa_rocha',
  'veio_minerio',
  'veio_carvao',
  'veio_cobre',
  'veio_ferro',
  'veio_prata',
  'veio_ouro',
]);

/**
 * Textura pixel-art chunky (32×32) de rocha para boulders e veios mineráveis,
 * com densidade de pixel compatível com os blocos do chão e alto contraste de facetas/fissuras.
 */
function criarTexturaRochaProps(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const tam = 32;
  const c = document.createElement('canvas');
  c.width = tam;
  c.height = tam;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  // Base neutra clara (~195) para preservar a cor própria de cada rocha/bioma
  ctx.fillStyle = '#c4c4c4';
  ctx.fillRect(0, 0, tam, tam);

  let s = 48271;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };

  // Manchas angulares maiores (pixels agrupados 2×2 / 3×3 / 4×2) imitando a granulometria do chão
  const tons = ['#9c9c9c', '#adadad', '#d6d6d6', '#e4e4e4', '#868686', '#b8b8b8'];
  for (let i = 0; i < 64; i++) {
    const px = Math.floor(rnd() * tam);
    const py = Math.floor(rnd() * tam);
    const w = rnd() > 0.45 ? 3 : 2;
    const h = rnd() > 0.5 ? 2 : 3;
    ctx.fillStyle = tons[Math.floor(rnd() * tons.length)];
    ctx.fillRect(px, py, w, h);
    // Wrap horizontal/vertical para repetição triplanar sem costura
    if (px + w > tam) ctx.fillRect(px - tam, py, w, h);
    if (py + h > tam) ctx.fillRect(px, py - tam, w, h);
    if (px + w > tam && py + h > tam) ctx.fillRect(px - tam, py - tam, w, h);
  }

  // Micro-pixels de relevo e porosidade (1×1 e 2×1)
  for (let i = 0; i < 90; i++) {
    const px = Math.floor(rnd() * tam);
    const py = Math.floor(rnd() * tam);
    ctx.fillStyle = rnd() > 0.48 ? '#ececec' : '#747474';
    ctx.fillRect(px, py, rnd() > 0.7 ? 2 : 1, 1);
  }

  // Linhas sutis de estratificação e micro-fissuras escuras (sem parecer rachadura de dano)
  ctx.fillStyle = '#5e5e5e';
  const tracos = [
    [2, 5, 5, 1], [6, 6, 4, 1], [15, 3, 4, 1], [19, 4, 3, 1],
    [4, 18, 6, 1], [9, 19, 3, 1], [21, 15, 5, 1], [25, 16, 4, 1],
    [10, 27, 5, 1], [14, 26, 4, 1], [27, 25, 3, 1],
  ];
  for (const [x, y, w, h] of tracos) {
    ctx.fillRect(x, y, w, h);
    if (x + w > tam) ctx.fillRect(x - tam, y, w, h);
  }
  ctx.fillStyle = '#efefef';
  for (const [x, y, w] of tracos) {
    ctx.fillRect(x, (y + 1) % tam, Math.max(2, w - 1), 1);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Material de rocha com projeção triplanar pixel-art (densidade compatível com blocos do chão). */
function criarMaterialRochaTexturizada(tex: THREE.CanvasTexture | null): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: tex ?? undefined,
    vertexColors: true,
    roughness: 0.82,
    metalness: 0.0,
    envMapIntensity: 0.18,
    flatShading: true,
  });
  if (!tex) return mat;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPosRocha;\nvarying vec3 vNormRocha;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPosRocha = position;\nvNormRocha = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPosRocha;\nvarying vec3 vNormRocha;')
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        #ifdef USE_MAP
          vec3 nRocha = abs(normalize(vNormRocha));
          nRocha = pow(nRocha, vec3(4.0));
          nRocha /= max(0.0001, nRocha.x + nRocha.y + nRocha.z);
          // Escala menor para pixels grandes e legíveis, equivalentes aos blocos do terreno
          float escRocha = 0.68;
          vec4 cx = texture2D(map, vPosRocha.zy * escRocha);
          vec4 cy = texture2D(map, vPosRocha.xz * escRocha);
          vec4 cz = texture2D(map, vPosRocha.xy * escRocha);
          vec4 sampledDiffuseColor = cx * nRocha.x + cy * nRocha.y + cz * nRocha.z;
          float lumRocha = dot(sampledDiffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          // Contraste acentuado em torno do tom neutro (~0.76) para destacar cada pixel da rocha
          float detalheRocha = clamp(1.0 + (lumRocha - 0.68) * 1.18, 0.64, 1.18);
          diffuseColor.rgb *= detalheRocha;
        #endif
        `,
      );
  };
  mat.customProgramCacheKey = () => 'prop-rocha-triplanar-v3-chunky';
  return mat;
}

const TIPOS_ROCHA_RACHAVEL: ReadonlySet<string> = new Set([
  'pedra_grande',
  'rocha_grande',
  'mesa_rocha',
  'veio_minerio',
  'veio_carvao',
  'veio_cobre',
  'veio_ferro',
  'veio_prata',
  'veio_ouro',
  'cristal_sombrio',
]);

interface ModeloProp {
  /** Geometria rígida (tronco, pedra, ruína, haste, espinhos) com cor fixa em vertex colors. */
  rigido?: THREE.BufferGeometry;
  /** Geometria metálica brilhante (pepitas e cristais de cobre, ferro, prata e ouro). */
  minerio?: THREE.BufferGeometry;
  /** Geometria prismática hexagonal do Cristal Sombrio (textura 32×32 com veios e brilho roxo). */
  cristalSombrio?: THREE.BufferGeometry;
  /** Geometria brilhante de amoras roxas do modelo arbusto__1__ecd860cc.html. */
  amora?: THREE.BufferGeometry;
  /** Geometria de 3 planos cruzados com a textura 16×16 exata do modelo arbusto__1__ecd860cc.html. */
  arbustoFolha?: THREE.BufferGeometry;
  /** Se true, a parte rígida recebe tint por instância (ex.: pedras de cor diferente por bioma). */
  tingirRigido?: boolean;
  /** Geometria de folhagem que balança com o vento e recebe tint por instância. */
  folhagem?: THREE.BufferGeometry;
  /** Geometria sprite cruzado pixel-art (juncos, ervas). */
  sprite?: THREE.BufferGeometry;
  /** Material sprite específico (ex.: junco, erva). */
  spriteMat?: THREE.MeshStandardMaterial;
  /** Se true, usa material cristalino emissivo/brilhante. */
  ehCristal?: boolean;
  /** Se true, usa material acetinado para destacar frutas silvestres no arbusto. */
  ehFruta?: boolean;
  /** Se true, some primeiro no LOD de zoom distante. */
  ehPequeno: boolean;
}

const TIPOS_ARVORE_EXATA = new Set<TipoProp>([
  'arvore_temperada',
  'arvore_carvalho',
  'pinheiro',
  'pinheiro_neve',
  'betula',
  'arvore_tropical',
  'palmeira',
  'bambu',
  'acacia',
  'baoba',
  'cipreste',
  'arvore_morta',
  'arvore_nobre',
  'arvore_outonal',
  'arvore_salgueiro',
  'arvore_sombria',
  'arvore_sombria_cipo',
  'arvore_seca',
]);

const _tmpCor = new THREE.Color();

/** Normaliza uma geometria (sem índice, sem UV, com vertex colors lineares) e aplica transformações. */
function prepararPeca(
  geoBase: THREE.BufferGeometry,
  corHex: string,
  pos: [number, number, number] = [0, 0, 0],
  rot: [number, number, number] = [0, 0, 0],
  esc: [number, number, number] = [1, 1, 1],
  aoBase = 1.0,
): THREE.BufferGeometry {
  const g = geoBase.index ? geoBase.toNonIndexed() : geoBase.clone();
  if (!g.hasAttribute('uv')) {
    const pAttr = g.getAttribute('position');
    const uvs = new Float32Array(pAttr.count * 2);
    for (let i = 0; i < pAttr.count; i++) {
      uvs[i * 2] = pAttr.getX(i) * 0.5 + 0.5;
      uvs[i * 2 + 1] = pAttr.getY(i) * 0.5 + 0.5;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  if (g.hasAttribute('tangent')) g.deleteAttribute('tangent');

  g.scale(esc[0], esc[1], esc[2]);
  if (rot[0] !== 0) g.rotateX(rot[0]);
  if (rot[2] !== 0) g.rotateZ(rot[2]);
  if (rot[1] !== 0) g.rotateY(rot[1]);
  g.translate(pos[0], pos[1], pos[2]);
  g.computeVertexNormals();

  g.computeBoundingBox();
  const minY = g.boundingBox ? g.boundingBox.min.y : 0;
  const maxY = g.boundingBox ? g.boundingBox.max.y : 1;
  const spanY = Math.max(0.001, maxY - minY);

  _tmpCor.set(corHex);
  const posAttr = g.getAttribute('position');
  const cores = new Float32Array(posAttr.count * 3);
  for (let i = 0; i < posAttr.count; i++) {
    const t = (posAttr.getY(i) - minY) / spanY;
    // Gradiente sutil de AO vertical (mais escuro embaixo, iluminado no topo)
    const f = aoBase + (1.0 - aoBase) * Math.min(1, t * 1.15);
    cores[i * 3] = _tmpCor.r * f;
    cores[i * 3 + 1] = _tmpCor.g * f;
    cores[i * 3 + 2] = _tmpCor.b * f;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cores, 3));
  return g;
}

function unir(pecas: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const res = mergeGeometries(pecas, false);
  for (const p of pecas) p.dispose();
  if (!res) {
    throw new Error('Falha ao mesclar sub-peças de prop procedural.');
  }
  res.computeBoundingSphere();
  return res;
}

function criarBibliotecaModelos(): Record<TipoProp, ModeloProp> {
  // Primitivas base compartilhadas (serão clonadas em prepararPeca e descartadas ao fim)
  const ico0 = new THREE.IcosahedronGeometry(1, 0);
  const ico1 = new THREE.IcosahedronGeometry(1, 1);
  const dode = new THREE.DodecahedronGeometry(1, 0);
  const cyl6 = new THREE.CylinderGeometry(0.65, 1, 1, 6, 1);
  const cyl5 = new THREE.CylinderGeometry(0.5, 1, 1, 5, 1);
  const cone6 = new THREE.ConeGeometry(1, 1, 6, 1);
  const cone7 = new THREE.ConeGeometry(1, 1, 7, 1);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cyl8Flat = new THREE.CylinderGeometry(1, 0.9, 1, 8, 1);

  // Cilindro hexagonal exato: raio 0.50 -> diâmetro exato de 1.0 tile
  const cylHex = new THREE.CylinderGeometry(0.50, 0.50, 1, 6, 1);

  // Todas as 12 espécies de árvore possuem tronco hexagonal de diâmetro exato 1.0 tile
  // e altura base exata de 8.0 blocos (escalonada apenas no eixo Y entre 6 e 10 blocos inteiros).
  const modelos: Record<TipoProp, ModeloProp> = {
    arvore_temperada: {
      ehPequeno: false,
      rigido: unir([
        prepararPeca(cylHex, '#6e4e35', [0, 2.55, 0], [0, 0, 0], [1.0, 5.1, 1.0], 0.68),
        prepararPeca(cyl5, '#5e412b', [0.46, 0.45, 0.16], [0, 0, -0.52], [0.22, 1.05, 0.22], 0.66),
        prepararPeca(cyl5, '#5e412b', [-0.42, 0.45, -0.22], [0.4, 0, 0.45], [0.20, 1.0, 0.20], 0.66),
        prepararPeca(cyl5, '#6b4c33', [0.44, 4.95, 0.12], [0, 0, -0.58], [0.20, 1.15, 0.20], 0.78),
        prepararPeca(cyl5, '#6b4c33', [-0.38, 4.85, -0.14], [0.25, 0, 0.55], [0.18, 1.05, 0.18], 0.78),
      ]),
      folhagem: unir([
        prepararPeca(ico0, '#ffffff', [0, 5.85, 0], [0.2, 0.4, 0], [1.85, 1.55, 1.85], 0.66),
        prepararPeca(ico0, '#f2f6ee', [1.15, 5.25, 0.62], [0, 1.1, 0.3], [1.22, 1.08, 1.22], 0.62),
        prepararPeca(ico0, '#e8efe4', [-1.05, 5.35, -0.52], [0.3, 2.0, 0], [1.28, 1.12, 1.28], 0.62),
        prepararPeca(ico0, '#f7faf2', [-0.12, 7.05, 0.20], [0.1, 0.8, 0.2], [1.12, 0.95, 1.12], 0.78),
      ]),
    },

    arvore_carvalho: {
      ehPequeno: false,
      rigido: unir([
        prepararPeca(cylHex, '#5c402c', [0, 2.5, 0], [0, 0, 0], [1.0, 5.0, 1.0], 0.66),
        prepararPeca(cyl5, '#4d3523', [0.50, 0.50, 0.18], [0, 0, -0.58], [0.26, 1.15, 0.26], 0.62),
        prepararPeca(cyl5, '#4d3523', [-0.46, 0.50, 0.26], [-0.4, 0, 0.52], [0.24, 1.1, 0.24], 0.62),
        prepararPeca(cyl5, '#593e2a', [-0.52, 4.95, -0.22], [0.2, 0, 0.58], [0.26, 1.3, 0.26], 0.74),
        prepararPeca(cyl5, '#593e2a', [0.54, 4.90, 0.24], [-0.2, 0, -0.55], [0.24, 1.25, 0.24], 0.74),
      ]),
      folhagem: unir([
        prepararPeca(ico1, '#ffffff', [0, 5.95, 0], [0, 0, 0], [2.15, 1.55, 2.15], 0.64),
        prepararPeca(ico0, '#f0f5ea', [1.45, 5.30, 0.70], [0.2, 0.5, 0], [1.35, 1.1, 1.35], 0.60),
        prepararPeca(ico0, '#e6ede0', [-1.42, 5.40, -0.58], [0, 1.3, 0.2], [1.38, 1.15, 1.38], 0.60),
        prepararPeca(ico0, '#edf3e6', [0.25, 5.35, -1.35], [0.3, 2.2, 0], [1.22, 1.05, 1.22], 0.62),
        prepararPeca(ico0, '#f8fbf4', [-0.15, 7.05, 0.35], [0, 0.9, 0], [1.28, 0.95, 1.28], 0.80),
      ]),
    },

    pinheiro: {
      ehPequeno: false,
      rigido: unir([
        prepararPeca(cylHex, '#573c29', [0, 1.9, 0], [0, 0, 0], [1.0, 3.8, 1.0], 0.66),
        prepararPeca(cyl5, '#4a3221', [0.42, 0.36, 0], [0, 0, -0.5], [0.18, 0.82, 0.18], 0.66),
      ]),
      folhagem: unir([
        prepararPeca(cone6, '#dfe8e2', [0, 3.55, 0], [0, 0.1, 0], [2.05, 2.45, 2.05], 0.60),
        prepararPeca(cone6, '#eaf1ec', [0, 4.95, 0], [0, 0.6, 0], [1.65, 2.25, 1.65], 0.66),
        prepararPeca(cone6, '#f4f8f5', [0, 6.25, 0], [0, 1.1, 0], [1.20, 2.00, 1.20], 0.72),
        prepararPeca(cone6, '#ffffff', [0, 7.25, 0], [0, 1.6, 0], [0.78, 1.50, 0.78], 0.82),
      ]),
    },

    pinheiro_neve: {
      ehPequeno: false,
      rigido: unir([
        prepararPeca(cylHex, '#4f3726', [0, 1.9, 0], [0, 0, 0], [1.0, 3.8, 1.0], 0.66),
        prepararPeca(cone6, '#e6eff5', [0, 4.15, 0], [0, 0.1, 0], [1.72, 1.12, 1.72], 0.85),
        prepararPeca(cone6, '#edf4f8', [0, 5.55, 0], [0, 0.6, 0], [1.38, 1.08, 1.38], 0.88),
        prepararPeca(cone6, '#f6fafc', [0, 6.80, 0], [0, 1.1, 0], [0.98, 0.98, 0.98], 0.92),
        prepararPeca(cone6, '#ffffff', [0, 7.55, 0], [0, 1.6, 0], [0.62, 0.90, 0.62], 0.96),
      ]),
      folhagem: unir([
        prepararPeca(cone6, '#d8e3dc', [0, 3.55, 0], [0, 0.1, 0], [2.10, 2.45, 2.10], 0.58),
        prepararPeca(cone6, '#e6efe9', [0, 4.95, 0], [0, 0.6, 0], [1.70, 2.25, 1.70], 0.64),
        prepararPeca(cone6, '#f0f6f2', [0, 6.25, 0], [0, 1.1, 0], [1.24, 1.95, 1.24], 0.72),
      ]),
    },

    betula: {
      ehPequeno: false,
      rigido: unir([
        prepararPeca(cylHex, '#e4e0d8', [0, 2.65, 0], [0, 0, 0], [1.0, 5.3, 1.0], 0.82),
        prepararPeca(cylHex, '#3b3732', [0, 1.35, 0], [0, 0, 0], [1.02, 0.34, 1.02], 0.9),
        prepararPeca(cylHex, '#3b3732', [0, 3.05, 0], [0, 0, 0], [1.02, 0.30, 1.02], 0.9),
        prepararPeca(cyl5, '#dcd8cf', [0.46, 4.75, 0], [0, 0, -0.45], [0.16, 1.25, 0.16], 0.85),
      ]),
      folhagem: unir([
        prepararPeca(ico0, '#ffffff', [0, 6.15, 0], [0.1, 0.4, 0], [1.55, 1.65, 1.55], 0.72),
        prepararPeca(ico0, '#f4f7ec', [0.95, 5.35, 0.42], [0, 1.0, 0.2], [1.05, 1.15, 1.05], 0.70),
        prepararPeca(ico0, '#eef2e4', [-0.88, 5.55, -0.48], [0.2, 2.0, 0], [1.05, 1.15, 1.05], 0.70),
        prepararPeca(ico0, '#f8faf2', [0.05, 7.15, 0.05], [0.1, 1.2, 0], [0.92, 0.85, 0.92], 0.80),
      ]),
    },

    arvore_tropical: {
      ehPequeno: false,
      rigido: unir([
        prepararPeca(cylHex, '#5c412d', [0, 3.1, 0], [0, 0, 0], [1.0, 6.2, 1.0], 0.64),
        prepararPeca(cyl5, '#4b3423', [0.54, 0.62, 0.16], [0, 0, -0.62], [0.28, 1.38, 0.28], 0.60),
        prepararPeca(cyl5, '#4b3423', [-0.48, 0.62, -0.28], [0.48, 0, 0.55], [0.26, 1.32, 0.26], 0.60),
        prepararPeca(cyl5, '#694b34', [0.48, 5.95, 0.22], [-0.15, 0, -0.48], [0.22, 1.2, 0.22], 0.76),
      ]),
      folhagem: unir([
        prepararPeca(ico1, '#ffffff', [0.08, 6.65, 0.04], [0, 0, 0], [2.45, 1.10, 2.45], 0.64),
        prepararPeca(ico0, '#e8f3e8', [1.65, 6.15, 0.78], [0.1, 0.6, 0], [1.48, 0.80, 1.48], 0.60),
        prepararPeca(ico0, '#e2efe2', [-1.52, 6.25, -0.68], [0, 1.4, 0.1], [1.55, 0.82, 1.55], 0.60),
        prepararPeca(ico0, '#f4faf4', [0.0, 7.28, 0.0], [0.1, 2.2, 0], [1.42, 0.72, 1.42], 0.80),
      ]),
    },

    palmeira: {
      ehPequeno: false,
      rigido: unir([
        prepararPeca(cylHex, '#876847', [0, 1.65, 0], [0, 0, 0], [1.0, 3.3, 1.0], 0.70),
        prepararPeca(cylHex, '#947451', [0.0, 3.85, 0.0], [0, 0, 0], [1.0, 1.6, 1.0], 0.76),
        prepararPeca(cylHex, '#8f6f4c', [0.0, 5.55, 0.0], [0, 0, 0], [1.0, 2.0, 1.0], 0.80),
      ]),
      folhagem: unir([
        ...Array.from({ length: 6 }, (_, k) => {
          const ang = (k / 6) * Math.PI * 2;
          const dx = Math.cos(ang) * 1.38;
          const dz = Math.sin(ang) * 1.38;
          return prepararPeca(
            cone6,
            k % 2 === 0 ? '#ffffff' : '#eef5e6',
            [dx, 6.75, dz],
            [0, Math.PI - ang, 1.48],
            [0.64, 2.75, 0.28],
            0.74,
          );
        }),
        prepararPeca(ico0, '#f4f8ea', [0, 7.25, 0], [0, 0, 0], [0.85, 0.75, 0.85], 0.82),
      ]),
    },

    bambu: (() => {
      const pecasRigidas: THREE.BufferGeometry[] = [];
      const pecasFolhas: THREE.BufferGeometry[] = [];
      const tonsColmo = ['#6d9b44', '#5c8938', '#79a84f', '#64923e'];
      const tonsNo = ['#3f6327', '#486d2e'];
      const tonsFolha = ['#ffffff', '#eef6e4', '#e3efd5', '#f5faec'];

      // 5 varas arqueadas por tile (reduz ~65% dos triângulos mantendo o visual de moita)
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2 + (i % 2 === 0 ? 0.16 : -0.12);
        const raioBase = i === 0 ? 0.06 : 0.19 + (i % 2) * 0.11;
        const bx = Math.cos(ang) * raioBase;
        const bz = Math.sin(ang) * raioBase;

        const alturaTotal = 5.2 + ((i * 7) % 5) * 0.58;
        const espessuraBase = 0.092 + (i % 3) * 0.015;
        const inclinacaoMax = i === 0 ? 0.42 : 0.62 + (i % 3) * 0.14; // ~24° a ~58° na ponta
        const segmentos = 3;
        const compSeg = alturaTotal / segmentos;

        let cx = bx;
        let cy = 0;
        let cz = bz;
        const dirX = Math.cos(ang);
        const dirZ = Math.sin(ang);

        for (let s = 0; s < segmentos; s++) {
          const frac = (s + 0.5) / segmentos;
          // Curva suave: quase vertical na base e arqueando para fora no topo
          const tilt = Math.pow(frac, 1.85) * inclinacaoMax;
          const sinT = Math.sin(tilt);
          const cosT = Math.cos(tilt);
          const dx = dirX * sinT * compSeg;
          const dy = cosT * compSeg;
          const dz = dirZ * sinT * compSeg;

          const midX = cx + dx * 0.5;
          const midY = cy + dy * 0.5;
          const midZ = cz + dz * 0.5;
          const grossura = espessuraBase * (1 - s * 0.14);

          // Alinha o cilindro vertical (eixo Y) com a direção inclinada usando rotateZ + rotateY
          pecasRigidas.push(
            prepararPeca(
              cylHex,
              tonsColmo[(i + s) % tonsColmo.length],
              [midX, midY, midZ],
              [0, -ang, -tilt],
              [grossura, compSeg * 1.06, grossura],
              0.68 + s * 0.07,
            ),
          );

          cx += dx;
          cy += dy;
          cz += dz;

          // Nó (anel) discreto entre segmentos
          if (s < segmentos - 1) {
            pecasRigidas.push(
              prepararPeca(
                cylHex,
                tonsNo[(i + s) % tonsNo.length],
                [cx, cy, cz],
                [0, -ang, -tilt],
                [grossura * 1.28, 0.075, grossura * 1.28],
                0.76,
              ),
            );
          }

          // Pequeno ramo lateral com folhas no penúltimo segmento
          if (s === segmentos - 2) {
            const angSub = ang + (i % 2 === 0 ? 0.85 : -0.85);
            const sx = cx + Math.cos(angSub) * 0.34;
            const sy = cy + 0.08;
            const sz = cz + Math.sin(angSub) * 0.34;
            pecasFolhas.push(
              prepararPeca(
                cone6,
                tonsFolha[(i + 1) % tonsFolha.length],
                [sx, sy, sz],
                [0, Math.PI - angSub, 1.32],
                [0.22, 0.72, 0.09],
                0.78,
              ),
            );
          }
        }

        // Tufo de folhas alongadas na ponta arqueada de cada vara
        for (let f = 0; f < 2; f++) {
          const angFolha = ang + (f === 0 ? -0.55 : 0.55);
          const droop = 1.24 + f * 0.16;
          const dist = 0.44 + f * 0.12;
          pecasFolhas.push(
            prepararPeca(
              cone6,
              tonsFolha[(i + f) % tonsFolha.length],
              [cx + Math.cos(angFolha) * dist, cy + (f === 1 ? -0.04 : 0.06), cz + Math.sin(angFolha) * dist],
              [0, Math.PI - angFolha, droop],
              [0.28, 1.02 + f * 0.18, 0.095],
              0.82,
            ),
          );
        }
      }

      return {
        ehPequeno: false,
        rigido: unir(pecasRigidas),
        folhagem: unir(pecasFolhas),
      };
    })(),

    acacia: {
      ehPequeno: false,
      rigido: unir([
        prepararPeca(cylHex, '#6e523a', [0, 2.75, 0], [0, 0, 0], [1.0, 5.5, 1.0], 0.70),
        prepararPeca(cyl5, '#6b4f38', [0.72, 5.65, 0.12], [0, 0, -0.68], [0.24, 1.85, 0.24], 0.78),
        prepararPeca(cyl5, '#6b4f38', [-0.62, 5.45, -0.18], [0.2, 0, 0.62], [0.22, 1.65, 0.22], 0.78),
      ]),
      folhagem: unir([
        prepararPeca(cyl8Flat, '#ffffff', [0.75, 6.85, 0.12], [0, 0.3, 0], [2.45, 0.62, 2.15], 0.70),
        prepararPeca(cyl8Flat, '#f0f2e0', [-0.85, 6.35, -0.28], [0, 1.2, 0], [1.75, 0.56, 1.55], 0.68),
        prepararPeca(cyl8Flat, '#f8faec', [0.35, 7.62, 0.08], [0, 0.7, 0], [1.52, 0.38, 1.32], 0.84),
      ]),
    },

    baoba: {
      ehPequeno: false,
      rigido: unir([
        prepararPeca(cylHex, '#7a5d47', [0, 3.0, 0], [0, 0, 0], [1.0, 6.0, 1.0], 0.68),
        prepararPeca(cyl5, '#725641', [0.85, 6.05, 0.18], [0, 0, -0.75], [0.26, 1.65, 0.26], 0.78),
        prepararPeca(cyl5, '#725641', [-0.82, 6.08, -0.24], [0.2, 0, 0.72], [0.24, 1.55, 0.24], 0.78),
        prepararPeca(cyl5, '#725641', [0.06, 6.02, 0.80], [0.7, 0, 0], [0.24, 1.48, 0.24], 0.78),
        prepararPeca(cyl5, '#725641', [-0.10, 6.02, -0.80], [-0.7, 0, 0], [0.22, 1.42, 0.22], 0.78),
      ]),
      folhagem: unir([
        prepararPeca(ico0, '#ffffff', [1.32, 6.95, 0.32], [0, 0, 0], [1.15, 0.72, 1.08], 0.72),
        prepararPeca(ico0, '#f0f3e2', [-1.28, 7.00, -0.36], [0, 1, 0], [1.08, 0.72, 1.02], 0.72),
        prepararPeca(ico0, '#e8ece0', [0.10, 6.92, 1.24], [0, 2, 0], [0.98, 0.68, 0.96], 0.72),
        prepararPeca(ico0, '#f6f8ec', [0.0, 7.28, -0.14], [0, 0.5, 0], [1.32, 0.72, 1.26], 0.80),
      ]),
    },

    cipreste: {
      ehPequeno: false,
      rigido: unir([
        prepararPeca(cylHex, '#4f4434', [0, 2.35, 0], [0, 0, 0], [1.0, 4.7, 1.0], 0.62),
        prepararPeca(cyl5, '#463c2d', [0.54, 0.45, 0.24], [0, 0, -0.68], [0.24, 1.15, 0.24], 0.60),
        prepararPeca(cyl5, '#463c2d', [-0.50, 0.45, -0.26], [0.4, 0, 0.65], [0.22, 1.08, 0.22], 0.60),
      ]),
      folhagem: unir([
        prepararPeca(cone7, '#e2ebe0', [0, 4.55, 0], [0, 0.2, 0], [1.85, 2.15, 1.85], 0.58),
        prepararPeca(cone7, '#eef5ec', [0, 5.85, 0], [0, 0.9, 0], [1.45, 1.95, 1.45], 0.65),
        prepararPeca(cone7, '#f8fcf6', [0, 7.12, 0], [0, 1.5, 0], [1.02, 1.76, 1.02], 0.74),
      ]),
    },

    arvore_morta: {
      ehPequeno: false,
      tingirRigido: true,
      rigido: unir([
        prepararPeca(cylHex, '#ffffff', [0, 3.25, 0], [0, 0, 0], [1.0, 6.5, 1.0], 0.66),
        prepararPeca(cyl5, '#e8e4de', [-0.62, 6.25, 0.16], [0, 0, 0.62], [0.20, 2.10, 0.20], 0.75),
        prepararPeca(cyl5, '#e0dcd5', [0.58, 5.45, -0.20], [0.2, 0, -0.68], [0.18, 1.85, 0.18], 0.75),
        prepararPeca(cyl5, '#d8d4cd', [0.12, 6.85, 0.36], [0.52, 0, 0], [0.15, 1.95, 0.15], 0.78),
      ]),
    },

    arvore_sombria: {
      ehPequeno: false,
      rigido: unir([
        prepararPeca(cylHex, '#2c221f', [0, 3.75, 0], [0, 0, 0], [1.0, 7.5, 1.0], 0.60),
        prepararPeca(cyl5, '#241c19', [0.54, 0.55, 0.24], [0, 0, -0.62], [0.26, 1.25, 0.26], 0.56),
        prepararPeca(cyl5, '#241c19', [-0.52, 0.55, -0.26], [0.35, 0, 0.58], [0.24, 1.20, 0.24], 0.56),
        prepararPeca(cyl5, '#241c19', [0.06, 0.50, -0.52], [-0.55, 0, 0.10], [0.22, 1.15, 0.22], 0.56),
        prepararPeca(cyl5, '#2b211d', [0.95, 7.25, 0.42], [0.2, 0, -0.78], [0.24, 2.05, 0.24], 0.70),
        prepararPeca(cyl5, '#2b211d', [-0.92, 7.15, -0.36], [-0.2, 0, 0.74], [0.24, 1.95, 0.24], 0.70),
        prepararPeca(cyl5, '#2b211d', [0.10, 7.10, 0.96], [0.76, 0, 0.1], [0.22, 1.85, 0.22], 0.70),
      ]),
      folhagem: unir([
        // Copa alta, larga e densamente fechada para sombrear a Floresta Sombria
        prepararPeca(ico1, '#ffffff', [0, 8.25, 0], [0, 0.3, 0], [2.85, 1.72, 2.85], 0.54),
        prepararPeca(ico0, '#ebf2ec', [1.85, 7.65, 0.85], [0.2, 0.8, 0], [1.82, 1.25, 1.82], 0.52),
        prepararPeca(ico0, '#e4ede6', [-1.82, 7.72, -0.78], [0, 1.5, 0.2], [1.88, 1.28, 1.88], 0.52),
        prepararPeca(ico0, '#e9f0ea', [0.45, 7.68, -1.85], [0.25, 2.2, 0], [1.75, 1.22, 1.75], 0.54),
        prepararPeca(ico0, '#ecf3ed', [-0.52, 7.62, 1.82], [-0.2, 0.4, 0], [1.72, 1.20, 1.72], 0.54),
        prepararPeca(ico0, '#f5faf5', [0.05, 9.62, -0.10], [0, 1.1, 0], [1.78, 1.18, 1.78], 0.72),
      ]),
    },

    arvore_sombria_cipo: {
      ehPequeno: false,
      rigido: unir([
        prepararPeca(cylHex, '#291f1d', [0, 3.85, 0], [0, 0, 0], [1.0, 7.7, 1.0], 0.60),
        prepararPeca(cyl5, '#221a18', [0.56, 0.55, 0.22], [0, 0, -0.60], [0.26, 1.28, 0.26], 0.56),
        prepararPeca(cyl5, '#221a18', [-0.52, 0.55, -0.24], [0.35, 0, 0.58], [0.24, 1.20, 0.24], 0.56),
        prepararPeca(cyl5, '#291f1d', [0.98, 7.35, 0.36], [0.22, 0, -0.78], [0.24, 2.15, 0.24], 0.70),
        prepararPeca(cyl5, '#291f1d', [-0.96, 7.25, -0.34], [-0.22, 0, 0.76], [0.24, 2.05, 0.24], 0.70),
      ]),
      folhagem: unir([
        prepararPeca(ico1, '#ffffff', [0, 8.40, 0], [0, 0.2, 0], [2.95, 1.75, 2.95], 0.54),
        prepararPeca(ico0, '#e8f0e9', [1.92, 7.75, 0.78], [0.15, 0.9, 0], [1.85, 1.28, 1.85], 0.52),
        prepararPeca(ico0, '#e2ece4', [-1.88, 7.82, -0.72], [0, 1.6, 0.15], [1.90, 1.30, 1.90], 0.52),
        prepararPeca(ico0, '#e6efe8', [0.38, 7.76, -1.90], [0.2, 2.4, 0], [1.78, 1.24, 1.78], 0.54),
        prepararPeca(ico0, '#ebf2ec', [-0.46, 7.72, 1.88], [-0.2, 0.5, 0], [1.76, 1.22, 1.76], 0.54),
        prepararPeca(ico0, '#f4f9f4', [0, 9.75, 0], [0, 1.3, 0], [1.82, 1.20, 1.82], 0.72),
        // Cipós caindo das bordas da copa fechada
        prepararPeca(cyl5, '#a8c29a', [2.15, 5.20, 0.85], [0.03, 0, -0.02], [0.075, 3.60, 0.075], 0.56),
        prepararPeca(cyl5, '#9ab58d', [2.42, 4.75, -0.52], [-0.02, 0.5, 0.03], [0.068, 4.10, 0.068], 0.52),
        prepararPeca(cyl5, '#b2caa3', [-2.22, 5.35, -0.68], [0.02, 1.0, 0.02], [0.075, 3.45, 0.075], 0.58),
        prepararPeca(cyl5, '#98b28a', [-1.85, 4.55, 1.45], [-0.03, 1.4, -0.02], [0.070, 4.35, 0.070], 0.50),
        prepararPeca(cyl5, '#a2bd94', [0.65, 5.10, -2.28], [0.02, 0.8, 0.02], [0.072, 3.70, 0.072], 0.54),
        prepararPeca(cyl5, '#aac39c', [-0.72, 4.95, 2.24], [-0.02, 1.8, 0.02], [0.070, 3.85, 0.070], 0.55),
      ]),
    },

    arvore_seca: (() => {
      const pecas: THREE.BufferGeometry[] = [];
      const eixoY = new THREE.Vector3(0, 1, 0);
      const qTmp = new THREE.Quaternion();
      const dirTmp = new THREE.Vector3();

      const addRamo = (
        p0: [number, number, number],
        p1: [number, number, number],
        rBase: number,
        corHex: string,
        aoBase: number,
      ) => {
        dirTmp.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
        const comp = dirTmp.length();
        if (comp < 0.02) return;
        dirTmp.divideScalar(comp);
        qTmp.setFromUnitVectors(eixoY, dirTmp);
        const mx = (p0[0] + p1[0]) * 0.5;
        const my = (p0[1] + p1[1]) * 0.5;
        const mz = (p0[2] + p1[2]) * 0.5;
        // cyl5 tem raio inferior 1.0 e superior 0.5; usar rot via matriz evita ordem YXZ diferente de prepararPeca
        const g = cyl5.clone().toNonIndexed();
        if (!g.hasAttribute('uv')) {
          const pAttr = g.getAttribute('position');
          const uvs = new Float32Array(pAttr.count * 2);
          for (let i = 0; i < pAttr.count; i++) {
            uvs[i * 2] = pAttr.getX(i) * 0.5 + 0.5;
            uvs[i * 2 + 1] = pAttr.getY(i) * 0.5 + 0.5;
          }
          g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
        }
        g.scale(rBase, comp * 1.06, rBase);
        g.applyQuaternion(qTmp);
        g.translate(mx, my, mz);
        g.computeVertexNormals();
        g.computeBoundingBox();
        const minY = g.boundingBox ? g.boundingBox.min.y : 0;
        const maxY = g.boundingBox ? g.boundingBox.max.y : 1;
        const spanY = Math.max(0.001, maxY - minY);
        _tmpCor.set(corHex);
        const posAttr = g.getAttribute('position');
        const cores = new Float32Array(posAttr.count * 3);
        for (let i = 0; i < posAttr.count; i++) {
          const t = (posAttr.getY(i) - minY) / spanY;
          const f = aoBase + (1.0 - aoBase) * Math.min(1, t * 1.15);
          cores[i * 3] = _tmpCor.r * f;
          cores[i * 3 + 1] = _tmpCor.g * f;
          cores[i * 3 + 2] = _tmpCor.b * f;
        }
        g.setAttribute('color', new THREE.BufferAttribute(cores, 3));
        pecas.push(g);
      };

      // Tronco principal simples: um único cilindro hexagonal limpo (diâmetro 1.0 tile), sem raízes extras
      pecas.push(prepararPeca(cylHex, '#f2efec', [0, 2.3, 0], [0, 0, 0], [1.0, 4.6, 1.0], 0.56));

      // Líder central alto, esguio e com pontas finas
      addRamo([0, 4.45, 0], [0.12, 5.85, -0.08], 0.24, '#f5f2ef', 0.68);
      addRamo([0.12, 5.80, -0.08], [-0.14, 7.25, 0.10], 0.14, '#f7f4f1', 0.74);
      addRamo([-0.14, 7.20, 0.10], [-0.38, 8.65, 0.30], 0.075, '#faf7f4', 0.80);
      addRamo([-0.38, 8.60, 0.30], [-0.65, 9.45, 0.52], 0.036, '#ffffff', 0.86);
      addRamo([-0.14, 7.20, 0.10], [0.42, 8.55, -0.32], 0.068, '#faf7f4', 0.80);
      addRamo([0.42, 8.50, -0.32], [0.78, 9.30, -0.62], 0.034, '#ffffff', 0.86);
      addRamo([0.12, 5.80, -0.08], [1.05, 7.35, -0.58], 0.095, '#f7f4f1', 0.76);
      addRamo([1.05, 7.30, -0.58], [1.78, 8.45, -0.95], 0.048, '#ffffff', 0.82);
      addRamo([1.05, 7.30, -0.58], [0.82, 8.58, -0.02], 0.042, '#ffffff', 0.84);
      addRamo([-0.04, 6.20, 0.02], [-1.08, 7.62, 0.38], 0.075, '#faf7f4', 0.78);
      addRamo([-1.08, 7.58, 0.38], [-1.72, 8.55, 0.64], 0.036, '#ffffff', 0.84);

      // Ramo direito-frontal longo e ramificado
      addRamo([0.12, 4.15, 0.06], [1.18, 5.35, 0.42], 0.21, '#f2efec', 0.70);
      addRamo([1.18, 5.30, 0.42], [2.25, 6.62, 0.78], 0.125, '#f7f4f1', 0.76);
      addRamo([2.25, 6.58, 0.78], [3.08, 7.72, 1.08], 0.065, '#faf7f4', 0.82);
      addRamo([3.08, 7.68, 1.08], [3.58, 8.38, 1.32], 0.032, '#ffffff', 0.86);
      addRamo([2.25, 6.58, 0.78], [1.92, 7.88, 0.14], 0.062, '#faf7f4', 0.82);
      addRamo([1.92, 7.84, 0.14], [1.68, 8.65, -0.22], 0.032, '#ffffff', 0.86);
      addRamo([1.18, 5.30, 0.42], [1.95, 5.88, -0.45], 0.095, '#f7f4f1', 0.76);
      addRamo([1.95, 5.84, -0.45], [2.88, 6.48, -0.82], 0.050, '#faf7f4', 0.82);
      addRamo([1.95, 5.84, -0.45], [2.32, 6.82, -0.02], 0.042, '#ffffff', 0.84);
      addRamo([2.88, 6.45, -0.82], [3.42, 7.02, -1.05], 0.028, '#ffffff', 0.86);

      // Ramo esquerdo-traseiro longo e ramificado
      addRamo([-0.12, 4.05, -0.06], [-1.20, 5.28, -0.44], 0.205, '#f2efec', 0.70);
      addRamo([-1.20, 5.24, -0.44], [-2.28, 6.55, -0.76], 0.120, '#f7f4f1', 0.76);
      addRamo([-2.28, 6.50, -0.76], [-3.12, 7.60, -1.05], 0.062, '#faf7f4', 0.82);
      addRamo([-3.12, 7.56, -1.05], [-3.62, 8.28, -1.28], 0.030, '#ffffff', 0.86);
      addRamo([-2.28, 6.50, -0.76], [-1.85, 7.82, -0.10], 0.058, '#faf7f4', 0.82);
      addRamo([-1.85, 7.78, -0.10], [-1.58, 8.58, 0.28], 0.030, '#ffffff', 0.86);
      addRamo([-1.20, 5.24, -0.44], [-1.92, 5.78, 0.48], 0.092, '#f7f4f1', 0.76);
      addRamo([-1.92, 5.74, 0.48], [-2.85, 6.38, 0.90], 0.048, '#faf7f4', 0.82);
      addRamo([-1.92, 5.74, 0.48], [-2.28, 6.76, 0.08], 0.040, '#ffffff', 0.84);
      addRamo([-2.85, 6.34, 0.90], [-3.38, 6.95, 1.18], 0.026, '#ffffff', 0.86);

      // Ramo frontal-esquerdo longo em arco
      addRamo([-0.04, 4.25, 0.10], [-0.86, 5.42, 1.15], 0.165, '#f5f2ef', 0.72);
      addRamo([-0.86, 5.38, 1.15], [-1.62, 6.68, 2.02], 0.096, '#f7f4f1', 0.78);
      addRamo([-1.62, 6.64, 2.02], [-2.28, 7.78, 2.68], 0.050, '#faf7f4', 0.82);
      addRamo([-2.28, 7.74, 2.68], [-2.75, 8.42, 3.08], 0.026, '#ffffff', 0.86);
      addRamo([-0.86, 5.38, 1.15], [-0.22, 6.68, 1.88], 0.068, '#faf7f4', 0.80);
      addRamo([-0.22, 6.64, 1.88], [0.25, 7.62, 2.38], 0.034, '#ffffff', 0.86);
      addRamo([-1.62, 6.64, 2.02], [-1.08, 7.75, 2.32], 0.038, '#ffffff', 0.84);

      // Ramo traseiro-direito longo em arco
      addRamo([0.06, 4.30, -0.10], [0.88, 5.48, -1.16], 0.160, '#f5f2ef', 0.72);
      addRamo([0.88, 5.44, -1.16], [1.68, 6.72, -2.04], 0.094, '#f7f4f1', 0.78);
      addRamo([1.68, 6.68, -2.04], [2.35, 7.80, -2.72], 0.048, '#faf7f4', 0.82);
      addRamo([2.35, 7.76, -2.72], [2.82, 8.45, -3.12], 0.026, '#ffffff', 0.86);
      addRamo([0.88, 5.44, -1.16], [0.24, 6.70, -1.86], 0.065, '#faf7f4', 0.80);
      addRamo([0.24, 6.66, -1.86], [-0.22, 7.68, -2.35], 0.032, '#ffffff', 0.86);
      addRamo([1.68, 6.68, -2.04], [1.12, 7.78, -2.32], 0.036, '#ffffff', 0.84);

      // Galhos baixos laterais longos e finos
      addRamo([0.12, 3.45, 0.02], [1.38, 4.22, -0.22], 0.115, '#ede9e4', 0.68);
      addRamo([1.38, 4.18, -0.22], [2.55, 4.86, -0.38], 0.062, '#f7f4f1', 0.76);
      addRamo([2.55, 4.82, -0.38], [3.28, 5.45, -0.48], 0.030, '#ffffff', 0.84);
      addRamo([1.38, 4.18, -0.22], [1.92, 5.18, 0.42], 0.052, '#faf7f4', 0.80);
      addRamo([1.92, 5.14, 0.42], [2.35, 5.88, 0.78], 0.028, '#ffffff', 0.86);

      addRamo([-0.12, 3.55, -0.02], [-1.36, 4.32, 0.24], 0.112, '#ede9e4', 0.68);
      addRamo([-1.36, 4.28, 0.24], [-2.52, 4.96, 0.42], 0.060, '#f7f4f1', 0.76);
      addRamo([-2.52, 4.92, 0.42], [-3.24, 5.54, 0.52], 0.028, '#ffffff', 0.84);
      addRamo([-1.36, 4.28, 0.24], [-1.88, 5.26, -0.42], 0.050, '#faf7f4', 0.80);
      addRamo([-1.88, 5.22, -0.42], [-2.32, 5.96, -0.78], 0.026, '#ffffff', 0.86);

      // Dois galhos diagonais finos extras (frontal-direito e traseiro-esquerdo) para silhueta cheia em 360°
      addRamo([0.10, 4.45, 0.10], [0.95, 5.85, 1.05], 0.088, '#f5f2ef', 0.74);
      addRamo([0.95, 5.80, 1.05], [1.75, 7.12, 1.82], 0.044, '#faf7f4', 0.82);
      addRamo([1.75, 7.08, 1.82], [2.28, 7.95, 2.28], 0.024, '#ffffff', 0.86);

      addRamo([-0.10, 4.40, -0.10], [-0.95, 5.82, -1.08], 0.088, '#f5f2ef', 0.74);
      addRamo([-0.95, 5.78, -1.08], [-1.78, 7.10, -1.85], 0.044, '#faf7f4', 0.82);
      addRamo([-1.78, 7.06, -1.85], [-2.32, 7.92, -2.30], 0.024, '#ffffff', 0.86);

      return {
        ehPequeno: false,
        tingirRigido: true,
        rigido: unir(pecas),
      };
    })(),

    ...(() => {
      // Porte fiel de /public/assets/aistudio/arbusto__1__ecd860cc.html com melhorias de visibilidade e performance:
      // 3 planos 1×1 cruzados em 0°, 60° e 120° + plano de copa horizontal em y=0.50 (visível também de cima),
      // normais apontando para cima (como spritesVegetacao) para iluminação verde uniforme em 360°,
      // 9 espinhos cônicos hexagonais (#b09468) na borda apontando rigorosamente para fora,
      // e 6 amoras hexagonais únicas (#4a1650) menores apoiadas diretamente nas folhas.
      const normalParaCima = (g: THREE.BufferGeometry) => {
        const count = g.getAttribute('position').count;
        const norm = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
          norm[i * 3] = 0;
          norm[i * 3 + 1] = 1;
          norm[i * 3 + 2] = 0;
        }
        g.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
      };

      const criarFolhas3Planos = (): THREE.BufferGeometry => {
        const plane = new THREE.PlaneGeometry(1, 1);
        const pecas: THREE.BufferGeometry[] = [];
        for (let k = 0; k < 3; k++) {
          const ang = (k * Math.PI) / 3;
          const g = plane.index ? plane.toNonIndexed() : plane.clone();
          if (g.hasAttribute('tangent')) g.deleteAttribute('tangent');
          g.translate(0, 0.5, 0);
          g.rotateY(-ang);
          normalParaCima(g);
          pecas.push(g);
        }
        // Plano de copa horizontal suave para manter o arbusto verde cheio mesmo visto de cima
        const copa = plane.index ? plane.toNonIndexed() : plane.clone();
        if (copa.hasAttribute('tangent')) copa.deleteAttribute('tangent');
        copa.scale(0.92, 0.92, 1);
        copa.rotateX(-Math.PI / 2);
        copa.translate(0, 0.50, 0);
        normalParaCima(copa);
        pecas.push(copa);

        plane.dispose();
        return unir(pecas);
      };

      const _eixoY = new THREE.Vector3(0, 1, 0);
      const _centroArbusto = new THREE.Vector3(0, 0.46, 0);
      const _posTmp = new THREE.Vector3();
      const _dirTmp = new THREE.Vector3();
      const _quatTmp = new THREE.Quaternion();

      const pintarCor = (g: THREE.BufferGeometry, corHex: string) => {
        _tmpCor.set(corHex);
        const pAttr = g.getAttribute('position');
        const cores = new Float32Array(pAttr.count * 3);
        for (let i = 0; i < pAttr.count; i++) {
          cores[i * 3] = _tmpCor.r;
          cores[i * 3 + 1] = _tmpCor.g;
          cores[i * 3 + 2] = _tmpCor.b;
        }
        g.setAttribute('color', new THREE.BufferAttribute(cores, 3));
      };

      const adicionarEspinhoExterno = (
        destino: THREE.BufferGeometry[],
        geoBase: THREE.BufferGeometry,
        lx: number,
        ly: number,
        planoRotY: number,
      ) => {
        const g = geoBase.index ? geoBase.toNonIndexed() : geoBase.clone();
        if (!g.hasAttribute('uv')) {
          const pAttr = g.getAttribute('position');
          g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pAttr.count * 2), 2));
        }
        if (g.hasAttribute('tangent')) g.deleteAttribute('tangent');

        // Posição final no espaço do arbusto (plano girado em Y)
        _posTmp.set(lx, ly, 0).applyAxisAngle(_eixoY, planoRotY);
        // Direção estritamente para fora a partir do centro do arbusto (sem apontar para o chão)
        _dirTmp.subVectors(_posTmp, _centroArbusto);
        if (_dirTmp.y < -0.06) _dirTmp.y = -0.06;
        if (_dirTmp.lengthSq() < 1e-6) _dirTmp.set(1, 0.25, 0);
        _dirTmp.normalize();
        _quatTmp.setFromUnitVectors(_eixoY, _dirTmp);

        g.applyQuaternion(_quatTmp);
        g.translate(_posTmp.x, _posTmp.y, _posTmp.z);
        g.computeVertexNormals();
        pintarCor(g, '#b09468');
        destino.push(g);
      };

      const adicionarFrutaNoPlano = (
        destino: THREE.BufferGeometry[],
        geoBase: THREE.BufferGeometry,
        corHex: string,
        lx: number,
        ly: number,
        lado: 1 | -1,
        planoRotY: number,
      ) => {
        const g = geoBase.index ? geoBase.toNonIndexed() : geoBase.clone();
        if (!g.hasAttribute('uv')) {
          const pAttr = g.getAttribute('position');
          g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pAttr.count * 2), 2));
        }
        if (g.hasAttribute('tangent')) g.deleteAttribute('tangent');
        g.translate(lx, ly, 0.022 * lado);
        if (planoRotY !== 0) g.rotateY(planoRotY);
        g.computeVertexNormals();
        pintarCor(g, corHex);
        destino.push(g);
      };

      // Cone hexagonal aberto apontando para +Y; base levemente embutida na borda da folha
      const geoEspinhoBase = new THREE.ConeGeometry(0.032, 0.16, 6, 1, true);
      geoEspinhoBase.translate(0, 0.06, 0);

      // Fruta hexagonal única e leve (12 triângulos, tamanho proporcional ao arbusto)
      const geoAmoraBase = new THREE.SphereGeometry(0.048, 6, 2);
      geoAmoraBase.scale(1, 0.88, 1);

      // 9 espinhos totais (3 por plano, alternando altura na borda externa das folhas — redução de 36 → 9)
      const espinhosPorPlano: ReadonlyArray<ReadonlyArray<[number, number]>> = [
        [[-0.38, 0.34], [0.42, 0.50], [-0.30, 0.74]],
        [[0.38, 0.34], [-0.42, 0.52], [0.28, 0.76]],
        [[-0.36, 0.36], [0.40, 0.48], [0.30, 0.72]],
      ];

      // 6 amoras totais (2 por plano, uma de cada lado, dentro da área verde — redução de 24 → 6)
      const frutasPorPlano: ReadonlyArray<ReadonlyArray<[number, number, 1 | -1]>> = [
        [[-0.22, 0.62, 1], [0.20, 0.36, -1]],
        [[0.24, 0.64, 1], [-0.18, 0.34, -1]],
        [[-0.12, 0.72, 1], [0.16, 0.44, -1]],
      ];

      const geoBananaBase = new THREE.CylinderGeometry(0.026, 0.018, 0.14, 5);
      geoBananaBase.rotateZ(0.45);

      const pecasEspinhos: THREE.BufferGeometry[] = [];
      const pecasAmorasRoxas: THREE.BufferGeometry[] = [];
      const pecasAmorasVermelhas: THREE.BufferGeometry[] = [];
      const pecasAmorasAzuis: THREE.BufferGeometry[] = [];
      const pecasAmorasBrancas: THREE.BufferGeometry[] = [];
      const pecasAmorasDouradas: THREE.BufferGeometry[] = [];
      const pecasAmorasNegras: THREE.BufferGeometry[] = [];
      const pecasFrutasCacto: THREE.BufferGeometry[] = [];
      const pecasBananas: THREE.BufferGeometry[] = [];
      for (let k = 0; k < 3; k++) {
        const ang = (k * Math.PI) / 3;
        const planoRotY = -ang;
        for (const [x, y] of espinhosPorPlano[k]) {
          adicionarEspinhoExterno(pecasEspinhos, geoEspinhoBase, x, y, planoRotY);
        }
        for (const [x, y, lado] of frutasPorPlano[k]) {
          adicionarFrutaNoPlano(pecasAmorasRoxas, geoAmoraBase, '#4a1650', x, y, lado, planoRotY);
          adicionarFrutaNoPlano(pecasAmorasVermelhas, geoAmoraBase, '#d62828', x, y, lado, planoRotY);
          adicionarFrutaNoPlano(pecasAmorasAzuis, geoAmoraBase, '#2563eb', x, y, lado, planoRotY);
          adicionarFrutaNoPlano(pecasAmorasBrancas, geoAmoraBase, '#f1f5f9', x, y, lado, planoRotY);
          adicionarFrutaNoPlano(pecasAmorasDouradas, geoAmoraBase, '#f59e0b', x, y, lado, planoRotY);
          adicionarFrutaNoPlano(pecasAmorasNegras, geoAmoraBase, '#1e102b', x, y, lado, planoRotY);
          adicionarFrutaNoPlano(pecasFrutasCacto, geoAmoraBase, '#e11d48', x, y, lado, planoRotY);
          adicionarFrutaNoPlano(pecasBananas, geoBananaBase, '#facc15', x, y, lado, planoRotY);
        }
      }
      geoEspinhoBase.dispose();
      geoAmoraBase.dispose();
      geoBananaBase.dispose();

      const geoEspinhosUnida = unir(pecasEspinhos);
      const geoAmorasRoxasUnida = unir(pecasAmorasRoxas);
      const geoAmorasVermelhasUnida = unir(pecasAmorasVermelhas);
      const geoAmorasAzuisUnida = unir(pecasAmorasAzuis);
      const geoAmorasBrancasUnida = unir(pecasAmorasBrancas);
      const geoAmorasDouradasUnida = unir(pecasAmorasDouradas);
      const geoAmorasNegrasUnida = unir(pecasAmorasNegras);
      const geoFrutasCactoUnida = unir(pecasFrutasCacto);
      const geoBananasUnida = unir(pecasBananas);

      return {
        arbusto: {
          ehPequeno: true,
          // Variante "comum" com folhas verdes do arbusto__1__ecd860cc.html
          arbustoFolha: criarFolhas3Planos(),
        },
        arbusto_frutas: {
          ehPequeno: true,
          // Variante sem espinhos com amoras vermelhas hexagonais + folhas verdes
          arbustoFolha: criarFolhas3Planos(),
          amora: geoAmorasVermelhasUnida,
        },
        arbusto_amora_azul: {
          ehPequeno: true,
          arbustoFolha: criarFolhas3Planos(),
          amora: geoAmorasAzuisUnida,
        },
        arbusto_amora_branca: {
          ehPequeno: true,
          arbustoFolha: criarFolhas3Planos(),
          amora: geoAmorasBrancasUnida,
        },
        arbusto_amora_dourada: {
          ehPequeno: true,
          arbustoFolha: criarFolhas3Planos(),
          amora: geoAmorasDouradasUnida,
        },
        arbusto_banana: {
          ehPequeno: true,
          arbustoFolha: criarFolhas3Planos(),
          amora: geoBananasUnida,
        },
        arbusto_espinhos: {
          ehPequeno: true,
          // Variante com espinhos para fora e amoras roxas + folhas verdes
          arbustoFolha: criarFolhas3Planos(),
          rigido: geoEspinhosUnida,
          amora: geoAmorasRoxasUnida,
        },
        arbusto_espinhos_negra: {
          ehPequeno: true,
          arbustoFolha: criarFolhas3Planos(),
          rigido: geoEspinhosUnida.clone(),
          amora: geoAmorasNegrasUnida,
        },
        arbusto_espinhos_cacto: {
          ehPequeno: true,
          arbustoFolha: criarFolhas3Planos(),
          rigido: geoEspinhosUnida.clone(),
          amora: geoFrutasCactoUnida,
        },
      };
    })(),

    cacto: {
      ehPequeno: false,
      tingirRigido: true,
      rigido: unir([
        prepararPeca(cyl6, '#ffffff', [0, 0.56, 0], [0, 0, 0], [0.14, 1.12, 0.14], 0.72),
        prepararPeca(cyl6, '#f2f7ef', [0.22, 0.54, 0], [0, 0, -1.2], [0.09, 0.32, 0.09], 0.74),
        prepararPeca(cyl6, '#ffffff', [0.32, 0.78, 0], [0, 0, 0], [0.09, 0.42, 0.09], 0.78),
        prepararPeca(cyl6, '#eef4eb', [-0.20, 0.44, 0], [0, 0, 1.2], [0.08, 0.28, 0.08], 0.74),
        prepararPeca(cyl6, '#ffffff', [-0.28, 0.64, 0], [0, 0, 0], [0.08, 0.34, 0.08], 0.78),
      ]),
    },

    pedra: {
      ehPequeno: true,
      tingirRigido: true,
      rigido: unir([
        prepararPeca(dode, '#ffffff', [0, 0.16, 0], [0.3, 0.5, 0.2], [0.28, 0.20, 0.25], 0.62),
        prepararPeca(dode, '#e8e8e8', [0.22, 0.11, 0.10], [0.6, 1.4, 0], [0.18, 0.14, 0.16], 0.58),
        prepararPeca(dode, '#f0f0f0', [-0.18, 0.09, -0.12], [0.2, 2.2, 0.4], [0.15, 0.12, 0.14], 0.6),
      ]),
    },

    pedra_grande: {
      ehPequeno: false,
      tingirRigido: true,
      rigido: unir([
        prepararPeca(dode, '#ffffff', [0, 0.28, 0], [0.2, 0.3, 0.1], [0.42, 0.34, 0.38], 0.58),
        prepararPeca(dode, '#e2e2e8', [0.30, 0.18, 0.16], [0.5, 1.5, 0.2], [0.28, 0.24, 0.26], 0.55),
        prepararPeca(dode, '#ececf0', [-0.24, 0.16, -0.18], [0.1, 2.4, 0.5], [0.26, 0.20, 0.24], 0.58),
      ]),
    },

    mesa_rocha: {
      ehPequeno: false,
      tingirRigido: true,
      rigido: unir([
        prepararPeca(cyl6, '#e6e6e6', [0, 0.24, 0], [0, 0.2, 0], [0.48, 0.48, 0.44], 0.58),
        prepararPeca(cyl6, '#f4f4f4', [0.02, 0.60, -0.02], [0, 0.8, 0], [0.34, 0.32, 0.32], 0.72),
        prepararPeca(cyl5, '#ffffff', [-0.04, 0.84, 0.02], [0, 1.4, 0], [0.20, 0.22, 0.20], 0.84),
      ]),
    },

    cristal: {
      // Cristais roxos pontudos removidos do jogo
      ehPequeno: false,
    },

    cogumelo: {
      ehPequeno: true,
      tingirRigido: true,
      rigido: unir([
        prepararPeca(cyl5, '#f2ead8', [0, 0.12, 0], [0, 0, 0], [0.06, 0.24, 0.06], 0.75),
        prepararPeca(cone7, '#ffffff', [0, 0.28, 0], [0, 0, 0], [0.20, 0.16, 0.20], 0.78),
        prepararPeca(cyl5, '#f2ead8', [0.18, 0.08, 0.10], [0, 0, -0.15], [0.045, 0.16, 0.045], 0.75),
        prepararPeca(cone7, '#f0f0f0', [0.20, 0.19, 0.10], [0, 0, -0.15], [0.13, 0.11, 0.13], 0.78),
        prepararPeca(cyl5, '#f2ead8', [-0.14, 0.06, -0.10], [0, 0, 0.15], [0.038, 0.12, 0.038], 0.75),
        prepararPeca(cone7, '#e8e8e8', [-0.16, 0.14, -0.10], [0, 0, 0.15], [0.11, 0.09, 0.11], 0.78),
      ]),
    },

    junco: {
      ehPequeno: true,
      sprite: criarGeometriaSpriteCruzado(0.68, 0.92),
    },

    tronco: {
      ehPequeno: true,
      tingirRigido: true,
      rigido: unir([
        prepararPeca(cyl6, '#ffffff', [0, 0.11, 0], [0, 0.35, Math.PI / 2], [0.12, 0.78, 0.12], 0.65),
        prepararPeca(cyl5, '#e8e0d8', [0.18, 0.18, 0.08], [0.3, 0.2, -0.7], [0.06, 0.28, 0.06], 0.7),
        prepararPeca(ico0, '#9db878', [-0.16, 0.20, -0.04], [0, 0, 0], [0.10, 0.07, 0.09], 0.75),
      ]),
    },

    ruina: {
      ehPequeno: false,
      tingirRigido: true,
      rigido: unir([
        prepararPeca(box, '#ffffff', [-0.26, 0.42, -0.16], [0, 0.15, 0.05], [0.22, 0.86, 0.22], 0.62),
        prepararPeca(box, '#e8ece6', [0.26, 0.30, 0.16], [0, -0.1, -0.08], [0.22, 0.62, 0.22], 0.62),
        prepararPeca(box, '#dce2da', [0.0, 0.12, 0.24], [0.1, 0.4, 0.15], [0.36, 0.22, 0.18], 0.6),
        prepararPeca(box, '#f2f5f0', [-0.08, 0.82, -0.06], [0.08, 0.25, -0.12], [0.52, 0.14, 0.22], 0.76),
      ]),
    },

    vitoria_regia: {
      ehPequeno: true,
      folhagem: unir([
        prepararPeca(cyl8Flat, '#ffffff', [-0.10, 0.02, -0.08], [0, 0.2, 0], [0.24, 0.03, 0.24], 0.9),
        prepararPeca(cyl8Flat, '#eef5ea', [0.18, 0.02, 0.14], [0, 1.4, 0], [0.17, 0.03, 0.17], 0.9),
        prepararPeca(cyl8Flat, '#e4ede0', [-0.16, 0.02, 0.20], [0, 2.3, 0], [0.13, 0.03, 0.13], 0.9),
      ]),
    },

    conchas: {
      ehPequeno: true,
      tingirRigido: true,
      rigido: unir([
        prepararPeca(cyl8Flat, '#fff7ed', [-0.12, 0.025, -0.06], [0.16, 0.4, 0.12], [0.13, 0.045, 0.11], 0.85),
        prepararPeca(cone6, '#f6e2d0', [0.14, 0.035, 0.08], [0.92, 0.9, 0.3], [0.055, 0.14, 0.055], 0.82),
        prepararPeca(cyl8Flat, '#fde8d7', [0.02, 0.022, 0.16], [-0.18, 1.7, 0.1], [0.10, 0.038, 0.09], 0.85),
        prepararPeca(cone6, '#edd5be', [-0.16, 0.03, 0.12], [0.85, -0.6, -0.25], [0.046, 0.11, 0.046], 0.82),
        prepararPeca(ico0, '#fff3e6', [0.12, 0.032, -0.14], [0.2, 1.1, 0], [0.075, 0.055, 0.065], 0.88),
      ]),
    },

    banco_argila: {
      ehPequeno: true,
      tingirRigido: true,
      rigido: unir([
        prepararPeca(cyl8Flat, '#ffffff', [0, 0.05, 0], [0, 0.3, 0], [0.34, 0.10, 0.30], 0.72),
        prepararPeca(cyl8Flat, '#f2e8df', [0.04, 0.11, -0.03], [0.04, 1.1, -0.04], [0.24, 0.08, 0.21], 0.78),
        prepararPeca(dode, '#e8dcd2', [-0.16, 0.06, 0.12], [0.2, 0.8, 0.1], [0.13, 0.08, 0.12], 0.72),
        prepararPeca(dode, '#f7efe7', [0.16, 0.05, 0.14], [0.1, 2.0, -0.2], [0.11, 0.07, 0.10], 0.76),
      ]),
    },

    erva_medicinal: {
      ehPequeno: true,
      sprite: criarGeometriaSpriteCruzado(0.62, 0.56),
    },

    veio_minerio: {
      ehPequeno: false,
      tingirRigido: false,
      rigido: unir([
        prepararPeca(dode, '#635952', [0, 0.24, 0], [0.2, 0.4, 0.15], [0.40, 0.30, 0.36], 0.68),
        prepararPeca(dode, '#524842', [-0.24, 0.15, -0.14], [0.4, 1.6, 0.2], [0.25, 0.20, 0.23], 0.62),
        prepararPeca(dode, '#73685f', [0.24, 0.14, 0.16], [0.1, 2.2, -0.3], [0.22, 0.18, 0.21], 0.66),
        prepararPeca(ico0, '#2ea886', [0.02, 0.38, 0.14], [0.2, 0.5, 0.1], [0.095, 0.08, 0.09], 0.92),
      ]),
      minerio: unir([
        prepararPeca(ico0, '#f07422', [0.12, 0.34, 0.22], [0.3, 0.8, 0.2], [0.13, 0.11, 0.12], 0.96),
        prepararPeca(ico0, '#ff9c47', [-0.22, 0.24, 0.10], [0.2, 1.9, 0.4], [0.11, 0.095, 0.10], 0.94),
        prepararPeca(ico0, '#8ba3c2', [-0.08, 0.42, -0.06], [0.5, 0.3, 0.1], [0.125, 0.105, 0.115], 0.98),
        prepararPeca(ico0, '#b5cae0', [0.26, 0.24, -0.12], [0.1, 1.4, 0.3], [0.10, 0.09, 0.095], 0.96),
      ]),
    },
    arvore_nobre: {
      ehPequeno: false,
      rigido: unir([
        // Tronco grosso hexagonal escuro de madeira nobre com raízes largas
        prepararPeca(cylHex, '#4d2c19', [0, 3.8, 0], [0, 0, 0], [1.26, 7.8, 1.26], 0.80),
        prepararPeca(cylHex, '#3d2112', [0, 0.55, 0], [0, 0.5, 0], [1.55, 1.2, 1.55], 0.72),
        prepararPeca(cyl6, '#59331d', [0.75, 5.2, 0.3], [0.25, 0.4, -0.58], [0.34, 2.2, 0.34], 0.85),
        prepararPeca(cyl6, '#59331d', [-0.72, 5.5, -0.35], [-0.22, -0.3, 0.55], [0.32, 2.1, 0.32], 0.85),
      ]),
      folhagem: unir([
        prepararPeca(ico1, '#ffffff', [0, 7.4, 0], [0, 0.3, 0], [2.45, 1.65, 2.45], 0.96),
        prepararPeca(ico1, '#ffffff', [1.35, 6.6, 0.75], [0.1, 1.1, 0], [1.65, 1.25, 1.65], 0.92),
        prepararPeca(ico1, '#ffffff', [-1.30, 6.8, -0.65], [-0.1, 2.0, 0], [1.60, 1.22, 1.60], 0.90),
        prepararPeca(ico1, '#ffffff', [0.25, 8.75, -0.2], [0, 0.7, 0], [1.75, 1.20, 1.75], 1.00),
      ]),
    },
    arvore_outonal: {
      ehPequeno: false,
      rigido: unir([
        prepararPeca(cylHex, '#633c22', [0, 3.1, 0], [0, 0, 0], [0.95, 6.4, 0.95], 0.82),
        prepararPeca(cyl6, '#704528', [0.45, 4.3, 0.25], [0.2, 0.5, -0.45], [0.22, 1.5, 0.22], 0.86),
      ]),
      folhagem: unir([
        prepararPeca(ico1, '#ffffff', [0, 5.9, 0], [0, 0.4, 0], [1.85, 1.30, 1.85], 0.98),
        prepararPeca(ico1, '#ffffff', [0.95, 5.3, -0.45], [0.1, 1.2, 0], [1.28, 1.02, 1.28], 0.93),
        prepararPeca(ico1, '#ffffff', [-0.85, 5.5, 0.55], [-0.1, 2.4, 0], [1.25, 0.98, 1.25], 0.95),
      ]),
    },
    arvore_salgueiro: {
      ehPequeno: false,
      rigido: unir([
        prepararPeca(cylHex, '#594a38', [0, 2.9, 0], [0.06, 0, -0.05], [1.05, 6.0, 1.05], 0.80),
        prepararPeca(cyl6, '#665643', [0.55, 4.2, 0.2], [0.3, 0.2, -0.55], [0.24, 1.6, 0.24], 0.84),
        prepararPeca(cyl6, '#665643', [-0.52, 4.0, -0.25], [-0.28, -0.2, 0.52], [0.24, 1.5, 0.24], 0.84),
      ]),
      folhagem: unir([
        prepararPeca(ico1, '#ffffff', [0, 5.6, 0], [0, 0.2, 0], [2.10, 1.05, 2.10], 0.96),
        prepararPeca(cone6, '#ffffff', [1.25, 3.85, 0.55], [Math.PI, 0.4, 0], [0.68, 2.45, 0.68], 0.88),
        prepararPeca(cone6, '#ffffff', [-1.20, 3.75, -0.55], [Math.PI, 1.9, 0], [0.65, 2.35, 0.65], 0.86),
        prepararPeca(cone6, '#ffffff', [0.35, 3.95, -1.20], [Math.PI, 3.1, 0], [0.62, 2.25, 0.62], 0.88),
        prepararPeca(cone6, '#ffffff', [-0.40, 3.90, 1.18], [Math.PI, 4.5, 0], [0.62, 2.25, 0.62], 0.88),
      ]),
    },
    rocha_grande: {
      ehPequeno: false,
      tingirRigido: true,
      // Pedra bruta: cinza neutro fosco, sem manchas metálicas ou óxidos coloridos
      rigido: unir([
        prepararPeca(dode, '#c2c7cf', [0, 0.46, 0], [0.15, 0.5, -0.1], [0.76, 0.58, 0.72], 0.88),
        prepararPeca(dode, '#adb3bc', [-0.44, 0.28, 0.26], [-0.2, 1.6, 0.15], [0.46, 0.36, 0.42], 0.78),
        prepararPeca(dode, '#b5bbc4', [0.42, 0.26, -0.22], [0.1, 2.4, -0.2], [0.44, 0.34, 0.40], 0.74),
      ]),
    },
    veio_carvao: {
      ehPequeno: false,
      // Carvão: rocha-mãe cinza-claro em alto contraste com blocos pretos foscos de carvão mineral
      rigido: unir([
        prepararPeca(dode, '#8f96a1', [0, 0.36, 0], [0.12, 0.4, -0.1], [0.62, 0.46, 0.58], 0.84),
        prepararPeca(dode, '#7a808a', [-0.32, 0.22, 0.20], [-0.1, 1.3, 0.2], [0.36, 0.28, 0.34], 0.76),
        prepararPeca(box, '#14171d', [0.18, 0.44, 0.26], [0.3, 0.6, 0.2], [0.24, 0.20, 0.22], 0.94),
        prepararPeca(box, '#1c2029', [-0.22, 0.38, -0.16], [0.4, 1.8, 0.3], [0.22, 0.19, 0.20], 0.92),
        prepararPeca(box, '#111419', [0.05, 0.58, -0.05], [0.2, 2.5, 0.25], [0.20, 0.18, 0.20], 0.96),
        prepararPeca(box, '#1b1f26', [-0.28, 0.28, 0.24], [0.1, 1.1, 0.3], [0.18, 0.15, 0.16], 0.90),
      ]),
    },
    veio_cobre: {
      ehPequeno: false,
      // Cobre: rocha terracota-marrom + pátina verde-água (azinhavre) + pepitas metálicas laranja-cobre
      rigido: unir([
        prepararPeca(dode, '#735b4c', [0, 0.38, 0], [0.15, 0.8, -0.1], [0.64, 0.48, 0.60], 0.82),
        prepararPeca(dode, '#5c483c', [0.30, 0.22, -0.18], [-0.1, 1.9, 0.2], [0.36, 0.28, 0.34], 0.74),
        // Manchas de oxidação verde-azulado características de minério de cobre
        prepararPeca(ico0, '#2aa887', [-0.04, 0.58, -0.08], [0.4, 0.4, 0.1], [0.21, 0.16, 0.20], 0.94),
        prepararPeca(ico0, '#3cc4a0', [0.22, 0.28, 0.28], [0.2, 1.1, 0.3], [0.17, 0.13, 0.15], 0.92),
        prepararPeca(ico0, '#238c70', [-0.28, 0.32, -0.14], [0.3, 2.0, 0.1], [0.16, 0.12, 0.15], 0.90),
      ]),
      minerio: unir([
        // Pepitas metálicas reluzentes de cobre alaranjado
        prepararPeca(ico0, '#ed6f1c', [0.20, 0.48, 0.28], [0.3, 0.7, 0.2], [0.22, 0.19, 0.21], 1.00),
        prepararPeca(ico0, '#ff9842', [-0.26, 0.38, 0.18], [0.2, 1.6, 0.4], [0.20, 0.17, 0.19], 0.98),
        prepararPeca(ico0, '#d95a14', [0.28, 0.32, -0.14], [0.1, 1.2, 0.3], [0.19, 0.16, 0.18], 0.96),
        prepararPeca(ico0, '#ffb861', [0.06, 0.62, 0.16], [0.5, 2.1, 0.2], [0.16, 0.14, 0.15], 1.00),
      ]),
    },
    veio_ferro: {
      ehPequeno: false,
      // Ferro: rocha marrom-ferrugem escura + crostas vermelho-ferrugem + veios metálicos aço-azulado (gunmetal)
      rigido: unir([
        prepararPeca(dode, '#4d443f', [0, 0.44, 0], [0.18, 0.3, -0.12], [0.68, 0.54, 0.64], 0.80),
        prepararPeca(dode, '#3c3531', [-0.34, 0.24, 0.22], [-0.2, 1.4, 0.1], [0.38, 0.30, 0.36], 0.72),
        // Óxido vermelho-ferrugem para diferenciar claramente do brilho claro da prata
        prepararPeca(ico0, '#a34424', [0.28, 0.32, -0.15], [0.1, 1.5, 0.2], [0.22, 0.16, 0.20], 0.92),
        prepararPeca(ico0, '#bd5631', [-0.18, 0.28, 0.30], [0.4, 0.7, 0.1], [0.18, 0.14, 0.16], 0.90),
      ]),
      minerio: unir([
        // Blocos metálicos de ferro/aço (azul-acinzentado médio, bem mais escuro que prata)
        prepararPeca(ico0, '#6e84a3', [0.18, 0.52, 0.28], [0.3, 0.9, 0.2], [0.23, 0.19, 0.21], 1.00),
        prepararPeca(ico0, '#8ba1bf', [-0.26, 0.44, 0.12], [0.2, 1.8, 0.3], [0.21, 0.18, 0.20], 0.98),
        prepararPeca(ico0, '#5a6e8a', [-0.06, 0.68, -0.08], [0.5, 0.2, 0.1], [0.20, 0.17, 0.18], 0.98),
        prepararPeca(ico0, '#9eb4d1', [0.12, 0.38, -0.26], [0.2, 2.3, 0.2], [0.17, 0.15, 0.16], 1.00),
      ]),
    },
    veio_prata: {
      ehPequeno: false,
      // Prata: rocha grafite-azulada profunda + cristais metálicos espelhados branco-gelo
      rigido: unir([
        prepararPeca(dode, '#273040', [0, 0.44, 0], [0.14, 0.6, -0.1], [0.68, 0.54, 0.64], 0.78),
        prepararPeca(dode, '#1d2430', [0.32, 0.24, -0.20], [-0.15, 1.9, 0.12], [0.38, 0.30, 0.36], 0.70),
      ]),
      minerio: unir([
        // Cristais prismáticos brilhantes de prata pura branco-gelado
        prepararPeca(cone6, '#f2f8ff', [0.16, 0.64, 0.24], [0.35, 0.7, -0.25], [0.15, 0.36, 0.15], 1.00),
        prepararPeca(cone6, '#d9ebff', [-0.24, 0.52, 0.16], [0.3, 1.6, 0.45], [0.14, 0.32, 0.14], 1.00),
        prepararPeca(ico0, '#ffffff', [-0.04, 0.70, -0.06], [0.4, 0.3, 0.1], [0.22, 0.18, 0.20], 1.00),
        prepararPeca(cone6, '#cce2fa', [0.28, 0.44, -0.12], [-0.35, 1.2, -0.4], [0.13, 0.30, 0.13], 0.98),
        prepararPeca(ico0, '#eef5ff', [-0.14, 0.42, 0.30], [0.2, 2.0, 0.1], [0.17, 0.14, 0.16], 1.00),
      ]),
    },
    veio_ouro: {
      ehPequeno: false,
      // Ouro: rocha escura quente (marrom-obsidiana) + grandes pepitas radiantes de ouro amarelo-vivo
      rigido: unir([
        prepararPeca(dode, '#3a2f24', [0, 0.46, 0], [0.16, 0.5, -0.12], [0.70, 0.56, 0.66], 0.80),
        prepararPeca(dode, '#292119', [-0.34, 0.24, 0.20], [-0.18, 1.4, 0.1], [0.38, 0.30, 0.36], 0.72),
      ]),
      minerio: unir([
        // Pepitas e veios opulentos de ouro reluzente
        prepararPeca(ico0, '#ffcb1a', [0.18, 0.56, 0.28], [0.3, 0.8, 0.2], [0.25, 0.21, 0.23], 1.00),
        prepararPeca(ico0, '#e69d00', [-0.26, 0.46, 0.12], [0.2, 1.7, 0.3], [0.23, 0.19, 0.21], 0.98),
        prepararPeca(ico0, '#fff066', [-0.05, 0.70, -0.06], [0.5, 0.2, 0.1], [0.22, 0.19, 0.20], 1.00),
        prepararPeca(ico0, '#ffc400', [0.30, 0.36, -0.15], [0.1, 1.4, 0.2], [0.20, 0.17, 0.18], 0.98),
        prepararPeca(ico0, '#ffe033', [0.02, 0.44, -0.30], [0.4, 2.2, 0.2], [0.18, 0.15, 0.17], 1.00),
      ]),
    },
    cristal_sombrio: (() => {
      // Base fiel ao modelo cristal_roxo_8e730ced.html sem a base hexagonal plana (9 cacos + 12 prismas + 6 lascas)
      const tonsCristal = ['#9646e6', '#6e28be', '#be78ff'];
      const pecasPedra: THREE.BufferGeometry[] = [];
      const pecasCristal: THREE.BufferGeometry[] = [];
      let s = 11;
      const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      const n = (a: number) => (rnd() - 0.5) * 2 * a;

      const aplicarTransformEVtxCor = (
        geoBase: THREE.BufferGeometry,
        corHex: string,
        pos: [number, number, number],
        euler: THREE.Euler,
        aoBase: number,
      ): THREE.BufferGeometry => {
        const g = geoBase.index ? geoBase.toNonIndexed() : geoBase.clone();
        geoBase.dispose();
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(pos[0], pos[1], pos[2]),
          new THREE.Quaternion().setFromEuler(euler),
          new THREE.Vector3(1, 1, 1),
        );
        g.applyMatrix4(m);
        g.computeVertexNormals();
        g.computeBoundingBox();
        const minY = g.boundingBox ? g.boundingBox.min.y : 0;
        const maxY = g.boundingBox ? g.boundingBox.max.y : 1;
        const spanY = Math.max(0.001, maxY - minY);
        _tmpCor.set(corHex);
        const posAttr = g.getAttribute('position');
        const cores = new Float32Array(posAttr.count * 3);
        for (let i = 0; i < posAttr.count; i++) {
          const t = (posAttr.getY(i) - minY) / spanY;
          const f = aoBase + (1.0 - aoBase) * Math.min(1, t * 1.15);
          cores[i * 3] = _tmpCor.r * f;
          cores[i * 3 + 1] = _tmpCor.g * f;
          cores[i * 3 + 2] = _tmpCor.b * f;
        }
        g.setAttribute('color', new THREE.BufferAttribute(cores, 3));
        return g;
      };

      const addShard = (
        x: number,
        z: number,
        h: number,
        r: number,
        tx: number,
        tz: number,
        corHex: string,
        yaw: number,
      ) => {
        const euler = new THREE.Euler(tx, yaw, tz, 'YXZ');
        const q = new THREE.Quaternion().setFromEuler(euler);
        const offsetCorpo = new THREE.Vector3(0, h * 0.34, 0).applyQuaternion(q);
        const offsetPonta = new THREE.Vector3(0, h * 0.84, 0).applyQuaternion(q);

        const body = new THREE.CylinderGeometry(r, r * 1.05, h * 0.68, 6);
        body.rotateY(Math.PI / 6);
        pecasCristal.push(
          aplicarTransformEVtxCor(
            body,
            corHex,
            [x + offsetCorpo.x, -0.04 + offsetCorpo.y, z + offsetCorpo.z],
            euler,
            0.78,
          ),
        );

        const tip = new THREE.CylinderGeometry(0, r, h * 0.32, 6);
        tip.rotateY(Math.PI / 6);
        pecasCristal.push(
          aplicarTransformEVtxCor(
            tip,
            corHex,
            [x + offsetPonta.x, -0.04 + offsetPonta.y, z + offsetPonta.z],
            euler,
            0.92,
          ),
        );
      };

      const list: Array<[number, number, number, number, number, number, number]> = [
        [0, 0, 1.7, 0.2, 0.05, -0.04, 0],
        [0.3, 0.15, 1.2, 0.15, 0.28, 0.3, 1],
        [-0.28, 0.12, 1.35, 0.16, 0.2, -0.32, 2],
        [0.05, -0.32, 1.1, 0.14, -0.3, 0.08, 1],
        [-0.42, -0.22, 0.8, 0.12, -0.35, -0.4, 0],
        [0.5, -0.28, 0.9, 0.12, -0.3, 0.42, 2],
        [0.18, 0.5, 0.7, 0.11, 0.5, 0.12, 0],
        [-0.1, 0.45, 0.55, 0.09, 0.6, -0.18, 1],
        [0.7, 0.2, 0.5, 0.09, 0.15, 0.7, 2],
        [-0.68, 0.1, 0.55, 0.1, 0.1, -0.7, 1],
        [0.32, -0.62, 0.4, 0.08, -0.6, 0.2, 0],
        [-0.5, -0.5, 0.45, 0.08, -0.55, -0.4, 2],
      ];
      list.forEach(([x, z, h, r, tx, tz, mi], i) => {
        addShard(x, z, h, r, tx, tz, tonsCristal[mi], i * 0.7);
      });

      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2 + n(0.2);
        const d = 0.45 + rnd() * 0.45;
        const sc = 0.1 + rnd() * 0.14;
        const hCaco = 0.12 + rnd() * 0.14;
        const cacoGeo = new THREE.CylinderGeometry(sc * 0.5, sc, hCaco, 6);
        cacoGeo.rotateY(Math.PI / 6);
        pecasPedra.push(
          aplicarTransformEVtxCor(
            cacoGeo,
            k % 2 === 0 ? '#5c4e6b' : '#40344d',
            [Math.cos(a) * d, 0.07, Math.sin(a) * d],
            new THREE.Euler(n(0.4), n(3), n(0.4)),
            0.7,
          ),
        );
      }
      for (let k = 0; k < 6; k++) {
        const a = k * 1.1 + 0.3;
        const d = 0.9 + rnd() * 0.25;
        addShard(
          Math.cos(a) * d,
          Math.sin(a) * d,
          0.18 + rnd() * 0.15,
          0.04,
          n(0.5),
          n(0.5),
          tonsCristal[k % 3],
          k,
        );
      }

      return {
        ehPequeno: false,
        rigido: unir(pecasPedra),
        cristalSombrio: unir(pecasCristal),
      };
    })(),
  };

  ico0.dispose();
  ico1.dispose();
  dode.dispose();
  cylHex.dispose();
  cyl6.dispose();
  cyl5.dispose();
  cone6.dispose();
  cone7.dispose();
  box.dispose();
  cyl8Flat.dispose();

  return modelos;
}

function criarModelosExtrasArvore(): Record<ExtraVisualArvore, THREE.BufferGeometry> {
  const ico0 = new THREE.IcosahedronGeometry(1, 0);
  const cyl6 = new THREE.CylinderGeometry(0.82, 1.0, 1, 6, 1);

  const noz = unir([
    prepararPeca(ico0, '#855834', [-0.09, 0, 0], [0.2, 0.3, 0], [0.13, 0.14, 0.13], 0.78),
    prepararPeca(ico0, '#6e4526', [0.10, -0.05, 0.08], [0, 1.1, 0.3], [0.12, 0.13, 0.12], 0.76),
  ]);

  const maca_silvestre = unir([
    prepararPeca(ico0, '#dc2626', [-0.10, 0, 0], [0, 0, 0], [0.15, 0.14, 0.15], 0.85),
    prepararPeca(ico0, '#ef4444', [0.12, -0.06, 0.09], [0.2, 0.7, 0], [0.13, 0.12, 0.13], 0.85),
    prepararPeca(ico0, '#4d7c0f', [-0.06, 0.14, 0], [0, 0, 0.3], [0.06, 0.04, 0.04], 0.90),
  ]);

  const coco = unir([
    prepararPeca(ico0, '#5a3d22', [0, 0, 0], [0, 0, 0], [0.22, 0.22, 0.22], 0.80),
    prepararPeca(ico0, '#4d331b', [0.24, -0.06, 0.12], [0.3, 0.8, 0], [0.20, 0.20, 0.20], 0.78),
    prepararPeca(ico0, '#664628', [-0.20, -0.05, 0.14], [0, 1.4, 0.2], [0.20, 0.20, 0.20], 0.78),
  ]);

  const mel_silvestre = unir([
    prepararPeca(cyl6, '#d97706', [0, 0.12, 0], [0, 0, 0], [0.16, 0.14, 0.16], 0.82),
    prepararPeca(cyl6, '#f59e0b', [0, 0, 0], [0, 0.4, 0], [0.22, 0.16, 0.22], 0.88),
    prepararPeca(cyl6, '#fbbf24', [0, -0.14, 0], [0, 0.2, 0], [0.17, 0.14, 0.17], 0.86),
    prepararPeca(ico0, '#78350f', [0.14, -0.02, 0.10], [0, 0, 0], [0.05, 0.05, 0.05], 0.90),
  ]);

  ico0.dispose();
  cyl6.dispose();
  return { noz, maca_silvestre, coco, mel_silvestre };
}

function obterOffsetLocalExtraArvore(
  tipo: TipoProp,
  extra: ExtraVisualArvore,
): [number, number, number] {
  if (tipo === 'palmeira') {
    return extra === 'coco' ? [0.40, 6.46, 0.18] : [-0.45, 5.10, 0.36];
  }
  if (tipo === 'arvore_nobre') {
    return [0.54, 4.85, 0.42];
  }
  if (tipo === 'arvore_seca' || tipo === 'arvore_morta') {
    return [0.45, 3.20, 0.36];
  }
  if (tipo === 'pinheiro' || tipo === 'pinheiro_neve') {
    return extra === 'mel_silvestre' ? [0.45, 1.85, 0.36] : [-1.40, 2.26, 0.65];
  }
  if (tipo === 'cipreste') {
    return extra === 'mel_silvestre' ? [0.45, 2.45, 0.36] : [-1.26, 3.41, 0.58];
  }
  if (tipo === 'arvore_tropical') {
    switch (extra) {
      case 'coco':
        return [0.46, 5.54, -0.28];
      case 'noz':
        return [1.05, 5.58, 0.44];
      case 'maca_silvestre':
        return [-1.02, 5.55, -0.40];
      case 'mel_silvestre':
        return [0.45, 4.15, -0.36];
    }
  }
  if (tipo === 'acacia') {
    switch (extra) {
      case 'noz':
        return [1.15, 6.48, 0.22];
      case 'maca_silvestre':
        return [-1.02, 5.99, -0.28];
      case 'mel_silvestre':
        return [0.45, 3.95, -0.36];
      case 'coco':
        return [0.55, 6.42, 0.20];
    }
  }
  if (tipo === 'baoba') {
    switch (extra) {
      case 'noz':
        return [1.28, 6.29, 0.30];
      case 'maca_silvestre':
        return [-1.24, 6.33, -0.34];
      case 'mel_silvestre':
        return [0.45, 4.25, -0.36];
      case 'coco':
        return [0.45, 6.60, -0.28];
    }
  }
  if (tipo === 'arvore_sombria') {
    switch (extra) {
      case 'noz':
        return [1.55, 6.62, 0.72];
      case 'maca_silvestre':
        return [-1.50, 6.61, -0.66];
      case 'mel_silvestre':
        return [0.45, 4.85, -0.36];
      case 'coco':
        return [0.48, 6.54, -0.30];
    }
  }
  if (tipo === 'arvore_sombria_cipo') {
    switch (extra) {
      case 'noz':
        return [1.55, 6.72, 0.72];
      case 'maca_silvestre':
        return [-1.50, 6.72, -0.66];
      case 'mel_silvestre':
        return [0.45, 4.95, -0.36];
      case 'coco':
        return [0.48, 6.66, -0.30];
    }
  }
  if (tipo === 'arvore_outonal') {
    switch (extra) {
      case 'noz':
        return [0.92, 4.26, -0.42];
      case 'maca_silvestre':
        return [-0.84, 4.46, 0.52];
      case 'mel_silvestre':
        return [0.43, 3.35, -0.34];
      case 'coco':
        return [0.44, 4.44, -0.30];
    }
  }
  if (tipo === 'arvore_salgueiro') {
    switch (extra) {
      case 'noz':
        return [0.82, 4.63, -0.38];
      case 'maca_silvestre':
        return [-0.80, 4.63, 0.48];
      case 'mel_silvestre':
        return [0.46, 3.10, -0.36];
      case 'coco':
        return [0.44, 4.55, -0.30];
    }
  }
  if (tipo === 'betula') {
    switch (extra) {
      case 'noz':
        return [0.92, 4.33, 0.38];
      case 'maca_silvestre':
        return [-0.88, 4.52, -0.42];
      case 'mel_silvestre':
        return [0.45, 3.45, -0.36];
      case 'coco':
        return [0.44, 4.66, -0.30];
    }
  }
  if (tipo === 'arvore_carvalho') {
    switch (extra) {
      case 'noz':
        return [1.05, 4.46, 0.45];
      case 'maca_silvestre':
        return [-1.02, 4.45, -0.42];
      case 'mel_silvestre':
        return [0.45, 3.30, -0.36];
      case 'coco':
        return [0.44, 4.44, -0.30];
    }
  }
  // arvore_temperada (e fallback)
  switch (extra) {
    case 'coco':
      return [0.44, 4.48, -0.30];
    case 'noz':
      return [0.96, 4.37, 0.38];
    case 'maca_silvestre':
      return [-0.94, 4.37, -0.36];
    case 'mel_silvestre':
      return [0.45, 3.35, -0.36];
  }
}

interface UniformsVento {
  uTempo: { value: number };
  uVentoDir: { value: THREE.Vector2 };
  uVentoAtivo: { value: number };
  uCamPos: { value: THREE.Vector3 };
}

/** Textura procedural de casca de árvore com fibras e sulcos verticais (64×64). */
function criarTexturaCascaVertical(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(64, 64);
  let s = 7331;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  // Perfil vertical de sulcos por coluna X
  const colSulco = new Float32Array(64);
  for (let x = 0; x < 64; x++) {
    colSulco[x] = (x % 4 === 0 ? -26 : x % 4 === 2 ? 16 : 0) + (rnd() - 0.5) * 18;
  }
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const onda = Math.sin(y * 0.35 + x * 0.7) * 8;
      const micro = (rnd() - 0.5) * 14;
      const no = (x > 26 && x < 34 && y > 22 && y < 36) ? -22 : 0;
      const v = Math.max(155, Math.min(255, Math.round(220 + colSulco[x] + onda + micro + no)));
      const k = (y * 64 + x) * 4;
      img.data[k] = v;
      img.data[k + 1] = Math.max(145, v - 6);
      img.data[k + 2] = Math.max(135, v - 14);
      img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Textura procedural de folhagem em tufos de folhas para copas de árvores (64×64). */
function criarTexturaFolhas(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#cfcfcf';
  ctx.fillRect(0, 0, 64, 64);
  let s = 9187;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i < 160; i++) {
    const x = rnd() * 64;
    const y = rnd() * 64;
    const rx = 2.2 + rnd() * 3.5;
    const ry = 1.6 + rnd() * 2.6;
    const ang = rnd() * Math.PI;
    const lum = Math.round(178 + rnd() * 75);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = `rgb(${lum},${Math.min(255, lum + 8)},${Math.max(150, lum - 8)})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function criarMaterialFolhagemComVento(uniformsVento: UniformsVento, mapaFolhas: THREE.CanvasTexture | null): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: mapaFolhas ?? undefined,
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.14,
    flatShading: true,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTempo = uniformsVento.uTempo;
    shader.uniforms.uVentoDir = uniformsVento.uVentoDir;
    shader.uniforms.uVentoAtivo = uniformsVento.uVentoAtivo;
    shader.uniforms.uCamPos = uniformsVento.uCamPos;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        attribute float aVento;
        uniform float uTempo;
        uniform vec2 uVentoDir;
        uniform float uVentoAtivo;
        uniform vec3 uCamPos;
        `,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        if (uVentoAtivo > 0.001) {
          #ifdef USE_INSTANCING
            vec2 posInst = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
          #else
            vec2 posInst = vec2(0.0);
          #endif
          vec2 dCam = posInst - uCamPos.xz;
          float distCamSq = dot(dCam, dCam);
          float fimVentoSq = ${(DIST_ANIM_VENTO_ARVORE_FIM * DIST_ANIM_VENTO_ARVORE_FIM).toFixed(1)};
          if (distCamSq < fimVentoSq) {
            float pesoDist = smoothstep(${DIST_ANIM_VENTO_ARVORE_FIM.toFixed(1)}, ${DIST_ANIM_VENTO_ARVORE_INICIO.toFixed(1)}, sqrt(distCamSq));
            float pesoAltura = clamp((transformed.y - 0.14) * 0.22, 0.0, 1.4);
            float fase = uTempo * 1.9 + posInst.x * 0.27 + posInst.y * 0.23;
            float balanco = sin(fase) * 0.065 + sin(fase * 2.1) * 0.02;
            float amp = pesoAltura * aVento * uVentoAtivo * pesoDist * 0.62;
            transformed.x += uVentoDir.x * balanco * amp;
            transformed.z += uVentoDir.y * balanco * amp;
          }
        }
        `,
      );
  };
  mat.customProgramCacheKey = () => 'folhagem-vento-v2-dist';
  return mat;
}

/** Aplica gradiente vertical leve em vertexColors para dar profundidade barata aos proxies distantes. */
function aplicarCorBaseVerticalProxy(geo: THREE.BufferGeometry, minY: number, maxY: number, aoBase: number): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const cols = new Float32Array(pos.count * 3);
  const invSpan = maxY > minY ? 1 / (maxY - minY) : 0;
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) - minY) * invSpan));
    const v = aoBase + (1 - aoBase) * t;
    cols[i * 3] = v;
    cols[i * 3 + 1] = v;
    cols[i * 3 + 2] = v;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  geo.userData.geoCompartilhada = true;
  return geo;
}

const _corTroncoPadrao = new THREE.Color('#644630');
const _corTroncoBetula = new THREE.Color('#d8d2c6');
const _corTroncoPinheiro = new THREE.Color('#533927');
const _corTroncoSombrio = new THREE.Color('#2c221f');
const _corTroncoBambu = new THREE.Color('#689444');
const _corRochaCinza = new THREE.Color('#9ea4ae');
const _corCristalSombrioProxy = new THREE.Color('#9333ea');
const _corCactoProxy = new THREE.Color('#4f8f47');
const _corRuinaProxy = new THREE.Color('#a6ada3');
const _corVeioCarvaoProxy = new THREE.Color('#646a73');
const _corVeioCobreProxy = new THREE.Color('#8e6e58');
const _corVeioFerroProxy = new THREE.Color('#828b96');
const _corVeioPrataProxy = new THREE.Color('#b4bcc6');
const _corVeioOuroProxy = new THREE.Color('#a6966a');

const _dummy = new THREE.Object3D();
const _instCor = new THREE.Color();
const _branco = new THREE.Color(1, 1, 1);

export class GerenciadorProps {
  readonly grupo = new THREE.Group();
  private readonly modelos: Record<TipoProp, ModeloProp>;
  private readonly modelosExtrasArvore: Record<ExtraVisualArvore, THREE.BufferGeometry>;
  private readonly matRigido: THREE.MeshStandardMaterial;
  private readonly matRocha: THREE.MeshStandardMaterial;
  private readonly matMinerio: THREE.MeshStandardMaterial;
  private readonly matAmora: THREE.MeshStandardMaterial;
  private readonly texArbustoFolha: THREE.CanvasTexture | null;
  private readonly matArbustoFolha: THREE.MeshStandardMaterial;
  private readonly texRocha: THREE.CanvasTexture | null;
  private readonly matRigidoArvore: THREE.MeshStandardMaterial;
  private readonly texCasca: THREE.CanvasTexture | null;
  private readonly texFolhas: THREE.CanvasTexture | null;
  private readonly matCristal: THREE.MeshStandardMaterial;
  private readonly texCristalSombrio: THREE.CanvasTexture | null;
  private readonly matCristalSombrio: THREE.MeshStandardMaterial;
  private readonly matFruta: THREE.MeshStandardMaterial;
  private readonly matFolhagem: THREE.MeshStandardMaterial;
  private readonly matDistanteEstatico: THREE.MeshStandardMaterial;
  private readonly geoProxyTronco: THREE.BufferGeometry;
  private readonly geoProxyCopaLarga: THREE.BufferGeometry;
  private readonly geoProxyCopaConifera: THREE.BufferGeometry;
  private readonly geoProxyRocha: THREE.BufferGeometry;
  private readonly geoProxyArbusto: THREE.BufferGeometry;
  private readonly spriteTexs: THREE.CanvasTexture[] = [];
  private readonly spriteMats: THREE.MeshStandardMaterial[] = [];
  private readonly uniformsVento: UniformsVento;
  private meshesGrandes: THREE.InstancedMesh[] = [];
  private meshesPequenos: THREE.InstancedMesh[] = [];
  private meshesCristal: THREE.InstancedMesh[] = [];
  private ultimoMostrarPequenos = true;
  private ultimoMostrarGrandes = true;
  private visInicializado = false;

  constructor() {
    this.uniformsVento = {
      uTempo: { value: 0 },
      uVentoDir: { value: new THREE.Vector2(0.78, 0.62) },
      uVentoAtivo: { value: 1 },
      uCamPos: { value: new THREE.Vector3(0, 0, 0) },
    };

    this.modelos = criarBibliotecaModelos();
    this.modelosExtrasArvore = criarModelosExtrasArvore();
    this.matDistanteEstatico = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.14,
      flatShading: true,
    });
    const gTronco = new THREE.CylinderGeometry(0.45, 0.55, 1, 5, 1, true);
    gTronco.translate(0, 0.5, 0);
    this.geoProxyTronco = aplicarCorBaseVerticalProxy(gTronco, 0, 1, 0.68);
    this.geoProxyCopaLarga = aplicarCorBaseVerticalProxy(new THREE.IcosahedronGeometry(1.0, 0), -1.0, 1.0, 0.62);
    const gConifera = new THREE.ConeGeometry(1.9, 4.6, 5, 1, true);
    gConifera.translate(0, 2.3, 0);
    this.geoProxyCopaConifera = aplicarCorBaseVerticalProxy(gConifera, 0, 4.6, 0.58);
    const gRocha = new THREE.IcosahedronGeometry(0.75, 0);
    gRocha.translate(0, 0.52, 0);
    this.geoProxyRocha = aplicarCorBaseVerticalProxy(gRocha, -0.23, 1.27, 0.62);
    const gArbusto = new THREE.IcosahedronGeometry(0.55, 0);
    gArbusto.translate(0, 0.36, 0);
    this.geoProxyArbusto = aplicarCorBaseVerticalProxy(gArbusto, -0.19, 0.91, 0.62);
    const uSprite: UniformsVentoSprite = this.uniformsVento;
    const tJunco = criarTexturaJuncoSprite();
    const tErva = criarTexturaErvaSprite();
    this.spriteTexs.push(tJunco, tErva);

    const mJunco = criarMaterialSpriteVegetacao(tJunco, uSprite, 'sprite-junco-v1');
    const mErva = criarMaterialSpriteVegetacao(tErva, uSprite, 'sprite-erva-v1');
    this.spriteMats.push(mJunco, mErva);

    this.modelos.junco.spriteMat = mJunco;
    this.modelos.erva_medicinal.spriteMat = mErva;

    // Textura 16×16 exata de /public/assets/aistudio/arbusto__1__ecd860cc.html
    this.texArbustoFolha = (() => {
      if (typeof document === 'undefined') return null;
      const c = document.createElement('canvas');
      c.width = 16;
      c.height = 16;
      const g = c.getContext('2d');
      if (!g) return null;
      g.clearRect(0, 0, 16, 16);
      const linhas: ReadonlyArray<[number, number]> = [
        [6, 9], [4, 11], [3, 12], [2, 13],
        [2, 14], [1, 14], [1, 14], [1, 15],
        [0, 15], [0, 14], [1, 14], [1, 15],
        [1, 14], [2, 13], [3, 12], [5, 10],
      ];
      const verdes = ['#3e7a3e', '#346c36', '#2b5e2f', '#224e28', '#488646'];
      let s = 7;
      const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      const colunas = Array.from({ length: 16 }, () => [0, 0, 1, 1, 2, 4][(rnd() * 6) | 0]);
      linhas.forEach(([a, b], y) => {
        for (let x = a; x <= b; x++) {
          let i = rnd() < 0.75 ? colunas[x] : (rnd() * 3) | 0;
          if (y > 11 || x === a || x === b) i = y < 13 ? 2 : 3;
          g.fillStyle = verdes[i];
          g.fillRect(x, y, 1, 1);
        }
      });
      const tex = new THREE.CanvasTexture(c);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    })();
    this.matArbustoFolha = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: this.texArbustoFolha ?? undefined,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.14,
    });
    this.matAmora = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.56,
      metalness: 0.0,
      envMapIntensity: 0.28,
      flatShading: true,
    });

    this.matRigido = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.90,
      metalness: 0.0,
      envMapIntensity: 0.14,
      flatShading: true,
    });
    this.matMinerio = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.22,
      metalness: 0.88,
      envMapIntensity: 1.65,
      flatShading: true,
    });
    this.matCristal = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.18,
      metalness: 0.18,
      emissive: new THREE.Color('#7c3aed'),
      emissiveIntensity: 0.45,
      flatShading: true,
    });
    // Textura 32×32 com veios claros e escuros em faixas verticais (igual a cristal_roxo_8e730ced.html)
    this.texCristalSombrio = (() => {
      if (typeof document === 'undefined') return null;
      const c = document.createElement('canvas');
      c.width = 32;
      c.height = 32;
      const x = c.getContext('2d');
      if (!x) return null;
      const im = x.createImageData(32, 32);
      let seed = 11;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let j = 0; j < 32; j++) {
        for (let i = 0; i < 32; i++) {
          let v = (rnd() - 0.5) * 24 + (i % 5 === 0 ? 18 : 0) + (j % 9 === 0 ? -20 : 0);
          if (rnd() < 0.05) v += 34;
          const r = Math.min(255, Math.max(0, Math.round(230 + v)));
          const g = Math.min(255, Math.max(0, Math.round(215 + v * 0.7)));
          const b = Math.min(255, Math.max(0, Math.round(255 + v)));
          im.data.set([r, g, b, 255], (j * 32 + i) * 4);
        }
      }
      x.putImageData(im, 0, 0);
      const tex = new THREE.CanvasTexture(c);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(2, 1);
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    })();
    this.matCristalSombrio = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: this.texCristalSombrio ?? undefined,
      vertexColors: true,
      roughness: 0.14,
      metalness: 0.25,
      emissive: new THREE.Color('#9333ea'),
      emissiveIntensity: 0.75,
      transparent: true,
      opacity: 0.93,
      flatShading: true,
    });
    this.matFruta = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.58,
      metalness: 0.0,
      envMapIntensity: 0.28,
      flatShading: true,
    });
    this.texRocha = criarTexturaRochaProps();
    this.matRocha = criarMaterialRochaTexturizada(this.texRocha);
    this.texCasca = criarTexturaCascaVertical();
    this.texFolhas = criarTexturaFolhas();
    this.matRigidoArvore = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: this.texCasca ?? undefined,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.12,
      flatShading: true,
    });
    this.matFolhagem = criarMaterialFolhagemComVento(this.uniformsVento, this.texFolhas);
  }

  ehTipoPequeno(tipo: TipoProp): boolean {
    return Boolean(this.modelos[tipo]?.ehPequeno);
  }

  limpar(): void {
    const todos = [...this.meshesGrandes, ...this.meshesPequenos];
    for (const m of todos) {
      this.grupo.remove(m);
      if (m.userData.geoPropria) {
        m.geometry.dispose();
      }
      m.dispose();
    }
    this.meshesGrandes = [];
    this.meshesPequenos = [];
    this.meshesCristal = [];
    this.visInicializado = false;
    delete this.grupo.userData.extrasPorArvoreKey;
  }

  /**
   * Remove e libera da memória todos os props pequenos (moitas, pedras pequenas,
   * ervas, juncos, cogumelos, etc.) e extras de árvores (frutas/nozes/cocos/mel)
   * durante o modo voo, mantendo árvores, rochas grandes, cactos, cristais e ruínas.
   */
  limparPequenosEExtrasModoVoo(): void {
    for (let i = 0; i < this.meshesPequenos.length; i++) {
      const m = this.meshesPequenos[i];
      this.grupo.remove(m);
      if (m.userData.geoPropria) {
        m.geometry.dispose();
      }
      m.dispose();
    }
    this.meshesPequenos = [];

    const grandesRestantes: THREE.InstancedMesh[] = [];
    for (let i = 0; i < this.meshesGrandes.length; i++) {
      const m = this.meshesGrandes[i];
      if (m.userData?.ehExtraArvore) {
        this.grupo.remove(m);
        m.dispose();
      } else {
        grandesRestantes.push(m);
      }
    }
    this.meshesGrandes = grandesRestantes;
    delete this.grupo.userData.extrasPorArvoreKey;
  }

  /**
   * Remove e libera da memória props pequenos e frutas/mel de árvores de um grupo de chunk,
   * retornando quantas geometrias próprias (disposables) foram liberadas.
   */
  static removerPequenosEExtrasDeGrupo(
    grupo: THREE.Group,
    disposables?: THREE.BufferGeometry[],
  ): number {
    let geometriasLiberadas = 0;
    for (let i = grupo.children.length - 1; i >= 0; i--) {
      const obj = grupo.children[i];
      if (!(obj instanceof THREE.InstancedMesh)) continue;
      if (!obj.userData?.ehPequeno && !obj.userData?.ehExtraArvore) continue;
      grupo.remove(obj);
      if (obj.userData.geoPropria) {
        if (disposables) {
          const idx = disposables.indexOf(obj.geometry);
          if (idx >= 0) {
            const ult = disposables.pop()!;
            if (idx < disposables.length) disposables[idx] = ult;
            geometriasLiberadas++;
          }
        }
        obj.geometry.dispose();
      }
      obj.dispose();
    }
    delete grupo.userData.extrasPorArvoreKey;
    return geometriasLiberadas;
  }

  ocultarInstanciasEmZonas(
    zonas: readonly ZonaExclusaoConstrucao[],
    grupoAlvo: THREE.Object3D = this.grupo,
    offsetX = 0,
    offsetZ = 0,
  ): number {
    if (zonas.length === 0) return 0;
    let ocultados = 0;
    grupoAlvo.traverse((obj) => {
      if (!(obj instanceof THREE.InstancedMesh)) return;
      if (!obj.userData?.propTipo && !obj.userData?.ehExtraArvore && !obj.userData?.ehProxyDistante) return;
      let alterado = false;
      for (let i = 0; i < obj.count; i++) {
        obj.getMatrixAt(i, _matTmpProp);
        const e = _matTmpProp.elements;
        if (e[0] === 0 && e[5] === 0 && e[10] === 0) continue;
        const sx = e[12] + offsetX;
        const sz = e[14] + offsetZ;
        if (pontoEmZonasConstrucao(zonas, sx, sz)) {
          obj.setMatrixAt(i, _matZeroProp);
          alterado = true;
          ocultados++;
        }
      }
      if (alterado) {
        obj.instanceMatrix.needsUpdate = true;
      }
    });
    return ocultados;
  }

  carregarLotes(
    lotes: LotePropInstancias[],
    projetarSombras: boolean,
    modoVoo = false,
  ): void {
    this.limpar();

    for (const lote of lotes) {
      if (lote.quantidade === 0) continue;
      const mod = this.modelos[lote.tipo];
      if (!mod) continue;
      if (modoVoo && mod.ehPequeno) continue;

      const dados = lote.dados;
      const qtd = lote.quantidade;

      const ehArvore = TIPOS_ARVORE_EXATA.has(lote.tipo);
      const criarInst = (geoBase: THREE.BufferGeometry, mat: THREE.Material, aplicarCor: boolean, ehFolia: boolean) => {
        const geo = ehFolia ? geoBase.clone() : geoBase;
        if (ehFolia) {
          const ventos = new Float32Array(qtd);
          for (let i = 0; i < qtd; i++) ventos[i] = dados[i * 9 + 8];
          geo.setAttribute('aVento', new THREE.InstancedBufferAttribute(ventos, 1));
        }

        const im = new THREE.InstancedMesh(geo, mat, qtd);
        im.userData.propTipo = lote.tipo;
        im.userData.ehPequeno = mod.ehPequeno;
        im.userData.geoPropria = ehFolia;
        for (let i = 0; i < qtd; i++) {
          const o = i * 9;
          _dummy.position.set(dados[o], dados[o + 1], dados[o + 2]);
          _dummy.rotation.set(0, dados[o + 4], 0);
          if (ehArvore) {
            // Trava o diâmetro XZ do tronco hexagonal em exatamente 1.0 tile; varia apenas altura (6–10 blocos)
            _dummy.scale.set(1.0, dados[o + 3], 1.0);
          } else {
            _dummy.scale.setScalar(dados[o + 3]);
          }
          _dummy.updateMatrix();
          im.setMatrixAt(i, _dummy.matrix);

          if (aplicarCor) {
            _instCor.setRGB(dados[o + 5], dados[o + 6], dados[o + 7], THREE.SRGBColorSpace);
            im.setColorAt(i, _instCor);
          } else {
            im.setColorAt(i, _branco);
          }
        }
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.computeBoundingSphere();
        im.castShadow = projetarSombras && !mod.ehPequeno;
        im.receiveShadow = true;

        this.grupo.add(im);
        if (mod.ehPequeno) this.meshesPequenos.push(im);
        else this.meshesGrandes.push(im);
        if (mod.ehCristal) this.meshesCristal.push(im);
        return im;
      };

      if (mod.rigido) {
        const imRigido = criarInst(
          mod.rigido,
          mod.ehCristal ? this.matCristal : mod.ehFruta ? this.matFruta : ehArvore ? this.matRigidoArvore : TIPOS_PROP_ROCHA.has(lote.tipo) ? this.matRocha : this.matRigido,
          Boolean(mod.tingirRigido),
          false,
        );
        if (TIPOS_ROCHA_RACHAVEL.has(lote.tipo)) {
          imRigido.userData.ehBaseRachadura = true;
        }
      }
      if (mod.minerio) {
        criarInst(mod.minerio, this.matMinerio, false, false);
      }
      if (mod.cristalSombrio) {
        const imCristal = criarInst(mod.cristalSombrio, this.matCristalSombrio, false, false);
        this.meshesCristal.push(imCristal);
      }
      if (mod.amora) {
        criarInst(mod.amora, this.matAmora, false, false);
      }
      if (mod.arbustoFolha) {
        criarInst(mod.arbustoFolha, this.matArbustoFolha, false, false);
      }
      if (mod.folhagem) {
        criarInst(mod.folhagem, this.matFolhagem, true, true);
      } else if (mod.sprite && mod.spriteMat) {
        criarInst(mod.sprite, mod.spriteMat, true, false);
      }
    }
    if (!modoVoo) {
      this.anexarExtrasArvores(lotes, this.grupo, projetarSombras, true);
    }
  }

  private anexarExtrasArvores(
    lotes: LotePropInstancias[],
    grupoAlvo: THREE.Object3D,
    projetarSombras: boolean,
    registrarEmGrandes: boolean,
  ): void {
    const buffers: Record<ExtraVisualArvore, number[]> = {
      noz: [],
      maca_silvestre: [],
      coco: [],
      mel_silvestre: [],
    };
    const chavesPorExtra: Record<ExtraVisualArvore, string[]> = {
      noz: [],
      maca_silvestre: [],
      coco: [],
      mel_silvestre: [],
    };

    for (const lote of lotes) {
      if (lote.quantidade === 0 || !TIPOS_ARVORE_EXATA.has(lote.tipo)) continue;
      if (lote.tipo === 'bambu' || lote.tipo === 'tronco') continue;
      const dados = lote.dados;
      for (let i = 0; i < lote.quantidade; i++) {
        const o = i * 9;
        const gx = dados[o];
        const py = dados[o + 1];
        const gz = dados[o + 2];
        const escY = dados[o + 3];
        const rotY = dados[o + 4];
        const extras = obterExtrasVisuaisArvore(lote.tipo, gx, gz);
        if (extras.length === 0) continue;
        const key = `${lote.tipo}:${Math.round(gx * 10)}_${Math.round(gz * 10)}`;
        const cosR = Math.cos(rotY);
        const sinR = Math.sin(rotY);
        for (const extra of extras) {
          const [lx, ly, lz] = obterOffsetLocalExtraArvore(lote.tipo, extra);
          const wx = gx + lx * cosR + lz * sinR;
          const wz = gz - lx * sinR + lz * cosR;
          const wy = py + ly * escY;
          buffers[extra].push(wx, wy, wz, rotY);
          chavesPorExtra[extra].push(key);
        }
      }
    }

    const extrasPorArvoreKey = new Map<string, Array<{ mesh: THREE.InstancedMesh; index: number }>>();
    for (const extra of ['noz', 'maca_silvestre', 'coco', 'mel_silvestre'] as const) {
      const buf = buffers[extra];
      const qtd = buf.length / 4;
      if (qtd === 0) continue;
      const im = new THREE.InstancedMesh(this.modelosExtrasArvore[extra], this.matRigido, qtd);
      im.userData.ehExtraArvore = true;
      im.userData.extraTipo = extra;
      im.userData.categoriaProp = 'recurso_pequeno';
      im.userData.ehProxyDistante = false;
      im.userData.podeSombra = false;
      im.userData.geoCompartilhada = true;
      for (let i = 0; i < qtd; i++) {
        const o = i * 4;
        _dummy.position.set(buf[o], buf[o + 1], buf[o + 2]);
        _dummy.rotation.set(0, buf[o + 3], 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        im.setMatrixAt(i, _dummy.matrix);
        im.setColorAt(i, _branco);

        const k = chavesPorExtra[extra][i];
        let arr = extrasPorArvoreKey.get(k);
        if (!arr) {
          arr = [];
          extrasPorArvoreKey.set(k, arr);
        }
        arr.push({ mesh: im, index: i });
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = false;
      im.receiveShadow = true;
      grupoAlvo.add(im);
      if (registrarEmGrandes) {
        this.meshesGrandes.push(im);
      }
    }
    void projetarSombras;
    grupoAlvo.userData.extrasPorArvoreKey = extrasPorArvoreKey;
  }

  /**
   * Anexa proxies estáticos ultra-leves (10–20 tris, sem vento, sem alphaTest, sem sombra)
   * agrupados em 2–5 InstancedMeshes compartilhados para árvores, rochas grandes e arbustos distantes.
   * NÃO define `userData.propTipo` para que `nodosColeta` nunca registre objetos distantes.
   */
  private anexarProxiesDistantes(
    lotes: LotePropInstancias[],
    grupoAlvo: THREE.Group,
    incluirArbustos: boolean,
  ): void {
    const troncos: number[] = [];
    const copasLargas: number[] = [];
    const copasConiferas: number[] = [];
    const rochas: number[] = [];
    const arbustos: number[] = [];

    for (const lote of lotes) {
      if (lote.quantidade === 0) continue;
      const mod = this.modelos[lote.tipo];
      if (!mod) continue;
      const cat = classificarCategoriaProp(lote.tipo);
      const dados = lote.dados;
      const qtd = lote.quantidade;

      if (cat === 'arvore') {
        const ehConifera = ehTipoArvoreConifera(lote.tipo);
        const semCopa = ehArvoreSemCopa(lote.tipo);
        const ehBambu = lote.tipo === 'bambu';
        const ehPalmeira = lote.tipo === 'palmeira';
        const ehLarga = lote.tipo === 'arvore_carvalho' || lote.tipo === 'baoba' || lote.tipo === 'arvore_salgueiro';

        let corTronco = _corTroncoPadrao;
        if (lote.tipo === 'betula') corTronco = _corTroncoBetula;
        else if (ehConifera) corTronco = _corTroncoPinheiro;
        else if (lote.tipo === 'arvore_sombria' || lote.tipo === 'arvore_sombria_cipo') corTronco = _corTroncoSombrio;
        else if (ehBambu) corTronco = _corTroncoBambu;

        for (let i = 0; i < qtd; i++) {
          const o = i * 9;
          const x = dados[o];
          const y = dados[o + 1];
          const z = dados[o + 2];
          const escY = dados[o + 3];
          const rotY = dados[o + 4];
          const r = dados[o + 5];
          const g = dados[o + 6];
          const b = dados[o + 7];

          const altTronco = (ehConifera ? 3.8 : ehPalmeira ? 6.4 : ehBambu ? 5.2 : semCopa ? 6.2 : 5.0) * escY;
          const raioTronco = ehBambu ? 0.36 : ehPalmeira ? 0.58 : 0.92;
          if (semCopa) {
            troncos.push(x, y, z, raioTronco, altTronco, rotY, r, g, b);
            continue;
          }
          troncos.push(x, y, z, raioTronco, altTronco, rotY, corTronco.r, corTronco.g, corTronco.b);

          if (ehConifera) {
            copasConiferas.push(x, y + 2.8 * escY, z, 1.05, escY * 1.05, rotY, r, g, b);
          } else if (ehPalmeira) {
            copasLargas.push(x, y + 6.5 * escY, z, 2.05, 0.95 * escY, rotY, r, g, b);
          } else if (ehBambu) {
            copasLargas.push(x, y + 5.4 * escY, z, 1.0, 1.15 * escY, rotY, r, g, b);
          } else if (ehLarga) {
            copasLargas.push(x, y + 5.95 * escY, z, 2.35, 1.75 * escY, rotY, r, g, b);
          } else {
            copasLargas.push(x, y + 5.85 * escY, z, 2.05, 1.65 * escY, rotY, r, g, b);
          }
        }
      } else if (cat === 'rocha_grande') {
        if (lote.tipo === 'cristal') continue;
        const ehCacto = lote.tipo === 'cacto';
        const ehRuina = lote.tipo === 'ruina';
        const ehGrande = lote.tipo === 'rocha_grande' || lote.tipo === 'mesa_rocha';
        const ehCristalSombrio = lote.tipo === 'cristal_sombrio';

        let corFixa: THREE.Color | null = null;
        if (ehCacto) corFixa = _corCactoProxy;
        else if (ehRuina) corFixa = _corRuinaProxy;
        else if (ehCristalSombrio) corFixa = _corCristalSombrioProxy;
        else if (lote.tipo === 'veio_carvao') corFixa = _corVeioCarvaoProxy;
        else if (lote.tipo === 'veio_cobre') corFixa = _corVeioCobreProxy;
        else if (lote.tipo === 'veio_ferro') corFixa = _corVeioFerroProxy;
        else if (lote.tipo === 'veio_prata') corFixa = _corVeioPrataProxy;
        else if (lote.tipo === 'veio_ouro') corFixa = _corVeioOuroProxy;
        else if (!mod.tingirRigido) corFixa = _corRochaCinza;

        for (let i = 0; i < qtd; i++) {
          const o = i * 9;
          const x = dados[o];
          const y = dados[o + 1];
          const z = dados[o + 2];
          const s = dados[o + 3];
          const rotY = dados[o + 4];
          const cr = corFixa ? corFixa.r : dados[o + 5];
          const cg = corFixa ? corFixa.g : dados[o + 6];
          const cb = corFixa ? corFixa.b : dados[o + 7];
          const sx = (ehCacto ? 0.28 : ehCristalSombrio ? 0.36 : ehRuina ? 0.65 : ehGrande ? 0.85 : 0.58) * s;
          const sy = (ehCacto ? 1.15 : ehCristalSombrio ? 0.95 : ehRuina ? 0.85 : ehGrande ? 0.68 : 0.45) * s;
          const sz = (ehCacto ? 0.28 : ehCristalSombrio ? 0.36 : ehRuina ? 0.55 : ehGrande ? 0.80 : 0.54) * s;
          rochas.push(x, y, z, sx, sy, sz, rotY, cr, cg, cb);
        }
      } else if (cat === 'arbusto' && incluirArbustos) {
        for (let i = 0; i < qtd; i++) {
          const o = i * 9;
          arbustos.push(
            dados[o],
            dados[o + 1],
            dados[o + 2],
            dados[o + 3],
            dados[o + 4],
            dados[o + 5],
            dados[o + 6],
            dados[o + 7],
          );
        }
      }
    }

    const montarProxyArvore = (
      geo: THREE.BufferGeometry,
      buf: number[],
      stride: number,
      categoria: 'arvore',
    ) => {
      const qtd = buf.length / stride;
      if (qtd === 0) return;
      const im = new THREE.InstancedMesh(geo, this.matDistanteEstatico, qtd);
      im.userData.ehProxyDistante = true;
      im.userData.categoriaProp = categoria;
      im.userData.ehPequeno = false;
      im.userData.podeSombra = false;
      im.userData.geoCompartilhada = true;
      for (let i = 0; i < qtd; i++) {
        const o = i * stride;
        _dummy.position.set(buf[o], buf[o + 1], buf[o + 2]);
        _dummy.rotation.set(0, buf[o + 5], 0);
        _dummy.scale.set(buf[o + 3], buf[o + 4], buf[o + 3]);
        _dummy.updateMatrix();
        im.setMatrixAt(i, _dummy.matrix);
        _instCor.setRGB(buf[o + 6], buf[o + 7], buf[o + 8], THREE.SRGBColorSpace);
        im.setColorAt(i, _instCor);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = false;
      im.receiveShadow = false;
      im.visible = false;
      grupoAlvo.add(im);
    };

    montarProxyArvore(this.geoProxyTronco, troncos, 9, 'arvore');
    montarProxyArvore(this.geoProxyCopaLarga, copasLargas, 9, 'arvore');
    montarProxyArvore(this.geoProxyCopaConifera, copasConiferas, 9, 'arvore');

    if (rochas.length > 0) {
      const qtd = rochas.length / 10;
      const im = new THREE.InstancedMesh(this.geoProxyRocha, this.matDistanteEstatico, qtd);
      im.userData.ehProxyDistante = true;
      im.userData.categoriaProp = 'rocha_grande';
      im.userData.ehPequeno = false;
      im.userData.podeSombra = false;
      im.userData.geoCompartilhada = true;
      for (let i = 0; i < qtd; i++) {
        const o = i * 10;
        _dummy.position.set(rochas[o], rochas[o + 1], rochas[o + 2]);
        _dummy.rotation.set(0, rochas[o + 6], 0);
        _dummy.scale.set(rochas[o + 3], rochas[o + 4], rochas[o + 5]);
        _dummy.updateMatrix();
        im.setMatrixAt(i, _dummy.matrix);
        _instCor.setRGB(rochas[o + 7], rochas[o + 8], rochas[o + 9], THREE.SRGBColorSpace);
        im.setColorAt(i, _instCor);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = false;
      im.receiveShadow = false;
      im.visible = false;
      grupoAlvo.add(im);
    }

    if (arbustos.length > 0) {
      const qtd = arbustos.length / 8;
      const im = new THREE.InstancedMesh(this.geoProxyArbusto, this.matDistanteEstatico, qtd);
      im.userData.ehProxyDistante = true;
      im.userData.categoriaProp = 'arbusto';
      im.userData.ehPequeno = true;
      im.userData.podeSombra = false;
      im.userData.geoCompartilhada = true;
      for (let i = 0; i < qtd; i++) {
        const o = i * 8;
        _dummy.position.set(arbustos[o], arbustos[o + 1], arbustos[o + 2]);
        _dummy.rotation.set(0, arbustos[o + 4], 0);
        _dummy.scale.setScalar(arbustos[o + 3] * 1.05);
        _dummy.updateMatrix();
        im.setMatrixAt(i, _dummy.matrix);
        _instCor.setRGB(arbustos[o + 5], arbustos[o + 6], arbustos[o + 7], THREE.SRGBColorSpace);
        im.setColorAt(i, _instCor);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = false;
      im.receiveShadow = false;
      im.visible = false;
      grupoAlvo.add(im);
    }
  }

  definirSombras(ativo: boolean): void {
    for (const m of this.meshesGrandes) {
      m.castShadow = ativo;
    }
    for (const m of this.meshesPequenos) {
      m.castShadow = false;
    }
  }

  /** Atualiza animação de vento, brilho noturno dos cristais e LOD por zoom da câmera. */
  atualizar(
    tempo: number,
    ventoX: number,
    ventoZ: number,
    fatorNoite: number,
    zoom: number,
    modoNormal: boolean,
    animar: boolean,
    camX = 0,
    camZ = 0,
    permitirPequenos = true,
  ): void {
    this.uniformsVento.uTempo.value = tempo;
    this.uniformsVento.uVentoDir.value.set(ventoX, ventoZ);
    this.uniformsVento.uVentoAtivo.value = animar ? 1 : 0;
    this.uniformsVento.uCamPos.value.set(camX, 0, camZ);

    // Cristais roxos brilham mais suavemente ao anoitecer e pulsam levemente
    this.matCristal.emissiveIntensity = 0.35 + fatorNoite * 1.15;
    this.matCristalSombrio.emissiveIntensity =
      (animar ? 0.65 + Math.sin(tempo * 1.5) * 0.22 : 0.7) + fatorNoite * 0.75;

    // LOD: no modo de depuração (2–8) ou zoom muito distante, oculta props
    const mostrarGrandes = modoNormal && zoom >= 0.12;
    const mostrarPequenos = permitirPequenos && modoNormal && zoom >= 0.56;
    if (!this.visInicializado || mostrarGrandes !== this.ultimoMostrarGrandes) {
      this.ultimoMostrarGrandes = mostrarGrandes;
      for (let i = 0; i < this.meshesGrandes.length; i++) {
        this.meshesGrandes[i].visible = mostrarGrandes;
      }
    }
    if (!this.visInicializado || mostrarPequenos !== this.ultimoMostrarPequenos) {
      this.ultimoMostrarPequenos = mostrarPequenos;
      for (let i = 0; i < this.meshesPequenos.length; i++) {
        this.meshesPequenos[i].visible = mostrarPequenos;
      }
    }
    this.visInicializado = true;
    // Mantém referência de cristais limpa se precisarmos de ajuste futuro
    void this.meshesCristal;
  }

  /**
   * Cria um grupo de InstancedMeshes para um único chunk em streaming,
   * reaproveitando exatamente os mesmos modelos, materiais e shaders de vento.
   * Ao descarregar o chunk, basta chamar `dispose()` nas geometrias do grupo.
   */
  criarGrupoPropsChunk(
    lotes: LotePropInstancias[],
    projetarSombras: boolean,
    modoVoo = false,
    modoDetalhe: 'completo' | 'distante' = 'completo',
  ): { grupo: THREE.Group; disposables: THREE.BufferGeometry[] } {
    const grupo = new THREE.Group();
    const disposables: THREE.BufferGeometry[] = [];
    if (modoDetalhe === 'distante') {
      this.anexarProxiesDistantes(lotes, grupo, false);
      return { grupo, disposables };
    }
    for (const lote of lotes) {
      if (lote.quantidade === 0) continue;
      const mod = this.modelos[lote.tipo];
      if (!mod) continue;
      if (modoVoo && mod.ehPequeno) continue;
      const dados = lote.dados;
      const qtd = lote.quantidade;
      const ehArvore = TIPOS_ARVORE_EXATA.has(lote.tipo);
      const categoriaProp = classificarCategoriaProp(lote.tipo);
      const podeSombra = !mod.ehPequeno && categoriaProp !== 'recurso_pequeno';

      const criarInst = (geoBase: THREE.BufferGeometry, mat: THREE.Material, aplicarCor: boolean, ehFolia: boolean) => {
        const geo = ehFolia ? geoBase.clone() : geoBase;
        if (ehFolia) {
          const ventos = new Float32Array(qtd);
          for (let i = 0; i < qtd; i++) ventos[i] = dados[i * 9 + 8];
          geo.setAttribute('aVento', new THREE.InstancedBufferAttribute(ventos, 1));
        }
        const im = new THREE.InstancedMesh(geo, mat, qtd);
        im.userData.propTipo = lote.tipo;
        im.userData.ehPequeno = mod.ehPequeno;
        im.userData.categoriaProp = categoriaProp;
        im.userData.ehProxyDistante = false;
        im.userData.podeSombra = podeSombra;
        im.userData.geoPropria = ehFolia;
        for (let i = 0; i < qtd; i++) {
          const o = i * 9;
          _dummy.position.set(dados[o], dados[o + 1], dados[o + 2]);
          _dummy.rotation.set(0, dados[o + 4], 0);
          if (ehArvore) _dummy.scale.set(1.0, dados[o + 3], 1.0);
          else _dummy.scale.setScalar(dados[o + 3]);
          _dummy.updateMatrix();
          im.setMatrixAt(i, _dummy.matrix);
          if (aplicarCor) {
            _instCor.setRGB(dados[o + 5], dados[o + 6], dados[o + 7], THREE.SRGBColorSpace);
            im.setColorAt(i, _instCor);
          } else {
            im.setColorAt(i, _branco);
          }
        }
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.computeBoundingSphere();
        im.castShadow = projetarSombras && podeSombra;
        im.receiveShadow = true;
        grupo.add(im);
        if (ehFolia) disposables.push(geo);
        return im;
      };

      if (mod.rigido) {
        const imRigido = criarInst(
          mod.rigido,
          mod.ehCristal ? this.matCristal : mod.ehFruta ? this.matFruta : ehArvore ? this.matRigidoArvore : TIPOS_PROP_ROCHA.has(lote.tipo) ? this.matRocha : this.matRigido,
          Boolean(mod.tingirRigido),
          false,
        );
        if (TIPOS_ROCHA_RACHAVEL.has(lote.tipo)) {
          imRigido.userData.ehBaseRachadura = true;
        }
      }
      if (mod.minerio) {
        criarInst(mod.minerio, this.matMinerio, false, false);
      }
      if (mod.cristalSombrio) {
        criarInst(mod.cristalSombrio, this.matCristalSombrio, false, false);
      }
      if (mod.amora) {
        criarInst(mod.amora, this.matAmora, false, false);
      }
      if (mod.arbustoFolha) {
        criarInst(mod.arbustoFolha, this.matArbustoFolha, false, false);
      }
      if (mod.folhagem) {
        criarInst(mod.folhagem, this.matFolhagem, true, true);
      }
      if (mod.sprite && mod.spriteMat) {
        criarInst(mod.sprite, mod.spriteMat, true, false);
      }
    }
    if (!modoVoo) {
      this.anexarExtrasArvores(lotes, grupo, projetarSombras, false);
    }
    this.anexarProxiesDistantes(lotes, grupo, !modoVoo);
    return { grupo, disposables };
  }

  dispose(): void {
    this.limpar();
    for (const geoExtra of Object.values(this.modelosExtrasArvore)) {
      geoExtra.dispose();
    }
    for (const mod of Object.values(this.modelos)) {
      mod.rigido?.dispose();
      mod.minerio?.dispose();
      mod.cristalSombrio?.dispose();
      mod.amora?.dispose();
      mod.arbustoFolha?.dispose();
      mod.folhagem?.dispose();
      mod.sprite?.dispose();
    }
    for (const m of this.spriteMats) m.dispose();
    for (const t of this.spriteTexs) t.dispose();
    this.matRigido.dispose();
    this.matMinerio.dispose();
    this.matAmora.dispose();
    this.matArbustoFolha.dispose();
    this.texArbustoFolha?.dispose();
    this.matRocha.dispose();
    this.texRocha?.dispose();
    this.matRigidoArvore.dispose();
    this.texCasca?.dispose();
    this.texFolhas?.dispose();
    this.matCristal.dispose();
    this.matCristalSombrio.dispose();
    this.texCristalSombrio?.dispose();
    this.matFruta.dispose();
    this.matFolhagem.dispose();
    this.matDistanteEstatico.dispose();
    this.geoProxyTronco.dispose();
    this.geoProxyCopaLarga.dispose();
    this.geoProxyCopaConifera.dispose();
    this.geoProxyRocha.dispose();
    this.geoProxyArbusto.dispose();
  }
}
