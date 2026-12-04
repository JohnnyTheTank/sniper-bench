import * as THREE from 'three';
import type { ReconstructedTarget } from '../reconstructor.js';

export function createTargetMesh(t: ReconstructedTarget): THREE.Group {
  const g = new THREE.Group();

  if (t.kind === 'paper') {
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(t.widthM ?? 1.0, t.heightM, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.9 }),
    );
    g.add(board);

    // Concentric scoring rings on paper face (+z in Three.js faces shooter)
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x111827 });
    for (const r of [0.4, 0.25, 0.12]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.008, r, 32), ringMat);
      ring.position.z = 0.023;
      g.add(ring);
    }
    const bull = new THREE.Mesh(
      new THREE.CircleGeometry(0.04, 24),
      new THREE.MeshBasicMaterial({ color: 0xdc2626 }),
    );
    bull.position.z = 0.024;
    g.add(bull);
    return g;
  }

  if (t.kind === 'watermelon') {
    // Wooden crate underneath
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, Math.max(0.2, t.position.y - t.radiusM), 0.45),
      new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.9 }),
    );
    crate.position.y = -(t.position.y / 2 + t.radiusM / 2);
    g.add(crate);

    const melon = new THREE.Mesh(
      new THREE.SphereGeometry(t.radiusM, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.5 }),
    );
    melon.scale.set(1, 1.15, 1);
    g.add(melon);

    const stripe = new THREE.Mesh(
      new THREE.TorusGeometry(t.radiusM * 0.98, 0.015, 6, 18),
      new THREE.MeshStandardMaterial({ color: 0x86efac }),
    );
    g.add(stripe);
    return g;
  }

  if (t.kind === 'toaster') {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.28, 0.24),
      new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.75, roughness: 0.25 }),
    );
    g.add(body);
    // Wings!
    const wingMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, side: THREE.DoubleSide });
    const leftWing = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.16), wingMat);
    leftWing.position.set(-0.32, 0.08, 0);
    leftWing.rotation.z = 0.35;
    leftWing.name = 'wingL';
    const rightWing = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.16), wingMat);
    rightWing.position.set(0.32, 0.08, 0);
    rightWing.rotation.z = -0.35;
    rightWing.name = 'wingR';
    g.add(leftWing, rightWing);
    return g;
  }

  if (t.kind === 'toast') {
    const slice = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.36, 0.07),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.85 }),
    );
    const crust = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.4, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 }),
    );
    g.add(crust, slice);
    return g;
  }

  if (t.kind === 'pinata') {
    // Festive colorful striped donkey piñata
    const colors = [0xec4899, 0xfacc15, 0x06b6d4, 0x84cc16];
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.34, 0.32),
        new THREE.MeshStandardMaterial({ color: colors[i]! }),
      );
      seg.position.x = -0.24 + i * 0.16;
      g.add(seg);
    }
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.22, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xa855f7 }),
    );
    head.position.set(0.32, 0.22, 0);
    const rope = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 4.5, 6),
      new THREE.MeshStandardMaterial({ color: 0xd6d3d1 }),
    );
    rope.position.y = 2.4;
    g.add(head, rope);
    return g;
  }

  // Garden Gnome (Stage 3 & 5)
  const hatColors: Record<string, number> = {
    rot: 0xdc2626,
    blau: 0x2563eb,
    gelb: 0xeab308,
    gruen: 0x16a34a,
    weiss: 0xf3f4f6,
  };
  const hatHex = hatColors[t.hatColor ?? 'rot'] ?? 0xdc2626;
  const bodyHex = t.kind === 'gnome_hostage' ? 0x3b82f6 : t.kind === 'gnome_hostile' ? 0x991b1b : 0x047857;

  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(t.radiusM * 0.85, t.radiusM, t.heightM * 0.45, 10),
    new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.7 }),
  );
  torso.position.y = -t.heightM * 0.2;
  g.add(torso);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(t.radiusM * 0.65, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xfcd5b5 }),
  );
  head.position.y = t.heightM * 0.1;
  g.add(head);

  const beard = new THREE.Mesh(
    new THREE.ConeGeometry(t.radiusM * 0.55, t.heightM * 0.28, 8),
    new THREE.MeshStandardMaterial({ color: 0xffffff }),
  );
  beard.rotation.x = Math.PI;
  beard.position.set(0, t.heightM * 0.02, t.radiusM * 0.48);
  g.add(beard);

  const hat = new THREE.Mesh(
    new THREE.ConeGeometry(t.radiusM * 0.75, t.heightM * 0.38, 10),
    new THREE.MeshStandardMaterial({ color: hatHex, roughness: 0.5 }),
  );
  hat.position.y = t.heightM * 0.35;
  g.add(hat);

  if (t.heldItem === 'bazooka') {
    const tube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 0.55, 8),
      new THREE.MeshStandardMaterial({ color: 0x3f6212 }),
    );
    tube.rotation.x = Math.PI / 2;
    tube.position.set(t.radiusM * 0.8, 0.08, 0);
    g.add(tube);
  } else if (t.heldItem === 'befehl_schild' || t.heldItem === 'geisel_schild') {
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.25, 0.03),
      new THREE.MeshStandardMaterial({ color: t.heldItem === 'befehl_schild' ? 0xfef08a : 0xbfdbfe }),
    );
    sign.position.set(0, t.heightM * 0.58, 0.1);
    g.add(sign);
  }

  return g;
}

export function createSoldierMesh(): {
  group: THREE.Group;
  updatePose: (posture: 'standing' | 'kneeling' | 'prone', facingDeg: number, weaponDrawn: boolean) => void;
} {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.9, 0.26),
    new THREE.MeshStandardMaterial({ color: 0x365314, roughness: 0.8 }),
  );
  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.6 }),
  );
  const rifle = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.08, 1.05),
    new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.5 }),
  );
  group.add(body, helmet, rifle);

  const updatePose = (posture: 'standing' | 'kneeling' | 'prone', facingDeg: number, weaponDrawn: boolean) => {
    group.rotation.y = (-facingDeg * Math.PI) / 180;
    rifle.visible = weaponDrawn;
    if (posture === 'standing') {
      body.rotation.x = 0;
      body.position.set(0, 1.05, 0);
      helmet.position.set(0, 1.65, 0);
      rifle.position.set(0.15, 1.38, -0.55);
    } else if (posture === 'kneeling') {
      body.rotation.x = 0;
      body.position.set(0, 0.65, 0);
      helmet.position.set(0, 1.15, 0);
      rifle.position.set(0.15, 0.98, -0.55);
    } else {
      body.rotation.x = Math.PI / 2;
      body.position.set(0, 0.18, 0.35);
      helmet.position.set(0, 0.35, -0.15);
      rifle.position.set(0.08, 0.32, -0.65);
    }
  };

  updatePose('standing', 0, false);
  return { group, updatePose };
}
