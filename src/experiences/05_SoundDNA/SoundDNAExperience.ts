import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { AudioTelemetry } from '../../audio/AudioTypes';
import {
  DNA_SLICE_COUNT,
  SoundDNASpecimen,
  synthesizeReferenceSpecimen,
} from '../../audio/OfflineDNAAnalyzer';
import { BaseExperience, ExperienceMetadata } from '../../engine/BaseExperience';
import { exportSpecimenPNG, exportSpecimenSVG } from './SoundDNAExporter';

export interface SoundDNATelemetry {
  readonly id: string;
  readonly durationSec: number;
  readonly harmonicRatio: number;
}

export class SoundDNAExperience implements BaseExperience {
  public readonly metadata: ExperienceMetadata = {
    id: 'sound-dna',
    index: '05',
    title: 'SOUND DNA',
    epistemicLabel:
      'MODE 05 // SOUND DNA — DETERMINISTIC ACOUSTIC FINGERPRINTING (OFFLINE MIR)',
  };

  private readonly root = new THREE.Group();
  private readonly graticuleGroup = new THREE.Group();
  private readonly specimenGroup = new THREE.Group();

  private readonly disposableGeos: THREE.BufferGeometry[] = [];
  private readonly disposableMats: THREE.Material[] = [];
  private readonly disposableTexs: THREE.Texture[] = [];

  // Dynamic specimen buffers (pre-allocated, zero per-frame allocs)
  private spectralGeo!: THREE.BufferGeometry;
  private spectralPos!: Float32Array;
  private spectralCol!: Float32Array;

  private mfccGeos: THREE.BufferGeometry[] = [];
  private mfccPositions: Float32Array[] = [];

  private needleGeo!: THREE.BufferGeometry;
  private needlePos!: Float32Array;
  private needleCol!: Float32Array;

  private playheadGeo!: THREE.BufferGeometry;
  private playheadPos!: Float32Array;
  private playheadMat!: THREE.LineBasicMaterial;

  private cameraRef: THREE.PerspectiveCamera | null = null;
  private controlsRef: OrbitControls | null = null;

  private currentSpecimen: SoundDNASpecimen | null = null;
  private playbackProgress = 0;

  private readonly dnaTelemetry = {
    id: 'LOADING...',
    durationSec: 0,
    harmonicRatio: 0,
  };

  constructor() {
    this.buildGraticule();
    this.buildSpecimenLayers();
    this.buildPlayhead();

    this.root.add(this.graticuleGroup);
    this.root.add(this.specimenGroup);
    this.root.rotation.x = 0.22;

    // Synthesize built-in reference specimen immediately
    void synthesizeReferenceSpecimen().then((spec) => {
      this.setSpecimen(spec);
    });
  }

  private buildGraticule(): void {
    const radii = [0.68, 1.25, 1.85, 2.35, 2.65];
    const ringMat = new THREE.LineBasicMaterial({
      color: 0xeaeae6,
      transparent: true,
      opacity: 0.14,
    });
    this.disposableMats.push(ringMat);

    for (const r of radii) {
      const pts = new Float32Array(128 * 3);
      for (let i = 0; i < 128; i++) {
        const a = (i / 128) * Math.PI * 2;
        pts[i * 3] = Math.cos(a) * r;
        pts[i * 3 + 1] = 0;
        pts[i * 3 + 2] = Math.sin(a) * r;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      this.disposableGeos.push(geo);
      this.graticuleGroup.add(new THREE.LineLoop(geo, ringMat));
    }

    // 72 degree ticks
    const tickPts = new Float32Array(72 * 2 * 3);
    const degLabels = ['0°', '90°', '180°', '270°'];
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2 - Math.PI * 0.5;
      const isMajor = i % 18 === 0;
      const r0 = 2.65;
      const r1 = isMajor ? 2.76 : 2.7;
      const idx = i * 6;
      tickPts[idx] = Math.cos(a) * r0;
      tickPts[idx + 1] = 0;
      tickPts[idx + 2] = Math.sin(a) * r0;
      tickPts[idx + 3] = Math.cos(a) * r1;
      tickPts[idx + 4] = 0;
      tickPts[idx + 5] = Math.sin(a) * r1;

      if (isMajor) {
        const sprite = this.createDegreeLabel(degLabels[i / 18]);
        sprite.position.set(Math.cos(a) * 2.94, 0.02, Math.sin(a) * 2.94);
        this.graticuleGroup.add(sprite);
      }
    }
    const tickGeo = new THREE.BufferGeometry();
    tickGeo.setAttribute('position', new THREE.BufferAttribute(tickPts, 3));
    const tickMat = new THREE.LineBasicMaterial({
      color: 0xeaeae6,
      transparent: true,
      opacity: 0.28,
    });
    this.disposableGeos.push(tickGeo);
    this.disposableMats.push(tickMat);
    this.graticuleGroup.add(new THREE.LineSegments(tickGeo, tickMat));
  }

  private createDegreeLabel(text: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 48;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.font = '500 22px "JetBrains Mono", monospace';
      ctx.fillStyle = '#8A8A82';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 48, 24);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter;
    this.disposableTexs.push(tex);
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.disposableMats.push(mat);
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(0.32, 0.16, 1);
    return sprite;
  }

  private buildSpecimenLayers(): void {
    // 1. Spectral density topographic ring (360 filaments)
    this.spectralPos = new Float32Array(DNA_SLICE_COUNT * 2 * 3);
    this.spectralCol = new Float32Array(DNA_SLICE_COUNT * 2 * 3);
    this.spectralGeo = new THREE.BufferGeometry();
    this.spectralGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.spectralPos, 3)
    );
    this.spectralGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(this.spectralCol, 3)
    );
    const spectralMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
    });
    this.disposableGeos.push(this.spectralGeo);
    this.disposableMats.push(spectralMat);
    this.specimenGroup.add(new THREE.LineSegments(this.spectralGeo, spectralMat));

    // 2. MFCC timbral contour web (3 closed polar curves)
    const mfccSpecs = [
      { color: 0xeaeae6, opacity: 0.85 },
      { color: 0x6c8ea4, opacity: 0.72 },
      { color: 0xeaeae6, opacity: 0.52 },
    ];
    for (const spec of mfccSpecs) {
      const pos = new Float32Array(DNA_SLICE_COUNT * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.LineBasicMaterial({
        color: spec.color,
        transparent: true,
        opacity: spec.opacity,
      });
      this.mfccPositions.push(pos);
      this.mfccGeos.push(geo);
      this.disposableGeos.push(geo);
      this.disposableMats.push(mat);
      this.specimenGroup.add(new THREE.LineLoop(geo, mat));
    }

    // 3. Transient & centroid needle array
    this.needlePos = new Float32Array(DNA_SLICE_COUNT * 2 * 3);
    this.needleCol = new Float32Array(DNA_SLICE_COUNT * 2 * 3);
    this.needleGeo = new THREE.BufferGeometry();
    this.needleGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.needlePos, 3)
    );
    this.needleGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(this.needleCol, 3)
    );
    const needleMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
    });
    this.disposableGeos.push(this.needleGeo);
    this.disposableMats.push(needleMat);
    this.specimenGroup.add(new THREE.LineSegments(this.needleGeo, needleMat));
  }

  private buildPlayhead(): void {
    this.playheadPos = new Float32Array([0, 0.04, -0.25, 0, 0.04, -2.75]);
    this.playheadGeo = new THREE.BufferGeometry();
    this.playheadGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.playheadPos, 3)
    );
    this.playheadMat = new THREE.LineBasicMaterial({
      color: 0xe5a93c,
      transparent: true,
      opacity: 0.0,
    });
    this.disposableGeos.push(this.playheadGeo);
    this.disposableMats.push(this.playheadMat);
    this.specimenGroup.add(new THREE.LineSegments(this.playheadGeo, this.playheadMat));
  }

  public setSpecimen(specimen: SoundDNASpecimen): void {
    this.currentSpecimen = specimen;
    this.dnaTelemetry.id = specimen.id;
    this.dnaTelemetry.durationSec = specimen.durationSec;
    this.dnaTelemetry.harmonicRatio = specimen.harmonicRatio;

    const mfccCfg = [
      { baseR: 0.58, amp: 0.16, idxA: 0, idxB: 1, yLift: 0.05 },
      { baseR: 0.88, amp: 0.2, idxA: 2, idxB: 3, yLift: 0.03 },
      { baseR: 1.92, amp: 0.22, idxA: 4, idxB: 5, yLift: 0.02 },
    ];

    for (let i = 0; i < DNA_SLICE_COUNT; i++) {
      const s = specimen.slices[i];
      const a = (i / DNA_SLICE_COUNT) * Math.PI * 2 - Math.PI * 0.5;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);

      // 1. Spectral filaments
      const rIn = 1.25 - (s.subBass * 0.25 + s.bass * 0.22);
      const rOut = 1.25 + (s.mid * 0.36 + s.treble * 0.4 + s.rms * 0.22);
      const yOff = s.rms * 0.12;
      const spIdx = i * 6;
      this.spectralPos[spIdx] = cosA * rIn;
      this.spectralPos[spIdx + 1] = 0;
      this.spectralPos[spIdx + 2] = sinA * rIn;
      this.spectralPos[spIdx + 3] = cosA * rOut;
      this.spectralPos[spIdx + 4] = yOff;
      this.spectralPos[spIdx + 5] = sinA * rOut;

      const lum = 0.32 + s.rms * 0.62;
      this.spectralCol[spIdx] = 0.918 * lum;
      this.spectralCol[spIdx + 1] = 0.918 * lum;
      this.spectralCol[spIdx + 2] = 0.902 * lum;
      this.spectralCol[spIdx + 3] = 0.918 * lum;
      this.spectralCol[spIdx + 4] = 0.918 * lum;
      this.spectralCol[spIdx + 5] = 0.902 * lum;

      // 2. MFCC contours
      for (let m = 0; m < 3; m++) {
        const cfg = mfccCfg[m];
        const mod = s.mfcc[cfg.idxA] * 0.65 + s.mfcc[cfg.idxB] * 0.35;
        const r = cfg.baseR + mod * cfg.amp;
        const mIdx = i * 3;
        this.mfccPositions[m][mIdx] = cosA * r;
        this.mfccPositions[m][mIdx + 1] = cfg.yLift + s.rms * 0.04;
        this.mfccPositions[m][mIdx + 2] = sinA * r;
      }

      // 3. Transient & centroid needles
      const rN0 = 2.08;
      const rN1 = 2.12 + s.spectralCentroid * 0.4 + s.transientSpike * 0.24;
      this.needlePos[spIdx] = cosA * rN0;
      this.needlePos[spIdx + 1] = 0.01;
      this.needlePos[spIdx + 2] = sinA * rN0;
      this.needlePos[spIdx + 3] = cosA * rN1;
      this.needlePos[spIdx + 4] = 0.01 + s.transientSpike * 0.08;
      this.needlePos[spIdx + 5] = sinA * rN1;

      const isTrans = s.transientSpike > 0.38;
      const nr = isTrans ? 0.898 : 0.54;
      const ng = isTrans ? 0.663 : 0.54;
      const nb = isTrans ? 0.235 : 0.52;
      this.needleCol[spIdx] = nr;
      this.needleCol[spIdx + 1] = ng;
      this.needleCol[spIdx + 2] = nb;
      this.needleCol[spIdx + 3] = nr;
      this.needleCol[spIdx + 4] = ng;
      this.needleCol[spIdx + 5] = nb;
    }

    (this.spectralGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.spectralGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    for (const geo of this.mfccGeos) {
      (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
    (this.needleGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.needleGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  public setPlaybackProgress(progress: number, isPlaying: boolean): void {
    this.playbackProgress = Math.max(0, Math.min(1, progress));
    this.playheadMat.opacity = isPlaying ? 0.92 : 0.0;
  }

  public resetView(): void {
    if (this.cameraRef) {
      this.cameraRef.position.set(0, 6.2, 2.35);
    }
    if (this.controlsRef) {
      this.controlsRef.target.set(0, 0, 0);
      this.controlsRef.update();
    }
  }

  public async exportPNG(): Promise<void> {
    if (!this.currentSpecimen) return;
    await exportSpecimenPNG(this.currentSpecimen);
  }

  public exportSVG(): void {
    if (!this.currentSpecimen) return;
    exportSpecimenSVG(this.currentSpecimen);
  }

  public getDNATelemetry(): Readonly<SoundDNATelemetry> {
    return this.dnaTelemetry;
  }

  public mount(
    scene: THREE.Group,
    camera: THREE.PerspectiveCamera,
    _renderer?: THREE.WebGLRenderer,
    controls?: OrbitControls
  ): void {
    this.cameraRef = camera;
    this.controlsRef = controls ?? null;
    this.resetView();
    scene.add(this.root);
  }

  public update(_telemetry: Readonly<AudioTelemetry>, _dt: number, _elapsed: number): void {
    if (this.playheadMat.opacity > 0.01) {
      const a = this.playbackProgress * Math.PI * 2 - Math.PI * 0.5;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      this.playheadPos[0] = cosA * 0.25;
      this.playheadPos[2] = sinA * 0.25;
      this.playheadPos[3] = cosA * 2.75;
      this.playheadPos[5] = sinA * 2.75;
      (this.playheadGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  public unmount(scene: THREE.Group): void {
    scene.remove(this.root);
  }

  public dispose(): void {
    for (const g of this.disposableGeos) g.dispose();
    for (const m of this.disposableMats) m.dispose();
    for (const t of this.disposableTexs) t.dispose();
  }
}
