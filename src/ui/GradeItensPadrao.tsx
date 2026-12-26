import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { CATALOGO_ITENS, type TipoItemId } from '../jogo/inventarioLogica';
import { IconeItem } from './IconeItem';

export type ColunasGradePadrao = 3 | 4 | 5 | 6 | 7;

const CLASSES_COLUNAS: Record<ColunasGradePadrao, string> = {
  3: 'grid-cols-3',
  4: 'grid-cols-4',
  5: 'grid-cols-5',
  6: 'grid-cols-6',
  7: 'grid-cols-7',
};

export interface SlotItemPadraoProps {
  /** Item exibido no slot. Quando null/undefined, o slot fica vazio. */
  itemId?: TipoItemId | null;
  /** Quantidade exibida no canto do slot quando informada. */
  quantidade?: number | null;
  selecionado?: boolean;
  /** Slot travado (ex.: mochila insuficiente ou recurso ainda não liberado). */
  bloqueado?: boolean;
  /** Atenua visualmente o ícone sem inserir texto (ex.: esgotado). */
  indisponivel?: boolean;
  /** Destaca o slot de criação com fundo levemente avermelhado quando faltam recursos. */
  semRecursos?: boolean;
  /** Título nativo opcional para acessibilidade (não exibe texto dentro do slot). */
  ariaLabel?: string;
  tamanhoIconeClassName?: string;
  onClick?: () => void;
  onDoubleClick?: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

/**
 * Slot padrão obrigatório (ver /REGRAS_UI_MENUS.md):
 * renderiza o ícone do item e, quando informada, a quantidade no canto inferior direito.
 */
export function SlotItemPadrao({
  itemId,
  quantidade,
  selecionado = false,
  bloqueado = false,
  indisponivel = false,
  semRecursos = false,
  ariaLabel,
  tamanhoIconeClassName = 'h-10 w-10',
  onClick,
  onDoubleClick,
  onMouseEnter,
  onMouseLeave,
}: SlotItemPadraoProps) {
  const def = itemId ? CATALOGO_ITENS[itemId] : null;
  const label = ariaLabel ?? def?.nome ?? (bloqueado ? 'Slot bloqueado' : 'Slot vazio');
  const mostrarQtd = def && typeof quantidade === 'number' && Number.isFinite(quantidade);

  if (bloqueado && !def) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        aria-pressed={selecionado}
        title={label}
        className={`relative flex aspect-square items-center justify-center rounded-lg border transition ${
          selecionado
            ? 'border-[#f4c668] bg-[#1a222c] text-slate-500'
            : 'border-black/80 bg-[#020406]/95 text-slate-700 shadow-inner hover:border-white/20'
        }`}
      >
        <Lock className="h-4 w-4 opacity-40" />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      aria-label={label}
      aria-pressed={selecionado}
      title={label}
      className={`relative flex aspect-square items-center justify-center rounded-lg border p-1 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f4c668]/70 ${
        selecionado
          ? semRecursos && def
            ? 'border-[#f4c668] bg-[#3a1a20]'
            : 'border-[#f4c668] bg-[#223142]'
          : def
            ? semRecursos
              ? 'border-rose-400/35 bg-[#2a1418]/90 hover:border-rose-300/60'
              : 'border-white/20 bg-[#0f1a24] hover:border-white/45'
            : 'border-white/12 bg-[#0b141c]/90 hover:border-white/25'
      }`}
    >
      {def && (
        <span
          className={`flex items-center justify-center ${
            indisponivel
              ? 'opacity-40 grayscale-[35%]'
              : semRecursos
                ? 'opacity-65 grayscale-[20%]'
                : ''
          }`}
        >
          <IconeItem itemId={def.id} className={tamanhoIconeClassName} />
        </span>
      )}
      {mostrarQtd && (
        <span
          data-qtd-slot={quantidade}
          className={`pointer-events-none absolute bottom-0.5 right-0.5 rounded bg-[#060b10]/85 px-1 py-[1px] text-[10px] font-bold leading-none tabular-nums ${
            quantidade > 0 ? 'text-[#f4c668]' : 'text-slate-400'
          }`}
        >
          {quantidade}
        </span>
      )}
    </button>
  );
}

export interface GradeItensPadraoProps {
  colunas: ColunasGradePadrao;
  className?: string;
  children: ReactNode;
}

/** Container padrão em grade Y×Y para slots de itens. */
export function GradeItensPadrao({ colunas, className = '', children }: GradeItensPadraoProps) {
  return (
    <div
      className={`grid ${CLASSES_COLUNAS[colunas]} gap-2 content-start ${className}`.trim()}
    >
      {children}
    </div>
  );
}

export interface PainelDetalhesItemPadraoProps {
  className?: string;
  alturaClassName?: string;
  children: ReactNode;
}

/**
 * Painel inferior obrigatório para detalhes e botões de interação do item selecionado.
 */
export function PainelDetalhesItemPadrao({
  className = '',
  alturaClassName = 'min-h-[168px]',
  children,
}: PainelDetalhesItemPadraoProps) {
  return (
    <div
      data-card-detalhes="altura-fixa"
      className={`scroll-fino overflow-y-auto rounded-lg border border-white/10 bg-[#0b1219]/92 p-3.5 ${alturaClassName} ${className}`.trim()}
    >
      {children}
    </div>
  );
}
