'use strict';
// The state: three cities and three towns on one road grid, with highways, hills, a lake and a harbour between them.
// Everything is seeded, so the place is the same every time.

const W = (() => {
  const R = makeRng(20417);
  const HALF = 7, WALK = 4, SEA = -1.2, KERB = .15;

  // ---------- street plan ----------
  // Bands of blocks with open country between: [gap before, block sizes...]
  const lay = (v, bands) => { const a = []; for (const [gap, ...s] of bands) { v += gap; a.push(v); for (const d of s) a.push(v += d); } return a; };
  const xs = lay(-958, [[0, 88, 84, 92, 84, 88, 84], [360, 84, 92, 92, 84], [340, 84, 88, 84, 88]]);
  const zs = lay(-871, [[0, 84, 88, 84, 88], [330, 84, 92, 84], [380, 84, 88, 84, 88, 84]]);
  const NX = xs.length, NZ = zs.length;
  // Each town names its blocks row by row, north to south.
  const TOWNS = [
    { id: 'step', name: 'Stepplerton', i0: 1, j0: 0, y: 9, big: true, plan: ['rise rise rise -', 'mid common common mid', 'mid hall mid clinic', 'rise mid fuel rise'] },
    { id: 'harp', name: 'Harp City', i0: 12, j0: 0, y: 6, big: true, plan: ['- motel casino neon', 'neon harp neon police', 'neon neon neon clinic', 'motel neon fuel spray'] },
    { id: 'york', name: 'Old York', i0: 2, j0: 5, y: 5, plan: ['york york -', 'york spray york', '- york fuel'] },
    { id: 'middel', name: 'Middel Town', i0: 7, j0: 5, y: 0, plan: ['- hotel hotel clinic', 'tour pelican tour police', 'tour hotel hotel tour'] },
    { id: 'lanter', name: 'Lanter', i0: 0, j0: 9, y: 0, big: true, plan: ['- down down works old -', 'old down down down park old', 'spray down square cola park police', 'old clinic down down down old', 'old old down down old old'] },
    { id: 'black', name: 'Blackwash', i0: 12, j0: 9, y: 0, plan: ['works dock dock', 'guns dock dock', 'dock clinic yard', 'dock spray yard'] },
  ];
  const PLAN = xs.map(() => []), OWNER = xs.map(() => []);
  for (const t of TOWNS) { const rows = t.plan.map(r => r.split(' ')); t.i1 = t.i0 + rows[0].length - 1; t.j1 = t.j0 + rows.length - 1; rows.forEach((r, j) => r.forEach((k, i) => { PLAN[t.i0 + i][t.j0 + j] = k; OWNER[t.i0 + i][t.j0 + j] = k === '-' ? null : t; })); Object.assign(t, { x0: xs[t.i0], x1: xs[t.i1 + 1], z0: zs[t.j0], z1: zs[t.j1 + 1] }); t.x = (t.x0 + t.x1) / 2; t.z = (t.z0 + t.z1) / 2; }
  // ---------- bending the plan ----------
  // Everything is laid out on straight lines, then bent into shape on its way into the world: each town is turned,
  // bowed and rounded off, and the country between them stretches to fit. "Plan" means before, "world" means after.
  // turn: radians. round: how far corners are pulled in. arc: how far streets bow, across and down. wave: [metres, length, phase] for each.
  // with: land that turns with the town and stays straight. hold: the side of town where the bowing dies away to meet it.
  const BENDS = [
    { id: 'step', turn: .23, round: .13, arc: [-13, 15], wave: [[9, 58, 1], [7, 64, 2]] },
    { id: 'harp', turn: -.23, round: .11, arc: [18, 16], wave: [[7, 52, 0], [8, 60, 4]] },
    { id: 'york', turn: -.36, round: .13, arc: [16, -24], wave: [[8, 50, 2], [9, 47, 0]] },
    { id: 'middel', turn: .2, round: .15, arc: [-12, -26], wave: [[7, 60, 3], [8, 55, 1]], with: [-90, -330, 270, 345], hold: 'z' },
    { id: 'lanter', turn: .1, round: .16, arc: [-20, -44], wave: [[13, 74, 1], [12, 70, 5]], with: [-1010, 860, -390, 1080], hold: 'z' },
    { id: 'black', turn: -.13, round: .12, arc: [-26, 18], wave: [[10, 66, 2], [9, 52, 3]], with: [900, 440, 1240, 790], hold: 'x' },
  ].map(q => {
    const t = TOWNS.find(t => t.id === q.id), w = q.with, r = { x0: t.x0, x1: t.x1, z0: t.z0, z1: t.z1 };
    if (w) { r.x0 = Math.min(r.x0, w[0]); r.z0 = Math.min(r.z0, w[1]); r.x1 = Math.max(r.x1, w[2]); r.z1 = Math.max(r.z1, w[3]); }
    return { ...q, t, r, x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, a: (t.x1 - t.x0) / 2, b: (t.z1 - t.z0) / 2, c: Math.cos(q.turn), s: Math.sin(q.turn) };
  });
  const REACH = 175, off = (r, x, z) => Math.hypot(Math.max(0, r.x0 - x, x - r.x1), Math.max(0, r.z0 - z, z - r.z1));
  const ease = t => Math.abs(t) > 1 ? Math.sign(t) * (1 + .15 * (1 - Math.exp((1 - Math.abs(t)) / .15))) : t;   // outside town the bowing stops growing
  function bend(x, z) {
    let X = x, Z = z, wild = 1;
    for (const q of BENDS) {
      const d = off(q.r, x, z); if (d >= REACH) continue; wild *= smooth(d / REACH); const t = q.t, e = off(t, x, z); let sx = 0, sz = 0;
      if (e < REACH) {
        const px = x - t.x, pz = z - t.z, u = ease(px / q.a), v = ease(pz / q.b), k = (1 - smooth(e / REACH)) * (q.hold === 'z' ? 1 - smooth((v + .1) / 1.05) : q.hold === 'x' ? 1 - smooth((u + .1) / 1.05) : 1), [m, n] = q.wave;
        sx = k * (-q.round * px * v * v + q.arc[0] * (v * v - .4) + m[0] * Math.sin(z / m[1] + m[2])); sz = k * (-q.round * pz * u * u + q.arc[1] * (u * u - .4) + n[0] * Math.sin(x / n[1] + n[2]));
      }
      const w = 1 - smooth(d / REACH), dx = x - q.x, dz = z - q.z, ax = dx + sx, az = dz + sz; X += w * (ax * q.c + az * q.s - dx); Z += w * (az * q.c - ax * q.s - dz);
    }
    if (wild) { X += wild * (17 * Math.sin(z / 88 + 1) + 9 * Math.sin(x / 61 + z / 140)); Z += wild * (17 * Math.sin(x / 96) + 9 * Math.sin(z / 57 + x / 150)); }   // open country wanders
    return [X, Z];
  }

  const zoneOf = (i, j) => (PLAN[i] && PLAN[i][j]) || 'wild', owner = (i, j) => (i >= 0 && j >= 0 && OWNER[i] && OWNER[i][j]) || null;
  const V = xs.map((_, i) => zs.slice(1).map((_, j) => !!(owner(i - 1, j) || owner(i, j))));   // V[i][j]: street i from j to j+1
  const H = xs.slice(1).map((_, i) => zs.map((_, j) => !!(owner(i, j - 1) || owner(i, j))));   // H[i][j]: street j from i to i+1
  V[3][1] = H[4][11] = H[14][12] = false;   // Stepplerton Common, Plumtree Park, the container yard
  // Highways run along grid lines. a and b: what is signposted at each end when leaving it, and the town there.
  const HIGHWAYS = [
    { v: 1, n: 3, a: 4, b: 5, A: 'step', B: 'york' }, { v: 1, n: 3, a: 8, b: 9, A: 'york', B: 'lanter' },
    { v: 1, n: 8, a: 4, b: 5, A: null, B: 'middel', fromB: 'harp' }, { v: 1, n: 11, a: 8, b: 10, A: 'middel', B: null, fromA: 'lanter' },
    { v: 1, n: 13, a: 4, b: 9, A: 'harp', B: 'black' }, { v: 0, n: 4, a: 5, b: 12, A: 'step', B: 'harp' },
    { v: 0, n: 10, a: 6, b: 12, A: 'lanter', B: 'black' }, { v: 0, n: 6, a: 5, b: 7, A: 'york', B: 'middel' }, { v: 0, n: 6, a: 11, b: 13, A: 'middel', B: null, fromA: 'black' }];
  const HWV = xs.map(() => []), HWH = xs.map(() => []);
  for (const h of HIGHWAYS) for (let k = h.a; k < h.b; k++) if (h.v) V[h.n][k] = HWV[h.n][k] = true; else H[k][h.n] = HWH[k][h.n] = true;
  const edgeV = (i, j) => j >= 0 && j < NZ - 1 && V[i][j];
  const edgeH = (i, j) => i >= 0 && i < NX - 1 && H[i][j];
  const nodeDegree = (i, j) => +edgeV(i, j) + +edgeV(i, j - 1) + +edgeH(i, j) + +edgeH(i - 1, j);
  const nodeTown = (i, j) => owner(i, j) || owner(i - 1, j) || owner(i, j - 1) || owner(i - 1, j - 1);

  const X0 = -1230, X1 = 1290, Z0 = -1190, Z1 = 1260, QUAY = 915.4, QZ0 = 455, QZ1 = 775;
  const BW = TOWNS[5], MID = TOWNS[3];
  const AIR = { x0: -1010, x1: -390, z0: zs[NZ - 1] + 11, z1: 1080, y: 0, name: 'Lanter International' }, DOCKS = { x0: BW.x1, x1: QUAY, z0: QZ0, z1: QZ1, y: 0, name: 'Blackwash Docks' };
  const FLAT = [...TOWNS, AIR, DOCKS];
  const within = (r, x, z, m = 0) => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m;
  const cellIdx = (arr, v) => { let i = 0; while (i < arr.length - 2 && v > arr[i + 1]) i++; return i; };
  const townAt = (x, z, m = 13) => TOWNS.find(t => within(t, x, z, m)) || null;
  function zoneName(x, z) {
    if (inHarbour(x, z)) return 'The Basin'; if (lakeAt(x, z) < 1.4 && townDist(x, z) > 11) return 'Lake Middel';
    for (const r of [AIR, DOCKS]) if (within(r, x, z)) return r.name;
    const t = townAt(x, z, 14); if (t) return t.name;
    if (terrain(x, z) < SEA - 1) return inland(x, z) < 45 ? 'Vesper Sound' : 'Somebody\'s Pond';
    if (Math.hypot(x - MT.x, z - MT.z) < 250) return 'Mount Vesper';
    if (Math.hypot(x - LH.x, z - LH.z) < 90) return 'Lantern Head';
    const rt = nearRoute(x, z); if (rt[0] < 14) return rt[3].name;
    if (inland(x, z) < 60) return z < -300 ? 'North Shore' : z > 600 ? 'Long Beach' : x < 0 ? 'West Shore' : 'East Shore';
    
    return roadAt(x, z) ? 'State Highway' : z < -200 ? 'The Uplands' : x > 280 ? 'Dullard County' : z > 60 ? 'The Flats' : 'Peat Hills';
  }

  // ---------- the land ----------
  // Distance outside anything built flat, 0 inside it.
  function townDist(x, z) {
    let b = 1e9;
    for (const r of FLAT) { const dx = x < r.x0 ? r.x0 - x : x > r.x1 ? x - r.x1 : 0, dz = z < r.z0 ? r.z0 - z : z > r.z1 ? z - r.z1 : 0, d = dx * dx + dz * dz; if (d < b) b = d; }
    return Math.sqrt(b);
  }
  // Capes and bays. Turned into a radius for every bearing from the middle of the state.
  const COAST = [[1040, 0], [1020, -150], [1060, -330], [1130, -480], [1150, -620], [1125, -780], [1075, -930], [930, -1010], [760, -1020], [600, -990], [430, -1050], [250, -1105], [60, -1115], [-130, -1090], [-300, -1025], [-470, -990], [-640, -1010], [-820, -1030], [-985, -985], [-1060, -850], [-1030, -680], [-985, -540], [-985, -400], [-970, -240], [-960, -90], [-965, 40], [-930, 170], [-960, 300], [-1065, 390],
    [-1120, 520], [-1110, 700], [-1130, 880], [-1150, 1050], [-1080, 1175], [-900, 1195], [-650, 1175], [-440, 1190], [-310, 1190], [-215, 1010], [-90, 850], [110, 765], [300, 745], [460, 780], [600, 880], [760, 950], [920, 985], [1040, 945], [1100, 850], [1010, 740], [985, 620], [1010, 500], [1120, 395], [1110, 280], [1060, 140]]
    .map(([x, z]) => [Math.atan2(z, x), Math.hypot(x, z)]).sort((a, b) => a[0] - b[0]);
  const cat = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  function coastR(x, z) {
    const a = Math.atan2(z, x), n = COAST.length; let i = 0; while (i < n && COAST[i][0] <= a) i++;
    const at = k => { const c = COAST[((k % n) + n) % n]; return [c[0] + Math.floor(k / n) * TAU, c[1]]; }, p = at(i - 1), q = at(i), t = (a - p[0]) / (q[0] - p[0]);
    return cat(at(i - 2)[1], p[1], q[1], at(i + 1)[1], t) + Math.sin(a * 31 + 1) * 7 + Math.sin(a * 67 + 4) * 4 + Math.sin(a * 113) * 2.4;
  }
  const inland = (x, z) => coastR(x, z) - Math.hypot(x, z);
  const MT = { x: 40, z: -800 }, LH = { x: 1050, z: 868 }, LAKE = { x: 90, z: 212, rx: 165, rz: 118 }, PONDS = [{ x: (xs[4] + xs[5]) / 2 + 2, z: zs[11], rx: 19, rz: 33 }];
  const rocky = (x, z) => Math.max(smooth((-640 - z) / 80), smooth((115 - Math.hypot(x - LH.x, z - LH.z)) / 30));
  const lakeAt = (x, z) => Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
  const ISLETS = [[1205, 170, 52, 11], [-1130, -200, 50, 9.5], [250, 905, 48, 9]], inHarbour = (x, z) => x > QUAY && x < 1240 && z > QZ0 && z < QZ1;
  const HILLS = [[MT.x, MT.z, 104, 236], [-265, -755, 56, 168], [330, -745, 46, 170], [-300, -330, 34, 150], [-290, 215, 28, 150], [480, 225, 20, 140], [480, -330, 22, 150], [150, 640, 9, 100], [-60, 660, 14, 130], [LH.x, LH.z, 13, 95], [-230, 960, 12, 120], [-880, -330, 16, 120]];
  const mound = (x, z, cx, cz, h, r) => h * smooth(1 - Math.hypot(x - cx, z - cz) / r);
  function shape(x, z) {
    let isl = -6; for (const [ix, iz, ir, ih] of ISLETS) isl = Math.max(isl, -6 + mound(x, z, ix, iz, ih, ir));
    if (inHarbour(x, z)) return isl;
    // Every town has its own level; the country slopes from one to the next.
    let out = 1e9, sum = 0, w = 0, h = null;
    for (const r of FLAT) { const d = Math.hypot(Math.max(0, r.x0 - x, x - r.x1), Math.max(0, r.z0 - z, z - r.z1)); if (d === 0) { h = r.y; out = 0; break; } const k = 1 / (d * d * d); sum += r.y * k; w += k; if (d < out) out = d; }
    const k = rocky(x, z), n = inland(x, z), lk = lakeAt(x, z);
    if (out > 0) {
      const f = smooth((out - 12) / 70); h = lerp(sum / w, 4, smooth((out - 12) / 170));
      for (const [mx, mz, mh, mr] of HILLS) h += f * mound(x, z, mx, mz, mh, mr);
      h += f * (k * 4.5 + (Math.sin(x / 61 + 2) * Math.sin(z / 73 + 1) + Math.sin(x / 101 + z / 83)) * 2.2 + Math.sin(x / 23 + 2) * Math.sin(z / 27) * .7);
      h = lerp(h, .5, smooth((1.42 - lk) / .34));
    }
    h = lerp(lerp(h, -6, smooth((34 - n) / 70)), lerp(h, -7, smooth((12 - n) / 21)), k);
    if (lk < 1) h -= 5.6 * smooth((1 - lk) * 2.4);
    for (const p of PONDS) { const q = Math.hypot((x - p.x) / p.rx, (z - p.z) / p.rz); if (q < 1) h -= 3.6 * smooth((1 - q) * 1.6); }
    return Math.max(h, isl);
  }

  // Roads that follow the land rather than the grid. Each is a curve with its own smoothed height.
  function path(ctrl, w, mat, climb, soft = 9) {
    const pts = [], C = k => ctrl[clamp(k, 0, ctrl.length - 1)];
    for (let i = 0; i < ctrl.length - 1; i++) { const n = Math.max(2, Math.round(Math.hypot(C(i + 1)[0] - C(i)[0], C(i + 1)[1] - C(i)[1]) / 4)); for (let k = 0; k < n; k++) pts.push([0, 1].map(a => mat === 'highway' ? lerp(C(i)[a], C(i + 1)[a], k / n) : cat(C(i - 1)[a], C(i)[a], C(i + 1)[a], C(i + 2)[a], k / n))); }
    pts.push([...C(1e9)]); const raw = pts.map(p => Math.max(.4, shape(p[0], p[1]))), N = pts.length; let len = 0;
    pts.forEach((p, i) => { if (i) len += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]); p[3] = len; });
    pts.forEach((p, i) => { if (climb) { p[2] = lerp(raw[0], raw[N - 1], smooth(p[3] / len) * .35 + p[3] / len * .65); return; } let a = 0, b = 0; for (let k = -soft; k <= soft; k++) { const q = raw[clamp(i + k, 0, N - 1)], v = soft + 1 - Math.abs(k); a += q * v; b += v; } p[2] = a / b; });
    // Position and heading a given distance along, shifted to the right of travel.
    const at = (s, off = 0, dir = 1) => { s = clamp(s, 0, len); let a = 0, b = N - 1; while (b - a > 1) { const m = (a + b) >> 1; if (pts[m][3] <= s) a = m; else b = m; } const p = pts[a], q = pts[b], t = (s - p[3]) / (q[3] - p[3] || 1), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, tx = (q[0] - p[0]) / l * dir, tz = (q[1] - p[1]) / l * dir; return [lerp(p[0], q[0], t) - tz * off, lerp(p[1], q[1], t) + tx * off, Math.atan2(tx, tz)]; };
    const closest = (x, z) => { let bd = 1e18, bi = 0; for (let i = 0; i < N; i++) { const p = pts[i], a = p[0] - x, b = p[1] - z, d = a * a + b * b; if (d < bd) { bd = d; bi = i; } } return [Math.sqrt(bd), pts[bi][3], pts[bi][2]]; };
    const bb = [0, 1].map(a => [Math.min(...pts.map(p => p[a])), Math.max(...pts.map(p => p[a]))]);
    return { pts, w, mat, len, at, closest, far: (x, z, m) => x < bb[0][0] - m || x > bb[0][1] + m || z < bb[1][0] - m || z > bb[1][1] + m };
  }
  const spiral = []; for (let k = 0; k <= 30; k++) { const t = k / 30, a = 1.65 - t * TAU * 1.62, q = lerp(205, 13, t ** .7); spiral.push([MT.x + Math.cos(a) * q, MT.z + Math.sin(a) * q]); }
  const coast = path([[xs[5], zs[1]], [-511, -787], [-480, -790], [-425, -828], [-385, -885], [-305, -932], [-205, -985], [-90, -1022], [40, -1046], [170, -1036], [290, -1000], [380, -940], [430, -870], [480, -812], [540, -788], [603, -787], [xs[12], zs[1]]], 5.4, 'road');
  // The other three sides. Each route: its name, then the street corner at each end and which way the road leaves it.
  const westRoad = path([[xs[1], zs[3]], [-882, -615], [-912, -606], [-935, -560], [-900, -470], [-885, -380], [-882, -290], [-878, -200], [-872, -110], [-874, -10], [-862, 90], [-850, 180], [-872, 280], [-950, 370], [-1022, 430], [-1036, 490], [-1010, 524], [-970, 527], [xs[0], zs[10]]], 5.4, 'road');
  const eastRoad = path([[xs[16], zs[2]], [970, -699], [1000, -696], [1050, -650], [1056, -560], [1030, -470], [990, -360], [950, -250], [945, -130], [960, 0], [985, 130], [1020, 240], [1010, 330], [940, 386], [880, 412], [870, 432], [xs[15], zs[9]]], 5.4, 'road');
  const bayRoad = path([[xs[6], zs[12]], [-426, 699], [-390, 700], [-320, 730], [-230, 790], [-140, 770], [-60, 735], [40, 690], [150, 660], [280, 655], [400, 680], [500, 740], [570, 780], [602, 787], [xs[12], zs[13]]], 5.4, 'road');
  const routes = [[coast, 'Route 9', [5, 1], 1, [12, 1], 3], [westRoad, 'West Shore Road', [1, 3], 3, [0, 10], 3], [eastRoad, 'East Shore Road', [16, 2], 1, [15, 9], 2], [bayRoad, 'Bay Road', [6, 12], 1, [12, 13], 3]].map(([p, name, a, ad, b, bd]) => Object.assign(p, { name, ends: [{ n: a, d: ad }, { n: b, d: bd }] }));
  // Distance to the nearest route: [metres, how far along, road height, which route].
  const nearRoute = (x, z) => { let best = null; for (const p of routes) { const c = p.closest(x, z); if (!best || c[0] < best[0]) { best = c; best[3] = p; } } return best; };
  const paths = [...routes, path([[xs[8], zs[4]], [6, -560], [MT.x - 12, -588], [MT.x - 16, -597]], 4.6, 'road'), path(spiral, 3.6, 'dirt', true),
    path([[xs[15], zs[13] + 8], [890, 800], [935, 838], [985, 850], [LH.x - 20, LH.z - 2]], 3, 'dirt'), path([[xs[3], 170], [-600, 185], [-480, 215], [-380, 225], [-300, 208]], 3, 'dirt'), path([[xs[11], 440], [300, 500 - 60], [380, 380], [430, 330]], 3, 'dirt')];
  // The highways keep to the grid but ride the hills, so their beds get cut in too. They reach into town to meet it level.
  const beds = HIGHWAYS.map(h => { const [a, b] = h.v ? [zs[h.a], zs[h.b]] : [xs[h.a], xs[h.b]], c = h.v ? xs[h.n] : zs[h.n], p = a - (h.A ? 60 : 0), q = b + (h.B ? 60 : 0); return path(h.v ? [[c, p], [c, q]] : [[p, c], [q, c]], 7, 'highway', false, 14); });
  const lanes = [...paths, ...beds];
  const pathDist = (x, z, m = 60) => { let b = 1e9; for (const p of lanes) if (!p.far(x, z, m)) b = Math.min(b, p.closest(x, z)[0]); return b; };
  // Ground height with the road beds cut in.
  function graded(x, z) {
    let h = shape(x, z), w = 0, sum = 0; if (inHarbour(x, z) || townDist(x, z) < 11) return h;
    let best = 0; for (const p of lanes) { if (p.far(x, z, p.w + 22)) continue; const [d, , py] = p.closest(x, z), k = 1 - smooth((d - p.w - 5.5) / 15); if (k > 0) { sum += py * k; w += k; if (k > best) best = k; } }
    return w ? lerp(h, sum / w, best) : h;
  }

  // ---------- plan to world and back ----------
  // How a step across and a step down the plan come out at a point.
  const slopes = (x, z) => { const [a, c] = bend(x + .5, z), [A, C] = bend(x - .5, z), [b, d] = bend(x, z + .5), [B, D] = bend(x, z - .5); return [a - A, b - B, c - C, d - D]; };
  // A flat piece of the bend, so that a building leans with its street but its walls stay straight.
  // With a side (0 +z, 1 +x, 2 -z, 3 -x) it is only turned, square to the street on that side; with null, just turned.
  function patch(x, z, side) {
    const [X, Z] = bend(x, z); let [a, b, c, d] = slopes(x, z); if (side !== undefined) { const t = side === null ? Math.atan2(b - c, a + d) : side % 2 ? Math.atan2(b, d) : Math.atan2(-c, a); a = d = Math.cos(t); b = Math.sin(t); c = -b; }
    const D = a * d - b * c; return { x, z, X, Z, a, b, c, d, A: d / D, B: -b / D, C: -c / D, D: a / D, turn: Math.atan2(b - c, a + d) };
  }
  const out = (f, x, z) => [f.X + f.a * (x - f.x) + f.b * (z - f.z), f.Z + f.c * (x - f.x) + f.d * (z - f.z)], into = (f, X, Z) => [f.x + f.A * (X - f.X) + f.B * (Z - f.Z), f.z + f.C * (X - f.X) + f.D * (Z - f.Z)];
  // Each building claims its rectangle. Whatever is drawn in it or hung on it moves with it.
  const claims = new Map(), CC = 24;
  function claim(r, side) {
    const f = patch((r[0] + r[2]) / 2, (r[1] + r[3]) / 2, side); f.r = r;
    for (let i = Math.floor((r[0] - 4) / CC); i <= Math.floor((r[2] + 4) / CC); i++) for (let j = Math.floor((r[1] - 4) / CC); j <= Math.floor((r[3] + 4) / CC); j++) { const k = i + ',' + j; if (!claims.has(k)) claims.set(k, []); claims.get(k).push(f); } return f;
  }
  function claimed(x, z, m = 3.5) { let best = null, bd = m; for (const f of claims.get(Math.floor(x / CC) + ',' + Math.floor(z / CC)) || []) { const r = f.r, d = Math.hypot(Math.max(0, r[0] - x, x - r[2]), Math.max(0, r[1] - z, z - r[3])); if (d <= bd) { bd = d; best = f; } } return best; }
  const fit = (x, z, whole) => whole ? claimed(x, z, .5) || patch(x, z, null) : claimed(x, z) || patch(x, z);
  const place = (x, z) => { const f = claimed(x, z, .5); return f ? out(f, x, z) : bend(x, z); };
  // A spot and heading on the plan, in the world: [x, z, yaw, metres gone for each metre of plan].
  const settle = (x, z, yaw) => { const [X, Z] = bend(x, z), [a, b] = bend(x + Math.sin(yaw) * .5, z + Math.cos(yaw) * .5); return [X, Z, Math.atan2(a - X, b - Z), Math.hypot(a - X, b - Z) * 2]; };
  // The other way, from a table worked out once.
  const BC = 8, BX = X0 - 160, BZ = Z0 - 160, BNX = Math.ceil((X1 - X0 + 320) / BC) + 1, BNZ = Math.ceil((Z1 - Z0 + 320) / BC) + 1, undo = new Float32Array(BNX * BNZ * 2);
  for (let i = 0; i < BNX; i++) for (let j = 0; j < BNZ; j++) {
    const X = BX + i * BC, Z = BZ + j * BC, o = (i * BNZ + j) * 2, g = i > 1 ? [o - BNZ * 2, o - BNZ * 4] : j > 1 ? [o - 2, o - 4] : null; let x = X + (g ? undo[g[0]] * 2 - undo[g[1]] : 0), z = Z + (g ? undo[g[0] + 1] * 2 - undo[g[1] + 1] : 0);
    for (let k = 0; k < 14; k++) { const [a, b] = bend(x, z), ex = X - a, ez = Z - b; if (ex * ex + ez * ez < 1e-4) break; if (k > 5) { const [p, q, r, s] = slopes(x, z), D = p * s - q * r; x += (s * ex - q * ez) / D; z += (p * ez - r * ex) / D; } else { x += ex; z += ez; } }
    undo[o] = x - X; undo[o + 1] = z - Z;
  }
  function back(X, Z) {
    const u = (X - BX) / BC, v = (Z - BZ) / BC, i = Math.floor(u), j = Math.floor(v); if (!(i >= 0 && j >= 0 && i < BNX - 1 && j < BNZ - 1)) return [X, Z];
    const o = (i * BNZ + j) * 2, p = o + BNZ * 2, s = u - i, t = v - j, a = (1 - s) * (1 - t), b = s * (1 - t), c = (1 - s) * t, d = s * t;
    return [X + undo[o] * a + undo[p] * b + undo[o + 2] * c + undo[p + 2] * d, Z + undo[o + 1] * a + undo[p + 1] * b + undo[o + 3] * c + undo[p + 3] * d];
  }
  // Ground and roads follow the bend at every corner; everything else goes piece by piece.
  let supple = true; const LOOSE = {};
  GB.warp = { loose: LOOSE, fit: (x, z, whole) => supple ? LOOSE : fit(x, z, whole), move: (f, p) => { const [a, b] = f === LOOSE ? bend(p[0], p[2]) : out(f, p[0], p[2]); return [a, p[1], b]; } };

  // Grid lines sit on every kerb and pavement edge, so ground cells never straddle two surfaces.
  function lines(centres, lo, hi, extra) {
    const s = new Set([lo, hi, ...extra]);
    for (const c of centres) for (const o of [-11, -7, 0, 7, 11]) s.add(c + o);
    const a = [...s].sort((p, q) => p - q), out = [];
    for (let i = 0; i < a.length - 1; i++) {
      const n = Math.max(1, Math.ceil((a[i + 1] - a[i]) / (a[i + 1] - a[i] > 100 ? 11 : 9)));
      for (let k = 0; k < n; k++) out.push(lerp(a[i], a[i + 1], k / n));
    }
    out.push(hi); return out;
  }
  const gx = lines(xs, X0, X1, [QUAY, QUAY + .6, -1010, -1000, -995, -960, -935, -465, -440, -420, -405, -390]), gz = lines(zs, Z0, Z1, [QZ0, QZ0 + .6, QZ1 - .6, QZ1, 900, 990, 1010, 1046, 1080]);
  const heights = gx.map(x => gz.map(z => graded(x, z)));

  const nearIdx = (arr, v) => { let b = -1; for (let i = 0; i < arr.length; i++) if (Math.abs(v - arr[i]) < HALF) b = i; return b; };
  const segIdx = (arr, v) => { for (let i = 0; i < arr.length - 1; i++) if (v > arr[i] && v < arr[i + 1]) return i; return -1; };
  function roadKind(x, z, townOnly) {  // 0 none, 1 north-south, 2 east-west, 3 junction
    const i = nearIdx(xs, x), j = nearIdx(zs, z);
    if (i >= 0 && j >= 0) { const n = nodeDegree(i, j); if (!n || (townOnly && !nodeTown(i, j))) return 0; return n === 2 && edgeV(i, j) && edgeV(i, j - 1) ? 1 : n === 2 && edgeH(i, j) && edgeH(i - 1, j) ? 2 : 3; }
    if (i >= 0) { const s = segIdx(zs, z); return s >= 0 && V[i][s] && !(townOnly && HWV[i][s]) ? 1 : 0; }
    if (j >= 0) { const s = segIdx(xs, x); return s >= 0 && H[s][j] && !(townOnly && HWH[s][j]) ? 2 : 0; }
    return 0;
  }
  // The highway edge a point is on or beside, as its two nodes and the nearest spot on the centre line.
  function roadAt(x, z, m = 13) {
    for (let i = 0; i < NX; i++) if (Math.abs(x - xs[i]) < m) { const s = segIdx(zs, z); if (s >= 0 && HWV[i][s]) return { x: xs[i], z, a: [i, s], b: [i, s + 1] }; }
    for (let j = 0; j < NZ; j++) if (Math.abs(z - zs[j]) < m) { const s = segIdx(xs, x); if (s >= 0 && HWH[s][j]) return { x, z: zs[j], a: [s, j], b: [s + 1, j] }; }
    return null;
  }
  const isWalk = (x, z) => {
    for (const dx of [-3.6, 0, 3.6]) for (const dz of [-3.6, 0, 3.6]) if ((dx || dz) && roadKind(x + dx, z + dz, true)) return true;
    return false;
  };
  const GROUND = { '-': 'grass', rise: 'grass', common: 'grass', park: 'grass', york: 'dirt', dock: 'concrete', guns: 'concrete', yard: 'concrete', down: 'plaza', square: 'plaza', cola: 'plaza', hall: 'plaza', pelican: 'plaza', harp: 'plaza', hotel: 'plaza', works: 'dirt' };
  function airfield(x, z) {
    if (z > 1010 && z < 1046 && x > -995 && x < -405) return 'asphalt';
    if (z < 900 && x > -1000 && x < -420) return 'asphalt';
    return (z < 990 && x > -1000 && x < -420) || (z < 1010 && ((x > -960 && x < -935) || (x > -465 && x < -440))) ? 'concrete' : 'grass';
  }
  function surface(x, z) {
    const k = roadKind(x, z);
    if (k === 3) return 'asphalt';
    if (k) {
      const along = k === 1 ? z : x, arr = k === 1 ? zs : xs, other = k === 1 ? nearIdx(xs, x) : nearIdx(zs, z);
      for (let n = 0; n < arr.length; n++) if (Math.abs(along - arr[n]) < 11) { const c = k === 1 ? [other, n] : [n, other]; if (nodeDegree(...c) >= 3 && nodeTown(...c)) return k === 1 ? 'crossV' : 'crossH'; }
      return k === 1 ? 'roadV' : 'roadH';
    }
    if (within(AIR, x, z)) return airfield(x, z);
    if (townDist(x, z) > 0 || within(DOCKS, x, z)) {
      // Let country roads through the pavement where they meet the grid.
      if (paths.some(p => p.mat === 'road' && [p.pts[0], p.ends ? p.pts[p.pts.length - 1] : p.pts[0]].some(e => Math.abs(e[0] - x) < 11.5 && Math.abs(e[1] - z) < 11.5 && (Math.abs(e[0] - x) < 7 || Math.abs(e[1] - z) < 7)) && pathDist(x, z) < 7)) return 'asphalt';
      if (isWalk(x, z)) return 'walk';
      if (x > BW.x1 && x < QUAY + .5 && z > QZ0 - 2 && z < QZ1 + 2) return 'concrete';
      const h = shape(x, z), sl = Math.hypot(shape(x + 3, z) - shape(x - 3, z), shape(x, z + 3) - shape(x, z - 3)) / 6, k = Math.max(rocky(x, z), Math.hypot(x - MT.x, z - MT.z) < 225 ? 1 : 0);
      if (h > 56 || (k > .5 ? sl > .62 || h < -.2 : sl > .9)) return 'rock';
      if ((inland(x, z) < (z > 600 && x > -120 && x < 640 ? 85 : 48) && k < .5) || lakeAt(x, z) < 1.16 || ISLETS.some(i => Math.hypot(x - i[0], z - i[1]) < i[2]) && h < 1.6) return 'sand';
      return 'grass';
    }
    if (isWalk(x, z)) return 'walk';
    return GROUND[zoneOf(cellIdx(xs, x), cellIdx(zs, z))] || 'concrete';
  }
  const cellType = [], raised = [];
  for (let i = 0; i < gx.length - 1; i++) {
    cellType.push([]); raised.push([]);
    for (let j = 0; j < gz.length - 1; j++) {
      const t = surface((gx[i] + gx[i + 1]) / 2, (gz[j] + gz[j + 1]) / 2);
      cellType[i].push(t); raised[i].push(/^(road|cross|asphalt|grass|sand|rock)/.test(t) && (t !== 'grass' || townDist((gx[i] + gx[i + 1]) / 2, (gz[j] + gz[j + 1]) / 2) > 0) || within(AIR, (gx[i] + gx[i + 1]) / 2, (gz[j] + gz[j + 1]) / 2) ? 0 : KERB);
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
  const height = (X, Z) => { const p = back(X, Z); return terrain(p[0], p[1]); };
  const bedW = Math.ceil((X1 - X0) / 2), bed = new Uint8Array(bedW * Math.ceil((Z1 - Z0) / 2));
  for (const p of paths) for (let s = 0; s < p.len; s += 1.5) for (let o = -p.w; o <= p.w; o += 1.5) { const [x, z] = p.at(s, o); bed[Math.floor((z - Z0) / 2) * bedW + Math.floor((x - X0) / 2)] = p.mat === 'road' ? 1 : 2; }
  const surfaceAt = (x, z) => { const t = groundAt(x, z), b = t === 'water' ? 0 : bed[Math.floor((z - Z0) / 2) * bedW + Math.floor((x - X0) / 2)]; return b ? b === 1 ? 'asphalt' : 'dirt' : t; };
  const groundAt = (x, z) => (x <= X0 || x >= X1 || z <= Z0 || z >= Z1) ? 'water' : cellType[ixOf(x)][izOf(z)];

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

  // Road surfaces draped over the graded ground, and a line of surf where the land meets the water.
  for (const p of paths) for (let i = 0, k = 0; i < p.len; i += 2.5, k++) {
    const a = i, b = Math.min(p.len, i + 2.5), n = 4; if (p.mat === 'road' && (a < 9 || (p === coast && b > p.len - 9))) continue;
    const row = s => Array.from({ length: n + 1 }, (_, q) => { const [x, z] = p.at(s, lerp(-p.w, p.w, q / n)); return [x, terrain(x, z) + (p.mat === 'road' ? .09 : .06), z]; }), A = row(a), B = row(b);
    for (let q = 0; q < n; q++) gb(A[q][0], A[q][2], p.mat === 'road' ? 'lane' : 'track').quad(A[q], A[q + 1], B[q + 1], B[q], 0xffffff, p.mat === 'road' ? [q / n, a / 8, (q + 1) / n, b / 8] : [q / 2, a / 8, (q + 1) / 2, b / 8]);
    if (p === coast && k % 5 === 0) for (const o of [-1, 1]) { const [x, z] = p.at(a, o * (p.w + .7)), y = terrain(x, z); gb(x, z, 'vc').box(x - .07, y - .3, z - .07, x + .07, y + .85, z + .07, 0xf1ece0); gb(x, z, 'vc').box(x - .08, y + .6, z - .08, x + .08, y + .72, z + .08, 0xc8322b); }
  }
  const foam = new GB();
  for (let i = 0; i < gx.length - 1; i++) for (let j = 0; j < gz.length - 1; j++) {
    const P = (a, b) => [gx[a], heights[a][b] + raised[i][j], gz[b]], quad = [P(i, j), P(i + 1, j), P(i, j + 1), P(i + 1, j + 1)]; if (Math.min(...quad.map(p => p[1])) > SEA || Math.max(...quad.map(p => p[1])) < SEA || pathDist(gx[i], gz[j]) < 1 || townDist(gx[i], gz[j]) === 0) continue;
    for (const t of [[quad[0], quad[2], quad[1]], [quad[1], quad[2], quad[3]]]) {
      const c = []; for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3]; if ((a[1] - SEA) * (b[1] - SEA) < 0) { const q = (SEA - a[1]) / (b[1] - a[1]); c.push([lerp(a[0], b[0], q), lerp(a[2], b[2], q)]); } } if (c.length < 2) continue;
      // Offsets follow the slope at each point, so neighbouring pieces meet. Two bands, the inner one brighter.
      const n = c.map(([x, z]) => { const e = 5, a = shape(x - e, z) - shape(x + e, z), b = shape(x, z - e) - shape(x, z + e), l = Math.hypot(a, b) || 1; return [a / l, b / l, (l / e / 2 < .28 ? 3.4 : 1.5) + Math.sin(x * .21 + z * .17) * .7]; });
      for (const k of [1, .42]) {
        const at = (m, d) => [c[m][0] + n[m][0] * d, 0, c[m][1] + n[m][1] * d], q = [at(0, -1.8), at(1, -1.8), at(1, n[1][2] * k), at(0, n[0][2] * k)], up = (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][2] - q[0][2]) > 0;
        foam.quad(...(up ? q : q.reverse()), 0xffffff);
      }
    }
  }

  supple = false;

  // ---------- colliders ----------
  // Written down on the plan (x0, z0, x1, z1), each with the patch that puts it in the world and its four corners there.
  const HC = 16, hash = new Map();
  const key = (a, b) => a * 4096 + b;
  function addCol(b) {
    let e; if (b.r) { [b.x, b.z] = place(b.x, b.z); e = [b.x - b.r, b.x + b.r, b.z - b.r, b.z + b.r]; }
    else {
      b.f = b.f || fit((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2); const q = b.q = [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]].map(p => out(b.f, ...p)); e = [0, 1].flatMap(k => [Math.min(...q.map(p => p[k])), Math.max(...q.map(p => p[k]))]);
      b.n = q.map((p, k) => { const o = q[(k + 1) % 4], l = Math.hypot(o[0] - p[0], o[1] - p[1]) || 1; return [(o[1] - p[1]) / l, (p[0] - o[0]) / l, l]; });
    }
    for (let a = Math.floor((e[0] + 2000) / HC); a <= Math.floor((e[1] + 2000) / HC); a++)
      for (let c = Math.floor((e[2] + 2000) / HC); c <= Math.floor((e[3] + 2000) / HC); c++) {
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
  // From a spot in the world to a collider: [distance, less than 0 inside; the way out, x and z; how high it is there].
  function touch(b, x, z) {
    if (b.r) { const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz) || 1e-6; return [d - b.r, dx / d, dz / d, b.top]; }
    let deep = -1e9, face = null, bd = 1e9, qx = 0, qz = 0;
    for (let k = 0; k < 4; k++) {
      const p = b.q[k], n = b.n[k], dx = x - p[0], dz = z - p[1], s = dx * n[0] + dz * n[1]; if (s > deep) { deep = s; face = n; }
      const t = clamp(-dx * n[1] + dz * n[0], 0, n[2]), ax = p[0] - n[1] * t, az = p[1] + n[0] * t, d = Math.hypot(x - ax, z - az); if (d < bd) { bd = d; qx = ax; qz = az; }
    }
    if (deep <= 0 || bd < 1e-4) return [Math.min(deep, 0), face[0], face[1], topAt(b, x, z)]; return [bd, (x - qx) / bd, (z - qz) / bd, topAt(b, qx, qz)];
  }
  function topAt(b, X, Z) {
    if (!b.ramp) return b.top; const [x, z] = into(b.f, X, Z);
    const [axis, sign, base, h] = b.ramp;
    let t = axis ? (x - b.x0) / (b.x1 - b.x0) : (z - b.z0) / (b.z1 - b.z0);
    if (sign < 0) t = 1 - t;
    return base + h * clamp(t, 0, 1);
  }
  // Highest thing to stand on at (x,z) that is not above step reach from height y.
  function ground(X, Z, y) {
    let h = height(X, Z);
    for (const b of colsAt(X, Z)) {
      if (b.off || b.r || b.top <= h) continue; const f = b.f, x = f.x + f.A * (X - f.X) + f.B * (Z - f.Z), z = f.z + f.C * (X - f.X) + f.D * (Z - f.Z); if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
      const t = topAt(b, X, Z);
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
        let t0 = 0, t1 = best; const f = b.f, [px, pz] = into(f, ox, oz), vx = f.A * dx + f.B * dz, vz = f.C * dx + f.D * dz;
        for (const [o, d, lo, hi] of [[px, vx, b.x0, b.x1], [oy, dy, b.y0, b.top], [pz, vz, b.z0, b.z1]]) {
          if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) { t0 = 1e9; break; } continue; }
          const p = (lo - o) / d, q = (hi - o) / d;
          t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
        }
        if (t0 <= t1 && t0 < best) best = t0;
      }
    }
    // Hills block too.
    for (let s = 3; s < best; s += 4) if (height(ox + dx * s, oz + dz * s) > oy + dy * s) { best = s; break; }
    return best;
  }

  // ---------- props ----------
  const props = {};
  const RADIUS = { lamp: .22, signal: .25, hydrant: .3, bin: .35, bench: .6, palm: .35, tree: .4, pine: .4, mailbox: .35, cone: .25, crate: .6, umbrella: .15, pump: .5 };
  const SOLID = new Set(['palm', 'tree', 'pine']);
  function prop(type, x, z, ry = 0, s = 1) {
    if (townDist(x, z) > 0 && pathDist(x, z) < 7.5) return {}; const y = terrain(x, z), r = RADIUS[type] || .3;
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
  const bigTex = canvasTex(256, 256, g => {
    [['POLICE', '#1e3a6b', '#ffffff'], ['CLINIC', '#0f7a6c', '#ffffff'], ['RESPRAY', '#d8431f', '#fff2cf'], ['FUEL', '#f1b81f', '#1b1b1b'], ['ZOOM COLA', '#c8322b', '#fff4d8'], ['LANTER INTERNATIONAL', '#f4efe2', '#1d3f5e'], ['TOWN HALL', '#e4dcc8', '#4a4036'], ['VACANCY', '#17131c', '#ff3f8e']].forEach(([t, b, f], i) => {
      g.fillStyle = b; g.fillRect(0, i * 32, 256, 32); g.fillStyle = f; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '900 27px Arial,sans-serif'; g.fillText(t, 128, i * 32 + 17, 244);
    });
  });
  MAT.big = lam({ map: bigTex, emissiveMap: bigTex, emissive: 0xffffff, emissiveIntensity: 0 });
  const bigUV = i => [0, 1 - (i + 1) / 8, 1, 1 - i / 8];

  function building(x0, z0, x1, z1, floors, style, col, opt = {}) {
    claim([x0, z0, x1, z1]); const [lo, hi] = hRange(x0, z0, x1, z1), shop = opt.shop ? 4.2 : 0, base = hi;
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
    const base = terrain(x, z), b = { x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, top: base + h, y0: -99, ramp: [ax, sg, base, h], f: fit(x, z, true) };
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
  const piles = new Map();
  function container(x, z, alongX, level = 0, col = R.pick(BOXCOL)) {
    const a = alongX ? 3.1 : 1.25, b = alongX ? 1.25 : 3.1, y = terrain(x, z) + level * 2.6;
    gb(x, z, 'corr').box(x - a, y, z - b, x + a, y + 2.6, z + b, col, { uv: 2 });
    const k = x + ',' + z; if (!level) piles.set(k, box(x - a, z - b, x + a, z + b, y + 2.6)); else if (piles.has(k)) piles.get(k).top = y + 2.6;
  }
  const lots = [], lot = r => lots.push(r);   // painted once it is known which of them get a shop
  function paintLot(r, clear = () => true) {   // surface car park with painted bays
    const [x0, z0, x1, z1] = r;
    for (const [zz, yaw] of [[z0 + 3.4, 0], [z1 - 3.4, Math.PI]]) for (let x = x0 + 2; x < x1 - 2; x += 3) {
      if (!clear(x, zz)) continue; const y = terrain(x, zz) + .03;
      vc(x, zz).quad([x - 1.55, y, zz + 2.4], [x - 1.43, y, zz + 2.4], [x - 1.43, y, zz - 2.4], [x - 1.55, y, zz - 2.4], 0xe5e1d6);
      parking.push({ x, z: zz, yaw, p: .45 });
    }
  }

  // ---------- districts ----------
  const BRICK = [0xb5623f, 0xa34f3c, 0xc98d5a, 0xd8b38a, 0x8f5a48, 0xc7a06a];
  const STUC = [0xf2d9a7, 0xf0b894, 0xa9d3c4, 0xf4eee0, 0xe9a08a, 0xbcd6da];
  const TOWER = [0xffffff, 0xd9e4e2, 0xe9d8bd, 0xc7d2cf, 0xf0d8b0];

  function fillOld(r) {
    for (const l of split(r, 25)) {
      const roll = R();
      if (roll < .1) { lot(l); continue; }
      if (roll < .16) { for (let i = 0; i < 4; i++) prop('tree', R.range(l[0] + 3, l[2] - 3), R.range(l[1] + 3, l[3] - 3), R() * 6, R.range(.8, 1.2)); spots.push([(l[0] + l[2]) / 2, (l[1] + l[3]) / 2]); continue; }
      building(l[0] + .4, l[1] + .4, l[2] - .4, l[3] - .4, R.int(1, 4), R.chance(.7) ? 'brick' : 'stucco', R.pick(R.chance(.7) ? BRICK : STUC), { shop: R.chance(.75), signs: facing(l, r).filter(() => R.chance(.75)) });
    }
  }
  function house(cx, cz, side, poor) {
    const w = R.range(4.6, 6), d = R.range(4, 5), [hw, hd] = side % 2 ? [d, w] : [w, d];
    const x0 = cx - hw, x1 = cx + hw, z0 = cz - hd, z1 = cz + hd, [lo, hi] = hRange(x0, z0, x1, z1);
    const y0 = hi + .2, y1 = y0 + (R.chance(.4) ? 7 : 3.5), col = R.pick(poor ? [0xb0a48e, 0x98988c, 0xa89a94, 0x8f978f, 0xb5aa9c] : [...STUC, 0xffffff, 0xd8cbb0]), rc = R.pick(poor ? [0x4e4844, 0x5c4c44, 0x54504c] : [0x9c4a34, 0x6d4a3c, 0x4e5a60, 0x7b3f35]);
    claim([x0, z0, x1, z1], side); vbox(x0 - .1, lo - 1, z0 - .1, x1 + .1, y0, z1 + .1, 0x8c857b);
    walls(poor && R.chance(.72) ? 'board' : 'house', x0, z0, x1, z1, y0, y1, col);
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
  function spray(x, z, yawSide) {   // drive-in shed, open on one side: 0 +z, 2 -z
    const w = 5, d = 6, y = terrain(x, z), t = .5, h = 5, c = 0xe9ddc4, s = yawSide ? -1 : 1, rear = z - s * d; claim([x - w - t, z - d, x + w + t, z + d]);
    vbox(x - w - t, y, z - d, x - w, y + h, z + d, c); vbox(x + w, y, z - d, x + w + t, y + h, z + d, c);
    vbox(x - w, y, Math.min(rear, rear + s * t), x + w, y + h, Math.max(rear, rear + s * t), 0xb9a98c);
    vbox(x - w - t, y + h, z - d, x + w + t, y + h + .5, z + d, 0xd8431f, { bottom: true });
    box(x - w - t, z - d, x - w, z + d, y + h); box(x + w, z - d, x + w + t, z + d, y + h);
    box(x - w, Math.min(rear, rear + s * t), x + w, Math.max(rear, rear + s * t), y + h);
    box(x - w - t, z - d, x + w + t, z + d, y + h + .5, y + h);
    panel('big', yawSide ? 2 : 0, x - w, z - d, x + w, z + d, y + h - .3, 9, 1.8, bigUV(2));
    for (const a of [-3, 3]) vc(x, z).quad([x + a - .3, y + .03, z + d], [x + a + .3, y + .03, z + d], [x + a + .3, y + .03, z - d], [x + a - .3, y + .03, z - d], 0xf1c232);
    sprays.push({ x, z }); footprints.push([x - w, z - d, x + w, z + d]);
  }
  function fuel(r) {
    const [x0, z0, x1, z1] = r, x = (x0 + x1) / 2, z = z1 - 14, y = terrain(x, z), g = vc(x, z); claim([x - 10, z - 5, x + 10, z + 5]);
    g.box(x - 10, y + 4.6, z - 5, x + 10, y + 5.4, z + 5, 0xf4efe2, { bottom: true }); g.box(x - 10.1, y + 4.8, z - 5.1, x + 10.1, y + 5.2, z + 5.1, 0xf1b81f, { noTop: true });
    box(x - 10, z - 5, x + 10, z + 5, y + 5.4, y + 4.6);
    for (const a of [-6, 6]) { g.box(x + a - .2, y, z - .2, x + a + .2, y + 4.6, z + .2, 0xdedad0); prop('pump', x + a, z + 1.6); prop('pump', x + a, z - 1.6); }
    panel('big', 0, x - 10, z - 5, x + 10, z + 5, y + 5.4, 8, 1.8, bigUV(3), -.4);
    building(x0 + 6, z0 + 4, x0 + 26, z0 + 18, 0, 'brick', 0xd8b38a, { shop: true, plain: true });
    pickupSpots.push(['coffee', x0 + 4, z1 - 5]); fuelShops.push([x1 - 13, z0 + 12]);
  }


  // Hang a sign on the street sides of a building. set: which atlas, a..b: which rows of it.
  function hang(b, sides, set, a, z, wide = 7.5, y = 3.7) { for (const s of sides) { const w = s % 2 ? b.r[3] - b.r[1] : b.r[2] - b.r[0]; if (w > 6) panel(set, s, ...b.r, b.base + y, Math.min(wide, w * .8), Math.min(wide, w * .8) / 4, signUV(R.int(a, z))); } }
  const raise = (l, m, ...a) => { const r = [l[0] + m, l[1] + m, l[2] - m, l[3] - m]; return Object.assign(building(...r, ...a), { r }); };
  const mids = r => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];
  // A shell of unlit light: strips along the top of a building.
  function strip(r, y, c, t = .18) { const g = gb((r[0] + r[2]) / 2, (r[1] + r[3]) / 2, 'inside'), o = .12; g.box(r[0] - o, y, r[3], r[2] + o, y + t, r[3] + o, c, { bottom: true }); g.box(r[0] - o, y, r[1] - o, r[2] + o, y + t, r[1], c, { bottom: true }); g.box(r[2], y, r[1], r[2] + o, y + t, r[3], c, { bottom: true }); g.box(r[0] - o, y, r[1], r[0], y + t, r[3], c, { bottom: true }); }

  // Stepplerton: beige, sensible, evenly spaced.
  const BEIGE = [0xd8ccb4, 0xcfc4b0, 0xc9bfae, 0xd6cdbd, 0xbfb7a8, 0xc7b79a];
  function fillMid(r) {
    for (const l of split(r, 32)) {
      if (R.chance(.2)) { lot(l); continue; }
      const b = raise(l, 1.2, R.int(2, 6), R.pick(['office', 'office', 'stucco', 'brick']), R.pick(BEIGE), { shop: R.chance(.7) }); if (R.chance(.7)) hang(b, facing(l, r), 'sign2', 8, 11);
    }
  }
  function fillRise(r) {
    const [x0, z0, x1, z1] = r, w = x1 - x0, n = 3;
    for (let k = 0; k < n; k++) {
      const x = x0 + w * (k + .5) / n; house(x, z0 + 9, 2); house(x, z1 - 9, 0);
      if (R.chance(.8)) prop(R.chance(.6) ? 'tree' : 'pine', x + R.range(-6, 6) + (1 - k) * 7, (z0 + z1) / 2 + R.range(-6, 6), R() * 6, R.range(.8, 1.3));
      parking.push({ x: x + w / n / 2 - 1.6, z: z0 + 5, yaw: Math.PI, p: .5 });
    }
    house(x0 + 9, (z0 + z1) / 2, 3); house(x1 - 9, (z0 + z1) / 2, 1);
  }

  // Old York: the same houses thirty years after anybody last painted one.
  const RUST = [0x7a5a44, 0x6b6660, 0x855840, 0x5f6b66];
  function wreckage(x, z, ry) {   // a car on bricks
    const y = terrain(x, z), g = vc(x, z).at(x, y, z, ry), c = R.pick(RUST);
    g.box(-.88, .42, -2.1, .88, .95, 2.1, c, { bottom: true }); g.box(-.78, .95, -1.4, .78, 1.42, .5, shade(c, .75)); g.box(-.8, 1, -1.2, .8, 1.34, .3, 0x22211f); g.box(-.7, .96, .9, .7, 1.02, 2, shade(c, 1.25));
    for (const a of [-1, 1]) for (const b of [-1.4, 1.4]) g.box(a * .7 - .2, 0, b - .25, a * .7 + .2, .42, b + .25, 0x9c5a44); g.reset();
    const e = Math.abs(Math.sin(ry)) > .7 ? [2.1, .9] : [.9, 2.1]; addCol({ x0: x - e[0], z0: z - e[1], x1: x + e[0], z1: z + e[1], top: y + 1.1, y0: -99, f: fit(x, z, true) });
  }
  function junk(x, z) {
    const y = terrain(x, z), g = vc(x, z).at(x, y, z, R() * 6), k = R.int(0, 3);
    if (k === 0) { for (let i = 0; i < 3; i++) g.tube([{ y: i * .24, rx: .42 }, { y: i * .24 + .22, rx: .42 }], 7, 0x232322); }
    else if (k === 1) { g.box(-1, .1, -.4, 1, .5, .4, 0x7c5b52); g.box(-1, .5, -.4, 1, .95, -.15, 0x6c4d46); g.box(-1.2, .1, -.4, -1, .72, .4, 0x6c4d46); g.box(1, .1, -.4, 1.2, .72, .4, 0x6c4d46); }
    else if (k === 2) { g.box(-.34, 0, -.34, .34, 1.5, .34, 0xd0cec4); g.box(-.34, .9, .34, .34, .94, .36, 0x6a6a66); }
    else for (let i = 0; i < 5; i++) { const a = R() * 6, d = R.range(.1, .8); g.box(Math.sin(a) * d - .3, 0, Math.cos(a) * d - .3, Math.sin(a) * d + .3, R.range(.3, .6), Math.cos(a) * d + .3, 0x2a2b2e); }
    g.reset(); box(x - .4, z - .4, x + .4, z + .4, y + .7);
  }
  function fence(x0, z0, x1, z1) {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.1)), ax = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    for (let i = 0; i < n; i++) { if (R.chance(.22)) continue; const x = lerp(x0, x1, (i + .5) / n), z = lerp(z0, z1, (i + .5) / n), y = terrain(x, z), h = R.range(1, 1.5), c = R.pick([0x8a7a66, 0x7a6c5a, 0x968874]); ax ? vbox(x - .5, y, z - .04, x + .5, y + h, z + .04, c) : vbox(x - .04, y, z - .5, x + .04, y + h, z + .5, c); }
  }
  function fillYork(r) {
    const [x0, z0, x1, z1] = r, w = x1 - x0, n = 3, cz = (z0 + z1) / 2;
    for (let k = 0; k < n; k++) for (const s of [2, 0]) {
      const x = x0 + w * (k + .5) / n, z = s ? z0 + 9 : z1 - 9, roll = R();
      if (roll < .16) {   // burned out and pulled down
        const y = terrain(x, z); for (let q = 0; q < 9; q++) { const a = x + R.range(-5, 5), b = z + R.range(-4, 4), e = R.range(.4, 1.3); vbox(a - e, y, b - e * .7, a + e, y + R.range(.2, .7), b + e * .7, R.pick([0x5a4f49, 0x7c6a5e, 0x3a3431, 0x8c5b48])); }
        vbox(x - 3.4, y, z - 1, x - 2.4, y + 5.2, z, 0x8a5a48); box(x - 3.4, z - 1, x - 2.4, z, y + 5.2); wreckage(x + 2, z + (s ? 1 : -1) * 2, R.pick([0, Math.PI / 2])); spots.push([x - 4, z + (s ? 3 : -3)]);
      } else house(x, z, s, true);
      if (R.chance(.6)) junk(x + R.range(5, 8) * R.pick([-1, 1]), z + (s ? 8 : -8)); if (k) fence(x0 + w * k / n, z - 7, x0 + w * k / n, z + 7);
    }
    for (let k = 0; k < 2; k++) if (R.chance(.7)) wreckage(x0 + w * (.25 + k * .5), cz + R.range(-4, 4), R.pick([0, Math.PI / 2])); fence(x0 + 6, cz + 6, x1 - 6, cz + 6);
    if (R.chance(.6)) prop('tree', cz % 2 ? x0 + 4 : x1 - 4, cz, 1, R.range(.7, 1)); parking.push({ x: x0 + w / 3 + 2.2, z: z0 + 5, yaw: 0, p: .5 });
  }

  // Harp City: low dark buildings and a great deal of neon.
  const DUSK = [0x5b4a6b, 0x6b4a58, 0x4a5470, 0x70505a, 0x55495e, 0x7a5a52], TUBE = [0xff3f8e, 0x35d6e8, 0xffb13a, 0xb35cff, 0xff5a4a, 0x5affa0], doors = [];
  const neonUV = i => { const u = i % 4 / 4, v = 1 - ((i >> 2) + 1) / 8; return [u, v, u + .25, v + .125]; }, racyUV = i => [0, 1 - (i + 1) / 8, 1, 1 - i / 8];
  const spanOf = (r, s) => s % 2 ? r[3] - r[1] : r[2] - r[0];
  let tallN = 0, racyN = 0, saucyN = 0;
  function neon(b, sides, n, k) {
    const s = sides[0]; if (s == null) return; const w = Math.min(13, spanOf(b.r, s) * .86), shop = k % 4 === 1;
    if (shop) { const v = Math.min(11, w); vboxOn(b.r, s, v + .3, b.base + 3.8, v / 4 + .2, .12); panel('saucy', s, ...b.r, b.base + 3.9, v, v / 4, signUV(saucyN++ % 16), .3); }
    else { vboxOn(b.r, s, w + .5, b.base + 4.1, w / 4 + .3, .12); panel('neon', s, ...b.r, b.base + 4.25, w, w / 4, neonUV(n), .3); }
    strip(b.r, b.y1 + .3, TUBE[k % 6]);
    if (sides[1] != null) { const q = sides[1], v = Math.min(9, spanOf(b.r, q) * .8); vboxOn(b.r, q, v + .3, b.base + (k % 3 === 2 ? 3.8 : 4.1), v / 4 + .2, .12); k % 3 === 2 ? panel('saucy', q, ...b.r, b.base + 3.9, v, v / 4, signUV(saucyN++ % 16), .3) : panel('neon', q, ...b.r, b.base + 4.2, v, v / 4, neonUV(shop ? n : (n + 11) % 32 === 14 || (n + 11) % 32 === 15 ? 28 : (n + 11) % 32), .3); }
    if (b.y1 - b.base > 7.5 && k % 2 === 0) blade(b, s, k);
    if (k % 5 === 3 && spanOf(b.r, s) > 11) hoarding(b, s);
  }
  // A tall sign sticking out over the pavement, readable from both directions.
  function blade(b, s, k) {
    const h = Math.min(8, b.y1 - b.base - 1), w = h / 4, y = Math.max(b.base + 4.6, b.y1 - h + .8), o = spanOf(b.r, s) / 2 - .8, [cx, cz] = mids(b.r), e = k % 4 ? 1 : -1, i = tallN++ % 8, uv = [i / 8, 0, (i + 1) / 8, 1];
    const a = s === 0 ? b.r[3] + .15 : s === 2 ? b.r[1] - .15 - w : s === 1 ? b.r[2] + .15 : b.r[0] - .15 - w, q = s % 2 ? [a, cz + e * o - .15, a + w, cz + e * o + .15] : [cx + e * o - .15, a, cx + e * o + .15, a + w];
    vbox(q[0], y, q[1], q[2], y + h, q[3], 0x17131c, { bottom: true }); for (const f of s % 2 ? [0, 2] : [1, 3]) panel('tall', f, ...q, y + .05, w - .1, h - .1, uv, .03);
  }
  // A lit billboard on the roof
  function hoarding(b, s) {
    const w = Math.min(15, spanOf(b.r, s) * .9), h = w / 4, y = Math.max(b.y1 + 1.5, b.base + 8.4), [cx, cz] = mids(b.r), a = s === 0 ? b.r[3] - 1 : s === 2 ? b.r[1] + .6 : s === 1 ? b.r[2] - 1 : b.r[0] + .6, q = s % 2 ? [a, cz - w / 2, a + .4, cz + w / 2] : [cx - w / 2, a, cx + w / 2, a + .4], i = racyN++ % 8;
    vbox(q[0], y, q[1], q[2], y + h, q[3], 0x17131c, { bottom: true }); for (const t of [.15, .85]) { const px = s % 2 ? a + .2 : lerp(q[0], q[2], t), pz = s % 2 ? lerp(q[1], q[3], t) : a + .2; vbox(px - .12, b.y1, pz - .12, px + .12, y, pz + .12, 0x3a3540); }
    for (const f of [s, (s + 2) % 4]) panel('racy', f, ...q, y + .1, w - .3, h - .2, racyUV(i), .04);
  }
  function vboxOn(r, s, w, y, h, d) { const [cx, cz] = mids(r), a = w / 2; if (s === 0) vbox(cx - a, y, r[3], cx + a, y + h, r[3] + d, 0x17131c); if (s === 2) vbox(cx - a, y, r[1] - d, cx + a, y + h, r[1], 0x17131c); if (s === 1) vbox(r[2], y, cz - a, r[2] + d, y + h, cz + a, 0x17131c); if (s === 3) vbox(r[0] - d, y, cz - a, r[0], y + h, cz + a, 0x17131c); }
  // The door a customer walks up to: a spot on the pavement and the way to face.
  function doorOf(b, s, kind) { const [cx, cz] = mids(b.r), at = [[cx, b.r[3] + 1.1], [b.r[2] + 1.1, cz], [cx, b.r[1] - 1.1], [b.r[0] - 1.1, cz]][s]; doors.push({ kind, x: at[0], z: at[1], y: terrain(...at), yaw: s * Math.PI / 2 }); const g = gb(cx, cz, 'inside'), k = .06, c = kind === 'slots' ? 0xf1b81f : 0xff3f8e, q = [cx - 1.1, cz - 1.1, cx + 1.1, cz + 1.1]; if (s === 0) q[1] = b.r[3], q[3] = b.r[3] + k; if (s === 2) q[1] = b.r[1] - k, q[3] = b.r[1]; if (s === 1) q[0] = b.r[2], q[2] = b.r[2] + k; if (s === 3) q[0] = b.r[0] - k, q[2] = b.r[0]; g.box(q[0], b.base, q[1], q[2], b.base + 2.7, q[3], c); const e = s % 2 ? [0, .25] : [.25, 0]; g.box(q[0] + e[0] - (s === 3 ? .03 : 0), b.base, q[1] + e[1] - (s === 2 ? .03 : 0), q[2] - e[0] + (s === 1 ? .03 : 0), b.base + 2.45, q[3] - e[1] + (s === 0 ? .03 : 0), 0x120d16); }
  let neonN = 0;
  function fillNeon(r) {
    for (const l of split(r, 28)) {
      const f = facing(l, r); if (R.chance(.14)) { lot(l); continue; }
      const b = raise(l, .8, R.int(1, 4), R.pick(['brick', 'stucco', 'office']), R.pick(DUSK), { shop: R.chance(.6) }), k = neonN++, n = [0, 13, 18, 1, 22, 24, 16, 27, 25, 2, 19, 11, 28, 5, 29, 17, 21, 26, 8, 31, 4, 23, 30, 10, 20, 7, 6, 3, 9, 12][k % 30]; if (!f.length) continue;
      neon(b, f, n, k); if (k % 14 % 3 === 0) doorOf(b, f[0], 'club');
    }
  }
  function motel(r) {
    const [x0, z0, x1, z1] = r, a = { r: [x0 + 2, z0 + 2, x1 - 2, z0 + 11] }, b = { r: [x0 + 2, z0 + 11, x0 + 11, z1 - 6] };
    for (const m of [a, b]) Object.assign(m, building(...m.r, 2, 'stucco', 0xd98a9a, { plain: true })); strip(a.r, a.y1, 0x35d6e8); strip(b.r, b.y1, 0x35d6e8);
    const y = a.base; vbox(x0 + 11, y + 3.4, z0 + 11, x1 - 2, y + 3.6, z0 + 13, 0xe8dcc8, { bottom: true }); vbox(x0 + 11, y + 3.4, z0 + 13, x0 + 13, y + 3.6, z1 - 6, 0xe8dcc8, { bottom: true }); box(x0 + 11, z0 + 11, x1 - 2, z0 + 13, y + 3.6, y + 3.4); box(x0 + 11, z0 + 13, x0 + 13, z1 - 6, y + 3.6, y + 3.4);
    lot([x0 + 14, z0 + 15, x1 - 1, z1 - 1]); const px = x1 - 5, pz = z1 - 3; vbox(px - .25, y, pz - .25, px + .25, y + 9, pz + .25, 0x3a3540); box(px - .25, pz - .25, px + .25, pz + .25, y + 9); for (const s of [0, 2]) panel('neon', s, px - 4, pz - .2, px + 4, pz + .2, y + 6.5, 9, 2.3, neonUV(14)); vbox(px - 4.6, y + 6.4, pz - .15, px + 4.6, y + 8.9, pz + .15, 0x17131c, { bottom: true });
    spots.push([x0 + 20, z0 + 14]);
  }
  function casino(r) {
    const [cx, cz] = mids(r), b = { r: [r[0] + 5, r[1] + 4, r[2] - 5, r[3] - 13] }; Object.assign(b, building(...b.r, 5, 'glass', 0x9a6ab0, {}));
    for (let k = 0; k < 6; k++) strip(b.r, b.base + 4 + k * 3.4, k % 2 ? 0xf1b81f : 0xff3f8e, .22); vboxOn(b.r, 0, 25, b.base + 4, 6.6, .3); panel('neon', 0, ...b.r, b.base + 4.3, 24, 6, neonUV(15), .5); for (const s of [1, 3]) panel('racy', s, ...b.r, b.base + 9, 18, 4.5, racyUV(s === 1 ? 2 : 0), .5);
    vbox(cx - 9, b.base + 3.4, b.r[3], cx + 9, b.base + 3.8, b.r[3] + 6, 0x2a2030, { bottom: true }); box(cx - 9, b.r[3], cx + 9, b.r[3] + 6, b.base + 3.8, b.base + 3.4); for (const a of [-8, 8]) { vbox(cx + a - .3, b.base, b.r[3] + 5.2, cx + a + .3, b.base + 3.4, b.r[3] + 5.8, 0xc9a23f); box(cx + a - .3, b.r[3] + 5.2, cx + a + .3, b.r[3] + 5.8, b.base + 3.4); }
    doorOf(b, 0, 'slots'); for (const a of [-1, 1]) prop('palm', cx + a * 13, r[3] - 5, 0, 1.2); pickupSpots.push(['coffee', cx + 16, r[3] - 3]); parking.push({ x: cx - 6, z: r[3] - 2.4, yaw: Math.PI / 2, type: 'coupe', p: .9 }, { x: cx + 5, z: r[3] - 2.4, yaw: Math.PI / 2, type: 'roadster', p: .9 });
  }
  function harpSquare(r) {   // the harp the city is named after, 24 m of it
    const [cx, cz] = mids(r), y = terrain(cx, cz), g = gb(cx, cz, 'inside').at(cx, y, cz), q = vc(cx, cz).at(cx, y, cz);
    q.tube([{ y: 0, rx: 7 }, { y: .8, rx: 7 }, { y: .8, rx: 5 }, { y: 1.6, rx: 5 }], 10, 0x3a3142); q.reset(); box(cx - 5, cz - 5, cx + 5, cz + 5, y + 1.6); box(cx - 6.4, cz - 3, cx + 6.4, cz + 3, y + .8);
    const P0 = [[-5.5, 1.6], [-5.8, 22]], neck = Array.from({ length: 9 }, (_, k) => { const t = k / 8; return [lerp(-5.8, 6.5, t), 22 - Math.sin(t * Math.PI) * 4.4 - t * 2.4 + t * t * 2.6]; }), body = Array.from({ length: 7 }, (_, k) => { const t = k / 6; return [lerp(6.5, -3.4, t), lerp(neck[8][1], 1.8, t) - Math.sin(t * Math.PI) * 1.4]; });
    const bar = (a, b, w, c) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * w, ny = dx / l * w, z = w * .8; const A = [a[0] + nx, a[1] + ny], B = [a[0] - nx, a[1] - ny], C = [b[0] - nx, b[1] - ny], D = [b[0] + nx, b[1] + ny]; g.quad([...B, z], [...C, z], [...D, z], [...A, z], c); g.quad([...C, -z], [...B, -z], [...A, -z], [...D, -z], c); g.quad([...A, z], [...D, z], [...D, -z], [...A, -z], shade(c, .8)); g.quad([...C, z], [...B, z], [...B, -z], [...C, -z], shade(c, .7)); };
    bar(...P0, .55, 0xffb13a); for (let k = 0; k < 8; k++) bar(neck[k], neck[k + 1], .5, 0xffb13a); for (let k = 0; k < 6; k++) bar(body[k], body[k + 1], .7, 0xff3f8e);
    for (let k = 1; k < 9; k++) { const t = k / 9, i = t * 8, a = Math.floor(i), x = lerp(neck[a][0], neck[a + 1][0], i - a), top = lerp(neck[a][1], neck[a + 1][1], i - a), j = clamp((6.5 - x) / 9.9, 0, 1) * 6, b = Math.min(5, Math.floor(j)); bar([x, lerp(body[b][1], body[b + 1][1], j - b)], [x, top], .07, k % 2 ? 0x35d6e8 : 0xffffff); }
    g.reset(); for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; prop(k % 2 ? 'bench' : 'palm', cx + Math.sin(a) * 21, cz + Math.cos(a) * 21, a + Math.PI); }
    spots.push([cx + 4, cz + 3.6, y + 1.6]); pickupSpots.push(['revolver', cx - 15, cz + 12]);
  }

  // Middel Town: everything is for sale and nothing is from here.
  function fillTour(r) {
    for (const l of split(r, 27)) {
      if (R.chance(.16)) { lot(l); continue; }
      const b = raise(l, 1, R.int(1, 3), 'stucco', R.pick(STUC), { shop: true }); hang(b, facing(l, r), 'sign2', 0, 7, 9);
      if (R.chance(.35)) { const [cx, cz] = mids(l), g = vc(cx, cz).at(cx, b.y1, cz, R() * 6), c = R.pick([0xe2463a, 0xf1b81f, 0xe59ab0]); R.chance(.5) ? g.tube([{ y: 0, rx: .5 }, { y: 2.6, rx: 1.3 }, { y: 2.7, rx: 1.6 }, { y: 4, rx: 1.2 }, { y: 5, rx: .2 }], 8, i => i < 2 ? 0xd8a860 : c) : g.tube([{ y: .4, rx: .4 }, { y: 1.2, rx: 1.5 }, { y: 2.6, rx: 1.8 }, { y: 4, rx: 1.3 }, { y: 4.6, rx: .2 }], 9, c); g.reset(); }   // a giant ice cream, or a giant something
    }
  }
  function hotel(r) {
    const [cx, cz] = mids(r), b = raise([r[0], r[1] + 4, r[2], r[3] - 13], 3, R.int(8, 12), 'stucco', R.pick(STUC), { shop: true }); hang(b, [0, 2], 'sign2', 6, 7, 16, 4.4);
    const y = terrain(cx, r[3] - 6); vbox(cx - 9, y, r[3] - 10, cx + 9, y + .5, r[3] - 2, 0xf4efe2); vbox(cx - 8.4, y + .5, r[3] - 9.4, cx + 8.4, y + .53, r[3] - 2.6, 0x3fa8c4); box(cx - 9, r[3] - 10, cx + 9, r[3] - 2, y + .5); for (const a of [-1, 1]) { prop('umbrella', cx + a * 11, r[3] - 6, 0); prop('palm', cx + a * 14, r[3] - 5, 0, 1.1); }
  }
  function pelican(r) {   // the world's largest, by its own account
    const [cx, cz] = mids(r), y = terrain(cx, cz), g = vc(cx, cz).at(cx, y, cz), w = 0xf6f1e4;
    g.tube([{ y: 0, rx: 9 }, { y: .5, rx: 9 }, { y: .5, rx: 6 }, { y: 1.1, rx: 6 }], 12, 0xc9b89a); box(cx - 5.6, cz - 5.6, cx + 5.6, cz + 5.6, y + 1.1);
    for (const s of [-1, 1]) { g.box(s * 1.7 - .35, 1.1, -.35, s * 1.7 + .35, 5.5, .35, 0xe88a2c); g.box(s * 1.7 - .9, 1.1, -.4, s * 1.7 + .9, 1.4, 2, 0xe88a2c); }
    g.tube([{ y: 5, rx: 1.6, rz: 2.2 }, { y: 7, rx: 3.6, rz: 5 }, { y: 10, rx: 3.9, rz: 5.4, z: -.4 }, { y: 12.4, rx: 2.5, rz: 3.4, z: .4 }, { y: 13.4, rx: 1.3, rz: 1.5, z: 1.8 }, { y: 16.6, rx: 1, rz: 1, z: 2.6 }, { y: 18, rx: 1.5, rz: 1.8, z: 3 }, { y: 19.8, rx: 1.3, rz: 1.6, z: 3 }, { y: 20.6, rx: .4, rz: .5, z: 2.8 }], 10, w);
    for (const s of [-1, 1]) { g.quad([s * 3.9, 11, 3], [s * 4.3, 11, -6], [s * 4.4, 7, -7], [s * 4.1, 7.4, 2.6], 0xd8d2c2); g.quad([s * 4.1, 7.4, 2.6], [s * 4.4, 7, -7], [s * 4.3, 11, -6], [s * 3.9, 11, 3], 0xd8d2c2); g.box(s * 1.38 - .14, 18.8, 3.4, s * 1.38 + .14, 19.3, 3.9, 0x17171a); }
    g.quad([-.8, 18.9, 4.3], [.8, 18.9, 4.3], [.35, 17.7, 11.6], [-.35, 17.7, 11.6], 0xf1a63a); g.quad([-.35, 17.6, 11.6], [.35, 17.6, 11.6], [1, 15.2, 6], [-1, 15.2, 6], 0xe88a2c); for (const s of [-1, 1]) for (const f of [0, 1]) { const q = [[s * .8, 18.9, 4.3], [s * 1, 15.2, 6], [s * .35, 17.6, 11.6]]; f ? g.tri(q[0], q[1], q[2], 0xe88a2c) : g.tri(q[0], q[2], q[1], 0xe88a2c); } g.quad([1, 15.2, 6], [-1, 15.2, 6], [-.8, 18, 4.2], [.8, 18, 4.2], 0xd87a24); g.reset();
    for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; prop(k % 3 ? 'bench' : 'tree', cx + Math.sin(a) * 19, cz + Math.cos(a) * 18, a + Math.PI); }
    vbox(cx - 5, y + 1.1, cz + 6.1, cx + 5, y + 3, cz + 6.4, 0x6d4a34); panel('sign2', 0, cx - 5, cz + 6.1, cx + 5, cz + 6.4, y + 1.25, 8, 1.7, signUV(4), .05); spots.push([cx + 3, cz - 4.6, y + 1.1]);
    for (const [k, a, b, s] of [['dog', -17, 21, 0], ['taco', 14, -21, 2], ['ice', 21, 12, 1], ['ice', -21, -12, 3]]) stalls.push([k, cx + a, cz + b, s]);
  }

  // Lanter
  function towers(r, lo = 8, hi = 24) {
    for (const l of split(r, 36)) {
      if (R.chance(.1)) { lot(l); continue; }
      const st = R.chance(.62) ? 'glass' : 'office', f = R.int(lo, hi), col = R.pick(TOWER), b = raise(l, 1.2, f, st, col, { shop: R.chance(.7), signs: R.chance(.5) ? facing(l, r) : null });
      if (f > 11 && l[2] - l[0] > 18 && l[3] - l[1] > 18) { const q = 5, y2 = b.y1 + R.int(3, 8) * 3.5; walls(st, l[0] + q, l[1] + q, l[2] - q, l[3] - q, b.y1, y2, col); roof(l[0] + q, l[1] + q, l[2] - q, l[3] - q, y2); vbox(b.cx - .15, y2, b.cz - .15, b.cx + .15, y2 + 11, b.cz + .15, 0xc23b2e); }
    }
  }
  function cola(r) {   // head office of Zoom Cola, tallest thing in the state
    const [cx, cz] = mids(r), b = raise([cx - 16, cz - 16, cx + 16, cz + 16], 0, 24, 'glass', 0xe8b0a8, { shop: true }); for (const s of [0, 1, 2, 3]) panel('big', s, ...b.r, b.y1 - 9, 28, 7, bigUV(4), .4); strip(b.r, b.y1 + .5, 0xe2463a, .5);
    const g = vc(cx, cz).at(cx, b.y1, cz); g.tube([{ y: 0, rx: 4 }, { y: 9, rx: 4 }, { y: 11, rx: 1.6 }, { y: 14, rx: 1.4 }, { y: 14.6, rx: 1.7 }, { y: 15.4, rx: 1.7 }], 9, i => i === 0 ? 0xc8322b : i > 3 ? 0xf1b81f : 0x7a2a22); g.reset(); gb(cx, cz, 'inside').box(cx - .3, b.y1 + 15.4, cz - .3, cx + .3, b.y1 + 16, cz + .3, 0xff3a22);
    for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) prop('tree', cx + a * 24, cz + c * 24, 0, 1.1); spots.push([cx + 20, cz - 20]);
  }
  function square(r) {
    const [cx, cz] = mids(r), y = terrain(cx, cz), g = vc(cx, cz).at(cx, y, cz);
    g.tube([{ y: 0, rx: 8 }, { y: .7, rx: 8 }], 12, 0xd9d2c4); g.tube([{ y: .7, rx: 7.2 }, { y: .72, rx: 7.2 }], 12, 0x3d8ea3);
    g.tube([{ y: .7, rx: 1.4 }, { y: 3, rx: .8 }, { y: 3.2, rx: 2.6 }, { y: 3.6, rx: 2.8 }], 8, 0xc9c1b1); g.tube([{ y: 3.6, rx: .6 }, { y: 6.4, rx: .3 }, { y: 7.6, rx: .9 }, { y: 8.6, rx: .1 }], 6, 0xc9a23f); g.reset();
    box(cx - 6.6, cz - 6.6, cx + 6.6, cz + 6.6, y + .72); box(cx - 1.2, cz - 1.2, cx + 1.2, cz + 1.2, y + 8);
    for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; prop(k % 3 ? 'tree' : 'bench', cx + Math.sin(a) * 23, cz + Math.cos(a) * 21, a + Math.PI); }
    spots.push([cx + 5, cz + 3]); pickupSpots.push(['coffee', cx - 16, cz + 14]); stalls.push(['dog', cx - 12, cz + 28, 0], ['taco', cx + 14, cz - 28, 2]); boxes.push(['cola', cx + 26, cz + 26, 0], ['atm', cx + 28, cz + 26, 0], ['atm', cx - 28, cz - 27, 2]);
  }
  function tower(r) {   // unfinished, and not for lack of time
    const [x0, z0, x1, z1] = r, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, g = vc(cx, cz), y = terrain(cx, cz); claim([cx - 11, cz - 9, cx + 11, cz + 9]);
    for (let f = 0; f < 4; f++) {
      for (const a of [-10, 0, 10]) for (const b of [-8, 8]) g.box(cx + a - .4, y + f * 4, cz + b - .4, cx + a + .4, y + f * 4 + 4, cz + b + .4, 0xc7532c);
      g.box(cx - 11, y + f * 4 + 3.6, cz - 9, cx + 11, y + f * 4 + 4, cz + 9, 0xa8a29a, { bottom: true }); box(cx - 11, cz - 9, cx + 11, cz + 9, y + f * 4 + 4, y + f * 4 + 3.6);
    }
    for (const a of [-10, 0, 10]) for (const b of [-8, 8]) box(cx + a - .4, cz + b - .4, cx + a + .4, cz + b + .4, y + 16);
    ramp(cx - 19, cz + 4, 5, 16, 4, 1); ramp(cx + 24, cz - 18, 6, 11, 3.2, 0); ramp(cx - 30, cz - 20, 6, 10, 2.6, 0);
    g.box(cx + 17, y, cz + 14, cx + 18.4, y + 34, cz + 15.4, 0xf1b81f); g.box(cx - 14, y + 33, cz + 14.2, cx + 28, y + 34.2, cz + 15.2, 0xf1b81f, { bottom: true }); box(cx + 17, cz + 14, cx + 18.4, cz + 15.4, y + 34);
    spots.push([cx + 4, cz, y + 16]); spots.push([cx + 2, cz + 2]); pickupSpots.push(['smg', cx - 2, cz - 3]); for (let k = 0; k < 8; k++) prop('cone', cx - 26 + k * 7, z1 - 2, 0);
  }

  // Public buildings
  const clinics = [], stations = [], fuelShops = [], stalls = [], boxes = [];
  function clinic(r) { const [cx] = mids(r), b = building(r[0] + 6, r[1] + 4, r[2] - 6, r[3] - 20, 4, 'office', 0xffffff); panel('big', 0, r[0] + 6, r[1] + 4, r[2] - 6, r[3] - 20, b.base + 4.2, 14, 3, bigUV(1)); lot([r[0] + 2, r[3] - 9, r[2] - 2, r[3] - 1]); clinics.push({ x: cx, z: r[3] - 14, yaw: 0 }); pickupSpots.push(['coffee', cx - 10, r[3] - 15]); }
  function police(r) { const [cx] = mids(r), b = building(r[0] + 6, r[1] + 20, r[2] - 6, r[3] - 4, 3, 'office', 0xb9cbe0); panel('big', 2, r[0] + 6, r[1] + 20, r[2] - 6, r[3] - 4, b.base + 4.2, 14, 3, bigUV(0)); stations.push({ x: cx, z: r[1] + 14, yaw: Math.PI }); for (let k = 0; k < 5; k++) parking.push({ x: r[0] + 6 + k * 4, z: r[1] + 5, yaw: Math.PI, type: 'cop', p: .7 }); pickupSpots.push(['pistol', r[2] - 3, r[3] - 3]); }
  function hall(r) {
    const [cx, cz] = mids(r), b = raise([r[0] + 8, r[1] + 6, r[2] - 8, r[3] - 22], 0, 2, 'office', 0xe4dcc8), y = b.base; panel('big', 0, ...b.r, y + 7.6, 12, 2.6, bigUV(6), 3.2);
    for (let k = 0; k < 6; k++) { const x = cx - 10 + k * 4; vbox(x - .4, y, b.r[3] + 2, x + .4, y + 7, b.r[3] + 2.8, 0xf4efe2); box(x - .4, b.r[3] + 2, x + .4, b.r[3] + 2.8, y + 7); } vbox(cx - 11.5, y + 7, b.r[3], cx + 11.5, y + 7.7, b.r[3] + 3.1, 0xd8ccb4, { bottom: true });
    const g = vc(cx, cz).at(b.cx, b.y1, b.cz); g.box(-3, 0, -3, 3, 6, 3, 0xe4dcc8); g.tube([{ y: 6, rx: 3.6 }, { y: 7.6, rx: 3 }, { y: 9.4, rx: .3 }], 8, 0x6f7f78); g.reset(); for (const a of [-15, -8, 8, 15]) prop('tree', cx + a, r[3] - 8, 0, .9); for (const a of [-4, 4]) prop('bench', cx + a, r[3] - 5, 0); spots.push([cx + 14, r[1] + 3]);
  }
  function fillDock(r) {
    const [x0, z0, x1, z1] = r, half = (x0 + x1) / 2;
    if (R.chance(.5)) {
      building(x0 + 3, z0 + 3, half - 4, z1 - 3, R.int(2, 3), 'ware', R.pick([0xd0b190, 0x9fb5b0, 0xb87c5a, 0xe0dccf]));
      for (let z = z0 + 6; z < z1 - 14; z += 8) for (const x of [half + 4, half + 18]) if (R.chance(.7)) { container(x, z, true, 0, R.pick(BOXCOL)); if (R.chance(.4)) container(x, z, true, 1, R.pick(BOXCOL)); }
      ramp(half + 11, z1 - 9, 4, 9, 2.6, 2); spots.push([half - 1, z0 + 10]);
    } else {
      const b = { r: [x0 + 3, z0 + 3, x1 - 3, z0 + 28] }; Object.assign(b, building(...b.r, 2, 'ware', R.pick([0xd0b190, 0x9fb5b0, 0xb87c5a]))); hang(b, [2], 'sign2', 12, 15, 9); building(x0 + 3, z1 - 24, half - 2, z1 - 3, 3, 'ware', R.pick([0xe0dccf, 0xc9a27a]));
      lot([half + 2, z1 - 24, x1 - 2, z1 - 2]); spots.push([half + 6, z0 + 33]);
    }
  }
  function garage(r, col) { const [x0, z0, x1, z1] = r; spray(x0 + 12, z1 - 8, 0); building(x0 + 24, z0 + 2, x1 - 2, z1 - 14, 2, 'ware', col); building(x0 + 2, z0 + 2, x0 + 20, z0 + 24, 2, 'ware', 0x9fb5b0); }
  function guns(r) {   // surplus stand, counter facing the road, in front of a yard nobody asks about
    const x = r[0] + 24, z = r[1] + .8, Y = terrain(x, z), f = claim([x - 3.7, z - .1, x + 3.7, z + 2.7], 2);
    vbox(x - 3.6, Y, z, x + 3.6, Y + .92, z + .7, 0x6d7a4c); vbox(x - 3.7, Y + .92, z - .08, x + 3.7, Y + 1, z + .76, 0x8a6a45); vbox(x - 3.6, Y, z + 2.5, x + 3.6, Y + 2.6, z + 2.62, 0xb9b08c);
    for (const s of [-1, 1]) for (const k of [-.45, 2.45]) vbox(x + s * 3.55 - .06, Y, z + k - .06, x + s * 3.55 + .06, Y + 2.6, z + k + .06, 0x4a3a2a);
    for (let k = 0; k < 8; k++) vbox(x - 3.8 + k * .95, Y + 2.6, z - .7, x - 3.8 + (k + 1) * .95, Y + 2.7, z + 2.8, k % 2 ? 0xe9ddc4 : 0x6d7a4c, { bottom: true });
    vbox(x - 3.2, Y, z + 1.5, x - 2.1, Y + .7, z + 2.3, 0x5a4a30); vbox(x + 2.2, Y, z + 1.6, x + 3.3, Y + .5, z + 2.3, 0x4d5a38); box(x - 3.7, z - .05, x + 3.7, z + .75, Y + 1); box(x - 3.7, z + 2.4, x + 3.7, z + 2.7, Y + 2.7); places.guns = { x, z, y: Y, at: (a, b) => out(f, x + a, z + b), yaw: f.turn + Math.PI };
    building(r[0] + 3, r[1] + 24, r[2] - 3, r[3] - 3, 2, 'ware', 0x8f8574); for (const [a, b] of [[8, 14], [40, 9], [52, 14]]) container(r[0] + a, r[1] + b, true); spots.push([r[0] + 46, r[1] + 19]);
  }
  function park(cells, trees, pond) {
    const x0 = xs[cells[0]] + 14, x1 = xs[cells[2] + 1] - 14, z0 = zs[cells[1]] + 14, z1 = zs[cells[3] + 1] - 14, bx = pond ? x0 + 8 : (x0 + x1) / 2, bz = pond ? z0 + 9 : (z0 + z1) / 2;
    for (let k = 0; k < trees; k++) { const x = R.range(x0, x1), z = R.range(z0, z1), p = pond ? Math.hypot((x - pond.x) / pond.rx, (z - pond.z) / pond.rz) : 9; if (p > 1.2 && Math.hypot(x - bx, z - bz) > 8) prop(R.chance(.75) ? 'tree' : 'pine', x, z, R() * 6, R.range(.8, 1.5)); }
    const y = terrain(bx, bz), g = vc(bx, bz).at(bx, y, bz);   // bandstand
    g.tube([{ y: 0, rx: 5 }, { y: .6, rx: 5 }], 8, 0xdcd4c2); for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; g.box(Math.sin(a) * 4.3 - .12, .6, Math.cos(a) * 4.3 - .12, Math.sin(a) * 4.3 + .12, 3.6, Math.cos(a) * 4.3 + .12, 0xf6f1e4); }
    g.tube([{ y: 3.6, rx: 5.2 }, { y: 5.6, rx: .3 }], 8, 0x2f6f5e); g.reset(); box(bx - 3.6, bz - 3.6, bx + 3.6, bz + 3.6, y + .6); spots.push([bx, bz, y + .6], [x1 - 6, z1 - 6]); pickupSpots.push(['coffee', x1 - 4, z0 + 6]);
    for (let k = 0; k < 6; k++) { const a = k / 6 * TAU, x = pond ? pond.x + Math.sin(a) * (pond.rx + 5) : bx + Math.sin(a) * 9, z = pond ? pond.z + Math.cos(a) * (pond.rz + 5) : bz + Math.cos(a) * 9; prop('bench', x, z, a + Math.PI); }
  }

  // A corner of town nobody got round to: trees, and a bench facing the traffic.
  function green(r) { for (let k = 0; k < 22; k++) prop(R.chance(.7) ? 'tree' : 'pine', R.range(r[0], r[2]), R.range(r[1], r[3]), R() * 6, R.range(.8, 1.5)); const [x, z] = mids(r); prop('bench', x, z, R() * 6); spots.push([x + 3, z + 2]); }
  const FILL = { '-': green, rise: fillRise, mid: fillMid, york: fillYork, neon: fillNeon, motel, casino, harp: harpSquare, tour: fillTour, hotel, pelican, down: towers, old: fillOld, cola, square, works: tower, dock: fillDock, guns, clinic, police, hall, fuel, spray: r => garage(r, R.pick([0xc9a27a, 0xb87c5a, 0x9fb5b0])) };
  for (let i = 0; i < NX - 1; i++) for (let j = 0; j < NZ - 1; j++) { const f = FILL[zoneOf(i, j)]; if (f) f([xs[i] + 11, zs[j] + 11, xs[i + 1] - 11, zs[j + 1] - 11], i, j); }
  park([2, 1, 3, 1], 34); park([4, 10, 4, 11], 40, PONDS[0]);

  // ---------- walk-in shops, carts, machines ----------
  const stores = [], carts = [], vending = [], atms = [];
  const S = makeRng(4242), PACKS = [0xe2463a, 0xf1b81f, 0x2f8f5b, 0x2b62a8, 0xf4efe2, 0xe07a2c, 0x7a4a9a, 0x49b3c9, 0xd85a8a];
  // Boxes lit from inside: shaded by face, since that material ignores the sun.
  function lit(x, z) {
    const g = gb(x, z, 'indoor'), k = (c, f) => shade(c, f);
    return (x0, y0, z0, x1, y1, z1, c) => {
      g.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], k(c, .9)); g.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], k(c, .84));
      g.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], k(c, .76)); g.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], k(c, .8));
      g.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], c); g.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], k(c, .72));
    };
  }
  // Something with a front: local +z faces `side` (0 +z, 1 +x, 2 -z, 3 -x), local +x is its left.
  function fitted(cx, cz, side, Y) {
    const c = [1, 0, -1, 0][side], s = [0, 1, 0, -1][side], at = (x, z) => [cx + x * c + z * s, cz - x * s + z * c], I = lit(cx, cz);
    const span = (f, x0, y0, z0, x1, y1, z1, ...o) => { const [a, b] = at(x0, z0), [d, e] = at(x1, z1); f(Math.min(a, d), Y + y0, Math.min(b, e), Math.max(a, d), Y + y1, Math.max(b, e), ...o); };
    return { at, yaw: side * Math.PI / 2, y: Y, I: (...a) => span(I, ...a), B: (...a) => span((x0, y0, z0, x1, y1, z1, col, o) => gb(cx, cz, 'vc').box(x0, y0, z0, x1, y1, z1, col, { bottom: true, ...o }), ...a),
      C: (x0, z0, x1, z1, top, y0 = -9) => span((a, b, d, e, f, g) => box(a, d, e, g, f, b), x0, y0, z0, x1, top, z1), glass: (x0, y0, z0, x1, y1) => { const [a, b] = at(x0, z0), [d, e] = at(x1, z0), g = gb(cx, cz, 'window'); g.quad([a, Y + y0, b], [d, Y + y0, e], [d, Y + y1, e], [a, Y + y1, b], 0xffffff); g.quad([d, Y + y0, e], [a, Y + y0, b], [a, Y + y1, b], [d, Y + y1, e], 0xffffff); } };
  }
  const SW = 6.5, SD = 4.5, SH = 3.3;   // half width, half depth, ceiling
  function store(cx, cz, side, kind) {
    const turn = side % 2, hw = turn ? SD : SW, hd = turn ? SW : SD, [lo, hi] = hRange(cx - hw, cz - hd, cx + hw, cz + hd), seat = claim([cx - hw, cz - hd, cx + hw, cz + hd], side), f = fitted(cx, cz, side, hi + .06), { B, I, C, glass, at } = f, mart = kind === 'mart';
    const wall = mart ? 0xe9e2cf : 0xcfd6d8, band = mart ? 0x1f7f86 : 0xc8322b, trim = mart ? 0xf08a2c : 0xf4efe2, inner = mart ? 0xf1eee4 : 0xf2dfbd;
    B(-SW, lo - hi - 1, -SD, SW, 0, SD, 0x8c857b); C(-SW, -SD, SW, SD, 0);
    // Shell: back, sides, front with a wide open doorway, roof.
    for (const [x0, z0, x1, z1] of [[-SW, -SD, SW, -SD + .25], [-SW, -SD, -SW + .25, SD], [SW - .25, -SD, SW, SD]]) { B(x0, 0, z0, x1, 4.3, z1, wall); C(x0, z0, x1, z1, 4.3); }
    for (const s of [-1, 1]) { const a = s * 1.25, b = s * SW, x0 = Math.min(a, b), x1 = Math.max(a, b); B(x0, 0, SD - .25, x1, .7, SD, band); C(x0, SD - .25, x1, SD, 4.3); glass(x0, .7, SD - .12, x1, 2.6); for (let k = 0; k <= 3; k++) { const x = lerp(a, b, k / 3); B(x - .06, .7, SD - .2, x + .06, 2.6, SD - .02, 0xf4efe2); } }
    B(-SW, 2.6, SD - .25, SW, 4.3, SD, band); B(-SW - .05, 2.55, SD - .3, SW + .05, 2.72, SD + .9, trim); B(-SW, 4.3, -SD, SW, 4.45, SD, 0x8f8a84); C(-SW, -SD, SW, SD, 4.45, SH); for (const [x0, z0, x1, z1] of [[-SW, -SD, SW, -SD + .2], [-SW, SD - .2, SW, SD], [-SW, -SD, -SW + .2, SD], [SW - .2, -SD, SW, SD]]) B(x0, 4.45, z0, x1, 4.8, z1, band);
    B(-4, 4.45, -2, -2.4, 5.4, -.4, 0xa9adad);
    // Lit lining, tiled floor, ceiling panels.
    const e = SW - .27, q = SD - .27; I(-e, 0, -q, e, SH, -q + .02, inner); I(-e, 0, -q, -e + .02, SH, q, inner); I(e - .02, 0, -q, e, SH, q, inner); I(-e, 2.6, q - .02, e, SH, q, inner); I(-e, SH, -q, e, SH + .02, q, 0xe6e2d8);
    for (const x of [-4, 0, 4]) for (const z of [-2, 2]) I(x - .9, SH - .05, z - .25, x + .9, SH, z + .25, 0xffffff);
    for (let a = 0; a < 12; a++) for (let b = 0; b < 8; b++) { const dx = e / 6, dz = q / 4, x = -e + a * dx, z = -q + b * dz; I(x, 0, z, x + dx, .012, z + dz, (a + b) % 2 ? (mart ? 0xd9d6cc : 0xefe9dc) : (mart ? 0xc3cfcd : 0x3a3633)); }
    const s = { x: cx, z: cz, y: f.y, side, kind, at, f: seat, yaw: f.yaw, seats: [], browse: [] };
    if (mart) {
      I(-6.2, 0, -q, 2.3, 2.3, -3.6, 0x3c4a50);   // fridges
      for (let d = 0; d < 7; d++) { const x = -6.1 + d * 1.2; I(x, .15, -3.62, x + 1.08, 2.15, -3.585, 0x1c2a30); for (let r = 0; r < 4; r++) { const c = S.pick(PACKS), c2 = S.pick(PACKS); for (let k = 0; k < 5; k++) I(x + .07 + k * .2, .22 + r * .48, -3.6, x + .21 + k * .2, .5 + r * .48, -3.56, k < 3 ? c : c2); } I(x + .5, .15, -3.57, x + .56, 2.15, -3.53, 0xd5dcdd); }
      C(-6.2, -q, 2.3, -3.55, 2.3); I(-6.2, 2.3, -q, 2.3, 2.75, -3.7, 0x2b62a8);
      for (const z of [-1.5, .9]) {   // shelves
        I(-5.2, 0, z - .4, 1.3, .16, z + .4, 0x7d8a8c); I(-5.2, .16, z - .04, 1.3, 1.4, z + .04, 0xd5dcdd); C(-5.2, z - .4, 1.3, z + .4, 1.4);
        for (let r = 0; r < 3; r++) { const y = .18 + r * .42; if (r) I(-5.2, y - .04, z - .36, 1.3, y, z + .36, 0xb9c2c3); for (const d of [-1, 1]) for (let x = -5.1; x < 1.1;) { const w = S.range(.16, .34), n = S.int(1, 3), c = S.pick(PACKS), h = S.range(.2, .34); for (let k = 0; k < n && x < 1.1; k++, x += w + .03) I(x, y, z + d * .2 - .12, x + w, y + h, z + d * .2 + .12, c); } }
      }
      I(3.5, 0, -2.3, 4.2, 1, 2.6, 0x1f7f86); I(3.42, 1, -2.38, 4.28, 1.06, 2.68, 0xf4efe2); C(3.42, -2.38, 4.28, 2.68, 1.06);   // counter and till
      I(3.65, 1.06, 1, 4.1, 1.3, 1.5, 0x2b2b2b); I(3.95, 1.3, 1.02, 4.05, 1.55, 1.48, 0x2b2b2b); I(3.6, 1.06, -1.4, 4, 1.34, -.9, 0xf1b81f); I(3.6, 1.06, -.7, 3.85, 1.22, -.2, 0xe2463a);
      I(6, 0, -2.6, e, 2.2, 3, 0x7d8a8c); for (let r = 0; r < 4; r++) for (let z = -2.5; z < 2.8; z += .32) I(5.9, .3 + r * .5, z, 6.05, .62 + r * .5, z + .26, S.pick(PACKS)); C(5.9, -2.6, e, 3, 2.2);
      I(-6.2, 0, 3.4, -4.3, .92, q, 0x1f7f86); C(-6.2, 3.4, -4.3, q, .92); I(-5.9, .92, 3.6, -5.2, 1.6, 4.1, 0x2b2b2b); I(-5.75, 1.05, 3.55, -5.35, 1.35, 3.62, 0xf08a2c); for (let k = 0; k < 3; k++) I(-5 + k * .2, .92, 3.6, -4.87 + k * .2, 1.2, 3.75, 0xf4efe2);
      s.clerk = [5, 1]; s.deals = [['cola', -2, -2.9], ['snack', -2, 1.8], ['coffee', -5.2, 2.7], ['scratch', 2.9, -1.2], ['till', 2.9, 1.3]]; s.browse = [[-3.4, -2.8, Math.PI], [-.4, -.35, 0], [-4, 2.1, Math.PI], [2.5, .4, Math.PI / 2]];
    } else {
      I(-5, 0, -2.3, 5, 1, -1.7, 0xc8322b); I(-5.1, 1, -2.4, 5.1, 1.07, -1.55, 0xf4efe2); C(-5.1, -2.4, 5.1, -1.55, 1.07); for (let x = -5; x < 5; x += .5) I(x, .1, -1.72, x + .06, .95, -1.68, 0xe6ebec);
      for (let x = -4; x <= 3; x += 1.4) { I(x - .05, 0, -.95, x + .05, .6, -.85, 0xb9c2c3); I(x - .2, .6, -1.1, x + .2, .72, -.7, 0xc8322b); }
      I(-5.6, 0, -q, 5.6, 1, -3.7, 0xb9c2c3); C(-5.6, -q, 5.6, -3.7, 1); I(-3.4, 1, -4.15, -1.4, 1.35, -3.8, 0x2b2b2b); I(.6, 1, -4.1, 1.2, 1.6, -3.8, 0x3a3633); I(1.6, 1, -4.1, 2.8, 1.3, -3.85, 0xe0a33a);
      for (let k = 0; k < 4; k++) { I(-4.6 + k * 2.4, 2.05, -q + .02, -2.6 + k * 2.4, 2.95, -q + .06, 0x26322e); for (let r = 0; r < 4; r++) I(-4.45 + k * 2.4, 2.2 + r * .18, -q + .06, -4.45 + k * 2.4 + S.range(.7, 1.6), 2.26 + r * .18, -q + .075, 0xf2dfbd); }
      I(3.9, 1.07, -2.2, 4.4, 1.34, -1.8, 0x2b2b2b); I(-4.4, 1.07, -2.1, -3.8, 1.4, -1.8, 0xe0a33a);
      for (const x of [-5.2, -2.9, 2.9, 5.2]) { for (const d of [-1, 1]) { I(x - .62, 0, 3 + d * .95 - .26, x + .62, .44, 3 + d * .95 + .26, 0xc8322b); I(x - .62, .44, 3 + d * 1.2 - .06, x + .62, 1.05, 3 + d * 1.2 + .06, 0xa8281f); s.seats.push([x, 3 + d * .93, d > 0 ? Math.PI : 0]); } I(x - .55, .7, 2.6, x + .55, .76, 3.4, 0xf4efe2); I(x - .06, 0, 2.94, x + .06, .7, 3.06, 0xb9c2c3); I(x - .1, .76, 3.05, x, .92, 3.15, 0xe2463a); C(x - .62, 1.72, x + .62, q, 1.05); }
      s.clerk = [0, -3]; s.deals = [['burger', -.4, -.9], ['pie', -3.6, -.9], ['coffee', 2, -.9], ['till', 4.4, -.9]];
    }
    footprints.push([cx - hw, cz - hd, cx + hw, cz + hd]); stores.push(s);
    { const i = cellIdx(xs, cx), j = cellIdx(zs, cz), a = side === 0 ? [i, j + 1] : side === 1 ? [i + 1, j] : [i, j], b = turn ? [a[0], a[1] + 1] : [a[0] + 1, a[1]]; s.kerb = { x: turn ? xs[a[0]] : cx, z: turn ? cz : zs[a[1]], a, b }; if (side === 0 && zs[j + 1] - cz > 40) s.kerb = { x: xs[i + 1], z: cz + SD + 5, a: [i + 1, j], b: [i + 1, j + 1] }; }   // where a car pulls up outside
    machine('cola', ...at(-5.3, SD + .55), side, f.y - .06); machine('atm', ...at(5.3, SD + .5), side, f.y - .06); return s;
  }
  function machine(kind, x, z, side, y = terrain(x, z)) {
    claim([x - .5, z - .5, x + .5, z + .5], side); const f = fitted(x, z, side, y), { B, I, C } = f; C(-.5, -.4, .5, .4, 2);
    if (kind === 'atm') { B(-.45, 0, -.4, .45, 2, .3, 0x2b4a6b); B(-.45, .8, .3, .45, 1, .5, 0x8d979b); B(-.45, 1.75, .3, .45, 2, .42, 0xf1b81f); atms.push({ x, z, y, yaw: f.yaw, at: f.at }); return; }
    B(-.5, 0, -.4, .5, 2, .36, 0xb8281e); I(-.42, .5, .36, .18, 1.85, .38, 0x18323c); for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) I(-.38 + k * .14, .56 + r * .32, .38, -.28 + k * .14, .78 + r * .32, .41, S.pick(PACKS)); I(.24, 1.1, .36, .42, 1.7, .4, 0xffe9a8); I(-.42, .16, .36, .18, .38, .38, 0x141414); vending.push({ x, z, y, yaw: f.yaw, at: f.at });
  }
  function cart(kind, x, z, side, y = terrain(x, z)) {
    claim([x - 1, z - 1, x + 1, z + 1], side); const f = fitted(x, z, side, y), { B, C } = f, c = { dog: [0xc8322b, 0xf1b81f], taco: [0x2f8f5b, 0xf08a2c], ice: [0xf4c6d2, 0xf4efe2] }[kind];
    B(-.95, .35, -.45, .95, 1.05, .45, c[0]); B(-1.02, 1.05, -.52, 1.02, 1.12, .52, 0xd5dcdd); B(-.7, 1.12, -.3, .1, 1.3, .2, 0xb9c2c3); B(.35, 1.12, -.2, .5, 1.42, -.05, 0xe2463a); B(.6, 1.12, -.2, .75, 1.42, -.05, 0xf1b81f); for (const s of [-1, 1]) B(s * .7 - .2, -.1, -.5, s * .7 + .2, .36, .5, 0x26221f);
    B(-.04, 1.1, -.42, .04, 2.5, -.34, 0xe6ebec); const [px, pz] = f.at(0, -.1), g = vc(px, pz).at(px, y + 2.3, pz, .39); g.tube([{ y: 0, rx: 1.45 }, { y: .5, rx: .1 }], 8, (i, a) => Math.round(a / (TAU / 8)) % 2 ? c[1] : c[0]); g.reset(); C(-1, -.5, 1, .5, 1.15); carts.push({ kind, x, z, y, yaw: f.yaw, at: f.at });
  }
  {   // Shops go on car parks that touch a street: a set number for each town, well spread, plus the filling stations.
    const cand = []; for (const l of lots) {
      const i = cellIdx(xs, (l[0] + l[2]) / 2), j = cellIdx(zs, (l[1] + l[3]) / 2), w = l[2] - l[0], d = l[3] - l[1], gap = [zs[j + 1] - 11 - l[3], xs[i + 1] - 11 - l[2], l[1] - zs[j] - 11, l[0] - xs[i] - 11];
      const side = [0, 1, 2, 3].filter(s => gap[s] < 3 && (s % 2 ? d : w) >= 14.4 && (s % 2 ? w : d) >= 14).sort((a, b) => gap[a] - gap[b])[0]; if (side == null) continue;
      const cx = side === 1 ? l[0] + SD + .6 : side === 3 ? l[2] - SD - .6 : (l[0] + l[2]) / 2, cz = side === 0 ? l[1] + SD + .6 : side === 2 ? l[3] - SD - .6 : (l[1] + l[3]) / 2, a = side % 2 ? SD : SW, b = side % 2 ? SW : SD, [lo, hi] = hRange(cx - a, cz - b, cx + a, cz + b); if (hi - lo < .4) cand.push({ l, side, x: cx, z: cz, t: owner(i, j) });
    }
    const got = fuelShops.map(([x, z]) => ({ x, z, side: 0, l: null })), QUOTA = { lanter: 4, step: 2, harp: 2, middel: 2, black: 2, york: 0 };
    for (const t of TOWNS) { const list = cand.filter(c => c.t === t), first = got.length; while (got.length - first < QUOTA[t.id] && list.length) { let best = null, bd = -1; for (const c of list) { const d = Math.min(...got.map(g => Math.hypot(g.x - c.x, g.z - c.z))); if (d > bd) { bd = d; best = c; } } if (bd < 45) break; list.splice(list.indexOf(best), 1); got.push(best); } }
    got.forEach((g, k) => { const s = store(g.x, g.z, g.side, k % 3 === 1 ? 'diner' : 'mart'); s.l = g.l; });
    for (const l of lots) { const s = stores.find(s => s.l === l); paintLot(l, s ? (x, z) => { const c = [1, 0, -1, 0][s.side], n = [0, 1, 0, -1][s.side], dx = x - s.x, dz = z - s.z, a = dx * c - dz * n, b = dx * n + dz * c, wide = s.side % 2 ? 2.6 : 1.6, deep = s.side % 2 ? 1.6 : 2.6; return b > SD + 2.6 + deep ? Math.abs(a) > 1.8 + wide : Math.abs(a) > SW + 1 + wide; } : undefined); }
    const zb = zs[8] + 12; stalls.push(['ice', xs[8] + 40, zb, 2], ['dog', xs[10] + 26, zb, 2], ['ice', xs[9] + 25.4, zb + 72, 3, .75], ['dog', MT.x - 9, MT.z + 5, 1], ['taco', xs[14] - 14, zs[2] + 12.4, 2]);
    boxes.push(['cola', xs[9] + 13.8, zb + 48, 1, .75], ['atm', xs[9] - 14, zb - .6, 2], ['cola', xs[9] - 15.4, zb - .6, 2], ['cola', -700, 898.6, 2], ['atm', -698.6, 898.6, 2], ['atm', -640, 898.6, 2], ['cola', QUAY - 4, 494, 0]);
    for (const s of stalls) cart(...s); for (const b of boxes) machine(...b);
  }
  const storeAt = (X, Z) => { for (const s of stores) { const [x, z] = into(s.f, X, Z), t = s.side % 2, dx = Math.abs(x - s.f.x), dz = Math.abs(z - s.f.z); if (dx < (t ? SD : SW) && dz < (t ? SW : SD)) return s; } return null; };
  // Walking between inside and outside goes through the door.
  function viaDoor(x, z, tx, tz) {
    const A = storeAt(x, z), B = storeAt(tx, tz); if (A === B) return [tx, tz]; const s = A || B, c = [1, 0, -1, 0][s.side], n = [0, 1, 0, -1][s.side], [px, pz] = into(s.f, x, z), dx = px - s.f.x, dz = pz - s.f.z, a = dx * c - dz * n, b = dx * n + dz * c;
    if (A) return Math.abs(a) > .7 && b < SD - .5 ? s.at(0, SD - 1.6) : s.at(0, SD + 2); if (b < SD + .3 && Math.abs(a) > 1.1) return s.at((a < 0 ? -1 : 1) * (SW + 1), b < SD - .5 ? SD + 1 : SD + 1.5); return Math.abs(a) > .7 ? s.at(0, clamp(b, SD + .5, SD + 1.6)) : s.at(0, SD - 2);
  }

  // Container yard: two merged blocks, a maze of boxes with a way up.
  {
    const x0 = xs[14] + 12, x1 = xs[15] - 12, z0 = zs[11] + 12, z1 = zs[13] - 12;
    for (let x = x0 + 5; x < x1 - 3; x += 11.5) for (let z = z0 + 4; z < z1 - 4; z += 6.6) { if (Math.abs(z - (z0 + z1) / 2) < 9 || R.chance(.2)) continue; const lv = R.int(1, 3); for (let k = 0; k < lv; k++) container(x, z, false, k); }
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2; ramp(mx - 6, mz, 5.5, 12, 3, 1); ramp(mx + 22, mz + 2, 5.5, 12, 3, 3);
    spots.push([mx, mz - 12], [x0 + 1, z1 - 4]); pickupSpots.push(['rifle', x1 - 2, mz + 6]);
  }

  // Lake Middel: a beach, a pier and a wheel, two hours from the sea.
  const pierX = xs[9] + 20, wheel = { x: pierX, z: 0 };
  {
    const zb = zs[8], y = .75, w = 7, z0 = zb + 34, L = 122;
    for (let x = xs[7]; x < xs[11]; x += R.range(8, 14)) if (Math.abs(x - pierX) > 11) prop('palm', x, zb + R.range(13, 19), R() * 6, R.range(.85, 1.25));
    for (let k = 0; k < 30; k++) { const a = R.range(-2.6, -.5), x = LAKE.x + Math.cos(a) * LAKE.rx * 1.08, z = LAKE.z + Math.sin(a) * LAKE.rz * 1.07; if (Math.abs(x - pierX) > 12 && z > zb + 22 && props.umbrella?.every(u => Math.hypot(u.x - x, u.z - z) > 6) !== false) prop('umbrella', x, z, R() * 6); }
    for (let k = 0; k < 10; k++) {
      const a = z0 + k * L / 10, b = a + L / 10;
      gb(pierX, a, 'wood').quad([pierX - w, y, b], [pierX + w, y, b], [pierX + w, y, a], [pierX - w, y, a], 0xffffff, [0, 0, 4, 4]);
      for (const s of [-1, 1]) {
        vbox(pierX + s * w - .1, y - .5, a, pierX + s * w + .1, y, b, 0x6d5138); vbox(pierX + s * w - .08, y + .9, a, pierX + s * w + .08, y + 1.02, b, 0xf1ece0);
        vbox(pierX + s * w - .1, y - 6, a, pierX + s * w + .1, y + 1, a + .2, 0x7b5c40); if (k % 2) prop('lamp', pierX + s * (w - .4), a, s < 0 ? Math.PI / 2 : -Math.PI / 2);
      }
    }
    props.lamp.forEach(p => { if (p.z > z0 && p.z < z0 + L && Math.abs(p.x - pierX) < 8) p.y = y; });
    box(pierX - w, z0, pierX + w, z0 + L, y);
    const ez = z0 + L; vbox(pierX - 13, y - 6, ez, pierX + 13, y, ez + 22, 0x9a7a56); box(pierX - 13, ez, pierX + 13, ez + 22, y); wheel.z = ez + 13;
    vbox(pierX - 6.5, y, wheel.z - .4, pierX - 5.7, y + 1, wheel.z + .4, 0x444444); building(pierX - 12, ez + 1, pierX - 6, ez + 5, 0, 'stucco', 0xf0b894, { shop: true, plain: true });
    spots.push([pierX + 10, ez + 19, y]); pickupSpots.push(['coffee', pierX + 9, ez + 3, y], ['shotgun', pierX - 3, ez + 19, y], ['pistol', xs[8] + 14, zb + 17]);
  }

  // ---------- Lanter International ----------
  // An airliner, nose towards +z.
  function airliner(g, body, tail) {
    const st = [[-17, 3.3, 4.7, .25], [-13, 2.3, 5, 1.4], [-8, 1.7, 5.1, 1.9], [10, 1.7, 5.1, 1.9], [13.6, 1.9, 4.7, 1.6], [16, 2.3, 3.9, .9], [17, 2.7, 3.3, .3]]; g.loft(st.map(([z, a, b, w]) => [z, a, b, w * .75, w]), body);
    for (const s of [-1, 1]) {
      const top = [[s * 1.7, 2.5, 4], [s * 15.5, 3.3, -4.4], [s * 15.5, 3.3, -6.4], [s * 1.7, 2.5, -2.6]], t2 = [[s * .8, 4.4, -13], [s * 5.6, 4.8, -16], [s * 5.6, 4.8, -17.4], [s * .8, 4.4, -16]];
      for (const q of [top, t2]) { const f = s > 0 ? q : [...q].reverse(), u = [...f].reverse().map(p => [p[0], p[1] - .3, p[2]]); g.quad(...f, 0xd8dcdc); g.quad(...u, 0x9aa2a4); g.quad(...(s > 0 ? [u[3], u[2], f[1], f[0]] : [u[1], u[0], f[3], f[2]]), 0xb8c0c0); }
      g.box(s * 5.6 - .8, 1, .6, s * 5.6 + .8, 2.5, 4, tail, { bottom: true }); g.box(s * 5.6 - .6, 1.15, 4, s * 5.6 + .6, 2.35, 4.05, 0x20242a);
      g.box(s * 1.93 - .02, 3.7, -8, s * 1.93 + .02, 4.15, 10, 0x33444e); g.box(s * 1.4 - .25, 0, -1.2, s * 1.4 + .25, 1.8, -.4, 0x2a2c30);
    }
    g.quad([-.2, 5, -12.5], [-.2, 5, -16.8], [-.2, 10, -18.2], [-.2, 10, -16], tail); g.quad([.2, 5, -16.8], [.2, 5, -12.5], [.2, 10, -16], [.2, 10, -18.2], tail); g.quad([-.2, 5, -12.5], [-.2, 10, -16], [.2, 10, -16], [.2, 5, -12.5], shade(tail, 1.2)); g.quad([.2, 5, -16.8], [.2, 10, -18.2], [-.2, 10, -18.2], [-.2, 5, -16.8], shade(tail, .7)); g.quad([-.2, 10, -16], [-.2, 10, -18.2], [.2, 10, -18.2], [.2, 10, -16], tail);
    g.box(-1.1, 3.9, 13.7, 1.1, 4.5, 14.6, 0x26343c); g.box(-.2, 0, 11.6, .2, 1.9, 12.2, 0x2a2c30);
  }
  const RUNWAY = { x0: -995, x1: -405, z: 1028 };
  {
    const y = .02, p = (x0, z0, x1, z1, c = 0xf1ece0) => { for (let x = x0; x < x1 - .01; x += 30) { const e = Math.min(x1, x + 30); vc((x + e) / 2, (z0 + z1) / 2).quad([x, y + .03, z1], [e, y + .03, z1], [e, y + .03, z0], [x, y + .03, z0], c); } };
    for (let x = -940; x < -460; x += 24) p(x, 1027.4, x + 13, 1028.6); for (const s of [-1, 1]) { p(-990, 1028 + s * 16.6 - .3, -410, 1028 + s * 16.6 + .3); for (let k = 0; k < 6; k++) for (const e of [-988, -430]) p(e, 1028 + s * (2.4 + k * 2.2) - .7, e + 18, 1028 + s * (2.4 + k * 2.2) + .7); }
    for (let x = -990; x <= -410; x += 29) for (const s of [-1, 1]) { const z = 1028 + s * 19.5; gb(x, z, 'inside').box(x - .15, y, z - .15, x + .15, y + .4, z + .15, k3(x)); } function k3(x) { return x < -960 || x > -440 ? 0x3cf08a : 0xffe9a0; }
    p(-960, 984, -440, 984.4, 0xf1b81f);
    // Terminal, glass on both sides, with a wave of a roof
    const T = { r: [-820, 902, -560, 924] }; Object.assign(T, building(...T.r, 2, 'glass', 0xe6eef0, { plain: true })); vbox(-824, T.y1, 897, -556, T.y1 + .8, 929, 0xf4efe2, { bottom: true }); for (let k = 0; k < 5; k++) { const x = -800 + k * 55; vbox(x - 9, T.y1 + .8, 903, x + 9, T.y1 + 2.6, 923, 0xd5dcdd); }
    vboxOn([-820, 902, -560, 924], 2, 44, T.y1 - 2.4, 6, .5); panel('big', 2, -820, 902, -560, 924, T.y1 - 2.1, 42, 5.4, bigUV(5), .6);
    for (let k = 0; k < 8; k++) prop('lamp', -950 + k * 72, 899.6, Math.PI); for (let k = 0; k < 10; k++) parking.push({ x: -800 + k * 24, z: 886, yaw: Math.PI / 2, type: k % 3 ? 'taxi' : 'van', p: .55 });
    // Piers out to the aircraft
    [[-760, 0xf4f1e6, 0xc8322b], [-690, 0xe9eef0, 0x1f7f86], [-620, 0xf1dfc0, 0x5b3a8a], [-890, 0xe9eef0, 0x2f5d3a]].forEach(([x, b, t], k) => {
      const z = k === 3 ? 960 : 953, g = vc(x, z).at(x, y, z, k === 3 ? Math.PI / 2 : Math.PI); airliner(g, b, t); g.reset(); k === 3 ? (box(x - 17, z - 1.9, x + 17, z + 1.9, 5, 1.5), box(x - 6, z - 15, x + 4, z + 15, 3.3, 2.2)) : (box(x - 1.9, z - 17, x + 1.9, z + 17, 5, 1.5), box(x - 15, z - 4, x + 15, z + 6, 3.3, 2.2));
      if (k < 3) { vbox(x - 6.2, 2.4, 924, x - 3.4, 5.4, 941, 0xb8c0c4, { bottom: true }); vbox(x - 5.2, 0, 936, x - 4.4, 2.4, 936.8, 0x5a6066); vbox(x - 3.4, 2.6, 938.5, x - 1.7, 5.2, 941, 0x8d979b, { bottom: true }); }
    });
    // Tower, hangars and the windsock
    const g = vc(-520, 940).at(-520, y, 940); g.tube([{ y: 0, rx: 3.4 }, { y: 24, rx: 2.6 }], 8, 0xd8d2c4, false); g.tube([{ y: 24, rx: 3 }, { y: 25.4, rx: 5.4 }], 8, 0x8d8a86); g.tube([{ y: 25.4, rx: 5 }, { y: 29, rx: 6 }], 8, 0x3f6676, false); g.tube([{ y: 29, rx: 6.2 }, { y: 30, rx: 5.6 }], 8, 0xf4efe2); g.box(-.15, 30, -.15, .15, 38, .15, 0xc8322b); g.reset(); box(-523, 937, -517, 943, 30);
    building(-990, 908, -940, 950, 3, 'ware', 0xc7d2cf); building(-480, 904, -430, 944, 3, 'ware', 0xb9cbe0); ramp(-700, 1062, 8, 14, 3.4, 1); ramp(-560, 1062, 8, 14, 3.4, 3);
    spots.push([-520, 947], [-985, 1060], [-880, 960, 5]); pickupSpots.push(['smg', -436, 950], ['coffee', -690, 899]);
  }

  // ---------- Blackwash ----------
  const decks = [];   // walkways and rafts: places to stand on the water
  {
    const Y = -.35, plank = (x0, z0, x1, z1) => { gb((x0 + x1) / 2, (z0 + z1) / 2, 'wood').box(x0, Y - .22, z0, x1, Y, z1, 0xd8c8b0, { uv: 3 }); box(x0, z0, x1, z1, Y, -2.4); const a = x1 - x0 > z1 - z0; for (let s = 2; s < (a ? x1 - x0 : z1 - z0); s += 7) for (const e of [0, 1]) { const x = a ? x0 + s : e ? x1 : x0, z = a ? (e ? z1 : z0) : z0 + s; vbox(x - .12, -5.8, z - .12, x + .12, Y + .55, z + .12, 0x5a4636); } };
    const rafts = [], TIN = [0x8c5b48, 0x6f7f86, 0x9a8a5a, 0x7a6a72, 0x5f7a6a], WOODS = [0xa98a68, 0x8a9a94, 0xb0684a, 0x6d8a9a, 0xc0a060, 0x7a7088];
    plank(QUAY - 1, 499, 1118, 502.4); plank(QUAY - 1, 585, 1096, 588.4); plank(QUAY - 1, 541, 968, 544); for (const x of [964, 1022, 1080]) plank(x, 502.4, x + 3, 585);
    // Homes, each on its own raft, tied up either side of the walkways
    const raft = (x, z, side) => {
      const w = 5, y = Y, g = vc(x, z), c = R.pick(WOODS), t = R.pick(TIN); gb(x, z, 'wood').box(x - w, y - .5, z - w, x + w, y, z + w, 0xb8a488, { uv: 4 }); box(x - w, z - w, x + w, z + w, y, -2.6); for (const a of [-1, 1]) for (const b of [-3.4, 0, 3.4]) g.box(x + a * 3.6 - .55, y - 1.3, z + b - .7, x + a * 3.6 + .55, y - .45, z + b + .7, 0x2f6f86);
      const [dx, dz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][side], cx = x - dx * 1.3, cz = z - dz * 1.3, a = dx ? 2.7 : 3.9, b = dx ? 3.9 : 2.7, h = R.range(2.5, 3), lit = R.chance(.75); g.box(cx - a, y, cz - b, cx + a, y + h, cz + b, c); box(cx - a, cz - b, cx + a, cz + b, y + h + .3);
      if (R.chance(.3)) { g.box(cx - a * .5, y + h, cz - b * .5, cx + a * .5, y + h + 2.2, cz + b * .5, shade(c, .85)); g.box(cx - a * .6, y + h + 2.2, cz - b * .6, cx + a * .6, y + h + 2.35, cz + b * .6, t, { bottom: true }); box(cx - a * .5, cz - b * .5, cx + a * .5, cz + b * .5, y + h + 2.3); }
      g.box(cx - a - .5, y + h, cz - b - .5, cx + a + .5, y + h + .14, cz + b + .5, t, { bottom: true });
      const I = gb(x, z, 'inside'), fx = cx + dx * a, fz = cz + dz * b, pane = (s, w2, y0, y1, col) => { const px = fx + (dx ? dx * .03 : s), pz = fz + (dx ? s : dz * .03), e = dx ? [.04, w2] : [w2, .04]; I.box(px - e[0], y + y0, pz - e[1], px + e[0], y + y1, pz + e[1], col); };
      pane(-1.6, .55, 1.1, 1.9, lit ? 0xffd98a : 0x2a2c30); pane(1.7, .45, 1.1, 1.9, lit ? 0xffc26a : 0x2a2c30); pane(0, .5, 0, 2, 0x3a2a22); I.box(fx + dx * .5 - .13, y + 2.05, fz + dz * .5 - .13, fx + dx * .5 + .13, y + 2.35, fz + dz * .5 + .13, R.pick([0xffb13a, 0xff5a4a, 0x5affa0]));
      if (R.chance(.6)) { const k = R.pick([-1, 1]) * 4.1, bx = x + (dx ? dx * 3.6 : k), bz = z + (dx ? k : dz * 3.6), q = vc(bx, bz).at(bx, y, bz); q.tube([{ y: 0, rx: .4 }, { y: .95, rx: .4 }], 7, R.pick([0x2f6f86, 0xb8432f, 0x4d7a48])); q.reset(); }
      rafts.push({ x: x + dx * 3.4, z: z + dz * 3.4, y, yaw: side * Math.PI / 2 }); footprints.push([x - w, z - w, x + w, z + w]);
    };
    for (let x = 936; x < 1112; x += 11.6) { if (R.chance(.88)) raft(x, 494, 0); if ([964, 1022, 1080].every(k => Math.abs(k + 1.5 - x) > 7) && R.chance(.8)) raft(x, 507.4, 2); if (x < 1090 && [964, 1022, 1080].every(k => Math.abs(k + 1.5 - x) > 7) && R.chance(.8)) raft(x, 580, 0); if (x < 1090 && R.chance(.88)) raft(x, 593.4, 2); }
    for (const x of [1022, 1080]) for (const z of [525, 537, 549, 561]) { if (R.chance(.8)) raft(x - 5, z, 1); if (R.chance(.8)) raft(x + 8, z, 3); }
    for (const [x, z, r] of [[1000, 520, .3], [1050, 566, 1.8], [980, 566, 1.4], [1104, 520, .1], [946, 560, 1.5]]) { const g = vc(x, z).at(x, SEA - .3, z, r); g.loft([[-3, .2, 1, .8], [1.6, 0, .95, 1], [3.6, .4, 1.25, .15]], R.pick([0xf1ece0, 0x8a4a2f, 0x2f6f86]), 0x5a4636); g.box(-.7, .9, -2.2, .7, 1.9, -.6, 0xe9ddc4); g.reset(); }
    decks.push(...rafts); spots.push([1112, 500.6, Y], [1024, 545, Y]); pickupSpots.push(['shotgun', 1092, 586.6, Y], ['launcher', 966, 543, Y]);
    // Quay: cranes and boxes
    for (const z of [628, 690, 752]) {
      const x = QUAY - 12, y = terrain(x, z), g = vc(x, z), c = 0x2f7f94;
      for (const a of [-5, 5]) for (const b of [-6, 6]) { g.box(x + a - .5, y, z + b - .5, x + a + .5, y + 18, z + b + .5, c); box(x + a - .5, z + b - .5, x + a + .5, z + b + .5, y + 18); }
      g.box(x - 8, y + 18, z - 1.2, x + 30, y + 20, z + 1.2, c, { bottom: true }); g.box(x - 6, y + 17, z - 6.5, x + 6, y + 18, z + 6.5, c, { bottom: true }); g.box(x - 2, y + 20, z - 2, x + 2, y + 23, z + 2, 0xf4efe2);
    }
    for (let k = 0; k < 14; k++) { const z = R.range(QZ0 + 8, QZ1 - 8); if ([500, 543, 587].every(q => Math.abs(z - q) > 6)) container(QUAY - R.range(9, 24), z, R.chance(.5)); } spots.push([QUAY - 6, 640]);
    // The lighthouse out on the head
    const lx = LH.x, lz = LH.z, ly = terrain(lx, lz), q = vc(lx, lz).at(lx, ly - 1.5, lz); q.tube([{ y: 0, rx: 9 }, { y: 2.6, rx: 7.5 }], 7, 0x82786b);
    for (let k = 0; k < 5; k++) q.tube([{ y: 2.6 + k * 4, rx: 3.4 - k * .28 }, { y: 6.6 + k * 4, rx: 3.12 - k * .28 }], 8, k % 2 ? 0xc8322b : 0xf6f1e4, false);
    q.tube([{ y: 22.6, rx: 2.8 }, { y: 23, rx: 2.8 }], 8, 0x3a3a3a); q.tube([{ y: 23, rx: 1.5 }, { y: 25.2, rx: 1.5 }], 6, 0xffe9a8); q.tube([{ y: 25.2, rx: 2 }, { y: 26.8, rx: .1 }], 8, 0xc8322b); q.reset();
    box(lx - 6, lz - 6, lx + 6, lz + 6, ly + 1.1); box(lx - 2.4, lz - 2.4, lx + 2.4, lz + 2.4, ly + 24); places.lighthouse = { x: lx, z: lz, y: ly + 22.6 }; spots.push([lx - 4.5, lz + 4, ly + 1.1]);
  }

  // ---------- open country ----------
  {
    const Q = makeRng(909), wild = (x, z) => townDist(x, z) > 9 && pathDist(x, z) > 12 && !inHarbour(x, z) && lakeAt(x, z) > 1.05;
    const homes = [], clear = (x, z, d) => homes.every(h => Math.hypot(h[0] - x, h[1] - z) > d), level = (x, z, m) => { const [lo, hi] = hRange(x - m, z - m, x + m, z + m); return hi - lo; };
    // Farms: barn, silo, house and a few fields in stripes
    for (const [fx, fz] of [[430, 0], [500, -400], [-250, 40], [-160, 380], [440, 640], [-560, 320], [-900, -40], [-330, -480]]) {
      let best = null; for (let k = 0; k < 200; k++) { const x = fx + Q.range(-70, 70), z = fz + Q.range(-60, 60), d = level(x, z, 20); if (wild(x, z) && townDist(x, z) > 30 && pathDist(x, z, 90) > 34 && terrain(x, z) > .5 && clear(x, z, 60) && (!best || d < best[2])) best = [x, z, d]; } if (!best || best[2] > 9) continue; const [x, z] = best; homes.push([x, z]);
      const [lo, hi] = hRange(x - 7, z - 10, x + 7, z + 10), g = vc(x, z); claim([x - 7, z - 10, x + 7, z + 10], null); vbox(x - 7, lo - 1, z - 10, x + 7, hi, z + 10, 0x8c857b); g.box(x - 7, hi, z - 10, x + 7, hi + 5, z + 10, 0xa8362a); for (const s of [-1, 1]) g.quad([x + s * 7.6, hi + 4.7, z + s * 10.6], [x + s * 7.6, hi + 4.7, z - s * 10.6], [x, hi + 9, z - s * 10.6], [x, hi + 9, z + s * 10.6], 0x5a5450); g.tri([x - 7, hi + 5, z + 10], [x + 7, hi + 5, z + 10], [x, hi + 8.8, z + 10], 0xa8362a); g.tri([x + 7, hi + 5, z - 10], [x - 7, hi + 5, z - 10], [x, hi + 8.8, z - 10], 0xa8362a);
      g.box(x - 2.2, hi, z + 10, x + 2.2, hi + 4, z + 10.1, 0xf1ece0); g.box(x - 1.9, hi, z + 10.1, x + 1.9, hi + 3.7, z + 10.15, 0x5a2a20); box(x - 7, z - 10, x + 7, z + 10, hi + 7); footprints.push([x - 7, z - 10, x + 7, z + 10]);
      const sx = x + 12, sy = terrain(sx, z), s = vc(sx, z).at(sx, sy - .5, z); s.tube([{ y: 0, rx: 2.6 }, { y: 12, rx: 2.6 }, { y: 14, rx: .3 }], 9, i => i ? 0x8d979b : 0xc7d2cf); s.reset(); box(sx - 2.2, z - 2.2, sx + 2.2, z + 2.2, sy + 12);
      if (level(x - 24, z, 6) < 3) house(x - 24, z, 0); const c = Q.pick([0xd8b04a, 0x8fa84a, 0xb89a4a]); for (let r = 0; r < 12; r++) for (let k = 0; k < 7; k++) { const a = x - 30 + k * 9, b = z + 20 + r * 2.6; if (!wild(a, b) || !wild(a + 8, b) || terrain(a, b) < .4) continue; const y0 = terrain(a, b), y1 = terrain(a + 8.6, b); vc(a, b).quad([a, y0 + .75, b + .6], [a + 8.6, y1 + .75, b + .6], [a + 8.6, y1 + .85, b - .6], [a, y0 + .85, b - .6], c); vc(a, b).quad([a, y0 - .1, b + .8], [a + 8.6, y1 - .1, b + .8], [a + 8.6, y1 + .75, b + .6], [a, y0 + .75, b + .6], shade(c, .72)); vc(a, b).quad([a + 8.6, y1 - .1, b - .8], [a, y0 - .1, b - .8], [a, y0 + .85, b - .6], [a + 8.6, y1 + .85, b - .6], shade(c, .72)); }
      for (let k = 0; k < 3; k++) { const a = x + Q.range(11, 24), b = z + Q.range(8, 20), y = terrain(a, b); vbox(a - .9, y, b - .6, a + .9, y + 1.1, b + .6, 0xd8b04a); box(a - .9, b - .6, a + .9, b + .6, y + 1.1); } spots.push([x + 9.5, z - 8]); homes.push([x, z + 34]);
    }
    // Cottages strung out along Route 9 and the highways
    for (let k = 0; k < 1500 && homes.length < 84; k++) {
      const p = Q.pick([...routes, ...routes, ...beds]), s = Q.range(30, p.len - 30), o = Q.pick([-1, 1]) * Q.range(20, 38), [x, z, yaw] = p.at(s, o), y = terrain(x, z);
      if (y < .3 || y > 30 || townDist(x, z) < 26 || pathDist(x, z) < 17 || lakeAt(x, z) < 1.25 || !clear(x, z, 30) || groundAt(x, z) !== 'grass' || level(x, z, 6) > 3.2) continue;
      const fx = Math.cos(yaw) * Math.sign(o), fz = -Math.sin(yaw) * Math.sign(o); house(x, z, Math.abs(fz) > Math.abs(fx) ? fz > 0 ? 0 : 2 : fx > 0 ? 1 : 3); homes.push([x, z]);
      const c = p.at(s + 7, Math.sign(o) * (p.w + 3.2)); if (Q.chance(.5)) parking.push({ x: c[0], z: c[1], yaw: c[2] + (o < 0 ? Math.PI : 0), p: .8 });
    }
    for (let k = 0, n = 0; k < 9000 && n < 1150; k++) {
      const x = Q.range(X0, X1), z = Q.range(Z0, Z1), t = groundAt(x, z), h = terrain(x, z); if (h < .3 || h > 74 || (t !== 'grass' && t !== 'sand') || !wild(x, z) || !clear(x, z, 11)) continue;
      const wood = Math.sin(x / 71 + 1) + Math.sin(z / 63 + x / 150) + Q.range(-.9, .9);
      if (t === 'grass' && wood > -.2) { prop(z < -380 || h > 16 ? (Q.chance(.8) ? 'pine' : 'tree') : Q.chance(.8) ? 'tree' : 'pine', x, z, Q() * 6, Q.range(.9, 1.9)); n++; }
      else if (t === 'sand' && Q.chance(.25)) { prop('palm', x, z, Q() * 6, Q.range(.85, 1.3)); n++; }
    }
    const boulder = (x, z, s, y = terrain(x, z)) => { const g = vc(x, z).at(x, y - s * .4, z, Q() * 6, Q.range(-.2, .2), Q.range(-.2, .2)), c = Q.pick([0x82786b, 0x91867a, 0x746a60]); g.tube([{ y: 0, rx: s, rz: s * .8 }, { y: s * .7, rx: s * .85, rz: s * .75 }, { y: s * 1.25, rx: s * .35, rz: s * .4 }], 6, i => i ? shade(c, 1.12) : c); g.reset(); box(x - s * .7, z - s * .6, x + s * .7, z + s * .6, y + s * .72); };
    for (let k = 0, n = 0; k < 5000 && n < 130; k++) { const x = Q.range(X0, X1), z = Q.range(Z0, Z1), t = groundAt(x, z); if ((t === 'rock' || (t === 'grass' && Q.chance(.1))) && terrain(x, z) > -1 && wild(x, z) && clear(x, z, 12)) { boulder(x, z, Q.range(.7, 2.8)); n++; } }
    for (let k = 0; k < 13; k++) { const a = k < 10 ? -2.5 + k * .19 : [.62, .7, .74][k - 10], e = [Math.cos(a), Math.sin(a)], r = coastR(e[0] * 900, e[1] * 900) + Q.range(4, 26), x = e[0] * r, z = e[1] * r, s = Q.range(3, 8), y = terrain(x, z), c = 0x7d7266; if (inHarbour(x, z)) continue; const g = vc(x, z).at(x, y, z); g.tube([{ y: 0, rx: s * 1.1 }, { y: 6 + s, rx: s * .8 }, { y: 7 + s * 1.7, rx: s * .45 }], 7, i => i ? shade(c, 1.15) : c); g.reset(); box(x - s * .7, z - s * .7, x + s * .7, z + s * .7, y + 6 + s); }
    for (let k = 0, n = 0; k < 900 && n < 46; k++) { const x = Q.range(-80, 620), z = Q.range(660, 940); if (groundAt(x, z) === 'sand' && terrain(x, z) > -.5 && inland(x, z) < 46 && props.umbrella.every(u => Math.hypot(u.x - x, u.z - z) > 7)) { prop('umbrella', x, z, Q() * 6); n++; } }
    // Summit: cairn, flag, bench and a ramp that nobody has ever approved
    const sy = terrain(MT.x, MT.z); boulder(MT.x - 5, MT.z - 4, 1.5); vbox(MT.x - 5.1, sy, MT.z - 4.1, MT.x - 4.9, sy + 6, MT.z - 3.9, 0xe9ddc4); vbox(MT.x - 4.9, sy + 4.9, MT.z - 4.03, MT.x - 3.1, sy + 5.9, MT.z - 3.97, 0xc8322b, { bottom: true });
    prop('bench', MT.x + 3, MT.z - 5, .6); ramp(MT.x + 9, MT.z + 7, 5, 9, 2.8, 1); places.summit = { x: MT.x, z: MT.z };
    {   // Radio mast on Peat Hill
      const x = -290, z = 215, y = terrain(x, z), g = vc(x, z); for (let k = 0; k < 10; k++) { const a = 2.1 - k * .2, b = a - .2, Y = y - .5 + k * 4; for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) g.box(sx * a - .14 + x, Y, sz * a - .14 + z, sx * a + .14 + x, Y + 4, sz * a + .14 + z, k % 2 ? 0xf0ede4 : 0xc8322b); g.box(x - b, Y + 3.8, z - b, x + b, Y + 4, z + b, 0xb7b2a8); }
      gb(x, z, 'inside').box(x - .3, y + 39.5, z - .3, x + .3, y + 40.2, z + .3, 0xff3a22); box(x - 2, z - 2, x + 2, z + 2, y + 38); spots.push([x + 6, z + 5]);
    }
    // A freighter alongside, with a gangway
    const hx = QUAY + 12.5, hz = 700, g = vc(hx, hz), L = 41, B = 9.5, hull = 0x2d4a5e, D = 4.2;
    g.box(hx - B, -5, hz - L, hx + B, D, hz + L - 12, hull, { top: 0x8a4a3a }); g.box(hx - B - .05, -5, hz - L - .05, hx + B + .05, SEA + 1.1, hz + L - 12, 0x9a3a2c, { noTop: true });
    for (const [y0, y1, e, c] of [[-5, D, 0, hull], [-5, SEA + 1.1, .05, 0x9a3a2c]]) { const q = (y1 + 5) / (D + 5), n = hz + L + 2 + q * 4 + e, m = y1 + (e ? 0 : 1), a = hz + L - 12; g.quad([hx, y0, hz + L + 2 + e], [hx + B + e, y0, a], [hx + B + e, y1, a], [hx, m, n], c); g.quad([hx - B - e, y0, a], [hx, y0, hz + L + 2 + e], [hx, m, n], [hx - B - e, y1, a], c); }
    g.tri([hx - B, D, hz + L - 12], [hx, D + 1, hz + L + 6], [hx + B, D, hz + L - 12], 0x8a4a3a);
    g.box(hx - 7, D, hz - L + 2, hx + 7, D + 9, hz - L + 12, 0xf1ece0); g.box(hx - 8.5, D + 9, hz - L + 3, hx + 8.5, D + 11.6, hz - L + 10, 0xf1ece0, { bottom: true }); g.box(hx - 7.6, D + 9.8, hz - L + 9.9, hx + 7.6, D + 11, hz - L + 10.1, 0x2b3d47); g.box(hx - 1.6, D + 11.6, hz - L + 4, hx + 1.6, D + 16, hz - L + 7, 0xc8322b);
    box(hx - B, hz - L, hx + B, hz + L - 10, D); box(hx - 7, hz - L + 2, hx + 7, hz - L + 12, D + 9);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) { const x = hx - 3.4 + c * 6.8, z = hz - 20 + r * 11, hgt = Q.int(1, 2); for (let l = 0; l < hgt; l++) gb(x, z, 'corr').box(x - 2.4, D + l * 2.6, z - 4, x + 2.4, D + l * 2.6 + 2.6, z + 4, Q.pick(BOXCOL), { uv: 2 }); box(x - 2.4, z - 4, x + 2.4, z + 4, D + hgt * 2.6, D - .1); }
    const gz0 = hz + 24, qy = terrain(QUAY - 9, gz0); addCol({ x0: QUAY - 9, x1: hx - B, z0: gz0 - 1.3, z1: gz0 + 1.3, top: D, y0: -99, ramp: [1, 1, qy, D - qy] });
    g.quad([QUAY - 9, qy + .02, gz0 + 1.3], [hx - B, D, gz0 + 1.3], [hx - B, D, gz0 - 1.3], [QUAY - 9, qy + .02, gz0 - 1.3], 0xb9a98c); for (const o of [-1.3, 1.3]) g.quad([QUAY - 9, qy + .9, gz0 + o], [hx - B, D + .9, gz0 + o], [hx - B, D + 1, gz0 + o], [QUAY - 9, qy + 1, gz0 + o], 0xf1b81f), g.quad([hx - B, D + .9, gz0 + o], [QUAY - 9, qy + .9, gz0 + o], [QUAY - 9, qy + 1, gz0 + o], [hx - B, D + 1, gz0 + o], 0xf1b81f);
    spots.push([hx, hz + 26, D], [MT.x + 1, MT.z + 2], [1205, 170], [-1130, -200], [250, 905]);
    for (const p of routes) for (let s = 40; s < p.len - 30; s += 58) { const o = Math.floor(s / 58) % 2 ? 1 : -1, [x, z, yaw] = p.at(s, o * 8.2); prop('lamp', x, z, yaw - o * Math.PI / 2 + Math.PI); }
  }

  // ---------- highway furniture ----------
  // A sign on two posts, facing `s`.
  function board(mat, x, z, s, uv, w = 9, h = 3, lift = 2.6) {
    const y = terrain(x, z), a = s % 2 ? .12 : w / 2, b = s % 2 ? w / 2 : .12; vbox(x - a, y + lift, z - b, x + a, y + lift + h, z + b, 0x5a554e, { bottom: true });
    for (const k of [-.7, .7]) { const px = x + (s % 2 ? 0 : k * a), pz = z + (s % 2 ? k * b : 0); vbox(px - .12, y - 1, pz - .12, px + .12, y + lift, pz + .12, 0x5a554e); addCol({ x0: px - .2, x1: px + .2, z0: pz - .2, z1: pz + .2, top: y + lift, y0: y - 2 }); }
    panel(mat, s, x - a, z - b, x + a, z + b, y + lift + .1, w - .3, h - .2, uv, .04);
  }
  const rowUV = i => [0, 1 - (i + 1) / 12, 1, 1 - i / 12];
  HIGHWAYS.forEach((h, n) => {
    const p0 = h.v ? zs[h.a] : xs[h.a], p1 = h.v ? zs[h.b] : xs[h.b], c = h.v ? xs[h.n] : zs[h.n];
    const put = (along, right, side, uv, mat = 'boards', ...o) => board(mat, h.v ? c + right : along, h.v ? along : c + right, side, uv, ...o);
    // dir: which way you are driving. Signs stand on the right of the lane and face you.
    for (const e of [0, 1]) {
      const near = e ? p1 : p0, out = e ? -1 : 1, here = e ? h.B : h.A, there = e ? h.A || h.fromB : h.B || h.fromA; if (!here) continue;
      const inSide = h.v ? (out > 0 ? 0 : 2) : (out > 0 ? 1 : 3), R1 = d => h.v ? -d * 11 : d * 11;   // right of someone driving in direction d
      put(near + out * 46, R1(-out), inSide, rowUV(TOWNS.findIndex(t => t.id === here)), 'boards', 11, 3.6, 2.4);
      if (there) put(near + out * 34, R1(out), (inSide + 2) % 4, rowUV(6 + TOWNS.findIndex(t => t.id === there)), 'boards', 8, 2.6, 3);
    }
    for (let s = p0 + 40, k = 0; s < p1 - 30; s += 24, k++) for (const o of [-9.6, 9.6]) { const x = h.v ? c + o : s, z = h.v ? s : c + o; if (NEARNODE(x, z)) continue; const y = terrain(x, z); vbox(x - .07, y - .4, z - .07, x + .07, y + .9, z + .07, 0xf1ece0); vbox(x - .08, y + .62, z - .08, x + .08, y + .76, z + .08, 0xc8322b); }
    const mid = (p0 + p1) / 2 + 20, side = h.v ? 2 : 3, q = n % 2 ? 1 : -1; if (p1 - p0 > 200) { const x = h.v ? c + q * 21 : mid, z = h.v ? mid : c + q * 21, y = terrain(x, z), a = side % 2 ? .3 : 7, b = side % 2 ? 7 : .3; for (const s of [side, (side + 2) % 4]) h.A === 'harp' || h.B === 'harp' || h.fromB === 'harp' ? panel('racy', s, x - a, z - b, x + a, z + b, y + 5.4, 13.4, 3.8, racyUV([6, 1, 3, 4][(n + s) % 4]), .05) : panel('ad', s, x - a, z - b, x + a, z + b, y + 5.4, 13.4, 3.8, adUV((n + s) % 4), .05); vbox(x - a, y + 5, z - b, x + a, y + 9.6, z + b, 0x4a4540, { bottom: true }); vbox(x - .3, y - 1, z - .3, x + .3, y + 5, z + .3, 0x4a4540); box(x - a, z - b, x + a, z + b, y + 9.6, y + 5); box(x - .4, z - .4, x + .4, z + .4, y + 5); }
  });
  function NEARNODE(x, z) { return xs.some((v, i) => Math.abs(v - x) < 16 && zs.some((q, j) => Math.abs(q - z) < 16 && nodeDegree(i, j) > 2)); }

  // ---------- street furniture and kerbside parking ----------
  function streetSide(px, pz, dx, dz, len, side, zone) {   // walk one side of one street
    const nx = -dz * side, nz = dx * side, ry = Math.atan2(-nx, -nz);
    for (let s = 20, n = 0; s < len - 16; s += 13, n++) {
      const x = px + dx * s + nx * 7.7, z = pz + dz * s + nz * 7.7;
      if (n % 2 === (side > 0 ? 0 : 1)) { if (zone !== 'york' || R.chance(.45)) prop('lamp', x, z, ry); }
      else {
        const q = R();
        if (/tour|hotel|neon|casino|motel|pelican/.test(zone) && q < .5) prop('palm', x, z, q * 9, R.range(.8, 1.1));
        else if (!/dock|guns|yard|york|works/.test(zone) && q < .45) prop('tree', x, z, q * 9, R.range(.65, .9));
        else if (q < .6) prop('hydrant', x, z, ry);
        else if (q < .78) prop('bin', x, z, ry);
        else if (q < .88) prop('mailbox', x, z, ry);
      }
      if (s > 24 && s < len - 24 && R.chance(.42)) parking.push({ x: px + dx * (s + 5) + nx * 5.75, z: pz + dz * (s + 5) + nz * 5.75, yaw: Math.atan2(dx, dz) + (side < 0 ? Math.PI : 0), p: .5 });
    }
  }
  const zoneNear = (x, z) => zoneOf(cellIdx(xs, x), cellIdx(zs, z));
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ - 1; j++) if (V[i][j] && !HWV[i][j]) for (const s of [1, -1]) streetSide(xs[i], zs[j], 0, 1, zs[j + 1] - zs[j], s, zoneNear(xs[i] - s * 14, zs[j] + 30));
  for (let i = 0; i < NX - 1; i++) for (let j = 0; j < NZ; j++) if (H[i][j] && !HWH[i][j]) for (const s of [1, -1]) streetSide(xs[i], zs[j], 1, 0, xs[i + 1] - xs[i], s, zoneNear(xs[i] + 30, zs[j] + s * 14));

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
  // Next corner on the shortest way to (bi, bj). Worked out once for each destination, then remembered.
  const ways = new Map();
  function nextStep(ai, aj, bi, bj) {
    if (ai === bi && aj === bj) return null; const K = (i, j) => i * 64 + j, goal = K(bi, bj); let way = ways.get(goal);
    if (!way) {
      way = new Map(); const dist = new Map([[goal, 0]]), todo = new Set([goal]);
      while (todo.size) { let k = -1, b = 1e9; for (const t of todo) if (dist.get(t) < b) { b = dist.get(t); k = t; } todo.delete(k); const i = k >> 6, j = k & 63; for (const d of exits(i, j)) { const a = i + dirs[d][0], c = j + dirs[d][1], q = K(a, c), l = b + Math.abs(xs[a] - xs[i]) + Math.abs(zs[c] - zs[j]) + 12; if (l < (dist.get(q) ?? 1e9)) { dist.set(q, l); way.set(q, [i, j]); todo.add(q); } } }
      ways.set(goal, way);
    }
    return way.get(K(ai, aj)) || null;
  }
  function nearestNode(x, z) {
    let best = null, bd = 1e9;
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) if (nodeDegree(i, j)) { const d = dist2(x, z, ...NODES[i][j]); if (d < bd) { bd = d; best = [i, j]; } }
    return best;
  }
  const hasSignal = (i, j) => nodeDegree(i, j) >= 3;

  // Every stretch of street as [node i, node j, direction, middle x, middle z, length, highway], for finding ones nearby.
  const isHwy = (i, j, d) => !!(d === 0 ? HWV[i][j] : d === 1 ? HWH[i][j] : d === 2 ? HWV[i][j - 1] : HWH[i - 1] && HWH[i - 1][j]);
  const edges = []; for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) for (const d of exits(i, j)) { const a = i + dirs[d][0], b = j + dirs[d][1]; edges.push({ i, j, d, x0: Math.min(xs[i], xs[a]), x1: Math.max(xs[i], xs[a]), z0: Math.min(zs[j], zs[b]), z1: Math.max(zs[j], zs[b]), hwy: isHwy(i, j, d) }); }
  // The closest stretch of highway to a point: the spot on its centre line and the corners at either end.
  const nearHighway = (X, Z) => { const [x, z] = back(X, Z); let best = null; for (const e of edges) if (e.hwy && e.d < 2) { const a = clamp(x, e.x0, e.x1), b = clamp(z, e.z0, e.z1), d = Math.hypot(a - x, b - z); if (!best || d < best.d) best = { d, plan: [a, b], a: [e.i, e.j], b: [e.i + dirs[e.d][0], e.j + dirs[e.d][1]] }; } if (best) [best.x, best.z] = bend(...best.plan); return best; };
  // How far to the nearest open water, for the sound of it.
  const shore = (x, z) => Math.max(0, Math.min(inHarbour(x + 40, z) ? 20 : 1e9, inland(x, z), (lakeAt(x, z) - 1) * 130));
  places.clinic = clinics[0]; places.police = stations[0]; const START = { x: xs[9] + 26, z: zs[8] + 9.6 }; { const a = settle(START.x - .9, zs[8] + 5.6, Math.PI / 2); START.car = a; [START.x, START.z, START.yaw] = settle(START.x, START.z, 0); }

  // ---------- out into the world ----------
  // From here on everything handed to the game is in world terms. Only xs, zs and edges are still the plan.
  {
    const move = o => { [o.x, o.z] = place(o.x, o.z); }, turn = o => { const f = claimed(o.x, o.z, .5) || patch(o.x, o.z, null); [o.x, o.z] = out(f, o.x, o.z); o.yaw = (o.yaw || 0) + f.turn; return f; };
    const heading = o => { const a = settle(o.x, o.z, o.yaw)[2]; move(o); o.yaw = a; };
    for (const t in props) for (const p of props[t]) { p.ry = settle(p.x, p.z, p.ry)[2]; p.x = p.col.x; p.z = p.col.z; }
    for (const o of [...parking, ...clinics, ...stations]) heading(o); for (const o of [...decks, wheel]) turn(o); for (const o of sprays) move(o); for (const o of ramps) { o.yaw = o.dir * Math.PI / 2; turn(o); }
    for (const s of spots) { const [x, z] = s, p = place(x, z); s[0] = p[0]; s[1] = p[1]; s[3] = x; s[4] = z; } for (const s of pickupSpots) [s[1], s[2]] = place(s[1], s[2]);
    for (const o of [places.lighthouse, places.summit]) move(o); [places.guns.x, places.guns.z] = places.guns.at(0, 0);
    // Doors stand square to their wall, however far that leans.
    for (const d of doors) { const s = Math.round(d.yaw / Math.PI * 2) % 4, f = claimed(d.x, d.z), p = out(f, d.x - Math.sin(d.yaw) * 1.1, d.z - Math.cos(d.yaw) * 1.1); d.yaw += s % 2 ? Math.atan2(f.b, f.d) : Math.atan2(-f.c, f.a); d.x = p[0] + Math.sin(d.yaw) * 1.1; d.z = p[1] + Math.cos(d.yaw) * 1.1; }
    for (const s of [...stores, ...carts, ...vending, ...atms]) { const f = s.f || claimed(s.x, s.z), at = s.at; s.at = (a, b) => out(f, ...at(a, b)); s.yaw += f.turn; [s.x, s.z] = out(f, s.x, s.z); if (s.kerb) { s.kerb.plan = [s.kerb.x, s.kerb.z]; [s.kerb.x, s.kerb.z] = bend(...s.kerb.plan); } }
    footprints.forEach((r, i) => { const f = fit((r[0] + r[2]) / 2, (r[1] + r[3]) / 2); footprints[i] = [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]].map(p => out(f, ...p)); });
    for (const p of new Set([...paths, ...beds])) { const at = p.at; p.plan = at; p.at = (s, o, d) => settle(...at(s, o, d)); }
    RUNWAY.f = patch(-700, RUNWAY.z, null); RUNWAY.at = (x, z) => out(RUNWAY.f, x, z);
  }
  // Where a building leans over its own parking space, nobody parks there.
  for (let i = parking.length; i--;) { const s = parking[i], y = height(s.x, s.z); let bad = false; near(s.x, s.z, 1.2, b => { if (!b.r && b.top > y + .8 && b.y0 < y + 1.5 && touch(b, s.x, s.z)[0] < 1.1) bad = true; }); if (bad) parking.splice(i, 1); }
  const NODES = xs.map(x => zs.map(z => bend(x, z))), node = (i, j) => NODES[i][j], W2 = f => (x, z, ...o) => f(...back(x, z), ...o);
  GB.warp = null; claims.clear();

  return { xs, zs, NX, NZ, X0, X1, Z0, Z1, QUAY, SEA, HALF, START, TOWNS, AIR, LAKE, RUNWAY, gx, gz, cellType, chunks, props, parking, spots, pickupSpots, sprays, clinics, stations, ramps, places, footprints, wheel, pierX, doors, decks, signals, stores, carts, vending, atms, storeAt, viaDoor, routes, nearRoute: W2(nearRoute), paths, beds, foam, townDist: W2(townDist), townAt: W2(townAt), pathDist: W2(pathDist), nearHighway, nodeTown, isHwy, edges, shore: W2(shore), airliner, bend, back, settle, node, touch,
    dirs, exits, open, nextStep, nearestNode, hasSignal, nodeDegree, terrain: height, surfaceAt: W2(surfaceAt), ground, near, ray, topAt, zoneName: W2(zoneName), zoneOf, cellIdx, V, H, HWV, HWH };
})();
