/* OBD2 Virtual Drive Sound Engine — v2.18.0 (02 Deep Horizon: two-voice thin '삑' idle, upward whisper→Dm9 bloom, quieter idle)
 * Pure Web Audio API · 72Hz master sub-cut HPF (keeps warm Taycan bodySub for 01 & 03; Deep Horizon has its own 62 Hz)
 * 01 Electric Glide: original NOCAN Taycan 58Hz Shepard Tone + bodySub/5th + inverse wobble
 * 02 Deep Horizon (preset 'future', v2.16.0): THX Deep Note-inspired real-time choir bloom (ported from scratch/thx-choir/gen.py)
 *    6 voices × dual detune (12 oscillators, choir harmonics 1..7), individual 3.8–5.2 Hz ±5.5c vibrato, and a
 *    THX micro-detune spread that converges with speed (±16c → ±2.4c at 70+ km/h). Root actually moves through
 *    a 5-zone speed chord progression (whisper D3 → Dm9 → B♭maj9 → C6/9 → grand D major 3.5-oct bloom); v0 sub
 *    stays silent at 0–14 km/h and awakens 14→59 km/h; at idle (v2.18.0) only the top two voices A4 + D5
 *    sound as a thin '삑', the other four open 15–30 km/h into the '웅' bloom, and the top 3 peel ×0.22 while coasting. Real-time Ooh ↔ Aah formant crossfade per channel,
 *    cathedral stereo tail (4 cross-fed taps), own 62 Hz HPF. Coasting: steady ±7 km/h / 2.2 s hold or gentle
 *    deceleration 0.8–8 km/h/s → chord target frozen to the anchor; exits on anchor +8 / −10 km/h.
 *    v2.16.0: idle/low-speed trim −7 dB at 0–15 km/h, smoothly gone by 28 km/h (acceleration/cruise/high-speed
 *    levels unchanged); while coasting a 4-step upward-only cruise ladder (5 s per step, base → +9th/6th →
 *    +maj7, every voice rises or holds) resets with a soft gain fade/crossfade — no falling portamento.
 * 03 BMW i7 Iconic: 100% pure Web Audio speed-linked synth (Sub + Dm9/Fmaj7 pad + rising streaks)
 *    4 user-tuned marks linearly interpolated over normalized speed (0.10 / 0.50 / 0.85 / 1.00)
 *    → 1600Hz LP → soft tanh waveshaper → out (no recording file)
 * 04 Muscle V8 · 05 Harley V-Twin (v2.14.0): real physical engine core vendored from
 *    YigitSalihEmecen/Engine_Sim (MIT — vendor/engine-sim/THIRD_PARTY_NOTICE.md): AudioWorklet
 *    event-driven combustion source + exhaust waveguides + driveline/clutch + shift state machine.
 *    Driven purely by OBD/demo speed (km/h) through a virtual drivetrain adapter below:
 *      04 Muscle V8   (EngineSim v8cross + muscle chassis, 6-speed): 17 / 36 / 52 / 68 / 85 km/h (6th from 85)
 *      05 Harley V-Twin (EngineSim vtwin + light cruiser chassis, 5-speed): 20 / 38 / 56 / 74 km/h (5th from 74)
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
 * v2.15.0: 02 Bloom Chords renamed Deep Horizon & rebuilt as a THX Deep Note-inspired choir bloom (12-oscillator choir, moving
 *          5-zone chord progression, speed-converging micro-detune, Ooh↔Aah formant crossfade, cathedral
 *          tail, coasting peel-back). Legacy counter-pitch sub (55/82.4 Hz) and air shimmer removed.
 *          Presets 01, 03, 04, 05, the unified 22 s demo and warning/DTC logic are untouched.
 * v2.16.0: driver feedback after the first real-car listen (2026-12-29):
 *          - 04 Muscle V8 / 05 Harley V-Twin shift boundaries tightened, gearRatios unchanged — V8
 *            [17, 36, 52, 68, 85] (6th at 85 km/h; 1st boundary adjusted 20→17 after the measured 1→2
 *            upshift still landed at ~3,870 rpm), V-Twin [20, 38, 56, 74] (5th at 74 km/h); measured
 *            upshift rpm drops from ~4,000 to ~2,800–3,400.
 *          - 02 Deep Horizon idle noise ("윙" at 0 km/h) trimmed ~7 dB at 0–15 km/h only (BLOOM_IDLE_TRIM);
 *            acceleration / coast / high-speed levels stay as measured in v2.15.0.
 *          - 02 Deep Horizon coasting variation restored inside the THX choir: per-zone 4-step upward-only
 *            cruise ladder every 5 s (BLOOM_CRUISE_LADDER), loop reset as a slow gain fade/crossfade.
 *          Presets 01, 03, legacy Bloom code removal and the unified 22 s demo are untouched.
 * v2.17.0: driver feedback (2026-12-29, in-car via phone Bluetooth): presets 04 Muscle V8 and 05 Harley V-Twin
 *          crackled heavily ("3.5파이 단자를 껐다 뺐다 할 때 지지직거리는 느낌"), 01–03 were clean.
 *          - AudioContext latencyHint 'interactive' → 'playback' (a much larger buffer on Android Chrome).
 *          - 01/02/03 synths are now built on demand for the selected preset and released (gate fade → osc.stop +
 *            disconnect) when another preset is chosen; previously all three ran under a bus gain of 0 (~80 extra
 *            oscillators) on top of Engine_Sim. AudioContext is still never suspended while powered (v2.12.1).
 *          - apply() only updates the selected preset's AudioParams and only when the target actually changed
 *            (epsilon dedupe), instead of rebuilding ~130 setTargetAtTime calls up to 40×/s from duplicate ticks.
 *          - combustion-worklet.js skips the Gaussian onset exp once ts > 7 τ (identical to double precision).
 *          Sound design, levels, shift boundaries, demo curve and UI are unchanged.
 * v2.18.0: driver feedback (2026-12-29 afternoon, in-car, 02 Deep Horizon): "아이들링 상태에서의 음이 시작 단계인
 *          10·20 km/h 때보다 높아. 그래서 이상해." · "조금 더 조용하게." · "몇 개를 더 빼 줘. 한 2개 정도로 소리가
 *          약간 적게 해서 삑 소리가 나는 게 훨씬 나을 것 같아. 약간 조용하게 삑 소리가 나다가 그다음에 웅 하고
 *          나가는 게 훨씬 더 나아."
 *          - whisper re-voiced from A3 [57,57,64,69,71,76] to a D-rooted open fifth [50,50,57,62,69,74]
 *            (D3 D3 A3 D4 A4 D5): every voice is equal to or below the next Dm9 [50,57,62,65,69,74], so the
 *            12→18 km/h glide only rises or holds (v1 +7, v2 +5, v3 +3; v0/v4/v5 hold) — no falling notes on
 *            departure. Dm9, B♭maj9, C6/9 and the 78+ km/h D major bloom are unchanged.
 *          - idle (0–15 km/h) keeps only the two brightest voices the Dm9 ceiling allows, v4 A4 + v5 D5
 *            (4 oscillators instead of 12): a thin pure '삑' with no bass. v1–v3 are gated to 0 below 15 km/h and
 *            open in sequence over 15–30 km/h (BLOOM_IDLE_OPEN), so the low body arrives as the '웅' swell; from
 *            30 km/h up the envelopes are identical to v2.17.0 (acceleration/coast/high-speed levels unchanged).
 *          - cruise variation rebalanced: while coasting the top 3 voices peel ×0.22 so the v4/v5-only ladder was
 *            nearly inaudible ("코스팅할 때 거의 계속 같은 음이 계속되게 나온다", "지루하다. 뭐가 변하지?"). The ladder
 *            now lifts the two loud mid voices v1 + v2 (×0.70 during coast) in a quartal climb +2 / +5 / +7
 *            semitones (each step +2, +3, +2; ≥0, non-decreasing, 5 s per step, top ×0.12 dip unchanged). Whisper
 *            zone keeps its offsets on v4/v5 (the only voices the idle gates leave) and the coast peel fades out
 *            below 30 km/h (smooth(15,30,spd)) so the creep-speed coast stays audible; ≥30 km/h coast peel and
 *            non-coasting voice/level are unchanged from v2.17.0.
 *          - driving-feel response (driver, same call): accelerator (speed↑ + load↑ + rpm↑) lifts the choir +2.5 dB
 *            with a +20 cent bend and an Aah-opening formant; lifting/braking (speed↓ + load↓ + rpm↓) drops it
 *            −2.5 dB with a −60 cent '피…' downward glide and Ooh closing (held back ≤ 20 % when speed is not also
 *            falling — downhill). Short-window Δv/Δt + Δrpm/Δt/Δload/Δt/Δboost/Δt from setTelemetry (load/boost are
 *            now stored in state); the sound demo has no telemetry and falls back to speed slope only. Attack
 *            0.12 s / release 0.90 s (accel) and 0.18 s / 0.70 s (decel). Separate from the upward-only cruise
 *            ladder; steady cruise = zero response. 01/03–05 and the v2.17.0 buffer lifecycle are untouched.
 *          - with only two voices left the idle dropped to ≈ −46.4…−47.7 dBFS RMS at vol 0.7; the idle trim was
 *            raised 7.0 → 8.0 dB (still gone by 28 km/h — ≥30 km/h unchanged) so the standstill idle sits at
 *            ≈ −47.5…−48.7 dBFS. UI, demo curve, presets 01/03–05 and the v2.17.0 audio buffer lifecycle are
 *            untouched.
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
  // Fixed output gain after the waveshaper: keeps iconic about as loud as Electric Glide (0.34) / Deep Horizon (v2.15.0)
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

  /* 02 Deep Horizon — THX Deep Note-inspired real-time choir bloom (v2.15.0, ported from
   * scratch/thx-choir/gen.py): 6 voices × dual detune (12 oscillators), choir PeriodicWave harmonics
   * [1.0, 0.52, 0.34, 0.22, 0.14, 0.09, 0.06] × 0.55 (disableNormalization) + per-oscillator slow vibrato
   * (3.8–5.2 Hz ±5.5 cents) + slow drift whose spread converges with speed (±16 cents loose whisper at
   * 0 km/h → ±2.4 cents locked choir at 70+ km/h).
   * Speed-driven 5-zone chord progression (root actually moves via cosine-eased MIDI glide + portamento):
   *   whisper 0–15  [50,50,57,62,69,74]  D3 D3 A3 D4 A4 D5   (v2.18.0: D-rooted open fifth ≤ Dm9, audible pair v4+v5)
   *   dm9    15–38  [50,57,62,65,69,74]  D3 A3 D4 F4 A4 D5   (whisper→Dm9 glide: v1 +7, v2 +5, v3 +3, v0/v4/v5 hold)
   *   bbmaj9 38–60  [46,53,58,62,69,74]  Bb2 F3 Bb3 D4 A4 D5
   *   c69    60–78  [48,55,60,64,67,74]  C3 G3 C4 E4 G4 D5   (coasting: upper 3 voices ×0.22 ≈ −13 dB peel)
   *   dmajor 78+    [38,50,57,62,66,74]  D2 D3 A3 D4 F#4 D5  (3.5-octave D major THX bloom)
   * Per-voice speed opening (gen.py voice_env + v2.18.0 idle gates): at idle only v4 (A4, 0.30) and v5 (D5, 0.22)
   * sound — the thin '삑' pair. v0 sub awakes 14–59 km/h; v1 baritone, v2 tenor and v3 alto are gated to 0 below
   * 15 km/h and open in sequence over 15–30 km/h (BLOOM_IDLE_OPEN); from 30 km/h up the envelopes are exactly the
   * v2.17.0 curves (v2 0.16→40 · v3 0.28→55 · v4 0.30→65 · v5 0.22→75). While coasting the top 3 peel ×0.22
   * (top_peel = 1 − 0.78×coast) and the lower 3 ×0.70 (mid_peel = 1 − 0.30×coast).
   * Real-time formant crossfade per channel: Ooh (LPF 560·0.90 + BP 900 Q3.5·0.32) ↔ Aah (LPF 880·0.72
   * + BP 1050 Q2.2·0.62 + BP 2200 Q3.5·0.25), openAmt = clamp(0.12 + 0.88·clamp(spd/90)·(1 − 0.65·coast)).
   * → dry ×0.76 + cathedral stereo tail ×0.40 (4 parallel cross-fed delay taps L/R) → 4th-order 62 Hz HPF
   *   (own HPF → master, bypassing the global 72 Hz HPF so the D2 73.4 Hz bloom stays intact).
   * Coasting detection: steady hold within ±7 km/h for 2.2 s (demo enters at ~6.8 s inside the 60 km/h
   * hold) OR gentle deceleration 0.8–8 km/h/s for 1.0 s above 20 km/h; smoothed like gen.py (τ 0.85 s
   * rise / 0.42 s fall); exits on anchor +8 / −10 km/h, hard braking or below 10 km/h.
   * v2.16.0: idle/low-speed trim −7 dB (0–15 km/h, gone by 28 km/h) + coasting 4-step upward-only cruise
   * ladder (BLOOM_CRUISE_LADDER, 5 s per step, soft-fade loop reset).
   */
  const BLOOM_VOICE_PANS = [-0.15, -0.50, 0.45, -0.70, 0.72, 0.20];
  const BLOOM_BASE_GAINS = [0.24, 0.22, 0.17, 0.14, 0.12, 0.09];
  const BLOOM_DRIFT_PAN = 0.12;                    // each detune copy shifts ±0.12 from the voice pan
  const BLOOM_WAVE_HARM = [1.0, 0.52, 0.34, 0.22, 0.14, 0.09, 0.06];
  const BLOOM_WAVE_SCALE = 0.55;
  const BLOOM_VIB_CENTS = 5.5;
  const BLOOM_VIB_RATE = [3.8, 5.2];               // Hz per oscillator
  const BLOOM_DRIFT_BASE_CENTS = 2.6;
  const BLOOM_DRIFT_LFO_HZ = 0.23;
  const BLOOM_SPREAD_CENTS = 16.0;                 // ±16c loose whisper at 0 km/h
  const BLOOM_SPREAD_LOCK = 0.85;                  // → ±2.4c locked choir at 70+ km/h
  const BLOOM_SPREAD_REF = 70;
  /* v2.18.0 Deep Horizon idle: the driver heard the idle whisper sitting higher than the 10–20 km/h sound
   * ("아이들링 상태에서의 음이 시작 단계인 10·20 km/h 때보다 높아") and heard the notes fall on departure.
   * whisper is now a D-rooted open fifth [50,50,57,62,69,74] where every voice is ≤ the Dm9 voice above it,
   * and only the top two voices v4 A4 + v5 D5 sound at idle. v1–v3 open in sequence over BLOOM_IDLE_OPEN so
   * the low body swells in after the thin '삑'; at 30 km/h and above the envelopes equal v2.17.0.
   */
  const BLOOM_IDLE_OPEN = [                        // v2.18.0 idle gate [from, to] km/h for v1..v3 (v0 = bBass 14→59)
    null,
    [15, 26],                                      // v1 baritone  (0.04 + 0.96·bBass) × gate
    [16.5, 28],                                    // v2 tenor     (0.16 + 0.84·spd/40) × gate
    [18, 30]                                       // v3 alto      (0.28 + 0.72·spd/55) × gate
  ];
  const BLOOM_CHORD_KEYS = [                       // [speed km/h, 6 MIDI voices] — cosine-eased MIDI glide
    [0,   [50, 50, 57, 62, 69, 74]],               // whisper  (0–15) v2.18.0 D-rooted open fifth
    [12,  [50, 50, 57, 62, 69, 74]],
    [18,  [50, 57, 62, 65, 69, 74]],               // Dm9      (15–38)
    [33,  [50, 57, 62, 65, 69, 74]],
    [39,  [46, 53, 58, 62, 69, 74]],               // Bbmaj9   (38–60)
    [54,  [46, 53, 58, 62, 69, 74]],
    [60,  [48, 55, 60, 64, 67, 74]],               // C6/9     (60–78)
    [78,  [48, 55, 60, 64, 67, 74]],
    [86,  [38, 50, 57, 62, 66, 74]],               // D major  (78+)
    [110, [38, 50, 57, 62, 66, 74]]
  ];
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  function bloomMidiAt(spd) {
    const K = BLOOM_CHORD_KEYS;
    if (spd <= K[0][0]) return K[0][1];
    const end = K[K.length - 1];
    if (spd >= end[0]) return end[1];
    for (let i = 0; i < K.length - 1; i++) {
      const a = K[i], b = K[i + 1];
      if (spd >= a[0] && spd <= b[0]) {
        const u = (spd - a[0]) / (b[0] - a[0]);
        const e = 0.5 - 0.5 * Math.cos(Math.PI * u);
        return [0, 1, 2, 3, 4, 5].map(v => a[1][v] * (1 - e) + b[1][v] * e);
      }
    }
    return end[1];
  }
  function bloomZoneName(spd) {
    if (spd < 15) return 'whisper';
    if (spd < 36) return 'dm9';
    if (spd < 57) return 'bbmaj9';
    if (spd < 82) return 'c69';
    return 'dmajor';
  }
  const BLOOM_FORMANT = {
    oohLpf: 560, oohLpfGain: 0.90, oohBp: 900, oohBpQ: 3.5, oohBpGain: 0.32,
    aahLpf: 880, aahLpfGain: 0.72,
    aahBp1: 1050, aahBp1Q: 2.2, aahBp1Gain: 0.62,
    aahBp2: 2200, aahBp2Q: 3.5, aahBp2Gain: 0.25,
    openFloor: 0.12, openSpan: 0.88, openSpdRef: 90, openCoastCut: 0.65, openTau: 0.2
  };
  const BLOOM_TAIL = [                             // cathedral stereo tail: 4 cross-fed taps per side [sec, gain]
    [[0.089, 0.28], [0.173, 0.22], [0.291, 0.16], [0.431, 0.11]],   // wet_L ← R
    [[0.107, 0.28], [0.197, 0.22], [0.317, 0.16], [0.467, 0.11]]    // wet_R ← L
  ];
  const BLOOM_MIX = { dry: 0.76, wet: 0.40, hp: 62 };
  const BLOOM_GLIDE = 0.25;      // portamento time constant (s) for chord glide + voice envelope
  const BLOOM_CRUISE = {
    band: 7, hold: 2.2, up: 8, down: 10,          // steady hold → coast; exit on anchor +8 / −10 km/h
    decelMin: 0.8, decelMax: 8.0, decelHold: 1.0, decelWindow: 0.55,   // gentle deceleration (km/h per s)
    coastUpTau: 0.85, coastDownTau: 0.42,         // gen.py exp_smooth rise / fall time constants
    peelTop: 0.78, peelMid: 0.30,                 // top_peel = 1 − 0.78×coast (×0.22 ≈ −13.1 dB), mid_peel = 1 − 0.30×coast
    step: 5.0,                                    // v2.16.0 cruise ladder: seconds per upward step
    resetDip: 0.12, resetFade: 0.6, resetHold: 1.0, resetBack: 3.0   // loop reset: fade to ×0.12 (−18.4 dB), re-voice under the dip, swell back
  };
  /* v2.16.0 Deep Horizon cruise variation (restored v2.12.1 rule inside the THX choir): the user's rule is
   * "항속 때 주는 변주가 음이 떨어지는 음이면 속도가 떨어지는 느낌이 난다. 떨어지지 않는 음으로 계속
   * 변화를 주고 싶다." Each zone has 4 steps of SEMITONE OFFSETS added to the frozen anchor chord; every
   * offset is ≥ 0 and non-decreasing per voice, so no voice ever glides down. Step 0 = base chord, then
   * upper tensions open, 5 s per step. At the top the loop resets with the soft gain fade/crossfade above
   * (pitch re-tunes under −18 dB, never a falling glide). Works for every zone (any coasting speed uses the
   * zone chord at its anchor).
   * v2.18.0: while coasting the top 3 voices (v3–v5) peel ×0.22 (−13.1 dB), so the old v4/v5-only offsets were
   * nearly inaudible — the driver heard "코스팅할 때 거의 계속 같은 음이 계속되게 나온다 … 지루하다. 뭐가 변하지?".
   * The ladder now rides the two loudest mid voices that stay at ×0.70 during coast, v1 (baritone) + v2 (tenor):
   * a parallel-fourth quartal climb lifting both voices +2, +3, +2 semitones per step (cumulative +2 / +5 / +7
   * = a perfect fifth), every offset ≥ 0 and per-voice non-decreasing:
   *   dm9     [50,57,62,65,69,74] → v1,v2 +2 (B3 E4) → +5 (D4 G4) → +7 (E4 A4)
   *   bbmaj9  [46,53,58,62,69,74] → +2 (G3 C4) → +5 (Bb3 Eb4) → +7 (C4 F4)
   *   c69     [48,55,60,64,67,74] → +2 (A3 D4) → +5 (C4 F4) → +7 (D4 G4)
   *   dmajor  [38,50,57,62,66,74] → +2 (E3 B3) → +5 (G3 D4) → +7 (A3 E4)
   * whisper (0–15 km/h) sounds only v4+v5 because of the v2.18.0 idle gates, so its ladder keeps the offsets on
   * those two voices (v5 +2 → v4/v5 +2 → v4/v5 +5); the coast peel itself fades out below 30 km/h
   * (bPeelAmt = smooth(15, 30, spd)) so the creep-speed coast keeps the thin pair audible under the variation.
   */
  const BLOOM_CRUISE_LADDER = {
    whisper: [[0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 2], [0, 0, 0, 0, 2, 2], [0, 0, 0, 0, 5, 5]],
    dm9:     [[0, 0, 0, 0, 0, 0], [0, 2, 2, 0, 0, 0], [0, 5, 5, 0, 0, 0], [0, 7, 7, 0, 0, 0]],
    bbmaj9:  [[0, 0, 0, 0, 0, 0], [0, 2, 2, 0, 0, 0], [0, 5, 5, 0, 0, 0], [0, 7, 7, 0, 0, 0]],
    c69:     [[0, 0, 0, 0, 0, 0], [0, 2, 2, 0, 0, 0], [0, 5, 5, 0, 0, 0], [0, 7, 7, 0, 0, 0]],
    dmajor:  [[0, 0, 0, 0, 0, 0], [0, 2, 2, 0, 0, 0], [0, 5, 5, 0, 0, 0], [0, 7, 7, 0, 0, 0]]
  };
  const BLOOM_CRUISE_LADDER_TOP = 3;               // last ladder index (4 steps: 0..3)
  // Output calibration (measured in Chromium at vol 0.7 → master ×0.392): the choir's native level spans
  // ~17 dB from the thin idle whisper to the high-speed warp, so a +4.2 dB master trim is combined with a
  // low-speed make-up lift (+8.3 dB at 0 km/h, gone above 55 km/h). In v2.15.0 that put the idle whisper at
  // −32 ~ −36 dBFS while acceleration / high-speed warp / C6/9 coast landed in −24 ~ −29 dBFS. v2.16.0 adds
  // the −7 dB idle trim below → idle lands around −41 dBFS; acceleration/coast/high-speed are unchanged.
  const BLOOM_OUT = 1.62;             // +4.2 dB master trim
  const BLOOM_LOW_LIFT_DB = 8.3;       // low-speed make-up (dB)
  const BLOOM_LOW_LIFT_REF = 55;       // km/h — make-up fades to 0 here
  // v2.16.0: driver feedback from the first real-car listen — "출발 전에 시동 켜고 눌렀을 때 출발하지 않은
  // 아이들링 상태에서 소리가 조금 커. 윙 하는 소리가 굉장히 크고." The v2.15.0 low-speed make-up lifted
  // 0 km/h by +8.3 dB, so the idle whisper landed around −34 dBFS. A −7.0 dB idle/low-speed trim is now
  // applied on top, full strength at 0–15 km/h and smoothly gone by 28 km/h, so acceleration / coast /
  // high-speed levels are exactly as calibrated in v2.15.0. Idle stays audible (≈ −41 dBFS RMS at vol 0.7,
  // about half the previous amplitude), never muted.
  // v2.18.0: the 2-voice idle starts from the same −7 dB trim; with four voices gated out it landed at
  // ≈ −46.4…−47.7 dBFS (beating swing), so the trim was raised to 8.0 dB to centre the standstill idle at
  // ≈ −47.5…−48.7 dBFS at vol 0.7 (driver: "조금 더 조용하게"). Still gone by 28 km/h — ≥30 km/h unchanged.
  const BLOOM_IDLE_TRIM_DB = 8.0;      // idle/low-speed trim (dB, negative gain)
  const BLOOM_IDLE_TRIM_FULL = 15;     // km/h — full trim up to here
  const BLOOM_IDLE_TRIM_END = 28;      // km/h — trim fully gone from here
  /* v2.18.0 Deep Horizon drive-feel response (driver 2026-12-29: "엑셀을 밟았을 때 볼륨이 살짝 커지면 내가
   * 가속이 되고 있구나를 음 높이와 함께 … 급격한 속도 상승 구간과 속도 하락 구간에 적용" · "바를 띄웠을 때
   * 로드도 내려갈 것이며 RPM도 내려갈 거잖아. 그리고 속도도 같이 내려가면 … 피음하고 내려가는 느낌" ·
   * "올라갈 때는 속도가 증가할 때는.") — a short-term, symmetric driving response layered on the choir,
   * separate from the upward-only cruise ladder (which still never descends):
   *   accelerate (speed↑ + load↑ + rpm↑): out gain +2.5 dB, detune bend +20 cents, formant opens +0.10 (Aah)
   *   lift/brake  (speed↓ + load↓ + rpm↓): out gain −2.5 dB, detune bend −60 cents ('피…' downward glide),
   *               formant closes −0.18 (Ooh); held to ≤ 20 % when speed is not also falling (downhill).
   * Fast attack / slow release (A τ0.12 s · release τ0.90 s / D τ0.18 s · release τ0.70 s). Inputs are
   * short-window slopes of speed/rpm (0.35 s) and load/boost (0.80 s) from setTelemetry(rpm, load, boost,
   * speed) while the OBD feed is fresh; the sound demo (demoTimer) gets no telemetry and falls back to the
   * speed slope alone. Steady cruise → 0 response (no extra automation; ladder variation unchanged).
   */
  const BLOOM_DRIVE = {
    accelDb: 2.5, decelDb: 2.5,          // output gain response (dB) — symmetric accel / decel strength
    accelBend: 20, decelBend: 60,        // detune bend (cents) added to all 12 oscillators
    accelOpen: 0.10, decelOpen: 0.18,    // formant open shift (Aah ↔ Ooh)
    accelOn: 2.0, accelFull: 10,         // km/h/s speed-slope ramp (acceleration)
    decelOn: 0.8, decelFull: 8,          // km/h/s speed-slope ramp (deceleration)
    loadFull: 40, rpmFull: 900,          // %/s and rpm/s slope ramp (boost uses 0.5 bar/s in code)
    attA: 0.12, relA: 0.90, attD: 0.18, relD: 0.70,   // attack / release time constants (s)
    telStale: 1.5                        // s — OBD telemetry considered fresh for this long
  };

  // Live coasting state machine + telemetry for Deep Horizon (02)
  const bloomLive = {
    coast: false, coastMode: '', stableRef: 0, stableSince: null, anchor: 0,
    decelSince: null, hist: [], coastSm: 0, lastT: 0,
    chord: 'whisper', midis: [50, 50, 57, 62, 69, 74], open: 0.12, spread: BLOOM_SPREAD_CENTS,
    env: [0, 0, 0, 0, 0, 0],
    ladder: 0, ladderAt: 0, resetAt: 0, ladderGain: 1,    // v2.16.0 cruise ladder state
    accelSm: 0, decelSm: 0, bend: 0, driveDb: 0, driveSrc: '', obdHist: []   // v2.18.0 drive-feel response state
  };

  /* ══ 04 Muscle V8 · 05 Harley V-Twin — Engine_Sim virtual drivetrain adapter (v2.14.0) ══════════
   * Engine_Sim (vendored, MIT) runs the real engine/driveline physics; OBD2 only knows speed (km/h),
   * so this adapter turns that single input into gear changes + pedal inputs:
   *
   *   • Virtual automatic gearbox — shifts on the speed itself, ±3 km/h hysteresis (no hunting):
   *       04 Muscle V8   (6-speed, v8cross · muscle chassis): 0–17 / 17–36 / 36–52 / 52–68 / 68–85 / 85+
   *       05 Harley V-Twin (5-speed cruiser, vtwin · light cruiser chassis): 0–20 / 20–38 / 38–56 / 56–74 / 74+
   *     v2.16.0: boundaries pulled in (gearRatios untouched) so shifts come earlier and more often, with
   *     upshift rpm ~2,500–3,400 (around 3,000 instead of the previous ~3,800–4,200); 6th (V8) / 5th (V-Twin)
   *     arrives around 74–85 km/h so 100 km/h cruises in top gear. The Engine_Sim shift cut → clutch open →
   *     sync → engage then drops revs and climbs again.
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
      up: [17, 36, 52, 68, 85],                            // v2.16.0: 0–17 / 17–36 / 36–52 / 52–68 / 68–85 / 85+ (1st 20→17: measured 1→2 upshift was ~3,870 rpm, 17 lands ~3,300)
      gearRatios: [6.245, 3.123, 2.124, 1.565, 1.239, 1.009],   // boundary rpm ≈ 2,858 / 3,025 / 2,971 / 2,863 / 2,833 (6th 100 km/h ≈ 2,715)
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
      up: [20, 38, 56, 74],                                // v2.16.0: 0–20 / 20–38 / 38–56 / 56–74 / 74+
      gearRatios: [4.304, 2.582, 1.845, 1.359, 1.076],      // boundary rpm ≈ 2,532 / 2,886 / 3,039 / 2,958 (5th 100 km/h ≈ 3,165)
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
    load: 0, overrun: 0, phase: '', shifting: false, worklet: false, coasting: false, lastTrim: null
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
    rpm: 800,
    // v2.18.0: OBD engine load (%), boost (bar) and the timestamp of the last setTelemetry() — used by the
    // 02 Deep Horizon drive-feel response (was discarded before: only speed and rpm were kept).
    load: null,
    boost: null,
    telAt: 0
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
    const oscs = [];                                   // v2.17.0: every oscillator, for stop() on release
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
      osc.connect(g); g.connect(lp); osc.start(); oscs.push(osc);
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
    bodyOsc.start(); bodySub.start(); oscs.push(bodyOsc, bodySub);

    // Inverse wobble shimmer (fixed 1.9Hz, depth scales to 0 at higher speed!)
    const shimmerNode = ctx.createGain(); shimmerNode.gain.value = 1.0;
    out.disconnect();
    out.connect(shimmerNode);
    shimmerNode.connect(bus);
    const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 1.9;
    const lfoDepth = ctx.createGain(); lfoDepth.gain.value = 0;
    lfo.connect(lfoDepth); lfoDepth.connect(shimmerNode.gain);
    lfo.start(); oscs.push(lfo);

    avas = { bus, out, lp, layers, bodyOsc, bodySub, bodyLP, bodyGain, lfoDepth, oscs, cache: new Map(), on: false };
  }

  /* 02 Deep Horizon — THX-inspired real-time choir bloom engine (v2.15.0, see constants above) */
  function buildBloom() {
    // v2.17.0: a freshly built choir starts from a clean coast/ladder state (the state machine only runs
    // while this preset is selected, so a previous session's anchor/coast must not leak in).
    bloomLive.coast = false; bloomLive.coastMode = ''; bloomLive.stableRef = 0; bloomLive.stableSince = null;
    bloomLive.anchor = 0; bloomLive.decelSince = null; bloomLive.hist = []; bloomLive.coastSm = 0; bloomLive.lastT = 0;
    bloomLive.chord = 'whisper'; bloomLive.midis = [50, 50, 57, 62, 69, 74]; bloomLive.open = 0.12;
    bloomLive.spread = BLOOM_SPREAD_CENTS; bloomLive.env = [0, 0, 0, 0, 0, 0];
    bloomLive.ladder = 0; bloomLive.ladderAt = 0; bloomLive.resetAt = 0; bloomLive.ladderGain = 1;
    bloomLive.accelSm = 0; bloomLive.decelSm = 0; bloomLive.bend = 0; bloomLive.driveDb = 0;
    bloomLive.driveSrc = ''; bloomLive.obdHist = [];
    const oscs = [];                                   // v2.17.0: every oscillator, for stop() on release
    // v2.15.0: the choir carries its own 4th-order 62 Hz HPF and feeds master directly, bypassing the
    // global 72 Hz HPF so the D2 (73.4 Hz) THX bloom is not shaved off.
    const bus = ctx.createGain(); bus.gain.value = 0; bus.connect(master);
    const out = ctx.createGain(); out.gain.value = 0; out.connect(bus);

    // 6 voices × 2 detuned copies = 12 oscillators, choir PeriodicWave (harmonics 1..7, unnormalized)
    const voiceMix = ctx.createGain(); voiceMix.gain.value = 1;
    const waveImag = new Float32Array(1 + BLOOM_WAVE_HARM.length);
    for (let h = 0; h < BLOOM_WAVE_HARM.length; h++) waveImag[h + 1] = BLOOM_WAVE_HARM[h] * BLOOM_WAVE_SCALE;
    const wave = ctx.createPeriodicWave(new Float32Array(waveImag.length), waveImag, { disableNormalization: true });
    const voices = [];
    for (let v = 0; v < 6; v++) {
      for (let di = 0; di < 2; di++) {
        const d = di === 0 ? -1 : 1;
        const osc = ctx.createOscillator();
        osc.setPeriodicWave(wave);
        osc.frequency.value = mtof(57);
        const g = ctx.createGain(); g.gain.value = 0;
        const pan = ctx.createStereoPanner();
        pan.pan.value = clamp(BLOOM_VOICE_PANS[v] + d * BLOOM_DRIFT_PAN, -1, 1);
        // vibrato: individual 3.8–5.2 Hz sine, ±5.5 cents
        const vib = ctx.createOscillator(); vib.type = 'sine';
        vib.frequency.value = BLOOM_VIB_RATE[0] + Math.random() * (BLOOM_VIB_RATE[1] - BLOOM_VIB_RATE[0]);
        const vibDepth = ctx.createGain(); vibDepth.gain.value = BLOOM_VIB_CENTS;
        vib.connect(vibDepth); vibDepth.connect(osc.detune); vib.start(); oscs.push(vib);
        // slow drift: 0.23 Hz ±jitter, depth = d × spread × 0.35 cents (spread collapses as speed rises)
        const drift = ctx.createOscillator(); drift.type = 'sine';
        drift.frequency.value = BLOOM_DRIFT_LFO_HZ * (0.91 + Math.random() * 0.18);
        const driftDepth = ctx.createGain(); driftDepth.gain.value = d * BLOOM_SPREAD_CENTS * 0.35;
        drift.connect(driftDepth); driftDepth.connect(osc.detune); drift.start(); oscs.push(drift);
        osc.connect(g); g.connect(pan); pan.connect(voiceMix); osc.start(); oscs.push(osc);
        voices.push({ v, d, osc, g, vibDepth, driftDepth });
      }
    }

    // Ooh ↔ Aah formant crossfade, independently per stereo channel
    const split = ctx.createChannelSplitter(2);
    voiceMix.connect(split);
    const merger = ctx.createChannelMerger(2);
    const F = BLOOM_FORMANT;
    const biquad = (type, freq, q) => {
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; return f;
    };
    const branches = [];
    for (let ch = 0; ch < 2; ch++) {
      const inCh = ctx.createGain(); inCh.gain.value = 1;
      split.connect(inCh, ch);

      const oohSum = ctx.createGain(); oohSum.gain.value = 1;
      const oohLp = biquad('lowpass', F.oohLpf, 0.707);
      const oohLpG = ctx.createGain(); oohLpG.gain.value = F.oohLpfGain;
      inCh.connect(oohLp); oohLp.connect(oohLpG); oohLpG.connect(oohSum);
      const oohBp = biquad('bandpass', F.oohBp, F.oohBpQ);
      const oohBpG = ctx.createGain(); oohBpG.gain.value = F.oohBpGain;
      inCh.connect(oohBp); oohBp.connect(oohBpG); oohBpG.connect(oohSum);

      const aahSum = ctx.createGain(); aahSum.gain.value = 1;
      const aahLp = biquad('lowpass', F.aahLpf, 0.707);
      const aahLpG = ctx.createGain(); aahLpG.gain.value = F.aahLpfGain;
      inCh.connect(aahLp); aahLp.connect(aahLpG); aahLpG.connect(aahSum);
      const aahBp1 = biquad('bandpass', F.aahBp1, F.aahBp1Q);
      const aahBp1G = ctx.createGain(); aahBp1G.gain.value = F.aahBp1Gain;
      inCh.connect(aahBp1); aahBp1.connect(aahBp1G); aahBp1G.connect(aahSum);
      const aahBp2 = biquad('bandpass', F.aahBp2, F.aahBp2Q);
      const aahBp2G = ctx.createGain(); aahBp2G.gain.value = F.aahBp2Gain;
      inCh.connect(aahBp2); aahBp2.connect(aahBp2G); aahBp2G.connect(aahSum);

      const oohMix = ctx.createGain(); oohMix.gain.value = 1 - F.openFloor;
      const aahMix = ctx.createGain(); aahMix.gain.value = F.openFloor;
      oohSum.connect(oohMix); oohMix.connect(merger, 0, ch);
      aahSum.connect(aahMix); aahMix.connect(merger, 0, ch);
      branches.push({ oohMix, aahMix });
    }

    // dry ×0.76 + cathedral stereo tail ×0.40 (cross-fed: wet_L ← R, wet_R ← L)
    const post = ctx.createGain(); post.gain.value = 1; merger.connect(post);
    const dry = ctx.createGain(); dry.gain.value = BLOOM_MIX.dry; post.connect(dry);
    const wetSplit = ctx.createChannelSplitter(2); post.connect(wetSplit);
    const wetMerge = ctx.createChannelMerger(2);
    const wet = ctx.createGain(); wet.gain.value = BLOOM_MIX.wet;
    for (let dst = 0; dst < 2; dst++) {
      const src = 1 - dst;
      BLOOM_TAIL[dst].forEach(([sec, g]) => {
        const dl = ctx.createDelay(1.0); dl.delayTime.value = sec;
        const tg = ctx.createGain(); tg.gain.value = g;
        wetSplit.connect(dl, src); dl.connect(tg); tg.connect(wetMerge, 0, dst);
      });
    }
    wetMerge.connect(wet);

    const mix = ctx.createGain(); mix.gain.value = 1;
    dry.connect(mix); wet.connect(mix);

    // 4th-order 62 Hz high-pass (two 12 dB/oct biquads) — door rattle guard
    const hpA = biquad('highpass', BLOOM_MIX.hp, 0.707);
    const hpB = biquad('highpass', BLOOM_MIX.hp, 0.707);
    mix.connect(hpA); hpA.connect(hpB); hpB.connect(out);

    bloom = { bus, out, voices, branches, oscs, cache: new Map(), on: false };
  }

  /* 03 BMW i7 Iconic — 100% pure Web Audio speed-linked synth (same engine as the 'BMW i7 사운드 랩' mini-app)
   * Layers: Sub (51.1/75.4/110.4 Hz) · Core Pad Dm9/Fmaj7 (9 voices, detuned sine pairs + 2nd harmonic)
   *         · Rising Streaks (5 voices)  →  lowpass 1600 Hz (Q 0.707) → soft tanh waveshaper → out
   */
  function buildIconic() {
    const oscs = [];                                   // v2.17.0: every oscillator, for stop() on release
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
      osc.connect(g); g.connect(subBus); osc.start(); oscs.push(osc);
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
      o1.start(); o2.start(); o2h.start(); oscs.push(o1, o2, o2h);
      return { o1, o2, o2h, f, a, det, g, gh };
    });

    // Layer 3 · Rising Streaks: 5 sines [f0, amp]
    const streakVoices = [
      [175.0, 0.09], [220.7, 0.075], [347.2, 0.06], [523.0, 0.045], [698.0, 0.03]
    ].map(([f0, a]) => {
      const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = f0;
      const g = ctx.createGain(); g.gain.value = 0;
      osc.connect(g); g.connect(streakBus); osc.start(); oscs.push(osc);
      return { osc, f0, a, g };
    });

    iconic = { bus, out, shaper, lp, subBus, padBus, streakBus, subOscs, padVoices, streakVoices, oscs, cache: new Map(), on: false };
  }

  /* ── 01/02/03 synth lifecycle (v2.17.0) ─────────────────────────────────────────────────────
   * Only the selected synth exists while a powered/demo session uses it. Selecting a preset builds its
   * graph once and fades its gate in (τ 0.12 s, same as before); leaving it fades the gate out along the
   * same curve and, ~0.8 s later (≈ −58 dB), stops every oscillator and disconnects the bus. Previously
   * all three synths (≈80 oscillators) ran continuously under a bus gain of 0 even while Engine_Sim or
   * another synth was playing. The AudioContext itself is never suspended while powered (v2.12.1).
   */
  const SYNTH_FADE = 0.12;        // gate time constant
  const SYNTH_RELEASE_MS = 800;   // fade finished before osc.stop() / disconnect
  const synthTimers = { avas: null, bloom: null, iconic: null };

  function synthRef(name) { return name === 'avas' ? avas : name === 'bloom' ? bloom : iconic; }

  function disposeSynth(name) {
    const s = synthRef(name);
    if (!s) return;
    if (name === 'avas') avas = null; else if (name === 'bloom') bloom = null; else iconic = null;
    for (let i = 0; i < s.oscs.length; i++) {
      try { s.oscs[i].stop(); } catch (_) {}
      try { s.oscs[i].disconnect(); } catch (_) {}
    }
    try { s.bus.disconnect(); } catch (_) {}
    try { s.out.disconnect(); } catch (_) {}
  }

  function releaseSynth(name) {
    const s = synthRef(name);
    if (!s || !s.on) return;
    s.on = false;
    try {
      const now = ctx.currentTime;
      s.bus.gain.cancelScheduledValues(now);
      s.bus.gain.setTargetAtTime(0, now, SYNTH_FADE);
    } catch (_) {}
    if (synthTimers[name] !== null) clearTimeout(synthTimers[name]);
    synthTimers[name] = setTimeout(() => { synthTimers[name] = null; disposeSynth(name); }, SYNTH_RELEASE_MS);
  }

  function activateSynth(name) {
    const s = synthRef(name);
    if (!s || s.on) return;
    if (synthTimers[name] !== null) { clearTimeout(synthTimers[name]); synthTimers[name] = null; }
    s.on = true;
    try {
      const now = ctx.currentTime;
      s.bus.gain.cancelScheduledValues(now);
      s.bus.gain.setTargetAtTime(1, now, SYNTH_FADE);
    } catch (_) {}
  }

  function syncSynths(active) {
    const wantAvas = active && state.preset === 'avas';
    const wantBloom = active && state.preset === 'future';
    const wantIconic = active && state.preset === 'iconic';
    if (wantAvas) { if (!avas) buildAvas(); activateSynth('avas'); } else releaseSynth('avas');
    if (wantBloom) { if (!bloom) buildBloom(); activateSynth('bloom'); } else releaseSynth('bloom');
    if (wantIconic) { if (!iconic) buildIconic(); activateSynth('iconic'); } else releaseSynth('iconic');
  }

  /* v2.17.0 AudioParam automation dedupe: remember the last target handed to each AudioParam and skip
   * re-scheduling when the new target is within epsilon. Duplicate telemetry ticks (8 publishTelemetry()
   * sources per OBD poll) and steady cruise used to re-send every parameter up to 40×/s, flooding the
   * audio thread with thousands of redundant automation events. Values themselves are unchanged. */
  let paramSetCount = 0, paramSkipCount = 0;
  function setP(s, param, value, now, tau, eps) {
    const prev = s.cache.get(param);
    if (prev !== undefined && Math.abs(prev - value) <= (eps === undefined ? 1e-4 : eps)) {
      paramSkipCount++;
      return false;
    }
    s.cache.set(param, value);
    paramSetCount++;
    param.setTargetAtTime(value, now, tau);
    return true;
  }
  const masterP = { cache: new Map() };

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
    es.lastTrim = null;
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
    es.lastTrim = null;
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
      es.lastTrim = cfg.busTrim * (1 + cfg.idleLift);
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

    // per-engine output trim + gentle low-speed idle lift (vol 0.7 calibration) — v2.17.0: only when it changes
    if (esIn) {
      const trim = cfg.busTrim * (1 + cfg.idleLift * (1 - smooth(0, 18, target)));
      if (es.lastTrim === null || Math.abs(trim - es.lastTrim) > 1e-4) {
        es.lastTrim = trim;
        esIn.gain.setTargetAtTime(trim, ctx.currentTime, 0.12);
      }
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
    // v2.17.0: 'interactive' is the smallest buffer Android Chrome offers (a regular source of underruns
    // with the Engine_Sim graph); 'playback' gives the audio thread a much larger safety margin.
    ctx = new AC({ latencyHint: 'playback' });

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

    // v2.17.0: 01/02/03 synths are built lazily by syncSynths() when (and only while) selected.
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

    const active = state.power || demoTimer !== null;

    // v2.14.0: start / stop / swap the Engine_Sim engine with the active state & preset
    syncEngineSim(active);
    // v2.17.0: build/gate only the selected 01–03 synth; fade out + release the others
    syncSynths(active);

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
    setP(masterP, master.gain, mTarget, now, active ? 0.08 : 0.12, 1e-5);

    // v2.17.0: preset routing gates are opened/closed once by syncSynths() (not re-sent every apply).
    // Each block below runs only for the selected, live synth, and setP() only schedules a parameter
    // when its target actually changed.

    // 01 Electric Glide — Exact original NOCAN Taycan (58Hz Shepard + bodySub + 5th body)
    // Scaled cleanly inside the selected mode (60 or 100 km/h) + inverse wobble curve
    if (avas && avas.on) {
      const phaseBase = spdNorm * 2.2;
      const center = 1.65;
      const sigma = 1.12;
      const loadLike = smooth(0.05, 0.85, env);
      for (let k = 0; k < avas.layers.length; k++) {
        const pos = (phaseBase + k) % 4;
        const freq = 58 * Math.pow(2, pos);
        const bell = Math.exp(-Math.pow((pos - center) / sigma, 2));
        setP(avas, avas.layers[k].osc.frequency, freq, now, SMOOTH);
        setP(avas, avas.layers[k].g.gain, bell * (0.16 + 0.14 * loadLike), now, SMOOTH);
      }
      const bf = 52 * Math.pow(2, spdNorm * 1.15);
      setP(avas, avas.bodyOsc.frequency, bf * 1.5, now, SMOOTH);
      setP(avas, avas.bodySub.frequency, bf, now, SMOOTH);
      setP(avas, avas.bodyLP.frequency, 150 + 520 * loadLike + 160 * spdNorm, now, SMOOTH);
      setP(avas, avas.bodyGain.gain, 0.10 + 0.34 * loadLike + 0.10 * spdNorm, now, SMOOTH);
      setP(avas, avas.lp.frequency, 420 + 1350 * loadLike + 380 * spdNorm, now, SMOOTH);
      const lowSpeedMotion = 1 - smooth(0.24, 0.68, spdNorm);
      setP(avas, avas.lfoDepth.gain, 0.065 * lowSpeedMotion, now, 0.18);
      setP(avas, avas.out.gain, env * 0.34, now, SMOOTH);
    }

    // 02 Deep Horizon — THX choir bloom (v2.15.0): speed-driven 5-zone chord progression + coasting peel-back
    //   coast enter: speed held within ±7 km/h for 2.2 s (demo → ~6.8 s inside the 60 km/h hold) OR gentle
    //                deceleration 0.8–8 km/h/s for 1.0 s above 20 km/h; anchor = speed at entry
    //   coast hold : chord target frozen to the anchor speed · upper 3 voices ×0.22 (−13.1 dB) + lower 3 ×0.70
    //                warm hum · formant leans back toward Ooh · choir spread relaxes
    //   coast exit : anchor +8 km/h (re-accelerate) / steady anchor −10 km/h / hard braking / < 10 km/h
    if (bloom && bloom.on) {
    const bT = performance.now() / 1000;
    const bDt = bloomLive.lastT ? clamp(bT - bloomLive.lastT, 0.005, 0.25) : 0.04;
    bloomLive.lastT = bT;

    // rolling ~0.55 s speed window → deceleration rate (km/h per s, positive = slowing down)
    const bHist = bloomLive.hist;
    bHist.push([bT, spd]);
    while (bHist.length > 2 && bT - bHist[0][0] > BLOOM_CRUISE.decelWindow + 0.15) bHist.shift();
    const bSpan = bT - bHist[0][0];
    const bDecel = bSpan >= 0.3 ? (bHist[0][1] - spd) / bSpan : 0;

    if (spd < 2) {
      bloomLive.coast = false; bloomLive.coastMode = '';
      bloomLive.stableRef = 0; bloomLive.stableSince = null; bloomLive.anchor = 0;
      bloomLive.decelSince = null;
    } else if (!bloomLive.coast) {
      // (a) steady hold: speed stayed within ±7 km/h of the tracked reference for `hold` s
      if (bloomLive.stableSince === null) { bloomLive.stableRef = spd; bloomLive.stableSince = bT; }
      if (Math.abs(spd - bloomLive.stableRef) <= BLOOM_CRUISE.band) {
        if (bT - bloomLive.stableSince >= BLOOM_CRUISE.hold) {
          bloomLive.coast = true; bloomLive.coastMode = 'steady'; bloomLive.anchor = spd;
        }
      } else {
        bloomLive.stableRef = spd; bloomLive.stableSince = bT;
      }
      // (b) gentle deceleration (foot off the pedal) 0.8–8 km/h/s sustained 1.0 s above 20 km/h
      if (!bloomLive.coast) {
        if (spd >= 20 && bDecel >= BLOOM_CRUISE.decelMin && bDecel <= BLOOM_CRUISE.decelMax) {
          if (bloomLive.decelSince === null) bloomLive.decelSince = bT;
          if (bT - bloomLive.decelSince >= BLOOM_CRUISE.decelHold) {
            bloomLive.coast = true; bloomLive.coastMode = 'decel'; bloomLive.anchor = spd;
          }
        } else {
          bloomLive.decelSince = null;
        }
      }
    } else {
      // exit: re-accelerating (+8 above anchor) · steady coast drifting −10 below anchor (continues as a
      // gentle-decel coast if the slowdown is still gentle, otherwise exits) · hard braking · below 10 km/h
      if (spd >= bloomLive.anchor + BLOOM_CRUISE.up) {
        bloomLive.coast = false; bloomLive.coastMode = '';
        bloomLive.stableRef = spd; bloomLive.stableSince = bT;
        bloomLive.decelSince = null;
      } else if (bloomLive.coastMode === 'steady' && spd <= bloomLive.anchor - BLOOM_CRUISE.down) {
        if (bDecel >= BLOOM_CRUISE.decelMin && bDecel <= BLOOM_CRUISE.decelMax) {
          bloomLive.coastMode = 'decel'; bloomLive.anchor = spd;
        } else {
          bloomLive.coast = false; bloomLive.coastMode = '';
          bloomLive.stableRef = spd; bloomLive.stableSince = bT;
          bloomLive.decelSince = null;
        }
      } else if (bloomLive.coastMode === 'decel' && (bDecel > BLOOM_CRUISE.decelMax * 1.25 || spd < 10)) {
        bloomLive.coast = false; bloomLive.coastMode = '';
        bloomLive.stableRef = spd; bloomLive.stableSince = bT;
        bloomLive.decelSince = null;
      }
    }
    // smoothed coast 0..1 (gen.py exp_smooth: rise τ 0.85 s / fall τ 0.42 s)
    const bCoastRaw = bloomLive.coast ? 1 : 0;
    const bCoastTau = bCoastRaw > bloomLive.coastSm ? BLOOM_CRUISE.coastUpTau : BLOOM_CRUISE.coastDownTau;
    bloomLive.coastSm += (1 - Math.exp(-bDt / bCoastTau)) * (bCoastRaw - bloomLive.coastSm);
    // v2.18.0: snap the coast envelope tail (0.002 ≈ 0.15 % gain) so the setP dedupe settles to zero automation
    // once a steady hold is reached — steady cruise must send no AudioParam events
    if (bloomLive.coastSm > 0.998) bloomLive.coastSm = 1;
    else if (bloomLive.coastSm < 0.002) bloomLive.coastSm = 0;
    const bCoast = bloomLive.coastSm;

    // v2.18.0 drive-feel response — short-window Δv/Δt and Δrpm/Δt (0.35 s) + Δload/Δt, Δboost/Δt (0.80 s) from
    // fresh OBD telemetry (setTelemetry stores rpm/load/boost/speed); sound demo / no OBD → speed slope only.
    const bTelFresh = demoTimer === null && state.telAt > 0 && (bT - state.telAt) < BLOOM_DRIVE.telStale;
    const bOh = bloomLive.obdHist;
    if (bTelFresh) bOh.push([bT, state.rpm, state.load === null ? NaN : state.load, state.boost === null ? NaN : state.boost]);
    else bOh.length = 0;
    while (bOh.length > 2 && bT - bOh[0][0] > 1.1) bOh.shift();
    const bSlopeOf = (arr, col, win) => {
      if (arr.length < 2) return null;
      const lastT = arr[arr.length - 1][0], cur = arr[arr.length - 1][col];
      if (!Number.isFinite(cur)) return null;
      let ref = arr[arr.length - 1];
      for (let i = arr.length - 2; i >= 0; i--) {
        if (lastT - arr[i][0] > win) break;
        ref = arr[i];
      }
      const span = lastT - ref[0];
      if (!Number.isFinite(ref[col]) || span < win * 0.6) return null;
      return (cur - ref[col]) / span;
    };
    const bVSl = bSlopeOf(bHist, 1, 0.35) ?? 0;              // km/h per s  (+ accelerating / − slowing)
    const bRpmSl = bTelFresh ? bSlopeOf(bOh, 1, 0.35) : null;
    const bLoadSl = bTelFresh ? bSlopeOf(bOh, 2, 0.80) : null;
    const bBoostSl = bTelFresh ? bSlopeOf(bOh, 3, 0.80) : null;
    const bSpdUp = clamp((bVSl - BLOOM_DRIVE.accelOn) / (BLOOM_DRIVE.accelFull - BLOOM_DRIVE.accelOn), 0, 1);
    const bSpdDn = clamp((-bVSl - BLOOM_DRIVE.decelOn) / (BLOOM_DRIVE.decelFull - BLOOM_DRIVE.decelOn), 0, 1);
    const bOdb = bRpmSl !== null || bLoadSl !== null || bBoostSl !== null;
    let bAccelRaw, bDecelRaw;
    if (bOdb) {
      const wS = 0.50, wL = bLoadSl !== null ? 0.28 : 0, wR = bRpmSl !== null ? 0.14 : 0, wB = bBoostSl !== null ? 0.08 : 0;
      const wSum = wS + wL + wR + wB;
      const bLoadUp = bLoadSl === null ? 0 : clamp(bLoadSl / BLOOM_DRIVE.loadFull, 0, 1);
      const bLoadDn = bLoadSl === null ? 0 : clamp(-bLoadSl / BLOOM_DRIVE.loadFull, 0, 1);
      const bRpmUp = bRpmSl === null ? 0 : clamp(bRpmSl / BLOOM_DRIVE.rpmFull, 0, 1);
      const bRpmDn = bRpmSl === null ? 0 : clamp(-bRpmSl / BLOOM_DRIVE.rpmFull, 0, 1);
      const bBstUp = bBoostSl === null ? 0 : clamp(bBoostSl / 0.5, 0, 1);
      const bBstDn = bBoostSl === null ? 0 : clamp(-bBoostSl / 0.5, 0, 1);
      bAccelRaw = clamp((wS * bSpdUp + wL * bLoadUp + wR * bRpmUp + wB * bBstUp) / wSum, 0, 1);
      // decel: only when speed is also falling — downhill (speed held, load/rpm low) is held back to ≤ 20 %
      bDecelRaw = clamp(((wS * bSpdDn + wL * bLoadDn + wR * bRpmDn + wB * bBstDn) / wSum) * (0.20 + 0.80 * bSpdDn), 0, 1);
    } else {
      bAccelRaw = bSpdUp;
      bDecelRaw = bSpdDn;
    }
    const bAccTau = bAccelRaw > bloomLive.accelSm ? BLOOM_DRIVE.attA : BLOOM_DRIVE.relA;
    const bDecTau = bDecelRaw > bloomLive.decelSm ? BLOOM_DRIVE.attD : BLOOM_DRIVE.relD;
    bloomLive.accelSm += (1 - Math.exp(-bDt / bAccTau)) * (bAccelRaw - bloomLive.accelSm);
    bloomLive.decelSm += (1 - Math.exp(-bDt / bDecTau)) * (bDecelRaw - bloomLive.decelSm);
    if (bloomLive.accelSm < 0.01) bloomLive.accelSm = 0;    // snap tiny residuals → steady cruise = 0 automation
    if (bloomLive.decelSm < 0.01) bloomLive.decelSm = 0;
    const bAccSm = bloomLive.accelSm, bDecSm = bloomLive.decelSm;
    const bDriveDb = BLOOM_DRIVE.accelDb * bAccSm - BLOOM_DRIVE.decelDb * bDecSm;
    const bDriveGain = Math.pow(10, bDriveDb / 20);
    const bBend = BLOOM_DRIVE.accelBend * bAccSm - BLOOM_DRIVE.decelBend * bDecSm;   // cents
    bloomLive.bend = bBend; bloomLive.driveDb = bDriveDb; bloomLive.driveSrc = bOdb ? 'obd' : 'speed';

    // v2.16.0 cruise variation ladder (upward-only, 5 s per step, soft gain fade/crossfade on loop reset).
    // While coasting, the frozen anchor chord climbs step 0 → 1 → 2 → 3; every voice only rises or holds.
    // After the top step the whole choir fades to ×0.12, re-voices to the base under the dip, and swells
    // back over 3 s — so the loop reset is never heard as falling notes.
    let bLadderGain = 1;
    if (bloomLive.coast) {
      if (!bloomLive.ladderAt) { bloomLive.ladder = 0; bloomLive.ladderAt = bT; bloomLive.resetAt = 0; }
      if (!bloomLive.resetAt && bT - bloomLive.ladderAt >= BLOOM_CRUISE.step) {
        if (bloomLive.ladder < BLOOM_CRUISE_LADDER_TOP) {
          bloomLive.ladder += 1;
          bloomLive.ladderAt = bT;
        } else {
          bloomLive.resetAt = bT;                // top reached → loop reset fade begins
        }
      }
      if (bloomLive.resetAt) {
        const rDt = bT - bloomLive.resetAt;
        const dip = 1 - BLOOM_CRUISE.resetDip;
        const lowEnd = BLOOM_CRUISE.resetFade + BLOOM_CRUISE.resetHold;
        if (rDt >= BLOOM_CRUISE.resetBack) {
          bloomLive.resetAt = 0;
          bloomLive.ladder = 0;
          bloomLive.ladderAt = bT;
        } else {
          if (rDt < BLOOM_CRUISE.resetFade) {
            bLadderGain = 1 - dip * smooth(0, BLOOM_CRUISE.resetFade, rDt);
          } else if (rDt < lowEnd) {
            bLadderGain = BLOOM_CRUISE.resetDip;
          } else {
            bLadderGain = 1 - dip * (1 - smooth(lowEnd, BLOOM_CRUISE.resetBack, rDt));
          }
          // re-voice to the base chord while the choir sits under the dip
          if (bloomLive.ladder !== 0 && rDt >= BLOOM_CRUISE.resetFade + 0.15) bloomLive.ladder = 0;
        }
      }
    } else {
      bloomLive.ladder = 0; bloomLive.ladderAt = 0; bloomLive.resetAt = 0;
    }
    bloomLive.ladderGain = bLadderGain;

    // chord target — cosine-eased MIDI glide across the 5 zones; frozen to the anchor speed while coasting
    const bChordSpd = bloomLive.coast ? bloomLive.anchor : spd;
    const bZone = bloomZoneName(bChordSpd);
    const bBaseMidis = bloomMidiAt(bChordSpd);
    const bLadOff = bloomLive.coast ? BLOOM_CRUISE_LADDER[bZone][bloomLive.ladder] : null;
    const bMidis = bLadOff ? bBaseMidis.map((m, i) => m + bLadOff[i]) : bBaseMidis;
    bloomLive.midis = bMidis;
    bloomLive.chord = bZone;
    for (let i = 0; i < bloom.voices.length; i++) {
      const vo = bloom.voices[i];
      setP(bloom, vo.osc.frequency, mtof(bMidis[vo.v]), now, BLOOM_GLIDE);
    }

    // THX micro-detune convergence: ±16 cents loose whisper → ±2.4 cents locked choir at 70+ km/h
    const bConverge = clamp(spd / BLOOM_SPREAD_REF, 0, 1);
    const bSpread = BLOOM_SPREAD_CENTS * (1 - BLOOM_SPREAD_LOCK * bConverge);
    bloomLive.spread = bSpread;
    const bDriftBase = BLOOM_DRIFT_BASE_CENTS + bSpread * 0.65;
    const bDriftLfo = bSpread * 0.35;
    for (let i = 0; i < bloom.voices.length; i++) {
      const vo = bloom.voices[i];
      setP(bloom, vo.osc.detune, vo.d * bDriftBase + bBend, now, 0.2);   // v2.18.0: + drive-feel pitch bend (cents)
      setP(bloom, vo.driftDepth.gain, vo.d * bDriftLfo, now, 0.5);
    }

    // per-voice speed opening (gen.py voice_env + v2.18.0 idle gates): v0 sub silent until 14 km/h then awakens
    // 14→59; at idle (0–15 km/h) only v4 A4 and v5 D5 sound (the thin '삑' pair) — v1–v3 are gated to 0 below
    // 15 km/h and open in sequence over 15–30 km/h (BLOOM_IDLE_OPEN) so the low body swells in ('웅'); from
    // 30 km/h up the gates are 1 so the envelopes equal v2.17.0; top 3 peel ×0.22 (−13.1 dB) while coasting
    const bBass = Math.pow(clamp((spd - 14) / 45, 0, 1), 1.4);
    const bPeelAmt = smooth(15, 30, spd);   // v2.18.0: coast peel fades out below 30 km/h (whisper pair stays audible)
    const bTopPeel = 1 - BLOOM_CRUISE.peelTop * bCoast * bPeelAmt;
    const bMidPeel = 1 - BLOOM_CRUISE.peelMid * bCoast * bPeelAmt;
    const bGate1 = smooth(BLOOM_IDLE_OPEN[1][0], BLOOM_IDLE_OPEN[1][1], spd);
    const bGate2 = smooth(BLOOM_IDLE_OPEN[2][0], BLOOM_IDLE_OPEN[2][1], spd);
    const bGate3 = smooth(BLOOM_IDLE_OPEN[3][0], BLOOM_IDLE_OPEN[3][1], spd);
    const bEnv = [
      BLOOM_BASE_GAINS[0] * bBass * bMidPeel,
      BLOOM_BASE_GAINS[1] * (0.04 + 0.96 * bBass) * bGate1 * bMidPeel,
      BLOOM_BASE_GAINS[2] * (0.16 + 0.84 * clamp(spd / 40, 0, 1)) * bGate2 * bMidPeel,
      BLOOM_BASE_GAINS[3] * (0.28 + 0.72 * clamp(spd / 55, 0, 1)) * bGate3 * bTopPeel,
      BLOOM_BASE_GAINS[4] * (0.30 + 0.70 * clamp(spd / 65, 0, 1)) * bTopPeel,
      BLOOM_BASE_GAINS[5] * (0.22 + 0.78 * clamp(spd / 75, 0, 1)) * bTopPeel
    ];
    bloomLive.env = bEnv;
    for (let i = 0; i < bloom.voices.length; i++) {
      const vo = bloom.voices[i];
      setP(bloom, vo.g.gain, bEnv[vo.v] * 0.5, now, BLOOM_GLIDE);
    }

    // Ooh ↔ Aah formant crossfade: leans Aah with speed, relaxes toward Ooh while coasting; v2.18.0 drive-feel
    // opens +0.10 on accelerator and closes −0.18 on lift/brake
    const bOpen = clamp(
      BLOOM_FORMANT.openFloor + BLOOM_FORMANT.openSpan * clamp(spd / BLOOM_FORMANT.openSpdRef, 0, 1) * (1 - BLOOM_FORMANT.openCoastCut * bCoast)
      + BLOOM_DRIVE.accelOpen * bAccSm - BLOOM_DRIVE.decelOpen * bDecSm,
      0, 1
    );
    bloomLive.open = bOpen;
    for (let i = 0; i < 2; i++) {
      setP(bloom, bloom.branches[i].oohMix.gain, 1 - bOpen, now, BLOOM_FORMANT.openTau);
      setP(bloom, bloom.branches[i].aahMix.gain, bOpen, now, BLOOM_FORMANT.openTau);
    }

    // calibrated output: master trim × low-speed make-up × v2.16.0 idle trim × v2.16.0 cruise ladder fade
    // × v2.18.0 drive-feel gain (+2.5 dB accel / −2.5 dB lift-brake)
    // (constant while active — the thin idle whisper is audible by design; power OFF is master 0)
    const bLift = Math.pow(10, (BLOOM_LOW_LIFT_DB * (1 - smooth(0, BLOOM_LOW_LIFT_REF, spd))) / 20);
    const bIdleTrim = Math.pow(10, (-BLOOM_IDLE_TRIM_DB * (1 - smooth(BLOOM_IDLE_TRIM_FULL, BLOOM_IDLE_TRIM_END, spd))) / 20);
    setP(bloom, bloom.out.gain, BLOOM_OUT * bLift * bIdleTrim * bLadderGain * bDriveGain, now, 0.1);
    } // end bloom (02) block

    // 03 BMW i7 Iconic — pure speed-linked synth (linear interpolation across the 4 tuned marks)
    if (iconic && iconic.on) {
      const icP = iconicParamsAt(spdNorm);
      const icEnv = spd < 2 ? 0 : iconicEnvelopeAt(spdNorm, icP.smoothStart);
      setP(iconic, iconic.out.gain, icEnv * ICONIC_OUT, now, SMOOTH);
      setP(iconic, iconic.lp.frequency, icP.lpf, now, 0.08);

      //   Layer 1 · Sub
      setP(iconic, iconic.subBus.gain, smooth(0.06, 0.55, spdNorm) * 0.85 * (icP.sub / 100), now, SMOOTH);
      iconic.subOscs.forEach(s => setP(iconic, s.osc.frequency, s.f * Math.pow(2, spdNorm * s.oct), now, SMOOTH));

      //   Layer 2 · Core Pad Dm9 / Fmaj7
      setP(iconic, iconic.padBus.gain, (icP.pad / 100) * 0.95, now, SMOOTH);
      const icGlide = Math.pow(2, spdNorm * (icP.glide / 100));
      const icHarmOpen = smooth(0.18, 0.90, spdNorm) * 0.12;
      iconic.padVoices.forEach(v => {
        const open = v.f <= 265 ? 1 : (0.38 + 0.62 * smooth(0.18, 0.85, spdNorm));
        setP(iconic, v.o1.frequency, (v.f + v.det * 0.5) * icGlide, now, SMOOTH);
        setP(iconic, v.o2.frequency, (v.f - v.det * 0.5) * icGlide, now, SMOOTH);
        setP(iconic, v.o2h.frequency, (v.f + v.det * 0.5) * icGlide * 2, now, SMOOTH);
        setP(iconic, v.g.gain, v.a * 0.18 * open, now, SMOOTH);
        setP(iconic, v.gh.gain, icHarmOpen, now, SMOOTH);
      });

      //   Layer 3 · Rising Streaks
      const icStStart = icP.streakStart / 100;
      const icStSpan = icP.streakSpan / 100;
      const icStEnv = smooth(icStStart, Math.min(1, icStStart + 0.70), spdNorm);
      setP(iconic, iconic.streakBus.gain, icP.streak / 100, now, SMOOTH);
      iconic.streakVoices.forEach(v => {
        setP(iconic, v.osc.frequency, v.f0 * Math.pow(2, spdNorm * icStSpan), now, SMOOTH);
        setP(iconic, v.g.gain, v.a * icStEnv, now, SMOOTH);
      });
    }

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
    // v2.18.0: keep load (%) and boost (bar) for the 02 Deep Horizon drive-feel response (null = not published)
    state.load = (load === null || load === undefined || !Number.isFinite(Number(load))) ? null : clamp(Number(load), 0, 110);
    state.boost = (boost === null || boost === undefined || !Number.isFinite(Number(boost))) ? null : clamp(Number(boost), 0, 3);
    state.telAt = performance.now() / 1000;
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
   *                              → Deep Horizon coast (2.2 s steady hold) enters during the hold (~6.8 s),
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
    // v2.18.0: a demo starting from whatever speed was last shown (e.g. OBD 80 km/h) must not read as a
    // sudden deceleration — start the slope/drive history clean at 0 km/h.
    bloomLive.hist = []; bloomLive.obdHist = []; bloomLive.accelSm = 0; bloomLive.decelSm = 0; bloomLive.lastT = 0;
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
      cruise: bloomLive.coast,
      chord: bloomLive.chord,
      // v2.15.0 Deep Horizon (02) THX choir telemetry (diagnostics / verification)
      bloomCoastMode: bloomLive.coastMode,
      bloomCoast: Math.round(bloomLive.coastSm * 1000) / 1000,
      bloomOpen: Math.round(bloomLive.open * 1000) / 1000,
      bloomSpread: Math.round(bloomLive.spread * 100) / 100,
      bloomEnv: bloomLive.env.map(x => Math.round(x * 10000) / 10000),
      bloomMidi: bloomLive.midis.map(x => Math.round(x * 100) / 100),
      bloomAnchor: Math.round(bloomLive.anchor * 10) / 10,
      bloomLadder: bloomLive.ladder,                                  // v2.16.0 cruise ladder step 0..3
      bloomLadderGain: Math.round(bloomLive.ladderGain * 1000) / 1000,
      bloomReset: bloomLive.resetAt > 0,
      bloomFreq: bloom ? bloom.voices.map(vo => Math.round(vo.osc.frequency.value * 100) / 100) : [],
      // v2.18.0 drive-feel response diagnostics (accel/decel envelopes, pitch bend cents, gain dB, signal source)
      bloomAccel: Math.round(bloomLive.accelSm * 1000) / 1000,
      bloomDecel: Math.round(bloomLive.decelSm * 1000) / 1000,
      bloomBend: Math.round(bloomLive.bend * 10) / 10,
      bloomDriveDb: Math.round(bloomLive.driveDb * 100) / 100,
      bloomDriveSrc: bloomLive.driveSrc,
      // preset routing gates (diagnostics / no-overlap verification)
      gates: {
        avas: avas ? Math.round(avas.bus.gain.value * 1000) / 1000 : 0,
        bloom: bloom ? Math.round(bloom.bus.gain.value * 1000) / 1000 : 0,
        iconic: iconic ? Math.round(iconic.bus.gain.value * 1000) / 1000 : 0,
        es: esBus ? Math.round(esBus.gain.value * 1000) / 1000 : 0
      },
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
      esError: es.error || null,
      // v2.17.0 diagnostics: on-demand 01–03 synth lifecycle + AudioParam automation dedupe counters
      synthsOn: { avas: !!(avas && avas.on), bloom: !!(bloom && bloom.on), iconic: !!(iconic && iconic.on) },
      liveOscs: (avas ? avas.oscs.length : 0) + (bloom ? bloom.oscs.length : 0) + (iconic ? iconic.oscs.length : 0),
      paramSets: paramSetCount,
      paramSkips: paramSkipCount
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
