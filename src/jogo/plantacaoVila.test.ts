import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HORAS_ESTAGIO_0_PARA_1,
  HORAS_ESTAGIO_1_PARA_2,
  HORAS_ESTAGIO_2_COLHEITA,
  LIMITE_DIARIO_LEGUME_LOJA,
  avancarPlantacoes,
  criarPlantacoesIniciaisParaVila,
  escolherVegetalSelvagemPorBioma,
  garantirPlantacoesParaNivel,
  gerarOfertasLegumesLoja,
  registrarColheitaCelulaPlantacao,
  trocarCulturaProximoCiclo,
} from './plantacaoVilaLogica';
import { ITENS_LEGUMES } from './inventarioLogica';

test('Vila nível 1 começa com 1 plantação em estágio 0 e nível 2 adiciona a 2ª plantação', () => {
  const p1 = criarPlantacoesIniciaisParaVila('principal', 'seed-teste', 1);
  assert.equal(p1.length, 1);
  assert.equal(p1[0].id, 'horta_0');
  assert.equal(p1[0].estagio, 0);
  assert.ok(ITENS_LEGUMES.includes(p1[0].cultura));

  const p2 = garantirPlantacoesParaNivel(p1, 'principal', 'seed-teste', 2);
  assert.equal(p2.length, 2);
  assert.equal(p2[1].id, 'horta_1');
  assert.notEqual(p2[0].cultura, p2[1].cultura);
});

test('Ciclo de crescimento: 0 -> 1 (24h), 1 -> 2 (+48h), 2 -> 0 (+24h quando agricultores trabalham)', () => {
  const inicial = criarPlantacoesIniciaisParaVila('principal', 'seed-ciclo', 1);

  const antes24 = avancarPlantacoes(inicial, HORAS_ESTAGIO_0_PARA_1 - 1, 10);
  assert.equal(antes24[0].estagio, 0);

  const est1 = avancarPlantacoes(inicial, HORAS_ESTAGIO_0_PARA_1, 10);
  assert.equal(est1[0].estagio, 1);

  const antes72 = avancarPlantacoes(est1, HORAS_ESTAGIO_1_PARA_2 - 1, 10);
  assert.equal(antes72[0].estagio, 1);

  const est2 = avancarPlantacoes(est1, HORAS_ESTAGIO_1_PARA_2, 10);
  assert.equal(est2[0].estagio, 2);

  // À noite (hora = 22), agricultores estão dormindo, então não colhem ainda
  const noite = avancarPlantacoes(est2, HORAS_ESTAGIO_2_COLHEITA, 22);
  assert.equal(noite[0].estagio, 2);

  // Ao amanhecer (hora = 7), agricultores colhem tudo e voltam para estágio 0
  const manha = avancarPlantacoes(noite, 1, 7);
  assert.equal(manha[0].estagio, 0);
  assert.equal(manha[0].celulasColhidas.length, 0);
});

test('Trocar cultura pelo agricultor aplica a nova cultura no próximo ciclo e colheita registra células', () => {
  const inicial = criarPlantacoesIniciaisParaVila('principal', 'seed-troca', 1);
  const outra = ITENS_LEGUMES.find((id) => id !== inicial[0].cultura)!;
  const agendada = trocarCulturaProximoCiclo(inicial, 'horta_0', outra);
  assert.equal(agendada[0].proximaCultura, outra);
  assert.equal(agendada[0].cultura, inicial[0].cultura);

  const madura = avancarPlantacoes(agendada, HORAS_ESTAGIO_0_PARA_1 + HORAS_ESTAGIO_1_PARA_2, 10);
  const colhida = registrarColheitaCelulaPlantacao(madura, 'horta_0', 3);
  assert.deepEqual(colhida[0].celulasColhidas, [3]);

  const novoCiclo = avancarPlantacoes(colhida, HORAS_ESTAGIO_2_COLHEITA, 8);
  assert.equal(novoCiclo[0].estagio, 0);
  assert.equal(novoCiclo[0].cultura, outra);
  assert.equal(novoCiclo[0].proximaCultura, null);
  assert.equal(novoCiclo[0].celulasColhidas.length, 0);
});

test('Loja da vila gera 5 unidades por dia para cada vegetal da fazenda', () => {
  const p = garantirPlantacoesParaNivel(
    criarPlantacoesIniciaisParaVila('principal', 'seed-loja', 1),
    'principal',
    'seed-loja',
    2,
  );
  const ofertas = gerarOfertasLegumesLoja(p, { [p[0].cultura]: 3 });
  assert.equal(ofertas.length, 2);
  assert.equal(ofertas[0].estoqueMax, LIMITE_DIARIO_LEGUME_LOJA);
  assert.equal(ofertas[0].estoqueRestante, 2);
  assert.equal(ofertas[1].estoqueRestante, LIMITE_DIARIO_LEGUME_LOJA);
});

test('Vegetais selvagens respeitam fertilidade/umidade do bioma', () => {
  for (let i = 0; i < 200; i++) {
    assert.equal(escolherVegetalSelvagemPorBioma('deserto', 'seed-b', i * 8, 0), null);
    assert.equal(escolherVegetalSelvagemPorBioma('neve', 'seed-b', i * 8, 0), null);
  }
  let achados = 0;
  for (let x = 0; x < 120; x++) {
    for (let z = 0; z < 20; z++) {
      if (escolherVegetalSelvagemPorBioma('floresta_temperada', 'seed-b', x * 8, z * 8)) {
        achados++;
      }
    }
  }
  assert.ok(achados > 0 && achados < 120 * 20 * 0.1, `esperava spawn raro, obteve ${achados}`);
});
