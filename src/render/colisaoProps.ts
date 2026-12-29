/**
 * Sistema de colisão 3D cilíndrica para árvores e objetos sólidos (pedras, cactos,
 * cristais, veios de minério, ruínas e troncos caídos).
 *
 * - Usa grade espacial (hash 4×4 tiles) para consulta O(1) por frame
 * - Verifica sobreposição vertical 3D [footY .. footY + alturaJogador] contra [yBase .. yBase + altura],
 *   permitindo pular por cima de pedras/troncos baixos e subir neles!
 * - Arbustos, juncos, ervas, conchas, cogumelos e vitórias-régias são atravessáveis.
 */

import { TIPOS_ARVORE_PROP } from '../dados/tiles';
import {
  pontoEmZonasConstrucao,
  type ZonaExclusaoConstrucao,
} from '../jogo/zonasExclusaoConstrucao';
import type { LotePropInstancias, TipoProp } from '../tipos';
import { criarIdNodo } from './nodosColeta';

export interface CilindroColisao3D {
  x: number;
  z: number;
  yBase: number;
  raio: number;
  altura: number;
  /** ID determinístico do nodo de coleta natural correspondente, quando aplicável. */
  nodeId?: string;
  /** Quando true (decks planos e escadas), permite subir automaticamente degraus de até 0.46m. */
  subivel?: boolean;
  /** Quando true, identifica piso ou escada de ponte (subir/descer nunca consome energia de inclinação). */
  ehPonte?: boolean;
  /** Quando true, representa prop pequeno (pedra/tronco) removido durante o modo voo. */
  ehPequeno?: boolean;
}

const CELULA = 4;

/** Retorna dimensões do cilindro 3D para cada tipo sólido (null = atravessável). */
function dimensoesColisao(tipo: TipoProp, escala: number): { raio: number; altura: number } | null {
  if (TIPOS_ARVORE_PROP.has(tipo)) {
    // Tronco hexagonal das árvores tem diâmetro exato 1.0 tile (raio = 0.50) e altura 8*escala
    return { raio: 0.48, altura: 7.4 * escala };
  }
  switch (tipo) {
    case 'cacto':
      return { raio: 0.24 * escala, altura: 1.15 * escala };
    case 'pedra':
      return { raio: 0.30 * escala, altura: 0.36 * escala };
    case 'pedra_grande':
      return { raio: 0.45 * escala, altura: 0.60 * escala };
    case 'mesa_rocha':
      return { raio: 0.48 * escala, altura: 1.00 * escala };
    case 'rocha_grande':
      return { raio: 0.66 * escala, altura: 0.85 * escala };
    case 'veio_minerio':
    case 'veio_carvao':
    case 'veio_cobre':
    case 'veio_ferro':
      return { raio: 0.56 * escala, altura: 0.78 * escala };
    case 'cristal_sombrio':
      return { raio: 0.92 * escala, altura: 1.55 * escala };
    case 'ruina':
      return { raio: 0.42 * escala, altura: 0.94 * escala };
    case 'tronco':
      return { raio: 0.28 * escala, altura: 0.26 * escala };
    default:
      return null;
  }
}

function chaveCel(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export class ColisaoProps3D {
  private readonly celulas = new Map<string, CilindroColisao3D[]>();
  private readonly porGrupo = new Map<string, CilindroColisao3D[]>();
  private readonly chavesPropsNaturais = new Set<string>();
  private readonly idsRemovidos = new Set<string>();

  private inserirCilindro(c: CilindroColisao3D): void {
    const cx = Math.floor(c.x / CELULA);
    const cz = Math.floor(c.z / CELULA);
    const k = chaveCel(cx, cz);
    let arr = this.celulas.get(k);
    if (!arr) {
      arr = [];
      this.celulas.set(k, arr);
    }
    arr.push(c);
  }

  private removerCilindros(lista: CilindroColisao3D[]): void {
    for (let i = 0; i < lista.length; i++) {
      const c = lista[i];
      const k = chaveCel(Math.floor(c.x / CELULA), Math.floor(c.z / CELULA));
      const arr = this.celulas.get(k);
      if (!arr) continue;
      const idx = arr.indexOf(c);
      if (idx >= 0) {
        const last = arr.pop()!;
        if (idx < arr.length) arr[idx] = last;
      }
      if (arr.length === 0) this.celulas.delete(k);
    }
  }

  private extrairDeLotes(
    lotes: LotePropInstancias[],
    offsetX: number,
    offsetZ: number,
    modoVoo = false,
  ): CilindroColisao3D[] {
    const out: CilindroColisao3D[] = [];
    for (let l = 0; l < lotes.length; l++) {
      const lote = lotes[l];
      const ehPequeno = lote.tipo === 'pedra' || lote.tipo === 'tronco';
      if (modoVoo && ehPequeno) continue;
      const d = lote.dados;
      for (let i = 0; i < lote.quantidade; i++) {
        const o = i * 9;
        const dim = dimensoesColisao(lote.tipo, d[o + 3]);
        if (!dim) continue;
        const nodeId = criarIdNodo(lote.tipo, d[o], d[o + 2]);
        if (this.idsRemovidos.has(nodeId)) continue;
        out.push({
          x: d[o] + offsetX,
          yBase: d[o + 1],
          z: d[o + 2] + offsetZ,
          raio: dim.raio,
          altura: dim.altura,
          nodeId,
          ehPequeno: ehPequeno || undefined,
        });
      }
    }
    return out;
  }

  definirJanelaInicial(lotesCena: LotePropInstancias[], modoVoo = false): void {
    this.removerGrupo('__janela__');
    const lista = this.extrairDeLotes(lotesCena, 0, 0, modoVoo);
    for (let i = 0; i < lista.length; i++) this.inserirCilindro(lista[i]);
    this.porGrupo.set('__janela__', lista);
    this.chavesPropsNaturais.add('__janela__');
  }

  registrarChunk(
    chave: string,
    lotes: LotePropInstancias[],
    offsetX: number,
    offsetZ: number,
    modoVoo = false,
  ): void {
    this.removerGrupo(chave);
    const lista = this.extrairDeLotes(lotes, offsetX, offsetZ, modoVoo);
    if (lista.length === 0) return;
    for (let i = 0; i < lista.length; i++) this.inserirCilindro(lista[i]);
    this.porGrupo.set(chave, lista);
    this.chavesPropsNaturais.add(chave);
  }

  removerTiposPequenos(): void {
    for (const chave of Array.from(this.chavesPropsNaturais)) {
      const lista = this.porGrupo.get(chave);
      if (!lista || lista.length === 0) continue;
      const retirados: CilindroColisao3D[] = [];
      for (let i = lista.length - 1; i >= 0; i--) {
        const c = lista[i];
        if (!c.ehPequeno) continue;
        retirados.push(c);
        const ult = lista.pop()!;
        if (i < lista.length) lista[i] = ult;
      }
      if (retirados.length > 0) {
        this.removerCilindros(retirados);
      }
      if (lista.length === 0) {
        this.porGrupo.delete(chave);
        this.chavesPropsNaturais.delete(chave);
      }
    }
  }

  registrarCilindros(chave: string, lista: CilindroColisao3D[]): void {
    this.removerGrupo(chave);
    if (lista.length === 0) return;
    for (let i = 0; i < lista.length; i++) this.inserirCilindro(lista[i]);
    this.porGrupo.set(chave, lista);
  }

  removerGrupo(chave: string): void {
    this.chavesPropsNaturais.delete(chave);
    const prev = this.porGrupo.get(chave);
    if (!prev) return;
    this.removerCilindros(prev);
    this.porGrupo.delete(chave);
  }

  removerCilindrosPropEmZonas(
    zonas: readonly ZonaExclusaoConstrucao[],
    chaveEspecifica?: string,
  ): number {
    if (zonas.length === 0) return 0;
    let removidos = 0;
    const chaves = chaveEspecifica ? [chaveEspecifica] : Array.from(this.chavesPropsNaturais);
    for (let cIdx = 0; cIdx < chaves.length; cIdx++) {
      const chave = chaves[cIdx];
      if (!this.chavesPropsNaturais.has(chave)) continue;
      const lista = this.porGrupo.get(chave);
      if (!lista || lista.length === 0) continue;
      const retirados: CilindroColisao3D[] = [];
      for (let i = lista.length - 1; i >= 0; i--) {
        const c = lista[i];
        if (pontoEmZonasConstrucao(zonas, c.x, c.z)) {
          retirados.push(c);
          const last = lista.pop()!;
          if (i < lista.length) lista[i] = last;
          removidos++;
        }
      }
      if (retirados.length > 0) {
        this.removerCilindros(retirados);
      }
      if (lista.length === 0) {
        this.porGrupo.delete(chave);
        this.chavesPropsNaturais.delete(chave);
      }
    }
    return removidos;
  }

  /** Marca IDs de nodos esgotados como removidos permanentemente e elimina seus cilindros ativos. */
  removerPorIds(ids?: Iterable<string>): number {
    if (!ids) return 0;
    let adicionou = false;
    for (const id of ids) {
      if (!this.idsRemovidos.has(id)) {
        this.idsRemovidos.add(id);
        adicionou = true;
      }
    }
    if (!adicionou && this.idsRemovidos.size === 0) return 0;
    let removidos = 0;
    for (const chave of Array.from(this.chavesPropsNaturais)) {
      const lista = this.porGrupo.get(chave);
      if (!lista || lista.length === 0) continue;
      const retirados: CilindroColisao3D[] = [];
      for (let i = lista.length - 1; i >= 0; i--) {
        const c = lista[i];
        if (!c.nodeId || !this.idsRemovidos.has(c.nodeId)) continue;
        retirados.push(c);
        const last = lista.pop()!;
        if (i < lista.length) lista[i] = last;
        removidos++;
      }
      if (retirados.length > 0) {
        this.removerCilindros(retirados);
      }
      if (lista.length === 0) {
        this.porGrupo.delete(chave);
        this.chavesPropsNaturais.delete(chave);
      }
    }
    return removidos;
  }

  limparChunksStreaming(): void {
    for (const [chave, lista] of this.porGrupo.entries()) {
      if (chave === '__janela__') continue;
      this.removerCilindros(lista);
      this.porGrupo.delete(chave);
      this.chavesPropsNaturais.delete(chave);
    }
  }

  limparTudo(): void {
    this.celulas.clear();
    this.porGrupo.clear();
    this.chavesPropsNaturais.clear();
    this.idsRemovidos.clear();
  }

  /**
   * Resolve colisão horizontal 3D empurrando o jogador para fora de troncos/pedras/cactos
   * somente quando houver sobreposição vertical entre o corpo do jogador e o objeto.
   */
  resolverColisaoHorizontal(
    x: number,
    z: number,
    footY: number,
    alturaJogador: number,
    raioJogador: number,
  ): [number, number] {
    let px = x;
    let pz = z;
    const headY = footY + alturaJogador;
    const cx0 = Math.floor((px - raioJogador - 3.6) / CELULA);
    const cx1 = Math.floor((px + raioJogador + 3.6) / CELULA);
    const cz0 = Math.floor((pz - raioJogador - 3.6) / CELULA);
    const cz1 = Math.floor((pz + raioJogador + 3.6) / CELULA);

    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const arr = this.celulas.get(chaveCel(cx, cz));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const c = arr[i];
          const topo = c.yBase + c.altura;
          // Ignora se jogador está claramente acima (pulo/em cima), abaixo ou diante de degrau subível
          if (footY >= topo - 0.14 || headY <= c.yBase + 0.05) continue;
          if (c.subivel && topo - footY <= 0.46) continue;

          const dx = px - c.x;
          const dz = pz - c.z;
          const somaR = c.raio + raioJogador;
          const d2 = dx * dx + dz * dz;
          if (d2 >= somaR * somaR) continue;

          const d = Math.sqrt(d2);
          if (d > 0.0001) {
            const empurrao = somaR - d;
            px += (dx / d) * empurrao;
            pz += (dz / d) * empurrao;
          } else {
            px += somaR;
          }
        }
      }
    }
    return [px, pz];
  }

  /** Retorna o topo de algum objeto 3D diretamente sob os pés do jogador (para pousar em pedras/troncos). */
  obterTopoSobPonto(x: number, z: number, footY: number, raioJogador: number): number | null {
    const cx0 = Math.floor((x - raioJogador - 3.6) / CELULA);
    const cx1 = Math.floor((x + raioJogador + 3.6) / CELULA);
    const cz0 = Math.floor((z - raioJogador - 3.6) / CELULA);
    const cz1 = Math.floor((z + raioJogador + 3.6) / CELULA);

    let melhor: number | null = null;
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const arr = this.celulas.get(chaveCel(cx, cz));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const c = arr[i];
          const topo = c.yBase + c.altura;
          const limiarSubida = c.subivel ? 0.46 : 0.22;
          // Só permite pousar se o jogador já estiver próximo/acima do topo (ou degrau subível)
          if (footY < topo - limiarSubida) continue;
          const dx = x - c.x;
          const dz = z - c.z;
          const somaR = c.raio + raioJogador * 0.72;
          if (dx * dx + dz * dz > somaR * somaR) continue;
          if (melhor === null || topo > melhor) {
            melhor = topo;
          }
        }
      }
    }
    return melhor;
  }

  /**
   * Indica se o ponto (x, z, footY) está apoiado em ponte, deck ou escada subível.
   * Evita que o gradiente natural do barranco/leito sob a estrutura drene energia ou cause deslize.
   */
  estaSobrePonte(x: number, z: number, footY: number, raioJogador: number): boolean {
    const cx0 = Math.floor((x - raioJogador - 3.6) / CELULA);
    const cx1 = Math.floor((x + raioJogador + 3.6) / CELULA);
    const cz0 = Math.floor((z - raioJogador - 3.6) / CELULA);
    const cz1 = Math.floor((z + raioJogador + 3.6) / CELULA);

    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const arr = this.celulas.get(chaveCel(cx, cz));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const c = arr[i];
          if (!c.ehPonte && !c.subivel) continue;
          const topo = c.yBase + c.altura;
          // Cobre degraus sendo subidos (~0.46m acima) e descidos (footY pouco acima do degrau).
          if (footY < topo - 0.56 || footY > topo + 0.65) continue;
          const dx = x - c.x;
          const dz = z - c.z;
          const somaR = c.raio + raioJogador * 0.85;
          if (dx * dx + dz * dz <= somaR * somaR) return true;
        }
      }
    }
    return false;
  }

  /** Verifica se há alguma pedra, rocha ou objeto sólido ocupando o volume indicado. */
  temObstaculoNoPonto(
    x: number,
    yMin: number,
    yMax: number,
    z: number,
    raio: number,
  ): boolean {
    const cx0 = Math.floor((x - raio - 3.6) / CELULA);
    const cx1 = Math.floor((x + raio + 3.6) / CELULA);
    const cz0 = Math.floor((z - raio - 3.6) / CELULA);
    const cz1 = Math.floor((z + raio + 3.6) / CELULA);

    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const arr = this.celulas.get(chaveCel(cx, cz));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const c = arr[i];
          if (c.subivel) continue;
          const topo = c.yBase + c.altura;
          if (yMax <= c.yBase || yMin >= topo) continue;
          const dx = x - c.x;
          const dz = z - c.z;
          const somaR = c.raio + raio;
          if (dx * dx + dz * dz < somaR * somaR) return true;
        }
      }
    }
    return false;
  }

  /** Remove o cilindro de colisão de um prop coletado/derrubado próximo a (x, z) e impede seu retorno. */
  removerCilindroProximo(x: number, z: number, raioBusca = 0.85): boolean {
    const cx0 = Math.floor(x / CELULA);
    const cz0 = Math.floor(z / CELULA);
    const idsParaRemover = new Set<string>();
    const cilindrosRemovidos = new Set<CilindroColisao3D>();
    let removido = false;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const k = chaveCel(cx0 + dx, cz0 + dz);
        const arr = this.celulas.get(k);
        if (!arr) continue;
        for (let i = arr.length - 1; i >= 0; i--) {
          const c = arr[i];
          if (c.subivel) continue;
          if (Math.hypot(c.x - x, c.z - z) <= raioBusca) {
            if (c.nodeId) {
              this.idsRemovidos.add(c.nodeId);
              idsParaRemover.add(c.nodeId);
            }
            cilindrosRemovidos.add(c);
            const last = arr.pop()!;
            if (i < arr.length) arr[i] = last;
            removido = true;
          }
        }
        if (arr.length === 0) this.celulas.delete(k);
      }
    }
    if (cilindrosRemovidos.size > 0) {
      for (const chave of Array.from(this.chavesPropsNaturais)) {
        const lista = this.porGrupo.get(chave);
        if (!lista) continue;
        for (let i = lista.length - 1; i >= 0; i--) {
          const c = lista[i];
          if (cilindrosRemovidos.has(c) || (c.nodeId && idsParaRemover.has(c.nodeId))) {
            const last = lista.pop()!;
            if (i < lista.length) lista[i] = last;
          }
        }
        if (lista.length === 0) {
          this.porGrupo.delete(chave);
          this.chavesPropsNaturais.delete(chave);
        }
      }
    }
    return removido;
  }
}
