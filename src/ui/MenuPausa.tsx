import { useEffect, useState } from 'react';
import {
  BookOpen,
  Compass,
  FolderOpen,
  Home,
  Keyboard,
  Play,
  Settings,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  atualizarConfigAudio,
  inscreverConfigAudio,
  obterConfigAudio,
  type ConfigAudio,
} from '../audio/configAudio';
import type { QualidadeGrafica } from '../tipos';
import {
  RAIO_CHUNKS_MAX,
  RAIO_PRE_MODELO_MAX,
  RAIO_PRE_MODELO_MIN,
} from '../render/otimizacaoDinamicaLogica';
import { formatarTempoJogado, type IndiceSlotSave } from '../jogo/savesLogica';
import type { ResumoSlotSave } from './TelaInicial';

interface PropsMenuPausa {
  aberto: boolean;
  slots: ReadonlyArray<ResumoSlotSave | null>;
  slotAtivo: IndiceSlotSave;
  onFechar: () => void;
  onCarregarSlot: (slot: IndiceSlotSave) => void;
  onMenuPrincipal: () => void;
  qualidade: QualidadeGrafica;
  onMudarQualidade: (q: QualidadeGrafica) => void;
  raioRenderChunks: number;
  onMudarRaioRender: (r: number) => void;
  raioPreModeloChunks: number;
  onMudarRaioPreModelo: (r: number) => void;
  hora: number;
  onMudarHora: (h: number) => void;
  cicloAutomatico: boolean;
  onAlternarCiclo: () => void;
}

function formatarHora(h: number): string {
  const hh = Math.floor(((h % 24) + 24) % 24);
  const mm = Math.floor((((h % 1) + 1) % 1) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function MenuPausa({
  aberto,
  slots,
  slotAtivo,
  onFechar,
  onCarregarSlot,
  onMenuPrincipal,
  qualidade,
  onMudarQualidade,
  raioRenderChunks,
  onMudarRaioRender,
  raioPreModeloChunks,
  onMudarRaioPreModelo,
  hora,
  onMudarHora,
  cicloAutomatico,
  onAlternarCiclo,
}: PropsMenuPausa) {
  const [subTela, setSubTela] = useState<'principal' | 'carregar_slot' | 'opcoes' | 'atalhos' | 'creditos'>('principal');
  const [configAudio, setConfigAudio] = useState<ConfigAudio>(() => obterConfigAudio());
  const temSave = slots.some((s) => s !== null);
  const totalOcupados = slots.filter((s) => s !== null).length;

  useEffect(() => inscreverConfigAudio(setConfigAudio), []);

  useEffect(() => {
    if (aberto) {
      setSubTela('principal');
    }
  }, [aberto]);

  useEffect(() => {
    if (!aberto) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (subTela !== 'principal') setSubTela('principal');
      else onFechar();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [aberto, subTela, onFechar]);

  if (!aberto) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#06111f]/72 p-4 select-none"
      onClick={() => {
        if (subTela !== 'principal') setSubTela('principal');
        else onFechar();
      }}
    >
      {subTela === 'principal' && (
        <div
          className="w-full max-w-sm rounded-2xl border-2 border-[#94a3b8]/35 bg-[#18202b]/96 p-6 shadow-[0_24px_64px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.12)] sm:p-7"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mb-5 flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2 text-[#f4c668]">
                <Compass className="h-4 w-4" />
                <span className="text-[11px] font-bold tracking-[0.2em] uppercase">
                  Build &amp; Craft
                </span>
              </div>
              <h2 className="mt-1 text-2xl font-black tracking-tight text-white">Menu</h2>
            </div>
            <button
              type="button"
              onClick={onFechar}
              aria-label="Fechar menu"
              className="rounded-lg border border-white/15 bg-white/5 p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onFechar}
              className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-[#f4c668]/85 bg-[#d98a2b]/25 px-4 py-3 text-sm font-bold text-[#fff0c2] transition hover:border-[#ffe29b] hover:bg-[#d98a2b]/38"
            >
              <Play className="h-4 w-4 fill-current" />
              Voltar ao jogo
            </button>

            <button
              type="button"
              disabled={!temSave}
              onClick={() => setSubTela('carregar_slot')}
              className={`flex w-full flex-col items-center justify-center rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${
                temSave
                  ? 'border-slate-500/35 bg-[#232e3d] text-slate-100 hover:border-[#f4c668]/60 hover:bg-[#2c3a4d]'
                  : 'cursor-not-allowed border-slate-600/25 bg-[#1b2430] text-slate-500'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <FolderOpen className="h-4 w-4 text-[#f4c668]" />
                Carregar outro jogo
              </span>
              <span className={`mt-0.5 text-[11px] font-normal ${temSave ? 'text-slate-400' : 'text-slate-500'}`}>
                {temSave ? `${totalOcupados} de 3 slots ocupados` : 'Nenhum jogo salvo encontrado'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSubTela('opcoes')}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-500/35 bg-[#232e3d] px-4 py-2.5 text-sm font-semibold text-slate-100 transition hover:border-[#f4c668]/60 hover:bg-[#2c3a4d]"
            >
              <Settings className="h-4 w-4 text-[#f4c668]" />
              Opções
            </button>

            <button
              type="button"
              onClick={() => setSubTela('atalhos')}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-500/35 bg-[#232e3d] px-4 py-2.5 text-sm font-semibold text-slate-100 transition hover:border-[#f4c668]/60 hover:bg-[#2c3a4d]"
            >
              <Keyboard className="h-4 w-4 text-[#f4c668]" />
              Atalhos
            </button>

            <button
              type="button"
              onClick={() => setSubTela('creditos')}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-500/35 bg-[#232e3d] px-4 py-2.5 text-sm font-semibold text-slate-100 transition hover:border-[#f4c668]/60 hover:bg-[#2c3a4d]"
            >
              <BookOpen className="h-4 w-4 text-[#f4c668]" />
              Créditos
            </button>

            <div className="my-1 border-t border-slate-500/25" />

            <button
              type="button"
              onClick={() => {
                onFechar();
                onMenuPrincipal();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-400/35 bg-red-500/12 px-4 py-2.5 text-sm font-semibold text-red-100 transition hover:border-red-400/65 hover:bg-red-500/22"
            >
              <Home className="h-4 w-4 text-red-300" />
              Menu principal
            </button>
          </div>
        </div>
      )}

      {subTela === 'carregar_slot' && (
        <div
          className="w-full max-w-sm rounded-2xl border-2 border-[#94a3b8]/35 bg-[#18202b] p-6 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-lg font-black text-white">Carregar Slot</h3>
            <button
              type="button"
              onClick={() => setSubTela('principal')}
              aria-label="Voltar"
              className="rounded-lg border border-white/15 bg-white/5 p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex flex-col gap-2.5">
            {([0, 1, 2] as IndiceSlotSave[]).map((idx) => {
              const r = slots[idx] ?? null;
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={!r}
                  onClick={() => {
                    onFechar();
                    onCarregarSlot(idx);
                  }}
                  className={`flex flex-col rounded-xl border px-4 py-3 text-left transition ${
                    r
                      ? 'border-slate-500/35 bg-[#232e3d] text-slate-100 hover:border-[#f4c668]/70 hover:bg-[#2c3a4d]'
                      : 'cursor-not-allowed border-slate-600/25 bg-[#1b2430] text-slate-500 opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold tracking-wider text-[#f4c668] uppercase">
                      Slot {idx + 1}
                    </span>
                    {idx === slotAtivo && r && (
                      <span className="text-[10px] font-bold text-emerald-300 uppercase">
                        Ativo
                      </span>
                    )}
                  </div>
                  {r ? (
                    <span className="mt-1 text-xs text-slate-200">
                      {r.biomaNome} · Dia {r.dia} · {formatarTempoJogado(r.tempoJogadoSegundos)} · {r.biomasExploradosCount} biomas
                    </span>
                  ) : (
                    <span className="mt-1 text-xs text-slate-500">Vazio</span>
                  )}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setSubTela('principal')}
            className="mt-5 w-full rounded-xl border border-slate-500/35 bg-[#232e3d] px-4 py-2 text-xs font-bold tracking-wide text-slate-200 uppercase transition hover:bg-[#2c3a4d]"
          >
            Voltar
          </button>
        </div>
      )}

      {subTela === 'opcoes' && (
        <div
          className="scroll-fino max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border-2 border-[#94a3b8]/35 bg-[#18202b] p-6 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mb-5 flex items-center justify-between">
            <h3 className="text-lg font-black text-white">Opções</h3>
            <button
              type="button"
              onClick={() => setSubTela('principal')}
              aria-label="Fechar opções"
              className="rounded-lg border border-white/15 bg-white/5 p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-5">
            <div>
              <span className="mb-2 block text-xs font-bold tracking-wider text-slate-300 uppercase">
                Qualidade gráfica
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(['baixa', 'media', 'alta'] as const).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onMudarQualidade(q)}
                    className={`rounded-lg border px-3 py-2 text-xs font-bold uppercase transition ${
                      qualidade === q
                        ? 'border-[#f4c668] bg-[#d98a2b]/25 text-[#ffe3a3]'
                        : 'border-slate-500/30 bg-[#232e3d] text-slate-300 hover:bg-[#2c3a4d]'
                    }`}
                  >
                    {q === 'media' ? 'Média' : q === 'alta' ? 'Alta' : 'Baixa'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-bold tracking-wider text-slate-300 uppercase">
                  Distância de visão
                </span>
                <span className="font-mono text-[#f4c668] tabular-nums">
                  {raioRenderChunks} chunks
                </span>
              </div>
              <input
                type="range"
                min={6}
                max={RAIO_CHUNKS_MAX}
                step={1}
                value={raioRenderChunks}
                onChange={(e) => onMudarRaioRender(Number(e.target.value))}
                className="w-full accent-[#e59d3a]"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-bold tracking-wider text-slate-300 uppercase">
                  Distância de pré-modelos
                </span>
                <span className="font-mono text-[#f4c668] tabular-nums">
                  {raioPreModeloChunks} chunks
                </span>
              </div>
              <input
                type="range"
                min={RAIO_PRE_MODELO_MIN}
                max={RAIO_PRE_MODELO_MAX}
                step={1}
                value={raioPreModeloChunks}
                onChange={(e) => onMudarRaioPreModelo(Number(e.target.value))}
                className="w-full accent-[#e59d3a]"
              />
              <p className="mt-1 text-[10px] text-slate-400">
                Além deste raio, árvores, rochas e arbustos usam modelos simplificados.
              </p>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-bold tracking-wider text-slate-300 uppercase">
                  Hora do dia
                </span>
                <span className="font-mono text-[#f4c668] tabular-nums">
                  {formatarHora(hora)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={23.9}
                step={0.1}
                value={hora}
                onChange={(e) => onMudarHora(Number(e.target.value))}
                className="w-full accent-[#e59d3a]"
              />
              <label className="mt-2.5 flex cursor-pointer items-center justify-between text-xs text-slate-200">
                <span>Ciclo automático de dia e noite (10 min / 10 min)</span>
                <input
                  type="checkbox"
                  checked={cicloAutomatico}
                  onChange={onAlternarCiclo}
                  className="h-4 w-4 accent-[#e59d3a]"
                />
              </label>
            </div>

            <div className="space-y-3 border-t border-slate-500/25 pt-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold tracking-wider text-slate-300 uppercase">
                  Áudio e Trilha Sonora
                </span>
                <button
                  type="button"
                  data-sfx="latch"
                  onClick={() => atualizarConfigAudio({ mudo: !configAudio.mudo })}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold uppercase transition ${
                    configAudio.mudo
                      ? 'border-red-400/45 bg-red-500/20 text-red-200'
                      : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                  }`}
                >
                  {configAudio.mudo ? (
                    <>
                      <VolumeX className="h-3.5 w-3.5" />
                      Mudo
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-3.5 w-3.5" />
                      Ligado
                    </>
                  )}
                </button>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="text-slate-300">Ambiente / Biomas</span>
                  <span className="font-mono text-[#f4c668] tabular-nums">
                    {Math.round(configAudio.volumeMusica * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={configAudio.volumeMusica}
                  onChange={(e) =>
                    atualizarConfigAudio({ volumeMusica: Number(e.target.value), mudo: false })
                  }
                  className="w-full accent-[#e59d3a]"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="text-slate-300">Botões e Efeitos</span>
                  <span className="font-mono text-[#f4c668] tabular-nums">
                    {Math.round(configAudio.volumeSfx * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={configAudio.volumeSfx}
                  onChange={(e) =>
                    atualizarConfigAudio({ volumeSfx: Number(e.target.value), mudo: false })
                  }
                  className="w-full accent-[#e59d3a]"
                />
              </div>
            </div>
          </div>

          <div className="mt-6 flex justify-end">
            <button
              type="button"
              onClick={() => setSubTela('principal')}
              className="rounded-xl border border-[#f4c668]/70 bg-[#2a3444] px-5 py-2 text-xs font-bold tracking-wide text-[#ffe3a3] uppercase transition hover:bg-[#354256]"
            >
              Concluir
            </button>
          </div>
        </div>
      )}

      {subTela === 'creditos' && (
        <div
          className="w-full max-w-sm rounded-2xl border-2 border-[#94a3b8]/35 bg-[#18202b] p-6 text-center shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <h3 className="text-xl font-black text-white">Créditos</h3>
          <div className="mt-5 space-y-4 border-t border-slate-500/25 pt-4 text-sm">
            <div>
              <p className="text-[11px] font-bold tracking-[0.16em] text-[#f4c668] uppercase">
                Criado por
              </p>
              <p className="mt-1 font-semibold text-white">
                Adenilson Antonio Romão
              </p>
            </div>
            <div>
              <p className="text-[11px] font-bold tracking-[0.16em] text-[#f4c668] uppercase">
                Ferramentas de apoio
              </p>
              <div className="mt-1 space-y-0.5 text-slate-200">
                <p>Google AI Studio</p>
                <p>Grok</p>
                <p>Claude</p>
              </div>
            </div>
            <div>
              <p className="text-[11px] font-bold tracking-[0.16em] text-[#f4c668] uppercase">
                Play test oficial
              </p>
              <p className="mt-1 font-semibold text-white">
                Maicke Aldinei Romão
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSubTela('principal')}
            className="mt-6 rounded-xl border border-[#f4c668]/70 bg-[#2a3444] px-6 py-2 text-xs font-bold tracking-wide text-[#ffe3a3] uppercase transition hover:bg-[#354256]"
          >
            Fechar
          </button>
        </div>
      )}

      {subTela === 'atalhos' && (
        <div
          className="flex max-h-[86vh] w-full max-w-xl flex-col rounded-2xl border-2 border-[#94a3b8]/35 bg-[#18202b] p-6 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mb-4 flex items-center justify-between border-b border-slate-500/25 pb-3">
            <div className="flex items-center gap-2">
              <Keyboard className="h-5 w-5 text-[#f4c668]" />
              <h3 className="text-lg font-black text-white">Atalhos do Jogo</h3>
            </div>
            <button
              type="button"
              onClick={() => setSubTela('principal')}
              aria-label="Fechar atalhos"
              className="rounded-lg border border-white/15 bg-white/5 p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="scroll-fino space-y-4 overflow-y-auto pr-1 text-xs">
            {[
              {
                titulo: 'Movimentação e Combate',
                itens: [
                  { tecla: 'W A S D / Setas', desc: 'Andar, nadar e subir em escadas ou corda de gancho' },
                  { tecla: 'Shift', desc: 'Correr' },
                  { tecla: 'Espaço', desc: 'Pular (ou escalar parede baixa segurando W)' },
                  { tecla: 'R', desc: 'Desmontar do cavalo (quando montado)' },
                  { tecla: 'A + A / D + D', desc: 'Esquiva lateral em combate (duplo toque)' },
                  { tecla: 'Clique esquerdo', desc: 'Atacar, atirar com arco, coletar, cavar ou interagir' },
                  { tecla: 'Clique direito', desc: 'Defender com escudo (segurando) / cancelar ou fechar painel' },
                ],
              },
              {
                titulo: 'Menus e Exploração',
                itens: [
                  { tecla: 'Q', desc: 'Abrir ou fechar o Inventário e Equipamentos (pausa o mundo)' },
                  { tecla: 'F', desc: 'Abrir ou fechar o Menu de Criação de Itens' },
                  { tecla: 'H', desc: 'Abrir ou fechar a Árvore de Habilidades' },
                  { tecla: 'M', desc: 'Abrir ou fechar o Mapa Expandido' },
                  { tecla: 'Esc', desc: 'Fechar menus abertos ou cancelar construção' },
                ],
              },
              {
                titulo: 'Barra Rápida e Itens',
                itens: [
                  { tecla: '1', desc: 'Alternar entre armas e ferramentas (slots A, B, C, D)' },
                  { tecla: '2', desc: 'Alternar consumível (ou lançar 1º feitiço com cajado)' },
                  { tecla: '3', desc: 'Lançar 2º feitiço com cajado equipado' },
                  { tecla: '4', desc: 'Lançar 3º feitiço com cajado equipado' },
                  { tecla: 'E', desc: 'Usar consumível ativo, corda com gancho ou feitiço ativo' },
                  { tecla: 'L', desc: 'Equipar e acender ou apagar a Tocha na mão esquerda' },
                ],
              },
              {
                titulo: 'Modo Construção',
                itens: [
                  { tecla: 'C', desc: 'Entrar ou sair do Modo Construção' },
                  { tecla: '1 a 5', desc: 'Selecionar diretamente o atalho de construção (1–5)' },
                  { tecla: '3', desc: 'Alternar para o próximo item de construção equipado' },
                  { tecla: 'V', desc: 'Alternar forma de construção (Parede / Plano / Escada)' },
                  { tecla: 'T', desc: 'Ajustar altura da parede ou plano' },
                ],
              },
              {
                titulo: 'Modo Voo',
                itens: [
                  { tecla: 'Y', desc: 'Levantar voo (quando o Modo Voo estiver ativo)' },
                  { tecla: 'G', desc: 'Pousar no solo durante o voo' },
                ],
              },
            ].map((grupo) => (
              <div
                key={grupo.titulo}
                className="rounded-xl border border-white/10 bg-[#101822]/90 p-3"
              >
                <h4 className="mb-2 text-[11px] font-bold tracking-[0.14em] text-[#f4c668] uppercase">
                  {grupo.titulo}
                </h4>
                <div className="space-y-1.5">
                  {grupo.itens.map((item) => (
                    <div
                      key={`${grupo.titulo}-${item.tecla}`}
                      className="flex items-center justify-between gap-3 border-b border-white/5 pb-1.5 last:border-b-0 last:pb-0"
                    >
                      <span className="text-slate-200">{item.desc}</span>
                      <kbd className="shrink-0 rounded-md border border-[#f4c668]/40 bg-[#1e2938] px-2 py-0.5 font-mono text-[11px] font-bold text-[#ffe3a3]">
                        {item.tecla}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => setSubTela('principal')}
              className="rounded-xl border border-[#f4c668]/70 bg-[#2a3444] px-6 py-2 text-xs font-bold tracking-wide text-[#ffe3a3] uppercase transition hover:bg-[#354256]"
            >
              Fechar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
