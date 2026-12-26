import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MUNDO_MAX_X,
  MUNDO_MAX_Z,
  MUNDO_MIN_X,
  MUNDO_MIN_Z,
  PARAMETROS_PADRAO,
} from '../tipos';
import {
  ALTURA_MAX_CIDADE_MONTANHA,
  BIOMAS_FLORESTA_CIDADE,
  RAIO_CONSTRUCAO_CIDADE,
  TOTAL_CIDADES_MUNDO,
  avancarRelogioParaMeiaNoite,
  estaDentroPoligonoCidade,
  planejarCidadesNoMundo,
  type InfoCidadeMapa,
} from './distribuicaoCidadesMundo';
import { gerarIlhaCompleta, obterOuCriarContextoMundo } from '../gen/geracao';
import { obterCandidatosCidadeCosteiraMundo } from '../gen/mundo/cidadeCosteiraSpawn';
import { escolherSpawnJogador } from './mundoAtivo';
import { escolherLocalAcampamento, escolherLocalVila } from './escolhaLocalEstrutura';
import {
  ITENS_RAROS_OU_LENDARIOS_LOJA_CIDADE,
  montarCatalogoLojaCidade,
} from './lojaVilaEconomia';
import { CATALOGO_ITENS, type TipoItemId } from './inventarioLogica';
import {
  gerarRotasNpcsCidadeMurada,
  planejarEstruturasCidadeMurada,
} from '../render/cidadeMurada';
import {
  coletarCilindrosColisaoNavio,
  criarInstanciaNavioMedio,
  criarPacoteAssetsNavioMedio,
} from '../render/navio';
import {
  LIMITE_PECAS_POR_OBJETO,
  LIMITE_TRIANGULOS_POR_OBJETO,
  validarPesoObjeto3D,
} from '../render/guardaPesoObjetos';

test('planejarCidadesNoMundo gera exatamente 5 cidades únicas (incluindo floresta plana, desabitada, montanha e costeira)', () => {
  for (const seed of ['alfa-cidades', 'serra-rios-2026', 'fortaleza-99', 'tropico-415', 'pico-real-1', 'montanha-777']) {
    const params = { ...PARAMETROS_PADRAO, seed };
    const t0 = performance.now();
    const cidades = planejarCidadesNoMundo(params, 0, 0, [{ x: 30, z: 30, distMin: 260 }]);
    const dt = performance.now() - t0;

    assert.equal(cidades.length, TOTAL_CIDADES_MUNDO, `seed=${seed} deve gerar 5 cidades`);
    assert.equal(TOTAL_CIDADES_MUNDO, 5);
    assert.ok(dt < 3000, `planejamento macro deve ser rápido (levou ${dt.toFixed(1)} ms)`);

    const ids = new Set(cidades.map((c) => c.cidadeId));
    const nomes = new Set(cidades.map((c) => c.nome));
    const formatos = new Set(
      cidades.map((c) => c.radiosPoligono.map((r) => r.toFixed(2)).join(',')),
    );

    assert.equal(ids.size, 5, 'IDs das 5 cidades devem ser únicos');
    assert.equal(nomes.size, 5, 'nomes das 5 cidades devem ser únicos');
    assert.equal(formatos.size, 5, 'as 5 cidades devem ter formatos orgânicos diferentes');

    const floresta = cidades.find((c) => c.arquetipo === 'floresta_plana');
    assert.ok(floresta !== undefined, `seed=${seed} deve conter cidade na floresta plana`);
    assert.ok(
      BIOMAS_FLORESTA_CIDADE.has(floresta.biomaId),
      `cidade floresta_plana deve ficar em bioma de floresta (obtido: ${floresta.biomaId})`,
    );

    const montanha = cidades.find((c) => c.arquetipo === 'montanha');
    assert.ok(montanha !== undefined, `seed=${seed} deve conter cidade da montanha`);
    assert.ok(
      montanha.alturaBase <= ALTURA_MAX_CIDADE_MONTANHA,
      `cidade da montanha deve ficar no máximo a ${ALTURA_MAX_CIDADE_MONTANHA}m acima do mar (seed=${seed}, obtido=${montanha.alturaBase}m)`,
    );
    assert.ok(
      montanha.alturaBase >= 18,
      `cidade da montanha deve permanecer em encosta elevada ao descer até 40m (seed=${seed}, obtido=${montanha.alturaBase}m)`,
    );

    const desabitada = cidades.find((c) => c.arquetipo === 'desabitada');
    assert.ok(desabitada !== undefined, `seed=${seed} deve conter a 4ª cidade especial desabitada`);
    assert.equal(desabitada.ehDesabitada, true);
    assert.equal(desabitada.corMapa, '#7e22ce');

    const costeira = cidades.find((c) => c.arquetipo === 'costeira');
    assert.ok(costeira !== undefined, `seed=${seed} deve conter a 5ª cidade costeira portuária`);
    assert.ok(
      Number.isFinite(costeira.direcaoMarX) && Number.isFinite(costeira.direcaoMarZ),
      'cidade costeira deve registrar vetor de direção voltado ao mar',
    );
    const normMar = Math.hypot(costeira.direcaoMarX!, costeira.direcaoMarZ!);
    assert.ok(Math.abs(normMar - 1) <= 0.05, `direção ao mar deve ser unitária (norm=${normMar.toFixed(3)})`);

    for (let i = 0; i < cidades.length; i++) {
      const c = cidades[i];
      assert.ok(c.mundoX >= MUNDO_MIN_X && c.mundoX <= MUNDO_MAX_X);
      assert.ok(c.mundoZ >= MUNDO_MIN_Z && c.mundoZ <= MUNDO_MAX_Z);
      assert.ok(c.radiosPoligono.length >= 12 && c.radiosPoligono.length <= 16);
      assert.ok(Math.hypot(c.mundoX, c.mundoZ) >= 600, 'longe do spawn');
      for (let j = i + 1; j < cidades.length; j++) {
        const d = Math.hypot(c.mundoX - cidades[j].mundoX, c.mundoZ - cidades[j].mundoZ);
        assert.ok(d >= 500, `cidades ${i} e ${j} muito próximas (${d.toFixed(1)} tiles)`);
      }
    }
  }
});

test('montarCatalogoLojaCidade inclui todos os itens exceto moeda, raros e lendários', () => {
  const ofertas = montarCatalogoLojaCidade();
  const idsOfertas = new Set(ofertas.map((o) => o.itemId));

  assert.equal(idsOfertas.has('moeda'), false, 'moeda não deve ser vendida na loja');
  for (const raro of ITENS_RAROS_OU_LENDARIOS_LOJA_CIDADE) {
    assert.equal(idsOfertas.has(raro), false, `item raro/lendário ${raro} não deve ser vendido`);
  }

  const todosIds = Object.keys(CATALOGO_ITENS) as TipoItemId[];
  const esperados = todosIds.filter(
    (id) => id !== 'moeda' && !ITENS_RAROS_OU_LENDARIOS_LOJA_CIDADE.has(id),
  );
  assert.equal(idsOfertas.size, esperados.length, 'deve conter exatamente todos os itens comuns/forjáveis');
  for (const id of esperados) {
    assert.ok(idsOfertas.has(id), `item ${id} deve estar disponível no vendedor da cidade`);
  }
  for (const o of ofertas) {
    assert.ok(o.precoMoedas >= 1, `preço de ${o.itemId} deve ser >= 1`);
  }
});

test('cidade desabitada detecta entrada no polígono e acelera relógio até meia-noite (00:00)', () => {
  const info: InfoCidadeMapa = {
    cidadeId: 'cidade_desabitada',
    nome: 'Ruínas da Meia-Noite',
    arquetipo: 'desabitada',
    ehDesabitada: true,
    mundoX: 500,
    mundoZ: -400,
    alturaBase: 6,
    biomaId: 'taiga',
    corMapa: '#7e22ce',
    raioMedio: 46,
    rotacaoRad: 0.3,
    radiosPoligono: new Array(12).fill(46),
    semear: 42,
  };

  assert.equal(estaDentroPoligonoCidade(info, 500, -400), true);
  assert.equal(estaDentroPoligonoCidade(info, 540, -400), true);
  assert.equal(estaDentroPoligonoCidade(info, 560, -400), false);

  let h = 14;
  for (let i = 0; i < 12; i++) {
    h = avancarRelogioParaMeiaNoite(h, 0.1, 14);
  }
  assert.equal(h, 0, 'relógio deve acelerar para meia-noite (00:00) e travar em 0');
  assert.equal(avancarRelogioParaMeiaNoite(0, 0.5, 14), 0, 'deve permanecer travado à meia-noite');
});

test('planejarEstruturasCidadeMurada em montanha inclinada cria platôs 10×10, platôs extras, grande platô do castelo e estrada conectada', () => {
  const info: InfoCidadeMapa = {
    cidadeId: 'cidade_montanha_teste',
    nome: 'Coroa da Serra',
    arquetipo: 'montanha',
    mundoX: 1000,
    mundoZ: -800,
    alturaBase: 10,
    biomaId: 'pico_alpino',
    corMapa: '#b8c6d9',
    raioMedio: 47,
    rotacaoRad: 0.4,
    radiosPoligono: [44, 47, 51, 49, 43, 46, 52, 50, 44, 42, 47, 50, 46],
    semear: 12345,
  };

  // Encosta inclinada real: sobe 0.25 por tile em X e desce 0.15 por tile em Z
  const amostrarAltura = (mx: number, mz: number) =>
    10 + (mx - info.mundoX) * 0.25 - (mz - info.mundoZ) * 0.15;
  const amostrarAgua = () => false;

  const plano = planejarEstruturasCidadeMurada(info, amostrarAltura, amostrarAgua);

  assert.ok(plano.casas.length >= 10, `deve posicionar pelo menos 10 casas (obtido: ${plano.casas.length})`);
  assert.ok(plano.loja !== null, 'deve posicionar a loja');
  assert.ok(plano.casarao !== null, 'deve posicionar o casarão/castelo');
  assert.ok(plano.praca !== null, 'deve posicionar a praça');

  // Cada casa deve ter um platô 10×10 (meioX=5, meioZ=5)
  const platosCasas = plano.platos.filter((p) => p.tipo === 'casa');
  assert.equal(platosCasas.length, plano.casas.length, 'toda casa deve ter seu próprio platô');
  for (const p of platosCasas) {
    assert.equal(p.meioX, 5, 'platô da casa deve ter largura 10 tiles (meioX=5)');
    assert.equal(p.meioZ, 5, 'platô da casa deve ter profundidade 10 tiles (meioZ=5)');
  }

  // Deve existir um grande platô para o castelo e platôs extras espalhados
  const platoCastelo = plano.platos.find((p) => p.tipo === 'castelo');
  assert.ok(platoCastelo !== undefined, 'deve existir grande platô para o castelo');
  assert.ok(platoCastelo.meioX >= 8 && platoCastelo.meioZ >= 8, 'platô do castelo deve ser maior que 16×16');
  const platosExtras = plano.platos.filter((p) => p.tipo === 'extra');
  assert.ok(platosExtras.length >= 3, `deve espalhar platôs extras pela cidade (obtido: ${platosExtras.length})`);

  // Estrada deve conectar tudo desde o portão até o castelo (principal + secundárias)
  const principais = plano.estradas.filter((e) => e.principal);
  const secundarias = plano.estradas.filter((e) => !e.principal);
  assert.ok(principais.length >= 25, `deve existir estrada principal robusta (obtido: ${principais.length})`);
  assert.ok(secundarias.length >= 15, `devem existir vias secundárias ligando casas/platôs (obtido: ${secundarias.length})`);
  // Estrada principal deve chegar perto do portão e perto do grande platô do castelo
  const minDistPortao = Math.min(
    ...principais.map((e) => Math.hypot(e.gx - plano.portao.mundoX, e.gz - plano.portao.mundoZ)),
  );
  const minDistCastelo = Math.min(
    ...principais.map((e) => Math.hypot(e.gx - platoCastelo.mundoX, e.gz - platoCastelo.mundoZ)),
  );
  assert.ok(minDistPortao <= 5.5, `estrada principal deve partir do portão (dist=${minDistPortao.toFixed(1)})`);
  assert.ok(minDistCastelo <= platoCastelo.meioX + 1.5, `estrada principal deve chegar ao platô do castelo (dist=${minDistCastelo.toFixed(1)})`);
  // Toda faixa transversal 3×1 da estrada deve ter TODOS os tiles horizontais exatamente no mesmo nível!
  assert.ok(plano.faixasEstrada.length >= 25, 'deve emitir faixas transversais 3×Y');
  const faixas3 = plano.faixasEstrada.filter((f) => f.tiles.length === 3);
  assert.ok(faixas3.length >= 20, `maioria das faixas da estrada deve ter largura 3 tiles (obtido: ${faixas3.length})`);
  for (const f of plano.faixasEstrada) {
    const base = f.tiles[0].laje;
    for (const t of f.tiles) {
      assert.equal(
        t.laje,
        base,
        `os tiles horizontais da estrada 3×Y devem estar sempre no mesmo nível (${t.laje} !== ${base})`,
      );
    }
  }

  // Entrada da muralha deve ter rampa externa acessível e ponto de acesso no nível do solo
  assert.ok(plano.pontoAcessoPortao !== undefined, 'deve gerar ponto de acesso seguro fora do portão');
  assert.ok(
    plano.faixasEstrada.some((f) => f.externa),
    'deve gerar rampa externa 3×Y conectando o solo ao portão',
  );
  const altAcesso = Math.max(0.5, amostrarAltura(plano.pontoAcessoPortao.mundoX, plano.pontoAcessoPortao.mundoZ));
  const { origemX, origemZ, largura, altura, lajes } = plano.zonaNivelada;
  const acx = Math.floor(plano.pontoAcessoPortao.mundoX - origemX);
  const acz = Math.floor(plano.pontoAcessoPortao.mundoZ - origemZ);
  assert.ok(acx >= 0 && acx < largura && acz >= 0 && acz < altura, 'ponto de acesso dentro da grade nivelada');
  const altGradeAcesso = lajes[acz * largura + acx] * 0.25;
  assert.ok(
    Math.abs(altGradeAcesso - altAcesso) <= 1.25,
    `base da rampa deve encontrar o solo acessível (grade=${altGradeAcesso.toFixed(2)}, natural=${altAcesso.toFixed(2)})`,
  );

  // Casas devem acompanhar o relevo escalonado em patamares dentro da montanha
  const alturasCasas = plano.casas.map((c) => c.altura);
  const deltaCasas = Math.max(...alturasCasas) - Math.min(...alturasCasas);
  assert.ok(deltaCasas >= 1.5, `casas devem ocupar patamares em alturas diferentes (delta=${deltaCasas.toFixed(2)})`);

  // Muralhas devem ser 100% VERTICAIS (zero inclinação Z) e escalonadas em degraus horizontais
  const ysTopo = plano.segmentosMuralha.map((s) => s.yTopo);
  const deltaTopo = Math.max(...ysTopo) - Math.min(...ysTopo);
  assert.ok(deltaTopo >= 4.0, `muralha deve subir/descer em degraus acompanhando a montanha (delta=${deltaTopo.toFixed(2)})`);
  for (const s of plano.segmentosMuralha) {
    assert.equal(s.inclinacao, 0, 'muralha deve ser estritamente vertical (sem inclinação)');
    assert.ok(s.yFundo < s.yBase - 8, 'fundação vertical deve descer profundamente no terreno');
  }

  // Torres devem sempre ter topo mais alto que o muro ao lado
  for (const tr of plano.torres) {
    assert.ok(tr.yTopo > tr.yBase + 4.5, 'torre deve ficar acima da muralha');
  }

  // Dentro da cidade (peso == 255), NENHUM par de tiles vizinhos pode diferir mais que 2 lajes (2 tijolos)
  const zn = plano.zonaNivelada;
  let maxDifInterior = 0;
  for (let z = 0; z < zn.altura; z++) {
    for (let x = 0; x < zn.largura; x++) {
      const i = z * zn.largura + x;
      if (zn.peso[i] < 255) continue;
      if (x + 1 < zn.largura && zn.peso[i + 1] >= 255) {
        maxDifInterior = Math.max(maxDifInterior, Math.abs(zn.lajes[i] - zn.lajes[i + 1]));
      }
      if (z + 1 < zn.altura && zn.peso[i + zn.largura] >= 255) {
        maxDifInterior = Math.max(maxDifInterior, Math.abs(zn.lajes[i] - zn.lajes[i + zn.largura]));
      }
    }
  }
  assert.ok(
    maxDifInterior <= 2,
    `diferença máxima entre tiles vizinhos dentro da cidade deve ser <= 2 lajes (obtido: ${maxDifInterior})`,
  );

  // Todos os platôs (10×10 casas/loja, 12×12 praça, extras e grande platô do castelo) devem ser 100% planos (Δ = 0)
  for (const pl of plano.platos) {
    const x0 = Math.round(pl.mundoX - pl.meioX - zn.origemX);
    const z0 = Math.round(pl.mundoZ - pl.meioZ - zn.origemZ);
    const w = Math.round(pl.meioX * 2);
    const h = Math.round(pl.meioZ * 2);
    let minP = Infinity;
    let maxP = -Infinity;
    for (let dz = 0; dz < h; dz++) {
      for (let dx = 0; dx < w; dx++) {
        const cx = x0 + dx;
        const cz = z0 + dz;
        if (cx < 0 || cx >= zn.largura || cz < 0 || cz >= zn.altura) continue;
        const i = cz * zn.largura + cx;
        if (zn.peso[i] < 255) continue;
        if (zn.lajes[i] < minP) minP = zn.lajes[i];
        if (zn.lajes[i] > maxP) maxP = zn.lajes[i];
      }
    }
    assert.ok(Number.isFinite(minP), `platô ${pl.id} deve ter tiles nivelados`);
    assert.equal(
      maxP - minP,
      0,
      `platô ${pl.id} (${w}×${h}) deve ser 100% plano (min=${minP}, max=${maxP})`,
    );
  }
});

test('planejarEstruturasCidadeMurada com rio no meio preserva água, gera pontes e abre arcos na muralha', () => {
  const info: InfoCidadeMapa = {
    cidadeId: 'cidade_rio_teste',
    nome: 'Cidadela da Correnteza',
    arquetipo: 'rio',
    mundoX: -900,
    mundoZ: 600,
    alturaBase: 4,
    biomaId: 'floresta_temperada',
    corMapa: '#b85d43',
    raioMedio: 49,
    rotacaoRad: 0,
    radiosPoligono: [52, 49, 45, 47, 50, 54, 51, 47, 44, 48, 51, 55, 50, 47],
    semear: 67890,
  };

  // Rio de 7 tiles de largura passando bem pelo meio (eixo Z)
  const amostrarAgua = (mx: number, _mz: number) => Math.abs(mx - info.mundoX) <= 3.5;
  const amostrarAltura = (mx: number, _mz: number) => {
    const d = Math.abs(mx - info.mundoX);
    if (d <= 3.5) return 2.0;
    return 4.0 + Math.min(4.0, (d - 3.5) * 0.12);
  };

  const plano = planejarEstruturasCidadeMurada(info, amostrarAltura, amostrarAgua);

  // Nenhuma casa/loja/casarão/praça pode ficar em cima da água
  for (const c of plano.casas) {
    assert.equal(amostrarAgua(c.mundoX, c.mundoZ), false, 'casa não pode ficar dentro do rio');
  }
  if (plano.loja) {
    assert.equal(amostrarAgua(plano.loja.mundoX, plano.loja.mundoZ), false, 'loja fora do rio');
  }
  if (plano.casarao) {
    assert.equal(
      amostrarAgua(plano.casarao.mundoX, plano.casarao.mundoZ),
      false,
      'casarão fora do rio',
    );
  }
  if (plano.praca) {
    assert.equal(amostrarAgua(plano.praca.mundoX, plano.praca.mundoZ), false, 'praça fora do rio');
  }

  // Nenhum platô ou zona de aplanamento pode invadir o centro do rio
  for (const z of plano.zonasAplanamento) {
    assert.ok(
      Math.abs(z.mundoX - info.mundoX) > 3.5,
      `zona de aplanamento (${z.mundoX}) não pode tapar o rio`,
    );
  }
  for (const pl of plano.platos) {
    assert.ok(
      Math.abs(pl.mundoX - info.mundoX) >= pl.meioX + 3.4,
      `platô ${pl.id} não pode invadir o rio`,
    );
  }

  // Deve detectar o rio cruzando a muralha e fechar esses segmentos com fundação sólida abaixo do leito
  const segsAgua = plano.segmentosMuralha.filter((s) => s.sobreAgua);
  assert.ok(segsAgua.length > 0, 'muralha deve marcar os segmentos fechados onde o rio atravessa');
  for (const s of segsAgua) {
    assert.ok(s.yFundo < s.yBase - 8, 'segmento sobre rio deve ter fundação sólida bem abaixo do leito');
  }
  assert.ok(plano.pontes.length >= 1, 'deve criar pelo menos uma ponte de pedra sobre o rio');
  assert.ok(plano.estradas.length >= 20, 'deve gerar estrada conectando as margens');

  // Todas as pontes devem cruzar o rio perpendicularmente (eixo X) e ter escadas dos dois lados descendo pelo chão
  for (const pon of plano.pontes) {
    const ux = Math.cos(pon.yaw);
    const uz = -Math.sin(pon.yaw);
    assert.ok(
      Math.abs(ux) >= 0.94 && Math.abs(uz) <= 0.35,
      `ponte deve cruzar perpendicularmente ao rio norte-sul (ux=${ux.toFixed(2)}, uz=${uz.toFixed(2)})`,
    );
    assert.equal(amostrarAgua(pon.mx, pon.mz), true, 'centro da ponte deve estar sobre a água do rio');
    assert.equal(amostrarAgua(pon.ax, pon.az), false, 'extremidade A deve alcançar margem seca');
    assert.equal(amostrarAgua(pon.bx, pon.bz), false, 'extremidade B deve alcançar margem seca');
    assert.ok(
      (pon.ax - info.mundoX) * (pon.bx - info.mundoX) < 0,
      'ponte deve conectar margens opostas do rio',
    );
    for (const esc of [pon.escadaA, pon.escadaB]) {
      assert.ok(esc.numDegraus >= 4, 'escada deve ter pelo menos 4 degraus');
      const yUltimoDegrau = pon.yTopoTabuleiro - esc.numDegraus * 0.22;
      assert.ok(
        yUltimoDegrau <= esc.ySoloMin - 0.1,
        `último degrau (${yUltimoDegrau.toFixed(2)}m) deve passar direto pelo chão (${esc.ySoloMin.toFixed(2)}m)`,
      );
    }
  }
});

test('pontes em rio diagonal e margens em desnível cruzam sempre perpendicularmente e descem com escadas pelos dois chãos', () => {
  const angRio = 0.65; // ~37 graus (mesmo com a rotação da cidade alinhada ao curso do rio!)
  const tx = Math.cos(angRio);
  const tz = Math.sin(angRio);
  const nx = -tz;
  const nz = tx;

  const info: InfoCidadeMapa = {
    cidadeId: 'cidade_rio_diagonal',
    nome: 'Porto Oblíquo',
    arquetipo: 'rio',
    mundoX: 400,
    mundoZ: -500,
    alturaBase: 5,
    biomaId: 'planicie',
    corMapa: '#b85d43',
    raioMedio: 50,
    rotacaoRad: angRio, // igual ao fluxo do rio, como ocorre no mundo real
    radiosPoligono: [52, 50, 48, 49, 53, 51, 47, 48, 52, 54, 49, 47, 50, 51],
    semear: 24680,
  };

  const amostrarAgua = (mx: number, mz: number): boolean => {
    const dx = mx - info.mundoX;
    const dz = mz - info.mundoZ;
    const distTransversal = dx * nx + dz * nz;
    const distLong = dx * tx + dz * tz;
    const curva = Math.sin(distLong * 0.04) * 2.2;
    return Math.abs(distTransversal - curva) <= 3.2;
  };
  const amostrarAltura = (mx: number, mz: number): number => {
    const dx = mx - info.mundoX;
    const dz = mz - info.mundoZ;
    const distTransversal = dx * nx + dz * nz;
    const distLong = dx * tx + dz * tz;
    const curva = Math.sin(distLong * 0.04) * 2.2;
    const d = distTransversal - curva;
    if (Math.abs(d) <= 3.2) return 2.2;
    // Margem esquerda a ~4.5m e margem direita mais alta a ~6.0m
    return d < 0 ? 4.5 : 6.0;
  };

  const plano = planejarEstruturasCidadeMurada(info, amostrarAltura, amostrarAgua);
  assert.ok(plano.pontes.length >= 1, 'deve criar pontes sobre o rio diagonal');

  for (const pon of plano.pontes) {
    const ux = Math.cos(pon.yaw);
    const uz = -Math.sin(pon.yaw);
    const alongLong = (pon.mx - info.mundoX) * tx + (pon.mz - info.mundoZ) * tz;
    const derivCurva = Math.cos(alongLong * 0.04) * 0.04 * 2.2;
    const tangLocalX = tx + nx * derivCurva;
    const tangLocalZ = tz + nz * derivCurva;
    const lenT = Math.hypot(tangLocalX, tangLocalZ) || 1;
    const prodEscalarRio = Math.abs(ux * (tangLocalX / lenT) + uz * (tangLocalZ / lenT));

    assert.ok(
      prodEscalarRio <= 0.22,
      `ponte não pode seguir a direção do rio (|dot|=${prodEscalarRio.toFixed(3)})`,
    );
    assert.equal(amostrarAgua(pon.mx, pon.mz), true, 'meio da ponte deve ficar sobre o rio');
    assert.equal(amostrarAgua(pon.ax, pon.az), false, 'lado A deve alcançar margem seca');
    assert.equal(amostrarAgua(pon.bx, pon.bz), false, 'lado B deve alcançar margem seca');

    // Escadas nos dois lados apontando para direções opostas e atravessando o solo
    const dotEscadas = pon.escadaA.dirX * pon.escadaB.dirX + pon.escadaA.dirZ * pon.escadaB.dirZ;
    assert.ok(dotEscadas <= -0.99, 'escadas devem descer para lados opostos da ponte');

    for (const esc of [pon.escadaA, pon.escadaB]) {
      assert.ok(esc.numDegraus >= 4, 'deve haver escada com múltiplos degraus');
      const yUltimoDegrau = pon.yTopoTabuleiro - esc.numDegraus * 0.22;
      assert.ok(
        yUltimoDegrau <= esc.ySoloMin - 0.1,
        `escada deve atravessar o chão mesmo em desnível (${yUltimoDegrau.toFixed(2)} <= ${(esc.ySoloMin - 0.1).toFixed(2)})`,
      );
      const xFimEsc = esc.inicioX + esc.dirX * esc.numDegraus * 0.58;
      const zFimEsc = esc.inicioZ + esc.dirZ * esc.numDegraus * 0.58;
      assert.equal(amostrarAgua(xFimEsc, zFimEsc), false, 'pé da escada deve terminar em terra seca');
    }
  }
});

test('cidade em cume de montanha com abismo lateral não cava panela e mantém portão acessível e muralha acima do relevo', () => {
  const info: InfoCidadeMapa = {
    cidadeId: 'cidade_montanha_cume',
    nome: 'Bastilha do Cume',
    arquetipo: 'montanha',
    mundoX: 1200,
    mundoZ: 900,
    alturaBase: 68,
    biomaId: 'pico_alpino',
    corMapa: '#b8c6d9',
    raioMedio: 46,
    rotacaoRad: 0.25,
    radiosPoligono: [44, 47, 50, 46, 43, 48, 51, 47, 45, 43, 47, 49, 46],
    semear: 99415,
  };

  // Cume plano/ondulado em ~68m, com penhasco abrupto para 14m apenas na borda sul (+Z > 26)
  // e crista acessível descendo suave para oeste (-X)
  const amostrarAltura = (mx: number, mz: number) => {
    const dx = mx - info.mundoX;
    const dz = mz - info.mundoZ;
    if (dz > 24) {
      const queda = Math.min(54, (dz - 24) * 3.2);
      return Math.max(14, 68 - queda);
    }
    return 68 + Math.sin(dx * 0.06) * 2.5 - Math.max(0, -dx - 22) * 0.32;
  };
  const amostrarAgua = () => false;

  const plano = planejarEstruturasCidadeMurada(info, amostrarAltura, amostrarAgua);
  const zn = plano.zonaNivelada;

  let somaNiv = 0;
  let qtdNiv = 0;
  let maxDifInterior = 0;
  for (let z = 0; z < zn.altura; z++) {
    for (let x = 0; x < zn.largura; x++) {
      const i = z * zn.largura + x;
      if (zn.peso[i] < 255) continue;
      somaNiv += zn.lajes[i] * 0.25;
      qtdNiv++;
      if (x + 1 < zn.largura && zn.peso[i + 1] >= 255) {
        maxDifInterior = Math.max(maxDifInterior, Math.abs(zn.lajes[i] - zn.lajes[i + 1]));
      }
      if (z + 1 < zn.altura && zn.peso[i + zn.largura] >= 255) {
        maxDifInterior = Math.max(maxDifInterior, Math.abs(zn.lajes[i] - zn.lajes[i + zn.largura]));
      }
    }
  }

  const mediaNiv = somaNiv / Math.max(1, qtdNiv);
  assert.ok(mediaNiv >= 60, `cidade no cume não deve afundar em uma panela (média=${mediaNiv.toFixed(1)}m)`);
  assert.ok(
    plano.casarao !== null && plano.casarao.altura >= 62,
    `castelo deve ficar no alto da montanha (obtido=${plano.casarao?.altura.toFixed(1)}m)`,
  );
  assert.ok(maxDifInterior <= 2, `diferença máxima entre vizinhos deve ser <= 2 lajes (obtido=${maxDifInterior})`);

  // Portão não deve enfrentar o abismo sul nem ser bloqueado por segmentos da muralha
  assert.ok(
    plano.portao.yBase >= 56,
    `portão não deve ser puxado para o fundo do abismo lateral (yBase=${plano.portao.yBase.toFixed(1)}m)`,
  );
  const bloqueandoPortao = plano.segmentosMuralha.filter(
    (s) => Math.hypot(s.mx - plano.portao.mundoX, s.mz - plano.portao.mundoZ) < plano.portao.largura * 0.5 + 0.5,
  );
  assert.equal(bloqueandoPortao.length, 0, 'nenhum segmento da muralha deve bloquear a entrada do portão');

  // Rampa externa deve alcançar terreno acessível sem degrau
  assert.ok(plano.pontoAcessoPortao !== undefined, 'deve existir ponto de acesso externo ao portão');
  const ac = plano.pontoAcessoPortao;
  const acx = Math.floor(ac.mundoX - zn.origemX);
  const acz = Math.floor(ac.mundoZ - zn.origemZ);
  const altGradeAcesso = zn.lajes[acz * zn.largura + acx] * 0.25;
  const altNaturalAcesso = amostrarAltura(ac.mundoX, ac.mundoZ);
  assert.ok(
    Math.abs(altGradeAcesso - altNaturalAcesso) <= 1.25,
    `acesso externo deve encontrar o terreno natural sem degrau (grade=${altGradeAcesso.toFixed(2)}, natural=${altNaturalAcesso.toFixed(2)})`,
  );

  // Muralhas devem emergir claramente acima do relevo ao redor (nunca soterradas abaixo da borda)
  for (const s of plano.segmentosMuralha) {
    const hSolo = amostrarAltura(s.mx, s.mz);
    assert.ok(
      s.yTopo > hSolo + 1.5,
      `topo da muralha (${s.yTopo.toFixed(1)}m) deve superar o solo ao redor (${hSolo.toFixed(1)}m)`,
    );
  }
});

test('gerarRotasNpcsCidadeMurada espalha guardas e aldeões por toda a cidade sem concentrar no centro', () => {
  const info: InfoCidadeMapa = {
    cidadeId: 'cidade_npc_spread',
    nome: 'Valedouro',
    arquetipo: 'floresta_plana',
    mundoX: -600,
    mundoZ: -450,
    alturaBase: 5,
    biomaId: 'floresta_temperada',
    corMapa: '#3b7a57',
    raioMedio: 47,
    rotacaoRad: 0.35,
    radiosPoligono: [45, 48, 50, 46, 44, 49, 51, 47, 45, 46, 48, 49],
    semear: 55123,
  };
  const plano = planejarEstruturasCidadeMurada(
    info,
    () => 5,
    () => false,
  );
  const rotas = gerarRotasNpcsCidadeMurada(info, plano, () => true, 6, 10);

  assert.equal(rotas.guardas.length, 6, 'deve gerar 6 rotas de guardas');
  assert.equal(rotas.aldeoes.length, 10, 'deve gerar 10 rotas de aldeões');

  // Todos os pontos devem estar dentro das muralhas e fora do corpo dos edifícios
  const todasRotas = [...rotas.guardas, ...rotas.aldeoes];
  for (const r of todasRotas) {
    assert.ok(r.pontos.length >= 3, 'cada NPC deve ter ao menos 3 pontos locais');
    for (const pt of [r.inicio, ...r.pontos]) {
      assert.equal(estaDentroPoligonoCidade(info, pt.x, pt.z), true, 'ponto deve estar dentro da muralha');
      for (const c of plano.casas) {
        assert.ok(Math.hypot(pt.x - c.mundoX, pt.z - c.mundoZ) >= 3.9, 'fora da massa da casa');
      }
      if (plano.casarao) {
        assert.ok(
          Math.hypot(pt.x - plano.casarao.mundoX, pt.z - plano.casarao.mundoZ) >= 7.5,
          'fora da massa do castelo',
        );
      }
    }
  }

  // Aldeões e guardas devem cobrir os 4 quadrantes e ter média de distância bem fora do centro
  const quadrantes = new Set<string>();
  let somaDistAld = 0;
  let foraDoMiolo = 0;
  for (const r of rotas.aldeoes) {
    const dx = r.inicio.x - info.mundoX;
    const dz = r.inicio.z - info.mundoZ;
    const d = Math.hypot(dx, dz);
    somaDistAld += d;
    if (d >= info.raioMedio * 0.32) foraDoMiolo++;
    quadrantes.add(`${dx >= 0 ? '+' : '-'}${dz >= 0 ? '+' : '-'}`);
  }
  const mediaDistAld = somaDistAld / rotas.aldeoes.length;
  assert.equal(quadrantes.size, 4, 'aldeões devem ocupar todos os 4 quadrantes da cidade');
  assert.ok(
    foraDoMiolo >= 7,
    `maioria dos aldeões deve ficar nos bairros fora do centro (obtido: ${foraDoMiolo}/10)`,
  );
  assert.ok(
    mediaDistAld >= info.raioMedio * 0.42,
    `distância média dos aldeões ao centro deve ser ampla (obtido: ${mediaDistAld.toFixed(1)}m)`,
  );

  // Distância mínima entre pares de aldeões no spawn garante bom espalhamento
  let minPairDist = Infinity;
  for (let i = 0; i < rotas.aldeoes.length; i++) {
    for (let j = i + 1; j < rotas.aldeoes.length; j++) {
      const d = Math.hypot(
        rotas.aldeoes[i].inicio.x - rotas.aldeoes[j].inicio.x,
        rotas.aldeoes[i].inicio.z - rotas.aldeoes[j].inicio.z,
      );
      if (d < minPairDist) minPairDist = d;
    }
  }
  assert.ok(minPairDist >= 10, `aldeões devem começar bem espaçados entre si (min=${minPairDist.toFixed(1)}m)`);
});

test('cidade costeira constrói apenas metade da muralha para terra, abre cais/trapiches para o mar e coloca navios médios atracados e no mar', () => {
  const info: InfoCidadeMapa = {
    cidadeId: 'cidade_costeira_teste',
    nome: 'Porto Alvorada',
    arquetipo: 'costeira',
    mundoX: 1100,
    mundoZ: 400,
    alturaBase: 4,
    biomaId: 'planicie',
    corMapa: '#3b82f6',
    raioMedio: 53,
    rotacaoRad: 0, // +X aponta para o mar
    direcaoMarX: 1,
    direcaoMarZ: 0,
    radiosPoligono: new Array(14).fill(53),
    semear: 31415,
  };

  // Costa alinhada ao meridiano (x - mundoX > 22 entra no mar aberto para +X)
  const amostrarAgua = (mx: number, _mz: number) => mx - info.mundoX >= 22;
  const amostrarAltura = (mx: number, _mz: number) => {
    const dx = mx - info.mundoX;
    if (dx >= 22) return 0.2;
    if (dx >= 14) return 4.0 - ((dx - 14) / 8) * 3.8;
    return 4.2 + Math.max(0, -dx) * 0.06;
  };

  const plano = planejarEstruturasCidadeMurada(info, amostrarAltura, amostrarAgua);

  assert.equal(plano.ehCosteira, true, 'deve marcar plano como cidade costeira');
  assert.ok(plano.segmentosMuralha.length > 0, 'deve ter muralha protegendo o lado da terra');

  // Toda a parte de terra (incluindo os flancos até a linha d'água em dx=22) tem muralha;
  // apenas trechos inteiramente no mar aberto (dx >= 22) ficam abertos para o porto.
  let maxProjMarTerra = -Infinity;
  for (const s of plano.segmentosMuralha) {
    const projMar = (s.mx - info.mundoX) * info.direcaoMarX! + (s.mz - info.mundoZ) * info.direcaoMarZ!;
    const noMarInteiro =
      amostrarAgua(s.mx, s.mz) && amostrarAgua(s.ax, s.az) && amostrarAgua(s.bx, s.bz);
    assert.equal(
      noMarInteiro,
      false,
      `segmento da muralha não pode ficar inteiramente sobre o mar aberto (projMar=${projMar.toFixed(1)}m)`,
    );
    if (projMar > maxProjMarTerra) maxProjMarTerra = projMar;
  }
  assert.ok(
    maxProjMarTerra >= 18,
    `muralha costeira deve contornar toda a parte de terra até a costa em 22m (maxProjMar=${maxProjMarTerra.toFixed(1)}m)`,
  );
  const portaoProjMar =
    (plano.portao.mundoX - info.mundoX) * info.direcaoMarX! +
    (plano.portao.mundoZ - info.mundoZ) * info.direcaoMarZ!;
  assert.ok(portaoProjMar < -15, `portão principal deve abrir para o lado da terra (projMar=${portaoProjMar.toFixed(1)})`);

  // Porto de madeira com cais na orla e trapiches entrando no mar
  assert.ok(plano.piersPorto.length >= 2, `deve gerar cais e trapiches no porto (obtido=${plano.piersPorto.length})`);
  const piersMar = plano.piersPorto.filter((p) => p.ehPierMar);
  assert.ok(piersMar.length >= 2, 'devem existir trapiches avançando sobre o mar');
  for (const pier of piersMar) {
    assert.equal(amostrarAgua(pier.fimX, pier.fimZ), true, 'ponta do trapiche deve terminar dentro da água do mar');
  }

  // Navios médios atracados nos trapiches e navegando/ancorados nas águas próximas
  const atracados = plano.navios.filter((n) => n.atracado);
  const noMar = plano.navios.filter((n) => !n.atracado);
  assert.ok(atracados.length >= 1, 'deve haver navio médio atracado ao trapiche do porto');
  assert.ok(noMar.length >= 2, 'devem haver navios médios nas águas próximas da cidade costeira');
  for (const nv of plano.navios) {
    assert.equal(amostrarAgua(nv.mundoX, nv.mundoZ), true, 'navio médio deve estar posicionado na água');
  }
});

test('modelo 3D do navio médio respeita a guarda de peso (<= 12 peças, <= 4000 triângulos) e gera colisão', () => {
  const originalDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({
      width: 32,
      height: 32,
      getContext: () => ({
        createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: () => {},
      }),
    }),
  };

  try {
    const assets = criarPacoteAssetsNavioMedio(101, false);
    const inst = criarInstanciaNavioMedio(assets, 120, 80, 0.5, true, 1.0, 0, 0);
    assert.ok(inst !== null, 'navio médio não deve ser bloqueado pela guarda de peso');

    const res = validarPesoObjeto3D(inst.grupo, 'navio_medio_costeiro');
    assert.equal(res.permitido, true);
    assert.ok(
      res.medida.pecas <= LIMITE_PECAS_POR_OBJETO,
      `peças (${res.medida.pecas}) <= ${LIMITE_PECAS_POR_OBJETO}`,
    );
    assert.ok(
      res.medida.triangulos <= LIMITE_TRIANGULOS_POR_OBJETO,
      `triângulos (${res.medida.triangulos}) <= ${LIMITE_TRIANGULOS_POR_OBJETO}`,
    );

    const colisoes = coletarCilindrosColisaoNavio(120, 80, 0.5, 0, 0);
    assert.ok(colisoes.length >= 4, 'navio médio deve gerar cilindros de colisão para o casco');

    assets.dispose();
  } finally {
    if (originalDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = originalDoc;
    }
  }
});

test('iniciarPertoCidadeCosteira gera spawn próximo da cidade costeira sem sobrepor a vila principal', () => {
  for (const seed of ['costa-101', 'costa-202', 'serra-rios-2026']) {
    const params = {
      ...PARAMETROS_PADRAO,
      seed,
      iniciarPertoCidadeCosteira: true,
    };
    const mapa = gerarIlhaCompleta(params);
    const origX = mapa.origemX ?? 0;
    const origZ = mapa.origemZ ?? 0;
    const spawnRes = escolherSpawnJogador(mapa);
    const spawnMundoX = spawnRes.spawn.x + origX + 0.5;
    const spawnMundoZ = spawnRes.spawn.y + origZ + 0.5;

    const costaAncora = obterCandidatosCidadeCosteiraMundo(
      obterOuCriarContextoMundo(seed, params),
      params,
    ).melhor;
    assert.ok(costaAncora !== null, `seed=${seed} deve encontrar cidade costeira`);

    const camp = escolherLocalAcampamento(mapa, spawnRes.spawn.x, spawnRes.spawn.y, 0);
    const vila = escolherLocalVila(mapa, camp.gx, camp.gz, [
      {
        gx: costaAncora.x - origX - 0.5,
        gz: costaAncora.z - origZ - 0.5,
        raioMin: 108,
      },
    ]);
    assert.equal(vila.aguaCount, 0, `seed=${seed} vila principal deve ser 100% seca`);

    const vilaMundoX = vila.gx + origX + 0.5;
    const vilaMundoZ = vila.gz + origZ + 0.5;
    const cidades = planejarCidadesNoMundo(params, spawnMundoX, spawnMundoZ, [
      { x: vilaMundoX, z: vilaMundoZ, distMin: 260 },
    ]);
    assert.equal(cidades.length, TOTAL_CIDADES_MUNDO);

    const costeira = cidades.find((c) => c.arquetipo === 'costeira');
    assert.ok(costeira !== undefined, `seed=${seed} deve conter cidade_costeira`);

    const distSpawnCosta = Math.hypot(costeira.mundoX - spawnMundoX, costeira.mundoZ - spawnMundoZ);
    assert.ok(
      distSpawnCosta >= 75 && distSpawnCosta <= Math.min(200, RAIO_CONSTRUCAO_CIDADE),
      `seed=${seed} spawn deve iniciar próximo à cidade costeira (${distSpawnCosta.toFixed(1)}m)`,
    );

    const distVilaCosta = Math.hypot(costeira.mundoX - vilaMundoX, costeira.mundoZ - vilaMundoZ);
    assert.ok(
      distVilaCosta >= 98,
      `seed=${seed} vila principal não pode invadir a cidade costeira (${distVilaCosta.toFixed(1)}m)`,
    );

    for (let i = 0; i < cidades.length; i++) {
      for (let j = i + 1; j < cidades.length; j++) {
        const d = Math.hypot(cidades[i].mundoX - cidades[j].mundoX, cidades[i].mundoZ - cidades[j].mundoZ);
        assert.ok(d >= 500, `seed=${seed} cidades ${i} e ${j} muito próximas (${d.toFixed(1)}m)`);
      }
    }
  }
});




