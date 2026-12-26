import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
  CATALOGO_ITENS,
  RECEITAS_FORNO_SIMPLES,
  RECEITAS_MANUAIS,
  SUBABAS_CRIACAO,
  adicionarItemNaMochila,
  classificarReceitaCriacao,
  contarItemNaMochila,
  criarEstadoInventarioInicial,
  fabricarReceitaManual,
  receitasCriacaoDaSubAba,
  type EstadoInventario,
  type SubAbaCriacao,
  type TipoItemId,
} from './inventarioLogica';
import {
  RECEITAS_FORNO_TIJOLOS_PROFISSIONAL,
  RECEITAS_MESA_ARTESANATO,
  fabricarNaForja,
  obterReceitasForja,
} from './recursosForjasLogica';
import { SPRITES_PIXEL_ART, temSpritePixelArt } from '../ui/pixelArtSprites';

function invCom(itens: Array<[TipoItemId, number]>): EstadoInventario {
  let inv = criarEstadoInventarioInicial();
  for (const [id, q] of itens) inv = adicionarItemNaMochila(inv, id, q).inv;
  return inv;
}

test('aba Criação: 3 sub-abas (Equipamentos, Construção, Fabricação), todas não vazias, e toda receita em exatamente uma', () => {
  assert.deepEqual(
    SUBABAS_CRIACAO.map((s) => s.label),
    ['Equipamentos', 'Construção', 'Fabricação'],
  );
  const validas = new Set<SubAbaCriacao>(['equipamentos', 'construcao', 'fabricacao']);
  for (const r of RECEITAS_MANUAIS) {
    assert.ok(validas.has(classificarReceitaCriacao(r)), r.id + ' sem sub-aba válida');
  }
  const soma =
    receitasCriacaoDaSubAba('equipamentos').length +
    receitasCriacaoDaSubAba('construcao').length +
    receitasCriacaoDaSubAba('fabricacao').length;
  assert.equal(soma, RECEITAS_MANUAIS.length, 'alguma receita ficou sem sub-aba ou duplicada');
  for (const s of validas) assert.ok(receitasCriacaoDaSubAba(s).length > 0, s + ' vazia');

  const ids = (s: SubAbaCriacao) => receitasCriacaoDaSubAba(s).map((r) => r.resultadoId);
  for (const id of ['machado_pedra', 'martelo_pedra', 'arco_simples', 'lanca_madeira']) {
    assert.ok(ids('equipamentos').includes(id as TipoItemId), id + ' deveria estar em Equipamentos');
  }
  // Nenhuma picareta nem escudo deve poder ser fabricado manualmente sem bancada/forja
  for (const r of RECEITAS_MANUAIS) {
    assert.ok(!String(r.resultadoId).startsWith('picareta_'), 'picareta não pode existir em RECEITAS_MANUAIS: ' + r.resultadoId);
    assert.ok(!String(r.resultadoId).startsWith('escudo_'), 'escudo não pode existir em RECEITAS_MANUAIS: ' + r.resultadoId);
  }
  // Escudo de madeira apenas na Mesa de Artesanato; cobre apenas na Forja de Cobre; ferro apenas na Forja de Ferro
  assert.ok(RECEITAS_MESA_ARTESANATO.some((r) => r.resultadoId === 'escudo_madeira'));
  assert.ok(!obterReceitasForja('forja_cobre').some((r) => r.resultadoId === 'escudo_madeira'));
  assert.ok(!obterReceitasForja('forja_ferro').some((r) => r.resultadoId === 'escudo_madeira'));

  assert.ok(obterReceitasForja('forja_cobre').some((r) => r.resultadoId === 'escudo_cobre'));
  assert.ok(!RECEITAS_MESA_ARTESANATO.some((r) => r.resultadoId === 'escudo_cobre'));
  assert.ok(!obterReceitasForja('forja_ferro').some((r) => r.resultadoId === 'escudo_cobre'));

  assert.ok(obterReceitasForja('forja_ferro').some((r) => r.resultadoId === 'escudo_ferro'));
  assert.ok(!RECEITAS_MESA_ARTESANATO.some((r) => r.resultadoId === 'escudo_ferro'));
  assert.ok(!obterReceitasForja('forja_cobre').some((r) => r.resultadoId === 'escudo_ferro'));
  assert.ok(ids('construcao').includes('escada_madeira_amarrada'), 'escada_madeira_amarrada deveria estar em Construção');
  // Construção: só itens posicionáveis que NÃO produzem outros itens
  for (const id of ids('construcao')) {
    assert.equal(CATALOGO_ITENS[id].categoria, 'construcao', id + ' em Construção sem ser item de construção');
  }
  for (const id of ['forno_tijolos', 'mesa_artesanato', 'forja_cobre', 'forja_ferro', 'bancada_culinaria', 'forno_tijolos_profissional', 'tigela_madeira', 'odre_couro']) {
    assert.ok(ids('fabricacao').includes(id as TipoItemId), id + ' deveria estar em Fabricação');
  }
});

test('Forno de Tijolos Profissional: existe, custa 10 tijolos de argila + 10 pedras, fica em Fabricação e tem sprite 16x16', () => {
  const def = CATALOGO_ITENS.forno_tijolos_profissional;
  assert.ok(def);
  assert.equal(def.nome, 'Forno de Tijolos Profissional');
  assert.equal(def.categoria, 'construcao');
  assert.equal(temSpritePixelArt('forno_tijolos_profissional'), true);
  const sprite = SPRITES_PIXEL_ART.forno_tijolos_profissional;
  for (const ch of sprite.grid.join('')) {
    if (ch !== '.') assert.ok(sprite.paleta[ch], 'caractere sem cor no sprite: ' + ch);
  }

  const receita = RECEITAS_MANUAIS.find((r) => r.resultadoId === 'forno_tijolos_profissional');
  assert.ok(receita);
  assert.deepEqual(
    receita!.ingredientes.map((g) => [g.itemId, g.quantidade]).sort(),
    [['pedra', 10], ['tijolo_argila', 10]],
  );
  assert.equal(classificarReceitaCriacao(receita!), 'fabricacao');

  const ok = fabricarReceitaManual(invCom([['tijolo_argila', 10], ['pedra', 10]]), receita!);
  assert.equal(ok.ok, true, ok.erro);
  assert.equal(contarItemNaMochila(ok.inv, 'forno_tijolos_profissional'), 1);
  const falta = fabricarReceitaManual(invCom([['tijolo_argila', 9], ['pedra', 10]]), receita!);
  assert.equal(falta.ok, false);
});

test('Forno simples e profissional produzem tijolos de argila, barro e pedra; tábuas de madeira saem na Mesa de Artesanato', () => {
  assert.deepEqual(
    RECEITAS_FORNO_SIMPLES.map((r) => r.resultadoId),
    [
      'tijolo_argila',
      'tijolo_barro',
      'bloco_pedra',
      'frasco_vidro',
      'pao_nozes',
      'torta_veu_sombrio',
      'torta_maca_noz',
      'torta_tres_amoras',
    ],
  );

  const receitas = obterReceitasForja('forno_tijolos_profissional');
  assert.equal(receitas, RECEITAS_FORNO_TIJOLOS_PROFISSIONAL);
  assert.ok(receitas.length >= 4);
  for (const r of receitas) {
    assert.equal(r.forja, 'forno_tijolos_profissional');
    assert.equal(r.requerMartelo, false);
  }
  const tijolos = receitas.find((r) => r.id === 'forno_prof_tijolo_argila')!;
  assert.equal(tijolos.resultadoId, 'tijolo_argila');
  assert.equal(tijolos.resultadoQtd, 2);
  const feito = fabricarNaForja(invCom([['terra_seca', 3], ['madeira', 1]]), tijolos);
  assert.equal(feito.ok, true, feito.erro);
  assert.equal(contarItemNaMochila(feito.inv, 'tijolo_argila'), 2);

  const barro = receitas.find((r) => r.resultadoId === 'tijolo_barro')!;
  const fb = fabricarNaForja(invCom([['terra_seca', 2], ['madeira', 1]]), barro);
  assert.equal(fb.ok, true, fb.erro);
  assert.equal(contarItemNaMochila(fb.inv, 'tijolo_barro'), 2);

  const pedra = receitas.find((r) => r.resultadoId === 'bloco_pedra')!;
  const fp = fabricarNaForja(invCom([['pedra', 3], ['madeira', 1]]), pedra);
  assert.equal(fp.ok, true, fp.erro);
  assert.equal(contarItemNaMochila(fp.inv, 'bloco_pedra'), 2);

  const carvao = receitas.find((r) => r.resultadoId === 'carvao')!;
  const c = fabricarNaForja(invCom([['madeira', 4]]), carvao);
  assert.equal(c.ok, true, c.erro);
  assert.equal(contarItemNaMochila(c.inv, 'carvao'), 2);

  const mesaTabua = RECEITAS_MESA_ARTESANATO.find((r) => r.resultadoId === 'tabua_madeira')!;
  assert.ok(mesaTabua);
  const ft = fabricarNaForja(invCom([['madeira', 2]]), mesaTabua);
  assert.equal(ft.ok, true, ft.erro);
  assert.equal(contarItemNaMochila(ft.inv, 'tabua_madeira'), 2);

  // não aparece em outras estações
  for (const est of ['mesa_artesanato', 'forja_cobre', 'forja_ferro', 'bancada_culinaria'] as const) {
    assert.ok(!obterReceitasForja(est).some((r) => r.forja === 'forno_tijolos_profissional'));
  }
});

function listarFontes(dir: string, out: string[] = []): string[] {
  for (const nome of readdirSync(dir)) {
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) listarFontes(p, out);
    else if (/\.(ts|tsx)$/.test(nome) && !/\.test\.ts$/.test(nome)) out.push(p);
  }
  return out;
}

test('produção, receitas e coleta usam "un."; "kg" fica só para carga/peso', () => {
  const raiz = join(process.cwd(), 'src');
  const kgTexto = /\bkg\b/i;
  const restantes: string[] = [];
  for (const arq of listarFontes(raiz)) {
    const linhas = readFileSync(arq, 'utf8').split('\n');
    linhas.forEach((linha, i) => {
      if (!kgTexto.test(linha)) return;
      // identificadores de código (mkGrabLink, backgroundColor...) não são rótulos
      const semCodigo = linha
        .replace(/background[-A-Za-z]*/gi, '')
        .replace(/mkGrabLink/g, '')
        .replace(/obterTilesChunkGlobal/g, '')
        .replace(/registrarUnlockGestos/g, '')
        .replace(/blockGeometry/g, '');
      if (!kgTexto.test(semCodigo)) return;
      if (/carga|peso/i.test(linha)) return; // peso/carga continua em kg
      restantes.push(arq.replace(raiz, 'src') + ':' + (i + 1) + ' ' + linha.trim());
    });
  }
  assert.deepEqual(restantes, [], 'rótulos "kg" fora de carga/peso');

  const inv = readFileSync(join(raiz, 'ui/MenuInventario.tsx'), 'utf8');
  assert.ok(inv.includes('{ing.quantidade} un. {ingDef.nome}'));
  assert.ok(/cargaAtual\.toFixed\(1\)\} \/ \{atributos\.cargaMax\} kg/.test(inv), 'carga continua em kg');
  const app = readFileSync(join(raiz, 'App.tsx'), 'utf8');
  assert.ok(app.includes("'+1 un. Terra seca'"));
  assert.ok(app.includes("'+1 un. Fibra de grama'"));
  assert.ok(app.includes("'+1 un. Pedra'"));
  const forno = readFileSync(join(raiz, 'ui/MenuForno.tsx'), 'utf8');
  assert.ok(!/kg/i.test(forno.replace(/background[-A-Za-z]*/gi, '')));
});
