export type AudioInputSource = 'idle' | 'microphone' | 'file' | 'generator';

export type AcousticState =
  | 'SILENCE'
  | 'NOISE_BREATH'
  | 'TONAL_HARMONIC'
  | 'TRANSIENT_PERCUSSIVE';

export type GeneratorWaveform = 'sine' | 'triangle' | 'sawtooth' | 'square';

export interface GeneratorConfig {
  waveform: GeneratorWaveform;
  frequency: number; // Hz: 20 - 2000
  gain: number; // 0 - 0.5
  sweepActive: boolean;
  sweepProgress: number; // 0 - 1
}

export interface FilePlaybackState {
  fileName: string | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
}

/**
 * Immutable-contract acoustic telemetry frame emitted once per animation frame.
 * Consumers must treat all properties and typed arrays as read-only.
 */
export interface AudioTelemetry {
  readonly source: AudioInputSource;
  readonly sampleRate: number;
  readonly fftSize: number;
  readonly binCount: number;

  // Raw normalized (0.0 - 1.0)
  readonly rmsRaw: number;
  readonly subBassRaw: number; // 20 - 60 Hz
  readonly bassRaw: number; // 60 - 250 Hz
  readonly lowMidRaw: number; // 250 - 500 Hz
  readonly midRaw: number; // 500 - 2000 Hz
  readonly highMidRaw: number; // 2000 - 4000 Hz
  readonly trebleRaw: number; // 4000 - 16000 Hz

  // EMA-smoothed normalized (0.0 - 1.0)
  readonly rms: number;
  readonly subBass: number;
  readonly bass: number;
  readonly lowMid: number;
  readonly mid: number;
  readonly highMid: number;
  readonly treble: number;

  // Scientific descriptors (Meyda + FFT)
  readonly spectralCentroidHz: number;
  readonly spectralCentroid: number; // 0.0 - 1.0 normalized
  readonly spectralFlatness: number; // 0.0 - 1.0
  readonly zcr: number; // 0.0 - 1.0 normalized
  readonly dominantFrequency: number; // Hz via parabolic interpolation
  readonly decibels: number; // dBFS (-100 to 0)
  readonly isTransient: boolean;
  readonly transientEnergy: number; // 0.0 - 1.0 decaying impulse
  readonly acousticState: AcousticState;

  // Pre-allocated signal buffers
  readonly waveform: Float32Array;
  readonly spectrum: Uint8Array;
}
