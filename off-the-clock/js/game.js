'use strict';
// Simulation: rendering, vehicles, traffic, pedestrians, police, combat, Ben and the camera.

const TOUCH = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SAVE_KEY = 'offtheclock.v1';
const SET = { sens: 1, pixel: 240, sfx: .8, music: .5, steer: 'stick', invert: false, gore: true };
const G = { mode: 'menu', t: 0, hour: 17.2, heat: 0, seen: 0, cash: 250, found: [], ammo: { pistol: 48 }, bestAir: 0, knocked: 0, bust: 0, shake: 0, flash: 0, over: null, slow: 1, night: 0, spray: 0 };
const INP = { mx: 0, my: 0, run: false, jump: false, fire: false, firePress: false, use: false, gas: 0, brake: 0, hand: false, steer: 0, horn: false, lx: 0, ly: 0, mouse: false, swap: false, radio: false };
function loadSave() {
  try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s) { Object.assign(SET, s.set); G.cash = s.cash ?? 250; G.found = s.map === 2 && s.found || []; if (s.ammo) G.ammo = s.ammo; G.bestAir = s.bestAir || 0; } } catch (e) { /* storage off: play without saving */ }
}
function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify({ map: 2, set: SET, cash: G.cash, found: G.found, bestAir: G.bestAir, ammo: P.ammo })); } catch (e) { /* ignore */ } }
loadSave();

// ---------- renderer ----------
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1); renderer.autoClear = true;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, .25, 1100);
scene.fog = new THREE.Fog(0xffd9a8, 60, 330);
const hemi = new THREE.HemisphereLight(0xffffff, 0x887766, .7), sun = new THREE.DirectionalLight(0xffffff, .8);
scene.add(hemi, sun, sun.target);
let rt = null;
const post = (() => {
  const s = new THREE.Scene(), c = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const m = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { t: { value: null }, res: { value: new THREE.Vector2() }, hurt: { value: 0 }, grey: { value: 0 } },
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    // Ordered dither down to 32 levels a channel, like a 15-bit framebuffer.
    fragmentShader: `varying vec2 v; uniform sampler2D t; uniform vec2 res; uniform float hurt, grey;
      float b2(vec2 a){ a = floor(a); return fract(a.x / 2. + a.y * a.y * .75); }
      void main(){
        vec3 c = texture2D(t, v).rgb; vec2 p = floor(v * res);
        c = mix(c, vec3(dot(c, vec3(.3, .55, .15))) * vec3(1.05, .98, .86), grey);
        float e = length((v - .5) * vec2(1.25, 1.25)); c = mix(c, vec3(.62, .05, .03), hurt * smoothstep(.3, .85, e));
        float d = b2(p * .5) * .25 + b2(p);
        gl_FragColor = vec4(floor(c * 31. + d * .95) / 31., 1.);
      }`,
  });
  s.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m)); return { s, c, m };
})();
function resize() {
  const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio || 1, 3), short = Math.min(w, h) * dpr;
  const k = Math.max(1, Math.round(short / (SET.pixel * (h > w ? 1.15 : 1))));
  const rw = Math.max(2, Math.round(w * dpr / k)), rh = Math.max(2, Math.round(h * dpr / k));
  renderer.setSize(rw, rh, false);
  if (rt) { rt.depthTexture.dispose(); rt.dispose(); }
  rt = new THREE.WebGLRenderTarget(rw, rh, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  rt.depthTexture = new THREE.DepthTexture(rw, rh, THREE.UnsignedIntType);
  post.m.uniforms.t.value = rt.texture; post.m.uniforms.res.value.set(rw, rh); SNAP.value.set(rw / 2, rh / 2);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

// ---------- static scene ----------
// The state is far bigger than anyone can see at once, so everything that stays put is hidden past the fog.
const FAR = [];   // [object, x, y, z, radius, furthest distance worth drawing]
for (const [k, g] of W.chunks) if (!g.empty) {
  const kind = k.split(',')[2], m = new THREE.Mesh(g.pack(), MAT[kind]), s = m.geometry.boundingSphere; m.matrixAutoUpdate = false; scene.add(m); FAR.push([m, s.center.x, s.center.y, s.center.z, s.radius, kind === 'indoor' ? 150 : 1e9]);
}
W.chunks.clear();
let farAt = null;
function cullFar(force) {
  const p = camera.position, r = scene.fog.far; if (!force && farAt && Math.abs(r - farAt[3]) < 4 && dist2(p.x, p.z, farAt[0], farAt[2]) < 36 && Math.abs(p.y - farAt[1]) < 6) return; farAt = [p.x, p.y, p.z, r];
  for (const f of FAR) { const d = Math.hypot(f[1] - p.x, f[2] - p.y, f[3] - p.z) - f[4] - 10; f[0].visible = d < r && d < f[5]; }
}
const surf = new THREE.Mesh(W.foam.build(), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .6, depthWrite: false })); surf.renderOrder = 1; scene.add(surf);   // after the water, or it gets painted over
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), V3 = new THREE.Vector3(), S3 = new THREE.Vector3();
const setInst = (im, i, x, y, z, ry = 0, s = 1, rx = 0, rz = 0, sx = s, sz = s) => im.setMatrixAt(i, M4.compose(V3.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S3.set(sx, s, sz)));
// Trees and street furniture: one instanced mesh for each kind in each 210 m square. Every prop knows its own mesh and slot.
for (const t in W.props) {
  const cells = new Map(); for (const p of W.props[t]) { const k = Math.floor(p.x / 210) + ',' + Math.floor(p.z / 210); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(p); }
  for (const l of cells.values()) {
    const im = new THREE.InstancedMesh(PROP_GEO[t], /palm|tree|pine/.test(t) ? MAT.sway : MAT.vc, l.length); im.frustumCulled = false; im.matrixAutoUpdate = false; let x = 0, z = 0;
    l.forEach((p, i) => { setInst(im, i, p.x, p.y, p.z, p.ry, p.s); p.im = im; p.i = i; x += p.x / l.length; z += p.z / l.length; }); scene.add(im);
    FAR.push([im, x, l[0].y, z, Math.max(...l.map(p => Math.hypot(p.x - x, p.z - z))) + 8, /tree|palm|pine|lamp|signal/.test(t) ? 1e9 : 170]);
  }
}
// Signal lamps: one mesh per axis, slid between the three lens positions as the phase changes.
const lampGeo = new THREE.BoxGeometry(.24, .24, .44);
const sigMesh = [0, 1].map(ax => {
  const l = W.props.signal.filter((_, i) => (i % 4 < 2 ? 0 : 1) === ax);
  const im = new THREE.InstancedMesh(lampGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), l.length);
  im.frustumCulled = false; l.forEach((p, i) => { setInst(im, i, p.x, p.y + 3.9, p.z, p.ry); p.lamp = [im, i]; }); scene.add(im); return im;
});
function signalState(ax) { const t = (G.t + (ax ? 12 : 0)) % 24; return t < 9.5 ? 2 : t < 12 ? 1 : 0; }  // 2 go, 1 amber, 0 stop

const water = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400, 1, 1), new THREE.MeshLambertMaterial({ map: TEX.water, transparent: true, opacity: .9 }));
water.rotation.x = -Math.PI / 2; water.position.y = W.SEA; TEX.water.repeat.set(200, 200); scene.add(water);
const wheel = makeWheel(); wheel.root.position.set(W.wheel.x, 14, W.wheel.z); wheel.root.rotation.y = W.wheel.yaw; scene.add(wheel.root);

const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 16, 12), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
  uniforms: { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sd: { value: new THREE.Vector3() }, sc: { value: new THREE.Color() }, night: { value: 0 } },
  vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying vec3 d; uniform vec3 top, hor, sd, sc; uniform float night;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    void main(){
      vec3 q = normalize(d); vec3 c = mix(hor, top, smoothstep(0., .5, q.y));
      float s = dot(q, normalize(sd)); c += sc * pow(max(s, 0.), 24.) * .35; if (s > .9975) c = mix(sc, vec3(1.), .5);
      if (q.y > .03) { vec2 p = q.xz / (q.y + .12); float k = n(floor(p * 5.) / 1.6) * .6 + n(floor(p * 10.) / 2.) * .4; c = mix(c, mix(sc, vec3(1.), .45) * (1. - night * .8), step(.62, k) * .4 * smoothstep(.03, .2, q.y)); }
      if (night > .3 && q.y > .05) { vec2 g = floor(q.xz / (q.y + .3) * 70.); if (h(g) > .992) c += night * .8; }
      gl_FragColor = vec4(c, 1.);
    }`,
}));
sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);

// hour, zenith, horizon, sunlight, sun strength, ambient strength
const DAY = [
  [0, 0x0c1a33, 0x25395a, 0x8fa8d8, .3, .62], [5, 0x14274a, 0x3d4a68, 0x8fa8d8, .3, .62], [6.5, 0x4f86a8, 0xf5b489, 0xffb27a, .65, .65],
  [9, 0x3f94c4, 0xcfe4e2, 0xfff0d4, .8, .72], [15, 0x3a8cc0, 0xd6e4da, 0xfff0d4, .85, .72], [17.5, 0x4a86b0, 0xffd29a, 0xffcf8c, .95, .66],
  [19.2, 0x3a4c80, 0xff9a62, 0xff8a4c, .8, .6], [20.6, 0x14234a, 0x4d4a6e, 0x8fa0d8, .3, .6], [24, 0x0c1a33, 0x25395a, 0x8fa8d8, .3, .62]];
const C1 = new THREE.Color(), C2 = new THREE.Color();
function updateSky() {
  let i = 0; while (DAY[i + 1][0] < G.hour) i++;
  const a = DAY[i], b = DAY[i + 1], t = (G.hour - a[0]) / (b[0] - a[0]), mix = (k, out) => out.copy(C1.setHex(a[k])).lerp(C2.setHex(b[k]), t);
  const u = sky.material.uniforms; mix(1, u.top.value); mix(2, u.hor.value); mix(3, u.sc.value); mix(2, scene.fog.color); mix(3, sun.color); { const hi = smooth((camera.position.y - 14) / 55); scene.fog.near = lerp(60, 160, hi); scene.fog.far = lerp(330, 1000, hi); }
  sun.intensity = lerp(a[4], b[4], t); hemi.intensity = lerp(a[5], b[5], t);
  hemi.color.copy(u.top.value).lerp(C1.setHex(0xffffff), .72); hemi.groundColor.copy(u.hor.value).lerp(C1.setHex(0x7a6650), .5);
  const day = G.hour > 5.6 && G.hour < 20, f = day ? (G.hour - 5.6) / 14.4 : ((G.hour + 4) % 24) / 9.6, ang = f * Math.PI;
  u.sd.value.set(Math.cos(ang) * .9, Math.sin(ang) * .8 + .06, .42).normalize();
  sun.position.copy(camera.position).addScaledVector(u.sd.value, 50); sun.target.position.copy(camera.position);
  G.night = G.hour > 12 ? smooth((G.hour - 18.6) / 1.4) : 1 - smooth((G.hour - 5.4) / 1.2); u.night.value = G.night;
  for (const k of GLOW_MATS) MAT[k].emissiveIntensity = G.night * (k === 'sign' || k === 'big' || k === 'ad' ? .75 : .9);
  MAT.big.emissiveIntensity = G.night * .75;
  lampPool.material.opacity = G.night * .5; lampPool.visible = headPool.visible = G.night > .02; headPool.material.opacity = G.night * .55;
}

// ---------- decals and particles ----------
const glowTex = (w, h, f) => canvasTex(w, h, (g) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = f((x + .5) / w * 2 - 1, (y + .5) / h * 2 - 1) * 255 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 1, 1); } });
const flat = (w, l) => { const g = new THREE.PlaneGeometry(w, l); g.rotateX(-Math.PI / 2); return g; };
const addMat = (map, color) => new THREE.MeshBasicMaterial({ map, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
const lampPool = new THREE.InstancedMesh(flat(11, 11), addMat(glowTex(24, 24, (x, y) => Math.round(Math.max(0, 1 - Math.hypot(x, y)) * 6) / 6), 0xffc978), W.props.lamp.length);
W.props.lamp.forEach((p, i) => { const x = p.x + Math.sin(p.ry) * 1.8, z = p.z + Math.cos(p.ry) * 1.8; const e = 2, gx = (W.ground(x + e, z, p.y + 1) - W.ground(x - e, z, p.y + 1)) / 4, gz = (W.ground(x, z + e, p.y + 1) - W.ground(x, z - e, p.y + 1)) / 4; setInst(lampPool, i, x, p.y + .12, z, 0, 1, -Math.atan(gz), Math.atan(gx)); });
lampPool.frustumCulled = false; scene.add(lampPool);
const headPool = new THREE.InstancedMesh(flat(7, 15), addMat(glowTex(24, 48, (x, y) => { const d = (y + 1) / 2, w = .25 + (1 - d) * .75; return Math.round(Math.max(0, 1 - Math.abs(x) / w) * smooth(d * 1.4) * (d > .97 ? 0 : 1) * 6) / 6; }), 0xfff0c0), 40);
headPool.frustumCulled = false; scene.add(headPool);
const shadowTex = glowTex(16, 16, (x, y) => Math.max(0, Math.min(1, (1 - Math.hypot(x, y)) * 2.2)));
const shadows = new THREE.InstancedMesh(flat(1, 1), new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: shadowTex, transparent: true, opacity: .42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 200);
shadows.frustumCulled = false; scene.add(shadows);

const NP = 420, parts = [], pGeo = new THREE.BufferGeometry(), pPos = new Float32Array(NP * 3), pCol = new Float32Array(NP * 4), pSize = new Float32Array(NP);
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3)); pGeo.setAttribute('col', new THREE.BufferAttribute(pCol, 4)); pGeo.setAttribute('size', new THREE.BufferAttribute(pSize, 1));
const pMesh = new THREE.Points(pGeo, new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { h: { value: 240 } },
  vertexShader: 'attribute vec4 col; attribute float size; varying vec4 c; uniform float h; void main(){ c = col; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = max(1., size * h / max(.3, -p.z)); }',
  fragmentShader: 'varying vec4 c; void main(){ if (length(gl_PointCoord - .5) > .5) discard; gl_FragColor = c; }',
}));
pMesh.frustumCulled = false; scene.add(pMesh);
function puff(x, y, z, o) {
  if (parts.length >= NP) parts.shift();
  parts.push({ x, y, z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, g: o.g || 0, life: o.life || 1, max: o.life || 1, s: o.s || .3, grow: o.grow || 0, c: rgb(o.c ?? 0xffffff), a: o.a ?? 1, drag: o.drag || 0, fl: o.fl, on: o.on, hop: o.hop });
}
const burst = (n, x, y, z, v, o) => { for (let i = 0; i < n; i++) { const a = rand(0, TAU), u = rand(-.2, 1), k = rand(.3, 1) * v; puff(x, y, z, { ...o, vx: Math.cos(a) * k, vy: u * k, vz: Math.sin(a) * k, life: (o.life || 1) * rand(.6, 1.2), c: Array.isArray(o.c) ? pick(o.c) : o.c }); } };
function updateParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.life -= dt; if (p.life <= 0) { parts.splice(i, 1); continue; }
    p.vy -= p.g * dt; const d = Math.exp(-p.drag * dt); p.vx *= d; p.vz *= d; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.s += p.grow * dt;
    if (p.fl != null && p.y < p.fl) { if (p.hop) { p.y = p.fl; p.vy *= -.35; p.vx *= .4; p.vz *= .4; } else { if (p.on) p.on(p); parts.splice(i, 1); } }
  }
  for (let i = 0; i < NP; i++) {
    const p = parts[i]; if (!p) { pSize[i] = 0; pCol[i * 4 + 3] = 0; pPos[i * 3 + 1] = -500; continue; }
    pPos.set([p.x, p.y, p.z], i * 3); pCol.set([p.c[0], p.c[1], p.c[2], p.a * Math.min(1, p.life / p.max * 1.6)], i * 4); pSize[i] = p.s;
  }
  pGeo.attributes.position.needsUpdate = pGeo.attributes.col.needsUpdate = pGeo.attributes.size.needsUpdate = true;
  pMesh.material.uniforms.h.value = rt.height / (2 * Math.tan(camera.fov * Math.PI / 360));
}
const NT = 24, tracers = Array.from({ length: NT }, () => ({ t: 0 })), tGeo = new THREE.BufferGeometry(), tPos = new Float32Array(NT * 6); let tN = 0;
tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
const tMesh = new THREE.LineSegments(tGeo, new THREE.LineBasicMaterial({ color: 0xffe9a0, fog: false })); tMesh.frustumCulled = false; scene.add(tMesh);
function tracer(a, b) { const i = tN++ % NT; tracers[i].t = .06; tPos.set([...a, ...b], i * 6); tGeo.attributes.position.needsUpdate = true; }
const NS = 500, sGeo = new THREE.BufferGeometry(), sPos = new Float32Array(NS * 18); let sN = 0;
sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
const skidMesh = new THREE.Mesh(sGeo, new THREE.MeshBasicMaterial({ color: 0x141414, transparent: true, opacity: .5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide })); skidMesh.frustumCulled = false; scene.add(skidMesh);
function skid(a, b, nx, nz) { const w = .11, i = sN++ % NS, y = .03; const A = [a[0] - nx * w, a[1] + y, a[2] - nz * w], B = [a[0] + nx * w, a[1] + y, a[2] + nz * w], C = [b[0] + nx * w, b[1] + y, b[2] + nz * w], D = [b[0] - nx * w, b[1] + y, b[2] - nz * w]; sPos.set([...A, ...B, ...C, ...A, ...C, ...D], i * 18); sGeo.attributes.position.needsUpdate = true; }

// Knocked-over street furniture flies off, then grows back once Ben has left the area.
const flying = [], broken = [];
function breakProp(p, c) {
  p.col.off = true; setInst(p.im, p.i, 0, -200, 0); p.im.instanceMatrix.needsUpdate = true;
  if (p.lamp) { setInst(p.lamp[0], p.lamp[1], 0, -200, 0); p.lamp[0].instanceMatrix.needsUpdate = true; }
  const m = new THREE.Mesh(PROP_GEO[p.type], MAT.vc); m.rotation.order = 'YXZ'; m.position.set(p.x, p.y, p.z); m.rotation.y = p.ry; m.scale.setScalar(p.s); scene.add(m);
  const heavy = p.type === 'lamp' || p.type === 'signal' ? .35 : .8, tall = heavy < .5;
  flying.push({ m, vx: c.vx * heavy, vz: c.vz * heavy, vy: tall ? 2 : 4, wx: tall ? 1.6 : rand(-6, 6), wz: tall ? 0 : rand(-6, 6), t: 6, tall, dir: Math.atan2(c.vx, c.vz) - p.ry });
  broken.push({ p, t: 45 }); AUDIO.crash(.3, p.x, p.z);
  if (p.type === 'hydrant') fountains.push({ x: p.x, y: p.y, z: p.z, t: 14 });
  if (p.type === 'pump') explode(p.x, p.y + 1, p.z, c.driver === 'player' ? 'player' : null);
  burst(6, p.x, p.y + .6, p.z, 4, { c: [0xc9c3b8, 0x8d877c], s: .12, life: .6, g: 9 });
}
const fountains = [];
function updateDebris(dt) {
  for (let i = flying.length - 1; i >= 0; i--) {
    const f = flying[i], m = f.m; f.t -= dt; if (f.t <= 0) { scene.remove(m); flying.splice(i, 1); continue; }
    f.vy -= 14 * dt; m.position.x += f.vx * dt; m.position.z += f.vz * dt; m.position.y += f.vy * dt;
    const g = f.gib ? W.ground(m.position.x, m.position.z, m.position.y + .3) + .05 : W.terrain(m.position.x, m.position.z) + (f.tall ? .1 : .25);
    if (f.gib && !f.hit && Math.random() < .35) puff(m.position.x, m.position.y, m.position.z, { c: 0x8f1010, s: .09, g: 9, life: .6 });
    if (m.position.y < g) { m.position.y = g; if (f.gib) { if (!f.hit) groundSplat(m.position.x, g, m.position.z, rand(.25, .6)); f.hit = true; f.vx *= .6; f.vz *= .6; if (Math.abs(f.vy) < 4) f.wx = f.wz = f.vx = f.vz = 0; } f.vy = f.vy < -4 ? -f.vy * .3 : 0; f.vx *= .8; f.vz *= .8; if (!f.tall) { f.wx *= .7; f.wz *= .7; } }
    if (f.tall) { m.rotation.x = Math.min(Math.PI / 2 - .02, m.rotation.x + f.wx * dt * (.3 + m.rotation.x * 2)); m.rotation.y = lerp(m.rotation.y, m.rotation.y + f.dir, dt * .8); }
    else { m.rotation.x += f.wx * dt; m.rotation.z += f.wz * dt; }
  }
  for (let i = broken.length - 1; i >= 0; i--) {
    const b = broken[i]; b.t -= dt; if (b.t > 0 || dist2(b.p.x, b.p.z, P.x, P.z) < 90 * 90) continue;
    const p = b.p; p.col.off = false; setInst(p.im, p.i, p.x, p.y, p.z, p.ry, p.s); p.im.instanceMatrix.needsUpdate = true;
    if (p.lamp) { setInst(p.lamp[0], p.lamp[1], p.x, p.y + 3.9, p.z, p.ry); p.lamp[0].instanceMatrix.needsUpdate = true; } broken.splice(i, 1);
  }
  for (let i = fountains.length - 1; i >= 0; i--) { const f = fountains[i]; f.t -= dt; if (f.t <= 0) { fountains.splice(i, 1); continue; } if (dist2(f.x, f.z, P.x, P.z) < 8000) puff(f.x, f.y + .3, f.z, { vx: rand(-.8, .8), vz: rand(-.8, .8), vy: rand(8, 10), g: 11, s: .26, life: 1.5, c: pick([0xdff2f5, 0xa9d6de]), a: .8 }); }
}

// ---------- vehicles ----------
const GRAV = 13.5;   // a touch over real gravity, so jumps stay readable at this scale
const cars = [];
function spawnCar(type, x, z, yaw, o = {}) {
  const s = CARS[type], color = o.color ?? (s.taxi ? 0xf1b81f : s.cop ? 0x2a4166 : pick(PAINT)), m = makeCarMesh(type, color);
  const c = { type, s, m, x, y: W.ground(x, z, o.y ?? 99), z, yaw, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, yawV: 0, steer: 0, spin: 0, hp: 100, air: 0, driver: o.driver || null, mode: o.mode || 'free', ctl: [0, 0, false], stun: 0, stuck: 0, rev: 0, slot: o.slot, color, droop: 0, burn: 0, lean: 0, leanV: 0, dive: 0, diveV: 0, heave: 0, heaveV: 0, pitchV: 0, aLong: 0, aLat: 0, vf: 0, awake: true };
  scene.add(m.root); cars.push(c); placeCar(c, 0); syncCar(c, 0); return c;
}
function removeCar(c) { scene.remove(c.m.root); cars.splice(cars.indexOf(c), 1); if (c.slot) c.slot.car = null; c.gone = true; }
const speedOf = c => Math.hypot(c.vx, c.vz);

function placeCar(c, dt) {   // vertical motion, pitch and roll from the ground under the wheels
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), a = c.s.ax, w = c.s.W / 2 - .1, y = c.y + .1;
  const hc = W.ground(c.x, c.z, y); let hf = W.ground(c.x + fx * a, c.z + fz * a, y + .5), hr = W.ground(c.x - fx * a, c.z - fz * a, y + .5);
  if (hc - hf > 1.1) hf = hc + (hc - hr); if (hc - hr > 1.1) hr = hc - (hf - hc);
  let hl = W.ground(c.x + fz * w, c.z - fx * w, y), hR = W.ground(c.x - fz * w, c.z + fx * w, y); if (Math.abs(hl - hR) > 1) hl = hR = hc;
  const slope = clamp((hf - hr) / (2 * a), -.9, .9), target = Math.max(hc, (hf + hr) / 2);
  if (!dt) { c.y = target; c.pitch = Math.atan(slope); c.roll = Math.atan((hl - hR) / (2 * w)); return; }
  const free = c.y + (c.vy - GRAV * dt) * dt;
  if (free > target + .05) {
    // In the air nothing steers: the car keeps the momentum and the rotation it left with.
    if (!c.air) c.pitchV = clamp(c.pitchV, -1.1, .5) - Math.min(.35, speedOf(c) * .012);
    c.y = free; c.vy -= GRAV * dt; c.air += dt; c.pitchV *= Math.exp(-.5 * dt); c.pitch = clamp(c.pitch + c.pitchV * dt, -.6, .6); c.roll = damp(c.roll, 0, .5, dt);
    if (c.air > .12 && !c.jump) c.jump = { x: c.x, z: c.z, y: c.y };
  } else {
    if (c.air > .12) land(c);
    const was = c.pitch;
    c.y = c.y < target - .4 ? target : damp(c.y, target, 40, dt); c.vy = clamp(slope * c.vf, -14, 14); c.air = 0; c.jump = null;
    c.pitch = damp(c.pitch, Math.atan(slope), 16, dt); c.roll = damp(c.roll, Math.atan((hl - hR) / (2 * w)), 16, dt); c.pitchV = damp(c.pitchV, (c.pitch - was) / dt, 12, dt);
  }
  if (c.y < W.SEA - .55 && !c.sunk) {
    c.sunk = 5; c.hp = 0; burst(26, c.x, W.SEA, c.z, 8, { c: [0xdff2f5, 0xa9d6de], s: .5, life: 1, g: 12 }); AUDIO.splash();
    if (c.driver === 'player') { exitCar(true); toast('Sea cars are a different department.'); } c.driver = null; c.mode = 'free';
  }
}
function land(c) {
  const hit = -c.vy; c.heaveV -= Math.min(hit, 14) * .42; c.diveV += clamp(-c.pitch * hit * .5, -2, 2); c.vx *= 1 - Math.min(.2, hit * .012); c.vz *= 1 - Math.min(.2, hit * .012); if (c.air < .25 && hit < 4) return;
  if (hit > 6) { AUDIO.crash(.25, c.x, c.z); burst(8, c.x, c.y + .2, c.z, 4, { c: 0xb9b0a0, s: .4, life: .5, a: .6 }); if (hit > 11) hurtCar(c, (hit - 11) * 3); }
  if (c.driver === 'player' && c.jump && c.air > .75) {
    const d = Math.sqrt(dist2(c.x, c.z, c.jump.x, c.jump.z)), cash = Math.round(d * c.air / 5) * 5;
    if (d > 9) { G.cash += cash; const best = c.air > G.bestAir; G.bestAir = Math.max(G.bestAir, c.air); toast(`${best ? 'Best air yet' : 'Nice air'}: ${c.air.toFixed(1)} s, ${Math.round(d)} m. +$${cash}`); AUDIO.cash(); save(); }
  }
}
// Tyres push back harder the more they slip, up to a peak, then let go and slide.
const tyre = a => Math.sin(1.45 * Math.atan(8.5 * a));
const SURF = { grass: [.66, .5], dirt: [.74, .5], sand: [.56, 1.5], rock: [.72, .8] };   // grip, rolling drag
function driveCar(c, dt) {
  const s = c.s, [thr, st, hb] = c.ctl, [mu, roll] = SURF[W.surfaceAt(c.x, c.z)] || [1, .22];
  let fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), vf = c.vx * fx + c.vz * fz, vr = c.vx * -fz + c.vz * fx, r = -c.yawV;   // r > 0 turns right
  const L = s.ax * 2, k2 = (s.L * s.L + s.W * s.W) / 12 * 1.15, peak = 9.8 * (.98 + s.grip * .05) * mu, weak = c.hp < 30 ? .7 : 1;
  if (!c.air) {
    const n = 3, h = dt / n, v0 = vf, r0 = vr; let sideways = 0;
    // Steering eases off with speed to what the front tyres can use, and follows a slide so it can be caught.
    const spd = Math.abs(vf), lock = Math.min(.6, Math.atan(L * peak * 1.05 / Math.max(20, vf * vf)) + .075) * Math.min(1.1, s.turn);
    const slide = spd > 5 ? clamp(Math.atan2(vr, spd), -.6, .6) : 0;
    c.steer = damp(c.steer, clamp(st * lock + (vf > 0 ? slide * .62 : 0), -.68, .68), st ? 8 : 11, dt);
    for (let q = 0; q < n; q++) {
      // Weight moves back under power and forward under braking; grip goes with it.
      const shift = clamp(c.aLong * .5 / L / 9.8, -.22, .22), nf = .5 - shift, nr = .5 + shift, maxF = peak * nf * 1.02, maxR = peak * nr * 1.2;
      let xf = 0, xr = 0; const dir = Math.sign(vf) || 1, a = Math.abs(vf);
      const pull = s.acc * .66 * weak, drag = pull * 12 / s.top ** 3;
      if (thr > 0 && vf > -.5) { xr = thr * pull * Math.min(1, 12 / Math.max(1, a)); if (s.mass > 1.4) { xf = xr * .45; xr *= .55; } }
      else if (thr < 0 && vf < .5) xr = thr * pull * .8 * Math.max(0, 1 - a / 11);
      else if (thr) { xf = -dir * Math.abs(thr) * peak * .62; xr = -dir * Math.abs(thr) * peak * .34; }
      else if (a > .05) xr = -dir * (c.driver ? .9 : 5);
      if (hb && a > .1) xr = -dir * maxR * .62;
      xf = clamp(xf, -maxF, maxF); xr = clamp(xr, -maxR, maxR);
      const af = Math.atan2(vr + r * s.ax, Math.max(a, 1.5)) - c.steer * dir, ar = Math.atan2(vr - r * s.ax, Math.max(a, 1.5));
      // Friction circle: a tyre busy braking or accelerating has less left for cornering.
      const yf = -tyre(af) * Math.sqrt(Math.max(.12, maxF * maxF - xf * xf * .8)), yr = -tyre(ar) * (hb ? maxR * .42 : Math.sqrt(Math.max(.12, maxR * maxR - xr * xr * .8)));
      const cs = Math.cos(c.steer), sn = Math.sin(c.steer);
      const ax = xr + xf * cs - yf * sn - dir * drag * a * a - (a > .1 ? dir * roll * (1 + a * .06) : 0) - (a > .3 || thr ? Math.sin(c.pitch) * GRAV : 0);
      const ay = yr + yf * cs + xf * sn + (a > 1 ? Math.sin(c.roll) * GRAV : 0);
      vf += (ax + r * vr) * h; vr += (ay - r * vf) * h; r += (yf * cs * s.ax - yr * s.ax) / k2 * h;
      // At walking pace the slip maths breaks down, so roll along the steered wheels instead.
      const low = 1 - smooth((Math.abs(vf) - 2) / 4);
      if (low > 0) { const calm = Math.abs(vr) < 4 ? 1 : .3, e = 1 - Math.exp(-14 * low * calm * h); r = lerp(r, vf * Math.tan(c.steer) / L, e); vr = lerp(vr, 0, e); if (!thr && Math.abs(vf) < .25) vf = 0; }
      // Stability help, off while the handbrake is on: cap spin at what the tyres can hold and nudge the nose back to the direction of travel.
      if (!hb && Math.abs(vf) > 5) { const cap = peak / Math.abs(vf) * 1.12, beta = Math.atan2(vr, vf); if (Math.abs(r) > cap) r = lerp(r, Math.sign(r) * cap, 1 - Math.exp(-7 * h)); if (vf > 0 && Math.abs(beta) > .12) r += (beta - Math.sign(beta) * .12) * 11 * h; }
      r *= Math.exp(-.35 * h); sideways = Math.max(sideways, Math.abs(vr - r * s.ax));
    }
    r = clamp(r, -4, 4); c.aLong = damp(c.aLong, clamp((vf - v0) / dt, -16, 16), 9, dt); c.aLat = damp(c.aLat, clamp(r * vf + (vr - r0) / dt, -18, 18), 9, dt); c.slip = sideways;
    const nfx = fx, nfz = fz, locked = (hb && Math.abs(vf) > 5) || (c.aLong < -9.5 && vf > 6);
    if ((sideways > 2.8 || locked) && mu === 1) {
      const now = [1, -1].map(k => { const x = c.x - nfx * s.ax - nfz * k * s.W * .42, z = c.z - nfz * s.ax + nfx * k * s.W * .42; return [x, W.ground(x, z, c.y + .3), z]; });
      if (c.skid) now.forEach((p, i) => { if (dist2(p[0], p[2], c.skid[i][0], c.skid[i][2]) < 9) skid(c.skid[i], p, -nfz, nfx); }); c.skid = now;
      if (Math.random() < .5) puff(now[0][0], now[0][1] + .2, now[0][2], { c: 0xd8d4cc, a: .45, s: .5, grow: 1.6, life: .7, vy: .7 });
    } else { c.skid = null; if (mu < 1 && Math.abs(vf) > 7 && Math.random() < .3) puff(c.x - fx * s.ax, c.y + .2, c.z - fz * s.ax, { c: 0xc7b48c, a: .5, s: .4, grow: 1.5, life: .7, vy: .9 }); }
    c.yawV = -r;
    // The equations above already turn with the car, so convert back using the heading it ends the step on.
    fx = Math.sin(c.yaw + c.yawV * dt); fz = Math.cos(c.yaw + c.yawV * dt); c.vx = fx * vf - fz * vr; c.vz = fz * vf + fx * vr;
  } else { c.skid = null; c.slip = 0; c.aLong = c.aLat = 0; c.steer = damp(c.steer, st * .4, 8, dt); }
  c.vf = vf; c.yaw += c.yawV * dt; c.x += c.vx * dt; c.z += c.vz * dt; c.spin += (hb && !c.air ? vf * .15 : vf) / s.r * dt;
  // Body on springs: squats, dives, leans out of corners and bottoms out on landings.
  const soft = 9 / s.grip;
  c.diveV += (-c.dive * 95 - c.diveV * 9 - c.aLong * .62 * soft) * dt; c.dive = clamp(c.dive + c.diveV * dt, -.13, .13);
  c.leanV += (-c.lean * 85 - c.leanV * 8 - c.aLat * .72 * soft) * dt; c.lean = clamp(c.lean + c.leanV * dt, -.17, .17);
  c.heaveV += (-c.heave * 150 - c.heaveV * 11) * dt; c.heave = clamp(c.heave + c.heaveV * dt, -.2, .12);
}
// Rigid-body contacts. r is the contact point from the car's centre; a hit away from the centre spins the car.
const arm = (rx, rz, x, z) => rz * x - rx * z;
const inertia = c => (c.s.L ** 2 + c.s.W ** 2) / 12;
function impulse(c, rx, rz, x, z) { c.vx += x; c.vz += z; c.yawV = clamp(c.yawV + arm(rx, rz, x, z) / inertia(c), -5, 5); }
function pushCar(c, nx, nz, depth, off, bounce = .18) {
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), hw = c.s.W / 2, rx = fx * off - nx * hw, rz = fz * off - nz * hw; c.x += nx * depth; c.z += nz * depth;
  const px = c.vx + c.yawV * rz, pz = c.vz - c.yawV * rx, vn = px * nx + pz * nz; if (vn >= 0) return 0;
  const tx = -nz, tz = nx, vt = px * tx + pz * tz, i = inertia(c), j = -vn * (1 + bounce) / (1 + arm(rx, rz, nx, nz) ** 2 / i);
  const jt = clamp(-vt / (1 + arm(rx, rz, tx, tz) ** 2 / i), -j * .3, j * .3);   // paint scraping along the wall
  impulse(c, rx, rz, nx * j + tx * jt, nz * j + tz * jt); if (Math.abs(vt) > 6 && Math.random() < .6) puff(c.x + rx, c.y + .6, c.z + rz, { c: 0xffd27a, s: .08, life: .35, vx: tx * vt * .4, vz: tz * vt * .4, vy: 2, g: 9 });
  return -vn;
}
const PROP_MASS = { lamp: .16, signal: .18, hydrant: .1, mailbox: .06, bench: .05, bin: .03, pump: .2, umbrella: .01, cone: 0 };
function collideStatic(c) {
  const hw = c.s.W / 2, r = c.s.L / 2 - hw * .9; let hit = 0;
  for (const off of [r, -r, 0]) {
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), cx = c.x + fx * off, cz = c.z + fz * off, cy = c.y + Math.sin(c.pitch) * off;
    W.near(cx, cz, hw, b => {
      const [d, nx, nz, t] = W.touch(b, cx, cz); if (d >= hw || cy + .7 >= t || cy + 1.3 < b.y0) return;
      if (b.prop && speedOf(c) > (b.prop.type === 'cone' ? .5 : 5)) { breakProp(b.prop, c); const k = (PROP_MASS[b.prop.type] ?? .05) / c.s.mass; c.vx *= 1 - k; c.vz *= 1 - k; c.yawV += clamp(off * (fz * nx - fx * nz) * (d + b.r) * k * .4, -.5, .5); if (k > .02) hurtCar(c, k * 22); return; }
      hit = Math.max(hit, pushCar(c, nx, nz, hw - d, off));
    });
  }
  // Quay walls and other ledges too tall to climb
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), s = Math.sign(c.vf) * c.s.L / 2;
  if (W.terrain(c.x + fx * s, c.z + fz * s) > c.y + 1.4 && !c.air) { c.x -= c.vx * .03; c.z -= c.vz * .03; c.vx *= -.3; c.vz *= -.3; }
  if (hit > 4) crash(c, hit);
}
function crash(c, v, other) {
  AUDIO.crash(clamp(v / 22, .1, 1), c.x, c.z); hurtCar(c, Math.max(0, v - 5) * 1.5 / Math.sqrt(c.s.mass));
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw); burst(Math.min(14, v | 0), c.x + fx * 1.6, c.y + .7, c.z + fz * 1.6, 6, { c: [0xffd27a, 0xffffff, 0xff9a3c], s: .09, life: .45, g: 9 });
  if (c.driver === 'player') { G.shake = Math.max(G.shake, clamp(v / 30, 0, .7)); buzz(Math.min(90, v * 4)); if (v > 16) hurtPlayer((v - 16) * .9); }
}
function hurtCar(c, d, by) {
  if (c.dead) return; c.hp -= d; if (by) c.by = by;
  if (c.driver === 'ai' && c.mode === 'traffic' && d > 3) disturb(c);
  if (c.hp <= 0 && !c.burn && !c.sunk) c.burn = 4.5;
}
function collideCars() {
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const a = cars[i], b = cars[j]; if (!a.awake && !b.awake) continue;
    const m = (a.s.L + b.s.L) / 2 + .3, dx = a.x - b.x, dz = a.z - b.z; if (dx * dx + dz * dz > m * m || Math.abs(a.y - b.y) > 1.5) continue;
    if (a.mode === 'traffic' && b.mode === 'traffic') continue;
    let best = null;
    const ra = a.s.L / 2 - a.s.W * .45, rb = b.s.L / 2 - b.s.W * .45, R = (a.s.W + b.s.W) / 2;
    for (const p of [ra, 0, -ra]) for (const q of [rb, 0, -rb]) {
      const x = dx + Math.sin(a.yaw) * p - Math.sin(b.yaw) * q, z = dz + Math.cos(a.yaw) * p - Math.cos(b.yaw) * q, d = Math.hypot(x, z);
      if (d < R && (!best || R - d > best[0])) best = [R - d, x / (d || 1), z / (d || 1), p, q];
    }
    if (!best) continue;
    const [dep, nx, nz, p, q] = best, ma = a.s.mass, mb = b.s.mass, t = ma + mb;
    const rel = -((a.vx - b.vx) * nx + (a.vz - b.vz) * nz);
    a.awake = b.awake = true;
    for (const [c, o] of [[a, b], [b, a]]) if (c.mode === 'traffic') { if (rel > 1.5 || o.driver === 'player') disturb(c, rel); }
    a.x += nx * dep * mb / t; a.z += nz * dep * mb / t; b.x -= nx * dep * ma / t; b.z -= nz * dep * ma / t;
    // Contact point, then one impulse along the hit and one of friction across it.
    const ha = a.s.W / 2, ax = Math.sin(a.yaw) * p - nx * ha, az = Math.cos(a.yaw) * p - nz * ha, bx = Math.sin(b.yaw) * q + nx * b.s.W / 2, bz = Math.cos(b.yaw) * q + nz * b.s.W / 2;
    const ux = a.vx + a.yawV * az - b.vx - b.yawV * bz, uz = a.vz - a.yawV * ax - b.vz + b.yawV * bx, un = ux * nx + uz * nz;
    if (un < 0) {
      const wasA = -(a.vx * nx + a.vz * nz), wasB = b.vx * nx + b.vz * nz;
      const inv = (x, z) => 1 / ma + 1 / mb + arm(ax, az, x, z) ** 2 / (ma * inertia(a)) + arm(bx, bz, x, z) ** 2 / (mb * inertia(b));
      const J = -un * 1.16 / inv(nx, nz), tx = -nz, tz = nx, T = clamp(-(ux * tx + uz * tz) / inv(tx, tz), -J * .35, J * .35), X = nx * J + tx * T, Z = nz * J + tz * T;
      impulse(a, ax, az, X / ma, Z / ma); impulse(b, bx, bz, -X / mb, -Z / mb);
      if (rel > 3) {
        const me = a.driver === 'player' ? a : b.driver === 'player' ? b : null, o = me === a ? b : a, soft = c => c === me && o.driver === 'cop' ? .6 : 1;
        const mine = me === a ? wasA > wasB : wasB > wasA;   // who drove into whom
        crash(a, rel * mb / t * 1.3 * soft(a), b); crash(b, rel * ma / t * 1.3 * soft(b), a);
        if (me) { o.by = 'player'; if (o.driver === 'cop' && rel > 7 && mine) addHeat(.5); else if (o.driver === 'ai' && rel > 11) addHeat(.12); }
      }
    }
  }
}
function syncCar(c, dt) {
  setRiders(c);
  const r = c.m.root; r.position.set(c.x, c.y, c.z); r.rotation.set(-c.pitch, c.yaw, c.roll);
  c.m.body.rotation.set(c.dive, 0, c.lean); c.m.body.position.y = c.heave;
  c.droop = damp(c.droop, c.air ? .09 : 0, c.air ? 9 : 25, dt); c.m.wheels.forEach((w, i) => { w.position.y = c.s.r - c.droop; w.rotation.x = c.spin; w.rotation.y = i < 2 ? -c.steer : 0; });
  if (c.m.bar) { const on = c.driver === 'cop' && G.heat >= 1, f = Math.floor(G.t * 7) % 2; c.m.bar.forEach((b, i) => { b.scale.y = on ? (f === i ? .22 : .1) : .14; b.visible = !c.dead; }); }
}
function wreck(c) {
  c.dead = true; c.fresh = true; c.hp = 0; c.burn = 0; c.m.paint.material = c.m.detail.material = BURNT; c.m.wheels.forEach(w => w.material = BURNT); c.vy = 6; c.air = .01; c.yawV = rand(-2, 2); c.awake = true;
  const d = c.driver; c.driver = null; c.mode = 'free';
  if (d === 'player') { exitCar(true); hurtPlayer(200); }
  explode(c.x, c.y + .6, c.z, c.by, c);
}
function explode(x, y, z, by, skip) {
  AUDIO.boom(x, z); const near = Math.sqrt(dist2(x, z, P.x, P.z)); G.shake = Math.max(G.shake, clamp(1.4 - near / 45, 0, 1)); if (near < 30) buzz(160);
  burst(26, x, y, z, 11, { c: [0xffd060, 0xff8a2c, 0xffffff, 0xe0421c], s: 1.3, grow: 1.4, life: .6, drag: 2 });
  burst(18, x, y + .5, z, 5, { c: [0x2a2522, 0x453d38, 0x1a1715], s: 1.5, grow: 2.2, life: 2, g: -2.4, a: .8, drag: 1 });
  burst(16, x, y, z, 16, { c: 0xffd890, s: .14, life: .9, g: 14 });
  if (by === 'player') { addHeat(.9); for (const m of ATMS) if (dist2(m.x, m.z, x, z) < 30) hitAtm(m, 200); }
  for (const c of [...cars]) if (c !== skip && !c.dead) { const d = Math.sqrt(dist2(x, z, c.x, c.z)); if (d < 9 && Math.abs(c.y - y) < 6) { const f = 1 - d / 9; if (c.mode === 'traffic') disturb(c); c.awake = true; c.by = by; hurtCar(c, 110 * f + 10, by); c.vx += (c.x - x) / (d + .5) * 11 * f; c.vz += (c.z - z) / (d + .5) * 11 * f; c.vy = 7 * f; c.air = .01; } }
  for (const p of peds) { const d = Math.sqrt(dist2(x, z, p.x, p.z)); if (d < 8 && Math.abs(p.y - y) < 6) hitPed(p, 130 * (1 - d / 8), (p.x - x) / (d + .3) * 9, (p.z - z) / (d + .3) * 9, by, true, { boom: 1 - d / 8 }); }
  if (heli && Math.hypot(heli.x - x, heli.y - y, heli.z - z) < 9) hurtHeli(90);
  if (!P.car && near < 7.5 && Math.abs(P.y - y) < 6) { hurtPlayer(85 * (1 - near / 7.5)); knockPlayer((P.x - x) / (near + .3) * 8, (P.z - z) / (near + .3) * 8); }
  scare(x, z, 45);
}

// ---------- traffic ----------
// Streets are straight on the plan and bent in the world. Paths are worked out on the plan (planLane), then settled into place.
const planLane = (i, j, d, along, off = 2.6) => { const [dx, dz] = W.dirs[d]; return [W.xs[i] + dx * along - dz * off, W.zs[j] + dz * along + dx * off]; };
const laneOf = (i, j, d, along, off) => W.settle(...planLane(i, j, d, along, off), d * Math.PI / 2);
const segLen = (i, j, d) => { const [dx, dz] = W.dirs[d]; return Math.abs(dx ? W.xs[i + dx] - W.xs[i] : W.zs[j + dz] - W.zs[j]); };
// The curved shore roads. A car on one has path.road, and path.coast for which way it is going.
const routeEnd = (i, j) => { for (const r of W.routes) for (const e of [0, 1]) if (r.ends[e].n[0] === i && r.ends[e].n[1] === j) return [r, e]; return null; };
const routePath = (road, dir, s) => ({ road, coast: dir, s, end: road.len - 24 }), routeAt = (road, dir, s, off = 2.6, how = 'at') => road[how](dir > 0 ? 12 + s : road.len - 12 - s, off, dir);
// Stretches of street near Ben, and a random spot on one of them: [node i, node j, direction, metres along, x, z, highway, yaw].
let handy = [], handyAt = null;
function edgeSpot(reach) {
  const [px, pz] = W.back(P.x, P.z); if (!handyAt || dist2(handyAt[0], handyAt[1], px, pz) > 400) { handyAt = [px, pz]; handy = W.edges.filter(e => Math.hypot(Math.max(0, e.x0 - px, px - e.x1), Math.max(0, e.z0 - pz, pz - e.z1)) < 235); }
  if (!handy.length) return null; const e = pick(handy), [dx, dz] = W.dirs[e.d], len = segLen(e.i, e.j, e.d) - 24, mid = (px - W.xs[e.i]) * dx + (pz - W.zs[e.j]) * dz - 12, lo = clamp(mid - reach, 0, len), hi = clamp(mid + reach, 0, len * (e.hwy ? 1 : .85)); if (hi - lo < 2) return null;
  const s = rand(lo, hi), [x, z, yaw] = laneOf(e.i, e.j, e.d, 12 + s); return [e.i, e.j, e.d, s, x, z, e.hwy, yaw];
}
function gapAhead(c, reach) {
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), hl = c.s.L / 2; let best = reach, who = null;
  const test = (x, z, y, r, w, o) => { const dx = x - c.x, dz = z - c.z, f = dx * fx + dz * fz; if (f <= 0 || f - hl - r > best || Math.abs(y - c.y) > 3) return; if (Math.abs(-dx * fz + dz * fx) < c.s.W / 2 + w) { best = Math.max(0, f - hl - r); who = o; } };
  for (const o of cars) if (o !== c) { const a = Math.abs(Math.cos(o.yaw - c.yaw)); test(o.x, o.z, o.y, lerp(o.s.W, o.s.L, a) / 2, lerp(o.s.L, o.s.W, a) / 2 - .1, o); }
  for (const p of peds) if (!p.dead) test(p.x, p.z, p.y, .4, .4, p);
  if (!P.car) test(P.x, P.z, P.y, .6, .6, P);
  return [best, who];
}
function trafficStep(c, dt) {
  const p = c.path, open = !p.turn && !p.coast && W.isHwy(p.i, p.j, p.d); let vt = p.turn ? 6.5 : open ? c.cruise * 1.6 : c.cruise;
  if (p.coast && !p.turn) vt = Math.min(c.cruise * 1.25, Math.sqrt(40 + (p.end - p.s) * 9));
  else if (!p.turn) {
    const left = p.end - p.s, [bi, bj] = [p.i + W.dirs[p.d][0], p.j + W.dirs[p.d][1]];
    if (W.hasSignal(bi, bj)) { const s = signalState(p.d % 2); if (s === 0 || (s === 1 && left > 6)) vt = Math.min(vt, Math.sqrt(Math.max(0, left - .5) * 9)); }
    vt = Math.min(vt, Math.sqrt(40 + left * 9));
  }
  const [gap, who] = gapAhead(c, open ? 30 : 16), jam = who && gap < 3 && c.v < .5 && (who.state === 'walk' || (p.turn && who.mode === 'traffic' && who.path.turn));
  // Two cars nose to nose in a junction, or somebody dithering on a crossing: after a few seconds, creep past.
  c.jam = jam ? (c.jam || 0) + dt : 0; if (c.jam > 3.5) { c.jam = 0; c.creep = 2.4; } c.creep = Math.max(0, (c.creep || 0) - dt);
  vt = c.creep && who !== P && who?.driver !== 'player' && (!who || who.state === 'walk' || who.path?.turn) ? Math.min(vt, 2.4) : Math.min(vt, Math.sqrt(Math.max(0, gap - 2.2) * 8));
  if (who && gap < 5) { c.wait = (c.wait || 0) + dt; if (c.wait > 2.5 && Math.random() < dt * .4) AUDIO.horn(c.x, c.z); if (c.wait > 5 && who !== P && who.driver !== 'player' && !p.turn) { c.over = 3.5; c.wait = 0; } } else c.wait = 0;
  c.over = Math.max(0, (c.over || 0) - dt); 
  // Pull in to the kerb for a siren.
  const siren = !p.turn && heatLevel() > 0 && cars.some(o => o.driver === 'cop' && dist2(o.x, o.z, c.x, c.z) < 1500 && (o.x - c.x) * o.vx + (o.z - c.z) * o.vz < 0); if (siren) vt = Math.min(vt, 3.5);
  p.shift = damp(p.shift || 0, siren ? -.9 : c.over ? 4.4 : 0, siren ? 3 : 1.6, dt);
  c.v = c.v < vt ? Math.min(vt, c.v + 5 * dt) : Math.max(vt, c.v - 16 * dt); p.s += c.v * dt / (c.stretch || 1);
  let x, z, yaw;
  if (p.coast && !p.turn) {
    [x, z, yaw] = routeAt(p.road, p.coast, p.s, 2.6 - p.shift, 'plan');
    if (p.s >= p.end) {   // back onto the grid
      const e = p.road.ends[p.coast > 0 ? 1 : 0], [bi, bj] = e.n, ex = W.exits(bi, bj), nd = pick(ex), dx = Math.sin(yaw), dz = Math.cos(yaw), A = [x, z], B = planLane(bi, bj, nd, 12), [nx, nz] = W.dirs[nd], M = nx * dx + nz * dz > .9 ? [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2] : [W.xs[bi] - dz * 2.6 - nz * 2.6, W.zs[bj] + dx * 2.6 + nx * 2.6];
      c.path = { i: bi, j: bj, d: nd, turn: [A, M, B], s: 0, end: Math.hypot(M[0] - A[0], M[1] - A[1]) + Math.hypot(B[0] - M[0], B[1] - M[1]) };
    }
  } else if (!p.turn) {
    [x, z] = planLane(p.i, p.j, p.d, 12 + p.s, 2.6 - p.shift); const [dx, dz] = W.dirs[p.d]; yaw = Math.atan2(dx, dz);
    if (p.s >= p.end) {
      const bi = p.i + dx, bj = p.j + dz, back = (p.d + 2) % 4, ex = W.exits(bi, bj).filter(d => d !== back), ce = routeEnd(bi, bj), out = ce && Math.random() < .45, nd = out ? ce[0].ends[ce[1]].d : ex.length ? pick(ex) : back;
      const A = [x, z], B = planLane(bi, bj, nd, 12), r1 = [-dz * 2.6, dx * 2.6], [nx, nz] = W.dirs[nd], r2 = [-nz * 2.6, nx * 2.6];
      const M = nd === p.d ? [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2] : [W.xs[bi] + r1[0] + r2[0], W.zs[bj] + r1[1] + r2[1]];
      c.path = { i: bi, j: bj, d: nd, out: out ? [ce[0], ce[1] ? -1 : 1] : null, turn: [A, M, B], s: 0, end: (Math.hypot(M[0] - A[0], M[1] - A[1]) + Math.hypot(B[0] - M[0], B[1] - M[1])) * (nd === p.d ? 1 : .86) };
    }
  } else {
    const t = Math.min(1, p.s / p.end), [A, M, B] = p.turn, u = 1 - t, q = k => u * u * A[k] + 2 * u * t * M[k] + t * t * B[k], dq = k => 2 * u * (M[k] - A[k]) + 2 * t * (B[k] - M[k]);
    x = q(0); z = q(1); yaw = Math.atan2(dq(0), dq(1));
    if (t >= 1) c.path = p.out ? routePath(...p.out, 0) : { i: p.i, j: p.j, d: p.d, s: 0, end: segLen(p.i, p.j, p.d) - 24 };
  }
  [x, z, yaw, c.stretch] = W.settle(x, z, yaw);
  const dy = angDiff(c.yaw, yaw); c.steer = damp(c.steer, clamp(-dy * 3, -.5, .5), 6, dt); c.yaw += dy * Math.min(1, 9 * dt);
  c.vx = Math.sin(c.yaw) * c.v; c.vz = Math.cos(c.yaw) * c.v; c.x = x; c.z = z; c.vf = c.v; c.spin += c.v / c.s.r * dt;
}
function disturb(c, hit = 0) { if (c.mode !== 'traffic') return; c.mode = 'free'; c.awake = true; c.stun = 1.2 + Math.min(2.5, hit * .15); c.flee = Math.random() < .8; c.ctl = [0, 0, true]; c.nav = null; }
// Point the car at a spot and work the pedals. Shared by rattled drivers and the police.
function steerTo(c, x, z, want, dt) {
  const a = angDiff(c.yaw, Math.atan2(x - c.x, z - c.z)), sharp = Math.abs(a);
  if (c.rev > 0) { c.rev -= dt; c.ctl = [-1, clamp(a * 2, -1, 1), false]; return; }
  const v = sharp > .5 ? Math.min(want, 11) : want;
  c.ctl = [clamp((v - c.vf) * .6, -1, 1), clamp(-a * 2.4 - c.yawV * .12, -1, 1), sharp > 1.2 && c.vf > 9 && c.vf < 16];
  if (c.ctl[0] < 0 && c.vf < 2) c.ctl[0] = 0;
  if (Math.abs(c.vf) < 1.2 && want > 3) { c.stuck += dt; if (c.stuck > 1.1) { c.stuck = 0; c.rev = rand(.9, 1.5); } } else c.stuck = 0;
}
// A spot a little further along the street from corner f to corner t, keeping `off` metres right of the middle.
function ahead(c, f, t, off, stop = 1e9) {
  const ax = W.xs[f[0]], az = W.zs[f[1]], ex = W.xs[t[0]] - ax, ez = W.zs[t[1]] - az, l = Math.hypot(ex, ez) || 1, dx = ex / l, dz = ez / l, [x, z] = W.back(c.x, c.z), s = clamp((x - ax) * dx + (z - az) * dz + 13 + speedOf(c) * .65, 0, Math.min(l + 2, stop)); return W.bend(ax + dx * s - dz * off, az + dz * s + dx * off);
}
function follow(c, goal, want, dt) {   // drive the street grid towards a node, braking for the corners
  const after = (n, prev) => { const g = goal && W.nextStep(n[0], n[1], goal[0], goal[1]); if (g) return g; const ex = W.exits(...n).map(d => [n[0] + W.dirs[d][0], n[1] + W.dirs[d][1]]), on = ex.filter(e => !prev || e.join() !== prev.join()); return pick(on.length ? on : ex); };
  if (!c.nav) { const n = W.nearestNode(c.x, c.z); c.nav = { to: n, from: null, next: after(n) }; }
  let n = c.nav, d = Math.sqrt(dist2(c.x, c.z, ...W.node(...n.to)));
  if (d < 12) { const to = goal ? after(n.to, n.from) : n.next; n = c.nav = { from: n.to, to, next: after(to, n.to) }; d = Math.sqrt(dist2(c.x, c.z, ...W.node(...to))); }
  const f = n.from, t = n.to, x = n.next; let spot = W.node(...t), v = want;
  if (f) { const dx = Math.sign(t[0] - f[0]), dz = Math.sign(t[1] - f[1]); const o = c.driver === 'cop' && goal ? .5 : 2; spot = ahead(c, f, t, o); if (x[0] - t[0] !== dx || x[1] - t[1] !== dz) v = Math.min(want, Math.sqrt(100 + 11 * Math.max(0, d - 14))); }
  steerTo(c, ...spot, v, dt);
}
function updateCar(c, dt) {
  if (c.sunk) { c.sunk -= dt; c.y -= dt * .7; c.vx *= .97; c.vz *= .97; c.x += c.vx * dt; c.z += c.vz * dt; if (Math.random() < .3) puff(c.x, W.SEA + .1, c.z, { c: 0xdff2f5, s: .3, life: .6, vy: 1 }); syncCar(c, dt); return; }
  if (c.mode === 'parked') { if (speedOf(c) > .2 || c.driver) c.mode = 'free'; else { c.awake = false; if (c.hp > 60) return; c.mode = 'free'; } }
  if (c.mode === 'traffic') { trafficStep(c, dt); placeCar(c, dt); syncCar(c, dt); return; }
  if (c.driver === 'ai') { if (c.stun > 0) { c.stun -= dt; c.ctl = [0, 0, true]; if (c.stun <= 0 && !c.flee) { ejectDriver(c, false); } } else follow(c, null, 24, dt); }
  else if (c.driver === 'cop') policeDrive(c, dt);
  else if (!c.driver) c.ctl = [0, 0, false];
  const n = speedOf(c) > 14 ? 2 : 1; for (let k = 0; k < n; k++) { driveCar(c, dt / n); placeCar(c, dt / n); collideStatic(c); if (c.gone || c.sunk) return; }
  c.awake = !!c.driver || speedOf(c) > .15 || c.air > 0 || Math.abs(c.yawV) > .05;
  if (c.hp < 45 && !c.dead && Math.random() < dt * (c.burn ? 40 : 9)) { const h = c.s.L * .36, x = c.x + Math.sin(c.yaw) * h, z = c.z + Math.cos(c.yaw) * h; puff(x, c.y + 1, z, c.burn ? { c: pick([0xffc04a, 0xff7a24, 0x2a2522]), s: .6, grow: .8, life: .7, vy: 2.6 } : { c: c.hp < 22 ? 0x3a3532 : 0xb4b0aa, a: .6, s: .4, grow: 1.1, life: 1.3, vy: 1.6 }); }
  if (c.burn > 0) { c.burn -= dt; if (c.burn <= 0) { wreck(c); } }
  if (c.dead && Math.random() < dt * 6) puff(c.x, c.y + 1, c.z, { c: 0x2a2522, a: .6, s: .5, grow: 1.4, life: 2, vy: 1.8 });
  syncCar(c, dt);
}
// Whoever is in the car, sitting where you can see them.
function setRiders(c) {
  const key = c.driver === 'ai' || c.driver === 'cop' ? c.driver : null; if (c.riderKey === key && !c.fresh) return; c.riderKey = key; c.fresh = false; for (const m of c.riderM || []) c.m.body.remove(m); c.riderM = []; if (!key || c.dead) return;
  if (!c.who) { c.who = [key === 'cop' ? COP : pick(PEOPLE)]; if (key === 'cop' ? Math.random() < .5 : Math.random() < .42) c.who.push(key === 'cop' ? COP : pick(PEOPLE)); if (key === 'ai' && !c.s.open && !c.s.box && c.s.cab[1] < -.9 && Math.random() < .3) c.who.push(pick(PEOPLE)); }
  const [x, y, z] = seatOf(c.s); c.who.forEach((o, i) => { const m = new THREE.Mesh(seatedGeo(o, i === 0), MAT.vc); m.position.set(i % 2 ? -x : x, y - (i > 1 ? .04 : 0), i > 1 ? z - .82 : z); c.m.body.add(m); c.riderM.push(m); });
}
function ejectDriver(c, angry) {
  openDoor(c, 1, 1.5); const s = c.s.W / 2 + (angry ? 1 : .6), p = spawnPed(c.x + Math.cos(c.yaw) * s, c.z - Math.sin(c.yaw) * s, angry && Math.random() < .2 ? 'fight' : 'flee', 'civ', c.who && c.who[0]); p.fear = 9; if (angry && c.who) for (const [i, o] of c.who.slice(1).entries()) { const k = -s * (1 + i * .5), q = spawnPed(c.x + Math.cos(c.yaw) * k - Math.sin(c.yaw) * i, c.z - Math.sin(c.yaw) * k - Math.cos(c.yaw) * i, 'flee', 'civ', o); q.src = [c.x, c.z]; if (!i) openDoor(c, -1, 1.4); } c.who = null; if (angry) { p.after = p.state; p.state = 'down'; p.downT = 1.5; p.yaw = c.yaw + Math.PI / 2; p.vx = Math.cos(c.yaw) * 2; p.vz = -Math.sin(c.yaw) * 2; p.src = [c.x, c.z]; } c.driver = null; return p;
}
const inView = (x, z) => { const dx = x - camera.position.x, dz = z - camera.position.z; return dx * Math.sin(CAM.yaw) + dz * Math.cos(CAM.yaw) > -6 && Math.abs(angDiff(CAM.yaw, Math.atan2(dx, dz))) < 1.05; };
const TRAFFIC_TYPES = ['hatch', 'hatch', 'sedan', 'sedan', 'sedan', 'coupe', 'pickup', 'van', 'suv', 'suv', 'taxi', 'taxi'], PARK_TYPES = ['hatch', 'hatch', 'sedan', 'sedan', 'coupe', 'roadster', 'pickup', 'van', 'suv'];
// How crowded each town is, next to Lanter.
const BUSY = { lanter: 1, middel: 1.12, harp: 1.05, step: .75, york: .5, black: .6 };
const LIMITS = TOUCH ? { traffic: 26, peds: 54, hang: 24, parked: 20 } : { traffic: 34, peds: 78, hang: 34, parked: 28 };
const slotRng = makeRng(99); W.parking.forEach(s => { s.on = slotRng() < s.p; s.type = s.type || slotRng.pick(PARK_TYPES); s.color = slotRng.pick(PAINT); });
let popT = 0;
function populate(dt, first) {
  popT -= dt; if (popT > 0 && !first) return; popT = .25;
  const px = P.x, pz = P.z, [mx, mz] = W.back(px, pz), across = (x, z, m) => { const [a, b] = W.back(x, z); return Math.abs(a - mx) > m && Math.abs(b - mz) > m; };   // across: on neither of the streets Ben can see down
  for (const c of [...cars]) {
    if (c.driver === 'player') continue; const d = dist2(c.x, c.z, px, pz);
    if (d > (c.mode === 'traffic' && !c.path.coast && !W.isHwy(c.path.i, c.path.j, c.path.d) ? 165 * 165 : 230 * 230) || (d > 100 * 100 && !inView(c.x, c.z) && (c.mode === 'free' && !c.driver)) || (c.sunk && c.sunk < 0)) { if (c === P.last && d < 210 * 210 && !c.sunk) continue; removeCar(c); }
  }
  const town = W.townAt(px, pz, 40), busy = town ? BUSY[town.id] : 1; let n = cars.filter(c => c.driver === 'ai').length;
  const near = W.nearRoute(px, pz), road = near[3];
  if (near[0] < 150) for (let k = 0; k < (first ? 24 : 2) && n < LIMITS.traffic; k++) {
    const dir = pick([-1, 1]), s = near[1] + rand(-190, 190), q = routePath(road, dir, dir > 0 ? s - 12 : road.len - 12 - s); if (q.s < 5 || q.s > q.end - 20) continue;
    const [x, z, yaw] = routeAt(road, dir, q.s), d = Math.sqrt(dist2(x, z, px, pz)); if (d > 190 || d < (first ? 25 : 70) || (!first && d < 140 && inView(x, z)) || cars.some(c => dist2(c.x, c.z, x, z) < 500)) continue;
    const c = spawnCar(pick(TRAFFIC_TYPES), x, z, yaw, { driver: 'ai', mode: 'traffic' }); c.path = q; c.v = 10; c.cruise = rand(9, 13); n++;
  }
  for (let k = 0; k < (first ? 160 : 6) && n < LIMITS.traffic; k++) {
    const e = edgeSpot(210); if (!e) continue; const [i, j, d, s, x, z, hw, yaw] = e, len = segLen(i, j, d) - 24, q = Math.sqrt(dist2(x, z, px, pz));
    if (q > (hw ? 205 : 140) || q < (first ? 20 : 50) || (!first && q < (hw ? 150 : 100) && inView(x, z)) || cars.some(c => dist2(c.x, c.z, x, z) < (hw ? 700 : 100))) continue;
    const c = spawnCar(pick(TRAFFIC_TYPES), x, z, yaw, { driver: 'ai', mode: 'traffic' }); c.path = { i, j, d, s, end: len }; c.v = 8; c.cruise = rand(9, 13); n++;
  }
  let pk = cars.filter(c => c.slot).length;
  if (pk < LIMITS.parked) for (const s of W.parking) {
    if (!s.on || s.car || (s.used && G.t - s.used < 60)) continue; const d = dist2(s.x, s.z, px, pz);
    if (d > 105 * 105 || (!first && d < 85 * 85 && inView(s.x, s.z)) || cars.some(c => dist2(c.x, c.z, s.x, s.z) < 9)) continue;
    s.car = spawnCar(s.type, s.x, s.z, s.yaw, { mode: 'parked', color: CARS[s.type].cop ? undefined : s.color, slot: s }); if (++pk >= LIMITS.parked) break;
  }
  for (const p of [...peds]) { const d = dist2(p.x, p.z, px, pz); if (d > 112 * 112 || (p.state === 'walk' && d > 50 * 50 && Math.random() < .02 && across(p.x, p.z, 22) && !inView(p.x, p.z)) || (p.dead && d > 45 * 45 && !inView(p.x, p.z))) removePed(p); }
  let m = peds.filter(p => p.kind === 'civ' && !p.spot && !p.post).length;
  let hg = peds.filter(p => p.spot).length;
  const local = HANGS.filter(h => !h.used && Math.abs(h.x - px) < 95 && Math.abs(h.z - pz) < 95);
  for (let k = 0; k < (first ? 400 : 14) && hg < LIMITS.hang && local.length; k++) {
    const h = pick(local), q = Math.sqrt(dist2(h.x, h.z, px, pz)); if (h.used || q > 95 || q < (first ? 6 : 34) || (!first && q < 75 && inView(h.x, h.z)) || (h.pose === 'lie' && G.night > .4)) continue;
    h.used = true; for (const [i, w] of h.who.entries()) { const p = spawnPed(h.x + w[0], h.z + w[1], 'hang', 'civ', h.gang ? thug() : h.look && h.look()); p.yaw = w[2]; if (h.gang) { p.gang = [h.x + w[0], h.z + w[1], w[2]]; p.hp = 70; if (h.arm && i === 0) armThug(p, h.arm); } if (h.y != null) p.y = h.y; p.pose = h.pose; p.spot = h; p.h.prop = null; if (p.h.held) p.h.held.visible = false; p.lead = i === 0; hg++; }
  }
  for (let k = 0; k < (first ? 900 : 24) && m < LIMITS.peds * busy; k++) {
    const c = randomCorner(); if (!c || !W.nodeTown(c[0], c[1])) continue; const e = pick(cornerExits(c)), a = planCorner(c), b = planCorner(e), t = Math.random(), [x, z] = W.bend(lerp(a[0], b[0], t), lerp(a[1], b[1], t)), q = Math.sqrt(dist2(x, z, px, pz));
    if (q > 88 || q < (first ? 6 : 32) || (!first && q < 60 && inView(x, z))) continue;
    if (across(x, z, 13) && Math.random() < .72) continue;   // most of the crowd goes where it can be seen
    const p = spawnPed(x, z, 'walk'); p.from = c; p.to = e; m++;
    if (Math.random() < .3) { const f = spawnPed(x + .7, z + .5, 'walk'); f.from = c; f.to = e; f.pal = p; f.pace = p.pace; m++; } else if (Math.random() < .09) { p.pace = rand(3.2, 4); p.h.prop = null; if (p.h.held) p.h.held.visible = false; }
  }
}

// ---------- pedestrians ----------
const peds = [];
const clearSpot = (x, z) => { let ok = true; W.near(x, z, 1.4, b => { if (!b.r && W.touch(b, x, z)[0] < 1.4) ok = false; }); return ok; };
// Places people settle: benches, beach towels, and corners where friends stop to talk.
const HANGS = [];
for (const b of W.props.bench) { const c = Math.cos(b.ry), s = Math.sin(b.ry), at = k => [c * k, -s * k, b.ry]; HANGS.push({ x: b.x, z: b.z, pose: 'bench', who: Math.sin(b.x) > .2 ? [at(-.45), at(.45)] : [at(.3)] }); }
for (const u of W.props.umbrella) HANGS.push({ x: u.x + Math.cos(u.ry) * 1.1 + Math.sin(u.ry) * .05, z: u.z - Math.sin(u.ry) * 1.1 + Math.cos(u.ry) * .05, pose: 'lie', who: [[0, 0, u.ry]] });
{ const q = makeRng(5150), ring = (x, z, n, o) => { const a = q() * 6; HANGS.push({ x, z, ...o, pose: 'talk', who: Array.from({ length: n }, (_, k) => { const t = a + k / n * TAU; return [Math.sin(t) * .62, Math.cos(t) * .62, t + Math.PI]; }) }); };
  for (let i = 0; i < W.NX; i++) for (let j = 0; j < W.NZ; j++) if (W.nodeTown(i, j)) for (const a of [-1, 1]) for (const b of [-1, 1]) if (q.chance({ york: .3, step: .3, harp: .75, middel: .6 }[W.nodeTown(i, j).id] || .45)) ring(...W.bend(W.xs[i] + a * q.range(9.4, 10.2), W.zs[j] + b * q.range(12, 24)), q.int(2, 3), W.nodeTown(i, j).id === 'black' ? { gang: true, arm: q.chance(.3) ? 'pistol' : null } : null);
  const zb = W.zs[8]; for (let k = 0; k < 12; k++) ring(...W.bend(W.pierX + q.range(-5, 5), zb + 40 + k * 9), 2, { y: .75 }); for (let k = 0; k < 26; k++) ring(...W.bend(q.range(W.xs[7], W.xs[11]), zb + q.range(12, 32)), q.int(2, 4));   // the lake front
  for (let k = 0; k < 12; k++) { const a = q() * 6, d = q.range(12, 26); ring(...W.bend((W.xs[8] + W.xs[9]) / 2 + Math.sin(a) * d, (W.zs[6] + W.zs[7]) / 2 + Math.cos(a) * d), q.int(2, 4)); }   // photographing the pelican
  for (let k = 0; k < 10; k++) { const a = q() * 6; ring(...W.bend((W.xs[13] + W.xs[14]) / 2 + Math.sin(a) * q.range(11, 24), (W.zs[1] + W.zs[2]) / 2 + Math.cos(a) * q.range(11, 24)), q.int(2, 3)); }
  for (let k = 0; k < 12; k++) ring(...W.bend(q.range(-815, -565), 899 + q.range(-1.4, .6)), q.int(1, 2));   // waiting for a taxi outside arrivals
  for (const d of W.doors) { const f = [Math.sin(d.yaw), Math.cos(d.yaw)], l = [f[1], -f[0]]; HANGS.push({ x: d.x, z: d.z, y: d.y, pose: 'fold', look: () => bouncer(), who: [[l[0] * 1.9 - f[0] * .5, l[1] * 1.9 - f[1] * .5, d.yaw], ...(q.chance(.5) ? [[-l[0] * 1.9 - f[0] * .5, -l[1] * 1.9 - f[1] * .5, d.yaw]] : [])] }); }
  W.decks.forEach((d, k) => { if (q.chance(.42)) ring(d.x, d.z, q.int(1, 2), { y: d.y, gang: true, arm: q.chance(.28) ? pick(['pistol', 'shotgun']) : null }); });
  for (const s of W.decks.slice(0, 40)) if (q.chance(.2)) ring(s.x + Math.sin(s.yaw) * 3, s.z + Math.cos(s.yaw) * 3, 2, { y: s.y, gang: true, arm: null });
  for (const b of [[12, 9], [13, 10], [12, 11], [14, 11], [13, 12]]) for (let k = 0; k < 2; k++) { const [x, z] = W.bend((W.xs[b[0]] + W.xs[b[0] + 1]) / 2 + q.range(-20, 20), (W.zs[b[1]] + W.zs[b[1] + 1]) / 2 + q.range(-20, 20)); if (clearSpot(x, z)) ring(x, z, q.int(2, 4), { gang: true, arm: q.chance(.4) ? 'pistol' : null }); } }
const planCorner = c => [W.xs[c[0]] + c[2] * 9.2, W.zs[c[1]] + c[3] * 9.2], cornerPos = c => W.bend(...planCorner(c));
function cornerExits([i, j, a, b]) {
  const o = [[i, j, -a, b], [i, j, a, -b]], jj = j + b, ii = i + a;
  if (b > 0 ? W.V[i][j] && !W.HWV[i][j] : j > 0 && W.V[i][j - 1] && !W.HWV[i][j - 1]) o.push([i, jj, a, -b], [i, jj, a, -b]);
  if (a > 0 ? W.H[i] && W.H[i][j] && !W.HWH[i][j] : i > 0 && W.H[i - 1][j] && !W.HWH[i - 1][j]) o.push([ii, j, -a, b], [ii, j, -a, b]);
  return o;
}
function randomCorner() {
  const n = W.nearestNode(P.x + rand(-90, 90), P.z + rand(-90, 90)); return n && [n[0], n[1], pick([-1, 1]), pick([-1, 1])];
}
function spawnPed(x, z, state, kind = 'civ', look) {
  const h = makeHuman(kind === 'cop' ? COP : look || localLook(x, z)); scene.add(h.root);
  const p = { kind, h, x, z, y: W.ground(x, z, 99), yaw: rand(0, TAU), vx: 0, vz: 0, vy: 0, sp: 0, hp: kind === 'cop' ? 90 : 60, state, fear: state === 'flee' ? 8 : 0, pace: rand(1.2, 1.9), downT: 0, punch: 0, cd: 1, tumble: 0 };
  if (kind === 'cop') { const lv = heatLevel(), q = Math.random(); p.gun = lv >= 4 && q < .5 ? 'rifle' : lv >= 3 && q < .5 ? 'shotgun' : 'pistol'; h.hand.add(new THREE.Mesh(WEAPON_GEO[p.gun], MAT.vc)); }
  peds.push(p); return p;
}
function removePed(p) { if (p.spot && p.lead) p.spot.used = false; if (p.h.body) p.h.body.skeleton.dispose(); scene.remove(p.h.root); const i = peds.indexOf(p); if (i >= 0) peds.splice(i, 1); p.gone = true; }
function scare(x, z, r) { for (const p of peds) if (p.kind === 'civ' && !p.dead && dist2(p.x, p.z, x, z) < r * r) { if (p.gang) { if (p.state !== 'down' && !P.car && dist2(p.x, p.z, P.x, P.z) < 500) p.state = 'fight'; continue; } p.fear = rand(5, 9); if (p.post) continue; p.state = Math.random() < .14 || (p.spot && p.spot.indoors) ? 'cower' : 'flee'; p.src = [x, z]; } }
function hitPed(p, dmg, vx, vz, by, heavy, i = {}) {
  if (p.dead) return; if (i.head) dmg *= 2.6; p.hp -= dmg;
  if (heavy || p.hp <= 0) { p.downT = p.hp <= 0 ? 1e9 : rand(1.6, 2.8); p.vx = vx; p.vz = vz; p.vy = clamp(Math.hypot(vx, vz) * .26, 1, 5); p.tumble = Math.hypot(vx, vz) > 6 ? 1 : 0; p.state = 'down'; p.prone = vx * Math.sin(p.yaw) + vz * Math.cos(p.yaw) > 1; }
  else if (by === 'player') { if (p.gang) rally(p); else if (p.kind === 'civ') { if (Math.random() < .3 && WEAPONS[P.weapon] === WEAPONS.fists) p.state = 'fight'; else { p.state = 'flee'; p.fear = 9; p.src = [P.x, P.z]; } } p.flinch = 1; p.h.flSide = pick([-1, 1]); }
  if (p.hp <= 0) {
    p.dead = true; if (by === 'player') { G.knocked++; addHeat(p.kind === 'cop' ? 1.1 : .55); drop('cash', p.x + rand(-.8, .8), p.z + rand(-.8, .8), p.kind === 'cop' ? 40 : Math.round(rand(5, 45))); if (p.kind === 'cop') drop(p.gun, p.x - .6, p.z + .5); }
  } else if (by === 'player') addHeat(p.kind === 'cop' ? .6 : .22);
  gore(p, i, vx, vz, dmg);
}
function pushOut(o, r) {   // circle against walls and posts
  W.near(o.x, o.z, r, b => {
    let [d, nx, nz, t] = W.touch(b, o.x, o.z); if (b.r) d += b.r * .2; if (d >= r || (b.r ? o.y >= t || o.y <= b.y0 : o.y + .55 >= t || o.y + 1.8 < b.y0)) return;
    o.x += nx * (r - d); o.z += nz * (r - d);
  });
}
function pedCarHits(p, dt) {
  for (const c of cars) {
    const dx = p.x - c.x, dz = p.z - c.z; if (dx * dx + dz * dz > 14 || p.y > c.y + c.s.H - .25 || p.y < c.y - 1.2) continue;
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), f = dx * fx + dz * fz, s = -dx * fz + dz * fx, hl = c.s.L / 2 + .3, hw = c.s.W / 2 + .3;
    if (Math.abs(f) > hl || Math.abs(s) > hw) continue;
    if (p.state === 'down' && speedOf(c) > 3) continue;
    const v = speedOf(c), toward = v > 3.2 && (c.vx * dx + c.vz * dz) > 0;
    if (toward && p.state !== 'down' && !(p === P && P.down > 0)) {
      const dmg = v * 5; if (p === P) { hurtPlayer(v * 2.2); knockPlayer(c.vx * .8, c.vz * .8); } else { hitPed(p, dmg, c.vx * .8 + rand(-1, 1), c.vz * .8 + rand(-1, 1), c.driver === 'player' ? 'player' : 'car', true, { car: v }); bloodyCar(c, v); if (c.driver === 'player') scare(p.x, p.z, 22); }
      AUDIO.thud(p.x, p.z); c.vx *= .94; c.vz *= .94; return;
    }
    if (hl - Math.abs(f) < hw - Math.abs(s)) { const k = Math.sign(f) * (hl - Math.abs(f)); p.x += fx * k; p.z += fz * k; } else { const k = Math.sign(s) * (hw - Math.abs(s)); p.x += -fz * k; p.z += fx * k; }
  }
}
function updatePed(p, dt) {
  const a = { speed: 0 }; let tx = null, tz, want = 0; p.cd -= dt;
  const pd = Math.sqrt(dist2(p.x, p.z, P.x, P.z)); if (p.post && !p.dead && p.state !== 'down' && p.state !== 'clerk') { p.state = 'clerk'; p.fear = Math.max(p.fear, 8); }
  if (p.state === 'down') {
    p.downT -= dt; a.down = true; p.x += p.vx * dt; p.z += p.vz * dt; const v = Math.hypot(p.vx, p.vz), k = Math.max(0, 1 - (p.y <= W.ground(p.x, p.z, p.y) + .06 ? 10 : .4) * dt / Math.max(v, .01)); a.flail = v; a.prone = p.prone; a.rise = p.dead ? 0 : clamp(1 - p.downT / .8, 0, 1); p.vx *= k; p.vz *= k; if (v > .5) pushOut(p, .4);
    if (p.downT <= 0) { p.state = p.kind === 'cop' ? 'chase' : p.after || (p.gang ? 'fight' : 'flee'); p.after = null; p.fear = 6; p.src = [P.x, P.z]; p.tumble = 0; }
  } else if (p.state === 'clerk') clerkThink(p, pd, dt, a);
  else if (p.state === 'home') { const [hx, hz, hy] = p.gang; if (dist2(p.x, p.z, hx, hz) < .2) { p.state = 'hang'; p.yaw = hy; } else { tx = hx; tz = hz; want = 2; } if (pd < 6 && !P.car && !G.over) p.state = 'fight'; }
  else if (p.state === 'hang') { a[p.pose] = true; if (p.gang) sizeUp(p, pd, dt, a); if (p.pose === 'browse') a.look = Math.sin(G.t * .5 + p.h.seed * 6) * .5; if (p.pose === 'bench') a.look = Math.sin(G.t * .35 + p.h.seed * 4) * .6; }
  else if (p.kind === 'cop') { const r = copThink(p, pd, dt, a); if (r) [tx, tz, want] = r; }
  else if (p.state === 'walk') {
    if (!p.to) { const n = W.nearestNode(p.x, p.z); p.to = [n[0], n[1], pick([-1, 1]), pick([-1, 1])]; }
    if (p.pal && (p.pal.gone || p.pal.state !== 'walk')) p.pal = null;
    [tx, tz] = cornerPos(p.to); want = p.pace; if (p.pal) { const q = p.pal; tx = q.x + Math.cos(q.yaw) * .75; tz = q.z - Math.sin(q.yaw) * .75; p.to = q.to; p.from = q.from; const d = Math.sqrt(dist2(tx, tz, p.x, p.z)); tx += Math.sin(q.yaw) * 1.4; tz += Math.cos(q.yaw) * 1.4; want = q.sp < .3 && d < .5 ? 0 : clamp(q.sp + ((tx - p.x) * Math.sin(q.yaw) + (tz - p.z) * Math.cos(q.yaw) - 1.4) * 1.4, .5, 4.4); }
    // Wait at the kerb for the traffic to stop, or just stand about for a moment.
    if (p.from && p.from[0] === p.to[0] && p.from[1] === p.to[1] && W.hasSignal(p.to[0], p.to[1])) { const f = cornerPos(p.from); if (dist2(p.x, p.z, f[0], f[1]) < 1.4 && signalState(p.from[2] !== p.to[2] ? 0 : 1) !== 0) want = 0; }
    if (p.pause > 0) { p.pause -= dt; want = 0; } else if (Math.random() < dt * .02) p.pause = rand(2, 6);
    if (!want) a.look = Math.sin(G.t * .6 + p.h.seed * 5) * .7; if (pd < 7) a.look = clamp(angDiff(p.yaw, Math.atan2(P.x - p.x, P.z - p.z)), -1.1, 1.1) * (Math.abs(angDiff(p.yaw, Math.atan2(P.x - p.x, P.z - p.z))) < 1.7 ? 1 : 0);
    if (!p.pal && dist2(p.x, p.z, tx, tz) < 1) { const prev = p.from, ex = cornerExits(p.to).filter(e => !prev || e.join() !== prev.join()); p.from = p.to; p.to = pick(ex); }
    else if (!p.pal && want && dist2(p.x, p.z, tx, tz) > 90) { const [x, z] = W.back(p.x, p.z), [a, b] = planCorner(p.to), l = Math.hypot(a - x, b - z); [tx, tz] = W.bend(x + (a - x) / l * 6, z + (b - z) / l * 6); }   // round the bend of the street, not across it
    if (P.car && speedOf(P.car) > 9 && pd < 13) { const c = P.car, f = (p.x - c.x) * Math.sin(c.yaw) + (p.z - c.z) * Math.cos(c.yaw); if (f > 0 && Math.abs(-(p.x - c.x) * Math.cos(c.yaw) + (p.z - c.z) * Math.sin(c.yaw)) < 3) { p.state = 'flee'; p.fear = 3; p.src = [c.x, c.z]; } }
  } else if (p.state === 'flee') {
    p.fear -= dt; const s = p.src || [P.x, P.z], d = Math.hypot(p.x - s[0], p.z - s[1]) || 1; p.veer = p.veer ?? rand(-.7, .7); const an = Math.atan2(p.x - s[0], p.z - s[1]) + p.veer;
    tx = p.x + Math.sin(an) * 5; tz = p.z + Math.cos(an) * 5; want = 5.4; if (p.fear <= 0 || d > 70) { p.state = 'walk'; p.to = null; p.from = null; p.veer = undefined; }
  } else if (p.state === 'cower') { p.fear -= dt; a.cower = true; if (p.fear <= 0) p.state = 'walk'; }
  else if (p.state === 'fight') { a.guard = pd < 6;
    if (p.gang && p.gun && pd < 16 && pd > 2.2 && !P.car && !G.over && canSee(p.x, p.y + 1.5, p.z, 18)) thugShoot(p, pd, dt, a); else if (pd > (p.gang ? 26 : 22) || P.car || G.over) p.state = p.gang ? 'home' : 'walk'; else if (pd > 1.25) { tx = P.x; tz = P.z; want = 4.2; }
    else { p.yaw = Math.atan2(P.x - p.x, P.z - p.z); if (p.cd <= 0) { p.cd = rand(.7, 1.3); p.punch = 1; p.combo = (p.combo || 0) + 1; if (P.down <= 0) { hurtPlayer(p.gang ? 3.5 : 6); AUDIO.thud(P.x, P.z); } } }
  } else if (p.state === 'hail') { a.hail = true; p.yaw += angDiff(p.yaw, Math.atan2(P.x - p.x, P.z - p.z)) * Math.min(1, 4 * dt); }
  if (tx != null && (p.kind === 'cop' || p.state === 'fight' || p.state === 'home')) {
    const shop = W.storeAt(tx, tz) || W.storeAt(p.x, p.z) || p.gang; [tx, tz] = W.viaDoor(p.x, p.z, tx, tz);
    // Walking into something? Step round it, one way and then the other.
    if (p.round > 0) { p.round -= dt; const an = Math.atan2(tx - p.x, tz - p.z) + p.way * 1.45; tx = p.x + Math.sin(an) * 3; tz = p.z + Math.cos(an) * 3; }
    else if (shop && want && p.px != null) { p.held = Math.hypot(p.x - p.px, p.z - p.pz) < want * dt * .3 ? (p.held || 0) + dt : 0; if (p.held > .5) { p.held = 0; p.way = -(p.way || (Math.random() < .5 ? 1 : -1)); p.round = rand(.5, 1.1); } }
    p.px = p.x; p.pz = p.z;
  }
  if (p.state === 'walk' && !want) p.sp = damp(p.sp, 0, 8, dt);
  else if (tx != null && want) { p.yaw += angDiff(p.yaw, Math.atan2(tx - p.x, tz - p.z)) * Math.min(1, 9 * dt); p.sp = damp(p.sp, want, 6, dt); }
  else p.sp = p.state === 'down' ? 0 : damp(p.sp, 0, 10, dt);
  if (p.state !== 'down' && p.sp > .05) {
    const ox = p.x, oz = p.z; p.x += Math.sin(p.yaw) * p.sp * dt; p.z += Math.cos(p.yaw) * p.sp * dt;
    if (p.state !== 'walk') { pushOut(p, .35); if (W.ground(p.x, p.z, p.y + .3) < W.SEA - .2) { p.x = ox; p.z = oz; p.veer = (p.veer || 0) + 1.3; } }
  }
  pedCarHits(p, dt);
  const g = W.ground(p.x, p.z, p.y); p.vy -= 15 * dt; p.y += p.vy * dt; if (p.y <= g) { p.y = g; if (p.vy < -3 && p.state === 'down') p.vy = -p.vy * .2; else p.vy = 0; } if (p.y < W.SEA - 1.3) p.y = W.SEA - 1.3;
  p.punch = Math.max(0, p.punch - dt * 3.2); p.flinch = Math.max(0, (p.flinch || 0) - dt * 3.5);
  a.speed = p.sp; a.punch = p.punch; a.combo = p.combo; a.flinch = p.flinch; a.yaw = p.yaw; if ((p.kind === 'cop' || p.gang) && !p.dead && p.gun) a.gun = WEAPONS[p.gun].hold; bleedTick(p, dt); if (a.guard || p.punch) a.guard = true;
  if (dist2(p.x, p.z, camera.position.x, camera.position.z) < 600 && p.state !== 'down' && p.vy === 0) a.gy = footGround(p); if (p.h.held) p.h.held.visible = p.state === 'walk' || p.state === 'hail';
  // People far off or behind the camera are posed less often. Nobody can tell.
  const cd = dist2(p.x, p.z, camera.position.x, camera.position.z); p.skip = (p.skip || 0) + dt; if (!p.dead && p.state !== 'down' && ((cd > 2200 && p.skip < .06) || (cd > 300 && !inView(p.x, p.z) && p.skip < .25))) { p.h.root.position.set(p.x, p.y, p.z); p.h.root.rotation.y = p.yaw; return; }
  poseHuman(p.h, a, p.skip); p.skip = 0; poseRoot(p, dt);
}
function poseRoot(p, dt) {
  const r = p.h.root, dn = p.state === 'down' || p.down > 0; const up = !p.dead && dn ? smooth(clamp(1 - (p === P ? p.down : p.downT) / (p === P ? .6 : .8), 0, 1)) : 0; p.fall = damp(p.fall || 0, dn ? 1 - up : 0, dn ? up ? 30 : 9 : 8, dt); const dir = p.prone ? 1 : -1;
  const spin = p.tumble && p.vy ? (p.roll = (p.roll || 0) + dt * 9) : (p.roll = damp(angDiff(0, p.roll || 0), 0, 6, dt));
  r.position.set(p.x, p.y + p.fall * .16 - p.fall * .02, p.z); r.rotation.set(dir * p.fall * 1.5 + spin, p.yaw, 0);
}

// ---------- police ----------
let copT = 0, heli = null;
const heatLevel = () => Math.floor(G.heat);
function addHeat(n) { const a = heatLevel(), t = W.townAt(P.x, P.z, 260); if (t && t.id === 'black' && !W.storeAt(P.x, P.z)) n *= .5;   // nobody in Blackwash calls it in
  G.heat = Math.min(5.9, G.heat + n * [.8, .7, .55, .4, .35, .35][a]); G.seen = G.t; if (heatLevel() > a) { AUDIO.radioChirp(); if (!a) toast('Somebody called it in.'); } }
function clearHeat() { G.heat = 0; for (const c of cars) if (c.driver === 'cop') { c.driver = null; c.leave = true; } for (const p of [...peds]) if (p.kind === 'cop' && !p.dead) { p.kind = 'civ'; p.state = 'walk'; p.to = null; } if (heli) heli.leave = true; }
// The shop Ben is standing in, if its alarm is going.
const shopAlarm = () => { const s = P.car ? null : W.storeAt(P.x, P.z); return s && G.t < s.alarm ? s : null; };
function updatePolice(dt) {
  const lv = heatLevel(); copT -= dt; if (!lv) G.called = null; else if (G.called == null) { G.called = G.t; G.sought = false; }
  if (lv && !G.over) {
    const units = cars.filter(c => c.driver === 'cop' || (c.s.cop && c.crew && !c.dead && peds.some(p => p.car === c && !p.dead))).length;   // a car whose officers are down no longer counts
    if (copT <= 0 && G.t - G.seen < 3 && units < [0, 1, 1, 2, 3, 4][lv]) {
      copT = 5 - lv * .5; const shore = W.nearRoute(P.x, P.z), road = shore[3];
      for (let k = 0; k < 30; k++) {
        if (shore[0] < 60 && k % 2 && !shopAlarm()) { const side = pick([-1, 1]), s = shore[1] + side * rand(75, 150); if (s < 20 || s > road.len - 20) continue; const [x, z, yaw] = road.at(s, 2.6, -side), q = Math.sqrt(dist2(x, z, P.x, P.z)); if (q < 60 || q > 165 || (q < 110 && inView(x, z))) continue; spawnCar(lv >= 4 && Math.random() < .5 ? 'copsuv' : 'cop', x, z, yaw, { driver: 'cop' }); break; }
        const e = edgeSpot(165); if (!e) continue; const n = [e[0], e[1]], d = e[2], x = e[4], z = e[5], yaw = e[7], q = Math.sqrt(dist2(x, z, P.x, P.z));
        if (q < 65 || q > 165 || (q < 120 && inView(x, z)) || (k < 22 && Math.sin(yaw) * (P.x - x) + Math.cos(yaw) * (P.z - z) < q * .3) || cars.some(c => dist2(c.x, c.z, x, z) < 60)) continue;
        const u = spawnCar(lv >= 4 && Math.random() < .5 ? 'copsuv' : 'cop', x, z, yaw, { driver: 'cop' }), to = [n[0] + W.dirs[d][0], n[1] + W.dirs[d][1]], g = W.nearestNode(P.x, P.z); u.nav = { from: n, to, next: W.nextStep(...to, ...g) || to }; break;
      }
    }
    // A cruiser that has wedged itself somewhere out of sight is swapped for a fresh one.
    for (const c of [...cars]) if (c.driver === 'cop') { const q = dist2(c.x, c.z, P.x, P.z), alarm = shopAlarm(); if (alarm ? q < 900 || c.markX == null || dist2(c.x, c.z, c.markX, c.markZ) > 80 : speedOf(c) >= 1.2 || q <= 900) { c.wedge = 0; c.markX = c.x; c.markZ = c.z; } else c.wedge = (c.wedge || 0) + dt; if (c.wedge > (alarm ? 5 : 4) && ((alarm && q > 12000) || !inView(c.x, c.z))) { removeCar(c); copT = Math.min(copT, .3); G.seen = Math.max(G.seen, G.t - 8); } }
    let seen = (heli && !heli.leave) || !!shopAlarm();   // the alarm gives him away until he leaves
    if (!seen) for (const o of [...cars.filter(c => c.driver === 'cop'), ...peds.filter(p => p.kind === 'cop' && !p.dead)]) if (canSee(o.x, o.y + 1.4, o.z, 45)) { seen = true; break; }
    // Nobody gives up before a unit has had a look round, or 25 seconds have gone by.
    if (!G.sought) G.sought = G.t - G.called > 25 || cars.some(c => (c.driver === 'cop' || c.crew) && dist2(c.x, c.z, P.x, P.z) < 3000);
    if (seen || !G.sought) { G.seen = G.t; G.kx = P.x; G.kz = P.z; } else if (G.t - G.seen > 4) { const a = heatLevel(); G.heat -= dt * .3; if (heatLevel() < a && heatLevel() < 1) { clearHeat(); toast('They lost interest. Shift over.'); } }
  } else if (!lv && G.heat > 0) G.heat = Math.max(0, G.heat - dt * .03);
  if (lv >= 5 && !heli && !G.over) { const m = makeHeli(); const a = rand(0, TAU); heli = { ...m, x: P.x + Math.sin(a) * 220, z: P.z + Math.cos(a) * 220, y: P.y + 50, yaw: 0, hp: 160, cd: 3, a, vx: 0, vz: 0 }; scene.add(m.root); }
  if (heli) updateHeli(dt, lv);
  // Arrest: an officer beside Ben while he is standing still or stopped in a car.
  const slow = P.car ? speedOf(P.car) < 1.6 : P.sp < 7.5, close = lv && !G.over && peds.some(p => p.kind === 'cop' && !p.dead && p.state !== 'down' && Math.abs(p.y - P.y) < 2 && dist2(p.x, p.z, P.x, P.z) < (P.car ? 6 : 2));
  G.bust = close && slow ? G.bust + dt : Math.max(0, G.bust - dt * 1.5); if (G.bust > (P.car ? 4 : 2.8)) gameOver('booked');
}
function canSee(x, y, z, max) { const dx = P.x - x, dy = P.y + 1.2 - y, dz = P.z - z, d = Math.hypot(dx, dy, dz); return d < max && W.ray(x, y, z, dx / d, dy / d, dz / d, d) > d - 1.2; }
// Where to meet Ben if he was last seen out on a highway: the nearest bit of it, unless a shore road is closer.
function openRoad(c) {
  const kx = G.kx ?? P.x, kz = G.kz ?? P.z; if (W.townDist(kx, kz) < 14 || G.t - G.seen > 1) return null; const h = W.nearHighway(kx, kz); return h && h.d < 130 && h.d < W.nearRoute(kx, kz)[0] ? h : null;
}
function policeDrive(c, dt) {
  const lv = heatLevel(); if (!lv || G.over) { follow(c, null, 10, dt); return; }
  const d = Math.sqrt(dist2(c.x, c.z, P.x, P.z)), pv = P.car ? speedOf(P.car) : 0;
  // An alarm brings them to the kerb outside. The street sees more than the shelves do.
  const shop = shopAlarm(), k = shop && W.townDist(c.x, c.z) < 14 ? shop.kerb : openRoad(c), dk = k ? Math.sqrt(dist2(c.x, c.z, k.x, k.z)) : 99;
  if (k && dk >= 11 && d >= (shop ? 15 : 34)) {
    const [ax, az, bx, bz] = [W.xs[k.a[0]], W.zs[k.a[1]], W.xs[k.b[0]], W.zs[k.b[1]]], [x, z] = W.back(c.x, c.z), on = ax === bx ? Math.abs(x - ax) < 9 && z > az - 13 && z < bz + 13 : Math.abs(z - az) < 9 && x > ax - 13 && x < bx + 13;
    if (on) {   // same street: along it, whichever way that is, to the spot
      const u = ax === bx ? 1 : 0, there = k.plan[u], here = [x, z][u], up = there >= here, s = Math.abs(there - (u ? up ? az : bz : up ? ax : bx)); c.nav = null;
      steerTo(c, ...ahead(c, up ? k.a : k.b, up ? k.b : k.a, 0, s), shop ? Math.min(17, 6 + dk * .5) : Math.min(20 + lv * 2.4, 9 + dk * .35), dt);
    } else follow(c, dist2(c.x, c.z, ...W.node(...k.a)) < dist2(c.x, c.z, ...W.node(...k.b)) ? k.a : k.b, 16 + lv * 2, dt); return;
  }
  if ((d < 15 || (shop && dk < 11)) && pv < 3 && c.air === 0) {   // pull up and get out
    c.ctl = [c.vf > 1 ? -1 : 0, 0, true];
    if (Math.abs(c.vf) < 2.5) { c.driver = null; c.crew = lv >= 4 ? 2 : 1; for (let k = 0; k < c.crew; k++) { openDoor(c, k ? -1 : 1, 1.6); const s = (k ? -1 : 1) * (c.s.W / 2 + .7), p = spawnPed(c.x + Math.cos(c.yaw) * s, c.z - Math.sin(c.yaw) * s, 'chase', 'cop'); p.car = c; } }
    return;
  }
  const direct = d < 42 && Math.abs(P.y - c.y) < 5 && W.ray(c.x, c.y + 1.2, c.z, (P.x - c.x) / d, 0, (P.z - c.z) / d, d) > d - 3;
  if (direct) { c.nav = null; const lead = P.car ? clamp(d / 28, 0, .8) : 0; steerTo(c, P.x + (P.car ? P.car.vx * lead : 0), P.z + (P.car ? P.car.vz * lead : 0), P.car ? clamp(pv + (lv < 3 ? clamp((d - 11) * .4, -2, 4) : 4), 9, 16 + lv * 2.4) : Math.min(20, 5 + d * .6), dt); }   // tails Ben at low heat, only rams him higher up
  else {   // take the coast road if that is where Ben went
    // Units only know where Ben was last seen. With nobody there, they cruise about looking.
    const kx = G.kx ?? P.x, kz = G.kz ?? P.z, p = W.nearRoute(kx, kz), road = p[3], m = road.closest(...W.back(c.x, c.z)), mine = W.nearRoute(c.x, c.z); if (G.t - G.seen > 1 && (c.search || dist2(c.x, c.z, kx, kz) < 900)) { if (!c.search) c.nav = null; c.search = true; follow(c, null, 13, dt); return; } c.search = false;
    if (p[0] < 70 && W.townDist(kx, kz) > 14) {
      if (m[0] < 16) { const dir = Math.sign(p[1] - m[1]) || 1, [x, z] = road.at(m[1] + dir * (12 + speedOf(c) * .7), 1.5, dir); c.nav = null; steerTo(c, x, z, 16 + lv * 2, dt); return; }
      const e = road.ends[p[1] < road.len / 2 ? 0 : 1].n; if (dist2(c.x, c.z, ...W.node(...e)) < 700) { const [x, z] = road.at(p[1] < road.len / 2 ? 26 : road.len - 26); steerTo(c, x, z, 14, dt); return; }
      follow(c, e, 16 + lv * 2, dt); return;
    }
    // Stuck out on a shore road Ben has left? Drive to whichever end is nearer him.
    if (mine[0] < 14 && W.townDist(c.x, c.z) > 14) { const [a, b] = mine[3].ends.map(e => dist2(kx, kz, ...W.node(...e.n))), dir = a < b ? -1 : 1, [x, z] = mine[3].at(mine[1] + dir * (12 + speedOf(c) * .7), 1.5, dir); c.nav = null; steerTo(c, x, z, 16 + lv * 2, dt); return; }
    follow(c, W.nearestNode(kx, kz), 16 + lv * 2, dt);
  }
}
function copThink(p, d, dt, a) {
  const lv = heatLevel(); if (p.dead) return null;
  if (!lv || G.over) { p.sp = 0; return null; }
  const c = p.car, far = P.car && speedOf(P.car) > 5 && d > 16 || d > 55;
  if (far) {   // back to the car, or give up the chase on foot
    if (c && !c.gone && !c.dead && !c.driver && !c.sunk) { if (dist2(p.x, p.z, c.x, c.z) < 7) { c.driver = 'cop'; c.nav = null; for (const q of [...peds]) if (q.car === c && !q.dead) removePed(q); c.crew = 0; return null; } return [c.x, c.z, 5]; }
    if (d > 65) { removePed(p); return null; } return [G.kx ?? P.x, G.kz ?? P.z, 4.8];
  }
  const gun = lv >= 3 || G.t - P.shot < 6, see = d < 26 && canSee(p.x, p.y + 1.5, p.z, 26);   // guns stay holstered below three stars unless Ben fires first
  if (gun && see && d > 3) {
    a.aim = true; a.pitch = Math.atan2(P.y - p.y, d); a.recoil = p.kick = Math.max(0, (p.kick || 0) - dt * 6); p.yaw += angDiff(p.yaw, Math.atan2(P.x - p.x, P.z - p.z)) * Math.min(1, 9 * dt);
    if (p.cd <= 0) { const g = p.gun || 'pistol'; p.kick = 1; p.shots = (p.shots || 0) + 1; p.cd = (g === 'rifle' ? p.shots % 4 ? .13 : rand(1.8, 2.8) : g === 'shotgun' ? rand(2, 3) : rand(1.1, 1.9)) / (1 + lv * .05); const hitP = clamp(.46 - d * .011 - (P.car ? .1 : P.sp * .035), .05, .5); copShot(p.x + Math.sin(p.yaw) * .7, p.y + 1.4, p.z + Math.cos(p.yaw) * .7, hitP, g === 'rifle' ? 3 : g === 'shotgun' ? clamp(13 - d * .5, 3, 12) : 4 + lv * .5, g); }
    return d > 14 ? [P.x, P.z, 2.6] : null;
  }
  return d > (P.car ? 2.2 : 1) ? G.t - G.seen > 1.5 && d > 12 ? dist2(p.x, p.z, G.kx, G.kz) > 9 ? [G.kx, G.kz, 4] : null : [P.x, P.z, P.car ? 5 : 5.8] : null;
}
function copShot(x, y, z, chance, dmg, gun = 'pistol') {
  const hit = Math.random() < chance, s = hit ? .15 : 1.4, t = [P.x + rand(-s, s), P.y + 1.1 + rand(-s, s) * .5, P.z + rand(-s, s)];
  tracer([x, y, z], t); AUDIO.shot(gun, x, z); puff(x, y, z, { c: 0xffe9a0, s: .35, life: .06 });
  if (hit) { if (P.car) { hurtCar(P.car, dmg * .8); if (Math.random() < .3) hurtPlayer(dmg * .5); } else { hurtPlayer(dmg); const l = Math.hypot(P.x - x, P.z - z) || 1; spray(P.x, P.y + 1.2, P.z, (P.x - x) / l, (P.z - z) / l, 7, 3.5); P.bleed = 5; if (SET.gore) wound(P.h, 'torso', rand(-.12, .12), rand(.1, .42), Math.random() < .5 ? .13 : -.13); } } else burst(3, ...t, 2, { c: 0xc9c3b8, s: .1, life: .3 });
}
function updateHeli(dt, lv) {
  const h = heli; h.a += dt * .28; if (lv < 5 || G.over) h.leave = true;
  const tx = h.leave ? h.x + (h.x - P.x) : P.x + Math.sin(h.a) * 24, tz = h.leave ? h.z + (h.z - P.z) : P.z + Math.cos(h.a) * 24, ty = h.leave ? h.y + 20 : Math.max(P.y, 0) + 30;
  if (h.hp <= 0) { h.y -= dt * (h.fall = (h.fall || 2) + dt * 14); h.yaw += dt * 5; if (Math.random() < .6) puff(h.x, h.y + 1, h.z, { c: pick([0x2a2522, 0xff8a2c]), s: 1, grow: 1.5, life: 1.2 }); if (h.y < W.ground(h.x, h.z, h.y) + .8) { explode(h.x, h.y, h.z, 'player'); scene.remove(h.root); heli = null; return; } }
  else { h.vx = damp(h.vx, clamp((tx - h.x) * .7, -32, 32), 1.6, dt); h.vz = damp(h.vz, clamp((tz - h.z) * .7, -32, 32), 1.6, dt); h.x += h.vx * dt; h.z += h.vz * dt; h.y = damp(h.y, ty, .8, dt); h.yaw += angDiff(h.yaw, Math.atan2(P.x - h.x, P.z - h.z)) * Math.min(1, 2 * dt); }
  h.root.position.set(h.x, h.y, h.z); h.root.rotation.set(clamp((h.vx * Math.sin(h.yaw) + h.vz * Math.cos(h.yaw)) * .014, -.3, .3), h.yaw, 0); h.rotor.rotation.y += dt * 24;
  h.cd -= dt; if (h.cd <= 0 && !h.leave && h.hp > 0 && Math.hypot(h.x - P.x, h.z - P.z) < 55 && canSee(h.x, h.y, h.z, 80)) { h.n = (h.n || 0) + 1; h.cd = h.n % 6 ? .13 : 2.6; copShot(h.x, h.y, h.z, P.car ? .2 : clamp(.28 - P.sp * .03, .05, .28), 4); }
  if (h.leave && Math.hypot(h.x - P.x, h.z - P.z) > 240) { scene.remove(h.root); heli = null; }
}
function hurtHeli(d) { if (heli) { heli.hp -= d; if (heli.hp <= 0) addHeat(.8); } }

// ---------- pickups ----------
const pickups = [];
function drop(type, x, z, val, o = {}) { const m = new THREE.Mesh(PICKUP_GEO[type], MAT.vc); m.scale.setScalar(o.scale || (type === 'aviators' ? 1.5 : 1.7)); scene.add(m); const p = { type, x, z, val, m, t: o.fixed ? 1e9 : 40, ...o, y: W.ground(x, z, o.y ?? (o.fixed ? W.terrain(x, z) : P.y) + 1) }; pickups.push(p); return p; }
const free = (x, z) => { let ok = W.terrain(x, z) > W.SEA + .1; W.near(x, z, .7, b => { if (W.touch(b, x, z)[0] < .6 && b.top > W.terrain(x, z) + .6 && b.y0 < W.terrain(x, z) + 1.5) ok = false; }); return ok; };
for (const [t, x, z, y] of W.pickupSpots) drop(t, x, z, 0, { fixed: true, y });
// Spare aviators: 36 of the hiding places, as far apart as they will go.
const AVI = (() => { const l = W.spots.filter(s => s[2] != null || free(s[0], s[1])), o = [l.shift()], d = l.map(() => 1e9); while (o.length < 36 && l.length) { let b = 0; l.forEach((s, i) => { d[i] = Math.min(d[i], dist2(s[3], s[4], o[o.length - 1][3], o[o.length - 1][4])); if (d[i] > d[b]) b = i; }); o.push(l.splice(b, 1)[0]); d.splice(b, 1); } return o; })();
AVI.forEach(([x, z, y], i) => { if (!G.found.includes(i)) drop('aviators', x, z, i, { fixed: true, y: y != null ? y + .3 : undefined, id: i }); });
const STAND = W.places.guns;
Object.keys(WEAPONS).slice(1).forEach((t, i) => { const p = drop(t, ...STAND.at((2.5 - i) * 1.15, .3), 0, { fixed: true, price: WEAPONS[t].price, scale: t === 'launcher' ? 1.1 : t.length > 7 || t === 'pistol' ? 2.3 : 1.6 }); p.y = STAND.y + .72; });
const offerOf = p => { if (p.deal) return p; const w = WEAPONS[p.type], own = P.ammo[p.type] > 0; return { label: own ? `${w.name} rounds` : w.name, cost: own ? Math.round(p.price * .3 / 5) * 5 : p.price, full: P.ammo[p.type] >= w.ammo * 4 }; };
function buy(p) {
  if (p.deal) return p.act();
  const o = offerOf(p), w = WEAPONS[p.type]; if (o.full) return toast('You can\'t carry any more of those.'); if (G.cash < o.cost) return toast(`You're $${o.cost - G.cash} short.`);
  G.cash -= o.cost; const had = P.ammo[p.type] || 0; P.ammo[p.type] = Math.min(w.ammo * 4, had + w.ammo); if (!had) setWeapon(p.type); AUDIO.cash(); AUDIO.pick(); toast(`${w.name}: ${P.ammo[p.type]} rounds`); save();
}
const vendor = makeHuman({ ...pick(PEOPLE), hat: 0x5a6b3f, jacket: 0x6d7a4c, open: null, skirt: null }); vendor.prop = null; if (vendor.held) vendor.held.visible = false; const SELLER = STAND.at(0, 1.4); vendor.root.position.set(SELLER[0], STAND.y, SELLER[1]); vendor.root.rotation.y = STAND.yaw; scene.add(vendor.root);
{
  const t = canvasTex(256, 40, g => { g.fillStyle = '#2d3a24'; g.fillRect(0, 0, 256, 40); g.fillStyle = '#f1e6c8'; g.font = '800 30px "Saira Extra Condensed",Impact,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('VESPER SURPLUS', 128, 21, 236); });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1), new THREE.MeshBasicMaterial({ map: t })); m.rotation.y = Math.PI; m.position.set(STAND.x, STAND.y + 2.95, STAND.z - .56); scene.add(m);
}
function updatePickups(dt) {
  G.offer = null; let od = 2.2; const near = dist2(P.x, P.z, STAND.x, STAND.z);
  if (near < 3600) poseHuman(vendor, { speed: 0, fold: near > 20, look: near < 60 ? clamp(angDiff(STAND.yaw, Math.atan2(P.x - SELLER[0], P.z - SELLER[1])), -1, 1) : 0 }, dt);
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i]; if (p.wait > 0) { p.wait -= dt; p.m.visible = p.wait <= 0; continue; } if (p.t < 1e8) p.t -= dt;
    const d = dist2(p.x, p.z, P.x, P.z); p.m.visible = d < 120 * 120; p.m.position.set(p.x, p.y + .75 + Math.sin(G.t * 2.4 + i) * .1, p.z); p.m.rotation.y = p.price ? Math.sin(G.t * .8 + i) * .35 : G.t * 2; p.m.rotation.z = p.price ? Math.PI / 2 : 0; p.m.rotation.x = p.type === 'aviators' || p.type === 'cash' || p.type === 'coffee' ? 0 : p.price ? -Math.PI / 2 : -1.2;
    if (p.price) { if (d < od && !P.car && !P.enter && !G.over && Math.abs(p.y - P.y) < 1.5) { od = d; G.offer = p; } continue; }
    if (d < (P.car ? 5 : 1.9) && Math.abs(p.y - P.y) < 2.2 && !G.over && take(p)) { if (p.fixed && p.type !== 'aviators') p.wait = 90, p.m.visible = false; else p.t = -1; }
    if (p.t < 0) { scene.remove(p.m); pickups.splice(i, 1); }
  }
}
function take(p) {
  if (p.type === 'cash') { G.cash += p.val; AUDIO.cash(); return true; }
  if (p.type === 'coffee') { if (P.hp >= 100) return false; P.hp = Math.min(100, P.hp + 60); AUDIO.cash(); toast('Coffee. Better.'); return true; }
  if (p.type === 'aviators') { G.found.push(p.id); G.cash += 100; AUDIO.found(); toast(`Spare aviators ${G.found.length} of ${AVI.length}. +$100`); save(); return true; }
  const w = WEAPONS[p.type], had = P.ammo[p.type] || 0; P.ammo[p.type] = Math.min(w.ammo * 4, had + (p.fixed ? w.ammo : Math.ceil(w.ammo * .4))); if (!had) setWeapon(p.type); AUDIO.pick(); toast(`${w.name}: ${P.ammo[p.type]} rounds`); return true;
}

// ---------- Ben ----------
const START = W.START;
const P = { x: START.x, z: START.z, y: 0, yaw: 0, vx: 0, vz: 0, vy: 0, sp: 0, hp: 100, car: null, last: null, down: 0, ground: true, swim: false, weapon: 'fists', ammo: { ...G.ammo }, mag: {}, reload: 0, cd: 0, punch: 0, combo: 2, fought: -99, shot: -99, aimT: 0, enter: null, h: makeHuman(BEN), hurtT: -99, land: 0 };
P.y = W.ground(P.x, P.z, 99); scene.add(P.h.root);
let held = null;
function setWeapon(w) { P.weapon = w; P.reload = 0; if (w !== 'fists') P.mag[w] = Math.min(P.mag[w] ?? 99, WEAPONS[w].mag, P.ammo[w] || 0); if (held) P.h.hand.remove(held); held = null; if (w !== 'fists') { held = new THREE.Mesh(WEAPON_GEO[w], MAT.vc); P.h.hand.add(held); } }
function reloadGun() { const w = WEAPONS[P.weapon], n = P.ammo[P.weapon]; if (!w.mag || P.reload > 0 || P.mag[P.weapon] >= Math.min(w.mag, n)) return; P.reload = w.load; AUDIO.reload(w.load); }
function cycleWeapon() { const l = Object.keys(WEAPONS).filter(w => w === 'fists' || P.ammo[w] > 0); setWeapon(l[(l.indexOf(P.weapon) + 1) % l.length]); AUDIO.pick(); }
function hurtPlayer(d) { if (G.over || G.mode !== 'play') return; P.hp -= d; P.hurtT = G.t; G.flash = Math.min(1, G.flash + d / 40); if (d > 4) buzz(25); if (P.hp <= 0) { P.hp = 0; gameOver('out'); } }
function knockPlayer(vx, vz) { P.down = 1.3; P.vx = vx; P.vz = vz; P.prone = vx * Math.sin(P.yaw) + vz * Math.cos(P.yaw) > 1; P.vy = clamp(Math.hypot(vx, vz) * .35, 1, 6); P.tumble = Math.hypot(vx, vz) > 7 ? 1 : 0; P.ground = false; }
function nearestCar(max = 2.4) {
  if (W.storeAt(P.x, P.z)) return null;
  let best = null, bd = max; for (const c of cars) { if (c.dead || c.sunk || Math.abs(c.y - P.y) > 1.6 || speedOf(c) > 9) continue; const dx = P.x - c.x, dz = P.z - c.z, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), f = Math.max(0, Math.abs(dx * fx + dz * fz) - c.s.L / 2), s = Math.max(0, Math.abs(-dx * fz + dz * fx) - c.s.W / 2), d = Math.hypot(f, s); if (d < bd) { bd = d; best = c; } } return best;
}
function enterCar(c) {
  c.wires = c.driver ? 1 : 3;   // someone was driving: the dash is already warm
  if (c.driver === 'ai') { disturb(c); c.stun = 99; ejectDriver(c, true); addHeat(.35); } else if (c.driver === 'cop' || (c.s.cop && !c.slot?.own)) { addHeat(c.driver ? 1.2 : .8); if (c.driver) { const p = ejectDriver(c, false); p.kind = 'cop'; p.gun = 'pistol'; p.h.hand.add(new THREE.Mesh(WEAPON_GEO.pistol, MAT.vc)); } c.crew = 0; }
  c.driver = null; c.mode = 'free'; c.vx *= .3; c.vz *= .3; c.awake = true; { const side = (P.x - c.x) * Math.cos(c.yaw) - (P.z - c.z) * Math.sin(c.yaw) >= 0 ? 1 : -1; P.enter = { c, t: 0, side, from: [P.x, P.y, P.z], yaw: P.yaw }; if (held) held.visible = false; openDoor(c, side, 1.15); } AUDIO.door();
}
// Getting a car that is not Ben's to start: a needle sweeps back and forth, spark it on green.
function startWire(c) { P.wire = { c, need: c.wires || 3, got: 0, m: 0, dir: 1, z: .5, w: .36, ok: 0, bad: 0 }; }
function updateWire(dt) {
  const w = P.wire, c = w.c, seen = w.m;   // judge the tap by what was on screen, then move the needle
  w.m += w.dir * dt / 1.5; if (w.m > 1) { w.m = 2 - w.m; w.dir = -1; } if (w.m < 0) { w.m = -w.m; w.dir = 1; } w.ok = Math.max(0, w.ok - dt); w.bad = Math.max(0, w.bad - dt);
  if (!(INP.spark || INP.firePress || INP.jump) || w.ok > .1 || w.bad > .1) return;
  if (Math.abs(seen - w.z) < w.w / 2 + .03) {
    w.got++; w.ok = .3; AUDIO.spark(true); buzz(20); burst(5, c.x + Math.sin(c.yaw) * .5, c.y + 1, c.z + Math.cos(c.yaw) * .5, 2.5, { c: 0xffe07a, s: .07, life: .3 });
    if (w.got >= w.need) { c.mine = true; P.wire = null; startUp(c); } else { let z; do z = rand(.22, .78); while (Math.abs(z - w.z) < .18); w.z = z; }
  } else { w.bad = .3; w.w = Math.min(1.6, w.w + .1); AUDIO.spark(false); }   // each miss makes it more forgiving
}
function startUp(c) { toast(c.s.name); AUDIO.engineOn(c.type); AUDIO.radioOn(true); }
function sitIn(c, wire) {
  P.enter = null; if (c.gone || c.dead || c.sunk) return; P.car = c; P.last = c; c.driver = 'player'; c.mode = 'free'; c.awake = true; P.vx = P.vz = P.vy = 0; P.down = 0; if (c.slot) { c.slot.used = G.t; c.slot.car = null; c.slot = null; }
  if (held) held.visible = false; P.h.root.visible = true; if (wire && !c.mine) startWire(c); else startUp(c);
}
function exitCar(forced) {
  const c = P.car; if (!c) return; P.wire = null; const v = speedOf(c), s = c.s.W / 2 + .55, lx = Math.cos(c.yaw), lz = -Math.sin(c.yaw); P.car = null; if (c.driver === 'player') c.driver = null; c.ctl = [0, 0, false];
  const spots = [[1, s], [-1, s], [0, c.s.L / 2 + .7]].map(([k, d]) => k ? [c.x + lx * k * d, c.z + lz * k * d] : [c.x - Math.sin(c.yaw) * d, c.z - Math.cos(c.yaw) * d]);
  const ok = spots.find(([x, z]) => { let f = true; W.near(x, z, .35, b => { const [d, , , t] = W.touch(b, x, z); if (!b.r && d < .3 && c.y + .6 < t && c.y + 1.6 > b.y0) f = false; }); return f; }), roof = !ok; if (roof) { P.x = c.x; P.z = c.z; } else { P.x = ok[0]; P.z = ok[1]; } if (roof) P.y = c.y + c.s.H; else P.y = Math.max(c.y, W.ground(P.x, P.z, c.y + .5)); P.yaw = c.yaw; P.h.root.visible = true; if (held) held.visible = true; P.sp = 0; P.vy = 0;
  if (!forced && v < 2.5 && !roof) { const side = ok === spots[0] ? 1 : ok === spots[1] ? -1 : 0; if (side) { P.enter = { c, t: 0, side, out: true, from: [P.x, P.y, P.z], yaw: c.yaw - side * Math.PI / 2 + side * Math.PI }; if (held) held.visible = false; openDoor(c, side, .95); } }
  AUDIO.engineOff(); AUDIO.radioOn(false); if (!forced) AUDIO.door(); if (v > 7 && !forced) { knockPlayer(c.vx * .7, c.vz * .7); hurtPlayer((v - 7) * 1.1); }
  if (FARE.ped && FARE.state === 'ride') endFare('Fare abandoned.');
}
function updateBenOnFoot(dt) {
  const a = {}; P.cd -= dt; P.punch = Math.max(0, P.punch - dt * 3.4); P.aimT -= dt;
  if (P.enter) {
    // Step to the door, pull it, swing in. Runs backwards for getting out.
    const e = P.enter, c = e.c, cs = Math.cos(c.yaw), sn = Math.sin(c.yaw), out = e.out; e.t += dt / (out ? .62 : .95); const q = out ? 1 - e.t : e.t, [seatW, seatY, seatZ] = seatOf(c.s), seatX = seatW * e.side, doorX = (c.s.W / 2 + .52) * e.side, sz = seatZ, dz = sz + .1;
    if (c.gone || c.dead || c.sunk) { P.enter = null; if (held) held.visible = true; return; }
    const at = (lx, lz) => [c.x + cs * lx + sn * lz, c.z - sn * lx + cs * lz], step = smooth(q / .38), sit = smooth((q - .5) / .42), D = at(doorX, dz), S = at(seatX, sz), F = out ? e.from : e.from;
    const gx = lerp(lerp(F[0], D[0], step), S[0], sit), gz = lerp(lerp(F[2], D[1], step), S[1], sit), gyr = W.ground(D[0], D[1], c.y + .5); P.sp = Math.hypot(gx - P.x, gz - P.z) / Math.max(dt, .001); P.x = gx; P.z = gz; P.y = lerp(lerp(F[1], gyr, step), c.y + seatY, sit);
    const face = c.yaw - e.side * Math.PI / 2; P.yaw = q < .5 ? e.yaw + angDiff(e.yaw, face) * step : face + angDiff(face, c.yaw) * smooth((q - .46) / .34); P.vx = P.vz = P.vy = 0;
    if (q > .55) a.sit = true; else if (q > .28) { a.reach = smooth((q - .28) / .1); a.side = e.side; a.speed = 0; a.crouch = smooth((q - .42) / .12) * .16; } else a.speed = Math.min(P.sp, 4);
    a.yaw = P.yaw; poseHuman(P.h, a, dt); poseRoot(P, dt); INP.use = false;
    if (e.t >= 1) { if (out) { P.enter = null; P.sp = 0; if (held) held.visible = true; } else { P.h.key = 'seated'; sitIn(c, true); } } return;
  }
  const deep = W.ground(P.x, P.z, P.y) < W.SEA - 1.35; P.swim = deep && P.y <= W.SEA - 1.1;
  if (P.down > 0) {
    P.down -= dt; a.down = true; a.flail = P.ground ? 0 : 9; a.prone = P.prone; a.rise = P.hp > 0 && !G.over ? clamp(1 - P.down / .6, 0, 1) : 0; P.x += P.vx * dt; P.z += P.vz * dt; gather(0, 0, P.ground ? 9 : .5, dt); P.sp = 0; if (P.down <= 0) P.tumble = 0;
  } else {
    let mx = INP.mx, my = INP.my, m = Math.min(1, Math.hypot(mx, my)); if (G.over) m = 0;
    if (m > .12) {
      const dir = CAM.yaw + Math.atan2(-mx, my), sprint = INP.run, want = P.swim ? (sprint ? 3.6 : 2.4) * m : sprint ? (P.zoom > G.t ? 9.8 : 8.2) : m < .55 ? 2.1 : 5;
      if (P.aimT > 0 && P.weapon !== 'fists') { P.vx = damp(P.vx, Math.sin(dir) * want * .6, 10, dt); P.vz = damp(P.vz, Math.cos(dir) * want * .6, 10, dt); }
      else { P.yaw += angDiff(P.yaw, dir) * Math.min(1, (P.ground ? 13 - P.sp * .8 : 2.5) * dt); const hill = P.ground ? clamp((W.terrain(P.x + Math.sin(P.yaw), P.z + Math.cos(P.yaw)) - W.terrain(P.x, P.z)) * 1.1, -.12, .4) : 0; gather(Math.sin(P.yaw) * want * (1 - hill), Math.cos(P.yaw) * want * (1 - hill), P.ground ? 19 : 4, dt); }
    } else gather(0, 0, P.swim ? 6 : P.ground ? 24 : .8, dt);
    if (INP.jump && (P.ground || P.swim)) { P.vy = P.swim ? 4.2 : 5.7; P.ground = false; }
    P.sp = Math.hypot(P.vx, P.vz);
    const ox = P.x, oz = P.z; P.x += P.vx * dt; P.z += P.vz * dt;
    const rise = W.terrain(P.x, P.z) - P.y; if (rise > .9) { if ((P.swim || P.y < W.SEA - .5) && rise < 3.6) { P.vy = 7.4; P.y += dt * 6; } P.x = ox; P.z = oz; if (P.y > W.terrain(ox + P.vx * .2, oz + P.vz * .2) - .8) { P.x += P.vx * dt * 2; P.z += P.vz * dt * 2; } }
  }
  if (P.x < W.X0 - 130 || P.x > W.X1 + 130 || P.z < W.Z0 - 130 || P.z > W.Z1 + 170) { P.x = clamp(P.x, W.X0 - 130, W.X1 + 130); P.z = clamp(P.z, W.Z0 - 130, W.Z1 + 170); toast('Nothing out here but Tuesday. Swim back.'); }
  if (P.swim && INP.my > .3 | INP.mx * INP.mx > .1 && P.down <= 0) { const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw), t = W.ground(P.x + fx * .8, P.z + fz * .8, W.SEA + 2.2); if (t > W.SEA - .3 && t < W.SEA + 2.1 && W.terrain(P.x + fx * .8, P.z + fz * .8) < W.SEA - 1) { P.x += fx * .8; P.z += fz * .8; P.y = t; P.vy = 1.5; P.swim = false; AUDIO.splash(); } }
  pushOut(P, .36); pedCarHits(P, dt); if (P.car) return;
  let g = W.ground(P.x, P.z, P.y);
  for (const c of cars) if (Math.abs(c.x - P.x) + Math.abs(c.z - P.z) < 5) { const dx = P.x - c.x, dz = P.z - c.z, f = dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw), s = -dx * Math.cos(c.yaw) + dz * Math.sin(c.yaw), t = c.y + c.s.H - .06; if (Math.abs(f) < c.s.L * .36 && Math.abs(s) < c.s.W / 2 && P.y > t - .35 && t > g) { g = t; P.x += c.vx * dt; P.z += c.vz * dt; } }
  P.vy -= 15 * dt; P.y += P.vy * dt;
  if (deep && P.y < W.SEA - 1.35) { if (P.vy < -6) { burst(16, P.x, W.SEA, P.z, 5, { c: [0xdff2f5, 0xa9d6de], s: .3, life: .8, g: 10 }); AUDIO.splash(); } P.y = damp(P.y, W.SEA - 1.32 + Math.sin(G.t * 2) * .05, 8, dt); P.vy = Math.max(P.vy, -1) * .8; P.ground = false; }
  else if (P.y <= g + .02) { if (P.vy < -12) { hurtPlayer((-P.vy - 12) * 8); P.down = 1; } else if (P.vy < -5) { P.land = clamp(-P.vy * .035, 0, .4); P.vx *= .7; P.vz *= .7; } P.y = g; P.vy = 0; P.ground = true; }
  else if (P.ground && P.vy <= 0 && P.y - g < .5) P.y = g; else P.ground = false;
  if (P.reload > 0 && (P.reload -= dt) <= 0) P.mag[P.weapon] = Math.min(WEAPONS[P.weapon].mag, P.ammo[P.weapon]);
  const w = WEAPONS[P.weapon];
  if ((w.auto || P.weapon === 'fists' ? INP.fire : INP.firePress) && P.cd <= 0 && P.down <= 0 && !G.over && !P.swim) attack(w);
  bleedTick(P, dt);
  if (INP.use) { const c = nearestCar(3); if (G.offer) buy(G.offer); else if (c) enterCar(c); }
  P.land = Math.max(0, P.land - dt * .9); a.crouch = P.land * .7; a.speed = P.ground || P.swim ? P.sp : 0; a.air = !P.ground && !P.swim && P.down <= 0 && (P.vy > 1 || P.y - g > .5); a.vy = P.vy; a.swim = P.swim; if (a.air) a.speed = P.sp;
  a.eat = P.eat; a.yaw = P.yaw; a.punch = P.punch; a.combo = P.combo; a.guard = P.weapon === 'fists' && G.t - P.fought < 1.8; a.flinch = clamp(1 - (G.t - P.hurtT) * 3.2, 0, 1); a.recoil = P.kick = Math.max(0, (P.kick || 0) - dt * (w.auto ? 14 : 7)); if (w.pump) a.pump = Math.sin(clamp((G.t - P.shot - .2) / .42, 0, 1) * Math.PI); if (P.reload > 0) a.reload = 1 - P.reload / w.load;
  if (P.weapon !== 'fists') a.gun = w.hold; if (P.aimT > 0 && a.gun) { a.aim = true; a.pitch = clamp(P.aimP || 0, -.9, .9); }
  if (P.sp > .3) { const s = Math.sin(P.yaw), c = Math.cos(P.yaw); a.lz = (P.vx * s + P.vz * c) / P.sp; a.lx = (P.vx * c - P.vz * s) / P.sp; if (!a.aim && a.lz < .8) { a.lz = 1; a.lx = 0; } }
  else { a.fidget = !a.gun && !a.guard && !G.over; const lk = angDiff(P.yaw, CAM.yaw); a.look = P.look = damp(P.look || 0, Math.abs(lk) < 2 ? clamp(lk, -1, 1) : 0, 5, dt); }
  if (P.ground && P.down <= 0) a.gy = footGround(P); const beat = Math.sin(P.h.phase);
  poseHuman(P.h, a, dt); poseRoot(P, dt); if (P.sp > .5 && P.ground && Math.sign(beat) !== Math.sign(Math.sin(P.h.phase))) { AUDIO.step(P.sp); bootprint(P, beat > 0); if (P.sp > 6.5) puff(P.x, P.y + .06, P.z, { c: 0xc9c0ae, a: .35, s: .16, grow: .5, life: .35 }); }
  if (P.hp < 100 && G.t - P.hurtT > 9 && P.hp < 50) P.hp = Math.min(50, P.hp + dt * 4);
}
// Change velocity by at most `rate` a second, the way feet do.
function gather(x, z, rate, dt) { const dx = x - P.vx, dz = z - P.vz, d = Math.hypot(dx, dz), k = d ? Math.min(1, rate * dt / d) : 0; P.vx += dx * k; P.vz += dz * k; }
function attack(w) {
  P.cd = w.rate;
  if (P.weapon === 'fists') {
    P.combo = G.t - P.fought < .9 ? P.combo + 1 : 0; P.fought = G.t; P.punch = 1; const kick = P.combo % 3 === 2; let best = null, bd = 2.1; for (const p of peds) if (!p.dead && Math.abs(p.y - P.y) < 1.3) { const d = Math.sqrt(dist2(p.x, p.z, P.x, P.z)); if (d < bd && Math.abs(angDiff(P.yaw, Math.atan2(p.x - P.x, p.z - P.z))) < 1.3) { bd = d; best = p; } }
    if (best) { P.yaw = Math.atan2(best.x - P.x, best.z - P.z); hitPed(best, w.dmg, Math.sin(P.yaw) * (kick ? 5 : 3), Math.cos(P.yaw) * (kick ? 5 : 3), 'player', kick, { fist: true }); AUDIO.thud(P.x, P.z); buzz(20); scare(P.x, P.z, 9); } else { const m = ATMS.find(m => m.hp > 0 && dist2(m.x, m.z, P.x, P.z) < 3 && Math.abs(angDiff(P.yaw, Math.atan2(m.x - P.x, m.z - P.z))) < 1); if (m) { hitAtm(m, w.dmg * .5); AUDIO.thud(P.x, P.z); buzz(20); } else AUDIO.whoosh(); } return;
  }
  if (P.reload > 0) return; if (P.mag[P.weapon] <= 0) { AUDIO.empty(); reloadGun(); return; }
  const gun = P.weapon; P.ammo[gun]--; P.mag[gun]--; P.kick = w.kick; P.shot = G.t; P.aimT = 1.1;
  const o = camera.position, cp = Math.cos(CAM.pitch), look = [Math.sin(CAM.yaw) * cp, -Math.sin(CAM.pitch), Math.cos(CAM.yaw) * cp];
  const sx = P.x - Math.cos(CAM.yaw) * .25, sy = P.y + 1.42, sz = P.z + Math.sin(CAM.yaw) * .25;
  // Aim assist: lock on to the best target near the middle of the view. Wider on touch.
  let best = null, score = INP.mouse ? .1 : .5;
  const consider = (x, y, z, ref, kind, bias) => { const dx = x - sx, dy = y - sy, dz = z - sz, d = Math.hypot(dx, dy, dz); if (d > w.range || d < .3) return; const yaw = Math.abs(angDiff(CAM.yaw, Math.atan2(dx, dz))), s = yaw + d * .003 + bias + (INP.mouse ? Math.abs(Math.asin(dy / d) + CAM.pitch - .05) * .7 : 0); if (s < score && W.ray(sx, sy, sz, dx / d, dy / d, dz / d, d) > d - 1) { score = s; best = { x, y, z, d, ref, kind }; } };
  for (const p of peds) if (!p.dead) { const dh = Math.hypot(p.x - o.x, p.z - o.z), ray = o.y - Math.tan(CAM.pitch) * dh, ty = p.state === 'down' ? .3 : INP.mouse ? clamp(ray - p.y, .5, 1.7) : p.aimHead ?? (p.aimHead = Math.random() < .16 ? 1.66 : 1.15); consider(p.x, p.y + ty, p.z, p, 'ped', p.kind === 'cop' ? -.06 : 0); }
  for (const c of cars) if (!c.dead && !c.sunk) consider(c.x, c.y + .8, c.z, c, 'car', c.driver === 'cop' ? .02 : .12); if (heli) consider(heli.x, heli.y + 1, heli.z, heli, 'heli', 0); for (const m of ATMS) if (m.hp > 0) consider(...(q => [q[0], m.y + 1.3, q[1]])(m.at(0, .45)), m, 'atm', INP.mouse ? 0 : .22);
  let dir, d;
  if (best) { const s = w.spread || 0; dir = [(best.x - sx) / best.d, (best.y - sy) / best.d, (best.z - sz) / best.d].map(v => v + rand(-s, s) * .5); d = best.d; }
  else { const t = W.ray(o.x, o.y, o.z, ...look, 90), tx = o.x + look[0] * t - sx, ty = o.y + look[1] * t - sy, tz = o.z + look[2] * t - sz, l = Math.hypot(tx, ty, tz) || 1, s = w.spread || 0; dir = [tx / l, ty / l, tz / l].map(v => v + rand(-s, s)); d = Math.min(w.range, W.ray(sx, sy, sz, ...dir, w.range)); }
  P.yaw = Math.atan2(dir[0], dir[2]); P.aimP = Math.asin(clamp(dir[1], -1, 1));
  const long = w.hold === 'smg' ? 1.15 : .9, mx = sx + dir[0] * long, my = sy + dir[1] * long, mz = sz + dir[2] * long, big = w.kick > 1.5;
  puff(mx, my, mz, { c: 0xfff3c4, s: big ? .55 : .32, life: .05 }); puff(mx + dir[0] * .15, my, mz + dir[2] * .15, { c: 0xffa63a, s: big ? .8 : .45, life: .07, a: .7 }); puff(mx, my, mz, { c: 0xd8d2c6, a: .35, s: .2, grow: .9, life: .5, vy: .5 });
  AUDIO.shot(gun, P.x, P.z); scare(P.x, P.z, 38); buzz(w.auto ? 10 : 25); G.shake = Math.max(G.shake, w.rocket ? .25 : big ? .22 : .08);
  const done = () => { if (P.ammo[gun] <= 0) setWeapon('fists'); else if (P.mag[gun] <= 0) { P.reload = w.load + w.rate; AUDIO.reload(w.load + w.rate); } };
  if (w.rocket) { rockets.push({ x: mx, y: my, z: mz, d: dir, t: 4 }); return done(); }
  if (w.pump) AUDIO.pump();
  const rx = -Math.cos(P.yaw), rz = Math.sin(P.yaw); if (gun !== 'revolver') puff(P.x + rx * .2 + dir[0] * .5, sy, P.z + rz * .2 + dir[2] * .5, { c: gun === 'shotgun' ? 0xc8322b : 0xe2b04a, s: .07, vx: rx * rand(1.5, 2.6), vz: rz * rand(1.5, 2.6), vy: rand(1.4, 2.4), g: 12, life: 2.2, fl: W.ground(P.x, P.z, P.y + .3) + .04, hop: true });
  const pel = w.pellets || 1, hitT = best && best.ref, end = [sx + dir[0] * d, sy + dir[1] * d, sz + dir[2] * d];
  for (let k = 0; k < pel; k++) {
    const v = k ? dir.map(q => q + rand(-w.spread, w.spread)) : dir, len = best ? d : W.ray(sx, sy, sz, ...v, w.range), to = [sx + v[0] * len, sy + v[1] * len, sz + v[2] * len]; tracer([mx, my, mz], to);
    if (!best || (pel > 1 && k > 4)) { const reach = W.ray(sx, sy, sz, ...v, w.range); if (reach < w.range - .1) { burst(3, sx + v[0] * reach, sy + v[1] * reach, sz + v[2] * reach, 2.4, { c: [0xffd27a, 0xc9c3b8], s: .1, life: .3, g: 6 }); wallMark(sx, sy, sz, v, w.range, .16, HOLE); } }
  }
  const fall = w.pellets ? w.pellets * clamp(1.2 - d / 20, .12, 1) : 1, dmg = w.dmg * fall;
  if (!best) { if (Math.random() < .25) addHeat(.12); }
  else if (best.kind === 'ped') {
    const p = hitT, push = big ? 7 : 4, head = p.state !== 'down' && best.y - p.y > 1.5; p.aimHead = undefined; hitPed(p, dmg, dir[0] * push, dir[2] * push, 'player', w.pellets && d < 10, { gun, head, d, y: best.y }); if (!SET.gore) burst(4, ...end, 2, { c: 0xd8d0c0, s: .12, life: .3 });
    if (w.pellets) for (const q of [...peds]) if (q !== p && !q.dead) { const dx = q.x - sx, dz = q.z - sz, e = Math.hypot(dx, dz); if (e < 12 && Math.abs(q.y - P.y) < 1.5 && Math.abs(angDiff(P.yaw, Math.atan2(dx, dz))) < .16) hitPed(q, dmg * .5, dir[0] * 5, dir[2] * 5, 'player', false, { gun, d: e }); }
  } else if (best.kind === 'car') { const c = hitT; c.awake = true; if (c.mode === 'parked') c.mode = 'free'; hurtCar(c, dmg * .42, 'player'); if (c.mode === 'traffic') disturb(c); if (c.driver) addHeat(c.driver === 'cop' ? .25 : .1); burst(4, ...end, 4, { c: 0xffd27a, s: .09, life: .3 }); }
  else if (best.kind === 'atm') hitAtm(hitT, dmg);
  else { hurtHeli(dmg); burst(4, ...end, 3, { c: 0xffd27a, s: .14, life: .3 }); }
  done();
}
const rockets = [], rocketMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(.16, .16, .7), new THREE.MeshBasicMaterial({ color: 0xffb04a }), 8); rocketMesh.frustumCulled = false; scene.add(rocketMesh);
function updateRockets(dt) {
  for (let i = rockets.length - 1; i >= 0; i--) {
    const r = rockets[i], v = 42 * dt; r.t -= dt; let boom = r.t <= 0 || W.ray(r.x, r.y, r.z, ...r.d, v + .3) < v + .2 || W.terrain(r.x, r.z) > r.y; r.x += r.d[0] * v; r.y += r.d[1] * v; r.z += r.d[2] * v;
    for (const c of cars) if (dist2(c.x, c.z, r.x, r.z) < 5 && Math.abs(c.y + .7 - r.y) < 1.4 && c !== P.car) boom = true; for (const p of peds) if (!p.dead && dist2(p.x, p.z, r.x, r.z) < 1.4 && Math.abs(p.y + 1 - r.y) < 1.4) boom = true; if (heli && Math.hypot(heli.x - r.x, heli.y + 1 - r.y, heli.z - r.z) < 3.4) boom = true;
    puff(r.x, r.y, r.z, { c: 0xe0dcd4, a: .7, s: .3, grow: 1, life: .7 }); if (boom || r.y < W.SEA) { explode(r.x, r.y, r.z, 'player'); rockets.splice(i, 1); }
  }
  for (let i = 0; i < 8; i++) { const r = rockets[i]; if (r) setInst(rocketMesh, i, r.x, r.y, r.z, Math.atan2(r.d[0], r.d[2]), 1, -Math.asin(clamp(r.d[1], -1, 1))); else setInst(rocketMesh, i, 0, -300, 0); } rocketMesh.instanceMatrix.needsUpdate = true;
}
function updateBenInCar(dt) {
  const c = P.car; P.x = c.x; P.y = c.y; P.z = c.z; P.yaw = c.yaw; P.sp = speedOf(c); P.aimT = 0;
  if (P.wire) updateWire(dt); c.ctl = G.over || P.wire ? [0, 0, true] : [INP.gas - INP.brake, INP.steer, INP.hand];
  if (INP.horn && !P.wire) { AUDIO.horn(c.x, c.z, true); for (const p of peds) if (p.state === 'walk' && dist2(p.x, p.z, c.x, c.z) < 80 && Math.random() < dt * 5) { p.state = 'flee'; p.fear = 2; p.src = [c.x, c.z]; } }
  if (INP.use && !G.over) { exitCar(); return; }
  { const h = P.h.root, [ax, ay, az] = seatOf(c.s), lx = Math.cos(c.yaw), lz = -Math.sin(c.yaw), fx = Math.sin(c.yaw), fz = Math.cos(c.yaw); h.position.set(c.x + lx * ax + fx * az + Math.sin(c.roll) * 0, c.y + ay + c.heave - Math.sin(c.pitch) * -az, c.z + lz * ax + fz * az); h.rotation.set(-c.pitch, c.yaw, c.roll); poseHuman(P.h, { sit: true, steer: c.steer, gas: INP.gas > .2 && !P.wire, wire: !!P.wire }, dt); }
  for (const s of W.sprays) if (dist2(c.x, c.z, s.x, s.z) < 9 && P.sp < 3 && G.t - G.spray > 8) {
    G.spray = G.t; if (c.s.cop) { toast('The shop will not touch a patrol car.'); continue; } if (G.cash < 100) { toast('Respray is $100. Come back richer.'); continue; }
    G.cash -= 100; c.hp = 100; c.burn = 0; const n = pick(PAINT.filter(p => p !== c.color)); c.color = n; if (!c.s.taxi) c.m.paint.material = paintMat(n); clearHeat(); burst(30, c.x, c.y + 1, c.z, 3, { c: [n, 0xffffff], s: .5, grow: 1, life: 1.2 }); AUDIO.spray(); toast('Fixed, painted, forgotten. -$100'); save();
  }
}

// ---------- taxi fares ----------
const FARE = { state: 'idle', ped: null, t: 0, to: null };
const marker = new THREE.Mesh((() => { const g = new GB(); g.tube([{ y: 0, rx: 2.4 }, { y: 2.2, rx: 2.4 }], 12, 0xffffff, false); return g.build(); })(), new THREE.MeshBasicMaterial({ color: 0xf1b81f, transparent: true, opacity: .4, side: THREE.DoubleSide, depthWrite: false })); marker.visible = false; scene.add(marker);
function endFare(msg) { if (FARE.ped && !FARE.ped.gone) { FARE.ped.state = 'walk'; FARE.ped.to = null; } if (msg) toast(msg); FARE.state = 'idle'; FARE.ped = null; FARE.t = 6; FARE.to = null; }
function updateFare(dt) {
  const c = P.car; FARE.t -= dt;
  if (!c || P.wire || !c.s.taxi || heatLevel() || G.over) { if (FARE.state !== 'idle') endFare(FARE.state === 'ride' ? 'Your fare has reconsidered.' : null); marker.visible = false; return; }
  if (FARE.state === 'idle' && FARE.t <= 0) { const l = peds.filter(p => p.state === 'walk' && p.kind === 'civ' && dist2(p.x, p.z, P.x, P.z) > 900 && dist2(p.x, p.z, P.x, P.z) < 110 * 110); if (l.length) { FARE.ped = pick(l); FARE.ped.state = 'hail'; FARE.state = 'hail'; toast('Someone wants a taxi. Follow the yellow marker.'); } else FARE.t = 2; }
  if (FARE.state === 'hail') {
    const p = FARE.ped; if (p.gone || p.state !== 'hail') { endFare(); return; } FARE.to = [p.x, p.z, p.y];
    if (dist2(p.x, p.z, P.x, P.z) < 60 && P.sp < 1.5) { removePed(p); let n = null; const here = W.townAt(P.x, P.z, 60), away = Math.random() < .3; for (let k = 0; k < 400; k++) { const m = [Math.floor(rand(0, W.NX)), Math.floor(rand(0, W.NZ))], t = W.nodeTown(...m), q = t ? dist2(...W.node(...m), P.x, P.z) : 0; if (!t || q < 160 * 160) continue; n = m; if ((away || !here ? t !== here : t === here) && q < 900 * 900) break; } const d = pick(W.exits(...n).filter(d => !W.isHwy(n[0], n[1], d))), q = laneOf(n[0], n[1], d, 30, 4.6).slice(0, 2); FARE.to = [...q, W.terrain(...q)]; FARE.dist = Math.sqrt(dist2(...q, P.x, P.z)); FARE.t = FARE.dist / 9 + 14; FARE.state = 'ride'; toast(`${W.zoneName(...q)}, please.`); AUDIO.door(); }
  } else if (FARE.state === 'ride') {
    if (dist2(FARE.to[0], FARE.to[1], P.x, P.z) < 45 && P.sp < 1.5) { const tip = Math.max(0, Math.round(FARE.t)), pay = Math.round(FARE.dist / 6) + tip; G.cash += pay; AUDIO.cash(); const q = spawnPed(P.x + Math.cos(c.yaw) * 2, P.z - Math.sin(c.yaw) * 2, 'walk'); q.state = 'walk'; FARE.ped = null; endFare(`Fare $${pay - tip}, tip $${tip}.`); save(); }
    else if (FARE.t < 0) endFare('Too slow. They walked.');
  }
  marker.visible = !!FARE.to; if (FARE.to) { marker.position.set(FARE.to[0], FARE.to[2], FARE.to[1]); marker.rotation.y = G.t; }
}

// ---------- falling over and starting again ----------
function gameOver(kind) {
  if (G.over) return; G.over = kind; G.overT = 0; G.slow = .35; if (kind === 'out' && !P.car) { P.down = 99; } AUDIO.over(); stampOver(kind); FARE.state !== 'idle' && endFare();
}
function respawn() {
  const kind = G.over, near = l => l.reduce((a, b) => dist2(a.x, a.z, P.x, P.z) < dist2(b.x, b.z, P.x, P.z) ? a : b), at = near(kind === 'booked' ? W.stations : W.clinics), fee = Math.min(G.cash, kind === 'booked' ? 75 : 100); G.cash -= fee; if (P.car) exitCar(true);
  if (kind === 'booked') { P.ammo = {}; P.mag = {}; setWeapon('fists'); } heal(P.h); P.bleed = P.wet = 0;
  Object.assign(P, { x: at.x, z: at.z, y: W.terrain(at.x, at.z), yaw: at.yaw, vx: 0, vy: 0, vz: 0, hp: 100, down: 0, tumble: 0, fall: 0, enter: null }); CAM.yaw = at.yaw; CAM.pitch = .2; clearHeat(); for (const p of [...peds]) removePed(p); for (const c of [...cars]) if (dist2(c.x, c.z, P.x, P.z) > 1 || true) removeCar(c); P.last = null;
  if (heli) { scene.remove(heli.root); heli = null; } G.over = null; G.slow = 1; G.bust = 0; G.heat = 0; G.hour = (G.hour + 3) % 24; populate(0, true); toast(kind === 'booked' ? `Released. Paperwork: $${fee}` : `Patched up. Bill: $${fee}`); save();
}

// ---------- camera ----------
const CAM = { yaw: 0, pitch: .2, dist: 4.4, idle: 0, x: 0, y: 0, z: 0 };
function updateCamera(dt) {
  const c = P.car, port = innerHeight > innerWidth; CAM.idle += dt;
  if (INP.lx || INP.ly) { CAM.yaw -= INP.lx * SET.sens; CAM.pitch = clamp(CAM.pitch + INP.ly * SET.sens * (SET.invert ? -1 : 1), -.45, 1.15); CAM.idle = 0; INP.lx = INP.ly = 0; }
  if (c) { const v = c.vf; if (CAM.idle > .9 && Math.abs(v) > 2) { const mv = v < -3 ? c.yaw + Math.PI : Math.atan2(c.vx * .5 + Math.sin(c.yaw) * Math.abs(v) * .5, c.vz * .5 + Math.cos(c.yaw) * Math.abs(v) * .5); CAM.yaw += angDiff(CAM.yaw, mv) * (1 - Math.exp(-3.6 * dt)); CAM.pitch = damp(CAM.pitch, .2 - c.pitch * .55, 2.2, dt); } }
  else if (!INP.mouse && CAM.idle > .7 && INP.my > .25 && P.aimT <= 0) CAM.yaw += angDiff(CAM.yaw, P.yaw) * (1 - Math.exp(-1.3 * dt));
  const aim = !c && P.aimT > 0 && P.weapon !== 'fists', want = c ? 5.4 + c.s.L * .38 + Math.min(2.6, Math.abs(c.vf) * .06) : aim ? 2.9 : port ? 4.9 : 4.1;
  CAM.off = damp(CAM.off || 0, c ? 0 : aim ? .65 : .28, 7, dt);
  const rx = -Math.cos(CAM.yaw), rz = Math.sin(CAM.yaw), tx = P.x + rx * CAM.off, ty = P.y + (c ? c.s.H + .55 : P.swim ? 1.7 : 1.62), tz = P.z + rz * CAM.off;
  CAM.ty = CAM.ty == null || Math.abs(CAM.ty - ty) > 6 ? ty : damp(CAM.ty, ty, c ? 14 : 18, dt);
  const cp = Math.cos(CAM.pitch), d = [-Math.sin(CAM.yaw) * cp, Math.sin(CAM.pitch), -Math.cos(CAM.yaw) * cp], hit = W.ray(tx, CAM.ty, tz, ...d, want + .4) - .4;
  CAM.dist = hit < CAM.dist ? Math.max(.7, hit) : damp(CAM.dist, Math.max(.7, hit), 5, dt);
  let x = tx + d[0] * CAM.dist, y = CAM.ty + d[1] * CAM.dist, z = tz + d[2] * CAM.dist; y = Math.max(y, W.terrain(x, z) + .35, W.SEA + .3);
  if (G.shake > 0 && !CALM) { const k = G.shake * G.shake * .5; x += rand(-k, k); y += rand(-k, k); z += rand(-k, k); } G.shake = Math.max(0, G.shake - dt * 1.7);
  camera.position.set(x, y, z); camera.lookAt(tx, CAM.ty, tz); P.h.root.visible = !!c || CAM.dist > .95;
  const fov = (port ? 74 : 58) + (c ? clamp((Math.abs(c.vf) - 18) * .5, 0, 13) : 0); camera.fov = damp(camera.fov, fov, 4, dt); camera.updateProjectionMatrix();
}
// Lift away any tree standing between the lens and Ben.
const hiddenTrees = new Set();
function clearTrees() {
  const want = new Set();
  for (const t of [0, .35, .7]) { const x = lerp(camera.position.x, P.x, t), z = lerp(camera.position.z, P.z, t); W.near(x, z, 2.2, b => { if (b.tree && dist2(b.x, b.z, x, z) < 5 * b.tree.s) want.add(b.tree); }); }
  const put = (p, y) => { setInst(p.im, p.i, p.x, y, p.z, p.ry, p.s); p.im.instanceMatrix.needsUpdate = true; };
  for (const p of want) if (!hiddenTrees.has(p)) { hiddenTrees.add(p); put(p, -300); }
  for (const p of hiddenTrees) if (!want.has(p)) { hiddenTrees.delete(p); put(p, p.y); }
}
function menuCamera(dt) {
  const port = innerHeight > innerWidth, s = CALM ? 0 : Math.sin(G.t * .25), d = port ? 3.7 : 2.9, a = .3 + s * .16; P.yaw = .12;
  camera.position.set(P.x + Math.sin(a) * d, P.y + 1.34 + s * .05, P.z + Math.cos(a) * d); camera.fov = port ? 58 : 46; camera.updateProjectionMatrix();
  const rx = Math.cos(a), rz = -Math.sin(a), o = port ? 0 : -.85 * clamp(camera.aspect / 1.9, .5, 1.15); camera.lookAt(P.x + rx * o, P.y + (port ? .78 : 1.28), P.z + rz * o);
  CAM.yaw = a + Math.PI; poseHuman(P.h, { speed: 0, fold: true, fidget: true }, dt); poseRoot(P, dt);
}

// ---------- shadows and headlights ----------
function updateDecals() {
  let n = 0, h = 0; const add = (x, y, z, w, l, yaw, lift) => { if (n >= 200) return; const g = W.ground(x, z, y + .3), e = .8, sx = (W.ground(x + e, z, g + .4) - W.ground(x - e, z, g + .4)) / (2 * e), sz = (W.ground(x, z + e, g + .4) - W.ground(x, z - e, g + .4)) / (2 * e), k = clamp(1 - (y - g) * .12, .2, 1); E.set(-Math.atan(clamp(sz, -1, 1)), 0, Math.atan(clamp(sx, -1, 1))); Q.setFromEuler(E); Q2.setFromAxisAngle(UP, yaw); Q.multiply(Q2); shadows.setMatrixAt(n++, M4.compose(V3.set(x, g + .05, z), Q, S3.set(w * k, 1, l * k))); };
  if (!P.car && !P.swim) add(P.x, P.y, P.z, 1.1, 1.1, 0);
  for (const c of cars) { if (c.sunk) continue; add(c.x, c.y, c.z, c.s.W * 1.55, c.s.L * 1.28, c.yaw); if (h < 40 && c.driver && G.night > .02 && !c.dead) { const d = c.s.L / 2 + 6.4, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw); headPool.setMatrixAt(h++, M4.compose(V3.set(c.x + fx * d, c.y + .16 + Math.sin(c.pitch) * d, c.z + fz * d), Q.setFromEuler(E.set(-c.pitch, c.yaw + Math.PI, 0)), S3.set(1, 1, 1))); } }
  for (const p of peds) add(p.x, p.y, p.z, 1, 1, 0);
  shadows.count = n; headPool.count = h; shadows.instanceMatrix.needsUpdate = headPool.instanceMatrix.needsUpdate = true;
}
const Q2 = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
function buzz(ms) { try { if (TOUCH && navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* not supported */ } }

// ---------- main loop ----------
function step(dt) {
  G.t += dt; G.hour = (G.hour + dt * 24 / 900) % 24;
  if (P.car) updateBenInCar(dt); else updateBenOnFoot(dt);
  for (const c of [...cars]) if (!c.gone) updateCar(c, dt); collideCars();
  for (const p of [...peds]) if (!p.gone) updatePed(p, dt);
  updatePolice(dt); updateRockets(dt); updatePickups(dt); updateShops(dt); updateLocals(dt); updateFare(dt); populate(dt);
  INP.jump = INP.firePress = INP.use = INP.spark = false;
}
function ambient(dt) {
  updateDebris(dt); updateParts(dt); updateDecals(); updateSky();
  tracers.forEach((t, i) => { if (t.t > 0 && (t.t -= dt) <= 0) { tPos.fill(0, i * 6, i * 6 + 6); tGeo.attributes.position.needsUpdate = true; } });
  sigMesh.forEach((m, ax) => { const s = signalState(ax); m.position.y = [.34, 0, -.34][s]; m.material.color.setHex([0xff3a22, 0xffc02a, 0x3cf08a][s]); });
  TEX.water.offset.set(camera.position.x / 12 + G.t * .012, -camera.position.z / 12 + G.t * .008); water.position.x = camera.position.x; water.position.z = camera.position.z; water.position.y = W.SEA + Math.sin(G.t * .7) * .06; surf.position.y = water.position.y + .05; surf.material.opacity = (.36 + Math.sin(G.t * .7 + 1.4) * .1) * (1 - G.night * .55); sky.position.copy(camera.position); if (!CALM) BREEZE.value = G.t; cullFar(); updateDoors(dt); updateGore(dt);
  wheel.spin.rotation.z += dt * .12; wheel.cabins.forEach(c => c.rotation.z = -wheel.spin.rotation.z);
}
let last = 0;
function frame(now) {
  requestAnimationFrame(frame); const real = Math.min(.1, (now - last) / 1000 || 0); last = now; tick(real);
}
function tick(real) {
  readInput(real);
  if (G.mode === 'play') {
    const dt = real * G.slow, n = Math.max(1, Math.ceil(dt / .025)); for (let i = 0; i < n; i++) step(dt / n);
    if (G.over) { G.overT += real; if (G.overT > 3.4) { hideOver(); respawn(); } }
    updateCamera(real); clearTrees(); ambient(dt);
  } else if (G.mode === 'menu') { G.t += real; for (const c of [...cars]) updateCar(c, real); for (const p of [...peds]) updatePed(p, real); popT = 9; updateLocals(real); menuCamera(real); ambient(real); }
  G.flash = Math.max(0, G.flash - real * 1.6); const u = post.m.uniforms; u.hurt.value = Math.max(G.flash * .8, P.hp < 30 && G.mode === 'play' ? .35 : 0); u.grey.value = damp(u.grey.value, G.over ? .85 : 0, 4, real);
  AUDIO.update(real); updateHud(real);
  renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.setRenderTarget(null); renderer.render(post.s, post.c);
}
