/**
 * Gerenciador 3D das duas forjas construíveis no mundo:
 * - Forja de Cobre (forja_cobre): fornalha de pedra e argila com cadinho de cobre e chaminé média.
 * - Forja de Ferro (forja_ferro): alto-forno escuro reforçado com cintas metálicas, brasa branca-laranja e bigorna ao lado.
 */

import * as THREE from 'three';
import { ehEstacaoFabricacao, type TipoForja } from '../jogo/recursosForjasLogica';
import { bloquearSeObjetoPesado } from './guardaPesoObjetos';
import {
  ColecaoMateriais32,
  pintarBancadaCulinariaTopo,
  pintarBasePedraSolo,
  pintarChamineGradiente,
  pintarCintaRebitada,
  pintarCouroCosturado,
  pintarFrenteBocaForno,
  pintarMesaArtesanatoLado,
  pintarMesaArtesanatoTopo,
  pintarObsidianaLado,
  pintarObsidianaTopo,
  pintarPanoEncantamentoLado,
  pintarPanoEncantamentoTopo,
  pintarParedeForja,
  pintarPortaArmario,
  pintarTabuaCorteMapa,
} from './texturasObjetos32';

export interface InstanciaForja3D {
  id: string;
  tipo: TipoForja;
  x: number;
  y: number;
  z: number;
  yaw: number;
  grupo: THREE.Group;
  alvos: THREE.Object3D[];
  chama: THREE.Mesh;
  fumacas: THREE.Mesh[];
  geometrias: THREE.BufferGeometry[];
}

type FnPixelForja = (x: number, y: number, rnd: () => number) => [number, number, number];

function criarTexturaForja(
  seedInicial: number,
  fn: FnPixelForja,
  rep = 1,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const im = ctx.createImageData(32, 32);
  let seed = seedInicial;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const p = fn(x, y, rnd);
      const k = (y * 32 + x) * 4;
      im.data[k] = Math.max(0, Math.min(255, Math.round(p[0])));
      im.data[k + 1] = Math.max(0, Math.min(255, Math.round(p[1])));
      im.data[k + 2] = Math.max(0, Math.min(255, Math.round(p[2])));
      im.data[k + 3] = 255;
    }
  }
  ctx.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep, rep);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

const padraoTijolo = (base: [number, number, number], linha: [number, number, number], alt = 8, larg = 16, ruidoBase = 24): FnPixelForja =>
  (x, y, rnd) => {
    const row = Math.floor(y / alt);
    const off = (row % 2) * (larg >> 1);
    const rejunte = y % alt === 0 || (x + off) % larg === 0;
    const varBloco = ((row * 7 + Math.floor((x + off) / larg) * 13) % 5) * 12 - 24;
    const destaqueTopo = !rejunte && y % alt === 1 ? 18 : !rejunte && y % alt === alt - 1 ? -14 : 0;
    const v = (rnd() - 0.5) * 2 * (rejunte ? 7 : ruidoBase) + (rejunte ? 0 : varBloco + destaqueTopo);
    const src = rejunte ? linha : base;
    return [src[0] + v, src[1] + v * 0.92, src[2] + v * 0.85];
  };

const padraoMadeira = (base: [number, number, number], fenda: [number, number, number], passo = 8): FnPixelForja =>
  (x, y, rnd) => {
    const tabua = Math.floor(x / passo);
    const junt = x % passo === 0 || (x % passo === 1 && tabua % 2 === 1 && y % 16 === 0);
    const varTabua = ((tabua * 11) % 5) * 10 - 20;
    const veio = Math.sin(y * 0.55 + tabua * 2.4) * 18;
    const v = (rnd() - 0.5) * 16 + (junt ? 0 : veio + varTabua);
    const src = junt ? fenda : base;
    return [src[0] + v, src[1] + v * 0.84, src[2] + v * 0.65];
  };

const padraoMetal = (base: [number, number, number], brilho: [number, number, number], rebite = true): FnPixelForja =>
  (x, y, rnd) => {
    const borda = x === 0 || x === 31 || y === 0 || y === 31;
    const isRebite = rebite && ((x === 3 || x === 4 || x === 27 || x === 28) && (y === 4 || y === 15 || y === 16 || y === 27));
    const risco = y % 6 === 0 ? -24 : y % 11 === 0 ? 20 : 0;
    const v = (rnd() - 0.5) * 20 + (borda ? -32 : isRebite ? 24 : risco);
    const src = isRebite ? brilho : base;
    return [src[0] + v, src[1] + v * 0.95, src[2] + v * 0.9];
  };

const padraoOrganico = (base: [number, number, number], mancha: [number, number, number], probMancha: number, ruido = 22): FnPixelForja =>
  (x, y, rnd) => {
    const alt = ((x * 5 + y * 11) % 13 === 0) || rnd() < probMancha;
    const v = (rnd() - 0.5) * ruido;
    const src = alt ? mancha : base;
    return [src[0] + v, src[1] + v * 0.92, src[2] + v * 0.86];
  };

export class GerenciadorForjas {
  readonly grupo = new THREE.Group();
  private readonly forjas = new Map<string, InstanciaForja3D>();
  private readonly texturas: THREE.CanvasTexture[] = [];
  private readonly mats32 = new ColecaoMateriais32();

  private readonly matArtTopo = this.mats32.criar(301, 0xa8703b, pintarMesaArtesanatoTopo);
  private readonly matArtLado = this.mats32.criar(302, 0x7e4d26, pintarMesaArtesanatoLado);
  private readonly matCouroArt = this.mats32.criar(303, 0x864d26, pintarCouroCosturado);
  private readonly matCulTopo = this.mats32.criar(304, 0xa87646, pintarBancadaCulinariaTopo);
  private readonly matCulPorta = this.mats32.criar(305, 0x8f5b30, pintarPortaArmario);
  private readonly matTabuaMapa = this.mats32.criar(306, 0xd8b074, pintarTabuaCorteMapa);
  private readonly matCulFrenteFogao = this.mats32.criar(307, 0x7d756c, pintarFrenteBocaForno([128, 122, 116], '#3a3530', '#544e48'));
  private readonly matObsTopo = this.mats32.criar(308, 0x241d2e, pintarObsidianaTopo, { roughness: 0.42, metalness: 0.12 });
  private readonly matObsLado = this.mats32.criar(309, 0x241d2e, pintarObsidianaLado, { roughness: 0.42, metalness: 0.12 });
  private readonly matPanoTopo = this.mats32.criar(310, 0x6d28d9, pintarPanoEncantamentoTopo, { roughness: 0.88 });
  private readonly matPanoLado = this.mats32.criar(311, 0x6d28d9, pintarPanoEncantamentoLado, { roughness: 0.88 });
  private readonly matBaseFornoSolo = this.mats32.criar(312, 0x7d756c, pintarBasePedraSolo([136, 128, 118], '#38322c', '#4a3a28'));
  private readonly matFornoProfFrente = this.mats32.criar(313, 0xb85638, pintarFrenteBocaForno([186, 88, 58], '#5c5248', '#8f3f28'));
  private readonly matFornoProfCham = this.mats32.criar(314, 0xb85638, pintarChamineGradiente([180, 86, 56], '#584e44'));
  private readonly matBaseCobreSolo = this.mats32.criar(315, 0x9c6548, pintarBasePedraSolo([152, 96, 66], '#3f2618', '#4a3826'));
  private readonly matBaseFerroSolo = this.mats32.criar(316, 0x4b5563, pintarBasePedraSolo([78, 86, 98], '#22272f', '#3d3328'));
  private readonly matParedeCobre = this.mats32.criar(317, 0x9c6548, pintarParedeForja([164, 102, 70], '#452818', '#c86a34', '#f4c084'));
  private readonly matParedeFerro = this.mats32.criar(318, 0x434a54, pintarParedeForja([78, 86, 98], '#1f252d', '#7d8a9a', '#dce6f2'));
  private readonly matCintaCobre = this.mats32.criar(319, 0xd9783c, pintarCintaRebitada([217, 120, 60], '#fcd094', '#7a3b18'), { roughness: 0.56, metalness: 0.28 });
  private readonly matCintaFerro = this.mats32.criar(320, 0x8b98a8, pintarCintaRebitada([138, 150, 166], '#e2ecf8', '#333b46'), { roughness: 0.52, metalness: 0.36 });
  private readonly matChamCobre = this.mats32.criar(321, 0x9c6548, pintarChamineGradiente([156, 98, 68], '#402516'));
  private readonly matChamFerro = this.mats32.criar(322, 0x434a54, pintarChamineGradiente([78, 86, 98], '#1f252d'));
  private readonly matFrenteForjaCobre = this.mats32.criar(323, 0x9c6548, pintarFrenteBocaForno([164, 102, 70], '#3f2416', '#c86a34'));
  private readonly matFrenteForjaFerro = this.mats32.criar(324, 0x434a54, pintarFrenteBocaForno([78, 86, 98], '#1f252d', '#7d8a9a'));

  private criarMatTex(
    seed: number,
    corFallback: number,
    fn: FnPixelForja,
    opts?: { roughness?: number; metalness?: number; rep?: number },
  ): THREE.MeshStandardMaterial {
    const tex = criarTexturaForja(seed, fn, opts?.rep ?? 1);
    if (tex) this.texturas.push(tex);
    return new THREE.MeshStandardMaterial({
      ...(tex ? { map: tex } : { color: corFallback }),
      roughness: opts?.roughness ?? 1.0,
      metalness: opts?.metalness ?? 0.0,
      envMapIntensity: 0,
      flatShading: true,
    });
  }

  private readonly matPedraCobre = this.criarMatTex(101, 0x9c6548, padraoTijolo([162, 102, 70], [64, 38, 24], 8, 16, 22), { roughness: 0.95, rep: 2 });
  private readonly matCobre = this.criarMatTex(102, 0xd9783c, padraoMetal([217, 120, 60], [252, 194, 126]), { roughness: 0.62, metalness: 0.25 });
  private readonly matAltoForno = this.criarMatTex(103, 0x434a54, padraoTijolo([76, 84, 96], [28, 32, 38], 8, 16, 18), { roughness: 0.92, rep: 2 });
  private readonly matFerro = this.criarMatTex(104, 0x8b98a8, padraoMetal([139, 152, 168], [214, 226, 240]), { roughness: 0.58, metalness: 0.35 });
  private readonly matEscuro = this.criarMatTex(105, 0x201714, padraoOrganico([32, 23, 20], [74, 42, 26], 0.22, 14), { roughness: 1.0 });
  private readonly matFogoCobre = new THREE.MeshBasicMaterial({ color: 0xff8c2b });
  private readonly matFogoFerro = new THREE.MeshBasicMaterial({ color: 0xffe082 });
  private readonly matFumaca = new THREE.MeshBasicMaterial({
    color: 0x9aa3ad,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  private readonly matMadeira = this.criarMatTex(106, 0x9b6436, padraoMadeira([168, 108, 56], [76, 44, 20], 8), { roughness: 0.9, rep: 2 });
  private readonly matMadeiraEscura = this.criarMatTex(107, 0x613b1c, padraoMadeira([108, 66, 30], [42, 24, 10], 8), { roughness: 0.94, rep: 2 });
  private readonly matCouroMesa = this.criarMatTex(108, 0x7a4925, (x, y, rnd) => {
    const costura = (x === 2 || x === 29 || y === 2 || y === 29) && ((x + y) % 3 === 0);
    const v = (rnd() - 0.5) * 20;
    const src = costura ? [232, 202, 142] : [126, 74, 36];
    return [src[0] + v, src[1] + v * 0.85, src[2] + v * 0.7];
  }, { roughness: 0.86 });
  private readonly matPedraCulinaria = this.criarMatTex(109, 0x7d756c, padraoTijolo([136, 128, 118], [52, 48, 44], 8, 16, 20), { roughness: 0.96, rep: 2 });
  private readonly matFerroCulinaria = this.criarMatTex(110, 0x3c3f45, padraoMetal([68, 72, 80], [134, 142, 156], true), { roughness: 0.65, metalness: 0.3 });
  private readonly matSopaRoxa = this.criarMatTex(111, 0x8a3fd0, (x, y, rnd) => {
    const bolha = ((x * 7 + y * 13) % 23 === 0);
    const v = (rnd() - 0.5) * 20;
    const src = bolha ? [224, 174, 255] : [138, 63, 208];
    return [src[0] + v, src[1] + v, src[2] + v];
  }, { roughness: 0.45 });
  private readonly matCogumelo = this.criarMatTex(112, 0xd9684f, padraoOrganico([217, 104, 79], [250, 238, 214], 0.14, 16), { roughness: 0.88 });
  private readonly matTabuaCorte = this.criarMatTex(113, 0xd2a56a, (x, y, rnd) => {
    const corte = (x + y) % 9 === 0 && rnd() < 0.65;
    const veio = Math.sin(y * 0.55) * 14;
    const v = (rnd() - 0.5) * 12 + veio;
    const src = corte ? [118, 82, 44] : [214, 170, 110];
    return [src[0] + v, src[1] + v * 0.9, src[2] + v * 0.75];
  }, { roughness: 0.88 });
  private readonly matTijoloForno = this.criarMatTex(114, 0xb4553a, padraoTijolo([184, 86, 56], [84, 76, 68], 8, 16, 22), { roughness: 0.94, rep: 2 });
  private readonly matTijoloFornoClaro = this.criarMatTex(115, 0xd2704c, padraoTijolo([216, 116, 76], [96, 86, 76], 8, 16, 22), { roughness: 0.92, rep: 2 });
  private readonly matBasePedraForno = this.criarMatTex(116, 0x7d756c, padraoTijolo([140, 134, 126], [54, 50, 46], 8, 12, 20), { roughness: 0.96, rep: 2 });
  private readonly matBrasaForno = new THREE.MeshBasicMaterial({ color: 0xffb347 });
  private readonly matObsidianaEnc = this.criarMatTex(117, 0x241d2e, (x, y, rnd) => {
    const veio = (x * 3 + y * 5) % 19 === 0;
    const v = (rnd() - 0.5) * 16;
    const src = veio ? [146, 88, 232] : [36, 29, 46];
    return [src[0] + v, src[1] + v, src[2] + v];
  }, { roughness: 0.42, metalness: 0.15, rep: 2 });
  private readonly matPanoRoxoEnc = this.criarMatTex(118, 0x6d28d9, (x, y) => {
    const borda = x < 3 || x > 28 || y < 3 || y > 28;
    const runa = ((x === 15 || y === 15) && x > 6 && x < 25 && y > 6 && y < 25) || (Math.abs(x - 15) + Math.abs(y - 15) === 8);
    if (borda || runa) return [244, 210, 108];
    return (x + y) % 4 === 0 ? [92, 28, 190] : [126, 52, 236];
  }, { roughness: 0.9 });
  private readonly matCristalEnc = new THREE.MeshBasicMaterial({ color: 0xd8b4fe });
  private readonly matMel = this.criarMatTex(119, 0xe3a82b, (x, y, rnd) => {
    const hex = (x % 8 === 0 || (y + (Math.floor(x / 8) % 2) * 4) % 8 === 0);
    const v = (rnd() - 0.5) * 10;
    const src = hex ? [168, 112, 22] : [230, 174, 48];
    return [src[0] + v, src[1] + v * 0.9, src[2] + v * 0.5];
  }, { roughness: 0.72 });
  private readonly matPalha = this.criarMatTex(120, 0xc9a861, (x, y, rnd) => {
    const fio = (y * 3 + x) % 5 === 0 ? -18 : (y % 4 === 0 ? 12 : 0);
    const v = (rnd() - 0.5) * 14 + fio;
    return [201 + v, 168 + v * 0.9, 97 + v * 0.7];
  }, { roughness: 0.98 });
  private readonly matAgua = this.criarMatTex(121, 0x3b9ad9, (x, y, rnd) => {
    const onda = Math.sin(x * 0.5 + y * 0.4) * 16;
    const v = (rnd() - 0.5) * 8 + onda;
    return [59 + v * 0.7, 154 + v, 217 + v * 0.8];
  }, { roughness: 0.25 });
  private readonly matOsso = this.criarMatTex(122, 0xe3dac5, padraoOrganico([227, 218, 197], [186, 174, 152], 0.1, 10), { roughness: 0.85 });
  private readonly matEspinho = this.criarMatTex(123, 0x456b3a, padraoOrganico([69, 107, 58], [44, 72, 36], 0.18, 14), { roughness: 0.95 });
  private readonly matGelo = this.criarMatTex(124, 0x93d5f0, (x, y, rnd) => {
    const trinca = (x + y * 2) % 17 === 0;
    const v = (rnd() - 0.5) * 10;
    const src = trinca ? [220, 245, 255] : [147, 213, 240];
    return [src[0] + v, src[1] + v, src[2] + v];
  }, { roughness: 0.35 });
  private readonly matResina = this.criarMatTex(125, 0x8f5f1e, padraoOrganico([143, 95, 30], [188, 134, 48], 0.12, 12), { roughness: 0.5 });
  private readonly matHitbox = new THREE.MeshBasicMaterial({ visible: false });

  adicionarForja(
    id: string,
    tipo: TipoForja,
    x: number,
    y: number,
    z: number,
    yaw: number,
  ): InstanciaForja3D {
    const existente = this.forjas.get(id);
    if (existente) return existente;

    const grupo = new THREE.Group();
    grupo.position.set(x, y, z);
    grupo.rotation.y = yaw;
    const geos: THREE.BufferGeometry[] = [];
    const alvos: THREE.Object3D[] = [];

    const interativa = ehEstacaoFabricacao(tipo);
    const marcar = (obj: THREE.Object3D) => {
      if (interativa) {
        obj.userData.forjaId = id;
        obj.userData.forjaTipo = tipo;
        alvos.push(obj);
      }
      return obj;
    };

    if (tipo === 'mesa_encantamento') {
      // Base robusta de obsidiana com glifos rúnicos laterais e cantoneiras no tampo
      const gBase = new THREE.BoxGeometry(1.18, 0.78, 0.86);
      geos.push(gBase);
      const mBase = new THREE.Mesh(gBase, [
        this.matObsLado, this.matObsLado, this.matObsTopo, this.matObsLado, this.matObsLado, this.matObsLado,
      ]);
      mBase.position.y = 0.39;
      mBase.castShadow = true;
      mBase.receiveShadow = true;
      grupo.add(marcar(mBase));

      const gTampo = new THREE.BoxGeometry(1.42, 0.14, 1.02);
      geos.push(gTampo);
      const mTampo = new THREE.Mesh(gTampo, [
        this.matObsLado, this.matObsLado, this.matObsTopo, this.matObsLado, this.matObsLado, this.matObsLado,
      ]);
      mTampo.position.y = 0.85;
      mTampo.castShadow = true;
      mTampo.receiveShadow = true;
      grupo.add(marcar(mTampo));

      const gPano = new THREE.BoxGeometry(0.92, 0.04, 0.68);
      geos.push(gPano);
      const mPano = new THREE.Mesh(gPano, [
        this.matPanoLado, this.matPanoLado, this.matPanoTopo, this.matPanoLado, this.matPanoLado, this.matPanoLado,
      ]);
      mPano.position.y = 0.94;
      grupo.add(marcar(mPano));

      const gGema = new THREE.OctahedronGeometry(0.18, 0);
      geos.push(gGema);
      const mGema = new THREE.Mesh(gGema, this.matCristalEnc);
      mGema.position.set(0, 1.24, 0);
      grupo.add(marcar(mGema));

      const gLivro = new THREE.BoxGeometry(0.36, 0.08, 0.28);
      geos.push(gLivro);
      const mLivro = new THREE.Mesh(gLivro, this.matCouroMesa);
      mLivro.position.set(-0.32, 0.98, 0.12);
      mLivro.rotation.y = 0.35;
      grupo.add(marcar(mLivro));

      const gHit = new THREE.BoxGeometry(1.58, 1.38, 1.16);
      geos.push(gHit);
      const mHit = new THREE.Mesh(gHit, this.matHitbox);
      mHit.position.y = 0.69;
      grupo.add(marcar(mHit));

      this.grupo.add(grupo);
      const inst: InstanciaForja3D = {
        id,
        tipo,
        x,
        y,
        z,
        yaw,
        grupo,
        alvos,
        chama: mGema,
        fumacas: [],
        geometrias: geos,
      };
      this.forjas.set(id, inst);
      return inst;
    }

    if (tipo === 'mesa_artesanato') {
      // Tampo robusto da bancada com mapa dedicado (+Y: grade 3x3, planta azul, esquadro e martelo)
      const gTampo = new THREE.BoxGeometry(1.56, 0.14, 0.92);
      geos.push(gTampo);
      const mTampo = new THREE.Mesh(gTampo, [
        this.matArtLado, this.matArtLado, this.matArtTopo, this.matMadeiraEscura, this.matArtLado, this.matArtLado,
      ]);
      mTampo.position.y = 0.88;
      mTampo.castShadow = true;
      mTampo.receiveShadow = true;
      grupo.add(marcar(mTampo));

      // Prateleira inferior
      const gPrat = new THREE.BoxGeometry(1.36, 0.08, 0.72);
      geos.push(gPrat);
      const mPrat = new THREE.Mesh(gPrat, [
        this.matArtLado, this.matArtLado, this.matArtLado, this.matMadeiraEscura, this.matArtLado, this.matArtLado,
      ]);
      mPrat.position.y = 0.28;
      mPrat.castShadow = true;
      mPrat.receiveShadow = true;
      grupo.add(marcar(mPrat));

      // 4 pernas
      const gPerna = new THREE.BoxGeometry(0.14, 0.86, 0.14);
      geos.push(gPerna);
      for (const [px, pz] of [[-0.64, -0.34], [0.64, -0.34], [-0.64, 0.34], [0.64, 0.34]]) {
        const mP = new THREE.Mesh(gPerna, this.matMadeiraEscura);
        mP.position.set(px, 0.43, pz);
        mP.castShadow = true;
        mP.receiveShadow = true;
        grupo.add(marcar(mP));
      }

      // Tapete de couro costurado sobre o tampo
      const gCouro = new THREE.BoxGeometry(0.56, 0.03, 0.46);
      geos.push(gCouro);
      const mCouro = new THREE.Mesh(gCouro, this.matCouroArt);
      mCouro.position.set(-0.28, 0.965, 0.02);
      grupo.add(marcar(mCouro));

      const gFerr = new THREE.BoxGeometry(0.32, 0.06, 0.10);
      geos.push(gFerr);
      const mFerr = new THREE.Mesh(gFerr, this.matFerro);
      mFerr.position.set(0.36, 0.98, -0.10);
      mFerr.rotation.y = 0.42;
      grupo.add(marcar(mFerr));

      const gHit = new THREE.BoxGeometry(1.72, 1.25, 1.12);
      geos.push(gHit);
      const mHit = new THREE.Mesh(gHit, this.matHitbox);
      mHit.position.y = 0.62;
      grupo.add(marcar(mHit));

      // Chama invisível só para satisfazer a interface comum
      const gChamaVazia = new THREE.BoxGeometry(0.01, 0.01, 0.01);
      geos.push(gChamaVazia);
      const chamaVazia = new THREE.Mesh(gChamaVazia, this.matHitbox);
      chamaVazia.visible = false;
      grupo.add(chamaVazia);

      this.grupo.add(grupo);
      const inst: InstanciaForja3D = {
        id,
        tipo,
        x,
        y,
        z,
        yaw,
        grupo,
        alvos,
        chama: chamaVazia,
        fumacas: [],
        geometrias: geos,
      };
      this.forjas.set(id, inst);
      return inst;
    }

    if (tipo === 'bancada_culinaria') {
      const caixa = (w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number) => {
        const g = new THREE.BoxGeometry(w, h, d);
        geos.push(g);
        const m = new THREE.Mesh(g, mat);
        m.position.set(x, y, z);
        m.castShadow = true;
        m.receiveShadow = true;
        grupo.add(marcar(m));
        return m;
      };
      // Tampo zoneado da bancada de cozinha (+Y: pedra à esquerda, madeira e farinha à direita)
      caixa(1.62, 0.12, 0.92, [
        this.matArtLado, this.matArtLado, this.matCulTopo, this.matMadeiraEscura, this.matArtLado, this.matArtLado,
      ], 0, 0.86, 0);
      // Armário inferior
      caixa(1.44, 0.76, 0.76, this.matArtLado, 0, 0.40, 0);
      // Portas do armário com almofada rebaixada e dobradiças pintadas na frente (+Z)
      caixa(0.62, 0.58, 0.04, [
        this.matMadeiraEscura, this.matMadeiraEscura, this.matMadeiraEscura, this.matMadeiraEscura, this.matCulPorta, this.matMadeiraEscura,
      ], -0.36, 0.40, 0.39);
      caixa(0.62, 0.58, 0.04, [
        this.matMadeiraEscura, this.matMadeiraEscura, this.matMadeiraEscura, this.matMadeiraEscura, this.matCulPorta, this.matMadeiraEscura,
      ], 0.36, 0.40, 0.39);
      caixa(0.06, 0.12, 0.04, this.matFerroCulinaria, -0.10, 0.42, 0.42);
      caixa(0.06, 0.12, 0.04, this.matFerroCulinaria, 0.10, 0.42, 0.42);
      // Fogão a lenha de pedra com boca/arco/brasa pintados na face frontal (+Z)
      caixa(0.58, 0.22, 0.62, [
        this.matPedraCulinaria, this.matPedraCulinaria, this.matPedraCulinaria, this.matPedraCulinaria, this.matCulFrenteFogao, this.matPedraCulinaria,
      ], -0.46, 1.03, 0);
      const gChama = new THREE.ConeGeometry(0.09, 0.16, 5);
      geos.push(gChama);
      const chama = new THREE.Mesh(gChama, this.matFogoCobre);
      chama.position.set(-0.46, 1.0, 0.30);
      grupo.add(chama);
      // Panela sobre o fogão com sopa roxa
      const gPanela = new THREE.CylinderGeometry(0.2, 0.17, 0.22, 8);
      geos.push(gPanela);
      const panela = new THREE.Mesh(gPanela, this.matFerroCulinaria);
      panela.position.set(-0.46, 1.25, 0);
      panela.castShadow = true;
      grupo.add(marcar(panela));
      const gSopa = new THREE.CylinderGeometry(0.17, 0.17, 0.03, 8);
      geos.push(gSopa);
      const sopa = new THREE.Mesh(gSopa, this.matSopaRoxa);
      sopa.position.set(-0.46, 1.36, 0);
      grupo.add(marcar(sopa));
      caixa(0.26, 0.04, 0.04, this.matMadeiraEscura, -0.22, 1.3, 0.02);
      // Tábua de corte xadrez (butcher block), faca, cogumelos e amoras sobre o tampo
      caixa(0.56, 0.04, 0.46, [
        this.matMadeiraEscura, this.matMadeiraEscura, this.matTabuaMapa, this.matMadeiraEscura, this.matMadeiraEscura, this.matMadeiraEscura,
      ], 0.42, 0.94, 0.04);
      caixa(0.30, 0.02, 0.06, this.matFerroCulinaria, 0.46, 0.97, -0.10);
      const gCog = new THREE.SphereGeometry(0.07, 6, 4);
      geos.push(gCog);
      for (const [cx, cz, cor] of [[0.30, 0.12, this.matCogumelo], [0.44, 0.18, this.matCogumelo]] as Array<[number, number, THREE.Material]>) {
        const c = new THREE.Mesh(gCog, cor);
        c.position.set(cx, 0.99, cz);
        grupo.add(marcar(c));
      }
      const gAmora = new THREE.SphereGeometry(0.045, 6, 4);
      geos.push(gAmora);
      for (const [ax, az] of [[0.56, 0.14], [0.62, 0.08], [0.52, 0.06]]) {
        const a = new THREE.Mesh(gAmora, this.matSopaRoxa);
        a.position.set(ax, 0.985, az);
        grupo.add(marcar(a));
      }
      // Tigela de madeira
      const gTigela = new THREE.CylinderGeometry(0.13, 0.08, 0.1, 8);
      geos.push(gTigela);
      const tigela = new THREE.Mesh(gTigela, this.matMadeira);
      tigela.position.set(0.02, 0.97, 0.18);
      grupo.add(marcar(tigela));
      // Prateleira traseira com potes
      caixa(1.2, 0.05, 0.22, this.matMadeiraEscura, 0, 1.62, -0.40);
      caixa(0.07, 0.7, 0.07, this.matMadeiraEscura, -0.56, 1.27, -0.42);
      caixa(0.07, 0.7, 0.07, this.matMadeiraEscura, 0.56, 1.27, -0.42);
      const gPote = new THREE.CylinderGeometry(0.07, 0.06, 0.16, 6);
      geos.push(gPote);
      for (const [px, mat] of [[-0.34, this.matCogumelo], [0.0, this.matSopaRoxa], [0.34, this.matTabuaCorte]] as Array<[number, THREE.Material]>) {
        const pote = new THREE.Mesh(gPote, mat);
        pote.position.set(px, 1.725, -0.40);
        grupo.add(marcar(pote));
      }

      const gHit = new THREE.BoxGeometry(1.8, 1.9, 1.15);
      geos.push(gHit);
      const mHit = new THREE.Mesh(gHit, this.matHitbox);
      mHit.position.y = 0.95;
      grupo.add(marcar(mHit));

      this.grupo.add(grupo);
      const inst: InstanciaForja3D = {
        id,
        tipo,
        x,
        y,
        z,
        yaw,
        grupo,
        alvos,
        chama,
        fumacas: [],
        geometrias: geos,
      };
      this.forjas.set(id, inst);
      return inst;
    }

    if (tipo === 'forno_tijolos_profissional') {
      const caixa = (w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number) => {
        const g = new THREE.BoxGeometry(w, h, d);
        geos.push(g);
        const m = new THREE.Mesh(g, mat);
        m.position.set(x, y, z);
        m.castShadow = true;
        m.receiveShadow = true;
        grupo.add(marcar(m));
        return m;
      };
      const cilindro = (
        rt: number,
        rb: number,
        h: number,
        seg: number,
        mat: THREE.Material | THREE.Material[],
        x: number,
        y: number,
        z: number,
      ) => {
        const g = new THREE.CylinderGeometry(rt, rb, h, seg);
        geos.push(g);
        const m = new THREE.Mesh(g, mat);
        m.position.set(x, y, z);
        m.castShadow = true;
        m.receiveShadow = true;
        grupo.add(marcar(m));
        return m;
      };
      // Base de pedra com faixa de terra/musgo no rodapé
      cilindro(1.02, 1.1, 0.18, 8, [this.matBaseFornoSolo, this.matBasePedraForno, this.matBaseFornoSolo], 0, 0.09, 0);
      // Corpo quadrado de tijolos com frente arqueada pintada (+Z)
      caixa(1.5, 0.26, 1.4, this.matTijoloForno, 0, 0.31, 0);
      caixa(1.46, 0.26, 1.36, [
        this.matTijoloFornoClaro, this.matTijoloFornoClaro, this.matTijoloFornoClaro, this.matTijoloForno, this.matFornoProfFrente, this.matTijoloFornoClaro,
      ], 0, 0.57, 0);
      caixa(1.42, 0.26, 1.32, this.matTijoloForno, 0, 0.83, 0);
      // Cúpula de tijolos
      cilindro(0.52, 0.86, 0.34, 8, this.matTijoloFornoClaro, 0, 1.13, 0);
      cilindro(0.24, 0.54, 0.26, 8, this.matTijoloForno, 0, 1.43, 0);
      // Chaminé traseira de tijolos com topo escurecido por fuligem
      caixa(0.34, 0.95, 0.34, [
        this.matFornoProfCham, this.matFornoProfCham, this.matEscuro, this.matTijoloForno, this.matFornoProfCham, this.matFornoProfCham,
      ], 0.42, 1.55, -0.42);
      caixa(0.42, 0.1, 0.42, this.matTijoloFornoClaro, 0.42, 2.05, -0.42);
      // Boca frontal arqueada com arco, abertura escura e brasa pintados na face +Z
      caixa(0.58, 0.52, 0.06, [
        this.matTijoloForno, this.matTijoloForno, this.matTijoloForno, this.matTijoloForno, this.matFornoProfFrente, this.matTijoloForno,
      ], 0, 0.5, 0.69);
      caixa(0.74, 0.1, 0.1, this.matTijoloFornoClaro, 0, 0.8, 0.7);
      caixa(0.1, 0.56, 0.1, this.matTijoloFornoClaro, -0.34, 0.5, 0.7);
      caixa(0.1, 0.56, 0.1, this.matTijoloFornoClaro, 0.34, 0.5, 0.7);
      const gBrasa = new THREE.BoxGeometry(0.46, 0.08, 0.06);
      geos.push(gBrasa);
      const brasa = new THREE.Mesh(gBrasa, this.matBrasaForno);
      brasa.position.set(0, 0.29, 0.71);
      grupo.add(marcar(brasa));
      const gChama = new THREE.ConeGeometry(0.14, 0.3, 6);
      geos.push(gChama);
      const chama = new THREE.Mesh(gChama, this.matFogoCobre);
      chama.position.set(0, 0.46, 0.72);
      grupo.add(chama);
      // Tijolos empilhados ao lado
      caixa(0.3, 0.1, 0.16, this.matTijoloFornoClaro, -0.95, 0.23, 0.35);
      caixa(0.3, 0.1, 0.16, this.matTijoloForno, -0.95, 0.33, 0.38);

      const gHit = new THREE.BoxGeometry(2.1, 2.2, 1.7);
      geos.push(gHit);
      const mHit = new THREE.Mesh(gHit, this.matHitbox);
      mHit.position.y = 1.05;
      grupo.add(marcar(mHit));

      this.grupo.add(grupo);
      const inst: InstanciaForja3D = {
        id,
        tipo,
        x,
        y,
        z,
        yaw,
        grupo,
        alvos,
        chama,
        fumacas: [],
        geometrias: geos,
      };
      this.forjas.set(id, inst);
      return inst;
    }

    const addCaixa = (
      w: number,
      h: number,
      d: number,
      mat: THREE.Material | THREE.Material[],
      px: number,
      py: number,
      pz: number,
      rx = 0,
      ry = 0,
      rz = 0,
    ) => {
      const g = new THREE.BoxGeometry(w, h, d);
      geos.push(g);
      const m = new THREE.Mesh(g, mat);
      m.position.set(px, py, pz);
      if (rx || ry || rz) m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      m.receiveShadow = true;
      grupo.add(marcar(m));
      return m;
    };

    const addCil = (
      rt: number,
      rb: number,
      h: number,
      seg: number,
      mat: THREE.Material,
      px: number,
      py: number,
      pz: number,
      rx = 0,
      rz = 0,
    ) => {
      const g = new THREE.CylinderGeometry(rt, rb, h, seg);
      geos.push(g);
      const m = new THREE.Mesh(g, mat);
      m.position.set(px, py, pz);
      if (rx || rz) m.rotation.set(rx, 0, rz);
      m.castShadow = true;
      m.receiveShadow = true;
      grupo.add(marcar(m));
      return m;
    };

    const finalizarEstacaoLeve = (
      chamaRef: THREE.Mesh | null,
      hitW: number,
      hitH: number,
      hitD: number,
      fumacasRef: THREE.Mesh[] = [],
    ): InstanciaForja3D => {
      if (bloquearSeObjetoPesado(grupo, `estacao_${tipo}`)) {
        for (const g of geos) g.dispose();
      }
      if (interativa) {
        const gHit = new THREE.BoxGeometry(hitW, hitH, hitD);
        geos.push(gHit);
        const mHit = new THREE.Mesh(gHit, this.matHitbox);
        mHit.position.y = hitH * 0.5;
        grupo.add(marcar(mHit));
      }
      let chama = chamaRef;
      if (!chama) {
        const gChamaVazia = new THREE.BoxGeometry(0.01, 0.01, 0.01);
        geos.push(gChamaVazia);
        chama = new THREE.Mesh(gChamaVazia, this.matHitbox);
        chama.visible = false;
        grupo.add(chama);
      }
      this.grupo.add(grupo);
      const inst: InstanciaForja3D = {
        id,
        tipo,
        x,
        y,
        z,
        yaw,
        grupo,
        alvos,
        chama,
        fumacas: fumacasRef,
        geometrias: geos,
      };
      this.forjas.set(id, inst);
      return inst;
    };

    if (tipo === 'barril_fermentacao') {
      addCil(0.42, 0.44, 0.96, 8, this.matMadeira, 0, 0.48, 0);
      addCil(0.45, 0.45, 0.08, 8, this.matFerro, 0, 0.24, 0);
      addCil(0.44, 0.44, 0.08, 8, this.matFerro, 0, 0.72, 0);
      addCil(0.39, 0.39, 0.05, 8, this.matMadeiraEscura, 0, 0.98, 0);
      addCil(0.04, 0.04, 0.16, 6, this.matCobre, 0, 0.28, 0.48, Math.PI * 0.5, 0);
      return finalizarEstacaoLeve(null, 1.1, 1.15, 1.1);
    }

    if (tipo === 'bancada_alquimia') {
      addCaixa(1.5, 0.12, 0.86, this.matMadeira, 0, 0.86, 0);
      for (const [px, pz] of [[-0.62, -0.32], [0.62, -0.32], [-0.62, 0.32], [0.62, 0.32]]) {
        addCaixa(0.12, 0.84, 0.12, this.matMadeiraEscura, px, 0.42, pz);
      }
      addCil(0.14, 0.1, 0.14, 6, this.matPedraCulinaria, -0.38, 0.99, 0.08);
      addCil(0.06, 0.09, 0.2, 6, this.matSopaRoxa, 0.08, 1.02, -0.05);
      addCil(0.05, 0.08, 0.18, 6, this.matAgua, 0.28, 1.01, 0.08);
      addCil(0.05, 0.08, 0.22, 6, this.matMel, 0.48, 1.03, -0.08);
      return finalizarEstacaoLeve(null, 1.65, 1.3, 1.05);
    }

    if (tipo === 'bancada_magia') {
      addCaixa(1.18, 0.78, 0.86, [
        this.matObsLado, this.matObsLado, this.matObsTopo, this.matObsLado, this.matObsLado, this.matObsLado,
      ], 0, 0.39, 0);
      addCaixa(1.42, 0.14, 1.02, [
        this.matObsLado, this.matObsLado, this.matObsTopo, this.matObsLado, this.matObsLado, this.matObsLado,
      ], 0, 0.85, 0);
      addCaixa(0.92, 0.04, 0.68, [
        this.matPanoLado, this.matPanoLado, this.matPanoTopo, this.matPanoLado, this.matPanoLado, this.matPanoLado,
      ], 0, 0.94, 0);
      addCaixa(0.32, 0.08, 0.24, this.matCouroArt, -0.32, 0.98, 0.1, 0, 0.3, 0);
      const gGema = new THREE.OctahedronGeometry(0.18, 0);
      geos.push(gGema);
      const mGema = new THREE.Mesh(gGema, this.matCristalEnc);
      mGema.position.set(0.12, 1.24, 0);
      grupo.add(marcar(mGema));
      return finalizarEstacaoLeve(mGema, 1.6, 1.4, 1.16);
    }

    if (tipo === 'coletor_agua') {
      for (const [px, pz] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]]) {
        addCaixa(0.12, 0.96, 0.12, this.matMadeiraEscura, px, 0.48, pz);
      }
      addCil(0.56, 0.44, 0.36, 8, this.matMadeira, 0, 0.72, 0);
      addCil(0.5, 0.5, 0.06, 8, this.matAgua, 0, 0.89, 0);
      addCil(0.59, 0.59, 0.06, 8, this.matFerro, 0, 0.78, 0);
      return finalizarEstacaoLeve(null, 1.2, 1.1, 1.2);
    }

    if (tipo === 'colmeia') {
      for (const [px, pz] of [[-0.3, -0.26], [0.3, -0.26], [-0.3, 0.26], [0.3, 0.26]]) {
        addCaixa(0.09, 0.36, 0.09, this.matMadeiraEscura, px, 0.18, pz);
      }
      addCaixa(0.76, 0.38, 0.68, this.matMel, 0, 0.55, 0);
      addCaixa(0.72, 0.34, 0.64, this.matMel, 0, 0.91, 0);
      addCaixa(0.88, 0.09, 0.82, this.matMadeira, 0, 1.14, 0, 0.12, 0, 0);
      addCaixa(0.28, 0.06, 0.05, this.matEscuro, 0, 0.44, 0.35);
      return finalizarEstacaoLeve(null, 1.0, 1.3, 1.0);
    }

    if (tipo === 'galinheiro') {
      addCaixa(1.86, 0.14, 1.46, this.matMadeiraEscura, 0, 0.28, 0);
      addCaixa(1.76, 0.92, 0.1, this.matMadeira, 0, 0.8, -0.66);
      addCaixa(0.1, 0.92, 1.36, this.matMadeira, -0.84, 0.8, 0);
      addCaixa(0.1, 0.92, 1.36, this.matMadeira, 0.84, 0.8, 0);
      addCaixa(1.98, 0.12, 1.0, this.matPalha, 0, 1.48, -0.34, 0.48, 0, 0);
      addCaixa(1.98, 0.12, 1.0, this.matPalha, 0, 1.48, 0.34, -0.48, 0, 0);
      addCaixa(0.42, 0.52, 0.08, this.matEscuro, 0, 0.62, 0.66);
      addCaixa(0.44, 0.06, 0.64, this.matTabuaCorte, 0, 0.22, 0.92, 0.42, 0, 0);
      addCaixa(0.36, 0.36, 0.62, this.matMadeiraEscura, 1.02, 0.52, 0);
      return finalizarEstacaoLeve(null, 2.1, 1.75, 1.75);
    }

    if (tipo === 'cerca_espinhos') {
      for (const px of [-0.88, 0, 0.88]) {
        addCil(0.04, 0.1, 1.24, 5, this.matMadeiraEscura, px, 0.62, 0);
      }
      addCaixa(2.16, 0.1, 0.08, this.matMadeira, 0, 0.45, 0);
      addCaixa(2.16, 0.1, 0.08, this.matMadeira, 0, 0.88, 0);
      for (const px of [-0.55, 0, 0.55]) {
        addCil(0.02, 0.14, 0.26, 5, this.matEspinho, px, 0.95, 0.06, 0.6, 0);
      }
      return finalizarEstacaoLeve(null, 2.3, 1.3, 0.55);
    }

    if (tipo === 'torre_vigia') {
      for (const [px, pz] of [[-0.86, -0.86], [0.86, -0.86], [-0.86, 0.86], [0.86, 0.86]]) {
        addCaixa(0.18, 3.6, 0.18, this.matMadeiraEscura, px, 1.8, pz);
      }
      addCaixa(2.08, 0.18, 2.08, this.matMadeira, 0, 2.2, 0);
      addCaixa(2.04, 0.42, 0.12, this.matMadeira, 0, 2.75, -0.96);
      addCaixa(2.04, 0.42, 0.12, this.matMadeira, 0, 2.75, 0.96);
      const gTelhado = new THREE.ConeGeometry(1.75, 1.15, 4);
      geos.push(gTelhado);
      const mTelhado = new THREE.Mesh(gTelhado, this.matPalha);
      mTelhado.position.set(0, 4.1, 0);
      mTelhado.rotation.y = Math.PI * 0.25;
      mTelhado.castShadow = true;
      grupo.add(marcar(mTelhado));
      return finalizarEstacaoLeve(null, 2.3, 4.5, 2.3);
    }

    if (tipo === 'braseiro') {
      addCil(0.42, 0.5, 0.24, 6, this.matPedraCulinaria, 0, 0.12, 0);
      addCil(0.18, 0.26, 0.58, 6, this.matAltoForno, 0, 0.52, 0);
      addCil(0.46, 0.24, 0.28, 6, this.matFerroCulinaria, 0, 0.88, 0);
      const gChama = new THREE.ConeGeometry(0.24, 0.44, 5);
      geos.push(gChama);
      const chama = new THREE.Mesh(gChama, this.matFogoCobre);
      chama.position.set(0, 1.16, 0);
      grupo.add(chama);
      const fumacas: THREE.Mesh[] = [];
      const gFum = new THREE.DodecahedronGeometry(0.12, 0);
      geos.push(gFum);
      for (let i = 0; i < 2; i++) {
        const fm = new THREE.Mesh(gFum, this.matFumaca);
        fm.position.set(0, 1.55 + i * 0.32, 0);
        grupo.add(fm);
        fumacas.push(fm);
      }
      return finalizarEstacaoLeve(chama, 1.1, 1.4, 1.1, fumacas);
    }

    if (tipo === 'altar_lunar') {
      addCil(0.86, 0.94, 0.24, 8, this.matPedraCulinaria, 0, 0.12, 0);
      addCaixa(0.92, 0.62, 0.72, [
        this.matObsLado, this.matObsLado, this.matObsTopo, this.matObsLado, this.matObsLado, this.matObsLado,
      ], 0, 0.54, 0);
      addCaixa(0.22, 1.45, 0.22, this.matPedraCulinaria, -0.68, 0.94, 0, 0, 0, -0.14);
      addCaixa(0.22, 1.45, 0.22, this.matPedraCulinaria, 0.68, 0.94, 0, 0, 0, 0.14);
      const gGema = new THREE.OctahedronGeometry(0.22, 0);
      geos.push(gGema);
      const mGema = new THREE.Mesh(gGema, this.matGelo);
      mGema.position.set(0, 1.24, 0);
      grupo.add(marcar(mGema));
      return finalizarEstacaoLeve(mGema, 1.8, 1.8, 1.8);
    }

    if (tipo === 'mesa_cartografia') {
      addCaixa(1.52, 0.12, 0.98, this.matMadeira, 0, 0.86, 0);
      for (const [px, pz] of [[-0.64, -0.38], [0.64, -0.38], [-0.64, 0.38], [0.64, 0.38]]) {
        addCaixa(0.12, 0.84, 0.12, this.matMadeiraEscura, px, 0.42, pz);
      }
      addCaixa(1.06, 0.03, 0.72, this.matPalha, -0.06, 0.94, 0);
      addCil(0.09, 0.09, 0.06, 8, this.matCobre, 0.56, 0.95, 0.22);
      return finalizarEstacaoLeve(null, 1.65, 1.15, 1.15);
    }

    if (tipo === 'caixa_fria') {
      addCaixa(1.16, 0.72, 0.84, this.matMadeira, 0, 0.36, 0);
      addCaixa(1.22, 0.14, 0.9, this.matMadeiraEscura, 0, 0.78, 0);
      addCaixa(0.1, 0.78, 0.88, this.matFerro, -0.38, 0.4, 0);
      addCaixa(0.1, 0.78, 0.88, this.matFerro, 0.38, 0.4, 0);
      addCaixa(0.96, 0.04, 0.64, this.matGelo, 0, 0.86, 0);
      return finalizarEstacaoLeve(null, 1.35, 1.0, 1.0);
    }

    if (tipo === 'totem_ossos') {
      addCil(0.12, 0.15, 1.9, 6, this.matMadeiraEscura, 0, 0.95, 0);
      addCaixa(0.96, 0.1, 0.1, this.matOsso, 0, 1.38, 0);
      addCil(0.05, 0.08, 0.32, 6, this.matOsso, -0.44, 1.38, 0, 0, 0.35);
      addCil(0.05, 0.08, 0.32, 6, this.matOsso, 0.44, 1.38, 0, 0, -0.35);
      const gCranio = new THREE.DodecahedronGeometry(0.22, 0);
      geos.push(gCranio);
      const mCranio = new THREE.Mesh(gCranio, this.matOsso);
      mCranio.position.set(0, 1.95, 0);
      mCranio.castShadow = true;
      grupo.add(marcar(mCranio));
      return finalizarEstacaoLeve(null, 1.1, 2.2, 1.1);
    }

    if (tipo === 'cama_peles') {
      addCaixa(1.18, 0.22, 2.02, this.matMadeiraEscura, 0, 0.11, 0);
      addCaixa(1.06, 0.18, 1.88, this.matPalha, 0, 0.28, 0);
      addCaixa(1.1, 0.14, 1.24, this.matCouroArt, 0, 0.4, 0.3);
      addCil(0.16, 0.16, 0.86, 8, this.matOsso, 0, 0.44, -0.68, 0, Math.PI * 0.5);
      return finalizarEstacaoLeve(null, 1.3, 0.65, 2.15);
    }

    if (tipo === 'armadilha_pegajosa') {
      addCil(0.68, 0.72, 0.08, 8, this.matMadeiraEscura, 0, 0.04, 0);
      addCil(0.56, 0.58, 0.09, 8, this.matResina, 0, 0.05, 0);
      for (const [sx, sz] of [[0, -0.45], [-0.4, 0.28], [0.4, 0.28]]) {
        addCil(0.02, 0.06, 0.24, 5, this.matMadeira, sx, 0.14, sz);
      }
      return finalizarEstacaoLeve(null, 1.4, 0.3, 1.4);
    }

    const ehFerro = tipo === 'forja_ferro';
    const matCorpo = ehFerro ? this.matAltoForno : this.matPedraCobre;
    const matBaseForja = ehFerro ? this.matBaseFerroSolo : this.matBaseCobreSolo;
    const matParede = ehFerro ? this.matParedeFerro : this.matParedeCobre;
    const matCinta = ehFerro ? this.matCintaFerro : this.matCintaCobre;
    const matCham = ehFerro ? this.matChamFerro : this.matChamCobre;

    // Base hexagonal sólida com borda de terra/fuligem nos 4 px inferiores
    const gBase = new THREE.CylinderGeometry(0.84, 0.92, 0.24, 6);
    geos.push(gBase);
    const mBase = new THREE.Mesh(gBase, [matBaseForja, matCorpo, matBaseForja]);
    mBase.position.y = 0.12;
    mBase.castShadow = true;
    mBase.receiveShadow = true;
    grupo.add(marcar(mBase));

    // Corpo principal com placas, cinta, respiros quentes e fuligem no topo
    const altCorpo = ehFerro ? 1.18 : 0.92;
    const gCorpo = new THREE.CylinderGeometry(ehFerro ? 0.62 : 0.56, 0.78, altCorpo, 6);
    geos.push(gCorpo);
    const mCorpo = new THREE.Mesh(gCorpo, [matParede, matCorpo, matBaseForja]);
    mCorpo.position.y = 0.24 + altCorpo * 0.5;
    mCorpo.castShadow = true;
    mCorpo.receiveShadow = true;
    grupo.add(marcar(mCorpo));

    // Cinta metálica rebitada reforçando o corpo
    const gCinta = new THREE.CylinderGeometry(0.73, 0.75, 0.12, 6);
    geos.push(gCinta);
    const mCinta = new THREE.Mesh(gCinta, [matCinta, matCorpo, matCorpo]);
    mCinta.position.y = 0.62;
    grupo.add(marcar(mCinta));

    // Chaminé com transição de fuligem no topo
    const altCham = ehFerro ? 0.95 : 0.58;
    const gCham = new THREE.CylinderGeometry(0.24, 0.34, altCham, 6);
    geos.push(gCham);
    const mCham = new THREE.Mesh(gCham, [matCham, this.matEscuro, matCorpo]);
    mCham.position.y = 0.24 + altCorpo + altCham * 0.5 - 0.06;
    mCham.castShadow = true;
    grupo.add(marcar(mCham));

    // Boca frontal com arco, abertura escura e brilho de brasa pintados na face +Z
    const matFrenteForja = ehFerro ? this.matFrenteForjaFerro : this.matFrenteForjaCobre;
    const gBoca = new THREE.BoxGeometry(0.46, 0.38, 0.22);
    geos.push(gBoca);
    const mBoca = new THREE.Mesh(gBoca, [
      matParede, matParede, matCorpo, matBaseForja, matFrenteForja, matParede,
    ]);
    mBoca.position.set(0, 0.48, 0.68);
    grupo.add(marcar(mBoca));

    const gChama = new THREE.ConeGeometry(0.18, 0.28, 5);
    geos.push(gChama);
    const chama = new THREE.Mesh(gChama, ehFerro ? this.matFogoFerro : this.matFogoCobre);
    chama.position.set(0, 0.44, 0.70);
    grupo.add(chama);

    // Detalhe lateral: bigorna de ferro na Forja de Ferro ou cadinho de cobre na Forja de Cobre
    if (ehFerro) {
      const gBigBase = new THREE.BoxGeometry(0.36, 0.38, 0.30);
      const gBigTopo = new THREE.BoxGeometry(0.58, 0.18, 0.34);
      geos.push(gBigBase, gBigTopo);
      const mBigBase = new THREE.Mesh(gBigBase, this.matFerro);
      mBigBase.position.set(0.95, 0.19, 0.18);
      mBigBase.castShadow = true;
      const mBigTopo = new THREE.Mesh(gBigTopo, this.matFerro);
      mBigTopo.position.set(0.95, 0.46, 0.18);
      mBigTopo.castShadow = true;
      grupo.add(marcar(mBigBase), marcar(mBigTopo));
    } else {
      const gCadinho = new THREE.CylinderGeometry(0.24, 0.18, 0.34, 6);
      geos.push(gCadinho);
      const mCadinho = new THREE.Mesh(gCadinho, this.matCobre);
      mCadinho.position.set(0.86, 0.17, 0.24);
      mCadinho.castShadow = true;
      grupo.add(marcar(mCadinho));
    }

    // Fumaça animada
    const fumacas: THREE.Mesh[] = [];
    const gFum = new THREE.DodecahedronGeometry(0.18, 0);
    geos.push(gFum);
    for (let i = 0; i < 3; i++) {
      const fm = new THREE.Mesh(gFum, this.matFumaca);
      fm.position.set(0, 0.24 + altCorpo + altCham + i * 0.34, 0);
      grupo.add(fm);
      fumacas.push(fm);
    }

    // Hitbox generosa para facilitar interação com E
    const gHit = new THREE.BoxGeometry(2.1, 1.9, 1.9);
    geos.push(gHit);
    const mHit = new THREE.Mesh(gHit, this.matHitbox);
    mHit.position.set(0.2, 0.95, 0);
    grupo.add(marcar(mHit));

    this.grupo.add(grupo);
    const inst: InstanciaForja3D = {
      id,
      tipo,
      x,
      y,
      z,
      yaw,
      grupo,
      alvos,
      chama,
      fumacas,
      geometrias: geos,
    };
    this.forjas.set(id, inst);
    return inst;
  }

  obterAlvosRaycast(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const f of this.forjas.values()) {
      for (const a of f.alvos) out.push(a);
    }
    return out;
  }

  buscarForjaAlvo(raycaster: THREE.Raycaster, alcance = 4.6): InstanciaForja3D | null {
    const alvos = this.obterAlvosRaycast();
    if (alvos.length === 0) return null;
    const hits = raycaster.intersectObjects(alvos, false);
    if (hits.length === 0 || hits[0].distance > alcance) return null;
    const id = hits[0].object.userData?.forjaId as string | undefined;
    if (!id) return null;
    return this.forjas.get(id) ?? null;
  }

  listarForjas(): InstanciaForja3D[] {
    return Array.from(this.forjas.values());
  }

  atualizar(tempo: number, posCamera?: { x: number; z: number }): void {
    const camX = posCamera?.x ?? 0;
    const camZ = posCamera?.z ?? 0;
    const limitarDist = Boolean(posCamera);
    for (const f of this.forjas.values()) {
      if (limitarDist) {
        const dx = f.x - camX;
        const dz = f.z - camZ;
        if (dx * dx + dz * dz > 55 * 55) continue;
      }
      if (f.tipo === 'mesa_encantamento' || f.tipo === 'bancada_magia' || f.tipo === 'altar_lunar') {
        f.chama.position.y = 1.24 + Math.sin(tempo * 2.4 + f.x) * 0.06;
        f.chama.rotation.y = tempo * 1.4;
        continue;
      }
      if (
        f.tipo !== 'forja_cobre' &&
        f.tipo !== 'forja_ferro' &&
        f.tipo !== 'forno_tijolos_profissional' &&
        f.tipo !== 'bancada_culinaria' &&
        f.tipo !== 'braseiro'
      ) {
        continue;
      }
      const pulso = 0.88 + Math.sin(tempo * 11 + f.x) * 0.16;
      f.chama.scale.set(pulso, 0.85 + Math.cos(tempo * 14 + f.z) * 0.22, pulso);
      const yTopo = f.tipo === 'forja_ferro' ? 2.3 : f.tipo === 'braseiro' ? 1.45 : 1.7;
      for (let i = 0; i < f.fumacas.length; i++) {
        const fase = (tempo * 0.45 + i * 0.33 + f.x * 0.1) % 1;
        const fm = f.fumacas[i];
        fm.position.y = yTopo + fase * 1.15;
        fm.position.x = Math.sin(tempo * 1.5 + i) * 0.12 * fase;
        const s = 0.65 + fase * 1.1;
        fm.scale.setScalar(s);
      }
    }
  }

  limpar(): void {
    for (const f of this.forjas.values()) {
      this.grupo.remove(f.grupo);
      for (const g of f.geometrias) g.dispose();
    }
    this.forjas.clear();
  }

  dispose(): void {
    this.limpar();
    this.matPedraCobre.dispose();
    this.matCobre.dispose();
    this.matAltoForno.dispose();
    this.matFerro.dispose();
    this.matEscuro.dispose();
    this.matFogoCobre.dispose();
    this.matFogoFerro.dispose();
    this.matFumaca.dispose();
    this.matMadeira.dispose();
    this.matMadeiraEscura.dispose();
    this.matCouroMesa.dispose();
    this.matPedraCulinaria.dispose();
    this.matFerroCulinaria.dispose();
    this.matSopaRoxa.dispose();
    this.matCogumelo.dispose();
    this.matTabuaCorte.dispose();
    this.matTijoloForno.dispose();
    this.matTijoloFornoClaro.dispose();
    this.matBasePedraForno.dispose();
    this.matBrasaForno.dispose();
    this.matObsidianaEnc.dispose();
    this.matPanoRoxoEnc.dispose();
    this.matCristalEnc.dispose();
    this.matMel.dispose();
    this.matPalha.dispose();
    this.matAgua.dispose();
    this.matOsso.dispose();
    this.matEspinho.dispose();
    this.matGelo.dispose();
    this.matResina.dispose();
    this.matHitbox.dispose();
    for (const tex of this.texturas) tex.dispose();
    this.texturas.length = 0;
    this.mats32.dispose();
  }
}
