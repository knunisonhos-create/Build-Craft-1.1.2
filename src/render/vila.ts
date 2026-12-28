/**
 * Aldeia Nível 1 procedural (5 casas + praça + Loja oca com placa "Loja" e balcão + horta 4×7).
 *
 * Mantém uma única PointLight permanente no grupo para que NUM_POINT_LIGHTS
 * nunca mude em tempo de execução (evita recompilação de shaders no meio do jogo).
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CilindroColisao3D } from './colisaoProps';
import { bloquearSeObjetoPesado } from './guardaPesoObjetos';
import {
  CASAS_VILA_NIVEL_1,
  HORTA_COLUNAS,
  HORTA_LINHAS,
  NIVEL_VILA_INICIAL,
  RAIO_PLANO_VILA,
  TIJOLOS_ALTURA_MURETA_NIVEL_8,
  ehDirecaoPortaoMureta,
  escolherOrientacaoPortaLivre,
  gerarCelulasHorta4x7,
  ANGULO_HORTA_VILA,
  DIST_HORTA_CENTRO_VILA,
  type CelulaHorta,
} from '../jogo/iaVilaLogica';
import type { EstadoPlantacaoVila } from '../jogo/plantacaoVilaLogica';
import {
  construirMalhaCulturaHex,
  descartarGeometriasCultura,
} from './plantacoes3D';
import {
  criarZonaCaixa,
  criarZonaCaixaRotacionada,
  criarZonaCirculo,
  type ZonaExclusaoConstrucao,
} from '../jogo/zonasExclusaoConstrucao';
import {
  obterPaletaVilaBioma,
  preencherPixelsTexturaVila,
  type PadraoParedeVila,
  type PadraoTelhadoVila,
} from './vilaPaletasBioma';

interface InfoHortaVila {
  id: string;
  centroX: number;
  centroZ: number;
  yBase: number;
  celulas: CelulaHorta[];
  grupoCulturas: THREE.Group;
  alvosColheita: THREE.Object3D[];
  celulasRender: Map<number, { modelo: THREE.Group; hit: THREE.Mesh | null }>;
  culturaAtual: string | null;
  estagioAtual: number;
  chaveRender: string;
}

export interface InfoCasaVila {
  indice: number;
  ehLoja: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Ponto livre logo em frente à porta (onde o morador entra/sai). */
  portaX: number;
  portaZ: number;
  /** Ponto interno (onde o vendedor fica atrás do balcão ou onde o morador dorme). */
  interiorX: number;
  interiorZ: number;
}

/** Topo do piso de madeira da Loja (piso.y = 0.06 + altura 0.14 / 2 = 0.13). */
export const ALTURA_TOPO_PISO_LOJA = 0.13;

function criarTexturaCasa(
  corBase: [number, number, number],
  variacao: number,
  padrao: PadraoParedeVila | PadraoTelhadoVila | 'tabua' | 'rocha' = 'tabua',
  seedExtra = 0,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d');
  if (ctx) {
    const im = ctx.createImageData(32, 32);
    preencherPixelsTexturaVila(im.data, 32, corBase, variacao, padrao, seedExtra);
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

function criarTexturaPlacaLoja(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#5c361a';
    ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = '#d4a246';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, 244, 84);
    ctx.fillStyle = '#fff1c1';
    ctx.font = 'bold 54px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Loja', 128, 52);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export class VilaHexagonal {
  readonly grupo = new THREE.Group();
  private readonly grupoConstrucoes = new THREE.Group();
  private readonly grupoMesclado = new THREE.Group();
  private readonly malhasMescladas: THREE.Mesh[] = [];
  private fatorNoiteAtual = 0;
  private texMadeira: THREE.CanvasTexture;
  private texParede: THREE.CanvasTexture;
  private texTelha: THREE.CanvasTexture;
  private texPedra: THREE.CanvasTexture;
  private readonly texTerraArada: THREE.CanvasTexture;
  private readonly texPlacaLoja: THREE.CanvasTexture;
  private readonly matMadeira: THREE.MeshLambertMaterial;
  private readonly matParede: THREE.MeshLambertMaterial;
  private readonly matTelha: THREE.MeshLambertMaterial;
  private readonly matPedra: THREE.MeshLambertMaterial;
  private readonly matTerraArada: THREE.MeshLambertMaterial;
  private readonly matPlacaLoja: THREE.MeshLambertMaterial;
  private readonly matPorta: THREE.MeshLambertMaterial;
  private readonly matJanela: THREE.MeshBasicMaterial;
  private readonly matChama: THREE.MeshBasicMaterial;
  private readonly matAguaPoco: THREE.MeshBasicMaterial;
  private readonly geometrias: THREE.BufferGeometry[] = [];
  private geoParedeCasa: THREE.CylinderGeometry | null = null;
  private geoBaseCasa: THREE.CylinderGeometry | null = null;
  private geoTelhadoCasa: THREE.CylinderGeometry | null = null;
  private geoPortaCasa: THREE.BoxGeometry | null = null;
  private geoJanelaCasa: THREE.BoxGeometry | null = null;
  private geoChamineCasa: THREE.CylinderGeometry | null = null;

  nivel = NIVEL_VILA_INICIAL;
  biomaId = 'planicie';
  centroX = 0;
  centroZ = 0;
  alturaBase = 0;
  raio = 13.5;
  ativa = false;
  casas: InfoCasaVila[] = [];
  celulasHorta: CelulaHorta[] = [];
  hortaCentroX = 0;
  hortaCentroZ = 0;
  hortas: InfoHortaVila[] = [];
  private readonly matHitCultura = new THREE.MeshBasicMaterial({ visible: false });
  private readonly geoHitCultura = new THREE.CylinderGeometry(0.42, 0.42, 0.85, 6);
  posicaoBalcaoLoja: { x: number; y: number; z: number } | null = null;
  alvosInteracaoLoja: THREE.Object3D[] = [];
  pontosPatrulha: Array<{ x: number; z: number }> = [];
  pontosPatrulhaExternos: Array<{ x: number; z: number }> = [];
  fornosVila: Array<{ x: number; y: number; z: number; yaw: number }> = [];
  temMuretaNivel8 = false;
  raioMureta = 0;
  angPortaoMureta = 0;
  private alvosCerca: THREE.Object3D[] = [];
  private cilindrosColisao: CilindroColisao3D[] = [];
  private zonasConstrucao: ZonaExclusaoConstrucao[] = [];

  constructor() {
    this.grupo.add(this.grupoConstrucoes);
    this.grupo.add(this.grupoMesclado);

    this.texMadeira = criarTexturaCasa([138, 96, 62], 12);
    this.texParede = criarTexturaCasa([214, 198, 166], 10);
    this.texTelha = criarTexturaCasa([154, 68, 52], 14);
    this.texPedra = criarTexturaCasa([132, 134, 138], 16);
    this.texTerraArada = criarTexturaCasa([92, 62, 38], 14);
    this.texPlacaLoja = criarTexturaPlacaLoja();

    this.matMadeira = new THREE.MeshLambertMaterial({ map: this.texMadeira, flatShading: true });
    this.matParede = new THREE.MeshLambertMaterial({ map: this.texParede, flatShading: true });
    this.matTelha = new THREE.MeshLambertMaterial({ map: this.texTelha, flatShading: true });
    this.matPedra = new THREE.MeshLambertMaterial({ map: this.texPedra, flatShading: true });
    this.matTerraArada = new THREE.MeshLambertMaterial({ map: this.texTerraArada, flatShading: true });
    this.matPlacaLoja = new THREE.MeshLambertMaterial({ map: this.texPlacaLoja });
    this.matPorta = new THREE.MeshLambertMaterial({ color: 0x5c3820, flatShading: true });
    this.matJanela = new THREE.MeshBasicMaterial({ color: 0xffd27a });
    this.matChama = new THREE.MeshBasicMaterial({ color: 0xffb347 });
    this.matAguaPoco = new THREE.MeshBasicMaterial({ color: 0x3b86b8 });
  }

  limpar(): void {
    for (const h of this.hortas) {
      this.limparGrupoCulturas(h);
    }
    this.hortas = [];
    this.limparMescladas();
    while (this.grupoConstrucoes.children.length > 0) {
      this.grupoConstrucoes.remove(this.grupoConstrucoes.children[0]);
    }
    for (const g of this.geometrias) g.dispose();
    this.geometrias.length = 0;
    this.geoParedeCasa = null;
    this.geoBaseCasa = null;
    this.geoTelhadoCasa = null;
    this.geoPortaCasa = null;
    this.geoJanelaCasa = null;
    this.geoChamineCasa = null;
    this.fatorNoiteAtual = 0;
    this.casas = [];
    this.celulasHorta = [];
    this.posicaoBalcaoLoja = null;
    this.alvosInteracaoLoja = [];
    this.pontosPatrulha = [];
    this.pontosPatrulhaExternos = [];
    this.fornosVila = [];
    this.temMuretaNivel8 = false;
    this.raioMureta = 0;
    this.angPortaoMureta = 0;
    this.alvosCerca = [];
    this.cilindrosColisao = [];
    this.zonasConstrucao = [];
    this.ativa = false;
  }

  private limparGrupoCulturas(h: InfoHortaVila): void {
    while (h.grupoCulturas.children.length > 0) {
      const child = h.grupoCulturas.children[0];
      h.grupoCulturas.remove(child);
      if (child instanceof THREE.Group) {
        descartarGeometriasCultura(child);
      }
    }
    h.alvosColheita.length = 0;
    h.celulasRender.clear();
    h.culturaAtual = null;
    h.estagioAtual = 0;
    h.chaveRender = '';
  }

  obterAlvosCerca(): THREE.Object3D[] {
    return this.alvosCerca;
  }

  obterCilindrosColisao(): CilindroColisao3D[] {
    return this.cilindrosColisao;
  }

  obterZonasConstrucao(): readonly ZonaExclusaoConstrucao[] {
    return this.zonasConstrucao;
  }

  /** Atualiza as texturas de parede, telhado, madeira, pedra e porta conforme o bioma da vila. */
  aplicarPaletaBioma(biomaId?: string): void {
    const paleta = obterPaletaVilaBioma(biomaId);
    this.biomaId = paleta.biomaId;

    const novaMadeira = criarTexturaCasa(paleta.madeira, paleta.madeiraVar, 'tabua', 1);
    const novaParede = criarTexturaCasa(paleta.parede, paleta.paredeVar, paleta.paredePadrao, 2);
    const novaTelha = criarTexturaCasa(paleta.telhado, paleta.telhadoVar, paleta.telhadoPadrao, 3);
    const novaPedra = criarTexturaCasa(paleta.pedra, paleta.pedraVar, 'rocha', 4);

    this.texMadeira.dispose();
    this.texParede.dispose();
    this.texTelha.dispose();
    this.texPedra.dispose();

    this.texMadeira = novaMadeira;
    this.texParede = novaParede;
    this.texTelha = novaTelha;
    this.texPedra = novaPedra;

    this.matMadeira.map = novaMadeira;
    this.matParede.map = novaParede;
    this.matTelha.map = novaTelha;
    this.matPedra.map = novaPedra;
    this.matMadeira.needsUpdate = true;
    this.matParede.needsUpdate = true;
    this.matTelha.needsUpdate = true;
    this.matPedra.needsUpdate = true;
    this.matPorta.color.setHex(paleta.portaHex);
  }

  construir(
    centroX: number,
    centroZ: number,
    avaliarAltura: (sx: number, sz: number) => number,
    usarSombras: boolean,
    avaliarBloqueio?: (sx: number, sz: number) => boolean,
    alturaBaseFixa?: number,
    biomaId?: string,
  ): void {
    this.limpar();
    this.aplicarPaletaBioma(biomaId);
    this.nivel = NIVEL_VILA_INICIAL;
    this.centroX = centroX;
    this.centroZ = centroZ;
    this.ativa = true;

    const amostrarPorta = (x: number, z: number) => ({
      altura: avaliarAltura(x, z),
      bloqueado: avaliarBloqueio ? avaliarBloqueio(x, z) : false,
    });

    // 1. Poço / praça hexagonal central — TODAS as casas, Loja, poço e horta usam exatamente esta alturaBase
    const yCentro = alturaBaseFixa !== undefined ? alturaBaseFixa : avaliarAltura(centroX, centroZ);
    this.alturaBase = yCentro;

    const poco = new THREE.Group();
    poco.position.set(centroX, yCentro, centroZ);

    const geoPiso = new THREE.CylinderGeometry(3.2, 3.4, 0.25, 6);
    const meshPiso = new THREE.Mesh(geoPiso, this.matPedra);
    meshPiso.position.y = -0.02;
    meshPiso.receiveShadow = true;
    poco.add(meshPiso);

    const geoBasePoco = new THREE.CylinderGeometry(0.95, 1.05, 0.85, 6);
    const basePoco = new THREE.Mesh(geoBasePoco, this.matPedra);
    basePoco.position.y = 0.42;
    basePoco.castShadow = usarSombras;
    basePoco.receiveShadow = true;
    poco.add(basePoco);

    const geoAguaPoco = new THREE.CylinderGeometry(0.75, 0.75, 0.08, 6);
    const aguaPoco = new THREE.Mesh(geoAguaPoco, this.matAguaPoco);
    aguaPoco.position.y = 0.78;
    poco.add(aguaPoco);

    const geoPoste = new THREE.CylinderGeometry(0.08, 0.09, 2.2, 6);
    for (const s of [-1, 1]) {
      const poste = new THREE.Mesh(geoPoste, this.matMadeira);
      poste.position.set(s * 0.82, 1.1, 0);
      poste.castShadow = usarSombras;
      poco.add(poste);
    }

    const geoTelhPoco = new THREE.CylinderGeometry(0.25, 1.35, 0.8, 6);
    const telhPoco = new THREE.Mesh(geoTelhPoco, this.matTelha);
    telhPoco.position.y = 2.45;
    telhPoco.castShadow = usarSombras;
    poco.add(telhPoco);

    this.geometrias.push(geoPiso, geoBasePoco, geoAguaPoco, geoPoste, geoTelhPoco);
    this.grupoConstrucoes.add(poco);
    this.cilindrosColisao.push({
      x: centroX,
      z: centroZ,
      yBase: yCentro - 0.5,
      raio: 1.15,
      altura: 3.1,
    });
    this.zonasConstrucao.push(criarZonaCirculo(centroX, centroZ, 3.55));

    this.garantirGeometriasCasa();

    const numCasas = CASAS_VILA_NIVEL_1;
    const raioAnel = 8.4;
    for (let i = 0; i < numCasas; i++) {
      const ang = (i / numCasas) * Math.PI * 2 + 0.35;
      const cx = centroX + Math.cos(ang) * raioAnel;
      const cz = centroZ + Math.sin(ang) * raioAnel;
      const cy = yCentro;
      const angPraca = Math.atan2(centroX - cx, centroZ - cz);
      // Garante que a porta da casa (e a frente da Loja) sempre fiquem voltadas para área livre
      const yawCasa = escolherOrientacaoPortaLivre(cx, cz, cy, angPraca, amostrarPorta, 2.6);
      const fx = Math.sin(yawCasa);
      const fz = Math.cos(yawCasa);
      const ehLoja = i === 0;

      if (ehLoja) {
        this.construirLoja(cx, cy, cz, yawCasa, usarSombras);
        this.zonasConstrucao.push(criarZonaCaixaRotacionada(cx, cz, 2.25, 2.05, yawCasa));
      } else {
        this.adicionarMeshCasaMoradia(cx, cy, cz, yawCasa, usarSombras);
        this.zonasConstrucao.push(criarZonaCirculo(cx, cz, 2.75));
      }

      this.casas.push({
        indice: i,
        ehLoja,
        x: cx,
        y: cy,
        z: cz,
        yaw: yawCasa,
        portaX: cx + fx * 2.55,
        portaZ: cz + fz * 2.55,
        interiorX: ehLoja ? cx + fx * 0.15 : cx,
        interiorZ: ehLoja ? cz + fz * 0.15 : cz,
      });

      this.pontosPatrulha.push({
        x: centroX + Math.cos(ang) * 4.6,
        z: centroZ + Math.sin(ang) * 4.6,
      });
    }

    // 3. Horta retangular 4×7 em terra arada ao lado da vila (para os 2 agricultores)
    const angHorta = ANGULO_HORTA_VILA; // entre a casa 0 (Loja) e a casa 1
    this.hortaCentroX = centroX + Math.cos(angHorta) * DIST_HORTA_CENTRO_VILA;
    this.hortaCentroZ = centroZ + Math.sin(angHorta) * DIST_HORTA_CENTRO_VILA;
    this.construirHorta4x7('horta_0', this.hortaCentroX, this.hortaCentroZ, yCentro, usarSombras);

    // 4. 4 lampiões / tochas ao redor da praça
    const geoHaste = new THREE.CylinderGeometry(0.08, 0.12, 2.7, 6);
    const geoLanterna = new THREE.CylinderGeometry(0.18, 0.16, 0.34, 6);
    const geoTampa = new THREE.CylinderGeometry(0.05, 0.28, 0.22, 6);
    this.geometrias.push(geoHaste, geoLanterna, geoTampa);

    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.78;
      const lx = centroX + Math.cos(ang) * 4.8;
      const lz = centroZ + Math.sin(ang) * 4.8;
      const ly = yCentro;

      const poste = new THREE.Group();
      poste.position.set(lx, ly, lz);

      const haste = new THREE.Mesh(geoHaste, this.matMadeira);
      haste.position.y = 1.2;
      haste.castShadow = usarSombras;
      poste.add(haste);

      const chama = new THREE.Mesh(geoLanterna, this.matChama);
      chama.position.y = 2.62;
      poste.add(chama);

      const tampa = new THREE.Mesh(geoTampa, this.matPedra);
      tampa.position.y = 2.9;
      poste.add(tampa);

      this.grupoConstrucoes.add(poste);
      this.cilindrosColisao.push({
        x: lx,
        z: lz,
        yBase: ly - 0.4,
        raio: 0.24,
        altura: 3.4,
      });
      this.zonasConstrucao.push(criarZonaCirculo(lx, lz, 0.42));
    }

    // 4b. Postos externos de vigia do guarda noturno
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      this.pontosPatrulhaExternos.push({
        x: centroX + Math.cos(ang) * 14.4,
        z: centroZ + Math.sin(ang) * 14.4,
      });
    }

    // 5. Pequenas estacas de cerca nos acessos da vila (deixando a área da horta aberta)
    const geoEstaca = new THREE.CylinderGeometry(0.09, 0.11, 1.15, 6);
    this.geometrias.push(geoEstaca);
    for (let i = 0; i < 16; i++) {
      if (i % 4 === 0) continue;
      const ang = (i / 16) * Math.PI * 2;
      const fx = centroX + Math.cos(ang) * 12.2;
      const fz = centroZ + Math.sin(ang) * 12.2;
      if (Math.hypot(fx - this.hortaCentroX, fz - this.hortaCentroZ) < 4.8) continue;
      const fy = yCentro;
      const estaca = new THREE.Mesh(geoEstaca, this.matMadeira);
      estaca.position.set(fx, fy + 0.42, fz);
      estaca.castShadow = usarSombras;
      estaca.userData.interacao = 'cerca_vila';
      estaca.userData.cercaPos = { x: fx, y: fy + 0.72, z: fz };
      this.grupoConstrucoes.add(estaca);
      this.alvosCerca.push(estaca);
      this.cilindrosColisao.push({
        x: fx,
        z: fz,
        yBase: fy - 0.3,
        raio: 0.18,
        altura: 1.5,
      });
      this.zonasConstrucao.push(criarZonaCirculo(fx, fz, 0.35));
    }
    this.mesclarMalhasEstaticas(usarSombras);
  }

  private limparMescladas(): void {
    for (const m of this.malhasMescladas) {
      this.grupoMesclado.remove(m);
      m.geometry.dispose();
    }
    this.malhasMescladas.length = 0;
  }

  /**
   * Agrupa/mescla por material todas as malhas estáticas das construções da vila
   * (casas, praça, poço, postes, sulcos da horta) e congela suas matrizes para reduzir draw calls.
   */
  private mesclarMalhasEstaticas(usarSombras: boolean): void {
    this.grupoConstrucoes.updateMatrixWorld(true);
    const invBase = this.grupoMesclado.matrixWorld.clone().invert();
    const interativos = new Set<THREE.Object3D>([
      ...this.alvosInteracaoLoja,
      ...this.alvosCerca,
    ]);
    const gruposCulturas = new Set<THREE.Object3D>(this.hortas.map((h) => h.grupoCulturas));

    const ehProtegido = (obj: THREE.Object3D): boolean => {
      let cur: THREE.Object3D | null = obj;
      while (cur && cur !== this.grupoConstrucoes) {
        if (gruposCulturas.has(cur) || interativos.has(cur)) return true;
        cur = cur.parent;
      }
      return false;
    };

    const porMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const sombreadoPorMat = new Map<THREE.Material, boolean>();
    const aOcultar: THREE.Mesh[] = [];

    this.grupoConstrucoes.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (Array.isArray(obj.material)) return;
      if (!obj.geometry || (!obj.visible && !obj.userData.mescladoVila)) return;
      if (ehProtegido(obj)) {
        obj.matrixAutoUpdate = false;
        obj.updateMatrix();
        return;
      }
      const mat = obj.material;
      if (!mat.visible || (mat instanceof THREE.MeshBasicMaterial && mat.colorWrite === false)) return;

      const geoSrc = obj.geometry;
      let g = geoSrc.index ? geoSrc.toNonIndexed() : geoSrc.clone();
      // Remove atributos extras incompatíveis com mergeGeometries
      for (const attr of Object.keys(g.attributes)) {
        if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
          g.deleteAttribute(attr);
        }
      }
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      if (!g.getAttribute('uv')) {
        const count = g.getAttribute('position').count;
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
      }
      const rel = invBase.clone().multiply(obj.matrixWorld);
      g.applyMatrix4(rel);

      let lista = porMaterial.get(mat);
      if (!lista) {
        lista = [];
        porMaterial.set(mat, lista);
      }
      lista.push(g);
      if (obj.castShadow) sombreadoPorMat.set(mat, true);
      aOcultar.push(obj);
    });

    if (aOcultar.length === 0) return;
    this.limparMescladas();

    for (const [mat, lista] of porMaterial.entries()) {
      const merged = mergeGeometries(lista, false);
      for (const g of lista) g.dispose();
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mat);
      const ehBasico = mat instanceof THREE.MeshBasicMaterial;
      mesh.castShadow = !ehBasico && usarSombras && Boolean(sombreadoPorMat.get(mat));
      mesh.receiveShadow = !ehBasico;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.grupoMesclado.add(mesh);
      this.malhasMescladas.push(mesh);
    }

    // Oculta as peças já mescladas (sem descartar as geometrias compartilhadas)
    for (const m of aOcultar) {
      m.visible = false;
      m.userData.mescladoVila = true;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
    }
  }

  /** Retorna a posição e intensidade da fonte de luz noturna da vila para o pool global de PointLights. */
  obterFonteLuzNoite(t: number): { x: number; y: number; z: number; cor: number; intensidade: number; distancia: number } | null {
    if (!this.ativa || this.fatorNoiteAtual <= 0.01) return null;
    const flicker = 0.92 + Math.sin(t * 7.3) * 0.05 + Math.sin(t * 13.1) * 0.03;
    return {
      x: this.centroX + this.grupo.position.x,
      y: this.alturaBase + 3.2,
      z: this.centroZ + this.grupo.position.z,
      cor: 0xffb55a,
      intensidade: this.fatorNoiteAtual * 12 * flicker,
      distancia: 28,
    };
  }

  private garantirGeometriasCasa(): void {
    if (this.geoParedeCasa) return;
    this.geoParedeCasa = new THREE.CylinderGeometry(2.15, 2.25, 2.6, 6);
    this.geoBaseCasa = new THREE.CylinderGeometry(2.35, 2.55, 2.4, 6);
    this.geoTelhadoCasa = new THREE.CylinderGeometry(0.18, 2.85, 1.9, 6);
    this.geoPortaCasa = new THREE.BoxGeometry(0.85, 1.45, 0.16);
    this.geoJanelaCasa = new THREE.BoxGeometry(0.52, 0.52, 0.12);
    this.geoChamineCasa = new THREE.CylinderGeometry(0.26, 0.3, 1.25, 6);
    this.geometrias.push(
      this.geoParedeCasa,
      this.geoBaseCasa,
      this.geoTelhadoCasa,
      this.geoPortaCasa,
      this.geoJanelaCasa,
      this.geoChamineCasa,
    );
  }

  private adicionarMeshCasaMoradia(
    cx: number,
    cy: number,
    cz: number,
    yawCasa: number,
    usarSombras: boolean,
  ): void {
    this.garantirGeometriasCasa();
    const casa = new THREE.Group();
    casa.position.set(cx, cy, cz);
    casa.rotation.y = yawCasa;

    const rotFacePlana = Math.PI / 6;

    const base = new THREE.Mesh(this.geoBaseCasa!, this.matPedra);
    base.position.y = -1.15;
    base.rotation.y = rotFacePlana;
    base.receiveShadow = true;
    casa.add(base);

    const parede = new THREE.Mesh(this.geoParedeCasa!, this.matParede);
    parede.position.y = 1.3;
    parede.rotation.y = rotFacePlana;
    parede.castShadow = usarSombras;
    parede.receiveShadow = true;
    casa.add(parede);

    const telhado = new THREE.Mesh(this.geoTelhadoCasa!, this.matTelha);
    telhado.position.y = 3.45;
    telhado.rotation.y = rotFacePlana;
    telhado.castShadow = usarSombras;
    casa.add(telhado);

    const chamine = new THREE.Mesh(this.geoChamineCasa!, this.matPedra);
    chamine.position.set(0.95, 3.6, -0.5);
    chamine.castShadow = usarSombras;
    casa.add(chamine);

    const porta = new THREE.Mesh(this.geoPortaCasa!, this.matPorta);
    porta.position.set(0, 0.72, 1.92);
    casa.add(porta);

    for (const side of [-1, 1]) {
      const angJan = side * (Math.PI / 3);
      const jan = new THREE.Mesh(this.geoJanelaCasa!, this.matJanela);
      jan.position.set(Math.sin(angJan) * 1.92, 1.55, Math.cos(angJan) * 1.92);
      jan.rotation.y = angJan;
      casa.add(jan);
    }

    this.grupoConstrucoes.add(casa);
    this.cilindrosColisao.push({
      x: cx,
      z: cz,
      yBase: cy - 1.2,
      raio: 2.38,
      altura: 5.5,
    });
  }

  /**
   * Constrói uma nova casinha nas redondezas da vila ao subir de nível,
   * evitando sobrepor casas existentes, a praça do poço, a horta ou a água.
   */
  adicionarCasaExtra(
    avaliarAltura: (sx: number, sz: number) => number,
    usarSombras: boolean,
    avaliarBloqueio?: (sx: number, sz: number) => boolean,
  ): InfoCasaVila | null {
    if (!this.ativa) return null;
    const amostrarPorta = (x: number, z: number) => ({
      altura: avaliarAltura(x, z),
      bloqueado: avaliarBloqueio ? avaliarBloqueio(x, z) : false,
    });

    const aneis = [15.5, 19.5, 23.5, 27.5, 32.0];
    const seedAng = this.casas.length * 1.37;
    for (const raioAnel of aneis) {
      for (let k = 0; k < 16; k++) {
        const ang = seedAng + (k / 16) * Math.PI * 2;
        const cx = this.centroX + Math.cos(ang) * raioAnel;
        const cz = this.centroZ + Math.sin(ang) * raioAnel;
        if (avaliarBloqueio && avaliarBloqueio(cx, cz)) continue;
        if (this.hortas.some((h) => Math.hypot(cx - h.centroX, cz - h.centroZ) < 6.8)) continue;
        if (Math.hypot(cx - this.hortaCentroX, cz - this.hortaCentroZ) < 6.8) continue;
        let colide = false;
        for (const c of this.casas) {
          if (Math.hypot(cx - c.x, cz - c.z) < 6.0) {
            colide = true;
            break;
          }
        }
        if (colide) continue;
        const cy = avaliarAltura(cx, cz);
        const angPraca = Math.atan2(this.centroX - cx, this.centroZ - cz);
        const yawCasa = escolherOrientacaoPortaLivre(cx, cz, cy, angPraca, amostrarPorta, 2.6);
        const fx = Math.sin(yawCasa);
        const fz = Math.cos(yawCasa);
        this.adicionarMeshCasaMoradia(cx, cy, cz, yawCasa, usarSombras);
        const novaCasa: InfoCasaVila = {
          indice: this.casas.length,
          ehLoja: false,
          x: cx,
          y: cy,
          z: cz,
          yaw: yawCasa,
          portaX: cx + fx * 2.55,
          portaZ: cz + fz * 2.55,
          interiorX: cx,
          interiorZ: cz,
        };
        this.casas.push(novaCasa);
        this.zonasConstrucao.push(criarZonaCirculo(cx, cz, 2.75));
        this.raio = Math.max(this.raio, raioAnel + 2.5);
        this.mesclarMalhasEstaticas(usarSombras);
        return novaCasa;
      }
    }
    return null;
  }

  /**
   * Constrói a Loja da vila: casinha OCA por dentro com grande janela aberta na frente,
   * balcão de madeira para atendimento e placa "Loja" acima da janela.
   */
  private construirLoja(
    cx: number,
    cy: number,
    cz: number,
    yaw: number,
    usarSombras: boolean,
  ): void {
    const loja = new THREE.Group();
    loja.position.set(cx, cy, cz);
    loja.rotation.y = yaw;

    // Piso e fundação
    const geoFundacao = new THREE.BoxGeometry(4.2, 2.2, 3.8);
    const fundacao = new THREE.Mesh(geoFundacao, this.matPedra);
    fundacao.position.y = -1.05;
    fundacao.receiveShadow = true;
    loja.add(fundacao);

    const geoPiso = new THREE.BoxGeometry(3.8, 0.14, 3.4);
    const piso = new THREE.Mesh(geoPiso, this.matMadeira);
    piso.position.y = 0.06;
    piso.receiveShadow = true;
    loja.add(piso);

    // Paredes laterais e fundo (interior totalmente oco e visível de fora!)
    const geoParedeFundo = new THREE.BoxGeometry(3.9, 2.65, 0.24);
    const paredeFundo = new THREE.Mesh(geoParedeFundo, this.matParede);
    paredeFundo.position.set(0, 1.35, -1.68);
    paredeFundo.castShadow = usarSombras;
    paredeFundo.receiveShadow = true;
    loja.add(paredeFundo);

    const geoParedeLat = new THREE.BoxGeometry(0.24, 2.65, 3.5);
    for (const s of [-1, 1]) {
      const pLat = new THREE.Mesh(geoParedeLat, this.matParede);
      pLat.position.set(s * 1.84, 1.35, 0);
      pLat.castShadow = usarSombras;
      pLat.receiveShadow = true;
      loja.add(pLat);
    }

    // Frente da Loja com GRANDE JANELA ABERTA + pilastras laterais + viga superior
    const geoPilastra = new THREE.BoxGeometry(0.45, 2.65, 0.28);
    for (const s of [-1, 1]) {
      const pil = new THREE.Mesh(geoPilastra, this.matParede);
      pil.position.set(s * 1.62, 1.35, 1.66);
      pil.castShadow = usarSombras;
      loja.add(pil);
    }
    const geoVigaFrente = new THREE.BoxGeometry(3.7, 0.45, 0.30);
    const vigaFrente = new THREE.Mesh(geoVigaFrente, this.matMadeira);
    vigaFrente.position.set(0, 2.48, 1.66);
    vigaFrente.castShadow = usarSombras;
    loja.add(vigaFrente);

    // Parede baixa sob o balcão + tampo do balcão de madeira
    const geoMureta = new THREE.BoxGeometry(2.85, 0.96, 0.30);
    const mureta = new THREE.Mesh(geoMureta, this.matParede);
    mureta.position.set(0, 0.50, 1.66);
    mureta.castShadow = usarSombras;
    mureta.receiveShadow = true;
    mureta.userData.interacao = 'loja_vila';
    loja.add(mureta);

    const geoBalcao = new THREE.BoxGeometry(3.1, 0.16, 0.72);
    const balcao = new THREE.Mesh(geoBalcao, this.matMadeira);
    balcao.position.set(0, 1.02, 1.68);
    balcao.castShadow = usarSombras;
    balcao.receiveShadow = true;
    balcao.userData.interacao = 'loja_vila';
    loja.add(balcao);

    // Hitbox invisível ampla na abertura da janela para facilitar clicar/apertar E na Loja
    const geoHitLoja = new THREE.BoxGeometry(3.1, 2.2, 1.2);
    const matHit = new THREE.MeshBasicMaterial({ visible: false });
    const hitLoja = new THREE.Mesh(geoHitLoja, matHit);
    hitLoja.position.set(0, 1.25, 1.75);
    hitLoja.userData.interacao = 'loja_vila';
    loja.add(hitLoja);
    this.alvosInteracaoLoja.push(balcao, mureta, hitLoja);

    // Placa acima da janela escrito "Loja"
    const geoPlaca = new THREE.BoxGeometry(1.9, 0.68, 0.12);
    const placa = new THREE.Mesh(geoPlaca, [
      this.matMadeira,
      this.matMadeira,
      this.matMadeira,
      this.matMadeira,
      this.matPlacaLoja,
      this.matMadeira,
    ]);
    placa.position.set(0, 2.98, 1.82);
    placa.castShadow = usarSombras;
    placa.userData.interacao = 'loja_vila';
    loja.add(placa);
    this.alvosInteracaoLoja.push(placa);

    // Prateleira interna ao fundo com caixas decorativas
    const geoPrat = new THREE.BoxGeometry(2.8, 0.1, 0.42);
    const prat = new THREE.Mesh(geoPrat, this.matMadeira);
    prat.position.set(0, 1.35, -1.35);
    loja.add(prat);

    // Telhado inclinado da Loja
    const geoTelhadoLoja = new THREE.ConeGeometry(3.15, 1.85, 4);
    const telhadoLoja = new THREE.Mesh(geoTelhadoLoja, this.matTelha);
    telhadoLoja.position.set(0, 3.6, 0);
    telhadoLoja.rotation.y = Math.PI / 4;
    telhadoLoja.castShadow = usarSombras;
    loja.add(telhadoLoja);

    this.geometrias.push(
      geoFundacao,
      geoPiso,
      geoParedeFundo,
      geoParedeLat,
      geoPilastra,
      geoVigaFrente,
      geoMureta,
      geoBalcao,
      geoHitLoja,
      geoPlaca,
      geoPrat,
      geoTelhadoLoja,
    );
    this.grupoConstrucoes.add(loja);

    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    this.posicaoBalcaoLoja = {
      x: cx + fx * 1.95,
      y: cy + 1.1,
      z: cz + fz * 1.95,
    };

    this.cilindrosColisao.push({
      x: cx,
      z: cz,
      yBase: cy - 1.2,
      raio: 2.2,
      altura: 5.2,
    });
  }

  /** Constrói uma horta retangular 4×7 em terra arada e registra para renderização das culturas 3D. */
  private construirHorta4x7(
    id: string,
    hx: number,
    hz: number,
    yBase: number,
    usarSombras: boolean,
  ): InfoHortaVila {
    const celulas = gerarCelulasHorta4x7(hx, hz, 1.0);
    if (id === 'horta_0') {
      this.celulasHorta = celulas;
    }

    const geoBaseHorta = new THREE.BoxGeometry(HORTA_COLUNAS + 0.35, 0.12, HORTA_LINHAS + 0.35);
    const baseHorta = new THREE.Mesh(geoBaseHorta, this.matTerraArada);
    baseHorta.position.set(hx, yBase + 0.04, hz);
    baseHorta.receiveShadow = true;
    this.grupoConstrucoes.add(baseHorta);

    // Sulcos arados ao longo das 4 colunas
    const geoSulco = new THREE.BoxGeometry(0.62, 0.08, HORTA_LINHAS - 0.15);
    const offX = (HORTA_COLUNAS - 1) * 0.5;
    for (let col = 0; col < HORTA_COLUNAS; col++) {
      const sulco = new THREE.Mesh(geoSulco, this.matTerraArada);
      sulco.position.set(hx + col - offX, yBase + 0.11, hz);
      sulco.receiveShadow = true;
      this.grupoConstrucoes.add(sulco);
    }

    // 4 estacas baixas nos cantos da horta
    const geoCanto = new THREE.CylinderGeometry(0.06, 0.07, 0.72, 6);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cx = hx + sx * (HORTA_COLUNAS * 0.5 + 0.25);
        const cz = hz + sz * (HORTA_LINHAS * 0.5 + 0.25);
        const est = new THREE.Mesh(geoCanto, this.matMadeira);
        est.position.set(cx, yBase + 0.36, cz);
        est.castShadow = usarSombras;
        est.userData.interacao = 'cerca_vila';
        est.userData.cercaPos = { x: cx, y: yBase + 0.58, z: cz };
        this.grupoConstrucoes.add(est);
        this.alvosCerca.push(est);
      }
    }

    const grupoCulturas = new THREE.Group();
    this.grupoConstrucoes.add(grupoCulturas);
    this.geometrias.push(geoBaseHorta, geoSulco, geoCanto);

    const info: InfoHortaVila = {
      id,
      centroX: hx,
      centroZ: hz,
      yBase,
      celulas,
      grupoCulturas,
      alvosColheita: [],
      celulasRender: new Map(),
      culturaAtual: null,
      estagioAtual: 0,
      chaveRender: '',
    };
    this.hortas.push(info);
    this.zonasConstrucao.push(
      criarZonaCaixa(
        hx - (HORTA_COLUNAS * 0.5 + 0.45),
        hx + (HORTA_COLUNAS * 0.5 + 0.45),
        hz - (HORTA_LINHAS * 0.5 + 0.45),
        hz + (HORTA_LINHAS * 0.5 + 0.45),
        `vila_${id}`,
      ),
    );
    return info;
  }

  /** Verifica se a vila já tem a 2ª plantação (`horta_1`). */
  temSegundaHorta(): boolean {
    return this.hortas.some((h) => h.id === 'horta_1');
  }

  /** Escolhe um local livre ao redor da vila para a 2ª plantação (Nível 2+). */
  planejarSegundaHorta(
    avaliarBloqueio?: (sx: number, sz: number) => boolean,
  ): { x: number; z: number } | null {
    if (!this.ativa || this.temSegundaHorta()) return null;
    const raios = [14.5, 17.5, 21.0, 24.5];
    const baseAng = ANGULO_HORTA_VILA + Math.PI * 0.85;
    for (const r of raios) {
      for (let k = 0; k < 16; k++) {
        const ang = baseAng + (k / 16) * Math.PI * 2;
        const hx = this.centroX + Math.cos(ang) * r;
        const hz = this.centroZ + Math.sin(ang) * r;
        if (avaliarBloqueio && avaliarBloqueio(hx, hz)) continue;
        if (avaliarBloqueio && (avaliarBloqueio(hx + 2.2, hz + 3.2) || avaliarBloqueio(hx - 2.2, hz - 3.2))) {
          continue;
        }
        if (this.hortas.some((h) => Math.hypot(hx - h.centroX, hz - h.centroZ) < 9.5)) continue;
        let colide = false;
        for (const c of this.casas) {
          if (Math.hypot(hx - c.x, hz - c.z) < 6.8) {
            colide = true;
            break;
          }
        }
        if (!colide) return { x: hx, z: hz };
      }
    }
    return {
      x: this.centroX + Math.cos(baseAng) * 16.5,
      z: this.centroZ + Math.sin(baseAng) * 16.5,
    };
  }

  /** Constrói fisicamente a 2ª horta (`horta_1`) após o terreno ser aplanado. */
  construirSegundaHorta(hx: number, hz: number, yBase: number, usarSombras: boolean): void {
    if (!this.ativa || this.temSegundaHorta()) return;
    this.construirHorta4x7('horta_1', hx, hz, yBase, usarSombras);
    this.raio = Math.max(this.raio, Math.hypot(hx - this.centroX, hz - this.centroZ) + 5.5);
  }

  /**
   * Atualiza a lista de fornos construídos pelo jogador dentro do perímetro da vila
   * para o Construtor de Tijolos (Nível 7) saber onde trabalhar pela manhã.
   */
  atualizarFornosJogadorNaVila(
    fornosCena: ReadonlyArray<{ x: number; y: number; z: number; yaw: number }>,
  ): void {
    if (!this.ativa) {
      this.fornosVila = [];
      return;
    }
    const raioAceito = Math.max(RAIO_PLANO_VILA + 6, this.raio + 2, this.raioMureta);
    const raioAceitoSq = raioAceito * raioAceito;
    const dentro: Array<{ x: number; y: number; z: number; yaw: number }> = [];
    for (let i = 0; i < fornosCena.length; i++) {
      const f = fornosCena[i];
      const dx = f.x - this.centroX;
      const dz = f.z - this.centroZ;
      if (dx * dx + dz * dz <= raioAceitoSq) {
        dentro.push({ x: f.x, y: f.y, z: f.z, yaw: f.yaw });
      }
    }
    this.fornosVila = dentro;
  }

  /**
   * Garante estruturas especiais desbloqueadas em níveis altos da vila (Nível 8:
   * muralha de pedra simples de 4 tijolos de altura ao redor de toda a vila com portão).
   * Retorna true se novas estruturas foram construídas.
   */
  garantirEstruturasNivel(
    nivel: number,
    avaliarAltura: (sx: number, sz: number) => number,
    usarSombras: boolean,
    avaliarBloqueio?: (sx: number, sz: number) => boolean,
  ): boolean {
    if (!this.ativa) return false;
    this.nivel = Math.max(this.nivel, Math.floor(nivel));
    if (nivel < 8) return false;

    if (!this.temMuretaNivel8) {
      return this.construirMuretaPedraNivel8(avaliarAltura, usarSombras, avaliarBloqueio);
    }
    return false;
  }

  private construirMuretaPedraNivel8(
    avaliarAltura: (sx: number, sz: number) => number,
    usarSombras: boolean,
    avaliarBloqueio?: (sx: number, sz: number) => boolean,
  ): boolean {
    let raio = 21.5;
    for (const c of this.casas) {
      raio = Math.max(raio, Math.hypot(c.x - this.centroX, c.z - this.centroZ) + 4.4);
    }
    for (const h of this.hortas) {
      raio = Math.max(raio, Math.hypot(h.centroX - this.centroX, h.centroZ - this.centroZ) + 5.4);
    }
    for (const f of this.fornosVila) {
      raio = Math.max(raio, Math.hypot(f.x - this.centroX, f.z - this.centroZ) + 2.5);
    }
    raio = Math.min(39.0, Math.ceil(raio * 2) / 2);

    // Escolhe o ângulo do portão no lado mais livre (preferindo frente/sul sem bloqueio)
    let melhorAngPortao = Math.PI * 0.5;
    let melhorScorePortao = Infinity;
    for (let k = 0; k < 16; k++) {
      const ang = (k / 16) * Math.PI * 2;
      const px = this.centroX + Math.cos(ang) * (raio + 1.5);
      const pz = this.centroZ + Math.sin(ang) * (raio + 1.5);
      const bloq = avaliarBloqueio && avaliarBloqueio(px, pz) ? 100 : 0;
      const desnivel = Math.abs(avaliarAltura(px, pz) - this.alturaBase);
      const pertoHorta = this.hortas.some((h) => Math.hypot(px - h.centroX, pz - h.centroZ) < 6.0) ? 25 : 0;
      const score = bloq + desnivel * 12 + pertoHorta + k * 0.05;
      if (score < melhorScorePortao) {
        melhorScorePortao = score;
        melhorAngPortao = ang;
      }
    }

    const totalSegmentos = 48;
    const meioAngPortao = Math.max(0.14, 2.05 / raio);
    const passoAng = (Math.PI * 2) / totalSegmentos;
    const segLen = 2 * raio * Math.sin(passoAng * 0.5) + 0.14;
    const altTijolo = 0.42;

    const geosPedra: THREE.BufferGeometry[] = [];
    const geosPortaoMadeira: THREE.BufferGeometry[] = [];
    const novosCilindros: CilindroColisao3D[] = [];

    for (let i = 0; i < totalSegmentos; i++) {
      const ang = i * passoAng;
      const nx = Math.cos(ang);
      const nz = Math.sin(ang);
      if (ehDirecaoPortaoMureta(nx, nz, melhorAngPortao, meioAngPortao)) {
        continue;
      }
      const sx = this.centroX + nx * raio;
      const sz = this.centroZ + nz * raio;
      const sy = avaliarAltura(sx, sz);
      const yawSeg = Math.atan2(nx, nz);

      // Base enterrada para não flutuar em aclives
      const fundacao = new THREE.BoxGeometry(segLen, 0.9, 0.62);
      fundacao.rotateY(yawSeg);
      fundacao.translate(sx, sy - 0.45, sz);
      geosPedra.push(fundacao);

      // Exatamente 4 tijolos de pedra empilhados na altura
      for (let t = 0; t < TIJOLOS_ALTURA_MURETA_NIVEL_8; t++) {
        const espessura = t % 2 === 0 ? 0.56 : 0.50;
        const bloco = new THREE.BoxGeometry(segLen * (t % 2 === 0 ? 1.0 : 0.98), altTijolo - 0.03, espessura);
        bloco.rotateY(yawSeg);
        bloco.translate(sx, sy + altTijolo * (t + 0.5), sz);
        geosPedra.push(bloco);
      }

      novosCilindros.push({
        x: sx,
        z: sz,
        yBase: sy - 0.5,
        raio: Math.max(0.7, segLen * 0.46),
        altura: TIJOLOS_ALTURA_MURETA_NIVEL_8 * altTijolo + 0.9,
      });
    }

    // Pilares de pedra ladeando o portão + viga superior
    const altMuretaTotal = TIJOLOS_ALTURA_MURETA_NIVEL_8 * altTijolo;
    const pilarOff = meioAngPortao + 0.035;
    for (const lado of [-1, 1]) {
      const angP = melhorAngPortao + lado * pilarOff;
      const px = this.centroX + Math.cos(angP) * raio;
      const pz = this.centroZ + Math.sin(angP) * raio;
      const py = avaliarAltura(px, pz);
      const yawP = Math.atan2(Math.cos(angP), Math.sin(angP));

      const pilar = new THREE.BoxGeometry(0.95, altMuretaTotal + 1.15, 0.95);
      pilar.rotateY(yawP);
      pilar.translate(px, py + (altMuretaTotal + 1.15) * 0.5 - 0.35, pz);
      geosPedra.push(pilar);

      const cap = new THREE.BoxGeometry(1.12, 0.22, 1.12);
      cap.rotateY(yawP);
      cap.translate(px, py + altMuretaTotal + 0.9, pz);
      geosPedra.push(cap);

      // Folha de madeira do portão aberta para dentro da vila (passagem livre para jogador/aldeões)
      const inX = -Math.cos(melhorAngPortao);
      const inZ = -Math.sin(melhorAngPortao);
      const folha = new THREE.BoxGeometry(0.14, altMuretaTotal * 0.92, 1.35);
      const yawFolha = Math.atan2(inX, inZ) + lado * 0.12;
      folha.rotateY(yawFolha);
      folha.translate(px + inX * 0.88, py + altMuretaTotal * 0.46, pz + inZ * 0.88);
      geosPortaoMadeira.push(folha);

      novosCilindros.push({
        x: px,
        z: pz,
        yBase: py - 0.4,
        raio: 0.65,
        altura: altMuretaTotal + 1.1,
      });
    }

    // Verga de pedra no topo do portão
    const gx = this.centroX + Math.cos(melhorAngPortao) * raio;
    const gz = this.centroZ + Math.sin(melhorAngPortao) * raio;
    const gy = avaliarAltura(gx, gz);
    const larguraVao = 2 * raio * Math.sin(pilarOff) + 0.8;
    const yawGate = Math.atan2(Math.cos(melhorAngPortao), Math.sin(melhorAngPortao));
    const verga = new THREE.BoxGeometry(larguraVao, 0.38, 0.72);
    verga.rotateY(yawGate);
    verga.translate(gx, gy + altMuretaTotal + 0.72, gz);
    geosPedra.push(verga);

    const mergedMuretaPedra = mergeGeometries(geosPedra, false);
    const mergedPortaoMadeira = mergeGeometries(geosPortaoMadeira, false);
    for (const g of geosPedra) g.dispose();
    for (const g of geosPortaoMadeira) g.dispose();

    if (!mergedMuretaPedra || !mergedPortaoMadeira) {
      mergedMuretaPedra?.dispose();
      mergedPortaoMadeira?.dispose();
      return false;
    }

    const grupoMureta = new THREE.Group();
    const mPedra = new THREE.Mesh(mergedMuretaPedra, this.matPedra);
    mPedra.castShadow = usarSombras;
    mPedra.receiveShadow = true;
    mPedra.matrixAutoUpdate = false;
    mPedra.updateMatrix();
    const mMadeira = new THREE.Mesh(mergedPortaoMadeira, this.matMadeira);
    mMadeira.castShadow = usarSombras;
    mMadeira.matrixAutoUpdate = false;
    mMadeira.updateMatrix();
    grupoMureta.add(mPedra, mMadeira);
    grupoMureta.matrixAutoUpdate = false;
    grupoMureta.updateMatrix();

    if (bloquearSeObjetoPesado(grupoMureta, 'mureta_pedra_vila_nivel_8')) {
      mergedMuretaPedra.dispose();
      mergedPortaoMadeira.dispose();
      return false;
    }

    this.geometrias.push(mergedMuretaPedra, mergedPortaoMadeira);
    this.grupoConstrucoes.add(grupoMureta);
    for (const c of novosCilindros) {
      this.cilindrosColisao.push(c);
    }
    this.raioMureta = raio;
    this.angPortaoMureta = melhorAngPortao;
    this.raio = Math.max(this.raio, raio + 2.0);
    this.temMuretaNivel8 = true;
    return true;
  }

  /** Sincroniza os modelos 3D das plantações (estágio 0 vazio, 1 nascendo, 2 madura e colhível). */
  sincronizarCulturas3D(vilaId: string, plantacoes: readonly EstadoPlantacaoVila[]): void {
    if (!this.ativa) return;
    for (const p of plantacoes) {
      const horta = this.hortas.find((h) => h.id === p.id);
      if (!horta) continue;
      const chave = `${p.cultura}:${p.estagio}:${p.celulasColhidas.join(',')}`;
      if (horta.chaveRender === chave) continue;

      const madura = p.estagio === 2;
      const colhidasSet = new Set(p.celulasColhidas);

      // Atualização incremental: se a cultura e o estágio são os mesmos (ex.: jogador colheu 1 planta),
      // remove apenas as células colhidas sem reconstruir a horta inteira.
      if (
        madura &&
        horta.culturaAtual === p.cultura &&
        horta.estagioAtual === 2 &&
        horta.celulasRender.size > 0
      ) {
        let precisaRebuild = false;
        for (let i = 0; i < horta.celulas.length; i++) {
          const querVisivel = !colhidasSet.has(i);
          const atual = horta.celulasRender.get(i);
          if (!querVisivel && atual) {
            horta.grupoCulturas.remove(atual.modelo);
            descartarGeometriasCultura(atual.modelo);
            if (atual.hit) {
              horta.grupoCulturas.remove(atual.hit);
              const idx = horta.alvosColheita.indexOf(atual.hit);
              if (idx >= 0) horta.alvosColheita.splice(idx, 1);
            }
            horta.celulasRender.delete(i);
          } else if (querVisivel && !atual) {
            precisaRebuild = true;
            break;
          }
        }
        if (!precisaRebuild) {
          horta.chaveRender = chave;
          continue;
        }
      }

      this.limparGrupoCulturas(horta);
      horta.chaveRender = chave;
      horta.culturaAtual = p.cultura;
      horta.estagioAtual = p.estagio;

      if (p.estagio === 0) continue;

      for (let i = 0; i < horta.celulas.length; i++) {
        if (madura && colhidasSet.has(i)) continue;
        const cel = horta.celulas[i];
        const modelo = construirMalhaCulturaHex(p.cultura, madura);
        modelo.position.set(cel.x, horta.yBase + 0.14, cel.z);
        modelo.scale.setScalar(madura ? 0.92 : 0.9);
        const yawVar = ((i * 73 + horta.id.length * 19) % 360) * (Math.PI / 180);
        modelo.rotation.y = yawVar;
        modelo.userData.faseVento = i * 0.71;
        horta.grupoCulturas.add(modelo);

        let hit: THREE.Mesh | null = null;
        if (madura) {
          hit = new THREE.Mesh(this.geoHitCultura, this.matHitCultura);
          hit.position.set(cel.x, horta.yBase + 0.45, cel.z);
          hit.userData = {
            interacao: 'cultura_vila',
            vilaId,
            plantacaoId: p.id,
            celulaIdx: i,
            cultura: p.cultura,
          };
          horta.grupoCulturas.add(hit);
          horta.alvosColheita.push(hit);
        }
        horta.celulasRender.set(i, { modelo, hit });
      }
    }
  }

  /** Retorna todos os alvos raycastáveis de culturas maduras desta vila. */
  obterAlvosColheita(): THREE.Object3D[] {
    if (this.hortas.length === 0) return [];
    const out: THREE.Object3D[] = [];
    for (const h of this.hortas) {
      for (const a of h.alvosColheita) out.push(a);
    }
    return out;
  }

  atualizarVentoCulturas(t: number, camX?: number, camZ?: number): void {
    if (!this.ativa) return;
    const temCam = camX !== undefined && camZ !== undefined;
    for (const h of this.hortas) {
      if (temCam) {
        const dx = h.centroX - camX;
        const dz = h.centroZ - camZ;
        if (dx * dx + dz * dz > 55 * 55) continue;
      }
      for (const cel of h.celulasRender.values()) {
        const obj = cel.modelo;
        const fase = obj.userData.faseVento;
        if (typeof fase !== 'number') continue;
        obj.rotation.z = Math.sin(t * 1.15 + fase) * 0.032;
        obj.rotation.x = Math.cos(t * 0.9 + fase) * 0.018;
      }
    }
  }

  atualizarNoite(fatorNoite: number, _t: number): void {
    if (!this.ativa) return;
    this.fatorNoiteAtual = fatorNoite;
    this.matJanela.color.setHex(fatorNoite > 0.25 ? 0xffd27a : 0x5c4f3b);
    this.matChama.color.setHex(fatorNoite > 0.25 ? 0xffb347 : 0x7c5c32);
  }

  dispose(): void {
    this.limpar();
    this.matHitCultura.dispose();
    this.geoHitCultura.dispose();
    this.texMadeira.dispose();
    this.texParede.dispose();
    this.texTelha.dispose();
    this.texPedra.dispose();
    this.texTerraArada.dispose();
    this.texPlacaLoja.dispose();
    this.matMadeira.dispose();
    this.matParede.dispose();
    this.matTelha.dispose();
    this.matPedra.dispose();
    this.matTerraArada.dispose();
    this.matPlacaLoja.dispose();
    this.matPorta.dispose();
    this.matJanela.dispose();
    this.matChama.dispose();
    this.matAguaPoco.dispose();
  }
}
