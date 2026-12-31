'use strict';
// Who lives where: how people dress in each town, the gangs of Blackwash, Harp City's doors, and the jet at Lanter.

const crew = (n, f) => Array.from({ length: n }, () => ({ ...randomPerson(), skirt: null, open: null, ...f() }));
const LOOKS = {
  // Loud shirts, sun hats, sensible shoes
  middel: crew(12, () => ({ jacket: pick([0xff7a4a, 0x35b8c8, 0xf6d04a, 0xf2f2ea, 0xe85a8a, 0x7ac85a]), open: Math.random() < .5 ? 0xf6f1e4 : null, short: true, hat: Math.random() < .6 ? pick([0xf1ece0, 0xe9d8a8, 0xe2463a, 0x2f7f94]) : null, legs: pick([0xc9b48a, 0xe9e4da, 0x6f86a0]) })),
  // Out for the night
  harp: [...crew(9, () => ({ jacket: pick([0x1f1a26, 0x5b2a5e, 0x8c2f55, 0x23365e, 0x2a2c30, 0xe9e4da]), short: false, hat: null, legs: pick([0x17171c, 0x2a2430, 0x3a2a3a]), boots: 0x121216 })),
    // Hustlers: a hat, a suit you can hear, and somewhere they would like you to go
    ...[[0x6a2a8a, 0x5a2278], [0xc8322b, 0xa8281f], [0xe0a526, 0xc08a1a], [0x1f8f7a, 0x187564]].map(([jacket, legs]) => ({ ...randomPerson(), skirt: null, open: 0x17131c, short: false, hustler: true, hat: jacket, jacket, legs, boots: 0xf1ece0 }))],
  york: crew(8, () => ({ jacket: pick([0x6a6256, 0x5a5f66, 0x7a5a4a, 0x4f5a4a, 0x8a7f70]), legs: pick([0x3a3a3e, 0x54483c, 0x46505c]) })),
  black: crew(8, () => ({ jacket: pick([0x2a2f38, 0x4a3a30, 0x35443c, 0x5a3230]), hat: Math.random() < .5 ? pick([0x22262c, 0x3a4a3c, 0x6a2a24]) : null, short: Math.random() < .3, legs: pick([0x23262c, 0x3a342c]), boots: 0x1a1512 })),
  step: crew(8, () => ({ jacket: pick([0xb8ab94, 0x8f9aa3, 0xc9bfae, 0x9a917f]), short: false, hat: null, legs: pick([0x6a6458, 0x7f7a70]), boots: 0x3a2a20 })),
};
const localLook = (x, z) => { const t = W.townAt(x, z, 30), l = t && LOOKS[t.id]; return pick(l && Math.random() < .78 ? l : PEOPLE); };
const thug = () => pick(LOOKS.black);
const DOORMEN = crew(3, () => ({ hair: null, hat: null, long: false, short: false, jacket: 0x141418, legs: 0x101013, boots: 0x0c0c0e })), bouncer = () => pick(DOORMEN);

// ---------- Blackwash ----------
function armThug(p, gun) { p.gun = gun; p.h.hand.add(new THREE.Mesh(WEAPON_GEO[gun], MAT.vc)); }
function rally(p) { for (const q of peds) if (q.gang && !q.dead && q.state !== 'down' && dist2(q.x, q.z, p.x, p.z) < 200) { q.state = 'fight'; q.cd = Math.max(q.cd, rand(.5, 1.4)); } }
const LINES = ['You lost, sunshine?', 'Nice glasses. Hand them over.', 'This is our dock.', 'Nobody asked for a haircut advert.', 'Wrong pier, pal.'];
// Stand too close for too long and it becomes a fight. Some corners let it go.
function sizeUp(p, d, dt, a) {
  if (d < 14) a.look = clamp(angDiff(p.yaw, Math.atan2(P.x - p.x, P.z - p.z)), -1.1, 1.1); if (p.easy == null) p.easy = p.lead && !p.gun && Math.random() < .35;
  if (!p.lead || p.easy) return; const close = d < 6 && !P.car && !G.over && Math.abs(P.y - p.y) < 2; p.nerve = clamp((p.nerve || 0) + (close ? dt : -dt), 0, 3);
  if (close && !p.said && p.nerve > .3) { p.said = true; toast(pick(LINES)); } if (p.nerve > 2.1) { p.nerve = 0; rally(p); } else if (p.nerve === 0) p.said = false;
}
function thugShoot(p, d, dt, a) {
  a.aim = true; a.pitch = Math.atan2(P.y - p.y, d); a.recoil = p.kick = Math.max(0, (p.kick || 0) - dt * 6); p.yaw += angDiff(p.yaw, Math.atan2(P.x - p.x, P.z - p.z)) * Math.min(1, 7 * dt); if (p.cd > 0) return;
  p.kick = 1; p.cd = p.gun === 'shotgun' ? rand(2.4, 3.4) : rand(1.3, 2.3); copShot(p.x + Math.sin(p.yaw) * .7, p.y + 1.4, p.z + Math.cos(p.yaw) * .7, clamp(.34 - d * .01 - P.sp * .03, .06, .34), p.gun === 'shotgun' ? clamp(10 - d * .6, 3, 9) : 4, p.gun);
}

// ---------- Harp City ----------
const NIGHTS = ['Lipstick on the turtleneck. No further questions.', 'Ben woke up with one sock and a phone number.', 'What happens in Harp City is on the receipt.', 'Ben remembers a harp solo and very little else.', 'Three hours gone. Good band, sticky floor.', 'They played his song. Twice.', 'Somebody taught Ben to dance. It did not take.', 'Ben lost a shoe, then found a different one.'];
for (const d of W.doors) DEALS.push({ x: d.x, z: d.z, y: d.y, r: 1.7, deal: true, ...(d.kind === 'club' ? { label: 'Cover charge', cost: 20, verb: 'ENTER', act: night } : { label: 'One pull', cost: 10, verb: 'PLAY', act: slots }) });
function night() {
  if (heatLevel()) return toast('Not with sirens behind you, friend.'); if (G.cash < 20) return toast(`You're $${20 - G.cash} short.`);
  G.cash -= 20; P.hp = 100; P.bleed = P.wet = 0; heal(P.h); G.hour = (G.hour + 3) % 24; AUDIO.cash(); toast(pick(NIGHTS)); save();
}
function slots() {
  if (G.cash < 10) return toast(`You're $${10 - G.cash} short.`); const r = Math.random(), win = r < .008 ? 300 : r < .058 ? 50 : r < .21 ? 20 : 0;
  G.cash += win - 10; win ? AUDIO.cash() : AUDIO.pick(); toast(win === 300 ? 'Three golden picks. $300.' : win ? `Pays $${win}.` : pick(['Two harps and a lemon.', 'So close. Not really.', 'The house says thank you.'])); save();
}

// ---------- Lanter International ----------
// One jet, forever: in from the west, stop, turn round, wait, out over the sea again.
const JET = (() => { const g = new GB(); W.airliner(g, 0xf4f1e6, 0xc8322b); const m = new THREE.Mesh(g.build(), MAT.vc); m.rotation.order = 'YXZ'; scene.add(m); return { m, x: 0, y: 0, z: W.RUNWAY.z, v: 0, yaw: 0, pitch: 0, on: false, thrust: 0, t: 40 }; })();
const JET_LAP = 128;
function flyJet(t) {   // where it is at a moment in its lap
  const A = -930, B = -440, V = 56, roll = 2 * (B - A) / V, inn = 20; let x, y = 0, yaw = Math.PI / 2, pitch = 0, v = 0, thrust = .35;
  if (t < inn) { x = A - (inn - t) * V; y = Math.max(0, (inn - t) * 6.2 - 2); pitch = y > 0 ? .06 : .02; v = V; thrust = .5; }
  else if ((t -= inn) < roll) { v = V * (1 - t / roll); x = A + t * V - t * t * V / roll / 2; thrust = .8 * (1 - t / roll) + .25; }
  else if ((t -= roll) < 9) { x = B; yaw = lerp(Math.PI / 2, -Math.PI / 2, smooth(t / 9)); }
  else if ((t -= 9) < 28) { x = B; yaw = -Math.PI / 2; thrust = t > 23 ? .9 : .22; }
  else if ((t -= 28) < roll) { x = B - t * t * V / roll / 2; v = V * t / roll; yaw = -Math.PI / 2; thrust = 1; pitch = .16 * smooth((t - roll + 3) / 3); }
  else if ((t -= roll) < 26) { x = A - t * V; y = Math.min(t * 3, 9) * t * .5; yaw = -Math.PI / 2; pitch = .16; v = V; thrust = 1; }
  else return null;
  return { x, y, yaw, pitch, v, thrust };
}
const PATTER = ['Psst. Want to see my G string? Came off a harp.', 'Lonely, handsome? So is the bar.', 'Best pluckers in the state, friend.', 'Come in. Take your jacket off. Only the jacket.', 'First one is free. Nobody stops at one.', 'You look like a man with a loose string.', 'Go on. Your mother will never know.'];
let patterT = 0;
// Hustlers have a word with anybody walking past.
function hustle() {
  if (G.t < patterT || P.car || G.over || G.mode !== 'play' || heatLevel()) return; patterT = G.t + .5; const t = W.townAt(P.x, P.z); if (!t || t.id !== 'harp') return;
  const h = peds.find(p => p.h.look.hustler && !p.dead && (p.state === 'walk' || p.state === 'hang') && dist2(p.x, p.z, P.x, P.z) < 20); if (!h) return; patterT = G.t + 22; if (h.state === 'walk') h.pause = 2.5; toast(`"${pick(PATTER)}"`);
}
function updateLocals(dt) {
  hustle();
  JET.t = (JET.t + dt) % JET_LAP; const s = flyJet(JET.t), at = s && W.RUNWAY.at(s.x, W.RUNWAY.z), d = s ? dist2(...at, P.x, P.z) : 1e9; JET.on = !!s && d < 900 * 900; JET.m.visible = JET.on; if (!JET.on) return;
  Object.assign(JET, s); [JET.x, JET.z] = at; JET.yaw += W.RUNWAY.f.turn; JET.y += .04; JET.m.position.set(JET.x, JET.y, JET.z); JET.m.rotation.set(-JET.pitch, JET.yaw, 0);
  if (JET.y > 9 || d > 170 * 170) return; const fx = Math.sin(JET.yaw), fz = Math.cos(JET.yaw), go = [fx * JET.v, fz * JET.v];
  const struck = (o, r) => { const dx = o.x - JET.x, dz = o.z - JET.z, f = dx * fx + dz * fz, q = -dx * fz + dz * fx; return o.y < JET.y + 5 && ((Math.abs(q) < 1.9 + r && Math.abs(f) < 17 + r) || (Math.abs(Math.abs(q) - 5.6) < .9 + r && f > -.5 - r && f < 4 + r)) ? [f, q] : null; };
  const shove = (o, h, r) => { const k = Math.sign(h[1]) || 1, e = k * (2 + r) - h[1]; if (Math.abs(h[1]) < 2 + r) { o.x += -fz * e; o.z += fx * e; } };
  if (!P.car && P.down <= 0) { const h = struck(P, .4); if (h) { if (JET.v > 5) { knockPlayer(go[0] * .5 + rand(-4, 4) * fz, go[1] * .5 - rand(-4, 4) * fx); hurtPlayer(JET.v * 1.6); AUDIO.crash(.6, P.x, P.z); } shove(P, h, .4); } }
  for (const c of cars) { const h = struck(c, 1); if (!h) continue; if (JET.v > 5 && !(c.jetT > G.t)) { c.jetT = G.t + 1; disturb(c, 9); c.awake = true; c.vx += go[0] * .6 + rand(-7, 7) * fz; c.vz += go[1] * .6 - rand(-7, 7) * fx; c.vy = 4; c.yawV += rand(-4, 4); c.hp -= JET.v; AUDIO.crash(1, c.x, c.z); G.shake = Math.max(G.shake, .4); } shove(c, h, 1); }
  for (const p of peds) if (!p.dead && p.state !== 'down' && JET.v > 5 && struck(p, .4)) hitPed(p, 90, go[0] * .5, go[1] * .5 + rand(-3, 3), 'jet', true, {});
}
