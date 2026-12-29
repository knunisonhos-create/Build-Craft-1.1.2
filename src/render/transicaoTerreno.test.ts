import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ATLAS_CELULA_PX,
  ATLAS_COLUNAS,
  ATLAS_MAX_MIP_CELULA,
  ATLAS_SANGRIA_PX,
  ATLAS_TAMANHO_PX,
  INDICE_TEXTURA_PAREDE,
  LISTA_TILES,
  indiceTile,
  obterUvCelula,
} from '../dados/tiles';
import {
  FAMILIA_AREIA,
  FAMILIA_GRAMA,
  FAMILIA_GRAMA_SECA,
  FAMILIA_GRAMA_SOMBRIA,
  FAMILIA_LAMA,
  FAMILIA_NEVE_GELO,
  FAMILIA_ROCHA,
  FAMILIA_TERRA,
  calcularTransicaoTile,
  familiaTerrenoTile,
  pesoTransicaoLado,
} from './transicaoTerreno';
import { gerarChunk } from '../gen/geracao';
import { PARAMETROS_PADRAO } from '../tipos';

test('classifica famílias de terreno (gelo, grama, areia, terra, rocha, floresta sombria)', () => {
  assert.equal(familiaTerrenoTile(indiceTile('gelo_fino')), FAMILIA_NEVE_GELO);
  assert.equal(familiaTerrenoTile(indiceTile('neve_acumulada')), FAMILIA_NEVE_GELO);
  assert.equal(familiaTerrenoTile(indiceTile('grama_baixa')), FAMILIA_GRAMA);
  assert.equal(familiaTerrenoTile(indiceTile('areia_dourada')), FAMILIA_AREIA);
  assert.equal(familiaTerrenoTile(indiceTile('terra_comum')), FAMILIA_TERRA);
  assert.equal(familiaTerrenoTile(indiceTile('afloramento_rochoso')), FAMILIA_ROCHA);
  for (const id of [
    'bosque_sombrio',
    'floresta_sombria_fechada',
    'floresta_sombria_cipos',
    'arbusto_sombrio',
    'samambaias_negras',
    'clareira_cogumelo_sombrio',
    'musgo_sombrio',
    'terra_negra_sombria',
    'humus_negro',
    'solo_raizes_negras',
    'clareira_arvore_seca',
  ]) {
    assert.equal(familiaTerrenoTile(indiceTile(id)), FAMILIA_GRAMA_SOMBRIA, `${id} deve pertencer a FAMILIA_GRAMA_SOMBRIA`);
  }
  assert.equal(familiaTerrenoTile(indiceTile('lama_sombria')), FAMILIA_LAMA);
});

test('bordas entre terrenos diferentes geram faixa de transição dos dois lados (2 tiles)', () => {
  const gelo = indiceTile('gelo_fino');
  const grama = indiceTile('grama_baixa');
  // tile de gelo com vizinho leste de grama
  const tGelo = calcularTransicaoTile(gelo, [gelo, grama, gelo, gelo]);
  assert.equal(tGelo.lados, 2);
  // tile de grama com vizinho oeste de gelo
  const tGrama = calcularTransicaoTile(grama, [grama, grama, grama, gelo]);
  assert.equal(tGrama.lados, 8);
  // interior sem vizinhos diferentes: sem transição
  assert.equal(calcularTransicaoTile(grama, [grama, indiceTile('grama_alta'), grama, grama]).lados, 0);
  // areia/grama, terra/grama, pedra/grama também fazem transição
  assert.ok(calcularTransicaoTile(indiceTile('areia_dourada'), [grama, -1, -1, -1]).lados !== 0);
  assert.ok(calcularTransicaoTile(indiceTile('terra_comum'), [-1, grama, -1, -1]).lados !== 0);
  assert.ok(calcularTransicaoTile(indiceTile('afloramento_rochoso'), [-1, -1, grama, -1]).lados !== 0);
  // tiles da floresta sombria fazem transição suave com outras gramas, terra clara e grama seca
  const sombrio = indiceTile('bosque_sombrio');
  const gramaAlta = indiceTile('grama_alta');
  const terra = indiceTile('terra_comum');
  const seca = indiceTile('mato_alto_seco');
  assert.equal(familiaTerrenoTile(seca), FAMILIA_GRAMA_SECA);
  for (const idSombrio of [
    'bosque_sombrio',
    'floresta_sombria_fechada',
    'floresta_sombria_cipos',
    'arbusto_sombrio',
    'samambaias_negras',
    'humus_negro',
    'solo_raizes_negras',
    'terra_negra_sombria',
    'clareira_arvore_seca',
  ]) {
    const idx = indiceTile(idSombrio);
    assert.equal(calcularTransicaoTile(idx, [idx, grama, idx, idx]).lados, 2, `${idSombrio} -> grama_baixa`);
    assert.equal(calcularTransicaoTile(grama, [grama, grama, grama, idx]).lados, 8, `grama_baixa -> ${idSombrio}`);
    assert.equal(calcularTransicaoTile(idx, [gramaAlta, idx, idx, idx]).lados, 1, `${idSombrio} -> grama_alta`);
    assert.equal(calcularTransicaoTile(idx, [idx, idx, terra, idx]).lados, 4, `${idSombrio} -> terra_comum`);
    assert.equal(calcularTransicaoTile(idx, [idx, idx, idx, seca]).lados, 8, `${idSombrio} -> mato_alto_seco`);
  }
  // dois tiles internos da floresta sombria permanecem contínuos entre si
  assert.equal(calcularTransicaoTile(sombrio, [sombrio, indiceTile('humus_negro'), sombrio, sombrio]).lados, 0);
  // o peso da mistura é maior junto à borda do vizinho
  assert.ok(pesoTransicaoLado(3, 0.05, 0.5) > pesoTransicaoLado(3, 0.95, 0.5));
});

test('malha de chunk carrega atributos de transição com vértices finitos', () => {
  const res = gerarChunk(4, 4, 'teste-transicao', 1, { ...PARAMETROS_PADRAO, seed: 'teste-transicao' });
  const m = res.malhaTerreno;
  assert.ok(m);
  assert.ok(m!.transTopo && m!.transTopo.length === m!.positions.length / 3);
  assert.ok(m!.transViz && m!.transViz.length === (m!.positions.length / 3) * 16);
  let topo = 0;
  for (const v of m!.transTopo!) if (v > 0.5) topo++;
  assert.ok(topo > 0);
  for (const p of m!.positions) assert.ok(Number.isFinite(p));
});

test('atlas potência de 2 não vaza entre células vizinhas em nenhum mipmap até 1×1', () => {
  const ehPot2 = (n: number) => n > 0 && (n & (n - 1)) === 0;
  assert.equal(ehPot2(ATLAS_COLUNAS), true);
  assert.equal(ehPot2(ATLAS_CELULA_PX), true);
  assert.equal(ehPot2(ATLAS_TAMANHO_PX), true);
  assert.equal(ATLAS_SANGRIA_PX, 0);
  assert.ok(INDICE_TEXTURA_PAREDE < ATLAS_COLUNAS * ATLAS_COLUNAS);

  const totalCelulas = INDICE_TEXTURA_PAREDE + 1;
  const tamanho = ATLAS_TAMANHO_PX;
  const base = new Float32Array(tamanho * tamanho * 3);
  const corCelula = (idx: number): [number, number, number] => [
    ((idx * 73 + 19) % 256),
    ((idx * 137 + 53) % 256),
    ((idx * 199 + 11) % 256),
  ];

  for (let i = 0; i < totalCelulas; i++) {
    const [r, g, b] = corCelula(i);
    const col = i % ATLAS_COLUNAS;
    const lin = (i / ATLAS_COLUNAS) | 0;
    const x0 = col * ATLAS_CELULA_PX;
    const y0 = lin * ATLAS_CELULA_PX;
    for (let y = 0; y < ATLAS_CELULA_PX; y++) {
      for (let x = 0; x < ATLAS_CELULA_PX; x++) {
        const o = ((y0 + y) * tamanho + (x0 + x)) * 3;
        base[o] = r;
        base[o + 1] = g;
        base[o + 2] = b;
      }
    }
  }

  const mips: Array<{ w: number; d: Float32Array }> = [{ w: tamanho, d: base }];
  for (let lvl = 1; lvl <= ATLAS_MAX_MIP_CELULA; lvl++) {
    const prev = mips[lvl - 1];
    const nw = prev.w >> 1;
    const nd = new Float32Array(nw * nw * 3);
    for (let y = 0; y < nw; y++) {
      for (let x = 0; x < nw; x++) {
        const o = (y * nw + x) * 3;
        for (let c = 0; c < 3; c++) {
          nd[o + c] = 0.25 * (
            prev.d[((y * 2) * prev.w + x * 2) * 3 + c] +
            prev.d[((y * 2) * prev.w + x * 2 + 1) * 3 + c] +
            prev.d[((y * 2 + 1) * prev.w + x * 2) * 3 + c] +
            prev.d[((y * 2 + 1) * prev.w + x * 2 + 1) * 3 + c]
          );
        }
      }
    }
    mips.push({ w: nw, d: nd });
  }

  // Confirma zero diferença em todos os 4 lados + centro de cada tile em todos os níveis 0..ATLAS_MAX_MIP_CELULA
  for (let i = 0; i < totalCelulas; i++) {
    const [u0, v0, u1, v1] = obterUvCelula(i);
    const col = i % ATLAS_COLUNAS;
    const lin = (i / ATLAS_COLUNAS) | 0;
    const passo = 1 / ATLAS_COLUNAS;
    assert.ok(u0 > col * passo && u1 < (col + 1) * passo);
    assert.ok(v0 > 1 - (lin + 1) * passo && v1 < 1 - lin * passo);

    const [er, eg, eb] = corCelula(i);
    const um = (u0 + u1) * 0.5;
    const vm = (v0 + v1) * 0.5;
    const pontos: Array<[number, number]> = [[um, vm], [um, v1], [um, v0], [u0, vm], [u1, vm]];
    for (let lvl = 0; lvl <= ATLAS_MAX_MIP_CELULA; lvl++) {
      const m = mips[lvl];
      for (const [u, v] of pontos) {
        const px = Math.min(m.w - 1, Math.max(0, Math.floor(u * m.w)));
        const py = Math.min(m.w - 1, Math.max(0, Math.floor((1 - v) * m.w)));
        const o = (py * m.w + px) * 3;
        assert.equal(m.d[o], er, `tile ${i} mip ${lvl} R vazou`);
        assert.equal(m.d[o + 1], eg, `tile ${i} mip ${lvl} G vazou`);
        assert.equal(m.d[o + 2], eb, `tile ${i} mip ${lvl} B vazou`);
      }
    }
  }
  assert.ok(LISTA_TILES.length > 0);
});
