import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DURACAO_DANO_INIMIGO_MS,
  calcularEstadoAnimacaoDano,
  calcularPontoColisaoAtaque,
  converterNdcParaTela,
  formatarTextoDano,
} from './indicadoresDanoLogica';

test('formata texto de dano com sinal negativo e arredondamento seguro', () => {
  assert.equal(formatarTextoDano(10), '-10');
  assert.equal(formatarTextoDano(4), '-4');
  assert.equal(formatarTextoDano(2.857), '-3');
  assert.equal(formatarTextoDano(0.3), '-1');
  assert.equal(formatarTextoDano(0), '');
  assert.equal(formatarTextoDano(-5), '');
  assert.equal(formatarTextoDano(Number.NaN), '');
});

test('calcula ponto de colisão próximo ao corpo da criatura mesmo encostada na câmera', () => {
  const longe = calcularPontoColisaoAtaque({
    origem: { x: 0, y: 1.65, z: 0 },
    direcao: { x: 0, y: 0, z: -1 },
    alcance: 3.0,
    t: 0.5,
    alvoX: 0,
    alvoY: 0,
    alvoZ: -1.8,
    alvoAltura: 1.8,
  });
  assert.equal(longe.x, 0);
  assert.ok(longe.y >= 0.15 && longe.y <= 1.92);
  assert.ok(Math.abs(longe.z - -1.5) < 1e-6);

  const encostada = calcularPontoColisaoAtaque({
    origem: { x: 0, y: 1.65, z: 0 },
    direcao: { x: 0, y: 0, z: -1 },
    alcance: 2.3,
    t: 0,
    alvoX: 0.2,
    alvoY: 0,
    alvoZ: -0.6,
    alvoAltura: 1.4,
  });
  assert.ok(Math.hypot(encostada.x, encostada.z) >= 0.45);
});

test('converte NDC para tela apenas quando o ponto está à frente da câmera', () => {
  const centro = converterNdcParaTela(0, 0, -3.5, 1280, 720);
  assert.equal(centro.naFrente, true);
  assert.equal(centro.sx, 640);
  assert.equal(centro.sy, 360);

  const atras = converterNdcParaTela(0.5, 0.2, 2.0, 1280, 720);
  assert.equal(atras.naFrente, false);
});

test('animação de dano sobe continuamente e encerra exatamente em 2 segundos', () => {
  const inicio = calcularEstadoAnimacaoDano(0, DURACAO_DANO_INIMIGO_MS);
  const meio = calcularEstadoAnimacaoDano(1000, DURACAO_DANO_INIMIGO_MS);
  const fim = calcularEstadoAnimacaoDano(2000, DURACAO_DANO_INIMIGO_MS);

  assert.equal(inicio.deslocamentoYPx, 0);
  assert.equal(inicio.opacidade, 1);
  assert.equal(inicio.concluido, false);

  assert.ok(meio.deslocamentoYPx > 20);
  assert.equal(meio.opacidade, 1);
  assert.equal(meio.concluido, false);

  assert.ok(fim.deslocamentoYPx > meio.deslocamentoYPx);
  assert.equal(fim.opacidade, 0);
  assert.equal(fim.concluido, true);
});

test('GerenciadorCriaturas preenche impactoX/Y/Z próximo da colisão em melee, projétil e área mágica', async () => {
  const THREE = await import('three');
  const { GerenciadorCriaturas } = await import('../render/gerenciadorCriaturas');
  if (typeof globalThis.document === 'undefined') {
    const noop = () => undefined;
    const ctxMock = {
      createImageData: (w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4),
        width: w,
        height: h,
      }),
      putImageData: noop,
      fillStyle: '',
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
    };
    (globalThis as Record<string, unknown>).document = {
      createElement: () => ({
        width: 32,
        height: 32,
        getContext: () => ctxMock,
      }),
    };
  }

  const ger = new GerenciadorCriaturas() as unknown as {
    criarEntidade: (
      tipo: 'goblin',
      x: number,
      z: number,
      yBase: number,
      ehAldeia: boolean,
      usarSombras: boolean,
    ) => { x: number; y: number; z: number };
    atingirCriaturasNaArea: InstanceType<typeof GerenciadorCriaturas>['atingirCriaturasNaArea'];
    atingirCriaturaPorProjetil: InstanceType<typeof GerenciadorCriaturas>['atingirCriaturaPorProjetil'];
    aplicarEfeitoMagicoEmRaio: InstanceType<typeof GerenciadorCriaturas>['aplicarEfeitoMagicoEmRaio'];
    dispose: () => void;
  };

  const goblin = ger.criarEntidade('goblin', 0, -2.0, 0, false, false);

  const melee = ger.atingirCriaturasNaArea(
    new THREE.Vector3(0, 0.8, 0),
    new THREE.Vector3(0, 0, -1),
    3.0,
    Math.PI / 3,
    10,
    0,
    0.25,
  );
  assert.equal(melee.length, 1);
  assert.equal(melee[0].dano, 10);
  assert.ok(Number.isFinite(melee[0].impactoX) && Number.isFinite(melee[0].impactoY) && Number.isFinite(melee[0].impactoZ));
  assert.ok(Math.abs((melee[0].impactoZ ?? 0) - goblin.z) < 1.2);

  const proj = ger.atingirCriaturaPorProjetil(
    new THREE.Vector3(0, 0.8, 2),
    new THREE.Vector3(0, 0.8, -4),
    0.2,
    12,
  );
  assert.ok(proj);
  assert.equal(proj!.dano, 12);
  assert.ok(Math.abs((proj!.impactoZ ?? 0) - goblin.z) < 1.0);

  const aoe = ger.aplicarEfeitoMagicoEmRaio(0, -1, 4, 15, { queimaSeg: 2 });
  assert.equal(aoe.length, 1);
  assert.equal(aoe[0].dano, 15);
  assert.ok(Number.isFinite(aoe[0].impactoX) && Number.isFinite(aoe[0].impactoY) && Number.isFinite(aoe[0].impactoZ));

  ger.dispose();
});
