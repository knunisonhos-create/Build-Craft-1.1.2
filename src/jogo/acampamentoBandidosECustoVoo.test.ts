import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NOME_ACAMPAMENTO_BANDIDOS,
  QTD_BANDIDOS_ACAMPAMENTO,
  QTD_BARRACAS_BANDIDOS,
  QTD_GAIOLAS_BANDIDOS,
  planejarAcampamentosBandidosNoMundo,
} from './acampamentoBandidosLogica';
import {
  contarItemNaMochila,
  criarEstadoInventarioInicial,
  fabricarReceitaManual,
  maxFabricavelReceita,
  podeFabricarReceita,
  RECEITAS_MANUAIS,
} from './inventarioLogica';
import {
  fabricarNaForja,
  iniciarFilaEstacao,
  maxFabricavelNaForja,
  podeFabricarNaForja,
  RECEITAS_FORJA_FERRO,
} from './recursosForjasLogica';
import { AcampamentoBandidos3D } from '../render/acampamentoBandidos';
import { LIMITE_PECAS_POR_OBJETO, LIMITE_TRIANGULOS_POR_OBJETO } from '../render/guardaPesoObjetos';
import * as THREE from 'three';
import { PARAMETROS_PADRAO, type ParametrosGeracao } from '../tipos';

const PARAM_BASE: ParametrosGeracao = {
  ...PARAMETROS_PADRAO,
  seed: 'costa-101',
  temperaturaGlobal: 0,
  umidadeGlobal: 0,
  iniciarPertoCidadeCosteira: true,
};

function invVazio() {
  const base = criarEstadoInventarioInicial();
  const equipadosVazios = { ...base.equipados };
  for (const k of Object.keys(equipadosVazios) as Array<keyof typeof equipadosVazios>) {
    equipadosVazios[k] = null;
  }
  return {
    ...base,
    mochila: base.mochila.map(() => null),
    equipados: equipadosVazios,
  };
}

test('modo voo (custoZero) permite fabricar manualmente com mochila vazia sem consumir recursos', () => {
  const inv = invVazio();
  const receita = RECEITAS_MANUAIS.find((r) => r.ingredientes.length > 0)!;
  assert.ok(receita, 'espera ao menos uma receita manual com ingredientes');

  assert.equal(podeFabricarReceita(inv, receita, 1).pode, false);
  assert.equal(maxFabricavelReceita(inv, receita), 0);

  assert.equal(podeFabricarReceita(inv, receita, 1, { custoZero: true }).pode, true);
  assert.equal(maxFabricavelReceita(inv, receita, { custoZero: true }), 99);

  const res = fabricarReceitaManual(inv, receita, { custoZero: true });
  assert.equal(res.ok, true);
  assert.equal(
    contarItemNaMochila(res.inv, receita.resultadoId),
    receita.resultadoQtd,
  );
});

test('modo voo (custoZero) permite forjar e iniciar fila de estação com mochila vazia', () => {
  const inv = invVazio();
  const receita = RECEITAS_FORJA_FERRO.find((r) => r.ingredientes.length > 0)!;
  assert.ok(receita, 'espera ao menos uma receita de forja com ingredientes');

  assert.equal(podeFabricarNaForja(inv, receita).ok, false);
  assert.equal(maxFabricavelNaForja(inv, receita), 0);

  assert.equal(podeFabricarNaForja(inv, receita, { custoZero: true }).ok, true);
  assert.equal(maxFabricavelNaForja(inv, receita, { custoZero: true }), 99);

  const forjado = fabricarNaForja(inv, receita, { custoZero: true });
  assert.equal(forjado.ok, true);
  assert.equal(
    contarItemNaMochila(forjado.inv, receita.resultadoId),
    receita.resultadoQtd,
  );

  const fila = iniciarFilaEstacao(
    inv,
    { filaRestante: 0, progressoMs: 0, prontosPorItem: {} },
    receita,
    5,
    { custoZero: true },
  );
  assert.equal(fila.ok, true);
  assert.equal(fila.estacao.filaRestante, 5);
});

test('planejarAcampamentosBandidosNoMundo gera acampamento válido com 4 barracas, 3 gaiolas (1 com animal) e 6 bandidos', () => {
  for (const seed of ['costa-101', 'costa-202', 'serra-rios-2026']) {
    const camps = planejarAcampamentosBandidosNoMundo(
      { ...PARAM_BASE, seed },
      [{ x: 0, z: 0 }],
      { x: 0, z: 0 },
    );
    assert.ok(camps.length >= 1, `seed ${seed} deve gerar ao menos 1 Acampamento de Bandidos`);
    for (const c of camps) {
      assert.equal(c.nome, NOME_ACAMPAMENTO_BANDIDOS);
      assert.equal(c.barracas.length, QTD_BARRACAS_BANDIDOS);
      assert.equal(c.gaiolas.length, QTD_GAIOLAS_BANDIDOS);
      assert.equal(c.bandidos.length, QTD_BANDIDOS_ACAMPAMENTO);

      const fechadas = c.gaiolas.filter((g) => !g.aberta);
      const comAnimal = c.gaiolas.filter((g) => g.animalTipo !== null);
      const vazias = c.gaiolas.filter((g) => g.animalTipo === null);
      assert.equal(fechadas.length, 3, 'todas as 3 gaiolas devem começar fechadas/desarmadas');
      assert.equal(comAnimal.length, 1, 'exatamente 1 gaiola fechada deve conter um animal preso');
      assert.equal(vazias.length, 2, 'as outras 2 gaiolas fechadas devem estar vazias');
    }
  }
});

test('AcampamentoBandidos3D respeita limites de peso 3D (<= 12 malhas, <= 4000 triângulos) e reutiliza a fogueira oficial sem base no chão', () => {
  const docAnterior = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({
      width: 32,
      height: 32,
      getContext: () => ({
        createImageData: (w: number, h: number) => ({
          data: new Uint8ClampedArray(w * h * 4),
          width: w,
          height: h,
        }),
        putImageData: () => {},
        fillRect: () => {},
      }),
    }),
  };
  try {
    const camps = planejarAcampamentosBandidosNoMundo(PARAM_BASE, [{ x: 0, z: 0 }], { x: 0, z: 0 });
    assert.ok(camps.length >= 1);
    const camp3D = new AcampamentoBandidos3D(camps[0], 0, 0, false);
    const meshesEstaticos = camp3D.grupo.children.filter((ch): ch is THREE.Mesh => ch instanceof THREE.Mesh);
    assert.ok(
      meshesEstaticos.length > 0 && meshesEstaticos.length <= LIMITE_PECAS_POR_OBJETO,
      `esperava <= ${LIMITE_PECAS_POR_OBJETO} malhas, obteve ${meshesEstaticos.length}`,
    );
    let tris = 0;
    for (const ch of meshesEstaticos) {
      const g = ch.geometry;
      tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
      const box = new THREE.Box3().setFromBufferAttribute(
        g.attributes.position as THREE.BufferAttribute,
      );
      const size = box.getSize(new THREE.Vector3());
      const ehBaseCircular = size.x > 20 && size.z > 20 && size.y < 0.5;
      assert.equal(ehBaseCircular, false, 'não deve existir base circular grande sob o acampamento');
    }
    assert.ok(
      tris <= LIMITE_TRIANGULOS_POR_OBJETO,
      `esperava <= ${LIMITE_TRIANGULOS_POR_OBJETO} triângulos, obteve ${tris}`,
    );
    const fogueiraOficial = camp3D.grupo.getObjectByName('fogueira_oficial');
    assert.ok(fogueiraOficial, 'deve reutilizar o modelo oficial de fogueira do jogo');
    assert.ok(camp3D.obterCilindrosColisao().length >= 8, 'fogueira + 4 barracas + 3 gaiolas fechadas devem colidir');
    assert.ok(camp3D.obterZonasConstrucao('teste').length >= 8);
    camp3D.dispose();
  } finally {
    (globalThis as { document?: unknown }).document = docAnterior;
  }
});
