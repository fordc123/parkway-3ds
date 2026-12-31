'use strict';
// People, vehicles, weapons and street props. Everything is built from code; there are no model files.

// ---------- people ----------
// Joints: hips > torso > head and arms, hips > legs. Yaw 0 faces +z; the person's left is +x.
const SKIN = [0xe8b48c, 0xc98d64, 0x9a6342, 0x6d452f, 0xf0c7a4];

const BEN = {
  skin: 0xdfa67e, scalp: 0xb98d72, beard: 0x4a3124, ben: true,
  jacket: 0x2d2d34, sleeve: 0x2b2b32, trim: 0x3d3d47, legs: 0x1c1c21, boots: 0x0f0f11, sole: 0x26262a,
};

function headGeo(o) {
  const g = new GB(), sk = o.skin, dark = shade(sk, .86);
  // Rings: neck, jaw line, chin, cheek, temple, brow, crown. Flat planes, hard jaw, no spheres.
  g.slab([
    { y: -.02, rx: .056, rz: .058, z: -.012 }, { y: .075, rx: .058, rz: .062, z: -.012 },
    { y: .076, rx: .07, rz: .098, z: .014 }, { y: .128, rx: .097, rz: .115, z: .008 },
    { y: .2, rx: .102, rz: .118, z: .004 }, { y: .272, rx: .1, rz: .118, z: 0 },
    { y: .322, rx: .088, rz: .1, z: -.006 }, { y: .34, rx: .058, rz: .068, z: -.01 },
  ], .32, (i, f) => {
    const face = f === 0, side = f === 2 || f === 6, back = f >= 3 && f <= 5;
    if (i <= 1) return dark;
    if (o.ben) {
      if (i >= 5) return i === 5 && face ? shade(o.scalp, 1.08) : o.scalp;   // shaved head: a shadow of stubble
      if (i === 4 && (back || side)) return shade(o.scalp, 1.05);
      if (i === 2 && !back && !side) return o.beard;                         // goatee
      return i === 2 ? dark : sk;
    }
    if (o.hair != null && (i >= 5 || (i >= 3 && back) || (i === 4 && side))) return o.hair;
    return i === 2 ? dark : sk;
  });
  g.cbox(0, .185, .137, .034, .056, .036, shade(sk, 1.04));          // nose
  g.cbox(.113, .19, -.005, .018, .055, .036, dark); g.cbox(-.113, .19, -.005, .018, .055, .036, dark);
  if (o.ben) {
    // Goatee: chin block, moustache, and the two bars that join them
    g.cbox(0, .088, .112, .078, .05, .04, o.beard); g.cbox(0, .066, .102, .05, .03, .04, shade(o.beard, .85));
    g.cbox(0, .147, .132, .084, .017, .022, o.beard);
    g.cbox(.038, .118, .125, .015, .05, .02, o.beard); g.cbox(-.038, .118, .125, .015, .05, .02, o.beard);
    g.cbox(0, .122, .127, .046, .012, .014, 0x9c5f4c);
    // Silver aviators: teardrop frames, mirrored lenses, double bridge, temple arms
    for (const s of [1, -1]) {
      const shape = k => [[.012, .226], [.05, .232], [.088, .224], [.092, .192], [.066, .158], [.03, .166]].map(([x, y]) => [s * (.052 + (x - .052) * k), .197 + (y - .197) * k]);
      const zAt = x => .152 - Math.abs(x) * .28;
      const fan = (pts, z, cols) => { for (let i = 1; i < 5; i++) { const t = [0, i, i + 1].map(n => [pts[n][0], pts[n][1], zAt(pts[n][0]) + z]), c = [0, i, i + 1].map(n => cols[n]); if (s > 0) g.tri(t[0], t[2], t[1], [c[0], c[2], c[1]]); else g.tri(t[0], t[1], t[2], c); } };
      fan(shape(1.2), 0, Array(6).fill(0xd3d9e0));
      fan(shape(.97), .004, [0xf4f8fc, 0xffffff, 0xc3ced9, 0x76838f, 0x4b5661, 0x66727e]);
      g.box(Math.min(s * .094, s * .118), .208, -.01, Math.max(s * .094, s * .118), .216, .128, 0xc9cfd6, { bottom: true });
    }
    g.cbox(0, .224, .156, .03, .007, .008, 0xe6ebf0); g.cbox(0, .208, .156, .022, .006, .008, 0xe6ebf0);
  } else {
    g.cbox(.042, .205, .124, .026, .016, .014, 0x1f1a18); g.cbox(-.042, .205, .124, .026, .016, .014, 0x1f1a18);
    g.cbox(0, .118, .124, .05, .01, .012, shade(sk, .6));
    if (o.hat != null) { g.slab([{ y: .262, rx: .112, rz: .13 }, { y: .355, rx: .098, rz: .112 }], .28, o.hat); g.cbox(0, .268, .15, .17, .016, .12, shade(o.hat, .8)); }
    else if (o.long) g.box(-.11, .02, -.15, .11, .28, -.07, o.hair, { bottom: true });
    if (o.cop) { g.slab([{ y: .262, rx: .108, rz: .126 }, { y: .32, rx: .138, rz: .152 }, { y: .345, rx: .128, rz: .142 }], .3, 0x1c2c4c); g.cbox(0, .27, .145, .15, .012, .08, 0x0c0c0e); g.cbox(0, .305, .16, .035, .035, .01, 0xe2c04a); }
  }
  return g.build();
}

function torsoGeo(o) {
  const g = new GB(), j = o.jacket, d = shade(j, .8);
  g.slab([
    { y: -.09, rx: .152, rz: .102 }, { y: .02, rx: .148, rz: .1 }, { y: .16, rx: .152, rz: .102 },
    { y: .36, rx: .19, rz: .122, z: .004 }, { y: .485, rx: .2, rz: .108 }, { y: .54, rx: .105, rz: .078, z: -.01 },
  ], .24, (i, f) => i === 0 ? (o.ben ? o.trim : o.legs) : o.open != null && f === 0 && i < 4 ? o.open : i === 1 ? d : f % 2 ? shade(j, .92) : j);
  if (o.ben) {
    // Turtleneck collar, zip, and two slanted pockets
    g.slab([{ y: .515, rx: .084, rz: .09, z: -.01 }, { y: .595, rx: .08, rz: .086, z: -.008 }, { y: .642, rx: .076, rz: .082, z: -.006 }], .3, i => i === 1 ? shade(j, 1.16) : shade(j, .98));
    g.at(0, .2, .113, 0, .1); g.cbox(0, 0, 0, .013, .34, .016, 0x74747e); g.at(0, .43, .119, 0, -.11); g.cbox(0, 0, 0, .013, .13, .016, 0x74747e); g.reset();
    g.cbox(0, .57, .082, .012, .09, .014, 0x74747e);
    g.cbox(.1, .12, .1, .06, .012, .03, o.trim); g.cbox(-.1, .12, .1, .06, .012, .03, o.trim);
    g.cbox(0, .47, -.115, .34, .012, .02, o.trim);
  }
  if (o.cop) { g.cbox(0, -.05, 0, .345, .05, .25, 0x0f0f12); g.cbox(.09, .38, .13, .045, .05, .015, 0xe2c04a); g.cbox(.17, -.08, 0, .05, .12, .1, 0x0f0f12); }
  if (o.skirt != null) g.slab([{ y: -.34, rx: .2, rz: .155 }, { y: -.02, rx: .154, rz: .106 }], .2, o.skirt);
  return g.build();
}
const limb = (rings, col) => { const g = new GB(); g.slab(rings, .18, col); return g; };

const humanGeo = new Map();
function humanParts(o) {
  const k = JSON.stringify(o); if (humanGeo.has(k)) return humanGeo.get(k);
  const sl = o.sleeve ?? o.jacket, bare = o.short;
  const la = limb([{ y: -.27, rx: .033 }, { y: -.02, rx: .046 }, { y: .015, rx: .04 }], bare ? o.skin : i => i < 0 ? o.skin : sl);
  if (o.ben) la.slab([{ y: -.275, rx: .041 }, { y: -.23, rx: .044 }], .15, o.trim);
  la.cbox(0, -.315, .008, .05, .1, .075, o.skin); la.cbox(0, -.3, .05, .03, .05, .03, o.skin);
  const sh = limb([{ y: -.36, rx: .046, rz: .05 }, { y: -.12, rx: .06, rz: .068, z: -.012 }, { y: .02, rx: .057, rz: .062 }], o.skirt != null ? o.skin : o.legs);
  const bh = o.ben ? .16 : .07;   // work boots come up past the ankle
  sh.slab([{ y: -.42, rx: .058, rz: .07 }, { y: -.42 + bh, rx: .058, rz: .066 }], .2, o.boots);
  sh.cbox(0, -.415, .06, .112, .07, .2, o.boots); sh.cbox(0, -.4, .125, .104, .05, .09, shade(o.boots, 1.3));
  sh.cbox(0, -.46, .035, .125, .035, .275, o.sole ?? 0x2a2623);
  if (o.ben) { sh.cbox(0, -.36, .078, .03, .1, .012, 0x3b3b40); sh.cbox(0, -.462, -.07, .127, .045, .07, o.sole); }
  const r = {
    head: headGeo(o), torso: torsoGeo(o),
    ua: limb([{ y: -.29, rx: .046 }, { y: -.06, rx: .06, rz: .066 }, { y: .03, rx: .054, rz: .062 }], sl).build(), la: la.build(),
    th: limb([{ y: -.44, rx: .058, rz: .064 }, { y: -.06, rx: .08, rz: .092 }, { y: .04, rx: .074, rz: .084 }], o.skirt != null ? o.skin : o.legs).build(), sh: sh.build(),
  };
  humanGeo.set(k, r); return r;
}
const pivot = (parent, x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); o.rotation.order = 'YXZ'; parent.add(o); return o; };
function makeHuman(o) {
  const g = humanParts(o), root = new THREE.Object3D(), m = geo => new THREE.Mesh(geo, MAT.vc);
  root.rotation.order = 'YXZ';
  const hips = pivot(root, 0, .93, 0), torso = pivot(hips, 0, .02, 0), head = pivot(torso, 0, .57, 0);
  torso.add(m(g.torso)); head.add(m(g.head));
  const arm = s => { const u = pivot(torso, s * .235, .47, 0), l = pivot(u, 0, -.29, 0); u.add(m(g.ua)); l.add(m(g.la)); return [u, l]; };
  const leg = s => { const u = pivot(hips, s * .092, -.02, 0), l = pivot(u, 0, -.44, 0); u.add(m(g.th)); l.add(m(g.sh)); return [u, l]; };
  const [aL, fL] = arm(1), [aR, fR] = arm(-1), [tL, sL] = leg(1), [tR, sR] = leg(-1);
  const hand = pivot(fR, 0, -.31, .02);
  return { root, hips, torso, head, aL, fL, aR, fR, tL, sL, tR, sR, hand, phase: Math.random() * 6 };
}
function randomPerson() {
  const hair = pick([0x2a1d16, 0x4d3322, 0x8a5a34, 0xc9a35f, 0x191512, 0x9a9690, 0x7b2f22]);
  const fem = Math.random() < .5, skirt = fem && Math.random() < .35 ? pick([0xb8432f, 0x2f6f86, 0xd9b04a, 0x3f3a44]) : null;
  return { skin: pick(SKIN), hair: Math.random() < .08 ? null : hair, long: fem && Math.random() < .7, hat: Math.random() < .16 ? pick([0xc8322b, 0x2f5d6b, 0xe0a526, 0xf1ece0]) : null,
    jacket: pick([0xc8553d, 0x2f7f94, 0xe6b84a, 0x6d8f4e, 0xf0e8d8, 0x8c4a5e, 0x476a9a, 0xd98a5a, 0x5a5248]), open: Math.random() < .3 ? 0xf1ece0 : null, short: Math.random() < .55,
    legs: pick([0x2f3f5c, 0x54483c, 0x3a3a3e, 0x8a7a5c, 0x46586a]), skirt, boots: pick([0x3a2a20, 0xe9e4da, 0x222226, 0x8a3a2a]) };
}
const PEOPLE = Array.from({ length: 16 }, randomPerson);
const COP = { skin: 0xc98d64, hair: 0x2a1d16, cop: true, jacket: 0x35507e, legs: 0x1f2a42, boots: 0x111114 };

// Poses write joint angles straight from a phase, then blend so changes never pop.
const JOINTS = ['hips', 'torso', 'head', 'aL', 'fL', 'aR', 'fR', 'tL', 'sL', 'tR', 'sR'];
function poseHuman(h, a, dt) {
  const t = {}; for (const j of JOINTS) t[j] = [0, 0, 0];
  let lift = 0, k = 14;
  const p = h.phase, sp = a.speed || 0;
  if (a.sit) {
    t.tL[0] = t.tR[0] = -1.35; t.sL[0] = t.sR[0] = 1.1; t.torso[0] = -.12; t.aL[0] = t.aR[0] = -.95; t.fL[0] = t.fR[0] = -.5; t.aL[2] = .1 - (a.steer || 0) * .3; t.aR[2] = -.1 - (a.steer || 0) * .3;
  } else if (a.down) {
    t.aL = [-.4, 0, 1.1]; t.aR = [-.2, 0, -1.3]; t.tL[2] = .25; t.tR[2] = -.15; t.sL[0] = .5; t.head[1] = .5; k = 10;
    if (a.flail > 1.5) { const f = Math.min(1, a.flail / 9), q = performance.now() / 95 + h.phase * 9, s = (n, m) => Math.sin(q * n + m) * f; t.aL = [-.9 + s(1, 0) * 1.3, 0, 1 + s(.8, 1) * .7]; t.aR = [-.9 + s(1.1, 2) * 1.3, 0, -1 + s(.7, 3) * .7]; t.fL[0] = -.6 + s(1.3, 1) * .6; t.fR[0] = -.6 + s(1.2, 4) * .6; t.tL[0] = -.3 + s(.9, 2) * .8; t.tR[0] = -.3 + s(1, 5) * .8; t.sL[0] = .8 + s(1.1, 3) * .7; t.sR[0] = .8 + s(.9, 1) * .7; t.torso[0] = s(.6, 2) * .4; k = 18; }
  } else if (a.swim) {
    const s = Math.sin(p * .7);
    t.hips[0] = sp > .5 ? .95 : .25; t.head[0] = sp > .5 ? -.7 : 0; t.aL = [-1.6 + s * 1.1, 0, .5]; t.aR = [-1.6 - s * 1.1, 0, -.5]; t.fL[0] = t.fR[0] = -.4; t.tL[0] = s * .45; t.tR[0] = -s * .45; t.sL[0] = t.sR[0] = .4;
  } else if (a.air) {
    t.tL[0] = -.75; t.sL[0] = 1; t.tR[0] = .15; t.sR[0] = .6; t.aL = [-.5, 0, .7]; t.aR = [-.5, 0, -.7]; t.fL[0] = t.fR[0] = -.6; t.torso[0] = .1;
  } else if (sp > .25) {
    const run = smooth((sp - 2) / 4.5), s = Math.sin(p), c = Math.cos(p), A = lerp(.42, .95, run);
    t.tL[0] = -s * A - run * .15; t.tR[0] = s * A - run * .15;
    t.sL[0] = Math.max(0, c) * lerp(.7, 1.6, run) + run * .15; t.sR[0] = Math.max(0, -c) * lerp(.7, 1.6, run) + run * .15;
    t.aL[0] = s * A * .85; t.aR[0] = -s * A * .85; t.aL[2] = .1; t.aR[2] = -.1; t.fL[0] = t.fR[0] = lerp(-.25, -1.45, run);
    t.torso[0] = lerp(.03, .22, run); t.torso[1] = s * .12; t.hips[1] = -s * .08; t.head[0] = -t.torso[0] * .7; t.head[1] = -s * .08;
    lift = Math.abs(c) * lerp(.02, .06, run) - .03; k = 22;
  } else {
    const b = Math.sin(performance.now() / 900 + h.phase);
    t.torso[0] = .015 + b * .015; t.aL[2] = .1 + b * .015; t.aR[2] = -.1 - b * .015; t.fL[0] = t.fR[0] = -.18; t.tL[2] = .05; t.tR[2] = -.05;
    if (a.lean) { t.aL = [-.62, -.25, .22]; t.fL = [-1.25, -1.05, 0]; t.aR = [-.5, .25, -.22]; t.fR = [-1.3, 1.05, 0]; }
    if (a.cower) { t.torso[0] = .8; t.tL[0] = t.tR[0] = -1.3; t.sL[0] = t.sR[0] = 1.9; lift = -.4; t.aL = [-2.3, 0, .3]; t.aR = [-2.3, 0, -.3]; t.fL[0] = t.fR[0] = -1.5; }
    if (a.hail) { t.aR = [-2.8, 0, -.15 + Math.sin(performance.now() / 130) * .2]; t.fR[0] = -.1; }
  }
  if (a.aim) { t.aR = [-1.5 - (a.pitch || 0), .12, 0]; t.fR[0] = -.05; if (a.two) { t.aL = [-1.3 - (a.pitch || 0), -.62, 0]; t.fL[0] = -.35; } t.torso[1] = 0; k = 26; }
  if (a.punch > 0) {
    const s = Math.sin(a.punch * Math.PI), L = a.left; t.torso[1] = (L ? -.5 : .5) * s; const x = L ? t.aL : t.aR, y = L ? t.fL : t.fR;
    x[0] = -.5 - s * 1.1; y[0] = -1.7 * (1 - s); const X = L ? t.aR : t.aL, Y = L ? t.fR : t.fL; X[0] = -.7; Y[0] = -1.9; k = 40;
  }
  if (a.dip > .02) { lift -= a.dip * .55; t.tL[0] -= a.dip * 2; t.tR[0] -= a.dip * 2; t.sL[0] += a.dip * 3.6; t.sR[0] += a.dip * 3.6; t.torso[0] += a.dip * .9; }
  if (a.reach) { t.aL[0] = -1.1; t.fL[0] = -.4; t.torso[0] = .3; }
  const f = 1 - Math.exp(-k * dt);
  for (const j of JOINTS) { const r = h[j].rotation, q = t[j]; r.x += (q[0] - r.x) * f; r.y += (q[1] - r.y) * f; r.z += (q[2] - r.z) * f; }
  h.hips.position.y += (.93 + lift - (a.sit ? .5 : 0) - h.hips.position.y) * f;
}

// ---------- vehicles ----------
// lo: body sections back to front. cab: [rear base, rear roof, front roof, windscreen base], base y, roof y, half widths.
const CARS = {
  hatch: { name: 'Pebble', L: 3.8, W: 1.72, H: 1.45, mass: 1, top: 34, acc: 11, grip: 9, turn: 1.08, ax: 1.2, r: .3,
    lo: [[-1.9, .32, .92, .8], [-1.75, .28, 1, .86], [.9, .28, .95, .86], [1.7, .3, .78, .82], [1.9, .36, .66, .74]], cab: [-1.8, -1.35, .2, .98, .96, 1.46, .8, .64] },
  sedan: { name: 'Marlow', L: 4.6, W: 1.84, H: 1.42, mass: 1.25, top: 38, acc: 11, grip: 8, turn: 1, ax: 1.42, r: .33,
    lo: [[-2.3, .36, .84, .82], [-2.18, .3, .95, .9], [1, .3, .95, .92], [2.1, .32, .8, .88], [2.3, .38, .68, .8]], cab: [-1.62, -1.02, .1, .92, .94, 1.42, .85, .67] },
  coupe: { name: 'Vantare GT', L: 4.4, W: 1.92, H: 1.2, mass: 1.15, top: 54, acc: 18, grip: 10, turn: 1.12, ax: 1.4, r: .34, spoiler: true,
    lo: [[-2.2, .34, .8, .86], [-2.05, .24, .92, .95], [-.9, .22, .86, .96], [.8, .22, .78, .94], [2, .24, .56, .9], [2.2, .28, .46, .8]], cab: [-1.75, -.7, -.05, .95, .82, 1.2, .84, .58] },
  roadster: { name: 'Sundowner', L: 4.2, W: 1.8, H: 1.05, mass: 1, top: 48, acc: 16, grip: 9.5, turn: 1.1, ax: 1.35, r: .34, open: true,
    lo: [[-2.1, .36, .78, .78], [-1.95, .28, .88, .88], [-.75, .28, .9, .9], [.62, .28, .9, .9], [1.9, .3, .74, .84], [2.1, .36, .62, .7]], cab: [-.8, -.7, .4, .72, .88, 1.3, .8, .74] },
  pickup: { name: 'Muletrain', L: 5.1, W: 1.98, H: 1.75, mass: 1.7, top: 36, acc: 10, grip: 7, turn: .92, ax: 1.65, r: .4, bed: true,
    lo: [[-2.55, .48, 1.08, .96], [.9, .44, 1.08, .98], [2.35, .44, 1, .95], [2.55, .5, .84, .88]], cab: [-.7, -.55, .55, 1.05, 1.08, 1.75, .92, .78] },
  van: { name: 'Parceller', L: 5, W: 1.98, H: 2.2, mass: 1.9, top: 32, acc: 8, grip: 6.5, turn: .88, ax: 1.6, r: .36, box: true,
    lo: [[-2.5, .4, 1.15, .96], [1.7, .4, 1.15, .97], [2.35, .4, 1, .93], [2.5, .44, .8, .88]], cab: [-2.46, -2.42, 1.1, 1.9, 1.15, 2.2, .96, .88] },
  suv: { name: 'Brickworth', L: 4.8, W: 1.98, H: 1.82, mass: 1.7, top: 40, acc: 12, grip: 7.5, turn: .95, ax: 1.5, r: .4,
    lo: [[-2.4, .46, 1.02, .92], [-2.3, .42, 1.12, .96], [1, .42, 1.12, .98], [2.25, .42, 1, .94], [2.4, .48, .84, .88]], cab: [-2.25, -2.05, .3, .95, 1.1, 1.82, .92, .78] },
};
CARS.taxi = { ...CARS.sedan, name: 'Dayfare Taxi', taxi: true };
CARS.cop = { ...CARS.sedan, name: 'Patrol Marlow', cop: true, top: 45, acc: 15, grip: 9, turn: 1.08 };
CARS.copsuv = { ...CARS.suv, name: 'Patrol Brickworth', cop: true, top: 46, acc: 16, grip: 9, mass: 2 };
const PAINT = [0xb8332a, 0xe8e2d2, 0x2f6f86, 0xe0a526, 0x35353b, 0x5d7f56, 0x9db4b8, 0x8a4a2f, 0xd97b4a, 0x23365e];

const wheelGeos = new Map();
function wheelGeo(r) {
  if (!wheelGeos.has(r)) {
    const g = new GB().at(0, 0, 0, 0, 0, Math.PI / 2);
    g.tube([{ y: -.11, rx: r }, { y: .11, rx: r }], 9, i => i ? 0x202022 : 0x18181a);
    g.tube([{ y: -.13, rx: r * .55 }, { y: .13, rx: r * .55 }], 5, 0xb9bcc0); wheelGeos.set(r, g.build());
  }
  return wheelGeos.get(r);
}
const paintMats = new Map();
const paintMat = c => { if (!paintMats.has(c)) paintMats.set(c, retro(new THREE.MeshLambertMaterial({ color: c, vertexColors: true }))); return paintMats.get(c); };
const carGeos = new Map();
function carGeo(type) {
  if (carGeos.has(type)) return carGeos.get(type);
  const s = CARS[type], P = new GB(), D = new GB(), w = 0xffffff, [za, zb, zc, zd, y0, y1, hw, hW] = s.cab, gl = 0x2b3d47, gl2 = 0x55707c;
  P.loft(s.lo, w, 0xf4f4f4);
  const n = s.lo.length - 1, F = s.lo[n], F1 = s.lo[n - 1], B = s.lo[0];
  if (s.open) {
    D.box(-.72, y0 + .005, -.78, .72, y0 + .02, .6, 0x1a1614);
    for (const x of [-.38, .38]) { D.box(x - .27, y0 - .1, -.72, x + .27, y0 + .34, -.5, 0x7a3f28); }
    const q = [[-hw, y0, zd], [hw, y0, zd], [hW, y1, zc + .1], [-hW, y1, zc + .1]];
    D.inset(q, .02, .04, .98, .92, 0x6f909c, 0); D.quad(q[1], q[0], q[3], q[2], 0x506a75);
    D.quad(q[3], q[2], [hW, y1 + .04, zc + .06], [-hW, y1 + .04, zc + .06], 0xc9ccd0); D.quad(q[2], q[3], [-hW, y1 + .04, zc + .06], [hW, y1 + .04, zc + .06], 0xc9ccd0);
  } else {
    const front = [[-hw, y0, zd], [hw, y0, zd], [hW, y1, zc], [-hW, y1, zc]], back = [[hw, y0, za], [-hw, y0, za], [-hW, y1, zb], [hW, y1, zb]];
    const right = [[hw, y0, zd], [hw, y0, za], [hW, y1, zb], [hW, y1, zc]], left = [[-hw, y0, za], [-hw, y0, zd], [-hW, y1, zc], [-hW, y1, zb]];
    for (const q of [front, back, right, left]) P.quad(...q, w);
    P.quad([-hW, y1, zc], [hW, y1, zc], [hW, y1, zb], [-hW, y1, zb], 0xf4f4f4);
    const G = [gl, gl, gl2, gl2];
    D.inset(front, .06, .08, .94, .9, G); D.inset(back, .1, s.box ? .4 : .15, .9, .86, G);
    if (s.box) { D.inset(right, .1, .2, .3, .85, G); D.inset(left, .7, .2, .9, .85, G); }
    else for (const [q, f] of [[right, 0], [left, 1]]) { const u = (a, b) => f ? [1 - b, 1 - a] : [a, b], a = u(.1, .47), b = u(.53, .88); D.inset(q, a[0], .1, a[1], .86, G); D.inset(q, b[0], .1, b[1], .86, G); }
  }
  // Lamps, bumpers, plates
  const fq = [[-F[3], F[1], F[0]], [F[3], F[1], F[0]], [F[3], F[2], F[0]], [-F[3], F[2], F[0]]], bq = [[B[3], B[1], B[0]], [-B[3], B[1], B[0]], [-B[3], B[2], B[0]], [B[3], B[2], B[0]]];
  D.inset(fq, .03, .45, .22, .92, 0xfff3c4); D.inset(fq, .78, .45, .97, .92, 0xfff3c4); D.inset(fq, .28, .4, .72, .85, 0x1d1d20); D.inset(fq, .02, .02, .98, .28, 0x4c4c50, .05);
  D.inset(bq, .03, .5, .2, .9, 0xd1261f); D.inset(bq, .8, .5, .97, .9, 0xd1261f); D.inset(bq, .38, .45, .62, .72, 0xe8e2cc); D.inset(bq, .02, .02, .98, .26, 0x4c4c50, .05);
  // Wheel arches
  for (const z of [-s.ax, s.ax]) for (const x of [-1, 1]) { const X = x * (s.W / 2 + .005), r = s.r + .08; const p = [[-r, .22], [r, .22], [r * .75, s.r + r * .72], [-r * .75, s.r + r * .72]].map(([a, b]) => [X, b, z + a]); if (x > 0) D.quad(p[1], p[0], p[3], p[2], 0x121214); else D.quad(p[0], p[1], p[2], p[3], 0x121214); }
  if (s.spoiler) { P.cbox(0, 1.12, -2, 1.7, .05, .32, w); D.cbox(.6, 1, -2, .06, .22, .1, 0x18181a); D.cbox(-.6, 1, -2, .06, .22, .1, 0x18181a); P.inset([[-.18, .8, .96], [.18, .8, .96], [.18, .58, 2], [-.18, .58, 2]], 0, 0, 1, 1, w, .01); }
  if (s.bed) D.box(-.82, 1.081, -2.42, .82, 1.09, -.78, 0x2a2622);
  if (s.taxi) { D.cbox(0, 1.52, -.4, .6, .2, .24, 0xfff1c0); for (let i = 0; i < 12; i++) for (const x of [-1, 1]) if (i % 2) { const X = x * .935, z = -1.6 + i * .22, a = [X, .72, z], b = [X, .72, z + .22], c = [X, .86, z + .22], d = [X, .86, z]; if (x > 0) D.quad(b, a, d, c, 0x161616); else D.quad(a, b, c, d, 0x161616); } }
  if (s.cop) {
    for (const x of [-1, 1]) { const X = x * (s.W / 2 + .012), y = s.lo[1][1] + .06, Y = s.lo[1][2] - .04, a = [X, y, -.95], b = [X, y, .95], c = [X, Y, .95], d = [X, Y, -.95]; if (x > 0) D.quad(b, a, d, c, 0xf2efe6); else D.quad(a, b, c, d, 0xf2efe6); }
    D.cbox(0, y1 + .05, (zb + zc) / 2, 1.1, .08, .3, 0x26262a); D.cbox(0, F[1] + .3, F[0] + .1, 1.2, .3, .1, 0x202024);
  }
  const r = { paint: P.build(), detail: D.build() }; carGeos.set(type, r); return r;
}
const LIGHTBAR = [new THREE.MeshBasicMaterial({ color: 0xff2a20, fog: false }), new THREE.MeshBasicMaterial({ color: 0x2a6bff, fog: false })];
const unitBox = new THREE.BoxGeometry(1, 1, 1);
const BURNT = retro(new THREE.MeshLambertMaterial({ color: 0x3a332e, vertexColors: true }));
function makeCarMesh(type, color) {
  const s = CARS[type], g = carGeo(type), root = new THREE.Object3D(); root.rotation.order = 'YXZ';
  const body = new THREE.Object3D(); body.rotation.order = 'YXZ'; root.add(body);
  const paint = new THREE.Mesh(g.paint, paintMat(color)), detail = new THREE.Mesh(g.detail, MAT.vc); body.add(paint, detail);
  const wheels = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, z]) => { const m = new THREE.Mesh(wheelGeo(s.r), MAT.vc); m.rotation.order = 'YXZ'; m.position.set(x * (s.W / 2 - .1), s.r, z * s.ax); root.add(m); return m; });
  let bar = null;
  if (s.cop) bar = [0, 1].map(i => { const m = new THREE.Mesh(unitBox, LIGHTBAR[i]); m.scale.set(.46, .14, .24); m.position.set(i ? .28 : -.28, s.cab[5] + .15, (s.cab[1] + s.cab[2]) / 2); body.add(m); return m; });
  return { root, body, paint, detail, wheels, bar };
}

// ---------- weapons ----------
const WEAPONS = {
  fists: { name: 'Fists', dmg: 26, rate: .36, range: 1.7 },
  pistol: { name: 'Pistol', dmg: 34, rate: .3, range: 60, ammo: 40, spread: .012 },
  smg: { name: 'SMG', dmg: 15, rate: .085, range: 50, ammo: 150, spread: .035, auto: true, two: true },
  launcher: { name: 'Launcher', rate: 1.1, range: 120, ammo: 6, rocket: true, two: true },
};
const WEAPON_GEO = (() => {
  const mk = f => { const g = new GB(); f(g); return g.build(); };  // barrel along -y, matching a straight arm
  return {
    pistol: mk(g => { g.cbox(0, -.1, .03, .035, .24, .05, 0x4a4d52); g.cbox(0, -.01, -.03, .032, .06, .12, 0x2a2320); }),
    smg: mk(g => { g.cbox(0, -.14, .03, .05, .4, .07, 0x3d4044); g.cbox(0, -.4, .03, .025, .16, .025, 0x26282b); g.cbox(0, -.12, -.09, .035, .06, .2, 0x26282b); g.cbox(0, .02, -.04, .035, .06, .12, 0x2a2320); }),
    launcher: mk(g => { g.at(0, -.1, .1); g.tube([{ y: -.7, rx: .085 }, { y: .5, rx: .085 }], 7, 0x59684a); g.tube([{ y: -.86, rx: .055 }, { y: -.7, rx: .075 }], 7, 0xc8322b); g.reset(); g.cbox(0, -.05, .0, .04, .06, .14, 0x26282b); }),
  };
})();
const PICKUP_GEO = {
  pistol: WEAPON_GEO.pistol, smg: WEAPON_GEO.smg, launcher: WEAPON_GEO.launcher,
  coffee: (() => { const g = new GB(); g.tube([{ y: -.16, rx: .08 }, { y: .12, rx: .11 }], 8, i => 0xf1ece0); g.tube([{ y: -.06, rx: .1 }, { y: .04, rx: .112 }], 8, 0xc8322b); g.tube([{ y: .12, rx: .12 }, { y: .16, rx: .1 }], 8, 0x3a2a20); return g.build(); })(),
  cash: (() => { const g = new GB(); g.cbox(0, 0, 0, .3, .06, .16, 0x7da35c); g.cbox(0, 0, 0, .06, .07, .17, 0xf1ece0); return g.build(); })(),
  aviators: (() => {
    const g = new GB();
    for (const s of [-1, 1]) for (const f of [1, -1]) { const p = [[.02, .1], [.2, .12], [.34, .08], [.33, -.06], [.2, -.16], [.07, -.1]].map(([x, y]) => [s * x, y, f * .015]); for (let i = 1; i < 5; i++) { const c = [0xffffff, 0xaebac6, 0x7d8b98]; if (s * f > 0) g.tri(p[0], p[i + 1], p[i], c); else g.tri(p[0], p[i], p[i + 1], c); } }
    g.cbox(0, .09, 0, .1, .025, .02, 0xe6ebf0); g.cbox(.34, .07, -.16, .02, .02, .32, 0xd3d9e0); g.cbox(-.34, .07, -.16, .02, .02, .32, 0xd3d9e0); return g.build();
  })(),
};

// ---------- street props ----------
const PROP_GEO = (() => {
  const mk = f => { const g = new GB(); f(g); return g.build(); };
  return {
    lamp: mk(g => { g.tube([{ y: -.4, rx: .13 }, { y: .5, rx: .1 }, { y: 6, rx: .055 }], 5, 0x4d5a5c); g.box(-.05, 5.9, -.05, .05, 6, 2.1, 0x4d5a5c, { bottom: true }); g.box(-.16, 5.84, 1.5, .16, 5.98, 2.2, 0xd9d6c8, { bottom: true }); }),
    signal: mk(g => { g.tube([{ y: -.4, rx: .12 }, { y: 4.2, rx: .08 }], 5, 0x3b4143); g.cbox(0, 3.9, 0, .38, 1.15, .38, 0xe0a526); }),
    hydrant: mk(g => { g.tube([{ y: -.2, rx: .16 }, { y: .5, rx: .15 }, { y: .62, rx: .17 }, { y: .74, rx: .07 }], 6, 0xc8322b); g.cbox(0, .42, 0, .5, .13, .13, 0xe8c04a); }),
    bin: mk(g => { g.tube([{ y: -.2, rx: .27 }, { y: .85, rx: .32 }], 7, 0x3f6656); g.tube([{ y: .85, rx: .34 }, { y: 1, rx: .2 }], 7, 0x2c4a3f); }),
    mailbox: mk(g => { g.box(-.28, .3, -.24, .28, 1.15, .24, 0x2f6f86); g.box(-.24, 1.15, -.18, .24, 1.3, .18, 0x2f6f86); g.box(-.2, -.2, -.16, .2, .3, .16, 0x26282b); g.cbox(0, 1, .25, .36, .06, .03, 0x15262e); }),
    bench: mk(g => { for (const x of [-.8, .8]) g.box(x - .05, -.2, -.25, x + .05, .45, .2, 0x3b4143); for (const z of [-.16, 0, .16]) g.cbox(0, .47, z, 1.9, .05, .12, 0xa9744a); for (const y of [.65, .85]) g.cbox(0, y, -.26, 1.9, .13, .05, 0xa9744a); }),
    cone: mk(g => { g.cbox(0, .03, 0, .42, .06, .42, 0xd8431f); g.tube([{ y: .05, rx: .16 }, { y: .3, rx: .11 }, { y: .5, rx: .07 }, { y: .7, rx: .03 }], 6, i => i === 1 ? 0xf1ece0 : 0xd8431f); }),
    crate: mk(g => g.cbox(0, .5, 0, 1, 1, 1, 0xb08a5a)),
    pump: mk(g => { g.box(-.4, -.1, -.28, .4, 1.7, .28, 0xf4efe2); g.box(-.41, 1.1, -.29, .41, 1.5, .29, 0x26282b, { noTop: true }); g.box(-.42, 1.7, -.3, .42, 1.95, .3, 0xf1b81f, { bottom: true }); }),
    umbrella: mk(g => { g.at(0, 0, 0, 0, .12); g.tube([{ y: -.4, rx: .04 }, { y: 2.2, rx: .03 }], 4, 0xf1ece0); g.tube([{ y: 1.8, rx: 1.35 }, { y: 2.35, rx: .06 }], 8, (i, a) => Math.round(a / TAU * 8) % 2 ? 0xd8431f : 0xf6f1e4); g.reset(); g.box(.7, .05, -.9, 1.5, .1, 1, 0x2f7f94); }),
    palm: mk(g => {
      let x = 0; for (let i = 0; i < 5; i++) { const n = x + .12 + i * .05; g.tube([{ y: i * 1.25 - .4, rx: .19 - i * .018, x }, { y: i * 1.25 + .85, rx: .165 - i * .018, x: n }], 5, i % 2 ? 0x9a7a56 : 0x876848, false); x = n; }
      for (let k = 0; k < 8; k++) { const a = k / 8 * TAU, s = Math.sin(a), c = Math.cos(a), q = 5.9, w = .42; const P = (d, y, o) => [x + s * d + c * o, q + y, c * d - s * o]; const col = k % 2 ? 0x5f8c3c : 0x4d7a35; g.quad(P(.05, 0, -.1), P(.05, 0, .1), P(1.5, .45, w), P(1.5, .45, -w), col); g.quad(P(.05, 0, .1), P(.05, 0, -.1), P(1.5, .45, -w), P(1.5, .45, w), shade(col, .7)); g.tri(P(1.5, .45, -w), P(1.5, .45, w), P(3, -.8, 0), col); g.tri(P(1.5, .45, w), P(1.5, .45, -w), P(3, -.8, 0), shade(col, .7)); }
      g.cbox(x, 5.7, 0, .45, .3, .45, 0x7a4f2c);
    }),
    tree: mk(g => { g.tube([{ y: -.5, rx: .22 }, { y: 2.2, rx: .15 }], 5, 0x6f4f36); g.tube([{ y: 1.9, rx: .9 }, { y: 2.8, rx: 1.75 }, { y: 4.1, rx: 1.5 }, { y: 5.2, rx: .45 }], 7, (i, a) => [0x47702f, 0x5c8a3a, 0x72a348, 0x7fb04f][Math.max(0, i)] || 0x72a348); }),
    pine: mk(g => { g.tube([{ y: -.6, rx: .2 }, { y: 1.4, rx: .16 }], 5, 0x5e4330); for (let i = 0; i < 3; i++) g.tube([{ y: 1.1 + i * 1.5, rx: 1.7 - i * .42 }, { y: 3.3 + i * 1.5, rx: .12 }], 7, i % 2 ? 0x3f6b46 : 0x365f40); }),
  };
})();

// ---------- helicopter and pier wheel ----------
function makeHeli() {
  const g = new GB(); g.loft([[-1.6, .5, 1.5, .5, .5], [-.8, .1, 1.9, .85, .7], [.8, 0, 1.9, .9, .7], [1.9, .2, 1.1, .55, .35]], 0x24365c, 0x2d4474);
  g.quad([-.62, .95, 1.95], [.62, .95, 1.95], [.6, 1.8, 1], [-.6, 1.8, 1], 0x8fb4c0); g.loft([[-5, 1.1, 1.4, .1], [-1.4, .8, 1.4, .25]], 0x24365c); g.box(-.05, 1.2, -5.1, .05, 2.4, -4.5, 0xf2efe6);
  for (const x of [-.8, .8]) { g.cbox(x, -.45, 0, .08, .08, 3, 0x2a2a2e); g.cbox(x, -.2, .7, .06, .5, .06, 0x2a2a2e); g.cbox(x, -.2, -.7, .06, .5, .06, 0x2a2a2e); }
  const root = new THREE.Object3D(); root.rotation.order = 'YXZ'; root.add(new THREE.Mesh(g.build(), MAT.vc));
  const r = new GB(); r.cbox(0, 2.1, 0, 9, .04, .28, 0x1c1c1e); r.cbox(0, 2.1, 0, .28, .04, 9, 0x1c1c1e); r.cbox(0, 1.95, 0, .16, .4, .16, 0x1c1c1e);
  const rotor = new THREE.Mesh(r.build(), MAT.vc); root.add(rotor);
  return { root, rotor };
}
function makeWheel() {
  const root = new THREE.Object3D(), g = new GB(), R = 11, N = 10;
  for (const z of [-1, 1]) for (let k = 0; k < N; k++) {
    const a = k / N * TAU, b = (k + 1) / N * TAU, m = (a + b) / 2, L = 2 * R * Math.sin(Math.PI / N);
    g.at(Math.cos(m) * R * .985, Math.sin(m) * R * .985, z, 0, 0, m); g.cbox(0, 0, 0, .22, L, .22, k % 2 ? 0xf6f1e4 : 0xd8431f);
    g.at(Math.cos(a) * R / 2, Math.sin(a) * R / 2, z, 0, 0, a); g.cbox(0, 0, 0, R, .12, .12, 0xf6f1e4);
  }
  g.at(0, 0, 0, 0, Math.PI / 2); g.tube([{ y: -1.4, rx: .8 }, { y: 1.4, rx: .8 }], 8, 0xf1b81f); g.reset();
  const spin = new THREE.Object3D(); spin.add(new THREE.Mesh(g.build(), MAT.vc)); root.add(spin);
  const cabins = Array.from({ length: N }, (_, k) => { const c = new GB(), col = [0xc8322b, 0x2f7f94, 0xe0a526, 0x5d7f56][k % 4]; c.cbox(0, -1.7, 0, 1.6, .9, 1.4, col); c.tube([{ y: -.7, rx: 1.1 }, { y: -.1, rx: .1 }], 6, 0xf6f1e4); c.cbox(.7, -1, 0, .06, 1, .06, 0x555555); c.cbox(-.7, -1, 0, .06, 1, .06, 0x555555); const m = new THREE.Mesh(c.build(), MAT.vc); spin.add(m); m.position.set(Math.cos(k / N * TAU) * R, Math.sin(k / N * TAU) * R, 0); return m; });
  const s = new GB(); for (const z of [-1.8, 1.8]) for (const x of [-1, 1]) { s.at(x * 3, -6.6, z, 0, 0, x * .43); s.cbox(0, 0, 0, .4, 14.4, .4, 0x2f7f94); } root.add(new THREE.Mesh(s.build(), MAT.vc));
  return { root, spin, cabins };
}
