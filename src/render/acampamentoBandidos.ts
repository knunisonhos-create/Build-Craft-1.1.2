/**
 * Estrutura 3D do Acampamento de Bandidos:
 * - Assentado diretamente sobre o terreno aplanado (sem base circular no chão), como uma aldeia
 * - Fogueira central reutilizando o modelo e os efeitos oficiais de `acampamento.ts`
 * - 4 barracas grandes (reproduzindo a forma de `tenda_grande` com lona escurecida)
 * - 3 gaiolas de armadilha fechadas/desarmadas (1 com um animal preso dentro e 2 vazias)
 * - Geometrias mescladas por material e validadas por `bloquearSeObjetoPesado`
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AcampamentoBandidosPlanejado } from '../jogo/acampamentoBandidosLogica';
import {
  criarZonaCaixaRotacionada,
  criarZonaCirculo,
  type ZonaExclusaoConstrucao,
} from '../jogo/zonasExclusaoConstrucao';
import type { CilindroColisao3D } from './colisaoProps';
import { CATALOGO_CRIATURAS } from './criaturas/catalogo';
import {
  criarCacheMateriaisEspecie,
  descartarGeometriasCriatura,
  type CacheMateriaisEspecie,
} from './criaturas/helpersHex';
import {
  animarFogueiraPadrao,
  calcularIntensidadeLuzFogueira,
  criarFogueiraPadrao,
  criarRecursosFogueiraPadrao,
  type InstanciaFogueiraPadrao,
  type RecursosFogueiraPadrao,
} from './acampamento';
import { bloquearSeObjetoPesado } from './guardaPesoObjetos';

function mesclar(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const norm = geos.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g.clone();
    if (!ni.hasAttribute('uv')) {
      const cnt = ni.getAttribute('position').count;
      ni.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(cnt * 2), 2));
    }
    if (ni.hasAttribute('tangent')) ni.deleteAttribute('tangent');
    ni.computeVertexNormals();
    g.dispose();
    return ni;
  });
  const res = mergeGeometries(norm, false);
  for (const g of norm) g.dispose();
  if (!res) {
    throw new Error('Falha ao mesclar geometrias do Acampamento de Bandidos.');
  }
  res.computeBoundingSphere();
  return res;
}

function transformarLocal(
  geo: THREE.BufferGeometry,
  ox: number,
  oz: number,
  oy: number,
  yaw: number,
): THREE.BufferGeometry {
  if (yaw) geo.rotateY(yaw);
  geo.translate(ox, oy, oz);
  return geo;
}

function caixaLocal(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

function barraLocal(
  a: THREE.Vector3,
  b: THREE.Vector3,
  rBase: number,
  rTopo: number,
  lados = 4,
): THREE.BufferGeometry {
  const dir = new THREE.Vector3().subVectors(b, a);
  const comp = Math.max(0.05, dir.length());
  const g = new THREE.CylinderGeometry(rTopo, rBase, comp, lados, 1);
  const q = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.normalize(),
  );
  g.applyQuaternion(q);
  g.translate((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5);
  return g;
}

export class AcampamentoBandidos3D {
  readonly grupo = new THREE.Group();
  readonly acampamentoId: string;
  readonly mundoX: number;
  readonly mundoZ: number;
  readonly cenaX: number;
  readonly cenaZ: number;
  readonly alturaBase: number;
  readonly yaw: number;
  readonly info: AcampamentoBandidosPlanejado;

  private luzFogueiraInt = 0;
  private readonly matLanterna: THREE.MeshStandardMaterial;
  private readonly recursosFogueira: RecursosFogueiraPadrao;
  private readonly possuiRecursosFogueira: boolean;
  private readonly fogueiraPadrao: InstanciaFogueiraPadrao | null;
  private readonly geometrias: THREE.BufferGeometry[] = [];
  private readonly materiais: THREE.Material[] = [];
  private readonly animaisPresos: Array<{ root: THREE.Group; yawBase: number }> = [];
  private readonly cachesAnimais: CacheMateriaisEspecie[] = [];

  constructor(
    planejado: AcampamentoBandidosPlanejado,
    offsetCenaX = 0,
    offsetCenaZ = 0,
    projetarSombras = true,
    recursosFogueiraExternos?: RecursosFogueiraPadrao,
  ) {
    this.info = planejado;
    this.acampamentoId = planejado.acampamentoId;
    this.mundoX = planejado.mundoX;
    this.mundoZ = planejado.mundoZ;
    this.cenaX = planejado.mundoX + offsetCenaX;
    this.cenaZ = planejado.mundoZ + offsetCenaZ;
    this.alturaBase = planejado.alturaBase;
    this.yaw = planejado.yaw;

    if (recursosFogueiraExternos) {
      this.recursosFogueira = recursosFogueiraExternos;
      this.possuiRecursosFogueira = false;
    } else {
      this.recursosFogueira = criarRecursosFogueiraPadrao();
      this.possuiRecursosFogueira = true;
    }

    this.grupo.position.set(this.cenaX, this.alturaBase, this.cenaZ);
    this.grupo.rotation.y = this.yaw;

    const geosCouro: THREE.BufferGeometry[] = [];
    const geosLa: THREE.BufferGeometry[] = [];
    const geosPostes: THREE.BufferGeometry[] = [];
    const geosLona: THREE.BufferGeometry[] = [];
    const geosLanterna: THREE.BufferGeometry[] = [];
    const geosMadGaiola: THREE.BufferGeometry[] = [];
    const geosFerroGaiola: THREE.BufferGeometry[] = [];

    // Sem base artificial no chão — o acampamento apoia diretamente no terreno, como uma aldeia.
    // A fogueira central oficial do jogo (com chamas, fumaça e luz) é anexada abaixo.

    // 3) 4 Barracas grandes (inspiradas em `tenda_grande` de acampamento.ts)
    for (const barraca of planejado.barracas) {
      const bx = barraca.localX;
      const bz = barraca.localZ;
      const byaw = barraca.yaw;

      geosCouro.push(transformarLocal(caixaLocal(2.65, 0.08, 3.05, 0, 0.04, 0), bx, bz, 0, byaw));

      geosLa.push(
        transformarLocal(caixaLocal(1.45, 0.06, 2.15, 0, 0.10, 0.05), bx, bz, 0, byaw),
        transformarLocal(caixaLocal(0.75, 0.12, 0.36, 0, 0.16, -0.78), bx, bz, 0, byaw),
      );

      geosPostes.push(
        transformarLocal(
          barraLocal(new THREE.Vector3(0, 0, -1.52), new THREE.Vector3(0, 2.25, -1.52), 0.055, 0.045, 4),
          bx,
          bz,
          0,
          byaw,
        ),
        transformarLocal(
          barraLocal(new THREE.Vector3(0, 0, 1.52), new THREE.Vector3(0, 2.25, 1.52), 0.055, 0.045, 4),
          bx,
          bz,
          0,
          byaw,
        ),
        transformarLocal(
          barraLocal(new THREE.Vector3(0, 2.22, -1.58), new THREE.Vector3(0, 2.22, 1.58), 0.05, 0.05, 4),
          bx,
          bz,
          0,
          byaw,
        ),
      );
      for (const sx of [-1.42, 1.42]) {
        for (const sz of [-1.35, 1.35]) {
          geosPostes.push(
            transformarLocal(
              barraLocal(new THREE.Vector3(sx, 0, sz), new THREE.Vector3(sx * 0.92, 0.48, sz), 0.035, 0.025, 4),
              bx,
              bz,
              0,
              byaw,
            ),
          );
        }
      }

      // Lona em tom de bandido (marrom-avermelhado envelhecido)
      const abaEsqTeto = new THREE.BoxGeometry(0.08, 2.55, 3.16);
      abaEsqTeto.rotateZ(-0.56);
      abaEsqTeto.translate(-0.74, 1.16, 0);
      const abaDirTeto = new THREE.BoxGeometry(0.08, 2.55, 3.16);
      abaDirTeto.rotateZ(0.56);
      abaDirTeto.translate(0.74, 1.16, 0);
      const fundo = new THREE.CylinderGeometry(0.02, 1.48, 2.22, 3);
      fundo.scale(1.0, 1.0, 0.14);
      fundo.translate(0, 1.12, -1.48);
      const abaFrenteE = new THREE.BoxGeometry(0.72, 1.78, 0.07);
      abaFrenteE.rotateY(0.45);
      abaFrenteE.translate(-1.05, 0.92, 1.54);
      const abaFrenteD = new THREE.BoxGeometry(0.72, 1.78, 0.07);
      abaFrenteD.rotateY(-0.45);
      abaFrenteD.translate(1.05, 0.92, 1.54);

      geosLona.push(
        transformarLocal(abaEsqTeto, bx, bz, 0, byaw),
        transformarLocal(abaDirTeto, bx, bz, 0, byaw),
        transformarLocal(fundo, bx, bz, 0, byaw),
        transformarLocal(abaFrenteE, bx, bz, 0, byaw),
        transformarLocal(abaFrenteD, bx, bz, 0, byaw),
      );

      geosLanterna.push(transformarLocal(caixaLocal(0.22, 0.26, 0.22, 0, 1.88, -0.35), bx, bz, 0, byaw));
    }

    // 4) 3 Gaiolas de armadilha (fechadas/desarmadas; 1 com animal preso)
    const dirsCruz: Array<[number, number, boolean]> = [
      [0, 1, false],
      [0, -1, false],
      [-1, 0, true],
      [1, 0, true],
    ];
    for (const gInfo of planejado.gaiolas) {
      const gx = gInfo.localX;
      const gz = gInfo.localZ;
      const gyaw = gInfo.yaw;

      if (gInfo.aberta) {
        geosMadGaiola.push(
          transformarLocal(caixaLocal(1.02, 0.08, 1.02, 0, 0.04, 0), gx, gz, 0, gyaw),
          transformarLocal(caixaLocal(0.95, 0.06, 0.95, 0, 0.03, 1.02), gx, gz, 0, gyaw),
          transformarLocal(caixaLocal(0.95, 0.06, 0.95, 0, 0.03, -1.02), gx, gz, 0, gyaw),
          transformarLocal(caixaLocal(0.95, 0.06, 0.95, -1.02, 0.03, 0), gx, gz, 0, gyaw),
          transformarLocal(caixaLocal(0.95, 0.06, 0.95, 1.02, 0.03, 0), gx, gz, 0, gyaw),
        );
        geosFerroGaiola.push(
          transformarLocal(caixaLocal(0.46, 0.04, 0.46, 0, 0.09, 0), gx, gz, 0, gyaw),
        );
        for (const [dx, dz, rot] of dirsCruz) {
          for (const offset of [-0.28, 0, 0.28]) {
            const px = rot ? dx * 1.02 : offset;
            const pz = rot ? offset : dz * 1.02;
            const sx = rot ? 0.92 : 0.05;
            const sz = rot ? 0.05 : 0.92;
            geosFerroGaiola.push(
              transformarLocal(caixaLocal(sx, 0.05, sz, px, 0.075, pz), gx, gz, 0, gyaw),
            );
          }
          geosFerroGaiola.push(
            transformarLocal(
              caixaLocal(rot ? 0.08 : 0.94, 0.07, rot ? 0.94 : 0.08, dx * 1.46, 0.08, dz * 1.46),
              gx,
              gz,
              0,
              gyaw,
            ),
          );
        }
      } else {
        // Gaiola fechada 1.42 × 1.38 × 1.42
        geosMadGaiola.push(
          transformarLocal(caixaLocal(1.42, 0.08, 1.42, 0, 0.04, 0), gx, gz, 0, gyaw),
          transformarLocal(caixaLocal(1.42, 0.09, 0.11, 0, 1.34, -0.66), gx, gz, 0, gyaw),
          transformarLocal(caixaLocal(1.42, 0.09, 0.11, 0, 1.34, 0.66), gx, gz, 0, gyaw),
          transformarLocal(caixaLocal(0.11, 0.09, 1.42, -0.66, 1.34, 0), gx, gz, 0, gyaw),
          transformarLocal(caixaLocal(0.11, 0.09, 1.42, 0.66, 1.34, 0), gx, gz, 0, gyaw),
        );
        for (const px of [-0.66, 0.66]) {
          for (const pz of [-0.66, 0.66]) {
            geosMadGaiola.push(
              transformarLocal(caixaLocal(0.11, 1.34, 0.11, px, 0.71, pz), gx, gz, 0, gyaw),
            );
          }
        }
        for (const v of [-0.4, -0.14, 0.14, 0.4]) {
          geosFerroGaiola.push(
            transformarLocal(caixaLocal(0.045, 1.24, 0.045, v, 0.68, -0.66), gx, gz, 0, gyaw),
            transformarLocal(caixaLocal(0.045, 1.24, 0.045, v, 0.68, 0.66), gx, gz, 0, gyaw),
            transformarLocal(caixaLocal(0.045, 1.24, 0.045, -0.66, 0.68, v), gx, gz, 0, gyaw),
            transformarLocal(caixaLocal(0.045, 1.24, 0.045, 0.66, 0.68, v), gx, gz, 0, gyaw),
            transformarLocal(caixaLocal(0.045, 0.045, 1.28, v, 1.36, 0), gx, gz, 0, gyaw),
          );
        }
      }
    }

    const matCouro = new THREE.MeshStandardMaterial({
      color: '#5a3a26',
      roughness: 0.88,
      metalness: 0.04,
      flatShading: true,
    });
    const matLa = new THREE.MeshStandardMaterial({
      color: '#8f2d2d',
      roughness: 0.96,
      metalness: 0.0,
      flatShading: true,
    });
    const matPostes = new THREE.MeshStandardMaterial({
      color: '#4a3322',
      roughness: 0.95,
      metalness: 0.02,
      flatShading: true,
    });
    const matLona = new THREE.MeshStandardMaterial({
      color: '#8b4c39',
      roughness: 0.92,
      metalness: 0.0,
      flatShading: true,
    });
    const matMadGaiola = new THREE.MeshStandardMaterial({
      color: '#6b472a',
      roughness: 0.90,
      metalness: 0.03,
      flatShading: true,
    });
    const matFerro = new THREE.MeshStandardMaterial({
      color: '#3f454d',
      roughness: 0.42,
      metalness: 0.72,
      flatShading: true,
    });
    this.matLanterna = new THREE.MeshStandardMaterial({
      color: '#f97316',
      emissive: '#ea580c',
      emissiveIntensity: 0.75,
      roughness: 0.55,
      metalness: 0.05,
    });

    const partes: Array<[THREE.BufferGeometry, THREE.Material, boolean]> = [
      [mesclar(geosCouro), matCouro, false],
      [mesclar(geosLa), matLa, false],
      [mesclar(geosPostes), matPostes, projetarSombras],
      [mesclar(geosLona), matLona, projetarSombras],
      [mesclar(geosMadGaiola), matMadGaiola, projetarSombras],
      [mesclar(geosFerroGaiola), matFerro, projetarSombras],
      [mesclar(geosLanterna), this.matLanterna, false],
    ];

    for (const [geo, mat, cast] of partes) {
      this.geometrias.push(geo);
      this.materiais.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      this.grupo.add(mesh);
    }

    // Validação obrigatória de peso antes de anexar a fogueira oficial (validada à parte) e o animal capturado
    if (bloquearSeObjetoPesado(this.grupo, `AcampamentoBandidos:${this.acampamentoId}`)) {
      this.grupo.clear();
      this.fogueiraPadrao = null;
      return;
    }

    // Fogueira central: reutiliza exatamente o modelo oficial do jogo com chamas e fumaça
    this.fogueiraPadrao = criarFogueiraPadrao(this.recursosFogueira, {
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      acesa: true,
      seed: 17 + Math.abs(Math.round(this.mundoX * 7 + this.mundoZ * 13)),
      nomeGuarda: `AcampamentoBandidosFogueira:${this.acampamentoId}`,
    });
    if (this.fogueiraPadrao) {
      this.fogueiraPadrao.grupo.name = 'fogueira_oficial';
      this.grupo.add(this.fogueiraPadrao.grupo);
    }

    // Luz suave da fogueira central atendida pelo pool global de PointLights

    // Anexa o animal preso dentro da gaiola fechada (apenas visual, como gaiola capturada)
    for (const gInfo of planejado.gaiolas) {
      if (gInfo.aberta || !gInfo.animalTipo) continue;
      const def = CATALOGO_CRIATURAS[gInfo.animalTipo];
      if (!def) continue;
      const cache = criarCacheMateriaisEspecie();
      this.cachesAnimais.push(cache);
      const inst = def.criarModelo(cache, false);
      const esc = Math.min(0.76, def.escala * 0.80);
      inst.root.scale.setScalar(esc);
      inst.root.position.set(gInfo.localX, 0.08, gInfo.localZ);
      inst.root.rotation.y = gInfo.yaw;
      this.grupo.add(inst.root);
      this.animaisPresos.push({ root: inst.root, yawBase: gInfo.yaw });
    }
  }

  private localParaCena(lx: number, lz: number): { x: number; z: number } {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    return {
      x: this.cenaX + (lx * c + lz * s),
      z: this.cenaZ + (-lx * s + lz * c),
    };
  }

  obterCilindrosColisao(): CilindroColisao3D[] {
    const lista: CilindroColisao3D[] = [];
    // Fogueira central
    lista.push({
      x: this.cenaX,
      z: this.cenaZ,
      yBase: this.alturaBase,
      raio: 1.05,
      altura: 0.75,
    });
    // 4 barracas
    for (const b of this.info.barracas) {
      const p = this.localParaCena(b.localX, b.localZ);
      lista.push({
        x: p.x,
        z: p.z,
        yBase: this.alturaBase,
        raio: 1.65,
        altura: 2.35,
      });
    }
    // Gaiola fechada
    for (const g of this.info.gaiolas) {
      if (g.aberta) continue;
      const p = this.localParaCena(g.localX, g.localZ);
      lista.push({
        x: p.x,
        z: p.z,
        yBase: this.alturaBase,
        raio: 0.95,
        altura: 1.45,
      });
    }
    return lista;
  }

  obterZonasConstrucao(idBase: string): ZonaExclusaoConstrucao[] {
    const zonas: ZonaExclusaoConstrucao[] = [
      criarZonaCirculo(this.cenaX, this.cenaZ, 1.8, `${idBase}_fogueira`),
    ];
    this.info.barracas.forEach((b, i) => {
      const p = this.localParaCena(b.localX, b.localZ);
      zonas.push(
        criarZonaCaixaRotacionada(p.x, p.z, 3.2, 3.6, this.yaw + b.yaw, `${idBase}_barraca_${i}`),
      );
    });
    this.info.gaiolas.forEach((g, i) => {
      const p = this.localParaCena(g.localX, g.localZ);
      zonas.push(criarZonaCirculo(p.x, p.z, g.aberta ? 2.1 : 1.4, `${idBase}_gaiola_${i}`));
    });
    return zonas;
  }

  atualizarDistancia(camCenaX: number, camCenaZ: number): void {
    const dx = this.cenaX - camCenaX;
    const dz = this.cenaZ - camCenaZ;
    const dSq = dx * dx + dz * dz;
    this.grupo.visible = dSq <= 165 * 165;
  }

  atualizarNoite(
    fatorNoite: number,
    tempo: number,
    camCenaX: number,
    camCenaZ: number,
  ): void {
    if (!this.grupo.visible) {
      this.luzFogueiraInt = 0;
      return;
    }
    const dx = this.cenaX - camCenaX;
    const dz = this.cenaZ - camCenaZ;
    const perto = dx * dx + dz * dz <= 55 * 55;
    if (!perto) {
      this.luzFogueiraInt = calcularIntensidadeLuzFogueira(fatorNoite, tempo, false);
      return;
    }
    if (this.fogueiraPadrao) {
      animarFogueiraPadrao(this.fogueiraPadrao, tempo);
    }
    this.matLanterna.emissiveIntensity = 0.55 + fatorNoite * 0.85;
    this.luzFogueiraInt = calcularIntensidadeLuzFogueira(fatorNoite, tempo, true);
    for (let i = 0; i < this.animaisPresos.length; i++) {
      const ap = this.animaisPresos[i];
      ap.root.rotation.y = ap.yawBase + Math.sin(tempo * 0.9 + i) * 0.28;
    }
  }

  obterFonteLuzFogueira(): { x: number; y: number; z: number; cor: number; intensidade: number; distancia: number; decay: number } | null {
    if (!this.grupo.visible || this.luzFogueiraInt <= 0.01) return null;
    return {
      x: this.cenaX,
      y: this.alturaBase + 0.95,
      z: this.cenaZ,
      cor: 0xff9438,
      intensidade: this.luzFogueiraInt,
      distancia: 26,
      decay: 1.2,
    };
  }

  dispose(): void {
    this.luzFogueiraInt = 0;
    if (this.fogueiraPadrao) {
      this.grupo.remove(this.fogueiraPadrao.grupo);
      for (const g of this.fogueiraPadrao.geos) g.dispose();
    }
    if (this.possuiRecursosFogueira) {
      this.recursosFogueira.dispose();
    }
    for (const ap of this.animaisPresos) {
      this.grupo.remove(ap.root);
      descartarGeometriasCriatura(ap.root);
    }
    this.animaisPresos.length = 0;
    for (const cache of this.cachesAnimais) {
      for (const m of cache.materiais) m.dispose();
      for (const t of cache.texturas) t.dispose();
    }
    this.cachesAnimais.length = 0;
    this.grupo.clear();
    for (const g of this.geometrias) g.dispose();
    for (const m of this.materiais) m.dispose();
  }
}
