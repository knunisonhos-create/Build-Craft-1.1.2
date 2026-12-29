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
  const ossoClaro = 0xe6dfd0;
  const ossoSombra = 0xc9c0ae;

  // Crânio caído de lado
  const cranio = new THREE.BoxGeometry(0.32, 0.28, 0.3);
  cranio.rotateZ(0.28);
  cranio.rotateY(0.35);
  cranio.translate(-0.52, 0.15, 0.04);
  partes.push(pintarGeometria(cranio, ossoClaro));

  // Coluna / costelas
  const coluna = new THREE.BoxGeometry(0.68, 0.12, 0.16);
  coluna.translate(-0.08, 0.07, 0);
  partes.push(pintarGeometria(coluna, ossoSombra));

  for (let i = 0; i < 3; i++) {
    const costela = new THREE.BoxGeometry(0.08, 0.16, 0.44 - i * 0.04);
    costela.translate(-0.24 + i * 0.18, 0.11, 0);
    partes.push(pintarGeometria(costela, ossoClaro));
  }

  // Pelve
  const pelve = new THREE.BoxGeometry(0.18, 0.15, 0.34);
  pelve.translate(0.28, 0.08, 0);
  partes.push(pintarGeometria(pelve, ossoSombra));

  // Pernas dobradas
  const pernaE = new THREE.BoxGeometry(0.55, 0.09, 0.09);
  pernaE.rotateY(0.22);
  pernaE.translate(0.62, 0.06, 0.16);
  partes.push(pintarGeometria(pernaE, ossoClaro));

  const pernaD = new THREE.BoxGeometry(0.52, 0.09, 0.09);
  pernaD.rotateY(-0.35);
  pernaD.translate(0.58, 0.06, -0.18);
  partes.push(pintarGeometria(pernaD, ossoClaro));

  // Braços espalhados
  const bracoE = new THREE.BoxGeometry(0.46, 0.08, 0.08);
  bracoE.rotateY(0.95);
  bracoE.translate(-0.22, 0.05, 0.34);
  partes.push(pintarGeometria(bracoE, ossoClaro));

  const bracoD = new THREE.BoxGeometry(0.44, 0.08, 0.08);
  bracoD.rotateY(-0.8);
  bracoD.translate(-0.18, 0.05, -0.32);
  partes.push(pintarGeometria(bracoD, ossoClaro));

  const mesclada = mergeGeometries(partes, false);
  for (const p of partes) p.dispose();
  if (!mesclada) throw new Error('Falha ao mesclar geometria de esqueleto caído');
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
