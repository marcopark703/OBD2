/* OBD2 Virtual Drive Sound Engine — v2.14.0 (Engine_Sim AudioWorklet physics engine for 04 Muscle V8 & 05 Harley V-Twin)
 * Pure Web Audio API · 72Hz master sub-cut HPF (keeps warm Taycan bodySub for 01–03)
 * 01 Electric Glide: original NOCAN Taycan 58Hz Shepard Tone + bodySub/5th + inverse wobble
 * 02 Bloom Chords: D minor adaptive chord glide pad (6-voice dual-detune + counter-pitch sub + air shimmer;
 *    20 km/h chord zones; ±7 km/h / 4.5 s foot-hold cruise → coasting: entry chord stays frozen (0 Hz pitch
 *    change), volume 0.68x, LPF 1150 Hz with a slow 12 s ±150 Hz breath (1000–1300 Hz), air shimmer fades out,
 *    low body ×0.72; exits on +8 / −10 km/h from the anchor → LPF 2400 Hz / 1.0x restore)
 * 03 BMW i7 Iconic: 100% pure Web Audio speed-linked synth (Sub + Dm9/Fmaj7 pad + rising streaks)
 *    4 user-tuned marks linearly interpolated over normalized speed (0.10 / 0.50 / 0.85 / 1.00)
 *    → 1600Hz LP → soft tanh waveshaper → out (no recording file)
 * 04 Muscle V8 · 05 Harley V-Twin (v2.14.0): real physical engine core vendored from
 *    YigitSalihEmecen/Engine_Sim (MIT — vendor/engine-sim/THIRD_PARTY_NOTICE.md): AudioWorklet
 *    event-driven combustion source + exhaust waveguides + driveline/clutch + shift state machine.
 *    Driven purely by OBD/demo speed (km/h) through a virtual drivetrain adapter below:
 *      04 Muscle V8   (EngineSim v8cross + muscle chassis, 6-speed): 25 / 50 / 70 / 95 / 120 km/h
 *      05 Harley V-Twin (EngineSim vtwin + light cruiser chassis, 5-speed): 30 / 50 / 70 / 95 km/h
 *      ±3 km/h shift hysteresis · virtual throttle from speed slope (Δv/Δt) · 0 km/h real idle.
 * 2-mode full scaling (City 60 / Highway 100 — presets 01–03) + clean AudioContext.suspend() release.
 * v2.12.1: while powered ON the AudioContext is never suspended (silence at 0 km/h is gain 0 only),
 *          because mobile browsers block a non-gesture ctx.resume() after ctx.suspend(). Suspend only
 *          on explicit power OFF (!state.power && !demoTimer) or pagehide.
 * v2.13.0: legacy stored 'turboAir' preset falls back to 'v8' (Turbo Air slot replaced by Muscle V8).
 * v2.13.1: one unified 22.0 s demo timeline shared by all 5 presets — 저속 0→18 (0–2.0 s) → 가속 18→60
 *          (2.0–5.5 s) → 항속 60 (5.5–12.5 s) → 재가속 60→100 (12.5–16.5 s) → 천천히 정차 100→0 (16.5–22.0 s).
 *          While the demo runs it always uses full 100 km/h scaling so the City/Highway fadeSpeed setting
 *          never compresses the demo curve; the user's fadeSpeed pref itself is untouched.
 * v2.14.0: 04 Muscle V8 & 05 Harley V-Twin now run the real Engine_Sim combustion engine; the legacy
 *          pulse-synth code and its AudioContext lookahead scheduler were removed. If Engine_Sim cannot
 *          load (module/worklet blocked or unsupported browser) a console warning is logged, the V8 /
 *          V-Twin presets stay silent, and presets 01–03 keep working untouched.
 */
(function (global) {
  'use strict';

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

  /* ══ 04 Muscle V8 · 05 Harley V-Twin — Engine_Sim virtual drivetrain adapter (v2.14.0) ══════════
   * Engine_Sim (vendored, MIT) runs the real engine/driveline physics; OBD2 only knows speed (km/h),
   * so this adapter turns that single input into gear changes + pedal inputs:
   *
   *   • Virtual automatic gearbox — shifts on the speed itself, ±3 km/h hysteresis (no hunting):
   *       04 Muscle V8   (6-speed, v8cross · muscle chassis): 0–25 / 25–50 / 50–70 / 70–95 / 95–120 / 120+
   *       05 Harley V-Twin (5-speed cruiser, vtwin · light cruiser chassis): 0–30 / 30–50 / 50–70 / 70–95 / 95+
   *     Each ratio table is set so every gear sweeps up to ~3,800–4,200 rpm before the boundary:
   *     the Engine_Sim shift cut → clutch open → sync → engage then drops revs and climbs again.
   *   • Virtual throttle from speed slope (Δv/Δt):
   *       accelerating : 0.40 → 1.00 (V8) / 0.42 → 0.70 (touring V-Twin, soft 50–70 % pull)
   *       steady cruise: 0.11 base + speed-error trim (engine barely loaded)
   *       decel/coast  : throttle 0 → Engine_Sim overrun / exhaust pops; brake only as needed for the curve
   *     plus a proportional / derivative speed servo so sim road speed follows the OBD/demo speed.
   *   • At 0 km/h with power ON the car is held on the brake in 1st → the real combustion idle
   *     (두두두두 / 부르르르) plays continuously.
   *   • Power OFF or switching to 01–03 muting: esBus gain → 0 and the sim is disposed (zero overlap).
   *
   * Virtual drivetrain calibration: Engine_Sim's stock profiles are tuned for its own chassis dyno demo
   * (v-twin = 125 N·m at 9,500 rpm). To let the sim track our 22 s demo ramps while keeping the soft
   * 50–70 % throttle the user asked for, the virtual car uses a custom ratio table, a light cruiser
   * chassis for the V-Twin, and a torque-only override (peakTorque / peakTorqueRpm). The engine's
   * firing geometry, exhaust waveguides, intake, pulse model and voice mix — i.e. everything that
   * makes the sound — are the stock Engine_Sim data.
   */
  const ENGINE_SIM_URL = './vendor/engine-sim/engine-sim.js';
  const ES_GEAR_HYST = 3;      // km/h below an upshift boundary before shifting back down
  const ES_TICK_MS = 20;       // 50 Hz physics + controller tick while an Engine_Sim preset is active

  const ES_PRESETS = {
    v8: {
      key: 'v8', engineId: 'v8cross', vehicleId: 'muscle', label: 'Muscle V8 · virtual 6-speed',
      up: [25, 50, 70, 95, 120],                           // 0–25 / 25–50 / 50–70 / 70–95 / 95–120 / 120+
      gearRatios: [6.245, 3.123, 2.124, 1.565, 1.239, 1.009],   // ~4,000–4,200 rpm at each boundary
      gearTeeth: [42, 36, 32, 29, 26, 23],
      vehicle: { mass: 1720, wheelRadius: 0.35, finalDrive: 3.55, dragArea: 0.78,
                 rollingResistance: 0.016, brakeForce: 12500, gearbox: 'manual', shiftTimeMs: 150 },
      peakTorque: 950, peakTorqueRpm: 4200,                // torque-only calibration (see comment above)
      clutchCapacity: 1600,                                 // hold the boosted torque through 6th at WOT
      busTrim: 1.15, idleLift: 0,                           // vol 0.7 level calibration (~ −21 … −32 dBFS)
      accelLo: 0.40, accelHi: 1.00, cruiseBase: 0.11, cruiseCap: 0.45,
      kp: 0.18, kd: 0.04, ki: 0.08, kpBrk: 0.12, brakeErr: 2.5, dvRef: 18, thrTau: 0.12
    },
    harley: {
      key: 'harley', engineId: 'vtwin', vehicleId: 'sports', label: 'Harley V-Twin · cruiser 5-speed',
      up: [30, 50, 70, 95],                                // 0–30 / 30–50 / 50–70 / 70–95 / 95+
      gearRatios: [4.304, 2.582, 1.845, 1.359, 1.076],      // ~3,800 rpm upshifts at 50 & 70 km/h
      gearTeeth: [38, 33, 29, 26, 23],
      vehicle: { mass: 360, wheelRadius: 0.32, finalDrive: 3.55, dragArea: 0.45,
                 rollingResistance: 0.015, brakeForce: 3400, gearbox: 'manual', shiftTimeMs: 95 },
      peakTorque: 350, peakTorqueRpm: 4200,                // ~50 % throttle ≈ demo acceleration (soft 50–70 % pull)
      clutchCapacity: 1200,                                 // hold the boosted torque through 5th
      busTrim: 1.36, idleLift: 0.55,                        // vol 0.7 calibration: idle lift keeps 0 km/h ≈ −30 dBFS
      accelLo: 0.42, accelHi: 0.70, cruiseBase: 0.10, cruiseCap: 0.42,
      kp: 0.12, kd: 0.03, ki: 0.06, kpBrk: 0.12, brakeErr: 2.5, dvRef: 18, thrTau: 0.12
    }
  };

  let esModule = null, esImportPromise = null, esWarned = false;
  const es = {
    active: false, key: null, sim: null, token: 0, timer: null, ready: false, error: null, blocked: false,
    lastMs: 0, hist: [], dvSm: 0, simSlopeSm: 0, prevSim: 0, thrSm: 0, brkSm: 0, errI: 0, gearCmd: 1,
    rpm: 0, simSpeed: 0, gear: 1, gearCount: 6, throttle: 0, brake: 0,
    load: 0, overrun: 0, phase: '', shifting: false, worklet: false, coasting: false
  };

  function loadEngineSim() {
    if (esModule) return Promise.resolve(esModule);
    if (!esImportPromise) {
      let url = ENGINE_SIM_URL;
      try { url = new URL(ENGINE_SIM_URL, document.baseURI).href; } catch (_) {}
      esImportPromise = import(url)
        .then(m => { esModule = m; return m; })
        .catch(err => {
          es.error = String((err && err.message) || err);
          es.blocked = true;
          if (!esWarned) {
            esWarned = true;
            console.warn('[OBD2] Engine_Sim unavailable — 04 Muscle V8 / 05 Harley V-Twin will stay silent; presets 01–03 are unaffected.', err);
          }
          return null;
        });
    }
    return esImportPromise;
  }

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

  let ctx = null, hpf = null, master = null, limiter = null, esBus = null, esIn = null;
  let avas = null, bloom = null, iconic = null;
  let lastApplyT = 0;
  let demoTimer = null, demoStart = 0;
  let suspendTimer = null;
  let silentSince = 0;
  const listeners = new Set();

  function emit() {
    const snap = getState();
    listeners.forEach(fn => { try { fn(snap); } catch (_) {} });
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
      if (p && typeof p.then === 'function') {
        p.catch(() => {});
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

  /* ── Engine_Sim virtual drivetrain — lifecycle & control loop (v2.14.0) ─────────────────── */

  function deactivateEngineSim() {
    es.token++;                                             // cancel any pending async activation
    if (es.timer !== null) { clearInterval(es.timer); es.timer = null; }
    if (esBus && ctx) {
      try {
        const n = ctx.currentTime;
        esBus.gain.cancelScheduledValues(n);
        esBus.gain.setTargetAtTime(0, n, 0.02);             // hard mute in ~60 ms before the dispose fade
      } catch (_) {}
    }
    const sim = es.sim;
    es.sim = null;
    if (sim) { try { sim.dispose(); } catch (e) { console.warn('[OBD2] Engine_Sim dispose failed', e); } }
    es.active = false; es.key = null; es.ready = false;
    es.rpm = 0; es.simSpeed = 0; es.gear = 0; es.throttle = 0; es.brake = 0;
    es.load = 0; es.overrun = 0; es.phase = ''; es.shifting = false; es.worklet = false; es.coasting = false;
  }

  /* Called from apply(): keep Engine_Sim running exactly when a powered/demo session uses 04 or 05. */
  function syncEngineSim(active) {
    const want = !!ctx && !!active && (state.preset === 'v8' || state.preset === 'harley');
    if (!want) {
      if (es.active) deactivateEngineSim();
      return;
    }
    if (es.active && es.key === state.preset) return;       // already running / activating this engine
    if (es.blocked) return;                                  // Engine_Sim unavailable/unrecoverable this session
    if (es.active) deactivateEngineSim();
    const cfg = ES_PRESETS[state.preset];
    es.active = true; es.key = state.preset; es.ready = false;
    es.hist = []; es.dvSm = 0; es.simSlopeSm = 0; es.prevSim = 0; es.thrSm = 0; es.brkSm = 0; es.errI = 0;
    es.gearCmd = 1; es.rpm = 0; es.simSpeed = 0; es.gear = 1; es.gearCount = cfg.gearRatios.length;
    es.load = 0; es.overrun = 0; es.phase = ''; es.shifting = false; es.worklet = false; es.coasting = false;
    const token = ++es.token;
    loadEngineSim().then(mod => {
      if (token !== es.token) return;                       // preset/power changed while the module loaded
      if (!mod || typeof mod.EngineSim !== 'function') {
        es.error = es.error || 'engine-sim-missing';
        es.active = false; es.key = null; es.ready = false; es.blocked = true;
        return;
      }
      createEngineSim(cfg, mod, token).catch(e => {
        es.error = String((e && e.message) || e);
        es.blocked = true;
        console.warn('[OBD2] Engine_Sim init error', e);
        deactivateEngineSim();
      });
    });
  }

  async function createEngineSim(cfg, mod, token) {
    if (!ctx || token !== es.token) return;
    let sim;
    try {
      sim = new mod.EngineSim(ctx, {
        engine: cfg.engineId,
        vehicle: cfg.vehicleId,
        volume: 1.0,
        gearing: 'stock',                                     // use our virtual ratio table verbatim
        driveline: { clutchTorqueCapacity: cfg.clutchCapacity },
        destination: esIn
      });
      sim.setVehicleProfile(Object.assign({}, cfg.vehicle, {
        label: cfg.label,
        gearRatios: cfg.gearRatios.slice(),
        gearTeeth: cfg.gearTeeth.slice()
      }));
      sim.setParam('engine.peakTorque', cfg.peakTorque);      // torque-only calibration (sound data untouched)
      if (cfg.peakTorqueRpm) sim.setParam('engine.peakTorqueRpm', cfg.peakTorqueRpm);
      sim.setAutoShift(false);                                // the OBD virtual gearbox owns the shifts
    } catch (e) {
      es.error = String((e && e.message) || e);
      es.blocked = true;
      console.warn('[OBD2] Engine_Sim setup failed — V8/V-Twin silent', e);
      deactivateEngineSim();
      return;
    }
    es.sim = sim;
    es.lastMs = performance.now();
    if (es.timer === null) es.timer = setInterval(esTick, ES_TICK_MS);
    try {
      await sim.start();                                      // resumes ctx (if needed) + loads combustion-worklet
    } catch (e) {
      es.error = String((e && e.message) || e);
      es.blocked = true;
      console.warn('[OBD2] Engine_Sim start failed', e);
      deactivateEngineSim();
      return;
    }
    if (token !== es.token) { try { sim.dispose(); } catch (_) {} return; }
    es.ready = true;
    es.lastMs = performance.now();
    try {
      const n = ctx.currentTime;
      esIn.gain.cancelScheduledValues(n);
      esIn.gain.setValueAtTime(cfg.busTrim * (1 + cfg.idleLift), n);
      esBus.gain.cancelScheduledValues(n);
      esBus.gain.setValueAtTime(0, n);
      esBus.gain.linearRampToValueAtTime(1, n + 0.05);
    } catch (_) {}
  }

  /* 50 Hz controller: OBD speed → virtual gear + virtual throttle/brake → EngineSim.update(dt). */
  function esTick() {
    const sim = es.sim;
    if (!sim || !ctx) return;
    if (!(state.power || demoTimer !== null) || (state.preset !== 'v8' && state.preset !== 'harley')) {
      deactivateEngineSim();
      return;
    }
    if (!es.ready) return;
    if (ctx.state !== 'running') { tryResume(); return; }
    const nowMs = performance.now();
    let dt = (nowMs - es.lastMs) / 1000;
    es.lastMs = nowMs;
    if (!(dt > 0)) return;
    if (dt > 0.1) dt = 0.1;
    const cfg = ES_PRESETS[es.key];
    if (!cfg) return;

    const target = state.speed;                             // OBD / demo speed (km/h) — the only input

    // per-engine output trim + gentle low-speed idle lift (vol 0.7 calibration)
    if (esIn) {
      const trim = cfg.busTrim * (1 + cfg.idleLift * (1 - smooth(0, 18, target)));
      esIn.gain.setTargetAtTime(trim, ctx.currentTime, 0.12);
    }

    // speed slope over the last 0.3 s (robust to 40 ms demo steps & slow OBD PID updates)
    const tSec = nowMs / 1000;
    es.hist.push([tSec, target]);
    while (es.hist.length > 1 && tSec - es.hist[0][0] > 0.30) es.hist.shift();
    const span = Math.max(0.05, tSec - es.hist[0][0]);
    const dvRaw = (target - es.hist[0][1]) / span;          // km/h per second
    es.dvSm += (dvRaw - es.dvSm) * Math.min(1, dt / 0.18);

    // virtual automatic gearbox from speed, ±3 km/h hysteresis (re-evaluated every tick so a
    // sudden OBD speed jump lands directly in the right gear)
    let wantGear = es.gearCmd;
    while (wantGear < es.gearCount && target >= cfg.up[wantGear - 1]) wantGear++;
    while (wantGear > 1 && target < cfg.up[wantGear - 2] - ES_GEAR_HYST) wantGear--;
    es.gearCmd = wantGear;

    let st = sim.getState();
    if (!st.shifting && st.gear !== es.gearCmd) {
      try { sim.setGear(es.gearCmd); } catch (_) {}         // Engine_Sim's real cut→open→sync→engage→lash shift
    }

    st = sim.getState();
    const simKmh = st.speedKmh;
    const err = target - simKmh;
    const simSlope = (simKmh - es.prevSim) / dt;
    es.prevSim = simKmh;
    es.simSlopeSm += (simSlope - es.simSlopeSm) * Math.min(1, dt / 0.12);

    // virtual throttle = speed gradient + proportional/derivative speed servo
    const accel = es.dvSm > 1.5;
    const decel = es.dvSm < -1.0;
    let thr = 0, brk = 0;
    if (accel) {
      const base = lerp(cfg.accelLo, cfg.accelHi, clamp(es.dvSm / cfg.dvRef, 0, 1));
      thr = clamp(base + cfg.kp * err + cfg.kd * (es.dvSm - es.simSlopeSm) + cfg.ki * es.errI, 0, cfg.accelHi);
    } else if (!decel) {
      thr = clamp(cfg.cruiseBase + cfg.kp * err + cfg.kd * (es.dvSm - es.simSlopeSm) + cfg.ki * es.errI, 0, cfg.cruiseCap);
    }
    if (decel) {
      const aMax = (cfg.vehicle.brakeForce / cfg.vehicle.mass) + 0.3;
      const ff = clamp((-es.dvSm / 3.6) / aMax, 0, 1);
      brk = clamp(ff + cfg.kpBrk * (-err) + cfg.kd * (es.simSlopeSm - es.dvSm) * 0.02, 0, 1);
    } else if (err < -cfg.brakeErr) {
      brk = clamp(cfg.kpBrk * (-err - cfg.brakeErr), 0, 1);
    }
    if (target < 0.15 && simKmh < 0.8) { thr = 0; brk = 1; }  // held at rest in 1st → real combustion idle
    es.errI = clamp(es.errI + err * dt, -30, 30);

    es.thrSm += (thr - es.thrSm) * Math.min(1, dt / cfg.thrTau);
    es.brkSm += (brk - es.brkSm) * Math.min(1, dt / 0.06);

    try {
      sim.setThrottle(es.thrSm);
      sim.setBrake(es.brkSm);
      sim.update(dt);
    } catch (e) {
      es.error = String((e && e.message) || e);
      es.blocked = true;
      console.warn('[OBD2] Engine_Sim update failed — stopping V8/V-Twin engine sim', e);
      deactivateEngineSim();
      return;
    }

    st = sim.getState();
    es.rpm = st.rpm; es.simSpeed = st.speedKmh; es.gear = st.gear;
    es.throttle = es.thrSm; es.brake = es.brkSm;
    es.phase = st.shiftPhase || ''; es.shifting = !!st.shifting;
    es.load = st.load; es.overrun = st.overrun;
    es.worklet = !!sim.combustion;
    es.coasting = decel && es.thrSm < 0.05;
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

    // v2.14.0: Engine_Sim (04 Muscle V8 / 05 Harley V-Twin) feeds the same master + limiter bus
    // directly (its tone stack + 36 Hz infra guard already shape the low end; bypass our 72 Hz HPF).
    // esIn = per-engine trim/idle lift · esBus = on/off mute gate.
    esBus = ctx.createGain();
    esBus.gain.value = 0;
    esBus.connect(master);
    esIn = ctx.createGain();
    esIn.gain.value = 1;
    esIn.connect(esBus);

    buildAvas();
    buildBloom();
    buildIconic();
    kickAudio();
  }

  /* Scaled speed envelope: full curve compressed into 0–60 (City) or stretched across 0–100 (Highway) */
  function speedEnvelope(spd, fadeSpeed) {
    if (spd < 2) return 0;
    const fs = fadeSpeed || state.fadeSpeed;
    const norm = clamp(spd / fs, 0, 1);
    const up = smooth(0.02, 0.18, norm);
    const downStart = fs === 60 ? 0.63 : 0.72;
    const down = 1 - smooth(downStart, 1.0, norm);
    return up * down;
  }

  function apply(force) {
    if (!ctx) return;
    const now = ctx.currentTime;
    if (!force && now - lastApplyT < 0.025) return;
    lastApplyT = now;

    const spd = state.speed;
    // v2.13.1: the shared demo always plays the full 0→60→100→0 curve at 100 km/h scaling,
    // whatever the City (60) / Highway (100) fadeSpeed chip is set to. The pref itself is not changed.
    const fadeSpeed = demoTimer !== null ? 100 : state.fadeSpeed;
    const spdNorm = clamp(spd / fadeSpeed, 0, 1);
    const env = speedEnvelope(spd, fadeSpeed);
    const icP = iconicParamsAt(spdNorm);
    const icEnv = spd < 2 ? 0 : iconicEnvelopeAt(spdNorm, icP.smoothStart);

    const active = state.power || demoTimer !== null;

    // v2.14.0: start / stop / swap the Engine_Sim engine with the active state & preset
    syncEngineSim(active);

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

  /* Demo — v2.13.1 one shared 22.0 s timeline for all 5 presets (no per-preset branches):
   *   0.0– 2.0 s  저속          0 → 18 km/h   (smoothstep 출발)
   *   2.0– 5.5 s  가속         18 → 60 km/h
   *   5.5–12.5 s  항속         60 km/h 정속 7.0 s (발끝 흔들림 없는 깔끔한 유지; ±7 안)
   *                              → Bloom Chords cruise(4.5 s hold) enters during the hold,
   *                                Muscle V8 coast(2.0 s hold) enters during the hold
   *  12.5–16.5 s  재가속       60 → 100 km/h (anchor +8 km/h → cruise / coast released)
   *  16.5–22.0 s  천천히 정차  100 → 0 km/h   (5.5 s 완만한 감속)
   */
  const DEMO_DURATION = 22.0;
  const DEMO_SEGMENTS = [
    { until: 2.0,  from: 0,   to: 18 },
    { until: 5.5,  from: 18,  to: 60 },
    { until: 12.5, from: 60,  to: 60 },
    { until: 16.5, from: 60,  to: 100 },
    { until: DEMO_DURATION, from: 100, to: 0 }
  ];
  function demoCurveSpeed(t) {
    let prev = 0;
    for (let i = 0; i < DEMO_SEGMENTS.length; i++) {
      const seg = DEMO_SEGMENTS[i];
      if (t < seg.until) {
        if (seg.from === seg.to) return seg.from;              // clean 60 km/h hold
        return seg.from + (seg.to - seg.from) * smooth(prev, seg.until, t);
      }
      prev = seg.until;
    }
    return 0;
  }

  function runDemo(onDone) {
    ensureAudio();
    stopDemo();
    demoStart = performance.now();

    demoTimer = setInterval(() => {
      const t = (performance.now() - demoStart) / 1000;
      if (t >= DEMO_DURATION) {
        stopDemo();
        state.speed = 0;
        apply(true);
        if (typeof onDone === 'function') onDone();
        return;
      }
      state.speed = demoCurveSpeed(t);
      apply(true);
    }, 40);
  }

  function getState() {
    const esOn = !!(es.active && es.ready && es.sim);
    return {
      power: state.power,
      preset: state.preset,
      volume: state.volume,
      fadeSpeed: state.fadeSpeed,
      speed: Math.round(state.speed),
      rpm: Math.round(esOn ? es.rpm : state.rpm),
      cruise: bloomLive.cruise,
      chord: bloomLive.chord,
      v8Coast: esOn ? es.coasting : false,
      // v2.14.0 Engine_Sim virtual drivetrain telemetry (diagnostics / verification)
      gear: esOn ? es.gear : 0,
      gearCount: esOn ? es.gearCount : 0,
      esActive: !!es.active,
      esReady: !!es.ready,
      esEngine: esOn ? es.key : null,
      esRpm: esOn ? Math.round(es.rpm) : 0,
      esSimSpeed: esOn ? Math.round(es.simSpeed * 10) / 10 : 0,
      esThrottle: esOn ? Math.round(es.throttle * 1000) / 1000 : 0,
      esBrake: esOn ? Math.round(es.brake * 100) / 100 : 0,
      esLoad: esOn ? Math.round(es.load * 100) / 100 : 0,
      esOverrun: esOn ? Math.round(es.overrun * 100) / 100 : 0,
      esPhase: esOn ? es.phase : '',
      esShifting: esOn ? es.shifting : false,
      esCoasting: esOn ? es.coasting : false,
      esWorklet: esOn ? es.worklet : false,
      esError: es.error || null
    };
  }

  function onChange(fn) {
    if (typeof fn === 'function') listeners.add(fn);
    return () => listeners.delete(fn);
  }

  global.addEventListener('pagehide', () => {
    stopDemo();
    deactivateEngineSim();
    suspendAudio();
  });

  /* If the OS/browser suspended the context while the tab was hidden, quietly resume on return
   * (only while powered; a real user gesture usually accompanies this and satisfies autoplay).
   */
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.power) { tryResume(); es.lastMs = performance.now(); }
    });
  }

  global.VirtualDriveSound = {
    getState, onChange,
    setPower, togglePower,
    setPreset, setVolume, setFadeSpeed,
    setSpeed, setTelemetry,
    runDemo, stopDemo,
    DEMO_DURATION
  };

  // Warm the vendored Engine_Sim ES module in the background (fetch only — audio starts on demand).
  if (typeof document !== 'undefined') { try { loadEngineSim(); } catch (_) {} }
})(window);
