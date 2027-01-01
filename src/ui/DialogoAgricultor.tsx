import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  CATALOGO_ITENS,
  ITENS_LEGUMES,
  type EstadoInventario,
  type TipoItemId,
} from '../jogo/inventarioLogica';
import {
  VALOR_VENDA_SEMENTE_AGRICULTOR,
  descreverTempoRestantePlantacao,
  type EstadoPlantacaoVila,
} from '../jogo/plantacaoVilaLogica';
import {
  MAX_MISSOES_ATIVAS,
  TOTAL_CELULAS_HORTA,
  obterRecompensaTrabalhoFazendeiro,
  type EstadoTrabalhoFazendeiro,
} from '../jogo/trabalhoFazendeiroLogica';
import {
  GradeItensPadrao,
  PainelDetalhesItemPadrao,
  SlotItemPadrao,
} from './GradeItensPadrao';
import { IconeItem } from './IconeItem';

interface DialogoAgricultorProps {
  nomeVila: string;
  plantacoes: readonly EstadoPlantacaoVila[];
  inventario: EstadoInventario;
  trabalhosAtivos?: readonly EstadoTrabalhoFazendeiro[];
  missoesAtivasCount?: number;
  maxMissoesAtivas?: number;
  onAceitarTrabalho?: (plantacaoId: string) => { sucesso: boolean; mensagem: string };
  onEntregarVegetal: (plantacaoId: string, itemId: TipoItemId) => { sucesso: boolean; mensagem: string };
  onVenderSemente?: (quantidade: number) => { sucesso: boolean; mensagem: string };
  onFechar: () => void;
}

function nomeEstagio(estagio: 0 | 1 | 2): { texto: string; cor: string } {
  if (estagio === 2) return { texto: 'Pronta para colheita', cor: 'text-emerald-300' };
  if (estagio === 1) return { texto: 'Crescendo', cor: 'text-lime-300' };
  return { texto: 'Iniciando', cor: 'text-amber-300' };
}

export const DialogoAgricultor: React.FC<DialogoAgricultorProps> = ({
  nomeVila,
  plantacoes,
  inventario,
  trabalhosAtivos = [],
  missoesAtivasCount = 0,
  maxMissoesAtivas = MAX_MISSOES_ATIVAS,
  onAceitarTrabalho,
  onEntregarVegetal,
  onVenderSemente,
  onFechar,
}) => {
  const [selecionadaId, setSelecionadaId] = useState<string>(plantacoes[0]?.id ?? 'horta_0');
  const [itemSel, setItemSel] = useState<TipoItemId | null>(null);
  const [feedback, setFeedback] = useState<string>('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyE') {
        e.preventDefault();
        onFechar();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onFechar]);

  const contagemPorItem = new Map<TipoItemId, number>();
  for (const slot of inventario.mochila) {
    if (slot && (ITENS_LEGUMES.includes(slot.itemId) || slot.itemId === 'semente')) {
      contagemPorItem.set(slot.itemId, (contagemPorItem.get(slot.itemId) ?? 0) + slot.quantidade);
    }
  }
  const itensDisponiveis: TipoItemId[] = [
    ...(onVenderSemente && (contagemPorItem.get('semente') ?? 0) > 0 ? (['semente'] as TipoItemId[]) : []),
    ...ITENS_LEGUMES.filter((id) => (contagemPorItem.get(id) ?? 0) > 0),
  ];
  const ativa = plantacoes.find((p) => p.id === selecionadaId) ?? plantacoes[0];
  const itemAtivo: TipoItemId | null =
    itemSel && itensDisponiveis.includes(itemSel) ? itemSel : (itensDisponiveis[0] ?? null);
  const totalSlots = Math.max(6, Math.ceil(itensDisponiveis.length / 6) * 6);
  const trabalhoDaHortaAtiva = ativa
    ? (trabalhosAtivos.find((t) => t.plantacaoId === ativa.id) ?? null)
    : null;
  const podeAceitarTrabalho = Boolean(
    ativa &&
      ativa.estagio === 2 &&
      ativa.celulasColhidas.length < TOTAL_CELULAS_HORTA &&
      !trabalhoDaHortaAtiva &&
      onAceitarTrabalho,
  );
  const limiteMissoesAtingido = missoesAtivasCount >= maxMissoesAtivas;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onFechar();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onFechar();
      }}
    >
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-lime-400/35 bg-[#0e161e]/96 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 bg-[#0b1219]/90 px-5 py-3.5">
          <div>
            <h2 className="font-display text-lg font-semibold text-lime-300">
              Agricultor · {nomeVila}
            </h2>
            <p className="text-xs text-slate-400">
              Aceite colheitas, entregue 1 vegetal para plantar ou venda sementes ({VALOR_VENDA_SEMENTE_AGRICULTOR} moedas/un.).
            </p>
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

        <div className="space-y-3.5 p-4">
          {/* Seleção da horta alvo */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {plantacoes.map((p, idx) => {
              const est = nomeEstagio(p.estagio);
              const ehSel = ativa?.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelecionadaId(p.id)}
                  className={`flex flex-col gap-1 rounded-xl border p-3 text-left transition ${
                    ehSel
                      ? 'border-[#f4c668] bg-[#223142]/80'
                      : 'border-white/12 bg-[#121c26]/90 hover:border-white/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold uppercase tracking-wide text-slate-200">
                      Horta {idx + 1}
                    </span>
                    <span className={`font-semibold ${est.cor}`}>{est.texto}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <IconeItem itemId={p.cultura} className="h-6 w-6 shrink-0" />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-slate-100">
                        {CATALOGO_ITENS[p.cultura].nome}
                      </div>
                      <div className="truncate text-[11px] text-slate-400">
                        {descreverTempoRestantePlantacao(p)}
                        {p.proximaCultura
                          ? ` · Próximo: ${CATALOGO_ITENS[p.proximaCultura].nome}`
                          : ''}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Trabalho de colheita quando a horta selecionada estiver pronta */}
          {ativa && trabalhoDaHortaAtiva && (
            <div className="rounded-xl border border-lime-400/40 bg-lime-950/35 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <IconeItem itemId={trabalhoDaHortaAtiva.cultura} className="h-7 w-7 shrink-0" />
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wide text-lime-300">
                      Trabalho de Colheita em Andamento
                    </div>
                    <div className="text-xs text-slate-200">
                      Colha todos os pés de {CATALOGO_ITENS[trabalhoDaHortaAtiva.cultura].nome} ({trabalhoDaHortaAtiva.progresso}/{trabalhoDaHortaAtiva.alvo} un.)
                    </div>
                  </div>
                </div>
                <span className="text-right text-[11px] font-semibold text-amber-200 tabular-nums">
                  +{trabalhoDaHortaAtiva.recompensaQtdItem}× · {trabalhoDaHortaAtiva.recompensaMoedas}m
                </span>
              </div>
              <p className="mt-1.5 text-[11px] text-lime-100/80">
                Os itens colhidos vão para o estoque da vila; ao concluir tudo você recebe a recompensa.
              </p>
            </div>
          )}

          {ativa && podeAceitarTrabalho && (() => {
            const rec = obterRecompensaTrabalhoFazendeiro(ativa.cultura);
            const restantes = TOTAL_CELULAS_HORTA - ativa.celulasColhidas.length;
            const nomeItem = CATALOGO_ITENS[ativa.cultura].nome;
            return (
              <div className="rounded-xl border border-emerald-400/45 bg-emerald-950/35 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <IconeItem itemId={ativa.cultura} className="h-8 w-8 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold uppercase tracking-wide text-emerald-300">
                        Trabalho de Colheita · {rec.raridade}
                      </div>
                      <div className="text-xs text-slate-100">
                        Colha {restantes}× {nomeItem} para a vila e receba{' '}
                        <strong className="text-lime-200">{rec.qtdItem}× {nomeItem}</strong> e{' '}
                        <strong className="text-amber-300">{rec.moedas} moedas</strong>.
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={limiteMissoesAtingido}
                    onClick={() => {
                      const res = onAceitarTrabalho?.(ativa.id);
                      if (res) setFeedback(res.mensagem);
                    }}
                    className="rounded-lg border border-emerald-300/60 bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                  >
                    Aceitar Trabalho
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-emerald-100/80">
                  Durante o trabalho, cada item colhido não vai para sua mochila; a recompensa cai ao colher tudo.
                  {limiteMissoesAtingido
                    ? ` (Limite de ${maxMissoesAtivas} missões ativas atingido.)`
                    : ''}
                </p>
              </div>
            );
          })()}

          {/* Grade Y×Y somente com ícone dos vegetais na mochila */}
          <div className="rounded-lg border border-white/10 bg-[#121c26]/90 p-3">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-300">
              Vegetais para plantio e sementes raras
            </div>
            <GradeItensPadrao colunas={6}>
              {Array.from({ length: totalSlots }, (_, i) => {
                const id = itensDisponiveis[i] ?? null;
                return (
                  <SlotItemPadrao
                    key={id ?? `vazio-${i}`}
                    itemId={id}
                    quantidade={id ? (contagemPorItem.get(id) ?? 0) : null}
                    selecionado={id !== null && itemAtivo === id}
                    tamanhoIconeClassName="h-9 w-9"
                    onClick={() => {
                      if (id) {
                        setItemSel(id);
                        setFeedback('');
                      }
                    }}
                  />
                );
              })}
            </GradeItensPadrao>
          </div>

          {/* Painel inferior obrigatório: detalhes e botão de entrega */}
          <PainelDetalhesItemPadrao alturaClassName="min-h-[142px]">
            {itemAtivo ? (() => {
              const def = CATALOGO_ITENS[itemAtivo];
              const qtd = contagemPorItem.get(itemAtivo) ?? 0;
              const ehSemente = itemAtivo === 'semente';
              const totalSementes = qtd * VALOR_VENDA_SEMENTE_AGRICULTOR;
              return (
                <div className="flex h-full flex-col justify-between gap-2.5">
                  <div className="flex items-start gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#f4c668]/30 bg-[#16222e]">
                      <IconeItem itemId={def.id} className="h-9 w-9" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="text-base font-semibold text-slate-100">{def.nome}</span>
                        <span className="text-xs text-slate-400 tabular-nums">
                          Na mochila: {qtd} un.
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-300">{def.descricao}</p>
                      {ehSemente && (
                        <p className="mt-1 text-xs font-medium text-amber-200 tabular-nums">
                          Agricultores pagam {VALOR_VENDA_SEMENTE_AGRICULTOR} moedas por semente (na loja vale 1 moeda).
                        </p>
                      )}
                      {feedback && (
                        <p className="mt-1 text-xs font-medium text-lime-300">{feedback}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                    {ehSemente && onVenderSemente ? (
                      <>
                        <span className="text-xs text-slate-400 tabular-nums">
                          Valor total disponível: {totalSementes} moedas
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const res = onVenderSemente(1);
                              setFeedback(res.mensagem);
                            }}
                            className="rounded-lg border border-amber-400/55 bg-amber-500/20 px-3.5 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/30 whitespace-nowrap"
                          >
                            Vender 1 (+{VALOR_VENDA_SEMENTE_AGRICULTOR})
                          </button>
                          {qtd > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const res = onVenderSemente(qtd);
                                setFeedback(res.mensagem);
                              }}
                              className="rounded-lg border border-amber-400/45 bg-amber-950/70 px-3.5 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-900 whitespace-nowrap"
                            >
                              Vender todas (+{totalSementes})
                            </button>
                          )}
                        </div>
                      </>
                    ) : (
                      <>
                        <span className="text-xs text-slate-400">
                          {ativa
                            ? `Destino: Horta ${plantacoes.findIndex((p) => p.id === ativa.id) + 1}`
                            : 'Selecione uma horta'}
                        </span>
                        <button
                          type="button"
                          disabled={!ativa}
                          onClick={() => {
                            if (!ativa) return;
                            const res = onEntregarVegetal(ativa.id, itemAtivo);
                            setFeedback(res.mensagem);
                          }}
                          className="rounded-lg border border-lime-400/55 bg-lime-500/20 px-4 py-1.5 text-xs font-semibold text-lime-200 transition hover:bg-lime-500/30 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                        >
                          Entregar 1 para plantio
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })() : (
              <div className="py-6 text-center text-xs text-slate-400">
                {feedback || 'Você não tem vegetais nem sementes na mochila. Colha em terrenos férteis ou compre na loja da vila.'}
              </div>
            )}
          </PainelDetalhesItemPadrao>
        </div>
      </div>
    </div>
  );
};
