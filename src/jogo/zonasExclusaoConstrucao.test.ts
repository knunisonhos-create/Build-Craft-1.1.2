const ctxStub: any = new Proxy(
  {},
  {
    get: (_t, k) =>
      k === 'createImageData'
        ? (w: number, h: number) => ({
            data: new Uint8ClampedArray(Math.max(4, (w || 1) * (h || 1) * 4)),
          })
        : k === 'getImageData'
          ? (_a: number, _b: number, w: number, h: number) => ({
              data: new Uint8ClampedArray(Math.max(4, (w || 1) * (h || 1) * 4)),
            })
        : typeof k === 'string'
          ? () => {}
          : undefined,
    set: () => true,
  },
);
(globalThis as any).document ??= {
  createElement: () => ({ width: 0, height: 0, getContext: () => ctxStub, style: {} }),
};

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  criarZonasBlocosConstrucao,
  criarZonaCaixaRotacionada,
  criarZonaCirculo,
  criarZonaEstacaoConstrucao,
  pontoEmZonaConstrucao,
  pontoEmZonasConstrucao,
} from './zonasExclusaoConstrucao';
import { CoberturaGrama } from '../render/coberturaGrama';
import { RecursosChao } from '../render/recursosChao';
import { GerenciadorNodosColeta } from '../render/nodosColeta';
import { GerenciadorProps } from '../render/props';
import { ColisaoProps3D } from '../render/colisaoProps';
import { gerarChunk, gerarJanelaMapa, obterCentroIlhaInicial } from '../gen/geracao';
import { PARAMETROS_PADRAO, TAMANHO_CHUNK, type LotePropInstancias } from '../tipos';

test('zonas de blocos de construcao cobrem tiles da parede/piso sem invadir tiles vizinhos', () => {
  const blocos = [
    { sx: 10.5, sz: 20.5, y: 1.0 },
    { sx: 11.5, sz: 20.5, y: 1.0 },
    { sx: 12.5, sz: 20.5, y: 1.0 },
  ];
  const zonas = criarZonasBlocosConstrucao(blocos, 0.06, '__parede_1');
  assert.equal(zonas.length, 1);
  // Dentro dos 3 tiles construídos (incluindo tufos nas margens 0.18..0.82)
  assert.equal(pontoEmZonasConstrucao(zonas, 10.18, 20.18), true);
  assert.equal(pontoEmZonasConstrucao(zonas, 12.82, 20.82), true);
  // Tile vizinho imediato (z = 21.18 .. 21.82) permanece livre
  assert.equal(pontoEmZonasConstrucao(zonas, 11.5, 21.18), false);
  assert.equal(pontoEmZonasConstrucao(zonas, 9.8, 20.5), false);
});

test('zonas rotacionadas (Loja, saco de dormir, bancadas) respeitam rotacao no solo', () => {
  const zonaLoja = criarZonaCaixaRotacionada(10, 10, 2.25, 2.05, Math.PI / 4);
  assert.equal(pontoEmZonaConstrucao(zonaLoja, 10, 10), true);
  assert.equal(pontoEmZonaConstrucao(zonaLoja, 13.2, 10), false);

  const saco = criarZonaEstacaoConstrucao('saco_dormir', 's1', 5, 5, Math.PI / 2);
  // Com yaw = 90°, comprimento 1.08 fica ao longo do eixo X
  assert.equal(pontoEmZonaConstrucao(saco, 5.95, 5.0), true);
  assert.equal(pontoEmZonaConstrucao(saco, 5.0, 5.95), false);
});

test('CoberturaGrama remove tufos imediatamente ao construir e impede recriacao ao recarregar chunk', () => {
  const p0: any = { ...PARAMETROS_PADRAO, seed: 'abc' };
  const [sx, sz] = obterCentroIlhaInicial(p0);
  const cxBase = Math.floor(sx / TAMANHO_CHUNK);
  const czBase = Math.floor(sz / TAMANHO_CHUNK);

  const grama = new CoberturaGrama();
  const chunksGerados: Array<{ cx: number; cz: number; dados: any }> = [];
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = cxBase + dx;
      const cz = czBase + dz;
      const dados = gerarChunk(cx, cz, p0.seed, 1, p0).dados;
      chunksGerados.push({ cx, cz, dados });
      grama.criarMeshChunkStreaming(`${cx},${cz}`, dados, 12345, 0, 0, 0.2, 0.35, []);
    }
  }

  // Escolhe um tufo existente e constrói uma fogueira/casa em cima dele
  const todosAntes = grama.listarTufosVivos(sx, sz, 60);
  assert.ok(todosAntes.length > 10, 'precisa haver grama na ilha para testar');
  const alvo = todosAntes[0];
  const chunkAlvo = chunksGerados.find(
    (c) => Math.floor(alvo.x / TAMANHO_CHUNK) === c.cx && Math.floor(alvo.z / TAMANHO_CHUNK) === c.cz,
  )!;
  assert.ok(chunkAlvo);
  const zonaCasa = criarZonaCirculo(alvo.x, alvo.z, 2.75, 'casa_teste');

  const antesNaZona = grama.contarTufosVivosNaArea(
    alvo.x - 2.75,
    alvo.x + 2.75,
    alvo.z - 2.75,
    alvo.z + 2.75,
  );
  assert.ok(antesNaZona > 0);

  grama.registrarZonasSemGrama([zonaCasa]);
  const depoisNaZona = grama.listarTufosVivos(alvo.x, alvo.z, 2.75).filter((t) =>
    pontoEmZonaConstrucao(zonaCasa, t.x, t.z),
  );
  assert.equal(depoisNaZona.length, 0, 'grama dentro da construcao deve sumir imediatamente');

  // Recarrega o chunk (streaming unload + reload): grama continua bloqueada
  const chaveAlvo = `${chunkAlvo.cx},${chunkAlvo.cz}`;
  grama.removerChunk(chaveAlvo);
  grama.criarMeshChunkStreaming(chaveAlvo, chunkAlvo.dados, 12345, 0, 0, 0.2, 0.35, []);
  const aposRecarregar = grama.listarTufosVivos(alvo.x, alvo.z, 2.75).filter((t) =>
    pontoEmZonaConstrucao(zonaCasa, t.x, t.z),
  );
  assert.equal(aposRecarregar.length, 0, 'grama nao pode nascer de novo onde ha construcao');

  // Ao recolher construcao removivel (ex. saco de dormir), chunk recarregado volta a permitir grama
  grama.removerAreaSemGrama('casa_teste');
  grama.removerChunk(chaveAlvo);
  grama.criarMeshChunkStreaming(chaveAlvo, chunkAlvo.dados, 12345, 0, 0, 0.2, 0.35, []);
  const aposRemoverZona = grama.listarTufosVivos(alvo.x, alvo.z, 2.75).filter((t) =>
    pontoEmZonaConstrucao(zonaCasa, t.x, t.z),
  );
  assert.ok(aposRemoverZona.length > 0, 'grama volta a nascer se a construcao temporaria for removida');
});

test('RecursosChao remove pedregulhos e gravetos existentes e preserva drops do jogador', () => {
  const p0: any = { ...PARAMETROS_PADRAO, seed: 'exclusao_pedras' };
  const [sx, sz] = obterCentroIlhaInicial(p0);
  const cx = Math.floor(sx / TAMANHO_CHUNK);
  const cz = Math.floor(sz / TAMANHO_CHUNK);
  const mapa = gerarJanelaMapa(cx, cz, 4, p0);

  const recursos = new RecursosChao();
  recursos.carregarMapa(mapa, []);

  // Pega um pedregulho/graveto spawnado na janela inicial
  const itensInternos = Array.from((recursos as any).itens.values()) as Array<{
    x: number;
    z: number;
    coletado: boolean;
  }>;
  assert.ok(itensInternos.length > 0, 'precisa haver pedregulhos ou gravetos no mapa de teste');
  const alvo = itensInternos[0];

  // Drop do jogador próximo NÃO deve ser afetado
  recursos.adicionarDrop('pedra', 1, alvo.x, 2, alvo.z);
  const dropsAntes = (recursos as any).drops.size;

  const zonaForja = criarZonaEstacaoConstrucao('forja_cobre', 'f1', alvo.x, alvo.z, 0);
  recursos.registrarZonasSemRecursos([zonaForja]);

  assert.equal(alvo.coletado, true, 'pedregulho/graveto sob a forja deve ser ocultado');
  assert.equal((recursos as any).drops.size, dropsAntes, 'drops de itens nao podem sumir');

  // Recarregar mapa com a zona registrada não deve gerar nenhum recurso dentro da zona
  recursos.carregarMapa(mapa, []);
  const itensAposReload = Array.from((recursos as any).itens.values()) as Array<{
    x: number;
    z: number;
  }>;
  const sobrepostos = itensAposReload.filter((it) => pontoEmZonaConstrucao(zonaForja, it.x, it.z));
  assert.equal(sobrepostos.length, 0);
});

test('NodosColeta, GerenciadorProps e ColisaoProps3D removem pedras/arvores/moitas sem afetar colisores de construcao', () => {
  const lotes: LotePropInstancias[] = [
    {
      tipo: 'pedra',
      quantidade: 1,
      dados: new Float32Array([10.5, 1.0, 10.5, 1.0, 0, 0, 0, 0, 0]),
    },
    {
      tipo: 'pedra_grande',
      quantidade: 1,
      dados: new Float32Array([10.8, 1.0, 10.8, 1.0, 0, 0, 0, 0, 0]),
    },
    {
      tipo: 'arbusto_frutas',
      quantidade: 1,
      dados: new Float32Array([11.0, 1.0, 10.2, 1.0, 0, 0, 0, 0, 0]),
    },
    {
      tipo: 'pedra',
      quantidade: 1,
      dados: new Float32Array([25.5, 1.0, 25.5, 1.0, 0, 0, 0, 0, 0]),
    },
  ];

  const props = new GerenciadorProps();
  props.carregarLotes(lotes, false);

  const nodos = new GerenciadorNodosColeta();
  nodos.registrarChunk('inicial', lotes, props.grupo, 0);

  const colisao = new ColisaoProps3D();
  colisao.definirJanelaInicial(lotes);
  colisao.registrarCilindros('forno_1', [{ x: 10.5, z: 10.5, yBase: 1.0, altura: 1.5, raio: 0.72 }]);

  // Moita coletada é marcada como esgotada permanentemente (sem fila de respawn)
  const moita = Array.from((nodos as any).porId.values()).find(
    (n: any) => n.tipo === 'arbusto_frutas',
  ) as { id: string; vidaMax: number } | undefined;
  assert.ok(moita);
  nodos.atingirNodo(moita.id, moita.vidaMax, 0);
  assert.equal((nodos as any).esgotadosPermanentes.has(moita.id), true);

  const zonaForno = criarZonaCirculo(10.5, 10.5, 1.5, 'forno:1');
  nodos.registrarZonasBloqueadas([zonaForno]);
  props.ocultarInstanciasEmZonas([zonaForno]);
  const removidosCol = colisao.removerCilindrosPropEmZonas([zonaForno], '__janela__');
  assert.ok(removidosCol >= 2, 'deve remover colisores da pedra e rocha naturais sob a construcao');

  // Nodos dentro da construcao permanecem removidos
  assert.equal(nodos.listarNodosAtivosPorTipo('arbusto_frutas').length, 0);
  assert.equal(nodos.listarNodosAtivosPorTipo('pedra_grande').length, 0);

  // Mesh instanciado da pedra decorativa (nao é nodo) foi zerado para a instancia dentro da zona e mantido fora dela
  const meshPedra = props.grupo.children.find(
    (c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh && c.userData?.propTipo === 'pedra',
  );
  assert.ok(meshPedra);
  const m0 = new THREE.Matrix4();
  const m1 = new THREE.Matrix4();
  meshPedra.getMatrixAt(0, m0);
  meshPedra.getMatrixAt(1, m1);
  assert.equal(m0.elements[0], 0, 'pedra dentro da construcao deve ficar com escala zero');
  assert.notEqual(m1.elements[0], 0, 'pedra fora da construcao deve permanecer visivel');

  // Colisor da propria construcao (forno_1) continua ativo; colisor natural foi removido
  const [resX] = colisao.resolverColisaoHorizontal(10.5 + 0.5, 10.5, 1.0, 1.7, 0.35);
  assert.ok(resX > 10.5 + 0.5, 'colisor da construcao deve continuar impedindo travessia');
  // Na posicao da pedra removida (10.8, 10.8) só o forno em (10.5, 10.5) age; em 11.75 a rocha em 10.8 teria colidido, agora está livre
  const [livreX, livreZ] = colisao.resolverColisaoHorizontal(11.9, 10.8, 1.0, 1.7, 0.35);
  assert.equal(livreX, 11.9);
  assert.equal(livreZ, 10.8);
});
