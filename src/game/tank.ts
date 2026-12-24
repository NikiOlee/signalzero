import type * as THREE from 'three';

export interface Tank {
  alive: boolean;
  team: 'A' | 'B';
  root: THREE.Object3D;
}
