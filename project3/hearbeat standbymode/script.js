/* ============================================================
   Standby Mode · Heartbeat Hourglass
   Top half = me (red), bottom half = my partner (blue).
   ============================================================ */
(() => {
  'use strict';

  /* ---------- helpers ---------- */
  const NS = 'http://www.w3.org/2000/svg';
  const $ = (id) => document.getElementById(id);
  const make = (tag, attrs, parent) => {
    const e = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const f1 = (n) => n.toFixed(1);
  const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => {
    const A = hexRgb(a), B = hexRgb(b);
    return 'rgb(' + A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',') + ')';
  };
  const ramp = (s, t) => (t <= 0.5 ? mix(s[0], s[1], t * 2) : mix(s[1], s[2], (t - 0.5) * 2));
  const easeOut = (p) => 1 - Math.pow(1 - p, 2);
  const fmtTime = (d, tz) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz });
  const nf = (n) => Math.round(n).toLocaleString('en-US');

  /* ---------- geometry of the hourglass ---------- */
  const G = { cx: 426, cy: 196, rIn: 29, rOut: 153, rLine: 176 };
  const rods = [];
  const HALF = { top: { a0: -151, a1: -29, dir: -1 }, bottom: { a0: 29, a1: 151, dir: 1 } };
  const P = (r, a) => [G.cx + r * Math.cos((a * Math.PI) / 180), G.cy + r * Math.sin((a * Math.PI) / 180)];
  const arc = (r, a0, a1) => {
    const [x0, y0] = P(r, a0), [x1, y1] = P(r, a1);
    return 'M' + f1(x0) + ' ' + f1(y0) + ' A' + f1(r) + ' ' + f1(r) + ' 0 0 1 ' + f1(x1) + ' ' + f1(y1);
  };
  /* the rings are a little wider than tall, like the Figma bands */
  let stepFill = 0;
  const ell = (ry) => lerp(1.06 + 0.13 * (ry / G.rOut), 1, stepFill);

  /* each band: a bright edge that sinks into black within `len` px */
  /* each ring is a lit rim of colour over a dark, see-through half */
  const PAL = {
    top: { awake: { edgeOut: '#ff5a3c', edgeIn: '#f0462c', len: 8, fill: 0.02 }, step: '#b49cff' },
    bottom: { awake: { edgeOut: '#4a5cff', edgeIn: '#3a4cff', len: 9, fill: 0.02 }, step: '#b49cff' }
  };
  /* asleep: the half turns monochrome */
  const SLEEP = { edgeOut: '#a4a4a8', edgeIn: '#8a8a90', len: 7, fill: 0.01 };
  /* in step: everything merges into one violet sphere, pink-lilac at the outer rings, lavender inside */
  const STEP = { len: 20, fill: 0.1, outer: '#f3a9d8', inner: '#8f94ff' };
  const stepColor = (i, n) => mixHex(STEP.outer, STEP.inner, n > 1 ? Math.min(i, n - 1) / (n - 1) : 0);
  const RIPPLE = { top: '#ff6a50', bottom: '#5a6cff' };
  const toRgb = (c) => (c[0] === '#' ? hexRgb(c) : c.match(/\d+/g).map(Number));
  const mixHex = (a, b, t) => { const A = toRgb(a), B = toRgb(b); return 'rgb(' + A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',') + ')'; };
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  /* ---------- people + states ---------- */
  const me = { key: 'me', name: 'Me', city: 'ST LOUIS', tz: 'America/Chicago', half: 'top', base: 76, target: 76, bpm: 76, mode: 'awake', phase: 0, lastBeat: -1e9, kick: 0, seed: 1.3, hourBeats: 0 };
  const ju = { key: 'ju', name: 'Partner', city: 'NEW YORK', tz: 'America/New_York', half: 'bottom', base: 68, target: 68, bpm: 68, mode: 'awake', phase: 0.45, lastBeat: -1e9, kick: 0, seed: 4.1, hourBeats: 0 };
  const other = (p) => (p === me ? ju : me);

  const PRESETS = {
    step: { label: 'In step', me: [72, 'awake'], ju: [72, 'awake'], lock: true },
    close: { label: 'Close', me: [76, 'awake'], ju: [68, 'awake'] },
    apart: { label: 'Far apart', me: [116, 'awake'], ju: [64, 'awake'] },
    juAsleep: { label: 'Partner asleep', me: [74, 'awake'], ju: [52, 'asleep'] },
    bothAsleep: { label: 'Both asleep', me: [56, 'asleep'], ju: [50, 'asleep'] },
    noSignal: { label: 'No signal', me: [75, 'awake'], ju: [70, 'offline'] }
  };
  let preset = 'close';
  let lock = false;

  /* ---------- tap language ---------- */
  const PATTERNS = {
    hi: ['dot', 'dot'],
    goodnight: ['dash', 'dash', 'dot', ' ', 'dash', 'dot'],
    'call me': ['dash', 'dot', 'dash', 'dot']
  };
  const codeOf = (marks) => marks.filter((m) => m !== ' ').map((m) => (m === 'dot' ? '.' : '-')).join('');
  const LIB = {};
  Object.keys(PATTERNS).forEach((w) => { LIB[codeOf(PATTERNS[w])] = w; });
  /* codes the two of you make yourselves, kept on this device */
  const BUILTIN = Object.keys(PATTERNS);
  const STORE = 'heartbeat-hourglass-codes';
  function addPattern(word, marks) { PATTERNS[word] = marks; LIB[codeOf(marks)] = word; }
  function removePattern(word) { delete LIB[codeOf(PATTERNS[word])]; delete PATTERNS[word]; }
  function saveCodes() {
    try { localStorage.setItem(STORE, JSON.stringify(Object.keys(PATTERNS).filter((w) => !BUILTIN.includes(w)).map((w) => ({ word: w, marks: PATTERNS[w] })))); } catch (e) { /* storage may be off */ }
  }
  try {
    (JSON.parse(localStorage.getItem(STORE) || '[]') || []).forEach((c) => {
      if (c && typeof c.word === 'string' && Array.isArray(c.marks) && !PATTERNS[c.word] && !LIB[codeOf(c.marks)]) addPattern(c.word, c.marks);
    });
  } catch (e) { /* storage may be off */ }
  const glyphOf = (marks) => marks.map((m) => (m === ' ' ? ' ' : m === 'dot' ? '·' : '–')).join(' ').replace(/ {3}/g, '  ');
  const COOLDOWN = 15000; // prototype: 15 s (the real product: a few minutes)

  /* ---------- DOM ---------- */
  const screen = $('screen');
  const device = $('device');
  const placeMe = $('placeMe');
  const placeJu = $('placeJu');
  const nameMe = placeMe.querySelector('.name');
  const nameJu = placeJu.querySelector('.name');
  const tapWord = $('tapWord');
  const whisperEl = $('whisper');
  const modesNav = $('modes');
  const modeBtns = Array.from(document.querySelectorAll('.mode'));
  const stateOrb = $('stateOrb');
  const timeGlyph = document.querySelector('.g-time');
  const timeDots = Array.from(document.querySelectorAll('.g-time .c'));
  const tapGlyph = $('tapGlyph');

  /* ---------- fit the 852×393 screen to the window ---------- */
  function fit() {
    const ctrlH = document.querySelector('.controls').offsetHeight;
    const s = clamp(Math.min((window.innerWidth - 60) / 852, (window.innerHeight - ctrlH - 120) / 393), 0.45, 1.9);
    device.style.width = 852 * s + 'px';
    device.style.height = 393 * s + 'px';
    device.style.borderRadius = 34 * s + 'px';
    screen.style.transform = 'scale(' + s + ')';
  }
  window.addEventListener('resize', fit);

  /* ============================================================
     Build the scene
     ============================================================ */

  const defs = document.querySelector('#scene defs');



  /* halves: banded ellipses clipped to a wedge, each band with its own gradient */
  const halves = {};
  [['top', 'halfTop'], ['bottom', 'halfBottom']].forEach(([key, id]) => {
    const H = HALF[key];
    const g = $(id);
    const [lx, ly] = P(430, H.a0), [rx, ry] = P(430, H.a1);
    const far = G.cy + H.dir * 430;
    const clip = make('clipPath', { id: 'wedge-' + key, clipPathUnits: 'userSpaceOnUse' }, defs);
    make('polygon', { points: [G.cx + ',' + G.cy, f1(lx) + ',' + f1(ly), f1(lx) + ',' + far, f1(rx) + ',' + far, f1(rx) + ',' + f1(ry)].join(' ') }, clip);
    const clipUrl = 'url(#wedge-' + key + ')';
    /* ambient glow: soft coloured rims on their own blurred layer (redrawn only when rings change) */
    const glow = make('g', { 'clip-path': clipUrl }, $('glowLayer'));
    const glowRings = [];
    for (let i = 0; i < 8; i++) glowRings.push(make('ellipse', { cx: G.cx, cy: G.cy, rx: 0, ry: 0, fill: 'none', 'stroke-width': 6 }, glow));
    const bandsG = make('g', { class: 'bands', 'clip-path': clipUrl }, g);
    const ringsG = make('g', { id: 'rings-' + key }, bandsG);
    const bands = [];
    for (let i = 0; i < 8; i++) {
      const gid = 'band-' + key + '-' + i;
      /* elliptical gradient that follows the ring: a lit rim, see-through inside */
      const grad = make('radialGradient', { id: gid, cx: 0.5, cy: 0.5, r: 0.5 }, defs);
      const stops = [0, 0.6, 0.85, 1].map((o) => make('stop', { offset: o }, grad));
      const el = make('ellipse', { cx: G.cx, cy: G.cy, rx: 0, ry: 0, fill: 'url(#' + gid + ')' }, ringsG);
      bands.push({ el, grad, stops, r: 0, last: {} });
    }
    /* soft shading: the bands dim as they fall toward the rods and the center */
    const sg = 'shade-' + key;
    const shade = make('linearGradient', { id: sg, gradientUnits: 'userSpaceOnUse', x1: G.cx, x2: G.cx, y1: f1(G.cy + H.dir * G.rOut), y2: G.cy }, defs);
    [[0, 0], [0.5, 0.25], [1, 0.7]].forEach(([o, a]) => make('stop', { offset: o, 'stop-color': '#000', 'stop-opacity': a }, shade));
    const shadeRect = make('rect', { x: G.cx - 220, y: key === 'top' ? G.cy - 200 : G.cy, width: 440, height: 200, fill: 'url(#' + sg + ')' }, bandsG);
    const outline = make('ellipse', { class: 'outline', cx: G.cx, cy: G.cy, rx: f1(G.rOut * ell(G.rOut)), ry: G.rOut, 'clip-path': clipUrl }, g);
    const ripG = make('g', { 'clip-path': clipUrl }, g);
    const ripInner = make('g', { filter: 'url(#ripBlur)' }, ripG);
    /* glass edge rods: a soft dark shadow, the rod, and a fine highlight */
    [H.a0, H.a1].forEach((a, j) => {
      const [ex, ey] = P(G.rLine, a);
      const d = 'M' + f1(ex) + ' ' + f1(ey) + ' L' + G.cx + ' ' + G.cy;
      const gid = 'rod-' + key + '-' + j;
      /* across the rod: bright edges and a clear middle, like a glass tube */
      const len = Math.hypot(G.cx - ex, G.cy - ey);
      const nx = -(G.cy - ey) / len, ny = (G.cx - ex) / len;
      const mx = (ex + G.cx) / 2, my = (ey + G.cy) / 2, w = 1.1;
      const across = make('linearGradient', { id: gid + '-x', gradientUnits: 'userSpaceOnUse', x1: f1(mx - nx * w), y1: f1(my - ny * w), x2: f1(mx + nx * w), y2: f1(my + ny * w) }, defs);
      [[0, 0.75], [0.25, 0.12], [0.6, 0.04], [0.85, 0.25], [1, 0.6]].forEach(([o, a]) => make('stop', { offset: o, 'stop-color': '#ffffff', 'stop-opacity': a }, across));
      /* along the rod: the core brightens toward the outer end */
      const along = make('linearGradient', { id: gid, gradientUnits: 'userSpaceOnUse', x1: f1(ex), y1: f1(ey), x2: G.cx, y2: G.cy }, defs);
      make('stop', { offset: 0, 'stop-color': '#ffffff', 'stop-opacity': 0.85 }, along);
      make('stop', { offset: 1, 'stop-color': '#ffffff', 'stop-opacity': 0.3 }, along);
      rods.push({ a, paths: [
        make('path', { class: 'rod-shadow', d, filter: 'url(#shadowBlur)' }, g),
        make('path', { class: 'rod-halo', d, stroke: 'url(#' + gid + '-x)' }, g),
        make('path', { class: 'rod', d, stroke: 'url(#' + gid + ')' }, g)
      ] });
    });
    halves[key] = { g, glow, glowRings, bandsG, shadeRect, bands, outline, ripG: ripInner, ripples: [] };
  });

  /* in step: a soft violet body behind everything, like one sphere of light */
  const sphereBody = make('ellipse', { cx: G.cx, cy: G.cy, rx: f1(G.rOut * ell(G.rOut) + 4), ry: G.rOut + 4, fill: 'url(#sphereGrad)', opacity: 0 }, $('sphereLayer'));

  /* in step: the empty sides fill with rings of light, completing one sphere */
  [['left', 151, -151], ['right', -29, 29]].forEach(([key, aA, aB]) => {
    const [x1, y1] = P(430, aA), [x2, y2] = P(430, aB);
    const edgeX = key === 'left' ? G.cx - 440 : G.cx + 440;
    const clip = make('clipPath', { id: 'wedge-' + key, clipPathUnits: 'userSpaceOnUse' }, defs);
    make('polygon', { points: [G.cx + ',' + G.cy, f1(x1) + ',' + f1(y1), edgeX + ',' + f1(y1), edgeX + ',' + f1(y2), f1(x2) + ',' + f1(y2)].join(' ') }, clip);
    const clipUrl = 'url(#wedge-' + key + ')';
    const g = make('g', { class: 'side' }, $('halfSides'));
    const glow = make('g', { 'clip-path': clipUrl }, $('glowLayer'));
    const ringsG = make('g', { 'clip-path': clipUrl }, g);
    const rings = [];
    for (let i = 0; i < 8; i++) {
      const gid = 'side-' + key + '-' + i;
      const grad = make('radialGradient', { id: gid, cx: 0.5, cy: 0.5, r: 0.5 }, defs);
      const stops = [[0, 0], [0.6, 0.14], [0.85, 0.8], [1, 1]].map(([o, a]) => make('stop', { offset: o, 'stop-color': '#eef0f6', 'stop-opacity': a }, grad));
      const el = make('ellipse', { cx: G.cx, cy: G.cy, rx: 0, ry: 0, fill: 'url(#' + gid + ')', opacity: 0 }, ringsG);
      const gr = make('ellipse', { cx: G.cx, cy: G.cy, rx: 0, ry: 0, fill: 'none', 'stroke-width': 7, stroke: '#e6e8f2', opacity: 0 }, glow);
      rings.push({ el, gr, stops, r: 0 });
    }
    const ripG = make('g', { 'clip-path': clipUrl }, g);
    halves[key] = { g, glow, rings, ripG: make('g', { filter: 'url(#ripBlur)' }, ripG), ripples: [] };
  });

  /* shared scale on the left: calm, no beating */
  /* shared scale on the left: each heart has its own mark — mine on the left
     of the line, my partner's on the right — so they never hide each other */
  const SC = { x: 80, y0: 65, y1: 341, sig: 11, off: 8.5, A: 16 };
  const ySc = (b) => SC.y0 + ((140 - clamp(b, 40, 140)) / 100) * (SC.y1 - SC.y0);
  const gScale = $('gScale');
  make('line', { class: 'scale-line', x1: SC.x, x2: SC.x, y1: SC.y0, y2: SC.y1 }, gScale);
  for (let b = 40; b <= 140; b += 10) {
    const y = ySc(b);
    const w = b === 100 ? 6 : 3;
    make('line', { class: 'scale-tick', x1: SC.x - w, x2: SC.x + w, y1: f1(y), y2: f1(y) }, gScale);
    if (b % 20 === 0) {
      const t = make('text', { class: 'scale-num', x: 52, y: f1(y + 4) }, gScale);
      t.textContent = b;
    }
  }
  [me, ju].forEach((p) => {
    const side = p === me ? -1 : 1;
    p.sc = {
      side,
      y: ySc(p.base),
      A: 0,
      glow: make('ellipse', { class: 'knob-glow', rx: 17, ry: 34, fill: p === me ? 'url(#kGlowMe)' : 'url(#kGlowJu)', cx: SC.x + side * 10, filter: 'url(#ambientBlur)' }, gScale),
      bump: make('path', { class: 'bump ' + p.key }, gScale),
      knob: make('circle', { class: 'knob ' + p.key, r: 5, cx: SC.x + side * SC.off }, gScale)
    };
  });

  /* center dial: a glass ring */
  const gDial = $('gDial');
  make('circle', { cx: G.cx, cy: G.cy, r: G.rIn + 3, fill: '#000', opacity: 0.95, filter: 'url(#dialShadow)' }, gDial);
  const timeG = make('g', { class: 'time-ticks' }, gDial);
  const ticks = [];
  for (let m = 0; m < 60; m++) {
    const a = -90 + m * 6;
    const [x0, y0] = P(34, a), [x1, y1] = P(38, a);
    ticks.push(make('line', { class: 'tick', x1: f1(x0), y1: f1(y0), x2: f1(x1), y2: f1(y1) }, timeG));
  }
  const ring = make('circle', { class: 'dial-ring', cx: G.cx, cy: G.cy, r: G.rIn }, gDial);
  make('path', { class: 'dial-gloss', d: arc(G.rIn - 2.5, -150, -60) }, gDial);
  const halo = make('circle', { class: 'halo', cx: G.cx, cy: G.cy, r: G.rIn }, gDial);
  const tapUI = make('g', { class: 'tap-ui' }, gDial);
  make('circle', { class: 'tap-track', cx: G.cx, cy: G.cy, r: 35 }, tapUI);
  const CIRC = 2 * Math.PI * 35;
  const prog = make('circle', { class: 'tap-prog', cx: G.cx, cy: G.cy, r: 35, transform: 'rotate(-90 ' + G.cx + ' ' + G.cy + ')', 'stroke-dasharray': '0 ' + CIRC }, tapUI);
  (() => {
    const t1 = [P(32, -90), P(38, -90)], t2 = [P(32, -60), P(38, -60)];
    make('path', { class: 'tap-thresh', d: 'M' + t1[0].map(f1).join(' ') + ' L' + t1[1].map(f1).join(' ') + ' M' + t2[0].map(f1).join(' ') + ' L' + t2[1].map(f1).join(' ') }, tapUI);
  })();
  const hint = make('text', { class: 'dial-hint', x: G.cx, y: G.cy + 3 }, tapUI);
  hint.textContent = 'HOLD';
  const mineG = make('g', { class: 'marks-mine' }, tapUI);
  const recvG = make('g', { class: 'recv' }, gDial);

  /* morse marks around the dial */
  const LEN = { dot: 4, dash: 20 }, MGAP = 9, LGAP = 20, MR = 47;
  function layoutMarks(marks, center) {
    let total = 0;
    marks.forEach((m, i) => { total += m === ' ' ? LGAP - MGAP : LEN[m] + (i < marks.length - 1 ? MGAP : 0); });
    let a = center - total / 2;
    const out = [];
    marks.forEach((m) => {
      if (m === ' ') { a += LGAP - MGAP; return; }
      out.push(arc(MR, a, a + LEN[m]));
      a += LEN[m] + MGAP;
    });
    return out;
  }

  /* ============================================================
     Time labels + minute ticks
     ============================================================ */
  const minuteLit = new Array(60).fill(false);
  let curHour = new Date().getHours();
  const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  function seedMinutes() {
    const m = new Date().getMinutes();
    for (let i = 0; i < 60; i++) minuteLit[i] = i < m && hash(i + curHour * 60) < 0.32;
  }
  function updateClock() {
    const now = new Date();
    $('placeMeTime').textContent = fmtTime(now, me.tz) + ' · ' + me.city;
    $('placeJuTime').textContent = fmtTime(now, ju.tz) + ' · ' + ju.city;
    if (now.getHours() !== curHour) {
      curHour = now.getHours();
      minuteLit.fill(false);
      me.hourBeats = 0;
      ju.hourBeats = 0;
    }
    const m = now.getMinutes();
    ticks.forEach((t, i) => {
      t.classList.toggle('lit', minuteLit[i]);
      t.classList.toggle('now', i === m);
    });
  }

  /* ============================================================
     Beats, ripples, shared beats
     ============================================================ */
  /* Each beat sends one soft, blurred swell of the half's own colour outward. */
  function spawnRipple(key, o) {
    if (reduceMotion && !o.force) return;
    const h = halves[key];
    const el = make('ellipse', { cx: G.cx, cy: G.cy, rx: 0, ry: 0, fill: 'none' }, h.ripG);
    el.style.stroke = o.color || RIPPLE[key];
    el.style.strokeWidth = o.width || 5;
    el.style.opacity = 0;
    h.ripples.push({ el, t0: performance.now(), dur: (o.dur || 2.6) * 1000, op: o.op == null ? 0.16 : o.op });
  }

  function retrigger(el, cls) {
    el.classList.remove(cls);
    void el.getBoundingClientRect();
    el.classList.add(cls);
  }

  let timeIdx = 0;
  function onBeat(p, now) {
    p.lastBeat = now;
    p.hourBeats += 1;
    (p.beats || (p.beats = [])).push(now);
    if (p.beats.length > 10) p.beats.shift();
    spawnRipple(p.half, p.mode === 'asleep' ? { op: 0.1, dur: 3.4, color: '#b0b0b6' } : stepFill > 0.5 ? { op: 0.28, dur: 2.6, color: PAL[p.half].step, width: 6 } : { op: 0.24, dur: 2.6, width: 6 });
    if (mode === 'state' && p === me) retrigger(stateOrb, 'beat');
    const o = other(p);
    if (o.mode !== 'offline' && p.mode !== 'offline' && now - o.lastBeat < 120) sharedBeat(now);
  }

  let haloT0 = -1e9;
  function sharedBeat(now) {
    haloT0 = now;
    if (stepFill > 0.5) {
      ['top', 'bottom', 'left', 'right'].forEach((k) => spawnRipple(k, { color: '#efe4ff', op: 0.35, dur: 2.2, width: 4 }));
    }
    const m = new Date().getMinutes();
    if (!minuteLit[m]) { minuteLit[m] = true; ticks[m].classList.add('lit'); }
    if (mode === 'time') {
      timeGlyph.classList.add('flash');
      setTimeout(() => timeGlyph.classList.remove('flash'), 260);
    }
  }

  const isSync = () => me.mode === 'awake' && ju.mode === 'awake' && (lock || Math.abs(me.bpm - ju.bpm) <= 3);

  /* ============================================================
     Main loop
     ============================================================ */
  let last = performance.now();
  let T = 0;
  let gap = 0;

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    T += dt;

    [me, ju].forEach((p) => {
      p.base += (p.target - p.base) * Math.min(1, dt * 1.2);
      if (p.mode !== 'offline') p.bpm = p.base + 1.4 * Math.sin(T * 0.23 + p.seed) + 0.7 * Math.sin(T * 0.61 + p.seed * 1.7);
    });
    if (lock) ju.bpm = me.bpm;

    [me, ju].forEach((p) => {
      if (p.mode === 'offline') return;
      p.phase += (dt * p.bpm) / 60;
      if (p.phase >= 1) { p.phase -= 1; onBeat(p, now); }
    });
    if (lock) {
      let d = me.phase - ju.phase;
      d -= Math.round(d);
      ju.phase += d * Math.min(1, dt * 3);
    }

    /* the gap between the halves = how far apart the hearts are */
    const live = me.mode !== 'offline' && ju.mode !== 'offline';
    const sync = isSync();
    screen.classList.toggle('is-sync', sync);
    const gapTarget = !live || sync ? 0 : Math.min(24, Math.abs(me.base - ju.base) * 0.45);
    gap += (gapTarget - gap) * Math.min(1, dt * 2.5);
    halves.top.g.setAttribute('transform', 'translate(0 ' + f1(-gap) + ')');
    halves.bottom.g.setAttribute('transform', 'translate(0 ' + f1(gap) + ')');
    placeMe.style.transform = 'translateY(' + f1(-gap) + 'px)';
    placeJu.style.transform = 'translateY(' + f1(gap) + 'px)';
    tapWord.style.transform = 'translateY(' + f1(gap) + 'px)';

    stepFill = sync ? Math.min(1, stepFill + dt / 2.4) : Math.max(0, stepFill - dt * 1.2);
    setA(null, sphereBody, 'opacity', Math.pow(stepFill, 1.5).toFixed(3));
    setA(null, sphereBody, 'rx', f1(G.rOut * ell(G.rOut) + 4));
    screen.classList.toggle('merged', stepFill > 0.55);
    /* in step the rods pull back inside the sphere's outline */
    const rodR = lerp(G.rLine, G.rOut - 6, Math.min(1, stepFill * 1.6));
    rods.forEach((r) => {
      const [ex, ey] = P(rodR, r.a);
      const d = 'M' + f1(ex) + ' ' + f1(ey) + ' L' + G.cx + ' ' + G.cy;
      r.paths.forEach((el) => setA(null, el, 'd', d));
    });
    [me, ju].forEach((p) => updateHalf(p, dt, now));
    updateSides(dt, now);
    updateScale(dt);
    updateDial(now);
    if (sheetOpen && activeTab === 'now') updateTraces(now);
    requestAnimationFrame(frame);
  }

  /* only touch the DOM when a value really changes */
  const setA = (cache, el, name, val) => { const c = el._c || (el._c = {}); if (c[name] !== val) { c[name] = val; el.setAttribute(name, val); } };
  const c0 = (h) => h._c || (h._c = {});
  function updateHalf(p, dt, now) {
    const h = halves[p.half];
    const off = p.mode === 'offline';
    const n = off ? 0 : clamp(Math.round(p.base / 14) + 1, 4, 8);
    const A = PAL[p.half].awake;
    /* fade smoothly into and out of sleep */
    p.sleepT = lerp(p.sleepT || 0, p.mode === 'asleep' ? 1 : 0, Math.min(1, dt * 1.4));
    const sl = p.sleepT;
    /* the name label goes monochrome with its person */
    const nameEl = p.half === 'top' ? nameMe : nameJu;
    setA(null, nameEl, 'style', 'color:' + mixHex(p.half === 'top' ? '#ff5a44' : '#6a7aff', '#9a9aa0', sl));
    h.bands.forEach((b, i) => {
      const target = i < n ? G.rOut * (1 - 0.65 * Math.pow(i / n, 1.24)) : 0;
      b.r = Math.abs(target - b.r) < 0.05 ? target : b.r + (target - b.r) * Math.min(1, dt * 3);
      const c = b.last;
      const gr = h.glowRings[i];
      if (b.r < 1) { setA(c, b.el, 'ry', '0'); setA(c, b.el, 'rx', '0'); setA(c, gr, 'rx', '0'); setA(c, gr, 'ry', '0'); return; }
      setA(c, b.el, 'rx', f1(b.r * ell(b.r)));
      setA(c, b.el, 'ry', f1(b.r));
      setA(c, gr, 'rx', f1(b.r * ell(b.r)));
      setA(c, gr, 'ry', f1(b.r));
      /* in step, rings turn violet from the innermost outward */
      const t = n ? clamp(stepFill * (n + 1) - (n - 1 - Math.min(i, n - 1)), 0, 1) : 0;
      const k = n > 1 ? Math.min(i, n - 1) / (n - 1) : 0;
      const len = lerp(lerp(A.len, SLEEP.len, sl), STEP.len, t);
      const fill = lerp(lerp(A.fill, SLEEP.fill, sl), STEP.fill, t);
      const awake = mixHex(A.edgeOut, A.edgeIn, k);
      const mono = mixHex(SLEEP.edgeOut, SLEEP.edgeIn, k);
      const rim = mixHex(mixHex(awake, mono, sl), stepColor(i, n), t);
      const o0 = Math.max(0, 1 - len / b.r);
      setA(c, b.stops[0], 'offset', o0.toFixed(3));
      setA(c, b.stops[1], 'offset', Math.max(o0, 1 - (0.45 * len) / b.r).toFixed(3));
      setA(c, b.stops[2], 'offset', Math.max(o0, 1 - (0.12 * len) / b.r).toFixed(3));
      [0, 1, 2, 3].forEach((q) => setA(c, b.stops[q], 'stop-color', rim));
      setA(c, b.stops[0], 'stop-opacity', '0');
      setA(c, b.stops[1], 'stop-opacity', (0.1 + fill).toFixed(3));
      setA(c, b.stops[2], 'stop-opacity', '0.65');
      setA(c, b.stops[3], 'stop-opacity', '1');
      setA(c, gr, 'stroke', rim);
    });
    h.bandsG.style.opacity = off ? 0 : lerp(lerp(0.5, 0.3, sl), 1, stepFill).toFixed(3);
    setA(c0(h), h.glow, 'opacity', (off ? 0 : lerp(lerp(0.5, 0.18, sl), 0.95, stepFill)).toFixed(2));
    setA(c0(h), h.glow, 'transform', h.g.getAttribute('transform') || '');
    h.shadeRect.style.opacity = 1 - 0.85 * stepFill;
    h.outline.style.opacity = off ? 0.6 : 0;

    updateRipples(h, now);
  }

  function updateRipples(h, now) {
    for (let i = h.ripples.length - 1; i >= 0; i--) {
      const r = h.ripples[i];
      const k = (now - r.t0) / r.dur;
      if (k >= 1) { r.el.remove(); h.ripples.splice(i, 1); continue; }
      const ry = G.rIn + 4 + (G.rOut - G.rIn - 4) * easeOut(k);
      r.el.setAttribute('rx', f1(ry * ell(ry)));
      r.el.setAttribute('ry', f1(ry));
      r.el.style.opacity = r.op * (k < 0.15 ? k / 0.15 : Math.pow((1 - k) / 0.85, 1.4));
    }
  }

  /* the sides light ring by ring, from the center outward, as the hearts fall in step */
  function updateSides(dt, now) {
    const n = clamp(Math.round(me.base / 14) + 1, 4, 8);
    const len = 18;
    ['left', 'right'].forEach((key) => {
      const s = halves[key];
      s.rings.forEach((ring, i) => {
        const target = i < n ? G.rOut * (1 - 0.65 * Math.pow(i / n, 1.24)) : 0;
        ring.r = Math.abs(target - ring.r) < 0.05 ? target : ring.r + (target - ring.r) * Math.min(1, dt * 3);
        const t = i < n ? clamp(stepFill * (n + 1) - (n - 1 - i), 0, 1) : 0;
        const vis = t > 0.001 && ring.r > 1;
        setA(null, ring.el, 'opacity', vis ? t.toFixed(3) : '0');
        setA(null, ring.gr, 'opacity', vis ? (0.9 * t).toFixed(3) : '0');
        if (!vis) return;
        const rx = f1(ring.r * ell(ring.r)), ry = f1(ring.r);
        setA(null, ring.el, 'rx', rx);
        setA(null, ring.el, 'ry', ry);
        setA(null, ring.gr, 'rx', rx);
        setA(null, ring.gr, 'ry', ry);
        const o0 = Math.max(0, 1 - len / ring.r);
        setA(null, ring.stops[0], 'offset', o0.toFixed(3));
        setA(null, ring.stops[1], 'offset', Math.max(o0, 1 - (0.45 * len) / ring.r).toFixed(3));
        setA(null, ring.stops[2], 'offset', Math.max(o0, 1 - (0.12 * len) / ring.r).toFixed(3));
        const col = stepColor(i, n);
        ring.stops.forEach((st) => setA(null, st, 'stop-color', col));
        setA(null, ring.gr, 'stroke', col);
      });
      updateRipples(s, now);
    });
  }

  const gauss = (y, yc) => Math.exp(-Math.pow((y - yc) / SC.sig, 2));
  function updateScale(dt) {
    [me, ju].forEach((p) => {
      const s = p.sc;
      const off = p.mode === 'offline';
      s.y += (ySc(p.base) - s.y) * Math.min(1, dt * 2);
      s.A = lerp(s.A, off ? 0 : p.mode === 'asleep' ? 13 : SC.A, Math.min(1, dt * 3));
      let d = '';
      for (let y = Math.max(SC.y0, s.y - 30); y <= Math.min(SC.y1, s.y + 30); y += 2) {
        d += (d ? ' L' : 'M') + f1(SC.x + s.side * s.A * gauss(y, s.y)) + ' ' + f1(y);
      }
      s.bump.setAttribute('d', d);
      s.bump.style.opacity = off ? 0 : p.mode === 'asleep' ? 0.35 : 0.75;
      s.knob.setAttribute('cy', f1(s.y));
      s.glow.setAttribute('cy', f1(s.y));
      s.glow.style.opacity = off ? 0 : p.mode === 'asleep' ? 0.25 : 0.75;
    });
  }

  function updateDial(now) {
    const k = (now - haloT0) / 1100;
    if (k >= 0 && k < 1) {
      halo.setAttribute('r', f1(G.rIn + 12 * easeOut(k)));
      halo.style.opacity = 0.18 * (1 - k);
    } else {
      halo.style.opacity = 0;
    }
    if (tap.holding) {
      const ms = now - tap.t0;
      prog.setAttribute('stroke-dasharray', f1(Math.min(ms / 3000, 1) * CIRC) + ' ' + f1(CIRC));
      hint.textContent = ms < 250 ? 'DOT' : ms < 3000 ? 'DASH' : 'BEAT';
      hint.style.fill = '#ff9a8a';
    }
  }

  /* ============================================================
     Modes
     ============================================================ */
  let mode = 'state';
  function setMode(m) {
    mode = m;
    screen.dataset.mode = m;
    modeBtns.forEach((b) => {
      const on = b.dataset.mode === m;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    timeDots.forEach((d) => d.classList.remove('on'));
  }
  modeBtns.forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  setTimeout(() => modesNav.classList.remove('intro'), 3500);

  /* ============================================================
     Whisper line
     ============================================================ */
  let whisperTimer = null;
  function whisper(msg, ms) {
    if (sheetOpen) $('composerNote').textContent = msg;
    whisperEl.textContent = msg;
    whisperEl.classList.add('show');
    clearTimeout(whisperTimer);
    whisperTimer = setTimeout(() => whisperEl.classList.remove('show'), ms || 4500);
  }

  /* ============================================================
     Tap: hold the center
     ============================================================ */
  const tap = { holding: false, t0: 0, marks: [], sent: false, idle: null, cooldownUntil: 0, queue: [] };
  const log = [];

  function renderMine() {
    mineG.innerHTML = '';
    mineG.classList.remove('sent');
    layoutMarks(tap.marks, -90).forEach((d) => make('path', { class: 'mark mine', d }, mineG));
  }
  function resetHint() {
    prog.setAttribute('stroke-dasharray', '0 ' + f1(CIRC));
    hint.textContent = tap.marks.length && !tap.sent ? 'TAP' : 'HOLD';
    hint.style.fill = '';
  }

  function pressStart() {
    if (screen.classList.contains('sheet-open')) return;
    if (mode !== 'tap') setMode('tap');
    const now = performance.now();
    if (now < tap.cooldownUntil) {
      whisper('Taps stay special: your next one is ready in ' + Math.ceil((tap.cooldownUntil - now) / 1000) + ' s.');
      return;
    }
    clearTimeout(tap.idle);
    if (tap.sent) { tap.marks = []; tap.sent = false; renderMine(); }
    tap.holding = true;
    tap.t0 = now;
  }

  function pressEnd() {
    if (!tap.holding) return;
    tap.holding = false;
    const ms = performance.now() - tap.t0;
    if (ms >= 3000) {
      tap.marks = [];
      renderMine();
      resetHint();
      sendHeartbeat();
      return;
    }
    tap.marks = tap.marks.concat([ms < 250 ? 'dot' : 'dash']).slice(-8);
    renderMine();
    resetHint();
    tap.idle = setTimeout(sendMarks, 1600);
  }

  function startCooldown() {
    tap.cooldownUntil = performance.now() + COOLDOWN;
    tapGlyph.style.setProperty('--cool', COOLDOWN + 'ms');
    retrigger(tapGlyph, 'cooling');
    setTimeout(() => tapGlyph.classList.remove('cooling'), COOLDOWN);
  }

  function echo(marks, color) {
    const beatMs = 60000 / me.bpm;
    let t = 0;
    marks.forEach((m) => {
      if (m === ' ') { t += beatMs; return; }
      setTimeout(() => spawnRipple('bottom', { color, op: m === 'dash' ? 0.42 : 0.32, dur: m === 'dash' ? 2.2 : 1.6, width: m === 'dash' ? 8 : 6, force: true }), t);
      t += beatMs * (m === 'dash' ? 1.4 : 0.8);
    });
  }

  function deliverable() { return ju.mode === 'awake'; }

  function sendMarks() {
    const marks = tap.marks.slice();
    if (!marks.length) return;
    const word = LIB[codeOf(marks)] || null;
    const entry = { t: new Date(), dir: 'out', glyph: glyphOf(marks), word: word || 'your pattern', marks };
    tap.sent = true;
    mineG.classList.add('sent');
    hint.textContent = 'SENT';
    hint.style.fill = '#ffffff';
    setTimeout(resetHint, 1800);
    startCooldown();
    if (!deliverable()) {
      entry.status = 'Waiting';
      tap.queue.push(entry);
      whisper(ju.mode === 'asleep'
        ? 'Your partner’s asleep. Your ' + (word ? '“' + word + '”' : 'tap') + ' will wait until they wake.'
        : 'Your partner has no signal. Your tap will wait for them.', 5500);
    } else {
      entry.status = 'Delivered';
      echo(marks, '#ff8a7a');
      whisper('Sent ' + (word ? '“' + word + '”' : glyphOf(marks)) + '. It flashes in your half of your partner’s screen, at your pace.', 5000);
    }
    log.unshift(entry);
    renderThread(true);
  }

  function sendHeartbeat() {
    const entry = { t: new Date(), dir: 'out', kind: 'beat', glyph: 'beat', word: 'live heartbeat' };
    startCooldown();
    if (!deliverable()) {
      entry.status = 'Waiting';
      tap.queue.push(entry);
      whisper('Your partner ' + (ju.mode === 'asleep' ? 'is asleep' : 'has no signal') + '. Your heartbeat will reach them later.', 5000);
    } else {
      entry.status = 'Delivered';
      echo(['dot', 'dot', 'dot', 'dot', 'dot', 'dot'], '#ff8a7a');
      whisper('Sending your live heartbeat into your partner’s half.', 4500);
    }
    hint.textContent = 'SENT';
    hint.style.fill = '#ffffff';
    setTimeout(resetHint, 1800);
    log.unshift(entry);
    renderThread();
  }

  function flushQueue() {
    if (!tap.queue.length || !deliverable()) return;
    const first = tap.queue[0];
    tap.queue.forEach((e) => { e.status = 'Delivered'; });
    tap.queue = [];
    if (first.marks) echo(first.marks, '#ff8a7a');
    whisper('Your partner’s back. Your ' + (first.word ? '“' + first.word + '”' : 'tap') + ' was delivered.', 5000);
    renderThread();
  }

  /* Your partner taps you: it plays in their half, at their pace */
  let wordTimer = null;
  function receiveTap(word) {
    if (ju.mode === 'offline') { whisper('Your partner has no signal right now.'); return; }
    const marks = PATTERNS[word];
    recvG.innerHTML = '';
    const els = layoutMarks(marks, 90).map((d) => make('path', { class: 'mark rm', d }, recvG));
    recvG.classList.add('show');
    const beatMs = 60000 / Math.max(ju.bpm, 40);
    let t = 500, k = 0;
    marks.forEach((m) => {
      if (m === ' ') { t += beatMs; return; }
      const el = els[k++];
      const on = m === 'dot' ? beatMs * 0.6 : beatMs * 1.5;
      setTimeout(() => {
        el.classList.add('lit');
        spawnRipple('bottom', { color: '#8a98ff', op: m === 'dot' ? 0.4 : 0.5, dur: m === 'dot' ? 1.6 : 2.2, width: m === 'dot' ? 6 : 9, force: true });
      }, t);
      setTimeout(() => el.classList.remove('lit'), t + on);
      t += on + beatMs * 0.55;
    });
    setTimeout(() => {
      recvG.classList.remove('show');
    }, t + 400);
    log.unshift({ t: new Date(), dir: 'in', glyph: glyphOf(marks), marks, word, status: 'Seen' });
    renderThread(true);
  }

  const dialHit = $('dialHit');
  dialHit.addEventListener('pointerdown', (e) => { e.preventDefault(); dialHit.setPointerCapture(e.pointerId); pressStart(); });
  dialHit.addEventListener('pointerup', pressEnd);
  dialHit.addEventListener('pointercancel', pressEnd);
  dialHit.addEventListener('contextmenu', (e) => e.preventDefault());

  /* ============================================================
     Details popup
     ============================================================ */
  const sheet = $('sheet');
  const tabs = Array.from(sheet.querySelectorAll('[role="tab"]'));
  let sheetOpen = false;
  let lastFocus = null;
  let liveTimer = null;
  let activeTab = 'now';

  function openSheet() {
    if (sheetOpen) return;
    sheetOpen = true;
    lastFocus = document.activeElement;
    screen.classList.add('sheet-open');
    sheet.setAttribute('aria-hidden', 'false');
    selectTab(activeTab);
    updateNow();
    drawNight();
    renderThread();
    liveTimer = setInterval(updateNow, 400);
    setTimeout(() => $('closeSheet').focus(), 50);
  }
  function closeSheet() {
    if (!sheetOpen) return;
    sheetOpen = false;
    screen.classList.remove('sheet-open');
    sheet.setAttribute('aria-hidden', 'true');
    clearInterval(liveTimer);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function selectTab(id) {
    activeTab = id;
    const btn = tabs.find((t) => t.dataset.tab === id);
    const thumb = $('segThumb');
    if (btn && thumb) { thumb.style.width = btn.offsetWidth + 'px'; thumb.style.transform = 'translateX(' + btn.offsetLeft + 'px)'; }
    tabs.forEach((t) => {
      const on = t.dataset.tab === id;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      $('panel-' + t.dataset.tab).hidden = !on;
    });
  }
  $('detailsBtn').addEventListener('click', openSheet);
  $('closeSheet').addEventListener('click', closeSheet);
  $('backdrop').addEventListener('click', closeSheet);
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => selectTab(t.dataset.tab));
    t.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      selectTab(n.dataset.tab);
      n.focus();
    });
  });
  sheet.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const f = Array.from(sheet.querySelectorAll('button, input')).filter((b) => b.tabIndex !== -1 && b.offsetParent !== null);
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  });

  /* NOW: each person's own live heartbeat */
  const TRACE = { w: 230, h: 56, span: 4000, n: 115 };
  const traceEls = { me: $('traceMe'), ju: $('traceJu') };
  const pulseShape = (ms) => {
    const q = ms / 1000;
    return 13 * Math.exp(-Math.pow((q - 0.05) / 0.018, 2)) - 4 * Math.exp(-Math.pow((q - 0.1) / 0.025, 2)) + 2.5 * Math.exp(-Math.pow((q - 0.3) / 0.06, 2));
  };
  function updateTraces(now) {
    [me, ju].forEach((p) => {
      const svg = traceEls[p.key];
      const path = svg.firstElementChild;
      const base = TRACE.h * 0.62;
      svg.classList.toggle('off', p.mode === 'offline');
      if (p.mode === 'offline') { path.setAttribute('d', 'M0 ' + base + ' L' + TRACE.w + ' ' + base); return; }
      const amp = p.mode === 'asleep' ? 0.45 : 1;
      let d = '';
      for (let i = 0; i <= TRACE.n; i++) {
        const t = now - (1 - i / TRACE.n) * TRACE.span;
        let v = 0;
        for (const b of p.beats || []) { const dd = t - b; if (dd > 0 && dd < 700) v += pulseShape(dd); }
        d += (i ? ' L' : 'M') + f1((i / TRACE.n) * TRACE.w) + ' ' + f1(base - v * amp);
      }
      path.setAttribute('d', d);
    });
  }

  const minuteBar = $('dMinuteBar');
  for (let i = 0; i < 60; i++) minuteBar.appendChild(document.createElement('i'));

  const stateWord = { awake: 'Awake', asleep: 'Asleep', offline: 'No signal' };
  function updateNow() {
    const now = new Date();
    $('dMeWhere').textContent = 'ME · ' + me.city + ' · ' + fmtTime(now, me.tz);
    $('dJuWhere').textContent = 'PARTNER · ' + ju.city + ' · ' + fmtTime(now, ju.tz);
    $('dMeBpm').textContent = me.mode === 'offline' ? '—' : Math.round(me.bpm);
    $('dJuBpm').textContent = ju.mode === 'offline' ? '—' : Math.round(ju.bpm);
    $('dMeState').textContent = stateWord[me.mode];
    $('dJuState').textContent = stateWord[ju.mode];
    const m = now.getMinutes();
    const lit = minuteLit.filter(Boolean).length;
    $('dShared').textContent = lit + (lit === 1 ? ' minute' : ' minutes');
    Array.from(minuteBar.children).forEach((el, i) => {
      el.className = minuteLit[i] ? 'lit' : i === m ? 'now' : '';
    });
    $('dHourMe').textContent = nf(me.hourBeats);
    $('dHourJu').textContent = nf(ju.hourBeats);
  }

  /* TONIGHT: last six hours */
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function nightData() {
    const pr = PRESETS[preset];
    const R = rng(42);
    const N = 73;
    const bump = (t, c, w) => Math.exp(-Math.pow((t - c) / w, 2));
    const out = [];
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      let m = 80 + 5 * Math.sin(i * 0.33) + 44 * bump(t, 0.3, 0.045) + (R() - 0.5) * 4;
      let j = 73 + 5 * Math.sin(i * 0.27 + 1) + 32 * bump(t, 0.12, 0.04) + (R() - 0.5) * 4;
      if (t > 0.55 && t < 0.63) j = m + (R() - 0.5) * 2.4;
      const w = clamp((t - 0.78) / 0.2, 0, 1);
      m = lerp(m, pr.me[0], w);
      j = lerp(j, pr.ju[0], w);
      out.push({
        t,
        me: m,
        ju: pr.ju[1] === 'offline' && t > 0.92 ? null : j,
        meSleep: pr.me[1] === 'asleep' && t > 0.86,
        juSleep: pr.ju[1] === 'asleep' && t > 0.84
      });
    }
    return out;
  }
  /* TONIGHT: two smooth lines of light; hover or drag to read a moment */
  const NIGHT = { x0: 8, x1: 496, yTop: 14, yBot: 150, N: 73 };
  const nX = (t) => NIGHT.x0 + t * (NIGHT.x1 - NIGHT.x0);
  const nY = (b) => NIGHT.yTop + ((140 - clamp(b, 40, 140)) / 100) * (NIGHT.yBot - NIGHT.yTop);
  let night = null;

  function smoothPath(pts) {
    if (pts.length < 2) return '';
    let d = 'M' + f1(pts[0][0]) + ' ' + f1(pts[0][1]);
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      d += ' C' + [
        p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6,
        p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6,
        p2[0], p2[1]
      ].map(f1).join(' ');
    }
    return d;
  }
  const segmentsOf = (data, key) => {
    const out = [];
    let cur = [];
    data.forEach((p) => {
      if (p[key] == null) { if (cur.length) out.push(cur); cur = []; return; }
      cur.push([nX(p.t), nY(p[key])]);
    });
    if (cur.length) out.push(cur);
    return out;
  };
  const timeAt = (t) => new Date(Date.now() - (1 - t) * 6 * 3600000);

  function drawNight() {
    const svg = $('nightChart');
    svg.innerHTML = '';
    const { x0, x1, yTop, yBot } = NIGHT;
    const raw = nightData();
    const smooth = (key) => raw.map((p, i) => {
      if (p[key] == null) return null;
      let s = 0, n = 0;
      for (let k = -2; k <= 2; k++) { const q = raw[i + k]; if (q && q[key] != null) { s += q[key]; n++; } }
      return s / n;
    });
    const sMe = smooth('me'), sJu = smooth('ju');
    const data = raw.map((p, i) => ({ t: p.t, me: sMe[i], ju: sJu[i], meSleep: p.meSleep, juSleep: p.juSleep }));

    const defs = make('defs', null, svg);
    const vgrad = (id, color, a) => {
      const g = make('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
      make('stop', { offset: 0, 'stop-color': color, 'stop-opacity': a }, g);
      make('stop', { offset: 1, 'stop-color': color, 'stop-opacity': 0 }, g);
    };
    vgrad('areaMe', '#ff5a44', 0.26);
    vgrad('areaJu', '#5a6cff', 0.3);
    vgrad('washStep', '#ffffff', 0.12);
    make('feGaussianBlur', { stdDeviation: 2.5 }, make('filter', { id: 'nGlow', x: '-10%', y: '-50%', width: '120%', height: '200%' }, defs));

    /* quiet hour columns */
    for (let h = 0; h < 6; h++) {
      make('rect', { x: f1(nX(h / 6)), y: yTop, width: f1(nX(1 / 6) - x0), height: yBot - yTop, fill: h % 2 ? 'rgba(255,255,255,0.022)' : 'rgba(255,255,255,0)' }, svg);
      if (h > 0) make('line', { x1: f1(nX(h / 6)), x2: f1(nX(h / 6)), y1: yTop, y2: yBot, class: 'col-line' }, svg);
      const d = timeAt(h / 6);
      make('text', { class: 'chart-hour', x: f1(nX(h / 6) + 6), y: yBot + 18 }, svg).textContent = fmtTime(d, me.tz).replace(':' + String(d.getMinutes()).padStart(2, '0'), '');
    }
    make('text', { class: 'chart-hour', x: x1, y: yBot + 18, style: 'text-anchor: end' }, svg).textContent = 'NOW';

    /* asleep: a faint cool wash */
    const sleepRuns = (key) => {
      const r = [];
      let s = null;
      data.forEach((d, i) => {
        if (d[key] && s === null) s = i;
        if ((!d[key] || i === data.length - 1) && s !== null) { r.push([data[s].t, d.t]); s = null; }
      });
      return r;
    };
    sleepRuns('juSleep').concat(sleepRuns('meSleep')).forEach(([a, b]) => {
      make('rect', { x: f1(nX(a)), y: yTop, width: f1(nX(b) - nX(a)), height: yBot - yTop, fill: 'rgba(120,130,255,0.07)' }, svg);
    });

    /* in-step stretches */
    const runs = [];
    let start = null;
    data.forEach((p, i) => {
      const on = p.ju != null && p.me != null && Math.abs(p.me - p.ju) < 2.5;
      if (on && start === null) start = i;
      if ((!on || i === data.length - 1) && start !== null) {
        const end = on ? i : i - 1;
        if (end > start) runs.push({ i0: start, i1: end });
        start = null;
      }
    });

    /* light washes under each line, then the lines */
    [['me', 'areaMe', 'me'], ['ju', 'areaJu', 'ju']].forEach(([key, grad, cls]) => {
      segmentsOf(data, key).forEach((pts) => {
        const line = smoothPath(pts);
        make('path', { d: line + ' L' + f1(pts[pts.length - 1][0]) + ' ' + yBot + ' L' + f1(pts[0][0]) + ' ' + yBot + ' Z', fill: 'url(#' + grad + ')' }, svg);
        make('path', { class: 'chart-line ' + cls, d: line }, svg);
      });
    });

    /* in step: the two lines merge into white light, with a mark on the floor */
    runs.forEach((r) => {
      const pts = [];
      for (let i = r.i0; i <= r.i1; i++) pts.push([nX(data[i].t), nY((data[i].me + data[i].ju) / 2)]);
      const d = smoothPath(pts);
      make('path', { d, class: 'step-glow', filter: 'url(#nGlow)' }, svg);
      make('path', { d, class: 'step-line' }, svg);
      make('line', { class: 'step-floor', x1: f1(nX(data[r.i0].t)), x2: f1(nX(data[r.i1].t)), y1: yBot - 1, y2: yBot - 1 }, svg);
    });

    /* hover layer */
    const hov = make('g', { class: 'n-hover' }, svg);
    const wash = make('rect', { y: yTop, height: yBot - yTop, fill: 'url(#washStep)', opacity: 0 }, hov);
    const scrub = make('line', { class: 'n-scrub', y1: yTop, y2: yBot }, hov);
    const dMe = make('circle', { r: 4, fill: 'url(#knobMe)', class: 'n-dot me' }, hov);
    const dJu = make('circle', { r: 4, fill: 'url(#knobJu)', class: 'n-dot ju' }, hov);
    const tip = make('g', { class: 'n-tip' }, hov);
    const tipBox = make('rect', { rx: 9, height: 46 }, tip);
    const tipTime = make('text', { class: 'n-tip-time', x: 10, y: 15 }, tip);
    const tipVals = make('text', { class: 'n-tip-vals', x: 10, y: 30 }, tip);
    const tMe = make('tspan', { class: 'me-t' }, tipVals);
    const tSep = make('tspan', { class: 'sep-t' }, tipVals);
    const tJu = make('tspan', { class: 'ju-t' }, tipVals);
    tSep.textContent = '   ';
    const tipNote = make('text', { class: 'n-tip-note', x: 10, y: 41 }, tip);
    make('rect', { class: 'n-catch', x: x0, y: 0, width: x1 - x0, height: yBot + 24 }, svg);

    night = { data, runs, hov, wash, scrub, dMe, dJu, tip, tipBox, tipTime, tMe, tJu, tipNote, idx: data.length - 1 };

    let s = 'Your hearts stayed close most of the night.';
    const best = runs.reduce((b, r) => (r.i1 - r.i0 > (b ? b.i1 - b.i0 : -1) ? r : b), null);
    if (best) {
      const mid = data[Math.round((best.i0 + best.i1) / 2)].t;
      s = 'Longest stretch in step: about ' + (best.i1 - best.i0 + 1) * 5 + ' minutes, around ' + fmtTime(timeAt(mid), me.tz) + '.';
    }
    if (PRESETS[preset].ju[1] === 'asleep') s += ' Your partner has been asleep for the last hour.';
    if (PRESETS[preset].ju[1] === 'offline') s += ' Your partner’s signal dropped a few minutes ago.';
    $('nightSummary').textContent = s;
  }

  function showMoment(i) {
    if (!night) return;
    const n = night;
    i = clamp(i, 0, n.data.length - 1);
    n.idx = i;
    const d = n.data[i];
    const x = nX(d.t);
    n.hov.classList.add('on');
    n.scrub.setAttribute('x1', f1(x));
    n.scrub.setAttribute('x2', f1(x));
    n.dMe.setAttribute('cx', f1(x));
    n.dMe.setAttribute('cy', f1(nY(d.me)));
    n.dJu.style.display = d.ju == null ? 'none' : '';
    if (d.ju != null) { n.dJu.setAttribute('cx', f1(x)); n.dJu.setAttribute('cy', f1(nY(d.ju))); }
    const run = n.runs.find((r) => i >= r.i0 && i <= r.i1);
    if (run) {
      const a = nX(n.data[run.i0].t), b = nX(n.data[run.i1].t);
      n.wash.setAttribute('x', f1(a - 4));
      n.wash.setAttribute('width', f1(b - a + 8));
      n.wash.setAttribute('opacity', 1);
    } else {
      n.wash.setAttribute('opacity', 0);
    }
    n.tipTime.textContent = fmtTime(timeAt(d.t), me.tz) + (d.t > 0.995 ? ' · now' : '');
    n.tMe.textContent = 'Me ' + Math.round(d.me);
    n.tJu.textContent = d.ju == null ? 'Partner —' : 'Partner ' + Math.round(d.ju);
    n.tipNote.textContent = run
      ? 'In step for ' + (run.i1 - run.i0 + 1) * 5 + ' min'
      : d.juSleep ? 'Partner asleep' : d.meSleep ? 'You were asleep' : d.ju == null ? 'No signal' : '';
    n.tipNote.classList.toggle('step', !!run);
    const h = n.tipNote.textContent ? 50 : 38;
    n.tipBox.setAttribute('height', h);
    const w = Math.max(n.tipTime.getComputedTextLength(), n.tMe.getComputedTextLength() + n.tJu.getComputedTextLength() + 14, n.tipNote.getComputedTextLength()) + 20;
    n.tipBox.setAttribute('width', f1(w));
    const tx = x + 12 + w > NIGHT.x1 ? x - 12 - w : x + 12;
    const yTopOfLines = Math.min(nY(d.me), d.ju == null ? 999 : nY(d.ju));
    const ty = yTopOfLines - h - 10 < NIGHT.yTop ? Math.max(nY(d.me), d.ju == null ? 0 : nY(d.ju)) + 10 : yTopOfLines - h - 10;
    n.tip.setAttribute('transform', 'translate(' + f1(tx) + ' ' + f1(clamp(ty, 2, NIGHT.yBot - h)) + ')');
  }
  function hideMoment() { if (night) night.hov.classList.remove('on'); }

  (() => {
    const svg = $('nightChart');
    const toIndex = (e) => {
      const pt = svg.createSVGPoint();
      pt.x = e.clientX;
      pt.y = e.clientY;
      const p = pt.matrixTransform(svg.getScreenCTM().inverse());
      return Math.round(clamp((p.x - NIGHT.x0) / (NIGHT.x1 - NIGHT.x0), 0, 1) * (NIGHT.N - 1));
    };
    svg.addEventListener('pointermove', (e) => showMoment(toIndex(e)));
    svg.addEventListener('pointerdown', (e) => showMoment(toIndex(e)));
    svg.addEventListener('pointerleave', hideMoment);
    svg.addEventListener('focus', () => showMoment(night ? night.idx : 0));
    svg.addEventListener('blur', hideMoment);
    svg.addEventListener('keydown', (e) => {
      if (!night) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); showMoment(night.idx - 1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); showMoment(night.idx + 1); }
    });
  })();

  /* TAPS: a quiet thread of light — a messenger made of morse */
  const thread = $('thread');
  const composerNote = $('composerNote');
  function morseEl(e) {
    const wrap = document.createElement('div');
    wrap.className = 'morse';
    if (e.kind === 'beat') {
      for (let i = 0; i < 5; i++) {
        const m = document.createElement('i');
        m.className = 'm dot hb';
        m.style.animationDelay = (i * 0.16) + 's';
        wrap.appendChild(m);
      }
      return wrap;
    }
    (e.marks || []).forEach((k) => {
      if (k === ' ') { const g = document.createElement('span'); g.className = 'lg'; wrap.appendChild(g); return; }
      const m = document.createElement('i');
      m.className = 'm ' + k;
      wrap.appendChild(m);
    });
    return wrap;
  }
  function renderThread(playNewest) {
    thread.innerHTML = '';
    const items = log.slice(0, 12).reverse();
    items.forEach((e, idx) => {
      if (e.kind === 'code') {
        const li = document.createElement('li');
        li.className = 'msg sys' + (playNewest && idx === items.length - 1 ? ' new' : '');
        const line = document.createElement('div');
        line.className = 'sys-line';
        line.appendChild(document.createTextNode('New shared code · “' + e.word + '”'));
        line.appendChild(morseInline(e.marks));
        li.appendChild(line);
        thread.appendChild(li);
        return;
      }
      const li = document.createElement('li');
      li.className = 'msg ' + e.dir + (e.status === 'Waiting' ? ' waiting' : '');
      const bubble = document.createElement('div');
      bubble.className = 'bubble';
      const mo = morseEl(e);
      bubble.appendChild(mo);
      li.appendChild(bubble);
      const meta = document.createElement('div');
      meta.className = 'meta';
      const parts = [e.kind === 'beat' ? 'live heartbeat' : e.word, fmtTime(e.t, me.tz)];
      if (e.dir === 'out') parts.push(e.status === 'Waiting' ? 'waiting' : e.status.toLowerCase());
      meta.textContent = parts.join(' · ');
      li.appendChild(meta);
      if (playNewest && idx === items.length - 1 && e.kind !== 'beat') {
        li.classList.add('new');
        Array.from(mo.querySelectorAll('.m')).forEach((c, k) => { c.style.animationDelay = (0.2 + k * 0.3) + 's'; });
      }
      thread.appendChild(li);
    });
    thread.scrollTop = thread.scrollHeight;
  }
  /* tap back with one of your shared patterns */
  /* the codes, as chips: on the screen in TAP mode, and as "tap back" buttons */
  const quickRow = $('quickRow');
  const screenPatterns = document.querySelector('.patterns');
  function morseInline(marks) {
    const w = document.createElement('span');
    w.className = 'morse';
    marks.forEach((k) => {
      const m = document.createElement(k === ' ' ? 'span' : 'i');
      m.className = k === ' ' ? 'lg' : 'm ' + k;
      w.appendChild(m);
    });
    return w;
  }
  function renderPatterns() {
    screenPatterns.innerHTML = '';
    Object.keys(PATTERNS).slice(0, 6).forEach((word) => {
      const c = document.createElement('span');
      c.textContent = word;
      const b = document.createElement('b');
      b.textContent = glyphOf(PATTERNS[word]);
      c.appendChild(b);
      screenPatterns.appendChild(c);
    });
    quickRow.innerHTML = '';
    Object.keys(PATTERNS).forEach((word) => {
      const btn = document.createElement('button');
      btn.className = 'quick';
      btn.dataset.word = word;
      btn.setAttribute('aria-label', 'Send ' + word);
      btn.appendChild(morseInline(PATTERNS[word]));
      btn.appendChild(document.createTextNode(word));
      quickRow.appendChild(btn);
      if (!BUILTIN.includes(word)) {
        const del = document.createElement('button');
        del.className = 'quick-del';
        del.dataset.del = word;
        del.setAttribute('aria-label', 'Delete the code ' + word);
        del.textContent = '×';
        quickRow.appendChild(del);
      }
    });
    const add = document.createElement('button');
    add.className = 'quick add';
    add.id = 'newCode';
    add.textContent = '+ New code';
    quickRow.appendChild(add);
  }
  quickRow.addEventListener('click', (e) => {
    const del = e.target.closest('.quick-del');
    if (del) {
      removePattern(del.dataset.del);
      saveCodes();
      renderPatterns();
      composerNote.textContent = '“' + del.dataset.del + '” was removed.';
      return;
    }
    const btn = e.target.closest('.quick');
    if (!btn) return;
    if (btn.id === 'newCode') { openEditor(); return; }
    const now = performance.now();
    if (now < tap.cooldownUntil) {
      composerNote.textContent = 'Next tap in ' + Math.ceil((tap.cooldownUntil - now) / 1000) + ' s';
      return;
    }
    clearTimeout(tap.idle);
    tap.marks = PATTERNS[btn.dataset.word].slice();
    composerNote.textContent = '';
    renderMine();
    sendMarks();
  });

  /* make a new code together */
  const editor = $('codeEditor');
  const composer = document.querySelector('.composer');
  const ceName = $('ceName');
  const cePreview = $('cePreview');
  const ceNote = $('ceNote');
  let draft = [];
  const CE_HINT = 'Saved codes are shared with your partner.';
  function drawDraft() {
    cePreview.innerHTML = '';
    if (!draft.length) {
      const p = document.createElement('span');
      p.className = 'ce-empty';
      p.textContent = 'Add dots and dashes';
      cePreview.appendChild(p);
    } else {
      cePreview.appendChild(morseInline(draft));
    }
    cePreview.setAttribute('aria-label', draft.length ? 'Pattern: ' + glyphOf(draft) : 'No pattern yet');
  }
  function openEditor() {
    draft = [];
    ceName.value = '';
    ceNote.textContent = CE_HINT;
    ceNote.classList.remove('warn');
    drawDraft();
    editor.hidden = false;
    composer.hidden = true;
    ceName.focus();
  }
  function closeEditor() {
    editor.hidden = true;
    composer.hidden = false;
    $('newCode') && $('newCode').focus();
  }
  editor.addEventListener('click', (e) => {
    const k = e.target.closest('.ce-key');
    if (!k) return;
    const key = k.dataset.k;
    const marksOnly = draft.filter((m) => m !== ' ').length;
    if (key === 'undo') draft.pop();
    else if (key === 'gap') { if (draft.length && draft[draft.length - 1] !== ' ') draft.push(' '); }
    else if (marksOnly < 8) draft.push(key);
    drawDraft();
  });
  $('ceCancel').addEventListener('click', closeEditor);
  $('ceSave').addEventListener('click', () => {
    const word = ceName.value.trim().toLowerCase();
    while (draft[draft.length - 1] === ' ') draft.pop();
    const warn = (msg) => { ceNote.textContent = msg; ceNote.classList.add('warn'); };
    if (!word) return warn('Give the code a meaning first.');
    if (PATTERNS[word]) return warn('You already have a code for “' + word + '”.');
    if (!draft.some((m) => m !== ' ')) return warn('Add at least one dot or dash.');
    const taken = LIB[codeOf(draft)];
    if (taken) return warn('That pattern already means “' + taken + '”.');
    addPattern(word, draft.slice());
    saveCodes();
    renderPatterns();
    log.unshift({ t: new Date(), dir: 'out', kind: 'code', word, marks: draft.slice(), glyph: glyphOf(draft), status: 'Shared' });
    renderThread(true);
    closeEditor();
  });
  editor.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); closeEditor(); }
    if (e.key === 'Enter' && e.target === ceName) { e.preventDefault(); $('ceSave').click(); }
  });
  renderPatterns();

  /* ============================================================
     Presets (prototype controls)
     ============================================================ */
  const presetRow = $('presetRow');
  const presetBtns = {};
  Object.keys(PRESETS).forEach((k) => {
    const b = document.createElement('button');
    b.className = 'ctrl';
    b.textContent = PRESETS[k].label;
    b.addEventListener('click', () => applyPreset(k));
    presetRow.appendChild(b);
    presetBtns[k] = b;
  });

  function applyPreset(k, first) {
    preset = k;
    const pr = PRESETS[k];
    me.target = pr.me[0]; me.mode = pr.me[1];
    ju.target = pr.ju[0]; ju.mode = pr.ju[1];
    lock = !!pr.lock;
    if (first) { me.base = me.target; ju.base = ju.target; me.sc.y = ySc(me.base); ju.sc.y = ySc(ju.base); }
    [me, ju].forEach((p) => {
      p.sc.knob.setAttribute('class', 'knob ' + p.key + ' ' + p.mode);
      p.sc.bump.setAttribute('class', 'bump ' + p.key + ' ' + p.mode);
      p.sc.glow.setAttribute('fill', p.mode === 'asleep' ? 'url(#kGlowGrey)' : p === me ? 'url(#kGlowMe)' : 'url(#kGlowJu)');
    });
    placeJu.classList.toggle('is-off', ju.mode === 'offline');
    placeMe.classList.toggle('is-off', me.mode === 'offline');
    Object.keys(presetBtns).forEach((key) => presetBtns[key].setAttribute('aria-pressed', String(key === k)));
    if (sheetOpen) { updateNow(); drawNight(); }
    flushQueue();
  }

  $('recvGoodnight').addEventListener('click', () => receiveTap('goodnight'));
  $('recvHi').addEventListener('click', () => receiveTap('hi'));

  /* ============================================================
     Keyboard
     ============================================================ */
  let spaceDown = false;
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (!editor.hidden) { closeEditor(); return; } closeSheet(); return; }
    if (sheetOpen) return;
    const onControl = e.target.closest && e.target.closest('.screen button') && e.target !== dialHit;
    if (e.code === 'Space' && !onControl) {
      e.preventDefault();
      if (document.activeElement && document.activeElement.closest('.controls')) document.activeElement.blur();
      if (!e.repeat && !spaceDown) { spaceDown = true; pressStart(); }
      return;
    }
    if (e.key === '1') setMode('state');
    if (e.key === '2') setMode('time');
    if (e.key === '3') setMode('tap');
    if (e.key === 'n' || e.key === 'N') openSheet();
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space' && spaceDown) { spaceDown = false; pressEnd(); }
  });

  /* ============================================================
     Start
     ============================================================ */
  const start = new Date();
  me.hourBeats = Math.round(76 * (start.getMinutes() + start.getSeconds() / 60));
  ju.hourBeats = Math.round(68 * (start.getMinutes() + start.getSeconds() / 60));
  log.push(
    { t: new Date(Date.now() - 62 * 60000), dir: 'in', glyph: glyphOf(PATTERNS.hi), marks: PATTERNS.hi, word: 'hi', status: 'Seen' },
    { t: new Date(Date.now() - 3 * 3600000), dir: 'out', glyph: glyphOf(PATTERNS['call me']), marks: PATTERNS['call me'], word: 'call me', status: 'Delivered' }
  );
  seedMinutes();
  applyPreset(preset, true);
  updateClock();
  setInterval(updateClock, 10000);
  fit();
  requestAnimationFrame((t) => { last = t; requestAnimationFrame(frame); });
  setTimeout(() => receiveTap('goodnight'), 5000);
})();
