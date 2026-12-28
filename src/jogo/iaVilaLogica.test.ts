import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CASAS_VILA_NIVEL_1,
  HORTA_COLUNAS,
  HORTA_LINHAS,
  MORADORES_VILA_NIVEL_1,
  OFERTAS_LOJA_VILA,
  TIJOLOS_ALTURA_MURETA_NIVEL_8,
  avaliarRotinaMorador,
  calcularValorVendaTotal,
  comprarItemLoja,
  contarMoedas,
  criarMoradoresVilaNivel1,
  ehItemVendaLoteMinimo,
  escolherOrientacaoPortaLivre,
  gerarCelulasHorta4x7,
  impedirEntradaMonstroMureta,
  venderItemLoja,
} from './iaVilaLogica';
import {
  SLOTS_MOCHILA_PADRAO,
  adicionarItemNaMochila,
  calcularCapacidadeMochila,
  criarEstadoInventarioInicial,
  equiparItemDaMochila,
} from './inventarioLogica';
import {
  PAUSA_RECUPERACAO_ATAQUE_SEG,
  REGEN_ENERGIA_ANDANDO_SEG,
  REGEN_ENERGIA_PARADO_SEG,
  atualizarRegenEnergia,
} from '../render/combateLogica';
import { obterInfoNodoColeta } from './recursosForjasLogica';
import { temSpritePixelArt } from '../ui/pixelArtSprites';

test('recarga de energia pós-golpe está 50% mais rápida mantendo cansaço em golpes seguidos', () => {
  assert.equal(PAUSA_RECUPERACAO_ATAQUE_SEG, 0.9);
  assert.equal(REGEN_ENERGIA_PARADO_SEG, 29.25);
  assert.equal(REGEN_ENERGIA_ANDANDO_SEG, 18);
  // Durante a pausa de 0,9s não regenera
  const p1 = atualizarRegenEnergia(50, 100, 0.9, 0.5, false, false);
  assert.equal(p1.energia, 50);
  // Após a pausa, recupera 29,25/s parado
  const p2 = atualizarRegenEnergia(50, 100, 0, 1.0, false, false);
  assert.equal(p2.energia, 79.25);
});

test('pedra pequena coletável não pede picareta/martelo; rocha_grande e veios continuam mineráveis', () => {
  const infoPedra = obterInfoNodoColeta('pedra');
  assert.ok(infoPedra !== null);
  assert.equal(infoPedra.tierMinimo, 0);
  assert.ok(obterInfoNodoColeta('rocha_grande') !== null);
  assert.ok(obterInfoNodoColeta('veio_ouro') !== null);
});

test('Vila Nível 1 tem exatamente 5 casas e 10 moradores com os papéis pedidos', () => {
  assert.equal(CASAS_VILA_NIVEL_1, 5);
  const moradores = criarMoradoresVilaNivel1();
  assert.equal(moradores.length, MORADORES_VILA_NIVEL_1);
  assert.equal(moradores.length, 10);

  const contar = (papel: string) => moradores.filter((m) => m.papel === papel).length;
  assert.equal(contar('guarda'), 1);
  assert.equal(contar('vendedor'), 1);
  assert.equal(contar('capinador'), 2);
  assert.equal(contar('agricultor'), 2);
  assert.equal(contar('condutor_animal'), 1);
  assert.equal(contar('cuidador_galinhas'), 1);
  assert.equal(contar('morador'), 2);

  // Todos atribuídos às 5 casas (0..4)
  for (const m of moradores) {
    assert.ok(m.casaIdx >= 0 && m.casaIdx < 5);
  }
  const condutor = moradores.find((m) => m.papel === 'condutor_animal')!;
  assert.equal(condutor.animalCompanheiro, 'vaca');
  const cuidador = moradores.find((m) => m.papel === 'cuidador_galinhas')!;
  assert.equal(cuidador.animalCompanheiro, 'galinha');
  assert.ok((cuidador.qtdCompanheiros ?? 0) >= 2 && (cuidador.qtdCompanheiros ?? 0) <= 3);
});

test('rotina dia/noite: guarda vigia APENAS à noite; demais moradores dormem dentro das casas à noite', () => {
  // Dia (10:00)
  assert.equal(avaliarRotinaMorador('guarda', 10), 'dormindo');
  for (const papel of ['vendedor', 'capinador', 'agricultor', 'condutor_animal', 'cuidador_galinhas', 'morador'] as const) {
    assert.equal(avaliarRotinaMorador(papel, 10), 'ativo');
  }
  // Noite (22:00 e 03:00)
  for (const h of [22, 3]) {
    assert.equal(avaliarRotinaMorador('guarda', h), 'ativo');
    for (const papel of ['vendedor', 'capinador', 'agricultor', 'condutor_animal', 'cuidador_galinhas', 'morador'] as const) {
      assert.equal(avaliarRotinaMorador(papel, h), 'dormindo');
    }
  }
});

test('horta da vila tem exatamente 4×7 = 28 células', () => {
  assert.equal(HORTA_COLUNAS, 4);
  assert.equal(HORTA_LINHAS, 7);
  const cels = gerarCelulasHorta4x7(10, 20);
  assert.equal(cels.length, 28);
});

test('escolherOrientacaoPortaLivre evita direções bloqueadas por blocos/água', () => {
  // Se +Z (ang=0) estiver bloqueado, gira para uma direção livre
  const angLivre = escolherOrientacaoPortaLivre(0, 0, 1.0, 0, (x, z) => ({
    altura: z > 1.5 ? 4.0 : 1.0,
    bloqueado: z > 1.5 && Math.abs(x) < 1.5,
  }));
  assert.notEqual(angLivre, 0);

  // Se +Z estiver livre e plano, mantém voltado para a praça (ang=0)
  const angPraca = escolherOrientacaoPortaLivre(0, 0, 1.0, 0, () => ({ altura: 1.0, bloqueado: false }));
  assert.equal(angPraca, 0);
});

test('Loja da vila: venda gera moedas, compra entrega Bolsa de 18 slots que permite até 18 slots', () => {
  assert.equal(temSpritePixelArt('moeda'), true);
  assert.equal(temSpritePixelArt('bolsa_mercador_15'), true);
  assert.ok(OFERTAS_LOJA_VILA.some((o) => o.itemId === 'bolsa_mercador_15'));

  let inv = criarEstadoInventarioInicial();
  // Adiciona 20 barras de ferro e vende para conseguir moedas
  inv = adicionarItemNaMochila(inv, 'barra_ferro', 20).inv;
  const idxFerro = inv.mochila.findIndex((s) => s?.itemId === 'barra_ferro');
  assert.ok(idxFerro >= 0);

  const venda = venderItemLoja(inv, idxFerro, 10);
  assert.equal(venda.sucesso, true);
  assert.ok(contarMoedas(venda.inventario) >= 100);

  // Compra a Bolsa da Loja (18 slots)
  const compra = comprarItemLoja(venda.inventario, 'loja_bolsa_15');
  assert.equal(compra.sucesso, true);
  const idxBolsa = compra.inventario.mochila.findIndex((s) => s?.itemId === 'bolsa_mercador_15');
  assert.ok(idxBolsa >= 0);

  // Equipar a bolsa permite até 18 slots no total (não soma +18 aos 10 base)
  const equipado = equiparItemDaMochila(compra.inventario, idxBolsa);
  const cap = calcularCapacidadeMochila(equipado);
  assert.equal(cap.slotsMax, 18);
  assert.equal(equipado.mochila.length, 18);
});

test('Loja da vila: fibra de grama vende por 1 moeda a cada 10 unidades', () => {
  const itemId = 'fibra_grama';
  assert.equal(ehItemVendaLoteMinimo(itemId), true);
  assert.equal(calcularValorVendaTotal(itemId, 9), 0);
  assert.equal(calcularValorVendaTotal(itemId, 10), 1);
  assert.equal(calcularValorVendaTotal(itemId, 25), 2);

  let inv = criarEstadoInventarioInicial();
  inv = adicionarItemNaMochila(inv, itemId, 9).inv;
  const idx9 = inv.mochila.findIndex((s) => s?.itemId === itemId);
  const falha = venderItemLoja(inv, idx9, 9);
  assert.equal(falha.sucesso, false);
  assert.equal(contarMoedas(falha.inventario), 0);
  assert.equal(falha.inventario.mochila[idx9]?.quantidade, 9);

  inv = adicionarItemNaMochila(inv, itemId, 16).inv; // total 25
  const idx25 = inv.mochila.findIndex((s) => s?.itemId === itemId);
  const vendaTudo = venderItemLoja(inv, idx25, 25);
  assert.equal(vendaTudo.sucesso, true);
  assert.equal(vendaTudo.quantidadeVendida, 20);
  assert.equal(vendaTudo.moedasRecebidas, 2);
  assert.equal(contarMoedas(vendaTudo.inventario), 2);
  assert.equal(vendaTudo.inventario.mochila[idx25]?.quantidade, 5);
});

test('Loja da vila: semente vende individualmente por 1 moeda cada (preço 10x maior)', () => {
  const itemId = 'semente';
  assert.equal(ehItemVendaLoteMinimo(itemId), false);
  assert.equal(calcularValorVendaTotal(itemId, 3), 3);

  let inv = criarEstadoInventarioInicial();
  inv = adicionarItemNaMochila(inv, itemId, 5).inv;
  const idx = inv.mochila.findIndex((s) => s?.itemId === itemId);
  const venda = venderItemLoja(inv, idx, 3);
  assert.equal(venda.sucesso, true);
  assert.equal(venda.quantidadeVendida, 3);
  assert.equal(venda.moedasRecebidas, 3);
  assert.equal(contarMoedas(venda.inventario), 3);
  assert.equal(venda.inventario.mochila[idx]?.quantidade, 2);
});

test('guarda de turno diurno vigia de dia e dorme à noite; muralha Nível 8 (4 tijolos) bloqueia entrada de monstros', () => {
  assert.equal(avaliarRotinaMorador('guarda', 10, 'dia'), 'ativo');
  assert.equal(avaliarRotinaMorador('guarda', 22, 'dia'), 'dormindo');
  assert.equal(avaliarRotinaMorador('guarda', 10, 'noite'), 'dormindo');
  assert.equal(avaliarRotinaMorador('guarda', 22, 'noite'), 'ativo');

  assert.equal(TIJOLOS_ALTURA_MURETA_NIVEL_8, 4);
  const mureta = { centroX: 10, centroZ: 20, raio: 24, angPortao: 0 };
  const dentro = impedirEntradaMonstroMureta(15, 20, mureta);
  assert.equal(dentro.bloqueado, true);
  assert.ok(Math.hypot(dentro.x - mureta.centroX, dentro.z - mureta.centroZ) >= mureta.raio);

  const fora = impedirEntradaMonstroMureta(50, 20, mureta);
  assert.equal(fora.bloqueado, false);
  assert.equal(fora.x, 50);
  assert.equal(fora.z, 20);
});

