'use strict';
// Blood, wounds and severed limbs. Everything here is skipped when SET.gore is off.

const REDS = [0x8f1010, 0x6b0a0a, 0xa81818];
const splatTex = seed => canvasTex(32, 32, g => {
  const r = makeRng(seed), a = [r() * 6, r() * 6, r() * 6], dots = Array.from({ length: 9 }, () => { const t = r() * TAU, d = 10 + r() * 4; return [16 + Math.cos(t) * d, 16 + Math.sin(t) * d, .8 + r() * 1.3]; }); g.clearRect(0, 0, 32, 32);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const dx = x - 15.5, dy = y - 15.5, t = Math.atan2(dy, dx), d = Math.hypot(dx, dy), R = 9 + Math.sin(t * 3 + a[0]) * 1.8 + Math.sin(t * 5 + a[1]) * 1.6 + Math.sin(t * 9 + a[2]) * 1.2;
    if (d < R || dots.some(q => Math.hypot(x - q[0], y - q[1]) < q[2])) { g.fillStyle = d > R - 1.6 ? '#560707' : (x * 7 + y * 13) % 11 < 2 ? '#8a1212' : '#730b0b'; g.fillRect(x, y, 1, 1); }
  }
});
const holeTex = canvasTex(8, 8, g => { g.clearRect(0, 0, 8, 8); g.fillStyle = '#8d877c'; g.fillRect(2, 1, 4, 6); g.fillRect(1, 2, 6, 4); g.fillStyle = '#1a1714'; g.fillRect(3, 3, 2, 2); });
const ND = 72, HOLE = 3, decals = [splatTex(11), splatTex(23), splatTex(37), holeTex].map(map => {
  const im = new THREE.InstancedMesh(flat(1, 1), new THREE.MeshLambertMaterial({ map, transparent: true, alphaTest: .5, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), ND);
  im.frustumCulled = false; for (let i = 0; i < ND; i++) setInst(im, i, 0, -300, 0); scene.add(im); return { im, n: 0, list: [] };
});
const dN = new THREE.Vector3();
function putDecal(o) {
  Q.setFromUnitVectors(UP, dN.set(...o.n)); Q2.setFromAxisAngle(UP, o.rot); Q.multiply(Q2);
  o.d.im.setMatrixAt(o.i, M4.compose(V3.set(o.x, o.y, o.z), Q, S3.set(o.s * (o.w || 1), 1, o.s))); o.d.im.instanceMatrix.needsUpdate = true;
}
function decal(layer, o) { const d = decals[layer]; o.d = d; o.i = d.n++ % ND; o.rot = o.rot ?? rand(0, TAU); d.list[o.i] = o; putDecal(o); return o; }
function groundSplat(x, y, z, s, o = {}) {
  if (!SET.gore) return; const g = W.ground(x, z, y + .4); if (g < W.SEA + .05 || y - g > 6) return; const e = .3, sx = (W.ground(x + e, z, g + .4) - W.ground(x - e, z, g + .4)) / (2 * e), sz = (W.ground(x, z + e, g + .4) - W.ground(x, z - e, g + .4)) / (2 * e), ok = Math.abs(sx) < .6 && Math.abs(sz) < .6, l = ok ? Math.hypot(sx, 1, sz) : 1;
  return decal(o.layer ?? Math.floor(rand(0, 3)), { x, y: g + .035, z, s, n: ok ? [-sx / l, 1 / l, -sz / l] : [0, 1, 0], ...o });
}
// Follow a line until it meets something solid and mark it there, flat against whatever it hit.
function wallMark(x, y, z, d, max, s, layer) {
  const t = W.ray(x, y, z, ...d, max); if (t >= max - .02) return; const h = Math.hypot(d[0], d[2]) || 1, sx = d[2] / h * .12, sz = -d[0] / h * .12, a = W.ray(x + sx, y, z + sz, ...d, max + 1), b = W.ray(x, y + .12, z, ...d, max + 1); if (Math.abs(a - t) > .8 || Math.abs(b - t) > .8) return;
  aV.set(sx + d[0] * (a - t), d[1] * (a - t), sz + d[2] * (a - t)); aV2.set(d[0] * (b - t), .12 + d[1] * (b - t), d[2] * (b - t)); aV.cross(aV2).normalize(); if (aV.x * d[0] + aV.y * d[1] + aV.z * d[2] > 0) aV.negate();
  return decal(layer ?? Math.floor(rand(0, 3)), { x: x + d[0] * t + aV.x * .035, y: y + d[1] * t + aV.y * .035, z: z + d[2] * t + aV.z * .035, s, n: [aV.x, aV.y, aV.z] });
}
function clearGore() { for (const d of decals.slice(0, 3)) { d.list = []; for (let i = 0; i < ND; i++) setInst(d.im, i, 0, -300, 0); d.im.instanceMatrix.needsUpdate = true; } }

const dripOn = q => { if (Math.random() < .3) groundSplat(q.x, q.y, q.z, rand(.12, .34)); };
function spray(x, y, z, dx, dz, n, v, up = 1.6) {
  if (!SET.gore) return; const fl = W.ground(x, z, y) + .02;
  for (let i = 0; i < n; i++) { const k = rand(.2, 1) * v; puff(x, y, z, { vx: dx * k + rand(-1, 1), vy: rand(-.4, 1) * up, vz: dz * k + rand(-1, 1), g: 11, s: rand(.06, .15), life: 1.4, c: pick(REDS), fl, on: dripOn }); }
  puff(x, y, z, { c: 0x8f1010, s: .25, grow: 1.4, life: .22, a: .75, vx: dx, vz: dz });
}
const WOUND = (() => { const g = new GB(); g.cbox(0, 0, 0, .075, .09, .05, 0x5c0808); g.cbox(.02, -.07, 0, .03, .1, .045, 0x7c0e0e); return g.build(); })();
const STUMP = (() => { const g = new GB(); g.cbox(0, 0, 0, .12, .07, .12, 0x7c0e0e); g.cbox(0, 0, 0, .045, .11, .045, 0xe2d6bf); return g.build(); })();
const CHUNKS = [[.12, .08, .1], [.07, .07, .14], [.09, .05, .06]].map(([x, y, z], i) => { const g = new GB(); g.cbox(0, 0, 0, x, y, z, REDS[i]); if (i === 1) g.cbox(0, 0, .06, .03, .03, .1, 0xe2d6bf); return g.build(); });
function wound(h, part, x, y, z) { h.wounds = h.wounds || []; if (h.wounds.length > 7) return; const m = new THREE.Mesh(WOUND, MAT.vc); m.position.set(x, y, z); h[part].add(m); h.wounds.push(m); }
function heal(h) { for (const m of h.wounds || []) m.parent.remove(m); h.wounds = []; }

function fling(m, vx, vy, vz, t) {
  const old = flying.filter(f => f.gib); if (old.length > 44) old[0].t = 0;
  scene.add(m); flying.push({ m, vx, vy, vz, wx: rand(-9, 9), wz: rand(-9, 9), t, gib: true });
}
function chunks(x, y, z, vx, vz, n, v) { for (let i = 0; i < n; i++) { const m = new THREE.Mesh(pick(CHUNKS), MAT.vc); m.position.set(x, y, z); fling(m, vx + rand(-v, v), rand(1, v * 1.2), vz + rand(-v, v), rand(8, 13)); } }
function sever(p, j, vx, vz) {
  unskin(p.h); const h = p.h, part = h[j], par = part.parent; h.lost = h.lost || new Set(); if (h.lost.has(j) || (j[0] === 'f' && j !== 'ftL' && j !== 'ftR' && h.lost.has('a' + j[1])) || (j[0] === 's' && h.lost.has('t' + j[1]))) return; h.lost.add(j);
  h.root.updateMatrixWorld(true); const s = new THREE.Mesh(STUMP, MAT.vc), box = new THREE.Object3D(); s.position.copy(part.position); part.getWorldPosition(box.position); par.getWorldQuaternion(box.quaternion); par.add(s);
  par.remove(part); part.position.set(0, 0, 0); box.add(part); const q = box.position; spray(q.x, q.y, q.z, vx * .2, vz * .2, 10, 3, 3); fling(box, vx * .7 + rand(-2, 2), rand(3, 6), vz * .7 + rand(-2, 2), 22);
}
function popHead(p, vx, vz) {
  unskin(p.h); const h = p.h; h.lost = h.lost || new Set(); if (h.lost.has('head')) return; h.lost.add('head'); h.root.updateMatrixWorld(true); h.head.getWorldPosition(V3); const { x, y, z } = V3;
  h.head.visible = false; const s = new THREE.Mesh(STUMP, MAT.vc); s.position.copy(h.head.position); h.torso.add(s); spray(x, y + .15, z, vx * .5, vz * .5, 26, 4, 4); chunks(x, y + .15, z, vx * .5, vz * .5, 6, 2.6); p.spurt = 1.6;
}
// i says what did it: {gun, head, d} for a bullet, {car: speed}, {boom: 0..1} or {fist: true}.
function gore(p, i, vx, vz, dmg) {
  if (!SET.gore) return; const l = Math.hypot(vx, vz) || 1, dx = vx / l, dz = vz / l, y = i.y ?? p.y + (p.state === 'down' ? .3 : 1.15);
  if (i.fist) { if (p.hp < 34) { spray(p.x, p.y + 1.62, p.z, dx, dz, 5, 2.5); if (p.hp < 20) wound(p.h, 'head', rand(-.05, .05), .1, .1); } }
  else {
    spray(p.x + dx * .1, y, p.z + dz * .1, dx, dz, Math.round(clamp(dmg * .3, 5, 24)), i.gun ? 5 : 4, 2.4); groundSplat(p.x + dx * rand(.4, 1.5), p.y, p.z + dz * rand(.4, 1.5), rand(.4, .95)); AUDIO.squelch(p.x, p.z);
    if (i.gun) { wallMark(p.x, y, p.z, [dx, rand(-.12, .06), dz], 3.4, rand(.7, 1.4)); const f = dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw) > 0 ? -1 : 1; if (i.head) wound(p.h, 'head', rand(-.05, .05), rand(.16, .22), f * .1); else for (let k = 0; k < (i.gun === 'shotgun' ? 4 : 1); k++) wound(p.h, 'torso', rand(-.12, .12), rand(.1, .42), f * .12); }
  }
  p.bleed = i.fist ? 2 : 9;
  if (!p.dead || p.torn) return; const limb = () => pick(['aL', 'aR', 'fL', 'fR', 'tL', 'tR', 'sL', 'sR']);
  const big = i.gun === 'shotgun' || i.gun === 'revolver' || i.gun === 'rifle';
  if (i.boom > .3) { p.torn = true; const n = i.boom > .6 ? 4 : 2; for (let k = 0; k < n; k++) sever(p, limb(), vx * 1.2, vz * 1.2); if (i.boom > .75) sever(p, 'head', vx, vz); chunks(p.x, p.y + 1, p.z, vx * .6, vz * .6, 8, 5); for (let k = 0; k < 4; k++) groundSplat(p.x + rand(-2, 2), p.y, p.z + rand(-2, 2), rand(.6, 1.5)); }
  else if (i.head) { p.torn = true; if (big) popHead(p, dx * 4, dz * 4); else p.spurt = 1; }
  else if (i.gun === 'shotgun' && i.d < 7 && Math.random() < .7) { p.torn = true; sever(p, limb(), dx * 8, dz * 8); chunks(p.x, y, p.z, dx * 4, dz * 4, 3, 2.5); }
  else if (i.car > 17) { p.torn = true; for (let k = 0; k < 3; k++) groundSplat(p.x + dx * rand(0, 6), p.y, p.z + dz * rand(0, 6), rand(.7, 1.5)); if (Math.random() < .55) sever(p, limb(), vx * .8, vz * .8); }
}
function bleedTick(p, dt) {
  if (p.spurt > 0) { p.spurt -= dt; if (SET.gore) { p.h.torso.getWorldPosition(V3); aV.set(0, .6, 0).applyQuaternion(p.h.torso.getWorldQuaternion(Q)); if (Math.random() < .7) spray(V3.x + aV.x, V3.y + aV.y, V3.z + aV.z, aV.x, aV.z, 1, 2.4, 3.4); } }
  if (p.dead && !p.pool && Math.hypot(p.vx, p.vz) < .6 && p.y <= W.ground(p.x, p.z, p.y) + .1) { p.pool = true; if (SET.gore) { const k = (p.prone ? 1 : -1) * 1.05; groundSplat(p.x + Math.sin(p.yaw) * k, p.y, p.z + Math.cos(p.yaw) * k, .3, { to: p.torn ? rand(1.9, 2.8) : rand(1.3, 2) }); } }
  if (p.bleed > 0 && !p.dead) { p.bleed -= dt; p.drip = (p.drip || 0) - dt; if (p.drip <= 0) { p.drip = rand(.25, .6); if (SET.gore) groundSplat(p.x + rand(-.15, .15), p.y, p.z + rand(-.15, .15), rand(.1, .24)); } }
}
function bloodyCar(c, v) { if (!SET.gore) return; c.gore = (c.gore || 0) + 1; if (c.gore > 6) return; for (let k = 0; k < (v > 14 ? 3 : 1); k++) { const m = new THREE.Mesh(WOUND, MAT.vc); m.scale.set(rand(2, 5), rand(1.2, 2.6), 1); m.position.set(rand(-.6, .6), rand(.5, .72), c.s.L / 2 + .005); c.m.body.add(m); } }
// Boots that have been through a puddle leave prints for a while.
function bootprint(p, left) {
  if (!SET.gore) return; if (!p.wet || p.wet < 6) for (const d of decals.slice(0, 3)) for (const o of d.list) if (o && !o.w && o.s > .55 && dist2(o.x, o.z, p.x, p.z) < o.s * o.s * .1 && Math.abs(o.y - p.y) < .3) { p.wet = 14; break; }
  if (p.wet > 0) { p.wet--; const k = left ? .1 : -.1; groundSplat(p.x + Math.cos(p.yaw) * k, p.y, p.z - Math.sin(p.yaw) * k, .3 * (.55 + p.wet / 30), { w: .42, rot: p.yaw }); }
}
function updateGore(dt) { for (const d of decals) for (const o of d.list) if (o && o.to && o.s < o.to) { o.s = Math.min(o.to, o.s + dt * (o.to - o.s + .12) * .55); putDecal(o); } }
