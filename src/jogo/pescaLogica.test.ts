import assert from 'node:assert/strict';
import test from 'node:test';
import { CATALOGO_ITENS, RECEITAS_MANUAIS } from './inventarioLogica';
import { RECEITAS_FORJA_FERRO, RECEITAS_MESA_ARTESANATO } from './recursosForjasLogica';
import {
  CHANCE_PESCA_INICIAL,
  CHANCE_PESCA_INICIAL_MINHOCA,
  CHANCE_PESCA_MAX,
  DURACAO_BUFF_MINHOCA_SEG,
  ativarBuffMinhoca,
  avancarBuffMinhoca,
  avancarChancePesca,
  buffMinhocaAtivo,
  chanceInicialPesca,
  classificarSpawnPeixePorLargura,
} from './pescaLogica';

test('itens e receitas de corda, vara de pesca simples, minhoca e arcos atualizados', () => {
  const qtdIng = (ingredientes: Array<{ itemId: string; quantidade: number }>, id: string): number =>
    ingredientes.find((i) => i.itemId === id)?.quantidade ?? 0;

  assert.ok(CATALOGO_ITENS.corda);
  assert.ok(CATALOGO_ITENS.vara_pesca_simples);
  assert.ok(CATALOGO_ITENS.minhoca);
  assert.equal(CATALOGO_ITENS.minhoca.categoria, 'consumivel');

  const rCorda = RECEITAS_MANUAIS.find((r) => r.resultadoId === 'corda');
  assert.ok(rCorda);
  assert.ok(qtdIng(rCorda.ingredientes, 'fibra_grama') > 0);

  const rVara = RECEITAS_MANUAIS.find((r) => r.resultadoId === 'vara_pesca_simples');
  assert.ok(rVara);
  assert.ok(qtdIng(rVara.ingredientes, 'madeira') > 0);
  assert.ok(qtdIng(rVara.ingredientes, 'corda') > 0);

  const rArcoManual = RECEITAS_MANUAIS.find((r) => r.resultadoId === 'arco_simples');
  assert.ok(rArcoManual);
  assert.ok(qtdIng(rArcoManual.ingredientes, 'corda') > 0);
  assert.equal(qtdIng(rArcoManual.ingredientes, 'fibra_grama'), 0);

  const arcosForja = [...RECEITAS_FORJA_FERRO, ...RECEITAS_MESA_ARTESANATO].filter(
    (r) => r.id === 'forjar_arco_ferro' || r.id === 'artesanato_arco_simples',
  );
  assert.ok(arcosForja.length >= 2);
  for (const r of arcosForja) {
    assert.ok(qtdIng(r.ingredientes, 'corda') > 0, `${r.id} deve usar corda`);
    assert.equal(qtdIng(r.ingredientes, 'fibra_grama'), 0, `${r.id} não deve usar fibra_grama`);
  }
});

test('apenas a receita de corda usa fibra_grama diretamente', async () => {
  const {
    RECEITAS_FORJA_COBRE,
    RECEITAS_BANCADA_CULINARIA,
    RECEITAS_BANCADA_MAGIA,
  } = await import('./recursosForjasLogica');
  const todas = [
    ...RECEITAS_MANUAIS,
    ...RECEITAS_FORJA_COBRE,
    ...RECEITAS_FORJA_FERRO,
    ...RECEITAS_MESA_ARTESANATO,
    ...RECEITAS_BANCADA_CULINARIA,
    ...RECEITAS_BANCADA_MAGIA,
  ];
  const comFibra = todas.filter((r) => r.ingredientes.some((i) => i.itemId === 'fibra_grama'));
  assert.deepEqual(
    comFibra.map((r) => r.id),
    ['corda'],
    'Nenhuma receita além de corda pode usar fibra_grama diretamente',
  );
});

test('chance de pesca progride +1% por segundo até 50% e minhoca inicia em 20% por 1 minuto', () => {
  assert.equal(chanceInicialPesca(false), CHANCE_PESCA_INICIAL);
  assert.equal(chanceInicialPesca(true), CHANCE_PESCA_INICIAL_MINHOCA);

  let c = chanceInicialPesca(false);
  c = avancarChancePesca(c);
  assert.equal(c, 2);
  for (let i = 0; i < 80; i++) c = avancarChancePesca(c);
  assert.equal(c, CHANCE_PESCA_MAX);

  let buff = ativarBuffMinhoca();
  assert.equal(buff.restanteSeg, DURACAO_BUFF_MINHOCA_SEG);
  assert.equal(buffMinhocaAtivo(buff), true);
  buff = avancarBuffMinhoca(buff, 59);
  assert.equal(buffMinhocaAtivo(buff), true);
  buff = avancarBuffMinhoca(buff, 2);
  assert.equal(buffMinhocaAtivo(buff), false);
});

test('classificação de peixes por largura de água segue 1/2-3/>=4 tiles', () => {
  assert.deepEqual(classificarSpawnPeixePorLargura(1), { tipoPreferido: 'p', distanciaMinima: 20 });
  assert.deepEqual(classificarSpawnPeixePorLargura(2), { tipoPreferido: 'm', distanciaMinima: 10 });
  assert.deepEqual(classificarSpawnPeixePorLargura(3), { tipoPreferido: 'm', distanciaMinima: 10 });
  assert.deepEqual(classificarSpawnPeixePorLargura(4), { tipoPreferido: 'g_ou_mix', distanciaMinima: 0 });
  assert.deepEqual(classificarSpawnPeixePorLargura(8), { tipoPreferido: 'g_ou_mix', distanciaMinima: 0 });
});
