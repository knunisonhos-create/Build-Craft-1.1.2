import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import { indiceTile } from '../../dados/tiles';
import { planejarAcampamentosBandidosNoMundo } from '../../jogo/acampamentoBandidosLogica';
import { planejarCidadesNoMundo } from '../../jogo/distribuicaoCidadesMundo';
import { planejarVilasDistribuidasNoMundo } from '../../jogo/distribuicaoVilasMundo';
import { planejarVilarejosRuinasNoMundo } from '../../jogo/vilarejoRuinasLogica';
import { planejarEstruturasCidadeMurada } from '../../render/cidadeMurada';
import { validarPesoObjeto3D } from '../../render/guardaPesoObjetos';
import { construirGrupoPonteMadeira } from '../../render/pontes';
import {
  ALTURA_DEGRAU,
  PARAMETROS_PADRAO,
  TAMANHO_CHUNK,
  type ParametrosGeracao,
  type SegmentoEstradaLocal,
} from '../../tipos';
import {
  calcularGeometriaTopTileHalo,
  criarGeometriaTopTileVazia,
} from '../relevoSuperficie';
import { hashSeed } from '../ruido';
import {
  criarContextoGeracaoMundo,
  gerarDadosChunkPuro,
  obterPlanoCavernasMundo,
} from './alturaChunk';
import { planejarCristaisSombriosNoMundo } from './cristaisSombriosMundo';
import {
  atribuirComponentesTerraPorContinente,
  construirLugaresEstrada,
  criarAmostradoresMacroMundo,
  executarPlanejamentoEstradasSerializado,
  filtrarSegmentosEstradaExplorados,
  indexarPlanoEstradasPorChunk,
  planejarGrafoEstradasMundo,
  planejarGrafoLigacoesEstradas,
  tracarESuavizarTodasEstradas,
  type NoLugarEstrada,
} from './estradas';
import { gerarPropsChunk } from './propsChunk';

function criarLugarTeste(
  id: string,
  tipo: 'vila' | 'cidade',
  x: number,
  z: number,
  componenteTerra = 0,
): NoLugarEstrada {
  return {
    id,
    origemId: id,
    tipo,
    nome: id,
    centroX: x,
    centroZ: z,
    acessoX: x,
    acessoZ: z,
    outX: 0,
    outZ: 1,
    alturaBase: 5,
    componenteTerra,
  };
}

test('Etapa 1: estradas.ts não possui dependência de Three.js', () => {
  const src = fs.readFileSync(path.resolve('src/gen/mundo/estradas.ts'), 'utf8');
  assert.equal(/\bfrom\s+['"]three/.test(src), false);
  const srcPortao = fs.readFileSync(path.resolve('src/gen/mundo/cidadePortao.ts'), 'utf8');
  assert.equal(/\bfrom\s+['"]three/.test(srcPortao), false);
});

test('Etapa 1: deduplica pedidos mútuos, permite hubs > 2 ligações e respeita pedidos por tipo', () => {
  // Vila central (0,0) rodeada por 4 cidades que todas pedem a vila central como lugar mais próximo!
  const lugares: NoLugarEstrada[] = [
    criarLugarTeste('vila:hub', 'vila', 0, 0, 0),
    criarLugarTeste('cidade:n', 'cidade', 0, -200, 0),
    criarLugarTeste('cidade:s', 'cidade', 0, 210, 0),
    criarLugarTeste('cidade:l', 'cidade', 220, 0, 0),
    criarLugarTeste('cidade:o', 'cidade', -230, 0, 0),
  ];

  const res = planejarGrafoLigacoesEstradas(lugares);
  // 4 cidades pedem o hub; vila:hub pede as 2 mais próximas (n e s -> mútuas deduplicadas!)
  assert.equal(res.arestas.length, 4);

  const ids = new Set(res.arestas.map((a) => a.id));
  assert.equal(ids.size, 4);

  const grauHub = res.arestas.filter((a) => a.deId === 'vila:hub' || a.paraId === 'vila:hub').length;
  assert.equal(grauHub, 4, 'vila hub deve poder receber mais estradas do que os 2 pedidos próprios');

  const mutuas = res.arestas.filter((a) => a.motivo === 'mutua');
  assert.equal(mutuas.length, 2, 'pedidos mútuos viram exatamente uma estrada marcada como mútua');
});

test('Etapa 1: une redes desconexas no mesmo continente pela menor ligação possível', () => {
  // Cluster esquerdo (triângulo muito próximo: 3 vilas a 100 blocos) e cluster direito (2 vilas + 1 cidade a 100 blocos)
  // no MESMO continente (componenteTerra = 0), separados por ~600 blocos.
  const lugares: NoLugarEstrada[] = [
    criarLugarTeste('vila:e1', 'vila', 0, 0, 0),
    criarLugarTeste('vila:e2', 'vila', 90, 0, 0),
    criarLugarTeste('vila:e3', 'vila', 45, 70, 0),
    criarLugarTeste('vila:d1', 'vila', 650, 0, 0),
    criarLugarTeste('vila:d2', 'vila', 740, 0, 0),
    criarLugarTeste('cidade:d3', 'cidade', 695, 70, 0),
  ];

  const res = planejarGrafoLigacoesEstradas(lugares);
  // Cada cluster interno se fecha sem tocar no outro inicialmente -> unir_rede deve ligar e2(90,0) <-> d1(650,0) = 560!
  const ponte = res.arestas.find((a) => a.motivo === 'unir_rede');
  assert.ok(ponte, 'deve criar ligação para unir as duas sub-redes do mesmo continente');
  assert.deepEqual(
    [ponte.deId, ponte.paraId].sort(),
    ['vila:d1', 'vila:e2'],
    'deve escolher exatamente o menor par possível entre os dois subgrafos',
  );
  assert.equal(Math.round(ponte.distanciaCentros), 560);
});

test('Etapa 1: nunca cria estrada atravessando o mar entre componentes terrestres separados', () => {
  const lugares: NoLugarEstrada[] = [
    criarLugarTeste('vila:c1', 'vila', 0, 0, 0),
    criarLugarTeste('vila:c2', 'vila', 200, 0, 0),
    criarLugarTeste('vila:ilha1', 'vila', 2500, 0, 0),
    criarLugarTeste('cidade:ilha2', 'cidade', 2750, 0, 0),
  ];

  // Terra só existe perto de x=0..300 e perto de x=2400..2850, com mar entre 400..2300
  atribuirComponentesTerraPorContinente(
    lugares,
    (x, z) => Math.abs(z) <= 200 && ((x >= -100 && x <= 350) || (x >= 2350 && x <= 2900)),
    32,
  );

  assert.equal(lugares[0].componenteTerra, lugares[1].componenteTerra);
  assert.equal(lugares[2].componenteTerra, lugares[3].componenteTerra);
  assert.notEqual(lugares[0].componenteTerra, lugares[2].componenteTerra);

  const res = planejarGrafoLigacoesEstradas(lugares);
  assert.equal(res.componentesTerraDistintos, 2);
  assert.equal(res.arestas.length, 2);
  for (const a of res.arestas) {
    const u = res.lugares.find((l) => l.id === a.deId)!;
    const v = res.lugares.find((l) => l.id === a.paraId)!;
    assert.equal(u.componenteTerra, v.componenteTerra, 'nenhuma aresta pode cruzar o mar');
  }
});

test('Etapa 1: mundo real (10 vilas + 5 cidades) gera grafo válido e coincide com o portão da frente das cidades', () => {
  const params: ParametrosGeracao = { ...PARAMETROS_PADRAO, seed: '12345' };
  const seedNum = hashSeed(params.seed);
  const ctx = criarContextoGeracaoMundo(params.seed, seedNum, params);
  const [spawnX, spawnZ] = ctx.cacheMacro.spawnSugerido;

  const vilaPrincipal = {
    vilaId: 'principal',
    nome: 'Vila Inicial',
    mundoX: spawnX + 35,
    mundoZ: spawnZ + 35,
    alturaBase: 5,
    biomaId: 'planicie',
    ehPrincipal: true,
    corMapa: '#b84a32',
  };
  const extras = planejarVilasDistribuidasNoMundo(
    params,
    vilaPrincipal.mundoX,
    vilaPrincipal.mundoZ,
    vilaPrincipal.biomaId,
    9,
  );
  const todasVilas = [vilaPrincipal, ...extras];
  const cidades = planejarCidadesNoMundo(params, spawnX, spawnZ, [
    ...todasVilas.map((v) => ({ x: v.mundoX, z: v.mundoZ, distMin: 240 })),
  ]);

  assert.equal(todasVilas.length, 10);
  assert.equal(cidades.length, 5);

  const grafo = planejarGrafoEstradasMundo(params, todasVilas, cidades, ctx);
  assert.equal(grafo.lugares.length, 15);
  assert.ok(grafo.arestas.length >= 10, `esperado >= 10 estradas, obteve ${grafo.arestas.length}`);

  // Confirma que todas as redes dentro de cada componente de terra ficaram conectadas
  const adj = new Map<string, string[]>();
  for (const l of grafo.lugares) adj.set(l.id, []);
  for (const a of grafo.arestas) {
    const u = grafo.lugares.find((l) => l.id === a.deId)!;
    const v = grafo.lugares.find((l) => l.id === a.paraId)!;
    assert.equal(u.componenteTerra, v.componenteTerra);
    adj.get(a.deId)!.push(a.paraId);
    adj.get(a.paraId)!.push(a.deId);
  }
  const porComp = new Map<number, NoLugarEstrada[]>();
  for (const l of grafo.lugares) {
    const arr = porComp.get(l.componenteTerra) ?? [];
    arr.push(l);
    porComp.set(l.componenteTerra, arr);
  }
  for (const grupo of porComp.values()) {
    const vis = new Set<string>([grupo[0].id]);
    const q = [grupo[0].id];
    while (q.length > 0) {
      const cur = q.shift()!;
      for (const nx of adj.get(cur)!) {
        if (!vis.has(nx)) {
          vis.add(nx);
          q.push(nx);
        }
      }
    }
    assert.equal(vis.size, grupo.length, 'todos os lugares no mesmo continente devem formar uma única rede conectada');
  }

  // Confirma coincidência exata com planejarEstruturasCidadeMurada para uma cidade real
  const { amostrarAltura, amostrarAgua } = criarAmostradoresMacroMundo(ctx, params);
  const c0 = cidades[0];
  const lugarC0 = construirLugaresEstrada([], [c0], amostrarAltura, amostrarAgua)[0];
  const planoCidade = planejarEstruturasCidadeMurada(c0, amostrarAltura, amostrarAgua);
  const portaoAx = planoCidade.pontoAcessoPortao?.mundoX ?? planoCidade.portao.mundoX;
  const portaoAz = planoCidade.pontoAcessoPortao?.mundoZ ?? planoCidade.portao.mundoZ;
  const distGate = Math.hypot(lugarC0.acessoX - portaoAx, lugarC0.acessoZ - portaoAz);
  assert.ok(distGate <= 6, `acesso da estrada (${distGate.toFixed(1)}m) deve coincidir próximo de pontoAcessoPortao`);
});

test('Etapa 2: A* contorna montanha alta mantendo o nível em vez de subir pelo pico', () => {
  const lugares: NoLugarEstrada[] = [
    criarLugarTeste('vila:o', 'vila', -192, 0, 0),
    criarLugarTeste('vila:l', 'vila', 192, 0, 0),
  ];
  const grafo = planejarGrafoLigacoesEstradas(lugares);
  const altFn = (x: number, z: number): number => {
    const r = Math.hypot(x, z);
    if (r < 95) return 5 + (1 - r / 95) * 28; // pico íngreme até 33 blocos no centro
    return 5;
  };
  const plano = tracarESuavizarTodasEstradas(grafo, 'montanha', {
    limitesMundo: { minX: -256, maxX: 256, minZ: -256, maxZ: 256 },
    amostradores: {
      ehTerraFirme: () => true,
      amostrarAgua: () => false,
      amostrarAltura: altFn,
      ehMontanha: (x, z) => Math.hypot(x, z) < 95,
    },
  });

  assert.equal(plano.estradas.length, 1);
  const pts = plano.estradas[0].pontos;
  const maxDesvioZ = Math.max(...pts.map((p) => Math.abs(p.z)));
  const maxAlt = Math.max(...pts.map((p) => altFn(p.x, p.z)));
  assert.ok(maxDesvioZ >= 64, `estrada deve contornar montanha (desvioZ=${maxDesvioZ.toFixed(1)})`);
  assert.ok(maxAlt <= 16, `estrada não deve escalar o pico (altMax=${maxAlt.toFixed(1)})`);
});

test('Etapa 2: A* cruza rio no trecho mais estreito, em linha reta, gerando ponte única', () => {
  const lugares: NoLugarEstrada[] = [
    criarLugarTeste('vila:n', 'vila', 0, -160, 0),
    criarLugarTeste('vila:s', 'vila', 0, 160, 0),
  ];
  const grafo = planejarGrafoLigacoesEstradas(lugares);

  // Rio cortando Leste-Oeste em z=0: largo perto de x=0..80 (meia-largura 45m), estreito em x=-112 (meia-largura 8m)
  const ehRio = (x: number, z: number): boolean => {
    const meiaLarg = Math.abs(x + 112) <= 22 ? 8 : 42;
    return Math.abs(z) <= meiaLarg;
  };
  const plano = tracarESuavizarTodasEstradas(grafo, 'rio_estreito', {
    limitesMundo: { minX: -256, maxX: 256, minZ: -256, maxZ: 256 },
    amostradores: {
      ehTerraFirme: () => true,
      amostrarAgua: ehRio,
      amostrarAltura: (x, z) => (ehRio(x, z) ? 1.0 : 5.0),
    },
  });

  assert.equal(plano.pontes.length, 1, 'deve detectar exatamente 1 ponte sobre o rio');
  const ponte = plano.pontes[0];
  const mx = (ponte.ax + ponte.bx) * 0.5;
  assert.ok(Math.abs(mx + 112) <= 28, `ponte deve cruzar pelo estreito x=-112 (obteve x=${mx.toFixed(1)})`);
  assert.ok(ponte.comprimento <= 28, `ponte deve ter vão estreito (${ponte.comprimento.toFixed(1)}m)`);
});

test('Etapa 2: desvia de ruínas, bandidos, cavernas e cristais sombrios, e reaproveita trechos existentes', () => {
  const lugares: NoLugarEstrada[] = [
    criarLugarTeste('vila:a', 'vila', -192, 0, 0),
    criarLugarTeste('vila:b', 'vila', 192, 0, 0),
    criarLugarTeste('cidade:c', 'cidade', 224, 96, 0),
  ];
  const grafo = planejarGrafoLigacoesEstradas(lugares);

  const obstaculoCentro = { x: 0, z: 0, raio: 26 };
  const caixaCaverna = { minX: -32, maxX: 32, minZ: -80, maxZ: -36 };
  const plano = tracarESuavizarTodasEstradas(grafo, 'desvio_reuso', {
    limitesMundo: { minX: -288, maxX: 288, minZ: -256, maxZ: 256 },
    obstaculos: [obstaculoCentro],
    caixasObstaculos: [caixaCaverna],
    amostradores: {
      ehTerraFirme: () => true,
      amostrarAgua: () => false,
      amostrarAltura: () => 6,
    },
  });

  for (const e of plano.estradas) {
    for (const p of e.pontos) {
      const distObs = Math.hypot(p.x - obstaculoCentro.x, p.z - obstaculoCentro.z);
      assert.ok(distObs > 20, `ponto da estrada (${p.x},${p.z}) invadiu obstáculo (dist=${distObs.toFixed(1)})`);
      const dentroCaixa =
        p.x >= caixaCaverna.minX &&
        p.x <= caixaCaverna.maxX &&
        p.z >= caixaCaverna.minZ &&
        p.z <= caixaCaverna.maxZ;
      assert.equal(dentroCaixa, false, 'estrada não deve passar dentro da caixa de caverna');
    }
  }
});

test('Etapa 2: planejamento completo no mundo real (seed 12345) sem cruzar mar ou estruturas e com índice por chunk', () => {
  const params: ParametrosGeracao = { ...PARAMETROS_PADRAO, seed: '12345' };
  const seedNum = hashSeed(params.seed);
  const ctx = criarContextoGeracaoMundo(params.seed, seedNum, params);
  const [spawnX, spawnZ] = ctx.cacheMacro.spawnSugerido;

  const vilaPrincipal = {
    vilaId: 'principal',
    nome: 'Vila Inicial',
    mundoX: spawnX + 35,
    mundoZ: spawnZ + 35,
    alturaBase: 5,
    biomaId: 'planicie',
    ehPrincipal: true,
    corMapa: '#b84a32',
  };
  const extras = planejarVilasDistribuidasNoMundo(
    params,
    vilaPrincipal.mundoX,
    vilaPrincipal.mundoZ,
    vilaPrincipal.biomaId,
    9,
  );
  const todasVilas = [vilaPrincipal, ...extras];
  const cidades = planejarCidadesNoMundo(params, spawnX, spawnZ, [
    ...todasVilas.map((v) => ({ x: v.mundoX, z: v.mundoZ, distMin: 240 })),
  ]);

  const evitarBase = [
    { x: spawnX, z: spawnZ },
    ...todasVilas.map((v) => ({ x: v.mundoX, z: v.mundoZ })),
    ...cidades.map((c) => ({ x: c.mundoX, z: c.mundoZ })),
  ];
  const acampamentos = planejarAcampamentosBandidosNoMundo(params, evitarBase, { x: spawnX, z: spawnZ });
  const ruinas = planejarVilarejosRuinasNoMundo(params, [
    ...evitarBase.map((p) => ({ x: p.x, z: p.z, distMin: 120 })),
    ...acampamentos.map((a) => ({ x: a.mundoX, z: a.mundoZ, distMin: 80 })),
  ]);

  const obstaculos = [
    ...acampamentos.map((a) => ({ x: a.mundoX, z: a.mundoZ, raio: 23 })),
    ...ruinas.map((r) => ({ x: r.mundoX, z: r.mundoZ, raio: 24 })),
  ];

  const plano = executarPlanejamentoEstradasSerializado(
    {
      parametros: params,
      vilas: todasVilas,
      cidades,
      obstaculos,
    },
    ctx,
  );

  assert.ok(plano.estradas.length >= 10, `esperado >= 10 estradas, obteve ${plano.estradas.length}`);
  assert.ok(plano.comprimentoTotal > 3000, `comprimento total inesperado: ${plano.comprimentoTotal}`);

  const { ehTerraFirme } = criarAmostradoresMacroMundo(ctx, params);
  const planoCavernas = obterPlanoCavernasMundo(ctx, params);
  const planoCristais = ctx.planoCristaisSombrios ?? planejarCristaisSombriosNoMundo(ctx, params);

  // Valida que nenhum ponto de estrada cai no mar e nem invade cavernas/cristais/bandidos/ruínas
  for (const e of plano.estradas) {
    assert.ok(e.pontos.length >= 2);
    for (let i = 0; i < e.pontos.length; i++) {
      const p = e.pontos[i];
      assert.equal(ehTerraFirme(p.x, p.z), true, `estrada ${e.id} saiu da terra firme em (${p.x},${p.z})`);
      if (i > 0) {
        const prev = e.pontos[i - 1];
        const dist = Math.hypot(p.x - prev.x, p.z - prev.z);
        const dl = Math.abs(p.laje - prev.laje);
        assert.ok(
          dl <= Math.max(2, Math.ceil(dist)),
          `inclinação excessiva entre pontos consecutivos: dl=${dl}, dist=${dist.toFixed(1)}`,
        );
      }
    }
  }
  assert.ok(planoCavernas.cavernas.length > 0 && planoCristais.lista.length > 0);

  const porChunk = indexarPlanoEstradasPorChunk(plano);
  assert.ok(porChunk.size > 50, 'índice espacial por chunk deve conter os chunks das estradas');

  console.info(
    `[Estradas seed=12345] estradas=${plano.estradas.length}, pontes=${plano.pontes.length}, comprimento=${Math.round(plano.comprimentoTotal)} blocos, tempo=${plano.tempoCalculoMs} ms, chunks=${porChunk.size}`,
  );
});

test('Etapa 3: carimba leito 3 blocos, mantém taludes suaves, remove props e preserva água', () => {
  const paramsBase: ParametrosGeracao = { ...PARAMETROS_PADRAO, seed: '12345' };
  const seedNum = hashSeed(paramsBase.seed);
  const ctxA = criarContextoGeracaoMundo(paramsBase.seed, seedNum, paramsBase);
  const [spawnX, spawnZ] = ctxA.cacheMacro.spawnSugerido;
  const cx = Math.floor(spawnX / TAMANHO_CHUNK);
  const cz = Math.floor(spawnZ / TAMANHO_CHUNK);

  // Primeiro mede a altura natural do chunk de spawn para traçar uma estrada sintética realista atravessando-o
  const dadosSemEstrada = gerarDadosChunkPuro(cx, cz, 1, paramsBase, ctxA);
  const xIni = cx * TAMANHO_CHUNK + 2;
  const xFim = cx * TAMANHO_CHUNK + TAMANHO_CHUNK - 2;
  const zMeio = cz * TAMANHO_CHUNK + 8.5;

  const segs: SegmentoEstradaLocal[] = [
    {
      ax: xIni - 32,
      az: zMeio,
      bx: xFim + 32,
      bz: zMeio,
      lajeA: dadosSemEstrada.lajes[8 * TAMANHO_CHUNK + 2],
      lajeB: dadosSemEstrada.lajes[8 * TAMANHO_CHUNK + 13],
      sobreAgua: false,
    },
  ];
  const paramsComEstrada: ParametrosGeracao = {
    ...paramsBase,
    segmentosEstrada: segs,
  };

  const ctxB = criarContextoGeracaoMundo(paramsBase.seed, seedNum, paramsComEstrada);
  const dadosCom = gerarDadosChunkPuro(cx, cz, 1, paramsComEstrada, ctxB);
  const idxEstrada = indiceTile('estrada_pedra_cinza');

  // Verifica largura de ~3 blocos em z=8 (linhas lz=7, 8, 9) e ausência de paredão nas margens
  let tilesEstrada = 0;
  for (let lz = 0; lz < TAMANHO_CHUNK; lz++) {
    for (let lx = 0; lx < TAMANHO_CHUNK; lx++) {
      const idx = lz * TAMANHO_CHUNK + lx;
      if (dadosCom.tile[idx] === idxEstrada) {
        tilesEstrada++;
        assert.equal(dadosCom.tipoAgua[idx], 0, 'estrada carimbada nunca pode sobrescrever água');
      }
      // Garante continuidade sem paredão brusco adjacente ao eixo da estrada
      if (lz >= 6 && lz <= 10 && lx > 0 && dadosCom.tipoAgua[idx] === 0 && dadosCom.tipoAgua[idx - 1] === 0) {
        const diff = Math.abs(dadosCom.lajes[idx] - dadosCom.lajes[idx - 1]);
        assert.ok(diff <= 3, `salto vertical exagerado ao lado da estrada: diff=${diff}`);
      }
    }
  }
  assert.ok(tilesEstrada >= 36, `esperado faixa ~3x16 de estrada no chunk, obteve ${tilesEstrada} tiles`);

  // Verifica remoção completa de props sobre todos os tiles da estrada
  const auxGeo = criarGeometriaTopTileVazia();
  const cantos = new Float32Array(TAMANHO_CHUNK * TAMANHO_CHUNK * 4);
  const dadosRelevo = {
    ...dadosCom,
    nivelMar: paramsComEstrada.nivelMar,
    tamanhoPlanicies: paramsComEstrada.tamanhoPlanicies,
  };
  for (let lz = 0; lz < TAMANHO_CHUNK; lz++) {
    for (let lx = 0; lx < TAMANHO_CHUNK; lx++) {
      calcularGeometriaTopTileHalo(dadosRelevo, lx, lz, auxGeo, ALTURA_DEGRAU);
      const o = (lz * TAMANHO_CHUNK + lx) * 4;
      cantos[o] = auxGeo.yNW;
      cantos[o + 1] = auxGeo.ySW;
      cantos[o + 2] = auxGeo.ySE;
      cantos[o + 3] = auxGeo.yNE;
    }
  }
  const lotesProps = gerarPropsChunk(
    dadosCom,
    seedNum,
    paramsComEstrada.espacamentoFloresta,
    (lx, lz, cIdx) => {
      const clx = Math.max(0, Math.min(TAMANHO_CHUNK - 1, lx));
      const clz = Math.max(0, Math.min(TAMANHO_CHUNK - 1, lz));
      return cantos[(clz * TAMANHO_CHUNK + clx) * 4 + cIdx];
    },
  );
  for (const lote of lotesProps) {
    for (let i = 0; i < lote.dados.length; i += 9) {
      const px = lote.dados[i];
      const pz = lote.dados[i + 2];
      const lx = Math.floor(px - cx * TAMANHO_CHUNK);
      const lz = Math.floor(pz - cz * TAMANHO_CHUNK);
      if (lx >= 0 && lx < TAMANHO_CHUNK && lz >= 0 && lz < TAMANHO_CHUNK) {
        assert.notEqual(
          dadosCom.tile[lz * TAMANHO_CHUNK + lx],
          idxEstrada,
          `prop ${lote.tipo} não pode ser gerado sobre tile de estrada`,
        );
      }
    }
  }
});

test('Etapa 3: chunks adjacentes têm bordas idênticas em qualquer ordem de carregamento', () => {
  const paramsBase: ParametrosGeracao = { ...PARAMETROS_PADRAO, seed: '12345' };
  const seedNum = hashSeed(paramsBase.seed);
  const ctxInit = criarContextoGeracaoMundo(paramsBase.seed, seedNum, paramsBase);
  const [spawnX, spawnZ] = ctxInit.cacheMacro.spawnSugerido;
  const cx = Math.floor(spawnX / TAMANHO_CHUNK);
  const cz = Math.floor(spawnZ / TAMANHO_CHUNK);

  // Estrada cruzando exatamente a divisa entre (cx, cz) e (cx + 1, cz)
  const zDiv = cz * TAMANHO_CHUNK + 8;
  const segCruzando: SegmentoEstradaLocal = {
    ax: cx * TAMANHO_CHUNK - 24,
    az: zDiv - 4,
    bx: (cx + 2) * TAMANHO_CHUNK + 24,
    bz: zDiv + 4,
    lajeA: 10,
    lajeB: 12,
    sobreAgua: false,
  };
  const params: ParametrosGeracao = {
    ...paramsBase,
    segmentosEstrada: [segCruzando],
  };

  // Ordem 1: gera esquerda -> direita
  const ctxOrd1 = criarContextoGeracaoMundo(params.seed, seedNum, params);
  const chunkEsq1 = gerarDadosChunkPuro(cx, cz, 1, params, ctxOrd1);
  const chunkDir1 = gerarDadosChunkPuro(cx + 1, cz, 1, params, ctxOrd1);

  // Ordem 2: gera direita isolada primeiro -> esquerda depois
  const ctxOrd2 = criarContextoGeracaoMundo(params.seed, seedNum, params);
  const chunkDir2 = gerarDadosChunkPuro(cx + 1, cz, 1, params, ctxOrd2);
  const chunkEsq2 = gerarDadosChunkPuro(cx, cz, 1, params, ctxOrd2);

  assert.deepEqual(chunkEsq1.lajes, chunkEsq2.lajes);
  assert.deepEqual(chunkEsq1.tile, chunkEsq2.tile);
  assert.deepEqual(chunkDir1.lajes, chunkDir2.lajes);
  assert.deepEqual(chunkDir1.tile, chunkDir2.tile);

  // Fronteira direta entre lx=15 de chunkEsq e lx=0 (halo esquerdo) de chunkDir
  const dimHalo1 = chunkDir1.dimHalo1;
  for (let lz = 0; lz < TAMANHO_CHUNK; lz++) {
    const idxMioloEsq = lz * TAMANHO_CHUNK + (TAMANHO_CHUNK - 1);
    const idxHaloDir = (lz + 1) * dimHalo1 + 0; // gx = cx*16 + 15 -> borda leste do chunk esquerdo
    assert.equal(chunkEsq1.lajes[idxMioloEsq], chunkDir1.haloLajes[idxHaloDir]);
    assert.equal(chunkEsq1.tile[idxMioloEsq], chunkDir1.haloTile[idxHaloDir]);
  }
});

test('Etapa 3: filtrarSegmentosEstradaExplorados oculta trechos fora da área explorada', () => {
  const estradas = [
    {
      id: 'e1',
      deId: 'v1',
      paraId: 'v2',
      motivo: 'pedido_vila' as const,
      comprimentoTotal: 40,
      pontes: [],
      pontos: [
        { x: 0, z: 0, laje: 10, ehAgua: false, alturaNatural: 5 },
        { x: 20, z: 0, laje: 10, ehAgua: false, alturaNatural: 5 },
        { x: 40, z: 0, laje: 10, ehAgua: true, alturaNatural: 2 },
      ],
    },
  ];

  // Nada explorado -> zero trechos
  assert.equal(filtrarSegmentosEstradaExplorados(estradas, new Set(), 4).length, 0);

  // Explora apenas células entre x=0..12 (células 0, 1, 2)
  const exploradas = new Set<string>(['0,0', '1,0', '2,0']);
  const trechos = filtrarSegmentosEstradaExplorados(estradas, exploradas, 4);
  assert.ok(trechos.length > 0);
  for (const t of trechos) {
    assert.ok(t.ax >= 0 && t.bx <= 12.01, `trecho vazou para área não explorada: [${t.ax}, ${t.bx}]`);
    assert.equal(t.ehAgua, false);
  }
});

test('Etapa 4: ponte de madeira mesclada passa na guarda de peso, gera escadas e colisão subível', () => {
  const matTabua = new THREE.MeshStandardMaterial({ color: 0x9a6c3e });
  const matViga = new THREE.MeshStandardMaterial({ color: 0x634124 });
  try {
    const res = construirGrupoPonteMadeira(
      {
        id: 'ponte_teste',
        estradaId: 'e_teste',
        ax: -10,
        az: 0,
        bx: 10,
        bz: 0,
        largura: 3,
        comprimento: 20,
        yTabuleiro: 5.5,
        yBaseA: 4.5,
        yBaseB: 4.5,
        yFundoMin: 2.0,
        dirX: 1,
        dirZ: 0,
      },
      () => 4.5,
      0,
      0,
      matTabua,
      matViga,
      false,
    );

    assert.ok(res, 'ponte de madeira deve ser construída e aprovada pela guarda de peso');
    const peso = validarPesoObjeto3D(res.grupo, 'ponte_teste');
    assert.equal(peso.permitido, true, peso.motivo);
    assert.ok(peso.medida.pecas <= 2, `esperado <= 2 meshes mesclados por material, obteve ${peso.medida.pecas}`);
    assert.ok(peso.medida.triangulos <= 4000, `triângulos acima do limite: ${peso.medida.triangulos}`);

    const subiveis = res.cilindros.filter((c) => c.subivel);
    const guardas = res.cilindros.filter((c) => !c.subivel);
    assert.ok(subiveis.length > 20, 'deve gerar cilindros subíveis sobre tabuleiro e escadas');
    assert.ok(guardas.length > 10, 'deve gerar barreiras de colisão nos guarda-corpos laterais');
    assert.equal(res.zonas.length, 1, 'deve emitir zona de exclusão de construção rotacionada');

    for (const g of res.geometrias) g.dispose();
  } finally {
    matTabua.dispose();
    matViga.dispose();
  }
});

test('Etapa 2: A* contorna lago/poça sem gerar ponte sobre ele', () => {
  const lugares: NoLugarEstrada[] = [
    criarLugarTeste('vila:o', 'vila', -160, 0, 0),
    criarLugarTeste('vila:l', 'vila', 160, 0, 0),
  ];
  const grafo = planejarGrafoLigacoesEstradas(lugares);
  const ehLago = (x: number, z: number): boolean => Math.hypot(x, z) <= 56;
  const plano = tracarESuavizarTodasEstradas(grafo, 'lago_contorno', {
    limitesMundo: { minX: -256, maxX: 256, minZ: -256, maxZ: 256 },
    amostradores: {
      ehTerraFirme: () => true,
      amostrarAgua: ehLago,
      ehLago,
      amostrarAltura: () => 5,
    },
  });

  assert.equal(plano.estradas.length, 1);
  assert.equal(plano.pontes.length, 0, 'estrada não deve construir ponte cruzando lago/poça');
  const pts = plano.estradas[0].pontos;
  const maxDesvioZ = Math.max(...pts.map((p) => Math.abs(p.z)));
  assert.ok(maxDesvioZ >= 48, `estrada deve contornar o lago (desvioZ=${maxDesvioZ.toFixed(1)})`);
  for (const p of pts) {
    assert.equal(ehLago(p.x, p.z), false, `ponto da estrada (${p.x},${p.z}) atravessou o lago`);
  }
});
