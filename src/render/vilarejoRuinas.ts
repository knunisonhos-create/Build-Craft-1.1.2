/**
 * Estrutura 3D do ponto de interesse "Vilarejo em Ruínas":
 * - 4 casas em ruínas SEM telhado, apenas muretas de tijolos com textura de ruína
 * - Pilares de canto desgastados (alguns quebrados) e capitéis lascados
 * - Colunas em pé/caídas e pedras quebradas espalhadas pelo pátio
 * - Geometrias mescladas por material (apenas 4 draw calls no total) e validadas
 *   pela guarda de peso (`bloquearSeObjetoPesado`).
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  type VilarejoRuinasPlanejado,
} from '../jogo/vilarejoRuinasLogica';
import {
  criarZonaCaixaRotacionada,
  criarZonaCirculo,
  type ZonaExclusaoConstrucao,
} from '../jogo/zonasExclusaoConstrucao';
import type { CilindroColisao3D } from './colisaoProps';
import { bloquearSeObjetoPesado } from './guardaPesoObjetos';
import {
  criarBauMadeiraPadrao,
  criarRecursosBauPadrao,
  type RecursosBauPadrao,
} from './acampamento';

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function criarTexturasTijoloRuina(): {
  map: THREE.CanvasTexture | null;
  bumpMap: THREE.CanvasTexture | null;
} {
  if (typeof document === 'undefined') return { map: null, bumpMap: null };
  const cCor = document.createElement('canvas');
  const cBump = document.createElement('canvas');
  cCor.width = cBump.width = 128;
  cCor.height = cBump.height = 128;
  const ctx = cCor.getContext('2d');
  const bCtx = cBump.getContext('2d');
  if (!ctx || !bCtx) return { map: null, bumpMap: null };

  const rnd = seededRand(44107);

  // Argamassa escura desgastada
  ctx.fillStyle = '#3b352e';
  ctx.fillRect(0, 0, 128, 128);
  bCtx.fillStyle = '#282828';
  bCtx.fillRect(0, 0, 128, 128);

  const fileiras = 8;
  const altF = 128 / fileiras;
  const cols = 4;
  const largC = 128 / cols;
  const paleta = ['#8a7c6b', '#7b6e5f', '#6d6255', '#968875', '#61584f', '#837261'];

  for (let r = 0; r < fileiras; r++) {
    const off = (r % 2) * (largC * 0.5);
    for (let c = -1; c <= cols; c++) {
      // Ocasionais tijolos faltando/quebrados para aspecto autêntico de ruína
      if (rnd() < 0.08) continue;
      const x = c * largC + off + 1.5;
      const y = r * altF + 1.5;
      const w = largC - 3 - (rnd() < 0.25 ? 4 : 0);
      const h = altF - 3;
      const cor = paleta[Math.floor(rnd() * paleta.length)];
      ctx.fillStyle = cor;
      ctx.fillRect(x, y, w, h);

      // Sombra/desgaste no canto do tijolo
      ctx.fillStyle = `rgba(25,20,16,${(0.08 + rnd() * 0.16).toFixed(2)})`;
      ctx.fillRect(x, y + h - 3, w, 3);
      ctx.fillStyle = `rgba(220,210,195,${(0.05 + rnd() * 0.1).toFixed(2)})`;
      ctx.fillRect(x, y, w, 2);

      // Musgo em algumas juntas/bordas de ruína
      if (rnd() < 0.32) {
        ctx.fillStyle = rnd() < 0.5 ? 'rgba(72,96,48,0.55)' : 'rgba(58,78,38,0.48)';
        ctx.fillRect(x + rnd() * (w * 0.5), y + h - 4, 6 + rnd() * 10, 4 + rnd() * 3);
      }

      // Altura no bumpMap
      const tom = 175 + Math.floor(rnd() * 60);
      bCtx.fillStyle = `rgb(${tom},${tom},${tom})`;
      bCtx.fillRect(x, y, w, h);
    }
  }

  // Trincas diagonais suaves sobre a parede
  ctx.strokeStyle = 'rgba(32,27,22,0.72)';
  ctx.lineWidth = 1.6;
  bCtx.strokeStyle = 'rgb(20,20,20)';
  bCtx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    let cx = rnd() * 128;
    let cy = rnd() * 64;
    ctx.beginPath();
    bCtx.beginPath();
    ctx.moveTo(cx, cy);
    bCtx.moveTo(cx, cy);
    for (let s = 0; s < 4; s++) {
      cx += (rnd() - 0.5) * 26;
      cy += 10 + rnd() * 14;
      ctx.lineTo(cx, cy);
      bCtx.lineTo(cx, cy);
    }
    ctx.stroke();
    bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(cCor);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1.3, 0.9);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(1.3, 0.9);

  return { map, bumpMap };
}

function criarTexturaPedraRuina(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  const rnd = seededRand(88213);
  ctx.fillStyle = '#8b867b';
  ctx.fillRect(0, 0, 128, 128);

  // Ranhuras verticais leves (aparência de coluna antiga)
  for (let x = 0; x < 128; x += 16) {
    ctx.fillStyle = 'rgba(42,38,32,0.16)';
    ctx.fillRect(x, 0, 4, 128);
    ctx.fillStyle = 'rgba(230,224,210,0.12)';
    ctx.fillRect(x + 4, 0, 2, 128);
  }
  // Manchas de desgaste e musgo
  for (let i = 0; i < 65; i++) {
    const x = rnd() * 128;
    const y = rnd() * 128;
    const r = 3 + rnd() * 10;
    ctx.fillStyle =
      rnd() < 0.25
        ? 'rgba(70,92,48,0.28)'
        : rnd() < 0.5
          ? 'rgba(48,44,38,0.22)'
          : 'rgba(182,176,162,0.2)';
    ctx.fillRect(x, y, r, r * 0.7);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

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
    throw new Error('Falha ao mesclar geometrias do Vilarejo em Ruínas.');
  }
  res.computeBoundingSphere();
  return res;
}

function caixaNoLocal(
  w: number,
  h: number,
  d: number,
  lx: number,
  ly: number,
  lz: number,
  ox = 0,
  oz = 0,
  yawCasa = 0,
  rotYExtra = 0,
  rotXExtra = 0,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotXExtra) g.rotateX(rotXExtra);
  if (rotYExtra) g.rotateY(rotYExtra);
  g.translate(lx, ly, lz);
  if (yawCasa) g.rotateY(yawCasa);
  if (ox || oz) g.translate(ox, 0, oz);
  return g;
}

export class VilarejoRuinas3D {
  readonly grupo = new THREE.Group();
  readonly info: VilarejoRuinasPlanejado;
  readonly cenaX: number;
  readonly cenaZ: number;
  readonly alturaBase: number;
  readonly yaw: number;

  private readonly geometrias: THREE.BufferGeometry[] = [];
  private readonly materiais: THREE.Material[] = [];
  private readonly texturas: THREE.Texture[] = [];
  private readonly recursosBau: RecursosBauPadrao;
  private readonly bauAlvos: THREE.Object3D[] = [];
  private readonly bauTampa: THREE.Group | null = null;
  private bauAberto = false;
  private anguloTampaBau = 0;
  private readonly bauPosLocal: { x: number; z: number };

  constructor(
    planejado: VilarejoRuinasPlanejado,
    offsetCenaX = 0,
    offsetCenaZ = 0,
    projetarSombras = true,
  ) {
    this.info = planejado;
    this.cenaX = planejado.mundoX + offsetCenaX;
    this.cenaZ = planejado.mundoZ + offsetCenaZ;
    this.alturaBase = planejado.alturaBase;
    this.yaw = planejado.yaw;
    this.bauPosLocal = { x: planejado.bau.localX, z: planejado.bau.localZ };

    this.grupo.name = 'vilarejo_ruinas';
    this.grupo.position.set(this.cenaX, this.alturaBase, this.cenaZ);
    this.grupo.rotation.y = this.yaw;

    const geosTijolos: THREE.BufferGeometry[] = [];
    const geosPilares: THREE.BufferGeometry[] = [];
    const geosPiso: THREE.BufferGeometry[] = [];
    const geosPedras: THREE.BufferGeometry[] = [];

    // Constrói as 4 casas sem telhado (apenas muretas quebradas, pilares e entulho)
    for (const casa of planejado.casas) {
      // Piso de pedra rachada bem baixo dentro da casa
      geosPiso.push(
        caixaNoLocal(
          casa.largura - 0.55,
          0.08,
          casa.profundidade - 0.55,
          0,
          0.01,
          0,
          casa.localX,
          casa.localZ,
          casa.yaw,
        ),
      );

      // Muretas de tijolos com topo irregular em degrau (sem telhado)
      for (let i = 0; i < casa.muretas.length; i++) {
        const m = casa.muretas[i];
        geosTijolos.push(
          caixaNoLocal(
            m.largura,
            m.altura + 0.12,
            m.profundidade,
            m.x,
            m.altura * 0.5 - 0.06,
            m.z,
            casa.localX,
            casa.localZ,
            casa.yaw,
          ),
        );
        // Pequeno tijolo solto/degrau acima de algumas muretas para reforçar silhueta de ruína
        if (m.altura > 0.85 && i % 2 === 0) {
          geosTijolos.push(
            caixaNoLocal(
              Math.min(m.largura, m.profundidade) * 1.15,
              0.24,
              Math.min(m.largura, m.profundidade) * 0.92,
              m.x + (m.largura > m.profundidade ? (i % 4 === 0 ? -0.25 : 0.25) : 0),
              m.altura + 0.1,
              m.z,
              casa.localX,
              casa.localZ,
              casa.yaw,
            ),
          );
        }
      }

      // Pilares nos cantos (alguns quebrados pela metade, outros com capitel)
      for (const p of casa.pilares) {
        geosPilares.push(
          caixaNoLocal(
            p.largura,
            p.altura + 0.14,
            p.largura,
            p.x,
            p.altura * 0.5 - 0.07,
            p.z,
            casa.localX,
            casa.localZ,
            casa.yaw,
          ),
        );
        // Base mais larga do pilar
        geosPilares.push(
          caixaNoLocal(
            p.largura + 0.16,
            0.22,
            p.largura + 0.16,
            p.x,
            0.09,
            p.z,
            casa.localX,
            casa.localZ,
            casa.yaw,
          ),
        );
        if (p.temCapitel) {
          geosPilares.push(
            caixaNoLocal(
              p.largura + 0.18,
              0.18,
              p.largura + 0.18,
              p.x,
              p.altura + 0.06,
              p.z,
              casa.localX,
              casa.localZ,
              casa.yaw,
            ),
          );
        }
      }

      // Pedras quebradas dentro e junto às paredes de cada casa
      for (const pr of casa.pedrasLocais) {
        const g = new THREE.DodecahedronGeometry(0.5, 0);
        g.scale(pr.escalaX, pr.escalaY, pr.escalaZ);
        g.rotateY(pr.rotY);
        g.translate(pr.x, pr.escalaY * 0.34, pr.z);
        if (casa.yaw) g.rotateY(casa.yaw);
        g.translate(casa.localX, 0, casa.localZ);
        geosPedras.push(g);
      }
    }

    // Colunas em pé quebradas e caídas no pátio do vilarejo
    for (const col of planejado.colunas) {
      const g = new THREE.CylinderGeometry(col.raio * 0.92, col.raio, col.altura, 7, 1);
      g.rotateX(col.rotX);
      g.rotateZ(col.rotZ);
      g.rotateY(col.rotY);
      const yCentro = col.caida ? col.raio * 0.85 : col.altura * 0.5 - 0.06;
      g.translate(col.localX, yCentro, col.localZ);
      geosPilares.push(g);

      if (!col.caida) {
        const base = new THREE.BoxGeometry(col.raio * 2.5, 0.24, col.raio * 2.5);
        base.rotateY(col.rotY);
        base.translate(col.localX, 0.08, col.localZ);
        geosPilares.push(base);
      }
    }

    // Pedras espalhadas no pátio e ao redor das ruínas
    for (const ped of planejado.pedras) {
      const g = new THREE.DodecahedronGeometry(0.5, 0);
      g.scale(ped.escalaX, ped.escalaY, ped.escalaZ);
      g.rotateX(ped.rotX);
      g.rotateY(ped.rotY);
      g.translate(ped.localX, ped.escalaY * 0.34, ped.localZ);
      geosPedras.push(g);
    }

    const { map: texTijolo, bumpMap: bumpTijolo } = criarTexturasTijoloRuina();
    const texPedra = criarTexturaPedraRuina();
    if (texTijolo) this.texturas.push(texTijolo);
    if (bumpTijolo) this.texturas.push(bumpTijolo);
    if (texPedra) this.texturas.push(texPedra);

    const matTijolos = new THREE.MeshStandardMaterial({
      color: texTijolo ? 0xffffff : 0x7c6f60,
      ...(texTijolo ? { map: texTijolo } : {}),
      ...(bumpTijolo ? { bumpMap: bumpTijolo, bumpScale: 0.06 } : {}),
      roughness: 0.94,
      metalness: 0.02,
      flatShading: true,
    });
    const matPilares = new THREE.MeshStandardMaterial({
      color: texPedra ? 0xffffff : 0x8f8a7e,
      ...(texPedra ? { map: texPedra } : {}),
      roughness: 0.9,
      metalness: 0.03,
      flatShading: true,
    });
    const matPiso = new THREE.MeshStandardMaterial({
      color: 0x625d54,
      ...(texTijolo ? { map: texTijolo } : {}),
      roughness: 0.96,
      metalness: 0.0,
      flatShading: true,
    });
    const matPedras = new THREE.MeshStandardMaterial({
      color: 0x706c64,
      roughness: 0.95,
      metalness: 0.02,
      flatShading: true,
    });
    this.materiais.push(matTijolos, matPilares, matPiso, matPedras);

    const anexar = (geos: THREE.BufferGeometry[], mat: THREE.Material, nome: string) => {
      if (geos.length === 0) return;
      const merged = mesclar(geos);
      this.geometrias.push(merged);
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = nome;
      mesh.castShadow = projetarSombras && nome !== 'ruinas_piso';
      mesh.receiveShadow = true;
      this.grupo.add(mesh);
    };

    anexar(geosTijolos, matTijolos, 'ruinas_muretas_tijolos');
    anexar(geosPilares, matPilares, 'ruinas_pilares_colunas');
    anexar(geosPiso, matPiso, 'ruinas_piso');
    anexar(geosPedras, matPedras, 'ruinas_pedras');

    // Mesmo baú de madeira padrão construído pelo jogador (com tampa articulada)
    this.recursosBau = criarRecursosBauPadrao();
    const bauPadrao = criarBauMadeiraPadrao(this.recursosBau, {
      x: planejado.bau.localX,
      y: 0.05,
      z: planejado.bau.localZ,
      yaw: planejado.bau.yaw,
      interacao: 'bau_ruina',
      bauId: planejado.bau.bauId,
      castShadow: projetarSombras,
      receiveShadow: true,
    });
    if (bauPadrao) {
      this.geometrias.push(...bauPadrao.geos);
      this.bauAlvos.push(...bauPadrao.alvos);
      this.bauTampa = bauPadrao.tampa;
      this.grupo.add(bauPadrao.grupo);
    }

    if (bloquearSeObjetoPesado(this.grupo, 'Vilarejo em Ruínas')) {
      this.grupo.visible = false;
    }
  }

  private localParaCena(lx: number, lz: number): { x: number; z: number } {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    return {
      x: this.cenaX + lx * c + lz * s,
      z: this.cenaZ - lx * s + lz * c,
    };
  }

  obterAlvoBau(): THREE.Object3D {
    return this.bauAlvos[0] ?? this.grupo;
  }

  obterAlvosBau(): THREE.Object3D[] {
    return this.bauAlvos;
  }

  definirBauAberto(aberto: boolean): void {
    this.bauAberto = aberto;
  }

  atualizarAnimacao(camCenaX: number, camCenaZ: number): void {
    if (!this.bauTampa) return;
    const dx = this.cenaX - camCenaX;
    const dz = this.cenaZ - camCenaZ;
    if (dx * dx + dz * dz > 55 * 55) return;
    const alvo = this.bauAberto ? -1.15 : 0;
    if (Math.abs(alvo - this.anguloTampaBau) > 0.002) {
      this.anguloTampaBau += (alvo - this.anguloTampaBau) * 0.16;
      this.bauTampa.rotation.x = this.anguloTampaBau;
    }
  }

  obterPosicaoBauCena(): { x: number; y: number; z: number } {
    const p = this.localParaCena(this.bauPosLocal.x, this.bauPosLocal.z);
    return { x: p.x, y: this.alturaBase + 0.34, z: p.z };
  }

  obterCilindrosColisao(): CilindroColisao3D[] {
    const res: CilindroColisao3D[] = [];
    const pBau = this.localParaCena(this.bauPosLocal.x, this.bauPosLocal.z);
    res.push({
      x: pBau.x,
      z: pBau.z,
      yBase: this.alturaBase,
      raio: 0.56,
      altura: 0.72,
    });

    for (const casa of this.info.casas) {
      const cC = Math.cos(casa.yaw);
      const sC = Math.sin(casa.yaw);
      const paraGrupo = (x: number, z: number) => ({
        x: casa.localX + x * cC + z * sC,
        z: casa.localZ - x * sC + z * cC,
      });

      // Pilares dos cantos
      for (const p of casa.pilares) {
        const g = paraGrupo(p.x, p.z);
        const w = this.localParaCena(g.x, g.z);
        res.push({
          x: w.x,
          z: w.z,
          yBase: this.alturaBase,
          raio: p.largura * 0.56,
          altura: p.altura,
        });
      }

      // Segmentos das muretas (porta aberta no centro +Z continua livre!)
      for (const m of casa.muretas) {
        const comp = Math.max(m.largura, m.profundidade);
        const esp = Math.min(m.largura, m.profundidade);
        const passo = Math.max(0.55, esp * 1.1);
        const n = Math.max(1, Math.round(comp / passo));
        const alongX = m.largura >= m.profundidade;
        for (let i = 0; i < n; i++) {
          const t = n === 1 ? 0 : (i / (n - 1) - 0.5) * Math.max(0, comp - esp);
          const lx = m.x + (alongX ? t : 0);
          const lz = m.z + (alongX ? 0 : t);
          const g = paraGrupo(lx, lz);
          const w = this.localParaCena(g.x, g.z);
          res.push({
            x: w.x,
            z: w.z,
            yBase: this.alturaBase,
            raio: esp * 0.56,
            altura: m.altura,
          });
        }
      }
    }

    // Colunas em pé e caídas
    for (const col of this.info.colunas) {
      if (!col.caida) {
        const w = this.localParaCena(col.localX, col.localZ);
        res.push({
          x: w.x,
          z: w.z,
          yBase: this.alturaBase,
          raio: col.raio + 0.08,
          altura: col.altura,
        });
      } else {
        const c = Math.cos(col.rotY);
        const s = Math.sin(col.rotY);
        for (const t of [-col.altura * 0.3, 0, col.altura * 0.3]) {
          const w = this.localParaCena(col.localX + s * t, col.localZ + c * t);
          res.push({
            x: w.x,
            z: w.z,
            yBase: this.alturaBase,
            raio: col.raio + 0.05,
            altura: col.raio * 2,
          });
        }
      }
    }

    return res;
  }

  obterZonasConstrucao(idBase: string): ZonaExclusaoConstrucao[] {
    const zonas: ZonaExclusaoConstrucao[] = [];
    for (const casa of this.info.casas) {
      const p = this.localParaCena(casa.localX, casa.localZ);
      zonas.push(
        criarZonaCaixaRotacionada(
          p.x,
          p.z,
          casa.largura * 0.5 + 0.6,
          casa.profundidade * 0.5 + 0.6,
          this.yaw + casa.yaw,
          `${idBase}_casa_${casa.indice}`,
        ),
      );
    }
    for (let i = 0; i < this.info.colunas.length; i++) {
      const col = this.info.colunas[i];
      const p = this.localParaCena(col.localX, col.localZ);
      zonas.push(criarZonaCirculo(p.x, p.z, col.caida ? 1.4 : 0.9, `${idBase}_col_${i}`));
    }
    return zonas;
  }

  atualizarDistancia(camCenaX: number, camCenaZ: number): void {
    const dx = this.cenaX - camCenaX;
    const dz = this.cenaZ - camCenaZ;
    this.grupo.visible = dx * dx + dz * dz <= 220 * 220;
  }

  dispose(): void {
    this.grupo.clear();
    this.recursosBau.dispose();
    for (const g of this.geometrias) g.dispose();
    for (const m of this.materiais) m.dispose();
    for (const t of this.texturas) t.dispose();
  }
}
