# ECHO — See What You Hear: Architecture

This document is the persistent technical contract for **ECHO**, an experimental, museum-grade digital sound laboratory and computational art web application. Every future session must read this file and `MILESTONES.md` first before making changes.

---

## 1. Technology Stack (Locked)

- **Build & Language:** Vite + TypeScript (`"strict": true`, no `any` leaks).
- **Port Lock (Isolation):** Dev server locked exclusively to port **`5188`** (`strictPort: true`) and preview to **`4188`** (`vite.config.ts`), isolating ECHO from other local dev servers (e.g., ports `5173`/`3000`).
- **3D / WebGL:** Three.js (`three`, `@types/three`).
- **Audio Feature Extraction / DSP:** Meyda (`meyda`, `@types/meyda`) + native Web Audio API.
- **Styling & DOM:** Pure modern CSS (Swiss hairline grid, CSS custom properties). **Zero UI frameworks** (no React, Tailwind, MUI, Bootstrap, etc.). Keep the DOM minimal and let WebGL own 100% of the viewport.

---

## 2. Privacy & Zero Backend Contract

- **100% Client-Side Processing:** All audio capture, file decoding, signal synthesis, FFT, and feature extraction run locally in the browser via the Web Audio API (`AudioContext`, `AnalyserNode`, `OscillatorNode`, `MediaElementAudioSourceNode`, `MediaStreamAudioSourceNode`).
- **Zero External Calls:** No external APIs, no telemetry uploads, no analytics, no user accounts, no cloud storage.

---

## 3. Directory Structure & Module Boundaries

```text
src/
├── audio/          # Pure TypeScript DSP & feature extraction.
│                   # Outputs an immutable-contract AudioTelemetry frame struct.
│                   # STRICT RULE: Zero Three.js imports allowed in src/audio/.
├── engine/         # Three.js SceneManager (DPR clamped to Math.min(window.devicePixelRatio, 2)),
│                   # camera rig, OrbitControls, resize handler, and BaseExperience interface
│                   # (mount, update(telemetry, dt), unmount, dispose).
├── experiences/    # Self-contained visualization modules implementing BaseExperience.
│   └── 00_CalibrationLab/
├── ui/             # Minimalist museum-plaque HUD, input switcher, tone generator controls,
│                   # and live monospace telemetry readout.
├── main.ts         # Application bootstrap & render loop coordinator.
└── style.css       # Swiss hairline grid, typography, and design tokens.
```

---

## 4. Visual & UI Anti-Patterns (STRICTLY FORBIDDEN)

- **No AI-slop aesthetics:** NO purple/pink neon gradients, NO rounded card grids, NO glowing pill buttons, NO glassmorphism blobs, NO cluttered dashboards.
- **Aesthetic Direction:** Dieter Rams / Teenage Engineering / Ryoji Ikeda.
  - Deep obsidian background: `#060608`
  - Crisp bone typography: `#EAEAE6`
  - Muted tungsten accents: `#8A8A82`
  - Signal amber (only for active acoustic thresholds / clipping / active states): `#E5A93C`
  - Hairline borders: `1px solid rgba(234, 234, 230, 0.14)`
  - Border radius: `0px` everywhere.
  - Telemetry font: `'JetBrains Mono', 'SF Mono', ui-monospace, monospace`

---

## 5. Performance Contract

- **Target Frame Rate:** 60–120 FPS on macOS Apple Silicon.
- **DPR Clamping:** Renderer pixel ratio MUST be clamped to `Math.min(window.devicePixelRatio, 2)` for macOS Retina performance.
- **Zero Per-Frame Allocations:** Zero object allocations (`new THREE.Vector3`, `new Float32Array`, `new Uint8Array`, object literals in hot paths where avoidable) inside `requestAnimationFrame`. Pre-allocate all typed arrays, vectors, matrices, and telemetry buffers at initialization.
- **GPU Resource Hygiene:** Every `BaseExperience` must properly dispose all geometries, materials, textures, and render targets on `dispose()` / experience switch.
- **Audio Node Hygiene:** Switching between Microphone, Audio File, and Signal Generator must cleanly disconnect nodes, stop active `MediaStream` tracks, and avoid leaking `AudioContext` instances or oscillator nodes.
