import {
  CATALOGO_ITENS,
  calcularSlotsFerramentasMax,
  ehCajadoItem,
  obterQtdConstrucaoBarra,
  obterQtdConsumivelBarra,
  type EstadoInventario,
  ehEstacaoPosicionavel,
  type IndiceConstrucao,
  type IndiceSlotArma,
  type SelecaoAtalhoEquipado,
  type TipoItemConstrucao,
  type TipoItemId,
} from '../jogo/inventarioLogica';
import { Backpack, Sparkles } from 'lucide-react';
import { DEFINICOES_FEITICOS } from '../jogo/magiaLogica';
import type { ModoConstrucao } from '../render/construcao';
import { IconeItem } from './IconeItem';

const LABEL_MODO_CONSTRUCAO: Record<ModoConstrucao, string> = {
  parede: 'Parede',
  plano: 'Plano',
  escada: 'Escada',
};

interface BarraAcoesProps {
  inventario: EstadoInventario;
  inventarioAberto?: boolean;
  modoConstrucao: boolean;
  infoConstrucao: {
    ativo: boolean;
    modo: ModoConstrucao;
    ancorado: boolean;
    altura: number;
    comprimento: number;
    custo: number;
  };
  onAlternarArma: () => void;
  onSelecionarArma?: (idx: IndiceSlotArma) => void;
  onSelecionarConsumivel: (idx: 0 | 1 | 2 | 3) => void;
  onSelecionarConstrucao: (idx: IndiceConstrucao, tipo: TipoItemConstrucao) => void;
  onDesequiparArmaAB?: (idx: IndiceSlotArma) => void;
  onDesequiparConsumivel?: (idx: 0 | 1 | 2 | 3) => void;
  onDesequiparConstrucao?: (idx: IndiceConstrucao) => void;
  onDesequiparFeitico?: (idx: 0 | 1 | 2) => void;
  recargasFeiticos?: Partial<Record<TipoItemId, number>>;
  onUsarFeitico?: (idx: 0 | 1 | 2) => void;
  atalhoSel?: SelecaoAtalhoEquipado | null;
  onSelecionarAtalho?: (sel: SelecaoAtalhoEquipado) => void;
  habilidadesAberto?: boolean;
  pontosHabilidades?: number;
  onAbrirInventario?: () => void;
  onAbrirHabilidades?: () => void;
}

export function BarraAcoes({
  inventario,
  inventarioAberto = false,
  modoConstrucao,
  infoConstrucao,
  onAlternarArma,
  onSelecionarArma,
  onSelecionarConsumivel,
  onSelecionarConstrucao,
  onDesequiparArmaAB,
  onDesequiparConsumivel,
  onDesequiparConstrucao,
  onDesequiparFeitico,
  recargasFeiticos,
  onUsarFeitico,
  atalhoSel = null,
  onSelecionarAtalho,
  habilidadesAberto = false,
  pontosHabilidades = 0,
  onAbrirInventario,
  onAbrirHabilidades,
}: BarraAcoesProps) {
  const armaAtivaId = inventario.armasAB[inventario.armaAtivaIdx] ?? inventario.equipados.arma;
  const cajadoAtivo = ehCajadoItem(armaAtivaId);
  const feiticosBarra = inventario.feiticosBarra ?? [null, null, null];
  const barraLimpa = inventario.construcaoBarra.map((id, i) =>
    id && obterQtdConstrucaoBarra(inventario, i as IndiceConstrucao) > 0 ? id : null,
  );
  const algumEquipado = barraLimpa.some((id) => id !== null);
  const tipoConstrucaoAtivo = barraLimpa[inventario.construcaoAtivaIdx] ?? null;
  const nomeConstrucao = tipoConstrucaoAtivo ? CATALOGO_ITENS[tipoConstrucaoAtivo].nome : '';
  const ehEscadaParede = tipoConstrucaoAtivo === 'escada_madeira_amarrada';
  const ehEstacao = ehEstacaoPosicionavel(tipoConstrucaoAtivo);
  const labelModo = ehEscadaParede ? 'Escada vertical' : LABEL_MODO_CONSTRUCAO[infoConstrucao.modo];
  const qtdDisponivel = tipoConstrucaoAtivo
    ? obterQtdConstrucaoBarra(inventario, inventario.construcaoAtivaIdx)
    : null;
  const faltaRecurso =
    qtdDisponivel !== null &&
    (ehEscadaParede || ehEstacao
      ? qtdDisponivel < 1
      : infoConstrucao.ancorado && infoConstrucao.custo > qtdDisponivel);

  const textoDim =
    infoConstrucao.modo === 'plano'
      ? `${Math.max(1, infoConstrucao.comprimento)}/5 tiles`
      : infoConstrucao.modo === 'escada'
        ? `${Math.max(1, infoConstrucao.comprimento)} degraus`
        : `${infoConstrucao.altura}×${Math.max(1, infoConstrucao.comprimento)}`;

  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-1.5">
      {modoConstrucao && (
        <div
          data-aviso-modo-construcao={algumEquipado ? 'item' : 'vazio'}
          className={`pointer-events-none max-w-[92vw] rounded-md border bg-[#0e161e]/92 px-3 py-1 text-center text-[11px] font-medium shadow-lg ${
            faltaRecurso
              ? 'border-red-400/60 text-red-200'
              : 'border-[#f4c668]/45 text-[#f4c668]'
          }`}
        >
          {!algumEquipado || !tipoConstrucaoAtivo ? (
            <>
              Modo construção · nenhum item equipado{' '}
              <span className="text-slate-300">
                (Equipe um tijolo, bancada ou item de construção no inventário para posicionar aqui. · C sair)
              </span>
            </>
          ) : ehEstacao ? (
            <>
              Posicionar · {nomeConstrucao}
              <span className={faltaRecurso ? ' font-bold text-red-300' : ' text-emerald-200'}>
                {' '}
                · Qtd: {qtdDisponivel ?? 0}
              </span>{' '}
              <span className="text-slate-300">
                (1–5 escolher · 3 trocar · Mire no local · Clique posicionar · C sair)
              </span>
            </>
          ) : ehEscadaParede ? (
            <>
              {labelModo} · {nomeConstrucao}
              <span className={faltaRecurso ? ' font-bold text-red-300' : ' text-emerald-200'}>
                {' '}
                · Qtd: {qtdDisponivel ?? 0}
              </span>{' '}
              <span className="text-slate-300">
                (1–5 escolher · 3 trocar · Mire na parede · Clique fixar/empilhar · C sair)
              </span>
            </>
          ) : (
            <>
              {labelModo} · {nomeConstrucao} · {textoDim}
              <span className={faltaRecurso ? ' font-bold text-red-300' : ' text-emerald-200'}>
                {' '}
                · Qtd: {qtdDisponivel ?? 0}
                {infoConstrucao.ancorado && infoConstrucao.custo > 0 ? ` · Custo: ${infoConstrucao.custo}` : ''}
              </span>{' '}
              <span className="text-slate-300">
                (V modo · T altura · 1–5 escolher · 3 trocar ·{' '}
                {infoConstrucao.ancorado ? 'Mover/olhar · Clique confirmar' : 'Clique ancorar'} · C
                sair)
              </span>
            </>
          )}
        </div>
      )}

      <div className="flex items-center gap-3 rounded-xl border border-slate-200/15 bg-[#0e161e]/88 px-2.5 py-2 shadow-2xl">
        {/* Grupo 1: Equipamento A..D (tecla 1 alterna; Cinto amplia para 4 slots) */}
        <div className="flex items-center gap-1.5" aria-label="Equipamento A e B">
          {(calcularSlotsFerramentasMax(inventario) === 4 ? ([0, 1, 2, 3] as const) : ([0, 1] as const)).map((idx) => {
            const letraSlot = ['A', 'B', 'C', 'D'][idx];
            const itemId = inventario.armasAB[idx] ?? null;
            const ativo = !modoConstrucao && inventario.armaAtivaIdx === idx;
            const selecionadoInv =
              inventarioAberto && atalhoSel?.tipo === 'arma' && atalhoSel.idx === idx;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  if (inventarioAberto && itemId && onSelecionarAtalho) {
                    onSelecionarAtalho({ tipo: 'arma', idx });
                    return;
                  }
                  if (onSelecionarArma) onSelecionarArma(idx);
                  else onAlternarArma();
                }}
                onContextMenu={(e) => {
                  if (!itemId || !onDesequiparArmaAB) return;
                  e.preventDefault();
                  e.stopPropagation();
                  onDesequiparArmaAB(idx);
                }}
                title={
                  itemId
                    ? inventarioAberto
                      ? `${CATALOGO_ITENS[itemId].nome} · Arma ${letraSlot} (Clique ver detalhes · Clique dir. desequipar)`
                      : `${CATALOGO_ITENS[itemId].nome} · Arma ${letraSlot} (Tecla 1 · Clique dir. desequipar)`
                    : `Arma ${letraSlot} (Tecla 1)`
                }
                className={`relative flex h-12 w-12 items-center justify-center rounded-lg border transition ${
                  selecionadoInv
                    ? 'border-[#f4c668] bg-[#2a3b4f] ring-2 ring-[#f4c668]/50 shadow-[0_0_12px_rgba(244,198,104,0.4)]'
                    : ativo
                      ? 'border-[#f4c668] bg-[#223142] shadow-[0_0_10px_rgba(244,198,104,0.28)]'
                      : 'border-white/15 bg-[#0b1219]/85 hover:border-white/30'
                }`}
              >
                {itemId ? (
                  <>
                    <IconeItem itemId={itemId} className="h-7 w-7" />
                    {CATALOGO_ITENS[itemId].durabilidadeMax && (
                      <div className="absolute inset-x-1 bottom-0.5 h-1 overflow-hidden rounded-full bg-black/75">
                        <div
                          className="h-full bg-emerald-400"
                          style={{
                            width: `${Math.max(
                              0,
                              Math.min(
                                100,
                                ((inventario.armasABDur[idx] ??
                                  CATALOGO_ITENS[itemId].durabilidadeMax!) /
                                  CATALOGO_ITENS[itemId].durabilidadeMax!) *
                                  100,
                              ),
                            )}%`,
                          }}
                        />
                      </div>
                    )}
                  </>
                ) : (
                  <span className="text-xs font-bold text-slate-500">
                    {letraSlot}
                  </span>
                )}
                <span className="absolute left-1 top-0.5 text-[9px] font-bold text-slate-300">
                  {letraSlot}
                </span>
                {idx === 0 && (
                  <span className="absolute bottom-0.5 right-1 text-[8px] font-semibold text-slate-400">
                    1
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Pequeno vão entre equipamentos e consumíveis */}
        <div className="h-8 w-px bg-white/15" aria-hidden="true" />

        {/* Grupo 2: Quando cajado ativo, sempre 3 atalhos fixos de feitiço (ignora o cinto); senão, 4 consumíveis */}
        {cajadoAtivo ? (
          <div className="flex items-center gap-1.5" aria-label="Feitiços do cajado">
            {([0, 1, 2] as const).map((idx) => {
              const itemId = feiticosBarra[idx] ?? null;
              const defF = itemId ? DEFINICOES_FEITICOS[itemId] : undefined;
              const rem = itemId ? Math.max(0, recargasFeiticos?.[itemId] ?? 0) : 0;
              const emRecarga = rem > 0.05;
              const ativo = !modoConstrucao && (inventario.feiticoAtivoIdx ?? 0) === idx;
              const selecionadoInv =
                inventarioAberto && atalhoSel?.tipo === 'feitico' && atalhoSel.idx === idx;
              const tecla = idx === 0 ? '2' : idx === 1 ? '3' : '4';
              return (
                <div key={idx} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      if (inventarioAberto && itemId && onSelecionarAtalho) {
                        onSelecionarAtalho({ tipo: 'feitico', idx });
                        return;
                      }
                      onUsarFeitico?.(idx);
                    }}
                    onContextMenu={(e) => {
                      if (!itemId || !onDesequiparFeitico) return;
                      e.preventDefault();
                      e.stopPropagation();
                      onDesequiparFeitico(idx);
                    }}
                    title={
                      itemId && defF
                        ? `${defF.nome} (${defF.energia} energia · ${defF.recargaSeg}s recarga) — ${defF.efeito} · Clique dir. desequipar`
                        : `Atalho de feitiço ${idx + 1} vazio: equipe um feitiço no inventário`
                    }
                    className={`relative flex h-12 w-12 items-center justify-center rounded-lg border transition ${
                      selecionadoInv
                        ? 'border-[#f4c668] bg-[#2e2046] ring-2 ring-[#f4c668]/50 shadow-[0_0_12px_rgba(244,198,104,0.4)]'
                        : emRecarga
                          ? 'border-violet-400/35 bg-[#121020]/90 opacity-75'
                          : ativo
                            ? 'border-violet-300 bg-[#251a3a] shadow-[0_0_10px_rgba(167,139,250,0.32)]'
                            : 'border-violet-300/25 bg-[#121020]/85 hover:border-violet-300/60'
                    }`}
                  >
                    {itemId ? (
                      <>
                        <IconeItem itemId={itemId} className="h-7 w-7" />
                        {emRecarga && (
                          <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/65 text-xs font-bold text-violet-200 tabular-nums">
                            {Math.ceil(rem)}s
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-[10px] font-semibold text-violet-300/50">F{idx + 1}</span>
                    )}
                    <span className="absolute bottom-0.5 left-1 text-[8px] font-semibold text-violet-300/80">
                      {tecla}
                    </span>
                  </button>
                  {inventarioAberto && itemId && onDesequiparFeitico && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDesequiparFeitico(idx);
                      }}
                      title={`Devolver ${defF?.nome ?? 'feitiço'} para a mochila`}
                      aria-label={`Desequipar feitiço ${idx + 1}`}
                      className="absolute -left-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full border border-white/25 bg-[#16222e] text-[10px] font-bold leading-none text-slate-200 hover:border-rose-300 hover:bg-rose-900/90 hover:text-white"
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex items-center gap-1.5" aria-label="Consumíveis">
            {([0, 1, 2, 3] as const).map((idx) => {
              const itemId = inventario.consumiveisBarra[idx];
              const qtd = obterQtdConsumivelBarra(inventario, idx);
              const ocupado = !!itemId && qtd > 0;
              const ativo = !modoConstrucao && inventario.consumivelAtivoIdx === idx;
              const selecionadoInv =
                inventarioAberto && atalhoSel?.tipo === 'consumivel' && atalhoSel.idx === idx;
              return (
                <div key={idx} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      if (inventarioAberto && ocupado && onSelecionarAtalho) {
                        onSelecionarAtalho({ tipo: 'consumivel', idx });
                        return;
                      }
                      onSelecionarConsumivel(idx);
                    }}
                    onContextMenu={(e) => {
                      if (!ocupado || !onDesequiparConsumivel) return;
                      e.preventDefault();
                      e.stopPropagation();
                      onDesequiparConsumivel(idx);
                    }}
                    title={
                      ocupado
                        ? inventarioAberto
                          ? `${CATALOGO_ITENS[itemId].nome} ×${qtd} (Clique ver detalhes · Clique dir. desequipar)`
                          : `${CATALOGO_ITENS[itemId].nome} ×${qtd} (Tecla 2 alterna · E usa · Clique dir. desequipar)`
                        : 'Slot de consumível vazio (Tecla 2)'
                    }
                    className={`relative flex h-12 w-12 items-center justify-center rounded-lg border transition ${
                      selecionadoInv
                        ? 'border-[#f4c668] bg-[#1e3533] ring-2 ring-[#f4c668]/50 shadow-[0_0_12px_rgba(244,198,104,0.4)]'
                        : ativo
                          ? 'border-emerald-300 bg-[#1a2c2b] shadow-[0_0_10px_rgba(110,231,183,0.22)]'
                          : 'border-white/15 bg-[#0b1219]/85 hover:border-white/30'
                    }`}
                  >
                    {ocupado && (
                      <>
                        <IconeItem itemId={itemId} className="h-7 w-7" />
                        <span className="absolute right-1 top-0.5 text-[10px] font-bold text-[#f4c668]">
                          {qtd}
                        </span>
                      </>
                    )}
                    {idx === 0 && (
                      <span className="absolute bottom-0.5 left-1 text-[8px] font-semibold text-slate-400">
                        2
                      </span>
                    )}
                    {ativo && (
                      <span className="absolute bottom-0.5 right-1 text-[8px] font-bold text-emerald-300">
                        E
                      </span>
                    )}
                  </button>
                  {inventarioAberto && ocupado && onDesequiparConsumivel && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDesequiparConsumivel(idx);
                      }}
                      title={`Devolver ${CATALOGO_ITENS[itemId].nome} para a mochila`}
                      aria-label={`Desequipar consumível ${idx + 1}`}
                      className="absolute -left-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full border border-white/25 bg-[#16222e] text-[10px] font-bold leading-none text-slate-200 hover:border-rose-300 hover:bg-rose-900/90 hover:text-white"
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Pequeno vão entre consumíveis e construção */}
        <div className="h-8 w-px bg-white/15" aria-hidden="true" />

        {/* Grupo 3: 5 atalhos de construção (só itens equipados no inventário; C abre o modo construção) */}
        <div className="flex items-center gap-1.5" aria-label="Construção" data-atalhos-construcao="equipados">
          {([0, 1, 2, 3, 4] as const).map((idx) => {
            const tipo = barraLimpa[idx];
            const ativo = modoConstrucao && !!tipo && inventario.construcaoAtivaIdx === idx;
            const selecionadoInv =
              inventarioAberto && atalhoSel?.tipo === 'construcao' && atalhoSel.idx === idx;
            const qtd = tipo ? obterQtdConstrucaoBarra(inventario, idx) : 0;
            return (
              <div key={idx} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    if (inventarioAberto && tipo && onSelecionarAtalho) {
                      onSelecionarAtalho({ tipo: 'construcao', idx });
                      return;
                    }
                    if (tipo && !inventarioAberto) onSelecionarConstrucao(idx, tipo);
                  }}
                  onContextMenu={(e) => {
                    if (!tipo || !onDesequiparConstrucao) return;
                    e.preventDefault();
                    e.stopPropagation();
                    onDesequiparConstrucao(idx);
                  }}
                  title={
                    tipo
                      ? inventarioAberto
                        ? `${CATALOGO_ITENS[tipo].nome} ×${qtd} (Clique ver detalhes · Clique dir. desequipar)`
                        : `${CATALOGO_ITENS[tipo].nome} ×${qtd} (C abre o modo construção · ${idx + 1} escolhe · Clique dir. desequipar)`
                      : `Atalho de construção ${idx + 1} vazio: equipe um tijolo, bancada ou item de construção no inventário`
                  }
                  className={`relative flex h-12 w-12 items-center justify-center rounded-lg border transition ${
                    selecionadoInv
                      ? 'border-[#f4c668] bg-[#302718] ring-2 ring-[#f4c668]/50 shadow-[0_0_12px_rgba(244,198,104,0.4)]'
                      : ativo
                        ? 'border-[#f4c668] bg-[#2a2217] shadow-[0_0_10px_rgba(244,198,104,0.3)]'
                        : 'border-white/15 bg-[#0b1219]/85 hover:border-white/30'
                  }`}
                >
                  {tipo ? (
                    <>
                      <IconeItem itemId={tipo} className="h-7 w-7" />
                      <span className="absolute right-1 top-0.5 text-[10px] font-bold text-[#f4c668]">{qtd}</span>
                    </>
                  ) : (
                    <span className="text-[10px] text-slate-600">{idx + 1}</span>
                  )}
                  {idx === 0 && (
                    <span className="absolute bottom-0.5 left-1 text-[8px] font-semibold text-slate-400">
                      C
                    </span>
                  )}
                  {ativo && (
                    <span className="absolute bottom-0.5 right-1 text-[8px] font-bold text-[#f4c668]">
                      {idx + 1}
                    </span>
                  )}
                </button>
                {inventarioAberto && tipo && onDesequiparConstrucao && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDesequiparConstrucao(idx);
                    }}
                    title={`Devolver ${CATALOGO_ITENS[tipo].nome} para a mochila`}
                    aria-label={`Desequipar construção ${idx + 1}`}
                    className="absolute -left-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full border border-white/25 bg-[#16222e] text-[10px] font-bold leading-none text-slate-200 hover:border-rose-300 hover:bg-rose-900/90 hover:text-white"
                  >
                    ×
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {(onAbrirInventario || onAbrirHabilidades) && (
          <>
            <div className="h-8 w-px bg-white/15" aria-hidden="true" />
            <div className="flex items-center gap-1.5" aria-label="Inventário e Habilidades">
              {onAbrirInventario && (
                <button
                  type="button"
                  data-sfx="menu_open"
                  onClick={onAbrirInventario}
                  title="Inventário (Q) · Criar itens (F)"
                  aria-label="Abrir inventário"
                  className={`relative flex h-12 w-12 items-center justify-center rounded-lg border transition ${
                    inventarioAberto
                      ? 'border-[#f4c668] bg-[#223142] text-[#f4c668] shadow-[0_0_10px_rgba(244,198,104,0.28)]'
                      : 'border-white/15 bg-[#0b1219]/85 text-slate-200 hover:border-[#f4c668]/60 hover:text-[#f4c668]'
                  }`}
                >
                  <Backpack className="h-6 w-6" />
                  <span className="absolute bottom-0.5 left-1 text-[8px] font-semibold text-slate-400">
                    Q
                  </span>
                </button>
              )}

              {onAbrirHabilidades && (
                <button
                  type="button"
                  data-sfx="menu_open"
                  onClick={onAbrirHabilidades}
                  title={
                    pontosHabilidades > 0
                      ? `Habilidades (H) · ${pontosHabilidades} ponto${pontosHabilidades === 1 ? '' : 's'} disponível${pontosHabilidades === 1 ? '' : 'is'}`
                      : 'Árvore de Habilidades (H)'
                  }
                  aria-label="Abrir habilidades"
                  className={`relative flex h-12 w-12 items-center justify-center rounded-lg border transition ${
                    habilidadesAberto
                      ? 'border-[#f4c668] bg-[#2a2315] text-[#fef08a] shadow-[0_0_12px_rgba(244,198,104,0.38)]'
                      : pontosHabilidades > 0
                        ? 'border-[#f4c668]/75 bg-[#201c13]/92 text-[#f4c668] shadow-[0_0_10px_rgba(244,198,104,0.24)] hover:border-[#fde047]'
                        : 'border-white/15 bg-[#0b1219]/85 text-slate-200 hover:border-[#f4c668]/60 hover:text-[#f4c668]'
                  }`}
                >
                  <Sparkles className="h-6 w-6" />
                  <span className="absolute bottom-0.5 left-1 text-[8px] font-semibold text-slate-400">
                    H
                  </span>
                  {pontosHabilidades > 0 && (
                    <span
                      data-pontos-habilidade-hud={pontosHabilidades}
                      className="absolute -right-1 -top-1 flex min-w-[18px] items-center justify-center rounded-full border border-[#0e161e] bg-[#f4c668] px-1 py-0.5 text-[10px] font-black leading-none text-slate-950 shadow"
                    >
                      {pontosHabilidades}
                    </span>
                  )}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
