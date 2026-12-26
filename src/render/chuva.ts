/**
 * Sistema de chuva localizada na GPU (THREE.Points para cortinas distantes) +
 * chuveiro 3D em primeira pessoa (THREE.LineSegments com gotas alongadas)
 * centrado dinamicamente ao redor do jogador sempre que ele está próximo ou
 * dentro de uma zona de chuva ativa.
 *
 * Nuvens de tempestade: malhas 3D poligonais facetadas (low-poly), escuras e
 * semitranslúcidas, posicionadas bem acima do terreno. A cortina de chuva nasce
 * exatamente na base inferior dessas nuvens.
 */

import * as THREE from 'three';
import { mulberry32 } from '../gen/ruido';
import { MAX_ZONAS_CHUVA, type ZonaChuva } from '../jogo/mundoAtivo';
import { ELEV_MAX_META } from '../tipos';

const NUM_GOTAS_LOCAIS = 420;
const RAIO_CHUVA_LOCAL = 22;
const ALTURA_CHUVA_LOCAL = 26;
const ALTURA_SOBRE_TERRENO_NUVEM = 34;

function criarGeometriaBlocoNuvemPoligonal(): THREE.BufferGeometry {
  const base = new THREE.IcosahedronGeometry(1.0, 0);
  const pos = base.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // Achata a base para formar nuvens de chuva pesadas com topo facetado
    if (y < 0) {
      y *= 0.32;
    } else {
      y *= 0.78;
    }
    const leve = 0.92 + 0.14 * Math.sin(x * 3.1 + z * 2.7);
    x *= leve;
    z *= leve;
    pos.setXYZ(i, x, y, z);
  }
  const facetada = base.index ? base.toNonIndexed() : base;
  if (facetada !== base) base.dispose();
  facetada.computeVertexNormals();
  return facetada;
}

export class SistemaChuva {
  readonly pontos: THREE.Points;
  readonly linhas: THREE.LineSegments;
  readonly nuvens: THREE.Group;
  private readonly material: THREE.ShaderMaterial;
  private readonly geometria: THREE.BufferGeometry;
  private readonly geoLinhas: THREE.BufferGeometry;
  private readonly matLinhas: THREE.LineBasicMaterial;
  private readonly posLinhas: Float32Array;
  private readonly sementesLocais: Float32Array;
  private readonly vecZonas: THREE.Vector4[];
  private readonly altNuvemZonas: number[];
  private readonly gruposNuvemZona: THREE.Group[] = [];
  private readonly geoBlocoNuvem: THREE.BufferGeometry;
  private readonly matNuvemEscura: THREE.MeshLambertMaterial;
  private readonly matNuvemMedia: THREE.MeshLambertMaterial;
  private tamanhoMapaAtual: number;
  private mapaMetaAtual: THREE.DataTexture;
  private numZonas = 0;

  constructor(tamanhoMapa: number, mapaMeta: THREE.DataTexture, quantidade = 1000) {
    this.tamanhoMapaAtual = tamanhoMapa;
    this.mapaMetaAtual = mapaMeta;

    const rng = mulberry32(918273);
    const pos = new Float32Array(quantidade * 3);
    const seeds = new Float32Array(quantidade * 4);

    for (let i = 0; i < quantidade; i++) {
      pos[i * 3] = Math.sqrt(rng());
      pos[i * 3 + 1] = rng();
      pos[i * 3 + 2] = rng() * Math.PI * 2;

      seeds[i * 4] = rng() * Math.PI * 2;
      seeds[i * 4 + 1] = 0.85 + rng() * 0.45;
      seeds[i * 4 + 2] = i % MAX_ZONAS_CHUVA;
      seeds[i * 4 + 3] = 0.8 + rng() * 0.55;
    }

    this.vecZonas = Array.from({ length: MAX_ZONAS_CHUVA }, () => new THREE.Vector4(0, 0, 0, 0));
    this.altNuvemZonas = Array.from({ length: MAX_ZONAS_CHUVA }, () => ALTURA_SOBRE_TERRENO_NUVEM + 4);

    this.geometria = new THREE.BufferGeometry();
    this.geometria.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.geometria.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTempo: { value: 0 },
        uVento: { value: new THREE.Vector2(1, 0.5) },
        uTamanhoMapa: { value: tamanhoMapa },
        uElevMax: { value: ELEV_MAX_META },
        uMapaMeta: { value: mapaMeta },
        uPixelRatio: { value: 1 },
        uZoom: { value: 1 },
        uNumZonas: { value: 0 },
        uZonas: { value: this.vecZonas },
        uAltNuvem: { value: this.altNuvemZonas },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uTempo;
        uniform vec2 uVento;
        uniform float uTamanhoMapa;
        uniform float uElevMax;
        uniform sampler2D uMapaMeta;
        uniform float uPixelRatio;
        uniform float uZoom;
        uniform float uNumZonas;
        uniform vec4 uZonas[2];
        uniform float uAltNuvem[2];

        varying float vAlpha;
        varying float vAng;
        varying vec3 vCor;

        vec3 srgbParaLinear(vec3 c) {
          return pow(max(c, vec3(0.0)), vec3(2.2));
        }

        void main() {
          if (uNumZonas < 0.5) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vAlpha = 0.0;
            return;
          }

          int zi = int(mod(aSeed.z, uNumZonas));
          vec4 zona = uZonas[0];
          float altNuvem = uAltNuvem[0];
          if (zi == 1) { zona = uZonas[1]; altNuvem = uAltNuvem[1]; }

          if (zona.z <= 0.5 || zona.w <= 0.01) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vAlpha = 0.0;
            return;
          }

          float raio = zona.z;
          float ang = position.z;
          float distDisk = position.x * raio * 0.94;
          float vel = aSeed.y;

          vec2 ventoNorm = normalize(uVento + vec2(0.001, 0.001));
          vec2 posBaseXZ = zona.xy + vec2(cos(ang), sin(ang)) * distDisk;

          vec2 uv = (posBaseXZ + uTamanhoMapa * 0.5) / uTamanhoMapa;
          float yChao = 1.0;
          if (uv.x >= 0.01 && uv.x <= 0.99 && uv.y >= 0.01 && uv.y <= 0.99) {
            vec4 meta = texture2D(uMapaMeta, uv);
            float aByte = floor(meta.a * 255.0 + 0.5);
            yChao = aByte > 0.5 ? ((aByte - 1.0) / 254.0) * uElevMax : 0.0;
          }

          // A chuva nasce exatamente sob a nuvem poligonal e cai até o solo
          float yTopo = max(yChao + 8.0, altNuvem + 0.4);
          float hMax = yTopo - (yChao + 0.15);
          float queda = mod(position.y * hMax - uTempo * 19.5 * vel + aSeed.x * 3.0, hMax);
          float fracAlt = queda / max(hMax, 0.1);
          float wy = yChao + 0.15 + queda;

          vec2 posXZ = posBaseXZ + ventoNorm * ((hMax - queda) * 0.06);

          float bordaDisk = smoothstep(raio, raio * 0.42, distDisk);
          float fadeVert = smoothstep(0.0, 0.10, fracAlt) * smoothstep(1.0, 0.88, fracAlt);
          float brilho = 0.92 + 0.08 * sin(uTempo * 4.5 + aSeed.x * 7.0 + aSeed.w * 11.0);

          vAlpha = bordaDisk * fadeVert * (0.20 + 0.18 * zona.w) * (0.85 + 0.15 * brilho);
          vAng = -0.10 + uVento.x * 0.08;
          vec3 cinzaBase = vec3(0.73, 0.74, 0.76) * brilho;
          vCor = srgbParaLinear(cinzaBase);

          gl_Position = projectionMatrix * modelViewMatrix * vec4(posXZ.x, wy, posXZ.y, 1.0);
          gl_PointSize = clamp(6.5 * uPixelRatio, 4.0, 10.5);
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        varying float vAng;
        varying vec3 vCor;

        void main() {
          if (vAlpha <= 0.005) discard;
          vec2 c = gl_PointCoord - 0.5;
          float cs = cos(vAng);
          float sn = sin(vAng);
          vec2 rc = vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs);
          float distX = abs(rc.x);
          float distY = abs(rc.y);
          if (distX > 0.16 || distY > 0.48) discard;
          float corteX = 1.0 - smoothstep(0.04, 0.16, distX);
          float corteY = 1.0 - smoothstep(0.18, 0.48, distY);
          float alpha = corteX * corteY * vAlpha;
          if (alpha <= 0.005) discard;
          gl_FragColor = vec4(vCor, alpha);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.pontos = new THREE.Points(this.geometria, this.material);
    this.pontos.frustumCulled = false;
    this.pontos.renderOrder = 8;
    this.pontos.visible = false;

    // Nuvens poligonais low-poly escuras e semitranslúcidas bem acima da chuva
    this.nuvens = new THREE.Group();
    this.nuvens.name = 'nuvens_chuva';
    this.geoBlocoNuvem = criarGeometriaBlocoNuvemPoligonal();
    this.matNuvemEscura = new THREE.MeshLambertMaterial({
      color: 0x1b2029,
      flatShading: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      fog: true,
    });
    this.matNuvemMedia = new THREE.MeshLambertMaterial({
      color: 0x2f3744,
      flatShading: true,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      fog: true,
    });

    const rngNuvem = mulberry32(771231);
    for (let zi = 0; zi < MAX_ZONAS_CHUVA; zi++) {
      const grupo = new THREE.Group();
      grupo.visible = false;
      // 7 blocos poligonais facetados formam um banco leve e orgânico sobre a zona
      const numBlocos = 7;
      for (let p = 0; p < numBlocos; p++) {
        const ehCentral = p === 0;
        const camadaSuperior = p >= 7;
        const mesh = new THREE.Mesh(
          this.geoBlocoNuvem,
          camadaSuperior ? this.matNuvemMedia : this.matNuvemEscura,
        );
        const ang = ehCentral
          ? 0
          : ((p - 1) / (numBlocos - 1)) * Math.PI * 2 + (rngNuvem() - 0.5) * 0.45;
        const fracR = ehCentral ? 0 : camadaSuperior ? 0.16 + rngNuvem() * 0.34 : 0.36 + rngNuvem() * 0.36;
        mesh.rotation.set(
          (rngNuvem() - 0.5) * 0.12,
          rngNuvem() * Math.PI * 2,
          (rngNuvem() - 0.5) * 0.12,
        );
        mesh.userData = {
          ang,
          fracR,
          escalaXZ: ehCentral ? 0.85 : camadaSuperior ? 0.48 + rngNuvem() * 0.24 : 0.52 + rngNuvem() * 0.28,
          escalaY: ehCentral ? 7.8 : camadaSuperior ? 6.5 + rngNuvem() * 3.8 : 4.2 + rngNuvem() * 2.8,
          altOff: ehCentral ? 2.6 : camadaSuperior ? 5.2 + rngNuvem() * 2.6 : 1.5 + rngNuvem() * 1.6,
        };
        mesh.renderOrder = camadaSuperior ? 7 : 6;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        grupo.add(mesh);
      }
      this.gruposNuvemZona.push(grupo);
      this.nuvens.add(grupo);
    }

    // Chuva 3D local com traços longos caindo ao redor do jogador (sempre visível em 1ª pessoa)
    const rngLocal = mulberry32(441987);
    this.posLinhas = new Float32Array(NUM_GOTAS_LOCAIS * 2 * 3);
    this.sementesLocais = new Float32Array(NUM_GOTAS_LOCAIS * 4);
    for (let i = 0; i < NUM_GOTAS_LOCAIS; i++) {
      this.sementesLocais[i * 4] = (rngLocal() * 2 - 1) * RAIO_CHUVA_LOCAL; // ox
      this.sementesLocais[i * 4 + 1] = rngLocal() * ALTURA_CHUVA_LOCAL;     // fase Y
      this.sementesLocais[i * 4 + 2] = (rngLocal() * 2 - 1) * RAIO_CHUVA_LOCAL; // oz
      this.sementesLocais[i * 4 + 3] = 0.85 + rngLocal() * 0.55;            // velocidade
    }
    this.geoLinhas = new THREE.BufferGeometry();
    this.geoLinhas.setAttribute('position', new THREE.BufferAttribute(this.posLinhas, 3));
    this.matLinhas = new THREE.LineBasicMaterial({
      color: 0xcbe4ff,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.linhas = new THREE.LineSegments(this.geoLinhas, this.matLinhas);
    this.linhas.frustumCulled = false;
    this.linhas.renderOrder = 9;
    this.linhas.visible = false;
  }

  private amostrarAlturaMaxZona(wx: number, wz: number, raio: number): number {
    const img = this.mapaMetaAtual?.image as { width?: number; height?: number; data?: ArrayLike<number> } | undefined;
    const data = img?.data;
    const w = img?.width ?? 0;
    const h = img?.height ?? 0;
    if (!data || w <= 0 || h <= 0) return 4;

    const tam = Math.max(1, this.tamanhoMapaAtual);
    let maxY = 1;
    const pontosAmostra: Array<[number, number]> = [[wx, wz]];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      pontosAmostra.push([wx + Math.cos(a) * raio * 0.65, wz + Math.sin(a) * raio * 0.65]);
    }
    for (const [px, pz] of pontosAmostra) {
      const u = (px + tam * 0.5) / tam;
      const v = (pz + tam * 0.5) / tam;
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      const ix = Math.min(w - 1, Math.max(0, Math.floor(u * w)));
      const iz = Math.min(h - 1, Math.max(0, Math.floor(v * h)));
      const aByte = data[(iz * w + ix) * 4 + 3] ?? 0;
      const elev = aByte > 0 ? ((aByte - 1) / 254) * ELEV_MAX_META : 0;
      if (elev > maxY) maxY = elev;
    }
    return maxY;
  }

  definirZonas(zonas: ZonaChuva[], tamanhoMapa: number): void {
    this.tamanhoMapaAtual = tamanhoMapa;
    const metade = tamanhoMapa * 0.5;
    const n = Math.min(MAX_ZONAS_CHUVA, zonas.length);
    this.numZonas = n;
    this.material.uniforms.uNumZonas.value = n;
    for (let i = 0; i < MAX_ZONAS_CHUVA; i++) {
      const grupo = this.gruposNuvemZona[i];
      if (i < n) {
        const z = zonas[i];
        const wx = z.x - metade + 0.5;
        const wz = z.y - metade + 0.5;
        this.vecZonas[i].set(wx, wz, z.raio, z.intensidade);
        grupo.visible = z.raio > 0.5 && z.intensidade > 0.01;

        const maxTerreno = this.amostrarAlturaMaxZona(wx, wz, z.raio);
        const altBase = Math.max(ALTURA_SOBRE_TERRENO_NUVEM + 4, maxTerreno + ALTURA_SOBRE_TERRENO_NUVEM);
        this.altNuvemZonas[i] = altBase;
        grupo.position.set(wx, altBase, wz);

        for (const child of grupo.children) {
          const mesh = child as THREE.Mesh;
          const ud = mesh.userData as {
            ang: number;
            fracR: number;
            escalaXZ: number;
            escalaY: number;
            altOff: number;
          };
          const dist = z.raio * ud.fracR;
          mesh.position.set(Math.cos(ud.ang) * dist, ud.altOff, Math.sin(ud.ang) * dist);
          const raioBloco = Math.max(6, z.raio * ud.escalaXZ);
          mesh.scale.set(raioBloco, ud.escalaY, raioBloco * (0.86 + 0.14 * Math.cos(ud.ang * 2)));
        }
      } else {
        this.vecZonas[i].set(0, 0, 0, 0);
        this.altNuvemZonas[i] = ALTURA_SOBRE_TERRENO_NUVEM + 4;
        grupo.visible = false;
      }
    }
  }

  atualizarMapa(tamanhoMapa: number, mapaMeta: THREE.DataTexture): void {
    this.tamanhoMapaAtual = tamanhoMapa;
    this.mapaMetaAtual = mapaMeta;
    this.material.uniforms.uTamanhoMapa.value = tamanhoMapa;
    this.material.uniforms.uMapaMeta.value = mapaMeta;
  }

  atualizar(
    tempo: number,
    ventoX: number,
    ventoZ: number,
    zoom: number,
    pixelRatio: number,
    visivel: boolean,
    centroX = 0,
    centroY = 2,
    centroZ = 0,
    intensidadeLocal = 0,
  ): void {
    const temZonas = visivel && this.numZonas > 0;
    this.pontos.visible = temZonas;
    this.nuvens.visible = temZonas;
    if (temZonas) {
      const u = this.material.uniforms;
      u.uTempo.value = tempo;
      u.uVento.value.set(ventoX, ventoZ);
      u.uZoom.value = zoom;
      u.uPixelRatio.value = pixelRatio;

      for (let zi = 0; zi < this.numZonas; zi++) {
        const z = this.vecZonas[zi];
        const grupo = this.gruposNuvemZona[zi];
        if (!grupo || z.z <= 0.5 || z.w <= 0.01) continue;
        grupo.visible = true;
        const driftX = Math.sin(tempo * 0.08 + zi * 2.1) * Math.min(2.4, z.z * 0.06) + ventoX * 0.4;
        const driftZ = Math.cos(tempo * 0.065 + zi * 1.7) * Math.min(2.4, z.z * 0.06) + ventoZ * 0.4;
        const altBase = this.altNuvemZonas[zi] + Math.sin(tempo * 0.3 + zi) * 0.45;
        grupo.position.set(z.x + driftX, altBase, z.y + driftZ);
      }
    }

    // Verifica se o jogador está dentro ou muito próximo de alguma zona de chuva
    let intensidade = intensidadeLocal;
    let altTopoLocal = centroY + ALTURA_CHUVA_LOCAL;
    if (this.numZonas > 0) {
      for (let zi = 0; zi < this.numZonas; zi++) {
        const z = this.vecZonas[zi];
        if (z.z <= 0.5 || z.w <= 0.01) continue;
        const d = Math.hypot(centroX - z.x, centroZ - z.y);
        if (d < z.z + 10) {
          const fator = Math.max(0, Math.min(1, (z.z + 10 - d) / (z.z * 0.35 + 10)));
          if (intensidadeLocal <= 0.01) {
            intensidade = Math.max(intensidade, fator * z.w);
          }
          altTopoLocal = Math.min(altTopoLocal, this.altNuvemZonas[zi] + 0.4);
        }
      }
    }

    const mostrarLocal = visivel && intensidade > 0.02;
    this.linhas.visible = mostrarLocal;
    if (!mostrarLocal) return;

    this.matLinhas.opacity = Math.min(0.75, 0.28 + intensidade * 0.48);
    const velBase = 18.5;
    const compGota = 0.65 + intensidade * 0.45;
    const inclX = ventoX * 0.14;
    const inclZ = ventoZ * 0.14;
    const span = RAIO_CHUVA_LOCAL * 2;
    const yBase = Math.max(-2, centroY - 4.0);
    const hLocal = Math.max(6.0, Math.min(ALTURA_CHUVA_LOCAL, altTopoLocal - yBase));
    const ativas = Math.max(120, Math.floor(NUM_GOTAS_LOCAIS * (0.35 + 0.65 * intensidade)));

    for (let i = 0; i < NUM_GOTAS_LOCAIS; i++) {
      const pIdx = i * 6;
      if (i >= ativas) {
        this.posLinhas[pIdx] = 0;
        this.posLinhas[pIdx + 1] = -999;
        this.posLinhas[pIdx + 2] = 0;
        this.posLinhas[pIdx + 3] = 0;
        this.posLinhas[pIdx + 4] = -999;
        this.posLinhas[pIdx + 5] = 0;
        continue;
      }
      const ox = this.sementesLocais[i * 4];
      const faseY = this.sementesLocais[i * 4 + 1];
      const oz = this.sementesLocais[i * 4 + 2];
      const vel = this.sementesLocais[i * 4 + 3];

      const queda = ((faseY - tempo * velBase * vel) % hLocal + hLocal) % hLocal;
      const wx = centroX + ((((ox + ventoX * tempo * 1.6) % span) + span + RAIO_CHUVA_LOCAL) % span) - RAIO_CHUVA_LOCAL;
      const wz = centroZ + ((((oz + ventoZ * tempo * 1.6) % span) + span + RAIO_CHUVA_LOCAL) % span) - RAIO_CHUVA_LOCAL;
      const wy = yBase + queda;

      this.posLinhas[pIdx] = wx;
      this.posLinhas[pIdx + 1] = wy;
      this.posLinhas[pIdx + 2] = wz;
      this.posLinhas[pIdx + 3] = wx + inclX;
      this.posLinhas[pIdx + 4] = Math.min(altTopoLocal, wy + compGota);
      this.posLinhas[pIdx + 5] = wz + inclZ;
    }

    (this.geoLinhas.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.geometria.dispose();
    this.material.dispose();
    this.geoLinhas.dispose();
    this.matLinhas.dispose();
    this.geoBlocoNuvem.dispose();
    this.matNuvemEscura.dispose();
    this.matNuvemMedia.dispose();
  }
}
