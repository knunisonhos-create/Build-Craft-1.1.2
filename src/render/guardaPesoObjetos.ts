/**
 * Guarda de peso para novos objetos 3D colocados ou criados no mundo.
 * Bloqueia automaticamente a criação de objetos pesados demais (muitas peças soltas
 * ou triângulos em excesso) sem serem agrupados/mesclados antes.
 */

import * as THREE from 'three';

export const LIMITE_PECAS_POR_OBJETO = 12;
export const LIMITE_TRIANGULOS_POR_OBJETO = 4000;

export interface MedidaPesoObjeto3D {
  pecas: number;
  triangulos: number;
}

export interface ResultadoGuardaPeso {
  permitido: boolean;
  medida: MedidaPesoObjeto3D;
  motivo?: string;
}

/** Mede quantas peças (meshes) e triângulos existem em um objeto 3D. */
export function medirPesoObjeto3D(obj: THREE.Object3D): MedidaPesoObjeto3D {
  let pecas = 0;
  let triangulos = 0;
  obj.traverse((filho) => {
    if (!(filho instanceof THREE.Mesh)) return;
    if (filho.material instanceof THREE.MeshBasicMaterial && !filho.material.visible) return;
    if (filho.material instanceof THREE.MeshBasicMaterial && filho.material.colorWrite === false) return;
    pecas++;
    const geo = filho.geometry;
    if (!geo) return;
    const count = geo.index ? geo.index.count : geo.getAttribute('position')?.count ?? 0;
    const mult = filho instanceof THREE.InstancedMesh ? Math.max(1, filho.count) : 1;
    triangulos += Math.floor(count / 3) * mult;
  });
  return { pecas, triangulos };
}

/** Valida se um objeto 3D respeita o limite seguro de peças e triângulos. */
export function validarPesoObjeto3D(
  obj: THREE.Object3D,
  nomeObjeto: string,
  limites?: { maxPecas?: number; maxTriangulos?: number },
): ResultadoGuardaPeso {
  const maxPecas = limites?.maxPecas ?? LIMITE_PECAS_POR_OBJETO;
  const maxTriangulos = limites?.maxTriangulos ?? LIMITE_TRIANGULOS_POR_OBJETO;
  const medida = medirPesoObjeto3D(obj);

  if (medida.pecas > maxPecas) {
    return {
      permitido: false,
      medida,
      motivo: `"${nomeObjeto}" excede o limite de peças soltas (${medida.pecas} > ${maxPecas}). Mescle as peças antes de adicionar ao mundo.`,
    };
  }
  if (medida.triangulos > maxTriangulos) {
    return {
      permitido: false,
      medida,
      motivo: `"${nomeObjeto}" excede o limite de triângulos (${medida.triangulos} > ${maxTriangulos}). Simplifique o modelo antes de adicionar ao mundo.`,
    };
  }
  return { permitido: true, medida };
}

const avisosEmitidos = new Set<string>();

/**
 * Regra ativa de bloqueio: impede objetos fora do limite de entrarem em produção
 * (recusa o registro retornando `false` e emite aviso único no console de dev).
 */
export function bloquearSeObjetoPesado(
  obj: THREE.Object3D,
  nomeObjeto: string,
  limites?: { maxPecas?: number; maxTriangulos?: number },
): boolean {
  const res = validarPesoObjeto3D(obj, nomeObjeto, limites);
  if (res.permitido) return false;
  if (!avisosEmitidos.has(nomeObjeto)) {
    avisosEmitidos.add(nomeObjeto);
    console.error(`[GuardaPesoObjetos] Criação bloqueada: ${res.motivo}`);
  }
  return true;
}
