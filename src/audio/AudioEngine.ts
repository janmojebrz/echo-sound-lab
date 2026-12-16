import Meyda from 'meyda';
import {
  AcousticState,
  AudioInputSource,
  AudioTelemetry,
  FilePlaybackState,
  GeneratorConfig,
  GeneratorWaveform,
} from './AudioTypes';

const FFT_SIZE = 2048;
const BIN_COUNT = FFT_SIZE / 2;
const DEFAULT_SAMPLE_RATE = 48000;
const SWEEP_MIN_HZ = 60;
const SWEEP_MAX_HZ = 1200;
const SWEEP_DURATION_SEC = 8.0;

interface MutableTelemetry {
  source: AudioInputSource;
  sampleRate: number;
  fftSize: number;
  binCount: number;

  rmsRaw: number;
  subBassRaw: number;
  bassRaw: number;
  lowMidRaw: number;
  midRaw: number;
  highMidRaw: number;
  trebleRaw: number;

  rms: number;
  subBass: number;
  bass: number;
  lowMid: number;
  mid: number;
  highMid: number;
  treble: number;

  spectralCentroidHz: number;
  spectralCentroid: number;
  spectralFlatness: number;
  zcr: number;
  dominantFrequency: number;
  decibels: number;
  isTransient: boolean;
  transientEnergy: number;
  acousticState: AcousticState;

  waveform: Float32Array;
  spectrum: Uint8Array;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;

  // Active source nodes
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;

  private audioEl: HTMLAudioElement | null = null;
  private fileSource: MediaElementAudioSourceNode | null = null;
  private fileObjectUrl: string | null = null;
  private fileName: string | null = null;
  private loadedFile: File | null = null;

  private oscNode: OscillatorNode | null = null;
  private oscGain: GainNode | null = null;

  private activeSource: AudioInputSource = 'idle';

  // Generator configuration
  private readonly genConfig: GeneratorConfig = {
    waveform: 'sine',
    frequency: 440,
    gain: 0.18,
    sweepActive: false,
    sweepProgress: 0,
  };
  private sweepElapsed = 0;

  // Pre-allocated DSP buffers (zero per-frame allocations)
  private readonly waveform = new Float32Array(FFT_SIZE);
  private readonly spectrum = new Uint8Array(BIN_COUNT);
  private readonly floatSpectrum = new Float32Array(BIN_COUNT);

  // Pre-allocated telemetry struct
  private readonly telemetry: MutableTelemetry = {
    source: 'idle',
    sampleRate: DEFAULT_SAMPLE_RATE,
    fftSize: FFT_SIZE,
    binCount: BIN_COUNT,
    rmsRaw: 0,
    subBassRaw: 0,
    bassRaw: 0,
    lowMidRaw: 0,
    midRaw: 0,
    highMidRaw: 0,
    trebleRaw: 0,
    rms: 0,
    subBass: 0,
    bass: 0,
    lowMid: 0,
    mid: 0,
    highMid: 0,
    treble: 0,
    spectralCentroidHz: 0,
    spectralCentroid: 0,
    spectralFlatness: 0,
    zcr: 0,
    dominantFrequency: 0,
    decibels: -100,
    isTransient: false,
    transientEnergy: 0,
    acousticState: 'SILENCE',
    waveform: this.waveform,
    spectrum: this.spectrum,
  };

  private prevRms = 0;
  private transientCooldown = 0;

  public getTelemetry(): Readonly<AudioTelemetry> {
    return this.telemetry;
  }

  public getGeneratorConfig(): Readonly<GeneratorConfig> {
    return this.genConfig;
  }

  public getFileState(): FilePlaybackState {
    return {
      fileName: this.fileName,
      isPlaying: this.audioEl ? !this.audioEl.paused : false,
      currentTime: this.audioEl ? this.audioEl.currentTime : 0,
      duration:
        this.audioEl && Number.isFinite(this.audioEl.duration)
          ? this.audioEl.duration
          : 0,
    };
  }

  private async ensureContext(): Promise<AudioContext> {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext;
      this.ctx = new AudioCtx();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = FFT_SIZE;
      this.analyser.smoothingTimeConstant = 0.75;
      this.analyser.minDecibels = -95;
      this.analyser.maxDecibels = -10;

      this.telemetry.sampleRate = this.ctx.sampleRate;
      Meyda.bufferSize = FFT_SIZE;
      Meyda.sampleRate = this.ctx.sampleRate;
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    return this.ctx;
  }

  private teardownActiveSource(): void {
    // Stop microphone
    if (this.micSource) {
      this.micSource.disconnect();
      this.micSource = null;
    }
    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }

    // Pause and disconnect file source (keep element reusable if needed, or clean up)
    if (this.audioEl) {
      this.audioEl.pause();
    }
    if (this.fileSource) {
      this.fileSource.disconnect();
    }

    // Stop oscillator
    if (this.oscNode) {
      try {
        this.oscNode.stop();
      } catch {
        // Ignore if already stopped
      }
      this.oscNode.disconnect();
      this.oscNode = null;
    }
    if (this.oscGain) {
      this.oscGain.disconnect();
      this.oscGain = null;
    }

    this.activeSource = 'idle';
    this.telemetry.source = 'idle';
  }

  public getLoadedFile(): File | null {
    return this.loadedFile;
  }

  public async setSourceMicrophone(): Promise<void> {
    const ctx = await this.ensureContext();
    if (!this.analyser) return;

    this.teardownActiveSource();

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
      video: false,
    });

    this.micStream = stream;
    this.micSource = ctx.createMediaStreamSource(stream);
    this.micSource.connect(this.analyser);

    this.activeSource = 'microphone';
    this.telemetry.source = 'microphone';
  }

  public async setSourceFile(file?: File): Promise<void> {
    const ctx = await this.ensureContext();
    if (!this.analyser) return;

    this.teardownActiveSource();

    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.crossOrigin = 'anonymous';
      this.audioEl.preload = 'auto';
      this.fileSource = ctx.createMediaElementSource(this.audioEl);
    }

    if (file) {
      if (this.fileObjectUrl) {
        URL.revokeObjectURL(this.fileObjectUrl);
      }
      this.fileObjectUrl = URL.createObjectURL(file);
      this.fileName = file.name;
      this.loadedFile = file;
      this.audioEl.src = this.fileObjectUrl;
      this.audioEl.load();
    }

    if (this.fileSource) {
      this.fileSource.connect(this.analyser);
      this.fileSource.connect(ctx.destination);
    }

    this.activeSource = 'file';
    this.telemetry.source = 'file';

    if (this.audioEl.src) {
      await this.audioEl.play().catch(() => {
        // Autoplay or empty source handled cleanly
      });
    }
  }

  public async toggleFilePlayPause(): Promise<void> {
    if (!this.audioEl || !this.audioEl.src) return;
    await this.ensureContext();
    if (this.audioEl.paused) {
      await this.audioEl.play();
    } else {
      this.audioEl.pause();
    }
  }

  public seekFile(seconds: number): void {
    if (!this.audioEl || !Number.isFinite(this.audioEl.duration)) return;
    const clamped = Math.max(0, Math.min(seconds, this.audioEl.duration));
    this.audioEl.currentTime = clamped;
  }

  public async setSourceGenerator(): Promise<void> {
    const ctx = await this.ensureContext();
    if (!this.analyser) return;

    this.teardownActiveSource();

    this.oscGain = ctx.createGain();
    this.oscGain.gain.setValueAtTime(this.genConfig.gain, ctx.currentTime);

    this.oscNode = ctx.createOscillator();
    this.oscNode.type = this.genConfig.waveform;
    this.oscNode.frequency.setValueAtTime(this.genConfig.frequency, ctx.currentTime);

    this.oscNode.connect(this.oscGain);
    this.oscGain.connect(this.analyser);
    this.oscGain.connect(ctx.destination);
    this.oscNode.start();

    this.activeSource = 'generator';
    this.telemetry.source = 'generator';
  }

  public setGeneratorWaveform(waveform: GeneratorWaveform): void {
    this.genConfig.waveform = waveform;
    if (this.oscNode) {
      this.oscNode.type = waveform;
    }
  }

  public setGeneratorFrequency(hz: number): void {
    const clamped = Math.max(20, Math.min(2000, hz));
    this.genConfig.frequency = clamped;
    if (this.oscNode && this.ctx) {
      this.oscNode.frequency.setTargetAtTime(clamped, this.ctx.currentTime, 0.012);
    }
  }

  public setGeneratorGain(gain: number): void {
    const clamped = Math.max(0, Math.min(0.5, gain));
    this.genConfig.gain = clamped;
    if (this.oscGain && this.ctx) {
      this.oscGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.015);
    }
  }

  public toggleGeneratorSweep(active?: boolean): void {
    const next = active !== undefined ? active : !this.genConfig.sweepActive;
    this.genConfig.sweepActive = next;
    if (next) {
      this.sweepElapsed = 0;
      this.genConfig.sweepProgress = 0;
    }
  }

  public async togglePauseResume(): Promise<boolean> {
    if (this.activeSource === 'file') {
      await this.toggleFilePlayPause();
      return this.audioEl ? this.audioEl.paused : false;
    }
    if (!this.ctx) return false;
    if (this.ctx.state === 'running') {
      await this.ctx.suspend();
      return true;
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
      return false;
    }
    return false;
  }

  public applyGeneratorPreset(preset: {
    waveform?: GeneratorWaveform;
    frequency?: number;
    gain?: number;
    sweepActive?: boolean;
  }): void {
    if (preset.waveform) this.setGeneratorWaveform(preset.waveform);
    if (typeof preset.frequency === 'number' && Number.isFinite(preset.frequency)) {
      this.setGeneratorFrequency(preset.frequency);
    }
    if (typeof preset.gain === 'number' && Number.isFinite(preset.gain)) {
      this.setGeneratorGain(preset.gain);
    }
    if (typeof preset.sweepActive === 'boolean') {
      this.toggleGeneratorSweep(preset.sweepActive);
    }
  }

  public stop(): void {
    this.teardownActiveSource();
  }

  public update(dt: number): Readonly<AudioTelemetry> {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);

    // Handle logarithmic frequency sweep if active
    if (this.activeSource === 'generator' && this.genConfig.sweepActive) {
      this.sweepElapsed += safeDt;
      if (this.sweepElapsed >= SWEEP_DURATION_SEC) {
        this.sweepElapsed %= SWEEP_DURATION_SEC;
      }
      const progress = this.sweepElapsed / SWEEP_DURATION_SEC;
      this.genConfig.sweepProgress = progress;
      const freq = SWEEP_MIN_HZ * Math.pow(SWEEP_MAX_HZ / SWEEP_MIN_HZ, progress);
      this.setGeneratorFrequency(freq);
    }

    if (!this.analyser || this.activeSource === 'idle') {
      this.decayToSilence(safeDt);
      return this.telemetry;
    }

    this.analyser.getFloatTimeDomainData(this.waveform);
    this.analyser.getByteFrequencyData(this.spectrum);
    this.analyser.getFloatFrequencyData(this.floatSpectrum);

    // 1. Meyda feature extraction on time-domain buffer
    Meyda.bufferSize = FFT_SIZE;
    Meyda.sampleRate = this.telemetry.sampleRate;
    const features = Meyda.extract(
      ['rms', 'spectralCentroid', 'spectralFlatness', 'zcr'],
      this.waveform
    );

    const rawRms = features && typeof features.rms === 'number'
      ? Math.min(1, features.rms * 2.5)
      : this.computeFallbackRms();

    // Meyda spectralCentroid is returned in bin units (0..BIN_COUNT)
    const rawCentroidBins =
      features && typeof features.spectralCentroid === 'number' && Number.isFinite(features.spectralCentroid)
        ? features.spectralCentroid
        : 0;
    const nyquist = this.telemetry.sampleRate * 0.5;
    const centroidHz = Math.min(nyquist, Math.max(0, (rawCentroidBins / BIN_COUNT) * nyquist));
    const centroidNorm = Math.min(1, centroidHz / 8000);

    const flatness =
      features && typeof features.spectralFlatness === 'number' && Number.isFinite(features.spectralFlatness)
        ? Math.min(1, Math.max(0, features.spectralFlatness))
        : 0;

    // Meyda zcr is zero-crossings count in buffer (0..FFT_SIZE-1)
    const zcrCount =
      features && typeof features.zcr === 'number' && Number.isFinite(features.zcr)
        ? features.zcr
        : 0;
    const zcrNorm = Math.min(1, zcrCount / (FFT_SIZE * 0.25));

    // 2. Band energies (0.0 - 1.0)
    const subBassRaw = this.computeBandEnergy(20, 60);
    const bassRaw = this.computeBandEnergy(60, 250);
    const lowMidRaw = this.computeBandEnergy(250, 500);
    const midRaw = this.computeBandEnergy(500, 2000);
    const highMidRaw = this.computeBandEnergy(2000, 4000);
    const trebleRaw = this.computeBandEnergy(4000, 16000);

    // 3. EMA smoothing (frame-rate independent)
    const alphaFast = 1 - Math.exp(-safeDt * 18);
    const alphaMed = 1 - Math.exp(-safeDt * 12);

    this.telemetry.rmsRaw = rawRms;
    this.telemetry.subBassRaw = subBassRaw;
    this.telemetry.bassRaw = bassRaw;
    this.telemetry.lowMidRaw = lowMidRaw;
    this.telemetry.midRaw = midRaw;
    this.telemetry.highMidRaw = highMidRaw;
    this.telemetry.trebleRaw = trebleRaw;

    this.telemetry.rms += (rawRms - this.telemetry.rms) * alphaFast;
    this.telemetry.subBass += (subBassRaw - this.telemetry.subBass) * alphaMed;
    this.telemetry.bass += (bassRaw - this.telemetry.bass) * alphaMed;
    this.telemetry.lowMid += (lowMidRaw - this.telemetry.lowMid) * alphaMed;
    this.telemetry.mid += (midRaw - this.telemetry.mid) * alphaMed;
    this.telemetry.highMid += (highMidRaw - this.telemetry.highMid) * alphaMed;
    this.telemetry.treble += (trebleRaw - this.telemetry.treble) * alphaMed;

    this.telemetry.spectralCentroidHz = centroidHz;
    this.telemetry.spectralCentroid = centroidNorm;
    this.telemetry.spectralFlatness = flatness;
    this.telemetry.zcr = zcrNorm;

    // 4. Decibels (dBFS) from true RMS
    const trueRms = features && typeof features.rms === 'number' ? features.rms : 0;
    const db = trueRms > 1e-6 ? 20 * Math.log10(trueRms) : -100;
    this.telemetry.decibels = Math.max(-100, Math.min(0, db));

    // 5. Dominant frequency via parabolic interpolation on float FFT peak
    this.telemetry.dominantFrequency = this.computeDominantFrequency();

    // 6. Transient onset detection
    this.transientCooldown = Math.max(0, this.transientCooldown - safeDt);
    const rmsDelta = rawRms - this.prevRms;
    const isOnset =
      this.transientCooldown <= 0 &&
      rawRms > 0.04 &&
      rmsDelta > Math.max(0.035, this.prevRms * 0.45);

    if (isOnset) {
      this.telemetry.isTransient = true;
      this.telemetry.transientEnergy = 1.0;
      this.transientCooldown = 0.09;
    } else {
      this.telemetry.isTransient = false;
      this.telemetry.transientEnergy *= Math.exp(-safeDt * 8.5);
      if (this.telemetry.transientEnergy < 0.001) {
        this.telemetry.transientEnergy = 0;
      }
    }
    this.prevRms = this.prevRms * 0.8 + rawRms * 0.2;

    // 7. Acoustic state classification
    this.telemetry.acousticState = this.classifyState(
      rawRms,
      this.telemetry.decibels,
      flatness,
      this.telemetry.transientEnergy
    );

    return this.telemetry;
  }

  private decayToSilence(dt: number): void {
    const decay = Math.exp(-dt * 10);
    this.waveform.fill(0);
    this.spectrum.fill(0);
    this.telemetry.rmsRaw = 0;
    this.telemetry.subBassRaw = 0;
    this.telemetry.bassRaw = 0;
    this.telemetry.lowMidRaw = 0;
    this.telemetry.midRaw = 0;
    this.telemetry.highMidRaw = 0;
    this.telemetry.trebleRaw = 0;

    this.telemetry.rms *= decay;
    this.telemetry.subBass *= decay;
    this.telemetry.bass *= decay;
    this.telemetry.lowMid *= decay;
    this.telemetry.mid *= decay;
    this.telemetry.highMid *= decay;
    this.telemetry.treble *= decay;
    this.telemetry.transientEnergy *= decay;

    this.telemetry.spectralCentroidHz = 0;
    this.telemetry.spectralCentroid = 0;
    this.telemetry.spectralFlatness = 0;
    this.telemetry.zcr = 0;
    this.telemetry.dominantFrequency = 0;
    this.telemetry.decibels = -100;
    this.telemetry.isTransient = false;
    this.telemetry.acousticState = 'SILENCE';
    this.prevRms = 0;
  }

  private computeFallbackRms(): number {
    let sum = 0;
    for (let i = 0; i < FFT_SIZE; i++) {
      const v = this.waveform[i];
      sum += v * v;
    }
    return Math.min(1, Math.sqrt(sum / FFT_SIZE) * 2.5);
  }

  private computeBandEnergy(lowHz: number, highHz: number): number {
    const binHz = this.telemetry.sampleRate / FFT_SIZE;
    const startBin = Math.max(1, Math.floor(lowHz / binHz));
    const endBin = Math.min(BIN_COUNT - 1, Math.ceil(highHz / binHz));
    if (endBin < startBin) return 0;

    let sum = 0;
    for (let i = startBin; i <= endBin; i++) {
      sum += this.spectrum[i];
    }
    const count = endBin - startBin + 1;
    return sum / (count * 255);
  }

  private computeDominantFrequency(): number {
    let maxVal = -90;
    let peakBin = -1;
    for (let i = 1; i < BIN_COUNT - 1; i++) {
      const val = this.floatSpectrum[i];
      if (val > maxVal) {
        maxVal = val;
        peakBin = i;
      }
    }
    if (peakBin <= 0 || maxVal <= -82) {
      return 0;
    }

    const alpha = this.floatSpectrum[peakBin - 1];
    const beta = this.floatSpectrum[peakBin];
    const gamma = this.floatSpectrum[peakBin + 1];
    const denom = alpha - 2 * beta + gamma;
    const delta = Math.abs(denom) > 1e-6 ? (0.5 * (alpha - gamma)) / denom : 0;
    const clampedDelta = Math.max(-0.5, Math.min(0.5, delta));

    return (peakBin + clampedDelta) * (this.telemetry.sampleRate / FFT_SIZE);
  }

  private classifyState(
    rmsRaw: number,
    decibels: number,
    flatness: number,
    transientEnergy: number
  ): AcousticState {
    if (rmsRaw < 0.008 || decibels < -65) {
      return 'SILENCE';
    }
    if (transientEnergy > 0.48) {
      return 'TRANSIENT_PERCUSSIVE';
    }
    if (flatness > 0.22) {
      return 'NOISE_BREATH';
    }
    return 'TONAL_HARMONIC';
  }

  public dispose(): void {
    this.teardownActiveSource();
    if (this.fileObjectUrl) {
      URL.revokeObjectURL(this.fileObjectUrl);
      this.fileObjectUrl = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.analyser = null;
  }
}
