// Landing-page art. Rings of dots radiate from a core; each 12s loop the noise resolves into a guest
// shape, which holds, says something, and dissolves. The cast rotates guests loop by loop. Every motion
// is periodic in the loop and the noise drifts continuously, so it never seams and never repeats.
// Developer controls (scene picker, pause, jump-to-formed) only run with ?dev in the URL.
(() => {
  const DEV = new URLSearchParams(location.search).has('dev');
  const LOOP = 12000;
  const TAU = Math.PI * 2;

  // ---------- Helpers ----------
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const lerp = (a, b, k) => a + (b - a) * k;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = matchMedia('(pointer: coarse)');
  const intro = document.querySelector('.intro');

  // Seeded value noise, 0..1.
  const perm = new Uint8Array(512), val = new Float32Array(256);
  {
    let seed = 1337;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 256; i++) { perm[i] = i; val[i] = rand(); }
    for (let i = 255; i > 0; i--) { const j = (rand() * (i + 1)) | 0; const t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
    for (let i = 256; i < 512; i++) perm[i] = perm[i - 256];
  }
  const hash = (i, j, k) => val[perm[perm[perm[i & 255] + (j & 255)] + (k & 255)]];
  const fade = (t) => t * t * (3 - 2 * t);
  const noise3 = (x, y, z) => {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
    const u = fade(x - X), v = fade(y - Y), w = fade(z - Z);
    return lerp(
      lerp(lerp(hash(X, Y, Z), hash(X + 1, Y, Z), u), lerp(hash(X, Y + 1, Z), hash(X + 1, Y + 1, Z), u), v),
      lerp(lerp(hash(X, Y, Z + 1), hash(X + 1, Y, Z + 1), u), lerp(hash(X, Y + 1, Z + 1), hash(X + 1, Y + 1, Z + 1), u), v),
      w
    );
  };
  const fbm = (x, y, z) => noise3(x, y, z) * 0.65 + noise3(x * 2.13 + 17, y * 2.13 + 9, z * 1.7) * 0.35;

  // Where the artwork sits: right of the intro on wide screens, above it on narrow ones.
  const stageFor = (w, h) => {
    if (w > h * 1.15) {
      const s = Math.min(w * 0.56, h * 0.84);
      return { cx: Math.max(w * 0.6, w - s / 2 - w * 0.06), cy: h * 0.5, s };
    }
    const s = Math.min(w * 0.92, h * 0.6);
    return { cx: w * 0.5, cy: h * 0.4, s };
  };

  // ---------- Scene framework ----------
  const S = 0.86, CY = 0.31 * S;                      // rings radiate from the Defect's core
  const form = (t) => sm(0.28, 0.46, t) * (1 - sm(0.8, 0.97, t));
  const INK = '#ff0000', CORE = '#0000ff';            // region colours in scene masks

  // Raster scenes: draw in unit space (-1..1) with region colours; dots sample the resulting masks.
  const M = 200;
  function rasterize(draw) {
    const c = document.createElement('canvas');
    c.width = c.height = M;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.setTransform(M / 2, 0, 0, M / 2, M / 2, M / 2);
    draw(g);
    const px = g.getImageData(0, 0, M, M).data;
    const region = new Uint8Array(M * M), dist = new Float32Array(M * M);
    for (let k = 0; k < M * M; k++) {
      if (px[4 * k + 3] > 110) { region[k] = px[4 * k] >= px[4 * k + 2] ? 1 : 2; dist[k] = 1e9; }
    }
    // chamfer distance (in cells) from each inside cell to the nearest outside cell, for crisp edges
    const at = (x, y) => (x < 0 || y < 0 || x >= M || y >= M ? 0 : dist[y * M + x]);
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
      const k = y * M + x; if (!dist[k]) continue;
      dist[k] = Math.min(dist[k], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.414, at(x + 1, y - 1) + 1.414);
    }
    for (let y = M - 1; y >= 0; y--) for (let x = M - 1; x >= 0; x--) {
      const k = y * M + x; if (!dist[k]) continue;
      dist[k] = Math.min(dist[k], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.414, at(x - 1, y + 1) + 1.414);
    }
    return { region, dist };
  }

  function rasterScene(opts) {
    const scene = { ...opts, mask: null };
    scene.build = () => { scene.mask = rasterize(opts.draw); };
    scene.sample = (x, y, t, out) => {
      if (opts.extra && opts.extra(x, y, t, out)) return;
      const gx = Math.floor((x + 1) * (M / 2)), gy = Math.floor((y + 1) * (M / 2));
      const k = gy * M + gx, reg = gx >= 0 && gy >= 0 && gx < M && gy < M ? scene.mask.region[k] : 0;
      if (!reg) { out.tsz = 0.45; out.tal = 0.1; out.col = 0; return; }
      const edge = scene.mask.dist[k] < 3;
      out.tsz = edge ? 1.8 : 0.95; out.tal = edge ? 1 : 0.7; out.col = reg === 2 ? 1 : 0;
    };
    return scene;
  }

  // ---------- The Defect and its channelled orbs ----------
  const PLATE_K = 0.8;                                 // plate shrunk about its core to make room for the orb
  // The orb channels in ~2s after the plate forms: it appears at 10 o'clock, whips over the top in a
  // high arc, settles at 2 o'clock, then is evoked: it bursts and shoves the surrounding dots outward.
  const CH = { rx: 0.85, ry: 1.2, r: 0.15 };
  const ORB_IN = 0.6, ORB_GO = 0.605, ORB_LAND = 0.69, EVOKE = 0.76, EVOKE_LEN = 0.07;
  const orbVis = (t) => (t < EVOKE ? sm(ORB_IN - 0.01, ORB_IN + 0.006, t) : 0);
  const orbBurst = (t) => (t >= EVOKE && t < EVOKE + EVOKE_LEN ? (t - EVOKE) / EVOKE_LEN : -1);
  const ORBS = { lightning: '#ffe46b', frost: '#bfefff', dark: '#b48cff' };
  const BOLT = [[0.12, -0.85], [-0.42, 0.12], [-0.02, 0.12], [-0.22, 0.85], [0.44, -0.18], [0.04, -0.18], [0.34, -0.85]];
  const inPoly = (pts, px, py) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  const orbPos = (t) => {
    const k = Math.max(0, Math.min(1, (t - ORB_GO) / (ORB_LAND - ORB_GO)));
    const e = 1 - (1 - k) ** 3;                                  // ease-out: fast off the left, settles right
    const th = (Math.PI * 5) / 6 - e * ((Math.PI * 2) / 3);      // 150° (10 o'clock) → 30° (2 o'clock)
    const c = Math.cos(th), s = Math.sin(th);                    // superellipse: clears the plate's lobes
    return [CH.rx * Math.sign(c) * Math.sqrt(Math.abs(c)), CY - CH.ry * Math.sqrt(Math.abs(s)) + 0.015 * Math.sin(TAU * 2 * t)];
  };
  // The orb has its own dots at ~4x the field's density so a bolt or snowflake can read.
  const ORB_PTS = [];
  for (let rk = 0.06; rk <= 1.001; rk += 0.094) {
    const n = Math.max(5, Math.round((TAU * rk) / 0.094));
    const sl = Math.max(1, Math.round(n * 0.08)) * (ORB_PTS.length % 2 ? 1 : -1);
    for (let j = 0; j < n; j++) ORB_PTS.push([rk, n, j, sl, 0.6 + 0.8 * Math.random()]);   // last: burst speed
  }
  function orbStyle(kind, u, v, t, o) {
    const r = Math.hypot(u, v), rim = r > 0.86;
    if (kind === 'lightning') {
      const bolt = inPoly(BOLT, u, v), flicker = 0.75 + 0.25 * Math.sin(TAU * 18 * t);
      o[0] = bolt ? 1.7 : rim ? 1.1 : 0.55; o[1] = (bolt ? 1 : rim ? 0.75 : 0.22) * flicker;
    } else if (kind === 'frost') {
      let spoke = 1;
      for (let k = 0; k < 3; k++) { const a = (k * Math.PI) / 3; spoke = Math.min(spoke, Math.abs(-Math.sin(a) * u + Math.cos(a) * v)); }
      const flake = spoke < 0.1 && r < 0.78, tip = flake && r > 0.45 && spoke < 0.06;
      o[0] = flake ? (tip ? 1.8 : 1.6) : rim ? 1.1 : 0.55; o[1] = flake ? 1 : rim ? 0.75 : 0.22;
    } else {
      const arm = Math.sin(3 * Math.atan2(v, u) + 7 * r - TAU * 2 * t) > 0.45;
      o[0] = rim ? 1.2 : (0.3 + 1.2 * r) * (arm ? 1.3 : 0.75); o[1] = rim ? 0.85 : (0.1 + 0.9 * r) * (arm ? 1 : 0.4);
    }
  }

  const look = { x: 0, y: 0 };                        // where the Defect's pupil is looking (cursor)
  const defect = (() => {
    const RC_IN = 0.36 * S, RC_OUT = 0.47 * S, GY = -0.44 * S, GR = 0.15 * S;   // core ring, gem above it
    const left = [[0, -0.97], [-0.15, -0.94], [-0.26, -0.84], [-0.33, -0.66], [-0.38, -0.53], [-0.5, -0.68],
      [-0.7, -0.72], [-0.88, -0.69], [-0.97, -0.6], [-0.99, -0.28], [-0.94, 0.01], [-0.8, 0.11], [-0.89, 0.2],
      [-0.9, 0.64], [-0.58, 0.82], [0, 0.98]];
    const poly = left.concat(left.slice(1, -1).reverse().map(([x, y]) => [-x, y]));
    const vx = new Float32Array(poly.map((p) => p[0] * S)), vy = new Float32Array(poly.map((p) => p[1] * S));
    const pn = poly.length;
    const sdPlate = (px, py) => {
      let d = Infinity, s = 1;
      for (let i = 0, j = pn - 1; i < pn; j = i, i++) {
        const ex = vx[j] - vx[i], ey = vy[j] - vy[i], wx = px - vx[i], wy = py - vy[i];
        const h = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey)));
        const bx = wx - ex * h, by = wy - ey * h;
        d = Math.min(d, bx * bx + by * by);
        const c1 = py >= vy[i], c2 = py < vy[j], c3 = ex * wy > ey * wx;
        if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
      }
      return s * Math.sqrt(d);
    };
    return {
      text: 'beep boop', textAt: [-0.5, -0.74], align: 'right',
      orb: null,                                      // re-rolled each time the Defect appears
      build() {},
      sample(x, y, t, out) {
        out.col = 0;
        if (this.orb && orbVis(t) >= 0.5) {           // clear the field where the orb's own dots draw
          const [px, py] = orbPos(t);
          if (Math.hypot(x - px, y - py) <= CH.r * 1.03) { out.tsz = 0.45; out.tal = 0.04; return; }
        }
        x = x / PLATE_K; y = CY + (y - CY) / PLATE_K;
        const dc = Math.hypot(x, y - CY), dGem = Math.hypot(x, y - GY) - GR;
        if (dGem < 0) { out.tsz = 2.1; out.tal = 1; out.col = 1; return; }
        if (dc < RC_OUT && dc > RC_IN) { out.tsz = 2; out.tal = 1; out.col = 1; return; }
        if (dc <= RC_IN) {                            // pupil drifts toward the cursor
          const k = Math.min(1, Math.hypot(x - look.x * 0.13 * S, y - CY - look.y * 0.13 * S) / RC_IN);
          out.tsz = 0.45 + 0.75 * k * k; out.tal = 0.2 + 0.8 * k; return;
        }
        const sd = sdPlate(x, y);
        if (sd < 0) {
          out.tsz = sd > -0.028 ? 1.8 : 0.95; out.tal = sd > -0.028 ? 1 : 0.7;
          if (dGem < 0.035 || dc < RC_OUT + 0.035) out.tal = 0.12;
          return;
        }
        out.tsz = 0.45; out.tal = 0.1;
      },
    };
  })();

  // ---------- Guests ----------
  // Palmetto and crescent, after the South Carolina flag.
  const palmetto = rasterScene({
    text: "hey y'all", textAt: [0.4, -0.66], textColor: '#5470e0',   // flag indigo, lifted to read on black
    draw(g) {
      g.fillStyle = INK;
      g.beginPath(); g.arc(-0.5, -0.42, 0.18, 0, TAU); g.fill();
      g.globalCompositeOperation = 'destination-out';
      g.beginPath(); g.arc(-0.44, -0.49, 0.14, 0, TAU); g.fill();
      g.globalCompositeOperation = 'source-over';
      // Sabal palmetto: a tall, straight, slender trunk with a compact crown, as on the flag.
      const cx = 0.1, cy = -0.16, base = 0.5;
      g.beginPath();
      g.moveTo(cx - 0.042, base); g.lineTo(cx - 0.027, cy + 0.03);
      g.lineTo(cx + 0.027, cy + 0.03); g.lineTo(cx + 0.042, base);
      g.closePath(); g.fill();
      const fronds = [[-172, 0.31], [-150, 0.35], [-128, 0.36], [-108, 0.35], [-88, 0.31], [-68, 0.35], [-52, 0.36], [-30, 0.35], [-8, 0.31], [160, 0.26], [20, 0.26]];
      for (const [deg, L] of fronds) {
        const a = (deg * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
        const tx = cx + L * ca, ty = cy + L * sa + 0.24 * L * (1 - Math.abs(sa)) + 0.03;   // tips droop
        const mx = cx + 0.55 * L * ca, my = cy + 0.55 * L * sa - 0.015;
        const nx = -sa * 0.06, ny = ca * 0.06;
        g.beginPath(); g.moveTo(cx, cy);
        g.quadraticCurveTo(mx + nx, my + ny, tx, ty);
        g.quadraticCurveTo(mx - nx, my - ny, cx, cy);
        g.fill();
      }
    },
  });

  // MCP: the protocol's mark (paths from modelcontextprotocol.io/logo), then the command to connect.
  const MCP_CMD = 'claude mcp add --transport http stewart https://stewartschrieffer.com/mcp';
  const MCP_MARK = [
    'M25 97.8528L92.8823 29.9706C102.255 20.598 117.451 20.598 126.823 29.9706V29.9706C136.196 39.3431 136.196 54.5391 126.823 63.9117L75.5581 115.177',
    'M76.2653 114.47L126.823 63.9117C136.196 54.5391 151.392 54.5391 160.765 63.9117L161.118 64.2652C170.491 73.6378 170.491 88.8338 161.118 98.2063L99.7248 159.6C96.6006 162.724 96.6006 167.789 99.7248 170.913L112.331 183.52',
    'M109.853 46.9411L59.6482 97.1457C50.2757 106.518 50.2757 121.714 59.6482 131.087V131.087C69.0208 140.459 84.2168 140.459 93.5894 131.087L143.794 80.8822',
  ].map((d) => new Path2D(d));
  const mcp = rasterScene({
    text: MCP_CMD, copy: MCP_CMD, textAt: [0, 0.74], align: 'center', textScale: 0.78, textFrom: 0.52, textTo: 0.64,
    draw(g) {
      const k = 1.25 / 160;
      g.translate(0, -0.08); g.scale(k, k); g.translate(-93, -106);
      g.strokeStyle = INK; g.lineWidth = 14; g.lineCap = 'round'; g.lineJoin = 'round';
      for (const p of MCP_MARK) g.stroke(p);
    },
  });

  // Speed: a gauge whose needle swings to this page's real load time, measured in the visitor's browser.
  const GC = [0, 0.16], GRAD = 0.6;
  const easeOutBack = (e) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (e - 1) ** 3 + c1 * (e - 1) ** 2; };
  const speed = rasterScene({
    text: 'this page: measuring…', textAt: [0, 0.44], align: 'center', textScale: 0.9,
    textFrom: 0.56, textTo: 0.64, textColor: '#5dd39e', coreColor: '#5dd39e',
    labels: [['slow', -GRAD - 0.04, GC[1] + 0.1], ['fast', GRAD + 0.04, GC[1] + 0.1]],
    p: 0.5,
    extra(x, y, t, out) {                             // the needle, analytic so it can rotate
      const e = sm(0.42, 0.56, t);
      const p = speed.p * easeOutBack(e) + 0.006 * Math.sin(TAU * 9 * t) * e;
      const a = Math.PI + Math.max(0.03, Math.min(0.96, p)) * Math.PI;   // overshoot stays on the dial
      const dx = Math.cos(a) * (GRAD - 0.1), dy = Math.sin(a) * (GRAD - 0.1);
      const h = Math.max(0, Math.min(1, ((x - GC[0]) * dx + (y - GC[1]) * dy) / (dx * dx + dy * dy)));
      const sd = Math.hypot(x - GC[0] - dx * h, y - GC[1] - dy * h);
      if (Math.hypot(x - GC[0], y - GC[1]) < 0.075 || sd < 0.03 - 0.012 * h) { out.tsz = 1.9; out.tal = 1; out.col = 0; return true; }
      return false;
    },
    draw(g) {
      g.lineWidth = 0.075; g.lineCap = 'butt';
      const seg = (a0, a1, c) => { g.strokeStyle = c; g.beginPath(); g.arc(GC[0], GC[1], GRAD, a0, a1); g.stroke(); };
      const P1 = Math.PI;
      seg(P1, P1 * (4 / 3) - 0.035, INK);                  // slow (> 4s)
      seg(P1 * (4 / 3) + 0.035, P1 * (5 / 3) - 0.035, INK);  // needs improvement (2.5–4s)
      seg(P1 * (5 / 3) + 0.035, TAU, CORE);                // good (≤ 2.5s)
    },
    // Tick marks get their own evenly spaced dots (see drawTicks): sampled from the field they came out jumbled.
    ticks: { c: GC, r0: GRAD + 0.075, r1: GRAD + 0.145, n: 7, dots: 5 },
  });
  {
    // Paint timings are deferred while a tab is hidden (opened in the background), so they'd overstate
    // the load time; in that case fall back to when the document finished loading.
    let secs = null, label = 'LCP';
    const vis = performance.getEntriesByType('visibility-state')[0];
    const startedHidden = document.visibilityState === 'hidden' || (vis && vis.name === 'hidden');
    const update = () => {
      if (secs == null) return;
      const v = secs;
      speed.p = v <= 2.5 ? 0.92 - (v / 2.5) * (0.92 - 2 / 3) : v <= 4 ? 2 / 3 - (v - 2.5) / 1.5 / 3 : Math.max(0.05, 1 / 3 - (v - 4) / 4 / 3);
      speed.text = `this page: ${label} ${v < 1 ? v.toFixed(2) : v.toFixed(1)}s`;
    };
    try {
      if (!startedHidden) new PerformanceObserver((list) => { const e = list.getEntries().at(-1); secs = e.startTime / 1000; label = 'LCP'; update(); })
        .observe({ type: 'largest-contentful-paint', buffered: true });
    } catch (_) { /* no LCP support: fall back below */ }
    addEventListener('load', () => setTimeout(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      if (secs == null && !startedHidden) {
        const fcp = performance.getEntriesByName('first-contentful-paint')[0];
        if (fcp) { secs = fcp.startTime / 1000; label = 'first paint'; }
      }
      if (secs == null && nav) { secs = nav.domContentLoadedEventEnd / 1000; label = 'loaded in'; }
      update();
    }, 0));
  }

  // Indeed: the plain word in Indeed blue.
  const indeed = rasterScene({
    text: 'currently @ indeed', textAt: [0, 0.42], align: 'center', textColor: '#2164f3', coreColor: '#2164f3',
    draw(g) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = CORE; g.strokeStyle = CORE; g.textAlign = 'center'; g.textBaseline = 'middle';
      const font = (n) => `800 ${n}px ui-sans-serif, -apple-system, system-ui, sans-serif`;
      let px = M * 0.3;
      g.font = font(px); px *= (M * 0.86) / g.measureText('indeed').width; g.font = font(px);
      g.lineWidth = M * 0.014; g.lineJoin = 'round';
      g.fillText('indeed', M / 2, M * 0.47); g.strokeText('indeed', M / 2, M * 0.47);
    },
  });

  const SCENES = { defect, palmetto, mcp, speed, indeed };
  const CAST = ['palmetto', 'speed', 'mcp', 'indeed', 'defect'];   // the Defect closes the cycle
  for (const s of Object.values(SCENES)) s.build();

  // ---------- Ring field ----------
  // Rings radiate from the core out past the stage to cover the whole viewport; they fade with
  // distance, so the stage stays the bright centre of a full-page field. Rebuilt on resize.
  const FIELD_FLOOR = 0.09;                           // opacity of the far field
  const TINT = '#a8d8f0', TINT_AT = 0.70;             // the field's hint of colour, and how rare it is
  let ring = [], idx = [], N = 0, ox, oy, ovx, ovy;
  function buildRings(rMax) {
    ring = []; idx = [];
    for (let k = 0, r = 0.035; r <= rMax; k++, r += 0.03) {
      const n = Math.max(6, Math.round((TAU * r) / 0.03));
      // ~5% of a turn per loop near the core; outer rings keep a similar linear speed instead
      const s = (k % 2 ? 1 : -1) * Math.max(1, Math.round((n * 0.05) / Math.max(1, r)));
      ring.push({ r, n, s });
      for (let j = 0; j < n; j++) idx.push(k, j);
    }
    N = idx.length / 2;
    ox = new Float32Array(N); oy = new Float32Array(N); ovx = new Float32Array(N); ovy = new Float32Array(N);
  }

  // ---------- Playback ----------
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');
  const stat = document.getElementById('stat');
  const names = ['cast', ...Object.keys(SCENES)];
  let mode = DEV && names.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'cast';
  let clock = 0, last = performance.now(), paused = false;
  const SEED = Math.random() * 1000;                 // random start per visit; the noise then drifts forever
  let drift = 0, lastLoop = -1, prevT = 0;
  let W = 0, H = 0, view, colors, textBox = null, copiedUntil = 0;
  const out = { tsz: 1, tal: 1, col: 0 };
  const pointer = { x: -1e4, y: -1e4, inside: false, moved: 0, energy: 0 };

  const castAt = (c) => CAST[((Math.floor(c / LOOP) % CAST.length) + CAST.length) % CAST.length];
  const sceneName = (c) => (mode === 'cast' ? castAt(c) : mode);

  function readColors() {
    const s = getComputedStyle(document.documentElement);
    const g = (n) => s.getPropertyValue(n).trim();
    colors = { paper: g('--paper'), ink: g('--ink'), muted: g('--muted'), core: g('--core') };
  }
  let dpr = 1;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    // size from the canvas's own box (not innerWidth/innerHeight, which mobile browsers report
    // inconsistently while their toolbars show and hide)
    W = canvas.clientWidth || innerWidth; H = canvas.clientHeight || innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    view = stageFor(W, H);
    // furthest viewport corner from the core, in stage units
    const half = view.s / 2, ccx = view.cx, ccy = view.cy + CY * half;
    const far = Math.max(...[[0, 0], [W, 0], [0, H], [W, H]].map(([x, y]) => Math.hypot(x - ccx, y - ccy))) / half;
    buildRings(Math.max(1.3, far + 0.06));
    clear(1);
    wake();
  }
  function clear(alpha) {
    // Re-assert the transform every time: mobile Safari can drop the canvas's backing store (and its
    // state) when the tab is backgrounded, which would leave the art drawn at 1x in a corner.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = alpha; ctx.fillStyle = colors.paper; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
  }

  function drawText(scene, t, now) {
    textBox = null;
    if (!scene.text) return;
    const shown = Math.floor(scene.text.length * sm(scene.textFrom || 0.5, scene.textTo || 0.6, t));
    const alpha = 1 - sm(0.78, 0.86, t);
    if (!shown || alpha <= 0) return;
    const copied = now < copiedUntil;
    const half = view.s / 2, size = Math.max(11, (view.s / 46) * (scene.textScale || 1));
    const x = view.cx + scene.textAt[0] * half, y = view.cy + scene.textAt[1] * half;
    const mono = getComputedStyle(document.body).fontFamily;
    ctx.font = `${size}px ${mono}`;
    ctx.textBaseline = 'bottom';
    ctx.textAlign = scene.align || 'left';
    ctx.globalAlpha = alpha;
    ctx.fillStyle = scene.textColor || colors.core;
    // Wrap at spaces when the line won't fit the screen (the MCP command on phones), then type the
    // text across the lines in order.
    const align = scene.align || 'left';
    // keep clear of the intro box when it sits beside the text (mid-width windows)
    const box = intro.getBoundingClientRect();
    const minX = box.top < y + size * 3 && box.bottom > y - size * 2 && box.right < x ? box.right + 12 : 0;
    const room = align === 'center' ? Math.min(x - minX, W - x) * 2 - 24 : align === 'right' ? x - minX - 12 : W - x - 12;
    const lines = [];
    for (const word of (copied ? 'copied ✓' : scene.text).split(' ')) {
      const cur = lines.length ? lines[lines.length - 1] : null;
      if (cur !== null && ctx.measureText(cur + ' ' + word).width <= room) lines[lines.length - 1] = cur + ' ' + word;
      else lines.push(word);
    }
    const lh = size * 1.3;
    // Each line is placed by its finished width and drawn left-aligned from there, so typing and the
    // blinking cursor never shift the text.
    ctx.textAlign = 'left';
    let left = copied ? Infinity : shown, boxL = Infinity, boxR = -Infinity, lastY = y;
    lines.forEach((line, i) => {
      if (left <= 0) return;
      const part = line.slice(0, left);
      left -= line.length + 1;                        // +1 for the space the wrap consumed
      const done = left < 0 || i === lines.length - 1;
      const cursor = done && (shown < scene.text.length || Math.floor(t * 24) % 2) && !copied;
      const full = ctx.measureText(line).width;
      const lx = align === 'center' ? x - full / 2 : align === 'right' ? x - full : x;
      lastY = y + i * lh;
      ctx.fillText(part, lx, lastY);
      if (cursor) {                                   // a block exactly cap-height tall, sitting on the baseline
        const m = ctx.measureText('M'), cx = lx + ctx.measureText(part).width + size * 0.08;
        ctx.fillRect(cx, lastY - m.actualBoundingBoxAscent, size * 0.42, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent);
      }
      boxL = Math.min(boxL, lx); boxR = Math.max(boxR, lx + full);
    });
    ctx.textAlign = align;
    if (scene.copy && shown === scene.text.length) {
      textBox = { x: boxL - 8, y: y - size - 6, w: boxR - boxL + 16, h: lastY - y + size + 12 };
      if (!copied) {
        ctx.globalAlpha = alpha * 0.5; ctx.fillStyle = colors.muted;
        ctx.font = `${Math.max(10, size * 0.75)}px ${mono}`;
        ctx.fillText(coarse.matches ? 'tap to copy' : 'click to copy', x, lastY + size * 1.3);
      }
    }
    if (scene.labels) {
      ctx.globalAlpha = alpha * 0.6; ctx.fillStyle = colors.muted; ctx.textAlign = 'center';
      ctx.font = `${Math.max(10, size * 0.7)}px ${mono}`;
      for (const [s, lx, ly] of scene.labels) ctx.fillText(s, view.cx + lx * half, view.cy + ly * half);
    }
    ctx.textAlign = 'left';
    ctx.globalAlpha = 1;
  }

  // Tick dots get the same cursor push, swirl and glow as the field, with their own springs.
  const tickOff = new Float32Array(4 * 64);           // x, y, vx, vy per tick dot
  function drawTicks(scene, t, R, push, reduced) {
    const tk = scene.ticks, k = form((((t - 0.1 * 0.6) % 1) + 1) % 1);   // in step with the gauge's dots
    if (!tk || k <= 0.01) return;
    const half = view.s / 2, cx = view.cx + tk.c[0] * half, cy = view.cy + tk.c[1] * half;
    const r0 = Math.max(0.8, view.s / 560) * 1.7;     // same size as the gauge's outline dots
    ctx.fillStyle = colors.ink;
    let n = 0;
    for (let i = 0; i < tk.n; i++) {
      const a = Math.PI + (i / (tk.n - 1)) * Math.PI, c = Math.cos(a), sn = Math.sin(a);
      for (let d = 0; d < tk.dots; d++, n++) {        // straight and still: no noise, no wobble
        const rr = (tk.r0 + ((tk.r1 - tk.r0) * d) / (tk.dots - 1)) * half;
        let x = cx + c * rr, y = cy + sn * rr, alpha = k, r = r0;
        if (!reduced) {
          const o = 4 * n;
          let ax = -tickOff[o] * 0.06, ay = -tickOff[o + 1] * 0.06;
          if (pointer.inside) {
            const dx = x + tickOff[o] - pointer.x, dy = y + tickOff[o + 1] - pointer.y, d2 = dx * dx + dy * dy;
            if (d2 < R * R && d2 > 0.01) {
              const dd = Math.sqrt(d2), kk = (1 - dd / R) ** 2, f = kk * push;
              ax += ((dx - 0.35 * dy) / dd) * f; ay += ((dy + 0.35 * dx) / dd) * f;
              alpha = Math.min(1, alpha * (1 + 0.5 * kk)); r *= 1 + 0.7 * kk;
            }
          }
          tickOff[o + 2] = (tickOff[o + 2] + ax) * 0.84; tickOff[o + 3] = (tickOff[o + 3] + ay) * 0.84;
          tickOff[o] += tickOff[o + 2]; tickOff[o + 1] += tickOff[o + 3];
          x += tickOff[o]; y += tickOff[o + 1];
        }
        ctx.globalAlpha = alpha;
        ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  const inTextBox = (x, y) => textBox && x >= textBox.x && x <= textBox.x + textBox.w && y >= textBox.y && y <= textBox.y + textBox.h;

  function frame(now) {
    const reduced = reducedMotion.matches;
    // rAF's timestamp can precede `last` on the first frame; never let the clock run backwards
    if (!paused && !reduced) { const dt = Math.max(0, Math.min(64, now - last)); clock += dt; drift += dt; }
    last = now;
    const t = reduced ? 0.72 : (clock % LOOP) / LOOP;
    const scene = SCENES[sceneName(clock)], prevScene = SCENES[sceneName(clock - LOOP)];
    const li = Math.floor(clock / LOOP);
    if (li !== lastLoop) {                             // new loop: re-roll the Defect's orb
      lastLoop = li;
      const kinds = Object.keys(ORBS);
      defect.orb = kinds[Math.floor(Math.random() * kinds.length)];
    }
    const z = SEED + drift * 0.00003;                  // ~0.36 noise units per loop
    const half = view.s / 2, base = Math.max(0.8, view.s / 560);

    // the Defect's eye follows the cursor (smoothed)
    const tx = pointer.inside ? (pointer.x - view.cx) / half : 0, ty = pointer.inside ? (pointer.y - view.cy) / half - CY : 0;
    const tl = Math.hypot(tx, ty) || 1, m = Math.min(1, tl / 0.8);
    look.x = lerp(look.x, (tx / tl) * m, 0.08); look.y = lerp(look.y, (ty / tl) * m, 0.08);

    clear(reduced || paused ? 1 : 0.32);               // partial clear leaves short motion trails
    // Cursor: a wide push that grows with how fast the pointer moves, a slight swirl, and a glow
    // that lights up the dots it disturbs (so it reads in the faint far field too).
    pointer.energy = lerp(pointer.energy, Math.min(1, pointer.moved / 40), pointer.moved > pointer.energy * 40 ? 0.35 : 0.06);
    pointer.moved *= 0.6;
    // radius scales with the stage; the 110px floor only applies on large screens, so phones get a
    // finger-sized effect instead of one that swallows half the art
    const R = Math.max(view.s < 560 ? 48 : 110, view.s * (view.s < 560 ? 0.14 : 0.2)) * (1 + 0.35 * pointer.energy), R2 = R * R;
    const push = 3.2 + 7 * pointer.energy;
    const BUCKETS = 6, paths = [];
    for (let b = 0; b < BUCKETS * 4; b++) paths.push(new Path2D());
    const hasOrb = scene === defect && defect.orb;
    const kick = hasOrb && !reduced && prevT < EVOKE && t >= EVOKE && t < EVOKE + 0.05;   // evoke shockwave
    const [kx, ky] = orbPos(EVOKE), kcx = view.cx + kx * half, kcy = view.cy + ky * half, KR = view.s * 0.32;
    prevT = t;

    const margin = 24 / half;                          // cull dots this far beyond the viewport edge
    const minX = -view.cx / half - margin, maxX = (W - view.cx) / half + margin;
    const minY = -view.cy / half - margin, maxY = (H - view.cy) / half + margin;
    for (let i = 0; i < N; i++) {
      const Rg = ring[idx[2 * i]], j = idx[2 * i + 1];
      const a = ((j + Rg.s * t) / Rg.n) * TAU, ca = Math.cos(a), sa = Math.sin(a);
      const bx = Rg.r * ca, by = CY + Rg.r * sa;
      if (bx < minX || bx > maxX || by < minY || by > maxY) continue;
      // the reveal sweeps outward from the core, so outer dots finish dissolving just after the loop ends:
      // until they do, they still belong to the scene that's leaving
      const tt = t - 0.1 * Math.min(Rg.r, 1.2), late = tt < 0;
      const F = form(late ? tt + 1 : tt);
      const ph = 1.6 * fbm(bx * 1.6 + 7, by * 1.6 + 3, z) - 1.8 * Rg.r;
      const amp = 0.55 + 0.9 * noise3(bx * 0.9 + 20, by * 0.9 + 4, z * 0.6);
      const w = Math.sin(TAU * (t + ph));
      const rr = Rg.r + 0.03 * amp * w * (0.4 + Math.min(Rg.r, 1)) * (1 - 0.8 * F);
      const ux = rr * ca, uy = CY + rr * sa, rs = Math.hypot(ux, uy);

      const far = sm(0.8, 1.35, rs);                   // 0 inside the stage → 1 in the far field
      let size = (0.75 + 0.55 * w * (1 - 0.7 * F)) * lerp(1, 0.8, far), alpha = lerp(1, FIELD_FLOOR, far), col = 0;
      if (F > 0.001) {
        if (rs < 1) (late ? prevScene : scene).sample(ux, uy, late ? t + 1 : t, out);
        else { out.tsz = 0.8; out.tal = 0.4; out.col = 0; }   // far field dims while a scene holds the stage
        size *= lerp(1, out.tsz, F); alpha *= lerp(1, out.tal, F); col = F > 0.3 ? out.col : 0;
      }
      if (alpha <= 0.02) continue;
      // a hint of colour in the resting field: slow drifting patches of dots pick up a cool tint
      if (col === 0 && F < 0.3 && noise3(bx * 1.1 + 40, by * 1.1 - 9, z * 0.4) > TINT_AT) col = 3;

      let x = view.cx + ux * half, y = view.cy + uy * half;
      if (!reduced) {
        let ax = -ox[i] * 0.06, ay = -oy[i] * 0.06;
        if (kick) {
          const dx = x - kcx, dy = y - kcy, d = Math.hypot(dx, dy);
          if (d < KR && d > 0.1) { const f = (1 - d / KR) ** 1.5 * 22; ovx[i] += (dx / d) * f; ovy[i] += (dy / d) * f; }
        }
        if (pointer.inside) {
          const dx = x + ox[i] - pointer.x, dy = y + oy[i] - pointer.y, d2 = dx * dx + dy * dy;
          if (d2 < R2 && d2 > 0.01) {
            const d = Math.sqrt(d2), k = (1 - d / R) ** 2, f = k * push;
            ax += ((dx - 0.35 * dy) / d) * f; ay += ((dy + 0.35 * dx) / d) * f;
            alpha = lerp(alpha, 1, k * (0.55 + 0.4 * pointer.energy)); size *= 1 + 0.7 * k;
          }
        }
        ovx[i] = (ovx[i] + ax) * 0.84; ovy[i] = (ovy[i] + ay) * 0.84;
        ox[i] += ovx[i]; oy[i] += ovy[i];
        x += ox[i]; y += oy[i];
      }
      const r = base * size;
      const p = paths[col * BUCKETS + Math.min(BUCKETS - 1, Math.floor(alpha * BUCKETS))];
      p.moveTo(x + r, y); p.arc(x, y, r, 0, TAU);
    }

    if (hasOrb) {
      const vis = orbVis(t), b = orbBurst(t);
      if (vis > 0.01 || b >= 0) {
        const [ox0, oy0] = orbPos(t), st = [0, 0];
        const kb = b >= 0 ? 1 - (1 - b) ** 2 : 0;
        for (const [rk, n, j, sl, sp] of ORB_PTS) {
          const a = ((j + sl * t) / n) * TAU, u = rk * Math.cos(a), v = rk * Math.sin(a);
          orbStyle(defect.orb, u, v, t, st);
          const spread = b >= 0 ? 1 + 3.5 * kb * sp : 1;
          const al = st[1] * (b >= 0 ? (1 - b) ** 1.5 : vis);
          if (al <= 0.02) continue;
          let x = view.cx + (ox0 + u * CH.r * spread) * half, y = view.cy + (oy0 + v * CH.r * spread) * half;
          let r = base * 0.75 * st[0] * (b >= 0 ? 1 + 0.5 * kb : 1);
          if (pointer.inside && !reduced) {           // the cursor ruffles the orb's dots (its path is unchanged)
            const dx = x - pointer.x, dy = y - pointer.y, d = Math.hypot(dx, dy);
            if (d < R && d > 0.1) { const k = (1 - d / R) ** 2, f = k * R * 0.22; x += ((dx - 0.35 * dy) / d) * f; y += ((dy + 0.35 * dx) / d) * f; r *= 1 + 0.5 * k; }
          }
          const p = paths[2 * BUCKETS + Math.min(BUCKETS - 1, Math.floor(al * BUCKETS))];
          p.moveTo(x + r, y); p.arc(x, y, r, 0, TAU);
        }
      }
    }

    const fills = [colors.ink, scene.coreColor || colors.core, hasOrb ? ORBS[defect.orb] : colors.ink, TINT];
    for (let b = 0; b < BUCKETS * 4; b++) {
      ctx.fillStyle = fills[Math.floor(b / BUCKETS)];
      ctx.globalAlpha = ((b % BUCKETS) + 1) / BUCKETS;
      ctx.fill(paths[b]);
    }
    ctx.globalAlpha = 1;
    drawTicks(scene, t, R, push, reduced);
    drawText(scene, t, now);
    if (DEV) stat.textContent = `${sceneName(clock)}${mode === 'cast' ? ' (cast)' : ''} · ${((t * LOOP) / 1000).toFixed(1)} / ${LOOP / 1000}s${paused ? ' · paused' : ''}`;
    canvas.style.cursor = inTextBox(pointer.x, pointer.y) ? 'copy' : '';
    return !reduced;
  }

  // rAF loop that sleeps while the tab is hidden (or after one frame under reduced motion)
  let raf = 0;
  const tick = (t) => { raf = 0; if (document.hidden) return; if (frame(t)) raf = requestAnimationFrame(tick); };
  function wake() { if (!raf && !document.hidden) raf = requestAnimationFrame(tick); }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { last = performance.now(); resize(); } });
  reducedMotion.addEventListener('change', wake);

  addEventListener('pointermove', (e) => {
    if (pointer.inside) pointer.moved += Math.hypot(e.clientX - pointer.x, e.clientY - pointer.y);
    pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true;
  });
  const leave = () => { pointer.inside = false; pointer.x = pointer.y = -1e4; };
  document.documentElement.addEventListener('pointerleave', leave);
  addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') leave(); });
  canvas.addEventListener('click', (e) => {
    const scene = SCENES[sceneName(clock)];
    if (scene.copy && inTextBox(e.clientX, e.clientY)) {
      navigator.clipboard?.writeText(scene.copy).then(() => { copiedUntil = performance.now() + 1600; });
    }
  });
  let resizeTimer;
  const queueResize = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(resize, 100); };
  addEventListener('resize', queueResize);
  new ResizeObserver(queueResize).observe(canvas);
  canvas.addEventListener('contextrestored', resize);
  addEventListener('pageshow', (e) => { if (e.persisted) resize(); });   // back/forward cache restore

  readColors();
  resize();

  // ---------- Developer controls (?dev) ----------
  if (DEV) {
    const panel = document.getElementById('dev');
    panel.classList.add('on');
    const list = document.getElementById('subjects');
    const pick = (name) => {
      mode = name;
      list.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.textContent === name)));
      history.replaceState(null, '', '?dev#' + name);
      clock = 0; lastLoop = -1; clear(1); wake();
    };
    list.replaceChildren(...names.map((n) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = n;
      b.addEventListener('click', () => pick(n));
      return b;
    }));
    pick(mode);
    const step = (dir) => pick(names[(names.indexOf(mode) + dir + names.length) % names.length]);
    addEventListener('hashchange', () => { const h = location.hash.slice(1); if (names.includes(h) && h !== mode) pick(h); });
    addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === ' ') { e.preventDefault(); paused = !paused; wake(); }
      else if (e.key === 'o') { const k = Object.keys(ORBS); defect.orb = k[(k.indexOf(defect.orb) + 1) % k.length]; wake(); }
      else if (e.key === 'f') { clock = Math.floor(clock / LOOP) * LOOP + 0.72 * LOOP; paused = true; wake(); }
    });
  }
})();
