import { useEffect, useState } from 'react';
import { PackageCheck, Sprout, X } from 'lucide-react';
import { CATALOGO_ITENS, type TipoItemId } from '../jogo/inventarioLogica';
import {
  DESCRICAO_ESPECIALIDADE_AJUDANTE,
  NOMES_ESPECIALIDADE_AJUDANTE,
  NOMES_TAREFA_AJUDANTE,
  TAREFAS_AJUDANTE_NIVEL_4,
  ajudantePrecisaEscolherTarefa,
  calcularPrevisaoDiariaEspecialista,
  calcularQuantidadeDiariaAjudante,
  listarItensEstoqueAjudante,
  obterPeriodoDiaAjudante,
  tarefaLiberadaParaNivel,
  type EspecialidadeAjudanteVila,
  type EstadoAjudanteVila,
  type TarefaAjudanteVila,
} from '../jogo/vilaProgressoLogica';
import {
  GradeItensPadrao,
  PainelDetalhesItemPadrao,
  SlotItemPadrao,
} from './GradeItensPadrao';
import { IconeItem } from './IconeItem';

export interface DialogoAjudanteVilaProps {
  aberto: boolean;
  ajudante: EstadoAjudanteVila;
  nomeVila: string;
  nivelVila: number;
  biomaId?: string;
  hora: number;
  temFornoNaVila?: boolean;
  onFechar: () => void;
  onEscolherTarefa: (tarefa: TarefaAjudanteVila) => void;
  onColetar: () => void;
}

const DESCRICAO_TAREFA: Record<TarefaAjudanteVila, string> = {
  pedra: 'Coleta pedras à tarde pelo mapa (quantidade fixa diária por bioma).',
  fibra_grama: 'Coleta fibras vegetais à tarde (quantidade fixa diária por bioma).',
  madeira: 'Coleta madeira à tarde pelo mapa (quantidade fixa diária por bioma).',
  terra_seca: 'Vai à beira do rio com uma pá à tarde.',
  fazenda: 'Trabalha na horta e colhe legumes variados.',
};

function iconeTarefa(tarefa: TarefaAjudanteVila): TipoItemId {
  return tarefa === 'fazenda' ? 'cenoura' : tarefa;
}

function iconeEspecialidade(esp: EspecialidadeAjudanteVila): TipoItemId {
  if (esp === 'cacador') return 'carne_crua';
  if (esp === 'coletor_frutas') return 'amora_roxa';
  if (esp === 'minerador') return 'minerio_ferro';
  if (esp === 'construtor_tijolos') return 'tijolo_argila';
  return 'pedra';
}

type SelecaoAjudante =
  | { tipo: 'tarefa'; tarefa: TarefaAjudanteVila }
  | { tipo: 'estoque'; itemId: TipoItemId }
  | { tipo: 'especialidade' };

export function DialogoAjudanteVila({
  aberto,
  ajudante,
  nomeVila,
  nivelVila,
  biomaId,
  hora,
  temFornoNaVila = false,
  onFechar,
  onEscolherTarefa,
  onColetar,
}: DialogoAjudanteVilaProps) {
  const precisaEscolher = ajudantePrecisaEscolherTarefa(ajudante);
  const faltandoForno = ajudante.especialidade === 'construtor_tijolos' && !temFornoNaVila;
  const estoqueLista = listarItensEstoqueAjudante(ajudante);

  const [selecao, setSelecao] = useState<SelecaoAjudante>(() =>
    precisaEscolher
      ? { tipo: 'tarefa', tarefa: ajudante.tarefa ?? TAREFAS_AJUDANTE_NIVEL_4[0] }
      : estoqueLista.length > 0
        ? { tipo: 'estoque', itemId: estoqueLista[0].itemId }
        : { tipo: 'especialidade' },
  );

  useEffect(() => {
    if (!aberto) return;
    if (precisaEscolher) {
      setSelecao({ tipo: 'tarefa', tarefa: ajudante.tarefa ?? TAREFAS_AJUDANTE_NIVEL_4[0] });
    } else if (estoqueLista.length > 0) {
      setSelecao({ tipo: 'estoque', itemId: estoqueLista[0].itemId });
    } else {
      setSelecao({ tipo: 'especialidade' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, ajudante.id]);

  if (!aberto) return null;

  const periodo = obterPeriodoDiaAjudante(hora);
  const totalEstoque = estoqueLista.reduce((acc, it) => acc + it.quantidade, 0);
  const nomeEspecialidade = NOMES_ESPECIALIDADE_AJUDANTE[ajudante.especialidade];

  const labelPeriodo = (() => {
    if (periodo === 'noite') return 'Noite · Descansando na casa';
    if (faltandoForno) {
      return 'Parado na vila · Aguardando um forno ser construído';
    }
    if (periodo === 'manha') {
      if (ajudante.especialidade === 'construtor_tijolos') {
        return 'Manhã · Trabalhando no seu forno e entregando tijolos';
      }
      return 'Manhã · Pronto para entregar a coleta na vila';
    }
    if (ajudante.especialidade === 'cacador') {
      return 'Tarde · Caçando animais pelos arredores da vila';
    }
    if (ajudante.especialidade === 'coletor_frutas') {
      return 'Tarde · Colhendo frutas, cogumelos e ervas pela natureza';
    }
    if (ajudante.especialidade === 'minerador') {
      return 'Tarde · Procurando minérios longe da vila';
    }
    if (ajudante.especialidade === 'construtor_tijolos') {
      return 'Tarde · Pegando argila com a pá na beira do rio';
    }
    return ajudante.tarefa
      ? `Tarde · Coletando ${NOMES_TAREFA_AJUDANTE[ajudante.tarefa]}`
      : 'Tarde · Aguardando ordem';
  })();

  const estoqueItemAtivo =
    selecao.tipo === 'estoque'
      ? (estoqueLista.find((e) => e.itemId === selecao.itemId) ?? null)
      : null;

  const previsaoEsp =
    ajudante.especialidade !== 'versatil'
      ? calcularPrevisaoDiariaEspecialista(ajudante.vilaId, ajudante.especialidade, biomaId)
      : null;

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onFechar();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onFechar();
      }}
    >
      <div className="w-full max-w-2xl rounded-2xl border border-emerald-400/35 bg-[#0d1620] p-5 text-slate-100 shadow-2xl">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-400/45 bg-emerald-500/20 text-emerald-300">
              <Sprout className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-baseline gap-2">
                <h2 className="text-base font-bold text-emerald-100">
                  {ajudante.nome} · {nomeEspecialidade}
                </h2>
                <span className="text-xs text-emerald-300">
                  {nomeVila} · Nv. {nivelVila}
                </span>
              </div>
              <p className="text-xs text-slate-400">{labelPeriodo}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onFechar}
            aria-label="Fechar"
            className="rounded-lg border border-white/15 bg-white/5 p-1.5 text-slate-300 transition hover:border-[#f4c668]/50 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Grades somente-ícone */}
        {precisaEscolher ? (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-white/10 bg-[#121c26]/90 p-3">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-300">
                Tarefas disponíveis
              </div>
              <GradeItensPadrao colunas={5}>
                {TAREFAS_AJUDANTE_NIVEL_4.map((tarefa) => {
                  const liberada = tarefaLiberadaParaNivel(tarefa, nivelVila);
                  const sel = selecao.tipo === 'tarefa' && selecao.tarefa === tarefa;
                  return (
                    <SlotItemPadrao
                      key={tarefa}
                      itemId={liberada ? iconeTarefa(tarefa) : null}
                      bloqueado={!liberada}
                      selecionado={sel}
                      ariaLabel={
                        liberada
                          ? NOMES_TAREFA_AJUDANTE[tarefa]
                          : `${NOMES_TAREFA_AJUDANTE[tarefa]} (Libera no nível 4)`
                      }
                      tamanhoIconeClassName="h-9 w-9"
                      onClick={() => setSelecao({ tipo: 'tarefa', tarefa })}
                    />
                  );
                })}
              </GradeItensPadrao>
            </div>

            <div className="rounded-lg border border-white/10 bg-[#121c26]/90 p-3">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold uppercase tracking-wide text-amber-200">
                  Estoque pronto
                </span>
                <span className="text-slate-400 tabular-nums">{totalEstoque} un.</span>
              </div>
              <GradeItensPadrao colunas={5}>
                {Array.from({ length: Math.max(5, Math.ceil(estoqueLista.length / 5) * 5) }, (_, i) => {
                  const entry = estoqueLista[i] ?? null;
                  return (
                    <SlotItemPadrao
                      key={entry?.itemId ?? `vazio-${i}`}
                      itemId={entry?.itemId ?? null}
                      quantidade={entry?.quantidade ?? null}
                      selecionado={selecao.tipo === 'estoque' && entry?.itemId === selecao.itemId}
                      tamanhoIconeClassName="h-9 w-9"
                      onClick={() => {
                        if (entry) setSelecao({ tipo: 'estoque', itemId: entry.itemId });
                      }}
                    />
                  );
                })}
              </GradeItensPadrao>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="rounded-lg border border-white/10 bg-[#121c26]/90 p-3">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold uppercase tracking-wide text-amber-200">
                  Estoque pronto para retirar pela manhã
                </span>
                <span className="text-slate-400 tabular-nums">{totalEstoque} un.</span>
              </div>
              <GradeItensPadrao colunas={5}>
                {Array.from({ length: Math.max(5, Math.ceil(estoqueLista.length / 5) * 5) }, (_, i) => {
                  const entry = estoqueLista[i] ?? null;
                  return (
                    <SlotItemPadrao
                      key={entry?.itemId ?? `vazio-esp-${i}`}
                      itemId={entry?.itemId ?? null}
                      quantidade={entry?.quantidade ?? null}
                      selecionado={selecao.tipo === 'estoque' && entry?.itemId === selecao.itemId}
                      tamanhoIconeClassName="h-9 w-9"
                      onClick={() => {
                        if (entry) setSelecao({ tipo: 'estoque', itemId: entry.itemId });
                        else setSelecao({ tipo: 'especialidade' });
                      }}
                    />
                  );
                })}
              </GradeItensPadrao>
            </div>
          </div>
        )}

        {/* Painel inferior obrigatório: detalhes e ações */}
        <PainelDetalhesItemPadrao className="mt-3" alturaClassName="min-h-[160px]">
          {selecao.tipo === 'estoque' && estoqueItemAtivo ? (
            <div className="flex h-full flex-col justify-between gap-2.5">
              <div className="flex items-start gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#f4c668]/30 bg-[#16222e]">
                  <IconeItem itemId={estoqueItemAtivo.itemId} className="h-9 w-9" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-base font-semibold text-slate-100">
                    {CATALOGO_ITENS[estoqueItemAtivo.itemId].nome}
                  </div>
                  <div className="mt-0.5 text-xs text-emerald-300 tabular-nums">
                    Disponível para retirada: {estoqueItemAtivo.quantidade} un.
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {CATALOGO_ITENS[estoqueItemAtivo.itemId].descricao}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                <span className="text-xs text-slate-400 tabular-nums">
                  Total pronto na vila: {totalEstoque} un.
                </span>
                <button
                  type="button"
                  disabled={totalEstoque <= 0}
                  onClick={onColetar}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/55 bg-emerald-500/20 px-4 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                >
                  <PackageCheck className="h-4 w-4" />
                  Coletar recursos
                </button>
              </div>
            </div>
          ) : !precisaEscolher ? (
            <div className="flex h-full flex-col justify-between gap-2.5">
              <div className="flex items-start gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#f4c668]/30 bg-[#16222e]">
                  <IconeItem
                    itemId={faltandoForno ? 'forno_tijolos' : iconeEspecialidade(ajudante.especialidade)}
                    className="h-9 w-9"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-base font-semibold text-slate-100">
                      {nomeEspecialidade}
                    </span>
                    <span
                      className={`text-xs ${
                        faltandoForno ? 'font-medium text-amber-300' : 'text-emerald-300'
                      }`}
                    >
                      {faltandoForno ? 'Precisa de forno na vila' : 'Coleta automática diária'}
                    </span>
                  </div>
                  {faltandoForno ? (
                    <>
                      <p className="mt-1 text-sm font-medium text-amber-100">
                        “Construa um forno para eu poder trabalhar, meu amigo! Te recompenso com tijolos todos os dias.”
                      </p>
                      <p className="mt-1 text-xs text-slate-400">
                        Posicione um Forno de Tijolos (ou Forno Profissional) dentro da vila para liberar a entrega diária.
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="mt-0.5 text-xs text-slate-300">
                        {DESCRICAO_ESPECIALIDADE_AJUDANTE[ajudante.especialidade]}
                      </p>
                      {previsaoEsp && (
                        <p className="mt-1 text-xs font-medium text-emerald-300 tabular-nums">
                          Entrega toda manhã: {previsaoEsp.minimo}–{previsaoEsp.maximo} un./dia ·{' '}
                          {previsaoEsp.nomeRaridade}
                        </p>
                      )}
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                <span className="text-xs text-slate-400">
                  {totalEstoque > 0
                    ? `Pronto para coletar agora: ${totalEstoque} un.`
                    : faltandoForno
                      ? 'Nenhum forno encontrado dentro desta vila ainda.'
                      : 'Volte pela manhã para retirar a produção do dia.'}
                </span>
                <button
                  type="button"
                  disabled={totalEstoque <= 0}
                  onClick={onColetar}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-4 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                    totalEstoque > 0
                      ? 'border-emerald-400/55 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                      : 'cursor-not-allowed border-white/10 bg-white/5 text-slate-500'
                  }`}
                >
                  <PackageCheck className="h-4 w-4" />
                  Coletar ({totalEstoque})
                </button>
              </div>
            </div>
          ) : (() => {
            const tarefa =
              selecao.tipo === 'tarefa'
                ? selecao.tarefa
                : (ajudante.tarefa ?? TAREFAS_AJUDANTE_NIVEL_4[0]);
            const liberada = tarefaLiberadaParaNivel(tarefa, nivelVila);
            const atual = ajudante.tarefa === tarefa;
            const previsao = liberada
              ? calcularQuantidadeDiariaAjudante(ajudante.vilaId, tarefa, biomaId)
              : null;
            return (
              <div className="flex h-full flex-col justify-between gap-2.5">
                <div className="flex items-start gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#f4c668]/30 bg-[#16222e]">
                    <IconeItem itemId={iconeTarefa(tarefa)} className="h-9 w-9" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-base font-semibold text-slate-100">
                        {NOMES_TAREFA_AJUDANTE[tarefa]}
                      </span>
                      <span className="text-xs text-slate-400">
                        {liberada ? (atual ? 'Tarefa atual' : 'Disponível') : 'Libera no Nível 4'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-300">
                      {liberada
                        ? DESCRICAO_TAREFA[tarefa]
                        : 'Evolua a vila para o Nível 4 para liberar esta tarefa.'}
                    </p>
                    {previsao && (
                      <p className="mt-1 text-xs font-medium text-emerald-300 tabular-nums">
                        Estimativa fixa diária: ~{previsao.quantidade} un./dia · {previsao.nomeRaridade}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                  <button
                    type="button"
                    disabled={totalEstoque <= 0}
                    onClick={onColetar}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                      totalEstoque > 0
                        ? 'border-amber-400/50 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                        : 'cursor-not-allowed border-white/10 bg-white/5 text-slate-500'
                    }`}
                  >
                    <PackageCheck className="h-3.5 w-3.5" />
                    Coletar ({totalEstoque})
                  </button>

                  <button
                    type="button"
                    disabled={!liberada || atual}
                    onClick={() => onEscolherTarefa(tarefa)}
                    className={`rounded-lg border px-4 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                      atual
                        ? 'cursor-default border-emerald-400/45 bg-emerald-500/15 text-emerald-200'
                        : liberada
                          ? 'border-[#f4c668]/55 bg-[#f4c668]/20 text-[#f4c668] hover:bg-[#f4c668]/30'
                          : 'cursor-not-allowed border-white/10 bg-white/5 text-slate-500'
                    }`}
                  >
                    {atual ? 'Selecionada' : liberada ? 'Escolher tarefa' : 'Bloqueada'}
                  </button>
                </div>
              </div>
            );
          })()}
        </PainelDetalhesItemPadrao>
      </div>
    </div>
  );
}
