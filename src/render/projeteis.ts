/**
 * Projéteis de flecha e ataques à distância de monstros em 3D (cena principal),
 * além de rajadas rápidas de partículas de impacto.
 * Usa geometrias e materiais compartilhados para evitar alocações de GPU por disparo.
 */

import * as THREE from 'three';

const EIXO_FRENTE = new THREE.Vector3(0, 0, -1);

export type TipoProjetilMonstro =
  | 'energia_roxa'
  | 'pedra_troll'
  | 'espinho_cacto'
  | 'acido_inseto';

export interface DadosProjetilFlecha {
  grupo: THREE.Group;
  pos: THREE.Vector3;
  posAnt: THREE.Vector3;
  vel: THREE.Vector3;
  dano: number;
  tempoVida: number;
  perfuracoesRestantes: number;
  atingidosUids: number[];
}

export interface DadosProjetilMagia {
  mesh: THREE.Mesh;
  tipo: TipoProjetilMonstro;
  origemNome: string;
  pos: THREE.Vector3;
  posAnt: THREE.Vector3;
  vel: THREE.Vector3;
  gravidade: number;
  dano: number;
  raioAcerto: number;
  corImpacto: number;
  tempoVida: number;
}

export class SistemaProjeteisEImpactos {
  readonly grupo = new THREE.Group();
  readonly flechas: DadosProjetilFlecha[] = [];
  readonly magias: DadosProjetilMagia[] = [];

  private readonly geoHaste: THREE.CylinderGeometry;
  private readonly geoPontaFerro: THREE.ConeGeometry;
  private readonly geoPontaMadeira: THREE.ConeGeometry;
  private readonly geoPena: THREE.BoxGeometry;
  private readonly geoOrbeMagia: THREE.IcosahedronGeometry;
  private readonly geoPedraTroll: THREE.DodecahedronGeometry;
  private readonly geoEspinhoCacto: THREE.ConeGeometry;
  private readonly geoAcidoInseto: THREE.IcosahedronGeometry;

  private readonly matMadeira: THREE.MeshPhongMaterial;
  private readonly matFerro: THREE.MeshPhongMaterial;
  private readonly matPena: THREE.MeshPhongMaterial;
  private readonly matOrbeMagia: THREE.MeshBasicMaterial;
  private readonly matPedraTroll: THREE.MeshLambertMaterial;
  private readonly matEspinhoCacto: THREE.MeshLambertMaterial;
  private readonly matAcidoInseto: THREE.MeshBasicMaterial;

  private readonly maxParticulas = 192;
  private readonly posParticulas: Float32Array;
  private readonly corParticulas: Float32Array;
  private readonly velParticulas: Float32Array;
  private readonly vidaParticulas: Float32Array;
  private readonly geoParticulas: THREE.BufferGeometry;
  private readonly matParticulas: THREE.PointsMaterial;
  private readonly pontosParticulas: THREE.Points;
  private proxParticula = 0;

  constructor() {
    this.geoHaste = new THREE.CylinderGeometry(0.012, 0.012, 0.62, 6);
    this.geoHaste.rotateX(Math.PI * 0.5);
    this.geoHaste.translate(0, 0, -0.31);

    this.geoPontaFerro = new THREE.ConeGeometry(0.028, 0.11, 6);
    this.geoPontaFerro.rotateX(-Math.PI * 0.5);
    this.geoPontaFerro.translate(0, 0, -0.66);

    this.geoPontaMadeira = new THREE.ConeGeometry(0.016, 0.08, 6);
    this.geoPontaMadeira.rotateX(-Math.PI * 0.5);
    this.geoPontaMadeira.translate(0, 0, -0.64);

    this.geoPena = new THREE.BoxGeometry(0.008, 0.048, 0.14);
    this.geoPena.translate(0, 0.022, -0.09);

    this.geoOrbeMagia = new THREE.IcosahedronGeometry(0.18, 0);
    this.geoPedraTroll = new THREE.DodecahedronGeometry(0.32, 0);
    this.geoEspinhoCacto = new THREE.ConeGeometry(0.055, 0.38, 5);
    this.geoEspinhoCacto.rotateX(-Math.PI * 0.5);
    this.geoAcidoInseto = new THREE.IcosahedronGeometry(0.14, 0);

    this.matMadeira = new THREE.MeshPhongMaterial({ color: 0x8b5a2b, flatShading: true, shininess: 0 });
    this.matFerro = new THREE.MeshPhongMaterial({ color: 0xcbd5e1, flatShading: true, shininess: 24 });
    this.matPena = new THREE.MeshPhongMaterial({ color: 0xf1ece1, flatShading: true, shininess: 0 });
    this.matOrbeMagia = new THREE.MeshBasicMaterial({ color: 0xb94cff });
    this.matPedraTroll = new THREE.MeshLambertMaterial({ color: 0x7c7b74, flatShading: true });
    this.matEspinhoCacto = new THREE.MeshLambertMaterial({ color: 0xecdfa8, flatShading: true });
    this.matAcidoInseto = new THREE.MeshBasicMaterial({ color: 0x84cc16 });

    this.posParticulas = new Float32Array(this.maxParticulas * 3);
    this.corParticulas = new Float32Array(this.maxParticulas * 3);
    this.velParticulas = new Float32Array(this.maxParticulas * 3);
    this.vidaParticulas = new Float32Array(this.maxParticulas);
    for (let i = 0; i < this.maxParticulas; i++) {
      this.posParticulas[i * 3 + 1] = -9999;
    }

    this.geoParticulas = new THREE.BufferGeometry();
    this.geoParticulas.setAttribute('position', new THREE.BufferAttribute(this.posParticulas, 3));
    this.geoParticulas.setAttribute('color', new THREE.BufferAttribute(this.corParticulas, 3));

    this.matParticulas = new THREE.PointsMaterial({
      size: 0.16,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.pontosParticulas = new THREE.Points(this.geoParticulas, this.matParticulas);
    this.pontosParticulas.frustumCulled = false;
    this.grupo.add(this.pontosParticulas);
  }

  dispararFlecha(
    origem: THREE.Vector3,
    direcao: THREE.Vector3,
    velocidade: number,
    dano: number,
    comFerro: boolean,
    perfuracoes = 0,
  ): void {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(this.geoHaste, this.matMadeira));
    g.add(new THREE.Mesh(comFerro ? this.geoPontaFerro : this.geoPontaMadeira, comFerro ? this.matFerro : this.matMadeira));
    for (let k = 0; k < 3; k++) {
      const p = new THREE.Mesh(this.geoPena, this.matPena);
      p.rotation.z = (k * Math.PI * 2) / 3;
      g.add(p);
    }

    const dirNorm = direcao.clone().normalize();
    const pos = origem.clone().addScaledVector(dirNorm, 0.55);
    g.position.copy(pos);
    g.quaternion.setFromUnitVectors(EIXO_FRENTE, dirNorm);
    this.grupo.add(g);

    this.flechas.push({
      grupo: g,
      pos,
      posAnt: pos.clone(),
      vel: dirNorm.multiplyScalar(velocidade),
      dano,
      tempoVida: 0,
      perfuracoesRestantes: Math.max(0, Math.floor(perfuracoes)),
      atingidosUids: [],
    });
  }

  removerFlecha(idx: number): void {
    const f = this.flechas[idx];
    this.grupo.remove(f.grupo);
    this.flechas.splice(idx, 1);
  }

  dispararMagia(
    origem: THREE.Vector3,
    direcao: THREE.Vector3,
    velocidade: number,
    dano: number,
    origemNome = 'Necromante',
  ): void {
    const dirNorm = direcao.clone().normalize();
    this.dispararProjetilMonstro({
      tipo: 'energia_roxa',
      origem,
      velocidadeVec: dirNorm.multiplyScalar(velocidade),
      dano,
      origemNome,
    });
  }

  dispararProjetilMonstro(opts: {
    tipo: TipoProjetilMonstro;
    origem: THREE.Vector3;
    velocidadeVec: THREE.Vector3;
    dano: number;
    origemNome: string;
  }): void {
    const { tipo, origem, velocidadeVec, dano, origemNome } = opts;
    let geo: THREE.BufferGeometry = this.geoOrbeMagia;
    let mat: THREE.Material = this.matOrbeMagia;
    let gravidade = 0;
    let raioAcerto = 0.78;
    let corImpacto = 0xc084fc;

    if (tipo === 'pedra_troll') {
      geo = this.geoPedraTroll;
      mat = this.matPedraTroll;
      gravidade = 11.5;
      raioAcerto = 0.96;
      corImpacto = 0x9ca3af;
    } else if (tipo === 'espinho_cacto') {
      geo = this.geoEspinhoCacto;
      mat = this.matEspinhoCacto;
      gravidade = 1.6;
      raioAcerto = 0.72;
      corImpacto = 0xecdfa8;
    } else if (tipo === 'acido_inseto') {
      geo = this.geoAcidoInseto;
      mat = this.matAcidoInseto;
      gravidade = 5.5;
      raioAcerto = 0.76;
      corImpacto = 0x84cc16;
    }

    const mesh = new THREE.Mesh(geo, mat);
    const pos = origem.clone();
    mesh.position.copy(pos);
    if (tipo === 'espinho_cacto' && velocidadeVec.lengthSq() > 1e-4) {
      mesh.quaternion.setFromUnitVectors(EIXO_FRENTE, velocidadeVec.clone().normalize());
    }
    this.grupo.add(mesh);
    this.magias.push({
      mesh,
      tipo,
      origemNome,
      pos,
      posAnt: pos.clone(),
      vel: velocidadeVec.clone(),
      gravidade,
      dano,
      raioAcerto,
      corImpacto,
      tempoVida: 0,
    });
  }

  removerMagia(idx: number): void {
    const m = this.magias[idx];
    this.grupo.remove(m.mesh);
    this.magias.splice(idx, 1);
  }

  orientarFlecha(f: DadosProjetilFlecha): void {
    const len = f.vel.length();
    if (len > 1e-4) {
      f.grupo.quaternion.setFromUnitVectors(EIXO_FRENTE, f.vel.clone().multiplyScalar(1 / len));
    }
    f.grupo.position.copy(f.pos);
  }

  orientarProjetilMonstro(m: DadosProjetilMagia, dt: number): void {
    m.mesh.position.copy(m.pos);
    if (m.tipo === 'espinho_cacto') {
      const len = m.vel.length();
      if (len > 1e-4) {
        m.mesh.quaternion.setFromUnitVectors(EIXO_FRENTE, m.vel.clone().multiplyScalar(1 / len));
      }
    } else if (m.tipo === 'pedra_troll') {
      m.mesh.rotation.y += dt * 6.5;
      m.mesh.rotation.x += dt * 8.0;
    } else {
      m.mesh.rotation.y += dt * 7.5;
      m.mesh.rotation.x += dt * 5.0;
    }
  }

  emitirImpacto(x: number, y: number, z: number, corHex: number, quantidade = 10): void {
    const cor = new THREE.Color(corHex);
    for (let i = 0; i < quantidade; i++) {
      const idx = this.proxParticula;
      this.proxParticula = (this.proxParticula + 1) % this.maxParticulas;
      const k = idx * 3;
      this.posParticulas[k] = x + (Math.random() - 0.5) * 0.25;
      this.posParticulas[k + 1] = y + (Math.random() - 0.5) * 0.25;
      this.posParticulas[k + 2] = z + (Math.random() - 0.5) * 0.25;

      const ang = Math.random() * Math.PI * 2;
      const velH = 1.4 + Math.random() * 2.8;
      this.velParticulas[k] = Math.cos(ang) * velH;
      this.velParticulas[k + 1] = 1.6 + Math.random() * 2.6;
      this.velParticulas[k + 2] = Math.sin(ang) * velH;

      this.corParticulas[k] = cor.r;
      this.corParticulas[k + 1] = cor.g;
      this.corParticulas[k + 2] = cor.b;
      this.vidaParticulas[idx] = 0.28 + Math.random() * 0.22;
    }
    (this.geoParticulas.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geoParticulas.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  emitirExplosao(x: number, y: number, z: number, escala = 1): void {
    const paleta = [0xfff3b0, 0xfbbf24, 0xf97316, 0xef4444, 0xe5e7eb];
    const qtd = 28;
    const fEsc = Math.max(0.75, Math.min(2.0, escala));
    for (let i = 0; i < qtd; i++) {
      const idx = this.proxParticula;
      this.proxParticula = (this.proxParticula + 1) % this.maxParticulas;
      const k = idx * 3;
      const corHex = paleta[i % paleta.length];
      const cor = new THREE.Color(corHex);

      this.posParticulas[k] = x + (Math.random() - 0.5) * 0.45 * fEsc;
      this.posParticulas[k + 1] = y + (0.15 + Math.random() * 0.35) * fEsc;
      this.posParticulas[k + 2] = z + (Math.random() - 0.5) * 0.45 * fEsc;

      const ang = Math.random() * Math.PI * 2;
      const velH = (2.0 + Math.random() * 4.4) * Math.sqrt(fEsc);
      this.velParticulas[k] = Math.cos(ang) * velH;
      this.velParticulas[k + 1] = (2.2 + Math.random() * 4.2) * Math.sqrt(fEsc);
      this.velParticulas[k + 2] = Math.sin(ang) * velH;

      this.corParticulas[k] = cor.r;
      this.corParticulas[k + 1] = cor.g;
      this.corParticulas[k + 2] = cor.b;
      this.vidaParticulas[idx] = 0.45 + Math.random() * 0.4;
    }
    (this.geoParticulas.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geoParticulas.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  atualizarParticulas(dt: number): void {
    let mudou = false;
    for (let i = 0; i < this.maxParticulas; i++) {
      if (this.vidaParticulas[i] <= 0) continue;
      mudou = true;
      this.vidaParticulas[i] -= dt;
      const k = i * 3;
      if (this.vidaParticulas[i] <= 0) {
        this.posParticulas[k + 1] = -9999;
        continue;
      }
      this.velParticulas[k + 1] -= 9.5 * dt;
      this.posParticulas[k] += this.velParticulas[k] * dt;
      this.posParticulas[k + 1] += this.velParticulas[k + 1] * dt;
      this.posParticulas[k + 2] += this.velParticulas[k + 2] * dt;
    }
    if (mudou) {
      (this.geoParticulas.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  limpar(): void {
    for (let i = this.flechas.length - 1; i >= 0; i--) {
      this.grupo.remove(this.flechas[i].grupo);
    }
    this.flechas.length = 0;
    for (let i = this.magias.length - 1; i >= 0; i--) {
      this.grupo.remove(this.magias[i].mesh);
    }
    this.magias.length = 0;
    for (let i = 0; i < this.maxParticulas; i++) {
      this.vidaParticulas[i] = 0;
      this.posParticulas[i * 3 + 1] = -9999;
    }
    (this.geoParticulas.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.limpar();
    this.geoHaste.dispose();
    this.geoPontaFerro.dispose();
    this.geoPontaMadeira.dispose();
    this.geoPena.dispose();
    this.geoOrbeMagia.dispose();
    this.geoPedraTroll.dispose();
    this.geoEspinhoCacto.dispose();
    this.geoAcidoInseto.dispose();
    this.matMadeira.dispose();
    this.matFerro.dispose();
    this.matPena.dispose();
    this.matOrbeMagia.dispose();
    this.matPedraTroll.dispose();
    this.matEspinhoCacto.dispose();
    this.matAcidoInseto.dispose();
    this.geoParticulas.dispose();
    this.matParticulas.dispose();
  }
}
