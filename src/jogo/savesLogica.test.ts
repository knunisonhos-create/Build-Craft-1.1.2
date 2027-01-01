import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BIOMA_INICIAL_LIBERADO,
  CHAVE_SAVE_LEGADO,
  TOTAL_SLOTS_SAVE,
  analisarBiomasDesbloqueadosDosSaves,
  ehBiomaDesbloqueado,
  formatarTempoJogado,
  lerRegistroBiomasDesbloqueados,
  migrarSaveLegadoParaSlot0,
  obterChaveSlot,
  preservarBiomasAntesDeSobrescrever,
  type StorageLike,
} from './savesLogica.ts';

function criarStorageMemoria(): StorageLike & { mapa: Map<string, string> } {
  const mapa = new Map<string, string>();
  return {
    mapa,
    getItem: (k) => mapa.get(k) ?? null,
    setItem: (k, v) => {
      mapa.set(k, v);
    },
    removeItem: (k) => {
      mapa.delete(k);
    },
  };
}

test('apenas planicie inicia desbloqueado', () => {
  const st = criarStorageMemoria();
  const desbloqueados = analisarBiomasDesbloqueadosDosSaves([null, null, null], st);
  assert.equal(TOTAL_SLOTS_SAVE, 3);
  assert.equal(ehBiomaDesbloqueado(desbloqueados, BIOMA_INICIAL_LIBERADO), true);
  assert.equal(ehBiomaDesbloqueado(desbloqueados, 'deserto'), false);
  assert.equal(ehBiomaDesbloqueado(desbloqueados, 'pantano'), false);
  assert.equal(ehBiomaDesbloqueado(desbloqueados, 'floresta_sombria'), false);
  assert.deepEqual(lerRegistroBiomasDesbloqueados(st), ['planicie']);
});

test('analisa todos os 3 slots e desbloqueia biomas explorados', () => {
  const st = criarStorageMemoria();
  const desbloqueados = analisarBiomasDesbloqueadosDosSaves(
    [
      { biomaId: 'planicie', biomasExplorados: ['planicie', 'deserto'] },
      { biomaId: 'pantano', biomasExplorados: ['taiga'] },
      null,
    ],
    st,
  );
  assert.equal(ehBiomaDesbloqueado(desbloqueados, 'planicie'), true);
  assert.equal(ehBiomaDesbloqueado(desbloqueados, 'deserto'), true);
  assert.equal(ehBiomaDesbloqueado(desbloqueados, 'pantano'), true);
  assert.equal(ehBiomaDesbloqueado(desbloqueados, 'taiga'), true);
  assert.equal(ehBiomaDesbloqueado(desbloqueados, 'geleira'), false);
});

test('sobrescrever um slot preserva os biomas do save antigo', () => {
  const st = criarStorageMemoria();
  preservarBiomasAntesDeSobrescrever(
    { biomaId: 'floresta_sombria', biomasExplorados: ['terras_vulcanicas', 'geleira'] },
    st,
  );
  // Mesmo criando novo save só com planície nos 3 slots, nenhum bioma é perdido
  const aposSobrescrita = analisarBiomasDesbloqueadosDosSaves(
    [{ biomaId: 'planicie', biomasExplorados: ['planicie'] }, null, null],
    st,
  );
  assert.equal(ehBiomaDesbloqueado(aposSobrescrita, 'floresta_sombria'), true);
  assert.equal(ehBiomaDesbloqueado(aposSobrescrita, 'terras_vulcanicas'), true);
  assert.equal(ehBiomaDesbloqueado(aposSobrescrita, 'geleira'), true);
  assert.equal(ehBiomaDesbloqueado(aposSobrescrita, 'planicie'), true);
});

test('migra save legado para o slot 0 preservando biomas', () => {
  const st = criarStorageMemoria();
  st.setItem(
    CHAVE_SAVE_LEGADO,
    JSON.stringify({ biomaId: 'savana', biomasExplorados: ['savana', 'montanha_roxa'] }),
  );
  migrarSaveLegadoParaSlot0(st);
  assert.ok(st.getItem(obterChaveSlot(0)));
  const lista = lerRegistroBiomasDesbloqueados(st);
  assert.ok(lista.includes('planicie'));
  assert.ok(lista.includes('savana'));
  assert.ok(lista.includes('montanha_roxa'));
});

test('formatarTempoJogado formata segundos reais em horas e minutos', () => {
  assert.equal(formatarTempoJogado(undefined), '0h 00m');
  assert.equal(formatarTempoJogado(-10), '0h 00m');
  assert.equal(formatarTempoJogado(0), '0h 00m');
  assert.equal(formatarTempoJogado(900), '0h 15m');
  assert.equal(formatarTempoJogado(3661), '1h 01m');
  assert.equal(formatarTempoJogado(12 * 3600 + 4 * 60 + 59), '12h 04m');
});
