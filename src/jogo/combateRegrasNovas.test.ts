import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CATALOGO_ITENS,
  alternarArmaAB,
  arcoEEscudoConflitam,
  calcularPesoTotal,
  calcularSlotsFerramentasMax,
  criarEstadoInventarioInicial,
  desequiparSlot,
  equiparItemDaMochila,
  jogadorPossuiItem,
  normalizarArcoEscudo,
  selecionarSlotArma,
  type EstadoInventario,
  type TipoItemId,
} from './inventarioLogica';
import {
  DESNIVEL_MAX_COMBATE_INIMIGO,
  RAIO_COMBATE_INIMIGO_PROXIMO,
  RAIO_PRIORIDADE_NPC_MONSTRO,
  decidirAcaoCliquePrincipal,
  estaEmCombateComInimigoProximo,
  selecionarNpcAlvoMonstro,
  temInimigoAmeacaDiretaMineracao,
} from '../render/combateLogica';

function comItens(itens: TipoItemId[]): EstadoInventario {
  const inv = criarEstadoInventarioInicial();
  const mochila = inv.mochila.slice();
  itens.forEach((itemId, i) => {
    mochila[i] = { itemId, quantidade: 1 };
  });
  return { ...inv, mochila };
}

function idx(inv: EstadoInventario, id: TipoItemId): number {
  return inv.mochila.findIndex((s) => s !== null && s.itemId === id);
}

function contar(inv: EstadoInventario, id: TipoItemId): number {
  let n = inv.mochila.filter((s) => s?.itemId === id).length;
  n += inv.armasAB.filter((a) => a === id).length;
  n += inv.equipados.escudo === id ? 1 : 0;
  return n;
}

test('equipar arco com escudo equipado guarda o escudo na mochila', () => {
  for (const arco of ['arco_simples', 'arco_ferro'] as const) {
    let inv = comItens(['escudo_madeira', arco]);
    inv = equiparItemDaMochila(inv, idx(inv, 'escudo_madeira'));
    assert.equal(inv.equipados.escudo, 'escudo_madeira');
    inv = equiparItemDaMochila(inv, idx(inv, arco));
    assert.equal(inv.armasAB[inv.armaAtivaIdx], arco);
    assert.equal(inv.equipados.arma, arco);
    assert.equal(inv.equipados.escudo, null);
    assert.ok(idx(inv, 'escudo_madeira') >= 0);
    assert.equal(arcoEEscudoConflitam(inv), false);
    assert.equal(contar(inv, 'escudo_madeira'), 1);
  }
});

test('com arco equipado na mão ativa, equipar escudo é bloqueado', () => {
  for (const arco of ['arco_simples', 'arco_ferro'] as const) {
    let inv = comItens([arco, 'escudo_madeira']);
    inv = equiparItemDaMochila(inv, idx(inv, arco));
    assert.equal(inv.equipados.arma, arco);
    const apos = equiparItemDaMochila(inv, idx(inv, 'escudo_madeira'));
    assert.equal(apos.equipados.escudo, null);
    assert.equal(apos.equipados.arma, arco);
    assert.ok(idx(apos, 'escudo_madeira') >= 0);
    assert.equal(arcoEEscudoConflitam(apos), false);
    assert.equal(contar(apos, arco), 1);
    assert.equal(contar(apos, 'escudo_madeira'), 1);
  }
});

test('escudo com arco apenas na mão inativa guarda o arco; espada + escudo continua permitido', () => {
  let inv = comItens(['espada_ferro', 'arco_simples', 'escudo_madeira']);
  if (idx(inv, 'espada_ferro') < 0) return; // id inexistente
  inv = equiparItemDaMochila(inv, idx(inv, 'espada_ferro'));
  inv = equiparItemDaMochila(inv, idx(inv, 'arco_simples'));
  // Volta para a espada para que o arco fique apenas no slot inativo
  inv = selecionarSlotArma(inv, 0);
  inv = equiparItemDaMochila(inv, idx(inv, 'escudo_madeira'));
  assert.equal(inv.equipados.escudo, 'escudo_madeira');
  assert.equal(inv.armasAB.includes('arco_simples'), false);
  assert.equal(contar(inv, 'arco_simples'), 1);

  let inv2 = comItens(['espada_ferro', 'escudo_madeira']);
  inv2 = equiparItemDaMochila(inv2, idx(inv2, 'espada_ferro'));
  inv2 = equiparItemDaMochila(inv2, idx(inv2, 'escudo_madeira'));
  assert.equal(inv2.equipados.escudo, 'escudo_madeira');
  assert.equal(inv2.armasAB.includes('espada_ferro'), true);
});

test('alternar para o arco (tecla 1) com escudo equipado guarda o escudo', () => {
  // Estado inconsistente montado à mão (ex.: vindo de versão antiga): arco em B, espada ativa, escudo equipado
  let inv = comItens([]);
  inv = {
    ...inv,
    armasAB: ['espada_ferro', 'arco_simples'],
    armasABDur: [100, 50],
    armaAtivaIdx: 0,
    equipados: { ...inv.equipados, arma: 'espada_ferro', escudo: 'escudo_madeira' },
  };
  inv = alternarArmaAB(inv);
  assert.equal(inv.armasAB[inv.armaAtivaIdx], 'arco_simples');
  assert.equal(inv.equipados.escudo, null);
  assert.ok(idx(inv, 'escudo_madeira') >= 0);
  assert.equal(arcoEEscudoConflitam(inv), false);
});

test('mochila cheia: equipar o conflitante é recusado sem perder itens nem juntar arco e escudo', () => {
  // Espada ativa + outra arma em B + escudo; mochila cheia (a espada substituída ocupa o slot do arco)
  let inv = comItens(['arco_simples']);
  inv = {
    ...inv,
    armasAB: ['espada_ferro', 'espada'],
    armasABDur: [100, 100],
    armaAtivaIdx: 0,
    equipados: { ...inv.equipados, arma: 'espada_ferro', escudo: 'escudo_madeira' },
    mochila: inv.mochila.map((s) => s ?? { itemId: 'pedra' as TipoItemId, quantidade: 1 }),
  };
  const depois = equiparItemDaMochila(inv, idx(inv, 'arco_simples'));
  assert.equal(depois, inv);
  assert.equal(depois.equipados.escudo, 'escudo_madeira');
  assert.equal(arcoEEscudoConflitam(depois), false);

  // Inverso: arco ativo + arco em B, mochila cheia -> equipar escudo teria de guardar 2 arcos, recusado
  let inv2 = comItens(['escudo_madeira']);
  inv2 = {
    ...inv2,
    armasAB: ['arco_simples', 'arco_ferro'],
    armasABDur: [50, 140],
    armaAtivaIdx: 0,
    equipados: { ...inv2.equipados, arma: 'arco_simples' },
    mochila: inv2.mochila.map((s) => s ?? { itemId: 'pedra' as TipoItemId, quantidade: 1 }),
  };
  const depois2 = equiparItemDaMochila(inv2, idx(inv2, 'escudo_madeira'));
  assert.equal(depois2, inv2);
  assert.equal(depois2.equipados.escudo, null);
  assert.equal(arcoEEscudoConflitam(depois2), false);
});

test('normalizar estado com arco e escudo juntos separa os dois', () => {
  let inv = comItens(['arco_simples']);
  inv = equiparItemDaMochila(inv, idx(inv, 'arco_simples'));
  const conflito: EstadoInventario = {
    ...inv,
    equipados: { ...inv.equipados, escudo: 'escudo_madeira' },
  };
  assert.equal(arcoEEscudoConflitam(conflito), true);
  const ok = normalizarArcoEscudo(conflito);
  assert.equal(arcoEEscudoConflitam(ok), false);
  assert.equal(ok.equipados.escudo, null);
  const d = desequiparSlot(ok, 'arma');
  assert.equal(d.equipados.escudo, null);
});

test('inimigo hostil vivo por perto coloca o jogador em combate; longe, morto ou passivo não', () => {
  assert.equal(RAIO_COMBATE_INIMIGO_PROXIMO, 8);
  assert.equal(
    estaEmCombateComInimigoProximo(0, 0, [{ x: 5, z: 3, vivo: true, hostil: true }]),
    true,
  );
  assert.equal(
    estaEmCombateComInimigoProximo(0, 0, [{ x: 12, z: 0, vivo: true, hostil: true }]),
    false,
  );
  assert.equal(
    estaEmCombateComInimigoProximo(0, 0, [{ x: 3, z: 0, vivo: false, hostil: true }]),
    false,
  );
  assert.equal(
    estaEmCombateComInimigoProximo(0, 0, [{ x: 3, z: 0, vivo: true, hostil: false }]),
    false,
  );
  // Perseguindo de um pouco mais longe ainda conta como combate
  assert.equal(
    estaEmCombateComInimigoProximo(0, 0, [{ x: 10, z: 0, vivo: true, hostil: true, perseguindo: true }]),
    true,
  );
  assert.equal(estaEmCombateComInimigoProximo(0, 0, []), false);
});

test('em combate o clique ataca em vez de coletar; sem inimigo perto coleta normalmente', () => {
  const emCombate = estaEmCombateComInimigoProximo(10, 10, [{ x: 14, z: 10, vivo: true, hostil: true }]);
  assert.equal(decidirAcaoCliquePrincipal(true, emCombate), 'atacar');
  const semCombate = estaEmCombateComInimigoProximo(10, 10, [{ x: 40, z: 10, vivo: true, hostil: true }]);
  assert.equal(decidirAcaoCliquePrincipal(true, semCombate), 'coletar');
  assert.equal(decidirAcaoCliquePrincipal(false, false), 'atacar');
});

test('monstro hostil prioriza qualquer NPC dentro de até 4 tiles e ignora NPCs fora desse alcance estrito', () => {
  assert.equal(RAIO_PRIORIDADE_NPC_MONSTRO, 4);
  const aldeaoPerto = { uid: 1, x: 3.5, z: 0, ehGuarda: false };
  const guardaLonge = { uid: 2, x: 4.3, z: 0, ehGuarda: true };
  // Guarda está fora de 4 tiles (4.3 > 4), não pode ser puxado mesmo com peso 0.72
  const escolhido = selecionarNpcAlvoMonstro(0, 0, [guardaLonge, aldeaoPerto], RAIO_PRIORIDADE_NPC_MONSTRO);
  assert.equal(escolhido?.uid, 1);

  // Sem ninguém <= 4 tiles retorna null
  const nenhum = selecionarNpcAlvoMonstro(0, 0, [guardaLonge], RAIO_PRIORIDADE_NPC_MONSTRO);
  assert.equal(nenhum, null);

  // Quando ambos estão dentro de 4 tiles, guarda próximo tem prioridade leve
  const guardaPerto = { uid: 3, x: 3.8, z: 0, ehGuarda: true };
  const comGuarda = selecionarNpcAlvoMonstro(0, 0, [aldeaoPerto, guardaPerto], RAIO_PRIORIDADE_NPC_MONSTRO);
  assert.equal(comGuarda?.uid, 3);
});

test('escudos de cobre e ferro são bloqueados com arco ativo e equipam normalmente sem arco', () => {
  for (const escudo of ['escudo_cobre', 'escudo_ferro'] as const) {
    let inv = comItens(['arco_simples', escudo]);
    inv = equiparItemDaMochila(inv, idx(inv, 'arco_simples'));
    const bloqueado = equiparItemDaMochila(inv, idx(inv, escudo));
    assert.equal(bloqueado.equipados.escudo, null);
    assert.equal(bloqueado.equipados.arma, 'arco_simples');
    assert.equal(arcoEEscudoConflitam(bloqueado), false);

    const semArco = desequiparSlot(bloqueado, 'arma');
    const equipado = equiparItemDaMochila(semArco, idx(semArco, escudo));
    assert.equal(equipado.equipados.escudo, escudo);
  }
});

test('cinto de equipamentos equipa como adorno, libera 4 slots de ferramenta, aceita arco e devolve slots 3-4 ao desequipar', () => {
  let inv = comItens([
    'cinto_equipamentos',
    'espada_ferro',
    'picareta_cobre',
    'machado_cobre',
    'arco_simples',
  ]);
  assert.equal(calcularSlotsFerramentasMax(inv), 2);

  inv = equiparItemDaMochila(inv, idx(inv, 'cinto_equipamentos'));
  assert.equal(inv.equipados.adorno, 'cinto_equipamentos');
  assert.equal(inv.equipados.escudo, null);
  assert.equal(calcularSlotsFerramentasMax(inv), 4);
  assert.equal(jogadorPossuiItem(inv, 'cinto_equipamentos'), true);

  inv = equiparItemDaMochila(inv, idx(inv, 'espada_ferro'));
  inv = equiparItemDaMochila(inv, idx(inv, 'picareta_cobre'));
  inv = equiparItemDaMochila(inv, idx(inv, 'machado_cobre'));
  inv = equiparItemDaMochila(inv, idx(inv, 'arco_simples'));

  assert.deepEqual(inv.armasAB.slice(0, 4), [
    'espada_ferro',
    'picareta_cobre',
    'machado_cobre',
    'arco_simples',
  ]);
  assert.equal(arcoEEscudoConflitam(inv), false);
  assert.equal(jogadorPossuiItem(inv, 'machado_cobre'), true);
  assert.equal(jogadorPossuiItem(inv, 'arco_simples'), true);
  assert.ok(calcularPesoTotal(inv) >= CATALOGO_ITENS.cinto_equipamentos.peso);

  // Alternar percorre 0 -> 1 -> 2 -> 3 -> 0
  inv = selecionarSlotArma(inv, 0);
  assert.equal(inv.equipados.arma, 'espada_ferro');
  inv = alternarArmaAB(inv);
  assert.equal(inv.armaAtivaIdx, 1);
  inv = alternarArmaAB(inv);
  assert.equal(inv.armaAtivaIdx, 2);
  inv = alternarArmaAB(inv);
  assert.equal(inv.armaAtivaIdx, 3);
  assert.equal(inv.equipados.arma, 'arco_simples');
  inv = alternarArmaAB(inv);
  assert.equal(inv.armaAtivaIdx, 0);

  // Ao desequipar o cinto com espaço na mochila, itens dos slots 3 e 4 voltam com segurança
  const semCinto = desequiparSlot(inv, 'adorno');
  assert.equal(semCinto.equipados.adorno, null);
  assert.equal(calcularSlotsFerramentasMax(semCinto), 2);
  assert.equal(semCinto.armasAB[2], null);
  assert.equal(semCinto.armasAB[3], null);
  assert.ok(idx(semCinto, 'cinto_equipamentos') >= 0);
  assert.ok(idx(semCinto, 'machado_cobre') >= 0);
  assert.ok(idx(semCinto, 'arco_simples') >= 0);

  // Com mochila cheia e slots 3-4 ocupados, desequipar ou trocar o cinto é recusado sem perder itens
  const invCheia: EstadoInventario = {
    ...inv,
    mochila: inv.mochila.map((s) => s ?? { itemId: 'pedra' as TipoItemId, quantidade: 1 }),
  };
  const recusado = desequiparSlot(invCheia, 'adorno');
  assert.equal(recusado, invCheia);
});

test('inimigo na superfície acima da caverna não trava combate nem mineração subterrânea', () => {
  const jogadorY = 2;
  const inimigoAcima = [{ x: 1, y: jogadorY + DESNIVEL_MAX_COMBATE_INIMIGO + 5, z: 0, vivo: true, hostil: true, perseguindo: true }];
  assert.equal(estaEmCombateComInimigoProximo(0, 0, inimigoAcima, undefined, undefined, jogadorY), false);
  assert.equal(temInimigoAmeacaDiretaMineracao(0, jogadorY, 0, 1, 0, inimigoAcima), false);

  const inimigoMesmoAndar = [{ x: 5.5, y: jogadorY + 0.5, z: 0, vivo: true, hostil: true }];
  assert.equal(estaEmCombateComInimigoProximo(0, 0, inimigoMesmoAndar, undefined, undefined, jogadorY), true);
  // A 5.5m atrás de parede na caverna não bloqueia mineração direta
  assert.equal(temInimigoAmeacaDiretaMineracao(0, jogadorY, 0, 1, 0, inimigoMesmoAndar), false);

  // Inimigo logo à frente ou nas costas imediatas bloqueia mineração para permitir atacar
  const inimigoFrente = [{ x: 3.0, y: jogadorY, z: 0, vivo: true, hostil: true }];
  assert.equal(temInimigoAmeacaDiretaMineracao(0, jogadorY, 0, 1, 0, inimigoFrente), true);
  const inimigoCostasPerto = [{ x: -2.0, y: jogadorY, z: 0, vivo: true, hostil: true }];
  assert.equal(temInimigoAmeacaDiretaMineracao(0, jogadorY, 0, 1, 0, inimigoCostasPerto), true);
});


