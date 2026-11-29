/* micro-tekeningen.js: moderne vectortekeningen voor "Klein leven in het Bos".
   Stijl: zachte kleurverlopen, glans, schaduw en lichte lijnen (geen harde zwarte omtrekken).
   Per organisme drie lagen: [ware grootte, loep, microscoop]. Tekenvlak: -150..150 (de lens snijdt er een cirkel uit). */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const E = (tag, a, ouder) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); if (ouder) ouder.appendChild(e); return e; };
  const R = (i, k) => (Math.imul(i ^ Math.imul(k + 1, 0x9e3779b1), 0x85ebca6b) >>> 0) % 1000 / 1000;
  let D, cache, teller;

  /* ---------- hulpjes ---------- */
  const grad = (soort, c1, c2, at, c3) => {
    const sleutel = soort + c1 + c2 + (c3 || '') + (at ? JSON.stringify(at) : '');
    if (cache[sleutel]) return cache[sleutel];
    const id = 'mg' + (teller++);
    const g = E(soort === 'r' ? 'radialGradient' : 'linearGradient',
      Object.assign({ id }, soort === 'r' ? { cx: 0.38, cy: 0.3, r: 0.85 } : { x1: 0, y1: 0, x2: 0, y2: 1 }, at || {}), D);
    E('stop', { offset: 0, 'stop-color': c1 }, g);
    if (c3) E('stop', { offset: 0.55, 'stop-color': c3 }, g);
    E('stop', { offset: 1, 'stop-color': c2 }, g);
    return cache[sleutel] = 'url(#' + id + ')';
  };
  const P = (g, d, fill, o) => E('path', Object.assign({ d, fill }, o), g);
  const C = (g, cx, cy, r, fill, o) => E('circle', Object.assign({ cx, cy, r, fill }, o), g);
  const El = (g, cx, cy, rx, ry, fill, o) => E('ellipse', Object.assign({ cx, cy, rx, ry, fill }, o), g);
  const Ln = (g, d, stroke, w, o) => E('path', Object.assign({ d, fill: 'none', stroke, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, o), g);
  const BL = (n) => 'url(#mf-b' + n + ')';
  const gloss = (g, cx, cy, rx, ry, op, rot) => El(g, cx, cy, rx, ry, '#fff', { opacity: op == null ? 0.35 : op, filter: BL(4), transform: rot ? `rotate(${rot} ${cx} ${cy})` : '' });
  const schaduw = (g, d, dx, dy, op) => P(g, d, '#10260f', { transform: `translate(${dx || 6} ${dy || 10})`, filter: BL(6), opacity: op == null ? 0.3 : op });

  function begin(svg) {
    D = E('defs', {}, svg); cache = {}; teller = 0;
    [[2, 2], [4, 4], [6, 6], [12, 12]].forEach(([n, s]) => {
      const f = E('filter', { id: 'mf-b' + n, x: '-50%', y: '-50%', width: '200%', height: '200%' }, D);
      E('feGaussianBlur', { stdDeviation: s }, f);
    });
  }
  /* zachte achtergrond met bokeh */
  function scene(g, c1, c2, bok, n) {
    E('rect', { x: -160, y: -160, width: 320, height: 320, fill: grad('r', c1, c2, { cx: 0.5, cy: 0.45, r: 0.8 }) }, g);
    for (let i = 0; i < (n || 7); i++) C(g, -140 + R(i, 1) * 280, -140 + R(i, 2) * 280, 14 + R(i, 3) * 34, bok || '#fff', { opacity: 0.1 + R(i, 4) * 0.14, filter: BL(4) });
  }
  /* afgeronde zeshoekcellen */
  function hexen(g, r, vul, rand, opt) {
    opt = opt || {}; const w = opt.w || 170, h = opt.h || 170, sw = opt.sw || 2.2;
    const hx = (cx, cy, rr) => { let d = ''; for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k + Math.PI / 6; d += (k ? 'L' : 'M') + (cx + Math.cos(a) * rr).toFixed(1) + ' ' + (cy + Math.sin(a) * rr).toFixed(1); } return d + 'Z'; };
    let i = 0;
    for (let y = -h, rij = 0; y <= h; y += r * 1.5, rij++) for (let x = -w; x <= w; x += r * 1.732) {
      const cx = x + (rij % 2 ? r * 0.866 : 0) + (R(i, 7) - 0.5) * (opt.jit || 0), cy = y + (R(i, 8) - 0.5) * (opt.jit || 0);
      P(g, hx(cx, cy, r * 0.93), typeof vul === 'function' ? vul(i) : vul, { stroke: rand, 'stroke-width': sw, 'stroke-linejoin': 'round' });
      if (opt.elke) opt.elke(cx, cy, i); i++;
    }
  }
  const bladgroen = (g, x, y, s, rot, i) => {
    El(g, x, y, 7 * s, 4.4 * s, grad('r', '#b8f08a', '#2e8b3a'), { transform: `rotate(${rot} ${x} ${y})`, stroke: '#1f6d2c', 'stroke-width': 0.8 * s, 'stroke-opacity': 0.5 });
    El(g, x - 1.8 * s, y - 1.4 * s, 2.6 * s, 1.2 * s, '#fff', { opacity: 0.45, transform: `rotate(${rot} ${x} ${y})` });
  };

  const A = {};

  /* ===================== BLAD ===================== */
  A.blad = [
    g => {
      scene(g, '#dff3c4', '#86b96a', '#ffffff');
      const blad = 'M0 125 C-40 110 -112 60 -104 -10 C-98 -70 -45 -112 0 -128 C45 -112 98 -70 104 -10 C112 60 40 110 0 125Z';
      schaduw(g, blad, 7, 11, 0.32);
      P(g, blad, grad('l', '#a6e07a', '#2d8a3d', { x1: 0.2, y1: 0, x2: 0.6, y2: 1 }));
      P(g, 'M0 125 C-40 110 -112 60 -104 -10 C-98 -70 -45 -112 0 -128Z', '#14532d', { opacity: 0.13 });
      Ln(g, 'M0 124 L0 -112', '#effad7', 4.5, { opacity: 0.95 });
      for (let i = 0; i < 7; i++) { const y = 98 - i * 29; for (const s of [-1, 1]) Ln(g, `M0 ${y} Q${s * 38} ${y - 14} ${s * (86 - i * 7)} ${y - 44}`, '#effad7', 2.2, { opacity: 0.7 }); }
      Ln(g, 'M0 125 q3 14 10 24', '#8a6b3a', 5);
      gloss(g, -42, -44, 34, 66, 0.22, -22);
      for (let i = 0; i < 4; i++) C(g, -80 + i * 50, 140 - (i % 2) * 6, 3, '#fff', { opacity: 0.4 });
    },
    g => {
      /* doorsnede: huid, palissadecellen, sponscellen */
      E('rect', { x: -160, y: -160, width: 320, height: 320, fill: '#e9f5d8' }, g);
      E('rect', { x: -160, y: -118, width: 320, height: 18, fill: grad('l', '#ffffff', '#d7ecc0') }, g);
      for (let i = -8; i <= 8; i++) P(g, `M${i * 20 - 10} -118 h20 v18 h-20Z`, 'none', { stroke: '#a9cf8c', 'stroke-width': 1.5 });
      for (let i = -8; i <= 8; i++) {
        const x = i * 20 + 1;
        E('rect', { x: x - 8, y: -96, width: 16, height: 70, rx: 8, fill: grad('l', '#8ddc6a', '#2f9a43'), stroke: '#1e7a30', 'stroke-width': 1.2, 'stroke-opacity': 0.5 }, g);
        for (let k = 0; k < 4; k++) bladgroen(g, x + (R(i + 20, k) - 0.5) * 6, -86 + k * 17 + R(i + 20, k + 9) * 5, 0.75, 90 * R(i + 9, k));
      }
      for (let i = 0; i < 26; i++) {
        const cx = -140 + (i % 9) * 34 + (Math.floor(i / 9) % 2 ? 17 : 0) + (R(i, 1) - 0.5) * 12, cy = -6 + Math.floor(i / 9) * 38 + (R(i, 2) - 0.5) * 12;
        El(g, cx, cy, 17 + R(i, 3) * 6, 13 + R(i, 4) * 4, grad('r', '#a7e57e', '#3a9c4a'), { stroke: '#1e7a30', 'stroke-width': 1.2, 'stroke-opacity': 0.45 });
        bladgroen(g, cx - 4, cy - 1, 0.85, 20); bladgroen(g, cx + 5, cy + 3, 0.7, -30);
      }
      E('rect', { x: -160, y: 108, width: 320, height: 16, fill: grad('l', '#d7ecc0', '#ffffff') }, g);
      for (let i = -3; i <= 3; i++) P(g, `M${i * 44 - 12} 108 q12 -16 24 0Z`, '#fff3b0', { opacity: 0.9 });
    },
    g => {
      scene(g, '#f1f9e4', '#c9e6a8', '#fff', 3);
      hexen(g, 48, i => grad('r', '#e7f6d3', '#b9deA0'), '#7fb36a', {
        jit: 10, sw: 3, elke: (cx, cy, i) => {
          for (let k = 0; k < 9; k++) bladgroen(g, cx + (R(i * 9 + k, 1) - 0.5) * 56, cy + (R(i * 9 + k, 2) - 0.5) * 46, 1.5, R(i * 9 + k, 3) * 180);
          C(g, cx + (R(i, 5) - 0.5) * 20, cy + (R(i, 6) - 0.5) * 20, 7, grad('r', '#d8c7ff', '#7d62c8'), { opacity: 0.8 });
        }
      });
      /* huidmondje */
      const gc = (s) => P(g, `M${s * 4} -6 C${s * 4} -44 ${s * 38} -46 ${s * 38} -4 C${s * 38} 36 ${s * 4} 40 ${s * 4} 6 C${s * 14} 2 ${s * 14} -2 ${s * 4} -6Z`, grad('r', '#fff0a0', '#e0a81c'), { stroke: '#b9860f', 'stroke-width': 2.4, opacity: 0.97 });
      schaduw(g, 'M-40 -6 a40 40 0 1 0 80 0 a40 40 0 1 0 -80 0Z', 3, 5, 0.25);
      gc(-1); gc(1);
      El(g, 0, 0, 3, 14, '#3a2a05', { opacity: 0.7 });
      gloss(g, -18, -18, 8, 18, 0.5, 20);
    }
  ];

  /* ===================== NAALD ===================== */
  A.naald = [
    g => {
      scene(g, '#cfe8e0', '#4f8f84', '#fff');
      const takje = 'M-6 140 C-4 60 -3 0 0 -30 L6 -30 C8 0 8 60 6 140Z';
      schaduw(g, takje, 8, 8, 0.25);
      P(g, takje, grad('l', '#9b7448', '#5e4126', { x1: 0, y1: 0, x2: 1, y2: 0 }));
      for (let paar = 0; paar < 6; paar++) {
        const y = 100 - paar * 26;
        for (const s of [-1, 1]) for (let k = 0; k < 2; k++) {
          const hoek = s * (22 + k * 16 + paar * 1.5), len = 118 - paar * 8;
          const x2 = Math.sin(hoek * Math.PI / 180) * len, y2 = y - Math.cos(hoek * Math.PI / 180) * len * 0.8;
          Ln(g, `M0 ${y} L${x2.toFixed(1)} ${y2.toFixed(1)}`, '#0b3d35', 7, { opacity: 0.2, transform: 'translate(4 6)', filter: BL(2) });
          Ln(g, `M0 ${y} L${x2.toFixed(1)} ${y2.toFixed(1)}`, grad('l', '#4fa08a', '#0f6a58', { x1: 0, y1: 0, x2: 1, y2: 1 }, '#2f8c76'), 6);
          Ln(g, `M0 ${y} L${(x2 * 0.8).toFixed(1)} ${(y - (y - y2) * 0.8).toFixed(1)}`, '#b8efe0', 1.6, { opacity: 0.6, transform: 'translate(-1.2 -1.2)' });
        }
      }
    },
    g => {
      /* halfronde doorsnede van een den-naald */
      E('rect', { x: -160, y: -160, width: 320, height: 320, fill: grad('r', '#e9f7f3', '#bfe3da', { cx: 0.5, cy: 0.5, r: 0.8 }) }, g);
      const vorm = 'M-118 40 A118 118 0 0 1 118 40 Z';
      schaduw(g, vorm, 0, 10, 0.2);
      P(g, vorm, grad('l', '#6fc7a8', '#2c8f78'), { stroke: '#1d6f5c', 'stroke-width': 5 });
      P(g, 'M-104 34 A104 104 0 0 1 104 34 Z', grad('l', '#b8ecd2', '#6cc3a3'), { stroke: '#e8fff6', 'stroke-width': 3, 'stroke-opacity': 0.8 });
      for (let i = 0; i < 22; i++) { const a = Math.PI + (i + 0.5) / 22 * Math.PI, rr = 78 + (i % 2) * 8; C(g, Math.cos(a) * rr, 40 + Math.sin(a) * rr * 0.95, 9, grad('r', '#9ef0b0', '#2f9a52'), { stroke: '#1d6f3a', 'stroke-width': 1, 'stroke-opacity': 0.5 }); }
      for (let i = 0; i < 12; i++) { const a = Math.PI + (i + 0.5) / 12 * Math.PI; C(g, Math.cos(a) * 52, 40 + Math.sin(a) * 52, 8, grad('r', '#d6f9dc', '#70c88a'), { opacity: 0.9 }); }
      El(g, 0, 18, 34, 16, grad('r', '#fff7d0', '#e6b73c'), { stroke: '#c89116', 'stroke-width': 2 });
      for (const x of [-12, 12]) C(g, x, 18, 7, grad('r', '#ffe8a0', '#d8a028'), { opacity: 0.9 });
      gloss(g, -50, -20, 36, 8, 0.4, -30);
    },
    g => {
      scene(g, '#d8f2ec', '#8fcfc0', '#fff', 3);
      hexen(g, 34, i => grad('r', '#f1fcf8', '#a8dccb'), '#4fae96', { jit: 8, sw: 2.5, elke: (cx, cy, i) => { if (i % 2) bladgroen(g, cx, cy, 1.4, R(i, 3) * 180); } });
      /* harsgang */
      C(g, 0, 0, 62, '#10665a', { opacity: 0.25, filter: BL(6) });
      C(g, 0, 0, 54, grad('r', '#fff3b8', '#d9951c'), { stroke: '#a9700e', 'stroke-width': 4 });
      for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; C(g, Math.cos(a) * 36, Math.sin(a) * 36, 11, grad('r', '#fffbe0', '#f0b838'), { stroke: '#c8901a', 'stroke-width': 1.2, opacity: 0.95 }); }
      C(g, 0, 0, 22, grad('r', '#ffe6a0', '#e0a020'), { opacity: 0.9 });
      gloss(g, -18, -22, 16, 8, 0.7, -35);
    }
  ];

  /* ===================== VLIEGENZWAM ===================== */
  const gras = (g, n, breed, y, kleurA, kleurB) => { for (let i = 0; i < n; i++) { const x = -breed + i * (breed * 2 / n) + R(i, 1) * 10; P(g, `M${x} ${y} Q${x + (R(i, 2) - 0.5) * 30} ${y - 40 - R(i, 3) * 40} ${x + (R(i, 2) - 0.5) * 60} ${y - 70 - R(i, 3) * 40} Q${x + 8} ${y - 30} ${x + 12} ${y}Z`, grad('l', kleurA, kleurB), { opacity: 0.95 }); } };
  A.vliegenzwam = [
    g => {
      scene(g, '#c9e6c0', '#5d8f58', '#fff');
      El(g, 0, 118, 120, 22, '#1f3d1c', { opacity: 0.25, filter: BL(6) });
      const steel = 'M-17 -10 C-14 40 -22 92 -30 118 L30 118 C22 92 14 40 17 -10Z';
      P(g, steel, grad('l', '#f6efe2', '#cdbf9f', { x1: 0, y1: 0, x2: 1, y2: 0 }, '#fffaf0'));
      P(g, 'M-20 12 Q0 32 20 12 L24 30 Q0 50 -24 30Z', '#fff', { opacity: 0.85 });
      const hoed = 'M-118 20 C-120 -70 -60 -110 0 -110 C60 -110 120 -70 118 20 C60 40 -60 40 -118 20Z';
      schaduw(g, hoed, 0, 12, 0.3);
      P(g, hoed, grad('r', '#ff6a52', '#b3171a', { cx: 0.35, cy: 0.25, r: 0.9 }));
      P(g, 'M-118 20 C-60 40 60 40 118 20 L112 32 C60 52 -60 52 -112 32Z', '#7a0e12', { opacity: 0.55 });
      [[-60, -52, 11], [-18, -76, 13], [34, -66, 12], [72, -30, 10], [-86, -14, 8], [10, -34, 9], [-40, -16, 7], [52, -2, 8], [90, 2, 6], [-4, 6, 6]].forEach(([x, y, r]) => { El(g, x, y, r, r * 0.8, '#fff', { opacity: 0.95 }); El(g, x - r * 0.3, y - r * 0.3, r * 0.4, r * 0.25, '#fff', { opacity: 0.6, filter: BL(2) }); });
      gloss(g, -48, -78, 42, 14, 0.5, -25);
      gras(g, 14, 140, 150, '#6bbf5a', '#2f7a34');
    },
    g => {
      /* hoedhuid in doorsnede: huid met witte schilfers, daaronder vleeslaag */
      E('rect', { x: -160, y: -160, width: 320, height: 320, fill: '#fff1d6' }, g);
      E('rect', { x: -160, y: -160, width: 320, height: 320, fill: grad('l', '#fff9ec', '#ffe0b0') }, g);
      P(g, 'M-160 -70 C-100 -90 -40 -60 0 -72 C60 -86 110 -64 160 -80 L160 -20 C100 -6 40 -34 0 -24 C-60 -12 -110 -34 -160 -22Z', grad('l', '#ff7a5f', '#c21f1f'));
      for (let i = 0; i < 9; i++) { const x = -140 + i * 34 + R(i, 1) * 8; P(g, `M${x - 14} -66 L${x} ${-100 - R(i, 2) * 10} L${x + 14} -66Z`, grad('l', '#ffffff', '#e8e2d6'), { stroke: '#d8cfbf', 'stroke-width': 1 }); }
      for (let r = 0; r < 4; r++) for (let k = -6; k <= 6; k++) { const cx = k * 24 + (r % 2 ? 12 : 0), cy = -2 + r * 28; El(g, cx, cy, 14, 10, grad('r', '#fff6e4', '#f3cfa0'), { stroke: '#e0b27a', 'stroke-width': 1.2, 'stroke-opacity': 0.7 }); }
      for (let r = 0; r < 3; r++) for (let k = -6; k <= 6; k++) C(g, k * 24 + (r % 2 ? 12 : 0), 20 + r * 28 + 60, 3, '#e8b27a', { opacity: 0.5 });
      gloss(g, -40, -80, 60, 6, 0.4, -4);
    },
    g => {
      scene(g, '#fff0d6', '#f0c88e', '#fff', 3);
      for (let i = -3; i <= 3; i++) {
        const x = i * 42;
        P(g, `M${x - 17} 140 L${x - 10} 20 Q${x} -26 ${x + 10} 20 L${x + 17} 140Z`, grad('l', '#fff4e0', '#f0c07a', { x1: 0, y1: 0, x2: 1, y2: 0 }), { stroke: '#c98a3a', 'stroke-width': 1.5, 'stroke-opacity': 0.6 });
        for (const s of [-1, 1]) for (let k = 0; k < 2; k++) { const sx = x + s * (k ? 7 : 3), sy = -26 + k * 3; Ln(g, `M${sx} ${sy} L${sx + s * 6} ${sy - 18}`, '#c98a3a', 2); El(g, sx + s * 7, sy - 22, 4.2, 6, grad('r', '#ffffff', '#c9c0b0'), { transform: `rotate(${s * 20} ${sx + s * 7} ${sy - 22})`, stroke: '#a89878', 'stroke-width': 0.8 }); }
      }
      for (let i = 0; i < 14; i++) C(g, -130 + R(i, 1) * 260, 40 + R(i, 2) * 90, 3, '#ffffff', { opacity: 0.6 });
    }
  ];

  /* ===================== NEVELZWAM ===================== */
  A.nevelzwam = [
    g => {
      scene(g, '#d8e8c8', '#6f8f5c', '#fff');
      El(g, 0, 40, 112, 62, '#2d4a22', { opacity: 0.16, filter: BL(6) });
      Ln(g, 'M-110 40 a110 56 0 1 0 220 0 a110 56 0 1 0 -220 0', '#a8c87a', 2, { opacity: 0.5, 'stroke-dasharray': '3 7' });
      const rij = [];
      for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + 0.2; rij.push({ x: Math.cos(a) * 96, y: 40 + Math.sin(a) * 50, s: 0.8 + (Math.sin(a) + 1) * 0.28 }); }
      rij.sort((p, q) => p.y - q.y).forEach(({ x, y, s }) => {
        schaduw(g, `M${x - 18 * s} ${y + 2} a${18 * s} ${6 * s} 0 1 0 ${36 * s} 0Z`, 3, 4, 0.25);
        P(g, `M${x - 4 * s} ${y + 2} L${x - 3 * s} ${y - 20 * s} L${x + 3 * s} ${y - 20 * s} L${x + 4 * s} ${y + 2}Z`, grad('l', '#f1ead8', '#c8bfa4'));
        P(g, `M${x - 22 * s} ${y - 17 * s} C${x - 20 * s} ${y - 40 * s} ${x + 20 * s} ${y - 40 * s} ${x + 22 * s} ${y - 17 * s} Q${x} ${y - 10 * s} ${x - 22 * s} ${y - 17 * s}Z`, grad('r', '#c8c2b4', '#80786a', { cx: 0.4, cy: 0.25, r: 0.9 }));
        El(g, x - 7 * s, y - 31 * s, 8 * s, 2.6 * s, '#fff', { opacity: 0.5, filter: BL(2) });
      });
    },
    g => {
      /* plaatjes onder de hoed */
      E('rect', { x: -160, y: -160, width: 320, height: 320, fill: grad('r', '#e6e0d0', '#a9a291', { cx: 0.5, cy: 0.5, r: 0.75 }) }, g);
      C(g, 0, 0, 122, '#3e3a30', { opacity: 0.3, filter: BL(6), transform: 'translate(4 8)' });
      C(g, 0, 0, 120, grad('r', '#d8d2c2', '#8a8472'));
      for (let i = 0; i < 64; i++) { const a = i / 64 * 6.283, w = 0.7 + R(i, 1) * 0.6; Ln(g, `M${Math.cos(a) * 16} ${Math.sin(a) * 16} L${Math.cos(a + 0.012) * 116} ${Math.sin(a + 0.012) * 116}`, i % 2 ? '#f2ede0' : '#9b9482', w * 2.2, { opacity: 0.9 }); }
      C(g, 0, 0, 18, grad('r', '#efe9d8', '#b5ad98'), { stroke: '#8a8472', 'stroke-width': 1.5 });
      C(g, 0, 0, 120, 'none', { stroke: '#f6f2e6', 'stroke-width': 4, 'stroke-opacity': 0.8 });
      gloss(g, -40, -60, 50, 12, 0.35, -35);
    },
    g => {
      /* schimmeldraden (hyfen) */
      scene(g, '#2f3a2a', '#171d14', '#6a8a5a', 5);
      for (let i = 0; i < 18; i++) {
        let x = -160 + R(i, 1) * 320, y = -160 + R(i, 2) * 320, a = R(i, 3) * 6.283, d = '';
        for (let k = 0; k < 8; k++) { d += (k ? 'L' : 'M') + x.toFixed(0) + ' ' + y.toFixed(0); a += (R(i * 8 + k, 5) - 0.5) * 1.1; x += Math.cos(a) * 38; y += Math.sin(a) * 38; }
        Ln(g, d, '#a8d890', 9, { opacity: 0.12, filter: BL(2) });
        Ln(g, d, '#e9f6df', 3.4);
        Ln(g, d, '#ffffff', 1, { opacity: 0.7 });
        for (let k = 0; k < 3; k++) { const px = -150 + R(i * 3 + k, 6) * 300, py = -150 + R(i * 3 + k, 7) * 300; C(g, px, py, 3, '#bfe8a8', { opacity: 0.8 }); }
      }
      for (let i = 0; i < 24; i++) C(g, -150 + R(i, 11) * 300, -150 + R(i, 12) * 300, 1.5 + R(i, 13) * 2, '#d6f0c4', { opacity: 0.55 });
    }
  ];

  /* ===================== ELFENBANKJE ===================== */
  A.elfenbankje = [
    g => {
      scene(g, '#d5c8a8', '#6f5a3c', '#fff');
      const stam = 'M-40 -160 L40 -160 L48 160 L-48 160Z';
      P(g, stam, grad('l', '#6b4f33', '#2e2113', { x1: 0, y1: 0, x2: 1, y2: 0 }, '#4a3622'));
      for (let i = 0; i < 9; i++) Ln(g, `M${-34 + i * 9} -160 Q${-30 + i * 9 + (i % 2 ? 5 : -5)} 0 ${-38 + i * 10} 160`, '#1a120a', 1.4, { opacity: 0.5 });
      [[-30, -70, 0.9], [20, -5, 1.1], [-26, 70, 1]].forEach(([x, y, s], k) => {
        const d = `M${x} ${y} C${x + 25 * s} ${y - 30 * s} ${x + 85 * s} ${y - 28 * s} ${x + 100 * s} ${y + 6 * s} C${x + 70 * s} ${y + 18 * s} ${x + 30 * s} ${y + 16 * s} ${x} ${y + 12 * s}Z`;
        schaduw(g, d, 4, 8, 0.3);
        P(g, d, grad('l', '#e8c9a0', '#8c6a46', null, '#b8895a'));
        for (let b = 1; b < 5; b++) Ln(g, `M${x + 10 * s} ${y + 12 * s - b * 4.2 * s} C${x + 35 * s} ${y - 22 * s + b * 3 * s} ${x + 75 * s} ${y - 20 * s + b * 3 * s} ${x + (96 - b * 3) * s} ${y + 6 * s}`, b % 2 ? '#5b4020' : '#f0d9b4', 1.8, { opacity: 0.6 });
        P(g, `M${x + 6 * s} ${y + 12 * s} C${x + 30 * s} ${y + 18 * s} ${x + 70 * s} ${y + 20 * s} ${x + 100 * s} ${y + 6 * s} L${x + 100 * s} ${y + 11 * s} C${x + 70 * s} ${y + 26 * s} ${x + 30 * s} ${y + 22 * s} ${x + 6 * s} ${y + 16 * s}Z`, '#f8efe0', { opacity: 0.95 });
      });
    },
    g => {
      /* poriën aan de onderkant */
      E('rect', { x: -160, y: -160, width: 320, height: 320, fill: grad('l', '#f5ead2', '#dcc79c') }, g);
      hexen(g, 15, i => grad('r', '#fff8e8', '#e6d1a6'), '#c4a468', { jit: 2, sw: 1.6, elke: (cx, cy, i) => { C(g, cx, cy, 6, grad('r', '#6b5030', '#2c1f10'), { opacity: 0.9 }); C(g, cx - 1, cy - 1.5, 1.6, '#fff', { opacity: 0.35 }); } });
      gloss(g, -50, -60, 70, 14, 0.3, -30);
    },
    g => {
      scene(g, '#f6ebd4', '#c9ae80', '#fff', 3);
      for (let i = 0; i < 24; i++) {
        const x = -170 + R(i, 1) * 340, y = -150 + R(i, 2) * 300, a = (R(i, 3) - 0.5) * 70, len = 90 + R(i, 4) * 60;
        const t = `rotate(${a} ${x} ${y})`;
        E('rect', { x: x - len / 2, y: y - 7, width: len, height: 14, rx: 7, fill: grad('l', '#fffaf0', '#dbc08c'), stroke: '#a88848', 'stroke-width': 1.4, 'stroke-opacity': 0.7, transform: t }, g);
        E('rect', { x: x - len / 2 + 4, y: y - 3.5, width: len - 8, height: 4, rx: 2, fill: '#fff', opacity: 0.55, transform: t }, g);
        const kx = x + (R(i, 5) - 0.5) * len * 0.6;
        E('line', { x1: kx, y1: y - 7, x2: kx, y2: y + 7, stroke: '#a88848', 'stroke-width': 1.2, opacity: 0.6, transform: t }, g);
      }
    }
  ];

  /* ===================== ZWEEFVLIEG ===================== */
  A.zweefvlieg = [
    g => {
      scene(g, '#ffe9a8', '#e8a73a', '#fff');
      const vleugel = (s) => { const d = `M${s * 12} -16 C${s * 60} -90 ${s * 128} -78 ${s * 118} -34 C${s * 108} -2 ${s * 50} 0 ${s * 12} -6Z`; schaduw(g, d, 4, 8, 0.18); P(g, d, grad('l', '#ffffff', '#bfdcee'), { opacity: 0.6, stroke: '#9bbcd0', 'stroke-width': 1.2 }); for (let k = 0; k < 4; k++) Ln(g, `M${s * 14} -12 Q${s * (50 + k * 18)} ${-50 - k * 6} ${s * (96 + k * 6)} ${-62 + k * 14}`, '#7fa6bb', 1, { opacity: 0.6 }); };
      vleugel(-1); vleugel(1);
      const lijf = 'M0 -4 C30 -2 36 40 26 86 C20 120 -20 120 -26 86 C-36 40 -30 -2 0 -4Z';
      schaduw(g, lijf, 6, 10, 0.3);
      P(g, lijf, grad('l', '#ffd23c', '#e09a10', { x1: 0, y1: 0, x2: 1, y2: 0 }, '#ffe066'));
      for (const y of [28, 56, 84]) P(g, `M-34 ${y} Q0 ${y + 12} 34 ${y} L34 ${y + 12} Q0 ${y + 24} -34 ${y + 12}Z`, grad('l', '#3a2a14', '#14100a'), { opacity: 0.92 });
      P(g, lijf, 'none', { stroke: '#8a5a08', 'stroke-width': 1.5, 'stroke-opacity': 0.5 });
      P(g, 'M0 -34 C28 -34 36 -4 30 14 C14 22 -14 22 -30 14 C-36 -4 -28 -34 0 -34Z', grad('r', '#5a4630', '#1f160c'));
      El(g, -9, -14, 3, 9, '#fff', { opacity: 0.3, transform: 'rotate(15 -9 -14)' });
      P(g, 'M-26 -48 C-34 -80 -8 -92 0 -72 C8 -92 34 -80 26 -48 C14 -34 -14 -34 -26 -48Z', grad('r', '#ff6a30', '#8a2208'));
      C(g, -15, -64, 8, grad('r', '#ffb07a', '#b83a10'), { opacity: 0.9 }); C(g, 15, -64, 8, grad('r', '#ffb07a', '#b83a10'), { opacity: 0.9 });
      gloss(g, -12, -72, 6, 4, 0.75);
      Ln(g, 'M-6 -86 Q-14 -112 -28 -118', '#2a1c0c', 2); Ln(g, 'M6 -86 Q14 -112 28 -118', '#2a1c0c', 2);
    },
    g => {
      /* facetoog */
      E('rect', { x: -160, y: -160, width: 320, height: 320, fill: grad('r', '#ffe0b0', '#c87a2a', { cx: 0.5, cy: 0.5, r: 0.8 }) }, g);
      C(g, 4, 8, 122, '#3a1004', { opacity: 0.4, filter: BL(6) });
      C(g, 0, 0, 120, grad('r', '#e0643a', '#4e1608', { cx: 0.35, cy: 0.3, r: 0.85 }));
      hexen(g, 11, i => 'none', '#ffb890', { w: 125, h: 125, sw: 0.9 });
      for (let i = 0; i < 12; i++) El(g, -60 + R(i, 1) * 120, -60 + R(i, 2) * 120, 12, 5, '#fff', { opacity: 0.08 });
      C(g, 0, 0, 120, 'none', { stroke: '#2a0a02', 'stroke-width': 6 });
      gloss(g, -42, -56, 36, 18, 0.65, -35);
      C(g, 52, 44, 5, '#fff', { opacity: 0.6, filter: BL(2) });
    },
    g => {
      scene(g, '#fde3cc', '#e0a078', '#fff', 3);
      hexen(g, 42, i => grad('r', '#ffd5b5', '#c9693a'), '#8c3a14', { jit: 0, sw: 3, w: 190, h: 190, elke: (cx, cy, i) => {
        C(g, cx, cy, 24, '#fff4ea', { opacity: 0.95, stroke: '#e8b898', 'stroke-width': 2 });
        C(g, cx, cy, 24, grad('r', '#ffffff', '#f2c7a6'), { opacity: 0.9 });
        C(g, cx, cy, 8, grad('r', '#8a3a14', '#3a1204'));
        C(g, cx - 9, cy - 10, 5, '#fff', { opacity: 0.85 });
      } });
    }
  ];

  /* ===================== LIBEL ===================== */
  const vleugelnet = (g, x0, y0, x1, y1, hoek) => {
    const dx = x1 - x0, dy = y1 - y0;
    for (let i = 0; i <= 12; i++) { const t = i / 12; Ln(g, `M${x0 + dx * t} ${y0 + dy * t - 24} q${dx * 0.04} 24 0 48`, '#3a86a8', 1.2, { opacity: 0.55 }); }
  };
  A.libel = [
    g => {
      scene(g, '#d6f1fb', '#5faed0', '#fff');
      for (let i = 0; i < 6; i++) Ln(g, `M${-150 + i * 60} 160 Q${-140 + i * 60} 110 ${-150 + i * 60 + (R(i, 1) - 0.5) * 20} 70`, '#2f7a4c', 4, { opacity: 0.55 });
      const vl = (x, s, hoek, len) => {
        const gg = E('g', { transform: `translate(${x} 0) scale(1 ${s}) rotate(${hoek})` }, g);
        const d = `M-3 0 C-20 -30 -22 ${-len * 0.8} -4 ${-len} C16 ${-len * 0.8} 22 -30 6 0Z`;
        P(gg, d, '#10405a', { opacity: 0.18, transform: 'translate(5 6)', filter: BL(2) });
        P(gg, d, grad('l', '#ffffff', '#a9d4e6'), { opacity: 0.62, stroke: '#6fa6c0', 'stroke-width': 1.2 });
        Ln(gg, `M-2 -2 C-8 -40 -8 ${-len * 0.8} -3 ${-len + 6}`, '#2f7f9f', 1.6, { opacity: 0.8 });
        for (let k = 1; k < 9; k++) { const yy = -k * len / 9.5; Ln(gg, `M-6 ${yy} L10 ${yy - 3}`, '#4a8fae', 0.8, { opacity: 0.6 }); }
        P(gg, `M-2 ${-len + 14} l6 -1 l1 14 l-6 1Z`, '#22404f', { opacity: 0.95 });
      };
      vl(-44, 1, -10, 124); vl(-44, -1, -10, 124); vl(-8, 1, 8, 116); vl(-8, -1, 8, 116);
      const lijf = 'M-92 0 C-70 -9 60 -7 100 -3 C108 -2 108 2 100 3 C60 7 -70 9 -92 0Z';
      Ln(g, 'M-92 0 L100 0', '#0f3a52', 12, { opacity: 0.2, filter: BL(4), transform: 'translate(3 12)' });
      P(g, lijf, grad('l', '#6fd8f2', '#1d6fa6', { x1: 0, y1: 0, x2: 0, y2: 1 }));
      for (let i = 0; i < 8; i++) E('rect', { x: -40 + i * 18, y: -6, width: 3, height: 12, fill: '#0e3e63', opacity: 0.55 }, g);
      C(g, -98, 0, 14, grad('r', '#b8f0ff', '#1d6fa6')); C(g, -104, -4, 8, grad('r', '#6fe0ff', '#0d5e8a'));
      gloss(g, -104, -8, 4, 3, 0.9);
      P(g, 'M-55 -8 C-40 -20 -20 -22 -8 -8Z', grad('l', '#4a8aa8', '#16506f'));
    },
    g => {
      scene(g, '#f1fbff', '#c5e6f2', '#fff', 3);
            for (let y = -120; y <= 130; y += 40) Ln(g, `M-170 ${y} C-60 ${y - 14} 60 ${y + 14} 170 ${y}`, '#2f7fa0', 3.2, { opacity: 0.85 });
      for (let x = -150; x <= 150; x += 30) for (let y = -120; y < 130; y += 40) Ln(g, `M${x + (y % 80 ? 8 : 0)} ${y} q4 20 0 40`, '#3a8cae', 1.8, { opacity: 0.65 });
      for (let i = 0; i < 70; i++) { const x = -165 + R(i, 1) * 330, y = -125 + R(i, 2) * 250; Ln(g, `M${x} ${y} l${(R(i, 3) - 0.5) * 20} ${(R(i, 4) - 0.5) * 20}`, '#2f7fa0', 1.2, { opacity: 0.6 }); }
      P(g, 'M80 -60 L128 -62 L130 -34 L82 -32Z', grad('l', '#2c3e50', '#0b1620'));
      gloss(g, -60, -70, 80, 10, 0.5, -8);
    },
    g => {
      scene(g, '#f4fbfe', '#b8dcea', '#fff', 3);
      for (const y of [-80, 90]) { Ln(g, `M-170 ${y} L170 ${y}`, '#1d6f93', 36, { opacity: 0.12, filter: BL(6), transform: 'translate(0 8)' }); }
      /* nerf als holle buis met haartjes */
      const buis = (y, h) => { E('rect', { x: -170, y: y - h / 2, width: 340, height: h, rx: h / 2, fill: grad('l', '#9fd3e8', '#2f7fa0', null, '#5ab0cf') }, g); E('rect', { x: -170, y: y - h / 2 + 5, width: 340, height: h * 0.28, rx: 6, fill: '#fff', opacity: 0.45 }, g); E('rect', { x: -170, y: y - h * 0.2, width: 340, height: h * 0.4, rx: 6, fill: '#0f3d56', opacity: 0.35 }, g); for (let i = -9; i <= 9; i++) { for (const s of [-1, 1]) Ln(g, `M${i * 18 + 4} ${y + s * h / 2} q${s * 3} ${s * 14} ${s * 9} ${s * 20}`, '#2f7fa0', 1.8, { opacity: 0.85 }); } };
      buis(-10, 56);
      for (let i = -3; i <= 3; i++) Ln(g, `M${i * 46} 18 L${i * 46 + 6} 140`, '#3a8cae', 14, { opacity: 0.55 });
      for (let i = -3; i <= 3; i++) Ln(g, `M${i * 46 - 3} 20 L${i * 46 + 3} 138`, '#cfeaf5', 3, { opacity: 0.8 });
    }
  ];

  /* ===================== WATERTOR ===================== */
  A.watertor = [
    g => {
      E('rect', { x: -160, y: -160, width: 320, height: 320, fill: grad('l', '#9fdcf0', '#1f78a0') }, g);
      for (let i = 0; i < 8; i++) Ln(g, `M${-150 + R(i, 1) * 60} ${-130 + i * 36} q40 -10 80 0 t80 0`, '#fff', 2, { opacity: 0.25 });
      for (let i = 0; i < 6; i++) C(g, -120 + R(i, 3) * 240, -120 + R(i, 4) * 240, 3 + R(i, 5) * 5, '#fff', { opacity: 0.35 });
      /* achterpoten */
      for (const s of [-1, 1]) { Ln(g, `M${s * 22} 42 Q${s * 70} 70 ${s * 66} 120`, '#3a2a14', 7); P(g, `M${s * 66} 120 q${s * 24} -10 ${s * 38} 14 q${s * -20} 10 ${s * -38} 6Z`, '#5a4220'); for (let k = 0; k < 7; k++) Ln(g, `M${s * (68 + k * 5)} ${118 + k * 1.5} l${s * 8} ${10}`, '#8a6a3a', 1.2); }
      for (const s of [-1, 1]) { Ln(g, `M${s * 30} -10 Q${s * 66} 0 ${s * 74} 28`, '#3a2a14', 5); Ln(g, `M${s * 26} 14 Q${s * 62} 24 ${s * 64} 50`, '#3a2a14', 5); }
      const lijf = 'M0 -88 C58 -88 76 -30 72 20 C66 84 30 112 0 112 C-30 112 -66 84 -72 20 C-76 -30 -58 -88 0 -88Z';
      schaduw(g, lijf, 8, 14, 0.4);
      P(g, lijf, grad('l', '#f4d23a', '#b88a10'));
      P(g, 'M0 -80 C48 -80 66 -30 62 18 C56 76 26 102 0 102 C-26 102 -56 76 -62 18 C-66 -30 -48 -80 0 -80Z', grad('r', '#4a4030', '#0e0c08', { cx: 0.38, cy: 0.28, r: 0.9 }));
      Ln(g, 'M0 -78 L0 100', '#000', 1.2, { opacity: 0.5 });
      El(g, -26, -34, 8, 36, '#fff', { opacity: 0.28, transform: 'rotate(8 -26 -34)', filter: BL(2) });
      P(g, 'M-34 -94 C-34 -122 34 -122 34 -94 C20 -86 -20 -86 -34 -94Z', grad('r', '#5a4a30', '#14100a'));
      C(g, -18, -102, 7, grad('r', '#ffdf80', '#a0700a')); C(g, 18, -102, 7, grad('r', '#ffdf80', '#a0700a'));
    },
    g => {
      /* achterpoot met franjes (roeispaan) */
      E('rect', { x: -160, y: -160, width: 320, height: 320, fill: grad('l', '#bfe8f6', '#5fb2d4') }, g);
      for (let i = 0; i < 12; i++) C(g, -150 + R(i, 1) * 300, -150 + R(i, 2) * 300, 3 + R(i, 3) * 4, '#fff', { opacity: 0.3 });
      Ln(g, 'M-170 -50 C-100 -40 -40 -20 20 -10', '#2a1d0c', 26, { opacity: 0.2, filter: BL(6), transform: 'translate(4 10)' });
      P(g, 'M-170 -60 C-100 -52 -40 -34 24 -24 L24 10 C-40 6 -100 -14 -170 -26Z', grad('l', '#7a5a30', '#2c1e0c'));
      for (let i = 0; i < 16; i++) { const x = -130 + i * 11; Ln(g, `M${x} ${-34 + i * 1.6} l-3 -10`, '#a58450', 1.5); }
      P(g, 'M24 -22 C70 -30 130 -14 150 24 C110 30 60 22 24 8Z', grad('l', '#6a4a24', '#2a1c0c'));
      for (let i = 0; i < 26; i++) { const t = i / 25, x = 40 + t * 106, y = -8 + Math.sin(t * 3) * 12 + t * 26; Ln(g, `M${x} ${y} Q${x + 12} ${y + 30} ${x + 4} ${y + 62}`, '#d2b27a', 1.6, { opacity: 0.9 }); Ln(g, `M${x} ${y} Q${x + 12} ${y + 30} ${x + 4} ${y + 62}`, '#fff', 0.5, { opacity: 0.7 }); }
      gloss(g, -70, -42, 60, 4, 0.5, 8);
    },
    g => {
      /* luchtbel met haartjes */
      E('rect', { x: -160, y: -160, width: 320, height: 320, fill: grad('r', '#2a8fb8', '#0b3d5a', { cx: 0.5, cy: 0.5, r: 0.8 }) }, g);
      P(g, 'M-170 150 L170 150 L170 110 C100 90 -100 90 -170 110Z', grad('l', '#6a4a24', '#2a1c0c'));
      for (let i = -12; i <= 12; i++) { const x = i * 14; Ln(g, `M${x} 112 L${x + (R(i + 20, 1) - 0.5) * 12} 40`, '#d2b27a', 2.2, { opacity: 0.85 }); }
      const bel = 'M-120 40 C-130 -40 -70 -120 0 -120 C70 -120 130 -40 120 40 C110 80 60 100 0 100 C-60 100 -110 80 -120 40Z';
      P(g, bel, grad('r', '#f4fbff', '#8fcde4', { cx: 0.4, cy: 0.3, r: 0.9 }), { opacity: 0.5 });
      P(g, bel, 'none', { stroke: '#ffffff', 'stroke-width': 4, 'stroke-opacity': 0.8 });
      for (let i = -9; i <= 9; i++) { const x = i * 12.5; Ln(g, `M${x} 98 q${(R(i + 20, 2) - 0.5) * 8} -26 ${(R(i + 20, 3) - 0.5) * 10} -50`, '#e6c88a', 1.4, { opacity: 0.8 }); }
      gloss(g, -60, -70, 28, 14, 0.8, -35); C(g, 70, -20, 6, '#fff', { opacity: 0.7, filter: BL(2) });
      for (let i = 0; i < 6; i++) C(g, -150 + R(i, 7) * 300, -150 + R(i, 8) * 120, 4 + R(i, 9) * 6, '#fff', { opacity: 0.3, stroke: '#fff', 'stroke-opacity': 0.5 });
    }
  ];

  /* ===================== PAD ===================== */
  A.pad = [
    g => {
      scene(g, '#d6cfa8', '#6d6a3a', '#fff');
      for (let i = 0; i < 12; i++) P(g, `M${-150 + i * 26} 160 Q${-150 + i * 26 + (R(i, 1) - 0.5) * 24} 90 ${-150 + i * 26 + (R(i, 1) - 0.5) * 50} 50 Q${-150 + i * 26 + 10} 100 ${-150 + i * 26 + 14} 160Z`, grad('l', '#7fbf5a', '#2f6a2a'), { opacity: 0.8 });
      El(g, 0, 118, 112, 14, '#1d2a10', { opacity: 0.4, filter: BL(6) });
      /* achterpoot, voorpoot */
      P(g, 'M-96 104 C-120 112 -126 124 -100 126 L-72 124 L-70 108Z', grad('l', '#8a7440', '#4c3c1c'));
      P(g, 'M62 82 C70 106 74 114 62 120 L98 120 C100 112 90 104 86 80Z', grad('l', '#9a844f', '#5a4826'));
      const lijf = 'M-104 92 C-112 30 -70 -14 -10 -18 C46 -22 96 8 106 56 C112 92 92 112 44 114 L-58 114 C-88 114 -102 106 -104 92Z';
      P(g, lijf, grad('l', '#b5a064', '#5a4826', { x1: 0.2, y1: 0, x2: 0.4, y2: 1 }, '#8a7440'));
      P(g, 'M-74 102 C-50 78 40 78 84 102 L84 112 C40 116 -40 116 -74 112Z', '#e0d199', { opacity: 0.55 });
      El(g, -50, 62, 52, 34, grad('r', '#b8a368', '#5e4c2a'), { stroke: '#4e3e1e', 'stroke-width': 2, 'stroke-opacity': 0.5, transform: 'rotate(-18 -50 62)' });
      const kop = 'M44 -6 C54 -46 112 -56 132 -22 C142 -2 130 22 104 26 C80 30 54 22 44 -6Z';
      P(g, kop, grad('l', '#bda768', '#6a5628'));
      El(g, 66, -6, 17, 11, grad('r', '#8a7440', '#4a3a1a'), { opacity: 0.9, transform: 'rotate(30 66 -6)' });
      Ln(g, 'M60 16 C86 24 112 20 134 4', '#3a2a10', 2.2);
      C(g, 106, -16, 14, grad('r', '#7a6430', '#2a200c')); C(g, 106, -16, 11, grad('r', '#ffc060', '#c25a10')); El(g, 106, -16, 10.5, 3.4, '#0a0804'); C(g, 102, -21, 2.6, '#fff', { opacity: 0.85 });
      for (let i = 0; i < 34; i++) { const x = -92 + R(i, 1) * 180, y = -4 + R(i, 2) * 96; if (y > 78) continue; const r = 2.6 + R(i, 3) * 4; C(g, x + 1, y + 1.5, r, '#2a1f0a', { opacity: 0.35 }); C(g, x, y, r, grad('r', '#d8c488', '#7a6430')); C(g, x - r * 0.3, y - r * 0.35, r * 0.28, '#fff', { opacity: 0.6 }); }
      gloss(g, -30, 6, 56, 9, 0.25, -14);
    },
    g => {
      /* huid met wratjes */
      E('rect', { x: -160, y: -160, width: 320, height: 320, fill: grad('r', '#b9a36a', '#6c5a30', { cx: 0.5, cy: 0.5, r: 0.8 }) }, g);
      for (let i = 0; i < 46; i++) {
        const x = -140 + (i % 7) * 42 + (Math.floor(i / 7) % 2 ? 21 : 0) + (R(i, 1) - 0.5) * 14, y = -140 + Math.floor(i / 7) * 40 + (R(i, 2) - 0.5) * 14, r = 14 + R(i, 3) * 11;
        C(g, x + 3, y + 5, r, '#2a1f0a', { opacity: 0.35, filter: BL(4) });
        C(g, x, y, r, grad('r', '#dcc58a', '#82692e'), { stroke: '#5e4a1e', 'stroke-width': 1.2, 'stroke-opacity': 0.5 });
        C(g, x - r * 0.2, y - r * 0.25, r * 0.55, grad('r', '#8a5a2a', '#4e3214'), { opacity: 0.6 });
        C(g, x - r * 0.35, y - r * 0.4, r * 0.2, '#fff', { opacity: 0.7 });
      }
      for (let i = 0; i < 60; i++) C(g, -150 + R(i, 4) * 300, -150 + R(i, 5) * 300, 2, '#5e4a1e', { opacity: 0.35 });
    },
    g => {
      /* pigmentcellen */
      E('rect', { x: -160, y: -160, width: 320, height: 320, fill: grad('r', '#f3e7c0', '#d2b878', { cx: 0.5, cy: 0.5, r: 0.8 }) }, g);
      for (let i = 0; i < 12; i++) {
        const cx = -110 + (i % 4) * 74 + (Math.floor(i / 4) % 2 ? 36 : 0) + (R(i, 1) - 0.5) * 20, cy = -100 + Math.floor(i / 4) * 90 + (R(i, 2) - 0.5) * 20;
        const kleur = [['#c8643a', '#7a2c10'], ['#e3b22c', '#8a6208'], ['#6a4a2a', '#2a1a0a']][i % 3];
        const n = 10 + (i % 4), pts = [];
        for (let k = 0; k < n; k++) { const t = k / n * 6.283, rr = (k % 2 ? 20 : 44) + R(i * 20 + k, 3) * 12; pts.push([cx + Math.cos(t) * rr, cy + Math.sin(t) * rr]); }
        const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        let d = 'M' + mid(pts[n - 1], pts[0]).map(v => v.toFixed(1)).join(' ');
        for (let k = 0; k < n; k++) { const m = mid(pts[k], pts[(k + 1) % n]); d += `Q${pts[k][0].toFixed(1)} ${pts[k][1].toFixed(1)} ${m[0].toFixed(1)} ${m[1].toFixed(1)}`; }
        d += 'Z';
        P(g, d, kleur[1], { opacity: 0.2, transform: 'translate(3 5)', filter: BL(2) });
        P(g, d, grad('r', kleur[0], kleur[1]), { stroke: kleur[1], 'stroke-width': 3, 'stroke-opacity': 0.35 });
        El(g, cx - 10, cy - 14, 14, 6, '#fff', { opacity: 0.3, filter: BL(2), transform: `rotate(-30 ${cx - 10} ${cy - 14})` });
        C(g, cx, cy, 8, '#1a100a', { opacity: 0.55 }); C(g, cx - 3, cy - 4, 3, '#fff', { opacity: 0.5 });
      }
    }
  ];

  /* ===================== VLINDER ===================== */
  A.vlinder = [
    g => {
      scene(g, '#fff0cc', '#f0b868', '#fff');
      for (let i = 0; i < 5; i++) { const x = -120 + i * 58, y = 130 + (i % 2) * 14; Ln(g, `M${x} 170 Q${x + 6} ${y} ${x - 4} ${y - 40}`, '#4f9a3a', 3.5, { opacity: 0.8 }); C(g, x - 4, y - 44, 9, '#e04a8a', { opacity: 0.9 }); C(g, x - 6, y - 46, 4, '#ffd24a'); }
      const vleugels = (s) => {
        const boven = `M0 -4 C${s * 30} -78 ${s * 118} -96 ${s * 124} -42 C${s * 126} -10 ${s * 60} 8 0 6Z`, onder = `M0 6 C${s * 50} 4 ${s * 106} 18 ${s * 92} 66 C${s * 80} 100 ${s * 24} 84 0 20Z`;
        schaduw(g, boven, 5, 10, 0.25);
        P(g, onder, grad('r', '#ff9a3a', '#c2410c', { cx: 0.2, cy: 0.2, r: 0.9 })); P(g, boven, grad('r', '#ffa748', '#c2410c', { cx: 0.2, cy: 0.5, r: 1 }));
        P(g, boven, 'none', { stroke: '#2a1408', 'stroke-width': 3.5, 'stroke-opacity': 0.8 }); P(g, onder, 'none', { stroke: '#2a1408', 'stroke-width': 3, 'stroke-opacity': 0.8 });
        C(g, s * 80, -50, 12, '#1d2a6a'); C(g, s * 80, -50, 7, grad('r', '#8ac8ff', '#2a5ab0')); C(g, s * 77, -53, 2.4, '#fff', { opacity: 0.9 });
        C(g, s * 62, 52, 9, '#1d2a6a', { opacity: 0.9 }); C(g, s * 62, 52, 5, grad('r', '#8ac8ff', '#2a5ab0'));
        for (let k = 0; k < 4; k++) Ln(g, `M${s * 10} ${-4 + k * 5} Q${s * 60} ${-30 - k * 8} ${s * (110 - k * 6)} ${-44 + k * 10}`, '#2a1408', 1.4, { opacity: 0.4 });
        gloss(g, s * 52, -52, 22, 8, 0.28, s * -30);
      };
      vleugels(-1); vleugels(1);
      El(g, 0, 8, 7, 42, grad('l', '#4a3220', '#14100a', { x1: 0, y1: 0, x2: 1, y2: 0 }));
      C(g, 0, -42, 8, '#2a1c10'); Ln(g, 'M-3 -48 Q-14 -76 -28 -86', '#2a1c10', 1.8); Ln(g, 'M3 -48 Q14 -76 28 -86', '#2a1c10', 1.8); C(g, -28, -86, 3, '#2a1c10'); C(g, 28, -86, 3, '#2a1c10');
    },
    g => {
      /* schubben als dakpannen */
      E('rect', { x: -160, y: -160, width: 320, height: 320, fill: grad('l', '#ffe4b0', '#e08a30') }, g);
      const kl = [['#ffb347', '#d2661a'], ['#ff9a3a', '#b8480c'], ['#ffd27a', '#e0952a'], ['#3a2a18', '#120c06']];
      for (let r = 9; r >= -1; r--) for (let k = -8; k <= 8; k++) {
        const x = k * 22 + (r % 2 ? 11 : 0), y = r * 24 - 130, c = kl[(Math.abs(k + (r > 3 ? 3 : 0)) + (r > 6 ? 1 : 0)) % (r > 5 ? 4 : 3) === 3 && r % 3 === 0 ? 3 : (k + r * 2 + 99) % 3];
        P(g, `M${x - 11} ${y} Q${x} ${y - 6} ${x + 11} ${y} L${x + 11} ${y + 22} Q${x} ${y + 32} ${x - 11} ${y + 22}Z`, grad('l', c[0], c[1]), { stroke: '#6a2a08', 'stroke-width': 0.8, 'stroke-opacity': 0.45 });
        Ln(g, `M${x - 6} ${y + 6} L${x - 6} ${y + 20}`, '#fff', 1, { opacity: 0.35 });
      }
      gloss(g, -40, -70, 70, 10, 0.3, -22);
    },
    g => {
      /* één schub met ribbels */
      scene(g, '#fff4dc', '#e8c27a', '#fff', 3);
      const schub = 'M-72 138 C-108 42 -62 -86 0 -138 C62 -86 108 42 72 138 C40 152 -40 152 -72 138Z';
      schaduw(g, schub, 8, 12, 0.3);
      P(g, schub, grad('l', '#ffd98a', '#d9962a', { x1: 0, y1: 0, x2: 0, y2: 1 }, '#f2b648'), { stroke: '#a96a10', 'stroke-width': 3, 'stroke-opacity': 0.6 });
      for (let i = -5; i <= 5; i++) { Ln(g, `M${i * 13} 140 C${i * 14} 40 ${i * 9} -60 ${i * 2} -128`, '#8a5208', 3.2, { opacity: 0.55 }); Ln(g, `M${i * 13 - 3} 140 C${i * 14 - 3} 40 ${i * 9 - 3} -60 ${i * 2 - 3} -128`, '#fff6dc', 1.4, { opacity: 0.8 }); }
      for (let i = 0; i < 18; i++) Ln(g, `M${-72 + i * 0} ${130 - i * 14} q72 -8 144 0`, '#8a5208', 1, { opacity: 0.22 });
      for (const [x, y, r] of [[-30, -58, 18], [24, -2, 13]]) { C(g, x, y, r, '#fff', { opacity: 0.35, filter: BL(4) }); }
    }
  ];

  /* ===================== SLOOTWATER ===================== */
  A.slootwater = [
    g => {
      scene(g, '#e6f7fc', '#8cc9de', '#fff');
      const druppel = 'M0 -128 C60 -40 92 8 92 54 A92 92 0 0 1 -92 54 C-92 8 -60 -40 0 -128Z';
      schaduw(g, druppel, 8, 14, 0.25);
      P(g, druppel, grad('r', '#f2fcff', '#3aa0c8', { cx: 0.38, cy: 0.5, r: 0.7 }), { opacity: 0.85 });
      P(g, druppel, 'none', { stroke: '#fff', 'stroke-width': 3, 'stroke-opacity': 0.8 });
      P(g, 'M-14 -86 C-40 -40 -64 0 -66 40', 'none', { stroke: '#fff', 'stroke-width': 8, 'stroke-linecap': 'round', 'stroke-opacity': 0.85, fill: 'none' });
      El(g, 28, 62, 30, 10, '#fff', { opacity: 0.4, filter: BL(2) });
      for (let i = 0; i < 9; i++) { const x = -44 + R(i, 1) * 88, y = -10 + R(i, 2) * 90; C(g, x, y, 1.6 + R(i, 3) * 2.2, '#2e8b57', { opacity: 0.8 }); }
    },
    g => {
      /* watervlo (Daphnia) */
      E('rect', { x: -160, y: -160, width: 320, height: 320, fill: grad('r', '#f2fcff', '#a6d8e8', { cx: 0.5, cy: 0.5, r: 0.8 }) }, g);
      for (let i = 0; i < 18; i++) C(g, -150 + R(i, 1) * 300, -150 + R(i, 2) * 300, 1.5 + R(i, 3) * 3, '#fff', { opacity: 0.6 });
      for (const [a, b] of [[-86, -8], [-92, 14]]) Ln(g, `M${a} ${b} Q${a - 50} ${b - 40} ${a - 44} ${b - 78}`, '#4a9a8a', 3.5);
      for (let k = 0; k < 4; k++) { Ln(g, `M-84 ${-10 + k * 4} Q-136 ${-30 + k * 6} -128 ${-84 + k * 6}`, '#7ab8a8', 2.2, { opacity: 0.8 }); }
      const schaal = 'M-86 -4 C-92 -56 -30 -76 28 -62 C66 -52 84 -26 80 8 C74 54 20 74 -28 66 C-72 58 -90 30 -86 -4Z';
      schaduw(g, schaal, 6, 10, 0.2);
      P(g, schaal, grad('r', '#f6fff6', '#9fd0b8', { cx: 0.4, cy: 0.3, r: 0.9 }), { opacity: 0.85, stroke: '#6aa896', 'stroke-width': 2.5 });
      for (let i = 0; i < 14; i++) Ln(g, `M${-80 + i * 11} ${-50 + Math.abs(i - 7) * 2} Q${-70 + i * 11} 6 ${-80 + i * 11 + 6} 56`, '#7ab8a0', 0.8, { opacity: 0.5 });
      El(g, -4, 6, 40, 20, grad('r', '#fff2b8', '#e0a83a'), { opacity: 0.8 });
      C(g, 40, 12, 9, '#f7a8a8', { opacity: 0.9 }); C(g, 40, 12, 9, 'none', { stroke: '#e06a6a', 'stroke-width': 1.5 });
      C(g, 52, -16, 12, grad('r', '#6a6a6a', '#0a0a0a')); C(g, 48, -20, 3.4, '#fff', { opacity: 0.9 });
      for (let i = 0; i < 6; i++) C(g, -30 + i * 12, -34 + (i % 2) * 4, 4.5, '#f6e08a', { opacity: 0.9, stroke: '#c8a030', 'stroke-width': 1 });
      gloss(g, -30, -44, 40, 8, 0.6, -12);
    },
    g => {
      scene(g, '#e2f4f8', '#7fc0d6', '#fff', 5);
      /* kiezelwieren */
      [[-80, -70, 34, 12, 20], [10, -100, 26, 9, -30], [90, -40, 30, 11, 50], [-100, 40, 26, 9, -50], [96, 80, 34, 12, 10], [-10, 110, 28, 10, 70]].forEach(([x, y, a, b, rot], i) => {
        const t = `rotate(${rot} ${x} ${y})`;
        E('rect', { x: x - a, y: y - b, width: a * 2, height: b * 2, rx: b, fill: grad('l', '#fff1b0', '#c9a43a'), stroke: '#a98418', 'stroke-width': 2, transform: t }, g);
        E('rect', { x: x - a + 5, y: y - b + 4, width: a * 2 - 10, height: 4, rx: 2, fill: '#fff', opacity: 0.6, transform: t }, g);
        for (let k = -3; k <= 3; k++) E('line', { x1: x + k * a / 3.6, y1: y - b + 2, x2: x + k * a / 3.6, y2: y + b - 2, stroke: '#8a6a0a', 'stroke-width': 1, opacity: 0.6, transform: t }, g);
      });
      /* pantoffeldiertje */
      const slof = 'M-62 -4 C-70 -34 -10 -48 40 -36 C78 -28 86 -2 70 16 C50 36 -20 44 -50 28 C-60 22 -64 8 -62 -4Z';
      schaduw(g, slof, 5, 8, 0.2);
      P(g, slof, grad('r', '#fdfdf2', '#b8d0a4', { cx: 0.4, cy: 0.3, r: 0.9 }), { opacity: 0.9, stroke: '#7a9a6a', 'stroke-width': 2.5 });
      for (let i = 0; i < 34; i++) { const t = i / 34 * 6.283, px = 4 + Math.cos(t) * 68 - 2, py = -4 + Math.sin(t) * 36 + 0; Ln(g, `M${px} ${py} l${Math.cos(t) * 8} ${Math.sin(t) * 8}`, '#5a8a5a', 1, { opacity: 0.7 }); }
      El(g, -4, -4, 24, 12, grad('r', '#fff0b8', '#d8a838'), { opacity: 0.8 }); C(g, 24, 4, 7, '#f0a0a0', { opacity: 0.8 }); C(g, -30, 4, 6, '#f0a0a0', { opacity: 0.8 });
      for (let i = 0; i < 14; i++) C(g, -150 + R(i, 1) * 300, -150 + R(i, 2) * 300, 2 + R(i, 3) * 3, '#fff', { opacity: 0.55 });
    }
  ];

  /* ---------- koppeling met microscoop.js ---------- */
  window.MicroTekeningen = {
    ids: Object.keys(A),
    teken(id, svg) {
      if (!A[id]) return null;
      begin(svg);
      return A[id];
    }
  };
})();
