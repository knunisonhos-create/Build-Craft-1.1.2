/**
 * Planejamento determinístico dos Acampamentos de Bandidos no mundo.
 *
 * Cada acampamento contém:
 * - 4 barracas dispostas ao redor de uma fogueira central
 * - 3 gaiolas de armadilha fechadas/desarmadas (1 com animal preso + 2 vazias)
 * - 6 bandidos guardando o perímetro (hostis dia e noite)
 */

import { LISTA_BIOMAS } from '../dados/biomas';
import {
  MUNDO_MAX_X,
  MUNDO_MAX_Z,
  MUNDO_MIN_X,
  MUNDO_MIN_Z,
  type ParametrosGeracao,
} from '../tipos';
import type { TipoCriatura } from '../render/criaturas/catalogo';
import { criarContextoGeracaoMundo } from '../gen/mundo/alturaChunk';
import { avaliarBiomaAncoras } from '../gen/mundo/biomasIlha';
import { avaliarCampoRio } from '../gen/mundo/campoRios';
import { avaliarEnvelopeNoPonto } from '../gen/mundo/envelope';
import { avaliarIlhasNoPonto } from '../gen/mundo/ilhas';
import { hash2D, hashSeed } from '../gen/ruido';
import { alturaNaLaje } from './iaVilaLogica';

export const NOME_ACAMPAMENTO_BANDIDOS = 'Acampamento de Bandidos';
export const MAX_ACAMPAMENTOS_BANDIDOS = 2;
export const RAIO_PLANO_ACAMPAMENTO_BANDIDOS = 14.5;
export const RAIO_EXCLUSAO_ACAMPAMENTO_BANDIDOS = 13.5;
export const RAIO_CONSTRUCAO_ACAMPAMENTO_BANDIDOS = 175;

export const QTD_BARRACAS_BANDIDOS = 4;
export const QTD_GAIOLAS_BANDIDOS = 3;
export const QTD_BANDIDOS_ACAMPAMENTO = 6;

const ANIMAIS_GAIOLA_BANDIDOS: readonly TipoCriatura[] = ['lobo', 'raposa', 'coelho', 'javali'];

const BIOMAS_EVITADOS_BANDIDOS = new Set<string>([
  'pico_alpino',
  'geleira',
  'terras_vulcanicas',
  'deserto_salgado',
  'manguezal',
]);

export interface InfoAcampamentoBandidosMapa {
  acampamentoId: string;
  nome: string;
  mundoX: number;
  mundoZ: number;
}

export interface BarracaAcampamentoBandidos {
  localX: number;
  localZ: number;
  yaw: number;
}

export interface GaiolaAcampamentoBandidos {
  localX: number;
  localZ: number;
  yaw: number;
  aberta: boolean;
  animalTipo: TipoCriatura | null;
}

export interface BandidoAcampamentoSpawn {
  localX: number;
  localZ: number;
  yaw: number;
}

export interface AcampamentoBandidosPlanejado {
  acampamentoId: string;
  nome: string;
  mundoX: number;
  mundoZ: number;
  alturaBase: number;
  biomaIdx: number;
  biomaId: string;
  yaw: number;
  barracas: BarracaAcampamentoBandidos[];
  gaiolas: GaiolaAcampamentoBandidos[];
  bandidos: BandidoAcampamentoSpawn[];
}

function criarLayoutBarracas(): BarracaAcampamentoBandidos[] {
  const posicoes: ReadonlyArray<[number, number]> = [
    [-5.6, -5.0],
    [5.6, -5.0],
    [-6.0, 4.4],
    [6.0, 4.4],
  ];
  return posicoes.map(([lx, lz]) => ({
    localX: lx,
    localZ: lz,
    // Frente local (+Z) apontando para a fogueira central (0, 0)
    yaw: Math.atan2(-lx, -lz),
  }));
}

function criarLayoutGaiolas(animalTipo: TipoCriatura): GaiolaAcampamentoBandidos[] {
  return [
    // Gaiola 0: fechada/desarmada com animal preso
    { localX: 0, localZ: -8.2, yaw: 0, aberta: false, animalTipo },
    // Gaiolas 1 e 2: fechadas/desarmadas (vazias)
    { localX: -3.6, localZ: 8.2, yaw: 0.2, aberta: false, animalTipo: null },
    { localX: 3.6, localZ: 8.2, yaw: -0.2, aberta: false, animalTipo: null },
  ];
}

function criarLayoutBandidos(): BandidoAcampamentoSpawn[] {
  const posicoes: ReadonlyArray<[number, number]> = [
    [0, 3.6],
    [-3.8, -2.2],
    [3.8, -2.2],
    [0, -4.8],
    [-8.4, 0.2],
    [8.4, 0.2],
  ];
  return posicoes.map(([lx, lz]) => ({
    localX: lx,
    localZ: lz,
    yaw: Math.atan2(lx, lz),
  }));
}

export function planejarAcampamentosBandidosNoMundo(
  parametros: ParametrosGeracao,
  pontosEvitar: ReadonlyArray<{ x: number; z: number }> = [],
  referenciaSpawn?: { x: number; z: number },
): AcampamentoBandidosPlanejado[] {
  const seedNum = hashSeed(parametros.seed) ^ 0x5c2f91b3;
  const ctx = criarContextoGeracaoMundo(parametros.seed, hashSeed(parametros.seed), parametros);
  const todasMassas = ctx.cacheMacro.mundoContinente.todasMassas;
  const continente = ctx.cacheMacro.mundoContinente.continente;

  interface Candidato {
    x: number;
    z: number;
    alturaBase: number;
    biomaIdx: number;
    biomaId: string;
    score: number;
  }

  const distMin = (x: number, z: number, lista: ReadonlyArray<{ x: number; z: number }>): number => {
    let minD = Infinity;
    for (let i = 0; i < lista.length; i++) {
      const d = Math.hypot(x - lista[i].x, z - lista[i].z);
      if (d < minD) minD = d;
    }
    return minD;
  };

  const avaliarPonto = (
    rawX: number,
    rawZ: number,
    distMinEvitar: number,
    permitirDecliveMaior: boolean,
  ): Candidato | null => {
    const gx = Math.round(rawX);
    const gz = Math.round(rawZ);
    if (
      gx < MUNDO_MIN_X + 70 ||
      gx > MUNDO_MAX_X - 70 ||
      gz < MUNDO_MIN_Z + 70 ||
      gz > MUNDO_MAX_Z - 70
    ) {
      return null;
    }

    const il = avaliarIlhasNoPonto(
      todasMassas,
      ctx.ctxIlhas,
      gx,
      gz,
      parametros.escalaRuido,
      parametros.nivelMar,
    );
    if (!il.ehTerra || !il.ilhaPrincipal || il.margemCosta < 22) {
      return null;
    }

    const amBioma = avaliarBiomaAncoras(
      il.ilhaPrincipal,
      ctx.ctxBiomas,
      gx,
      gz,
      il.mascara,
      il.margemCosta,
      parametros.temperaturaGlobal,
      parametros.umidadeGlobal,
    );
    const bIdx = amBioma.bioma;
    const biomaId = LISTA_BIOMAS[bIdx]?.id ?? 'planicie';
    if (BIOMAS_EVITADOS_BANDIDOS.has(biomaId)) return null;

    const env = avaliarEnvelopeNoPonto(
      il.ilhaPrincipal,
      ctx.ctxEnvelope,
      gx,
      gz,
      il.mascara,
      parametros.escalaRuido,
      amBioma.altMaxRaroBioma,
    );
    if (env.mascaraEscarpa !== 0) return null;
    const declive = Math.hypot(env.gradX, env.gradZ);
    if (declive > (permitirDecliveMaior ? 0.34 : 0.22)) return null;
    if (env.envelopeBlocos < 2 || env.envelopeBlocos > 32) return null;

    // Verifica ausência de rio no centro e nas bordas do acampamento (barracas + gaiolas)
    for (const [ox, oz] of [
      [0, 0],
      [10, 0],
      [-10, 0],
      [0, 10],
      [0, -10],
    ]) {
      const amRio = avaliarCampoRio(
        ctx.ctxCampoRios,
        gx + ox,
        gz + oz,
        env.envelopeBlocos,
        il.margemCosta,
        bIdx,
        parametros.numRios,
      );
      if (
        amRio.ehRioPrincipal ||
        amRio.ehAfluente ||
        amRio.influenciaCanal > 0.08 ||
        amRio.influenciaVale > 0.62
      ) {
        return null;
      }
    }

    if (distMin(gx, gz, pontosEvitar) < distMinEvitar) return null;

    const alturaBase = alturaNaLaje(Math.max(1.0, Math.min(32, env.envelopeBlocos)));
    const score =
      (1 - declive * 2.5) * 120 +
      Math.min(70, il.margemCosta) * 0.4 +
      (il.ilhaPrincipal.ehContinente ? 35 : 0);

    return {
      x: gx,
      z: gz,
      alturaBase,
      biomaIdx: bIdx,
      biomaId,
      score,
    };
  };

  const escolhidos: Candidato[] = [];

  // 1) Acampamento principal relativamente acessível a partir do spawn (120–320m)
  if (referenciaSpawn) {
    let melhorPerto: Candidato | null = null;
    for (const [rMin, rMax, decliveMaior, evitarDist] of [
      [125, 290, false, 95],
      [110, 440, false, 85],
      [95, 580, true, 75],
    ] as const) {
      for (let raio = rMin; raio <= rMax; raio += 24) {
        const passos = Math.max(16, Math.round((2 * Math.PI * raio) / 36));
        for (let k = 0; k < passos; k++) {
          const ang = (k / passos) * Math.PI * 2 + hash2D(raio, k, seedNum) * 0.25;
          const cand = avaliarPonto(
            referenciaSpawn.x + Math.cos(ang) * raio,
            referenciaSpawn.z + Math.sin(ang) * raio,
            evitarDist,
            decliveMaior,
          );
          if (cand && (!melhorPerto || cand.score > melhorPerto.score)) {
            melhorPerto = cand;
          }
        }
        if (melhorPerto && melhorPerto.score >= 135) break;
      }
      if (melhorPerto) break;
    }
    if (melhorPerto) {
      escolhidos.push(melhorPerto);
    }
  }

  // 2) Varredura pelo continente para garantir até MAX_ACAMPAMENTOS_BANDIDOS
  const pool: Candidato[] = [];
  for (let i = 0; i < 110; i++) {
    const ang = hash2D(i * 17 + 3, 29, seedNum ^ 0x2f6a1c) * Math.PI * 2;
    const frac = 0.20 + hash2D(i * 11 + 7, 41, seedNum ^ 0x81b4d3) * 0.65;
    const r = continente.raio * frac;
    const lx = Math.cos(ang) * r * continente.escalaX;
    const lz = Math.sin(ang) * r * continente.escalaZ;
    const wx = continente.cx + (lx * continente.cosRot - lz * continente.sinRot);
    const wz = continente.cz + (lx * continente.sinRot + lz * continente.cosRot);
    const cand = avaliarPonto(wx, wz, 110, false);
    if (cand) pool.push(cand);
  }
  pool.sort((a, b) => b.score - a.score);

  for (const cand of pool) {
    if (escolhidos.length >= MAX_ACAMPAMENTOS_BANDIDOS) break;
    const pertoOutro = escolhidos.some((e) => Math.hypot(e.x - cand.x, e.z - cand.z) < 360);
    if (pertoOutro) continue;
    escolhidos.push(cand);
  }

  return escolhidos.slice(0, MAX_ACAMPAMENTOS_BANDIDOS).map((c, idx) => {
    const animalIdx =
      Math.floor(hash2D(c.x + idx * 13, c.z + 7, seedNum ^ 0x6a91d4) * ANIMAIS_GAIOLA_BANDIDOS.length) %
      ANIMAIS_GAIOLA_BANDIDOS.length;
    const animalTipo = ANIMAIS_GAIOLA_BANDIDOS[Math.abs(animalIdx)] ?? 'lobo';
    const yaw = hash2D(c.x, c.z, seedNum ^ 0x44882211) * Math.PI * 2;
    return {
      acampamentoId: `bandidos_${idx}`,
      nome: NOME_ACAMPAMENTO_BANDIDOS,
      mundoX: c.x + 0.5,
      mundoZ: c.z + 0.5,
      alturaBase: c.alturaBase,
      biomaIdx: c.biomaIdx,
      biomaId: c.biomaId,
      yaw,
      barracas: criarLayoutBarracas(),
      gaiolas: criarLayoutGaiolas(animalTipo),
      bandidos: criarLayoutBandidos(),
    };
  });
}
