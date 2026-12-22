// All the game's sound, made on the spot from oscillators and noise: nothing to download.
// One-off sounds (meow, chime, fanfare), and a quiet background that follows the player:
// waves and gulls near the sea, footsteps that suit the ground, and carols at the Moor tree.

// Tunes as [midi note, beats]. All traditional or long out of copyright.
export const CAROLS = [
  { bpm: 176, notes: [   // Jingle Bells
    [71, 1], [71, 1], [71, 2], [71, 1], [71, 1], [71, 2], [71, 1], [74, 1], [67, 1.5], [69, 0.5], [71, 4],
    [72, 1], [72, 1], [72, 1.5], [72, 0.5], [72, 1], [71, 1], [71, 1], [71, 0.5], [71, 0.5], [71, 1], [69, 1], [69, 1], [71, 1], [69, 2], [74, 2],
    [71, 1], [71, 1], [71, 2], [71, 1], [71, 1], [71, 2], [71, 1], [74, 1], [67, 1.5], [69, 0.5], [71, 4],
    [72, 1], [72, 1], [72, 1.5], [72, 0.5], [72, 1], [71, 1], [71, 1], [71, 0.5], [71, 0.5], [74, 1], [74, 1], [72, 1], [69, 1], [67, 4]] },
  { bpm: 138, notes: (() => {   // Deck the Halls
    const a = [[72, 1.5], [70, 0.5], [69, 1], [67, 1], [65, 1], [67, 1], [69, 1], [65, 1], [67, 0.5], [69, 0.5], [70, 0.5], [67, 0.5], [69, 1.5], [67, 0.5], [65, 1], [64, 1], [65, 2]];
    const b = [[67, 1.5], [69, 0.5], [70, 1], [67, 1], [69, 1.5], [70, 0.5], [72, 1], [67, 1], [69, 0.5], [71, 0.5], [72, 1], [74, 0.5], [76, 0.5], [77, 1], [76, 1], [74, 1], [72, 2]];
    const c = [[72, 1.5], [70, 0.5], [69, 1], [67, 1], [65, 1], [67, 1], [69, 1], [65, 1], [74, 0.5], [74, 0.5], [74, 0.5], [74, 0.5], [72, 1.5], [70, 0.5], [69, 1], [67, 1], [65, 2]];
    return [...a, ...a, ...b, ...c];
  })() },
  { bpm: 150, notes: [   // We Wish You a Merry Christmas
    [62, 1], [67, 1], [67, 0.5], [69, 0.5], [67, 0.5], [66, 0.5], [64, 1], [64, 1], [64, 1], [69, 1], [69, 0.5], [71, 0.5], [69, 0.5], [67, 0.5], [66, 1], [62, 1],
    [62, 1], [71, 1], [71, 0.5], [72, 0.5], [71, 0.5], [69, 0.5], [67, 1], [64, 1], [62, 0.5], [62, 0.5], [64, 1], [69, 1], [66, 1], [67, 2],
    [62, 1], [67, 1], [67, 1], [67, 1], [66, 2], [66, 1], [67, 1], [66, 1], [64, 1], [62, 2], [69, 1], [71, 1], [69, 1], [67, 1], [74, 1], [62, 1], [62, 0.5], [62, 0.5], [64, 1], [69, 1], [66, 1], [67, 2]] },
];
export const CAROL_RANGE = 42;   // metres from the tree where the music has faded to nothing
const hz = (n) => 440 * 2 ** ((n - 69) / 12);
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// muted(): is the sound button off? makeCtx: swapped for an offline context when measuring levels.
export function makeSound(muted, makeCtx = () => new (window.AudioContext || window.webkitAudioContext)()) {
  let ctx = null, out = null, bed = null, noise = null;

  function start() {
    if (ctx) return true;
    try { ctx = makeCtx(); } catch { return false; }
    out = ctx.createDynamicsCompressor(); out.connect(ctx.destination);
    // four seconds of soft noise, joined end to start so the loop doesn't click
    const n = ctx.sampleRate * 4, fade = Math.floor(ctx.sampleRate * 0.4), raw = new Float32Array(n + fade);
    for (let i = 0, p = 0; i < raw.length; i++) { p = p * 0.6 + (Math.random() * 2 - 1) * 0.4; raw[i] = p; }
    noise = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < n; i++) { const k = i < fade ? i / fade : 1; d[i] = raw[i] * Math.sqrt(k) + (i < fade ? raw[n + i] * Math.sqrt(1 - k) : 0); }
    const layer = (type, freq, q) => {
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
      s.connect(f).connect(g).connect(out); s.start();
      return g.gain;
    };
    const music = ctx.createGain(); music.gain.value = 0; music.connect(out);
    bed = { deep: layer('lowpass', 320, 0.3), wash: layer('bandpass', 1500, 0.4), music, gull: 3, step: 0, foot: 1, t: 0, tune: -1, i: 0, at: 0 };
    return true;
  }
  // The context, awake and ready for a sound, or null when sound is off.
  function audio() {
    if (muted() || document.hidden || !start()) return null;
    if (ctx.state !== 'running' && ctx.resume) ctx.resume();
    return ctx;
  }
  // Silence everything at once: the sound button, or the page going out of sight.
  const hush = () => { if (ctx && ctx.suspend) ctx.suspend(); };

  function meow(pitch = 1) {
    const a = audio(); if (!a) return;
    const t = a.currentTime, o = a.createOscillator(), f = a.createBiquadFilter(), g = a.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(420 * pitch, t); o.frequency.linearRampToValueAtTime(760 * pitch, t + 0.16); o.frequency.exponentialRampToValueAtTime(380 * pitch, t + 0.5);
    f.type = 'bandpass'; f.Q.value = 3; f.frequency.setValueAtTime(800, t); f.frequency.linearRampToValueAtTime(1600, t + 0.18); f.frequency.linearRampToValueAtTime(700, t + 0.5);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    o.connect(f).connect(g).connect(out); o.start(t); o.stop(t + 0.6);
  }
  // A dog's bark: two gruff barks, higher for little dogs.
  function bark(pitch = 1, vol = 1) {
    const a = audio(); if (!a) return;
    for (const wait of [0, 0.2]) {
      const t = a.currentTime + wait, o = a.createOscillator(), f = a.createBiquadFilter(), g = a.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(240 * pitch, t); o.frequency.linearRampToValueAtTime(390 * pitch, t + 0.03); o.frequency.exponentialRampToValueAtTime(150 * pitch, t + 0.13);
      f.type = 'bandpass'; f.Q.value = 1.4; f.frequency.setValueAtTime(700 * pitch, t); f.frequency.linearRampToValueAtTime(1100 * pitch, t + 0.04); f.frequency.linearRampToValueAtTime(500 * pitch, t + 0.13);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3 * vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
      o.connect(f).connect(g).connect(out); o.start(t); o.stop(t + 0.17);
    }
  }
  function notes(list, type, len, vol) {
    const a = audio(); if (!a) return;
    list.forEach((n, i) => {
      const t = a.currentTime + i * len, o = a.createOscillator(), g = a.createGain();
      o.type = type; o.frequency.value = hz(n);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + len * 1.8);
      o.connect(g).connect(out); o.start(t); o.stop(t + len * 2);
    });
  }

  // A gull some way off: a few falling cries, off to one side.
  function gull(vol) {
    const n = 2 + Math.floor(Math.random() * 3), p = 0.9 + Math.random() * 0.25, pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    if (pan.pan) pan.pan.value = Math.random() * 1.4 - 0.7;
    pan.connect(out);
    for (let i = 0; i < n; i++) {
      const t = ctx.currentTime + 0.05 + i * 0.36, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), v = vol * (1 - i * 0.18);
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(820 * p, t); o.frequency.linearRampToValueAtTime(1250 * p, t + 0.07); o.frequency.exponentialRampToValueAtTime(760 * p, t + 0.3);
      f.type = 'bandpass'; f.Q.value = 2.5; f.frequency.value = 1900 * p;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      o.connect(f).connect(g).connect(pan); o.start(t); o.stop(t + 0.34);
    }
  }
  // One footstep. Snow crunches, wood knocks, sand shushes, stone and road tap.
  const STEP = { snow: ['bandpass', 1900, 0.7, 0.13, 0.2], sand: ['lowpass', 900, 0.3, 0.14, 0.14], road: ['lowpass', 650, 0.8, 0.06, 0.2], wood: ['lowpass', 420, 2, 0.09, 0.34] };
  const STEP_VOL = 1 / 3;    // steps are constant, so they sit well under everything else
  function footstep(ground, hard) {
    const [type, freq, q, len, vol] = STEP[ground] || STEP.road, t = ctx.currentTime;
    const bits = ground === 'snow' ? 3 : 1;    // a crunch is a few tiny crushes in a row
    for (let i = 0; i < bits; i++) {
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), at = t + i * 0.035, v = STEP_VOL * vol * hard * (1 - i * 0.25);
      s.buffer = noise; f.type = type; f.Q.value = q; f.frequency.value = freq * (0.88 + Math.random() * 0.24) * (bed.foot > 0 ? 1 : 0.93);
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(v, at + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      s.connect(f).connect(g).connect(out); s.start(at, Math.random() * 3); s.stop(at + len + 0.02);
    }
    bed.foot = -bed.foot;
  }
  // A handbell: a pure note with two quiet overtones that die away sooner.
  function bell(n, t, len) {
    for (const [k, v, d] of [[1, 0.5, 1.5], [2, 0.16, 0.8], [4.2, 0.06, 0.25]]) {
      const o = ctx.createOscillator(), g = ctx.createGain(), end = t + d * Math.max(0.7, len);
      o.frequency.value = hz(n + 12) * k;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, end);
      o.connect(g).connect(bed.music); o.start(t); o.stop(end + 0.02);
    }
  }

  // Called every frame while playing. sea, beach, tree: metres to each.
  // moved: metres walked since the last call; ground: what's underfoot.
  function update(dt, { sea, beach, tree, moved, running, ground }) {
    if (!audio()) return;
    const now = ctx.currentTime, b = bed;
    b.t += dt;
    // waves: slow swells of differing size; bigger on the beaches than in the harbour
    const near = clamp01(1 - sea / 45) ** 2, surf = clamp01(1 - beach / 40);
    const swell = 0.5 + 0.5 * Math.sin(b.t * 0.75 + Math.sin(b.t * 0.21) * 1.5);
    b.deep.setTargetAtTime(near * (0.1 + 0.1 * surf) * (0.6 + 0.4 * swell), now, 0.3);
    b.wash.setTargetAtTime(near * (0.015 + 0.1 * surf) * swell * swell, now, 0.25);
    b.gull -= dt;
    if (b.gull <= 0) { b.gull = 7 + Math.random() * 12; const v = clamp01(1 - sea / 90); if (v > 0.1) gull(0.05 * v); }
    // footsteps, by distance walked
    b.step += Math.min(moved, 1);
    const stride = running ? 1.9 : 1.45;
    if (b.step >= stride) { b.step %= stride; footstep(ground, running ? 1 : 0.75); }
    if (moved === 0) b.step = stride * 0.6;
    // carols at the Moor tree, louder as you come closer
    const v = clamp01((CAROL_RANGE - tree) / (CAROL_RANGE - 7));
    b.music.gain.setTargetAtTime(0.1 * v * v, now, 0.3);
    if (v === 0) { b.tune = -1; return; }
    if (b.tune < 0) { b.tune = Math.floor(Math.random() * CAROLS.length); b.i = 0; b.at = now + 0.6; }
    if (b.at < now) b.at = now + 0.05;             // the page was asleep: pick up from here
    while (b.at < now + 0.35) {
      const c = CAROLS[b.tune], beat = 60 / c.bpm, [n, len] = c.notes[b.i];
      bell(n, b.at, len * beat);
      b.at += len * beat;
      if (++b.i >= c.notes.length) { b.i = 0; b.tune = (b.tune + 1) % CAROLS.length; b.at += 8; }
    }
  }
  return {
    wake: audio, hush, update, meow, bark,
    chime: () => notes([76, 81, 84], 'sine', 0.12, 0.12),
    fanfare: () => notes([72, 76, 79, 84, 79, 84], 'triangle', 0.13, 0.16),
  };
}
