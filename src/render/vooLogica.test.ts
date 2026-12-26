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

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALTURA_VOO_BLOCOS,
  RAIO_RENDER_CHUNKS_VOO,
  avancarVooVertical,
  calcularAlturaReferenciaVoo6x6,
  calcularRaioRenderEfetivo,
} from './vooLogica';

test('calcularAlturaReferenciaVoo6x6 ignora buracos de 1 a 2 blocos abaixo do jogador', () => {
  const planoComBuraco2x2 = (x: number, z: number) => {
    const gx = Math.floor(x);
    const gz = Math.floor(z);
    if (gx >= 0 && gx <= 1 && gz >= 0 && gz <= 1) return 0; // buraco 2x2
    return 12;
  };

  const ref = calcularAlturaReferenciaVoo6x6(0.5, 0.5, planoComBuraco2x2);
  assert.equal(ref, 12);
});

test('calcularAlturaReferenciaVoo6x6 acompanha altura da montanha ao sobrevoar', () => {
  const montanha = (x: number, _z: number) => {
    if (x >= 10 && x <= 30) return 45;
    return 5;
  };

  assert.equal(calcularAlturaReferenciaVoo6x6(0, 0, montanha), 5);
  assert.equal(calcularAlturaReferenciaVoo6x6(15, 0, montanha), 45);
  assert.equal(calcularAlturaReferenciaVoo6x6(15, 0, montanha) + ALTURA_VOO_BLOCOS, 75);
});

test('avancarVooVertical sobe suavemente ate 30 blocos e retorna suave ao solo sem trancos', () => {
  let footY = 4;
  let velY = 0;
  const alvoVoo = 4 + ALTURA_VOO_BLOCOS;

  // Simula 3 segundos de decolagem a 60 FPS
  for (let i = 0; i < 180; i++) {
    const passo = avancarVooVertical(footY, velY, alvoVoo, 1 / 60);
    // Sem salto abrupto no primeiro frame (ease-in)
    if (i === 0) {
      assert.ok(passo.footY - footY < 0.15, 'primeiro frame de subida deve ser suave');
    }
    footY = passo.footY;
    velY = passo.velVooY;
  }
  assert.ok(Math.abs(footY - alvoVoo) < 0.05, `esperava atingir ~${alvoVoo}, obteve ${footY}`);

  // Simula retorno suave ao solo (tecla G)
  const alvoSolo = 4;
  for (let i = 0; i < 180; i++) {
    const passo = avancarVooVertical(footY, velY, alvoSolo, 1 / 60);
    if (i === 0) {
      assert.ok(footY - passo.footY < 0.15, 'primeiro frame de descida deve ser suave');
    }
    footY = passo.footY;
    velY = passo.velVooY;
  }
  assert.ok(Math.abs(footY - alvoSolo) < 0.05, `esperava retornar ao solo ~${alvoSolo}, obteve ${footY}`);
});

test('GerenciadorProps e ColisaoProps3D pulam e liberam grama/moitas/pedrinhas/frutos no modo voo mantendo arvores e rochas', async () => {
  const { GerenciadorProps } = await import('./props');
  const { ColisaoProps3D } = await import('./colisaoProps');
  const lotes = [
    {
      tipo: 'arvore_temperada' as const,
      quantidade: 1,
      dados: new Float32Array([10, 2, 10, 1, 0.2, 1, 1, 1, 1]),
    },
    {
      tipo: 'pedra_grande' as const,
      quantidade: 1,
      dados: new Float32Array([14, 2, 10, 1, 0.5, 1, 1, 1, 0]),
    },
    {
      tipo: 'arbusto_frutas' as const,
      quantidade: 1,
      dados: new Float32Array([18, 2, 10, 1, 0, 1, 1, 1, 1]),
    },
    {
      tipo: 'pedra' as const,
      quantidade: 1,
      dados: new Float32Array([20, 2, 10, 1, 0, 1, 1, 1, 0]),
    },
  ];

  const props = new GerenciadorProps();
  try {
    const normal = props.criarGrupoPropsChunk(lotes, false, false);
    const tiposNormal = new Set(normal.grupo.children.map((c) => c.userData.propTipo).filter(Boolean));
    assert.ok(tiposNormal.has('arvore_temperada'));
    assert.ok(tiposNormal.has('pedra_grande'));
    assert.ok(tiposNormal.has('arbusto_frutas'));
    assert.ok(tiposNormal.has('pedra'));

    const liberadas = GerenciadorProps.removerPequenosEExtrasDeGrupo(normal.grupo, normal.disposables);
    assert.equal(liberadas, 0);
    const tiposPosLimpeza = new Set(normal.grupo.children.map((c) => c.userData.propTipo).filter(Boolean));
    assert.ok(tiposPosLimpeza.has('arvore_temperada'));
    assert.ok(tiposPosLimpeza.has('pedra_grande'));
    assert.ok(!tiposPosLimpeza.has('arbusto_frutas'));
    assert.ok(!tiposPosLimpeza.has('pedra'));
    assert.equal(normal.grupo.children.some((c) => Boolean(c.userData.ehExtraArvore)), false);
    for (const g of normal.disposables) g.dispose();

    const voo = props.criarGrupoPropsChunk(lotes, false, true);
    const tiposVoo = new Set(voo.grupo.children.map((c) => c.userData.propTipo).filter(Boolean));
    assert.ok(tiposVoo.has('arvore_temperada'));
    assert.ok(tiposVoo.has('pedra_grande'));
    assert.ok(!tiposVoo.has('arbusto_frutas'));
    assert.ok(!tiposVoo.has('pedra'));
    assert.equal(voo.grupo.children.some((c) => Boolean(c.userData.ehExtraArvore)), false);
    for (const g of voo.disposables) g.dispose();
  } finally {
    props.dispose();
  }

  const col = new ColisaoProps3D();
  col.registrarChunk('0,0', lotes, 0, 0, true);
  assert.equal(col.temObstaculoNoPonto(10, 2, 4, 10, 0.2), true);
  assert.equal(col.temObstaculoNoPonto(20, 2, 2.3, 10, 0.2), false);

  col.registrarChunk('0,0', lotes, 0, 0, false);
  assert.equal(col.temObstaculoNoPonto(20, 2, 2.3, 10, 0.2), true);
  col.removerTiposPequenos();
  assert.equal(col.temObstaculoNoPonto(20, 2, 2.3, 10, 0.2), false);
  assert.equal(col.temObstaculoNoPonto(10, 2, 4, 10, 0.2), true);
});

test('ao retornar ao chao apos voo, grama, moitas, pedrinhas, gravetos e frutos/mel voltam a ser processados e renderizados', async () => {
  const { GerenciadorProps } = await import('./props');
  const { CoberturaGrama } = await import('./coberturaGrama');
  const { RecursosChao } = await import('./recursosChao');
  const { LISTA_TILES } = await import('../dados/tiles');
  const { AGUA_NENHUMA } = await import('../gen/rios');

  // Lote com várias árvores (para garantir frutos e mel determinísticos) + moita + pedra pequena + rocha grande
  const qtdArvores = 24;
  const dadosArvores = new Float32Array(qtdArvores * 9);
  for (let i = 0; i < qtdArvores; i++) {
    const o = i * 9;
    dadosArvores[o] = (i % 6) * 6;
    dadosArvores[o + 1] = 2;
    dadosArvores[o + 2] = Math.floor(i / 6) * 6;
    dadosArvores[o + 3] = 1;
    dadosArvores[o + 4] = 0.2 * i;
    dadosArvores[o + 5] = 1;
    dadosArvores[o + 6] = 1;
    dadosArvores[o + 7] = 1;
    dadosArvores[o + 8] = 1;
  }
  const lotes = [
    {
      tipo: 'arvore_temperada' as const,
      quantidade: qtdArvores,
      dados: dadosArvores,
    },
    {
      tipo: 'arbusto_frutas' as const,
      quantidade: 1,
      dados: new Float32Array([6, 2, 6, 1, 0, 1, 1, 1, 1]),
    },
    {
      tipo: 'pedra' as const,
      quantidade: 1,
      dados: new Float32Array([-6, 2, -6, 1, 0, 1, 1, 1, 0]),
    },
    {
      tipo: 'pedra_grande' as const,
      quantidade: 1,
      dados: new Float32Array([10, 2, 10, 1, 0.5, 1, 1, 1, 0]),
    },
  ];

  const props = new GerenciadorProps();
  try {
    props.carregarLotes(lotes, false, false);
    props.atualizar(0, 0, 0, 0, 4.6, true, true);
    assert.ok(props.grupo.children.some((c) => c.userData.propTipo === 'arbusto_frutas' && c.visible));
    assert.ok(props.grupo.children.some((c) => c.userData.propTipo === 'pedra' && c.visible));
    assert.ok(props.grupo.children.some((c) => Boolean(c.userData.ehExtraArvore) && c.visible));

    // Entra em voo: libera pequenos e extras mantendo árvores/rochas
    props.limparPequenosEExtrasModoVoo();
    assert.equal(props.grupo.children.some((c) => c.userData.propTipo === 'arbusto_frutas'), false);
    assert.equal(props.grupo.children.some((c) => c.userData.propTipo === 'pedra'), false);
    assert.equal(props.grupo.children.some((c) => Boolean(c.userData.ehExtraArvore)), false);
    assert.ok(props.grupo.children.some((c) => c.userData.propTipo === 'arvore_temperada'));
    assert.ok(props.grupo.children.some((c) => c.userData.propTipo === 'pedra_grande'));

    // Retorna ao solo: recarrega e recalcula visibilidade imediatamente
    props.carregarLotes(lotes, false, false);
    props.atualizar(0.5, 0, 0, 0, 4.6, true, true);
    assert.ok(props.grupo.children.some((c) => c.userData.propTipo === 'arbusto_frutas' && c.visible));
    assert.ok(props.grupo.children.some((c) => c.userData.propTipo === 'pedra' && c.visible));
    assert.ok(props.grupo.children.some((c) => Boolean(c.userData.ehExtraArvore) && c.visible));
  } finally {
    props.dispose();
  }

  const tam = 32;
  const total = tam * tam;
  const idxGrama = LISTA_TILES.findIndex((t) => !t.ehAgua && t.detalhe === 'grama');
  const tile = new Uint8Array(total).fill(idxGrama >= 0 ? idxGrama : 0);
  const bioma = new Uint8Array(total).fill(0);
  const elevacao = new Float32Array(total).fill(2);
  const altitude = new Float32Array(total).fill(0.5);
  const lajes = new Uint8Array(total).fill(4);
  const tipoAgua = new Uint8Array(total).fill(AGUA_NENHUMA);
  const aguaLajes = new Uint8Array(total).fill(0);
  const pedregosidade = new Float32Array(total).fill(0.75);
  const vegetacao = new Float32Array(total).fill(0.75);
  const mapaStub: any = {
    tamanho: tam,
    origemX: 0,
    origemZ: 0,
    parametros: { seed: 42, nivelMar: 0.2, tamanhoPlanicies: 0.35 },
    tile,
    bioma,
    elevacao,
    altitude,
    lajes,
    tipoAgua,
    aguaLajes,
    pedregosidade,
    vegetacao,
    lotesProps: lotes,
  };

  const THREE = await import('three');
  const grama = new CoberturaGrama();
  const recursos = new RecursosChao();
  try {
    grama.carregarMapa(mapaStub);
    grama.atualizar(0, 0, 0, true, true, 0, 0, true);
    assert.ok(grama.grupo.children.some((m) => m.visible), 'grama inicial deve estar visivel');

    recursos.carregarMapa(mapaStub, lotes);
    const dropId = recursos.adicionarDrop('carne_crua', 1, 2, 2, 2);
    assert.ok(dropId > 0);
    assert.ok(recursos.grupo.children.length >= 2, 'deve ter drop e recursos do chao');

    // Entra em voo: limpa grama e itens do chao, mas preserva drops e regioes coletadas
    grama.limpar(true);
    assert.equal(grama.grupo.children.length, 0);
    recursos.limparItensChao(true);
    assert.ok(
      recursos.buscarDropAlvo(new THREE.Vector3(2, 2.5, 4), new THREE.Vector3(0, -0.2, -1), 5),
    );

    // Pousa na mesma coordenada (0, 0): restaura grama, pedregulhos/gravetos e mantem drops
    grama.carregarMapa(mapaStub, undefined, true);
    grama.atualizar(0.5, 0, 0, true, true, 0, 0, true);
    assert.ok(grama.grupo.children.some((m) => m.visible), 'grama deve voltar visivel ao pousar na mesma coordenada');

    recursos.carregarMapa(mapaStub, lotes, undefined, true);
    assert.ok(recursos.grupo.children.length >= 2, 'pedregulhos/gravetos e drops devem permanecer/retornar apos pouso');
    assert.ok(
      recursos.buscarDropAlvo(new THREE.Vector3(2, 2.5, 4), new THREE.Vector3(0, -0.2, -1), 5),
    );
  } finally {
    grama.dispose();
    recursos.dispose();
  }
});

test('modo voo expande alcance de chunks para 30 e restaura raio original ao pousar', () => {
  assert.equal(RAIO_RENDER_CHUNKS_VOO, 30);
  assert.equal(calcularRaioRenderEfetivo(10, false), 10);
  assert.equal(calcularRaioRenderEfetivo(10, true), 30);
  assert.equal(calcularRaioRenderEfetivo(14, true), 30);
  assert.equal(calcularRaioRenderEfetivo(34, true), 34);
  assert.equal(calcularRaioRenderEfetivo(12, false), 12);
});


