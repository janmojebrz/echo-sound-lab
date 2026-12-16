import * as THREE from 'three';
import {
  GPUComputationRenderer,
  Variable,
} from 'three/examples/jsm/misc/GPUComputationRenderer.js';
import { AudioTelemetry } from '../../audio/AudioTypes';
import { BaseExperience, ExperienceMetadata } from '../../engine/BaseExperience';
import simFragShader from './universeSim.frag.glsl?raw';
import pointsVertShader from './universePoints.vert.glsl?raw';
import pointsFragShader from './universePoints.frag.glsl?raw';

const SIM_SIZE = 320; // 320 x 320 = 102,400 cosmic particles
const PARTICLE_COUNT = SIM_SIZE * SIM_SIZE;
const AZIMUTH_SEGMENTS = 128;
const AZIMUTH_RADIUS = 7.4;

export interface UniverseTelemetry {
  readonly particleCount: number;
  readonly flux: number;
}

export class SoundUniverseExperience implements BaseExperience {
  public readonly metadata: ExperienceMetadata = {
    id: 'universe',
    index: '03',
    title: 'UNIVERSE',
    epistemicLabel:
      'MODE 03 // SOUND UNIVERSE — GENERATIVE GRAVITATIONAL & CURL-NOISE SIMULATION',
  };

  private readonly root = new THREE.Group();
  private readonly pointsGeo: THREE.BufferGeometry;
  private readonly pointsMat: THREE.ShaderMaterial;
  private readonly ringGeo: THREE.BufferGeometry;
  private readonly ringMat: THREE.LineBasicMaterial;

  private gpuCompute: GPUComputationRenderer | null = null;
  private posVariable: Variable | null = null;
  private initialPosTex: THREE.DataTexture | null = null;

  // Smoothed acoustic state (zero per-frame allocations)
  private sRms = 0;
  private sSubBass = 0;
  private sBass = 0;
  private sMid = 0;
  private sTreble = 0;
  private sCentroid = 0;
  private sTransient = 0;
  private shockRadius = 0;

  private readonly universeTelemetry = {
    particleCount: PARTICLE_COUNT,
    flux: 0,
  };

  constructor() {
    // 1. 102,400 cosmic particles geometry (xy = GPGPU UV, aMass = per-star mass)
    const uvs = new Float32Array(PARTICLE_COUNT * 3);
    const masses = new Float32Array(PARTICLE_COUNT);
    let ptr = 0;
    for (let j = 0; j < SIM_SIZE; j++) {
      for (let i = 0; i < SIM_SIZE; i++) {
        uvs[ptr * 3] = (i + 0.5) / SIM_SIZE;
        uvs[ptr * 3 + 1] = (j + 0.5) / SIM_SIZE;
        uvs[ptr * 3 + 2] = 0;
        masses[ptr] = Math.pow(Math.random(), 1.6);
        ptr++;
      }
    }

    this.pointsGeo = new THREE.BufferGeometry();
    this.pointsGeo.setAttribute('position', new THREE.BufferAttribute(uvs, 3));
    this.pointsGeo.setAttribute('aMass', new THREE.BufferAttribute(masses, 1));

    this.pointsMat = new THREE.ShaderMaterial({
      vertexShader: pointsVertShader,
      fragmentShader: pointsFragShader,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      uniforms: {
        uPositionTex: { value: null },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uRms: { value: 0 },
        uTreble: { value: 0 },
        uTransient: { value: 0 },
        uShockRadius: { value: 0 },
        uTime: { value: 0 },
      },
    });

    const points = new THREE.Points(this.pointsGeo, this.pointsMat);
    points.frustumCulled = false;
    this.root.add(points);

    // 2. Ultra-faint equatorial orbital azimuth ring
    const ringPts = new Float32Array(AZIMUTH_SEGMENTS * 3);
    for (let i = 0; i < AZIMUTH_SEGMENTS; i++) {
      const a = (i / AZIMUTH_SEGMENTS) * Math.PI * 2;
      ringPts[i * 3] = Math.cos(a) * AZIMUTH_RADIUS;
      ringPts[i * 3 + 1] = 0;
      ringPts[i * 3 + 2] = Math.sin(a) * AZIMUTH_RADIUS;
    }
    this.ringGeo = new THREE.BufferGeometry();
    this.ringGeo.setAttribute('position', new THREE.BufferAttribute(ringPts, 3));
    this.ringMat = new THREE.LineBasicMaterial({
      color: 0xeaeae6,
      transparent: true,
      opacity: 0.06,
    });
    this.root.add(new THREE.LineLoop(this.ringGeo, this.ringMat));
  }

  private initGPGPU(renderer: THREE.WebGLRenderer): void {
    if (this.gpuCompute) return;

    this.gpuCompute = new GPUComputationRenderer(SIM_SIZE, SIM_SIZE, renderer);
    const dtPos = this.gpuCompute.createTexture();
    this.initialPosTex = dtPos;

    const data = dtPos.image.data as Float32Array | null;
    if (data) {
      for (let i = 0; i < data.length; i += 4) {
        const isHalo = Math.random() > 0.82;
        if (isHalo) {
          // Outer spherical halo
          const r = 2.6 + Math.random() * 6.8;
          const theta = Math.random() * Math.PI * 2;
          const phi = Math.acos(2 * Math.random() - 1);
          data[i] = r * Math.sin(phi) * Math.cos(theta);
          data[i + 1] = r * Math.cos(phi) * 0.55;
          data[i + 2] = r * Math.sin(phi) * Math.sin(theta);
        } else {
          // 2-arm logarithmic spiral galactic disk
          const arm = Math.random() > 0.5 ? 0 : Math.PI;
          const r = 0.25 + Math.pow(Math.random(), 1.35) * 6.8;
          const theta = arm + Math.log(r + 0.45) * 2.35 + (Math.random() - 0.5) * 0.72;
          data[i] = Math.cos(theta) * r;
          data[i + 1] = (Math.random() - 0.5) * 0.34 * (1 + r * 0.14);
          data[i + 2] = Math.sin(theta) * r;
        }
        data[i + 3] = Math.random(); // initial lifecycle [0..1]
      }
    }

    this.posVariable = this.gpuCompute.addVariable(
      'texturePosition',
      simFragShader,
      dtPos
    );
    this.gpuCompute.setVariableDependencies(this.posVariable, [this.posVariable]);

    const u = this.posVariable.material.uniforms;
    u.uTime = { value: 0 };
    u.uDt = { value: 0.016 };
    u.uRms = { value: 0 };
    u.uSubBass = { value: 0 };
    u.uBass = { value: 0 };
    u.uMid = { value: 0 };
    u.uCentroid = { value: 0 };
    u.uTransient = { value: 0 };
    u.uShockRadius = { value: 0 };

    const error = this.gpuCompute.init();
    if (error !== null) {
      throw new Error(`SoundUniverse GPUComputationRenderer init failed: ${error}`);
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
    camera.position.set(0, 4.6, 8.8);
    scene.add(this.root);
  }

  public getUniverseTelemetry(): Readonly<UniverseTelemetry> {
    return this.universeTelemetry;
  }

  public update(telemetry: Readonly<AudioTelemetry>, dt: number, elapsed: number): void {
    const aFast = 1 - Math.exp(-dt * 15);
    const aMed = 1 - Math.exp(-dt * 9);

    this.sRms += (telemetry.rms - this.sRms) * aFast;
    this.sSubBass += (telemetry.subBass - this.sSubBass) * aFast;
    this.sBass += (telemetry.bass - this.sBass) * aFast;
    this.sMid += (telemetry.mid - this.sMid) * aMed;
    this.sTreble += (telemetry.treble - this.sTreble) * aFast;
    this.sCentroid += (telemetry.spectralCentroid - this.sCentroid) * aMed;
    this.sTransient += (telemetry.transientEnergy - this.sTransient) * aFast;

    if (telemetry.isTransient) {
      this.shockRadius = 0.1;
    } else if (this.sTransient > 0.02) {
      this.shockRadius += dt * 7.5;
      if (this.shockRadius > 11.0) {
        this.shockRadius = 0;
      }
    }

    this.universeTelemetry.flux =
      this.sMid * 0.55 + this.sRms * 0.3 + this.sTransient * 0.45;

    if (this.gpuCompute && this.posVariable) {
      const cu = this.posVariable.material.uniforms;
      cu.uTime.value = elapsed;
      cu.uDt.value = dt;
      cu.uRms.value = this.sRms;
      cu.uSubBass.value = this.sSubBass;
      cu.uBass.value = this.sBass;
      cu.uMid.value = this.sMid;
      cu.uCentroid.value = this.sCentroid;
      cu.uTransient.value = this.sTransient;
      cu.uShockRadius.value = this.shockRadius;

      this.gpuCompute.compute();
      this.pointsMat.uniforms.uPositionTex.value =
        this.gpuCompute.getCurrentRenderTarget(this.posVariable).texture;
    }

    this.pointsMat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio, 2);
    this.pointsMat.uniforms.uRms.value = this.sRms;
    this.pointsMat.uniforms.uTreble.value = this.sTreble;
    this.pointsMat.uniforms.uTransient.value = this.sTransient;
    this.pointsMat.uniforms.uShockRadius.value = this.shockRadius;
    this.pointsMat.uniforms.uTime.value = elapsed;

    // Slow audio-modulated orbital drift
    this.root.rotation.y += dt * (0.022 + this.sMid * 0.08);
  }

  public unmount(scene: THREE.Group): void {
    scene.remove(this.root);
  }

  public dispose(): void {
    this.pointsGeo.dispose();
    this.pointsMat.dispose();
    this.ringGeo.dispose();
    this.ringMat.dispose();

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
