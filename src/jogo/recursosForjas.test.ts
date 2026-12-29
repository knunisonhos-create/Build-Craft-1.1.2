import { criarEstadoVidaInicial } from './vidaLogica';
import { escolherRochaBioma, estaEmPontoMineracaoRaro } from '../gen/mundo/propsChunk';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CATALOGO_ITENS,
  RECEITAS_FORNO_SIMPLES,
  adicionarItemNaMochila,
  criarEstadoInventarioInicial,
  calcularAtributosJogador,
  equiparItemDaMochila,
  type TipoItemId,
} from './inventarioLogica';
import {
  DANO_ARBUSTO_ESPINHOS,
  MAX_SLOTS_SAIDA_ESTACAO,
  RECEITAS_BANCADA_CULINARIA,
  RECEITAS_FORJA_COBRE,
  RECEITAS_FORJA_FERRO,
  RECEITAS_FORNO_TIJOLOS_PROFISSIONAL,
  RECEITAS_MESA_ARTESANATO,
  TEMPO_FABRICACAO_MESA_MS,
  TEMPO_PRODUCAO_ESTACAO_MS,
  avaliarColetaNodo,
  avancarFilaEstacao,
  avancarFilaMesaArtesanato,
  calcularDropsColetaNodo,
  coletarProntosEstacao,
  coletarProntosMesaArtesanato,
  contarProntosEstacao,
  contarProntosMesaArtesanato,
  fabricarNaForja,
  iniciarFilaEstacao,
  iniciarFilaMesaArtesanato,
  jogadorPossuiMartelo,
  nodoReaparece,
  obterExtrasVisuaisArvore,
  obterInfoNodoColeta,
  obterInfoFerramenta,
  obterListaProntosEstacao,
  podeFabricarNaForja,
  type EstadoFilaMesaArtesanato,
} from './recursosForjasLogica';
import { criarZonaEstacaoConstrucao } from './zonasExclusaoConstrucao';
import { obterDataUrlSpritePixelArt, temSpritePixelArt } from '../ui/pixelArtSprites';

test('todos os itens do catálogo possuem categoriaEconomia, valorBase > 0 e sprite pixel art 16x16', () => {
  const ids = Object.keys(CATALOGO_ITENS) as TipoItemId[];
  assert.ok(ids.length >= 55, 'catálogo deve conter os itens base e os novos recursos/ferramentas');
  for (const id of ids) {
    const def = CATALOGO_ITENS[id];
    assert.ok(def.categoriaEconomia, `item ${id} sem categoriaEconomia`);
    assert.ok(typeof def.valorBase === 'number' && def.valorBase > 0, `item ${id} com valorBase inválido`);
    assert.equal(temSpritePixelArt(id), true, `item ${id} sem sprite pixel art 16x16 válido`);
    const url = obterDataUrlSpritePixelArt(id);
    assert.ok(url.startsWith('data:image/'), `item ${id} não gerou data URL de sprite`);
  }
});

test('escada de tiers de ferramentas aplica multiplicadores 1x/2x/3x e bloqueia ferro/madeira nobre no Tier 1', () => {
  assert.equal((CATALOGO_ITENS as Record<string, unknown>).picareta_pedra, undefined);
  assert.equal(obterInfoFerramenta('martelo_pedra').multiplicador, 1);
  assert.equal(obterInfoFerramenta('picareta_cobre').multiplicador, 2);
  assert.equal(obterInfoFerramenta('picareta_ferro').multiplicador, 3);

  // Veio de ferro bloqueado para Tier 1 e liberado para Tier 2+
  assert.equal(avaliarColetaNodo('veio_ferro', 'martelo_pedra').permitido, false);
  assert.equal(avaliarColetaNodo('veio_ferro', 'picareta_cobre').permitido, true);
  assert.equal(avaliarColetaNodo('veio_ferro', 'martelo_ferro').permitido, true);

  // Árvore nobre bloqueada para machado de pedra e liberada para cobre/ferro
  assert.equal(avaliarColetaNodo('arvore_nobre', 'machado_pedra').permitido, false);
  assert.equal(avaliarColetaNodo('arvore_nobre', 'machado_cobre').permitido, true);
  assert.equal(avaliarColetaNodo('arvore_nobre', 'machado_ferro').permitido, true);

  // Rendimento multiplica conforme o tier da ferramenta
  const dropsT1 = calcularDropsColetaNodo('veio_cobre', 'martelo_pedra');
  const dropsT2 = calcularDropsColetaNodo('veio_cobre', 'picareta_cobre');
  const dropsT3 = calcularDropsColetaNodo('veio_cobre', 'picareta_ferro');
  const q1 = dropsT1.find((d) => d.itemId === 'minerio_cobre')?.quantidade ?? 0;
  const q2 = dropsT2.find((d) => d.itemId === 'minerio_cobre')?.quantidade ?? 0;
  const q3 = dropsT3.find((d) => d.itemId === 'minerio_ferro' || d.itemId === 'minerio_cobre')?.quantidade ?? 0;
  assert.equal(q2, q1 * 2);
  assert.equal(q3, q1 * 3);
});

test('arbusto com espinhos causa dano sem foice e colhe sem dano com foice', () => {
  const semFoice = avaliarColetaNodo('arbusto_espinhos', null);
  assert.equal(semFoice.permitido, false);
  assert.equal(semFoice.danoJogador, DANO_ARBUSTO_ESPINHOS);
  assert.ok(semFoice.aviso?.toLowerCase().includes('foice'));

  const comMachado = avaliarColetaNodo('arbusto_espinhos', 'machado_pedra');
  assert.equal(comMachado.permitido, false);
  assert.equal(comMachado.danoJogador, DANO_ARBUSTO_ESPINHOS);

  const comFoice = avaliarColetaNodo('arbusto_espinhos', 'foice_cobre');
  assert.equal(comFoice.permitido, true);
  assert.equal(comFoice.danoJogador, 0);
  assert.equal(comFoice.multiplicador, 2);

  const drops = calcularDropsColetaNodo('arbusto_espinhos', 'foice_cobre', 0.05);
  assert.ok(drops.some((d) => d.itemId === 'fibra_grama' && d.quantidade >= 4));
  assert.ok(drops.some((d) => d.itemId === 'erva_medicinal' && d.quantidade >= 2));
  assert.ok(drops.some((d) => d.itemId === 'semente' && d.quantidade === 1));
  const dropsSemSemente = calcularDropsColetaNodo('arbusto_espinhos', 'foice_cobre', 0.15);
  assert.equal(dropsSemSemente.some((d) => d.itemId === 'semente'), false);
});

test('forja de cobre e forja de ferro exigem martelo para forjar equipamentos, mas fundem barras sem martelo', () => {
  let inv = criarEstadoInventarioInicial();
  inv = adicionarItemNaMochila(inv, 'minerio_cobre', 4).inv;
  inv = adicionarItemNaMochila(inv, 'madeira', 10).inv;
  inv = adicionarItemNaMochila(inv, 'corda', 6).inv;
  inv = adicionarItemNaMochila(inv, 'barra_cobre', 5).inv;

  const recFundirCobre = RECEITAS_FORJA_COBRE.find((r) => r.id === 'cobre_fundir_madeira')!;
  assert.equal(podeFabricarNaForja(inv, recFundirCobre).ok, true);

  const recPicaretaCobre = RECEITAS_FORJA_COBRE.find((r) => r.resultadoId === 'picareta_cobre')!;
  // Sem martelo deve bloquear
  assert.equal(jogadorPossuiMartelo(inv), false);
  const semMartelo = podeFabricarNaForja(inv, recPicaretaCobre);
  assert.equal(semMartelo.ok, false);
  assert.ok(semMartelo.motivo?.toLowerCase().includes('martelo'));

  // Com martelo equipado ou na mochila deve permitir e forjar
  inv = adicionarItemNaMochila(inv, 'martelo_pedra', 1).inv;
  const idxMartelo = inv.mochila.findIndex((s) => s?.itemId === 'martelo_pedra');
  inv = equiparItemDaMochila(inv, idxMartelo);
  assert.equal(jogadorPossuiMartelo(inv), true);

  const resForja = fabricarNaForja(inv, recPicaretaCobre);
  assert.equal(resForja.ok, true);

  // Forja de ferro também exige martelo para armas/ferramentas de ferro
  let invFerro = criarEstadoInventarioInicial();
  invFerro = adicionarItemNaMochila(invFerro, 'barra_ferro', 6).inv;
  invFerro = adicionarItemNaMochila(invFerro, 'madeira_nobre', 4).inv;
  const recPicaretaFerro = RECEITAS_FORJA_FERRO.find((r) => r.resultadoId === 'picareta_ferro')!;
  assert.equal(podeFabricarNaForja(invFerro, recPicaretaFerro).ok, false);
  invFerro = adicionarItemNaMochila(invFerro, 'martelo_cobre', 1).inv;
  assert.equal(podeFabricarNaForja(invFerro, recPicaretaFerro).ok, true);
});

test('regra estrita de regeneração: nenhum nodo reaparece após coletado (evita cálculo e libera memória)', () => {
  assert.equal(nodoReaparece('arbusto'), false);
  assert.equal(nodoReaparece('arbusto_frutas'), false);
  assert.equal(nodoReaparece('arbusto_espinhos'), false);

  assert.equal(nodoReaparece('pedra'), false);
  assert.equal(nodoReaparece('pedra_grande'), false);
  assert.equal(nodoReaparece('rocha_grande'), false);
  assert.equal(nodoReaparece('veio_carvao'), false);
  assert.equal(nodoReaparece('veio_cobre'), false);
  assert.equal(nodoReaparece('veio_ferro'), false);
  assert.equal(nodoReaparece('arvore_temperada'), false);
  assert.equal(nodoReaparece('arvore_nobre'), false);
  assert.equal(nodoReaparece('graveto'), false);
  assert.equal(nodoReaparece('pedregulho'), false);
});

function golpesParaDerrubar(tipo: Parameters<typeof avaliarColetaNodo>[0], machado: TipoItemId): number {
  const vida = obterInfoNodoColeta(tipo)!.vidaMaxima;
  const dano = avaliarColetaNodo(tipo, machado).danoAoNodo;
  return Math.ceil(vida / dano);
}

test('árvore comum: 10 golpes com machado de pedra (10 madeiras), 7 com cobre e 5 com ferro', () => {
  assert.equal(golpesParaDerrubar('arvore_temperada', 'machado_pedra'), 10);
  assert.equal(golpesParaDerrubar('arvore_temperada', 'machado_cobre'), 7);
  assert.equal(golpesParaDerrubar('arvore_temperada', 'machado_ferro'), 5);

  const madeira = (m: TipoItemId) =>
    calcularDropsColetaNodo('arvore_temperada', m).find((d) => d.itemId === 'madeira')!.quantidade;
  assert.equal(madeira('machado_pedra'), 10);
  assert.equal(madeira('machado_cobre'), 13);
  assert.equal(madeira('machado_ferro'), 18);
});

test('árvore nobre: 10 golpes com cobre e 7 com ferro, com bom rendimento de madeira nobre', () => {
  assert.equal(golpesParaDerrubar('arvore_nobre', 'machado_cobre'), 10);
  assert.equal(golpesParaDerrubar('arvore_nobre', 'machado_ferro'), 7);
  const nobre = (m: TipoItemId) =>
    calcularDropsColetaNodo('arvore_nobre', m).find((d) => d.itemId === 'madeira_nobre')!.quantidade;
  assert.equal(nobre('machado_cobre'), 10);
  assert.equal(nobre('machado_ferro'), 14);
});

test('machado de pedra aguenta várias árvores completas (10 golpes cada)', () => {
  assert.ok((CATALOGO_ITENS.machado_pedra.durabilidadeMax ?? 0) >= 80);
});

test('rocha grande e veios: 10 golpes com pedra (10 pedras), 7 com cobre (13 pedras) e 5 com ferro (18 pedras)', () => {
  assert.equal(golpesParaDerrubar('rocha_grande', 'martelo_pedra'), 10);
  assert.equal(golpesParaDerrubar('rocha_grande', 'picareta_cobre'), 7);
  assert.equal(golpesParaDerrubar('rocha_grande', 'picareta_ferro'), 5);

  const pedra = (m: TipoItemId) =>
    calcularDropsColetaNodo('rocha_grande', m).find((d) => d.itemId === 'pedra')!.quantidade;
  assert.equal(pedra('martelo_pedra'), 10);
  assert.equal(pedra('picareta_cobre'), 13);
  assert.equal(pedra('picareta_ferro'), 18);

  assert.ok((CATALOGO_ITENS.martelo_pedra.durabilidadeMax ?? 0) >= 100);
});

test('veios de prata e ouro exigem Tier 2+ e dropam pedra + minério de prata/ouro', () => {
  assert.equal(avaliarColetaNodo('veio_prata', 'martelo_pedra').permitido, false);
  assert.equal(avaliarColetaNodo('veio_ouro', 'martelo_pedra').permitido, false);
  assert.equal(golpesParaDerrubar('veio_prata', 'picareta_cobre'), 10);
  assert.equal(golpesParaDerrubar('veio_ouro', 'picareta_ferro'), 7);

  const dropsPrata = calcularDropsColetaNodo('veio_prata', 'picareta_cobre');
  assert.ok((dropsPrata.find((d) => d.itemId === 'pedra')?.quantidade ?? 0) >= 10);
  assert.ok((dropsPrata.find((d) => d.itemId === 'minerio_prata')?.quantidade ?? 0) >= 3);

  const dropsOuro = calcularDropsColetaNodo('veio_ouro', 'picareta_ferro');
  assert.ok((dropsOuro.find((d) => d.itemId === 'pedra')?.quantidade ?? 0) >= 10);
  assert.ok((dropsOuro.find((d) => d.itemId === 'minerio_ouro')?.quantidade ?? 0) >= 5);
});

test('distribuição de rochas por bioma gera ouro/prata em montanhas e pontos raros de mineração determinísticos', () => {
  const ouroMontanha = escolherRochaBioma(7, 10, true, 0.05);
  assert.equal(ouroMontanha.tipo, 'veio_ouro');
  const prataMontanha = escolherRochaBioma(7, 10, true, 0.20);
  assert.equal(prataMontanha.tipo, 'veio_prata');

  let clustersEncontrados = 0;
  for (let z = 0; z < 200; z += 4) {
    for (let x = 0; x < 200; x += 4) {
      if (estaEmPontoMineracaoRaro(x, z, 7, 12345)) clustersEncontrados++;
    }
  }
  assert.ok(clustersEncontrados > 0 && clustersEncontrados < 400, 'clusters devem existir e ser raros');
});

test('mesa de artesanato fabrica bolsas maiores que expandem espaços e carga do inventário', () => {
  const recBolsa = RECEITAS_MESA_ARTESANATO.find((r) => r.resultadoId === 'bolsa_couro');
  assert.ok(recBolsa, 'deve existir receita da bolsa de couro na mesa de artesanato');

  let inv = criarEstadoInventarioInicial();
  inv = adicionarItemNaMochila(inv, 'couro', 3).inv;
  const fab = fabricarNaForja(inv, recBolsa!);
  assert.equal(fab.ok, true);

  const slotBolsa = fab.inv.mochila.findIndex((s) => s?.itemId === 'bolsa_couro');
  assert.ok(slotBolsa >= 0);
  const invEquipado = equiparItemDaMochila(fab.inv, slotBolsa);
  const attrs = calcularAtributosJogador(invEquipado, criarEstadoVidaInicial());
  assert.equal(attrs.slotsMax, 15, 'bolsa de couro permite até 15 slots no total');
  assert.equal(invEquipado.mochila.length, 15);
});

test('cinto de equipamentos é fabricado apenas na mesa de artesanato com 10 de couro', () => {
  const recCinto = RECEITAS_MESA_ARTESANATO.find((r) => r.resultadoId === 'cinto_equipamentos');
  assert.ok(recCinto, 'deve existir receita do cinto de equipamentos na mesa de artesanato');
  assert.deepEqual(recCinto!.ingredientes, [{ itemId: 'couro', quantidade: 10 }]);
  assert.equal(RECEITAS_FORJA_COBRE.some((r) => r.resultadoId === 'cinto_equipamentos'), false);
  assert.equal(RECEITAS_FORJA_FERRO.some((r) => r.resultadoId === 'cinto_equipamentos'), false);

  let invInsuficiente = criarEstadoInventarioInicial();
  invInsuficiente = adicionarItemNaMochila(invInsuficiente, 'couro', 9).inv;
  assert.equal(podeFabricarNaForja(invInsuficiente, recCinto!).ok, false);

  let invSuficiente = criarEstadoInventarioInicial();
  invSuficiente = adicionarItemNaMochila(invSuficiente, 'couro', 10).inv;
  const fab = fabricarNaForja(invSuficiente, recCinto!);
  assert.equal(fab.ok, true);
  assert.equal(fab.inv.mochila.some((s) => s?.itemId === 'cinto_equipamentos'), true);
});

test('mesa de artesanato usa fila cronometrada de 2s por fabricação e entrega itens prontos na coleta', () => {
  assert.equal(TEMPO_FABRICACAO_MESA_MS, 2000);
  const recFlechas = RECEITAS_MESA_ARTESANATO.find((r) => r.resultadoId === 'flecha')!;
  const recCinto = RECEITAS_MESA_ARTESANATO.find((r) => r.resultadoId === 'cinto_equipamentos')!;
  let inv = criarEstadoInventarioInicial();
  inv = adicionarItemNaMochila(inv, 'madeira', 4).inv;
  inv = adicionarItemNaMochila(inv, 'couro', 10).inv;

  const mesaInicial: EstadoFilaMesaArtesanato = { filaRestante: 0, progressoMs: 0 };
  const ini = iniciarFilaMesaArtesanato(inv, mesaInicial, recFlechas, 2);
  assert.equal(ini.ok, true);
  assert.equal(ini.mesa.filaRestante, 2);
  assert.equal(ini.inv.mochila.some((s) => s?.itemId === 'madeira'), false);

  // Não permite misturar outra receita enquanto fila está ativa
  const misturar = iniciarFilaMesaArtesanato(ini.inv, ini.mesa, recCinto, 1);
  assert.equal(misturar.ok, false);

  // 1.5s não conclui ainda
  const p1 = avancarFilaMesaArtesanato(ini.mesa, 1500);
  assert.equal(p1.concluiuAlgum, false);
  assert.equal(p1.mesa.filaRestante, 2);
  assert.equal(contarProntosMesaArtesanato(p1.mesa.prontosPorItem), 0);

  // +0.5s conclui a 1ª fabricação (10 flechas)
  const p2 = avancarFilaMesaArtesanato(p1.mesa, 500);
  assert.equal(p2.concluiuAlgum, true);
  assert.equal(p2.mesa.filaRestante, 1);
  assert.equal(p2.mesa.prontosPorItem?.flecha, 10);

  // +2s conclui a 2ª fabricação (total 20 flechas) e zera fila
  const p3 = avancarFilaMesaArtesanato(p2.mesa, 2000);
  assert.equal(p3.mesa.filaRestante, 0);
  assert.equal(p3.mesa.progressoMs, 0);
  assert.equal(contarProntosMesaArtesanato(p3.mesa.prontosPorItem), 20);

  const col = coletarProntosMesaArtesanato(ini.inv, p3.mesa);
  assert.equal(col.coletadoTotal, 20);
  assert.equal(contarProntosMesaArtesanato(col.mesa.prontosPorItem), 0);
  assert.equal(col.inv.mochila.find((s) => s?.itemId === 'flecha')?.quantidade, 20);
});


test('casa pequena de madeira é fabricável na mesa com 40 tábuas, 20 pedras, 3 barras de cobre e 5 cordas', () => {
  const recCasa = RECEITAS_MESA_ARTESANATO.find((r) => r.resultadoId === 'casa_pequena_madeira');
  assert.ok(recCasa, 'receita da casa pequena de madeira deve existir na mesa de artesanato');
  assert.deepEqual(
    recCasa!.ingredientes.map((g) => [g.itemId, g.quantidade]).sort(),
    [
      ['barra_cobre', 3],
      ['corda', 5],
      ['pedra', 20],
      ['tabua_madeira', 40],
    ],
  );
  const zona = criarZonaEstacaoConstrucao('casa_pequena_madeira', 'casa_1', 12, -8, 0);
  assert.equal(zona.tipo, 'circulo');
  assert.equal(zona.id, 'estacao:casa_pequena_madeira:casa_1');
});

test('todas as bancadas, forjas e fornos levam 2s por produção e usam saída de 4 slots para coleta', () => {
  assert.equal(TEMPO_PRODUCAO_ESTACAO_MS, 2000);
  assert.equal(MAX_SLOTS_SAIDA_ESTACAO, 4);
  for (const r of RECEITAS_FORNO_SIMPLES) {
    assert.equal(r.tempoSegundos, 2, `forno simples ${r.id} deve levar 2s`);
  }

  // Testar Forja de Cobre, Forja de Ferro, Bancada Culinária e Forno Profissional
  const recCobre = RECEITAS_FORJA_COBRE.find((r) => r.id === 'cobre_fundir_madeira')!;
  const recFerro = RECEITAS_FORJA_FERRO.find((r) => r.id === 'ferro_fundir_carvao')!;
  const recCulinaria = RECEITAS_BANCADA_CULINARIA[0]!;
  const recFornoProf = RECEITAS_FORNO_TIJOLOS_PROFISSIONAL[0]!;

  for (const rec of [recCobre, recFerro, recCulinaria, recFornoProf]) {
    let inv = criarEstadoInventarioInicial();
    for (const ing of rec.ingredientes) {
      inv = adicionarItemNaMochila(inv, ing.itemId, ing.quantidade * 2).inv;
    }
    const estacaoInicial: EstadoFilaMesaArtesanato = { filaRestante: 0, progressoMs: 0 };
    const ini = iniciarFilaEstacao(inv, estacaoInicial, rec, 2);
    assert.equal(ini.ok, true, `deveria iniciar fila em ${rec.forja}`);
    const av1 = avancarFilaEstacao(ini.estacao, 1999);
    assert.equal(contarProntosEstacao(av1.estacao.prontosPorItem), 0);
    const av2 = avancarFilaEstacao(av1.estacao, 1);
    assert.equal(contarProntosEstacao(av2.estacao.prontosPorItem), rec.resultadoQtd);
    const av3 = avancarFilaEstacao(av2.estacao, 2000);
    assert.equal(av3.estacao.filaRestante, 0);
    assert.equal(contarProntosEstacao(av3.estacao.prontosPorItem), rec.resultadoQtd * 2);

    const lista = obterListaProntosEstacao(av3.estacao.prontosPorItem);
    assert.equal(lista.length, 1);
    assert.equal(lista[0]!.itemId, rec.resultadoId);

    const col = coletarProntosEstacao(ini.inv, av3.estacao);
    assert.equal(col.coletadoTotal, rec.resultadoQtd * 2);
    assert.equal(contarProntosEstacao(col.estacao.prontosPorItem), 0);
  }

  // Bloqueia um 5º tipo distinto na saída até clicar em Pegar
  let invLotado = criarEstadoInventarioInicial();
  invLotado = adicionarItemNaMochila(invLotado, 'madeira', 10).inv;
  const estacaoCom4 = {
    filaRestante: 0,
    progressoMs: 0,
    prontosPorItem: {
      flecha: 10,
      tabua_madeira: 2,
      saco_dormir: 1,
      bau_madeira: 1,
    } as Partial<Record<TipoItemId, number>>,
  };
  const recArco = RECEITAS_MESA_ARTESANATO.find((r) => r.resultadoId === 'arco_simples')!;
  invLotado = adicionarItemNaMochila(invLotado, 'corda', 5).inv;
  const bloq = iniciarFilaEstacao(invLotado, estacaoCom4, recArco, 1);
  assert.equal(bloq.ok, false);
});

test('mel silvestre é raro em árvores comuns, nobres e palmeiras', () => {
  let melComum = 0;
  let nozComum = 0;
  let melNobre = 0;
  let melPalmeira = 0;
  const total = 1000;
  for (let i = 0; i < total; i++) {
    const gx = (i % 50) * 7.3 + 0.4;
    const gz = Math.floor(i / 50) * 9.1 + 0.7;
    const exComum = obterExtrasVisuaisArvore('arvore_temperada', gx, gz);
    if (exComum.includes('mel_silvestre')) melComum++;
    if (exComum.includes('noz')) nozComum++;
    if (obterExtrasVisuaisArvore('arvore_nobre', gx, gz).includes('mel_silvestre')) melNobre++;
    if (obterExtrasVisuaisArvore('palmeira', gx, gz).includes('mel_silvestre')) melPalmeira++;
  }
  assert.ok(melComum > 0 && melComum <= 80, `mel em árvore comum deve ser raro (~4%, atual=${melComum}/1000)`);
  assert.ok(melComum < nozComum, 'mel deve ser bem mais raro que nozes');
  assert.ok(melNobre > 0 && melNobre <= 120, `mel em árvore nobre deve ser raro (~7%, atual=${melNobre}/1000)`);
  assert.ok(melPalmeira <= 50, `mel em palmeira deve ser muito raro (~2%, atual=${melPalmeira}/1000)`);
});
