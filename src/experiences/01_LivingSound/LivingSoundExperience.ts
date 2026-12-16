import * as THREE from 'three';
import { AudioTelemetry } from '../../audio/AudioTypes';
import { BaseExperience, ExperienceMetadata } from '../../engine/BaseExperience';
import vertexShader from './livingSound.vert.glsl?raw';
import fragmentShader from './livingSound.frag.glsl?raw';

const RETICLE_SEGMENTS = 128;
const RETICLE_RADIUS = 2.38;

export class LivingSoundExperience implements BaseExperience {
  public readonly metadata: ExperienceMetadata = {
    id: 'living-sound',
    index: '01',
    title: 'LIVING SOUND',
    epistemicLabel: 'MODE 01 // LIVING SOUND — GENERATIVE ACOUSTIC MORPHOLOGY',
  };

  private readonly root = new THREE.Group();
  private readonly sphereGeometry: THREE.IcosahedronGeometry;
  private readonly sphereMaterial: THREE.ShaderMaterial;
  private readonly sphereMesh: THREE.Mesh;

  private readonly reticleGroup = new THREE.Group();
  private readonly eqGeo: THREE.BufferGeometry;
  private readonly merGeo: THREE.BufferGeometry;
  private readonly reticleMat: THREE.LineBasicMaterial;

  // Smoothed acoustic state (zero per-frame allocations)
  private sRms = 0;
  private sSubBass = 0;
  private sBass = 0;
  private sMid = 0;
  private sTreble = 0;
  private sCentroid = 0;
  private sFlatness = 0;
  private sTransient = 0;
  private sToneWeight = 0.5;
  private sNoiseWeight = 0.5;
  private shockPhase = 0;

  constructor() {
    this.sphereGeometry = new THREE.IcosahedronGeometry(1.6, 64);
    this.sphereMaterial = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uRms: { value: 0 },
        uSubBass: { value: 0 },
        uBass: { value: 0 },
        uMid: { value: 0 },
        uTreble: { value: 0 },
        uCentroid: { value: 0 },
        uFlatness: { value: 0 },
        uTransient: { value: 0 },
        uToneWeight: { value: 0.5 },
        uNoiseWeight: { value: 0.5 },
        uShockPhase: { value: 0 },
      },
    });
    this.sphereMesh = new THREE.Mesh(this.sphereGeometry, this.sphereMaterial);
    this.root.add(this.sphereMesh);

    // Ultra-faint hairline equatorial + meridional reticle ring
    this.reticleMat = new THREE.LineBasicMaterial({
      color: 0xeaeae6,
      transparent: true,
      opacity: 0.08,
    });

    const eqPts = new Float32Array(RETICLE_SEGMENTS * 3);
    const merPts = new Float32Array(RETICLE_SEGMENTS * 3);
    for (let i = 0; i < RETICLE_SEGMENTS; i++) {
      const a = (i / RETICLE_SEGMENTS) * Math.PI * 2;
      const cosA = Math.cos(a) * RETICLE_RADIUS;
      const sinA = Math.sin(a) * RETICLE_RADIUS;
      eqPts[i * 3] = cosA;
      eqPts[i * 3 + 1] = 0;
      eqPts[i * 3 + 2] = sinA;

      merPts[i * 3] = cosA;
      merPts[i * 3 + 1] = sinA;
      merPts[i * 3 + 2] = 0;
    }

    this.eqGeo = new THREE.BufferGeometry();
    this.eqGeo.setAttribute('position', new THREE.BufferAttribute(eqPts, 3));
    const eqRing = new THREE.LineLoop(this.eqGeo, this.reticleMat);

    this.merGeo = new THREE.BufferGeometry();
    this.merGeo.setAttribute('position', new THREE.BufferAttribute(merPts, 3));
    const merRing = new THREE.LineLoop(this.merGeo, this.reticleMat);
    merRing.rotation.y = Math.PI * 0.25;

    this.reticleGroup.add(eqRing);
    this.reticleGroup.add(merRing);
    this.reticleGroup.rotation.x = 0.24;
    this.root.add(this.reticleGroup);
  }

  public mount(scene: THREE.Group, camera: THREE.PerspectiveCamera): void {
    camera.position.set(0, 0.55, 6.2);
    scene.add(this.root);
  }

  public update(telemetry: Readonly<AudioTelemetry>, dt: number, elapsed: number): void {
    const aFast = 1 - Math.exp(-dt * 16);
    const aMed = 1 - Math.exp(-dt * 10);

    this.sRms += (telemetry.rms - this.sRms) * aFast;
    this.sSubBass += (telemetry.subBass - this.sSubBass) * aFast;
    this.sBass += (telemetry.bass - this.sBass) * aFast;
    this.sMid += (telemetry.mid - this.sMid) * aMed;
    this.sTreble += (telemetry.treble - this.sTreble) * aFast;
    this.sCentroid += (telemetry.spectralCentroid - this.sCentroid) * aMed;
    this.sFlatness += (telemetry.spectralFlatness - this.sFlatness) * aMed;
    this.sTransient += (telemetry.transientEnergy - this.sTransient) * aFast;

    const targetTone = telemetry.acousticState === 'TONAL_HARMONIC' ? 1.0 : 0.2;
    const targetNoise = telemetry.acousticState === 'NOISE_BREATH' ? 1.0 : 0.2;
    this.sToneWeight += (targetTone - this.sToneWeight) * aMed;
    this.sNoiseWeight += (targetNoise - this.sNoiseWeight) * aMed;

    if (telemetry.isTransient) {
      this.shockPhase = 0.0;
    } else if (this.sTransient > 0.01) {
      this.shockPhase = (this.shockPhase + dt * 1.45) % 1.25;
    }

    const u = this.sphereMaterial.uniforms;
    u.uTime.value = elapsed;
    u.uRms.value = this.sRms;
    u.uSubBass.value = this.sSubBass;
    u.uBass.value = this.sBass;
    u.uMid.value = this.sMid;
    u.uTreble.value = this.sTreble;
    u.uCentroid.value = this.sCentroid;
    u.uFlatness.value = this.sFlatness;
    u.uTransient.value = this.sTransient;
    u.uToneWeight.value = this.sToneWeight;
    u.uNoiseWeight.value = this.sNoiseWeight;
    u.uShockPhase.value = this.shockPhase;

    // Subtle specimen rotation
    this.sphereMesh.rotation.y = elapsed * 0.08;
    this.reticleGroup.rotation.y += dt * (0.04 + this.sMid * 0.35);
    this.reticleGroup.rotation.z = Math.sin(elapsed * 0.25) * 0.05;
  }

  public unmount(scene: THREE.Group): void {
    scene.remove(this.root);
  }

  public dispose(): void {
    this.sphereGeometry.dispose();
    this.sphereMaterial.dispose();
    this.eqGeo.dispose();
    this.merGeo.dispose();
    this.reticleMat.dispose();
  }
}
