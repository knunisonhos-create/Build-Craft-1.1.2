/**
 * Gerenciador de nodos coletáveis no mundo (árvores, grandes rochas, veios de carvão/cobre/ferro,
 * moitas e arbustos com espinhos) sobre os InstancedMeshes gerados por chunk.
 *
 * Regras estritas:
 * - Todos os nodos coletáveis (árvores, rochas, minérios, moitas, cogumelos, ervas e juncos) não reaparecem após coletados.
 * - Persistência via conjunto serializável (esgotados) no save do mundo.
 */

import * as THREE from 'three';
import type { LotePropInstancias, TipoProp } from '../tipos';
import { obterInfoNodoColeta } from '../jogo/recursosForjasLogica';
import {
  adicionarOuSubstituirZonas,
  pontoEmZonasConstrucao,
  removerZonaPorId,
  type ZonaExclusaoConstrucao,
} from '../jogo/zonasExclusaoConstrucao';

export interface NodoColetaAtivo {
  id: string;
  chaveChunk: string;
  tipo: TipoProp;
  x: number;
  y: number;
  z: number;
  raio: number;
  altura: number;
  vida: number;
  vidaMax: number;
  esgotado: boolean;
  /** true enquanto a animação de golpe fatal termina antes de sumir e entregar os drops. */
  quebrando?: boolean;
  indiceInstancia: number;
  meshes: THREE.InstancedMesh[];
  matrizesOriginais: THREE.Matrix4[];
  meshBaseRachadura?: THREE.InstancedMesh;
  matrizBaseRachadura?: THREE.Matrix4;
  /** Instâncias visuais extras da árvore (frutas/nozes/cocos/colmeia) vinculadas a este nodo. */
  extrasInstancias?: Array<{ mesh: THREE.InstancedMesh; index: number; matrizOriginal: THREE.Matrix4 }>;
  offsetX: number;
  offsetZ: number;
}

const _matZero = new THREE.Matrix4().makeScale(0, 0, 0);

export function criarIdNodo(tipo: TipoProp, x: number, z: number): string {
  return `${tipo}:${Math.round(x * 10)}_${Math.round(z * 10)}`;
}

function dimensoesHitboxNodo(tipo: TipoProp, escala: number): { raio: number; altura: number } {
  const info = obterInfoNodoColeta(tipo);
  if (info?.categoria === 'pedra_mao') {
    return { raio: 0.45 * escala, altura: 0.4 * escala };
  }
  if (info?.categoria === 'erva_medicinal') {
    return { raio: 0.48 * escala, altura: 0.6 * escala };
  }
  if (info?.categoria === 'junco') {
    return { raio: 0.5 * escala, altura: 0.85 * escala };
  }
  if (info?.categoria === 'cogumelo') {
    return { raio: 0.55 * escala, altura: 0.6 * escala };
  }
  if (
    info?.categoria === 'moita' ||
    info?.categoria === 'moita_frutas' ||
    info?.categoria === 'moita_espinhos'
  ) {
    return { raio: 0.72 * escala, altura: 0.95 * escala };
  }
  if (
    tipo === 'pedra_grande' ||
    tipo === 'rocha_grande' ||
    tipo === 'mesa_rocha' ||
    tipo === 'veio_carvao' ||
    tipo === 'veio_cobre' ||
    tipo === 'veio_ferro' ||
    tipo === 'veio_prata' ||
    tipo === 'veio_ouro' ||
    tipo === 'veio_minerio'
  ) {
    return { raio: 0.78 * escala, altura: 1.05 * escala };
  }
  if (tipo === 'cristal_sombrio') {
    return { raio: 0.98 * escala, altura: 1.65 * escala };
  }
  if (tipo === 'tronco') {
    return { raio: 0.56 * escala, altura: 0.5 * escala };
  }
  // Árvores
  return { raio: 0.68, altura: 3.8 };
}

/**
 * Desenha uma linha pixelada grossa (estilo pixel-art) sobre canvas transparente 32×32,
 * criando a segunda camada visual de rachaduras progressivas (níveis 1, 2 e 3).
 */
function desenharTracoRachadura(
  ctx: CanvasRenderingContext2D,
  pts: Array<[number, number]>,
  espessura: number,
  corBorda: string,
  corMiolo: string,
): void {
  const trazar = (cor: string, esp: number, dx = 0, dy = 0) => {
    ctx.fillStyle = cor;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[i + 1];
      const passos = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let p = 0; p <= passos; p++) {
        const px = Math.round(x0 + ((x1 - x0) * p) / passos) + dx;
        const py = Math.round(y0 + ((y1 - y0) * p) / passos) + dy;
        ctx.fillRect(px, py, esp, esp);
      }
    }
  };
  trazar(corBorda, espessura, 1, 1);
  trazar(corMiolo, espessura, 0, 0);
}

function criarTexturasEMateriaisRachadura(): {
  texturas: THREE.CanvasTexture[];
  materiais: THREE.MeshStandardMaterial[];
} {
  if (typeof document === 'undefined') {
    return { texturas: [], materiais: [] };
  }

  const caminhosNivel1: Array<Array<[number, number]>> = [
    [[14, 6], [15, 11], [13, 16], [16, 21]],
    [[15, 11], [19, 13], [21, 12]],
  ];
  const caminhosNivel2: Array<Array<[number, number]>> = [
    ...caminhosNivel1,
    [[13, 16], [8, 18], [5, 15]],
    [[16, 21], [20, 24], [24, 23]],
    [[19, 13], [23, 9], [26, 10]],
    [[14, 6], [10, 4], [7, 7]],
  ];
  const caminhosNivel3: Array<Array<[number, number]>> = [
    ...caminhosNivel2,
    [[8, 18], [6, 24], [3, 27]],
    [[23, 9], [25, 4], [29, 2]],
    [[16, 21], [14, 27], [11, 30]],
    [[10, 4], [4, 2]],
    [[20, 24], [22, 29], [27, 29]],
    [[5, 15], [2, 13]],
    [[26, 10], [30, 14]],
  ];

  const definicoes = [
    { caminhos: caminhosNivel1, esp: 1, opacidade: 0.86 },
    { caminhos: caminhosNivel2, esp: 2, opacidade: 0.94 },
    { caminhos: caminhosNivel3, esp: 2, opacidade: 1.0 },
  ];

  const texturas: THREE.CanvasTexture[] = [];
  const materiais: THREE.MeshStandardMaterial[] = [];

  for (let i = 0; i < definicoes.length; i++) {
    const def = definicoes[i];
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 32, 32);
      for (const cam of def.caminhos) {
        desenharTracoRachadura(ctx, cam, def.esp, 'rgba(226, 232, 240, 0.45)', 'rgba(12, 14, 18, 0.96)');
      }
      // Miolo ainda mais escuro nas junções do nível 3
      if (i === 2) {
        ctx.fillStyle = '#07080b';
        ctx.fillRect(13, 15, 3, 3);
        ctx.fillRect(14, 10, 2, 2);
        ctx.fillRect(15, 20, 3, 3);
        ctx.fillRect(7, 17, 2, 2);
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    texturas.push(tex);

    const mat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: tex,
      transparent: true,
      opacity: def.opacidade,
      depthWrite: false,
      roughness: 1.0,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      flatShading: true,
    });
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPosRach;\nvarying vec3 vNormRach;')
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
          #include <begin_vertex>
          // Desloca levemente ao longo da normal para a camada de rachadura ficar sempre acima da pedra
          transformed += normalize(normal) * 0.018;
          vPosRach = position;
          vNormRach = normal;
          `,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPosRach;\nvarying vec3 vNormRach;')
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
          #ifdef USE_MAP
            vec3 nR = abs(normalize(vNormRach));
            float escR = 0.72;
            vec4 sampledDiffuseColor;
            // Projeção por eixo dominante mantém os pixels das rachaduras nítidos sem borramento
            if (nR.y >= nR.x && nR.y >= nR.z) {
              sampledDiffuseColor = texture2D(map, vPosRach.xz * escR + 0.5);
            } else if (nR.x >= nR.z) {
              sampledDiffuseColor = texture2D(map, vPosRach.zy * escR + 0.5);
            } else {
              sampledDiffuseColor = texture2D(map, vPosRach.xy * escR + 0.5);
            }
            if (sampledDiffuseColor.a < 0.15) discard;
            diffuseColor *= sampledDiffuseColor;
          #endif
          `,
        );
    };
    mat.customProgramCacheKey = () => `rocha-rachadura-triplanar-v1-lvl${i + 1}`;
    materiais.push(mat);
  }

  return { texturas, materiais };
}

/**
 * Gera 3 texturas e materiais progressivos (128×128 px, pixel art fina) de cortes laterais
 * em cor preta para troncos de árvores sendo lenhadas, seguindo as mesmas regras de
 * overlay lazy e 3 estágios das rachaduras em pedras.
 */
function criarTexturasEMateriaisCorteArvore(): {
  texturas: THREE.CanvasTexture[];
  materiais: THREE.MeshStandardMaterial[];
} {
  if (typeof document === 'undefined') {
    return { texturas: [], materiais: [] };
  }

  const TAM = 128;
  const texturas: THREE.CanvasTexture[] = [];
  const materiais: THREE.MeshStandardMaterial[] = [];

  // PRNG determinístico para lascas e serrilhado fino idêntico em qualquer sessão
  const hash = (a: number, b: number) => {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123;
    return s - Math.floor(s);
  };

  for (let i = 0; i < 3; i++) {
    const c = document.createElement('canvas');
    c.width = TAM;
    c.height = TAM;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, TAM, TAM);

      // Helper para desenhar uma rachadura/lasca fina em pixel art preta
      const desenharTracoFino = (
        pts: Array<[number, number]>,
        esp: number,
        cor: string,
      ) => {
        ctx.fillStyle = cor;
        for (let k = 0; k < pts.length - 1; k++) {
          const [x0, y0] = pts[k];
          const [x1, y1] = pts[k + 1];
          const passos = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
          for (let p = 0; p <= passos; p++) {
            const px = Math.round(x0 + ((x1 - x0) * p) / passos);
            const py = Math.round(y0 + ((y1 - y0) * p) / passos);
            if (px >= 0 && px < TAM && py >= 0 && py < TAM) {
              ctx.fillRect(px, py, esp, esp);
            }
          }
        }
      };

      // Helper para desenhar um corte lateral de machado afilado nas pontas, em preto puro
      const desenharCortePreto = (
        yCentro: number,
        xIni: number,
        largura: number,
        alturaMax: number,
        seed: number,
      ) => {
        for (let dx = 0; dx < largura; dx++) {
          const px = (xIni + dx + TAM) % TAM;
          const u = dx / Math.max(1, largura - 1);
          // Perfil em cunha (mais fundo no meio, fino nas extremidades)
          const perfil = Math.sin(u * Math.PI);
          const serrilhado = (hash(dx, seed) - 0.5) * 1.4;
          const altLocal = Math.max(1, Math.round(perfil * alturaMax + serrilhado * 0.45));
          const deslocY = Math.round((hash(dx + 19, seed) - 0.5) * 1.6);
          const yTop = Math.max(0, yCentro - Math.floor(altLocal / 2) + deslocY);

          // Borda cinza-preto sutil de 1 px para nitidez
          ctx.fillStyle = 'rgba(20, 20, 22, 0.72)';
          ctx.fillRect(px, Math.max(0, yTop - 1), 1, altLocal + 2);

          // Miolo preto sólido
          ctx.fillStyle = 'rgba(5, 5, 6, 0.98)';
          ctx.fillRect(px, yTop, 1, altLocal);

          // Centro absoluto em preto puro nos cortes mais fundos
          if (altLocal >= 3) {
            ctx.fillStyle = '#000000';
            ctx.fillRect(px, yTop + 1, 1, Math.max(1, altLocal - 2));
          }

          // Pequenas farpas/fissuras verticais saindo do corte
          if (perfil > 0.25 && hash(dx, seed + 7) > 0.84) {
            const comp = 2 + Math.floor(hash(dx, seed + 13) * 5);
            const cima = hash(dx, seed + 23) > 0.5;
            ctx.fillStyle = 'rgba(8, 8, 10, 0.92)';
            for (let f = 1; f <= comp; f++) {
              const fy = cima ? yTop - f : yTop + altLocal - 1 + f;
              if (fy >= 0 && fy < TAM) {
                ctx.fillRect(px, fy, 1, 1);
              }
            }
          }
        }
      };

      // Nível 1: marcas finas iniciais de machado em preto
      desenharCortePreto(62, 18, 36, 4, 1);
      desenharCortePreto(66, 82, 26, 3, 2);
      desenharTracoFino([[34, 60], [32, 54], [35, 49]], 1, 'rgba(6, 6, 8, 0.92)');
      desenharTracoFino([[42, 65], [44, 71]], 1, 'rgba(6, 6, 8, 0.92)');

      if (i >= 1) {
        // Nível 2: cortes pretos mais fundos, duplos e com fissuras ramificadas
        desenharCortePreto(61, 8, 56, 6, 3);
        desenharCortePreto(72, 24, 34, 4, 4);
        desenharCortePreto(64, 72, 42, 5, 5);
        desenharCortePreto(52, 90, 22, 3, 6);
        desenharTracoFino([[24, 59], [21, 50], [17, 45]], 1, 'rgba(4, 4, 5, 0.95)');
        desenharTracoFino([[50, 64], [52, 74], [49, 82]], 1, 'rgba(4, 4, 5, 0.95)');
        desenharTracoFino([[88, 61], [91, 53], [95, 47]], 1, 'rgba(4, 4, 5, 0.95)');
        desenharTracoFino([[104, 67], [106, 76]], 1, 'rgba(4, 4, 5, 0.95)');
      }

      if (i >= 2) {
        // Nível 3: talhos pretos profundos envolvendo todo o tronco com trincas finas
        desenharCortePreto(60, 0, 128, 9, 7);
        desenharCortePreto(46, 12, 46, 4, 8);
        desenharCortePreto(48, 70, 44, 4, 9);
        desenharCortePreto(78, 6, 48, 5, 10);
        desenharCortePreto(76, 64, 54, 5, 11);
        const trincasExtras: Array<Array<[number, number]>> = [
          [[14, 56], [11, 46], [14, 35]],
          [[28, 65], [30, 77], [26, 89]],
          [[46, 55], [44, 43], [48, 32]],
          [[60, 66], [58, 79], [62, 92]],
          [[78, 56], [81, 44], [77, 33]],
          [[96, 65], [99, 78], [94, 90]],
          [[114, 57], [117, 46], [112, 37]],
        ];
        for (const tr of trincasExtras) {
          desenharTracoFino(tr, 1, 'rgba(0, 0, 0, 0.98)');
        }
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    texturas.push(tex);

    const opacidade = i === 0 ? 0.92 : i === 1 ? 0.97 : 1.0;
    const mat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: tex,
      transparent: true,
      opacity: opacidade,
      depthWrite: false,
      roughness: 1.0,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      flatShading: true,
    });
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPosCorte;\nvarying vec3 vNormCorte;')
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
          #include <begin_vertex>
          // Desloca levemente ao longo da normal para o corte lateral ficar acima da casca do tronco
          transformed += normalize(normal) * 0.02;
          vPosCorte = position;
          vNormCorte = normal;
          `,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPosCorte;\nvarying vec3 vNormCorte;')
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
          #ifdef USE_MAP
            vec3 nC = abs(normalize(vNormCorte));
            // Apenas laterais do tronco na altura do golpe de machado
            if (nC.y > 0.55 || vPosCorte.y < 0.42 || vPosCorte.y > 2.40 || dot(vPosCorte.xz, vPosCorte.xz) > 0.82) discard;
            // Projeção cilíndrica envolve todas as faces hexagonais sem esticar os pixels
            float angC = atan(vPosCorte.z, vPosCorte.x);
            float uC = fract(angC / 6.2831853 + 0.5);
            float vC = (vPosCorte.y - 0.50) / 1.85;
            vec4 sampledDiffuseColor = texture2D(map, vec2(uC, vC));
            if (sampledDiffuseColor.a < 0.15) discard;
            diffuseColor *= sampledDiffuseColor;
          #endif
          `,
        );
    };
    mat.customProgramCacheKey = () => `arvore-corte-lateral-v2-lvl${i + 1}`;
    materiais.push(mat);
  }

  return { texturas, materiais };
}

const TAM_CELULA_NODOS = 16;

function chaveCelulaNodos(x: number, z: number): number {
  return (Math.floor(x / TAM_CELULA_NODOS) + 32768) * 65536 + (Math.floor(z / TAM_CELULA_NODOS) + 32768);
}

export class GerenciadorNodosColeta {
  readonly grupoRachaduras = new THREE.Group();
  private readonly porId = new Map<string, NodoColetaAtivo>();
  private readonly porCelula = new Map<number, NodoColetaAtivo[]>();
  private readonly porChunk = new Map<string, NodoColetaAtivo[]>();
  /** IDs de nodos permanentemente esgotados. */
  private readonly esgotadosPermanentes = new Set<string>();
  /** Áreas ocupadas por construções onde nodos não devem permanecer nem surgir. */
  private readonly areasBloqueadas: ZonaExclusaoConstrucao[] = [];
  /** Áreas (ex.: cidades muradas) onde Cristal Sombrio nunca pode existir. */
  private readonly zonasSemCristais: Array<{ id: string; x: number; z: number; raio: number }> = [];
  /** Overlays de rachadura criados apenas para rochas já danificadas. */
  private readonly overlaysRachadura = new Map<string, THREE.Mesh>();
  private readonly texturasRachadura: THREE.CanvasTexture[];
  private readonly materiaisRachadura: THREE.MeshStandardMaterial[];
  private readonly texturasCorteArvore: THREE.CanvasTexture[];
  private readonly materiaisCorteArvore: THREE.MeshStandardMaterial[];
  private readonly cristaisSombriosAtivos = new Map<string, { x: number; y: number; z: number; raio: number }>();
  private cristaisSombriosCache: Array<{ x: number; y: number; z: number; raio: number }> = [];
  private cristaisSombriosSujo = false;

  private inserirNaGrade(nodo: NodoColetaAtivo): void {
    const ch = chaveCelulaNodos(nodo.x, nodo.z);
    let lista = this.porCelula.get(ch);
    if (!lista) {
      lista = [];
      this.porCelula.set(ch, lista);
    }
    lista.push(nodo);
  }

  private removerDaGrade(nodo: NodoColetaAtivo): void {
    const ch = chaveCelulaNodos(nodo.x, nodo.z);
    const lista = this.porCelula.get(ch);
    if (!lista) return;
    const idx = lista.indexOf(nodo);
    if (idx >= 0) {
      const ult = lista.pop()!;
      if (idx < lista.length) lista[idx] = ult;
      if (lista.length === 0) this.porCelula.delete(ch);
    }
  }

  constructor() {
    const recursos = criarTexturasEMateriaisRachadura();
    this.texturasRachadura = recursos.texturas;
    this.materiaisRachadura = recursos.materiais;
    const cortes = criarTexturasEMateriaisCorteArvore();
    this.texturasCorteArvore = cortes.texturas;
    this.materiaisCorteArvore = cortes.materiais;
  }

  private removerRachadura(id: string): void {
    const ov = this.overlaysRachadura.get(id);
    if (!ov) return;
    this.grupoRachaduras.remove(ov);
    this.overlaysRachadura.delete(id);
  }

  private atualizarRachadura(nodo: NodoColetaAtivo): void {
    const info = obterInfoNodoColeta(nodo.tipo);
    const ehArvore = info?.categoria === 'arvore' || info?.categoria === 'arvore_nobre';
    const listaMats = ehArvore ? this.materiaisCorteArvore : this.materiaisRachadura;
    if (
      listaMats.length < 3 ||
      !nodo.meshBaseRachadura ||
      !nodo.matrizBaseRachadura ||
      nodo.esgotado ||
      nodo.vida >= nodo.vidaMax
    ) {
      this.removerRachadura(nodo.id);
      return;
    }

    const ratio = nodo.vida / Math.max(1, nodo.vidaMax);
    const nivelIdx = ratio > 0.66 ? 0 : ratio > 0.33 ? 1 : 2;
    const matNivel = listaMats[nivelIdx];

    let ov = this.overlaysRachadura.get(nodo.id);
    if (!ov) {
      ov = new THREE.Mesh(nodo.meshBaseRachadura.geometry, matNivel);
      ov.matrixAutoUpdate = false;
      ov.castShadow = false;
      ov.receiveShadow = true;
      ov.renderOrder = 2;
      ov.matrix.copy(nodo.matrizBaseRachadura);
      // Aplica o deslocamento do chunk em streaming (se houver)
      if (nodo.offsetX !== 0 || nodo.offsetZ !== 0) {
        ov.matrix.elements[12] += nodo.offsetX;
        ov.matrix.elements[14] += nodo.offsetZ;
      }
      ov.matrixWorldNeedsUpdate = true;
      this.grupoRachaduras.add(ov);
      this.overlaysRachadura.set(nodo.id, ov);
    } else if (ov.material !== matNivel) {
      ov.material = matNivel;
    }
  }

  private ocultarNodo(nodo: NodoColetaAtivo): void {
    nodo.esgotado = true;
    nodo.quebrando = false;
    if (nodo.tipo === 'cristal_sombrio' && this.cristaisSombriosAtivos.delete(nodo.id)) {
      this.cristaisSombriosSujo = true;
    }
    this.removerRachadura(nodo.id);
    for (let i = 0; i < nodo.meshes.length; i++) {
      const m = nodo.meshes[i];
      m.setMatrixAt(nodo.indiceInstancia, _matZero);
      m.instanceMatrix.needsUpdate = true;
    }
    if (nodo.extrasInstancias) {
      for (const ex of nodo.extrasInstancias) {
        ex.mesh.setMatrixAt(ex.index, _matZero);
        ex.mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  registrarZonasBloqueadas(zonas: readonly ZonaExclusaoConstrucao[]): number {
    if (zonas.length === 0) return 0;
    adicionarOuSubstituirZonas(this.areasBloqueadas, zonas);
    let removidos = 0;
    const visitadas = new Set<number>();
    for (let z = 0; z < zonas.length; z++) {
      const zona = zonas[z];
      const cx0 = Math.floor((zona.minX - 1) / TAM_CELULA_NODOS);
      const cx1 = Math.floor((zona.maxX + 1) / TAM_CELULA_NODOS);
      const cz0 = Math.floor((zona.minZ - 1) / TAM_CELULA_NODOS);
      const cz1 = Math.floor((zona.maxZ + 1) / TAM_CELULA_NODOS);
      for (let cz = cz0; cz <= cz1; cz++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const ch = (cx + 32768) * 65536 + (cz + 32768);
          if (visitadas.has(ch)) continue;
          visitadas.add(ch);
          const lista = this.porCelula.get(ch);
          if (!lista) continue;
          for (let i = 0; i < lista.length; i++) {
            const nodo = lista[i];
            if (pontoEmZonasConstrucao(zonas, nodo.x, nodo.z)) {
              if (!nodo.esgotado) {
                this.ocultarNodo(nodo);
                removidos++;
              } else {
                this.removerRachadura(nodo.id);
              }
            }
          }
        }
      }
    }
    return removidos;
  }

  removerZonaBloqueada(id: string): boolean {
    return removerZonaPorId(this.areasBloqueadas, id);
  }

  private estaEmZonaSemCristal(x: number, z: number): boolean {
    for (let i = 0; i < this.zonasSemCristais.length; i++) {
      const zc = this.zonasSemCristais[i];
      const dx = x - zc.x;
      const dz = z - zc.z;
      if (dx * dx + dz * dz <= zc.raio * zc.raio) return true;
    }
    return false;
  }

  /** Impede e remove qualquer Cristal Sombrio dentro de um círculo (ex.: perímetro de cidade murada). */
  registrarZonaSemCristais(id: string, x: number, z: number, raio: number): number {
    const idx = this.zonasSemCristais.findIndex((zc) => zc.id === id);
    if (idx >= 0) {
      this.zonasSemCristais[idx] = { id, x, z, raio };
    } else {
      this.zonasSemCristais.push({ id, x, z, raio });
    }
    let removidos = 0;
    for (const [nid] of Array.from(this.cristaisSombriosAtivos.entries())) {
      const nodo = this.porId.get(nid);
      if (!nodo) continue;
      const dx = nodo.x - x;
      const dz = nodo.z - z;
      if (dx * dx + dz * dz <= raio * raio) {
        this.ocultarNodo(nodo);
        removidos++;
      }
    }
    return removidos;
  }

  resetarAreasBloqueadas(): void {
    this.areasBloqueadas.length = 0;
    this.zonasSemCristais.length = 0;
  }

  registrarChunk(
    chaveChunk: string,
    lotes: LotePropInstancias[],
    grupoProps: THREE.Object3D,
    _horaTotalAtual = 0,
    offsetX = 0,
    offsetZ = 0,
  ): void {
    this.removerChunk(chaveChunk);

    const meshesPorTipo = new Map<TipoProp, THREE.InstancedMesh[]>();
    grupoProps.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh && obj.userData?.propTipo) {
        const t = obj.userData.propTipo as TipoProp;
        let arr = meshesPorTipo.get(t);
        if (!arr) {
          arr = [];
          meshesPorTipo.set(t, arr);
        }
        arr.push(obj);
      }
    });

    const extrasPorArvoreKey = grupoProps.userData?.extrasPorArvoreKey as
      | Map<string, Array<{ mesh: THREE.InstancedMesh; index: number }>>
      | undefined;

    const listaChunk: NodoColetaAtivo[] = [];
    for (const lote of lotes) {
      const info = obterInfoNodoColeta(lote.tipo);
      if (!info) continue;
      const meshes = meshesPorTipo.get(lote.tipo);
      if (!meshes || meshes.length === 0) continue;

      const idxBaseRachadura = meshes.findIndex((m) => Boolean(m.userData?.ehBaseRachadura));
      const meshBaseRachadura = idxBaseRachadura >= 0 ? meshes[idxBaseRachadura] : undefined;

      const dados = lote.dados;
      for (let i = 0; i < lote.quantidade; i++) {
        const o = i * 9;
        const gx = dados[o];
        const y = dados[o + 1];
        const gz = dados[o + 2];
        const x = gx + offsetX;
        const z = gz + offsetZ;
        const esc = dados[o + 3];
        const id = criarIdNodo(lote.tipo, gx, gz);
        const dim = dimensoesHitboxNodo(lote.tipo, esc);

        const matrizesOriginais = meshes.map((m) => {
          const mat = new THREE.Matrix4();
          m.getMatrixAt(i, mat);
          return mat;
        });

        const refsExtras = extrasPorArvoreKey?.get(id);
        const extrasInstancias = refsExtras?.map((ref) => {
          const mat = new THREE.Matrix4();
          ref.mesh.getMatrixAt(ref.index, mat);
          return { mesh: ref.mesh, index: ref.index, matrizOriginal: mat };
        });

        const nodo: NodoColetaAtivo = {
          id,
          chaveChunk,
          tipo: lote.tipo,
          x,
          y,
          z,
          raio: dim.raio,
          altura: dim.altura,
          vida: info.vidaMaxima,
          vidaMax: info.vidaMaxima,
          esgotado: false,
          quebrando: false,
          indiceInstancia: i,
          meshes,
          matrizesOriginais,
          meshBaseRachadura,
          matrizBaseRachadura: idxBaseRachadura >= 0 ? matrizesOriginais[idxBaseRachadura] : undefined,
          extrasInstancias,
          offsetX,
          offsetZ,
        };

        const bloqueadoPorConstrucao =
          (this.areasBloqueadas.length > 0 && pontoEmZonasConstrucao(this.areasBloqueadas, x, z)) ||
          (nodo.tipo === 'cristal_sombrio' &&
            this.zonasSemCristais.length > 0 &&
            this.estaEmZonaSemCristal(x, z));
        if (bloqueadoPorConstrucao || this.esgotadosPermanentes.has(id)) {
          this.ocultarNodo(nodo);
        }

        this.porId.set(id, nodo);
        if (nodo.tipo === 'cristal_sombrio' && !nodo.esgotado) {
          this.cristaisSombriosAtivos.set(id, { x: nodo.x, y: nodo.y, z: nodo.z, raio: nodo.raio });
          this.cristaisSombriosSujo = true;
        }
        this.inserirNaGrade(nodo);
        listaChunk.push(nodo);
      }
    }

    if (listaChunk.length > 0) {
      this.porChunk.set(chaveChunk, listaChunk);
    }
  }

  removerChunk(chaveChunk: string): void {
    const lista = this.porChunk.get(chaveChunk);
    if (!lista) return;
    for (let i = 0; i < lista.length; i++) {
      const n = lista[i];
      if (n.tipo === 'cristal_sombrio' && this.cristaisSombriosAtivos.delete(n.id)) {
        this.cristaisSombriosSujo = true;
      }
      this.removerRachadura(n.id);
      this.removerDaGrade(n);
      this.porId.delete(n.id);
    }
    this.porChunk.delete(chaveChunk);
  }

  /**
   * Remove nodos pequenos (moitas, pedrinhas, cogumelos, ervas, juncos, etc.) e
   * limpa referências de frutas/mel de árvores quando o modo voo libera essas malhas.
   */
  removerNodosPequenosEExtras(ehTipoPequeno: (tipo: TipoProp) => boolean): void {
    for (const [chave, lista] of this.porChunk.entries()) {
      const restantes: NodoColetaAtivo[] = [];
      for (let i = 0; i < lista.length; i++) {
        const n = lista[i];
        if (ehTipoPequeno(n.tipo)) {
          this.removerRachadura(n.id);
          this.removerDaGrade(n);
          this.porId.delete(n.id);
        } else {
          n.extrasInstancias = undefined;
          restantes.push(n);
        }
      }
      if (restantes.length === 0) {
        this.porChunk.delete(chave);
      } else if (restantes.length !== lista.length) {
        this.porChunk.set(chave, restantes);
      }
    }
  }

  buscarNodoAlvo(
    origem: THREE.Vector3,
    direcao: THREE.Vector3,
    alcance = 3.9,
  ): NodoColetaAtivo | null {
    return this.buscarNodoAlvoComDistancia(origem, direcao, alcance)?.nodo ?? null;
  }

  buscarNodoAlvoComDistancia(
    origem: THREE.Vector3,
    direcao: THREE.Vector3,
    alcance = 3.9,
  ): { nodo: NodoColetaAtivo; dist: number } | null {
    if (this.porId.size === 0) return null;
    const lenDir = direcao.length();
    if (lenDir < 1e-5) return null;
    const dxN = direcao.x / lenDir;
    const dyN = direcao.y / lenDir;
    const dzN = direcao.z / lenDir;

    let melhor: NodoColetaAtivo | null = null;
    let melhorDist = alcance;
    const alcanceBusca = alcance + 1.5;
    const cx0 = Math.floor((origem.x - alcanceBusca) / TAM_CELULA_NODOS);
    const cx1 = Math.floor((origem.x + alcanceBusca) / TAM_CELULA_NODOS);
    const cz0 = Math.floor((origem.z - alcanceBusca) / TAM_CELULA_NODOS);
    const cz1 = Math.floor((origem.z + alcanceBusca) / TAM_CELULA_NODOS);

    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const lista = this.porCelula.get((cx + 32768) * 65536 + (cz + 32768));
        if (!lista) continue;
        for (let i = 0; i < lista.length; i++) {
          const nodo = lista[i];
          if (nodo.esgotado || nodo.quebrando) continue;
          const cxN = nodo.x;
          const cyN = nodo.y + Math.min(1.2, nodo.altura * 0.5);
          const czN = nodo.z;

          const vx = cxN - origem.x;
          const vy = cyN - origem.y;
          const vz = czN - origem.z;
          const proj = vx * dxN + vy * dyN + vz * dzN;
          if (proj < 0.25 || proj > melhorDist) continue;

          const px = origem.x + dxN * proj - cxN;
          const py = origem.y + dyN * proj - cyN;
          const pz = origem.z + dzN * proj - czN;

          const distHoriz = Math.hypot(px, pz);
          if (distHoriz <= nodo.raio + 0.38 && Math.abs(py) <= nodo.altura * 0.72 + 0.45) {
            melhorDist = proj;
            melhor = nodo;
          }
        }
      }
    }
    return melhor ? { nodo: melhor, dist: melhorDist } : null;
  }

  /**
   * Aplica dano ao nodo e atualiza imediatamente a camada de rachaduras.
   * Com `adiarOcultacao = true`, mantém o nodo visível (nível 3 de rachadura) até
   * o fim da animação de golpe, quando `finalizarEsgotamento` deve ser chamado.
   */
  atingirNodo(
    id: string,
    dano: number,
    horaTotalAtual: number,
    opcoes?: { adiarOcultacao?: boolean },
  ): { esgotou: boolean; nodo: NodoColetaAtivo | null } {
    const nodo = this.porId.get(id);
    if (!nodo || nodo.esgotado) return { esgotou: false, nodo: null };

    nodo.vida = Math.max(0, nodo.vida - Math.max(1, dano));
    if (nodo.vida <= 0) {
      if (opcoes?.adiarOcultacao) {
        nodo.quebrando = true;
        this.atualizarRachadura(nodo);
        return { esgotou: true, nodo };
      }
      this.finalizarEsgotamento(id, horaTotalAtual);
      return { esgotou: true, nodo };
    }
    this.atualizarRachadura(nodo);
    return { esgotou: false, nodo };
  }

  /** Conclui a remoção/ocultação do nodo após o término da animação da ferramenta ou mão. */
  finalizarEsgotamento(id: string, _horaTotalAtual = 0): NodoColetaAtivo | null {
    const nodo = this.porId.get(id);
    if (!nodo || nodo.esgotado) return null;
    this.ocultarNodo(nodo);
    this.esgotadosPermanentes.add(nodo.id);
    return nodo;
  }

  /** Nodos ativos (não esgotados) de um tipo — usado para dano de espinhos ao atravessar. */
  listarNodosAtivosPorTipo(tipo: TipoProp): Array<{ x: number; y: number; z: number; raio: number }> {
    const out: Array<{ x: number; y: number; z: number; raio: number }> = [];
    for (const nodo of this.porId.values()) {
      if (nodo.esgotado || nodo.tipo !== tipo) continue;
      out.push({ x: nodo.x, y: nodo.y, z: nodo.z, raio: nodo.raio });
    }
    return out;
  }

  /** Todos os arbustos com espinhos ativos (amora roxa, amora negra e fruta de cacto). */
  listarNodosEspinhosAtivos(): Array<{ x: number; y: number; z: number; raio: number }> {
    const out: Array<{ x: number; y: number; z: number; raio: number }> = [];
    for (const nodo of this.porId.values()) {
      if (nodo.esgotado) continue;
      if (
        nodo.tipo === 'arbusto_espinhos' ||
        nodo.tipo === 'arbusto_espinhos_negra' ||
        nodo.tipo === 'arbusto_espinhos_cacto'
      ) {
        out.push({ x: nodo.x, y: nodo.y, z: nodo.z, raio: nodo.raio });
      }
    }
    return out;
  }

  /** Lista cacheada e mantida incrementalmente apenas dos Cristais Sombrios vivos (sem varrer o mapa). */
  listarCristaisSombriosAtivos(): ReadonlyArray<{ x: number; y: number; z: number; raio: number }> {
    if (this.cristaisSombriosSujo) {
      this.cristaisSombriosCache = Array.from(this.cristaisSombriosAtivos.values());
      this.cristaisSombriosSujo = false;
    }
    return this.cristaisSombriosCache;
  }

  exportarEstado(): { esgotados: string[] } {
    return {
      esgotados: Array.from(this.esgotadosPermanentes),
    };
  }

  importarEstado(esgotados?: string[]): void {
    this.esgotadosPermanentes.clear();
    if (Array.isArray(esgotados)) {
      for (const id of esgotados) {
        this.esgotadosPermanentes.add(id);
        const nodo = this.porId.get(id);
        if (nodo) this.ocultarNodo(nodo);
      }
    }
  }

  limpar(): void {
    for (const ov of this.overlaysRachadura.values()) {
      this.grupoRachaduras.remove(ov);
    }
    this.overlaysRachadura.clear();
    this.porId.clear();
    this.porCelula.clear();
    this.porChunk.clear();
    this.cristaisSombriosAtivos.clear();
    this.cristaisSombriosCache = [];
    this.cristaisSombriosSujo = false;
    this.esgotadosPermanentes.clear();
  }

  dispose(): void {
    this.limpar();
    for (const m of this.materiaisRachadura) m.dispose();
    for (const t of this.texturasRachadura) t.dispose();
    for (const m of this.materiaisCorteArvore) m.dispose();
    for (const t of this.texturasCorteArvore) t.dispose();
  }
}
