/**
 * Gerenciamento dos 3 slots de save e do registro permanente de biomas explorados/desbloqueados.
 *
 * Regras:
 * - O jogo possui exatamente 3 slots de save (`0`, `1`, `2`).
 * - Apenas o bioma `planicie` começa liberado.
 * - O jogo analisa todos os 3 slots + o registro permanente global para determinar quais
 *   biomas já foram explorados e estão liberados para novos saves.
 * - Ao criar um novo save por cima de um slot ocupado, os biomas explorados do save antigo
 *   são coletados e mesclados no registro permanente antes da sobrescrita — nenhum bioma
 *   desbloqueado é perdido.
 */

export const TOTAL_SLOTS_SAVE = 3;
export type IndiceSlotSave = 0 | 1 | 2;

export const CHAVE_SAVE_LEGADO = 'build_craft_save_v1';
export const CHAVE_SAVE_SLOT_PREFIX = 'build_craft_save_slot_v2_';
export const CHAVE_BIOMAS_DESBLOQUEADOS = 'build_craft_biomas_desbloqueados_v1';
export const BIOMA_INICIAL_LIBERADO = 'planicie';

export interface DadosSaveBiomaMinimo {
  biomaId?: string;
  biomasExplorados?: string[];
}

export interface StorageLike {
  getItem(chave: string): string | null;
  setItem(chave: string, valor: string): void;
  removeItem?(chave: string): void;
}

function obterStoragePadrao(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function obterChaveSlot(slotIdx: IndiceSlotSave): string {
  return `${CHAVE_SAVE_SLOT_PREFIX}${slotIdx}`;
}

export function validarIndiceSlot(valor: number): IndiceSlotSave {
  if (valor === 1) return 1;
  if (valor === 2) return 2;
  return 0;
}

/** Adiciona um bioma à lista de explorados sem duplicar. */
export function adicionarBiomaExplorado(
  lista: readonly string[] | undefined,
  biomaId: string | null | undefined,
): string[] {
  const conjunto = new Set<string>();
  if (Array.isArray(lista)) {
    for (const id of lista) {
      if (typeof id === 'string' && id.trim().length > 0) {
        conjunto.add(id.trim());
      }
    }
  }
  if (typeof biomaId === 'string' && biomaId.trim().length > 0) {
    conjunto.add(biomaId.trim());
  }
  return Array.from(conjunto);
}

/** Extrai todos os IDs de biomas conhecidos a partir de um único save. */
export function coletarBiomasDeSave(save: DadosSaveBiomaMinimo | null | undefined): string[] {
  if (!save) return [];
  const out = adicionarBiomaExplorado(save.biomasExplorados, save.biomaId);
  return out;
}

/** Lê a lista bruta persistida no registro global de biomas desbloqueados. */
export function lerRegistroBiomasDesbloqueados(
  storage: StorageLike | null = obterStoragePadrao(),
): string[] {
  const conjunto = new Set<string>([BIOMA_INICIAL_LIBERADO]);
  if (!storage) return Array.from(conjunto);
  try {
    const raw = storage.getItem(CHAVE_BIOMAS_DESBLOQUEADOS);
    if (!raw) return Array.from(conjunto);
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (typeof item === 'string' && item.trim().length > 0) {
          conjunto.add(item.trim());
        }
      }
    }
  } catch {
    // ignora JSON inválido
  }
  return Array.from(conjunto);
}

/**
 * Une novos biomas ao registro permanente global e grava no storage.
 * Nunca remove biomas já desbloqueados.
 */
export function registrarBiomasDesbloqueados(
  novosIds: readonly string[],
  storage: StorageLike | null = obterStoragePadrao(),
): Set<string> {
  const conjunto = new Set<string>(lerRegistroBiomasDesbloqueados(storage));
  let mudou = false;
  for (const id of novosIds) {
    if (typeof id === 'string' && id.trim().length > 0) {
      const limpo = id.trim();
      if (!conjunto.has(limpo)) {
        conjunto.add(limpo);
        mudou = true;
      }
    }
  }
  if (storage && (mudou || storage.getItem(CHAVE_BIOMAS_DESBLOQUEADOS) === null)) {
    try {
      storage.setItem(CHAVE_BIOMAS_DESBLOQUEADOS, JSON.stringify(Array.from(conjunto)));
    } catch {
      // ignora limite de storage
    }
  }
  return conjunto;
}

/**
 * Analisa todos os 3 saves + o registro permanente global e garante que todos
 * os biomas encontrados estejam salvos e liberados (sempre inclui `planicie`).
 */
export function analisarBiomasDesbloqueadosDosSaves(
  saves: ReadonlyArray<DadosSaveBiomaMinimo | null | undefined>,
  storage: StorageLike | null = obterStoragePadrao(),
): Set<string> {
  const coletados: string[] = [BIOMA_INICIAL_LIBERADO];
  for (const save of saves) {
    const ids = coletarBiomasDeSave(save);
    for (const id of ids) {
      coletados.push(id);
    }
  }
  return registrarBiomasDesbloqueados(coletados, storage);
}

/**
 * Antes de sobrescrever um slot com um novo jogo, coleta e preserva todos os biomas
 * explorados pelo save antigo no registro permanente global.
 */
export function preservarBiomasAntesDeSobrescrever(
  saveAntigo: DadosSaveBiomaMinimo | null | undefined,
  storage: StorageLike | null = obterStoragePadrao(),
): Set<string> {
  const coletados = coletarBiomasDeSave(saveAntigo);
  return registrarBiomasDesbloqueados(coletados, storage);
}

/**
 * Migra o save legado único (`build_craft_save_v1`) para o Slot 1 (`0`) caso o slot 0
 * esteja vazio, preservando também os biomas explorados no registro permanente.
 */
export function migrarSaveLegadoParaSlot0(
  storage: StorageLike | null = obterStoragePadrao(),
): void {
  if (!storage) return;
  try {
    const chave0 = obterChaveSlot(0);
    const jaTemSlot0 = storage.getItem(chave0);
    const legado = storage.getItem(CHAVE_SAVE_LEGADO);
    if (!legado) return;
    const parsed = JSON.parse(legado) as DadosSaveBiomaMinimo | null;
    if (parsed && typeof parsed === 'object') {
      registrarBiomasDesbloqueados(coletarBiomasDeSave(parsed), storage);
    }
    if (!jaTemSlot0) {
      storage.setItem(chave0, legado);
    }
  } catch {
    // ignora falha de migração
  }
}

export function ehBiomaDesbloqueado(
  biomasDesbloqueados: ReadonlySet<string>,
  biomaId: string,
): boolean {
  if (biomaId === BIOMA_INICIAL_LIBERADO) return true;
  return biomasDesbloqueados.has(biomaId);
}

/** Formata o tempo real jogado em um save (segundos -> "Xh YYm", ex.: "0h 15m", "12h 04m"). */
export function formatarTempoJogado(segundos: number | undefined): string {
  const s = typeof segundos === 'number' && Number.isFinite(segundos) && segundos > 0
    ? Math.floor(segundos)
    : 0;
  const totalMin = Math.floor(s / 60);
  const horas = Math.floor(totalMin / 60);
  const minutos = totalMin % 60;
  return `${horas}h ${String(minutos).padStart(2, '0')}m`;
}

/** Maior intervalo aceito entre dois pulsos do cronômetro ativo (evita somar horas de aba oculta/suspensão). */
export const MAX_GAP_TEMPO_JOGADO_SEG = 5;

/**
 * Calcula quantos segundos reais ativos se passaram entre `ultimoTickMs` e `agoraMs`.
 * Retorna 0 se o salto for negativo, inválido ou maior que `maxGapSeg` (ex.: PC suspenso ou aba em segundo plano).
 */
export function calcularDeltaTempoJogadoSeg(
  ultimoTickMs: number | null,
  agoraMs: number,
  maxGapSeg: number = MAX_GAP_TEMPO_JOGADO_SEG,
): number {
  if (ultimoTickMs === null || !Number.isFinite(ultimoTickMs) || !Number.isFinite(agoraMs)) {
    return 0;
  }
  const deltaSeg = (agoraMs - ultimoTickMs) / 1000;
  if (!Number.isFinite(deltaSeg) || deltaSeg <= 0 || deltaSeg > maxGapSeg) {
    return 0;
  }
  return deltaSeg;
}
