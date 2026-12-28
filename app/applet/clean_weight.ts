import * as fs from 'fs';

// 1. Process inventarioLogica.ts
let invLogica = fs.readFileSync('src/jogo/inventarioLogica.ts', 'utf8');

// Remove peso property from DefinicaoItem and items
invLogica = invLogica.replace(/peso:\s*number;\s*\n/g, '');
invLogica = invLogica.replace(/^\s*peso:\s*[\d\.]+,\s*\n/gm, '');
invLogica = invLogica.replace(/^\s*peso:\s*[\d\.]+\s*\n/gm, '');

// Remove cargaBonus
invLogica = invLogica.replace(/cargaBonus\?:?\s*number;\s*\n/g, '');
invLogica = invLogica.replace(/^\s*cargaBonus:\s*[\d\.]+,\s*\n/gm, '');

// Remove CARGA_MAX_PADRAO
invLogica = invLogica.replace(/export const CARGA_MAX_PADRAO = \d+;\s*\n/g, '');

// Remove calcularPesoTotal function
invLogica = invLogica.replace(/export function calcularPesoTotal[\s\S]*?^}\s*\n/gm, '');

// Update calcularCapacidadeMochila
invLogica = invLogica.replace(
  /export function calcularCapacidadeMochila[\s\S]*?^}\s*\n/gm,
  `export function calcularCapacidadeMochila(inv: Pick<EstadoInventario, 'equipados'>): {\n  slotsMax: number;\n} {\n  const bagId = inv.equipados.mochila;\n  const defBag = bagId ? CATALOGO_ITENS[bagId] : null;\n  const slotsBruto =\n    defBag?.slotsTotal !== undefined\n      ? Math.max(SLOTS_MOCHILA_PADRAO, defBag.slotsTotal)\n      : SLOTS_MOCHILA_PADRAO + (defBag?.slotsBonus ?? 0);\n  return {\n    slotsMax: Math.min(SLOTS_MOCHILA_MAX, slotsBruto),\n  };\n}\n`
);

// Update AtributosJogador interface
invLogica = invLogica.replace(/cargaAtual:\s*number;\s*\n/g, '');
invLogica = invLogica.replace(/cargaMax:\s*number;\s*\n/g, '');

// Update calcularAtributosJogador
invLogica = invLogica.replace(/cargaAtual:\s*calcularPesoTotal\(inv\),\s*\n/g, '');
invLogica = invLogica.replace(/cargaMax:\s*cap\.cargaMax,\s*\n/g, '');

// Clean descriptions in bag definitions (remove (+XX kg de carga) etc)
invLogica = invLogica.replace(/\s*\(\+\d+\s*kg\s*de\s*carga\)/gi, '');
invLogica = invLogica.replace(/\s*e\s*\+\d+\s*kg\s*de\s*carga/gi, '');
invLogica = invLogica.replace(/\s*\(\+?\d+\s*kg\s*de\s*carga[^\)]*\)/gi, '');

fs.writeFileSync('src/jogo/inventarioLogica.ts', invLogica, 'utf8');
console.log('Processed inventarioLogica.ts');

// 2. Process culinariaNovaLogica.ts
let cul = fs.readFileSync('src/jogo/culinariaNovaLogica.ts', 'utf8');
cul = cul.replace(/cargaBonusKg:\s*number;\s*\n/g, '');
cul = cul.replace(/cargaBonusSeg:\s*number;\s*\n/g, '');
cul = cul.replace(/cargaBonusKg:\s*\d+,\s*\n/g, '');
cul = cul.replace(/cargaBonusSeg:\s*\d+,\s*\n/g, '');
cul = cul.replace(/e\.cargaBonusSeg\s*>\s*0\s*\|\|\s*\n/g, '');
cul = cul.replace(/const proxCargaSeg = dec\(e\.cargaBonusSeg\);\s*\n/g, '');
cul = cul.replace(/cargaBonusKg:\s*proxCargaSeg\s*>\s*0\s*\?\s*e\.cargaBonusKg\s*:\s*0,\s*\n/g, '');
cul = cul.replace(/cargaBonusSeg:\s*proxCargaSeg,\s*\n/g, '');
cul = cul.replace(/case 'pao_nozes':[\s\S]*?break;/g, `case 'pao_nozes':\n      return {\n        estado: { ...atual, velExtraSeg: Math.max(atual.velExtraSeg, 300) },\n        aviso: 'Pão de Nozes: +15% velocidade por 5:00.',\n      };`);
cul = cul.replace(/case 'pure_abobora':[\s\S]*?break;/g, `case 'pure_abobora':\n      return {\n        estado: { ...atual, regenVidaSeg: Math.max(atual.regenVidaSeg, 300) },\n        aviso: 'Purê de Abóbora: regenera vida por 5:00.',\n      };`);
fs.writeFileSync('src/jogo/culinariaNovaLogica.ts', cul, 'utf8');
console.log('Processed culinariaNovaLogica.ts');

// 3. Process App.tsx
let app = fs.readFileSync('src/App.tsx', 'utf8');
app = app.replace(/calcularPesoTotal,\s*\n/g, '');
app = app.replace(/const pesoAtual = calcularPesoTotal\(inv\);\s*\n/g, '');
app = app.replace(/const pesoUnit = CATALOGO_ITENS\[d\.itemId\]\.peso;\s*\n/g, '');
app = app.replace(/if \(pesoUnit > 0 && pesoAtual \+ pesoUnit > cap\.cargaMax \+ 1e-4\) \{[\s\S]*?\}\s*\n/g, '');
app = app.replace(/if \(pesoUnit > 0 && pesoAtual \+ pesoUnit \* d\.quantidade > cap\.cargaMax \+ 1e-4\) \{[\s\S]*?\}\s*\n/g, '');
app = app.replace(/const capTerra = calcularCapacidadeMochila\(inventarioRef\.current\);\s*\n\s*if \(calcularPesoTotal\(inventarioRef\.current\) \+ CATALOGO_ITENS\.terra_seca\.peso > capTerra\.cargaMax \+ 1e-4\) \{[\s\S]*?\}\s*\n/g, '');
app = app.replace(/const capRec = calcularCapacidadeMochila\(inventarioRef\.current\);\s*\n\s*if \(calcularPesoTotal\(inventarioRef\.current\) \+ CATALOGO_ITENS\[subtipo\]\.peso > capRec\.cargaMax \+ 1e-4\) \{[\s\S]*?\}\s*\n/g, '');
app = app.replace(/const pesoAtual = calcularPesoTotal\(inventarioRef\.current\);\s*\n\s*const pesoDrop = def\.peso \* quantidade;\s*\n\s*const capDrop = calcularCapacidadeMochila\(inventarioRef\.current\);\s*\n\s*if \(pesoAtual \+ pesoDrop > capDrop\.cargaMax \+ 1e-4\) \{[\s\S]*?\}\s*\n/g, '');
app = app.replace(/const def = CATALOGO_ITENS\.peixe_cru;\s*\n\s*const cap = calcularCapacidadeMochila\(inventarioRef\.current\);\s*\n\s*if \(calcularPesoTotal\(inventarioRef\.current\) \+ def\.peso \* quantidade > cap\.cargaMax \+ 1e-4\) \{[\s\S]*?\}\s*\n/g, '');
app = app.replace(/bloqueouPeso/g, 'false');
app = app.replace(/Mochila pesada demais/g, 'Mochila cheia');
app = app.replace(/<span className="tabular-nums">Carga \+\{estadoCulinaria\.cargaBonusKg\} kg · \{formatarTempoBuff\(estadoCulinaria\.cargaBonusSeg\)\}<\/span>/g, '');
fs.writeFileSync('src/App.tsx', app, 'utf8');
console.log('Processed App.tsx');

// 4. Process UI files
const uiFiles = [
  'src/ui/MenuInventario.tsx',
  'src/ui/MenuBau.tsx',
  'src/ui/MenuForja.tsx',
  'src/ui/MenuLojaVila.tsx',
  'src/ui/DialogoNecromante.tsx'
];

for (const file of uiFiles) {
  if (!fs.existsSync(file)) continue;
  let content = fs.readFileSync(file, 'utf8');
  content = content.replace(/\{atributos\.cargaAtual\.toFixed\(1\)\}\/\{atributos\.cargaMax\}kg/g, '');
  content = content.replace(/\{atributos\.cargaAtual\.toFixed\(1\)\}\s*\/\s*\{atributos\.cargaMax\}\s*kg/g, '');
  content = content.replace(/\{def\.peso\.toFixed\(1\)\}\s*kg/g, '');
  content = content.replace(/\{defPronto\.peso\.toFixed\(1\)\}\s*kg/g, '');
  content = content.replace(/\{`· Peso \$\{defRes\.peso\.toFixed\(1\)\} kg`\}/g, '');
  content = content.replace(/\{\(defAtiva\.peso \* slotAtivo\.quantidade\)\.toFixed\(1\)\}\s*kg/g, '');
  content = content.replace(/\{\(def\.peso \* slot\.quantidade\)\.toFixed\(1\)\}\s*kg/g, '');
  content = content.replace(/\{\(defAtalho\.peso \* detalheAtalho\.qtd\)\.toFixed\(1\)\}\s*kg/g, '');
  content = content.replace(/Peso\s*\{itemOsso\.peso\.toFixed\(1\)\}\s*kg/g, '');
  fs.writeFileSync(file, content, 'utf8');
  console.log('Processed ' + file);
}
