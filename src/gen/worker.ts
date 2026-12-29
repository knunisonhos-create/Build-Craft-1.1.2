/**
 * Web Worker do mundo infinito por chunks (16×16).
 * Processa requisições `{ tipo: 'gerarChunk', cx, cz, seed, lod, parametros }`
 * devolvendo todos os TypedArrays via Transferables (zero-copy).
 */

/// <reference lib="webworker" />

import type {
  DadosChunkPuro,
  MensagemDoWorker,
  MensagemParaWorker,
  ParametrosGeracao,
  ResultadoChunkWorker,
} from '../tipos';
import { construirMalhaChunk } from '../render/malhaChunks';
import { gerarChunk, gerarIlhaCompleta, obterOuCriarContextoMundo, obterPlanoCavernasMundo } from './geracao';
import {
  criarAmostradorSecoComContexto,
  gerarZonasPerigoComRelatorio,
} from '../jogo/zonasPerigoLogica';
import { executarPlanejamentoEstradasSerializado } from './mundo/estradas';

const ctx = self as DedicatedWorkerGlobalScope;

const MAX_CACHE_DADOS_WORKER = 96;
const cacheDadosWorker = new Map<string, DadosChunkPuro>();

function agoraMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function temModificacoesLocais(p: ParametrosGeracao): boolean {
  return Boolean(
    (p.zonasAplanadas && p.zonasAplanadas.length > 0) ||
      (p.zonasCidadeNivelada && p.zonasCidadeNivelada.length > 0) ||
      (p.segmentosEstrada && p.segmentosEstrada.length > 0),
  );
}

function chaveCacheWorker(seed: string, cx: number, cz: number, p: ParametrosGeracao): string {
  return [
    seed,
    cx,
    cz,
    p.formato,
    p.nivelMar.toFixed(3),
    p.escalaRuido.toFixed(3),
    p.numRios,
    Math.round(p.direcaoVento),
    p.temperaturaGlobal.toFixed(3),
    p.umidadeGlobal.toFixed(3),
    p.espacamentoFloresta.toFixed(3),
    p.biomaInicial ?? '',
  ].join('|');
}

function clonarDadosChunkPuro(d: DadosChunkPuro): DadosChunkPuro {
  return {
    cx: d.cx,
    cz: d.cz,
    seed: d.seed,
    lod: d.lod,
    dimHalo1: d.dimHalo1,
    altitude: new Float32Array(d.altitude),
    lajes: new Int16Array(d.lajes),
    elevacao: new Float32Array(d.elevacao),
    inclinacao: new Float32Array(d.inclinacao),
    temperatura: new Float32Array(d.temperatura),
    umidade: new Float32Array(d.umidade),
    bioma: new Uint8Array(d.bioma),
    vegetacao: new Float32Array(d.vegetacao),
    fertilidade: new Float32Array(d.fertilidade),
    pedregosidade: new Float32Array(d.pedregosidade),
    fluxo: new Float32Array(d.fluxo),
    tipoAgua: new Uint8Array(d.tipoAgua),
    tile: new Uint16Array(d.tile),
    escarpa: new Uint8Array(d.escarpa),
    fluxoDirX: new Float32Array(d.fluxoDirX),
    fluxoDirY: new Float32Array(d.fluxoDirY),
    aguaLajes: new Int16Array(d.aguaLajes),
    ehNascente: new Uint8Array(d.ehNascente),
    ehAnelNascente: new Uint8Array(d.ehAnelNascente),
    ehPatamarAgua: d.ehPatamarAgua ? new Uint8Array(d.ehPatamarAgua) : undefined,
    haloLajes: new Int16Array(d.haloLajes),
    haloElevacao: new Float32Array(d.haloElevacao),
    haloAltitude: new Float32Array(d.haloAltitude),
    haloTipoAgua: new Uint8Array(d.haloTipoAgua),
    haloTile: new Uint16Array(d.haloTile),
    haloAguaLajes: new Int16Array(d.haloAguaLajes),
    haloPatamarAgua: d.haloPatamarAgua ? new Uint8Array(d.haloPatamarAgua) : undefined,
    cristaisSombriosPlanejados: d.cristaisSombriosPlanejados,
    estatisticas: {
      histogramaDelta: new Uint32Array(d.estatisticas.histogramaDelta),
      bordasTerra: d.estatisticas.bordasTerra,
      bordasBarranco: d.estatisticas.bordasBarranco,
      tilesAlteradosAbertura: d.estatisticas.tilesAlteradosAbertura,
      tilesAlteradosEsbeltez: d.estatisticas.tilesAlteradosEsbeltez,
      tilesAlteradosEspigao: d.estatisticas.tilesAlteradosEspigao,
      tempos: { ...d.estatisticas.tempos },
    },
  };
}

function inserirCacheWorker(chave: string, dados: DadosChunkPuro): void {
  const prev = cacheDadosWorker.get(chave);
  if (prev) {
    // Nunca sobrescreve cache de maior detalhe (ex.: LOD 1) com menor detalhe
    if (prev.lod <= dados.lod) {
      cacheDadosWorker.delete(chave);
      cacheDadosWorker.set(chave, prev);
      return;
    }
    cacheDadosWorker.delete(chave);
  }
  cacheDadosWorker.set(chave, clonarDadosChunkPuro(dados));
  while (cacheDadosWorker.size > MAX_CACHE_DADOS_WORKER) {
    const oldest = cacheDadosWorker.keys().next().value;
    if (oldest === undefined) break;
    cacheDadosWorker.delete(oldest);
  }
}

function coletarTransferiveisChunk(resultado: ResultadoChunkWorker): Transferable[] {
  const d = resultado.dados;
  const transferiveis: Transferable[] = [
    d.altitude.buffer,
    d.lajes.buffer,
    d.elevacao.buffer,
    d.inclinacao.buffer,
    d.temperatura.buffer,
    d.umidade.buffer,
    d.bioma.buffer,
    d.vegetacao.buffer,
    d.fertilidade.buffer,
    d.pedregosidade.buffer,
    d.fluxo.buffer,
    d.tipoAgua.buffer,
    d.tile.buffer,
    d.escarpa.buffer,
    d.fluxoDirX.buffer,
    d.fluxoDirY.buffer,
    d.aguaLajes.buffer,
    d.ehNascente.buffer,
    d.ehAnelNascente.buffer,
    d.haloLajes.buffer,
    d.haloElevacao.buffer,
    d.haloAltitude.buffer,
    d.haloTipoAgua.buffer,
    d.haloTile.buffer,
    d.haloAguaLajes.buffer,
    d.estatisticas.histogramaDelta.buffer,
  ];
  if (d.ehPatamarAgua) transferiveis.push(d.ehPatamarAgua.buffer);
  if (d.haloPatamarAgua) transferiveis.push(d.haloPatamarAgua.buffer);

  if (resultado.malhaTerreno) {
    const m = resultado.malhaTerreno;
    transferiveis.push(
      m.positions.buffer,
      m.normals.buffer,
      m.uvs.buffer,
      m.colors.buffer,
      m.indices.buffer,
    );
    if (m.transLocal) transferiveis.push(m.transLocal.buffer);
    if (m.transTopo) transferiveis.push(m.transTopo.buffer);
    if (m.transLados) transferiveis.push(m.transLados.buffer);
    if (m.transViz) transferiveis.push(m.transViz.buffer);
  }
  if (resultado.malhaAgua) {
    const w = resultado.malhaAgua;
    transferiveis.push(
      w.positions.buffer,
      w.tipos.buffer,
      w.profundidades.buffer,
      w.fluxos.buffer,
      w.espumas.buffer,
      w.indices.buffer,
    );
  }
  for (const lp of resultado.lotesProps) {
    transferiveis.push(lp.dados.buffer);
  }
  return Array.from(new Set(transferiveis));
}

function executarRemeshComDados(
  dadosBase: DadosChunkPuro,
  cx: number,
  cz: number,
  seed: string,
  lod: number,
  parametros: ParametrosGeracao,
): ResultadoChunkWorker {
  const t0 = agoraMs();
  const ctxMundo = obterOuCriarContextoMundo(seed, parametros);
  const dadosEnvio = clonarDadosChunkPuro(dadosBase);
  const tMalha0 = agoraMs();
  const planoCavernas = obterPlanoCavernasMundo(ctxMundo, parametros);
  const { malhaTerreno, malhaAgua, lotesProps } = construirMalhaChunk(
    dadosEnvio,
    ctxMundo.seedNum,
    ctxMundo.ruidoCor,
    parametros,
    lod === 1 ? true : 'distante',
    lod,
    planoCavernas,
  );
  const malhaMs = agoraMs() - tMalha0;
  dadosEnvio.estatisticas.tempos.macroMs = 0;
  dadosEnvio.estatisticas.tempos.biomasMs = 0;
  dadosEnvio.estatisticas.tempos.envelopeMs = 0;
  dadosEnvio.estatisticas.tempos.alturaMs = 0;
  dadosEnvio.estatisticas.tempos.aguaMs = 0;
  dadosEnvio.estatisticas.tempos.tilesMs = 0;
  dadosEnvio.estatisticas.tempos.posProcMs = 0;
  dadosEnvio.estatisticas.tempos.malhaMs = malhaMs;
  dadosEnvio.estatisticas.tempos.totalMs = agoraMs() - t0;

  return {
    cx,
    cz,
    seed,
    lod,
    dados: dadosEnvio,
    malhaTerreno,
    malhaAgua,
    lotesProps,
  };
}

ctx.onmessage = (evento: MessageEvent<MensagemParaWorker>) => {
  const msg = evento.data;

  if (msg.tipo === 'limparCache') {
    cacheDadosWorker.clear();
    return;
  }

  if (msg.tipo === 'planejarEstradas') {
    try {
      const ctxMundo = obterOuCriarContextoMundo(msg.entrada.parametros.seed, msg.entrada.parametros);
      const plano = executarPlanejamentoEstradasSerializado(msg.entrada, ctxMundo);
      const zpCfg = msg.entrada.zonasPerigo;
      const relatorioZonasPerigo = zpCfg
        ? gerarZonasPerigoComRelatorio({
            parametros: msg.entrada.parametros,
            spawnX: zpCfg.spawnX,
            spawnZ: zpCfg.spawnZ,
            vilas: zpCfg.vilas,
            estruturas: zpCfg.estruturas,
            estradas: plano.estradas,
            ehTerraSeca: criarAmostradorSecoComContexto(ctxMundo, msg.entrada.parametros),
          })
        : undefined;
      const resposta: MensagemDoWorker = {
        tipo: 'estradasProntas',
        idRequisicao: msg.idRequisicao,
        plano,
        relatorioZonasPerigo,
      };
      ctx.postMessage(resposta);
    } catch (err) {
      const resposta: MensagemDoWorker = {
        tipo: 'erro',
        idRequisicao: msg.idRequisicao,
        mensagem: err instanceof Error ? err.message : 'Erro ao planejar estradas.',
      };
      ctx.postMessage(resposta);
    }
    return;
  }

  if (msg.tipo === 'remesharChunk') {
    try {
      const podeCache = !temModificacoesLocais(msg.parametros);
      const chave = podeCache ? chaveCacheWorker(msg.seed, msg.cx, msg.cz, msg.parametros) : '';
      const cached = podeCache ? cacheDadosWorker.get(chave) : undefined;
      const base = msg.dados ?? (cached && cached.lod <= msg.lod ? cached : undefined);
      if (base) {
        if (podeCache && msg.dados) {
          inserirCacheWorker(chave, msg.dados);
        }
        const resultado = executarRemeshComDados(base, msg.cx, msg.cz, msg.seed, msg.lod, msg.parametros);
        const resposta: MensagemDoWorker = {
          tipo: 'chunkPronto',
          idRequisicao: msg.idRequisicao,
          resultado,
          reaproveitado: true,
        };
        ctx.postMessage(resposta, coletarTransferiveisChunk(resultado));
        return;
      }
      // Sem dados válidos em cache, cai para geração completa determinística
      const resultado = gerarChunk(msg.cx, msg.cz, msg.seed, msg.lod, msg.parametros);
      if (podeCache) {
        inserirCacheWorker(chave, resultado.dados);
      }
      const resposta: MensagemDoWorker = {
        tipo: 'chunkPronto',
        idRequisicao: msg.idRequisicao,
        resultado,
        reaproveitado: false,
      };
      ctx.postMessage(resposta, coletarTransferiveisChunk(resultado));
    } catch (err) {
      const resposta: MensagemDoWorker = {
        tipo: 'erro',
        idRequisicao: msg.idRequisicao,
        cx: msg.cx,
        cz: msg.cz,
        mensagem: err instanceof Error ? err.message : 'Erro ao remeshar chunk.',
      };
      ctx.postMessage(resposta);
    }
    return;
  }

  if (msg.tipo === 'gerarChunk') {
    try {
      const podeCache = !temModificacoesLocais(msg.parametros);
      const chave = podeCache ? chaveCacheWorker(msg.seed, msg.cx, msg.cz, msg.parametros) : '';
      const cached = podeCache ? cacheDadosWorker.get(chave) : undefined;
      if (cached && cached.lod <= msg.lod) {
        cacheDadosWorker.delete(chave);
        cacheDadosWorker.set(chave, cached);
        const resultado = executarRemeshComDados(cached, msg.cx, msg.cz, msg.seed, msg.lod, msg.parametros);
        const resposta: MensagemDoWorker = {
          tipo: 'chunkPronto',
          idRequisicao: msg.idRequisicao,
          resultado,
          reaproveitado: true,
        };
        ctx.postMessage(resposta, coletarTransferiveisChunk(resultado));
        return;
      }

      const resultado = gerarChunk(msg.cx, msg.cz, msg.seed, msg.lod, msg.parametros);
      if (podeCache) {
        inserirCacheWorker(chave, resultado.dados);
      }
      const resposta: MensagemDoWorker = {
        tipo: 'chunkPronto',
        idRequisicao: msg.idRequisicao,
        resultado,
        reaproveitado: false,
      };
      ctx.postMessage(resposta, coletarTransferiveisChunk(resultado));
    } catch (err) {
      const resposta: MensagemDoWorker = {
        tipo: 'erro',
        idRequisicao: msg.idRequisicao,
        cx: msg.cx,
        cz: msg.cz,
        mensagem: err instanceof Error ? err.message : 'Erro ao gerar chunk.',
      };
      ctx.postMessage(resposta);
    }
    return;
  }

  if (msg.tipo === 'gerar') {
    try {
      const resultado = gerarIlhaCompleta(msg.parametros, (fracao, etapa) => {
        const resposta: MensagemDoWorker = {
          tipo: 'progresso',
          idRequisicao: msg.idRequisicao,
          fracao,
          etapa,
        };
        ctx.postMessage(resposta);
      });

      const transferiveis: Transferable[] = [
        resultado.altitude.buffer,
        resultado.lajes.buffer,
        resultado.elevacao.buffer,
        resultado.inclinacao.buffer,
        resultado.temperatura.buffer,
        resultado.umidade.buffer,
        resultado.bioma.buffer,
        resultado.vegetacaoPot.buffer,
        resultado.fertilidade.buffer,
        resultado.pedregosidade.buffer,
        resultado.fluxo.buffer,
        resultado.tipoAgua.buffer,
        resultado.tile.buffer,
        resultado.minimapRgba.buffer,
        resultado.metaShaderRgba.buffer,
      ];

      for (const c of resultado.chunksTerreno) {
        transferiveis.push(c.positions.buffer, c.normals.buffer, c.uvs.buffer, c.colors.buffer, c.indices.buffer);
        if (c.transLocal) transferiveis.push(c.transLocal.buffer);
        if (c.transTopo) transferiveis.push(c.transTopo.buffer);
        if (c.transLados) transferiveis.push(c.transLados.buffer);
        if (c.transViz) transferiveis.push(c.transViz.buffer);
      }
      for (const w of resultado.chunksAgua) {
        transferiveis.push(
          w.positions.buffer,
          w.tipos.buffer,
          w.profundidades.buffer,
          w.fluxos.buffer,
          w.espumas.buffer,
          w.indices.buffer,
        );
      }
      for (const p of resultado.lotesProps) {
        transferiveis.push(p.dados.buffer);
      }

      const resposta: MensagemDoWorker = {
        tipo: 'concluido',
        idRequisicao: msg.idRequisicao,
        resultado,
      };
      ctx.postMessage(resposta, Array.from(new Set(transferiveis)));
    } catch (err) {
      const resposta: MensagemDoWorker = {
        tipo: 'erro',
        idRequisicao: msg.idRequisicao,
        mensagem: err instanceof Error ? err.message : 'Erro inesperado ao gerar o mundo.',
      };
      ctx.postMessage(resposta);
    }
  }
};
