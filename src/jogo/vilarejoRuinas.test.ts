import assert from 'node:assert/strict';
import test from 'node:test';
import {
  gerarLootBauRuina,
  gerarPlanoVilarejoRuinas,
  planejarVilarejosRuinasNoMundo,
  PREFIXO_BAU_RUINA,
  RAIO_CENTRO_LIVRE_RUINAS,
  TOTAL_CASAS_VILAREJO_RUINAS,
  TOTAL_VILAREJOS_RUINAS_MUNDO,
  type TierRuina,
} from './vilarejoRuinasLogica';
import { CATALOGO_ITENS } from './inventarioLogica';
import { CATALOGO_CRIATURAS } from '../render/criaturas/catalogo';
import { PARAMETROS_PADRAO } from '../tipos';
import { VilarejoRuinas3D } from '../render/vilarejoRuinas';
import { validarPesoObjeto3D } from '../render/guardaPesoObjetos';

test('Vilarejo em Ruínas gera 4 casas sem telhado, baú escondido e guardas do tier', () => {
  const plano = gerarPlanoVilarejoRuinas(120, -80, 2.0, 0, {
    ruinasId: 'ruina_teste',
    tier: 3,
    biomaId: 'floresta_temperada',
    seedHash: 12345,
  });
  assert.equal(plano.casas.length, TOTAL_CASAS_VILAREJO_RUINAS);
  assert.equal(plano.casas.length, 4);
  assert.ok(plano.colunas.length >= 4, 'deve ter colunas espalhadas');
  assert.ok(plano.pedras.length >= 12, 'deve ter pedras quebradas espalhadas');

  // Baú escondido em uma das 4 casas
  assert.ok(plano.bau.bauId.startsWith(PREFIXO_BAU_RUINA));
  assert.ok(plano.bau.casaIndice >= 0 && plano.bau.casaIndice < 4);
  const casaBau = plano.casas[plano.bau.casaIndice];
  const distBauCasa = Math.hypot(plano.bau.localX - casaBau.localX, plano.bau.localZ - casaBau.localZ);
  assert.ok(
    distBauCasa <= Math.hypot(casaBau.largura, casaBau.profundidade) * 0.5,
    `baú deve ficar dentro da casa ${plano.bau.casaIndice} (dist=${distBauCasa.toFixed(2)})`,
  );

  // Guardas válidos do catálogo
  assert.ok(plano.guardas.length >= 2 && plano.guardas.length <= 5);
  for (const g of plano.guardas) {
    assert.ok(CATALOGO_CRIATURAS[g.tipo], `tipo de guarda inválido: ${g.tipo}`);
  }

  for (const casa of plano.casas) {
    assert.ok(casa.muretas.length >= 8, 'casa deve ter muretas em segmentos irregulares');
    assert.equal(casa.pilares.length, 4, 'casa deve ter 4 pilares nos cantos');
    assert.ok(casa.pedrasLocais.length > 0, 'casa deve conter pedras quebradas');
    const distMinCanto =
      Math.hypot(casa.localX, casa.localZ) - Math.hypot(casa.largura * 0.5, casa.profundidade * 0.5);
    assert.ok(
      distMinCanto >= RAIO_CENTRO_LIVRE_RUINAS,
      `casa ${casa.indice} próxima demais do centro (${distMinCanto.toFixed(2)})`,
    );
  }

  for (const col of plano.colunas) {
    assert.ok(
      Math.hypot(col.localX, col.localZ) >= RAIO_CENTRO_LIVRE_RUINAS,
      'coluna não deve invadir a área livre central',
    );
  }
  for (const ped of plano.pedras) {
    assert.ok(
      Math.hypot(ped.localX, ped.localZ) >= RAIO_CENTRO_LIVRE_RUINAS,
      'pedra solta não deve invadir a área livre central',
    );
  }
});

test('gerarLootBauRuina gera itens válidos e escala quantidade/raridade conforme tier', () => {
  const contagens: Record<TierRuina, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const tier of [1, 2, 3, 4] as const) {
    for (let s = 1; s <= 10; s++) {
      const slots = gerarLootBauRuina(tier, tier * 1000 + s * 37);
      let preenchidos = 0;
      for (const slot of slots) {
        if (!slot) continue;
        preenchidos++;
        assert.ok(CATALOGO_ITENS[slot.itemId], `item inválido no baú T${tier}: ${slot.itemId}`);
        assert.ok(slot.quantidade >= 1);
      }
      assert.ok(preenchidos >= 3, `baú T${tier} deve ter ao menos 3 itens`);
      contagens[tier] += preenchidos;
    }
  }
  assert.ok(contagens[4] > contagens[1], `T4 (${contagens[4]}) deve render mais itens que T1 (${contagens[1]})`);
});

test('planejarVilarejosRuinasNoMundo espalha ~100 ruínas válidas e respeita pontosEvitar', () => {
  const evitar = [{ x: 0, z: 0, distMin: 120 }];
  const t0 = Date.now();
  const ruinas = planejarVilarejosRuinasNoMundo(PARAMETROS_PADRAO, evitar, TOTAL_VILAREJOS_RUINAS_MUNDO);
  const dtMs = Date.now() - t0;

  assert.ok(ruinas.length >= 80 && ruinas.length <= TOTAL_VILAREJOS_RUINAS_MUNDO, `esperado ~100 ruínas, gerou ${ruinas.length}`);
  assert.ok(dtMs < 15000, `planejamento demorou demais: ${dtMs}ms`);

  const ids = new Set<string>();
  const bauIds = new Set<string>();
  const tiersVistos = new Set<TierRuina>();
  for (const r of ruinas) {
    assert.ok(!ids.has(r.ruinasId), `ruinasId duplicado: ${r.ruinasId}`);
    assert.ok(!bauIds.has(r.bau.bauId), `bauId duplicado: ${r.bau.bauId}`);
    ids.add(r.ruinasId);
    bauIds.add(r.bau.bauId);
    tiersVistos.add(r.tier);
    assert.ok(Math.hypot(r.mundoX, r.mundoZ) >= 120, 'ruína invadiu área evitada');
    assert.equal(r.casas.length, 4);
    assert.ok(r.guardas.length >= 2);
  }
  assert.ok(tiersVistos.size >= 3, 'deve distribuir múltiplos tiers de monstros/recompensas');
});

test('VilarejoRuinas3D usa o baú de madeira padrão articulado, respeita guarda de peso e libera recursos no dispose', () => {
  const plano = gerarPlanoVilarejoRuinas(0, 0, 1.5, 0, {
    ruinasId: 'ruina_mesh',
    tier: 4,
    seedHash: 777,
  });
  const est = new VilarejoRuinas3D(plano, 0, 0, false);

  const peso = validarPesoObjeto3D(est.grupo, 'Vilarejo em Ruínas');
  assert.equal(peso.permitido, true, peso.motivo);
  assert.ok(peso.medida.pecas <= 12, `esperado <= 12 malhas, veio ${peso.medida.pecas}`);
  assert.ok(est.obterCilindrosColisao().length > 20, 'deve registrar colisões para muretas, pilares, colunas e baú');
  assert.ok(est.obterZonasConstrucao('vr_t').length >= 10, 'deve registrar zonas de exclusão');

  const alvosBau = est.obterAlvosBau();
  assert.ok(alvosBau.length >= 6, 'baú padrão deve registrar hitbox e malhas como alvos');
  for (const alvo of alvosBau) {
    assert.equal(alvo.userData.interacao, 'bau_ruina');
    assert.equal(alvo.userData.bauId, plano.bau.bauId);
  }
  assert.equal(est.obterAlvoBau().userData.bauId, plano.bau.bauId);

  const nomes = est.grupo.children.map((c) => c.name);
  assert.ok(!nomes.some((n) => n.includes('telhado')), 'não deve gerar telhados');
  assert.ok(nomes.includes('ruinas_muretas_tijolos'));
  assert.ok(nomes.includes('ruinas_pilares_colunas'));
  assert.ok(nomes.includes('ruinas_pedras'));
  assert.ok(nomes.includes('bau_madeira'));

  const grupoBau = est.grupo.getObjectByName('bau_madeira');
  const tampa = grupoBau?.getObjectByName('bau_tampa');
  assert.ok(tampa, 'baú da ruína deve ter tampa articulada');
  const rotInicial = tampa.rotation.x;
  est.definirBauAberto(true);
  // Longe (>55m) a animação deve pausar
  est.atualizarAnimacao(100, 100);
  assert.equal(tampa.rotation.x, rotInicial);
  // Perto a tampa deve abrir
  est.atualizarAnimacao(0, 0);
  assert.ok(tampa.rotation.x < rotInicial);

  est.dispose();
  assert.equal(est.grupo.children.length, 0);
});
