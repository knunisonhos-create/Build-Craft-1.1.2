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
import { CoberturaGrama } from './coberturaGrama';
import { RecursosChao } from './recursosChao';
import { GerenciadorNodosColeta } from './nodosColeta';
import { GerenciadorProps } from './props';
import { selecionarAlvoInteracaoColeta } from '../jogo/recursosForjasLogica';
import { gerarChunk, gerarJanelaMapa, obterCentroIlhaInicial } from '../gen/geracao';
import { PARAMETROS_PADRAO, TAMANHO_CHUNK, type LotePropInstancias } from '../tipos';

test('CoberturaGrama e RecursosChao preservam tufos, gravetos e pedras de streaming apos recarregar janela inicial', () => {
  const p0: any = { ...PARAMETROS_PADRAO, seed: 'streaming_coleta_teste' };
  const [sx, sz] = obterCentroIlhaInicial(p0);
  const cxBase = Math.floor(sx / TAMANHO_CHUNK);
  const czBase = Math.floor(sz / TAMANHO_CHUNK);
  const mapaJanela = gerarJanelaMapa(cxBase, czBase, 2, p0);

  const grama = new CoberturaGrama();
  const recursos = new RecursosChao();
  grama.carregarMapa(mapaJanela);
  recursos.carregarMapa(mapaJanela, []);

  let alvoGramaStreaming: { id: number; x: number; z: number; y: number } | null = null;
  let alvoGravetoStreaming: { id: number; x: number; z: number } | null = null;
  let alvoPedraStreaming: { id: number; x: number; z: number } | null = null;
  const matTmp = new THREE.Matrix4();
  const posTmp = new THREE.Vector3();

  // Registra vários chunks simulando streaming fora da janela inicial
  for (let dz = 3; dz <= 10; dz++) {
    for (let dx = 3; dx <= 10; dx++) {
      const cx = cxBase + dx;
      const cz = czBase + dz;
      const chave = `${cx},${cz}`;
      const res = gerarChunk(cx, cz, p0.seed, 1, p0);
      const meshG = grama.criarMeshChunkStreaming(chave, res.dados, 12345, 0, 0, 0.2, 0.35, res.lotesProps);
      recursos.criarGrupoRecursosChunk(chave, res.dados, res.lotesProps, 0, 0, 12345, 0.2, 0.35);

      const centroX = (cx + 0.5) * TAMANHO_CHUNK;
      const centroZ = (cz + 0.5) * TAMANHO_CHUNK;
      if (!alvoGramaStreaming && meshG) {
        const cand = grama.buscarTufoProximo(centroX, centroZ, TAMANHO_CHUNK * 0.6);
        if (cand) {
          let yExact = 0;
          for (let i = 0; i < meshG.count; i++) {
            meshG.getMatrixAt(i, matTmp);
            posTmp.setFromMatrixPosition(matTmp);
            if (Math.hypot(posTmp.x - cand.x, posTmp.z - cand.z) < 0.05) {
              yExact = posTmp.y;
              break;
            }
          }
          alvoGramaStreaming = { ...cand, y: yExact };
        }
      }
      if (!alvoGravetoStreaming) {
        alvoGravetoStreaming = recursos.buscarRecursoProximo(centroX, centroZ, TAMANHO_CHUNK * 0.6, 'madeira');
      }
      if (!alvoPedraStreaming) {
        alvoPedraStreaming = recursos.buscarRecursoProximo(centroX, centroZ, TAMANHO_CHUNK * 0.6, 'pedra');
      }
    }
  }

  assert.ok(alvoGramaStreaming, 'precisa existir grama em streaming para o teste');
  assert.ok(alvoGravetoStreaming || alvoPedraStreaming, 'precisa existir graveto ou pedra em streaming');

  // Simula aplicarZonaAplanamentoGlobal / aplicarZonaCidadeNiveladaGlobal chamando carregarMapa(..., true)
  const ignorados = new Set<string>([`${cxBase},${czBase}`]);
  grama.carregarMapa(mapaJanela, ignorados, true);
  recursos.carregarMapa(mapaJanela, [], ignorados, true);

  const gramaApos = grama.obterTufoVivoPorId(alvoGramaStreaming.id);
  assert.ok(gramaApos, 'grama em streaming deve continuar viva e coletável após aplanamento');

  const origemG = new THREE.Vector3(alvoGramaStreaming.x, alvoGramaStreaming.y + 1.6, alvoGramaStreaming.z + 1.2);
  const dirG = new THREE.Vector3(0, -1.35, -1.2).normalize();
  const hitGrama = grama.buscarGramaAlvo(origemG, dirG, 4.5);
  assert.ok(hitGrama, 'mira deve detectar o tufo de grama de streaming após carregarMapa(..., true)');
  assert.equal(grama.coletarGrama(hitGrama.id), true);

  if (alvoGravetoStreaming) {
    const gravetoApos = recursos.buscarRecursoProximo(
      alvoGravetoStreaming.x,
      alvoGravetoStreaming.z,
      0.5,
      'madeira',
    );
    assert.ok(gravetoApos, 'graveto em streaming deve permanecer indexado após carregarMapa(..., true)');
    assert.equal(recursos.coletarRecurso(gravetoApos.id), 'madeira');
  }
  if (alvoPedraStreaming) {
    const pedraApos = recursos.buscarRecursoProximo(
      alvoPedraStreaming.x,
      alvoPedraStreaming.z,
      0.5,
      'pedra',
    );
    assert.ok(pedraApos, 'pedra de chão em streaming deve permanecer indexada após carregarMapa(..., true)');
    assert.equal(recursos.coletarRecurso(pedraApos.id), 'pedra');
  }

  grama.dispose();
  recursos.dispose();
});

test('GerenciadorNodosColeta usa hitbox baixa para tronco caído e detecta pedra solta no chão', () => {
  const props = new GerenciadorProps();
  const dadosTronco = new Float32Array([10, 1, 10, 1, 0, 0, 0, 0, 0]);
  const dadosPedra = new Float32Array([14, 1, 14, 1, 0, 0, 0, 0, 0]);
  const lotes: LotePropInstancias[] = [
    { tipo: 'tronco', dados: dadosTronco, quantidade: 1 },
    { tipo: 'pedra', dados: dadosPedra, quantidade: 1 },
  ];
  props.carregarLotes(lotes, false, false);

  const nodos = new GerenciadorNodosColeta();
  nodos.registrarChunk('inicial', lotes, props.grupo, 0);

  // Raio passando a 2.2m acima do chão NÃO deve acertar um tronco caído
  const hitAcimaTronco = nodos.buscarNodoAlvoComDistancia(
    new THREE.Vector3(10, 2.6, 12.2),
    new THREE.Vector3(0, 0, -1),
    4.0,
  );
  assert.equal(hitAcimaTronco, null, 'tronco caído não deve ter hitbox vertical de árvore de 3.8m');

  // Raio mirando direto na pedra solta (14, 1.2, 14) deve encontrá-la
  const hitPedra = nodos.buscarNodoAlvoComDistancia(
    new THREE.Vector3(14, 2.2, 15.6),
    new THREE.Vector3(0, -1.0, -1.6).normalize(),
    4.0,
  );
  assert.ok(hitPedra, 'pedra solta deve ser detectada pela mira');
  assert.equal(hitPedra.nodo.tipo, 'pedra');

  props.dispose();
  nodos.dispose();
});

test('selecionarAlvoInteracaoColeta não bloqueia graveto/grama/pedra perto de árvore ou rocha quando ferramenta não combina ou item está mais próximo', () => {
  // Picareta perto de árvore + graveto: deve coletar o graveto
  assert.equal(
    selecionarAlvoInteracaoColeta({
      ferramentaEquipada: 'picareta_ferro',
      distRecurso: 1.8,
      distGrama: null,
      nodoTipo: 'arvore_temperada',
      distNodo: 2.0,
    }),
    'recurso',
  );

  // Machado perto de árvore + graveto claramente mais perto na frente: coleta o graveto
  assert.equal(
    selecionarAlvoInteracaoColeta({
      ferramentaEquipada: 'machado_ferro',
      distRecurso: 1.3,
      distGrama: null,
      nodoTipo: 'arvore_temperada',
      distNodo: 2.2,
    }),
    'recurso',
  );

  // Machado mirando na árvore mais próxima com graveto atrás da base: prioriza árvore
  assert.equal(
    selecionarAlvoInteracaoColeta({
      ferramentaEquipada: 'machado_ferro',
      distRecurso: 2.1,
      distGrama: null,
      nodoTipo: 'arvore_temperada',
      distNodo: 1.8,
    }),
    'nodo',
  );

  // Machado perto de rocha + grama: coleta a grama
  assert.equal(
    selecionarAlvoInteracaoColeta({
      ferramentaEquipada: 'machado_pedra',
      distRecurso: null,
      distGrama: 1.6,
      nodoTipo: 'rocha_grande',
      distNodo: 1.9,
    }),
    'grama',
  );

  // Pedra solta (pedra_mao) mais próxima que tufo de grama ao fundo: coleta a pedra solta
  assert.equal(
    selecionarAlvoInteracaoColeta({
      ferramentaEquipada: 'espada_ferro',
      distRecurso: null,
      distGrama: 2.4,
      nodoTipo: 'pedra',
      distNodo: 1.2,
    }),
    'nodo',
  );
});
