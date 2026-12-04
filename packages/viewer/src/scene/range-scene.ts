import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { WorldDefinition } from '@sniper-bench/sim';
import type { ReconstructedState } from '../reconstructor.js';
import { canvasTexture, createSoldierMesh, createTargetMesh, mat } from './models.js';
import { PENDULUM_LENGTH_M } from '@sniper-bench/sim';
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
  private stage7Props = new THREE.Group();
  private pinataRope: THREE.Line | null = null;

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
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcfdceb);
    this.scene.fog = new THREE.Fog(0xd8e2e8, 600, 3600);

    this.camera = new THREE.PerspectiveCamera(
      55,
      (container.clientWidth || 640) / Math.max(1, container.clientHeight || 420),
      0.1,
      4000,
    );
    this.camera.position.set(10, 9, 14);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.target.set(0, 1.5, -60);

    // Licht: Himmel/Boden-Ambient + tiefstehende Nachmittagssonne mit Schatten im Nahbereich
    const hemi = new THREE.HemisphereLight(0xe6f0ff, 0x4a5a32, 1.5);
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.8);
    sun.position.set(-45, 70, 35);
    sun.target.position.set(0, 0, -15);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -35;
    sun.shadow.camera.right = 35;
    sun.shadow.camera.top = 35;
    sun.shadow.camera.bottom = -35;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 200;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    this.scene.add(hemi, sun, sun.target);

    this.buildStaticRange();
    this.soldier = createSoldierMesh();
    this.scene.add(this.soldier.group);
    this.scene.add(this.paperHolesGroup);

    // Tracer & projectile
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.tracerLine = new THREE.Line(
      lineGeo,
      new THREE.LineBasicMaterial({ color: 0xffb703, transparent: true, opacity: 0.85 }),
    );
    this.tracerLine.visible = false;
    this.scene.add(this.tracerLine);

    this.bulletMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xfff3b0 }),
    );
    this.bulletMesh.visible = false;
    this.scene.add(this.bulletMesh);
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.controls.enabled = mode === 'overview';
    this.camera.fov = 55;
    this.camera.updateProjectionMatrix();
    this.soldier.group.visible = mode !== 'scope';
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

      if (t.kind === 'toaster' && entry.group.visible) {
        const wL = entry.group.getObjectByName('wingL');
        const wR = entry.group.getObjectByName('wingR');
        const flap = Math.sin(clockSeconds * 16) * 0.55;
        if (wL) wL.rotation.z = -0.15 - flap;
        if (wR) wR.rotation.z = 0.15 + flap;
        const flame = entry.group.getObjectByName('flame');
        if (flame) flame.scale.set(1, 0.75 + 0.35 * Math.abs(Math.sin(clockSeconds * 23)), 1);
      } else if (t.kind === 'toast' && entry.group.visible) {
        entry.group.rotation.y = clockSeconds * 2.2;
        entry.group.rotation.z = Math.sin(clockSeconds * 1.7) * 0.3;
      } else if (t.kind === 'pinata') {
        this.updatePinataRope(t.basePosition, t.position, entry.group, entry.group.visible);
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
        new THREE.CircleGeometry(0.012, 12),
        new THREE.MeshBasicMaterial({ color: 0x111111 }),
      );
      const paper = this.world.targets.find((x) => x.kind === 'paper');
      const c = paper?.basePosition ?? { x: 0, y: 0.6, z: 100 };
      dot.position.set(c.x + hole.dxCm / 100, c.y + hole.dyCm / 100, -c.z + 0.02);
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
    this.buildSky();

    // Wiese mit leichtem Rauschen
    const grassTex = canvasTexture('grass', 256, 256, (ctx) => {
      ctx.fillStyle = '#5d7d36';
      ctx.fillRect(0, 0, 256, 256);
      let seed = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 2600; i++) {
        const shade = 60 + Math.floor(rnd() * 50);
        ctx.fillStyle = `rgba(${shade}, ${shade + 50 + Math.floor(rnd() * 30)}, ${30 + Math.floor(rnd() * 20)}, 0.55)`;
        ctx.fillRect(rnd() * 256, rnd() * 256, 2, 2 + rnd() * 4);
      }
    }).clone();
    grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
    grassTex.repeat.set(160, 300);
    grassTex.needsUpdate = true;
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(1200, 3000),
      new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.01, -1100);
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Gemähte Schießbahn mit Streifen alle 25 m
    const laneTex = canvasTexture('lane', 64, 256, (ctx) => {
      ctx.fillStyle = '#6f9a3f';
      ctx.fillRect(0, 0, 64, 256);
      ctx.fillStyle = '#7fae49';
      ctx.fillRect(0, 0, 64, 128);
    }).clone();
    laneTex.wrapS = laneTex.wrapT = THREE.RepeatWrapping;
    laneTex.repeat.set(1, 1450 / 50);
    laneTex.needsUpdate = true;
    const lane = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 1450),
      new THREE.MeshStandardMaterial({ map: laneTex, roughness: 0.95 }),
    );
    lane.rotation.x = -Math.PI / 2;
    lane.position.set(0, 0.005, -725);
    lane.receiveShadow = true;
    this.scene.add(lane);

    // Schützenplattform, Matte und Spektiv-Tisch
    const deck = new THREE.Mesh(new THREE.BoxGeometry(12, 0.08, 4), mat(0x9c7a4f, { roughness: 0.9 }));
    deck.position.set(0, 0.02, 1.6);
    deck.receiveShadow = true;
    this.scene.add(deck);
    const matMesh = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.03, 2.2), mat(0x3f4a2a, { roughness: 1 }));
    matMesh.position.set(0, 0.03, 0.55);
    matMesh.receiveShadow = true;
    this.scene.add(matMesh);
    const table = new THREE.Group();
    const tableMat = mat(0x6b4f2a, { roughness: 0.8 });
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 0.6), tableMat);
    top.position.y = 0.9;
    table.add(top);
    for (const [lx, lz] of [
      [-0.55, -0.25],
      [0.55, -0.25],
      [-0.55, 0.25],
      [0.55, 0.25],
    ] as const) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.9, 0.05), tableMat);
      leg.position.set(lx, 0.45, lz);
      table.add(leg);
    }
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.5, 14), mat(0x2d3748, { metalness: 0.5, roughness: 0.4 }));
    scope.rotation.x = Math.PI / 2 - 0.1;
    scope.position.set(0, 1.05, 0);
    table.add(scope);
    table.position.set(3.2, 0, 1.2);
    table.traverse((o) => {
      o.castShadow = true;
    });
    this.scene.add(table);

    // Entfernungstafeln
    for (const d of [100, 200, 300, 400, 500, 600, 700, 800, 1000, 1200]) {
      const tex = canvasTexture(`dist:${d}`, 128, 64, (ctx) => {
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(0, 0, 128, 64);
        ctx.fillStyle = '#111827';
        ctx.font = 'bold 40px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(d), 64, 34);
      });
      const board = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), new THREE.MeshBasicMaterial({ map: tex }));
      board.position.set(-19.5, 2.2, -d);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.2, 0.15), mat(0x6b4f2a));
      post.position.set(-19.5, 1.1, -d - 0.05);
      this.scene.add(board, post);
    }

    // Baumreihen links und rechts (instanziert)
    this.buildTreeLines();

    // Kugelfang am Ende der Bahn
    const berm = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 4, 1), mat(0x6b5436, { roughness: 1, flat: true }));
    berm.scale.set(70, 14, 22);
    berm.rotation.y = Math.PI / 4;
    berm.position.set(0, 7, -1480);
    this.scene.add(berm);

    // Stage-7-Hang + Galgen für die Piñata (nur in Stage 7/8 sichtbar)
    const s7 = this.world.targets.find((t) => t.stageId === 7);
    if (s7) this.buildStage7Hill(s7.basePosition);
    this.stage7Props.visible = false;
    this.scene.add(this.stage7Props);
  }

  private buildSky(): void {
    const geo = new THREE.SphereGeometry(3200, 32, 16);
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color(0x3d6fb6) },
        horizon: { value: new THREE.Color(0xf3e3c3) },
        bottom: { value: new THREE.Color(0xd8e2e8) },
      },
      vertexShader: `varying vec3 vPos; void main() { vPos = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; varying vec3 vPos;
        void main() {
          float h = vPos.y;
          vec3 c = h > 0.0 ? mix(horizon, top, pow(min(1.0, h * 2.2), 0.7)) : mix(horizon, bottom, min(1.0, -h * 6.0));
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    const sky = new THREE.Mesh(geo, material);
    sky.renderOrder = -1;
    sky.frustumCulled = false;
    this.scene.add(sky);
  }

  private buildTreeLines(): void {
    let seed = 1337;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const count = 360;
    const foliage = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7), mat(0x2f5d2a, { roughness: 0.9, flat: true }), count);
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.22, 1, 6), mat(0x5a3d22), count);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const zDown = -30 + rnd() * 1450;
      // Bäume nur außerhalb des Schusssektors (±25° + Rand), damit sie keine Ziele verdecken
      const inner = 30 + Math.max(0, zDown) * Math.tan((25 * Math.PI) / 180);
      const x = side * (inner + rnd() * 80);
      const z = -zDown;
      const h = 7 + rnd() * 9;
      const r = 2 + rnd() * 1.6;
      m.compose(new THREE.Vector3(x, 1.5 + h / 2, z), q, new THREE.Vector3(r, h, r));
      foliage.setMatrixAt(i, m);
      color.setHSL(0.28 + rnd() * 0.06, 0.45, 0.22 + rnd() * 0.1);
      foliage.setColorAt(i, color);
      m.compose(new THREE.Vector3(x, 1.0, z), q, new THREE.Vector3(1, 2.0, 1));
      trunk.setMatrixAt(i, m);
    }
    this.scene.add(foliage, trunk);
  }

  private buildStage7Hill(base: { x: number; y: number; z: number }): void {
    const zT = base.z;
    const yT = base.y;
    const z0 = zT * 0.25;
    const groundAtTarget = yT - 3;
    const zPeak = zT + 160;
    const zEnd = zT + 620;
    const halfW = 900;
    const geo = new THREE.PlaneGeometry(halfW * 2, zEnd - z0, 120, 160);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors: number[] = [];
    const c = new THREE.Color();
    const smooth = (v: number) => {
      const s = Math.max(0, Math.min(1, v));
      return s * s * (3 - 2 * s);
    };
    const peakH = groundAtTarget + (zPeak - zT) * 0.3;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + base.x;
      const dx = Math.abs(x - base.x);
      // Ebene ist um die Mitte zentriert; zz = Sim-Entfernung entlang der Bahn
      const zz = (z0 + zEnd) / 2 - pos.getZ(i);
      // Längsprofil: sanfter Anstieg bis zum Ziel, Kuppe dahinter, Abfall zum Rand
      let h: number;
      if (zz <= zT) h = smooth((zz - z0) / (zT - z0)) ** 0.85 * groundAtTarget;
      else if (zz <= zPeak) h = groundAtTarget + (peakH - groundAtTarget) * smooth((zz - zT) / (zPeak - zT));
      else h = peakH * (1 - smooth((zz - zPeak) / (zEnd - zPeak)));
      // Querprofil: breite Kuppe, die zu den Seiten hin ausläuft (keine Talwände)
      h *= 1 - smooth((dx - 120) / (halfW - 140));
      // Leichte Bodenwellen (in Zielnähe gedämpft, damit die Schusslinie frei bleibt)
      const damp = Math.min(1, Math.abs(zz - zT) / 120) * Math.min(1, h / 8);
      h += (Math.sin(x * 0.021) * Math.cos(zz * 0.017) * 3 + Math.sin(zz * 0.009 + x * 0.013) * 2.2) * damp;
      h = Math.max(0, h);
      pos.setX(i, x);
      pos.setY(i, h);
      pos.setZ(i, -zz);
      const t = Math.min(1, h / Math.max(1, yT));
      const rock = Math.max(0, Math.min(1, (h - yT * 1.05) / 80));
      c.setRGB(0.33 + 0.12 * t + 0.25 * rock, 0.45 + 0.02 * t + 0.12 * rock, 0.2 + 0.06 * t + 0.3 * rock, THREE.SRGBColorSpace);
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const hill = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
    hill.receiveShadow = true;
    this.stage7Props.add(hill);

    // Galgen: zwei Pfosten, Querbalken auf Drehpunkthöhe des Pendels
    const p = worldToThree(base);
    const pivotY = yT + PENDULUM_LENGTH_M;
    const wood = mat(0x7a5532, { roughness: 0.85 });
    for (const dx of [-3.2, 3.2]) {
      const postH = pivotY + 0.4 - groundAtTarget;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, postH, 0.3), wood);
      post.position.set(p.x + dx, groundAtTarget + postH / 2, p.z);
      this.stage7Props.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(7, 0.3, 0.3), wood);
    beam.position.set(p.x, pivotY + 0.2, p.z);
    this.stage7Props.add(beam);
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(5.5, 0.9),
      new THREE.MeshBasicMaterial({
        map: canvasTexture('fiesta', 512, 84, (ctx) => {
          const cols = ['#ff4fa3', '#ffd43b', '#22d3ee', '#84cc16', '#a855f7', '#ff7849'];
          for (let i = 0; i < 12; i++) {
            ctx.fillStyle = cols[i % cols.length]!;
            ctx.beginPath();
            ctx.moveTo(i * 43, 0);
            ctx.lineTo(i * 43 + 43, 0);
            ctx.lineTo(i * 43 + 21, 84);
            ctx.fill();
          }
        }),
        transparent: true,
        side: THREE.DoubleSide,
      }),
    );
    banner.position.set(p.x, pivotY - 0.35, p.z + 0.2);
    this.stage7Props.add(banner);

    const ropeGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.pinataRope = new THREE.Line(ropeGeo, new THREE.LineBasicMaterial({ color: 0xf5f0e1 }));
    this.stage7Props.add(this.pinataRope);
  }

  private updatePinataRope(
    base: { x: number; y: number; z: number },
    current: { x: number; y: number; z: number },
    group: THREE.Group,
    visible: boolean,
  ): void {
    if (!this.pinataRope) return;
    const pivot = worldToThree({ x: base.x, y: base.y + PENDULUM_LENGTH_M, z: base.z });
    const bob = worldToThree({ x: current.x, y: current.y + 0.2, z: current.z });
    const pos = this.pinataRope.geometry.attributes.position as THREE.BufferAttribute;
    pos.setXYZ(0, pivot.x, pivot.y, pivot.z);
    pos.setXYZ(1, bob.x, bob.y, bob.z);
    pos.needsUpdate = true;
    this.pinataRope.visible = visible;
    group.rotation.z = Math.asin(Math.max(-1, Math.min(1, (current.x - base.x) / PENDULUM_LENGTH_M)));
  }

  private syncStageProps(state: ReconstructedState): void {
    this.stage7Props.visible = state.currentStageId === 7 || state.currentStageId === 8;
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
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), this.plankMaterial());
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const cx = (w.min.x + w.max.x) / 2;
      const cy = (w.min.y + w.max.y) / 2;
      const cz = (w.min.z + w.max.z) / 2;
      mesh.position.copy(worldToThree({ x: cx, y: cy, z: cz }));
      this.scene.add(mesh);
      this.wallMeshes.push(mesh);
    }
  }

  private plankMaterial(): THREE.MeshStandardMaterial {
    const tex = canvasTexture('planks', 256, 256, (ctx) => {
      for (let i = 0; i < 8; i++) {
        const shade = 150 + ((i * 37) % 40);
        ctx.fillStyle = `rgb(${shade}, ${Math.round(shade * 0.72)}, ${Math.round(shade * 0.45)})`;
        ctx.fillRect(0, i * 32, 256, 32);
        ctx.fillStyle = 'rgba(60,35,15,0.6)';
        ctx.fillRect(0, i * 32 + 30, 256, 2);
        ctx.fillRect(((i * 97) % 200) + 20, i * 32 + 12, 5, 5);
      }
    });
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, transparent: true, opacity: 0.88 });
  }

  private syncWindFlags(state: ReconstructedState, clockSeconds: number): void {
    while (this.windFlagMeshes.length < state.windSegments.length) {
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 4.2, 8), mat(0xe5e7eb, { metalness: 0.4 }));
      pole.position.y = 2.1;
      const sockTex = canvasTexture('windsock', 128, 32, (ctx) => {
        for (let i = 0; i < 5; i++) {
          ctx.fillStyle = i % 2 === 0 ? '#f97316' : '#f8fafc';
          ctx.fillRect(i * 26, 0, 26, 32);
        }
      });
      const sockGeo = new THREE.CylinderGeometry(0.28, 0.12, 1.4, 14, 1, true);
      sockGeo.rotateZ(Math.PI / 2);
      sockGeo.translate(0.7, 0, 0);
      const cloth = new THREE.Mesh(
        sockGeo,
        new THREE.MeshStandardMaterial({ map: sockTex, side: THREE.DoubleSide, roughness: 0.8 }),
      );
      cloth.position.set(0, 4.0, 0);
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
        // Windsack zeigt in Windrichtung und hängt bei schwachem Wind durch
        const dir = seg.wxMps >= 0 ? 0 : Math.PI;
        const mag = Math.min(1, Math.abs(seg.wxMps) / 5);
        cloth.rotation.y = dir + Math.sin(clockSeconds * (3 + mag * 6)) * 0.08;
        cloth.rotation.z = -(1 - mag) * 1.1;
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
      // Zielfernrohr: Häuserkampf mit wenig, Weitschuss mit starker Vergrößerung
      const fov = state.currentStageId === 5 ? 32 : state.currentStageId === 1 ? 6 : state.currentStageId === 3 ? 1.4 : 2.4;
      if (this.camera.fov !== fov) {
        this.camera.fov = fov;
        this.camera.updateProjectionMatrix();
      }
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
