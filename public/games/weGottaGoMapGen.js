(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.WGGMapGen = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const GRID = 4;
  const CELL = 21;
  const HALF = 42;
  const WALL_THICK = 1.0;
  const WALL_H = 5.6;
  const OUTER_THICK = 1.4;
  const OUTER_H = 5.8;
  const DOOR_WIDTH = 4.4;
  const EXIT_DOOR_WIDTH = 5.2;

  const THEME_META = {
    mansion: {
      name: 'Biệt Thự Ma Ám',
      spawnType: 'foyer',
      pool: ['library', 'dining', 'kitchen', 'bedroom', 'ballroom', 'study', 'gallery', 'conservatory'],
      pitProb: 0.08,
      maxPitsPerRoom: 1,
      lightColor: 0xfde68a,
    },
    crypt: {
      name: 'Hầm Mộ Phân',
      spawnType: 'crypt_entry',
      pool: ['ossuary', 'sewer', 'tomb', 'catacomb', 'flooded'],
      pitProb: 0.25,
      maxPitsPerRoom: 1,
      lightColor: 0xf97316,
    },
    poothulu: {
      name: 'Thánh Địa Poothulu',
      spawnType: 'cult_gate',
      pool: ['altar', 'ritual_pit', 'shrine', 'cult_dorm', 'sewer'],
      pitProb: 0.35,
      maxPitsPerRoom: 2,
      lightColor: 0x84cc16,
    },
  };

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function normalizeTheme(themeId) {
    if (themeId === 'mall') return 'crypt';
    if (themeId === 'school') return 'poothulu';
    return THEME_META[themeId] ? themeId : 'mansion';
  }

  function createWall(x, z, w, d, h, kind) {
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

  function createPit(x, z, w, d) {
    return {
      minX: x - w / 2,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      x,
      z,
      w,
      d,
    };
  }

  function cellCenter(c, r) {
    return {
      cx: -HALF + CELL / 2 + c * CELL,
      cz: -HALF + CELL / 2 + r * CELL,
    };
  }

  function cellKey(c, r) {
    return r * GRID + c;
  }

  function circleIntersectsBox(cx, cz, r, box) {
    const closestX = Math.max(box.minX, Math.min(cx, box.maxX));
    const closestZ = Math.max(box.minZ, Math.min(cz, box.maxZ));
    const dx = cx - closestX;
    const dz = cz - closestZ;
    return dx * dx + dz * dz < r * r;
  }

  function isSpotClear(x, z, r, walls, pits) {
    for (let i = 0; i < walls.length; i += 1) {
      if (circleIntersectsBox(x, z, r, walls[i])) return false;
    }
    for (let i = 0; i < pits.length; i += 1) {
      if (circleIntersectsBox(x, z, r, pits[i])) return false;
    }
    return true;
  }

  function shuffleInPlace(arr, rng) {
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function floorStyleFor(roomType, themeId) {
    if (roomType === 'restroom' || roomType === 'bathroom') return 'bathroom_tile';
    if (roomType === 'foyer' || roomType === 'ballroom' || roomType === 'gallery') return 'carpet_red';
    if (roomType === 'kitchen' || roomType === 'dining') return 'checker_tile';
    if (roomType === 'ossuary' || roomType === 'tomb' || roomType === 'catacomb' || roomType === 'crypt_entry') return 'crypt_stone';
    if (roomType === 'altar' || roomType === 'ritual_pit' || roomType === 'shrine' || roomType === 'cult_gate' || roomType === 'sewer' || roomType === 'flooded') {
      return themeId === 'poothulu' ? 'poothulu_slime' : 'crypt_stone';
    }
    if (themeId === 'poothulu') return 'poothulu_slime';
    if (themeId === 'crypt') return 'crypt_stone';
    return 'wood_dark';
  }

  function furnitureKindFor(roomType, themeId) {
    if (roomType === 'library' || roomType === 'study' || roomType === 'gallery') return 'shelf';
    if (roomType === 'dining' || roomType === 'kitchen' || roomType === 'conservatory') return 'desk';
    if (roomType === 'ossuary' || roomType === 'tomb' || roomType === 'catacomb') return 'crypt';
    if (themeId === 'crypt') return 'crypt';
    if (themeId === 'poothulu') return 'crypt';
    return 'bench';
  }

  function generateMap(rawThemeId, rawSeed) {
    const themeId = normalizeTheme(rawThemeId);
    const meta = THEME_META[themeId];
    const seed = (rawSeed === undefined || rawSeed === null ? 1 : Number(rawSeed)) >>> 0;
    const rng = mulberry32(seed);

    // Build 4x4 room descriptors
    const rooms = [];
    for (let r = 0; r < GRID; r += 1) {
      for (let c = 0; c < GRID; c += 1) {
        const { cx, cz } = cellCenter(c, r);
        rooms.push({
          c,
          r,
          type: 'hall',
          cx,
          cz,
          links: { n: false, s: false, e: false, w: false },
        });
      }
    }
    const roomAt = (c, r) => rooms[cellKey(c, r)];

    // Spawn cell at (1 or 2, 3)
    const cSpawn = rng() < 0.5 ? 1 : 2;
    const rSpawn = 3;
    const spawnCell = { c: cSpawn, r: rSpawn };

    // Restroom cell in row 0 maximizing Manhattan distance from spawn (tie-break rng)
    let bestDist = -1;
    let restCandidates = [];
    for (let c = 0; c < GRID; c += 1) {
      const dist = Math.abs(c - cSpawn) + Math.abs(0 - rSpawn);
      if (dist > bestDist) {
        bestDist = dist;
        restCandidates = [c];
      } else if (dist === bestDist) {
        restCandidates.push(c);
      }
    }
    const cRest = restCandidates[Math.floor(rng() * restCandidates.length)];
    const rRest = 0;
    const restroomCell = { c: cRest, r: rRest };
    const isRestroom = (c, r) => c === cRest && r === rRest;
    const isSpawn = (c, r) => c === cSpawn && r === rSpawn;

    // Randomized DFS spanning tree over the 15 non-restroom cells
    const visited = new Uint8Array(GRID * GRID);
    visited[cellKey(cRest, rRest)] = 1; // exclude restroom from spanning tree

    const dirs = [
      { dc: 0, dr: -1, a: 'n', b: 's' },
      { dc: 0, dr: 1, a: 's', b: 'n' },
      { dc: 1, dr: 0, a: 'e', b: 'w' },
      { dc: -1, dr: 0, a: 'w', b: 'e' },
    ];

    const stack = [{ c: cSpawn, r: rSpawn }];
    visited[cellKey(cSpawn, rSpawn)] = 1;
    while (stack.length > 0) {
      const curr = stack[stack.length - 1];
      const neighbors = [];
      for (let i = 0; i < dirs.length; i += 1) {
        const d = dirs[i];
        const nc = curr.c + d.dc;
        const nr = curr.r + d.dr;
        if (nc >= 0 && nc < GRID && nr >= 0 && nr < GRID && !visited[cellKey(nc, nr)]) {
          neighbors.push({ nc, nr, d });
        }
      }
      if (neighbors.length === 0) {
        stack.pop();
        continue;
      }
      const pick = neighbors[Math.floor(rng() * neighbors.length)];
      roomAt(curr.c, curr.r).links[pick.d.a] = true;
      roomAt(pick.nc, pick.nr).links[pick.d.b] = true;
      visited[cellKey(pick.nc, pick.nr)] = 1;
      stack.push({ c: pick.nc, r: pick.nr });
    }

    // Add loops (prob 0.3) between unconnected adjacent non-restroom pairs
    for (let r = 0; r < GRID; r += 1) {
      for (let c = 0; c < GRID; c += 1) {
        if (isRestroom(c, r)) continue;
        // East neighbor
        if (c + 1 < GRID && !isRestroom(c + 1, r) && !roomAt(c, r).links.e) {
          if (rng() < 0.3) {
            roomAt(c, r).links.e = true;
            roomAt(c + 1, r).links.w = true;
          }
        }
        // South neighbor
        if (r + 1 < GRID && !isRestroom(c, r + 1) && !roomAt(c, r).links.s) {
          if (rng() < 0.3) {
            roomAt(c, r).links.s = true;
            roomAt(c, r + 1).links.n = true;
          }
        }
      }
    }

    // Restroom is a leaf connected ONLY to (cRest, 1) via the exit door
    roomAt(cRest, 0).links.s = true;
    roomAt(cRest, 1).links.n = true;

    // Assign room types
    roomAt(cSpawn, rSpawn).type = meta.spawnType;
    roomAt(cRest, rRest).type = 'restroom';

    const normalRooms = [];
    for (let i = 0; i < rooms.length; i += 1) {
      const rm = rooms[i];
      if (!isSpawn(rm.c, rm.r) && !isRestroom(rm.c, rm.r)) {
        normalRooms.push(rm);
      }
    }
    shuffleInPlace(normalRooms, rng);

    // Pick 3 spread-out bathroom rooms
    const bathrooms = [];
    if (normalRooms.length >= 3) {
      // Greedy spread starting with first shuffled room
      bathrooms.push(normalRooms[0]);
      while (bathrooms.length < 3) {
        let bestRm = null;
        let bestScore = -1;
        for (let i = 0; i < normalRooms.length; i += 1) {
          const cand = normalRooms[i];
          if (bathrooms.indexOf(cand) !== -1) continue;
          let minD = 999;
          for (let j = 0; j < bathrooms.length; j += 1) {
            const d = Math.abs(cand.c - bathrooms[j].c) + Math.abs(cand.r - bathrooms[j].r);
            if (d < minD) minD = d;
          }
          if (minD > bestScore) {
            bestScore = minD;
            bestRm = cand;
          }
        }
        if (bestRm) bathrooms.push(bestRm);
        else break;
      }
    }
    for (let i = 0; i < bathrooms.length; i += 1) {
      bathrooms[i].type = 'bathroom';
    }

    const poolShuffled = shuffleInPlace(meta.pool.slice(), rng);
    let poolIdx = 0;
    for (let i = 0; i < normalRooms.length; i += 1) {
      const rm = normalRooms[i];
      if (rm.type === 'bathroom') continue;
      rm.type = poolShuffled[poolIdx % poolShuffled.length];
      poolIdx += 1;
      if (poolIdx % poolShuffled.length === 0) {
        shuffleInPlace(poolShuffled, rng);
      }
    }

    // Build walls
    const walls = [
      createWall(0, -HALF, HALF * 2, OUTER_THICK, OUTER_H, 'outer'),
      createWall(0, HALF, HALF * 2, OUTER_THICK, OUTER_H, 'outer'),
      createWall(-HALF, 0, OUTER_THICK, HALF * 2, OUTER_H, 'outer'),
      createWall(HALF, 0, OUTER_THICK, HALF * 2, OUTER_H, 'outer'),
    ];

    const decorProps = [];

    // Vertical internal walls (between (c, r) and (c+1, r)) at x = -HALF + (c+1)*CELL
    for (let r = 0; r < GRID; r += 1) {
      for (let c = 0; c < GRID - 1; c += 1) {
        const wx = -HALF + (c + 1) * CELL;
        const wz = cellCenter(c, r).cz;
        const touchesRest = isRestroom(c, r) || isRestroom(c + 1, r);
        const kind = touchesRest ? 'restroom' : themeId;
        if (roomAt(c, r).links.e) {
          const segLen = (CELL - DOOR_WIDTH) / 2;
          const off = (DOOR_WIDTH + segLen) / 2;
          walls.push(createWall(wx, wz - off, WALL_THICK, segLen, WALL_H, kind));
          walls.push(createWall(wx, wz + off, WALL_THICK, segLen, WALL_H, kind));
        } else {
          walls.push(createWall(wx, wz, WALL_THICK, CELL, WALL_H, kind));
        }
      }
    }

    // Horizontal internal walls (between (c, r) and (c, r+1)) at z = -HALF + (r+1)*CELL
    for (let r = 0; r < GRID - 1; r += 1) {
      for (let c = 0; c < GRID; c += 1) {
        const wx = cellCenter(c, r).cx;
        const wz = -HALF + (r + 1) * CELL;
        const isExitEdge = r === 0 && c === cRest;
        const touchesRest = isRestroom(c, r) || isRestroom(c, r + 1);
        const kind = touchesRest ? 'restroom' : themeId;
        if (isExitEdge) {
          const segLen = (CELL - EXIT_DOOR_WIDTH) / 2;
          const off = (EXIT_DOOR_WIDTH + segLen) / 2;
          walls.push(createWall(wx - off, wz, segLen, WALL_THICK, WALL_H, 'restroom'));
          walls.push(createWall(wx + off, wz, segLen, WALL_THICK, WALL_H, 'restroom'));
        } else if (roomAt(c, r).links.s) {
          const segLen = (CELL - DOOR_WIDTH) / 2;
          const off = (DOOR_WIDTH + segLen) / 2;
          walls.push(createWall(wx - off, wz, segLen, WALL_THICK, WALL_H, kind));
          walls.push(createWall(wx + off, wz, segLen, WALL_THICK, WALL_H, kind));
        } else {
          walls.push(createWall(wx, wz, CELL, WALL_THICK, WALL_H, kind));
          // Decorate occasional solid walls in mansion/crypt/poothulu
          if (!touchesRest && rng() < 0.45) {
            if (themeId === 'mansion') {
              decorProps.push({
                type: rng() < 0.65 ? 'portrait' : 'window',
                x: wx,
                z: wz + (WALL_THICK / 2 + 0.08) * (rng() < 0.5 ? 1 : -1),
                variant: Math.floor(rng() * 3),
              });
            } else {
              decorProps.push({
                type: 'torch',
                x: wx + (rng() - 0.5) * 6,
                z: wz + (WALL_THICK / 2 + 0.35),
              });
            }
          }
        }
      }
    }

    // Exit door and 8 exit toilets inside restroom wing
    const restCenter = cellCenter(cRest, rRest);
    const exitDoor = {
      x: restCenter.cx,
      z: -21,
      width: EXIT_DOOR_WIDTH,
      dirX: 0,
      dirZ: 1,
      blocker: createWall(restCenter.cx, -21, EXIT_DOOR_WIDTH, 1.3, WALL_H, 'door'),
    };

    const exitToilets = [];
    for (let i = 0; i < 8; i += 1) {
      exitToilets.push({
        idx: i,
        x: Number((restCenter.cx - 9.1 + i * 2.6).toFixed(2)),
        z: -39.4,
      });
    }

    // Restroom TP pyramids
    decorProps.push({ type: 'tp_pyramid', x: restCenter.cx - 7.8, z: -26.5 });
    decorProps.push({ type: 'tp_pyramid', x: restCenter.cx + 7.8, z: -26.5 });

    // Room corners: furniture, pits, empty spots
    // Corner centers at (+/-6.6, +/-6.6), max footprint 5.6x5.6 -> strictly outside cross corridor |lx|<=2.75 or |lz|<=2.75
    const cornerOffsets = [
      { ox: -6.6, oz: -6.6 },
      { ox: 6.6, oz: -6.6 },
      { ox: -6.6, oz: 6.6 },
      { ox: 6.6, oz: 6.6 },
    ];

    const pits = [];
    const toiletSpots = [];
    const itemSpawns = [];
    const trapSpots = [];
    const mobSpawners = [];
    const floorZones = [];

    for (let i = 0; i < rooms.length; i += 1) {
      const rm = rooms[i];
      floorZones.push({
        x: rm.cx,
        z: rm.cz,
        w: 20,
        d: 20,
        style: floorStyleFor(rm.type, themeId),
      });

      if (isRestroom(rm.c, rm.r)) {
        continue;
      }

      const emptyCornerCenters = [];
      let pitsInRoom = 0;

      if (isSpawn(rm.c, rm.r)) {
        // Keep spawn room clear of pits & blocking walls (all 4 corners usable for items)
        for (let k = 0; k < 4; k += 1) {
          emptyCornerCenters.push({
            x: rm.cx + cornerOffsets[k].ox,
            z: rm.cz + cornerOffsets[k].oz,
          });
        }
      } else if (rm.type === 'bathroom') {
        // Corner 0 holds the single toilet spot (no pit anywhere in bathroom)
        const tx = rm.cx - 5.5;
        const tz = rm.cz - 5.5;
        toiletSpots.push({ x: tx, z: tz });
        mobSpawners.push({ x: tx, z: tz });
        decorProps.push({ type: 'sink_mirror', x: rm.cx + 6.6, z: rm.cz - 9.4 });

        for (let k = 1; k < 4; k += 1) {
          const cx0 = rm.cx + cornerOffsets[k].ox;
          const cz0 = rm.cz + cornerOffsets[k].oz;
          if (rng() < 0.45) {
            walls.push(createWall(cx0, cz0, 3.2, 2.2, 2.2, 'bench'));
          } else {
            emptyCornerCenters.push({ x: cx0, z: cz0 });
          }
        }
      } else {
        const order = shuffleInPlace([0, 1, 2, 3], rng);
        for (let oi = 0; oi < order.length; oi += 1) {
          const k = order[oi];
          const cx0 = rm.cx + cornerOffsets[k].ox;
          const cz0 = rm.cz + cornerOffsets[k].oz;
          if (pitsInRoom < meta.maxPitsPerRoom && rng() < meta.pitProb) {
            pits.push(createPit(cx0, cz0, 4.4, 4.4));
            pitsInRoom += 1;
          } else if (rng() < 0.5) {
            const fw = 2.6 + rng() * 1.8;
            const fd = 2.2 + rng() * 2.0;
            const fh = themeId === 'mansion' && rm.type === 'library' ? 3.6 : 1.6 + rng() * 1.4;
            walls.push(createWall(cx0, cz0, Number(fw.toFixed(2)), Number(fd.toFixed(2)), Number(fh.toFixed(2)), furnitureKindFor(rm.type, themeId)));
          } else {
            emptyCornerCenters.push({ x: cx0, z: cz0 });
            if (rm.type === 'sewer') {
              mobSpawners.push({ x: cx0, z: cz0 });
            }
          }
        }

        // 1 trap spot per non-spawn, non-restroom room on a corridor arm
        const trapArms = [
          { x: rm.cx - 4.0, z: rm.cz },
          { x: rm.cx + 4.0, z: rm.cz },
          { x: rm.cx, z: rm.cz - 4.0 },
          { x: rm.cx, z: rm.cz + 4.0 },
        ];
        const tp = trapArms[Math.floor(rng() * trapArms.length)];
        trapSpots.push({ x: tp.x, z: tp.z });
      }

      // Collect 3 valid itemSpawn spots per non-restroom room
      const candidates = [
        { x: rm.cx - 5.5, z: rm.cz },
        { x: rm.cx + 5.5, z: rm.cz },
        { x: rm.cx, z: rm.cz - 5.5 },
        { x: rm.cx, z: rm.cz + 5.5 },
      ].concat(emptyCornerCenters);
      shuffleInPlace(candidates, rng);
      let added = 0;
      for (let ci = 0; ci < candidates.length && added < 3; ci += 1) {
        const cand = candidates[ci];
        if (isSpotClear(cand.x, cand.z, 0.55, walls, pits)) {
          itemSpawns.push({ x: Number(cand.x.toFixed(2)), z: Number(cand.z.toFixed(2)) });
          added += 1;
        }
      }
    }

    // Spawn points: 4x2 grid around spawn center (spacing 1.6), strictly inside cross corridor
    const spawnCenter = cellCenter(cSpawn, rSpawn);
    const spawnPoints = [];
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < 4; col += 1) {
        spawnPoints.push({
          x: Number((spawnCenter.cx + (col - 1.5) * 1.6).toFixed(2)),
          z: Number((spawnCenter.cz + (row - 0.5) * 1.6).toFixed(2)),
        });
      }
    }
    const starterFlashlightPos = {
      x: spawnCenter.cx,
      z: spawnCenter.cz - 4.0,
    };

    // Chandeliers: 1 per room; AT MOST 6 with hasLight: true (spawn, restroom, + 4 spread rooms)
    const litKeys = new Set([cellKey(cSpawn, rSpawn), cellKey(cRest, rRest)]);
    const extraCandidates = [
      cellKey(0, 1),
      cellKey(3, 1),
      cellKey(0, 2),
      cellKey(3, 2),
      cellKey(1, 1),
      cellKey(2, 2),
      cellKey(1, 2),
      cellKey(2, 1),
    ];
    for (let i = 0; i < extraCandidates.length && litKeys.size < 6; i += 1) {
      litKeys.add(extraCandidates[i]);
    }
    const chandeliers = rooms.map((rm) => ({
      x: rm.cx,
      z: rm.cz,
      color: meta.lightColor,
      hasLight: litKeys.has(cellKey(rm.c, rm.r)),
    }));

    // Nav graph (excludes restroom cell completely — safe zone for players!)
    const navNodes = [];
    const navEdges = [];
    const centerNodeIdByCell = {};

    for (let r = 0; r < GRID; r += 1) {
      for (let c = 0; c < GRID; c += 1) {
        if (isRestroom(c, r)) continue;
        const rm = roomAt(c, r);
        const id = `c_${c}_${r}`;
        navNodes.push({
          id,
          x: rm.cx,
          z: rm.cz,
          cell: { c, r },
          kind: 'center',
        });
        centerNodeIdByCell[cellKey(c, r)] = id;
      }
    }

    // Door nodes between connected non-restroom adjacent cells
    for (let r = 0; r < GRID; r += 1) {
      for (let c = 0; c < GRID; c += 1) {
        if (isRestroom(c, r)) continue;
        const rm = roomAt(c, r);
        if (c + 1 < GRID && !isRestroom(c + 1, r) && rm.links.e) {
          const doorId = `d_${c}_${r}_e`;
          navNodes.push({
            id: doorId,
            x: -HALF + (c + 1) * CELL,
            z: rm.cz,
            cell: { c, r },
            kind: 'door',
          });
          navEdges.push([centerNodeIdByCell[cellKey(c, r)], doorId]);
          navEdges.push([doorId, centerNodeIdByCell[cellKey(c + 1, r)]]);
        }
        if (r + 1 < GRID && !isRestroom(c, r + 1) && rm.links.s) {
          const doorId = `d_${c}_${r}_s`;
          navNodes.push({
            id: doorId,
            x: rm.cx,
            z: -HALF + (r + 1) * CELL,
            cell: { c, r },
            kind: 'door',
          });
          navEdges.push([centerNodeIdByCell[cellKey(c, r)], doorId]);
          navEdges.push([doorId, centerNodeIdByCell[cellKey(c, r + 1)]]);
        }
      }
    }

    // BFS distance from spawnCell to compute monsterSpawnNodes (dist >= 2)
    const distByKey = {};
    const spawnKey = cellKey(cSpawn, rSpawn);
    distByKey[spawnKey] = 0;
    const queue = [{ c: cSpawn, r: rSpawn }];
    while (queue.length > 0) {
      const curr = queue.shift();
      const cd = distByKey[cellKey(curr.c, curr.r)];
      const rm = roomAt(curr.c, curr.r);
      for (let i = 0; i < dirs.length; i += 1) {
        const d = dirs[i];
        if (!rm.links[d.a]) continue;
        const nc = curr.c + d.dc;
        const nr = curr.r + d.dr;
        if (isRestroom(nc, nr)) continue;
        const nk = cellKey(nc, nr);
        if (distByKey[nk] === undefined) {
          distByKey[nk] = cd + 1;
          queue.push({ c: nc, r: nr });
        }
      }
    }

    const monsterSpawnNodes = [];
    for (let r = 0; r < GRID; r += 1) {
      for (let c = 0; c < GRID; c += 1) {
        if (isRestroom(c, r)) continue;
        const d = distByKey[cellKey(c, r)];
        if (d !== undefined && d >= 2) {
          monsterSpawnNodes.push(centerNodeIdByCell[cellKey(c, r)]);
        }
      }
    }

    return {
      id: themeId,
      theme: themeId,
      seed,
      name: meta.name,
      half: HALF,
      walls,
      pits,
      exitDoor,
      exitToilets,
      spawnPoints,
      starterFlashlightPos,
      itemSpawns,
      toiletSpots,
      trapSpots,
      mobSpawners,
      floorZones,
      chandeliers,
      decorProps,
      rooms,
      navNodes,
      navEdges,
      monsterSpawnNodes,
      spawnCell,
      restroomCell,
    };
  }

  return {
    generateMap,
    mulberry32,
    GRID,
    CELL,
    HALF,
  };
});
