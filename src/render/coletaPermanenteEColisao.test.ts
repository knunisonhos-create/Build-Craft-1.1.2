import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { ColisaoProps3D } from './colisaoProps';
import { criarIdNodo } from './nodosColeta';
import type { LotePropInstancias } from '../tipos';

function criarLoteRocha(x: number, y: number, z: number, esc = 1.2): LotePropInstancias {
  return {
    tipo: 'rocha_grande',
    quantidade: 1,
    dados: new Float32Array([x, y, z, esc, 0, 1, 1, 1, 0]),
  };
}

test('colisaoProps remove permanentemente colisão de rocha/árvore minerada mesmo após recarregar chunk e janela', () => {
  const col = new ColisaoProps3D();
  const lote = criarLoteRocha(12.3, 1, -8.7, 1.3);
  col.definirJanelaInicial([lote], false);
  assert.equal(col.temObstaculoNoPonto(12.3, 1, 2.5, -8.7, 0.3), true);

  // Simula mineração e remoção próxima
  assert.equal(col.removerCilindroProximo(12.3, -8.7, 0.9), true);
  assert.equal(col.temObstaculoNoPonto(12.3, 1, 2.5, -8.7, 0.3), false);

  // Recarregar a janela inicial (achatamento/voo) NÃO pode ressuscitar a colisão!
  col.definirJanelaInicial([lote], false);
  assert.equal(col.temObstaculoNoPonto(12.3, 1, 2.5, -8.7, 0.3), false);

  // Simula save carregado com outra rocha/árvore esgotada por ID
  const col2 = new ColisaoProps3D();
  const loteArv: LotePropInstancias = {
    tipo: 'pinheiro',
    quantidade: 1,
    dados: new Float32Array([20, 1, 15, 1, 0, 1, 1, 1, 0]),
  };
  col2.definirJanelaInicial([lote, loteArv], false);
  assert.equal(col2.temObstaculoNoPonto(20, 1, 3, 15, 0.3), true);
  const idArv = criarIdNodo('pinheiro', 20, 15);
  assert.equal(col2.removerPorIds([idArv]), 1);
  assert.equal(col2.temObstaculoNoPonto(20, 1, 3, 15, 0.3), false);
  // Chunk streaming com o mesmo ID também deve vir sem colisão
  col2.registrarChunk('0,0', [loteArv], 0, 0, false);
  assert.equal(col2.temObstaculoNoPonto(20, 1, 3, 15, 0.3), false);
});

test('recursosChao e coberturaGrama persistem itens da janela inicial e nunca filtram prefixo j:', () => {
  const rc = readFileSync(new URL('./recursosChao.ts', import.meta.url), 'utf8');
  const cg = readFileSync(new URL('./coberturaGrama.ts', import.meta.url), 'utf8');
  assert.ok(!rc.includes("if (!it.chaveColeta.startsWith('j:'))"));
  assert.ok(!cg.includes("if (!t.chaveColeta.startsWith('j:'))"));
  assert.match(rc, /const key = `jp:\$\{tx\},\$\{tz\}`/);
  assert.match(rc, /const key = `jm:\$\{tx\},\$\{tz\}`/);
  assert.match(cg, /const key = `jg:\$\{tx\},\$\{tz\}:\$\{q\}`/);
  assert.match(cg, /exportarColetados\(\): string\[\]/);
});

test('MenuHabilidades preenche hexágonos desbloqueados e App destaca mochila cheia em banner grande', () => {
  const mh = readFileSync(new URL('../ui/MenuHabilidades.tsx', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  const eng = readFileSync(new URL('./engine.ts', import.meta.url), 'utf8');
  assert.match(mh, /fillOpacity=\{fillOpacity\}/);
  assert.match(mh, /Desbloqueada \(preenchida\)/);
  assert.match(app, /role="alert"/);
  assert.match(app, /sm:text-3xl/);
  assert.match(eng, /Math\.round\(raioBase \/ 3\)/);
});
