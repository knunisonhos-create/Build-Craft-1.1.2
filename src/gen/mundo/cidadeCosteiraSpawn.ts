/**
 * Descoberta determinística pura da posição da 5ª cidade costeira portuária
 * e do centro de spawn inicial próximo a ela (terra adentro, frente ao mar).
 *
 * Mantém-se em `src/gen/mundo/*` sem dependências de `geracao.ts` ou `jogo/*`
 * para evitar ciclos de importação e compartilhar cache entre worker, render e testes.
 */

import { LISTA_BIOMAS } from '../../dados/biomas';
import {
  ALTURA_MAX_BLOCOS,
  MUNDO_MAX_X,
  MUNDO_MAX_Z,
  MUNDO_MIN_X,
  MUNDO_MIN_Z,
  type ParametrosGeracao,
} from '../../tipos';
import { clamp } from '../ruido';
import type { ContextoGeracaoMundo } from './alturaChunk';
import { avaliarBiomaAncoras } from './biomasIlha';
import { avaliarCampoRio } from './campoRios';
import { avaliarEnvelopeMacroRapido } from './envelope';
import { avaliarIlhasNoPonto } from './ilhas';

export interface CandidatoCosteiroMundo {
  x: number;
  z: number;
  biomaId: string;
  alturaBlocos: number;
  maxHTerra: number;
  decliveCosta: number;
  margemCosta: number;
  tanX: number;
  tanZ: number;
  direcaoMarX: number;
  direcaoMarZ: number;
  scoreCosteira: number;
  penBioma: number;
}

interface CacheCostaMundo {
  candidatos: CandidatoCosteiroMundo[];
  melhor: CandidatoCosteiroMundo | null;
  spawnPerto: [number, number] | null;
}

const MAX_CACHE_COSTA = 8;
const cacheCosta = new Map<string, CacheCostaMundo>();

function chaveCacheCosta(parametros: ParametrosGeracao): string {
  return [
    parametros.seed,
    parametros.formato,
    parametros.nivelMar.toFixed(3),
    parametros.escalaRuido.toFixed(3),
    parametros.temperaturaGlobal.toFixed(3),
    parametros.umidadeGlobal.toFixed(3),
    Math.round(parametros.direcaoVento),
    parametros.biomaInicial ?? '',
  ].join('|');
}

function sondarEnvelope(
  x: number,
  z: number,
  ctx: ContextoGeracaoMundo,
  parametros: ParametrosGeracao,
): { ehTerra: boolean; alturaBlocos: number } {
  if (x <= MUNDO_MIN_X || x >= MUNDO_MAX_X || z <= MUNDO_MIN_Z || z >= MUNDO_MAX_Z) {
    return { ehTerra: false, alturaBlocos: -2.6 };
  }
  const ilhas = ctx.cacheMacro.coletarIlhasNaRegiao(x - 16, z - 16, x + 16, z + 16);
  const am = avaliarIlhasNoPonto(
    ilhas,
    ctx.ctxIlhas,
    x,
    z,
    parametros.escalaRuido,
    parametros.nivelMar,
  );
  if (!am.ehTerra || !am.ilhaPrincipal) {
    return { ehTerra: false, alturaBlocos: -2.6 * am.profMar };
  }
  const E = avaliarEnvelopeMacroRapido(
    ilhas,
    am.ilhaPrincipal,
    am.mascara,
    x,
    z,
    parametros.escalaRuido,
    ctx.ctxEnvelope,
  );
  return {
    ehTerra: true,
    alturaBlocos: clamp(E, 0.25, ALTURA_MAX_BLOCOS),
  };
}

/**
 * Varre a costa do continente principal e retorna todos os candidatos viáveis
 * para a cidade costeira portuária, além do melhor ponto canônico.
 */
export function obterCandidatosCidadeCosteiraMundo(
  ctx: ContextoGeracaoMundo,
  parametros: ParametrosGeracao,
): CacheCostaMundo {
  const chave = chaveCacheCosta(parametros);
  const hit = cacheCosta.get(chave);
  if (hit) return hit;

  const todasMassas = ctx.cacheMacro.mundoContinente.todasMassas;
  const continente = ctx.cacheMacro.mundoContinente.continente;
  const candidatos: CandidatoCosteiroMundo[] = [];
  const pontosCostaVistos = new Set<string>();

  const checarPontoCosteiro = (rawX: number, rawZ: number): void => {
    const gx = Math.round(rawX);
    const gz = Math.round(rawZ);
    const ck = `${Math.floor(gx / 80)},${Math.floor(gz / 80)}`;
    if (pontosCostaVistos.has(ck)) return;
    pontosCostaVistos.add(ck);

    if (
      gx < MUNDO_MIN_X + 260 ||
      gx > MUNDO_MAX_X - 260 ||
      gz < MUNDO_MIN_Z + 260 ||
      gz > MUNDO_MAX_Z - 260
    ) {
      return;
    }

    const amCentro = avaliarIlhasNoPonto(
      todasMassas,
      ctx.ctxIlhas,
      gx,
      gz,
      parametros.escalaRuido,
      parametros.nivelMar,
    );
    if (!amCentro.ehTerra || !amCentro.ilhaPrincipal || !amCentro.ilhaPrincipal.ehContinente) return;
    if (amCentro.margemCosta < 4 || amCentro.margemCosta > 64) return;
    const envCentro = sondarEnvelope(gx, gz, ctx, parametros);
    if (!envCentro.ehTerra) return;

    // Estima vetor unitário apontando da costa para o mar aberto
    let sumMarX = 0;
    let sumMarZ = 0;
    for (let d = 0; d < 12; d++) {
      const a = (d / 12) * Math.PI * 2;
      const ux = Math.cos(a);
      const uz = Math.sin(a);
      let pesoMar = 0;
      for (const distP of [24, 46, 74, 108]) {
        const sx = gx + ux * distP;
        const sz = gz + uz * distP;
        const envP = sondarEnvelope(sx, sz, ctx, parametros);
        if (!envP.ehTerra || envP.alturaBlocos <= 0.25) {
          pesoMar += 1.0;
        } else {
          pesoMar -= Math.min(0.6, envP.alturaBlocos * 0.04);
        }
      }
      sumMarX += ux * pesoMar;
      sumMarZ += uz * pesoMar;
    }
    const normMar = Math.hypot(sumMarX, sumMarZ);
    if (normMar < 0.8) return;
    const marX = sumMarX / normMar;
    const marZ = sumMarZ / normMar;

    // Posiciona o centro ~20m terra adentro a partir da linha exata da costa
    let distAgua = -1;
    for (let d = -12; d <= 52; d += 4) {
      const envT = sondarEnvelope(gx + marX * d, gz + marZ * d, ctx, parametros);
      if (!envT.ehTerra || envT.alturaBlocos <= 0.25) {
        distAgua = d;
        break;
      }
    }
    if (distAgua < -4) return;
    const desl = distAgua - 20;
    const cxCosta = Math.round(gx + marX * desl);
    const czCosta = Math.round(gz + marZ * desl);

    const amFinal = avaliarIlhasNoPonto(
      todasMassas,
      ctx.ctxIlhas,
      cxCosta,
      czCosta,
      parametros.escalaRuido,
      parametros.nivelMar,
    );
    if (!amFinal.ehTerra || !amFinal.ilhaPrincipal || !amFinal.ilhaPrincipal.ehContinente) return;
    const envFinal = sondarEnvelope(cxCosta, czCosta, ctx, parametros);
    if (!envFinal.ehTerra || envFinal.alturaBlocos < 0.8 || envFinal.alturaBlocos > 18) return;

    // Confirma metade em terra firme e metade voltada para mar aberto
    const tanX = -marZ;
    const tanZ = marX;
    let terraAtras = 0;
    let minHTerra = envFinal.alturaBlocos;
    let maxHTerra = envFinal.alturaBlocos;
    for (const [dMar, dTan] of [
      [-18, 0],
      [-32, 0],
      [-16, 20],
      [-16, -20],
      [0, 22],
      [0, -22],
    ]) {
      const eT = sondarEnvelope(
        cxCosta + marX * dMar + tanX * dTan,
        czCosta + marZ * dMar + tanZ * dTan,
        ctx,
        parametros,
      );
      if (eT.ehTerra && eT.alturaBlocos >= 0.7) {
        terraAtras++;
        if (eT.alturaBlocos < minHTerra) minHTerra = eT.alturaBlocos;
        if (eT.alturaBlocos > maxHTerra) maxHTerra = eT.alturaBlocos;
      }
    }
    if (terraAtras < 5) return;

    let marAbertoFrente = 0;
    for (const [dMar, dTan] of [
      [38, 0],
      [58, 0],
      [82, 0],
      [110, 0],
      [56, 24],
      [56, -24],
      [84, 34],
      [84, -34],
    ]) {
      const eM = sondarEnvelope(
        cxCosta + marX * dMar + tanX * dTan,
        czCosta + marZ * dMar + tanZ * dTan,
        ctx,
        parametros,
      );
      if (!eM.ehTerra || eM.alturaBlocos <= 0.25) {
        marAbertoFrente++;
      }
    }
    if (marAbertoFrente < 7) return;

    const amBioma = avaliarBiomaAncoras(
      amFinal.ilhaPrincipal,
      ctx.ctxBiomas,
      cxCosta,
      czCosta,
      amFinal.mascara,
      amFinal.margemCosta,
      parametros.temperaturaGlobal,
      parametros.umidadeGlobal,
    );
    const biomaId = LISTA_BIOMAS[amBioma.bioma]?.id ?? 'planicie';
    const decliveCosta = maxHTerra - minHTerra;
    const penBioma =
      biomaId === 'geleira' || biomaId === 'manguezal' || biomaId === 'pantano'
        ? 420
        : biomaId === 'dunas_deserto'
          ? 140
          : 0;

    const scoreCosteira =
      marAbertoFrente * 120 +
      terraAtras * 95 +
      Math.max(0, 180 - Math.abs(envFinal.alturaBlocos - 4.5) * 24) +
      Math.max(0, 160 - decliveCosta * 22) -
      penBioma;

    candidatos.push({
      x: cxCosta,
      z: czCosta,
      biomaId,
      alturaBlocos: Math.max(0.5, envFinal.alturaBlocos),
      maxHTerra,
      decliveCosta,
      margemCosta: amFinal.margemCosta,
      tanX,
      tanZ,
      direcaoMarX: marX,
      direcaoMarZ: marZ,
      scoreCosteira,
      penBioma,
    });
  };

  const cx = continente.cx;
  const cz = continente.cz;
  const nRaiosCosta = 56;
  for (let k = 0; k < nRaiosCosta; k++) {
    const ang = (k / nRaiosCosta) * Math.PI * 2;
    let ultimoTerraX = cx;
    let ultimoTerraZ = cz;
    let achouTerra = false;
    for (let f = 0.35; f <= 1.55; f += 0.05) {
      const r = continente.raio * f;
      const lx = Math.cos(ang) * r * continente.escalaX;
      const lz = Math.sin(ang) * r * continente.escalaZ;
      const wx = cx + (lx * continente.cosRot - lz * continente.sinRot);
      const wz = cz + (lx * continente.sinRot + lz * continente.cosRot);
      const am = avaliarIlhasNoPonto(
        todasMassas,
        ctx.ctxIlhas,
        wx,
        wz,
        parametros.escalaRuido,
        parametros.nivelMar,
      );
      if (am.ehTerra && am.ilhaPrincipal?.ehContinente) {
        ultimoTerraX = wx;
        ultimoTerraZ = wz;
        achouTerra = true;
      } else if (achouTerra) {
        checarPontoCosteiro(ultimoTerraX, ultimoTerraZ);
        break;
      }
    }
  }

  candidatos.sort((a, b) => b.scoreCosteira - a.scoreCosteira);

  // Calcula o ponto ideal de início do jogo ~110-160m terra adentro a partir do portão da cidade costeira,
  // evitando oceanos E rios/canais (para que acampamento e vila principal fiquem em terra firme seca).
  const buscarSpawnSecoPerto = (
    alvo: CandidatoCosteiroMundo,
  ): { pos: [number, number]; score: number; limpo: boolean } | null => {
    let bestSpawnScore = -Infinity;
    let bestPos: [number, number] | null = null;
    let bestLimpo = false;
    const angTerra = Math.atan2(-alvo.direcaoMarZ, -alvo.direcaoMarX);
    for (const distInland of [118, 130, 108, 144, 158]) {
      for (const dAng of [0, 0.22, -0.22, 0.45, -0.45, 0.72, -0.72, 1.0, -1.0]) {
        const ang = angTerra + dAng;
        const px = Math.round(alvo.x + Math.cos(ang) * distInland);
        const pz = Math.round(alvo.z + Math.sin(ang) * distInland);
        if (
          px < MUNDO_MIN_X + 180 ||
          px > MUNDO_MAX_X - 180 ||
          pz < MUNDO_MIN_Z + 180 ||
          pz > MUNDO_MAX_Z - 180
        ) {
          continue;
        }
        const am = avaliarIlhasNoPonto(
          todasMassas,
          ctx.ctxIlhas,
          px,
          pz,
          parametros.escalaRuido,
          parametros.nivelMar,
        );
        if (!am.ehTerra || !am.ilhaPrincipal?.ehContinente || am.margemCosta < 40) continue;
        const env = sondarEnvelope(px, pz, ctx, parametros);
        if (!env.ehTerra || env.alturaBlocos < 1.0 || env.alturaBlocos > 22) continue;

        const amB = avaliarBiomaAncoras(
          am.ilhaPrincipal,
          ctx.ctxBiomas,
          px,
          pz,
          am.mascara,
          am.margemCosta,
          parametros.temperaturaGlobal,
          parametros.umidadeGlobal,
        );
        let penRio = 0;
        if (parametros.numRios > 0) {
          const rCentro = avaliarCampoRio(
            ctx.ctxCampoRios,
            px,
            pz,
            env.alturaBlocos,
            am.margemCosta,
            amB.bioma,
            parametros.numRios,
          );
          if (rCentro.influenciaCanal > 0.01) penRio += 1800 * rCentro.influenciaCanal + 600;
          if (rCentro.influenciaVale > 0.2) penRio += 260 * rCentro.influenciaVale;
        }

        let molhado = 0;
        let minH = env.alturaBlocos;
        let maxH = env.alturaBlocos;
        let secoVila = 0;
        for (const rAnel of [20, 42, 62]) {
          for (let d = 0; d < 8; d++) {
            const a2 = (d / 8) * Math.PI * 2;
            const sx = px + Math.cos(a2) * rAnel;
            const sz = pz + Math.sin(a2) * rAnel;
            const e2 = sondarEnvelope(sx, sz, ctx, parametros);
            if (!e2.ehTerra || e2.alturaBlocos < 0.7) {
              molhado += rAnel <= 42 ? 1 : 0.4;
              continue;
            }
            if (rAnel <= 42) {
              if (e2.alturaBlocos < minH) minH = e2.alturaBlocos;
              if (e2.alturaBlocos > maxH) maxH = e2.alturaBlocos;
            }
            let rioPerto = false;
            if (parametros.numRios > 0) {
              const am2 = avaliarIlhasNoPonto(
                todasMassas,
                ctx.ctxIlhas,
                sx,
                sz,
                parametros.escalaRuido,
                parametros.nivelMar,
              );
              const r2 = avaliarCampoRio(
                ctx.ctxCampoRios,
                sx,
                sz,
                e2.alturaBlocos,
                am2.margemCosta,
                amB.bioma,
                parametros.numRios,
              );
              if (r2.influenciaCanal > 0.01) {
                rioPerto = true;
                penRio += rAnel <= 20 ? 450 : rAnel <= 42 ? 220 : 75;
              }
            }
            if (
              !rioPerto &&
              rAnel >= 42 &&
              Math.hypot(sx - alvo.x, sz - alvo.z) >= 108
            ) {
              secoVila++;
            }
          }
        }
        const span = maxH - minH;
        const limpo = molhado === 0 && penRio === 0 && secoVila >= 4;
        const sc =
          -molhado * 500 -
          penRio -
          span * 14 +
          secoVila * 95 -
          Math.abs(distInland - 122) * 1.6 -
          Math.abs(dAng) * 35 -
          Math.max(0, env.alturaBlocos - 14) * 6;
        if (sc > bestSpawnScore) {
          bestSpawnScore = sc;
          bestPos = [px, pz];
          bestLimpo = limpo;
        }
      }
    }
    return bestPos ? { pos: bestPos, score: bestSpawnScore, limpo: bestLimpo } : null;
  };

  let melhor = candidatos[0] ?? null;
  let spawnPerto: [number, number] | null = null;
  if (melhor) {
    const resMelhor = buscarSpawnSecoPerto(melhor);
    if (resMelhor && resMelhor.limpo) {
      spawnPerto = resMelhor.pos;
    } else {
      // Se a costa nº 1 estiver cercada por rios/lagos, prefere outra costa próxima do topo com terra seca
      let melhorAlt = resMelhor;
      let candAlt = melhor;
      const limite = Math.min(candidatos.length, 8);
      for (let i = 1; i < limite; i++) {
        const cand = candidatos[i];
        if (cand.scoreCosteira < melhor.scoreCosteira - 340) break;
        const r = buscarSpawnSecoPerto(cand);
        if (!r) continue;
        if (r.limpo && (!melhorAlt || !melhorAlt.limpo || cand.scoreCosteira > candAlt.scoreCosteira)) {
          melhorAlt = r;
          candAlt = cand;
          break;
        }
        if (!melhorAlt || (!melhorAlt.limpo && r.score > melhorAlt.score + 180)) {
          melhorAlt = r;
          candAlt = cand;
        }
      }
      melhor = candAlt;
      spawnPerto = melhorAlt
        ? melhorAlt.pos
        : [
            Math.round(melhor.x - melhor.direcaoMarX * 120),
            Math.round(melhor.z - melhor.direcaoMarZ * 120),
          ];
    }
  }

  const entrada: CacheCostaMundo = { candidatos, melhor, spawnPerto };
  if (cacheCosta.size >= MAX_CACHE_COSTA) {
    const firstKey = cacheCosta.keys().next().value;
    if (firstKey !== undefined) cacheCosta.delete(firstKey);
  }
  cacheCosta.set(chave, entrada);
  return entrada;
}
