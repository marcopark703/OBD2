/* OBD2 Virtual Drive Sound Engine — v2.12.1 (4-Preset Order + Bloom Chords Adaptive Pad)
 * Pure Web Audio API · 72Hz master sub-cut HPF (keeps warm Taycan bodySub)
 * 01 Electric Glide: original NOCAN Taycan 58Hz Shepard Tone + bodySub/5th + inverse wobble
 * 02 Bloom Chords: D minor adaptive chord glide pad (6-voice dual-detune + counter-pitch sub
 *    + air shimmer; 20 km/h chord zones; ±7 km/h / 4.5 s foot-hold cruise → 4 upward-only open Fmaj
 *    voicings every 5 s, soft gain fade at the loop reset — no falling glide)
 * 03 BMW i7 Iconic: 100% pure Web Audio speed-linked synth (Sub + Dm9/Fmaj7 pad + rising streaks)
 *    4 user-tuned marks linearly interpolated over normalized speed (0.10 / 0.50 / 0.85 / 1.00)
 *    → 1600Hz LP → soft tanh waveshaper → out (no recording file)
 * 04 Turbo Air: silent cruise + random 3-voice RPM-drop air releases (JDM Stu-tu-tu-tu included)
 * 2-mode full scaling (City 60 / Highway 100) + clean AudioContext.suspend() release.
 * v2.12.1: while powered ON the AudioContext is never suspended (silence at 0 km/h is gain 0 only),
 *          because mobile browsers block a non-gesture ctx.resume() after ctx.suspend(). Suspend only
 *          on explicit power OFF (!state.power && !demoTimer) or pagehide.
 */
(function (global) {
  'use strict';

  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const SMOOTH = 0.14;

  const PRESETS = ['avas', 'future', 'iconic', 'turboAir'];

  function loadPref(key, fallback) {
    try {
      const v = localStorage.getItem('vsound2_' + key);
      return v === null ? fallback : v;
    } catch (_) { return fallback; }
  }
  function savePref(key, val) {
    try { localStorage.setItem('vsound2_' + key, String(val)); } catch (_) {}
  }

  const normalizeFadeSpeed = (v) => (Number(v) < 80 ? 60 : 100);

  /* 03 BMW i7 Iconic — 4 marks tuned by hand in the 'BMW i7 사운드 랩' mini-app
   * (10 / 50 / 85 / 100 km/h). u = normalized speed (speed / fadeSpeed), so the same curve
   * scales across both modes: City 60 (100% = 60 km/h) and Highway 100 (100% = 100 km/h).
   * Relative ratios are frozen exactly as tuned: sub/pad/streak 20:20:10 → 20:20:15 → 20:20:15 → 6:6:0.
   */
  const ICONIC_MARKS = [
    { u: 0.10, sub: 20, pad: 20, streak: 10, streakStart: 10, streakSpan: 1.00, lpf: 1600, smoothStart: 5,  glide: 14 },
    { u: 0.50, sub: 20, pad: 20, streak: 15, streakStart: 10, streakSpan: 1.40, lpf: 1600, smoothStart: 22, glide: 26 },
    { u: 0.85, sub: 20, pad: 20, streak: 15, streakStart: 10, streakSpan: 1.55, lpf: 1600, smoothStart: 22, glide: 35 },
    { u: 1.00, sub: 6,  pad: 6,  streak: 0,  streakStart: 10, streakSpan: 1.70, lpf: 1600, smoothStart: 22, glide: 40 }
  ];
  // Fixed output gain after the waveshaper: keeps iconic about as loud as Electric Glide (0.34) / Bloom Chords (0.76x)
  // without touching the tuned 4-mark ratios (simulated max ~ -28 dBFS RMS, limiter knee untouched).
  const ICONIC_OUT = 1.1;

  function iconicParamsAt(u) {
    const n = ICONIC_MARKS.length;
    if (u <= ICONIC_MARKS[0].u) return ICONIC_MARKS[0];
    if (u >= ICONIC_MARKS[n - 1].u) return ICONIC_MARKS[n - 1];
    for (let i = 0; i < n - 1; i++) {
      const a = ICONIC_MARKS[i], b = ICONIC_MARKS[i + 1];
      if (u >= a.u && u <= b.u) {
        const t = (u - a.u) / (b.u - a.u);
        return {
          sub: lerp(a.sub, b.sub, t),
          pad: lerp(a.pad, b.pad, t),
          streak: lerp(a.streak, b.streak, t),
          streakStart: lerp(a.streakStart, b.streakStart, t),
          streakSpan: lerp(a.streakSpan, b.streakSpan, t),
          lpf: lerp(a.lpf, b.lpf, t),
          smoothStart: lerp(a.smoothStart, b.smoothStart, t),
          glide: lerp(a.glide, b.glide, t)
        };
      }
    }
    return ICONIC_MARKS[n - 1];
  }

  function iconicEnvelopeAt(u, smoothStart) {
    const startN = clamp(smoothStart / 100, 0.05, 0.5);
    return smooth(0, startN, u) * (0.22 + 0.78 * Math.pow(u, 0.92));
  }

  /* 02 Bloom Chords — D minor adaptive chord pad (ported from scratch/adaptive-bgm/gen.py)
   * 6-voice dual-detune pad (±0.22% ≈ ±2.6 cents, equal-power pans) with warm 1st/2nd/3rd harmonics
   * + 2 counter-pitch sub basses (55.0 / 82.4 Hz sink with speed) + D5/A5 air shimmer
   * → 2400 Hz lowpass → dry + 4-tap stereo delay tail → out.
   * Main chord follows 20 km/h zones; holding speed within ±7 km/h for 4.5 s enters cruise mode
   * (4 upward-only open Fmaj voicings, one every 5 s at 0.84x — every voice stays level or rises,
   * loop reset is a soft gain fade instead of a falling glide), leaving on +8 / −10 km/h from the cruise anchor.
   */
  const BLOOM_DETUNE = 0.0022;
  const BLOOM_PANS = [-0.75, 0.75, -0.45, 0.45, -0.25, 0.25];
  const BLOOM_VOICE_GAINS = [0.19, 0.19, 0.16, 0.15, 0.12, 0.11];
  const BLOOM_CHORDS = {                           // MIDI notes, 6 voices
    open:    [50, 57, 62, 69, 62, 69],             // D3 A3 D4 A4 D4 A4  · 0~20 km/h
    dm9:     [50, 57, 64, 65, 72, 74],             // D3 A3 E4 F4 C5 D5  · 20~60 km/h
    dm9open: [50, 57, 64, 65, 72, 76],             // D3 A3 E4 F4 C5 E5  · 60~80 km/h (slightly open tension)
    fmaj7:   [53, 57, 60, 64, 67, 72],             // F3 A3 C4 E4 G4 C5  · cruise 0 (base Fmaj9)
    fmaj9:   [53, 57, 60, 64, 69, 76],             // F3 A3 C4 E4 A4 E5  · cruise 1 (G4→A4, C5→E5 rise)
    fmaj9o:  [53, 57, 60, 64, 72, 79],             // F3 A3 C4 E4 C5 G5  · cruise 2 (open 5ths rise)
    fmaj7t:  [53, 57, 60, 65, 76, 81],             // F3 A3 C4 F4 E5 A5  · cruise 3 (top opens to A5)
    bloom:   [50, 57, 62, 65, 76, 81]              // D3 A3 D4 F4 E5 A5  · 80+ km/h
  };
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const BLOOM_HZ = {};
  Object.keys(BLOOM_CHORDS).forEach(k => { BLOOM_HZ[k] = BLOOM_CHORDS[k].map(mtof); });
  const BLOOM_SUB = [[55.0, 0.72, -0.18], [82.4, 0.28, -0.22]];         // [Hz, amp, counter-pitch oct @ 100 km/h]
  const BLOOM_AIR = [[74, 0.045, 0.40, -0.8], [81, 0.032, 0.35, 0.8]];  // [MIDI, amp, vibrato Hz, pan]
  const BLOOM_TAIL = [                                                   // Schroeder-style parallel delay taps [ms, gain]
    [[73, 0.22], [149, 0.16], [281, 0.11], [419, 0.07]],                // left
    [[89, 0.22], [173, 0.16], [307, 0.11], [457, 0.07]]                 // right
  ];
  const BLOOM_GLIDE = 0.5;       // portamento time constant (s)
  const BLOOM_CRUISE = { band: 7, hold: 4.5, step: 5.0, up: 8, down: 10, relax: 0.84, fade: 0.6, holdLow: 1.0, back: 3.0 };
  // v2.12.1 cruise variation: upward-only open voicings — a downward cruise glide felt like the car
  // was slowing down ("음이 떨어지는 음이면 속도가 떨어지는 느낌"). Steps 0→1→2→3 only open upward
  // (base → top per voice: 0 / 0 / 0 / +1 / +9 / +9 semitones, never negative). After the top step the pad loops back
  // with a soft gain fade (down fade / holdLow / back up) while the voices re-tune under −18 dB,
  // so the reset is a gentle swell, never a falling portamento.
  const BLOOM_CRUISE_CHORDS = ['fmaj7', 'fmaj9', 'fmaj9o', 'fmaj7t'];
  const BLOOM_CRUISE_DIP = 0.12;   // deepest gain factor during the loop-reset fade (~−18 dB)
  // Output gain: simulated max RMS −26.4 dBFS (open @20) / bloom @100 −27.9 dBFS @ vol 0.7
  // → sits between Electric Glide (−25.8) and BMW i7 Iconic (−28.5); limiter knee barely touched.
  const BLOOM_OUT = 0.76;

  // Live cruise state machine for Bloom Chords
  const bloomLive = { cruise: false, stableRef: 0, stableSince: null, anchor: 0, cruiseIdx: 0, cruiseSwitchAt: 0, resetAt: 0, chord: 'open' };

  const state = {
    power: false,
    preset: PRESETS.includes(loadPref('preset', 'avas')) ? loadPref('preset', 'avas') : 'avas',
    volume: clamp(parseFloat(loadPref('volume', '0.7')) || 0.7, 0, 1),
    fadeSpeed: normalizeFadeSpeed(loadPref('fadeSpeed', '100')),
    speed: 0,
    rpm: 800
  };

  let ctx = null, hpf = null, master = null, limiter = null;
  let avas = null, bloom = null, iconic = null, tAir = null;
  let airBuf = null, burstBuf = null;
  let prevRpm = 800, prevRpmTime = 0, lastReleaseAt = 0, lastApplyT = 0;
  let demoTimer = null, demoStart = 0;
  let demoLastReleaseIdx = -1;
  let suspendTimer = null;
  let silentSince = 0;
  const listeners = new Set();

  function emit() {
    const snap = getState();
    listeners.forEach(fn => { try { fn(snap); } catch (_) {} });
  }

  function createNoiseBuffer(seconds) {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * seconds);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.08 * w) / 1.08;
      d[i] = clamp(last * 3.0, -0.95, 0.95);
    }
    const fade = Math.floor(sr * 0.1), start = len - fade;
    for (let i = 0; i < fade; i++) {
      const t = i / (fade - 1);
      d[start + i] = d[start + i] * Math.cos(t * Math.PI / 2) + d[i] * Math.sin(t * Math.PI / 2);
    }
    return buf;
  }

  function createBurstBuffer(seconds) {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * seconds);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.7;
    return buf;
  }

  function cancelSuspend() {
    if (suspendTimer !== null) {
      clearTimeout(suspendTimer);
      suspendTimer = null;
    }
  }

  function suspendAudio() {
    cancelSuspend();
    if (!ctx || ctx.state !== 'running') return;
    try { ctx.suspend(); } catch (_) {}
  }

  /* v2.12.1: AudioContext is suspended ONLY when the user turned power OFF (and no demo is
   * running) or on pagehide. Being stopped/silent while state.power === true must never suspend
   * the context — mobile Chrome rejects a gesture-less ctx.resume(), which killed the sound on
   * re-acceleration until the user tapped power again.
   */
  function scheduleSuspend(delayMs) {
    if (!ctx || ctx.state !== 'running' || suspendTimer !== null) return;
    if (state.power || demoTimer !== null) return;
    suspendTimer = setTimeout(() => {
      suspendTimer = null;
      if (ctx && ctx.state === 'running' && !state.power && demoTimer === null) {
        try { ctx.suspend(); } catch (_) {}
      }
    }, delayMs);
  }

  function tryResume() {
    if (!ctx || ctx.state === 'running' || ctx.state === 'closed') return;
    try {
      const p = ctx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) {}
  }

  function kickAudio() {
    cancelSuspend();
    if (!ctx) return;
    tryResume();
    try {
      const b = ctx.createBuffer(1, 128, ctx.sampleRate);
      const s = ctx.createBufferSource();
      s.buffer = b;
      s.connect(ctx.destination);
      s.start(0);
    } catch (_) {}
  }

  /* 01 Electric Glide — Exact original NOCAN Taycan (58Hz Shepard Tone + bodySub + 5th body)
   * Wrapped with inverse wobble curve (fixed 1.9Hz gentle shimmer at low speed → flat at high speed)
   */
  function buildAvas() {
    const bus = ctx.createGain(); bus.gain.value = 0; bus.connect(hpf);
    const out = ctx.createGain(); out.gain.value = 0; out.connect(bus);
    // Original Taycan ceiling below 2.2kHz (no dentist-drill whine)
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.7;
    lp.connect(out);

    // Original 4-octave Shepard Tone layers (58Hz ~ 928Hz cycling with Gaussian bell window)
    const layers = [0, 1, 2, 3].map(() => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = 110;
      const g = ctx.createGain(); g.gain.value = 0;
      osc.connect(g); g.connect(lp); osc.start();
      return { osc, g };
    });

    // Original warm 5th motor body (bodySub + triangle 1.5x)
    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.value = 82;
    const bodySub = ctx.createOscillator();
    bodySub.type = 'sine';
    bodySub.frequency.value = 55;
    const bodyLP = ctx.createBiquadFilter(); bodyLP.type = 'lowpass'; bodyLP.frequency.value = 320; bodyLP.Q.value = 1.0;
    const bodyGain = ctx.createGain(); bodyGain.gain.value = 0;
    const subGain = ctx.createGain(); subGain.gain.value = 0.45;
    bodyOsc.connect(bodyLP); bodyLP.connect(bodyGain);
    bodySub.connect(subGain); subGain.connect(bodyGain);
    bodyGain.connect(out);
    bodyOsc.start(); bodySub.start();

    // Inverse wobble shimmer (fixed 1.9Hz, depth scales to 0 at higher speed!)
    const shimmerNode = ctx.createGain(); shimmerNode.gain.value = 1.0;
    out.disconnect();
    out.connect(shimmerNode);
    shimmerNode.connect(bus);
    const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 1.9;
    const lfoDepth = ctx.createGain(); lfoDepth.gain.value = 0;
    lfo.connect(lfoDepth); lfoDepth.connect(shimmerNode.gain);
    lfo.start();

    avas = { bus, out, lp, layers, bodyOsc, bodySub, bodyLP, bodyGain, lfoDepth };
  }

  /* 02 Bloom Chords — real-time adaptive chord glide engine (see constants above) */
  function buildBloom() {
    const bus = ctx.createGain(); bus.gain.value = 0; bus.connect(hpf);
    const out = ctx.createGain(); out.gain.value = 0; out.connect(bus);

    // 2400 Hz lowpass, then dry + 4-tap stereo delay tail (parallel delays, no feedback)
    const preMix = ctx.createGain(); preMix.gain.value = 1;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400; lp.Q.value = 0.707;
    preMix.connect(lp);

    const dry = ctx.createGain(); dry.gain.value = 1; lp.connect(dry); dry.connect(out);

    const split = ctx.createChannelSplitter(2);
    lp.connect(split);
    const merger = ctx.createChannelMerger(2);
    const wet = ctx.createGain(); wet.gain.value = 1; merger.connect(wet); wet.connect(out);
    for (let ch = 0; ch < 2; ch++) {
      BLOOM_TAIL[ch].forEach(([ms, g]) => {
        const dl = ctx.createDelay(1.0); dl.delayTime.value = ms / 1000;
        const tg = ctx.createGain(); tg.gain.value = g;
        split.connect(dl, ch); dl.connect(tg); tg.connect(merger, 0, ch);
      });
    }

    // Warm pad wave: fundamental + gentle 2nd & 3rd harmonics (0.72 / 0.20 / 0.08, unnormalized like gen.py)
    const wave = ctx.createPeriodicWave(
      new Float32Array([0, 0, 0, 0]),
      new Float32Array([0, 0.72, 0.20, 0.08]),
      { disableNormalization: true }
    );
    const voices = [];
    for (let v = 0; v < 6; v++) {
      for (let d = 0; d < 2; d++) {
        const osc = ctx.createOscillator();
        osc.setPeriodicWave(wave);
        osc.frequency.value = 146.83;
        const g = ctx.createGain(); g.gain.value = BLOOM_VOICE_GAINS[v] * 0.55;
        const pan = ctx.createStereoPanner();
        pan.pan.value = clamp(BLOOM_PANS[v] + (d === 1 ? 0.14 : -0.14), -1, 1);
        osc.connect(g); g.connect(pan); pan.connect(preMix); osc.start();
        voices.push({ v, d, osc });
      }
    }

    // Counter-pitch sub bass: the low body sinks gently as speed rises
    const subEnv = ctx.createGain(); subEnv.gain.value = 0; subEnv.connect(preMix);
    const subOscs = BLOOM_SUB.map(([f, a, oct]) => {
      const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = a;
      osc.connect(g); g.connect(subEnv); osc.start();
      return { osc, f, a, oct };
    });

    // Bloom air shimmer: D5 (left) / A5 (right) with slow ±0.1% vibrato
    const airVoices = BLOOM_AIR.map(([midi, amp, vibHz, panVal]) => {
      const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = mtof(midi);
      const g = ctx.createGain(); g.gain.value = 0;
      const pan = ctx.createStereoPanner(); pan.pan.value = panVal;
      osc.connect(g); g.connect(pan); pan.connect(preMix); osc.start();
      const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = vibHz;
      const depth = ctx.createGain(); depth.gain.value = 1200 * Math.log2(1.001); // ±1.73 cents
      lfo.connect(depth); depth.connect(osc.detune); lfo.start();
      return { osc, g, amp };
    });

    bloom = { bus, out, lp, preMix, voices, subOscs, subEnv, airVoices };
  }

  /* 03 BMW i7 Iconic — 100% pure Web Audio speed-linked synth (same engine as the 'BMW i7 사운드 랩' mini-app)
   * Layers: Sub (51.1/75.4/110.4 Hz) · Core Pad Dm9/Fmaj7 (9 voices, detuned sine pairs + 2nd harmonic)
   *         · Rising Streaks (5 voices)  →  lowpass 1600 Hz (Q 0.707) → soft tanh waveshaper → out
   */
  function buildIconic() {
    const bus = ctx.createGain(); bus.gain.value = 0; bus.connect(hpf);
    const out = ctx.createGain(); out.gain.value = 0; out.connect(bus);

    // Soft analog waveshaper: tanh(x * 1.22) / tanh(1.22)
    const shaper = ctx.createWaveShaper();
    const curveN = 1024, curve = new Float32Array(curveN), shK = 1.22, shNorm = Math.tanh(shK);
    for (let i = 0; i < curveN; i++) {
      const x = (i / (curveN - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * shK) / shNorm;
    }
    shaper.curve = curve;
    shaper.connect(out);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1600; lp.Q.value = 0.707;
    lp.connect(shaper);

    const subBus = ctx.createGain(); subBus.gain.value = 0; subBus.connect(lp);
    const padBus = ctx.createGain(); padBus.gain.value = 0; padBus.connect(lp);
    const streakBus = ctx.createGain(); streakBus.gain.value = 0; streakBus.connect(lp);

    // Layer 1 · Sub: 3 sines [f, amp, octave excursion] — negative oct = BMW-style counter-pitch:
    // the low body sinks gently as speed rises (51.1 → ~45.7 Hz, 75.4 → ~64.7 Hz, 110.4 → ~96.1 Hz)
    const subOscs = [[51.1, 0.31, -0.16], [75.4, 0.14, -0.22], [110.4, 0.09, -0.20]].map(([f, a, oct]) => {
      const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = a;
      osc.connect(g); g.connect(subBus); osc.start();
      return { osc, f, oct };
    });

    // Layer 2 · Core Pad Dm9 / Fmaj7: 9 voices [f, amp, detune Hz] (detuned sine pair + 2nd harmonic)
    const padVoices = [
      [145.3, 0.48, 0.6], [175.0, 1.00, 0.9], [220.7, 0.78, -1.0],
      [263.8, 0.46, 0.8], [293.4, 0.50, -0.7], [328.4, 0.58, 1.1],
      [347.2, 0.42, -0.9], [444.1, 0.56, 1.2], [584.1, 0.40, -1.3]
    ].map(([f, a, det]) => {
      const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = f + det * 0.5;
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f - det * 0.5;
      const o2h = ctx.createOscillator(); o2h.type = 'sine'; o2h.frequency.value = (f + det * 0.5) * 2;
      const g = ctx.createGain(); g.gain.value = a * 0.18;
      const gh = ctx.createGain(); gh.gain.value = 0;
      o1.connect(g); o2.connect(g); o2h.connect(gh); gh.connect(g); g.connect(padBus);
      o1.start(); o2.start(); o2h.start();
      return { o1, o2, o2h, f, a, det, g, gh };
    });

    // Layer 3 · Rising Streaks: 5 sines [f0, amp]
    const streakVoices = [
      [175.0, 0.09], [220.7, 0.075], [347.2, 0.06], [523.0, 0.045], [698.0, 0.03]
    ].map(([f0, a]) => {
      const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = f0;
      const g = ctx.createGain(); g.gain.value = 0;
      osc.connect(g); g.connect(streakBus); osc.start();
      return { osc, f0, a, g };
    });

    iconic = { bus, out, shaper, lp, subBus, padBus, streakBus, subOscs, padVoices, streakVoices };
  }

  /* 04 Turbo Air — NO continuous engine drone! Pure spool breath + lift-off air release */
  function buildTurboAir() {
    const bus = ctx.createGain(); bus.gain.value = 0; bus.connect(hpf);
    const breathSrc = ctx.createBufferSource();
    breathSrc.buffer = airBuf; breathSrc.loop = true; breathSrc.start();
    const breathBP = ctx.createBiquadFilter(); breathBP.type = 'bandpass'; breathBP.frequency.value = 1650; breathBP.Q.value = 1.9;
    const breathGain = ctx.createGain(); breathGain.gain.value = 0;
    breathSrc.connect(breathBP); breathBP.connect(breathGain); breathGain.connect(bus);
    tAir = { bus, breathBP, breathGain };
  }

  /* 3 Random Turbo Release Voices:
   * 0 = JDM Stu-tu-tu-tu compressor surge flutter (퓨퓨퓨퓨)
   * 1 = Clean HKS-style Psshhh blow-off valve air dump (피슈우우)
   * 2 = Snappy street Tss-pff recirculating release (츳-프)
   */
  function triggerAirRelease(strength, forcedKind) {
    if (!ctx || !tAir) return;
    const now = ctx.currentTime;
    if (forcedKind === undefined && now - lastReleaseAt < 0.85) return;
    lastReleaseAt = now;

    const kind = forcedKind !== undefined ? forcedKind : Math.floor(Math.random() * 3);
    const s = clamp(strength, 0.35, 1.0);

    if (kind === 0) {
      // ① JDM Stu-tu-tu-tu (5 rapid decaying pulses)
      const pulses = 5;
      const spacing = 0.088;
      for (let i = 0; i < pulses; i++) {
        const t0 = now + i * spacing;
        const decay = Math.pow(0.72, i);
        const src = ctx.createBufferSource();
        src.buffer = burstBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 3.8;
        const baseFreq = lerp(2450, 1450, i / (pulses - 1)) * lerp(0.9, 1.12, s);
        bp.frequency.setValueAtTime(baseFreq * 1.18, t0);
        bp.frequency.exponentialRampToValueAtTime(baseFreq * 0.65, t0 + 0.075);

        const g = ctx.createGain();
        const peak = 0.34 * s * decay;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.082);

        src.connect(bp); bp.connect(g); g.connect(tAir.bus);
        src.start(t0);
        src.stop(t0 + 0.095);
      }
    } else if (kind === 1) {
      // ② Clean HKS-style Psshhh blow-off valve
      const src = ctx.createBufferSource();
      src.buffer = burstBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 2.4;
      bp.frequency.setValueAtTime(lerp(2200, 3400, s), now);
      bp.frequency.exponentialRampToValueAtTime(680, now + 0.44);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.32 * s, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);

      src.connect(bp); bp.connect(g); g.connect(tAir.bus);
      src.start(now);
      src.stop(now + 0.52);
    } else {
      // ③ Tight street Tss-pff release
      const src = ctx.createBufferSource();
      src.buffer = burstBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 3.1;
      bp.frequency.setValueAtTime(lerp(2600, 3800, s), now);
      bp.frequency.exponentialRampToValueAtTime(980, now + 0.16);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.36 * s, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

      src.connect(bp); bp.connect(g); g.connect(tAir.bus);
      src.start(now);
      src.stop(now + 0.22);
    }
  }

  function ensureAudio() {
    if (ctx) { kickAudio(); return; }
    const AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return;
    ctx = new AC({ latencyHint: 'interactive' });

    hpf = ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.value = 72; // keeps warm Taycan bodySub, blocks sub-60Hz door rattle
    hpf.Q.value = 0.707;

    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 12;
    limiter.ratio.value = 6;
    limiter.attack.value = 0.008;
    limiter.release.value = 0.12;

    master = ctx.createGain();
    master.gain.value = 0;

    hpf.connect(master);
    master.connect(limiter);
    limiter.connect(ctx.destination);

    airBuf = createNoiseBuffer(2.4);
    burstBuf = createBurstBuffer(0.7);
    buildAvas();
    buildBloom();
    buildIconic();
    buildTurboAir();
    kickAudio();
  }

  /* Scaled speed envelope: full curve compressed into 0–60 (City) or stretched across 0–100 (Highway) */
  function speedEnvelope(spd) {
    if (spd < 2) return 0;
    const norm = clamp(spd / state.fadeSpeed, 0, 1);
    const up = smooth(0.02, 0.18, norm);
    const downStart = state.fadeSpeed === 60 ? 0.63 : 0.72;
    const down = 1 - smooth(downStart, 1.0, norm);
    return up * down;
  }

  /* Audible gate for the current preset (shouldRun / suspend).
   * Electric Glide fades to silence at the top of the range (speedEnvelope),
   * while iconic keeps a faint cruise body at its 항속 mark (6:6:0) and Bloom Chords keeps
   * singing through every speed zone, so both use their own audible gate.
   */
  function presetAudibleAt(spd) {
    if (state.preset === 'turboAir') return true;
    if (state.preset === 'future') return spd >= 2;
    if (state.preset === 'iconic') {
      if (spd < 2) return false;
      const u = clamp(spd / state.fadeSpeed, 0, 1);
      return iconicEnvelopeAt(u, iconicParamsAt(u).smoothStart) > 0.001;
    }
    return speedEnvelope(spd) > 0.001;
  }

  function apply(force) {
    if (!ctx) return;
    const now = ctx.currentTime;
    if (!force && now - lastApplyT < 0.025) return;
    lastApplyT = now;

    const spd = state.speed;
    const spdNorm = clamp(spd / state.fadeSpeed, 0, 1);
    const env = speedEnvelope(spd);
    const icP = iconicParamsAt(spdNorm);
    const icEnv = spd < 2 ? 0 : iconicEnvelopeAt(spdNorm, icP.smoothStart);

    const active = state.power || demoTimer !== null;

    if (active) {
      // v2.12.1: keep the context running while powered — even at 0 km/h or in a fade-out zone
      // the silence comes only from the gain stages (0), never from ctx.suspend().
      cancelSuspend();
      silentSince = 0;
      tryResume();
    } else {
      silentSince = 0;
      scheduleSuspend(240);
    }

    const mTarget = active ? state.volume * 0.56 : 0; // benchmark master level (calibrated to the original Future Synth loudness)
    master.gain.setTargetAtTime(mTarget, now, active ? 0.08 : 0.12);

    // Preset routing
    avas.bus.gain.setTargetAtTime(state.preset === 'avas' ? 1 : 0, now, 0.12);
    bloom.bus.gain.setTargetAtTime(state.preset === 'future' ? 1 : 0, now, 0.12);
    iconic.bus.gain.setTargetAtTime(state.preset === 'iconic' ? 1 : 0, now, 0.12);
    tAir.bus.gain.setTargetAtTime(state.preset === 'turboAir' ? 1 : 0, now, 0.12);

    // 01 Electric Glide — Exact original NOCAN Taycan (58Hz Shepard + bodySub + 5th body)
    // Scaled cleanly inside the selected mode (60 or 100 km/h) + inverse wobble curve
    const phaseBase = spdNorm * 2.2;
    const center = 1.65;
    const sigma = 1.12;
    const loadLike = smooth(0.05, 0.85, env);
    for (let k = 0; k < avas.layers.length; k++) {
      const pos = (phaseBase + k) % 4;
      const freq = 58 * Math.pow(2, pos);
      const bell = Math.exp(-Math.pow((pos - center) / sigma, 2));
      avas.layers[k].osc.frequency.setTargetAtTime(freq, now, SMOOTH);
      avas.layers[k].g.gain.setTargetAtTime(bell * (0.16 + 0.14 * loadLike), now, SMOOTH);
    }
    const bf = 52 * Math.pow(2, spdNorm * 1.15);
    avas.bodyOsc.frequency.setTargetAtTime(bf * 1.5, now, SMOOTH);
    avas.bodySub.frequency.setTargetAtTime(bf, now, SMOOTH);
    avas.bodyLP.frequency.setTargetAtTime(150 + 520 * loadLike + 160 * spdNorm, now, SMOOTH);
    avas.bodyGain.gain.setTargetAtTime(0.10 + 0.34 * loadLike + 0.10 * spdNorm, now, SMOOTH);
    avas.lp.frequency.setTargetAtTime(420 + 1350 * loadLike + 380 * spdNorm, now, SMOOTH);
    const lowSpeedMotion = 1 - smooth(0.24, 0.68, spdNorm);
    avas.lfoDepth.gain.setTargetAtTime(0.065 * lowSpeedMotion, now, 0.18);
    avas.out.gain.setTargetAtTime(env * 0.34, now, SMOOTH);

    // 02 Bloom Chords — adaptive D minor chord pad + foot-hold cruise hysteresis
    //   cruise enter: speed held within ±7 km/h of the tracked reference for 4.5 s (anchor = current speed)
    //   cruise cycle: Fmaj7 ↔ B♭maj7 every 5.0 s at 0.84x · exit: anchor +8 (re-accel) / −10 (slow down)
    const bT = performance.now() / 1000;
    if (spd < 2) {
      bloomLive.cruise = false; bloomLive.stableRef = 0; bloomLive.stableSince = null;
      bloomLive.anchor = 0; bloomLive.cruiseIdx = 0; bloomLive.cruiseSwitchAt = 0; bloomLive.resetAt = 0;
    } else if (!bloomLive.cruise) {
      if (bloomLive.stableSince === null) { bloomLive.stableRef = spd; bloomLive.stableSince = bT; }
      if (Math.abs(spd - bloomLive.stableRef) <= BLOOM_CRUISE.band) {
        if (bT - bloomLive.stableSince >= BLOOM_CRUISE.hold) {
          bloomLive.cruise = true;
          bloomLive.anchor = spd;
          bloomLive.cruiseIdx = 0;
          bloomLive.cruiseSwitchAt = bT;
          bloomLive.resetAt = 0;
        }
      } else {
        bloomLive.stableRef = spd; bloomLive.stableSince = bT;
      }
    } else if (spd >= bloomLive.anchor + BLOOM_CRUISE.up || spd <= bloomLive.anchor - BLOOM_CRUISE.down) {
      bloomLive.cruise = false;
      bloomLive.stableRef = spd; bloomLive.stableSince = bT;
      bloomLive.resetAt = 0;
    } else if (bT - bloomLive.cruiseSwitchAt >= BLOOM_CRUISE.step) {
      bloomLive.cruiseSwitchAt = bT;
      if (bloomLive.cruiseIdx < BLOOM_CRUISE_CHORDS.length - 1) {
        bloomLive.cruiseIdx += 1;              // open upward: next voicing is higher or equal on every voice
      } else {
        bloomLive.resetAt = bT;                // top reached: loop reset = gain fade, re-voice at the bottom
      }
    }
    // loop-reset phase: while the pad sits at the bottom of the fade, re-voice from top back to base
    if (bloomLive.cruise && bloomLive.resetAt && bloomLive.cruiseIdx === BLOOM_CRUISE_CHORDS.length - 1
        && bT - bloomLive.resetAt >= BLOOM_CRUISE.fade + 0.15) {
      bloomLive.cruiseIdx = 0;
    }
    let bChord;
    if (bloomLive.cruise) bChord = BLOOM_CRUISE_CHORDS[bloomLive.cruiseIdx];
    else if (spd < 20) bChord = 'open';
    else if (spd < 60) bChord = 'dm9';
    else if (spd < 80) bChord = 'dm9open';
    else bChord = 'bloom';
    bloomLive.chord = bChord;

    //   smooth portamento glide across every voice (time constant 0.5 s)
    const bHz = BLOOM_HZ[bChord];
    bloom.voices.forEach(({ v, d, osc }) => {
      osc.frequency.setTargetAtTime(bHz[v] * (d === 1 ? 1 + BLOOM_DETUNE : 1 - BLOOM_DETUNE), now, BLOOM_GLIDE);
    });
    //   counter-pitch sub: 55.0 / 82.4 Hz drop as speed rises 0→100 km/h
    const bSpdU = clamp(spd / 100, 0, 1);
    bloom.subOscs.forEach(s => s.osc.frequency.setTargetAtTime(s.f * Math.pow(2, s.oct * bSpdU), now, 0.6));
    bloom.subEnv.gain.setTargetAtTime(0.72 * (0.22 + 0.18 * smooth(0, 55, spd)), now, BLOOM_GLIDE);
    //   air shimmer rises only with the bloom (80+ km/h)
    const bBloomAmt = smooth(80, 98, spd);
    bloom.airVoices.forEach(a => a.g.gain.setTargetAtTime(a.amp * bBloomAmt, now, 0.6));
    //   breathing envelope (fade in 2→14 km/h) × cruise relaxation × loop-reset fade × calibrated output
    let bResetGain = 1, bTau = 0.3;
    if (bloomLive.cruise && bloomLive.resetAt) {
      const rDt = bT - bloomLive.resetAt;
      const dip = 1 - BLOOM_CRUISE_DIP;
      const lowEnd = BLOOM_CRUISE.fade + BLOOM_CRUISE.holdLow;
      if (rDt >= BLOOM_CRUISE.back) {
        bloomLive.resetAt = 0;
      } else if (rDt < BLOOM_CRUISE.fade) {
        bResetGain = 1 - dip * smooth(0, BLOOM_CRUISE.fade, rDt);
        bTau = 0.12;
      } else if (rDt < lowEnd) {
        bResetGain = 1 - dip;
        bTau = 0.12;
      } else {
        bResetGain = 1 - dip * (1 - smooth(lowEnd, BLOOM_CRUISE.back, rDt));
        bTau = 0.2;
      }
    }
    bloom.out.gain.setTargetAtTime(smooth(2, 14, spd) * (bloomLive.cruise ? BLOOM_CRUISE.relax : 1) * bResetGain * BLOOM_OUT, now, bTau);

    // 03 BMW i7 Iconic — pure speed-linked synth (linear interpolation across the 4 tuned marks)
    iconic.out.gain.setTargetAtTime(icEnv * ICONIC_OUT, now, SMOOTH);
    iconic.lp.frequency.setTargetAtTime(icP.lpf, now, 0.08);

    //   Layer 1 · Sub
    iconic.subBus.gain.setTargetAtTime(smooth(0.06, 0.55, spdNorm) * 0.85 * (icP.sub / 100), now, SMOOTH);
    iconic.subOscs.forEach(s => s.osc.frequency.setTargetAtTime(s.f * Math.pow(2, spdNorm * s.oct), now, SMOOTH));

    //   Layer 2 · Core Pad Dm9 / Fmaj7
    iconic.padBus.gain.setTargetAtTime((icP.pad / 100) * 0.95, now, SMOOTH);
    const icGlide = Math.pow(2, spdNorm * (icP.glide / 100));
    const icHarmOpen = smooth(0.18, 0.90, spdNorm) * 0.12;
    iconic.padVoices.forEach(v => {
      const open = v.f <= 265 ? 1 : (0.38 + 0.62 * smooth(0.18, 0.85, spdNorm));
      v.o1.frequency.setTargetAtTime((v.f + v.det * 0.5) * icGlide, now, SMOOTH);
      v.o2.frequency.setTargetAtTime((v.f - v.det * 0.5) * icGlide, now, SMOOTH);
      v.o2h.frequency.setTargetAtTime((v.f + v.det * 0.5) * icGlide * 2, now, SMOOTH);
      v.g.gain.setTargetAtTime(v.a * 0.18 * open, now, SMOOTH);
      v.gh.gain.setTargetAtTime(icHarmOpen, now, SMOOTH);
    });

    //   Layer 3 · Rising Streaks
    const icStStart = icP.streakStart / 100;
    const icStSpan = icP.streakSpan / 100;
    const icStEnv = smooth(icStStart, Math.min(1, icStStart + 0.70), spdNorm);
    iconic.streakBus.gain.setTargetAtTime(icP.streak / 100, now, SMOOTH);
    iconic.streakVoices.forEach(v => {
      v.osc.frequency.setTargetAtTime(v.f0 * Math.pow(2, spdNorm * icStSpan), now, SMOOTH);
      v.g.gain.setTargetAtTime(v.a * icStEnv, now, SMOOTH);
    });

    // 04 Turbo Air — silent cruise (no noise drone!); pure RPM-drop random releases
    tAir.breathGain.gain.setTargetAtTime(0, now, 0.08);
  }

  function setSpeed(speedKmh) {
    if (demoTimer !== null) return;
    state.speed = clamp(Number(speedKmh) || 0, 0, 240);
    apply(false);
  }

  function setTelemetry(rpm, load, boost, speed) {
    if (demoTimer !== null) return;
    const nowMs = performance.now();
    if (typeof speed === 'number') state.speed = clamp(Number(speed) || 0, 0, 240);
    if (typeof rpm === 'number' && rpm > 0) {
      const r = clamp(Number(rpm) || 0, 0, 9000);
      if (prevRpmTime > 0) {
        const dt = clamp((nowMs - prevRpmTime) / 1000, 0.05, 1.0);
        const drop = prevRpm - r;
        const dropRate = drop / dt;
        const active = state.power;
        // Fire random JDM flutter / BOV / recirc release on crisp RPM drop
        if (active && state.preset === 'turboAir' && prevRpm >= 1350 && drop >= 220 && dropRate >= 450) {
          triggerAirRelease(clamp(drop / 900, 0.45, 1.0));
        }
      }
      prevRpm = r;
      prevRpmTime = nowMs;
      state.rpm = r;
    }
    apply(false);
  }

  function setPower(on) {
    state.power = !!on;
    if (state.power) {
      ensureAudio();
      apply(true);
    } else {
      apply(true);
      scheduleSuspend(240);
    }
    emit();
  }

  function togglePower() {
    setPower(!state.power);
  }

  function setPreset(p) {
    if (!PRESETS.includes(p)) return;
    state.preset = p;
    savePref('preset', p);
    apply(true);
    emit();
  }

  function setVolume(v) {
    state.volume = clamp(Number(v), 0, 1);
    savePref('volume', state.volume);
    apply(true);
    emit();
  }

  function setFadeSpeed(kmh) {
    state.fadeSpeed = normalizeFadeSpeed(kmh);
    savePref('fadeSpeed', state.fadeSpeed);
    apply(true);
    emit();
  }

  function stopDemo() {
    if (demoTimer !== null) {
      clearInterval(demoTimer);
      demoTimer = null;
    }
  }

  /* Demo sweep:
   * - AVAS / iconic: smooth 0 → 98 (fade-out) → 0 km/h speed glide
   * - Bloom Chords: 0→40 → 60 → hold + pedal wobble 55~65 → 100 bloom (23.5 s)
   * - Turbo Air: showcases all 3 random release voices (JDM Stu-tu-tu-tu, HKS Psshhh, Tss-pff)
   */
  function runDemo(onDone) {
    ensureAudio();
    stopDemo();
    demoStart = performance.now();
    demoLastReleaseIdx = -1;

    demoTimer = setInterval(() => {
      const t = (performance.now() - demoStart) / 1000;
      if (state.preset === 'turboAir') {
        state.speed = 40;
        apply(true);
        const triggers = [
          [0.35, 0, 0.9],   // JDM Stu-tu-tu-tu
          [1.85, 1, 0.85],  // HKS Psshhh
          [3.20, 2, 0.9]    // Street Tss-pff
        ];
        triggers.forEach(([when, kind, strength], idx) => {
          if (t >= when && demoLastReleaseIdx < idx) {
            demoLastReleaseIdx = idx;
            triggerAirRelease(strength, kind);
          }
        });
        if (t >= 4.2) {
          stopDemo();
          state.speed = 0;
          apply(true);
          if (typeof onDone === 'function') onDone();
        }
        return;
      }

      if (state.preset === 'future') {
        // Bloom Chords showcase (0→40 → 60 → 60 항속 55~65 발끝 흔들림 → 100 블룸), 23.5 s
        let spd;
        if (t < 2.8) spd = 40 * smooth(0, 2.8, t);
        else if (t < 5.6) spd = 40 + 20 * smooth(2.8, 5.6, t);
        else if (t < 10.4) spd = 60;
        else if (t < 16.8) spd = 60 + 4.2 * Math.sin((t - 10.4) * 2 * Math.PI / 5.2) + 0.8 * Math.sin((t - 10.4) * 2 * Math.PI / 2.1);
        else if (t < 21.0) spd = 60 + 40 * smooth(16.8, 21.0, t);
        else if (t < 23.5) spd = 100;
        else {
          stopDemo();
          state.speed = 0;
          apply(true);
          if (typeof onDone === 'function') onDone();
          return;
        }
        state.speed = spd;
        apply(true);
        return;
      }

      const peak = state.fadeSpeed + 2;
      let spd = 0;
      if (t < 2.4) spd = lerp(0, peak * 0.36, smooth(0, 2.4, t));
      else if (t < 4.8) spd = lerp(peak * 0.36, peak * 0.72, smooth(2.4, 4.8, t));
      else if (t < 7.0) spd = lerp(peak * 0.72, peak, smooth(4.8, 7.0, t));
      else if (t < 9.2) spd = lerp(peak, 0, smooth(7.0, 9.2, t));
      else {
        stopDemo();
        state.speed = 0;
        apply(true);
        if (typeof onDone === 'function') onDone();
        return;
      }
      state.speed = spd;
      apply(true);
    }, 40);
  }

  function getState() {
    return {
      power: state.power,
      preset: state.preset,
      volume: state.volume,
      fadeSpeed: state.fadeSpeed,
      speed: Math.round(state.speed),
      rpm: Math.round(state.rpm),
      cruise: bloomLive.cruise,
      chord: bloomLive.chord
    };
  }

  function onChange(fn) {
    if (typeof fn === 'function') listeners.add(fn);
    return () => listeners.delete(fn);
  }

  global.addEventListener('pagehide', () => {
    stopDemo();
    suspendAudio();
  });

  /* If the OS/browser suspended the context while the tab was hidden, quietly resume on return
   * (only while powered; a real user gesture usually accompanies this and satisfies autoplay).
   */
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.power) tryResume();
    });
  }

  global.VirtualDriveSound = {
    getState, onChange,
    setPower, togglePower,
    setPreset, setVolume, setFadeSpeed,
    setSpeed, setTelemetry,
    runDemo, stopDemo
  };
})(window);
