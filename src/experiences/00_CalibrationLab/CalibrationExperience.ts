import * as THREE from 'three';
import { AudioTelemetry } from '../../audio/AudioTypes';
import { BaseExperience, ExperienceMetadata } from '../../engine/BaseExperience';

const RING_SEGMENTS = 256;
const RING_RADIUS = 1.55;
const MIN_FREQ_HZ = 20;
const MAX_FREQ_HZ = 16000;

const SCOPE_SEGMENTS = 512;
const SCOPE_WIDTH = 6.2;
const SCOPE_DEPTH = 0.28;

const FREQ_MARKERS: ReadonlyArray<{ hz: number; label: string }> = [
  { hz: 60, label: '60Hz' },
  { hz: 250, label: '250Hz' },
  { hz: 1000, label: '1kHz' },
  { hz: 4000, label: '4kHz' },
  { hz: 12000, label: '12kHz' },
];

const SCOPE_VERTEX_SHADER = /* glsl */ `
  attribute float aSample;
  attribute float aEdge;

  uniform float uAmplitude;
  uniform float uTransientEnergy;

  varying float vSample;
  varying float vEdge;
  varying float vTransient;

  void main() {
    vSample = aSample;
    vEdge = aEdge;
    vTransient = uTransientEnergy;

    vec3 displaced = position;
    displaced.y += aSample * uAmplitude;
    // Subtle Z-tilt proportional to instantaneous slope/amplitude for 3D depth
    displaced.z += aSample * 0.14 * (aEdge - 0.5);

    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

const SCOPE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uBoneColor;
  uniform vec3 uAmberColor;
  uniform float uRms;

  varying float vSample;
  varying float vEdge;
  varying float vTransient;

  void main() {
    float absAmp = clamp(abs(vSample) * 1.8, 0.0, 1.0);
    // Subtle luminescence boost on transientEnergy and amplitude peaks
    float lum = 0.42 + absAmp * 0.45 + vTransient * 0.35 + uRms * 0.18;
    vec3 base = mix(uBoneColor, uAmberColor, clamp(vTransient * 0.85 + absAmp * 0.15 * vTransient, 0.0, 1.0));
    float edgeFade = 1.0 - abs(vEdge - 0.5) * 0.45;
    gl_FragColor = vec4(base * lum, clamp(0.72 * edgeFade + absAmp * 0.28, 0.0, 1.0));
  }
`;

export class CalibrationExperience implements BaseExperience {
  public readonly metadata: ExperienceMetadata = {
    id: 'calibration',
    index: '00',
    title: 'CALIBRATION',
    epistemicLabel: 'MODE 00 // ACOUSTIC CALIBRATION — DIRECT SIGNAL TELEMETRY',
  };

  private readonly root = new THREE.Group();
  private readonly ringGroup = new THREE.Group();
  private readonly scopeGroup = new THREE.Group();

  // Radial FFT resources
  private ringGeometry!: THREE.BufferGeometry;
  private ringPositions!: Float32Array;
  private ringMaterial!: THREE.LineBasicMaterial;

  private spokesGeometry!: THREE.BufferGeometry;
  private spokesPositions!: Float32Array;
  private spokesMaterial!: THREE.LineBasicMaterial;

  private refCircleGeometry!: THREE.BufferGeometry;
  private refCircleMaterial!: THREE.LineBasicMaterial;

  private tickGeometry!: THREE.BufferGeometry;
  private tickMaterial!: THREE.LineBasicMaterial;

  // Time-domain oscilloscope ribbon resources
  private scopeGeometry!: THREE.BufferGeometry;
  private scopeSamples!: Float32Array;
  private scopeSampleAttr!: THREE.BufferAttribute;
  private scopeMaterial!: THREE.ShaderMaterial;

  private scopeAxisGeometry!: THREE.BufferGeometry;
  private scopeAxisMaterial!: THREE.LineBasicMaterial;

  // Disposable label textures/materials/geometries
  private readonly disposableTextures: THREE.Texture[] = [];
  private readonly disposableMaterials: THREE.Material[] = [];
  private readonly disposableGeometries: THREE.BufferGeometry[] = [];

  // Pre-allocated smooth radial amplitudes for zero-alloc update
  private readonly smoothedBins = new Float32Array(RING_SEGMENTS);

  constructor() {
    this.buildRadialRing();
    this.buildOscilloscopeRibbon();

    this.ringGroup.position.set(0, 0.68, 0);
    this.ringGroup.rotation.x = -Math.PI * 0.22;
    this.scopeGroup.position.set(0, -1.08, 0.2);

    this.root.add(this.ringGroup);
    this.root.add(this.scopeGroup);
  }

  private buildRadialRing(): void {
    // 1. Hairline reference circle
    const refPts = new Float32Array(RING_SEGMENTS * 3);
    for (let i = 0; i < RING_SEGMENTS; i++) {
      const angle = (i / RING_SEGMENTS) * Math.PI * 2 - Math.PI * 0.5;
      refPts[i * 3] = Math.cos(angle) * RING_RADIUS;
      refPts[i * 3 + 1] = 0;
      refPts[i * 3 + 2] = Math.sin(angle) * RING_RADIUS;
    }
    this.refCircleGeometry = new THREE.BufferGeometry();
    this.refCircleGeometry.setAttribute('position', new THREE.BufferAttribute(refPts, 3));
    this.refCircleMaterial = new THREE.LineBasicMaterial({
      color: 0xeaeae6,
      transparent: true,
      opacity: 0.16,
    });
    const refCircle = new THREE.LineLoop(this.refCircleGeometry, this.refCircleMaterial);
    this.ringGroup.add(refCircle);

    // 2. Dynamic FFT harmonic ring
    this.ringPositions = new Float32Array(RING_SEGMENTS * 3);
    this.ringPositions.set(refPts);
    this.ringGeometry = new THREE.BufferGeometry();
    this.ringGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(this.ringPositions, 3)
    );
    this.ringMaterial = new THREE.LineBasicMaterial({
      color: 0xeaeae6,
      transparent: true,
      opacity: 0.92,
    });
    const harmonicRing = new THREE.LineLoop(this.ringGeometry, this.ringMaterial);
    this.ringGroup.add(harmonicRing);

    // 3. Radial FFT magnitude spokes
    this.spokesPositions = new Float32Array(RING_SEGMENTS * 2 * 3);
    for (let i = 0; i < RING_SEGMENTS; i++) {
      const angle = (i / RING_SEGMENTS) * Math.PI * 2 - Math.PI * 0.5;
      const x = Math.cos(angle) * RING_RADIUS;
      const z = Math.sin(angle) * RING_RADIUS;
      const idx = i * 6;
      this.spokesPositions[idx] = x;
      this.spokesPositions[idx + 1] = 0;
      this.spokesPositions[idx + 2] = z;
      this.spokesPositions[idx + 3] = x;
      this.spokesPositions[idx + 4] = 0;
      this.spokesPositions[idx + 5] = z;
    }
    this.spokesGeometry = new THREE.BufferGeometry();
    this.spokesGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(this.spokesPositions, 3)
    );
    this.spokesMaterial = new THREE.LineBasicMaterial({
      color: 0x8a8a82,
      transparent: true,
      opacity: 0.45,
    });
    const spokes = new THREE.LineSegments(this.spokesGeometry, this.spokesMaterial);
    this.ringGroup.add(spokes);

    // 4. Logarithmic frequency marker ticks + labels
    const tickPts = new Float32Array(FREQ_MARKERS.length * 2 * 3);
    const logSpan = Math.log(MAX_FREQ_HZ / MIN_FREQ_HZ);

    FREQ_MARKERS.forEach((marker, idx) => {
      const norm = Math.log(marker.hz / MIN_FREQ_HZ) / logSpan;
      const angle = norm * Math.PI * 2 - Math.PI * 0.5;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      const base = idx * 6;
      tickPts[base] = cosA * (RING_RADIUS - 0.08);
      tickPts[base + 1] = 0;
      tickPts[base + 2] = sinA * (RING_RADIUS - 0.08);

      tickPts[base + 3] = cosA * (RING_RADIUS + 0.12);
      tickPts[base + 4] = 0;
      tickPts[base + 5] = sinA * (RING_RADIUS + 0.12);

      const sprite = this.createFrequencyLabel(marker.label);
      sprite.position.set(cosA * (RING_RADIUS - 0.3), 0.02, sinA * (RING_RADIUS - 0.3));
      this.ringGroup.add(sprite);
    });

    this.tickGeometry = new THREE.BufferGeometry();
    this.tickGeometry.setAttribute('position', new THREE.BufferAttribute(tickPts, 3));
    this.tickMaterial = new THREE.LineBasicMaterial({
      color: 0xe5a93c,
      transparent: true,
      opacity: 0.55,
    });
    const ticks = new THREE.LineSegments(this.tickGeometry, this.tickMaterial);
    this.ringGroup.add(ticks);
  }

  private createFrequencyLabel(text: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 48;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.font = '500 20px "JetBrains Mono", "SF Mono", monospace';
      ctx.fillStyle = '#8A8A82';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, canvas.width / 2, canvas.height / 2);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    this.disposableTextures.push(texture);

    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.disposableMaterials.push(material);

    const sprite = new THREE.Sprite(material);
    sprite.scale.set(0.42, 0.16, 1);
    return sprite;
  }

  private buildOscilloscopeRibbon(): void {
    const vertexCount = SCOPE_SEGMENTS * 2;
    const positions = new Float32Array(vertexCount * 3);
    const edges = new Float32Array(vertexCount);
    this.scopeSamples = new Float32Array(vertexCount);
    const indices: number[] = [];

    for (let i = 0; i < SCOPE_SEGMENTS; i++) {
      const t = i / (SCOPE_SEGMENTS - 1);
      const x = (t - 0.5) * SCOPE_WIDTH;

      const v0 = i * 2;
      const v1 = i * 2 + 1;

      positions[v0 * 3] = x;
      positions[v0 * 3 + 1] = 0;
      positions[v0 * 3 + 2] = -SCOPE_DEPTH * 0.5;
      edges[v0] = 0;

      positions[v1 * 3] = x;
      positions[v1 * 3 + 1] = 0;
      positions[v1 * 3 + 2] = SCOPE_DEPTH * 0.5;
      edges[v1] = 1;

      if (i < SCOPE_SEGMENTS - 1) {
        const n0 = (i + 1) * 2;
        const n1 = (i + 1) * 2 + 1;
        indices.push(v0, v1, n0);
        indices.push(v1, n1, n0);
      }
    }

    this.scopeGeometry = new THREE.BufferGeometry();
    this.scopeGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.scopeGeometry.setAttribute('aEdge', new THREE.BufferAttribute(edges, 1));
    this.scopeSampleAttr = new THREE.BufferAttribute(this.scopeSamples, 1);
    this.scopeGeometry.setAttribute('aSample', this.scopeSampleAttr);
    this.scopeGeometry.setIndex(indices);

    this.scopeMaterial = new THREE.ShaderMaterial({
      vertexShader: SCOPE_VERTEX_SHADER,
      fragmentShader: SCOPE_FRAGMENT_SHADER,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      uniforms: {
        uAmplitude: { value: 0.85 },
        uTransientEnergy: { value: 0 },
        uRms: { value: 0 },
        uBoneColor: { value: new THREE.Color(0xeaeae6) },
        uAmberColor: { value: new THREE.Color(0xe5a93c) },
      },
    });

    const scopeMesh = new THREE.Mesh(this.scopeGeometry, this.scopeMaterial);
    this.scopeGroup.add(scopeMesh);

    // Hairline zero-axis reference & end-cap ticks
    const halfW = SCOPE_WIDTH * 0.5;
    const axisPts = new Float32Array([
      -halfW, 0, 0,
      halfW, 0, 0,
      -halfW, -0.14, 0,
      -halfW, 0.14, 0,
      halfW, -0.14, 0,
      halfW, 0.14, 0,
    ]);
    this.scopeAxisGeometry = new THREE.BufferGeometry();
    this.scopeAxisGeometry.setAttribute('position', new THREE.BufferAttribute(axisPts, 3));
    this.scopeAxisMaterial = new THREE.LineBasicMaterial({
      color: 0xeaeae6,
      transparent: true,
      opacity: 0.16,
    });
    const axisLines = new THREE.LineSegments(this.scopeAxisGeometry, this.scopeAxisMaterial);
    this.scopeGroup.add(axisLines);
  }

  public mount(scene: THREE.Group, camera: THREE.PerspectiveCamera): void {
    camera.position.set(0, 1.25, 6.9);
    scene.add(this.root);
  }

  public update(telemetry: Readonly<AudioTelemetry>, dt: number, elapsed: number): void {
    const nyquist = telemetry.sampleRate * 0.5;
    const binCount = telemetry.binCount;
    const logSpan = Math.log(MAX_FREQ_HZ / MIN_FREQ_HZ);
    const smoothAlpha = 1 - Math.exp(-dt * 24);

    // Update radial FFT ring + magnitude spokes (zero allocations)
    for (let i = 0; i < RING_SEGMENTS; i++) {
      const norm = i / RING_SEGMENTS;
      const freq = MIN_FREQ_HZ * Math.exp(norm * logSpan);
      const binFloat = (freq / nyquist) * (binCount - 1);
      const binLow = Math.max(0, Math.min(binCount - 1, Math.floor(binFloat)));
      const binHigh = Math.min(binCount - 1, binLow + 1);
      const frac = binFloat - binLow;

      const rawMag =
        (telemetry.spectrum[binLow] * (1 - frac) + telemetry.spectrum[binHigh] * frac) /
        255;

      const smoothed =
        this.smoothedBins[i] + (rawMag - this.smoothedBins[i]) * smoothAlpha;
      this.smoothedBins[i] = smoothed;

      const angle = norm * Math.PI * 2 - Math.PI * 0.5;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      const radialRadius = RING_RADIUS + smoothed * 0.85;
      const yLift = smoothed * 0.34;

      const rIdx = i * 3;
      this.ringPositions[rIdx] = cosA * radialRadius;
      this.ringPositions[rIdx + 1] = yLift;
      this.ringPositions[rIdx + 2] = sinA * radialRadius;

      const sIdx = i * 6;
      this.spokesPositions[sIdx + 3] = cosA * (RING_RADIUS + smoothed * 0.78);
      this.spokesPositions[sIdx + 4] = yLift * 0.5;
      this.spokesPositions[sIdx + 5] = sinA * (RING_RADIUS + smoothed * 0.78);
    }

    (this.ringGeometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.spokesGeometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // Subtle ring rotation + transient highlight
    this.ringGroup.rotation.y = elapsed * 0.04;
    this.ringMaterial.color.setHex(
      telemetry.transientEnergy > 0.38 ? 0xe5a93c : 0xeaeae6
    );

    // Update time-domain oscilloscope ribbon samples (zero allocations)
    const waveLen = telemetry.waveform.length;
    const step = waveLen / SCOPE_SEGMENTS;
    for (let i = 0; i < SCOPE_SEGMENTS; i++) {
      const sampleIdx = Math.min(waveLen - 1, Math.floor(i * step));
      const sample = telemetry.waveform[sampleIdx];
      this.scopeSamples[i * 2] = sample;
      this.scopeSamples[i * 2 + 1] = sample;
    }
    this.scopeSampleAttr.needsUpdate = true;

    this.scopeMaterial.uniforms.uTransientEnergy.value = telemetry.transientEnergy;
    this.scopeMaterial.uniforms.uRms.value = telemetry.rms;
  }

  public unmount(scene: THREE.Group): void {
    scene.remove(this.root);
  }

  public dispose(): void {
    this.ringGeometry.dispose();
    this.ringMaterial.dispose();
    this.spokesGeometry.dispose();
    this.spokesMaterial.dispose();
    this.refCircleGeometry.dispose();
    this.refCircleMaterial.dispose();
    this.tickGeometry.dispose();
    this.tickMaterial.dispose();

    this.scopeGeometry.dispose();
    this.scopeMaterial.dispose();
    this.scopeAxisGeometry.dispose();
    this.scopeAxisMaterial.dispose();

    for (const tex of this.disposableTextures) {
      tex.dispose();
    }
    for (const mat of this.disposableMaterials) {
      mat.dispose();
    }
    for (const geo of this.disposableGeometries) {
      geo.dispose();
    }
  }
}
