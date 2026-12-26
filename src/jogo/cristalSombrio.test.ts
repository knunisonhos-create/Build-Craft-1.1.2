import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DANO_BASE_MINIMO_CORROMPIDO,
  MULTIPLICADOR_DANO_CORROMPIDO,
  MULTIPLICADOR_ESCALA_CORROMPIDO,
  RAIO_AURA_CRISTAL_SOMBRIO,
  calcularDanoCorrompido,
  calcularEscalaCorrompida,
  entidadeElegivelCorrupcaoCristal,
  pontoDentroAuraCristalSombrio,
} from './cristalSombrioLogica';
import {
  avaliarColetaNodo,
  calcularDropsColetaNodo,
  nodoReaparece,
  obterInfoNodoColeta,
} from './recursosForjasLogica';
import {
  MAX_CRISTAIS_SOMBRIOS_MUNDO,
  MAX_CRISTAIS_SOMBRIOS_POR_BIOMA,
  chanceCristalSombrioNoBioma,
  ehBiomaSombrioCristal,
} from '../gen/mundo/propsChunk';
import { planejarCristaisSombriosNoMundo } from '../gen/mundo/cristaisSombriosMundo';
import { criarContextoGeracaoMundo } from '../gen/mundo/alturaChunk';
import { gerarChunk } from '../gen/geracao';
import { hashSeed } from '../gen/ruido';
import { PARAMETROS_PADRAO } from '../tipos';
import { LISTA_BIOMAS } from '../dados/biomas';
import { CATALOGO_ITENS } from './inventarioLogica';
import { temSpritePixelArt } from '../ui/pixelArtSprites';

test('Cristal Sombrio só pode ser destruído com picareta de ferro e dropa fragmento_sombrio', () => {
  const info = obterInfoNodoColeta('cristal_sombrio');
  assert.ok(info);
  assert.equal(info.nome, 'Cristal Sombrio');
  assert.equal(info.reaparece, false);
  assert.equal(nodoReaparece('cristal_sombrio'), false);
  assert.equal(info.tierMinimo, 3);

  // Bloqueia mão vazia, ferramentas inferiores e até martelo de ferro
  assert.equal(avaliarColetaNodo('cristal_sombrio', null).permitido, false);
  assert.equal(avaliarColetaNodo('cristal_sombrio', 'martelo_pedra').permitido, false);
  assert.equal(avaliarColetaNodo('cristal_sombrio', 'picareta_cobre').permitido, false);
  assert.equal(avaliarColetaNodo('cristal_sombrio', 'martelo_ferro').permitido, false);

  // Permite exclusivamente picareta de ferro
  const ok = avaliarColetaNodo('cristal_sombrio', 'picareta_ferro');
  assert.equal(ok.permitido, true);
  assert.ok(ok.danoAoNodo > 0);

  const dropsBaixo = calcularDropsColetaNodo('cristal_sombrio', 'picareta_ferro', 0.2);
  const dropsAlto = calcularDropsColetaNodo('cristal_sombrio', 'picareta_ferro', 0.8);
  assert.equal(dropsBaixo[0].itemId, 'fragmento_sombrio');
  assert.ok(dropsBaixo[0].quantidade >= 2);
  assert.equal(dropsAlto[0].itemId, 'fragmento_sombrio');
  assert.ok(dropsAlto[0].quantidade >= 2);
});

test('fragmento_sombrio existe no catálogo e possui sprite 16x16', () => {
  const item = CATALOGO_ITENS.fragmento_sombrio;
  assert.ok(item);
  assert.ok(item.valorBase > 0);
  assert.ok(item.categoriaEconomia);
  assert.equal(temSpritePixelArt('fragmento_sombrio'), true);
});

test('Cristal Sombrio respeita teto de 10 por bioma, 70 no mundo e nem todo bioma possui', () => {
  assert.equal(MAX_CRISTAIS_SOMBRIOS_POR_BIOMA, 10);
  assert.equal(MAX_CRISTAIS_SOMBRIOS_MUNDO, 70);

  const chancePlanicie = chanceCristalSombrioNoBioma(4);
  const chanceCosta = chanceCristalSombrioNoBioma(8);
  assert.ok(chancePlanicie > 0);
  assert.equal(chanceCosta, 0);

  assert.equal(ehBiomaSombrioCristal(7), true); // montanha_roxa
  assert.equal(ehBiomaSombrioCristal(22), true); // terras_vulcanicas
  assert.equal(ehBiomaSombrioCristal(5), true); // pantano
  assert.equal(ehBiomaSombrioCristal(11), true); // manguezal
  assert.equal(ehBiomaSombrioCristal(4), false);

  assert.ok(chanceCristalSombrioNoBioma(7) > chancePlanicie * 5);
  assert.ok(chanceCristalSombrioNoBioma(22) > chancePlanicie * 5);
  assert.ok(chanceCristalSombrioNoBioma(5) > chancePlanicie * 4);
  assert.ok(chanceCristalSombrioNoBioma(11) > chancePlanicie * 3);

  for (const seed of ['alfa-cidades', 'serra-rios-2026', 'fortaleza-99']) {
    const params = { ...PARAMETROS_PADRAO, seed };
    const ctx = criarContextoGeracaoMundo(seed, hashSeed(seed), params);
    const plano = planejarCristaisSombriosNoMundo(ctx, params);
    ctx.planoCristaisSombrios = plano;

    assert.ok(plano.lista.length > 0 && plano.lista.length <= MAX_CRISTAIS_SOMBRIOS_MUNDO);
    let biomasSem = 0;
    for (let bIdx = 0; bIdx < LISTA_BIOMAS.length; bIdx++) {
      assert.ok(
        plano.contagemPorBioma[bIdx] <= MAX_CRISTAIS_SOMBRIOS_POR_BIOMA,
        `bioma ${LISTA_BIOMAS[bIdx].id} excedeu 10 cristais (${plano.contagemPorBioma[bIdx]})`,
      );
      if (plano.contagemPorBioma[bIdx] === 0) biomasSem++;
    }
    assert.ok(biomasSem >= 8, `nem todo bioma deve ter cristais (seed=${seed}, sem=${biomasSem})`);

    // Verifica que chunks reais gerados respeitam o mesmo teto e associam o bioma correto
    const reaisPorBioma = new Array<number>(LISTA_BIOMAS.length).fill(0);
    let totalReal = 0;
    for (const chKey of plano.porChunk.keys()) {
      const [cx, cz] = chKey.split(',').map(Number);
      const res = gerarChunk(cx, cz, seed, 1, params, ctx);
      const lote = res.lotesProps.find((p) => p.tipo === 'cristal_sombrio');
      if (!lote) continue;
      for (let i = 0; i < lote.dados.length; i += 9) {
        const lx = Math.floor(lote.dados[i]) - cx * 16;
        const lz = Math.floor(lote.dados[i + 2]) - cz * 16;
        const b = res.dados.bioma[lz * 16 + lx];
        reaisPorBioma[b]++;
        totalReal++;
      }
    }
    assert.ok(totalReal <= MAX_CRISTAIS_SOMBRIOS_MUNDO);
    for (let bIdx = 0; bIdx < LISTA_BIOMAS.length; bIdx++) {
      assert.ok(reaisPorBioma[bIdx] <= MAX_CRISTAIS_SOMBRIOS_POR_BIOMA);
    }
  }
});

test('Aura do Cristal Sombrio dobra tamanho, dobra dano e corrompe monstros e animais selvagens', () => {
  const cristais = [{ x: 10, z: 20 }];
  assert.equal(pontoDentroAuraCristalSombrio(10 + RAIO_AURA_CRISTAL_SOMBRIO, 20, cristais), true);
  assert.equal(pontoDentroAuraCristalSombrio(10 + RAIO_AURA_CRISTAL_SOMBRIO + 0.1, 20, cristais), false);
  assert.equal(pontoDentroAuraCristalSombrio(10, 20, []), false);

  assert.equal(entidadeElegivelCorrupcaoCristal('passivo', false), true);
  assert.equal(entidadeElegivelCorrupcaoCristal('hostil', false), true);
  assert.equal(entidadeElegivelCorrupcaoCristal('aldeao', true), false);
  assert.equal(entidadeElegivelCorrupcaoCristal('guarda', true), false);
  assert.equal(entidadeElegivelCorrupcaoCristal('passivo', true), false);

  assert.equal(calcularEscalaCorrompida(1.2, false), 1.2);
  assert.equal(calcularEscalaCorrompida(1.2, true), 1.2 * MULTIPLICADOR_ESCALA_CORROMPIDO);

  assert.equal(calcularDanoCorrompido(10, false), 10);
  assert.equal(calcularDanoCorrompido(10, true), 10 * MULTIPLICADOR_DANO_CORROMPIDO);
  assert.equal(calcularDanoCorrompido(0, true), DANO_BASE_MINIMO_CORROMPIDO * MULTIPLICADOR_DANO_CORROMPIDO);
});
