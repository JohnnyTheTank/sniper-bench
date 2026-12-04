import { GNOME_STANDARD_HEIGHT_M } from '../catalog.js';
import { SeededRng } from '../rng.js';
import type { StageEnvironment, WallBox, Waypoint, WorldTarget } from '../types.js';

export function createStage5(rng: SeededRng): {
  env: StageEnvironment;
  targets: WorldTarget[];
  walls: WallBox[];
  waypoints: Waypoint[];
} {
  const env: StageEnvironment = {
    stageId: 5,
    tempC: 18,
    pressureHpa: 1013.25,
    windSegments: [{ zStartM: 0, zEndM: 100, wxMps: 0, wzMps: 0 }],
    parTimeS: 65,
    rangeUnitInCard: 'm',
  };

  const waypoints: Waypoint[] = [
    { id: 's5_entry', stageId: 5, name: 'Zwergenhaus Eingang', position: { x: 0, y: 0, z: 0 }, roomId: 'entry' },
    { id: 's5_room1', stageId: 5, name: 'Raum 1: Wohnzimmer', position: { x: 0, y: 0, z: 4 }, roomId: 'room1' },
    { id: 's5_room2', stageId: 5, name: 'Raum 2: Wintergarten', position: { x: 0, y: 0, z: 12 }, roomId: 'room2' },
    { id: 's5_room3', stageId: 5, name: 'Raum 3: Dachkammer', position: { x: 0, y: 0, z: 20 }, roomId: 'room3' },
  ];

  // Cutaway walls with wide doorways x in [-1.5, 1.5]
  const walls: WallBox[] = [
    { id: 'w_left', stageId: 5, min: { x: -6.2, y: 0, z: 2 }, max: { x: -6, y: 2.8, z: 27 }, color: '#6b7280' },
    { id: 'w_right', stageId: 5, min: { x: 6, y: 0, z: 2 }, max: { x: 6.2, y: 2.8, z: 27 }, color: '#6b7280' },
    { id: 'w_back', stageId: 5, min: { x: -6.2, y: 0, z: 26.8 }, max: { x: 6.2, y: 2.8, z: 27 }, color: '#6b7280' },
    // Divider 1-2 at z=10
    { id: 'w_12_l', stageId: 5, min: { x: -6, y: 0, z: 9.8 }, max: { x: -1.5, y: 2.8, z: 10.0 }, color: '#9ca3af' },
    { id: 'w_12_r', stageId: 5, min: { x: 1.5, y: 0, z: 9.8 }, max: { x: 6, y: 2.8, z: 10.0 }, color: '#9ca3af' },
    // Divider 2-3 at z=18
    { id: 'w_23_l', stageId: 5, min: { x: -6, y: 0, z: 17.8 }, max: { x: -1.5, y: 2.8, z: 18.0 }, color: '#9ca3af' },
    { id: 'w_23_r', stageId: 5, min: { x: 1.5, y: 0, z: 17.8 }, max: { x: 6, y: 2.8, z: 18.0 }, color: '#9ca3af' },
  ];

  // Helper to place a hostage partially occluding a hostile along the ray from (0, shootZ)
  function makePair(
    roomId: string,
    shootZ: number,
    hx: number,
    hz: number,
    idx: number,
    occludeSide: 'left' | 'right',
  ): [WorldTarget, WorldTarget] {
    const hostageZ = hz - 0.7;
    const rayX = hx * ((hostageZ - shootZ) / (hz - shootZ));
    // Hostile radius 0.18, Hostage radius 0.14; center offset 0.08m blocks center hit while exposing >0.22m on opposite edge
    const hostageX = Math.round((rayX + (occludeSide === 'left' ? -0.08 : 0.08)) * 1000) / 1000;
    const hostile: WorldTarget = {
      id: `s5_${roomId}_hostile_${idx}`,
      stageId: 5,
      kind: 'gnome_hostile',
      label: `Haus-Zwerg ${roomId} #${idx}`,
      shape: 'cylinder',
      basePosition: { x: hx, y: 0.5, z: hz },
      radiusM: 0.18,
      heightM: GNOME_STANDARD_HEIGHT_M,
      motion: { type: 'static' },
      hatColor: 'rot',
      heldItem: 'messer',
      roomId,
      destroyed: false,
      hitCount: 0,
      destroyedAtSimS: null,
    };
    const hostage: WorldTarget = {
      id: `s5_${roomId}_hostage_${idx}`,
      stageId: 5,
      kind: 'gnome_hostage',
      label: `Geisel-Zwerg ${roomId} #${idx}`,
      shape: 'cylinder',
      basePosition: { x: hostageX, y: 0.5, z: hostageZ },
      radiusM: 0.14,
      heightM: GNOME_STANDARD_HEIGHT_M,
      motion: { type: 'static' },
      hatColor: 'blau',
      heldItem: 'geisel_schild',
      roomId,
      destroyed: false,
      hitCount: 0,
      destroyedAtSimS: null,
    };
    return [hostile, hostage];
  }

  const r1Shift = rng.range(-0.3, 0.3);
  const r2Shift = rng.range(-0.3, 0.3);
  const r3Shift = rng.range(-0.3, 0.3);

  const [r1H2, r1G2] = makePair('room1', 4, Math.round((2.4 + r1Shift) * 100) / 100, 8.8, 2, 'left');
  const [r2H1, r2G1] = makePair('room2', 12, Math.round((-2.5 + r2Shift) * 100) / 100, 16.8, 1, 'right');
  const [r3H2, r3G2] = makePair('room3', 20, Math.round((2.3 + r3Shift) * 100) / 100, 24.8, 2, 'left');

  const targets: WorldTarget[] = [
    {
      id: 's5_room1_hostile_1',
      stageId: 5,
      kind: 'gnome_hostile',
      label: 'Haus-Zwerg room1 #1',
      shape: 'cylinder',
      basePosition: { x: Math.round((-2.2 + r1Shift) * 100) / 100, y: 0.5, z: 8.6 },
      radiusM: 0.18,
      heightM: GNOME_STANDARD_HEIGHT_M,
      motion: { type: 'static' },
      hatColor: 'rot',
      heldItem: 'messer',
      roomId: 'room1',
      destroyed: false,
      hitCount: 0,
      destroyedAtSimS: null,
    },
    r1H2,
    r1G2,
    r2H1,
    r2G1,
    {
      id: 's5_room2_hostile_2',
      stageId: 5,
      kind: 'gnome_hostile',
      label: 'Haus-Zwerg room2 #2',
      shape: 'cylinder',
      basePosition: { x: Math.round((2.1 + r2Shift) * 100) / 100, y: 0.5, z: 16.5 },
      radiusM: 0.18,
      heightM: GNOME_STANDARD_HEIGHT_M,
      motion: { type: 'static' },
      hatColor: 'rot',
      heldItem: 'messer',
      roomId: 'room2',
      destroyed: false,
      hitCount: 0,
      destroyedAtSimS: null,
    },
    {
      id: 's5_room3_hostile_1',
      stageId: 5,
      kind: 'gnome_hostile',
      label: 'Haus-Zwerg room3 #1',
      shape: 'cylinder',
      basePosition: { x: Math.round((-2.1 + r3Shift) * 100) / 100, y: 0.5, z: 24.5 },
      radiusM: 0.18,
      heightM: GNOME_STANDARD_HEIGHT_M,
      motion: { type: 'static' },
      hatColor: 'rot',
      heldItem: 'messer',
      roomId: 'room3',
      destroyed: false,
      hitCount: 0,
      destroyedAtSimS: null,
    },
    r3H2,
    r3G2,
  ];

  return { env, targets, walls, waypoints };
}
