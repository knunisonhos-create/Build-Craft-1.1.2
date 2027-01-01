import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CATALOGO_ITENS,
  ITENS_LEGUMES,
  criarEstadoInventarioInicial,
  contarItemNaMochila,
} from './inventarioLogica';
import { temSpritePixelArt } from '../ui/pixelArtSprites';
import {
  DIAS_REPOSICAO_MORTE_ALDEAO,
  ITENS_CACADOR,
  ITENS_COLETOR_FRUTAS,
  ITENS_CONSTRUTOR_TIJOLOS,
  ITENS_MINERADOR,
  NIVEL_MAXIMO_DESBLOQUEIO_VILA,
  RAIO_MAX_EXPLORACAO_AJUDANTE,
  RAIO_MIN_EXPLORACAO_AJUDANTE,
  XP_PERDA_MORTE_ALDEAO,
  ajudantePrecisaEscolherTarefa,
  avancarTempoVila,
  calcularPontoExploracaoAjudante,
  calcularQuantidadeDiariaAjudante,
  chaveNpcAjudante,
  coletarEstoqueAjudante,
  concederXpVila,
  contarGuardasEsperadosPorNivel,
  criarProgressoVilaInicial,
  definirTarefaAjudante,
  deveMostrarTrianguloVerdeAjudante,
  obterDescricaoProximoNivelVila,
  obterModoRotinaAjudanteColeta,
  obterPeriodoDiaAjudante,
  opcoesTarefaAjudante,
  registrarMorteAldeaoVila,
  sanitizarEstadoProgressoVilas,
  simularColetaAjudantes,
  totalItensEstoqueAjudante,
  xpParaProximoNivelVila,
} from './vilaProgressoLogica';

test('todos os 10 legumes existem no catálogo com sprites pixel art 16x16 válidos', () => {
  const esperados = [
    'cenoura',
    'batata',
    'beterraba',
    'abobora',
    'pepino',
    'tomate',
    'brocolis',
    'arroz',
    'feijao',
    'trigo',
  ];
  assert.equal(ITENS_LEGUMES.length, 10);
  for (const id of esperados) {
    assert.ok(ITENS_LEGUMES.includes(id as (typeof ITENS_LEGUMES)[number]));
    const def = CATALOGO_ITENS[id as keyof typeof CATALOGO_ITENS];
    assert.ok(def, `legume ausente: ${id}`);
    assert.equal(def.categoriaEconomia, 'alimento');
    assert.ok(def.valorBase > 0);
    assert.equal(temSpritePixelArt(def.id), true, `sprite ausente para ${id}`);
  }
});

test('cada vila mantém esquema de missões, XP, nível e casas extras independentes', () => {
  const principal = criarProgressoVilaInicial('principal', 'Vila Principal', 'seed-vilas-1', 10, 10);
  const outra = criarProgressoVilaInicial('outra', 'Vila Vizinha', 'seed-vilas-1', 210, 190);

  assert.equal(principal.nivel, 1);
  assert.equal(outra.nivel, 1);
  assert.notEqual(principal.missao.missao?.id, outra.missao.missao?.id);

  // Evoluir apenas a vila principal não afeta a outra vila
  const up = concederXpVila(principal, xpParaProximoNivelVila(1));
  assert.equal(up.subiuNivel, true);
  assert.equal(up.vila.nivel, 2);
  assert.equal(up.vila.casasExtras, 1);
  assert.equal(up.vila.ajudantes.length, 0);
  assert.equal(outra.nivel, 1);
  assert.equal(outra.casasExtras, 0);
});

test('nível 3 libera 1º ajudante com 3 opções; nível 4 libera 2º ajudante com Terra e Fazenda', () => {
  let vila = criarProgressoVilaInicial('principal', 'Vila Principal', 'seed-ajud', 0, 0);

  // Subir até Nível 3 (100 + 150 = 250 XP)
  const r3 = concederXpVila(vila, 250);
  vila = r3.vila;
  assert.equal(vila.nivel, 3);
  assert.equal(vila.casasExtras, 2);
  assert.equal(vila.ajudantes.length, 1);
  assert.deepEqual([...opcoesTarefaAjudante(vila.nivel)], ['pedra', 'fibra_grama', 'madeira']);

  // No nível 3, Terra e Fazenda ainda estão bloqueadas
  const bloqTerra = definirTarefaAjudante(vila, vila.ajudantes[0].id, 'terra_seca');
  assert.equal(bloqTerra.ok, false);
  const bloqFaz = definirTarefaAjudante(vila, vila.ajudantes[0].id, 'fazenda');
  assert.equal(bloqFaz.ok, false);

  // Pedra funciona no nível 3
  const okPedra = definirTarefaAjudante(vila, vila.ajudantes[0].id, 'pedra');
  assert.equal(okPedra.ok, true);
  vila = okPedra.vila;

  // Subir para Nível 4 (+200 XP): libera Terra/Fazenda no versátil + Caçador e Coletor de Frutas automáticos
  const r4 = concederXpVila(vila, 200);
  vila = r4.vila;
  assert.equal(vila.nivel, 4);
  assert.equal(vila.casasExtras, 3);
  assert.equal(vila.ajudantes.length, 3);
  assert.deepEqual(
    vila.ajudantes.map((a) => a.especialidade),
    ['versatil', 'cacador', 'coletor_frutas'],
  );
  assert.equal(ajudantePrecisaEscolherTarefa(vila.ajudantes[0]), true);
  assert.equal(ajudantePrecisaEscolherTarefa(vila.ajudantes[1]), false);
  assert.equal(ajudantePrecisaEscolherTarefa(vila.ajudantes[2]), false);
  assert.deepEqual([...opcoesTarefaAjudante(vila.nivel)], [
    'pedra',
    'fibra_grama',
    'madeira',
    'terra_seca',
    'fazenda',
  ]);

  // Agora Terra e Fazenda liberam para o versátil; especialistas automáticos dispensam escolha
  const okTerra = definirTarefaAjudante(vila, vila.ajudantes[0].id, 'terra_seca');
  assert.equal(okTerra.ok, true);
  vila = okTerra.vila;
  const bloqEsp = definirTarefaAjudante(vila, vila.ajudantes[1].id, 'fazenda');
  assert.equal(bloqEsp.ok, false);

  // Manhã sem coleta anterior não tem estoque
  assert.equal(obterPeriodoDiaAjudante(8), 'manha');
  assert.equal(obterPeriodoDiaAjudante(15), 'tarde');
  assert.equal(obterPeriodoDiaAjudante(21), 'noite');

  // Tarde acumula terra para o versátil, 1-3 carnes para o caçador e 1-5 frutas para o coletor
  vila = simularColetaAjudantes(vila, 15, 1);
  const qtdVersatil = vila.ajudantes[0].estoque.terra_seca ?? 0;
  assert.ok(qtdVersatil >= 5 && qtdVersatil <= 20, `versátil fora da faixa 5-20: ${qtdVersatil}`);
  const totalCacador = totalItensEstoqueAjudante(vila.ajudantes[1]);
  assert.ok(totalCacador >= 1 && totalCacador <= 3, `caçador fora da faixa 1-3: ${totalCacador}`);
  for (const id of Object.keys(vila.ajudantes[1].estoque)) {
    assert.ok(ITENS_CACADOR.includes(id as (typeof ITENS_CACADOR)[number]));
  }
  const totalColetor = totalItensEstoqueAjudante(vila.ajudantes[2]);
  assert.ok(totalColetor >= 1 && totalColetor <= 5, `coletor fora da faixa 1-5: ${totalColetor}`);
  for (const id of Object.keys(vila.ajudantes[2].estoque)) {
    assert.ok(ITENS_COLETOR_FRUTAS.includes(id as (typeof ITENS_COLETOR_FRUTAS)[number]));
  }

  // Na manhã seguinte, o triângulo verde '!' aparece para indicar coleta pronta
  assert.equal(deveMostrarTrianguloVerdeAjudante(vila.ajudantes[0], 8), true);
  assert.equal(deveMostrarTrianguloVerdeAjudante(vila.ajudantes[1], 8), true);
  assert.equal(deveMostrarTrianguloVerdeAjudante(vila.ajudantes[2], 8), true);

  // Coletar recursos transfere para a mochila
  const inv0 = criarEstadoInventarioInicial();
  const cTerra = coletarEstoqueAjudante(vila, vila.ajudantes[0].id, inv0);
  assert.ok(contarItemNaMochila(cTerra.inv, 'terra_seca') > 0);
  assert.equal(totalItensEstoqueAjudante(cTerra.vila.ajudantes[0]), 0);

  const cCacador = coletarEstoqueAjudante(cTerra.vila, cTerra.vila.ajudantes[1].id, cTerra.inv);
  assert.ok(cCacador.coletados.length >= 1);
  const cColetor = coletarEstoqueAjudante(cCacador.vila, cCacador.vila.ajudantes[2].id, cCacador.inv);
  assert.ok(cColetor.coletados.length >= 1);
});

test('avancarTempoVila vira dia dormindo e acumula coleta da tarde do dia anterior', () => {
  let vila = concederXpVila(
    criarProgressoVilaInicial('principal', 'Vila Principal', 'seed-sono', 0, 0),
    250,
  ).vila;
  vila = definirTarefaAjudante(vila, vila.ajudantes[0].id, 'madeira').vila;
  const av = avancarTempoVila(vila, 22, 9, 'seed-sono', 0, 0);
  assert.equal(av.novoDia, true);
  assert.ok((av.vila.ajudantes[0].estoque.madeira ?? 0) > 0);
  const salvo = sanitizarEstadoProgressoVilas(JSON.parse(JSON.stringify({ principal: av.vila })));
  assert.ok(salvo?.principal);
  assert.equal(salvo!.principal.nivel, 3);
  assert.equal(salvo!.principal.ajudantes.length, 1);
});

test('produção diária fixa dos ajudantes varia por bioma e raridade regional sem simular coleta', () => {
  const madeiraFloresta = calcularQuantidadeDiariaAjudante('principal', 'madeira', 'floresta_tropical');
  const madeiraDeserto = calcularQuantidadeDiariaAjudante('principal', 'madeira', 'deserto');
  assert.ok(madeiraFloresta.quantidade > madeiraDeserto.quantidade);
  assert.equal(madeiraFloresta.raridade, 'abundante');
  assert.equal(madeiraDeserto.raridade, 'raro');

  const pedraMontanha = calcularQuantidadeDiariaAjudante('principal', 'pedra', 'montanha_roxa');
  const pedraPantano = calcularQuantidadeDiariaAjudante('principal', 'pedra', 'pantano');
  assert.ok(pedraMontanha.quantidade > pedraPantano.quantidade);

  const fazendaPlanicie = calcularQuantidadeDiariaAjudante('principal', 'fazenda', 'planicie');
  const fazendaGeleira = calcularQuantidadeDiariaAjudante('principal', 'fazenda', 'geleira');
  assert.ok(fazendaPlanicie.quantidade > fazendaGeleira.quantidade);

  for (const bioma of ['floresta_tropical', 'deserto', 'montanha_roxa', 'pantano', 'planicie', 'geleira']) {
    for (const tarefa of ['pedra', 'fibra_grama', 'madeira', 'terra_seca', 'fazenda'] as const) {
      const prev = calcularQuantidadeDiariaAjudante('principal', tarefa, bioma);
      assert.ok(
        prev.quantidade >= 5 && prev.quantidade <= 20,
        `${tarefa} em ${bioma} fora de 5-20: ${prev.quantidade}`,
      );
    }
  }

  // Persistência do bioma na vila e entrega da quantidade fixa da tabela
  let vila = concederXpVila(
    criarProgressoVilaInicial('principal', 'Vila Floresta', 'seed-bioma', 0, 0),
    250,
  ).vila;
  vila = definirTarefaAjudante(vila, vila.ajudantes[0].id, 'madeira').vila;
  const av = avancarTempoVila(vila, 11, 4, 'seed-bioma', 0, 0, undefined, 'floresta_tropical');
  assert.equal(av.vila.biomaId, 'floresta_tropical');
  assert.equal(av.vila.ajudantes[0].estoque.madeira, madeiraFloresta.quantidade);
  const salvo = sanitizarEstadoProgressoVilas(JSON.parse(JSON.stringify({ principal: av.vila })));
  assert.equal(salvo?.principal.biomaId, 'floresta_tropical');
});

test('níveis 5, 6, 7 e 8 liberam soldados, Minerador, Construtor de Tijolos (exige forno) e muralha no nível 8', () => {
  assert.equal(NIVEL_MAXIMO_DESBLOQUEIO_VILA, 8);
  assert.deepEqual(contarGuardasEsperadosPorNivel(1), { dia: 0, noite: 1, total: 1 });
  assert.deepEqual(contarGuardasEsperadosPorNivel(3), { dia: 1, noite: 1, total: 2 });
  assert.deepEqual(contarGuardasEsperadosPorNivel(5), { dia: 2, noite: 3, total: 5 });
  assert.deepEqual(contarGuardasEsperadosPorNivel(8), { dia: 2, noite: 3, total: 5 });

  let vila = criarProgressoVilaInicial('principal', 'Vila Principal', 'seed-n58', 0, 0);
  // Nv 1->2 (100), 2->3 (150), 3->4 (200), 4->5 (250), 5->6 (300), 6->7 (350) = 1350 XP
  vila = concederXpVila(vila, 1350).vila;
  assert.equal(vila.nivel, 7);
  assert.equal(vila.casasExtras, 6);
  assert.equal(vila.plantacoes.length, 2);
  assert.deepEqual(
    vila.ajudantes.map((a) => a.especialidade),
    ['versatil', 'cacador', 'coletor_frutas', 'minerador', 'construtor_tijolos'],
  );
  assert.ok(obterDescricaoProximoNivelVila(7).includes('Nível 8'));

  // Sem forno construído na vila: Construtor de Tijolos mostra exclamação de dia e não produz tijolos
  const construtorSemForno = vila.ajudantes.find((a) => a.especialidade === 'construtor_tijolos')!;
  assert.equal(deveMostrarTrianguloVerdeAjudante(construtorSemForno, 10, false), true);
  assert.equal(deveMostrarTrianguloVerdeAjudante(construtorSemForno, 15, false), true);
  assert.equal(deveMostrarTrianguloVerdeAjudante(construtorSemForno, 22, false), false);

  vila = simularColetaAjudantes(vila, 15, 2, 0, 'montanha_roxa', false);
  const minerador = vila.ajudantes.find((a) => a.especialidade === 'minerador')!;
  let construtor = vila.ajudantes.find((a) => a.especialidade === 'construtor_tijolos')!;
  assert.ok(totalItensEstoqueAjudante(minerador) >= 2);
  for (const id of Object.keys(minerador.estoque)) {
    assert.ok(ITENS_MINERADOR.includes(id as (typeof ITENS_MINERADOR)[number]));
  }
  assert.equal(totalItensEstoqueAjudante(construtor), 0);

  // Com forno construído na vila: Construtor de Tijolos passa a produzir tijolos
  assert.equal(deveMostrarTrianguloVerdeAjudante(construtor, 15, true), false);
  vila = simularColetaAjudantes(vila, 15, 3, 0, 'montanha_roxa', true);
  construtor = vila.ajudantes.find((a) => a.especialidade === 'construtor_tijolos')!;
  assert.ok(totalItensEstoqueAjudante(construtor) >= 5);
  for (const id of Object.keys(construtor.estoque)) {
    assert.ok(ITENS_CONSTRUTOR_TIJOLOS.includes(id as (typeof ITENS_CONSTRUTOR_TIJOLOS)[number]));
  }

  // Nível 7->8 (+400 XP)
  vila = concederXpVila(vila, 400).vila;
  assert.equal(vila.nivel, 8);
  assert.equal(vila.casasExtras, 7);
});

test('morte de aldeão por monstro perde XP da vila, pausa produção e repõe NPC após 2 dias', () => {
  let vila = concederXpVila(
    criarProgressoVilaInicial('principal', 'Vila Principal', 'seed-morte', 0, 0),
    530, // Nível 4 + 80 XP acumulados
  ).vila;
  assert.equal(vila.nivel, 4);
  assert.equal(vila.xp, 80);

  const cacador = vila.ajudantes.find((a) => a.especialidade === 'cacador')!;
  const chaveCacador = chaveNpcAjudante('principal', cacador.id);

  const morte = registrarMorteAldeaoVila(vila, chaveCacador, cacador.nome);
  assert.equal(morte.registrado, true);
  assert.equal(morte.xpPerdido, XP_PERDA_MORTE_ALDEAO);
  assert.equal(morte.vila.xp, 80 - XP_PERDA_MORTE_ALDEAO);
  assert.equal(morte.vila.mortosPendentesReposicao.length, 1);
  assert.equal(morte.vila.mortosPendentesReposicao[0].diasRestantes, DIAS_REPOSICAO_MORTE_ALDEAO);

  // Enquanto morto, ajudante não acumula entrega
  const tardeMorto = simularColetaAjudantes(morte.vila, 15, 1);
  const cacadorMorto = tardeMorto.ajudantes.find((a) => a.id === cacador.id)!;
  assert.equal(totalItensEstoqueAjudante(cacadorMorto), 0);

  // Passa 1 dia: ainda resta 1 dia para o substituto chegar
  const dia1 = avancarTempoVila(tardeMorto, 22, 9, 'seed-morte', 0, 0);
  assert.equal(dia1.novoDia, true);
  assert.equal(dia1.substitutosChegados.length, 0);
  assert.equal(dia1.vila.mortosPendentesReposicao[0].diasRestantes, 1);

  // Passa o 2º dia: substituto chega na vila
  const dia2 = avancarTempoVila(dia1.vila, 22, 9, 'seed-morte', 0, 0);
  assert.equal(dia2.novoDia, true);
  assert.deepEqual(dia2.substitutosChegados, [cacador.nome]);
  assert.equal(dia2.vila.mortosPendentesReposicao.length, 0);
});

test('morte duplicada do mesmo NPC não desconta XP duas vezes nem reinicia o prazo de 2 dias', () => {
  const base = concederXpVila(
    criarProgressoVilaInicial('principal', 'Vila Principal', 'seed-dup', 0, 0),
    80,
  ).vila;

  const primeira = registrarMorteAldeaoVila(base, 'principal:morador:8', 'Aldeão da Missão');
  assert.equal(primeira.registrado, true);
  assert.equal(primeira.xpPerdido, XP_PERDA_MORTE_ALDEAO);
  assert.equal(primeira.vila.xp, 80 - XP_PERDA_MORTE_ALDEAO);

  // Avança 1 dia para restar 1 dia
  const apos1Dia = avancarTempoVila(primeira.vila, 23, 2, 'seed-dup', 0, 0);
  assert.equal(apos1Dia.vila.mortosPendentesReposicao[0].diasRestantes, 1);

  // Registrar morte novamente para a mesma chave não altera nada
  const duplicada = registrarMorteAldeaoVila(apos1Dia.vila, 'principal:morador:8', 'Aldeão da Missão');
  assert.equal(duplicada.registrado, false);
  assert.equal(duplicada.xpPerdido, 0);
  assert.equal(duplicada.vila, apos1Dia.vila);
  assert.equal(duplicada.vila.xp, 80 - XP_PERDA_MORTE_ALDEAO);
  assert.equal(duplicada.vila.mortosPendentesReposicao[0].diasRestantes, 1);
});

test('dormir 2 dias ou virar meia-noite com ponto flutuante repõe NPCs de principal e outra vila em exatamente 2 dias', () => {
  const principal = criarProgressoVilaInicial('principal', 'Vila Principal', 'seed-2d', 0, 0);
  const outra = criarProgressoVilaInicial('outra', 'Vila Vizinha', 'seed-2d', 200, 180);

  const m1 = registrarMorteAldeaoVila(principal, 'principal:guarda_dia:0', 'Guarda Diurno').vila;
  const m2 = registrarMorteAldeaoVila(outra, 'outra:morador:0', 'Aldeão Vizinho').vila;

  // Avanço de 48h (2 dias diretos) repõe imediatamente
  const repPrincipal = avancarTempoVila(m1, 10, 48, 'seed-2d', 0, 0);
  assert.deepEqual(repPrincipal.substitutosChegados, ['Guarda Diurno']);
  assert.equal(repPrincipal.vila.mortosPendentesReposicao.length, 0);

  // Virada exata da meia-noite com soma sujeita a imprecisão IEEE-754 (23.9 + 0.1)
  const outraDia1 = avancarTempoVila(m2, 23.9, 0.1, 'seed-2d', 200, 180);
  assert.equal(outraDia1.novoDia, true);
  assert.equal(outraDia1.substitutosChegados.length, 0);
  assert.equal(outraDia1.vila.mortosPendentesReposicao[0].diasRestantes, 1);

  const outraDia2 = avancarTempoVila(outraDia1.vila, 23.9, 0.1, 'seed-2d', 200, 180);
  assert.equal(outraDia2.novoDia, true);
  assert.deepEqual(outraDia2.substitutosChegados, ['Aldeão Vizinho']);
  assert.equal(outraDia2.vila.mortosPendentesReposicao.length, 0);
});

test('sanitizarEstadoProgressoVilas deduplica NPCs mortos e limita prazo restante ao máximo de 2 dias', () => {
  const vila = criarProgressoVilaInicial('outra', 'Vila Vizinha', 'seed-san', 120, 90);
  const salvo = {
    outra: {
      ...vila,
      mortosPendentesReposicao: [
        { npcChave: 'outra:morador:1', nomeNpc: 'Aldeã', diasRestantes: 5 },
        { npcChave: 'outra:morador:1', nomeNpc: 'Duplicada', diasRestantes: 1 },
        { npcChave: 'outra:morador:0', nomeNpc: 'Mensageiro', diasRestantes: 1 },
      ],
    },
  };

  const san = sanitizarEstadoProgressoVilas(salvo);
  assert.ok(san?.outra);
  assert.equal(san.outra.mortosPendentesReposicao.length, 2);
  assert.equal(san.outra.mortosPendentesReposicao[0].npcChave, 'outra:morador:1');
  assert.equal(san.outra.mortosPendentesReposicao[0].diasRestantes, DIAS_REPOSICAO_MORTE_ALDEAO);
  assert.equal(san.outra.mortosPendentesReposicao[1].npcChave, 'outra:morador:0');
  assert.equal(san.outra.mortosPendentesReposicao[1].diasRestantes, 1);
});

test('ajudante de coleta fica parado na vila pela manhã e explora ao redor até 100 tiles à tarde', () => {
  assert.equal(RAIO_MAX_EXPLORACAO_AJUDANTE, 100);
  // Manhã (06:00 às 11:59): sempre parado na vila independente da tarefa
  for (const tarefa of [null, 'pedra', 'madeira', 'fibra_grama', 'terra_seca', 'fazenda'] as const) {
    assert.equal(obterModoRotinaAjudanteColeta(6, tarefa), 'parado_vila');
    assert.equal(obterModoRotinaAjudanteColeta(9.5, tarefa), 'parado_vila');
    assert.equal(obterModoRotinaAjudanteColeta(11.9, tarefa), 'parado_vila');
  }

  // Tarde (12:00 às 18:29): explora cenário até 100 tiles para coleta (ou sem tarefa definida)
  for (const tarefa of [null, 'pedra', 'madeira', 'fibra_grama'] as const) {
    assert.equal(obterModoRotinaAjudanteColeta(12, tarefa), 'explorar_100');
    assert.equal(obterModoRotinaAjudanteColeta(15.5, tarefa), 'explorar_100');
    assert.equal(obterModoRotinaAjudanteColeta(18.4, tarefa), 'explorar_100');
  }
  assert.equal(obterModoRotinaAjudanteColeta(14, 'fazenda'), 'horta');
  assert.equal(obterModoRotinaAjudanteColeta(14, 'terra_seca'), 'beira_rio');
  assert.equal(obterModoRotinaAjudanteColeta(20, 'pedra'), 'noite');

  // Pontos sorteados ficam entre RAIO_MIN_EXPLORACAO_AJUDANTE e 100 tiles da vila
  const pMin = calcularPontoExploracaoAjudante(50, -30, 0, 0);
  const pMax = calcularPontoExploracaoAjudante(50, -30, Math.PI * 0.75, 1);
  assert.equal(Math.round(Math.hypot(pMin.x - 50, pMin.z - -30)), RAIO_MIN_EXPLORACAO_AJUDANTE);
  assert.equal(Math.round(Math.hypot(pMax.x - 50, pMax.z - -30)), 100);
});

