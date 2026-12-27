import type { TipoEstacaoPosicionavel } from './inventarioLogica';

export type ZonaExclusaoConstrucao =
  | {
      id?: string;
      tipo: 'caixa';
      minX: number;
      maxX: number;
      minZ: number;
      maxZ: number;
    }
  | {
      id?: string;
      tipo: 'circulo';
      x: number;
      z: number;
      raio: number;
      raioSq: number;
      minX: number;
      maxX: number;
      minZ: number;
      maxZ: number;
    }
  | {
      id?: string;
      tipo: 'caixa_rotacionada';
      x: number;
      z: number;
      meiaLarg: number;
      meiaProf: number;
      cosYaw: number;
      sinYaw: number;
      minX: number;
      maxX: number;
      minZ: number;
      maxZ: number;
    };

export function criarZonaCaixa(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  id?: string,
): ZonaExclusaoConstrucao {
  return {
    ...(id ? { id } : {}),
    tipo: 'caixa',
    minX: Math.min(minX, maxX),
    maxX: Math.max(minX, maxX),
    minZ: Math.min(minZ, maxZ),
    maxZ: Math.max(minZ, maxZ),
  };
}

export function criarZonaCirculo(
  x: number,
  z: number,
  raio: number,
  id?: string,
): ZonaExclusaoConstrucao {
  const r = Math.max(0.05, raio);
  return {
    ...(id ? { id } : {}),
    tipo: 'circulo',
    x,
    z,
    raio: r,
    raioSq: r * r,
    minX: x - r,
    maxX: x + r,
    minZ: z - r,
    maxZ: z + r,
  };
}

export function criarZonaCaixaRotacionada(
  x: number,
  z: number,
  meiaLarg: number,
  meiaProf: number,
  yaw: number,
  id?: string,
): ZonaExclusaoConstrucao {
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const absCos = Math.abs(cosYaw);
  const absSin = Math.abs(sinYaw);
  const extX = meiaLarg * absCos + meiaProf * absSin;
  const extZ = meiaLarg * absSin + meiaProf * absCos;
  return {
    ...(id ? { id } : {}),
    tipo: 'caixa_rotacionada',
    x,
    z,
    meiaLarg,
    meiaProf,
    cosYaw,
    sinYaw,
    minX: x - extX,
    maxX: x + extX,
    minZ: z - extZ,
    maxZ: z + extZ,
  };
}

/**
 * Gera zonas retangulares limpas cobrindo os tiles (1×1) ocupados pelos blocos de construção.
 * Quando todos os blocos pertencem a uma linha reta (caso padrão de parede/plano/escada),
 * colapsa em uma única AABB exata; caso contrário gera uma AABB por tile único.
 */
export function criarZonasBlocosConstrucao(
  blocos: ReadonlyArray<{ sx: number; sz: number }>,
  margem = 0.06,
  idPrefixo?: string,
): ZonaExclusaoConstrucao[] {
  if (blocos.length === 0) return [];
  const xsUnicos = new Set<number>();
  const zsUnicos = new Set<number>();
  const paresUnicos = new Map<string, { sx: number; sz: number }>();

  let minSx = Infinity;
  let maxSx = -Infinity;
  let minSz = Infinity;
  let maxSz = -Infinity;

  for (let i = 0; i < blocos.length; i++) {
    const b = blocos[i];
    xsUnicos.add(b.sx);
    zsUnicos.add(b.sz);
    if (b.sx < minSx) minSx = b.sx;
    if (b.sx > maxSx) maxSx = b.sx;
    if (b.sz < minSz) minSz = b.sz;
    if (b.sz > maxSz) maxSz = b.sz;
    const key = `${b.sx},${b.sz}`;
    if (!paresUnicos.has(key)) {
      paresUnicos.set(key, { sx: b.sx, sz: b.sz });
    }
  }

  const semi = 0.5 + margem;
  // Linha reta contígua no eixo X ou Z (ex.: paredes, pisos e rampas/escadas em linha)
  const ehLinhaReta =
    xsUnicos.size === 1 ||
    zsUnicos.size === 1 ||
    paresUnicos.size === Math.round((maxSx - minSx + 1) * (maxSz - minSz + 1));

  if (ehLinhaReta) {
    return [
      criarZonaCaixa(
        minSx - semi,
        maxSx + semi,
        minSz - semi,
        maxSz + semi,
        idPrefixo,
      ),
    ];
  }

  const out: ZonaExclusaoConstrucao[] = [];
  let idx = 0;
  for (const p of paresUnicos.values()) {
    out.push(
      criarZonaCaixa(
        p.sx - semi,
        p.sx + semi,
        p.sz - semi,
        p.sz + semi,
        idPrefixo ? `${idPrefixo}:${idx++}` : undefined,
      ),
    );
  }
  return out;
}

/**
 * Cria a zona exata de exclusão de solo para qualquer estação posicionável
 * (forno, forjas, bancadas e saco de dormir).
 */
export function criarZonaEstacaoConstrucao(
  tipo: TipoEstacaoPosicionavel,
  id: string,
  x: number,
  z: number,
  yaw: number,
): ZonaExclusaoConstrucao {
  switch (tipo) {
    case 'saco_dormir':
      return criarZonaCaixaRotacionada(x, z, 0.62, 1.08, yaw, `estacao:saco_dormir:${id}`);
    case 'forno_tijolos':
      return criarZonaCirculo(x, z, 0.96, `forno:${id}`);
    case 'forja_cobre':
      return criarZonaCirculo(x, z, 1.25, `forja:${id}`);
    case 'forja_ferro':
      return criarZonaCirculo(x, z, 1.42, `forja:${id}`);
    case 'mesa_artesanato':
      return criarZonaCaixaRotacionada(x, z, 0.92, 0.6, yaw, `forja:${id}`);
    case 'mesa_encantamento':
      return criarZonaCaixaRotacionada(x, z, 0.9, 0.62, yaw, `forja:${id}`);
    case 'bancada_culinaria':
      return criarZonaCaixaRotacionada(x, z, 0.96, 0.6, yaw, `forja:${id}`);
    case 'forno_tijolos_profissional':
      return criarZonaCaixaRotacionada(x, z, 1.18, 0.95, yaw, `forja:${id}`);
    case 'fogueira':
      return criarZonaCirculo(x, z, 0.95, `estacao:fogueira:${id}`);
    case 'bau_madeira':
      return criarZonaCaixaRotacionada(x, z, 0.62, 0.48, yaw, `estacao:bau_madeira:${id}`);
    case 'casa_pequena_madeira':
      return criarZonaCirculo(x, z, 2.75, `estacao:casa_pequena_madeira:${id}`);
    case 'tenda_grande':
      return criarZonaCaixaRotacionada(x, z, 1.55, 1.85, yaw, `estacao:tenda_grande:${id}`);
    case 'gaiola_grande':
      return criarZonaCirculo(x, z, 1.6, `estacao:gaiola_grande:${id}`);
    case 'barril_fermentacao':
      return criarZonaCirculo(x, z, 0.65, `forja:${id}`);
    case 'bancada_alquimia':
      return criarZonaCaixaRotacionada(x, z, 0.9, 0.58, yaw, `forja:${id}`);
    case 'bancada_magia':
      return criarZonaCaixaRotacionada(x, z, 0.92, 0.62, yaw, `forja:${id}`);
    case 'coletor_agua':
      return criarZonaCirculo(x, z, 0.72, `forja:${id}`);
    case 'colmeia':
      return criarZonaCaixaRotacionada(x, z, 0.62, 0.58, yaw, `forja:${id}`);
    case 'galinheiro':
      return criarZonaCaixaRotacionada(x, z, 1.1, 0.92, yaw, `forja:${id}`);
    case 'cerca_espinhos':
      return criarZonaCaixaRotacionada(x, z, 1.25, 0.35, yaw, `forja:${id}`);
    case 'torre_vigia':
      return criarZonaCaixaRotacionada(x, z, 1.18, 1.18, yaw, `forja:${id}`);
    case 'braseiro':
      return criarZonaCirculo(x, z, 0.65, `forja:${id}`);
    case 'altar_lunar':
      return criarZonaCirculo(x, z, 0.98, `forja:${id}`);
    case 'mesa_cartografia':
      return criarZonaCaixaRotacionada(x, z, 0.92, 0.62, yaw, `forja:${id}`);
    case 'caixa_fria':
      return criarZonaCaixaRotacionada(x, z, 0.7, 0.56, yaw, `forja:${id}`);
    case 'totem_ossos':
      return criarZonaCirculo(x, z, 0.58, `forja:${id}`);
    case 'cama_peles':
      return criarZonaCaixaRotacionada(x, z, 0.72, 1.15, yaw, `forja:${id}`);
    case 'armadilha_pegajosa':
      return criarZonaCirculo(x, z, 0.78, `forja:${id}`);
  }
}

export function pontoEmZonaConstrucao(
  zona: ZonaExclusaoConstrucao,
  x: number,
  z: number,
): boolean {
  if (x < zona.minX || x > zona.maxX || z < zona.minZ || z > zona.maxZ) {
    return false;
  }
  if (zona.tipo === 'caixa') return true;
  if (zona.tipo === 'circulo') {
    const dx = x - zona.x;
    const dz = z - zona.z;
    return dx * dx + dz * dz <= zona.raioSq;
  }
  const dx = x - zona.x;
  const dz = z - zona.z;
  const lx = dx * zona.cosYaw - dz * zona.sinYaw;
  const lz = dx * zona.sinYaw + dz * zona.cosYaw;
  return Math.abs(lx) <= zona.meiaLarg && Math.abs(lz) <= zona.meiaProf;
}

export function pontoEmZonasConstrucao(
  zonas: readonly ZonaExclusaoConstrucao[],
  x: number,
  z: number,
): boolean {
  for (let i = 0; i < zonas.length; i++) {
    if (pontoEmZonaConstrucao(zonas[i], x, z)) return true;
  }
  return false;
}

export function adicionarOuSubstituirZonas(
  lista: ZonaExclusaoConstrucao[],
  novas: readonly ZonaExclusaoConstrucao[],
): void {
  for (let i = 0; i < novas.length; i++) {
    const nova = novas[i];
    if (nova.id) {
      for (let j = lista.length - 1; j >= 0; j--) {
        if (lista[j].id === nova.id) lista.splice(j, 1);
      }
    }
    lista.push(nova);
  }
}

export function removerZonaPorId(
  lista: ZonaExclusaoConstrucao[],
  id: string,
): boolean {
  let removeu = false;
  for (let i = lista.length - 1; i >= 0; i--) {
    if (lista[i].id === id) {
      lista.splice(i, 1);
      removeu = true;
    }
  }
  return removeu;
}
