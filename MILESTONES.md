# ECHO — Milestones & Verification Log

## Roadmap

- **Milestone 0 — Acoustic Engine & Calibration Stage:** `COMPLETED`
  - Establish `ARCHITECTURE.md` and `MILESTONES.md`.
  - Scaffold Vite + TypeScript (`strict: true`) with `three`, `meyda`, and Swiss hairline CSS.
  - Implement `AudioTypes.ts` and `AudioEngine.ts` (Microphone, Local Audio File, Calibrated Signal Generator + Log Sweep, Meyda + FFT parabolic peak + EMA smoothing + transient detection).
  - Implement `SceneManager.ts`, `BaseExperience.ts`, and `00_CalibrationLab/CalibrationExperience.ts` (dual-trace 3D radial FFT harmonic ring + frequency markers + GLSL time-domain oscilloscope ribbon).
  - Implement `HUD.ts` with museum-plaque layout, input controls, live telemetry readout, and `[H]` gallery mode toggle.

- **Milestone 1 — Living Sound (Organic Cymatics / Harmonic Membrane):** `COMPLETED`
- **Milestone 2 — Cymatica (Standing-Wave & Chladni Resonance):** `COMPLETED`
- **Milestone 3 — Sound Universe (Gravitational & Curl-Noise Cosmic Simulation):** `COMPLETED`
- **Milestone 4 — Soundscapes (Spectral Time-Frequency Topography):** `COMPLETED`
- **Milestone 5 — Sound DNA (Deterministic Acoustic Fingerprinting & Archival Export):** `COMPLETED`

---

## Verification Log

> Record build status, FPS/runtime verification, and completed files at the end of each milestone.

### Milestone 0 — Acoustic Engine & Calibration Stage (`COMPLETED` — 2026-12-06)
- **Build:** `npm run build` (`tsc && vite build`) passed with 0 TypeScript or bundling errors (`dist/assets/index-*.js`, `dist/assets/index-*.css`).
- **Runtime & Performance:** Verified at `http://localhost:5173/` (`1440×900`) with 0 console errors and **116–120 FPS**.
- **Acoustic Verification:**
  - `SIGNAL GEN` (`440.0 Hz` `SINE`, gain `0.18`): `STATE: TONAL_HARMONIC`, `PEAK HZ: 439.9 Hz`, `LEVEL: -22.2 dB`, `CENTROID: 441 Hz`, `FLATNESS: 0.000`, `MID: 0.27`.
  - `SWEEP 60→1200 Hz`: continuous logarithmic frequency sweep verified in both slider readout and `PEAK HZ` tracking.
  - `AUDIO FILE` drawer (`LOAD FILE`, `PLAY`, time scrubber) and `[H] HIDE HUD` gallery mode verified.
- **Completed Files:**
  - `ARCHITECTURE.md`, `MILESTONES.md`
  - `package.json`, `tsconfig.json`, `index.html`, `src/vite-env.d.ts`, `src/style.css`, `src/main.ts`
  - `src/audio/AudioTypes.ts`, `src/audio/AudioEngine.ts`
  - `src/engine/BaseExperience.ts`, `src/engine/SceneManager.ts`
  - `src/experiences/00_CalibrationLab/CalibrationExperience.ts`
  - `src/ui/HUD.ts`

### Milestone 1 — Living Sound (`COMPLETED` — 2026-12-06)
- **Port Isolation:** Locked Vite dev server to `5188` (`preview: 4188`, `strictPort: true`) in `vite.config.ts`, `package.json`, and `ARCHITECTURE.md`.
- **Build:** `npm run build` (`tsc && vite build`) passed with 0 TypeScript or GLSL errors (`dist/assets/index-*.js`, `dist/assets/index-*.css`).
- **Runtime & Performance:** Verified at `http://localhost:5188/` (`1440×900`) with 0 console errors, 0 shader errors, and **120 FPS**.
- **Acoustic & Visual Verification:**
  - Default view `[01 LIVING SOUND]` active with epistemic badge `MODE 01 // LIVING SOUND — GENERATIVE ACOUSTIC MORPHOLOGY`, `IcosahedronGeometry(1.6, 64)` custom GLSL displacement/lighting, hairline reticle rings, and restrained `UnrealBloomPass` (`strength: 0.24`, `radius: 0.35`, `threshold: 0.85`).
  - `SIGNAL GEN` at `110.0 Hz` `SINE` (`STATE: TONAL_HARMONIC`, `PEAK HZ: 109.8 Hz`, `CENTROID: 111 Hz`, `BASS: 0.36`): macro low-frequency lobes with cool slate-cyan rim.
  - `SIGNAL GEN` at `880.0 Hz` `SINE` (`STATE: TONAL_HARMONIC`, `PEAK HZ: 879.9 Hz`, `CENTROID: 880 Hz`, `MID: 0.06`): tighter harmonic ridges with bone-silver rim luminescence.
  - Clean switching between `[01 LIVING SOUND]` and `[00 CALIBRATION]` verified.
- **Added / Modified Files:**
  - `vite.config.ts`, `package.json`, `ARCHITECTURE.md`, `MILESTONES.md`
  - `src/experiences/01_LivingSound/livingSound.vert.glsl`
  - `src/experiences/01_LivingSound/livingSound.frag.glsl`
  - `src/experiences/01_LivingSound/LivingSoundExperience.ts`
  - `src/engine/SceneManager.ts`, `src/ui/HUD.ts`, `src/main.ts`

### Milestone 2 — Cymatica (`COMPLETED` — 2026-12-06)
- **Build:** `npm run build` (`tsc && vite build`) passed with 0 TypeScript or GLSL errors (`dist/assets/index-*.js`, `dist/assets/index-*.css`).
- **Runtime & Performance:** Verified at `http://localhost:5188/` (`1440×900`) with 0 console errors, 0 WebGL/GLSL errors, and **120 FPS** steady (`65,536` GPGPU particles).
- **Physics & Acoustic Verification:**
  - `GPUComputationRenderer` (`256×256` float position texture) solving Chladni standing-wave gradient descent + stochastic antinode jitter + transient plate-tap excitation + secondary harmonic overtone layer.
  - `[SIGNAL GEN]` at `220.0 Hz`: `EIGENMODE (3, 4)`, `RESONANCE LOCK 98%–99%`, `120 FPS`.
  - `[SIGNAL GEN]` at `440.0 Hz`: `EIGENMODE (4, 5)`, `RESONANCE LOCK 99%`, `120 FPS`.
  - `[SWEEP 60→1200 Hz]`: continuous modal transitions `(1, 2)` → `(2, 3)` → `(1, 4)` with dynamic particle re-crystallization.
  - Clean FBO/texture/material disposal verified across `[00 CALIBRATION]` ↔ `[01 LIVING SOUND]` ↔ `[02 CYMATICA]`.
- **Added / Modified Files:**
  - `src/experiences/04_Cymatica/cymaticaSim.frag.glsl`
  - `src/experiences/04_Cymatica/cymaticaPoints.vert.glsl`
  - `src/experiences/04_Cymatica/cymaticaPoints.frag.glsl`
  - `src/experiences/04_Cymatica/cymaticaPlate.frag.glsl`
  - `src/experiences/04_Cymatica/CymaticaExperience.ts`
  - `src/engine/BaseExperience.ts`, `src/engine/SceneManager.ts`, `src/ui/HUD.ts`, `src/main.ts`, `MILESTONES.md`

### Milestone 3 — Sound Universe (`COMPLETED` — 2026-12-06)
- **Build:** `npm run build` (`tsc && vite build`) passed with 0 TypeScript or GLSL errors (`dist/assets/index-*.js`, `dist/assets/index-*.css`).
- **Runtime & Performance:** Verified at `http://localhost:5188/` (`1280×800`) with 0 console errors, 0 WebGL/GLSL errors, and **120 FPS** steady (`102,400` GPGPU particles).
- **Simulation & Acoustic Verification:**
  - `GPUComputationRenderer` (`320×320` float texture) computing divergence-free 3D curl noise via analytical Simplex noise derivatives, 2-arm logarithmic spiral galactic disk attractor, `uSubBass`/`uBass` core gravitational breathing, `uTransientEnergy` expanding supernova shock-shell, and GPU particle lifecycle respawning.
  - `[SIGNAL GEN]` & `[SWEEP 60→1200 Hz]`: `PARTICLES: 102.4K`, `VORTICITY / FLUX: 0.058 → 0.091`, `FPS: 120`.
  - Clean FBO/texture/material disposal verified across all 4 modes (`[00 CALIBRATION]` ↔ `[01 LIVING SOUND]` ↔ `[02 CYMATICA]` ↔ `[03 UNIVERSE]`) at `120 FPS`.
- **Added / Modified Files:**
  - `src/experiences/02_SoundUniverse/universeSim.frag.glsl`
  - `src/experiences/02_SoundUniverse/universePoints.vert.glsl`
  - `src/experiences/02_SoundUniverse/universePoints.frag.glsl`
  - `src/experiences/02_SoundUniverse/SoundUniverseExperience.ts`
  - `src/ui/HUD.ts`, `src/main.ts`, `MILESTONES.md`

### Milestone 4 — Soundscapes (`COMPLETED` — 2026-12-06)
- **Build:** `npm run build` (`tsc && vite build`) passed with 0 TypeScript or GLSL errors (`dist/assets/index-*.js`, `dist/assets/index-*.css`).
- **Runtime & Performance:** Verified at `http://localhost:5188/` (`1440×900`) with 0 console errors, 0 WebGL/GLSL errors, and **120 FPS** steady.
- **Topography & Camera Verification:**
  - Pre-allocated `256×180` ring-buffer `Uint8Array` + `THREE.DataTexture` (`RedFormat`, `LinearFilter`, `RepeatWrapping`) driving `PlaneGeometry(16, 22, 255, 179)` with logarithmic `20 Hz–16 kHz` binning and Hanning edge taper.
  - Neighbor-sampled vertex normals, `fwidth` anti-aliased LIDAR contour lines, `#060608` exponential horizon fog, and `PEAK ELEVATION: -22.2 dB` during `[SIGNAL GEN]` sweep.
  - Camera presets `[1 ORBITAL]`, `[2 FLYTHROUGH]`, and `[3 TOPOGRAPHIC]` verified via UI and hotkeys at `120 FPS`.
  - Clean disposal verified across all 5 modes (`[00 CALIBRATION]` ↔ `[01 LIVING SOUND]` ↔ `[02 CYMATICA]` ↔ `[03 UNIVERSE]` ↔ `[04 SOUNDSCAPES]`).
- **Added / Modified Files:**
  - `src/experiences/03_Soundscapes/soundscapes.vert.glsl`
  - `src/experiences/03_Soundscapes/soundscapes.frag.glsl`
  - `src/experiences/03_Soundscapes/SoundscapesExperience.ts`
  - `src/engine/BaseExperience.ts`, `src/engine/SceneManager.ts`, `src/ui/HUD.ts`, `src/main.ts`, `MILESTONES.md`

### Milestone 5 — Sound DNA (`COMPLETED` — 2026-12-16)
- **Build:** `npm run build` (`tsc && vite build`) passed with 0 TypeScript or bundling errors across 44 modules (`dist/assets/index-*.js`, `dist/assets/index-*.css`).
- **Runtime & Performance:** Verified at `http://localhost:5188/` with 0 console errors across all 6 modes (`[00 CALIBRATION]` through `[05 SOUND DNA]`) at **112–120 FPS** steady (`86 FPS` on initial Mode 05 mount).
- **Offline MIR & Archival Export Verification:**
  - `OfflineDNAAnalyzer.ts`: 360-slice polar FFT + Meyda (`rms`, `subBass`, `bass`, `mid`, `treble`, `spectralCentroid`, `spectralFlatness`, 6 normalized `mfcc` coefficients, spectral flux `transientSpike`) + deterministic 12-char hex Specimen ID + `MicSpecimenRecorder` + `OfflineAudioContext` reference synthesis.
  - Distinct Specimen IDs & polar geometries verified:
    - Reference Specimen: `F342DFDB6BB0` (`4.00s`, `99.9%` harmonic ratio)
    - `low_hum.wav`: `D3F382F3B538` (`2.00s`, `100.0%` harmonic ratio)
    - `high_transient.wav`: `2D0465293BB1` (`2.00s`, `100.0%` harmonic ratio)
  - `[EXPORT 4K PNG]` (`3840×3840` archival plate `echo-dna-*.png`) and `[EXPORT SVG]` (`echo-dna-*.svg`) triggers verified with 0 errors.
  - Clean switching and GPU disposal verified across all 6 modes (`00` through `05`).
- **Added / Modified Files:**
  - `src/audio/OfflineDNAAnalyzer.ts`, `src/audio/AudioEngine.ts`
  - `src/experiences/05_SoundDNA/SoundDNAExperience.ts`, `src/experiences/05_SoundDNA/SoundDNAExporter.ts`
  - `src/ui/HUD.ts`, `src/main.ts`, `MILESTONES.md`
