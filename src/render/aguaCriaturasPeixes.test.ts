import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { GerenciadorCriaturas, type InfoAmostraMundoCriatura } from './gerenciadorCriaturas';
import { GerenciadorPeixes } from './peixes';
import { ColisaoProps3D } from './colisaoProps';
import {
  ALCANCE_LUZ_TOCHA_MUNDO,
  calcularAtenuacaoLuzTocha,
} from './tochaPrimeiraPessoa';
import type { VilaHexagonal } from './vila';

function instalarCanvasMock(): void {
  const noop = () => {};
  const ctx = {
    createImageData: (w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h,
    }),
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
    createElement: () => ({
      width: 32,
      height: 32,
      getContext: () => ctx,
    }),
  };
}

function vilaInativa(): VilaHexagonal {
  return {
    ativa: false,
    centroX: 1000,
    centroZ: 1000,
    alturaBase: 1,
    casas: [],
    celulasHorta: [],
  } as unknown as VilaHexagonal;
}

type GerInterno = {
  atualizar(ctx: unknown): void;
  dispose(): void;
  criarEntidade(
    tipo: 'lobo' | 'ovelha' | 'goblin',
    x: number,
    z: number,
    yBase: number,
    ehAldeia: boolean,
    usarSombras: boolean,
  ): {
    uid: number;
    x: number;
    y: number;
    z: number;
    yaw: number;
    emAgua: boolean;
    ySoloCache: number;
    yAguaCache: number;
    alturaCorpo: number;
    centroCorpoY: number;
    alvoX: number;
    alvoZ: number;
    tempoDecisao: number;
    def: { escala: number; velocidade: number };
    inst: { root: THREE.Group };
  };
  moverEmDirecao(
    e: unknown,
    tx: number,
    tz: number,
    vel: number,
    dt: number,
    ctx: unknown,
    evitarAgua?: boolean,
  ): number;
  atingirCriaturasNaArea(
    origem: THREE.Vector3,
    direcao: THREE.Vector3,
    alcance: number,
    anguloCone: number,
    dano: number,
    forcaEmpurrao: number,
    raioGolpe?: number,
  ): Array<{ uid: number; dano: number }>;
  temCriaturaAlcancavelNoGolpe(
    origem: THREE.Vector3,
    direcao: THREE.Vector3,
    alcance: number,
    raioGolpe?: number,
  ): boolean;
};

type PeixesInterno = {
  peixes: Array<{
    id: number;
    tipo: 'p' | 'm' | 'g';
    x: number;
    y: number;
    z: number;
    yaw: number;
    alvoYaw: number;
    nivelAgua: number;
    tempoFuga: number;
    vida: number;
    morto: boolean;
    root: THREE.Group;
  }>;
  atualizar(
    dt: number,
    tempo: number,
    jogadorX: number,
    jogadorZ: number,
    amostrarMundo: (sx: number, sz: number) => InfoAmostraMundoCriatura | null,
    jogadorNaAgua?: boolean,
    temObstaculo?: (sx: number, syMin: number, syMax: number, sz: number, raio: number) => boolean,
  ): void;
  atingirPeixesPorLanca(
    origem: { x: number; y: number; z: number },
    direcao: { x: number; y: number; z: number },
    alcance: number,
    dano: number,
    jogadorNaAgua: boolean,
  ): Array<{ id: number; tipo: string; morreu: boolean; quantidadePeixe: number }>;
  atingirPeixePorProjetil(
    pInicio: { x: number; y: number; z: number },
    pFim: { x: number; y: number; z: number },
    dano: number,
  ): { id: number; tipo: string; morreu: boolean; quantidadePeixe: number } | null;
  coletarPeixeMorto(id: number): { tipo: 'p' | 'm' | 'g'; quantidadePeixe: number } | null;
  limpar(): void;
  dispose(): void;
};

test('criatura na água mantém metade submersa na superfície real, anda 30% mais devagar e sai do mar fundo', () => {
  instalarCanvasMock();

  const ger = new GerenciadorCriaturas() as unknown as GerInterno;
  // Mar profundo à esquerda (x < 10) e praia à direita (x >= 10)
  const amostrarMundo = (sx: number): InfoAmostraMundoCriatura =>
    sx < 10
      ? { altura: -2.5, ehAgua: true, biomaId: 'praia', alturaAgua: 0 }
      : { altura: 0.25, ehAgua: false, biomaId: 'praia' };

  const ctx = {
    dt: 0.05,
    tempo: 0,
    hora: 12,
    horasNoMundo: 12,
    jogadorX: 50,
    jogadorY: 1,
    jogadorZ: 50,
    jogadorMorto: false,
    modoAtivo: true,
    isSoftwareGl: true,
    usarSombras: false,
    vila: vilaInativa(),
    amostrarMundo,
    onDanoJogador: () => {},
  };

  // Mede velocidade em terra seca primeiro
  const ovelhaTerra = ger.criarEntidade('ovelha', 20, 0, 0.25, false, false);
  const xAntesTerra = ovelhaTerra.x;
  ger.moverEmDirecao(ovelhaTerra, 30, 0, 2.0, 0.05, ctx);
  const distTerra = ovelhaTerra.x - xAntesTerra;

  // Ovelha entrando no mar fundo (yAgua = 0, leito = -2.5)
  const ovelhaAgua = ger.criarEntidade('ovelha', 5, 0, 0, false, false);
  ovelhaAgua.alvoX = 12;
  ovelhaAgua.alvoZ = 0;
  ovelhaAgua.tempoDecisao = 10;

  for (let i = 0; i < 15; i++) {
    ctx.tempo += 0.05;
    ovelhaAgua.alvoX = 12;
    ovelhaAgua.alvoZ = 0;
    ovelhaAgua.tempoDecisao = 10;
    ger.atualizar(ctx);
  }

  assert.equal(ovelhaAgua.emAgua, true, 'deve detectar que está na água');
  const centroVisual = ovelhaAgua.centroCorpoY * ovelhaAgua.def.escala;
  const altVisual = ovelhaAgua.alturaCorpo * ovelhaAgua.def.escala;
  assert.ok(altVisual > 0.3 && altVisual < 2.0, `altura visual plausível (${altVisual})`);
  assert.ok(
    Math.abs(ovelhaAgua.y - -centroVisual) < 0.08,
    `metade do corpo deve ficar abaixo da água (y=${ovelhaAgua.y}, esperado≈${-centroVisual})`,
  );

  // Mede velocidade reduzida em 30% na água
  const xAntesAgua = ovelhaAgua.x;
  ger.moverEmDirecao(ovelhaAgua, 30, 0, 2.0, 0.05, ctx);
  const distAgua = ovelhaAgua.x - xAntesAgua;
  assert.ok(
    Math.abs(distAgua / distTerra - 0.7) < 0.02,
    `velocidade na água deve ser 30% menor (razão=${(distAgua / distTerra).toFixed(3)})`,
  );

  // Sai da água profunda (-2.5 fundo) subindo continuamente para a praia (+0.25)
  const ovelhaSaindo = ger.criarEntidade('ovelha', 8.8, 0.5, 0, false, false);
  for (let i = 0; i < 40; i++) {
    ctx.tempo += 0.05;
    ovelhaSaindo.alvoX = 14.5;
    ovelhaSaindo.alvoZ = 0.5;
    ovelhaSaindo.tempoDecisao = 10;
    ger.atualizar(ctx);
  }
  assert.ok(
    ovelhaSaindo.x > 10.2 && !ovelhaSaindo.emAgua,
    `deve conseguir atravessar a água e sair na praia (x=${ovelhaSaindo.x}, emAgua=${ovelhaSaindo.emAgua})`,
  );

  ger.dispose();
});

test('peixes existem em rios elevados e mares, ficando 100% submersos na camada superior da água', () => {
  instalarCanvasMock();

  const gp = new GerenciadorPeixes() as unknown as PeixesInterno;

  // Rio elevado contínuo em altitude 4.0m (leito 3.65m => coluna 0.35m)
  const amostrarRioAlto = (): InfoAmostraMundoCriatura => ({
    altura: 3.65,
    ehAgua: true,
    biomaId: 'floresta',
    alturaAgua: 4.0,
  });

  for (let i = 0; i < 40; i++) {
    gp.atualizar(0.2, i * 0.2, 0, 0, amostrarRioAlto);
  }

  assert.ok(gp.peixes.length >= 6, `devem surgir peixes em rios elevados (qtd=${gp.peixes.length})`);
  const escalas: Record<'p' | 'm' | 'g', number> = { p: 0.45, m: 1.0, g: 1.9 };
  for (const p of gp.peixes) {
    const topoDorsalMundo = p.root.position.y + 0.17 * escalas[p.tipo];
    assert.ok(
      topoDorsalMundo < 4.0,
      `peixe ${p.tipo} em rio elevado deve estar 100% submerso (topo=${topoDorsalMundo} < agua=4.0)`,
    );
    assert.ok(
      p.root.position.y > 3.65,
      `peixe ${p.tipo} deve nadar acima do leito do rio (y=${p.root.position.y} > leito=3.65)`,
    );
  }

  // Oceano profundo: peixe grande também deve ficar próximo à camada superior e 100% submerso
  gp.limpar();
  const amostrarMar = (): InfoAmostraMundoCriatura => ({
    altura: -3.2,
    ehAgua: true,
    biomaId: 'praia',
    alturaAgua: 0,
  });
  for (let i = 0; i < 40; i++) {
    gp.atualizar(0.2, i * 0.2, 0, 0, amostrarMar);
  }
  assert.ok(gp.peixes.length >= 6, `devem surgir peixes no oceano (qtd=${gp.peixes.length})`);
  for (const p of gp.peixes) {
    const topoDorsalMundo = p.root.position.y + 0.17 * escalas[p.tipo];
    assert.ok(
      topoDorsalMundo < 0,
      `peixe ${p.tipo} no mar deve estar 100% submerso (topo=${topoDorsalMundo} < 0)`,
    );
    assert.ok(
      p.root.position.y >= -0.6,
      `peixe ${p.tipo} no mar deve ficar no tile mais alto da água para ser visível (y=${p.root.position.y})`,
    );
  }

  gp.dispose();
});

test('inimigo só pisca em vermelho se o golpe realmente tocar em seu corpo', () => {
  instalarCanvasMock();

  const ger = new GerenciadorCriaturas() as unknown as GerInterno & {
    entidades: Array<{
      vida: number;
      danoFlash: number;
    }>;
  };
  const goblin = ger.criarEntidade('goblin', 0, -2.0, 0, false, false) as unknown as {
    vida: number;
    danoFlash: number;
  };
  const vidaInicial = goblin.vida;

  // 1. Consulta somente-leitura (sem executar ataque) não altera danoFlash nem vida
  assert.equal(
    ger.temCriaturaAlcancavelNoGolpe(
      new THREE.Vector3(0, 1.0, 0),
      new THREE.Vector3(0, 0, -1),
      2.3,
      0.30,
    ),
    true,
  );
  assert.equal(goblin.danoFlash, 0);
  assert.equal(goblin.vida, vidaInicial);

  // 2. Golpe mirando ao lado sem tocar no corpo não pisca nem causa dano
  const erroLado = ger.atingirCriaturasNaArea(
    new THREE.Vector3(0, 1.0, 0),
    new THREE.Vector3(0.75, 0, -0.66),
    2.3,
    Math.PI / 3,
    8,
    5,
    0.25,
  );
  assert.equal(erroLado.length, 0);
  assert.equal(goblin.danoFlash, 0);
  assert.equal(goblin.vida, vidaInicial);

  // 3. Golpe executado tocando no corpo aplica dano e ativa danoFlash
  const acertoCorpo = ger.atingirCriaturasNaArea(
    new THREE.Vector3(0, 0.8, 0),
    new THREE.Vector3(0, 0, -1),
    2.3,
    Math.PI / 3,
    8,
    5,
    0.28,
  );
  assert.equal(acertoCorpo.length, 1);
  assert.ok(goblin.danoFlash > 0);
  assert.equal(goblin.vida, vidaInicial - 8);

  ger.dispose();
});

test('peixes fogem ao jogador se aproximar e tocar na água, e lanças matam peixes apenas fora da água', () => {
  instalarCanvasMock();

  const gp = new GerenciadorPeixes() as unknown as PeixesInterno;
  const amostrarLago = (sx: number, sz: number): InfoAmostraMundoCriatura =>
    sx >= 0 && sx <= 30 && sz >= -15 && sz <= 15
      ? { altura: -2.0, ehAgua: true, biomaId: 'planicie', alturaAgua: 0 }
      : { altura: 0.3, ehAgua: false, biomaId: 'planicie' };

  for (let i = 0; i < 40; i++) {
    gp.atualizar(0.2, i * 0.2, 6, 0, amostrarLago, false);
  }
  assert.ok(gp.peixes.length >= 4);

  // Posiciona um peixe perto da margem (x=2.2, z=0) com jogador em terra firme (x=-0.2)
  const alvo = gp.peixes[0];
  alvo.x = 2.2;
  alvo.z = 0;
  alvo.tempoFuga = 0;

  // Jogador fora da água (jogadorNaAgua=false) -> peixe não entra em fuga
  gp.atualizar(0.05, 10, 0.2, 0, amostrarLago, false);
  assert.equal(alvo.tempoFuga, 0);

  // Lança atacando enquanto jogador TOCA na água -> não mata e assusta peixes
  const emAgua = gp.atingirPeixesPorLanca(
    { x: 0.2, y: 1.4, z: 0 },
    { x: 2.0, y: -1.6, z: 0 },
    3.5,
    7,
    true,
  );
  assert.equal(emAgua.length, 0);
  assert.ok(alvo.tempoFuga > 0, 'tocar na água com lança deve alertar os peixes');

  // Fuga com jogador tocando na água próxima afasta o peixe rapidamente
  const distAntes = Math.hypot(alvo.x - 1.0, alvo.z - 0);
  for (let i = 0; i < 12; i++) {
    gp.atualizar(0.1, 11 + i * 0.1, 1.0, 0, amostrarLago, true);
  }
  const distDepois = Math.hypot(alvo.x - 1.0, alvo.z - 0);
  assert.ok(distDepois > distAntes + 0.8, `peixe deve nadar rápido para longe (${distAntes.toFixed(2)} -> ${distDepois.toFixed(2)})`);

  // Lança atacando SEM tocar na água (da margem) mata o peixe
  const peixeAlvo = gp.peixes[0];
  peixeAlvo.x = 2.0;
  peixeAlvo.z = 0;
  const qtdAntes = gp.peixes.length;
  const foraAgua = gp.atingirPeixesPorLanca(
    { x: -0.2, y: 1.5, z: 0 },
    { x: peixeAlvo.x - -0.2, y: peixeAlvo.y - 1.5, z: peixeAlvo.z },
    3.5,
    7,
    false,
  );
  assert.equal(foraAgua.length, 1);
  assert.equal(foraAgua[0].morreu, true);
  // Peixe morto continua na água boiando de lado até ser coletado
  assert.equal(gp.peixes.length, qtdAntes);
  assert.equal(peixeAlvo.morto, true);
  assert.ok(Math.abs(peixeAlvo.root.rotation.z - Math.PI * 0.5) < 1e-4, 'peixe morto deve boiar de lado');

  const coletado = gp.coletarPeixeMorto(peixeAlvo.id);
  assert.ok(coletado !== null);
  assert.equal(gp.peixes.length, qtdAntes - 1);

  gp.dispose();
});

test('tocha ilumina bem até 5 tiles e mantém escuro após o alcance', () => {
  const lum1Tile = calcularAtenuacaoLuzTocha(1.0);
  const lum5Tiles = calcularAtenuacaoLuzTocha(5.0);
  const lum6Tiles = calcularAtenuacaoLuzTocha(6.0);
  const lumFora = calcularAtenuacaoLuzTocha(ALCANCE_LUZ_TOCHA_MUNDO);

  assert.ok(lum1Tile > 3.5 && lum1Tile < 6.5, `iluminação próxima suave sem estourar (${lum1Tile.toFixed(2)})`);
  assert.ok(lum5Tiles >= 2.5, `boa iluminação aos 5 tiles (${lum5Tiles.toFixed(2)})`);
  assert.ok(lum6Tiles < lum5Tiles * 0.45, `queda rápida após 5 tiles (${lum6Tiles.toFixed(2)})`);
  assert.equal(lumFora, 0, 'fora do raio permanece completamente escuro');
});

test('peixe em fuga com pedra no caminho em linha reta procura outra rota e contorna o obstáculo', () => {
  instalarCanvasMock();

  const gp = new GerenciadorPeixes() as unknown as PeixesInterno;
  const colisao = new ColisaoProps3D();
  // Coloca uma pedra grande exatamente na linha reta (+X) entre o peixe (x=2.5, z=0) e a saída de fuga
  colisao.registrarCilindros('pedras_teste', [
    { x: 4.5, z: 0, yBase: -2.0, raio: 1.1, altura: 3.0 },
  ]);

  const amostrarLago = (sx: number, sz: number): InfoAmostraMundoCriatura =>
    sx >= -2 && sx <= 30 && sz >= -15 && sz <= 15
      ? { altura: -2.0, ehAgua: true, biomaId: 'praia', alturaAgua: 0 }
      : { altura: 0.4, ehAgua: false, biomaId: 'praia' };

  for (let i = 0; i < 30; i++) {
    gp.atualizar(0.2, i * 0.2, 8, 0, amostrarLago, false);
  }
  assert.ok(gp.peixes.length >= 1);

  const peixe = gp.peixes[0];
  peixe.x = 2.5;
  peixe.z = 0;
  peixe.yaw = Math.PI * 0.5;
  peixe.alvoYaw = Math.PI * 0.5;
  peixe.tempoFuga = 0;

  // Jogador entra na água em x=0, z=0; linha reta +X está bloqueada pela pedra em (4.5, 0)
  for (let i = 0; i < 35; i++) {
    gp.atualizar(
      0.1,
      20 + i * 0.1,
      0,
      0,
      amostrarLago,
      true,
      (sx, syMin, syMax, sz, r) => colisao.temObstaculoNoPonto(sx, syMin, syMax, sz, r),
    );
    // Garante que o peixe nunca entra dentro do volume da pedra
    const distPedra = Math.hypot(peixe.x - 4.5, peixe.z - 0);
    assert.ok(distPedra >= 1.1, `peixe não pode atravessar a pedra (dist=${distPedra.toFixed(2)})`);
  }

  const distFinalJogador = Math.hypot(peixe.x - 0, peixe.z - 0);
  assert.ok(
    Math.abs(peixe.z) > 0.8 && distFinalJogador > 5.0,
    `peixe deve contornar a pedra pelo lado e se afastar (x=${peixe.x.toFixed(2)}, z=${peixe.z.toFixed(2)}, dist=${distFinalJogador.toFixed(2)})`,
  );

  gp.dispose();
});

test('flecha exige colisão exata com o corpo do peixe, mata boiando de lado e alerta todos os outros', () => {
  instalarCanvasMock();

  const gp = new GerenciadorPeixes() as unknown as PeixesInterno;
  const amostrarLago = (sx: number, sz: number): InfoAmostraMundoCriatura =>
    Math.abs(sx) <= 20 && Math.abs(sz) <= 20
      ? { altura: -2.0, ehAgua: true, biomaId: 'praia', alturaAgua: 0 }
      : { altura: 0.4, ehAgua: false, biomaId: 'praia' };

  for (let i = 0; i < 40; i++) {
    gp.atualizar(0.2, i * 0.2, 0, 0, amostrarLago, false);
  }
  assert.ok(gp.peixes.length >= 2, `esperava >=2 peixes no lago, veio ${gp.peixes.length}`);

  const alvo = gp.peixes[0];
  const outro = gp.peixes[1];
  alvo.x = 4.0;
  alvo.z = 0;
  alvo.yaw = 0;
  outro.x = 12.0;
  outro.z = 2.0;
  outro.tempoFuga = 0;

  // Tiro passando longe (desvio lateral de 0.6m) não acerta
  const erro = gp.atingirPeixePorProjetil(
    { x: 4.6, y: alvo.y + 0.3, z: -1.0 },
    { x: 4.6, y: alvo.y - 0.3, z: 1.0 },
    10,
  );
  assert.equal(erro, null);

  // Tiro atravessando exatamente o corpo do peixe mata e boia de lado
  const acerto = gp.atingirPeixePorProjetil(
    { x: alvo.x, y: alvo.y + 0.4, z: -0.5 },
    { x: alvo.x, y: alvo.y - 0.4, z: 0.5 },
    10,
  );
  assert.ok(acerto !== null);
  assert.equal(acerto.morreu, true);
  assert.equal(alvo.morto, true);
  assert.ok(Math.abs(alvo.root.rotation.z - Math.PI * 0.5) < 1e-4);
  assert.ok(outro.tempoFuga > 0, 'outro peixe na água deve ser alertado após o primeiro ataque');

  gp.dispose();
});

test('córrego de 1 tile gera só peixe pequeno a cada 20 tiles e rio de 2–3 tiles gera médio a cada 10', () => {
  instalarCanvasMock();

  const gpCorrego = new GerenciadorPeixes() as unknown as PeixesInterno;
  const amostrarCorrego = (sx: number, sz: number): InfoAmostraMundoCriatura =>
    Math.abs(sz - 0.5) < 0.5 && Math.abs(sx) <= 35
      ? { altura: -1.0, ehAgua: true, biomaId: 'planicie', alturaAgua: 0 }
      : { altura: 0.4, ehAgua: false, biomaId: 'planicie' };

  const vistosCorrego = new Set<number>();
  for (let i = 0; i < 80; i++) {
    gpCorrego.atualizar(0.2, i * 0.2, 0, 0.5, amostrarCorrego, false);
    for (const p of gpCorrego.peixes) {
      if (vistosCorrego.has(p.id)) continue;
      vistosCorrego.add(p.id);
      assert.equal(p.tipo, 'p', 'córrego de 1 tile deve gerar somente peixe pequeno');
      for (const outro of gpCorrego.peixes) {
        if (outro.id === p.id) continue;
        const d = Math.hypot(p.x - outro.x, p.z - outro.z);
        assert.ok(d >= 19.5, `peixes de córrego devem nascer a >=20 tiles de distância (veio ${d.toFixed(2)})`);
      }
    }
  }
  gpCorrego.dispose();

  const gpRio = new GerenciadorPeixes() as unknown as PeixesInterno;
  const amostrarRio = (sx: number, sz: number): InfoAmostraMundoCriatura =>
    sz >= 0 && sz < 2 && Math.abs(sx) <= 30
      ? { altura: -1.2, ehAgua: true, biomaId: 'planicie', alturaAgua: 0 }
      : { altura: 0.4, ehAgua: false, biomaId: 'planicie' };

  const vistosRio = new Set<number>();
  for (let i = 0; i < 80; i++) {
    gpRio.atualizar(0.2, i * 0.2, 0, 1.0, amostrarRio, false);
    for (const p of gpRio.peixes) {
      if (vistosRio.has(p.id)) continue;
      vistosRio.add(p.id);
      assert.equal(p.tipo, 'm', 'rio de 2 tiles deve gerar peixe médio');
      for (const outro of gpRio.peixes) {
        if (outro.id === p.id) continue;
        const d = Math.hypot(p.x - outro.x, p.z - outro.z);
        assert.ok(d >= 9.5, `peixes de rio 2–3 tiles devem nascer a >=10 tiles de distância (veio ${d.toFixed(2)})`);
      }
    }
  }
  gpRio.dispose();
});
