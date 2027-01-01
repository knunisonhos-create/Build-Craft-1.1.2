import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Home,
  MapPin,
  ScrollText,
  ShieldAlert,
  SkipForward,
  Sparkles,
  UserRound,
  X,
  XCircle,
} from 'lucide-react';
import {
  contarPosseParaRequisitoTutorial,
  missaoProntaParaEntrega,
  type EstadoMissoesEvento,
} from '../jogo/missoesEventoLogica';
import { contarItemNaMochila, type EstadoInventario, type TipoItemId } from '../jogo/inventarioLogica';
import {
  obterDescricaoProximoNivelVila,
  xpParaProximoNivelVila,
  xpRecompensaMissao,
} from '../jogo/vilaProgressoLogica';

export interface AcaoDialogoPersonalizado {
  id: string;
  label: string;
  variante?: 'primario' | 'secundario' | 'perigo';
  desabilitado?: boolean;
  onClick: () => void;
}

export interface DialogoPersonalizadoMissao {
  titulo: string;
  subtitulo?: string;
  selo?: string;
  fala: string;
  aviso?: string;
  resumoExtra?: string;
  acoes: readonly AcaoDialogoPersonalizado[];
}

export interface DialogoMissaoEventoProps {
  aberto: boolean;
  estado: EstadoMissoesEvento;
  inventario: EstadoInventario;
  estacoesPresentes?: ReadonlySet<TipoItemId>;
  nomeVila?: string;
  nivelVila?: number;
  xpVila?: number;
  xpProximoNivel?: number;
  dialogoPersonalizado?: DialogoPersonalizadoMissao;
  onFechar: () => void;
  onAceitar: () => void;
  onResgatar: () => void;
  onPularTutorial?: () => void;
  onDesistir?: () => void;
  onAbrirMapa?: () => void;
}

export function DialogoMissaoEvento({
  aberto,
  estado,
  inventario,
  estacoesPresentes,
  nomeVila = 'Vila Principal',
  nivelVila = 1,
  xpVila = 0,
  xpProximoNivel,
  dialogoPersonalizado,
  onFechar,
  onAceitar,
  onResgatar,
  onPularTutorial,
  onDesistir,
  onAbrirMapa,
}: DialogoMissaoEventoProps) {
  const [confirmandoDesistencia, setConfirmandoDesistencia] = useState(false);

  useEffect(() => {
    setConfirmandoDesistencia(false);
  }, [aberto, estado.status, estado.missao?.id]);

  if (!aberto) return null;

  if (dialogoPersonalizado) {
    return (
      <div
        className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
        onClick={(e) => {
          if (e.target === e.currentTarget) onFechar();
        }}
      >
        <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-amber-300/30 bg-[#0d1620] p-5 text-slate-100 shadow-2xl">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200/10 pb-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/15 text-amber-300">
                <UserRound className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-amber-100">
                    {dialogoPersonalizado.titulo}
                  </h2>
                  {dialogoPersonalizado.selo && (
                    <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-200">
                      {dialogoPersonalizado.selo}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400">
                  {dialogoPersonalizado.subtitulo ?? nomeVila}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onFechar}
              className="rounded-lg border border-slate-200/15 bg-slate-800/80 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
              title="Fechar (ESC)"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 rounded-xl border border-amber-200/15 bg-[#121e2b] p-4">
            <p className="text-sm leading-relaxed text-amber-50/95">
              “{dialogoPersonalizado.fala}”
            </p>
            {dialogoPersonalizado.aviso && (
              <p className="mt-2.5 text-xs font-medium text-amber-300">
                {dialogoPersonalizado.aviso}
              </p>
            )}
          </div>

          {dialogoPersonalizado.resumoExtra && (
            <div className="mt-3 rounded-xl border border-slate-200/10 bg-[#0a1119] px-3.5 py-2.5 text-xs font-medium text-slate-200">
              {dialogoPersonalizado.resumoExtra}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            {dialogoPersonalizado.acoes.map((acao) => {
              const cls =
                acao.variante === 'perigo'
                  ? 'rounded-xl border border-rose-300/45 bg-rose-600 px-4 py-2 text-sm font-bold text-white shadow-lg hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-45'
                  : acao.variante === 'primario'
                    ? 'rounded-xl border border-amber-300/40 bg-amber-500 px-4 py-2 text-sm font-bold text-slate-950 shadow-lg hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-45'
                    : 'rounded-xl border border-slate-200/15 bg-slate-800/80 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-45';
              return (
                <button
                  key={acao.id}
                  type="button"
                  disabled={acao.desabilitado}
                  onClick={acao.onClick}
                  className={cls}
                >
                  {acao.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  const missao = estado.missao;
  const pronta = missaoProntaParaEntrega(estado, inventario, estacoesPresentes);
  const xpNecessario = xpProximoNivel ?? xpParaProximoNivelVila(nivelVila);
  const pctXp = Math.min(100, Math.round((xpVila / Math.max(1, xpNecessario)) * 100));
  const xpMissao = missao ? (missao.xpRecompensa ?? xpRecompensaMissao(missao.nivel)) : 0;

  const progressoAtual = (() => {
    if (!missao) return 0;
    if ((missao.tipo === 'trazer_carne' || missao.tipo === 'coletar_argila_rio') && missao.itemAlvo) {
      return Math.min(missao.alvo, contarItemNaMochila(inventario, missao.itemAlvo));
    }
    return Math.min(missao.alvo, missao.progresso);
  })();

  const dicaMapa = missao?.areaMapa
    ? missao.areaMapa.tipoVisual === 'chefe'
      ? 'Alvo de Nível 3 (vermelho) marcado no minimapa e no mapa (M)'
      : missao.areaMapa.tipoVisual === 'escolta'
        ? 'Pessoa para resgate (roxo) marcada no minimapa e no mapa (M)'
        : missao.areaMapa.tipoVisual === 'area_laranja'
          ? 'Área laranja marcada no minimapa e no mapa (M)'
          : missao.areaMapa.tipoVisual === 'coleta_recurso'
            ? 'Área verde de coleta marcada no minimapa e no mapa (M)'
            : missao.areaMapa.tipoVisual === 'outra_vila'
              ? 'Outra vila marcada no minimapa e no mapa (M)'
              : 'Local distante marcado no minimapa e no mapa (M)'
    : null;

  const badgeNivelCls =
    missao?.nivel === 3
      ? 'rounded-full border border-rose-400/50 bg-rose-500/20 px-2 py-0.5 text-[11px] font-bold text-rose-200'
      : missao?.nivel === 2
        ? 'rounded-full border border-orange-400/40 bg-orange-500/20 px-2 py-0.5 text-[11px] font-bold text-orange-200'
        : 'rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-200';

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onFechar();
      }}
    >
      <div className="w-full max-w-2xl rounded-2xl border border-amber-300/30 bg-[#0d1620] p-5 text-slate-100 shadow-2xl">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200/10 pb-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/15 text-amber-300">
              <ScrollText className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-amber-100">
                  {missao ? missao.titulo : 'Aldeão da Vila'}
                </h2>
                {missao && (
                  <span className={badgeNivelCls}>
                    {missao.tipo === 'tutorial_vila'
                      ? 'Tutorial · Nível 1'
                      : `Nível ${missao.nivel}`}
                  </span>
                )}
                <span className="rounded-full border border-slate-500/30 bg-slate-800/80 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                  Dia {estado.diaAtual}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                {nomeVila}
                {estado.scanBiomas?.nomeBiomaVila ? ` · ${estado.scanBiomas.nomeBiomaVila}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onFechar}
            className="rounded-lg border border-slate-200/15 bg-slate-800/80 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
            title="Fechar (ESC)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Nível e XP da Vila */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-400/25 bg-emerald-950/25 px-3.5 py-2.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-400/35 bg-emerald-500/15 text-emerald-300">
              <Home className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-emerald-200">
                {nomeVila} · Nível {nivelVila}
              </div>
              <div className="text-[11px] text-emerald-100/70">
                {obterDescricaoProximoNivelVila(nivelVila)}
              </div>
            </div>
          </div>
          <div className="min-w-[170px] flex-1 max-w-[220px]">
            <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-emerald-200">
              <span>XP da Vila</span>
              <span>
                {xpVila}/{xpNecessario}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-900/90">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all"
                style={{ width: `${pctXp}%` }}
              />
            </div>
          </div>
        </div>

        {/* Corpo */}
        {estado.status === 'desistida_dia' ? (
          <div className="mt-4 rounded-xl border border-slate-400/25 bg-slate-900/50 p-4">
            <div className="flex items-center gap-2 text-amber-300">
              <XCircle className="h-5 w-5" />
              <span className="text-sm font-semibold">Missão abandonada por hoje</span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-200">
              “Sem problemas! Descanse pelo resto do dia e volte falar comigo amanhã — terei uma
              nova missão para você.”
            </p>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={onFechar}
                className="rounded-xl border border-slate-300/20 bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-100 hover:bg-slate-700"
              >
                Até amanhã!
              </button>
            </div>
          </div>
        ) : estado.status === 'falhou_dia' ? (
          <div className="mt-4 rounded-xl border border-rose-400/30 bg-rose-950/30 p-4">
            <div className="flex items-center gap-2 text-rose-300">
              <ShieldAlert className="h-5 w-5" />
              <span className="text-sm font-semibold">A escolta falhou</span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-200">
              “Infelizmente não conseguimos trazê-lo de volta em segurança. Volte amanhã que
              surgirão novas missões para a vila.”
            </p>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={onFechar}
                className="rounded-xl border border-slate-300/20 bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-100 hover:bg-slate-700"
              >
                Entendido
              </button>
            </div>
          </div>
        ) : estado.status === 'concluida_dia' || !missao ? (
          <div className="mt-4 rounded-xl border border-emerald-400/25 bg-emerald-950/30 p-4">
            <div className="flex items-center gap-2 text-emerald-300">
              <CheckCircle2 className="h-5 w-5" />
              <span className="text-sm font-semibold">Tarefa de hoje concluída!</span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-200">
              “Muito obrigado pela ajuda hoje! A vila ficou bem mais tranquila. Volte falar comigo
              amanhã que sempre aparece algum serviço novo por aqui.”
            </p>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={onFechar}
                className="rounded-xl border border-slate-300/20 bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-100 hover:bg-slate-700"
              >
                Até amanhã!
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-3.5">
            {/* História */}
            <div className="rounded-xl border border-amber-200/15 bg-[#121e2b] p-4">
              <p className="text-sm leading-relaxed text-amber-50/95">“{missao.historia}”</p>
              {missao.apoioAviso && !missao.apoioJaEntregue && (
                <p className="mt-2 text-xs font-medium text-emerald-300">{missao.apoioAviso}</p>
              )}
            </div>

            {/* Requisitos detalhados do Tutorial */}
            {missao.tipo === 'tutorial_vila' && missao.requisitosTutorial && (
              <div className="flex flex-wrap gap-2">
                {missao.requisitosTutorial.map((req) => {
                  const qtd = contarPosseParaRequisitoTutorial(req, inventario, estacoesPresentes);
                  const ok = qtd >= req.qtd;
                  return (
                    <span
                      key={req.itemId}
                      className={
                        ok
                          ? 'inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-950/35 px-2.5 py-1 text-xs font-semibold text-emerald-200'
                          : 'inline-flex items-center gap-1.5 rounded-lg border border-slate-400/20 bg-slate-900/60 px-2.5 py-1 text-xs font-medium text-slate-200'
                      }
                    >
                      <span>{req.nome}:</span>
                      <span>
                        {Math.min(req.qtd, qtd)}/{req.qtd}
                      </span>
                    </span>
                  );
                })}
              </div>
            )}

            {/* Chefe Nível 3 */}
            {missao.buffChefe && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-950/25 px-3.5 py-2 text-xs text-rose-200">
                <ShieldAlert className="h-4 w-4 shrink-0 text-rose-300" />
                <span className="font-bold">{missao.buffChefe.nomeProprio}</span>
                <span className="text-rose-200/80">
                  · Vida ×{missao.buffChefe.multVida} · Dano ×{missao.buffChefe.multDano} · Escala ×
                  {missao.buffChefe.multEscala}
                </span>
              </div>
            )}

            {/* Escolta */}
            {missao.escolta && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-violet-400/30 bg-violet-950/25 px-3.5 py-2 text-xs text-violet-200">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <UserRound className="h-4 w-4 text-violet-300" />
                  {missao.escolta.npcNome} ({missao.escolta.estado})
                </span>
                <span>
                  Vida: {Math.round(missao.escolta.vida)}/{missao.escolta.vidaMax} HP
                </span>
              </div>
            )}

            {/* Objetivo + Recompensa */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2 rounded-xl border border-slate-200/10 bg-[#0a1119] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Pedido
                  </span>
                  <span
                    className={
                      pronta
                        ? 'text-xs font-bold text-emerald-300'
                        : 'text-xs font-semibold text-amber-300'
                    }
                  >
                    {pronta
                      ? 'Pronto para entregar!'
                      : missao.alvo > 1 && missao.tipo !== 'tutorial_vila'
                        ? progressoAtual +
                          '/' +
                          missao.alvo +
                          (missao.tipo === 'vender_loja' ||
                          missao.tipo === 'trazer_carne' ||
                          missao.tipo === 'coletar_argila_rio'
                            ? ' un.'
                            : '')
                        : estado.status === 'disponivel'
                          ? 'Aguardando aceite'
                          : 'Em andamento'}
                  </span>
                </div>
                <p className="mt-1 text-sm font-semibold text-slate-100">{missao.pedidoResumo}</p>
                {dicaMapa && (
                  <div
                    className={
                      missao.areaMapa?.tipoVisual === 'coleta_recurso'
                        ? 'mt-2 flex items-center gap-1.5 text-xs text-emerald-300'
                        : missao.areaMapa?.tipoVisual === 'chefe'
                          ? 'mt-2 flex items-center gap-1.5 text-xs text-rose-300'
                          : missao.areaMapa?.tipoVisual === 'escolta'
                            ? 'mt-2 flex items-center gap-1.5 text-xs text-violet-300'
                            : 'mt-2 flex items-center gap-1.5 text-xs text-orange-300'
                    }
                  >
                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                    <span>{dicaMapa}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-col justify-center rounded-xl border border-amber-400/25 bg-amber-950/25 p-3.5">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-300/80">
                  Recompensa
                </span>
                <div className="mt-1 flex items-center gap-2 text-lg font-extrabold text-amber-300">
                  <Coins className="h-5 w-5" />
                  <span>{missao.recompensaMoedas} un.</span>
                </div>
                <span className="text-[11px] text-amber-100/75">
                  Moedas · <strong className="text-emerald-300">+{xpMissao} XP</strong> na vila
                </span>
              </div>
            </div>

            {/* Botões */}
            {confirmandoDesistencia && onDesistir ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-400/35 bg-rose-950/35 px-3.5 py-2.5">
                <p className="text-xs leading-snug text-rose-100">
                  Desistir desta missão? O progresso atual será perdido e uma nova missão surgirá no
                  dia seguinte.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmandoDesistencia(false)}
                    className="rounded-lg border border-slate-200/15 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmandoDesistencia(false);
                      onDesistir();
                    }}
                    className="rounded-lg border border-rose-300/45 bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500"
                  >
                    Confirmar desistência
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  {dicaMapa && onAbrirMapa && estado.status !== 'disponivel' && (
                    <button
                      type="button"
                      onClick={() => {
                        onFechar();
                        onAbrirMapa();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-orange-400/35 bg-orange-500/15 px-3.5 py-2 text-xs font-semibold text-orange-200 hover:bg-orange-500/25"
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      Ver no Mapa (M)
                    </button>
                  )}
                  {missao.tipo === 'tutorial_vila' && onPularTutorial && (
                    <button
                      type="button"
                      onClick={onPularTutorial}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/35 bg-sky-500/15 px-3.5 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
                    >
                      <SkipForward className="h-3.5 w-3.5" />
                      Pular etapa
                    </button>
                  )}
                  {onDesistir &&
                    missao.tipo !== 'tutorial_vila' &&
                    (estado.status === 'ativa' || estado.status === 'pronta_entrega') && (
                      <button
                        type="button"
                        onClick={() => setConfirmandoDesistencia(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/15 px-3.5 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Desistir da Missão
                      </button>
                    )}
                </div>

                <div className="flex items-center gap-2">
                  {estado.status === 'disponivel' ? (
                    <>
                      <button
                        type="button"
                        onClick={onFechar}
                        className="rounded-xl border border-slate-200/15 bg-slate-800/80 px-4 py-2 text-sm font-semibold text-slate-300 hover:bg-slate-700"
                      >
                        Agora não
                      </button>
                      <button
                        type="button"
                        onClick={onAceitar}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-500 px-4 py-2 text-sm font-bold text-slate-950 shadow-lg hover:bg-amber-400"
                      >
                        <Sparkles className="h-4 w-4" />
                        Aceitar Missão
                      </button>
                    </>
                  ) : pronta ? (
                    <button
                      type="button"
                      onClick={onResgatar}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300/45 bg-emerald-500 px-4 py-2 text-sm font-bold text-slate-950 shadow-lg hover:bg-emerald-400"
                    >
                      <Coins className="h-4 w-4" />
                      Entregar e Receber {missao.recompensaMoedas} Moedas
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onFechar}
                      className="rounded-xl border border-slate-200/15 bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-100 hover:bg-slate-700"
                    >
                      Entendido, vou concluir
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
