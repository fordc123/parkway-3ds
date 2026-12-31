'use strict';
// Port Vesper: one rectilinear height grid for the ground, with blocks filled in by district.
// Everything is seeded, so the town is the same every time.

const W = (() => {
  const R = makeRng(20417);
  const HALF = 7, WALK = 4, SEA = -1.2, KERB = .15;

  // ---------- street plan ----------
  const xs = [0], zs = [0];
  for (const s of [84, 78, 92, 84, 100, 84, 80, 92]) xs.push(xs[xs.length - 1] + s);
  for (const s of [82, 92, 84, 96, 84, 80, 88]) zs.push(zs[zs.length - 1] + s);
  const ox = xs[xs.length - 1] / 2, oz = zs[zs.length - 1] / 2;
  xs.forEach((v, i) => xs[i] = v - ox); zs.forEach((v, i) => zs[i] = v - oz);
  const NX = xs.length, NZ = zs.length;
  const V = xs.map(() => zs.slice(1).map(() => true));      // V[i][j]: street i from j to j+1
  const H = xs.slice(1).map(() => zs.map(() => true));      // H[i][j]: street j from i to i+1
  V[2][3] = V[2][4] = H[1][4] = H[2][4] = false;            // Fennel Park
  H[7][2] = false;                                          // container yard
  const edgeV = (i, j) => j >= 0 && j < NZ - 1 && V[i][j];
  const edgeH = (i, j) => i >= 0 && i < NX - 1 && H[i][j];
  const nodeDegree = (i, j) => +edgeV(i, j) + +edgeV(i, j - 1) + +edgeH(i, j) + +edgeH(i - 1, j);

  const X0 = xs[0] - 74, X1 = xs[NX - 1] + 46, Z0 = zs[0] - 64, Z1 = zs[NZ - 1] + 104;
  const QUAY = X1 - .6;

  function zoneOf(i, j) {
    if (i <= 2 && j <= 2) return 'rise';
    if ((i === 1 || i === 2) && (j === 3 || j === 4)) return 'park';
    if (i >= 6 && j <= 4) return 'dock';
    if (i >= 3 && i <= 5 && j >= 1 && j <= 3) return 'down';
    if (j >= 6) return 'beach';
    if (i >= 3 && i <= 5 && j <= 0) return 'works';
    return 'old';
  }
  const ZONE_NAMES = { rise: 'The Rise', park: 'Fennel Park', dock: 'Cannery Docks', down: 'Lantern Row', beach: 'Sandbar', works: 'The Works', old: 'Old Quarter' };
  const cellIdx = (arr, v) => { let i = 0; while (i < arr.length - 2 && v > arr[i + 1]) i++; return i; };
  function zoneName(x, z) {
    if (x < X0 || x > X1 || z < Z0 || z > Z1) return 'Vesper Sound';
    return ZONE_NAMES[zoneOf(cellIdx(xs, x), cellIdx(zs, z))];
  }

  // ---------- ground shape ----------
  const hillX = xs[1] + 40, hillZ = zs[1] + 46, pondX = xs[2], pondZ = zs[4];
  function shape(x, z) {
    if (x > QUAY) return -6;
    let h = 30 * smooth(1 - Math.hypot(x - hillX, z - hillZ) / 188);
    const coast = Math.max((xs[0] - 18 - x) / 52, (zs[0] - 16 - z) / 44, (z - zs[NZ - 1] - 42) / 58);
    if (coast > 0) h = lerp(h, -5, smooth(coast));
    const p = Math.hypot((x - pondX) / 34, (z - pondZ) / 27);
    if (p < 1) h -= 3.6 * smooth((1 - p) * 1.6);
    return h;
  }

  // Grid lines sit on every kerb and pavement edge, so ground cells never straddle two surfaces.
  function lines(centres, lo, hi, extra) {
    const s = new Set([lo, hi, ...extra]);
    for (const c of centres) for (const o of [-11, -7, 0, 7, 11]) s.add(c + o);
    const a = [...s].sort((p, q) => p - q), out = [];
    for (let i = 0; i < a.length - 1; i++) {
      const n = Math.max(1, Math.ceil((a[i + 1] - a[i]) / 9));
      for (let k = 0; k < n; k++) out.push(lerp(a[i], a[i + 1], k / n));
    }
    out.push(hi); return out;
  }
  const gx = lines(xs, X0, X1, [QUAY]), gz = lines(zs, Z0, Z1, []);
  const heights = gx.map(x => gz.map(z => shape(x, z)));

  const nearIdx = (arr, v) => { let b = -1; for (let i = 0; i < arr.length; i++) if (Math.abs(v - arr[i]) < HALF) b = i; return b; };
  const segIdx = (arr, v) => { for (let i = 0; i < arr.length - 1; i++) if (v > arr[i] && v < arr[i + 1]) return i; return -1; };
  function roadKind(x, z) {  // 0 none, 1 north-south, 2 east-west, 3 junction
    const i = nearIdx(xs, x), j = nearIdx(zs, z);
    if (i >= 0 && j >= 0) return nodeDegree(i, j) ? 3 : 0;
    if (i >= 0) { const s = segIdx(zs, z); return s >= 0 && V[i][s] ? 1 : 0; }
    if (j >= 0) { const s = segIdx(xs, x); return s >= 0 && H[s][j] ? 2 : 0; }
    return 0;
  }
  const isWalk = (x, z) => {
    for (const dx of [-3.6, 0, 3.6]) for (const dz of [-3.6, 0, 3.6]) if ((dx || dz) && roadKind(x + dx, z + dz)) return true;
    return false;
  };
  const GROUND = { rise: 'grass', park: 'grass', dock: 'concrete', down: 'plaza', beach: 'concrete', works: 'dirt', old: 'concrete' };
  function surface(x, z) {
    const k = roadKind(x, z);
    if (k === 3) return 'asphalt';
    if (k) {
      const along = k === 1 ? z : x, arr = k === 1 ? zs : xs, other = k === 1 ? nearIdx(xs, x) : nearIdx(zs, z);
      for (let n = 0; n < arr.length; n++) if (Math.abs(along - arr[n]) < 11)
        if ((k === 1 ? nodeDegree(other, n) : nodeDegree(n, other)) >= 3) return k === 1 ? 'crossV' : 'crossH';
      return k === 1 ? 'roadV' : 'roadH';
    }
    if (isWalk(x, z)) return 'walk';
    if (x > xs[NX - 1]) return 'concrete';
    if (z > zs[NZ - 1]) return 'sand';
    if (x < xs[0]) return shape(x, z) < -.4 ? 'sand' : 'grass';
    if (z < zs[0]) return 'rock';
    return GROUND[zoneOf(cellIdx(xs, x), cellIdx(zs, z))];
  }
  const cellType = [], raised = [];
  for (let i = 0; i < gx.length - 1; i++) {
    cellType.push([]); raised.push([]);
    for (let j = 0; j < gz.length - 1; j++) {
      const t = surface((gx[i] + gx[i + 1]) / 2, (gz[j] + gz[j + 1]) / 2);
      cellType[i].push(t); raised[i].push(/^(road|cross|asphalt)/.test(t) ? 0 : KERB);
    }
  }
  const lookup = (arr, lo, hi) => {
    const t = new Uint16Array(Math.ceil(hi - lo) + 2); let i = 0;
    for (let k = 0; k < t.length; k++) { while (i < arr.length - 2 && arr[i + 1] <= lo + k) i++; t[k] = i; }
    return v => { let k = t[Math.floor(v - lo)]; while (k < arr.length - 2 && arr[k + 1] <= v) k++; return k; };
  };
  const ixOf = lookup(gx, X0, X1), izOf = lookup(gz, Z0, Z1);

  function terrain(x, z) {
    if (x <= X0 || x >= X1 || z <= Z0 || z >= Z1) return -6;
    const i = ixOf(x), j = izOf(z);
    const u = (x - gx[i]) / (gx[i + 1] - gx[i]), v = (z - gz[j]) / (gz[j + 1] - gz[j]);
    const a = heights[i][j], b = heights[i + 1][j], c = heights[i][j + 1], d = heights[i + 1][j + 1];
    // Same diagonal as the drawn triangles: (0,1)-(1,0).
    const h = u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
    return h + raised[i][j];
  }
  const surfaceAt = (x, z) => (x <= X0 || x >= X1 || z <= Z0 || z >= Z1) ? 'water' : cellType[ixOf(x)][izOf(z)];

  // ---------- static mesh chunks ----------
  const chunks = new Map(), CH = 150;
  function gb(x, z, mat) {
    const k = Math.floor(x / CH) + ',' + Math.floor(z / CH) + ',' + mat;
    let g = chunks.get(k); if (!g) { g = new GB(); chunks.set(k, g); }
    return g;
  }
  const TINT = { grass: [0xffffff, 0xf2f2e4], rock: [0xffffff, 0xe8e2da] };
  for (let i = 0; i < gx.length - 1; i++) for (let j = 0; j < gz.length - 1; j++) {
    const t = cellType[i][j], x0 = gx[i], x1 = gx[i + 1], z0 = gz[j], z1 = gz[j + 1], k = raised[i][j];
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, h = heights;
    if (Math.max(h[i][j], h[i + 1][j], h[i][j + 1], h[i + 1][j + 1]) < SEA - 3.6) continue;
    const mat = { roadV: 'road', roadH: 'road', crossV: 'cross', crossH: 'cross' }[t] || t;
    const g = gb(cx, cz, mat), col = TINT[mat] ? TINT[mat][(i + j) & 1] : 0xffffff;
    const A = [x0, h[i][j] + k, z0], B = [x1, h[i + 1][j] + k, z0], C = [x0, h[i][j + 1] + k, z1], D = [x1, h[i + 1][j + 1] + k, z1];
    let uv = p => [p[0] / 8, p[2] / 8];
    if (t === 'roadV') { const c = xs[nearIdx(xs, cx)]; uv = p => [(p[0] - c + 7) / 14, p[2] / 8]; }
    if (t === 'roadH') { const c = zs[nearIdx(zs, cz)]; uv = p => [(p[2] - c + 7) / 14, p[0] / 8]; }
    if (t === 'crossV') { const c = xs[nearIdx(xs, cx)]; uv = p => [(p[0] - c + 7) / 14, (p[2] - z0) / (z1 - z0)]; }
    if (t === 'crossH') { const c = zs[nearIdx(zs, cz)]; uv = p => [(p[2] - c + 7) / 14, (p[0] - x0) / (x1 - x0)]; }
    if (t === 'walk' || t === 'plaza') uv = p => [p[0] / 4, p[2] / 4];
    g.tri(A, C, B, col, uv(A), uv(C), uv(B)); g.tri(B, C, D, col, uv(B), uv(C), uv(D));
    // Kerbs
    if (!k) {
      const kerb = (p, q) => gb(cx, cz, 'vc').quad(p, q, [q[0], q[1] + KERB, q[2]], [p[0], p[1] + KERB, p[2]], 0xc9c3b8);
      if (i > 0 && raised[i - 1][j]) kerb(C, A);
      if (i < gx.length - 2 && raised[i + 1][j]) kerb(B, D);
      if (j > 0 && raised[i][j - 1]) kerb(A, B);
      if (j < gz.length - 2 && raised[i][j + 1]) kerb(D, C);
    }
  }

  // ---------- colliders ----------
  const HC = 16, hash = new Map();
  const key = (a, b) => a * 4096 + b;
  function addCol(b) {
    for (let a = Math.floor((b.x0 + 2000) / HC); a <= Math.floor((b.x1 + 2000) / HC); a++)
      for (let c = Math.floor((b.z0 + 2000) / HC); c <= Math.floor((b.z1 + 2000) / HC); c++) {
        const k = key(a, c); if (!hash.has(k)) hash.set(k, []); hash.get(k).push(b);
      }
    return b;
  }
  const none = [];
  const colsAt = (x, z) => hash.get(key(Math.floor((x + 2000) / HC), Math.floor((z + 2000) / HC))) || none;
  let stamp = 0;
  function near(x, z, r, fn) {
    stamp++;
    const a0 = Math.floor((x - r + 2000) / HC), a1 = Math.floor((x + r + 2000) / HC), c0 = Math.floor((z - r + 2000) / HC), c1 = Math.floor((z + r + 2000) / HC);
    for (let a = a0; a <= a1; a++) for (let c = c0; c <= c1; c++) {
      const l = hash.get(key(a, c)); if (!l) continue;
      for (const b of l) if (b.s !== stamp) { b.s = stamp; if (!b.off) fn(b); }
    }
  }
  const box = (x0, z0, x1, z1, top, y0 = -99) => addCol({ x0, z0, x1, z1, top, y0 });
  function topAt(b, x, z) {
    if (!b.ramp) return b.top;
    const [axis, sign, base, h] = b.ramp;
    let t = axis ? (x - b.x0) / (b.x1 - b.x0) : (z - b.z0) / (b.z1 - b.z0);
    if (sign < 0) t = 1 - t;
    return base + h * clamp(t, 0, 1);
  }
  // Highest thing to stand on at (x,z) that is not above step reach from height y.
  function ground(x, z, y) {
    let h = terrain(x, z);
    for (const b of colsAt(x, z)) {
      if (b.off || b.r || x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
      const t = topAt(b, x, z);
      if (t > h && t <= y + .6) h = t;
    }
    return h;
  }
  function ray(ox, oy, oz, dx, dy, dz, max) {
    let best = max; stamp++;
    for (let s = 0; s <= max + 8; s += 8) {
      if (s > best + 16) break;
      const l = colsAt(ox + dx * Math.min(s, max), oz + dz * Math.min(s, max));
      for (const b of l) {
        if (b.off || b.r || b.s === stamp) continue; b.s = stamp;
        let t0 = 0, t1 = best;
        for (const [o, d, lo, hi] of [[ox, dx, b.x0, b.x1], [oy, dy, b.y0, b.top], [oz, dz, b.z0, b.z1]]) {
          if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) { t0 = 1e9; break; } continue; }
          const p = (lo - o) / d, q = (hi - o) / d;
          t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
        }
        if (t0 <= t1 && t0 < best) best = t0;
      }
    }
    // Hills block too.
    for (let s = 3; s < best; s += 4) if (terrain(ox + dx * s, oz + dz * s) > oy + dy * s) { best = s; break; }
    return best;
  }

  // ---------- props ----------
  const props = {};
  const RADIUS = { lamp: .22, signal: .25, hydrant: .3, bin: .35, bench: .6, palm: .35, tree: .4, pine: .4, mailbox: .35, cone: .25, crate: .6, umbrella: .15, pump: .5 };
  const SOLID = new Set(['palm', 'tree', 'pine']);
  function prop(type, x, z, ry = 0, s = 1) {
    const y = terrain(x, z), r = RADIUS[type] || .3;
    const p = { type, x, y, z, ry, s, i: (props[type] ||= []).length };
    props[type].push(p);
    p.col = addCol({ x0: x - r, x1: x + r, z0: z - r, z1: z + r, r, x, z, top: y + 2, y0: y - 5, prop: SOLID.has(type) ? null : p, tree: SOLID.has(type) ? p : null });
    return p;
  }

  const parking = [], spots = [], pickupSpots = [], sprays = [], ramps = [], places = {};
  const footprints = [];
  const hRange = (x0, z0, x1, z1) => {
    const a = [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [(x0 + x1) / 2, (z0 + z1) / 2]].map(p => terrain(p[0], p[1]));
    return [Math.min(...a), Math.max(...a)];
  };

  function walls(mat, x0, z0, x1, z1, y0, y1, col, tileW = 12, tileH = 14) {
    const g = gb((x0 + x1) / 2, (z0 + z1) / 2, mat), o = R.int(0, 3) * .25, h = (y1 - y0) / tileH;
    const uv = w => [o, 0, o + Math.max(1, Math.round(w / tileW * 4)) / 4, h], a = uv(x1 - x0), b = uv(z1 - z0);
    g.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col, a);
    g.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col, a);
    g.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col, b);
    g.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col, b);
  }
  const roof = (x0, z0, x1, z1, y, col = 0xffffff) => gb((x0 + x1) / 2, (z0 + z1) / 2, 'roof').quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], col, [0, 0, (x1 - x0) / 8, (z1 - z0) / 8]);
  const vc = (x, z) => gb(x, z, 'vc');
  const vbox = (x0, y0, z0, x1, y1, z1, col, opt) => vc((x0 + x1) / 2, (z0 + z1) / 2).box(x0, y0, z0, x1, y1, z1, col, opt);

  // side: 0 +z, 1 +x, 2 -z, 3 -x
  function panel(mat, side, x0, z0, x1, z1, y, w, h, uv, off = .2, shift = 0) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, g = gb(cx, cz, mat), a = w / 2;
    if (side === 0) g.quad([cx + shift - a, y, z1 + off], [cx + shift + a, y, z1 + off], [cx + shift + a, y + h, z1 + off], [cx + shift - a, y + h, z1 + off], 0xffffff, uv);
    if (side === 2) g.quad([cx + shift + a, y, z0 - off], [cx + shift - a, y, z0 - off], [cx + shift - a, y + h, z0 - off], [cx + shift + a, y + h, z0 - off], 0xffffff, uv);
    if (side === 1) g.quad([x1 + off, y, cz + shift + a], [x1 + off, y, cz + shift - a], [x1 + off, y + h, cz + shift - a], [x1 + off, y + h, cz + shift + a], 0xffffff, uv);
    if (side === 3) g.quad([x0 - off, y, cz + shift - a], [x0 - off, y, cz + shift + a], [x0 - off, y + h, cz + shift + a], [x0 - off, y + h, cz + shift - a], 0xffffff, uv);
  }
  const signUV = i => { const u = i % 2 * .5, v = 1 - ((i >> 1) + 1) / 8; return [u, v, u + .5, v + .125]; };
  const adUV = i => [0, 1 - (i + 1) / 4, 1, 1 - i / 4];
  MAT.big = lam({ map: null }); // replaced just below
  const bigTex = canvasTex(256, 128, g => {
    [['POLICE', '#1e3a6b', '#ffffff'], ['CLINIC', '#0f7a6c', '#ffffff'], ['RESPRAY', '#d8431f', '#fff2cf'], ['FUEL', '#f1b81f', '#1b1b1b']].forEach(([t, b, f], i) => {
      g.fillStyle = b; g.fillRect(0, i * 32, 256, 32); g.fillStyle = f; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '900 27px Arial,sans-serif'; g.fillText(t, 128, i * 32 + 17);
    });
  });
  MAT.big = lam({ map: bigTex, emissiveMap: bigTex, emissive: 0xffffff, emissiveIntensity: 0 });
  const bigUV = i => [0, 1 - (i + 1) / 4, 1, 1 - i / 4];

  function building(x0, z0, x1, z1, floors, style, col, opt = {}) {
    const [lo, hi] = hRange(x0, z0, x1, z1), shop = opt.shop ? 4.2 : 0, base = hi;
    const y1 = base + shop + floors * 3.5;
    if (lo < hi - .02) vbox(x0, lo - 1, z0, x1, base, z1, 0x8c857b, { noTop: true });
    if (shop) walls('shop', x0, z0, x1, z1, base, base + shop, 0xffffff, 40, 4.2);
    walls(style, x0, z0, x1, z1, base + shop, y1, col);
    if (!opt.noRoof) roof(x0, z0, x1, z1, y1);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    if (!opt.plain) {   // parapet and rooftop clutter
      const p = .5, t = .35, c = shade(col, .82);
      vbox(x0, y1, z0, x1, y1 + p, z0 + t, c); vbox(x0, y1, z1 - t, x1, y1 + p, z1, c);
      vbox(x0, y1, z0, x0 + t, y1 + p, z1, c); vbox(x1 - t, y1, z0, x1, y1 + p, z1, c);
      const n = R.int(1, 3);
      for (let i = 0; i < n; i++) {
        const ax = R.range(x0 + 2.5, x1 - 2.5), az = R.range(z0 + 2.5, z1 - 2.5);
        vbox(ax - 1, y1, az - 1, ax + 1, y1 + 1.3, az + 1, 0xa9adad);
      }
      if (style === 'brick' && R.chance(.35)) {
        const g = vc(cx, cz).at(cx, y1, cz);
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.box(a - .12, 0, b - .12, a + .12, 2.4, b + .12, 0x5a4636);
        g.tube([{ y: 2.2, rx: 1.7 }, { y: 4.6, rx: 1.7 }, { y: 5.6, rx: .15 }], 8, 0x8a5f3f); g.reset();
      }
    }
    if (opt.signs) for (const s of opt.signs) {
      const wide = s % 2 ? z1 - z0 : x1 - x0;
      if (wide > 8) panel('sign', s, x0, z0, x1, z1, base + 3.7, Math.min(7.5, wide * .6), 1.7, signUV(R.int(0, 15)));
    }
    footprints.push([x0, z0, x1, z1]);
    box(x0, z0, x1, z1, y1);
    return { base, y1, cx, cz };
  }

  function split(r, max, out = []) {
    const w = r[2] - r[0], d = r[3] - r[1];
    if (w <= max && d <= max) { out.push(r); return out; }
    const g = R.chance(.35) ? 2.4 : 0, t = R.range(.42, .58);
    if (w > d) { const m = r[0] + w * t; split([r[0], r[1], m - g, r[3]], max, out); split([m + g, r[1], r[2], r[3]], max, out); }
    else { const m = r[1] + d * t; split([r[0], r[1], r[2], m - g], max, out); split([r[0], m + g, r[2], r[3]], max, out); }
    return out;
  }
  const facing = (l, b) => [l[3] >= b[3] - .1 && 0, l[2] >= b[2] - .1 && 1, l[1] <= b[1] + .1 && 2, l[0] <= b[0] + .1 && 3].filter(v => v !== false);

  function ramp(x, z, w, l, h, dir, col = 0xb9854f) {
    const ax = dir % 2, sg = dir < 2 ? 1 : -1, hw = (ax ? l : w) / 2, hd = (ax ? w : l) / 2;
    const base = terrain(x, z), b = { x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, top: base + h, y0: -99, ramp: [ax, sg, base, h] };
    addCol(b); ramps.push({ x, z, dir });
    const g = vc(x, z).at(x, base, z, [0, Math.PI / 2, Math.PI, -Math.PI / 2][dir]);
    const a = w / 2, c = l / 2, n = 6;
    for (let i = 0; i < n; i++) {
      const q = i / n, r = (i + 1) / n, k = i === n - 1 ? 0xf1c232 : i % 2 ? col : shade(col, .88);
      g.quad([a, h * q, -c + l * q], [-a, h * q, -c + l * q], [-a, h * r, -c + l * r], [a, h * r, -c + l * r], k);
    }
    g.quad([-a, 0, c], [a, 0, c], [a, h, c], [-a, h, c], shade(col, .6));
    g.tri([a, 0, c], [a, 0, -c], [a, h, c], shade(col, .75)); g.tri([-a, 0, -c], [-a, 0, c], [-a, h, c], shade(col, .75));
    g.reset();
  }
  const BOXCOL = [0xb8432f, 0x2f6f86, 0xd39a2d, 0x4d7a48, 0x7c4a3a, 0xc9c3b2];
  function container(x, z, alongX, level = 0, col = R.pick(BOXCOL)) {
    const a = alongX ? 3.1 : 1.25, b = alongX ? 1.25 : 3.1, y = terrain(x, z) + level * 2.6;
    gb(x, z, 'corr').box(x - a, y, z - b, x + a, y + 2.6, z + b, col, { uv: 2 });
    if (!level) box(x - a, z - b, x + a, z + b, y + 2.6); else { const c = colsAt(x, z).find(c => Math.abs(c.x0 - x + a) < .01 && Math.abs(c.z0 - z + b) < .01); if (c) c.top = y + 2.6; }
  }
  function lot(r) {   // surface car park with painted bays
    const [x0, z0, x1, z1] = r;
    for (const [zz, yaw] of [[z0 + 3.4, 0], [z1 - 3.4, Math.PI]]) for (let x = x0 + 2; x < x1 - 2; x += 3) {
      const y = terrain(x, zz) + .03;
      vc(x, zz).quad([x - 1.55, y, zz + 2.4], [x - 1.43, y, zz + 2.4], [x - 1.43, y, zz - 2.4], [x - 1.55, y, zz - 2.4], 0xe5e1d6);
      parking.push({ x, z: zz, yaw, p: .45 });
    }
  }

  // ---------- districts ----------
  const BRICK = [0xb5623f, 0xa34f3c, 0xc98d5a, 0xd8b38a, 0x8f5a48, 0xc7a06a];
  const STUC = [0xf2d9a7, 0xf0b894, 0xa9d3c4, 0xf4eee0, 0xe9a08a, 0xbcd6da];
  const TOWER = [0xffffff, 0xd9e4e2, 0xe9d8bd, 0xc7d2cf, 0xf0d8b0];

  function fillDown(r) {
    for (const l of split(r, 34)) {
      if (R.chance(.1)) { lot(l); continue; }
      const m = 1.2, st = R.chance(.55) ? 'glass' : 'office', f = R.int(6, 17), col = R.pick(TOWER);
      const b = building(l[0] + m, l[1] + m, l[2] - m, l[3] - m, f, st, col, { shop: R.chance(.7), signs: R.chance(.6) ? facing(l, r) : null });
      if (f > 9 && l[2] - l[0] > 18 && l[3] - l[1] > 18) {
        const q = 5, y = b.y1, y2 = y + R.int(2, 6) * 3.5;
        walls(st, l[0] + q, l[1] + q, l[2] - q, l[3] - q, y, y2, col); roof(l[0] + q, l[1] + q, l[2] - q, l[3] - q, y2);
        vbox(b.cx - .15, y2, b.cz - .15, b.cx + .15, y2 + 9, b.cz + .15, 0xc23b2e);
      }
    }
  }
  function fillOld(r) {
    for (const l of split(r, 25)) {
      const roll = R();
      if (roll < .1) { lot(l); continue; }
      if (roll < .16) { for (let i = 0; i < 4; i++) prop('tree', R.range(l[0] + 3, l[2] - 3), R.range(l[1] + 3, l[3] - 3), R() * 6, R.range(.8, 1.2)); spots.push([(l[0] + l[2]) / 2, (l[1] + l[3]) / 2]); continue; }
      building(l[0] + .4, l[1] + .4, l[2] - .4, l[3] - .4, R.int(1, 4), R.chance(.7) ? 'brick' : 'stucco', R.pick(R.chance(.7) ? BRICK : STUC), { shop: R.chance(.75), signs: facing(l, r).filter(() => R.chance(.75)) });
    }
  }
  function fillBeach(r) {
    for (const l of split(r, 30)) {
      if (R.chance(.22)) { lot(l); continue; }
      building(l[0] + 1.5, l[1] + 1.5, l[2] - 1.5, l[3] - 1.5, R.int(1, 4), 'stucco', R.pick(STUC), { shop: R.chance(.6), signs: facing(l, r) });
    }
  }
  function house(cx, cz, side) {
    const w = R.range(4.6, 6), d = R.range(4, 5), [hw, hd] = side % 2 ? [d, w] : [w, d];
    const x0 = cx - hw, x1 = cx + hw, z0 = cz - hd, z1 = cz + hd, [lo, hi] = hRange(x0, z0, x1, z1);
    const y0 = hi + .2, y1 = y0 + (R.chance(.4) ? 7 : 3.5), col = R.pick([...STUC, 0xffffff, 0xd8cbb0]), rc = R.pick([0x9c4a34, 0x6d4a3c, 0x4e5a60, 0x7b3f35]);
    vbox(x0 - .1, lo - 1, z0 - .1, x1 + .1, y0, z1 + .1, 0x8c857b);
    walls('house', x0, z0, x1, z1, y0, y1, col);
    const e = .6, g = vc(cx, cz), rh = 2.4;
    if (side % 2) {
      g.quad([x1 + e, y1 - .2, z1 + e], [x1 + e, y1 - .2, z0 - e], [cx, y1 + rh, z0 - e], [cx, y1 + rh, z1 + e], rc);
      g.quad([x0 - e, y1 - .2, z0 - e], [x0 - e, y1 - .2, z1 + e], [cx, y1 + rh, z1 + e], [cx, y1 + rh, z0 - e], rc);
      g.tri([x0, y1, z1], [x1, y1, z1], [cx, y1 + rh - .2, z1], col); g.tri([x1, y1, z0], [x0, y1, z0], [cx, y1 + rh - .2, z0], col);
    } else {
      g.quad([x0 - e, y1 - .2, z1 + e], [x1 + e, y1 - .2, z1 + e], [x1 + e, y1 + rh, cz], [x0 - e, y1 + rh, cz], rc);
      g.quad([x1 + e, y1 - .2, z0 - e], [x0 - e, y1 - .2, z0 - e], [x0 - e, y1 + rh, cz], [x1 + e, y1 + rh, cz], rc);
      g.tri([x1, y1, z1], [x1, y1, z0], [x1, y1 + rh - .2, cz], col); g.tri([x0, y1, z0], [x0, y1, z1], [x0, y1 + rh - .2, cz], col);
    }
    vbox(cx + hw * .4, y1, cz + hd * .3, cx + hw * .4 + .8, y1 + rh + .8, cz + hd * .3 + .8, 0x8a5a48);
    const door = [[-.6, z1 + .03, 0], [x1 + .03, -.6, 1], [.6, z0 - .03, 2], [x0 - .03, .6, 3]][side], dc = R.pick([0xb8432f, 0x2f5d6b, 0x3a2f28]);
    if (side === 0) g.quad([cx - .6, y0, z1 + .04], [cx + .6, y0, z1 + .04], [cx + .6, y0 + 2.2, z1 + .04], [cx - .6, y0 + 2.2, z1 + .04], dc);
    if (side === 2) g.quad([cx + .6, y0, z0 - .04], [cx - .6, y0, z0 - .04], [cx - .6, y0 + 2.2, z0 - .04], [cx + .6, y0 + 2.2, z0 - .04], dc);
    if (side === 1) g.quad([x1 + .04, y0, cz + .6], [x1 + .04, y0, cz - .6], [x1 + .04, y0 + 2.2, cz - .6], [x1 + .04, y0 + 2.2, cz + .6], dc);
    if (side === 3) g.quad([x0 - .04, y0, cz - .6], [x0 - .04, y0, cz + .6], [x0 - .04, y0 + 2.2, cz + .6], [x0 - .04, y0 + 2.2, cz - .6], dc);
    footprints.push([x0, z0, x1, z1]); box(x0, z0, x1, z1, y1 + 1.2);
  }
  function fillRise(r, i, j) {
    const [x0, z0, x1, z1] = r, w = x1 - x0, d = z1 - z0;
    if (i === 1 && j === 1) {   // hilltop lookout and radio mast
      const x = (x0 + x1) / 2, z = (z0 + z1) / 2, y = terrain(x, z), g = vc(x, z);
      for (let k = 0; k < 9; k++) {
        const a = 1.9 - k * .2, b = a - .2, Y = y + k * 4;
        for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) g.box(sx * a - .14 + x, Y, sz * a - .14 + z, sx * a + .14 + x, Y + 4, sz * a + .14 + z, k % 2 ? 0xf0ede4 : 0xc8322b);
        g.box(x - b, Y + 3.8, z - b, x + b, Y + 4, z + b, 0xb7b2a8);
      }
      box(x - 2, z - 2, x + 2, z + 2, y + 36);
      spots.push([x + 6, z + 5]); pickupSpots.push(['launcher', x - 7, z - 4]);
      for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; prop('pine', x + Math.cos(a) * 24, z + Math.sin(a) * 22, a, R.range(.8, 1.4)); }
      for (let k = -1; k < 2; k++) prop('bench', x + k * 7, z1 - 4, 0);
      return;
    }
    const n = 3;
    for (let k = 0; k < n; k++) {
      const x = x0 + w * (k + .5) / n;
      house(x, z0 + 9, 2); house(x, z1 - 9, 0);
      if (R.chance(.8)) prop(R.chance(.6) ? 'tree' : 'pine', x + R.range(-6, 6), (z0 + z1) / 2 + R.range(-6, 6), R() * 6, R.range(.8, 1.3));
      parking.push({ x: x + w / n / 2 - 1.6, z: z0 + 5, yaw: Math.PI, p: .4 });
    }
    if (d > 60) { house(x0 + 9, (z0 + z1) / 2, 3); house(x1 - 9, (z0 + z1) / 2, 1); }
  }
  function spray(x, z, yawSide) {   // drive-in shed, open on one side: 0 +z, 2 -z
    const w = 5, d = 6, y = terrain(x, z), t = .5, h = 5, c = 0xe9ddc4, s = yawSide ? -1 : 1, back = z - s * d;
    vbox(x - w - t, y, z - d, x - w, y + h, z + d, c); vbox(x + w, y, z - d, x + w + t, y + h, z + d, c);
    vbox(x - w, y, Math.min(back, back + s * t), x + w, y + h, Math.max(back, back + s * t), 0xb9a98c);
    vbox(x - w - t, y + h, z - d, x + w + t, y + h + .5, z + d, 0xd8431f, { bottom: true });
    box(x - w - t, z - d, x - w, z + d, y + h); box(x + w, z - d, x + w + t, z + d, y + h);
    box(x - w, Math.min(back, back + s * t), x + w, Math.max(back, back + s * t), y + h);
    box(x - w - t, z - d, x + w + t, z + d, y + h + .5, y + h);
    panel('big', yawSide ? 2 : 0, x - w, z - d, x + w, z + d, y + h - .3, 9, 1.8, bigUV(2));
    for (const a of [-3, 3]) vc(x, z).quad([x + a - .3, y + .03, z + d], [x + a + .3, y + .03, z + d], [x + a + .3, y + .03, z - d], [x + a - .3, y + .03, z - d], 0xf1c232);
    sprays.push({ x, z }); footprints.push([x - w, z - d, x + w, z + d]);
  }
  function fillDock(r, i, j) {
    const [x0, z0, x1, z1] = r;
    if (i === 6 && j === 4) {   // respray, west docks
      spray(x0 + 12, z1 - 8, 0); building(x0 + 24, z0 + 2, x1 - 2, z1 - 14, 2, 'ware', 0xc9a27a); building(x0 + 2, z0 + 2, x0 + 20, z0 + 26, 2, 'ware', 0x9fb5b0); return;
    }
    const half = (x0 + x1) / 2;
    if (R.chance(.5)) {
      building(x0 + 3, z0 + 3, half - 4, z1 - 3, R.int(2, 3), 'ware', R.pick([0xd0b190, 0x9fb5b0, 0xb87c5a, 0xe0dccf]));
      for (let z = z0 + 6; z < z1 - 6; z += 8) for (const x of [half + 4, half + 18]) if (R.chance(.7)) { const c = R.pick(BOXCOL); container(x, z, true, 0, c); if (R.chance(.4)) container(x, z, true, 1, R.pick(BOXCOL)); }
      ramp(half + 11, z1 - 12, 4, 9, 2.6, 2);
      spots.push([half - 1, z0 + 10]);
    } else {
      building(x0 + 3, z0 + 3, x1 - 3, z0 + 28, 2, 'ware', R.pick([0xd0b190, 0x9fb5b0, 0xb87c5a]));
      building(x0 + 3, z1 - 24, half - 2, z1 - 3, 3, 'ware', R.pick([0xe0dccf, 0xc9a27a]));
      lot([half + 2, z1 - 24, x1 - 2, z1 - 2]);
      spots.push([half + 6, z0 + 33]);
    }
  }
  function fillWorks(r, i) {
    const [x0, z0, x1, z1] = r, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    if (i === 4) {   // unfinished tower
      const g = vc(cx, cz), y = terrain(cx, cz);
      for (let f = 0; f < 4; f++) {
        for (const a of [-10, 0, 10]) for (const b of [-8, 8]) g.box(cx + a - .4, y + f * 4, cz + b - .4, cx + a + .4, y + f * 4 + 4, cz + b + .4, 0xc7532c);
        g.box(cx - 11, y + f * 4 + 3.6, cz - 9, cx + 11, y + f * 4 + 4, cz + 9, 0xa8a29a, { bottom: true });
        box(cx - 11, cz - 9, cx + 11, cz + 9, y + f * 4 + 4, y + f * 4 + 3.6);
      }
      for (const a of [-10, 0, 10]) for (const b of [-8, 8]) box(cx + a - .4, cz + b - .4, cx + a + .4, cz + b + .4, y + 16);
      ramp(cx - 19, cz + 4, 5, 16, 4, 1); ramp(cx + 24, cz - 18, 6, 11, 3.2, 0); ramp(cx - 30, cz - 20, 6, 10, 2.6, 0);
      g.box(cx + 17, y, cz + 14, cx + 18.4, y + 34, cz + 15.4, 0xf1b81f); g.box(cx - 14, y + 33, cz + 14.2, cx + 28, y + 34.2, cz + 15.2, 0xf1b81f, { bottom: true });
      box(cx + 17, cz + 14, cx + 18.4, cz + 15.4, y + 34);
      spots.push([cx + 4, cz, y + 16]); spots.push([cx + 2, cz + 2]); pickupSpots.push(['smg', cx - 2, cz - 3]);
      for (let k = 0; k < 8; k++) prop('cone', cx - 26 + k * 7, z1 - 2, 0);
      return;
    }
    if (i === 3) { spray(x1 - 10, z1 - 8, 0); building(x0 + 2, z0 + 2, x1 - 24, z1 - 14, 2, 'ware', 0xb87c5a); spots.push([x1 - 14, z0 + 8]); return; }
    building(x0 + 3, z0 + 3, cx - 2, z1 - 3, 2, 'ware', 0x9fb5b0); lot([cx + 1, z0 + 2, x1 - 1, z1 - 2]);
  }
  function fuel(r) {
    const [x0, z0, x1, z1] = r, x = (x0 + x1) / 2, z = z1 - 14, y = terrain(x, z), g = vc(x, z);
    g.box(x - 10, y + 4.6, z - 5, x + 10, y + 5.4, z + 5, 0xf4efe2, { bottom: true }); g.box(x - 10.1, y + 4.8, z - 5.1, x + 10.1, y + 5.2, z + 5.1, 0xf1b81f, { noTop: true });
    box(x - 10, z - 5, x + 10, z + 5, y + 5.4, y + 4.6);
    for (const a of [-6, 6]) { g.box(x + a - .2, y, z - .2, x + a + .2, y + 4.6, z + .2, 0xdedad0); prop('pump', x + a, z + 1.6); prop('pump', x + a, z - 1.6); }
    panel('big', 0, x - 10, z - 5, x + 10, z + 5, y + 5.4, 8, 1.8, bigUV(3), -.4);
    building(x0 + 6, z0 + 4, x1 - 6, z0 + 18, 0, 'brick', 0xd8b38a, { shop: true, signs: [0], plain: true });
    pickupSpots.push(['coffee', x0 + 4, z1 - 5]);
  }

  for (let i = 0; i < NX - 1; i++) for (let j = 0; j < NZ - 1; j++) {
    const z = zoneOf(i, j), r = [xs[i] + 11, zs[j] + 11, xs[i + 1] - 11, zs[j + 1] - 11], cx = (r[0] + r[2]) / 2, cz = (r[1] + r[3]) / 2;
    if (z === 'park' || (i === 7 && (j === 1 || j === 2))) continue;
    if (i === 3 && j === 4) {
      const b = building(r[0] + 6, r[1] + 4, r[2] - 6, r[3] - 20, 5, 'office', 0xffffff);
      panel('big', 0, r[0] + 6, r[1] + 4, r[2] - 6, r[3] - 20, b.base + 4.2, 14, 3, bigUV(1));
      lot([r[0] + 2, r[3] - 9, r[2] - 2, r[3] - 1]);
      places.clinic = { x: cx, z: r[3] - 14, yaw: 0 }; pickupSpots.push(['coffee', cx - 10, r[3] - 15]); continue;
    }
    if (i === 5 && j === 4) {
      const b = building(r[0] + 6, r[1] + 20, r[2] - 6, r[3] - 4, 3, 'office', 0xb9cbe0);
      panel('big', 2, r[0] + 6, r[1] + 20, r[2] - 6, r[3] - 4, b.base + 4.2, 14, 3, bigUV(0));
      places.police = { x: cx, z: r[1] + 14, yaw: Math.PI };
      for (let k = 0; k < 5; k++) parking.push({ x: r[0] + 6 + k * 4, z: r[1] + 5, yaw: Math.PI, type: 'cop', p: .7 });
      pickupSpots.push(['pistol', r[2] - 3, r[3] - 3]); continue;
    }
    if (i === 0 && j === 5) { fuel(r); continue; }
    if (z === 'down' && i === 4 && j === 2) {   // civic square
      const y = terrain(cx, cz), g = vc(cx, cz).at(cx, y, cz);
      g.tube([{ y: 0, rx: 8 }, { y: .7, rx: 8 }], 12, 0xd9d2c4); g.tube([{ y: .7, rx: 7.2 }, { y: .72, rx: 7.2 }], 12, 0x3d8ea3);
      g.tube([{ y: .7, rx: 1.4 }, { y: 3, rx: .8 }, { y: 3.2, rx: 2.6 }, { y: 3.6, rx: 2.8 }], 8, 0xc9c1b1); g.tube([{ y: 3.6, rx: .6 }, { y: 6.4, rx: .3 }, { y: 7.6, rx: .9 }, { y: 8.6, rx: .1 }], 6, 0xc9a23f); g.reset();
      box(cx - 6.6, cz - 6.6, cx + 6.6, cz + 6.6, y + .72); box(cx - 1.2, cz - 1.2, cx + 1.2, cz + 1.2, y + 8);
      for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; prop(k % 3 ? 'tree' : 'bench', cx + Math.sin(a) * 23, cz + Math.cos(a) * 21, a + Math.PI); }
      spots.push([cx + 5, cz + 3]); pickupSpots.push(['coffee', cx - 16, cz + 14]); continue;
    }
    ({ down: fillDown, old: fillOld, beach: fillBeach, rise: fillRise, dock: fillDock, works: fillWorks })[z](r, i, j);
  }

  // Container yard: two merged blocks, a maze of boxes with a way up.
  {
    const x0 = xs[7] + 12, x1 = xs[8] - 12, z0 = zs[1] + 12, z1 = zs[3] - 12;
    for (let x = x0 + 5, a = 0; x < x1 - 3; x += 11.5, a++) for (let z = z0 + 4; z < z1 - 4; z += 6.6) {
      if (Math.abs(z - (z0 + z1) / 2) < 9 || R.chance(.2)) continue;
      const lv = R.int(1, 3); for (let k = 0; k < lv; k++) container(x, z, false, k);
    }
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    ramp(mx - 6, mz, 5.5, 12, 3, 1); ramp(mx + 22, mz + 2, 5.5, 12, 3, 3);
    spots.push([mx, mz - 12]); spots.push([x0 + 1, z1 - 4]); pickupSpots.push(['smg', x1 - 2, mz + 6]);
  }
  // Fennel Park
  {
    const x0 = xs[1] + 14, x1 = xs[3] - 14, z0 = zs[3] + 14, z1 = zs[5] - 14;
    for (let k = 0; k < 70; k++) {
      const x = R.range(x0, x1), z = R.range(z0, z1), p = Math.hypot((x - pondX) / 34, (z - pondZ) / 27);
      if (p > 1.15 && Math.abs(p - 1.4) > .12) prop(R.chance(.75) ? 'tree' : 'pine', x, z, R() * 6, R.range(.8, 1.5));
    }
    for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; prop('bench', pondX + Math.sin(a) * 38, pondZ + Math.cos(a) * 31, a + Math.PI); }
    const bx = x0 + 12, bz = z0 + 14, y = terrain(bx, bz), g = vc(bx, bz).at(bx, y, bz);   // bandstand
    g.tube([{ y: 0, rx: 5 }, { y: .6, rx: 5 }], 8, 0xdcd4c2); for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; g.box(Math.sin(a) * 4.3 - .12, .6, Math.cos(a) * 4.3 - .12, Math.sin(a) * 4.3 + .12, 3.6, Math.cos(a) * 4.3 + .12, 0xf6f1e4); }
    g.tube([{ y: 3.6, rx: 5.2 }, { y: 5.6, rx: .3 }], 8, 0x2f6f5e); g.reset(); box(bx - 3.6, bz - 3.6, bx + 3.6, bz + 3.6, y + .6);
    spots.push([bx, bz, y + .6]); spots.push([x1 - 6, z1 - 6]); pickupSpots.push(['coffee', x1 - 4, z0 + 6]);
    ramp(pondX, pondZ - 42, 6, 12, 3.4, 2);
  }
  // Beach: palms, umbrellas, the pier with its wheel, and the lighthouse
  const pierX = xs[4] + 20, pierZ = zs[NZ - 1] + 52, wheel = { x: pierX, z: pierZ + 96 };
  {
    const zb = zs[NZ - 1];
    for (let x = xs[0]; x < xs[NX - 1]; x += R.range(9, 15)) if (Math.abs(x - pierX) > 11) prop('palm', x, zb + R.range(14, 24), R() * 6, R.range(.85, 1.25));
    for (let k = 0; k < 34; k++) { const x = R.range(xs[0], xs[NX - 1]); if (Math.abs(x - pierX) > 12) prop('umbrella', x, zb + R.range(28, 52), R() * 6); }
    const L = 118, y = .75, w = 7, g = gb(pierX, pierZ, 'wood');
    for (let k = 0; k < 10; k++) {
      const a = pierZ - 14 + k * L / 10, b = a + L / 10;
      gb(pierX, a, 'wood').quad([pierX - w, y, b], [pierX + w, y, b], [pierX + w, y, a], [pierX - w, y, a], 0xffffff, [0, 0, 4, 4]);
      for (const s of [-1, 1]) {
        vbox(pierX + s * w - .1, y - .5, a, pierX + s * w + .1, y, b, 0x6d5138); vbox(pierX + s * w - .08, y + .9, a, pierX + s * w + .08, y + 1.02, b, 0xf1ece0);
        vbox(pierX + s * w - .1, y - 6, a, pierX + s * w + .1, y + 1, a + .2, 0x7b5c40);
        if (k % 2) prop('lamp', pierX + s * (w - .4), a, s < 0 ? Math.PI / 2 : -Math.PI / 2);
      }
    }
    props.lamp.forEach(p => { if (p.z > pierZ - 14 && Math.abs(p.x - pierX) < 8) p.y = y; });
    box(pierX - w, pierZ - 14, pierX + w, pierZ - 14 + L, y);
    const ez = pierZ - 14 + L;
    vbox(pierX - 13, y - 6, ez, pierX + 13, y, ez + 22, 0x9a7a56); box(pierX - 13, ez, pierX + 13, ez + 22, y);
    wheel.z = ez + 13;
    vbox(pierX - 6.5, y, wheel.z - .4, pierX - 5.7, y + 1, wheel.z + .4, 0x444444);
    building(pierX - 12, ez + 1, pierX - 6, ez + 5, 0, 'stucco', 0xf0b894, { shop: true, plain: true });
    spots.push([pierX + 10, ez + 19, y]); pickupSpots.push(['coffee', pierX + 9, ez + 3, y]);
    const lx = xs[0] - 38, lz = zb + 22, ly = terrain(lx, lz), q = vc(lx, lz).at(lx, ly - 1.5, lz);
    q.tube([{ y: 0, rx: 9 }, { y: 2.6, rx: 7.5 }], 7, 0x82786b);
    for (let k = 0; k < 5; k++) q.tube([{ y: 2.6 + k * 4, rx: 3.4 - k * .28 }, { y: 6.6 + k * 4, rx: 3.12 - k * .28 }], 8, k % 2 ? 0xc8322b : 0xf6f1e4, false);
    q.tube([{ y: 22.6, rx: 2.8 }, { y: 23, rx: 2.8 }], 8, 0x3a3a3a); q.tube([{ y: 23, rx: 1.5 }, { y: 25.2, rx: 1.5 }], 6, 0xffe9a8); q.tube([{ y: 25.2, rx: 2 }, { y: 26.8, rx: .1 }], 8, 0xc8322b); q.reset();
    box(lx - 6, lz - 6, lx + 6, lz + 6, ly + 1.1); box(lx - 2.4, lz - 2.4, lx + 2.4, lz + 2.4, ly + 24);
    places.lighthouse = { x: lx, z: lz, y: ly + 22.6 };
    spots.push([lx - 4.5, lz + 4, ly + 1.1]); ramp(xs[6] + 30, zb + 30, 6, 12, 3.2, 1); ramp(xs[2] - 10, zb + 32, 6, 12, 3.2, 3);
    pickupSpots.push(['pistol', xs[1] + 20, zb + 40], ['shotgun', pierX - 3, ez + 19, y], ['revolver', lx - 6, lz + 11], ['rifle', (xs[7] + xs[8]) / 2 + 8, (zs[1] + zs[3]) / 2 - 4]);
    {   // surplus stand on the promenade, counter facing the road
      const x = xs[4] + 12, z = zs[NZ - 1] + 11.5, Y = terrain(x, z);
      vbox(x - 3.6, Y, z, x + 3.6, Y + .92, z + .7, 0x6d7a4c); vbox(x - 3.7, Y + .92, z - .08, x + 3.7, Y + 1, z + .76, 0x8a6a45); vbox(x - 3.6, Y, z + 2.5, x + 3.6, Y + 2.6, z + 2.62, 0xb9b08c);
      for (const s of [-1, 1]) for (const k of [-.45, 2.45]) vbox(x + s * 3.55 - .06, Y, z + k - .06, x + s * 3.55 + .06, Y + 2.6, z + k + .06, 0x4a3a2a);
      for (let k = 0; k < 8; k++) vbox(x - 3.8 + k * .95, Y + 2.6, z - .7, x - 3.8 + (k + 1) * .95, Y + 2.7, z + 2.8, k % 2 ? 0xe9ddc4 : 0x6d7a4c, { bottom: true });
      vbox(x - 3.2, Y, z + 1.5, x - 2.1, Y + .7, z + 2.3, 0x5a4a30); vbox(x + 2.2, Y, z + 1.6, x + 3.3, Y + .5, z + 2.3, 0x4d5a38);
      box(x - 3.7, z - .05, x + 3.7, z + .75, Y + 1); box(x - 3.7, z + 2.4, x + 3.7, z + 2.7, Y + 2.7); places.guns = { x, z, y: Y };
    }
  }
  // East quay: cranes and boxes
  for (let j = 0; j < NZ - 1; j += 2) {
    const x = QUAY - 12, z = (zs[j] + zs[j + 1]) / 2, y = terrain(x, z), g = vc(x, z), c = 0x2f7f94;
    for (const a of [-5, 5]) for (const b of [-6, 6]) { g.box(x + a - .5, y, z + b - .5, x + a + .5, y + 18, z + b + .5, c); box(x + a - .5, z + b - .5, x + a + .5, z + b + .5, y + 18); }
    g.box(x - 8, y + 18, z - 1.2, x + 30, y + 20, z + 1.2, c, { bottom: true }); g.box(x - 6, y + 17, z - 6.5, x + 6, y + 18, z + 6.5, c, { bottom: true }); g.box(x - 2, y + 20, z - 2, x + 2, y + 23, z + 2, 0xf4efe2);
    spots.push([x + 9, z]);
  }
  for (let k = 0; k < 16; k++) container(QUAY - R.range(9, 24), R.range(zs[0], zs[NZ - 1]), R.chance(.5));
  spots.push([xs[0] - 30, zs[2] + 20], [xs[5] + 40, zs[0] - 24], [xs[7] + 30, zs[NZ - 1] + 34], [xs[2] + 30, zs[0] - 22]);
  for (let k = 0; k < 26; k++) prop('pine', R.range(xs[0] - 40, xs[4]), zs[0] - R.range(16, 26), R() * 6, R.range(.9, 1.6));
  for (let k = 0; k < 20; k++) prop('tree', xs[0] - R.range(15, 30), R.range(zs[0], zs[5]), R() * 6, R.range(.9, 1.4));

  // Billboards along the edges of town
  [[xs[3] + 14, zs[0] - 15, 0], [xs[6] + 20, zs[0] - 15, 0], [xs[0] - 15, zs[4] + 30, 1], [xs[NX - 1] + 15, zs[5] + 30, 3], [xs[5] + 40, zs[0] - 15, 0]].forEach(([x, z, s], n) => {
    const y = terrain(x, z), a = s % 2 ? .3 : 7, b = s % 2 ? 7 : .3;
    vbox(x - a, y + 4, z - b, x + a, y + 8.6, z + b, 0x4a4540, { bottom: true });
    vbox(x - a * .7 - .2, y - 1, z - b * .7 - .2, x - a * .7 + .2, y + 4, z - b * .7 + .2, 0x4a4540); vbox(x + a * .7 - .2, y - 1, z + b * .7 - .2, x + a * .7 + .2, y + 4, z + b * .7 + .2, 0x4a4540);
    panel('ad', s, x - a, z - b, x + a, z + b, y + 4.4, 13.4, 3.8, adUV(n % 4), .05);
    box(x - a, z - b, x + a, z + b, y + 8.6, y + 4);
  });

  // ---------- street furniture and kerbside parking ----------
  function streetSide(px, pz, dx, dz, len, side, zone) {   // walk one side of one street
    const nx = -dz * side, nz = dx * side, ry = Math.atan2(-nx, -nz);
    for (let s = 20, n = 0; s < len - 16; s += 13, n++) {
      const x = px + dx * s + nx * 7.7, z = pz + dz * s + nz * 7.7;
      if (n % 2 === (side > 0 ? 0 : 1)) prop('lamp', x, z, ry);
      else {
        const q = R();
        if (zone === 'beach' && q < .6) prop('palm', x, z, q * 9, R.range(.8, 1.1));
        else if (zone !== 'dock' && q < .45) prop('tree', x, z, q * 9, R.range(.65, .9));
        else if (q < .6) prop('hydrant', x, z, ry);
        else if (q < .78) prop('bin', x, z, ry);
        else if (q < .88) prop('mailbox', x, z, ry);
      }
      if (s > 24 && s < len - 24 && R.chance(.42)) parking.push({ x: px + dx * (s + 5) + nx * 5.75, z: pz + dz * (s + 5) + nz * 5.75, yaw: Math.atan2(dx, dz) + (side < 0 ? Math.PI : 0), p: .5 });
    }
  }
  const zoneNear = (x, z) => zoneOf(cellIdx(xs, x), cellIdx(zs, z));
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ - 1; j++) if (V[i][j]) for (const s of [1, -1]) streetSide(xs[i], zs[j], 0, 1, zs[j + 1] - zs[j], s, zoneNear(xs[i] - s * 14, zs[j] + 30));
  for (let i = 0; i < NX - 1; i++) for (let j = 0; j < NZ; j++) if (H[i][j]) for (const s of [1, -1]) streetSide(xs[i], zs[j], 1, 0, xs[i + 1] - xs[i], s, zoneNear(xs[i] + 30, zs[j] + s * 14));

  const signals = [];
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) if (nodeDegree(i, j) >= 3) {
    prop('signal', xs[i] - 8, zs[j] - 8, Math.PI); prop('signal', xs[i] + 8, zs[j] + 8, 0);
    prop('signal', xs[i] + 8, zs[j] - 8, Math.PI / 2); prop('signal', xs[i] - 8, zs[j] + 8, -Math.PI / 2);
    signals.push([i, j]);
  }

  // ---------- street graph ----------
  const dirs = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  const open = (i, j, d) => d === 0 ? edgeV(i, j) : d === 1 ? edgeH(i, j) : d === 2 ? edgeV(i, j - 1) : edgeH(i - 1, j);
  const exits = (i, j) => [0, 1, 2, 3].filter(d => open(i, j, d));
  // Breadth-first next step from node a to node b.
  function nextStep(ai, aj, bi, bj) {
    if (ai === bi && aj === bj) return null;
    const from = new Map([[bi * 64 + bj, null]]), q = [[bi, bj]];
    while (q.length) {
      const [i, j] = q.shift();
      for (const d of exits(i, j)) {
        const n = [i + dirs[d][0], j + dirs[d][1]], k = n[0] * 64 + n[1];
        if (from.has(k)) continue; from.set(k, [i, j]);
        if (n[0] === ai && n[1] === aj) return [i, j];
        q.push(n);
      }
    }
    return null;
  }
  function nearestNode(x, z) {
    let best = null, bd = 1e9;
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) if (nodeDegree(i, j)) { const d = dist2(x, z, xs[i], zs[j]); if (d < bd) { bd = d; best = [i, j]; } }
    return best;
  }
  const hasSignal = (i, j) => nodeDegree(i, j) >= 3;

  return { xs, zs, NX, NZ, X0, X1, Z0, Z1, QUAY, SEA, HALF, gx, gz, cellType, chunks, props, parking, spots, pickupSpots, sprays, ramps, places, footprints, wheel, signals,
    dirs, exits, open, nextStep, nearestNode, hasSignal, nodeDegree, terrain, surfaceAt, ground, near, ray, topAt, zoneName, zoneOf, cellIdx, V, H };
})();
