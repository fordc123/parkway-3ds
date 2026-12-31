'use strict';
// Convenience stores, diners, food carts, vending machines and cash machines.

const GOODS = {
  cola: { name: 'Zoom Cola', cost: 5, hp: 15, zoom: 30, say: 'Zoom Cola. Legs like pistons for half a minute.' },
  can: { name: 'Zoom Cola', cost: 4, hp: 10, zoom: 20, say: 'Zoom Cola, ice cold.' },
  snack: { name: 'Egg sandwich', cost: 8, hp: 40, say: 'Best before a date nobody can read.' }, coffee: { name: 'Coffee', cost: 4, hp: 25, say: 'Coffee. Better.' },
  burger: { name: 'The Foreman burger', cost: 14, hp: 100, say: 'The Foreman. Everything on it.' }, pie: { name: 'Slice of pie', cost: 7, hp: 40, say: 'Cherry pie. Worth the trip.' },
  dog: { name: 'Hot dog', cost: 6, hp: 35, say: 'Hot dog, extra mustard.' }, taco: { name: 'Two tacos', cost: 7, hp: 45, say: 'Two tacos. Neither survived.' }, ice: { name: 'Ice cream', cost: 5, hp: 25, say: 'Strawberry. No regrets.' },
};
function eat(id) {
  const g = GOODS[id]; if (P.hp >= 100 && !g.zoom) return toast('Ben is full.'); if (G.cash < g.cost) return toast(`You're $${g.cost - G.cash} short.`);
  G.cash -= g.cost; P.hp = Math.min(100, P.hp + g.hp); if (g.zoom) P.zoom = G.t + g.zoom; P.eat = 1.3; AUDIO.cash(); toast(g.say); save();
}
function scratch() {
  if (G.cash < 5) return toast(`You're $${5 - G.cash} short.`); G.cash -= 5; const r = Math.random(), win = r < .004 ? 250 : r < .03 ? 50 : r < .13 ? 10 : r < .33 ? 5 : 0;
  G.cash += win; if (win > 5) AUDIO.cash(); else AUDIO.pick(); toast(win > 5 ? `Scratchcard pays $${win}.` : win ? 'Money back.' : 'Nothing. Try the next one.'); save();
}

// ---------- the places ----------
const POSTS = [], DEALS = [];
const uniform = (hat, jacket) => ({ ...pick(PEOPLE), hat, jacket, open: null, skirt: null });
const deal = (x, z, y, id, r = 1.5, o = {}) => DEALS.push({ x, z, y, r, deal: true, label: GOODS[id].name, cost: GOODS[id].cost, act: () => eat(id), ...o });
for (const s of W.stores) {
  s.empty = -999; s.alarm = 0; const [cx, cz] = s.at(...s.clerk), mart = s.kind === 'mart'; s.post = { x: cx, z: cz, y: s.y, yaw: s.yaw + (mart ? -Math.PI / 2 : 0), look: () => mart ? uniform(0x1f7f86, 0x1f7f86) : uniform(0xf4efe2, 0xf4efe2), store: s }; POSTS.push(s.post);
  for (const [id, lx, lz] of s.deals) {
    const [x, z] = s.at(lx, lz);
    if (id === 'till') DEALS.push({ x, z, y: s.y, r: 1.5, deal: true, label: 'Rob the till', cost: 0, verb: 'ROB', when: () => P.weapon !== 'fists' && !s.rob && G.t - s.empty > 240, act: () => rob(s) });
    else if (id === 'scratch') DEALS.push({ x, z, y: s.y, r: 1.3, deal: true, label: 'Scratchcard', cost: 5, act: scratch });
    else deal(x, z, s.y, id);
  }
  // People shopping, or sat in the booths
  const face = (l, yaw) => { const [x, z] = s.at(...l); return { x, z, y: s.y, yaw: s.yaw + yaw }; };
  const r = makeRng(Math.round(s.x * 7 + s.z * 3) >>> 0);
  for (const [lx, lz, yaw] of [...s.browse, ...s.seats]) if (r.chance(s.kind === 'mart' ? .7 : .55)) { const f = face([lx, lz], yaw); HANGS.push({ ...f, pose: s.kind === 'mart' ? 'browse' : 'bench', indoors: true, who: [[0, 0, f.yaw]] }); }
}
for (const c of W.carts) { const [x, z] = c.at(0, -.95), [dx, dz] = c.at(0, 1.1), col = { dog: 0xc8322b, taco: 0x2f8f5b, ice: 0xe59ab0 }[c.kind]; POSTS.push({ x, z, y: c.y, yaw: c.yaw, look: () => uniform(col, 0xf4efe2) }); deal(dx, dz, c.y, c.kind, 1.7); }
for (const v of W.vending) { const [x, z] = v.at(0, 1); deal(x, z, v.y, 'can', 1.2); }

{   // Signs over the doors
  const sign = (name, bg, fg, line) => { const t = canvasTex(256, 32, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = line; g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3); g.fillStyle = fg; g.font = '900 25px "Arial Narrow",Impact,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, w / 2, h / 2 + 1, w - 14); }); return new THREE.MeshBasicMaterial({ map: t }); };
  const M = { mart: sign('PELICAN MART', '#1f7f86', '#fff6dd', '#f08a2c'), diner: sign('GULL & GRAVY DINER', '#c8322b', '#fff6dd', '#f4efe2') }, geo = new THREE.PlaneGeometry(9.6, 1.2);
  for (const s of W.stores) { const m = new THREE.Mesh(geo, M[s.kind]), [x, z] = s.at(0, 4.53); m.position.set(x, s.y + 3.5, z); m.rotation.y = s.yaw; scene.add(m); }
}

// ---------- clerks and vendors ----------
function staff() {
  for (const q of POSTS) {
    if (q.p && (q.p.gone || q.p.dead)) { if (q.p.dead) q.until = G.t + 150; q.p = null; }
    const d = dist2(q.x, q.z, P.x, P.z); if (q.p || d > 100 * 100 || G.t < (q.until || 0) || (q.until && d < 40 * 40)) continue;
    q.p = spawnPed(q.x, q.z, 'clerk', 'civ', q.look()); q.p.y = q.y; q.p.yaw = q.yaw; q.p.post = q; q.p.fear = 0; q.p.h.prop = null; if (q.p.h.held) q.p.h.held.visible = false;
  }
}
// Behind the counter: watch the customer, put the hands up for a gun, go back to work after.
function clerkThink(p, d, dt, a) {
  const q = p.post, s = q.store; p.fear = Math.max(0, p.fear - dt); if (P.aimT > 0 && P.weapon !== 'fists' && d < 9 && Math.abs(angDiff(P.yaw, Math.atan2(p.x - P.x, p.z - P.z))) < .5) p.fear = Math.max(p.fear, 2.5);
  const off = dist2(p.x, p.z, q.x, q.z); if (off > .09 && off < 9) { p.x = damp(p.x, q.x, 2, dt); p.z = damp(p.z, q.z, 2, dt); }
  const to = Math.atan2(P.x - p.x, P.z - p.z), near = d < 8 && !P.car; p.yaw += angDiff(p.yaw, near && Math.abs(angDiff(q.yaw, to)) < 1.2 ? to : q.yaw) * Math.min(1, 5 * dt);
  if ((s && s.rob) || p.fear > 0) a.handsUp = true; else if (near) a.talk = d < 3.2; if (near) a.look = clamp(angDiff(p.yaw, to), -.9, .9);
}

// ---------- robbing the till ----------
function rob(s) { s.rob = .01; AUDIO.pick(); toast(s.post.p ? 'Hands where I can see them. Stay close.' : 'Nobody is watching the till. Stay close.'); for (const p of peds) if (p.kind === 'civ' && !p.dead && !p.post && W.storeAt(p.x, p.z) === s) { p.state = 'cower'; p.fear = 14; } }
function updateRob(s, dt) {
  const [x, z] = s.at(s.deals.at(-1)[1], s.deals.at(-1)[2]);
  if (G.over || P.car || dist2(x, z, P.x, P.z) > 9 || P.down > 0) { s.rob = 0; s.empty = G.t - 225; if (!G.over) toast('You left the money behind.'); addHeat(.6); return; }
  if ((s.rob += dt / 3) < 1) return; const n = Math.round(rand(70, 190)); s.rob = 0; s.empty = G.t; s.alarm = G.t + 90; G.cash += n; AUDIO.cash(); toast(`$${n} from the till. Silent alarm, though.`); addHeat(1.35); save();
}

// ---------- cash machines ----------
const atmScreen = new THREE.PlaneGeometry(.6, .42), atmOn = new THREE.MeshBasicMaterial({ color: 0x7fe0c4 }), atmOff = new THREE.MeshBasicMaterial({ color: 0x141414 });
const ATMS = W.atms.map(m => { const s = new THREE.Mesh(atmScreen, atmOn), [x, z] = m.at(0, .315); s.position.set(x, m.y + 1.38, z); s.rotation.y = m.yaw; scene.add(s); return { ...m, hp: 130, back: 0, s }; });
function hitAtm(m, dmg) {
  if (m.hp <= 0) return; m.hp -= dmg; const [x, z] = m.at(0, .5); burst(6, x, m.y + 1.3, z, 3, { c: [0xffd27a, 0x7fe0c4], s: .09, life: .4, g: 8 }); AUDIO.spark(false); if (m.hp > 0) return;
  m.back = G.t + 300; m.s.material = atmOff; AUDIO.found(); addHeat(1.3); toast('Withdrawal approved.'); burst(22, x, m.y + 1.2, z, 4, { c: [0x8fbf7a, 0xb9d9a4], s: .16, life: 1.6, g: 5 });
  for (let k = 0; k < 4; k++) { const [a, b] = m.at(rand(-1.1, 1.1), rand(1.1, 2.3)), c = drop('cash', a, b, Math.round(rand(20, 45)), { y: m.y }); c.t = 60; }
}

function updateShops(dt) {
  staff(); P.eat = Math.max(0, (P.eat || 0) - dt);
  for (const s of W.stores) if (s.rob > 0) updateRob(s, dt);
  for (const m of ATMS) if (m.hp <= 0) { if (G.t > m.back && dist2(m.x, m.z, P.x, P.z) > 2500) { m.hp = 130; m.s.material = atmOn; } else if (Math.random() < dt * 2) puff(m.x, m.y + 1.9, m.z, { c: 0x4a4642, a: .5, s: .25, grow: .8, life: 1.4, vy: 1 }); }
  if (P.car || P.enter || G.over || P.swim) return; let best = G.offer ? 0 : 9;
  for (const d of DEALS) { const q = dist2(d.x, d.z, P.x, P.z); if (q < d.r * d.r && q < best && Math.abs(d.y - P.y) < 1.4 && (!d.when || d.when())) { best = q; G.offer = d; } }
}
