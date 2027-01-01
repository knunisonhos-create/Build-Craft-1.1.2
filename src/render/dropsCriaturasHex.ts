/**
 * Modelos 3D hexagonais low-poly para todos os demais itens dropados por inimigos e criaturas
 * (complementando `dropsAnimaisHex.ts`: carne_crua, carne_ave_crua, pena, couro).
 *
 * Cada item é construído como um `THREE.Group` leve (2–7 peças, bem abaixo de 12 peças / 4.000 tris),
 * com cache de materiais/texturas 32x32 NearestFilter em SRGBColorSpace e `dispose()` explícito.
 */

import * as THREE from 'three';
import type { TipoItemId } from '../jogo/inventarioLogica';
import { bloquearSeObjetoPesado } from './guardaPesoObjetos';

export const IDS_DROPS_CRIATURAS_HEX = [
  'amora_azul',
  'amora_dourada',
  'amuleto_congelado',
  'banha',
  'cajado_nivel_2',
  'chave_enferrujada',
  'cogumelo_luminoso',
  'coracao_gelo',
  'cranio',
  'dente_crocodilo',
  'escama',
  'espinho_gigante',
  'essencia_sombria',
  'fibra_grama',
  'flor_cacto',
  'flor_lunar',
  'fragmento_lua_sangue',
  'fragmento_mapa',
  'garra_fera',
  'garra_harpia',
  'gazua',
  'gel_azul',
  'glandula',
  'la',
  'leite',
  'lodo_negro',
  'madeira',
  'mandibula',
  'moeda',
  'musgo',
  'nucleo_azul',
  'nucleo_viscoso',
  'olho_vidro',
  'osso',
  'osso_amaldicoado',
  'ovo',
  'pagina',
  'pedra',
  'pedra_lua',
  'pelagem_branca',
  'pele_lobo',
  'pele_troll',
  'pelo_lunar',
  'pluma_dourada',
  'presa_ancestral',
  'presa_javali',
  'presa_lobo',
  'quitina',
  'sangue_troll',
  'semente',
  'sucata_goblin',
] as const;

export type TipoDropCriaturaHex = (typeof IDS_DROPS_CRIATURAS_HEX)[number];

const SET_DROPS_CRIATURAS = new Set<string>(IDS_DROPS_CRIATURAS_HEX);

export function ehDropCriaturaHex(itemId: TipoItemId): itemId is TipoDropCriaturaHex {
  return SET_DROPS_CRIATURAS.has(itemId);
}

type Pt2 = readonly [number, number];

function rgbHex(hex: number): [number, number, number] {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
}

export class FabricaDropsCriaturasHex {
  private readonly texturas: THREE.CanvasTexture[] = [];
  private readonly materiais = new Map<string, THREE.MeshStandardMaterial>();
  private readonly geometrias: THREE.BufferGeometry[] = [];
  private readonly cacheGrupos = new Map<TipoDropCriaturaHex, THREE.Group>();

  private criarTextura(
    corHex: number,
    seedInicial: number,
    padrao: 'organico' | 'metal' | 'cristal' | 'pano' | 'madeira' | 'osso',
  ): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const im = ctx.createImageData(32, 32);
    const [br, bg, bb] = rgbHex(corHex);
    let seed = seedInicial;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        let delta = (rnd() - 0.5) * 30;
        if (padrao === 'metal') {
          delta += (y % 6 === 0 ? -28 : y % 9 === 0 ? 22 : 0);
        } else if (padrao === 'cristal') {
          delta += ((x + y) % 8 === 0 ? 40 : (x - y + 32) % 12 === 0 ? -28 : 0);
        } else if (padrao === 'pano') {
          delta += ((x + y) % 4 === 0 ? -22 : 16);
        } else if (padrao === 'madeira') {
          delta += (x % 7 === 0 ? -34 : Math.sin(y * 0.5) * 18);
        } else if (padrao === 'osso') {
          delta += ((x * 3 + y * 7) % 15 === 0 ? -28 : 12);
        } else {
          delta += ((x * 5 + y * 11) % 15 === 0 ? -24 : 0);
        }
        const k = (y * 32 + x) * 4;
        im.data[k] = Math.max(0, Math.min(255, Math.round(br + delta)));
        im.data[k + 1] = Math.max(0, Math.min(255, Math.round(bg + delta * 0.92)));
        im.data[k + 2] = Math.max(0, Math.min(255, Math.round(bb + delta * 0.85)));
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
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    this.texturas.push(t);
    return t;
  }

  private mat(
    chave: string,
    cor: number,
    padrao: 'organico' | 'metal' | 'cristal' | 'pano' | 'madeira' | 'osso' = 'organico',
    opts?: {
      emissive?: number;
      emissiveIntensity?: number;
      roughness?: number;
      metalness?: number;
      transparent?: boolean;
      opacity?: number;
    },
  ): THREE.MeshStandardMaterial {
    const cacheKey = `${chave}:${cor}:${padrao}:${opts?.emissive ?? 0}:${opts?.opacity ?? 1}`;
    let m = this.materiais.get(cacheKey);
    if (!m) {
      let hash = 73;
      for (let i = 0; i < cacheKey.length; i++) {
        hash = (hash * 31 + cacheKey.charCodeAt(i)) % 2147483647;
      }
      const tex = this.criarTextura(cor, hash, padrao);
      m = new THREE.MeshStandardMaterial({
        ...(tex ? { map: tex } : { color: cor }),
        emissive: opts?.emissive ?? 0x000000,
        emissiveIntensity: opts?.emissiveIntensity ?? 0,
        roughness: opts?.roughness ?? (padrao === 'metal' ? 0.52 : padrao === 'cristal' ? 0.25 : 0.9),
        metalness: opts?.metalness ?? (padrao === 'metal' ? 0.35 : 0.0),
        transparent: Boolean(opts?.transparent),
        opacity: opts?.opacity ?? 1,
        envMapIntensity: padrao === 'cristal' ? 0.9 : 0,
        flatShading: true,
      });
      this.materiais.set(cacheKey, m);
    }
    return m;
  }

  private addMesh(
    pai: THREE.Object3D,
    geo: THREE.BufferGeometry,
    material: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ): THREE.Mesh {
    this.geometrias.push(geo);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    pai.add(mesh);
    return mesh;
  }

  private slab(
    pai: THREE.Object3D,
    pts: readonly Pt2[],
    espessura: number,
    material: THREE.Material,
    y = 0,
    escala = 1,
  ): THREE.Mesh {
    const sh = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0] * escala, p[1] * escala)));
    const geo = new THREE.ExtrudeGeometry(sh, {
      depth: espessura,
      bevelEnabled: true,
      bevelSize: espessura * 0.14,
      bevelThickness: espessura * 0.14,
      bevelSegments: 1,
    });
    const m = this.addMesh(pai, geo, material, 0, y, 0, -Math.PI * 0.5, 0, 0);
    return m;
  }

  private construirTemplate(itemId: TipoDropCriaturaHex): THREE.Group {
    const g = new THREE.Group();

    switch (itemId) {
      case 'amora_azul':
      case 'amora_dourada': {
        const cor = itemId === 'amora_azul' ? 0x3b82f6 : 0xf5b942;
        const em = itemId === 'amora_azul' ? 0x1d4ed8 : 0xd97706;
        const mFruta = this.mat(itemId, cor, 'organico', { emissive: em, emissiveIntensity: 0.25, roughness: 0.45 });
        const mFolha = this.mat('folha_berry', 0x3f7d3a, 'organico');
        this.addMesh(g, new THREE.DodecahedronGeometry(0.085, 0), mFruta, -0.07, 0.04, 0.02);
        this.addMesh(g, new THREE.DodecahedronGeometry(0.082, 0), mFruta, 0.07, 0.04, 0.03);
        this.addMesh(g, new THREE.DodecahedronGeometry(0.078, 0), mFruta, 0, 0.03, -0.07);
        this.addMesh(g, new THREE.DodecahedronGeometry(0.072, 0), mFruta, 0, 0.12, -0.01);
        this.addMesh(g, new THREE.BoxGeometry(0.14, 0.025, 0.08), mFolha, 0.06, 0.17, 0.02, 0.15, 0.4, -0.35);
        this.addMesh(g, new THREE.CylinderGeometry(0.012, 0.016, 0.09, 5), mFolha, 0, 0.18, 0);
        break;
      }
      case 'amuleto_congelado': {
        const mGelo = this.mat('gelo_amul', 0x7dd3fc, 'cristal', { emissive: 0x0ea5e9, emissiveIntensity: 0.4 });
        const mPrata = this.mat('prata_amul', 0xcbd5e1, 'metal');
        this.addMesh(g, new THREE.TorusGeometry(0.13, 0.02, 5, 8), mPrata, 0, 0.1, 0);
        this.addMesh(g, new THREE.OctahedronGeometry(0.1, 0), mGelo, 0, 0.09, 0);
        this.addMesh(g, new THREE.TorusGeometry(0.09, 0.012, 4, 8), mPrata, 0, 0.23, 0, Math.PI * 0.5, 0, 0);
        break;
      }
      case 'banha': {
        const mBanha = this.mat('banha', 0xf3e4be, 'organico', { roughness: 0.6 });
        const mRisco = this.mat('banha_borda', 0xd6bd8c, 'organico');
        this.addMesh(g, new THREE.BoxGeometry(0.28, 0.12, 0.2), mRisco, 0, 0.06, 0);
        this.addMesh(g, new THREE.BoxGeometry(0.24, 0.09, 0.16), mBanha, 0, 0.11, 0);
        break;
      }
      case 'cajado_nivel_2': {
        const mMad = this.mat('caj_mad', 0x452b3d, 'madeira');
        const mMetal = this.mat('caj_ouro', 0xc084fc, 'metal', { emissive: 0x7e22ce, emissiveIntensity: 0.35 });
        const mOrbe = this.mat('caj_orbe', 0xd8b4fe, 'cristal', { emissive: 0xa855f7, emissiveIntensity: 0.9 });
        this.addMesh(g, new THREE.CylinderGeometry(0.026, 0.022, 0.72, 6), mMad, 0, 0.24, 0, 0, 0, -0.35);
        this.addMesh(g, new THREE.CylinderGeometry(0.048, 0.036, 0.08, 6), mMetal, 0.11, 0.52, 0, 0, 0, -0.35);
        this.addMesh(g, new THREE.OctahedronGeometry(0.085, 0), mOrbe, 0.14, 0.61, 0);
        break;
      }
      case 'chave_enferrujada': {
        const mFer = this.mat('fer_ferrugem', 0x7c5134, 'metal');
        this.addMesh(g, new THREE.TorusGeometry(0.085, 0.022, 5, 6), mFer, -0.13, 0.08, 0, Math.PI * 0.5, 0, 0);
        this.addMesh(g, new THREE.CylinderGeometry(0.02, 0.02, 0.26, 6), mFer, 0.04, 0.08, 0, 0, 0, Math.PI * 0.5);
        this.addMesh(g, new THREE.BoxGeometry(0.03, 0.025, 0.07), mFer, 0.11, 0.08, 0.04);
        this.addMesh(g, new THREE.BoxGeometry(0.025, 0.025, 0.05), mFer, 0.16, 0.08, 0.035);
        break;
      }
      case 'cogumelo_luminoso': {
        const mCaule = this.mat('cog_caule', 0xd8f3dc, 'organico');
        const mCap = this.mat('cog_lum', 0x2dd4bf, 'cristal', { emissive: 0x0d9488, emissiveIntensity: 0.75 });
        const mPinta = this.mat('cog_pinta', 0x99f6e4, 'cristal', { emissive: 0x5eead4, emissiveIntensity: 0.9 });
        this.addMesh(g, new THREE.CylinderGeometry(0.042, 0.056, 0.18, 6), mCaule, 0, 0.09, 0);
        this.addMesh(g, new THREE.ConeGeometry(0.16, 0.14, 6), mCap, 0, 0.21, 0);
        this.addMesh(g, new THREE.DodecahedronGeometry(0.026, 0), mPinta, 0.06, 0.22, 0.06);
        this.addMesh(g, new THREE.DodecahedronGeometry(0.022, 0), mPinta, -0.07, 0.21, -0.03);
        break;
      }
      case 'coracao_gelo': {
        const mGelo = this.mat('cor_gelo', 0x93c5fd, 'cristal', { emissive: 0x38bdf8, emissiveIntensity: 0.55 });
        const mNuc = this.mat('cor_nuc', 0xe0f2fe, 'cristal', { emissive: 0x7dd3fc, emissiveIntensity: 0.8 });
        this.addMesh(g, new THREE.OctahedronGeometry(0.13, 0), mGelo, 0, 0.13, 0, 0.35, 0.4, 0.2);
        this.addMesh(g, new THREE.DodecahedronGeometry(0.07, 0), mNuc, -0.06, 0.18, 0);
        this.addMesh(g, new THREE.DodecahedronGeometry(0.07, 0), mNuc, 0.06, 0.18, 0);
        break;
      }
      case 'cranio': {
        const mOsso = this.mat('cranio_osso', 0xe5dec9, 'osso');
        const mCav = this.mat('cranio_cav', 0x262320, 'organico');
        this.addMesh(g, new THREE.DodecahedronGeometry(0.14, 0), mOsso, 0, 0.14, 0);
        this.addMesh(g, new THREE.BoxGeometry(0.15, 0.09, 0.12), mOsso, 0, 0.05, 0.06);
        this.addMesh(g, new THREE.BoxGeometry(0.05, 0.05, 0.04), mCav, -0.05, 0.13, 0.12);
        this.addMesh(g, new THREE.BoxGeometry(0.05, 0.05, 0.04), mCav, 0.05, 0.13, 0.12);
        break;
      }
      case 'dente_crocodilo': {
        const mDente = this.mat('dente_croc', 0xefe9d5, 'osso');
        const mBase = this.mat('dente_base', 0x9b8e73, 'organico');
        this.addMesh(g, new THREE.CylinderGeometry(0.045, 0.036, 0.07, 6), mBase, 0, 0.035, 0);
        this.addMesh(g, new THREE.ConeGeometry(0.048, 0.22, 6), mDente, 0.02, 0.16, 0, 0, 0, -0.2);
        break;
      }
      case 'escama': {
        const mEsc = this.mat('escama', 0x3b7a57, 'cristal', { roughness: 0.35, metalness: 0.2 });
        const mBorda = this.mat('escama_b', 0x254f38, 'organico');
        const pts: Pt2[] = [[0, 0.16], [0.14, 0.06], [0.1, -0.13], [-0.1, -0.13], [-0.14, 0.06]];
        this.slab(g, pts, 0.03, mBorda, 0.02, 1.08);
        this.slab(g, pts, 0.042, mEsc, 0.022, 0.92);
        break;
      }
      case 'espinho_gigante': {
        const mEsp = this.mat('espinho', 0x3f6b35, 'madeira');
        const mPonta = this.mat('espinho_p', 0x9fb580, 'osso');
        this.addMesh(g, new THREE.CylinderGeometry(0.055, 0.085, 0.16, 6), mEsp, 0, 0.08, 0, 0, 0, -0.22);
        this.addMesh(g, new THREE.ConeGeometry(0.055, 0.22, 6), mPonta, 0.04, 0.25, 0, 0, 0, -0.34);
        break;
      }
      case 'essencia_sombria': {
        const mNuc = this.mat('ess_somb', 0x7e22ce, 'cristal', { emissive: 0x6b21a8, emissiveIntensity: 0.85 });
        const mAnel = this.mat('ess_anel', 0xc084fc, 'cristal', { emissive: 0xa855f7, emissiveIntensity: 0.55 });
        this.addMesh(g, new THREE.OctahedronGeometry(0.11, 0), mNuc, 0, 0.14, 0);
        this.addMesh(g, new THREE.TorusGeometry(0.16, 0.016, 4, 6), mAnel, 0, 0.14, 0, Math.PI * 0.35, 0.3, 0);
        break;
      }
      case 'fibra_grama': {
        const mFib = this.mat('fibra', 0x6aa84f, 'organico');
        const mAtilho = this.mat('fibra_laco', 0xc29b61, 'pano');
        this.addMesh(g, new THREE.CylinderGeometry(0.045, 0.06, 0.34, 6), mFib, 0, 0.07, 0, 0.12, 0.2, Math.PI * 0.5);
        this.addMesh(g, new THREE.CylinderGeometry(0.04, 0.05, 0.3, 6), mFib, 0.02, 0.1, 0.05, -0.1, -0.15, Math.PI * 0.5);
        this.addMesh(g, new THREE.CylinderGeometry(0.068, 0.068, 0.045, 6), mAtilho, 0, 0.08, 0.02, 0, 0, Math.PI * 0.5);
        break;
      }
      case 'flor_cacto': {
        const mPet = this.mat('flor_cacto', 0xe11d74, 'pano', { emissive: 0x9d174d, emissiveIntensity: 0.25 });
        const mCentro = this.mat('flor_centro', 0xfacc15, 'organico');
        const mBase = this.mat('flor_base', 0x3b7a37, 'organico');
        this.addMesh(g, new THREE.CylinderGeometry(0.04, 0.06, 0.06, 6), mBase, 0, 0.03, 0);
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          this.addMesh(g, new THREE.BoxGeometry(0.11, 0.04, 0.07), mPet, Math.cos(a) * 0.08, 0.08, Math.sin(a) * 0.08, 0, -a, 0.35);
        }
        this.addMesh(g, new THREE.DodecahedronGeometry(0.055, 0), mCentro, 0, 0.1, 0);
        break;
      }
      case 'flor_lunar': {
        const mPet = this.mat('flor_lun', 0xe2e8f0, 'cristal', { emissive: 0x93c5fd, emissiveIntensity: 0.45 });
        const mNuc = this.mat('flor_lun_nuc', 0xc4b5fd, 'cristal', { emissive: 0xa78bfa, emissiveIntensity: 0.75 });
        const mCaule = this.mat('flor_lun_c', 0x475569, 'organico');
        this.addMesh(g, new THREE.CylinderGeometry(0.018, 0.025, 0.14, 5), mCaule, 0, 0.07, 0);
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2 + 0.35;
          this.addMesh(g, new THREE.OctahedronGeometry(0.068, 0), mPet, Math.cos(a) * 0.075, 0.14, Math.sin(a) * 0.075, 0, -a, 0.4);
        }
        this.addMesh(g, new THREE.OctahedronGeometry(0.055, 0), mNuc, 0, 0.18, 0);
        break;
      }
      case 'fragmento_lua_sangue': {
        const mSangue = this.mat('frag_lua_sangue', 0xef4444, 'cristal', { emissive: 0xb91c1c, emissiveIntensity: 0.9 });
        const mEscuro = this.mat('frag_lua_base', 0x450a0a, 'metal');
        this.addMesh(g, new THREE.CylinderGeometry(0.065, 0.085, 0.2, 6), mSangue, 0, 0.13, 0, 0.12, 0.2, 0);
        this.addMesh(g, new THREE.ConeGeometry(0.065, 0.15, 6), mSangue, 0.01, 0.29, 0.01, 0.12, 0.2, 0);
        this.addMesh(g, new THREE.CylinderGeometry(0.09, 0.05, 0.06, 6), mEscuro, 0, 0.03, 0);
        break;
      }
      case 'fragmento_mapa': {
        const mPapel = this.mat('mapa_papel', 0xe6d3a3, 'pano');
        const mMarca = this.mat('mapa_x', 0xb91c1c, 'organico');
        this.addMesh(g, new THREE.BoxGeometry(0.28, 0.018, 0.22), mPapel, 0, 0.04, 0, 0, 0.18, 0);
        this.addMesh(g, new THREE.BoxGeometry(0.08, 0.022, 0.02), mMarca, 0.04, 0.046, 0.02, 0, 0.9, 0);
        this.addMesh(g, new THREE.BoxGeometry(0.08, 0.022, 0.02), mMarca, 0.04, 0.046, 0.02, 0, -0.6, 0);
        this.addMesh(g, new THREE.CylinderGeometry(0.024, 0.024, 0.22, 6), mPapel, -0.14, 0.05, 0, Math.PI * 0.5, 0, 0.18);
        break;
      }
      case 'garra_fera':
      case 'garra_harpia': {
        const ehHarpia = itemId === 'garra_harpia';
        const mGarra = this.mat(itemId, ehHarpia ? 0x1e293b : 0x3b332e, 'osso');
        const mBase = this.mat(ehHarpia ? 'garra_ouro' : 'garra_osso', ehHarpia ? 0xd9a441 : 0xd6cdb8, ehHarpia ? 'metal' : 'osso');
        this.addMesh(g, new THREE.CylinderGeometry(0.05, 0.06, 0.09, 6), mBase, -0.05, 0.05, 0, 0, 0, 0.45);
        this.addMesh(g, new THREE.CylinderGeometry(0.036, 0.05, 0.16, 6), mGarra, 0.02, 0.14, 0, 0, 0, 0.15);
        this.addMesh(g, new THREE.ConeGeometry(0.036, 0.15, 6), mGarra, 0.07, 0.26, 0, 0, 0, -0.45);
        break;
      }
      case 'gazua': {
        const mAco = this.mat('gazua_aco', 0x94a3b8, 'metal');
        const mCabo = this.mat('gazua_cabo', 0x7c4a26, 'pano');
        this.addMesh(g, new THREE.CylinderGeometry(0.014, 0.014, 0.34, 6), mAco, 0, 0.05, 0, 0, 0.25, Math.PI * 0.5);
        this.addMesh(g, new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6), mAco, 0, 0.06, 0.03, 0, -0.35, Math.PI * 0.5);
        this.addMesh(g, new THREE.BoxGeometry(0.09, 0.035, 0.075), mCabo, -0.08, 0.055, 0.01);
        break;
      }
      case 'gel_azul': {
        const mGel = this.mat('gel_azul', 0x38bdf8, 'cristal', { transparent: true, opacity: 0.85, emissive: 0x0284c7, emissiveIntensity: 0.35 });
        this.addMesh(g, new THREE.DodecahedronGeometry(0.13, 0), mGel, 0, 0.11, 0);
        this.addMesh(g, new THREE.CylinderGeometry(0.15, 0.17, 0.04, 6), mGel, 0, 0.02, 0);
        break;
      }
      case 'glandula': {
        const mSaco = this.mat('glandula', 0x65a30d, 'organico', { emissive: 0x3f6212, emissiveIntensity: 0.3 });
        const mBico = this.mat('glandula_b', 0xa3e635, 'organico');
        this.addMesh(g, new THREE.DodecahedronGeometry(0.12, 0), mSaco, 0, 0.1, 0);
        this.addMesh(g, new THREE.CylinderGeometry(0.035, 0.06, 0.1, 6), mBico, 0.07, 0.19, 0, 0, 0, -0.5);
        break;
      }
      case 'la': {
        const mLa = this.mat('la_branca', 0xf5f5f0, 'pano');
        this.addMesh(g, new THREE.DodecahedronGeometry(0.12, 0), mLa, 0, 0.11, 0);
        this.addMesh(g, new THREE.DodecahedronGeometry(0.08, 0), mLa, 0.08, 0.08, 0.04);
        this.addMesh(g, new THREE.DodecahedronGeometry(0.08, 0), mLa, -0.08, 0.08, -0.04);
        break;
      }
      case 'leite': {
        const mJar = this.mat('leite_jar', 0xd6d3d1, 'osso');
        const mLiq = this.mat('leite_liq', 0xffffff, 'organico', { roughness: 0.3 });
        const mRolha = this.mat('leite_rolha', 0x92623a, 'madeira');
        this.addMesh(g, new THREE.CylinderGeometry(0.07, 0.095, 0.2, 6), mJar, 0, 0.1, 0);
        this.addMesh(g, new THREE.CylinderGeometry(0.048, 0.068, 0.06, 6), mLiq, 0, 0.21, 0);
        this.addMesh(g, new THREE.CylinderGeometry(0.042, 0.042, 0.045, 6), mRolha, 0, 0.25, 0);
        break;
      }
      case 'lodo_negro': {
        const mLodo = this.mat('lodo_negro', 0x1e1b22, 'organico', { roughness: 0.28 });
        const mBolha = this.mat('lodo_bolha', 0x3f374a, 'cristal', { roughness: 0.2 });
        this.addMesh(g, new THREE.CylinderGeometry(0.18, 0.22, 0.055, 6), mLodo, 0, 0.03, 0);
        this.addMesh(g, new THREE.DodecahedronGeometry(0.065, 0), mBolha, -0.06, 0.07, 0.03);
        this.addMesh(g, new THREE.DodecahedronGeometry(0.045, 0), mBolha, 0.08, 0.06, -0.04);
        break;
      }
      case 'madeira': {
        const mCasca = this.mat('mad_casca', 0x6b4423, 'madeira');
        const mMiolo = this.mat('mad_miolo', 0xc99c66, 'madeira');
        this.addMesh(g, new THREE.CylinderGeometry(0.085, 0.09, 0.36, 6), mCasca, 0, 0.08, 0, 0, 0.2, Math.PI * 0.5);
        this.addMesh(g, new THREE.CylinderGeometry(0.068, 0.068, 0.37, 6), mMiolo, 0, 0.08, 0, 0, 0.2, Math.PI * 0.5);
        break;
      }
      case 'mandibula': {
        const mQui = this.mat('mandibula', 0x5c341d, 'metal');
        const mPonta = this.mat('mand_p', 0x2b160b, 'metal');
        this.addMesh(g, new THREE.BoxGeometry(0.09, 0.05, 0.07), mQui, 0, 0.06, -0.06);
        this.addMesh(g, new THREE.ConeGeometry(0.038, 0.2, 5), mPonta, -0.07, 0.08, 0.04, Math.PI * 0.45, 0, -0.45);
        this.addMesh(g, new THREE.ConeGeometry(0.038, 0.2, 5), mPonta, 0.07, 0.08, 0.04, Math.PI * 0.45, 0, 0.45);
        break;
      }
      case 'moeda': {
        const mOuro = this.mat('moeda_ouro', 0xfacc15, 'metal', { emissive: 0xca8a04, emissiveIntensity: 0.2 });
        const mBorda = this.mat('moeda_borda', 0xb45309, 'metal');
        this.addMesh(g, new THREE.CylinderGeometry(0.1, 0.1, 0.035, 8), mBorda, -0.04, 0.025, 0.02);
        this.addMesh(g, new THREE.CylinderGeometry(0.088, 0.088, 0.04, 8), mOuro, -0.04, 0.028, 0.02);
        this.addMesh(g, new THREE.CylinderGeometry(0.095, 0.095, 0.035, 8), mOuro, 0.05, 0.06, -0.02, 0.35, 0, 0.4);
        break;
      }
      case 'musgo': {
        const mMusgo = this.mat('musgo', 0x4d7c0f, 'organico');
        const mClaro = this.mat('musgo_c', 0x65a30d, 'organico');
        this.addMesh(g, new THREE.DodecahedronGeometry(0.11, 0), mMusgo, -0.05, 0.06, 0);
        this.addMesh(g, new THREE.DodecahedronGeometry(0.09, 0), mClaro, 0.06, 0.07, 0.04);
        this.addMesh(g, new THREE.DodecahedronGeometry(0.07, 0), mMusgo, 0.02, 0.09, -0.06);
        break;
      }
      case 'nucleo_azul': {
        const mNuc = this.mat('nuc_azul', 0x0ea5e9, 'cristal', { emissive: 0x0284c7, emissiveIntensity: 0.8 });
        const mAro = this.mat('nuc_aro', 0x334155, 'metal');
        this.addMesh(g, new THREE.OctahedronGeometry(0.11, 0), mNuc, 0, 0.14, 0);
        this.addMesh(g, new THREE.TorusGeometry(0.14, 0.018, 4, 6), mAro, 0, 0.14, 0, Math.PI * 0.5, 0, 0);
        break;
      }
      case 'nucleo_viscoso': {
        const mVerde = this.mat('nuc_visc', 0x84cc16, 'cristal', { emissive: 0x4d7c0f, emissiveIntensity: 0.55, transparent: true, opacity: 0.9 });
        const mAnel = this.mat('nuc_visc_a', 0x365314, 'organico');
        this.addMesh(g, new THREE.DodecahedronGeometry(0.11, 0), mVerde, 0, 0.12, 0);
        this.addMesh(g, new THREE.TorusGeometry(0.14, 0.022, 4, 6), mAnel, 0, 0.06, 0, Math.PI * 0.5, 0, 0);
        break;
      }
      case 'olho_vidro': {
        const mBranco = this.mat('olho_b', 0xf1f5f9, 'cristal', { roughness: 0.18 });
        const mIris = this.mat('olho_i', 0x2563eb, 'cristal', { emissive: 0x1d4ed8, emissiveIntensity: 0.35 });
        const mPupila = this.mat('olho_p', 0x0f172a, 'organico');
        this.addMesh(g, new THREE.IcosahedronGeometry(0.12, 0), mBranco, 0, 0.12, 0);
        this.addMesh(g, new THREE.CylinderGeometry(0.055, 0.055, 0.03, 6), mIris, 0, 0.12, 0.105, Math.PI * 0.5, 0, 0);
        this.addMesh(g, new THREE.CylinderGeometry(0.025, 0.025, 0.035, 6), mPupila, 0, 0.12, 0.112, Math.PI * 0.5, 0, 0);
        break;
      }
      case 'osso':
      case 'osso_amaldicoado': {
        const ehAmal = itemId === 'osso_amaldicoado';
        const mOsso = this.mat(itemId, ehAmal ? 0x6b5c7a : 0xe5dec9, 'osso', ehAmal ? { emissive: 0x6b21a8, emissiveIntensity: 0.55 } : undefined);
        this.addMesh(g, new THREE.CylinderGeometry(0.036, 0.036, 0.34, 6), mOsso, 0, 0.06, 0, 0, 0, Math.PI * 0.5);
        this.addMesh(g, new THREE.DodecahedronGeometry(0.052, 0), mOsso, -0.17, 0.06, 0.03);
        this.addMesh(g, new THREE.DodecahedronGeometry(0.052, 0), mOsso, -0.17, 0.06, -0.03);
        this.addMesh(g, new THREE.DodecahedronGeometry(0.052, 0), mOsso, 0.17, 0.06, 0.03);
        this.addMesh(g, new THREE.DodecahedronGeometry(0.052, 0), mOsso, 0.17, 0.06, -0.03);
        break;
      }
      case 'ovo': {
        const mOvo = this.mat('ovo', 0xfef3c7, 'osso');
        const mNinho = this.mat('ninho', 0x92623a, 'madeira');
        this.addMesh(g, new THREE.TorusGeometry(0.11, 0.028, 4, 6), mNinho, 0, 0.03, 0, Math.PI * 0.5, 0, 0);
        const ovoMesh = this.addMesh(g, new THREE.DodecahedronGeometry(0.095, 0), mOvo, 0, 0.11, 0);
        ovoMesh.scale.set(0.86, 1.18, 0.86);
        break;
      }
      case 'pagina': {
        const mPapel = this.mat('pagina', 0xefe2bc, 'pano');
        const mTinta = this.mat('pagina_t', 0x3b2f2f, 'organico');
        this.addMesh(g, new THREE.BoxGeometry(0.24, 0.016, 0.3), mPapel, 0, 0.03, 0, 0, 0.15, 0);
        this.addMesh(g, new THREE.BoxGeometry(0.16, 0.02, 0.022), mTinta, 0, 0.034, -0.07, 0, 0.15, 0);
        this.addMesh(g, new THREE.BoxGeometry(0.14, 0.02, 0.022), mTinta, 0, 0.034, 0, 0, 0.15, 0);
        this.addMesh(g, new THREE.BoxGeometry(0.11, 0.02, 0.022), mTinta, -0.02, 0.034, 0.07, 0, 0.15, 0);
        break;
      }
      case 'pedra': {
        const mPed = this.mat('pedra', 0x8b8d91, 'organico');
        const mEsc = this.mat('pedra_e', 0x62666b, 'organico');
        this.addMesh(g, new THREE.DodecahedronGeometry(0.13, 0), mPed, -0.03, 0.09, 0);
        this.addMesh(g, new THREE.DodecahedronGeometry(0.085, 0), mEsc, 0.09, 0.06, 0.05);
        break;
      }
      case 'pedra_lua': {
        const mLua = this.mat('pedra_lua', 0xc7d2fe, 'cristal', { emissive: 0x818cf8, emissiveIntensity: 0.6 });
        this.addMesh(g, new THREE.CylinderGeometry(0.07, 0.11, 0.2, 6), mLua, 0, 0.1, 0);
        this.addMesh(g, new THREE.ConeGeometry(0.07, 0.1, 6), mLua, 0, 0.25, 0);
        break;
      }
      case 'pelagem_branca':
      case 'pele_lobo':
      case 'pele_troll': {
        const cor = itemId === 'pelagem_branca' ? 0xf1f5f9 : itemId === 'pele_lobo' ? 0x64748b : 0x4d7c3f;
        const borda = itemId === 'pelagem_branca' ? 0xcbd5e1 : itemId === 'pele_lobo' ? 0x334155 : 0x2f5226;
        const o: Pt2[] = [
          [-0.1, 0.22], [0.1, 0.22], [0.22, 0.1], [0.18, -0.14],
          [0, -0.22], [-0.18, -0.14], [-0.22, 0.1],
        ];
        this.slab(g, o, 0.025, this.mat(`${itemId}_b`, borda, 'pano'), 0.02, 1.05);
        this.slab(g, o, 0.036, this.mat(itemId, cor, 'pano'), 0.024, 0.88);
        break;
      }
      case 'pelo_lunar': {
        const mPelo = this.mat('pelo_lun', 0xdbeafe, 'pano', { emissive: 0x60a5fa, emissiveIntensity: 0.35 });
        this.addMesh(g, new THREE.ConeGeometry(0.065, 0.18, 5), mPelo, -0.05, 0.09, 0, 0, 0, 0.3);
        this.addMesh(g, new THREE.ConeGeometry(0.058, 0.22, 5), mPelo, 0.02, 0.11, 0.03, -0.2, 0, -0.15);
        this.addMesh(g, new THREE.ConeGeometry(0.05, 0.16, 5), mPelo, 0.07, 0.08, -0.04, 0.25, 0, -0.4);
        break;
      }
      case 'pluma_dourada': {
        const mOuro = this.mat('pluma_ouro', 0xfbbf24, 'metal', { emissive: 0xb45309, emissiveIntensity: 0.3 });
        const mHaste = this.mat('pluma_haste', 0xfef08a, 'osso');
        this.addMesh(g, new THREE.BoxGeometry(0.11, 0.018, 0.34), mOuro, 0, 0.08, 0, 0.18, 0.2, 0.15);
        this.addMesh(g, new THREE.CylinderGeometry(0.012, 0.016, 0.42, 5), mHaste, 0, 0.08, 0.01, 1.38, 0.2, 0.15);
        break;
      }
      case 'presa_ancestral':
      case 'presa_lobo': {
        const grande = itemId === 'presa_ancestral';
        const mMarfim = this.mat(itemId, grande ? 0xf5ecd6 : 0xf1ece1, 'osso');
        const mAnel = this.mat('presa_runa', grande ? 0x6b21a8 : 0x7c2d12, 'metal', grande ? { emissive: 0x9333ea, emissiveIntensity: 0.35 } : undefined);
        this.addMesh(g, new THREE.CylinderGeometry(0.045, 0.058, grande ? 0.14 : 0.08, 6), mAnel, -0.05, 0.06, 0, 0, 0, 0.35);
        this.addMesh(g, new THREE.ConeGeometry(grande ? 0.052 : 0.042, grande ? 0.28 : 0.2, 6), mMarfim, 0.04, grande ? 0.22 : 0.17, 0, 0, 0, -0.35);
        break;
      }
      case 'presa_javali': {
        const mJav = this.mat('presa_jav', 0xf0e6ce, 'osso');
        const mBase = this.mat('presa_jav_b', 0x6b4c3b, 'organico');
        this.addMesh(g, new THREE.BoxGeometry(0.16, 0.06, 0.07), mBase, 0, 0.04, 0);
        this.addMesh(g, new THREE.ConeGeometry(0.036, 0.2, 5), mJav, -0.09, 0.11, 0, 0, 0, 0.65);
        this.addMesh(g, new THREE.ConeGeometry(0.036, 0.2, 5), mJav, 0.09, 0.11, 0, 0, 0, -0.65);
        break;
      }
      case 'quitina': {
        const mQui = this.mat('quitina', 0x7c3f21, 'metal', { roughness: 0.42 });
        const o: Pt2[] = [[0, 0.16], [0.15, 0.08], [0.13, -0.14], [-0.13, -0.14], [-0.15, 0.08]];
        this.slab(g, o, 0.05, mQui, 0.03, 1.0);
        this.addMesh(g, new THREE.BoxGeometry(0.22, 0.03, 0.04), this.mat('quitina_c', 0x451a03, 'metal'), 0, 0.085, 0);
        break;
      }
      case 'sangue_troll': {
        const mVidro = this.mat('frasco_vidro', 0xcbd5e1, 'cristal', { transparent: true, opacity: 0.55 });
        const mLiq = this.mat('sangue_troll', 0x16a34a, 'cristal', { emissive: 0x15803d, emissiveIntensity: 0.45 });
        const mRolha = this.mat('sangue_rolha', 0x92623a, 'madeira');
        this.addMesh(g, new THREE.CylinderGeometry(0.075, 0.095, 0.13, 6), mLiq, 0, 0.075, 0);
        this.addMesh(g, new THREE.CylinderGeometry(0.082, 0.102, 0.19, 6), mVidro, 0, 0.105, 0);
        this.addMesh(g, new THREE.CylinderGeometry(0.038, 0.042, 0.05, 6), mRolha, 0, 0.22, 0);
        break;
      }
      case 'semente': {
        const mSem = this.mat('semente', 0xc89d4c, 'organico');
        this.addMesh(g, new THREE.ConeGeometry(0.042, 0.1, 5), mSem, -0.06, 0.05, 0.03, 0.5, 0.3, 0.4);
        this.addMesh(g, new THREE.ConeGeometry(0.042, 0.1, 5), mSem, 0.06, 0.05, 0.02, -0.4, -0.2, -0.3);
        this.addMesh(g, new THREE.ConeGeometry(0.04, 0.095, 5), mSem, 0, 0.05, -0.06, 0.3, 1.1, 0);
        break;
      }
      case 'sucata_goblin': {
        const mFer = this.mat('sucata_fer', 0x64748b, 'metal');
        const mFerEsc = this.mat('sucata_esc', 0x78350f, 'metal');
        this.addMesh(g, new THREE.BoxGeometry(0.24, 0.045, 0.18), mFerEsc, 0, 0.04, 0, 0, 0.3, 0);
        this.addMesh(g, new THREE.TorusGeometry(0.085, 0.02, 4, 6), mFer, 0.05, 0.075, 0.02, Math.PI * 0.5, 0, 0);
        this.addMesh(g, new THREE.CylinderGeometry(0.022, 0.022, 0.18, 5), mFer, -0.07, 0.07, -0.02, 0, 0.5, Math.PI * 0.5);
        break;
      }
    }

    const box = new THREE.Box3().setFromObject(g);
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);
    if (maxDim > 0.001 && maxDim < 0.44) {
      const escala = Math.min(1.85, 0.46 / maxDim);
      g.scale.setScalar(escala);
    }

    bloquearSeObjetoPesado(g, `drop_${itemId}`);
    return g;
  }

  criarDrop(itemId: TipoDropCriaturaHex): THREE.Group {
    let tpl = this.cacheGrupos.get(itemId);
    if (!tpl) {
      tpl = this.construirTemplate(itemId);
      this.cacheGrupos.set(itemId, tpl);
    }
    return tpl.clone(true);
  }

  dispose(): void {
    this.cacheGrupos.clear();
    for (const g of this.geometrias) g.dispose();
    this.geometrias.length = 0;
    for (const m of this.materiais.values()) m.dispose();
    this.materiais.clear();
    for (const t of this.texturas) t.dispose();
    this.texturas.length = 0;
  }
}
