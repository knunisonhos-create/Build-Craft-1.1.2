/**
 * Renderizador do evento noturno "Sinal no Céu":
 * - Uma estrela muito brilhante visível à distância indicando a direção no mapa.
 * - Um feixe de luz celestial descendo sobre um campo quando o jogador se aproxima.
 * - Um Anjo hexagonal flutuante (`criar_anjo`) que concede bênçãos permanentes ao conversar.
 */

import * as THREE from 'three';
import {
  RAIO_INTERACAO_ANJO,
  RAIO_REVELACAO_FEIXE_ANJO,
} from '../jogo/eventosNoturnosLogica';
import {
  criarCacheMateriaisEspecie,
  descartarGeometriasCriatura,
  type CacheMateriaisEspecie,
  type InstanciaCriaturaHex,
} from './criaturas/helpersHex';
import { criar_anjo } from './criaturas/modelos/eventosNoturnosModelos';
import { bloquearSeObjetoPesado } from './guardaPesoObjetos';

const DIST_VISUAL_MAX_ESTRELA = 380;
const ALTITUDE_ESTRELA_CEU = 175;
const ALTURA_FEIXE_LUZ = 180;

function criarTexturaEstrelaRadiante(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const m = size / 2;
    const grad = ctx.createRadialGradient(m, m, 2, m, m, m);
    grad.addColorStop(0.0, 'rgba(255, 255, 240, 0.96)');
    grad.addColorStop(0.14, 'rgba(255, 240, 170, 0.80)');
    grad.addColorStop(0.36, 'rgba(255, 224, 130, 0.28)');
    grad.addColorStop(1.0, 'rgba(255, 210, 90, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Raios longos em cruz (estrela-guia)
    ctx.save();
    ctx.translate(m, m);
    for (let r = 0; r < 4; r++) {
      ctx.rotate(Math.PI / 4);
      const rg = ctx.createLinearGradient(-m, 0, m, 0);
      rg.addColorStop(0, 'rgba(255,250,210,0)');
      rg.addColorStop(0.5, 'rgba(255,252,225,0.82)');
      rg.addColorStop(1, 'rgba(255,250,210,0)');
      ctx.fillStyle = rg;
      const w = r % 2 === 0 ? 4.5 : 2.2;
      ctx.fillRect(-m, -w / 2, size, w);
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function criarTexturaFeixeCelestial(): THREE.CanvasTexture {
  const width = 32;
  const height = 128;
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (ctx) {
    // Degradê vertical suave: some no alto do céu e desce delicadamente até o campo
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0.0, 'rgba(255, 248, 210, 0.0)');
    grad.addColorStop(0.35, 'rgba(255, 246, 204, 0.14)');
    grad.addColorStop(0.75, 'rgba(255, 244, 198, 0.45)');
    grad.addColorStop(0.92, 'rgba(255, 244, 198, 0.50)');
    grad.addColorStop(1.0, 'rgba(255, 244, 198, 0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class ControladorSinalCeu {
  readonly grupo = new THREE.Group();
  private ativo = false;
  private anjoReclamado = false;
  private mundoX = 0;
  private mundoZ = 0;
  private cenaX = 0;
  private cenaZ = 0;
  private ySolo = 4;
  private ySoloResolvido = false;

  private readonly texEstrela: THREE.CanvasTexture;
  private readonly texFeixe: THREE.CanvasTexture;
  private readonly spriteEstrela: THREE.Sprite;
  private readonly matEstrela: THREE.SpriteMaterial;
  private readonly meshFeixe: THREE.Mesh;
  private readonly matFeixe: THREE.MeshBasicMaterial;
  private readonly meshHitAnjo: THREE.Mesh;
  private readonly matHitAnjo: THREE.MeshBasicMaterial;
  private readonly cacheAnjo: CacheMateriaisEspecie;
  private anjoInst: InstanciaCriaturaHex | null = null;
  private pesoAnjoValidado = false;

  constructor(private readonly scene: THREE.Scene) {
    this.grupo.name = 'evento_sinal_ceu';
    this.grupo.visible = false;

    this.texEstrela = criarTexturaEstrelaRadiante();
    this.matEstrela = new THREE.SpriteMaterial({
      map: this.texEstrela,
      color: 0xfff5c0,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.spriteEstrela = new THREE.Sprite(this.matEstrela);
    this.spriteEstrela.scale.set(52, 52, 1);
    this.spriteEstrela.renderOrder = 2;
    this.grupo.add(this.spriteEstrela);

    this.texFeixe = criarTexturaFeixeCelestial();
    const geoFeixe = new THREE.CylinderGeometry(1.1, 3.0, ALTURA_FEIXE_LUZ, 12, 1, true);
    this.matFeixe = new THREE.MeshBasicMaterial({
      map: this.texFeixe,
      color: 0xffeebb,
      transparent: true,
      opacity: 0.10,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      depthWrite: false,
      fog: true,
    });
    this.meshFeixe = new THREE.Mesh(geoFeixe, this.matFeixe);
    this.meshFeixe.renderOrder = 1;
    this.meshFeixe.frustumCulled = false;
    this.grupo.add(this.meshFeixe);

    const geoHit = new THREE.CylinderGeometry(1.15, 1.15, 2.8, 6);
    this.matHitAnjo = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.meshHitAnjo = new THREE.Mesh(geoHit, this.matHitAnjo);
    this.meshHitAnjo.userData = { tipoInteracaoAnjo: true };
    this.grupo.add(this.meshHitAnjo);

    this.cacheAnjo = criarCacheMateriaisEspecie();
    this.scene.add(this.grupo);
  }

  private garantirModeloAnjo(usarSombras: boolean): void {
    if (this.anjoInst) return;
    const inst = criar_anjo(this.cacheAnjo, usarSombras);
    inst.root.scale.setScalar(1.22);
    if (!this.pesoAnjoValidado) {
      this.pesoAnjoValidado = true;
      if (bloquearSeObjetoPesado(inst.root, 'anjo_sinal_ceu')) {
        descartarGeometriasCriatura(inst.root);
        return;
      }
    }
    this.anjoInst = inst;
    this.grupo.add(inst.root);
  }

  configurar(
    ativo: boolean,
    mundoX: number,
    mundoZ: number,
    offsetCenaX: number,
    offsetCenaZ: number,
    anjoReclamado: boolean,
  ): void {
    const mudouPos = mundoX !== this.mundoX || mundoZ !== this.mundoZ;
    this.ativo = ativo && !anjoReclamado;
    this.anjoReclamado = anjoReclamado;
    this.mundoX = mundoX;
    this.mundoZ = mundoZ;
    this.cenaX = mundoX + offsetCenaX;
    this.cenaZ = mundoZ + offsetCenaZ;
    if (mudouPos) {
      this.ySoloResolvido = false;
    }
    this.grupo.visible = this.ativo;
  }

  obterMeshInteracao(): THREE.Object3D | null {
    return this.ativo && !this.anjoReclamado && this.anjoInst?.root.visible
      ? this.meshHitAnjo
      : null;
  }

  estaAtivo(): boolean {
    return this.ativo && !this.anjoReclamado;
  }

  estaPertoDoAnjo(camX: number, camZ: number, raio = RAIO_INTERACAO_ANJO): boolean {
    if (!this.ativo || this.anjoReclamado) return false;
    const dx = camX - this.cenaX;
    const dz = camZ - this.cenaZ;
    return dx * dx + dz * dz <= raio * raio;
  }

  atualizar(
    tempo: number,
    camPos: THREE.Vector3,
    amostrarAltura: (cenaX: number, cenaZ: number) => number | null,
    usarSombras: boolean,
    mostrar: boolean,
  ): void {
    const vis = this.ativo && !this.anjoReclamado && mostrar;
    this.grupo.visible = vis;
    if (!vis) return;

    const dx = this.cenaX - camPos.x;
    const dz = this.cenaZ - camPos.z;
    const dist = Math.hypot(dx, dz);

    // Estrela-guia brilhando forte na direção do campo (aproximada se estiver muito longe para não sumir na clip plane)
    let sx = this.cenaX;
    let sz = this.cenaZ;
    if (dist > DIST_VISUAL_MAX_ESTRELA) {
      const f = DIST_VISUAL_MAX_ESTRELA / dist;
      sx = camPos.x + dx * f;
      sz = camPos.z + dz * f;
    }
    const pulso = 0.90 + Math.sin(tempo * 3.1) * 0.12;
    const tamEstrela = (dist > 300 ? 54 : dist > 140 ? 44 : 32) * pulso;
    this.spriteEstrela.position.set(sx, ALTITUDE_ESTRELA_CEU, sz);
    this.spriteEstrela.scale.set(tamEstrela, tamEstrela, 1);
    this.matEstrela.opacity = 0.78 + Math.sin(tempo * 4.2) * 0.12;

    // Resolve altura real do terreno assim que o chunk do destino estiver acessível
    if (dist <= RAIO_REVELACAO_FEIXE_ANJO) {
      const h = amostrarAltura(this.cenaX, this.cenaZ);
      if (h !== null && Number.isFinite(h)) {
        this.ySolo = h;
        this.ySoloResolvido = true;
      }
      this.meshFeixe.visible = true;
      this.meshFeixe.position.set(this.cenaX, this.ySolo + ALTURA_FEIXE_LUZ * 0.5, this.cenaZ);
      this.meshFeixe.rotation.y = tempo * 0.22;
      this.matFeixe.opacity = 0.10 + Math.sin(tempo * 2.0) * 0.02;

      this.garantirModeloAnjo(usarSombras);
      if (this.anjoInst) {
        this.anjoInst.root.visible = this.ySoloResolvido || dist < 110;
        const yAnjo = this.ySolo + 0.55;
        this.anjoInst.root.position.set(this.cenaX, yAnjo, this.cenaZ);
        if (dist < 45) {
          this.anjoInst.root.rotation.y = Math.atan2(camPos.x - this.cenaX, camPos.z - this.cenaZ);
        } else {
          this.anjoInst.root.rotation.y = tempo * 0.4;
        }
        this.anjoInst.atualizar(tempo, 'fly');
        this.meshHitAnjo.position.set(this.cenaX, yAnjo + 1.4, this.cenaZ);
      }
    } else {
      this.meshFeixe.visible = false;
      if (this.anjoInst) {
        this.anjoInst.root.visible = false;
      }
    }
  }

  dispose(): void {
    this.spriteEstrela.geometry.dispose();
    this.matEstrela.dispose();
    this.texEstrela.dispose();
    this.meshFeixe.geometry.dispose();
    this.matFeixe.dispose();
    this.texFeixe.dispose();
    this.meshHitAnjo.geometry.dispose();
    this.matHitAnjo.dispose();
    if (this.anjoInst) {
      descartarGeometriasCriatura(this.anjoInst.root);
      this.anjoInst = null;
    }
    this.cacheAnjo.dispor();
    this.scene.remove(this.grupo);
  }
}
