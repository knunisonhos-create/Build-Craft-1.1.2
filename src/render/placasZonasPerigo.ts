/**
 * Renderizador enxuto e sob demanda das placas de aviso e esqueletos caídos das Zonas de Perigo.
 *
 * Otimizações (REGRAS_OTIMIZACAO.md):
 * - Geometrias mescladas (`mergeGeometries`) com `vertexColors: true` compartilhadas entre instâncias.
 * - Validadas por `bloquearSeObjetoPesado` (<= 12 peças, <= 4.000 triângulos).
 * - Streaming por grade espacial local (`listarPlacasProximas`), sem varredura global por frame.
 * - Ao coletar o item do esqueleto, apenas oculta a bolsa de loot (sem reconstruir malhas).
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  listarPlacasProximas,
  type IndiceZonasPerigo,
  type PlacaZonaPerigo,
} from '../jogo/zonasPerigoLogica';
import { bloquearSeObjetoPesado } from './guardaPesoObjetos';

const RAIO_CARREGAR_PLACAS = 120;
const RAIO_DESCARREGAR_PLACAS = 155;
const DIST_MIN_ATUALIZAR_SQ = 4 * 4;
const INTERVALO_CHECK_MS = 600;

export interface InstanciaPlacaPerigo {
  placa: PlacaZonaPerigo;
  grupo: THREE.Group;
  placaMesh: THREE.Mesh;
  esqueletoMesh: THREE.Mesh;
  bolsaMesh: THREE.Mesh;
}

function pintarGeometria(geo: THREE.BufferGeometry, corHex: number): THREE.BufferGeometry {
  const naoIndexada = geo.index ? geo.toNonIndexed() : geo;
  if (naoIndexada !== geo) geo.dispose();
  if (!naoIndexada.getAttribute('normal')) naoIndexada.computeVertexNormals();
  const pos = naoIndexada.getAttribute('position');
  const cores = new Float32Array(pos.count * 3);
  const c = new THREE.Color(corHex);
  for (let i = 0; i < pos.count; i++) {
    cores[i * 3] = c.r;
    cores[i * 3 + 1] = c.g;
    cores[i * 3 + 2] = c.b;
  }
  naoIndexada.setAttribute('color', new THREE.BufferAttribute(cores, 3));
  return naoIndexada;
}

function criarGeometriaPlaca(ameaca: 1 | 2): THREE.BufferGeometry {
  const partes: THREE.BufferGeometry[] = [];
  const corMadeira = ameaca === 2 ? 0x4b2f23 : 0x7c5333;
  const corTabua = ameaca === 2 ? 0x5c3626 : 0x996a41;
  const corAviso = ameaca === 2 ? 0xc92a2a : 0xe08f24;
  const corDetalhe = ameaca === 2 ? 0xf5d0d0 : 0x302016;

  // Poste vertical fincado no chão
  const poste = new THREE.BoxGeometry(0.14, 1.55, 0.14);
  poste.translate(0, 0.775, 0);
  partes.push(pintarGeometria(poste, corMadeira));

  // Tábua principal
  const tabua = new THREE.BoxGeometry(1.12, 0.62, 0.09);
  tabua.translate(0, 1.32, 0.06);
  partes.push(pintarGeometria(tabua, corTabua));

  // Faixa de alerta frontal (âmbar para ameaça 1, vermelha para ameaça 2)
  const faixa = new THREE.BoxGeometry(0.96, 0.12, 0.03);
  faixa.translate(0, 1.52, 0.11);
  partes.push(pintarGeometria(faixa, corAviso));

  // Símbolo de exclamação frontal estilizado
  const exclHaste = new THREE.BoxGeometry(0.08, 0.2, 0.03);
  exclHaste.translate(0, 1.31, 0.115);
  partes.push(pintarGeometria(exclHaste, corDetalhe));

  const exclPonto = new THREE.BoxGeometry(0.08, 0.06, 0.03);
  exclPonto.translate(0, 1.14, 0.115);
  partes.push(pintarGeometria(exclPonto, corDetalhe));

  // Para ameaça 2, adiciona duas pontas de aviso nas laterais superiores
  if (ameaca === 2) {
    const chifreE = new THREE.BoxGeometry(0.1, 0.16, 0.09);
    chifreE.translate(-0.46, 1.68, 0.06);
    partes.push(pintarGeometria(chifreE, corAviso));

    const chifreD = new THREE.BoxGeometry(0.1, 0.16, 0.09);
    chifreD.translate(0.46, 1.68, 0.06);
    partes.push(pintarGeometria(chifreD, corAviso));
  }

  const mesclada = mergeGeometries(partes, false);
  for (const p of partes) p.dispose();
  if (!mesclada) throw new Error('Falha ao mesclar geometria de placa de perigo');
  mesclada.computeBoundingSphere();
  return mesclada;
}

function criarGeometriaEsqueletoCaido(): THREE.BufferGeometry {
  const partes: THREE.BufferGeometry[] = [];
  const corOsso = 0xd0c8a6;
  const corOssoSombra = 0xb5ad8c;
  const corPodridao = 0x5c7446;
  const corTrapo = 0x46362e;
  const corFerrugem = 0x76787c;
  const corLamina = 0xb6bcc4;
  const corCouro = 0x50341e;
  const corPreto = 0x12100e;
  const corOlho = 0x4d7a36;

  // Monta a hierarquia articular idêntica à de `criar_esqueleto` (monstrosNoiteModelos.ts)
  // em pose caída no chão e depois achata todas as peças em uma única malha com vertexColors.
  const raiz = new THREE.Group();
  const registros: Array<{ obj: THREE.Object3D; geo: THREE.BufferGeometry; cor: number }> = [];

  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const cima = V(0, 1, 0);

  const registrarHex = (
    pai: THREE.Object3D,
    rt: number,
    rb: number,
    h: number,
    cor: number,
    y = 0,
    sx = 1,
    sz = 1,
    x = 0,
    z = 0,
  ): THREE.Object3D => {
    const geo = new THREE.CylinderGeometry(rt, rb, h, 6);
    geo.rotateY(Math.PI / 6);
    const node = new THREE.Object3D();
    node.position.set(x, y, z);
    node.scale.set(sx, 1, sz);
    pai.add(node);
    registros.push({ obj: node, geo, cor });
    return node;
  };

  const registrarBarra = (
    pai: THREE.Object3D,
    a: THREE.Vector3,
    b: THREE.Vector3,
    ra: number,
    rb: number,
    cor: number,
  ): THREE.Object3D => {
    const dir = b.clone().sub(a);
    const len = Math.max(0.004, dir.length());
    const geo = new THREE.CylinderGeometry(rb, ra, len, 6);
    const node = new THREE.Object3D();
    node.position.copy(a).addScaledVector(dir, 0.5);
    node.quaternion.setFromUnitVectors(cima, dir.normalize());
    pai.add(node);
    registros.push({ obj: node, geo, cor });
    return node;
  };

  const juntar = (pai: THREE.Object3D, x: number, y: number, z: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    pai.add(g);
    return g;
  };

  // Pose caída de costas (escorregado e levemente torcido no chão)
  const corpo = juntar(raiz, 0, 0, 0);
  corpo.rotation.order = 'YXZ';
  corpo.rotation.x = -Math.PI * 0.5;
  corpo.rotation.z = 0.08;

  // Quadril, cinto de couro e trapos
  const hips = juntar(corpo, 0, 0, 0);
  registrarHex(hips, 0.14, 0.09, 0.11, corOssoSombra, 0, 1, 0.65);
  registrarHex(hips, 0.145, 0.15, 0.05, corCouro, 0.04, 1, 0.7);
  for (const [x, z, h, w] of [
    [0, 0.1, 0.24, 0.08],
    [0, -0.1, 0.28, 0.09],
    [-0.11, 0.06, 0.18, 0.05],
  ]) {
    registrarHex(hips, w * 0.8, w, h, corTrapo, -h * 0.5, 1, 0.15, x, z);
  }

  // Coluna vertebral
  const spine = juntar(hips, 0, 0.06, 0);
  spine.rotation.x = 0.08;
  spine.rotation.z = -0.06;
  for (let k = 0; k < 5; k++) {
    registrarHex(spine, 0.036, 0.041, 0.05, corOssoSombra, 0.03 + k * 0.08, 1, 1, 0, -0.05);
  }

  // Caixa torácica (costelas hexagonais + esterno + clavícula)
  const chest = juntar(spine, 0, 0.34, 0);
  chest.rotation.x = -0.04;
  for (const [y, w] of [
    [0.04, 0.17],
    [-0.03, 0.165],
    [-0.1, 0.15],
    [-0.17, 0.125],
  ]) {
    for (const s of [-1, 1]) {
      const a = V(s * 0.02, y, -0.07);
      const b = V(s * w, y - 0.02, -0.04);
      const c = V(s * w * 0.9, y - 0.05, 0.07);
      const d = V(s * 0.02, y - 0.05, 0.11);
      registrarBarra(chest, a, b, 0.018, 0.016, corOsso);
      registrarBarra(chest, b, c, 0.016, 0.015, corOsso);
      registrarBarra(chest, c, d, 0.015, 0.013, corOsso);
    }
  }
  registrarBarra(chest, V(0, 0.02, 0.11), V(0, -0.2, 0.11), 0.024, 0.014, corOsso);
  registrarBarra(chest, V(-0.19, 0.07, 0), V(0.19, 0.07, 0), 0.022, 0.022, corOsso);

  // Pescoço, crânio, mandíbula, dentes, órbitas e elmo enferrujado
  const neck = juntar(chest, 0, 0.04, 0);
  registrarHex(neck, 0.032, 0.038, 0.13, corOssoSombra, 0.06);

  const head = juntar(neck, 0, 0.1, 0);
  head.rotation.set(0.1, 0.42, -0.18);
  registrarHex(head, 0.115, 0.095, 0.18, corOsso, 0.14, 1, 0.95);
  for (const s of [-1, 1]) {
    registrarBarra(head, V(s * 0.045, 0.14, 0.07), V(s * 0.045, 0.14, 0.093), 0.033, 0.033, corPreto);
    registrarBarra(head, V(s * 0.045, 0.14, 0.09), V(s * 0.045, 0.14, 0.099), 0.012, 0.012, corOlho);
  }
  registrarBarra(head, V(0, 0.095, 0.085), V(0, 0.095, 0.096), 0.018, 0.008, corPreto);
  registrarBarra(head, V(-0.075, 0.19, 0.08), V(-0.1, 0.09, 0.06), 0.028, 0.018, corPodridao);

  const jaw = juntar(head, 0, 0.06, 0);
  jaw.rotation.x = 0.28;
  registrarHex(jaw, 0.08, 0.06, 0.045, corOssoSombra, -0.035, 1, 0.8, 0, 0.035);
  for (const k of [-1, 0, 1]) {
    registrarBarra(head, V(k * 0.028, 0.055, 0.087), V(k * 0.028, 0.03, 0.087), 0.008, 0.006, corOsso);
  }

  // Elmo cônico enferrujado com nasal e proteção lateral
  registrarHex(head, 0.135, 0.137, 0.035, corFerrugem, 0.195);
  registrarHex(head, 0.095, 0.132, 0.07, corFerrugem, 0.245);
  registrarHex(head, 0, 0.095, 0.07, corFerrugem, 0.315);
  registrarBarra(head, V(0, 0.2, 0.12), V(0, 0.11, 0.113), 0.018, 0.011, corFerrugem);
  for (const s of [-1, 1]) {
    registrarBarra(head, V(s * 0.12, 0.19, 0), V(s * 0.115, 0.07, 0.02), 0.04, 0.022, corFerrugem);
  }

  // Braços (ombro, úmero, cotovelo, antebraço duplo e mão) + ombreira esquerda + musgo direito
  for (const s of [-1, 1]) {
    const sh = juntar(chest, s * 0.21, 0.06, 0);
    if (s < 0) {
      sh.rotation.set(0.18, 0, -0.82);
    } else {
      sh.rotation.set(0.08, 0, 0.95);
    }
    registrarHex(sh, 0.04, 0.04, 0.05, corOsso);
    registrarHex(sh, 0.024, 0.02, 0.27, corOsso, -0.135);
    if (s > 0) {
      registrarHex(sh, 0.05, 0.085, 0.08, corFerrugem, 0.015);
    } else {
      registrarHex(sh, 0.045, 0.035, 0.16, corPodridao, -0.13);
    }

    const el = juntar(sh, 0, -0.27, 0);
    el.rotation.set(s < 0 ? -0.35 : -0.2, 0, s < 0 ? -0.25 : 0.35);
    registrarHex(el, 0.028, 0.028, 0.04, corOsso);
    for (const bx of [-0.014, 0.014]) {
      registrarBarra(el, V(bx, 0, 0), V(bx, -0.25, 0), 0.014, 0.012, corOsso);
    }
    const hd = juntar(el, 0, -0.25, 0);
    registrarHex(hd, 0.036, 0.03, 0.06, corOssoSombra, -0.025);
  }

  // Espada enferrujada caída perto da mão direita (deitada no chão)
  const tool = juntar(raiz, -0.58, -0.02, -0.22);
  tool.rotation.order = 'YXZ';
  tool.rotation.set(Math.PI * 0.5, 0.52, 0.14);
  registrarHex(tool, 0.018, 0.018, 0.14, corCouro, 0);
  registrarHex(tool, 0.028, 0.028, 0.035, corFerrugem, -0.085);
  registrarBarra(tool, V(0, 0.08, -0.09), V(0, 0.08, 0.09), 0.018, 0.018, corFerrugem);
  registrarHex(tool, 0.035, 0.038, 0.52, corLamina, 0.35, 0.3, 1);
  registrarHex(tool, 0, 0.035, 0.12, corLamina, 0.67, 0.3, 1);

  // Pernas (coxa, joelho, canela e pé)
  for (const s of [-1, 1]) {
    const th = juntar(hips, s * 0.09, -0.05, 0);
    th.rotation.set(s < 0 ? 0.12 : -0.1, 0, s < 0 ? -0.16 : 0.24);
    registrarHex(th, 0.042, 0.042, 0.05, corOsso);
    registrarHex(th, 0.03, 0.025, 0.38, corOsso, -0.19);

    const sn = juntar(th, 0, -0.38, 0);
    sn.rotation.set(s < 0 ? -0.18 : -0.32, 0, s < 0 ? 0.08 : -0.12);
    registrarHex(sn, 0.037, 0.037, 0.05, corOsso);
    registrarHex(sn, 0.026, 0.02, 0.38, corOsso, -0.19);
    if (s > 0) {
      registrarHex(sn, 0.04, 0.035, 0.15, corPodridao, -0.12);
    }

    const ft = juntar(sn, 0, -0.38, 0);
    ft.rotation.x = 0.25;
    registrarBarra(ft, V(0, -0.005, -0.03), V(0, -0.02, 0.14), 0.035, 0.022, corOsso);
  }

  raiz.updateMatrixWorld(true);
  for (const reg of registros) {
    reg.geo.applyMatrix4(reg.obj.matrixWorld);
    partes.push(pintarGeometria(reg.geo, reg.cor));
  }

  const mesclada = mergeGeometries(partes, false);
  for (const p of partes) p.dispose();
  if (!mesclada) throw new Error('Falha ao mesclar geometria de esqueleto caído');

  // Apoia exatamente sobre o chão (y = 0) e centraliza no eixo Z/X
  mesclada.computeBoundingBox();
  if (mesclada.boundingBox) {
    const cx = (mesclada.boundingBox.min.x + mesclada.boundingBox.max.x) * 0.5;
    const cz = (mesclada.boundingBox.min.z + mesclada.boundingBox.max.z) * 0.5;
    mesclada.translate(-cx, -mesclada.boundingBox.min.y, -cz);
  }
  mesclada.computeBoundingSphere();
  return mesclada;
}

function criarGeometriaBolsaLoot(): THREE.BufferGeometry {
  const partes: THREE.BufferGeometry[] = [];
  const bolsa = new THREE.BoxGeometry(0.32, 0.24, 0.26);
  bolsa.translate(0, 0.12, 0);
  partes.push(pintarGeometria(bolsa, 0xb87e3b));

  const fecho = new THREE.BoxGeometry(0.12, 0.08, 0.05);
  fecho.translate(0, 0.16, 0.14);
  partes.push(pintarGeometria(fecho, 0xf6c95e));

  const mesclada = mergeGeometries(partes, false);
  for (const p of partes) p.dispose();
  if (!mesclada) throw new Error('Falha ao mesclar geometria da bolsa de loot');
  mesclada.computeBoundingSphere();
  return mesclada;
}

function yawPlacaPorDirecao(dir: PlacaZonaPerigo['direcao']): number {
  // Frente local da placa é +Z. O jogador normalmente chega pelo lado oposto à zona.
  if (dir === 'norte') return 0; // virada para +Z (sul)
  if (dir === 'sul') return Math.PI; // virada para -Z (norte)
  if (dir === 'leste') return -Math.PI / 2; // virada para -X (oeste)
  return Math.PI / 2; // dir === 'oeste' -> virada para +X (leste)
}

export class GerenciadorPlacasPerigo {
  readonly grupo = new THREE.Group();
  private indice: IndiceZonasPerigo | null = null;
  private coletados = new Set<string>();
  private readonly ativas = new Map<string, InstanciaPlacaPerigo>();
  private readonly meshesInterativos: THREE.Object3D[] = [];
  private ultJogX = Number.NaN;
  private ultJogZ = Number.NaN;
  private ultCheckMs = 0;

  private geoPlacaA1: THREE.BufferGeometry | null = null;
  private geoPlacaA2: THREE.BufferGeometry | null = null;
  private geoEsqueleto: THREE.BufferGeometry | null = null;
  private geoBolsa: THREE.BufferGeometry | null = null;
  private matPadrao: THREE.MeshLambertMaterial | null = null;
  private pesoValidado = false;

  private garantirRecursos(): void {
    if (!this.matPadrao) {
      this.matPadrao = new THREE.MeshLambertMaterial({
        vertexColors: true,
        flatShading: true,
      });
    }
    if (!this.geoPlacaA1) {
      this.geoPlacaA1 = criarGeometriaPlaca(1);
    }
    if (!this.geoPlacaA2) {
      this.geoPlacaA2 = criarGeometriaPlaca(2);
    }
    if (!this.geoEsqueleto) {
      this.geoEsqueleto = criarGeometriaEsqueletoCaido();
    }
    if (!this.geoBolsa) {
      this.geoBolsa = criarGeometriaBolsaLoot();
    }
  }

  configurar(indice: IndiceZonasPerigo | null, idsColetados?: ReadonlyArray<string>): void {
    this.limparInstancias();
    this.indice = indice;
    this.coletados = new Set(idsColetados ?? []);
    this.ultJogX = Number.NaN;
    this.ultJogZ = Number.NaN;
    this.ultCheckMs = 0;
  }

  definirColetados(idsColetados: ReadonlyArray<string>): void {
    this.coletados = new Set(idsColetados);
    for (const [id, inst] of this.ativas.entries()) {
      const col = this.coletados.has(id);
      inst.bolsaMesh.visible = !col;
      inst.esqueletoMesh.userData.coletado = col;
    }
    this.reconstruirListaInterativos();
  }

  marcarColetado(placaId: string): void {
    this.coletados.add(placaId);
    const inst = this.ativas.get(placaId);
    if (inst) {
      inst.bolsaMesh.visible = false;
      inst.esqueletoMesh.userData.coletado = true;
    }
    this.reconstruirListaInterativos();
  }

  jaColetado(placaId: string): boolean {
    return this.coletados.has(placaId);
  }

  obterIdsColetados(): string[] {
    return Array.from(this.coletados);
  }

  obterIndice(): IndiceZonasPerigo | null {
    return this.indice;
  }

  obterMeshesInterativos(): readonly THREE.Object3D[] {
    return this.meshesInterativos;
  }

  private reconstruirListaInterativos(): void {
    this.meshesInterativos.length = 0;
    for (const inst of this.ativas.values()) {
      this.meshesInterativos.push(inst.placaMesh);
      if (!this.coletados.has(inst.placa.id)) {
        this.meshesInterativos.push(inst.esqueletoMesh, inst.bolsaMesh);
      }
    }
  }

  atualizarProximidade(
    agoraMs: number,
    jogadorCenaX: number,
    jogadorCenaZ: number,
    offsetCenaX: number,
    offsetCenaZ: number,
    amostrarAltura: (cenaX: number, cenaZ: number) => number,
    usarSombras: boolean,
  ): void {
    if (!this.indice || this.indice.zonas.length === 0) return;

    const mundoX = jogadorCenaX - offsetCenaX;
    const mundoZ = jogadorCenaZ - offsetCenaZ;
    const mudouDist =
      Number.isNaN(this.ultJogX) ||
      (mundoX - this.ultJogX) * (mundoX - this.ultJogX) +
        (mundoZ - this.ultJogZ) * (mundoZ - this.ultJogZ) >=
        DIST_MIN_ATUALIZAR_SQ;

    if (!mudouDist && agoraMs - this.ultCheckMs < INTERVALO_CHECK_MS) {
      return;
    }
    this.ultJogX = mundoX;
    this.ultJogZ = mundoZ;
    this.ultCheckMs = agoraMs;

    this.garantirRecursos();

    const proximas = listarPlacasProximas(this.indice, mundoX, mundoZ, RAIO_CARREGAR_PLACAS);
    let alterou = false;

    for (let i = 0; i < proximas.length; i++) {
      const p = proximas[i];
      if (this.ativas.has(p.id)) continue;

      const cenaX = p.mundoX + offsetCenaX;
      const cenaZ = p.mundoZ + offsetCenaZ;
      const yPlaca = amostrarAltura(cenaX, cenaZ);

      const esqCenaX = p.esqueletoX + offsetCenaX;
      const esqCenaZ = p.esqueletoZ + offsetCenaZ;
      const yEsq = amostrarAltura(esqCenaX, esqCenaZ);

      const g = new THREE.Group();
      g.name = `zona_perigo_placa_${p.id}`;

      const placaMesh = new THREE.Mesh(
        p.ameaca === 2 ? this.geoPlacaA2! : this.geoPlacaA1!,
        this.matPadrao!,
      );
      placaMesh.position.set(cenaX, yPlaca, cenaZ);
      placaMesh.rotation.y = yawPlacaPorDirecao(p.direcao);
      placaMesh.castShadow = usarSombras;
      placaMesh.receiveShadow = usarSombras;
      placaMesh.userData = {
        geoCompartilhada: true,
        tipoInteracaoPerigo: 'placa',
        placaPerigo: p,
      };

      const esqueletoMesh = new THREE.Mesh(this.geoEsqueleto!, this.matPadrao!);
      esqueletoMesh.position.set(esqCenaX, yEsq, esqCenaZ);
      esqueletoMesh.rotation.y = (p.mundoX * 0.37 + p.mundoZ * 0.19) % (Math.PI * 2);
      esqueletoMesh.castShadow = usarSombras;
      esqueletoMesh.receiveShadow = usarSombras;
      const jaCol = this.coletados.has(p.id);
      esqueletoMesh.userData = {
        geoCompartilhada: true,
        tipoInteracaoPerigo: 'esqueleto',
        placaPerigo: p,
        coletado: jaCol,
      };

      const bolsaMesh = new THREE.Mesh(this.geoBolsa!, this.matPadrao!);
      bolsaMesh.position.set(esqCenaX + 0.12, yEsq, esqCenaZ + 0.36);
      bolsaMesh.rotation.y = 0.4;
      bolsaMesh.visible = !jaCol;
      bolsaMesh.castShadow = usarSombras;
      bolsaMesh.receiveShadow = usarSombras;
      bolsaMesh.userData = {
        geoCompartilhada: true,
        tipoInteracaoPerigo: 'esqueleto',
        placaPerigo: p,
      };

      g.add(placaMesh, esqueletoMesh, bolsaMesh);

      if (!this.pesoValidado) {
        this.pesoValidado = true;
        if (bloquearSeObjetoPesado(g, 'placa_esqueleto_zona_perigo')) {
          continue;
        }
      }

      this.grupo.add(g);
      this.ativas.set(p.id, {
        placa: p,
        grupo: g,
        placaMesh,
        esqueletoMesh,
        bolsaMesh,
      });
      alterou = true;
    }

    const rDesc2 = RAIO_DESCARREGAR_PLACAS * RAIO_DESCARREGAR_PLACAS;
    for (const [id, inst] of this.ativas.entries()) {
      const dx = inst.placa.mundoX - mundoX;
      const dz = inst.placa.mundoZ - mundoZ;
      if (dx * dx + dz * dz > rDesc2) {
        this.grupo.remove(inst.grupo);
        this.ativas.delete(id);
        alterou = true;
      }
    }

    if (alterou) {
      this.reconstruirListaInterativos();
    }
  }

  limparInstancias(): void {
    for (const inst of this.ativas.values()) {
      this.grupo.remove(inst.grupo);
    }
    this.ativas.clear();
    this.meshesInterativos.length = 0;
  }

  dispose(): void {
    this.limparInstancias();
    this.geoPlacaA1?.dispose();
    this.geoPlacaA2?.dispose();
    this.geoEsqueleto?.dispose();
    this.geoBolsa?.dispose();
    this.matPadrao?.dispose();
    this.geoPlacaA1 = null;
    this.geoPlacaA2 = null;
    this.geoEsqueleto = null;
    this.geoBolsa = null;
    this.matPadrao = null;
  }
}
