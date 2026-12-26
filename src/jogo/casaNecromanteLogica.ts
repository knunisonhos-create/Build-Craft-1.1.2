/**
 * Planejamento determinístico das Casas do Necromante (máximo 3 por mundo) e troca
 * de 10 Ossos Amaldiçoados pelo item de adorno Ajudante Esqueleto.
 *
 * Regras de distribuição:
 * - No máximo 3 casas por mundo (`MAX_CASAS_NECROMANTE = 3`).
 * - Casa 0 é SEMPRE gerada dentro do bioma `floresta_sombria` (índice 23).
 * - Outras 2 casas são posicionadas em regiões aleatórias secas e não montanhosas.
 */

import { LISTA_BIOMAS } from '../dados/biomas';
import {
  MUNDO_MAX_X,
  MUNDO_MAX_Z,
  MUNDO_MIN_X,
  MUNDO_MIN_Z,
  type ParametrosGeracao,
} from '../tipos';
import { amostrarEnvelopeMacro } from '../gen/geracao';
import { criarContextoGeracaoMundo } from '../gen/mundo/alturaChunk';
import { avaliarBiomaAncoras } from '../gen/mundo/biomasIlha';
import { avaliarCampoRio } from '../gen/mundo/campoRios';
import { avaliarEnvelopeNoPonto } from '../gen/mundo/envelope';
import { avaliarIlhasNoPonto } from '../gen/mundo/ilhas';
import { hash2D, hashSeed } from '../gen/ruido';
import { alturaNaLaje } from './iaVilaLogica';
import {
  adicionarItemNaMochila,
  contarItemNaMochila,
  removerItemDaMochila,
  type EstadoInventario,
} from './inventarioLogica';

export const MAX_CASAS_NECROMANTE = 3;
export const BIOMA_FLORESTA_SOMBRIA_ID = 'floresta_sombria';
export const BIOMA_FLORESTA_SOMBRIA_INDICE = 23;
export const OSSOS_AMALDICOADOS_POR_AJUDANTE = 10;

export const RAIO_PLANO_CASA_NECROMANTE = 13.5;
export const RAIO_EXCLUSAO_CASA_NECROMANTE = 12.5;
export const RAIO_CONSTRUCAO_CASA_NECROMANTE = 175;

export interface CasaNecromantePlanejada {
  casaId: string;
  mundoX: number;
  mundoZ: number;
  alturaBase: number;
  biomaIdx: number;
  biomaId: string;
  yaw: number;
  ehFlorestaSombria: boolean;
  hortaLocalX: number;
  hortaLocalZ: number;
}

const BIOMAS_EVITADOS_NECROMANTE = new Set<string>([
  'costa_dunas',
  'pico_alpino',
  'geleira',
  'montanha_roxa',
  'terras_vulcanicas',
  'deserto_salgado',
  'manguezal',
]);

export function planejarCasasNecromanteNoMundo(
  parametros: ParametrosGeracao,
  pontosEvitar: ReadonlyArray<{ x: number; z: number }> = [],
): CasaNecromantePlanejada[] {
  const seedNum = hashSeed(parametros.seed) ^ 0x4f7c29d1;
  const ctx = criarContextoGeracaoMundo(parametros.seed, hashSeed(parametros.seed), parametros);
  const todasMassas = ctx.cacheMacro.mundoContinente.todasMassas;
  const continente = ctx.cacheMacro.mundoContinente.continente;

  interface CandidatoCasa {
    x: number;
    z: number;
    alturaBase: number;
    biomaIdx: number;
    biomaId: string;
    score: number;
  }

  const distanciaMinPontos = (x: number, z: number, lista: ReadonlyArray<{ x: number; z: number }>): number => {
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
    exigirFlorestaSombria: boolean,
    permitirDecliveMaior: boolean,
  ): CandidatoCasa | null => {
    const gx = Math.round(rawX);
    const gz = Math.round(rawZ);
    if (
      gx < MUNDO_MIN_X + 80 ||
      gx > MUNDO_MAX_X - 80 ||
      gz < MUNDO_MIN_Z + 80 ||
      gz > MUNDO_MAX_Z - 80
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
    if (!il.ehTerra || !il.ilhaPrincipal || il.margemCosta < (exigirFlorestaSombria ? 18 : 34)) {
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

    if (exigirFlorestaSombria && bIdx !== BIOMA_FLORESTA_SOMBRIA_INDICE) {
      return null;
    }
    if (!exigirFlorestaSombria && BIOMAS_EVITADOS_NECROMANTE.has(biomaId)) {
      return null;
    }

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
    if (declive > (permitirDecliveMaior ? 0.36 : 0.22)) return null;
    if (env.envelopeBlocos < 2 || env.envelopeBlocos > 34) return null;

    // Verifica rios no centro e ao redor da planta (casa + torre + horta)
    for (const [ox, oz] of [[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8]]) {
      const amRio = avaliarCampoRio(
        ctx.ctxCampoRios,
        gx + ox,
        gz + oz,
        env.envelopeBlocos,
        il.margemCosta,
        bIdx,
        parametros.numRios,
      );
      if (amRio.ehRioPrincipal || amRio.ehAfluente || amRio.influenciaCanal > 0.08 || amRio.influenciaVale > 0.62) {
        return null;
      }
    }

    const minDistEvitar = distanciaMinPontos(gx, gz, pontosEvitar);
    if (minDistEvitar < (exigirFlorestaSombria ? 52 : 120)) return null;

    const alturaBase = alturaNaLaje(Math.max(1.0, Math.min(34, env.envelopeBlocos)));
    const score =
      (1 - declive * 2.5) * 120 +
      Math.min(80, il.margemCosta) * 0.4 +
      (il.ilhaPrincipal.ehContinente ? 40 : 0);

    return {
      x: gx,
      z: gz,
      alturaBase,
      biomaIdx: bIdx,
      biomaId,
      score,
    };
  };

  // 1) Casa obrigatória na Floresta Sombria (índice 23)
  const ancorasSombrias = continente.ancoras.filter((a) => a.bioma === BIOMA_FLORESTA_SOMBRIA_INDICE);
  let melhorSombria: CandidatoCasa | null = null;

  for (const permitirDeclive of [false, true]) {
    for (const ancora of ancorasSombrias) {
      const candCentro = avaliarPonto(ancora.x, ancora.z, true, permitirDeclive);
      if (candCentro && (!melhorSombria || candCentro.score > melhorSombria.score)) {
        melhorSombria = candCentro;
      }
      for (let raio = 14; raio <= 220; raio += 18) {
        const passos = Math.max(8, Math.round((2 * Math.PI * raio) / 26));
        for (let k = 0; k < passos; k++) {
          const ang = (k / passos) * Math.PI * 2 + raio * 0.05;
          const cand = avaliarPonto(
            ancora.x + Math.cos(ang) * raio,
            ancora.z + Math.sin(ang) * raio,
            true,
            permitirDeclive,
          );
          if (cand && (!melhorSombria || cand.score > melhorSombria.score)) {
            melhorSombria = cand;
          }
        }
        if (melhorSombria && melhorSombria.score > 135) break;
      }
    }
    if (melhorSombria) break;
  }

  // Fallback garantido caso toda a âncora tivesse rio/declive extremo
  if (!melhorSombria && ancorasSombrias.length > 0) {
    const a = ancorasSombrias[0];
    const gx = Math.round(a.x);
    const gz = Math.round(a.z);
    const env = amostrarEnvelopeMacro(gx, gz, ctx, parametros);
    melhorSombria = {
      x: gx,
      z: gz,
      alturaBase: alturaNaLaje(Math.max(2, Math.min(28, env.alturaBlocos))),
      biomaIdx: BIOMA_FLORESTA_SOMBRIA_INDICE,
      biomaId: BIOMA_FLORESTA_SOMBRIA_ID,
      score: 50,
    };
  }

  const escolhidas: CandidatoCasa[] = [];
  if (melhorSombria) {
    escolhidas.push(melhorSombria);
  }

  // 2) Até 2 casas aleatórias pelo continente em biomas secos não montanhosos
  const poolAleatorias: CandidatoCasa[] = [];
  const totalTentativas = 96;
  for (let i = 0; i < totalTentativas; i++) {
    const ang = hash2D(i * 13 + 5, 19, seedNum ^ 0x9182a3) * Math.PI * 2;
    const frac = 0.22 + hash2D(i * 7 + 11, 31, seedNum ^ 0x3b71c4) * 0.64;
    const r = continente.raio * frac;
    const lx = Math.cos(ang) * r * continente.escalaX;
    const lz = Math.sin(ang) * r * continente.escalaZ;
    const wx = continente.cx + (lx * continente.cosRot - lz * continente.sinRot);
    const wz = continente.cz + (lx * continente.sinRot + lz * continente.cosRot);
    const cand = avaliarPonto(wx, wz, false, false);
    if (cand) {
      poolAleatorias.push(cand);
    }
  }

  for (const cand of poolAleatorias) {
    if (escolhidas.length >= MAX_CASAS_NECROMANTE) break;
    const pertoDeOutraCasa = escolhidas.some((c) => Math.hypot(c.x - cand.x, c.z - cand.z) < 280);
    if (pertoDeOutraCasa) continue;
    escolhidas.push(cand);
  }

  return escolhidas.slice(0, MAX_CASAS_NECROMANTE).map((c, idx) => {
    const yawBase = hash2D(c.x, c.z, seedNum ^ 0x77112233) * Math.PI * 2;
    return {
      casaId: `necromante_${idx}`,
      mundoX: c.x + 0.5,
      mundoZ: c.z + 0.5,
      alturaBase: c.alturaBase,
      biomaIdx: c.biomaIdx,
      biomaId: c.biomaId,
      yaw: Math.round((yawBase / (Math.PI / 2)) * 1) * (Math.PI / 2) + 0.18,
      ehFlorestaSombria: c.biomaIdx === BIOMA_FLORESTA_SOMBRIA_INDICE || idx === 0,
      hortaLocalX: 5.0,
      hortaLocalZ: 1.6,
    };
  });
}

export interface ResultadoTrocaNecromante {
  ok: boolean;
  inv: EstadoInventario;
  mensagem: string;
}

/**
 * Entrega 10 Ossos Amaldiçoados ao necromante para receber 1 item `esqueleto_ajudante`
 * (equipável no slot de adorno).
 */
export function trocarOssosPorAjudanteEsqueleto(inv: EstadoInventario): ResultadoTrocaNecromante {
  const qtd = contarItemNaMochila(inv, 'osso_amaldicoado');
  if (qtd < OSSOS_AMALDICOADOS_POR_AJUDANTE) {
    return {
      ok: false,
      inv,
      mensagem: `Você precisa de ${OSSOS_AMALDICOADOS_POR_AJUDANTE} Ossos Amaldiçoados (possui ${qtd}).`,
    };
  }

  const removido = removerItemDaMochila(inv, 'osso_amaldicoado', OSSOS_AMALDICOADOS_POR_AJUDANTE);
  if (!removido.ok) {
    return {
      ok: false,
      inv,
      mensagem: 'Não foi possível entregar os Ossos Amaldiçoados.',
    };
  }

  const adicionado = adicionarItemNaMochila(removido.inv, 'esqueleto_ajudante', 1);
  if (adicionado.adicionados < 1) {
    return {
      ok: false,
      inv,
      mensagem: 'Sua mochila está cheia! Libere 1 espaço para receber o Ajudante Esqueleto.',
    };
  }

  return {
    ok: true,
    inv: adicionado.inv,
    mensagem: 'O necromante forjou um Ajudante Esqueleto! Equipe-o no slot de Adorno.',
  };
}
