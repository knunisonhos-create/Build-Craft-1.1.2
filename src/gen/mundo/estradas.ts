/**
 * Sistema de estradas mundiais ligando as 10 vilas e 5 cidades muradas (sem dependência de Three.js).
 *
 * Etapa 1: Grafo topológico de ligações (regras de proximidade por tipo, deduplicação mútua,
 *          união de redes desconexas no mesmo continente e proibição de travessia de mar).
 * Etapa 2: Traçado A* em grade de ~16 blocos fora da thread principal, contorno de relevo/montanhas,
 *          travessia reta de rios no trecho mais estreito, reaproveitamento de estradas existentes,
 *          suavização sem sair da terra válida e desvio de ruínas, bandidos, cavernas e cristais.
 * Etapa 3: Indexação espacial por chunk (para carimbo de terreno e remoção de props).
 */

import type { InfoCidadeMapa } from '../../jogo/distribuicaoCidadesMundo';
import type { InfoVilaMapa } from '../../jogo/distribuicaoVilasMundo';
import {
  ALTURA_AGUA_MAR,
  ALTURA_LAJE,
  MUNDO_MAX_X,
  MUNDO_MAX_Z,
  MUNDO_MIN_X,
  MUNDO_MIN_Z,
  TAMANHO_CHUNK,
  blocosParaLajes,
  type CristalSombrioPlanejado,
  type EntradaRequisicaoEstradas,
  type EstradaSerializada,
  type ParametrosGeracao,
  type PlanoEstradasSerializado,
  type PonteEstradaSerializada,
  type PontoEstradaSerializado,
  type SegmentoEstradaLocal,
} from '../../tipos';
import { hashSeed } from '../ruido';
import {
  criarContextoGeracaoMundo,
  obterPlanoCavernasMundo,
  type ContextoGeracaoMundo,
} from './alturaChunk';
import { avaliarLagoaOuOasisNoPonto } from './aguaChunk';
import { avaliarBiomaAncoras } from './biomasIlha';
import { avaliarCampoRio } from './campoRios';
import type { PlanoCavernasMundo } from './cavernas';
import { calcularSilhuetaEPortaoCidade } from './cidadePortao';
import { planejarCristaisSombriosNoMundo } from './cristaisSombriosMundo';
import { avaliarEnvelopeNoPonto } from './envelope';
import { avaliarIlhasNoPonto } from './ilhas';

/** Raio externo do acesso principal da vila (logo fora do anel de estacas r=12.2 e dentro do platô r=20.5). */
export const RAIO_ENTRADA_VILA_ESTRADA = 15.5;

/** Passo (em blocos) da grade macro usada para provar conectividade terrestre sem cruzar o mar. */
export const PASSO_GRADE_CONTINENTE_ESTRADA = 32;

/** Passo (em blocos) da grade do A* de traçado de estradas (Etapa 2). */
export const PASSO_GRADE_A_STAR_ESTRADA = 16;

/** Largura em blocos do leito carimbado da estrada no terreno (3 blocos). */
export const LARGURA_ESTRADA_BLOCOS = 3;

/** Meia largura exata (em blocos) do leito carimbado (cobre 3 tiles centrados). */
export const MEIA_LARGURA_LEITO_ESTRADA = 1.48;

/** Largura padrão da ponte de madeira sobre rios. */
export const LARGURA_PONTE_ESTRADA = 3.2;

/** Margem ao redor do chunk (em blocos) ao indexar segmentos para geração com halo (HALO=32 + talude máx 14 + folga). */
export const MARGEM_INDEX_CHUNK_ESTRADA = 48;

export type TipoLugarEstrada = 'vila' | 'cidade';

export interface NoLugarEstrada {
  id: string;
  origemId: string;
  tipo: TipoLugarEstrada;
  nome: string;
  centroX: number;
  centroZ: number;
  acessoX: number;
  acessoZ: number;
  outX: number;
  outZ: number;
  alturaBase: number;
  componenteTerra: number;
  origemVila?: InfoVilaMapa;
  origemCidade?: InfoCidadeMapa;
}

export type MotivoArestaEstrada =
  | 'pedido_vila'
  | 'pedido_cidade'
  | 'mutua'
  | 'unir_rede';

export interface ArestaEstradaGrafo {
  id: string;
  deId: string;
  paraId: string;
  distanciaCentros: number;
  motivo: MotivoArestaEstrada;
}

export interface ResultadoGrafoEstradas {
  lugares: NoLugarEstrada[];
  arestas: ArestaEstradaGrafo[];
  componentesTerraDistintos: number;
}

export interface ObstaculoCirculoEstrada {
  x: number;
  z: number;
  raio: number;
}

export interface ObstaculoCaixaEstrada {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface PlanoEstradasMundo extends PlanoEstradasSerializado {
  lugares: NoLugarEstrada[];
  arestas: ArestaEstradaGrafo[];
  segmentosPorChunk: Map<string, SegmentoEstradaLocal[]>;
}

export interface AmostradoresTerrenoEstrada {
  amostrarAltura: (mx: number, mz: number) => number;
  amostrarAgua: (mx: number, mz: number) => boolean;
  ehTerraFirme: (mx: number, mz: number) => boolean;
  ehMontanha?: (mx: number, mz: number) => boolean;
  /** Quando verdadeiro, indica lago/lagoa/oásis/poça — estradas devem contornar em vez de construir ponte. */
  ehLago?: (mx: number, mz: number) => boolean;
}

const BIOMAS_MONTANHA_SET = new Set<number>([7, 16, 17, 21, 22]); // montanha_roxa, chapada, canion, pico_alpino, terras_vulcanicas

/**
 * Resolve a entrada principal determinística de uma vila com base na geometria real de `src/render/vila.ts`.
 *
 * Divergência documentada: vilas nível 1 não possuem uma única "entrada principal" explícita no código —
 * possuem 4 aberturas simétricas nas estacas (`0`, `π/2`, `π`, `3π/2` no raio `12.2`), 5 casas em `r=8.4`
 * (`0.35 + i*2π/5`) e a horta em `ang = 0.35 + π/5` (`~0.978 rad`, `r=12.6`).
 * Abertura `-Z` (`3π/2`) e `-X` (`π`) ficam entre casas e opostas à horta; `+X` (`0`) é livre fora da horta;
 * `+Z` (`π/2`) passa atrás da casa 1. Escolhemos a abertura cardinal seca/suave de menor penalidade.
 */
export function resolverEntradaVila(
  vila: InfoVilaMapa,
  amostrarAltura?: (mx: number, mz: number) => number,
  amostrarAgua?: (mx: number, mz: number) => boolean,
): { acessoX: number; acessoZ: number; outX: number; outZ: number } {
  const candidatas: ReadonlyArray<{ ang: number; penGeometria: number }> = [
    { ang: Math.PI * 1.5, penGeometria: 0 },
    { ang: Math.PI, penGeometria: 1.5 },
    { ang: 0, penGeometria: 3.0 },
    { ang: Math.PI * 0.5, penGeometria: 8.0 },
  ];

  let melhorAng = candidatas[0].ang;
  let melhorScore = Infinity;

  for (let i = 0; i < candidatas.length; i++) {
    const c = candidatas[i];
    const ox = Math.cos(c.ang);
    const oz = Math.sin(c.ang);
    let penAgua = 0;
    let penDeclive = 0;
    if (amostrarAgua) {
      for (const dist of [15, 22, 28]) {
        if (amostrarAgua(vila.mundoX + ox * dist, vila.mundoZ + oz * dist)) {
          penAgua += 500;
        }
      }
    }
    if (amostrarAltura) {
      const h20 = amostrarAltura(vila.mundoX + ox * 20, vila.mundoZ + oz * 20);
      const h28 = amostrarAltura(vila.mundoX + ox * 28, vila.mundoZ + oz * 28);
      penDeclive = Math.abs(h20 - vila.alturaBase) * 3 + Math.abs(h28 - h20) * 2;
    }
    const score = c.penGeometria + penAgua + penDeclive;
    if (score < melhorScore) {
      melhorScore = score;
      melhorAng = c.ang;
    }
  }

  const outX = Math.cos(melhorAng);
  const outZ = Math.sin(melhorAng);
  return {
    acessoX: vila.mundoX + outX * RAIO_ENTRADA_VILA_ESTRADA,
    acessoZ: vila.mundoZ + outZ * RAIO_ENTRADA_VILA_ESTRADA,
    outX,
    outZ,
  };
}

/**
 * Monta amostradores macro puros (altura, água, terra firme e montanha) a partir do contexto do mundo.
 */
export function criarAmostradoresMacroMundo(
  ctx: ContextoGeracaoMundo,
  parametros: ParametrosGeracao,
): AmostradoresTerrenoEstrada & {
  avaliarCelulaAStar: (mx: number, mz: number) => {
    ehTerra: boolean;
    ehAgua: boolean;
    ehLago: boolean;
    ehMontanha: boolean;
    alturaBlocos: number;
  };
} {
  const todasMassas = ctx.cacheMacro.mundoContinente.todasMassas;

  const avaliarPonto = (mx: number, mz: number) => {
    const il = avaliarIlhasNoPonto(
      todasMassas,
      ctx.ctxIlhas,
      mx,
      mz,
      parametros.escalaRuido,
      parametros.nivelMar,
    );
    if (!il.ehTerra || !il.ilhaPrincipal) {
      return { ehTerra: false, ehAgua: true, ehLago: false, ehMontanha: false, alturaBlocos: 0.25 };
    }
    const amBioma = avaliarBiomaAncoras(
      il.ilhaPrincipal,
      ctx.ctxBiomas,
      mx,
      mz,
      il.mascara,
      il.margemCosta,
      parametros.temperaturaGlobal,
      parametros.umidadeGlobal,
    );
    const env = avaliarEnvelopeNoPonto(
      il.ilhaPrincipal,
      ctx.ctxEnvelope,
      mx,
      mz,
      il.mascara,
      parametros.escalaRuido,
      amBioma.altMaxRaroBioma,
    );
    const rio = avaliarCampoRio(
      ctx.ctxCampoRios,
      mx,
      mz,
      env.envelopeBlocos,
      il.margemCosta,
      amBioma.bioma,
      parametros.numRios,
    );
    const resLago = avaliarLagoaOuOasisNoPonto(
      ctx.ctxAgua.ruidoLago,
      ctx.seedNum,
      mx,
      mz,
      amBioma.bioma,
      amBioma.umidade,
      env.envelopeBlocos,
      il.mascara,
    );
    const ehRio = rio.ehRioPrincipal || rio.ehAfluente || rio.influenciaCanal >= 0.45;
    const ehLago = !ehRio && (resLago.ehLagoa || resLago.ehOasis);
    const ehAgua = ehRio || ehLago;
    const ehMontanha = BIOMAS_MONTANHA_SET.has(amBioma.bioma) || env.mascaraEscarpa > 0.25;
    return {
      ehTerra: true,
      ehAgua,
      ehLago,
      ehMontanha,
      alturaBlocos: Math.max(0.5, env.envelopeBlocos),
    };
  };

  return {
    ehTerraFirme: (mx, mz) => {
      const il = avaliarIlhasNoPonto(
        todasMassas,
        ctx.ctxIlhas,
        mx,
        mz,
        parametros.escalaRuido,
        parametros.nivelMar,
      );
      return il.ehTerra && il.ilhaPrincipal !== null;
    },
    amostrarAltura: (mx, mz) => avaliarPonto(mx, mz).alturaBlocos,
    amostrarAgua: (mx, mz) => avaliarPonto(mx, mz).ehAgua,
    ehLago: (mx, mz) => avaliarPonto(mx, mz).ehLago,
    ehMontanha: (mx, mz) => avaliarPonto(mx, mz).ehMontanha,
    avaliarCelulaAStar: avaliarPonto,
  };
}

/**
 * Converte as 10 vilas e 5 cidades nos nós do grafo de estradas com seus pontos reais de entrada/portão.
 */
export function construirLugaresEstrada(
  vilas: readonly InfoVilaMapa[],
  cidades: readonly InfoCidadeMapa[],
  amostrarAltura?: (mx: number, mz: number) => number,
  amostrarAgua?: (mx: number, mz: number) => boolean,
): NoLugarEstrada[] {
  const lugares: NoLugarEstrada[] = [];

  for (let i = 0; i < vilas.length; i++) {
    const v = vilas[i];
    const ent = resolverEntradaVila(v, amostrarAltura, amostrarAgua);
    lugares.push({
      id: `vila:${v.vilaId}`,
      origemId: v.vilaId,
      tipo: 'vila',
      nome: v.nome,
      centroX: v.mundoX,
      centroZ: v.mundoZ,
      acessoX: ent.acessoX,
      acessoZ: ent.acessoZ,
      outX: ent.outX,
      outZ: ent.outZ,
      alturaBase: v.alturaBase,
      componenteTerra: -1,
      origemVila: v,
    });
  }

  for (let i = 0; i < cidades.length; i++) {
    const c = cidades[i];
    const altFn = amostrarAltura ?? (() => c.alturaBase);
    const aguaFn = amostrarAgua ?? (() => false);
    const portao = calcularSilhuetaEPortaoCidade(c, altFn, aguaFn);
    lugares.push({
      id: `cidade:${c.cidadeId}`,
      origemId: c.cidadeId,
      tipo: 'cidade',
      nome: c.nome,
      centroX: c.mundoX,
      centroZ: c.mundoZ,
      acessoX: portao.pontoAcessoPortao.mundoX,
      acessoZ: portao.pontoAcessoPortao.mundoZ,
      outX: portao.outX,
      outZ: portao.outZ,
      alturaBase: portao.altBaseCidade,
      componenteTerra: -1,
      origemCidade: c,
    });
  }

  return lugares;
}

/**
 * Rotula o componente terrestre conectado (sem atravessar o mar) de cada lugar usando
 * flood-fill 4-vizinhos em uma grade macro de 32 blocos restrita à caixa dos lugares.
 */
export function atribuirComponentesTerraPorContinente(
  lugares: NoLugarEstrada[],
  ehTerraFirme: (mx: number, mz: number) => boolean,
  passo = PASSO_GRADE_CONTINENTE_ESTRADA,
): number {
  if (lugares.length === 0) return 0;

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < lugares.length; i++) {
    const l = lugares[i];
    if (l.acessoX < minX) minX = l.acessoX;
    if (l.acessoX > maxX) maxX = l.acessoX;
    if (l.acessoZ < minZ) minZ = l.acessoZ;
    if (l.acessoZ > maxZ) maxZ = l.acessoZ;
  }
  const gx0 = Math.max(MUNDO_MIN_X, Math.floor((minX - 256) / passo) * passo);
  const gx1 = Math.min(MUNDO_MAX_X, Math.ceil((maxX + 256) / passo) * passo);
  const gz0 = Math.max(MUNDO_MIN_Z, Math.floor((minZ - 256) / passo) * passo);
  const gz1 = Math.min(MUNDO_MAX_Z, Math.ceil((maxZ + 256) / passo) * passo);

  const cols = Math.max(1, Math.floor((gx1 - gx0) / passo) + 1);
  const rows = Math.max(1, Math.floor((gz1 - gz0) / passo) + 1);
  const total = cols * rows;
  const estado = new Int32Array(total);

  const celulaDe = (x: number, z: number): [number, number] => [
    Math.max(0, Math.min(cols - 1, Math.round((x - gx0) / passo))),
    Math.max(0, Math.min(rows - 1, Math.round((z - gz0) / passo))),
  ];

  const celulaLugar = new Int32Array(lugares.length);
  const porCelula = new Map<number, number[]>();
  for (let i = 0; i < lugares.length; i++) {
    const l = lugares[i];
    l.componenteTerra = -1;
    let [cx, cz] = celulaDe(l.acessoX, l.acessoZ);
    if (!ehTerraFirme(gx0 + cx * passo, gz0 + cz * passo)) {
      const [ccx, ccz] = celulaDe(l.centroX, l.centroZ);
      if (ehTerraFirme(gx0 + ccx * passo, gz0 + ccz * passo)) {
        cx = ccx;
        cz = ccz;
      }
    }
    const idx = cz * cols + cx;
    celulaLugar[i] = idx;
    let bucket = porCelula.get(idx);
    if (!bucket) {
      bucket = [];
      porCelula.set(idx, bucket);
    }
    bucket.push(i);
  }

  let numComponentes = 0;
  const fila = new Int32Array(total);

  for (let i = 0; i < lugares.length; i++) {
    if (lugares[i].componenteTerra >= 0) continue;
    const compId = numComponentes++;
    lugares[i].componenteTerra = compId;

    const startIdx = celulaLugar[i];
    if (estado[startIdx] !== 0) {
      if (estado[startIdx] > 0) {
        lugares[i].componenteTerra = estado[startIdx] - 1;
        numComponentes--;
      }
      continue;
    }

    const startX = gx0 + (startIdx % cols) * passo;
    const startZ = gz0 + Math.floor(startIdx / cols) * passo;
    if (!ehTerraFirme(startX, startZ)) {
      estado[startIdx] = -1;
      continue;
    }

    let head = 0;
    let tail = 0;
    estado[startIdx] = compId + 1;
    fila[tail++] = startIdx;

    while (head < tail) {
      const cur = fila[head++];
      const bucket = porCelula.get(cur);
      if (bucket) {
        for (let b = 0; b < bucket.length; b++) {
          lugares[bucket[b]].componenteTerra = compId;
        }
      }

      const cx = cur % cols;
      const cz = Math.floor(cur / cols);
      const viz: number[] = [];
      if (cx > 0) viz.push(cur - 1);
      if (cx + 1 < cols) viz.push(cur + 1);
      if (cz > 0) viz.push(cur - cols);
      if (cz + 1 < rows) viz.push(cur + cols);

      for (let v = 0; v < viz.length; v++) {
        const ni = viz[v];
        if (estado[ni] !== 0) continue;
        const nx = gx0 + (ni % cols) * passo;
        const nz = gz0 + Math.floor(ni / cols) * passo;
        if (!ehTerraFirme(nx, nz)) {
          estado[ni] = -1;
          continue;
        }
        estado[ni] = compId + 1;
        fila[tail++] = ni;
      }
    }
  }

  return numComponentes;
}

/**
 * Etapa 1: Constrói o grafo não-direcionado de ligações entre vilas e cidades.
 */
export function planejarGrafoLigacoesEstradas(
  lugaresEntrada: ReadonlyArray<NoLugarEstrada>,
): ResultadoGrafoEstradas {
  const lugares = lugaresEntrada.map((l) => ({ ...l }));
  const n = lugares.length;
  if (n <= 1) {
    return {
      lugares,
      arestas: [],
      componentesTerraDistintos: n === 1 ? 1 : 0,
    };
  }

  const distEntre = (i: number, j: number): number =>
    Math.hypot(lugares[i].centroX - lugares[j].centroX, lugares[i].centroZ - lugares[j].centroZ);

  const pedidosPorPar = new Map<
    string,
    { a: number; b: number; dist: number; pediuA: boolean; pediuB: boolean; origemTipo: TipoLugarEstrada }
  >();

  const registrarPedido = (de: number, para: number): void => {
    const a = de < para ? de : para;
    const b = de < para ? para : de;
    const chave = `${a}:${b}`;
    let entry = pedidosPorPar.get(chave);
    if (!entry) {
      entry = {
        a,
        b,
        dist: distEntre(a, b),
        pediuA: false,
        pediuB: false,
        origemTipo: lugares[de].tipo,
      };
      pedidosPorPar.set(chave, entry);
    }
    if (de === a) entry.pediuA = true;
    else entry.pediuB = true;
  };

  for (let i = 0; i < n; i++) {
    const u = lugares[i];
    const cotas = u.tipo === 'vila' ? 2 : 1;
    const vizinhos: Array<{ idx: number; dist: number; id: string }> = [];
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      if (lugares[j].componenteTerra !== u.componenteTerra) continue;
      vizinhos.push({ idx: j, dist: distEntre(i, j), id: lugares[j].id });
    }
    vizinhos.sort((x, y) => x.dist - y.dist || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
    const qtd = Math.min(cotas, vizinhos.length);
    for (let k = 0; k < qtd; k++) {
      registrarPedido(i, vizinhos[k].idx);
    }
  }

  const pai = new Int32Array(n);
  for (let i = 0; i < n; i++) pai[i] = i;
  const find = (x: number): number => {
    let r = x;
    while (pai[r] !== r) r = pai[r];
    let cur = x;
    while (pai[cur] !== r) {
      const p = pai[cur];
      pai[cur] = r;
      cur = p;
    }
    return r;
  };
  const union = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) pai[rb] = ra;
  };

  const arestas: ArestaEstradaGrafo[] = [];
  const paresOrdenados = Array.from(pedidosPorPar.values()).sort(
    (x, y) => x.dist - y.dist || x.a - y.a || x.b - y.b,
  );
  for (const p of paresOrdenados) {
    union(p.a, p.b);
    const motivo: MotivoArestaEstrada =
      p.pediuA && p.pediuB
        ? 'mutua'
        : p.origemTipo === 'cidade'
          ? 'pedido_cidade'
          : 'pedido_vila';
    const noA = lugares[p.a];
    const noB = lugares[p.b];
    const [de, para] = noA.id < noB.id ? [noA, noB] : [noB, noA];
    arestas.push({
      id: `${de.id}__${para.id}`,
      deId: de.id,
      paraId: para.id,
      distanciaCentros: p.dist,
      motivo,
    });
  }

  const gruposTerra = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const c = lugares[i].componenteTerra;
    let lista = gruposTerra.get(c);
    if (!lista) {
      lista = [];
      gruposTerra.set(c, lista);
    }
    lista.push(i);
  }

  const chavesTerra = Array.from(gruposTerra.keys()).sort((a, b) => a - b);
  for (const compTerra of chavesTerra) {
    const indices = gruposTerra.get(compTerra)!;
    if (indices.length <= 1) continue;

    while (true) {
      let melhorA = -1;
      let melhorB = -1;
      let melhorDist = Infinity;

      for (let ii = 0; ii < indices.length; ii++) {
        const u = indices[ii];
        const ru = find(u);
        for (let jj = ii + 1; jj < indices.length; jj++) {
          const v = indices[jj];
          if (ru === find(v)) continue;
          const d = distEntre(u, v);
          if (d < melhorDist) {
            melhorDist = d;
            melhorA = u;
            melhorB = v;
          }
        }
      }

      if (melhorA < 0 || melhorB < 0) break;
      union(melhorA, melhorB);
      const noA = lugares[melhorA];
      const noB = lugares[melhorB];
      const [de, para] = noA.id < noB.id ? [noA, noB] : [noB, noA];
      arestas.push({
        id: `${de.id}__${para.id}`,
        deId: de.id,
        paraId: para.id,
        distanciaCentros: melhorDist,
        motivo: 'unir_rede',
      });
    }
  }

  return {
    lugares,
    arestas,
    componentesTerraDistintos: gruposTerra.size,
  };
}

/**
 * Helper completo da Etapa 1 para um mundo real (`ParametrosGeracao` + 10 vilas + 5 cidades).
 */
export function planejarGrafoEstradasMundo(
  parametros: ParametrosGeracao,
  vilas: readonly InfoVilaMapa[],
  cidades: readonly InfoCidadeMapa[],
  contextoOpcional?: ContextoGeracaoMundo,
): ResultadoGrafoEstradas {
  const ctx =
    contextoOpcional ??
    criarContextoGeracaoMundo(parametros.seed, hashSeed(parametros.seed), parametros);
  const { amostrarAltura, amostrarAgua, ehTerraFirme } = criarAmostradoresMacroMundo(ctx, parametros);
  const lugares = construirLugaresEstrada(vilas, cidades, amostrarAltura, amostrarAgua);
  atribuirComponentesTerraPorContinente(lugares, ehTerraFirme);
  return planejarGrafoLigacoesEstradas(lugares);
}

// ============================================================================
// ETAPA 2 — Traçado A* em grade ~16 blocos, suavização e pontes sobre rios
// ============================================================================

class IndiceObstaculosEspacial {
  private readonly tamBalde = 128;
  private readonly baldesCirc = new Map<number, ObstaculoCirculoEstrada[]>();
  private readonly baldesCaixa = new Map<number, ObstaculoCaixaEstrada[]>();

  constructor(
    circulos: readonly ObstaculoCirculoEstrada[],
    caixas: readonly ObstaculoCaixaEstrada[],
  ) {
    for (let i = 0; i < circulos.length; i++) {
      const c = circulos[i];
      const bx0 = Math.floor((c.x - c.raio) / this.tamBalde);
      const bx1 = Math.floor((c.x + c.raio) / this.tamBalde);
      const bz0 = Math.floor((c.z - c.raio) / this.tamBalde);
      const bz1 = Math.floor((c.z + c.raio) / this.tamBalde);
      for (let bz = bz0; bz <= bz1; bz++) {
        for (let bx = bx0; bx <= bx1; bx++) {
          const k = (bx + 512) * 1024 + (bz + 512);
          let arr = this.baldesCirc.get(k);
          if (!arr) {
            arr = [];
            this.baldesCirc.set(k, arr);
          }
          arr.push(c);
        }
      }
    }
    for (let i = 0; i < caixas.length; i++) {
      const b = caixas[i];
      const bx0 = Math.floor(b.minX / this.tamBalde);
      const bx1 = Math.floor(b.maxX / this.tamBalde);
      const bz0 = Math.floor(b.minZ / this.tamBalde);
      const bz1 = Math.floor(b.maxZ / this.tamBalde);
      for (let bz = bz0; bz <= bz1; bz++) {
        for (let bx = bx0; bx <= bx1; bx++) {
          const k = (bx + 512) * 1024 + (bz + 512);
          let arr = this.baldesCaixa.get(k);
          if (!arr) {
            arr = [];
            this.baldesCaixa.set(k, arr);
          }
          arr.push(b);
        }
      }
    }
  }

  colide(x: number, z: number): boolean {
    const bx = Math.floor(x / this.tamBalde);
    const bz = Math.floor(z / this.tamBalde);
    const k = (bx + 512) * 1024 + (bz + 512);
    const circs = this.baldesCirc.get(k);
    if (circs) {
      for (let i = 0; i < circs.length; i++) {
        const c = circs[i];
        const dx = x - c.x;
        const dz = z - c.z;
        if (dx * dx + dz * dz <= c.raio * c.raio) return true;
      }
    }
    const caixas = this.baldesCaixa.get(k);
    if (caixas) {
      for (let i = 0; i < caixas.length; i++) {
        const b = caixas[i];
        if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) return true;
      }
    }
    return false;
  }
}

export interface OpcoesTracadoEstradas {
  passoGrade?: number;
  limitesMundo?: { minX: number; maxX: number; minZ: number; maxZ: number };
  obstaculos?: readonly ObstaculoCirculoEstrada[];
  caixasObstaculos?: readonly ObstaculoCaixaEstrada[];
  amostradores: AmostradoresTerrenoEstrada & {
    avaliarCelulaAStar?: (mx: number, mz: number) => {
      ehTerra: boolean;
      ehAgua: boolean;
      ehLago?: boolean;
      ehMontanha: boolean;
      alturaBlocos: number;
    };
  };
  /** Tolerância extra ao redor dos acessos inicial/final para o ponto de entrada não ser bloqueado. */
  raioIsencaoAcesso?: number;
}

const DIRS_8: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

class MinHeapAStar {
  private idxArr: Int32Array;
  private fArr: Float32Array;
  size = 0;

  constructor(capacidade = 16384) {
    this.idxArr = new Int32Array(capacidade);
    this.fArr = new Float32Array(capacidade);
  }

  clear(): void {
    this.size = 0;
  }

  push(idx: number, f: number): void {
    if (this.size >= this.idxArr.length) {
      const novaCap = this.idxArr.length * 2;
      const nIdx = new Int32Array(novaCap);
      const nF = new Float32Array(novaCap);
      nIdx.set(this.idxArr);
      nF.set(this.fArr);
      this.idxArr = nIdx;
      this.fArr = nF;
    }
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.fArr[p] <= f) break;
      this.idxArr[i] = this.idxArr[p];
      this.fArr[i] = this.fArr[p];
      i = p;
    }
    this.idxArr[i] = idx;
    this.fArr[i] = f;
  }

  pop(): number {
    const top = this.idxArr[0];
    this.size--;
    if (this.size > 0) {
      const lastIdx = this.idxArr[this.size];
      const lastF = this.fArr[this.size];
      let i = 0;
      const half = this.size >> 1;
      while (i < half) {
        let left = (i << 1) + 1;
        const right = left + 1;
        if (right < this.size && this.fArr[right] < this.fArr[left]) {
          left = right;
        }
        if (lastF <= this.fArr[left]) break;
        this.idxArr[i] = this.idxArr[left];
        this.fArr[i] = this.fArr[left];
        i = left;
      }
      this.idxArr[i] = lastIdx;
      this.fArr[i] = lastF;
    }
    return top;
  }
}

/**
 * Traça uma polilinha suavizada entre duas coordenadas usando A* (~16 blocos),
 * evitando mar e obstáculos, contornando elevações/montanhas, cruzando rios em linha reta
 * no ponto mais estreito e reaproveitando trechos de estradas já existentes.
 */
export function tracarESuavizarTodasEstradas(
  grafo: ResultadoGrafoEstradas,
  seed: string,
  opcoes: OpcoesTracadoEstradas,
): PlanoEstradasMundo {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const passo = opcoes.passoGrade ?? PASSO_GRADE_A_STAR_ESTRADA;
  const lim = opcoes.limitesMundo ?? {
    minX: MUNDO_MIN_X,
    maxX: MUNDO_MAX_X,
    minZ: MUNDO_MIN_Z,
    maxZ: MUNDO_MAX_Z,
  };
  const gx0 = Math.floor(lim.minX / passo) * passo;
  const gx1 = Math.ceil(lim.maxX / passo) * passo;
  const gz0 = Math.floor(lim.minZ / passo) * passo;
  const gz1 = Math.ceil(lim.maxZ / passo) * passo;
  const cols = Math.max(2, Math.floor((gx1 - gx0) / passo) + 1);
  const rows = Math.max(2, Math.floor((gz1 - gz0) / passo) + 1);
  const totalCelulas = cols * rows;

  // Acrescenta interiores das próprias vilas/cidades para estradas de passagem não atravessarem casas/muralhas
  const circulosTodos: ObstaculoCirculoEstrada[] = [...(opcoes.obstaculos ?? [])];
  const caixasTodas: ObstaculoCaixaEstrada[] = [...(opcoes.caixasObstaculos ?? [])];
  for (let i = 0; i < grafo.lugares.length; i++) {
    const l = grafo.lugares[i];
    if (l.tipo === 'vila') {
      circulosTodos.push({ x: l.centroX, z: l.centroZ, raio: 12.0 });
    } else {
      const rCidade = l.origemCidade?.raioMedio ? Math.max(30, l.origemCidade.raioMedio - 4) : 40;
      circulosTodos.push({ x: l.centroX, z: l.centroZ, raio: rCidade });
    }
  }
  const indiceObst = new IndiceObstaculosEspacial(circulosTodos, caixasTodas);
  const am = opcoes.amostradores;
  const raioIsencao = opcoes.raioIsencaoAcesso ?? 26;
  const raioIsencaoSq = raioIsencao * raioIsencao;

  // Cache preguiçoso por célula da grade (~16 blocos)
  // 0 = não avaliado, 1 = terra seca, 2 = água de rio, 3 = mar, 4 = obstáculo, 5 = lago/lagoa/poça
  const estado = new Uint8Array(totalCelulas);
  const altCel = new Float32Array(totalCelulas);
  const montanhaCel = new Uint8Array(totalCelulas);
  const estradaExistente = new Uint8Array(totalCelulas);

  const avaliarCel = (ci: number): number => {
    const s = estado[ci];
    if (s !== 0) return s;
    const cx = ci % cols;
    const cz = Math.floor(ci / cols);
    const wx = gx0 + cx * passo;
    const wz = gz0 + cz * passo;

    if (am.avaliarCelulaAStar) {
      const r = am.avaliarCelulaAStar(wx, wz);
      altCel[ci] = r.alturaBlocos;
      montanhaCel[ci] = r.ehMontanha ? 1 : 0;
      if (!r.ehTerra) {
        estado[ci] = 3;
        return 3;
      }
      if (indiceObst.colide(wx, wz)) {
        estado[ci] = 4;
        return 4;
      }
      if (r.ehLago) {
        estado[ci] = 5;
        return 5;
      }
      estado[ci] = r.ehAgua ? 2 : 1;
      return estado[ci];
    }

    const ehTerra = am.ehTerraFirme(wx, wz);
    if (!ehTerra) {
      estado[ci] = 3;
      altCel[ci] = 0.25;
      return 3;
    }
    const h = am.amostrarAltura(wx, wz);
    altCel[ci] = h;
    montanhaCel[ci] = am.ehMontanha ? (am.ehMontanha(wx, wz) ? 1 : 0) : 0;
    if (indiceObst.colide(wx, wz)) {
      estado[ci] = 4;
      return 4;
    }
    if (am.ehLago?.(wx, wz)) {
      estado[ci] = 5;
      return 5;
    }
    estado[ci] = am.amostrarAgua(wx, wz) ? 2 : 1;
    return estado[ci];
  };

  // Cache leve para pontos médios (grade de 8 blocos): bit0=ehTerra, bit1=ehRio, bit2=ehLago
  const cacheMeio = new Map<number, number>();
  const avaliarMeio = (mx: number, mz: number): number => {
    const hx = Math.round((mx - gx0) / (passo * 0.5));
    const hz = Math.round((mz - gz0) / (passo * 0.5));
    const key = hx * 4096 + hz;
    const prev = cacheMeio.get(key);
    if (prev !== undefined) return prev;
    let flags = 0;
    if (am.avaliarCelulaAStar) {
      const r = am.avaliarCelulaAStar(mx, mz);
      if (r.ehTerra) flags |= 1;
      if (r.ehLago) flags |= 4;
      else if (r.ehAgua) flags |= 2;
    } else {
      if (am.ehTerraFirme(mx, mz)) flags |= 1;
      if (am.ehLago?.(mx, mz)) flags |= 4;
      else if (am.amostrarAgua(mx, mz)) flags |= 2;
    }
    cacheMeio.set(key, flags);
    return flags;
  };

  const paraCelula = (x: number, z: number): [number, number] => [
    Math.max(0, Math.min(cols - 1, Math.round((x - gx0) / passo))),
    Math.max(0, Math.min(rows - 1, Math.round((z - gz0) / passo))),
  ];

  // Buffers reutilizáveis do A*
  const gScore = new Float32Array(totalCelulas);
  const parent = new Int32Array(totalCelulas);
  const cameDir = new Int8Array(totalCelulas);
  const stampVisit = new Uint32Array(totalCelulas);
  const stampClosed = new Uint32Array(totalCelulas);
  const heap = new MinHeapAStar(32768);
  let versaoBusca = 0;

  const lugarPorId = new Map<string, NoLugarEstrada>();
  for (const l of grafo.lugares) lugarPorId.set(l.id, l);

  // Ordena arestas da menor para maior para troncos curtos formarem espinha dorsal reutilizável
  const arestasOrdenadas = [...grafo.arestas].sort(
    (a, b) => a.distanciaCentros - b.distanciaCentros || (a.id < b.id ? -1 : 1),
  );

  const estradas: EstradaSerializada[] = [];
  const pontesGlobais: PonteEstradaSerializada[] = [];
  let ponteSeq = 0;

  const pontoValidoSemObstaculo = (
    x: number,
    z: number,
    sX: number,
    sZ: number,
    gX: number,
    gZ: number,
  ): boolean => {
    if (!am.ehTerraFirme(x, z)) return false;
    const ds = (x - sX) * (x - sX) + (z - sZ) * (z - sZ);
    const dg = (x - gX) * (x - gX) + (z - gZ) * (z - gZ);
    if (ds <= raioIsencaoSq || dg <= raioIsencaoSq) return true;
    return !indiceObst.colide(x, z);
  };

  const segmentoLimpo = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    sX: number,
    sZ: number,
    gX: number,
    gZ: number,
    exigirSeco: boolean,
    maxDesvioAlt: number,
  ): boolean => {
    const dist = Math.hypot(bx - ax, bz - az);
    const n = Math.max(2, Math.ceil(dist / 4));
    const hA = am.amostrarAltura(ax, az);
    const hB = am.amostrarAltura(bx, bz);
    const hMax = Math.max(hA, hB) + maxDesvioAlt;
    const hMin = Math.min(hA, hB) - maxDesvioAlt;

    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      if (!pontoValidoSemObstaculo(x, z, sX, sZ, gX, gZ)) return false;
      if (am.ehLago?.(x, z)) return false;
      if (exigirSeco && am.amostrarAgua(x, z)) return false;
      const h = am.amostrarAltura(x, z);
      if (h > hMax || h < hMin) return false;
    }
    return true;
  };

  const pontoPonteDuplicada = (ax: number, az: number, bx: number, bz: number): PonteEstradaSerializada | null => {
    const mx = (ax + bx) * 0.5;
    const mz = (az + bz) * 0.5;
    const len = Math.hypot(bx - ax, bz - az) || 1;
    const ux = (bx - ax) / len;
    const uz = (bz - az) / len;
    for (let i = 0; i < pontesGlobais.length; i++) {
      const p = pontesGlobais[i];
      const pmx = (p.ax + p.bx) * 0.5;
      const pmz = (p.az + p.bz) * 0.5;
      if (Math.hypot(mx - pmx, mz - pmz) <= 10) {
        const dot = Math.abs(ux * p.dirX + uz * p.dirZ);
        if (dot >= 0.72) return p;
      }
    }
    return null;
  };

  const buscarCelulaInicialValida = (wx: number, wz: number): [number, number] => {
    const [bx, bz] = paraCelula(wx, wz);
    const bi = bz * cols + bx;
    if (avaliarCel(bi) !== 3) return [bx, bz];
    for (let r = 1; r <= 3; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          const cx = bx + dx;
          const cz = bz + dz;
          if (cx < 0 || cx >= cols || cz < 0 || cz >= rows) continue;
          const ci = cz * cols + cx;
          if (avaliarCel(ci) !== 3) return [cx, cz];
        }
      }
    }
    return [bx, bz];
  };

  for (const aresta of arestasOrdenadas) {
    const noDe = lugarPorId.get(aresta.deId);
    const noPara = lugarPorId.get(aresta.paraId);
    if (!noDe || !noPara) continue;

    const sX = noDe.acessoX;
    const sZ = noDe.acessoZ;
    const gX = noPara.acessoX;
    const gZ = noPara.acessoZ;

    const [scx, scz] = buscarCelulaInicialValida(sX, sZ);
    const [gcx, gcz] = buscarCelulaInicialValida(gX, gZ);
    const startIdx = scz * cols + scx;
    const goalIdx = gcz * cols + gcx;

    // A* na grade de 16 blocos
    versaoBusca++;
    heap.clear();
    stampVisit[startIdx] = versaoBusca;
    gScore[startIdx] = 0;
    parent[startIdx] = -1;
    cameDir[startIdx] = -1;
    const goalWorldX = gx0 + gcx * passo;
    const goalWorldZ = gz0 + gcz * passo;
    const heurMult = 0.85;
    heap.push(startIdx, Math.hypot(goalWorldX - (gx0 + scx * passo), goalWorldZ - (gz0 + scz * passo)) * heurMult);

    let encontrou = false;
    let melhorParcialIdx = startIdx;
    let melhorParcialDist = Infinity;
    let expansoes = 0;
    const MAX_EXPANSOES = 180_000;

    while (heap.size > 0 && expansoes < MAX_EXPANSOES) {
      const u = heap.pop();
      if (stampClosed[u] === versaoBusca) continue;
      stampClosed[u] = versaoBusca;
      expansoes++;

      if (u === goalIdx) {
        encontrou = true;
        break;
      }

      const ux = u % cols;
      const uz = Math.floor(u / cols);
      const uWorldX = gx0 + ux * passo;
      const uWorldZ = gz0 + uz * passo;
      const distGoalU = Math.hypot(goalWorldX - uWorldX, goalWorldZ - uWorldZ);
      if (distGoalU < melhorParcialDist) {
        melhorParcialDist = distGoalU;
        melhorParcialIdx = u;
      }

      const estadoU = avaliarCel(u);
      const altU = altCel[u];
      const gU = gScore[u];
      const dirU = cameDir[u];

      for (let d = 0; d < 8; d++) {
        const [dx, dz, lenMul] = DIRS_8[d];
        const vx = ux + dx;
        const vz = uz + dz;
        if (vx < 0 || vx >= cols || vz < 0 || vz >= rows) continue;
        const v = vz * cols + vx;
        if (stampClosed[v] === versaoBusca) continue;

        const vWorldX = gx0 + vx * passo;
        const vWorldZ = gz0 + vz * passo;
        const estadoV = avaliarCel(v);

        // Nunca entra no mar!
        if (estadoV === 3) continue;

        // Evita obstáculos (ruínas, bandidos, cavernas, cristais, miolo de vilas/cidades),
        // permitindo apenas os arredores imediatos do acesso inicial/final
        const pertoInicio = (vWorldX - sX) * (vWorldX - sX) + (vWorldZ - sZ) * (vWorldZ - sZ) <= raioIsencaoSq;
        const pertoFim = (vWorldX - gX) * (vWorldX - gX) + (vWorldZ - gZ) * (vWorldZ - gZ) <= raioIsencaoSq;
        if (estadoV === 4 && !pertoInicio && !pertoFim) continue;

        const midX = (uWorldX + vWorldX) * 0.5;
        const midZ = (uWorldZ + vWorldZ) * 0.5;
        const midFlags = avaliarMeio(midX, midZ);
        if ((midFlags & 1) === 0) continue;
        if (!pertoInicio && !pertoFim && indiceObst.colide(midX, midZ)) continue;

        const altV = altCel[v];
        const stepDist = passo * lenMul;
        const reuso = estradaExistente[v] === 1 ? 0.35 : 1.0;

        const dh = Math.abs(altV - altU);
        const slopeRatio = dh / stepDist;
        const custoDesnivel =
          dh * 11.0 +
          dh * dh * 2.5 +
          (slopeRatio > 0.22 ? (slopeRatio - 0.22) * 190 : 0);

        const altAcima = Math.max(0, altV - 13);
        const custoMontanha = (montanhaCel[v] ? 44 : 0) + altAcima * 3.8;

        const midLago = estadoV === 5 || (midFlags & 4) !== 0;
        const midAgua = estadoV === 2 || (midFlags & 2) !== 0;
        let custoAgua = 0;
        if (midLago && !pertoInicio && !pertoFim) {
          // Estradas devem contornar lagos/lagoas/oásis/poças em vez de construir ponte através deles
          custoAgua += 4800 * lenMul;
        } else if (midAgua) {
          custoAgua += 280 * lenMul;
          if (estadoU !== 2) custoAgua += 140; // entrada na água
          if (dirU >= 0 && dirU !== d) custoAgua += 560; // força travessia em linha reta!
          if (dx !== 0 && dz !== 0) custoAgua += 105; // prefere travessia perpendicular/estreita
        } else if (estadoU === 2 && dirU >= 0 && dirU !== d) {
          custoAgua += 380; // sai da água em linha reta
        }

        const custoPasso =
          stepDist * reuso +
          custoDesnivel * (estradaExistente[v] === 1 ? 0.55 : 1.0) +
          custoMontanha +
          custoAgua;

        const novoG = gU + custoPasso;
        if (stampVisit[v] !== versaoBusca || novoG < gScore[v]) {
          stampVisit[v] = versaoBusca;
          gScore[v] = novoG;
          parent[v] = u;
          cameDir[v] = d;
          const hRem = Math.hypot(goalWorldX - vWorldX, goalWorldZ - vWorldZ) * heurMult;
          heap.push(v, novoG + hRem);
        }
      }
    }

    const alvoFinalIdx = encontrou ? goalIdx : melhorParcialIdx;
    const caminhoCells: number[] = [];
    {
      let cur = alvoFinalIdx;
      while (cur >= 0) {
        caminhoCells.push(cur);
        if (cur === startIdx) break;
        cur = parent[cur];
      }
      caminhoCells.reverse();
    }

    // Marca células na grade para estradas seguintes reaproveitarem trechos existentes
    for (let i = 0; i < caminhoCells.length; i++) {
      estradaExistente[caminhoCells[i]] = 1;
    }

    // Converte células para coordenadas brutas e ancora pontos exatos de entrada/saída
    const brutos: Array<{ x: number; z: number }> = [{ x: sX, z: sZ }];
    for (let i = 0; i < caminhoCells.length; i++) {
      const ci = caminhoCells[i];
      const wx = gx0 + (ci % cols) * passo;
      const wz = gz0 + Math.floor(ci / cols) * passo;
      const prev = brutos[brutos.length - 1];
      if (Math.hypot(wx - prev.x, wz - prev.z) >= 4) {
        brutos.push({ x: wx, z: wz });
      }
    }
    if (encontrou) {
      const ult = brutos[brutos.length - 1];
      if (Math.hypot(gX - ult.x, gZ - ult.z) < 4 && brutos.length > 1) {
        brutos[brutos.length - 1] = { x: gX, z: gZ };
      } else {
        brutos.push({ x: gX, z: gZ });
      }
    }

    // 1. Atalho de linha de visada (string pulling) preservando rios, terra firme e obstáculos
    const simplificados: Array<{ x: number; z: number }> = [brutos[0]];
    let cursor = 0;
    while (cursor < brutos.length - 1) {
      const cur = brutos[cursor];
      let melhorProx = cursor + 1;
      const curMolhado = am.amostrarAgua(cur.x, cur.z);
      const maxJump = curMolhado ? Math.min(brutos.length - 1, cursor + 1) : Math.min(brutos.length - 1, cursor + 8);
      for (let cand = maxJump; cand > cursor + 1; cand--) {
        const alvo = brutos[cand];
        const ambosSecos = !curMolhado && !am.amostrarAgua(alvo.x, alvo.z);
        if (!ambosSecos) continue;
        if (segmentoLimpo(cur.x, cur.z, alvo.x, alvo.z, sX, sZ, gX, gZ, true, 2.4)) {
          melhorProx = cand;
          break;
        }
      }
      simplificados.push(brutos[melhorProx]);
      cursor = melhorProx;
    }

    // 2. Arredondamento suave (Chaikin conservador) apenas em cantos secos válidos
    const suavizados: Array<{ x: number; z: number }> = [simplificados[0]];
    for (let i = 1; i < simplificados.length - 1; i++) {
      const pAnt = simplificados[i - 1];
      const pCur = simplificados[i];
      const pProx = simplificados[i + 1];
      const pertoAgua =
        am.amostrarAgua(pCur.x, pCur.z) ||
        am.amostrarAgua(pAnt.x, pAnt.z) ||
        am.amostrarAgua(pProx.x, pProx.z);
      if (pertoAgua) {
        suavizados.push(pCur);
        continue;
      }
      const qx = pCur.x * 0.72 + pAnt.x * 0.28;
      const qz = pCur.z * 0.72 + pAnt.z * 0.28;
      const rx = pCur.x * 0.72 + pProx.x * 0.28;
      const rz = pCur.z * 0.72 + pProx.z * 0.28;
      const okQ =
        segmentoLimpo(pAnt.x, pAnt.z, qx, qz, sX, sZ, gX, gZ, true, 2.6) &&
        segmentoLimpo(qx, qz, rx, rz, sX, sZ, gX, gZ, true, 2.6) &&
        segmentoLimpo(rx, rz, pProx.x, pProx.z, sX, sZ, gX, gZ, true, 2.6);
      if (okQ) {
        suavizados.push({ x: qx, z: qz }, { x: rx, z: rz });
      } else {
        suavizados.push(pCur);
      }
    }
    if (simplificados.length > 1) {
      suavizados.push(simplificados[simplificados.length - 1]);
    }

    // 3. Reamostragem densa (2m) para detectar pontes retas sobre rios e classificar água/terra
    const densos: Array<{ x: number; z: number; agua: boolean }> = [];
    for (let i = 0; i < suavizados.length - 1; i++) {
      const a = suavizados[i];
      const b = suavizados[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      const passos = Math.max(1, Math.ceil(segLen / 2));
      for (let k = 0; k < passos; k++) {
        const t = k / passos;
        const px = a.x + (b.x - a.x) * t;
        const pz = a.z + (b.z - a.z) * t;
        densos.push({ x: px, z: pz, agua: am.amostrarAgua(px, pz) });
      }
    }
    const ultimoSuav = suavizados[suavizados.length - 1];
    densos.push({ x: ultimoSuav.x, z: ultimoSuav.z, agua: am.amostrarAgua(ultimoSuav.x, ultimoSuav.z) });

    // Remove micro-ilhas de 1 amostra d'água isolada e une faixas secas <= 8m entre dois trechos molhados na mesma travessia
    for (let i = 1; i < densos.length - 1; i++) {
      if (densos[i].agua && !densos[i - 1].agua && !densos[i + 1].agua) {
        densos[i].agua = false;
      }
    }
    for (let i = 0; i < densos.length; i++) {
      if (!densos[i].agua) continue;
      let j = i + 1;
      while (j < densos.length && !densos[j].agua && j - i <= 5) {
        j++;
      }
      if (j < densos.length && j - i <= 5 && densos[j].agua) {
        for (let k = i + 1; k < j; k++) {
          densos[k].agua = true;
        }
      }
    }

    // Extrai trechos contínuos de água -> pontes retas ligando margem seca A -> margem seca B
    const pontesEstrada: PonteEstradaSerializada[] = [];
    const pontosFinalBase: Array<{ x: number; z: number; ehAgua: boolean }> = [];
    let idx = 0;
    while (idx < densos.length) {
      if (!densos[idx].agua) {
        // Ponto seco
        const p = densos[idx];
        const prev = pontosFinalBase[pontosFinalBase.length - 1];
        if (!prev || prev.ehAgua || Math.hypot(p.x - prev.x, p.z - prev.z) >= 4 || idx === densos.length - 1) {
          pontosFinalBase.push({ x: p.x, z: p.z, ehAgua: false });
        }
        idx++;
        continue;
      }

      // Início de trecho molhado sobre rio
      let fimMolhado = idx;
      while (fimMolhado + 1 < densos.length && densos[fimMolhado + 1].agua) {
        fimMolhado++;
      }

      const idxA = Math.max(0, idx - 1);
      const idxB = Math.min(densos.length - 1, fimMolhado + 1);
      const pA = densos[idxA];
      const pB = densos[idxB];
      const compPonte = Math.hypot(pB.x - pA.x, pB.z - pA.z);

      if (compPonte >= 2.5) {
        const dirX = (pB.x - pA.x) / compPonte;
        const dirZ = (pB.z - pA.z) / compPonte;
        const hA = am.amostrarAltura(pA.x, pA.z);
        const hB = am.amostrarAltura(pB.x, pB.z);
        let yFundoMin = Math.min(hA, hB);
        const nFundo = Math.max(3, Math.ceil(compPonte / 2));
        for (let f = 0; f <= nFundo; f++) {
          const t = f / nFundo;
          const hf = am.amostrarAltura(pA.x + (pB.x - pA.x) * t, pA.z + (pB.z - pA.z) * t);
          if (hf < yFundoMin) yFundoMin = hf;
        }
        const yTabuleiro =
          Math.round(Math.max(hA, hB, ALTURA_AGUA_MAR + 0.85) / ALTURA_LAJE) * ALTURA_LAJE + 0.5;

        // Linha reta entre A e B: substitui qualquer curva sobre água
        if (
          pontosFinalBase.length === 0 ||
          Math.hypot(pA.x - pontosFinalBase[pontosFinalBase.length - 1].x, pA.z - pontosFinalBase[pontosFinalBase.length - 1].z) > 0.5
        ) {
          pontosFinalBase.push({ x: pA.x, z: pA.z, ehAgua: false });
        }
        const midCount = Math.max(1, Math.floor(compPonte / 4));
        for (let m = 1; m <= midCount; m++) {
          const t = m / (midCount + 1);
          pontosFinalBase.push({
            x: pA.x + (pB.x - pA.x) * t,
            z: pA.z + (pB.z - pA.z) * t,
            ehAgua: true,
          });
        }
        pontosFinalBase.push({ x: pB.x, z: pB.z, ehAgua: false });

        const dup = pontoPonteDuplicada(pA.x, pA.z, pB.x, pB.z);
        if (!dup) {
          const ponte: PonteEstradaSerializada = {
            id: `ponte_${++ponteSeq}`,
            estradaId: aresta.id,
            ax: pA.x,
            az: pA.z,
            bx: pB.x,
            bz: pB.z,
            largura: LARGURA_PONTE_ESTRADA,
            comprimento: compPonte,
            yTabuleiro,
            yBaseA: hA,
            yBaseB: hB,
            yFundoMin,
            dirX,
            dirZ,
          };
          pontesEstrada.push(ponte);
          pontesGlobais.push(ponte);
        }
      }
      idx = fimMolhado + 1;
    }

    // Garante ponto final exato
    if (pontosFinalBase.length === 0) {
      pontosFinalBase.push({ x: sX, z: sZ, ehAgua: false }, { x: gX, z: gZ, ehAgua: false });
    } else {
      const ult = pontosFinalBase[pontosFinalBase.length - 1];
      if (Math.hypot(ult.x - gX, ult.z - gZ) > 0.5) {
        pontosFinalBase.push({ x: gX, z: gZ, ehAgua: am.amostrarAgua(gX, gZ) });
      }
    }

    // 4. Perfil global suavizado de lajes (<= 0.70 laje/bloco ao longo da estrada -> <= 1 laje/tile)
    const nPts = pontosFinalBase.length;
    const alturasNat = new Float32Array(nPts);
    const lajesFloat = new Float32Array(nPts);
    for (let i = 0; i < nPts; i++) {
      const hNat = am.amostrarAltura(pontosFinalBase[i].x, pontosFinalBase[i].z);
      alturasNat[i] = hNat;
      lajesFloat[i] = Math.max(1, hNat / ALTURA_LAJE);
    }

    // Trechos sobre água (ponte) interpolam diretamente entre as duas cabeceiras secas sem puxar o leito do rio
    for (let i = 0; i < nPts; i++) {
      if (!pontosFinalBase[i].ehAgua) continue;
      let j = i;
      while (j < nPts && pontosFinalBase[j].ehAgua) j++;
      const prevIdx = Math.max(0, i - 1);
      const nextIdx = Math.min(nPts - 1, j);
      const hA = lajesFloat[prevIdx];
      const hB = lajesFloat[nextIdx];
      const span = Math.max(1, nextIdx - prevIdx);
      for (let k = i; k < j; k++) {
        const t = (k - prevIdx) / span;
        lajesFloat[k] = hA + (hB - hA) * t;
      }
      i = j - 1;
    }

    lajesFloat[0] = Math.max(1, blocosParaLajes(noDe.alturaBase));
    if (encontrou) {
      lajesFloat[nPts - 1] = Math.max(1, blocosParaLajes(noPara.alturaBase));
    }

    // Passe ida e volta restringindo declive longitudinal a <= 0.70 laje por bloco de distância
    for (let iter = 0; iter < 5; iter++) {
      for (let i = 1; i < nPts; i++) {
        const d = Math.max(
          0.5,
          Math.hypot(
            pontosFinalBase[i].x - pontosFinalBase[i - 1].x,
            pontosFinalBase[i].z - pontosFinalBase[i - 1].z,
          ),
        );
        const maxDif = d * 0.70;
        const dif = lajesFloat[i] - lajesFloat[i - 1];
        if (Math.abs(dif) > maxDif) {
          lajesFloat[i] = Math.max(1, lajesFloat[i - 1] + (dif > 0 ? maxDif : -maxDif));
        }
      }
      for (let i = nPts - 2; i >= 0; i--) {
        const d = Math.max(
          0.5,
          Math.hypot(
            pontosFinalBase[i + 1].x - pontosFinalBase[i].x,
            pontosFinalBase[i + 1].z - pontosFinalBase[i].z,
          ),
        );
        const maxDif = d * 0.70;
        const dif = lajesFloat[i] - lajesFloat[i + 1];
        if (Math.abs(dif) > maxDif) {
          lajesFloat[i] = Math.max(1, lajesFloat[i + 1] + (dif > 0 ? maxDif : -maxDif));
        }
      }
    }

    const lajesPerfil = new Int32Array(nPts);
    for (let i = 0; i < nPts; i++) {
      lajesPerfil[i] = Math.max(1, Math.round(lajesFloat[i]));
    }

    let compTotal = 0;
    const pontosFinal: PontoEstradaSerializado[] = [];
    for (let i = 0; i < nPts; i++) {
      if (i > 0) {
        compTotal += Math.hypot(
          pontosFinalBase[i].x - pontosFinalBase[i - 1].x,
          pontosFinalBase[i].z - pontosFinalBase[i - 1].z,
        );
      }
      pontosFinal.push({
        x: Math.round(pontosFinalBase[i].x * 100) / 100,
        z: Math.round(pontosFinalBase[i].z * 100) / 100,
        laje: lajesPerfil[i],
        ehAgua: pontosFinalBase[i].ehAgua,
        alturaNatural: alturasNat[i],
      });
    }

    estradas.push({
      id: aresta.id,
      deId: aresta.deId,
      paraId: aresta.paraId,
      motivo: aresta.motivo,
      pontos: pontosFinal,
      comprimentoTotal: compTotal,
      pontes: pontesEstrada,
    });
  }

  let comprimentoTotal = 0;
  for (let i = 0; i < estradas.length; i++) {
    comprimentoTotal += estradas[i].comprimentoTotal;
  }

  const tempoCalculoMs = Math.round(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) * 10) / 10;

  const serializado: PlanoEstradasSerializado = {
    seed,
    estradas,
    pontes: pontesGlobais,
    comprimentoTotal,
    tempoCalculoMs,
    lugaresCount: grafo.lugares.length,
    arestasCount: grafo.arestas.length,
  };

  return {
    ...serializado,
    lugares: grafo.lugares,
    arestas: grafo.arestas,
    segmentosPorChunk: indexarPlanoEstradasPorChunk(serializado),
  };
}

/**
 * Etapa 3 helper: Indexa todos os segmentos das polilinhas espacialmente por chunk `(cx, cz)`,
 * incluindo margem de halo para carimbo determinístico em qualquer ordem de carregamento.
 */
export function indexarPlanoEstradasPorChunk(
  plano: Pick<PlanoEstradasSerializado, 'estradas'>,
  margemBlocos = MARGEM_INDEX_CHUNK_ESTRADA,
): Map<string, SegmentoEstradaLocal[]> {
  const porChunk = new Map<string, SegmentoEstradaLocal[]>();
  const vistosPorChunk = new Map<string, Set<string>>();

  for (let e = 0; e < plano.estradas.length; e++) {
    const pts = plano.estradas[e].pontos;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const sobreAgua = a.ehAgua || b.ehAgua;
      const seg: SegmentoEstradaLocal = {
        ax: a.x,
        az: a.z,
        bx: b.x,
        bz: b.z,
        lajeA: a.laje,
        lajeB: b.laje,
        sobreAgua,
      };
      const segKey = `${seg.ax.toFixed(1)},${seg.az.toFixed(1)}->${seg.bx.toFixed(1)},${seg.bz.toFixed(1)}`;
      const minX = Math.min(a.x, b.x) - margemBlocos;
      const maxX = Math.max(a.x, b.x) + margemBlocos;
      const minZ = Math.min(a.z, b.z) - margemBlocos;
      const maxZ = Math.max(a.z, b.z) + margemBlocos;

      const cx0 = Math.floor(minX / TAMANHO_CHUNK);
      const cx1 = Math.floor(maxX / TAMANHO_CHUNK);
      const cz0 = Math.floor(minZ / TAMANHO_CHUNK);
      const cz1 = Math.floor(maxZ / TAMANHO_CHUNK);

      for (let cz = cz0; cz <= cz1; cz++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const chave = `${cx},${cz}`;
          let vistos = vistosPorChunk.get(chave);
          if (!vistos) {
            vistos = new Set<string>();
            vistosPorChunk.set(chave, vistos);
          }
          if (vistos.has(segKey)) continue;
          vistos.add(segKey);

          let lista = porChunk.get(chave);
          if (!lista) {
            lista = [];
            porChunk.set(chave, lista);
          }
          lista.push(seg);
        }
      }
    }
  }

  return porChunk;
}

/**
 * Avalia deterministicamente a menor distância de um ponto `(px, pz)` aos segmentos secos
 * de estrada e a cota interpolada em lajes. Usa desempate determinístico por coordenadas do
 * segmento para garantir resultado bit-a-bit idêntico independente da ordem dos segmentos/chunks.
 */
export function consultarEstradaNoPonto(
  px: number,
  pz: number,
  segmentos: readonly SegmentoEstradaLocal[],
): { dist: number; lajeAlvo: number; ehLeito: boolean } | null {
  let melhorDistSq = Infinity;
  let melhorLaje = 0;
  let melhorKeyAx = Infinity;
  let melhorKeyAz = Infinity;

  for (let i = 0; i < segmentos.length; i++) {
    const s = segmentos[i];
    if (s.sobreAgua) continue;
    const vx = s.bx - s.ax;
    const vz = s.bz - s.az;
    const lenSq = vx * vx + vz * vz;
    let t = 0;
    if (lenSq > 1e-6) {
      t = ((px - s.ax) * vx + (pz - s.az) * vz) / lenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
    }
    const qx = s.ax + vx * t;
    const qz = s.az + vz * t;
    const dx = px - qx;
    const dz = pz - qz;
    const dSq = dx * dx + dz * dz;
    if (dSq > 256) continue; // > 16 blocos fora de qualquer talude
    if (
      dSq < melhorDistSq - 1e-6 ||
      (Math.abs(dSq - melhorDistSq) <= 1e-6 &&
        (s.ax < melhorKeyAx || (s.ax === melhorKeyAx && s.az < melhorKeyAz)))
    ) {
      melhorDistSq = dSq;
      melhorLaje = s.lajeA + (s.lajeB - s.lajeA) * t;
      melhorKeyAx = s.ax;
      melhorKeyAz = s.az;
    }
  }

  if (!Number.isFinite(melhorDistSq)) return null;
  const dist = Math.sqrt(melhorDistSq);
  return {
    dist,
    lajeAlvo: melhorLaje,
    ehLeito: dist <= MEIA_LARGURA_LEITO_ESTRADA,
  };
}

/**
 * Etapa 3: Aplica nivelamento do leito (largura 3 blocos, declive máx <= 1 laje/bloco)
 * e taludes suaves nas margens (zero paredões) diretamente no buffer de lajes do halo,
 * preservando água de mar/rios/lagoas e núcleos internos de vilas/acampamentos.
 */
export function aplicarEstradasNoTerrenoChunk(
  dim: number,
  origemX: number,
  origemZ: number,
  ehTerra: Uint8Array,
  tipoAgua: Uint8Array,
  lajes: Int16Array,
  mascaraEscarpa: Uint8Array,
  ehNascente: Uint8Array,
  ehAnelNascente: Uint8Array,
  segmentos: readonly SegmentoEstradaLocal[] | undefined,
  zonasAplanadas?: readonly { mundoX: number; mundoZ: number; raioPlano: number }[],
): void {
  if (!segmentos || segmentos.length === 0) return;

  // Pré-filtra apenas segmentos secos para o laço interno
  const secos: SegmentoEstradaLocal[] = [];
  for (let i = 0; i < segmentos.length; i++) {
    if (!segmentos[i].sobreAgua) secos.push(segmentos[i]);
  }
  if (secos.length === 0) return;

  const maxX = origemX + dim;
  const maxZ = origemZ + dim;

  for (let lz = 0; lz < dim; lz++) {
    const gz = origemZ + lz;
    const pz = gz + 0.5;
    if (pz < -999999 || gz >= maxZ) continue;
    const row = lz * dim;
    for (let lx = 0; lx < dim; lx++) {
      const gx = origemX + lx;
      const idx = row + lx;
      if (!ehTerra[idx] || tipoAgua[idx] !== 0) continue; // AGUA_NENHUMA === 0
      const px = gx + 0.5;
      if (gx >= maxX) continue;

      const hit = consultarEstradaNoPonto(px, pz, secos);
      if (!hit) continue;

      // Não sobrescreve centro interno de vila/acampamento (raioPlano - 5)
      if (zonasAplanadas && zonasAplanadas.length > 0) {
        let dentroNucleo = false;
        for (let zi = 0; zi < zonasAplanadas.length; zi++) {
          const z = zonasAplanadas[zi];
          const rProtegido = Math.max(0, z.raioPlano - 5);
          const dxZ = px - z.mundoX;
          const dzZ = pz - z.mundoZ;
          if (dxZ * dxZ + dzZ * dzZ <= rProtegido * rProtegido) {
            dentroNucleo = true;
            break;
          }
        }
        if (dentroNucleo) continue;
      }

      if (hit.ehLeito) {
        lajes[idx] = Math.max(1, Math.round(hit.lajeAlvo));
        mascaraEscarpa[idx] = 0;
        ehNascente[idx] = 0;
        ehAnelNascente[idx] = 0;
      } else {
        const delta = Math.abs(hit.lajeAlvo - lajes[idx]);
        const larguraTalude = Math.max(5.0, Math.min(14.0, 5.0 + delta * 0.9));
        if (hit.dist <= MEIA_LARGURA_LEITO_ESTRADA + larguraTalude) {
          const u = (hit.dist - MEIA_LARGURA_LEITO_ESTRADA) / larguraTalude;
          const s = u * u * (3 - 2 * u);
          lajes[idx] = Math.max(1, Math.round(hit.lajeAlvo * (1 - s) + lajes[idx] * s));
          if (u < 0.45) mascaraEscarpa[idx] = 0;
          ehNascente[idx] = 0;
          ehAnelNascente[idx] = 0;
        }
      }
    }
  }
}

/**
 * Etapa 3: Carimba `idxEstradaPedraCinza` nos tiles secos pertencentes ao leito da estrada
 * (largura 3 blocos), executado após `posProcessarChunk` para não ser apagado pelo autômato celular.
 */
export function marcarTilesEstradaChunk(
  dim: number,
  origemX: number,
  origemZ: number,
  ehTerra: Uint8Array,
  tipoAgua: Uint8Array,
  tile: Uint16Array,
  idxEstradaPedraCinza: number,
  segmentos: readonly SegmentoEstradaLocal[] | undefined,
): void {
  if (!segmentos || segmentos.length === 0) return;

  const secos: SegmentoEstradaLocal[] = [];
  for (let i = 0; i < segmentos.length; i++) {
    if (!segmentos[i].sobreAgua) secos.push(segmentos[i]);
  }
  if (secos.length === 0) return;

  for (let lz = 0; lz < dim; lz++) {
    const gz = origemZ + lz;
    const pz = gz + 0.5;
    const row = lz * dim;
    for (let lx = 0; lx < dim; lx++) {
      const gx = origemX + lx;
      const idx = row + lx;
      if (!ehTerra[idx] || tipoAgua[idx] !== 0) continue;
      const hit = consultarEstradaNoPonto(gx + 0.5, pz, secos);
      if (hit?.ehLeito) {
        tile[idx] = idxEstradaPedraCinza;
      }
    }
  }
}

export interface TrechoEstradaExplorado {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  ehAgua: boolean;
}

/**
 * Etapa 3: Extrai apenas os trechos de estrada cuja célula de névoa já foi explorada
 * (`celulasExploradas` usa chave `floor(x / tamanhoCelula),floor(z / tamanhoCelula)`).
 * Subdivide segmentos longos em passos <= `tamanhoCelula` para nunca desenhar trechos
 * em áreas ainda cobertas pela névoa de guerra.
 */
export function filtrarSegmentosEstradaExplorados(
  estradas: readonly EstradaSerializada[] | undefined,
  celulasExploradas: ReadonlySet<string> | undefined,
  tamanhoCelula = 4,
): TrechoEstradaExplorado[] {
  if (!estradas || estradas.length === 0 || !celulasExploradas || celulasExploradas.size === 0) {
    return [];
  }

  const estaExplorado = (mx: number, mz: number): boolean => {
    const cx = Math.floor(mx / tamanhoCelula);
    const cz = Math.floor(mz / tamanhoCelula);
    return celulasExploradas.has(`${cx},${cz}`);
  };

  const trechos: TrechoEstradaExplorado[] = [];
  const passoMax = Math.max(1.5, tamanhoCelula * 0.75);

  for (let ei = 0; ei < estradas.length; ei++) {
    const pts = estradas[ei].pontos;
    for (let pi = 0; pi < pts.length - 1; pi++) {
      const a = pts[pi];
      const b = pts[pi + 1];
      const ehAgua = Boolean(a.ehAgua || b.ehAgua);
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      const passos = Math.max(1, Math.ceil(dist / passoMax));

      let runInicioX = 0;
      let runInicioZ = 0;
      let runFimX = 0;
      let runFimZ = 0;
      let emRun = false;

      for (let s = 0; s < passos; s++) {
        const t0 = s / passos;
        const t1 = (s + 1) / passos;
        const sx0 = a.x + (b.x - a.x) * t0;
        const sz0 = a.z + (b.z - a.z) * t0;
        const sx1 = a.x + (b.x - a.x) * t1;
        const sz1 = a.z + (b.z - a.z) * t1;
        const mx = (sx0 + sx1) * 0.5;
        const mz = (sz0 + sz1) * 0.5;
        const visivel = estaExplorado(mx, mz) && (estaExplorado(sx0, sz0) || estaExplorado(sx1, sz1));

        if (visivel) {
          if (!emRun) {
            runInicioX = sx0;
            runInicioZ = sz0;
            emRun = true;
          }
          runFimX = sx1;
          runFimZ = sz1;
        } else if (emRun) {
          trechos.push({ ax: runInicioX, az: runInicioZ, bx: runFimX, bz: runFimZ, ehAgua });
          emRun = false;
        }
      }

      if (emRun) {
        trechos.push({ ax: runInicioX, az: runInicioZ, bx: runFimX, bz: runFimZ, ehAgua });
      }
    }
  }

  return trechos;
}

/**
 * Executa o planejamento completo de estradas (Etapa 1 + Etapa 2) para o mundo real
 * a partir de uma entrada serializável (usado dentro do Web Worker fora da linha principal).
 */
export function executarPlanejamentoEstradasSerializado(
  entrada: EntradaRequisicaoEstradas,
  contextoOpcional?: ContextoGeracaoMundo,
): PlanoEstradasSerializado {
  const { parametros, vilas, cidades } = entrada;
  const ctx =
    contextoOpcional ??
    criarContextoGeracaoMundo(parametros.seed, hashSeed(parametros.seed), parametros);
  const am = criarAmostradoresMacroMundo(ctx, parametros);

  // Coleta automática de cavernas e cristais sombrios determinísticos do próprio mundo
  const obstaculos: ObstaculoCirculoEstrada[] = [...entrada.obstaculos];
  const caixasObstaculos: ObstaculoCaixaEstrada[] = [...(entrada.caixasObstaculos ?? [])];

  const planoCavernas: PlanoCavernasMundo = obterPlanoCavernasMundo(ctx, parametros);
  for (let i = 0; i < planoCavernas.cavernas.length; i++) {
    const c = planoCavernas.cavernas[i];
    caixasObstaculos.push({
      minX: c.minGxTotal - 4,
      maxX: c.maxGxTotal + 4,
      minZ: c.minGzTotal - 4,
      maxZ: c.maxGzTotal + 4,
    });
    obstaculos.push({ x: c.entradaGx, z: c.entradaGz, raio: 18 });
  }

  const planoCristais =
    ctx.planoCristaisSombrios ??
    (ctx.planoCristaisSombrios = planejarCristaisSombriosNoMundo(ctx, parametros));
  for (let i = 0; i < planoCristais.lista.length; i++) {
    const cr: CristalSombrioPlanejado = planoCristais.lista[i];
    obstaculos.push({ x: cr.gx, z: cr.gz, raio: 14 });
  }

  const grafo = planejarGrafoEstradasMundo(parametros, vilas, cidades, ctx);
  const plano = tracarESuavizarTodasEstradas(grafo, parametros.seed, {
    amostradores: am,
    obstaculos,
    caixasObstaculos,
  });

  return {
    seed: plano.seed,
    estradas: plano.estradas,
    pontes: plano.pontes,
    comprimentoTotal: plano.comprimentoTotal,
    tempoCalculoMs: plano.tempoCalculoMs,
    lugaresCount: plano.lugaresCount,
    arestasCount: plano.arestasCount,
  };
}
