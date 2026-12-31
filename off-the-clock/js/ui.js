'use strict';
// Touch, keyboard, mouse and gamepad input; HUD, maps, menus.

const $ = id => document.getElementById(id);
const KEY = {}, TCH = { sx: 0, sy: 0, held: new Set() };
let lockLook = false;

// ---------- touch ----------
const stick = $('stick'), nub = $('nub');
function zone(el, down, move, up) {
  let id = null;
  el.addEventListener('pointerdown', e => { if (id !== null || (e.pointerType === 'mouse' && el.id === 'stickzone')) return; id = e.pointerId; try { el.setPointerCapture(id); } catch (x) { /* synthetic pointer */ } down(e); e.preventDefault(); });
  el.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
  const end = e => { if (e.pointerId === id) { id = null; up(e); } }; el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
}
let sx0 = 0, sy0 = 0; const RAD = 52;
function stickAt(x, y) { stick.style.left = x + 'px'; stick.style.top = y + 'px'; }
zone($('stickzone'), e => { sx0 = e.clientX; sy0 = e.clientY; stick.classList.add('on'); stickAt(sx0, sy0); }, e => {
  let dx = e.clientX - sx0, dy = e.clientY - sy0; const d = Math.hypot(dx, dy); if (d > RAD * 1.5) { sx0 += dx * (1 - RAD * 1.5 / d); sy0 += dy * (1 - RAD * 1.5 / d); stickAt(sx0, sy0); }
  const k = Math.min(1, RAD / (d || 1)); dx *= k; dy *= k; nub.style.transform = `translate(${dx}px,${dy}px)`; TCH.sx = dx / RAD; TCH.sy = -dy / RAD;
}, () => { TCH.sx = TCH.sy = 0; nub.style.transform = ''; stick.classList.remove('on'); stick.style.left = stick.style.top = ''; });
let lx0 = 0, ly0 = 0;
zone($('lookzone'), e => { lx0 = e.clientX; ly0 = e.clientY; if (e.pointerType === 'mouse') { if (G.mode === 'play' && !document.pointerLockElement) { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => { lockLook = true; }); } catch (x) { lockLook = true; } } if (e.button === 0) press('fire'); } }, e => {
  if (e.pointerType === 'mouse' && document.pointerLockElement) return; INP.lx += (e.clientX - lx0) * .0062; INP.ly += (e.clientY - ly0) * .005; lx0 = e.clientX; ly0 = e.clientY;
}, e => { if (e.pointerType === 'mouse') release('fire'); });
addEventListener('mousemove', e => { if (document.pointerLockElement) { INP.lx += e.movementX * .0024; INP.ly += e.movementY * .002; INP.mouse = true; } });
addEventListener('mousedown', e => { if (document.pointerLockElement && e.button === 0) press('fire'); }); addEventListener('mouseup', () => release('fire'));

function press(k) {
  if (G.mode !== 'play') return; TCH.held.add(k);
  if (k === 'fire') INP.firePress = true; if (k === 'jump') INP.jump = true; if (k === 'use') INP.use = true; if (k === 'spark') INP.spark = true;
  if (k === 'swap' && !P.car) cycleWeapon(); if (k === 'radio') { if (P.wire) return; if (P.car) AUDIO.nextStation(); else reloadGun(); }
}
function release(k) { TCH.held.delete(k); }
for (const b of document.querySelectorAll('[data-k]')) {
  const k = b.dataset.k; let id = null;
  b.addEventListener('pointerdown', e => { if (id !== null) return; id = e.pointerId; try { b.setPointerCapture(id); } catch (x) { /* synthetic pointer */ } b.classList.add('dn'); press(k); buzz(8); e.preventDefault(); e.stopPropagation(); });
  // Sliding a thumb off RUN sideways still turns the camera, so you can sprint and look with one hand.
  let px = 0, py = 0; b.addEventListener('pointermove', e => { if (e.pointerId !== id) return; if (px || py) if (k === 'run' || k === 'fire') { INP.lx += (e.clientX - px) * .0062; INP.ly += (e.clientY - py) * .005; } px = e.clientX; py = e.clientY; });
  const up = e => { if (e.pointerId === id) { id = null; px = py = 0; b.classList.remove('dn'); release(k); } }; b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
}
function dropAll() { TCH.held.clear(); for (const k in KEY) KEY[k] = false; document.querySelectorAll('.dn').forEach(b => b.classList.remove('dn')); }
addEventListener('contextmenu', e => e.preventDefault()); addEventListener('blur', dropAll);
document.addEventListener('visibilitychange', () => { if (document.hidden && G.mode === 'play') openPause(); });

// ---------- keyboard and gamepad ----------
addEventListener('keydown', e => {
  if (/INPUT|SELECT/.test(e.target.tagName) && e.code !== 'Escape') return; if (e.repeat) { if (G.mode === 'play' && /Space|Arrow/.test(e.code)) e.preventDefault(); return; }
  KEY[e.code] = true; if (G.mode === 'play') {
    if (/Space|Arrow|Tab/.test(e.code)) e.preventDefault();
    const m = { KeyF: 'use', KeyE: 'use', KeyQ: 'swap', KeyR: 'radio', Space: P.wire ? 'spark' : P.car ? null : 'jump' }[e.code]; if (m) { press(m); release(m); }
  }
  if (e.code === 'Escape' || e.code === 'KeyP' || e.code === 'KeyM') { if (G.mode === 'play') openPause(); else if (G.mode === 'pause') resume(); }
});
addEventListener('keyup', e => { KEY[e.code] = false; });
const padWas = {};
function readInput() {
  const h = k => TCH.held.has(k), k = c => KEY[c] ? 1 : 0;
  let x = TCH.sx, y = TCH.sy, run = h('run') || !!KEY.ShiftLeft || !!KEY.ShiftRight, gas = +h('gas'), brake = +h('brake'), hand = h('hand') || !!KEY.Space, fire = h('fire') || !!KEY.ControlLeft, horn = h('horn') || !!KEY.KeyH;
  const kx = k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft'), ky = k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown'); if (kx || ky) { const m = Math.hypot(kx, ky); x = kx / m; y = ky / m; }
  let steer = kx || (SET.steer === 'arrows' ? +h('right') - +h('left') : Math.sign(TCH.sx) * Math.max(0, Math.abs(TCH.sx) - .1) / .9); if (ky > 0) gas = 1; if (ky < 0) brake = 1;
  const pad = navigator.getGamepads && [...navigator.getGamepads()].find(p => p && p.connected && p.mapping === 'standard');
  if (pad) {
    const dz = v => Math.abs(v) < .16 ? 0 : v, b = i => pad.buttons[i] && pad.buttons[i].value > .2, edge = (i, fn) => { const v = b(i); if (v && !padWas[i]) fn(); padWas[i] = v; };
    if (dz(pad.axes[0]) || dz(pad.axes[1])) { x = dz(pad.axes[0]); y = -dz(pad.axes[1]); steer = x; } INP.lx += dz(pad.axes[2]) * .045; INP.ly += dz(pad.axes[3]) * .03;
    run = run || b(10) || b(2); if (P.car) { gas = Math.max(gas, pad.buttons[7].value); brake = Math.max(brake, pad.buttons[6].value); hand = hand || b(0) || b(5); horn = horn || b(10); }
    edge(0, () => press(P.wire ? 'spark' : P.car ? '' : 'jump')); edge(3, () => press('use')); edge(5, () => !P.car && press('swap')); edge(14, () => press('radio')); edge(9, () => G.mode === 'play' ? openPause() : G.mode === 'pause' && resume()); edge(7, () => { if (!P.car) INP.firePress = true; }); fire = fire || (!P.car && b(7)); TCH.held.delete('jump'); TCH.held.delete('spark'); TCH.held.delete(''); TCH.held.delete('use'); TCH.held.delete('swap'); TCH.held.delete('radio');
  }
  Object.assign(INP, { mx: x, my: y, run, gas, brake, hand, fire, horn, steer: clamp(steer, -1, 1) });
}

// ---------- maps ----------
const COL = { road: '#30343a', walk: '#a79f8f', grass: '#6f8f49', sand: '#dfc488', concrete: '#bdb5a3', plaza: '#c9ab88', dirt: '#a8855c', rock: '#8b8071' };
const MS = .6, mapImg = document.createElement('canvas'); mapImg.width = (W.X1 - W.X0) * MS; mapImg.height = (W.Z1 - W.Z0) * MS;
{
  const g = mapImg.getContext('2d'), rect = (x0, z0, x1, z1) => g.fillRect(Math.floor((x0 - W.X0) * MS), Math.floor((z0 - W.Z0) * MS), Math.ceil((x1 - x0) * MS) + 1, Math.ceil((z1 - z0) * MS) + 1);
  { const t = document.createElement('canvas'), w = t.width = mapImg.width >> 1, h = t.height = mapImg.height >> 1, U = 2 / MS, q = t.getContext('2d'), im = q.createImageData(w, h), px = new Map(); for (const k in COL) px.set(k, rgb(parseInt(COL[k].slice(1), 16)).map(v => v * 255));
    for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) { const x = W.X0 + (a + .5) * U, z = W.Z0 + (b + .5) * U, y = W.terrain(x, z), c = y < W.SEA ? y < -3.5 ? [43, 116, 136] : [66, 150, 166] : px.get(W.surfaceAt(x, z)) || px.get('road'), l = y > 1 ? clamp(1 + (y - W.terrain(x + 7, z + 7)) * -.06, .74, 1.24) : 1, o = (b * w + a) * 4; im.data[o] = c[0] * l; im.data[o + 1] = c[1] * l; im.data[o + 2] = c[2] * l; im.data[o + 3] = 255; }
    q.putImageData(im, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(t, 0, 0, mapImg.width, mapImg.height); }
  g.fillStyle = '#7f7363'; const shape = l => { g.beginPath(); l.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo']((x - W.X0) * MS, (z - W.Z0) * MS)); g.fill(); }; W.footprints.forEach(shape);
  g.fillStyle = '#9a7a56'; for (const [a, b, w] of [[34, 156, 7], [156, 178, 13]]) shape([[-w, a], [w, a], [w, b], [-w, b]].map(([x, z]) => W.bend(W.pierX + x, W.zs[8] + z)));
}
const mini = $('mini'), mg = mini.getContext('2d'); mini.width = mini.height = 132;
const dot = (g, x, y, r, c) => { g.fillStyle = '#111'; g.fillRect(x - r - 1, y - r - 1, r * 2 + 2, r * 2 + 2); g.fillStyle = c; g.fillRect(x - r, y - r, r * 2, r * 2); };
const letter = (g, x, y, s, bg, fg = '#fff', z = 13) => { dot(g, x, y, z / 2, bg); g.fillStyle = fg; g.font = `700 ${z - 3}px Arial,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y + 1); };
const PLACES = () => [...W.clinics.map(p => [p, 'C', '#0f7a6c']), ...W.stations.map(p => [p, 'P', '#1e3a6b']), ...W.doors.map(d => [d, d.kind === 'slots' ? '$' : 'N', d.kind === 'slots' ? '#8a6a12' : '#b02a6a']), [W.places.guns, 'G', '#3f5230'], ...W.stores.map(s => [s, s.kind === 'mart' ? 'M' : 'D', s.kind === 'mart' ? '#1f7f86' : '#8a3a6a']), ...W.sprays.map(s => [s, 'R', '#d8431f'])];
function drawMini() {
  const S = 132, h = S / 2, k = P.car ? .72 : 1.05, th = CAM.yaw + Math.PI, c = Math.cos(th), s = Math.sin(th), g = mg; g.imageSmoothingEnabled = false; g.fillStyle = '#2b7488'; g.fillRect(0, 0, S, S);
  g.save(); g.translate(h, h); g.rotate(th); g.scale(k / MS, k / MS); g.drawImage(mapImg, -(P.x - W.X0) * MS, -(P.z - W.Z0) * MS); g.restore();
  const put = (x, z, edge, f) => { let dx = (x - P.x) * k, dz = (z - P.z) * k, X = dx * c - dz * s, Y = dx * s + dz * c; const m = Math.max(Math.abs(X), Math.abs(Y)) / (h - 8); if (m > 1) { if (!edge) return; X /= m; Y /= m; } f(Math.round(h + X), Math.round(h + Y)); };
  for (const [p, l, col] of PLACES()) put(p.x, p.z, false, (x, y) => letter(g, x, y, l, col));
  for (const p of pickups) if (p.wait > 0 || p.price) continue; else if (p.type === 'aviators') put(p.x, p.z, false, (x, y) => dot(g, x, y, 2, '#f4f8fc')); else if (WEAPONS[p.type]) put(p.x, p.z, false, (x, y) => dot(g, x, y, 2, '#ff7a3c'));
  if (P.last && !P.car && !P.last.gone && !P.last.dead) put(P.last.x, P.last.z, true, (x, y) => dot(g, x, y, 3, '#8fd0ff'));
  if (heatLevel()) { const b = Math.floor(G.t * 5) % 2 ? '#ff3a2c' : '#3a7bff'; for (const o of cars) if (o.driver === 'cop') put(o.x, o.z, false, (x, y) => dot(g, x, y, 3, b)); for (const o of peds) if (o.kind === 'cop' && !o.dead) put(o.x, o.z, false, (x, y) => dot(g, x, y, 2, b)); }
  if (FARE.to) put(FARE.to[0], FARE.to[1], true, (x, y) => dot(g, x, y, 4, '#ffd23a'));
  g.save(); g.translate(h, h); g.rotate(-angDiff(CAM.yaw, P.yaw)); g.fillStyle = '#111'; g.beginPath(); g.moveTo(0, -9); g.lineTo(7, 8); g.lineTo(0, 4); g.lineTo(-7, 8); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -6); g.lineTo(4.5, 5.5); g.lineTo(0, 2.5); g.lineTo(-4.5, 5.5); g.fill(); g.restore();
}
function drawBig() {
  const c = $('bigmap'), g = c.getContext('2d'); c.width = mapImg.width; c.height = mapImg.height; g.drawImage(mapImg, 0, 0); const at = (x, z) => [(x - W.X0) * MS, (z - W.Z0) * MS];
  const name = (n, x, z, s) => { const p = at(x, z); g.font = `800 ${s}px "Saira Extra Condensed",sans-serif`; g.lineWidth = s / 6; g.strokeText(n, ...p); g.fillText(n, ...p); };
  for (const [p, l, col] of PLACES()) if (l !== 'N') letter(g, ...at(p.x, p.z), l, col, '#fff', 25);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.strokeStyle = 'rgba(20,18,15,.8)'; g.fillStyle = '#fff';
  for (const t of W.TOWNS) { const l = [0, .25, .5, .75, 1].map(k => W.bend(lerp(t.x0, t.x1, k), t.z0)); name(t.name, W.bend(t.x, t.z)[0], Math.min(...l.map(p => p[1])) - (t.big ? 40 : 32), t.big ? 78 : 62); } g.fillStyle = '#ffe9b0';
  for (const q of [['Mount Vesper', 40, -800], ['Lake Middel', ...W.bend(W.LAKE.x, W.LAKE.z + 30)], ['Lanter International', ...W.bend(-700, 1112)], ['The Basin', ...W.bend(1110, 690)], ['Lantern Head', 1010, 905], ['Peat Hills', -290, 300], ['Dullard County', 640, 180], ['The Uplands', -300, -300], ['Long Beach', 260, 830], ['North Shore', 20, -1086]]) name(...q, 40);
  for (const p of pickups) if (WEAPONS[p.type] && p.fixed && !p.price) dot(g, ...at(p.x, p.z), 6, '#ff7a3c'); if (FARE.to) dot(g, ...at(FARE.to[0], FARE.to[1]), 9, '#ffd23a');
  const [x, y] = at(P.x, P.z); g.save(); g.translate(x, y); g.rotate(Math.PI - P.yaw); g.fillStyle = '#c8281e'; g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, -22); g.lineTo(15, 18); g.lineTo(0, 9); g.lineTo(-15, 18); g.closePath(); g.stroke(); g.fill(); g.restore();
}

// ---------- HUD ----------
const HUD = {}; const put = (id, v) => { if (HUD[id] !== v) { HUD[id] = v; $(id).textContent = v; } }, cls = (id, c, on) => { const k = id + c; if (HUD[k] !== on) { HUD[k] = on; $(id).classList.toggle(c, on); } }, sty = (id, p, v) => { const k = id + p; if (HUD[k] !== v) { HUD[k] = v; $(id).style.setProperty(p, v); } };
let toastT = 0, zoneWas = '', hudT = 0;
function toast(s) { $('toast').textContent = s; $('toast').classList.add('on'); toastT = 3.2; }
function updateHud(dt) {
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('on'); if (G.mode !== 'play') return; updateWireHud(); if ((hudT -= dt) > 0) return; hudT = .033;
  drawMini(); const h = Math.floor(G.hour), m = Math.floor((G.hour % 1) * 60 / 5) * 5; put('clock', `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`); put('cash', '$' + G.cash.toLocaleString('en-US'));
  sty('hpbar', '--v', Math.round(P.hp) + '%'); cls('hpbar', 'low', P.hp < 30); const lv = heatLevel(); cls('heat', 'on', lv > 0); cls('heat', 'cool', lv > 0 && G.t - G.seen > 2); for (let i = 0; i < 5; i++) cls('h' + i, 'lit', i < lv);
  cls('hud', 'car', !!P.car); cls('hud', 'arrows', SET.steer === 'arrows'); const w = P.weapon; put('wname', WEAPONS[w].name); put('firebtn', w === 'fists' ? 'HIT' : 'FIRE'); put('wammo', w === 'fists' ? '' : P.reload > 0 ? 'loading' : `${P.mag[w]} / ${P.ammo[w] - P.mag[w]}`); cls('cross', 'on', !P.car && w !== 'fists');
  if (P.car) { put('speed', String(Math.round(Math.abs(P.car.vf) * 3.6))); sty('cond', '--v', clamp(Math.round(P.car.hp), 0, 100) + '%'); } const near = !P.car && !P.enter && !G.over && nearestCar(3); const of = !P.car && G.offer && offerOf(G.offer); cls('usebtn', 'hide', !near && !of); put('usebtn', of ? of.verb || 'BUY' : near && !near.mine ? 'STEAL' : 'GET IN'); put('prompt', of ? `${TOUCH ? '' : 'F  '}${of.label}${of.cost ? ', $' + of.cost : ''}` : TOUCH || !near ? '' : near.mine ? 'F  Get in' : 'F  Steal it'); cls('hud', 'bust', G.bust > .3);
  const z = W.zoneName(P.x, P.z); if (z !== zoneWas) { zoneWas = z; $('zone').textContent = z; $('zone').classList.remove('on'); void $('zone').offsetWidth; $('zone').classList.add('on'); }
}
// Drawn every frame, so the needle is where the player thinks it is.
function updateWireHud() {
  const w = P.wire; cls('hud', 'wire', !!w); if (HUD.wired !== w) { HUD.wired = w; if (w) toastT = .01; } if (!w) return;
  sty('wire', '--m', (w.m * 100).toFixed(1) + '%'); sty('wire', '--z', ((w.z - w.w / 2) * 100).toFixed(1) + '%'); sty('wire', '--w', (w.w * 100).toFixed(1) + '%'); cls('wire', 'ok', w.ok > 0); cls('wire', 'bad', w.bad > 0);
  for (let i = 0; i < 3; i++) { cls('w' + i, 'gone', i >= w.need); cls('w' + i, 'lit', i < w.got); } put('wiretip', TOUCH ? 'Tap SPARK on green' : 'Press Space on green');
}
function stampOver(k) { $('stamp').textContent = k === 'booked' ? 'Booked' : 'Clocked out'; $('over').classList.add('on'); }
function hideOver() { $('over').classList.remove('on'); }

// ---------- menus ----------
const show = (id, v) => { $(id).hidden = !v; };
function startGame() { AUDIO.init(); G.mode = 'play'; show('menu', false); show('hud', true); CAM.pitch = .16; CAM.yaw = P.yaw = Math.PI; CAM.idle = 0; popT = 0; if (P.ammo.pistol > 0) setWeapon('pistol'); toast(TOUCH ? 'Left thumb moves. Drag the right side to look. The red roadster is yours.' : 'WASD moves. Click to look around. F gets in cars. The red roadster is yours.'); }
function openPause() { if (G.over) return; save(); $('toast').classList.remove('on'); G.mode = 'pause'; dropAll(); if (document.exitPointerLock) document.exitPointerLock(); drawBig(); $('sAvi').textContent = `${G.found.length} of ${AVI.length}`; $('sAir').textContent = G.bestAir ? G.bestAir.toFixed(1) + ' s' : 'None yet'; $('sCash').textContent = '$' + G.cash.toLocaleString('en-US'); show('hud', false); show('pause', true); }
function resume() { G.mode = 'play'; show('pause', false); show('hud', true); dropAll(); AUDIO.init(); }
$('play').addEventListener('click', startGame); $('resume').addEventListener('click', resume); $('pausebtn').addEventListener('click', openPause);
$('help').addEventListener('click', () => { const v = $('controls').hidden; show('controls', v); $('help').setAttribute('aria-expanded', v); });
$('full').addEventListener('click', async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else { await document.documentElement.requestFullscreen(); if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape'); } } catch (e) { /* the frame or phone does not allow it */ } });
if (!document.fullscreenEnabled) show('full', false);
for (const [id, key] of [['oSens', 'sens'], ['oSfx', 'sfx'], ['oMusic', 'music'], ['oPixel', 'pixel'], ['oSteer', 'steer'], ['oInvert', 'invert'], ['oGore', 'gore']]) {
  const e = $(id); if (e.type === 'checkbox') e.checked = SET[key]; else e.value = SET[key];
  e.addEventListener('input', () => { SET[key] = e.type === 'checkbox' ? e.checked : e.tagName === 'SELECT' && key === 'steer' ? e.value : +e.value; if (key === 'pixel') resize(); if (key === 'gore' && !SET.gore) { clearGore(); heal(P.h); } AUDIO.volumes(); save(); });
}
document.body.classList.toggle('touch', TOUCH);

// ---------- go ----------
resize();
const show1 = spawnCar('roadster', ...START.car.slice(0, 3), { mode: 'parked', color: 0xb8332a }); show1.mine = true; P.last = show1;
CAM.yaw = Math.PI; populate(0, true); requestAnimationFrame(t => { last = t; frame(t); });
$('loading').remove(); $('play').disabled = false;
