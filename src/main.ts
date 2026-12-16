import './style.css';
import { AudioEngine } from './audio/AudioEngine';
import { GeneratorWaveform } from './audio/AudioTypes';
import { BaseExperience } from './engine/BaseExperience';
import { SceneManager } from './engine/SceneManager';
import {
  decodeAudioFileToSpecimen,
  decodeBlobToSpecimen,
  MicSpecimenRecorder,
} from './audio/OfflineDNAAnalyzer';
import { CalibrationExperience } from './experiences/00_CalibrationLab/CalibrationExperience';
import { LivingSoundExperience } from './experiences/01_LivingSound/LivingSoundExperience';
import { SoundUniverseExperience } from './experiences/02_SoundUniverse/SoundUniverseExperience';
import { SoundscapesExperience } from './experiences/03_Soundscapes/SoundscapesExperience';
import { CymaticaExperience } from './experiences/04_Cymatica/CymaticaExperience';
import { SoundDNAExperience } from './experiences/05_SoundDNA/SoundDNAExperience';
import { ExperienceId, HUD } from './ui/HUD';

const canvas = document.getElementById('echo-canvas');
const hudRoot = document.getElementById('hud-root');

if (!(canvas instanceof HTMLCanvasElement) || !(hudRoot instanceof HTMLElement)) {
  throw new Error('ECHO bootstrap failed: missing #echo-canvas or #hud-root');
}

const webglCanvas: HTMLCanvasElement = canvas;

const audioEngine = new AudioEngine();
const sceneManager = new SceneManager(canvas);
const hud = new HUD(hudRoot, audioEngine);
const dnaRecorder = new MicSpecimenRecorder();
let dnaRecordStart = 0;
let dnaRecordTimer = 0;
let activeModeId: ExperienceId = 'living-sound';

// 10-Second Canvas Clip Recorder
let clipRecorder: MediaRecorder | null = null;
let clipChunks: Blob[] = [];
let clipTimer = 0;
let clipStart = 0;

function syncUrlHash(): void {
  const cfg = audioEngine.getGeneratorConfig();
  const params = new URLSearchParams();
  params.set('mode', activeModeId);
  params.set('gain', cfg.gain.toFixed(2));
  params.set('freq', String(Math.round(cfg.frequency)));
  params.set('wave', cfg.waveform);
  if (cfg.sweepActive) params.set('sweep', '1');
  history.replaceState(null, '', `#${params.toString()}`);
}

function parseUrlHash(): ExperienceId {
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw) return 'living-sound';
  const params = new URLSearchParams(raw);
  const modeParam = params.get('mode') as ExperienceId | null;
  const validModes: ExperienceId[] = [
    'calibration',
    'living-sound',
    'cymatica',
    'universe',
    'soundscapes',
    'sound-dna',
  ];
  const waveParam = params.get('wave') as GeneratorWaveform | null;
  const validWaves: GeneratorWaveform[] = ['sine', 'triangle', 'sawtooth', 'square'];
  const gainParam = params.get('gain');
  const freqParam = params.get('freq');
  const sweepParam = params.get('sweep');

  audioEngine.applyGeneratorPreset({
    waveform: waveParam && validWaves.includes(waveParam) ? waveParam : undefined,
    gain: gainParam !== null ? Number(gainParam) : undefined,
    frequency: freqParam !== null ? Number(freqParam) : undefined,
    sweepActive: sweepParam === '1',
  });
  hud.syncGeneratorUI();

  return modeParam && validModes.includes(modeParam) ? modeParam : 'living-sound';
}

function stopClipRecording(): void {
  if (clipRecorder && clipRecorder.state !== 'inactive') {
    clipRecorder.stop();
  }
  clearInterval(clipTimer);
}

function startClipRecording(): void {
  if (clipRecorder && clipRecorder.state === 'recording') {
    stopClipRecording();
    return;
  }
  if (typeof webglCanvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
    hud.setClipRecordState(false, '[UNSUPPORTED]');
    setTimeout(() => hud.setClipRecordState(false, '[REC CLIP]'), 1800);
    return;
  }

  const stream = webglCanvas.captureStream(60);
  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';

  clipChunks = [];
  clipRecorder = new MediaRecorder(stream, { mimeType });
  clipRecorder.ondataavailable = (e) => {
    if (e.data.size > 0) clipChunks.push(e.data);
  };
  clipRecorder.onstop = () => {
    clearInterval(clipTimer);
    for (const t of stream.getTracks()) t.stop();
    const blob = new Blob(clipChunks, { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `echo-clip-${activeModeId}.webm`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    hud.setClipRecordState(false, '[REC CLIP]');
    clipRecorder = null;
  };

  clipStart = performance.now();
  clipRecorder.start();
  hud.setClipRecordState(true, '[REC 10s]');
  clipTimer = window.setInterval(() => {
    const elapsedSec = (performance.now() - clipStart) / 1000;
    const remain = Math.max(0, Math.ceil(10 - elapsedSec));
    hud.setClipRecordState(true, `[REC ${String(remain).padStart(2, '0')}s]`);
    if (elapsedSec >= 10) {
      stopClipRecording();
    }
  }, 200);
}

function createExperience(id: ExperienceId): BaseExperience {
  switch (id) {
    case 'calibration':
      return new CalibrationExperience();
    case 'living-sound':
      return new LivingSoundExperience();
    case 'cymatica':
      return new CymaticaExperience();
    case 'universe':
      return new SoundUniverseExperience();
    case 'soundscapes':
      return new SoundscapesExperience();
    case 'sound-dna':
      return new SoundDNAExperience();
  }
}

function switchExperience(id: ExperienceId): void {
  activeModeId = id;
  if (dnaRecorder.isRecording()) {
    dnaRecorder.dispose();
    clearInterval(dnaRecordTimer);
    hud.setDNARecordState(false, 'RECORDING CANCELLED');
  }
  const experience = createExperience(id);
  sceneManager.setExperience(experience);
  hud.setActiveExperience(id);
  hud.setEpistemicLabel(experience.metadata.epistemicLabel);
  if (id === 'sound-dna') {
    hud.setDNARecordState(false, 'READY // BUILT-IN REFERENCE SPECIMEN');
  }
  if (
    id !== 'cymatica' &&
    id !== 'universe' &&
    id !== 'soundscapes' &&
    id !== 'sound-dna'
  ) {
    hud.clearExtraTelemetry();
  }
  syncUrlHash();
}

hud.onExperienceSelect = (id) => {
  switchExperience(id);
};

hud.onPresetChange = () => {
  syncUrlHash();
};

hud.onRecordClipToggle = () => {
  startClipRecording();
};

hud.onCameraPresetSelect = (preset) => {
  const activeExp = sceneManager.getActiveExperience();
  if (activeExp instanceof SoundscapesExperience) {
    activeExp.setCameraPreset(preset);
  }
};

hud.onDNARecordToggle = () => {
  if (dnaRecorder.isRecording()) {
    dnaRecorder.stop();
    clearInterval(dnaRecordTimer);
    hud.setDNARecordState(false, 'DECODING SPECIMEN...');
    return;
  }

  hud.setDNARecordState(true, 'REQUESTING MIC...');
  void dnaRecorder
    .start((blob) => {
      clearInterval(dnaRecordTimer);
      hud.setDNARecordState(false, 'ANALYZING 360 POLAR SLICES...');
      void decodeBlobToSpecimen(blob, 'MIC RECORDING')
        .then((specimen) => {
          const activeExp = sceneManager.getActiveExperience();
          if (activeExp instanceof SoundDNAExperience) {
            activeExp.setSpecimen(specimen);
          }
          hud.setDNARecordState(false, `SPECIMEN // ${specimen.id} (${specimen.durationSec.toFixed(1)}s)`);
        })
        .catch(() => {
          hud.setDNARecordState(false, 'DECODE ERROR — TRY AGAIN');
        });
    })
    .then(() => {
      dnaRecordStart = performance.now();
      dnaRecordTimer = window.setInterval(() => {
        const sec = (performance.now() - dnaRecordStart) / 1000;
        const lvl = Math.round(dnaRecorder.getLevel() * 100);
        hud.setDNARecordState(true, `REC ${sec.toFixed(1)}s / 15.0s // LVL ${lvl}%`);
        if (sec >= 15.0) {
          dnaRecorder.stop();
          clearInterval(dnaRecordTimer);
        }
      }, 100);
    })
    .catch(() => {
      hud.setDNARecordState(false, 'MIC ACCESS DENIED');
    });
};

hud.onDNAAnalyzeFile = (pickedFile) => {
  const target = pickedFile ?? audioEngine.getLoadedFile();
  if (!target) return;
  hud.setDNARecordState(false, `ANALYZING ${target.name}...`);
  void decodeAudioFileToSpecimen(target)
    .then((specimen) => {
      const activeExp = sceneManager.getActiveExperience();
      if (activeExp instanceof SoundDNAExperience) {
        activeExp.setSpecimen(specimen);
      }
      hud.setDNARecordState(false, `SPECIMEN // ${specimen.id} (${target.name})`);
    })
    .catch(() => {
      hud.setDNARecordState(false, 'UNABLE TO DECODE AUDIO FILE');
    });
};

hud.onDNAResetView = () => {
  const activeExp = sceneManager.getActiveExperience();
  if (activeExp instanceof SoundDNAExperience) {
    activeExp.resetView();
  }
};

hud.onDNAExportPNG = () => {
  const activeExp = sceneManager.getActiveExperience();
  if (activeExp instanceof SoundDNAExperience) {
    void activeExp.exportPNG();
  }
};

hud.onDNAExportSVG = () => {
  const activeExp = sceneManager.getActiveExperience();
  if (activeExp instanceof SoundDNAExperience) {
    activeExp.exportSVG();
  }
};

// Restore URL hash preset or default to Experience 01: Living Sound
const initialMode = parseUrlHash();
switchExperience(initialMode);

let lastTime = performance.now();
const startTime = lastTime;
let fpsFrames = 0;
let fpsAccum = 0;
let currentFps = 60;
let rafId = 0;

function tick(now: number): void {
  const dt = (now - lastTime) * 0.001;
  lastTime = now;
  const elapsed = (now - startTime) * 0.001;

  fpsFrames += 1;
  fpsAccum += dt;
  if (fpsAccum >= 0.5) {
    currentFps = fpsFrames / fpsAccum;
    fpsFrames = 0;
    fpsAccum = 0;
  }

  const telemetry = audioEngine.update(dt);
  sceneManager.update(telemetry, dt, elapsed);
  hud.update(telemetry, currentFps);

  const activeExp = sceneManager.getActiveExperience();
  if (activeExp instanceof CymaticaExperience) {
    const modal = activeExp.getModalTelemetry();
    hud.setExtraTelemetry(
      'EIGENMODE',
      `(${modal.modeN}, ${modal.modeM})`,
      'RESONANCE LOCK',
      `${Math.round(modal.resonanceLock)}%`
    );
  } else if (activeExp instanceof SoundUniverseExperience) {
    const uni = activeExp.getUniverseTelemetry();
    hud.setExtraTelemetry(
      'PARTICLES',
      `${(uni.particleCount / 1000).toFixed(1)}K`,
      'VORTICITY / FLUX',
      uni.flux.toFixed(3)
    );
  } else if (activeExp instanceof SoundscapesExperience) {
    const scape = activeExp.getSoundscapesTelemetry();
    hud.setExtraTelemetry(
      'PEAK ELEVATION',
      `${scape.peakDb.toFixed(1)} dB`,
      'CAMERA PRESET',
      scape.preset
    );
  } else if (activeExp instanceof SoundDNAExperience) {
    const dna = activeExp.getDNATelemetry();
    const fState = audioEngine.getFileState();
    const progress =
      fState.duration > 0 ? fState.currentTime / fState.duration : 0;
    activeExp.setPlaybackProgress(progress, fState.isPlaying);
    hud.setExtraTelemetry(
      'SPECIMEN ID',
      dna.id,
      'DURATION',
      `${dna.durationSec.toFixed(2)}s`,
      'HARMONIC RATIO',
      `${dna.harmonicRatio.toFixed(1)}%`
    );
  }

  rafId = requestAnimationFrame(tick);
}

rafId = requestAnimationFrame(tick);

window.addEventListener('beforeunload', () => {
  cancelAnimationFrame(rafId);
  clearInterval(dnaRecordTimer);
  dnaRecorder.dispose();
  hud.dispose();
  sceneManager.dispose();
  audioEngine.dispose();
});
