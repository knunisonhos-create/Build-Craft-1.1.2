/**
 * Acampamento medieval inicial (fogueira de pedras + saco de dormir),
 * portado fielmente do HTML anexado pelo usuário.
 *
 * Mantém uma única PointLight permanente no grupo para que NUM_POINT_LIGHTS
 * nunca mude em tempo de execução (evita recompilação de shaders).
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bloquearSeObjetoPesado } from './guardaPesoObjetos';
import { CATALOGO_CRIATURAS, type TipoCriatura } from './criaturas/catalogo';
import { criarCacheMateriaisEspecie } from './criaturas/helpersHex';

function mesclarGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const mesclada = mergeGeometries(geos, false);
  for (let i = 0; i < geos.length; i++) {
    geos[i].dispose();
  }
  if (!mesclada) {
    return new THREE.BoxGeometry(0.1, 0.1, 0.1);
  }
  return mesclada;
}

function geoBarraLocal(
  a: THREE.Vector3,
  b: THREE.Vector3,
  ra: number,
  rb: number,
): THREE.BufferGeometry {
  const d = b.clone().sub(a);
  const len = Math.max(0.001, d.length());
  const meio = a.clone().addScaledVector(d, 0.5);
  const geo = new THREE.CylinderGeometry(rb, ra, len, 6);
  const q = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    d.normalize(),
  );
  const m = new THREE.Matrix4().compose(
    meio,
    q,
    new THREE.Vector3(1, 1, 1),
  );
  geo.applyMatrix4(m);
  return geo;
}

function geoCaixaLocal(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.translate(x, y, z);
  return geo;
}

function criarRng(semente: number): () => number {
  let s = semente;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

function criarTexturaPixel(
  gerar: (x: number, y: number) => [number, number, number],
  rep = 1,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d');
  if (ctx) {
    const im = ctx.createImageData(32, 32);
    for (let j = 0; j < 32; j++) {
      for (let i = 0; i < 32; i++) {
        const p = gerar(i, j);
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
  t.repeat.set(rep, rep);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function criarBarra(
  pai: THREE.Object3D,
  a: THREE.Vector3,
  b: THREE.Vector3,
  ra: number,
  rb: number,
  mat: THREE.Material,
  geos: THREE.BufferGeometry[],
): THREE.Mesh {
  const d = b.clone().sub(a);
  const len = Math.max(0.001, d.length());
  const geo = new THREE.CylinderGeometry(rb, ra, len, 6);
  geos.push(geo);
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  m.castShadow = false;
  m.receiveShadow = false;
  pai.add(m);
  return m;
}

function criarCaixa(
  pai: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  geos: THREE.BufferGeometry[],
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  geos.push(geo);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = false;
  m.receiveShadow = false;
  pai.add(m);
  return m;
}

export interface RecursosFogueiraPadrao {
  texDirt: THREE.CanvasTexture;
  texStone: THREE.CanvasTexture;
  texBark: THREE.CanvasTexture;
  matDirt: THREE.MeshStandardMaterial;
  matStone: THREE.MeshStandardMaterial;
  matBark: THREE.MeshStandardMaterial;
  matFire1: THREE.MeshBasicMaterial;
  matFire2: THREE.MeshBasicMaterial;
  matSmoke: THREE.MeshBasicMaterial;
  geoFumaca: THREE.BoxGeometry;
  dispose(): void;
}

export interface InstanciaFogueiraPadrao {
  grupo: THREE.Group;
  chamas: THREE.Mesh[];
  fumacas: THREE.Mesh[];
  alvos: THREE.Object3D[];
  geos: THREE.BufferGeometry[];
  acesa: boolean;
}

export function criarRecursosFogueiraPadrao(): RecursosFogueiraPadrao {
  const rng = criarRng(11);
  const noise = (amp: number) => (rng() - 0.5) * 2 * amp;
  const toneTex = (r: number, g: number, b: number, amp: number, rep: number) =>
    criarTexturaPixel(() => {
      let v = noise(amp);
      if (rng() < 0.05) v -= 22;
      if (rng() < 0.03) v += 16;
      return [r + v, g + v, b + v * 0.7];
    }, rep);

  const texDirt = toneTex(104, 78, 52, 12, 3);
  const texStone = toneTex(122, 120, 112, 16, 1);
  const texBark = toneTex(86, 58, 36, 12, 1);

  const mkStd = (map: THREE.CanvasTexture) =>
    new THREE.MeshStandardMaterial({
      map,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0,
      flatShading: true,
      side: THREE.FrontSide,
    });

  const matDirt = mkStd(texDirt);
  matDirt.polygonOffset = true;
  matDirt.polygonOffsetFactor = -1;
  matDirt.polygonOffsetUnits = -1;
  const matStone = mkStd(texStone);
  const matBark = mkStd(texBark);
  const matFire1 = new THREE.MeshBasicMaterial({ color: 0xff7a1a });
  const matFire2 = new THREE.MeshBasicMaterial({ color: 0xffd34a });
  const matSmoke = new THREE.MeshBasicMaterial({
    color: 0x888888,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  const geoFumaca = new THREE.BoxGeometry(0.14, 0.14, 0.14);

  return {
    texDirt,
    texStone,
    texBark,
    matDirt,
    matStone,
    matBark,
    matFire1,
    matFire2,
    matSmoke,
    geoFumaca,
    dispose() {
      texDirt.dispose();
      texStone.dispose();
      texBark.dispose();
      matDirt.dispose();
      matStone.dispose();
      matBark.dispose();
      matFire1.dispose();
      matFire2.dispose();
      matSmoke.dispose();
      geoFumaca.dispose();
    },
  };
}

export function criarFogueiraPadrao(
  recursos: RecursosFogueiraPadrao,
  opcoes: {
    x?: number;
    y?: number;
    z?: number;
    yaw?: number;
    acesa?: boolean;
    seed?: number;
    nomeGuarda?: string;
    matHitbox?: THREE.Material;
    fogueiraId?: string;
  } = {},
): InstanciaFogueiraPadrao | null {
  const x = opcoes.x ?? 0;
  const y = opcoes.y ?? 0;
  const z = opcoes.z ?? 0;
  const yaw = opcoes.yaw ?? 0;
  const acesa = opcoes.acesa ?? false;
  const rng = criarRng(opcoes.seed ?? 17 + Math.abs(Math.round(x * 7 + z * 13)));
  const geos: THREE.BufferGeometry[] = [];
  const alvos: THREE.Object3D[] = [];
  const grupo = new THREE.Group();
  grupo.position.set(x, y, z);
  grupo.rotation.y = yaw;

  // Hitbox invisível para clique (quando interativa)
  if (opcoes.matHitbox && opcoes.fogueiraId) {
    const geoHit = new THREE.CylinderGeometry(0.68, 0.72, 0.85, 8);
    geos.push(geoHit);
    const hitbox = new THREE.Mesh(geoHit, opcoes.matHitbox);
    hitbox.position.set(0, 0.42, 0);
    hitbox.userData.interacao = 'fogueira';
    hitbox.userData.fogueiraId = opcoes.fogueiraId;
    grupo.add(hitbox);
    alvos.push(hitbox);
  }

  // 1. Círculo de terra batida sob as pedras da fogueira
  const geoTerra = geoBarraLocal(new THREE.Vector3(0, 0.005, 0), new THREE.Vector3(0, 0.032, 0), 1.05, 1.05);
  geos.push(geoTerra);
  const terra = new THREE.Mesh(geoTerra, recursos.matDirt);
  terra.castShadow = false;
  terra.receiveShadow = false;
  grupo.add(terra);

  // 2. Anel de pedras mesclado em 1 único Mesh
  const pecasPedra: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i * Math.PI * 2) / 9;
    const px = Math.cos(a) * 0.44;
    const pz = Math.sin(a) * 0.44;
    pecasPedra.push(
      geoBarraLocal(
        new THREE.Vector3(px, 0, pz),
        new THREE.Vector3(px, 0.1 + rng() * 0.06, pz),
        0.11,
        0.08,
      ),
    );
  }
  const geoPedras = mesclarGeos(pecasPedra);
  geos.push(geoPedras);
  const pedrasMesh = new THREE.Mesh(geoPedras, recursos.matStone);
  if (opcoes.fogueiraId) {
    pedrasMesh.userData.interacao = 'fogueira';
    pedrasMesh.userData.fogueiraId = opcoes.fogueiraId;
    alvos.push(pedrasMesh);
  }
  grupo.add(pedrasMesh);

  // 3. Toras cruzadas mescladas em 1 único Mesh
  const pecasToras: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.4;
    pecasToras.push(
      geoBarraLocal(
        new THREE.Vector3(Math.cos(a) * 0.3, 0.09, Math.sin(a) * 0.3),
        new THREE.Vector3(-Math.cos(a) * 0.1, 0.2, -Math.sin(a) * 0.1),
        0.06,
        0.05,
      ),
    );
  }
  const geoToras = mesclarGeos(pecasToras);
  geos.push(geoToras);
  const torasMesh = new THREE.Mesh(geoToras, recursos.matBark);
  if (opcoes.fogueiraId) {
    torasMesh.userData.interacao = 'fogueira';
    torasMesh.userData.fogueiraId = opcoes.fogueiraId;
    alvos.push(torasMesh);
  }
  grupo.add(torasMesh);

  // 4-5. Chamas mescladas por material (2 Meshes)
  const chamas: THREE.Mesh[] = [];
  for (let par = 0; par < 2; par++) {
    const pecasChama: THREE.BufferGeometry[] = [];
    for (let i = par; i < 4; i += 2) {
      const cx = Math.cos(i * 1.6) * 0.08;
      const cz = Math.sin(i * 1.6) * 0.08;
      pecasChama.push(
        geoBarraLocal(
          new THREE.Vector3(cx, 0.12, cz),
          new THREE.Vector3(cx, 0.62 - i * 0.05, cz),
          0.13,
          0,
        ),
      );
    }
    const geoChama = mesclarGeos(pecasChama);
    geos.push(geoChama);
    const chama = new THREE.Mesh(geoChama, par === 0 ? recursos.matFire1 : recursos.matFire2);
    chama.visible = acesa;
    grupo.add(chama);
    chamas.push(chama);
  }

  // 6-8. 3 cubos de fumaça (geometria compartilhada)
  const fumacas: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Mesh(recursos.geoFumaca, recursos.matSmoke);
    s.position.set(0, 0.7, 0);
    s.visible = acesa;
    grupo.add(s);
    fumacas.push(s);
  }

  if (bloquearSeObjetoPesado(grupo, opcoes.nomeGuarda ?? 'fogueira_colocada')) {
    for (const geo of geos) geo.dispose();
    return null;
  }

  return {
    grupo,
    chamas,
    fumacas,
    alvos,
    geos,
    acesa,
  };
}

export function definirFogueiraPadraoAcesa(inst: InstanciaFogueiraPadrao, acesa: boolean): void {
  inst.acesa = acesa;
  for (const f of inst.chamas) f.visible = acesa;
  for (const s of inst.fumacas) s.visible = acesa;
}

export function animarFogueiraPadrao(inst: InstanciaFogueiraPadrao, tempo: number): void {
  if (!inst.acesa) return;
  for (let i = 0; i < inst.chamas.length; i++) {
    const ch = inst.chamas[i];
    const s = 0.88 + 0.18 * Math.sin(tempo * 8.5 + i * 2.1);
    ch.scale.set(1 + 0.08 * Math.cos(tempo * 7 + i), s, 1 + 0.08 * Math.sin(tempo * 7.5 + i));
  }
  for (let i = 0; i < inst.fumacas.length; i++) {
    const u = (tempo * 0.35 + i / inst.fumacas.length) % 1;
    const s = inst.fumacas[i];
    s.position.set(
      Math.sin(tempo + i) * 0.1 * u * 3,
      0.7 + u * 1.8,
      Math.cos(tempo * 0.8 + i) * 0.1 * u * 3,
    );
    s.scale.setScalar(0.6 + u * 1.6);
    s.rotation.y = tempo + i;
  }
}

export function calcularIntensidadeLuzFogueira(
  fatorNoite: number,
  tempo: number,
  animar: boolean,
): number {
  const baseLuz = 5.0 + fatorNoite * 22.0;
  const oscilacao = animar
    ? 1 + 0.11 * Math.sin(tempo * 11) + 0.06 * Math.sin(tempo * 17)
    : 1;
  return baseLuz * oscilacao;
}

export interface RecursosBauPadrao {
  texChestWood: THREE.CanvasTexture | null;
  texIron: THREE.CanvasTexture | null;
  matChestWood: THREE.MeshStandardMaterial;
  matIron: THREE.MeshStandardMaterial;
  matBrass: THREE.MeshStandardMaterial;
  matHitbox: THREE.MeshBasicMaterial;
  dispose(): void;
}

export interface InstanciaBauPadrao {
  grupo: THREE.Group;
  tampa: THREE.Group;
  alvos: THREE.Object3D[];
  geos: THREE.BufferGeometry[];
}

export function criarRecursosBauPadrao(): RecursosBauPadrao {
  const rng = criarRng(11);
  const noise = (amp: number) => (rng() - 0.5) * 2 * amp;
  const hasDoc = typeof document !== 'undefined';

  const texChestWood = hasDoc
    ? criarTexturaPixel((_x, y) => {
        const plank = y % 8 === 0 ? -28 : 0;
        const v = noise(10) + plank;
        return [126 + v, 84 + v * 0.8, 46 + v * 0.6];
      }, 1)
    : null;

  const texIron = hasDoc
    ? criarTexturaPixel(() => {
        let v = noise(12);
        if (rng() < 0.05) v -= 22;
        if (rng() < 0.03) v += 16;
        return [96 + v, 100 + v, 108 + v * 0.7];
      }, 1)
    : null;

  const matChestWood = new THREE.MeshStandardMaterial({
    ...(texChestWood ? { map: texChestWood } : { color: 0x7e542e }),
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0,
    flatShading: true,
    side: THREE.FrontSide,
  });
  const matIron = new THREE.MeshStandardMaterial({
    ...(texIron ? { map: texIron } : { color: 0x60646c }),
    roughness: 0.8,
    metalness: 0.0,
    envMapIntensity: 0,
    flatShading: true,
    side: THREE.FrontSide,
  });
  const texBrass = hasDoc
    ? criarTexturaPixel((x, y) => {
        const risco = (x + y) % 9 === 0 ? 18 : y % 11 === 0 ? -16 : 0;
        const v = noise(10) + risco;
        return [226 + v, 178 + v * 0.85, 76 + v * 0.6];
      }, 1)
    : null;

  const matBrass = new THREE.MeshStandardMaterial({
    ...(texBrass ? { map: texBrass } : { color: 0xe2b24c }),
    roughness: 0.58,
    metalness: 0.25,
    envMapIntensity: 0,
    flatShading: true,
  });
  const matHitbox = new THREE.MeshBasicMaterial({
    visible: false,
  });

  return {
    texChestWood,
    texIron,
    matChestWood,
    matIron,
    matBrass,
    matHitbox,
    dispose() {
      texChestWood?.dispose();
      texIron?.dispose();
      texBrass?.dispose();
      matChestWood.dispose();
      matIron.dispose();
      matBrass.dispose();
      matHitbox.dispose();
    },
  };
}

export function criarBauMadeiraPadrao(
  recursos: RecursosBauPadrao,
  opcoes: {
    x?: number;
    y?: number;
    z?: number;
    yaw?: number;
    interacao?: string;
    bauId?: string;
    castShadow?: boolean;
    receiveShadow?: boolean;
    nomeGuarda?: string;
  } = {},
): InstanciaBauPadrao | null {
  const x = opcoes.x ?? 0;
  const y = opcoes.y ?? 0;
  const z = opcoes.z ?? 0;
  const yaw = opcoes.yaw ?? 0;
  const interacao = opcoes.interacao ?? 'bau_teste';
  const castShadow = Boolean(opcoes.castShadow);
  const receiveShadow = Boolean(opcoes.receiveShadow);

  const geos: THREE.BufferGeometry[] = [];
  const alvos: THREE.Object3D[] = [];
  const bau = new THREE.Group();
  bau.name = 'bau_madeira';
  bau.position.set(x, y, z);
  bau.rotation.y = yaw;

  const marcar = (obj: THREE.Object3D, nome: string) => {
    obj.name = nome;
    obj.userData.interacao = interacao;
    if (opcoes.bauId !== undefined) obj.userData.bauId = opcoes.bauId;
    alvos.push(obj);
  };

  const geoHit = new THREE.BoxGeometry(1.18, 0.88, 0.86);
  geos.push(geoHit);
  const hitbox = new THREE.Mesh(geoHit, recursos.matHitbox);
  hitbox.position.set(0, 0.44, 0);
  bau.add(hitbox);
  marcar(hitbox, 'bau_hitbox');

  // Base: 1 madeira + 1 ferro + 1 latão (mesclados)
  const geoBaseWood = geoCaixaLocal(0.96, 0.46, 0.6, 0, 0.23, 0);
  geos.push(geoBaseWood);
  const baseWood = new THREE.Mesh(geoBaseWood, recursos.matChestWood);
  baseWood.castShadow = castShadow;
  baseWood.receiveShadow = receiveShadow;
  bau.add(baseWood);
  marcar(baseWood, 'bau_base_madeira');

  const geoBaseIron = mesclarGeos([
    geoCaixaLocal(1.0, 0.06, 0.64, 0, 0.03, 0),
    geoCaixaLocal(0.07, 0.48, 0.64, -0.36, 0.24, 0),
    geoCaixaLocal(0.07, 0.48, 0.64, 0.36, 0.24, 0),
  ]);
  geos.push(geoBaseIron);
  const baseIron = new THREE.Mesh(geoBaseIron, recursos.matIron);
  baseIron.castShadow = castShadow;
  baseIron.receiveShadow = receiveShadow;
  bau.add(baseIron);
  marcar(baseIron, 'bau_base_ferro');

  const geoBaseBrass = geoCaixaLocal(0.14, 0.12, 0.05, 0, 0.4, 0.32);
  geos.push(geoBaseBrass);
  const baseBrass = new THREE.Mesh(geoBaseBrass, recursos.matBrass);
  bau.add(baseBrass);
  marcar(baseBrass, 'bau_base_latao');

  // Tampa articulada: 1 madeira + 1 ferro + 1 latão (mesclados)
  const tampa = new THREE.Group();
  tampa.name = 'bau_tampa';
  tampa.position.set(0, 0.46, -0.3);
  bau.add(tampa);

  const geoTampaWood = mesclarGeos([
    geoCaixaLocal(0.98, 0.18, 0.62, 0, 0.09, 0.3),
    geoCaixaLocal(0.94, 0.07, 0.42, 0, 0.2, 0.3),
  ]);
  geos.push(geoTampaWood);
  const tampaWood = new THREE.Mesh(geoTampaWood, recursos.matChestWood);
  tampaWood.castShadow = castShadow;
  tampaWood.receiveShadow = receiveShadow;
  tampa.add(tampaWood);
  marcar(tampaWood, 'bau_tampa_madeira');

  const geoTampaIron = mesclarGeos([
    geoCaixaLocal(0.07, 0.22, 0.65, -0.36, 0.1, 0.3),
    geoCaixaLocal(0.07, 0.08, 0.44, -0.36, 0.21, 0.3),
    geoCaixaLocal(0.07, 0.22, 0.65, 0.36, 0.1, 0.3),
    geoCaixaLocal(0.07, 0.08, 0.44, 0.36, 0.21, 0.3),
  ]);
  geos.push(geoTampaIron);
  const tampaIron = new THREE.Mesh(geoTampaIron, recursos.matIron);
  tampaIron.castShadow = castShadow;
  tampaIron.receiveShadow = receiveShadow;
  tampa.add(tampaIron);
  marcar(tampaIron, 'bau_tampa_ferro');

  const geoTampaBrass = geoCaixaLocal(0.1, 0.09, 0.05, 0, 0.03, 0.62);
  geos.push(geoTampaBrass);
  const tampaBrass = new THREE.Mesh(geoTampaBrass, recursos.matBrass);
  tampa.add(tampaBrass);
  marcar(tampaBrass, 'bau_tampa_latao');

  if (opcoes.nomeGuarda && bloquearSeObjetoPesado(bau, opcoes.nomeGuarda)) {
    for (const geo of geos) geo.dispose();
    return null;
  }

  return { grupo: bau, tampa, alvos, geos };
}

export class AcampamentoInicial {
  readonly grupo = new THREE.Group();
  private readonly grupoConstruido = new THREE.Group();
  private luzFogueiraAtiva = false;
  private luzFogueiraX = 0;
  private luzFogueiraY = 0;
  private luzFogueiraZ = 0;
  private luzFogueiraInt = 0;

  private readonly recursosFogueira: RecursosFogueiraPadrao;
  private readonly recursosBau: RecursosBauPadrao;
  private readonly texDirt: THREE.CanvasTexture;
  private readonly texStone: THREE.CanvasTexture;
  private readonly texBark: THREE.CanvasTexture;
  private readonly texCanvas: THREE.CanvasTexture;
  private readonly texWool: THREE.CanvasTexture;
  private readonly texLeather: THREE.CanvasTexture;
  private readonly texCasaWall: THREE.CanvasTexture;
  private readonly texCasaRoof: THREE.CanvasTexture;
  private readonly texCasaDoor: THREE.CanvasTexture;

  private readonly matDirt: THREE.MeshStandardMaterial;
  private readonly matStone: THREE.MeshStandardMaterial;
  private readonly matBark: THREE.MeshStandardMaterial;
  private readonly matCanvas: THREE.MeshStandardMaterial;
  private readonly matWool: THREE.MeshStandardMaterial;
  private readonly matLeather: THREE.MeshStandardMaterial;
  private readonly matChestWood: THREE.MeshStandardMaterial;
  private readonly matIron: THREE.MeshStandardMaterial;
  private readonly matBrass: THREE.MeshStandardMaterial;
  private readonly matCasaWall: THREE.MeshStandardMaterial;
  private readonly matCasaRoof: THREE.MeshStandardMaterial;
  private readonly matCasaDoor: THREE.MeshStandardMaterial;
  private readonly matCasaWindow: THREE.MeshStandardMaterial;
  private readonly matFire1: THREE.MeshBasicMaterial;
  private readonly matFire2: THREE.MeshBasicMaterial;
  private readonly matSmoke: THREE.MeshBasicMaterial;

  private readonly geometrias: THREE.BufferGeometry[] = [];
  private readonly chamas: THREE.Group[] = [];
  private readonly fumacas: THREE.Mesh[] = [];
  private readonly alvosInteracao: THREE.Object3D[] = [];
  private readonly matHitbox: THREE.MeshBasicMaterial;
  private readonly grupoSacosColocados = new THREE.Group();
  private readonly grupoFogueirasColocadas = new THREE.Group();
  private readonly grupoBausColocados = new THREE.Group();
  private readonly grupoCasasColocadas = new THREE.Group();
  private readonly grupoTendasColocadas = new THREE.Group();
  private readonly grupoGaiolasColocadas = new THREE.Group();
  private readonly sacosColocados = new Map<
    string,
    {
      id: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      grupo: THREE.Group;
      alvos: THREE.Object3D[];
      geos: THREE.BufferGeometry[];
    }
  >();
  private readonly fogueirasColocadas = new Map<
    string,
    {
      id: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      acesa: boolean;
      grupo: THREE.Group;
      chamas: THREE.Mesh[];
      fumacas: THREE.Mesh[];
      alvos: THREE.Object3D[];
      geos: THREE.BufferGeometry[];
    }
  >();
  private readonly bausColocados = new Map<
    string,
    {
      id: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      grupo: THREE.Group;
      tampa: THREE.Group;
      aberto: boolean;
      anguloTampa: number;
      alvos: THREE.Object3D[];
      geos: THREE.BufferGeometry[];
    }
  >();
  private readonly casasColocadas = new Map<
    string,
    {
      id: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      portaX: number;
      portaZ: number;
      grupo: THREE.Group;
      alvos: THREE.Object3D[];
      geos: THREE.BufferGeometry[];
    }
  >();
  private readonly tendasColocadas = new Map<
    string,
    {
      id: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      grupo: THREE.Group;
      alvos: THREE.Object3D[];
      geos: THREE.BufferGeometry[];
    }
  >();
  private readonly gaiolasColocadas = new Map<
    string,
    {
      id: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      aberta: boolean;
      animalTipo: TipoCriatura | null;
      grupo: THREE.Group;
      malhaAberta: THREE.Group;
      malhaFechada: THREE.Group;
      animalGrupo: THREE.Group | null;
      alvos: THREE.Object3D[];
      geos: THREE.BufferGeometry[];
    }
  >();
  private readonly geoFumacaCompartilhada = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  private grupoSacoInicial: THREE.Group | null = null;
  private alvosSacoInicial: THREE.Object3D[] = [];
  private sacoInicialVisivel = true;
  private grupoBauInicial: THREE.Group | null = null;
  private bauInicialVisivel = true;
  private fogueiraAcesa = true;
  private tampaBau: THREE.Group | null = null;
  private bauAberto = false;
  private anguloTampa = 0;
  private yFogueiraInicial = 0;

  centroX = 0;
  centroZ = 0;
  yawOrientacao = 0;
  sacoX = 0;
  sacoY = 0;
  sacoZ = 0;
  bauX = 0;
  bauY = 0;
  bauZ = 0;
  ativo = false;

  constructor() {
    this.grupo.add(this.grupoConstruido);
    this.grupo.add(this.grupoSacosColocados);
    this.grupo.add(this.grupoFogueirasColocadas);
    this.grupo.add(this.grupoBausColocados);
    this.grupo.add(this.grupoCasasColocadas);
    this.grupo.add(this.grupoTendasColocadas);
    this.grupo.add(this.grupoGaiolasColocadas);

    const rng = criarRng(11);
    const noise = (amp: number) => (rng() - 0.5) * 2 * amp;
    const toneTex = (r: number, g: number, b: number, amp: number, rep: number) =>
      criarTexturaPixel(() => {
        let v = noise(amp);
        if (rng() < 0.05) v -= 22;
        if (rng() < 0.03) v += 16;
        return [r + v, g + v, b + v * 0.7];
      }, rep);

    this.recursosFogueira = criarRecursosFogueiraPadrao();
    this.recursosBau = criarRecursosBauPadrao();
    this.texDirt = this.recursosFogueira.texDirt;
    this.texStone = this.recursosFogueira.texStone;
    this.texBark = this.recursosFogueira.texBark;
    this.texCanvas = toneTex(206, 192, 152, 9, 2);
    this.texWool = toneTex(150, 40, 36, 12, 1);
    this.texLeather = toneTex(104, 68, 40, 13, 1);
    this.texCasaWall = criarTexturaPixel((x, y) => {
      const faixa = Math.floor(y / 8);
      const juntaH = y % 8 === 0 ? -30 : 0;
      const juntaV = (x + faixa * 10) % 16 === 0 ? -16 : 0;
      const veio = ((x * 3 + y * 7) % 11) - 5;
      const alt = faixa % 2 === 0 ? 7 : -6;
      const v = noise(7) + juntaH + juntaV + veio + alt;
      return [160 + v, 112 + v * 0.82, 64 + v * 0.56];
    }, 2);
    this.texCasaRoof = criarTexturaPixel((x, y) => {
      const fileira = Math.floor(y / 6);
      const bordaH = y % 6 === 0 ? -24 : 0;
      const bordaV = (x + fileira * 6) % 8 === 0 ? -14 : 0;
      const v = noise(8) + bordaH + bordaV;
      return [92 + v, 54 + v * 0.72, 32 + v * 0.5];
    }, 2);
    this.texCasaDoor = criarTexturaPixel((x, y) => {
      const tabua = x % 8 === 0 ? -26 : 0;
      const trave = y === 8 || y === 23 ? -20 : 0;
      const v = noise(7) + tabua + trave;
      return [76 + v, 46 + v * 0.75, 24 + v * 0.5];
    }, 1);

    const mkStd = (
      map: THREE.CanvasTexture,
      side: THREE.Side = THREE.FrontSide,
      roughness = 1.0,
      metalness = 0.0,
    ) =>
      new THREE.MeshStandardMaterial({
        map,
        roughness,
        metalness,
        envMapIntensity: 0,
        flatShading: true,
        side,
      });

    this.matDirt = this.recursosFogueira.matDirt;
    this.matStone = this.recursosFogueira.matStone;
    this.matBark = this.recursosFogueira.matBark;
    this.matCanvas = mkStd(this.texCanvas, THREE.DoubleSide, 1.0, 0.0);
    this.matWool = mkStd(this.texWool, THREE.FrontSide, 1.0, 0.0);
    this.matLeather = mkStd(this.texLeather, THREE.FrontSide, 1.0, 0.0);
    this.matChestWood = this.recursosBau.matChestWood;
    this.matIron = this.recursosBau.matIron;
    this.matBrass = this.recursosBau.matBrass;
    this.matHitbox = this.recursosBau.matHitbox;
    this.matCasaWall = mkStd(this.texCasaWall, THREE.FrontSide, 0.94, 0.0);
    this.matCasaRoof = mkStd(this.texCasaRoof, THREE.FrontSide, 0.95, 0.0);
    this.matCasaDoor = mkStd(this.texCasaDoor, THREE.FrontSide, 0.88, 0.0);
    this.matCasaWindow = new THREE.MeshStandardMaterial({
      color: 0xffe49c,
      emissive: 0xffb44c,
      emissiveIntensity: 0.28,
      roughness: 0.45,
      metalness: 0.0,
      envMapIntensity: 0,
      flatShading: true,
    });

    this.matFire1 = this.recursosFogueira.matFire1;
    this.matFire2 = this.recursosFogueira.matFire2;
    this.matSmoke = this.recursosFogueira.matSmoke;
  }

  obterRecursosFogueira(): RecursosFogueiraPadrao {
    return this.recursosFogueira;
  }

  private criarMalhaSacoDormir(
    sacoId: string,
    x: number,
    y: number,
    z: number,
    yaw: number,
    geosOut: THREE.BufferGeometry[],
    alvosOut: THREE.Object3D[],
  ): THREE.Group {
    const bed = new THREE.Group();
    bed.position.set(x, y + 0.015, z);
    bed.rotation.y = yaw;

    const geoHit = new THREE.BoxGeometry(1.15, 0.55, 2.05);
    geosOut.push(geoHit);
    const hitbox = new THREE.Mesh(geoHit, this.matHitbox);
    hitbox.position.set(0, 0.25, 0);
    hitbox.userData.interacao = 'saco_dormir';
    hitbox.userData.sacoId = sacoId;
    bed.add(hitbox);
    alvosOut.push(hitbox);

    const base = criarCaixa(bed, 0.85, 0.05, 1.75, 0, 0.03, 0, this.matLeather, geosOut);
    const cobertor = criarCaixa(bed, 0.72, 0.1, 1.2, 0, 0.1, 0.18, this.matWool, geosOut);
    const travesseiro = criarCaixa(bed, 0.5, 0.1, 0.3, 0, 0.1, -0.62, this.matCanvas, geosOut);
    for (const m of [base, cobertor, travesseiro]) {
      m.userData.interacao = 'saco_dormir';
      m.userData.sacoId = sacoId;
    }
    alvosOut.push(base, cobertor, travesseiro);
    criarBarra(
      bed,
      new THREE.Vector3(-0.36, 0.12, 0.82),
      new THREE.Vector3(0.36, 0.12, 0.82),
      0.12,
      0.12,
      this.matWool,
      geosOut,
    );
    for (const rx of [-0.15, 0.15]) {
      criarBarra(
        bed,
        new THREE.Vector3(rx, 0.12, 0.78),
        new THREE.Vector3(rx, 0.12, 0.86),
        0.13,
        0.13,
        this.matLeather,
        geosOut,
      );
    }
    return bed;
  }

  limparSacosColocados(): void {
    for (const item of this.sacosColocados.values()) {
      this.grupoSacosColocados.remove(item.grupo);
      for (const geo of item.geos) geo.dispose();
    }
    this.sacosColocados.clear();
  }

  adicionarSacoColocado(id: string, x: number, y: number, z: number, yaw: number): void {
    this.removerSacoColocado(id);
    const geos: THREE.BufferGeometry[] = [];
    const alvos: THREE.Object3D[] = [];
    const grupo = this.criarMalhaSacoDormir(id, x, y, z, yaw, geos, alvos);
    this.grupoSacosColocados.add(grupo);
    this.sacosColocados.set(id, { id, x, y, z, yaw, grupo, alvos, geos });
  }

  removerSacoColocado(id: string): boolean {
    const item = this.sacosColocados.get(id);
    if (!item) return false;
    this.grupoSacosColocados.remove(item.grupo);
    for (const geo of item.geos) geo.dispose();
    this.sacosColocados.delete(id);
    return true;
  }

  listarSacosColocados(): Array<{ id: string; x: number; y: number; z: number; yaw: number }> {
    return Array.from(this.sacosColocados.values(), (s) => ({
      id: s.id,
      x: s.x,
      y: s.y,
      z: s.z,
      yaw: s.yaw,
    }));
  }

  obterPosicaoSacoPorId(sacoId: string): { x: number; y: number; z: number } | null {
    if (sacoId === 'inicial') {
      if (!this.ativo || !this.sacoInicialVisivel) return null;
      return { x: this.sacoX, y: this.sacoY, z: this.sacoZ };
    }
    const s = this.sacosColocados.get(sacoId);
    if (!s) return null;
    return { x: s.x, y: s.y, z: s.z };
  }

  definirSacoInicialVisivel(visivel: boolean): void {
    this.sacoInicialVisivel = visivel;
    if (this.grupoSacoInicial) {
      this.grupoSacoInicial.visible = visivel;
    }
  }

  estaSacoInicialVisivel(): boolean {
    return this.sacoInicialVisivel;
  }

  definirBauInicialVisivel(visivel: boolean): void {
    this.bauInicialVisivel = visivel;
    if (this.grupoBauInicial) {
      this.grupoBauInicial.visible = visivel;
    }
  }

  estaBauInicialVisivel(): boolean {
    return this.bauInicialVisivel;
  }

  limparFogueirasColocadas(): void {
    for (const item of this.fogueirasColocadas.values()) {
      this.grupoFogueirasColocadas.remove(item.grupo);
      for (const geo of item.geos) geo.dispose();
    }
    this.fogueirasColocadas.clear();
  }

  adicionarFogueiraColocada(
    id: string,
    x: number,
    y: number,
    z: number,
    yaw: number,
    acesa = false,
  ): void {
    this.removerFogueiraColocada(id);
    const inst = criarFogueiraPadrao(this.recursosFogueira, {
      x,
      y,
      z,
      yaw,
      acesa,
      nomeGuarda: 'fogueira_colocada',
      matHitbox: this.matHitbox,
      fogueiraId: id,
    });
    if (!inst) return;

    this.grupoFogueirasColocadas.add(inst.grupo);
    this.fogueirasColocadas.set(id, {
      id,
      x,
      y,
      z,
      yaw,
      acesa,
      grupo: inst.grupo,
      chamas: inst.chamas,
      fumacas: inst.fumacas,
      alvos: inst.alvos,
      geos: inst.geos,
    });
  }

  removerFogueiraColocada(id: string): boolean {
    const item = this.fogueirasColocadas.get(id);
    if (!item) return false;
    this.grupoFogueirasColocadas.remove(item.grupo);
    for (const geo of item.geos) geo.dispose();
    this.fogueirasColocadas.delete(id);
    return true;
  }

  definirFogueiraColocadaAcesa(id: string, acesa: boolean): boolean {
    const item = this.fogueirasColocadas.get(id);
    if (!item) return false;
    item.acesa = acesa;
    for (const f of item.chamas) f.visible = acesa;
    for (const s of item.fumacas) s.visible = acesa;
    return true;
  }

  listarFogueirasColocadas(): Array<{
    id: string;
    x: number;
    y: number;
    z: number;
    yaw: number;
    acesa: boolean;
  }> {
    return Array.from(this.fogueirasColocadas.values(), (f) => ({
      id: f.id,
      x: f.x,
      y: f.y,
      z: f.z,
      yaw: f.yaw,
      acesa: f.acesa,
    }));
  }

  obterPosicaoFogueiraPorId(fogueiraId: string): { x: number; y: number; z: number } | null {
    if (fogueiraId === 'inicial') {
      if (!this.ativo) return null;
      return { x: this.centroX, y: this.yFogueiraInicial, z: this.centroZ };
    }
    const f = this.fogueirasColocadas.get(fogueiraId);
    if (!f) return null;
    return { x: f.x, y: f.y, z: f.z };
  }

  limparBausColocados(): void {
    for (const item of this.bausColocados.values()) {
      this.grupoBausColocados.remove(item.grupo);
      for (const geo of item.geos) geo.dispose();
    }
    this.bausColocados.clear();
  }

  adicionarBauColocado(id: string, x: number, y: number, z: number, yaw: number): void {
    this.removerBauColocado(id);
    const inst = criarBauMadeiraPadrao(this.recursosBau, {
      x,
      y,
      z,
      yaw,
      interacao: 'bau_teste',
      bauId: id,
      nomeGuarda: 'bau_madeira_colocado',
    });
    if (!inst) return;

    this.grupoBausColocados.add(inst.grupo);
    this.bausColocados.set(id, {
      id,
      x,
      y,
      z,
      yaw,
      grupo: inst.grupo,
      tampa: inst.tampa,
      aberto: false,
      anguloTampa: 0,
      alvos: inst.alvos,
      geos: inst.geos,
    });
  }

  removerBauColocado(id: string): boolean {
    const item = this.bausColocados.get(id);
    if (!item) return false;
    this.grupoBausColocados.remove(item.grupo);
    for (const geo of item.geos) geo.dispose();
    this.bausColocados.delete(id);
    return true;
  }

  listarBausColocados(): Array<{ id: string; x: number; y: number; z: number; yaw: number }> {
    return Array.from(this.bausColocados.values(), (b) => ({
      id: b.id,
      x: b.x,
      y: b.y,
      z: b.z,
      yaw: b.yaw,
    }));
  }

  obterPosicaoBauPorId(bauId: string): { x: number; y: number; z: number } | null {
    if (bauId === 'inicial') {
      if (!this.ativo) return null;
      return { x: this.bauX, y: this.bauY, z: this.bauZ };
    }
    const b = this.bausColocados.get(bauId);
    if (!b) return null;
    return { x: b.x, y: b.y, z: b.z };
  }

  limparCasasColocadas(): void {
    for (const item of this.casasColocadas.values()) {
      this.grupoCasasColocadas.remove(item.grupo);
      for (const geo of item.geos) geo.dispose();
    }
    this.casasColocadas.clear();
  }

  adicionarCasaColocada(id: string, x: number, y: number, z: number, yaw: number): void {
    this.removerCasaColocada(id);
    const geos: THREE.BufferGeometry[] = [];
    const alvos: THREE.Object3D[] = [];
    const casa = new THREE.Group();
    casa.position.set(x, y, z);
    casa.rotation.y = yaw;

    const rotFacePlana = Math.PI / 6;

    const geoBase = new THREE.CylinderGeometry(2.35, 2.55, 2.4, 6);
    geoBase.rotateY(rotFacePlana);
    geoBase.translate(0, -1.15, 0);
    geos.push(geoBase);
    const base = new THREE.Mesh(geoBase, this.matStone);
    base.receiveShadow = true;
    casa.add(base);

    const geoParede = new THREE.CylinderGeometry(2.15, 2.25, 2.6, 6);
    geoParede.rotateY(rotFacePlana);
    geoParede.translate(0, 1.3, 0);
    geos.push(geoParede);
    const parede = new THREE.Mesh(geoParede, this.matCasaWall);
    parede.castShadow = true;
    parede.receiveShadow = true;
    casa.add(parede);

    const geoTelhado = new THREE.CylinderGeometry(0.18, 2.85, 1.9, 6);
    geoTelhado.rotateY(rotFacePlana);
    geoTelhado.translate(0, 3.45, 0);
    geos.push(geoTelhado);
    const telhado = new THREE.Mesh(geoTelhado, this.matCasaRoof);
    telhado.castShadow = true;
    casa.add(telhado);

    const geoChamine = new THREE.CylinderGeometry(0.26, 0.3, 1.25, 6);
    geoChamine.translate(0.95, 3.6, -0.5);
    geos.push(geoChamine);
    const chamine = new THREE.Mesh(geoChamine, this.matStone);
    chamine.castShadow = true;
    casa.add(chamine);

    const pecasJanelas: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      const angJan = side * (Math.PI / 3);
      const gj = new THREE.BoxGeometry(0.52, 0.52, 0.12);
      gj.rotateY(angJan);
      gj.translate(Math.sin(angJan) * 1.92, 1.55, Math.cos(angJan) * 1.92);
      pecasJanelas.push(gj);
    }
    const geoJanelas = mesclarGeos(pecasJanelas);
    geos.push(geoJanelas);
    casa.add(new THREE.Mesh(geoJanelas, this.matCasaWindow));

    const geoPorta = new THREE.BoxGeometry(0.85, 1.45, 0.16);
    geoPorta.translate(0, 0.72, 1.92);
    geos.push(geoPorta);
    const porta = new THREE.Mesh(geoPorta, this.matCasaDoor);
    porta.userData.interacao = 'casa_dormir';
    porta.userData.casaId = id;
    casa.add(porta);
    alvos.push(porta);

    const geoHitPorta = new THREE.BoxGeometry(1.16, 1.75, 0.48);
    geoHitPorta.translate(0, 0.85, 2.02);
    geos.push(geoHitPorta);
    const hitPorta = new THREE.Mesh(geoHitPorta, this.matHitbox);
    hitPorta.userData.interacao = 'casa_dormir';
    hitPorta.userData.casaId = id;
    casa.add(hitPorta);
    alvos.push(hitPorta);

    if (bloquearSeObjetoPesado(casa, 'casa_pequena_madeira')) {
      for (const geo of geos) geo.dispose();
      return;
    }

    const portaX = x + Math.sin(yaw) * 1.95;
    const portaZ = z + Math.cos(yaw) * 1.95;

    this.grupoCasasColocadas.add(casa);
    this.casasColocadas.set(id, {
      id,
      x,
      y,
      z,
      yaw,
      portaX,
      portaZ,
      grupo: casa,
      alvos,
      geos,
    });
  }

  removerCasaColocada(id: string): boolean {
    const item = this.casasColocadas.get(id);
    if (!item) return false;
    this.grupoCasasColocadas.remove(item.grupo);
    for (const geo of item.geos) geo.dispose();
    this.casasColocadas.delete(id);
    return true;
  }

  listarCasasColocadas(): Array<{ id: string; x: number; y: number; z: number; yaw: number }> {
    return Array.from(this.casasColocadas.values(), (c) => ({
      id: c.id,
      x: c.x,
      y: c.y,
      z: c.z,
      yaw: c.yaw,
    }));
  }

  obterPosicaoPortaCasaPorId(casaId: string): { x: number; y: number; z: number } | null {
    const c = this.casasColocadas.get(casaId);
    if (!c) return null;
    return { x: c.portaX, y: c.y, z: c.portaZ };
  }

  limparTendasColocadas(): void {
    for (const item of this.tendasColocadas.values()) {
      this.grupoTendasColocadas.remove(item.grupo);
      for (const geo of item.geos) geo.dispose();
    }
    this.tendasColocadas.clear();
  }

  adicionarTendaColocada(id: string, x: number, y: number, z: number, yaw: number): void {
    this.removerTendaColocada(id);
    const geos: THREE.BufferGeometry[] = [];
    const alvos: THREE.Object3D[] = [];
    const tenda = new THREE.Group();
    tenda.position.set(x, y, z);
    tenda.rotation.y = yaw;

    const marcar = (obj: THREE.Object3D) => {
      obj.userData.interacao = 'tenda_dormir';
      obj.userData.tendaId = id;
      alvos.push(obj);
    };

    const geoHit = new THREE.BoxGeometry(2.9, 2.2, 3.2);
    geoHit.translate(0, 1.1, 0);
    geos.push(geoHit);
    const hitbox = new THREE.Mesh(geoHit, this.matHitbox);
    tenda.add(hitbox);
    marcar(hitbox);

    // Piso em couro reforçado + tapete quente de lã no interior
    const geoBase = geoCaixaLocal(2.65, 0.08, 3.05, 0, 0.04, 0);
    geos.push(geoBase);
    const baseMesh = new THREE.Mesh(geoBase, this.matLeather);
    tenda.add(baseMesh);
    marcar(baseMesh);

    const geoTapete = mesclarGeos([
      geoCaixaLocal(1.45, 0.06, 2.15, 0, 0.1, 0.05),
      geoCaixaLocal(0.75, 0.12, 0.36, 0, 0.16, -0.78),
    ]);
    geos.push(geoTapete);
    const tapeteMesh = new THREE.Mesh(geoTapete, this.matWool);
    tenda.add(tapeteMesh);
    marcar(tapeteMesh);

    // Estrutura de madeira: postes frontais/traseiros, cumeeira e estacas
    const pecasMad: THREE.BufferGeometry[] = [
      geoBarraLocal(new THREE.Vector3(0, 0, -1.52), new THREE.Vector3(0, 2.25, -1.52), 0.055, 0.045),
      geoBarraLocal(new THREE.Vector3(0, 0, 1.52), new THREE.Vector3(0, 2.25, 1.52), 0.055, 0.045),
      geoBarraLocal(new THREE.Vector3(0, 2.22, -1.58), new THREE.Vector3(0, 2.22, 1.58), 0.05, 0.05),
    ];
    for (const sx of [-1.42, 1.42]) {
      for (const sz of [-1.35, 0, 1.35]) {
        pecasMad.push(
          geoBarraLocal(new THREE.Vector3(sx, 0, sz), new THREE.Vector3(sx * 0.92, 0.48, sz), 0.035, 0.025),
        );
      }
    }
    const geoPostes = mesclarGeos(pecasMad);
    geos.push(geoPostes);
    const postesMesh = new THREE.Mesh(geoPostes, this.matBark);
    tenda.add(postesMesh);
    marcar(postesMesh);

    // Lona espessa inclinada (paredes laterais + fundo fechado + abas abertas na frente)
    const lonaLat = new THREE.BoxGeometry(0.08, 2.55, 3.16);
    const matLonaE = lonaLat.clone();
    matLonaE.rotateZ(-0.56);
    matLonaE.translate(-0.74, 1.16, 0);
    const matLonaD = lonaLat.clone();
    matLonaD.rotateZ(0.56);
    matLonaD.translate(0.74, 1.16, 0);
    lonaLat.dispose();

    const fundoGeo = new THREE.CylinderGeometry(0.02, 1.48, 2.22, 3);
    fundoGeo.scale(1.0, 1.0, 0.14);
    fundoGeo.translate(0, 1.12, -1.48);

    const abaE = new THREE.BoxGeometry(0.72, 1.78, 0.07);
    abaE.rotateY(0.45);
    abaE.translate(-1.05, 0.92, 1.54);
    const abaD = new THREE.BoxGeometry(0.72, 1.78, 0.07);
    abaD.rotateY(-0.45);
    abaD.translate(1.05, 0.92, 1.54);

    const geoLona = mesclarGeos([matLonaE, matLonaD, fundoGeo, abaE, abaD]);
    geos.push(geoLona);
    const lonaMesh = new THREE.Mesh(geoLona, this.matCanvas);
    lonaMesh.castShadow = true;
    tenda.add(lonaMesh);
    marcar(lonaMesh);

    // Lanterna interna acolhedora (dispensa fogueira para aquecimento)
    const geoLanterna = new THREE.BoxGeometry(0.24, 0.28, 0.24);
    geoLanterna.translate(0, 1.88, -0.35);
    geos.push(geoLanterna);
    const lanterna = new THREE.Mesh(geoLanterna, this.matCasaWindow);
    tenda.add(lanterna);
    marcar(lanterna);

    if (bloquearSeObjetoPesado(tenda, 'tenda_grande_colocada')) {
      for (const geo of geos) geo.dispose();
      return;
    }

    this.grupoTendasColocadas.add(tenda);
    this.tendasColocadas.set(id, { id, x, y, z, yaw, grupo: tenda, alvos, geos });
  }

  removerTendaColocada(id: string): boolean {
    const item = this.tendasColocadas.get(id);
    if (!item) return false;
    this.grupoTendasColocadas.remove(item.grupo);
    for (const geo of item.geos) geo.dispose();
    this.tendasColocadas.delete(id);
    return true;
  }

  listarTendasColocadas(): Array<{ id: string; x: number; y: number; z: number; yaw: number }> {
    return Array.from(this.tendasColocadas.values(), (t) => ({
      id: t.id,
      x: t.x,
      y: t.y,
      z: t.z,
      yaw: t.yaw,
    }));
  }

  obterPosicaoTendaPorId(tendaId: string): { x: number; y: number; z: number } | null {
    const t = this.tendasColocadas.get(tendaId);
    if (!t) return null;
    return { x: t.x, y: t.y, z: t.z };
  }

  temTendaProxima(x: number, z: number, raio = 5.5): boolean {
    const r2 = raio * raio;
    for (const t of this.tendasColocadas.values()) {
      const dx = t.x - x;
      const dz = t.z - z;
      if (dx * dx + dz * dz <= r2) return true;
    }
    return false;
  }

  private descartarAnimalGaiola(grupo: THREE.Group | null): void {
    if (!grupo) return;
    grupo.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          for (const m of mesh.material) m?.dispose();
        } else {
          mesh.material?.dispose();
        }
      }
    });
  }

  limparGaiolasColocadas(): void {
    for (const item of this.gaiolasColocadas.values()) {
      this.grupoGaiolasColocadas.remove(item.grupo);
      this.descartarAnimalGaiola(item.animalGrupo);
      for (const geo of item.geos) geo.dispose();
    }
    this.gaiolasColocadas.clear();
  }

  private anexarAnimalGaiola(
    entry: {
      malhaFechada: THREE.Group;
      animalGrupo: THREE.Group | null;
      animalTipo: TipoCriatura | null;
    },
    animalTipo: TipoCriatura | null,
  ): void {
    if (entry.animalGrupo) {
      entry.malhaFechada.remove(entry.animalGrupo);
      this.descartarAnimalGaiola(entry.animalGrupo);
      entry.animalGrupo = null;
    }
    entry.animalTipo = animalTipo;
    if (!animalTipo) return;
    const def = CATALOGO_CRIATURAS[animalTipo];
    if (!def) return;
    const inst = def.criarModelo(criarCacheMateriaisEspecie(), false);
    const esc = Math.min(0.82, def.escala * 0.85);
    inst.root.scale.setScalar(esc);
    inst.root.position.set(0, 0.08, 0);
    entry.malhaFechada.add(inst.root);
    entry.animalGrupo = inst.root;
  }

  adicionarGaiolaColocada(
    id: string,
    x: number,
    y: number,
    z: number,
    yaw: number,
    aberta = true,
    animalTipo: TipoCriatura | null = null,
  ): void {
    this.removerGaiolaColocada(id);
    const geos: THREE.BufferGeometry[] = [];
    const alvos: THREE.Object3D[] = [];
    const grupo = new THREE.Group();
    grupo.position.set(x, y, z);
    grupo.rotation.y = yaw;

    const marcar = (obj: THREE.Object3D) => {
      obj.userData.interacao = 'gaiola_grande';
      obj.userData.gaiolaId = id;
      alvos.push(obj);
    };

    const geoHit = new THREE.BoxGeometry(2.8, 1.35, 2.8);
    geoHit.translate(0, 0.68, 0);
    geos.push(geoHit);
    const hitbox = new THREE.Mesh(geoHit, this.matHitbox);
    grupo.add(hitbox);
    marcar(hitbox);

    // 1. Malha ABERTA: cruz 3×3 estendida no chão (centro + 4 abas em madeira e ferro)
    const malhaAberta = new THREE.Group();
    malhaAberta.visible = aberta;
    grupo.add(malhaAberta);

    const pecasMadAberta: THREE.BufferGeometry[] = [
      // Centro 1x1
      geoCaixaLocal(1.02, 0.08, 1.02, 0, 0.04, 0),
      // 4 braços da cruz 3x3
      geoCaixaLocal(0.95, 0.06, 0.95, 0, 0.03, 1.02),
      geoCaixaLocal(0.95, 0.06, 0.95, 0, 0.03, -1.02),
      geoCaixaLocal(0.95, 0.06, 0.95, -1.02, 0.03, 0),
      geoCaixaLocal(0.95, 0.06, 0.95, 1.02, 0.03, 0),
    ];
    const geoMadAberta = mesclarGeos(pecasMadAberta);
    geos.push(geoMadAberta);
    const mMadAberta = new THREE.Mesh(geoMadAberta, this.matChestWood);
    malhaAberta.add(mMadAberta);
    marcar(mMadAberta);

    const pecasFerroAberta: THREE.BufferGeometry[] = [
      // Placa de gatilho central
      geoCaixaLocal(0.46, 0.04, 0.46, 0, 0.09, 0),
    ];
    const dirsCruz: Array<[number, number, boolean]> = [
      [0, 1, false],
      [0, -1, false],
      [-1, 0, true],
      [1, 0, true],
    ];
    for (const [dx, dz, rot] of dirsCruz) {
      for (const offset of [-0.28, 0, 0.28]) {
        const px = rot ? dx * 1.02 : offset;
        const pz = rot ? offset : dz * 1.02;
        const sx = rot ? 0.92 : 0.05;
        const sz = rot ? 0.05 : 0.92;
        pecasFerroAberta.push(geoCaixaLocal(sx, 0.05, sz, px, 0.075, pz));
      }
      // Aro na extremidade de cada braço
      pecasFerroAberta.push(
        geoCaixaLocal(rot ? 0.08 : 0.94, 0.07, rot ? 0.94 : 0.08, dx * 1.46, 0.08, dz * 1.46),
      );
    }
    const geoFerroAberta = mesclarGeos(pecasFerroAberta);
    geos.push(geoFerroAberta);
    const mFerroAberta = new THREE.Mesh(geoFerroAberta, this.matIron);
    malhaAberta.add(mFerroAberta);
    marcar(mFerroAberta);

    // 2. Malha FECHADA: gaiola erguida 1.38 × 1.35 × 1.38 com grades de ferro + animal capturado dentro
    const malhaFechada = new THREE.Group();
    malhaFechada.visible = !aberta;
    grupo.add(malhaFechada);

    const pecasMadFechada: THREE.BufferGeometry[] = [
      geoCaixaLocal(1.42, 0.08, 1.42, 0, 0.04, 0),
    ];
    for (const px of [-0.66, 0.66]) {
      for (const pz of [-0.66, 0.66]) {
        pecasMadFechada.push(geoCaixaLocal(0.11, 1.34, 0.11, px, 0.71, pz));
      }
    }
    // Vigas superiores de madeira
    pecasMadFechada.push(
      geoCaixaLocal(1.42, 0.09, 0.11, 0, 1.34, -0.66),
      geoCaixaLocal(1.42, 0.09, 0.11, 0, 1.34, 0.66),
      geoCaixaLocal(0.11, 0.09, 1.42, -0.66, 1.34, 0),
      geoCaixaLocal(0.11, 0.09, 1.42, 0.66, 1.34, 0),
    );
    const geoMadFechada = mesclarGeos(pecasMadFechada);
    geos.push(geoMadFechada);
    const mMadFechada = new THREE.Mesh(geoMadFechada, this.matChestWood);
    malhaFechada.add(mMadFechada);
    marcar(mMadFechada);

    const pecasFerroFechada: THREE.BufferGeometry[] = [];
    for (const v of [-0.4, -0.14, 0.14, 0.4]) {
      // Grades verticais frente/trás
      pecasFerroFechada.push(geoCaixaLocal(0.045, 1.24, 0.045, v, 0.68, -0.66));
      pecasFerroFechada.push(geoCaixaLocal(0.045, 1.24, 0.045, v, 0.68, 0.66));
      // Grades verticais esquerda/direita
      pecasFerroFechada.push(geoCaixaLocal(0.045, 1.24, 0.045, -0.66, 0.68, v));
      pecasFerroFechada.push(geoCaixaLocal(0.045, 1.24, 0.045, 0.66, 0.68, v));
      // Grades no teto
      pecasFerroFechada.push(geoCaixaLocal(0.045, 0.045, 1.28, v, 1.36, 0));
    }
    const geoFerroFechada = mesclarGeos(pecasFerroFechada);
    geos.push(geoFerroFechada);
    const mFerroFechada = new THREE.Mesh(geoFerroFechada, this.matIron);
    malhaFechada.add(mFerroFechada);
    marcar(mFerroFechada);

    if (bloquearSeObjetoPesado(grupo, 'gaiola_grande_colocada')) {
      for (const geo of geos) geo.dispose();
      return;
    }

    this.grupoGaiolasColocadas.add(grupo);
    const entry = {
      id,
      x,
      y,
      z,
      yaw,
      aberta,
      animalTipo,
      grupo,
      malhaAberta,
      malhaFechada,
      animalGrupo: null as THREE.Group | null,
      alvos,
      geos,
    };
    if (!aberta && animalTipo) {
      this.anexarAnimalGaiola(entry, animalTipo);
    }
    this.gaiolasColocadas.set(id, entry);
  }

  atualizarEstadoGaiola(id: string, aberta: boolean, animalTipo: TipoCriatura | null): boolean {
    const entry = this.gaiolasColocadas.get(id);
    if (!entry) return false;
    entry.aberta = aberta;
    entry.malhaAberta.visible = aberta;
    entry.malhaFechada.visible = !aberta;
    if (!aberta && animalTipo) {
      this.anexarAnimalGaiola(entry, animalTipo);
    } else {
      this.anexarAnimalGaiola(entry, null);
    }
    return true;
  }

  removerGaiolaColocada(id: string): boolean {
    const item = this.gaiolasColocadas.get(id);
    if (!item) return false;
    this.grupoGaiolasColocadas.remove(item.grupo);
    this.descartarAnimalGaiola(item.animalGrupo);
    for (const geo of item.geos) geo.dispose();
    this.gaiolasColocadas.delete(id);
    return true;
  }

  listarGaiolasColocadas(): Array<{
    id: string;
    x: number;
    y: number;
    z: number;
    yaw: number;
    aberta: boolean;
    animalTipo: TipoCriatura | null;
  }> {
    return Array.from(this.gaiolasColocadas.values(), (g) => ({
      id: g.id,
      x: g.x,
      y: g.y,
      z: g.z,
      yaw: g.yaw,
      aberta: g.aberta,
      animalTipo: g.animalTipo,
    }));
  }

  obterPosicaoGaiolaPorId(gaiolaId: string): { x: number; y: number; z: number } | null {
    const g = this.gaiolasColocadas.get(gaiolaId);
    if (!g) return null;
    return { x: g.x, y: g.y, z: g.z };
  }

  definirFogueiraAcesa(acesa: boolean): void {
    this.fogueiraAcesa = acesa;
    for (const f of this.chamas) f.visible = acesa;
    for (const s of this.fumacas) s.visible = acesa;
    if (!acesa && this.fogueirasColocadas.size === 0) {
      this.luzFogueiraAtiva = false;
      this.luzFogueiraInt = 0;
    }
  }

  estaFogueiraAcesa(): boolean {
    return this.fogueiraAcesa;
  }

  temObjetosColocados(): boolean {
    return (
      this.sacosColocados.size > 0 ||
      this.fogueirasColocadas.size > 0 ||
      this.bausColocados.size > 0 ||
      this.casasColocadas.size > 0 ||
      this.tendasColocadas.size > 0 ||
      this.gaiolasColocadas.size > 0
    );
  }

  limpar(): void {
    while (this.grupoConstruido.children.length > 0) {
      this.grupoConstruido.remove(this.grupoConstruido.children[0]);
    }
    for (let i = 0; i < this.geometrias.length; i++) {
      this.geometrias[i].dispose();
    }
    this.geometrias.length = 0;
    this.chamas.length = 0;
    this.fumacas.length = 0;
    this.alvosInteracao.length = 0;
    this.alvosSacoInicial = [];
    this.grupoSacoInicial = null;
    this.sacoInicialVisivel = true;
    this.grupoBauInicial = null;
    this.bauInicialVisivel = true;
    this.fogueiraAcesa = true;
    this.tampaBau = null;
    this.bauAberto = false;
    this.anguloTampa = 0;
    this.yFogueiraInicial = 0;
    this.luzFogueiraAtiva = false;
    this.luzFogueiraInt = 0;
    this.ativo = false;
    this.limparSacosColocados();
    this.limparFogueirasColocadas();
    this.limparBausColocados();
    this.limparCasasColocadas();
    this.limparTendasColocadas();
    this.limparGaiolasColocadas();
  }

  obterAlvosInteracao(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const obj of this.alvosInteracao) {
      if (obj.userData.interacao === 'saco_dormir' && !this.sacoInicialVisivel) continue;
      if (
        obj.userData.interacao === 'bau_teste' &&
        obj.userData.bauId === 'inicial' &&
        !this.bauInicialVisivel
      ) {
        continue;
      }
      out.push(obj);
    }
    for (const s of this.sacosColocados.values()) {
      out.push(...s.alvos);
    }
    for (const f of this.fogueirasColocadas.values()) {
      out.push(...f.alvos);
    }
    for (const b of this.bausColocados.values()) {
      out.push(...b.alvos);
    }
    for (const c of this.casasColocadas.values()) {
      out.push(...c.alvos);
    }
    for (const t of this.tendasColocadas.values()) {
      out.push(...t.alvos);
    }
    for (const g of this.gaiolasColocadas.values()) {
      out.push(...g.alvos);
    }
    return out;
  }

  obterPosicaoSaco(): { x: number; y: number; z: number } {
    return { x: this.sacoX, y: this.sacoY, z: this.sacoZ };
  }

  obterPosicaoBau(): { x: number; y: number; z: number } {
    return { x: this.bauX, y: this.bauY, z: this.bauZ };
  }

  obterPosicaoFogueira(): { x: number; z: number } {
    return { x: this.centroX, z: this.centroZ };
  }

  obterAlturaBase(): number {
    return this.yFogueiraInicial;
  }

  definirBauAberto(aberto: boolean, bauId = 'inicial'): void {
    if (bauId === 'inicial') {
      this.bauAberto = aberto;
    } else {
      const b = this.bausColocados.get(bauId);
      if (b) b.aberto = aberto;
    }
    if (!aberto) {
      this.bauAberto = false;
      for (const b of this.bausColocados.values()) b.aberto = false;
    }
  }

  construir(
    centroX: number,
    centroZ: number,
    yawOrientacao: number,
    amostrarAltura: (x: number, z: number) => number,
  ): void {
    this.limpar();

    const rng = criarRng(17);
    const yFogueira = amostrarAltura(centroX, centroZ);
    this.yFogueiraInicial = yFogueira;

    this.centroX = centroX;
    this.centroZ = centroZ;
    this.yawOrientacao = yawOrientacao;

    // Grupo da fogueira centrado no solo
    const grupoFogueira = new THREE.Group();
    grupoFogueira.position.set(centroX, yFogueira, centroZ);
    grupoFogueira.rotation.y = yawOrientacao;
    this.grupoConstruido.add(grupoFogueira);

    // Hitbox invisível para clique na fogueira
    const geoHitFog = new THREE.CylinderGeometry(0.68, 0.72, 0.85, 8);
    this.geometrias.push(geoHitFog);
    const hitboxFog = new THREE.Mesh(geoHitFog, this.matHitbox);
    hitboxFog.position.set(0, 0.42, 0);
    hitboxFog.userData.interacao = 'fogueira';
    hitboxFog.userData.fogueiraId = 'inicial';
    grupoFogueira.add(hitboxFog);
    this.alvosInteracao.push(hitboxFog);

    // Pequeno círculo de terra batida sob a fogueira
    criarBarra(
      grupoFogueira,
      new THREE.Vector3(0, 0.005, 0),
      new THREE.Vector3(0, 0.032, 0),
      1.25,
      1.25,
      this.matDirt,
      this.geometrias,
    );

    // Anel de 9 pedras
    for (let i = 0; i < 9; i++) {
      const a = (i * Math.PI * 2) / 9;
      const x = Math.cos(a) * 0.44;
      const z = Math.sin(a) * 0.44;
      const pedra = criarBarra(
        grupoFogueira,
        new THREE.Vector3(x, 0, z),
        new THREE.Vector3(x, 0.1 + rng() * 0.06, z),
        0.11,
        0.08,
        this.matStone,
        this.geometrias,
      );
      pedra.userData.interacao = 'fogueira';
      pedra.userData.fogueiraId = 'inicial';
      this.alvosInteracao.push(pedra);
    }

    // 4 toras cruzadas
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.4;
      const tora = criarBarra(
        grupoFogueira,
        new THREE.Vector3(Math.cos(a) * 0.3, 0.09, Math.sin(a) * 0.3),
        new THREE.Vector3(-Math.cos(a) * 0.1, 0.2, -Math.sin(a) * 0.1),
        0.06,
        0.05,
        this.matBark,
        this.geometrias,
      );
      tora.userData.interacao = 'fogueira';
      tora.userData.fogueiraId = 'inicial';
      this.alvosInteracao.push(tora);
    }

    // 4 chamas animadas
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Group();
      f.position.set(Math.cos(i * 1.6) * 0.08, 0.12, Math.sin(i * 1.6) * 0.08);
      grupoFogueira.add(f);
      criarBarra(
        f,
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0.5 - i * 0.05, 0),
        0.13,
        0,
        i % 2 ? this.matFire2 : this.matFire1,
        this.geometrias,
      );
      this.chamas.push(f);
    }

    // 5 cubos de fumaça subindo
    const geoSmoke = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    this.geometrias.push(geoSmoke);
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Mesh(geoSmoke, this.matSmoke);
      s.position.set(0, 0.7, 0);
      s.castShadow = false;
      s.receiveShadow = false;
      grupoFogueira.add(s);
      this.fumacas.push(s);
    }

    // Registra fonte luminosa da fogueira para o pool global de PointLights
    this.luzFogueiraX = centroX;
    this.luzFogueiraY = yFogueira + 0.95;
    this.luzFogueiraZ = centroZ;
    this.luzFogueiraAtiva = this.fogueiraAcesa;
    this.luzFogueiraInt = this.fogueiraAcesa ? 10 : 0;

    // Saco de dormir ao lado da fogueira (offset local (1.5, 0, 0.8) rotacionado conforme orientação)
    const cosY = Math.cos(yawOrientacao);
    const sinY = Math.sin(yawOrientacao);
    const localBedX = 1.5;
    const localBedZ = 0.8;
    const bedWX = centroX + localBedX * cosY + localBedZ * sinY;
    const bedWZ = centroZ - localBedX * sinY + localBedZ * cosY;
    const ySaco = amostrarAltura(bedWX, bedWZ);
    this.sacoX = bedWX;
    this.sacoY = ySaco;
    this.sacoZ = bedWZ;

    this.alvosSacoInicial = [];
    const bed = this.criarMalhaSacoDormir(
      'inicial',
      bedWX,
      ySaco,
      bedWZ,
      yawOrientacao - 0.6,
      this.geometrias,
      this.alvosSacoInicial,
    );
    bed.visible = this.sacoInicialVisivel;
    this.grupoSacoInicial = bed;
    this.grupoConstruido.add(bed);
    this.alvosInteracao.push(...this.alvosSacoInicial);

    // Baú medieval de madeira no chão ao lado esquerdo da fogueira (para testes de equipamentos)
    const localChestX = -1.42;
    const localChestZ = 0.78;
    const chestWX = centroX + localChestX * cosY + localChestZ * sinY;
    const chestWZ = centroZ - localChestX * sinY + localChestZ * cosY;
    const yBau = amostrarAltura(chestWX, chestWZ);
    this.bauX = chestWX;
    this.bauY = yBau;
    this.bauZ = chestWZ;

    const bau = new THREE.Group();
    bau.position.set(chestWX, yBau, chestWZ);
    bau.rotation.y = yawOrientacao + 0.45;
    bau.visible = this.bauInicialVisivel;
    this.grupoBauInicial = bau;
    this.grupoConstruido.add(bau);

    const marcarBau = (obj: THREE.Object3D) => {
      obj.userData.interacao = 'bau_teste';
      obj.userData.bauId = 'inicial';
      this.alvosInteracao.push(obj);
    };

    // Hitbox generosa para clique fácil no baú
    const geoHitBau = new THREE.BoxGeometry(1.18, 0.88, 0.86);
    this.geometrias.push(geoHitBau);
    const hitboxBau = new THREE.Mesh(geoHitBau, this.matHitbox);
    hitboxBau.position.set(0, 0.44, 0);
    bau.add(hitboxBau);
    marcarBau(hitboxBau);

    // Corpo do baú + faixas de ferro + fecho dourado
    const corpoBau = criarCaixa(bau, 0.96, 0.46, 0.6, 0, 0.23, 0, this.matChestWood, this.geometrias);
    marcarBau(corpoBau);
    const bordaBase = criarCaixa(bau, 1.0, 0.06, 0.64, 0, 0.03, 0, this.matIron, this.geometrias);
    marcarBau(bordaBase);
    for (const bx of [-0.36, 0.36]) {
      const cinta = criarCaixa(bau, 0.07, 0.48, 0.64, bx, 0.24, 0, this.matIron, this.geometrias);
      marcarBau(cinta);
    }
    const fechoBase = criarCaixa(bau, 0.14, 0.12, 0.05, 0, 0.4, 0.32, this.matBrass, this.geometrias);
    marcarBau(fechoBase);

    // Tampa articulada na borda traseira (z = -0.3)
    const tampa = new THREE.Group();
    tampa.position.set(0, 0.46, -0.3);
    bau.add(tampa);
    const tampaMadeira = criarCaixa(tampa, 0.98, 0.18, 0.62, 0, 0.09, 0.3, this.matChestWood, this.geometrias);
    marcarBau(tampaMadeira);
    const tampaCima = criarCaixa(tampa, 0.94, 0.07, 0.42, 0, 0.2, 0.3, this.matChestWood, this.geometrias);
    marcarBau(tampaCima);
    for (const bx of [-0.36, 0.36]) {
      const cintaT = criarCaixa(tampa, 0.07, 0.22, 0.65, bx, 0.1, 0.3, this.matIron, this.geometrias);
      marcarBau(cintaT);
      const cintaT2 = criarCaixa(tampa, 0.07, 0.08, 0.44, bx, 0.21, 0.3, this.matIron, this.geometrias);
      marcarBau(cintaT2);
    }
    const fechoTampa = criarCaixa(tampa, 0.1, 0.09, 0.05, 0, 0.03, 0.62, this.matBrass, this.geometrias);
    marcarBau(fechoTampa);
    this.tampaBau = tampa;

    this.ativo = true;
  }

  atualizar(
    tempo: number,
    fatorNoite: number,
    animar: boolean,
    camX = this.centroX,
    camZ = this.centroZ,
  ): void {
    const temAlgumaCoisa = this.ativo || this.fogueirasColocadas.size > 0 || this.bausColocados.size > 0;
    if (!temAlgumaCoisa) return;

    const raioAnimSq = 55 * 55;

    // Escolhe a única fogueira acesa mais próxima da câmera para receber a PointLight permanente
    let melhorDistSq = Infinity;
    let luzX = this.centroX;
    let luzY = this.yFogueiraInicial + 0.95;
    let luzZ = this.centroZ;
    let encontrouLuz = false;

    if (this.ativo && this.fogueiraAcesa) {
      const dx = camX - this.centroX;
      const dz = camZ - this.centroZ;
      const d2 = dx * dx + dz * dz;
      melhorDistSq = d2;
      luzX = this.centroX;
      luzY = this.yFogueiraInicial + 0.95;
      luzZ = this.centroZ;
      encontrouLuz = true;

      if (animar && d2 <= raioAnimSq) {
        for (let i = 0; i < this.chamas.length; i++) {
          const f = this.chamas[i];
          f.scale.set(
            1 + 0.15 * Math.sin(tempo * 7 + i * 2),
            0.8 + 0.35 * Math.sin(tempo * 9 + i * 1.7),
            1 + 0.15 * Math.cos(tempo * 8 + i),
          );
          f.rotation.y = tempo * 2 + i;
        }
        for (let i = 0; i < this.fumacas.length; i++) {
          const u = (tempo * 0.35 + i / this.fumacas.length) % 1;
          const s = this.fumacas[i];
          s.position.set(
            Math.sin(tempo + i) * 0.1 * u * 3,
            0.7 + u * 1.8,
            Math.cos(tempo * 0.8 + i) * 0.1 * u * 3,
          );
          s.scale.setScalar(0.6 + u * 1.6);
          s.rotation.y = tempo + i;
        }
      }
    }

    for (const fc of this.fogueirasColocadas.values()) {
      if (!fc.acesa) continue;
      const dx = camX - fc.x;
      const dz = camZ - fc.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < melhorDistSq) {
        melhorDistSq = d2;
        luzX = fc.x;
        luzY = fc.y + 0.95;
        luzZ = fc.z;
        encontrouLuz = true;
      }
      if (animar && d2 <= raioAnimSq) {
        animarFogueiraPadrao(fc, tempo);
      }
    }

    if (encontrouLuz) {
      this.luzFogueiraAtiva = true;
      this.luzFogueiraX = luzX;
      this.luzFogueiraY = luzY;
      this.luzFogueiraZ = luzZ;
      this.luzFogueiraInt = calcularIntensidadeLuzFogueira(fatorNoite, tempo, animar);
    } else {
      this.luzFogueiraAtiva = false;
      this.luzFogueiraInt = 0;
    }

    if (this.tampaBau) {
      const alvo = this.bauAberto ? -1.15 : 0;
      this.anguloTampa += (alvo - this.anguloTampa) * 0.16;
      this.tampaBau.rotation.x = this.anguloTampa;
    }

    for (const b of this.bausColocados.values()) {
      const alvo = b.aberto ? -1.15 : 0;
      if (Math.abs(alvo - b.anguloTampa) > 0.002) {
        b.anguloTampa += (alvo - b.anguloTampa) * 0.16;
        b.tampa.rotation.x = b.anguloTampa;
      }
    }
  }

  obterFonteLuzFogueira(): { x: number; y: number; z: number; cor: number; intensidade: number; distancia: number; decay: number } | null {
    if (!this.luzFogueiraAtiva || this.luzFogueiraInt <= 0.01) return null;
    return {
      x: this.luzFogueiraX,
      y: this.luzFogueiraY,
      z: this.luzFogueiraZ,
      cor: 0xff9438,
      intensidade: this.luzFogueiraInt,
      distancia: 26,
      decay: 1.2,
    };
  }

  dispose(): void {
    this.limpar();
    this.recursosFogueira.dispose();
    this.recursosBau.dispose();
    this.texCanvas.dispose();
    this.texWool.dispose();
    this.texLeather.dispose();
    this.texCasaWall.dispose();
    this.texCasaRoof.dispose();
    this.texCasaDoor.dispose();
    this.matCanvas.dispose();
    this.matWool.dispose();
    this.matLeather.dispose();
    this.matCasaWall.dispose();
    this.matCasaRoof.dispose();
    this.matCasaDoor.dispose();
    this.matCasaWindow.dispose();
    this.geoFumacaCompartilhada.dispose();
  }
}
