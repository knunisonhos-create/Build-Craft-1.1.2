/**
 * Escudos na MÃO ESQUERDA em primeira pessoa (Madeira, Cobre e Ferro).
 *
 * Implementa fielmente os modelos anexados pelo usuário:
 *   - `escudo_madeira`: escudo redondo de tábuas verticais de madeira, bossa e 6 cavilhas
 *     de madeira (sem metal), 2 travessas traseiras e alça, preso ao antebraço por 2 tiras de couro.
 *   - `escudo_ferro`: escudo em formato de brasão (`ExtrudeGeometry`) de ferro, aro e nervuras
 *     de ferro, 7 rebites metálicos, pegador de madeira e 2 tiras de couro.
 *   - `escudo_cobre`: escudo em formato de brasão forjado em cobre com aro/nervuras bronzeadas,
 *     7 rebites de cobre, pegador de madeira e 2 tiras de couro.
 *
 * Possui animações de parado, andar e defender, espelhado na mão esquerda (`view.scale.x = -1`),
 * renderizado na cena sobreposta da mão sem interferir nos slots A/B.
 */

import * as THREE from 'three';

export type TipoEscudoPrimeiraPessoa = 'escudo_madeira' | 'escudo_cobre' | 'escudo_ferro';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const BRASAO_OUTLINE: ReadonlyArray<readonly [number, number]> = [
  [-0.36, 0.44],
  [0.36, 0.44],
  [0.36, 0.12],
  [0.33, -0.08],
  [0.24, -0.28],
  [0.12, -0.43],
  [0, -0.52],
  [-0.12, -0.43],
  [-0.24, -0.28],
  [-0.33, -0.08],
  [-0.36, 0.12],
];

const BRASAO_REBITES: ReadonlyArray<readonly [number, number]> = [
  [-0.29, 0.36],
  [0.29, 0.36],
  [-0.29, 0.1],
  [0.29, 0.1],
  [-0.16, -0.2],
  [0.16, -0.2],
  [0, 0.2],
];

export class EscudoPrimeiraPessoa {
  private readonly cena: THREE.Scene;
  private readonly view = new THREE.Group();
  private readonly hold = new THREE.Group();
  private readonly shield = new THREE.Group();
  private readonly hand = new THREE.Group();
  private readonly arm = new THREE.Group();
  private readonly upper: THREE.Mesh;
  private readonly fore: THREE.Mesh;
  private readonly elbowM: THREE.Mesh;
  private readonly bands: THREE.Mesh[] = [];

  private readonly grupoMadeira = new THREE.Group();
  private readonly grupoCobre = new THREE.Group();
  private readonly grupoFerro = new THREE.Group();

  private readonly texturas: THREE.Texture[] = [];
  private readonly materiais: THREE.Material[] = [];
  private readonly geometrias: THREE.BufferGeometry[] = [];

  private tipoAtual: TipoEscudoPrimeiraPessoa = 'escudo_madeira';
  private tempo = 0;
  private low = 0;
  private ativa = false;

  constructor(cena: THREE.Scene) {
    this.cena = cena;

    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const n = (a: number) => (rnd() - 0.5) * 2 * a;

    const tex = (fn: (x: number, y: number) => number[], rep = 6) => {
      const c = document.createElement('canvas');
      c.width = c.height = 32;
      const x = c.getContext('2d')!;
      const im = x.createImageData(32, 32);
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
      x.putImageData(im, 0, 0);
      const t = new THREE.CanvasTexture(c);
      t.magFilter = t.minFilter = THREE.NearestFilter;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rep, 1);
      t.colorSpace = THREE.SRGBColorSpace;
      this.texturas.push(t);
      return t;
    };

    const M = (fn: (x: number, y: number) => number[], rep = 6) => {
      const m = new THREE.MeshPhongMaterial({
        map: tex(fn, rep),
        flatShading: true,
        shininess: 0,
        specular: 0x000000,
      });
      this.materiais.push(m);
      return m;
    };

    // Materiais comuns e da madeira (modelo escudo_de_madeira)
    const plankA = M((x, y) => {
      const v = n(8) + Math.sin(x * 1.1 + Math.sin(y * 0.3) * 2) * 10;
      const k = Math.hypot(x - 16, y - 14) < 3 ? -26 : 0;
      return [150 + v + k, 104 + v * 0.8 + k, 60 + v * 0.5 + k];
    }, 1);
    const plankB = M((x, y) => {
      const v = n(8) + Math.sin(x * 0.9 + Math.sin(y * 0.25) * 2.4) * 10;
      return [132 + v, 90 + v * 0.8, 52 + v * 0.5];
    }, 1);
    const batten = M((x) => {
      const v = n(8) + (x % 8 < 1 ? -18 : 0);
      return [102 + v, 68 + v * 0.8, 40 + v * 0.5];
    }, 3);
    const strap = M((x, y) => {
      const v = n(10) + ((x + y * 2) % 8 < 3 ? -20 : 0);
      return [92 + v, 58 + v * 0.8, 34 + v * 0.5];
    }, 3);
    const skin = M(() => {
      const v = n(9);
      return [214 + v, 160 + v, 122 + v * 0.9];
    }, 3);
    const sleeve = M((x, y) => {
      const v = n(8) + ((x + y) % 2 ? 5 : -5);
      return [128 + v, 90 + v * 0.8, 58 + v * 0.6];
    }, 6);

    // Materiais de ferro (modelo escudo_de_ferro)
    const iron = M((x) => {
      let v = n(10) + (x % 6 === 0 ? -8 : 0);
      if (rnd() < 0.05) v += 34;
      if (rnd() < 0.03) v -= 28;
      return [120 + v, 124 + v, 134 + v];
    }, 1);
    const ironRim = M(() => {
      const v = n(10);
      return [86 + v, 90 + v, 100 + v];
    }, 2);
    const ironRivet = M(() => {
      const v = n(12);
      return [176 + v, 180 + v, 190 + v];
    }, 1);

    // Materiais de cobre (variante em brasão forjado em cobre)
    const copper = M((x) => {
      let v = n(10) + (x % 6 === 0 ? -8 : 0);
      if (rnd() < 0.05) v += 28;
      if (rnd() < 0.03) v -= 22;
      return [178 + v, 102 + v * 0.75, 58 + v * 0.55];
    }, 1);
    const copperRim = M(() => {
      const v = n(10);
      return [126 + v, 68 + v * 0.75, 38 + v * 0.55];
    }, 2);
    const copperRivet = M(() => {
      const v = n(12);
      return [222 + v, 152 + v * 0.8, 92 + v * 0.6];
    }, 1);

    const geo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geometrias.push(g);
      return g;
    };
    const bar = (
      p: THREE.Object3D,
      a: THREE.Vector3,
      b: THREE.Vector3,
      ra: number,
      rb: number,
      m: THREE.Material,
    ) => {
      const d = b.clone().sub(a);
      const q = new THREE.Mesh(geo(new THREE.CylinderGeometry(rb, ra, Math.max(0.001, d.length()), 6)), m);
      q.position.copy(a).addScaledVector(d, 0.5);
      q.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
      p.add(q);
      return q;
    };

    this.view.name = 'escudo_view';
    this.view.add(this.hold);
    this.hold.add(this.shield);
    // Mão dentro de `shield` para girar junto com o escudo na alça traseira
    this.shield.add(this.hand);
    this.shield.add(this.grupoMadeira);
    this.shield.add(this.grupoCobre);
    this.shield.add(this.grupoFerro);

    // ---------- 1) ESCUDO DE MADEIRA (redondo só de tábuas, sem metal) ----------
    const SR = 0.405;
    for (let i = -3; i <= 3; i++) {
      const x = i * 0.118;
      const hh = Math.sqrt(Math.max(0.001, SR * SR - Math.pow(Math.abs(x) + 0.059, 2)));
      const zOff = i % 2 ? 0.004 : -0.004;
      const q = bar(this.grupoMadeira, V(x, -hh, zOff), V(x, hh, zOff), 0.0685, 0.0685, i % 2 ? plankB : plankA);
      q.scale.z = 0.3;
    }
    // Bossa central de madeira e 6 cavilhas, sem metal
    bar(this.grupoMadeira, V(0, 0, -0.03), V(0, 0, -0.1), 0.11, 0.06, plankA);
    bar(this.grupoMadeira, V(0, 0, -0.1), V(0, 0, -0.125), 0.06, 0, plankA);
    bar(this.grupoMadeira, V(0, 0, 0.015), V(0, 0, 0.05), 0.1, 0.1, batten);
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3 + 0.5;
      bar(
        this.grupoMadeira,
        V(Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.015),
        V(Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.04),
        0.016,
        0.012,
        batten,
      );
    }
    // Duas travessas atrás amarrando as tábuas
    for (const y of [0.2, -0.2]) {
      const hw = Math.sqrt(SR * SR - y * y) - 0.02;
      bar(this.grupoMadeira, V(-hw, y, 0.03), V(hw, y, 0.03), 0.034, 0.034, batten).scale.y = 0.8;
    }
    // Alça traseira
    bar(this.grupoMadeira, V(-0.1, -0.1, 0.06), V(0.1, -0.1, 0.06), 0.024, 0.024, batten);
    for (const x of [-0.1, 0.1]) {
      bar(this.grupoMadeira, V(x, -0.1, 0.03), V(x, -0.1, 0.065), 0.034, 0.03, batten);
    }

    // ---------- 2) ESCUDOS EM BRASÃO (Ferro e Cobre) ----------
    const brasaoShape = new THREE.Shape();
    BRASAO_OUTLINE.forEach(([x, y], idx) => {
      if (idx === 0) brasaoShape.moveTo(x, y);
      else brasaoShape.lineTo(x, y);
    });
    const brasaoGeo = geo(new THREE.ExtrudeGeometry(brasaoShape, { depth: 0.035, bevelEnabled: false }));
    brasaoGeo.translate(0, 0, -0.0175);

    const montarBrasao = (
      grupo: THREE.Group,
      matCorpo: THREE.Material,
      matAro: THREE.Material,
      matRebite: THREE.Material,
    ) => {
      grupo.add(new THREE.Mesh(brasaoGeo, matCorpo));
      // Aro e nervuras frontais
      for (let i = 0; i < BRASAO_OUTLINE.length; i++) {
        const [x, y] = BRASAO_OUTLINE[i];
        const [x2, y2] = BRASAO_OUTLINE[(i + 1) % BRASAO_OUTLINE.length];
        bar(grupo, V(x, y, 0), V(x2, y2, 0), 0.02, 0.02, matAro).scale.z = 1.8;
      }
      bar(grupo, V(0, 0.43, -0.03), V(0, -0.5, -0.03), 0.024, 0.024, matAro).scale.z = 0.7;
      bar(grupo, V(-0.35, 0.2, -0.03), V(0.35, 0.2, -0.03), 0.024, 0.024, matAro).scale.z = 0.7;
      for (const [x, y] of BRASAO_REBITES) {
        bar(grupo, V(x, y, -0.03), V(x, y, -0.055), 0.02, 0.014, matRebite);
      }
      // Verso: pegador de madeira e duas tiras de couro
      bar(grupo, V(-0.11, -0.02, 0.07), V(0.11, -0.02, 0.07), 0.027, 0.027, batten);
      for (const x of [-0.11, 0.11]) {
        bar(grupo, V(x, -0.02, 0.02), V(x, -0.02, 0.07), 0.036, 0.03, batten);
        bar(grupo, V(x, -0.02, 0.0175), V(x, -0.02, 0.03), 0.04, 0.04, matRebite);
      }
      for (const [y, hw] of [
        [0.2, 0.3],
        [-0.2, 0.22],
      ] as const) {
        bar(grupo, V(-hw, y, 0.03), V(hw, y, 0.03), 0.03, 0.03, strap).scale.y = 0.4;
        for (const x of [-hw, hw]) {
          bar(grupo, V(x, y, 0.0175), V(x, y, 0.045), 0.026, 0.022, matRebite);
        }
      }
    };

    montarBrasao(this.grupoFerro, iron, ironRim, ironRivet);
    montarBrasao(this.grupoCobre, copper, copperRim, copperRivet);

    // Mão fechada na alça traseira (posição ajustada conforme o escudo ativo)
    this.hand.position.set(0, -0.105, 0.12);
    bar(this.hand, V(0.035, -0.06, 0.02), V(0.035, 0.06, 0.02), 0.047, 0.047, skin);
    for (let k = 0; k < 4; k++) {
      const y = -0.045 + k * 0.03;
      bar(this.hand, V(0.045, y, -0.005), V(0.005, y, -0.048), 0.017, 0.016, skin);
      bar(this.hand, V(0.005, y, -0.048), V(-0.038, y, -0.018), 0.016, 0.014, skin);
    }
    bar(this.hand, V(0.02, 0.05, 0.045), V(-0.036, 0.062, 0.01), 0.022, 0.017, skin);

    // Braço esquerdo + 2 tiras de couro no antebraço
    const link = (ra: number, rb: number, m: THREE.Material) => {
      const q = new THREE.Mesh(geo(new THREE.CylinderGeometry(rb, ra, 1, 6)), m);
      this.arm.add(q);
      return q;
    };
    this.upper = link(0.08, 0.058, sleeve);
    this.fore = link(0.064, 0.044, skin);
    this.elbowM = link(0.07, 0.07, sleeve);
    const bandGeo = geo(new THREE.CylinderGeometry(1, 1, 1, 6));
    for (let i = 0; i < 2; i++) {
      const band = new THREE.Mesh(bandGeo, strap);
      this.arm.add(band);
      this.bands.push(band);
    }

    this.aplicarVisibilidadeTipo();
    this.view.visible = false;
    this.arm.visible = false;
    this.cena.add(this.view);
    this.cena.add(this.arm);
  }

  private aplicarVisibilidadeTipo(): void {
    this.grupoMadeira.visible = this.tipoAtual === 'escudo_madeira';
    this.grupoCobre.visible = this.tipoAtual === 'escudo_cobre';
    this.grupoFerro.visible = this.tipoAtual === 'escudo_ferro';
    if (this.tipoAtual === 'escudo_madeira') {
      this.hand.position.set(0, -0.105, 0.12);
    } else {
      this.hand.position.set(0, -0.025, 0.12);
    }
  }

  definirTipo(tipo: TipoEscudoPrimeiraPessoa): void {
    if (this.tipoAtual === tipo) return;
    this.tipoAtual = tipo;
    this.aplicarVisibilidadeTipo();
  }

  private stretch(q: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void {
    const d = b.clone().sub(a);
    q.position.copy(a).addScaledVector(d, 0.5);
    q.scale.y = Math.max(0.001, d.length());
    q.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  }

  private placeArm(halfW: number): void {
    this.arm.visible = this.view.visible;
    if (!this.arm.visible) return;
    this.view.updateMatrixWorld(true);
    const wrist = this.hand.localToWorld(V(0.045, -0.015, 0.045));
    const shoulder = V(-halfW * 0.7, -0.5, 0.25);
    const elbow = shoulder.clone().lerp(wrist, 0.5).add(V(-0.07, -0.07, 0));
    this.stretch(this.upper, shoulder, elbow);
    this.stretch(this.fore, elbow, wrist);
    const posicoesTira = [0.3, 0.68];
    for (let i = 0; i < this.bands.length; i++) {
      const f = posicoesTira[i];
      const b = this.bands[i];
      const q = 0.064 - 0.02 * f + 0.012;
      b.position.copy(elbow).lerp(wrist, f);
      b.quaternion.copy(this.fore.quaternion);
      b.scale.set(q, 0.055, q);
    }
    this.elbowM.position.copy(elbow);
    this.elbowM.scale.y = 0.08;
    this.elbowM.quaternion.copy(this.fore.quaternion);
  }

  atualizar(dt: number, andando: boolean, visivel: boolean, aspecto: number): void {
    this.tempo += dt;
    const t = this.tempo;
    this.ativa = visivel;
    this.view.visible = visivel;
    if (!visivel) {
      this.arm.visible = false;
      return;
    }

    const halfW = 0.577 * aspecto;
    this.hold.position.set(0, 0, 0);
    this.hold.rotation.set(0, 0, 0);
    this.shield.position.set(0, 0, 0);
    this.shield.rotation.set(-0.12, -0.5, 0.06);
    this.hand.rotation.set(0, 0, Math.PI / 2);

    // Espelha no eixo X para o lado esquerdo da tela (mão esquerda)
    this.view.scale.set(-1, 1, 1);

    this.low += ((andando ? 1 : 0) - this.low) * Math.min(1, dt * 8);
    this.view.position.set(-Math.min(0.5, halfW * 0.64), -0.32 - this.low * 0.2, -0.95);
    this.hold.position.y = Math.sin(t * 1.8) * 0.008;
    this.hold.rotation.z = Math.sin(t * 0.9) * 0.01;
    if (andando) {
      const a = t * 7;
      this.hold.position.x = Math.sin(a) * 0.02;
      this.hold.position.y = -Math.abs(Math.cos(a)) * 0.035;
      this.hold.rotation.z = Math.sin(a) * 0.03;
    }

    this.placeArm(halfW);
  }

  estaVisivel(): boolean {
    return this.ativa;
  }

  dispose(): void {
    this.cena.remove(this.view);
    this.cena.remove(this.arm);
    for (const g of this.geometrias) g.dispose();
    for (const m of this.materiais) m.dispose();
    for (const t of this.texturas) t.dispose();
  }
}
