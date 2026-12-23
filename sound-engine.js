/* OBD2 Virtual Drive Sound Engine — v2.5.2 (Zero-Wobble Speed Edition)
 * Pure Web Audio API · 115Hz HPF (zero cabin resonance) · Zero LFO/detune beat wobble
 * Suspends AudioContext when OFF or silent so Android Auto & YouTube Music keep clean AudioFocus.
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

  const PRESETS = ['avas', 'future', 'turboAir'];

  function loadPref(key, fallback) {
    try {
      const v = localStorage.getItem('vsound2_' + key);
      return v === null ? fallback : v;
    } catch (_) { return fallback; }
  }
  function savePref(key, val) {
    try { localStorage.setItem('vsound2_' + key, String(val)); } catch (_) {}
  }

  const state = {
    power: false,
    preset: PRESETS.includes(loadPref('preset', 'avas')) ? loadPref('preset', 'avas') : 'avas',
    volume: clamp(parseFloat(loadPref('volume', '0.7')) || 0.7, 0, 1),
    fadeSpeed: clamp(parseFloat(loadPref('fadeSpeed', '95')) || 95, 70, 120),
    speed: 0,
    rpm: 800
  };

  let ctx = null, hpf = null, master = null, limiter = null;
  let avas = null, fut = null, tAir = null;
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

  function scheduleSuspend(delayMs) {
    if (!ctx || ctx.state !== 'running' || suspendTimer !== null) return;
    suspendTimer = setTimeout(() => {
      suspendTimer = null;
      if (ctx && ctx.state === 'running' && !demoTimer) {
        if (!state.power || (state.preset !== 'turboAir' && speedEnvelope(state.speed) <= 0.001)) {
          try { ctx.suspend(); } catch (_) {}
        }
      }
    }, delayMs);
  }

  function kickAudio() {
    cancelSuspend();
    if (!ctx) return;
    if (ctx.state !== 'running') {
      try { ctx.resume(); } catch (_) {}
    }
    try {
      const b = ctx.createBuffer(1, 128, ctx.sampleRate);
      const s = ctx.createBufferSource();
      s.buffer = b;
      s.connect(ctx.destination);
      s.start(0);
    } catch (_) {}
  }

  /* 01 AVAS Space — smooth parking-lot EV spaceship hum (zero LFO chop, zero detune wobble) */
  function buildAvas() {
    const bus = ctx.createGain(); bus.gain.value = 0; bus.connect(hpf);
    const out = ctx.createGain(); out.gain.value = 0; out.connect(bus);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1150; lp.Q.value = 0.7;
    lp.connect(out);
    const defs = [
      ['sine', 1.0, 0.68, 0],
      ['triangle', 1.5, 0.22, 0],
      ['sine', 2.0, 0.10, 0]
    ];
    const oscs = defs.map(([type, ratio, amp, detune]) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.detune.value = detune;
      osc.frequency.value = 210 * ratio;
      const g = ctx.createGain(); g.gain.value = amp;
      osc.connect(g); g.connect(lp); osc.start();
      return { osc, ratio };
    });
    avas = { bus, out, lp, oscs };
  }

  /* 02 Future Synth — benchmark loudness, clean single-center harmonic stack (no beat wobble) */
  function buildFuture() {
    const bus = ctx.createGain(); bus.gain.value = 0; bus.connect(hpf);
    const out = ctx.createGain(); out.gain.value = 0; out.connect(bus);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.9;
    lp.connect(out);
    const defs = [
      ['sawtooth', 1.0, 0.36, 0],
      ['triangle', 1.5, 0.22, 0],
      ['sine', 2.0, 0.10, 0]
    ];
    const oscs = defs.map(([type, ratio, amp, detune]) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.detune.value = detune;
      osc.frequency.value = 180 * ratio;
      const g = ctx.createGain(); g.gain.value = amp;
      osc.connect(g); g.connect(lp); osc.start();
      return { osc, ratio };
    });
    fut = { bus, out, lp, oscs };
  }

  /* 03 Turbo Air — NO continuous engine drone! Pure spool breath + lift-off air release */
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
    hpf.frequency.value = 115; // zero cabin window resonance!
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
    buildFuture();
    buildTurboAir();
    kickAudio();
  }

  /* Speed-only envelope: quiet at stop, lively 5–55 km/h, fades cleanly out by fadeSpeed (default 95 km/h) */
  function speedEnvelope(spd) {
    if (spd < 2) return 0;
    const up = smooth(2, 16, spd);
    const fadeStart = state.fadeSpeed - 25;
    const down = 1 - smooth(fadeStart, state.fadeSpeed, spd);
    return up * down;
  }

  function apply(force) {
    if (!ctx) return;
    const now = ctx.currentTime;
    if (!force && now - lastApplyT < 0.025) return;
    lastApplyT = now;

    const spd = state.speed;
    const spdNorm = clamp(spd / 80, 0, 1);
    const env = speedEnvelope(spd);

    const active = state.power || demoTimer !== null;
    const speedActive = env > 0.001;
    const shouldRun = active && (demoTimer !== null || state.preset === 'turboAir' || speedActive);

    if (shouldRun) {
      cancelSuspend();
      silentSince = 0;
      if (ctx.state === 'suspended') {
        try { ctx.resume(); } catch (_) {}
      }
    } else if (!active) {
      silentSince = 0;
      scheduleSuspend(240);
    } else {
      if (!silentSince) silentSince = performance.now();
      if (performance.now() - silentSince >= 1600) scheduleSuspend(200);
    }

    const mTarget = active ? state.volume * 0.56 : 0; // calibrated to Future Synth level
    master.gain.setTargetAtTime(mTarget, now, active ? 0.08 : 0.12);

    // Preset routing
    avas.bus.gain.setTargetAtTime(state.preset === 'avas' ? 1 : 0, now, 0.12);
    fut.bus.gain.setTargetAtTime(state.preset === 'future' ? 1 : 0, now, 0.12);
    tAir.bus.gain.setTargetAtTime(state.preset === 'turboAir' ? 1 : 0, now, 0.12);

    // 01 AVAS Space — PURE SPEED ONLY (silky smooth EV spaceship glide, zero chop/beat)
    const avasBase = lerp(190, 390, Math.pow(spdNorm, 0.85));
    avas.oscs.forEach(({ osc, ratio }) => {
      osc.frequency.setTargetAtTime(avasBase * ratio, now, SMOOTH);
    });
    avas.lp.frequency.setTargetAtTime(lerp(700, 1450, spdNorm), now, SMOOTH);
    avas.out.gain.setTargetAtTime(env * 0.34, now, SMOOTH);

    // 02 Future Synth — PURE SPEED ONLY (benchmark loudness · smooth sci-fi glide)
    const futBase = lerp(160, 330, Math.pow(spdNorm, 0.88));
    fut.oscs.forEach(({ osc, ratio }) => {
      osc.frequency.setTargetAtTime(futBase * ratio, now, SMOOTH);
    });
    fut.lp.frequency.setTargetAtTime(lerp(580, 1280, spdNorm), now, SMOOTH);
    fut.out.gain.setTargetAtTime(env * 0.30, now, SMOOTH);

    // 03 Turbo Air — silent cruise (no noise drone!); pure RPM-drop random releases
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
    state.fadeSpeed = clamp(Number(kmh) || 95, 70, 120);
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
   * - AVAS / Future Synth: smooth 0 → 98 (fade-out!) → 0 km/h speed glide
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

      let spd = 0;
      if (t < 2.4) spd = lerp(0, 35, smooth(0, 2.4, t));
      else if (t < 4.8) spd = lerp(35, 70, smooth(2.4, 4.8, t));
      else if (t < 7.0) spd = lerp(70, 98, smooth(4.8, 7.0, t));
      else if (t < 9.2) spd = lerp(98, 0, smooth(7.0, 9.2, t));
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
      rpm: Math.round(state.rpm)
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

  global.VirtualDriveSound = {
    getState, onChange,
    setPower, togglePower,
    setPreset, setVolume, setFadeSpeed,
    setSpeed, setTelemetry,
    runDemo, stopDemo
  };
})(window);
