import * as THREE from 'three';
import {
  GPUComputationRenderer,
  Variable,
} from 'three/examples/jsm/misc/GPUComputationRenderer.js';
import { AudioTelemetry } from '../../audio/AudioTypes';
import { BaseExperience, ExperienceMetadata } from '../../engine/BaseExperience';
import simFragShader from './cymaticaSim.frag.glsl?raw';
import pointsVertShader from './cymaticaPoints.vert.glsl?raw';
import pointsFragShader from './cymaticaPoints.frag.glsl?raw';
import plateFragShader from './cymaticaPlate.frag.glsl?raw';

const SIM_SIZE = 256; // 256 x 256 = 65,536 silica grains
const PLATE_SIZE = 2.4;
const PLATE_HALF = PLATE_SIZE * 0.5;

// Classic Chladni eigenmodes (strictly n !== m)
const EIGENMODES: ReadonlyArray<readonly [number, number]> = [
  [1, 2],
  [2, 3],
  [1, 4],
  [3, 4],
  [2, 5],
  [3, 5],
  [4, 5],
  [5, 6],
  [4, 7],
  [5, 8],
];

const PLATE_VERT_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export interface CymaticaModalTelemetry {
  readonly modeN: number;
  readonly modeM: number;
  readonly resonanceLock: number;
}

export class CymaticaExperience implements BaseExperience {
  public readonly metadata: ExperienceMetadata = {
    id: 'cymatica',
    index: '02',
    title: 'CYMATICA',
    epistemicLabel: 'MODE 02 // CYMATICA — PHYSICAL SIMULATION (CHLADNI EIGENMODES)',
  };

  private readonly root = new THREE.Group();

  // Apparatus geometries & materials
  private readonly plateGeo: THREE.PlaneGeometry;
  private readonly plateMat: THREE.ShaderMaterial;
  private readonly frameGeo: THREE.BufferGeometry;
  private readonly frameMat: THREE.LineBasicMaterial;
  private readonly ticksGeo: THREE.BufferGeometry;
  private readonly ticksMat: THREE.LineBasicMaterial;

  // Particle mesh
  private readonly pointsGeo: THREE.BufferGeometry;
  private readonly pointsMat: THREE.ShaderMaterial;

  // GPGPU compute
  private gpuCompute: GPUComputationRenderer | null = null;
  private posVariable: Variable | null = null;
  private initialPosTex: THREE.DataTexture | null = null;

  // Pre-allocated mode state (zero per-frame allocations)
  private modeIndexA = 1; // (2, 3)
  private modeIndexB = 1;
  private modeMix = 1.0;
  private readonly vecModeA = new THREE.Vector2(2, 3);
  private readonly vecModeB = new THREE.Vector2(2, 3);

  private sRms = 0;
  private sHighMid = 0;
  private sTreble = 0;
  private sTransient = 0;
  private resonanceLock = 0;

  private readonly modalTelemetry = {
    modeN: 2,
    modeM: 3,
    resonanceLock: 0,
  };

  constructor() {
    // 1. Dark anodized resonator plate (2.4 x 2.4)
    this.plateGeo = new THREE.PlaneGeometry(PLATE_SIZE, PLATE_SIZE, 1, 1);
    this.plateMat = new THREE.ShaderMaterial({
      vertexShader: PLATE_VERT_SHADER,
      fragmentShader: plateFragShader,
      uniforms: {
        uModeA: { value: this.vecModeA },
        uModeB: { value: this.vecModeB },
        uModeMix: { value: 1.0 },
        uRms: { value: 0 },
        uHighMid: { value: 0 },
        uTreble: { value: 0 },
      },
    });
    const plateMesh = new THREE.Mesh(this.plateGeo, this.plateMat);
    plateMesh.rotation.x = -Math.PI * 0.5;
    this.root.add(plateMesh);

    // 2. Beveled hairline frame border
    const h = PLATE_HALF + 0.015;
    const framePts = new Float32Array([
      -h, 0.002, -h,
      h, 0.002, -h,
      h, 0.002, h,
      -h, 0.002, h,
    ]);
    this.frameGeo = new THREE.BufferGeometry();
    this.frameGeo.setAttribute('position', new THREE.BufferAttribute(framePts, 3));
    this.frameMat = new THREE.LineBasicMaterial({
      color: 0xeaeae6,
      transparent: true,
      opacity: 0.28,
    });
    this.root.add(new THREE.LineLoop(this.frameGeo, this.frameMat));

    // 3. Engraved coordinate crosshair ticks along border
    const tickPts = new Float32Array([
      0, 0.003, -h - 0.06, 0, 0.003, -h + 0.04,
      0, 0.003, h - 0.04, 0, 0.003, h + 0.06,
      -h - 0.06, 0.003, 0, -h + 0.04, 0.003, 0,
      h - 0.04, 0.003, 0, h + 0.06, 0.003, 0,
    ]);
    this.ticksGeo = new THREE.BufferGeometry();
    this.ticksGeo.setAttribute('position', new THREE.BufferAttribute(tickPts, 3));
    this.ticksMat = new THREE.LineBasicMaterial({
      color: 0xe5a93c,
      transparent: true,
      opacity: 0.45,
    });
    this.root.add(new THREE.LineSegments(this.ticksGeo, this.ticksMat));

    // 4. 65,536 Silica Grains Points Geometry (position.xy stores GPGPU UV)
    const count = SIM_SIZE * SIM_SIZE;
    const uvs = new Float32Array(count * 3);
    let ptr = 0;
    for (let j = 0; j < SIM_SIZE; j++) {
      for (let i = 0; i < SIM_SIZE; i++) {
        uvs[ptr++] = (i + 0.5) / SIM_SIZE;
        uvs[ptr++] = (j + 0.5) / SIM_SIZE;
        uvs[ptr++] = 0;
      }
    }
    this.pointsGeo = new THREE.BufferGeometry();
    this.pointsGeo.setAttribute('position', new THREE.BufferAttribute(uvs, 3));

    this.pointsMat = new THREE.ShaderMaterial({
      vertexShader: pointsVertShader,
      fragmentShader: pointsFragShader,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uPositionTex: { value: null },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uPlateHalfSize: { value: PLATE_HALF },
        uRms: { value: 0 },
        uTransient: { value: 0 },
      },
    });

    const points = new THREE.Points(this.pointsGeo, this.pointsMat);
    points.frustumCulled = false;
    this.root.add(points);
  }

  private initGPGPU(renderer: THREE.WebGLRenderer): void {
    if (this.gpuCompute) return;

    this.gpuCompute = new GPUComputationRenderer(SIM_SIZE, SIM_SIZE, renderer);
    const dtPos = this.gpuCompute.createTexture();
    this.initialPosTex = dtPos;

    const data = dtPos.image.data as Float32Array | null;
    if (data) {
      for (let i = 0; i < data.length; i += 4) {
        data[i] = Math.random() * 1.94 - 0.97; // x in [-0.97, 0.97]
        data[i + 1] = Math.random() * 1.94 - 0.97; // y in [-0.97, 0.97]
        data[i + 2] = 0; // hop z
        data[i + 3] = Math.random(); // grain seed
      }
    }

    this.posVariable = this.gpuCompute.addVariable(
      'texturePosition',
      simFragShader,
      dtPos
    );
    this.gpuCompute.setVariableDependencies(this.posVariable, [this.posVariable]);

    this.posVariable.material.uniforms.uTime = { value: 0 };
    this.posVariable.material.uniforms.uDt = { value: 0.016 };
    this.posVariable.material.uniforms.uRms = { value: 0 };
    this.posVariable.material.uniforms.uHighMid = { value: 0 };
    this.posVariable.material.uniforms.uTreble = { value: 0 };
    this.posVariable.material.uniforms.uTransient = { value: 0 };
    this.posVariable.material.uniforms.uModeA = { value: this.vecModeA };
    this.posVariable.material.uniforms.uModeB = { value: this.vecModeB };
    this.posVariable.material.uniforms.uModeMix = { value: 1.0 };

    const error = this.gpuCompute.init();
    if (error !== null) {
      throw new Error(`GPUComputationRenderer init failed: ${error}`);
    }
  }

  public mount(
    scene: THREE.Group,
    camera: THREE.PerspectiveCamera,
    renderer?: THREE.WebGLRenderer
  ): void {
    if (renderer) {
      this.initGPGPU(renderer);
    }
    // Elevated 3/4 architectural angle looking down at the resonator plate
    camera.position.set(0, 2.85, 3.15);
    scene.add(this.root);
  }

  public getModalTelemetry(): Readonly<CymaticaModalTelemetry> {
    return this.modalTelemetry;
  }

  public update(telemetry: Readonly<AudioTelemetry>, dt: number, elapsed: number): void {
    const aFast = 1 - Math.exp(-dt * 14);
    const aMed = 1 - Math.exp(-dt * 8);

    this.sRms += (telemetry.rms - this.sRms) * aFast;
    this.sHighMid += (telemetry.highMid - this.sHighMid) * aMed;
    this.sTreble += (telemetry.treble - this.sTreble) * aMed;
    this.sTransient += (telemetry.transientEnergy - this.sTransient) * aFast;

    // Map dominantFrequency (or spectralCentroidHz fallback) -> Eigenmode index
    const refHz =
      telemetry.dominantFrequency > 30
        ? telemetry.dominantFrequency
        : telemetry.spectralCentroidHz;

    if (this.sRms > 0.015 && refHz > 30) {
      const logMin = Math.log(60);
      const logMax = Math.log(1600);
      const norm = Math.max(
        0,
        Math.min(0.9999, (Math.log(Math.max(60, refHz)) - logMin) / (logMax - logMin))
      );
      const targetIdx = Math.floor(norm * EIGENMODES.length);
      if (targetIdx !== this.modeIndexB) {
        this.modeIndexA = this.modeIndexB;
        this.modeIndexB = targetIdx;
        this.modeMix = 0.0;
      }
    }

    if (this.modeMix < 1.0) {
      this.modeMix = Math.min(1.0, this.modeMix + dt * 2.2);
    }

    const modeA = EIGENMODES[this.modeIndexA];
    const modeB = EIGENMODES[this.modeIndexB];
    this.vecModeA.set(modeA[0], modeA[1]);
    this.vecModeB.set(modeB[0], modeB[1]);

    // Resonance lock estimate (0 - 100%)
    const targetLock =
      this.sRms > 0.015
        ? Math.max(0, Math.min(100, this.modeMix * 82 + (1 - this.sTransient) * 18))
        : 0;
    this.resonanceLock += (targetLock - this.resonanceLock) * aMed;

    this.modalTelemetry.modeN = modeB[0];
    this.modalTelemetry.modeM = modeB[1];
    this.modalTelemetry.resonanceLock = this.resonanceLock;

    // Update compute uniforms & run GPGPU step
    if (this.gpuCompute && this.posVariable) {
      const cu = this.posVariable.material.uniforms;
      cu.uTime.value = elapsed;
      cu.uDt.value = dt;
      cu.uRms.value = this.sRms;
      cu.uHighMid.value = this.sHighMid;
      cu.uTreble.value = this.sTreble;
      cu.uTransient.value = this.sTransient;
      cu.uModeMix.value = this.modeMix;

      this.gpuCompute.compute();
      this.pointsMat.uniforms.uPositionTex.value =
        this.gpuCompute.getCurrentRenderTarget(this.posVariable).texture;
    }

    this.pointsMat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio, 2);
    this.pointsMat.uniforms.uRms.value = this.sRms;
    this.pointsMat.uniforms.uTransient.value = this.sTransient;

    this.plateMat.uniforms.uModeMix.value = this.modeMix;
    this.plateMat.uniforms.uRms.value = this.sRms;
    this.plateMat.uniforms.uHighMid.value = this.sHighMid;
    this.plateMat.uniforms.uTreble.value = this.sTreble;
  }

  public unmount(scene: THREE.Group): void {
    scene.remove(this.root);
  }

  public dispose(): void {
    this.plateGeo.dispose();
    this.plateMat.dispose();
    this.frameGeo.dispose();
    this.frameMat.dispose();
    this.ticksGeo.dispose();
    this.ticksMat.dispose();
    this.pointsGeo.dispose();
    this.pointsMat.dispose();

    if (this.initialPosTex) {
      this.initialPosTex.dispose();
      this.initialPosTex = null;
    }
    if (this.gpuCompute) {
      this.gpuCompute.dispose();
      this.gpuCompute = null;
      this.posVariable = null;
    }
  }
}
