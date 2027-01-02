import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ARESTAS_HABILIDADES,
  CATALOGO_HABILIDADES,
  LISTA_HABILIDADES,
  calcularBonusHabilidades,
  calcularMultVelocidadeColeta,
  calcularMultiplicadorCustoEnergiaClima,
  calcularXpMonstro,
  comprarHabilidade,
  concederPontoHeroiDaVila,
  concederXpHabilidades,
  criarEstadoHabilidadesInicial,
  ehCriaturaNoturna,
  ehMonstroForte,
  estaPotencializada,
  podeComprarHabilidade,
  sanitizarEstadoHabilidades,
  xpParaProximoNivel,
  type BonusHabilidades,
  type HabilidadeId,
} from './habilidadesLogica';
import {
  USOS_BASE_ENCANTO_ARMA,
  adicionarItemNaMochila,
  consumirItemAtivo,
  criarEstadoInventarioInicial,
  desgastarArmaAtiva,
  encantarArmaAtivaDaMochila,
  CATALOGO_ITENS,
} from './inventarioLogica';
import {
  RECEITAS_FORJA_FERRO,
  coletarProntosEstacao,
  fabricarNaForja,
} from './recursosForjasLogica';
import {
  avancarPlantacoes,
  criarPlantacoesIniciaisParaVila,
  gerarOfertasLegumesLoja,
} from './plantacaoVilaLogica';
import {
  atualizarPuxadaArco,
  criarEstadoTensaoArco,
  iniciarPuxadaArco,
} from '../render/combateLogica';

test('árvore hexagonal possui centro + 6 anéis (49 nós), grafo simétrico, conectado e sem sobreposição', () => {
  assert.equal(LISTA_HABILIDADES.length, 49);
  assert.ok(ARESTAS_HABILIDADES.length >= 75);

  const contagemPorAnel = [0, 0, 0, 0, 0, 0, 0];
  for (const h of LISTA_HABILIDADES) {
    contagemPorAnel[h.anel]++;
    assert.ok(h.vizinhos.length >= 2, `${h.id} precisa ter vizinhos`);
    for (const v of h.vizinhos) {
      assert.notEqual(v, h.id, `self-loop em ${h.id}`);
      assert.ok(
        CATALOGO_HABILIDADES[v].vizinhos.includes(h.id),
        `aresta não simétrica entre ${h.id} e ${v}`,
      );
    }
  }
  assert.deepEqual(contagemPorAnel, [1, 7, 8, 9, 9, 9, 6]);

  // Conectividade a partir do centro via BFS
  const visitados = new Set<HabilidadeId>(['centro']);
  const fila: HabilidadeId[] = ['centro'];
  while (fila.length > 0) {
    const atual = fila.shift()!;
    for (const v of CATALOGO_HABILIDADES[atual].vizinhos) {
      if (!visitados.has(v)) {
        visitados.add(v);
        fila.push(v);
      }
    }
  }
  assert.equal(visitados.size, LISTA_HABILIDADES.length, 'todos os hexágonos devem ser alcançáveis a partir do centro');

  // Distância mínima entre centros de hexágonos (evita sobreposição visual)
  for (let i = 0; i < LISTA_HABILIDADES.length; i++) {
    for (let j = i + 1; j < LISTA_HABILIDADES.length; j++) {
      const a = LISTA_HABILIDADES[i];
      const b = LISTA_HABILIDADES[j];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      assert.ok(d >= 70, `hexágonos ${a.id} e ${b.id} próximos demais (${d.toFixed(1)}px)`);
    }
  }
});

test('compra exige hexágono adjacente e ponto disponível; cercar o centro potencializa +15% XP', () => {
  let est = criarEstadoHabilidadesInicial();
  assert.equal(est.nivel, 1);
  assert.equal(est.pontos, 1);
  assert.deepEqual(est.desbloqueadas, ['centro']);

  // Não pode comprar Anel 2 ou Anel 5 diretamente
  assert.equal(podeComprarHabilidade(est, 'furia').pode, false);
  assert.equal(podeComprarHabilidade(est, 'mestre_armas').pode, false);

  // Pode comprar Anel 1 (adjacente ao centro)
  const c1 = comprarHabilidade(est, 'golpe_preciso');
  assert.equal(c1.ok, true);
  est = c1.estado;
  assert.equal(est.pontos, 0);
  assert.equal(calcularBonusHabilidades(est).danoCorpoMult, 1.08);
  assert.equal(calcularBonusHabilidades(est).xpMult, 1.05);

  // Sem pontos não compra outro
  assert.equal(comprarHabilidade(est, 'tiro_certo').ok, false);

  // Compra os outros 6 vizinhos do centro para potencializar o centro
  est = { ...est, pontos: 6 };
  for (const id of ['tiro_certo', 'pele_dura', 'vigor', 'folego', 'maos_habeis', 'olho_cacador'] as const) {
    const r = comprarHabilidade(est, id);
    assert.equal(r.ok, true, r.motivo);
    est = r.estado;
  }
  assert.equal(estaPotencializada(est, 'centro'), true);
  assert.equal(calcularBonusHabilidades(est).xpMult, 1.15);
});

test('XP ao matar monstros sobe de nível e concede pontos; Herói da Vila respeita limite diário', () => {
  let est = criarEstadoHabilidadesInicial();
  const xpReq1 = xpParaProximoNivel(1);
  assert.ok(calcularXpMonstro('troll') > calcularXpMonstro('goblin'));
  assert.ok(calcularXpMonstro('goblin') > calcularXpMonstro('coelho'));

  const resXp = concederXpHabilidades(est, xpReq1);
  assert.equal(resXp.subiuNivel, true);
  assert.equal(resXp.estado.nivel, 2);
  assert.equal(resXp.estado.pontos, 2);

  // Testa limite diário de Herói da Vila
  est = { ...resXp.estado, desbloqueadas: ['centro', 'heroi_vila'], diaUltimoPontoHeroi: 0 };
  const p1 = concederPontoHeroiDaVila(est, 3);
  assert.equal(p1.concedeu, true);
  assert.equal(p1.estado.pontos, est.pontos + 1);
  const p2 = concederPontoHeroiDaVila(p1.estado, 3);
  assert.equal(p2.concedeu, false);
  const p3 = concederPontoHeroiDaVila(p2.estado, 4);
  assert.equal(p3.concedeu, true);
});

test('sanitizarEstadoHabilidades protege contra dados inválidos', () => {
  const s = sanitizarEstadoHabilidades({
    nivel: -5,
    xp: NaN,
    pontos: 3.9,
    desbloqueadas: ['invalida', 'golpe_preciso'],
  });
  assert.equal(s.nivel, 1);
  assert.equal(s.xp, 0);
  assert.equal(s.pontos, 3);
  assert.ok(s.desbloqueadas.includes('centro'));
  assert.ok(s.desbloqueadas.includes('golpe_preciso'));
  assert.ok(!s.desbloqueadas.includes('invalida' as HabilidadeId));
});

test('todas as 49 habilidades aplicam efeito base e potencializado em calcularBonusHabilidades', () => {
  const estZero = criarEstadoHabilidadesInicial();
  const base = calcularBonusHabilidades(estZero);

  const casos: Array<{
    id: HabilidadeId;
    campo: keyof BonusHabilidades;
    normal: number | boolean;
    potencializada: number | boolean;
  }> = [
    { id: 'centro', campo: 'xpMult', normal: 1.05, potencializada: 1.15 },
    { id: 'golpe_preciso', campo: 'danoCorpoMult', normal: 1.08, potencializada: 1.16 },
    { id: 'tiro_certo', campo: 'arcoCargaVelMult', normal: 1.3, potencializada: 1.5 },
    { id: 'pele_dura', campo: 'danoRecebidoMult', normal: 0.94, potencializada: 0.88 },
    { id: 'vigor', campo: 'energiaCustoMult', normal: 0.75, potencializada: 0.6 },
    { id: 'folego', campo: 'energiaRegenMult', normal: 1.15, potencializada: 1.3 },
    { id: 'maos_habeis', campo: 'coletaVelMult', normal: 1.1, potencializada: 1.2 },
    { id: 'olho_cacador', campo: 'olhoCacadorAlcanceBonus', normal: 8, potencializada: 16 },
    { id: 'furia', campo: 'furiaBonusPct', normal: 15, potencializada: 28 },
    { id: 'flecha_perfurante', campo: 'flechasExtraPerfuracao', normal: 1, potencializada: 2 },
    { id: 'bloqueio_firme', campo: 'escudoReducaoExtraPct', normal: 20, potencializada: 35 },
    { id: 'resistencia', campo: 'fomeSonoQuedaMult', normal: 0.88, potencializada: 0.76 },
    { id: 'minerador', campo: 'picaretaVelMult', normal: 1.15, potencializada: 1.28 },
    { id: 'lenhador', campo: 'machadoVelMult', normal: 1.15, potencializada: 1.28 },
    { id: 'passo_leve', campo: 'velocidadeForaCombateMult', normal: 1.08, potencializada: 1.15 },
    { id: 'sentido_perigo', campo: 'sentidoPerigoMult', normal: 1.45, potencializada: 2.0 },
    { id: 'chama_interna', campo: 'custoFogoGeloMult', normal: 0.85, potencializada: 0.72 },
    { id: 'cura_rapida', campo: 'curaFeiticoMult', normal: 1.2, potencializada: 1.4 },
    { id: 'raizes_fortes', campo: 'raizesDuracaoMult', normal: 1.3, potencializada: 1.55 },
    { id: 'forjador', campo: 'forjaQualidadeChance', normal: 0.1, potencializada: 0.22 },
    { id: 'cozinheiro', campo: 'comidaRestauraMult', normal: 1.15, potencializada: 1.3 },
    { id: 'pescador', campo: 'pescaRaroMult', normal: 1.2, potencializada: 1.4 },
    { id: 'construtor', campo: 'construcaoVelMult', normal: 1.2, potencializada: 1.35 },
    { id: 'mensageiro', campo: 'mensageiroMoedasMult', normal: 1.25, potencializada: 1.45 },
    { id: 'cacador_noturno', campo: 'danoNoturnoMult', normal: 1.12, potencializada: 1.24 },
    { id: 'tempestade_arcana', campo: 'raioFogoGeloMult', normal: 1.2, potencializada: 1.38 },
    { id: 'guardiao', campo: 'escudoArcanoMult', normal: 1.25, potencializada: 1.45 },
    { id: 'sangue_frio', campo: 'sangueFrioBonusPct', normal: 10, potencializada: 22 },
    { id: 'mestre_forja', campo: 'encantoDuracaoMult', normal: 1.3, potencializada: 1.55 },
    { id: 'colheita_abundante', campo: 'plantacaoVilaMult', normal: 1.2, potencializada: 1.4 },
    { id: 'explorador', campo: 'exploradorMult', normal: 1.3, potencializada: 1.6 },
    { id: 'domador', campo: 'domadorMult', normal: 1.4, potencializada: 2.0 },
    { id: 'lider_vila', campo: 'liderVilaXpMult', normal: 1.3, potencializada: 1.55 },
    { id: 'passo_sombrio', campo: 'passoSombrioCooldownMult', normal: 0.75, potencializada: 0.6 },
    { id: 'mestre_armas', campo: 'danoGlobalMult', normal: 1.1, potencializada: 1.2 },
    { id: 'arcanista', campo: 'custoTodosFeiticosMult', normal: 0.9, potencializada: 0.8 },
    { id: 'inquebravel', campo: 'inquebravelDuracaoSeg', normal: 2, potencializada: 4 },
    { id: 'eficiencia_total', campo: 'coletaVelMult', normal: 1.1, potencializada: 1.22 },
    { id: 'banquete', campo: 'banqueteSonoMult', normal: 1, potencializada: 1.25 },
    { id: 'cartografo', campo: 'cartografoMult', normal: 1.4, potencializada: 1.85 },
    { id: 'heroi_vila', campo: 'heroiVilaXpMult', normal: 1, potencializada: 1.25 },
    { id: 'cacador_chefes', campo: 'danoChefeMult', normal: 1.2, potencializada: 1.35 },
    { id: 'equilibrio', campo: 'equilibrioMinPct', normal: 15, potencializada: 22 },
    { id: 'resistencia_frio', campo: 'frioReducaoPenalidade', normal: 0.5, potencializada: 1 },
    { id: 'resistencia_calor', campo: 'calorReducaoPenalidade', normal: 0.5, potencializada: 1 },
    { id: 'salto_longo', campo: 'saltoDistanciaMult', normal: 1.5, potencializada: 2.0 },
    { id: 'alpinista', campo: 'subirEncostasMult', normal: 1.25, potencializada: 1.5 },
    { id: 'nadador', campo: 'nadoCustoEnergiaMult', normal: 0.7, potencializada: 0.4 },
    { id: 'domador_feras', campo: 'diasParaDomarAnimal', normal: 2, potencializada: 1 },
  ];

  assert.equal(casos.length, LISTA_HABILIDADES.length);

  for (const c of casos) {
    const estNormal = {
      ...estZero,
      desbloqueadas: (c.id === 'centro' ? ['centro'] : ['centro', c.id]) as HabilidadeId[],
    };
    const bNorm = calcularBonusHabilidades(estNormal);
    assert.equal(bNorm[c.campo], c.normal, `efeito normal de ${c.id} (${c.campo})`);

    const estPot = {
      ...estZero,
      desbloqueadas: Array.from(new Set<HabilidadeId>(['centro', c.id, ...CATALOGO_HABILIDADES[c.id].vizinhos])),
    };
    assert.equal(estaPotencializada(estPot, c.id), true, `${c.id} deveria estar potencializada`);
    const bPot = calcularBonusHabilidades(estPot);
    assert.equal(bPot[c.campo], c.potencializada, `efeito potencializado de ${c.id} (${c.campo})`);
  }

  // Confirma que campos extras acoplados (duração fúria, recarga arcanista, olhoCacador, sentidoPerigo, banquete, heroiVilaPontoExtra, inquebravel, equilibrio) também mudam
  const todasDesbloqueadas: HabilidadeId[] = LISTA_HABILIDADES.map((h) => h.id);
  const full = calcularBonusHabilidades({ ...estZero, desbloqueadas: todasDesbloqueadas });
  assert.equal(full.furiaDuracaoSeg, 7);
  assert.equal(full.sangueFrioDuracaoSeg, 12);
  assert.equal(full.flechaPerfurante, true);
  assert.equal(full.olhoCacador, true);
  assert.equal(full.sentidoPerigo, true);
  assert.equal(full.recargaFeiticosMult, 0.8);
  assert.equal(full.banquete, true);
  assert.equal(full.heroiVilaPontoExtra, true);
  assert.equal(full.inquebravel, true);
  assert.equal(full.equilibrio, true);
  assert.ok(full.coletaVelMult > base.coletaVelMult);
});

test('efeitos mecânicos de coleta, combate, forja, encantamento, culinária e plantação funcionam corretamente', () => {
  // Classificação de monstros (Caçador Noturno e Caçador de Chefes)
  assert.equal(ehMonstroForte('troll'), true);
  assert.equal(ehMonstroForte('bruxa'), true);
  assert.equal(ehMonstroForte('coelho'), false);
  assert.equal(ehCriaturaNoturna('esqueleto'), true);
  assert.equal(ehCriaturaNoturna('lobisomem_bipe'), true);
  assert.equal(ehCriaturaNoturna('ovelha'), false);

  // Velocidade de coleta com Mãos Hábeis + Eficiência Total + Minerador + Lenhador
  const bonusColeta = calcularBonusHabilidades({
    ...criarEstadoHabilidadesInicial(),
    desbloqueadas: ['centro', 'maos_habeis', 'minerador', 'lenhador', 'eficiencia_total'],
  });
  const multPicareta = calcularMultVelocidadeColeta(bonusColeta, 'picareta_ferro');
  const multMachado = calcularMultVelocidadeColeta(bonusColeta, 'machado_ferro');
  const multPa = calcularMultVelocidadeColeta(bonusColeta, 'pa_ferro');
  assert.ok(Math.abs(multPicareta - 1.2 * 1.15) < 1e-6);
  assert.ok(Math.abs(multMachado - 1.2 * 1.15) < 1e-6);
  assert.ok(Math.abs(multPa - 1.2) < 1e-6);

  // Forjador: +25% durabilidade máxima em fabricarNaForja e coletarProntosEstacao
  const receitaEquip = RECEITAS_FORJA_FERRO.find(
    (r) => CATALOGO_ITENS[r.resultadoId].categoria === 'equipamento' && CATALOGO_ITENS[r.resultadoId].durabilidadeMax,
  )!;
  assert.ok(receitaEquip, 'precisa de receita de equipamento com durabilidadeMax');
  const durBase = CATALOGO_ITENS[receitaEquip.resultadoId].durabilidadeMax!;
  const resForja = fabricarNaForja(criarEstadoInventarioInicial(), receitaEquip, {
    custoZero: true,
    forjaQualidadeChance: 0.22,
    rng: () => 0.05,
  });
  assert.equal(resForja.ok, true);
  assert.equal(resForja.qualidadeMelhorada, true);
  const slotForjado = resForja.inv.mochila.find((s) => s?.itemId === receitaEquip.resultadoId);
  assert.equal(slotForjado?.durabilidade, Math.round(durBase * 1.25));

  const coletaEst = coletarProntosEstacao(
    criarEstadoInventarioInicial(),
    { filaRestante: 0, progressoMs: 0, prontosPorItem: { [receitaEquip.resultadoId]: 1 } },
    { forjaQualidadeChance: 0.22, rng: () => 0.01 },
  );
  assert.equal(coletaEst.itensQualidadeMelhorada, 1);
  const slotColetado = coletaEst.inv.mochila.find((s) => s?.itemId === receitaEquip.resultadoId);
  assert.equal(slotColetado?.durabilidade, Math.round(durBase * 1.25));

  // Mestre da Forja: encantamento dura mais usos e expira ao zerar
  let invEnc = criarEstadoInventarioInicial();
  invEnc = adicionarItemNaMochila(invEnc, 'espada_ferro', 1).inv;
  invEnc = adicionarItemNaMochila(invEnc, 'encantamento_igneo', 1).inv;
  const idxEspada = invEnc.mochila.findIndex((s) => s?.itemId === 'espada_ferro');
  const armasAB = [...invEnc.armasAB] as typeof invEnc.armasAB;
  const armasABDur = [...invEnc.armasABDur] as typeof invEnc.armasABDur;
  armasAB[0] = 'espada_ferro';
  armasABDur[0] = CATALOGO_ITENS.espada_ferro.durabilidadeMax ?? 120;
  const mochilaSemEspada = invEnc.mochila.slice();
  mochilaSemEspada[idxEspada] = null;
  invEnc = {
    ...invEnc,
    mochila: mochilaSemEspada,
    armasAB,
    armasABDur,
    equipados: { ...invEnc.equipados, arma: 'espada_ferro' },
    durabilidadesEquip: { ...invEnc.durabilidadesEquip, arma: armasABDur[0] },
    armaAtivaIdx: 0,
  };
  const idxEnc = invEnc.mochila.findIndex((s) => s?.itemId === 'encantamento_igneo');
  const resEnc = encantarArmaAtivaDaMochila(invEnc, idxEnc, 1.55);
  assert.equal(resEnc.ok, true);
  const usosEsperados = Math.round(USOS_BASE_ENCANTO_ARMA * 1.55);
  assert.equal(resEnc.inv.encantosArmasUsos?.[0], usosEsperados);
  let invGasto = resEnc.inv;
  for (let i = 0; i < usosEsperados - 1; i++) {
    invGasto = desgastarArmaAtiva(invGasto, 1);
  }
  assert.equal(invGasto.encantosArmas?.[0], 'encantamento_igneo');
  assert.equal(invGasto.encantosArmasUsos?.[0], 1);
  invGasto = desgastarArmaAtiva(invGasto, 1);
  assert.equal(invGasto.encantosArmas?.[0], null);
  assert.equal(invGasto.encantosArmasUsos?.[0], null);

  // Cozinheiro: comida restaura mais fome
  let invComida = { ...criarEstadoInventarioInicial(), fome: 40 };
  invComida = adicionarItemNaMochila(invComida, 'pao', 1).inv;
  const fomeBase = consumirItemAtivo(invComida, 'pao', { multFome: 1 }).inv.fome;
  const fomeCozinheiro = consumirItemAtivo(invComida, 'pao', { multFome: 1.3 }).inv.fome;
  assert.ok(fomeCozinheiro > fomeBase, `esperava ${fomeCozinheiro} > ${fomeBase}`);

  // Colheita Abundante: acelera crescimento e aumenta estoque da loja da vila
  const plantacoes = criarPlantacoesIniciaisParaVila('principal', 'seed_test', 2);
  const normPlant = avancarPlantacoes(plantacoes, 20, 12, 1);
  const bonusPlant = avancarPlantacoes(plantacoes, 20, 12, 1.4);
  assert.equal(normPlant[0].estagio, 0);
  assert.equal(bonusPlant[0].estagio, 1);

  const ofertasNorm = gerarOfertasLegumesLoja(plantacoes, {}, 1);
  const ofertasBonus = gerarOfertasLegumesLoja(plantacoes, {}, 1.4);
  assert.ok(ofertasBonus[0].estoqueMax > ofertasNorm[0].estoqueMax);

  // Penalidade climática de energia (+50% base, metade no nível 1, 0 potencializada ou protegido)
  assert.equal(
    calcularMultiplicadorCustoEnergiaClima({
      clima: 'neutro',
      protegidoFrioItem: false,
      protegidoCalorItem: false,
      frioReducaoPenalidade: 0,
      calorReducaoPenalidade: 0,
    }),
    1,
  );
  assert.equal(
    calcularMultiplicadorCustoEnergiaClima({
      clima: 'frio',
      protegidoFrioItem: false,
      protegidoCalorItem: false,
      frioReducaoPenalidade: 0,
      calorReducaoPenalidade: 0,
    }),
    1.5,
  );
  assert.equal(
    calcularMultiplicadorCustoEnergiaClima({
      clima: 'frio',
      protegidoFrioItem: false,
      protegidoCalorItem: false,
      frioReducaoPenalidade: 0.5,
      calorReducaoPenalidade: 0,
    }),
    1.25,
  );
  assert.equal(
    calcularMultiplicadorCustoEnergiaClima({
      clima: 'frio',
      protegidoFrioItem: false,
      protegidoCalorItem: false,
      frioReducaoPenalidade: 1,
      calorReducaoPenalidade: 0,
    }),
    1,
  );
  assert.equal(
    calcularMultiplicadorCustoEnergiaClima({
      clima: 'calor',
      protegidoFrioItem: false,
      protegidoCalorItem: false,
      frioReducaoPenalidade: 0,
      calorReducaoPenalidade: 0,
    }),
    1.5,
  );
  assert.equal(
    calcularMultiplicadorCustoEnergiaClima({
      clima: 'calor',
      protegidoFrioItem: false,
      protegidoCalorItem: false,
      frioReducaoPenalidade: 0,
      calorReducaoPenalidade: 0.5,
    }),
    1.25,
  );
  assert.equal(
    calcularMultiplicadorCustoEnergiaClima({
      clima: 'calor',
      protegidoFrioItem: false,
      protegidoCalorItem: true,
      frioReducaoPenalidade: 0,
      calorReducaoPenalidade: 0,
    }),
    1,
  );

  // Tiro Certo acelera o carregamento do arco em +30% (1.3x) / +50% (1.5x)
  const iniArco = iniciarPuxadaArco(criarEstadoTensaoArco(), 'arco_simples', true, true);
  const tBase = atualizarPuxadaArco(iniArco, 0.5, 1).tensao - iniArco.tensao;
  const tRapido = atualizarPuxadaArco(iniArco, 0.5, 1.3).tensao - iniArco.tensao;
  assert.ok(Math.abs(tRapido / tBase - 1.3) < 1e-6);
});
