import { useCallback, useEffect, useRef, useState } from 'react';
import { Compass, MapPin, Minus, Plus, Trash2, X, XCircle } from 'lucide-react';
import {
  TAMANHO_CELULA_NEVOA,
  type CategoriaMarcadorMapa,
  type MarcadorMapa,
} from '../jogo/sobrevivenciaLogica';
import { CENTRO_CONTINENTE_X, CENTRO_CONTINENTE_Z, TAMANHO_CHUNK } from '../tipos';
import { chunksVisiveisMapa } from './mapaTerrenoLogica';
import {
  PASSO_ZOOM_MAPA_BOTAO,
  PASSO_ZOOM_MAPA_RODA,
  ZOOM_MAPA_PCT_MAX,
  ZOOM_MAPA_PCT_MIN,
  ZOOM_MAPA_PCT_PADRAO,
  passoZoomMapa,
  pxPorTileMapa,
  rotuloZoomMapa,
} from './mapaZoomLogica';
import type { InfoAcampamentoBandidosMapa } from '../jogo/acampamentoBandidosLogica';
import type { InfoVilarejoRuinasMapa } from '../jogo/vilarejoRuinasLogica';
import type { ResolverChunkMinimap } from './Minimapa';
import type { AreaMapaMissao } from '../jogo/missoesEventoLogica';
import type { InfoVilaMapa } from '../jogo/distribuicaoVilasMundo';
import type { InfoCidadeMapa } from '../jogo/distribuicaoCidadesMundo';
import { filtrarSegmentosEstradaExplorados } from '../gen/mundo/estradas';
import type { EstradaSerializada } from '../tipos';

export interface MapaExpandidoProps {
  aberto: boolean;
  onFechar: () => void;
  rgba: Uint8ClampedArray | null;
  tamanhoMapa: number;
  jogadorMundoX: number;
  jogadorMundoZ: number;
  jogadorYaw: number;
  acampamento?: { mundoX: number; mundoZ: number } | null;
  vila?: { mundoX: number; mundoZ: number } | null;
  areaMissao?: AreaMapaMissao | null;
  outraVila?: { mundoX: number; mundoZ: number; nome: string } | null;
  vilas?: InfoVilaMapa[];
  cidades?: InfoCidadeMapa[];
  acampamentosBandidos?: InfoAcampamentoBandidosMapa[];
  vilarejoRuinas?: InfoVilarejoRuinasMapa | null;
  celulasExploradas: Set<string>;
  /** Mesmo resolvedor de chunks do minimapa: devolve o terreno real (tiles) de cada chunk 16×16. */
  resolverChunk?: ResolverChunkMinimap;
  /** Visão geral 256×256 de todo o mundo com biomas reais, exibida instantaneamente em qualquer zoom. */
  obterOverviewMundo?: () => {
    seedKey: string;
    rgba: Uint8ClampedArray;
    lado: number;
    minX: number;
    minZ: number;
    larguraMundo: number;
    alturaMundo: number;
    completo?: boolean;
  } | null;
  /** Refina sob demanda um chunk ainda provisório fora da janela inicial (ex.: após reload do save). */
  refinarChunk?: (cx: number, cz: number) => boolean;
  marcadores: MarcadorMapa[];
  onAdicionarMarcador: (m: Omit<MarcadorMapa, 'id'>) => void;
  onRemoverMarcador: (id: string) => void;
  missaoAtiva?: { titulo: string; pedidoResumo: string } | null;
  onDesistirMissao?: () => void;
  /** Radar de monstros próximos quando Brincos de prata está equipado. */
  monstrosProximos?: Array<{ mundoX: number; mundoZ: number }>;
  /** Estradas planejadas do mundo (somente os trechos já explorados são desenhados). */
  estradas?: EstradaSerializada[];
  versaoEstradas?: number;
}

const CATEGORIAS: ReadonlyArray<{ id: CategoriaMarcadorMapa; label: string; cor: string }> = [
  { id: 'base', label: 'Base', cor: '#f59e0b' },
  { id: 'minerio', label: 'Minério', cor: '#38bdf8' },
  { id: 'vila', label: 'Vila', cor: '#22c55e' },
  { id: 'perigo', label: 'Perigo', cor: '#ef4444' },
  { id: 'custom', label: 'Ponto', cor: '#e879f9' },
];

export function MapaExpandido({
  aberto,
  onFechar,
  rgba,
  tamanhoMapa,
  jogadorMundoX,
  jogadorMundoZ,
  jogadorYaw,
  areaMissao,
  celulasExploradas,
  resolverChunk,
  obterOverviewMundo,
  refinarChunk,
  marcadores,
  onAdicionarMarcador,
  onRemoverMarcador,
  missaoAtiva,
  onDesistirMissao,
  monstrosProximos,
  estradas,
  versaoEstradas,
}: MapaExpandidoProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const areaMapaRef = useRef<HTMLDivElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const fogCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overviewCanvasRef = useRef<{
    seedKey: string;
    canvas: HTMLCanvasElement;
    minX: number;
    minZ: number;
    larguraMundo: number;
    alturaMundo: number;
  } | null>(null);
  const estavaAbertoRef = useRef(false);
  const cacheChunksRef = useRef<Map<string, { canvas: HTMLCanvasElement; provisorio: boolean; quadro: number }>>(new Map());
  const quadroRef = useRef(0);
  const bufChunkRef = useRef<Uint8ClampedArray>(new Uint8ClampedArray(TAMANHO_CHUNK * TAMANHO_CHUNK * 4));
  const rafRefinarRef = useRef<number | null>(null);
  const rafOverviewRef = useRef<number | null>(null);
  const pendentesRefinarRef = useRef<Array<[number, number]>>([]);
  const naoRefinaveisRef = useRef<Set<string>>(new Set());
  const desenharRef = useRef<() => void>(() => {});

  /** Zoom exibido em porcentagem, sempre entre 0% (mais afastado) e 40% (mais aproximado). */
  const [zoomPct, setZoomPct] = useState(ZOOM_MAPA_PCT_PADRAO);
  const [centroX, setCentroX] = useState(jogadorMundoX);
  const [centroZ, setCentroZ] = useState(jogadorMundoZ);
  const [modoMarcar, setModoMarcar] = useState(false);
  const [categoriaNova, setCategoriaNova] = useState<CategoriaMarcadorMapa>('base');
  const [nomeNovo, setNomeNovo] = useState('');
  const [confirmandoDesistencia, setConfirmandoDesistencia] = useState(false);

  const arrastandoRef = useRef(false);
  const moveuRef = useRef(false);
  const ultMouseRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    setConfirmandoDesistencia(false);
  }, [aberto, missaoAtiva?.titulo]);

  useEffect(() => {
    if (aberto && !estavaAbertoRef.current) {
      setCentroX(jogadorMundoX);
      setCentroZ(jogadorMundoZ);
    }
    estavaAbertoRef.current = aberto;
  }, [aberto, jogadorMundoX, jogadorMundoZ]);

  useEffect(() => {
    cacheChunksRef.current.clear();
    naoRefinaveisRef.current.clear();
    if (!rgba || tamanhoMapa <= 0) {
      offscreenRef.current = null;
      return;
    }
    const off = document.createElement('canvas');
    off.width = tamanhoMapa;
    off.height = tamanhoMapa;
    const octx = off.getContext('2d');
    if (octx) {
      const img = octx.createImageData(tamanhoMapa, tamanhoMapa);
      img.data.set(rgba);
      octx.putImageData(img, 0, 0);
    }
    offscreenRef.current = off;
  }, [rgba, tamanhoMapa]);

  const obterChunkCanvasMapa = (
    cx: number,
    cz: number,
    quadro: number,
  ): { canvas: HTMLCanvasElement; provisorio: boolean } | null => {
    if (!resolverChunk) return null;
    const cache = cacheChunksRef.current;
    const chave = `${cx},${cz}`;
    const existente = cache.get(chave);
    if (existente && (!existente.provisorio || existente.quadro === quadro || quadro - existente.quadro < 8)) {
      return { canvas: existente.canvas, provisorio: existente.provisorio };
    }
    const buf = bufChunkRef.current;
    const res = resolverChunk(cx, cz, buf);
    if (!res.ok) {
      return existente ? { canvas: existente.canvas, provisorio: existente.provisorio } : null;
    }
    const canvasChunk = existente ? existente.canvas : document.createElement('canvas');
    if (!existente) {
      canvasChunk.width = TAMANHO_CHUNK;
      canvasChunk.height = TAMANHO_CHUNK;
    }
    const cctx = canvasChunk.getContext('2d');
    if (!cctx) return null;
    const img = cctx.createImageData(TAMANHO_CHUNK, TAMANHO_CHUNK);
    img.data.set(buf);
    cctx.putImageData(img, 0, 0);
    cache.set(chave, { canvas: canvasChunk, provisorio: res.provisorio, quadro });
    while (cache.size > 2400) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
    return { canvas: canvasChunk, provisorio: res.provisorio };
  };

  const desenhar = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#070c12';
    ctx.fillRect(0, 0, w, h);

    const pxPorTile = pxPorTileMapa(zoomPct);
    const metadeMapa = tamanhoMapa * 0.5;
    const mundoParaTelaX = (mx: number) => w * 0.5 + (mx - centroX) * pxPorTile;
    const mundoParaTelaY = (mz: number) => h * 0.5 + (mz - centroZ) * pxPorTile;

    // 1. Visão geral completa do mundo (coberta pela névoa de guerra nas áreas inexploradas).
    ctx.save();
    const overviewData = obterOverviewMundo ? obterOverviewMundo() : null;
    if (overviewData) {
      if (!overviewCanvasRef.current || overviewCanvasRef.current.seedKey !== overviewData.seedKey) {
        const oc = document.createElement('canvas');
        oc.width = overviewData.lado;
        oc.height = overviewData.lado;
        const octx = oc.getContext('2d');
        if (octx) {
          const img = octx.createImageData(overviewData.lado, overviewData.lado);
          img.data.set(overviewData.rgba);
          octx.putImageData(img, 0, 0);
        }
        overviewCanvasRef.current = {
          seedKey: overviewData.seedKey,
          canvas: oc,
          minX: overviewData.minX,
          minZ: overviewData.minZ,
          larguraMundo: overviewData.larguraMundo,
          alturaMundo: overviewData.alturaMundo,
        };
      }
      const ov = overviewCanvasRef.current;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(
        ov.canvas,
        mundoParaTelaX(ov.minX),
        mundoParaTelaY(ov.minZ),
        ov.larguraMundo * pxPorTile,
        ov.alturaMundo * pxPorTile,
      );
      if (overviewData.completo === false && rafOverviewRef.current === null) {
        rafOverviewRef.current = window.requestAnimationFrame(() => {
          rafOverviewRef.current = null;
          desenharRef.current();
        });
      }
    }

    // 2. Terreno real em detalhe por chunks 16×16 sobreposto à visão geral.
    ctx.imageSmoothingEnabled = false;
    quadroRef.current++;
    const quadro = quadroRef.current;

    if (resolverChunk) {
      const visiveis = chunksVisiveisMapa(centroX, centroZ, w, h, pxPorTile);
      const ladoChunkPx = TAMANHO_CHUNK * pxPorTile;
      const pendentesRefinar: Array<{ cx: number; cz: number; d2: number }> = [];
      const permitirRefino = visiveis.length <= 700;
      const desenharMacroProvisorio = pxPorTile >= 0.48 && visiveis.length <= 700;

      if (visiveis.length <= 1600) {
        for (let vi = 0; vi < visiveis.length; vi++) {
          const { cx, cz } = visiveis[vi];
          const entradaChunk = obterChunkCanvasMapa(cx, cz, quadro);
          if (!entradaChunk) continue;
          if (permitirRefino && entradaChunk.provisorio && !naoRefinaveisRef.current.has(`${cx},${cz}`)) {
            const dxC = cx * TAMANHO_CHUNK + TAMANHO_CHUNK * 0.5 - centroX;
            const dzC = cz * TAMANHO_CHUNK + TAMANHO_CHUNK * 0.5 - centroZ;
            pendentesRefinar.push({ cx, cz, d2: dxC * dxC + dzC * dzC });
          }
          if (!overviewData || !entradaChunk.provisorio || desenharMacroProvisorio) {
            ctx.drawImage(
              entradaChunk.canvas,
              mundoParaTelaX(cx * TAMANHO_CHUNK),
              mundoParaTelaY(cz * TAMANHO_CHUNK),
              ladoChunkPx + 0.6,
              ladoChunkPx + 0.6,
            );
          }
        }
      } else if (overviewData && pxPorTile >= 0.12) {
        // No afastamento intermediário, mantém os chunks detalhados já em cache visíveis sobre a visão geral.
        for (const [chave, entry] of cacheChunksRef.current.entries()) {
          if (entry.provisorio) continue;
          const sep = chave.indexOf(',');
          if (sep <= 0) continue;
          const cx = Number(chave.slice(0, sep));
          const cz = Number(chave.slice(sep + 1));
          const sx = mundoParaTelaX(cx * TAMANHO_CHUNK);
          const sy = mundoParaTelaY(cz * TAMANHO_CHUNK);
          if (sx + ladoChunkPx < 0 || sx > w || sy + ladoChunkPx < 0 || sy > h) continue;
          ctx.drawImage(entry.canvas, sx, sy, ladoChunkPx + 0.6, ladoChunkPx + 0.6);
        }
      } else if (!overviewData) {
        // Fallback caso não haja overview: amostra em grade grossa (<= ~650 chunks).
        const passoChunk = Math.max(2, Math.ceil(Math.sqrt(visiveis.length / 650)));
        const meioX = w / (2 * pxPorTile);
        const meioZ = h / (2 * pxPorTile);
        const cx0 = Math.floor((centroX - meioX) / (TAMANHO_CHUNK * passoChunk)) * passoChunk;
        const cx1 = Math.floor((centroX + meioX) / TAMANHO_CHUNK);
        const cz0 = Math.floor((centroZ - meioZ) / (TAMANHO_CHUNK * passoChunk)) * passoChunk;
        const cz1 = Math.floor((centroZ + meioZ) / TAMANHO_CHUNK);
        const blocoPx = ladoChunkPx * passoChunk + 0.8;
        const buf = bufChunkRef.current;
        for (let cz = cz0; cz <= cz1; cz += passoChunk) {
          for (let cx = cx0; cx <= cx1; cx += passoChunk) {
            const res = resolverChunk(cx, cz, buf);
            if (!res.ok) continue;
            const iCentro = ((TAMANHO_CHUNK >> 1) * TAMANHO_CHUNK + (TAMANHO_CHUNK >> 1)) * 4;
            ctx.fillStyle = `rgb(${buf[iCentro]},${buf[iCentro + 1]},${buf[iCentro + 2]})`;
            ctx.fillRect(
              mundoParaTelaX(cx * TAMANHO_CHUNK) - 0.3,
              mundoParaTelaY(cz * TAMANHO_CHUNK) - 0.3,
              blocoPx,
              blocoPx,
            );
          }
        }
      }
      if (pendentesRefinar.length > 1) {
        pendentesRefinar.sort((a, b) => a.d2 - b.d2);
      }
      pendentesRefinarRef.current = pendentesRefinar.slice(0, 10).map((p) => [p.cx, p.cz]);
      if (pendentesRefinarRef.current.length > 0 && refinarChunk && rafRefinarRef.current === null) {
        rafRefinarRef.current = window.requestAnimationFrame(() => {
          rafRefinarRef.current = null;
          const lote = pendentesRefinarRef.current;
          let alterou = false;
          for (let i = 0; i < lote.length; i++) {
            const [rcx, rcz] = lote[i];
            const k = `${rcx},${rcz}`;
            if (refinarChunk(rcx, rcz)) {
              cacheChunksRef.current.delete(k);
              alterou = true;
            } else {
              naoRefinaveisRef.current.add(k);
              alterou = true;
            }
          }
          if (alterou) {
            desenharRef.current();
          }
        });
      }
    } else if (!overviewData && offscreenRef.current) {
      ctx.drawImage(
        offscreenRef.current,
        mundoParaTelaX(-metadeMapa),
        mundoParaTelaY(-metadeMapa),
        tamanhoMapa * pxPorTile,
        tamanhoMapa * pxPorTile,
      );
    }
    ctx.restore();

    // Grade sutil
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    // Em afastamentos grandes a grade de 32 blocos ficaria menor que 1 px: aumenta o passo.
    let passoGrade = 32;
    while (passoGrade * pxPorTile < 6) passoGrade *= 2;
    const gxIni = Math.floor((centroX - w / (2 * pxPorTile)) / passoGrade) * passoGrade;
    const gxFim = centroX + w / (2 * pxPorTile);
    for (let gx = gxIni; gx <= gxFim; gx += passoGrade) {
      const sx = mundoParaTelaX(gx);
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
      ctx.stroke();
    }
    const gzIni = Math.floor((centroZ - h / (2 * pxPorTile)) / passoGrade) * passoGrade;
    const gzFim = centroZ + h / (2 * pxPorTile);
    for (let gz = gzIni; gz <= gzFim; gz += passoGrade) {
      const sy = mundoParaTelaY(gz);
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
      ctx.stroke();
    }

    // Estradas mundiais: desenha SOMENTE os trechos já explorados (e abaixo da névoa de guerra)
    if (estradas && estradas.length > 0 && celulasExploradas && celulasExploradas.size > 0) {
      const trechos = filtrarSegmentosEstradaExplorados(estradas, celulasExploradas, TAMANHO_CELULA_NEVOA);
      if (trechos.length > 0) {
        const largBase = Math.max(1.8, Math.min(7, 3.0 * pxPorTile));
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // Contorno escuro para legibilidade em qualquer bioma
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.lineWidth = largBase + 1.6;
        ctx.beginPath();
        for (let i = 0; i < trechos.length; i++) {
          const t = trechos[i];
          ctx.moveTo(mundoParaTelaX(t.ax), mundoParaTelaY(t.az));
          ctx.lineTo(mundoParaTelaX(t.bx), mundoParaTelaY(t.bz));
        }
        ctx.stroke();

        // Miolo de pedra cinza para leito em terra
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = largBase;
        ctx.beginPath();
        for (let i = 0; i < trechos.length; i++) {
          const t = trechos[i];
          if (t.ehAgua) continue;
          ctx.moveTo(mundoParaTelaX(t.ax), mundoParaTelaY(t.az));
          ctx.lineTo(mundoParaTelaX(t.bx), mundoParaTelaY(t.bz));
        }
        ctx.stroke();

        // Miolo de madeira para pontes sobre rios
        ctx.strokeStyle = '#c0844e';
        ctx.lineWidth = largBase;
        ctx.beginPath();
        for (let i = 0; i < trechos.length; i++) {
          const t = trechos[i];
          if (!t.ehAgua) continue;
          ctx.moveTo(mundoParaTelaX(t.ax), mundoParaTelaY(t.az));
          ctx.lineTo(mundoParaTelaX(t.bx), mundoParaTelaY(t.bz));
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    // Névoa de guerra real: oculta todo o mapa e revela apenas células já exploradas
    if (!fogCanvasRef.current) {
      fogCanvasRef.current = document.createElement('canvas');
    }
    const fc = fogCanvasRef.current;
    if (fc.width !== w || fc.height !== h) {
      fc.width = w;
      fc.height = h;
    }
    const fctx = fc.getContext('2d');
    if (fctx) {
      fctx.globalCompositeOperation = 'source-over';
      fctx.fillStyle = '#060b12';
      fctx.fillRect(0, 0, w, h);
      if (celulasExploradas && celulasExploradas.size > 0) {
        fctx.globalCompositeOperation = 'destination-out';
        fctx.fillStyle = '#000000';
        const ladoPx = Math.max(2, TAMANHO_CELULA_NEVOA * pxPorTile + 1);
        for (const chave of celulasExploradas) {
          const sep = chave.indexOf(',');
          if (sep < 0) continue;
          const cx = Number(chave.slice(0, sep));
          const cz = Number(chave.slice(sep + 1));
          if (!Number.isFinite(cx) || !Number.isFinite(cz)) continue;
          const sx = mundoParaTelaX(cx * TAMANHO_CELULA_NEVOA);
          const sy = mundoParaTelaY(cz * TAMANHO_CELULA_NEVOA);
          if (sx + ladoPx < 0 || sx > w || sy + ladoPx < 0 || sy > h) continue;
          fctx.fillRect(sx - 0.5, sy - 0.5, ladoPx, ladoPx);
        }
      }
      fctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(fc, 0, 0);
    }

    // Todos os marcadores automáticos de pontos de interesse foram removidos do mapa mundi.
    const desenharPino = (mx: number, mz: number, cor: string, label: string) => {
      const sx = mundoParaTelaX(mx);
      const sy = mundoParaTelaY(mz);
      if (sx < -20 || sx > w + 20 || sy < -20 || sy > h + 20) return;
      ctx.beginPath();
      ctx.arc(sx, sy, 6, 0, Math.PI * 2);
      ctx.fillStyle = cor;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#090e14';
      ctx.stroke();

      ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(7,12,18,0.85)';
      const tw = ctx.measureText(label).width + 10;
      ctx.fillRect(sx - tw * 0.5, sy - 24, tw, 15);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(label, sx, sy - 13);
    };

    // Área/marcador da missão aceita na vila (exibida mesmo sobre a névoa de guerra)
    if (areaMissao) {
      const ax = mundoParaTelaX(areaMissao.mundoX);
      const ay = mundoParaTelaY(areaMissao.mundoZ);
      const raioPx = Math.max(10, areaMissao.raio * pxPorTile);
      if (areaMissao.tipoVisual === 'area_laranja' || areaMissao.tipoVisual === 'coleta_recurso') {
        const ehColeta = areaMissao.tipoVisual === 'coleta_recurso';
        ctx.save();
        ctx.beginPath();
        ctx.arc(ax, ay, raioPx, 0, Math.PI * 2);
        ctx.fillStyle = ehColeta ? 'rgba(16, 185, 129, 0.25)' : 'rgba(249, 115, 22, 0.25)';
        ctx.fill();
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = ehColeta ? '#34d399' : '#fb923c';
        ctx.stroke();
        ctx.restore();
      }
      const corMissao =
        areaMissao.tipoVisual === 'chefe'
          ? '#ef4444'
          : areaMissao.tipoVisual === 'escolta'
            ? '#a855f7'
            : areaMissao.tipoVisual === 'outra_vila'
              ? '#38bdf8'
              : areaMissao.tipoVisual === 'item_perdido'
                ? '#facc15'
                : areaMissao.tipoVisual === 'coleta_recurso'
                  ? '#10b981'
                  : '#f97316';
      desenharPino(areaMissao.mundoX, areaMissao.mundoZ, corMissao, areaMissao.rotulo);
    }

    for (const m of marcadores) {
      desenharPino(m.mundoX, m.mundoZ, m.cor, m.nome);
    }

    // Radar de monstros próximos (Brincos de prata)
    if (monstrosProximos && monstrosProximos.length > 0) {
      for (let i = 0; i < monstrosProximos.length; i++) {
        const mn = monstrosProximos[i];
        const sx = mundoParaTelaX(mn.mundoX);
        const sy = mundoParaTelaY(mn.mundoZ);
        if (sx < -8 || sx > w + 8 || sy < -8 || sy > h + 8) continue;
        ctx.beginPath();
        ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#ef4444';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#1f0909';
        ctx.stroke();
      }
    }

    const jx = mundoParaTelaX(jogadorMundoX);
    const jy = mundoParaTelaY(jogadorMundoZ);
    ctx.save();
    ctx.translate(jx, jy);
    ctx.rotate(-jogadorYaw);
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fillStyle = '#fde047';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#0b1219';
    ctx.stroke();
    ctx.restore();
  }, [
    areaMissao,
    celulasExploradas,
    centroX,
    centroZ,
    jogadorMundoX,
    jogadorMundoZ,
    jogadorYaw,
    marcadores,
    monstrosProximos,
    tamanhoMapa,
    zoomPct,
    resolverChunk,
    obterOverviewMundo,
    refinarChunk,
    estradas,
    versaoEstradas,
  ]);

  desenharRef.current = desenhar;

  useEffect(() => {
    if (aberto) {
      desenhar();
      return;
    }
    if (rafRefinarRef.current !== null) {
      window.cancelAnimationFrame(rafRefinarRef.current);
      rafRefinarRef.current = null;
    }
    if (rafOverviewRef.current !== null) {
      window.cancelAnimationFrame(rafOverviewRef.current);
      rafOverviewRef.current = null;
    }
  }, [aberto, desenhar]);

  useEffect(() => {
    return () => {
      if (rafRefinarRef.current !== null) {
        window.cancelAnimationFrame(rafRefinarRef.current);
        rafRefinarRef.current = null;
      }
      if (rafOverviewRef.current !== null) {
        window.cancelAnimationFrame(rafOverviewRef.current);
        rafOverviewRef.current = null;
      }
    };
  }, []);

  // Tela cheia: o canvas interno acompanha o tamanho real da área do mapa (nítido em qualquer resolução).
  useEffect(() => {
    if (!aberto) return;
    const area = areaMapaRef.current;
    const canvas = canvasRef.current;
    if (!area || !canvas) return;
    const ajustar = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(area.clientWidth * dpr));
      const h = Math.max(1, Math.round(area.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      desenhar();
    };
    ajustar();
    const observador = new ResizeObserver(ajustar);
    observador.observe(area);
    return () => observador.disconnect();
  }, [aberto, desenhar]);

  if (!aberto) return null;

  const telaParaMundo = (clientX: number, clientY: number): [number, number] | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * canvas.width;
    const py = ((clientY - rect.top) / rect.height) * canvas.height;
    const pxPorTile = pxPorTileMapa(zoomPct);
    const mx = centroX + (px - canvas.width * 0.5) / pxPorTile;
    const mz = centroZ + (py - canvas.height * 0.5) / pxPorTile;
    return [mx, mz];
  };

  const criarMarcadorEm = (mx: number, mz: number) => {
    const cat = CATEGORIAS.find((c) => c.id === categoriaNova) ?? CATEGORIAS[0];
    const nome = nomeNovo.trim() || cat.label;
    onAdicionarMarcador({
      nome,
      categoria: cat.id,
      cor: cat.cor,
      mundoX: Math.round(mx),
      mundoZ: Math.round(mz),
    });
    setNomeNovo('');
    setModoMarcar(false);
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-50 flex overflow-hidden bg-[#0c141d]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onFechar();
      }}
    >
      <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0c141d]">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/10 bg-[#091018] px-3 py-1.5">
          <div className="flex items-center gap-2.5">
            <Compass className="h-5 w-5 text-amber-300" />
            <div>
              <h2 className="text-sm font-bold text-amber-100">Mapa do Mundo</h2>
              <p className="hidden text-[11px] text-slate-400 md:block">
                Arraste para mover • Roda do mouse para zoom • Botão direito ou Marcar Ponto para criar marcador
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setZoomPct((p) => passoZoomMapa(p, -1, PASSO_ZOOM_MAPA_BOTAO))}
              disabled={zoomPct <= ZOOM_MAPA_PCT_MIN}
              className="rounded-lg border border-slate-200/15 bg-slate-800/80 p-1.5 text-slate-200 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
              title="Afastar zoom"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="min-w-[52px] text-center text-xs font-semibold text-slate-300">
              {rotuloZoomMapa(zoomPct)}
            </span>
            <button
              type="button"
              onClick={() => setZoomPct((p) => passoZoomMapa(p, 1, PASSO_ZOOM_MAPA_BOTAO))}
              disabled={zoomPct >= ZOOM_MAPA_PCT_MAX}
              className="rounded-lg border border-slate-200/15 bg-slate-800/80 p-1.5 text-slate-200 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
              title="Aproximar zoom"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setCentroX(CENTRO_CONTINENTE_X);
                setCentroZ(CENTRO_CONTINENTE_Z);
                setZoomPct(ZOOM_MAPA_PCT_MIN);
              }}
              className="rounded-lg border border-sky-300/30 bg-sky-500/15 px-2.5 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
              title="Enquadrar o mapa mundi inteiro (-40%)"
            >
              Mapa Mundi
            </button>
            <button
              type="button"
              onClick={() => {
                setCentroX(jogadorMundoX);
                setCentroZ(jogadorMundoZ);
              }}
              className="rounded-lg border border-amber-300/30 bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
            >
              Centralizar
            </button>
            <button
              type="button"
              onClick={onFechar}
              aria-label="Fechar mapa"
              className="rounded-lg border border-slate-200/15 bg-slate-800/80 p-1.5 text-slate-300 hover:bg-red-500/25 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <div ref={areaMapaRef} className="relative min-h-0 flex-1 overflow-hidden bg-[#070c12]">
            <canvas
              ref={canvasRef}
              width={780}
              height={560}
              className={modoMarcar ? 'h-full w-full cursor-crosshair' : 'h-full w-full cursor-grab active:cursor-grabbing'}
              onContextMenu={(e) => {
                e.preventDefault();
                const pos = telaParaMundo(e.clientX, e.clientY);
                if (pos) criarMarcadorEm(pos[0], pos[1]);
              }}
              onWheel={(e) => {
                e.preventDefault();
                const direcao = e.deltaY < 0 ? 1 : -1;
                setZoomPct((p) => passoZoomMapa(p, direcao, PASSO_ZOOM_MAPA_RODA));
              }}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                arrastandoRef.current = true;
                moveuRef.current = false;
                ultMouseRef.current = { x: e.clientX, y: e.clientY };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (!arrastandoRef.current) return;
                const dx = e.clientX - ultMouseRef.current.x;
                const dy = e.clientY - ultMouseRef.current.y;
                if (Math.hypot(dx, dy) > 3) moveuRef.current = true;
                ultMouseRef.current = { x: e.clientX, y: e.clientY };
                const canvas = canvasRef.current;
                if (!canvas) return;
                const rect = canvas.getBoundingClientRect();
                const escalaX = canvas.width / Math.max(1, rect.width);
                const escalaY = canvas.height / Math.max(1, rect.height);
                const pxPorTile = pxPorTileMapa(zoomPct);
                setCentroX((cx) => cx - (dx * escalaX) / pxPorTile);
                setCentroZ((cz) => cz - (dy * escalaY) / pxPorTile);
              }}
              onPointerUp={(e) => {
                const eraClique = arrastandoRef.current && !moveuRef.current;
                arrastandoRef.current = false;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                if (eraClique && modoMarcar) {
                  const pos = telaParaMundo(e.clientX, e.clientY);
                  if (pos) criarMarcadorEm(pos[0], pos[1]);
                }
              }}
            />
            <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg border border-slate-200/10 bg-[#091018]/90 px-3 py-1.5 text-[11px] text-slate-300">
              Posição: X {Math.round(jogadorMundoX)}, Z {Math.round(jogadorMundoZ)} • Áreas inexploradas ocultas pela névoa
            </div>
          </div>

          <div className="flex w-full flex-col gap-3 border-t border-slate-200/10 bg-[#0a121b] p-3 md:w-64 md:border-t-0 md:border-l">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-amber-200/90">
                Pontos de Interesse
              </span>
              <button
                type="button"
                onClick={() => setModoMarcar((v) => !v)}
                className={
                  modoMarcar
                    ? 'inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-semibold text-slate-950 transition'
                    : 'inline-flex items-center gap-1 rounded-lg border border-amber-300/30 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25'
                }
              >
                <MapPin className="h-3.5 w-3.5" />
                {modoMarcar ? 'Clique no mapa' : 'Marcar Ponto'}
              </button>
            </div>

            <div className="space-y-2 rounded-lg border border-slate-200/10 bg-[#0e1824] p-2.5">
              <input
                type="text"
                value={nomeNovo}
                onChange={(e) => setNomeNovo(e.target.value)}
                placeholder="Nome do marcador..."
                maxLength={24}
                className="w-full rounded border border-slate-200/15 bg-[#091018] px-2 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-300/50 focus:outline-none"
              />
              <div className="flex flex-wrap gap-1">
                {CATEGORIAS.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoriaNova(cat.id)}
                    className={
                      categoriaNova === cat.id
                        ? 'rounded px-2 py-0.5 text-[11px] font-medium text-slate-950 ring-2 ring-white/70 transition'
                        : 'rounded bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300 transition hover:bg-slate-700'
                    }
                    style={categoriaNova === cat.id ? { backgroundColor: cat.cor } : undefined}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden">
              {marcadores.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  Nenhum marcador salvo. Clique com o botão direito no mapa ou use Marcar Ponto.
                </p>
              ) : (
                marcadores.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200/10 bg-[#0f1a26] px-2.5 py-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setCentroX(m.mundoX);
                        setCentroZ(m.mundoZ);
                      }}
                      className="flex flex-1 items-center gap-2 text-left"
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: m.cor }}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-slate-100">{m.nome}</div>
                        <div className="text-[10px] text-slate-400">
                          X {m.mundoX}, Z {m.mundoZ}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoverMarcador(m.id)}
                      aria-label="Remover marcador"
                      className="rounded p-1 text-slate-400 hover:bg-red-500/20 hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            {missaoAtiva && onDesistirMissao && (
              <div className="shrink-0 space-y-2 rounded-lg border border-amber-300/25 bg-[#0e1824] p-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wide text-amber-300/90">
                  Missão Ativa
                </div>
                <div className="text-xs font-semibold text-amber-100">{missaoAtiva.titulo}</div>
                <div className="text-[11px] leading-snug text-slate-300">
                  {missaoAtiva.pedidoResumo}
                </div>
                {confirmandoDesistencia ? (
                  <div className="space-y-1.5 rounded border border-rose-400/35 bg-rose-950/35 p-2">
                    <p className="text-[11px] leading-snug text-rose-100">
                      Desistir? Uma nova missão surgirá amanhã.
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmandoDesistencia(false)}
                        className="flex-1 rounded border border-slate-200/15 bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmandoDesistencia(false);
                          onDesistirMissao();
                        }}
                        className="flex-1 rounded border border-rose-300/45 bg-rose-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-rose-500"
                      >
                        Confirmar
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmandoDesistencia(true)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/15 px-2.5 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Desistir da Missão
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
