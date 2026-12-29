import { useEffect, useRef } from 'react';
import {
  DURACAO_DANO_INIMIGO_MS,
  DURACAO_DANO_JOGADOR_MS,
  calcularEstadoAnimacaoDano,
  type ProjecaoTela,
} from '../jogo/indicadoresDanoLogica';

export interface IndicadorDanoInimigo {
  id: number;
  texto: string;
  wx: number;
  wy: number;
  wz: number;
  sxInicial: number;
  syInicial: number;
  jitterX: number;
  criadoMs: number;
}

export interface IndicadorDanoJogador {
  id: number;
  texto: string;
  jitterX: number;
  criadoMs: number;
}

interface IndicadoresDanoHudProps {
  danosInimigos: ReadonlyArray<IndicadorDanoInimigo>;
  danosJogador: ReadonlyArray<IndicadorDanoJogador>;
  projetarMundoParaTela: (x: number, y: number, z: number) => ProjecaoTela | null;
  onExpirarInimigos: (ids: number[]) => void;
  onExpirarJogador: (ids: number[]) => void;
}

export function IndicadoresDanoHud({
  danosInimigos,
  danosJogador,
  projetarMundoParaTela,
  onExpirarInimigos,
  onExpirarJogador,
}: IndicadoresDanoHudProps) {
  const refsInimigos = useRef<Map<number, HTMLSpanElement>>(new Map());
  const refsJogador = useRef<Map<number, HTMLSpanElement>>(new Map());
  const ultimaPosRef = useRef<Map<number, { sx: number; sy: number }>>(new Map());

  const projetarRef = useRef(projetarMundoParaTela);
  projetarRef.current = projetarMundoParaTela;
  const onExpirarInimigosRef = useRef(onExpirarInimigos);
  onExpirarInimigosRef.current = onExpirarInimigos;
  const onExpirarJogadorRef = useRef(onExpirarJogador);
  onExpirarJogadorRef.current = onExpirarJogador;

  const temAtivos = danosInimigos.length > 0 || danosJogador.length > 0;

  useEffect(() => {
    const idsInimigosAtivos = new Set(danosInimigos.map((d) => d.id));
    for (const id of Array.from(ultimaPosRef.current.keys())) {
      if (!idsInimigosAtivos.has(id)) {
        ultimaPosRef.current.delete(id);
      }
    }
    if (!temAtivos) return;

    let rafId = 0;
    const atualizarFrame = () => {
      const agora = performance.now();
      const expInimigos: number[] = [];
      const expJogador: number[] = [];

      for (let i = 0; i < danosInimigos.length; i++) {
        const item = danosInimigos[i];
        const decorrido = agora - item.criadoMs;
        if (decorrido >= DURACAO_DANO_INIMIGO_MS) {
          expInimigos.push(item.id);
          continue;
        }
        const el = refsInimigos.current.get(item.id);
        if (!el) continue;

        let ult = ultimaPosRef.current.get(item.id);
        if (!ult) {
          ult = { sx: item.sxInicial, sy: item.syInicial };
          ultimaPosRef.current.set(item.id, ult);
        }
        const proj = projetarRef.current(item.wx, item.wy, item.wz);
        if (proj && proj.naFrente) {
          ult.sx = proj.sx;
          ult.sy = proj.sy;
        }

        const anim = calcularEstadoAnimacaoDano(decorrido, DURACAO_DANO_INIMIGO_MS);
        el.style.transform = `translate3d(${(ult.sx + item.jitterX).toFixed(1)}px, ${(ult.sy - anim.deslocamentoYPx).toFixed(1)}px, 0) translate(-50%, -50%) scale(${anim.escala.toFixed(3)})`;
        el.style.opacity = anim.opacidade.toFixed(3);
      }

      for (let i = 0; i < danosJogador.length; i++) {
        const item = danosJogador[i];
        const decorrido = agora - item.criadoMs;
        if (decorrido >= DURACAO_DANO_JOGADOR_MS) {
          expJogador.push(item.id);
          continue;
        }
        const el = refsJogador.current.get(item.id);
        if (!el) continue;

        const anim = calcularEstadoAnimacaoDano(decorrido, DURACAO_DANO_JOGADOR_MS);
        el.style.transform = `translate3d(${item.jitterX.toFixed(1)}px, ${(-anim.deslocamentoYPx).toFixed(1)}px, 0) scale(${anim.escala.toFixed(3)})`;
        el.style.opacity = anim.opacidade.toFixed(3);
      }

      if (expInimigos.length > 0) {
        onExpirarInimigosRef.current(expInimigos);
      }
      if (expJogador.length > 0) {
        onExpirarJogadorRef.current(expJogador);
      }

      if (expInimigos.length < danosInimigos.length || expJogador.length < danosJogador.length) {
        rafId = window.requestAnimationFrame(atualizarFrame);
      }
    };

    rafId = window.requestAnimationFrame(atualizarFrame);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [temAtivos, danosInimigos, danosJogador]);

  if (!temAtivos) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-30 overflow-hidden select-none"
      aria-hidden="true"
    >
      {danosInimigos.map((item) => (
        <span
          key={item.id}
          ref={(el) => {
            if (el) refsInimigos.current.set(item.id, el);
            else refsInimigos.current.delete(item.id);
          }}
          data-dano-inimigo={item.texto}
          className="font-display absolute left-0 top-0 text-xl font-black tracking-tight text-orange-400 tabular-nums sm:text-2xl"
          style={{
            transform: `translate3d(${(item.sxInicial + item.jitterX).toFixed(1)}px, ${item.syInicial.toFixed(1)}px, 0) translate(-50%, -50%) scale(1.2)`,
            opacity: 1,
            textShadow:
              '0 2px 0 #260d00, -1px -1px 0 #260d00, 1px -1px 0 #260d00, -1px 1px 0 #260d00, 1px 1px 0 #260d00, 0 0 10px rgba(0,0,0,0.85)',
            willChange: 'transform, opacity',
          }}
        >
          {item.texto}
        </span>
      ))}

      {danosJogador.length > 0 && (
        <div className="absolute left-1/4 top-[48%] flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-0.5">
          {danosJogador.map((item) => (
            <span
              key={item.id}
              ref={(el) => {
                if (el) refsJogador.current.set(item.id, el);
                else refsJogador.current.delete(item.id);
              }}
              data-dano-jogador={item.texto}
              className="font-display text-4xl font-black tracking-tight text-red-500 tabular-nums sm:text-5xl"
              style={{
                transform: `translate3d(${item.jitterX.toFixed(1)}px, 0px, 0) scale(1.2)`,
                opacity: 1,
                textShadow:
                  '0 3px 0 #2a0404, -1.5px -1.5px 0 #2a0404, 1.5px -1.5px 0 #2a0404, -1.5px 1.5px 0 #2a0404, 1.5px 1.5px 0 #2a0404, 0 0 14px rgba(0,0,0,0.9)',
                willChange: 'transform, opacity',
              }}
            >
              {item.texto}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
