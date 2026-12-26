import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AR_MAX_SUBMERSO_SEG,
  atualizarEstadoMergulho,
  criarEstadoMergulhoInicial,
  DANO_AFOGAMENTO_POR_TICK,
  estaCameraSubmersa,
  formatarArRestanteSeg,
  HISTERESE_SUBMERSAO_METROS,
  INTERVALO_DANO_AFOGAMENTO_SEG,
} from './mergulhoLogica';

test('estaCameraSubmersa detecta cabeça abaixo da lâmina com histerese', () => {
  const nivel = 2.5;
  assert.equal(
    estaCameraSubmersa({
      naAgua: true,
      ehGelo: false,
      voando: false,
      eyeY: nivel - HISTERESE_SUBMERSAO_METROS - 0.01,
      nivelAgua: nivel,
      jaSubmerso: false,
    }),
    true,
  );
  // Cabeça acima do nível da água (ex.: água no joelho/cintura) não submerge
  assert.equal(
    estaCameraSubmersa({
      naAgua: true,
      ehGelo: false,
      voando: false,
      eyeY: nivel + 0.3,
      nivelAgua: nivel,
      jaSubmerso: false,
    }),
    false,
  );
  // Histerese mantém submerso dentro da margem para evitar piscar
  assert.equal(
    estaCameraSubmersa({
      naAgua: true,
      ehGelo: false,
      voando: false,
      eyeY: nivel + HISTERESE_SUBMERSAO_METROS * 0.5,
      nivelAgua: nivel,
      jaSubmerso: true,
    }),
    true,
  );
  // Nunca submerge sobre gelo, voando ou fora d'água
  assert.equal(
    estaCameraSubmersa({
      naAgua: true,
      ehGelo: true,
      voando: false,
      eyeY: nivel - 1,
      nivelAgua: nivel,
      jaSubmerso: true,
    }),
    false,
  );
  assert.equal(
    estaCameraSubmersa({
      naAgua: true,
      ehGelo: false,
      voando: true,
      eyeY: nivel - 1,
      nivelAgua: nivel,
      jaSubmerso: true,
    }),
    false,
  );
  assert.equal(
    estaCameraSubmersa({
      naAgua: false,
      ehGelo: false,
      voando: false,
      eyeY: nivel - 1,
      nivelAgua: nivel,
      jaSubmerso: true,
    }),
    false,
  );
});

test('ar dura exatamente 10s submerso, aplica dano por afogamento após zerar e recupera ao emergir', () => {
  let est = criarEstadoMergulhoInicial();
  assert.equal(est.arSeg, AR_MAX_SUBMERSO_SEG);
  assert.equal(AR_MAX_SUBMERSO_SEG, 10);
  assert.equal(formatarArRestanteSeg(est.arSeg), '10s');

  // 20 passos de 0.5s = 10s submerso sem dano
  let danoTotal = 0;
  for (let i = 0; i < 20; i++) {
    const r = atualizarEstadoMergulho(est, true, 0.5);
    est = r.estado;
    danoTotal += r.danoAfogamento;
  }
  assert.equal(est.submerso, true);
  assert.equal(est.arSeg, 0);
  assert.equal(danoTotal, 0);
  assert.equal(formatarArRestanteSeg(est.arSeg), '0s');

  // Após zerar o ar, recebe dano periódico por tick
  const passosDano = Math.round(INTERVALO_DANO_AFOGAMENTO_SEG / 0.25);
  for (let i = 0; i < passosDano; i++) {
    const r = atualizarEstadoMergulho(est, true, 0.25);
    est = r.estado;
    danoTotal += r.danoAfogamento;
  }
  assert.equal(danoTotal, DANO_AFOGAMENTO_POR_TICK);

  // Ao emergir, recupera ar rapidamente até o máximo e zera acúmulo de dano
  const rSup1 = atualizarEstadoMergulho(est, false, 0.5);
  est = rSup1.estado;
  assert.equal(est.submerso, false);
  assert.equal(est.acumuloDanoSeg, 0);
  assert.ok(est.arSeg > 0 && est.arSeg < AR_MAX_SUBMERSO_SEG);

  for (let i = 0; i < 10; i++) {
    const r = atualizarEstadoMergulho(est, false, 0.5);
    est = r.estado;
  }
  assert.equal(est.arSeg, AR_MAX_SUBMERSO_SEG);
});
