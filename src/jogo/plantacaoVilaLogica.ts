/**
 * Lógica pura do ciclo de plantação da vila, furto de vegetais,
 * estoque diário da loja da vila e geração rara de vegetais selvagens por bioma.
 */

import {
  CATALOGO_ITENS,
  ITENS_LEGUMES,
  adicionarItemNaMochila,
  contarItemNaMochila,
  removerItemDaMochila,
  type EstadoInventario,
  type TipoItemId,
} from './inventarioLogica';
import type { OfertaLojaVila } from './iaVilaLogica';

export type EstagioPlantacao = 0 | 1 | 2;

export const HORAS_ESTAGIO_0_PARA_1 = 24;
export const HORAS_ESTAGIO_1_PARA_2 = 48;
export const HORAS_ESTAGIO_2_COLHEITA = 24;
export const LIMITE_DIARIO_LEGUME_LOJA = 5;
export const MAX_FURTOS_ANTES_COMBATE_TOTAL = 3;
export const VALOR_VENDA_SEMENTE_AGRICULTOR = 5;

export interface EstadoPlantacaoVila {
  id: string;
  cultura: TipoItemId;
  /** Cultura escolhida pelo jogador ao falar com um agricultor; assume no próximo ciclo. */
  proximaCultura: TipoItemId | null;
  /** 0 = iniciando, 1 = crescendo (pequena), 2 = madura (pronta para colheita). */
  estagio: EstagioPlantacao;
  horasNoEstagio: number;
  /** Índices das células já colhidas pelo jogador neste ciclo maduro. */
  celulasColhidas: number[];
}

export interface EstadoEstoqueLojaLegumes {
  dia: number;
  /** Quantidade já comprada hoje por itemId. */
  comprados: Partial<Record<TipoItemId, number>>;
}

function hashStr(txt: string): number {
  let h = 2166136261;
  for (let i = 0; i < txt.length; i++) {
    h ^= txt.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function sortearCulturaAleatoria(seed: string, excluir?: readonly TipoItemId[]): TipoItemId {
  const pool = excluir && excluir.length > 0
    ? ITENS_LEGUMES.filter((id) => !excluir.includes(id))
    : ITENS_LEGUMES;
  const lista = pool.length > 0 ? pool : ITENS_LEGUMES;
  return lista[hashStr(seed) % lista.length];
}

export function criarPlantacoesIniciaisParaVila(
  vilaId: string,
  seedMundo: string,
  nivelVila: number,
): EstadoPlantacaoVila[] {
  const primeira: EstadoPlantacaoVila = {
    id: 'horta_0',
    cultura: sortearCulturaAleatoria(`${seedMundo}:${vilaId}:horta_0`),
    proximaCultura: null,
    estagio: 0,
    horasNoEstagio: 0,
    celulasColhidas: [],
  };
  if (nivelVila >= 2) {
    const segunda: EstadoPlantacaoVila = {
      id: 'horta_1',
      cultura: sortearCulturaAleatoria(`${seedMundo}:${vilaId}:horta_1`, [primeira.cultura]),
      proximaCultura: null,
      estagio: 0,
      horasNoEstagio: 0,
      celulasColhidas: [],
    };
    return [primeira, segunda];
  }
  return [primeira];
}

/** Garante a 2ª plantação quando a vila alcança nível 2+. */
export function garantirPlantacoesParaNivel(
  plantacoes: readonly EstadoPlantacaoVila[],
  vilaId: string,
  seedMundo: string,
  nivelVila: number,
): EstadoPlantacaoVila[] {
  if (plantacoes.length === 0) {
    return criarPlantacoesIniciaisParaVila(vilaId, seedMundo, nivelVila);
  }
  if (nivelVila >= 2 && !plantacoes.some((p) => p.id === 'horta_1')) {
    const usadas = plantacoes.map((p) => p.cultura);
    return [
      ...plantacoes,
      {
        id: 'horta_1',
        cultura: sortearCulturaAleatoria(`${seedMundo}:${vilaId}:horta_1`, usadas),
        proximaCultura: null,
        estagio: 0,
        horasNoEstagio: 0,
        celulasColhidas: [],
      },
    ];
  }
  return plantacoes as EstadoPlantacaoVila[];
}

/**
 * Avança o ciclo das plantações da vila conforme as horas de jogo:
 * - Estágio 0 -> 1 após 24h
 * - Estágio 1 -> 2 após +48h
 * - Estágio 2 -> 0 após +24h quando os agricultores começam a trabalhar (hora >= 6 e < 19),
 *   colhendo tudo e trocando para `proximaCultura` se o jogador deu um vegetal ao agricultor.
 */
export function avancarPlantacoes(
  plantacoes: readonly EstadoPlantacaoVila[],
  deltaHoras: number,
  horaAtual: number,
  multiplicador = 1,
): EstadoPlantacaoVila[] {
  const multEf = Number.isFinite(multiplicador) && multiplicador > 1 ? multiplicador : 1;
  const deltaEfetivo = deltaHoras * multEf;
  if (deltaEfetivo <= 0 || plantacoes.length === 0) return plantacoes as EstadoPlantacaoVila[];
  const h = ((horaAtual % 24) + 24) % 24;
  const agricultoresTrabalhando = h >= 6 && h < 19;
  let mudou = false;

  const prox = plantacoes.map((p) => {
    let estagio: EstagioPlantacao = p.estagio;
    let horas = p.horasNoEstagio + deltaEfetivo;
    let cultura = p.cultura;
    let proximaCultura = p.proximaCultura;
    let celulasColhidas = p.celulasColhidas;

    // Loop de transições (suporta avanços grandes como dormir várias horas)
    for (let iter = 0; iter < 6; iter++) {
      if (estagio === 0 && horas >= HORAS_ESTAGIO_0_PARA_1) {
        horas -= HORAS_ESTAGIO_0_PARA_1;
        estagio = 1;
        continue;
      }
      if (estagio === 1 && horas >= HORAS_ESTAGIO_1_PARA_2) {
        horas -= HORAS_ESTAGIO_1_PARA_2;
        estagio = 2;
        celulasColhidas = [];
        continue;
      }
      if (estagio === 2 && horas >= HORAS_ESTAGIO_2_COLHEITA && agricultoresTrabalhando) {
        horas = Math.max(0, horas - HORAS_ESTAGIO_2_COLHEITA);
        estagio = 0;
        celulasColhidas = [];
        if (proximaCultura) {
          cultura = proximaCultura;
          proximaCultura = null;
        }
        continue;
      }
      break;
    }

    if (
      estagio !== p.estagio ||
      Math.abs(horas - p.horasNoEstagio) > 1e-6 ||
      cultura !== p.cultura ||
      proximaCultura !== p.proximaCultura ||
      celulasColhidas !== p.celulasColhidas
    ) {
      mudou = true;
      return { ...p, estagio, horasNoEstagio: horas, cultura, proximaCultura, celulasColhidas };
    }
    return p;
  });

  return mudou ? prox : (plantacoes as EstadoPlantacaoVila[]);
}

export function trocarCulturaProximoCiclo(
  plantacoes: readonly EstadoPlantacaoVila[],
  plantacaoId: string,
  novaCultura: TipoItemId,
): EstadoPlantacaoVila[] {
  if (!ITENS_LEGUMES.includes(novaCultura)) return plantacoes as EstadoPlantacaoVila[];
  return plantacoes.map((p) =>
    p.id === plantacaoId ? { ...p, proximaCultura: novaCultura } : p,
  );
}

export function registrarColheitaCelulaPlantacao(
  plantacoes: readonly EstadoPlantacaoVila[],
  plantacaoId: string,
  celulaIdx: number,
): EstadoPlantacaoVila[] {
  return plantacoes.map((p) => {
    if (p.id !== plantacaoId || p.estagio !== 2) return p;
    if (p.celulasColhidas.includes(celulaIdx)) return p;
    return { ...p, celulasColhidas: [...p.celulasColhidas, celulaIdx] };
  });
}

export function descreverTempoRestantePlantacao(p: EstadoPlantacaoVila): string {
  if (p.estagio === 0) {
    const rest = Math.max(1, Math.ceil(HORAS_ESTAGIO_0_PARA_1 - p.horasNoEstagio));
    return `Começa a brotar em ~${rest}h`;
  }
  if (p.estagio === 1) {
    const rest = Math.max(1, Math.ceil(HORAS_ESTAGIO_1_PARA_2 - p.horasNoEstagio));
    return `Madura para colheita em ~${rest}h`;
  }
  const rest = Math.max(0, Math.ceil(HORAS_ESTAGIO_2_COLHEITA - p.horasNoEstagio));
  return rest > 0 ? `Agricultores colhem em ~${rest}h` : 'Pronta! Colheita ao amanhecer';
}

export function venderSementeAgricultor(
  inv: EstadoInventario,
  quantidade: number,
): { sucesso: boolean; inventario: EstadoInventario; mensagem: string; moedasRecebidas: number } {
  const disponivel = contarItemNaMochila(inv, 'semente');
  const qtdVenda = Math.min(disponivel, Math.max(0, Math.floor(quantidade)));
  if (qtdVenda <= 0) {
    return {
      sucesso: false,
      inventario: inv,
      mensagem: 'Você não tem sementes na mochila.',
      moedasRecebidas: 0,
    };
  }
  const rem = removerItemDaMochila(inv, 'semente', qtdVenda);
  if (!rem.ok) {
    return {
      sucesso: false,
      inventario: inv,
      mensagem: 'Não foi possível entregar as sementes.',
      moedasRecebidas: 0,
    };
  }
  const moedas = qtdVenda * VALOR_VENDA_SEMENTE_AGRICULTOR;
  const add = adicionarItemNaMochila(rem.inv, 'moeda', moedas);
  if (add.adicionados < moedas) {
    return {
      sucesso: false,
      inventario: inv,
      mensagem: 'Sem espaço na mochila para receber as moedas.',
      moedasRecebidas: 0,
    };
  }
  return {
    sucesso: true,
    inventario: add.inv,
    mensagem: `Vendeu ${qtdVenda}× ${CATALOGO_ITENS.semente.nome} para o agricultor por ${moedas} moedas!`,
    moedasRecebidas: moedas,
  };
}

export interface OfertaLegumeLoja extends OfertaLojaVila {
  estoqueRestante: number;
  estoqueMax: number;
}

/** Gera 1 oferta por cultura única presente na vila (5 unidades/dia cada, escalável por habilidades). */
export function gerarOfertasLegumesLoja(
  plantacoes: readonly EstadoPlantacaoVila[],
  compradosNoDia: Partial<Record<TipoItemId, number>>,
  multiplicador = 1,
): OfertaLegumeLoja[] {
  const multEf = Number.isFinite(multiplicador) && multiplicador > 1 ? multiplicador : 1;
  const estoqueMax = Math.max(LIMITE_DIARIO_LEGUME_LOJA, Math.round(LIMITE_DIARIO_LEGUME_LOJA * multEf));
  const unicos: TipoItemId[] = [];
  for (const p of plantacoes) {
    if (!unicos.includes(p.cultura)) unicos.push(p.cultura);
  }
  return unicos.map((itemId) => {
    const comprados = compradosNoDia[itemId] ?? 0;
    const restante = Math.max(0, estoqueMax - comprados);
    const preco = Math.max(4, Math.round(CATALOGO_ITENS[itemId].valorBase * 1.4));
    return {
      id: `loja_legume_${itemId}`,
      itemId,
      quantidade: 1,
      precoMoedas: preco,
      categoriaLoja: 'comida',
      estoqueRestante: restante,
      estoqueMax,
    };
  });
}

/** Avalia se um ponto fértil no mundo pode gerar um vegetal selvagem raro com base na umidade do bioma. */
export function escolherVegetalSelvagemPorBioma(
  biomaId: string,
  seed: string,
  gx: number,
  gz: number,
): TipoItemId | null {
  const id = biomaId.toLowerCase();
  let chance = 0;
  let pool: readonly TipoItemId[] = ITENS_LEGUMES;

  if (id.includes('pantano') || id.includes('mangue') || id.includes('tropical') || id.includes('bambu')) {
    chance = 0.022;
    pool = ['arroz', 'pepino', 'tomate', 'brocolis', 'abobora', 'feijao'];
  } else if (id.includes('floresta') || id.includes('planicie') || id.includes('pradaria') || id.includes('campo')) {
    chance = 0.014;
    pool = ['cenoura', 'batata', 'beterraba', 'trigo', 'feijao', 'tomate', 'abobora'];
  } else if (id.includes('savana') || id.includes('taiga')) {
    chance = 0.006;
    pool = ['batata', 'trigo', 'cenoura'];
  } else {
    // Deserto, neve, oceano, vulcânico, rochoso -> infértil
    return null;
  }

  const h = hashStr(`${seed}:veg:${gx}:${gz}`);
  const roll = (h % 10000) / 10000;
  if (roll >= chance) return null;
  return pool[(h >>> 8) % pool.length];
}

export function sanitizarPlantacoes(raw: unknown): EstadoPlantacaoVila[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out: EstadoPlantacaoVila[] = [];
  for (const it of raw) {
    if (!it || typeof it !== 'object') continue;
    const obj = it as Record<string, unknown>;
    if (typeof obj.id !== 'string' || typeof obj.cultura !== 'string') continue;
    if (!(ITENS_LEGUMES as readonly string[]).includes(obj.cultura)) continue;
    const est = obj.estagio === 1 ? 1 : obj.estagio === 2 ? 2 : 0;
    const prox =
      typeof obj.proximaCultura === 'string' && (ITENS_LEGUMES as readonly string[]).includes(obj.proximaCultura)
        ? (obj.proximaCultura as TipoItemId)
        : null;
    const colhidas = Array.isArray(obj.celulasColhidas)
      ? obj.celulasColhidas.filter((n): n is number => typeof n === 'number' && n >= 0)
      : [];
    out.push({
      id: obj.id,
      cultura: obj.cultura as TipoItemId,
      proximaCultura: prox,
      estagio: est,
      horasNoEstagio: typeof obj.horasNoEstagio === 'number' && obj.horasNoEstagio >= 0 ? obj.horasNoEstagio : 0,
      celulasColhidas: colhidas,
    });
  }
  return out.length > 0 ? out : null;
}
