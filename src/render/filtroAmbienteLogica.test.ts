import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OPACIDADE_MAX_FILTRO_AMBIENTE,
  calcularFiltroAmbiente,
} from './filtroAmbienteLogica';

test('campo aberto sem chuva não aplica escurecimento', () => {
  const f = calcularFiltroAmbiente({ biomaId: 'planicie', tileId: 'grama_baixa', intensidadeChuva: 0 });
  assert.equal(f.opacidade, 0);
  const deserto = calcularFiltroAmbiente({ biomaId: 'deserto', tileId: 'areia_dourada', intensidadeChuva: 0 });
  assert.equal(deserto.opacidade, 0);
});

test('bosque e floresta aplicam escurecimento leve progressivo mesmo fora de bioma florestal', () => {
  const bosque = calcularFiltroAmbiente({ biomaId: 'planicie', tileId: 'bosque', intensidadeChuva: 0 });
  const floresta = calcularFiltroAmbiente({ biomaId: 'floresta_temperada', tileId: 'floresta', intensidadeChuva: 0 });
  const densa = calcularFiltroAmbiente({ biomaId: 'floresta_tropical', tileId: 'dossel_alto', intensidadeChuva: 0 });
  assert.ok(bosque.opacidade > 0);
  assert.ok(floresta.opacidade > bosque.opacidade);
  assert.ok(densa.opacidade > floresta.opacidade);
  assert.ok(densa.opacidade <= OPACIDADE_MAX_FILTRO_AMBIENTE);
});

test('clareira dentro de bioma de floresta mantém sombra sutil', () => {
  const clareira = calcularFiltroAmbiente({ biomaId: 'floresta_temperada', tileId: 'grama_baixa', intensidadeChuva: 0 });
  assert.ok(clareira.opacidade > 0 && clareira.opacidade < 0.1);
});

test('chuva escurece levemente com tom mais frio e combina com floresta respeitando o teto', () => {
  const chuva = calcularFiltroAmbiente({ biomaId: 'planicie', tileId: 'grama_baixa', intensidadeChuva: 1 });
  assert.ok(chuva.opacidade > 0.1 && chuva.opacidade <= 0.16);
  const [, , bChuva] = chuva.corRgb.split(',').map((n) => Number(n.trim()));

  const floresta = calcularFiltroAmbiente({ biomaId: 'floresta_temperada', tileId: 'floresta', intensidadeChuva: 0 });
  const [, , bFloresta] = floresta.corRgb.split(',').map((n) => Number(n.trim()));
  assert.ok(bChuva > bFloresta);

  const ambos = calcularFiltroAmbiente({ biomaId: 'floresta_tropical', tileId: 'selva_fechada', intensidadeChuva: 1 });
  assert.ok(ambos.opacidade > chuva.opacidade);
  assert.ok(ambos.opacidade <= OPACIDADE_MAX_FILTRO_AMBIENTE);
});

test('floresta_sombria aplica escurecimento de copa fechada e reforça na chuva', () => {
  const clareira = calcularFiltroAmbiente({ biomaId: 'floresta_sombria', tileId: 'terra_negra_sombria', intensidadeChuva: 0 });
  const fechada = calcularFiltroAmbiente({ biomaId: 'floresta_sombria', tileId: 'floresta_sombria_fechada', intensidadeChuva: 0 });
  const cipos = calcularFiltroAmbiente({ biomaId: 'floresta_sombria', tileId: 'floresta_sombria_cipos', intensidadeChuva: 0 });
  const comChuva = calcularFiltroAmbiente({ biomaId: 'floresta_sombria', tileId: 'floresta_sombria_fechada', intensidadeChuva: 1 });

  assert.ok(clareira.opacidade >= 0.09);
  assert.ok(fechada.opacidade > clareira.opacidade);
  assert.equal(cipos.opacidade, fechada.opacidade);
  assert.ok(comChuva.opacidade > fechada.opacidade);
  assert.ok(comChuva.opacidade <= OPACIDADE_MAX_FILTRO_AMBIENTE);
});
