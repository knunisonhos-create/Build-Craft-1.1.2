/**
 * Shader GLSL de água animada (mar, rios, corredeiras, cachoeiras, lagoas, pântano e gelo),
 * plano infinito de oceano e controlador de reflexo planar em resolução reduzida.
 *
 * Sistema híbrido de reflexo:
 *  - Base analítica (Fresnel + gradiente de céu/horizonte + nuvens + brilho suave do sol/lua),
 *    ativa mesmo em GPUs mais fracas ou quando o orçamento de FPS reduz passes extras.
 *  - Reflexo planar real da cena (terreno, nuvens, montanhas e árvores próximas) renderizado
 *    em RenderTarget de resolução reduzida com cadência controlada e desabilitação automática
 *    quando o FPS cai ou em software GL.
 */

import * as THREE from 'three';
import { ALTURA_AGUA_MAR, type QualidadeGrafica } from '../tipos';
import { mulberry32 } from '../gen/ruido';
import type { ConfigReflexoAgua } from './otimizacaoDinamicaLogica';

/** Fração da superfície de cada tile de água coberta pela borda de contato com a margem. */
export const LARGURA_BORDA_MARGEM_AGUA = 0.20;

export function criarTexturaAgua64(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const img = ctx.createImageData(size, size);
  const rand = mulberry32(888);
  const ruidoGrade = new Float32Array(size * size);
  for (let i = 0; i < ruidoGrade.length; i++) {
    ruidoGrade[i] = rand() - 0.5;
  }

  // Amostra suavizada e 100% periódica nas bordas (wrap toroidal sem qualquer costura ou faixa)
  const samplePeriodic = (x: number, y: number): number => {
    const x0 = ((x % size) + size) % size;
    const y0 = ((y % size) + size) % size;
    const x1 = (x0 + 1) % size;
    const y1 = (y0 + 1) % size;
    return (
      ruidoGrade[y0 * size + x0] * 0.4 +
      ruidoGrade[y0 * size + x1] * 0.2 +
      ruidoGrade[y1 * size + x0] * 0.2 +
      ruidoGrade[y1 * size + x1] * 0.2
    );
  };

  const twoPi = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    const v = (y / size) * twoPi;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * twoPi;
      // Harmônicos periódicos cruzados (contínuos em X e Y, sem gradiente linear nem faixas)
      const onda =
        Math.sin(u * 2 + Math.cos(v * 2) * 0.7) * 0.38 +
        Math.cos(v * 3 - u * 1 + 0.8) * 0.32 +
        Math.sin((u + v) * 4 + 1.3) * 0.18 +
        Math.cos((u - v) * 5 - 0.6) * 0.12;
      const micro = samplePeriodic(x, y) * 6.0;
      const ajuste = onda * 10.0 + micro;

      const idx = (y * size + x) * 4;
      img.data[idx] = Math.max(0, Math.min(255, Math.round(36 + ajuste * 0.55)));
      img.data[idx + 1] = Math.max(0, Math.min(255, Math.round(116 + ajuste * 0.85)));
      img.data[idx + 2] = Math.max(0, Math.min(255, Math.round(230 + ajuste * 0.95)));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function criarTexturaReflexoFallback(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export interface UniformsAgua {
  [uniform: string]: THREE.IUniform<unknown>;
  uTempo: THREE.IUniform<number>;
  uDirSol: THREE.IUniform<THREE.Vector3>;
  uDirVisao: THREE.IUniform<THREE.Vector3>;
  uCamPos: THREE.IUniform<THREE.Vector3>;
  uCorSol: THREE.IUniform<THREE.Color>;
  uCorCeu: THREE.IUniform<THREE.Color>;
  uCorNeblina: THREE.IUniform<THREE.Color>;
  uFogNear: THREE.IUniform<number>;
  uFogFar: THREE.IUniform<number>;
  uNeblinaDensidade: THREE.IUniform<number>;
  uTamanhoMapa: THREE.IUniform<number>;
  uUsarDebug: THREE.IUniform<number>;
  uMapaDebug: THREE.IUniform<THREE.DataTexture>;
  uBrilhoSol: THREE.IUniform<number>;
  uAnimar: THREE.IUniform<number>;
  uTexAgua: THREE.IUniform<THREE.Texture>;
  uTexReflexo: THREE.IUniform<THREE.Texture>;
  uMatrizReflexo: THREE.IUniform<THREE.Matrix4>;
  uForcaReflexoPlanar: THREE.IUniform<number>;
  uReflexoAtivo: THREE.IUniform<number>;
  uModoOrtho: THREE.IUniform<number>;
}

const VERTEX_AGUA = /* glsl */ `
  attribute float aTipo;
  attribute float aProfundidade;
  attribute vec2 aFluxo;
  attribute float aEspuma;

  uniform float uTempo;
  uniform float uAnimar;
  uniform mat4 uMatrizReflexo;

  varying vec3 vWorldPos;
  varying vec2 vLocalXZ;
  varying float vTipo;
  varying float vProf;
  varying vec2 vFluxo;
  varying float vEspuma;
  varying float vOnda;
  varying float vFogDepth;
  varying vec4 vCoordReflexo;

  void main() {
    vTipo = aTipo;
    vProf = aProfundidade;
    vFluxo = aFluxo;
    vEspuma = aEspuma;
    vLocalXZ = position.xz;

    vec3 pos = position;
    vec4 wp = modelMatrix * vec4(pos, 1.0);

    // Ondulação suave apenas no oceano; blocos de água 3D (rios, lagoas, laterais e cachoeiras) ficam nivelados sem frestas
    float t = uTempo * uAnimar;
    float ampMar = 0.028 * smoothstep(0.08, 0.35, aProfundidade) * (1.0 - smoothstep(0.84, 0.99, aProfundidade));
    float amp = (aTipo < 0.5) ? ampMar : 0.0;
    float onda1 = sin(wp.x * 0.28 + t * 0.95 + wp.z * 0.19);
    float onda2 = cos(wp.z * 0.34 - t * 0.78 + wp.x * 0.14);
    float h = (onda1 * 0.6 + onda2 * 0.4) * amp;
    pos.y += h;
    wp.y += h;

    vOnda = onda1 * 0.5 + onda2 * 0.5;
    vWorldPos = wp.xyz;
    vCoordReflexo = uMatrizReflexo * wp;

    vec4 mvPos = viewMatrix * wp;
    vFogDepth = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FRAGMENT_AGUA = /* glsl */ `
  uniform float uTempo;
  uniform float uAnimar;
  uniform vec3 uDirSol;
  uniform vec3 uDirVisao;
  uniform vec3 uCamPos;
  uniform vec3 uCorSol;
  uniform vec3 uCorCeu;
  uniform vec3 uCorNeblina;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uNeblinaDensidade;
  uniform float uTamanhoMapa;
  uniform float uUsarDebug;
  uniform sampler2D uMapaDebug;
  uniform float uBrilhoSol;
  uniform sampler2D uTexAgua;
  uniform sampler2D uTexReflexo;
  uniform float uForcaReflexoPlanar;
  uniform float uReflexoAtivo;
  uniform float uModoOrtho;

  varying vec3 vWorldPos;
  varying vec2 vLocalXZ;
  varying float vTipo;
  varying float vProf;
  varying vec2 vFluxo;
  varying float vEspuma;
  varying float vOnda;
  varying float vFogDepth;
  varying vec4 vCoordReflexo;

  const float NIVEL_MAR_AGUA = ${ALTURA_AGUA_MAR.toFixed(3)};

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float amostraCorrente(vec2 p, vec2 dir) {
    float a = noise(p * 0.62 + vec2(3.7, 9.1));
    float b = noise((p - dir * 0.46) * 0.62 + vec2(3.7, 9.1));
    float c = noise((p + dir * 0.46) * 0.62 + vec2(3.7, 9.1));
    float traco = a * 0.42 + b * 0.29 + c * 0.29;
    float d1 = noise(p * 1.38 + vec2(17.3, -5.8));
    float d2 = noise((p - dir * 0.24) * 1.38 + vec2(17.3, -5.8));
    float fino = (d1 + d2) * 0.5;
    return traco * 0.68 + fino * 0.32;
  }

  // Normal analítica suave de ondulação contínua para água líquida
  vec3 calcularNormalOnda(vec2 p, float t, vec2 fluxoDir, float escalaAmp, float velocidade) {
    float w1 = sin(p.x * 0.85 + p.y * 0.42 + t * (1.25 * velocidade));
    float w2 = cos(p.x * 0.48 - p.y * 0.92 - t * (1.02 * velocidade));
    float w3 = sin((p.x + p.y) * 1.65 - t * (1.72 * velocidade) + 1.4);
    float w4 = cos((p.x * 1.45 - p.y * 1.85) + t * (1.38 * velocidade));

    // Direciona parte da ondulação pelo fluxo em rios/corredeiras
    float pf = dot(p, fluxoDir);
    float wf = sin(pf * 2.2 - t * (2.6 * velocidade));

    float dx = (0.85 * cos(p.x * 0.85 + p.y * 0.42 + t * (1.25 * velocidade))
              - 0.48 * sin(p.x * 0.48 - p.y * 0.92 - t * (1.02 * velocidade)) * 0.72
              + 1.65 * cos((p.x + p.y) * 1.65 - t * (1.72 * velocidade) + 1.4) * 0.45
              - 1.45 * sin((p.x * 1.45 - p.y * 1.85) + t * (1.38 * velocidade)) * 0.32
              + fluxoDir.x * cos(pf * 2.2 - t * (2.6 * velocidade)) * 0.55) * escalaAmp;

    float dz = (0.42 * cos(p.x * 0.85 + p.y * 0.42 + t * (1.25 * velocidade))
              + 0.92 * sin(p.x * 0.48 - p.y * 0.92 - t * (1.02 * velocidade)) * 0.72
              + 1.65 * cos((p.x + p.y) * 1.65 - t * (1.72 * velocidade) + 1.4) * 0.45
              + 1.85 * sin((p.x * 1.45 - p.y * 1.85) + t * (1.38 * velocidade)) * 0.32
              + fluxoDir.y * cos(pf * 2.2 - t * (2.6 * velocidade)) * 0.55) * escalaAmp;

    // Micro-variação suave baseada em (w1..w4 + wf) evita ruído distante
    float atenuacaoDist = 1.0 - smoothstep(26.0, 210.0, vFogDepth) * 0.65;
    float damp = atenuacaoDist * (0.85 + 0.15 * clamp(w1 + w2 + w3 + w4 + wf, -1.0, 1.0));
    return normalize(vec3(-dx * damp, 1.0, -dz * damp));
  }

  void main() {
    float t = uTempo * uAnimar;
    vec2 uvMundo = vWorldPos.xz;
    float prof = clamp(vProf, 0.0, 1.0);

    // Paleta limpa em espaço linear por tipo de água e absorção por profundidade
    vec3 corMarRaso = vec3(0.056, 0.265, 0.445);
    vec3 corMarMedio = vec3(0.022, 0.125, 0.285);
    vec3 corMarFundo = vec3(0.010, 0.055, 0.145);

    vec3 corRioRaso = vec3(0.050, 0.245, 0.435);
    vec3 corRioFundo = vec3(0.024, 0.130, 0.295);
    vec3 corCorredeira = vec3(0.072, 0.275, 0.485);

    vec3 corLagoaRasa = vec3(0.048, 0.238, 0.425);
    vec3 corLagoaFunda = vec3(0.023, 0.124, 0.288);

    vec3 corPantano = vec3(0.048, 0.118, 0.082);
    vec3 corGelo = vec3(0.46, 0.69, 0.85);

    vec3 corBase;
    float alpha = 0.90;
    vec2 dirFluxoOnda = vec2(0.0);
    float ampOndaNormal = 0.048;
    float velOndaNormal = 0.92;

    if (vTipo < 0.5) {
      // Mar: gradiente contínuo suave de turquesa raso costeiro para azul profundo
      corBase = mix(corMarRaso, corMarMedio, smoothstep(0.03, 0.45, prof));
      corBase = mix(corBase, corMarFundo, smoothstep(0.45, 0.95, prof));

      vec2 uvOnda1 = vec2(uvMundo.x * 0.082 + uvMundo.y * 0.048, -uvMundo.x * 0.048 + uvMundo.y * 0.082);
      vec2 uvOnda2 = vec2(uvMundo.x * 0.145 - uvMundo.y * 0.095, uvMundo.x * 0.095 + uvMundo.y * 0.145);
      float m1 = noise(uvOnda1 + vec2(-t * 0.14, t * 0.09));
      float m2 = noise(uvOnda2 + vec2(t * 0.18, -t * 0.11) + vec2(19.4, -7.3));
      float ondaMar = m1 * 0.58 + m2 * 0.42;
      corBase *= mix(0.92, 1.10, ondaMar);
      corBase += vec3(0.005, 0.015, 0.028) * smoothstep(0.54, 0.88, ondaMar);
      ampOndaNormal = mix(0.032, 0.056, smoothstep(0.04, 0.40, prof));
    } else if (vTipo < 2.5) {
      // Rio (1) e corredeira (2): advecção contínua na direção do fluxo
      float fCorredeira = smoothstep(1.0, 2.0, vTipo);
      vec3 corRio = mix(corRioRaso, corRioFundo, smoothstep(0.12, 0.82, prof));
      corBase = mix(corRio, corCorredeira, fCorredeira);

      float magFluxo = length(vFluxo);
      vec2 dirFluxo = magFluxo > 0.01 ? (vFluxo / magFluxo) : vec2(0.7071, 0.7071);
      dirFluxoOnda = dirFluxo;
      ampOndaNormal = mix(0.050, 0.082, fCorredeira);
      velOndaNormal = mix(1.08, 1.65, fCorredeira);

      float velCiclo = mix(0.55, 1.25, fCorredeira);
      float fase0 = fract(t * velCiclo);
      float fase1 = fract(fase0 + 0.5);
      float pesoBlend = abs(fase0 * 2.0 - 1.0);

      vec2 uv0 = uvMundo - dirFluxo * (fase0 * 3.5);
      vec2 uv1 = uvMundo - dirFluxo * (fase1 * 3.5);
      vec4 texFlow0 = texture2D(uTexAgua, uv0 * 0.25);
      vec4 texFlow1 = texture2D(uTexAgua, uv1 * 0.25);
      vec4 texFlow = mix(texFlow0, texFlow1, pesoBlend);

      corBase = mix(corBase, texFlow.rgb * 1.12, 0.50);
    } else if (vTipo < 3.5) {
      // Lagoa e oásis
      corBase = mix(corLagoaRasa, corLagoaFunda, smoothstep(0.12, 0.84, prof));

      float magLago = length(vFluxo);
      vec2 dirLago = magLago > 0.02 ? (vFluxo / magLago) : vec2(0.7071, 0.7071);
      dirFluxoOnda = dirLago * 0.35;
      ampOndaNormal = 0.038;
      velOndaNormal = 0.78;

      float fase0 = fract(t * 0.22);
      float fase1 = fract(fase0 + 0.5);
      float pesoBlend = abs(fase0 * 2.0 - 1.0);
      vec2 uv0 = uvMundo - dirLago * (fase0 * 1.15);
      vec2 uv1 = uvMundo - dirLago * (fase1 * 1.15);
      float l0 = amostraCorrente(uv0 * 0.72, dirLago);
      float l1 = amostraCorrente(uv1 * 0.72, dirLago);
      float ganho = mix(1.0, 1.26, sin(pesoBlend * 3.14159265));
      float rippleLago = clamp(0.5 + (mix(l0, l1, pesoBlend) - 0.5) * ganho, 0.0, 1.0);
      corBase = mix(corBase, corBase * 0.86, smoothstep(0.45, 0.22, rippleLago) * 0.34);
      corBase = mix(corBase, corBase * 1.20 + vec3(0.008, 0.024, 0.048), smoothstep(0.55, 0.82, rippleLago) * 0.38);
    } else if (vTipo < 4.5) {
      // Pântano
      corBase = mix(corPantano, corPantano * 0.62, prof);
      float p1 = noise(uvMundo * 0.48 + vec2(t * 0.08, -t * 0.06));
      corBase *= mix(0.90, 1.10, p1);
      ampOndaNormal = 0.024;
      velOndaNormal = 0.55;
    } else if (vTipo < 5.5) {
      // Água congelada / gelo sólido
      vec3 corGeloProf = vec3(0.34, 0.56, 0.74);
      vec3 corGeada = vec3(0.76, 0.89, 0.96);
      float gBase = noise(uvMundo * 0.45);
      float gFino = noise(uvMundo * 1.9 + vec2(4.2, -7.1));
      corBase = mix(corGeloProf, corGelo, smoothstep(0.22, 0.78, gBase));
      float f1 = abs(sin((uvMundo.x * 0.95 + uvMundo.y * 0.42 + gBase * 1.6) * 2.4));
      float f2 = abs(sin((uvMundo.x * -0.58 + uvMundo.y * 1.12 + gFino * 1.3) * 2.1));
      float rachadura = smoothstep(0.065, 0.0, min(f1, f2)) * smoothstep(0.42, 0.72, gBase);
      float geadaBorda = smoothstep(0.62, 0.90, gFino) * 0.28;
      corBase = mix(corBase, corGeada, clamp(rachadura * 0.72 + geadaBorda, 0.0, 0.88));
      ampOndaNormal = 0.0;
    } else if (vTipo < 6.5) {
      // Cachoeira vertical (6)
      corBase = mix(corRioRaso, corCorredeira, 0.68);
      float along = -vWorldPos.y;
      float across = vWorldPos.x + vWorldPos.z;
      float vel = 3.2;
      vec2 uvQueda = vec2(across * 0.25, vWorldPos.y * 0.25 + t * 0.95);
      vec4 texQueda = texture2D(uTexAgua, uvQueda);
      corBase = mix(corBase, texQueda.rgb * 1.25, 0.52);
      float c1 = noise(vec2(along * 0.72 - t * vel, across * 3.0));
      float c2 = noise(vec2(along * 1.50 - t * vel * 1.38 + 7.3, across * 5.2 - 3.1));
      float queda = c1 * 0.62 + c2 * 0.38;
      corBase = mix(corBase, corBase * 0.72, smoothstep(0.45, 0.18, queda) * 0.48);
      corBase = mix(corBase, corBase * 1.42 + vec3(0.020, 0.068, 0.122), smoothstep(0.52, 0.76, queda) * 0.85);
      ampOndaNormal = 0.0;
    } else if (vTipo < 7.5) {
      // Face lateral de bloco de água 3D (7)
      corBase = mix(corRioRaso, corRioFundo, smoothstep(0.12, 0.84, prof));
      float along = -vWorldPos.y;
      float across = vWorldPos.x + vWorldPos.z;
      float fluxoLat = noise(vec2(along * 0.65 - t * 0.45, across * 1.8));
      float profVertical = smoothstep(0.0, 1.0, fract(vWorldPos.y * 0.5));
      corBase *= mix(0.84, 0.95, profVertical);
      corBase = mix(corBase, corBase * 1.18 + vec3(0.008, 0.026, 0.052), smoothstep(0.55, 0.84, fluxoLat) * 0.32);
      ampOndaNormal = 0.0;
    } else {
      // Lava vulcânica (8)
      float magLava = length(vFluxo);
      vec2 dirLava = magLava > 0.01 ? (vFluxo / magLava) : vec2(0.7071, 0.7071);
      vec2 uvLava = uvMundo - dirLava * (t * 0.42);
      float n1 = noise(uvLava * 0.55 + vec2(3.1, -7.4));
      float n2 = noise(uvLava * 1.25 - dirLava * (t * 0.25) + vec2(11.7, 5.2));
      float n3 = noise(vec2(uvMundo.x * 0.35 + n1 * 0.9, uvMundo.y * 0.35 - t * 0.14 + n2 * 0.6));
      float calor = clamp(n1 * 0.45 + n2 * 0.35 + n3 * 0.20, 0.0, 1.0);
      float crosta = smoothstep(0.30, 0.14, calor);
      float brasa = smoothstep(0.45, 0.86, calor);
      vec3 corCrosta = vec3(0.09, 0.022, 0.010);
      vec3 corMagma = vec3(0.95, 0.18, 0.012);
      vec3 corQuente = vec3(1.18, 0.72, 0.08);
      corBase = mix(corMagma, corQuente, brasa);
      corBase = mix(corBase, corCrosta, crosta * 0.82);
      ampOndaNormal = 0.0;
    }

    // Textura contínua sem costuras em dupla escala rotacionada (somente água líquida; gelo sólido nunca ondula)
    if (vTipo < 0.5 || (vTipo >= 2.5 && vTipo < 4.5)) {
      vec2 uvTexA = uvMundo * 0.11 + vec2(t * 0.024, t * 0.016);
      vec2 uvRot = vec2(uvMundo.x * 0.80 - uvMundo.y * 0.60, uvMundo.x * 0.60 + uvMundo.y * 0.80);
      vec2 uvTexB = uvRot * 0.17 + vec2(-t * 0.018, t * 0.021);
      vec4 texAgua = (texture2D(uTexAgua, uvTexA) + texture2D(uTexAgua, uvTexB)) * 0.5;
      float pesoTex = (vTipo >= 3.5 && vTipo < 4.5) ? 0.12 : 0.18;
      corBase = mix(corBase, texAgua.rgb * 1.06, pesoTex);
    }

    // Transparência gradual entre água rasa cristalina e água profunda
    if (vTipo > 7.5) {
      alpha = 0.99;
    } else if (vTipo >= 4.5 && vTipo < 5.5) {
      alpha = 0.96;
    } else if (vTipo > 5.5) {
      alpha = 0.86;
    } else {
      alpha = mix(0.32, 0.84, smoothstep(0.02, 0.76, prof));
    }

    // Borda de contato com a margem orgânica e suave (preserva máscara cardinal e largura 0.20)
    // Máscara de 4 bits em vEspuma: Norte -Z (1), Sul +Z (2), Oeste -X (4), Leste +X (8)
    float fatorEspuma = 0.0;
    if (vTipo < 4.5 && vEspuma > 0.5) {
      float mMask = floor(vEspuma + 0.5);
      float mL = step(8.0, mMask); mMask -= mL * 8.0;
      float mO = step(4.0, mMask); mMask -= mO * 4.0;
      float mS = step(2.0, mMask); mMask -= mS * 2.0;
      float mN = step(1.0, mMask);

      vec2 tUV = fract(vLocalXZ);
      float distMargem = 1.0;
      if (mN > 0.5) distMargem = min(distMargem, tUV.y);
      if (mS > 0.5) distMargem = min(distMargem, 1.0 - tUV.y);
      if (mO > 0.5) distMargem = min(distMargem, tUV.x);
      if (mL > 0.5) distMargem = min(distMargem, 1.0 - tUV.x);

      const float LARGURA_BORDA = ${LARGURA_BORDA_MARGEM_AGUA.toFixed(2)};
      float ondaBorda = sin(t * 1.9 + uvMundo.x * 1.45 + uvMundo.y * 1.25) * 0.028;
      float faixaBranca = 1.0 - smoothstep(max(0.02, LARGURA_BORDA - 0.06 + ondaBorda), LARGURA_BORDA + ondaBorda * 0.5, distMargem);
      if (faixaBranca > 0.001) {
        float espumaRuido = noise(uvMundo * 4.2 + vec2(t * 0.42, -t * 0.34));
        float espumaFina = smoothstep(0.24, 0.84, espumaRuido + faixaBranca * 0.38);
        fatorEspuma = faixaBranca * mix(0.26, 0.78, espumaFina);
        vec3 corEspuma = mix(vec3(0.76, 0.90, 0.96), vec3(0.95, 0.98, 1.0), espumaFina);
        corBase = mix(corBase, corEspuma, fatorEspuma * 0.76);
        alpha = mix(alpha, 0.88, fatorEspuma * 0.55);
      }
    }

    float lumCeu = dot(uCorCeu, vec3(0.2126, 0.7152, 0.0722));
    float fatorDia = smoothstep(0.05, 0.48, lumCeu);
    float nivelLuz = vTipo > 7.5 ? mix(0.92, 1.08, fatorDia) : mix(0.30, 1.0, fatorDia);

    vec3 corIluminada = corBase * nivelLuz;

    // Reflexo híbrido Fresnel (analítico + planar da cena quando disponível), sem brilho plástico metálico
    if (uReflexoAtivo > 0.5 && vTipo < 7.5) {
      vec3 dirV = uModoOrtho > 0.5 ? normalize(uDirVisao) : normalize(uCamPos - vWorldPos);
      vec3 normalAgua = vec3(0.0, 1.0, 0.0);
      if (ampOndaNormal > 0.001) {
        normalAgua = calcularNormalOnda(uvMundo, t, dirFluxoOnda, ampOndaNormal, velOndaNormal);
      }

      float ndotv = clamp(dot(normalAgua, dirV), 0.02, 1.0);
      float fresnel = (vTipo >= 4.5 && vTipo < 5.5)
        ? (0.04 + 0.34 * pow(1.0 - ndotv, 3.6))
        : (0.025 + 0.88 * pow(1.0 - ndotv, 4.1));

      // Reduz levemente reflexo exatamente na espuma espessa da margem e na água ultra-rasa
      float mascaraRefl = (vTipo < 4.5)
        ? smoothstep(0.015, 0.14, prof) * (1.0 - fatorEspuma * 0.72)
        : 0.48;
      // Superfícies verticais (cachoeira e lateral 3D) recebem brilho suave apenas da direção de visão
      if (vTipo >= 5.5) {
        mascaraRefl *= 0.25;
      }

      // Reflexo analítico contínuo: horizonte, céu, nuvens suaves e reflexo solar/lunar
      vec3 vecRefl = reflect(-dirV, normalAgua);
      float ry = clamp(vecRefl.y, 0.0, 1.0);
      vec3 corHorizonte = mix(uCorNeblina, uCorCeu * 0.92 + uCorSol * 0.10, 0.38);
      vec3 corReflCeu = mix(corHorizonte, uCorCeu * 1.10, pow(ry, 0.55));

      float nuvemRefl = noise(vecRefl.xz / (ry + 0.24) * 0.82 + vec2(t * 0.026, -t * 0.018));
      float bandaNuvem = smoothstep(0.55, 0.84, nuvemRefl) * smoothstep(0.04, 0.36, ry);
      vec3 corNuvemRefl = mix(vec3(0.24, 0.28, 0.38), vec3(0.95, 0.97, 1.0) * (0.65 + 0.35 * uCorSol), fatorDia);
      corReflCeu = mix(corReflCeu, corNuvemRefl, bandaNuvem * 0.34);

      // Reflexo planar real da cena (apenas para planos horizontais ao nível do mar)
      vec3 corReflFinal = corReflCeu;
      float pertoNivelMar = 1.0 - smoothstep(0.22, 0.52, abs(vWorldPos.y - NIVEL_MAR_AGUA));
      if (uForcaReflexoPlanar > 0.01 && vTipo < 4.5 && vCoordReflexo.w > 0.001 && pertoNivelMar > 0.01) {
        vec2 uvProj = vCoordReflexo.xy / vCoordReflexo.w;
        float distorcao = mix(0.036, 0.010, smoothstep(10.0, 150.0, vFogDepth));
        vec2 uvDistorcida = uvProj + normalAgua.xz * distorcao;
        // Fade suave perto das bordas da tela para evitar cortes ao distorcer pelas ondas
        float bordaX = smoothstep(0.0, 0.06, uvDistorcida.x) * (1.0 - smoothstep(0.94, 1.0, uvDistorcida.x));
        float bordaY = smoothstep(0.0, 0.06, uvDistorcida.y) * (1.0 - smoothstep(0.94, 1.0, uvDistorcida.y));
        float distFade = 1.0 - smoothstep(160.0, 310.0, vFogDepth);
        float pesoPlanar = uForcaReflexoPlanar * pertoNivelMar * bordaX * bordaY * distFade;
        if (pesoPlanar > 0.01) {
          vec3 reflCena = texture2D(uTexReflexo, clamp(uvDistorcida, vec2(0.003), vec2(0.997))).rgb;
          // Mistura suave preservando brilho natural do céu no horizonte
          corReflFinal = mix(corReflCeu, reflCena, pesoPlanar * 0.86);
        }
      }

      // Pântano tem reflexo mais escuro e turvo; água limpa reflete até ~68% em ângulo rasante
      float forcaPantano = (vTipo >= 3.5 && vTipo < 4.5) ? 0.52 : 1.0;
      float pesoFresnel = clamp(fresnel * mascaraRefl * forcaPantano, 0.0, 0.72);
      corIluminada = mix(corIluminada, corReflFinal, pesoFresnel);

      // Reflexo especular solar suave e natural (sem aparência plástica)
      vec3 dirSolNorm = normalize(uDirSol);
      vec3 meiaVia = normalize(dirSolNorm + dirV);
      float ndoth = max(dot(normalAgua, meiaVia), 0.0);
      float expoente = (vTipo >= 4.5 && vTipo < 5.5) ? 96.0 : mix(52.0, 128.0, 1.0 - prof * 0.5);
      float brilhoEspec = pow(ndoth, expoente) * 0.44 * uBrilhoSol * fatorDia * mascaraRefl * forcaPantano;
      corIluminada += uCorSol * brilhoEspec;

      // Aumenta levemente opacidade em ângulo rasante como na água física (Fresnel)
      if (vTipo < 4.5) {
        alpha = clamp(mix(alpha, 0.94, pesoFresnel * 0.56), alpha, 0.96);
      }
    } else if (vTipo <= 7.5) {
      float brilhoSuave = 0.06 * uBrilhoSol * fatorDia * max(vOnda, 0.0);
      corIluminada += uCorSol * brilhoSuave;
    }

    // Nos modos de depuração (2–8), aplica a cor do mapa de dados estendendo suavemente o oceano externo
    if (uUsarDebug > 0.5) {
      vec2 uvDebug = clamp((uvMundo + uTamanhoMapa * 0.5) / uTamanhoMapa, 0.0, 1.0);
      vec3 dbg = pow(texture2D(uMapaDebug, uvDebug).rgb, vec3(2.2));
      corIluminada = mix(dbg, corIluminada, 0.10);
      alpha = 0.97;
    }

    // Neblina atmosférica linear adaptada ao modo da câmera (ortográfica ou primeira pessoa)
    float fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
    corIluminada = mix(corIluminada, uCorNeblina, fogFactor);

    gl_FragColor = vec4(corIluminada, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function criarMaterialAgua(mapaDebug: THREE.DataTexture, tamanhoMapa: number): {
  material: THREE.ShaderMaterial;
  uniforms: UniformsAgua;
  texFallback: THREE.DataTexture;
} {
  const texFallback = criarTexturaReflexoFallback();
  const uniforms: UniformsAgua = {
    uTempo: { value: 0 },
    uAnimar: { value: 1 },
    uDirSol: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
    uDirVisao: { value: new THREE.Vector3(1, 1, 1).normalize() },
    uCamPos: { value: new THREE.Vector3(0, 20, 0) },
    uCorSol: { value: new THREE.Color('#fff1d6') },
    uCorCeu: { value: new THREE.Color('#8ecae6') },
    uCorNeblina: { value: new THREE.Color('#193a56') },
    uFogNear: { value: 1900.0 },
    uFogFar: { value: 4200.0 },
    uNeblinaDensidade: { value: 0.00055 },
    uTamanhoMapa: { value: tamanhoMapa },
    uUsarDebug: { value: 0 },
    uMapaDebug: { value: mapaDebug },
    uBrilhoSol: { value: 0.95 },
    uTexAgua: { value: criarTexturaAgua64() },
    uTexReflexo: { value: texFallback },
    uMatrizReflexo: { value: new THREE.Matrix4() },
    uForcaReflexoPlanar: { value: 0 },
    uReflexoAtivo: { value: 1 },
    uModoOrtho: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX_AGUA,
    fragmentShader: FRAGMENT_AGUA,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  return { material, uniforms, texFallback };
}

/**
 * Controlador dedicado de reflexo planar em RenderTarget reduzido com reutilização total
 * de câmera, matrizes e buffers (zero alocações por frame) e plano de recorte oblíquo.
 */
export class ControladorReflexoAguaPlanar {
  private rt: THREE.WebGLRenderTarget | null = null;
  private rtLargura = 0;
  private rtAltura = 0;
  private readonly camReflexo = new THREE.PerspectiveCamera();
  private readonly matrizBias = new THREE.Matrix4().set(
    0.5, 0.0, 0.0, 0.5,
    0.0, 0.5, 0.0, 0.5,
    0.0, 0.0, 0.5, 0.5,
    0.0, 0.0, 0.0, 1.0,
  );
  private readonly normalPlano = new THREE.Vector3(0, 1, 0);
  private readonly pontoPlano = new THREE.Vector3(0, ALTURA_AGUA_MAR, 0);
  private readonly planoMundo = new THREE.Plane();
  private readonly planoCam = new THREE.Plane();
  private readonly posTemp = new THREE.Vector3();
  private readonly dirTemp = new THREE.Vector3();
  private readonly targetTemp = new THREE.Vector3();
  private readonly upTemp = new THREE.Vector3();
  private readonly qTemp = new THREE.Vector4();
  private readonly ultCamPos = new THREE.Vector3(Number.NaN, Number.NaN, Number.NaN);
  private readonly ultCamDir = new THREE.Vector3(Number.NaN, Number.NaN, Number.NaN);
  private ultimaAtualizacaoMs = -1;
  private ultimaHora = -1;
  private ultimaQualidade: QualidadeGrafica = 'media';
  private ultimoModoPlanar = false;
  private readonly visScratch: boolean[] = [];

  private garantirRenderTarget(largura: number, altura: number): THREE.WebGLRenderTarget {
    if (this.rt && this.rtLargura === largura && this.rtAltura === altura) {
      return this.rt;
    }
    this.rt?.dispose();
    this.rt = new THREE.WebGLRenderTarget(largura, altura, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      stencilBuffer: false,
      generateMipmaps: false,
    });
    this.rt.texture.name = 'AguaReflexoPlanarRT';
    this.rtLargura = largura;
    this.rtAltura = altura;
    return this.rt;
  }

  obterResolucaoAtual(): string {
    return this.rt ? `${this.rtLargura}x${this.rtAltura}` : '0x0';
  }

  /**
   * Atualiza os uniforms de reflexo e, quando dentro da cadência configurada e acima do mar,
   * renderiza a cena refletida no RenderTarget reduzido.
   */
  atualizar(params: {
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    uniforms: UniformsAgua;
    texFallback: THREE.DataTexture;
    cfg: ConfigReflexoAgua;
    qualidade: QualidadeGrafica;
    viewportLargura: number;
    viewportAltura: number;
    agoraMs: number;
    hora: number;
    ocultarDuranteReflexo: THREE.Object3D[];
    nivelAgua?: number;
  }): boolean {
    const {
      renderer,
      scene,
      camera,
      uniforms,
      texFallback,
      cfg,
      qualidade,
      viewportLargura,
      viewportAltura,
      agoraMs,
      hora,
      ocultarDuranteReflexo,
      nivelAgua = ALTURA_AGUA_MAR,
    } = params;

    if (cfg.modo === 'desligado') {
      uniforms.uReflexoAtivo.value = 0;
      uniforms.uForcaReflexoPlanar.value = 0;
      uniforms.uTexReflexo.value = texFallback;
      this.ultimoModoPlanar = false;
      return false;
    }

    uniforms.uReflexoAtivo.value = 1;

    // Sem reflexo planar se estiver abaixo do nível do mar ou em modo analítico ('ceu')
    if (cfg.modo !== 'planar' || camera.position.y <= nivelAgua + 0.08) {
      uniforms.uForcaReflexoPlanar.value = 0;
      uniforms.uTexReflexo.value = texFallback;
      if (this.ultimoModoPlanar && cfg.modo !== 'planar') {
        this.liberarRenderTarget();
      }
      this.ultimoModoPlanar = false;
      return false;
    }

    const alvoW = Math.max(128, Math.min(960, Math.round(viewportLargura * cfg.escalaResolucao)));
    const alvoH = Math.max(72, Math.min(540, Math.round(viewportAltura * cfg.escalaResolucao)));
    const rt = this.garantirRenderTarget(alvoW, alvoH);

    // Verifica se precisa atualizar matriz e/ou re-renderizar o target
    camera.updateMatrixWorld();
    camera.getWorldDirection(this.dirTemp);

    const distMoveSq = this.ultCamPos.distanceToSquared(camera.position);
    const dirDiffSq = this.ultCamDir.distanceToSquared(this.dirTemp);
    const horaDiff = Math.abs(hora - this.ultimaHora);
    const mudouQual = qualidade !== this.ultimaQualidade || !this.ultimoModoPlanar;
    const decorrido = agoraMs - this.ultimaAtualizacaoMs;

    // Sempre atualiza a câmera/matriz de projeção quando a câmera se move para manter alinhamento em tempo real
    this.posTemp.copy(camera.position);
    this.posTemp.y = 2 * nivelAgua - this.posTemp.y;

    this.targetTemp.copy(camera.position).add(this.dirTemp);
    this.targetTemp.y = 2 * nivelAgua - this.targetTemp.y;

    this.upTemp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    this.upTemp.y = -this.upTemp.y;

    this.camReflexo.fov = camera.fov;
    this.camReflexo.aspect = camera.aspect;
    this.camReflexo.near = camera.near;
    this.camReflexo.far = Math.min(camera.far * 0.58, cfg.farMax);
    this.camReflexo.position.copy(this.posTemp);
    this.camReflexo.up.copy(this.upTemp);
    this.camReflexo.lookAt(this.targetTemp);
    this.camReflexo.updateProjectionMatrix();
    this.camReflexo.updateMatrixWorld(true);

    // Calcula matriz de amostragem antes do recorte oblíquo
    uniforms.uMatrizReflexo.value
      .copy(this.matrizBias)
      .multiply(this.camReflexo.projectionMatrix)
      .multiply(this.camReflexo.matrixWorldInverse);
    uniforms.uTexReflexo.value = rt.texture;
    uniforms.uForcaReflexoPlanar.value = cfg.intensidadePlanar;

    const precisaRender =
      this.ultimaAtualizacaoMs < 0 ||
      mudouQual ||
      decorrido >= cfg.intervaloMs ||
      (distMoveSq > 0.04 && decorrido >= cfg.intervaloMs * 0.65) ||
      (dirDiffSq > 0.0025 && decorrido >= cfg.intervaloMs * 0.65) ||
      horaDiff > 0.02;

    if (!precisaRender) {
      this.ultimoModoPlanar = true;
      return false;
    }

    // Recorte oblíquo do near-plane no plano da água (sem recompilar shaders)
    this.pontoPlano.set(0, nivelAgua - 0.03, 0);
    this.planoMundo.setFromNormalAndCoplanarPoint(this.normalPlano, this.pontoPlano);
    this.planoCam.copy(this.planoMundo).applyMatrix4(this.camReflexo.matrixWorldInverse);
    const pm = this.camReflexo.projectionMatrix.elements;
    const cx = this.planoCam.normal.x;
    const cy = this.planoCam.normal.y;
    const cz = this.planoCam.normal.z;
    const cw = this.planoCam.constant;
    this.qTemp.set(
      (Math.sign(cx) + pm[8]) / pm[0],
      (Math.sign(cy) + pm[9]) / pm[5],
      -1.0,
      (1.0 + pm[10]) / pm[14],
    );
    const dot = cx * this.qTemp.x + cy * this.qTemp.y + cz * this.qTemp.z + cw * this.qTemp.w;
    if (dot > 0.0005) {
      const inv = 2.0 / dot;
      pm[2] = cx * inv;
      pm[6] = cy * inv;
      pm[10] = cz * inv + 1.0;
      pm[14] = cw * inv;
    }

    // Oculta objetos supérfluos durante o passe de reflexo (sem alocação de arrays)
    const qtdOcultar = ocultarDuranteReflexo.length;
    for (let i = 0; i < qtdOcultar; i++) {
      const obj = ocultarDuranteReflexo[i];
      this.visScratch[i] = obj.visible;
      obj.visible = false;
    }

    const rtAnterior = renderer.getRenderTarget();
    const shadowAutoAnterior = renderer.shadowMap.autoUpdate;
    const shadowEnabledAnterior = renderer.shadowMap.enabled;
    const xrAnterior = renderer.xr.enabled;
    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false;

    try {
      renderer.setRenderTarget(rt);
      renderer.state.buffers.depth.setMask(true);
      renderer.clear(true, true, false);
      renderer.render(scene, this.camReflexo);
    } finally {
      renderer.setRenderTarget(rtAnterior);
      renderer.shadowMap.autoUpdate = shadowAutoAnterior;
      renderer.shadowMap.enabled = shadowEnabledAnterior;
      renderer.xr.enabled = xrAnterior;
      for (let i = 0; i < qtdOcultar; i++) {
        ocultarDuranteReflexo[i].visible = this.visScratch[i];
      }
    }

    this.ultimaAtualizacaoMs = agoraMs;
    this.ultCamPos.copy(camera.position);
    this.ultCamDir.copy(this.dirTemp);
    this.ultimaHora = hora;
    this.ultimaQualidade = qualidade;
    this.ultimoModoPlanar = true;
    return true;
  }

  liberarRenderTarget(): void {
    this.rt?.dispose();
    this.rt = null;
    this.rtLargura = 0;
    this.rtAltura = 0;
    this.ultimaAtualizacaoMs = -1;
    this.ultimoModoPlanar = false;
  }

  dispose(): void {
    this.liberarRenderTarget();
  }
}

/**
 * Cria 4 faixas de oceano profundo ao redor dos limites do mapa (sem sobrepor o centro)
 * para que a ilha pareça cercada por um mar infinito sem bordas quadradas flutuando.
 */
export function criarOceanoInfinito(
  tamanhoMapa: number,
  material: THREE.ShaderMaterial,
): THREE.Mesh {
  const metade = tamanhoMapa * 0.5;
  const alcance = 2400;
  const ext = metade + alcance;

  const pos: number[] = [];
  const tipos: number[] = [];
  const profs: number[] = [];
  const fluxos: number[] = [];
  const espumas: number[] = [];
  const idx: number[] = [];
  let vc = 0;

  const addQuad = (x0: number, z0: number, x1: number, z1: number) => {
    const y = ALTURA_AGUA_MAR;
    pos.push(x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0);
    tipos.push(0, 0, 0, 0);
    profs.push(1, 1, 1, 1);
    fluxos.push(0, 0, 0, 0, 0, 0, 0, 0);
    espumas.push(0, 0, 0, 0);
    idx.push(vc, vc + 1, vc + 2, vc, vc + 2, vc + 3);
    vc += 4;
  };

  // Norte, Sul, Oeste, Leste (deixando o quadrado [-metade, +metade] livre)
  addQuad(-ext, -ext, ext, -metade);
  addQuad(-ext, metade, ext, ext);
  addQuad(-ext, -metade, -metade, metade);
  addQuad(metade, -metade, ext, metade);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('aTipo', new THREE.BufferAttribute(new Float32Array(tipos), 1));
  geo.setAttribute('aProfundidade', new THREE.BufferAttribute(new Float32Array(profs), 1));
  geo.setAttribute('aFluxo', new THREE.BufferAttribute(new Float32Array(fluxos), 2));
  geo.setAttribute('aEspuma', new THREE.BufferAttribute(new Float32Array(espumas), 1));
  geo.setIndex(idx);
  geo.computeBoundingSphere();

  const mesh = new THREE.Mesh(geo, material);
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  return mesh;
}
