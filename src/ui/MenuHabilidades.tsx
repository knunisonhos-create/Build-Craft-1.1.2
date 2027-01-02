import { useMemo, useRef, useState } from 'react';
import {
  Anchor,
  ArrowUpRight,
  Compass,
  Crosshair,
  Eye,
  Flame,
  Footprints,
  Hammer,
  HeartPulse,
  Lock,
  Minus,
  Moon,
  Mountain,
  PawPrint,
  Pickaxe,
  Plus,
  RotateCcw,
  Shield,
  Snowflake,
  Sparkles,
  Sprout,
  Star,
  Sun,
  Sword,
  Trees,
  Users,
  Utensils,
  Waves,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import {
  ARESTAS_HABILIDADES,
  CATALOGO_HABILIDADES,
  COR_CATEGORIA_HABILIDADE,
  LISTA_HABILIDADES,
  contarVizinhosComprados,
  estaPotencializada,
  podeComprarHabilidade,
  temHabilidade,
  xpParaProximoNivel,
  type EstadoHabilidades,
  type HabilidadeId,
} from '../jogo/habilidadesLogica';

export interface MenuHabilidadesProps {
  estado: EstadoHabilidades;
  onComprar: (id: HabilidadeId) => { ok: boolean; motivo?: string };
  onFechar: () => void;
}

const RAIO_HEX = 34;

function pontosHexagono(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30);
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}

function iconePorHabilidade(id: HabilidadeId) {
  switch (id) {
    case 'centro':
      return Star;
    case 'golpe_preciso':
    case 'furia':
    case 'sangue_frio':
    case 'mestre_armas':
    case 'cacador_chefes':
      return Sword;
    case 'tiro_certo':
    case 'flecha_perfurante':
      return Crosshair;
    case 'pele_dura':
    case 'bloqueio_firme':
    case 'guardiao':
    case 'inquebravel':
      return Shield;
    case 'folego':
    case 'passo_leve':
    case 'equilibrio':
      return Wind;
    case 'vigor':
      return Zap;
    case 'resistencia':
    case 'cura_rapida':
      return HeartPulse;
    case 'maos_habeis':
    case 'eficiencia_total':
    case 'forjador':
    case 'mestre_forja':
    case 'construtor':
      return Hammer;
    case 'minerador':
      return Pickaxe;
    case 'lenhador':
      return Trees;
    case 'olho_cacador':
    case 'sentido_perigo':
      return Eye;
    case 'chama_interna':
    case 'tempestade_arcana':
      return Flame;
    case 'raizes_fortes':
    case 'colheita_abundante':
      return Sprout;
    case 'cozinheiro':
    case 'banquete':
      return Utensils;
    case 'pescador':
      return Anchor;
    case 'mensageiro':
    case 'passo_sombrio':
      return Footprints;
    case 'cacador_noturno':
      return Moon;
    case 'explorador':
    case 'cartografo':
      return Compass;
    case 'domador':
    case 'lider_vila':
    case 'heroi_vila':
      return Users;
    case 'arcanista':
      return Sparkles;
    case 'resistencia_frio':
      return Snowflake;
    case 'resistencia_calor':
      return Sun;
    case 'salto_longo':
      return ArrowUpRight;
    case 'alpinista':
      return Mountain;
    case 'nadador':
      return Waves;
    case 'domador_feras':
      return PawPrint;
    default:
      return Zap;
  }
}

export function MenuHabilidades({ estado, onComprar, onFechar }: MenuHabilidadesProps) {
  const [selecionadaId, setSelecionadaId] = useState<HabilidadeId>('centro');
  const [zoom, setZoom] = useState(0.62);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [msgFeedback, setMsgFeedback] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  const arrastandoRef = useRef(false);
  const moveuRef = useRef(false);
  const ultPtrRef = useRef({ x: 0, y: 0 });

  const setDesbloqueadas = useMemo(() => new Set(estado.desbloqueadas), [estado.desbloqueadas]);
  const defSel = CATALOGO_HABILIDADES[selecionadaId];
  const selComprada = setDesbloqueadas.has(selecionadaId);
  const selPot = estaPotencializada(estado, selecionadaId);
  const selCheck = podeComprarHabilidade(estado, selecionadaId);
  const selViz = contarVizinhosComprados(estado, selecionadaId);
  const corSel = COR_CATEGORIA_HABILIDADE[defSel.categoria];
  const IconeSel = iconePorHabilidade(defSel.id);

  const xpReq = xpParaProximoNivel(estado.nivel);
  const xpPct = Math.max(0, Math.min(100, (estado.xp / Math.max(1, xpReq)) * 100));
  const totalSkills = LISTA_HABILIDADES.length - 1;
  const totalDesbloq = Math.max(0, estado.desbloqueadas.length - 1);

  const handleComprar = (id: HabilidadeId) => {
    const res = onComprar(id);
    if (res.ok) {
      setMsgFeedback({
        tipo: 'ok',
        texto: `${CATALOGO_HABILIDADES[id].nome} desbloqueada!`,
      });
    } else {
      setMsgFeedback({
        tipo: 'erro',
        texto: res.motivo ?? 'Não foi possível desbloquear.',
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/68 px-3 py-4"
      onContextMenu={(e) => {
        e.preventDefault();
        onFechar();
      }}
    >
      <div className="flex h-[min(92vh,800px)] w-[min(97vw,1220px)] flex-col overflow-hidden rounded-2xl border border-[#f4c668]/30 bg-[#0c141d]/97 text-slate-100 shadow-2xl">
        {/* Cabeçalho */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#091018] px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#f4c668]/45 bg-[#f4c668]/15 text-[#f4c668]">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold tracking-wide text-[#f4c668]">
                Árvore de Habilidades
              </h2>
              <p className="text-[11px] text-slate-400">
                {totalDesbloq}/{totalSkills} habilidades • Cerque um hexágono para potencializá-lo
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Nível e XP */}
            <div className="flex min-w-[170px] flex-col gap-1 rounded-lg border border-white/10 bg-[#101a25] px-3 py-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-amber-200">Nível {estado.nivel}</span>
                <span className="font-mono text-slate-400">
                  {estado.xp}/{xpReq} XP
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-all duration-300"
                  style={{ width: `${xpPct}%` }}
                />
              </div>
            </div>

            {/* Pontos */}
            <div className="flex items-center gap-2 rounded-lg border border-[#f4c668]/45 bg-[#f4c668]/12 px-3 py-1.5">
              <Star className="h-4 w-4 text-[#f4c668]" />
              <div className="text-xs leading-tight">
                <div className="font-bold text-[#f4c668]">{estado.pontos} pt{estado.pontos === 1 ? '' : 's'}</div>
                <div className="text-[10px] text-amber-100/70">Disponíveis</div>
              </div>
            </div>

            {/* Controles de zoom */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.4, Math.round((z - 0.12) * 100) / 100))}
                className="rounded-lg border border-white/15 bg-white/5 p-1.5 text-slate-200 hover:bg-white/10"
                title="Afastar"
              >
                <Minus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(0.62);
                  setPan({ x: 0, y: 0 });
                }}
                className="rounded-lg border border-white/15 bg-white/5 p-1.5 text-slate-200 hover:bg-white/10"
                title="Centralizar árvore"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.35, Math.round((z + 0.12) * 100) / 100))}
                className="rounded-lg border border-white/15 bg-white/5 p-1.5 text-slate-200 hover:bg-white/10"
                title="Aproximar"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={onFechar}
              aria-label="Fechar árvore de habilidades"
              className="rounded-lg border border-white/15 bg-white/5 p-1.5 text-slate-300 transition hover:border-[#f4c668]/50 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Canvas SVG interativo */}
        <div
          className="relative min-h-0 flex-1 cursor-grab overflow-hidden bg-[radial-gradient(circle_at_50%_50%,#1b2c3d_0%,#0b121a_68%,#060a0f_100%)] active:cursor-grabbing"
          onWheel={(e) => {
            e.preventDefault();
            const d = e.deltaY < 0 ? 0.08 : -0.08;
            setZoom((z) => Math.max(0.4, Math.min(1.35, Math.round((z + d) * 100) / 100)));
          }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            arrastandoRef.current = true;
            moveuRef.current = false;
            ultPtrRef.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerMove={(e) => {
            if (!arrastandoRef.current) return;
            const dx = e.clientX - ultPtrRef.current.x;
            const dy = e.clientY - ultPtrRef.current.y;
            if (Math.hypot(dx, dy) > 3) moveuRef.current = true;
            ultPtrRef.current = { x: e.clientX, y: e.clientY };
            setPan((p) => ({ x: p.x + dx, y: p.y + dy }));
          }}
          onPointerUp={() => {
            arrastandoRef.current = false;
          }}
          onPointerLeave={() => {
            arrastandoRef.current = false;
          }}
        >
          <svg
            viewBox="-640 -640 1280 1280"
            className="h-full w-full select-none"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
          >
            {/* Guias sutis dos 6 anéis */}
            {[96, 186, 278, 372, 464, 558].map((r, i) => (
              <circle
                key={r}
                cx={0}
                cy={0}
                r={r}
                fill="none"
                stroke="rgba(244,198,104,0.08)"
                strokeWidth={i === 5 ? 1.5 : 1}
                strokeDasharray={i === 5 ? '6 6' : undefined}
              />
            ))}

            {/* Conexões entre hexágonos adjacentes */}
            {ARESTAS_HABILIDADES.map(([aId, bId]) => {
              const a = CATALOGO_HABILIDADES[aId];
              const b = CATALOGO_HABILIDADES[bId];
              const aOn = setDesbloqueadas.has(aId);
              const bOn = setDesbloqueadas.has(bId);
              const ambos = aOn && bOn;
              const disponivel = aOn !== bOn;
              return (
                <line
                  key={`${aId}-${bId}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={
                    ambos
                      ? '#f4c668'
                      : disponivel
                        ? 'rgba(244,198,104,0.38)'
                        : 'rgba(148,163,184,0.13)'
                  }
                  strokeWidth={ambos ? 3.2 : disponivel ? 1.9 : 1.2}
                  strokeDasharray={disponivel ? '5 5' : undefined}
                />
              );
            })}

            {/* Hexágonos (ícone limpo dentro, sem texto) */}
            {LISTA_HABILIDADES.map((hab) => {
              const comprada = setDesbloqueadas.has(hab.id);
              const pot = estaPotencializada(estado, hab.id);
              const adjComprado = hab.vizinhos.some((v) => setDesbloqueadas.has(v));
              const disponivel = !comprada && adjComprado;
              const podeComprar = disponivel && estado.pontos >= hab.custo;
              const selecionada = selecionadaId === hab.id;
              const cor = COR_CATEGORIA_HABILIDADE[hab.categoria];
              const Icone = iconePorHabilidade(hab.id);
              const raio = hab.id === 'centro' ? RAIO_HEX + 8 : RAIO_HEX;

              const fillHex = pot
                ? '#eab308'
                : comprada
                  ? cor.hex
                  : disponivel
                    ? '#15202b'
                    : '#0c131b';
              const fillOpacity = pot ? 0.56 : comprada ? 0.42 : 1;
              const strokeHex = selecionada
                ? '#fff3c4'
                : pot
                  ? '#fde047'
                  : comprada
                    ? cor.borda
                    : podeComprar
                      ? '#f4c668'
                      : disponivel
                        ? 'rgba(244,198,104,0.38)'
                        : 'rgba(148,163,184,0.25)';

              return (
                <g
                  key={hab.id}
                  data-skill-id={hab.id}
                  className="cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (moveuRef.current) return;
                    setSelecionadaId(hab.id);
                    setMsgFeedback(null);
                  }}
                >
                  {pot && (
                    <polygon
                      points={pontosHexagono(hab.x, hab.y, raio + 7)}
                      fill="none"
                      stroke="#fde047"
                      strokeWidth={2}
                      opacity={0.75}
                    />
                  )}
                  {selecionada && (
                    <polygon
                      points={pontosHexagono(hab.x, hab.y, raio + 4)}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth={2.2}
                      opacity={0.9}
                    />
                  )}
                  <polygon
                    points={pontosHexagono(hab.x, hab.y, raio)}
                    fill={fillHex}
                    fillOpacity={fillOpacity}
                    stroke={strokeHex}
                    strokeWidth={selecionada || pot || comprada ? 2.8 : 1.7}
                  />
                  {comprada && (
                    <polygon
                      points={pontosHexagono(hab.x, hab.y, raio - 5)}
                      fill={pot ? '#fef08a' : cor.hex}
                      fillOpacity={pot ? 0.24 : 0.18}
                      stroke={pot ? '#fef08a' : cor.borda}
                      strokeWidth={1}
                      strokeOpacity={0.55}
                    />
                  )}
                  <foreignObject
                    x={hab.x - 15}
                    y={hab.y - 15}
                    width={30}
                    height={30}
                    style={{ pointerEvents: 'none' }}
                  >
                    <div className="flex h-full w-full items-center justify-center">
                      {comprada || disponivel ? (
                        <Icone
                          className={hab.id === 'centro' ? 'h-6 w-6' : 'h-5 w-5'}
                          style={{
                            color: comprada ? (pot ? '#fef9c3' : '#ffffff') : podeComprar ? '#f4c668' : '#94a3b8',
                            opacity: comprada ? 1 : podeComprar ? 0.92 : 0.55,
                          }}
                        />
                      ) : (
                        <Lock className="h-4 w-4 text-slate-600" />
                      )}
                    </div>
                  </foreignObject>
                </g>
              );
            })}
          </svg>

          {/* Legenda discreta no canto superior esquerdo */}
          <div className="pointer-events-none absolute left-3 top-3 flex flex-col gap-1 rounded-lg border border-white/10 bg-[#091018]/85 px-2.5 py-2 text-[10px] text-slate-300">
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm border border-[#fde047] bg-[#eab308]/60" />
              <span>Potencializada (todos os vizinhos)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm border border-sky-300 bg-sky-400/50" />
              <span>Desbloqueada (preenchida)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm border border-[#f4c668] bg-[#15202b]" />
              <span>Disponível para compra</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm border border-slate-600 bg-[#0c131b]" />
              <span>Bloqueada (sem vizinho)</span>
            </div>
          </div>
        </div>

        {/* Painel inferior dedicado com todas as informações e ação do hexágono selecionado */}
        <div className="flex shrink-0 flex-col gap-3 border-t border-white/10 bg-[#091018] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border-2 bg-[#14202c]"
              style={{ borderColor: selPot ? '#fde047' : corSel.hex }}
            >
              <IconeSel className="h-6 w-6" style={{ color: selPot ? '#fef08a' : corSel.borda }} />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-slate-100">{defSel.nome}</h3>
                <span
                  className="rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                  style={{
                    borderColor: `${corSel.hex}66`,
                    color: corSel.borda,
                    backgroundColor: `${corSel.hex}18`,
                  }}
                >
                  {defSel.anel === 0 ? 'Centro' : `Anel ${defSel.anel}`} · {corSel.label}
                </span>
                {selPot && (
                  <span className="rounded border border-yellow-300/60 bg-yellow-400/18 px-1.5 py-0.5 text-[10px] font-bold uppercase text-yellow-200">
                    Potencializada
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-200">{defSel.descricao}</p>
              <p className={`text-[11px] ${selPot ? 'font-semibold text-yellow-200' : 'text-amber-200/70'}`}>
                {defSel.descricaoPotencializada}{' '}
                <span className="font-mono text-slate-400">
                  ({selViz.comprados}/{selViz.total} vizinhos)
                </span>
              </p>
              {msgFeedback && (
                <p
                  className={`text-[11px] font-semibold ${
                    msgFeedback.tipo === 'ok' ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {msgFeedback.texto}
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-stretch gap-1.5 sm:items-end">
            {selComprada ? (
              <div className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-4 py-2 text-xs font-bold text-emerald-200">
                <Sparkles className="h-4 w-4" />
                {selPot ? 'Potencializada!' : 'Desbloqueada'}
              </div>
            ) : (
              <>
                <button
                  type="button"
                  disabled={!selCheck.pode}
                  onClick={() => handleComprar(defSel.id)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-bold transition ${
                    selCheck.pode
                      ? 'border-[#f4c668] bg-[#f4c668]/25 text-[#fef08a] hover:bg-[#f4c668]/38'
                      : 'cursor-not-allowed border-white/15 bg-slate-800/70 text-slate-400'
                  }`}
                >
                  <Star className="h-3.5 w-3.5" />
                  Desbloquear ({defSel.custo} pt)
                </button>
                {!selCheck.pode && selCheck.motivo && (
                  <span className="text-[10px] text-rose-300/90">{selCheck.motivo}</span>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
