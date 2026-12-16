import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { AudioTelemetry } from '../../audio/AudioTypes';
import { BaseExperience, ExperienceMetadata } from '../../engine/BaseExperience';
import vertShader from './soundscapes.vert.glsl?raw';
import fragShader from './soundscapes.frag.glsl?raw';

const BINS_X = 256;
const SLICES_Y = 180;
const TERRAIN_WIDTH = 16;
const TERRAIN_DEPTH = 22;
const HEIGHT_SCALE = 3.4;
const MIN_FREQ_HZ = 20;
const MAX_FREQ_HZ = 16000;

export type CameraPreset = 'ORBITAL' | 'FLYTHROUGH' | 'TOPOGRAPHIC';

export interface SoundscapesTelemetry {
  readonly peakDb: number;
  readonly preset: CameraPreset;
}

const PRESET_VIEWS: Record<
  CameraPreset,
  { pos: readonly [number, number, number]; target: readonly [number, number, number] }
> = {
  ORBITAL: { pos: [0, 5.6, 12.6], target: [0, 0.7, 1.2] },
  FLYTHROUGH: { pos: [0, 2.25, 8.4], target: [0, 1.0, -3.5] },
  TOPOGRAPHIC: { pos: [0, 17.5, 2.4], target: [0, 0, -0.5] },
};

export class SoundscapesExperience implements BaseExperience {
  public readonly metadata: ExperienceMetadata = {
    id: 'soundscapes',
    index: '04',
    title: 'SOUNDSCAPES',
    epistemicLabel: 'MODE 04 // SOUNDSCAPES — SPECTRAL TIME-FREQUENCY TOPOGRAPHY',
  };

  private readonly root = new THREE.Group();
  private readonly planeGeo: THREE.PlaneGeometry;
  private readonly planeMat: THREE.ShaderMaterial;
  private readonly axisGeo: THREE.BufferGeometry;
  private readonly axisMat: THREE.LineBasicMaterial;

  // Pre-allocated ring buffer & DataTexture (zero per-frame allocations)
  private readonly ringData = new Uint8Array(BINS_X * SLICES_Y);
  private readonly waterfallTex: THREE.DataTexture;
  private readonly smoothedRow = new Float32Array(BINS_X);
  private readonly logFreqs = new Float32Array(BINS_X);
  private writeRow = 0;

  private sFlatness = 0;
  private sTransient = 0;

  // Camera preset state
  private cameraRef: THREE.PerspectiveCamera | null = null;
  private controlsRef: OrbitControls | null = null;
  private isTransitioning = false;
  private readonly goalCamPos = new THREE.Vector3(0, 5.6, 12.6);
  private readonly goalTarget = new THREE.Vector3(0, 0.7, 1.2);
  private readonly onControlsStartBound: () => void;

  private readonly telemetryOut = {
    peakDb: -100,
    preset: 'ORBITAL' as CameraPreset,
  };

  constructor() {
    // Precompute logarithmic frequency table (20 Hz -> 16 kHz)
    const logSpan = Math.log(MAX_FREQ_HZ / MIN_FREQ_HZ);
    for (let x = 0; x < BINS_X; x++) {
      this.logFreqs[x] = MIN_FREQ_HZ * Math.exp((x / (BINS_X - 1)) * logSpan);
    }

    this.waterfallTex = new THREE.DataTexture(
      this.ringData,
      BINS_X,
      SLICES_Y,
      THREE.RedFormat,
      THREE.UnsignedByteType
    );
    this.waterfallTex.minFilter = THREE.LinearFilter;
    this.waterfallTex.magFilter = THREE.LinearFilter;
    this.waterfallTex.wrapS = THREE.ClampToEdgeWrapping;
    this.waterfallTex.wrapT = THREE.RepeatWrapping;
    this.waterfallTex.needsUpdate = true;

    this.planeGeo = new THREE.PlaneGeometry(
      TERRAIN_WIDTH,
      TERRAIN_DEPTH,
      BINS_X - 1,
      SLICES_Y - 1
    );
    this.planeMat = new THREE.ShaderMaterial({
      vertexShader: vertShader,
      fragmentShader: fragShader,
      uniforms: {
        uWaterfallTex: { value: this.waterfallTex },
        uRowOffset: { value: 0 },
        uHeightScale: { value: HEIGHT_SCALE },
        uFlatness: { value: 0 },
        uTransient: { value: 0 },
        uTime: { value: 0 },
        uFogDensity: { value: 0.044 },
      },
    });

    const mesh = new THREE.Mesh(this.planeGeo, this.planeMat);
    mesh.rotation.x = -Math.PI * 0.5;
    this.root.add(mesh);

    // Subtle hairline baseline along incoming wavefront (+Z)
    const halfW = TERRAIN_WIDTH * 0.5;
    const frontZ = TERRAIN_DEPTH * 0.5 + 0.05;
    const axisPts = new Float32Array([
      -halfW, 0.01, frontZ,
      halfW, 0.01, frontZ,
    ]);
    this.axisGeo = new THREE.BufferGeometry();
    this.axisGeo.setAttribute('position', new THREE.BufferAttribute(axisPts, 3));
    this.axisMat = new THREE.LineBasicMaterial({
      color: 0xeaeae6,
      transparent: true,
      opacity: 0.16,
    });
    this.root.add(new THREE.LineSegments(this.axisGeo, this.axisMat));

    this.onControlsStartBound = () => {
      this.isTransitioning = false;
    };
  }

  public mount(
    scene: THREE.Group,
    camera: THREE.PerspectiveCamera,
    _renderer?: THREE.WebGLRenderer,
    controls?: OrbitControls
  ): void {
    this.cameraRef = camera;
    this.controlsRef = controls ?? null;
    if (this.controlsRef) {
      this.controlsRef.maxDistance = 24;
      this.controlsRef.addEventListener('start', this.onControlsStartBound);
    }

    this.setCameraPreset('ORBITAL', true);
    scene.add(this.root);
  }

  public setCameraPreset(preset: CameraPreset, immediate = false): void {
    this.telemetryOut.preset = preset;
    const view = PRESET_VIEWS[preset];
    this.goalCamPos.set(view.pos[0], view.pos[1], view.pos[2]);
    this.goalTarget.set(view.target[0], view.target[1], view.target[2]);

    if (immediate && this.cameraRef) {
      this.cameraRef.position.copy(this.goalCamPos);
      if (this.controlsRef) {
        this.controlsRef.target.copy(this.goalTarget);
        this.controlsRef.update();
      }
      this.isTransitioning = false;
    } else {
      this.isTransitioning = true;
    }
  }

  public getSoundscapesTelemetry(): Readonly<SoundscapesTelemetry> {
    return this.telemetryOut;
  }

  public update(telemetry: Readonly<AudioTelemetry>, dt: number, elapsed: number): void {
    const aFast = 1 - Math.exp(-dt * 20);
    const aMed = 1 - Math.exp(-dt * 10);

    this.sFlatness += (telemetry.spectralFlatness - this.sFlatness) * aMed;
    this.sTransient += (telemetry.transientEnergy - this.sTransient) * aFast;

    // Update ring buffer row with logarithmic frequency binning (zero allocations)
    const nyquist = telemetry.sampleRate * 0.5;
    const binCount = telemetry.binCount;
    const rowOffset = this.writeRow * BINS_X;

    for (let x = 0; x < BINS_X; x++) {
      const freq = this.logFreqs[x];
      const binFloat = (freq / nyquist) * (binCount - 1);
      const binLow = Math.max(0, Math.min(binCount - 1, Math.floor(binFloat)));
      const binHigh = Math.min(binCount - 1, binLow + 1);
      const frac = binFloat - binLow;

      const rawNorm =
        (telemetry.spectrum[binLow] * (1 - frac) + telemetry.spectrum[binHigh] * frac) /
        255;

      const smoothed = this.smoothedRow[x] + (rawNorm - this.smoothedRow[x]) * aFast;
      this.smoothedRow[x] = smoothed;
      this.ringData[rowOffset + x] = Math.min(255, Math.max(0, Math.round(smoothed * 255)));
    }

    this.waterfallTex.needsUpdate = true;
    this.planeMat.uniforms.uRowOffset.value = (this.writeRow + 0.5) / SLICES_Y;
    this.writeRow = (this.writeRow + 1) % SLICES_Y;

    this.planeMat.uniforms.uFlatness.value = this.sFlatness;
    this.planeMat.uniforms.uTransient.value = this.sTransient;
    this.planeMat.uniforms.uTime.value = elapsed;

    this.telemetryOut.peakDb = telemetry.decibels;

    // Smooth camera preset damping
    if (this.isTransitioning && this.cameraRef) {
      const camAlpha = 1 - Math.exp(-dt * 4.5);
      this.cameraRef.position.lerp(this.goalCamPos, camAlpha);
      if (this.controlsRef) {
        this.controlsRef.target.lerp(this.goalTarget, camAlpha);
      }
      if (this.cameraRef.position.distanceTo(this.goalCamPos) < 0.03) {
        this.isTransitioning = false;
      }
    }
  }

  public unmount(scene: THREE.Group): void {
    if (this.controlsRef) {
      this.controlsRef.removeEventListener('start', this.onControlsStartBound);
      this.controlsRef.maxDistance = 13.5;
      this.controlsRef.target.set(0, 0.05, 0);
      this.controlsRef.update();
    }
    scene.remove(this.root);
  }

  public dispose(): void {
    this.waterfallTex.dispose();
    this.planeGeo.dispose();
    this.planeMat.dispose();
    this.axisGeo.dispose();
    this.axisMat.dispose();
  }
}
