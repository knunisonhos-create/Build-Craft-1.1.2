/**
 * Shader GLSL de água animada (mar, rios, corredeiras, cachoeiras, lagoas, pântano e gelo)
 * e plano infinito de oceano para eliminar bordas quadradas no horizonte.
 *
 * Recursos: superfície azul limpa (sem brilho especular, reflexo esbranquiçado ou espuma),
 * gradiente suave por profundidade, ondas calmas no mar e textura de correnteza correndo
 * na direção exata do fluxo nos rios, corredeiras e cachoeiras.
 */

import * as THREE from 'three';
import { ALTURA_AGUA_MAR } from '../tipos';
import { mulberry32 } from '../gen/ruido';

/** Fração da superfície de cada tile de água coberta pela borda branca no lado em contato com a margem. */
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

export interface UniformsAgua {
  [uniform: string]: THREE.IUniform<unknown>;
  uTempo: THREE.IUniform<number>;
  uDirSol: THREE.IUniform<THREE.Vector3>;
  uDirVisao: THREE.IUniform<THREE.Vector3>;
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
}

const VERTEX_AGUA = /* glsl */ `
  attribute float aTipo;
  attribute float aProfundidade;
  attribute vec2 aFluxo;
  attribute float aEspuma;

  uniform float uTempo;
  uniform float uAnimar;

  varying vec3 vWorldPos;
  varying vec2 vLocalXZ;
  varying float vTipo;
  varying float vProf;
  varying vec2 vFluxo;
  varying float vEspuma;
  varying float vOnda;
  varying float vFogDepth;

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

  varying vec3 vWorldPos;
  varying vec2 vLocalXZ;
  varying float vTipo;
  varying float vProf;
  varying vec2 vFluxo;
  varying float vEspuma;
  varying float vOnda;
  varying float vFogDepth;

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

  void main() {
    float t = uTempo * uAnimar;
    vec2 uvMundo = vWorldPos.xz;
    float prof = clamp(vProf, 0.0, 1.0);

    // Paleta azul limpa por tipo de água e profundidade (espaço linear, transições suaves sem xadrez)
    vec3 corMarRaso = vec3(0.048, 0.220, 0.420);
    vec3 corMarMedio = vec3(0.022, 0.115, 0.270);
    vec3 corMarFundo = vec3(0.012, 0.060, 0.155);

    vec3 corRioRaso = vec3(0.044, 0.210, 0.415);
    vec3 corRioFundo = vec3(0.025, 0.128, 0.296);
    vec3 corCorredeira = vec3(0.062, 0.244, 0.466);

    // Lagoa alinhada à mesma família azul do rio para evitar remendos de cor diferente no mesmo canal
    vec3 corLagoaRasa = vec3(0.044, 0.208, 0.412);
    vec3 corLagoaFunda = vec3(0.025, 0.126, 0.292);

    vec3 corPantano = vec3(0.055, 0.120, 0.088);
    vec3 corGelo = vec3(0.46, 0.69, 0.85);

    vec3 corBase;
    float alpha = 0.92;

    if (vTipo < 0.5) {
      // Mar: gradiente contínuo suave de azul raso para azul profundo sem faixas direcionais repetitivas
      corBase = mix(corMarRaso, corMarMedio, smoothstep(0.04, 0.48, prof));
      corBase = mix(corBase, corMarFundo, smoothstep(0.48, 0.96, prof));
      alpha = mix(0.76, 0.98, smoothstep(0.03, 0.52, prof));

      vec2 uvOnda1 = vec2(uvMundo.x * 0.082 + uvMundo.y * 0.048, -uvMundo.x * 0.048 + uvMundo.y * 0.082);
      vec2 uvOnda2 = vec2(uvMundo.x * 0.145 - uvMundo.y * 0.095, uvMundo.x * 0.095 + uvMundo.y * 0.145);
      float m1 = noise(uvOnda1 + vec2(-t * 0.14, t * 0.09));
      float m2 = noise(uvOnda2 + vec2(t * 0.18, -t * 0.11) + vec2(19.4, -7.3));
      float ondaMar = m1 * 0.58 + m2 * 0.42;
      corBase *= mix(0.93, 1.09, ondaMar);
      corBase += vec3(0.004, 0.012, 0.024) * smoothstep(0.55, 0.88, ondaMar);
    } else if (vTipo < 2.5) {
      // Rio (1) e corredeira (2): advecção contínua na direção exata do fluxo (vFluxo) estilo Minecraft
      float fCorredeira = smoothstep(1.0, 2.0, vTipo);
      vec3 corRio = mix(corRioRaso, corRioFundo, smoothstep(0.14, 0.82, prof));
      corBase = mix(corRio, corCorredeira, fCorredeira);
      alpha = mix(mix(0.88, 0.94, prof), 0.95, fCorredeira);

      float magFluxo = length(vFluxo);
      vec2 dirFluxo = magFluxo > 0.01 ? (vFluxo / magFluxo) : vec2(0.7071, 0.7071);
      float velCiclo = mix(0.55, 1.25, fCorredeira);
      float fase0 = fract(t * velCiclo);
      float fase1 = fract(fase0 + 0.5);
      float pesoBlend = abs(fase0 * 2.0 - 1.0);

      vec2 uv0 = uvMundo - dirFluxo * (fase0 * 3.5);
      vec2 uv1 = uvMundo - dirFluxo * (fase1 * 3.5);
      vec4 texFlow0 = texture2D(uTexAgua, uv0 * 0.25);
      vec4 texFlow1 = texture2D(uTexAgua, uv1 * 0.25);
      vec4 texFlow = mix(texFlow0, texFlow1, pesoBlend);

      corBase = mix(corBase, texFlow.rgb * 1.15, 0.58);
    } else if (vTipo < 3.5) {
      // Lagoa e oásis: advecção suave em espaço de mundo alinhada ao fluxo local
      corBase = mix(corLagoaRasa, corLagoaFunda, smoothstep(0.14, 0.84, prof));
      alpha = mix(0.86, 0.94, prof);

      float magLago = length(vFluxo);
      vec2 dirLago = magLago > 0.02 ? (vFluxo / magLago) : vec2(0.7071, 0.7071);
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
      alpha = 0.90;
      float p1 = noise(uvMundo * 0.48 + vec2(t * 0.08, -t * 0.06));
      corBase *= mix(0.90, 1.10, p1);
    } else if (vTipo < 5.5) {
      // Água congelada / gelo sólido (sem textura de água líquida em movimento, com rachaduras e geada)
      vec3 corGeloProf = vec3(0.34, 0.56, 0.74);
      vec3 corGeada = vec3(0.76, 0.89, 0.96);
      float gBase = noise(uvMundo * 0.45);
      float gFino = noise(uvMundo * 1.9 + vec2(4.2, -7.1));
      corBase = mix(corGeloProf, corGelo, smoothstep(0.22, 0.78, gBase));
      // Rachaduras cristalinas finas e riscos de patinação no gelo
      float f1 = abs(sin((uvMundo.x * 0.95 + uvMundo.y * 0.42 + gBase * 1.6) * 2.4));
      float f2 = abs(sin((uvMundo.x * -0.58 + uvMundo.y * 1.12 + gFino * 1.3) * 2.1));
      float rachadura = smoothstep(0.065, 0.0, min(f1, f2)) * smoothstep(0.42, 0.72, gBase);
      float geadaBorda = smoothstep(0.62, 0.90, gFino) * 0.28;
      corBase = mix(corBase, corGeada, clamp(rachadura * 0.72 + geadaBorda, 0.0, 0.88));
      alpha = 0.96;
    } else if (vTipo < 6.5) {
      // Cachoeira vertical (6): cortina azul contínua com textura descendo ao longo de -Y
      corBase = mix(corRioRaso, corCorredeira, 0.68);
      alpha = 0.90;
      float along = -vWorldPos.y;
      float across = vWorldPos.x + vWorldPos.z;
      float vel = 3.2;
      vec2 uvQueda = vec2(across * 0.25, vWorldPos.y * 0.25 + t * 0.95);
      vec4 texQueda = texture2D(uTexAgua, uvQueda);
      corBase = mix(corBase, texQueda.rgb * 1.25, 0.55);
      float c1 = noise(vec2(along * 0.72 - t * vel, across * 3.0));
      float c2 = noise(vec2(along * 1.50 - t * vel * 1.38 + 7.3, across * 5.2 - 3.1));
      float queda = c1 * 0.62 + c2 * 0.38;
      corBase = mix(corBase, corBase * 0.72, smoothstep(0.45, 0.18, queda) * 0.48);
      corBase = mix(corBase, corBase * 1.42 + vec3(0.020, 0.068, 0.122), smoothstep(0.52, 0.76, queda) * 0.85);
    } else if (vTipo < 7.5) {
      // Face lateral de bloco de água 3D (7): volume translúcido calmo que acompanha o topo do bloco
      corBase = mix(corRioRaso, corRioFundo, smoothstep(0.12, 0.84, prof));
      alpha = mix(0.82, 0.92, prof);
      float along = -vWorldPos.y;
      float across = vWorldPos.x + vWorldPos.z;
      float fluxoLat = noise(vec2(along * 0.65 - t * 0.45, across * 1.8));
      float profVertical = smoothstep(0.0, 1.0, fract(vWorldPos.y * 0.5));
      corBase *= mix(0.84, 0.95, profVertical);
      corBase = mix(corBase, corBase * 1.18 + vec3(0.008, 0.026, 0.052), smoothstep(0.55, 0.84, fluxoLat) * 0.32);
    } else {
      // Lava vulcânica (8): magma incandescente fluindo lentamente com crosta basáltica escura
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
      alpha = 0.99;
    }

    // Textura contínua sem costuras em dupla escala rotacionada (somente água líquida; gelo sólido nunca ondula)
    if (vTipo < 0.5 || (vTipo >= 2.5 && vTipo < 4.5)) {
      vec2 uvTexA = uvMundo * 0.11 + vec2(t * 0.024, t * 0.016);
      vec2 uvRot = vec2(uvMundo.x * 0.80 - uvMundo.y * 0.60, uvMundo.x * 0.60 + uvMundo.y * 0.80);
      vec2 uvTexB = uvRot * 0.17 + vec2(-t * 0.018, t * 0.021);
      vec4 texAgua = (texture2D(uTexAgua, uvTexA) + texture2D(uTexAgua, uvTexB)) * 0.5;
      float pesoTex = (vTipo >= 3.5 && vTipo < 4.5) ? 0.14 : 0.22;
      corBase = mix(corBase, texAgua.rgb * 1.08, pesoTex);
    }

    // Transparência realista por profundidade (gelo sólido quase opaco; lava opaca)
    if (vTipo > 7.5) {
      alpha = 0.99;
    } else if (vTipo >= 4.5 && vTipo < 5.5) {
      alpha = 0.96;
    } else if (vTipo > 5.5) {
      alpha = 0.86;
    } else {
      alpha = mix(0.38, 0.66, prof);
    }

    // Borda branca de contato com a margem: exatamente 20% da superfície do tile apenas no lado encostado em terra
    // Máscara de 4 bits em vEspuma: Norte -Z (1), Sul +Z (2), Oeste -X (4), Leste +X (8)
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
      float faixaBranca = 1.0 - smoothstep(LARGURA_BORDA - 0.03, LARGURA_BORDA, distMargem);
      if (faixaBranca > 0.001) {
        float brilhoBorda = 0.90 + 0.10 * sin(t * 2.8 + uvMundo.x * 1.9 + uvMundo.y * 1.5);
        corBase = mix(corBase, vec3(0.95, 0.98, 1.0), faixaBranca * 0.94 * brilhoBorda);
        alpha = mix(alpha, 0.96, faixaBranca * 0.88);
      }
    }

    float lumCeu = dot(uCorCeu, vec3(0.2126, 0.7152, 0.0722));
    float fatorDia = smoothstep(0.06, 0.50, lumCeu);
    float nivelLuz = vTipo > 7.5 ? mix(0.92, 1.08, fatorDia) : mix(0.28, 1.0, fatorDia);

    // Iluminação direta leve (sem reflexos especulares/fresnel pesados no shader da água; lava é autoiluminada)
    float brilhoSuave = vTipo > 7.5 ? 0.0 : 0.06 * uBrilhoSol * fatorDia * max(vOnda, 0.0);
    vec3 corIluminada = corBase * nivelLuz + uCorSol * brilhoSuave;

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
} {
  const uniforms: UniformsAgua = {
    uTempo: { value: 0 },
    uAnimar: { value: 1 },
    uDirSol: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
    uDirVisao: { value: new THREE.Vector3(1, 1, 1).normalize() },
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
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX_AGUA,
    fragmentShader: FRAGMENT_AGUA,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  return { material, uniforms };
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
