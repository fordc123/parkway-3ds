'use strict';
// All sound is synthesised: effects from noise and oscillators, radio from small step sequencers.

const AUDIO = (() => {
  let ac = null, master, sfx, music, noise, eng = null, siren = null, chop = null, radio = false, station = 0, stepN = 0, nextT = 0, chirpT = 0;
  const STATIONS = ['Dockside FM', 'Night Shift 94', 'Rust Radio', 'Radio off'];
  function init() {
    if (ac) { if (ac.state !== 'running') ac.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    ac = new C(); master = ac.createDynamicsCompressor(); master.connect(ac.destination);
    sfx = ac.createGain(); music = ac.createGain(); sfx.connect(master); music.connect(master); volumes();
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const mk = type => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; g.gain.value = 0; o.connect(g); g.connect(sfx); o.start(); return { o, g }; };
    const f = ac.createBiquadFilter(), g = ac.createGain(), a = ac.createOscillator(), b = ac.createOscillator(); a.type = 'sawtooth'; b.type = 'square'; f.type = 'lowpass'; f.frequency.value = 400; g.gain.value = 0; a.connect(f); b.connect(f); f.connect(g); g.connect(sfx); a.start(); b.start(); eng = { a, b, f, g, on: false };
    const sk = ac.createBufferSource(), sf = ac.createBiquadFilter(), sg = ac.createGain(); sk.buffer = noise; sk.loop = true; sf.type = 'bandpass'; sf.frequency.value = 1500; sf.Q.value = 5; sg.gain.value = 0; sk.connect(sf); sf.connect(sg); sg.connect(sfx); sk.start(); eng.skid = sg;
    const sea = ac.createBufferSource(), wf = ac.createBiquadFilter(), wg = ac.createGain(); sea.buffer = noise; sea.loop = true; wf.type = 'lowpass'; wf.frequency.value = 420; wg.gain.value = 0; sea.connect(wf); wf.connect(wg); wg.connect(sfx); sea.start(); eng.sea = wg; eng.jet = ac.createGain(); eng.jet.gain.value = 0; const jf = ac.createBiquadFilter(); jf.type = 'bandpass'; jf.frequency.value = 700; jf.Q.value = .6; sea.connect(jf); jf.connect(eng.jet); eng.jet.connect(sfx);
    siren = mk('triangle'); chop = mk('sawtooth'); chop.o.frequency.value = 24;
  }
  function volumes() { if (ac) { sfx.gain.value = SET.sfx; music.gain.value = radio ? SET.music * .55 : 0; } }
  const vol = (x, z, r = 60) => x == null ? 1 : clamp(1 - Math.sqrt(dist2(x, z, P.x, P.z)) / r, 0, 1) ** 1.6;
  function hiss(t, len, type, f0, f1, v, out = sfx, q = 1) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + len); s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random() * .8); s.stop(t + len + .02);
  }
  function tone(t, len, type, f0, f1, v, out = sfx, cut) {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + .006); g.gain.exponentialRampToValueAtTime(.0008, t + len);
    if (cut) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(cut, t); f.frequency.exponentialRampToValueAtTime(cut * .35, t + len); o.connect(f); f.connect(g); } else o.connect(g);
    g.connect(out); o.start(t); o.stop(t + len + .02);
  }
  const on = f => (...a) => { if (ac && ac.state === 'running') f(ac.currentTime, ...a); };

  // ---------- radio ----------
  const hz = n => 440 * 2 ** ((n - 69) / 12);
  const kick = (t, v = .8) => tone(t, .2, 'sine', 140, 42, v, music), snare = (t, v = .35) => { hiss(t, .15, 'highpass', 1400, 900, v, music); tone(t, .09, 'triangle', 220, 150, v * .7, music); }, hat = (t, v = .1) => hiss(t, .04, 'highpass', 7500, 7000, v, music);
  const tune = makeRng(Date.now() & 0xffff); let mel = [];
  const phrase = (scale, density) => Array.from({ length: 16 }, () => tune.chance(density) ? tune.pick(scale) : null);
  const PLAY = [
    { bpm: 92, f(t, s, bar) {   // slow shuffle, round bass, electric-piano stabs
      const root = [45, 41, 43, 40][bar % 4], q = s % 16; if (q === 0 || q === 7 || q === 10) kick(t); if (q === 4 || q === 12) snare(t); if (q % 2 === 0) hat(t, q % 4 ? .12 : .06);
      if ([0, 3, 6, 10, 14].includes(q)) tone(t, .26, 'triangle', hz(root + (q === 6 ? 7 : q === 14 ? 10 : 0)), hz(root), .55, music, 700);
      if (q === 2 || q === 9) for (const n of [12, 15, 19, 22]) tone(t, .42, 'sine', hz(root + n + 7), hz(root + n + 7), .09, music);
      if (s % 64 === 0) mel = phrase([69, 72, 74, 76, 79, 81], .32); const m = mel[q]; if (m && bar % 4 > 1) tone(t, .3, 'square', hz(m), hz(m), .07, music, 1800);
    } },
    { bpm: 112, f(t, s, bar) {   // arpeggiated synths, four on the floor
      const root = [38, 34, 41, 36][(bar >> 1) % 4], q = s % 16, minor = (bar >> 1) % 4 === 0, ch = [0, minor ? 3 : 4, 7, 12, 7, minor ? 3 : 4]; if (q % 4 === 0) kick(t, .75); if (q === 4 || q === 12) snare(t, .28); if (q % 4 === 2) hat(t, .14);
      tone(t, .11, 'sawtooth', hz(root + (q % 4 === 3 ? 12 : 0)), hz(root), .2, music, 620); const a = root + 24 + ch[s % 6]; tone(t, .16, 'square', hz(a), hz(a), .05, music, 2400);
      if (q === 0 && bar % 2 === 0) for (const n of ch.slice(0, 3)) tone(t, 2, 'sawtooth', hz(root + 24 + n), hz(root + 24 + n), .035, music, 1300);
      if (s % 128 === 0) mel = phrase([74, 77, 79, 81, 84], .28); const m = mel[q]; if (m && bar % 8 > 3) tone(t, .4, 'sawtooth', hz(m), hz(m), .06, music, 2600);
    } },
    { bpm: 168, f(t, s, bar) {   // three-chord garage racket
      const root = [40, 40, 45, 43, 40, 47, 45, 40][bar % 8], q = s % 16; if (q === 0 || q === 6 || q === 8) kick(t, .8); if (q % 8 === 4) snare(t, .45); if (q % 2 === 0) hat(t, .13);
      if (q % 2 === 0) { for (const n of [0, 7, 12]) tone(t, .15, 'sawtooth', hz(root + n), hz(root + n), .1, music, q % 4 ? 1100 : 2100); tone(t, .15, 'square', hz(root - 12), hz(root - 12), .14, music, 500); }
      if (s % 64 === 0) mel = phrase([64, 67, 69, 71, 74, 76], .5); const m = mel[q]; if (m && bar % 8 > 5) tone(t, .13, 'square', hz(m), hz(m), .08, music, 3000);
    } }];
  function runRadio() {
    if (!radio || station === 3 || G.mode !== 'play') { nextT = 0; return; }
    const now = ac.currentTime; if (nextT < now - .3) nextT = now + .06;
    while (nextT < now + .16) { const s = PLAY[station]; s.f(nextT, stepN, stepN >> 4); stepN++; nextT += 15 / s.bpm; }
  }

  return {
    init, volumes, STATIONS,
    crash: on((t, v, x, z) => { const k = vol(x, z); if (k < .02) return; hiss(t, .16 + v * .35, 'lowpass', 3200, 240, v * .9 * k); tone(t, .15, 'square', 130, 50, v * .3 * k); if (v > .4) hiss(t + .05, .35, 'highpass', 4200, 6000, v * .25 * k); }),
    boom: on((t, x, z) => { const k = Math.max(.1, vol(x, z, 160)); hiss(t, 1.5, 'lowpass', 1600, 50, 1.2 * k); tone(t, .7, 'sine', 100, 26, 1 * k); }),
    shot: on((t, w, x, z) => {
      const k = Math.max(.06, vol(x, z, 90)); if (w === 'launcher') { hiss(t, .7, 'bandpass', 500, 2000, .7 * k); return; }
      const [len, top, end, v, f, tail] = { smg: [.08, 6500, 700, .5, 300, .1], revolver: [.24, 5200, 260, .85, 170, .5], shotgun: [.3, 4200, 180, 1, 130, .6], rifle: [.13, 8000, 500, .7, 220, .35] }[w] || [.16, 6500, 500, .55, 260, .2];
      hiss(t, len, 'lowpass', top, end, v * k); tone(t, .06 + len * .3, 'square', f, f * .22, v * .45 * k); hiss(t + .03, tail, 'lowpass', 900, 120, v * .3 * k);
    }),
    squelch: on((t, x, z) => { const k = vol(x, z, 40); if (k < .03) return; hiss(t, .09, 'lowpass', 1100, 200, .5 * k); hiss(t + .05, .14, 'bandpass', 620, 240, .35 * k); }),
    reload: on((t, len) => { hiss(t + len * .15, .05, 'highpass', 1700, 2600, .3); hiss(t + len * .74, .06, 'highpass', 1400, 2300, .35); tone(t + len * .74, .05, 'square', 190, 120, .1); hiss(t + len * .9, .05, 'highpass', 2500, 3600, .3); }),
    pump: on(t => { hiss(t, .06, 'bandpass', 1500, 900, .4); hiss(t + .13, .06, 'bandpass', 1100, 1900, .42); }),
    empty: on(t => hiss(t, .03, 'highpass', 2600, 3200, .25)),
    splash: on(t => hiss(t, .8, 'bandpass', 900, 300, .8)),
    thud: on((t, x, z) => { const k = vol(x, z); tone(t, .12, 'sine', 170, 55, .8 * k); hiss(t, .07, 'lowpass', 1400, 400, .4 * k); }),
    whoosh: on(t => hiss(t, .13, 'bandpass', 700, 1500, .22)),
    step: on((t, sp) => { hiss(t, .06, 'lowpass', 750, 240, clamp(sp * .035, .07, .22)); tone(t, .045, 'sine', 95, 60, .16); }),
    cash: on(t => { tone(t, .08, 'square', 988, 988, .09); tone(t + .07, .2, 'square', 1319, 1319, .09); }),
    found: on(t => [659, 784, 988, 1319].forEach((f, i) => tone(t + i * .08, .25, 'square', f, f, .09))),
    pick: on(t => { hiss(t, .05, 'highpass', 2500, 3500, .25); hiss(t + .09, .05, 'highpass', 1800, 2500, .3); }),
    spark: on((t, ok) => { hiss(t, .05, 'highpass', 5000, 3000, .3); if (ok) { tone(t, .05, 'square', 1500, 700, .07); for (let i = 0; i < 3; i++) tone(t + .08 + i * .09, .06, 'sawtooth', 75, 55, .16); } else tone(t, .12, 'square', 120, 70, .1); }),
    door: on(t => { hiss(t, .06, 'lowpass', 900, 300, .5); tone(t + .02, .09, 'sine', 110, 60, .5); }),
    spray: on(t => { for (let i = 0; i < 4; i++) hiss(t + i * .24, .2, 'highpass', 3000, 5000, .3); }),
    over: on(t => { [196, 185, 175, 131].forEach((f, i) => tone(t + i * .3, .6, 'triangle', f, f * .98, .35)); }),
    radioChirp: on(t => { hiss(t, .1, 'bandpass', 1800, 1800, .3, sfx, 4); tone(t + .1, .07, 'square', 1200, 1200, .07); hiss(t + .2, .25, 'bandpass', 1500, 1300, .2, sfx, 6); }),
    horn: on((t, x, z, me) => { if (me) { if (t < chirpT) return; chirpT = t + .16; } const k = me ? .8 : vol(x, z, 50); if (k < .02) return; const l = me ? .22 : .35; tone(t, l, 'square', 392, 392, .11 * k); tone(t, l, 'square', 494, 494, .11 * k); }),
    engineOn(type) { if (eng) { eng.on = true; eng.base = { van: 38, pickup: 36, suv: 40, copsuv: 42, coupe: 58, roadster: 54, hatch: 56 }[type] || 47; } }, engineOff() { if (eng) eng.on = false; },
    radioOn(v) { radio = v; if (v) { stepN = 0; nextT = 0; } volumes(); if (v && station < 3) setTimeout(() => radio && toast(STATIONS[station]), 1500); },
    nextStation() { station = (station + 1) % 4; stepN = 0; nextT = 0; if (ac) hiss(ac.currentTime, .2, 'bandpass', 900, 2600, .15, sfx, 3); toast(STATIONS[station]); },
    update() {
      if (!ac || ac.state !== 'running') return; const t = ac.currentTime, c = P.car, run = G.mode === 'play';
      const set = (p, v, k = .06) => p.setTargetAtTime(v, t, k);
      if (c && eng.on && run) { const v = Math.abs(c.vf), gear = Math.min(4, Math.floor(v / 9.5)), r = (v - gear * 9.5) / 9.5, rpm = eng.base * (1 + (gear ? .45 : .1) + r * 1.15 + (INP.gas ? .12 : 0)); set(eng.a.frequency, rpm); set(eng.b.frequency, rpm * .502); set(eng.f.frequency, 260 + r * 500 + (INP.gas ? 550 : 0)); set(eng.g.gain, INP.gas ? .2 : .11); set(eng.skid.gain, c.air ? 0 : clamp(((c.slip || 0) - 3) * .035, 0, .22)); }
      else { set(eng.g.gain, 0); set(eng.skid.gain, 0); }
      let near = 1e9; if (run && heatLevel()) for (const o of cars) if (o.driver === 'cop' && o !== c) near = Math.min(near, dist2(o.x, o.z, P.x, P.z));
      set(siren.g.gain, near < 1e9 ? .12 * clamp(1 - Math.sqrt(near) / 150, 0, 1) : 0); set(siren.o.frequency, 760 + Math.sin(G.t * (near < 900 ? 9 : 2.6)) * 260, .02);
      const h = heli && run ? clamp(1 - Math.hypot(heli.x - P.x, heli.y - P.y, heli.z - P.z) / 170, 0, 1) : 0, j = run && JET.on ? clamp(1 - Math.hypot(JET.x - P.x, JET.y - P.y, JET.z - P.z) / 520, 0, 1) : 0; set(chop.g.gain, h * .3); set(eng.jet.gain, j * j * .5 * JET.thrust);
      set(eng.sea.gain, run || G.mode === 'menu' ? .015 + .15 * clamp(1 - W.shore(P.x, P.z) / 110, 0, 1) * (.7 + .3 * Math.sin(G.t * .6)) : 0, .3); music.gain.value = radio && run ? SET.music * .55 : 0; runRadio();
    },
  };
})();
