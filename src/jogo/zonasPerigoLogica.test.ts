import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MEIO_LADO_ZONA_PERIGO,
  DIST_MAX_PLACA_BORDA,
  DIST_MIN_AMEACA_2_SPAWN,
  LADO_ZONA_PERIGO,
  MEIO_LADO_ZONA_SEGURA_SPAWN,
  TOTAL_ZONAS_AMEACA_1,
  TOTAL_ZONAS_AMEACA_2,
  TOTAL_ZONAS_PERIGO,
  calcularDanoEfetivoCriatura,
  calcularVidaMaximaCriatura,
  criarAmostradorSecoComContexto,
  criarIndiceZonasPerigo,
  direcaoParaZona,
  formatarMensagemPlaca,
  gerarZonasPerigoComRelatorio,
  gerarZonasPerigoNoMundo,
  listarPlacasProximas,
  obterAmeacaNoPonto,
  obterMultiplicadoresAmeaca,
  sortearLootEsqueleto,
} from './zonasPerigoLogica';
import { criarContextoGeracaoMundo } from '../gen/mundo/alturaChunk';
import { executarPlanejamentoEstradasSerializado } from '../gen/mundo/estradas';
import { hashSeed } from '../gen/ruido';
import { PARAMETROS_PADRAO, type EstradaSerializada } from '../tipos';
import { planejarAcampamentosBandidosNoMundo } from './acampamentoBandidosLogica';
import { planejarCidadesNoMundo } from './distribuicaoCidadesMundo';
import { planejarVilasDistribuidasNoMundo } from './distribuicaoVilasMundo';
import { planejarVilarejosRuinasNoMundo } from './vilarejoRuinasLogica';

test('determinismo: mesma semente gera exatamente as mesmas 200 zonas e placas sem sobreposição', () => {
  const params = { ...PARAMETROS_PADRAO, seed: 'teste-zonas-2026' };
  const vilas = [
    { x: 256, z: 256, raio: 45 },
    { x: 1100, z: -900, raio: 45 },
  ];
  const terraSeca = () => true;

  const z1 = gerarZonasPerigoNoMundo({
    parametros: params,
    spawnX: 256,
    spawnZ: 256,
    vilas,
    ehTerraSeca: terraSeca,
  });
  const z2 = gerarZonasPerigoNoMundo({
    parametros: params,
    spawnX: 256,
    spawnZ: 256,
    vilas,
    ehTerraSeca: terraSeca,
  });

  assert.equal(z1.length, TOTAL_ZONAS_PERIGO);
  assert.deepEqual(z1, z2);

  const a1 = z1.filter((z) => z.ameaca === 1).length;
  const a2 = z1.filter((z) => z.ameaca === 2).length;
  assert.equal(a1, TOTAL_ZONAS_AMEACA_1);
  assert.equal(a2, TOTAL_ZONAS_AMEACA_2);

  const safeMinX = 256 - MEIO_LADO_ZONA_SEGURA_SPAWN;
  const safeMaxX = 256 + MEIO_LADO_ZONA_SEGURA_SPAWN;
  const safeMinZ = 256 - MEIO_LADO_ZONA_SEGURA_SPAWN;
  const safeMaxZ = 256 + MEIO_LADO_ZONA_SEGURA_SPAWN;

  const idx = criarIndiceZonasPerigo(z1);
  assert.equal(obterAmeacaNoPonto(idx, 256, 256), 0);

  for (let i = 0; i < z1.length; i++) {
    const a = z1[i];
    assert.equal(a.maxX - a.minX, LADO_ZONA_PERIGO);
    assert.equal(a.maxZ - a.minZ, LADO_ZONA_PERIGO);

    // Não toca área segura 750×750 do início
    const tocaSpawn =
      a.minX <= safeMaxX && a.maxX >= safeMinX && a.minZ <= safeMaxZ && a.maxZ >= safeMinZ;
    assert.equal(tocaSpawn, false, `zona ${a.id} não pode tocar spawn`);

    // Ameaça 2 fica a mais de 1500 blocos do início
    if (a.ameaca === 2) {
      const dx = 256 < a.minX ? a.minX - 256 : 256 > a.maxX ? 256 - a.maxX : 0;
      const dz = 256 < a.minZ ? a.minZ - 256 : 256 > a.maxZ ? 256 - a.maxZ : 0;
      assert.ok(Math.hypot(dx, dz) > DIST_MIN_AMEACA_2_SPAWN, `zona ${a.id} muito perto do spawn`);
    }

    // Não se sobrepõe a nenhuma outra zona
    for (let j = i + 1; j < z1.length; j++) {
      const b = z1[j];
      const overlap =
        a.minX <= b.maxX && a.maxX >= b.minX && a.minZ <= b.maxZ && a.maxZ >= b.minZ;
      assert.equal(overlap, false, `zonas ${a.id} e ${b.id} não podem se sobrepor`);
    }

    // Não toca vila
    for (const v of vilas) {
      const dx = v.x < a.minX ? a.minX - v.x : v.x > a.maxX ? v.x - a.maxX : 0;
      const dz = v.z < a.minZ ? a.minZ - v.z : v.z > a.maxZ ? v.z - a.maxZ : 0;
      assert.ok(Math.hypot(dx, dz) > v.raio, `zona ${a.id} tocou vila`);
    }

    // Placa fora de todas as zonas e a até 20 blocos da borda da própria zona
    assert.equal(obterAmeacaNoPonto(idx, a.placa.mundoX, a.placa.mundoZ), 0);
    const pdx =
      a.placa.mundoX < a.minX
        ? a.minX - a.placa.mundoX
        : a.placa.mundoX > a.maxX
          ? a.placa.mundoX - a.maxX
          : 0;
    const pdz =
      a.placa.mundoZ < a.minZ
        ? a.minZ - a.placa.mundoZ
        : a.placa.mundoZ > a.maxZ
          ? a.placa.mundoZ - a.maxZ
          : 0;
    const distBorda = Math.hypot(pdx, pdz);
    assert.ok(distBorda > 0 && distBorda <= DIST_MAX_PLACA_BORDA, `placa fora do limite: ${distBorda}`);
    assert.equal(obterAmeacaNoPonto(idx, a.centroX, a.centroZ), a.ameaca);

    // Consulta espacial local encontra a placa próxima
    const prox = listarPlacasProximas(idx, a.placa.mundoX, a.placa.mundoZ, 25);
    assert.ok(prox.some((p) => p.id === a.placa.id));
  }
});

test('multiplicadores de ameaça e não acúmulo com cristal sombrio (exemplo do troll 350/13)', () => {
  const m0 = obterMultiplicadoresAmeaca(0);
  const m1 = obterMultiplicadoresAmeaca(1);
  const m2 = obterMultiplicadoresAmeaca(2);

  assert.equal(calcularVidaMaximaCriatura(350, { multVidaZona: m0.multVida }), 350);
  assert.equal(calcularDanoEfetivoCriatura(13, { multDanoZona: m0.multDano }), 13);

  assert.equal(calcularVidaMaximaCriatura(350, { multVidaZona: m1.multVida }), 525);
  assert.equal(calcularDanoEfetivoCriatura(13, { multDanoZona: m1.multDano }), 19.5);

  assert.equal(calcularVidaMaximaCriatura(350, { multVidaZona: m2.multVida }), 700);
  assert.equal(calcularDanoEfetivoCriatura(13, { multDanoZona: m2.multDano }), 26);

  // Não acumula com o cristal sombrio: usa o maior
  assert.equal(
    calcularDanoEfetivoCriatura(13, { multDanoZona: m1.multDano, corrompidoCristal: true }),
    26,
  );
  assert.equal(
    calcularDanoEfetivoCriatura(13, { multDanoZona: m2.multDano, corrompidoCristal: true }),
    26,
  );
  // Criatura fraca corrompida mantém mínimo 12 do cristal mesmo em ameaça 2
  assert.equal(
    calcularDanoEfetivoCriatura(4, { multDanoZona: m2.multDano, corrompidoCristal: true }),
    12,
  );
});

test('direção e mensagem da placa coincidem com convenção do minimapa (-Z = norte, +X = leste)', () => {
  const zona = { centroX: 0, centroZ: 0, minX: -125, maxX: 125, minZ: -125, maxZ: 125 };
  assert.equal(direcaoParaZona(0, 140, zona), 'norte');
  assert.equal(direcaoParaZona(0, -140, zona), 'sul');
  assert.equal(direcaoParaZona(-140, 0, zona), 'leste');
  assert.equal(direcaoParaZona(140, 0, zona), 'oeste');
  assert.equal(formatarMensagemPlaca(1, 'norte'), 'Cuidado, monstros fortes ao norte');
  assert.equal(formatarMensagemPlaca(2, 'oeste'), 'Cuidado, monstros muito fortes ao oeste');
});

test('tabelas de loot dos esqueletos respeitam ids e chance de 5% da pedra da lua na ameaça 2', () => {
  const validosA1 = new Set(['flecha', 'tocha_improvisada', 'carne_crua', 'barra_cobre']);
  const validosA2 = new Set(['barra_ferro', 'armadura_couro', 'fragmento_mapa', 'pedra_lua']);
  let s = 1234567;
  const rng = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 400; i++) {
    const l1 = sortearLootEsqueleto(1, rng);
    assert.ok(validosA1.has(l1.itemId), l1.itemId);
  }
  let pedrasLua = 0;
  const N = 2000;
  for (let i = 0; i < N; i++) {
    const l2 = sortearLootEsqueleto(2, rng);
    assert.ok(validosA2.has(l2.itemId), l2.itemId);
    if (l2.itemId === 'pedra_lua') pedrasLua++;
  }
  const taxa = pedrasLua / N;
  assert.ok(taxa > 0.03 && taxa < 0.075, `taxa pedra_lua inesperada: ${taxa}`);
});

function distPontoSegmento(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  let t = lenSq > 1e-6 ? ((px - ax) * vx + (pz - az) * vz) / lenSq : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

test('Etapa 5: zonas com estradas posicionam placa e esqueleto na margem seca antes da entrada sem obstruir passagem', () => {
  const estradas: EstradaSerializada[] = [
    {
      id: 'e_norte',
      deId: 'v0',
      paraId: 'v1',
      motivo: 'pedido_vila',
      comprimentoTotal: 2600,
      pontes: [],
      pontos: [
        { x: 0, z: -450, laje: 10, ehAgua: false, alturaNatural: 5 },
        { x: 0, z: -1200, laje: 10, ehAgua: false, alturaNatural: 5 },
        { x: 0, z: -2100, laje: 10, ehAgua: false, alturaNatural: 5 },
        { x: 0, z: -3050, laje: 10, ehAgua: false, alturaNatural: 5 },
      ],
    },
    {
      id: 'e_leste',
      deId: 'v0',
      paraId: 'c1',
      motivo: 'pedido_cidade',
      comprimentoTotal: 2600,
      pontes: [],
      pontos: [
        { x: 450, z: 0, laje: 10, ehAgua: false, alturaNatural: 5 },
        { x: 1200, z: 0, laje: 10, ehAgua: false, alturaNatural: 5 },
        { x: 2100, z: 0, laje: 10, ehAgua: false, alturaNatural: 5 },
        { x: 3050, z: 0, laje: 10, ehAgua: false, alturaNatural: 5 },
      ],
    },
  ];

  const rel = gerarZonasPerigoComRelatorio({
    parametros: { ...PARAMETROS_PADRAO, seed: 'estrada-zonas-teste' },
    spawnX: 0,
    spawnZ: 0,
    vilas: [{ x: 0, z: 0, raio: 45 }],
    estradas,
    ehTerraSeca: () => true,
  });

  assert.ok(rel.zonas.length >= 16, `esperado zonas ao longo das estradas, obteve ${rel.zonas.length}`);
  assert.equal(rel.couberamTodas, false);
  assert.ok(rel.aviso, 'quando não couberem 200 zonas deve retornar aviso com total');

  for (const z of rel.zonas) {
    // A zona deve cruzar ou margear a estrada de perto
    let minDistEstradaZona = Infinity;
    let minDistLeitoPlaca = Infinity;
    for (const e of estradas) {
      for (let i = 0; i < e.pontos.length - 1; i++) {
        const a = e.pontos[i];
        const b = e.pontos[i + 1];
        minDistLeitoPlaca = Math.min(minDistLeitoPlaca, distPontoSegmento(z.placa.mundoX, z.placa.mundoZ, a.x, a.z, b.x, b.z));
        // Verifica algum ponto amostral do segmento dentro da zona
        for (let k = 0; k <= 10; k++) {
          const sx = a.x + ((b.x - a.x) * k) / 10;
          const sz = a.z + ((b.z - a.z) * k) / 10;
          const dx = sx < z.minX ? z.minX - sx : sx > z.maxX ? sx - z.maxX : 0;
          const dz = sz < z.minZ ? z.minZ - sz : sz > z.maxZ ? sz - z.maxZ : 0;
          minDistEstradaZona = Math.min(minDistEstradaZona, Math.hypot(dx, dz));
        }
      }
    }
    assert.equal(minDistEstradaZona, 0, `zona ${z.id} deve encostar/cobrir estrada`);
    assert.ok(
      minDistLeitoPlaca >= 2.2 && minDistLeitoPlaca <= 6.5,
      `placa deve ficar na margem da estrada (dist=${minDistLeitoPlaca.toFixed(2)}) sem bloquear passagem`,
    );
    const dirEsperada = direcaoParaZona(z.placa.mundoX, z.placa.mundoZ, z);
    assert.equal(z.placa.direcao, dirEsperada);
    assert.ok(
      z.minX > -MEIO_LADO_ZONA_PERIGO * 9999 && z.maxX - z.minX === LADO_ZONA_PERIGO,
    );
  }
});

test('Etapa 5: mundo real (seed 12345) posiciona zonas nas estradas e reporta exatamente quantas couberam', () => {
  const params = { ...PARAMETROS_PADRAO, seed: '12345' };
  const seedNum = hashSeed(params.seed);
  const ctx = criarContextoGeracaoMundo(params.seed, seedNum, params);
  const [spawnX, spawnZ] = ctx.cacheMacro.spawnSugerido;

  const vilaPrincipal = {
    vilaId: 'principal',
    nome: 'Vila Inicial',
    mundoX: spawnX + 35,
    mundoZ: spawnZ + 35,
    alturaBase: 5,
    biomaId: 'planicie',
    ehPrincipal: true,
    corMapa: '#b84a32',
  };
  const extras = planejarVilasDistribuidasNoMundo(
    params,
    vilaPrincipal.mundoX,
    vilaPrincipal.mundoZ,
    vilaPrincipal.biomaId,
    9,
  );
  const todasVilas = [vilaPrincipal, ...extras];
  const cidades = planejarCidadesNoMundo(params, spawnX, spawnZ, [
    ...todasVilas.map((v) => ({ x: v.mundoX, z: v.mundoZ, distMin: 240 })),
  ]);
  const evitarBase = [
    { x: spawnX, z: spawnZ },
    ...todasVilas.map((v) => ({ x: v.mundoX, z: v.mundoZ })),
    ...cidades.map((c) => ({ x: c.mundoX, z: c.mundoZ })),
  ];
  const acampamentos = planejarAcampamentosBandidosNoMundo(params, evitarBase, { x: spawnX, z: spawnZ });
  const ruinas = planejarVilarejosRuinasNoMundo(params, [
    ...evitarBase.map((p) => ({ x: p.x, z: p.z, distMin: 120 })),
    ...acampamentos.map((a) => ({ x: a.mundoX, z: a.mundoZ, distMin: 80 })),
  ]);

  const plano = executarPlanejamentoEstradasSerializado(
    {
      parametros: params,
      vilas: todasVilas,
      cidades,
      obstaculos: [
        ...acampamentos.map((a) => ({ x: a.mundoX, z: a.mundoZ, raio: 26 })),
        ...ruinas.map((r) => ({ x: r.mundoX, z: r.mundoZ, raio: 32 })),
      ],
    },
    ctx,
  );

  const vilasProt = todasVilas.map((v) => ({ x: v.mundoX, z: v.mundoZ, raio: 45 }));
  const estruturasProt = [
    ...cidades.map((c) => ({ x: c.mundoX, z: c.mundoZ, raio: 45 })),
    ...acampamentos.map((a) => ({ x: a.mundoX, z: a.mundoZ, raio: 28 })),
    ...ruinas.map((r) => ({ x: r.mundoX, z: r.mundoZ, raio: 28 })),
  ];

  const rel = gerarZonasPerigoComRelatorio({
    parametros: params,
    spawnX,
    spawnZ,
    vilas: vilasProt,
    estruturas: estruturasProt,
    estradas: plano.estradas,
    ehTerraSeca: criarAmostradorSecoComContexto(ctx, params),
  });

  console.info(
    `[ZonasPerigo Estradas seed=12345] estradas=${plano.estradas.length} pontes=${plano.pontes.length} comprimento=${Math.round(plano.comprimentoTotal)} tempoEstradas=${plano.tempoCalculoMs}ms colocadas=${rel.totalColocadas}/${rel.metaTotal} (A1=${rel.totalAmeaca1}, A2=${rel.totalAmeaca2}) aviso="${rel.aviso ?? 'ok'}"`,
  );

  assert.ok(rel.totalColocadas > 25, `esperado dezenas de zonas nas estradas, obteve ${rel.totalColocadas}`);
  const idx = criarIndiceZonasPerigo(rel.zonas);
  assert.equal(obterAmeacaNoPonto(idx, spawnX, spawnZ), 0);

  for (let i = 0; i < rel.zonas.length; i++) {
    const a = rel.zonas[i];
    assert.equal(obterAmeacaNoPonto(idx, a.placa.mundoX, a.placa.mundoZ), 0);
    for (let j = i + 1; j < rel.zonas.length; j++) {
      const b = rel.zonas[j];
      const overlap = a.minX <= b.maxX && a.maxX >= b.minX && a.minZ <= b.maxZ && a.maxZ >= b.minZ;
      assert.equal(overlap, false);
    }
    if (a.ameaca === 2) {
      const dx = spawnX < a.minX ? a.minX - spawnX : spawnX > a.maxX ? spawnX - a.maxX : 0;
      const dz = spawnZ < a.minZ ? a.minZ - spawnZ : spawnZ > a.maxZ ? spawnZ - a.maxZ : 0;
      assert.ok(Math.hypot(dx, dz) > DIST_MIN_AMEACA_2_SPAWN);
    }
  }
});
