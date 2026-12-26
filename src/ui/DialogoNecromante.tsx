import { useEffect, useState } from 'react';
import { Skull, Sparkles, X } from 'lucide-react';
import {
  OSSOS_AMALDICOADOS_POR_AJUDANTE,
} from '../jogo/casaNecromanteLogica';
import {
  CATALOGO_ITENS,
  contarItemNaMochila,
  type EstadoInventario,
  type TipoItemId,
} from '../jogo/inventarioLogica';
import {
  GradeItensPadrao,
  PainelDetalhesItemPadrao,
  SlotItemPadrao,
} from './GradeItensPadrao';
import { IconeItem } from './IconeItem';

export interface DialogoNecromanteProps {
  aberto: boolean;
  inventario: EstadoInventario;
  onFechar: () => void;
  onTrocar: () => { ok: boolean; mensagem: string };
}

export function DialogoNecromante({
  aberto,
  inventario,
  onFechar,
  onTrocar,
}: DialogoNecromanteProps) {
  const [selecionado, setSelecionado] = useState<TipoItemId | null>('esqueleto_ajudante');
  const [feedback, setFeedback] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    if (!aberto) return;
    setSelecionado('esqueleto_ajudante');
    setFeedback(null);
  }, [aberto]);

  if (!aberto) return null;

  const qtdOssos = contarItemNaMochila(inventario, 'osso_amaldicoado');
  const qtdAjudanteMochila =
    contarItemNaMochila(inventario, 'esqueleto_ajudante') +
    (inventario.equipados.pet === 'esqueleto_ajudante' || inventario.equipados.adorno === 'esqueleto_ajudante' ? 1 : 0);
  const podeConstruir = qtdOssos >= OSSOS_AMALDICOADOS_POR_AJUDANTE;
  const itemAjudante = CATALOGO_ITENS.esqueleto_ajudante;
  const itemOsso = CATALOGO_ITENS.osso_amaldicoado;

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onFechar();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onFechar();
      }}
    >
      <div className="w-full max-w-xl rounded-2xl border border-purple-400/35 bg-[#0d121d] p-5 text-slate-100 shadow-2xl">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-purple-400/45 bg-purple-500/20 text-purple-300">
              <Skull className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-purple-100">Necromante da Torre</h2>
              <p className="text-xs text-slate-400">
                “Se quiser ter um ajudante esqueleto, eu posso construí-lo para você.”
              </p>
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

        {/* Grade quadrada Y×Y somente com ícones (sem texto/botões nos slots) */}
        <div className="mt-4 rounded-lg border border-white/10 bg-[#121826]/90 p-3">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold uppercase tracking-wide text-purple-200">
              Ritual de Construção
            </span>
            <span className="text-slate-400 tabular-nums">
              Ossos Amaldiçoados: {qtdOssos} / {OSSOS_AMALDICOADOS_POR_AJUDANTE}
            </span>
          </div>
          <GradeItensPadrao colunas={3}>
            <SlotItemPadrao
              itemId="esqueleto_ajudante"
              quantidade={qtdAjudanteMochila > 0 ? qtdAjudanteMochila : null}
              selecionado={selecionado === 'esqueleto_ajudante'}
              semRecursos={!podeConstruir}
              tamanhoIconeClassName="h-10 w-10"
              onClick={() => setSelecionado('esqueleto_ajudante')}
            />
            <SlotItemPadrao
              itemId="osso_amaldicoado"
              quantidade={qtdOssos}
              selecionado={selecionado === 'osso_amaldicoado'}
              semRecursos={qtdOssos < OSSOS_AMALDICOADOS_POR_AJUDANTE}
              tamanhoIconeClassName="h-10 w-10"
              onClick={() => setSelecionado('osso_amaldicoado')}
            />
            <SlotItemPadrao itemId={null} />
          </GradeItensPadrao>
        </div>

        {/* Painel inferior dedicado para detalhes, requisitos e botão de ação */}
        <PainelDetalhesItemPadrao className="mt-3" alturaClassName="min-h-[192px]">
          {selecionado === 'osso_amaldicoado' ? (
            <div className="flex h-full flex-col justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-purple-400/35 bg-[#161c2e]">
                  <IconeItem itemId="osso_amaldicoado" className="h-9 w-9" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-base font-semibold text-slate-100">
                      {itemOsso.nome}
                    </span>
                    <span className="text-xs text-purple-300 tabular-nums">
                      Na mochila: {qtdOssos} un. · Peso {itemOsso.peso.toFixed(1)} kg
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-300">{itemOsso.descricao}</p>
                  <p className="mt-1.5 text-xs text-slate-400">
                    Dica: esqueletos derrotados pelo mundo têm chance de deixar Ossos Amaldiçoados.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                <span className="text-xs text-slate-400">
                  Selecione o Ajudante Esqueleto na grade para iniciar o ritual.
                </span>
                <button
                  type="button"
                  onClick={() => setSelecionado('esqueleto_ajudante')}
                  className="rounded-lg border border-purple-400/50 bg-purple-500/20 px-3.5 py-1.5 text-xs font-semibold text-purple-200 transition hover:bg-purple-500/30 whitespace-nowrap"
                >
                  Ver Ajudante Esqueleto
                </button>
              </div>
            </div>
          ) : (
            <div className="flex h-full flex-col justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-purple-400/35 bg-[#161c2e]">
                  <IconeItem itemId="esqueleto_ajudante" className="h-9 w-9" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-base font-semibold text-slate-100">
                      {itemAjudante.nome}
                    </span>
                    <span className="text-xs text-purple-300">
                      Equipável no slot de Pet
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-300">{itemAjudante.descricao}</p>
                  <p className="mt-1.5 rounded-md border border-purple-400/25 bg-purple-950/35 px-2.5 py-1.5 text-xs text-purple-100">
                    “Traga-me {OSSOS_AMALDICOADOS_POR_AJUDANTE} ossos amaldiçoados dos esqueletos e eu
                    construo seu ajudante esqueleto. Quando equipado no slot de Pet, ele seguirá você
                    e lutará ao seu lado.”
                  </p>
                </div>
              </div>

              <div className="space-y-2 border-t border-white/10 pt-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-[#141c29]">
                      <IconeItem itemId="osso_amaldicoado" className="h-5 w-5" />
                    </span>
                    <span
                      className={`font-medium tabular-nums ${
                        podeConstruir ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {itemOsso.nome}: {qtdOssos} / {OSSOS_AMALDICOADOS_POR_AJUDANTE}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={!podeConstruir}
                    onClick={() => {
                      const res = onTrocar();
                      setFeedback({ ok: res.ok, texto: res.mensagem });
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-4 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                      podeConstruir
                        ? 'border-purple-400/60 bg-purple-500/25 text-purple-100 hover:bg-purple-500/35'
                        : 'cursor-not-allowed border-white/10 bg-white/5 text-slate-500'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Construir Ajudante Esqueleto
                  </button>
                </div>

                {feedback && (
                  <p
                    className={`text-xs font-medium ${
                      feedback.ok ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {feedback.texto}
                  </p>
                )}
              </div>
            </div>
          )}
        </PainelDetalhesItemPadrao>
      </div>
    </div>
  );
}
