/* OBD2 Virtual Drive Sound Engine — v2.0 (Speed + Accel AVAS Edition)
 * Pure Web Audio API · 115Hz HPF (zero cabin resonance) · Android/BT wakeup kick
 * Driven purely by Speed (km/h) & Accel (Δv), fading cleanly out at 80–100 km/h.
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
    accel: 0
  };

  let ctx = null, hpf = null, master = null, limiter = null;
  let avas = null, fut = null, tAir = null;
  let airBuf = null, burstBuf = null;
  let prevSpeed = 0, prevTime = 0, smoothAccel = 0;
  let armRelease = false, lastReleaseAt = 0, lastApplyT = 0;
  let demoTimer = null, demoStart = 0;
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

  function kickAudio() {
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

  /* 01 AVAS Space — parking-lot EV spaceship hum (zero sub-bass below 115Hz) */
  function buildAvas() {
    const bus = ctx.createGain(); bus.gain.value = 0; bus.connect(hpf);
    const out = ctx.createGain(); out.gain.value = 0; out.connect(bus);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1150; lp.Q.value = 0.7;
    lp.connect(out);
    const defs = [
      ['sine', 1.0, 0.42, -5],
      ['sine', 1.0, 0.42, 5],
      ['triangle', 1.5, 0.19, 0],
      ['sine', 2.0, 0.11, 7]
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
    const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 3.2;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.04;
    lfo.connect(lfoGain); lfoGain.connect(out.gain); lfo.start();
    avas = { bus, out, lp, oscs, lfo };
  }

  /* 02 Future Synth — benchmark loudness, remapped to Speed + Accel */
  function buildFuture() {
    const bus = ctx.createGain(); bus.gain.value = 0; bus.connect(hpf);
    const out = ctx.createGain(); out.gain.value = 0; out.connect(bus);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 1.1;
    lp.connect(out);
    const defs = [
      ['sawtooth', 1.0, 0.24, -6],
      ['sawtooth', 1.0, 0.24, 6],
      ['triangle', 1.5, 0.20, 0],
      ['sine', 2.0, 0.09, 0]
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

  function triggerAirRelease(strength) {
    if (!ctx || !tAir) return;
    const now = ctx.currentTime;
    if (now - lastReleaseAt < 0.75) return;
    lastReleaseAt = now;

    const src = ctx.createBufferSource();
    src.buffer = burstBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2.6;
    bp.frequency.setValueAtTime(lerp(1800, 3200, strength), now);
    bp.frequency.exponentialRampToValueAtTime(620, now + 0.42);

    const g = ctx.createGain();
    const peak = clamp(0.18 + strength * 0.24, 0.14, 0.42);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);

    src.connect(bp); bp.connect(g); g.connect(tAir.bus);
    src.start(now);
    src.stop(now + 0.5);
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
    const acc = state.accel; // km/h per second
    const accNorm = smooth(0.5, 11.0, acc);
    const spdNorm = clamp(spd / 80, 0, 1);
    const env = speedEnvelope(spd);

    const active = state.power || demoTimer !== null;
    const mTarget = active ? state.volume * 0.56 : 0; // calibrated to Future Synth level
    master.gain.setTargetAtTime(mTarget, now, active ? 0.08 : 0.12);

    // Preset routing
    avas.bus.gain.setTargetAtTime(state.preset === 'avas' ? 1 : 0, now, 0.12);
    fut.bus.gain.setTargetAtTime(state.preset === 'future' ? 1 : 0, now, 0.12);
    tAir.bus.gain.setTargetAtTime(state.preset === 'turboAir' ? 1 : 0, now, 0.12);

    // 01 AVAS Space (warm EV parking-lot hum + subtle pitch glide)
    const avasBase = lerp(185, 365, Math.pow(spdNorm, 0.8)) + accNorm * 58;
    avas.oscs.forEach(({ osc, ratio }) => {
      osc.frequency.setTargetAtTime(avasBase * ratio, now, SMOOTH);
    });
    avas.lp.frequency.setTargetAtTime(lerp(680, 1480, clamp(spdNorm * 0.7 + accNorm * 0.5, 0, 1)), now, SMOOTH);
    avas.lfo.frequency.setTargetAtTime(lerp(2.4, 5.2, spdNorm), now, 0.25);
    avas.out.gain.setTargetAtTime(env * (0.28 + 0.14 * accNorm), now, SMOOTH);

    // 02 Future Synth (benchmark loudness · crisp sci-fi glide on speed + accel)
    const futBase = lerp(155, 310, Math.pow(spdNorm, 0.85)) + accNorm * 52;
    fut.oscs.forEach(({ osc, ratio }) => {
      osc.frequency.setTargetAtTime(futBase * ratio, now, SMOOTH);
    });
    fut.lp.frequency.setTargetAtTime(lerp(560, 1320, clamp(spdNorm * 0.65 + accNorm * 0.55, 0, 1)), now, SMOOTH);
    fut.out.gain.setTargetAtTime(env * (0.24 + 0.16 * accNorm), now, SMOOTH);

    // 03 Turbo Air (sparse spool breath only while accelerating + crisp release psshh!)
    const breathLevel = env * smooth(2.2, 12.0, acc) * 0.24;
    tAir.breathBP.frequency.setTargetAtTime(lerp(1300, 2900, accNorm), now, 0.11);
    tAir.breathGain.gain.setTargetAtTime(breathLevel, now, 0.1);

    if (active && state.preset === 'turboAir') {
      if (acc > 3.5 && spd > 10) armRelease = true;
      if (armRelease && acc < -0.6) {
        triggerAirRelease(clamp((-acc) / 8, 0.25, 1));
        armRelease = false;
      }
    }
  }

  function setSpeed(speedKmh) {
    if (demoTimer !== null) return;
    const nowMs = performance.now();
    const s = clamp(Number(speedKmh) || 0, 0, 240);
    if (prevTime > 0) {
      const dt = clamp((nowMs - prevTime) / 1000, 0.05, 1.0);
      const rawAcc = clamp((s - prevSpeed) / dt, -25, 25);
      smoothAccel = lerp(smoothAccel, rawAcc, 0.35);
    }
    prevSpeed = s;
    prevTime = nowMs;
    state.speed = s;
    state.accel = smoothAccel;
    apply(false);
  }

  function setTelemetry(rpm, load, boost, speed) {
    if (typeof speed === 'number') setSpeed(speed);
  }

  function setPower(on) {
    state.power = !!on;
    if (state.power) ensureAudio();
    apply(true);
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

  /* Demo sweep: 0 → 35 (parking lot) → 65 (accel) → 98 (highway fade-out!) → 25 (decel air release!) → 0 */
  function runDemo(onDone) {
    ensureAudio();
    stopDemo();
    demoStart = performance.now();
    armRelease = false;
    let lastDemoSpd = 0;

    demoTimer = setInterval(() => {
      const t = (performance.now() - demoStart) / 1000;
      let spd = 0;
      if (t < 2.2) spd = lerp(0, 32, smooth(0, 2.2, t));
      else if (t < 4.5) spd = lerp(32, 68, smooth(2.2, 4.5, t));
      else if (t < 6.8) spd = lerp(68, 98, smooth(4.5, 6.8, t));
      else if (t < 8.4) spd = lerp(98, 22, smooth(6.8, 8.4, t));
      else if (t < 9.8) spd = lerp(22, 0, smooth(8.4, 9.8, t));
      else {
        stopDemo();
        state.speed = 0; state.accel = 0;
        apply(true);
        if (typeof onDone === 'function') onDone();
        return;
      }
      const rawAcc = (spd - lastDemoSpd) / 0.04;
      lastDemoSpd = spd;
      state.speed = spd;
      state.accel = rawAcc;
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
      accel: Number(state.accel.toFixed(1))
    };
  }

  function onChange(fn) {
    if (typeof fn === 'function') listeners.add(fn);
    return () => listeners.delete(fn);
  }

  global.VirtualDriveSound = {
    getState, onChange,
    setPower, togglePower,
    setPreset, setVolume, setFadeSpeed,
    setSpeed, setTelemetry,
    runDemo, stopDemo
  };
})(window);
