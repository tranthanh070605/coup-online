(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.FigureMeOutMaps = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const ARENA_W = 44;
  const ARENA_D = 44;
  const HALF_W = ARENA_W / 2;
  const HALF_D = ARENA_D / 2;
  const STEP_UP_HEIGHT = 0.42;

  function makeBox(x, z, w, d, h, kind, color, extra = null) {
    const c = { x, y: 0, z, w, h, d, kind, color };
    if (extra) Object.assign(c, extra);
    return c;
  }

  // ---- Map 1: Office Maze (Văn Phòng Mê Cung) ----
  function buildOfficeMap() {
    const colliders = [
      // Four corner meeting rooms (tall walls h=3.2m with wide doorways)
      makeBox(-14, -10.5, 9, 0.5, 3.2, 'wall', '#cbd5e1'),
      makeBox(-9.75, -14.5, 0.5, 4.5, 3.2, 'wall', '#cbd5e1'),
      makeBox(14, -10.5, 9, 0.5, 3.2, 'wall', '#cbd5e1'),
      makeBox(9.75, -14.5, 0.5, 4.5, 3.2, 'wall', '#cbd5e1'),
      makeBox(-14, 10.5, 9, 0.5, 3.2, 'wall', '#cbd5e1'),
      makeBox(-9.75, 14.5, 0.5, 4.5, 3.2, 'wall', '#cbd5e1'),
      makeBox(14, 10.5, 9, 0.5, 3.2, 'wall', '#cbd5e1'),
      makeBox(9.75, 14.5, 0.5, 4.5, 3.2, 'wall', '#cbd5e1'),

      // Central atrium pillars
      makeBox(-3.6, -3.6, 0.9, 0.9, 3.6, 'pillar', '#64748b'),
      makeBox(3.6, -3.6, 0.9, 0.9, 3.6, 'pillar', '#64748b'),
      makeBox(-3.6, 3.6, 0.9, 0.9, 3.6, 'pillar', '#64748b'),
      makeBox(3.6, 3.6, 0.9, 0.9, 3.6, 'pillar', '#64748b'),

      // Central reception desk (h=1.25m: crouch hides forehead completely, standing exposes!)
      makeBox(0, 0, 3.2, 1.4, 1.25, 'desk', '#92400e', { walkTop: true }),

      // Cubicle partitions (h=1.35m: key tactical crouch cover)
      makeBox(-6.5, -6.5, 3.8, 0.4, 1.35, 'cubicle', '#0ea5e9', { walkTop: true }),
      makeBox(-6.5, -3.5, 0.4, 3.4, 1.35, 'cubicle', '#0ea5e9', { walkTop: true }),
      makeBox(6.5, -6.5, 3.8, 0.4, 1.35, 'cubicle', '#14b8a6', { walkTop: true }),
      makeBox(6.5, -3.5, 0.4, 3.4, 1.35, 'cubicle', '#14b8a6', { walkTop: true }),
      makeBox(-6.5, 6.5, 3.8, 0.4, 1.35, 'cubicle', '#f59e0b', { walkTop: true }),
      makeBox(-6.5, 3.5, 0.4, 3.4, 1.35, 'cubicle', '#f59e0b', { walkTop: true }),
      makeBox(6.5, 6.5, 3.8, 0.4, 1.35, 'cubicle', '#6366f1', { walkTop: true }),
      makeBox(6.5, 3.5, 0.4, 3.4, 1.35, 'cubicle', '#6366f1', { walkTop: true }),

      // Outer corridor dividers (h=1.32m crouch cover)
      makeBox(0, -11.5, 5.4, 0.45, 1.32, 'cubicle', '#64748b', { walkTop: true }),
      makeBox(0, 11.5, 5.4, 0.45, 1.32, 'cubicle', '#64748b', { walkTop: true }),
      makeBox(-12.5, 0, 0.45, 5.4, 1.32, 'cubicle', '#64748b', { walkTop: true }),
      makeBox(12.5, 0, 0.45, 5.4, 1.32, 'cubicle', '#64748b', { walkTop: true }),

      // Corner conference tables (h=1.22m crouch cover)
      makeBox(-15.5, -15.5, 3.4, 1.8, 1.22, 'desk', '#78350f', { walkTop: true }),
      makeBox(15.5, -15.5, 3.4, 1.8, 1.22, 'desk', '#78350f', { walkTop: true }),
      makeBox(-15.5, 15.5, 3.4, 1.8, 1.22, 'desk', '#78350f', { walkTop: true }),
      makeBox(15.5, 15.5, 3.4, 1.8, 1.22, 'desk', '#78350f', { walkTop: true }),

      // Filing cabinets (tall blockers near side corridors)
      makeBox(-18.5, -3.5, 1.4, 2.8, 2.2, 'cabinet', '#475569'),
      makeBox(18.5, 3.5, 1.4, 2.8, 2.2, 'cabinet', '#475569'),
      makeBox(3.5, -18.5, 2.8, 1.4, 2.2, 'cabinet', '#475569'),
      makeBox(-3.5, 18.5, 2.8, 1.4, 2.2, 'cabinet', '#475569'),
    ];

    const spawns = [
      { x: -18, y: 0, z: -19, yaw: 0.78 },
      { x: 18, y: 0, z: -19, yaw: -0.78 },
      { x: -18, y: 0, z: 19, yaw: 2.35 },
      { x: 18, y: 0, z: 19, yaw: -2.35 },
      { x: 0, y: 0, z: -16, yaw: 0 },
      { x: 0, y: 0, z: 16, yaw: Math.PI },
      { x: -16, y: 0, z: 0, yaw: Math.PI / 2 },
      { x: 16, y: 0, z: 0, yaw: -Math.PI / 2 },
      { x: -12, y: 0, z: -6, yaw: 1.1 },
      { x: 12, y: 0, z: -6, yaw: -1.1 },
      { x: -12, y: 0, z: 6, yaw: 2.0 },
      { x: 12, y: 0, z: 6, yaw: -2.0 },
    ];

    const crateSpots = [
      { x: 0, y: 0, z: -6.5 },
      { x: 0, y: 0, z: 6.5 },
      { x: -9.5, y: 0, z: 0 },
      { x: 9.5, y: 0, z: 0 },
      { x: -15.5, y: 0, z: -12.8 },
      { x: 15.5, y: 0, z: -12.8 },
      { x: -15.5, y: 0, z: 12.8 },
      { x: 15.5, y: 0, z: 12.8 },
    ];

    const waypoints = [
      { x: 0, z: -6.5 }, { x: 0, z: 6.5 }, { x: -9.5, z: 0 }, { x: 9.5, z: 0 },
      { x: -6, z: -15 }, { x: 6, z: -15 }, { x: -6, z: 15 }, { x: 6, z: 15 },
      { x: -16, z: -6 }, { x: 16, z: -6 }, { x: -16, z: 6 }, { x: 16, z: 6 },
      { x: -2.5, z: -2.5 }, { x: 2.5, z: -2.5 }, { x: -2.5, z: 2.5 }, { x: 2.5, z: 2.5 },
      { x: -14, z: -18.5 }, { x: 14, z: 18.5 }, { x: 14, z: -18.5 }, { x: -14, z: 18.5 },
    ];

    return {
      id: 'office',
      name: 'Văn Phòng Mê Cung',
      shortName: 'Văn Phòng',
      icon: '🏢',
      width: ARENA_W,
      depth: ARENA_D,
      skyColor: '#dbeafe',
      fogColor: '#cbd5e1',
      floorColor: '#e2e8f0',
      wallColor: '#94a3b8',
      ambientHex: '#f8fafc',
      ambientIntensity: 0.72,
      sunHex: '#fff7ed',
      sunIntensity: 0.85,
      isNight: false,
      colliders,
      spawns,
      crateSpots,
      waypoints,
    };
  }

  // ---- Map 2: Container Warehouse (Bãi Container) ----
  function buildWarehouseMap() {
    const colliders = [
      // Central elevated observation deck (y=0..2.0m, walkable top!)
      makeBox(0, 0, 7.2, 7.2, 2.0, 'platform', '#64748b', { walkTop: true }),
      // North ramp leading UP southward onto central platform (from z=-8.6 y=0 to z=-3.6 y=2.0)
      makeBox(0, -6.1, 3.0, 5.0, 2.0, 'ramp', '#475569', { ramp: 'north', walkTop: true }),
      // South ramp leading UP northward onto central platform (from z=8.6 y=0 to z=3.6 y=2.0)
      makeBox(0, 6.1, 3.0, 5.0, 2.0, 'ramp', '#475569', { ramp: 'south', walkTop: true }),

      // Large shipping containers (h=2.8m)
      makeBox(-12.5, -10, 6.2, 2.6, 2.8, 'container', '#dc2626'),
      makeBox(12.5, -10, 6.2, 2.6, 2.8, 'container', '#2563eb'),
      makeBox(-12.5, 10, 6.2, 2.6, 2.8, 'container', '#d97706'),
      makeBox(12.5, 10, 6.2, 6.2, 2.8, 'container', '#0d9488'),

      // Flank containers rotated lengthwise
      makeBox(-16.5, 0, 2.6, 6.4, 2.8, 'container', '#0f766e'),
      makeBox(16.5, 0, 2.6, 6.4, 2.8, 'container', '#b91c1c'),

      // Stacked high containers near corners
      makeBox(-14.5, -17.5, 5.8, 2.5, 2.8, 'container', '#1d4ed8'),
      makeBox(-14.5, -17.5, 5.8, 2.5, 2.6, 'container', '#f59e0b', { y: 2.8 }),
      makeBox(14.5, 17.5, 5.8, 2.5, 2.8, 'container', '#be123c'),
      makeBox(14.5, 17.5, 5.8, 2.5, 2.6, 'container', '#0284c7', { y: 2.8 }),

      // Low wooden cover crates (h=1.25m crouch cover)
      makeBox(-7.2, -3.8, 1.8, 1.8, 1.25, 'crate', '#a16207', { walkTop: true }),
      makeBox(7.2, -3.8, 1.8, 1.8, 1.25, 'crate', '#a16207', { walkTop: true }),
      makeBox(-7.2, 3.8, 1.8, 1.8, 1.25, 'crate', '#a16207', { walkTop: true }),
      makeBox(7.2, 3.8, 1.8, 1.8, 1.25, 'crate', '#a16207', { walkTop: true }),
      makeBox(0, -14.5, 2.6, 1.6, 1.25, 'crate', '#b45309', { walkTop: true }),
      makeBox(0, 14.5, 2.6, 1.6, 1.25, 'crate', '#b45309', { walkTop: true }),
      makeBox(-11.5, 0, 1.8, 2.4, 1.25, 'crate', '#92400e', { walkTop: true }),
      makeBox(11.5, 0, 1.8, 2.4, 1.25, 'crate', '#92400e', { walkTop: true }),
      makeBox(13.5, -16.5, 2.2, 2.2, 1.25, 'crate', '#a16207', { walkTop: true }),
      makeBox(-13.5, 16.5, 2.2, 2.2, 1.25, 'crate', '#a16207', { walkTop: true }),
    ];

    const spawns = [
      { x: -19, y: 0, z: -13, yaw: 1.0 },
      { x: 19, y: 0, z: -13, yaw: -1.0 },
      { x: -19, y: 0, z: 13, yaw: 2.1 },
      { x: 19, y: 0, z: 13, yaw: -2.1 },
      { x: -5, y: 0, z: -18, yaw: 0.2 },
      { x: 5, y: 0, z: -18, yaw: -0.2 },
      { x: -5, y: 0, z: 18, yaw: Math.PI - 0.2 },
      { x: 5, y: 0, z: 18, yaw: Math.PI + 0.2 },
      { x: -12, y: 0, z: -5, yaw: 1.3 },
      { x: 12, y: 0, z: -5, yaw: -1.3 },
      { x: -12, y: 0, z: 5, yaw: 1.85 },
      { x: 12, y: 0, z: 5, yaw: -1.85 },
    ];

    const crateSpots = [
      { x: 0, y: 2.0, z: 0 },
      { x: -8.5, y: 0, z: 0 },
      { x: 8.5, y: 0, z: 0 },
      { x: -6.5, y: 0, z: -12 },
      { x: 6.5, y: 0, z: -12 },
      { x: -6.5, y: 0, z: 12 },
      { x: 6.5, y: 0, z: 12 },
      { x: 0, y: 0, z: -18 },
      { x: 0, y: 0, z: 18 },
    ];

    const waypoints = [
      { x: 0, z: -11 }, { x: 0, z: 11 }, { x: -8.5, z: 0 }, { x: 8.5, z: 0 },
      { x: -6.5, z: -14 }, { x: 6.5, z: -14 }, { x: -6.5, z: 14 }, { x: 6.5, z: 14 },
      { x: -18.5, z: -7 }, { x: 18.5, z: -7 }, { x: -18.5, z: 7 }, { x: 18.5, z: 7 },
      { x: 0, z: 0 }, { x: -10.5, z: -6 }, { x: 10.5, z: -6 },
      { x: -10.5, z: 6 }, { x: 10.5, z: 6 }, { x: 0, z: -18 }, { x: 0, z: 18 },
    ];

    return {
      id: 'warehouse',
      name: 'Bãi Container',
      shortName: 'Container',
      icon: '📦',
      width: ARENA_W,
      depth: ARENA_D,
      skyColor: '#fed7aa',
      fogColor: '#d6d3d1',
      floorColor: '#78716c',
      wallColor: '#57534e',
      ambientHex: '#fef3c7',
      ambientIntensity: 0.68,
      sunHex: '#ffedd5',
      sunIntensity: 0.95,
      isNight: false,
      colliders,
      spawns,
      crateSpots,
      waypoints,
    };
  }

  // ---- Map 3: Neon Plaza (Quảng Trường Neon) ----
  function buildPlazaMap() {
    const colliders = [
      // Central fountain rim (h=1.18m crouch cover) + neon obelisk spire
      makeBox(0, 0, 2.0, 2.0, 4.4, 'neon_spire', '#38bdf8'),
      makeBox(0, -3.1, 6.2, 0.7, 1.18, 'planter', '#0ea5e9', { walkTop: true }),
      makeBox(0, 3.1, 6.2, 0.7, 1.18, 'planter', '#0ea5e9', { walkTop: true }),
      makeBox(-3.1, 0, 0.7, 5.5, 1.18, 'planter', '#ec4899', { walkTop: true }),
      makeBox(3.1, 0, 0.7, 5.5, 1.18, 'planter', '#ec4899', { walkTop: true }),

      // 4 Neon corner kiosks (h=3.0m)
      makeBox(-12.5, -12.5, 4.2, 4.2, 3.0, 'kiosk', '#4c1d95'),
      makeBox(12.5, -12.5, 4.2, 4.2, 3.0, 'kiosk', '#831843'),
      makeBox(-12.5, 12.5, 4.2, 4.2, 3.0, 'kiosk', '#1e3a8a'),
      makeBox(12.5, 12.5, 4.2, 4.2, 3.0, 'kiosk', '#134e4a'),

      // Glowing light pillars
      makeBox(-7.8, 0, 1.1, 1.1, 4.2, 'neon_pillar', '#a855f7'),
      makeBox(7.8, 0, 1.1, 1.1, 4.2, 'neon_pillar', '#22d3ee'),
      makeBox(0, -7.8, 1.1, 1.1, 4.2, 'neon_pillar', '#f43f5e'),
      makeBox(0, 7.8, 1.1, 1.1, 4.2, 'neon_pillar', '#10b981'),

      // Low neon planter benches (h=1.22m crouch cover)
      makeBox(-11.5, -4.2, 3.6, 1.0, 1.22, 'planter', '#2dd4bf', { walkTop: true }),
      makeBox(11.5, -4.2, 3.6, 1.0, 1.22, 'planter', '#2dd4bf', { walkTop: true }),
      makeBox(-11.5, 4.2, 3.6, 1.0, 1.22, 'planter', '#f472b6', { walkTop: true }),
      makeBox(11.5, 4.2, 3.6, 1.0, 1.22, 'planter', '#f472b6', { walkTop: true }),
      makeBox(-4.2, -13.5, 1.0, 3.8, 1.22, 'planter', '#facc15', { walkTop: true }),
      makeBox(4.2, -13.5, 1.0, 3.8, 1.22, 'planter', '#facc15', { walkTop: true }),
      makeBox(-4.2, 13.5, 1.0, 3.8, 1.22, 'planter', '#818cf8', { walkTop: true }),
      makeBox(4.2, 13.5, 1.0, 3.8, 1.22, 'planter', '#818cf8', { walkTop: true }),
    ];

    const spawns = [
      { x: -18, y: 0, z: -18, yaw: 0.78 },
      { x: 18, y: 0, z: -18, yaw: -0.78 },
      { x: -18, y: 0, z: 18, yaw: 2.35 },
      { x: 18, y: 0, z: 18, yaw: -2.35 },
      { x: 0, y: 0, z: -18, yaw: 0 },
      { x: 0, y: 0, z: 18, yaw: Math.PI },
      { x: -18, y: 0, z: 0, yaw: Math.PI / 2 },
      { x: 18, y: 0, z: 0, yaw: -Math.PI / 2 },
      { x: -7, y: 0, z: -8, yaw: 0.6 },
      { x: 7, y: 0, z: -8, yaw: -0.6 },
      { x: -7, y: 0, z: 8, yaw: 2.5 },
      { x: 7, y: 0, z: 8, yaw: -2.5 },
    ];

    const crateSpots = [
      { x: -5.5, y: 0, z: 0 },
      { x: 5.5, y: 0, z: 0 },
      { x: 0, y: 0, z: -5.5 },
      { x: 0, y: 0, z: 5.5 },
      { x: -16.5, y: 0, z: -7.5 },
      { x: 16.5, y: 0, z: -7.5 },
      { x: -16.5, y: 0, z: 7.5 },
      { x: 16.5, y: 0, z: 7.5 },
    ];

    const waypoints = [
      { x: -5.5, z: 0 }, { x: 5.5, z: 0 }, { x: 0, z: -5.5 }, { x: 0, z: 5.5 },
      { x: -10, z: -1 }, { x: 10, z: -1 }, { x: -7.5, z: -8.5 }, { x: 7.5, z: -8.5 },
      { x: -7.5, z: 8.5 }, { x: 7.5, z: 8.5 }, { x: -17, z: -8 }, { x: 17, z: -8 },
      { x: -17, z: 8 }, { x: 17, z: 8 }, { x: 0, z: -16 }, { x: 0, z: 16 },
      { x: -16, z: 0 }, { x: 16, z: 0 },
    ];

    return {
      id: 'plaza',
      name: 'Quảng Trường Neon',
      shortName: 'Neon',
      icon: '🌃',
      width: ARENA_W,
      depth: ARENA_D,
      skyColor: '#0f172a',
      fogColor: '#111827',
      floorColor: '#1e293b',
      wallColor: '#334155',
      ambientHex: '#94a3b8',
      ambientIntensity: 0.65,
      sunHex: '#e0f2fe',
      sunIntensity: 0.65,
      isNight: true,
      colliders,
      spawns,
      crateSpots,
      waypoints,
    };
  }

  // ---- Map 4 (Flagship): Santorini Plaza & Museum (Đảo Santorini) ----
  function buildSantoriniMap() {
    const W = 46;
    const D = 46;
    const colliders = [
      // Center Plaza: Turquoise Fountain (h=1.18m crouch/prone cover rim + central spire h=2.4m)
      makeBox(0, 0, 1.3, 1.3, 2.4, 'fountain_spire', '#38bdf8'),
      makeBox(0, -3.1, 6.6, 0.7, 1.18, 'fountain_rim', '#f8fafc', { walkTop: true }),
      makeBox(0, 3.1, 6.6, 0.7, 1.18, 'fountain_rim', '#f8fafc', { walkTop: true }),
      makeBox(-3.1, 0, 0.7, 5.5, 1.18, 'fountain_rim', '#f8fafc', { walkTop: true }),
      makeBox(3.1, 0, 0.7, 5.5, 1.18, 'fountain_rim', '#f8fafc', { walkTop: true }),

      // 4 Cafe stalls surrounding center plaza (striped blue/white awnings rendered in 3D!)
      makeBox(-6.6, -6.6, 2.6, 1.2, 1.25, 'cafe_stall', '#f1f5f9', { walkTop: true }),
      makeBox(6.6, -6.6, 2.6, 1.2, 1.25, 'cafe_stall', '#f1f5f9', { walkTop: true }),
      makeBox(-6.6, 6.6, 2.6, 1.2, 1.25, 'cafe_stall', '#f1f5f9', { walkTop: true }),
      makeBox(6.6, 6.6, 2.6, 1.2, 1.25, 'cafe_stall', '#f1f5f9', { walkTop: true }),

      // West Lane: Antiquities Museum Gallery (marble pillars + limestone walls + statue pedestals)
      makeBox(-12.5, -6.5, 0.95, 0.95, 3.8, 'marble_pillar', '#f8fafc'),
      makeBox(-12.5, 0, 0.95, 0.95, 3.8, 'marble_pillar', '#f8fafc'),
      makeBox(-12.5, 6.5, 0.95, 0.95, 3.8, 'marble_pillar', '#f8fafc'),
      makeBox(-17.8, -6.5, 0.95, 0.95, 3.8, 'marble_pillar', '#f8fafc'),
      makeBox(-17.8, 0, 0.95, 0.95, 3.8, 'marble_pillar', '#f8fafc'),
      makeBox(-17.8, 6.5, 0.95, 0.95, 3.8, 'marble_pillar', '#f8fafc'),

      makeBox(-15.2, -13.0, 7.6, 0.7, 3.4, 'limestone_wall', '#f1f5f9'),
      makeBox(-15.2, 13.0, 7.6, 0.7, 3.4, 'limestone_wall', '#f1f5f9'),

      // Museum statue pedestals (h=1.25m crouch cover, topped with low-poly busts in 3D!)
      makeBox(-15.1, -3.2, 1.35, 1.35, 1.25, 'pedestal', '#e2e8f0', { walkTop: true }),
      makeBox(-15.1, 3.2, 1.35, 1.35, 1.25, 'pedestal', '#e2e8f0', { walkTop: true }),
      makeBox(-10.2, 0, 1.3, 1.3, 1.25, 'pedestal', '#e2e8f0', { walkTop: true }),

      // East Lane: Elevated Bell Tower Terrace (y=0..2.0m, walkable deck + 2 stone ramps!)
      makeBox(13.5, 0, 7.4, 10.0, 2.0, 'terrace', '#f1f5f9', { walkTop: true }),
      makeBox(13.5, -7.5, 3.2, 5.0, 2.0, 'ramp', '#e2e8f0', { ramp: 'north', walkTop: true }),
      makeBox(13.5, 7.5, 3.2, 5.0, 2.0, 'ramp', '#e2e8f0', { ramp: 'south', walkTop: true }),
      // Low parapet covers along west edge of terrace (crouch cover overlooking plaza)
      makeBox(10.1, -2.6, 0.55, 2.6, 1.15, 'parapet', '#f8fafc', { y: 2.0, walkTop: true }),
      makeBox(10.1, 2.6, 0.55, 2.6, 1.15, 'parapet', '#f8fafc', { y: 2.0, walkTop: true }),
      // Iconic Bell Tower (cobalt blue dome added in 3D!)
      makeBox(18.6, 0, 3.6, 3.6, 7.8, 'bell_tower', '#f8fafc'),

      // Low limestone planters (h=1.22m crouch/prone cover + bougainvillea flowers in 3D!)
      makeBox(0, -11.5, 4.2, 1.1, 1.22, 'planter_med', '#f8fafc', { walkTop: true }),
      makeBox(0, 11.5, 4.2, 1.1, 1.22, 'planter_med', '#f8fafc', { walkTop: true }),
      makeBox(-5.8, -15.5, 3.6, 1.1, 1.22, 'planter_med', '#f8fafc', { walkTop: true }),
      makeBox(5.8, -15.5, 3.6, 1.1, 1.22, 'planter_med', '#f8fafc', { walkTop: true }),
      makeBox(-5.8, 15.5, 3.6, 1.1, 1.22, 'planter_med', '#f8fafc', { walkTop: true }),
      makeBox(5.8, 15.5, 3.6, 1.1, 1.22, 'planter_med', '#f8fafc', { walkTop: true }),
      makeBox(0, -18.0, 1.4, 1.4, 1.22, 'planter_med', '#f8fafc', { walkTop: true }),
      makeBox(0, 18.0, 1.4, 1.4, 1.22, 'planter_med', '#f8fafc', { walkTop: true }),

      // Physics colliders matching Santorini CC0 .glb props (noMesh: true)
      // 8 ornate iron plaza lamps
      makeBox(-4.4, -4.4, 0.48, 0.48, 3.4, 'lamp_post', '#334155', { noMesh: true }),
      makeBox(4.4, -4.4, 0.48, 0.48, 3.4, 'lamp_post', '#334155', { noMesh: true }),
      makeBox(-4.4, 4.4, 0.48, 0.48, 3.4, 'lamp_post', '#334155', { noMesh: true }),
      makeBox(4.4, 4.4, 0.48, 0.48, 3.4, 'lamp_post', '#334155', { noMesh: true }),
      makeBox(-11.2, -8.5, 0.48, 0.48, 3.4, 'lamp_post', '#334155', { noMesh: true }),
      makeBox(-11.2, 8.5, 0.48, 0.48, 3.4, 'lamp_post', '#334155', { noMesh: true }),
      makeBox(10.2, -4.4, 0.48, 0.48, 3.4, 'lamp_post', '#334155', { y: 2.0, noMesh: true }),
      makeBox(10.2, 4.4, 0.48, 0.48, 3.4, 'lamp_post', '#334155', { y: 2.0, noMesh: true }),

      // 6 gallery benches (jump-onto walkable top at h=0.62m)
      makeBox(-9.2, -14.8, 2.05, 0.62, 0.62, 'glb_bench', '#cbd5e1', { walkTop: true, noMesh: true }),
      makeBox(9.2, -14.8, 2.05, 0.62, 0.62, 'glb_bench', '#cbd5e1', { walkTop: true, noMesh: true }),
      makeBox(-9.2, 14.8, 2.05, 0.62, 0.62, 'glb_bench', '#cbd5e1', { walkTop: true, noMesh: true }),
      makeBox(9.2, 14.8, 2.05, 0.62, 0.62, 'glb_bench', '#cbd5e1', { walkTop: true, noMesh: true }),
      makeBox(-20.6, -10.0, 0.62, 2.05, 0.62, 'glb_bench', '#cbd5e1', { walkTop: true, noMesh: true }),
      makeBox(-20.6, 10.0, 0.62, 2.05, 0.62, 'glb_bench', '#cbd5e1', { walkTop: true, noMesh: true }),

      // 6 carved stone planters (jump-onto walkable top at h=1.30m)
      makeBox(-3.4, -14.2, 1.56, 0.82, 1.30, 'glb_planter', '#e2e8f0', { walkTop: true, noMesh: true }),
      makeBox(3.4, -14.2, 1.56, 0.82, 1.30, 'glb_planter', '#e2e8f0', { walkTop: true, noMesh: true }),
      makeBox(-3.4, 14.2, 1.56, 0.82, 1.30, 'glb_planter', '#e2e8f0', { walkTop: true, noMesh: true }),
      makeBox(3.4, 14.2, 1.56, 0.82, 1.30, 'glb_planter', '#e2e8f0', { walkTop: true, noMesh: true }),
      makeBox(15.8, -4.2, 1.56, 0.82, 1.30, 'glb_planter', '#e2e8f0', { y: 2.0, walkTop: true, noMesh: true }),
      makeBox(15.8, 4.2, 1.56, 0.82, 1.30, 'glb_planter', '#e2e8f0', { y: 2.0, walkTop: true, noMesh: true }),
    ];

    const spawns = [
      { x: -19.5, y: 0, z: -19.5, yaw: 0.78 },
      { x: 19.5, y: 0, z: -19.5, yaw: -0.78 },
      { x: -19.5, y: 0, z: 19.5, yaw: 2.35 },
      { x: 19.5, y: 0, z: 19.5, yaw: -2.35 },
      { x: -8.0, y: 0, z: -19.5, yaw: 0.2 },
      { x: 8.0, y: 0, z: -19.5, yaw: -0.2 },
      { x: -8.0, y: 0, z: 19.5, yaw: Math.PI - 0.2 },
      { x: 8.0, y: 0, z: 19.5, yaw: Math.PI + 0.2 },
      { x: -20.5, y: 0, z: -3.2, yaw: Math.PI / 2 },
      { x: -20.5, y: 0, z: 3.2, yaw: Math.PI / 2 },
      { x: 0, y: 0, z: -8.2, yaw: 0 },
      { x: 0, y: 0, z: 8.2, yaw: Math.PI },
    ];

    const crateSpots = [
      { x: 0, y: 0, z: -6.2 },
      { x: 0, y: 0, z: 6.2 },
      { x: -6.2, y: 0, z: 0 },
      { x: 6.4, y: 0, z: 0 },
      { x: 13.5, y: 2.0, z: 0 },
      { x: -15.1, y: 0, z: 0 },
      { x: -10.5, y: 0, z: -10.5 },
      { x: 10.5, y: 0, z: -13.5 },
      { x: -10.5, y: 0, z: 10.5 },
      { x: 10.5, y: 0, z: 13.5 },
    ];

    const waypoints = [
      { x: 0, z: -6.2 }, { x: 0, z: 6.2 }, { x: -6.2, z: 0 }, { x: 6.4, z: 0 },
      { x: -9.5, z: -9.5 }, { x: 9.5, z: -11.5 }, { x: -9.5, z: 9.5 }, { x: 9.5, z: 11.5 },
      { x: -15.1, z: -9.2 }, { x: -15.1, z: 9.2 }, { x: -15.1, z: 0 }, { x: -20.5, z: 0 },
      { x: 13.5, z: -11.5 }, { x: 13.5, z: 11.5 }, { x: 13.5, z: 0 }, { x: 19.0, z: -13.5 },
      { x: 19.0, z: 13.5 }, { x: 0, z: -15.5 }, { x: 0, z: 15.5 }, { x: -19.5, z: -16.5 },
    ];

    return {
      id: 'santorini',
      name: 'Đảo Santorini',
      shortName: 'Santorini',
      icon: '🏝️',
      width: W,
      depth: D,
      skyColor: '#7dd3fc',
      fogColor: '#bae6fd',
      floorColor: '#f5efe6',
      wallColor: '#e2e8f0',
      ambientHex: '#fffbeb',
      ambientIntensity: 0.78,
      sunHex: '#fef3c7',
      sunIntensity: 1.0,
      isNight: false,
      colliders,
      spawns,
      crateSpots,
      waypoints,
    };
  }

  const MAPS = {
    santorini: buildSantoriniMap(),
    office: buildOfficeMap(),
    warehouse: buildWarehouseMap(),
    plaza: buildPlazaMap(),
  };

  function getMap(mapId) {
    return MAPS[mapId] || MAPS.santorini;
  }

  function listMaps() {
    return Object.values(MAPS);
  }

  function getRampHeight(c, x, z) {
    const minX = c.x - c.w / 2;
    const minZ = c.z - c.d / 2;
    let t = 0;
    if (c.ramp === 'north') t = (z - minZ) / c.d;
    else if (c.ramp === 'south') t = 1 - (z - minZ) / c.d;
    else if (c.ramp === 'west') t = (x - minX) / c.w;
    else if (c.ramp === 'east') t = 1 - (x - minX) / c.w;
    t = Math.max(0, Math.min(1, t));
    return c.y + c.h * t;
  }

  function getGroundHeightAt(map, x, z, curY = 0) {
    let best = 0;
    const colliders = (map && map.colliders) || [];
    for (let i = 0; i < colliders.length; i += 1) {
      const c = colliders[i];
      if (!c.walkTop && !c.ramp) continue;
      if (x < c.x - c.w / 2 - 0.28 || x > c.x + c.w / 2 + 0.28) continue;
      if (z < c.z - c.d / 2 - 0.28 || z > c.z + c.d / 2 + 0.28) continue;
      const surfaceY = c.ramp ? getRampHeight(c, x, z) : c.y + c.h;
      if (surfaceY <= curY + STEP_UP_HEIGHT && surfaceY > best) {
        best = surfaceY;
      }
    }
    return best;
  }

  function overlapsSolid(c, x, y, z, radius, height) {
    if (c.ramp) return false;
    const top = c.y + c.h;
    if (c.walkTop && y >= top - STEP_UP_HEIGHT) return false;
    if (y + height <= c.y + 0.02 || y >= top - 0.02) return false;
    return (
      x + radius > c.x - c.w / 2 &&
      x - radius < c.x + c.w / 2 &&
      z + radius > c.z - c.d / 2 &&
      z - radius < c.z + c.d / 2
    );
  }

  function resolveMovement(map, x, y, z, dx, dz, radius = 0.42, height = 1.85) {
    const hw = (map ? map.width : ARENA_W) / 2 - radius;
    const hd = (map ? map.depth : ARENA_D) / 2 - radius;
    const colliders = (map && map.colliders) || [];

    let nx = Math.max(-hw, Math.min(hw, x + dx));
    let blocked = false;
    for (let i = 0; i < colliders.length; i += 1) {
      if (overlapsSolid(colliders[i], nx, y, z, radius, height)) {
        nx = x;
        blocked = true;
        break;
      }
    }

    let nz = Math.max(-hd, Math.min(hd, z + dz));
    for (let i = 0; i < colliders.length; i += 1) {
      if (overlapsSolid(colliders[i], nx, y, nz, radius, height)) {
        nz = z;
        blocked = true;
        break;
      }
    }

    return { x: nx, z: nz, blocked };
  }

  function rayAABB(ox, oy, oz, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ, maxDist) {
    let tMin = 0;
    let tMax = maxDist;

    if (Math.abs(dx) < 1e-8) {
      if (ox < minX || ox > maxX) return -1;
    } else {
      const inv = 1 / dx;
      let t1 = (minX - ox) * inv;
      let t2 = (maxX - ox) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return -1;
    }

    if (Math.abs(dy) < 1e-8) {
      if (oy < minY || oy > maxY) return -1;
    } else {
      const inv = 1 / dy;
      let t1 = (minY - oy) * inv;
      let t2 = (maxY - oy) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return -1;
    }

    if (Math.abs(dz) < 1e-8) {
      if (oz < minZ || oz > maxZ) return -1;
    } else {
      const inv = 1 / dz;
      let t1 = (minZ - oz) * inv;
      let t2 = (maxZ - oz) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return -1;
    }

    return tMin >= 0 && tMin <= maxDist ? tMin : -1;
  }

  function raycastWorld(map, ox, oy, oz, dx, dy, dz, maxDist = 60) {
    let bestT = maxDist;
    let hit = false;
    let hitCollider = null;
    const colliders = (map && map.colliders) || [];

    for (let i = 0; i < colliders.length; i += 1) {
      const c = colliders[i];
      if (c.ramp) continue;
      const t = rayAABB(
        ox, oy, oz,
        dx, dy, dz,
        c.x - c.w / 2, c.y, c.z - c.d / 2,
        c.x + c.w / 2, c.y + c.h, c.z + c.d / 2,
        bestT,
      );
      if (t >= 0 && t < bestT) {
        bestT = t;
        hit = true;
        hitCollider = c;
      }
    }

    return {
      hit,
      dist: bestT,
      x: ox + dx * bestT,
      y: oy + dy * bestT,
      z: oz + dz * bestT,
      collider: hitCollider,
    };
  }

  function isSegmentBlockedBySmoke(ax, ay, az, bx, by, bz, smokes) {
    if (!smokes || smokes.length === 0) return false;
    const abx = bx - ax;
    const aby = by - ay;
    const abz = bz - az;
    const lenSq = abx * abx + aby * aby + abz * abz;
    if (lenSq < 1e-6) return false;

    for (let i = 0; i < smokes.length; i += 1) {
      const s = smokes[i];
      const r = s.r || s.radius || 4.6;
      const cy = (s.y || 0) + 1.4;
      const t = Math.max(0, Math.min(1, ((s.x - ax) * abx + (cy - ay) * aby + (s.z - az) * abz) / lenSq));
      const px = ax + abx * t;
      const py = ay + aby * t;
      const pz = az + abz * t;
      const dSq = (px - s.x) ** 2 + (py - cy) ** 2 + (pz - s.z) ** 2;
      if (dSq <= r * r) return true;
    }
    return false;
  }

  return {
    ARENA_W,
    ARENA_D,
    HALF_W,
    HALF_D,
    STEP_UP_HEIGHT,
    getMap,
    listMaps,
    getGroundHeightAt,
    resolveMovement,
    raycastWorld,
    isSegmentBlockedBySmoke,
  };
});
