import assert from 'node:assert/strict';
import test from 'node:test';
import type { TipoProp } from '../tipos';
import {
  DIST_ANIM_VENTO_ARVORE_FIM,
  DIST_ANIM_VENTO_ARVORE_INICIO,
  DIST_ANIM_VENTO_GRAMA_FIM,
  DIST_ANIM_VENTO_GRAMA_INICIO,
  DURACAO_SETTLE_OBJETOS_MS,
  HISTERESE_LOD_OBJETOS_CHUNKS,
  HISTERESE_VIS_OBJETOS_CHUNKS,
  OFFSET_SETTLE_OBJETOS_BLOCOS,
  avaliarModoPropChunk,
  avaliarSombraObjetoComHisterese,
  calcularDistanciasVisibilidadeObjetos,
  calcularOffsetSettleObjeto,
  classificarCategoriaProp,
  ehArvoreSemCopa,
  ehPropElegivelDistante,
  ehTipoArvoreConifera,
} from './visibilidadeObjetosLogica';

const TODOS_TIPOS_PROP: TipoProp[] = [
  'arvore_temperada',
  'arvore_carvalho',
  'pinheiro',
  'pinheiro_neve',
  'betula',
  'arvore_tropical',
  'palmeira',
  'bambu',
  'acacia',
  'baoba',
  'cipreste',
  'arvore_morta',
  'arbusto',
  'arbusto_frutas',
  'cacto',
  'pedra',
  'pedra_grande',
  'mesa_rocha',
  'cristal',
  'cogumelo',
  'junco',
  'tronco',
  'ruina',
  'vitoria_regia',
  'conchas',
  'banco_argila',
  'erva_medicinal',
  'veio_minerio',
  'arvore_nobre',
  'arvore_outonal',
  'arvore_salgueiro',
  'arvore_sombria',
  'arvore_sombria_cipo',
  'arvore_seca',
  'rocha_grande',
  'veio_carvao',
  'veio_cobre',
  'veio_ferro',
  'veio_prata',
  'veio_ouro',
  'arbusto_espinhos',
  'arbusto_amora_azul',
  'arbusto_banana',
  'arbusto_amora_branca',
  'arbusto_amora_dourada',
  'arbusto_espinhos_negra',
  'arbusto_espinhos_cacto',
  'cristal_sombrio',
];

test('classifica todos os 48 TipoProp em categorias independentes', () => {
  assert.equal(TODOS_TIPOS_PROP.length, 48);
  const contagem = {
    arvore: 0,
    rocha_grande: 0,
    arbusto: 0,
    recurso_pequeno: 0,
    grama: 0,
  };
  for (const tipo of TODOS_TIPOS_PROP) {
    const cat = classificarCategoriaProp(tipo);
    contagem[cat]++;
  }
  assert.equal(contagem.arvore, 18);
  assert.equal(contagem.rocha_grande, 13);
  assert.equal(contagem.arbusto, 9);
  assert.equal(contagem.recurso_pequeno, 8);
  assert.equal(contagem.grama, 0);

  assert.equal(classificarCategoriaProp('banco_argila'), 'recurso_pequeno');
  assert.equal(ehPropElegivelDistante('arvore_temperada'), true);
  assert.equal(ehPropElegivelDistante('rocha_grande'), true);
  assert.equal(ehPropElegivelDistante('arbusto'), false);
  assert.equal(ehPropElegivelDistante('pedra'), false);
  assert.equal(ehTipoArvoreConifera('pinheiro'), true);
  assert.equal(ehTipoArvoreConifera('arvore_carvalho'), false);
  assert.equal(ehArvoreSemCopa('arvore_morta'), true);
  assert.equal(ehArvoreSemCopa('arvore_seca'), true);
  assert.equal(ehArvoreSemCopa('betula'), false);
});

test('distâncias independentes respeitam ordem e ampliam alcance de árvores/rochas', () => {
  for (const raio of [6, 10, 15, 18]) {
    const d = calcularDistanciasVisibilidadeObjetos(raio, false);
    assert.ok(d.arvore > d.rocha, `raio=${raio}: arvore <= rocha`);
    assert.ok(d.rocha > d.arbusto, `raio=${raio}: rocha <= arbusto`);
    assert.ok(d.arbusto > d.recursoPequeno, `raio=${raio}: arbusto <= recursoPequeno`);
    assert.ok(d.recursoPequeno > d.grama, `raio=${raio}: recursoPequeno <= grama`);

    assert.ok(d.arvoreSombra <= d.arvoreDetalhe && d.arvoreDetalhe <= d.arvore);
    assert.ok(d.rochaSombra <= d.rochaDetalhe && d.rochaDetalhe <= d.rocha);
    assert.ok(d.arbustoSombra <= d.arbustoDetalhe && d.arbustoDetalhe <= d.arbusto);

    const limiteAntigoProps = Math.max(3, raio * 0.58);
    assert.ok(d.arvore > limiteAntigoProps, `raio=${raio}: arvore deve superar alcance antigo`);
    assert.ok(d.rocha > limiteAntigoProps, `raio=${raio}: rocha deve superar alcance antigo`);
  }

  const d15 = calcularDistanciasVisibilidadeObjetos(15, false);
  assert.ok(d15.arvore >= 14.0, 'arvores devem atingir ~14 chunks (224m) em raio 15');
  assert.ok(d15.rocha >= 12.5, 'rochas grandes devem atingir ~12.5 chunks (200m) em raio 15');
});

test('modo voo mantém árvores e rochas distantes e desliga vegetação rasteira', () => {
  const d = calcularDistanciasVisibilidadeObjetos(15, true);
  assert.ok(d.arvore > 9, 'arvores em voo devem superar teto antigo de 9 chunks');
  assert.ok(d.rocha > 7);
  assert.equal(d.arbusto, 0);
  assert.equal(d.arbustoDetalhe, 0);
  assert.equal(d.arbustoSombra, 0);
  assert.equal(d.grama, 0);
  assert.equal(d.recursoPequeno, 0);
});

test('histerese evita cintilação entre detalhe, proxy distante e oculto', () => {
  const det = 6.5;
  const tot = 14.0;
  // Saindo do modo detalhe próximo ao limite: permanece detalhe até det + histereseLod
  assert.equal(avaliarModoPropChunk(det + 0.4, 'detalhe', det, tot), 'detalhe');
  assert.equal(avaliarModoPropChunk(det + HISTERESE_LOD_OBJETOS_CHUNKS + 0.05, 'detalhe', det, tot), 'distante');
  // Voltando do modo distante próximo ao limite: permanece distante até <= det
  assert.equal(avaliarModoPropChunk(det + 0.4, 'distante', det, tot), 'distante');
  assert.equal(avaliarModoPropChunk(det - 0.05, 'distante', det, tot), 'detalhe');

  // Saindo do modo distante perto do limite máximo
  assert.equal(avaliarModoPropChunk(tot + 0.5, 'distante', det, tot), 'distante');
  assert.equal(avaliarModoPropChunk(tot + HISTERESE_VIS_OBJETOS_CHUNKS + 0.05, 'distante', det, tot), 'oculto');
  // Entrando de oculto: só entra quando <= tot
  assert.equal(avaliarModoPropChunk(tot + 0.2, 'oculto', det, tot), 'oculto');
  assert.equal(avaliarModoPropChunk(tot - 0.1, 'oculto', det, tot), 'distante');

  // Chunks LOD 2/4 sem malha detalhada (detalhe = 0) nunca retornam 'detalhe'
  assert.equal(avaliarModoPropChunk(1.0, 'oculto', 0, tot), 'distante');

  // Sombras com histerese
  assert.equal(avaliarSombraObjetoComHisterese(true, 4.4, 4.2), true);
  assert.equal(avaliarSombraObjetoComHisterese(true, 4.8, 4.2), false);
  assert.equal(avaliarSombraObjetoComHisterese(false, 4.4, 4.2), false);
  assert.equal(avaliarSombraObjetoComHisterese(false, 4.1, 4.2), true);
});

test('constantes de vento e settle vertical são consistentes e finitas', () => {
  assert.ok(DIST_ANIM_VENTO_GRAMA_INICIO < DIST_ANIM_VENTO_GRAMA_FIM);
  assert.ok(DIST_ANIM_VENTO_ARVORE_INICIO < DIST_ANIM_VENTO_ARVORE_FIM);
  assert.ok(DIST_ANIM_VENTO_GRAMA_FIM < DIST_ANIM_VENTO_ARVORE_FIM);

  const y0 = calcularOffsetSettleObjeto(0);
  const yMeio = calcularOffsetSettleObjeto(DURACAO_SETTLE_OBJETOS_MS / 2);
  const yFim = calcularOffsetSettleObjeto(DURACAO_SETTLE_OBJETOS_MS);
  assert.equal(y0, -OFFSET_SETTLE_OBJETOS_BLOCOS);
  assert.ok(y0 < yMeio && yMeio < 0);
  assert.equal(yFim, 0);
});

test('raioPreModeloChunks define troca para modelos simplificados sem cortar visão total', () => {
  const padrao = calcularDistanciasVisibilidadeObjetos(10, false, 6);
  assert.equal(padrao.arvoreDetalhe, 6);
  assert.equal(padrao.rochaDetalhe, 6);
  assert.equal(padrao.arbustoDetalhe, 6);
  assert.ok(padrao.arvore > 9, 'árvores simplificadas devem continuar visíveis até perto de 10 chunks');
  assert.ok(padrao.rocha > 8, 'rochas simplificadas devem continuar visíveis até ~8.4 chunks');
  assert.ok(padrao.arbusto > 7, 'arbustos simplificados devem continuar visíveis até ~7.2 chunks');

  const curto = calcularDistanciasVisibilidadeObjetos(10, false, 2);
  assert.equal(curto.arvoreDetalhe, 2);
  assert.equal(curto.arvore, padrao.arvore, 'reduzir pré-modelo não pode encolher distância total');
  assert.equal(curto.grama, padrao.grama, 'reduzir pré-modelo não pode cortar grama próxima');

  const cheio = calcularDistanciasVisibilidadeObjetos(10, false, 10);
  assert.equal(cheio.arvoreDetalhe, cheio.arvore);
  assert.equal(cheio.rochaDetalhe, cheio.rocha);
  assert.equal(cheio.arbustoDetalhe, cheio.arbusto);
});

