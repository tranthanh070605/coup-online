(() => {
  'use strict';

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
      createWall(0, -half, 84, 1.4, 5.8, 'outer'),
      createWall(0, half, 84, 1.4, 5.8, 'outer'),
      createWall(-half, 0, 1.4, 84, 5.8, 'outer'),
      createWall(half, 0, 1.4, 84, 5.8, 'outer'),

      createWall(-22.3, -29, 39.4, 1.2, 5.8, 'restroom'),
      createWall(22.3, -29, 39.4, 1.2, 5.8, 'restroom'),
      createWall(-16, -35.5, 1.2, 12.2, 5.8, 'restroom'),
      createWall(16, -35.5, 1.2, 12.2, 5.8, 'restroom'),

      createWall(0, 0, 7.6, 7.6, 2.5, 'kiosk'),

      createWall(-16, -20.5, 1.2, 9.0, 5.6, 'mansion'),
      createWall(-16, -5.0, 1.2, 9.0, 5.6, 'mansion'),
      createWall(-16, 11.5, 1.2, 10.0, 5.6, 'mansion'),
      createWall(-16, 29.0, 1.2, 9.0, 5.6, 'mansion'),

      createWall(16, -20.5, 1.2, 9.0, 5.6, 'crypt'),
      createWall(16, -5.0, 1.2, 9.0, 5.6, 'crypt'),
      createWall(16, 11.5, 1.2, 10.0, 5.6, 'mansion'),
      createWall(16, 29.0, 1.2, 9.0, 5.6, 'mansion'),

      createWall(-34.5, 4, 13.0, 1.2, 5.6, 'mansion'),
      createWall(-20.0, 4, 7.0, 1.2, 5.6, 'mansion'),
      createWall(34.5, 4, 13.0, 1.2, 5.6, 'crypt'),
      createWall(20.0, 4, 7.0, 1.2, 5.6, 'crypt'),

      createWall(-29, -18, 12.0, 1.6, 3.6, 'shelf'),
      createWall(-29, -9, 12.0, 1.6, 3.6, 'shelf'),
      createWall(-35, -13.5, 1.6, 5.0, 3.6, 'shelf'),

      createWall(-29, 21, 5.2, 14.0, 1.4, 'desk'),
      createWall(-38, 21, 2.0, 10.0, 2.4, 'shelf'),

      createWall(25, -19, 2.4, 2.4, 5.6, 'crypt'),
      createWall(35, -19, 2.4, 2.4, 5.6, 'crypt'),
      createWall(25, -8, 2.4, 2.4, 5.6, 'crypt'),
      createWall(35, -8, 2.4, 2.4, 5.6, 'crypt'),
      createWall(30, -13.5, 4.2, 2.6, 1.8, 'shelf'),

      createWall(29, 16, 10.0, 2.4, 1.5, 'desk'),
      createWall(29, 28, 10.0, 2.4, 1.5, 'desk'),
      createWall(38, 22, 2.2, 12.0, 2.2, 'shelf'),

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
      floorZones: [
        // Red velvet foyer carpet runner (Spawn -> Atrium -> Exit Door)
        { x: 0, z: 22, w: 7.4, d: 34, style: 'carpet_red' },
        { x: 0, z: -17, w: 7.4, d: 22, style: 'carpet_red' },
        // Grand Restroom Wing tile
        { x: 0, z: -35.5, w: 31, d: 12, style: 'bathroom_tile' },
        // NE Crypt stone floor
        { x: 29, z: -12.5, w: 24.5, d: 32, style: 'crypt_stone' },
        // SE Kitchen checkerboard
        { x: 29, z: 22.5, w: 24.5, d: 36, style: 'checker_tile' },
        // NW Library warm wood
        { x: -29, z: -12.5, w: 24.5, d: 32, style: 'wood_dark' },
        // SW Dining Hall checkerboard accent
        { x: -29, z: 22.5, w: 24.5, d: 36, style: 'checker_tile' },
      ],
      chandeliers: [
        { x: 0, z: 28, color: 0xfde68a, hasLight: true },
        { x: 0, z: 12, color: 0xfde68a, hasLight: true },
        { x: 0, z: -14, color: 0xfde68a, hasLight: true },
        { x: -29, z: -13.5, color: 0xfcd34d, hasLight: true },
        { x: -29, z: 21, color: 0xfde68a, hasLight: true },
        { x: 29, z: -13.5, color: 0x6ee7b7, hasLight: true },
        { x: 29, z: 22, color: 0xe0f2fe, hasLight: true },
        { x: 0, z: -35, color: 0xbae6fd, hasLight: true },
      ],
      decorProps: [
        // Comedic giant toilet paper pyramids
        { type: 'tp_pyramid', x: -12.5, z: 36, rotY: 0.3 },
        { type: 'tp_pyramid', x: 12.5, z: 36, rotY: -0.4 },
        { type: 'tp_pyramid', x: -13, z: -26.5, rotY: 0.2 },
        { type: 'tp_pyramid', x: 13, z: -26.5, rotY: -0.2 },
        { type: 'tp_pyramid', x: 38, z: -26, rotY: 0.5 },
        // Arched moonlight windows along outer walls
        { type: 'window', x: -41.1, z: -14, rotY: Math.PI / 2 },
        { type: 'window', x: -41.1, z: 18, rotY: Math.PI / 2 },
        { type: 'window', x: 41.1, z: -14, rotY: -Math.PI / 2 },
        { type: 'window', x: 41.1, z: 18, rotY: -Math.PI / 2 },
        { type: 'window', x: -6, z: 41.1, rotY: Math.PI },
        { type: 'window', x: 6, z: 41.1, rotY: Math.PI },
        // Spooky funny cartoon portraits
        { type: 'portrait', x: -15.2, z: 12, rotY: Math.PI / 2, variant: 0 },
        { type: 'portrait', x: 15.2, z: 12, rotY: -Math.PI / 2, variant: 1 },
        { type: 'portrait', x: -15.2, z: -20, rotY: Math.PI / 2, variant: 2 },
        { type: 'portrait', x: 15.2, z: -20, rotY: -Math.PI / 2, variant: 0 },
        { type: 'portrait', x: -12, z: -28.2, rotY: 0, variant: 2 },
        { type: 'portrait', x: 12, z: -28.2, rotY: 0, variant: 1 },
        // Bookshelves facade overlay in NW library
        { type: 'bookshelf', x: -29, z: -18, rotY: 0 },
        { type: 'bookshelf', x: -29, z: -9, rotY: 0 },
        // Dining chairs & candlesticks in SW dining hall
        { type: 'dining_candles', x: -29, z: 21, rotY: 0 },
        // Crypt torches in NE crypt
        { type: 'torch', x: 25, z: -17.6, rotY: 0 },
        { type: 'torch', x: 35, z: -17.6, rotY: 0 },
        { type: 'torch', x: 25, z: -6.6, rotY: 0 },
        { type: 'torch', x: 35, z: -6.6, rotY: 0 },
        // Sink & mirror vanity inside exit restroom
        { type: 'sink_mirror', x: 0, z: -30.1, rotY: 0 },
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

      createWall(-22.3, -29, 39.4, 1.2, 5.8, 'restroom'),
      createWall(22.3, -29, 39.4, 1.2, 5.8, 'restroom'),
      createWall(-16, -35.5, 1.2, 12.2, 5.8, 'restroom'),
      createWall(16, -35.5, 1.2, 12.2, 5.8, 'restroom'),

      createWall(0, 2, 9.0, 8.0, 2.4, 'kiosk'),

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
      floorZones: [
        { x: 0, z: -35.5, w: 31, d: 12, style: 'bathroom_tile' },
        { x: 26, z: -8, w: 16, d: 16, style: 'crypt_stone' },
        { x: -26, z: 16, w: 16, d: 16, style: 'checker_tile' },
        { x: 0, z: 22, w: 7.4, d: 30, style: 'checker_tile' },
      ],
      chandeliers: [
        { x: 0, z: 26, color: 0xfde68a, hasLight: true },
        { x: 0, z: -16, color: 0xf5d0fe, hasLight: true },
        { x: -26, z: -8, color: 0xe0f2fe, hasLight: true },
        { x: 26, z: -8, color: 0x6ee7b7, hasLight: true },
        { x: -26, z: 16, color: 0xfde68a, hasLight: true },
        { x: 26, z: 16, color: 0xf5d0fe, hasLight: true },
        { x: 0, z: -35, color: 0xbae6fd, hasLight: true },
      ],
      decorProps: [
        { type: 'tp_pyramid', x: -12, z: 36, rotY: 0.3 },
        { type: 'tp_pyramid', x: 12, z: 36, rotY: -0.3 },
        { type: 'tp_pyramid', x: 26, z: 28, rotY: 0.2 },
        { type: 'tp_pyramid', x: -26, z: -20, rotY: -0.2 },
        { type: 'portrait', x: -12, z: -28.2, rotY: 0, variant: 2 },
        { type: 'portrait', x: 12, z: -28.2, rotY: 0, variant: 0 },
        { type: 'torch', x: 18, z: -6, rotY: 0 },
        { type: 'torch', x: 34, z: -6, rotY: 0 },
        { type: 'sink_mirror', x: 0, z: -30.1, rotY: 0 },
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

      createWall(29, -22.3, 1.2, 39.4, 5.8, 'restroom'),
      createWall(29, 22.3, 1.2, 39.4, 5.8, 'restroom'),
      createWall(35.5, -16, 12.2, 1.2, 5.8, 'restroom'),
      createWall(35.5, 16, 12.2, 1.2, 5.8, 'restroom'),

      createWall(-20, -16, 1.2, 24.0, 5.4, 'classroom'),
      createWall(-20, 16, 1.2, 24.0, 5.4, 'classroom'),
      createWall(-31, -16, 12.0, 1.2, 5.4, 'classroom'),
      createWall(-31, 16, 12.0, 1.2, 5.4, 'classroom'),

      createWall(7, -16, 1.2, 24.0, 5.4, 'classroom'),
      createWall(7, 16, 1.2, 24.0, 5.4, 'classroom'),
      createWall(18, -16, 11.0, 1.2, 5.4, 'classroom'),
      createWall(18, 16, 11.0, 1.2, 5.4, 'classroom'),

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
      floorZones: [
        { x: 35.5, z: 0, w: 12, d: 31, style: 'bathroom_tile' },
        { x: -31, z: -28, w: 22, d: 24, style: 'wood_dark' },
        { x: -31, z: 28, w: 22, d: 24, style: 'wood_dark' },
        { x: -6.5, z: 0, w: 25.5, d: 82, style: 'checker_tile' },
      ],
      chandeliers: [
        { x: -28, z: 0, color: 0xe0f2fe, hasLight: true },
        { x: -6.5, z: -24, color: 0xfde68a, hasLight: true },
        { x: -6.5, z: 24, color: 0xfde68a, hasLight: true },
        { x: -6.5, z: 0, color: 0xe0f2fe, hasLight: true },
        { x: 18, z: -24, color: 0xe0f2fe, hasLight: true },
        { x: 18, z: 24, color: 0xe0f2fe, hasLight: true },
        { x: 35, z: 0, color: 0xbae6fd, hasLight: true },
      ],
      decorProps: [
        { type: 'tp_pyramid', x: -38, z: 8, rotY: 0.4 },
        { type: 'tp_pyramid', x: -38, z: -8, rotY: -0.4 },
        { type: 'window', x: -41.1, z: -28, rotY: Math.PI / 2 },
        { type: 'window', x: -41.1, z: 28, rotY: Math.PI / 2 },
        { type: 'portrait', x: -19.2, z: -12, rotY: Math.PI / 2, variant: 1 },
        { type: 'portrait', x: 7.8, z: 12, rotY: Math.PI / 2, variant: 2 },
        { type: 'sink_mirror', x: 30.1, z: 0, rotY: -Math.PI / 2 },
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
      return { x: cx + (dx / dist) * push, z: cz + (dz / dist) * push };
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

  function resolveMovementClient(mapId, x, z, radius, dx, dz, doorOpen) {
    const map = getMap(mapId);
    const limit = map.half - radius - 0.75;
    const walls = doorOpen ? map.walls : map.walls.concat([map.exitDoor.blocker]);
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

  window.WeGottaGoMaps = {
    getMap,
    resolveMovementClient,
  };
})();
