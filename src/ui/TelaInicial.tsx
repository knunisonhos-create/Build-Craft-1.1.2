import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Compass,
  Feather,
  FolderOpen,
  Lock,
  MapPin,
  Play,
  Settings,
  Shuffle,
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
import { LISTA_BIOMAS } from '../dados/biomas';
import {
  BIOMA_INICIAL_LIBERADO,
  TOTAL_SLOTS_SAVE,
  ehBiomaDesbloqueado,
  formatarTempoJogado,
  type IndiceSlotSave,
} from '../jogo/savesLogica';
import type { QualidadeGrafica } from '../tipos';
import {
  RAIO_CHUNKS_MAX,
  RAIO_PRE_MODELO_MAX,
  RAIO_PRE_MODELO_MIN,
} from '../render/otimizacaoDinamicaLogica';
import { ArteBiomaSvg } from './ArteBiomaSvg';

import imgFlorestaTemperada from '../assets/images/bioma_floresta_temperada_v3_1797801063852.jpg';
import imgFlorestaTropical from '../assets/images/bioma_floresta_tropical_v2_1797801030530.jpg';
import imgSavana from '../assets/images/bioma_savana_hex_1797801014639.jpg';
import imgDeserto from '../assets/images/bioma_deserto_hex_1797801015634.jpg';
import imgTaiga from '../assets/images/bioma_taiga_v3_1797801046164.jpg';
import imgMontanhaRoxa from '../assets/images/bioma_montanha_roxa_v3_1797801048058.jpg';
import imgPlanicie from '../assets/images/bioma_planicie_hex_1798635975815.jpg';
import imgPantano from '../assets/images/bioma_pantano_hex_1798635979180.jpg';
import imgFlorestaOutonal from '../assets/images/bioma_floresta_outonal_hex_1798635977524.jpg';
import imgFlorestaSombria from '../assets/images/bioma_floresta_sombria_hex_1798635980174.jpg';
import imgTerrasVulcanicas from '../assets/images/bioma_terras_vulcanicas_hex_1798635979076.jpg';
import imgGeleira from '../assets/images/bioma_geleira_hex_1798635980036.jpg';
import imgCostaDunas from '../assets/images/bioma_costa_dunas_hex_1798636141519.jpg';
import imgFlorestaBambu from '../assets/images/bioma_floresta_bambu_hex_1798636143090.jpg';
import imgManguezal from '../assets/images/bioma_manguezal_hex_1798636145450.jpg';
import imgTundra from '../assets/images/bioma_tundra_hex_1798636144498.jpg';
import imgFlorestaNevada from '../assets/images/bioma_floresta_nevada_hex_1798636146956.jpg';
import imgEstepe from '../assets/images/bioma_estepe_hex_1798636145970.jpg';
import imgChapada from '../assets/images/bioma_chapada_hex_1798636386719.jpg';
import imgCanionVermelho from '../assets/images/bioma_canion_vermelho_hex_1798636388980.jpg';
import imgDesertoSalgado from '../assets/images/bioma_deserto_salgado_hex_1798636388695.jpg';
import imgOasisTropical from '../assets/images/bioma_oasis_tropical_hex_1798636387104.jpg';
import imgPradariaFlorida from '../assets/images/bioma_pradaria_florida_hex_1798636388369.jpg';
import imgPicoAlpino from '../assets/images/bioma_pico_alpino_hex_1798636389113.jpg';
import imgDunasDeserto from '../assets/images/bioma_dunas_deserto_hex_1798636503022.jpg';

const LOGO_URL = '/assets/aistudio/image__3__df43c317.jpg';

export type TelaMenu =
  | 'titulo'
  | 'menu'
  | 'escolher_slot_novo'
  | 'escolher_slot_voo'
  | 'carregar_jogo'
  | 'novo_jogo';

export interface OpcaoBiomaInicial {
  id: string;
  indice: number;
  nome: string;
  descricao: string;
  imagem?: string;
  temperaturaGlobal: number;
  umidadeGlobal: number;
  corDestaque: string;
}

export interface ResumoSlotSave {
  slot: IndiceSlotSave;
  biomaId: string;
  biomaNome: string;
  seed: string;
  dia: number;
  tempoJogadoSegundos: number;
  biomasExploradosCount: number;
  atualizadoEm: number;
  modoVoo: boolean;
}

const IMAGENS_BIOMAS: Partial<Record<string, string>> = {
  planicie: imgPlanicie,
  floresta_temperada: imgFlorestaTemperada,
  floresta_tropical: imgFlorestaTropical,
  savana: imgSavana,
  deserto: imgDeserto,
  pantano: imgPantano,
  taiga: imgTaiga,
  montanha_roxa: imgMontanhaRoxa,
  floresta_outonal: imgFlorestaOutonal,
  geleira: imgGeleira,
  terras_vulcanicas: imgTerrasVulcanicas,
  floresta_sombria: imgFlorestaSombria,
  costa_dunas: imgCostaDunas,
  floresta_bambu: imgFlorestaBambu,
  manguezal: imgManguezal,
  tundra: imgTundra,
  floresta_nevada: imgFlorestaNevada,
  estepe: imgEstepe,
  chapada: imgChapada,
  canion_vermelho: imgCanionVermelho,
  deserto_salgado: imgDesertoSalgado,
  oasis_tropical: imgOasisTropical,
  pradaria_florida: imgPradariaFlorida,
  pico_alpino: imgPicoAlpino,
  dunas_deserto: imgDunasDeserto,
};

const DESCRICOES_BIOMAS: Record<string, string> = {
  floresta_temperada: 'Carvalhos verdes, colinas suaves e rios cristalinos.',
  floresta_tropical: 'Selva densa, cachoeiras altas e vegetação vibrante.',
  savana: 'Acácias douradas, campos abertos e chapadas baixas.',
  deserto: 'Dunas extensas, mesas esculpidas e cânions áridos.',
  planicie: 'Campos abertos, rios tranquilos e trilhas ideais para começar sua vila.',
  pantano: 'Águas rasas, neblina baixa e ciprestes retorcidos.',
  taiga: 'Pinheiros altos, ar gelado e picos nevados.',
  montanha_roxa: 'Paredões rochosos, cristais brilhantes e grandes vales.',
  costa_dunas: 'Faixa litorânea de areia dourada, coqueiros e ondas.',
  floresta_outonal: 'Bosques dourados e alaranjados com folhas caindo ao vento.',
  floresta_bambu: 'Corredores altos de bambu, samambaias e solo úmido.',
  manguezal: 'Raízes expostas sobre águas calmas e flora densa.',
  tundra: 'Planícies frias de líquen, pedras e gelo fino.',
  geleira: 'Vastidão branca de gelo de altitude e neve acumulada.',
  floresta_nevada: 'Pinheiros cobertos de neve sob ventos cortantes.',
  estepe: 'Terras ventosas de capim seco e pedras soltas.',
  chapada: 'Platôs altos de arenito, acácias e vistas amplas.',
  canion_vermelho: 'Paredões alaranjados esculpidos, mesas e cactos.',
  deserto_salgado: 'Planície clara de sal cristalizado e espelhos rasos.',
  oasis_tropical: 'Lagoas frescas cercadas por palmeiras e flores tropicais.',
  pradaria_florida: 'Colinas verdes cobertas por flores silvestres coloridas.',
  pico_alpino: 'Cumes íngremes acima das nuvens com neve eterna.',
  terras_vulcanicas: 'Rocha escura, encostas severas e minérios raros.',
  floresta_sombria: 'Copas fechadas, solo negro, neblina e cipós.',
  dunas_deserto: 'Mar infinito de dunas de areia pura sob calor intenso.',
};

export const BIOMAS_SELECIONAVEIS: readonly OpcaoBiomaInicial[] = LISTA_BIOMAS.map((b) => ({
  id: b.id,
  indice: b.indice,
  nome: b.nome,
  descricao: DESCRICOES_BIOMAS[b.id] ?? 'Território selvagem pronto para exploração.',
  imagem: IMAGENS_BIOMAS[b.id],
  temperaturaGlobal: 0,
  umidadeGlobal: 0,
  corDestaque: b.corMapa,
}));

export const OPCAO_BIOMA_DUNAS: OpcaoBiomaInicial =
  BIOMAS_SELECIONAVEIS.find((b) => b.id === 'dunas_deserto') ?? BIOMAS_SELECIONAVEIS[0];

export const OPCAO_BIOMA_PLANICIE: OpcaoBiomaInicial =
  BIOMAS_SELECIONAVEIS.find((b) => b.id === BIOMA_INICIAL_LIBERADO) ?? BIOMAS_SELECIONAVEIS[0];

function embaralharLista<T>(itens: readonly T[]): T[] {
  const copia = [...itens];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copia[i];
    copia[i] = copia[j];
    copia[j] = tmp;
  }
  return copia;
}

function formatarHora(h: number): string {
  const hh = Math.floor(((h % 24) + 24) % 24);
  const mm = Math.floor((((h % 1) + 1) % 1) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function formatarDataSave(ts: number): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

function ArteBiomaCard({ bioma }: { bioma: OpcaoBiomaInicial }) {
  if (bioma.imagem) {
    return (
      <img
        src={bioma.imagem}
        alt={bioma.nome}
        referrerPolicy="no-referrer"
        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
        draggable={false}
      />
    );
  }
  return <ArteBiomaSvg biomaId={bioma.id} corDestaque={bioma.corDestaque} />;
}

interface PropsTelaInicial {
  tela: TelaMenu;
  onMudarTela: (tela: TelaMenu) => void;
  slots: ReadonlyArray<ResumoSlotSave | null>;
  biomasDesbloqueados: ReadonlySet<string>;
  slotSelecionadoNovo: IndiceSlotSave;
  modoVooPendente: boolean;
  onSelecionarSlotNovo: (slot: IndiceSlotSave, modoVoo: boolean) => void;
  onEscolherBioma: (bioma: OpcaoBiomaInicial, slot: IndiceSlotSave, modoVoo: boolean) => void;
  onCarregarSlot: (slot: IndiceSlotSave) => void;
  carregandoMundo: boolean;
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

export function TelaInicial({
  tela,
  onMudarTela,
  slots,
  biomasDesbloqueados,
  slotSelecionadoNovo,
  modoVooPendente,
  onSelecionarSlotNovo,
  onEscolherBioma,
  onCarregarSlot,
  carregandoMundo,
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
}: PropsTelaInicial) {
  const [modal, setModal] = useState<'opcoes' | 'creditos' | null>(null);
  const [ordemEmbaralhada, setOrdemEmbaralhada] = useState<string[] | null>(null);
  const [configAudio, setConfigAudio] = useState<ConfigAudio>(() => obterConfigAudio());

  useEffect(() => inscreverConfigAudio(setConfigAudio), []);

  useEffect(() => {
    if (tela === 'novo_jogo') {
      setOrdemEmbaralhada(null);
    }
  }, [tela]);

  const temAlgumSave = useMemo(() => slots.some((s) => s !== null), [slots]);
  const totalSavesOcupados = useMemo(() => slots.filter((s) => s !== null).length, [slots]);

  const biomasOrdenados = useMemo(() => {
    const liberados: OpcaoBiomaInicial[] = [];
    const bloqueados: OpcaoBiomaInicial[] = [];
    for (const b of BIOMAS_SELECIONAVEIS) {
      if (ehBiomaDesbloqueado(biomasDesbloqueados, b.id)) liberados.push(b);
      else bloqueados.push(b);
    }
    liberados.sort((a, b) => {
      if (a.id === BIOMA_INICIAL_LIBERADO) return -1;
      if (b.id === BIOMA_INICIAL_LIBERADO) return 1;
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });
    if (!ordemEmbaralhada) {
      return [...liberados, ...bloqueados];
    }
    const posMap = new Map(ordemEmbaralhada.map((id, i) => [id, i]));
    const ordenar = (arr: OpcaoBiomaInicial[]) =>
      [...arr].sort((a, b) => (posMap.get(a.id) ?? 999) - (posMap.get(b.id) ?? 999));
    return [...ordenar(liberados), ...ordenar(bloqueados)];
  }, [biomasDesbloqueados, ordemEmbaralhada]);

  const totalLiberados = useMemo(
    () => BIOMAS_SELECIONAVEIS.filter((b) => ehBiomaDesbloqueado(biomasDesbloqueados, b.id)).length,
    [biomasDesbloqueados],
  );

  // Enter ou Espaço avança da tela inicial para o menu central
  useEffect(() => {
    if (tela !== 'titulo') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onMudarTela('menu');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tela, onMudarTela]);

  // Escape fecha modal ou volta à tela anterior
  useEffect(() => {
    if (tela === 'titulo') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (modal) setModal(null);
      else if (tela === 'novo_jogo') {
        onMudarTela(modoVooPendente ? 'escolher_slot_voo' : 'escolher_slot_novo');
      } else if (
        tela === 'escolher_slot_novo' ||
        tela === 'escolher_slot_voo' ||
        tela === 'carregar_jogo'
      ) {
        onMudarTela('menu');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tela, modal, modoVooPendente, onMudarTela]);

  const fundoEscurecido = tela !== 'titulo';
  const indicesSlots: IndiceSlotSave[] = [0, 1, 2];
  const ehTelaSlots =
    tela === 'escolher_slot_novo' || tela === 'escolher_slot_voo' || tela === 'carregar_jogo';
  const ehModoCarregar = tela === 'carregar_jogo';
  const ehModoVooSlot = tela === 'escolher_slot_voo';

  return (
    <div className="fixed inset-0 z-40 overflow-hidden bg-[#0a2342] text-slate-100 select-none">
      {/* Arte de fundo em tela cheia */}
      <img
        src={LOGO_URL}
        alt="Build & Craft"
        className={`absolute inset-0 h-full w-full object-cover object-center transition-all duration-500 ${
          fundoEscurecido ? 'scale-105 brightness-[0.42]' : 'scale-100 brightness-100'
        }`}
        draggable={false}
      />

      {tela === 'titulo' ? (
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#061326]/80 via-transparent to-[#061326]/20" />
      ) : (
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#07162a]/70 via-[#07162a]/50 to-[#06111f]/88" />
      )}

      {/* TELA 1: INÍCIO */}
      {tela === 'titulo' && (
        <div
          className="relative flex h-full w-full cursor-pointer flex-col items-center justify-end pb-12 sm:pb-16"
          onClick={() => onMudarTela('menu')}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onMudarTela('menu');
            }}
            className="rounded-xl border-2 border-[#f4c668]/90 bg-[#1d232c]/88 px-8 py-3.5 text-base font-extrabold tracking-wider text-[#fff2cc] uppercase shadow-[0_8px_28px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.22)] transition hover:scale-105 hover:border-[#ffe29b] hover:bg-[#2a313d] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#f4c668] sm:px-10 sm:py-4 sm:text-lg"
          >
            Pressione para iniciar
          </button>
          <p className="mt-3 text-xs font-medium tracking-wide text-slate-200/80 drop-shadow">
            Clique ou pressione Enter
          </p>
        </div>
      )}

      {/* TELA 2: MENU CENTRAL */}
      {tela === 'menu' && (
        <div className="relative flex h-full w-full items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border-2 border-[#94a3b8]/35 bg-[#18202b]/94 p-6 shadow-[0_24px_64px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.12)] sm:p-7">
            <div className="mb-6 flex flex-col items-center text-center">
              <div className="mb-1 flex items-center gap-2 text-[#f4c668]">
                <Compass className="h-5 w-5" />
                <span className="text-xs font-bold tracking-[0.22em] uppercase">
                  Build &amp; Craft
                </span>
              </div>
              <h1 className="text-2xl font-black tracking-tight text-white">
                Menu Principal
              </h1>
              <p className="mt-1.5 text-xs text-slate-300/85">
                {totalLiberados} / {BIOMAS_SELECIONAVEIS.length} biomas desbloqueados
              </p>
            </div>

            <nav className="flex flex-col gap-3" aria-label="Menu principal do jogo">
              <button
                type="button"
                disabled={carregandoMundo}
                onClick={() => onMudarTela('escolher_slot_novo')}
                className="flex w-full items-center justify-center gap-2.5 rounded-xl border-2 border-[#f4c668]/80 bg-gradient-to-b from-[#d98a2b] to-[#a85f18] px-5 py-3.5 text-sm font-extrabold tracking-wide text-white uppercase shadow-[0_4px_14px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,235,180,0.35)] transition hover:brightness-110 active:translate-y-[1px] disabled:opacity-50"
              >
                <Play className="h-4 w-4 fill-current" />
                Novo Jogo
              </button>

              <button
                type="button"
                disabled={carregandoMundo}
                onClick={() => onMudarTela('escolher_slot_voo')}
                className="flex w-full flex-col items-center justify-center rounded-xl border-2 border-sky-300/60 bg-gradient-to-b from-sky-700/90 to-sky-900/95 px-5 py-2.5 text-sm font-extrabold tracking-wide text-sky-50 uppercase shadow-[0_4px_14px_rgba(0,0,0,0.35)] transition hover:border-sky-200 hover:brightness-110 active:translate-y-[1px] disabled:opacity-50"
              >
                <span className="flex items-center gap-2">
                  <Feather className="h-4 w-4 text-sky-200" />
                  Modo Voo
                </span>
                <span className="mt-0.5 text-[10px] font-medium tracking-normal text-sky-100/85 normal-case">
                  Energia infinita · Y sobe · G desce · 4× mais rápido voando
                </span>
              </button>

              <button
                type="button"
                disabled={!temAlgumSave || carregandoMundo}
                onClick={() => onMudarTela('carregar_jogo')}
                className="flex w-full flex-col items-center justify-center rounded-xl border border-slate-400/25 bg-[#232e3d] px-5 py-3 text-sm font-bold tracking-wide text-slate-100 uppercase transition hover:border-[#f4c668]/50 hover:bg-[#2c3a4d] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <span className="flex items-center gap-2">
                  <FolderOpen className="h-4 w-4 text-[#f4c668]" />
                  Carregar Jogo
                </span>
                <span className="mt-0.5 text-[11px] font-medium tracking-normal text-slate-300 normal-case">
                  {temAlgumSave
                    ? `${totalSavesOcupados} de ${TOTAL_SLOTS_SAVE} slots ocupados`
                    : 'Nenhum jogo salvo'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setModal('opcoes')}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-400/25 bg-[#232e3d] px-5 py-3 text-sm font-bold tracking-wide text-slate-100 uppercase transition hover:border-[#f4c668]/50 hover:bg-[#2c3a4d]"
              >
                <Settings className="h-4 w-4 text-sky-300" />
                Opções
              </button>

              <button
                type="button"
                onClick={() => setModal('creditos')}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-400/25 bg-[#232e3d] px-5 py-3 text-sm font-bold tracking-wide text-slate-100 uppercase transition hover:border-[#f4c668]/50 hover:bg-[#2c3a4d]"
              >
                <BookOpen className="h-4 w-4 text-emerald-300" />
                Créditos
              </button>
            </nav>
          </div>
        </div>
      )}

      {/* TELA 3: SELEÇÃO DE 1 DOS 3 SLOTS DE SAVE */}
      {ehTelaSlots && (
        <div className="relative flex h-full w-full flex-col overflow-y-auto px-4 py-6 sm:px-8 sm:py-8">
          <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-black tracking-tight text-white drop-shadow sm:text-3xl">
                  {ehModoCarregar
                    ? 'Carregar Jogo'
                    : ehModoVooSlot
                      ? 'Escolha o Slot · Modo Voo'
                      : 'Escolha o Slot de Save'}
                </h2>
                <p className="mt-1 text-sm text-slate-200/85">
                  {ehModoCarregar
                    ? 'Selecione um dos 3 slots salvos para continuar sua jornada.'
                    : 'Ao substituir um slot ocupado, os biomas explorados do save antigo são preservados permanentemente.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onMudarTela('menu')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300/25 bg-[#1b2533]/92 px-3.5 py-2 text-xs font-bold tracking-wide text-slate-100 uppercase transition hover:border-slate-300/50 hover:bg-[#263448] whitespace-nowrap"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Voltar
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {indicesSlots.map((slotIdx) => {
                const resumo = slots[slotIdx] ?? null;
                const biomaInfo = resumo
                  ? BIOMAS_SELECIONAVEIS.find((b) => b.id === resumo.biomaId)
                  : undefined;
                const desabilitado = carregandoMundo || (ehModoCarregar && !resumo);

                return (
                  <button
                    key={slotIdx}
                    type="button"
                    disabled={desabilitado}
                    onClick={() => {
                      if (ehModoCarregar) {
                        onCarregarSlot(slotIdx);
                      } else {
                        onSelecionarSlotNovo(slotIdx, ehModoVooSlot);
                      }
                    }}
                    className={`group flex flex-col overflow-hidden rounded-2xl border-2 text-left shadow-[0_14px_34px_rgba(0,0,0,0.48)] transition duration-200 ${
                      desabilitado
                        ? 'cursor-not-allowed border-slate-600/25 bg-[#131a24]/75 opacity-55'
                        : 'border-slate-300/25 bg-[#161f2c]/95 hover:-translate-y-1 hover:border-[#f4c668]'
                    }`}
                  >
                    <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#0c1522]">
                      {biomaInfo ? (
                        <ArteBiomaCard bioma={biomaInfo} />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-[#162233] to-[#0e1724] text-slate-400">
                          <FolderOpen className="h-8 w-8 opacity-45" />
                          <span className="text-xs font-semibold tracking-wider uppercase opacity-75">
                            Slot Vazio
                          </span>
                        </div>
                      )}
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#161f2c] via-[#161f2c]/55 to-transparent" />
                      <span className="absolute left-3 top-3 rounded-md border border-white/15 bg-[#0f1724]/85 px-2.5 py-1 text-[11px] font-extrabold tracking-wider text-[#f4c668] uppercase">
                        Slot {slotIdx + 1}
                      </span>
                      {resumo?.modoVoo && (
                        <span className="absolute right-3 top-3 rounded-md border border-sky-300/40 bg-sky-950/85 px-2 py-0.5 text-[10px] font-bold text-sky-200 uppercase">
                          Voo
                        </span>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-4">
                      {resumo ? (
                        <>
                          <div>
                            <h3 className="text-base font-extrabold tracking-tight text-white group-hover:text-[#ffd980]">
                              {resumo.biomaNome}
                            </h3>
                            <p className="mt-1 font-mono text-[11px] text-slate-300/85">
                              Semente: {resumo.seed}
                            </p>
                          </div>

                          <div className="mt-4 space-y-1.5 border-t border-slate-500/20 pt-3 text-[11px] text-slate-300">
                            <div className="flex items-center justify-between">
                              <span>Dia</span>
                              <span className="font-mono font-bold text-slate-100 tabular-nums">
                                {resumo.dia}
                              </span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span>Tempo de jogo</span>
                              <span className="font-mono font-bold text-sky-300 tabular-nums">
                                {formatarTempoJogado(resumo.tempoJogadoSegundos)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span>Biomas explorados</span>
                              <span className="font-mono font-bold text-emerald-300 tabular-nums">
                                {resumo.biomasExploradosCount}
                              </span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span>Salvo em</span>
                              <span className="font-mono text-slate-400 tabular-nums">
                                {formatarDataSave(resumo.atualizadoEm)}
                              </span>
                            </div>
                          </div>

                          {!ehModoCarregar && (
                            <p className="mt-3 rounded-lg border border-amber-400/25 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-200">
                              Substituir slot (biomas explorados serão mantidos)
                            </p>
                          )}
                        </>
                      ) : (
                        <div className="flex flex-1 flex-col justify-between">
                          <div>
                            <h3 className="text-base font-bold text-slate-200">
                              {ehModoCarregar ? 'Nenhum save' : 'Criar novo save'}
                            </h3>
                            <p className="mt-1 text-xs text-slate-400">
                              {ehModoCarregar
                                ? 'Este slot ainda não possui progresso.'
                                : 'Escolha um bioma desbloqueado para iniciar na Vila.'}
                            </p>
                          </div>
                          {!ehModoCarregar && (
                            <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-[#f4c668]">
                              <Play className="h-3.5 w-3.5 fill-current" />
                              Usar Slot {slotIdx + 1}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TELA 4: ESCOLHA ENTRE TODOS OS 25 BIOMAS */}
      {tela === 'novo_jogo' && (
        <div className="relative flex h-full w-full flex-col overflow-hidden px-4 py-5 sm:px-8 sm:py-6">
          <div className="mx-auto flex h-full w-full max-w-6xl flex-col">
            <div className="mb-4 flex shrink-0 flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-black tracking-tight text-white drop-shadow sm:text-3xl">
                  Escolha seu Bioma Inicial
                </h2>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-200/85 sm:text-sm">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#ffd980]">
                    <MapPin className="h-3.5 w-3.5" />
                    Slot {slotSelecionadoNovo + 1}
                    {modoVooPendente ? ' · Modo Voo' : ''}
                  </span>
                  <span>
                    {totalLiberados} / {BIOMAS_SELECIONAVEIS.length} biomas desbloqueados
                  </span>
                  <span className="text-slate-300/75">
                    Explore outros biomas no mundo para liberá-los permanentemente.
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setOrdemEmbaralhada(embaralharLista(BIOMAS_SELECIONAVEIS.map((b) => b.id)))
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300/25 bg-[#1b2533]/92 px-3.5 py-2 text-xs font-bold tracking-wide text-slate-100 uppercase transition hover:border-[#f4c668]/60 hover:bg-[#263448] whitespace-nowrap"
                >
                  <Shuffle className="h-3.5 w-3.5 text-[#f4c668]" />
                  Sortear
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onMudarTela(modoVooPendente ? 'escolher_slot_voo' : 'escolher_slot_novo')
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300/25 bg-[#1b2533]/92 px-3.5 py-2 text-xs font-bold tracking-wide text-slate-100 uppercase transition hover:border-slate-300/50 hover:bg-[#263448] whitespace-nowrap"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Voltar
                </button>
              </div>
            </div>

            <div className="scroll-fino min-h-0 flex-1 overflow-y-auto pr-1 pb-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {biomasOrdenados.map((bioma) => {
                  const liberado = ehBiomaDesbloqueado(biomasDesbloqueados, bioma.id);
                  return (
                    <button
                      key={bioma.id}
                      type="button"
                      disabled={carregandoMundo || !liberado}
                      onClick={() => {
                        if (!liberado) return;
                        onEscolherBioma(bioma, slotSelecionadoNovo, modoVooPendente);
                      }}
                      className={`group relative flex flex-col overflow-hidden rounded-xl border-2 text-left shadow-[0_12px_28px_rgba(0,0,0,0.45)] transition duration-200 ${
                        liberado
                          ? 'border-slate-200/25 bg-[#151d28] hover:-translate-y-1 hover:border-[#f4c668] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f4c668] disabled:cursor-wait disabled:opacity-60'
                          : 'cursor-not-allowed border-slate-700/40 bg-[#111720]/90 opacity-80'
                      }`}
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#0e1929]">
                        <div
                          className={`h-full w-full transition duration-300 ${
                            liberado ? '' : 'grayscale-[0.75] brightness-[0.42]'
                          }`}
                        >
                          <ArteBiomaCard bioma={bioma} />
                        </div>
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#101822] via-[#101822]/55 to-transparent" />
                        <span
                          className="absolute bottom-2.5 left-3 h-1.5 w-8 rounded-full shadow"
                          style={{ backgroundColor: bioma.corDestaque }}
                          aria-hidden="true"
                        />
                        {!liberado && (
                          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-[#090f17]/45 px-3 text-center">
                            <span className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-300/30 bg-[#111924]/90 text-slate-200 shadow-lg">
                              <Lock className="h-5 w-5" />
                            </span>
                            <span className="rounded bg-[#0f1724]/85 px-2 py-0.5 text-[10px] font-bold tracking-wider text-slate-200 uppercase">
                              Bloqueado
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="px-3.5 py-2.5">
                        <h3
                          className={`text-sm font-extrabold tracking-tight ${
                            liberado ? 'text-white group-hover:text-[#ffd980]' : 'text-slate-300'
                          }`}
                        >
                          {bioma.nome}
                        </h3>
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-300/85">
                          {liberado
                            ? bioma.descricao
                            : 'Explore este bioma em uma partida para desbloqueá-lo.'}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: OPÇÕES */}
      {modal === 'opcoes' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#06111f]/75 p-4"
          onClick={() => setModal(null)}
        >
          <div
            className="scroll-fino max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border-2 border-[#94a3b8]/35 bg-[#18202b] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-5 flex items-center justify-between">
              <h3 className="text-lg font-extrabold tracking-tight text-white">
                Opções
              </h3>
              <button
                type="button"
                aria-label="Fechar opções"
                onClick={() => setModal(null)}
                className="rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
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
                  {(['baixa', 'media', 'alta'] as QualidadeGrafica[]).map((q) => (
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
                onClick={() => setModal(null)}
                className="rounded-xl border border-[#f4c668]/70 bg-[#2a3444] px-5 py-2 text-xs font-bold tracking-wide text-[#ffe3a3] uppercase transition hover:bg-[#354256]"
              >
                Concluir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CRÉDITOS */}
      {modal === 'creditos' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#06111f]/75 p-4"
          onClick={() => setModal(null)}
        >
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
              onClick={() => setModal(null)}
              className="mt-6 rounded-xl border border-[#f4c668]/70 bg-[#2a3444] px-6 py-2 text-xs font-bold tracking-wide text-[#ffe3a3] uppercase transition hover:bg-[#354256]"
            >
              Fechar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
