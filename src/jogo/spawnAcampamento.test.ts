import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { calcularSpawnJogadorNoAcampamento } from './escolhaLocalEstrutura';
import { RAIO_BAUS_PROXIMOS_TILES } from './bausProximosLogica';

test('calcularSpawnJogadorNoAcampamento posiciona o jogador ao lado da cama e do baú sem colidir e olhando para o acampamento', () => {
  const tamanhoMapa = 128;
  const metade = tamanhoMapa * 0.5;
  const centroX = 0.5;
  const centroZ = 0.5;

  for (const yawOrientacao of [0, Math.PI * 0.35, -Math.PI * 0.7, Math.PI]) {
    const cosY = Math.cos(yawOrientacao);
    const sinY = Math.sin(yawOrientacao);
    const sacoX = centroX + 1.5 * cosY + 0.8 * sinY;
    const sacoZ = centroZ - 1.5 * sinY + 0.8 * cosY;
    const bauX = centroX - 1.42 * cosY + 0.78 * sinY;
    const bauZ = centroZ + 1.42 * sinY + 0.78 * cosY;

    const spawn = calcularSpawnJogadorNoAcampamento({
      tamanhoMapa,
      centroX,
      centroZ,
      yawOrientacao,
      sacoX,
      sacoZ,
      bauX,
      bauZ,
    });

    const px = spawn.gx - metade + 0.5;
    const pz = spawn.gz - metade + 0.5;
    const distFog = Math.hypot(px - centroX, pz - centroZ);
    const distSaco = Math.hypot(px - sacoX, pz - sacoZ);
    const distBau = Math.hypot(px - bauX, pz - bauZ);

    assert.ok(distFog >= 1.25, `longe da fogueira (${distFog})`);
    assert.ok(distSaco >= 1.15 && distSaco <= 3.5, `ao lado da cama (${distSaco})`);
    assert.ok(distBau >= 1.15 && distBau <= RAIO_BAUS_PROXIMOS_TILES, `ao lado do baú (${distBau})`);

    // Direção de olhar aponta para o acampamento (cama + baú + fogueira)
    const dirX = -Math.sin(spawn.yaw);
    const dirZ = -Math.cos(spawn.yaw);
    const alvoX = (centroX + bauX + sacoX) / 3 - px;
    const alvoZ = (centroZ + bauZ + sacoZ) / 3 - pz;
    const dot = dirX * alvoX + dirZ * alvoZ;
    assert.ok(dot > 0, 'câmera deve iniciar voltada para o acampamento');
  }
});

test('calcularSpawnJogadorNoAcampamento evita água se algum candidato estiver alagado', () => {
  const tamanhoMapa = 128;
  const metade = tamanhoMapa * 0.5;
  const spawn = calcularSpawnJogadorNoAcampamento({
    tamanhoMapa,
    centroX: 0.5,
    centroZ: 0.5,
    yawOrientacao: 0,
    sacoX: 2.0,
    sacoZ: 1.3,
    bauX: -0.92,
    bauZ: 1.28,
    ehAgua: (x, z) => z > 2.2 && Math.abs(x - 0.5) < 1.5,
  });
  const px = spawn.gx - metade + 0.5;
  const pz = spawn.gz - metade + 0.5;
  assert.equal(pz > 2.2 && Math.abs(px - 0.5) < 1.5, false);
});

test('novo jogo em App.tsx inicia no acampamento e não na praça da vila', () => {
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  assert.ok(app.includes('engine.posicionarJogadorNoAcampamento()'));
  assert.equal(app.includes('engine.posicionarJogadorNaPracaVilaPrincipal()'), false);
});
