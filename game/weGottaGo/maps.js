'use strict';

/**
 * 3 bản đồ 84m x 84m (half = 42, trần 5.8m) lấy cảm hứng từ We Gotta Go (FuzzyBot):
 *  - mansion: Biệt Thự Ma Ám (Sảnh chính thảm đỏ, Thư viện Tây-Bắc, Phòng ăn Tây-Nam, Bếp Đông-Nam, Hầm Mộ Đông-Bắc, Đại Sảnh Giếng Trời, Phòng Ngai Sứ NVS ở Bắc)
 *  - mall: Siêu Thị & Hầm Mộ (Trạm xăng, Khu ăn uống, Kho hàng tối, Hầm mộ Poothulu, NVS ở Bắc)
 *  - school: Trường Học Đêm (Sảnh Tây, Thư viện & Phòng thí nghiệm, Căng tin & Lớp học, Hành lang chữ H, NVS ở Đông)
 */

function createWall(x, z, w, d, h = 5.6, kind = 'wall') {
  return {
    minX: x - w / 2,
    maxX: x + w / 2,
    minZ: z - d / 2,
    maxZ: z + d / 2,
    x,
    z,
    w,
    d,
    h,
    kind,
  };
}

function buildMansionMap() {
  const half = 42;
  const walls = [
    // Outer boundary
    createWall(0, -half, 84, 1.4, 5.8, 'outer'),
    createWall(0, half, 84, 1.4, 5.8, 'outer'),
    createWall(-half, 0, 1.4, 84, 5.8, 'outer'),
    createWall(half, 0, 1.4, 84, 5.8, 'outer'),

    // North Grand Restroom Wing ("Porcelain Throne Room") — Exit Door centered at (0, -29), width 5.2
    createWall(-22.3, -29, 39.4, 1.2, 5.8, 'restroom'),
    createWall(22.3, -29, 39.4, 1.2, 5.8, 'restroom'),
    createWall(-16, -35.5, 1.2, 12.2, 5.8, 'restroom'),
    createWall(16, -35.5, 1.2, 12.2, 5.8, 'restroom'),

    // Central Atrium Fountain / Statue centerpiece (walk around all sides)
    createWall(0, 0, 7.6, 7.6, 2.5, 'kiosk'),

    // West Wing divider (x = -16) with wide doorways into NW Library & SW Dining Hall
    createWall(-16, -20.5, 1.2, 9.0, 5.6, 'mansion'),
    createWall(-16, -5.0, 1.2, 9.0, 5.6, 'mansion'),
    createWall(-16, 11.5, 1.2, 10.0, 5.6, 'mansion'),
    createWall(-16, 29.0, 1.2, 9.0, 5.6, 'mansion'),

    // East Wing divider (x = 16) with wide doorways into NE Crypt & SE Kitchen
    createWall(16, -20.5, 1.2, 9.0, 5.6, 'crypt'),
    createWall(16, -5.0, 1.2, 9.0, 5.6, 'crypt'),
    createWall(16, 11.5, 1.2, 10.0, 5.6, 'mansion'),
    createWall(16, 29.0, 1.2, 9.0, 5.6, 'mansion'),

    // Horizontal dividers separating NW/SW and NE/SE (z = 4) with wide passages
    createWall(-34.5, 4, 13.0, 1.2, 5.6, 'mansion'),
    createWall(-20.0, 4, 7.0, 1.2, 5.6, 'mansion'),
    createWall(34.5, 4, 13.0, 1.2, 5.6, 'crypt'),
    createWall(20.0, 4, 7.0, 1.2, 5.6, 'crypt'),

    // NW Haunted Library bookshelves (AABB so players weave between aisles)
    createWall(-29, -18, 12.0, 1.6, 3.6, 'shelf'),
    createWall(-29, -9, 12.0, 1.6, 3.6, 'shelf'),
    createWall(-35, -13.5, 1.6, 5.0, 3.6, 'shelf'),

    // SW Banquet Dining Hall long table & sideboard
    createWall(-29, 21, 5.2, 14.0, 1.4, 'desk'),
    createWall(-38, 21, 2.0, 10.0, 2.4, 'shelf'),

    // NE Dung Crypt pillars & sarcophagi
    createWall(25, -19, 2.4, 2.4, 5.6, 'crypt'),
    createWall(35, -19, 2.4, 2.4, 5.6, 'crypt'),
    createWall(25, -8, 2.4, 2.4, 5.6, 'crypt'),
    createWall(35, -8, 2.4, 2.4, 5.6, 'crypt'),
    createWall(30, -13.5, 4.2, 2.6, 1.8, 'shelf'),

    // SE Cursed Kitchen islands & counters
    createWall(29, 16, 10.0, 2.4, 1.5, 'desk'),
    createWall(29, 28, 10.0, 2.4, 1.5, 'desk'),
    createWall(38, 22, 2.2, 12.0, 2.2, 'shelf'),

    // Grand Foyer side pillars (South spawn corridor)
    createWall(-8, 21, 2.2, 2.2, 5.6, 'mansion'),
    createWall(8, 21, 2.2, 2.2, 5.6, 'mansion'),
    createWall(-8, -17, 2.2, 2.2, 5.6, 'mansion'),
    createWall(8, -17, 2.2, 2.2, 5.6, 'mansion'),
    createWall(-8, 34, 2.2, 2.2, 5.6, 'mansion'),
    createWall(8, 34, 2.2, 2.2, 5.6, 'mansion'),
  ];

  const exitDoor = {
    x: 0,
    z: -29,
    width: 5.2,
    dirX: 0,
    dirZ: 1,
    blocker: createWall(0, -29, 5.2, 1.3, 5.6, 'door'),
  };

  const exitToilets = [];
  for (let i = 0; i < 8; i += 1) {
    const col = i < 4 ? i : i - 4;
    const x = -11.5 + col * 2.9 + (i >= 4 ? 11.4 : 0);
    exitToilets.push({ idx: i, x, z: -37.8 });
  }

  return {
    id: 'mansion',
    name: 'Biệt Thự Ma Ám',
    half,
    walls,
    exitDoor,
    exitToilets,
    starterFlashlightPos: { x: 0, z: 29.5 },
    spawnPoints: [
      { x: -3.2, z: 34.5 },
      { x: 3.2, z: 34.5 },
      { x: -1.6, z: 36.5 },
      { x: 1.6, z: 36.5 },
      { x: -4.8, z: 36.5 },
      { x: 4.8, z: 36.5 },
      { x: 0, z: 33.2 },
      { x: 0, z: 37.8 },
    ],
    itemSpawns: [
      { x: -29, z: -24 },
      { x: -29, z: -13.5 },
      { x: -29, z: -3.5 },
      { x: -36, z: -24 },
      { x: -22, z: -24 },
      { x: -22, z: 21 },
      { x: -35, z: 12 },
      { x: -35, z: 31 },
      { x: -25, z: 34 },
      { x: 29, z: -24 },
      { x: 36, z: -13.5 },
      { x: 22, z: -13.5 },
      { x: 30, z: -3 },
      { x: 38, z: -24 },
      { x: 29, z: 11 },
      { x: 29, z: 22 },
      { x: 29, z: 34 },
      { x: 22, z: 31 },
      { x: 0, z: -20 },
      { x: -11, z: -23 },
      { x: 11, z: -23 },
      { x: -11, z: 0 },
      { x: 11, z: 0 },
      { x: 0, z: 14 },
    ],
    toiletSpots: [
      { x: -38.5, z: -25 },
      { x: 38.5, z: -25 },
      { x: -38.5, z: 36 },
      { x: 38.5, z: 36 },
      { x: 0, z: -10 },
    ],
    trapSpots: [
      { x: -16, z: -12.5 },
      { x: 16, z: -12.5 },
      { x: -16, z: 21 },
      { x: 16, z: 21 },
      { x: -26, z: 4 },
      { x: 26, z: 4 },
      { x: -8, z: -8 },
      { x: 8, z: -8 },
    ],
    monsterWaypoints: [
      { x: 0, z: -21 },
      { x: -11, z: -13 },
      { x: -23, z: -13.5 },
      { x: -29, z: -24 },
      { x: -26, z: 4 },
      { x: -22, z: 21 },
      { x: -11, z: 21 },
      { x: 0, z: 14 },
      { x: 11, z: 21 },
      { x: 22, z: 21 },
      { x: 26, z: 4 },
      { x: 30, z: -23 },
      { x: 11, z: -13 },
    ],
  };
}

function buildMallMap() {
  const half = 42;
  const walls = [
    createWall(0, -half, 84, 1.4, 5.8, 'outer'),
    createWall(0, half, 84, 1.4, 5.8, 'outer'),
    createWall(-half, 0, 1.4, 84, 5.8, 'outer'),
    createWall(half, 0, 1.4, 84, 5.8, 'outer'),

    // North Public Restroom Wing
    createWall(-22.3, -29, 39.4, 1.2, 5.8, 'restroom'),
    createWall(22.3, -29, 39.4, 1.2, 5.8, 'restroom'),
    createWall(-16, -35.5, 1.2, 12.2, 5.8, 'restroom'),
    createWall(16, -35.5, 1.2, 12.2, 5.8, 'restroom'),

    // Central Mall Kiosk / Fountain
    createWall(0, 2, 9.0, 8.0, 2.4, 'kiosk'),

    // 4 Spacious Store Blocks with wide aisles
    createWall(-26, -16, 16.0, 1.2, 5.2, 'shop'),
    createWall(-34, -8, 1.2, 14.8, 5.2, 'shop'),
    createWall(-18, -11, 1.2, 9.0, 5.2, 'shop'),
    createWall(-26, -8, 8.0, 1.8, 2.6, 'shelf'),

    createWall(26, -16, 16.0, 1.2, 5.2, 'crypt'),
    createWall(34, -8, 1.2, 14.8, 5.2, 'crypt'),
    createWall(18, -11, 1.2, 9.0, 5.2, 'crypt'),
    createWall(26, -8, 8.0, 1.8, 2.6, 'shelf'),

    createWall(-26, 24, 16.0, 1.2, 5.2, 'shop'),
    createWall(-34, 16, 1.2, 14.8, 5.2, 'shop'),
    createWall(-18, 19, 1.2, 9.0, 5.2, 'shop'),
    createWall(-26, 16, 8.0, 2.0, 1.6, 'desk'),

    createWall(26, 24, 16.0, 1.2, 5.2, 'shop'),
    createWall(34, 16, 1.2, 14.8, 5.2, 'shop'),
    createWall(18, 19, 1.2, 9.0, 5.2, 'shop'),
    createWall(26, 16, 8.0, 2.0, 1.6, 'shelf'),

    // Corridor display islands
    createWall(-10, -21, 2.0, 6.0, 2.2, 'shelf'),
    createWall(10, -21, 2.0, 6.0, 2.2, 'shelf'),
    createWall(-10, 22, 2.0, 6.0, 2.2, 'bench'),
    createWall(10, 22, 2.0, 6.0, 2.2, 'bench'),
  ];

  const exitDoor = {
    x: 0,
    z: -29,
    width: 5.2,
    dirX: 0,
    dirZ: 1,
    blocker: createWall(0, -29, 5.2, 1.3, 5.6, 'door'),
  };

  const exitToilets = [];
  for (let i = 0; i < 8; i += 1) {
    const col = i < 4 ? i : i - 4;
    const x = -11.5 + col * 2.9 + (i >= 4 ? 11.4 : 0);
    exitToilets.push({ idx: i, x, z: -37.8 });
  }

  return {
    id: 'mall',
    name: 'Siêu Thị & Hầm Mộ',
    half,
    walls,
    exitDoor,
    exitToilets,
    starterFlashlightPos: { x: 0, z: 29.5 },
    spawnPoints: [
      { x: -3.2, z: 34.5 },
      { x: 3.2, z: 34.5 },
      { x: -1.6, z: 36.5 },
      { x: 1.6, z: 36.5 },
      { x: -4.8, z: 36.5 },
      { x: 4.8, z: 36.5 },
      { x: 0, z: 33.2 },
      { x: 0, z: 37.8 },
    ],
    itemSpawns: [
      { x: -26, z: -12 },
      { x: 26, z: -12 },
      { x: -26, z: 20 },
      { x: 26, z: 20 },
      { x: -38, z: -18 },
      { x: 38, z: -18 },
      { x: -38, z: 4 },
      { x: 38, z: 4 },
      { x: -38, z: 28 },
      { x: 38, z: 28 },
      { x: -26, z: -24 },
      { x: 26, z: -24 },
      { x: -26, z: 34 },
      { x: 26, z: 34 },
      { x: 0, z: -18 },
      { x: -14, z: -2 },
      { x: 14, z: -2 },
      { x: 0, z: 14 },
      { x: -24, z: 4 },
      { x: 24, z: 4 },
      { x: -14, z: 28 },
      { x: 14, z: 28 },
    ],
    toiletSpots: [
      { x: -38.5, z: -24 },
      { x: 38.5, z: -24 },
      { x: -38.5, z: 36 },
      { x: 38.5, z: 36 },
      { x: 0, z: -9 },
    ],
    trapSpots: [
      { x: -14, z: -14 },
      { x: 14, z: -14 },
      { x: -14, z: 14 },
      { x: 14, z: 14 },
      { x: -36, z: 4 },
      { x: 36, z: 4 },
      { x: -12, z: -26 },
      { x: 12, z: -26 },
    ],
    monsterWaypoints: [
      { x: 0, z: -21 },
      { x: -22, z: -22 },
      { x: -37, z: -14 },
      { x: -37, z: 4 },
      { x: -37, z: 22 },
      { x: -18, z: 32 },
      { x: 0, z: 26 },
      { x: 18, z: 32 },
      { x: 37, z: 22 },
      { x: 37, z: 4 },
      { x: 37, z: -14 },
      { x: 22, z: -22 },
    ],
  };
}

function buildSchoolMap() {
  const half = 42;
  const walls = [
    createWall(0, -half, 84, 1.4, 5.8, 'outer'),
    createWall(0, half, 84, 1.4, 5.8, 'outer'),
    createWall(-half, 0, 1.4, 84, 5.8, 'outer'),
    createWall(half, 0, 1.4, 84, 5.8, 'outer'),

    // East Restroom Wing — Exit Door at (29, 0)
    createWall(29, -22.3, 1.2, 39.4, 5.8, 'restroom'),
    createWall(29, 22.3, 1.2, 39.4, 5.8, 'restroom'),
    createWall(35.5, -16, 12.2, 1.2, 5.8, 'restroom'),
    createWall(35.5, 16, 12.2, 1.2, 5.8, 'restroom'),

    // H-shape classroom dividers
    createWall(-20, -16, 1.2, 24.0, 5.4, 'classroom'),
    createWall(-20, 16, 1.2, 24.0, 5.4, 'classroom'),
    createWall(-31, -16, 12.0, 1.2, 5.4, 'classroom'),
    createWall(-31, 16, 12.0, 1.2, 5.4, 'classroom'),

    createWall(7, -16, 1.2, 24.0, 5.4, 'classroom'),
    createWall(7, 16, 1.2, 24.0, 5.4, 'classroom'),
    createWall(18, -16, 11.0, 1.2, 5.4, 'classroom'),
    createWall(18, 16, 11.0, 1.2, 5.4, 'classroom'),

    // Desks & hallway obstacles
    createWall(-6.5, -20, 7.6, 1.8, 1.6, 'desk'),
    createWall(-6.5, 20, 7.6, 1.8, 1.6, 'desk'),
    createWall(-6.5, 0, 6.4, 3.0, 2.0, 'kiosk'),
    createWall(-31, -28, 6.0, 1.8, 1.6, 'desk'),
    createWall(-31, 28, 6.0, 1.8, 1.6, 'desk'),
    createWall(-31, 0, 2.0, 8.0, 2.6, 'shelf'),
    createWall(18, -28, 5.4, 1.8, 1.6, 'desk'),
    createWall(18, 28, 5.4, 1.8, 1.6, 'desk'),
  ];

  const exitDoor = {
    x: 29,
    z: 0,
    width: 5.2,
    dirX: -1,
    dirZ: 0,
    blocker: createWall(29, 0, 1.3, 5.2, 5.6, 'door'),
  };

  const exitToilets = [];
  for (let i = 0; i < 8; i += 1) {
    const row = i < 4 ? i : i - 4;
    const z = -11.5 + row * 2.9 + (i >= 4 ? 11.4 : 0);
    exitToilets.push({ idx: i, x: 37.8, z });
  }

  return {
    id: 'school',
    name: 'Trường Học Đêm',
    half,
    walls,
    exitDoor,
    exitToilets,
    starterFlashlightPos: { x: -29.5, z: 0 },
    spawnPoints: [
      { x: -35, z: -3.2 },
      { x: -35, z: 3.2 },
      { x: -35, z: 0 },
      { x: -33.2, z: -4.4 },
      { x: -33.2, z: 4.4 },
      { x: -37.2, z: -2.0 },
      { x: -37.2, z: 2.0 },
      { x: -36.5, z: 0 },
    ],
    itemSpawns: [
      { x: -31, z: -34 },
      { x: -31, z: 34 },
      { x: -31, z: -22 },
      { x: -31, z: 22 },
      { x: -25, z: -8 },
      { x: -25, z: 8 },
      { x: -6.5, z: -32 },
      { x: -6.5, z: 32 },
      { x: -6.5, z: -10 },
      { x: -6.5, z: 10 },
      { x: 18, z: -34 },
      { x: 18, z: 34 },
      { x: 18, z: -22 },
      { x: 18, z: 22 },
      { x: 20, z: -8 },
      { x: 20, z: 8 },
      { x: -13, z: -26 },
      { x: -13, z: 26 },
      { x: 0, z: -6 },
      { x: 0, z: 6 },
      { x: 24, z: 0 },
      { x: -18, z: 0 },
    ],
    toiletSpots: [
      { x: -38, z: -36 },
      { x: -38, z: 36 },
      { x: 24, z: -36 },
      { x: 24, z: 36 },
      { x: -6.5, z: -37 },
    ],
    trapSpots: [
      { x: -20, z: 0 },
      { x: 7, z: 0 },
      { x: -6.5, z: -14 },
      { x: -6.5, z: 14 },
      { x: 20, z: -10 },
      { x: 20, z: 10 },
      { x: -26, z: -24 },
      { x: -26, z: 24 },
    ],
    monsterWaypoints: [
      { x: 21, z: 0 },
      { x: 18, z: -22 },
      { x: 18, z: -34 },
      { x: -6.5, z: -31 },
      { x: -6.5, z: -10 },
      { x: -6.5, z: 10 },
      { x: -6.5, z: 31 },
      { x: 18, z: 34 },
      { x: 18, z: 22 },
      { x: -26, z: 22 },
      { x: -26, z: -22 },
      { x: -15, z: 0 },
    ],
  };
}

const MAPS = {
  mansion: buildMansionMap(),
  mall: buildMallMap(),
  school: buildSchoolMap(),
};

function getMap(mapId) {
  return MAPS[mapId] || MAPS.mansion;
}

function getStarterFlashlightPos(map) {
  if (map && map.starterFlashlightPos) return map.starterFlashlightPos;
  return { x: 0, z: 29.5 };
}

function getActiveWalls(map, doorOpen = false) {
  if (doorOpen) return map.walls;
  return map.walls.concat([map.exitDoor.blocker]);
}

function circleIntersectsBox(cx, cz, r, box) {
  const closestX = Math.max(box.minX, Math.min(cx, box.maxX));
  const closestZ = Math.max(box.minZ, Math.min(cz, box.maxZ));
  const dx = cx - closestX;
  const dz = cz - closestZ;
  return dx * dx + dz * dz < r * r;
}

function pushOutOfBox(cx, cz, r, box) {
  const closestX = Math.max(box.minX, Math.min(cx, box.maxX));
  const closestZ = Math.max(box.minZ, Math.min(cz, box.maxZ));
  const dx = cx - closestX;
  const dz = cz - closestZ;
  const distSq = dx * dx + dz * dz;
  if (distSq >= r * r) return { x: cx, z: cz };

  if (distSq > 0.00001) {
    const dist = Math.sqrt(distSq);
    const push = r - dist;
    return {
      x: cx + (dx / dist) * push,
      z: cz + (dz / dist) * push,
    };
  }

  const left = cx - box.minX;
  const right = box.maxX - cx;
  const top = cz - box.minZ;
  const bottom = box.maxZ - cz;
  const minPen = Math.min(left, right, top, bottom);
  if (minPen === left) return { x: box.minX - r, z: cz };
  if (minPen === right) return { x: box.maxX + r, z: cz };
  if (minPen === top) return { x: cx, z: box.minZ - r };
  return { x: cx, z: box.maxZ + r };
}

function resolveMovement(map, x, z, radius, dx, dz, doorOpen = false) {
  const limit = map.half - radius - 0.75;
  const walls = getActiveWalls(map, doorOpen);
  let nx = Math.max(-limit, Math.min(limit, x + dx));
  let nz = Math.max(-limit, Math.min(limit, z + dz));

  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < walls.length; i += 1) {
      const box = walls[i];
      if (circleIntersectsBox(nx, nz, radius, box)) {
        const res = pushOutOfBox(nx, nz, radius, box);
        nx = res.x;
        nz = res.z;
      }
    }
    nx = Math.max(-limit, Math.min(limit, nx));
    nz = Math.max(-limit, Math.min(limit, nz));
  }
  return { x: nx, z: nz };
}

function clampToWalkable(map, x, z, radius = 0.35, doorOpen = false) {
  return resolveMovement(map, x, z, radius, 0, 0, doorOpen);
}

function segmentIntersectsBox(x1, z1, x2, z2, box) {
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dz = z2 - z1;
  const checks = [
    [-dx, x1 - box.minX],
    [dx, box.maxX - x1],
    [-dz, z1 - box.minZ],
    [dz, box.maxZ - z1],
  ];
  for (let i = 0; i < 4; i += 1) {
    const p = checks[i][0];
    const q = checks[i][1];
    if (Math.abs(p) < 1e-8) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

function hasLineOfSight(map, x1, z1, x2, z2, doorOpen = false) {
  const walls = getActiveWalls(map, doorOpen);
  for (let i = 0; i < walls.length; i += 1) {
    const w = walls[i];
    if (w.h < 2.2) continue;
    if (segmentIntersectsBox(x1, z1, x2, z2, w)) {
      return false;
    }
  }
  return true;
}

module.exports = {
  getMap,
  getStarterFlashlightPos,
  resolveMovement,
  clampToWalkable,
  hasLineOfSight,
};
