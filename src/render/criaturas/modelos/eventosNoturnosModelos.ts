// @ts-nocheck
/* Modelos hexagonais procedurais portados fielmente dos HTMLs originais (Diabrete_hexagonal & Anjo_hexagonal). */
import * as THREE from 'three';
import {
  aplicarSombrasCriatura,
  compactarCriaturaHex,
  criarTex32,
  type FabricaCriaturaHex,
  type ModoAnimacaoCriatura,
} from '../helpersHex';

const T = THREE;

/**
 * Diabrete hexagonal (Lua Sangrenta): pequeno demônio vermelho voador com chifres curvos,
 * orelhas pontudas, asas de morcego articuladas, cauda longa de 6 segmentos com ponta de seta
 * e olhos amarelos brilhantes.
 */
export const criar_diabrete: FabricaCriaturaHex = (cache, usarSombras) => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const n = (a: number) => (rnd() - 0.5) * 2 * a;

  let _mSeq = 0;
  const tex = (fn, rep) => criarTex32(fn, rep, cache);
  const M = (fn, rep, o) => {
    const k = 'diab_m' + _mSeq++;
    let mat = cache.cache.get(k);
    if (!mat) {
      mat = new T.MeshLambertMaterial(Object.assign({ map: tex(fn, rep), flatShading: true }, o));
      cache.cache.set(k, mat);
      cache.materiais.push(mat);
    }
    return mat;
  };

  const skin = M(() => {
    let v = n(14);
    if (rnd() < 0.06) v -= 34;
    if (rnd() < 0.03) return [236, 96, 48];
    return [190 + v, 46 + v * 0.4, 38 + v * 0.3];
  });
  const dkRed = M(() => {
    const v = n(10);
    return [130 + v, 28 + v * 0.4, 30 + v * 0.3];
  });
  const horn = M((_x, y) => {
    const v = n(8) + (y % 6 === 0 ? 14 : 0);
    return [52 + v, 38 + v, 36 + v];
  });
  const claw = M(() => {
    const v = n(8);
    return [34 + v, 26 + v, 26 + v];
  });
  const tooth = M(() => {
    const v = n(10);
    return [228 + v, 220 + v, 186 + v];
  });
  const wingM = M((x) => {
    const v = n(10);
    const vn = x % 8 === 0 ? -24 : 0;
    return [118 + v + vn, 26 + v * 0.4 + vn * 0.5, 44 + v * 0.4];
  }, 6, { side: T.DoubleSide });
  const eyeSide = (() => {
    const k = 'diab_eye_side';
    let bm = cache.cache.get(k);
    if (!bm) {
      bm = new T.MeshBasicMaterial({ color: 0xffc828 });
      cache.cache.set(k, bm);
      cache.materiais.push(bm);
    }
    return bm;
  })();
  const eyeCap = (() => {
    const k = 'diab_eye_cap';
    let bm = cache.cache.get(k);
    if (!bm) {
      const t = tex((x, y) => {
        const dx = x - 16;
        const dy = y - 16;
        if ((dx * dx) / 4 + (dy * dy) / 60 < 1) return [12, 6, 6];
        const v = n(10);
        return [255, 214 + v, 60 + v * 0.5];
      }, 1);
      bm = new T.MeshBasicMaterial({ map: t });
      cache.cache.set(k, bm);
      cache.materiais.push(bm);
    }
    return bm;
  })();

  const scene = new T.Group();
  const B: Record<string, THREE.Group> = {};
  function hex(p, rt, rb, h, m, y, sx, sz, open = false) {
    const g = new T.CylinderGeometry(rt, rb, h, 6, 1, open);
    g.rotateY(Math.PI / 6);
    const s = new T.Mesh(g, m);
    s.position.y = y || 0;
    s.scale.set(sx || 1, 1, sz || 1);
    p.add(s);
    return s;
  }
  function J(name, parent, x, y, z) {
    const g = new T.Group();
    g.name = name;
    g.position.set(x || 0, y || 0, z || 0);
    parent.add(g);
    B[name] = g;
    return g;
  }
  const hang = (j, rt, rb, len, m, open = false) => hex(j, rt, rb, len, m, -len / 2, 1, 1, open);
  function seg(p, rt, rb, len, m, z, sx, sy, open = false) {
    const g = new T.CylinderGeometry(rt, rb, len, 6, 1, open);
    g.rotateY(Math.PI / 6);
    g.rotateX(Math.PI / 2);
    const q = new T.Mesh(g, m);
    q.position.set(0, 0, z || 0);
    q.scale.set(sx || 1, sy || 1, 1);
    p.add(q);
    return q;
  }

  const root = J('root', scene);
  const hips = J('hips', root, 0, 0.36, 0);
  hex(hips, 0.075, 0.085, 0.1, skin, 0, 1, 0.9);
  const spine = J('spine', hips, 0, 0.04, 0);
  hex(spine, 0.19, 0.09, 0.26, skin, 0.13, 1, 0.85, true);
  const chest = J('chest', spine, 0, 0.22, 0);
  hex(chest, 0.2, 0.19, 0.1, skin, 0.05, 1, 0.85);
  const neck = J('neck', chest, 0, 0.1, 0.01);
  hex(neck, 0.045, 0.05, 0.06, skin, 0.03, 1, 1, true);
  const head = J('head', neck, 0, 0.05, 0.02);
  hex(head, 0.15, 0.12, 0.24, skin, 0.12, 1.1, 0.95);

  for (const s of [-1, 1]) {
    const S = s < 0 ? 'L' : 'R';
    const g = new T.CylinderGeometry(0.034, 0.034, 0.02, 6);
    g.rotateX(Math.PI / 2);
    const e = new T.Mesh(g, [eyeSide, eyeCap, eyeSide]);
    e.position.set(s * 0.07, 0.15, 0.108);
    head.add(e);
    const bg = new T.CylinderGeometry(0.02, 0.02, 0.1, 6, 1, true);
    bg.rotateZ(Math.PI / 2);
    const br = new T.Mesh(bg, dkRed);
    br.position.set(s * 0.07, 0.208, 0.11);
    br.rotation.z = s * 0.32;
    head.add(br);

    const ear = J('ear' + S, head, s * 0.16, 0.17, 0);
    ear.userData.base = -s * 1.0;
    hex(ear, 0.01, 0.06, 0.28, skin, 0.14, 1, 0.3);

    const h1 = J('horn' + S + '1', head, s * 0.07, 0.23, 0);
    h1.rotation.set(-0.25, 0, -s * 0.3);
    hex(h1, 0.02, 0.035, 0.12, horn, 0.06, 1, 1, true);
    const h2 = J('horn' + S + '2', h1, 0, 0.12, 0);
    h2.rotation.x = -0.7;
    hex(h2, 0, 0.02, 0.12, horn, 0.06);

    // braço com garra compacta
    const sh = J('shoulder' + S, chest, s * 0.24, 0.07, 0);
    hang(sh, 0.026, 0.022, 0.15, skin, true);
    const el = J('elbow' + S, sh, 0, -0.15, 0);
    hang(el, 0.022, 0.018, 0.15, skin, true);
    const hd = J('hand' + S, el, 0, -0.15, 0);
    hex(hd, 0.026, 0.03, 0.045, skin, -0.02);
    for (const k of [-1, 1]) {
      const tp = J('clawtip' + S + (k + 2), hd, k * 0.022, -0.045, 0.01);
      tp.rotation.x = -0.55;
      hex(tp, 0.01, 0, 0.095, claw, -0.045);
    }

    // asa de morcego articulada
    const w1 = J('wing' + S + '1', chest, s * 0.06, 0.07, -0.1);
    w1.rotation.order = 'YXZ';
    hang(w1, 0.025, 0.02, 0.2, dkRed, true);
    const w2 = J('wing' + S + '2', w1, 0, -0.2, 0);
    hang(w2, 0.02, 0.016, 0.25, dkRed, true);
    hex(w2, 0.07, 0.09, 0.25, wingM, -0.125, 1, 0.08, true);
    [[-0.6, 0.28], [-1.2, 0.3], [-1.75, 0.26]].forEach(([a, len], i) => {
      const f = J('wing' + S + 'f' + (i + 1), w2, 0, -0.25, 0);
      f.rotation.z = s * a;
      hang(f, 0.014, 0.008, len, dkRed, true);
      hex(f, 0.09, 0.13, len, wingM, -len / 2, 1, 0.08, true);
    });

    // perna
    const th = J('thigh' + S, hips, s * 0.05, -0.03, 0);
    hang(th, 0.04, 0.03, 0.17, skin, true);
    const sn = J('shin' + S, th, 0, -0.17, 0);
    hang(sn, 0.03, 0.022, 0.13, skin, true);
    const ft = J('foot' + S, sn, 0, -0.13, 0);
    const fg = new T.CylinderGeometry(0.022, 0.04, 0.15, 6);
    fg.rotateX(Math.PI / 2);
    const f = new T.Mesh(fg, claw);
    f.position.set(0, 0, 0.04);
    f.scale.y = 0.6;
    ft.add(f);
  }

  // nariz, mandíbula e presas
  const nose = J('nose', head, 0, 0.09, 0.1);
  {
    const g = new T.CylinderGeometry(0.012, 0.04, 0.1, 6);
    g.rotateX(Math.PI / 2);
    const m = new T.Mesh(g, skin);
    m.position.z = 0.05;
    nose.add(m);
  }
  const jaw = J('jaw', head, 0, 0.035, 0.02);
  hex(jaw, 0.1, 0.08, 0.05, skin, -0.02, 1, 0.9);
  for (const s of [-1, 1]) {
    const t = hex(jaw, 0, 0.018, 0.085, tooth, 0.04);
    t.position.x = s * 0.05;
    t.position.z = 0.07;
    const u = hex(head, 0.016, 0, 0.07, tooth, -0.01);
    u.position.set(s * 0.05, -0.01, 0.09);
  }

  // cauda em 6 segmentos com ponta de seta
  const TL = [0.14, 0.14, 0.14, 0.13, 0.12];
  const TR = [[0.05, 0.042], [0.042, 0.034], [0.034, 0.027], [0.027, 0.02], [0.02, 0.015]];
  let tp = hips;
  for (let i = 0; i < 5; i++) {
    const t = J('tail' + (i + 1), tp, 0, i ? 0 : -0.01, i ? -TL[i - 1] : -0.09);
    seg(t, TR[i][0], TR[i][1], TL[i], skin, -TL[i] / 2, 1, 1, true);
    tp = t;
  }
  const t6 = J('tail6', tp, 0, 0, -0.12);
  seg(t6, 0.07, 0, 0.12, dkRed, -0.06, 1.3, 0.35);

  const TC = [0.2, 0.25, 0.35, 0.35, 0.3, 0.2];
  function rest() {
    root.position.set(0, 0, 0);
    hips.position.y = 0.36;
    hips.rotation.set(0, 0, 0);
    spine.rotation.set(0, 0, 0);
    chest.rotation.set(0.2, 0, 0);
    head.rotation.set(-0.12, 0, 0);
    jaw.rotation.x = 0;
    for (const S of ['L', 'R']) {
      const k = S === 'L' ? -1 : 1;
      B['thigh' + S].rotation.set(0, 0, 0);
      B['shin' + S].rotation.set(0, 0, 0);
      B['shoulder' + S].rotation.set(0.2, 0, k * 0.1);
      B['elbow' + S].rotation.set(-0.5, 0, 0);
      B['wing' + S + '1'].rotation.set(0, k * 0.4, k * 2.1);
      B['wing' + S + '2'].rotation.set(0, 0, k * 0.5);
      B['ear' + S].rotation.set(-0.25, 0, B['ear' + S].userData.base);
    }
    for (let i = 0; i < 6; i++) B['tail' + (i + 1)].rotation.set(TC[i], 0, 0);
  }

  function atualizar(t: number, mode: ModoAnimacaoCriatura) {
    rest();
    chest.rotation.x += Math.sin(t * 2.2) * 0.025;
    head.rotation.y = Math.sin(t * 0.7) * 0.3;
    const tw = Math.max(0, Math.sin(t * 3.1)) * 0.18;
    B.earL.rotation.z += tw;
    B.earR.rotation.z -= tw;
    for (let i = 1; i <= 6; i++) B['tail' + i].rotation.y = Math.sin(t * 2 - i * 0.5) * 0.18;
    const fl = Math.sin(t * 1.6) * 0.07;
    for (const S of ['L', 'R']) {
      const k = S === 'L' ? -1 : 1;
      B['wing' + S + '1'].rotation.z += k * fl;
      B['wing' + S + '2'].rotation.z += k * fl * 0.5;
    }
    jaw.rotation.x = Math.max(0, Math.sin(t * 0.9)) * 0.06;

    if (mode === 'atk' || mode === 'swoop') {
      const p = (t * 3.4) % 1;
      const golpe = Math.sin(p * Math.PI);
      chest.rotation.x = 0.45 + golpe * 0.3;
      jaw.rotation.x = 0.25 + golpe * 0.2;
      for (const S of ['L', 'R']) {
        const k = S === 'L' ? -1 : 1;
        B['wing' + S + '1'].rotation.z = k * (2.1 + Math.sin(t * 13) * 0.65);
        B['wing' + S + '2'].rotation.z = k * (0.5 + Math.sin(t * 13 - 1) * 0.35);
        B['shoulder' + S].rotation.x = 0.8 + golpe * 0.75;
        B['elbow' + S].rotation.x = -0.35;
      }
    } else if (mode === 'walk' || mode === 'run') {
      const f = Math.sin(t * 9);
      root.position.y = 0.12 + Math.sin(t * 3) * 0.05;
      chest.rotation.x = 0.35;
      head.rotation.x = -0.3;
      for (const S of ['L', 'R']) {
        const k = S === 'L' ? -1 : 1;
        B['wing' + S + '1'].rotation.z = k * (2.1 + f * 0.55);
        B['wing' + S + '2'].rotation.z = k * (0.5 + Math.sin(t * 9 - 1) * 0.3);
        B['shoulder' + S].rotation.x = 0.4;
        B['thigh' + S].rotation.x = S === 'L' ? 0.25 : 0.4;
        B['shin' + S].rotation.x = 0.5;
      }
      for (let i = 1; i <= 6; i++) B['tail' + i].rotation.x = TC[i - 1] + Math.sin(t * 3 - i * 0.4) * 0.15;
    } else {
      // fly / idle pairando no ar
      const f = Math.sin(t * 9);
      root.position.y = 0.15 + Math.sin(t * 3) * 0.05;
      chest.rotation.x = 0.32;
      head.rotation.x = -0.25;
      for (const S of ['L', 'R']) {
        const k = S === 'L' ? -1 : 1;
        B['wing' + S + '1'].rotation.z = k * (2.1 + f * 0.5);
        B['wing' + S + '2'].rotation.z = k * (0.5 + Math.sin(t * 9 - 1) * 0.28);
        B['shoulder' + S].rotation.x = 0.38;
        B['thigh' + S].rotation.x = S === 'L' ? 0.2 : 0.35;
        B['shin' + S].rotation.x = 0.45;
      }
      for (let i = 1; i <= 6; i++) B['tail' + i].rotation.x = TC[i - 1] + Math.sin(t * 3 - i * 0.4) * 0.15;
    }
  }

  rest();
  compactarCriaturaHex(scene, cache, usarSombras);
  aplicarSombrasCriatura(scene, usarSombras);
  return { root: scene, atualizar };
};

/**
 * Anjo hexagonal (Sinal no Céu): figura celestial com grandes asas de penas brancas em camadas,
 * auréola dourada brilhante, cabelo loiro e túnica branca longa com barra dourada.
 */
export const criar_anjo: FabricaCriaturaHex = (cache, usarSombras) => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const n = (a: number) => (rnd() - 0.5) * 2 * a;

  let _mSeq = 0;
  const tex = (fn, rep) => criarTex32(fn, rep, cache);
  const M = (fn, rep, o) => {
    const k = 'anjo_m' + _mSeq++;
    let mat = cache.cache.get(k);
    if (!mat) {
      mat = new T.MeshLambertMaterial(Object.assign({ map: tex(fn, rep), flatShading: true }, o));
      cache.cache.set(k, mat);
      cache.materiais.push(mat);
    }
    return mat;
  };

  const skin = M(() => {
    let v = n(9);
    if (rnd() < 0.04) v -= 18;
    return [236 + v, 194 + v, 164 + v * 0.9];
  });
  const hair = M((x) => {
    const v = n(14) + Math.sin(x * 1.2) * 8;
    return [236 + v, 196 + v, 84 + v * 0.6];
  });
  const robe = M((x, y) => {
    const v = n(7) + (x % 5 === 0 ? -10 : 0);
    if (y >= 29) return [226 + v, 184 + v, 60 + v * 0.5];
    return [246 + v, 244 + v, 238 + v];
  }, 6, { emissive: 0x3b3526, emissiveIntensity: 0.34 });
  const gold = M(() => {
    const v = n(12);
    return [226 + v, 184 + v, 60 + v * 0.5];
  }, 6, { emissive: 0x6b5214, emissiveIntensity: 0.35 });
  const halo = M(() => {
    const v = n(10);
    return [255, 224 + v, 110 + v];
  }, 6, { emissive: 0xffe066, emissiveIntensity: 1.35 });
  const wingM = M((x, y) => {
    const v = n(7);
    const l = x === 15 || x === 16 ? -34 : (x + y * 2) % 7 === 0 ? -12 : 0;
    return [248 + v + l, 248 + v + l, 252 + l];
  }, 6, { side: T.DoubleSide, emissive: 0x5c543e, emissiveIntensity: 0.42 });
  const eyeSide = M(() => [238 + n(6), 236 + n(6), 230]);
  const eyeCap = M((x, y) => {
    const dx = x - 16;
    const dy = y - 16;
    const q = dx * dx + dy * dy;
    if (q < 18) return [12, 10, 8];
    if (q < 80) return [70 + n(8), 120 + n(8), 190 + n(8)];
    return [242 + n(6), 240 + n(6), 234 + n(6)];
  }, 1);
  const lip = M(() => {
    const v = n(8);
    return [214 + v, 120 + v * 0.6, 120 + v * 0.6];
  });

  const scene = new T.Group();
  const B: Record<string, THREE.Group> = {};
  function hex(p, rt, rb, h, m, y, sx, sz, open = false) {
    const g = new T.CylinderGeometry(rt, rb, h, 6, 1, open);
    g.rotateY(Math.PI / 6);
    const s = new T.Mesh(g, m);
    s.position.y = y || 0;
    s.scale.set(sx || 1, 1, sz || 1);
    p.add(s);
    return s;
  }
  function J(name, parent, x, y, z) {
    const g = new T.Group();
    g.name = name;
    g.position.set(x || 0, y || 0, z || 0);
    parent.add(g);
    B[name] = g;
    return g;
  }
  const hang = (j, rt, rb, len, m, open = false) => hex(j, rt, rb, len, m, -len / 2, 1, 1, open);

  function feathers(bone, blen, cnt, l0, l1, s, off) {
    for (let i = 0; i < cnt; i++) {
      const u = cnt > 1 ? i / (cnt - 1) : 0;
      const len = l0 + (l1 - l0) * u;
      const y = -(0.04 + (i * (blen - 0.06)) / Math.max(1, cnt - 1));
      for (const layer of [0, 1]) {
        const g = new T.Group();
        g.position.set(0, y, layer ? 0.012 : -0.006);
        g.rotation.z = -s * (Math.PI / 2 - 0.3 * (u - 0.5) - off);
        const L = layer ? len * 0.55 : len;
        hex(g, 0.05, 0.034, L, wingM, -L / 2, 1, 0.07, true);
        bone.add(g);
      }
    }
  }

  const root = J('root', scene);
  const hips = J('hips', root, 0, 0.85, 0);
  hex(hips, 0.12, 0.13, 0.14, skin, 0, 1, 0.85);
  {
    const g = new T.CylinderGeometry(0.13, 0.34, 0.8, 6);
    g.rotateY(Math.PI / 6);
    const m = new T.Mesh(g, robe);
    m.position.y = -0.35;
    m.scale.set(1, 1, 0.9);
    hips.add(m);
  }
  const spine = J('spine', hips, 0, 0.06, 0);
  hex(spine, 0.2, 0.11, 0.42, robe, 0.21, 1, 0.8);
  hex(spine, 0.115, 0.115, 0.05, gold, 0.02, 1, 0.82);
  const chest = J('chest', spine, 0, 0.34, 0);
  const neck = J('neck', chest, 0, 0.04, 0);
  hex(neck, 0.05, 0.055, 0.11, skin, 0.05, 1, 1, true);
  hex(neck, 0.11, 0.13, 0.04, gold, -0.01, 1, 0.85);
  const head = J('head', neck, 0, 0.1, 0);
  hex(head, 0.115, 0.105, 0.24, skin, 0.12, 1, 0.95);

  // cabelo dourado
  hex(head, 0.128, 0.126, 0.065, hair, 0.2225, 1.1, 1).position.z = -0.01;
  for (const s of [-1, 1]) {
    hex(head, 0.05, 0.05, 0.09, hair, 0.2, 1, 1.4).position.set(s * 0.1, 0.2, -0.03);
  }
  hex(head, 0.12, 0.12, 0.1, hair, 0.14, 1, 0.9).position.z = -0.07;
  hex(head, 0.1, 0.075, 0.3, hair, -0.05, 1, 0.7).position.z = -0.095;

  // auréola dourada
  const haloJ = J('halo', head, 0, 0.37, 0);
  {
    const g = new T.TorusGeometry(0.13, 0.013, 4, 6);
    g.rotateX(Math.PI / 2);
    haloJ.add(new T.Mesh(g, halo));
  }

  // rosto
  for (const s of [-1, 1]) {
    const g = new T.CylinderGeometry(0.027, 0.027, 0.012, 6);
    g.rotateX(Math.PI / 2);
    const e = new T.Mesh(g, [eyeSide, eyeCap, eyeSide]);
    e.position.set(s * 0.045, 0.14, 0.094);
    head.add(e);
    const bg = new T.CylinderGeometry(0.009, 0.009, 0.06, 6);
    bg.rotateZ(Math.PI / 2);
    const br = new T.Mesh(bg, hair);
    br.position.set(s * 0.048, 0.175, 0.095);
    br.rotation.z = -s * 0.08;
    head.add(br);
    const ear = J('ear' + (s < 0 ? 'L' : 'R'), head, s * 0.112, 0.12, 0);
    hex(ear, 0.03, 0.03, 0.02, skin, 0, 1, 1.3).rotation.z = Math.PI / 2;
  }
  const nose = J('nose', head, 0, 0.1, 0.09);
  {
    const g = new T.CylinderGeometry(0.012, 0.026, 0.055, 6);
    g.rotateX(Math.PI / 2);
    const m = new T.Mesh(g, skin);
    m.position.z = 0.025;
    nose.add(m);
  }
  const jaw = J('jaw', head, 0, 0.02, 0.02);
  {
    const g = new T.CylinderGeometry(0.011, 0.011, 0.05, 6);
    g.rotateZ(Math.PI / 2);
    const m = new T.Mesh(g, lip);
    m.position.set(0, 0.04, 0.075);
    jaw.add(m);
  }

  for (const s of [-1, 1]) {
    const S = s < 0 ? 'L' : 'R';
    const sh = J('shoulder' + S, chest, s * 0.26, 0.06, 0);
    hang(sh, 0.03, 0.026, 0.27, skin, true);
    hang(sh, 0.05, 0.075, 0.18, robe);
    const el = J('elbow' + S, sh, 0, -0.27, 0);
    hang(el, 0.026, 0.02, 0.25, skin, true);
    const hd = J('hand' + S, el, 0, -0.25, 0);
    hex(hd, 0.03, 0.03, 0.07, skin, -0.02);

    // asas cheias de penas brancas em 2 camadas
    const w1 = J('wing' + S + '1', chest, s * 0.09, 0.08, -0.12);
    w1.rotation.order = 'YXZ';
    hang(w1, 0.03, 0.024, 0.26, gold, true);
    feathers(w1, 0.26, 4, 0.2, 0.28, s, 0.45);
    const w2 = J('wing' + S + '2', w1, 0, -0.26, 0);
    hang(w2, 0.024, 0.018, 0.32, gold, true);
    feathers(w2, 0.32, 6, 0.3, 0.42, s, 0.3);
    [[-0.6, 0.4], [-1.2, 0.44], [-1.75, 0.38]].forEach(([a, len], i) => {
      const f = J('wing' + S + 'f' + (i + 1), w2, 0, -0.32, 0);
      f.rotation.z = s * a;
      hang(f, 0.016, 0.009, len, gold, true);
      feathers(f, len, 6, 0.4, 0.46, s, 0.15);
    });

    const th = J('thigh' + S, hips, s * 0.08, -0.05, 0);
    hang(th, 0.045, 0.034, 0.38, skin, true);
    const sn = J('shin' + S, th, 0, -0.38, 0);
    hang(sn, 0.034, 0.026, 0.38, skin, true);
    const ft = J('foot' + S, sn, 0, -0.38, 0);
    const fg = new T.CylinderGeometry(0.025, 0.045, 0.2, 6);
    fg.rotateX(Math.PI / 2);
    const f = new T.Mesh(fg, skin);
    f.position.set(0, 0, 0.06);
    f.scale.y = 0.6;
    ft.add(f);
  }

  function rest() {
    root.position.set(0, 0, 0);
    hips.position.y = 0.85;
    hips.rotation.set(0, 0, 0);
    spine.rotation.set(0, 0, 0);
    chest.rotation.set(0.05, 0, 0);
    head.rotation.set(0, 0, 0);
    jaw.rotation.x = 0;
    for (const S of ['L', 'R']) {
      const k = S === 'L' ? -1 : 1;
      B['thigh' + S].rotation.set(0, 0, 0);
      B['shin' + S].rotation.set(0, 0, 0);
      B['shoulder' + S].rotation.set(0.1, 0, k * 0.12);
      B['elbow' + S].rotation.set(-0.3, 0, 0);
      B['wing' + S + '1'].rotation.set(0, k * 0.35, k * 2);
      B['wing' + S + '2'].rotation.set(0, 0, k * 0.5);
    }
  }

  function atualizar(t: number, _mode: ModoAnimacaoCriatura) {
    rest();
    const f = Math.sin(t * 3.8);
    root.position.y = 0.5 + Math.sin(t * 1.8) * 0.1;
    chest.rotation.x = 0.1 + Math.sin(t * 2.1) * 0.02;
    head.rotation.x = -0.06;
    head.rotation.y = Math.sin(t * 0.65) * 0.18;
    haloJ.rotation.y = t * 1.2;
    haloJ.position.y = 0.37 + Math.sin(t * 2.2) * 0.015;
    for (const S of ['L', 'R']) {
      const k = S === 'L' ? -1 : 1;
      B['wing' + S + '1'].rotation.z = k * (2 + f * 0.36);
      B['wing' + S + '2'].rotation.z = k * (0.5 + Math.sin(t * 3.8 - 1) * 0.2);
      B['shoulder' + S].rotation.set(0.55, k * 0.28, k * 0.1);
      B['elbow' + S].rotation.x = -1.25;
      B['thigh' + S].rotation.x = S === 'L' ? 0.12 : 0.2;
      B['shin' + S].rotation.x = 0.25;
    }
  }

  rest();
  compactarCriaturaHex(scene, cache, usarSombras);
  aplicarSombrasCriatura(scene, usarSombras);
  return { root: scene, atualizar };
};
