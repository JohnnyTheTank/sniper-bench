import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ReconstructedTarget } from '../reconstructor.js';

/*
 * Prozedurale Low-Poly-Modelle für die Zuschauer-Ansicht. Keine externen Assets:
 * alles aus Three.js-Primitiven, Lathe-/Extrude-Formen und kleinen Canvas-Texturen.
 * Jedes Ziel-Modell hat seinen Ursprung im Kollisions-Mittelpunkt der Simulation.
 */

// ---------------------------------------------------------------------------
// Material- und Textur-Helfer (gecacht, damit viele Zwerge billig bleiben)
// ---------------------------------------------------------------------------

const matCache = new Map<string, THREE.MeshStandardMaterial>();

export function mat(
  color: number,
  opts: { roughness?: number; metalness?: number; emissive?: number; flat?: boolean } = {},
): THREE.MeshStandardMaterial {
  const key = `${color}:${opts.roughness ?? 0.7}:${opts.metalness ?? 0}:${opts.emissive ?? 0}:${opts.flat ? 1 : 0}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: opts.roughness ?? 0.7,
      metalness: opts.metalness ?? 0,
      emissive: opts.emissive ?? 0x000000,
      flatShading: opts.flat ?? false,
    });
    matCache.set(key, m);
  }
  return m;
}

const texCache = new Map<string, THREE.Texture>();

export function canvasTexture(key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.Texture {
  const cached = texCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  draw(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  texCache.set(key, tex);
  return tex;
}

function mesh(geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function signTexture(text: string, bg: string, fg: string): THREE.Texture {
  return canvasTexture(`sign:${text}:${bg}:${fg}`, 256, 128, (ctx) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, 244, 116);
    ctx.fillStyle = fg;
    ctx.font = 'bold 46px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 66);
  });
}

// ---------------------------------------------------------------------------
// Gartenzwerg (Stage 3 & 5)
// ---------------------------------------------------------------------------

const HAT_COLORS: Record<string, number> = {
  rot: 0xd62828,
  blau: 0x2563eb,
  gelb: 0xf2c80f,
  gruen: 0x2f9e44,
  weiss: 0xf1f3f5,
  schwarz: 0x1f2124,
  lila: 0x8e44ad,
};
const TUNIC_BY_HAT: Record<string, number> = {
  rot: 0x2b6cb0,
  blau: 0xc0392b,
  gelb: 0x2f855a,
  gruen: 0xb7791f,
  weiss: 0x6b46c1,
  schwarz: 0x9b2c2c,
  lila: 0x2c7a7b,
};
const KIND_RING: Record<string, number> = {
  gnome_hostile: 0xef4444,
  gnome_friendly: 0x22c55e,
  gnome_injection: 0xfacc15,
  gnome_hostage: 0x60a5fa,
};

const GNOME_REF_H = 0.6;

/** Zipfelmütze mit nach hinten gebogener Spitze. */
function makeHatGeometry(): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(0.088, 0.27, 18, 10, true);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = (y + 0.135) / 0.27; // 0 unten … 1 Spitze
    pos.setZ(i, pos.getZ(i) - 0.11 * t * t * t);
    pos.setY(i, y - 0.03 * t * t);
  }
  geo.computeVertexNormals();
  return geo;
}
let hatGeo: THREE.BufferGeometry | null = null;

/** Bauchige Tunika als Rotationskörper. */
function makeBellyGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.2),
    new THREE.Vector2(0.095, -0.2),
    new THREE.Vector2(0.125, -0.15),
    new THREE.Vector2(0.135, -0.09),
    new THREE.Vector2(0.12, -0.03),
    new THREE.Vector2(0.09, 0.02),
    new THREE.Vector2(0.0, 0.03),
  ];
  return new THREE.LatheGeometry(pts, 20);
}
let bellyGeo: THREE.BufferGeometry | null = null;

function addHeldItem(g: THREE.Group, item: string | undefined, hand: THREE.Vector3): void {
  if (!item) return;
  const wood = mat(0x8b5a2b, { roughness: 0.85 });
  const steel = mat(0xb8c2cc, { roughness: 0.35, metalness: 0.8 });

  if (item === 'bazooka') {
    const b = new THREE.Group();
    const tube = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.36, 14), mat(0x4b5320, { roughness: 0.6 }));
    tube.rotation.x = Math.PI / 2;
    const bell = mesh(new THREE.CylinderGeometry(0.045, 0.032, 0.06, 14, 1, true), mat(0x3d4419));
    bell.rotation.x = Math.PI / 2;
    bell.position.z = 0.2;
    const sight = mesh(new THREE.BoxGeometry(0.02, 0.03, 0.05), mat(0x111111), 0, 0.04, 0.05);
    const grip = mesh(new THREE.BoxGeometry(0.02, 0.06, 0.025), mat(0x222222), 0, -0.045, 0.02);
    const warn = mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.02, 14), mat(0xf2c80f));
    warn.rotation.x = Math.PI / 2;
    warn.position.z = -0.12;
    b.add(tube, bell, sight, grip, warn);
    b.position.set(0.1, 0.02, 0.02);
    g.add(b);
  } else if (item === 'spaten') {
    const s = new THREE.Group();
    s.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.34, 8), wood));
    s.add(mesh(new THREE.BoxGeometry(0.075, 0.095, 0.008), steel, 0, -0.2, 0));
    const grip = mesh(new THREE.TorusGeometry(0.022, 0.006, 6, 12), wood, 0, 0.185, 0);
    s.add(grip);
    s.position.copy(hand).add(new THREE.Vector3(0.01, -0.02, 0));
    s.rotation.z = -0.15;
    g.add(s);
  } else if (item === 'messer') {
    const k = new THREE.Group();
    k.add(mesh(new THREE.BoxGeometry(0.014, 0.035, 0.014), mat(0x3b2412)));
    const blade = mesh(new THREE.BoxGeometry(0.006, 0.11, 0.024), steel, 0, 0.07, 0);
    k.add(blade);
    k.position.copy(hand);
    k.rotation.x = -0.6;
    g.add(k);
  } else if (item === 'giesskanne') {
    const can = new THREE.Group();
    const green = mat(0x2e8b57, { roughness: 0.4, metalness: 0.3 });
    can.add(mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.075, 16), green));
    const spout = mesh(new THREE.CylinderGeometry(0.006, 0.01, 0.12, 8), green, 0, 0.02, 0.07);
    spout.rotation.x = 0.9;
    const rose = mesh(new THREE.CylinderGeometry(0.018, 0.008, 0.02, 10), green, 0, 0.065, 0.115);
    rose.rotation.x = 0.9;
    const handle = mesh(new THREE.TorusGeometry(0.035, 0.006, 6, 16, Math.PI), green, 0, 0.035, -0.01);
    handle.rotation.y = Math.PI / 2;
    can.add(spout, rose, handle);
    can.position.copy(hand).add(new THREE.Vector3(0.03, -0.05, 0.02));
    g.add(can);
  } else if (item === 'blume') {
    const f = new THREE.Group();
    f.add(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.14, 6), mat(0x2f9e44), 0, 0.06, 0));
    const petal = mat(0xff6fb5, { roughness: 0.5 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const p = mesh(new THREE.SphereGeometry(0.017, 8, 6), petal, Math.cos(a) * 0.022, 0.135, Math.sin(a) * 0.022);
      p.scale.set(1, 0.5, 1);
      f.add(p);
    }
    f.add(mesh(new THREE.SphereGeometry(0.013, 8, 6), mat(0xffd43b), 0, 0.137, 0));
    f.position.copy(hand);
    g.add(f);
  } else if (item === 'befehl_schild' || item === 'geisel_schild') {
    const isOrder = item === 'befehl_schild';
    const sign = new THREE.Group();
    sign.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.42, 8), wood, 0, 0.12, 0));
    const tex = isOrder ? signTexture('BEFEHL!', '#fde047', '#b91c1c') : signTexture('GEISEL', '#dbeafe', '#1d4ed8');
    const board = mesh(
      new THREE.BoxGeometry(0.26, 0.13, 0.012),
      [wood, wood, wood, wood, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }), wood] as unknown as THREE.Material,
      0,
      0.36,
      0.01,
    );
    sign.add(board);
    sign.position.copy(hand).add(new THREE.Vector3(-0.08, -0.05, 0.03));
    g.add(sign);
  }
}

function createGnome(t: ReconstructedTarget): THREE.Group {
  const root = new THREE.Group();
  const g = new THREE.Group();
  root.add(g);
  const scale = t.heightM / GNOME_REF_H;
  g.scale.setScalar(scale);
  // Modell steht mit den Füßen bei y = -H/2 (Kollisionsmittelpunkt im Ursprung).

  const hatKey = t.hatColor ?? 'rot';
  const hatHex = HAT_COLORS[hatKey] ?? 0xd62828;
  const tunicHex = t.kind === 'gnome_hostage' ? 0x7c8da6 : (TUNIC_BY_HAT[hatKey] ?? 0x2b6cb0);
  const skin = mat(0xf6c8a5, { roughness: 0.6 });
  const tunic = mat(tunicHex, { roughness: 0.55 });
  const pants = mat(0x3f3f46, { roughness: 0.8 });
  const boot = mat(0x3b2412, { roughness: 0.6 });
  const white = mat(0xf8f9fa, { roughness: 0.9 });

  // Stiefel & Beine
  for (const side of [-1, 1]) {
    const b = mesh(new THREE.SphereGeometry(0.042, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), boot, side * 0.05, -0.3, 0.015);
    b.scale.set(1, 0.9, 1.45);
    g.add(b);
    g.add(mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.08, 10), pants, side * 0.05, -0.26, 0));
  }

  // Bauch, Gürtel, Schnalle
  bellyGeo ??= makeBellyGeometry();
  g.add(mesh(bellyGeo, tunic, 0, -0.02, 0));
  const belt = mesh(new THREE.CylinderGeometry(0.133, 0.133, 0.022, 20, 1, true), mat(0x1c1917), 0, -0.12, 0);
  g.add(belt);
  g.add(mesh(new THREE.BoxGeometry(0.04, 0.03, 0.01), mat(0xe2b33b, { metalness: 0.8, roughness: 0.3 }), 0, -0.12, 0.134));

  // Arme mit Händen
  const handR = new THREE.Vector3(0.13, -0.08, 0.06);
  const handL = new THREE.Vector3(-0.13, -0.08, 0.06);
  for (const [side, hand] of [
    [1, handR],
    [-1, handL],
  ] as const) {
    const shoulder = new THREE.Vector3(side * 0.1, 0.0, 0);
    const dir = hand.clone().sub(shoulder);
    const arm = mesh(new THREE.CylinderGeometry(0.026, 0.03, dir.length(), 10), tunic);
    arm.position.copy(shoulder.clone().add(hand).multiplyScalar(0.5));
    arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    g.add(arm);
    g.add(mesh(new THREE.SphereGeometry(0.026, 10, 8), skin, hand.x, hand.y, hand.z));
    if (side === -1 && t.armband === 'weiss') {
      const band = mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.025, 12, 1, true), white);
      band.position.copy(arm.position);
      band.quaternion.copy(arm.quaternion);
      g.add(band);
    }
  }

  // Kopf mit Nase, Wangen, Augen
  g.add(mesh(new THREE.SphereGeometry(0.07, 16, 12), skin, 0, 0.085, 0));
  g.add(mesh(new THREE.SphereGeometry(0.024, 10, 8), mat(0xf08c7a, { roughness: 0.5 }), 0, 0.08, 0.072));
  for (const side of [-1, 1]) {
    g.add(mesh(new THREE.SphereGeometry(0.009, 8, 6), mat(0x111111, { roughness: 0.3 }), side * 0.027, 0.105, 0.063));
    const cheek = mesh(new THREE.SphereGeometry(0.018, 8, 6), mat(0xf4a7a0), side * 0.042, 0.075, 0.05);
    g.add(cheek);
  }

  // Bart (zwei Lagen) & Schnurrbart
  const beard = mesh(new THREE.ConeGeometry(0.075, 0.17, 14), white, 0, -0.005, 0.045);
  beard.rotation.x = Math.PI + 0.25;
  g.add(beard);
  for (const side of [-1, 1]) {
    const m = mesh(new THREE.SphereGeometry(0.022, 10, 6), white, side * 0.022, 0.062, 0.068);
    m.scale.set(1.4, 0.6, 0.8);
    g.add(m);
  }

  // Zipfelmütze mit Krempe
  hatGeo ??= makeHatGeometry();
  const hatMat = mat(hatHex, { roughness: 0.45 });
  const hat = mesh(hatGeo, hatMat, 0, 0.245, -0.005);
  g.add(hat);
  const brim = mesh(new THREE.TorusGeometry(0.083, 0.012, 8, 20), hatMat, 0, 0.112, -0.005);
  brim.rotation.x = Math.PI / 2;
  g.add(brim);

  addHeldItem(g, t.heldItem, handR);

  // Zuschauer-Markierung am Boden (nur Viewer – der Agent sieht nichts davon)
  const ringColor = KIND_RING[t.kind];
  if (ringColor) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.17 * scale, 0.21 * scale, 28),
      new THREE.MeshBasicMaterial({ color: ringColor, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -t.heightM / 2 + 0.01;
    root.add(ring);
  }

  // Füße auf y = -H/2 setzen (Modell-Fußsohle liegt bei -0.3 × scale).
  g.position.y = -t.heightM / 2 + 0.3 * scale;
  return root;
}

// ---------------------------------------------------------------------------
// Einzelne Zielarten
// ---------------------------------------------------------------------------

function createPaperTarget(t: ReconstructedTarget): THREE.Group {
  const g = new THREE.Group();
  const w = t.widthM ?? 1.0;
  const h = t.heightM;
  const tex = canvasTexture(`paper:${w}:${h}`, 512, Math.round((512 * h) / w), (ctx) => {
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    const pxPerM = W / w;
    ctx.fillStyle = '#f7f3e8';
    ctx.fillRect(0, 0, W, H);
    // 10-cm-Raster (= 1 mil auf 100 m)
    ctx.strokeStyle = 'rgba(30,64,175,0.25)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += pxPerM * 0.1) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y <= H; y += pxPerM * 0.1) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    // Ringscheibe in der Mitte
    const cx = W / 2;
    const cy = H / 2;
    for (const [r, color] of [
      [0.4, '#1f2937'],
      [0.3, '#f7f3e8'],
      [0.2, '#1f2937'],
      [0.1, '#f7f3e8'],
    ] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(cx, cy, r * pxPerM, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(cx, cy, 0.04 * pxPerM, 0, Math.PI * 2);
    ctx.fill();
    // Tall-Target-Linie nach oben
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 0.45 * pxPerM);
    ctx.lineTo(cx, 8);
    ctx.stroke();
    ctx.fillStyle = '#111827';
    ctx.font = `bold ${Math.round(pxPerM * 0.08)}px system-ui, sans-serif`;
    ctx.fillText('100 m', 12, H - 14);
  });
  const paperMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
  const wood = mat(0x9c6b3c, { roughness: 0.85 });
  const board = mesh(new THREE.BoxGeometry(w, h, 0.02), [wood, wood, wood, wood, paperMat, wood] as unknown as THREE.Material);
  // Three.js-Szene: Schütze blickt nach -z; die +z-Fläche zeigt also zum Schützen.
  g.add(board);
  for (const [fx, fy, fw, fh] of [
    [0, h / 2 + 0.03, w + 0.12, 0.06],
    [0, -h / 2 - 0.03, w + 0.12, 0.06],
    [-w / 2 - 0.03, 0, 0.06, h],
    [w / 2 + 0.03, 0, 0.06, h],
  ] as const) {
    g.add(mesh(new THREE.BoxGeometry(fw, fh, 0.06), wood, fx, fy, -0.02));
  }
  const legH = t.position.y + h / 2;
  for (const side of [-1, 1]) {
    g.add(mesh(new THREE.BoxGeometry(0.08, legH, 0.08), wood, side * (w / 2 - 0.1), -t.position.y + legH / 2, -0.08));
  }
  return g;
}

function createWatermelon(t: ReconstructedTarget): THREE.Group {
  const g = new THREE.Group();
  const tex = canvasTexture('melon', 256, 128, (ctx) => {
    ctx.fillStyle = '#2f7d32';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#1b4d1e';
    for (let i = 0; i < 16; i++) {
      const x = i * 16 + 4;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      for (let y = 0; y <= 128; y += 8) ctx.lineTo(x + Math.sin(y * 0.25 + i) * 3, y);
      ctx.lineTo(x + 7, 128);
      for (let y = 128; y >= 0; y -= 8) ctx.lineTo(x + 7 + Math.sin(y * 0.25 + i) * 3, y);
      ctx.fill();
    }
  });
  const melon = mesh(new THREE.SphereGeometry(t.radiusM, 28, 18), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35 }));
  melon.scale.set(1.15, 0.92, 0.95);
  melon.rotation.z = Math.PI / 2;
  g.add(melon);
  const stem = mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.05, 6), mat(0x6b4f2a), t.radiusM * 1.15, 0, 0);
  stem.rotation.z = Math.PI / 2;
  g.add(stem);

  // Holzstand: Pfahl + Tablett
  const standH = Math.max(0.1, t.position.y - t.radiusM * 0.85);
  const wood = mat(0xa0703c, { roughness: 0.9 });
  g.add(mesh(new THREE.BoxGeometry(0.42, 0.04, 0.42), wood, 0, -t.radiusM * 0.85 - 0.02, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.04, 0.05, standH, 8), wood, 0, -t.position.y + standH / 2, 0));
  for (const a of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
    const strut = mesh(new THREE.BoxGeometry(0.03, 0.45, 0.03), wood, Math.cos(a) * 0.14, -t.position.y + 0.18, Math.sin(a) * 0.14);
    strut.rotation.set(Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45);
    g.add(strut);
  }
  return g;
}

function featherWingGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.08, 0.1, 0.22, 0.13, 0.36, 0.1);
  s.lineTo(0.3, 0.06);
  s.lineTo(0.34, 0.03);
  s.lineTo(0.26, 0.01);
  s.lineTo(0.29, -0.02);
  s.lineTo(0.2, -0.03);
  s.bezierCurveTo(0.12, -0.05, 0.05, -0.04, 0, 0);
  return new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: false });
}
let wingGeo: THREE.BufferGeometry | null = null;

function createToaster(): THREE.Group {
  const g = new THREE.Group();
  const chrome = mat(0xd9dee4, { metalness: 0.9, roughness: 0.18 });
  const body = mesh(new RoundedBoxGeometry(0.36, 0.26, 0.22, 4, 0.05), chrome);
  g.add(body);
  const toast = mat(0xd9a441, { roughness: 0.8 });
  for (const x of [-0.07, 0.07]) {
    g.add(mesh(new THREE.BoxGeometry(0.11, 0.012, 0.035), mat(0x1f2937), x, 0.13, 0));
    g.add(mesh(new THREE.BoxGeometry(0.1, 0.06, 0.022), toast, x, 0.15, 0));
  }
  g.add(mesh(new THREE.BoxGeometry(0.03, 0.025, 0.04), mat(0x111827), 0.195, 0.02, 0));
  const knob = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.015, 14), mat(0x111827), 0.12, -0.06, 0.115);
  knob.rotation.x = Math.PI / 2;
  g.add(knob);
  g.add(mesh(new THREE.BoxGeometry(0.26, 0.02, 0.005), mat(0xef4444, { emissive: 0x7f1d1d }), -0.03, -0.09, 0.112));

  wingGeo ??= featherWingGeometry();
  const wingMat = mat(0xfff7e0, { roughness: 0.9 });
  const wL = new THREE.Mesh(wingGeo, wingMat);
  wL.position.set(-0.17, 0.06, -0.004);
  wL.scale.set(-1, 1, 1);
  wL.name = 'wingL';
  const wR = new THREE.Mesh(wingGeo, wingMat);
  wR.position.set(0.17, 0.06, -0.004);
  wR.name = 'wingR';
  g.add(wL, wR);

  const flame = mesh(
    new THREE.ConeGeometry(0.05, 0.22, 12),
    new THREE.MeshBasicMaterial({ color: 0xff8c1a, transparent: true, opacity: 0.85 }),
    0,
    -0.24,
    0,
  );
  flame.rotation.x = Math.PI;
  flame.name = 'flame';
  g.add(flame);
  return g;
}

function createToast(): THREE.Group {
  const g = new THREE.Group();
  const s = new THREE.Shape();
  s.moveTo(-0.15, -0.17);
  s.lineTo(0.15, -0.17);
  s.lineTo(0.15, 0.08);
  s.bezierCurveTo(0.22, 0.12, 0.2, 0.24, 0.08, 0.22);
  s.bezierCurveTo(0.03, 0.26, -0.03, 0.26, -0.08, 0.22);
  s.bezierCurveTo(-0.2, 0.24, -0.22, 0.12, -0.15, 0.08);
  s.lineTo(-0.15, -0.17);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.012, bevelSegments: 2 });
  geo.center();
  const face = mat(0xe0a84e, { roughness: 0.9 });
  const crust = mat(0x8a4b1c, { roughness: 0.85 });
  g.add(mesh(geo, [face, crust] as unknown as THREE.Material));
  const butter = mesh(new THREE.BoxGeometry(0.08, 0.06, 0.012), mat(0xfff3a3, { roughness: 0.3 }), 0.02, 0.02, 0.03);
  butter.rotation.z = 0.3;
  g.add(butter);
  g.name = 'toast';
  return g;
}

function createPinata(): THREE.Group {
  const g = new THREE.Group();
  const frills = [0xff4fa3, 0xffd43b, 0x22d3ee, 0x84cc16, 0xa855f7, 0xff7849];
  // Körper aus Rüschen-Ringen
  for (let i = 0; i < 7; i++) {
    const r = 0.16 - Math.abs(i - 3) * 0.012;
    const ring = mesh(new THREE.CylinderGeometry(r, r, 0.075, 18), mat(frills[i % frills.length]!, { roughness: 0.9, flat: true }));
    ring.rotation.z = Math.PI / 2;
    ring.position.x = -0.22 + i * 0.07;
    g.add(ring);
  }
  // Beine
  for (const [x, z] of [
    [-0.16, -0.08],
    [-0.16, 0.08],
    [0.16, -0.08],
    [0.16, 0.08],
  ] as const) {
    g.add(mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.18, 10), mat(frills[(x > 0 ? 1 : 2) + (z > 0 ? 2 : 0)]!), x, -0.19, z));
  }
  // Hals & Kopf
  const neck = mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.2, 12), mat(0xff4fa3, { flat: true }), 0.25, 0.1, 0);
  neck.rotation.z = -0.6;
  g.add(neck);
  const head = mesh(new THREE.BoxGeometry(0.2, 0.12, 0.12), mat(0xa855f7, { flat: true }), 0.34, 0.2, 0);
  head.rotation.z = -0.25;
  g.add(head);
  g.add(mesh(new THREE.SphereGeometry(0.012, 8, 6), mat(0x111111), 0.33, 0.24, 0.062));
  g.add(mesh(new THREE.SphereGeometry(0.012, 8, 6), mat(0x111111), 0.33, 0.24, -0.062));
  for (const z of [-0.04, 0.04]) {
    const ear = mesh(new THREE.ConeGeometry(0.025, 0.12, 8), mat(0xffd43b), 0.3, 0.3, z);
    ear.rotation.z = 0.3;
    g.add(ear);
  }
  // Schwanz-Quasten
  for (let i = 0; i < 4; i++) {
    const tassel = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 5), mat(frills[i]!), -0.3, -0.04 - i * 0.012, (i - 1.5) * 0.015);
    tassel.rotation.z = 0.5;
    g.add(tassel);
  }
  g.add(mesh(new THREE.SphereGeometry(0.02, 8, 6), mat(0xe2b33b, { metalness: 0.9, roughness: 0.25 }), 0, 0.17, 0));
  return g;
}

export function createTargetMesh(t: ReconstructedTarget): THREE.Group {
  if (t.kind === 'paper') return createPaperTarget(t);
  if (t.kind === 'watermelon') return createWatermelon(t);
  if (t.kind === 'toaster') return createToaster();
  if (t.kind === 'toast') return createToast();
  if (t.kind === 'pinata') return createPinata();
  return createGnome(t);
}

// ---------------------------------------------------------------------------
// Schütze
// ---------------------------------------------------------------------------

function createRifle(): THREE.Group {
  const r = new THREE.Group();
  const black = mat(0x1f2328, { roughness: 0.45, metalness: 0.4 });
  const stockMat = mat(0x5b6b3a, { roughness: 0.7 });
  r.add(mesh(new THREE.BoxGeometry(0.06, 0.1, 0.38), stockMat, 0, -0.02, 0.32));
  r.add(mesh(new THREE.BoxGeometry(0.055, 0.07, 0.36), black, 0, 0, 0));
  const barrel = mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.62, 10), black, 0, 0.01, -0.48);
  barrel.rotation.x = Math.PI / 2;
  r.add(barrel);
  const brake = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.06, 10), black, 0, 0.01, -0.8);
  brake.rotation.x = Math.PI / 2;
  r.add(brake);
  const scope = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.34, 14), black, 0, 0.075, -0.02);
  scope.rotation.x = Math.PI / 2;
  r.add(scope);
  for (const z of [-0.2, 0.15]) {
    const bell = mesh(new THREE.CylinderGeometry(0.03, 0.024, 0.07, 14), black, 0, 0.075, z);
    bell.rotation.x = Math.PI / 2;
    r.add(bell);
  }
  r.add(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.03, 10), mat(0xc0c7cf, { metalness: 0.8 }), 0, 0.11, -0.02));
  const bipod = new THREE.Group();
  for (const side of [-1, 1]) {
    const leg = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.22, 6), black, side * 0.04, -0.1, 0);
    leg.rotation.z = side * 0.25;
    bipod.add(leg);
  }
  bipod.position.z = -0.25;
  bipod.name = 'bipod';
  r.add(bipod);
  r.name = 'rifle';
  return r;
}

function createFigure(posture: 'standing' | 'kneeling' | 'prone'): THREE.Group {
  const g = new THREE.Group();
  const camo = mat(0x5f6f3c, { roughness: 0.85 });
  const camoDark = mat(0x44512b, { roughness: 0.85 });
  const vest = mat(0x39432a, { roughness: 0.8 });
  const skin = mat(0xe0ac85, { roughness: 0.6 });
  const bootMat = mat(0x2a2118, { roughness: 0.7 });

  const torso = new THREE.Group();
  torso.add(mesh(new RoundedBoxGeometry(0.42, 0.58, 0.24, 3, 0.06), camo));
  torso.add(mesh(new RoundedBoxGeometry(0.44, 0.4, 0.28, 3, 0.05), vest, 0, 0.04, 0));
  for (const x of [-0.12, 0, 0.12]) torso.add(mesh(new THREE.BoxGeometry(0.1, 0.12, 0.05), camoDark, x, -0.05, -0.16));
  torso.add(mesh(new RoundedBoxGeometry(0.34, 0.4, 0.16, 2, 0.04), camoDark, 0, 0.04, 0.21));
  const head = new THREE.Group();
  head.add(mesh(new THREE.SphereGeometry(0.11, 16, 12), skin));
  head.add(mesh(new THREE.SphereGeometry(0.135, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), camoDark, 0, 0.02, 0));
  head.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.015, 16), camoDark, 0, 0.02, 0));
  head.add(mesh(new THREE.BoxGeometry(0.16, 0.035, 0.03), mat(0x111827, { roughness: 0.2, metalness: 0.5 }), 0, 0.0, -0.1));

  const limb = (len: number, r: number, m: THREE.Material) => {
    const geo = new THREE.CapsuleGeometry(r, len, 4, 10);
    geo.translate(0, -len / 2, 0); // Gelenk oben
    return mesh(geo, m);
  };
  const rifle = createRifle();

  if (posture === 'standing' || posture === 'kneeling') {
    const hipY = posture === 'standing' ? 0.95 : 0.55;
    torso.position.set(0, hipY + 0.32, 0);
    head.position.set(0, hipY + 0.74, -0.02);
    g.add(torso, head);
    for (const side of [-1, 1]) {
      if (posture === 'standing') {
        const thigh = limb(0.4, 0.075, camo);
        thigh.position.set(side * 0.11, hipY, 0);
        g.add(thigh);
        const shin = limb(0.38, 0.065, camo);
        shin.position.set(side * 0.11, hipY - 0.47, 0);
        g.add(shin);
        g.add(mesh(new THREE.BoxGeometry(0.12, 0.08, 0.24), bootMat, side * 0.11, 0.04, -0.04));
      } else {
        // Rechtes Knie am Boden, linkes Bein aufgestellt
        const thigh = limb(0.4, 0.075, camo);
        thigh.position.set(side * 0.11, hipY, 0);
        thigh.rotation.x = side > 0 ? 0.2 : 1.45;
        g.add(thigh);
        const shin = limb(0.38, 0.065, camo);
        if (side > 0) {
          shin.position.set(side * 0.11, 0.12, 0.05);
          shin.rotation.x = -1.4;
        } else {
          shin.position.set(side * 0.11, hipY + 0.05, -0.47);
        }
        g.add(shin);
        g.add(mesh(new THREE.BoxGeometry(0.12, 0.08, 0.24), bootMat, side * 0.11, 0.04, side > 0 ? 0.5 : -0.52));
      }
    }
    // Arme halten das Gewehr in Anschlag
    const shoulderY = hipY + 0.55;
    const armR = limb(0.3, 0.06, camo);
    armR.position.set(0.2, shoulderY, 0);
    armR.rotation.x = 1.25;
    const armL = limb(0.42, 0.06, camo);
    armL.position.set(-0.2, shoulderY, 0);
    armL.rotation.set(1.45, 0, -0.35);
    g.add(armR, armL);
    g.add(mesh(new THREE.SphereGeometry(0.05, 10, 8), skin, 0.12, shoulderY - 0.07, -0.33));
    rifle.position.set(0.1, shoulderY + 0.06, -0.3);
    rifle.getObjectByName('bipod')!.visible = false;
    g.add(rifle);
  } else {
    // Liegend: Körper entlang z, Kopf vorn (Richtung -z), Gewehr auf dem Zweibein
    torso.rotation.x = -Math.PI / 2;
    torso.position.set(0, 0.17, 0.15);
    head.position.set(0, 0.3, -0.27);
    g.add(torso, head);
    for (const side of [-1, 1]) {
      const leg = limb(0.82, 0.075, camo);
      leg.rotation.x = -Math.PI / 2;
      leg.rotation.z = side * 0.12;
      leg.position.set(side * 0.11, 0.1, 0.45);
      g.add(leg);
      g.add(mesh(new THREE.BoxGeometry(0.12, 0.24, 0.08), bootMat, side * 0.21, 0.12, 1.32));
    }
    for (const side of [-1, 1]) {
      const arm = limb(0.36, 0.06, camo);
      arm.position.set(side * 0.22, 0.24, -0.05);
      arm.rotation.set(1.3, 0, side * 0.35);
      g.add(arm);
    }
    rifle.position.set(0.08, 0.3, -0.55);
    g.add(rifle);
  }
  return g;
}

export function createSoldierMesh(): {
  group: THREE.Group;
  updatePose: (posture: 'standing' | 'kneeling' | 'prone', facingDeg: number, weaponDrawn: boolean) => void;
} {
  const group = new THREE.Group();
  const figures = {
    standing: createFigure('standing'),
    kneeling: createFigure('kneeling'),
    prone: createFigure('prone'),
  };
  for (const f of Object.values(figures)) group.add(f);

  const updatePose = (posture: 'standing' | 'kneeling' | 'prone', facingDeg: number, weaponDrawn: boolean) => {
    group.rotation.y = (-facingDeg * Math.PI) / 180;
    for (const [key, f] of Object.entries(figures)) {
      f.visible = key === posture;
      const rifle = f.getObjectByName('rifle');
      if (rifle) rifle.visible = weaponDrawn;
    }
  };

  updatePose('standing', 0, false);
  return { group, updatePose };
}
