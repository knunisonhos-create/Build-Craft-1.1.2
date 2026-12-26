import test from 'node:test';
import assert from 'node:assert/strict';
import { LISTA_BIOMAS } from '../dados/biomas';
import { TILES } from '../dados/tiles';
import { PARAMETROS_PADRAO } from '../tipos';
import {
  BIOMA_FLORESTA_SOMBRIA_ID,
  BIOMA_FLORESTA_SOMBRIA_INDICE,
  MAX_CASAS_NECROMANTE,
  OSSOS_AMALDICOADOS_POR_AJUDANTE,
  planejarCasasNecromanteNoMundo,
  trocarOssosPorAjudanteEsqueleto,
} from './casaNecromanteLogica';
import {
  CATALOGO_ITENS,
  adicionarItemNaMochila,
  contarItemNaMochila,
  criarEstadoInventarioInicial,
  equiparItemDaMochila,
} from './inventarioLogica';
import { obterDropsCriatura } from '../render/combateLogica';
import { temSpritePixelArt } from '../ui/pixelArtSprites';
import { gerarChunk } from '../gen/geracao';
import { TAMANHO_CHUNK } from '../tipos';

test('bioma Floresta Sombria (índice 23) tem terra negra, copa fechada, cipós e árvores secas', () => {
  const florestaSombria = LISTA_BIOMAS.find((b) => b.id === BIOMA_FLORESTA_SOMBRIA_ID);
  assert.ok(florestaSombria, 'Bioma floresta_sombria deve existir em LISTA_BIOMAS');
  assert.equal(florestaSombria.indice, BIOMA_FLORESTA_SOMBRIA_INDICE);

  const tilesCipos = florestaSombria.tiles.find((t) => t.id === 'floresta_sombria_cipos');
  const tilesFechada = florestaSombria.tiles.find((t) => t.id === 'floresta_sombria_fechada');
  const tileSeca = florestaSombria.tiles.find((t) => t.id === 'clareira_arvore_seca');
  const tileTerraNegra = florestaSombria.tiles.find((t) => t.id === 'terra_negra_sombria');

  assert.ok(tilesCipos, 'Deve possuir tile com árvores altas e cipós');
  assert.ok(tilesFechada, 'Deve possuir tile de árvores com copas fechadas');
  assert.ok(tileSeca, 'Deve possuir clareira com árvores secas sem folhas');
  assert.ok(tileTerraNegra, 'Deve possuir chão escuro de terra negra');

  assert.equal(TILES.floresta_sombria_cipos.prop, 'arvore_sombria_cipo');
  assert.equal(TILES.floresta_sombria_fechada.prop, 'arvore_sombria');
  assert.equal(TILES.clareira_arvore_seca.prop, 'arvore_seca');
  assert.equal(TILES.arvore_seca_isolada.prop, 'arvore_seca');

  // Árvores secas também aparecem em outros biomas coerentes (ex.: savana, pantano, deserto, etc.)
  const outrosBiomasComArvoreSeca = LISTA_BIOMAS.filter(
    (b) =>
      b.id !== BIOMA_FLORESTA_SOMBRIA_ID &&
      b.tiles.some((r) => TILES[r.id]?.prop === 'arvore_seca'),
  );
  assert.ok(
    outrosBiomasComArvoreSeca.length >= 4,
    `Esperado >= 4 outros biomas coerentes com árvore seca, veio ${outrosBiomasComArvoreSeca.length}`,
  );
});

test('planejarCasasNecromanteNoMundo gera no máximo 3 casas com 1 garantida na Floresta Sombria', () => {
  const casas = planejarCasasNecromanteNoMundo({ ...PARAMETROS_PADRAO, seed: 'teste-necromante-1' });
  assert.ok(casas.length >= 1 && casas.length <= MAX_CASAS_NECROMANTE);
  assert.equal(MAX_CASAS_NECROMANTE, 3);

  const casaFlorestaSombria = casas.find(
    (c) => c.ehFlorestaSombria && c.biomaIdx === BIOMA_FLORESTA_SOMBRIA_INDICE,
  );
  assert.ok(casaFlorestaSombria, 'Sempre deve haver 1 Casa do Necromante na Floresta Sombria');
});

test('chunks da Floresta Sombria geram props reais de arvore_seca além de arvore_sombria e cipós', () => {
  const p = { ...PARAMETROS_PADRAO, seed: 'teste-necromante-1' };
  const casas = planejarCasasNecromanteNoMundo(p);
  const casa = casas.find((c) => c.ehFlorestaSombria);
  assert.ok(casa);

  const cx0 = Math.floor(casa.mundoX / TAMANHO_CHUNK);
  const cz0 = Math.floor(casa.mundoZ / TAMANHO_CHUNK);
  let qtdSecas = 0;
  let qtdSombrias = 0;
  let qtdCipos = 0;

  for (let dz = -4; dz <= 4; dz++) {
    for (let dx = -4; dx <= 4; dx++) {
      const res = gerarChunk(cx0 + dx, cz0 + dz, p.seed, 1, p);
      for (const lote of res.lotesProps) {
        if (lote.tipo === 'arvore_seca') qtdSecas += lote.quantidade;
        if (lote.tipo === 'arvore_sombria') qtdSombrias += lote.quantidade;
        if (lote.tipo === 'arvore_sombria_cipo') qtdCipos += lote.quantidade;
      }
    }
  }

  assert.ok(qtdSecas >= 10, `Esperado >= 10 árvores secas perto da Floresta Sombria, veio ${qtdSecas}`);
  assert.ok(qtdSombrias >= 20, `Esperado >= 20 árvores sombrias, veio ${qtdSombrias}`);
  assert.ok(qtdCipos >= 8, `Esperado >= 8 árvores com cipós, veio ${qtdCipos}`);
});

test('esqueletos têm chance de dropar osso_amaldicoado e itens têm sprite + slot pet', () => {
  assert.ok(CATALOGO_ITENS.osso_amaldicoado);
  assert.ok(CATALOGO_ITENS.esqueleto_ajudante);
  assert.equal(CATALOGO_ITENS.esqueleto_ajudante.slotEquip, 'pet');
  assert.equal(temSpritePixelArt('osso_amaldicoado'), true);
  assert.equal(temSpritePixelArt('esqueleto_ajudante'), true);

  let dropouOsso = false;
  let naoDropouOsso = false;
  for (let i = 0; i < 40; i++) {
    const r = i / 40;
    const drops = obterDropsCriatura('esqueleto', () => r);
    if (drops.some((d) => d.itemId === 'osso_amaldicoado')) {
      dropouOsso = true;
    } else {
      naoDropouOsso = true;
    }
  }
  assert.equal(dropouOsso, true, 'Esqueleto deve dropar Osso Amaldiçoado em parte das derrotas');
  assert.equal(naoDropouOsso, true, 'Drop do Osso Amaldiçoado deve ser por chance, não garantido 100%');
});

test('trocarOssosPorAjudanteEsqueleto exige 10 ossos amaldiçoados e item equipa como pet', () => {
  let inv = criarEstadoInventarioInicial();
  inv = adicionarItemNaMochila(inv, 'osso_amaldicoado', 9).inv;

  const falha = trocarOssosPorAjudanteEsqueleto(inv);
  assert.equal(falha.ok, false);
  assert.equal(contarItemNaMochila(falha.inv, 'osso_amaldicoado'), 9);
  assert.equal(contarItemNaMochila(falha.inv, 'esqueleto_ajudante'), 0);

  inv = adicionarItemNaMochila(inv, 'osso_amaldicoado', 1).inv;
  assert.equal(OSSOS_AMALDICOADOS_POR_AJUDANTE, 10);

  const sucesso = trocarOssosPorAjudanteEsqueleto(inv);
  assert.equal(sucesso.ok, true);
  assert.equal(contarItemNaMochila(sucesso.inv, 'osso_amaldicoado'), 0);
  assert.equal(contarItemNaMochila(sucesso.inv, 'esqueleto_ajudante'), 1);

  const slotIdx = sucesso.inv.mochila.findIndex((s) => s?.itemId === 'esqueleto_ajudante');
  assert.ok(slotIdx >= 0);
  const invEquipado = equiparItemDaMochila(sucesso.inv, slotIdx);
  assert.equal(invEquipado.equipados.pet, 'esqueleto_ajudante');
});
