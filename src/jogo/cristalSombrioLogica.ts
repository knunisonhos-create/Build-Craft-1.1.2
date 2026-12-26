/**
 * Regras puras do Cristal Sombrio e da corrupção que ele aplica em monstros e animais próximos.
 * Sem dependência de Three.js para permitir testes unitários diretos.
 */

export const RAIO_AURA_CRISTAL_SOMBRIO = 12;
export const MULTIPLICADOR_ESCALA_CORROMPIDO = 2;
export const MULTIPLICADOR_DANO_CORROMPIDO = 2;
/** Dano base mínimo para animais passivos corrompidos (como galinha/coelho/ovelha/vaca). */
export const DANO_BASE_MINIMO_CORROMPIDO = 6;

export interface PosicaoCristalSombrio {
  x: number;
  y?: number;
  z: number;
  raio?: number;
}

/** Verifica se um ponto está dentro do raio de aura de qualquer Cristal Sombrio ativo. */
export function pontoDentroAuraCristalSombrio(
  x: number,
  z: number,
  cristais: ReadonlyArray<PosicaoCristalSombrio>,
  raioAura = RAIO_AURA_CRISTAL_SOMBRIO,
): boolean {
  const raioSq = raioAura * raioAura;
  for (let i = 0; i < cristais.length; i++) {
    const c = cristais[i];
    const dx = x - c.x;
    const dz = z - c.z;
    if (dx * dx + dz * dz <= raioSq) return true;
  }
  return false;
}

/** Apenas monstros hostis e animais selvagens/passivos são corrompidos (nunca aldeões ou guardas). */
export function entidadeElegivelCorrupcaoCristal(
  comportamento: 'passivo' | 'hostil' | 'aldeao' | 'guarda',
  ehAldeia: boolean,
): boolean {
  if (comportamento === 'aldeao' || comportamento === 'guarda') return false;
  if (ehAldeia) return false;
  return comportamento === 'passivo' || comportamento === 'hostil';
}

/** Calcula o dano efetivo considerando o dobro de dano causado por criaturas corrompidas. */
export function calcularDanoCorrompido(danoBase: number, corrompido: boolean): number {
  if (!corrompido) return danoBase;
  const base = Math.max(DANO_BASE_MINIMO_CORROMPIDO, danoBase);
  return base * MULTIPLICADOR_DANO_CORROMPIDO;
}

/** Calcula a escala visual/física da criatura (dobro do tamanho quando corrompida). */
export function calcularEscalaCorrompida(escalaBase: number, corrompido: boolean): number {
  return corrompido ? escalaBase * MULTIPLICADOR_ESCALA_CORROMPIDO : escalaBase;
}
