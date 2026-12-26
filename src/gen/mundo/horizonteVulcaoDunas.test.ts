import assert from 'node:assert/strict';
import test from 'node:test';
import { LISTA_BIOMAS } from '../../dados/biomas';
import { TILES } from '../../dados/tiles';
import { LIMITE_RAMPA, PARAMETROS_PADRAO, TAMANHO_CHUNK } from '../../tipos';
import {
  CORES_MEDIA_TILES_BIOMA,
  COR_HORIZONTE_MAR,
  PLANO_FUNDO_Y,
  corExataHorizontePorAmostra,
  corMediaTilesPorAmostra,
  quadHorizonteCobertoPorChunk,
  triangularQuadHorizonte,
  type VerticeHorizonte,
} from '../../render/horizonteLogica';
import { amostrarBiomaRealMacro, criarContextoGeracaoMundo } from '../geracao';
import { AGUA_FOZ, AGUA_LAGOA, AGUA_LAVA, AGUA_OASIS, AGUA_RIO } from '../rios';
import { hashSeed, hexParaRgb, rgbParaHex } from '../ruido';
import { gerarDadosChunkPuro } from './alturaChunk';
import { avaliarBiomaAncoras } from './biomasIlha';
import { avaliarCampoRio } from './campoRios';
import { avaliarIlhasNoPonto } from './ilhas';

test('malha pré-renderizada de horizonte usa cor exata do bioma e corta pela aresta quando dois biomas dividem o quad', () => {
  // 1. Todas as cores retornadas correspondem exatamente a corMapa de cada bioma (ou cor do mar)
  assert.equal(corExataHorizontePorAmostra(false, 0), COR_HORIZONTE_MAR);
  for (let b = 0; b < LISTA_BIOMAS.length; b++) {
    assert.equal(corExataHorizontePorAmostra(true, b), LISTA_BIOMAS[b].corMapa);
  }

  // 2. Quad dividido diagonalmente (A e D no bioma 3 deserto, B e C no bioma 0 floresta) -> corta pela diagonal A-D
  const a: VerticeHorizonte = { x: 0, y: 10, z: 0, ehTerra: true, bioma: 3 };
  const b: VerticeHorizonte = { x: 16, y: 10, z: 0, ehTerra: true, bioma: 0 };
  const c: VerticeHorizonte = { x: 0, y: 10, z: 16, ehTerra: true, bioma: 0 };
  const d: VerticeHorizonte = { x: 16, y: 10, z: 16, ehTerra: true, bioma: 3 };

  const [t0AD, t1AD] = triangularQuadHorizonte(a, b, c, d);
  assert.deepEqual([t0AD.v0, t0AD.v1, t0AD.v2], [a, c, d]);
  assert.deepEqual([t1AD.v0, t1AD.v1, t1AD.v2], [a, d, b]);
  assert.equal(t0AD.bioma, 3);
  assert.equal(t1AD.bioma, 3);

  // 3. Quad dividido horizontalmente (topo deserto 3, base dunas 24) -> dois triângulos separados pela aresta B-C
  const aH: VerticeHorizonte = { x: 0, y: 8, z: 0, ehTerra: true, bioma: 3 };
  const bH: VerticeHorizonte = { x: 16, y: 8, z: 0, ehTerra: true, bioma: 3 };
  const cH: VerticeHorizonte = { x: 0, y: 8, z: 16, ehTerra: true, bioma: 24 };
  const dH: VerticeHorizonte = { x: 16, y: 8, z: 16, ehTerra: true, bioma: 24 };
  const [t0H, t1H] = triangularQuadHorizonte(aH, bH, cH, dH);
  assert.equal(t0H.bioma, 3);
  assert.equal(t1H.bioma, 24);
  assert.notEqual(corExataHorizontePorAmostra(true, t0H.bioma), corExataHorizontePorAmostra(true, t1H.bioma));

  // 4. Amostragem macro real pelo continente retorna múltiplos biomas não-verdes (sem travar no biomaDominante verde)
  const seed = 'horizonte-cores-reais-1';
  const params = { ...PARAMETROS_PADRAO, seed, biomaInicial: 0 };
  const ctx = criarContextoGeracaoMundo(seed, hashSeed(seed), params);
  const biomasVistos = new Set<number>();
  for (const ancora of ctx.cacheMacro.mundoContinente.continente.ancoras) {
    const am = amostrarBiomaRealMacro(ancora.x, ancora.z, ctx, params);
    if (am.ehTerra) biomasVistos.add(am.biomaDom);
  }
  assert.ok(biomasVistos.size >= 12, `Esperado >= 12 biomas reais no horizonte macro, obtido ${biomasVistos.size}`);
  assert.ok(biomasVistos.has(24) || biomasVistos.has(3), 'Horizonte macro deve exibir biomas áridos amarelos');
  assert.ok(biomasVistos.has(22), 'Horizonte macro deve exibir bioma vulcânico');
});

test('plano de fundo por baixo usa a média exata dos tiles do bioma e horizonte preenche chunks em carregamento sem vão vazio', () => {
  assert.ok(PLANO_FUNDO_Y < -3.8, 'Plano de fundo deve ficar estritamente abaixo do fundo oceânico (-3.80)');
  assert.equal(corMediaTilesPorAmostra(false, 0), COR_HORIZONTE_MAR);
  assert.equal(CORES_MEDIA_TILES_BIOMA.length, LISTA_BIOMAS.length);

  for (let b = 0; b < LISTA_BIOMAS.length; b++) {
    const def = LISTA_BIOMAS[b];
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let sw = 0;
    for (const regra of def.tiles) {
      const t = TILES[regra.id];
      const [r, g, bl] = hexParaRgb(t.cor);
      const w = regra.peso > 0 ? regra.peso : 1;
      sr += r * w;
      sg += g * w;
      sb += bl * w;
      sw += w;
    }
    const esperado = rgbParaHex(Math.round(sr / sw), Math.round(sg / sw), Math.round(sb / sw));
    assert.equal(corMediaTilesPorAmostra(true, b), esperado);
  }

  // Bioma vulcânico (22) e floresta temperada (0) têm média real dos tiles distinta do resumo corMapa
  assert.notEqual(corMediaTilesPorAmostra(true, 22), LISTA_BIOMAS[22].corMapa);
  assert.notEqual(corMediaTilesPorAmostra(true, 0), LISTA_BIOMAS[0].corMapa);

  // Chunks de streaming ainda em carregamento (mesmo perto da câmera) permanecem descobertos pelo chunk real -> horizonte cobre
  assert.equal(quadHorizonteCobertoPorChunk(2, 0, 0, 0, 10, false, false), false);
  assert.equal(quadHorizonteCobertoPorChunk(8, 0, 0, 0, 10, false, false), false);
  // Assim que o chunk fica ATIVO, o horizonte libera o espaço para a malha detalhada
  assert.equal(quadHorizonteCobertoPorChunk(8, 0, 0, 0, 10, false, true), true);
  // Janela inicial dentro da distância de render está coberta; fora da distância volta a ser coberta pelo horizonte
  assert.equal(quadHorizonteCobertoPorChunk(4, 0, 0, 0, 10, true, false), true);
  assert.equal(quadHorizonteCobertoPorChunk(20, 0, 0, 0, 10, true, false), false);
});

test('lago de lava do vulcão fica abaixo da borda da cratera e rios de lava têm margens inclinadas rebaixadas', () => {
  const seed = 'vulcao-cratera-lava-1';
  const params = { ...PARAMETROS_PADRAO, seed, biomaInicial: 0 };
  const ctx = criarContextoGeracaoMundo(seed, hashSeed(seed), params);

  const ancora22Idx = ctx.cacheMacro.mundoContinente.continente.ancoras.findIndex((a) => a.bioma === 22);
  assert.ok(ancora22Idx >= 0, 'Continente deve possuir âncora do bioma 22 (terras_vulcanicas)');
  const vulcao = ctx.cacheMacro.mundoContinente.continente.macicos[ancora22Idx];
  assert.ok(vulcao && vulcao.perfil === 'pico_vulcanico', 'Maciço da âncora 22 deve ser pico_vulcanico');

  const meioX = (vulcao.x0 + vulcao.x1) * 0.5;
  const meioZ = (vulcao.z0 + vulcao.z1) * 0.5;
  const fw = 0.009 * params.escalaRuido;
  let estX = meioX;
  let estZ = meioZ;
  for (let it = 0; it < 2; it++) {
    const dxW = ctx.ctxEnvelope.ruidoWarp.ruidoSigned(estX * fw + 4.3, estZ * fw - 6.1) * 18;
    const dzW = ctx.ctxEnvelope.ruidoWarp.ruidoSigned(estX * fw - 9.7, estZ * fw + 2.8) * 18;
    estX = meioX - dxW;
    estZ = meioZ - dzW;
  }

  const cxCentro = Math.floor(estX / TAMANHO_CHUNK);
  const czCentro = Math.floor(estZ / TAMANHO_CHUNK);

  let minLavaLaje = Infinity;
  let maxLavaLaje = -Infinity;
  let qtdLava = 0;
  let qtdMargensInclinadas = 0;
  let maxRimSecoLaje = -Infinity;
  const DX4 = [1, -1, 0, 0];
  const DZ4 = [0, 0, 1, -1];

  // Varre uma janela 7×7 chunks centrada no vulcão (cobre cratera, borda e rios de lava nas encostas)
  for (let dzC = -3; dzC <= 3; dzC++) {
    for (let dxC = -3; dxC <= 3; dxC++) {
      const dados = gerarDadosChunkPuro(cxCentro + dxC, czCentro + dzC, 1, params, ctx);
      const dim1 = dados.dimHalo1;
      for (let lz = 0; lz < TAMANHO_CHUNK; lz++) {
        const hz = lz + 1;
        for (let lx = 0; lx < TAMANHO_CHUNK; lx++) {
          const hx = lx + 1;
          const i = lz * TAMANHO_CHUNK + lx;
          const ta = dados.tipoAgua[i];
          if (ta === AGUA_LAVA) {
            qtdLava++;
            const al = dados.aguaLajes[i];
            if (al < minLavaLaje) minLavaLaje = al;
            if (al > maxLavaLaje) maxLavaLaje = al;
            assert.ok(
              dados.lajes[i] < al,
              `Leito da lava (${dados.lajes[i]}) deve ficar abaixo da superfície da lava (${al})`,
            );

            // Verifica vizinhos secos: superfície da lava deve estar abaixo dos vizinhos de borda/margem
            // e margens adjacentes inclinadas devem estar a uma distância suave (sem paredão seco súbito desproporcional)
            for (let d = 0; d < 4; d++) {
              const nhi = (hz + DZ4[d]) * dim1 + (hx + DX4[d]);
              if (dados.haloTipoAgua[nhi] === 0) {
                const lSeco = dados.haloLajes[nhi];
                if (lSeco > maxRimSecoLaje) maxRimSecoLaje = lSeco;
                assert.ok(
                  al <= lSeco + 1,
                  `Lava (${al}) não deve ficar elevada acima do terreno seco adjacente (${lSeco})`,
                );
                if (lSeco >= al + 1 && lSeco <= al + LIMITE_RAMPA) {
                  qtdMargensInclinadas++;
                }
              }
            }
          } else if (ta === 0 && dados.bioma[i] === 22) {
            if (dados.lajes[i] > maxRimSecoLaje) maxRimSecoLaje = dados.lajes[i];
          }
        }
      }
    }
  }

  assert.ok(qtdLava >= 12, `Esperado encontrar tiles de lava no vulcão, obtido ${qtdLava}`);
  assert.ok(
    maxLavaLaje < maxRimSecoLaje - 6,
    `Topo máximo da lava (${maxLavaLaje}) deve estar bem abaixo da borda do vulcão (${maxRimSecoLaje})`,
  );
  assert.ok(
    qtdMargensInclinadas >= 8,
    `Esperado margens secas inclinadas encostadas nos rios/lago de lava (obtido ${qtdMargensInclinadas})`,
  );
});

test('rios agora cortam e escavam o bioma Dunas do Deserto (24)', () => {
  const seed = 'rios-dunas-deserto-1';
  const params = { ...PARAMETROS_PADRAO, seed, biomaInicial: 24 };
  const ctx = criarContextoGeracaoMundo(seed, hashSeed(seed), params);

  // 1. Campo de rios direto permite rios em bioma 24 (mas sem afluentes extras de planície)
  let achouRioCampo = false;
  let alvoRioGx = 0;
  let alvoRioGz = 0;

  const ancoraDunas = ctx.cacheMacro.mundoContinente.continente.ancoras.find((a) => a.bioma === 24);
  assert.ok(ancoraDunas, 'Continente deve conter âncora do bioma 24 (dunas_deserto)');

  // Busca em espiral ao redor da região de dunas até achar um rio principal atravessando dunas_deserto
  for (let dz = -240; dz <= 240 && !achouRioCampo; dz += 6) {
    for (let dx = -240; dx <= 240 && !achouRioCampo; dx += 6) {
      const gx = Math.round(ancoraDunas.x + dx);
      const gz = Math.round(ancoraDunas.z + dz);
      const ilhas = ctx.cacheMacro.coletarIlhasNaRegiao(gx - 8, gz - 8, gx + 8, gz + 8);
      const amI = avaliarIlhasNoPonto(ilhas, ctx.ctxIlhas, gx, gz, params.escalaRuido, params.nivelMar);
      if (!amI.ehTerra || !amI.ilhaPrincipal) continue;
      const amB = avaliarBiomaAncoras(
        amI.ilhaPrincipal,
        ctx.ctxBiomas,
        gx,
        gz,
        amI.mascara,
        amI.margemCosta,
        params.temperaturaGlobal,
        params.umidadeGlobal,
      );
      if (amB.bioma !== 24) continue;
      const amRio = avaliarCampoRio(ctx.ctxCampoRios, gx, gz, 10, amI.margemCosta, 24, params.numRios);
      if (amRio.ehRioPrincipal && amRio.influenciaCanal > 0.2) {
        achouRioCampo = true;
        alvoRioGx = gx;
        alvoRioGz = gz;
      }
    }
  }

  assert.equal(achouRioCampo, true, 'Deve existir rio principal cruzando dunas_deserto (bioma 24)');

  // 2. Gera chunks ao redor do ponto encontrado e confirma AGUA_RIO/AGUA_FOZ reais dentro do bioma 24
  const cxBase = Math.floor(alvoRioGx / TAMANHO_CHUNK);
  const czBase = Math.floor(alvoRioGz / TAMANHO_CHUNK);
  let tilesRioEmDunas = 0;
  let tilesLagoOuOasisEmDunas = 0;

  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const dados = gerarDadosChunkPuro(cxBase + dx, czBase + dz, 1, params, ctx);
      for (let i = 0; i < dados.bioma.length; i++) {
        if (dados.bioma[i] !== 24) continue;
        const ta = dados.tipoAgua[i];
        if (ta === AGUA_RIO || ta === AGUA_FOZ) {
          tilesRioEmDunas++;
          assert.ok(
            dados.lajes[i] <= Math.max(0, dados.aguaLajes[i]),
            'Leito do rio nas dunas deve ficar escavado abaixo/igual à superfície da água',
          );
        } else if (ta === AGUA_LAGOA || ta === AGUA_OASIS) {
          tilesLagoOuOasisEmDunas++;
        }
      }
    }
  }

  assert.ok(tilesRioEmDunas > 0, `Esperado tiles de AGUA_RIO/AGUA_FOZ em bioma 24, obtido ${tilesRioEmDunas}`);
  assert.equal(tilesLagoOuOasisEmDunas, 0, 'Dunas do deserto não devem gerar lagoas ou oásis isolados');
});
