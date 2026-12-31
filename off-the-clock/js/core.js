'use strict';
// Shared helpers: maths, random numbers, the low-poly mesh builder, textures and materials.

const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const dist2 = (ax, az, bx, bz) => (ax - bx) ** 2 + (az - bz) ** 2;

function makeRng(seed) {
  const f = () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (a, b) => a + f() * (b - a);
  f.int = (a, b) => Math.floor(f.range(a, b + 1));
  f.pick = a => a[Math.floor(f() * a.length)];
  f.chance = p => f() < p;
  return f;
}

// ---------- mesh builder ----------
// Yaw 0 faces +z. Every triangle gets its own flat normal, which is most of the retro look.
const rgbCache = new Map();
function rgb(hex) {
  let c = rgbCache.get(hex);
  if (!c) { c = [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255]; rgbCache.set(hex, c); }
  return c;
}
const shade = (hex, f) => {
  const q = i => clamp(Math.round((hex >> i & 255) * f), 0, 255);
  return q(16) << 16 | q(8) << 8 | q(0);
};

class GB {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.m = null; }
  get empty() { return !this.p.length; }
  at(x, y, z, ry = 0, rx = 0, rz = 0) {
    if (GB.warp) this.f = GB.warp.fit(x, z, true);
    this.m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z);
    return this;
  }
  reset() { this.m = this.f = null; return this; }
  _x(a) {
    if (!this.m) return a;
    const e = this.m.elements, [x, y, z] = a;
    return [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]];
  }
  // While the state is being built its plan is bent into shape (see world.js). One shape is always moved as one piece.
  _whole(x, z, draw) { this.f = GB.warp.fit(x, z) || GB.warp.loose; draw(); this.f = null; }
  tri(a, b, c, col, ua, ub, uc) {
    a = this._x(a); b = this._x(b); c = this._x(c);
    if (GB.warp) { const w = GB.warp, f = this.f || w.fit((a[0] + b[0] + c[0]) / 3, (a[2] + b[2] + c[2]) / 3); a = w.move(f, a); b = w.move(f, b); c = w.move(f, c); }
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const multi = Array.isArray(col);
    [a, b, c].forEach((v, i) => {
      this.p.push(v[0], v[1], v[2]); this.n.push(nx, ny, nz);
      const k = rgb(multi ? col[i] : col); this.c.push(k[0], k[1], k[2]);
      const t = [ua, ub, uc][i]; this.u.push(t ? t[0] : 0, t ? t[1] : 0);
    });
  }
  quad(a, b, c, d, col, uv) {
    if (GB.warp && !this.f) return this._whole((a[0] + b[0] + c[0] + d[0]) / 4, (a[2] + b[2] + c[2] + d[2]) / 4, () => this.quad(a, b, c, d, col, uv));
    const m = Array.isArray(col), [u0, v0, u1, v1] = uv || [0, 0, 1, 1];
    this.tri(a, b, c, m ? [col[0], col[1], col[2]] : col, [u0, v0], [u1, v0], [u1, v1]);
    this.tri(a, c, d, m ? [col[0], col[2], col[3]] : col, [u0, v0], [u1, v1], [u0, v1]);
  }
  // Quad inset into another quad and pushed out a hair: windows, lamps, plates.
  inset(q, u0, v0, u1, v1, col, off = .015) {
    const at = (u, v) => [0, 1, 2].map(i => lerp(lerp(q[0][i], q[1][i], u), lerp(q[3][i], q[2][i], u), v));
    const r = [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
    const e1 = r[1].map((v, i) => v - r[0][i]), e2 = r[3].map((v, i) => v - r[0][i]);
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(...n) || 1;
    this.quad(...r.map(p => p.map((v, i) => v + n[i] / l * off)), col);
  }
  box(x0, y0, z0, x1, y1, z1, col, opt = {}) {
    if (GB.warp && !this.f) return this._whole((x0 + x1) / 2, (z0 + z1) / 2, () => this.box(x0, y0, z0, x1, y1, z1, col, opt));
    const uv = opt.uv, t = opt.top ?? col;
    const s = (w, h) => uv ? [0, 0, w / uv, h / uv] : undefined;
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col, s(w, h));
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col, s(w, h));
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col, s(d, h));
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col, s(d, h));
    if (!opt.noTop) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], t, s(w, d));
    if (opt.bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col, s(w, d));
  }
  cbox(x, y, z, w, h, d, col, opt) { this.box(x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2, col, { bottom: true, ...opt }); }
  // Stack of elliptical rings from bottom to top: { y, rx, rz, x, z }
  tube(st, seg, col, caps = true) {
    const ring = st.map(s => Array.from({ length: seg }, (_, k) => {
      const a = (k + .5) / seg * TAU;
      return [(s.x || 0) + Math.sin(a) * s.rx, s.y, (s.z || 0) + Math.cos(a) * (s.rz ?? s.rx)];
    }));
    const f = typeof col === 'function' ? col : () => col;
    for (let i = 0; i < st.length - 1; i++) for (let k = 0; k < seg; k++) {
      const n = (k + 1) % seg, a = (k + 1) / seg * TAU;
      this.quad(ring[i][k], ring[i][n], ring[i + 1][n], ring[i + 1][k], f(i, a > Math.PI ? a - TAU : a));
    }
    if (caps) {
      const e = st.length - 1, top = st[e], bot = st[0];
      for (let k = 0; k < seg; k++) {
        const n = (k + 1) % seg;
        this.tri([top.x || 0, top.y, top.z || 0], ring[e][k], ring[e][n], f(e, 0));
        this.tri([bot.x || 0, bot.y, bot.z || 0], ring[0][n], ring[0][k], f(-1, 0));
      }
    }
  }
  // Stack of squared-off rings from bottom to top. rx and rz are half widths; cut is how much corner is planed away.
  // Colour callback gets (band, face): 0 front, 2 left (+x), 4 back, 6 right (-x), odd numbers are the corner planes.
  slab(st, cut, col) {
    const ring = st.map(s => {
      const x = s.x || 0, z = s.z || 0, a = s.rx, b = s.rz ?? s.rx, c = Math.min(a, b) * (s.cut ?? cut);
      return [[-a + c, b], [a - c, b], [a, b - c], [a, -b + c], [a - c, -b], [-a + c, -b], [-a, -b + c], [-a, b - c]].map(p => [x + p[0], s.y, z + p[1]]);
    });
    const f = typeof col === 'function' ? col : () => col, e = st.length - 1;
    for (let i = 0; i < e; i++) for (let k = 0; k < 8; k++) { const n = (k + 1) % 8; if (cut || !(k % 2)) this.quad(ring[i][k], ring[i][n], ring[i + 1][n], ring[i + 1][k], f(i, k)); }
    for (let k = 1; k < 7; k++) { this.tri(ring[e][0], ring[e][k], ring[e][k + 1], f(e, 0)); this.tri(ring[0][0], ring[0][k + 1], ring[0][k], f(-1, 0)); }
  }
  // Sections along z from back to front: [z, y0, y1, halfWidthBottom, halfWidthTop]
  loft(st, col, topCol = col) {
    for (let i = 0; i < st.length - 1; i++) {
      const [z, a, b, w, W = w] = st[i], [Z, A, B, v, V = v] = st[i + 1];
      this.quad([v, A, Z], [w, a, z], [W, b, z], [V, B, Z], col);
      this.quad([-w, a, z], [-v, A, Z], [-V, B, Z], [-W, b, z], col);
      this.quad([-V, B, Z], [V, B, Z], [W, b, z], [-W, b, z], topCol);
      this.quad([-w, a, z], [w, a, z], [v, A, Z], [-v, A, Z], 0x111111);
    }
    const [z, a, b, w, W = w] = st[0], [Z, A, B, v, V = v] = st[st.length - 1];
    this.quad([w, a, z], [-w, a, z], [-W, b, z], [W, b, z], col);
    this.quad([-v, A, Z], [v, A, Z], [V, B, Z], [-V, B, Z], col);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    return g;
  }
  // The same thing packed small, for scenery that never changes.
  pack() {
    const g = new THREE.BufferGeometry(), n = this.p.length / 3, N = new Int8Array(n * 4), C = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { N[i * 4 + k] = Math.round(this.n[i * 3 + k] * 127); C[i * 4 + k] = Math.round(this.c[i * 3 + k] * 255); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('normal', new THREE.Int8BufferAttribute(N, 4, true)); g.setAttribute('color', new THREE.Uint8BufferAttribute(C, 4, true));
    g.computeBoundingSphere(); this.p = this.n = this.u = this.c = []; return g;
  }
}

GB.warp = null;

// ---------- materials ----------
// Vertices snap to the low-res pixel grid, which gives the wobble of old fixed-point hardware.
const SNAP = { value: new THREE.Vector2(200, 120) };
function retro(mat) {
  mat.onBeforeCompile = s => {
    s.uniforms.uSnap = SNAP;
    s.vertexShader = 'uniform vec2 uSnap;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      if (gl_Position.w > 0.4) {
        vec2 sp = gl_Position.xy / gl_Position.w;
        gl_Position.xy = floor(sp * uSnap + 0.5) / uSnap * gl_Position.w;
      }`);
  };
  return mat;
}

const texRng = makeRng(77);
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function speckle(g, w, h, base, amount) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
    const v = texRng();
    g.fillStyle = v < .5 ? `rgba(0,0,0,${(.5 - v) * amount})` : `rgba(255,255,255,${(v - .5) * amount})`;
    g.fillRect(x, y, 2, 2);
  }
}

const TEX = {
  road: canvasTex(64, 64, (g, w, h) => {
    speckle(g, w, h, '#55565c', .3);
    g.fillStyle = '#e8b93a'; g.fillRect(31, 0, 2, 34);
    g.fillStyle = '#c9c9c4'; g.fillRect(13, 0, 1, h); g.fillRect(50, 0, 1, h);
    g.fillStyle = '#494a50'; g.fillRect(0, 0, 2, h); g.fillRect(62, 0, 2, h);
  }),
  cross: canvasTex(64, 32, (g, w, h) => {
    speckle(g, w, h, '#55565c', .3);
    g.fillStyle = '#deded6'; for (let x = 4; x < 62; x += 8) g.fillRect(x, 5, 4, 22);
  }),
  asphalt: canvasTex(64, 64, (g, w, h) => speckle(g, w, h, '#55565c', .32)),
  walk: canvasTex(32, 32, (g, w, h) => {
    speckle(g, w, h, '#b3aca0', .16);
    g.fillStyle = '#8f897e'; g.fillRect(0, 0, w, 1); g.fillRect(0, 0, 1, h); g.fillRect(16, 0, 1, h); g.fillRect(0, 16, w, 1);
  }),
  grass: canvasTex(64, 64, (g, w, h) => {
    speckle(g, w, h, '#6d9440', .4);
    for (let i = 0; i < 60; i++) { g.fillStyle = texRng() < .5 ? '#86ad4c' : '#557834'; g.fillRect(texRng() * w | 0, texRng() * h | 0, 1, 3); }
  }),
  sand: canvasTex(64, 64, (g, w, h) => speckle(g, w, h, '#e3c98e', .22)),
  concrete: canvasTex(64, 64, (g, w, h) => {
    speckle(g, w, h, '#908c86', .22);
    g.fillStyle = '#787470'; g.fillRect(0, 0, w, 1); g.fillRect(0, 0, 1, h);
  }),
  plaza: canvasTex(32, 32, (g, w, h) => {
    speckle(g, w, h, '#c79f7d', .14); g.fillStyle = '#a97f60';
    for (let y = 0; y < 32; y += 8) { g.fillRect(0, y, 32, 1); g.fillRect(y % 16 ? 8 : 0, y, 1, 8); g.fillRect(y % 16 ? 24 : 16, y, 1, 8); }
  }),
  dirt: canvasTex(64, 64, (g, w, h) => speckle(g, w, h, '#a07a52', .35)),
  rock: canvasTex(64, 64, (g, w, h) => speckle(g, w, h, '#857a6c', .4)),
  water: canvasTex(64, 64, (g, w, h) => {
    speckle(g, w, h, '#2f7f94', .12);
    g.fillStyle = '#58a9b5'; for (let i = 0; i < 14; i++) g.fillRect(texRng() * 56 | 0, texRng() * 64 | 0, 4 + texRng() * 8 | 0, 1);
    g.fillStyle = '#276c80'; for (let i = 0; i < 14; i++) g.fillRect(texRng() * 56 | 0, texRng() * 64 | 0, 4 + texRng() * 8 | 0, 1);
  }),
  corr: canvasTex(32, 32, (g, w, h) => {
    speckle(g, w, h, '#e6e6e6', .1);
    for (let x = 0; x < w; x += 4) { g.fillStyle = '#b4b4b4'; g.fillRect(x, 0, 1, h); g.fillStyle = '#fafafa'; g.fillRect(x + 2, 0, 1, h); }
  }),
  roof: canvasTex(64, 64, (g, w, h) => { speckle(g, w, h, '#8d8a86', .25); g.fillStyle = '#7a7672'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h); }),
  wood: canvasTex(32, 32, (g, w, h) => { speckle(g, w, h, '#a98560', .22); g.fillStyle = '#745538'; for (let y = 0; y < h; y += 8) g.fillRect(0, y, w, 1); }),
};

// Facades cover 12 m x 14 m: four bays by four floors. Each has a matching lit-window map.
function facade(wall, draw, litChance, lit = ['#ffd98a', '#ffe9b8', '#ffc26a']) {
  const pat = Array.from({ length: 16 }, () => texRng() < litChance ? pickSeed(lit) : null);
  const map = canvasTex(64, 64, g => {
    speckle(g, 64, 64, wall, .1);
    for (let f = 0; f < 4; f++) for (let b = 0; b < 4; b++) draw(g, b * 16, f * 16, false);
  });
  const glow = canvasTex(64, 64, g => {
    g.fillStyle = '#000'; g.fillRect(0, 0, 64, 64);
    for (let f = 0; f < 4; f++) for (let b = 0; b < 4; b++) if (pat[f * 4 + b]) draw(g, b * 16, f * 16, pat[f * 4 + b]);
  });
  return { map, glow };
}
function pickSeed(a) { return a[Math.floor(texRng() * a.length)]; }
const win = (g, x, y, w, h, lit, glass, frame) => {
  if (lit) { g.fillStyle = lit; g.fillRect(x, y, w, h); return; }
  if (frame) { g.fillStyle = frame; g.fillRect(x - 1, y - 1, w + 2, h + 2); }
  g.fillStyle = glass; g.fillRect(x, y, w, h);
  g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(x, y, w, 2); g.fillRect(x, y, 1, h);
};
const FACADES = {
  glass: facade('#5d7480', (g, x, y, l) => win(g, x + 1, y + 1, 14, 12, l, '#6fa0ad'), .4),
  office: facade('#efe8da', (g, x, y, l) => win(g, x + 1, y + 5, 14, 7, l, '#46606c', '#b9b1a2'), .4),
  brick: facade('#e9e1d6', (g, x, y, l) => {
    if (!l) { g.fillStyle = 'rgba(60,20,0,.16)'; for (let r = 0; r < 16; r += 4) g.fillRect(x, y + r, 16, 1); g.fillStyle = '#efe6d6'; g.fillRect(x + 4, y + 13, 8, 2); }
    win(g, x + 5, y + 3, 6, 10, l, '#3f5560');
  }, .35),
  stucco: facade('#f4eee2', (g, x, y, l) => {
    win(g, x + 3, y + 3, 10, 8, l, '#4f7480', '#ffffff');
    if (!l) { g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(x, y + 14, 16, 1); }
  }, .35),
  ware: facade('#dcdcd8', (g, x, y, l) => {
    if (!l) { g.fillStyle = 'rgba(0,0,0,.13)'; for (let i = 0; i < 16; i += 4) g.fillRect(x + i, y, 1, 16); }
    if (y === 16) win(g, x + 1, y + 4, 14, 6, l, '#5b6a6c', '#77756f');
  }, .2),
  house: facade('#f1ede6', (g, x, y, l) => {
    if (!l) { g.fillStyle = 'rgba(0,0,0,.1)'; for (let r = 0; r < 16; r += 3) g.fillRect(x, y + r, 16, 1); }
    if (x % 32 === 0) win(g, x + 4, y + 4, 8, 8, l, '#46606c', '#ffffff');
  }, .6),
  board: facade('#d8d2c6', (g, x, y, l) => {   // the same house, planks over most of the windows
    if (l) { if (x === 32 && y % 32 === 0) win(g, x + 4, y + 4, 8, 8, l); return; }
    g.fillStyle = 'rgba(0,0,0,.14)'; for (let r = 0; r < 16; r += 3) g.fillRect(x, y + r, 16, 1); g.fillStyle = 'rgba(70,50,30,.22)'; g.fillRect(x + (y / 4) % 9, y + 5, 3, 11);
    if (x % 32 === 0) { g.fillStyle = '#23262a'; g.fillRect(x + 4, y + 4, 8, 8); g.fillStyle = '#8f7350'; g.fillRect(x + 3, y + 5, 10, 2); g.fillRect(x + 3, y + 9, 10, 2); if (x) { g.fillStyle = '#7a6142'; g.fillRect(x + 6, y + 3, 2, 10); } }
  }, .3),
};
const SHOP = (() => {
  const draw = (g, lit) => {
    if (!lit) speckle(g, 64, 24, '#5b5148', .12); else { g.fillStyle = '#000'; g.fillRect(0, 0, 64, 24); }
    for (const [x, w] of [[2, 22], [40, 22]]) { g.fillStyle = lit ? '#ffdf9c' : '#6d95a0'; g.fillRect(x, 8, w, 12); if (!lit) { g.fillStyle = '#a7c8cf'; g.fillRect(x, 8, w, 2); } }
    g.fillStyle = lit ? '#9a7a40' : '#2f2a28'; g.fillRect(27, 8, 10, 16);
    if (!lit) for (let x = 0; x < 64; x += 8) { g.fillStyle = x % 16 ? '#f3ead8' : '#c23b2e'; g.fillRect(x, 3, 8, 5); }
  };
  return { map: canvasTex(64, 24, g => draw(g, false)), glow: canvasTex(64, 24, g => draw(g, true)) };
})();

// Every business in town is made up.
const SIGNS = ['NOODLE SHED', 'TIDE WASH', "LOU'S PAWN", 'HAM & RYE', 'KEYS CUT', 'VESPER VIDEO', 'BIG COFFEE', 'LAMP WORLD',
  'BAIT & TACKLE', 'GOOD SOCKS', 'PIE HOLE', 'ROOST MOTEL', 'EL FARO', 'DISCOUNT ROPE', 'MR FERN', 'BOWL-O-RAMA'];
const SIGN_COL = ['#c8322b', '#17616b', '#e0a526', '#2f5d3a', '#23365e', '#8c2f55', '#5b3a24', '#e8e0cc'];
const signTex = canvasTex(256, 256, g => {
  g.textAlign = 'center'; g.textBaseline = 'middle';
  SIGNS.forEach((s, i) => {
    const x = i % 2 * 128, y = (i >> 1) * 32, bg = SIGN_COL[i % 8];
    g.fillStyle = bg; g.fillRect(x, y, 128, 32);
    g.strokeStyle = i % 8 === 7 || i % 8 === 2 ? '#222' : '#fff4d8'; g.strokeRect(x + 2.5, y + 2.5, 123, 27);
    g.fillStyle = g.strokeStyle; g.font = '900 17px "Arial Narrow",Arial,sans-serif'; g.fillText(s, x + 64, y + 17, 116);
  });
});
const signs2 = ['I WENT TO MIDDEL', 'FUDGE DEPOT', 'WAX PELICANS', 'T-SHIRTS 3 FOR 1', 'WORLD\'S LARGEST PELICAN', 'GHOST TOURS', 'HOTEL CENTRE', 'THE GRAND MIDDEL', 'REGULAR COFFEE', 'STEPPLERTON MUTUAL', 'JUST CHAIRS', 'SENSIBLE SHOES', 'NO QUESTIONS PAWN', 'SCRAP & SALVAGE', 'NET LOSS FISHING', 'ROPE, NO REASON'];
const sign2Tex = canvasTex(256, 256, g => {
  g.textAlign = 'center'; g.textBaseline = 'middle'; const bg = ['#e2463a', '#f1b81f', '#1f7f86', '#e59ab0', '#f6f1e4', '#5b3a8a', '#23365e', '#8c2f55', '#8a7a62', '#5d6a72', '#7a7466', '#6b6256', '#2a2c30', '#7a4a34', '#2f5d6b', '#4d5a38'];
  signs2.forEach((s, i) => { const x = i % 2 * 128, y = (i >> 1) * 32, dark = i === 1 || i === 3 || i === 4; g.fillStyle = bg[i]; g.fillRect(x, y, 128, 32); g.strokeStyle = g.fillStyle = dark ? '#2a221c' : '#fff4d8'; g.strokeRect(x + 2.5, y + 2.5, 123, 27); g.font = '900 16px "Arial Narrow",Arial,sans-serif'; g.fillText(s, x + 64, y + 17, 116); });
});
// Harp City. All suggestion, no detail.
const NEON = ['THE VELVET HARP', 'CLUB PLUCK', 'STRINGS ATTACHED', 'CLOUD NINE', 'SIN & TONIC', 'HEARTBREAKERS', 'LUCKY STRUM', 'AFTER DARK', 'THE BACK ROOM', 'OPEN TILL LATE', '18 AND OVER', 'ROOMS BY THE HOUR', 'LAST CALL', 'THE G STRING', 'NO TELL MOTEL', 'GOLDEN PICK CASINO',
  'PLUCK ME TENDER', 'THE WET WHISTLE', 'HOT LIPS LOUNGE', 'TEASE ME', 'BUMP & GRIND', 'NAUGHTY NOTES', 'STROKE OF MIDNIGHT', 'BOTTOMS UP', 'PILLOW TALK', 'LEATHER & LACE', 'ONE NIGHT STAND', 'TIGHT SQUEEZE', 'COME UP & SEE ME', 'FRENCH KISS', 'LOOSE STRINGS', 'HANDS ON BAR'];
const TUBES = ['#ff3f8e', '#35d6e8', '#ffb13a', '#b35cff', '#ff5a4a', '#5affa0'];
// Little line drawings in tube: heart, cocktail, star, lips, cherries, stiletto.
function neonIcon(g, k, x, y) {
  g.beginPath();
  if (k === 0) { g.moveTo(x, y + 12); g.bezierCurveTo(x - 20, y - 2, x - 10, y - 16, x, y - 5); g.bezierCurveTo(x + 10, y - 16, x + 20, y - 2, x, y + 12); }
  else if (k === 1) { g.moveTo(x - 12, y - 12); g.lineTo(x + 12, y - 12); g.lineTo(x, y + 2); g.closePath(); g.moveTo(x, y + 2); g.lineTo(x, y + 13); g.moveTo(x - 7, y + 13); g.lineTo(x + 7, y + 13); }
  else if (k === 2) for (let i = 0; i < 11; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 5 : 13; g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r); }
  else if (k === 3) { g.moveTo(x - 15, y); g.quadraticCurveTo(x - 6, y - 13, x, y - 6); g.quadraticCurveTo(x + 6, y - 13, x + 15, y); g.quadraticCurveTo(x, y + 19, x - 15, y); g.quadraticCurveTo(x, y + 6, x + 15, y); }
  else if (k === 4) { g.moveTo(x + 1, y + 7); g.arc(x - 6, y + 7, 6, 0, 7); g.moveTo(x + 14, y + 5); g.arc(x + 8, y + 5, 6, 0, 7); g.moveTo(x - 6, y + 1); g.lineTo(x + 3, y - 13); g.lineTo(x + 8, y - 1); }
  else { g.moveTo(x - 14, y - 10); g.lineTo(x - 13, y + 12); g.lineTo(x - 10, y + 12); g.lineTo(x - 9, y); g.quadraticCurveTo(x - 1, y + 2, x + 3, y + 11); g.lineTo(x + 16, y + 11); g.quadraticCurveTo(x + 15, y + 5, x + 7, y + 3); g.quadraticCurveTo(x - 2, y, x - 5, y - 9); g.quadraticCurveTo(x - 9, y - 5, x - 14, y - 10); }
  g.stroke();
}
const neonTex = canvasTex(1024, 512, g => {
  g.fillStyle = '#150f1a'; g.fillRect(0, 0, 1024, 512); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  NEON.forEach((s, i) => { const x = i % 4 * 256, y = (i >> 2) * 64, a = TUBES[i % 6], b = TUBES[(i + 2) % 6], k = i % 6; g.strokeStyle = b; g.lineWidth = 3; g.strokeRect(x + 6, y + 6, 244, 52); neonIcon(g, k, x + 28, y + 32); neonIcon(g, k, x + 228, y + 32); g.font = '900 32px "Arial Narrow",Arial,sans-serif'; g.lineWidth = 6; g.strokeStyle = a; g.globalAlpha = .45; g.strokeText(s, x + 128, y + 34, 160); g.globalAlpha = 1; g.fillStyle = '#fff2fa'; g.fillText(s, x + 128, y + 34, 160); });
});
// Signs that hang off the wall, one letter above the next
const tallTex = canvasTex(512, 256, g => {
  g.fillStyle = '#150f1a'; g.fillRect(0, 0, 512, 256); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  ['XXX', 'TEASE', 'HOT', 'KISS', 'NAUGHTY', 'PLUCK', 'ADULTS', 'LUSH'].forEach((s, i) => { const x = i * 64, a = TUBES[i % 6], b = TUBES[(i + 1) % 6], h = Math.min(58, 180 / s.length); g.strokeStyle = b; g.lineWidth = 3; g.strokeRect(x + 5, 5, 54, 246); neonIcon(g, [3, 5, 0, 3, 4, 2, 1, 4][i], x + 32, 28); g.font = `900 ${Math.min(46, h * 1.15)}px Arial,sans-serif`; [...s].forEach((l, k) => { const y = 148 + (k - (s.length - 1) / 2) * h; g.lineWidth = 6; g.strokeStyle = a; g.globalAlpha = .45; g.strokeText(l, x + 32, y); g.globalAlpha = 1; g.fillStyle = '#fff2fa'; g.fillText(l, x + 32, y); }); });
});
// Perfectly respectable businesses
const saucyTex = canvasTex(256, 256, g => {
  g.textAlign = 'center'; g.textBaseline = 'middle'; const bg = ['#8c2f55', '#1f7f86', '#c8322b', '#e59ab0', '#5b2a5e', '#2f8f5b', '#23365e', '#f1b81f'];
  ['BIG MELONS GROCER', 'HOT BUNS BAKERY', 'NAUGHTY BUOYS BAIT', 'THE LUBE SHOP', 'STIFF DRINKS', 'CHEEKY JEANS', 'NIGHTIES & NIGHTCAPS', 'SAUCY PIZZA', 'QUICKIE CHAPEL', 'ADULT BOOKS', 'THRUST GYM', 'THE MORNING AFTER CAFE', 'SCREW IT HARDWARE', 'WET & WILD CAR WASH', 'HAPPY ENDINGS BOOKS', 'NICE PEAR FRUIT BAR'].forEach((s, i) => { const x = i % 2 * 128, y = (i >> 1) * 32, c = (i * 3 + (i >> 3)) % 8, dark = c === 3 || c === 7; g.fillStyle = bg[c]; g.fillRect(x, y, 128, 32); g.strokeStyle = g.fillStyle = dark ? '#2a221c' : '#fff4d8'; g.strokeRect(x + 2.5, y + 2.5, 123, 27); g.font = '900 16px "Arial Narrow",Arial,sans-serif'; g.fillText(s, x + 64, y + 17, 116); });
});
const racyTex = canvasTex(256, 512, g => {
  g.textAlign = 'center';
  [['#c2185b', '#fff1cf', 'SIZE MATTERS', "BIG DAVE'S VERY BIG BEDS"], ['#17131c', '#ff6fae', 'WE GO ALL NIGHT', '24 HOUR LAUNDRY'], ['#f1b81f', '#3a1030', 'GET LUCKY', 'THE GOLDEN PICK CASINO'], ['#5b2a5e', '#ffd0e4', 'NICE PAIR', 'HARP CITY OPTICIANS'], ['#c8322b', '#fff1cf', 'BANG FOR YOUR BUCK', 'DISCOUNT FIREWORKS'], ['#1d6a72', '#fff1cf', 'GOOD WITH HIS HANDS', 'PLUMBING BY RAOUL'], ['#e59ab0', '#4a1030', 'LONELY TONIGHT?', 'SO IS OUR CAR PARK. PULL IN'], ['#23365e', '#ffd98a', 'STRIP HERE', 'WALLPAPER AND PAINT, 2ND FLOOR']]
    .forEach(([bg, fg, a, b], i) => { const y = i * 64; g.fillStyle = bg; g.fillRect(0, y, 256, 64); g.fillStyle = g.strokeStyle = fg; g.font = '900 34px "Arial Narrow",Arial,sans-serif'; g.fillText(a, 128, y + 36, 170); g.font = '700 14px Arial,sans-serif'; g.fillText(b, 128, y + 55, 236); g.lineWidth = 3; for (const x of [18, 238]) neonIcon(g, i % 6, x, y + 24); });
});
const ROAD_SIGNS = [['STEPPLERTON', "It's fine"], ['HARP CITY', 'Come for the harps. Stay the night'], ['OLD YORK', 'Mind the porch'], ['MIDDEL TOWN', 'You are here. So is everyone'], ['LANTER', 'Busiest airport in the state'], ['BLACKWASH', 'No lifeguard. No law']];
const boardTex = canvasTex(256, 768, g => {
  g.textAlign = 'center'; g.textBaseline = 'middle';
  ROAD_SIGNS.forEach(([n, t], i) => {
    g.fillStyle = ['#7a7466', '#5b2a5e', '#6d5a4a', '#1f7f86', '#a8322b', '#22313a'][i]; g.fillRect(0, i * 64, 256, 64); g.strokeStyle = g.fillStyle = '#fff4d8'; g.lineWidth = 3; g.strokeRect(4, i * 64 + 4, 248, 56); g.font = '900 28px "Arial Narrow",Arial,sans-serif'; g.fillText(n, 128, i * 64 + 26, 230); g.font = '700 14px Arial,sans-serif'; g.fillText(t, 128, i * 64 + 48, 230);
    const y = (i + 6) * 64; g.fillStyle = '#1d6b45'; g.fillRect(0, y, 256, 64); g.strokeStyle = g.fillStyle = '#f4f8f2'; g.strokeRect(4, y + 4, 248, 56); g.font = '700 30px "Arial Narrow",Arial,sans-serif'; g.fillText(n, 142, y + 34, 190); g.beginPath(); g.moveTo(28, y + 16); g.lineTo(42, y + 34); g.lineTo(33, y + 34); g.lineTo(33, y + 48); g.lineTo(23, y + 48); g.lineTo(23, y + 34); g.lineTo(14, y + 34); g.fill();
  });
});
const adTex = canvasTex(256, 256, g => {
  const ad = (y, bg, fg, a, b) => {
    g.fillStyle = bg; g.fillRect(0, y, 256, 64); g.fillStyle = fg; g.textAlign = 'center';
    g.font = '900 34px "Arial Narrow",Arial,sans-serif'; g.fillText(a, 128, y + 36, 240);
    g.font = '700 13px Arial,sans-serif'; g.fillText(b, 128, y + 55, 240);
  };
  ad(0, '#f1b81f', '#1b1b1b', 'STEEL TOE', 'BOOTS FOR STANDING AROUND IN');
  ad(64, '#1d6a72', '#fff1cf', 'SOUP SEASON', 'IT IS ALWAYS SOUP SEASON');
  ad(128, '#b92f2a', '#fff1cf', 'CALL IN SICK', 'THE BEACH IS OPEN');
  ad(192, '#efe3c6', '#22314f', 'MATTRESS LAKE', 'NO LAKE. MANY MATTRESSES.');
});

const lam = o => retro(new THREE.MeshLambertMaterial({ vertexColors: true, ...o }));
const MAT = {
  vc: lam({}), sway: lam({}), skin: lam({ skinning: true }), window: lam({ transparent: true, opacity: .34, depthWrite: false, vertexColors: false, color: 0x7fa3ae }),
  inside: retro(new THREE.MeshBasicMaterial({ vertexColors: true })),   // shop interiors: lit all day and all night
  corr: lam({ map: TEX.corr }), roof: lam({ map: TEX.roof }), wood: lam({ map: TEX.wood }),
  sign2: lam({ map: sign2Tex, emissiveMap: sign2Tex, emissive: 0xffffff, emissiveIntensity: 0 }), board2: null,
  sign: lam({ map: signTex, emissiveMap: signTex, emissive: 0xffffff, emissiveIntensity: 0 }),
  ad: lam({ map: adTex, emissiveMap: adTex, emissive: 0xffffff, emissiveIntensity: 0 }),
  shop: lam({ map: SHOP.map, emissiveMap: SHOP.glow, emissive: 0xffffff, emissiveIntensity: 0 }),
};
for (const k of ['road', 'cross', 'asphalt', 'walk', 'grass', 'sand', 'concrete', 'plaza', 'dirt', 'rock']) MAT[k] = lam({ map: TEX[k] });
for (const [k, t] of [['lane', 'road'], ['track', 'dirt']]) MAT[k] = lam({ map: TEX[t], polygonOffset: true, polygonOffsetFactor: k === 'lane' ? -5 : -3, polygonOffsetUnits: k === 'lane' ? -5 : -3 });
MAT.indoor = retro(new THREE.MeshBasicMaterial({ vertexColors: true })); MAT.neon = retro(new THREE.MeshBasicMaterial({ map: neonTex })); MAT.tall = retro(new THREE.MeshBasicMaterial({ map: tallTex })); MAT.racy = retro(new THREE.MeshBasicMaterial({ map: racyTex }));
MAT.saucy = lam({ map: saucyTex, emissiveMap: saucyTex, emissive: 0xffffff, emissiveIntensity: 0 });
for (const k in FACADES) MAT[k] = lam({ map: FACADES[k].map, emissiveMap: FACADES[k].glow, emissive: 0xffffff, emissiveIntensity: 0 });
// Trees lean about in the breeze, each on its own beat.
const BREEZE = { value: 0 };
{
  const base = MAT.sway.onBeforeCompile;
  MAT.sway.onBeforeCompile = q => { base(q); q.uniforms.uT = BREEZE; q.vertexShader = 'uniform float uT;\n' + q.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    #ifdef USE_INSTANCING
      { float k = max(0., position.y - .8), f = instanceMatrix[3].x * .31 + instanceMatrix[3].z * .17; k = k * k * .0045;
        transformed.x += (sin(uT * 1.25 + f) + .4 * sin(uT * 3.1 + f * 2. + position.z * 2.)) * k; transformed.z += sin(uT * .95 + f * 1.7) * k * .7; }
    #endif`); };
  MAT.sway.customProgramCacheKey = () => 'sway';
}
MAT.boards = lam({ map: boardTex, emissiveMap: boardTex, emissive: 0xffffff, emissiveIntensity: 0 }); delete MAT.board2;
const GLOW_MATS = ['saucy', 'sign2', 'boards', 'sign', 'ad', 'shop', ...Object.keys(FACADES)];
