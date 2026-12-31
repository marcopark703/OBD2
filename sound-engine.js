/* OBD2 Virtual Drive Sound Engine — v2.26.1 (항속 변주·01 바람 감쇄·03 삐익 수정·06 대기 멜로디; v2.26.0 사운드 디자인·레벨 유지)
 * Pure Web Audio API · 72Hz master sub-cut HPF (keeps warm Taycan bodySub for 01 & 03; Deep Horizon has its own 62 Hz)
 * 01 Electric Glide: original NOCAN Taycan 58Hz Shepard Tone + bodySub/5th + inverse wobble
 * 02 Deep Horizon (preset 'future', v2.22.0): THX Deep Note-inspired real-time choir bloom (ported from scratch/thx-choir/gen.py)
 *    6 voices × dual detune (12 oscillators, choir harmonics 1..7), individual 3.8–5.2 Hz ±5.5c vibrato, and a
 *    THX micro-detune spread that converges with speed (±16c → ±2.4c at 70+ km/h). Speed climbs an ASCENDING
 *    chord progression (idle/Dm9 0–35 → Em9 35–60 → F#m11 60–80 → Gmaj9 80–100 → A6/9 100+, every voice rises
 *    or holds). Idle 0–10 km/h = only the two LOWER voices v0 D3 + v1 A3 (warm, quiet); v2–v5 open 10–24 km/h
 *    ('웅' bloom); above 100 km/h only the top two float softly (airy Ooh); decel = upper voices cut, lower three
 *    carry the descending chord. Cruise (steady speed) = endless random jazz/bossa chord loop on the locked zone
 *    root (every 3.5 s since v2.26.1, never the same twice in a row, no reset dip). Real-time Ooh ↔ Aah formant crossfade per channel,
 *    cathedral stereo tail (4 cross-fed taps), own 62 Hz HPF.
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
 * v2.19.0: driver feedback (2026-12-29 evening, in-car, 02 Deep Horizon):
 *          - idle 0–10 km/h (was 0–15): only the two LOWER voices v0 D3 + v1 A3 sound (warm open-fifth root pair, no
 *            bright A4/D5); v2–v5 gated to 0 and open in sequence over 10–24 km/h (BLOOM_IDLE_OPEN). Idle is quieter:
 *            BLOOM_IDLE_TRIM_DB 8.0 → 15.0 (full ≤ 10 km/h, gone by 24 km/h) + BLOOM_IDLE_GAIN 0.145 / 0.11 → standstill idle
 *            −50 … −51.5 dBFS RMS at vol 0.7 (v2.18.0 −47.3).
 *          - chord progression is now truly ascending (every voice rises or holds, cosine-eased MIDI glide, zone arrives
 *            exactly at its boundary): idle/Dm9 0–35 [50,57,62,65,69,74] → Em9 35–60 [52,59,64,67,71,76] → F#m11
 *            60–80 [54,61,64,69,71,76] → Gmaj9 80–100 [55,62,66,69,71,78] → A6/9 100+ [57,64,66,71,73,78].
 *          - high-speed airy layer (BLOOM_AIRY): above 100 km/h the lower 4 voices v0–v3 fade to 0 over 98–112 km/h;
 *            only the top 2 voices (v4 C#5 + v5 F#5 in A6/9) stay, soft (×0.62) with a closed, warm Ooh formant (0.14).
 *          - cruise (coasting): the 4-step upward ladder and its ×0.12 loop-reset dip (resetDip/resetFade/resetHold/
 *            resetBack) are REMOVED — no cutout. Cruise = steady within ±3.5 km/h for 2.2 s; the zone root is locked,
 *            cruise starts on the zone base chord and every 5 s glides to a random jazz/bossa quality on that root
 *            (never the same twice in a row; BLOOM_CRUISE_CHORDS: sus4 · 9sus4 · maj9 · 6/9 · m7 · m9 · m11 · dim7 ·
 *            m7♭5 · 7(9/13)). Cruise peel is gentle now: top 3 ×0.65, lower 3 ×0.88 (was ×0.22 / ×0.70). Cruise exits
 *            on anchor +8 / −4 km/h, accelerator response ≥ 0.5, decel response ≥ 0.5, hard braking (> 10 km/h/s).
 *          - 3-state driving response: accel (speed/load/rpm/boost rising) = full 6 voices, +2.5 dB, +20 c, Aah;
 *            cruise = endless random chord loop on the locked root; decel (speed, load, rpm falling together — downhill
 *            mismatch still held to ≤20 % via the bSpdFall gate) = upper voices v3–v5 ×(1 − 0.88·decel) (×0.12 at full
 *            lift-off) while v0–v2 carry the descent, −2.5 dB, −60 c, formant closes ×(1 − 0.85·decel) → Ooh; the chord
 *            target simply follows the falling speed through the zones (A6/9 → Gmaj9 → F#m11 → Em9 → Dm9 → idle D–A).
 *          - presets 01/03/04/05, the 22 s demo curve, UI and the v2.17.0 buffer/automation architecture untouched.
 * v2.22.0: driver feedback (2026-12-30, smartphone speaker preview of 02 Deep Horizon): "탁. 탁. 튀는구간이 초반시작하고
 *          가속시. 항속후 가속시에 들린다." — 22 s demo rendered sample-accurately in Chromium (44.1/48 kHz, real-time,
 *          with main-thread jank) showed NO sample-level click (max |Δsample| stays 0.35–0.50× local RMS). The pops are
 *          two fast transients inside the rendered waveform:
 *          (1) 0–0.55 s start: buildBloom() initialised every oscillator at 220 Hz (mtof(57)) and the first apply glided
 *              all 12 to the Dm9 chord with τ 0.25 s → dominant pitch slid 216.7 → 150 Hz in ~0.35 s (the audible idle
 *              pair started a fifth too high). Now each oscillator is created at its own first-chord pitch (idle Dm9
 *              [50,57,62,65,69,74]) with matching detune/driftDepth, so the first apply schedules no frequency/detune
 *              events at all; the start is a pure fade-in (bloom gate τ 0.12 → 0.26 s, out τ 0.1 → 0.24 s,
 *              voice gains τ 0.25 → 0.46 s while coasting).
 *          (2) 12.38 s → 13.26 s (cruise → re-accel): the cruise random-chord pick (cruise entry 7.38 s + 5.0 s = 12.38 s)
 *              lands 0.12 s before the demo restarts acceleration at 12.5 s, flipping the top three voices −1 semitone
 *              with τ 0.25 s and flipping back +1 semitone at cruise exit 13.26 s, while accel +2.5 dB (τ 0.1 s), peel
 *              release (top 3 ×0.65 → ×1, +3.7 dB) and the formant opening (τ 0.2 s) all stacked inside ~0.2 s.
 *              Now: cruise chord / envelope glides use τ = 0.25 × (1 + 0.85·coast) ≈ 0.46 s (BLOOM_GLIDE_COAST_RELEASE);
 *              accel response attack attA 0.12 → 0.30 s; out-gain τ 0.1 → 0.24 s; detune-bend τ 0.2 → 0.38 s; formant
 *              openTau 0.2 → 0.32 s. Sound design, levels, chords, cruise loop, airy, decel response, presets 01/03/04/05,
 *              the 22 s demo curve and the v2.17.0 buffer/automation architecture are unchanged.
 * v2.23.0: driver-approved reliability/diagnostics bundle — no sound-design change (02 Deep Horizon's 36 oscillators,
 *          every preset 01–05, the 22 s demo curve, theme.css and vendor/ are untouched):
 *          - AudioContext latencyHint 'playback' → numeric 0.15 (150 ms, MDN latencyHint spec). Measured baseLatency
 *            ≈ 151 ms in Chromium — more headroom for the AudioWorklet/GC spikes on Android Chrome / Samsung Browser.
 *          - Engine_Sim (04 Muscle V8 / 05 Harley V-Twin) failure is no longer a permanent per-session lockout (es.blocked):
 *            a failed module import or init/start/update error arms an exponential retry cooldown (2 s → 4 → 8 → 15 s cap)
 *            that retries automatically while the preset is still powered/selected, and an explicit preset re-select /
 *            power toggle / demo start retries immediately. es.error is cleared when init succeeds. Attempts are counted
 *            in getState() (esAttempts / esFailures / esRetryInMs).
 *          - getAudioStats() (+ getState().audio) exposes contextCreated, baseLatencyMs / outputLatencyMs and, where the
 *            browser supports AudioContext.playbackStats (Chrome 140+), underrunEvents / underrunMs / totalDurationMs /
 *            averageLatencyMs — every field optional-chained, null when unsupported. Settings modal adds a compact
 *            AUDIO BUFFER readout.
 * v2.24.0: driver feedback on a real Android Chrome phone (v2.23.0, 150 ms buffer): 02 Deep Horizon clean (0 underruns),
 *          04 Muscle V8 had 1 underrun on switch and 15 underruns while sitting idle with virtual sound ON (demo OFF).
 *          - combustion-worklet.js (vendor/engine-sim) evaluated Math.exp(-a·t) and Math.exp(-b·t) per live pulse per
 *            sample (~1.4 M exp/s for a V8 at idle) on Android's non-RT AudioWorklet thread. Both envelopes, plus the
 *            Gaussian onset, are now multiplicative recurrences: e^(−k·dph·(1+v)) = e^(−k·dph) · e^(−k·dph·v), the base
 *            rebuilt once per pulse per f0-changed block and the ripple factor from a 4-term Taylor (|x| < 1e-3).
 *            Calibration gain × amp and output channel refs hoisted out of the per-sample loop. Sample-identical to
 *            the direct Math.exp version (max abs error ≈ 1e-9, RMS error < −200 dB) and ~20× faster in Node.
 *          - Cache-busting for the PWA: sound-engine.js?v=2.24.0 (index.html), engine-sim.js?v=2.24.0 (import),
 *            combustion-worklet.js?v=2.24.0 (audioWorklet.addModule), sw.js CACHE_NAME obd-dashboard-v2.24.0 with the
 *            versioned URLs in FILES — so Android Chrome cannot keep serving the stale worklet.
 *          Sound design, levels, presets 01–05, chords, the 22 s demo curve, theme.css and the UI are unchanged.
 * v2.25.3: Android Chrome에서 전원 ON 탭을 받은 직후 AudioContext가 아직 'suspended'인 동안의 첫 apply(true)가
 *          버려지면(특히 Engine_Sim 04/05) 소리가 늦게나 안 깼다. setPower(true)는 즉시 apply(true)를 부르고,
 *          ctx.state !== 'running'이면 ctx.resume()이 끝나는 순간 state.power || demoTimer !== null일 때
 *          apply(true)를 한 번 더 실행한다. runDemo()·사운드 합성·프리셋·AUDIO_LATENCY_HINT·22 s 데모 커브는 무변경.
 * v2.26.0: Year-End Upgrade (2026-12-31) — driver-approved sweet-spot bundle; 02 Deep Horizon, 04 Muscle V8,
 *          05 Harley V-Twin, vendor/engine-sim/*, AUDIO_LATENCY_HINT and the 22 s demo curve are untouched:
 *          - 01 Electric Glide: bus → own gentle low-end (50 Hz 12 dB/oct HPF Q 0.707 + 65 Hz low-shelf −3.5 dB) →
 *            master, bypassing the hard global 72 Hz HPF. avas.lp ceiling opened ~2.15 kHz → 3,600 Hz + gentle
 *            high-shelf −2.5 dB @ 2,300 Hz. Signature 4-layer Shepard + 5th motor body kept; added subtle 100–200 Hz
 *            acceleration body punch, delicate bandpass turbine noise/shimmer (350–1,400 Hz tracking speed, ≈10–14 %
 *            of the engine voice), ~28 % stereo width (M/S cross-feed + subtle layer pan separation), and a
 *            02-style 3-state driving response (accel opens filter +2.0 dB · cruise slightly softer −0.7 dB ·
 *            decel tucks filter & −2.0 dB, τ 0.22–0.26 s, zero pops) from speed slope + fresh OBD rpm/load/boost.
 *          - 03 BMW i7 Iconic: subOscs counter-pitch (oct −0.16/−0.22/−0.20) KEPT — the authentic i7 signature.
 *            bus → own 48 Hz 12 dB/oct HPF + 62 Hz low-shelf −3.0 dB → master; iconic.lp 1,600 → 3,800 Hz +
 *            high-shelf −2.5 dB @ 2,400 Hz; silky triangle + 3rd-harmonic string blend on padVoices; gentle
 *            stereo Voice pans + short soft cross-fed cabin reverb taps (wet 0.28 max); 2-stage harmonic unfolding
 *            (soft core pad <55 → first bloom ~60 km/h full mid chord → second airy bloom ~100 km/h top fifth/ninth
 *            A5·E6·D6 streaks); 3-state driving response (τ 0.24–0.26 s).
 *          - 06 8-Bit Retro Racer (NEW 6th preset, id 'retro'): 100 % original chiptune synth — triangle sub +
 *            mellow 25 % pulse pair (2×, 1,900 Hz lowpass) climbing through a virtual 4-speed gearbox with a subtle
 *            3-semitone drop per upshift, quiet original 4-note D-major-pentatonic arpeggio pulse (20–25 % of the
 *            engine voice, step tightens with speed), brief 3-note sparkle on brisk acceleration (≥3 s cooldown),
 *            silent at 0 km/h. buildRetro()/releaseSynth('retro') lifecycle matches 01–03.
 *          - UI: header 6 STYLES, 6th card 8-Bit Retro Racer (2×3 grid), retro power subtitle like 01–03.
 * v2.26.1: driver feedback (2026-12-31, in-car) — coast/cruise liveliness + 01 wind + 03 accel whistle + 06 idle:
 *          - shared 01/03/06 cruise detector (FEEL): ±3.5 km/h held 1.5 s (was ±2.5 / 2.0 s), exit on anchor +8 / −4 km/h,
 *            accel / decel response ≥ 0.5 or hard braking (> 10 km/h/s); cruise random step 3.5 s (never the same twice).
 *          - 01 Electric Glide: AVAS_TUNE.turbLevel 0.36 → 0.10 (turbine/wind noise ≈ 11.8 % → ≈ 3–4 % of engine RMS —
 *            subtle texture only, no in-cabin rushing wind). Cruise (coasting) root-locked harmonic variation: while
 *            cruising the 5th motor body (bodyOsc, triangle 1.5× root) glides over τ 0.38 s across a 6-color pool
 *            (P5 base · m3 · M3 · P4 · M6 · neutral 5th, AVAS_CRUISE_INTERVALS) every 3.5 s on the locked root (bodySub
 *            root unchanged). High-speed airy hold (98–112 km/h, AVAS_AIRY, matching 02 Deep Horizon): the Highway-100
 *            fade-to-silence is removed — lower Shepard layers (pos ≤ bell centre) + body/punch trim to 0 while the
 *            upper 1–2 Shepard layers float softly at ×0.60 (never silent, never fatiguing at 100+ km/h).
 *          - 02 Deep Horizon: BLOOM_CRUISE.hold 2.2 → 1.5 s · step 5.0 → 3.5 s (livelier jazz/bossa chord cycling —
 *            enters cruise sooner on real roads and inside the 22 s demo) · BLOOM_FORMANT.openCoastCut 0.65 → 0.38 ·
 *            BLOOM_CRUISE.peelTop 0.35 → 0.22 so the 11 chord colors shine clearly while staying relaxed. Glide coast
 *            release 0.85 kept (τ ≈ 0.46 s) — re-accel transition stays pop-free (verified 12.4–13.4 s).
 *          - 03 BMW i7 Iconic: ICONIC_AIRY streak amplitudes halved (A5 0.045 → 0.0225, E6 0.032 → 0.016, D6 0.022 →
 *            0.011), ICONIC_TUNE.lpMax 3,800 → 2,800 Hz and driveLpUp 0.10 → 0.05 — rapid acceleration after cruise
 *            no longer shrills ("삐익"). subOscs counter-pitch untouched. Cruise root-locked quality cycle every 3.5 s
 *            (ICONIC_CRUISE_QUALITIES: Dm9 base · Dm7 · Dmaj9 · Dsus4 · D6/9, semitone offsets over the 9 pad voices,
 *            τ 0.38 s, never the same twice). High-speed airy hold (98–112 km/h, ICONIC_AIRY_HOLD): the bright airy
 *            streaks fade instead of staying open — sub/streak trimmed, low/mid pad voices trimmed to 0, only the top
 *            3 silky pad voices (F4 · A4 · D5 with their string blend) float softly at ×0.60.
 *          - 06 8-Bit Retro Racer: (a) idle standby melody — when power === true and speed < 2 km/h, a very quiet slow
 *            original tick-tock-tick-tock 25 % pulse (D5 · A4 · D5 · F♯4, 1.15 s per note, 1,200 Hz lowpass,
 *            ≈ −36 … −38 dBFS RMS at vol 0.7) fades in on its own standby bus and fades out smoothly as soon as
 *            speed ≥ 2 km/h or power === false. (b) cruise random arpeggio: every 3.5 s cycles among 4 original
 *            D-rooted patterns (RETRO_ARP_PATTERNS: D major base · D minor · D sus4 · D6, never the same twice).
 *            (c) 02-style 3-state response: accel +1.5 dB & filter opens slightly · cruise steady · decel −2.0 dB &
 *            filter tucks down · high-speed 98–112 km/h airy hold: bass/square trimmed, upper arpeggio floats lightly.
 *          - index.html: sound-engine.js?v=2.26.1; retro power subtitle 'ON · 대기 멜로디' at 0 km/h.
 *          - sw.js: CACHE_NAME obd-dashboard-v2.26.1 + ./sound-engine.js?v=2.26.1 (engine-sim/combustion-worklet
 *            2.24.0 and preset-retro.png kept). 04/05, vendor/engine-sim/*, AUDIO_LATENCY_HINT unchanged.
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

  const PRESETS = ['avas', 'future', 'iconic', 'v8', 'harley', 'retro'];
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

  /* ══ v2.26.0 sweet-spot upgrade — shared 3-state driving response (01 · 03) ═══════════════════════════
   * Same idea as 02 Deep Horizon: short-window speed slope (Δv/Δt) plus fresh OBD rpm/load/boost slopes
   * (when telemetry is fresh; the sound demo falls back to speed slope only).
   *   accel : speed slope above accelOn → 1 at accelFull (plus load↑ rpm↑ boost↑ from OBD)
   *   decel : speed slope below −decelOn → 1 at −decelFull (downhill mismatch held to ≤20 % via spdFall gate)
   *   cruise: speed steady within ±3.5 km/h for 1.5 s (v2.26.1; exits on anchor +8 / −4 km/h, accel/decel ≥ 0.5,
   *           or hard braking > 10 km/h/s) — same shape as 02 Deep Horizon BLOOM_CRUISE
   * Envelope time constants τ 0.24–0.26 s — gentle, zero pops.
   */
  const FEEL = {
    accelOn: 2.0, accelFull: 10.0,
    decelOn: 0.4, decelFull: 4.0,
    attA: 0.24, relA: 0.26, attD: 0.24, relD: 0.26,
    histWin: 0.70, telStale: 1.5,
    loadFull: 15, rpmFull: 400, boostFull: 0.25, spdFallFull: 1.5, loadLowRef: 30, loadLowSpan: 20,
    cruiseBand: 3.5, cruiseHold: 1.5, cruiseUp: 8, cruiseDown: 4,   // v2.26.1: ±3.5 km/h held 1.5 s · exit anchor +8 / −4
    cruiseStep: 3.5, cruiseHardBrake: 10.0,                         // v2.26.1: cruise random variation every 3.5 s · hard brake exit
    cruiseUpTau: 0.8, cruiseDownTau: 0.4,
    accelExit: 0.5, decelExit: 0.5
  };
  /* 01 Electric Glide — v2.26.0 sweet-spot routing (see header) */
  const AVAS_TUNE = {
    hp: 50, lsFreq: 65, lsGain: -3.5,                 // own gentle 50 Hz HPF (Q 0.707) + 65 Hz low-shelf −3.5 dB
    lpMin: 420, lpMax: 3600,                          // lowpass ceiling 2.15 kHz → 3,600 Hz
    hsFreq: 2300, hsGain: -2.5,                       // gentle high-shelf −2.5 dB @ 2,300 Hz
    width: 0.28,                                      // ~28 % stereo width (M/S cross-feed matrix)
    turbHzLo: 350, turbHzHi: 1400, turbQ: 1.15, turbLevel: 0.10,   // v2.26.1: 0.36 → 0.10 (≈11.8 % → ≈3–4 % of engine RMS — subtle texture, no rushing wind)
    punchHzLo: 100, punchHzHi: 170, punchBase: 0.05, punchBoost: 0.16,   // subtle 100–200 Hz acceleration punch
    driveDb: 2.0, cruiseDb: -0.7,                     // accel +2.0 dB · decel −2.0 dB · cruise −0.7 dB
    driveLpUp: 0.12, driveLpDown: 0.26, driveLpCruise: 0.05,
    out: 0.34
  };
  /* v2.26.1 01 Electric Glide high-speed airy hold (98–112 km/h, matching 02 Deep Horizon BLOOM_AIRY):
   * the Highway-100 top-end fade-to-silence is replaced — the lower Shepard layers (pos ≤ bell centre), 5th body,
   * punch and turbine trim smoothly to 0 while the upper 1–2 Shepard layers (pos > centre → at 100 km/h: k0 267 Hz,
   * k1 533 Hz) stay floating softly at ×0.60, so 100+ km/h cruising is calm and never silent / fatiguing. */
  const AVAS_AIRY = { from: 98, to: 112, lowCut: 1.0, topTrim: 0.60 };
  /* v2.26.1 01 Electric Glide cruise (coasting) root-locked harmonic variation: the 5th motor body (bodyOsc, triangle
   * 1.5× root; bodySub stays on the root) glides over τ 0.38 s across these 6 colors every FEEL.cruiseStep (3.5 s) —
   * never the same twice in a row. pick 0 = P5 (base = the original 1.5× fifth). */
  const AVAS_CRUISE_INTERVALS = [
    { name: 'P5', ratio: 1.5000 },   // perfect 5th (base, +7 st)
    { name: 'm3', ratio: 1.1892 },   // minor 3rd (+3 st)
    { name: 'M3', ratio: 1.2599 },   // major 3rd (+4 st)
    { name: 'P4', ratio: 1.3348 },   // perfect 4th (+5 st)
    { name: 'M6', ratio: 1.6818 },   // major 6th (+9 st)
    { name: 'N5', ratio: 1.4700 }    // neutral fifth (≈ +668 c, slightly flat fifth)
  ];
  /* 03 BMW i7 Iconic — v2.26.0 sweet-spot routing (see header) */
  const ICONIC_TUNE = {
    hp: 48, lsFreq: 62, lsGain: -3.0,                 // 48 Hz 12 dB/oct HPF + 62 Hz low-shelf −3.0 dB
    lpMin: 1600, lpMax: 2800,                         // lowpass ceiling 3.8 kHz → 2,800 Hz (v2.26.1: tames the accel '삐익' whistle)
    hsFreq: 2400, hsGain: -2.5,                       // gentle high-shelf −2.5 dB @ 2,400 Hz
    bloom1: [0.50, 0.62],                             // first harmonic bloom ≈ 55 → 62 km/h (of 100 scale)
    bloom2: [0.78, 1.00],                             // second airy bloom → ~100 km/h
    cabinTaps: [[0.021, 0.50], [0.037, 0.40], [0.057, 0.30], [0.083, 0.20]],   // short soft cabin taps [s, gain]
    cabinWet: 0.28,                                   // wet ≤ 28 %
    stringTri: 0.035, string3rd: 0.022,               // silky triangle + 3rd-harmonic string blend on padVoices
    driveDb: 2.0, cruiseDb: -0.6,
    driveLpUp: 0.05, driveLpDown: 0.30, driveLpCruise: 0.05   // v2.26.1: accelOpen 0.10 → 0.05 (filter opens gently on hard throttle after cruise)
  };
  const AVAS_WIDTH_PAN = [-0.34, 0.34, -0.20, 0.20];   // subtle stereo pan separation of the 4 Shepard layers
  const ICONIC_PAD_PAN = [-0.36, 0.30, -0.14, 0.40, -0.44, 0.22, 0.46, -0.26, 0.34];
  const ICONIC_STREAK_PAN = [-0.50, 0.46, -0.30, 0.38, 0.12];
  const ICONIC_AIRY = [                                // second-bloom airy top fifth/ninth streaks [f0 Hz, amp, pan]
    [880.0, 0.0225, -0.55], [1318.5, 0.016, 0.55], [1174.7, 0.011, -0.20]   // v2.26.1: amplitudes halved (A5 · E6 · D6)
  ];
  /* v2.26.1 03 BMW i7 Iconic high-speed airy hold (98–112 km/h+): instead of opening/keeping bright high streaks above
   * 100 km/h, the sub bus + streak bus + the low/mid pad voices trim smoothly to 0 (low/mid body density) and only the
   * TOP 3 silky pad voices (347.2 F4 · 444.1 A4 · 584.1 D5 — with their triangle/3rd-harmonic string blend) stay,
   * floating softly at ×0.60. The pad bus is restored to its full mark level (pad 20) inside the airy zone so those
   * held voices remain audible after the 4-mark curve drops pad to 6 at 100 km/h. */
  const ICONIC_AIRY_HOLD = { from: 98, to: 112, topTrim: 0.60, topFrom: 6, padFull: 0.20, lowCut: 1.0, subCut: 1.0, streakCut: 1.0 };
  /* v2.26.1 03 BMW i7 Iconic cruise (coasting) root-locked quality cycle (every FEEL.cruiseStep = 3.5 s, never the same
   * twice): semitone offsets applied to the 9 pad voices (D3 F3 A3 C4 D4 E4 F4 A4 D5, D-rooted). pick 0 = Dm9 (base,
   * no offsets). The root voice D stays locked; voices glide over τ 0.38 s while cruising. */
  const ICONIC_CRUISE_QUALITIES = [
    { name: 'Dm9',   off: [0, 0, 0, 0, 0, 0, 0, 0, 0] },     // D3 F3 A3 C4 D4 E4 F4 A4 D5 (base)
    { name: 'Dm7',   off: [0, 0, 0, 0, 0, -2, 0, 0, -2] },   // D3 F3 A3 C4 D4 D4 F4 A4 C5
    { name: 'Dmaj9', off: [0, 1, 0, 1, 0, 0, 1, 0, -1] },    // D3 F♯3 A3 C♯4 D4 E4 F♯4 A4 C♯5
    { name: 'Dsus4', off: [0, 2, 0, 2, 0, 3, 4, 5, 5] },     // D3 G3 A3 D4 D4 G4 A4 D5 G5
    { name: 'D6/9',  off: [0, 1, 0, -1, 0, 0, 1, 2, 0] }     // D3 F♯3 A3 B3 D4 E4 F♯4 B4 D5
  ];

  function feelNew() {
    return { hist: [], obd: [], lastT: 0, accelSm: 0, decelSm: 0, cruiseSm: 0, cruise: false,
             stableRef: 0, stableSince: null, anchor: 0, src: 'speed', vSl: 0, driveDb: 0,
             bloom1: 0, bloom2: 0, lp: 0, decelRate: 0,
             varPick: 0, varAt: 0, varName: 'base', airy: 0 };   // v2.26.1: cruise random variation + airy hold state
  }
  const avasLive = feelNew();
  const iconicLive = feelNew();

  function feelSlopeOf(arr, col, win) {
    if (arr.length < 2) return null;
    const lt = arr[arr.length - 1][0], cur = arr[arr.length - 1][col];
    if (!Number.isFinite(cur)) return null;
    let ref = arr[arr.length - 2];
    for (let i = arr.length - 2; i >= 0; i--) { if (lt - arr[i][0] > win) break; ref = arr[i]; }
    const sp = lt - ref[0];
    if (!Number.isFinite(ref[col]) || sp < 0.06 || sp > 1.6) return null;
    return (cur - ref[col]) / sp;
  }

  /* Advances the 01/03 3-state drive response by one apply() tick; returns the live state. */
  function feelStep(live, spd, t) {
    const dt = live.lastT ? clamp(t - live.lastT, 0.005, 0.25) : 0.04;
    live.lastT = t;
    const h = live.hist;
    h.push([t, spd]);
    while (h.length > 2 && t - h[0][0] > FEEL.histWin) h.shift();
    const span = t - h[0][0];
    const vSl = span >= 0.12 ? (spd - h[0][1]) / span : 0;
    live.vSl = vSl;
    // v2.26.1: hard-braking rate over the rolling 0.70 s window (km/h per s, positive = slowing) — cruise exit
    live.decelRate = span >= 0.3 ? Math.max(0, (h[0][1] - spd) / span) : 0;
    const telFresh = demoTimer === null && state.telAt > 0 && (t - state.telAt) < FEEL.telStale;
    const oh = live.obd;
    if (telFresh) oh.push([t, state.rpm, state.load === null ? NaN : state.load, state.boost === null ? NaN : state.boost]);
    else oh.length = 0;
    while (oh.length > 2 && t - oh[0][0] > 1.1) oh.shift();
    const vUp = clamp((vSl - FEEL.accelOn) / (FEEL.accelFull - FEEL.accelOn), 0, 1);
    const vDn = clamp((-vSl - FEEL.decelOn) / (FEEL.decelFull - FEEL.decelOn), 0, 1);
    const vFall = clamp(-vSl / FEEL.spdFallFull, 0, 1);
    const rSl = telFresh ? feelSlopeOf(oh, 1, 0.35) : null;
    const lSl = telFresh ? feelSlopeOf(oh, 2, 0.80) : null;
    const bSl = telFresh ? feelSlopeOf(oh, 3, 0.80) : null;
    const odb = rSl !== null || lSl !== null || bSl !== null;
    let aRaw, dRaw;
    if (odb) {
      const wS = 0.40, wL = lSl !== null ? 0.34 : 0, wR = rSl !== null ? 0.14 : 0, wB = bSl !== null ? 0.12 : 0;
      const wSum = wS + wL + wR + wB;
      const lUp = lSl === null ? 0 : clamp(lSl / FEEL.loadFull, 0, 1);
      const lDn = lSl === null ? 0 : clamp(-lSl / FEEL.loadFull, 0, 1);
      const rUp = rSl === null ? 0 : clamp(rSl / FEEL.rpmFull, 0, 1);
      const rDn = rSl === null ? 0 : clamp(-rSl / FEEL.rpmFull, 0, 1);
      const bUp = bSl === null ? 0 : clamp(bSl / FEEL.boostFull, 0, 1);
      const bDn = bSl === null ? 0 : clamp(-bSl / FEEL.boostFull, 0, 1);
      aRaw = clamp((wS * vUp + wL * lUp + wR * rUp + wB * bUp) / wSum, 0, 1);
      const lLvl = (lSl !== null && state.load !== null) ? clamp((FEEL.loadLowRef - state.load) / FEEL.loadLowSpan, 0, 1) : 0;
      const lDec = Math.max(lDn, lLvl * clamp(vFall * 2, 0, 1));
      dRaw = clamp(((wS * vDn + wL * lDec + wR * rDn + wB * bDn) / wSum) * (0.20 + 0.80 * vFall), 0, 1);
    } else { aRaw = vUp; dRaw = vDn; }
    const aTau = aRaw > live.accelSm ? FEEL.attA : FEEL.relA;
    const dTau = dRaw > live.decelSm ? FEEL.attD : FEEL.relD;
    live.accelSm += (1 - Math.exp(-dt / aTau)) * (aRaw - live.accelSm);
    live.decelSm += (1 - Math.exp(-dt / dTau)) * (dRaw - live.decelSm);
    if (live.accelSm < 0.01) live.accelSm = 0;
    if (live.decelSm < 0.01) live.decelSm = 0;
    // steady cruise detector (same shape as 02 Deep Horizon): ±3.5 km/h held for 1.5 s (v2.26.1); exit on anchor
    // +8 / −4 km/h, accel / decel response ≥ 0.5, or hard braking (> 10 km/h/s). Cruise random state resets on entry/exit.
    if (spd < 2) {
      live.cruise = false; live.stableRef = 0; live.stableSince = null; live.anchor = 0;
      live.varPick = 0; live.varAt = 0;
    } else if (!live.cruise) {
      if (live.stableSince === null) { live.stableRef = spd; live.stableSince = t; }
      if (Math.abs(spd - live.stableRef) <= FEEL.cruiseBand) {
        if (t - live.stableSince >= FEEL.cruiseHold) {
          live.cruise = true; live.anchor = spd;
          live.varPick = 0; live.varAt = t;             // v2.26.1: cruise starts on the base color (pick 0), step 3.5 s
        }
      } else { live.stableRef = spd; live.stableSince = t; }
    } else if (spd >= live.anchor + FEEL.cruiseUp || spd <= live.anchor - FEEL.cruiseDown
               || live.accelSm >= FEEL.accelExit || live.decelSm >= FEEL.decelExit
               || live.decelRate > FEEL.cruiseHardBrake) {
      live.cruise = false; live.stableRef = spd; live.stableSince = t;
      live.varPick = 0; live.varAt = 0;
    }
    const cRaw = live.cruise ? 1 : 0;
    const cTau = cRaw > live.cruiseSm ? FEEL.cruiseUpTau : FEEL.cruiseDownTau;
    live.cruiseSm += (1 - Math.exp(-dt / cTau)) * (cRaw - live.cruiseSm);
    if (live.cruiseSm > 0.998) live.cruiseSm = 1; else if (live.cruiseSm < 0.002) live.cruiseSm = 0;
    live.src = odb ? 'obd' : 'speed';
    return live;
  }

  /* 02 Deep Horizon — THX Deep Note-inspired real-time choir bloom (v2.15.0, ported from
   * scratch/thx-choir/gen.py): 6 voices × dual detune (12 oscillators), choir PeriodicWave harmonics
   * [1.0, 0.52, 0.34, 0.22, 0.14, 0.09, 0.06] × 0.55 (disableNormalization) + per-oscillator slow vibrato
   * (3.8–5.2 Hz ±5.5 cents) + slow drift whose spread converges with speed (±16 cents loose whisper at
   * 0 km/h → ±2.4 cents locked choir at 70+ km/h).
   * v2.19.0 speed-driven ASCENDING 5-zone chord progression (every voice rises or holds, cosine-eased MIDI glide;
   * each zone arrives exactly at its boundary 35 / 60 / 80 / 100 km/h):
   *   idle 0–10    [50,57,62,65,69,74]  D3 A3 D4 F4 A4 D5   (only v0 D3 + v1 A3 audible = warm low open fifth)
   *   dm9    10–35 [50,57,62,65,69,74]  D3 A3 D4 F4 A4 D5   (v2–v5 gates open in sequence 10→24 km/h)
   *   em9    35–60 [52,59,64,67,71,76]  E3 B3 E4 G4 B4 E5   (+2 on every voice)
   *   fsm11  60–80 [54,61,64,69,71,76]  F#3 C#4 E4 A4 B4 E5 (+2, +2, 0, +2, 0, 0)
   *   gmaj9  80–100[55,62,66,69,71,78]  G3 D4 F#4 A4 B4 F#5 (+1, +1, +2, 0, 0, +2)
   *   a69    100+  [57,64,66,71,73,78]  A3 E4 F#4 B4 C#5 F#5 (+2, +2, 0, +2, +2, 0)
   * Per-voice envelopes: at idle (0–10 km/h) only v0 D3 (0.24 × 0.145) and v1 A3 (0.22 × 0.11) sound and the
   * other four voices are gated to 0; they open in sequence over 10–24 km/h (BLOOM_IDLE_OPEN); v0/v1 rise from the idle
   * level to full by 56 km/h. While cruising the top 3 peel ×0.78 (v2.26.1; was ×0.65) and the lower 3 ×0.88 (gentle). While decelerating
   * the upper 3 (v3–v5) are cut ×(1 − 0.88·decel). Above 100 km/h (98–112 blend) the lower 4 fade to 0 and only the top
   * two (v4, v5) stay, soft (×0.62) with a closed Ooh formant.
   * Real-time formant crossfade per channel: Ooh (LPF 560·0.90 + BP 900 Q3.5·0.32) ↔ Aah (LPF 880·0.72
   * + BP 1050 Q2.2·0.62 + BP 2200 Q3.5·0.25).
   * → dry ×0.76 + cathedral stereo tail ×0.40 (4 parallel cross-fed delay taps L/R) → 4th-order 62 Hz HPF
   *   (own HPF → master, bypassing the global 72 Hz HPF).
   * Cruise detection (v2.19.0, v2.26.1 hold 1.5 s): speed steady within ±3.5 km/h for 1.5 s → cruise (anchor frozen, zone root locked);
   * exits on anchor +8 / anchor −4 km/h, accelerator response ≥ 0.5, decel response ≥ 0.5, hard braking, < 2 km/h.
   * During cruise the chord is a random jazz/bossa quality on the locked root, changed every 3.5 s (BLOOM_CRUISE_CHORDS).
   * v2.19.0: the old 4-step ladder + ×0.12 loop-reset fade (BLOOM_CRUISE_LADDER / resetDip / resetFade / resetHold /
   * resetBack) is fully removed — no cutout, no silence gap.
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
  /* v2.19.0 Deep Horizon idle (driver 2026-12-29 evening, in-car): "아이들. 0-10km까지로. 위쪽으로 두개로 줄인것.
   * 아랫쪽으로 두개로 줄여주고, 고음 아이들 귀아파. 약간 더 줄여줘."
   * Idle is now 0–10 km/h (BLOOM_IDLE_TRIM_FULL = 10) and sounds only the two LOWER voices v0 D3 + v1 A3 (a warm
   * open fifth) — the bright top pair A4/D5 is silent at idle. The remaining four voices v2–v5 are gated to 0 at idle
   * and open in sequence over 10–24 km/h (BLOOM_IDLE_OPEN) so the full chord swells in above 10 km/h.
   * Idle level: −50 … −51.5 dBFS RMS at vol 0.7 (v2.18.0 −47.3): BLOOM_IDLE_TRIM_DB 15 dB + BLOOM_IDLE_GAIN 0.145 / 0.11.
   */
  const BLOOM_IDLE_OPEN = [                        // v2.19.0 idle gate [from, to] km/h for v2..v5 (v0/v1 = idle low pair)
    null,                                          // v0 D3 — idle root (always open)
    null,                                          // v1 A3 — idle fifth (always open)
    [10, 17],                                      // v2 D4/tenor   : 0 at ≤10 km/h, opens 10→17
    [12, 19],                                      // v3 F4/alto    : opens 12→19
    [14, 21],                                      // v4 A4/soprano : opens 14→21
    [16, 24]                                       // v5 D5/descant : opens 16→24
  ];
  const BLOOM_IDLE_GAIN = 0.145;                   // v0 D3 level factor at idle (env = BLOOM_BASE_GAINS × factor) → 1 by 56 km/h
  const BLOOM_IDLE_GAIN_V1 = 0.11;                 // v1 A3 slightly softer than the root → less 440 Hz harmonic beat, warmer fifth
  const BLOOM_IDLE_RISE_END = 56;                  // km/h — v0/v1 reach their full envelope here
  const BLOOM_IDLE_RISE_POW = 1.6;                 // v0/v1 speed-rise curve exponent
  /* v2.19.0 ASCENDING chord progression — every voice only rises or holds from idle to 100+ km/h (cosine-eased MIDI
   * glide between keys; every zone arrives exactly at its boundary 35 / 60 / 80 / 100 km/h). v2.18.0's non-monotonic
   * keys (B♭maj9 dropping to 46, D major dropping to 38) are gone. */
  const BLOOM_CHORD_KEYS = [                       // [speed km/h, 6 MIDI voices] — cosine-eased MIDI glide
    [0,   [50, 57, 62, 65, 69, 74]],               // Dm9  (idle 0–10: only v0 D3 + v1 A3 audible)
    [31,  [50, 57, 62, 65, 69, 74]],
    [35,  [52, 59, 64, 67, 71, 76]],               // Em9     (35–60)
    [56,  [52, 59, 64, 67, 71, 76]],
    [60,  [54, 61, 64, 69, 71, 76]],               // F#m11   (60–80)
    [76,  [54, 61, 64, 69, 71, 76]],
    [80,  [55, 62, 66, 69, 71, 78]],               // Gmaj9   (80–100)
    [96,  [55, 62, 66, 69, 71, 78]],
    [100, [57, 64, 66, 71, 73, 78]],               // A6/9    (100+)
    [130, [57, 64, 66, 71, 73, 78]]
  ];
  const BLOOM_ZONES = [                            // v2.19.0 zone roots + base voicings as semitone offsets from the root
    { name: 'dm9',   root: 50, base: [0, 7, 12, 15, 19, 24] },   // Dm9   D3 A3 D4 F4 A4 D5
    { name: 'em9',   root: 52, base: [0, 7, 12, 15, 19, 24] },   // Em9   E3 B3 E4 G4 B4 E5
    { name: 'fsm11', root: 54, base: [0, 7, 10, 15, 17, 22] },   // F#m11 F#3 C#4 E4 A4 B4 E5
    { name: 'gmaj9', root: 55, base: [0, 7, 11, 14, 16, 23] },   // Gmaj9 G3 D4 F#4 A4 B4 F#5
    { name: 'a69',   root: 57, base: [0, 7, 9, 14, 16, 21] }     // A6/9  A3 E4 F#4 B4 C#5 F#5
  ];
  const BLOOM_ZONE_EDGE = [33, 58, 78, 98];        // km/h — zone midpoints (chord bridges 31–35 / 56–60 / 76–80 / 96–100)
  function bloomZoneIdx(spd) {
    if (spd < BLOOM_ZONE_EDGE[0]) return 0;
    if (spd < BLOOM_ZONE_EDGE[1]) return 1;
    if (spd < BLOOM_ZONE_EDGE[2]) return 2;
    if (spd < BLOOM_ZONE_EDGE[3]) return 3;
    return 4;
  }
  function bloomZoneName(spd) {
    if (spd < 10) return 'idle';
    return BLOOM_ZONES[bloomZoneIdx(spd)].name;
  }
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
  const BLOOM_FORMANT = {
    oohLpf: 560, oohLpfGain: 0.90, oohBp: 900, oohBpQ: 3.5, oohBpGain: 0.32,
    aahLpf: 880, aahLpfGain: 0.72,
    aahBp1: 1050, aahBp1Q: 2.2, aahBp1Gain: 0.62,
    aahBp2: 2200, aahBp2Q: 3.5, aahBp2Gain: 0.25,
    openFloor: 0.12, openSpan: 0.88, openSpdRef: 90, openCoastCut: 0.38, openTau: 0.32   // v2.26.1: openCoastCut 0.65 → 0.38 (cruise chords shine clearer)
  };
  const BLOOM_TAIL = [                             // cathedral stereo tail: 4 cross-fed taps per side [sec, gain]
    [[0.089, 0.28], [0.173, 0.22], [0.291, 0.16], [0.431, 0.11]],   // wet_L ← R
    [[0.107, 0.28], [0.197, 0.22], [0.317, 0.16], [0.467, 0.11]]    // wet_R ← L
  ];
  const BLOOM_MIX = { dry: 0.76, wet: 0.40, hp: 62 };
  const BLOOM_GLIDE = 0.25;      // portamento time constant (s) for chord glide + voice envelope
  const BLOOM_GLIDE_COAST_RELEASE = 0.85;   // v2.22.0: 항속 중 코드·음량 글라이드 시상수 배율(+85% → τ≈0.46 s) — 랜덤 코드 전환·재가속 직후 코드 되돌림을 완만하게
  const BLOOM_CRUISE = {
    band: 3.5, hold: 1.5, up: 8, down: 4,         // v2.26.1: steady within ±3.5 km/h for 1.5 s (was 2.2) → cruise sooner; exit anchor +8 / −4 km/h
    histWin: 0.70, hardBrake: 10.0,               // rolling speed window (s) · km/h/s — harder braking exits cruise
    coastUpTau: 0.85, coastDownTau: 0.42,         // gen.py exp_smooth rise / fall time constants
    peelTop: 0.22, peelMid: 0.12,                 // v2.26.1: top 3 peel 0.35 → 0.22 (×0.78, −2.2 dB) · lower 3 ×0.88 — chord colors clearer
    step: 3.5,                                    // v2.26.1: cruise random chord every 3.5 s (was 5.0) — livelier bossa/jazz cycling
    pool: 11                                      // base + 10 jazz/bossa qualities (pick 0 = zone base chord)
  };
  /* v2.19.0 cruise (coasting) variation — endless jazz/bossa random chord loop on the locked zone root
   * (driver 2026-12-29 evening): "항속모드 조건이 생기면 그구간의 코드부터 같은코드의 디미니쉬, 사우스포, 여러 코드들이
   * 랜덤으로 나오면 좋겠어. … 재즈코드나 삼바코드나 그런데서 영감을 얻어와서 … 마지막버전에 항속시 코드가 돌다가
   * 세번째코드인가? 나오고 뚝 끊겨."
   * While cruising the zone root is locked (v0 always the root). Every BLOOM_CRUISE.step (3.5 s since v2.26.1) a new quality is picked
   * at random from this pool — never the same quality twice in a row — and the choir glides to it (τ 0.25 s). The pool
   * is the zone's own base chord (pick 0) plus 10 bossa/jazz colors built on the same root as 6-voice semitone offsets
   * (v0 = root, warm register 0..24), valid for ANY root:
   *   sus4 R 4 5 R 11 5 · 9sus4 R 5 b7 9 11 5 · maj9 R 5 maj7 9 3 5 · 6/9 R 6 9 3 5 6 · m7 R b3 5 b7 b3 5 ·
   *   m9 R 5 b7 9 b3 5 · m11 R 5 b7 b3 11 5 · dim7 R b3 b5 bb7 b3 b5 · m7♭5 R b3 b5 b7 b3 b5 · 7(9/13) R 5 b7 9 3 13
   * The v2.16.0 4-step upward ladder and its ×0.12 (−18.4 dB) loop-reset dip (resetDip / resetFade / resetHold /
   * resetBack) are removed — no cutout, no silence gap, no falling portamento.
   */
  const BLOOM_CRUISE_CHORDS = [
    { name: 'sus4',  off: [0, 5, 7, 12, 17, 19] },   // D: D3 G3 A3 D4 G4 A4
    { name: '9sus4', off: [0, 7, 10, 14, 17, 19] },  // D: D3 A3 C4 E4 G4 A4
    { name: 'maj9',  off: [0, 7, 11, 14, 16, 19] },  // D: D3 A3 C#4 E4 F#4 A4
    { name: '6/9',   off: [0, 9, 14, 16, 19, 21] },  // D: D3 B3 E4 F#4 A4 B4
    { name: 'm7',    off: [0, 3, 7, 10, 15, 19] },   // D: D3 F3 A3 C4 F4 A4
    { name: 'm9',    off: [0, 7, 10, 14, 15, 19] },  // D: D3 A3 C4 E4 F4 A4
    { name: 'm11',   off: [0, 7, 10, 15, 17, 19] },  // D: D3 A3 C4 F4 G4 A4
    { name: 'dim7',  off: [0, 3, 6, 9, 15, 18] },    // D: D3 F3 Ab3 B3 F4 Ab4
    { name: 'm7b5',  off: [0, 3, 6, 10, 15, 18] },   // D: D3 F3 Ab3 C4 F4 Ab4
    { name: '9/13',  off: [0, 7, 10, 14, 16, 21] }   // D: D3 A3 C4 E4 F#4 B4
  ];
  function bloomCruiseChord(zoneIdx, pick) {        // pick 0 = zone base chord, 1..10 = BLOOM_CRUISE_CHORDS[pick−1]
    const z = BLOOM_ZONES[zoneIdx];
    if (pick <= 0) return z.base.map(o => z.root + o);
    return BLOOM_CRUISE_CHORDS[pick - 1].off.map(o => z.root + o);
  }
  function bloomCruiseName(pick) { return pick <= 0 ? 'base' : BLOOM_CRUISE_CHORDS[pick - 1].name; }
  // v2.19.0 / v2.26.1: shared cruise random source (02 · 01 · 03 · 06) — production Math.random; swappable for
  // deterministic verification (VirtualDriveSound._setCruiseRng). cruisePick → any index in 0..pool−1 except cur.
  let cruiseRng = Math.random;
  function cruisePick(cur, poolSize) {
    let p = Math.floor(cruiseRng() * (poolSize - 1));                     // 0 .. pool − 2
    if (p >= cur) p += 1;                                                 // skip the current quality → never repeat
    return p;
  }
  function bloomCruisePick(cur) { return cruisePick(cur, BLOOM_CRUISE.pool); }
  // Output calibration (measured in Chromium at vol 0.7 → master ×0.392): +4.2 dB master trim + low-speed make-up lift
  // (+8.3 dB at 0 km/h, gone above 55 km/h) + idle trim (v2.19.0: −11 dB at 0–10 km/h, gone by 24 km/h).
  const BLOOM_OUT = 1.62;             // +4.2 dB master trim
  const BLOOM_LOW_LIFT_DB = 8.3;       // low-speed make-up (dB)
  const BLOOM_LOW_LIFT_REF = 55;       // km/h — make-up fades to 0 here
  // v2.19.0: idle is quieter (driver: "고음 아이들 귀아파. 약간 더 줄여줘"): trim 8.0 → 15.0 dB, full only up to 10 km/h and
  // gone by 24 km/h; together with the low pair (v0 D3 × 0.145 + v1 A3 × 0.11) the standstill idle lands at
  // ≈ −50 … −51.5 dBFS RMS at vol 0.7 (v2.18.0 was −47.3).
  const BLOOM_IDLE_TRIM_DB = 15.0;     // idle/low-speed trim (dB, negative gain)
  const BLOOM_IDLE_TRIM_FULL = 10;     // km/h — full trim up to here (idle 0–10 km/h)
  const BLOOM_IDLE_TRIM_END = 24;      // km/h — trim fully gone from here
  /* v2.19.0 high-speed airy layer (driver: "100킬로 이상은 위에 2개만 작은소리로 줄여놓을까?") — above 100 km/h the
   * lower four voices (v0–v3) fade smoothly to 0 over 98–112 km/h and only the top two voices (v4, v5 = C#5 + F#5 in
   * the A6/9 zone) remain: softer (×topTrim), floating with a closed, warm Ooh formant (openness → openTo) so they
   * stay airy and weightless at highway speed, never ear-piercing. The cruise peel relaxes to 0 inside the airy zone.
   */
  const BLOOM_AIRY = {
    from: 98, to: 112,          // km/h — airy blend window (0 below 98, 1 at 112+)
    lowCut: 1.0,                // v0–v3 → ×(1 − 1.0·airy) = 0
    topTrim: 0.62,              // v4–v5 level factor at full airy
    openTo: 0.14                // formant openness at full airy (Ooh floor 0.12)
  };
  /* v2.18.0 / v2.19.0 Deep Horizon drive-feel response (3-state Accel / Cruise / Decel):
   *   accelerate (speed↑ + load↑ + rpm↑): full 6 voices, out gain +2.5 dB, detune bend +20 cents, formant opens +0.10 (Aah)
   *   cruise (steady speed → coast): endless jazz/bossa random chord loop on the locked root, no dip/cutout
   *   lift/brake (accelerator off: speed↓ + load low/falling + rpm↓): upper voices v3–v5 ×(1 − 0.88·decel) = ×0.12
   *        (v0–v2 carry the descent), out gain −2.5 dB, detune bend −60 cents, formant closes ×(1 − 0.85·decel) → Ooh;
   *        held to ≤ 20 % when speed is not also falling (downhill) — the OBD decel gate bSpdFall = clamp(−Δv/1.5, 0, 1)
   *        is 0 on a steady downhill. v2.19.0: a real lift-off (load low/fast-falling + speed falling 1–4 km/h/s) already
   *        engages the full state; steady cruise gives zero response.
   * Short-window slopes: speed/rpm 0.35 s, load/boost 0.80 s from setTelemetry(rpm, load, boost, speed) while fresh;
   * the sound demo (no telemetry) falls back to the speed slope. Steady cruise → zero response (no automation).
   */
  const BLOOM_DRIVE = {
    accelDb: 2.5, decelDb: 2.5,          // output gain response (dB) — symmetric accel / decel strength
    accelBend: 20, decelBend: 60,        // detune bend (cents) added to all 12 oscillators
    accelOpen: 0.10, decelClose: 0.85,   // accel: formant +0.10; decel: openness ×(1 − 0.85·decel) → Ooh
    decelUpperCut: 0.88,                 // decel: upper voices v3–v5 ×(1 − 0.88·decel) = ×0.12 at full lift-off
    accelOn: 2.0, accelFull: 10,         // km/h/s speed-slope ramp (acceleration)
    decelOn: 0.4, decelFull: 4.0,        // km/h/s speed-slope ramp (deceleration: lifting off at 1–4 km/h/s already responds)
    spdFallFull: 1.5,                    // km/h/s — "speed is falling" gate for OBD decel (downhill steady → 0 → ≤20 %)
    loadFull: 15, rpmFull: 400,          // %/s and rpm/s slope ramp (v2.19.0: a real lift-off drops load 15–50 %/s, rpm 200–600/s)
    boostFull: 0.25,                     // bar/s slope ramp
    loadLowRef: 30, loadLowSpan: 20,     // % — "throttle shut" load level: ≤ 10 % → 1, ≥ 30 % → 0 (only while speed is falling)
    attA: 0.30, relA: 0.90, attD: 0.18, relD: 0.70,   // attack / release time constants (s) — v2.22.0: accel attack 0.12 → 0.30 s (재가속 때 +2.5 dB·포먼트 개방·peel 해제가 한꺼번에 튀지 않게)
    accelExit: 0.5, decelExit: 0.5,      // cruise exits when the accelerator / brake response crosses this
    telStale: 1.5                        // s — OBD telemetry considered fresh for this long
  };

  // Live cruise / drive-feel state for Deep Horizon (02)
  const bloomLive = {
    coast: false, coastMode: '', stableRef: 0, stableSince: null, anchor: 0,
    hist: [], coastSm: 0, lastT: 0,
    chord: 'idle', midis: [50, 57, 62, 65, 69, 74], open: 0.12, spread: BLOOM_SPREAD_CENTS,
    env: [0, 0, 0, 0, 0, 0],
    varPick: 0, varAt: 0, varName: 'base', coastZone: -1,   // v2.19.0 cruise random chord state
    airy: 0, decCut: 1,                                     // v2.19.0 high-speed airy blend · decel upper-voice factor
    accelSm: 0, decelSm: 0, bend: 0, driveDb: 0, driveSrc: '', obdHist: [], dbg: null   // v2.18.0 drive-feel response state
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
  const ENGINE_SIM_URL = './vendor/engine-sim/engine-sim.js?v=2.24.0';   // v2.24.0: versioned import (engine-sim.js changed; see sw.js FILES)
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

  let esModule = null, esImportPromise = null, esImportFailed = false, esWarned = false;
  const ES_RETRY_BASE_MS = 2000;      // v2.23.0: first automatic Engine_Sim retry after a failure (doubles each time)
  const ES_RETRY_MAX_MS = 15000;      // v2.23.0: backoff cap — a broken Engine_Sim costs at most one attempt per 15 s
  const es = {
    active: false, key: null, sim: null, token: 0, timer: null, ready: false, error: null,
    attempts: 0, failures: 0, nextRetryAt: 0, retryTimer: null,   // v2.23.0: retry cooldown replaces the permanent `blocked` lockout
    lastMs: 0, hist: [], dvSm: 0, simSlopeSm: 0, prevSim: 0, thrSm: 0, brkSm: 0, errI: 0, gearCmd: 1,
    rpm: 0, simSpeed: 0, gear: 1, gearCount: 6, throttle: 0, brake: 0,
    load: 0, overrun: 0, phase: '', shifting: false, worklet: false, coasting: false, lastTrim: null
  };

  /* v2.23.0: per-attempt failure bookkeeping — records the error, grows the cooldown (2 s · 4 s · 8 s · 15 s cap). */
  function noteEngineSimFailure(err) {
    es.error = String((err && err.message) || err || 'engine-sim-error');
    es.failures++;
    const delay = Math.min(ES_RETRY_MAX_MS, ES_RETRY_BASE_MS * Math.pow(2, es.failures - 1));
    es.nextRetryAt = performance.now() + delay;
    return delay;
  }

  function clearEngineSimRetry() {
    if (es.retryTimer !== null) { clearTimeout(es.retryTimer); es.retryTimer = null; }
  }

  /* Automatic retry once the cooldown has elapsed, but only while an Engine_Sim preset is still powered/selected. */
  function scheduleEngineSimRetry() {
    if (es.retryTimer !== null || !ctx) return;
    const wait = Math.max(0, es.nextRetryAt - performance.now());
    es.retryTimer = setTimeout(() => {
      es.retryTimer = null;
      if (!ctx) return;
      if (!(state.power || demoTimer !== null)) return;
      if (state.preset !== 'v8' && state.preset !== 'harley') return;
      syncEngineSim(true);
    }, wait + 25);
  }

  /* Explicit user action (preset re-select / power toggle / demo) bypasses the cooldown and retries right away. */
  function allowEngineSimRetryNow() {
    es.nextRetryAt = 0;
    clearEngineSimRetry();
    if (esImportFailed) { esImportPromise = null; esImportFailed = false; }
  }

  function loadEngineSim() {
    if (esModule) return Promise.resolve(esModule);
    if (!esImportPromise || esImportFailed) {
      esImportFailed = false;
      let url = ENGINE_SIM_URL;
      try { url = new URL(ENGINE_SIM_URL, document.baseURI).href; } catch (_) {}
      esImportPromise = import(url)
        .then(m => { esModule = m; return m; })
        .catch(err => {
          esImportFailed = true;                          // v2.23.0: a later attempt re-imports (no permanent failure)
          noteEngineSimFailure(err);
          if (!esWarned) {
            esWarned = true;
            console.warn('[OBD2] Engine_Sim unavailable — 04 Muscle V8 / 05 Harley V-Twin will retry shortly; presets 01–03 are unaffected.', err);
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
  let avas = null, bloom = null, iconic = null, retro = null;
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

  /* 01 Electric Glide — original NOCAN Taycan (58Hz 4-layer Shepard Tone + bodySub + 5th motor body)
   * Wrapped with inverse wobble curve (fixed 1.9Hz gentle shimmer at low speed → flat at high speed).
   * v2.26.0 sweet-spot upgrade (preserve original DNA, no harsh cuts):
   *   bus → own 50 Hz 12 dB/oct HPF (Q 0.707) + 65 Hz low-shelf −3.5 dB → master (bypasses the hard 72 Hz global HPF)
   *   preMix → lowpass (ceiling 3,600 Hz) → high-shelf −2.5 dB @ 2,300 Hz → out → shimmer → ~28 % width → bus
   *   + subtle 100–200 Hz acceleration punch, bandpass turbine noise/shimmer (350–1,400 Hz, L/R pair),
   *     Shepard layers subtly panned, 3-state driving response applied in apply().
   */
  function buildAvas() {
    const oscs = [];                                   // v2.17.0: every oscillator, for stop() on release
    avasLive.lastT = 0; avasLive.accelSm = 0; avasLive.decelSm = 0; avasLive.cruiseSm = 0;
    avasLive.cruise = false; avasLive.stableRef = 0; avasLive.stableSince = null; avasLive.anchor = 0;
    avasLive.hist = []; avasLive.obd = []; avasLive.driveDb = 0; avasLive.decelRate = 0;
    avasLive.varPick = 0; avasLive.varAt = 0; avasLive.varName = 'P5'; avasLive.airy = 0; avasLive.bodyRatio = 1.5;
    const mkBq = (type, freq, q) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; return f; };
    // v2.26.0: avas routes directly to master with its own gentle low-end (bypassing the hard global 72 Hz HPF)
    const bus = ctx.createGain(); bus.gain.value = 0;
    const hp = mkBq('highpass', AVAS_TUNE.hp, 0.707);           // 50 Hz, 12 dB/oct
    const ls = mkBq('lowshelf', AVAS_TUNE.lsFreq, 0.707); ls.gain.value = AVAS_TUNE.lsGain;   // 65 Hz −3.5 dB
    bus.connect(hp); hp.connect(ls); ls.connect(master);

    const out = ctx.createGain(); out.gain.value = 0;

    // Shepard layers + motor body + punch + turbine all meet at preMix → lowpass → high-shelf → out
    const preMix = ctx.createGain(); preMix.gain.value = 1;

    // Original Taycan ceiling ~2.15 kHz → v2.26.0 3,600 Hz; gentle high-shelf −2.5 dB @ 2,300 Hz
    // (keeps harmonic air, removes dentist-drill harshness)
    const lp = mkBq('lowpass', 900, 0.7);
    const hs = mkBq('highshelf', AVAS_TUNE.hsFreq, 0.707); hs.gain.value = AVAS_TUNE.hsGain;
    preMix.connect(lp); lp.connect(hs); hs.connect(out);

    // Original 4-octave Shepard Tone layers (58Hz ~ 928Hz cycling with Gaussian bell window) — subtle stereo pan
    const layers = AVAS_WIDTH_PAN.map((pv, k) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = 110;
      const g = ctx.createGain(); g.gain.value = 0;
      const pan = ctx.createStereoPanner(); pan.pan.value = pv;
      osc.connect(g); g.connect(pan); pan.connect(preMix); osc.start(); oscs.push(osc);
      return { osc, g, pan };
    });

    // Original warm 5th motor body (bodySub + triangle 1.5x) — center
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
    bodyGain.connect(preMix);
    bodyOsc.start(); bodySub.start(); oscs.push(bodyOsc, bodySub);

    // v2.26.0: subtle 100–200 Hz acceleration body punch (boosted modestly during positive slope / throttle)
    const punchOsc = ctx.createOscillator(); punchOsc.type = 'triangle'; punchOsc.frequency.value = 118;
    const punchLP = mkBq('lowpass', 260, 0.7);
    const punchGain = ctx.createGain(); punchGain.gain.value = 0;
    punchOsc.connect(punchLP); punchLP.connect(punchGain); punchGain.connect(preMix);
    punchOsc.start(); oscs.push(punchOsc);

    // v2.26.0: delicate bandpass turbine noise/shimmer — short looping white-noise AudioBuffer → bandpass
    // (tracks 350–1,400 Hz with speed), decorrelated L/R pair panned ±0.38, subtle mix ≈10–14 % of the engine voice
    const nLen = Math.floor(ctx.sampleRate * 1.5);
    const noiseBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nLen; i++) nd[i] = Math.random() * 2 - 1;
    const turb = [-1, 1].map((side, i) => {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const bp = mkBq('bandpass', 600, AVAS_TUNE.turbQ);
      const g = ctx.createGain(); g.gain.value = 0;
      const pan = ctx.createStereoPanner(); pan.pan.value = side * 0.38;
      src.connect(bp); bp.connect(g); g.connect(pan); pan.connect(preMix);
      src.start(0, i * 0.37 + 0.11); oscs.push(src);
      return { src, bp, g, pan };
    });

    // Inverse wobble shimmer (fixed 1.9Hz, depth scales to 0 at higher speed)
    const shimmerNode = ctx.createGain(); shimmerNode.gain.value = 1.0;
    out.connect(shimmerNode);
    const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 1.9;
    const lfoDepth = ctx.createGain(); lfoDepth.gain.value = 0;
    lfo.connect(lfoDepth); lfoDepth.connect(shimmerNode.gain);
    lfo.start(); oscs.push(lfo);

    // v2.26.0 gentle ~28 % stereo width (M/S cross-feed): L' = 1.28·L − 0.28·R, R' = 1.28·R − 0.28·L
    const wSplit = ctx.createChannelSplitter(2); shimmerNode.connect(wSplit);
    const wMerge = ctx.createChannelMerger(2);
    const wDir = 1 + AVAS_TUNE.width, wCross = -AVAS_TUNE.width;
    const wLL = ctx.createGain(); wLL.gain.value = wDir;   wSplit.connect(wLL, 0); wLL.connect(wMerge, 0, 0);
    const wRR = ctx.createGain(); wRR.gain.value = wDir;   wSplit.connect(wRR, 1); wRR.connect(wMerge, 0, 1);
    const wRL = ctx.createGain(); wRL.gain.value = wCross; wSplit.connect(wRL, 1); wRL.connect(wMerge, 0, 0);
    const wLR = ctx.createGain(); wLR.gain.value = wCross; wSplit.connect(wLR, 0); wLR.connect(wMerge, 0, 1);
    wMerge.connect(bus);

    avas = { bus, hp, ls, out, preMix, lp, hs, layers, bodyOsc, bodySub, bodyLP, bodyGain,
             punchOsc, punchLP, punchGain, turb, lfoDepth, oscs, cache: new Map(), on: false };
  }

  /* 02 Deep Horizon — THX-inspired real-time choir bloom engine (v2.15.0, see constants above) */
  function buildBloom() {
    // v2.17.0: a freshly built choir starts from a clean cruise/random-chord state (the state machine only runs
    // while this preset is selected, so a previous session's anchor/coast must not leak in).
    bloomLive.coast = false; bloomLive.coastMode = ''; bloomLive.stableRef = 0; bloomLive.stableSince = null;
    bloomLive.anchor = 0; bloomLive.hist = []; bloomLive.coastSm = 0; bloomLive.lastT = 0;
    bloomLive.chord = 'idle'; bloomLive.midis = [50, 57, 62, 65, 69, 74]; bloomLive.open = 0.12;
    bloomLive.spread = BLOOM_SPREAD_CENTS; bloomLive.env = [0, 0, 0, 0, 0, 0];
    bloomLive.varPick = 0; bloomLive.varAt = 0; bloomLive.varName = 'base'; bloomLive.coastZone = -1;
    bloomLive.airy = 0; bloomLive.decCut = 1;
    bloomLive.accelSm = 0; bloomLive.decelSm = 0; bloomLive.bend = 0; bloomLive.driveDb = 0;
    bloomLive.driveSrc = ''; bloomLive.obdHist = []; bloomLive.dbg = null;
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
    // v2.22.0: 오실레이터를 220 Hz(mtof(57))가 아니라 각 성부의 첫 화음(idle Dm9 [50,57,62,65,69,74])으로
    // 바로 초기화한다. 이전에는 첫 apply가 12개를 220 Hz에서 제 음으로 τ0.25 s 글라이드시켜 시작 0~0.4초에
    // 들리는 지배음이 220→150 Hz로 내려앉는 '탁' 튐이 있었다. detune/driftDepth도 0 km/h 정상값으로 맞춰
    // 첫 apply에서 주파수·디튠 자동화 이벤트가 하나도 생기지 않게 한다(시작은 순수 게이트 페이드인만).
    const idleMidis = BLOOM_CHORD_KEYS[0][1];
    for (let v = 0; v < 6; v++) {
      for (let di = 0; di < 2; di++) {
        const d = di === 0 ? -1 : 1;
        const osc = ctx.createOscillator();
        osc.setPeriodicWave(wave);
        osc.frequency.value = mtof(idleMidis[v]);
        osc.detune.value = d * (BLOOM_DRIFT_BASE_CENTS + BLOOM_SPREAD_CENTS * 0.65);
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
        const driftDepth = ctx.createGain(); driftDepth.gain.value = d * (BLOOM_SPREAD_CENTS * 0.35);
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
   * Layers: Sub (51.1/75.4/110.4 Hz, counter-pitch KEPT) · Core Pad Dm9/Fmaj7 (9 voices, detuned sine pairs +
   *         2nd harmonic + v2.26.0 silky triangle / 3rd-harmonic string blend) · Rising Streaks (5 voices) ·
   *         v2.26.0 second-bloom airy top fifth/ninth streaks (A5 · E6 · D6)
   * v2.26.0 sweet-spot upgrade (preserve original DNA, no harsh cuts):
   *   bus → own 48 Hz 12 dB/oct HPF (Q 0.707) + 62 Hz low-shelf −3.0 dB → master (bypasses the hard 72 Hz global HPF)
   *   lp ceiling 1,600 → 3,800 Hz + gentle high-shelf −2.5 dB @ 2,400 Hz after the shaper
   *   gentle voice pans + short soft cross-fed cabin reverb taps (wet 0.28 max)
   *   2-stage harmonic unfolding (soft core pad <55 → first bloom ~60 km/h full mid chord → second airy bloom ~100 km/h)
   *   3-state driving response applied in apply().
   */
  function buildIconic() {
    const oscs = [];                                   // v2.17.0: every oscillator, for stop() on release
    iconicLive.lastT = 0; iconicLive.accelSm = 0; iconicLive.decelSm = 0; iconicLive.cruiseSm = 0;
    iconicLive.cruise = false; iconicLive.stableRef = 0; iconicLive.stableSince = null; iconicLive.anchor = 0;
    iconicLive.hist = []; iconicLive.obd = []; iconicLive.driveDb = 0; iconicLive.bloom1 = 0; iconicLive.bloom2 = 0;
    iconicLive.decelRate = 0; iconicLive.varPick = 0; iconicLive.varAt = 0; iconicLive.varName = 'Dm9'; iconicLive.airy = 0; iconicLive.qual = 0;
    const mkBq = (type, freq, q) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; return f; };

    // v2.26.0: iconic routes straight to master through its own gentle low-end (no hard global 72 Hz HPF)
    const bus = ctx.createGain(); bus.gain.value = 0;
    const hp = mkBq('highpass', ICONIC_TUNE.hp, 0.707);         // 48 Hz, 12 dB/oct
    const ls = mkBq('lowshelf', ICONIC_TUNE.lsFreq, 0.707); ls.gain.value = ICONIC_TUNE.lsGain;   // 62 Hz −3.0 dB
    bus.connect(hp); hp.connect(ls); ls.connect(master);

    const out = ctx.createGain(); out.gain.value = 0; out.connect(bus);

    // Soft analog waveshaper: tanh(x * 1.22) / tanh(1.22)
    const shaper = ctx.createWaveShaper();
    const curveN = 1024, curve = new Float32Array(curveN), shK = 1.22, shNorm = Math.tanh(shK);
    for (let i = 0; i < curveN; i++) {
      const x = (i / (curveN - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * shK) / shNorm;
    }
    shaper.curve = curve;
    // gentle high-shelf −2.5 dB @ 2,400 Hz after the shaper (keeps harmonic air, tames 2.4 kHz+ harshness)
    const hs = mkBq('highshelf', ICONIC_TUNE.hsFreq, 0.707); hs.gain.value = ICONIC_TUNE.hsGain;
    shaper.connect(hs);

    // dry ×1 + short soft cross-fed cabin reverb taps (wet ≤ 0.28)
    const post = ctx.createGain(); post.gain.value = 1; hs.connect(post);
    const dry = ctx.createGain(); dry.gain.value = 1; post.connect(dry); dry.connect(out);
    const wetSplit = ctx.createChannelSplitter(2); post.connect(wetSplit);
    const wetMerge = ctx.createChannelMerger(2);
    for (let dst = 0; dst < 2; dst++) {
      const src = 1 - dst;
      ICONIC_TUNE.cabinTaps.forEach(([sec, g], i) => {
        const dl = ctx.createDelay(0.5); dl.delayTime.value = sec + (dst ? 0.004 : 0) + i * 0.0007;
        const tg = ctx.createGain(); tg.gain.value = g;
        wetSplit.connect(dl, src); dl.connect(tg); tg.connect(wetMerge, 0, dst);
      });
    }
    const wetLP = mkBq('lowpass', 2800, 0.707);
    const wetSum = ctx.createGain(); wetSum.gain.value = ICONIC_TUNE.cabinWet;
    wetMerge.connect(wetLP); wetLP.connect(wetSum); wetSum.connect(out);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = ICONIC_TUNE.lpMin; lp.Q.value = 0.707;
    lp.connect(shaper);

    const subBus = ctx.createGain(); subBus.gain.value = 0; subBus.connect(lp);
    const padBus = ctx.createGain(); padBus.gain.value = 0; padBus.connect(lp);
    const streakBus = ctx.createGain(); streakBus.gain.value = 0; streakBus.connect(lp);
    const airyBus = ctx.createGain(); airyBus.gain.value = 0; airyBus.connect(lp);   // v2.26.0 second bloom

    // Layer 1 · Sub: 3 sines [f, amp, octave excursion] — negative oct = BMW-style counter-pitch (KEPT, v2.26.0):
    // the low body sinks gently as speed rises (51.1 → ~45.7 Hz, 75.4 → ~64.7 Hz, 110.4 → ~96.1 Hz)
    const subOscs = [[51.1, 0.31, -0.16], [75.4, 0.14, -0.22], [110.4, 0.09, -0.20]].map(([f, a, oct]) => {
      const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = a;
      osc.connect(g); g.connect(subBus); osc.start(); oscs.push(osc);
      return { osc, f, oct };
    });

    // Layer 2 · Core Pad Dm9 / Fmaj7: 9 voices [f, amp, detune Hz] (detuned sine pair + 2nd harmonic)
    // v2.26.0: + silky string blend (soft triangle + 3rd harmonic sine) and gentle stereo pan per voice
    const padVoices = [
      [145.3, 0.48, 0.6], [175.0, 1.00, 0.9], [220.7, 0.78, -1.0],
      [263.8, 0.46, 0.8], [293.4, 0.50, -0.7], [328.4, 0.58, 1.1],
      [347.2, 0.42, -0.9], [444.1, 0.56, 1.2], [584.1, 0.40, -1.3]
    ].map(([f, a, det], vi) => {
      const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = f + det * 0.5;
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f - det * 0.5;
      const o2h = ctx.createOscillator(); o2h.type = 'sine'; o2h.frequency.value = (f + det * 0.5) * 2;
      const o3 = ctx.createOscillator(); o3.type = 'triangle'; o3.frequency.value = f + det * 0.5;      // string sheen
      const o3h = ctx.createOscillator(); o3h.type = 'sine'; o3h.frequency.value = (f + det * 0.5) * 3;  // 3rd harmonic
      const g = ctx.createGain(); g.gain.value = a * 0.18;
      const gh = ctx.createGain(); gh.gain.value = 0;
      const gs3 = ctx.createGain(); gs3.gain.value = 0;
      const gs3h = ctx.createGain(); gs3h.gain.value = 0;
      const pan = ctx.createStereoPanner(); pan.pan.value = ICONIC_PAD_PAN[vi];
      o1.connect(g); o2.connect(g); o2h.connect(gh); gh.connect(g);
      o3.connect(gs3); gs3.connect(pan);
      o3h.connect(gs3h); gs3h.connect(pan);
      g.connect(pan); pan.connect(padBus);
      o1.start(); o2.start(); o2h.start(); o3.start(); o3h.start();
      oscs.push(o1, o2, o2h, o3, o3h);
      return { o1, o2, o2h, o3, o3h, f, a, det, g, gh, gs3, gs3h, pan };
    });

    // Layer 3 · Rising Streaks: 5 sines [f0, amp] — gentle stereo spread
    const streakVoices = [
      [175.0, 0.09], [220.7, 0.075], [347.2, 0.06], [523.0, 0.045], [698.0, 0.03]
    ].map(([f0, a], i) => {
      const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = f0;
      const g = ctx.createGain(); g.gain.value = 0;
      const pan = ctx.createStereoPanner(); pan.pan.value = ICONIC_STREAK_PAN[i];
      osc.connect(g); g.connect(pan); pan.connect(streakBus); osc.start(); oscs.push(osc);
      return { osc, f0, a, g, pan };
    });

    // Layer 4 · v2.26.0 second-bloom airy top fifth/ninth streaks (A5 · E6 · D6), opening ~80→100 km/h
    const airyVoices = ICONIC_AIRY.map(([f0, a, pn]) => {
      const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = f0;
      const g = ctx.createGain(); g.gain.value = 0;
      const pan = ctx.createStereoPanner(); pan.pan.value = pn;
      osc.connect(g); g.connect(pan); pan.connect(airyBus); osc.start(); oscs.push(osc);
      return { osc, f0, a, g, pan };
    });

    iconic = { bus, hp, ls, out, shaper, hs, lp, subBus, padBus, streakBus, airyBus,
               subOscs, padVoices, streakVoices, airyVoices, oscs, cache: new Map(), on: false };
  }

  /* ══ 06 8-Bit Retro Racer — v2.26.0 (new 6th preset, id 'retro', completes the 2×3 preset grid) ═════════
   * 100 % original chiptune synthesis (NO Mario Kart / KartRider / any existing game melody):
   *   • engine voice : triangle sub (fundamental C2-based) + mellow 25 % pulse pair (2× fundamental, ±7 cents)
   *                    filtered through a friendly 1,900 Hz lowpass; pitch climbs smoothly with speed through a
   *                    virtual 4-speed gearbox — each gear sweeps 7 semitones, then a subtle 3-semitone drop with a
   *                    gentle glide (setP τ 0.10 s) at an upshift
   *   • background   : quiet original 4-note D-major-pentatonic arpeggio pulse (D5 · E5 · F♯5 · A5, pattern
   *                    D5 F♯5 E5 A5) — step interval tightens with speed (0.42 → 0.145 s), ≈20–25 % of the engine voice
   *   • sparkle      : brief 3-note chiptune sparkle (A5 → C♯6 → E6) on brisk acceleration, ≥3 s cooldown
   *   • envelope     : silent at 0 km/h, same smooth(0.02, 0.15) rise as 01; stays audible through 100 km/h so it
   *                    plays cleanly over the whole shared 22 s demo curve (City 60 / Highway 100 scaling via spdNorm)
   */
  const RETRO_TUNE = {
    gearEdges: [0, 0.28, 0.52, 0.76, 1.00],   // spdNorm boundaries of the virtual 4-speed gearbox
    gearStart: [0, 4, 8, 12],                 // semitones above C2 at the start of gears 1..4 (upshift drop = 3 st)
    gearSpan: 7,                              // semitones swept inside each gear
    rootHz: 65.41,                            // C2
    lp: 1900,                                 // friendly lowpass on the pulse part
    subGain: 0.34, pulseGain: 0.20, pulseDetune: 7,   // cents between the two pulse oscillators
    arpPeak: 0.080,                           // ≈20–25 % of the engine voice
    arpStepSlow: 0.42, arpStepFast: 0.145,    // seconds per arpeggio step — tightens with speed
    arpGate: 0.80,                            // note length as a fraction of the step
    arpLp: 2400,                              // mellow arpeggio lowpass
    sparkBase: 81, sparkSteps: [0, 4, 7],     // A5 → C♯6 → E6 (major triad sparkle)
    sparkPeak: 0.055, sparkCooldown: 3.0, sparkAccel: 0.72, sparkMinSpd: 6,
    // v2.26.1: 02-style 3-state driving response (accel / cruise / decel) + 98–112 km/h airy hold
    driveUpDb: 1.5, driveDownDb: 2.0,         // accel +1.5 dB · decel −2.0 dB · cruise 0 dB (calm steady)
    driveLpUp: 0.14, driveLpDown: 0.30,       // accel opens engLP ×1.14 (1,900 → ≈2,166 Hz) · decel tucks ×0.70 (→ ≈1,330 Hz)
    airyFrom: 98, airyTo: 112,                // km/h — high-speed airy hold window
    airySubCut: 0.85, airyPulseCut: 0.62,     // bass triangle ×(1 − 0.85·airy) · pulse grit ×(1 − 0.62·airy)
    airyArpLift: 0.45, airyLpClose: 0.20,     // upper arpeggio floats (+45 % peak — stays clearly audible) · pulse lowpass closes ×(1 − 0.20·airy)
    // v2.26.1: idle standby melody (power === true && speed < 2 km/h) — original tick-tock-tick-tock (띡-똑-띡-닥)
    idleNotes: [74, 69, 74, 66],              // D5 · A4 · D5 · F♯4 (D major, original)
    idlePeriod: 1.15,                         // seconds per gentle note (1.1–1.2 s)
    idleLen: 0.30,                            // note decay length (s)
    idleAttack: 0.012,
    idleLp: 1200,                             // soft standby lowpass (never shrill)
    idlePeak: 0.45,                           // calibrated in Chromium: 0 km/h idle → ≈ −37.3 dBFS RMS at vol 0.7 (peak ≈ 0.19)
    out: 0.46
  };
  /* v2.26.1 06 cruise random arpeggio — 4 original D-rooted chiptune patterns (never the same twice in a row);
   * pick 0 = D major base (the original v2.26.0 cell D5 F♯5 E5 A5 re-ordered from arpNotes [74,76,78,81] × order [0,2,1,3]). */
  const RETRO_ARP_PATTERNS = [
    { name: 'Dmaj',  notes: [74, 78, 76, 81] },   // D5 F♯5 E5 A5 — original base arpeggio
    { name: 'Dmin',  notes: [74, 77, 81, 86] },   // D5 F5 A5 D6
    { name: 'Dsus4', notes: [74, 79, 81, 86] },   // D5 G5 A5 D6
    { name: 'D6',    notes: [74, 78, 81, 83] }    // D5 F♯5 A5 B5
  ];
  const retroLive = { lastT: 0, hist: [], obd: [], accelSm: 0, decelSm: 0, cruiseSm: 0, cruise: false,
                      stableRef: 0, stableSince: null, anchor: 0, decelRate: 0,
                      gear: 1, engineHz: 65.41, arpStep: 0, arpNext: 0, lastSpark: -99,
                      varPick: 0, varAt: 0, varName: 'Dmaj', airy: 0, driveDb: 0, lp: 1900,
                      idleOn: false, idleNext: 0, idleStep: 0 };

  /* 8-bit pulse wave (duty 0.25) as a PeriodicWave with limited harmonics — mellow, never shrill */
  function makePulseWave(duty, nHarm) {
    const real = new Float32Array(nHarm + 1), imag = new Float32Array(nHarm + 1);
    for (let k = 1; k <= nHarm; k++) imag[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
    return ctx.createPeriodicWave(real, imag);
  }

  function buildRetro() {
    retroLive.lastT = 0; retroLive.hist = []; retroLive.obd = [];
    retroLive.accelSm = 0; retroLive.decelSm = 0; retroLive.cruiseSm = 0; retroLive.cruise = false;
    retroLive.stableRef = 0; retroLive.stableSince = null; retroLive.anchor = 0; retroLive.decelRate = 0;
    retroLive.gear = 1; retroLive.engineHz = RETRO_TUNE.rootHz; retroLive.arpStep = 0; retroLive.arpNext = 0;
    retroLive.lastSpark = -99; retroLive.varPick = 0; retroLive.varAt = 0; retroLive.varName = 'Dmaj';
    retroLive.airy = 0; retroLive.driveDb = 0; retroLive.lp = RETRO_TUNE.lp; retroLive.idleOn = false; retroLive.idleNext = 0; retroLive.idleStep = 0;
    const oscs = [];
    const bus = ctx.createGain(); bus.gain.value = 0;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 45; hp.Q.value = 0.707;
    bus.connect(hp); hp.connect(master);
    const out = ctx.createGain(); out.gain.value = 0; out.connect(bus);

    const pWave = makePulseWave(0.25, 14);

    // engine · triangle sub (fundamental)
    const subOsc = ctx.createOscillator(); subOsc.type = 'triangle'; subOsc.frequency.value = RETRO_TUNE.rootHz;
    const subGain = ctx.createGain(); subGain.gain.value = RETRO_TUNE.subGain;
    subOsc.connect(subGain); subGain.connect(out); subOsc.start(); oscs.push(subOsc);

    // engine · mellow pulse pair (2× fundamental, ±7 cents) → friendly 1,900 Hz lowpass
    const engLP = ctx.createBiquadFilter(); engLP.type = 'lowpass'; engLP.frequency.value = RETRO_TUNE.lp; engLP.Q.value = 0.707;
    const pulseGain = ctx.createGain(); pulseGain.gain.value = RETRO_TUNE.pulseGain;
    engLP.connect(pulseGain); pulseGain.connect(out);
    const pulseOscs = [-RETRO_TUNE.pulseDetune, RETRO_TUNE.pulseDetune].map(c => {
      const o = ctx.createOscillator(); o.setPeriodicWave(pWave);
      o.frequency.value = RETRO_TUNE.rootHz * 2; o.detune.value = c;
      const g = ctx.createGain(); g.gain.value = 0.5;
      o.connect(g); g.connect(engLP); o.start(); oscs.push(o);
      return o;
    });

    // background · arpeggio pulse (single oscillator re-pitched per step, gain envelope scheduled in apply())
    const arpLP = ctx.createBiquadFilter(); arpLP.type = 'lowpass'; arpLP.frequency.value = RETRO_TUNE.arpLp; arpLP.Q.value = 0.707;
    const arpOsc = ctx.createOscillator(); arpOsc.setPeriodicWave(pWave); arpOsc.frequency.value = 587.33;
    const arpGain = ctx.createGain(); arpGain.gain.value = 0;
    const arpPan = ctx.createStereoPanner(); arpPan.pan.value = -0.22;
    arpOsc.connect(arpLP); arpLP.connect(arpGain); arpGain.connect(arpPan); arpPan.connect(out);
    arpOsc.start(); oscs.push(arpOsc);

    // sparkle · short 3-note chiptune flourish (acceleration, cooldown ≥ 3 s)
    const sparkLP = ctx.createBiquadFilter(); sparkLP.type = 'lowpass'; sparkLP.frequency.value = 3200; sparkLP.Q.value = 0.707;
    const sparkOsc = ctx.createOscillator(); sparkOsc.setPeriodicWave(pWave); sparkOsc.frequency.value = 880;
    const sparkGain = ctx.createGain(); sparkGain.gain.value = 0;
    const sparkPan = ctx.createStereoPanner(); sparkPan.pan.value = 0.25;
    sparkOsc.connect(sparkLP); sparkLP.connect(sparkGain); sparkGain.connect(sparkPan); sparkPan.connect(out);
    sparkOsc.start(); oscs.push(sparkOsc);

    // v2.26.1: idle standby melody (0 km/h, power ON) — soft 25 % pulse → 1,200 Hz lowpass → idleGain (note envelope)
    // → idleBus (on/off fade, τ 0.10 s) → bus. Completely silent when power === false (bus gate / release) or speed ≥ 2.
    const idleLP = ctx.createBiquadFilter(); idleLP.type = 'lowpass'; idleLP.frequency.value = RETRO_TUNE.idleLp; idleLP.Q.value = 0.707;
    const idleGain = ctx.createGain(); idleGain.gain.value = 0;
    const idleBus = ctx.createGain(); idleBus.gain.value = 0;
    const idleOsc = ctx.createOscillator(); idleOsc.setPeriodicWave(pWave); idleOsc.frequency.value = mtof(RETRO_TUNE.idleNotes[0]);
    idleOsc.connect(idleLP); idleLP.connect(idleGain); idleGain.connect(idleBus); idleBus.connect(bus);
    idleOsc.start(); oscs.push(idleOsc);

    retro = { bus, hp, out, subOsc, subGain, engLP, pulseOscs, pulseGain, arpOsc, arpLP, arpGain, sparkOsc, sparkGain,
              idleOsc, idleLP, idleGain, idleBus, oscs, cache: new Map(), on: false };
    // v2.26.1: lightweight standby-melody look-ahead ticker (runs while the retro synth is alive; OBD telemetry may be
    // slow or absent while stopped at a red light, so the idle notes must keep scheduling independently of apply()).
    if (retroIdleTimer === null) {
      retroIdleTimer = setInterval(() => {
        if (retro && retro.on && ctx) { try { retroIdleTick(ctx.currentTime); } catch (_) {} }
      }, 150);
    }
  }

  /* v2.26.1 06 idle standby melody (0 km/h, power ON): very quiet, slow, original tick-tock-tick-tock (띡-똑-띡-닥).
   * Plays only when power === true, speed < 2 km/h and no demo is running. Each note (1.15 s apart) is a short soft
   * 25 % pulse (D5 · A4 · D5 · F♯4) through the 1,200 Hz lowpass on the idle bus (idleGain note envelope → idleBus
   * on/off fade → bus). Stops smoothly (idle bus τ 0.08 s, no click) as soon as speed ≥ 2 km/h and stays silent
   * when power === false (bus gate + releaseSynth dispose). */
  function retroIdleTick(now) {
    if (!retro || !retro.on) return;
    const want = !!state.power && state.speed < 2 && demoTimer === null;
    if (!want) {
      if (retroLive.idleOn) {
        retroLive.idleOn = false;
        try {
          const ib = retro.idleBus.gain;
          ib.cancelScheduledValues(now);
          ib.setTargetAtTime(0, now, 0.08);      // gentle fade-out (≈ −18 dB in 0.1 s) — no click
        } catch (_) {}
      }
      retroLive.idleNext = 0;
      return;
    }
    if (!retroLive.idleOn) {
      retroLive.idleOn = true;
      retroLive.idleNext = now + 0.16;
      retroLive.idleStep = 0;
      try {
        const ig = retro.idleGain.gain;
        if (typeof ig.cancelAndHoldAtTime === 'function') ig.cancelAndHoldAtTime(now);   // hold current value → no jump
        else ig.cancelScheduledValues(now);
        ig.setTargetAtTime(0.0001, now, 0.03);
        const ib = retro.idleBus.gain;
        ib.cancelScheduledValues(now);
        ib.setTargetAtTime(1, now, 0.10);
      } catch (_) {}
    }
    if (retroLive.idleNext < now - 0.5) retroLive.idleNext = now + 0.05;   // recover after a stalled/throttled tab
    const horizon = now + 1.0;
    let guard = 0;
    while (retroLive.idleNext <= horizon && guard++ < 4) {
      const t0 = Math.max(retroLive.idleNext, now + 0.02);
      const note = RETRO_TUNE.idleNotes[retroLive.idleStep % RETRO_TUNE.idleNotes.length];
      const g = retro.idleGain.gain;
      try {
        retro.idleOsc.frequency.setValueAtTime(mtof(note), t0);
        g.setValueAtTime(0.0001, t0);
        g.linearRampToValueAtTime(RETRO_TUNE.idlePeak, t0 + RETRO_TUNE.idleAttack);
        g.exponentialRampToValueAtTime(0.0008, t0 + RETRO_TUNE.idleLen);
      } catch (_) {}
      retroLive.idleStep = (retroLive.idleStep + 1) % RETRO_TUNE.idleNotes.length;
      retroLive.idleNext += RETRO_TUNE.idlePeriod;
    }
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
  const BLOOM_FADE_IN = 0.26;     // v2.22.0: 02 Deep Horizon 전용 시작 게이트 페이드인(0.12 → 0.26 s, 01/03은 SYNTH_FADE 유지)
  const synthTimers = { avas: null, bloom: null, iconic: null, retro: null };   // v2.26.0: + 06 retro
  let retroIdleTimer = null;   // v2.26.1: 06 idle standby melody look-ahead ticker

  function synthRef(name) { return name === 'avas' ? avas : name === 'bloom' ? bloom : name === 'iconic' ? iconic : retro; }

  function disposeSynth(name) {
    const s = synthRef(name);
    if (!s) return;
    if (name === 'avas') avas = null; else if (name === 'bloom') bloom = null; else if (name === 'iconic') iconic = null; else retro = null;
    if (name === 'retro') {
      if (retroIdleTimer !== null) { clearInterval(retroIdleTimer); retroIdleTimer = null; }
      retroLive.idleOn = false; retroLive.idleNext = 0;
    }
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
      s.bus.gain.setTargetAtTime(1, now, name === 'bloom' ? BLOOM_FADE_IN : SYNTH_FADE);
    } catch (_) {}
  }

  function syncSynths(active) {
    const wantAvas = active && state.preset === 'avas';
    const wantBloom = active && state.preset === 'future';
    const wantIconic = active && state.preset === 'iconic';
    const wantRetro = active && state.preset === 'retro';   // v2.26.0: 06 8-Bit Retro Racer
    if (wantAvas) { if (!avas) buildAvas(); activateSynth('avas'); } else releaseSynth('avas');
    if (wantBloom) { if (!bloom) buildBloom(); activateSynth('bloom'); } else releaseSynth('bloom');
    if (wantIconic) { if (!iconic) buildIconic(); activateSynth('iconic'); } else releaseSynth('iconic');
    if (wantRetro) { if (!retro) buildRetro(); activateSynth('retro'); } else releaseSynth('retro');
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
    if (performance.now() < es.nextRetryAt) return;          // v2.23.0: retry cooldown after a failed attempt (no 40 ms retry spam)
    if (es.active) deactivateEngineSim();
    const cfg = ES_PRESETS[state.preset];
    es.active = true; es.key = state.preset; es.ready = false;
    es.attempts++;
    es.hist = []; es.dvSm = 0; es.simSlopeSm = 0; es.prevSim = 0; es.thrSm = 0; es.brkSm = 0; es.errI = 0;
    es.gearCmd = 1; es.rpm = 0; es.simSpeed = 0; es.gear = 1; es.gearCount = cfg.gearRatios.length;
    es.load = 0; es.overrun = 0; es.phase = ''; es.shifting = false; es.worklet = false; es.coasting = false;
    es.lastTrim = null;
    const token = ++es.token;
    loadEngineSim().then(mod => {
      if (token !== es.token) return;                       // preset/power changed while the module loaded
      if (!mod || typeof mod.EngineSim !== 'function') {
        if (!esImportFailed) noteEngineSimFailure('engine-sim-missing');
        es.error = es.error || 'engine-sim-missing';
        es.active = false; es.key = null; es.ready = false;
        scheduleEngineSimRetry();
        return;
      }
      createEngineSim(cfg, mod, token).catch(e => {
        failEngineSim(e, '[OBD2] Engine_Sim init error');
      });
    });
  }

  /* v2.23.0: a failed attempt drops the sim, keeps es.error visible, arms the cooldown and schedules the retry. */
  function failEngineSim(err, warnMsg) {
    noteEngineSimFailure(err);
    if (warnMsg) console.warn(warnMsg, err);
    deactivateEngineSim();
    scheduleEngineSimRetry();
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
      if (sim) { try { sim.dispose(); } catch (_) {} }
      failEngineSim(e, '[OBD2] Engine_Sim setup failed — V8/V-Twin silent; retrying');
      return;
    }
    es.sim = sim;
    es.lastMs = performance.now();
    if (es.timer === null) es.timer = setInterval(esTick, ES_TICK_MS);
    try {
      await sim.start();                                      // resumes ctx (if needed) + loads combustion-worklet
    } catch (e) {
      failEngineSim(e, '[OBD2] Engine_Sim start failed');
      return;
    }
    if (token !== es.token) { try { sim.dispose(); } catch (_) {} return; }
    es.ready = true;
    es.error = null; es.failures = 0; es.nextRetryAt = 0;    // v2.23.0: a healthy init clears the failure state
    clearEngineSimRetry();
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
      failEngineSim(e, '[OBD2] Engine_Sim update failed — stopping V8/V-Twin engine sim');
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

  const AUDIO_LATENCY_HINT = 0.15;   // v2.23.0: AudioContext buffer headroom in seconds (150 ms)

  function ensureAudio() {
    if (ctx) { kickAudio(); return; }
    const AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return;
    // v2.17.0: 'interactive' is the smallest buffer Android Chrome offers (a regular source of underruns
    // with the Engine_Sim graph); 'playback' gave the audio thread a much larger safety margin.
    // v2.23.0: numeric 150 ms latencyHint (MDN spec) — explicit headroom against AudioWorklet/GC dropouts
    // (measured baseLatency ≈ 151 ms in Chromium).
    ctx = new AC({ latencyHint: AUDIO_LATENCY_HINT });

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
      // v2.26.0: 3-state driving response (accel / cruise / decel) from speed slope + fresh OBD rpm/load/boost
      const aT = performance.now() / 1000;
      feelStep(avasLive, spd, aT);
      const aL = avasLive.accelSm, aD = avasLive.decelSm, aC = avasLive.cruiseSm;
      // v2.26.1 envelope: Highway-100 top-end fade-to-silence replaced by the 98–112 km/h airy hold (matches 02);
      // City-60 keeps its gentle 0.63→1.0 mode fade except that the airy hold takes over above 98 km/h (absolute).
      const aUp = spd < 2 ? 0 : smooth(0.02, 0.18, spdNorm);
      const aDownBase = fadeSpeed === 60 ? (1 - smooth(0.63, 1.0, spdNorm)) : 1;
      const aAiry = smooth(AVAS_AIRY.from, AVAS_AIRY.to, spd);
      const aEnv = aUp * lerp(aDownBase, 1, aAiry);
      avasLive.airy = aAiry;
      // v2.26.1 cruise (coasting) root-locked 5th-body harmonic variation: every FEEL.cruiseStep (3.5 s) a new color
      // from AVAS_CRUISE_INTERVALS — never the same twice in a row; the body glides there over τ 0.38 s.
      if (avasLive.cruise && aT - avasLive.varAt >= FEEL.cruiseStep) {
        avasLive.varPick = cruisePick(avasLive.varPick, AVAS_CRUISE_INTERVALS.length);
        avasLive.varAt = aT;
      }
      const aInt = AVAS_CRUISE_INTERVALS[avasLive.varPick] || AVAS_CRUISE_INTERVALS[0];
      avasLive.varName = avasLive.cruise ? aInt.name : 'P5';
      avasLive.bodyRatio = aInt.ratio;
      const aLowAiry = 1 - AVAS_AIRY.lowCut * aAiry;                   // lower Shepard layers · body · punch → 0
      const aTopAiry = 1 - (1 - AVAS_AIRY.topTrim) * aAiry;            // upper 1–2 Shepard layers → ×0.60
      const phaseBase = spdNorm * 2.2;
      const center = 1.65;
      const sigma = 1.12;
      const loadLike = smooth(0.05, 0.85, aEnv);
      for (let k = 0; k < avas.layers.length; k++) {
        const pos = (phaseBase + k) % 4;
        const freq = 58 * Math.pow(2, pos);
        const bell = Math.exp(-Math.pow((pos - center) / sigma, 2));
        const aUpper = pos > center ? 1 : 0;                           // upper layers at 100 km/h = k0 (267 Hz) · k1 (533 Hz)
        const aLayAiry = lerp(aLowAiry, aTopAiry, aUpper);
        setP(avas, avas.layers[k].osc.frequency, freq, now, SMOOTH);
        setP(avas, avas.layers[k].g.gain, bell * (0.16 + 0.14 * loadLike) * aLayAiry, now, SMOOTH);
      }
      const bf = 52 * Math.pow(2, spdNorm * 1.15);
      const aBodyTau = SMOOTH + 0.24 * aC;                             // 0.14 s normal → τ 0.38 s while cruising (soft color glide)
      setP(avas, avas.bodyOsc.frequency, bf * aInt.ratio, now, aBodyTau);   // v2.26.1: root-locked 5th-body color (base P5 1.5×)
      setP(avas, avas.bodySub.frequency, bf, now, SMOOTH);                   // root stays locked
      setP(avas, avas.bodyLP.frequency, 150 + 520 * loadLike + 160 * spdNorm + 120 * aL, now, SMOOTH);
      setP(avas, avas.bodyGain.gain, (0.10 + 0.34 * loadLike + 0.10 * spdNorm) * (1 + 0.16 * aL - 0.08 * aD) * aLowAiry, now, SMOOTH);
      // v2.26.0: lowpass ceiling opened to 3,600 Hz — accel opens a touch, decel tucks it down, cruise settles slightly
      const lpBase = AVAS_TUNE.lpMin + 1940 * loadLike + 1140 * spdNorm;      // → 3,600 Hz at full load+speed
      const lpFreq = clamp(lpBase * (1 + AVAS_TUNE.driveLpUp * aL - AVAS_TUNE.driveLpDown * aD - AVAS_TUNE.driveLpCruise * aC), 180, AVAS_TUNE.lpMax);
      avasLive.lp = lpFreq;
      setP(avas, avas.lp.frequency, lpFreq, now, 0.22);
      // v2.26.0: subtle 100–200 Hz acceleration body punch (positive slope, or live OBD throttle/load)
      const aThr = (demoTimer === null && state.telAt > 0 && (aT - state.telAt) < FEEL.telStale && state.load !== null)
        ? clamp((state.load - 15) / 50, 0, 1) : 0;
      const punchAmt = clamp(Math.max(aL, aThr * 0.8), 0, 1);
      avasLive.punch = punchAmt;
      setP(avas, avas.punchOsc.frequency, AVAS_TUNE.punchHzLo + (AVAS_TUNE.punchHzHi - AVAS_TUNE.punchHzLo) * spdNorm, now, SMOOTH);
      setP(avas, avas.punchGain.gain, aEnv * (AVAS_TUNE.punchBase + AVAS_TUNE.punchBoost * punchAmt) * aLowAiry, now, SMOOTH);
      // v2.26.0/2.26.1: delicate bandpass turbine texture (turbLevel 0.36 → 0.10; trimmed further in the airy hold)
      for (let i = 0; i < avas.turb.length; i++) {
        const tb = avas.turb[i];
        const lo = AVAS_TUNE.turbHzLo * (i === 0 ? 1 : 1.08);
        const tf = lo + (AVAS_TUNE.turbHzHi - lo) * spdNorm;
        setP(avas, tb.bp.frequency, clamp(tf, AVAS_TUNE.turbHzLo, AVAS_TUNE.turbHzHi), now, SMOOTH);
        setP(avas, tb.g.gain, aEnv * AVAS_TUNE.turbLevel * (0.55 + 0.45 * spdNorm) * (1 + 0.30 * aL - 0.25 * aD) * (1 - 0.18 * aC) * (1 - 0.70 * aAiry), now, SMOOTH);
      }
      const lowSpeedMotion = 1 - smooth(0.24, 0.68, spdNorm);
      setP(avas, avas.lfoDepth.gain, 0.065 * lowSpeedMotion, now, 0.18);
      // v2.26.0 3-state drive response: accel +2.0 dB · decel −2.0 dB · cruise −0.7 dB (τ 0.22 s, zero pops)
      const aDb = AVAS_TUNE.driveDb * aL - AVAS_TUNE.driveDb * aD + AVAS_TUNE.cruiseDb * aC;
      avasLive.driveDb = aDb;
      setP(avas, avas.out.gain, aEnv * AVAS_TUNE.out * Math.pow(10, aDb / 20), now, 0.22);
    }

    // 02 Deep Horizon — THX choir bloom (v2.19.0): ascending 5-zone progression (Dm9 → Em9 → F#m11 → Gmaj9 → A6/9),
    //   idle 0–10 km/h low pair D3+A3 only, 100+ km/h airy top pair only, cruise random jazz/bossa chord loop,
    //   accel / cruise / decel driving response.
    //   cruise enter: speed held within ±3.5 km/h for 1.5 s (v2.26.1) → anchor = speed at entry, zone root locked
    //   cruise hold : chord root frozen to the zone root · every 3.5 s a random jazz/bossa quality (never twice in a row)
    //                 glides in (τ 0.25 s, coast release ×1.85) — no ladder, no reset dip · peel (top 3 ×0.78, lower 3 ×0.88) · Ooh lean
    //   cruise exit : anchor +8 / anchor −4 km/h · accelerator response ≥ 0.5 · decel response ≥ 0.5 · hard braking
    if (bloom && bloom.on) {
    const bT = performance.now() / 1000;
    const bDt = bloomLive.lastT ? clamp(bT - bloomLive.lastT, 0.005, 0.25) : 0.04;
    bloomLive.lastT = bT;

    // rolling ~0.70 s speed window → deceleration rate (km/h per s, positive = slowing down)
    const bHist = bloomLive.hist;
    bHist.push([bT, spd]);
    while (bHist.length > 2 && bT - bHist[0][0] > BLOOM_CRUISE.histWin) bHist.shift();
    const bSpan = bT - bHist[0][0];
    const bDecel = bSpan >= 0.3 ? (bHist[0][1] - spd) / bSpan : 0;

    // v2.18.0 drive-feel response — short-window Δv/Δt and Δrpm/Δt (0.35 s) + Δload/Δt, Δboost/Δt (0.80 s) from
    // fresh OBD telemetry (setTelemetry stores rpm/load/boost/speed); sound demo / no OBD → speed slope only.
    const bTelFresh = demoTimer === null && state.telAt > 0 && (bT - state.telAt) < BLOOM_DRIVE.telStale;
    const bOh = bloomLive.obdHist;
    if (bTelFresh) bOh.push([bT, state.rpm, state.load === null ? NaN : state.load, state.boost === null ? NaN : state.boost]);
    else bOh.length = 0;
    while (bOh.length > 2 && bT - bOh[0][0] > 1.1) bOh.shift();
    // v2.19.0: robust at slow OBD rates — if telemetry arrives slower than `win` (e.g. 5 Hz = 200 ms for the 0.35 s
    // speed/rpm window) the slope falls back to the previous sample instead of returning null (was: bVSl = 0 at 5 Hz).
    const bSlopeOf = (arr, col, win) => {
      if (arr.length < 2) return null;
      const lastT = arr[arr.length - 1][0], cur = arr[arr.length - 1][col];
      if (!Number.isFinite(cur)) return null;
      let ref = arr[arr.length - 2];
      for (let i = arr.length - 2; i >= 0; i--) {
        if (lastT - arr[i][0] > win) break;
        ref = arr[i];
      }
      const span = lastT - ref[0];
      if (!Number.isFinite(ref[col]) || span < Math.min(win * 0.6, 0.10) || span > 1.6) return null;
      return (cur - ref[col]) / span;
    };
    const bVSl = bSlopeOf(bHist, 1, 0.35) ?? 0;              // km/h per s  (+ accelerating / − slowing)
    const bRpmSl = bTelFresh ? bSlopeOf(bOh, 1, 0.35) : null;
    const bLoadSl = bTelFresh ? bSlopeOf(bOh, 2, 0.80) : null;
    const bBoostSl = bTelFresh ? bSlopeOf(bOh, 3, 0.80) : null;
    const bSpdUp = clamp((bVSl - BLOOM_DRIVE.accelOn) / (BLOOM_DRIVE.accelFull - BLOOM_DRIVE.accelOn), 0, 1);
    const bSpdDn = clamp((-bVSl - BLOOM_DRIVE.decelOn) / (BLOOM_DRIVE.decelFull - BLOOM_DRIVE.decelOn), 0, 1);
    // v2.19.0: OBD decel needs speed actually falling (downhill with steady speed stays ≤ 20 %); a real lift-off
    // (speed starting to fall) gets the full OBD load/rpm weight instead of being throttled by the slow initial slope
    const bSpdFall = clamp(-bVSl / BLOOM_DRIVE.spdFallFull, 0, 1);
    const bOdb = bRpmSl !== null || bLoadSl !== null || bBoostSl !== null;
    let bAccelRaw, bDecelRaw;
    if (bOdb) {
      const wS = 0.40, wL = bLoadSl !== null ? 0.34 : 0, wR = bRpmSl !== null ? 0.14 : 0, wB = bBoostSl !== null ? 0.12 : 0;
      const wSum = wS + wL + wR + wB;
      const bLoadUp = bLoadSl === null ? 0 : clamp(bLoadSl / BLOOM_DRIVE.loadFull, 0, 1);
      const bLoadDn = bLoadSl === null ? 0 : clamp(-bLoadSl / BLOOM_DRIVE.loadFull, 0, 1);
      const bRpmUp = bRpmSl === null ? 0 : clamp(bRpmSl / BLOOM_DRIVE.rpmFull, 0, 1);
      const bRpmDn = bRpmSl === null ? 0 : clamp(-bRpmSl / BLOOM_DRIVE.rpmFull, 0, 1);
      const bBstUp = bBoostSl === null ? 0 : clamp(bBoostSl / BLOOM_DRIVE.boostFull, 0, 1);
      const bBstDn = bBoostSl === null ? 0 : clamp(-bBoostSl / BLOOM_DRIVE.boostFull, 0, 1);
      bAccelRaw = clamp((wS * bSpdUp + wL * bLoadUp + wR * bRpmUp + wB * bBstUp) / wSum, 0, 1);
      // decel: only when speed is also falling — downhill (speed held, load/rpm low) is held back to ≤ 20 %
      // v2.19.0: lift-off evidence = load falling fast OR load sitting LOW (accelerator off) while speed falls; a
      // steady cruise (speed not falling → bSpdFall = 0) gives zero response, whole-seconds lift-off gives the full one.
      const bLoadLvl = (bLoadSl !== null && state.load !== null) ? clamp((BLOOM_DRIVE.loadLowRef - state.load) / BLOOM_DRIVE.loadLowSpan, 0, 1) : 0;
      const bLoadDec = Math.max(bLoadDn, bLoadLvl * clamp(bSpdFall * 2, 0, 1));
      bDecelRaw = clamp(((wS * bSpdDn + wL * bLoadDec + wR * bRpmDn + wB * bBstDn) / wSum) * (0.20 + 0.80 * bSpdFall), 0, 1);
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
    const bDecCut = 1 - BLOOM_DRIVE.decelUpperCut * bDecSm;                          // v3–v5 ×0.12 at full lift-off
    bloomLive.bend = bBend; bloomLive.driveDb = bDriveDb; bloomLive.driveSrc = bOdb ? 'obd' : 'speed';
    bloomLive.decCut = bDecCut;
    bloomLive.dbg = { vSl: bVSl, spdDn: bSpdDn, spdFall: bSpdFall, loadSl: bLoadSl, rpmSl: bRpmSl, boostSl: bBoostSl, accelRaw: bAccelRaw, decelRaw: bDecelRaw, odb: bOdb };

    // v2.19.0 cruise (steady speed) detector — cruise only: steady within ±3.5 km/h for 2.2 s. A deceleration never
    // freezes the chord: the target follows the falling speed (Decel state) instead.
    if (spd < 2) {
      bloomLive.coast = false; bloomLive.coastMode = '';
      bloomLive.stableRef = 0; bloomLive.stableSince = null; bloomLive.anchor = 0;
    } else if (!bloomLive.coast) {
      if (bloomLive.stableSince === null) { bloomLive.stableRef = spd; bloomLive.stableSince = bT; }
      if (Math.abs(spd - bloomLive.stableRef) <= BLOOM_CRUISE.band) {
        if (bT - bloomLive.stableSince >= BLOOM_CRUISE.hold) {
          bloomLive.coast = true; bloomLive.coastMode = 'steady'; bloomLive.anchor = spd;
        }
      } else {
        bloomLive.stableRef = spd; bloomLive.stableSince = bT;
      }
    } else if (spd >= bloomLive.anchor + BLOOM_CRUISE.up || bAccSm >= BLOOM_DRIVE.accelExit
               || spd <= bloomLive.anchor - BLOOM_CRUISE.down || bDecSm >= BLOOM_DRIVE.decelExit
               || bDecel > BLOOM_CRUISE.hardBrake) {
      bloomLive.coast = false; bloomLive.coastMode = '';
      bloomLive.stableRef = spd; bloomLive.stableSince = bT;
    }
    // smoothed coast 0..1 (gen.py exp_smooth: rise τ 0.85 s / fall τ 0.42 s)
    const bCoastRaw = bloomLive.coast ? 1 : 0;
    const bCoastTau = bCoastRaw > bloomLive.coastSm ? BLOOM_CRUISE.coastUpTau : BLOOM_CRUISE.coastDownTau;
    bloomLive.coastSm += (1 - Math.exp(-bDt / bCoastTau)) * (bCoastRaw - bloomLive.coastSm);
    // v2.18.0 snap the coast envelope tail (0.002 ≈ 0.15 % gain) so the setP dedupe settles to zero automation
    // once a steady cruise is reached — steady cruise must send no AudioParam events between chord changes
    if (bloomLive.coastSm > 0.998) bloomLive.coastSm = 1;
    else if (bloomLive.coastSm < 0.002) bloomLive.coastSm = 0;
    const bCoast = bloomLive.coastSm;

    // v2.19.0 cruise random chord loop: lock the zone root at cruise entry, start on the zone's base chord, then
    // every BLOOM_CRUISE.step (5 s) glide to a random quality on the same root — never the same twice in a row.
    if (bloomLive.coast) {
      if (!bloomLive.varAt) {
        bloomLive.coastZone = bloomZoneIdx(bloomLive.anchor);
        bloomLive.varPick = 0;                 // cruise starts on the zone's base chord
        bloomLive.varAt = bT;
      }
      if (bT - bloomLive.varAt >= BLOOM_CRUISE.step) {
        bloomLive.varPick = bloomCruisePick(bloomLive.varPick);            // random quality ≠ current, same root
        bloomLive.varAt = bT;
      }
      bloomLive.varName = bloomCruiseName(bloomLive.varPick);
    } else {
      bloomLive.varPick = 0; bloomLive.varAt = 0; bloomLive.coastZone = -1; bloomLive.varName = 'base';
    }

    // chord target — cosine-eased MIDI glide up the ascending progression; during cruise the random chord of the
    // locked zone root; while decelerating the target simply follows the falling speed (chord descends the zones)
    // v2.22.0: 항속(코스트) 중에는 코드·음량 글라이드 시상수를 길게(τ 0.25 → 최대 0.25×1.85 ≈ 0.46 s) —
    // 항속 중 랜덤 코드 변화와 재가속 직후의 크루즈 이탈(코드 되돌림)이 0.25 s 만에 툭 튀지 않게 완만하게.
    const bGlide = BLOOM_GLIDE * (1 + BLOOM_GLIDE_COAST_RELEASE * bCoast);
    const bZone = bloomZoneName(bloomLive.coast ? bloomLive.anchor : spd);
    const bMidis = bloomLive.coast ? bloomCruiseChord(bloomLive.coastZone, bloomLive.varPick) : bloomMidiAt(spd);
    bloomLive.midis = bMidis;
    bloomLive.chord = bZone;
    for (let i = 0; i < bloom.voices.length; i++) {
      const vo = bloom.voices[i];
      setP(bloom, vo.osc.frequency, mtof(bMidis[vo.v]), now, bGlide);
    }

    // THX micro-detune convergence: ±16 cents loose idle → ±2.4 cents locked choir at 70+ km/h
    const bConverge = clamp(spd / BLOOM_SPREAD_REF, 0, 1);
    const bSpread = BLOOM_SPREAD_CENTS * (1 - BLOOM_SPREAD_LOCK * bConverge);
    bloomLive.spread = bSpread;
    const bDriftBase = BLOOM_DRIFT_BASE_CENTS + bSpread * 0.65;
    const bDriftLfo = bSpread * 0.35;
    for (let i = 0; i < bloom.voices.length; i++) {
      const vo = bloom.voices[i];
      setP(bloom, vo.osc.detune, vo.d * bDriftBase + bBend, now, 0.38);   // v2.18.0: + drive-feel pitch bend (cents) — v2.22.0: τ 0.2 → 0.38 s
      setP(bloom, vo.driftDepth.gain, vo.d * bDriftLfo, now, 0.5);
    }

    // per-voice envelopes (v2.19.0):
    //   idle 0–10 km/h   : v0 D3 + v1 A3 only (BLOOM_IDLE_GAIN), the other four gated 0 → open in sequence over 10–24
    //   cruise           : gentle peel — top 3 ×0.65 (−3.7 dB), lower 3 ×0.88 (−1.1 dB); relaxes as accel builds; 0 in airy
    //   decel            : v3–v5 ×(1 − 0.88·decel) (×0.12 at full lift-off) — the lower three carry the descending chord
    //   airy (100+ km/h) : v0–v3 fade to 0 over 98–112 km/h; v4/v5 stay soft (×BLOOM_AIRY.topTrim)
    const bAiry = smooth(BLOOM_AIRY.from, BLOOM_AIRY.to, spd);
    const bLowRise = Math.pow(clamp((spd - 10) / (BLOOM_IDLE_RISE_END - 10), 0, 1), BLOOM_IDLE_RISE_POW);
    const bLowFac = BLOOM_IDLE_GAIN + (1 - BLOOM_IDLE_GAIN) * bLowRise;
    const bLowFacV1 = BLOOM_IDLE_GAIN_V1 + (1 - BLOOM_IDLE_GAIN_V1) * bLowRise;
    const bGate2 = smooth(BLOOM_IDLE_OPEN[2][0], BLOOM_IDLE_OPEN[2][1], spd);
    const bGate3 = smooth(BLOOM_IDLE_OPEN[3][0], BLOOM_IDLE_OPEN[3][1], spd);
    const bGate4 = smooth(BLOOM_IDLE_OPEN[4][0], BLOOM_IDLE_OPEN[4][1], spd);
    const bGate5 = smooth(BLOOM_IDLE_OPEN[5][0], BLOOM_IDLE_OPEN[5][1], spd);
    const bPeelAmt = bCoast * (1 - bAccSm) * (1 - bAiry);
    const bTopPeel = 1 - BLOOM_CRUISE.peelTop * bPeelAmt;
    const bMidPeel = 1 - BLOOM_CRUISE.peelMid * bPeelAmt;
    const bTopAiry = 1 - (1 - BLOOM_AIRY.topTrim) * bAiry;
    const bLowAiry = 1 - BLOOM_AIRY.lowCut * bAiry;
    const bEnv = [
      BLOOM_BASE_GAINS[0] * bLowFac * bMidPeel * bLowAiry,
      BLOOM_BASE_GAINS[1] * bLowFacV1 * bMidPeel * bLowAiry,
      BLOOM_BASE_GAINS[2] * (0.16 + 0.84 * clamp((spd - 10) / 30, 0, 1)) * bGate2 * bMidPeel * bLowAiry,
      BLOOM_BASE_GAINS[3] * (0.28 + 0.72 * clamp((spd - 10) / 45, 0, 1)) * bGate3 * bTopPeel * bDecCut * bLowAiry,
      BLOOM_BASE_GAINS[4] * (0.30 + 0.70 * clamp((spd - 10) / 55, 0, 1)) * bGate4 * bTopPeel * bDecCut * bTopAiry,
      BLOOM_BASE_GAINS[5] * (0.22 + 0.78 * clamp((spd - 10) / 65, 0, 1)) * bGate5 * bTopPeel * bDecCut * bTopAiry
    ];
    bloomLive.env = bEnv;
    bloomLive.airy = bAiry;
    for (let i = 0; i < bloom.voices.length; i++) {
      const vo = bloom.voices[i];
      setP(bloom, vo.g.gain, bEnv[vo.v] * 0.5, now, bGlide);
    }

    // Ooh ↔ Aah formant crossfade: leans Aah with speed, relaxes toward Ooh while cruising; v2.18.0 drive feel opens
    // +0.10 on accelerator; v2.19.0 closes ×(1 − 0.85·decel) on lift-off (→ Ooh) and blends to a subdued Ooh (0.14)
    // in the 100+ km/h airy zone.
    const bOpenSpd = BLOOM_FORMANT.openFloor
      + BLOOM_FORMANT.openSpan * clamp(spd / BLOOM_FORMANT.openSpdRef, 0, 1) * (1 - BLOOM_FORMANT.openCoastCut * bCoast);
    const bOpenDrive = clamp(bOpenSpd * (1 - BLOOM_DRIVE.decelClose * bDecSm) + BLOOM_DRIVE.accelOpen * bAccSm, 0, 1);
    const bOpen = clamp(bOpenDrive * (1 - bAiry) + BLOOM_AIRY.openTo * bAiry, 0, 1);
    bloomLive.open = bOpen;
    for (let i = 0; i < 2; i++) {
      setP(bloom, bloom.branches[i].oohMix.gain, 1 - bOpen, now, BLOOM_FORMANT.openTau);
      setP(bloom, bloom.branches[i].aahMix.gain, bOpen, now, BLOOM_FORMANT.openTau);
    }

    // calibrated output: master trim × low-speed make-up × idle trim (full ≤ 10 km/h, gone by 24 km/h)
    // × v2.18.0 drive-feel gain (+2.5 dB accel / −2.5 dB lift-brake)
    const bLift = Math.pow(10, (BLOOM_LOW_LIFT_DB * (1 - smooth(0, BLOOM_LOW_LIFT_REF, spd))) / 20);
    const bIdleTrim = Math.pow(10, (-BLOOM_IDLE_TRIM_DB * (1 - smooth(BLOOM_IDLE_TRIM_FULL, BLOOM_IDLE_TRIM_END, spd))) / 20);
    setP(bloom, bloom.out.gain, BLOOM_OUT * bLift * bIdleTrim * bDriveGain, now, 0.24);   // v2.22.0: τ 0.1 → 0.24 s (가속 +2.5 dB·감속 −2.5 dB 완만하게)
    } // end bloom (02) block

    // 03 BMW i7 Iconic — pure speed-linked synth (linear interpolation across the 4 tuned marks)
    // v2.26.0: 3-state drive response, lp ceiling 3,800 Hz, string harmonics, 2-stage harmonic unfolding, cabin taps
    if (iconic && iconic.on) {
      const iT = performance.now() / 1000;
      feelStep(iconicLive, spd, iT);
      const iL = iconicLive.accelSm, iD = iconicLive.decelSm, iC = iconicLive.cruiseSm;
      const icP = iconicParamsAt(spdNorm);
      const icEnv = spd < 2 ? 0 : iconicEnvelopeAt(spdNorm, icP.smoothStart);
      const iDb = ICONIC_TUNE.driveDb * iL - ICONIC_TUNE.driveDb * iD + ICONIC_TUNE.cruiseDb * iC;
      iconicLive.driveDb = iDb;
      setP(iconic, iconic.out.gain, icEnv * ICONIC_OUT * Math.pow(10, iDb / 20), now, 0.22);

      // v2.26.1 cruise (coasting) root-locked quality cycle: every FEEL.cruiseStep (3.5 s) a new quality from
      // ICONIC_CRUISE_QUALITIES — never the same twice in a row (pick 0 = Dm9 base, offsets 0).
      if (iconicLive.cruise && iT - iconicLive.varAt >= FEEL.cruiseStep) {
        iconicLive.varPick = cruisePick(iconicLive.varPick, ICONIC_CRUISE_QUALITIES.length);
        iconicLive.varAt = iT;
      }
      const iQual = ICONIC_CRUISE_QUALITIES[iconicLive.varPick] || ICONIC_CRUISE_QUALITIES[0];
      iconicLive.varName = iQual.name;
      iconicLive.qual = iconicLive.varPick;
      // v2.26.1 high-speed airy hold (98–112 km/h+): trim sub/streak/low-mid pad, hold only the top 3 silky pad voices
      const iAiry = smooth(ICONIC_AIRY_HOLD.from, ICONIC_AIRY_HOLD.to, spd);
      iconicLive.airy = iAiry;
      const iLowAiry = 1 - ICONIC_AIRY_HOLD.lowCut * iAiry;
      const iTopAiry = 1 - (1 - ICONIC_AIRY_HOLD.topTrim) * iAiry;

      // v2.26.0 2-stage harmonic unfolding: <55 km/h soft core pad → ~60 km/h first bloom → ~100 km/h second airy bloom
      const iBloom1 = smooth(ICONIC_TUNE.bloom1[0], ICONIC_TUNE.bloom1[1], spdNorm);
      const iBloom2 = smooth(ICONIC_TUNE.bloom2[0], ICONIC_TUNE.bloom2[1], spdNorm);
      iconicLive.bloom1 = iBloom1; iconicLive.bloom2 = iBloom2;
      // lowpass ceiling 1,600 → 2,800 Hz (v2.26.1: 3,800 → 2,800, driveLpUp 0.10 → 0.05) — accel opens gently, never shrill
      const iOpen = clamp(0.60 * smooth(0.12, 0.60, spdNorm) + 0.40 * iBloom2
                          + ICONIC_TUNE.driveLpUp * iL - ICONIC_TUNE.driveLpDown * iD - ICONIC_TUNE.driveLpCruise * iC, 0, 1);
      const iLp = ICONIC_TUNE.lpMin + (ICONIC_TUNE.lpMax - ICONIC_TUNE.lpMin) * iOpen;
      iconicLive.lp = iLp;
      setP(iconic, iconic.lp.frequency, iLp, now, 0.22);

      //   Layer 1 · Sub (counter-pitch KEPT) — trimmed to 0 in the airy hold
      setP(iconic, iconic.subBus.gain, smooth(0.06, 0.55, spdNorm) * 0.85 * (icP.sub / 100) * (1 - ICONIC_AIRY_HOLD.subCut * iAiry), now, SMOOTH);
      iconic.subOscs.forEach(s => setP(iconic, s.osc.frequency, s.f * Math.pow(2, spdNorm * s.oct), now, SMOOTH));

      //   Layer 2 · Core Pad Dm9 / Fmaj7 + silky string blend (triangle + 3rd harmonic)
      //   v2.26.1: pad bus restored to its full mark level (pad 20 → 0.95) inside the airy hold so the top 3 held voices
      //   stay audible after the 4-mark curve drops pad to 6 at 100 km/h; low/mid voices → 0, top 3 ×0.60.
      const iPadBase = (icP.pad / 100) * 0.95;
      setP(iconic, iconic.padBus.gain, lerp(iPadBase, ICONIC_AIRY_HOLD.padFull * 0.95, iAiry), now, SMOOTH);
      const icGlide = Math.pow(2, spdNorm * (icP.glide / 100));
      const icHarmOpen = smooth(0.18, 0.90, spdNorm) * 0.12;
      const icStringEnv = clamp(0.35 + 0.65 * iBloom1 + 0.10 * iL, 0, 1.15);
      const icTau = SMOOTH + 0.24 * iC;                                   // τ 0.14 s normal → 0.38 s while cruising (quality glide)
      iconic.padVoices.forEach((v, vi) => {
        // low core (≤265 Hz) always warm; the mid harmonic chord opens cleanly at the first bloom (~60 km/h)
        const open = v.f <= 265 ? 1 : (0.30 + 0.70 * iBloom1);
        const qRatio = Math.pow(2, (iQual.off[vi] || 0) / 12);          // v2.26.1 cruise quality offset (base Dm9 = 0)
        const isTop = vi >= ICONIC_AIRY_HOLD.topFrom;                    // 347.2 F4 · 444.1 A4 · 584.1 D5 — top 3 silky voices
        const iVoiceAiry = isTop ? iTopAiry : iLowAiry;
        const f0q = (v.f + v.det * 0.5) * icGlide * qRatio;
        const f1q = (v.f - v.det * 0.5) * icGlide * qRatio;
        setP(iconic, v.o1.frequency, f0q, now, icTau);
        setP(iconic, v.o2.frequency, f1q, now, icTau);
        setP(iconic, v.o2h.frequency, f0q * 2, now, icTau);
        setP(iconic, v.o3.frequency, f0q, now, icTau);
        setP(iconic, v.o3h.frequency, f0q * 3, now, icTau);
        setP(iconic, v.g.gain, v.a * 0.18 * open * iVoiceAiry, now, SMOOTH);
        setP(iconic, v.gh.gain, icHarmOpen * iVoiceAiry, now, SMOOTH);
        setP(iconic, v.gs3.gain, v.a * ICONIC_TUNE.stringTri * icStringEnv * iVoiceAiry, now, SMOOTH);
        setP(iconic, v.gs3h.gain, v.a * ICONIC_TUNE.string3rd * icStringEnv * iVoiceAiry, now, SMOOTH);
      });

      //   Layer 3 · Rising Streaks — trimmed to 0 in the airy hold
      const icStStart = icP.streakStart / 100;
      const icStSpan = icP.streakSpan / 100;
      const icStEnv = smooth(icStStart, Math.min(1, icStStart + 0.70), spdNorm);
      setP(iconic, iconic.streakBus.gain, (icP.streak / 100) * (1 - ICONIC_AIRY_HOLD.streakCut * iAiry), now, SMOOTH);
      iconic.streakVoices.forEach(v => {
        setP(iconic, v.osc.frequency, v.f0 * Math.pow(2, spdNorm * icStSpan), now, SMOOTH);
        setP(iconic, v.g.gain, v.a * icStEnv, now, SMOOTH);
      });

      //   Layer 4 · v2.26.0 second bloom (~100 km/h): airy top fifth/ninth streaks (A5 · E6 · D6) — v2.26.1: amplitudes
      //   halved and faded out again across the airy hold (98–112 km/h) instead of staying open above 100 km/h.
      setP(iconic, iconic.airyBus.gain, iBloom2 * (1 - iAiry), now, 0.24);
      iconic.airyVoices.forEach(v => {
        setP(iconic, v.osc.frequency, v.f0 * Math.pow(2, spdNorm * 0.18), now, SMOOTH);
        setP(iconic, v.g.gain, v.a * (0.55 + 0.45 * iL), now, SMOOTH);
      });
    }

    // 06 8-Bit Retro Racer — v2.26.0 (100 % original chiptune engine + quiet arpeggio pulse + accel sparkle)
    // v2.26.1: 02-style 3-state driving response, cruise arpeggio variation, 98–112 km/h airy hold, idle standby melody
    if (retro && retro.on) {
      const rT = performance.now() / 1000;
      feelStep(retroLive, spd, rT);
      const rL = retroLive.accelSm, rD = retroLive.decelSm, rC = retroLive.cruiseSm;
      const rEnv = spd < 2 ? 0 : smooth(0.02, 0.15, spdNorm) * (0.86 + 0.14 * spdNorm);
      // virtual 4-speed gearbox: pitch climbs smoothly inside each gear, subtle 3-semitone drop at an upshift
      const u = clamp(spdNorm, 0, 1);
      const edges = RETRO_TUNE.gearEdges;
      let g = 0;
      while (g < 3 && u >= edges[g + 1]) g++;
      const local = clamp((u - edges[g]) / (edges[g + 1] - edges[g]), 0, 1);
      const st = RETRO_TUNE.gearStart[g] + RETRO_TUNE.gearSpan * local;
      const hz = RETRO_TUNE.rootHz * Math.pow(2, st / 12);
      retroLive.gear = g + 1; retroLive.engineHz = hz;
      // v2.26.1: 3-state driving response — accel +1.5 dB & filter opens slightly · cruise steady 0 dB · decel −2.0 dB & filter tucked
      const rDb = RETRO_TUNE.driveUpDb * rL - RETRO_TUNE.driveDownDb * rD;
      retroLive.driveDb = rDb;
      const rAiry = smooth(RETRO_TUNE.airyFrom, RETRO_TUNE.airyTo, spd);
      retroLive.airy = rAiry;
      const rLp = clamp(RETRO_TUNE.lp * (1 + RETRO_TUNE.driveLpUp * rL - RETRO_TUNE.driveLpDown * rD) * (1 - RETRO_TUNE.airyLpClose * rAiry), 600, 2600);
      retroLive.lp = rLp;
      setP(retro, retro.engLP.frequency, rLp, now, 0.20);
      // v2.26.1 airy hold (98–112 km/h+): trim bass triangle + pulse grit, let the upper arpeggio float lightly (never silent)
      setP(retro, retro.subGain.gain, RETRO_TUNE.subGain * (1 - RETRO_TUNE.airySubCut * rAiry), now, 0.24);
      setP(retro, retro.pulseGain.gain, RETRO_TUNE.pulseGain * (1 - RETRO_TUNE.airyPulseCut * rAiry), now, 0.24);
      setP(retro, retro.subOsc.frequency, hz, now, 0.10);
      retro.pulseOscs.forEach(o => setP(retro, o.frequency, hz * 2, now, 0.10));
      setP(retro, retro.out.gain, rEnv * RETRO_TUNE.out * Math.pow(10, rDb / 20) * (1 - 0.12 * rAiry), now, 0.22);

      // v2.26.1 cruise random arpeggio: every FEEL.cruiseStep (3.5 s) a new D-rooted pattern — never the same twice in a row
      if (retroLive.cruise && rT - retroLive.varAt >= FEEL.cruiseStep) {
        retroLive.varPick = cruisePick(retroLive.varPick, RETRO_ARP_PATTERNS.length);
        retroLive.varAt = rT;
      }
      const rPat = RETRO_ARP_PATTERNS[retroLive.varPick] || RETRO_ARP_PATTERNS[0];
      retroLive.varName = rPat.name;

      if (rEnv > 0.02) {
        // background arpeggio pulse: active pattern (base D major · cruise random), step interval tightens slightly with speed
        const stepDur = lerp(RETRO_TUNE.arpStepSlow, RETRO_TUNE.arpStepFast, u);
        if (retroLive.arpNext === 0 || now - retroLive.arpNext > 1.2) retroLive.arpNext = now + 0.02;
        if (now >= retroLive.arpNext) {
          const noteMidi = rPat.notes[retroLive.arpStep % rPat.notes.length];
          const a0 = now + 0.005;
          retro.arpOsc.frequency.setValueAtTime(mtof(noteMidi), a0);
          const ag = retro.arpGain.gain;
          ag.cancelScheduledValues(a0);
          ag.setValueAtTime(0.0001, a0);
          ag.linearRampToValueAtTime(RETRO_TUNE.arpPeak * (0.75 + 0.25 * rEnv) * (1 + RETRO_TUNE.airyArpLift * rAiry), a0 + 0.012);
          ag.exponentialRampToValueAtTime(0.0008, a0 + Math.max(0.07, stepDur * RETRO_TUNE.arpGate));
          retroLive.arpStep = (retroLive.arpStep + 1) % rPat.notes.length;
          retroLive.arpNext = now + stepDur;
        }
        // brief chiptune sparkle when accelerating briskly (≥ 3 s cooldown — never spams)
        if (spd >= RETRO_TUNE.sparkMinSpd && retroLive.accelSm >= RETRO_TUNE.sparkAccel
            && (rT - retroLive.lastSpark) >= RETRO_TUNE.sparkCooldown) {
          retroLive.lastSpark = rT;
          const t0 = now + 0.01;
          const sg = retro.sparkGain.gain, sf = retro.sparkOsc.frequency;
          try {
            sf.cancelScheduledValues(t0); sg.cancelScheduledValues(t0);
            sg.setValueAtTime(0.0001, t0);
            for (let i = 0; i < RETRO_TUNE.sparkSteps.length; i++) {
              const ti = t0 + i * 0.075;
              sf.setValueAtTime(mtof(RETRO_TUNE.sparkBase + RETRO_TUNE.sparkSteps[i]), ti);
              sg.setValueAtTime(0.0001, ti);
              sg.linearRampToValueAtTime(RETRO_TUNE.sparkPeak, ti + 0.010);
              sg.exponentialRampToValueAtTime(0.0008, ti + 0.068);
            }
          } catch (_) {}
        }
      } else {
        retroLive.arpNext = 0; retroLive.arpStep = 0;
      }
      // v2.26.1 idle standby melody (power ON, speed < 2 km/h, no demo): tick-tock-tick-tock on its own soft bus
      retroIdleTick(now);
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
      allowEngineSimRetryNow();   // v2.23.0: explicit power-on retries a failed Engine_Sim init immediately
      ensureAudio();
      apply(true);
      // v2.25.3: Android Chrome can still be resuming the AudioContext from the tap gesture when the first
      // apply(true) runs (ctx.state === 'suspended'), dropping that wake-up. Once resume() settles, run
      // apply(true) again so the selected preset (including Engine_Sim 04/05) wakes immediately.
      if (ctx && ctx.state !== 'running') {
        try {
          const p = ctx.resume();
          if (p && typeof p.then === 'function') {
            p.then(() => {
              if (state.power || demoTimer !== null) apply(true);
            }).catch(() => {});
          }
        } catch (_) {}
      }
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
    if (p === 'v8' || p === 'harley') allowEngineSimRetryNow();   // v2.23.0: explicit re-select retries immediately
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
   *                              → Deep Horizon cruise (2.2 s steady hold) enters during the hold (~7.4 s),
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
    allowEngineSimRetryNow();   // v2.23.0: explicit demo start retries a failed Engine_Sim init immediately
    ensureAudio();
    stopDemo();
    // v2.18.0: a demo starting from whatever speed was last shown (e.g. OBD 80 km/h) must not read as a
    // sudden deceleration — start the slope/drive history clean at 0 km/h.
    bloomLive.hist = []; bloomLive.obdHist = []; bloomLive.accelSm = 0; bloomLive.decelSm = 0; bloomLive.lastT = 0;
    // v2.26.0: the 01/03/06 drive-feel trackers start clean at 0 km/h as well (a demo started from an OBD speed
    // must not read as a sudden deceleration)
    [avasLive, iconicLive, retroLive].forEach(l => {
      l.hist = []; l.obd = []; l.lastT = 0; l.accelSm = 0; l.decelSm = 0;
      if ('cruiseSm' in l) l.cruiseSm = 0;
      if ('cruise' in l) { l.cruise = false; l.stableRef = 0; l.stableSince = null; l.anchor = 0; }
      if ('arpNext' in l) { l.arpNext = 0; l.arpStep = 0; }
      if ('varPick' in l) { l.varPick = 0; l.varAt = 0; }
      if ('decelRate' in l) l.decelRate = 0;
      if ('idleNext' in l) { l.idleNext = 0; l.idleOn = false; l.idleStep = 0; }
    });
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

  /* v2.23.0: read-only AudioContext buffer diagnostics.
   * AudioPlaybackStats (experimental, Chrome 140+): ctx.playbackStats → { underrunEvents, underrunDuration (s),
   * totalDuration (s), averageLatency / minimumLatency / maximumLatency (s) } — live, refreshed once a second.
   * Every field is optional-chained; unsupported browsers get null / false instead of throwing. */
  function getAudioStats() {
    const out = {
      contextCreated: !!ctx,
      latencyHintMs: Math.round(AUDIO_LATENCY_HINT * 1000),
      baseLatencyMs: null, outputLatencyMs: null, averageLatencyMs: null,
      playbackStatsSupported: false, underrunEvents: null, underrunMs: null, totalDurationMs: null
    };
    if (!ctx) return out;
    try { if (Number.isFinite(ctx.baseLatency)) out.baseLatencyMs = Math.round(ctx.baseLatency * 1000); } catch (_) {}
    try { if (Number.isFinite(ctx.outputLatency)) out.outputLatencyMs = Math.round(ctx.outputLatency * 1000); } catch (_) {}
    let ps = null;
    try { ps = ctx.playbackStats || null; } catch (_) {}
    if (ps) {
      out.playbackStatsSupported = true;
      try { if (Number.isFinite(ps.underrunEvents)) out.underrunEvents = ps.underrunEvents; } catch (_) {}
      try { if (Number.isFinite(ps.underrunDuration)) out.underrunMs = Math.round(ps.underrunDuration * 1000); } catch (_) {}
      try { if (Number.isFinite(ps.totalDuration)) out.totalDurationMs = Math.round(ps.totalDuration * 1000); } catch (_) {}
      try { if (Number.isFinite(ps.averageLatency)) out.averageLatencyMs = Math.round(ps.averageLatency * 1000); } catch (_) {}
    }
    return out;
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
      bloomVar: bloomLive.varName,                                    // v2.19.0 cruise random chord quality
      bloomVarPick: bloomLive.varPick,                                // 0 = zone base, 1..10 = BLOOM_CRUISE_CHORDS[pick−1]
      bloomCoastRoot: bloomLive.coastZone >= 0 ? BLOOM_ZONES[bloomLive.coastZone].root : 0,   // locked zone root while cruising
      bloomAiry: Math.round(bloomLive.airy * 1000) / 1000,            // v2.19.0 high-speed airy blend 0..1 (98–112 km/h)
      bloomDecCut: Math.round(bloomLive.decCut * 1000) / 1000,        // v2.19.0 decel upper-voice factor (×0.12 at full lift-off)
      bloomFreq: bloom ? bloom.voices.map(vo => Math.round(vo.osc.frequency.value * 100) / 100) : [],
      bloomGain: bloom ? bloom.voices.map(vo => Math.round(vo.g.gain.value * 100000) / 100000) : [],   // actual voice gains
      bloomOut: bloom ? Math.round(bloom.out.gain.value * 10000) / 10000 : 0,                          // actual out gain
      // v2.18.0 drive-feel response diagnostics (accel/decel envelopes, pitch bend cents, gain dB, signal source)
      bloomAccel: Math.round(bloomLive.accelSm * 1000) / 1000,
      bloomDecel: Math.round(bloomLive.decelSm * 1000) / 1000,
      bloomBend: Math.round(bloomLive.bend * 10) / 10,
      bloomDriveDb: Math.round(bloomLive.driveDb * 100) / 100,
      bloomDriveSrc: bloomLive.driveSrc,
      bloomDriveDbg: bloomLive.dbg || null,   // v2.19.0 raw slope diagnostics (verification)
      // preset routing gates (diagnostics / no-overlap verification)
      gates: {
        avas: avas ? Math.round(avas.bus.gain.value * 1000) / 1000 : 0,
        bloom: bloom ? Math.round(bloom.bus.gain.value * 1000) / 1000 : 0,
        iconic: iconic ? Math.round(iconic.bus.gain.value * 1000) / 1000 : 0,
        retro: retro ? Math.round(retro.bus.gain.value * 1000) / 1000 : 0,
        es: esBus ? Math.round(esBus.gain.value * 1000) / 1000 : 0
      },
      // v2.26.0 diagnostics: 01/03 sweet-spot upgrade + 06 retro state
      avasLp: avas ? Math.round(avas.lp.frequency.value) : 0,
      avasOut: avas ? Math.round(avas.out.gain.value * 10000) / 10000 : 0,
      avasAccel: Math.round(avasLive.accelSm * 1000) / 1000,
      avasDecel: Math.round(avasLive.decelSm * 1000) / 1000,
      avasCruise: Math.round(avasLive.cruiseSm * 1000) / 1000,
      avasDriveDb: Math.round(avasLive.driveDb * 100) / 100,
      avasCruiseVar: avasLive.varName, avasCruisePick: avasLive.varPick,        // v2.26.1 cruise 5th-body color (P5 · m3 · M3 · P4 · M6 · N5)
      avasBodyRatio: Math.round(avasLive.bodyRatio * 10000) / 10000,            // v2.26.1 5th-body frequency ratio (base 1.5)
      avasAiry: Math.round(avasLive.airy * 1000) / 1000,                        // v2.26.1 high-speed airy hold 0..1 (98–112 km/h)
      avasTurbHz: avas ? Math.round(avas.turb[0].bp.frequency.value) : 0,
      avasTurbGain: avas ? Math.round(avas.turb[0].g.gain.value * 10000) / 10000 : 0,
      avasPunchGain: avas ? Math.round(avas.punchGain.gain.value * 10000) / 10000 : 0,
      iconicLp: iconic ? Math.round(iconic.lp.frequency.value) : 0,
      iconicOut: iconic ? Math.round(iconic.out.gain.value * 10000) / 10000 : 0,
      iconicAccel: Math.round(iconicLive.accelSm * 1000) / 1000,
      iconicDecel: Math.round(iconicLive.decelSm * 1000) / 1000,
      iconicCruise: Math.round(iconicLive.cruiseSm * 1000) / 1000,
      iconicDriveDb: Math.round(iconicLive.driveDb * 100) / 100,
      iconicCruiseVar: iconicLive.varName, iconicCruisePick: iconicLive.varPick,   // v2.26.1 cruise quality (Dm9 · Dm7 · Dmaj9 · Dsus4 · D6/9)
      iconicFreq: iconic ? iconic.padVoices.map(v => Math.round(v.o1.frequency.value * 10) / 10) : [],
      iconicBloom1: Math.round(iconicLive.bloom1 * 1000) / 1000,
      iconicBloom2: Math.round(iconicLive.bloom2 * 1000) / 1000,
      iconicAiry: iconic ? Math.round(iconic.airyBus.gain.value * 1000) / 1000 : 0,
      iconicAiryHold: Math.round(iconicLive.airy * 1000) / 1000,               // v2.26.1 high-speed airy hold 0..1 (98–112 km/h)
      retroGear: retroLive.gear,
      retroHz: Math.round(retroLive.engineHz * 100) / 100,
      retroAccel: Math.round(retroLive.accelSm * 1000) / 1000,
      retroDecel: Math.round(retroLive.decelSm * 1000) / 1000,                 // v2.26.1
      retroCruise: Math.round(retroLive.cruiseSm * 1000) / 1000,               // v2.26.1
      retroDriveDb: Math.round(retroLive.driveDb * 100) / 100,                 // v2.26.1 3-state response dB (+1.5 accel · −2.0 decel)
      retroLp: Math.round(retroLive.lp),                                       // v2.26.1 engine pulse lowpass (1,900 base)
      retroAiry: Math.round(retroLive.airy * 1000) / 1000,                     // v2.26.1 high-speed airy hold 0..1 (98–112 km/h)
      retroArpPat: retroLive.varName,                                         // v2.26.1 cruise arpeggio pattern (Dmaj · Dmin · Dsus4 · D6)
      retroIdle: retroLive.idleOn,                                            // v2.26.1 0 km/h standby melody active
      retroIdleStep: retroLive.idleStep,
      retroArpStep: retroLive.arpStep,
      retroSparkAt: retroLive.lastSpark >= 0 ? Math.round(retroLive.lastSpark * 100) / 100 : null,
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
      esAttempts: es.attempts,                                 // v2.23.0: Engine_Sim init attempts (diagnostics)
      esFailures: es.failures,                                 // v2.23.0: consecutive failures (0 = healthy)
      esRetryInMs: es.nextRetryAt > performance.now() ? Math.ceil(es.nextRetryAt - performance.now()) : 0,
      audio: getAudioStats(),                                  // v2.23.0: AudioContext latency + playbackStats underrun readout
      // v2.17.0 diagnostics: on-demand 01–03 synth lifecycle + AudioParam automation dedupe counters
      synthsOn: { avas: !!(avas && avas.on), bloom: !!(bloom && bloom.on), iconic: !!(iconic && iconic.on), retro: !!(retro && retro.on) },
      liveOscs: (avas ? avas.oscs.length : 0) + (bloom ? bloom.oscs.length : 0) + (iconic ? iconic.oscs.length : 0) + (retro ? retro.oscs.length : 0),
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
    clearEngineSimRetry();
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
    getState, getAudioStats, onChange,
    setPower, togglePower,
    setPreset, setVolume, setFadeSpeed,
    setSpeed, setTelemetry,
    runDemo, stopDemo,
    _setCruiseRng: (fn) => { cruiseRng = (typeof fn === 'function') ? fn : Math.random; },   // v2.19.0/2.26.1 verification hook
    DEMO_DURATION
  };

  // Warm the vendored Engine_Sim ES module in the background (fetch only — audio starts on demand).
  if (typeof document !== 'undefined') { try { loadEngineSim(); } catch (_) {} }
})(window);
