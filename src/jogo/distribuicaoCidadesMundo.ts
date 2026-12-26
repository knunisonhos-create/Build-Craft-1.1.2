/**
 * Planejamento determinístico das 5 cidades muradas únicas espalhadas pelo mundo.
 *
 * Cada cidade recebe:
 *  - Arquétipo geográfico próprio:
 *      • 'rio'            → construída sobre um vale com rio principal passando pelo meio
 *      • 'montanha'       → construída no alto de uma montanha/crista com muralhas seguindo a encosta
 *      • 'floresta_plana' → construída na região mais plana de um bioma de floresta
 *      • 'desabitada'     → cidade especial totalmente desabitada, tomada por esqueletos e presa à meia-noite
 *      • 'costeira'       → cidade portuária na costa do continente de frente para o mar, com meia muralha
 *                           voltada para a terra e portos de madeira + navios médios voltados para o mar
 *  - Silhueta orgânica exclusiva (polígono de 12–16 vértices com raios e rotação próprios)
 *  - Paleta arquitetônica casada ao bioma onde foi fundada
 *  - Nome único em português
 *
 * O planejamento roda apenas sobre sondas macro (`avaliarIlhasNoPonto`, `amostrarEnvelopeMacro`,
 * `avaliarCampoRio`, `avaliarBiomaAncoras`), levando poucos milissegundos na inicialização.
 * A malha 3D e os micro-aplanamentos por casa são criados sob demanda ao se aproximar.
 */

import { LISTA_BIOMAS } from '../dados/biomas';
import {
  MUNDO_MAX_X,
  MUNDO_MAX_Z,
  MUNDO_MIN_X,
  MUNDO_MIN_Z,
  type ParametrosGeracao,
} from '../tipos';
import { amostrarEnvelopeMacro, obterOuCriarContextoMundo } from '../gen/geracao';
import { avaliarBiomaAncoras } from '../gen/mundo/biomasIlha';
import { obterCandidatosCidadeCosteiraMundo } from '../gen/mundo/cidadeCosteiraSpawn';
import { avaliarCampoRio } from '../gen/mundo/campoRios';
import { avaliarIlhasNoPonto } from '../gen/mundo/ilhas';
import { corHexTelhadoVilaBioma } from '../render/vilaPaletasBioma';
import { alturaNaLaje } from './iaVilaLogica';

export const TOTAL_CIDADES_MUNDO = 5;
export const RAIO_CONSTRUCAO_CIDADE = 280;
export const ALTURA_MAX_CIDADE_MONTANHA = 40;

export type ArquetipoCidade = 'rio' | 'montanha' | 'floresta_plana' | 'desabitada' | 'costeira';

export const BIOMAS_FLORESTA_CIDADE: ReadonlySet<string> = new Set([
  'floresta_temperada',
  'floresta_tropical',
  'floresta_outonal',
  'floresta_bambu',
  'taiga',
  'floresta_nevada',
]);

export interface InfoCidadeMapa {
  cidadeId: string;
  nome: string;
  arquetipo: ArquetipoCidade;
  /** true para a 4ª cidade especial (totalmente desabitada, esqueletos e tempo travado à meia-noite). */
  ehDesabitada?: boolean;
  /** Vetor unitário apontando do centro da cidade em direção ao mar aberto (apenas cidades costeiras). */
  direcaoMarX?: number;
  direcaoMarZ?: number;
  mundoX: number;
  mundoZ: number;
  alturaBase: number;
  biomaId: string;
  corMapa: string;
  raioMedio: number;
  rotacaoRad: number;
  /** Raios orgânicos em cada vértice do polígono da muralha (12–16 vértices distintos por cidade). */
  radiosPoligono: number[];
  semear: number;
}

const NOMES_POR_ARQUETIPO: Readonly<Record<ArquetipoCidade, readonly string[]>> = {
  rio: ['Cidadela da Correnteza', 'Porto de Pedra Alta', 'Várzea Murada', 'Bastião das Águas'],
  montanha: ['Coroa da Serra', 'Fortaleza do Cume', 'Alto de Granito', 'Cidadela das Nuvens'],
  floresta_plana: ['Clareira Real', 'Bastião do Bosque', 'Cidadela das Copas', 'Solar da Mata'],
  desabitada: ['Cidadela Esquecida', 'Ruínas da Meia-Noite', 'Fortaleza Assombrada', 'Bastilha das Sombras'],
  costeira: ['Porto Real', 'Angra das Muralhas', 'Baía dos Navegantes', 'Porto da Costa'],
};

const BIOMAS_EVITAR_CIDADE = new Set(['geleira', 'manguezal', 'pantano', 'costa_dunas', 'dunas_deserto']);

function gerarPrng(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/**
 * Gera um contorno poligonal orgânico único para cada cidade (12 a 16 vértices).
 * Cidades de rio tendem a ser levemente alongadas ao longo do curso d'água;
 * cidades de montanha seguem curvas irregulares de crista.
 */
function gerarSilhuetaCidade(
  arquetipo: ArquetipoCidade,
  semear: number,
  rotacaoBase: number,
): { raioMedio: number; rotacaoRad: number; radiosPoligono: number[] } {
  const rnd = gerarPrng(semear);
  const numVertices = arquetipo === 'montanha' ? 13 + Math.floor(rnd() * 3) : 12 + Math.floor(rnd() * 5);
  const raioMedio =
    arquetipo === 'montanha'
      ? 45 + rnd() * 5
      : arquetipo === 'rio'
        ? 48 + rnd() * 5
        : arquetipo === 'costeira'
          ? 52 + rnd() * 4
          : 46 + rnd() * 6;
  const alongamento =
    arquetipo === 'rio'
      ? 1.18 + rnd() * 0.14
      : arquetipo === 'costeira'
        ? 1.12 + rnd() * 0.10
        : arquetipo === 'desabitada'
          ? 1.10 + rnd() * 0.14
          : arquetipo === 'floresta_plana'
            ? 1.06 + rnd() * 0.12
            : 1.08 + rnd() * 0.14;
  const fase1 = rnd() * Math.PI * 2;
  const fase2 = rnd() * Math.PI * 2;
  const fase3 = rnd() * Math.PI * 2;
  const amp1 = 0.08 + rnd() * 0.08;
  const amp2 = 0.06 + rnd() * 0.07;

  const radiosPoligono: number[] = [];
  for (let i = 0; i < numVertices; i++) {
    const a = (i / numVertices) * Math.PI * 2;
    const elipse = Math.hypot(Math.cos(a) * alongamento, Math.sin(a) / Math.sqrt(alongamento));
    const onda =
      1 +
      Math.sin(a * 2 + fase1) * amp1 +
      Math.cos(a * 3 + fase2) * amp2 +
      Math.sin(a * 5 + fase3) * 0.035 +
      (rnd() - 0.5) * 0.05;
    radiosPoligono.push(Math.max(36, Math.min(62, raioMedio * elipse * onda)));
  }

  return {
    raioMedio,
    rotacaoRad: rotacaoBase,
    radiosPoligono,
  };
}

export interface PontoEvitar {
  x: number;
  z: number;
  distMin: number;
}

/**
 * Seleciona 5 locais épicos e distintos pelo mundo para as cidades muradas:
 *  1. Cidade no vale de um rio principal (com água atravessando a área)
 *  2. Cidade no alto de uma montanha/crista
 *  3. Cidade na região mais plana de um bioma de floresta
 *  4. Cidade especial totalmente desabitada (cheia de esqueletos e presa à meia-noite)
 *  5. Cidade costeira portuária na costa do continente de frente para o mar
 */
export function planejarCidadesNoMundo(
  parametros: ParametrosGeracao,
  spawnMundoX: number,
  spawnMundoZ: number,
  pontosEvitar: readonly PontoEvitar[] = [],
): InfoCidadeMapa[] {
  const ctx = obterOuCriarContextoMundo(parametros.seed, parametros);
  const seedNum = ctx.seedNum;
  const todasMassas = ctx.cacheMacro.mundoContinente.todasMassas;
  const continente = ctx.cacheMacro.mundoContinente.continente;
  const costaMundo = obterCandidatosCidadeCosteiraMundo(ctx, parametros);
  const costaAncora = costaMundo.melhor;

  interface CandidatoCidade {
    x: number;
    z: number;
    biomaId: string;
    alturaBlocos: number;
    alturaMontanha: number;
    maxH42: number;
    declive42: number;
    margemCosta: number;
    infCanal: number;
    infVale: number;
    ehRioPrincipal: boolean;
    tanX: number;
    tanZ: number;
    scoreRio: number;
    scoreMontanha: number;
    scoreFlorestaPlana: number;
    scoreDesabitada: number;
    scoreCosteira: number;
    direcaoMarX?: number;
    direcaoMarZ?: number;
    penalidade: number;
    decliveLocal: number;
  }

  const candidatos: CandidatoCidade[] = [];
  const candidatosCosteiros: CandidatoCidade[] = [];
  const avaliados = new Set<string>();

  const construirCandidato = (gx: number, gz: number): CandidatoCidade | null => {
    if (
      gx < MUNDO_MIN_X + 260 ||
      gx > MUNDO_MAX_X - 260 ||
      gz < MUNDO_MIN_Z + 260 ||
      gz > MUNDO_MAX_Z - 260
    ) {
      return null;
    }

    if (Math.hypot(gx - spawnMundoX, gz - spawnMundoZ) < 620) return null;
    if (
      parametros.iniciarPertoCidadeCosteira &&
      costaAncora &&
      Math.hypot(gx - costaAncora.x, gz - costaAncora.z) < 1120
    ) {
      return null;
    }
    for (let i = 0; i < pontosEvitar.length; i++) {
      const p = pontosEvitar[i];
      if (Math.hypot(gx - p.x, gz - p.z) < p.distMin) return null;
    }

    const amIlha = avaliarIlhasNoPonto(
      todasMassas,
      ctx.ctxIlhas,
      gx,
      gz,
      parametros.escalaRuido,
      parametros.nivelMar,
    );
    if (!amIlha.ehTerra || !amIlha.ilhaPrincipal || amIlha.margemCosta < 85) return null;

    const env = amostrarEnvelopeMacro(gx, gz, ctx, parametros);
    if (!env.ehTerra) return null;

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
    const biomaIdx = amBioma.bioma;
    const biomaId = LISTA_BIOMAS[biomaIdx]?.id ?? 'planicie';

    // Avalia declive aproximado no perímetro da muralha (raio 28)
    const eN = amostrarEnvelopeMacro(gx, gz - 28, ctx, parametros);
    const eS = amostrarEnvelopeMacro(gx, gz + 28, ctx, parametros);
    const eL = amostrarEnvelopeMacro(gx + 28, gz, ctx, parametros);
    const eO = amostrarEnvelopeMacro(gx - 28, gz, ctx, parametros);
    const hN = eN.alturaBlocos;
    const hS = eS.alturaBlocos;
    const hL = eL.alturaBlocos;
    const hO = eO.alturaBlocos;
    const minH = Math.min(hN, hS, hL, hO, env.alturaBlocos);
    const maxH = Math.max(hN, hS, hL, hO, env.alturaBlocos);
    const decliveLocal = maxH - minH;

    // Para pontos altos candidatos a cidade de montanha, amostra também o anel externo (±42)
    // para evitar picos estreitos cercados por precipícios de 40-50m.
    let minH42 = minH;
    let maxH42 = maxH;
    let avgH42 = (env.alturaBlocos + hN + hS + hL + hO) / 5;
    let foraTerra42 = !eN.ehTerra || !eS.ehTerra || !eL.ehTerra || !eO.ehTerra;
    if (env.alturaBlocos >= 12) {
      const eN42 = amostrarEnvelopeMacro(gx, gz - 42, ctx, parametros);
      const eS42 = amostrarEnvelopeMacro(gx, gz + 42, ctx, parametros);
      const eL42 = amostrarEnvelopeMacro(gx + 42, gz, ctx, parametros);
      const eO42 = amostrarEnvelopeMacro(gx - 42, gz, ctx, parametros);
      if (!eN42.ehTerra || !eS42.ehTerra || !eL42.ehTerra || !eO42.ehTerra) {
        foraTerra42 = true;
      }
      minH42 = Math.min(minH, eN42.alturaBlocos, eS42.alturaBlocos, eL42.alturaBlocos, eO42.alturaBlocos);
      maxH42 = Math.max(maxH, eN42.alturaBlocos, eS42.alturaBlocos, eL42.alturaBlocos, eO42.alturaBlocos);
      avgH42 =
        (env.alturaBlocos +
          hN +
          hS +
          hL +
          hO +
          eN42.alturaBlocos +
          eS42.alturaBlocos +
          eL42.alturaBlocos +
          eO42.alturaBlocos) /
        9;
    }
    const declive42 = maxH42 - minH42;

    // Procura o melhor sinal de rio no centro ou num raio curto de 24 tiles
    let rio = avaliarCampoRio(
      ctx.ctxCampoRios,
      gx,
      gz,
      env.alturaBlocos,
      amIlha.margemCosta,
      biomaIdx,
      parametros.numRios,
    );
    let bestInfCanal = rio.influenciaCanal;
    let bestInfVale = rio.influenciaVale;
    let rx = gx;
    let rz = gz;

    if (parametros.numRios > 0 && bestInfCanal < 0.25) {
      for (const [dx, dz] of [
        [20, 0],
        [-20, 0],
        [0, 20],
        [0, -20],
      ]) {
        const amR = avaliarCampoRio(
          ctx.ctxCampoRios,
          gx + dx,
          gz + dz,
          env.alturaBlocos,
          amIlha.margemCosta,
          biomaIdx,
          parametros.numRios,
        );
        if (amR.influenciaCanal > bestInfCanal) {
          bestInfCanal = amR.influenciaCanal;
          bestInfVale = amR.influenciaVale;
          rio = amR;
          rx = gx + dx;
          rz = gz + dz;
        }
      }
    }

    const penalidade =
      (BIOMAS_EVITAR_CIDADE.has(biomaId) ? 260 : 0) +
      (amIlha.ilhaPrincipal.ehContinente ? 0 : 180);

    // Pontuação para cidade de rio: quer canal real atravessando a área + vale suave/encosta moderada
    const scoreRio =
      (rio.ehRioPrincipal ? 520 : 0) +
      bestInfCanal * 460 +
      bestInfVale * 180 +
      Math.min(180, Math.max(0, 180 - Math.abs(decliveLocal - 6) * 14)) +
      (env.alturaBlocos >= 2 && env.alturaBlocos <= 18 ? 120 : -80) -
      penalidade;

    // Pontuação para cidade de montanha: quer cume/platô alto com boa sustentação no perímetro
    // (evita agulhas estreitas cercadas por precipícios de 40-50m ou cânions de rio).
    const penalidadeAbismo = Math.max(0, declive42 - 20) * 16;
    const ehMontanhaAlta = Math.max(env.alturaBlocos, avgH42) >= 18;
    const scoreMontanha =
      (ehMontanhaAlta ? 650 : 0) +
      minH42 * 18 +
      avgH42 * 20 +
      env.alturaBlocos * 8 +
      Math.min(110, declive42 * 6) -
      penalidadeAbismo -
      bestInfCanal * 420 -
      bestInfVale * 180 +
      (biomaId === 'pico_alpino' || biomaId === 'montanha_roxa' || biomaId === 'chapada' || biomaId === 'canion_vermelho'
        ? 240
        : 0) -
      (foraTerra42 ? 1200 : 0) -
      penalidade * 0.6;

    // Pontuação para cidade de floresta plana: quer estar em bioma de floresta E na área mais plana possível
    const ehFloresta = BIOMAS_FLORESTA_CIDADE.has(biomaId);
    const ehFlorestaNobre =
      biomaId === 'floresta_temperada' ||
      biomaId === 'floresta_outonal' ||
      biomaId === 'floresta_tropical' ||
      biomaId === 'floresta_bambu';
    const scoreFlorestaPlana =
      (ehFloresta ? 1600 : -900) +
      (ehFlorestaNobre ? 180 : 0) -
      decliveLocal * 120 -
      bestInfCanal * 240 +
      (env.alturaBlocos >= 2 && env.alturaBlocos <= 14 ? 80 : -40) -
      (amIlha.ilhaPrincipal.ehContinente ? 0 : 220);

    // Pontuação para a 4ª cidade especial desabitada: relevo moderado/dramático, bem afastada
    const scoreDesabitada =
      Math.min(180, Math.max(0, 180 - Math.abs(decliveLocal - 5) * 18)) +
      (env.alturaBlocos >= 3 && env.alturaBlocos <= 18 ? 140 : 40) +
      (biomaId === 'montanha_roxa' || biomaId === 'taiga' || biomaId === 'floresta_outonal' || biomaId === 'planicie'
        ? 160
        : 0) -
      bestInfCanal * 180 -
      penalidade * 0.8;

    return {
      x: bestInfCanal > 0.2 ? rx : gx,
      z: bestInfCanal > 0.2 ? rz : gz,
      biomaId,
      alturaBlocos: Math.max(0.5, env.alturaBlocos),
      alturaMontanha: Math.max(0.5, (env.alturaBlocos + avgH42) * 0.5),
      maxH42,
      declive42,
      margemCosta: amIlha.margemCosta,
      infCanal: bestInfCanal,
      infVale: bestInfVale,
      ehRioPrincipal: rio.ehRioPrincipal,
      tanX: rio.tanX,
      tanZ: rio.tanZ,
      scoreRio,
      scoreMontanha,
      scoreFlorestaPlana,
      scoreDesabitada,
      scoreCosteira: -9999,
      penalidade,
      decliveLocal,
    };
  };

  const avaliarPonto = (x: number, z: number): void => {
    const gx = Math.round(x);
    const gz = Math.round(z);
    const chave = `${Math.floor(gx / 90)},${Math.floor(gz / 90)}`;
    if (avaliados.has(chave)) return;
    avaliados.add(chave);
    const cand = construirCandidato(gx, gz);
    if (cand) candidatos.push(cand);
  };

  // Amostra âncoras internas + maciços tectônicos elevados + grade radial densa sobre o continente
  for (const a of continente.ancoras) {
    avaliarPonto(a.x, a.z);
  }
  for (const m of continente.macicos) {
    if (m.alturaBlocos < 20) continue;
    const mx = (m.x0 + m.x1) * 0.5;
    const mz = (m.z0 + m.z1) * 0.5;
    avaliarPonto(mx, mz);
    const off = Math.min(72, Math.max(28, m.raioBase * 0.42));
    avaliarPonto(mx + m.perpX * off, mz + m.perpZ * off);
    avaliarPonto(mx - m.perpX * off, mz - m.perpZ * off);
  }
  const cx = continente.cx;
  const cz = continente.cz;
  for (const frac of [0.18, 0.30, 0.42, 0.54, 0.66, 0.78]) {
    const nAng = Math.max(12, Math.round(28 * frac + 8));
    for (let k = 0; k < nAng; k++) {
      const ang = (k / nAng) * Math.PI * 2 + frac * 0.73;
      const r = continente.raio * frac;
      const lx = Math.cos(ang) * r * continente.escalaX;
      const lz = Math.sin(ang) * r * continente.escalaZ;
      const wx = cx + (lx * continente.cosRot - lz * continente.sinRot);
      const wz = cz + (lx * continente.sinRot + lz * continente.cosRot);
      avaliarPonto(wx, wz);
    }
  }
  // Complementa com varredura em torno do eixo de rios em grandes quadrantes internos
  for (let gy = -2; gy <= 2; gy++) {
    for (let gx = -2; gx <= 2; gx++) {
      avaliarPonto(cx + gx * 950, cz + gy * 950);
    }
  }

  // Fallback seguro se o filtro de pontos a evitar estiver muito apertado
  if (candidatos.length < TOTAL_CIDADES_MUNDO) {
    const rndFallback = gerarPrng(seedNum ^ 0x51a7c3);
    for (let k = 0; k < 32; k++) {
      const ang = rndFallback() * Math.PI * 2;
      const dist = 750 + rndFallback() * 2400;
      const wx = Math.round(cx + Math.cos(ang) * dist);
      const wz = Math.round(cz + Math.sin(ang) * dist);
      if (Math.hypot(wx - spawnMundoX, wz - spawnMundoZ) < 620) continue;
      if (
        parametros.iniciarPertoCidadeCosteira &&
        costaAncora &&
        Math.hypot(wx - costaAncora.x, wz - costaAncora.z) < 1120
      ) {
        continue;
      }
      const amIlha = avaliarIlhasNoPonto(
        todasMassas,
        ctx.ctxIlhas,
        wx,
        wz,
        parametros.escalaRuido,
        parametros.nivelMar,
      );
      if (!amIlha.ehTerra || !amIlha.ilhaPrincipal || amIlha.margemCosta < 48) continue;
      const env = amostrarEnvelopeMacro(wx, wz, ctx, parametros);
      if (!env.ehTerra) continue;
      const amBioma = avaliarBiomaAncoras(
        amIlha.ilhaPrincipal,
        ctx.ctxBiomas,
        wx,
        wz,
        amIlha.mascara,
        amIlha.margemCosta,
        parametros.temperaturaGlobal,
        parametros.umidadeGlobal,
      );
      const biomaId = LISTA_BIOMAS[amBioma.bioma]?.id ?? 'planicie';
      candidatos.push({
        x: wx,
        z: wz,
        biomaId,
        alturaBlocos: Math.max(1, env.alturaBlocos),
        alturaMontanha: Math.max(1, env.alturaBlocos),
        maxH42: Math.max(1, env.alturaBlocos),
        declive42: 4,
        margemCosta: amIlha.margemCosta,
        infCanal: 0,
        infVale: 0,
        ehRioPrincipal: false,
        tanX: 1,
        tanZ: 0,
        scoreRio: 100 - Math.abs(env.alturaBlocos - 6) * 5,
        scoreMontanha: env.alturaBlocos * 20,
        scoreFlorestaPlana: (BIOMAS_FLORESTA_CIDADE.has(biomaId) ? 1000 : 0) - Math.abs(env.alturaBlocos - 5) * 10,
        scoreDesabitada: 120 - Math.abs(env.alturaBlocos - 8) * 6,
        scoreCosteira: -9999,
        penalidade: 0,
        decliveLocal: 4,
      });
    }
  }

  // Reutiliza a varredura canônica da costa para a 5ª cidade portuária
  for (const cc of costaMundo.candidatos) {
    if (!parametros.iniciarPertoCidadeCosteira && Math.hypot(cc.x - spawnMundoX, cc.z - spawnMundoZ) < 620) {
      continue;
    }
    const ehAncoraPerto =
      Boolean(parametros.iniciarPertoCidadeCosteira && costaAncora) &&
      cc.x === costaAncora!.x &&
      cc.z === costaAncora!.z;
    let bloqueado = false;
    for (let i = 0; i < pontosEvitar.length; i++) {
      const p = pontosEvitar[i];
      const distMinPermitida = parametros.iniciarPertoCidadeCosteira
        ? Math.min(p.distMin, ehAncoraPerto ? 85 : 102)
        : p.distMin;
      if (Math.hypot(cc.x - p.x, cc.z - p.z) < distMinPermitida) {
        bloqueado = true;
        break;
      }
    }
    if (bloqueado) continue;

    candidatosCosteiros.push({
      x: cc.x,
      z: cc.z,
      biomaId: cc.biomaId,
      alturaBlocos: cc.alturaBlocos,
      alturaMontanha: cc.alturaBlocos,
      maxH42: cc.maxHTerra,
      declive42: cc.decliveCosta,
      margemCosta: cc.margemCosta,
      infCanal: 0,
      infVale: 0,
      ehRioPrincipal: false,
      tanX: cc.tanX,
      tanZ: cc.tanZ,
      direcaoMarX: cc.direcaoMarX,
      direcaoMarZ: cc.direcaoMarZ,
      scoreRio: -9999,
      scoreMontanha: -9999,
      scoreFlorestaPlana: -9999,
      scoreDesabitada: -9999,
      scoreCosteira: cc.scoreCosteira,
      penalidade: cc.penBioma,
      decliveLocal: cc.decliveCosta,
    });
  }

  const escolhidos: Array<{ cand: CandidatoCidade; arquetipo: ArquetipoCidade }> = [];
  const biomasUsados = new Set<string>();
  const usados = new Set<number>();

  const escolherMelhor = (
    arquetipo: ArquetipoCidade,
    minDistOutras: number,
    calcScore: (c: CandidatoCidade) => number,
  ): void => {
    let melhorIdx = -1;
    let melhorScore = -Infinity;
    for (let i = 0; i < candidatos.length; i++) {
      if (usados.has(i)) continue;
      const c = candidatos[i];
      let ok = true;
      for (let j = 0; j < escolhidos.length; j++) {
        if (Math.hypot(c.x - escolhidos[j].cand.x, c.z - escolhidos[j].cand.z) < minDistOutras) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      const bonusBioma = biomasUsados.has(c.biomaId) ? 0 : 180;
      const sc = calcScore(c) + bonusBioma;
      if (sc > melhorScore) {
        melhorScore = sc;
        melhorIdx = i;
      }
    }
    if (melhorIdx >= 0) {
      usados.add(melhorIdx);
      escolhidos.push({ cand: candidatos[melhorIdx], arquetipo });
      biomasUsados.add(candidatos[melhorIdx].biomaId);
    }
  };

  const respeitaDistanciaOutras = (px: number, pz: number, minDistOutras: number): boolean => {
    for (let j = 0; j < escolhidos.length; j++) {
      if (escolhidos[j].arquetipo === 'montanha') continue;
      if (Math.hypot(px - escolhidos[j].cand.x, pz - escolhidos[j].cand.z) < minDistOutras) {
        return false;
      }
    }
    return true;
  };

  /**
   * Se o ponto selecionado para a cidade de montanha estiver acima de 40m,
   * desloca encosta abaixo na própria montanha (descida de gradiente + varredura radial)
   * até encontrar um platô/ombro estável com altura <= ALTURA_MAX_CIDADE_MONTANHA.
   */
  const encontrarFlancoEstavelNoPico = (
    orig: CandidatoCidade,
    minDist: number,
  ): { cand: CandidatoCidade; qualidade: number } | null => {
    if (orig.alturaMontanha <= ALTURA_MAX_CIDADE_MONTANHA && orig.alturaBlocos <= ALTURA_MAX_CIDADE_MONTANHA) {
      const ehBiomaMont =
        orig.biomaId === 'pico_alpino' ||
        orig.biomaId === 'montanha_roxa' ||
        orig.biomaId === 'chapada' ||
        orig.biomaId === 'canion_vermelho';
      const qual =
        Math.min(35, orig.alturaMontanha) * 28 -
        Math.max(0, 22 - orig.alturaMontanha) * 55 -
        Math.max(0, orig.maxH42 - 44) * 32 -
        Math.max(0, orig.declive42 - 18) * 18 +
        (ehBiomaMont ? 220 : 0);
      return { cand: orig, qualidade: qual };
    }

    const pontosDescida: Array<{ x: number; z: number }> = [];
    const vistos = new Set<string>();
    const enfileirar = (px: number, pz: number): void => {
      const rx = Math.round(px);
      const rz = Math.round(pz);
      const k = `${Math.round(rx / 24)},${Math.round(rz / 24)}`;
      if (vistos.has(k)) return;
      vistos.add(k);
      pontosDescida.push({ x: rx, z: rz });
    };

    // 1. Descida iterativa pelo gradiente em passos de 24 tiles (com refino ao cruzar 40m)
    let curX = orig.x;
    let curZ = orig.z;
    let curH = orig.alturaBlocos;
    for (let passo = 0; passo < 42; passo++) {
      let proxX = curX;
      let proxZ = curZ;
      let proxH = curH;
      for (let d = 0; d < 12; d++) {
        const ang = (d / 12) * Math.PI * 2;
        const tx = Math.round(curX + Math.cos(ang) * 24);
        const tz = Math.round(curZ + Math.sin(ang) * 24);
        const env = amostrarEnvelopeMacro(tx, tz, ctx, parametros);
        if (!env.ehTerra) continue;
        if (env.alturaBlocos < proxH) {
          proxH = env.alturaBlocos;
          proxX = tx;
          proxZ = tz;
        }
        if (env.alturaBlocos <= ALTURA_MAX_CIDADE_MONTANHA + 4) {
          enfileirar(tx, tz);
        }
      }
      if (proxX === curX && proxZ === curZ) break;
      if (curH > ALTURA_MAX_CIDADE_MONTANHA && proxH <= ALTURA_MAX_CIDADE_MONTANHA) {
        let ax = curX;
        let az = curZ;
        let bx = proxX;
        let bz = proxZ;
        for (let b = 0; b < 4; b++) {
          const mx = Math.round((ax + bx) * 0.5);
          const mz = Math.round((az + bz) * 0.5);
          const envM = amostrarEnvelopeMacro(mx, mz, ctx, parametros);
          if (!envM.ehTerra || envM.alturaBlocos <= ALTURA_MAX_CIDADE_MONTANHA - 5) {
            bx = mx;
            bz = mz;
          } else {
            ax = mx;
            az = mz;
          }
          if (envM.ehTerra && envM.alturaBlocos <= ALTURA_MAX_CIDADE_MONTANHA + 2) {
            enfileirar(mx, mz);
          }
        }
      }
      curX = proxX;
      curZ = proxZ;
      curH = proxH;
      if (curH <= ALTURA_MAX_CIDADE_MONTANHA + 6) {
        enfileirar(curX, curZ);
      }
      if (curH <= ALTURA_MAX_CIDADE_MONTANHA - 14) break;
    }

    // 2. Varredura radial em 16 direções com bisseção exata onde cruza 40m (não pula faixas íngremes)
    const raiosBusca = [35, 70, 110, 155, 205, 260, 320, 390, 470, 560, 660, 770, 900];
    for (let d = 0; d < 16; d++) {
      const ang = (d / 16) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      let prevR = 0;
      let prevH = orig.alturaBlocos;
      for (let r = 0; r < raiosBusca.length; r++) {
        const distR = raiosBusca[r];
        const tx = Math.round(orig.x + ca * distR);
        const tz = Math.round(orig.z + sa * distR);
        const env = amostrarEnvelopeMacro(tx, tz, ctx, parametros);
        if (!env.ehTerra) break;
        if (prevH > ALTURA_MAX_CIDADE_MONTANHA && env.alturaBlocos <= ALTURA_MAX_CIDADE_MONTANHA) {
          let lo = prevR;
          let hi = distR;
          for (let b = 0; b < 4; b++) {
            const mid = (lo + hi) * 0.5;
            const mx = Math.round(orig.x + ca * mid);
            const mz = Math.round(orig.z + sa * mid);
            const envM = amostrarEnvelopeMacro(mx, mz, ctx, parametros);
            if (!envM.ehTerra || envM.alturaBlocos <= ALTURA_MAX_CIDADE_MONTANHA - 5) {
              hi = mid;
            } else {
              lo = mid;
            }
            if (envM.ehTerra && envM.alturaBlocos <= ALTURA_MAX_CIDADE_MONTANHA + 2) {
              enfileirar(mx, mz);
            }
          }
        }
        if (env.alturaBlocos <= ALTURA_MAX_CIDADE_MONTANHA + 4) {
          enfileirar(tx, tz);
          if (env.alturaBlocos <= ALTURA_MAX_CIDADE_MONTANHA - 14) break;
        }
        prevR = distR;
        prevH = env.alturaBlocos;
      }
    }

    let melhor: CandidatoCidade | null = null;
    let melhorScore = -Infinity;
    for (let i = 0; i < pontosDescida.length; i++) {
      const pt = pontosDescida[i];
      if (!respeitaDistanciaOutras(pt.x, pt.z, minDist)) continue;
      const cand = construirCandidato(pt.x, pt.z);
      if (!cand) continue;
      if (cand.alturaMontanha > ALTURA_MAX_CIDADE_MONTANHA || cand.alturaBlocos > ALTURA_MAX_CIDADE_MONTANHA) {
        continue;
      }
      const distOrig = Math.hypot(cand.x - orig.x, cand.z - orig.z);
      const ehBiomaMont =
        cand.biomaId === 'pico_alpino' ||
        cand.biomaId === 'montanha_roxa' ||
        cand.biomaId === 'chapada' ||
        cand.biomaId === 'canion_vermelho';
      // Prefere ombro estável entre 24–36m no macro, evitando cair para a várzea (<22m) ou encostar em paredão (>44m)
      const faixaIdeal = Math.min(35, cand.alturaMontanha) * 28 - Math.max(0, cand.alturaMontanha - 36) * 20;
      const penalBaixada = Math.max(0, 22 - cand.alturaMontanha) * 55;
      const penalDeclive42 = Math.max(0, cand.declive42 - 18) * 18;
      const penalPicoPerimetro = Math.max(0, cand.maxH42 - 44) * 32;
      const score =
        faixaIdeal -
        penalBaixada -
        penalDeclive42 -
        penalPicoPerimetro -
        cand.decliveLocal * 6 -
        distOrig * 0.04 -
        cand.infCanal * 450 -
        cand.infVale * 180 -
        cand.penalidade * 0.4 +
        (ehBiomaMont ? 220 : 0);
      if (score > melhorScore) {
        melhorScore = score;
        melhor = cand;
      }
    }
    return melhor ? { cand: melhor, qualidade: melhorScore } : null;
  };

  const deslocarMontanhaParaAlturaMaxima = (orig: CandidatoCidade): CandidatoCidade => {
    if (
      orig.alturaMontanha <= ALTURA_MAX_CIDADE_MONTANHA &&
      orig.alturaBlocos <= ALTURA_MAX_CIDADE_MONTANHA &&
      orig.maxH42 <= 44
    ) {
      return orig;
    }

    // Avalia primeiro o pico principal selecionado; se só tiver paredões extremos ou base muito baixa,
    // avalia também os próximos melhores picos do mundo para achar uma descida estável <= 40m.
    const picosParaTentar: CandidatoCidade[] = [orig];
    const extrasPicos = candidatos
      .filter(
        (c, idx) =>
          !usados.has(idx) &&
          Math.hypot(c.x - orig.x, c.z - orig.z) > 120 &&
          respeitaDistanciaOutras(c.x, c.z, 1200) &&
          c.alturaBlocos >= 24,
      )
      .sort((a, b) => b.scoreMontanha - a.scoreMontanha)
      .slice(0, 4);
    for (const ep of extrasPicos) picosParaTentar.push(ep);

    let melhorCand: CandidatoCidade | null = null;
    let melhorQualidade = -Infinity;
    for (const minDist of [1200, 700]) {
      for (let p = 0; p < picosParaTentar.length; p++) {
        const res = encontrarFlancoEstavelNoPico(picosParaTentar[p], minDist);
        if (!res) continue;
        if (res.qualidade > melhorQualidade) {
          melhorQualidade = res.qualidade;
          melhorCand = res.cand;
        }
        // Se o pico principal já achou um ombro limpo (24–38m sem paredão >45m), usa ele imediatamente
        if (
          p === 0 &&
          res.cand.alturaMontanha >= 24 &&
          res.cand.maxH42 <= 45 &&
          res.cand.declive42 <= 22
        ) {
          return res.cand;
        }
      }
      if (melhorCand !== null && melhorCand.alturaMontanha >= 22) {
        return melhorCand;
      }
    }
    if (melhorCand !== null) return melhorCand;

    // 3. Fallback entre os candidatos globais já mapeados abaixo de 40m
    let melhorGlobal: CandidatoCidade | null = null;
    let melhorGlobalScore = -Infinity;
    for (let i = 0; i < candidatos.length; i++) {
      if (usados.has(i)) continue;
      const c = candidatos[i];
      if (c.alturaMontanha > ALTURA_MAX_CIDADE_MONTANHA || c.alturaBlocos > ALTURA_MAX_CIDADE_MONTANHA) continue;
      if (!respeitaDistanciaOutras(c.x, c.z, 700)) continue;
      const sc =
        Math.min(35, c.alturaMontanha) * 26 -
        Math.max(0, 22 - c.alturaMontanha) * 40 -
        Math.max(0, c.declive42 - 14) * 16 -
        c.decliveLocal * 6 -
        c.infCanal * 400 -
        c.penalidade * 0.5;
      if (sc > melhorGlobalScore) {
        melhorGlobalScore = sc;
        melhorGlobal = c;
      }
    }
    return (
      melhorGlobal ?? {
        ...orig,
        alturaBlocos: Math.min(orig.alturaBlocos, ALTURA_MAX_CIDADE_MONTANHA),
        alturaMontanha: Math.min(orig.alturaMontanha, ALTURA_MAX_CIDADE_MONTANHA),
      }
    );
  };

  // Cidade 1: na região mais plana do bioma floresta (prioridade máxima para garantir bioma + planicidade)
  escolherMelhor('floresta_plana', 1200, (c) => c.scoreFlorestaPlana);
  // Cidade 2: no vale de um rio principal
  escolherMelhor('rio', 1400, (c) => c.scoreRio);
  // Cidade 3: no alto de uma montanha, limitada a no máximo 40m acima do mar
  escolherMelhor('montanha', 1400, (c) => c.scoreMontanha);
  let idxMontanha = escolhidos.findIndex((e) => e.arquetipo === 'montanha');
  if (idxMontanha >= 0) {
    const candMont = deslocarMontanhaParaAlturaMaxima(escolhidos[idxMontanha].cand);
    if (candMont.alturaMontanha < 18) {
      // Tenta distância um pouco menor (ainda bem >= 500m) para não sacrificar uma montanha real
      let melhorDistMenor: CandidatoCidade | null = null;
      let melhorSc = -Infinity;
      for (let i = 0; i < candidatos.length; i++) {
        if (usados.has(i)) continue;
        const c = candidatos[i];
        if (!respeitaDistanciaOutras(c.x, c.z, 900)) continue;
        if (c.scoreMontanha > melhorSc) {
          melhorSc = c.scoreMontanha;
          melhorDistMenor = c;
        }
      }
      if (melhorDistMenor) {
        const candAlt = deslocarMontanhaParaAlturaMaxima(melhorDistMenor);
        escolhidos[idxMontanha].cand =
          candAlt.alturaMontanha > candMont.alturaMontanha ? candAlt : candMont;
      } else {
        escolhidos[idxMontanha].cand = candMont;
      }
    } else {
      escolhidos[idxMontanha].cand = candMont;
    }
    biomasUsados.add(escolhidos[idxMontanha].cand.biomaId);
  }
  // Cidade 4: cidade especial totalmente desabitada (cheia de esqueletos, presa à meia-noite)
  escolherMelhor('desabitada', 1400, (c) => c.scoreDesabitada);

  // Cidade 5: cidade costeira portuária na costa do continente de frente para o mar
  const escolherCosteira = (minDistOutras: number): boolean => {
    let melhorCand: CandidatoCidade | null = null;
    let melhorScore = -Infinity;
    for (let i = 0; i < candidatosCosteiros.length; i++) {
      const c = candidatosCosteiros[i];
      let ok = true;
      for (let j = 0; j < escolhidos.length; j++) {
        if (Math.hypot(c.x - escolhidos[j].cand.x, c.z - escolhidos[j].cand.z) < minDistOutras) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      const bonusBioma = biomasUsados.has(c.biomaId) ? 0 : 140;
      const bonusAncoraPerto =
        parametros.iniciarPertoCidadeCosteira &&
        costaAncora &&
        c.x === costaAncora.x &&
        c.z === costaAncora.z
          ? 100000
          : 0;
      const sc = c.scoreCosteira + bonusBioma + bonusAncoraPerto;
      if (sc > melhorScore) {
        melhorScore = sc;
        melhorCand = c;
      }
    }
    if (melhorCand) {
      escolhidos.push({ cand: melhorCand, arquetipo: 'costeira' });
      biomasUsados.add(melhorCand.biomaId);
      return true;
    }
    return false;
  };
  if (!escolherCosteira(1100)) {
    escolherCosteira(500);
  }

  // Se a distância mínima impediu escolher 5, relaxa o limite para garantir exatamente TOTAL_CIDADES_MUNDO cidades
  if (escolhidos.length < TOTAL_CIDADES_MUNDO) {
    const arqs: ArquetipoCidade[] = ['floresta_plana', 'rio', 'montanha', 'desabitada', 'costeira'];
    while (escolhidos.length < TOTAL_CIDADES_MUNDO && (usados.size < candidatos.length || candidatosCosteiros.length > 0)) {
      const arq = arqs.find((a) => !escolhidos.some((e) => e.arquetipo === a)) ?? 'desabitada';
      if (arq === 'costeira' && escolherCosteira(250)) {
        continue;
      }
      const antes = escolhidos.length;
      escolherMelhor(arq, 500, (c) =>
        arq === 'montanha'
          ? c.scoreMontanha
          : arq === 'floresta_plana'
            ? c.scoreFlorestaPlana
            : arq === 'desabitada'
              ? c.scoreDesabitada
              : c.scoreRio,
      );
      if (escolhidos.length === antes) break;
      if (arq === 'montanha') {
        const iM = escolhidos.findIndex((e) => e.arquetipo === 'montanha');
        if (iM >= 0) {
          escolhidos[iM].cand = deslocarMontanhaParaAlturaMaxima(escolhidos[iM].cand);
        }
      }
    }
  }

  const nomesUsados = new Set<string>();
  const resultado: InfoCidadeMapa[] = [];

  for (let i = 0; i < escolhidos.length; i++) {
    const { cand, arquetipo } = escolhidos[i];
    const semearCidade = (seedNum ^ (0x9e3779b9 * (i + 1) + 0x2c1b3c6d)) >>> 0;
    const rnd = gerarPrng(semearCidade);

    // Alinha cidade de rio com a direção tangente do canal e costeira com a direção do mar; outras ganham rotação própria
    const rotBase =
      arquetipo === 'costeira' && cand.direcaoMarX !== undefined && cand.direcaoMarZ !== undefined
        ? Math.atan2(cand.direcaoMarZ, cand.direcaoMarX)
        : cand.infCanal > 0.15 && Math.hypot(cand.tanX, cand.tanZ) > 0.1
          ? Math.atan2(cand.tanZ, cand.tanX) + (rnd() - 0.5) * 0.35
          : rnd() * Math.PI * 2;
    const silhueta = gerarSilhuetaCidade(arquetipo, semearCidade, rotBase);

    const poolNomes = NOMES_POR_ARQUETIPO[arquetipo];
    let nome = poolNomes[i % poolNomes.length];
    for (let k = 0; k < poolNomes.length; k++) {
      const candNome = poolNomes[(Math.floor(rnd() * poolNomes.length) + k) % poolNomes.length];
      if (!nomesUsados.has(candNome)) {
        nome = candNome;
        break;
      }
    }
    nomesUsados.add(nome);

    const ehDesabitada = arquetipo === 'desabitada';
    resultado.push({
      cidadeId: ehDesabitada ? 'cidade_desabitada' : arquetipo === 'costeira' ? 'cidade_costeira' : `cidade_${i + 1}`,
      nome,
      arquetipo,
      ehDesabitada,
      ...(arquetipo === 'costeira'
        ? {
            direcaoMarX: cand.direcaoMarX ?? Math.cos(rotBase),
            direcaoMarZ: cand.direcaoMarZ ?? Math.sin(rotBase),
          }
        : {}),
      mundoX: cand.x + 0.5,
      mundoZ: cand.z + 0.5,
      alturaBase: alturaNaLaje(
        Math.max(0.5, arquetipo === 'montanha' ? cand.alturaMontanha : cand.alturaBlocos),
      ),
      biomaId: cand.biomaId,
      corMapa: ehDesabitada ? '#7e22ce' : corHexTelhadoVilaBioma(cand.biomaId),
      raioMedio: silhueta.raioMedio,
      rotacaoRad: silhueta.rotacaoRad,
      radiosPoligono: silhueta.radiosPoligono,
      semear: semearCidade,
    });
  }

  return resultado;
}

/**
 * Testa se um ponto global (mundoX, mundoZ) está dentro do polígono da muralha de uma cidade.
 * `folgaExtra` > 0 expande levemente a margem; < 0 exige estar bem para dentro do portão.
 */
export function estaDentroPoligonoCidade(
  info: Pick<InfoCidadeMapa, 'mundoX' | 'mundoZ' | 'rotacaoRad' | 'radiosPoligono'>,
  mundoX: number,
  mundoZ: number,
  folgaExtra = 0,
): boolean {
  const n = info.radiosPoligono.length;
  if (n < 3) return false;
  const dx = mundoX - info.mundoX;
  const dz = mundoZ - info.mundoZ;
  const cos = Math.cos(-info.rotacaoRad);
  const sin = Math.sin(-info.rotacaoRad);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  const dist = Math.hypot(lx, lz);
  const ang = ((Math.atan2(lz, lx) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const pos = (ang / (Math.PI * 2)) * n;
  const i0 = Math.floor(pos) % n;
  const i1 = (i0 + 1) % n;
  const t = pos - Math.floor(pos);
  const raioInterp = info.radiosPoligono[i0] * (1 - t) + info.radiosPoligono[i1] * t;
  return dist <= raioInterp + folgaExtra;
}

/**
 * Avança rapidamente o relógio rumo à meia-noite (00:00) enquanto o jogador está
 * dentro da 4ª cidade especial desabitada, travando em 0 ao chegar.
 */
export function avancarRelogioParaMeiaNoite(
  horaAtual: number,
  dt: number,
  velocidadeHorasPorSeg = 14,
): number {
  const h = ((horaAtual % 24) + 24) % 24;
  if (h < 0.02 || h > 23.98) return 0;
  const distAteMeiaNoite = 24 - h;
  const passo = Math.min(distAteMeiaNoite, Math.max(0, dt) * velocidadeHorasPorSeg);
  const nova = (h + passo) % 24;
  return nova < 0.02 || nova > 23.98 ? 0 : nova;
}

