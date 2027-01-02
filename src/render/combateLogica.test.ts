import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CATALOGO_ITENS,
  adicionarItemNaMochila,
  criarEstadoInventarioInicial,
} from '../jogo/inventarioLogica';
import {
  CUSTO_ENERGIA_CAVALO_CORRER_SEG,
  CUSTO_ENERGIA_CORRER_SEG,
  FATOR_DURACAO_ENERGIA_CAVALO,
  VEL_MOV_CORRER,
  avancarDirecaoCavaloMontado,
  avancarEnergiaCavalo,
  avaliarColisaoArmaMonstro,
  avaliarImpactoProjetilCaverna,
  intersecarSegmentoCilindroVertical,
  jogadorEstaTocandoAgua,
  obterDropsCriatura,
  obterTamanhoBandoCriatura,
  testarAcertoCone,
  testarContatoCorpoGolpe,
} from './combateLogica';
import { ENTRADA_CAVERNA_U } from '../gen/mundo/cavernas';
import { CATALOGO_CRIATURAS, obterCandidatasParaBioma } from './criaturas/catalogo';
import * as THREE from 'three';
import { SistemaProjeteisEImpactos } from './projeteis';
import { criar_troll } from './criaturas/modelos/monstrosDiaNoiteModelos';

test('golpe em cone atinge criatura à frente e ignora atrás ou fora do alcance', () => {
  const origem = { x: 0, y: 1.65, z: 0 };
  const frente = { x: 0, y: 0, z: -1 };
  const cone60 = Math.PI / 3;

  // À frente dentro do alcance comum (2.2)
  const hitFrente = testarAcertoCone(origem, frente, 2.2, cone60, {
    x: 0,
    y: 0,
    z: -2.0,
    raio: 0.45,
    altura: 1.7,
  });
  assert.equal(hitFrente.acertou, true);

  // Atrás do jogador
  const hitAtras = testarAcertoCone(origem, frente, 2.2, cone60, {
    x: 0,
    y: 0,
    z: 1.8,
    raio: 0.45,
    altura: 1.7,
  });
  assert.equal(hitAtras.acertou, false);

  // Lateral fora do cone de 60°
  const hitLateral = testarAcertoCone(origem, frente, 2.2, cone60, {
    x: 2.0,
    y: 0,
    z: -0.2,
    raio: 0.4,
    altura: 1.7,
  });
  assert.equal(hitLateral.acertou, false);

  // Distância 3.0: erra com arma comum (2.2), acerta com lança (3.2)
  const alvoMedio = { x: 0, y: 0, z: -3.2, raio: 0.4, altura: 1.7 };
  assert.equal(testarAcertoCone(origem, frente, 2.2, cone60, alvoMedio).acertou, false);
  assert.equal(testarAcertoCone(origem, frente, 3.2, cone60, alvoMedio).acertou, true);
});

test('projétil de flecha detecta impacto em criaturas terrestres e voadoras e ignora desvios', () => {
  // Alvo terrestre à frente em z = -10
  const tTerra = intersecarSegmentoCilindroVertical(
    { x: 0, y: 1.5, z: -8 },
    { x: 0, y: 1.2, z: -12 },
    0.25,
    { x: 0, y: 0, z: -10, raio: 0.45, altura: 1.7 },
  );
  assert.ok(tTerra !== null && tTerra >= 0 && tTerra <= 1);

  // Alvo voador (pombo/harpia) em altura y = 5..6
  const tVoador = intersecarSegmentoCilindroVertical(
    { x: 0, y: 5.3, z: 0 },
    { x: 0, y: 5.3, z: -10 },
    0.25,
    { x: 0, y: 4.8, z: -6, raio: 0.35, altura: 1.0 },
  );
  assert.ok(tVoador !== null && tVoador > 0.5 && tVoador < 0.7);

  // Passa por baixo do voador — não acerta
  const tErraY = intersecarSegmentoCilindroVertical(
    { x: 0, y: 1.5, z: 0 },
    { x: 0, y: 1.5, z: -10 },
    0.25,
    { x: 0, y: 4.8, z: -6, raio: 0.35, altura: 1.0 },
  );
  assert.equal(tErraY, null);

  // Passa longe em X — não acerta
  const tErraX = intersecarSegmentoCilindroVertical(
    { x: 3.0, y: 1.2, z: 0 },
    { x: 3.0, y: 1.2, z: -10 },
    0.25,
    { x: 0, y: 0, z: -5, raio: 0.45, altura: 1.7 },
  );
  assert.equal(tErraX, null);
});

test('drops respeitam catálogo, aldeões/guardas não deixam drop e inventário valida espaço/peso', () => {
  assert.deepEqual(obterDropsCriatura('aldeao'), []);
  assert.deepEqual(obterDropsCriatura('aldea'), []);
  assert.deepEqual(obterDropsCriatura('guarda'), []);

  const dropsVaca = obterDropsCriatura('vaca', () => 0.1);
  assert.ok(dropsVaca.some((d) => d.itemId === 'carne_crua'));
  assert.ok(dropsVaca.some((d) => d.itemId === 'couro'));

  const dropsPombo = obterDropsCriatura('pombo', () => 0.1);
  assert.ok(dropsPombo.some((d) => d.itemId === 'pena'));

  const dropsEsqueleto = obterDropsCriatura('esqueleto', () => 0.1);
  assert.ok(dropsEsqueleto.some((d) => d.itemId === 'osso'));

  for (const id of ['carne_crua', 'couro', 'pena', 'osso', 'essencia_sombria'] as const) {
    assert.equal(CATALOGO_ITENS[id].categoria, 'recurso');
    assert.equal(CATALOGO_ITENS[id].maxStack, 99);
    assert.ok(CATALOGO_ITENS[id].peso > 0);
  }

  let inv = criarEstadoInventarioInicial();
  const r = adicionarItemNaMochila(inv, 'carne_crua', 2);
  assert.equal(r.adicionados, 2);
  inv = r.inv;
  assert.ok(inv.mochila.some((s) => s?.itemId === 'carne_crua' && s.quantidade === 2));
});

test('troll possui alcance de ataque ampliado e alcança jogador em maior distância', () => {
  const troll = CATALOGO_CRIATURAS.troll;
  assert.ok(troll.raioAtaque >= 5.0, `raioAtaque do troll deve ser maior (>=5.0, atual=${troll.raioAtaque})`);

  const acerto = avaliarColisaoArmaMonstro({
    monstroX: 0,
    monstroY: 0,
    monstroZ: 0,
    monstroYaw: 0,
    escala: troll.escala,
    alcanceArma: troll.raioAtaque,
    progressoAnim: 0.5,
    jogadorX: 0,
    jogadorY: 1.5,
    jogadorZ: 4.8,
    golpeDiagonal: true,
  });
  assert.equal(acerto.acertou, true, 'porrete do troll deve alcançar jogador a 4.8m');
});

test('golpe corpo a corpo exige tocar no corpo do alvo (erra ao mirar ao lado, acima ou atrás)', () => {
  const origem = { x: 0, y: 1.5, z: 0 };
  const alvo = { x: 0, y: 0, z: -1.9, raio: 0.45, altura: 1.7 };

  assert.equal(
    testarContatoCorpoGolpe(origem, { x: 0, y: 0, z: -1 }, 2.3, 0.32, alvo).acertou,
    true,
  );
  // Olhando para o lado sem encostar no corpo
  assert.equal(
    testarContatoCorpoGolpe(origem, { x: 0.65, y: 0, z: -0.75 }, 2.3, 0.32, alvo).acertou,
    false,
  );
  // Olhando para cima acima da cabeça
  assert.equal(
    testarContatoCorpoGolpe(origem, { x: 0, y: 0.75, z: -0.66 }, 2.3, 0.32, alvo).acertou,
    false,
  );
  // Alvo atrás mesmo bem próximo
  assert.equal(
    testarContatoCorpoGolpe(origem, { x: 0, y: 0, z: -1 }, 2.3, 0.32, {
      x: 0,
      y: 0,
      z: 0.5,
      raio: 0.45,
      altura: 1.7,
    }).acertou,
    false,
  );
});

test('detecção de toque na água cobre mar e rios elevados, ignorando margem seca e pontes', () => {
  assert.equal(
    jogadorEstaTocandoAgua({
      naAguaCamera: false,
      amEhAgua: false,
      alturaAguaMar: 0,
      footY: 0.2,
    }),
    false,
  );
  assert.equal(
    jogadorEstaTocandoAgua({
      naAguaCamera: false,
      amEhAgua: true,
      amAlturaAgua: 4.0,
      alturaAguaMar: 0,
      footY: 3.9,
    }),
    true,
  );
  assert.equal(
    jogadorEstaTocandoAgua({
      naAguaCamera: true,
      amEhAgua: true,
      amAlturaAgua: 0,
      alturaAguaMar: 0,
      footY: -0.5,
      naPonte: true,
    }),
    false,
  );
});

test('formiga gigante aparece nos desertos em qualquer horário e surge em bandos de 2 a 3', () => {
  for (const bioma of ['deserto', 'deserto_salgado', 'canion_vermelho', 'costa_dunas'] as const) {
    assert.ok(
      obterCandidatasParaBioma(bioma, false).some((c) => c.id === 'formiga'),
      `formiga deve ser candidata de dia em ${bioma}`,
    );
    assert.ok(
      obterCandidatasParaBioma(bioma, true).some((c) => c.id === 'formiga'),
      `formiga deve ser candidata à noite em ${bioma}`,
    );
  }
  assert.ok(CATALOGO_CRIATURAS.formiga.maxAtivos >= 4);
  for (const r of [0, 0.4, 0.99]) {
    const tam = obterTamanhoBandoCriatura('formiga', () => r);
    assert.ok(tam >= 2 && tam <= 3);
  }
});

test('sistema de projéteis suporta bola roxa, pedra de troll, espinho de cacto e ácido de inseto', () => {
  const sistema = new SistemaProjeteisEImpactos();
  const origem = new THREE.Vector3(0, 1.5, 0);

  sistema.dispararMagia(origem, new THREE.Vector3(0, 0, 1), 10, 9, 'Bruxa');
  sistema.dispararProjetilMonstro({
    tipo: 'pedra_troll',
    origem,
    velocidadeVec: new THREE.Vector3(0, 5, 12),
    dano: 14,
    origemNome: 'Troll da Pedra',
  });
  sistema.dispararProjetilMonstro({
    tipo: 'espinho_cacto',
    origem,
    velocidadeVec: new THREE.Vector3(0, 0.5, 14),
    dano: 5,
    origemNome: 'Monstro Cacto',
  });
  sistema.dispararProjetilMonstro({
    tipo: 'acido_inseto',
    origem,
    velocidadeVec: new THREE.Vector3(0, 2, 11),
    dano: 6,
    origemNome: 'Formiga Gigante',
  });

  assert.equal(sistema.magias.length, 4);
  assert.equal(sistema.magias[0].tipo, 'energia_roxa');
  assert.equal(sistema.magias[0].gravidade, 0);
  assert.equal(sistema.magias[0].origemNome, 'Bruxa');

  assert.equal(sistema.magias[1].tipo, 'pedra_troll');
  assert.ok(sistema.magias[1].gravidade > 5);
  assert.equal(sistema.magias[1].origemNome, 'Troll da Pedra');

  assert.equal(sistema.magias[2].tipo, 'espinho_cacto');
  assert.ok(sistema.magias[2].gravidade > 0);
  assert.equal(sistema.magias[2].origemNome, 'Monstro Cacto');

  assert.equal(sistema.magias[3].tipo, 'acido_inseto');
  assert.ok(sistema.magias[3].gravidade > 0);
  assert.equal(sistema.magias[3].origemNome, 'Formiga Gigante');

  for (const m of sistema.magias) {
    sistema.orientarProjetilMonstro(m, 0.016);
  }
  sistema.dispose();
});

test('troll executa animação arremesso abaixando-se, pegando pedra no chão e lançando', () => {
  const noop = () => {};
  const ctx = {
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    putImageData: noop,
    fillRect: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    fill: noop,
    stroke: noop,
    drawImage: noop,
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h,
    }),
  };
  (globalThis as Record<string, unknown>).document = {
    createElement: () => ({ width: 32, height: 32, getContext: () => ctx }),
  };

  const cache = { cache: new Map(), materiais: [], texturas: [], dispor: () => {} };
  const troll = criar_troll(cache, true);

  let pedraMesh: THREE.Object3D | null = null;
  troll.root.traverse((obj) => {
    if (obj.userData?.naoMesclar) pedraMesh = obj;
  });
  assert.ok(pedraMesh, 'troll deve possuir pedra na mão esquerda marcada com naoMesclar');
  assert.equal((pedraMesh as THREE.Object3D).visible, false);

  // Início (p = 0 < 0.32): troll começa a abaixar, pedra ainda oculta
  troll.atualizar(0, 'arremesso');
  assert.equal((pedraMesh as THREE.Object3D).visible, false);

  // Fase de erguer e preparar o arremesso (t = 0.9 -> p = 0.5): pedra visível na mão
  troll.atualizar(0.9, 'arremesso');
  assert.equal((pedraMesh as THREE.Object3D).visible, true);

  // Fase após o lançamento (t = 1.5 -> p = 0.833 >= 0.72): pedra volta a ficar oculta na mão
  troll.atualizar(1.5, 'arremesso');
  assert.equal((pedraMesh as THREE.Object3D).visible, false);

  cache.dispor();
});

test('projétil em caverna voa livre pelo corredor e só colide no teto ou em parede rochosa', () => {
  // Corredor aberto dentro da caverna (pisoY=2, tetoY=7): flecha a y=3.6 não colide com nada
  assert.equal(
    avaliarImpactoProjetilCaverna({
      cav: {
        emCaverna: true,
        andavel: true,
        pisoY: 2.0,
        tetoY: 7.0,
        ehAcessoExterior: false,
        localU: 15,
        temTeto: true,
      },
      posAntY: 3.6,
      posAtualY: 3.55,
      entradaCavernaU: ENTRADA_CAVERNA_U,
    }),
    null,
  );

  // Flecha subindo e batendo no teto rochoso da caverna
  const hitTeto = avaliarImpactoProjetilCaverna({
    cav: {
      emCaverna: true,
      andavel: true,
      pisoY: 2.0,
      tetoY: 7.0,
      ehAcessoExterior: false,
      localU: 15,
      temTeto: true,
    },
    posAntY: 6.7,
    posAtualY: 7.1,
    entradaCavernaU: ENTRADA_CAVERNA_U,
  });
  assert.equal(hitTeto?.tipo, 'teto');

  // Parede rochosa sólida (ROCHA) dentro da montanha bloqueia a flecha
  const hitRocha = avaliarImpactoProjetilCaverna({
    cav: {
      emCaverna: false,
      andavel: false,
      pisoY: 24.0,
      tetoY: 7.0,
      ehAcessoExterior: false,
      localU: ENTRADA_CAVERNA_U + 4,
      temTeto: true,
    },
    posAntY: 3.6,
    posAtualY: 3.55,
    entradaCavernaU: ENTRADA_CAVERNA_U,
  });
  assert.equal(hitRocha?.tipo, 'rocha');

  // Área aberta na boca da caverna (localU < ENTRADA_CAVERNA_U) ou flecha acima da superfície não é bloqueada
  assert.equal(
    avaliarImpactoProjetilCaverna({
      cav: {
        emCaverna: false,
        andavel: false,
        pisoY: 24.0,
        tetoY: 7.0,
        ehAcessoExterior: false,
        localU: ENTRADA_CAVERNA_U - 1,
        temTeto: false,
      },
      posAntY: 3.6,
      posAtualY: 3.55,
      entradaCavernaU: ENTRADA_CAVERNA_U,
    }),
    null,
  );
  assert.equal(
    avaliarImpactoProjetilCaverna({
      cav: {
        emCaverna: false,
        andavel: false,
        pisoY: 24.0,
        tetoY: 7.0,
        ehAcessoExterior: false,
        localU: ENTRADA_CAVERNA_U + 4,
        temTeto: true,
      },
      posAntY: 26.0,
      posAtualY: 25.8,
      entradaCavernaU: ENTRADA_CAVERNA_U,
    }),
    null,
  );
});

test('ataque de esqueleto e inimigos acompanha altura do jogador em aclives/declives e erra se estiver muito distante', () => {
  const esq = CATALOGO_CRIATURAS.esqueleto;
  // Jogador no mesmo nível (pés em y=0 -> param jogadorY=1.35 como envia GerenciadorCriaturas)
  assert.equal(
    avaliarColisaoArmaMonstro({
      monstroX: 0,
      monstroY: 0,
      monstroZ: 0,
      monstroYaw: 0,
      escala: esq.escala,
      alcanceArma: esq.raioAtaque,
      progressoAnim: 0.5,
      jogadorX: 0,
      jogadorY: 1.35,
      jogadorZ: 1.35,
    }).acertou,
    true,
  );

  // Esqueleto 1.4m mais alto em rampa/laje da caverna inclina o golpe para baixo e acerta
  assert.equal(
    avaliarColisaoArmaMonstro({
      monstroX: 0,
      monstroY: 1.4,
      monstroZ: 0,
      monstroYaw: 0,
      escala: esq.escala,
      alcanceArma: esq.raioAtaque,
      progressoAnim: 0.5,
      jogadorX: 0,
      jogadorY: 1.35,
      jogadorZ: 1.35,
    }).acertou,
    true,
  );

  // Esqueleto 1.8m abaixo em declive inclina o golpe para cima e acerta
  assert.equal(
    avaliarColisaoArmaMonstro({
      monstroX: 0,
      monstroY: 0,
      monstroZ: 0,
      monstroYaw: 0,
      escala: esq.escala,
      alcanceArma: esq.raioAtaque,
      progressoAnim: 0.5,
      jogadorX: 0,
      jogadorY: 1.8 + 1.35,
      jogadorZ: 1.35,
    }).acertou,
    true,
  );

  // Jogador bem alto fora de alcance vertical (4.5m acima) ainda não é atingido
  assert.equal(
    avaliarColisaoArmaMonstro({
      monstroX: 0,
      monstroY: 0,
      monstroZ: 0,
      monstroYaw: 0,
      escala: esq.escala,
      alcanceArma: esq.raioAtaque,
      progressoAnim: 0.5,
      jogadorX: 0,
      jogadorY: 4.5 + 1.35,
      jogadorZ: 1.35,
    }).acertou,
    false,
  );
});

test('montaria a cavalo anda na direção do cavalo (W), vira esquerda/direita com A/D sem strafe e mouse não muda direção', () => {
  // Câmera olhando 90° para o lado (Math.PI / 2), cavalo ainda apontado para frente (cavaloYaw = 0 => -Z)
  const frente = avancarDirecaoCavaloMontado({
    cavaloYaw: 0,
    cameraYaw: Math.PI / 2,
    teclaFrente: true,
    teclaTras: false,
    teclaEsquerda: false,
    teclaDireita: false,
    dt: 0.1,
  });
  assert.equal(frente.strafe, 0);
  assert.ok(Math.abs(frente.cavaloYaw) < 1e-6);
  assert.ok(Math.abs(frente.dirX) < 1e-6 && frente.dirZ < -0.99);

  // Pressionar A vira o cavalo um pouco para a esquerda (+yaw) sem andar de lado
  const esq = avancarDirecaoCavaloMontado({
    cavaloYaw: 0,
    cameraYaw: 0,
    teclaFrente: false,
    teclaTras: false,
    teclaEsquerda: true,
    teclaDireita: false,
    dt: 0.1,
  });
  assert.equal(esq.strafe, 0);
  assert.ok(esq.deltaYaw > 0);
  assert.ok(esq.cavaloYaw > 0);
  assert.equal(esq.tentandoDeslocar, false);

  // Pressionar D vira para a direita (-yaw)
  const dir = avancarDirecaoCavaloMontado({
    cavaloYaw: 0,
    cameraYaw: 0,
    teclaFrente: false,
    teclaTras: false,
    teclaEsquerda: false,
    teclaDireita: true,
    dt: 0.1,
  });
  assert.equal(dir.strafe, 0);
  assert.ok(dir.deltaYaw < 0);
  assert.ok(dir.cavaloYaw < 0);
});

test('barra de energia do cavalo dura 30x mais que a corrida normal e bloqueia galope quando zera', () => {
  assert.equal(FATOR_DURACAO_ENERGIA_CAVALO, 30);
  assert.ok(Math.abs(CUSTO_ENERGIA_CAVALO_CORRER_SEG * 30 - CUSTO_ENERGIA_CORRER_SEG) < 1e-6);

  const apos10s = avancarEnergiaCavalo({
    energiaCavalo: 100,
    tentandoDeslocar: true,
    querCorrer: true,
    dt: 10,
  });
  assert.equal(apos10s.correndo, true);
  assert.equal(apos10s.velCavalo, VEL_MOV_CORRER);
  assert.ok(Math.abs(apos10s.energiaCavalo - 92) < 1e-6);

  const exausto = avancarEnergiaCavalo({
    energiaCavalo: 0,
    tentandoDeslocar: true,
    querCorrer: true,
    dt: 1,
  });
  assert.equal(exausto.correndo, false);
  assert.equal(exausto.semEnergia, true);
  assert.ok(exausto.velCavalo < VEL_MOV_CORRER);
});


