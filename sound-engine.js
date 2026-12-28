/* OBD2 Virtual Drive Sound Engine — v2.13.0 (5-Preset Order + Bloom Chords Coasting Cruise + Muscle V8 + Harley V-Twin)
 * Pure Web Audio API · 72Hz master sub-cut HPF (keeps warm Taycan bodySub)
 * 01 Electric Glide: original NOCAN Taycan 58Hz Shepard Tone + bodySub/5th + inverse wobble
 * 02 Bloom Chords: D minor adaptive chord glide pad (6-voice dual-detune + counter-pitch sub + air shimmer;
 *    20 km/h chord zones; ±7 km/h / 4.5 s foot-hold cruise → coasting: entry chord stays frozen (0 Hz pitch
 *    change), volume 0.68x, LPF 1150 Hz with a slow 12 s ±150 Hz breath (1000–1300 Hz), air shimmer fades out,
 *    low body ×0.72; exits on +8 / −10 km/h from the anchor → LPF 2400 Hz / 1.0x restore)
 * 03 BMW i7 Iconic: 100% pure Web Audio speed-linked synth (Sub + Dm9/Fmaj7 pad + rising streaks)
 *    4 user-tuned marks linearly interpolated over normalized speed (0.10 / 0.50 / 0.85 / 1.00)
 *    → 1600Hz LP → soft tanh waveshaper → out (no recording file)
 * 04 Muscle V8: crossplane 8-cylinder pulse synth (no sample files) — uneven 8-pulse bank pattern, 85–160 Hz
 *    exhaust resonance, asymmetric soft-clip waveshaper, LP + dedicated 62 Hz highpass; idle 750 → 3600 RPM
 *    over 0→120 km/h; faint idle burble at 0 km/h; 50–80 km/h steady cruise → relaxed coasting texture
 * 05 Harley V-Twin: 45° V-twin potato synth (0° / 315° firing → 315° / 405° gaps, currentTime lookahead
 *    scheduler); 800 → 4200 RPM over 0→120 km/h; bright 180–450 Hz exhaust attack grows with speed; 65 Hz highpass
 * 2-mode full scaling (City 60 / Highway 100) + clean AudioContext.suspend() release.
 * v2.12.1: while powered ON the AudioContext is never suspended (silence at 0 km/h is gain 0 only),
 *          because mobile browsers block a non-gesture ctx.resume() after ctx.suspend(). Suspend only
 *          on explicit power OFF (!state.power && !demoTimer) or pagehide.
 * v2.13.0: legacy stored 'turboAir' preset falls back to 'v8' (Turbo Air slot replaced by Muscle V8).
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

  const PRESETS = ['avas', 'future', 'iconic', 'v8', 'harley'];
  const LEGACY_PRESET = { turboAir: 'v8' };   // v2.13.0: old Turbo Air slot was replaced by Muscle V8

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
  // v2.13.0 coasting cruise: the 4-step ladder and the 20 s loop reset are gone. While cruising, the
  // speed-zone chord captured at cruise entry (bloomLive.cruiseChord) is held frozen — zero pitch change,
  // so there is no acceleration/deceleration illusion. Volume rests at 0.68x (0.9 s time constant), the
  // LPF covers 2400 → 1150 Hz with a slow 12 s ±150 Hz breath (1000–1300 Hz), the air shimmer fades to 0
  // and the low body drops ×0.72; exiting on +8 km/h restores 2400 Hz / 1.0x / shimmer.
  const BLOOM_LPF_OPEN = 2400;
  const BLOOM_CRUISE = {
    band: 7, hold: 4.5, up: 8, down: 10,
    relax: 0.68, relaxTau: 0.9, releaseTau: 0.25,
    lpf: 1150, lpfBreath: 150, lpfPeriod: 12, lpfTau: 0.35, lpfReleaseTau: 0.22,
    body: 0.72, shimmerTau: 0.8
  };
  // Zone chords by speed: 0–20 open · 20–60 dm9 · 60–80 dm9open · 80+ bloom
  function bloomZoneChord(spd) {
    if (spd < 20) return 'open';
    if (spd < 60) return 'dm9';
    if (spd < 80) return 'dm9open';
    return 'bloom';
  }
  // Output gain: simulated max RMS −26.4 dBFS (open @20) / bloom @100 −27.9 dBFS @ vol 0.7
  // → sits between Electric Glide (−25.8) and BMW i7 Iconic (−28.5); limiter knee barely touched.
  const BLOOM_OUT = 0.76;

  // Live coasting-cruise state machine for Bloom Chords
  const bloomLive = { cruise: false, stableRef: 0, stableSince: null, anchor: 0, cruiseChord: 'open', chord: 'open' };

  /* 04 Muscle V8 — crossplane V8 pulse engine (pure Web Audio, no sample files)
   * A firing pulse every 90° crank = 4 per revolution → 750 RPM = 50 Hz pulse rate, 3600 RPM = 240 Hz.
   * Crossplane banks fire unevenly (L R R L R L L R): V8_FIRE gives each of the 8 pulses its own weight and
   * pitch scale. Body: low firing thump + 85–160 Hz exhaust resonance bandpass, asymmetric soft clipper, LP.
   * Dedicated 62 Hz highpass keeps sub-60 Hz door rattle out.
   */
  const V8_MAX_SPEED = 120;
  const V8_RPM_IDLE = 750, V8_RPM_TOP = 3600;
  const V8_FIRE = [                                // [amplitude, pitch scale] per 720° cycle (8 firings)
    [1.00, 1.00], [0.82, 0.94], [0.74, 0.90], [0.94, 1.00],
    [0.84, 0.95], [0.92, 1.00], [1.00, 0.98], [0.80, 0.92]
  ];
  const V8_COAST = { lo: 50, hi: 80, band: 4, hold: 2.0, gain: 0.86, lp: 0.68 };
  // Output gain: measured at vol 0.7 ≈ −26 to −28.5 dBFS over 40–120 km/h (idle ≈ −31 dBFS) — the same
  // loudness band as Bloom Chords / BMW i7 Iconic, never louder than Electric Glide.
  const V8_OUT = 0.32;
  const v8Live = { coast: false, stableRef: 0, stableSince: null };

  /* 05 Harley V-Twin — 45° V-twin potato engine (pure Web Audio, no sample files)
   * 720° 4-stroke cycle: explosions at 0° and 315° → uneven 315° (short) / 405° (long) firing gaps.
   * 800 RPM = 13.3 pulses/s (75/96 ms gaps) → 4200 RPM = 70 pulses/s (14/18 ms gaps).
   * Low body thump + bright 180–450 Hz exhaust attack that opens with speed; dedicated 65 Hz highpass.
   */
  const HARLEY_MAX_SPEED = 120;
  const HARLEY_RPM_IDLE = 800, HARLEY_RPM_TOP = 4200;
  const HARLEY_GAP = [315 / 720, 405 / 720];       // after pulse 0 (0°→315°), after pulse 1 (315°→720°)
  const HARLEY_PULSE = [[1.00, 1.00], [0.86, 0.94]]; // front cylinder (heavy) / rear cylinder (lighter, darker)
  // Output gain: measured at vol 0.7 ≈ −26 to −31 dBFS over 0–120 km/h (idle ≈ −31 dBFS).
  const HARLEY_OUT = 0.65;

  const storedPreset = loadPref('preset', 'avas');
  const resolvedPreset = LEGACY_PRESET[storedPreset] || storedPreset;
  if (storedPreset !== resolvedPreset) savePref('preset', resolvedPreset);   // migrate legacy 'turboAir' → 'v8'

  const state = {
    power: false,
    preset: PRESETS.includes(resolvedPreset) ? resolvedPreset : 'avas',
    volume: clamp(parseFloat(loadPref('volume', '0.7')) || 0.7, 0, 1),
    fadeSpeed: normalizeFadeSpeed(loadPref('fadeSpeed', '100')),
    speed: 0,
    rpm: 800
  };

  let ctx = null, hpf = null, master = null, limiter = null;
  let avas = null, bloom = null, iconic = null, v8 = null, harley = null;
  let noiseBuf = null;
  let lastApplyT = 0;
  let demoTimer = null, demoStart = 0;
  let suspendTimer = null;
  let silentSince = 0;
  const listeners = new Set();

  // Pulse lookahead scheduler state (Muscle V8 / Harley V-Twin)
  const PULSE_LOOKAHEAD = 0.18;   // seconds of pulse events scheduled ahead on the Web Audio clock
  const PULSE_TICK_MS = 30;        // guard timer; stops itself when idle/hidden so background tabs never storm
  const pulseSched = { timer: null, nextTime: 0, idx: 0 };

  function emit() {
    const snap = getState();
    listeners.forEach(fn => { try { fn(snap); } catch (_) {} });
  }

  function createNoiseBuffer(seconds) {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * seconds);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    // white exhaust-grit noise with a 50 ms loop crossfade so the loop seam never clicks
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const fade = Math.floor(sr * 0.05), start = len - fade;
    for (let i = 0; i < fade; i++) {
      const t = i / (fade - 1);
      d[start + i] = d[start + i] * Math.cos(t * Math.PI / 2) + d[i] * Math.sin(t * Math.PI / 2);
    }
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
    stopPulseScheduler();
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
      if (p && typeof p.then === 'function') {
        p.then(() => { syncPulseScheduler(); }).catch(() => {});
      }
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

  /* 04 Muscle V8 — crossplane 8-cylinder pulse engine (pure Web Audio, no sample files)
   * A firing pulse every 90° crank (= 4 per revolution): 750 RPM → 50 Hz pulse rate, 3600 RPM → 240 Hz.
   * Chain: firing thump osc + exhaust-bark noise spike → LPF (tone) → asymmetric soft-clip waveshaper
   * → post LPF → dry + 85–160 Hz exhaust resonance bandpass → idle/drive/coast envelope → 62 Hz highpass → bus.
   */
  function buildV8() {
    const bus = ctx.createGain(); bus.gain.value = 0; bus.connect(hpf);
    const out = ctx.createGain(); out.gain.value = 0; out.connect(bus);
    // dedicated sub-60 Hz cut (door-rattle guard)
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 62; hp.Q.value = 0.707; hp.connect(out);

    // asymmetric soft clipper → odd + even exhaust harmonics (crossplane burble)
    const shaper = ctx.createWaveShaper();
    const N = 1024, curve = new Float32Array(N), k = 2.3, bias = 0.14;
    const c0 = Math.tanh(k * bias);
    const hi = Math.tanh(k * (1 + bias)) - c0, lo = Math.tanh(k * (-1 + bias)) - c0;
    for (let i = 0; i < N; i++) {
      const x = (i / (N - 1)) * 2 - 1;
      const y = Math.tanh(k * (x + bias)) - c0;
      curve[i] = y >= 0 ? y / hi : y / lo;
    }
    shaper.curve = curve;
    shaper.oversample = '2x';

    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.85;
    lp.connect(shaper);
    const post = ctx.createBiquadFilter(); post.type = 'lowpass'; post.frequency.value = 1800; post.Q.value = 0.707;
    shaper.connect(post);

    // dry body + parallel 85–160 Hz exhaust resonance (frequency tracks speed in apply())
    const resBP = ctx.createBiquadFilter(); resBP.type = 'bandpass'; resBP.frequency.value = 110; resBP.Q.value = 1.25;
    const resGain = ctx.createGain(); resGain.gain.value = 1.0;
    post.connect(hp);
    post.connect(resBP); resBP.connect(resGain); resGain.connect(hp);

    // pulse sources: firing thump oscillators + exhaust-bark noise spikes
    const oscBus = ctx.createGain(); oscBus.gain.value = 1; oscBus.connect(lp);
    const noiseSrc = ctx.createBufferSource(); noiseSrc.buffer = noiseBuf; noiseSrc.loop = true; noiseSrc.start();
    const noiseBP = ctx.createBiquadFilter(); noiseBP.type = 'bandpass'; noiseBP.frequency.value = 110; noiseBP.Q.value = 2.2;
    const noiseGain = ctx.createGain(); noiseGain.gain.value = 0;
    noiseSrc.connect(noiseBP); noiseBP.connect(noiseGain); noiseGain.connect(lp);

    v8 = { bus, out, hp, shaper, lp, post, oscBus, noiseSrc, noiseBP, noiseGain, resBP, resGain };
  }

  /* 05 Harley V-Twin — 45° V-twin potato pulse engine (pure Web Audio, no sample files)
   * 720° cycle: explosions at 0° and 315° → 315° short gap, 405° long gap ("potato-potato").
   * Chain: low body triangle + bright attack osc + exhaust noise spike → LPF (tone) → asymmetric soft clip
   * → post LPF → dry + 180–450 Hz bright attack bandpass → drive envelope → 65 Hz highpass → bus.
   */
  function buildHarley() {
    const bus = ctx.createGain(); bus.gain.value = 0; bus.connect(hpf);
    const out = ctx.createGain(); out.gain.value = 0; out.connect(bus);
    // dedicated sub-60 Hz cut (door-rattle guard)
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 65; hp.Q.value = 0.707; hp.connect(out);

    const shaper = ctx.createWaveShaper();
    const N = 1024, curve = new Float32Array(N), k = 2.0, bias = 0.18;
    const c0 = Math.tanh(k * bias);
    const hi = Math.tanh(k * (1 + bias)) - c0, lo = Math.tanh(k * (-1 + bias)) - c0;
    for (let i = 0; i < N; i++) {
      const x = (i / (N - 1)) * 2 - 1;
      const y = Math.tanh(k * (x + bias)) - c0;
      curve[i] = y >= 0 ? y / hi : y / lo;
    }
    shaper.curve = curve;
    shaper.oversample = '2x';

    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100; lp.Q.value = 0.85;
    lp.connect(shaper);
    const post = ctx.createBiquadFilter(); post.type = 'lowpass'; post.frequency.value = 2600; post.Q.value = 0.707;
    shaper.connect(post);

    // dry body + parallel 180–450 Hz bright exhaust attack (frequency + gain open with speed)
    const atkBP = ctx.createBiquadFilter(); atkBP.type = 'bandpass'; atkBP.frequency.value = 260; atkBP.Q.value = 1.35;
    const atkGain = ctx.createGain(); atkGain.gain.value = 0.5;
    post.connect(hp);
    post.connect(atkBP); atkBP.connect(atkGain); atkGain.connect(hp);

    // pulse sources: slow body thumps, bright attack oscillator pulses, exhaust noise spikes
    const oscBus = ctx.createGain(); oscBus.gain.value = 1; oscBus.connect(lp);
    const atkBus = ctx.createGain(); atkBus.gain.value = 1; atkBus.connect(lp);
    const noiseSrc = ctx.createBufferSource(); noiseSrc.buffer = noiseBuf; noiseSrc.loop = true; noiseSrc.start();
    const noiseBP = ctx.createBiquadFilter(); noiseBP.type = 'bandpass'; noiseBP.frequency.value = 260; noiseBP.Q.value = 1.9;
    const noiseGain = ctx.createGain(); noiseGain.gain.value = 0;
    noiseSrc.connect(noiseBP); noiseBP.connect(noiseGain); noiseGain.connect(lp);

    harley = { bus, out, hp, shaper, lp, post, atkBP, atkGain, oscBus, atkBus, noiseSrc, noiseBP, noiseGain };
  }

  /* ── Firing-pulse scheduler (Muscle V8 / Harley V-Twin) ─────────────────────────────
   * Web Audio currentTime lookahead: schedules pulse events up to 180 ms ahead on a 30 ms guard timer.
   * A throttled or background tab never causes a burst (nextTime resyncs to now + 20 ms; hidden tabs skip),
   * and the timer stops itself when power is OFF, a demo is not running, the preset is neither v8 nor harley,
   * or the AudioContext is suspended.
   */
  function v8RpmAt(spd) {
    const u = clamp(spd / V8_MAX_SPEED, 0, 1);
    return V8_RPM_IDLE + (V8_RPM_TOP - V8_RPM_IDLE) * (0.85 * u + 0.15 * u * u);
  }
  function harleyRpmAt(spd) {
    const u = clamp(spd / HARLEY_MAX_SPEED, 0, 1);
    return HARLEY_RPM_IDLE + (HARLEY_RPM_TOP - HARLEY_RPM_IDLE) * (0.80 * u + 0.20 * u * u);
  }
  function nextPulseGap(preset, idx, spd) {
    if (preset === 'v8') return 15 / v8RpmAt(spd);        // 4 firings per revolution
    const cycle = 120 / harleyRpmAt(spd);                  // 720° cycle = 2 revolutions
    return cycle * HARLEY_GAP[idx % 2];
  }

  function stopPulseScheduler() {
    if (pulseSched.timer !== null) {
      clearInterval(pulseSched.timer);
      pulseSched.timer = null;
    }
  }

  function pulseSchedulerNeeded() {
    if (!ctx || ctx.state !== 'running') return false;
    if (!(state.power || demoTimer !== null)) return false;
    return state.preset === 'v8' || state.preset === 'harley';
  }

  function syncPulseScheduler() {
    if (pulseSchedulerNeeded()) {
      if (pulseSched.timer === null) {
        pulseSched.nextTime = ctx.currentTime + 0.04;
        pulseSched.idx = 0;
        pulseSched.timer = setInterval(pulseTick, PULSE_TICK_MS);
      }
    } else {
      stopPulseScheduler();
    }
  }

  function pulseTick() {
    if (!ctx || ctx.state !== 'running') return;
    if (!(state.power || demoTimer !== null)) { stopPulseScheduler(); return; }
    const preset = state.preset;
    if (preset !== 'v8' && preset !== 'harley') { stopPulseScheduler(); return; }
    if (typeof document !== 'undefined' && document.hidden) return;   // background guard: no runaway backlog
    const now = ctx.currentTime;
    if (pulseSched.nextTime < now) pulseSched.nextTime = now + 0.02;  // throttled tab: resync instead of bursting
    const horizon = now + PULSE_LOOKAHEAD;
    let guard = 0;
    while (pulseSched.nextTime < horizon && guard < 64) {
      const t = pulseSched.nextTime;
      const spd = state.speed;
      if (preset === 'v8') scheduleV8Pulse(t, pulseSched.idx, spd);
      else scheduleHarleyPulse(t, pulseSched.idx, spd);
      pulseSched.nextTime = t + nextPulseGap(preset, pulseSched.idx, spd);
      pulseSched.idx = (pulseSched.idx + 1) % 16;
      guard += 1;
    }
  }

  function scheduleV8Pulse(t, idx, spd) {
    const u = clamp(spd / V8_MAX_SPEED, 0, 1);
    const [amp, pScale] = V8_FIRE[idx % 8];
    const coast = v8Live.coast;
    const resHz = lerp(88, 158, u);                    // 85–160 Hz exhaust resonance
    const base = resHz * pScale;
    const interval = 15 / v8RpmAt(spd);
    // pulse length follows the firing interval so the pulse overlap (and RMS) stays even across the rpm range
    const dur = clamp(interval * 1.35, 0.007, 0.11);
    const peak = 0.30 * amp * (coast ? 0.82 : 1.0);   // scaled so overlapping pulses stay inside the soft-clip knee

    // low-frequency firing thump (pitch drops inside each pulse)
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(base * 1.24, t);
    osc.frequency.exponentialRampToValueAtTime(base * 0.72, t + dur * 0.62);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + Math.min(0.004, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(v8.oscBus);
    osc.start(t); osc.stop(t + dur + 0.02);

    // exhaust-bark noise spike through the 85–160 Hz resonance bandpass (kept inside the next pulse gap)
    const nd = Math.min(dur * 0.8, interval * 0.92);
    const ng = v8.noiseGain.gain;
    ng.setValueAtTime(0.0001, t);
    ng.linearRampToValueAtTime(peak * 0.9, t + 0.005);
    ng.exponentialRampToValueAtTime(0.0001, t + nd);
  }

  function scheduleHarleyPulse(t, idx, spd) {
    const u = clamp(spd / HARLEY_MAX_SPEED, 0, 1);
    const [amp, pScale] = HARLEY_PULSE[idx % 2];       // front cylinder (heavy) → rear (lighter, darker)
    const cycle = 120 / harleyRpmAt(spd);
    const gap = cycle * HARLEY_GAP[idx % 2];
    const bodyHz = lerp(82, 128, u) * pScale;          // low body
    const atkHz = lerp(195, 420, u) * pScale;          // bright exhaust attack (180–450 Hz)

    // 1) slow, heavy body thump — its length follows the firing gap so overlap and level stay even
    const bodyDur = clamp(gap * 1.45, 0.022, 0.13);
    const o1 = ctx.createOscillator(); o1.type = 'triangle';
    o1.frequency.setValueAtTime(bodyHz * 1.22, t);
    o1.frequency.exponentialRampToValueAtTime(bodyHz * 0.70, t + bodyDur * 0.72);
    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.0001, t);
    g1.gain.linearRampToValueAtTime(0.30 * amp, t + Math.min(0.006, bodyDur * 0.3));
    g1.gain.exponentialRampToValueAtTime(0.0001, t + bodyDur);
    o1.connect(g1); g1.connect(harley.oscBus);
    o1.start(t); o1.stop(t + bodyDur + 0.02);

    // 2) bright exhaust attack — grows with speed
    const atkAmt = 0.16 + 0.42 * smooth(0, 0.55, u);
    const atkDur = Math.min(0.05, gap * 0.95);
    const o2 = ctx.createOscillator(); o2.type = 'sawtooth';
    o2.frequency.setValueAtTime(atkHz * 1.15, t);
    o2.frequency.exponentialRampToValueAtTime(atkHz * 0.62, t + atkDur * 0.8);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.linearRampToValueAtTime(0.30 * amp * atkAmt, t + Math.min(0.003, atkDur * 0.25));
    g2.gain.exponentialRampToValueAtTime(0.0001, t + atkDur);
    o2.connect(g2); g2.connect(harley.atkBus);
    o2.start(t); o2.stop(t + atkDur + 0.02);

    // 3) exhaust noise spike through the bright attack bandpass
    const nd = Math.min(0.055 + 0.025 * u, gap * 0.9);
    const ng = harley.noiseGain.gain;
    ng.setValueAtTime(0.0001, t);
    ng.linearRampToValueAtTime(0.30 * amp * atkAmt * 0.95, t + Math.min(0.004, nd * 0.3));
    ng.exponentialRampToValueAtTime(0.0001, t + nd);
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

    noiseBuf = createNoiseBuffer(1.5);
    buildAvas();
    buildBloom();
    buildIconic();
    buildV8();
    buildHarley();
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
    v8.bus.gain.setTargetAtTime(state.preset === 'v8' ? 1 : 0, now, 0.12);
    harley.bus.gain.setTargetAtTime(state.preset === 'harley' ? 1 : 0, now, 0.12);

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

    // 02 Bloom Chords — adaptive D minor chord pad + coasting (타력주행) cruise hysteresis
    //   cruise enter: speed held within ±7 km/h of the tracked reference for 4.5 s (anchor = current speed)
    //   cruise hold : entry chord frozen (0 Hz pitch change) · 0.68x volume · LPF 1150 Hz + 12 s ±150 Hz breath
    //                 · air shimmer → 0 · low body ×0.72
    //   cruise exit : anchor +8 km/h (re-accelerate) / −10 km/h (slow down) / spd < 2 → LPF 2400 Hz · 1.0x restore
    const bT = performance.now() / 1000;
    if (spd < 2) {
      bloomLive.cruise = false; bloomLive.stableRef = 0; bloomLive.stableSince = null; bloomLive.anchor = 0;
    } else if (!bloomLive.cruise) {
      if (bloomLive.stableSince === null) { bloomLive.stableRef = spd; bloomLive.stableSince = bT; }
      if (Math.abs(spd - bloomLive.stableRef) <= BLOOM_CRUISE.band) {
        if (bT - bloomLive.stableSince >= BLOOM_CRUISE.hold) {
          bloomLive.cruise = true;
          bloomLive.anchor = spd;
          bloomLive.cruiseChord = bloomZoneChord(spd);   // v2.13.0: hold this chord for the whole cruise
        }
      } else {
        bloomLive.stableRef = spd; bloomLive.stableSince = bT;
      }
    } else if (spd >= bloomLive.anchor + BLOOM_CRUISE.up || spd <= bloomLive.anchor - BLOOM_CRUISE.down) {
      bloomLive.cruise = false;
      bloomLive.stableRef = spd; bloomLive.stableSince = bT;
    }
    const bChord = bloomLive.cruise ? bloomLive.cruiseChord : bloomZoneChord(spd);
    bloomLive.chord = bChord;

    //   smooth portamento glide across every voice (0.5 s) — while coasting the target never moves (0 Hz change)
    const bHz = BLOOM_HZ[bChord];
    bloom.voices.forEach(({ v, d, osc }) => {
      osc.frequency.setTargetAtTime(bHz[v] * (d === 1 ? 1 + BLOOM_DETUNE : 1 - BLOOM_DETUNE), now, BLOOM_GLIDE);
    });
    //   counter-pitch sub: 55.0 / 82.4 Hz sink with speed — frozen at the anchor while coasting (no pitch drift)
    const bSpdRef = bloomLive.cruise ? bloomLive.anchor : spd;
    const bSpdU = clamp(bSpdRef / 100, 0, 1);
    bloom.subOscs.forEach(s => s.osc.frequency.setTargetAtTime(s.f * Math.pow(2, s.oct * bSpdU), now, 0.6));
    //   low body: stays alive but rests ×0.72 while coasting
    bloom.subEnv.gain.setTargetAtTime(0.72 * (0.22 + 0.18 * smooth(0, 55, bSpdRef)) * (bloomLive.cruise ? BLOOM_CRUISE.body : 1), now, BLOOM_GLIDE);
    //   air shimmer rises only with the bloom (80+ km/h) and fades away while coasting
    const bBloomAmt = smooth(80, 98, spd);
    bloom.airVoices.forEach(a => a.g.gain.setTargetAtTime(bloomLive.cruise ? 0 : a.amp * bBloomAmt, now, bloomLive.cruise ? BLOOM_CRUISE.shimmerTau : 0.35));
    //   tone cover (LPF): open 2400 Hz → coasting 1150 Hz ± 150 Hz on a slow 12 s breath (1000–1300 Hz)
    const bLpfTarget = bloomLive.cruise
      ? BLOOM_CRUISE.lpf + BLOOM_CRUISE.lpfBreath * Math.sin(now * 2 * Math.PI / BLOOM_CRUISE.lpfPeriod)
      : BLOOM_LPF_OPEN;
    bloom.lp.frequency.setTargetAtTime(bLpfTarget, now, bloomLive.cruise ? BLOOM_CRUISE.lpfTau : BLOOM_CRUISE.lpfReleaseTau);
    //   volume: breathing fade-in (2→14 km/h) × coasting relax (0.68x, 0.9 s) × calibrated output
    const bRelax = bloomLive.cruise ? BLOOM_CRUISE.relax : 1;
    bloom.out.gain.setTargetAtTime(smooth(2, 14, spd) * bRelax * BLOOM_OUT, now, bloomLive.cruise ? BLOOM_CRUISE.relaxTau : BLOOM_CRUISE.releaseTau);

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

    // 04 Muscle V8 — crossplane V8 pulse engine (pulse timing lives in pulseTick / scheduleV8Pulse)
    const v8U = clamp(spd / V8_MAX_SPEED, 0, 1);
    const v8T = performance.now() / 1000;
    if (state.preset === 'v8') {
      if (spd < V8_COAST.lo || spd > V8_COAST.hi) {
        v8Live.coast = false; v8Live.stableRef = 0; v8Live.stableSince = null;
      } else if (!v8Live.coast) {
        if (v8Live.stableSince === null) { v8Live.stableRef = spd; v8Live.stableSince = v8T; }
        if (Math.abs(spd - v8Live.stableRef) <= V8_COAST.band) {
          if (v8T - v8Live.stableSince >= V8_COAST.hold) v8Live.coast = true;   // 50–80 km/h steady → coasting texture
        } else { v8Live.stableRef = spd; v8Live.stableSince = v8T; }
      } else if (Math.abs(spd - v8Live.stableRef) > V8_COAST.band + 1) {
        v8Live.coast = false; v8Live.stableRef = spd; v8Live.stableSince = v8T;
      }
    } else {
      v8Live.coast = false; v8Live.stableRef = 0; v8Live.stableSince = null;
    }
    const v8ResHz = lerp(88, 158, v8U);                 // 85–160 Hz exhaust resonance, rises with speed
    const v8IdleLift = 1 + 0.9 * (1 - smooth(0, 30, spd));   // keeps the 0 km/h idle burble audible (≈ −31 dBFS)
    v8.out.gain.setTargetAtTime(V8_OUT * v8IdleLift * (0.55 + 0.45 * smooth(2, 38, spd)) * (v8Live.coast ? V8_COAST.gain : 1), now, 0.25);
    v8.lp.frequency.setTargetAtTime(lerp(720, 1500, v8U) * (v8Live.coast ? V8_COAST.lp : 1), now, 0.18);
    v8.post.frequency.setTargetAtTime(lerp(1300, 2400, v8U) * (v8Live.coast ? 0.7 : 1), now, 0.2);
    v8.resBP.frequency.setTargetAtTime(v8ResHz, now, 0.12);
    v8.noiseBP.frequency.setTargetAtTime(v8ResHz, now, 0.12);
    v8.resGain.gain.setTargetAtTime(v8Live.coast ? 0.82 : 1.0, now, 0.25);

    // 05 Harley V-Twin — 45° V-twin potato engine (pulse timing lives in pulseTick / scheduleHarleyPulse)
    const hU = clamp(spd / HARLEY_MAX_SPEED, 0, 1);
    const hIdleLift = 1 + 0.65 * (1 - smooth(0, 28, spd));   // audible slow idle potato at 0 km/h (≈ −31 dBFS)
    harley.out.gain.setTargetAtTime(HARLEY_OUT * hIdleLift * (0.58 + 0.42 * smooth(2, 32, spd)), now, 0.25);
    harley.lp.frequency.setTargetAtTime(lerp(820, 2100, hU), now, 0.18);
    harley.atkBP.frequency.setTargetAtTime(lerp(195, 430, hU), now, 0.12);   // 180–450 Hz bright attack
    harley.noiseBP.frequency.setTargetAtTime(lerp(210, 440, hU), now, 0.12);
    harley.atkGain.gain.setTargetAtTime(0.35 + 0.55 * hU, now, 0.2);

    // keep the pulse lookahead timer in sync with power / preset / ctx.state
    syncPulseScheduler();
  }

  function setSpeed(speedKmh) {
    if (demoTimer !== null) return;
    state.speed = clamp(Number(speedKmh) || 0, 0, 240);
    apply(false);
  }

  function setTelemetry(rpm, load, boost, speed) {
    if (demoTimer !== null) return;
    if (typeof speed === 'number') state.speed = clamp(Number(speed) || 0, 0, 240);
    if (typeof rpm === 'number' && rpm > 0) state.rpm = clamp(Number(rpm) || 0, 0, 9000);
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
    if (LEGACY_PRESET[p]) p = LEGACY_PRESET[p];   // stored 'turboAir' → 'v8'
    if (!PRESETS.includes(p)) return;
    state.preset = p;
    savePref('preset', p);
    pulseSched.idx = 0;                           // restart the firing pattern on the new engine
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

  /* Demo sweeps:
   * - Electric Glide / BMW i7 Iconic: smooth 0 → fadeSpeed+2 → 0 km/h glide (9.2 s)
   * - Bloom Chords: 0→40 → 60 → hold + pedal wobble 55~65 (coasting cruise) → 100 bloom (23.5 s)
   * - Muscle V8: idle → 가속 → 65 km/h 코스팅 정속 → 정차 (11.2 s)
   * - Harley V-Twin: idle → 가속 → 85 km/h 정속 → 110 km/h 고속 포테이토 → 정차 (11.2 s)
   */
  function runDemo(onDone) {
    ensureAudio();
    stopDemo();
    demoStart = performance.now();

    demoTimer = setInterval(() => {
      const t = (performance.now() - demoStart) / 1000;
      if (state.preset === 'v8') {
        // Muscle V8 showcase: idle → accelerate → 65 km/h coasting hold → stop, 11.2 s
        let spd;
        if (t < 1.2) spd = 0;
        else if (t < 4.0) spd = 65 * smooth(1.2, 4.0, t);
        else if (t < 7.6) spd = 65;                                     // 2 s steady → coasting texture
        else if (t < 10.0) spd = 65 * (1 - smooth(7.6, 10.0, t));
        else if (t < 11.2) spd = 0;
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

      if (state.preset === 'harley') {
        // Harley V-Twin showcase: idle → accelerate → 85 km/h hold → 110 km/h potato → stop, 11.2 s
        let spd;
        if (t < 1.2) spd = 0;
        else if (t < 4.4) spd = 85 * smooth(1.2, 4.4, t);
        else if (t < 6.4) spd = 85;
        else if (t < 8.0) spd = 85 + 25 * smooth(6.4, 8.0, t);
        else if (t < 10.2) spd = 110 * (1 - smooth(8.0, 10.2, t));
        else if (t < 11.2) spd = 0;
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
      chord: bloomLive.chord,
      v8Coast: v8Live.coast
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
      if (!document.hidden && state.power) { tryResume(); syncPulseScheduler(); }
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
