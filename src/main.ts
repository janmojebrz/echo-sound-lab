import './style.css';
import { AudioEngine } from './audio/AudioEngine';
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

const audioEngine = new AudioEngine();
const sceneManager = new SceneManager(canvas);
const hud = new HUD(hudRoot, audioEngine);
const dnaRecorder = new MicSpecimenRecorder();
let dnaRecordStart = 0;
let dnaRecordTimer = 0;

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
}

hud.onExperienceSelect = (id) => {
  switchExperience(id);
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

// Default to Experience 01: Living Sound
switchExperience('living-sound');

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
