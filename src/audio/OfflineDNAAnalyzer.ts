import Meyda from 'meyda';

export const DNA_SLICE_COUNT = 360;
const WINDOW_SIZE = 1024;

export interface DNASlice {
  readonly rms: number;
  readonly subBass: number;
  readonly bass: number;
  readonly mid: number;
  readonly treble: number;
  readonly spectralCentroid: number;
  readonly spectralCentroidHz: number;
  readonly spectralFlatness: number;
  readonly mfcc: readonly [number, number, number, number, number, number];
  readonly transientSpike: number;
}

export interface SoundDNASpecimen {
  readonly id: string;
  readonly label: string;
  readonly durationSec: number;
  readonly sampleRate: number;
  readonly peakFrequencyHz: number;
  readonly meanCentroidHz: number;
  readonly harmonicRatio: number;
  readonly dynamicRangeDb: number;
  readonly slices: readonly DNASlice[];
}

interface RawSlice {
  rms: number;
  subBass: number;
  bass: number;
  mid: number;
  treble: number;
  centroidHz: number;
  centroidNorm: number;
  flatness: number;
  mfcc: [number, number, number, number, number, number];
  flux: number;
}

export async function synthesizeReferenceSpecimen(): Promise<SoundDNASpecimen> {
  const sampleRate = 44100;
  const durationSec = 4.0;
  const length = Math.floor(sampleRate * durationSec);
  const offline = new OfflineAudioContext(1, length, sampleRate);

  const master = offline.createGain();
  master.gain.setValueAtTime(0.45, 0);
  master.connect(offline.destination);

  // Harmonic chord: A3 (220), E4 (330), A4 (440), E5 (660)
  const freqs = [220, 330, 440, 660];
  freqs.forEach((f, idx) => {
    const osc = offline.createOscillator();
    const g = offline.createGain();
    osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(f, 0);
    osc.frequency.exponentialRampToValueAtTime(f * (1 + 0.08 * (idx + 1)), 2.2);
    osc.frequency.exponentialRampToValueAtTime(f, 4.0);

    g.gain.setValueAtTime(0.001, 0);
    g.gain.exponentialRampToValueAtTime(0.22 / (idx + 1), 0.25);
    g.gain.setValueAtTime(0.22 / (idx + 1), 3.4);
    g.gain.exponentialRampToValueAtTime(0.001, 3.98);

    osc.connect(g);
    g.connect(master);
    osc.start(0);
    osc.stop(durationSec);
  });

  // Percussive transient impulses at 0.5s, 1.3s, 2.2s, 3.1s
  const transientTimes = [0.5, 1.3, 2.2, 3.1];
  for (const t of transientTimes) {
    const ping = offline.createOscillator();
    const pg = offline.createGain();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(1400, t);
    ping.frequency.exponentialRampToValueAtTime(95, t + 0.14);

    pg.gain.setValueAtTime(0.42, t);
    pg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);

    ping.connect(pg);
    pg.connect(master);
    ping.start(t);
    ping.stop(t + 0.18);
  }

  const buffer = await offline.startRendering();
  return analyzeAudioBuffer(buffer, 'REFERENCE SYNTHESIS');
}

export async function decodeAudioFileToSpecimen(file: File): Promise<SoundDNASpecimen> {
  const arrayBuf = await file.arrayBuffer();
  const ctx = new AudioContext();
  try {
    const audioBuf = await ctx.decodeAudioData(arrayBuf);
    return analyzeAudioBuffer(audioBuf, file.name);
  } finally {
    await ctx.close();
  }
}

export async function decodeBlobToSpecimen(
  blob: Blob,
  label: string
): Promise<SoundDNASpecimen> {
  const arrayBuf = await blob.arrayBuffer();
  const ctx = new AudioContext();
  try {
    const audioBuf = await ctx.decodeAudioData(arrayBuf);
    return analyzeAudioBuffer(audioBuf, label);
  } finally {
    await ctx.close();
  }
}

export function analyzeAudioBuffer(
  buffer: AudioBuffer,
  label: string
): SoundDNASpecimen {
  const sampleRate = buffer.sampleRate;
  const totalSamples = buffer.length;
  const channels = buffer.numberOfChannels;

  // Mix down to mono
  const mono = new Float32Array(totalSamples);
  for (let c = 0; c < channels; c++) {
    const chData = buffer.getChannelData(c);
    const scale = 1 / channels;
    for (let i = 0; i < totalSamples; i++) {
      mono[i] += chData[i] * scale;
    }
  }

  const frame = new Float32Array(WINDOW_SIZE);
  const hann = new Float32Array(WINDOW_SIZE);
  for (let i = 0; i < WINDOW_SIZE; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (WINDOW_SIZE - 1)));
  }

  Meyda.bufferSize = WINDOW_SIZE;
  Meyda.sampleRate = sampleRate;
  Meyda.numberOfMFCCCoefficients = 6;

  const nyquist = sampleRate * 0.5;
  const binCount = WINDOW_SIZE / 2;
  const binHz = sampleRate / WINDOW_SIZE;

  const rawSlices: RawSlice[] = [];
  let prevSpec = new Float32Array(binCount);

  let maxRms = 1e-6;
  let minActiveRms = 1.0;
  let maxFlux = 1e-6;
  let maxBand = 1e-6;

  let peakBinGlobal = 1;
  let peakBinMagGlobal = 0;
  let centroidSum = 0;
  let activeCount = 0;
  let flatnessSum = 0;

  const mfccMin = [Infinity, Infinity, Infinity, Infinity, Infinity, Infinity];
  const mfccMax = [-Infinity, -Infinity, -Infinity, -Infinity, -Infinity, -Infinity];

  for (let s = 0; s < DNA_SLICE_COUNT; s++) {
    const center = Math.floor(((s + 0.5) / DNA_SLICE_COUNT) * Math.max(1, totalSamples - 1));
    const start = Math.max(0, Math.min(totalSamples - WINDOW_SIZE, center - WINDOW_SIZE / 2));

    for (let i = 0; i < WINDOW_SIZE; i++) {
      const sample = start + i < totalSamples ? mono[start + i] : 0;
      frame[i] = sample * hann[i];
    }

    const res = Meyda.extract(
      ['rms', 'amplitudeSpectrum', 'spectralCentroid', 'spectralFlatness', 'mfcc'],
      frame
    );

    const rms = res && typeof res.rms === 'number' && Number.isFinite(res.rms) ? res.rms : 0;
    const spec = res && res.amplitudeSpectrum ? res.amplitudeSpectrum : null;
    const centroidBins =
      res && typeof res.spectralCentroid === 'number' && Number.isFinite(res.spectralCentroid)
        ? res.spectralCentroid
        : 0;
    const flatness =
      res && typeof res.spectralFlatness === 'number' && Number.isFinite(res.spectralFlatness)
        ? Math.max(0, Math.min(1, res.spectralFlatness))
        : 0;
    const mfccArr = res && Array.isArray(res.mfcc) ? res.mfcc : [0, 0, 0, 0, 0, 0];

    const centroidHz = Math.min(nyquist, Math.max(0, (centroidBins / binCount) * nyquist));
    const centroidNorm = Math.min(1, centroidHz / 8000);

    let subBass = 0;
    let bass = 0;
    let mid = 0;
    let treble = 0;
    let flux = 0;

    if (spec) {
      for (let k = 1; k < binCount; k++) {
        const mag = spec[k];
        const f = k * binHz;
        if (f >= 20 && f < 60) subBass += mag;
        else if (f >= 60 && f < 250) bass += mag;
        else if (f >= 250 && f < 2000) mid += mag;
        else if (f >= 2000 && f <= 16000) treble += mag;

        const diff = mag - prevSpec[k];
        if (diff > 0) flux += diff;
        prevSpec[k] = mag;

        if (mag > peakBinMagGlobal) {
          peakBinMagGlobal = mag;
          peakBinGlobal = k;
        }
      }
    }

    maxRms = Math.max(maxRms, rms);
    if (rms > 0.002) {
      minActiveRms = Math.min(minActiveRms, rms);
      centroidSum += centroidHz;
      flatnessSum += flatness;
      activeCount++;
    }
    maxFlux = Math.max(maxFlux, flux);
    maxBand = Math.max(maxBand, subBass, bass, mid, treble);

    const m: [number, number, number, number, number, number] = [
      Number.isFinite(mfccArr[0]) ? mfccArr[0] : 0,
      Number.isFinite(mfccArr[1]) ? mfccArr[1] : 0,
      Number.isFinite(mfccArr[2]) ? mfccArr[2] : 0,
      Number.isFinite(mfccArr[3]) ? mfccArr[3] : 0,
      Number.isFinite(mfccArr[4]) ? mfccArr[4] : 0,
      Number.isFinite(mfccArr[5]) ? mfccArr[5] : 0,
    ];
    for (let j = 0; j < 6; j++) {
      if (m[j] < mfccMin[j]) mfccMin[j] = m[j];
      if (m[j] > mfccMax[j]) mfccMax[j] = m[j];
    }

    rawSlices.push({
      rms,
      subBass,
      bass,
      mid,
      treble,
      centroidHz,
      centroidNorm,
      flatness,
      mfcc: m,
      flux,
    });
  }

  // Normalize across all 360 slices
  const slices: DNASlice[] = rawSlices.map((r) => {
    const normMfcc: [number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0];
    for (let j = 0; j < 6; j++) {
      const span = mfccMax[j] - mfccMin[j];
      normMfcc[j] = span > 1e-5 ? ((r.mfcc[j] - mfccMin[j]) / span) * 2 - 1 : 0;
    }
    return {
      rms: Math.min(1, r.rms / maxRms),
      subBass: Math.min(1, r.subBass / maxBand),
      bass: Math.min(1, r.bass / maxBand),
      mid: Math.min(1, r.mid / maxBand),
      treble: Math.min(1, r.treble / maxBand),
      spectralCentroid: r.centroidNorm,
      spectralCentroidHz: r.centroidHz,
      spectralFlatness: r.flatness,
      mfcc: normMfcc,
      transientSpike: Math.min(1, r.flux / maxFlux),
    };
  });

  const meanCentroidHz = activeCount > 0 ? centroidSum / activeCount : 0;
  const meanFlatness = activeCount > 0 ? flatnessSum / activeCount : 0;
  const harmonicRatio = Math.max(0, Math.min(100, (1 - meanFlatness) * 100));
  const peakFrequencyHz = peakBinMagGlobal > 0 ? peakBinGlobal * binHz : 0;
  const dynamicRangeDb =
    activeCount > 0 && minActiveRms < maxRms
      ? Math.min(96, 20 * Math.log10(maxRms / minActiveRms))
      : 0;

  const id = computeSpecimenHash(slices, buffer.duration, peakFrequencyHz, meanCentroidHz);

  return {
    id,
    label,
    durationSec: buffer.duration,
    sampleRate,
    peakFrequencyHz,
    meanCentroidHz,
    harmonicRatio,
    dynamicRangeDb,
    slices,
  };
}

function computeSpecimenHash(
  slices: readonly DNASlice[],
  duration: number,
  peakHz: number,
  centroidHz: number
): string {
  // Deterministic 48-bit (12-char hex) FNV-1a style hash over feature vector
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;

  const mix = (val: number) => {
    const q = Math.round(val * 1000);
    h1 ^= q & 0xffff;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (q >>> 8) & 0xffff;
    h2 = Math.imul(h2, 0x85ebca6b);
  };

  mix(duration);
  mix(peakHz);
  mix(centroidHz);
  for (let i = 0; i < slices.length; i += 6) {
    const s = slices[i];
    mix(s.rms);
    mix(s.spectralCentroid);
    mix(s.mfcc[0]);
    mix(s.mfcc[1]);
    mix(s.mfcc[2]);
    mix(s.transientSpike);
  }

  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = ((h2 >>> 0) & 0xffff).toString(16).padStart(4, '0');
  return `${hex1}${hex2}`.toUpperCase();
}

export class MicSpecimenRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private chunks: Blob[] = [];
  private readonly timeBuf = new Float32Array(512);
  private recording = false;

  public isRecording(): boolean {
    return this.recording;
  }

  public async start(onStop: (blob: Blob) => void): Promise<void> {
    if (this.recording) return;

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
      video: false,
    });

    this.ctx = new AudioContext();
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 512;
    src.connect(this.analyser);

    this.chunks = [];
    this.recorder = new MediaRecorder(this.stream);
    this.recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    this.recorder.onstop = () => {
      const mimeType = this.recorder?.mimeType || 'audio/webm';
      const blob = new Blob(this.chunks, { type: mimeType });
      this.cleanup();
      onStop(blob);
    };

    this.recording = true;
    this.recorder.start();
  }

  public stop(): void {
    if (this.recorder && this.recording) {
      this.recording = false;
      this.recorder.stop();
    }
  }

  public getLevel(): number {
    if (!this.analyser || !this.recording) return 0;
    this.analyser.getFloatTimeDomainData(this.timeBuf);
    let sum = 0;
    for (let i = 0; i < this.timeBuf.length; i++) {
      sum += this.timeBuf[i] * this.timeBuf[i];
    }
    return Math.min(1, Math.sqrt(sum / this.timeBuf.length) * 3.0);
  }

  private cleanup(): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.analyser = null;
    this.recorder = null;
    this.recording = false;
  }

  public dispose(): void {
    if (this.recording && this.recorder) {
      this.recorder.onstop = null;
      this.recorder.stop();
    }
    this.cleanup();
  }
}
