/**
 * Visão em primeira pessoa do cavalo montado (pescoço, crina, cabeça, orelhas,
 * mancha branca na testa, freio e rédeas de couro), renderizada na cena sobreposta
 * da primeira pessoa.
 *
 * A cabeça acompanha a direção real do cavalo (`cavaloYaw`) relativa à câmera atual
 * (`camYaw`, `camPitch`): mover o mouse gira apenas a visão do cavaleiro ao redor
 * da cabeça do cavalo, enquanto W/A/D guiam o cavalo de fato.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bloquearSeObjetoPesado } from './guardaPesoObjetos';

const UP = new THREE.Vector3(0, 1, 0);

function criarTex32(
  fn: (x: number, y: number) => [number, number, number],
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d');
  if (ctx) {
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
  }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function prepararParteParaMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const base = geo.index ? geo.toNonIndexed() : geo;
  if (base !== geo) geo.dispose();
  if (!base.getAttribute('normal')) {
    base.computeVertexNormals();
  }
  return base;
}

function adicionarCilindroEntre(
  lista: THREE.BufferGeometry[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  ra: number,
  rb: number,
  escalaX = 1,
  escalaZ = 1,
): void {
  const d = b.clone().sub(a);
  const len = Math.max(0.002, d.length());
  const g = new THREE.CylinderGeometry(rb, ra, len, 6);
  g.rotateY(Math.PI / 6);
  if (escalaX !== 1 || escalaZ !== 1) {
    g.scale(escalaX, 1, escalaZ);
  }
  const q = new THREE.Quaternion().setFromUnitVectors(UP, d.normalize());
  const m = new THREE.Matrix4().compose(
    a.clone().addScaledVector(b.clone().sub(a), 0.5),
    q,
    new THREE.Vector3(1, 1, 1),
  );
  g.applyMatrix4(m);
  lista.push(prepararParteParaMerge(g));
}

function adicionarCaixa(
  lista: THREE.BufferGeometry[],
  largura: number,
  altura: number,
  comp: number,
  pos: THREE.Vector3,
  rotX = 0,
  rotY = 0,
  rotZ = 0,
): void {
  const g = new THREE.BoxGeometry(largura, altura, comp);
  const e = new THREE.Euler(rotX, rotY, rotZ, 'YXZ');
  const q = new THREE.Quaternion().setFromEuler(e);
  const m = new THREE.Matrix4().compose(pos, q, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  lista.push(prepararParteParaMerge(g));
}

export class CavaloPrimeiraPessoa {
  private readonly cena: THREE.Scene;
  private readonly pivot = new THREE.Group();
  private readonly corpoBase = new THREE.Group();
  private readonly pescocoCabeca = new THREE.Group();

  private readonly texturas: THREE.Texture[] = [];
  private readonly materiais: THREE.Material[] = [];
  private readonly geometrias: THREE.BufferGeometry[] = [];

  private readonly _eulerCam = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly _eulerCavalo = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly _qCam = new THREE.Quaternion();
  private readonly _qCavalo = new THREE.Quaternion();

  private faseGalope = 0;
  private visivelAtual = false;

  constructor(cena: THREE.Scene) {
    this.cena = cena;

    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const n = (a: number) => (rnd() - 0.5) * 2 * a;

    const mkMat = (
      fn: (x: number, y: number) => [number, number, number],
      shininess = 2,
      specular = 0x111111,
    ) => {
      const t = criarTex32(fn);
      this.texturas.push(t);
      const m = new THREE.MeshPhongMaterial({
        map: t,
        flatShading: true,
        shininess,
        specular,
      });
      this.materiais.push(m);
      return m;
    };

    // Paleta fiel ao cavalo 3D do mundo (passivosModelos.ts)
    const coatMat = mkMat((x, y) => {
      const v = n(8) + ((x * 5 + (y >> 2)) % 11 === 0 ? -8 : 0);
      return [144 + v, 82 + v * 0.7, 42 + v * 0.5];
    });
    const darkMat = mkMat((x, y) => {
      const v = n(7) + ((x * 5 + (y >> 2)) % 11 === 0 ? -6 : 0);
      return [88 + v, 52 + v * 0.7, 32 + v * 0.5];
    });
    const maneMat = mkMat(() => {
      const v = n(6);
      return [38 + v, 28 + v * 0.7, 24 + v * 0.5];
    });
    const whiteMat = mkMat(() => {
      const v = n(6);
      return [232 + v, 226 + v, 214 + v];
    });
    const blackMat = mkMat(() => {
      const v = n(4);
      return [16 + v, 13 + v, 12 + v];
    }, 18, 0x666666);
    const couroMat = mkMat(() => {
      const v = n(7);
      return [96 + v, 52 + v * 0.7, 24 + v * 0.5];
    }, 10, 0x332211);
    const metalMat = mkMat(() => {
      const v = n(8);
      return [178 + v, 152 + v, 98 + v * 0.7];
    }, 45, 0xffe6aa);

    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

    // 1) Base estática do peito/cernelha e cepo da sela (pivotado na câmera em (0, 0, 0))
    const pBaseCoat: THREE.BufferGeometry[] = [];
    const pBaseCouro: THREE.BufferGeometry[] = [];

    // Peitoral/cernelha firme para nunca mostrar corte aberto ao olhar para baixo
    adicionarCilindroEntre(pBaseCoat, V(0, -0.78, -0.22), V(0, -0.54, -0.44), 0.25, 0.19, 1.08, 1.05);
    // Cepo dianteiro da sela na base da visão
    adicionarCaixa(pBaseCouro, 0.44, 0.08, 0.18, V(0, -0.55, -0.31), 0.24, 0, 0);

    const mesclarEm = (grupo: THREE.Group, partes: THREE.BufferGeometry[], mat: THREE.Material) => {
      if (partes.length === 0) return;
      const merged = mergeGeometries(partes, false);
      for (const g of partes) g.dispose();
      if (!merged) return;
      this.geometrias.push(merged);
      grupo.add(new THREE.Mesh(merged, mat));
    };

    mesclarEm(this.corpoBase, pBaseCoat, coatMat);
    mesclarEm(this.corpoBase, pBaseCouro, couroMat);
    this.pivot.add(this.corpoBase);

    // 2) Pescoço, crina, cabeça, orelhas, olhos/narinas e freio (pivô no garrote para balanço suave)
    this.pescocoCabeca.position.set(0, -0.54, -0.43);
    this.pivot.add(this.pescocoCabeca);

    const pCoat: THREE.BufferGeometry[] = [];
    const pDark: THREE.BufferGeometry[] = [];
    const pMane: THREE.BufferGeometry[] = [];
    const pWhite: THREE.BufferGeometry[] = [];
    const pBlack: THREE.BufferGeometry[] = [];
    const pCouro: THREE.BufferGeometry[] = [];
    const pMetal: THREE.BufferGeometry[] = [];

    // Pescoço erguido para frente/cima (em coordenadas locais do pivô da cernelha)
    adicionarCilindroEntre(pCoat, V(0, -0.04, 0.03), V(0, 0.30, -0.32), 0.175, 0.095, 0.92, 1.0);

    // Crina em tufos descendo pelo dorso do pescoço + topete na testa
    for (let k = 0; k < 6; k++) {
      const f = k / 5;
      const cy = 0.03 + f * 0.27;
      const cz = -0.03 - f * 0.28;
      adicionarCilindroEntre(
        pMane,
        V(0, cy, cz),
        V(0.038 * (1 - f * 0.35), cy - 0.035, cz + 0.11),
        0.044,
        0.008,
      );
    }
    adicionarCilindroEntre(pMane, V(0, 0.325, -0.32), V(0, 0.305, -0.45), 0.032, 0.006);

    // Crânio + focinho inclinado naturalmente para frente e levemente para baixo
    adicionarCilindroEntre(pCoat, V(0, 0.265, -0.295), V(0, 0.255, -0.42), 0.095, 0.088, 0.96, 1.0);
    adicionarCilindroEntre(pCoat, V(0, 0.255, -0.41), V(0, 0.155, -0.575), 0.084, 0.062, 0.92, 1.0);
    adicionarCilindroEntre(pDark, V(0, 0.155, -0.57), V(0, 0.105, -0.645), 0.062, 0.056, 0.92, 1.0);
    // Maxilar inferior
    adicionarCilindroEntre(pDark, V(0, 0.20, -0.41), V(0, 0.11, -0.595), 0.050, 0.036, 0.85, 0.72);

    // Mancha branca característica na testa até o focinho
    adicionarCilindroEntre(pWhite, V(0, 0.305, -0.39), V(0, 0.18, -0.565), 0.025, 0.017);

    // Orelhas pontudas móveis visualmente nas laterais do topo da cabeça + olhos + narinas
    for (const s of [-1, 1]) {
      adicionarCilindroEntre(pDark, V(s * 0.056, 0.315, -0.335), V(s * 0.080, 0.435, -0.33), 0.033, 0.005);
      // Olho lateral brilhante
      adicionarCilindroEntre(pBlack, V(s * 0.072, 0.255, -0.425), V(s * 0.094, 0.255, -0.432), 0.024, 0.021);
      // Narina no focinho
      adicionarCilindroEntre(pBlack, V(s * 0.032, 0.128, -0.628), V(s * 0.034, 0.122, -0.642), 0.015, 0.013);

      // Freio de couro (tira da face, focinheira e rédea retornando às mãos do cavaleiro)
      adicionarCilindroEntre(pCouro, V(s * 0.066, 0.30, -0.365), V(s * 0.062, 0.135, -0.575), 0.011, 0.011);
      adicionarCilindroEntre(pCouro, V(s * 0.060, 0.135, -0.565), V(s * 0.22, 0.02, 0.02), 0.009, 0.009);
      // Argola metálica dourada do freio
      adicionarCilindroEntre(pMetal, V(s * 0.058, 0.128, -0.572), V(s * 0.071, 0.128, -0.572), 0.018, 0.018);
    }
    // Focinheira e testeira unindo os dois lados do freio
    adicionarCilindroEntre(pCouro, V(-0.068, 0.305, -0.365), V(0.068, 0.305, -0.365), 0.011, 0.011);
    adicionarCilindroEntre(pCouro, V(-0.064, 0.175, -0.555), V(0.064, 0.175, -0.555), 0.011, 0.011);

    mesclarEm(this.pescocoCabeca, pCoat, coatMat);
    mesclarEm(this.pescocoCabeca, pDark, darkMat);
    mesclarEm(this.pescocoCabeca, pMane, maneMat);
    mesclarEm(this.pescocoCabeca, pWhite, whiteMat);
    mesclarEm(this.pescocoCabeca, pBlack, blackMat);
    mesclarEm(this.pescocoCabeca, pCouro, couroMat);
    mesclarEm(this.pescocoCabeca, pMetal, metalMat);

    // Guarda de peso obrigatória (REGRAS_OTIMIZACAO.md)
    if (!bloquearSeObjetoPesado(this.pivot, 'CavaloPrimeiraPessoa')) {
      this.pivot.visible = false;
      this.cena.add(this.pivot);
    }
  }

  /**
   * Atualiza visibilidade, rotação relativa à câmera do jogador e balanço de trote/galope.
   */
  atualizar(
    dt: number,
    visivel: boolean,
    cavaloYaw: number,
    camYaw: number,
    camPitch: number,
    andando: boolean,
    correndo: boolean,
    velocidadeVertical = 0,
  ): void {
    if (this.visivelAtual !== visivel) {
      this.visivelAtual = visivel;
      this.pivot.visible = visivel;
    }
    if (!visivel) return;

    const dtLim = Math.min(0.06, Math.max(0, dt));
    if (andando) {
      this.faseGalope += dtLim * (correndo ? 11.5 : 7.4);
    } else {
      this.faseGalope += dtLim * 2.0;
    }

    // Orienta a cabeça do cavalo no espaço da câmera: Q_rel = Q_cam^-1 * Q_cavalo
    this._eulerCam.set(camPitch, camYaw, 0, 'YXZ');
    this._qCam.setFromEuler(this._eulerCam).invert();
    this._eulerCavalo.set(0, cavaloYaw, 0, 'YXZ');
    this._qCavalo.setFromEuler(this._eulerCavalo);
    this.pivot.quaternion.multiplyQuaternions(this._qCam, this._qCavalo);

    const ampY = andando ? (correndo ? 0.032 : 0.016) : 0.004;
    const ampRotX = andando ? (correndo ? 0.095 : 0.048) : 0.012;
    const saltoPitch = Math.max(-0.14, Math.min(0.14, velocidadeVertical * 0.025));

    this.pescocoCabeca.position.y = -0.54 + Math.sin(this.faseGalope) * ampY;
    this.pescocoCabeca.rotation.x = Math.cos(this.faseGalope) * ampRotX + saltoPitch;
    this.pescocoCabeca.rotation.z = andando ? Math.sin(this.faseGalope * 0.5) * 0.022 : 0;
  }

  dispose(): void {
    this.cena.remove(this.pivot);
    for (const g of this.geometrias) g.dispose();
    for (const m of this.materiais) m.dispose();
    for (const t of this.texturas) t.dispose();
  }
}
