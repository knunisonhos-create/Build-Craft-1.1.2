import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { GerenciadorCriaturas, calcularPosicaoAtrasJogador } from './gerenciadorCriaturas';
import { CATALOGO_CRIATURAS } from './criaturas/catalogo';

function criarEntidadeFake(
  overrides: Partial<{
    uid: number;
    x: number;
    y: number;
    z: number;
    vida: number;
    vidaMax: number;
    morrendo: boolean;
    visivel: boolean;
    ehAldeia: boolean;
    ehNpcEscoltaMissao: boolean;
    corrompidoCristal: boolean;
    ehAjudanteEsqueletoJogador: boolean;
    ehEsqueletoAmigoNecromante: boolean;
  }> = {},
) {
  const defBase = CATALOGO_CRIATURAS.goblin;
  const root = new THREE.Group();
  root.visible = overrides.visivel ?? true;
  return {
    uid: overrides.uid ?? 1,
    def: { ...defBase, vida: overrides.vidaMax ?? 100, comportamento: 'hostil' as const },
    x: overrides.x ?? 5,
    y: overrides.y ?? 1,
    z: overrides.z ?? 0,
    vida: overrides.vida ?? 100,
    morrendo: overrides.morrendo ?? false,
    ehAldeia: overrides.ehAldeia ?? false,
    ehNpcEscoltaMissao: overrides.ehNpcEscoltaMissao ?? false,
    corrompidoCristal: overrides.corrompidoCristal ?? false,
    ehAjudanteEsqueletoJogador: overrides.ehAjudanteEsqueletoJogador ?? false,
    ehEsqueletoAmigoNecromante: overrides.ehEsqueletoAmigoNecromante ?? false,
    raioCorpo: 0.5,
    alturaCorpo: 1.6,
    inst: { root },
    escalaIndividual: 1,
  };
}

test('olho de cacador exibe barra 3D apenas quando ativo e ajusta cor/escala pela vida', () => {
  const g = new GerenciadorCriaturas();
  try {
    const e = criarEntidadeFake({ x: 6, y: 2, z: 0, vida: 100, vidaMax: 100 });
    (g as unknown as { entidades: unknown[] }).entidades.push(e);

    const quat = new THREE.Quaternion();
    g.atualizarBarrasVida(0, 0, quat);
    const grupoBarras = (g as unknown as { grupoBarrasVida: THREE.Group }).grupoBarrasVida;
    assert.equal(grupoBarras.visible, false);

    g.definirOlhoCacador(true, 20);
    g.atualizarBarrasVida(0, 0, quat);
    assert.equal(grupoBarras.visible, true);

    const pool = (
      g as unknown as {
        poolBarrasVida: Array<{
          grupo: THREE.Group;
          fundo: THREE.Mesh;
          preenchimento: THREE.Mesh;
        }>;
      }
    ).poolBarrasVida;
    assert.equal(pool[0].grupo.visible, true);
    assert.ok(pool[0].grupo.position.y > e.y + e.alturaCorpo);
    assert.equal(
      (pool[0].preenchimento.material as THREE.MeshBasicMaterial).color.getHex(),
      0x22c55e,
    );

    // Meia vida -> âmbar e metade da largura
    e.vida = 50;
    g.atualizarBarrasVida(0, 0, quat);
    assert.equal(
      (pool[0].preenchimento.material as THREE.MeshBasicMaterial).color.getHex(),
      0xf59e0b,
    );
    assert.ok(Math.abs(pool[0].preenchimento.scale.x - pool[0].fundo.scale.x * 0.5) < 1e-4);

    // Vida baixa -> vermelho
    e.vida = 20;
    g.atualizarBarrasVida(0, 0, quat);
    assert.equal(
      (pool[0].preenchimento.material as THREE.MeshBasicMaterial).color.getHex(),
      0xef4444,
    );

    // Fora de alcance -> esconde
    e.x = 50;
    g.atualizarBarrasVida(0, 0, quat);
    assert.equal(grupoBarras.visible, false);
    assert.equal(pool[0].grupo.visible, false);

    // Volta ao alcance mas morrendo -> esconde
    e.x = 6;
    e.morrendo = true;
    g.atualizarBarrasVida(0, 0, quat);
    assert.equal(grupoBarras.visible, false);

    // Vivo novamente, desativa habilidade -> esconde
    e.morrendo = false;
    g.definirOlhoCacador(false, 20);
    g.atualizarBarrasVida(0, 0, quat);
    assert.equal(grupoBarras.visible, false);
  } finally {
    g.dispose();
  }
});

test('listarMonstrosProximos converte corretamente coordenadas de cena e mundo com offset', () => {
  const g = new GerenciadorCriaturas();
  try {
    const offsetX = 120;
    const offsetZ = -80;
    // Jogador está no mundo (10, 20) -> cena (130, -60)
    // Monstro vivo no mundo (18, 25) -> cena (138, -55)
    const vivo = criarEntidadeFake({ uid: 1, x: 138, z: -55, vida: 50 });
    // Monstro morrendo dentro do raio
    const morrendo = criarEntidadeFake({ uid: 2, x: 132, z: -58, vida: 10, morrendo: true });
    // Monstro fora do raio
    const longe = criarEntidadeFake({ uid: 3, x: 250, z: -60, vida: 50 });
    // Aliado da aldeia dentro do raio
    const aldeia = criarEntidadeFake({ uid: 4, x: 131, z: -60, vida: 50, ehAldeia: true });

    (g as unknown as { entidades: unknown[] }).entidades.push(vivo, morrendo, longe, aldeia);

    const encontrados = g.listarMonstrosProximos(10, 20, 30, offsetX, offsetZ);
    assert.equal(encontrados.length, 1);
    assert.equal(encontrados[0].mundoX, 18);
    assert.equal(encontrados[0].mundoZ, 25);

    // Sem offset, busca por (10, 20) não encontra monstro em cena (138, -55)
    const semOffset = g.listarMonstrosProximos(10, 20, 30);
    assert.equal(semOffset.length, 0);
  } finally {
    g.dispose();
  }
});

test('NPC escoltado exibe barra de vida 3D mesmo com Olho de Caçador desativado', () => {
  const g = new GerenciadorCriaturas();
  try {
    const escolta = criarEntidadeFake({
      uid: 99,
      x: 4,
      y: 2,
      z: -3,
      vida: 40,
      vidaMax: 80,
      ehAldeia: true,
      ehNpcEscoltaMissao: true,
    });
    (g as unknown as { entidades: unknown[] }).entidades.push(escolta);

    g.definirOlhoCacador(false, 20);
    const quat = new THREE.Quaternion();
    g.atualizarBarrasVida(0, 0, quat);

    const grupoBarras = (g as unknown as { grupoBarrasVida: THREE.Group }).grupoBarrasVida;
    const pool = (
      g as unknown as {
        poolBarrasVida: Array<{
          grupo: THREE.Group;
          fundo: THREE.Mesh;
          preenchimento: THREE.Mesh;
        }>;
      }
    ).poolBarrasVida;

    assert.equal(grupoBarras.visible, true);
    assert.equal(pool[0].grupo.visible, true);
    assert.ok(Math.abs(pool[0].preenchimento.scale.x - pool[0].fundo.scale.x * 0.5) < 1e-4);

    escolta.vida = 0;
    g.atualizarBarrasVida(0, 0, quat);
    assert.equal(grupoBarras.visible, false);
  } finally {
    g.dispose();
  }
});

test('calcularPosicaoAtrasJogador sempre posiciona atrás do campo de visão da câmera', () => {
  const yaws = [0, Math.PI * 0.5, Math.PI, -Math.PI * 0.5, 0.73, -2.1];
  const offsets = [0, 0.38, -0.38, 0.72, -0.72, 1.02, -1.02];
  for (const yaw of yaws) {
    const frenteX = -Math.sin(yaw);
    const frenteZ = -Math.cos(yaw);
    for (const off of offsets) {
      const [px, pz] = calcularPosicaoAtrasJogador(10, -20, yaw, off, 2.4);
      const dx = px - 10;
      const dz = pz - -20;
      const projFrente = dx * frenteX + dz * frenteZ;
      assert.ok(projFrente < -0.5, `esperado atrás da câmera para yaw=${yaw}, off=${off}, obteve ${projFrente}`);
    }
  }
});
