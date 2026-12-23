/* NOCAN Virtual Drive Sound Engine — OBD2 Dashboard Module (v1.0)
 * Pure Web Audio API synthesis · 0 external audio files · 140ms smooth interpolation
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

  const PROFILES = {
    diesel: {
      label: 'DIESEL TURBO',
      rpmMin: 700, rpmMax: 2200, idle: 800,
      boostMin: -0.2, boostMax: 1.1, boostEnabled: true,
      peakRpm: 1980, peakLoad: 92, peakBoost: 1.0, decelRpm: 1250
    },
    gasTurbo: {
      label: 'GASOLINE TURBO',
      rpmMin: 700, rpmMax: 4500, idle: 780,
      boostMin: -0.5, boostMax: 1.2, boostEnabled: true,
      peakRpm: 4200, peakLoad: 95, peakBoost: 1.05, decelRpm: 1900
    },
    gasNA: {
      label: 'GASOLINE NA',
      rpmMin: 700, rpmMax: 4500, idle: 750,
      boostMin: 0, boostMax: 1.0, boostEnabled: false,
      peakRpm: 4200, peakLoad: 95, peakBoost: 0, decelRpm: 1850
    }
  };

  function loadPref(key, fallback) {
    try {
      const v = localStorage.getItem('vsound_' + key);
      return v === null ? fallback : v;
    } catch (_) { return fallback; }
  }
  function savePref(key, val) {
    try { localStorage.setItem('vsound_' + key, String(val)); } catch (_) {}
  }

  const state = {
    power: false,
    preset: PROFILES[loadPref('profile', 'diesel')] ? loadPref('preset', 'glide') : 'glide',
    profile: PROFILES[loadPref('profile', 'diesel')] ? loadPref('profile', 'diesel') : 'diesel',
    idleMute: loadPref('idleMute', 'true') !== 'false',
    volume: clamp(parseFloat(loadPref('volume', '0.7')) || 0.7, 0, 1),
    rpm: 800,
    load: 20,
    boost: 0
  };
  if (!['glide', 'future', 'turbo', 'iconic'].includes(state.preset)) state.preset = 'glide';

  let ctx = null, master = null, limiter = null, bovBus = null;
  let glide = null, fut = null, tur = null, iconic = null;
  let whiteBuf = null, brownBuf = null, burstBuf = null;
  let boostPrev = 0, bovArmed = false, lastBovAt = 0, lastApplyT = 0;
  let demoTimer = null, demoStart = 0, demoReleased = false;
  let onStatusChange = null;

  function createNoiseBuffer(type, seconds) {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * seconds);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (type === 'white') d[i] = w;
      else { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    }
    let sum = 0;
    for (let i = 0; i < len; i++) sum += d[i] * d[i];
    const scale = 0.22 / (Math.sqrt(sum / len) || 1);
    for (let i = 0; i < len; i++) d[i] = clamp(d[i] * scale, -0.95, 0.95);
    const fade = Math.floor(sr * 0.12), start = len - fade;
    for (let i = 0; i < fade; i++) {
      const t = i / (fade - 1);
      d[start + i] = d[start + i] * Math.cos(t * Math.PI / 2) + d[i] * Math.sin(t * Math.PI / 2);
    }
    return buf;
  }

  function saturationCurve(k) {
    const n = 1024, curve = new Float32Array(n), norm = Math.tanh(k);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      curve[i] = Math.tanh(k * x) / norm;
    }
    return curve;
  }

  function noiseSource(buf) {
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true; src.start();
    return src;
  }

  function buildGlide() {
    const bus = ctx.createGain(); bus.gain.value = 0; bus.connect(master);
    const out = ctx.createGain(); out.gain.value = 0; out.connect(bus);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.7;
    lp.connect(out);
    const layers = [0, 1, 2, 3].map(() => {
      const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = 110;
      const g = ctx.createGain(); g.gain.value = 0;
      osc.connect(g); g.connect(lp); osc.start();
      return { osc, g };
    });
    const bodyOsc = ctx.createOscillator(); bodyOsc.type = 'triangle'; bodyOsc.frequency.value = 82;
    const bodySub = ctx.createOscillator(); bodySub.type = 'sine'; bodySub.frequency.value = 55;
    const bodyLP = ctx.createBiquadFilter(); bodyLP.type = 'lowpass'; bodyLP.frequency.value = 320; bodyLP.Q.value = 1.0;
    const bodyGain = ctx.createGain(); bodyGain.gain.value = 0;
    const subGain = ctx.createGain(); subGain.gain.value = 0.45;
    bodyOsc.connect(bodyLP); bodyLP.connect(bodyGain);
    bodySub.connect(subGain); subGain.connect(bodyGain);
    bodyGain.connect(out);
    bodyOsc.start(); bodySub.start();
    glide = { bus, out, lp, layers, bodyOsc, bodySub, bodyLP, bodyGain };
  }

  function buildFuture() {
    const bus = ctx.createGain(); bus.gain.value = 0; bus.connect(master);
    const out = ctx.createGain(); out.gain.value = 0; out.connect(bus);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400; lp.Q.value = 0.9; lp.connect(out);
    const shaper = ctx.createWaveShaper(); shaper.curve = saturationCurve(1.8); shaper.oversample = '2x'; shaper.connect(lp);
    const drive = ctx.createGain(); drive.gain.value = 1; drive.connect(shaper);
    const mix = ctx.createGain(); mix.gain.value = 0.30; mix.connect(drive);
    const defs = [
      ['sine', 1, 0.55, 0],
      ['sawtooth', 1, 0.34, -5],
      ['sawtooth', 1.5, 0.30, 5],
      ['sawtooth', 2, 0.20, 8],
      ['triangle', 3, 0.11, -4],
      ['sine', 4, 0.06, 0]
    ];
    const voices = defs.map(([type, ratio, gain, cents]) => {
      const osc = ctx.createOscillator();
      osc.type = type; osc.frequency.value = 55; osc.detune.value = cents;
      const g = ctx.createGain(); g.gain.value = gain;
      osc.connect(g); g.connect(mix); osc.start();
      return { osc, ratio };
    });
    fut = { bus, out, lp, drive, mix, voices };
  }

  function buildTurbo() {
    const bus = ctx.createGain(); bus.gain.value = 0; bus.connect(master);
    const engLP = ctx.createBiquadFilter(); engLP.type = 'lowpass'; engLP.frequency.value = 280; engLP.Q.value = 0.8;
    const engGain = ctx.createGain(); engGain.gain.value = 0;
    noiseSource(brownBuf).connect(engLP); engLP.connect(engGain); engGain.connect(bus);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 1.6;
    const whineNoise = ctx.createGain(); whineNoise.gain.value = 0;
    noiseSource(whiteBuf).connect(bp); bp.connect(whineNoise); whineNoise.connect(bus);
    const sineGain = ctx.createGain(); sineGain.gain.value = 0; sineGain.connect(bus);
    const whistles = [0, 7].map((cents) => {
      const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = 1100; osc.detune.value = cents;
      osc.connect(sineGain); osc.start();
      return osc;
    });
    tur = { bus, engLP, engGain, bp, whineNoise, sineGain, whistles };
  }

  function buildIconic() {
    const bus = ctx.createGain(); bus.gain.value = 0; bus.connect(master);
    const out = ctx.createGain(); out.gain.value = 0; out.connect(bus);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320; lp.Q.value = 0.85;
    lp.connect(out);
    const defs = [
      ['sine', 1.0, 0.42, 0],
      ['triangle', 1.0, 0.24, -8],
      ['triangle', 1.0, 0.24, 8],
      ['triangle', 1.5, 0.22, -6],
      ['sine', 2.0, 0.20, 6],
      ['triangle', 2.25, 0.14, 10],
      ['sine', 3.0, 0.08, -4]
    ];
    const voices = defs.map(([type, ratio, gain, cents]) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = 65.4; o.detune.value = cents;
      const g = ctx.createGain(); g.gain.value = gain;
      o.connect(g); g.connect(lp); o.start();
      return { o, ratio, g, baseGain: gain };
    });
    iconic = { bus, out, lp, voices };
  }

  function initAudio() {
    const AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return false;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch (_) { return false; }
    whiteBuf = createNoiseBuffer('white', 2);
    brownBuf = createNoiseBuffer('brown', 3);
    burstBuf = createNoiseBuffer('white', 1.6);
    master = ctx.createGain(); master.gain.value = 0;
    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8; limiter.knee.value = 8; limiter.ratio.value = 8;
    limiter.attack.value = 0.003; limiter.release.value = 0.18;
    bovBus = ctx.createGain(); bovBus.gain.value = 1;
    master.connect(limiter); limiter.connect(ctx.destination);
    bovBus.connect(master);
    buildGlide(); buildFuture(); buildTurbo(); buildIconic();
    boostPrev = state.boost; bovArmed = state.boost >= 0.4;
    return true;
  }

  function applyAudio(rpmOverride, loadOverride, boostOverride) {
    if (!ctx || ctx.state !== 'running') return;
    const rpm = typeof rpmOverride === 'number' ? rpmOverride : state.rpm;
    const load = typeof loadOverride === 'number' ? loadOverride : state.load;
    const boost = typeof boostOverride === 'number' ? boostOverride : state.boost;
    const p = PROFILES[state.profile];
    const t = ctx.currentTime;
    const st = (param, value) => param.setTargetAtTime(value, t, SMOOTH);

    const rr = clamp((rpm - p.rpmMin) / (p.rpmMax - p.rpmMin), 0, 1);
    const lnRaw = clamp(load / 100, 0, 1);
    const ln = smooth(0.18, 0.92, lnRaw);
    const bEff = p.boostEnabled ? boost : lnRaw * 0.75;
    const bN = clamp(bEff / 1.0, 0, 1.15);
    const gate = state.idleMute ? smooth(p.idle, p.idle + 200, rpm) : 1;

    st(master.gain, state.power ? Math.pow(state.volume, 1.4) * 0.92 : 0);

    // 1) Electric Glide
    const phaseBase = rr * 2.2;
    for (let k = 0; k < glide.layers.length; k++) {
      const pos = (phaseBase + k) % 4;
      const bell = Math.exp(-Math.pow((pos - 1.65) / 1.12, 2));
      st(glide.layers[k].osc.frequency, 58 * Math.pow(2, pos));
      st(glide.layers[k].g.gain, bell * (0.16 + 0.16 * ln));
    }
    st(glide.lp.frequency, 420 + 1350 * ln + 380 * rr);
    const bf = 52 * Math.pow(2, rr * 1.15);
    st(glide.bodyOsc.frequency, bf * 1.5);
    st(glide.bodySub.frequency, bf);
    st(glide.bodyLP.frequency, 150 + 520 * ln + 160 * rr);
    st(glide.bodyGain.gain, 0.10 + 0.42 * ln + 0.12 * rr);
    st(glide.out.gain, gate * (0.18 + 0.45 * rr + 0.36 * ln));
    st(glide.bus.gain, state.preset === 'glide' ? 1 : 0);

    // 2) Future Synth (LOAD 60% · RPM 2,000 cap, matched level)
    const rrFut = clamp((rpm - p.rpmMin) / Math.max(1, 2000 - p.rpmMin), 0, 1);
    const lnFut = smooth(0.15, 1.0, clamp(load / 60, 0, 1));
    const f0 = 52 * Math.pow(2, rrFut * 1.45);
    for (const v of fut.voices) st(v.osc.frequency, f0 * v.ratio);
    st(fut.lp.frequency, 190 + 780 * lnFut + 260 * rrFut);
    st(fut.lp.Q, 0.9 + 0.65 * lnFut);
    st(fut.drive.gain, 1.0 + 0.55 * lnFut);
    st(fut.out.gain, gate * (0.11 + 0.30 * Math.pow(rrFut, 0.85) + 0.14 * lnFut));
    st(fut.bus.gain, state.preset === 'future' ? 1 : 0);

    // 3) Turbo & BOV
    const bWhistle = smooth(0.25, 1.0, bN);
    st(tur.bp.frequency, 900 + 1900 * rr + 2800 * bWhistle);
    st(tur.bp.Q, 1.3 + 3.0 * bWhistle);
    st(tur.whineNoise.gain, gate * (0.15 + 0.65 * rr + 2.6 * Math.pow(bWhistle, 1.3)));
    const wf = 1050 + 1850 * rr + 1900 * bWhistle;
    for (const o of tur.whistles) st(o.frequency, wf);
    st(tur.sineGain.gain, gate * (0.015 + 0.14 * Math.pow(bWhistle, 1.25) + 0.03 * rr));
    st(tur.engLP.frequency, 190 + 460 * rr + 140 * ln);
    st(tur.engGain.gain, gate * (0.10 + 0.36 * rr + 0.14 * ln));
    st(tur.bus.gain, state.preset === 'turbo' ? 1 : 0);

    // 4) Iconic Score (Hans Zimmer × BMW)
    const icf = 58 * Math.pow(2, rr * 0.92);
    for (const v of iconic.voices) {
      st(v.o.frequency, icf * v.ratio);
      const swell = v.ratio >= 2.0 ? (0.28 + 0.95 * ln) : (0.65 + 0.45 * ln);
      st(v.g.gain, v.baseGain * swell);
    }
    st(iconic.lp.frequency, 220 + 1350 * Math.pow(ln, 1.1) + 280 * rr);
    st(iconic.out.gain, gate * (0.20 + 0.46 * rr + 0.38 * ln));
    st(iconic.bus.gain, state.preset === 'iconic' ? 1 : 0);
  }

  function fireBOV(strength) {
    if (!ctx || ctx.state !== 'running' || !burstBuf) return false;
    const s = clamp(typeof strength === 'number' ? strength : 1, 0.55, 1.2);
    const now = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = burstBuf;
    const offset = Math.random() * (burstBuf.duration - 1.1);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.4;
    bp.frequency.setValueAtTime(5200 + 800 * s, now);
    bp.frequency.exponentialRampToValueAtTime(1650, now + 0.48);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 650; hp.Q.value = 0.5;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(1.85 * s, now + 0.012);
    env.gain.exponentialRampToValueAtTime(0.8 * s, now + 0.09);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.82);
    const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 27 + Math.random() * 8;
    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(0.22 * s, now);
    lfoGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);
    lfo.connect(lfoGain); lfoGain.connect(env.gain);
    src.connect(bp); bp.connect(hp); hp.connect(env); env.connect(bovBus);
    src.start(now, offset, 0.95); lfo.start(now);
    src.stop(now + 0.92); lfo.stop(now + 0.92);
    src.onended = () => { try { src.disconnect(); bp.disconnect(); hp.disconnect(); env.disconnect(); lfoGain.disconnect(); } catch (_) {} };
    lastBovAt = performance.now();
    bovArmed = false;
    return true;
  }

  function detectBoostDrop(boost, dt) {
    if (!PROFILES[state.profile].boostEnabled) { boostPrev = boost; return; }
    const delta = boost - boostPrev;
    const rate = dt > 0 ? delta / dt : 0;
    const now = performance.now();
    if (state.power && state.preset === 'turbo' && bovArmed && boostPrev >= 0.4 && delta <= -0.14 && rate <= -1.2 && now - lastBovAt > 420) {
      fireBOV(0.7 + boostPrev * 0.35);
    }
    if (boost >= 0.42) bovArmed = true;
    boostPrev = boost;
  }

  function emit() { if (typeof onStatusChange === 'function') onStatusChange(Object.assign({}, state)); }

  async function powerOn() {
    if (!ctx && !initAudio()) return false;
    state.power = true;
    boostPrev = state.boost; bovArmed = state.boost >= 0.4;
    try { if (ctx.state !== 'running') await ctx.resume(); } catch (_) {}
    applyAudio();
    emit();
    return true;
  }

  function powerOff() {
    state.power = false;
    stopDemo();
    if (ctx && ctx.state === 'running') {
      master.gain.setTargetAtTime(0, ctx.currentTime, SMOOTH);
      const c = ctx;
      setTimeout(() => { if (!state.power && c.state === 'running') c.suspend().catch(() => {}); }, 950);
    }
    emit();
  }

  function stopDemo() {
    if (demoTimer) { clearInterval(demoTimer); demoTimer = null; }
  }

  async function runDemo(onDone) {
    stopDemo();
    if (!state.power) await powerOn();
    const p = PROFILES[state.profile];
    demoStart = performance.now();
    demoReleased = false;
    demoTimer = setInterval(() => {
      const e = (performance.now() - demoStart) / 1000;
      let r, l, b;
      if (e < 1.8) {
        const k = smooth(0, 1, e / 1.8);
        r = lerp(p.idle, p.peakRpm, k);
        l = lerp(20, p.peakLoad, k);
        b = lerp(0, p.peakBoost, k);
      } else if (e < 1.98) {
        if (!demoReleased) {
          demoReleased = true;
          if (p.boostEnabled && state.preset === 'turbo') fireBOV(1.0);
        }
        const kd = Math.pow(clamp((e - 1.8) / 0.18, 0, 1), 0.55);
        r = lerp(p.peakRpm, p.decelRpm, kd);
        l = lerp(p.peakLoad, 15, kd);
        b = lerp(p.peakBoost, p.boostMin * 0.5, kd);
      } else if (e < 3.4) {
        const k = 1 - Math.pow(1 - clamp((e - 1.98) / 1.42, 0, 1), 2);
        r = lerp(p.decelRpm, p.idle, k);
        l = lerp(15, 20, k);
        b = lerp(p.boostMin * 0.5, 0, k);
      } else {
        stopDemo();
        applyAudio(p.idle, 20, 0);
        if (typeof onDone === 'function') onDone();
        return;
      }
      applyAudio(r, l, b);
    }, 45);
  }

  global.VirtualDriveSound = {
    PROFILES,
    getState: () => Object.assign({}, state),
    onChange: (fn) => { onStatusChange = fn; },
    powerOn,
    powerOff,
    togglePower: () => (state.power ? powerOff() : powerOn()),
    setPreset: (id) => {
      if (!['glide', 'future', 'turbo', 'iconic'].includes(id)) return;
      state.preset = id; savePref('preset', id); applyAudio(); emit();
    },
    setProfile: (id) => {
      if (!PROFILES[id]) return;
      state.profile = id; savePref('profile', id); applyAudio(); emit();
    },
    setVolume: (v) => {
      state.volume = clamp(v, 0, 1); savePref('volume', state.volume);
      if (ctx && ctx.state === 'running') {
        master.gain.setTargetAtTime(state.power ? Math.pow(state.volume, 1.4) * 0.92 : 0, ctx.currentTime, SMOOTH);
      }
      emit();
    },
    setIdleMute: (on) => {
      state.idleMute = !!on; savePref('idleMute', state.idleMute); applyAudio(); emit();
    },
    setTelemetry: (rpm, load, boost) => {
      state.rpm = Number.isFinite(Number(rpm)) ? Number(rpm) : 0;
      state.load = Number.isFinite(Number(load)) ? Number(load) : 0;
      state.boost = Number.isFinite(Number(boost)) ? Number(boost) : 0;
      if (!state.power || demoTimer) return;
      const now = performance.now();
      const dt = lastApplyT ? Math.min(0.25, (now - lastApplyT) / 1000) : 0.05;
      if (now - lastApplyT < 35) return;
      lastApplyT = now;
      applyAudio();
      detectBoostDrop(state.boost, dt);
    },
    runDemo,
    stopDemo
  };
})(window);
