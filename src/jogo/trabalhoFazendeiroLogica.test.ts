import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_MISSOES_ATIVAS,
  TOTAL_CELULAS_HORTA,
  concluirPlantacaoPorTrabalho,
  contarMissoesAtivasTotal,
  criarTrabalhoFazendeiro,
  limparTrabalhosPlantacoesInvalidas,
  montarListaMissoesAtivasHud,
  obterPlantacaoProntaParaTrabalho,
  obterRecompensaTrabalhoFazendeiro,
  registrarColheitaTrabalhoFazendeiro,
  sanitizarTrabalhosFazendeiro,
} from './trabalhoFazendeiroLogica';
import type { EstadoPlantacaoVila } from './plantacaoVilaLogica';

test('recompensa de trabalho do fazendeiro varia conforme raridade e sempre inclui 4 unidades', () => {
  const trigo = obterRecompensaTrabalhoFazendeiro('trigo');
  const cenoura = obterRecompensaTrabalhoFazendeiro('cenoura');
  const arroz = obterRecompensaTrabalhoFazendeiro('arroz');
  const brocolis = obterRecompensaTrabalhoFazendeiro('brocolis');
  const abobora = obterRecompensaTrabalhoFazendeiro('abobora');

  assert.equal(trigo.qtdItem, 4);
  assert.equal(abobora.qtdItem, 4);
  assert.ok(trigo.moedas < cenoura.moedas);
  assert.ok(cenoura.moedas < arroz.moedas);
  assert.ok(arroz.moedas < brocolis.moedas);
  assert.ok(brocolis.moedas < abobora.moedas);
});

test('ciclo completo de colheita do fazendeiro só conclui ao colher todos os itens', () => {
  const plant: EstadoPlantacaoVila = {
    id: 'horta_0',
    cultura: 'abobora',
    proximaCultura: 'cenoura',
    estagio: 2,
    horasNoEstagio: 4,
    celulasColhidas: [0, 1],
  };

  assert.equal(obterPlantacaoProntaParaTrabalho([plant], [], 'principal')?.id, 'horta_0');
  const job = criarTrabalhoFazendeiro('principal', 'Vila Principal', plant);
  assert.ok(job);
  assert.equal(job.alvo, TOTAL_CELULAS_HORTA - 2);
  assert.equal(job.recompensaQtdItem, 4);
  assert.equal(job.recompensaMoedas, 100);

  let lista = [job];
  assert.equal(obterPlantacaoProntaParaTrabalho([plant], lista, 'principal'), null);

  for (let i = 1; i < job.alvo; i++) {
    const r = registrarColheitaTrabalhoFazendeiro(lista, 'principal', 'horta_0', 2 + i);
    assert.equal(r.concluido, false);
    lista = r.trabalhos;
  }
  const final = registrarColheitaTrabalhoFazendeiro(
    lista,
    'principal',
    'horta_0',
    TOTAL_CELULAS_HORTA,
  );
  assert.equal(final.concluido, true);
  assert.equal(final.trabalhos.length, 0);
  assert.equal(final.trabalhoConcluido?.recompensaQtdItem, 4);

  const reset = concluirPlantacaoPorTrabalho([plant], 'horta_0');
  assert.equal(reset[0].estagio, 0);
  assert.equal(reset[0].celulasColhidas.length, 0);
  assert.equal(reset[0].cultura, 'cenoura');
  assert.equal(reset[0].proximaCultura, null);
});

test('lista HUD empilha até 4 missões simultâneas (vila 1, vila 2, fazendeiro e evento)', () => {
  const makeVila = (vilaId: string, nomeVila: string, idMissao: string) => ({
    vilaId,
    nomeVila,
    nivel: 1,
    xp: 0,
    casasExtras: 0,
    missao: {
      diaAtual: 1,
      horasAcumuladas: 0,
      status: 'ativa' as const,
      missao: {
        id: idMissao,
        diaGerada: 1,
        nivel: 1 as const,
        tipo: 'eliminar_goblins' as const,
        titulo: `Missão ${nomeVila}`,
        historia: '',
        pedidoResumo: 'Derrote goblins',
        recompensaMoedas: 20,
        progresso: 1,
        alvo: 3,
      },
    },
    ajudantes: [],
    plantacoes: [],
    mortosPendentesReposicao: [],
  });

  const progressoVilas = {
    principal: makeVila('principal', 'Vila 1', 'm1'),
    outra: makeVila('outra', 'Vila 2', 'm2'),
    extra: makeVila('extra', 'Vila 3', 'm3'),
  };
  const job = criarTrabalhoFazendeiro('principal', 'Vila 1', {
    id: 'horta_0',
    cultura: 'cenoura',
    proximaCultura: null,
    estagio: 2,
    horasNoEstagio: 0,
    celulasColhidas: [],
  })!;
  const ataqueMock = {
    ultimoDiaAtaque: 2,
    diaHoraSorteada: 2,
    horaAtaqueDia: 14,
    ataqueAtivo: true,
    vilaId: 'principal',
    origemX: 200,
    origemZ: 0,
    anguloRad: 0,
    direcaoTexto: 'Leste',
    totalInimigos: 6,
    derrotados: 2,
  };
  const lista = montarListaMissoesAtivasHud({
    progressoVilas,
    trabalhosFazendeiro: [job],
    ataqueVila: ataqueMock,
  });

  assert.equal(lista.length, MAX_MISSOES_ATIVAS);
  assert.equal(contarMissoesAtivasTotal({ progressoVilas, trabalhosFazendeiro: [job] }), 4);
  assert.deepEqual(
    lista.map((x) => x.categoria),
    ['vila', 'vila', 'vila', 'fazendeiro'],
  );

  // Sem a 3ª vila, exibe exatamente: vila 1, vila 2, fazendeiro, evento
  const lista4 = montarListaMissoesAtivasHud({
    progressoVilas: { principal: progressoVilas.principal, outra: progressoVilas.outra },
    trabalhosFazendeiro: [job],
    ataqueVila: ataqueMock,
  });
  assert.deepEqual(
    lista4.map((x) => x.categoria),
    ['vila', 'vila', 'fazendeiro', 'evento'],
  );

  // Sanitização + limpeza de trabalho inválido
  const san = sanitizarTrabalhosFazendeiro([job, { invalid: true }]);
  assert.equal(san.length, 1);
  const limp = limparTrabalhosPlantacoesInvalidas(san, progressoVilas);
  assert.equal(limp.removidos.length, 1);
  assert.equal(limp.trabalhos.length, 0);
});
