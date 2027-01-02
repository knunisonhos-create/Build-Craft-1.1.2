/**
 * Representação 3D completa do cavalo montado em primeira pessoa no mundo (`this.scene`).
 *
 * Ao contrário de apenas a cabeça em overlay, o cavalo completo (peito, tronco, sela
 * com manta/encosto/estribos, garupa, cauda móvel, 4 patas articuladas com cascos e
 * pescoço/cabeça com crina, freio e rédeas) fica posicionado sob o cavaleiro em `(x, footY, z)`
 * com orientação `cavaloYaw` (-Z à frente), aparecendo por inteiro ao olhar para baixo e para trás.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bloquearSeObjetoPesado } from './guardaPesoObjetos';

const UP = new THREE.Vector3(0, 1, 0);
const ESCALA_CAVALO = 1.08;
const ALTURA_CORPO = 0.895 * ESCALA_CAVALO;

type CorRgb = readonly [number, number, number];

const COR_COAT: CorRgb = [144, 82, 42];
const COR_DARK: CorRgb = [88, 52, 32];
const COR_MANE: CorRgb = [38, 28, 24];
const COR_WHITE: CorRgb = [232, 226, 214];
const COR_BLACK: CorRgb = [18, 15, 14];
const COR_COURO: CorRgb = [96, 52, 24];
const COR_METAL: CorRgb = [178, 152, 98];

interface PernaRig {
  front: boolean;
  ph: number;
  hip: THREE.Group;
  knee: THREE.Group;
}

function criarTexturaRuidoNeutro(): THREE.CanvasTexture {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d');
  if (ctx) {
    const im = ctx.createImageData(32, 32);
    for (let j = 0; j < 32; j++) {
      for (let i = 0; i < 32; i++) {
        const v = (rnd() - 0.5) * 20 + ((i * 5 + (j >> 2)) % 11 === 0 ? -12 : 0);
        const lum = Math.max(190, Math.min(255, Math.round(240 + v)));
        const k = (j * 32 + i) * 4;
        im.data[k] = lum;
        im.data[k + 1] = lum;
        im.data[k + 2] = lum;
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

const _tmpCor = new THREE.Color();

function prepararParteColorida(
  geo: THREE.BufferGeometry,
  cor: CorRgb,
): THREE.BufferGeometry {
  const base = geo.index ? geo.toNonIndexed() : geo;
  if (base !== geo) geo.dispose();
  if (!base.getAttribute('normal')) {
    base.computeVertexNormals();
  }
  const pos = base.getAttribute('position');
  const count = pos ? pos.count : 0;
  const cores = new Float32Array(count * 3);
  _tmpCor.setRGB(cor[0] / 255, cor[1] / 255, cor[2] / 255, THREE.SRGBColorSpace);
  for (let i = 0; i < count; i++) {
    cores[i * 3] = _tmpCor.r;
    cores[i * 3 + 1] = _tmpCor.g;
    cores[i * 3 + 2] = _tmpCor.b;
  }
  base.setAttribute('color', new THREE.BufferAttribute(cores, 3));
  return base;
}

function adicionarCilindroEntre(
  lista: THREE.BufferGeometry[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  ra: number,
  rb: number,
  cor: CorRgb,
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
  lista.push(prepararParteColorida(g, cor));
}

function adicionarCaixa(
  lista: THREE.BufferGeometry[],
  largura: number,
  altura: number,
  comp: number,
  pos: THREE.Vector3,
  cor: CorRgb,
  rotX = 0,
  rotY = 0,
  rotZ = 0,
): void {
  const g = new THREE.BoxGeometry(largura, altura, comp);
  const e = new THREE.Euler(rotX, rotY, rotZ, 'YXZ');
  const q = new THREE.Quaternion().setFromEuler(e);
  const m = new THREE.Matrix4().compose(pos, q, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  lista.push(prepararParteColorida(g, cor));
}

export class CavaloPrimeiraPessoa {
  private readonly cena: THREE.Scene;
  private readonly pivot = new THREE.Group();
  private readonly corpo = new THREE.Group();
  private readonly pescocoCabeca = new THREE.Group();
  private readonly cauda = new THREE.Group();
  private readonly pernas: PernaRig[] = [];

  private readonly textura: THREE.CanvasTexture;
  private readonly material: THREE.MeshLambertMaterial;
  private readonly geometrias: THREE.BufferGeometry[] = [];
  private readonly meshes: THREE.Mesh[] = [];

  private tempoAnim = 0;
  private visivelAtual = false;
  private usarSombras: boolean;

  constructor(cena: THREE.Scene, usarSombras = true) {
    this.cena = cena;
    this.usarSombras = usarSombras;

    this.textura = criarTexturaRuidoNeutro();
    this.material = new THREE.MeshLambertMaterial({
      map: this.textura,
      vertexColors: true,
      flatShading: true,
    });

    const S = ESCALA_CAVALO;
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

    const criarMeshMesclada = (
      pai: THREE.Object3D,
      partes: THREE.BufferGeometry[],
    ): THREE.Mesh | null => {
      if (partes.length === 0) return null;
      const merged = mergeGeometries(partes, false);
      for (const g of partes) g.dispose();
      if (!merged) return null;
      this.geometrias.push(merged);
      const mesh = new THREE.Mesh(merged, this.material);
      mesh.castShadow = this.usarSombras;
      mesh.receiveShadow = this.usarSombras;
      this.meshes.push(mesh);
      pai.add(mesh);
      return mesh;
    };

    // Corpo central elevado à altura anatômica do cavalo (frente em -Z, traseira em +Z)
    this.corpo.position.set(0, ALTURA_CORPO, 0);
    this.pivot.add(this.corpo);

    // 1) Tronco contínuo + sela completa (manta, assento, cepo dianteiro, encosto traseiro e estribos)
    const pCorpo: THREE.BufferGeometry[] = [];
    {
      // Em passivosModelos.ts, +Z era frente; aqui -Z é frente (eixo da câmera)
      const rings: ReadonlyArray<[number, number, number]> = [
        [-0.48, 0.16, 0.02],
        [-0.31, 0.245, 0.03],
        [-0.08, 0.22, -0.01],
        [0.2, 0.225, 0],
        [0.43, 0.25, 0.03],
        [0.57, 0.15, 0.05],
      ];
      const k = rings.length - 1;
      const gTronco = new THREE.CylinderGeometry(1, 1, 1, 6, k);
      gTronco.rotateY(Math.PI / 6);
      gTronco.rotateX(Math.PI / 2);
      const posAttr = gTronco.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        const tIdx = Math.max(0, Math.min(k, Math.round((posAttr.getZ(i) + 0.5) * k)));
        const [z, r, cy] = rings[tIdx];
        posAttr.setXYZ(
          i,
          posAttr.getX(i) * r * 1.05 * S,
          (posAttr.getY(i) * r * 1.08 + cy) * S,
          z * S,
        );
      }
      gTronco.computeVertexNormals();
      pCorpo.push(prepararParteColorida(gTronco, COR_COAT));
    }

    // Manta e sela completa
    adicionarCaixa(pCorpo, 0.49 * S, 0.05 * S, 0.46 * S, V(0, 0.21 * S, -0.01 * S), COR_DARK);
    adicionarCaixa(pCorpo, 0.36 * S, 0.07 * S, 0.32 * S, V(0, 0.255 * S, -0.01 * S), COR_COURO);
    // Cepo dianteiro (apoio frontal) e encosto traseiro bem visível ao olhar para trás
    adicionarCaixa(
      pCorpo,
      0.38 * S,
      0.07 * S,
      0.11 * S,
      V(0, 0.285 * S, -0.15 * S),
      COR_COURO,
      0.2,
      0,
      0,
    );
    adicionarCaixa(pCorpo, 0.34 * S, 0.095 * S, 0.07 * S, V(0, 0.305 * S, 0.13 * S), COR_COURO);
    for (const sx of [-1, 1]) {
      adicionarCaixa(
        pCorpo,
        0.035 * S,
        0.22 * S,
        0.05 * S,
        V(sx * 0.245 * S, 0.12 * S, -0.04 * S),
        COR_COURO,
      );
      adicionarCaixa(
        pCorpo,
        0.045 * S,
        0.045 * S,
        0.075 * S,
        V(sx * 0.245 * S, -0.005 * S, -0.04 * S),
        COR_METAL,
      );
    }
    criarMeshMesclada(this.corpo, pCorpo);

    // 2) Pescoço, crina, cabeça, orelhas, focinho, mancha branca, freio e rédeas
    this.pescocoCabeca.position.set(0, 0.06 * S, -0.37 * S);
    this.corpo.add(this.pescocoCabeca);

    const pCabeca: THREE.BufferGeometry[] = [];
    // Pescoço erguido para frente (-Z) e cima (+Y) mantendo o topo abaixo da linha do olho (1.80m)
    adicionarCilindroEntre(
      pCabeca,
      V(0, -0.04 * S, 0.03 * S),
      V(0, 0.41 * S, -0.29 * S),
      0.17 * S,
      0.088 * S,
      COR_COAT,
      0.94,
      1.0,
    );

    // Crina descendo pela lateral do pescoço + topete na testa
    for (let k = 0; k < 7; k++) {
      const f = k / 6;
      const cy = (0.06 + f * 0.36) * S;
      const cz = (0.02 - f * 0.31) * S;
      adicionarCilindroEntre(
        pCabeca,
        V(0, cy, cz),
        V(0.048 * (1 - f * 0.35) * S, cy - 0.04 * S, cz + 0.12 * S),
        0.048 * S,
        0.006 * S,
        COR_MANE,
      );
    }
    adicionarCilindroEntre(
      pCabeca,
      V(0, 0.44 * S, -0.28 * S),
      V(0, 0.41 * S, -0.42 * S),
      0.032 * S,
      0.006 * S,
      COR_MANE,
    );

    // Crânio + focinho inclinado naturalmente para frente e baixo
    adicionarCilindroEntre(
      pCabeca,
      V(0, 0.38 * S, -0.26 * S),
      V(0, 0.36 * S, -0.4 * S),
      0.098 * S,
      0.088 * S,
      COR_COAT,
      0.96,
      1.0,
    );
    adicionarCilindroEntre(
      pCabeca,
      V(0, 0.36 * S, -0.39 * S),
      V(0, 0.23 * S, -0.57 * S),
      0.084 * S,
      0.062 * S,
      COR_COAT,
      0.92,
      1.0,
    );
    adicionarCilindroEntre(
      pCabeca,
      V(0, 0.23 * S, -0.565 * S),
      V(0, 0.175 * S, -0.645 * S),
      0.062 * S,
      0.056 * S,
      COR_DARK,
      0.92,
      1.0,
    );
    // Maxilar inferior
    adicionarCilindroEntre(
      pCabeca,
      V(0, 0.295 * S, -0.39 * S),
      V(0, 0.18 * S, -0.58 * S),
      0.05 * S,
      0.036 * S,
      COR_DARK,
      0.85,
      0.72,
    );
    // Mancha branca característica na testa até o focinho
    adicionarCilindroEntre(
      pCabeca,
      V(0, 0.415 * S, -0.365 * S),
      V(0, 0.265 * S, -0.55 * S),
      0.025 * S,
      0.017 * S,
      COR_WHITE,
    );

    for (const s of [-1, 1]) {
      // Orelhas pontudas
      adicionarCilindroEntre(
        pCabeca,
        V(s * 0.055 * S, 0.43 * S, -0.29 * S),
        V(s * 0.078 * S, 0.56 * S, -0.285 * S),
        0.034 * S,
        0.005 * S,
        COR_DARK,
      );
      // Olho lateral + narina
      adicionarCilindroEntre(
        pCabeca,
        V(s * 0.072 * S, 0.365 * S, -0.405 * S),
        V(s * 0.095 * S, 0.365 * S, -0.412 * S),
        0.024 * S,
        0.021 * S,
        COR_BLACK,
      );
      adicionarCilindroEntre(
        pCabeca,
        V(s * 0.032 * S, 0.195 * S, -0.628 * S),
        V(s * 0.034 * S, 0.19 * S, -0.642 * S),
        0.015 * S,
        0.013 * S,
        COR_BLACK,
      );
      // Freio de couro, argola metálica e rédeas até o cepo da sela
      adicionarCilindroEntre(
        pCabeca,
        V(s * 0.066 * S, 0.41 * S, -0.345 * S),
        V(s * 0.062 * S, 0.21 * S, -0.565 * S),
        0.011 * S,
        0.011 * S,
        COR_COURO,
      );
      adicionarCilindroEntre(
        pCabeca,
        V(s * 0.06 * S, 0.205 * S, -0.56 * S),
        V(s * 0.19 * S, 0.24 * S, 0.2 * S),
        0.009 * S,
        0.009 * S,
        COR_COURO,
      );
      adicionarCilindroEntre(
        pCabeca,
        V(s * 0.058 * S, 0.205 * S, -0.565 * S),
        V(s * 0.072 * S, 0.205 * S, -0.565 * S),
        0.018 * S,
        0.018 * S,
        COR_METAL,
      );
    }
    adicionarCilindroEntre(
      pCabeca,
      V(-0.068 * S, 0.415 * S, -0.345 * S),
      V(0.068 * S, 0.415 * S, -0.345 * S),
      0.011 * S,
      0.011 * S,
      COR_COURO,
    );
    adicionarCilindroEntre(
      pCabeca,
      V(-0.064 * S, 0.255 * S, -0.545 * S),
      V(0.064 * S, 0.255 * S, -0.545 * S),
      0.011 * S,
      0.011 * S,
      COR_COURO,
    );
    criarMeshMesclada(this.pescocoCabeca, pCabeca);

    // 3) Cauda traseira articulada (visível ao olhar para baixo/trás)
    this.cauda.position.set(0, 0.15 * S, 0.55 * S);
    this.corpo.add(this.cauda);
    const pCauda: THREE.BufferGeometry[] = [];
    adicionarCilindroEntre(
      pCauda,
      V(0, 0, 0),
      V(0, -0.17 * S, 0.15 * S),
      0.04 * S,
      0.085 * S,
      COR_MANE,
    );
    adicionarCilindroEntre(
      pCauda,
      V(0, -0.17 * S, 0.15 * S),
      V(0, -0.51 * S, 0.21 * S),
      0.085 * S,
      0.07 * S,
      COR_MANE,
    );
    adicionarCilindroEntre(
      pCauda,
      V(0, -0.51 * S, 0.21 * S),
      V(0, -0.71 * S, 0.22 * S),
      0.07 * S,
      0.004 * S,
      COR_MANE,
    );
    criarMeshMesclada(this.cauda, pCauda);

    // 4) Quatro patas articuladas com joelhos e cascos até o chão (footY = 0)
    const configsPernas: ReadonlyArray<[number, number, boolean, number]> = [
      [1, -0.32, true, 0],
      [-1, -0.32, true, Math.PI],
      [1, 0.39, false, Math.PI * 1.5],
      [-1, 0.39, false, Math.PI * 0.5],
    ];
    for (const [sx, pz, front, ph] of configsPernas) {
      const hip = new THREE.Group();
      hip.position.set(sx * 0.15 * S, -0.12 * S, pz * S);
      this.corpo.add(hip);

      const pHip: THREE.BufferGeometry[] = [];
      adicionarCilindroEntre(
        pHip,
        V(0, 0.11 * S, 0),
        V(0, -0.36 * S, 0),
        (front ? 0.09 : 0.12) * S,
        0.045 * S,
        COR_COAT,
      );
      criarMeshMesclada(hip, pHip);

      const knee = new THREE.Group();
      knee.position.set(0, -0.36 * S, 0);
      hip.add(knee);

      const pKnee: THREE.BufferGeometry[] = [];
      // Articulação do joelho + canela + boleto + casco apoiado no chão
      adicionarCilindroEntre(
        pKnee,
        V(0, 0.03 * S, 0),
        V(0, -0.03 * S, 0),
        0.052 * S,
        0.052 * S,
        COR_COAT,
      );
      adicionarCilindroEntre(
        pKnee,
        V(0, 0, 0),
        V(0, -0.34 * S, 0),
        0.043 * S,
        0.033 * S,
        COR_DARK,
      );
      adicionarCilindroEntre(
        pKnee,
        V(0, -0.32 * S, 0),
        V(0, -0.36 * S, 0),
        0.042 * S,
        0.042 * S,
        COR_MANE,
      );
      adicionarCilindroEntre(
        pKnee,
        V(0, -0.355 * S, 0),
        V(0, -0.43 * S, -0.015 * S),
        0.042 * S,
        0.065 * S,
        COR_BLACK,
      );
      criarMeshMesclada(knee, pKnee);

      this.pernas.push({ front, ph, hip, knee });
    }

    // Guarda de peso obrigatória (REGRAS_OTIMIZACAO.md: <= 12 peças, <= 4.000 triângulos)
    if (!bloquearSeObjetoPesado(this.pivot, 'CavaloPrimeiraPessoa')) {
      this.pivot.visible = false;
      this.cena.add(this.pivot);
    }
  }

  definirSombras(usarSombras: boolean): void {
    if (this.usarSombras === usarSombras) return;
    this.usarSombras = usarSombras;
    for (const m of this.meshes) {
      m.castShadow = usarSombras;
      m.receiveShadow = usarSombras;
    }
  }

  /**
   * Posiciona o cavalo inteiro no mundo sob o cavaleiro e anima trote/galope/respiração.
   */
  atualizar(
    dt: number,
    visivel: boolean,
    posX: number,
    footY: number,
    posZ: number,
    cavaloYaw: number,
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
    this.tempoAnim += dtLim;

    this.pivot.position.set(posX, footY, posZ);
    this.pivot.rotation.set(0, cavaloYaw, 0, 'YXZ');

    const t = this.tempoAnim;
    const S = ESCALA_CAVALO;
    const saltoPitch = Math.max(-0.18, Math.min(0.18, -velocidadeVertical * 0.025));

    // Pose base
    let bodyY = ALTURA_CORPO + Math.sin(t * 1.8) * 0.004 * S;
    let bodyRotX = saltoPitch * 0.5;
    let neckRotX = Math.sin(t * 1.1) * 0.04;
    let neckRotY = Math.sin(t * 0.6) * 0.08;
    let tailRotX = 0;
    let tailRotZ = Math.sin(t * 1.5) * 0.2;

    if (andando && correndo) {
      // Galope rápido (nota: em -Z à frente, inversão de sinal de rotX inclina frente/trás corretamente)
      const a = t * 9.5;
      bodyY = (0.92 + Math.sin(a) * 0.065) * S;
      bodyRotX = -Math.cos(a) * 0.085 + saltoPitch;
      neckRotX = -0.14 + Math.cos(a) * 0.14;
      neckRotY = 0;
      tailRotX = -0.65 - Math.sin(a) * 0.18;
      tailRotZ = Math.sin(t * 3.0) * 0.08;
      for (const l of this.pernas) {
        const w = a + (l.front ? 0 : 2.4) + (l.ph % Math.PI === 0 ? 0 : 0.5);
        const h = (l.front ? -0.2 : 0.25) - Math.sin(w) * 0.62;
        const k = (l.front ? 0.4 : -0.5) - Math.max(0, -Math.cos(w)) * (l.front ? 1.35 : 0.95);
        l.hip.rotation.x = h;
        l.knee.rotation.x = k;
      }
    } else if (andando) {
      const a = t * 5.2;
      bodyY = (0.893 + Math.abs(Math.cos(a)) * 0.015) * S;
      bodyRotX = saltoPitch * 0.5;
      neckRotX = -0.08 - Math.sin(a * 2) * 0.06;
      neckRotY = 0;
      tailRotX = -0.16;
      tailRotZ = Math.sin(a * 0.5) * 0.16;
      for (const l of this.pernas) {
        const w = a + l.ph;
        const h = (l.front ? -0.2 : 0.25) - Math.sin(w) * 0.32;
        const k = (l.front ? 0.4 : -0.5) - Math.max(0, -Math.cos(w)) * (l.front ? 0.85 : 0.55);
        l.hip.rotation.x = h;
        l.knee.rotation.x = k;
      }
    } else {
      for (const l of this.pernas) {
        l.hip.rotation.x = l.front ? -0.12 : 0.16;
        l.knee.rotation.x = l.front ? 0.24 : -0.32;
      }
    }

    this.corpo.position.y = bodyY;
    this.corpo.rotation.set(bodyRotX, 0, 0);
    this.pescocoCabeca.rotation.set(neckRotX, neckRotY, 0);
    this.cauda.rotation.set(tailRotX, 0, tailRotZ);
  }

  dispose(): void {
    this.cena.remove(this.pivot);
    for (const g of this.geometrias) g.dispose();
    this.material.dispose();
    this.textura.dispose();
  }
}
