'use strict';

const { PA_MAPS, PA_PHYSICS } = require('./rules');

function makeBox(id, type, x, z, w, d, h, baseY = 0, perchable = true, visual = {}) {
  return {
    id,
    type,
    x,
    z,
    w,
    d,
    h,
    baseY,
    perchable: Boolean(perchable),
    visual,
  };
}

function createParkMap() {
  const width = 46;
  const depth = 46;
  const hw = width / 2;
  const hd = depth / 2;
  const colliders = [
    // Perimeter hedges / low brick walls (non-perchable high barrier)
    makeBox('wall-n', 'wall', 0, -hd + 0.5, width, 1, 4.5, 0, false, { color: 0x4c6b45, kind: 'hedge' }),
    makeBox('wall-s', 'wall', 0, hd - 0.5, width, 1, 4.5, 0, false, { color: 0x4c6b45, kind: 'hedge' }),
    makeBox('wall-w', 'wall', -hw + 0.5, 0, 1, depth, 4.5, 0, false, { color: 0x4c6b45, kind: 'hedge' }),
    makeBox('wall-e', 'wall', hw - 0.5, 0, 1, depth, 4.5, 0, false, { color: 0x4c6b45, kind: 'hedge' }),

    // Central fountain (4 stone rim walls + water surface + pedestal)
    makeBox('fountain-rim-n', 'fountain_rim', 0, -3.46, 7.6, 0.68, 0.85, 0, true, { kind: 'fountain_rim_part' }),
    makeBox('fountain-rim-s', 'fountain_rim', 0, 3.46, 7.6, 0.68, 0.85, 0, true, { kind: 'fountain_rim_part' }),
    makeBox('fountain-rim-w', 'fountain_rim', -3.46, 0, 0.68, 6.24, 0.85, 0, true, { kind: 'fountain_rim_part' }),
    makeBox('fountain-rim-e', 'fountain_rim', 3.46, 0, 0.68, 6.24, 0.85, 0, true, { kind: 'fountain_rim_part' }),
    makeBox('fountain-water', 'fountain_water', 0, 0, 6.24, 6.24, 0.75, 0, true, { kind: 'fountain_water' }),
    makeBox('fountain-mid', 'fountain_pedestal', 0, 0, 2.4, 2.4, 2.4, 0, true, { kind: 'fountain_pedestal' }),

    // 4 park benches around plaza (perchable)
    makeBox('bench-n', 'bench', 0, -8.5, 3.4, 1.0, 0.68, 0, true, { kind: 'bench' }),
    makeBox('bench-s', 'bench', 0, 8.5, 3.4, 1.0, 0.68, 0, true, { kind: 'bench' }),
    makeBox('bench-w', 'bench', -8.5, 0, 1.0, 3.4, 0.68, 0, true, { kind: 'bench' }),
    makeBox('bench-e', 'bench', 8.5, 0, 1.0, 3.4, 0.68, 0, true, { kind: 'bench' }),

    // Corner benches
    makeBox('bench-nw', 'bench', -12.5, -11.5, 3.2, 1.0, 0.68, 0, true, { kind: 'bench' }),
    makeBox('bench-ne', 'bench', 12.5, -11.5, 3.2, 1.0, 0.68, 0, true, { kind: 'bench' }),
    makeBox('bench-sw', 'bench', -12.5, 11.5, 3.2, 1.0, 0.68, 0, true, { kind: 'bench' }),
    makeBox('bench-se', 'bench', 12.5, 11.5, 3.2, 1.0, 0.68, 0, true, { kind: 'bench' }),

    // Newsstand / Kiosk (perchable roof)
    makeBox('kiosk-nw', 'kiosk', -15, -6, 4.2, 3.2, 2.9, 0, true, { kind: 'kiosk', color: 0x3b6e5c }),
    makeBox('kiosk-se', 'kiosk', 15, 6, 4.2, 3.2, 2.9, 0, true, { kind: 'kiosk', color: 0x8b4c3d }),

    // Planter boxes (perchable ledges)
    makeBox('planter-1', 'planter', -6.5, -14.5, 3.8, 2.2, 0.72, 0, true, { kind: 'planter' }),
    makeBox('planter-2', 'planter', 6.5, -14.5, 3.8, 2.2, 0.72, 0, true, { kind: 'planter' }),
    makeBox('planter-3', 'planter', -6.5, 14.5, 3.8, 2.2, 0.72, 0, true, { kind: 'planter' }),
    makeBox('planter-4', 'planter', 6.5, 14.5, 3.8, 2.2, 0.72, 0, true, { kind: 'planter' }),

    // Tree trunks (blocking)
    makeBox('tree-1', 'trunk', -16, -16, 1.1, 1.1, 5.2, 0, false, { kind: 'tree' }),
    makeBox('tree-2', 'trunk', 16, -16, 1.1, 1.1, 5.2, 0, false, { kind: 'tree' }),
    makeBox('tree-3', 'trunk', -16, 16, 1.1, 1.1, 5.2, 0, false, { kind: 'tree' }),
    makeBox('tree-4', 'trunk', 16, 16, 1.1, 1.1, 5.2, 0, false, { kind: 'tree' }),
    makeBox('tree-5', 'trunk', 0, -18, 1.1, 1.1, 5.2, 0, false, { kind: 'tree' }),
    makeBox('tree-6', 'trunk', 0, 18, 1.1, 1.1, 5.2, 0, false, { kind: 'tree' }),

    // Street lamp posts
    makeBox('lamp-1', 'lamp', -5.6, -5.6, 0.45, 0.45, 4.4, 0, false, { kind: 'lamp' }),
    makeBox('lamp-2', 'lamp', 5.6, -5.6, 0.45, 0.45, 4.4, 0, false, { kind: 'lamp' }),
    makeBox('lamp-3', 'lamp', -5.6, 5.6, 0.45, 0.45, 4.4, 0, false, { kind: 'lamp' }),
    makeBox('lamp-4', 'lamp', 5.6, 5.6, 0.45, 0.45, 4.4, 0, false, { kind: 'lamp' }),
  ];

  const waypoints = [
    { x: -11, z: -4 }, { x: -11, z: 4 }, { x: 11, z: -4 }, { x: 11, z: 4 },
    { x: -5, z: -11 }, { x: 5, z: -11 }, { x: -5, z: 11 }, { x: 5, z: 11 },
    { x: -12, z: -15 }, { x: 12, z: -15 }, { x: -12, z: 15 }, { x: 12, z: 15 },
    { x: -18, z: 0 }, { x: 18, z: 0 }, { x: -18, z: -11 }, { x: 18, z: -11 },
    { x: -18, z: 11 }, { x: 18, z: 11 }, { x: -6, z: -19 }, { x: 6, z: -19 },
    { x: -6, z: 19 }, { x: 6, z: 19 }, { x: 0, z: -12 }, { x: 0, z: 12 },
    { x: -6, z: -3 }, { x: 6, z: 3 }, { x: -6, z: 3 }, { x: 6, z: -3 },
  ];

  const spawnPoints = waypoints.slice(0, 20).map((p) => ({ x: p.x, y: 0, z: p.z }));

  const crumbSpots = [
    { x: -5.2, y: 0, z: -2.2 }, { x: 5.2, y: 0, z: 2.2 }, { x: -5.2, y: 0, z: 2.2 }, { x: 5.2, y: 0, z: -2.2 },
    { x: -9.8, y: 0, z: -6.5 }, { x: 9.8, y: 0, z: -6.5 }, { x: -9.8, y: 0, z: 6.5 }, { x: 9.8, y: 0, z: 6.5 },
    { x: 0, y: 0, z: -11.5 }, { x: 0, y: 0, z: 11.5 }, { x: -12, y: 0, z: 0 }, { x: 12, y: 0, z: 0 },
    { x: -15, y: 0, z: -11.5 }, { x: 15, y: 0, z: -11.5 }, { x: -15, y: 0, z: 11.5 }, { x: 15, y: 0, z: 11.5 },
    { x: -3.5, y: 0, z: -16.8 }, { x: 3.5, y: 0, z: 16.8 }, { x: -18.5, y: 0, z: -2.5 }, { x: 18.5, y: 0, z: 2.5 },
    { x: 0, y: 0.85, z: 3.46 }, { x: -15, y: 2.9, z: -6 }, { x: 15, y: 2.9, z: 6 }, { x: 0, y: 0.68, z: -8.5 },
    { x: 0, y: 0.68, z: 8.5 }, { x: -12.5, y: 0.68, z: -11.5 },
  ];

  const missionSpots = [
    { id: 'pk-m1', label: 'Đài phun nước', x: 0, y: 0.85, z: -3.46 },
    { id: 'pk-m2', label: 'Mái sạp báo Tây', x: -15, y: 2.9, z: -6 },
    { id: 'pk-m3', label: 'Mái sạp báo Đông', x: 15, y: 2.9, z: 6 },
    { id: 'pk-m4', label: 'Ghế đá Bắc', x: 0, y: 0.68, z: -8.5 },
    { id: 'pk-m5', label: 'Bồn hoa Đông Nam', x: 6.5, y: 0.72, z: 14.5 },
    { id: 'pk-m6', label: 'Bồn hoa Tây Bắc', x: -6.5, y: 0.72, z: -14.5 },
    { id: 'pk-m7', label: 'Lối đi Nam', x: -9.5, y: 0, z: 18.5 },
    { id: 'pk-m8', label: 'Lối đi Bắc', x: 9.5, y: 0, z: -18.5 },
  ];

  return {
    id: PA_MAPS.PARK,
    name: 'Quảng Trường Công Viên',
    width,
    depth,
    maxHeight: 11,
    safeZoneStartRadius: 24,
    colliders,
    waypoints,
    spawnPoints,
    crumbSpots,
    missionSpots,
  };
}

function createRooftopMap() {
  const width = 48;
  const depth = 44;
  const hw = width / 2;
  const hd = depth / 2;
  const colliders = [
    // Parapet boundary walls
    makeBox('rt-wall-n', 'wall', 0, -hd + 0.5, width, 1, 3.8, 0, false, { kind: 'parapet' }),
    makeBox('rt-wall-s', 'wall', 0, hd - 0.5, width, 1, 3.8, 0, false, { kind: 'parapet' }),
    makeBox('rt-wall-w', 'wall', -hw + 0.5, 0, 1, depth, 3.8, 0, false, { kind: 'parapet' }),
    makeBox('rt-wall-e', 'wall', hw - 0.5, 0, 1, depth, 3.8, 0, false, { kind: 'parapet' }),

    // 3 elevated rooftop decks (with walk/flight channels between them)
    makeBox('deck-w', 'deck', -14.5, 0, 13, 30, 1.35, 0, true, { kind: 'roof_deck', color: 0x6f747a }),
    makeBox('deck-e', 'deck', 14.5, 0, 13, 30, 1.35, 0, true, { kind: 'roof_deck', color: 0x676d74 }),
    makeBox('deck-c', 'deck', 0, -8, 12, 11, 2.0, 0, true, { kind: 'roof_deck', color: 0x7a746e }),

    // Wooden bridges connecting decks (elevated with open underpass)
    makeBox('bridge-w', 'bridge', -7.0, -5.5, 2.0, 2.6, 0.2, 1.15, true, { kind: 'wood_bridge' }),
    makeBox('bridge-e', 'bridge', 7.0, -5.5, 2.0, 2.6, 0.2, 1.15, true, { kind: 'wood_bridge' }),
    makeBox('bridge-mid', 'bridge', 0, 6.5, 16.0, 2.8, 0.2, 1.15, true, { kind: 'wood_bridge' }),

    // AC units & vents (perchable!)
    makeBox('ac-w1', 'ac', -16, -7, 3.2, 2.2, 1.45, 1.35, true, { kind: 'ac_unit' }),
    makeBox('ac-w2', 'ac', -14, 7, 3.4, 2.4, 1.45, 1.35, true, { kind: 'ac_unit' }),
    makeBox('ac-e1', 'ac', 16, -6, 3.2, 2.2, 1.45, 1.35, true, { kind: 'ac_unit' }),
    makeBox('ac-e2', 'ac', 14, 8, 3.4, 2.4, 1.45, 1.35, true, { kind: 'ac_unit' }),

    // Water tower platform (center north high perch)
    makeBox('wt-base', 'water_tower', 0, -9, 3.8, 3.8, 2.8, 2.0, true, { kind: 'water_tower' }),

    // Lower alley crates & dumpsters
    makeBox('crate-1', 'crate', -4, 1.5, 2.6, 2.2, 1.15, 0, true, { kind: 'crate' }),
    makeBox('crate-2', 'crate', 4, 1.5, 2.6, 2.2, 1.15, 0, true, { kind: 'crate' }),
    makeBox('crate-3', 'crate', 0, 14, 3.6, 2.2, 1.0, 0, true, { kind: 'crate' }),
    makeBox('vent-1', 'vent', -11.5, 0, 2.0, 2.0, 1.1, 1.35, true, { kind: 'vent' }),
    makeBox('vent-2', 'vent', 11.5, 0, 2.0, 2.0, 1.1, 1.35, true, { kind: 'vent' }),
    makeBox('skylight', 'skylight', 0, -17.5, 8.0, 3.2, 0.9, 0, true, { kind: 'skylight' }),
  ];

  const waypoints = [
    { x: -14.5, z: -11 }, { x: -14.5, z: -2 }, { x: -14.5, z: 3 }, { x: -14.5, z: 12 },
    { x: 14.5, z: -11 }, { x: 14.5, z: -2 }, { x: 14.5, z: 3 }, { x: 14.5, z: 12 },
    { x: 0, z: -3.5 }, { x: 0, z: 10 }, { x: -4.5, z: 11 }, { x: 4.5, z: 11 },
    { x: -4.5, z: -1 }, { x: 4.5, z: -1 }, { x: 0, z: 17 }, { x: -9, z: 17 }, { x: 9, z: 17 },
    { x: -19, z: 0 }, { x: 19, z: 0 }, { x: -4, z: -15.5 }, { x: 4, z: -15.5 },
  ];

  const spawnPoints = [
    { x: -14.5, y: 1.35, z: -11 }, { x: -14.5, y: 1.35, z: 11 },
    { x: 14.5, y: 1.35, z: -11 }, { x: 14.5, y: 1.35, z: 11 },
    { x: -4, y: 0, z: 11.5 }, { x: 4, y: 0, z: 11.5 },
    { x: -4, y: 0, z: -1 }, { x: 4, y: 0, z: -1 },
    { x: 0, y: 0, z: 17 }, { x: 0, y: 2.0, z: -4.2 },
    { x: -18.5, y: 1.35, z: 0 }, { x: 18.5, y: 1.35, z: 0 },
  ];

  const crumbSpots = [
    { x: -13.5, y: 1.35, z: -10.5 }, { x: -18, y: 1.35, z: -3 }, { x: -18, y: 1.35, z: 6 },
    { x: -12, y: 1.35, z: 12 }, { x: 13.5, y: 1.35, z: -10.5 }, { x: 18, y: 1.35, z: -3 },
    { x: 18, y: 1.35, z: 6 }, { x: 12, y: 1.35, z: 12 }, { x: -7.2, y: 1.35, z: -5.5 },
    { x: 7.2, y: 1.35, z: -5.5 }, { x: 0, y: 1.35, z: 6.5 }, { x: -5, y: 0, z: 10 },
    { x: 5, y: 0, z: 10 }, { x: -5, y: 0, z: 16.5 }, { x: 5, y: 0, z: 16.5 },
    { x: 0, y: 0, z: 2.0 }, { x: 0, y: 0, z: 18.5 }, { x: -16, y: 2.8, z: -7 },
    { x: 16, y: 2.8, z: -6 }, { x: 0, y: 2.0, z: -4.5 }, { x: 0, y: 4.8, z: -9 },
    { x: -14, y: 2.8, z: 7 }, { x: 14, y: 2.8, z: 8 }, { x: 0, y: 0.9, z: -17.5 },
  ];

  const missionSpots = [
    { id: 'rt-m1', label: 'Đỉnh tháp nước', x: 0, y: 4.8, z: -9 },
    { id: 'rt-m2', label: 'Cục nóng Tây Bắc', x: -16, y: 2.8, z: -7 },
    { id: 'rt-m3', label: 'Cục nóng Đông Nam', x: 14, y: 2.8, z: 8 },
    { id: 'rt-m4', label: 'Cầu gỗ trung tâm', x: 0, y: 1.35, z: 6.5 },
    { id: 'rt-m5', label: 'Giếng trời phía Bắc', x: 0, y: 0.9, z: -17.5 },
    { id: 'rt-m6', label: 'Mái Tây phía Nam', x: -14.5, y: 1.35, z: 12.5 },
    { id: 'rt-m7', label: 'Mái Đông phía Bắc', x: 14.5, y: 1.35, z: -12 },
    { id: 'rt-m8', label: 'Thùng gỗ hẻm Nam', x: 0, y: 1.0, z: 14 },
  ];

  return {
    id: PA_MAPS.ROOFTOP,
    name: 'Sân Thượng Đô Thị',
    width,
    depth,
    maxHeight: 13,
    safeZoneStartRadius: 25,
    colliders,
    waypoints,
    spawnPoints,
    crumbSpots,
    missionSpots,
  };
}

function createStationMap() {
  const width = 50;
  const depth = 40;
  const hw = width / 2;
  const hd = depth / 2;
  const colliders = [
    // Station perimeter walls
    makeBox('st-wall-n', 'wall', 0, -hd + 0.5, width, 1, 5.5, 0, false, { kind: 'station_wall' }),
    makeBox('st-wall-s', 'wall', 0, hd - 0.5, width, 1, 5.5, 0, false, { kind: 'station_wall' }),
    makeBox('st-wall-w', 'wall', -hw + 0.5, 0, 1, depth, 5.5, 0, false, { kind: 'station_wall' }),
    makeBox('st-wall-e', 'wall', hw - 0.5, 0, 1, depth, 5.5, 0, false, { kind: 'station_wall' }),

    // Twin elevated platforms (north & south of central tracks)
    makeBox('plat-n', 'platform', 0, -11.5, 48, 12, 0.9, 0, true, { kind: 'platform' }),
    makeBox('plat-s', 'platform', 0, 11.5, 48, 12, 0.9, 0, true, { kind: 'platform' }),

    // Parked subway train cars in the middle (roof perchable!)
    makeBox('train-1', 'train', -11, 0, 12.5, 3.6, 2.9, 0, true, { kind: 'train', color: 0x2b5f8f }),
    makeBox('train-2', 'train', 3, 0, 12.5, 3.6, 2.9, 0, true, { kind: 'train', color: 0x2b5f8f }),
    makeBox('train-3', 'train', 16.5, 0, 10.5, 3.6, 2.9, 0, true, { kind: 'train', color: 0xc2493b }),

    // Overhead footbridge spanning across tracks (perchable!) + glass railings
    makeBox('overpass', 'bridge', -3.5, 0, 4.4, 24, 0.55, 3.8, true, { kind: 'overpass' }),
    makeBox('overpass-rail-w', 'railing', -5.62, 0, 0.16, 24, 0.94, 4.35, false, { kind: 'none' }),
    makeBox('overpass-rail-e', 'railing', -1.38, 0, 0.16, 24, 0.94, 4.35, false, { kind: 'none' }),
    // North staircase (5 walkable steps)
    makeBox('stair-n-1', 'step', -3.5, -11.16, 3.6, 0.68, 0.30, 0.9, true, { kind: 'step_block' }),
    makeBox('stair-n-2', 'step', -3.5, -10.48, 3.6, 0.68, 0.60, 0.9, true, { kind: 'step_block' }),
    makeBox('stair-n-3', 'step', -3.5, -9.80, 3.6, 0.68, 0.90, 0.9, true, { kind: 'step_block' }),
    makeBox('stair-n-4', 'step', -3.5, -9.12, 3.6, 0.68, 1.20, 0.9, true, { kind: 'step_block' }),
    makeBox('stair-n-5', 'step', -3.5, -8.44, 3.6, 0.68, 1.50, 0.9, true, { kind: 'step_block' }),
    // South staircase (5 walkable steps)
    makeBox('stair-s-1', 'step', -3.5, 11.16, 3.6, 0.68, 0.30, 0.9, true, { kind: 'step_block' }),
    makeBox('stair-s-2', 'step', -3.5, 10.48, 3.6, 0.68, 0.60, 0.9, true, { kind: 'step_block' }),
    makeBox('stair-s-3', 'step', -3.5, 9.80, 3.6, 0.68, 0.90, 0.9, true, { kind: 'step_block' }),
    makeBox('stair-s-4', 'step', -3.5, 9.12, 3.6, 0.68, 1.20, 0.9, true, { kind: 'step_block' }),
    makeBox('stair-s-5', 'step', -3.5, 8.44, 3.6, 0.68, 1.50, 0.9, true, { kind: 'step_block' }),

    // Station support columns (solid, non-perchable)
    makeBox('col-1', 'column', -16, -13, 0.9, 0.9, 6.2, 0.9, false, { kind: 'column' }),
    makeBox('col-2', 'column', 8, -13, 0.9, 0.9, 6.2, 0.9, false, { kind: 'column' }),
    makeBox('col-3', 'column', 18, -13, 0.9, 0.9, 6.2, 0.9, false, { kind: 'column' }),
    makeBox('col-4', 'column', -16, 13, 0.9, 0.9, 6.2, 0.9, false, { kind: 'column' }),
    makeBox('col-5', 'column', 8, 13, 0.9, 0.9, 6.2, 0.9, false, { kind: 'column' }),
    makeBox('col-6', 'column', 18, 13, 0.9, 0.9, 6.2, 0.9, false, { kind: 'column' }),

    // Benches & ticket kiosks on platforms
    makeBox('st-bench-1', 'bench', -11, -11, 3.4, 1.0, 0.68, 0.9, true, { kind: 'bench' }),
    makeBox('st-bench-2', 'bench', 12, -11, 3.4, 1.0, 0.68, 0.9, true, { kind: 'bench' }),
    makeBox('st-bench-3', 'bench', -11, 11, 3.4, 1.0, 0.68, 0.9, true, { kind: 'bench' }),
    makeBox('st-bench-4', 'bench', 12, 11, 3.4, 1.0, 0.68, 0.9, true, { kind: 'bench' }),
    makeBox('ticket-w', 'kiosk', -20, -14.5, 4.2, 2.8, 2.5, 0.9, true, { kind: 'kiosk', color: 0x3b5875 }),
    makeBox('ticket-e', 'kiosk', 20, 14.5, 4.2, 2.8, 2.5, 0.9, true, { kind: 'kiosk', color: 0x3b5875 }),
  ];

  const waypoints = [
    { x: -16, z: -8.5 }, { x: -8, z: -8.5 }, { x: 4, z: -8.5 }, { x: 14, z: -8.5 },
    { x: -16, z: 8.5 }, { x: -8, z: 8.5 }, { x: 4, z: 8.5 }, { x: 14, z: 8.5 },
    { x: -18, z: -15 }, { x: -6, z: -15.5 }, { x: 6, z: -15.5 }, { x: 18, z: -15 },
    { x: -18, z: 15 }, { x: -6, z: 15.5 }, { x: 6, z: 15.5 }, { x: 18, z: 15 },
    { x: -19, z: -4 }, { x: 10, z: -4 }, { x: -19, z: 4 }, { x: 10, z: 4 },
    { x: 3, z: 0 }, { x: -11, z: 0 },
  ];

  const spawnPoints = [
    { x: -18, y: 0.9, z: -9 }, { x: -10, y: 0.9, z: -14 }, { x: 4, y: 0.9, z: -9 }, { x: 15, y: 0.9, z: -9 },
    { x: -18, y: 0.9, z: 9 }, { x: -10, y: 0.9, z: 14 }, { x: 4, y: 0.9, z: 9 }, { x: 15, y: 0.9, z: 9 },
    { x: -20, y: 0, z: -3.5 }, { x: 10, y: 0, z: 3.5 }, { x: 20, y: 0.9, z: -14 }, { x: -20, y: 0.9, z: 14 },
  ];

  const crumbSpots = [
    { x: -14, y: 0.9, z: -7.5 }, { x: -6, y: 0.9, z: -7.5 }, { x: 6, y: 0.9, z: -7.5 }, { x: 16, y: 0.9, z: -7.5 },
    { x: -14, y: 0.9, z: 7.5 }, { x: -6, y: 0.9, z: 7.5 }, { x: 6, y: 0.9, z: 7.5 }, { x: 16, y: 0.9, z: 7.5 },
    { x: -10, y: 0.9, z: -15 }, { x: 2, y: 0.9, z: -15 }, { x: 14, y: 0.9, z: -15 },
    { x: -10, y: 0.9, z: 15 }, { x: 2, y: 0.9, z: 15 }, { x: 14, y: 0.9, z: 15 },
    { x: -19, y: 0, z: -4.2 }, { x: -19, y: 0, z: 4.2 }, { x: 10, y: 0, z: -4.2 }, { x: 10, y: 0, z: 4.2 },
    { x: -11, y: 2.9, z: 0 }, { x: 3, y: 2.9, z: 0 }, { x: 16.5, y: 2.9, z: 0 },
    { x: -3.5, y: 4.35, z: 0 }, { x: -11, y: 1.58, z: -11 }, { x: 12, y: 1.58, z: 11 },
  ];

  const missionSpots = [
    { id: 'st-m1', label: 'Nóc toa tàu Tây', x: -11, y: 2.9, z: 0 },
    { id: 'st-m2', label: 'Nóc toa tàu Đỏ', x: 16.5, y: 2.9, z: 0 },
    { id: 'st-m3', label: 'Cầu vượt trên cao', x: -3.5, y: 4.35, z: 0 },
    { id: 'st-m4', label: 'Mái quầy vé Tây', x: -20, y: 3.4, z: -14.5 },
    { id: 'st-m5', label: 'Mái quầy vé Đông', x: 20, y: 3.4, z: 14.5 },
    { id: 'st-m6', label: 'Ghế chờ ke Bắc', x: 12, y: 1.58, z: -11 },
    { id: 'st-m7', label: 'Ghế chờ ke Nam', x: -11, y: 1.58, z: 11 },
    { id: 'st-m8', label: 'Đường ray giữa', x: 10, y: 0, z: -3.8 },
  ];

  return {
    id: PA_MAPS.STATION,
    name: 'Sân Ga Tàu Điện',
    width,
    depth,
    maxHeight: 11,
    safeZoneStartRadius: 24,
    colliders,
    waypoints,
    spawnPoints,
    crumbSpots,
    missionSpots,
  };
}

const MAP_BUILDERS = {
  [PA_MAPS.PARK]: createParkMap,
  [PA_MAPS.ROOFTOP]: createRooftopMap,
  [PA_MAPS.STATION]: createStationMap,
};

function getMap(mapId) {
  const fn = MAP_BUILDERS[mapId] || MAP_BUILDERS[PA_MAPS.PARK];
  return fn();
}

const STEP_UP_HEIGHT = 0.42;
const AIR_LEDGE_TOLERANCE = 0.06;
const GROUND_SUPPORT_PAD = 0.14;

function getGroundHeightAt(map, x, z, currentY = 0, radius = PA_PHYSICS.BIRD_RADIUS, prevY = currentY, wasGrounded = false) {
  let maxSupport = 0;
  const pad = Math.min(GROUND_SUPPORT_PAD, radius * 0.4);
  const refY = Math.max(currentY, prevY);
  const stepTol = wasGrounded ? STEP_UP_HEIGHT : AIR_LEDGE_TOLERANCE;
  for (const c of map.colliders) {
    if (!c.perchable) continue;
    const minX = c.x - c.w / 2 - pad;
    const maxX = c.x + c.w / 2 + pad;
    const minZ = c.z - c.d / 2 - pad;
    const maxZ = c.z + c.d / 2 + pad;
    if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
      const topY = c.baseY + c.h;
      if (refY + stepTol >= topY && topY > maxSupport) {
        maxSupport = topY;
      }
    }
  }
  return maxSupport;
}

function resolveHorizontal(map, entity, nextX, nextZ, radius = PA_PHYSICS.BIRD_RADIUS) {
  let x = nextX;
  let z = nextZ;
  const hw = map.width / 2 - 1.2;
  const hd = map.depth / 2 - 1.2;
  x = Math.max(-hw, Math.min(hw, x));
  z = Math.max(-hd, Math.min(hd, z));

  const stepAllow = entity.grounded ? STEP_UP_HEIGHT : AIR_LEDGE_TOLERANCE;
  for (let pass = 0; pass < 3; pass += 1) {
    let pushed = false;
    for (const c of map.colliders) {
      const topY = c.baseY + c.h;
      const botY = c.baseY;
      // Ignore collider if entity is clearly above or below it
      if (c.perchable && entity.y + stepAllow >= topY) continue;
      if (entity.y + PA_PHYSICS.BIRD_HEIGHT <= botY + 0.02) continue;
      if (entity.y >= topY - 0.01) continue;

      const minX = c.x - c.w / 2 - radius;
      const maxX = c.x + c.w / 2 + radius;
      const minZ = c.z - c.d / 2 - radius;
      const maxZ = c.z + c.d / 2 + radius;

      if (x > minX && x < maxX && z > minZ && z < maxZ) {
        const dLeft = x - minX;
        const dRight = maxX - x;
        const dBack = z - minZ;
        const dFront = maxZ - z;
        const minPen = Math.min(dLeft, dRight, dBack, dFront);
        if (minPen === dLeft) x = minX;
        else if (minPen === dRight) x = maxX;
        else if (minPen === dBack) z = minZ;
        else z = maxZ;
        pushed = true;
      }
    }
    if (!pushed) break;
  }

  x = Math.max(-hw, Math.min(hw, x));
  z = Math.max(-hd, Math.min(hd, z));
  return { x, z };
}

function resolveCeiling(map, x, z, prevY, nextY, radius = PA_PHYSICS.BIRD_RADIUS) {
  const pad = radius * 0.85;
  let clampedY = nextY;
  let hitCeiling = false;
  for (const c of map.colliders) {
    if (c.baseY <= 0.05) continue;
    const minX = c.x - c.w / 2 - pad;
    const maxX = c.x + c.w / 2 + pad;
    const minZ = c.z - c.d / 2 - pad;
    const maxZ = c.z + c.d / 2 + pad;
    if (x > minX && x < maxX && z > minZ && z < maxZ) {
      if (prevY + PA_PHYSICS.BIRD_HEIGHT <= c.baseY + 0.06 && clampedY + PA_PHYSICS.BIRD_HEIGHT > c.baseY) {
        clampedY = Math.max(0, c.baseY - PA_PHYSICS.BIRD_HEIGHT);
        hitCeiling = true;
      }
    }
  }
  return { y: clampedY, hitCeiling };
}

function resolveMovement(map, entity, dx, dz, dt, { isFlying = false } = {}) {
  const prevY = entity.y || 0;
  const wasGrounded = Boolean(entity.grounded);
  const stepX = entity.x + dx * dt;
  const stepZ = entity.z + dz * dt;
  const res = resolveHorizontal(map, entity, stepX, stepZ);
  entity.x = res.x;
  entity.z = res.z;

  // Vertical integration
  if (isFlying) {
    entity.vy = Math.min(PA_PHYSICS.FLY_ASCEND_VEL, (entity.vy || 0) + 18 * dt);
  } else {
    entity.vy = Math.max(PA_PHYSICS.MAX_FALL_VEL, (entity.vy || 0) - PA_PHYSICS.GRAVITY * dt);
  }

  let nextY = prevY + entity.vy * dt;
  if (nextY > prevY) {
    const ceil = resolveCeiling(map, entity.x, entity.z, prevY, nextY);
    if (ceil.hitCeiling) {
      nextY = ceil.y;
      entity.vy = 0;
    }
  }

  const groundY = getGroundHeightAt(map, entity.x, entity.z, nextY, PA_PHYSICS.BIRD_RADIUS, prevY, wasGrounded);
  if (nextY <= groundY) {
    entity.y = groundY;
    entity.vy = 0;
    entity.grounded = true;
  } else {
    entity.y = nextY;
    entity.grounded = false;
    if (entity.y < prevY) {
      const safe = resolveHorizontal(map, entity, entity.x, entity.z);
      entity.x = safe.x;
      entity.z = safe.z;
    }
  }

  if (entity.y > map.maxHeight) {
    entity.y = map.maxHeight;
    if (entity.vy > 0) entity.vy = 0;
  }
}

/**
 * Ray vs solid AABB collider slab intersection. Returns nearest hit distance <= maxDist or null.
 */
function raycastWorld(map, origin, dir, maxDist) {
  let nearest = null;
  for (const c of map.colliders) {
    const minX = c.x - c.w / 2;
    const maxX = c.x + c.w / 2;
    const minY = c.baseY;
    const maxY = c.baseY + c.h;
    const minZ = c.z - c.d / 2;
    const maxZ = c.z + c.d / 2;

    let tmin = -Infinity;
    let tmax = Infinity;

    const axes = [
      [origin.x, dir.x, minX, maxX],
      [origin.y, dir.y, minY, maxY],
      [origin.z, dir.z, minZ, maxZ],
    ];
    let hit = true;
    for (let i = 0; i < 3; i += 1) {
      const [o, d, bMin, bMax] = axes[i];
      if (Math.abs(d) < 1e-8) {
        if (o < bMin || o > bMax) {
          hit = false;
          break;
        }
      } else {
        let t1 = (bMin - o) / d;
        let t2 = (bMax - o) / d;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) {
          hit = false;
          break;
        }
      }
    }
    if (!hit) continue;
    const t = tmin >= 0 ? tmin : tmax >= 0 ? tmax : null;
    if (t !== null && t >= 0 && t <= maxDist && (nearest === null || t < nearest)) {
      nearest = t;
    }
  }
  return nearest;
}

/**
 * Ray vs sphere intersection for pigeon hit testing.
 */
function raySphereHit(origin, dir, center, radius, maxDist) {
  const ocX = origin.x - center.x;
  const ocY = origin.y - center.y;
  const ocZ = origin.z - center.z;
  const b = ocX * dir.x + ocY * dir.y + ocZ * dir.z;
  const c = ocX * ocX + ocY * ocY + ocZ * ocZ - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  const t = -b - sq;
  if (t >= 0 && t <= maxDist) return t;
  const t2 = -b + sq;
  if (t2 >= 0 && t2 <= maxDist) return t2;
  return null;
}

function isInsideSolidCollider(map, x, y, z, pad = 0.45) {
  for (const c of map.colliders || []) {
    if (
      x >= c.x - c.w / 2 - pad &&
      x <= c.x + c.w / 2 + pad &&
      z >= c.z - c.d / 2 - pad &&
      z <= c.z + c.d / 2 + pad &&
      y >= c.baseY - 0.05 &&
      y < c.baseY + c.h - 0.02
    ) {
      return true;
    }
  }
  return false;
}

const CRATE_AVOID_TYPES = new Set([
  'fountain_rim',
  'fountain_water',
  'fountain_pedestal',
  'planter',
  'bench',
  'skylight',
  'water_tower',
  'ac',
  'vent',
  'step',
  'railing',
]);

function pickRandomCratePosition(map) {
  const hw = map.width / 2 - 2.4;
  const hd = map.depth / 2 - 2.4;

  for (let attempt = 0; attempt < 40; attempt += 1) {
    const x = (Math.random() * 2 - 1) * hw;
    const z = (Math.random() * 2 - 1) * hd;
    let rejected = false;
    let supportY = 0;

    for (const c of map.colliders || []) {
      const halfW = c.w / 2;
      const halfD = c.d / 2;
      const dx = Math.abs(x - c.x);
      const dz = Math.abs(z - c.z);

      if (!c.perchable || CRATE_AVOID_TYPES.has(c.type)) {
        if (dx <= halfW + 0.7 && dz <= halfD + 0.7) {
          rejected = true;
          break;
        }
        continue;
      }

      // Perchable flat surface (deck, platform, kiosk, train, bridge, crate)
      const innerOk = dx <= Math.max(0, halfW - 0.45) && dz <= Math.max(0, halfD - 0.45);
      const outerPad = dx <= halfW + 0.65 && dz <= halfD + 0.65;
      if (innerOk) {
        const topY = c.baseY + c.h;
        if (topY > supportY) supportY = topY;
      } else if (outerPad) {
        // Avoid spawning right on the edge/lip where the crate can clip into a wall
        rejected = true;
        break;
      }
    }

    if (rejected) continue;
    if (isInsideSolidCollider(map, x, supportY, z, 0.42)) continue;

    return {
      x: Number(x.toFixed(2)),
      y: Number(supportY.toFixed(2)),
      z: Number(z.toFixed(2)),
    };
  }

  const spawns = map.spawnPoints || [];
  const sp = spawns.length > 0 ? spawns[Math.floor(Math.random() * spawns.length)] : { x: 0, y: 0, z: 0 };
  const safeY = getGroundHeightAt(map, sp.x, sp.z, map.maxHeight);
  return {
    x: Number(sp.x.toFixed(2)),
    y: Number(safeY.toFixed(2)),
    z: Number(sp.z.toFixed(2)),
  };
}

function pickRandomCrumbPosition(map) {
  const perchables = map.colliders.filter(
    (c) => c.perchable && c.type !== 'fountain_pedestal' && c.type !== 'fountain_water' && c.type !== 'railing',
  );
  if (perchables.length > 0 && Math.random() < 0.25) {
    const p = perchables[Math.floor(Math.random() * perchables.length)];
    const padX = Math.min(0.45, p.w * 0.22);
    const padZ = Math.min(0.45, p.d * 0.22);
    const x = p.x + (Math.random() - 0.5) * Math.max(0.2, p.w - padX * 2);
    const z = p.z + (Math.random() - 0.5) * Math.max(0.2, p.d - padZ * 2);
    const y = getGroundHeightAt(map, x, z, map.maxHeight);
    if (!isInsideSolidCollider(map, x, y, z, 0.25)) {
      return {
        x: Number(x.toFixed(2)),
        y: Number(y.toFixed(2)),
        z: Number(z.toFixed(2)),
      };
    }
  }

  const hw = map.width / 2 - 2.0;
  const hd = map.depth / 2 - 2.0;
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const x = (Math.random() * 2 - 1) * hw;
    const z = (Math.random() * 2 - 1) * hd;
    let blocked = false;
    for (const c of map.colliders) {
      if (c.perchable) continue;
      const minX = c.x - c.w / 2 - 0.55;
      const maxX = c.x + c.w / 2 + 0.55;
      const minZ = c.z - c.d / 2 - 0.55;
      const maxZ = c.z + c.d / 2 + 0.55;
      if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
        blocked = true;
        break;
      }
    }
    if (!blocked) {
      const y = getGroundHeightAt(map, x, z, map.maxHeight);
      if (!isInsideSolidCollider(map, x, y, z, 0.25)) {
        return {
          x: Number(x.toFixed(2)),
          y: Number(y.toFixed(2)),
          z: Number(z.toFixed(2)),
        };
      }
    }
  }

  const fallback = map.crumbSpots[Math.floor(Math.random() * map.crumbSpots.length)] || { x: 0, y: 0, z: 0 };
  return { x: fallback.x, y: fallback.y, z: fallback.z };
}

function isUnderOverheadCover(map, x, y, z) {
  for (const c of map.colliders || []) {
    if (
      c.baseY >= y + PA_PHYSICS.BIRD_HEIGHT &&
      x >= c.x - c.w / 2 &&
      x <= c.x + c.w / 2 &&
      z >= c.z - c.d / 2 &&
      z <= c.z + c.d / 2
    ) {
      return true;
    }
    if (
      c.visual &&
      c.visual.kind === 'tree' &&
      y < 3.6 &&
      Math.hypot(x - c.x, z - c.z) <= 2.5
    ) {
      return true;
    }
  }
  return false;
}

module.exports = {
  getMap,
  getGroundHeightAt,
  resolveHorizontal,
  resolveCeiling,
  resolveMovement,
  raycastWorld,
  raySphereHit,
  pickRandomCrumbPosition,
  pickRandomCratePosition,
  isInsideSolidCollider,
  isUnderOverheadCover,
};
