import * as THREE from 'three';
import type { Vec3 } from '@sniper-bench/sim';

/**
 * Sim coordinates: +x right, +y up, +z downrange.
 * Three.js right-handed world: +x right, +y up, -z downrange.
 */
export function worldToThree(p: Vec3): THREE.Vector3 {
  return new THREE.Vector3(p.x, p.y, -p.z);
}
