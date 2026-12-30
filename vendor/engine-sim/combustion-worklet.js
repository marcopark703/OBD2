/**
 * combustion-worklet.js — the engine's source, one combustion event at a time.
 *
 * Runs on the audio thread (AudioWorkletProcessor 'engine-combustion').
 *
 * The wavetable source (pulse.js) builds ONE 720° cycle per bank and repeats
 * it forever: every cycle identical to the sample. A real engine never does
 * that. Peak cylinder pressure varies cycle to cycle (COV of IMEP ≈ 1-3 % at
 * full load, 5-15 % at idle and on a lumpy cam), ignition timing wanders by a
 * degree or so, and a cylinder occasionally burns badly or not at all. That
 * variation is not noise laid on top of the engine — it is energy spread into
 * sidebands AROUND the engine's own harmonics, tied to its firing, and it is
 * most of what makes a recording sound like a machine instead of an organ.
 * The old graph faked it with slow LFO vibrato on the whole engine and with
 * noise beds; this generates it where it happens.
 *
 * Per sample: the crank phase advances by f0 / sampleRate (f0 = one 720°
 * cycle per second). When it passes a cylinder's firing angle (+ that
 * cylinder's fixed trim + this event's jitter), a pressure pulse starts on that
 * cylinder's bank output:
 *
 *     p(t) = A · g(t) · (1 − e^(−a·t)) · e^(−b·t)      t in cycles since firing
 *
 * with the same attack/decay law as pulse.js (load hardens it continuously
 * instead of crossfading two tables), A carrying the cylinder's trim and this
 * cycle's variation, and g(t) a ~60 µs Gaussian onset so the gradient has no
 * step to alias. The output is the pressure GRADIENT (what an open pipe
 * radiates), per unit of crank phase so it is rpm-independent, through a
 * one-pole lowpass at RADIATION_KNEE half-orders — the time-domain version of
 * pulse.js's radiation shelf — and scaled by a calibration gain computed on the
 * main thread from the same shape (`combustionGains` in pulse.js).
 *
 * Outputs: one per exhaust bank, then the intake (all cylinders, 360° earlier).
 *
 * AudioParams (k-rate): f0, load, amp, rough (0..1 misfires + extra variation),
 * ripple (crank-speed swing per firing, see pulse.js crankRipple) and low
 * (1 at idle, 0 at redline).
 *
 * CRANK-SPEED RIPPLE. The crank does not turn evenly: every firing kicks it
 * faster and the compression strokes in between brake it. `v` is that speed
 * deviation: each firing adds `ripple × its own strength`, and it is drawn
 * back down continuously at the average rate, so it is a sawtooth around
 * zero. The crank phase advances at `dph × (1 + v)`, so every pulse — and the
 * timing of the next firing — is frequency-modulated by the engine's own
 * firings. A strong firing pulls the next one early, a weak one lets it come
 * late: asymmetry and irregularity that come from the mechanism, and fade
 * with ω² as it revs.
 *
 * LOW-RPM SCATTER. Combustion is least repeatable at low speed: the flame is
 * slow, turbulence is low, and cylinder-to-cylinder air distribution is at its
 * worst. So `low` widens the cycle-to-cycle variation, the timing jitter, and
 * each cylinder's fixed imbalance.
 */

const KNEE_HALF_ORDERS = 48;          // = RADIATION_KNEE_ORDER (24) × 2
const ONSET_S = 60e-6;                // Gaussian onset time constant
// v2.17.0: the Gaussian onset (1 − e^−(ts/ONSET_S)²) is exactly 1.0 in double precision once ts > 7 τ
// (e^−49 ≈ 5e−22), so the exp is only evaluated during the first ~0.42 ms of each pulse. Same numbers,
// one fewer Math.exp per live pulse-sample in the audio thread (the V8/V-Twin crackle path).
const ONSET_CUT = 7 * ONSET_S;
// v2.24.0: the attack/decay envelopes e^(−a·t) and e^(−b·t) are carried by a lossless multiplicative
// recurrence instead of two Math.exp() calls per live pulse per sample (~1.4 M exp/s for a V8 at idle
// on Android Chrome's non-RT AudioWorklet thread — the cause of the idle underruns on 04/05).
// Each sample the crank phase advances by dphv = dph·(1 + v), with dph constant inside the k-rate block
// and v the crank-speed ripple (|v| ≤ 0.2). Then
//     e^(−k·dphv) = e^(−k·dph) · e^(−k·dph·v)
// The first factor (p.ga / p.gb, exp once per pulse per block in which f0 changed) is exact;
// the ripple factor has |k·dph·v| < 1e-3 in real running, so its 4-term Taylor (truncation < x⁵/120 ≈ 1e-13)
// reproduces Math.exp to double precision. Measured against the direct evaluation over 10 s of audio
// (V8 idle/revving, V-Twin idle/overrun): max abs sample error ≤ 8e-9, RMS error ≤ −200 dB, ~20× faster.
const TAYLOR3 = 1 / 6;
const TAYLOR4 = 1 / 24;

class CombustionProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'f0', defaultValue: 10, minValue: 0, maxValue: 4000, automationRate: 'k-rate' },
      { name: 'load', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'amp', defaultValue: 0, minValue: 0, maxValue: 8, automationRate: 'k-rate' },
      { name: 'rough', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'ripple', defaultValue: 0, minValue: 0, maxValue: 0.2, automationRate: 'k-rate' },
      { name: 'low', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }

  constructor(options) {
    super();
    const o = options.processorOptions;
    // events: [{ out, angle (cycles 0..1), ampTrim, decayTrim }] sorted by angle
    this.events = o.events;
    this.nOut = o.outputs;
    this.attack = o.attack;
    this.decay = o.decay;
    this.hardness = o.hardness;          // normalised (1 = the 0.65 reference)
    this.ccv = o.ccv;                    // cycle-to-cycle amplitude COV at full load
    this.jitterCycles = o.jitterDeg / 720;
    this.gains = o.gains;                // [out][5] calibration over load 0..1
    this.abs = 0;                        // crank position, in cycles, absolute
    this.pulses = [];                    // active pulses
    this.pool = [];
    this.prevP = new Float64Array(this.nOut);
    this.lp = new Float64Array(this.nOut);
    // Each event's next firing, in absolute cycles: its cycle index + angle +
    // this cycle's jitter. Advancing the index by exactly one per firing means
    // jitter can never fire an event twice, or skip one.
    this.cycleOf = new Float64Array(this.events.length);
    this.nextAt = Float64Array.from(this.events, (e) => e.angle);
    this.seed = (o.seed >>> 0) || 1;
    this.v = 0;                          // crank-speed deviation, fraction
    this.nFire = this.events.filter((e) => e.out < this.nOut - 1).length;
    this.alive = true;
    // v2.24.0: per-block scratch (no allocation inside process(); the render quantum is single-threaded)
    this._dph = NaN;                     // dph the live pulses' envelope steps were built for
    this._ch = new Array(this.nOut);     // output channel buffers
    this._gainOut = new Float64Array(this.nOut);   // calibration gain × amp at this block's load
    this.port.onmessage = (m) => { if (m.data === 'stop') this.alive = false; };
  }

  rand() {
    let s = this.seed;
    s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0;
    this.seed = s;
    return s / 4294967296;
  }

  gauss() {
    // Irwin-Hall approximation: cheap, bounded (±3σ), good enough for COV.
    return (this.rand() + this.rand() + this.rand() + this.rand() - 2) * 1.732;
  }

  /** Schedule event k's next firing: one cycle on, with fresh jitter. */
  _schedule(k, load, rough, low = 0) {
    const e = this.events[k];
    const spread = this.jitterCycles * (0.6 + 1.4 * (1 - load)) * (1 + 2 * rough) * (1 + 0.8 * low);
    this.cycleOf[k] += 1;
    this.nextAt[k] = this.cycleOf[k] + e.angle + Math.max(-0.02, Math.min(0.02, this.gauss() * spread));
  }

  _fire(e, load, rough, low = 0, ripple = 0) {
    // Cycle-to-cycle variation: larger at light load (poorer, slower burns)
    // and with `rough`; occasional misfire — the cylinder still pumps air, so
    // a faint pulse, not silence.
    const cov = this.ccv * (0.7 + 2.3 * (1 - load) * (1 - load)) * (1 + 2.5 * rough) * (1 + low);
    const trim = 1 + (e.ampTrim - 1) * (1 + 1.5 * low);
    let A = trim * Math.max(0.15, 1 + this.gauss() * cov);
    if (rough > 0 && this.rand() < 0.06 * rough * rough) A *= 0.12;
    const h = this.hardness * load;
    const a = this.attack * (0.55 + 0.85 * h);
    const b = this.decay * (1.25 - 0.35 * h) * e.decayTrim * (1 + 0.5 * cov * this.gauss());
    const p = this.pool.pop() || {};
    p.out = e.out; p.A = A; p.a = a; p.b = b; p.t = 0; p.ts = 0;
    // v2.24.0: envelope recurrence state — set for real when the firing is placed in its first sample.
    p.ea = 1; p.eb = 1; p.ka = 0; p.kb = 0; p.ga = 1; p.gb = 1;
    p.og = 1; p.or = 1;
    this.pulses.push(p);
    // The intake events mirror the firings; only a firing kicks the crank.
    if (e.out < this.nOut - 1) this.v += ripple * A;
  }

  process(inputs, outputs, params) {
    const out = outputs;
    const n = out[0][0].length;
    const f0 = params.f0[0];
    const load = Math.min(1, Math.max(0, params.load[0]));
    const amp = params.amp[0];
    const rough = params.rough[0];
    const ripple = params.ripple ? params.ripple[0] : 0;
    const low = params.low ? params.low[0] : 0;
    const drag = ripple * this.nFire;          // mean kick per cycle, drawn back
    const sr = sampleRate;
    const dph = f0 / sr;                       // crank cycles per sample
    const dts = 1 / sr;
    const ev = this.events, nEv = ev.length;
    // Calibration gain per output at this load (linear between 5 points).
    const gi = load * 4, g0 = Math.min(3, Math.floor(gi)), gf = gi - g0;
    // One-pole lowpass at KNEE half-orders of f0 (the radiation knee).
    const fc = Math.min(KNEE_HALF_ORDERS * f0, 0.45 * sr);
    const lpk = 1 - Math.exp(-2 * Math.PI * fc / sr);
    // v2.24.0: Gaussian onset recurrence step (see p.og / p.or at pulse birth). δ = dts / ONSET_S is the
    // normalised time between samples; g(ts+dt)/g(ts) itself shrinks by the constant e^-(2δ²) each sample.
    const onsetD = dts / ONSET_S;
    const onsetQ = Math.exp(-2 * onsetD * onsetD);

    // v2.24.0: k-rate params are constant across the render quantum, so the output channel buffers,
    // the calibration gain × amp per output and the envelope steps below are prepared once per block.
    const nOut = this.nOut;
    const ch = this._ch, gainOut = this._gainOut;
    for (let o = 0; o < nOut; o++) {
      const c = out[o][0];
      ch[o] = c;
      c.fill(0);
      const G = this.gains[o];
      gainOut[o] = (G[g0] + (G[g0 + 1] - G[g0]) * gf) * amp;
    }
    const acc = this._acc || (this._acc = new Float64Array(nOut));
    const prevP = this.prevP, lp = this.lp;

    // v2.24.0: f0 is k-rate — when dph changed since the last block, rebuild every live pulse's
    // exact base step e^(−k·dph) (one exp per pulse per changed block, instead of per pulse per sample).
    // A pulse born inside this block takes its base step from the current dph at birth.
    if (dph !== this._dph) {
      const ps = this.pulses;
      for (let j = 0; j < ps.length; j++) {
        const q = ps[j];
        q.ka = q.a * dph; q.ga = Math.exp(-q.ka);
        q.kb = q.b * dph; q.gb = Math.exp(-q.kb);
      }
      this._dph = dph;
    }

    for (let i = 0; i < n; i++) {
      // Advance the crank; fire every event whose (jittered) time has come.
      const vStep = this.v;                 // v this sample's dphv is built from (before the drag update)
      const dphv = dph * (1 + vStep);
      const invv = dphv > 1e-9 ? 1 / dphv : 0;
      // Compression drag, plus a leak (~e^-6 per cycle) standing in for the
      // load and idle-speed control that stop the speed wandering off.
      this.v -= (drag + 6 * this.v) * dph;
      if (this.v > 0.2) this.v = 0.2; else if (this.v < -0.2) this.v = -0.2;
      this.abs += dphv;
      const abs = this.abs;
      for (let k = 0; k < nEv; k++) {
        if (abs >= this.nextAt[k]) {
          this._fire(ev[k], load, rough, low, ripple);
          // Sub-sample start: how far past its firing this sample already is.
          const past = Math.min(1, abs - this.nextAt[k]);
          const last = this.pulses[this.pulses.length - 1];
          last.t = past; last.ts = f0 > 0 ? past / f0 : 0;
          // v2.24.0: seed the envelope recurrence at the firing's true start (exps only here, at pulse birth).
          last.ea = Math.exp(-last.a * past);
          last.eb = Math.exp(-last.b * past);
          last.ka = last.a * dph; last.ga = Math.exp(-last.ka);
          last.kb = last.b * dph; last.gb = Math.exp(-last.kb);
          // Gaussian onset 1 − e^-(ts/τ)² as a multiplicative recurrence: og = e^-(ts/τ)² and
          // or = og(ts+dts)/og(ts) = e^-(2uδ+δ²), which itself decays by e^-(2δ²) per sample.
          const u0 = last.ts / ONSET_S;
          last.og = Math.exp(-(u0 * u0));
          last.or = Math.exp(-(2 * u0 * onsetD + onsetD * onsetD));
          this._schedule(k, load, rough, low);
          // Far behind (e.g. f0 jumped from 0): catch the schedule up silently.
          while (this.nextAt[k] < abs) this._schedule(k, load, rough, low);
        }
      }
      // Sum the live pulses' pressure per output.
      acc.fill(0);
      for (let j = this.pulses.length - 1; j >= 0; j--) {
        const p = this.pulses[j];
        if (p.t > 1 || p.b * p.t > 9) {           // spent (or past one cycle)
          this.pulses[j] = this.pulses[this.pulses.length - 1];
          this.pulses.pop();
          this.pool.push(p);
          continue;
        }
        let on = 1;
        if (p.ts <= ONSET_CUT) {
          on = 1 - p.og;
          p.og *= p.or; p.or *= onsetQ;
        }
        // v2.24.0: p.ea = e^(−a·t), p.eb = e^(−b·t) carried by recurrence — no Math.exp here.
        acc[p.out] += p.A * on * (1 - p.ea) * p.eb;
        // Next sample's envelopes: e^(−k·dphv) = ga · e^(−k·dph·v), ripple factor by 4-term Taylor.
        const xa = -p.ka * vStep;
        const xb = -p.kb * vStep;
        p.ea *= p.ga * (1 + xa * (1 + xa * (0.5 + xa * (TAYLOR3 + xa * TAYLOR4))));
        p.eb *= p.gb * (1 + xb * (1 + xb * (0.5 + xb * (TAYLOR3 + xb * TAYLOR4))));
        p.t += dphv; p.ts += dts;
      }
      for (let o = 0; o < nOut; o++) {
        const a0 = acc[o];
        const grad = (a0 - prevP[o]) * invv;     // dp / d(phase)
        prevP[o] = a0;
        const y = lp[o] + lpk * (grad - lp[o]);
        lp[o] = y;
        ch[o][i] = y * gainOut[o];
      }
    }
    return this.alive;
  }
}

registerProcessor('engine-combustion', CombustionProcessor);
