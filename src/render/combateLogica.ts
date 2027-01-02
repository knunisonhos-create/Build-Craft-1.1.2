/**
 * Funções puras de combate em primeira pessoa (sem dependência de Three.js/DOM):
 *   - Teste de acerto em cone frontal para armas corpo a corpo.
 *   - Teste de interseção segmento × cilindro vertical para projéteis (flechas).
 *   - Tabela de drops por tipo de criatura.
 */

import type { TipoItemId } from '../jogo/inventarioLogica';
import { CHANCE_DROP_SEMENTE } from '../jogo/recursosForjasLogica';
import type { TipoCriatura } from './criaturas/catalogo';

export interface Ponto3D {
  x: number;
  y: number;
  z: number;
}

export interface CilindroCriatura {
  x: number;
  /** Altura da base (pés) da criatura. */
  y: number;
  z: number;
  raio: number;
  altura: number;
}

export interface ItemDropCriatura {
  itemId: TipoItemId;
  quantidade: number;
}

export interface ResultadoTesteCone {
  acertou: boolean;
  distancia: number;
  cosAngulo: number;
}

/**
 * Avalia se uma criatura (cilindro vertical) está dentro do alcance e do cone frontal
 * do golpe corpo a corpo do jogador.
 */
export function testarAcertoCone(
  origem: Ponto3D,
  direcao: Ponto3D,
  alcance: number,
  anguloConeRad: number,
  alvo: CilindroCriatura,
): ResultadoTesteCone {
  const lenDir = Math.hypot(direcao.x, direcao.y, direcao.z);
  if (lenDir < 1e-6 || alcance <= 0) {
    return { acertou: false, distancia: Infinity, cosAngulo: -1 };
  }
  const dxN = direcao.x / lenDir;
  const dyN = direcao.y / lenDir;
  const dzN = direcao.z / lenDir;

  // Ponto vertical mais próximo no eixo da criatura (considera criaturas voadoras ou baixas)
  const yMin = alvo.y;
  const yMax = alvo.y + Math.max(0.2, alvo.altura);
  const yRef = Math.max(yMin, Math.min(yMax, origem.y + dyN * Math.min(alcance, 1.8)));

  const rx = alvo.x - origem.x;
  const ry = yRef - origem.y;
  const rz = alvo.z - origem.z;
  const distCentro = Math.hypot(rx, ry, rz);

  // Distância efetiva descontando o raio do corpo da criatura
  const distSuperficie = Math.max(0, distCentro - alvo.raio);
  if (distSuperficie > alcance) {
    return { acertou: false, distancia: distCentro, cosAngulo: -1 };
  }

  if (distCentro < 1e-4) {
    return { acertou: true, distancia: 0, cosAngulo: 1 };
  }

  const cosAngulo = (rx * dxN + ry * dyN + rz * dzN) / distCentro;
  const meioCone = Math.max(0.01, anguloConeRad * 0.5);
  // Se a criatura estiver encostada ao corpo, amplia tolerância angular para não atravessar sem acertar
  const cosLimite = Math.cos(meioCone);
  const acertou = distSuperficie < 0.35 ? cosAngulo >= -0.15 : cosAngulo >= cosLimite;

  return { acertou, distancia: distCentro, cosAngulo };
}

export interface ResultadoContatoCorpo {
  acertou: boolean;
  distancia: number;
  t: number;
}

/**
 * Testa contato direto do golpe corpo a corpo contra o cilindro do corpo da criatura,
 * exigindo que a linha de ataque alcance e toque o corpo sem acertar atrás ou no vazio.
 */
export function testarContatoCorpoGolpe(
  origem: Ponto3D,
  direcao: Ponto3D,
  alcance: number,
  raioGolpe: number,
  alvo: CilindroCriatura,
): ResultadoContatoCorpo {
  const lenDir = Math.hypot(direcao.x, direcao.y, direcao.z);
  if (lenDir < 1e-6 || alcance <= 0) {
    return { acertou: false, distancia: Infinity, t: Infinity };
  }
  const dxN = direcao.x / lenDir;
  const dyN = direcao.y / lenDir;
  const dzN = direcao.z / lenDir;

  const rx = alvo.x - origem.x;
  const rz = alvo.z - origem.z;
  const yMid = alvo.y + Math.max(0.2, alvo.altura) * 0.5;
  const ry = yMid - origem.y;
  const distCentro = Math.hypot(rx, ry, rz);

  // Não acerta criatura posicionada atrás do golpe
  if (distCentro > 0.25) {
    const dot = (rx * dxN + ry * dyN + rz * dzN) / distCentro;
    if (dot < 0.2) {
      return { acertou: false, distancia: distCentro, t: Infinity };
    }
  }

  const pFim: Ponto3D = {
    x: origem.x + dxN * alcance,
    y: origem.y + dyN * alcance,
    z: origem.z + dzN * alcance,
  };
  const t = intersecarSegmentoCilindroVertical(origem, pFim, raioGolpe, alvo);
  if (t === null) {
    return { acertou: false, distancia: distCentro, t: Infinity };
  }

  const yPonto = origem.y + dyN * (t * alcance);
  const yClamped = Math.max(alvo.y, Math.min(alvo.y + Math.max(0.2, alvo.altura), yPonto));
  const distRealSuperficie = Math.max(0, Math.hypot(rx, yClamped - origem.y, rz) - alvo.raio);
  if (distRealSuperficie > alcance + 0.05) {
    return { acertou: false, distancia: distRealSuperficie, t: Infinity };
  }

  return { acertou: true, distancia: distCentro, t };
}

/**
 * Determina se o jogador está tocando alguma lâmina d'água (mar, rio, lagoa ou oásis),
 * desconsiderando pontes, jangadas e pisos construídos acima da água.
 */
export function jogadorEstaTocandoAgua(params: {
  naAguaCamera: boolean;
  amEhAgua: boolean;
  amAlturaAgua?: number;
  alturaAguaMar: number;
  footY: number;
  naPonte?: boolean;
  naJangada?: boolean;
  topoObjetoSobPes?: number | null;
}): boolean {
  if (params.naPonte || params.naJangada) return false;
  if (params.topoObjetoSobPes !== null && params.topoObjetoSobPes !== undefined) {
    const nivel = params.amEhAgua ? (params.amAlturaAgua ?? params.alturaAguaMar) : params.alturaAguaMar;
    if (params.topoObjetoSobPes > nivel + 0.05) return false;
  }
  if (params.naAguaCamera) return true;
  if (!params.amEhAgua) return false;
  const nivelAgua = params.amAlturaAgua ?? params.alturaAguaMar;
  return params.footY <= nivelAgua + 0.12;
}

/**
 * Testa interseção de um segmento 3D `[p0, p1]` com um cilindro vertical (criatura),
 * devolvendo o parâmetro `t` em `[0, 1]` do primeiro ponto de impacto ou `null`.
 */
export function intersecarSegmentoCilindroVertical(
  p0: Ponto3D,
  p1: Ponto3D,
  raioProjetil: number,
  alvo: CilindroCriatura,
): number | null {
  const rTotal = Math.max(0.05, alvo.raio + Math.max(0, raioProjetil));
  const yMin = alvo.y - Math.max(0, raioProjetil);
  const yMax = alvo.y + Math.max(0.2, alvo.altura) + Math.max(0, raioProjetil);

  const sx = p0.x - alvo.x;
  const sz = p0.z - alvo.z;
  const vx = p1.x - p0.x;
  const vy = p1.y - p0.y;
  const vz = p1.z - p0.z;

  // Caso o segmento já comece dentro do cilindro
  if (sx * sx + sz * sz <= rTotal * rTotal && p0.y >= yMin && p0.y <= yMax) {
    return 0;
  }

  // Resolve tMin/tMax em XZ (disco de raio rTotal)
  const a = vx * vx + vz * vz;
  let tEnterXZ = 0;
  let tExitXZ = 1;

  if (a < 1e-10) {
    if (sx * sx + sz * sz > rTotal * rTotal) return null;
  } else {
    const b = 2 * (sx * vx + sz * vz);
    const c = sx * sx + sz * sz - rTotal * rTotal;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    const sqrtDisc = Math.sqrt(disc);
    const t0 = (-b - sqrtDisc) / (2 * a);
    const t1 = (-b + sqrtDisc) / (2 * a);
    tEnterXZ = Math.max(0, Math.min(t0, t1));
    tExitXZ = Math.min(1, Math.max(t0, t1));
    if (tEnterXZ > tExitXZ) return null;
  }

  // Interseção com o intervalo vertical [yMin, yMax]
  let tEnterY = 0;
  let tExitY = 1;
  if (Math.abs(vy) < 1e-10) {
    if (p0.y < yMin || p0.y > yMax) return null;
  } else {
    const ty0 = (yMin - p0.y) / vy;
    const ty1 = (yMax - p0.y) / vy;
    tEnterY = Math.max(0, Math.min(ty0, ty1));
    tExitY = Math.min(1, Math.max(ty0, ty1));
    if (tEnterY > tExitY) return null;
  }

  const tEnter = Math.max(tEnterXZ, tEnterY);
  const tExit = Math.min(tExitXZ, tExitY);
  if (tEnter > tExit || tEnter < 0 || tEnter > 1) return null;
  return tEnter;
}

/**
 * Drops deixados ao derrotar uma criatura. Aldeões e guardas nunca deixam drop.
 */
export function obterDropsCriatura(tipo: TipoCriatura, rng: () => number = Math.random): ItemDropCriatura[] {
  const randInt = (min: number, max: number) =>
    min + Math.floor(rng() * (max - min + 1));

  switch (tipo) {
    case 'aldea':
    case 'aldeao':
    case 'guarda':
      return [];
    case 'necromante':
      return [
        { itemId: 'cajado_nivel_2', quantidade: 1 },
        { itemId: 'presa_ancestral', quantidade: 1 },
        { itemId: 'pagina', quantidade: 2 },
      ];
    case 'pombo': {
      const drops: ItemDropCriatura[] = rng() < 0.55
        ? [
            { itemId: 'pena', quantidade: randInt(1, 2) },
            { itemId: 'carne_ave_crua', quantidade: 1 },
          ]
        : [{ itemId: 'pena', quantidade: randInt(1, 2) }];
      if (rng() < 0.12) drops.push({ itemId: 'pluma_dourada', quantidade: 1 });
      if (rng() < 0.35) drops.push({ itemId: 'ovo', quantidade: 1 });
      return drops;
    }
    case 'galinha': {
      const drops: ItemDropCriatura[] = [
        { itemId: 'carne_ave_crua', quantidade: 1 },
        { itemId: 'pena', quantidade: randInt(1, 2) },
      ];
      if (rng() < 0.12) drops.push({ itemId: 'pluma_dourada', quantidade: 1 });
      if (rng() < 0.55) drops.push({ itemId: 'ovo', quantidade: 1 });
      return drops;
    }
    case 'ovelha':
      return [
        { itemId: 'carne_crua', quantidade: randInt(1, 2) },
        { itemId: 'couro', quantidade: 1 },
        { itemId: 'la', quantidade: 1 },
      ];
    case 'coelho': {
      const drops: ItemDropCriatura[] = [
        { itemId: 'carne_crua', quantidade: 1 },
        { itemId: 'couro', quantidade: 1 },
      ];
      if (rng() < 0.2) drops.push({ itemId: 'amora_dourada', quantidade: 1 });
      return drops;
    }
    case 'vaca':
      return [
        { itemId: 'carne_crua', quantidade: randInt(2, 3) },
        { itemId: 'couro', quantidade: randInt(1, 2) },
        { itemId: 'leite', quantidade: 1 },
      ];
    case 'cavalo':
      return [
        { itemId: 'couro', quantidade: randInt(2, 3) },
        { itemId: 'carne_crua', quantidade: 1 },
      ];
    case 'raposa':
      return [
        { itemId: 'couro', quantidade: 1 },
        { itemId: 'carne_crua', quantidade: 1 },
      ];
    case 'lagarto': {
      const drops: ItemDropCriatura[] = [{ itemId: 'couro', quantidade: 1 }];
      if (rng() < 0.75) drops.push({ itemId: 'escama', quantidade: 1 });
      return drops;
    }
    case 'formiga': {
      const drops: ItemDropCriatura[] = [
        { itemId: 'essencia_sombria', quantidade: 1 },
      ];
      if (rng() < 0.6) drops.push({ itemId: 'quitina', quantidade: randInt(1, 2) });
      if (rng() < 0.3) drops.push({ itemId: 'mandibula', quantidade: 1 });
      if (rng() < 0.35) drops.push({ itemId: 'glandula', quantidade: 1 });
      return drops;
    }
    case 'slime': {
      const drops: ItemDropCriatura[] = [{ itemId: 'essencia_sombria', quantidade: randInt(1, 2) }];
      if (rng() < 0.7) drops.push({ itemId: 'gel_azul', quantidade: 1 });
      if (rng() < 0.1) drops.push({ itemId: 'nucleo_azul', quantidade: 1 });
      if (rng() < 0.35) drops.push({ itemId: 'nucleo_viscoso', quantidade: 1 });
      if (rng() < 0.3) drops.push({ itemId: 'quitina', quantidade: 1 });
      return drops;
    }
    case 'slime_sombrio': {
      const drops: ItemDropCriatura[] = [{ itemId: 'essencia_sombria', quantidade: randInt(2, 3) }];
      if (rng() < 0.55) drops.push({ itemId: 'nucleo_viscoso', quantidade: 1 });
      if (rng() < 0.35) drops.push({ itemId: 'quitina', quantidade: 1 });
      if (rng() < 0.22) drops.push({ itemId: 'nucleo_azul', quantidade: 1 });
      return drops;
    }
    case 'cacto': {
      const drops: ItemDropCriatura[] = [
        { itemId: 'fibra_grama', quantidade: randInt(2, 3) },
      ];
      if (rng() < CHANCE_DROP_SEMENTE) drops.push({ itemId: 'semente', quantidade: 1 });
      if (rng() < 0.6) drops.push({ itemId: 'espinho_gigante', quantidade: 1 });
      if (rng() < 0.15) drops.push({ itemId: 'flor_cacto', quantidade: 1 });
      return drops;
    }
    case 'crocodilo': {
      const drops: ItemDropCriatura[] = [
        { itemId: 'couro', quantidade: 2 },
        { itemId: 'carne_crua', quantidade: 1 },
      ];
      if (rng() < 0.4) drops.push({ itemId: 'escama', quantidade: randInt(2, 3) });
      if (rng() < 0.35) drops.push({ itemId: 'dente_crocodilo', quantidade: 1 });
      if (rng() < 0.25) drops.push({ itemId: 'glandula', quantidade: 1 });
      return drops;
    }
    case 'escorpiao': {
      const drops: ItemDropCriatura[] = [{ itemId: 'quitina', quantidade: randInt(1, 2) }];
      if (rng() < 0.5) drops.push({ itemId: 'glandula', quantidade: 1 });
      if (rng() < 0.5) drops.push({ itemId: 'carne_crua', quantidade: 1 });
      if (rng() < 0.35) drops.push({ itemId: 'osso', quantidade: 1 });
      return drops;
    }
    case 'verme_areia': {
      const drops: ItemDropCriatura[] = [
        { itemId: 'carne_crua', quantidade: randInt(2, 4) },
        { itemId: 'couro', quantidade: randInt(2, 3) },
        { itemId: 'osso', quantidade: randInt(1, 2) },
      ];
      if (rng() < 0.55) drops.push({ itemId: 'escama', quantidade: randInt(2, 4) });
      if (rng() < 0.35) drops.push({ itemId: 'glandula', quantidade: 1 });
      return drops;
    }
    case 'javali': {
      const drops: ItemDropCriatura[] = [
        { itemId: 'carne_crua', quantidade: 2 },
        { itemId: 'couro', quantidade: 1 },
      ];
      if (rng() < 0.3) drops.push({ itemId: 'presa_javali', quantidade: 1 });
      if (rng() < 0.5) drops.push({ itemId: 'banha', quantidade: 1 });
      if (rng() < 0.35) drops.push({ itemId: 'garra_fera', quantidade: 1 });
      return drops;
    }
    case 'goblin': {
      const drops: ItemDropCriatura[] = [
        { itemId: 'couro', quantidade: 1 },
        { itemId: 'pedra', quantidade: randInt(1, 2) },
      ];
      if (rng() < 0.8) drops.push({ itemId: 'moeda', quantidade: randInt(3, 8) });
      if (rng() < 0.35) drops.push({ itemId: 'sucata_goblin', quantidade: 1 });
      if (rng() < 0.2) drops.push({ itemId: 'amora_dourada', quantidade: 1 });
      return drops;
    }
    case 'goblin_neve': {
      const drops: ItemDropCriatura[] = [
        { itemId: 'couro', quantidade: 1 },
        { itemId: 'pedra', quantidade: randInt(1, 2) },
      ];
      if (rng() < 0.8) drops.push({ itemId: 'moeda', quantidade: randInt(4, 10) });
      if (rng() < 0.1) drops.push({ itemId: 'amuleto_congelado', quantidade: 1 });
      if (rng() < 0.4) drops.push({ itemId: 'coracao_gelo', quantidade: 1 });
      if (rng() < 0.25) drops.push({ itemId: 'pedra_lua', quantidade: 1 });
      if (rng() < 0.35) drops.push({ itemId: 'amora_azul', quantidade: 1 });
      return drops;
    }
    case 'harpia': {
      const drops: ItemDropCriatura[] = [
        { itemId: 'pena', quantidade: randInt(2, 3) },
        { itemId: 'essencia_sombria', quantidade: 1 },
      ];
      if (rng() < 0.3) drops.push({ itemId: 'garra_harpia', quantidade: 1 });
      if (rng() < 0.1) drops.push({ itemId: 'pluma_dourada', quantidade: 1 });
      return drops;
    }
    case 'monstro_pantano': {
      const drops: ItemDropCriatura[] = [
        { itemId: 'essencia_sombria', quantidade: 2 },
        { itemId: 'fibra_grama', quantidade: 2 },
      ];
      if (rng() < 0.5) drops.push({ itemId: 'escama', quantidade: 2 });
      if (rng() < 0.4) drops.push({ itemId: 'glandula', quantidade: 1 });
      if (rng() < 0.5) drops.push({ itemId: 'musgo', quantidade: randInt(1, 2) });
      if (rng() < 0.4) drops.push({ itemId: 'cogumelo_luminoso', quantidade: 1 });
      return drops;
    }
    case 'monstro_neves': {
      const drops: ItemDropCriatura[] = [
        { itemId: 'essencia_sombria', quantidade: 2 },
        { itemId: 'couro', quantidade: 2 },
      ];
      if (rng() < 0.25) drops.push({ itemId: 'coracao_gelo', quantidade: 1 });
      if (rng() < 0.6) drops.push({ itemId: 'pelagem_branca', quantidade: 1 });
      if (rng() < 0.25) drops.push({ itemId: 'pedra_lua', quantidade: 1 });
      return drops;
    }
    case 'troll': {
      const drops: ItemDropCriatura[] = [
        { itemId: 'osso', quantidade: randInt(2, 3) },
        { itemId: 'essencia_sombria', quantidade: 2 },
        { itemId: 'pedra', quantidade: 2 },
      ];
      if (rng() < 0.3) drops.push({ itemId: 'sangue_troll', quantidade: 1 });
      if (rng() < 0.4) drops.push({ itemId: 'pele_troll', quantidade: 1 });
      if (rng() < 0.35) drops.push({ itemId: 'presa_ancestral', quantidade: 1 });
      return drops;
    }
    case 'bruxa': {
      const drops: ItemDropCriatura[] = [
        { itemId: 'essencia_sombria', quantidade: 2 },
        { itemId: 'osso', quantidade: 1 },
      ];
      if (rng() < 0.2) drops.push({ itemId: 'pagina', quantidade: 1 });
      if (rng() < 0.1) drops.push({ itemId: 'olho_vidro', quantidade: 1 });
      if (rng() < 0.4) drops.push({ itemId: 'pedra_lua', quantidade: 1 });
      if (rng() < 0.35) drops.push({ itemId: 'flor_lunar', quantidade: 1 });
      return drops;
    }
    case 'bruxa_sacrificio':
    case 'mercador_amaldicoado':
    case 'forasteiro_lobisomem':
    case 'cacador_amaldicoado':
      return [];
    case 'esqueleto': {
      const drops: ItemDropCriatura[] = [{ itemId: 'osso', quantidade: randInt(1, 2) }];
      if (rng() < 0.05) drops.push({ itemId: 'chave_enferrujada', quantidade: 1 });
      if (rng() < 0.2) drops.push({ itemId: 'cranio', quantidade: 1 });
      if (rng() < 0.38) drops.push({ itemId: 'osso_amaldicoado', quantidade: 1 });
      if (rng() < 0.2) drops.push({ itemId: 'olho_vidro', quantidade: 1 });
      if (rng() < 0.35) drops.push({ itemId: 'pagina', quantidade: 1 });
      return drops;
    }
    case 'gosma': {
      const drops: ItemDropCriatura[] = [{ itemId: 'essencia_sombria', quantidade: randInt(1, 2) }];
      if (rng() < 0.25) drops.push({ itemId: 'nucleo_viscoso', quantidade: 1 });
      if (rng() < 0.5) drops.push({ itemId: 'lodo_negro', quantidade: 1 });
      if (rng() < 0.4) drops.push({ itemId: 'gel_azul', quantidade: 1 });
      if (rng() < 0.25) drops.push({ itemId: 'olho_vidro', quantidade: 1 });
      if (rng() < 0.35) drops.push({ itemId: 'quitina', quantidade: 1 });
      return drops;
    }
    case 'ladra': {
      const drops: ItemDropCriatura[] = [
        { itemId: 'couro', quantidade: 1 },
        { itemId: 'madeira', quantidade: 2 },
      ];
      if (rng() < 0.15) drops.push({ itemId: 'fragmento_mapa', quantidade: 1 });
      if (rng() < 0.2) drops.push({ itemId: 'gazua', quantidade: 1 });
      if (rng() < 0.3) drops.push({ itemId: 'flor_lunar', quantidade: 1 });
      if (rng() < 0.35) drops.push({ itemId: 'pagina', quantidade: 1 });
      return drops;
    }
    case 'lobo': {
      const drops: ItemDropCriatura[] = [
        { itemId: 'couro', quantidade: 1 },
        { itemId: 'osso', quantidade: 1 },
      ];
      if (rng() < 0.4) drops.push({ itemId: 'presa_lobo', quantidade: 1 });
      if (rng() < 0.5) drops.push({ itemId: 'pele_lobo', quantidade: 1 });
      if (rng() < 0.4) drops.push({ itemId: 'garra_fera', quantidade: 1 });
      if (rng() < 0.35) drops.push({ itemId: 'pelo_lunar', quantidade: 1 });
      return drops;
    }
    case 'lobisomem_quad': {
      const drops: ItemDropCriatura[] = [
        { itemId: 'couro', quantidade: 2 },
        { itemId: 'osso', quantidade: 2 },
        { itemId: 'essencia_sombria', quantidade: 1 },
      ];
      if (rng() < 0.4) drops.push({ itemId: 'pelo_lunar', quantidade: randInt(1, 2) });
      if (rng() < 0.3) drops.push({ itemId: 'garra_fera', quantidade: 1 });
      if (rng() < 0.25) drops.push({ itemId: 'flor_lunar', quantidade: 1 });
      if (rng() < 0.4) drops.push({ itemId: 'presa_lobo', quantidade: 1 });
      return drops;
    }
    case 'lobisomem_bipe': {
      const drops: ItemDropCriatura[] = [
        { itemId: 'couro', quantidade: 2 },
        { itemId: 'osso', quantidade: 2 },
        { itemId: 'essencia_sombria', quantidade: 1 },
      ];
      if (rng() < 0.1) drops.push({ itemId: 'pedra_lua', quantidade: 1 });
      if (rng() < 0.2) drops.push({ itemId: 'presa_ancestral', quantidade: 1 });
      if (rng() < 0.4) drops.push({ itemId: 'pelo_lunar', quantidade: 1 });
      if (rng() < 0.3) drops.push({ itemId: 'garra_fera', quantidade: 1 });
      if (rng() < 0.3) drops.push({ itemId: 'flor_lunar', quantidade: 1 });
      return drops;
    }
    case 'diabrete':
      return [{ itemId: 'fragmento_lua_sangue', quantidade: 1 }];
  }
}

export interface ParametrosAtaqueArma {
  custoEnergia: number;
  cooldownSeg: number;
}

/**
 * Retorna o custo de energia (stamina) e o tempo de recarga (cooldown em segundos)
 * de acordo com o peso/tipo da arma ou ferramenta equipada.
 */
export const PAUSA_RECUPERACAO_ATAQUE_SEG = 0.9;
export const REGEN_ENERGIA_PARADO_SEG = 29.25;
export const REGEN_ENERGIA_ANDANDO_SEG = 18;

export function obterParametrosAtaqueArma(itemId?: TipoItemId | null): ParametrosAtaqueArma {
  if (!itemId) return { custoEnergia: 12, cooldownSeg: 0.42 };
  if (itemId === 'manoplas_garras') {
    return { custoEnergia: 12, cooldownSeg: 0.32 };
  }
  if (itemId === 'adaga' || itemId === 'adaga_ferro' || itemId === 'adaga_dentes' || itemId.startsWith('foice_')) {
    return { custoEnergia: 14, cooldownSeg: itemId === 'adaga_dentes' ? 0.36 : 0.44 };
  }
  if (itemId.startsWith('espada')) {
    return { custoEnergia: 17, cooldownSeg: 0.52 };
  }
  if (itemId.startsWith('lanca_')) {
    return { custoEnergia: 19, cooldownSeg: 0.64 };
  }
  if (itemId.startsWith('arco_')) {
    return { custoEnergia: 16, cooldownSeg: itemId === 'arco_harpia' ? 0.4 : 0.55 };
  }
  if (itemId.startsWith('machado_') || itemId.startsWith('picareta_') || itemId.startsWith('martelo_')) {
    return { custoEnergia: 20, cooldownSeg: 0.64 };
  }
  if (itemId === 'pa_madeira') {
    return { custoEnergia: 15, cooldownSeg: 0.52 };
  }
  if (itemId === 'vara_pesca_simples') {
    return { custoEnergia: 4, cooldownSeg: 0.45 };
  }
  return { custoEnergia: 16, cooldownSeg: 0.52 };
}

/**
 * Atualiza a barra de energia com pausa de exaustão pós-ataque.
 * Durante a pausa (>0), a energia não regenera; após a pausa, regenera gradualmente.
 */
export function atualizarRegenEnergia(
  energia: number,
  energiaMax: number,
  pausaRestanteSeg: number,
  dt: number,
  movendo: boolean,
  travadaSobrevivencia: boolean,
  multiplicadorRegen = 1,
): { energia: number; pausaRestanteSeg: number } {
  const dtLim = Math.max(0, dt);
  if (travadaSobrevivencia) {
    return { energia: 0, pausaRestanteSeg: Math.max(0, pausaRestanteSeg - dtLim) };
  }
  if (pausaRestanteSeg > 0) {
    return {
      energia: Math.max(0, Math.min(energiaMax, energia)),
      pausaRestanteSeg: Math.max(0, pausaRestanteSeg - dtLim),
    };
  }
  const taxaBase = movendo ? REGEN_ENERGIA_ANDANDO_SEG : REGEN_ENERGIA_PARADO_SEG;
  const taxa = taxaBase * Math.max(0, multiplicadorRegen);
  return {
    energia: Math.min(energiaMax, Math.max(0, energia) + taxa * dtLim),
    pausaRestanteSeg: 0,
  };
}

export interface EstadoTensaoArco {
  puxando: boolean;
  tensao: number; // 0..1
  armaId: TipoItemId | null;
}

export const TEMPO_PUXADA_COMPLETA_ARCO_SEG = 1.7;
export const TENSAO_MINIMA_DISPARO_ARCO = 0.5;

export function criarEstadoTensaoArco(): EstadoTensaoArco {
  return { puxando: false, tensao: 0, armaId: null };
}

export function iniciarPuxadaArco(
  estado: EstadoTensaoArco,
  armaId: TipoItemId | null,
  temFlecha: boolean,
  temEnergia: boolean,
): EstadoTensaoArco {
  if ((armaId !== 'arco_simples' && armaId !== 'arco_ferro') || !temFlecha || !temEnergia) {
    return { puxando: false, tensao: 0, armaId: null };
  }
  if (estado.puxando && estado.armaId === armaId) return estado;
  return { puxando: true, tensao: 0.08, armaId };
}

export function atualizarPuxadaArco(
  estado: EstadoTensaoArco,
  dt: number,
  velocidadeCargaMult = 1,
): EstadoTensaoArco {
  if (!estado.puxando) return estado;
  const mult = Number.isFinite(velocidadeCargaMult) && velocidadeCargaMult > 0 ? velocidadeCargaMult : 1;
  const prox = Math.min(1, estado.tensao + (Math.max(0, dt) * mult) / TEMPO_PUXADA_COMPLETA_ARCO_SEG);
  return { ...estado, tensao: prox };
}

export function cancelarPuxadaArco(): EstadoTensaoArco {
  return { puxando: false, tensao: 0, armaId: null };
}

export function soltarPuxadaArco(
  estado: EstadoTensaoArco,
  danoBase: number,
): {
  disparou: boolean;
  velocidade: number;
  dano: number;
  tensaoFinal: number;
  proximo: EstadoTensaoArco;
} {
  if (!estado.puxando) {
    return { disparou: false, velocidade: 0, dano: 0, tensaoFinal: 0, proximo: estado };
  }
  if (estado.tensao < TENSAO_MINIMA_DISPARO_ARCO) {
    return {
      disparou: false,
      velocidade: 0,
      dano: 0,
      tensaoFinal: 0,
      proximo: { puxando: false, tensao: 0, armaId: null },
    };
  }
  const t = Math.max(TENSAO_MINIMA_DISPARO_ARCO, Math.min(1, estado.tensao));
  const velocidade = 16 + t * 20;
  const dano = Math.max(2, Math.round(danoBase * (0.4 + 0.6 * t)));
  return {
    disparou: true,
    velocidade,
    dano,
    tensaoFinal: t,
    proximo: { puxando: false, tensao: 0, armaId: null },
  };
}

export function obterTamanhoBandoCriatura(
  tipo: TipoCriatura,
  rng: () => number = Math.random,
): number {
  const r = Math.max(0, Math.min(0.999999, rng()));
  if (tipo === 'goblin' || tipo === 'goblin_neve') {
    return 3 + Math.floor(r * 3); // 3, 4 ou 5
  }
  if (tipo === 'lobo' || tipo === 'formiga') {
    return 2 + Math.floor(r * 2); // 2 ou 3
  }
  return 1;
}

export interface InfoCavernaProjetil {
  emCaverna: boolean;
  andavel: boolean;
  pisoY: number;
  tetoY: number;
  ehAcessoExterior: boolean;
  localU: number;
  temTeto: boolean;
}

/**
 * Avalia colisão de projétil (flecha/magia) com o teto ou paredes rochosas de uma caverna.
 * Ignora células abertas da entrada (`ehAcessoExterior` ou `localU < entradaCavernaU`)
 * e não bloqueia projéteis voando acima da superfície externa da montanha.
 */
export function avaliarImpactoProjetilCaverna(params: {
  cav: InfoCavernaProjetil | null | undefined;
  posAntY: number;
  posAtualY: number;
  entradaCavernaU: number;
}): { tipo: 'teto' | 'rocha'; t: number } | null {
  const { cav, posAntY, posAtualY, entradaCavernaU } = params;
  if (!cav) return null;

  if (cav.emCaverna && cav.temTeto && posAtualY >= cav.tetoY - 0.05) {
    const dy = posAtualY - posAntY;
    const t = Math.abs(dy) > 1e-5
      ? Math.max(0, Math.min(1, (cav.tetoY - 0.05 - posAntY) / dy))
      : 1;
    return { tipo: 'teto', t };
  }

  const topoRochaY = cav.temTeto ? Math.max(cav.pisoY, cav.tetoY) : cav.pisoY;
  if (
    !cav.andavel &&
    !cav.ehAcessoExterior &&
    cav.localU >= entradaCavernaU &&
    posAtualY < topoRochaY - 0.15
  ) {
    return { tipo: 'rocha', t: 0.5 };
  }

  return null;
}

export interface ResultadoColisaoArmaMonstro {
  emJanelaAtiva: boolean;
  acertou: boolean;
  pontoArma: Ponto3D;
}

/**
 * Calcula a posição mundial do ponto de colisão da arma/garra de um monstro durante
 * sua animação de ataque (progresso 0..1) e verifica se esse ponto colide com o corpo
 * do jogador durante a janela ativa do golpe (0.36..0.64).
 */
export function avaliarColisaoArmaMonstro(params: {
  monstroX: number;
  monstroY: number;
  monstroZ: number;
  monstroYaw: number;
  escala: number;
  alcanceArma: number;
  progressoAnim: number;
  jogadorX: number;
  jogadorY: number;
  jogadorZ: number;
  raioCorpoJogador?: number;
  /** Golpe diagonal (ex.: Troll / Monstro das Neves): varre do alto à direita até embaixo à esquerda. */
  golpeDiagonal?: boolean;
}): ResultadoColisaoArmaMonstro {
  const {
    monstroX,
    monstroY,
    monstroZ,
    monstroYaw,
    escala,
    alcanceArma,
    progressoAnim,
    jogadorX,
    jogadorY,
    jogadorZ,
    raioCorpoJogador = 0.42,
    golpeDiagonal = false,
  } = params;

  // Direção frontal do monstro (Three.js: yaw=0 aponta para +Z)
  const fx = Math.sin(monstroYaw);
  const fz = Math.cos(monstroYaw);
  // Eixo lateral direito para varredura do golpe
  const rx = Math.cos(monstroYaw);
  const rz = -Math.sin(monstroYaw);

  const emJanelaAtiva = progressoAnim >= 0.36 && progressoAnim <= 0.64;
  // Durante a janela ativa, a arma varre à frente do monstro
  const tVarredura = Math.max(0, Math.min(1, (progressoAnim - 0.36) / 0.28));
  const escBase = Math.max(0.7, escala);
  // Diagonal: começa à direita (+lateral) no alto e termina à esquerda (-lateral) embaixo
  const arcoLateral = golpeDiagonal
    ? (0.5 - tVarredura) * 1.9 * escBase
    : Math.sin((tVarredura - 0.5) * Math.PI) * (0.45 * escBase);
  const deslocVertical = golpeDiagonal ? (0.5 - tVarredura) * 1.5 * escBase : 0;

  const dxMonJog = jogadorX - monstroX;
  const dzMonJog = jogadorZ - monstroZ;
  const distJogHoriz = Math.hypot(dxMonJog, dzMonJog);
  const dotFrente = distJogHoriz > 1e-4 ? (dxMonJog * fx + dzMonJog * fz) / distJogHoriz : 1;
  const avancoMax = Math.max(0.85, alcanceArma * 0.68);
  const avancoAlvo = dotFrente > 0.2
    ? Math.min(avancoMax, Math.max(0.55, distJogHoriz * 0.92))
    : avancoMax;
  const avanco = avancoAlvo * (0.75 + 0.25 * Math.sin(tVarredura * Math.PI));

  const pivoArmaY = monstroY + 0.85 * Math.max(0.75, escala);
  const jogadorCentroY = jogadorY - 0.5;
  const maxInclinacaoVert = Math.max(1.5, 1.45 * escBase);
  const miraVert = Math.max(
    -maxInclinacaoVert,
    Math.min(maxInclinacaoVert, jogadorCentroY - pivoArmaY),
  );

  const pontoArma: Ponto3D = {
    x: monstroX + fx * avanco + rx * arcoLateral,
    y: pivoArmaY + miraVert + deslocVertical,
    z: monstroZ + fz * avanco + rz * arcoLateral,
  };

  if (!emJanelaAtiva) {
    return { emJanelaAtiva: false, acertou: false, pontoArma };
  }

  const dx = jogadorX - pontoArma.x;
  const dz = jogadorZ - pontoArma.z;
  const distHoriz = Math.hypot(dx, dz);
  const distVert = Math.abs(jogadorCentroY - pontoArma.y);
  const raioArma = Math.max(0.58, 0.48 * escala, alcanceArma * 0.31);
  const acertou = distHoriz <= raioArma + raioCorpoJogador && distVert <= Math.max(1.5, 1.15 * escala);

  return { emJanelaAtiva: true, acertou, pontoArma };
}

/**
 * Combate com inimigo por perto: enquanto houver monstro hostil vivo perto do jogador,
 * o clique/ação de ataque NÃO coleta itens do chão nem colhe recursos — ele ataca.
 */
export const RAIO_COMBATE_INIMIGO_PROXIMO = 8;
/** Inimigo que está perseguindo o jogador conta como "em combate" até um pouco mais longe. */
export const RAIO_COMBATE_INIMIGO_PERSEGUINDO = 12;
/** Diferença máxima vertical (m) para considerar um inimigo no mesmo andar/caverna do jogador. */
export const DESNIVEL_MAX_COMBATE_INIMIGO = 4.5;
/** Alcance direto frontal (m) para priorizar ataque em vez de mineração dentro de cavernas. */
export const RAIO_AMEACA_DIRETA_MINERACAO = 3.8;
/** Alcance imediato em qualquer direção (m) para priorizar ataque em vez de mineração dentro de cavernas. */
export const RAIO_AMEACA_COSTAS_MINERACAO = 2.4;

export interface InimigoCombateInfo {
  x: number;
  y?: number;
  z: number;
  vivo: boolean;
  hostil: boolean;
  perseguindo?: boolean;
}

export function estaEmCombateComInimigoProximo(
  jogadorX: number,
  jogadorZ: number,
  inimigos: ReadonlyArray<InimigoCombateInfo>,
  raio: number = RAIO_COMBATE_INIMIGO_PROXIMO,
  raioPerseguindo: number = RAIO_COMBATE_INIMIGO_PERSEGUINDO,
  jogadorY?: number,
): boolean {
  for (let i = 0; i < inimigos.length; i++) {
    const e = inimigos[i];
    if (!e.vivo || !e.hostil) continue;
    if (jogadorY !== undefined && e.y !== undefined && Math.abs(e.y - jogadorY) > DESNIVEL_MAX_COMBATE_INIMIGO) {
      continue;
    }
    const d = Math.hypot(e.x - jogadorX, e.z - jogadorZ);
    if (d <= raio) return true;
    if (e.perseguindo && d <= raioPerseguindo) return true;
  }
  return false;
}

/**
 * Dentro de cavernas, inimigos atrás de paredes em salas adjacentes não devem impedir
 * a mineração de rochas/veios quando não há ameaça imediata ao alcance do jogador.
 */
export function temInimigoAmeacaDiretaMineracao(
  jogadorX: number,
  jogadorY: number,
  jogadorZ: number,
  frenteX: number,
  frenteZ: number,
  inimigos: ReadonlyArray<InimigoCombateInfo>,
  raioDireto: number = RAIO_AMEACA_DIRETA_MINERACAO,
  raioCostas: number = RAIO_AMEACA_COSTAS_MINERACAO,
): boolean {
  const fLen = Math.hypot(frenteX, frenteZ);
  const fx = fLen > 1e-4 ? frenteX / fLen : 0;
  const fz = fLen > 1e-4 ? frenteZ / fLen : 1;
  for (let i = 0; i < inimigos.length; i++) {
    const e = inimigos[i];
    if (!e.vivo || !e.hostil) continue;
    if (e.y !== undefined && Math.abs(e.y - jogadorY) > DESNIVEL_MAX_COMBATE_INIMIGO) {
      continue;
    }
    const dx = e.x - jogadorX;
    const dz = e.z - jogadorZ;
    const d = Math.hypot(dx, dz);
    if (d <= raioCostas) return true;
    if (d <= raioDireto && d > 1e-4) {
      const dot = (dx * fx + dz * fz) / d;
      if (dot >= 0.2) return true;
    }
  }
  return false;
}

export type AcaoCliquePrincipal = 'coletar' | 'atacar';

/**
 * Decide o que o clique principal faz quando há algo coletável na mira:
 * em combate com inimigo próximo, sempre ataca; fora de combate, coleta normalmente.
 */
export function decidirAcaoCliquePrincipal(
  temColetavelNaMira: boolean,
  emCombateComInimigoProximo: boolean,
): AcaoCliquePrincipal {
  if (temColetavelNaMira && !emCombateComInimigoProximo) return 'coletar';
  return 'atacar';
}

export const DURACAO_IMUNIDADE_ESQUIVA_SEG = 1.0;
export const JANELA_DUPLO_TOQUE_ESQUIVA_MS = 280;

export type TeclaEsquiva = 'KeyA' | 'KeyD';

export interface EstadoDuploToqueEsquiva {
  tecla: TeclaEsquiva | null;
  instanteMs: number;
}

export function criarEstadoDuploToqueEsquiva(): EstadoDuploToqueEsquiva {
  return { tecla: null, instanteMs: 0 };
}

export function registrarToqueEsquiva(
  estado: EstadoDuploToqueEsquiva,
  tecla: TeclaEsquiva,
  agoraMs: number,
  janelaMs: number = JANELA_DUPLO_TOQUE_ESQUIVA_MS,
): { ativarEsquiva: boolean; proximo: EstadoDuploToqueEsquiva } {
  if (estado.tecla === tecla && agoraMs >= estado.instanteMs && agoraMs - estado.instanteMs <= janelaMs) {
    return {
      ativarEsquiva: true,
      proximo: { tecla: null, instanteMs: 0 },
    };
  }
  return {
    ativarEsquiva: false,
    proximo: { tecla, instanteMs: agoraMs },
  };
}

export function avancarTimerImunidade(imunidadeRestanteSeg: number, dt: number): number {
  return Math.max(0, imunidadeRestanteSeg - Math.max(0, dt));
}

export function jogadorImuneADano(imunidadeRestanteSeg: number): boolean {
  return imunidadeRestanteSeg > 0;
}

export function estaPontoProjetadoVisivelNaTela(
  ndcX: number,
  ndcY: number,
  ndcZ: number,
  margemYInferior = 1.02,
): boolean {
  if (!Number.isFinite(ndcX) || !Number.isFinite(ndcY) || !Number.isFinite(ndcZ)) {
    return false;
  }
  return (
    ndcZ >= -1 &&
    ndcZ <= 1 &&
    Math.abs(ndcX) <= 1.02 &&
    ndcY <= 1.04 &&
    ndcY >= -Math.max(1.02, margemYInferior)
  );
}

export function calcularLookAtEsquiva(params: {
  jogadorX: number;
  jogadorY: number;
  jogadorZ: number;
  alvoX: number;
  alvoY: number;
  alvoZ: number;
}): { yaw: number; pitch: number; distHoriz: number } | null {
  const dx = params.alvoX - params.jogadorX;
  const dz = params.alvoZ - params.jogadorZ;
  const dH = Math.hypot(dx, dz);
  if (dH <= 0.05) return null;
  const yaw = Math.atan2(-dx, -dz);
  const dy = params.alvoY - params.jogadorY;
  const pitch = Math.max(-0.65, Math.min(0.55, Math.atan2(dy, dH)));
  return { yaw, pitch, distHoriz: dH };
}

export const LIMITE_QUEDA_ABISMO_CRIATURA = -12;

export function sanitizarPosicaoEAlturaCriatura(params: {
  x: number;
  y: number;
  z: number;
  velY: number;
  knockX: number;
  knockZ: number;
  ySoloCache: number;
  ultSecoX: number;
  ultSecoZ: number;
  origemX: number;
  origemZ: number;
  alturaAmostra: number | null;
  ehAguaAmostra: boolean;
  alturaAguaAmostra?: number;
  centroVisual: number;
}): {
  x: number;
  y: number;
  z: number;
  velY: number;
  knockX: number;
  knockZ: number;
  ySoloCache: number;
  recuperouAbismo: boolean;
} {
  const {
    x,
    y,
    z,
    velY,
    knockX,
    knockZ,
    ySoloCache,
    ultSecoX,
    ultSecoZ,
    origemX,
    origemZ,
    alturaAmostra,
    ehAguaAmostra,
    alturaAguaAmostra,
    centroVisual,
  } = params;

  const amostraInvalida =
    alturaAmostra === null ||
    !Number.isFinite(alturaAmostra) ||
    alturaAmostra < LIMITE_QUEDA_ABISMO_CRIATURA;

  const posInvalida = !Number.isFinite(x) || !Number.isFinite(z);
  const yInvalido = !Number.isFinite(y) || y < LIMITE_QUEDA_ABISMO_CRIATURA;

  if (amostraInvalida || posInvalida) {
    const seguroX = Number.isFinite(ultSecoX) ? ultSecoX : origemX;
    const seguroZ = Number.isFinite(ultSecoZ) ? ultSecoZ : origemZ;
    const ySeg =
      Number.isFinite(ySoloCache) && ySoloCache >= LIMITE_QUEDA_ABISMO_CRIATURA
        ? ySoloCache
        : 1.5;
    return {
      x: seguroX,
      y: ySeg,
      z: seguroZ,
      velY: 0,
      knockX: 0,
      knockZ: 0,
      ySoloCache: ySeg,
      recuperouAbismo: true,
    };
  }

  const ySolo = alturaAmostra;
  const yAlvo = ehAguaAmostra
    ? (alturaAguaAmostra !== undefined
        ? Math.max(ySolo, alturaAguaAmostra - centroVisual)
        : ySolo - centroVisual)
    : ySolo;

  if (yInvalido || y < yAlvo - 2.2) {
    return {
      x,
      y: yAlvo,
      z,
      velY: 0,
      knockX,
      knockZ,
      ySoloCache: ySolo,
      recuperouAbismo: true,
    };
  }

  return {
    x,
    y,
    z,
    velY,
    knockX,
    knockZ,
    ySoloCache: ySolo,
    recuperouAbismo: false,
  };
}

export const RAIO_PRIORIDADE_NPC_MONSTRO = 4;

export interface CandidatoNpcAlvoMonstro {
  uid: number;
  x: number;
  z: number;
  ehGuarda: boolean;
}

/**
 * Seleciona o NPC mais próximo dentro de `raioMax` tiles do monstro hostil.
 * Quando dois candidatos estão dentro do alcance, guardas têm leve prioridade
 * (peso 0.72 sobre d²), mas o filtro de alcance estrito (`d² <= raioMax²`)
 * é aplicado antes para nunca puxar um NPC de fora do raio pedido.
 */
export function selecionarNpcAlvoMonstro<T extends CandidatoNpcAlvoMonstro>(
  monstroX: number,
  monstroZ: number,
  candidatos: readonly T[],
  raioMax: number,
): T | null {
  if (raioMax <= 0 || candidatos.length === 0) return null;
  const raioMaxSq = raioMax * raioMax;
  let melhor: T | null = null;
  let menorPeso = Infinity;

  for (let i = 0; i < candidatos.length; i++) {
    const c = candidatos[i];
    const dx = c.x - monstroX;
    const dz = c.z - monstroZ;
    const dSq = dx * dx + dz * dz;
    if (dSq > raioMaxSq) continue;
    const peso = c.ehGuarda ? dSq * 0.72 : dSq;
    if (peso < menorPeso) {
      menorPeso = peso;
      melhor = c;
    }
  }
  return melhor;
}

export const VEL_MOV_NORMAL = 4.6;
export const VEL_MOV_CORRER = VEL_MOV_NORMAL * 2.0;
export const VEL_MOV_LENTO = 2.75;
export const VEL_MOV_MUITO_LENTO = 1.55;
export const CUSTO_ENERGIA_CORRER_SEG = 24;
export const CUSTO_ENERGIA_ESCALADA_SEG = 18;
export const ENERGIA_MIN_RETOMAR_CORRIDA = 20;
export const PAUSA_EXAUSTAO_CORRIDA_SEG = 0.9;

export interface EstadoMovimentoTerreno {
  vel: number;
  correndo: boolean;
  gastandoEnergia: boolean;
  energia: number;
  esgotouCorrida: boolean;
}

/**
 * Calcula velocidade, estado de corrida e gasto de energia conforme o terreno.
 * Na água nunca é possível correr; sempre que o jogador estiver se movendo na água,
 * perde energia na mesma taxa da corrida (`CUSTO_ENERGIA_CORRER_SEG`).
 * Quando `exaustoCorrida` está ativo, a corrida fica bloqueada até recuperar energia mínima.
 */
export function avaliarMovimentoEnergiaTerreno(params: {
  naAgua: boolean;
  emInclinacao3: boolean;
  emInclinacao4: boolean;
  tentandoMover: boolean;
  querCorrer: boolean;
  energia: number;
  dt: number;
  multCustoGlobal?: number;
  multCustoNado?: number;
  exaustoCorrida?: boolean;
  modoMontaria?: boolean;
}): EstadoMovimentoTerreno {
  const dtLim = Math.max(0, params.dt);
  const energiaAtual = Math.max(0, params.energia);
  const multGlobal =
    typeof params.multCustoGlobal === 'number' && Number.isFinite(params.multCustoGlobal) && params.multCustoGlobal >= 0
      ? params.multCustoGlobal
      : 1;
  const multNado =
    typeof params.multCustoNado === 'number' && Number.isFinite(params.multCustoNado) && params.multCustoNado >= 0
      ? params.multCustoNado
      : 1;

  if (params.naAgua) {
    if (params.tentandoMover) {
      return {
        vel: VEL_MOV_MUITO_LENTO,
        correndo: false,
        gastandoEnergia: true,
        energia: Math.max(0, energiaAtual - CUSTO_ENERGIA_CORRER_SEG * dtLim * multGlobal * multNado),
        esgotouCorrida: false,
      };
    }
    return {
      vel: VEL_MOV_MUITO_LENTO,
      correndo: false,
      gastandoEnergia: false,
      energia: energiaAtual,
      esgotouCorrida: false,
    };
  }

  if (params.emInclinacao4) {
    if (params.tentandoMover) {
      if (energiaAtual > 0.5) {
        return {
          vel: VEL_MOV_MUITO_LENTO,
          correndo: false,
          gastandoEnergia: true,
          energia: Math.max(0, energiaAtual - CUSTO_ENERGIA_ESCALADA_SEG * dtLim * multGlobal),
          esgotouCorrida: false,
        };
      }
      return {
        vel: 0,
        correndo: false,
        gastandoEnergia: false,
        energia: energiaAtual,
        esgotouCorrida: false,
      };
    }
    return {
      vel: VEL_MOV_MUITO_LENTO,
      correndo: false,
      gastandoEnergia: false,
      energia: energiaAtual,
      esgotouCorrida: false,
    };
  }

  if (params.emInclinacao3) {
    return {
      vel: VEL_MOV_LENTO,
      correndo: false,
      gastandoEnergia: false,
      energia: energiaAtual,
      esgotouCorrida: false,
    };
  }

  if (params.modoMontaria && params.tentandoMover && params.querCorrer) {
    return {
      vel: VEL_MOV_CORRER,
      correndo: true,
      gastandoEnergia: false,
      energia: energiaAtual,
      esgotouCorrida: false,
    };
  }

  if (params.tentandoMover && params.querCorrer && !params.exaustoCorrida && energiaAtual > 1) {
    const novaEnergia = Math.max(0, energiaAtual - CUSTO_ENERGIA_CORRER_SEG * dtLim * multGlobal);
    const esgotou = novaEnergia <= 1;
    return {
      vel: esgotou ? VEL_MOV_NORMAL : VEL_MOV_CORRER,
      correndo: !esgotou,
      gastandoEnergia: true,
      energia: esgotou ? 0 : novaEnergia,
      esgotouCorrida: esgotou,
    };
  }

  return {
    vel: VEL_MOV_NORMAL,
    correndo: false,
    gastandoEnergia: false,
    energia: energiaAtual,
    esgotouCorrida: false,
  };
}

export const FATOR_DURACAO_ENERGIA_CAVALO = 30;
export const ENERGIA_MAX_CAVALO = 100;
/** ~30x mais duradoura que a energia de corrida do jogador (24 / 30 = 0.8/s). */
export const CUSTO_ENERGIA_CAVALO_CORRER_SEG =
  CUSTO_ENERGIA_CORRER_SEG / FATOR_DURACAO_ENERGIA_CAVALO;
export const CUSTO_ENERGIA_CAVALO_ANDAR_SEG = CUSTO_ENERGIA_CAVALO_CORRER_SEG * 0.32;
export const VEL_GIRO_CAVALO_RAD_SEG = 1.75;

export function avancarDirecaoCavaloMontado(params: {
  cavaloYaw: number;
  cameraYaw: number;
  teclaFrente: boolean;
  teclaTras: boolean;
  teclaEsquerda: boolean;
  teclaDireita: boolean;
  dt: number;
}): {
  cavaloYaw: number;
  cameraYaw: number;
  deltaYaw: number;
  fwd: number;
  strafe: number;
  dirX: number;
  dirZ: number;
  tentandoDeslocar: boolean;
} {
  const dtLim = Math.max(0, params.dt);
  // +yaw gira para a esquerda, -yaw gira para a direita
  const steer = (params.teclaEsquerda ? 1 : 0) - (params.teclaDireita ? 1 : 0);
  const deltaYaw = steer * VEL_GIRO_CAVALO_RAD_SEG * dtLim;
  const cavaloYaw = params.cavaloYaw + deltaYaw;
  const cameraYaw = params.cameraYaw + deltaYaw;

  const fwdBruto = (params.teclaFrente ? 1 : 0) - (params.teclaTras ? 1 : 0);
  const fwd = fwdBruto < 0 ? fwdBruto * 0.45 : fwdBruto;
  const dirX = -Math.sin(cavaloYaw);
  const dirZ = -Math.cos(cavaloYaw);

  return {
    cavaloYaw,
    cameraYaw,
    deltaYaw,
    fwd,
    strafe: 0,
    dirX,
    dirZ,
    tentandoDeslocar: fwdBruto !== 0,
  };
}

export function avancarEnergiaCavalo(params: {
  energiaCavalo: number;
  tentandoDeslocar: boolean;
  querCorrer: boolean;
  emInclinacao4?: boolean;
  naAgua?: boolean;
  dt: number;
}): {
  energiaCavalo: number;
  correndo: boolean;
  semEnergia: boolean;
  velCavalo: number;
} {
  const dtLim = Math.max(0, params.dt);
  const atual = Number.isFinite(params.energiaCavalo)
    ? Math.max(0, Math.min(ENERGIA_MAX_CAVALO, params.energiaCavalo))
    : ENERGIA_MAX_CAVALO;

  if (atual <= 0.0001) {
    return {
      energiaCavalo: 0,
      correndo: false,
      semEnergia: true,
      velCavalo: params.naAgua ? VEL_MOV_MUITO_LENTO * 0.85 : VEL_MOV_LENTO * 0.72,
    };
  }

  if (!params.tentandoDeslocar) {
    return {
      energiaCavalo: atual,
      correndo: false,
      semEnergia: false,
      velCavalo: VEL_MOV_NORMAL,
    };
  }

  if (params.naAgua) {
    const prox = Math.max(0, atual - CUSTO_ENERGIA_CAVALO_CORRER_SEG * 1.25 * dtLim);
    return {
      energiaCavalo: prox,
      correndo: false,
      semEnergia: prox <= 0.0001,
      velCavalo: VEL_MOV_MUITO_LENTO,
    };
  }

  if (params.querCorrer) {
    const prox = Math.max(0, atual - CUSTO_ENERGIA_CAVALO_CORRER_SEG * dtLim);
    const esgotou = prox <= 0.0001;
    return {
      energiaCavalo: esgotou ? 0 : prox,
      correndo: !esgotou,
      semEnergia: esgotou,
      velCavalo: esgotou ? VEL_MOV_LENTO * 0.72 : VEL_MOV_CORRER,
    };
  }

  const multTerreno = params.emInclinacao4 ? 1.5 : 1;
  const prox = Math.max(0, atual - CUSTO_ENERGIA_CAVALO_ANDAR_SEG * multTerreno * dtLim);
  const esgotou = prox <= 0.0001;
  return {
    energiaCavalo: esgotou ? 0 : prox,
    correndo: false,
    semEnergia: esgotou,
    velCavalo: params.emInclinacao4 ? VEL_MOV_MUITO_LENTO : VEL_MOV_NORMAL,
  };
}

/**
 * Sorteia uma direção aleatória (0..2π) para fuga de um aldeão atacado por um inimigo,
 * retornando o ponto virtual de origem oposto para guiar `moverEmFuga` em qualquer direção.
 */
export function sortearPontoFugaAleatorio(
  x: number,
  z: number,
  distanciaRef = 14,
  rng: () => number = Math.random,
): { origemX: number; origemZ: number; anguloRad: number } {
  const anguloRad = rng() * Math.PI * 2;
  const dist = Math.max(1, distanciaRef);
  return {
    origemX: x - Math.cos(anguloRad) * dist,
    origemZ: z - Math.sin(anguloRad) * dist,
    anguloRad,
  };
}
