/**
 * Fonte única de verdade para buffs e efeitos da Culinária Nova e do Barril de Fermentação.
 * Projetado para rodar no timer consolidado de 500ms já existente em App.tsx (sem novos intervalos).
 */
import type { TipoItemId } from './inventarioLogica';

export interface EstadoBuffsCulinaria {
  fomeLentaSeg: number;
  regenVidaSeg: number;
  protegeFrioSeg: number;
  protegeCalorSeg: number;
  cargaBonusKg: number;
  cargaBonusSeg: number;
  danoBonus: number;
  danoBonusSeg: number;
  velExtraSeg: number;
  descontoAtaqueSeg: number;
  protecaoBonus: number;
  protecaoBonusSeg: number;
  pescaBonusSeg: number;
  energiaInfinitaSeg: number;
  luzPropriaSeg: number;
  visaoOcultaSeg: number;
  furtividadeSeg: number;
  danoDobroSeg: number;
  descontoConstrucaoSeg: number;
  minerioExtraSeg: number;
  descontoDurabSeg: number;
  sorteRaroSeg: number;
  visaoNoturnaSeg: number;
  energiaMaxBonusSeg: number;
}

export const ESTADO_CULINARIA_INICIAL: EstadoBuffsCulinaria = {
  fomeLentaSeg: 0,
  regenVidaSeg: 0,
  protegeFrioSeg: 0,
  protegeCalorSeg: 0,
  cargaBonusKg: 0,
  cargaBonusSeg: 0,
  danoBonus: 0,
  danoBonusSeg: 0,
  velExtraSeg: 0,
  descontoAtaqueSeg: 0,
  protecaoBonus: 0,
  protecaoBonusSeg: 0,
  pescaBonusSeg: 0,
  energiaInfinitaSeg: 0,
  luzPropriaSeg: 0,
  visaoOcultaSeg: 0,
  furtividadeSeg: 0,
  danoDobroSeg: 0,
  descontoConstrucaoSeg: 0,
  minerioExtraSeg: 0,
  descontoDurabSeg: 0,
  sorteRaroSeg: 0,
  visaoNoturnaSeg: 0,
  energiaMaxBonusSeg: 0,
};

export function haTimersCulinariaAtivos(e: EstadoBuffsCulinaria): boolean {
  return (
    e.fomeLentaSeg > 0 ||
    e.regenVidaSeg > 0 ||
    e.protegeFrioSeg > 0 ||
    e.protegeCalorSeg > 0 ||
    e.cargaBonusSeg > 0 ||
    e.danoBonusSeg > 0 ||
    e.velExtraSeg > 0 ||
    e.descontoAtaqueSeg > 0 ||
    e.protecaoBonusSeg > 0 ||
    e.pescaBonusSeg > 0 ||
    e.energiaInfinitaSeg > 0 ||
    e.luzPropriaSeg > 0 ||
    e.visaoOcultaSeg > 0 ||
    e.furtividadeSeg > 0 ||
    e.danoDobroSeg > 0 ||
    e.descontoConstrucaoSeg > 0 ||
    e.minerioExtraSeg > 0 ||
    e.descontoDurabSeg > 0 ||
    e.sorteRaroSeg > 0 ||
    e.visaoNoturnaSeg > 0 ||
    e.energiaMaxBonusSeg > 0
  );
}

/**
 * Avança todos os timers de culinária.
 * Retorna `exaurirEnergia = true` no exato tick em que o Elixir do Fragmento (2× dano) termina.
 */
export function avancarEstadoCulinaria(
  e: EstadoBuffsCulinaria,
  dtSeg: number,
): { estado: EstadoBuffsCulinaria; exaurirEnergia: boolean } {
  if (dtSeg <= 0 || !haTimersCulinariaAtivos(e)) {
    return { estado: e, exaurirEnergia: false };
  }
  const dec = (v: number) => (v > 0 ? Math.max(0, v - dtSeg) : 0);
  const proxCargaSeg = dec(e.cargaBonusSeg);
  const proxDanoSeg = dec(e.danoBonusSeg);
  const proxProtSeg = dec(e.protecaoBonusSeg);
  const proxDanoDobro = dec(e.danoDobroSeg);
  const exaurirEnergia = e.danoDobroSeg > 0 && proxDanoDobro === 0;
  return {
    estado: {
      fomeLentaSeg: dec(e.fomeLentaSeg),
      regenVidaSeg: dec(e.regenVidaSeg),
      protegeFrioSeg: dec(e.protegeFrioSeg),
      protegeCalorSeg: dec(e.protegeCalorSeg),
      cargaBonusKg: proxCargaSeg > 0 ? e.cargaBonusKg : 0,
      cargaBonusSeg: proxCargaSeg,
      danoBonus: proxDanoSeg > 0 ? e.danoBonus : 0,
      danoBonusSeg: proxDanoSeg,
      velExtraSeg: dec(e.velExtraSeg),
      descontoAtaqueSeg: dec(e.descontoAtaqueSeg),
      protecaoBonus: proxProtSeg > 0 ? e.protecaoBonus : 0,
      protecaoBonusSeg: proxProtSeg,
      pescaBonusSeg: dec(e.pescaBonusSeg),
      energiaInfinitaSeg: dec(e.energiaInfinitaSeg),
      luzPropriaSeg: dec(e.luzPropriaSeg),
      visaoOcultaSeg: dec(e.visaoOcultaSeg),
      furtividadeSeg: dec(e.furtividadeSeg),
      danoDobroSeg: proxDanoDobro,
      descontoConstrucaoSeg: dec(e.descontoConstrucaoSeg),
      minerioExtraSeg: dec(e.minerioExtraSeg),
      descontoDurabSeg: dec(e.descontoDurabSeg),
      sorteRaroSeg: dec(e.sorteRaroSeg),
      visaoNoturnaSeg: dec(e.visaoNoturnaSeg),
      energiaMaxBonusSeg: dec(e.energiaMaxBonusSeg),
    },
    exaurirEnergia,
  };
}

export interface ResultadoAplicarBuffCulinario {
  estado: EstadoBuffsCulinaria;
  ativarGeleiaEnergiaSeg?: number;
  ativarSopaTrabalhoSeg?: number;
  ativarMinhocaPescaSeg?: number;
  danoDireto?: number;
  purificarCorrupcao?: boolean;
  aviso?: string;
}

/** Aplica o buff especial correspondente ao consumir qualquer item da Culinária Nova. */
export function aplicarBuffCulinario(
  atual: EstadoBuffsCulinaria,
  itemId: TipoItemId,
): ResultadoAplicarBuffCulinario {
  switch (itemId) {
    case 'ensopado_viajante':
      return {
        estado: { ...atual, fomeLentaSeg: 600 },
        aviso: 'Ensopado do Viajante: fome cai 30% mais devagar por 10:00.',
      };
    case 'caldo_ossos':
      return {
        estado: { ...atual, regenVidaSeg: Math.max(atual.regenVidaSeg, 240) },
        aviso: 'Caldo de Ossos: regenera +1 de vida a cada 10s por 4:00.',
      };
    case 'peixe_folha_hortela':
      return {
        estado: atual,
        ativarGeleiaEnergiaSeg: 60,
        aviso: 'Peixe na Folha com Hortelã: 2× regeneração de energia por 1:00.',
      };
    case 'cha_amora_azul':
      return {
        estado: { ...atual, protegeFrioSeg: Math.max(atual.protegeFrioSeg, 420) },
        aviso: 'Chá Quente de Amora Azul: proteção contra o frio por 7:00.',
      };
    case 'pao_nozes':
      return {
        estado: atual,
        aviso: 'Pão de Nozes: alimento nutritivo (+25 energia, +4 vida).',
      };
    case 'espetinho_cacador':
      return {
        estado: {
          ...atual,
          danoBonus: Math.max(atual.danoBonus, 2),
          danoBonusSeg: Math.max(atual.danoBonusSeg, 180),
        },
        aviso: 'Espetinho do Caçador: +2 de dano por 3:00.',
      };
    case 'omelete_explorador':
      return {
        estado: { ...atual, velExtraSeg: Math.max(atual.velExtraSeg, 180) },
        aviso: 'Omelete do Explorador: +15% velocidade ao andar por 3:00.',
      };
    case 'arroz_coco':
      return {
        estado: { ...atual, descontoAtaqueSeg: 360 },
        aviso: 'Arroz no Coco: -30% energia ao atacar por 6:00.',
      };
    case 'feijoada_javali':
      return {
        estado: {
          ...atual,
          protecaoBonus: Math.max(atual.protecaoBonus, 5),
          protecaoBonusSeg: 480,
        },
        aviso: 'Feijoada de Javali: +5 de proteção por 8:00.',
      };
    case 'nectar_pescador':
      return {
        estado: { ...atual, pescaBonusSeg: 240 },
        ativarMinhocaPescaSeg: 240,
        aviso: 'Néctar do Pescador: chance inicial de pesca em 25% por 4:00.',
      };
    case 'geleia_dourada':
      return {
        estado: { ...atual, energiaInfinitaSeg: 45 },
        aviso: 'Geleia Dourada: energia infinita por 45s!',
      };
    case 'sopa_lumina':
      return {
        estado: { ...atual, luzPropriaSeg: 420 },
        aviso: 'Sopa Lumina: seu personagem emite luz por 7:00.',
      };
    case 'cha_lua':
      return {
        estado: { ...atual, visaoOcultaSeg: 300 },
        aviso: 'Chá da Lua: revela segredos e rastros ocultos por 5:00.',
      };
    case 'torta_veu_sombrio':
      return {
        estado: { ...atual, furtividadeSeg: 120 },
        danoDireto: 5,
        aviso: 'Torta do Véu Sombrio: monstros demoram a notar você por 2:00 (-5 vida).',
      };
    case 'elixir_fragmento':
      return {
        estado: { ...atual, danoDobroSeg: 90 },
        danoDireto: 10,
        aviso: 'Elixir do Fragmento: 2× dano por 1:30! (-10 vida; energia zera ao acabar).',
      };
    case 'antidoto_amora_branca':
      return {
        estado: atual,
        purificarCorrupcao: true,
        aviso: 'Antídoto de Amora Branca: corrupção e veneno removidos!',
      };
    case 'vitamina_construtor':
      return {
        estado: { ...atual, descontoConstrucaoSeg: 420 },
        ativarSopaTrabalhoSeg: 420,
        aviso: 'Vitamina do Construtor: -50% energia ao construir e cortar madeira por 7:00.',
      };
    case 'pure_abobora':
      return {
        estado: atual,
        aviso: 'Purê de Abóbora: refeição cremosa (-65 fome, +30 energia, +12 vida).',
      };
    case 'salada_minerador':
      return {
        estado: { ...atual, minerioExtraSeg: 360 },
        aviso: 'Salada do Minerador: 20% de chance de minério extra por 6:00.',
      };
    case 'torta_maca_noz':
      return {
        estado: { ...atual, descontoDurabSeg: 300 },
        aviso: 'Torta de Maçã e Noz: ferramentas gastam 25% menos durabilidade por 5:00.',
      };
    case 'vinho_amora':
      return {
        estado: {
          ...atual,
          protecaoBonus: Math.max(atual.protecaoBonus, 2),
          protecaoBonusSeg: Math.max(atual.protecaoBonusSeg, 240),
        },
        aviso: 'Vinho de Amora: +2 de proteção por 4:00.',
      };
    case 'vinho_amora_azul':
      return {
        estado: { ...atual, protegeFrioSeg: Math.max(atual.protegeFrioSeg, 480) },
        aviso: 'Vinho de Amora Azul: proteção contra o frio por 8:00.',
      };
    case 'vinho_dourado':
      return {
        estado: { ...atual, sorteRaroSeg: 480 },
        aviso: 'Vinho Dourado: 20% de chance de item raro na coleta por 8:00.',
      };
    case 'vinho_sombrio':
      return {
        estado: { ...atual, danoBonus: Math.max(atual.danoBonus, 6), danoBonusSeg: Math.max(atual.danoBonusSeg, 240) },
        danoDireto: 6,
        aviso: 'Vinho Sombrio: +6 de dano por 4:00 (-6 vida).',
      };
    case 'vinho_lua':
      return {
        estado: { ...atual, visaoNoturnaSeg: 480 },
        aviso: 'Vinho da Lua: visão noturna aprimorada por 8:00.',
      };
    case 'hidromel':
      return {
        estado: atual,
        ativarGeleiaEnergiaSeg: 120,
        aviso: 'Hidromel: 2× regeneração de energia por 2:00.',
      };
    case 'sidra_maca':
      return {
        estado: { ...atual, velExtraSeg: Math.max(atual.velExtraSeg, 180) },
        aviso: 'Sidra de Maçã: +15% velocidade ao andar por 3:00.',
      };
    case 'suco_coco_banana':
      return {
        estado: { ...atual, descontoConstrucaoSeg: Math.max(atual.descontoConstrucaoSeg, 300) },
        ativarSopaTrabalhoSeg: 300,
        aviso: 'Suco de Coco e Banana: -30% energia ao correr e coletar por 5:00.',
      };
    case 'refresco_cacto_hortela':
      return {
        estado: { ...atual, protegeCalorSeg: 600 },
        aviso: 'Refresco de Cacto com Hortelã: proteção contra o calor por 10:00.',
      };
    case 'compota_maca':
      return {
        estado: { ...atual, regenVidaSeg: Math.max(atual.regenVidaSeg, 240) },
        aviso: 'Compota de Maçã: regenera +1 de vida a cada 10s por 4:00.',
      };
    case 'torta_tres_amoras':
      return {
        estado: { ...atual, energiaMaxBonusSeg: 360 },
        aviso: 'Torta de Três Amoras: +10 de energia máxima por 6:00.',
      };
    case 'cogumelo_luminoso':
      return {
        estado: atual,
        danoDireto: 3,
        aviso: 'Cogumelo luminoso cru: -3 de vida! Cozinhe na Bancada Culinária.',
      };
    case 'tocha_banha':
      return {
        estado: { ...atual, luzPropriaSeg: Math.max(atual.luzPropriaSeg, 600) },
        aviso: 'Tocha de Banha acesa: luz forte por 10:00.',
      };
    case 'perfume_deserto':
      return {
        estado: { ...atual, protegeCalorSeg: Math.max(atual.protegeCalorSeg, 480) },
        aviso: 'Perfume do Deserto: proteção contra o calor por 8:00.',
      };
    default:
      return { estado: atual };
  }
}

export function obterMultiplicadorFomeCulinaria(e: EstadoBuffsCulinaria): number {
  return e.fomeLentaSeg > 0 ? 0.7 : 1;
}

export function obterMultiplicadorVelocidadeCulinaria(e: EstadoBuffsCulinaria): number {
  return e.velExtraSeg > 0 ? 1.15 : 1;
}

export function obterBonusEnergiaMaxCulinaria(e: EstadoBuffsCulinaria): number {
  return e.energiaMaxBonusSeg > 0 ? 10 : 0;
}

export function obterBonusCargaKgCulinaria(e: EstadoBuffsCulinaria): number {
  return e.cargaBonusSeg > 0 ? e.cargaBonusKg : 0;
}

export function obterBonusDanoCulinaria(e: EstadoBuffsCulinaria): number {
  return e.danoBonusSeg > 0 ? e.danoBonus : 0;
}

export function obterBonusProtecaoCulinaria(e: EstadoBuffsCulinaria): number {
  return e.protecaoBonusSeg > 0 ? e.protecaoBonus : 0;
}
