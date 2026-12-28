/**
 * Pool fixo de PointLights para o mundo 3D.
 * Mantém um número constante de luzes sempre visíveis na cena para que o Three.js
 * nunca recompile shaders ao ligar/desligar tochas, fogueiras ou vilas.
 */
import type * as THREE from 'three';

export const MAX_POINT_LIGHTS_MUNDO = 4;

export interface FonteLuzPool {
  x: number;
  y: number;
  z: number;
  cor: number;
  intensidade: number;
  distancia: number;
  decay: number;
}

/**
 * Seleciona até `pool.length` fontes mais relevantes (prioridade 0 opcional + mais próximas da câmera)
 * sem alocar novos arrays por frame.
 */
export function aplicarPoolPointLights(
  pool: THREE.PointLight[],
  fontes: FonteLuzPool[],
  numFontes: number,
  camX: number,
  camY: number,
  camZ: number,
  fontePrioritaria: FonteLuzPool | null,
): void {
  let slot = 0;

  if (fontePrioritaria && fontePrioritaria.intensidade > 0.01 && slot < pool.length) {
    const l = pool[slot++];
    l.position.set(fontePrioritaria.x, fontePrioritaria.y, fontePrioritaria.z);
    l.color.setHex(fontePrioritaria.cor);
    l.intensity = fontePrioritaria.intensidade;
    l.distance = fontePrioritaria.distancia;
    l.decay = fontePrioritaria.decay;
  }

  // Seleção gulosa sem alocação para os slots restantes (no máximo 4 iterações)
  let maskUsada = 0;
  while (slot < pool.length) {
    let melhorIdx = -1;
    let melhorDistSq = Infinity;
    for (let i = 0; i < numFontes; i++) {
      if (i < 31 && (maskUsada & (1 << i)) !== 0) continue;
      const f = fontes[i];
      if (f.intensidade <= 0.01) continue;
      const dx = f.x - camX;
      const dy = f.y - camY;
      const dz = f.z - camZ;
      const dSq = dx * dx + dy * dy + dz * dz;
      const maxAlcSq = (f.distancia + 28) * (f.distancia + 28);
      if (dSq > maxAlcSq) continue;
      if (dSq < melhorDistSq) {
        melhorDistSq = dSq;
        melhorIdx = i;
      }
    }
    if (melhorIdx < 0) break;
    if (melhorIdx < 31) maskUsada |= 1 << melhorIdx;
    const f = fontes[melhorIdx];
    const l = pool[slot++];
    l.position.set(f.x, f.y, f.z);
    l.color.setHex(f.cor);
    l.intensity = f.intensidade;
    l.distance = f.distancia;
    l.decay = f.decay;
  }

  // Zera intensidade dos slots não usados mantendo visible = true (evita recompilação de shader)
  while (slot < pool.length) {
    pool[slot++].intensity = 0;
  }
}
