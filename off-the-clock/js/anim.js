'use strict';
// Character animation. Feet and hands are placed first, then the joints are solved to reach them, so
// feet stay planted while the body travels over them. Actions change instantly underneath, and the
// difference from the old pose fades out on top, which keeps movement crisp without popping.

const JOINTS = ['hips', 'torso', 'head', 'aL', 'fL', 'aR', 'fR', 'tL', 'sL', 'tR', 'sR', 'ftL', 'ftR', 'hand'];
const L_THIGH = .44, L_SHIN = .4, ANKLE = .0775, L_UPPER = .29, L_FORE = .31, HIP = .93;
const aV = new THREE.Vector3(), aV2 = new THREE.Vector3(), aX = new THREE.Vector3(), aY = new THREE.Vector3(), aZ = new THREE.Vector3();
const aQ = new THREE.Quaternion(), aQ2 = new THREE.Quaternion(), aE = new THREE.Euler(0, 0, 0, 'YXZ'), aM = new THREE.Matrix4();
const wave = (t, a, b, c) => smooth((t - a) / (b - a)) * (1 - smooth((t - (c ?? b)) / Math.max(.01, 1 - (c ?? b))));   // rise by b, hold to c, gone by 1
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

// Place an ankle at (x,y,z) in body space (feet at y 0, z forward). s is 1 for the left leg, -1 for the right.
function legTo(t, s, x, y, z, pitch, splay = .12) {
  const th = s > 0 ? 'tL' : 'tR', sh = s > 0 ? 'sL' : 'sR', ft = s > 0 ? 'ftL' : 'ftR', h = t.hips;
  aV.set(x - t.pos[0], y - t.pos[1], z - t.pos[2]).applyQuaternion(aQ.setFromEuler(aE.set(h[0], h[1], h[2])).invert()); aV.x -= s * .092; aV.y += .02;
  const D = clamp(aV.length(), .3, L_THIGH + L_SHIN - .004); aV.setLength(D);
  const ck = clamp((D * D - L_THIGH ** 2 - L_SHIN ** 2) / (2 * L_THIGH * L_SHIN), -1, 1), k = Math.acos(ck), A = L_THIGH + L_SHIN * ck, B = L_SHIN * Math.sin(k);
  const sz = Math.asin(clamp(aV.x / Math.max(A, .15), -.8, .8)), rx = angDiff(0, Math.atan2(aV.z, aV.y) - Math.atan2(-B, -A * Math.cos(sz)));
  t[th] = [rx, 0, sz]; t[sh] = [k, 0, 0]; t[ft] = [clamp(pitch - (h[0] + rx + k), -1.1, 1.3), s * splay, -sz - h[2]];
}
// Put a hand at p in torso space, elbow swung towards `pole`.
function armTo(t, s, p, pole = [s * .7, -1, -.35]) {
  const d = aV.set(p[0] - s * .235, p[1] - .47, p[2]), D = clamp(d.length(), .12, L_UPPER + L_FORE - .003); d.setLength(D);
  const a = (L_UPPER ** 2 - L_FORE ** 2 + D * D) / (2 * D), hgt = Math.sqrt(Math.max(0, L_UPPER ** 2 - a * a)), n = aV2.copy(d).divideScalar(D);
  aX.set(...pole); aX.addScaledVector(n, -aX.dot(n)).normalize();
  const u = aY.copy(n).multiplyScalar(a).addScaledVector(aX, hgt).divideScalar(L_UPPER), w = aZ.copy(d).addScaledVector(u, -L_UPPER).divideScalar(L_FORE), c = clamp(u.dot(w), -1, 1);
  w.addScaledVector(u, -c); if (w.lengthSq() < 1e-6) w.set(0, 0, 1).addScaledVector(u, -u.z); w.normalize(); u.negate(); aX.crossVectors(u, w);
  aE.setFromRotationMatrix(aM.makeBasis(aX, u, w), 'YXZ'); t[s > 0 ? 'aL' : 'aR'] = [aE.x, aE.y, aE.z]; t[s > 0 ? 'fL' : 'fR'] = [-Math.acos(c), 0, 0];
}
// Turn the wrist so whatever is in the right hand points along pitch and yaw in torso space.
function pointHand(t, pitch, yaw = 0) {
  aQ.setFromEuler(aE.set(...t.aR)).multiply(aQ2.setFromEuler(aE.set(...t.fR))).invert().multiply(aQ2.setFromEuler(aE.set(-Math.PI / 2 - pitch, yaw, 0)));
  aE.setFromQuaternion(aQ, 'YXZ'); t.hand = [aE.x, aE.y, aE.z];
}

const stride = v => .8 + .32 * v;   // metres covered by a full left-right cycle
function gait(t, h, a, sp) {
  const st = h.style, run = smooth((sp - 2.3) / 2.6), dash = smooth((sp - 5.2) / 2.8), S = stride(sp), B = lerp(lerp(.62, .35, run), .27, dash), ph = h.phase / TAU, half = S * B / 2;
  const dx = a.lx ?? 0, dz = a.lz ?? 1, back = dz < -.3 ? -1 : 1, c = (k, o = 0) => Math.cos(TAU * (ph * k - o));
  // Walking vaults over the standing leg; running drops into it and springs out.
  const bob = lerp(.02 * c(2, B), -.042 * c(2, B), run) * st.bounce;
  t.pos = [lerp(.022, .008, run) * Math.cos(TAU * (ph - B / 2)), HIP - lerp(.042, .1, run) - dash * .02 + bob, 0];
  t.hips = [lerp(.02, .12, run) + dash * .06, -c(1) * lerp(.1, .2, run) * back * Math.abs(dz), -Math.cos(TAU * (ph - B / 2)) * lerp(.045, .03, run)];
  for (const s of [1, -1]) {
    const p = (((ph + (s > 0 ? 0 : .5)) % 1) + 1) % 1; let f, y, pit;
    if (p < B) { const q = p / B; f = half * (1 - 2 * q); pit = lerp(-.3, 0, smooth(q / .18)) * (1 - run * .75) + smooth((q - .6) / .4) * lerp(.55, .8, run); y = pit > 0 ? Math.sin(pit) * .125 : -Math.sin(pit) * .05; }
    else { const q = (p - B) / (1 - B), e = lerp(q, smooth(q), .75); f = lerp(-half, half, e); y = Math.sin(Math.PI * q ** lerp(.85, .72, run)) * lerp(.075, .3, run) + dash * .1 * Math.sin(Math.PI * q) + (1 - smooth(q * 2)) * .06; pit = lerp(lerp(.55, .8, run) + run * .5 * Math.sin(Math.PI * Math.min(1, q * 1.6)), -.3 + run * .2, smooth(q)); }
    if (back < 0) pit = -pit * .5;
    legTo(t, s, s * lerp(.095, .055, run) + dx * f, ANKLE + y + (a.gy ? a.gy[s > 0 ? 0 : 1] : 0), dz * f - run * .07 - dash * .05, pit, .1 * (1 - run));
  }
  const L = c(1, .03), A = lerp(.4, .85, run) * st.swing + dash * .2, lean = lerp(.03, .1, run) + dash * .08 + st.stoop;
  t.torso = [lean + Math.cos(TAU * ph * 2) * .015, c(1) * lerp(.14, .32, run) * back, Math.cos(TAU * (ph - B / 2)) * .03];
  t.aL = [L * A * back - run * .1, 0, lerp(.09, .16, run)]; t.aR = [-L * A * back - run * .1, 0, -lerp(.09, .16, run)];
  t.fL = [-lerp(.22, 1.5, run) - Math.max(0, -L) * lerp(.28, .3, run), run * -.2, 0]; t.fR = [-lerp(.22, 1.5, run) - Math.max(0, L) * lerp(.28, .3, run), run * .2, 0];
  t.head = [-(t.hips[0] + t.torso[0]) * .85, -(t.hips[1] + t.torso[1]), 0];
}
function stand(t, h, a, T) {
  const sd = h.seed, sway = Math.sin(T * .43 + sd) * .7 + Math.sin(T * .19 + sd * 2) * .5, br = Math.sin(T * 1.7 + sd);
  const turn = clamp(h.turn * .12, -1, 1), hop = Math.abs(h.turn) > 1.1 ? Math.sin(T * 13) : 0;   // little steps while turning on the spot
  t.pos = [sway * .03, HIP - .022 - Math.abs(sway) * .008 - (a.crouch || 0), -.01]; t.hips = [0, sway * .05, -sway * .035];
  t.torso = [.02 + br * .014 + h.style.stoop + (a.crouch || 0) * 1.5, -sway * .04 + turn * .2, sway * .045]; const g = a.gy || [0, 0];
  legTo(t, 1, .115 + (a.crouch || 0) * .08, ANKLE + g[0] + Math.max(0, hop) * .05, .035, 0, .22); legTo(t, -1, -.115 - (a.crouch || 0) * .08, ANKLE + g[1] + Math.max(0, -hop) * .05, -.03, 0, .22);
  t.aL = [.02 - sway * .02, 0, .1 + br * .012]; t.aR = [.02 + sway * .02, 0, -.1 - br * .012]; t.fL = [-.22, 0, 0]; t.fR = [-.24, 0, 0]; t.head = [-t.torso[0] * .7, 0, 0];
}
const POLE_IN = s => [s * .5, -1, .05];
// Small things people do with nothing to do. e is how far into the gesture they are.
const FIDGETS = {
  shades: [1.7, (t, e, q) => { armTo(t, -1, mix3([-.27, -.1, .06], [-.1, .755 + Math.sin(q * 16) * .006, .17], e), [-1, -.5, .1]); t.head[0] += e * .1; }],
  watch: [2, (t, e) => { armTo(t, 1, mix3([.27, -.1, .06], [.02, .3, .27], e), [1, -.35, 0]); t.head[0] += e * .42; t.head[1] += e * .16; }],
  neck: [2.2, (t, e, q) => { t.head[2] += Math.sin(q * TAU) * .32 * e; t.head[0] += Math.sin(q * Math.PI) * .12; t.torso[1] += Math.sin(q * TAU) * .08; }],
  cuffs: [2.1, (t, e, q) => { const k = Math.sin(q * 22) * .02; armTo(t, 1, mix3([.27, -.1, .06], [.05, .13, .3], e), POLE_IN(1)); armTo(t, -1, mix3([-.27, -.1, .06], [.03, .17 + k, .32], e), POLE_IN(-1)); t.head[0] += e * .3; }],
};

function poseHuman(h, a, dt) {
  const T = performance.now() / 1000, sp = a.speed || 0, t = { pos: [0, HIP, 0] }; for (const j of JOINTS) t[j] = [0, 0, 0];
  // Turning and speeding up, measured from what the body actually did
  if (a.yaw != null && dt > 0) { h.turn = damp(h.turn, h.yaw == null ? 0 : clamp(angDiff(h.yaw, a.yaw) / dt, -8, 8), 10, dt); h.yaw = a.yaw; }
  if (dt > 0) { h.acc = damp(h.acc, clamp((sp - h.sp) / dt, -20, 20), 9, dt); h.sp = sp; }
  let key, look = a.look || 0;
  if (a.swim) h.phase += dt * (3.4 + sp * 1.5); else h.phase += TAU * sp * dt / stride(sp);
  const gun = a.gun, armed = gun && !a.swim && !a.down && !a.sit;

  if (a.sit) {
    key = 'sit'; const w = (a.steer || 0) * 2.6; t.pos = [0, .43, 0]; t.torso = [-.16, -(a.steer || 0) * .12, (a.steer || 0) * .12]; t.head = [.12, -(a.steer || 0) * .8, -(a.steer || 0) * .1];
    legTo(t, 1, .13, .25, .62, -.35, .1); legTo(t, -1, -.11, .24 - (a.gas ? .012 : 0), .64, a.gas ? .02 : -.3, .05);
    for (const s of [1, -1]) { const g = (s > 0 ? .35 : Math.PI - .35) - w; armTo(t, s, [Math.cos(g) * .17, .27 + Math.sin(g) * .13, .43 + Math.sin(g) * .07], [s * .8, -1, 0]); }
    if (a.wire) { key = 'wire'; const j = Math.sin(T * 13) * .015; t.torso = [.34, .08, 0]; t.head = [.42, 0, 0]; armTo(t, 1, [.1 + j, -.02, .4]); armTo(t, -1, [-.02 - j, -.02, .4]); }   // both hands under the dash
  } else if (a.ride) {   // passenger seat
    key = 'ride'; t.pos = [0, .43, 0]; t.torso = [-.14, .06, 0]; t.head = [.1, look, 0]; legTo(t, 1, .11, .25, .6, -.3, .1); legTo(t, -1, -.11, .25, .58, -.3, .1); armTo(t, 1, [.14, .02, .3]); armTo(t, -1, [-.14, .02, .28]);
  } else if (a.bench) {
    key = 'bench'; const b = Math.sin(T * 1.6 + h.seed) * .012; t.pos = [0, .56, -.04]; t.torso = [-.13 + b, 0, Math.sin(h.seed * 9) * .05]; t.head = [.1, look, 0]; legTo(t, 1, .13, ANKLE, .42, 0, .15); legTo(t, -1, -.13, ANKLE, .37, 0, .15);
    if (h.seed > 3) { armTo(t, 1, [.14, .02, .3]); armTo(t, -1, [-.13, .02, .28]); } else { armTo(t, 1, [.62, .4, -.12], [.4, -1, -.6]); armTo(t, -1, [-.13, .02, .28]); }
  } else if (a.lie) {   // flat out on a towel
    key = 'lie'; const b = Math.sin(T * 1.3 + h.seed) * .01; t.pos = [0, .17, -.1]; t.hips = [-1.5, 0, 0]; t.torso = [.02 + b, 0, 0]; t.head = [.12, Math.sin(h.seed * 5) * .5, 0]; t.tL = [-.55, 0, .1]; t.sL = [1, 0, 0]; t.tR = [-.03, 0, -.1]; t.sR = [.05, 0, 0]; t.ftL = [-.3, 0, 0]; t.ftR = [.3, 0, 0];
    armTo(t, 1, [.12, .72, -.1], [1, 0, 0]); armTo(t, -1, [-.3, -.1, .02], [-1, 0, 0]);
  } else if (a.down) {
    const up = a.rise || 0, f = Math.min(1, (a.flail || 0) / 9);
    if (up > 0) {   // gather the feet, push off one hand, stand
      key = 'rise'; const c = Math.sin(Math.PI * up); stand(t, h, { crouch: .38 * c }, T); t.torso[0] = .25 + c * .5; armTo(t, -1, mix3([-.27, -.08, .1], [-.34, .02, .24], c)); armTo(t, 1, mix3([.27, -.08, .1], [.2, .06, .34], c)); t.head[0] = -.2;
    } else {
      key = 'down'; const q = T * 10.5 + h.seed * 9, s = (n, m) => Math.sin(q * n + m) * f, face = a.prone ? 1 : 0;
      t.pos = [0, HIP - .03, 0]; t.hips = [s(.7, 2) * .25, 0, .05]; t.torso = [s(.6, 2) * .4, .1, -.08]; t.head = [face ? -.25 : .1, .55, 0];
      t.aL = [-.35 - f * .6 + s(1, 0) * 1.3 - face * 1.9, 0, 1.05 + s(.8, 1) * .6]; t.aR = [-.15 - f * .7 + s(1.1, 2) * 1.3, 0, -1.2 + s(.7, 3) * .6]; t.fL = [-.6 + s(1.3, 1) * .6, 0, 0]; t.fR = [-.35 + s(1.2, 4) * .6, 0, 0];
      t.tL = [-.35 * (1 - face) - f * .2 + s(.9, 2) * .8, 0, .2]; t.tR = [-f * .2 + s(1, 5) * .8, 0, -.14]; t.sL = [.7 + s(1.1, 3) * .7, 0, 0]; t.sR = [.15 + f * .5 + s(.9, 1) * .5, 0, 0]; t.ftL = [.5, .2, 0]; t.ftR = [.45, -.3, 0];
    }
  } else if (a.swim) {
    const p = h.phase * .5, move = smooth((sp - .4) / 1.2); key = move > .5 ? 'crawl' : 'tread';
    if (key === 'crawl') {   // front crawl: arms windmill half a turn apart, body rolls to breathe
      const r = Math.sin(p); t.pos = [0, 1.17, -.1]; t.hips = [1.32, 0, 0]; t.torso = [-.1, r * .42, 0]; t.head = [-.75, -r * .3 + (r > .6 ? -.6 : 0), 0];
      const armS = (s, o) => { const q = p + o, up = Math.cos(q); t[s > 0 ? 'aL' : 'aR'] = [-Math.PI / 2 - q, 0, s * (.12 + Math.max(0, -Math.sin(q)) * .25)]; t[s > 0 ? 'fL' : 'fR'] = [-.25 - Math.max(0, -Math.sin(q)) * .9, 0, 0]; }; armS(1, 0); armS(-1, Math.PI);
      const k = Math.sin(h.phase * 1.7); t.tL = [k * .24, 0, .04]; t.tR = [-k * .24, 0, -.04]; t.sL = [.12 + Math.max(0, k) * .25, 0, 0]; t.sR = [.12 + Math.max(0, -k) * .25, 0, 0]; t.ftL = t.ftR = [.7, 0, 0];
    } else {
      const s = Math.sin(p * 1.5), c = Math.cos(p * 1.5); t.pos = [0, HIP + s * .02, 0]; t.hips = [.18, 0, 0]; t.head = [-.2, look * .6, 0];
      armTo(t, 1, [.42 + s * .13, .33 + c * .04, .24], [1, -.6, -.6]); armTo(t, -1, [-.42 - s * .13, .33 - c * .04, .24], [-1, -.6, -.6]); t.tL = [-.75 + s * .3, 0, .35]; t.tR = [-.75 - s * .3, 0, -.35]; t.sL = [1 + c * .45, 0, 0]; t.sR = [1 - c * .45, 0, 0]; t.ftL = t.ftR = [.4, 0, 0];
    }
  } else if (a.air) {
    // Knee drives up on the way up, legs reach for the ground on the way down, arms wheel in a long fall.
    key = 'air'; const u = clamp((a.vy || 0) / 5, -1, 1), rise = smooth(u * .5 + .5), fast = smooth((-(a.vy || 0) - 7) / 5), w = Math.sin(T * 11) * fast, fwd = Math.min(1, sp / 6);
    t.pos = [0, HIP - .04, 0]; t.hips = [.08 + fwd * .1, 0, 0]; t.torso = [lerp(-.05, .2, rise) + fwd * .08, 0, w * .1]; t.head = [-.1 + (1 - rise) * .3, look, 0];
    legTo(t, 1, .1, lerp(.12, .46, rise), lerp(.16, .3, rise) + w * .1, lerp(-.1, .35, rise)); legTo(t, -1, -.1, lerp(.1, .2, rise), lerp(-.1, -.34, rise) * (.4 + fwd * .6) - w * .1, lerp(.25, .9, rise));
    t.aL = [lerp(-.3, -1.1, rise) + w * .9, 0, lerp(.95, .45, rise) + fast * .4]; t.aR = [lerp(-.3, .5, rise) - w * .9, 0, -lerp(.95, .45, rise) - fast * .4]; t.fL = [-.7, 0, 0]; t.fR = [-.8, 0, 0];
  } else if (sp > .3) { key = 'move'; gait(t, h, a, sp); if (Math.abs(look) > .05) t.head[1] += look * .6; }
  else {
    key = 'idle'; stand(t, h, a, T); t.head[1] += look;
    if (a.fold) { key = 'fold'; armTo(t, -1, [.13, .25, .185], [-.9, -1, .25]); armTo(t, 1, [-.13, .31, .2], [.9, -1, .25]); t.torso[0] -= .04; }
    if (a.talk) { key = 'talk'; const q = T * 1.9 + h.seed * 7, on = smooth(Math.sin(T * .55 + h.seed * 3) * 2 + .3), g = Math.sin(q) * .5 + Math.sin(q * 1.7) * .5; armTo(t, 1, mix3([.27, -.08, .1], [.24 + g * .07, .16 + Math.abs(g) * .1, .3], on)); armTo(t, -1, mix3([-.27, -.08, .1], [-.22 + g * .06, .13 + Math.abs(Math.cos(q)) * .12, .29], on)); t.head[0] += Math.sin(q * 1.3) * .07; t.head[1] += Math.sin(T * .4 + h.seed) * .3; }
    if (a.cower) { key = 'cower'; const s = Math.sin(T * 17) * .012; t.pos = [0, .5, -.1]; t.hips = [.35, 0, 0]; t.torso = [.62 + s, 0, 0]; t.head = [.45, s * 3, 0]; legTo(t, 1, .16, ANKLE, .1, 0, .3); legTo(t, -1, -.16, ANKLE + .05, -.16, .6, .1); armTo(t, 1, [.07, .76, .06], [1, 0, .6]); armTo(t, -1, [-.07, .74, .07], [-1, 0, .6]); }
    if (a.handsUp) { key = 'handsUp'; const s = Math.sin(T * 9 + h.seed) * .012; armTo(t, 1, [.33 + s, .86, .12], [1, 0, -.2]); armTo(t, -1, [-.33 - s, .86, .12], [-1, 0, -.2]); t.torso[0] -= .05; }
    if (a.eat > 0) armTo(t, 1, [.07, .56 + Math.sin(T * 14) * .025, .2], [1, -.6, .2]);
    if (a.hail) { key = 'hail'; const w = Math.sin(T * 7); armTo(t, -1, [-.42 + w * .12, .98, .1], [-1, .2, 0]); t.torso[2] -= .07; t.head[0] -= .08; }
  }

  // ---------- things the arms do on top of the legs ----------
  if (armed && !a.air) {
    const lean = t.hips[0] + t.torso[0], b = Math.sin(h.phase * 2) * .012 * Math.min(1, sp), rc = a.recoil || 0;
    if (a.aim) {
      key += 'aim' + gun; t.torso[1] = -t.hips[1]; t.torso[2] = -t.hips[2]; const p = (a.pitch || 0) + lean * .9; t.head = [-lean - (a.pitch || 0) * .5, 0, gun === 'pistol' ? 0 : -.12];
      const at = (x, y, z) => { const k = z - rc * .07; return [x, y + Math.sin(p) * k + rc * .03 + b, Math.cos(p) * k]; };
      if (gun === 'pistol') { armTo(t, -1, at(-.045, .52, .5)); armTo(t, 1, at(.0, .5, .47)); } else if (gun === 'smg') { armTo(t, -1, at(-.13, .42, .24), [-1, -.7, 0]); armTo(t, 1, at(-.07, .41, .5 - (a.pump || 0) * .13), [.6, -1, 0]); } else { armTo(t, -1, at(-.21, .47, .22), [-1, -.8, 0]); armTo(t, 1, at(-.14, .45, .42), [.6, -1, 0]); }
      pointHand(t, p + rc * (gun === 'smg' ? .1 : .3), gun === 'pistol' ? .02 : 0); t.torso[0] -= rc * .06;
    } else if (gun === 'smg') { key += 'low'; t.torso[1] *= .5; armTo(t, -1, [-.17, .17 + b, .2], [-1, -.6, -.3]); armTo(t, 1, [.07, .1 + b, .31], [1, -.7, 0]); pointHand(t, -.55, .75); }
    else if (gun === 'launcher') { key += 'low'; t.torso[1] *= .4; armTo(t, -1, [-.23, .43 + b, .2], [-1, -1, 0]); pointHand(t, .22 + lean, 0); t.head[2] += .08; }
    else if (sp < 2.4) { t.fR = [-.35, 0, 0]; }
    if (a.reload > 0) {   // tip the gun up, strip the old magazine, fetch a new one from the belt, slap it home
      key += 'load'; const q = a.reload, e = smooth(q / .12) * (1 - smooth((q - .88) / .12)), belt = wave(q, .22, .45, .55), hit = Math.sin(clamp((q - .76) / .1, 0, 1) * Math.PI) * .04, L = gun === 'launcher';
      const R = L ? [-.22, .4, .2] : [-.12, .3 + hit, .3], g = L ? [-.1, .5, .02] : [-.03, .24 + hit, .36]; armTo(t, -1, mix3(a.aim ? R : [-.2, .1, .2], R, e), [-1, -.7, -.2]); armTo(t, 1, mix3(mix3(g, [.2, 0, .12], belt), g, q > .75 ? 1 : 0), [1, -.7, -.1]); pointHand(t, L ? .3 : .5, L ? 0 : .3); t.head = [.28 * e, .1, 0]; t.torso[1] = -t.hips[1];
    }
  }
  if (a.guard && !armed && !a.air && !a.down && !a.sit && !a.swim) {   // boxing guard, then whichever strike is under way
    key += 'guard'; const b = Math.sin(T * 6.5) * .012, q = 1 - (a.punch || 0), on = a.punch > 0, e = on ? (q < .32 ? smooth(q / .32) : 1 - smooth((q - .32) / .68)) : 0, wind = on && q < .16 ? Math.sin(q / .16 * Math.PI) : 0, n = on ? a.combo % 3 : -1;
    if (sp <= .3) { t.pos[1] -= .05 + b; legTo(t, 1, .13, ANKLE, .17 + (n === 1 ? 0 : e * .06), 0, .1); legTo(t, -1, -.14, ANKLE + e * .02, -.17, n === 1 ? e * .5 : 0, .3); }
    t.torso[1] = -.28 + (n === 0 ? -.3 * e + wind * .15 : n === 1 ? .95 * e - wind * .2 : n === 2 ? .35 * e : 0); t.torso[0] += .1 + e * .1; t.head = [-.12, -t.torso[1] - t.hips[1], 0];
    let gl = [.1, .52 + b, .26], gr = [-.12, .5 - b, .2]; const ty = t.torso[1] + t.hips[1], cy = Math.cos(ty), sy = Math.sin(ty), ahead = (x, y, z) => [x * cy - z * sy, y, x * sy + z * cy];   // straight ahead of the feet, whichever way the chest is turned
    if (n === 0) gl = mix3(gl, ahead(.03, .54, .72), e); if (n === 1) gr = mix3(gr, ahead(0, .55, .72), e); if (n === 2) { gl = mix3(gl, [.3, .4, .2], e); gr = mix3(gr, [-.36, .26, .05], e); }
    armTo(t, 1, gl, [1, -1, -.1]); armTo(t, -1, gr, [-1, -1, -.1]);
    if (n === 2) { const k = e, c = Math.sin(Math.PI * Math.min(1, q * 1.7)) * .3; t.pos[2] += k * .05; t.torso[0] -= k * .42; legTo(t, -1, -.05, lerp(ANKLE, .74, k) + c * (1 - k) * .4, lerp(-.17, .78, k), -k * .9, 0); key += 'kick'; }   // front kick finishes the combo
  }
  if (a.reach != null) { key += 'reach'; const e = a.reach, s = a.side || 1; armTo(t, s, mix3([s * .27, -.05, .1], [s * .1, .2, .5], e)); t.torso[0] += e * .22; t.head[0] += e * .2; }
  if (h.prop === 'phone' && (key === 'idle' || key === 'move')) { armTo(t, -1, [-.05, .3, .3], [-1, -1, 0]); t.head = [.42, t.head[1] - .06, 0]; }
  if (h.prop === 'bag' && key === 'move') { t.aR = [t.aR[0] * .35, 0, -.13]; t.fR = [-.06, 0, 0]; }
  if (h.prop === 'pockets' && (key === 'idle' || (key === 'move' && sp < 2.4))) { const b = Math.sin(h.phase) * .02; armTo(t, 1, [.21, -.02 - b, .1], [1, 0, -1]); armTo(t, -1, [-.21, -.02 + b, .1], [-1, 0, -1]); }

  // Fidgets, only for whoever is asked to have them
  if (a.fidget && (key === 'idle' || key === 'fold')) {
    h.fidT -= dt; if (h.fidT <= 0 && !h.fid) { h.fid = pick(['shades', 'shades', 'watch', 'neck', 'cuffs']); h.fidQ = 0; }
    if (h.fid) { const [len, f] = FIDGETS[h.fid]; h.fidQ += dt / len; f(t, wave(h.fidQ, 0, .3, .68), h.fidQ); key += h.fid; if (h.fidQ >= 1) { h.fid = null; h.fidT = rand(3.5, 7); } }
  } else { h.fid = null; h.fidT = Math.max(h.fidT, 2.5); }

  if (key.startsWith('move') || key.startsWith('idle')) {   // bank into turns, lean with acceleration
    h.bank = damp(h.bank, clamp(-h.turn * sp * .011, -.24, .24), 9, dt); const p = clamp(h.acc * .012, -.2, .16); t.torso[2] += h.bank * .7; t.torso[0] += p; t.head[2] -= h.bank * .5; t.head[0] -= p * .6;
  }
  if (a.flinch > 0) { const f = Math.sin(Math.min(1, a.flinch) * Math.PI) * .5; t.torso[0] -= f * .5 * (a.hitZ ?? 1); t.torso[1] += f * .7 * h.flSide; t.head[0] -= f * .5; t.aL[2] += f * .5; t.aR[2] -= f * .5; }

  // ---------- fade from the previous action ----------
  if (h.key !== key) { for (const j of JOINTS) { const r = h[j].rotation, o = h.off[j], q = t[j]; if (h.key == null) { o[0] = o[1] = o[2] = 0; continue; } o[0] = angDiff(q[0], r.x); o[1] = angDiff(q[1], r.y); o[2] = angDiff(q[2], r.z); } const p = h.hips.position; if (h.key != null) h.offP = [p.x - t.pos[0], p.y - t.pos[1], p.z - t.pos[2]]; h.key = key; }
  const k = Math.exp(-(a.punch > 0 ? 26 : a.down ? 9 : 12) * dt);
  for (const j of JOINTS) { const o = h.off[j], q = t[j]; o[0] *= k; o[1] *= k; o[2] *= k; h[j].rotation.set(q[0] + o[0], q[1] + o[1], q[2] + o[2]); }
  const o = h.offP; o[0] *= k; o[1] *= k; o[2] *= k; h.hips.position.set(t.pos[0] + o[0], t.pos[1] + o[1], t.pos[2] + o[2]);
}

// How far the ground under each foot sits above or below the body, for kerbs and hills.
function footGround(p) {
  const s = Math.sin(p.yaw), c = Math.cos(p.yaw), at = k => clamp(W.ground(p.x + c * .1 * k, p.z - s * .1 * k, p.y + .1) - p.y, -.22, .22); return [at(1), at(-1)];
}

// ---------- car doors ----------
const doors = [];
function openDoor(c, side, len = 1) {
  const old = doors.find(d => d.c === c && d.side === side); if (old) { old.t = Math.min(old.t, .2); old.len = len; return; }
  const s = c.s, z1 = s.cab[3] - .12, z0 = z1 - 1.12, y0 = s.lo[1][1] + .07, y1 = s.lo[1][2] - .015, X = s.W / 2 + .02, g = new GB(), col = s.cop ? 0xf2efe6 : c.color, root = new THREE.Object3D(), hinge = new THREE.Object3D();
  g.box(side > 0 ? -.03 : -.03, y0, z0 - z1, .03, y1, 0, col, { bottom: true }); g.cbox(side * .035, y1 - .12, z0 - z1 + .14, .02, .03, .14, 0xb9bcc0);
  const v = new GB(), a = [side * (X + .004), y0, z0], b = [side * (X + .004), y0, z1], d = [side * (X + .004), y1, z1], e = [side * (X + .004), y1, z0]; if (side > 0) v.quad(b, a, e, d, 0x15110f); else v.quad(a, b, d, e, 0x15110f);
  hinge.position.set(side * (X + .03), 0, z1); hinge.add(new THREE.Mesh(g.build(), MAT.vc)); root.add(new THREE.Mesh(v.build(), MAT.vc), hinge); c.m.body.add(root); doors.push({ c, side, t: 0, len, root, hinge });
}
function updateDoors(dt) {
  for (let i = doors.length - 1; i >= 0; i--) {
    const d = doors[i]; d.t += dt; const q = d.t / d.len; if (q >= 1 || d.c.gone || d.c.dead) { d.c.m.body.remove(d.root); d.root.traverse(o => o.geometry && o.geometry.dispose()); doors.splice(i, 1); continue; }
    d.hinge.rotation.y = -d.side * 1.05 * smooth(q / .22) * (1 - smooth((q - .72) / .26));
  }
}
