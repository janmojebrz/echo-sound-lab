import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { AudioTelemetry } from '../audio/AudioTypes';
import { BaseExperience } from './BaseExperience';

export class SceneManager {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly rigGroup: THREE.Group;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;

  private activeExperience: BaseExperience | null = null;

  // Mouse parallax state (zero per-frame allocations)
  private pointerX = 0;
  private pointerY = 0;
  private smoothPointerX = 0;
  private smoothPointerY = 0;

  private readonly onResizeBound: () => void;
  private readonly onPointerMoveBound: (e: PointerEvent) => void;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.setClearColor(0x060608, 1);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060608);

    this.rigGroup = new THREE.Group();
    this.scene.add(this.rigGroup);

    this.camera = new THREE.PerspectiveCamera(
      42,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.1,
      100
    );
    this.camera.position.set(0, 1.35, 7.0);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.minDistance = 3.2;
    this.controls.maxDistance = 13.5;
    this.controls.minPolarAngle = Math.PI * 0.18;
    this.controls.maxPolarAngle = Math.PI * 0.68;
    this.controls.target.set(0, 0.05, 0);
    this.controls.update();

    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.composer.setSize(window.innerWidth, Math.max(1, window.innerHeight));

    const renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, Math.max(1, window.innerHeight)),
      0.24,
      0.35,
      0.85
    );
    const outputPass = new OutputPass();

    this.composer.addPass(renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(outputPass);

    this.onResizeBound = this.handleResize.bind(this);
    this.onPointerMoveBound = this.handlePointerMove.bind(this);

    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('pointermove', this.onPointerMoveBound, { passive: true });
  }

  public setExperience(experience: BaseExperience): void {
    if (this.activeExperience) {
      this.activeExperience.unmount(this.rigGroup);
      this.activeExperience.dispose();
    }
    this.activeExperience = experience;
    this.activeExperience.mount(this.rigGroup, this.camera, this.renderer, this.controls);
  }

  public getActiveExperience(): BaseExperience | null {
    return this.activeExperience;
  }

  public update(telemetry: Readonly<AudioTelemetry>, dt: number, elapsed: number): void {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);

    // Damped subtle mouse parallax on the rig group
    const parallaxAlpha = 1 - Math.exp(-safeDt * 5.0);
    this.smoothPointerX += (this.pointerX - this.smoothPointerX) * parallaxAlpha;
    this.smoothPointerY += (this.pointerY - this.smoothPointerY) * parallaxAlpha;
    this.rigGroup.rotation.y = this.smoothPointerX * 0.055;
    this.rigGroup.rotation.x = -this.smoothPointerY * 0.035;

    this.controls.update();

    if (this.activeExperience) {
      this.activeExperience.update(telemetry, safeDt, elapsed);
    }

    this.composer.render();
  }

  private handleResize(): void {
    const width = window.innerWidth;
    const height = Math.max(1, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio, 2);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);
  }

  private handlePointerMove(e: PointerEvent): void {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.pointerX = (e.clientX / w) * 2 - 1;
    this.pointerY = (e.clientY / h) * 2 - 1;
  }

  public dispose(): void {
    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);

    if (this.activeExperience) {
      this.activeExperience.unmount(this.rigGroup);
      this.activeExperience.dispose();
      this.activeExperience = null;
    }

    this.controls.dispose();
    this.bloomPass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
