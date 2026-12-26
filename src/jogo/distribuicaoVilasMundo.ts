/**
 * Planejamento determinístico da distribuição de 10 vilas pelo mapa (~8.000 × 8.000 tiles de terra).
 * - Vila 0: `principal` (próxima ao spawn inicial).
 * - Vilas 1..9: `outra`, `vila_3` .. `vila_10`, distribuídas por amostragem de maior distância
 *   mínima (max-min) sobre a terra seca real do continente e grandes ilhas, priorizando
 *   biomas distintos para variedade arquitetônica (paredes e telhados de cada vila combinam com seu bioma).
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
import { avaliarIlhasNoPonto } from '../gen/mundo/ilhas';
import { hashSeed } from '../gen/ruido';
import { corHexTelhadoVilaBioma, gerarNomeVilaPorBioma } from '../render/vilaPaletasBioma';
import { alturaNaLaje } from './iaVilaLogica';

export const TOTAL_VILAS_MUNDO = 10;
export const RAIO_CONSTRUCAO_VILA_REMOTA = 260;

export interface InfoVilaMapa {
  vilaId: string;
  nome: string;
  mundoX: number;
  mundoZ: number;
  alturaBase: number;
  biomaId: string;
  ehPrincipal: boolean;
  corMapa: string;
}

const BIOMAS_PENALIZADOS_VILA = new Set([
  'pantano',
  'manguezal',
  'geleira',
  'pico_alpino',
  'terras_vulcanicas',
  'costa_dunas',
  'dunas_deserto',
]);

function idVilaPorSlot(slotExtra: number): string {
  return slotExtra === 0 ? 'outra' : `vila_${slotExtra + 2}`;
}

/**
 * Seleciona 9 locais bem espaçados pelo mundo (somando 10 com a vila principal),
 * garantindo terra seca, margem segura da costa, diversidade de biomas e terreno local nivelável.
 */
export function planejarVilasDistribuidasNoMundo(
  parametros: ParametrosGeracao,
  vilaPrincipalX: number,
  vilaPrincipalZ: number,
  biomaPrincipal: string,
  totalExtras = TOTAL_VILAS_MUNDO - 1,
): InfoVilaMapa[] {
  const seedNum = hashSeed(parametros.seed);
  const ctx = criarContextoGeracaoMundo(parametros.seed, seedNum, parametros);
  const todasMassas = ctx.cacheMacro.mundoContinente.todasMassas;
  const continente = ctx.cacheMacro.mundoContinente.continente;

  interface CandidatoMacro {
    x: number;
    z: number;
    biomaId: string;
    alturaBase: number;
    margemCosta: number;
    penalidade: number;
  }

  const candidatos: CandidatoMacro[] = [];
  const adicionarCandidato = (x: number, z: number): void => {
    const gx = Math.round(x);
    const gz = Math.round(z);
    if (
      gx < MUNDO_MIN_X + 120 ||
      gx > MUNDO_MAX_X - 120 ||
      gz < MUNDO_MIN_Z + 120 ||
      gz > MUNDO_MAX_Z - 120
    ) {
      return;
    }
    const amIlha = avaliarIlhasNoPonto(
      todasMassas,
      ctx.ctxIlhas,
      gx,
      gz,
      parametros.escalaRuido,
      parametros.nivelMar,
    );
    if (!amIlha.ehTerra || !amIlha.ilhaPrincipal || amIlha.margemCosta < 48) return;
    // Evita posicionar vilas a menos de 700 tiles da vila principal para boa distribuição global
    if (Math.hypot(gx - vilaPrincipalX, gz - vilaPrincipalZ) < 700) return;

    const amBioma = avaliarBiomaAncoras(
      amIlha.ilhaPrincipal,
      ctx.ctxBiomas,
      gx,
      gz,
      amIlha.mascara,
      amIlha.margemCosta,
      parametros.temperaturaGlobal,
      parametros.umidadeGlobal,
    );
    const biomaId = LISTA_BIOMAS[amBioma.bioma]?.id ?? 'planicie';
    const env = amostrarEnvelopeMacro(gx, gz, ctx, parametros);
    if (!env.ehTerra) return;
    const alt = Math.max(0.5, Math.min(48, env.alturaBlocos));
    const penalidade =
      (BIOMAS_PENALIZADOS_VILA.has(biomaId) ? 220 : 0) +
      (alt > 34 ? (alt - 34) * 18 : 0) +
      (amIlha.ilhaPrincipal.ehContinente ? 0 : 120);

    candidatos.push({
      x: gx,
      z: gz,
      biomaId,
      alturaBase: alt,
      margemCosta: amIlha.margemCosta,
      penalidade,
    });
  };

  // 1) Coleta as âncoras internas do continente (já garantem os 22 biomas bem espalhados!)
  for (const a of continente.ancoras) {
    adicionarCandidato(a.x, a.z);
  }

  // 2) Complementa com grade radial sobre o continente para cobrir todas as direções
  const cx = continente.cx;
  const cz = continente.cz;
  for (const frac of [0.34, 0.56, 0.76]) {
    const nAng = frac < 0.45 ? 10 : 16;
    for (let k = 0; k < nAng; k++) {
      const ang = (k / nAng) * Math.PI * 2 + frac * 1.1;
      const r = continente.raio * frac;
      const lx = Math.cos(ang) * r * continente.escalaX;
      const lz = Math.sin(ang) * r * continente.escalaZ;
      const wx = cx + (lx * continente.cosRot - lz * continente.sinRot);
      const wz = cz + (lx * continente.sinRot + lz * continente.cosRot);
      adicionarCandidato(wx, wz);
    }
  }

  // 3) Considera também o centro das maiores ilhas satélites
  for (const ilha of ctx.cacheMacro.mundoContinente.ilhasSatelite) {
    if (ilha.raio >= 240) {
      adicionarCandidato(ilha.cx, ilha.cz);
    }
  }

  // Seleção gulosa max-min: cada nova vila fica o mais longe possível das já escolhidas
  // e ganha bônus forte se trouxer um bioma ainda sem vila.
  const pontosEscolhidos: Array<{ x: number; z: number }> = [
    { x: vilaPrincipalX, z: vilaPrincipalZ },
  ];
  const biomasUsados = new Set<string>([biomaPrincipal]);
  const selecionados: CandidatoMacro[] = [];
  const indicesUsados = new Set<number>();

  for (let slot = 0; slot < totalExtras; slot++) {
    let melhorIdx = -1;
    let melhorScore = -Infinity;

    for (let i = 0; i < candidatos.length; i++) {
      if (indicesUsados.has(i)) continue;
      const c = candidatos[i];
      let minDist = Infinity;
      for (const p of pontosEscolhidos) {
        const d = Math.hypot(c.x - p.x, c.z - p.z);
        if (d < minDist) minDist = d;
      }
      if (minDist < 420) continue;
      const bonusBiomaNovo = biomasUsados.has(c.biomaId) ? 0 : 480;
      const score = minDist + bonusBiomaNovo - c.penalidade;
      if (score > melhorScore) {
        melhorScore = score;
        melhorIdx = i;
      }
    }

    if (melhorIdx < 0) break;
    indicesUsados.add(melhorIdx);
    const venc = candidatos[melhorIdx];
    selecionados.push(venc);
    pontosEscolhidos.push({ x: venc.x, z: venc.z });
    biomasUsados.add(venc.biomaId);
  }

  const nomesUsados = new Set<string>([
    gerarNomeVilaPorBioma(biomaPrincipal, 0),
  ]);
  const resultado: InfoVilaMapa[] = [];

  for (let i = 0; i < selecionados.length; i++) {
    const base = selecionados[i];
    const vilaId = idVilaPorSlot(i);
    const nome = gerarNomeVilaPorBioma(base.biomaId, i + 1, nomesUsados);
    nomesUsados.add(nome);

    resultado.push({
      vilaId,
      nome,
      mundoX: base.x + 0.5,
      mundoZ: base.z + 0.5,
      alturaBase: alturaNaLaje(Math.max(0.5, base.alturaBase)),
      biomaId: base.biomaId,
      ehPrincipal: false,
      corMapa: corHexTelhadoVilaBioma(base.biomaId),
    });
  }

  return resultado;
}
