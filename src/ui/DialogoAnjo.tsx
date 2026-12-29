import { Heart, Sparkles, Swords, X, Zap } from 'lucide-react';
import {
  BENCAO_DANO_PCT,
  BENCAO_ENERGIA_VALOR,
  BENCAO_VIDA_VALOR,
  type EstadoBencaosAnjo,
  type TipoBencaoAnjo,
} from '../jogo/eventosNoturnosLogica';

export interface DialogoAnjoProps {
  aberto: boolean;
  bencaosAtuais: EstadoBencaosAnjo;
  onFechar: () => void;
  onEscolherBencao: (tipo: TipoBencaoAnjo) => void;
}

export function DialogoAnjo({
  aberto,
  bencaosAtuais,
  onFechar,
  onEscolherBencao,
}: DialogoAnjoProps) {
  if (!aberto) return null;

  const pctDano = Math.round(BENCAO_DANO_PCT * 100);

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
      <div className="w-full max-w-lg rounded-2xl border border-amber-300/45 bg-[#101420] p-5 text-slate-100 shadow-2xl">
        {/* Cabeçalho celestial */}
        <div className="flex items-center justify-between gap-3 border-b border-amber-200/15 pb-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-300/55 bg-amber-400/20 text-amber-200">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-amber-100">Anjo do Sinal Celeste</h2>
              <p className="text-xs text-slate-300">
                “Você seguiu a estrela até aqui antes do amanhecer. Escolha uma bênção permanente.”
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onFechar}
            aria-label="Fechar"
            className="rounded-lg border border-white/15 bg-white/5 p-1.5 text-slate-300 transition hover:border-amber-300/50 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Escolhas de bênção permanente */}
        <div className="mt-4 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => onEscolherBencao('vida')}
            className="group flex items-center gap-3.5 rounded-xl border border-rose-400/35 bg-rose-500/10 p-3.5 text-left transition hover:border-rose-300/70 hover:bg-rose-500/20"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-rose-300/40 bg-rose-500/20 text-rose-200">
              <Heart className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-rose-100">
                  +{BENCAO_VIDA_VALOR} de vida permanentemente
                </span>
                {bencaosAtuais.vida > 0 && (
                  <span className="text-[11px] font-medium text-amber-200 tabular-nums">
                    Atual: +{bencaosAtuais.vida * BENCAO_VIDA_VALOR}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-300">
                Amplia permanentemente sua vida máxima com corações extras dourados.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onEscolherBencao('dano')}
            className="group flex items-center gap-3.5 rounded-xl border border-amber-400/35 bg-amber-500/10 p-3.5 text-left transition hover:border-amber-300/70 hover:bg-amber-500/20"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-amber-300/40 bg-amber-500/20 text-amber-200">
              <Swords className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-amber-100">
                  +{pctDano}% de dano permanentemente
                </span>
                {bencaosAtuais.dano > 0 && (
                  <span className="text-[11px] font-medium text-amber-200 tabular-nums">
                    Atual: +{bencaosAtuais.dano * pctDano}%
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-300">
                Aumenta todo o dano causado com armas corpo a corpo, arcos e magias.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onEscolherBencao('energia')}
            className="group flex items-center gap-3.5 rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-3.5 text-left transition hover:border-emerald-300/70 hover:bg-emerald-500/20"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-emerald-300/40 bg-emerald-500/20 text-emerald-200">
              <Zap className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-emerald-100">
                  +{BENCAO_ENERGIA_VALOR} de energia permanentemente
                </span>
                {bencaosAtuais.energia > 0 && (
                  <span className="text-[11px] font-medium text-amber-200 tabular-nums">
                    Atual: +{bencaosAtuais.energia * BENCAO_ENERGIA_VALOR}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-300">
                Expande permanentemente sua reserva máxima de fôlego para correr e lutar.
              </p>
            </div>
          </button>
        </div>

        <p className="mt-3 text-center text-[11px] text-slate-400">
          Após escolher, o Anjo ascenderá de volta ao céu.
        </p>
      </div>
    </div>
  );
}
