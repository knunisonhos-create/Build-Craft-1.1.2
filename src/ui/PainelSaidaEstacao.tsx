import { CATALOGO_ITENS, type TipoItemId } from '../jogo/inventarioLogica';
import { MAX_SLOTS_SAIDA_ESTACAO } from '../jogo/recursosForjasLogica';
import { SlotItemPadrao } from './GradeItensPadrao';

export interface ItemSaidaEstacao {
  itemId: TipoItemId;
  quantidade: number;
}

interface PainelSaidaEstacaoProps {
  itens: ItemSaidaEstacao[];
  totalProntos: number;
  itemSelecionado?: TipoItemId | null;
  onSelecionarItem?: (itemId: TipoItemId) => void;
  onPegar: () => void;
}

/**
 * Janela lateral com 4 slots na vertical para os itens produzidos
 * e botão "Pegar" na parte inferior.
 */
export function PainelSaidaEstacao({
  itens,
  totalProntos,
  itemSelecionado = null,
  onSelecionarItem,
  onPegar,
}: PainelSaidaEstacaoProps) {
  return (
    <div
      data-painel-saida-lateral="true"
      className="flex w-[104px] shrink-0 flex-col justify-between rounded-2xl border border-orange-300/25 bg-[#0e161e]/96 p-3.5 text-slate-100 shadow-2xl"
    >
      <div className="flex flex-col items-center gap-2.5">
        <span className="text-center text-xs font-semibold tracking-wide text-[#f4c668]">
          Saída
        </span>
        <div
          data-slots-saida-vertical="4"
          className="flex w-full flex-col gap-2"
        >
          {Array.from({ length: MAX_SLOTS_SAIDA_ESTACAO }, (_, idx) => {
            const entrada = itens[idx] ?? null;
            return (
              <SlotItemPadrao
                key={entrada ? `saida-${entrada.itemId}` : `saida-vazio-${idx}`}
                itemId={entrada?.itemId ?? null}
                quantidade={entrada ? entrada.quantidade : null}
                selecionado={Boolean(entrada && itemSelecionado === entrada.itemId)}
                tamanhoIconeClassName="h-9 w-9"
                ariaLabel={
                  entrada
                    ? `Produzido: ${CATALOGO_ITENS[entrada.itemId].nome} (${entrada.quantidade} un.)`
                    : `Slot de saída vazio ${idx + 1}`
                }
                onClick={
                  entrada && onSelecionarItem
                    ? () => onSelecionarItem(entrada.itemId)
                    : undefined
                }
              />
            );
          })}
        </div>
      </div>

      <button
        type="button"
        disabled={totalProntos <= 0}
        onClick={onPegar}
        aria-label={
          totalProntos > 0
            ? `Pegar ${totalProntos} itens produzidos`
            : 'Pegar itens produzidos'
        }
        className={`mt-3 w-full rounded-lg border px-2 py-2 text-xs font-semibold transition whitespace-nowrap ${
          totalProntos > 0
            ? 'border-emerald-300/55 bg-emerald-500/25 text-emerald-100 hover:bg-emerald-500/35'
            : 'cursor-not-allowed border-white/10 bg-white/5 text-slate-500'
        }`}
      >
        Pegar
      </button>
    </div>
  );
}
