/**
 * Peixes 3D nadando abaixo da linha d'água e sistema de pesca/combate aquático.
 * Modelos hexagonais/pentagonais low-poly:
 *   - 'p' pequeno laranja (escala 0.45)
 *   - 'm' médio azul (escala 1.0)
 *   - 'g' grande verde (escala 1.9)
 * Peixes mortos boiam de lado na superfície da água e podem ser coletados com clique.
 */

import * as THREE from 'three';
import { classificarSpawnPeixePorLargura } from '../jogo/pescaLogica';
import { ALTURA_AGUA_MAR } from '../tipos';
import type { Ponto3D } from './combateLogica';
import type { InfoAmostraMundoCriatura } from './gerenciadorCriaturas';

export type TipoPeixe = 'p' | 'm' | 'g';

export interface ResultadoAtaquePeixe {
  id: number;
  tipo: TipoPeixe;
  x: number;
  y: number;
  z: number;
  nivelAgua: number;
  dano: number;
  morreu: boolean;
  quantidadePeixe: number;
}

export interface ResultadoAlvoPeixeMorto {
  id: number;
  tipo: TipoPeixe;
  quantidadePeixe: number;
  dist: number;
}

export interface ResultadoCapturaPesca {
  tipo: TipoPeixe;
  x: number;
  y: number;
  z: number;
  nivelAgua: number;
  quantidadePeixe: number;
}

interface ConfigPeixe {
  escala: number;
  velocidadeAnim: number;
  velocidadeNado: number;
  profundidadeMin: number;
  profundidadeMax: number;
  peso: number;
  vida: number;
}

const CONFIG_PEIXES: Record<TipoPeixe, ConfigPeixe> = {
  p: { escala: 0.45, velocidadeAnim: 1.6, velocidadeNado: 1.15, profundidadeMin: 0.12, profundidadeMax: 0.20, peso: 0.45, vida: 4 },
  m: { escala: 1.0, velocidadeAnim: 1.15, velocidadeNado: 0.85, profundidadeMin: 0.21, profundidadeMax: 0.30, peso: 0.35, vida: 6 },
  g: { escala: 1.9, velocidadeAnim: 0.75, velocidadeNado: 0.58, profundidadeMin: 0.36, profundidadeMax: 0.48, peso: 0.2, vida: 7 },
};

interface PeixeAtivo {
  id: number;
  tipo: TipoPeixe;
  root: THREE.Group;
  body: THREE.Group;
  jaw: THREE.Group;
  t1: THREE.Group;
  t2: THREE.Group;
  finL: THREE.Group;
  finR: THREE.Group;
  x: number;
  y: number;
  z: number;
  yaw: number;
  alvoYaw: number;
  nivelAgua: number;
  profAlvo: number;
  fase: number;
  tempoCurva: number;
  tempoFuga: number;
  tempoDesvio: number;
  direcaoDesvio: 1 | -1;
  ultimoX: number;
  ultimoZ: number;
  tempoTravado: number;
  vida: number;
  speedAnim: number;
  speedNado: number;
  morto: boolean;
  tempoMorto: number;
}

const MAX_PEIXES_ATIVOS = 18;
const RAIO_SPAWN_MIN = 3;
const RAIO_SPAWN_MAX = 40;
const RAIO_DESPAWN = 58;
export const RAIO_FUGA_PEIXE = 8.5;
export const RAIO_ALERTA_ATAQUE_AGUA = 20.0;
const COLUNA_MINIMA_SPAWN = 0.20;
const TEMPO_DESPAWN_PEIXE_MORTO = 90.0;
const UP = new THREE.Vector3(0, 1, 0);

function criarRng(semente: number): () => number {
  let s = semente;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

function colunaMinimaParaTipo(tipo: TipoPeixe): number {
  const esc = CONFIG_PEIXES[tipo].escala;
  return Math.max(0.20, (0.17 + 0.13) * esc + 0.05);
}

function sortearTipoPeixePorColuna(coluna: number, raroMult = 1): TipoPeixe {
  if (coluna < colunaMinimaParaTipo('m')) return 'p';
  const multM = Math.max(1, raroMult);
  const multG = multM * multM;
  if (coluna < colunaMinimaParaTipo('g')) {
    const pesoM = CONFIG_PEIXES.m.peso * multM;
    const t = CONFIG_PEIXES.p.peso + pesoM;
    return Math.random() * t < CONFIG_PEIXES.p.peso ? 'p' : 'm';
  }
  const pesoP = CONFIG_PEIXES.p.peso;
  const pesoM = CONFIG_PEIXES.m.peso * multM;
  const pesoG = CONFIG_PEIXES.g.peso * multG;
  const r = Math.random() * (pesoP + pesoM + pesoG);
  if (r < pesoP) return 'p';
  if (r < pesoP + pesoM) return 'm';
  return 'g';
}

function calcularProfundidadeTopoSubmerso(tipo: TipoPeixe, coluna: number, profAlvo?: number): {
  minProf: number;
  profSegura: number;
} {
  const cfg = CONFIG_PEIXES[tipo];
  const minProf = 0.17 * cfg.escala + 0.04;
  const margemFundo = 0.13 * cfg.escala + 0.025;
  const baseAlvo =
    profAlvo ??
    cfg.profundidadeMin + Math.random() * (cfg.profundidadeMax - cfg.profundidadeMin);
  const maxProfNoLeito = Math.max(minProf, coluna - margemFundo);
  const profSegura = Math.min(Math.max(minProf, baseAlvo), maxProfNoLeito);
  return { minProf, profSegura };
}

function anguloDiff(a: number, b: number): number {
  let d = (b - a + Math.PI) % (Math.PI * 2);
  if (d < 0) d += Math.PI * 2;
  return d - Math.PI;
}

/** Distância mínima ao quadrado entre dois segmentos 3D (P1->Q1 e P2->Q2). */
function distSegSegSq(
  p1x: number, p1y: number, p1z: number,
  q1x: number, q1y: number, q1z: number,
  p2x: number, p2y: number, p2z: number,
  q2x: number, q2y: number, q2z: number,
): { distSq: number; s: number } {
  const d1x = q1x - p1x;
  const d1y = q1y - p1y;
  const d1z = q1z - p1z;
  const d2x = q2x - p2x;
  const d2y = q2y - p2y;
  const d2z = q2z - p2z;
  const rx = p1x - p2x;
  const ry = p1y - p2y;
  const rz = p1z - p2z;

  const a = d1x * d1x + d1y * d1y + d1z * d1z;
  const e = d2x * d2x + d2y * d2y + d2z * d2z;
  const f = d2x * rx + d2y * ry + d2z * rz;
  const EPS = 1e-8;

  let s = 0;
  let t = 0;

  if (a <= EPS && e <= EPS) {
    return { distSq: rx * rx + ry * ry + rz * rz, s: 0 };
  }
  if (a <= EPS) {
    s = 0;
    t = Math.max(0, Math.min(1, f / e));
  } else {
    const c = d1x * rx + d1y * ry + d1z * rz;
    if (e <= EPS) {
      t = 0;
      s = Math.max(0, Math.min(1, -c / a));
    } else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z;
      const denom = a * e - b * b;
      if (denom > EPS) {
        s = Math.max(0, Math.min(1, (b * f - c * e) / denom));
      } else {
        s = 0;
      }
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = Math.max(0, Math.min(1, -c / a));
      } else if (t > 1) {
        t = 1;
        s = Math.max(0, Math.min(1, (b - c) / a));
      }
    }
  }

  const c1x = p1x + d1x * s;
  const c1y = p1y + d1y * s;
  const c1z = p1z + d1z * s;
  const c2x = p2x + d2x * t;
  const c2y = p2y + d2y * t;
  const c2z = p2z + d2z * t;
  const dx = c1x - c2x;
  const dy = c1y - c2y;
  const dz = c1z - c2z;
  return { distSq: dx * dx + dy * dy + dz * dz, s };
}

/**
 * Testa colisão exata entre um segmento 3D (ponta da lança ou trajetória da flecha)
 * e o corpo orientado do peixe (eixo cauda->boca).
 */
function testarColisaoCorpoPeixe(
  p: PeixeAtivo,
  origem: Ponto3D,
  fim: Ponto3D,
  raioProjetil: number,
): number | null {
  const esc = CONFIG_PEIXES[p.tipo].escala;
  const dirX = Math.sin(p.yaw);
  const dirZ = Math.cos(p.yaw);
  const pCaudaX = p.x - dirX * (0.19 * esc);
  const pCaudaZ = p.z - dirZ * (0.19 * esc);
  const pBocaX = p.x + dirX * (0.24 * esc);
  const pBocaZ = p.z + dirZ * (0.24 * esc);

  // Raio exato próximo à espessura visual do corpo (0.11 * escala)
  const raioCorpo = 0.115 * esc + raioProjetil;
  const res = distSegSegSq(
    origem.x, origem.y, origem.z,
    fim.x, fim.y, fim.z,
    pCaudaX, p.y, pCaudaZ,
    pBocaX, p.y, pBocaZ,
  );
  if (res.distSq <= raioCorpo * raioCorpo) {
    return res.s;
  }
  return null;
}

/** Mede a menor largura contígua de água (em tiles) passando por (sx, sz). */
export function medirLarguraCorpoAgua(
  sx: number,
  sz: number,
  amostrarMundo: (x: number, z: number) => InfoAmostraMundoCriatura | null,
): number {
  const cx = Math.floor(sx) + 0.5;
  const cz = Math.floor(sz) + 0.5;
  const maxPassos = 4;

  const contarEixo = (dx: number, dz: number): number => {
    let total = 1;
    for (let passo = 1; passo <= maxPassos; passo++) {
      const am = amostrarMundo(cx + dx * passo, cz + dz * passo);
      if (am && am.ehAgua) total++;
      else break;
    }
    for (let passo = 1; passo <= maxPassos; passo++) {
      const am = amostrarMundo(cx - dx * passo, cz - dz * passo);
      if (am && am.ehAgua) total++;
      else break;
    }
    return total;
  };

  const wX = contarEixo(1, 0);
  const wZ = contarEixo(0, 1);
  return Math.min(wX, wZ);
}

export class GerenciadorPeixes {
  readonly grupo = new THREE.Group();

  private readonly peixes: PeixeAtivo[] = [];
  private readonly texturas: THREE.CanvasTexture[] = [];
  private readonly materiais: THREE.Material[] = [];

  private readonly matOrange: THREE.MeshPhongMaterial;
  private readonly matBlue: THREE.MeshPhongMaterial;
  private readonly matGreen: THREE.MeshPhongMaterial;
  private readonly matCream: THREE.MeshPhongMaterial;
  private readonly matFinO: THREE.MeshPhongMaterial;
  private readonly matFinB: THREE.MeshPhongMaterial;
  private readonly matFinG: THREE.MeshPhongMaterial;
  private readonly matWhite: THREE.MeshPhongMaterial;
  private readonly matBlack: THREE.MeshPhongMaterial;

  private timerSpawn = 0;
  private nextId = 1;

  constructor() {
    const rnd = criarRng(7);
    const n = (a: number) => (rnd() - 0.5) * 2 * a;

    const tex = (fn: (x: number, y: number) => [number, number, number], rep = 3) => {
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
      t.repeat.set(rep, 1);
      t.colorSpace = THREE.SRGBColorSpace;
      this.texturas.push(t);
      return t;
    };

    const skin = (
      c: [number, number, number],
      pat: (x: number, y: number) => [number, number, number] | 0,
    ) => {
      const mat = new THREE.MeshPhongMaterial({
        map: tex((x, y) => {
          const v = n(9);
          const p = pat(x, y) || c;
          return [p[0] + v, p[1] + v, p[2] + v];
        }, 3),
        flatShading: true,
        shininess: 0,
        specular: 0,
      });
      this.materiais.push(mat);
      return mat;
    };

    this.matOrange = skin([238, 122, 36], (_x, y) => (y % 16 < 3 ? [244, 238, 224] : 0));
    this.matBlue = skin([74, 138, 178], (x, y) => ((x + (y % 8 < 4 ? 0 : 4)) % 8 === 0 || y % 4 === 0 ? [150, 196, 214] : 0));
    this.matGreen = skin([70, 104, 72], (x, y) => ((x * 5 + y * 3) % 17 < 3 ? [34, 54, 40] : 0));
    this.matCream = skin([236, 224, 186], () => 0);
    this.matFinO = skin([232, 86, 30], () => 0);
    this.matFinB = skin([44, 88, 138], () => 0);
    this.matFinG = skin([164, 128, 52], () => 0);
    this.matWhite = skin([244, 242, 236], () => 0);
    this.matBlack = skin([20, 18, 20], () => 0);
  }

  private criarBar(
    pai: THREE.Object3D,
    a: THREE.Vector3,
    b: THREE.Vector3,
    ra: number,
    rb: number,
    mat: THREE.Material,
    radialSegs = 4,
  ): THREE.Mesh {
    const d = b.clone().sub(a);
    const len = Math.max(0.0005, d.length());
    const q = new THREE.Mesh(new THREE.CylinderGeometry(rb, ra, len, radialSegs), mat);
    q.position.copy(a).addScaledVector(d, 0.5);
    q.quaternion.setFromUnitVectors(UP, d.normalize());
    q.castShadow = false;
    q.receiveShadow = false;
    pai.add(q);
    return q;
  }

  private criarModeloPeixe(tipo: TipoPeixe): {
    root: THREE.Group;
    body: THREE.Group;
    jaw: THREE.Group;
    t1: THREE.Group;
    t2: THREE.Group;
    finL: THREE.Group;
    finR: THREE.Group;
  } {
    const cfg = CONFIG_PEIXES[tipo];
    const matCorpo = tipo === 'p' ? this.matOrange : tipo === 'm' ? this.matBlue : this.matGreen;
    const matFin = tipo === 'p' ? this.matFinO : tipo === 'm' ? this.matFinB : this.matFinG;

    const root = new THREE.Group();
    root.scale.setScalar(cfg.escala);
    const body = new THREE.Group();
    root.add(body);

    // Polígonos reduzidos: 4 anéis × 5 segmentos radiais
    const rings: Array<[number, number, number]> = [
      [-0.16, 0.036, 0],
      [-0.02, 0.095, 0],
      [0.10, 0.105, 0],
      [0.24, 0.022, -0.008],
    ];
    const s = rings.length - 1;
    const geo = new THREE.CylinderGeometry(1, 1, 1, 5, s);
    geo.rotateY(Math.PI / 10);
    geo.rotateX(Math.PI / 2);
    const P = geo.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const idx = Math.max(0, Math.min(s, Math.round((P.getZ(i) + 0.5) * s)));
      const [rz, r, cy] = rings[idx];
      P.setXYZ(i, P.getX(i) * r * 0.65, P.getY(i) * r + cy, rz);
    }
    const corpoMesh = new THREE.Mesh(geo, matCorpo);
    corpoMesh.castShadow = false;
    corpoMesh.receiveShadow = false;
    body.add(corpoMesh);

    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    this.criarBar(body, V(0, -0.05, -0.07), V(0, -0.035, 0.15), 0.04, 0.035, this.matCream, 4);

    const flat = (p: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number) => {
      const m = this.criarBar(p, a, b, ra, rb, matFin, 3);
      m.scale.x = 0.22;
      return m;
    };
    flat(body, V(0, 0.08, 0.04), V(0, 0.17, -0.06), 0.065, 0);
    flat(body, V(0, -0.07, -0.04), V(0, -0.13, -0.11), 0.035, 0);

    const finL = new THREE.Group();
    const finR = new THREE.Group();
    for (const d of [-1, 1]) {
      this.criarBar(body, V(d * 0.045, 0.02, 0.14), V(d * 0.064, 0.022, 0.143), 0.026, 0.024, this.matWhite, 4);
      this.criarBar(body, V(d * 0.06, 0.022, 0.146), V(d * 0.07, 0.022, 0.148), 0.014, 0.012, this.matBlack, 4);
      const f = d < 0 ? finR : finL;
      f.position.set(d * 0.065, -0.025, 0.06);
      body.add(f);
      const fm = this.criarBar(f, V(0, 0, 0), V(d * 0.05, -0.035, -0.08), 0.008, 0.035, matFin, 3);
      fm.scale.z = 0.3;
    }

    const jaw = new THREE.Group();
    jaw.position.set(0, -0.032, 0.15);
    body.add(jaw);
    this.criarBar(jaw, V(0, 0, 0), V(0, 0.002, 0.082), 0.032, 0.008, this.matCream, 3);

    const t1 = new THREE.Group();
    t1.position.set(0, 0, -0.15);
    body.add(t1);
    this.criarBar(t1, V(0, 0, 0.01), V(0, 0, -0.095), 0.038, 0.022, matCorpo, 4).scale.x = 0.65;

    const t2 = new THREE.Group();
    t2.position.set(0, 0, -0.09);
    t1.add(t2);
    flat(t2, V(0, 0, 0.01), V(0, 0.11, -0.12), 0.045, 0);
    flat(t2, V(0, 0, 0.01), V(0, -0.11, -0.12), 0.045, 0);

    return { root, body, jaw, t1, t2, finL, finR };
  }

  private removerPeixe(idx: number): void {
    const p = this.peixes[idx];
    this.grupo.remove(p.root);
    p.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry) {
        obj.geometry.dispose();
      }
    });
    this.peixes.splice(idx, 1);
  }

  limpar(): void {
    for (let i = this.peixes.length - 1; i >= 0; i--) {
      this.removerPeixe(i);
    }
    this.timerSpawn = 0;
  }

  private marcarPeixeMorto(p: PeixeAtivo): void {
    p.morto = true;
    p.tempoMorto = 0;
    p.tempoFuga = 0;
    p.vida = 0;
    const esc = CONFIG_PEIXES[p.tipo].escala;
    p.y = p.nivelAgua - 0.022 * esc;
    p.body.rotation.set(0, 0, 0);
    p.t1.rotation.set(0, 0, 0);
    p.t2.rotation.set(0, 0, 0);
    p.jaw.rotation.set(0, 0, 0);
    p.finL.rotation.set(0, 0, 0);
    p.finR.rotation.set(0, 0, 0);
    // Deita o peixe de lado boiando na água
    p.root.rotation.set(0, p.yaw, Math.PI * 0.5);
    p.root.position.set(p.x, p.y, p.z);
  }

  private contarPeixesVivos(): number {
    let n = 0;
    for (let i = 0; i < this.peixes.length; i++) {
      if (!this.peixes[i].morto) n++;
    }
    return n;
  }

  private tentarCriarPeixeEm(
    sx: number,
    sz: number,
    am: InfoAmostraMundoCriatura | null,
    amostrarMundo: (x: number, z: number) => InfoAmostraMundoCriatura | null,
  ): boolean {
    if (!am || !am.ehAgua) return false;
    const nivelAgua = am.alturaAgua ?? ALTURA_AGUA_MAR;
    const coluna = nivelAgua - am.altura;
    if (coluna < COLUNA_MINIMA_SPAWN) return false;

    const largura = medirLarguraCorpoAgua(sx, sz, amostrarMundo);
    const regra = classificarSpawnPeixePorLargura(largura);

    // Respeita o espaçamento mínimo para córregos (20 tiles) e rios/lagos médios (10 tiles)
    if (regra.distanciaMinima > 0) {
      const distMinSq = regra.distanciaMinima * regra.distanciaMinima;
      for (let i = 0; i < this.peixes.length; i++) {
        const outro = this.peixes[i];
        if (outro.morto) continue;
        const dx = outro.x - sx;
        const dz = outro.z - sz;
        if (dx * dx + dz * dz < distMinSq) return false;
      }
    }

    let tipo: TipoPeixe;
    if (regra.tipoPreferido === 'p') {
      tipo = 'p';
    } else if (regra.tipoPreferido === 'm') {
      tipo = coluna >= colunaMinimaParaTipo('m') ? 'm' : 'p';
    } else {
      tipo = sortearTipoPeixePorColuna(coluna, this.pescaRaroMult);
    }

    const cfg = CONFIG_PEIXES[tipo];
    const { profSegura } = calcularProfundidadeTopoSubmerso(tipo, coluna);
    const modelo = this.criarModeloPeixe(tipo);
    const y = nivelAgua - profSegura;
    const yaw = Math.random() * Math.PI * 2;

    modelo.root.position.set(sx, y, sz);
    modelo.root.rotation.y = yaw;
    this.grupo.add(modelo.root);

    this.peixes.push({
      id: this.nextId++,
      tipo,
      ...modelo,
      x: sx,
      y,
      z: sz,
      yaw,
      alvoYaw: yaw,
      nivelAgua,
      profAlvo: profSegura,
      fase: Math.random() * Math.PI * 2,
      tempoCurva: 2 + Math.random() * 4.5,
      tempoFuga: 0,
      tempoDesvio: 0,
      direcaoDesvio: Math.random() < 0.5 ? 1 : -1,
      ultimoX: sx,
      ultimoZ: sz,
      tempoTravado: 0,
      vida: cfg.vida,
      speedAnim: cfg.velocidadeAnim,
      speedNado: cfg.velocidadeNado * (0.85 + Math.random() * 0.3),
      morto: false,
      tempoMorto: 0,
    });
    return true;
  }

  /** Alerta os peixes vivos próximos (ao entrar na água ou após ataque na água). */
  alertarPeixesNaAgua(jogadorX: number, jogadorZ: number, raio = RAIO_FUGA_PEIXE): boolean {
    let alertou = false;
    for (let i = 0; i < this.peixes.length; i++) {
      const p = this.peixes[i];
      if (p.morto) continue;
      const dx = p.x - jogadorX;
      const dz = p.z - jogadorZ;
      if (Math.hypot(dx, dz) <= raio) {
        p.tempoFuga = Math.max(p.tempoFuga, 3.2);
        p.alvoYaw = Math.atan2(dx, dz);
        alertou = true;
      }
    }
    return alertou;
  }

  /** Verifica se existe pelo menos um peixe vivo nadando no tile indicado (com pequena margem). */
  temPeixeVivoNoTile(gx: number, gz: number, metadeMapa: number): boolean {
    return this.encontrarIdxPeixeVivoNoTile(gx, gz, metadeMapa) >= 0;
  }

  private encontrarIdxPeixeVivoNoTile(gx: number, gz: number, metadeMapa: number): number {
    const minX = gx - metadeMapa - 0.15;
    const maxX = gx - metadeMapa + 1.15;
    const minZ = gz - metadeMapa - 0.15;
    const maxZ = gz - metadeMapa + 1.15;
    for (let i = 0; i < this.peixes.length; i++) {
      const p = this.peixes[i];
      if (p.morto) continue;
      if (p.x >= minX && p.x <= maxX && p.z >= minZ && p.z <= maxZ) {
        return i;
      }
    }
    return -1;
  }

  /** Atrai suavemente um peixe vivo próximo para permanecer rondando o tile da boia durante a pesca. */
  atrairPeixeParaBoia(gx: number, gz: number, metadeMapa: number): void {
    const cx = gx - metadeMapa + 0.5;
    const cz = gz - metadeMapa + 0.5;
    let melhorIdx = -1;
    let melhorDist = Infinity;
    for (let i = 0; i < this.peixes.length; i++) {
      const p = this.peixes[i];
      if (p.morto || p.tempoFuga > 0) continue;
      const d = Math.hypot(p.x - cx, p.z - cz);
      if (d < 2.1 && d < melhorDist) {
        melhorDist = d;
        melhorIdx = i;
      }
    }
    if (melhorIdx >= 0) {
      const p = this.peixes[melhorIdx];
      if (melhorDist > 0.35) {
        p.alvoYaw = Math.atan2(cx - p.x, cz - p.z);
        p.tempoCurva = 1.4;
      }
    }
  }

  private pescaRaroMult = 1;

  definirPescaRaroMult(mult: number): void {
    this.pescaRaroMult = Math.max(1, mult);
  }

  /** Captura e remove o peixe pescado no tile da boia. */
  capturarPeixePorPesca(
    gx: number,
    gz: number,
    metadeMapa: number,
    pescaRaroMult = this.pescaRaroMult,
  ): ResultadoCapturaPesca | null {
    const cx = gx - metadeMapa + 0.5;
    const cz = gz - metadeMapa + 0.5;
    let idx = this.encontrarIdxPeixeVivoNoTile(gx, gz, metadeMapa);
    if (idx < 0) {
      // Fallback curto caso o peixe tenha cruzado a borda no exato instante da fisgada
      let melhorDist = 1.8;
      for (let i = 0; i < this.peixes.length; i++) {
        const p = this.peixes[i];
        if (p.morto) continue;
        const d = Math.hypot(p.x - cx, p.z - cz);
        if (d < melhorDist) {
          melhorDist = d;
          idx = i;
        }
      }
    }
    if (idx < 0) return null;
    const p = this.peixes[idx];
    const extraChance = Math.max(0, pescaRaroMult - 1);
    let quantidadePeixe = p.tipo === 'g' ? 2 : 1;
    if (extraChance > 0 && Math.random() < extraChance) {
      quantidadePeixe += 1;
    }
    const res: ResultadoCapturaPesca = {
      tipo: p.tipo,
      x: p.x,
      y: p.y,
      z: p.z,
      nivelAgua: p.nivelAgua,
      quantidadePeixe,
    };
    this.removerPeixe(idx);
    return res;
  }

  /**
   * Lanças matam peixes quando o jogador ataca SEM tocar na água, exigindo colisão exata
   * entre a ponta/haste da lança e o corpo do peixe. Após o primeiro ataque na água,
   * todos os outros peixes são alertados e fogem.
   */
  atingirPeixesPorLanca(
    origem: Ponto3D,
    direcao: Ponto3D,
    alcance: number,
    dano: number,
    jogadorNaAgua: boolean,
  ): ResultadoAtaquePeixe[] {
    if (jogadorNaAgua) {
      this.alertarPeixesNaAgua(origem.x, origem.z, RAIO_ALERTA_ATAQUE_AGUA);
      return [];
    }
    const lenDir = Math.hypot(direcao.x, direcao.y, direcao.z);
    if (lenDir < 1e-6 || alcance <= 0) return [];
    const dxN = direcao.x / lenDir;
    const dyN = direcao.y / lenDir;
    const dzN = direcao.z / lenDir;
    const pFim: Ponto3D = {
      x: origem.x + dxN * alcance,
      y: origem.y + dyN * alcance,
      z: origem.z + dzN * alcance,
    };

    let melhorIdx = -1;
    let melhorT = Infinity;

    for (let i = 0; i < this.peixes.length; i++) {
      const p = this.peixes[i];
      if (p.morto) continue;
      const t = testarColisaoCorpoPeixe(p, origem, pFim, 0.055);
      if (t !== null && t < melhorT) {
        melhorT = t;
        melhorIdx = i;
      }
    }

    if (melhorIdx < 0) return [];

    const p = this.peixes[melhorIdx];
    const danoFinal = Math.max(1, dano);
    p.vida -= danoFinal;
    const morreu = p.vida <= 0;
    const res: ResultadoAtaquePeixe = {
      id: p.id,
      tipo: p.tipo,
      x: p.x,
      y: p.y,
      z: p.z,
      nivelAgua: p.nivelAgua,
      dano: danoFinal,
      morreu,
      quantidadePeixe: p.tipo === 'g' ? 2 : 1,
    };

    if (morreu) {
      this.marcarPeixeMorto(p);
    } else {
      p.tempoFuga = Math.max(p.tempoFuga, 3.2);
      p.alvoYaw = Math.atan2(p.x - origem.x, p.z - origem.z);
    }

    // Após o primeiro ataque na água, alerta todos os outros peixes
    this.alertarPeixesNaAgua(p.x, p.z, RAIO_ALERTA_ATAQUE_AGUA);

    return [res];
  }

  /**
   * Testa colisão exata entre um projétil (flecha) e o corpo de peixes vivos.
   * Após o primeiro acerto na água, alerta todos os outros peixes.
   */
  atingirPeixePorProjetil(
    pInicio: Ponto3D,
    pFim: Ponto3D,
    dano: number,
  ): ResultadoAtaquePeixe | null {
    let melhorIdx = -1;
    let melhorT = Infinity;

    for (let i = 0; i < this.peixes.length; i++) {
      const p = this.peixes[i];
      if (p.morto) continue;
      const t = testarColisaoCorpoPeixe(p, pInicio, pFim, 0.035);
      if (t !== null && t < melhorT) {
        melhorT = t;
        melhorIdx = i;
      }
    }

    if (melhorIdx < 0) return null;

    const p = this.peixes[melhorIdx];
    const danoFinal = Math.max(1, dano);
    p.vida -= danoFinal;
    const morreu = p.vida <= 0;
    const res: ResultadoAtaquePeixe = {
      id: p.id,
      tipo: p.tipo,
      x: p.x,
      y: p.y,
      z: p.z,
      nivelAgua: p.nivelAgua,
      dano: danoFinal,
      morreu,
      quantidadePeixe: p.tipo === 'g' ? 2 : 1,
    };

    if (morreu) {
      this.marcarPeixeMorto(p);
    } else {
      p.tempoFuga = Math.max(p.tempoFuga, 3.2);
      p.alvoYaw = Math.atan2(p.x - pInicio.x, p.z - pInicio.z);
    }

    this.alertarPeixesNaAgua(p.x, p.z, RAIO_ALERTA_ATAQUE_AGUA);
    return res;
  }

  /** Busca um peixe morto boiando sob a mira para coleta com clique esquerdo. */
  buscarPeixeMortoAlvo(
    origem: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist = 4.4,
  ): ResultadoAlvoPeixeMorto | null {
    const lenDir = dir.length();
    if (lenDir < 1e-5) return null;
    const dxN = dir.x / lenDir;
    const dyN = dir.y / lenDir;
    const dzN = dir.z / lenDir;

    let melhor: PeixeAtivo | null = null;
    let melhorDist = Infinity;
    let melhorScore = Infinity;

    for (let i = 0; i < this.peixes.length; i++) {
      const p = this.peixes[i];
      if (!p.morto) continue;
      const rx = p.x - origem.x;
      const rz = p.z - origem.z;
      if (Math.abs(rx) > maxDist + 0.6 || Math.abs(rz) > maxDist + 0.6) continue;
      const ry = p.root.position.y - origem.y;

      const proj = rx * dxN + ry * dyN + rz * dzN;
      if (proj < 0.2 || proj > maxDist) continue;
      const distSq = rx * rx + ry * ry + rz * rz;
      const perpSq = distSq - proj * proj;
      const raio = Math.max(0.32, 0.34 * CONFIG_PEIXES[p.tipo].escala);
      if (perpSq > raio * raio) continue;

      const score = proj * 0.12 + Math.sqrt(Math.max(0, perpSq));
      if (score < melhorScore) {
        melhorScore = score;
        melhor = p;
        melhorDist = proj;
      }
    }

    if (!melhor) return null;
    return {
      id: melhor.id,
      tipo: melhor.tipo,
      quantidadePeixe: melhor.tipo === 'g' ? 2 : 1,
      dist: melhorDist,
    };
  }

  /** Remove o peixe morto da água ao ser coletado pelo jogador. */
  coletarPeixeMorto(id: number): { tipo: TipoPeixe; quantidadePeixe: number } | null {
    for (let i = 0; i < this.peixes.length; i++) {
      const p = this.peixes[i];
      if (p.id === id && p.morto) {
        const res = {
          tipo: p.tipo,
          quantidadePeixe: p.tipo === 'g' ? 2 : 1,
        };
        this.removerPeixe(i);
        return res;
      }
    }
    return null;
  }

  atualizar(
    dt: number,
    tempo: number,
    jogadorX: number,
    jogadorZ: number,
    amostrarMundo: (sx: number, sz: number) => InfoAmostraMundoCriatura | null,
    jogadorNaAgua = false,
    temObstaculo?: (sx: number, syMin: number, syMax: number, sz: number, raio: number) => boolean,
  ): void {
    // 1. Remove peixes muito distantes ou mortos há muito tempo
    for (let i = this.peixes.length - 1; i >= 0; i--) {
      const p = this.peixes[i];
      if (Math.hypot(p.x - jogadorX, p.z - jogadorZ) > RAIO_DESPAWN) {
        this.removerPeixe(i);
        continue;
      }
      if (p.morto) {
        p.tempoMorto += dt;
        if (p.tempoMorto >= TEMPO_DESPAWN_PEIXE_MORTO) {
          this.removerPeixe(i);
        }
      }
    }

    // 2. Gera novos peixes vivos respeitando a largura do corpo d'água
    this.timerSpawn -= dt;
    const vivos = this.contarPeixesVivos();
    if (this.timerSpawn <= 0 && vivos < MAX_PEIXES_ATIVOS) {
      this.timerSpawn = vivos < 6 ? 0.14 : 0.35;
      const maxCriadosNoCiclo = vivos < 8 ? 2 : 1;
      let criados = 0;
      for (let tentativa = 0; tentativa < 28 && criados < maxCriadosNoCiclo && vivos + criados < MAX_PEIXES_ATIVOS; tentativa++) {
        const ang = Math.random() * Math.PI * 2;
        const raioMaxTent = tentativa < 12 ? 20 : RAIO_SPAWN_MAX;
        const dist = RAIO_SPAWN_MIN + Math.random() * (raioMaxTent - RAIO_SPAWN_MIN);
        const sx = jogadorX + Math.cos(ang) * dist;
        const sz = jogadorZ + Math.sin(ang) * dist;
        if (this.tentarCriarPeixeEm(sx, sz, amostrarMundo(sx, sz), amostrarMundo)) {
          criados++;
        }
      }
    }

    const offsetsLeque = [
      0, 0.55, -0.55, 1.15, -1.15, 1.85, -1.85, Math.PI,
    ];

    // 3. Atualiza peixes mortos (boiando de lado) e vivos (nado suave / fuga)
    for (let i = 0; i < this.peixes.length; i++) {
      const p = this.peixes[i];
      const cfg = CONFIG_PEIXES[p.tipo];

      if (p.morto) {
        const bobMorto = Math.sin(tempo * 2.1 + p.fase) * 0.016;
        const yBoia = p.nivelAgua - 0.02 * cfg.escala + bobMorto;
        p.root.position.set(p.x, yBoia, p.z);
        p.root.rotation.set(0, p.yaw, Math.PI * 0.5);
        continue;
      }

      const minColuna = Math.max(COLUNA_MINIMA_SPAWN, Math.min(0.28, colunaMinimaParaTipo(p.tipo) * 0.85));
      const raioPeixe = Math.max(0.24, 0.32 * cfg.escala);

      const pontoLivre = (px: number, pz: number): boolean => {
        const amP = amostrarMundo(px, pz);
        if (!amP || !amP.ehAgua) return false;
        const niv = amP.alturaAgua ?? ALTURA_AGUA_MAR;
        const col = niv - amP.altura;
        if (col < minColuna) return false;
        if (temObstaculo) {
          const yMin = niv - minColuna;
          const yMax = niv + 0.15;
          if (temObstaculo(px, yMin, yMax, pz, raioPeixe)) return false;
        }
        return true;
      };

      const direcaoLivre = (yawDir: number, distMax: number): boolean => {
        const passo = Math.min(0.6, distMax * 0.5);
        for (let d = passo; d <= distMax + 0.01; d += passo) {
          const dd = Math.min(d, distMax);
          const px = p.x + Math.sin(yawDir) * dd;
          const pz = p.z + Math.cos(yawDir) * dd;
          if (!pontoLivre(px, pz)) return false;
        }
        return true;
      };

      const escolherRumoDesvio = (yawDesejado: number, preferirLongo: boolean): number => {
        let melhorYaw = yawDesejado + p.direcaoDesvio * 1.45;
        let melhorScore = -Infinity;

        for (let k = 0; k < offsetsLeque.length; k++) {
          const off = offsetsLeque[k];
          const cand = yawDesejado + off;
          if (!direcaoLivre(cand, 0.85)) continue;

          const livreMedio = direcaoLivre(cand, 1.55);
          const livreLongo = preferirLongo && direcaoLivre(cand, 2.35);
          if (!livreMedio && k === 0) continue;

          const mult = livreLongo ? 2.35 : livreMedio ? 1.55 : 0.85;
          const cx = p.x + Math.sin(cand) * mult;
          const cz = p.z + Math.cos(cand) * mult;
          const distJogCand = Math.hypot(cx - jogadorX, cz - jogadorZ);

          const bonusLado =
            off === 0 ? 0 : Math.sign(off) === p.direcaoDesvio ? 0.65 : 0;
          const penGiro = Math.abs(off) * 0.55;
          const score =
            (preferirLongo ? distJogCand * 1.25 : 0) +
            (livreMedio ? 2.5 : 0) +
            (livreLongo ? 1.8 : 0) +
            bonusLado -
            penGiro;

          if (score > melhorScore) {
            melhorScore = score;
            melhorYaw = cand;
          }
        }

        const diff = anguloDiff(yawDesejado, melhorYaw);
        if (Math.abs(diff) > 0.12) {
          p.direcaoDesvio = diff >= 0 ? 1 : -1;
        }
        return melhorYaw;
      };

      const dxJog = p.x - jogadorX;
      const dzJog = p.z - jogadorZ;
      const distJog = Math.hypot(dxJog, dzJog);
      if (jogadorNaAgua && distJog <= RAIO_FUGA_PEIXE) {
        p.tempoFuga = Math.max(p.tempoFuga, 2.8);
      } else if (p.tempoFuga > 0) {
        p.tempoFuga = Math.max(0, p.tempoFuga - dt);
      }

      if (p.tempoDesvio > 0) {
        p.tempoDesvio = Math.max(0, p.tempoDesvio - dt);
      }

      const emFuga = p.tempoFuga > 0;
      if (emFuga) {
        const yawDireto = distJog > 0.05 ? Math.atan2(dxJog, dzJog) : p.yaw;
        if (p.tempoDesvio <= 0) {
          if (direcaoLivre(yawDireto, 1.55)) {
            p.alvoYaw = yawDireto;
          } else {
            p.alvoYaw = escolherRumoDesvio(yawDireto, true);
            p.tempoDesvio = 0.75;
          }
        } else if (!direcaoLivre(p.alvoYaw, 0.95)) {
          p.alvoYaw = escolherRumoDesvio(p.alvoYaw, true);
          p.tempoDesvio = 0.75;
        }
      } else {
        p.tempoCurva -= dt;
        if (p.tempoCurva <= 0) {
          p.tempoCurva = 2.5 + Math.random() * 4.5;
          p.alvoYaw += (Math.random() - 0.5) * 1.9;
        }
        if (!direcaoLivre(p.yaw, 1.35)) {
          p.alvoYaw = escolherRumoDesvio(p.yaw, false);
          p.tempoCurva = 1.1;
        }
      }

      const velRot = emFuga ? 8.5 : 2.5;
      const velAtual = emFuga ? p.speedNado * 2.55 : p.speedNado;
      p.yaw += anguloDiff(p.yaw, p.alvoYaw) * Math.min(1, dt * velRot);
      let nx = p.x + Math.sin(p.yaw) * velAtual * dt;
      let nz = p.z + Math.cos(p.yaw) * velAtual * dt;

      if (!pontoLivre(nx, nz)) {
        const rumoDeslize = escolherRumoDesvio(p.alvoYaw, emFuga);
        p.alvoYaw = rumoDeslize;
        p.yaw = rumoDeslize;
        p.tempoDesvio = emFuga ? 0.8 : 0.45;
        nx = p.x + Math.sin(p.yaw) * velAtual * dt;
        nz = p.z + Math.cos(p.yaw) * velAtual * dt;
      }

      const amNovo = pontoLivre(nx, nz) ? amostrarMundo(nx, nz) : null;
      if (amNovo && amNovo.ehAgua) {
        const nivelAgua = amNovo.alturaAgua ?? ALTURA_AGUA_MAR;
        const coluna = nivelAgua - amNovo.altura;
        p.x = nx;
        p.z = nz;
        p.nivelAgua = nivelAgua;
        const { minProf, profSegura } = calcularProfundidadeTopoSubmerso(p.tipo, coluna, p.profAlvo);
        const yDesejado = Math.min(nivelAgua - minProf, nivelAgua - profSegura);
        p.y += (yDesejado - p.y) * Math.min(1, dt * 4.5);
        if (p.y > nivelAgua - minProf) {
          p.y = nivelAgua - minProf;
        }
      }

      p.tempoTravado += dt;
      if (p.tempoTravado >= 0.35) {
        const distAvancada = Math.hypot(p.x - p.ultimoX, p.z - p.ultimoZ);
        if (distAvancada < velAtual * 0.08) {
          p.direcaoDesvio = p.direcaoDesvio === 1 ? -1 : 1;
          p.alvoYaw = escolherRumoDesvio(p.yaw + p.direcaoDesvio * 1.3, emFuga);
          p.tempoDesvio = 0.9;
        }
        p.ultimoX = p.x;
        p.ultimoZ = p.z;
        p.tempoTravado = 0;
      }

      const speedAnimEfetiva = emFuga ? p.speedAnim * 1.95 : p.speedAnim;
      const t = tempo + p.fase;
      const a = t * speedAnimEfetiva * 8.5;
      const bob = Math.sin(t * speedAnimEfetiva * 1.8) * 0.025;
      const tetoMaxVisual = p.nivelAgua - (0.17 * cfg.escala + 0.01);
      const yRender = Math.min(tetoMaxVisual, p.y + bob);
      p.root.position.set(p.x, yRender, p.z);
      p.root.rotation.set(0, p.yaw, 0);
      p.body.rotation.y = Math.sin(a) * 0.095;
      p.t1.rotation.y = Math.sin(a - 1) * 0.34;
      p.t2.rotation.y = Math.sin(a - 2) * 0.48;
      p.jaw.rotation.x = 0.06 + Math.sin(t * speedAnimEfetiva * 4) * 0.06;
      const batida = Math.sin(t * speedAnimEfetiva * 5) * 0.3;
      p.finL.rotation.z = batida;
      p.finR.rotation.z = -batida;
    }
  }

  dispose(): void {
    this.limpar();
    for (const m of this.materiais) m.dispose();
    for (const tx of this.texturas) tx.dispose();
    this.materiais.length = 0;
    this.texturas.length = 0;
  }
}
