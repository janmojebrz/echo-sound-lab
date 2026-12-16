import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { AudioTelemetry } from '../audio/AudioTypes';

export interface ExperienceMetadata {
  readonly id: string;
  readonly index: string;
  readonly title: string;
  readonly epistemicLabel: string;
}

export interface BaseExperience {
  readonly metadata: ExperienceMetadata;
  mount(
    scene: THREE.Group,
    camera: THREE.PerspectiveCamera,
    renderer?: THREE.WebGLRenderer,
    controls?: OrbitControls
  ): void;
  update(telemetry: Readonly<AudioTelemetry>, dt: number, elapsed: number): void;
  unmount(scene: THREE.Group): void;
  dispose(): void;
}
