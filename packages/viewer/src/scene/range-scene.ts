import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { WorldDefinition } from '@sniper-bench/sim';
import type { ReconstructedState } from '../reconstructor.js';
import { createSoldierMesh, createTargetMesh } from './models.js';
import { worldToThree } from './world-coords.js';

export type CameraMode = 'overview' | 'shoulder' | 'scope' | 'bullet_cam';

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
}

export class RangeScene3D {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private cameraMode: CameraMode = 'overview';

  private soldier: ReturnType<typeof createSoldierMesh>;
  private targetMeshes = new Map<string, { group: THREE.Group; kind: string }>();
  private paperHolesGroup = new THREE.Group();
  private wallMeshes: THREE.Mesh[] = [];
  private windFlagMeshes: THREE.Group[] = [];

  private tracerLine: THREE.Line;
  private bulletMesh: THREE.Mesh;
  private activeBurstsRendered = new Set<number>();
  private burstParticles: Array<{ group: THREE.Group; particles: Particle[]; bornAt: number }> = [];

  private lastStageId = -1;
  private disposed = false;

  constructor(
    private readonly container: HTMLElement,
    private readonly world: WorldDefinition,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth || 640, container.clientHeight || 420);
    this.renderer.shadowMap.enabled = false;
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1322);
    this.scene.fog = new THREE.FogExp2(0x0b1322, 0.00055);

    this.camera = new THREE.PerspectiveCamera(
      55,
      (container.clientWidth || 640) / Math.max(1, container.clientHeight || 420),
      0.1,
      2500,
    );
    this.camera.position.set(10, 9, 14);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.target.set(0, 1.5, -60);

    // Lighting
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.9);
    const sun = new THREE.DirectionalLight(0xfffbeb, 1.2);
    sun.position.set(40, 80, 30);
    this.scene.add(hemi, sun);

    this.buildStaticRange();
    this.soldier = createSoldierMesh();
    this.scene.add(this.soldier.group);
    this.scene.add(this.paperHolesGroup);

    // Tracer & projectile
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.tracerLine = new THREE.Line(
      lineGeo,
      new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.9 }),
    );
    this.tracerLine.visible = false;
    this.scene.add(this.tracerLine);

    this.bulletMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
    );
    this.bulletMesh.visible = false;
    this.scene.add(this.bulletMesh);
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.controls.enabled = mode === 'overview';
    this.camera.fov = mode === 'scope' ? 14 : 55;
    this.camera.updateProjectionMatrix();
    if (mode === 'overview') {
      this.camera.position.set(8, 7, 12);
      this.controls.target.set(0, 1.2, -50);
    }
  }

  getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  resize(): void {
    if (this.disposed) return;
    const w = this.container.clientWidth || 640;
    const h = this.container.clientHeight || 420;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  renderState(state: ReconstructedState, clockSeconds: number): void {
    if (this.disposed) return;

    // Update Soldier
    const sPos = worldToThree(state.soldier.position);
    this.soldier.group.position.copy(sPos);
    this.soldier.updatePose(state.soldier.posture, state.soldier.facingDeg, !state.activeWeapon.holstered);

    // Rebuild stage walls/targets if stage changed
    if (state.currentStageId !== this.lastStageId) {
      this.lastStageId = state.currentStageId;
      this.syncStageProps(state);
      if (this.cameraMode === 'overview') {
        if (state.currentStageId === 5) {
          this.camera.position.set(9, 12, 6);
          this.controls.target.set(0, 1, -14);
        } else if (state.currentStageId === 7) {
          this.camera.position.set(6, 5, 12);
          this.controls.target.set(0, 35, -160);
        } else {
          this.camera.position.set(8, 7, 12);
          this.controls.target.set(0, 1.2, -60);
        }
      }
    }

    // Update target positions & visibility
    const seenIds = new Set<string>();
    for (const t of state.targets) {
      seenIds.add(t.id);
      let entry = this.targetMeshes.get(t.id);
      if (!entry) {
        const mesh = createTargetMesh(t);
        this.scene.add(mesh);
        entry = { group: mesh, kind: t.kind };
        this.targetMeshes.set(t.id, entry);
      }
      entry.group.position.copy(worldToThree(t.position));
      entry.group.visible = t.active && !t.destroyed;

      // Animate flying toaster wings
      if (t.kind === 'toaster' && entry.group.visible) {
        const wL = entry.group.getObjectByName('wingL');
        const wR = entry.group.getObjectByName('wingR');
        const flap = Math.sin(clockSeconds * 16) * 0.45;
        if (wL) wL.rotation.z = 0.2 + flap;
        if (wR) wR.rotation.z = -0.2 - flap;
      }
    }
    for (const [id, entry] of this.targetMeshes) {
      if (!seenIds.has(id)) {
        entry.group.visible = false;
      }
    }

    // Paper bullet holes in Stage 1
    this.paperHolesGroup.visible = state.currentStageId === 1;
    while (this.paperHolesGroup.children.length < state.paperHoles.length) {
      const idx = this.paperHolesGroup.children.length;
      const hole = state.paperHoles[idx]!;
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(0.016, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xef4444 }),
      );
      dot.position.set(hole.dxCm / 100, 0.6 + hole.dyCm / 100, -100 + 0.03);
      this.paperHolesGroup.add(dot);
    }
    if (state.paperHoles.length === 0 && this.paperHolesGroup.children.length > 0) {
      this.paperHolesGroup.clear();
    }

    // Wind flags
    this.syncWindFlags(state, clockSeconds);

    // Active projectile tracer
    const proj = state.activeProjectiles[0];
    if (proj) {
      this.bulletMesh.visible = true;
      this.bulletMesh.position.copy(worldToThree(proj.position));
      const pts = proj.trajectory.map((pt) => worldToThree(pt));
      this.tracerLine.geometry.dispose();
      this.tracerLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      this.tracerLine.visible = true;
    } else {
      this.bulletMesh.visible = false;
      this.tracerLine.visible = false;
    }

    // Bursts (Melons, Confetti, Ceramic, Sparks)
    for (const b of state.activeBursts) {
      if (!this.activeBurstsRendered.has(b.seq)) {
        this.activeBurstsRendered.add(b.seq);
        this.spawnBurst(b.position, b.kind, clockSeconds);
      }
    }
    this.updateBursts(clockSeconds);

    // Camera modes
    this.updateCamera(state);

    if (this.cameraMode === 'overview') {
      this.controls.update();
    }
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.disposed = true;
    this.controls.dispose();
    this.renderer.dispose();
  }

  private buildStaticRange(): void {
    // Ground plane extending past 1300m
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 1600),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.95 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -700);
    this.scene.add(ground);

    // Firing lane strip
    const lane = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 1400),
      new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.92 }),
    );
    lane.rotation.x = -Math.PI / 2;
    lane.position.set(0, 0.01, -680);
    this.scene.add(lane);

    // Distance marker posts
    for (const d of [100, 200, 400, 600, 800, 1000, 1200]) {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.25, 1.4, 0.25),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b }),
      );
      post.position.set(-19, 0.7, -d);
      this.scene.add(post);
    }

    // Stage 7 hillside & gantry
    const s7 = this.world.targets.find((t) => t.stageId === 7);
    if (s7) {
      const p = worldToThree(s7.basePosition);
      const hill = new THREE.Mesh(
        new THREE.ConeGeometry(Math.max(180, s7.basePosition.y * 0.8), Math.max(10, s7.basePosition.y - 2), 12),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.95 }),
      );
      hill.position.set(p.x, (s7.basePosition.y - 2) / 2, p.z - 8);
      this.scene.add(hill);

      const gantryTop = new THREE.Mesh(
        new THREE.BoxGeometry(6, 0.35, 0.35),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8 }),
      );
      gantryTop.position.set(p.x, p.y + 4.5, p.z);
      this.scene.add(gantryTop);
    }
  }

  private syncStageProps(state: ReconstructedState): void {
    for (const m of this.wallMeshes) {
      this.scene.remove(m);
      m.geometry.dispose();
    }
    this.wallMeshes = [];

    for (const w of this.world.walls) {
      if (w.stageId !== state.currentStageId) continue;
      const sx = w.max.x - w.min.x;
      const sy = w.max.y - w.min.y;
      const sz = w.max.z - w.min.z;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(sx, sy, sz),
        new THREE.MeshStandardMaterial({ color: 0x475569, transparent: true, opacity: 0.65 }),
      );
      const cx = (w.min.x + w.max.x) / 2;
      const cy = (w.min.y + w.max.y) / 2;
      const cz = (w.min.z + w.max.z) / 2;
      mesh.position.copy(worldToThree({ x: cx, y: cy, z: cz }));
      this.scene.add(mesh);
      this.wallMeshes.push(mesh);
    }
  }

  private syncWindFlags(state: ReconstructedState, clockSeconds: number): void {
    while (this.windFlagMeshes.length < state.windSegments.length) {
      const g = new THREE.Group();
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6),
        new THREE.MeshStandardMaterial({ color: 0xcbd5e1 }),
      );
      pole.position.y = 1.6;
      const cloth = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.45, 0.04),
        new THREE.MeshStandardMaterial({ color: 0xef4444 }),
      );
      cloth.position.set(0.55, 2.9, 0);
      cloth.name = 'cloth';
      g.add(pole, cloth);
      this.scene.add(g);
      this.windFlagMeshes.push(g);
    }

    for (let i = 0; i < this.windFlagMeshes.length; i++) {
      const fg = this.windFlagMeshes[i]!;
      const seg = state.windSegments[i];
      fg.visible = Boolean(seg);
      if (!seg) continue;
      const zMid = Math.min(1100, (seg.zStartM + seg.zEndM) / 2);
      fg.position.set(-16, 0, -zMid);
      const cloth = fg.getObjectByName('cloth');
      if (cloth) {
        const dir = seg.wxMps >= 0 ? 1 : -1;
        const mag = Math.min(1, Math.abs(seg.wxMps) / 5);
        cloth.position.x = dir * 0.55;
        cloth.rotation.y = Math.sin(clockSeconds * (4 + mag * 8)) * 0.15;
        cloth.rotation.z = -dir * (1 - mag) * 0.45;
      }
    }
  }

  private spawnBurst(pos: { x: number; y: number; z: number }, kind: string, now: number): void {
    const group = new THREE.Group();
    const origin = worldToThree(pos);
    group.position.copy(origin);
    const particles: Particle[] = [];
    const count = kind === 'confetti' ? 60 : 22;
    const palette =
      kind === 'watermelon'
        ? [0xef4444, 0x16a34a, 0x111827]
        : kind === 'confetti'
          ? [0xfacc15, 0xec4899, 0x06b6d4, 0x22c55e, 0xa855f7]
          : kind === 'spark'
            ? [0xfef08a, 0xf97316]
            : kind === 'friendly'
              ? [0xef4444, 0x3b82f6]
              : [0xd1d5db, 0x9ca3af];

    for (let i = 0; i < count; i++) {
      const geo = kind === 'confetti' ? new THREE.BoxGeometry(0.22, 0.22, 0.04) : new THREE.SphereGeometry(0.08, 6, 6);
      const mat = new THREE.MeshBasicMaterial({ color: palette[i % palette.length]! });
      const mesh = new THREE.Mesh(geo, mat);
      const theta = (i / count) * Math.PI * 2;
      const speed = kind === 'confetti' ? 4 + (i % 5) * 1.4 : 2 + (i % 4) * 0.9;
      const vel = new THREE.Vector3(Math.cos(theta) * speed, 2 + (i % 6) * 0.9, Math.sin(theta) * speed);
      group.add(mesh);
      particles.push({ mesh, vel });
    }
    this.scene.add(group);
    this.burstParticles.push({ group, particles, bornAt: now });
  }

  private updateBursts(now: number): void {
    for (let i = this.burstParticles.length - 1; i >= 0; i--) {
      const b = this.burstParticles[i]!;
      const age = now - b.bornAt;
      if (age > 2.2) {
        this.scene.remove(b.group);
        for (const p of b.particles) {
          p.mesh.geometry.dispose();
          (p.mesh.material as THREE.Material).dispose();
        }
        this.burstParticles.splice(i, 1);
        continue;
      }
      for (const p of b.particles) {
        p.mesh.position.set(p.vel.x * age, p.vel.y * age - 4.9 * age * age, p.vel.z * age);
        p.mesh.rotation.x += 0.1;
        p.mesh.rotation.y += 0.12;
      }
    }
  }

  private updateCamera(state: ReconstructedState): void {
    const sPos = worldToThree(state.soldier.position);
    const eyeY = state.soldier.posture === 'prone' ? 0.45 : state.soldier.posture === 'kneeling' ? 1.15 : 1.7;

    if (this.cameraMode === 'bullet_cam' && state.bulletCamFocus) {
      this.camera.position.copy(worldToThree(state.bulletCamFocus.position));
      this.camera.lookAt(worldToThree(state.bulletCamFocus.lookAt));
      return;
    }

    if (this.cameraMode === 'shoulder' || (this.cameraMode === 'bullet_cam' && !state.bulletCamFocus)) {
      const az = ((state.activeWeapon.aimTarget?.azimuthDeg ?? state.soldier.facingDeg) * Math.PI) / 180;
      this.camera.position.set(sPos.x - Math.sin(az) * 2.6 + 0.5, eyeY + 0.85, sPos.z + Math.cos(az) * 2.6);
      this.camera.lookAt(sPos.x + Math.sin(az) * 40, eyeY, sPos.z - Math.cos(az) * 40);
      return;
    }

    if (this.cameraMode === 'scope') {
      const az = ((state.activeWeapon.aimTarget?.azimuthDeg ?? state.soldier.facingDeg) * Math.PI) / 180;
      const el = ((state.activeWeapon.aimTarget?.elevationDeg ?? 0) * Math.PI) / 180;
      this.camera.position.set(sPos.x, eyeY, sPos.z - 0.3);
      const d = 100;
      this.camera.lookAt(
        sPos.x + Math.sin(az) * Math.cos(el) * d,
        eyeY + Math.sin(el) * d,
        sPos.z - Math.cos(az) * Math.cos(el) * d,
      );
    }
  }
}
