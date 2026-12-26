import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CATALOGO_ITENS,
  adicionarItemNaMochila,
  criarEstadoInventarioInicial,
  ehEstacaoPosicionavel,
} from './inventarioLogica';
import {
  RECEITAS_FORJA_COBRE,
  RECEITAS_MESA_ARTESANATO,
} from './recursosForjasLogica';
import {
  DURACAO_FOGUEIRA_HORAS,
  RECEITAS_FOGUEIRA,
  assarNaFogueira,
  avancarFogueira,
  criarEstadoFogueiraInicial,
  formatarHorasFogueira,
} from './culinariaLogica';
import { CATALOGO_CRIATURAS } from '../render/criaturas/catalogo';
import { obterDropsCriatura } from '../render/combateLogica';

test('tesoura_la existe na forja de cobre e exige cobre e martelo', () => {
  const receita = RECEITAS_FORJA_COBRE.find((r) => r.resultadoId === 'tesoura_la');
  assert.ok(receita, 'Receita da tesoura de lã deve existir na Forja de Cobre');
  assert.equal(receita.requerMartelo, true);
  assert.ok(receita.ingredientes.some((i) => i.itemId === 'barra_cobre'));
  assert.equal(CATALOGO_ITENS.tesoura_la.tipoFerramenta, 'tesoura');
});

test('saco_dormir eh fabricado na mesa de artesanato com 4 la + 4 couro e eh posicionavel', () => {
  const receita = RECEITAS_MESA_ARTESANATO.find((r) => r.resultadoId === 'saco_dormir');
  assert.ok(receita, 'Receita do saco de dormir deve existir na Mesa de Artesanato');
  const la = receita.ingredientes.find((i) => i.itemId === 'la');
  const couro = receita.ingredientes.find((i) => i.itemId === 'couro');
  assert.equal(la?.quantidade, 4);
  assert.equal(couro?.quantidade, 4);
  assert.equal(ehEstacaoPosicionavel('saco_dormir'), true);
});

test('fogueira dura 12 horas, apaga automaticamente ao zerar e assa carnes e peixes', () => {
  let estado = criarEstadoFogueiraInicial();
  assert.equal(estado.acesa, true);
  assert.equal(estado.horasRestantes, DURACAO_FOGUEIRA_HORAS);
  assert.equal(formatarHorasFogueira(estado.horasRestantes), '12h 00m');

  estado = avancarFogueira(estado, 5.5);
  assert.equal(estado.acesa, true);
  assert.equal(formatarHorasFogueira(estado.horasRestantes), '6h 30m');

  let inv = criarEstadoInventarioInicial();
  inv = adicionarItemNaMochila(inv, 'carne_crua', 1).inv;
  inv = adicionarItemNaMochila(inv, 'carne_ave_crua', 1).inv;
  inv = adicionarItemNaMochila(inv, 'peixe_cru', 1).inv;

  for (const r of RECEITAS_FOGUEIRA) {
    const res = assarNaFogueira(inv, r, estado.acesa);
    assert.equal(res.ok, true, `Deveria assar ${r.nome} com fogueira acesa`);
    if (res.ok) inv = res.inv;
  }

  estado = avancarFogueira(estado, 10);
  assert.equal(estado.acesa, false);
  assert.equal(estado.horasRestantes, 0);

  inv = adicionarItemNaMochila(inv, 'peixe_cru', 1).inv;
  const receitaPeixe = RECEITAS_FOGUEIRA.find((r) => r.resultadoId === 'peixe_assado')!;
  const resApagada = assarNaFogueira(inv, receitaPeixe, estado.acesa);
  assert.equal(resApagada.ok, false, 'Não deve assar com a fogueira apagada');
});

test('ovelha registrada no catalogo e aves dropam carne_ave_crua', () => {
  assert.ok(CATALOGO_CRIATURAS.ovelha, 'Ovelha deve estar registrada no catálogo');
  const dropsOvelha = obterDropsCriatura('ovelha');
  assert.ok(dropsOvelha.some((d) => d.itemId === 'la'));
  assert.ok(dropsOvelha.some((d) => d.itemId === 'couro'));
  assert.ok(dropsOvelha.some((d) => d.itemId === 'carne_crua'));

  const dropsGalinha = obterDropsCriatura('galinha');
  const dropsPombo = obterDropsCriatura('pombo');
  assert.ok(dropsGalinha.some((d) => d.itemId === 'carne_ave_crua'));
  assert.ok(dropsPombo.some((d) => d.itemId === 'carne_ave_crua'));
});
