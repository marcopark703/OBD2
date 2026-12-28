# Third-Party Notice — Engine_Sim

The JavaScript files in this directory (`vendor/engine-sim/`) are an unmodified copy of the
`src/` modules of **Engine_Sim**, used by OBD2's `04 Muscle V8` and `05 Harley V-Twin`
virtual drive-sound presets (v2.14.0).

| | |
| --- | --- |
| Project | Engine_Sim — Procedural car engine audio for the browser |
| Author | Yigit Salih Emecen |
| Source | https://github.com/YigitSalihEmecen/Engine_Sim |
| Live demo | https://yigitsalihemecen.github.io/Engine_Sim/ |
| Vendored commit | `c3ff61031050f1fc280a864f4bb445f30aeaa0a3` (2026-10-18, `main`) |
| License | MIT (declared in the upstream `README.md` — “MIT licence.” — and `package.json` `"license": "MIT"`) |

## Files copied verbatim

- `engine-sim.js` — public API and orchestration
- `profiles.js` — engine and vehicle data, firing geometry helpers
- `presets.js` — preset schema and normalisation
- `pulse.js` — firing geometry → PeriodicWave tables / combustion spec
- `combustion-worklet.js` — AudioWorklet combustion event source
- `resonators.js` — exhaust waveguides, muffler, intake resonator, cabin filter
- `layers.js` — transmission, turbo, noise beds, transients
- `character.js` — exhaust flow noise, sub layer, character modulator
- `inputs.js` — live input defaults / schema
- `physics.js` — drivetrain, clutch and driveline compliance
- `gearbox.js` — gear-ratio design
- `shift.js` — gear-shift state machine
- `fx.js` — EQ, reverb, stereo widener, compressor, safety clipper

Not copied: the upstream `gate.js` (H-pattern UI), test suite, sample audio, tools and
HTML pages. None of the vendored files were edited; the OBD2-specific integration
(virtual 6-/5-speed gearbox, slope-based virtual throttle, torque-only calibration) lives in
OBD2's own `sound-engine.js`, not here.

## License note

At the vendored commit the upstream repository does not contain a standalone `LICENSE`
file; its license is stated in `README.md` (“MIT licence.”) and in `package.json`
(`"license": "MIT"`). The MIT License text follows.

## MIT License

Copyright (c) Yigit Salih Emecen

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
