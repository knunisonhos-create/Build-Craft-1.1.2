import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { CATALOGO_CRIATURAS, type TipoCriatura } from '../render/criaturas/catalogo';
import { URLS_TRILHAS } from './sistemaTrilha';
import {
  DIAGNOSTICO_AUDIOS_ENVIADOS,
  GANHO_MUSICA_COMBATE_BAIXO,
  GANHO_TRILHA_MONSTRO_PERTO,
  PERFIS_SONOROS_CRIATURAS,
  RAIO_TRILHA_MONSTRO_PERTO,
  URLS_ARQUIVOS_MONSTROS,
  resolverMixAmeacaCombate,
  type IdArquivoSomMonstro,
} from './sistemaSomMonstros';

test('todos os 18 arquivos de monstros/combate e 4 trilhas ambiente em OGG existem e estão mapeados', () => {
  const todosAudios = readdirSync('public/assets/aistudio').filter(
    (f) => f.endsWith('.mp3') || f.endsWith('.ogg'),
  );
  assert.equal(todosAudios.length, 22);

  const referenciados = new Set<string>(
    Object.values(URLS_ARQUIVOS_MONSTROS).map((u) => u.replace('/assets/aistudio/', '')),
  );
  for (const url of Object.values(URLS_TRILHAS)) {
    if (url.startsWith('/assets/aistudio/')) {
      referenciados.add(url.replace('/assets/aistudio/', ''));
    }
  }

  for (const arquivo of todosAudios) {
    assert.ok(arquivo.endsWith('.ogg'), `Arquivo não convertido para OGG: ${arquivo}`);
    assert.ok(referenciados.has(arquivo), `Arquivo de áudio não mapeado: ${arquivo}`);
  }

  for (const [id, url] of Object.entries(URLS_ARQUIVOS_MONSTROS)) {
    assert.ok(url.endsWith('.ogg'), `${id} deveria apontar para .ogg`);
    const pathDisco = `public${url}`;
    assert.ok(existsSync(pathDisco), `Arquivo ausente para ${id}: ${pathDisco}`);
    assert.ok(statSync(pathDisco).size > 1000, `Arquivo vazio ou corrompido: ${pathDisco}`);
  }
});

test('NENHUM monstro hostil do catálogo fica sem sons de proximidade, combate e morte', () => {
  const tiposCatalogo = Object.keys(CATALOGO_CRIATURAS) as TipoCriatura[];
  assert.equal(tiposCatalogo.length, 34);

  for (const tipo of tiposCatalogo) {
    const def = CATALOGO_CRIATURAS[tipo];
    const perfil = PERFIS_SONOROS_CRIATURAS[tipo];
    assert.ok(perfil, `Criatura sem perfil sonoro: ${tipo}`);
    assert.ok(perfil.morte.length > 0, `Criatura sem som de morte: ${tipo}`);

    if (def.comportamento === 'hostil') {
      assert.ok(
        perfil.proximidade.length > 0,
        `Monstro hostil sem som de proximidade/ambiente: ${tipo}`,
      );
      assert.ok(
        perfil.combate.length > 0,
        `Monstro hostil sem som de combate: ${tipo}`,
      );
    }

    for (const seg of [...perfil.proximidade, ...perfil.combate, ...perfil.morte]) {
      assert.ok(
        seg.arquivo in URLS_ARQUIVOS_MONSTROS,
        `Segmento aponta para arquivo inexistente: ${seg.arquivo}`,
      );
      assert.ok(seg.inicioSeg >= 0, `inicioSeg inválido em ${tipo}`);
      assert.ok(seg.duracaoSeg >= 0.4, `duracaoSeg muito curta em ${tipo}`);
    }
  }
});

test('resolverMixAmeacaCombate controla trilha de tensão por perto (raio ~40 tiles) e música baixa de combate', () => {
  assert.equal(RAIO_TRILHA_MONSTRO_PERTO, 40);

  const calmo = resolverMixAmeacaCombate({
    emJogo: true,
    jogadorMorto: false,
    pausado: false,
    distMonstroMaisProximo: 45,
    temMonstroPerseguindo: false,
    combateRecenteAtivo: false,
  });
  assert.equal(calmo.monstroPorPerto, false);
  assert.equal(calmo.emCombate, false);
  assert.equal(calmo.pesoTrilhaProximidade, 0);
  assert.equal(calmo.pesoMusicaCombate, 0);
  assert.equal(calmo.fatorAmbiente, 1);

  const perto = resolverMixAmeacaCombate({
    emJogo: true,
    jogadorMorto: false,
    pausado: false,
    distMonstroMaisProximo: 38,
    temMonstroPerseguindo: false,
    combateRecenteAtivo: false,
  });
  assert.equal(perto.monstroPorPerto, true);
  assert.equal(perto.emCombate, false);
  assert.ok(GANHO_TRILHA_MONSTRO_PERTO >= 0.85, 'trilha de suspense com inimigo perto deve tocar mais alta');
  assert.ok(perto.pesoTrilhaProximidade >= 0.5);
  assert.equal(perto.pesoMusicaCombate, 0);
  assert.ok(perto.fatorAmbiente < 0.65);

  const combate = resolverMixAmeacaCombate({
    emJogo: true,
    jogadorMorto: false,
    pausado: false,
    distMonstroMaisProximo: 7,
    temMonstroPerseguindo: true,
    combateRecenteAtivo: true,
  });
  assert.equal(combate.monstroPorPerto, true);
  assert.equal(combate.emCombate, true);
  assert.ok(combate.pesoMusicaCombate > 0.5);
  assert.ok(GANHO_MUSICA_COMBATE_BAIXO <= 0.25, 'música de combate deve tocar baixinho');

  const pausado = resolverMixAmeacaCombate({
    emJogo: true,
    jogadorMorto: false,
    pausado: true,
    distMonstroMaisProximo: 4,
    temMonstroPerseguindo: true,
    combateRecenteAtivo: true,
  });
  assert.equal(pausado.pesoMusicaCombate, 0);
  assert.equal(pausado.pesoTrilhaProximidade, 0);
});

test('diagnóstico documenta as incompatibilidades de áudio detectadas para reportar ao usuário', () => {
  const idsIncompativeis = DIAGNOSTICO_AUDIOS_ENVIADOS.filter((d) => !d.compativel).map(
    (d) => d.id as IdArquivoSomMonstro,
  );
  assert.ok(idsIncompativeis.includes('slime_negro'));
  assert.ok(idsIncompativeis.includes('som_monstro_inseto_perto'));
});
