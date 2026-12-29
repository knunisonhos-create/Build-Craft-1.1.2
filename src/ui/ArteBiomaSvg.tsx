/**
 * Ilustrações vetoriais em camadas exclusivas para biomas secundários sem JPG dedicado,
 * garantindo que todos os 25 biomas do menu tenham uma arte própria e nítida.
 */

interface TemaArteBioma {
  ceuTopo: string;
  ceuBase: string;
  sol: string;
  solX: number;
  solY: number;
  solR: number;
  montanhaLonge: string;
  montanhaPerto: string;
  solo: string;
  soloFrente: string;
  agua?: string;
  neblina?: string;
  detalhe:
    | 'costa'
    | 'bambu'
    | 'mangue'
    | 'tundra'
    | 'taiga_nevada'
    | 'estepe'
    | 'chapada'
    | 'canion'
    | 'salar'
    | 'oasis'
    | 'pradaria'
    | 'alpino'
    | 'dunas';
}

const TEMAS: Record<string, TemaArteBioma> = {
  costa_dunas: {
    ceuTopo: '#2c82c9',
    ceuBase: '#b8e8ff',
    sol: '#fff3b0',
    solX: 245,
    solY: 48,
    solR: 22,
    montanhaLonge: '#4ea3c8',
    montanhaPerto: '#1f8bb3',
    solo: '#ecd7a1',
    soloFrente: '#d4b572',
    agua: '#2aa6c7',
    detalhe: 'costa',
  },
  floresta_bambu: {
    ceuTopo: '#538e73',
    ceuBase: '#cde6c8',
    sol: '#f9f5d7',
    solX: 165,
    solY: 56,
    solR: 24,
    montanhaLonge: '#5b8a64',
    montanhaPerto: '#3d7047',
    solo: '#4d7c3f',
    soloFrente: '#355c2b',
    neblina: 'rgba(220,242,216,0.32)',
    detalhe: 'bambu',
  },
  manguezal: {
    ceuTopo: '#4c6d63',
    ceuBase: '#a9bfad',
    sol: '#e8e5c5',
    solX: 205,
    solY: 52,
    solR: 20,
    montanhaLonge: '#395547',
    montanhaPerto: '#2b4435',
    solo: '#4d4632',
    soloFrente: '#333b28',
    agua: '#2f5c4e',
    neblina: 'rgba(182,208,190,0.32)',
    detalhe: 'mangue',
  },
  tundra: {
    ceuTopo: '#4d6f8a',
    ceuBase: '#c6dce6',
    sol: '#eef6ff',
    solX: 78,
    solY: 48,
    solR: 18,
    montanhaLonge: '#7b94a3',
    montanhaPerto: '#627c85',
    solo: '#9cb0a8',
    soloFrente: '#7c8d86',
    detalhe: 'tundra',
  },
  floresta_nevada: {
    ceuTopo: '#3c6282',
    ceuBase: '#d4e9f5',
    sol: '#f3f9ff',
    solX: 240,
    solY: 44,
    solR: 19,
    montanhaLonge: '#7c9eb5',
    montanhaPerto: '#4d7375',
    solo: '#dcebf2',
    soloFrente: '#bdd5e3',
    detalhe: 'taiga_nevada',
  },
  estepe: {
    ceuTopo: '#4c7ea8',
    ceuBase: '#ebd9b2',
    sol: '#ffe79e',
    solX: 235,
    solY: 54,
    solR: 22,
    montanhaLonge: '#968f68',
    montanhaPerto: '#807950',
    solo: '#b5aa6b',
    soloFrente: '#8f844e',
    detalhe: 'estepe',
  },
  chapada: {
    ceuTopo: '#3e77a8',
    ceuBase: '#f4c68e',
    sol: '#ffe29c',
    solX: 228,
    solY: 48,
    solR: 24,
    montanhaLonge: '#a8693e',
    montanhaPerto: '#91552e',
    solo: '#c28b4e',
    soloFrente: '#966233',
    detalhe: 'chapada',
  },
  canion_vermelho: {
    ceuTopo: '#b54d38',
    ceuBase: '#f7c183',
    sol: '#fff0ad',
    solX: 162,
    solY: 64,
    solR: 26,
    montanhaLonge: '#a8472f',
    montanhaPerto: '#8a341f',
    solo: '#c96840',
    soloFrente: '#9c4526',
    detalhe: 'canion',
  },
  deserto_salgado: {
    ceuTopo: '#3d8bc2',
    ceuBase: '#e4f2f7',
    sol: '#fffbe6',
    solX: 160,
    solY: 42,
    solR: 20,
    montanhaLonge: '#a8b7bf',
    montanhaPerto: '#8c9ba3',
    solo: '#eaebe4',
    soloFrente: '#cfd1c8',
    agua: '#bfe2ed',
    detalhe: 'salar',
  },
  oasis_tropical: {
    ceuTopo: '#2998cf',
    ceuBase: '#b9f0d8',
    sol: '#fff0a3',
    solX: 250,
    solY: 42,
    solR: 22,
    montanhaLonge: '#d9b975',
    montanhaPerto: '#c7a45c',
    solo: '#4db87d',
    soloFrente: '#2c8f5c',
    agua: '#20b0a8',
    detalhe: 'oasis',
  },
  pradaria_florida: {
    ceuTopo: '#3d99d6',
    ceuBase: '#c6f0d2',
    sol: '#fff4b3',
    solX: 84,
    solY: 44,
    solR: 22,
    montanhaLonge: '#6da688',
    montanhaPerto: '#5d9e59',
    solo: '#8ac767',
    soloFrente: '#6aa84a',
    detalhe: 'pradaria',
  },
  pico_alpino: {
    ceuTopo: '#2e5178',
    ceuBase: '#c9dcf0',
    sol: '#fff9e6',
    solX: 245,
    solY: 40,
    solR: 18,
    montanhaLonge: '#6c7c94',
    montanhaPerto: '#4e5b70',
    solo: '#8a94a3',
    soloFrente: '#5c6678',
    detalhe: 'alpino',
  },
  dunas_deserto: {
    ceuTopo: '#d97a2b',
    ceuBase: '#fce09b',
    sol: '#fff5c2',
    solX: 162,
    solY: 66,
    solR: 28,
    montanhaLonge: '#dbab5a',
    montanhaPerto: '#c99342',
    solo: '#f0cc78',
    soloFrente: '#d1a149',
    detalhe: 'dunas',
  },
};

export function ArteBiomaSvg({
  biomaId,
  corDestaque,
}: {
  biomaId: string;
  corDestaque: string;
}) {
  const t: TemaArteBioma = TEMAS[biomaId] ?? {
    ceuTopo: '#284a66',
    ceuBase: '#9abbd1',
    sol: '#fff0bd',
    solX: 230,
    solY: 48,
    solR: 20,
    montanhaLonge: '#4a6b78',
    montanhaPerto: '#355059',
    solo: corDestaque,
    soloFrente: '#23333d',
    detalhe: 'estepe',
  };
  const gradId = `sky-${biomaId}`;

  return (
    <svg
      viewBox="0 0 320 240"
      className="h-full w-full object-cover"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={t.ceuTopo} />
          <stop offset="100%" stopColor={t.ceuBase} />
        </linearGradient>
      </defs>

      <rect width="320" height="240" fill={`url(#${gradId})`} />
      <circle cx={t.solX} cy={t.solY} r={t.solR * 1.65} fill={t.sol} opacity="0.22" />
      <circle cx={t.solX} cy={t.solY} r={t.solR} fill={t.sol} opacity="0.92" />

      {/* Nuvens suaves */}
      <ellipse cx="64" cy="46" rx="34" ry="8" fill="#ffffff" opacity="0.28" />
      <ellipse cx="92" cy="42" rx="22" ry="7" fill="#ffffff" opacity="0.25" />
      <ellipse cx="268" cy="70" rx="30" ry="7" fill="#ffffff" opacity="0.2" />

      {/* Horizonte específico por bioma */}
      {t.detalhe === 'chapada' || t.detalhe === 'canion' ? (
        <>
          <polygon points="0,155 24,155 44,104 128,104 146,148 186,148 206,96 296,96 320,155 320,240 0,240" fill={t.montanhaLonge} />
          <polygon points="0,175 18,175 34,128 98,128 118,172 195,172 222,120 320,120 320,240 0,240" fill={t.montanhaPerto} />
        </>
      ) : t.detalhe === 'alpino' ? (
        <>
          <polygon points="0,165 56,82 118,145 178,52 248,136 292,76 320,125 320,240 0,240" fill={t.montanhaLonge} />
          <polygon points="56,82 40,106 58,98 72,110" fill="#eef6ff" opacity="0.95" />
          <polygon points="178,52 154,90 176,78 192,94 202,84" fill="#eef6ff" opacity="0.95" />
          <polygon points="292,76 276,98 292,92 308,102" fill="#eef6ff" opacity="0.92" />
          <polygon points="0,180 78,126 154,166 238,118 320,164 320,240 0,240" fill={t.montanhaPerto} />
          <polygon points="238,118 220,136 238,130 256,140" fill="#dceaf7" opacity="0.9" />
        </>
      ) : t.detalhe === 'dunas' ? (
        <>
          <path d="M0,148 Q80,98 168,142 T320,124 L320,240 L0,240 Z" fill={t.montanhaLonge} />
          <path d="M0,174 Q92,118 198,164 T320,146 L320,240 L0,240 Z" fill={t.montanhaPerto} />
        </>
      ) : (
        <>
          <path d="M0,152 Q64,116 128,144 T256,132 T320,148 L320,240 L0,240 Z" fill={t.montanhaLonge} />
          <path d="M0,170 Q88,138 176,162 T320,148 L320,240 L0,240 Z" fill={t.montanhaPerto} />
        </>
      )}

      {/* Água / lago / mar */}
      {t.agua && (
        <>
          <rect x="0" y="156" width="320" height="36" fill={t.agua} />
          <line x1="28" y1="165" x2="108" y2="165" stroke="#ffffff" strokeWidth="1.5" opacity="0.35" />
          <line x1="184" y1="173" x2="278" y2="173" stroke="#ffffff" strokeWidth="1.5" opacity="0.32" />
        </>
      )}

      {/* Relevo principal */}
      {t.detalhe === 'dunas' ? (
        <>
          <path d="M0,188 Q108,146 210,192 T320,178 L320,240 L0,240 Z" fill={t.solo} />
          <path d="M0,206 Q116,178 232,208 T320,196 L320,240 L0,240 Z" fill={t.soloFrente} />
          <path d="M40,176 Q108,168 184,186" stroke="#fff2c4" strokeWidth="1.5" fill="none" opacity="0.45" />
        </>
      ) : (
        <>
          <path d="M0,182 Q100,164 210,184 T320,172 L320,240 L0,240 Z" fill={t.solo} />
          <path d="M0,206 Q112,190 230,210 T320,198 L320,240 L0,240 Z" fill={t.soloFrente} />
        </>
      )}

      {/* Elementos característicos */}
      {t.detalhe === 'costa' && (
        <g>
          {/* Coqueiros */}
          <path d="M58,194 Q52,150 68,118" stroke="#6e4b2a" strokeWidth="7" fill="none" strokeLinecap="round" />
          <path d="M68,118 Q44,104 28,118 M68,118 Q54,96 42,96 M68,118 Q84,96 102,108 M68,118 Q94,114 106,128" stroke="#2d8f4e" strokeWidth="6" fill="none" strokeLinecap="round" />
          <path d="M258,196 Q268,154 252,126" stroke="#6e4b2a" strokeWidth="6" fill="none" strokeLinecap="round" />
          <path d="M252,126 Q230,114 218,128 M252,126 Q244,104 232,104 M252,126 Q272,108 286,120 M252,126 Q274,126 286,138" stroke="#3aa15a" strokeWidth="5.5" fill="none" strokeLinecap="round" />
          {/* Espuma da onda */}
          <path d="M0,184 Q80,178 160,185 T320,180" stroke="#e9fbff" strokeWidth="3" fill="none" opacity="0.8" />
        </g>
      )}

      {t.detalhe === 'bambu' && (
        <g>
          {[28, 52, 76, 128, 212, 238, 266, 290].map((x, i) => (
            <g key={x}>
              <rect x={x} y={24 + (i % 3) * 18} width={i % 2 === 0 ? 8 : 6} height={200} fill={i % 2 === 0 ? '#5fa343' : '#73ba52'} rx="2" />
              {[60, 96, 132, 168].map((y) => (
                <line key={y} x1={x - 1} y1={y} x2={x + 9} y2={y} stroke="#2f5e24" strokeWidth="2" />
              ))}
              <ellipse cx={x + 12} cy={46 + (i % 3) * 16} rx="14" ry="4" fill="#3f8031" transform={`rotate(-18 ${x + 12} ${46 + (i % 3) * 16})`} />
              <ellipse cx={x - 8} cy={72 + (i % 2) * 20} rx="13" ry="4" fill="#4f993c" transform={`rotate(22 ${x - 8} ${72 + (i % 2) * 20})`} />
            </g>
          ))}
        </g>
      )}

      {t.detalhe === 'mangue' && (
        <g>
          {[70, 238].map((x) => (
            <g key={x}>
              <path d={`M${x},120 L${x},170 M${x},154 L${x - 24},196 M${x},150 L${x + 26},198 M${x},162 L${x - 10},202 M${x},160 L${x + 12},204`} stroke="#453624" strokeWidth="5.5" strokeLinecap="round" fill="none" />
              <ellipse cx={x} cy="112" rx="46" ry="26" fill="#2e5438" />
              <ellipse cx={x - 18} cy="108" rx="26" ry="18" fill="#3e6b46" />
              <path d={`M${x - 26},128 L${x - 26},154 M${x + 16},126 L${x + 16},156`} stroke="#75946a" strokeWidth="2" opacity="0.7" />
            </g>
          ))}
        </g>
      )}

      {t.detalhe === 'tundra' && (
        <g>
          <polygon points="36,196 62,172 90,196" fill="#637073" />
          <polygon points="222,202 252,176 284,202" fill="#596669" />
          <ellipse cx="148" cy="200" rx="28" ry="6" fill="#d9e8e6" opacity="0.75" />
          <ellipse cx="76" cy="212" rx="34" ry="7" fill="#c9d9d7" opacity="0.65" />
          <path d="M126,192 L126,178 M126,184 L118,178 M126,184 L134,179" stroke="#4d5e4c" strokeWidth="2.5" strokeLinecap="round" />
        </g>
      )}

      {t.detalhe === 'taiga_nevada' && (
        <g>
          {[42, 86, 134, 212, 256, 290].map((x, i) => {
            const h = 64 + (i % 3) * 16;
            const yBase = 196 + (i % 2) * 8;
            return (
              <g key={x}>
                <rect x={x - 3} y={yBase - 14} width="6" height="16" fill="#4f3929" />
                <polygon points={`${x},${yBase - h} ${x - 24},${yBase - 14} ${x + 24},${yBase - 14}`} fill="#2d574c" />
                <polygon points={`${x},${yBase - h} ${x - 16},${yBase - h + 28} ${x + 16},${yBase - h + 28}`} fill="#e8f4fa" opacity="0.92" />
              </g>
            );
          })}
        </g>
      )}

      {t.detalhe === 'estepe' && (
        <g>
          <path d="M68,196 L72,148 M72,168 L54,154 M72,162 L92,152" stroke="#5c472f" strokeWidth="4.5" strokeLinecap="round" fill="none" />
          {[32, 96, 142, 188, 224, 272].map((x, i) => (
            <path key={x} d={`M${x},208 L${x - 4},190 M${x},208 L${x + 2},186 M${x},208 L${x + 7},192`} stroke={i % 2 === 0 ? '#786e3b' : '#c9bc6b'} strokeWidth="2" strokeLinecap="round" />
          ))}
        </g>
      )}

      {t.detalhe === 'chapada' && (
        <g>
          <rect x="64" y="156" width="10" height="44" fill="#6b4428" rx="2" />
          <ellipse cx="69" cy="150" rx="34" ry="12" fill="#5e7834" />
          <rect x="248" y="168" width="8" height="32" fill="#6b4428" rx="2" />
          <ellipse cx="252" cy="164" rx="26" ry="10" fill="#6b8238" />
        </g>
      )}

      {t.detalhe === 'canion' && (
        <g>
          {/* Cactos */}
          <path d="M58,202 L58,154 M58,178 L46,178 L46,164 M58,170 L70,170 L70,158" stroke="#4a7d3f" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <path d="M262,206 L262,168 M262,184 L252,184 L252,174" stroke="#3e6b35" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </g>
      )}

      {t.detalhe === 'salar' && (
        <g stroke="#b8c0c4" strokeWidth="1.4" fill="none" opacity="0.72">
          <polygon points="40,198 66,190 92,198 80,214 50,214" />
          <polygon points="92,198 118,190 144,198 132,214 102,214" />
          <polygon points="144,198 172,190 198,198 186,214 156,214" />
          <polygon points="198,198 224,190 250,198 238,214 208,214" />
          <polygon points="250,198 278,190 304,198 292,214 262,214" />
        </g>
      )}

      {t.detalhe === 'oasis' && (
        <g>
          <ellipse cx="160" cy="192" rx="74" ry="18" fill="#1cb0b0" />
          <ellipse cx="160" cy="192" rx="54" ry="10" fill="#46d4cc" opacity="0.65" />
          <path d="M74,194 Q68,148 84,116" stroke="#6b4426" strokeWidth="6.5" fill="none" strokeLinecap="round" />
          <path d="M84,116 Q58,104 42,118 M84,116 Q72,94 60,96 M84,116 Q104,96 120,108 M84,116 Q110,114 122,128" stroke="#229954" strokeWidth="5.5" fill="none" strokeLinecap="round" />
          <path d="M248,194 Q256,154 240,124" stroke="#6b4426" strokeWidth="6" fill="none" strokeLinecap="round" />
          <path d="M240,124 Q216,112 204,126 M240,124 Q232,104 222,106 M240,124 Q260,106 274,118 M240,124 Q264,122 276,136" stroke="#28b463" strokeWidth="5.5" fill="none" strokeLinecap="round" />
        </g>
      )}

      {t.detalhe === 'pradaria' && (
        <g>
          {[
            [36, 198, '#ff7aa2'],
            [62, 206, '#ffe066'],
            [88, 194, '#ffffff'],
            [114, 212, '#ff9f43'],
            [144, 198, '#c58eff'],
            [176, 208, '#ffe066'],
            [208, 196, '#ff6b81'],
            [236, 214, '#ffffff'],
            [268, 200, '#c58eff'],
            [292, 208, '#ffe066'],
          ].map(([cx, cy, fill]) => (
            <circle key={`${cx}-${cy}`} cx={Number(cx)} cy={Number(cy)} r="4.5" fill={String(fill)} />
          ))}
        </g>
      )}

      {t.detalhe === 'alpino' && (
        <g>
          <polygon points="48,202 68,162 88,202" fill="#3b5e54" />
          <polygon points="236,208 258,166 280,208" fill="#2e4d46" />
        </g>
      )}

      {t.neblina && <rect x="0" y="138" width="320" height="58" fill={t.neblina} />}
    </svg>
  );
}
