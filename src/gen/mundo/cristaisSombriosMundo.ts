/**
 * Planejamento macro determinístico dos Cristais Sombrios do mundo.
 *
 * Regras rígidas:
 * - No máximo 10 Cristais Sombrios por bioma (`MAX_CRISTAIS_SOMBRIOS_POR_BIOMA = 10`).
 * - No máximo 70 Cristais Sombrios no mundo inteiro (`MAX_CRISTAIS_SOMBRIOS_MUNDO = 70`).
 * - Nem todo bioma possui Cristais Sombrios: biomas sombrios (`montanha_roxa`,
 *   `terras_vulcanicas`, `pantano`, `manguezal`) concentram a maioria; apenas uma
 *   fração determinística dos demais biomas recebe poucos cristais, deixando os outros com 0.
 *
 * Roda em poucos milissegundos uma única vez de forma preguiçosa por contexto de mundo,
 * mantendo consulta O(1) por chunk durante o streaming/worker.
 */

import { LISTA_BIOMAS } from '../../dados/biomas';
import {
  MUNDO_MAX_X,
  MUNDO_MAX_Z,
  MUNDO_MIN_X,
  MUNDO_MIN_Z,
  TAMANHO_CHUNK,
  type CristalSombrioPlanejado,
  type ParametrosGeracao,
} from '../../tipos';
import { hash2D } from '../ruido';
import { avaliarBiomaAncoras, type ContextoRuidoBiomas } from './biomasIlha';
import { avaliarCampoRio, type ContextoCampoRios } from './campoRios';
import { avaliarEnvelopeNoPonto, type ContextoRuidoEnvelope } from './envelope';
import { avaliarIlhasNoPonto, type ContextoRuidoIlhas } from './ilhas';
import type { CacheMacroCelulas } from './macrocelulas';

export const ESPACAMENTO_CRISTAL_SOMBRIO = 36;
export const MAX_CRISTAIS_SOMBRIOS_POR_BIOMA = 10;
export const MAX_CRISTAIS_SOMBRIOS_MUNDO = 70;

export interface ContextoPlanejamentoCristais {
  seedNum: number;
  cacheMacro: CacheMacroCelulas;
  ctxIlhas: ContextoRuidoIlhas;
  ctxBiomas: ContextoRuidoBiomas;
  ctxEnvelope: ContextoRuidoEnvelope;
  ctxCampoRios: ContextoCampoRios;
}

export interface PlanoCristaisSombriosMundo {
  /** Lista completa de âncoras planejadas (sempre <= 70 no mundo e <= 10 por bioma). */
  lista: ReadonlyArray<CristalSombrioPlanejado>;
  /** Quantidade planejada indexada por `biomaIdx`. */
  contagemPorBioma: ReadonlyArray<number>;
  /** Consulta O(1) por chunk `${chX},${chZ}`. */
  porChunk: ReadonlyMap<string, ReadonlyArray<CristalSombrioPlanejado>>;
}

/** Biomas sombrios onde o Cristal Sombrio aparece com maior frequência. */
export function ehBiomaSombrioCristal(bIdx: number): boolean {
  // 5: pantano, 7: montanha_roxa, 11: manguezal, 22: terras_vulcanicas
  return bIdx === 5 || bIdx === 7 || bIdx === 11 || bIdx === 22;
}

/**
 * Índice relativo de raridade por bioma (usado como peso de seleção e referência em testes).
 * A quantidade real no mundo é estritamente limitada a <= 10 por bioma e <= 70 no total.
 */
export function chanceCristalSombrioNoBioma(bIdx: number): number {
  if (bIdx === 7 || bIdx === 22) return 0.012; // montanha_roxa e terras_vulcanicas
  if (bIdx === 5) return 0.0085; // pantano
  if (bIdx === 11) return 0.0065; // manguezal
  if (bIdx === 8 || bIdx === 24) return 0; // costa_dunas e dunas_deserto nunca geram
  return 0.0012;
}

/**
 * Define a cota máxima determinística de cada bioma para esta seed:
 * - Cada bioma recebe entre 0 e `MAX_CRISTAIS_SOMBRIOS_POR_BIOMA` (10).
 * - Costa e Dunas + ~10–12 outros biomas recebem 0 ("nem todo bioma deve ter").
 * - A soma global das cotas não passa de `MAX_CRISTAIS_SOMBRIOS_MUNDO` (70).
 */
export function calcularCotasCristaisPorBioma(seedNum: number): number[] {
  const cotas = new Array<number>(LISTA_BIOMAS.length).fill(0);

  // 1. Biomas sombrios prioritários (sempre elegíveis, até 10 cada)
  cotas[7] = Math.min(MAX_CRISTAIS_SOMBRIOS_POR_BIOMA, 8 + Math.floor(hash2D(7, 1, seedNum ^ 0x3b1f) * 3)); // 8..10
  cotas[22] = Math.min(MAX_CRISTAIS_SOMBRIOS_POR_BIOMA, 8 + Math.floor(hash2D(22, 1, seedNum ^ 0x3b1f) * 3)); // 8..10
  cotas[5] = Math.min(MAX_CRISTAIS_SOMBRIOS_POR_BIOMA, 6 + Math.floor(hash2D(5, 1, seedNum ^ 0x3b1f) * 4)); // 6..9
  cotas[11] = Math.min(MAX_CRISTAIS_SOMBRIOS_POR_BIOMA, 5 + Math.floor(hash2D(11, 1, seedNum ^ 0x3b1f) * 4)); // 5..8

  const somaSombrios = cotas[7] + cotas[22] + cotas[5] + cotas[11];

  // 2. Entre os 18 demais biomas (excluindo costa_dunas=8), escolhe apenas 6..8 por seed
  // para que pelo menos metade dos biomas não possua Cristais Sombrios.
  const afinidade: Record<number, number> = {
    21: 0.55, // pico_alpino
    23: 0.48, // floresta_sombria
    14: 0.45, // floresta_nevada
    6: 0.42, // taiga
    17: 0.42, // canion_vermelho
    16: 0.36, // chapada
    12: 0.35, // tundra
    13: 0.32, // geleira
    18: 0.30, // deserto_salgado
    3: 0.28, // deserto
    15: 0.26, // estepe
    9: 0.24, // floresta_outonal
    2: 0.20, // savana
    1: 0.18, // floresta_tropical
    10: 0.16, // floresta_bambu
    0: 0.14, // floresta_temperada
    4: 0.12, // planicie
    19: 0.10, // oasis_tropical
    20: 0.08, // pradaria_florida
  };

  const candidatosNaoSombrios: Array<{ bIdx: number; score: number }> = [];
  for (let bIdx = 0; bIdx < LISTA_BIOMAS.length; bIdx++) {
    if (ehBiomaSombrioCristal(bIdx) || bIdx === 8 || bIdx === 24) continue;
    const base = afinidade[bIdx] ?? 0.15;
    const jitter = hash2D(bIdx, 19, seedNum ^ 0x6d4a21);
    candidatosNaoSombrios.push({ bIdx, score: base + jitter * 0.75 });
  }
  candidatosNaoSombrios.sort((a, b) => b.score - a.score);

  const qtdBiomasExtras = 6 + Math.floor(hash2D(3, 7, seedNum ^ 0x241a9) * 3); // 6..8 biomas
  let saldo = Math.max(0, MAX_CRISTAIS_SOMBRIOS_MUNDO - somaSombrios);
  for (let k = 0; k < qtdBiomasExtras && k < candidatosNaoSombrios.length && saldo > 0; k++) {
    const bIdx = candidatosNaoSombrios[k].bIdx;
    const cotaDesejada = 3 + Math.floor(hash2D(bIdx, 31, seedNum ^ 0x8a12f) * 4); // 3..6 (sempre <= 10)
    const aloc = Math.min(MAX_CRISTAIS_SOMBRIOS_POR_BIOMA, cotaDesejada, saldo);
    if (aloc > 0) {
      cotas[bIdx] = aloc;
      saldo -= aloc;
    }
  }

  return cotas;
}

interface CandidatoMacroCristal {
  gx: number;
  gz: number;
  biomaIdx: number;
  score: number;
  ordem: number;
}

/**
 * Gera de forma determinística e rápida (uma única vez por seed) todas as posições
 * de Cristal Sombrio permitidas no mundo:
 * - No máximo 10 por bioma
 * - No máximo 70 no mundo inteiro
 * - Apenas em biomas selecionados (nem todo bioma possui)
 */
export function planejarCristaisSombriosNoMundo(
  ctx: ContextoPlanejamentoCristais,
  parametros: ParametrosGeracao,
): PlanoCristaisSombriosMundo {
  const seedNum = ctx.seedNum;
  const cotas = calcularCotasCristaisPorBioma(seedNum);
  const todasMassas = ctx.cacheMacro.mundoContinente.todasMassas;
  const [spawnX, spawnZ] = ctx.cacheMacro.spawnSugerido;

  const lado = ESPACAMENTO_CRISTAL_SOMBRIO;
  const cx0 = Math.floor(MUNDO_MIN_X / lado);
  const cx1 = Math.floor(MUNDO_MAX_X / lado);
  const cz0 = Math.floor(MUNDO_MIN_Z / lado);
  const cz1 = Math.floor(MUNDO_MAX_Z / lado);

  const porBioma: CandidatoMacroCristal[][] = Array.from({ length: LISTA_BIOMAS.length }, () => []);

  // Amostra ~15% da grade 36×36 via hash rápido (~15–25k pontos, apenas terra de biomas ativos)
  // para concluir em ~10–20ms mantendo centenas de boas opções por bioma.
  for (let cz = cz0; cz <= cz1; cz++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      if (hash2D(cx * 17 + 5, cz * 23 + 11, seedNum ^ 0x51a9d3) >= 0.15) continue;

      const ax = cx * lado + Math.floor(hash2D(cx, cz, seedNum ^ 0x9b3e17) * lado);
      const az = cz * lado + Math.floor(hash2D(cx, cz, seedNum ^ 0x4c2d81) * lado);
      if (Math.hypot(ax - spawnX, az - spawnZ) < 64) continue;

      const il = avaliarIlhasNoPonto(
        todasMassas,
        ctx.ctxIlhas,
        ax,
        az,
        parametros.escalaRuido,
        parametros.nivelMar,
      );
      if (!il.ehTerra || !il.ilhaPrincipal || il.margemCosta < 14) continue;

      const amBioma = avaliarBiomaAncoras(
        il.ilhaPrincipal,
        ctx.ctxBiomas,
        ax,
        az,
        il.mascara,
        il.margemCosta,
        parametros.temperaturaGlobal,
        parametros.umidadeGlobal,
      );
      const bIdx = amBioma.bioma;
      if (cotas[bIdx] <= 0) continue;

      const rio = avaliarCampoRio(
        ctx.ctxCampoRios,
        ax,
        az,
        8,
        il.margemCosta,
        bIdx,
        parametros.numRios,
      );
      if (rio.ehRioPrincipal || rio.influenciaCanal >= 0.25) continue;

      const env = avaliarEnvelopeNoPonto(
        il.ilhaPrincipal,
        ctx.ctxEnvelope,
        ax,
        az,
        il.mascara,
        parametros.escalaRuido,
        amBioma.altMaxRaroBioma,
      );
      if (env.mascaraEscarpa !== 0) continue;
      const declive = Math.hypot(env.gradX, env.gradZ);
      if (declive > 0.28) continue;

      // Prefere posições longe de rios, planas e bem dentro do chunk (evita borda lx=0/15)
      const lx = ((ax % TAMANHO_CHUNK) + TAMANHO_CHUNK) % TAMANHO_CHUNK;
      const lz = ((az % TAMANHO_CHUNK) + TAMANHO_CHUNK) % TAMANHO_CHUNK;
      const distBordaChunk = Math.min(lx, TAMANHO_CHUNK - 1 - lx, lz, TAMANHO_CHUNK - 1 - lz);
      const bonusCentroChunk = Math.min(3, distBordaChunk) * 0.15;
      const ordem = hash2D(cx * 11 + 3, cz * 13 + 7, seedNum ^ 0x7a1f5c9);
      const score = bonusCentroChunk - declive * 3.0 - rio.influenciaCanal * 2.0 + ordem * 0.45;

      porBioma[bIdx].push({ gx: ax, gz: az, biomaIdx: bIdx, score, ordem });
    }
  }

  const escolhidos: CristalSombrioPlanejado[] = [];
  const contagemPorBioma = new Array<number>(LISTA_BIOMAS.length).fill(0);

  // Ordem de alocação: biomas sombrios primeiro, depois os demais em ordem determinística
  const ordemBiomas: number[] = [7, 22, 5, 11];
  for (let bIdx = 0; bIdx < LISTA_BIOMAS.length; bIdx++) {
    if (!ehBiomaSombrioCristal(bIdx) && cotas[bIdx] > 0) {
      ordemBiomas.push(bIdx);
    }
  }

  for (const bIdx of ordemBiomas) {
    if (escolhidos.length >= MAX_CRISTAIS_SOMBRIOS_MUNDO) break;
    const cota = Math.min(
      MAX_CRISTAIS_SOMBRIOS_POR_BIOMA,
      cotas[bIdx],
      MAX_CRISTAIS_SOMBRIOS_MUNDO - escolhidos.length,
    );
    if (cota <= 0) continue;

    const listaCand = porBioma[bIdx];
    if (listaCand.length === 0) continue;
    listaCand.sort((a, b) => b.score - a.score);

    const selecionadosBioma: CandidatoMacroCristal[] = [];
    for (const minDist of [140, 72, 0]) {
      for (let i = 0; i < listaCand.length && selecionadosBioma.length < cota; i++) {
        const c = listaCand[i];
        if (selecionadosBioma.some((s) => s.gx === c.gx && s.gz === c.gz)) continue;
        if (minDist > 0) {
          let perto = false;
          for (let j = 0; j < selecionadosBioma.length; j++) {
            if (Math.hypot(c.gx - selecionadosBioma[j].gx, c.gz - selecionadosBioma[j].gz) < minDist) {
              perto = true;
              break;
            }
          }
          if (perto) continue;
        }
        selecionadosBioma.push(c);
      }
      if (selecionadosBioma.length >= cota) break;
    }

    for (const s of selecionadosBioma) {
      if (escolhidos.length >= MAX_CRISTAIS_SOMBRIOS_MUNDO) break;
      if (contagemPorBioma[bIdx] >= MAX_CRISTAIS_SOMBRIOS_POR_BIOMA) break;
      escolhidos.push({ gx: s.gx, gz: s.gz, biomaIdx: bIdx });
      contagemPorBioma[bIdx]++;
    }
  }

  const porChunk = new Map<string, CristalSombrioPlanejado[]>();
  for (const c of escolhidos) {
    const chX = Math.floor(c.gx / TAMANHO_CHUNK);
    const chZ = Math.floor(c.gz / TAMANHO_CHUNK);
    const chave = `${chX},${chZ}`;
    let arr = porChunk.get(chave);
    if (!arr) {
      arr = [];
      porChunk.set(chave, arr);
    }
    arr.push(c);
  }

  return {
    lista: escolhidos,
    contagemPorBioma,
    porChunk,
  };
}
