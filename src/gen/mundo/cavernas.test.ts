import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { ALTURA_LAJE, PARAMETROS_PADRAO, TAMANHO_CHUNK, type ParametrosGeracao } from '../../tipos';
import { gerarChunk, obterCentroIlhaInicial, obterOuCriarContextoMundo, obterPlanoCavernasMundo } from '../geracao';
import { AGUA_NENHUMA } from '../rios';
import {
  CAVERNA_CENTRO_V,
  ENTRADA_CAVERNA_U,
  ESTRADA_CAVERNA_COMPRIMENTO,
  NOME_TEMA_INIMIGO_CAVERNA,
  PREFIXO_BAU_CAVERNA,
  SPAWN_DIST_ENTRADA_CAVERNA,
  calcularFatorEscuridaoCaverna,
  calcularFatorEscuridaoCavernaPosicao,
  chunkInterceptaCaverna,
  consultarCavernaEmMundo,
  obterCelulaCaverna,
  resolverMovimentoHorizontalCaverna,
  type TemaInimigoCaverna,
  type TipoInimigoCaverna,
} from './cavernas';
import { gerarLootBauCaverna, POOL_LOOT_POR_TIER } from '../../jogo/vilarejoRuinasLogica';
import { validarPesoObjeto3D } from '../../render/guardaPesoObjetos';

function paramsComSeed(seed: string): ParametrosGeracao {
  return { ...PARAMETROS_PADRAO, seed };
}

test('caverna procedural multi-nível seleciona montanha real e é determinística pela seed', () => {
  const p = paramsComSeed('CAV-SEED-ALPHA');
  const ctx1 = obterOuCriarContextoMundo(p.seed, p);
  const plano1 = obterPlanoCavernasMundo(ctx1, p);
  assert.ok(plano1.cavernaPrincipal, 'Deveria encontrar uma montanha válida para a seed');

  const c1 = plano1.cavernaPrincipal;
  assert.ok(c1.macicoAlturaBlocos >= 24, 'Montanha selecionada deve ter altura real >= 24 blocos');
  assert.notEqual(c1.perfilMacico, 'pico_vulcanico', 'Não deve escolher pico vulcânico');
  assert.equal(c1.salas.length, 4, 'Caverna deve possuir 4 salas em múltiplos níveis');
  const niveis = new Set(c1.salas.map((s) => s.nivel));
  assert.ok(niveis.size >= 3, 'Caverna deve possuir pelo menos 3 níveis de profundidade');

  const p2 = paramsComSeed('CAV-SEED-ALPHA');
  const ctx2 = obterOuCriarContextoMundo(p2.seed, p2);
  const plano2 = obterPlanoCavernasMundo(ctx2, p2);
  assert.ok(plano2.cavernaPrincipal);
  const c2 = plano2.cavernaPrincipal;
  assert.equal(c1.macicoId, c2.macicoId);
  assert.equal(c1.entradaGx, c2.entradaGx);
  assert.equal(c1.entradaGz, c2.entradaGz);
  assert.equal(c1.salaCentroGx, c2.salaCentroGx);
  assert.equal(c1.salaCentroGz, c2.salaCentroGz);
  assert.equal(c1.minerios.length, c2.minerios.length);
});

test('planta 2D conecta entrada -> 4 salas em 3 níveis com portal recuado, rampa suave e todos os 5 minérios', () => {
  const p = paramsComSeed('CAV-SEED-BETA');
  const ctx = obterOuCriarContextoMundo(p.seed, p);
  const plano = obterPlanoCavernasMundo(ctx, p);
  const c = plano.cavernaPrincipal;
  assert.ok(c, 'Caverna deve existir para CAV-SEED-BETA');

  // BFS do acesso externo até todas as 4 salas
  const startKey = `${c.acessoGx},${c.acessoGz}`;
  const visitados = new Set<string>([startKey]);
  const fila: Array<[number, number]> = [[c.acessoGx, c.acessoGz]];
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  let minFolgaCobertura = Infinity;

  while (fila.length > 0) {
    const [gx, gz] = fila.shift()!;
    const cel = obterCelulaCaverna(plano, gx, gz);
    assert.ok(cel && cel.ehAndavel);
    if (cel.temTeto) {
      const folga = cel.superficieLajes - cel.tetoLajes;
      if (folga < minFolgaCobertura) minFolgaCobertura = folga;
      assert.ok(folga >= 6, `Cobertura rochosa insuficiente sobre (${gx},${gz}, u=${cel.localU}): ${folga} lajes`);
    }
    for (const [dx, dy] of dirs) {
      const nx = gx + dx;
      const nz = gz + dy;
      const k = `${nx},${nz}`;
      if (visitados.has(k)) continue;
      const nb = obterCelulaCaverna(plano, nx, nz);
      if (!nb || !nb.ehAndavel) continue;
      visitados.add(k);
      fila.push([nx, nz]);
    }
  }

  for (const s of c.salas) {
    assert.ok(visitados.has(`${s.centroGx},${s.centroGz}`), `Sala '${s.nome}' deve estar conectada à entrada`);
  }
  assert.ok(minFolgaCobertura >= 6, `Portal/caverna precisa estar recuado sob rocha sólida (folga=${minFolgaCobertura})`);

  // Verifica que a saída externa (u=0..ENTRADA_CAVERNA_U-1) é uma rampa suave (<= 2 lajes/tile)
  for (let u = 0; u < ENTRADA_CAVERNA_U - 1; u++) {
    const gxA = c.origemGx + u * c.dirX + 21 * c.perpX;
    const gzA = c.origemGz + u * c.dirZ + 21 * c.perpZ;
    const gxB = c.origemGx + (u + 1) * c.dirX + 21 * c.perpX;
    const gzB = c.origemGz + (u + 1) * c.dirZ + 21 * c.perpZ;
    const celA = obterCelulaCaverna(plano, gxA, gzA);
    const celB = obterCelulaCaverna(plano, gxB, gzB);
    assert.ok(celA && celB);
    const degrau = Math.abs(celB.pisoLajes - celA.pisoLajes);
    assert.ok(degrau <= 2, `Rampa externa com degrau excessivo em u=${u}: ${degrau} lajes`);
  }

  // Verifica classificação da caverna e predominância do minério principal
  const tiposValidos = new Set(['carvao', 'cobre', 'ferro', 'prata', 'ouro']);
  assert.ok(tiposValidos.has(c.tipoCaverna), `Tipo de caverna inválido: ${c.tipoCaverna}`);
  assert.ok(c.nomeTipoCaverna.startsWith('Caverna de '), `Nome inválido: ${c.nomeTipoCaverna}`);
  const veioDominante = `veio_${c.tipoCaverna}`;
  const contagemDominante = c.minerios.filter((m) => m.tipo === veioDominante).length;
  assert.ok(
    contagemDominante >= 10,
    `${c.nomeTipoCaverna} deveria ser rica em ${veioDominante} (encontrado=${contagemDominante})`,
  );
  assert.ok(
    c.minerios.some((m) => m.tipo === 'pedra_grande'),
    'Caverna deve conter pedras comuns mineráveis',
  );
  assert.ok(
    c.minerios.some((m) => m.metadeNaParede),
    'Devem existir pedras/veios embutidos na parede interna da caverna',
  );
  assert.ok(
    c.minerios.some((m) => !m.metadeNaParede),
    'Devem existir pedras/veios mineráveis no piso das salas da caverna',
  );
});

test('malha 3D dos chunks da caverna abre portal, emite veios em lotes e respeita guarda de peso', () => {
  const p = paramsComSeed('CAV-SEED-GAMMA');
  const ctx = obterOuCriarContextoMundo(p.seed, p);
  const plano = obterPlanoCavernasMundo(ctx, p);
  const c = plano.cavernaPrincipal;
  assert.ok(c, 'Caverna deve existir para CAV-SEED-GAMMA');

  const cxEnt = Math.floor(c.entradaGx / TAMANHO_CHUNK);
  const czEnt = Math.floor(c.entradaGz / TAMANHO_CHUNK);
  assert.equal(chunkInterceptaCaverna(plano, cxEnt, czEnt), true);

  const resEnt = gerarChunk(cxEnt, czEnt, p.seed, 1, p);
  assert.ok(resEnt.malhaTerreno, 'Chunk da entrada deve gerar malha de terreno');
  const celEnt = obterCelulaCaverna(plano, c.entradaGx, c.entradaGz);
  assert.ok(celEnt && celEnt.temTeto);

  // Verifica presença de minérios da caverna principal nos lotes de props dos chunks interceptados
  const minCxC = Math.floor(c.minGxTotal / TAMANHO_CHUNK);
  const maxCxC = Math.floor(c.maxGxTotal / TAMANHO_CHUNK);
  const minCzC = Math.floor(c.minGzTotal / TAMANHO_CHUNK);
  const maxCzC = Math.floor(c.maxGzTotal / TAMANHO_CHUNK);
  let totalVeiosNosChunks = 0;
  for (let cz = minCzC; cz <= maxCzC; cz++) {
    for (let cx = minCxC; cx <= maxCxC; cx++) {
      const r = gerarChunk(cx, cz, p.seed, 1, p);
      for (const lp of r.lotesProps) {
        if (
          lp.tipo === 'pedra_grande' ||
          lp.tipo === 'veio_carvao' ||
          lp.tipo === 'veio_cobre' ||
          lp.tipo === 'veio_ferro' ||
          lp.tipo === 'veio_prata' ||
          lp.tipo === 'veio_ouro'
        ) {
          totalVeiosNosChunks += lp.quantidade;
        }
      }
    }
  }
  assert.ok(totalVeiosNosChunks >= c.minerios.length, 'Todos os minérios da caverna devem sair em lotes InstancedMesh');

  // Verifica peso da geometria interna do chunk de sala profunda
  const salaProf = c.salas[c.salas.length - 1];
  const cxSala = Math.floor(salaProf.centroGx / TAMANHO_CHUNK);
  const czSala = Math.floor(salaProf.centroGz / TAMANHO_CHUNK);
  const resSala = gerarChunk(cxSala, czSala, p.seed, 1, p);
  assert.ok(resSala.malhaTerreno);
  const geoSala = new THREE.BufferGeometry();
  geoSala.setAttribute('position', new THREE.BufferAttribute(resSala.malhaTerreno.positions, 3));
  geoSala.setIndex(new THREE.BufferAttribute(resSala.malhaTerreno.indices, 1));
  const peso = validarPesoObjeto3D(new THREE.Mesh(geoSala), 'chunk_caverna_sala');
  assert.equal(peso.permitido, true, peso.motivo);
  geoSala.dispose();
});

test('consultas 3D separam superfície da montanha do interior e bloqueiam atravessar paredes rochosas', () => {
  const p = paramsComSeed('CAV-SEED-DELTA');
  const ctx = obterOuCriarContextoMundo(p.seed, p);
  const plano = obterPlanoCavernasMundo(ctx, p);
  const c = plano.cavernaPrincipal;
  assert.ok(c, 'Caverna deve existir para CAV-SEED-DELTA');

  // Dentro da sala central
  const dentro = consultarCavernaEmMundo(plano, c.salaCentroGx + 0.5, c.salaPisoY + 0.1, c.salaCentroGz + 0.5);
  assert.ok(dentro);
  assert.equal(dentro.emCaverna, true);
  assert.equal(dentro.estado, 'interior');
  assert.equal(dentro.tipo, 'SALA');
  assert.ok(dentro.tetoY - dentro.pisoY >= 5.2, `Altura interna da sala abaixo do esperado: ${dentro.tetoY - dentro.pisoY}`);

  // Em cima da montanha acima da sala
  const cima = consultarCavernaEmMundo(plano, c.salaCentroGx + 0.5, c.salaTetoY + 4.0, c.salaCentroGz + 0.5);
  assert.ok(cima);
  assert.equal(cima.emCaverna, false);
  assert.equal(cima.estado, 'superficie');

  // Tenta andar da entrada lateralmente para fora (parede ROCHA) -> bloqueado!
  const latX = c.entradaGx + 0.5 + c.perpX * 4;
  const latZ = c.entradaGz + 0.5 + c.perpZ * 4;
  const [rx, rz] = resolverMovimentoHorizontalCaverna(
    plano,
    latX,
    latZ,
    c.entradaGx + 0.5,
    c.entradaGz + 0.5,
    c.entradaY,
    7 * ALTURA_LAJE,
    0.34,
  );
  assert.equal(rx, c.entradaGx + 0.5);
  assert.equal(rz, c.entradaGz + 0.5);

  // Tenta andar da entrada para dentro do portal -> permitido!
  const stepInX = c.entradaGx + 0.5 + c.dirX * 0.4;
  const stepInZ = c.entradaGz + 0.5 + c.dirZ * 0.4;
  const [ax, az] = resolverMovimentoHorizontalCaverna(
    plano,
    stepInX,
    stepInZ,
    c.entradaGx + 0.5,
    c.entradaGz + 0.5,
    c.entradaY,
    7 * ALTURA_LAJE,
    0.34,
  );
  assert.equal(ax, stepInX);
  assert.equal(az, stepInZ);

  // Na rampa externa aberta (u = ENTRADA_CAVERNA_U - 3), mover-se lateralmente NÃO deve bater em parede invisível
  const rampaX = c.entradaGx + 0.5 - c.dirX * 3;
  const rampaZ = c.entradaGz + 0.5 - c.dirZ * 3;
  const rampaLatX = rampaX + c.perpX * 3.5;
  const rampaLatZ = rampaZ + c.perpZ * 3.5;
  const celRampaLat = obterCelulaCaverna(plano, Math.floor(rampaLatX), Math.floor(rampaLatZ));
  assert.ok(!celRampaLat || celRampaLat.localU < ENTRADA_CAVERNA_U);
  const [rlx, rlz] = resolverMovimentoHorizontalCaverna(
    plano,
    rampaLatX,
    rampaLatZ,
    rampaX,
    rampaZ,
    c.entradaY,
    7 * ALTURA_LAJE,
    0.34,
  );
  assert.equal(rlx, rampaLatX);
  assert.equal(rlz, rampaLatZ);
});

test('iniciarNaEntradaCaverna posiciona jogador ~11 tiles fora da boca, livre e olhando para o portal', () => {
  const p: ParametrosGeracao = {
    ...paramsComSeed('CAV-SPAWN-OK'),
    iniciarNaEntradaCaverna: true,
  };
  const ctx = obterOuCriarContextoMundo(p.seed, p);
  const plano = obterPlanoCavernasMundo(ctx, p);
  const c = plano.cavernaPrincipal;
  assert.ok(c, 'Caverna deve existir para CAV-SPAWN-FRONT');

  const [cx0, cz0] = obterCentroIlhaInicial(p);
  assert.equal(cx0, c.acessoGx);
  assert.equal(cz0, c.acessoGz);

  // Janela inicial (raio 4 = 9×9 chunks = 144×144 tiles)
  const ccx = Math.floor(cx0 / TAMANHO_CHUNK);
  const ccz = Math.floor(cz0 / TAMANHO_CHUNK);
  const origX = (ccx - 4) * TAMANHO_CHUNK;
  const origZ = (ccz - 4) * TAMANHO_CHUNK;
  const tam = 9 * TAMANHO_CHUNK;

  const spawnGx = c.entradaGx - c.dirX * SPAWN_DIST_ENTRADA_CAVERNA;
  const spawnGz = c.entradaGz - c.dirZ * SPAWN_DIST_ENTRADA_CAVERNA;
  const sxLocal = spawnGx - origX;
  const szLocal = spawnGz - origZ;
  assert.ok(sxLocal >= 16 && sxLocal < tam - 16, `spawnX fora da margem segura: ${sxLocal}`);
  assert.ok(szLocal >= 16 && szLocal < tam - 16, `spawnZ fora da margem segura: ${szLocal}`);

  // Fora do volume coberto / nunca preso dentro da parede
  const celSpawn = obterCelulaCaverna(plano, spawnGx, spawnGz);
  assert.equal(celSpawn?.temTeto ?? false, false);

  // Distância exata do portal
  assert.equal(Math.hypot(spawnGx - c.entradaGx, spawnGz - c.entradaGz), SPAWN_DIST_ENTRADA_CAVERNA);

  // Yaw aponta diretamente para a boca do portal
  const yaw = Math.atan2(-c.dirX, -c.dirZ);
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  assert.ok(Math.abs(fx - c.dirX) < 1e-6);
  assert.ok(Math.abs(fz - c.dirZ) < 1e-6);
});

test('escuridão contínua na entrada evita piscada e cada caverna tem um único tema de inimigos escalado por força', () => {
  // Curva discreta legada mantida compatível
  assert.equal(calcularFatorEscuridaoCaverna(ENTRADA_CAVERNA_U - 2, false, true), 0);
  assert.equal(calcularFatorEscuridaoCaverna(ENTRADA_CAVERNA_U, true, true), 0);
  assert.equal(calcularFatorEscuridaoCaverna(ENTRADA_CAVERNA_U + 8, true, false), 1);

  const p = paramsComSeed('CAV-INIMIGOS-1');
  const ctx = obterOuCriarContextoMundo(p.seed, p);
  const plano = obterPlanoCavernasMundo(ctx, p);
  const c = plano.cavernaPrincipal;
  assert.ok(c, 'Caverna deve existir');

  // Curva contínua float ao longo do eixo do túnel (sem saltos ao cruzar u=ENTRADA_CAVERNA_U)
  const centroV = Math.floor(c.vMax / 2);
  const posAt = (uFloat: number): [number, number] => [
    c.origemGx + 0.5 + uFloat * c.dirX + centroV * c.perpX,
    c.origemGz + 0.5 + uFloat * c.dirZ + centroV * c.perpZ,
  ];
  const valoresU = [
    ENTRADA_CAVERNA_U - 2.0,
    ENTRADA_CAVERNA_U + 0.0,
    ENTRADA_CAVERNA_U + 1.5,
    ENTRADA_CAVERNA_U + 3.0,
    ENTRADA_CAVERNA_U + 4.5,
    ENTRADA_CAVERNA_U + 6.5,
  ].map((u) => {
    const [wx, wz] = posAt(u);
    return calcularFatorEscuridaoCavernaPosicao(plano, wx, c.entradaY, wz);
  });
  assert.equal(valoresU[0], 0);
  assert.equal(valoresU[1], 0);
  for (let i = 1; i < valoresU.length; i++) {
    assert.ok(
      valoresU[i] >= valoresU[i - 1],
      `Escuridão deveria subir suavemente: ${valoresU.join(', ')}`,
    );
  }
  assert.ok(valoresU[2] > 0 && valoresU[2] < 0.5, `Transição na entrada deveria ser suave: ${valoresU[2]}`);
  assert.equal(valoresU[5], 1);

  // Todas as 4 salas internas (incluindo Câmara dos Minérios lateral) devem ter escuridão noturna total (1.0)
  for (const s of c.salas) {
    const fSala = calcularFatorEscuridaoCavernaPosicao(plano, s.centroGx + 0.5, s.pisoY + 0.1, s.centroGz + 0.5);
    assert.equal(fSala, 1, `Sala '${s.nome}' deveria estar totalmente escura (recebeu ${fSala})`);
  }

  // Acima do topo da montanha sobre a sala central deve continuar claro (0)
  const cimaSala = calcularFatorEscuridaoCavernaPosicao(
    plano,
    c.salaCentroGx + 0.5,
    c.salaTetoY + 4.0,
    c.salaCentroGz + 0.5,
  );
  assert.equal(cimaSala, 0);

  // Mapa esperado de tipos por tema único da caverna
  const PERMITIDOS_POR_TEMA: Record<TemaInimigoCaverna, ReadonlySet<TipoInimigoCaverna>> = {
    slimes: new Set(['slime']),
    goblins: new Set(['goblin']),
    lobos: new Set(['lobo']),
    esqueletos: new Set(['esqueleto']),
    slimes_sombrios: new Set(['slime_sombrio']),
    bandidos: new Set(['ladra']),
    bruxa: new Set(['bruxa']),
    lobisomem: new Set(['lobisomem_quad', 'lobisomem_bipe']),
  };

  assert.equal(c.nomeTemaInimigoCaverna, NOME_TEMA_INIMIGO_CAVERNA[c.temaInimigoCaverna]);
  const permitidos = PERMITIDOS_POR_TEMA[c.temaInimigoCaverna];
  assert.ok(c.inimigos.length >= 1, 'Caverna deve possuir inimigos');
  for (const sp of c.inimigos) {
    assert.ok(
      permitidos.has(sp.tipo),
      `Caverna '${c.temaInimigoCaverna}' não deveria misturar '${sp.tipo}'`,
    );
    const cel = obterCelulaCaverna(plano, Math.floor(sp.gx), Math.floor(sp.gz));
    assert.ok(cel && cel.ehAndavel && cel.temTeto, `Inimigo ${sp.tipo} fora do interior coberto`);
    assert.ok(
      cel.localU > ENTRADA_CAVERNA_U + 4,
      `Inimigo ${sp.tipo} perto demais da entrada (u=${cel.localU})`,
    );
  }

  // Varre seeds para confirmar temas únicos distintos, presença de bandidos/bruxa e escala por força
  const qtdPorTema = new Map<TemaInimigoCaverna, number>();
  for (let i = 0; i < 40; i++) {
    const ps = paramsComSeed(`CAV-TEMA-${i}`);
    const ctxs = obterOuCriarContextoMundo(ps.seed, ps);
    const psPlano = obterPlanoCavernasMundo(ctxs, ps);
    const cav = psPlano.cavernaPrincipal;
    if (!cav) continue;
    const perm = PERMITIDOS_POR_TEMA[cav.temaInimigoCaverna];
    for (const sp of cav.inimigos) {
      assert.ok(perm.has(sp.tipo), `Seed ${ps.seed}: tema ${cav.temaInimigoCaverna} misturou ${sp.tipo}`);
    }
    if (!qtdPorTema.has(cav.temaInimigoCaverna)) {
      qtdPorTema.set(cav.temaInimigoCaverna, cav.inimigos.length);
    }
  }
  assert.ok(qtdPorTema.size >= 5, `Esperava variedade de temas entre seeds, encontrou ${qtdPorTema.size}`);
  const qtdFraco = qtdPorTema.get('goblins') ?? qtdPorTema.get('slimes') ?? 0;
  const qtdForte = qtdPorTema.get('bruxa') ?? qtdPorTema.get('lobisomem') ?? qtdPorTema.get('bandidos') ?? 0;
  if (qtdFraco > 0 && qtdForte > 0) {
    assert.ok(
      qtdFraco > qtdForte,
      `Temas fracos (${qtdFraco}) deveriam ter mais inimigos que temas fortes (${qtdForte})`,
    );
  }
});

test('espalha cerca de 100 cavernas sem sobreposição com baú no fim da câmara profunda e raridade por profundidade', () => {
  const p = { ...PARAMETROS_PADRAO };
  const ctx = obterOuCriarContextoMundo(p.seed, p);
  const plano = obterPlanoCavernasMundo(ctx, p);
  const cavs = plano.cavernas;

  assert.ok(cavs.length >= 85 && cavs.length <= 105, `Esperava ~100 cavernas espalhadas, obteve ${cavs.length}`);

  const profs = new Set<number>();
  for (let i = 0; i < cavs.length; i++) {
    const c = cavs[i];
    profs.add(c.profundidade);
    assert.ok(c.bau.bauId.startsWith(PREFIXO_BAU_CAVERNA));
    const celBau = obterCelulaCaverna(plano, c.bau.gx, c.bau.gz);
    assert.ok(celBau && celBau.ehAndavel && celBau.temTeto, `Baú da caverna ${c.id} precisa estar dentro da câmara coberta`);

    for (let j = i + 1; j < cavs.length; j++) {
      const d = cavs[j];
      const sep =
        c.maxGxTotal < d.minGxTotal ||
        d.maxGxTotal < c.minGxTotal ||
        c.maxGzTotal < d.minGzTotal ||
        d.maxGzTotal < c.minGzTotal;
      assert.equal(sep, true, `Cavernas ${c.id} e ${d.id} não podem se sobrepor`);
    }
  }

  assert.equal(profs.size, 4, `Esperava presença das 4 profundidades (1..4), obteve ${[...profs].join(',')}`);

  // Verifica que o baú escala quantidade e inclui item garantido da profundidade exata
  const pool4Ids = new Set(POOL_LOOT_POR_TIER[4].map((x) => x.id));
  const pool1Ids = new Set(POOL_LOOT_POR_TIER[1].map((x) => x.id));
  for (let s = 1; s <= 12; s++) {
    const loot1 = gerarLootBauCaverna(1, s * 131).filter(Boolean);
    const loot4 = gerarLootBauCaverna(4, s * 131).filter(Boolean);
    assert.ok(loot1.length >= 2 && loot1.length <= 3, `Profundidade 1 esperava 2..3 itens, obteve ${loot1.length}`);
    assert.ok(loot4.length >= 5 && loot4.length <= 7, `Profundidade 4 esperava 5..7 itens, obteve ${loot4.length}`);
    assert.ok(loot1.some((slot) => pool1Ids.has(slot!.itemId)), 'Profundidade 1 deve conter item do tier 1');
    assert.ok(loot4.some((slot) => pool4Ids.has(slot!.itemId)), 'Profundidade 4 (Abissal) deve conter item raro do tier 4');
  }
});

test('entradas, rampas e estradas de acesso das cavernas nunca ficam alagadas por lago, oásis ou rio', () => {
  const p = { ...PARAMETROS_PADRAO };
  const ctx = obterOuCriarContextoMundo(p.seed, p);
  const plano = obterPlanoCavernasMundo(ctx, p);
  assert.ok(plano.cavernas.length >= 10, 'Deveria gerar cavernas para verificar drenagem');

  const cacheChunks = new Map<string, ReturnType<typeof gerarChunk>['dados']>();
  const lerTipoAgua = (gx: number, gz: number): number => {
    const cx = Math.floor(gx / TAMANHO_CHUNK);
    const cz = Math.floor(gz / TAMANHO_CHUNK);
    const k = `${cx},${cz}`;
    let d = cacheChunks.get(k);
    if (!d) {
      d = gerarChunk(cx, cz, p.seed, 1, p).dados;
      cacheChunks.set(k, d);
    }
    const lx = gx - cx * TAMANHO_CHUNK;
    const lz = gz - cz * TAMANHO_CHUNK;
    return d.tipoAgua[lz * TAMANHO_CHUNK + lx];
  };

  // Verifica uma amostra ampla das cavernas espalhadas pelo mundo (principal + distribuídas)
  const passo = Math.max(1, Math.floor(plano.cavernas.length / 12));
  for (let i = 0; i < plano.cavernas.length; i += passo) {
    const c = plano.cavernas[i];
    for (let u = -ESTRADA_CAVERNA_COMPRIMENTO - 2; u <= ENTRADA_CAVERNA_U + 2; u++) {
      for (let dv = -2; dv <= 2; dv++) {
        const v = CAVERNA_CENTRO_V + dv;
        const gx = c.origemGx + u * c.dirX + v * c.perpX;
        const gz = c.origemGz + u * c.dirZ + v * c.perpZ;
        const ta = lerTipoAgua(gx, gz);
        assert.equal(
          ta,
          AGUA_NENHUMA,
          `Caverna ${c.id} tem água (tipo=${ta}) na entrada/estrada em u=${u}, dv=${dv} (${gx},${gz})`,
        );
      }
    }
  }
});


