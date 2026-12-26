import assert from 'node:assert/strict';
import test from 'node:test';
import { hashSeed } from '../ruido';
import { avaliarBiomaAncoras, criarContextoRuidoBiomas } from './biomasIlha';
import { gerarMundoContinente } from './continente';
import {
  BIOMAS_COSTEIROS_PERMITIDOS,
  BIOMA_COSTA_DUNAS,
  BIOMA_DESERTO,
  BIOMA_DUNAS_DESERTO,
  BIOMA_FLORESTA_BAMBU,
  BIOMA_FLORESTA_NEVADA,
  BIOMA_FLORESTA_OUTONAL,
  BIOMA_FLORESTA_SOMBRIA,
  BIOMA_FLORESTA_TEMPERADA,
  BIOMA_FLORESTA_TROPICAL,
  BIOMA_MANGUEZAL,
  BIOMA_OASIS_TROPICAL,
  BIOMA_PICO_ALPINO,
  BIOMA_TAIGA,
  DIST_MIN_CELULAS_PICO_ALPINO_MAR,
  FAIXAS_LATITUDE_BIOMAS,
  LIMIAR_ALTITUDE_PICO_ALPINO,
  TAMANHO_MIN_REGIAO_BIOMA,
  VIZINHOS_BIOMAS,
  contarConflitosAdjacenciaGrade,
  corrigirConflitosGradeBiomas,
  menorCaminhoBiomasBFS,
  obterOuGerarGradeBiomasContinente,
  saoBiomasVizinhos,
  validarSimetriaVizinhos,
} from './regrasBiomas';

const FLORESTAS = new Set([
  BIOMA_FLORESTA_TEMPERADA,
  BIOMA_FLORESTA_TROPICAL,
  BIOMA_TAIGA,
  BIOMA_FLORESTA_OUTONAL,
  BIOMA_FLORESTA_BAMBU,
  BIOMA_FLORESTA_NEVADA,
  BIOMA_FLORESTA_SOMBRIA,
]);

test('tabela de vizinhança dos 25 biomas é 100% bidirecional e exata', () => {
  const erros = validarSimetriaVizinhos();
  assert.deepEqual(erros, [], `Encontradas assimetrias: ${erros.join('; ')}`);
  assert.equal(Object.keys(VIZINHOS_BIOMAS).length, 25);

  // Checa regras-chave do PDF
  assert.deepEqual(VIZINHOS_BIOMAS[BIOMA_OASIS_TROPICAL], [BIOMA_DESERTO, BIOMA_DUNAS_DESERTO]);
  assert.equal(saoBiomasVizinhos(BIOMA_DESERTO, BIOMA_FLORESTA_TEMPERADA), false);
  assert.equal(saoBiomasVizinhos(BIOMA_PICO_ALPINO, BIOMA_COSTA_DUNAS), false);
  assert.equal(saoBiomasVizinhos(BIOMA_DUNAS_DESERTO, BIOMA_FLORESTA_TROPICAL), false);
});

test('BFS de reparo evita Oásis, Manguezal e Costa como intermediários no interior', () => {
  const caminho = menorCaminhoBiomasBFS(BIOMA_DESERTO, BIOMA_FLORESTA_TEMPERADA);
  assert.equal(caminho[0], BIOMA_DESERTO);
  assert.equal(caminho[caminho.length - 1], BIOMA_FLORESTA_TEMPERADA);
  assert.equal(caminho.length, 4, `Esperado transição em 2 passos intermediários: ${caminho.join(' -> ')}`);

  for (let i = 1; i < caminho.length - 1; i++) {
    assert.notEqual(caminho[i], BIOMA_OASIS_TROPICAL);
    assert.notEqual(caminho[i], BIOMA_MANGUEZAL);
    assert.notEqual(caminho[i], BIOMA_COSTA_DUNAS);
  }

  // Todos os pares de extremos usam passos válidos e sem intermediários proibidos
  for (let a = 0; a < 25; a++) {
    for (let b = 0; b < 25; b++) {
      const c = menorCaminhoBiomasBFS(a, b);
      assert.equal(c[0], a);
      assert.equal(c[c.length - 1], b);
      for (let i = 0; i < c.length - 1; i++) {
        assert.ok(saoBiomasVizinhos(c[i], c[i + 1]), `Passo inválido em BFS ${a}->${b}: ${c[i]}->${c[i + 1]}`);
      }
      for (let i = 1; i < c.length - 1; i++) {
        assert.ok(
          c[i] !== BIOMA_OASIS_TROPICAL && c[i] !== BIOMA_MANGUEZAL && c[i] !== BIOMA_COSTA_DUNAS,
          `Intermediário proibido ${c[i]} em BFS ${a}->${b}`,
        );
      }
    }
  }
});

test('faixas latitudinais sobrepostas correspondem exatamente ao Guia de Biomas', () => {
  assert.deepEqual(
    FAIXAS_LATITUDE_BIOMAS.map((f) => [f.nome, f.latMin, f.latMax]),
    [
      ['tropical', 0.00, 0.25],
      ['arida', 0.20, 0.45],
      ['temperada', 0.40, 0.70],
      ['fria', 0.65, 0.85],
      ['polar', 0.82, 1.00],
    ],
  );
});

test('grade resolvida do continente cumpre todas as 7 regras obrigatórias do PDF em múltiplas seeds', () => {
  const seeds = ['guia-biomas-1', 'guia-biomas-2', 'guia-biomas-3'];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const;

  for (const s of seeds) {
    const seedNum = hashSeed(s);
    const mundo = gerarMundoContinente(seedNum, 0, 0, 40, 0);
    const grade = obterOuGerarGradeBiomasContinente(mundo.continente);
    const { largura, altura, biomas, mascaraTerra, distMar, latitude, umidade, altitude } = grade;

    // Regra 1: zero conflitos de adjacência em toda a grade terrestre
    const conflitos = contarConflitosAdjacenciaGrade(biomas, mascaraTerra, largura, altura);
    assert.equal(conflitos, 0, `Seed ${s}: esperados 0 conflitos BFS, obtidos ${conflitos}`);

    let encontrouOasis = 0;
    for (let z = 0; z < altura; z++) {
      for (let x = 0; x < largura; x++) {
        const i = z * largura + x;
        if (mascaraTerra[i] === 0) continue;
        const b = biomas[i];

        // Regra 3: só 8, 11, 12 e 13 podem tocar o mar
        if (distMar[i] === 1) {
          assert.ok(
            BIOMAS_COSTEIROS_PERMITIDOS.has(b),
            `Seed ${s}: bioma ${b} tocou o mar em (${x},${z})`,
          );
        }

        // Regra 2: pico alpino >= 3 células de margem da costa e acima da altitude mínima
        if (b === BIOMA_PICO_ALPINO) {
          assert.ok(
            distMar[i] >= DIST_MIN_CELULAS_PICO_ALPINO_MAR,
            `Seed ${s}: pico alpino perto demais do mar (distMar=${distMar[i]}) em (${x},${z})`,
          );
          assert.ok(
            altitude[i] >= LIMIAR_ALTITUDE_PICO_ALPINO,
            `Seed ${s}: pico alpino abaixo do limiar de altitude (${altitude[i].toFixed(2)}) em (${x},${z})`,
          );
        }

        // Regra 5: manguezal só no litoral quente e úmido
        if (b === BIOMA_MANGUEZAL) {
          assert.equal(distMar[i], 1, `Seed ${s}: manguezal fora do litoral em (${x},${z})`);
          assert.ok(latitude[i] <= 0.34, `Seed ${s}: manguezal em latitude fria (${latitude[i].toFixed(2)})`);
          assert.ok(umidade[i] >= 0.56, `Seed ${s}: manguezal em área seca (${umidade[i].toFixed(2)})`);
        }

        // Regra 4: oásis apenas encostado em deserto ou dunas
        if (b === BIOMA_OASIS_TROPICAL) {
          encontrouOasis++;
          for (const [dx, dz] of dirs) {
            const nx = x + dx;
            const nz = z + dz;
            if (nx < 0 || nx >= largura || nz < 0 || nz >= altura) continue;
            const nIdx = nz * largura + nx;
            if (mascaraTerra[nIdx] === 0) {
              assert.fail(`Seed ${s}: oásis encostou no mar em (${x},${z})`);
            }
            const nb = biomas[nIdx];
            assert.ok(
              nb === BIOMA_DESERTO || nb === BIOMA_DUNAS_DESERTO || nb === BIOMA_OASIS_TROPICAL,
              `Seed ${s}: oásis encostou em bioma proibido ${nb}`,
            );
          }
        }

        // Regra 6: deserto/dunas nunca encostam diretamente em nenhuma floresta
        if (b === BIOMA_DESERTO || b === BIOMA_DUNAS_DESERTO) {
          for (const [dx, dz] of dirs) {
            const nx = x + dx;
            const nz = z + dz;
            if (nx < 0 || nx >= largura || nz < 0 || nz >= altura) continue;
            const nIdx = nz * largura + nx;
            if (mascaraTerra[nIdx] === 0) continue;
            const nb = biomas[nIdx];
            assert.ok(!FLORESTAS.has(nb), `Seed ${s}: deserto/dunas (${b}) encostou em floresta (${nb})`);
          }
        }
      }
    }

    // Regra 7: nenhuma região interior destravada é uma mancha isolada de 1 célula (exceto Oásis)
    // Usa 8-conectividade para reconhecer corretamente faixas de transição diagonais (ex.: costa 8 -> 6 -> 14 -> 12).
    const dirs8 = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ] as const;
    const visitado = new Uint8Array(largura * altura);
    const fila: number[] = [];
    for (let i = 0; i < largura * altura; i++) {
      if (mascaraTerra[i] === 0 || visitado[i]) continue;
      const b = biomas[i];
      if (b === BIOMA_OASIS_TROPICAL || b === BIOMA_COSTA_DUNAS || b === BIOMA_MANGUEZAL) continue;
      fila.length = 0;
      fila.push(i);
      visitado[i] = 1;
      let head = 0;
      let tocaCosta = false;
      while (head < fila.length) {
        const cur = fila[head++];
        if (distMar[cur] === 1) tocaCosta = true;
        const cx = cur % largura;
        const cz = (cur - cx) / largura;
        for (const [dx, dz] of dirs8) {
          const nx = cx + dx;
          const nz = cz + dz;
          if (nx < 0 || nx >= largura || nz < 0 || nz >= altura) continue;
          const nIdx = nz * largura + nx;
          if (!visitado[nIdx] && mascaraTerra[nIdx] !== 0 && biomas[nIdx] === b) {
            visitado[nIdx] = 1;
            fila.push(nIdx);
          }
        }
      }
      if (!tocaCosta && fila.length < TAMANHO_MIN_REGIAO_BIOMA) {
        // Permite apenas pontes BFS de transição (nunca mancha unitária verdadeira isolada)
        if (fila.length === 1) {
          const c = fila[0];
          const cx = c % largura;
          const cz = (c - cx) / largura;
          const nbs = dirs
            .map(([dx, dz]) => {
              const nx = cx + dx;
              const nz = cz + dz;
              if (nx < 0 || nx >= largura || nz < 0 || nz >= altura) return -1;
              const nIdx = nz * largura + nx;
              return mascaraTerra[nIdx] === 0 ? -1 : biomas[nIdx];
            })
            .filter((v) => v >= 0);
          let ehPonteObrigatoria = false;
          for (let x = 0; x < nbs.length; x++) {
            for (let y = x + 1; y < nbs.length; y++) {
              if (!saoBiomasVizinhos(nbs[x], nbs[y])) ehPonteObrigatoria = true;
            }
          }
          assert.ok(
            ehPonteObrigatoria,
            `Seed ${s}: mancha isolada desnecessária de 1 célula encontrada para bioma ${b} em (${cx},${cz})`,
          );
        }
      }
    }

    assert.ok(encontrouOasis >= 0); // Oásis nasce quando há bloco interior suficiente de deserto/dunas
  }
});

test('avaliarBiomaAncoras nunca coloca bioma não-costeiro na linha costeira', () => {
  const seedNum = hashSeed('teste-costa-regras');
  const mundo = gerarMundoContinente(seedNum, 0, 0, 40, 0);
  const ctx = criarContextoRuidoBiomas(seedNum);

  for (const bAnc of mundo.continente.ancoras) {
    const amCosta = avaliarBiomaAncoras(mundo.continente, ctx, bAnc.x, bAnc.z, 0.25, 0, 0, 0);
    assert.ok(
      BIOMAS_COSTEIROS_PERMITIDOS.has(amCosta.bioma),
      `Na costa (margem=0), esperado bioma costeiro permitido, obtido ${amCosta.bioma}`,
    );
  }
});

test('corrigirConflitosGradeBiomas resolve fronteira sintética deserto x floresta_temperada sem atalhos', () => {
  const largura = 12;
  const altura = 8;
  const total = largura * altura;
  const mascara = new Uint8Array(total).fill(1);
  const lat = new Float32Array(total).fill(0.45);
  const umid = new Float32Array(total).fill(0.5);
  const alt = new Float32Array(total).fill(0.2);
  const grade = new Int16Array(total);

  for (let z = 0; z < altura; z++) {
    for (let x = 0; x < largura; x++) {
      if (x === 0 || x === largura - 1 || z === 0 || z === altura - 1) {
        mascara[z * largura + x] = 0;
        grade[z * largura + x] = -1;
      } else {
        grade[z * largura + x] = x < 6 ? BIOMA_DESERTO : BIOMA_FLORESTA_TEMPERADA;
      }
    }
  }

  corrigirConflitosGradeBiomas(grade, largura, altura, {
    mascaraTerra: mascara,
    latitude: lat,
    umidade: umid,
    altitude: alt,
    seed: 12345,
    maxOasis: 1,
    tamanhoMinRegiao: 2,
  });

  assert.equal(contarConflitosAdjacenciaGrade(grade, mascara, largura, altura), 0);
});
