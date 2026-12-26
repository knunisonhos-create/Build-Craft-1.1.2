/**
 * Regras oficiais de orçamento de polígonos (triângulos) do jogo.
 *
 * Arquivo de consulta rápida e validação automática (veja `regrasPoligonos.test.ts`).
 *
 * REGRA PRINCIPAL:
 * - Nenhum inimigo, animal ou criatura pode ultrapassar **6.000 triângulos**
 *   individualmente (`tris <= 6000`).
 * - Nenhuma espécie pode ultrapassar **6.000 triângulos somados em cena**
 *   considerando seu limite simultâneo (`tris * maxAtivos <= 6000`).
 */

import type * as THREE from 'three';

/** Máximo de triângulos permitido para um único modelo de inimigo ou animal. */
export const LIMITE_POLIGONOS_CRIATURA_INDIVIDUAL = 6000;

/**
 * Máximo de triângulos permitido somando todas as instâncias ativas (`maxAtivos`)
 * de uma mesma espécie de inimigo ou animal em cena.
 */
export const LIMITE_POLIGONOS_CRIATURA_EM_CENA = 6000;

export interface RelatorioPoligonosCriatura {
  id: string;
  triangulosPorModelo: number;
  malhasPorModelo: number;
  maxAtivos: number;
  triangulosMaxEmCena: number;
  limiteIndividual: number;
  limiteEmCena: number;
  aprovado: boolean;
  motivo?: string;
}

/** Conta triângulos e malhas (`Mesh`) em qualquer `Object3D` do Three.js. */
export function contarTriangulosObjeto3D(raiz: THREE.Object3D): {
  triangulos: number;
  malhas: number;
} {
  let triangulos = 0;
  let malhas = 0;
  raiz.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    malhas += 1;
    const geo = mesh.geometry;
    if (geo.index) {
      triangulos += geo.index.count / 3;
    } else {
      const pos = geo.attributes?.position;
      if (pos) triangulos += pos.count / 3;
    }
  });
  return {
    triangulos: Math.round(triangulos),
    malhas,
  };
}

/**
 * Valida se uma criatura respeita o limite de 6.000 polígonos
 * (tanto individualmente quanto multiplicado por `maxAtivos`).
 */
export function validarOrcamentoPoligonosCriatura(
  id: string,
  raiz: THREE.Object3D,
  maxAtivos: number,
): RelatorioPoligonosCriatura {
  const { triangulos, malhas } = contarTriangulosObjeto3D(raiz);
  const triangulosMaxEmCena = triangulos * Math.max(1, maxAtivos);
  const motivos: string[] = [];

  if (triangulos > LIMITE_POLIGONOS_CRIATURA_INDIVIDUAL) {
    motivos.push(
      `modelo individual com ${triangulos} triângulos (máx. ${LIMITE_POLIGONOS_CRIATURA_INDIVIDUAL})`,
    );
  }
  if (triangulosMaxEmCena > LIMITE_POLIGONOS_CRIATURA_EM_CENA) {
    motivos.push(
      `total em cena com ${triangulosMaxEmCena} triângulos (${triangulos} × ${maxAtivos} ativos, máx. ${LIMITE_POLIGONOS_CRIATURA_EM_CENA})`,
    );
  }

  return {
    id,
    triangulosPorModelo: triangulos,
    malhasPorModelo: malhas,
    maxAtivos,
    triangulosMaxEmCena,
    limiteIndividual: LIMITE_POLIGONOS_CRIATURA_INDIVIDUAL,
    limiteEmCena: LIMITE_POLIGONOS_CRIATURA_EM_CENA,
    aprovado: motivos.length === 0,
    motivo: motivos.length > 0 ? motivos.join('; ') : undefined,
  };
}
