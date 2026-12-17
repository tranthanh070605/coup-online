'use strict';

const BL_GOAL_MODES = {
  OPPOSITE_EDGE: 'OPPOSITE_EDGE',
  CENTER_CROWN: 'CENTER_CROWN',
};

const BL_OBSTACLE_DENSITIES = {
  NONE: 'NONE',
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
};

const OBSTACLE_TARGETS = {
  NONE: { stones: 0, fixedWalls: 0 },
  LOW: { stones: 4, fixedWalls: 2 },
  MEDIUM: { stones: 8, fixedWalls: 4 },
  HIGH: { stones: 12, fixedWalls: 6 },
};

function buildFullMask(rows, cols) {
  const mask = [];
  for (let r = 0; r < rows; r += 1) {
    mask.push(new Array(cols).fill(true));
  }
  return mask;
}

function buildMaskFromRanges(rows, cols, ranges) {
  const mask = [];
  for (let r = 0; r < rows; r += 1) {
    const row = new Array(cols).fill(false);
    const [minC, maxC] = ranges[r] || [0, -1];
    for (let c = minC; c <= maxC; c += 1) {
      if (c >= 0 && c < cols) row[c] = true;
    }
    mask.push(row);
  }
  return mask;
}

function buildOctagonMask(size, center, maxManhattan) {
  const mask = [];
  for (let r = 0; r < size; r += 1) {
    const row = [];
    for (let c = 0; c < size; c += 1) {
      row.push(Math.abs(r - center) + Math.abs(c - center) <= maxManhattan);
    }
    mask.push(row);
  }
  return mask;
}

const PENTAGON_5_RANGES = [
  [4, 6],
  [3, 7],
  [2, 8],
  [1, 9],
  [0, 10],
  [0, 10],
  [0, 10],
  [0, 10],
  [1, 9],
  [1, 9],
  [1, 9],
  [2, 8],
];

const HEXAGON_6_RANGES = [
  [4, 6],
  [3, 7],
  [2, 8],
  [1, 9],
  [1, 9],
  [0, 10],
  [0, 10],
  [0, 10],
  [1, 9],
  [1, 9],
  [2, 8],
  [3, 7],
  [4, 6],
];

const HEPTAGON_7_RANGES = [
  [5, 7],
  [4, 8],
  [3, 9],
  [2, 10],
  [1, 11],
  [1, 11],
  [0, 12],
  [0, 12],
  [0, 12],
  [1, 11],
  [1, 11],
  [2, 10],
  [3, 9],
];

function getMapPreset(playerCount) {
  const count = Math.max(2, Math.min(8, Number(playerCount) || 2));

  switch (count) {
    case 2:
      return {
        id: 'SQUARE_DUEL',
        playerCount: 2,
        name: 'Đấu Trường Đối Đầu (2 người)',
        shapeLabel: 'Hình Vuông 9×9',
        rows: 9,
        cols: 9,
        goalMode: BL_GOAL_MODES.OPPOSITE_EDGE,
        crown: null,
        spawns: [
          { r: 0, c: 4, goalRow: 8, edgeLabel: 'Trên → Dưới' },
          { r: 8, c: 4, goalRow: 0, edgeLabel: 'Dưới → Trên' },
        ],
        mask: buildFullMask(9, 9),
        defaultWalls: 10,
        symmetry: 'ROT180',
      };

    case 3:
      return {
        id: 'SQUARE_3',
        playerCount: 3,
        name: 'Đỉnh Cao Tam Giác (3 người)',
        shapeLabel: 'Hình Vuông 11×11',
        rows: 11,
        cols: 11,
        goalMode: BL_GOAL_MODES.CENTER_CROWN,
        crown: { r: 5, c: 5 },
        spawns: [
          { r: 0, c: 5 },
          { r: 5, c: 10 },
          { r: 5, c: 0 },
        ],
        mask: buildFullMask(11, 11),
        defaultWalls: 6,
        symmetry: 'MIRROR_X',
      };

    case 4:
      return {
        id: 'SQUARE_4',
        playerCount: 4,
        name: 'Tứ Phương Tranh Bá (4 người)',
        shapeLabel: 'Hình Vuông 11×11',
        rows: 11,
        cols: 11,
        goalMode: BL_GOAL_MODES.CENTER_CROWN,
        crown: { r: 5, c: 5 },
        spawns: [
          { r: 0, c: 5 },
          { r: 5, c: 10 },
          { r: 10, c: 5 },
          { r: 5, c: 0 },
        ],
        mask: buildFullMask(11, 11),
        defaultWalls: 6,
        symmetry: 'ROT90',
      };

    case 5:
      return {
        id: 'PENTAGON_5',
        playerCount: 5,
        name: 'Đấu Trường Ngũ Giác (5 người)',
        shapeLabel: 'Hình Ngũ Giác',
        rows: 12,
        cols: 11,
        goalMode: BL_GOAL_MODES.CENTER_CROWN,
        crown: { r: 7, c: 5 },
        spawns: [
          { r: 0, c: 5 },
          { r: 5, c: 10 },
          { r: 11, c: 8 },
          { r: 11, c: 2 },
          { r: 5, c: 0 },
        ],
        mask: buildMaskFromRanges(12, 11, PENTAGON_5_RANGES),
        defaultWalls: 5,
        symmetry: 'MIRROR_X',
      };

    case 6:
      return {
        id: 'HEXAGON_6',
        playerCount: 6,
        name: 'Đấu Trường Lục Giác (6 người)',
        shapeLabel: 'Hình Lục Giác',
        rows: 13,
        cols: 11,
        goalMode: BL_GOAL_MODES.CENTER_CROWN,
        crown: { r: 6, c: 5 },
        spawns: [
          { r: 0, c: 5 },
          { r: 4, c: 9 },
          { r: 8, c: 9 },
          { r: 12, c: 5 },
          { r: 8, c: 1 },
          { r: 4, c: 1 },
        ],
        mask: buildMaskFromRanges(13, 11, HEXAGON_6_RANGES),
        defaultWalls: 5,
        symmetry: 'MIRROR_XY',
      };

    case 7:
      return {
        id: 'HEPTAGON_7',
        playerCount: 7,
        name: 'Đấu Trường Thất Giác (7 người)',
        shapeLabel: 'Hình Thất Giác',
        rows: 13,
        cols: 13,
        goalMode: BL_GOAL_MODES.CENTER_CROWN,
        crown: { r: 7, c: 6 },
        spawns: [
          { r: 0, c: 6 },
          { r: 4, c: 10 },
          { r: 8, c: 12 },
          { r: 12, c: 8 },
          { r: 12, c: 4 },
          { r: 8, c: 0 },
          { r: 4, c: 2 },
        ],
        mask: buildMaskFromRanges(13, 13, HEPTAGON_7_RANGES),
        defaultWalls: 4,
        symmetry: 'MIRROR_X',
      };

    case 8:
    default:
      return {
        id: 'OCTAGON_8',
        playerCount: 8,
        name: 'Đấu Trường Bát Giác (8 người)',
        shapeLabel: 'Hình Bát Giác',
        rows: 13,
        cols: 13,
        goalMode: BL_GOAL_MODES.CENTER_CROWN,
        crown: { r: 6, c: 6 },
        spawns: [
          { r: 0, c: 6 },
          { r: 3, c: 9 },
          { r: 6, c: 12 },
          { r: 9, c: 9 },
          { r: 12, c: 6 },
          { r: 9, c: 3 },
          { r: 6, c: 0 },
          { r: 3, c: 3 },
        ],
        mask: buildOctagonMask(13, 6, 8),
        defaultWalls: 4,
        symmetry: 'ROT90',
      };
  }
}

function isPlayableCell(mapSpec, r, c) {
  if (!mapSpec || !Array.isArray(mapSpec.mask)) return false;
  if (r < 0 || c < 0 || r >= mapSpec.rows || c >= mapSpec.cols) return false;
  return Boolean(mapSpec.mask[r] && mapSpec.mask[r][c]);
}

function countPlayableCells(mapSpec) {
  let count = 0;
  for (let r = 0; r < mapSpec.rows; r += 1) {
    for (let c = 0; c < mapSpec.cols; c += 1) {
      if (isPlayableCell(mapSpec, r, c)) count += 1;
    }
  }
  return count;
}

function cellKey(r, c) {
  return `${r},${c}`;
}

function edgeKey(r1, c1, r2, c2) {
  if (r1 < r2 || (r1 === r2 && c1 <= c2)) {
    return `${r1},${c1}-${r2},${c2}`;
  }
  return `${r2},${c2}-${r1},${c1}`;
}

function addWallEdgesToSet(wall, blockedSet) {
  if (wall.orientation === 'H') {
    blockedSet.add(edgeKey(wall.r, wall.c, wall.r + 1, wall.c));
    blockedSet.add(edgeKey(wall.r, wall.c + 1, wall.r + 1, wall.c + 1));
  } else {
    blockedSet.add(edgeKey(wall.r, wall.c, wall.r, wall.c + 1));
    blockedSet.add(edgeKey(wall.r + 1, wall.c, wall.r + 1, wall.c + 1));
  }
}

function isGoalCellLocal(mapSpec, spawnSpec, r, c) {
  if (mapSpec.goalMode === BL_GOAL_MODES.OPPOSITE_EDGE) {
    return r === spawnSpec.goalRow;
  }
  return Boolean(mapSpec.crown && r === mapSpec.crown.r && c === mapSpec.crown.c);
}

const ORTHO_DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

function bfsDistanceLocal(mapSpec, stoneSet, blockedEdges, spawnSpec) {
  const startKey = cellKey(spawnSpec.r, spawnSpec.c);
  if (isGoalCellLocal(mapSpec, spawnSpec, spawnSpec.r, spawnSpec.c)) return 0;

  const visited = new Set([startKey]);
  const queue = [{ r: spawnSpec.r, c: spawnSpec.c, d: 0 }];
  let head = 0;

  while (head < queue.length) {
    const cur = queue[head++];
    for (const [dr, dc] of ORTHO_DIRS) {
      const nr = cur.r + dr;
      const nc = cur.c + dc;
      if (!isPlayableCell(mapSpec, nr, nc)) continue;
      const nk = cellKey(nr, nc);
      if (visited.has(nk) || stoneSet.has(nk)) continue;
      if (blockedEdges.has(edgeKey(cur.r, cur.c, nr, nc))) continue;

      const nd = cur.d + 1;
      if (isGoalCellLocal(mapSpec, spawnSpec, nr, nc)) {
        return nd;
      }
      visited.add(nk);
      queue.push({ r: nr, c: nc, d: nd });
    }
  }
  return Infinity;
}

function checkAllPlayableConnected(mapSpec, stoneSet, blockedEdges) {
  let start = mapSpec.crown;
  if (!start || !isPlayableCell(mapSpec, start.r, start.c) || stoneSet.has(cellKey(start.r, start.c))) {
    start = mapSpec.spawns[0];
  }
  if (!start) return false;

  let expectedTotal = 0;
  for (let r = 0; r < mapSpec.rows; r += 1) {
    for (let c = 0; c < mapSpec.cols; c += 1) {
      if (isPlayableCell(mapSpec, r, c) && !stoneSet.has(cellKey(r, c))) {
        expectedTotal += 1;
      }
    }
  }

  const visited = new Set([cellKey(start.r, start.c)]);
  const queue = [{ r: start.r, c: start.c }];
  let head = 0;

  while (head < queue.length) {
    const cur = queue[head++];
    for (const [dr, dc] of ORTHO_DIRS) {
      const nr = cur.r + dr;
      const nc = cur.c + dc;
      if (!isPlayableCell(mapSpec, nr, nc)) continue;
      const nk = cellKey(nr, nc);
      if (visited.has(nk) || stoneSet.has(nk)) continue;
      if (blockedEdges.has(edgeKey(cur.r, cur.c, nr, nc))) continue;
      visited.add(nk);
      queue.push({ r: nr, c: nc });
    }
  }

  return visited.size === expectedTotal;
}

function checkBoardFairness(mapSpec, stoneSet, walls) {
  const blockedEdges = new Set();
  for (const w of walls) {
    addWallEdgesToSet(w, blockedEdges);
  }

  const distances = mapSpec.spawns.map((sp) => bfsDistanceLocal(mapSpec, stoneSet, blockedEdges, sp));
  if (distances.some((d) => !Number.isFinite(d))) {
    return { fair: false, distances };
  }
  const first = distances[0];
  if (!distances.every((d) => d === first)) {
    return { fair: false, distances };
  }
  if (!checkAllPlayableConnected(mapSpec, stoneSet, blockedEdges)) {
    return { fair: false, distances };
  }
  return { fair: true, distances };
}

function getCellOrbit(mapSpec, r, c) {
  const { rows, cols, symmetry } = mapSpec;
  const raw = [];
  if (symmetry === 'ROT180') {
    raw.push({ r, c });
    raw.push({ r: rows - 1 - r, c: cols - 1 - c });
  } else if (symmetry === 'ROT90') {
    const N = rows;
    raw.push({ r, c });
    raw.push({ r: c, c: N - 1 - r });
    raw.push({ r: N - 1 - r, c: N - 1 - c });
    raw.push({ r: N - 1 - c, c: r });
  } else if (symmetry === 'MIRROR_XY') {
    raw.push({ r, c });
    raw.push({ r, c: cols - 1 - c });
    raw.push({ r: rows - 1 - r, c });
    raw.push({ r: rows - 1 - r, c: cols - 1 - c });
  } else {
    // MIRROR_X
    raw.push({ r, c });
    raw.push({ r, c: cols - 1 - c });
  }

  const unique = [];
  const seen = new Set();
  for (const pt of raw) {
    const k = cellKey(pt.r, pt.c);
    if (!seen.has(k)) {
      seen.add(k);
      unique.push(pt);
    }
  }
  return unique;
}

function getWallOrbit(mapSpec, r, c, orientation) {
  const { rows, cols, symmetry } = mapSpec;
  const raw = [];
  if (symmetry === 'ROT180') {
    raw.push({ r, c, orientation });
    raw.push({ r: rows - 2 - r, c: cols - 2 - c, orientation });
  } else if (symmetry === 'ROT90') {
    const N = rows;
    let cur = { r, c, orientation };
    for (let i = 0; i < 4; i += 1) {
      raw.push(cur);
      cur = {
        r: cur.c,
        c: N - 2 - cur.r,
        orientation: cur.orientation === 'H' ? 'V' : 'H',
      };
    }
  } else if (symmetry === 'MIRROR_XY') {
    raw.push({ r, c, orientation });
    raw.push({ r, c: cols - 2 - c, orientation });
    raw.push({ r: rows - 2 - r, c, orientation });
    raw.push({ r: rows - 2 - r, c: cols - 2 - c, orientation });
  } else {
    // MIRROR_X
    raw.push({ r, c, orientation });
    raw.push({ r, c: cols - 2 - c, orientation });
  }

  const unique = [];
  const seen = new Set();
  for (const w of raw) {
    const k = `${w.r},${w.c},${w.orientation}`;
    if (!seen.has(k)) {
      seen.add(k);
      unique.push(w);
    }
  }
  return unique;
}

function isWallWithinPlayable(mapSpec, w) {
  return (
    isPlayableCell(mapSpec, w.r, w.c) &&
    isPlayableCell(mapSpec, w.r + 1, w.c) &&
    isPlayableCell(mapSpec, w.r, w.c + 1) &&
    isPlayableCell(mapSpec, w.r + 1, w.c + 1)
  );
}

function wallsConflict(w1, w2) {
  if (w1.r === w2.r && w1.c === w2.c) return true;
  if (w1.orientation === 'H' && w2.orientation === 'H' && w1.r === w2.r && Math.abs(w1.c - w2.c) === 1) {
    return true;
  }
  if (w1.orientation === 'V' && w2.orientation === 'V' && w1.c === w2.c && Math.abs(w1.r - w2.r) === 1) {
    return true;
  }
  return false;
}

function isEligibleStoneCell(mapSpec, r, c) {
  if (!isPlayableCell(mapSpec, r, c)) return false;
  if (mapSpec.crown && r === mapSpec.crown.r && c === mapSpec.crown.c) return false;
  if (mapSpec.goalMode === BL_GOAL_MODES.OPPOSITE_EDGE) {
    if (r === 0 || r === mapSpec.rows - 1) return false;
  }
  for (const sp of mapSpec.spawns) {
    const dist = Math.abs(r - sp.r) + Math.abs(c - sp.c);
    if (dist < 2) return false;
  }
  return true;
}

function wallTouchesSpawnOrCrown(mapSpec, w) {
  const adjacent = [
    { r: w.r, c: w.c },
    { r: w.r + 1, c: w.c },
    { r: w.r, c: w.c + 1 },
    { r: w.r + 1, c: w.c + 1 },
  ];
  for (const sp of mapSpec.spawns) {
    if (adjacent.some((a) => a.r === sp.r && a.c === sp.c)) {
      return true;
    }
  }
  return false;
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

function generateFairObstacles(mapSpec, density = BL_OBSTACLE_DENSITIES.MEDIUM, rng = Math.random) {
  const cleanDensity = OBSTACLE_TARGETS[density] ? density : BL_OBSTACLE_DENSITIES.MEDIUM;
  const target = OBSTACLE_TARGETS[cleanDensity];
  if (cleanDensity === BL_OBSTACLE_DENSITIES.NONE) {
    return { stoneCells: [], fixedWalls: [] };
  }

  const stoneCells = [];
  const stoneSet = new Set();
  const fixedWalls = [];

  // 1. Generate symmetric stone cells
  const cellCandidates = [];
  for (let r = 0; r < mapSpec.rows; r += 1) {
    for (let c = 0; c < mapSpec.cols; c += 1) {
      if (isPlayableCell(mapSpec, r, c)) {
        cellCandidates.push({ r, c });
      }
    }
  }
  shuffleInPlace(cellCandidates, rng);

  let stoneAttempts = 0;
  for (const cand of cellCandidates) {
    if (stoneCells.length >= target.stones || stoneAttempts >= 90) break;
    stoneAttempts += 1;
    const orbit = getCellOrbit(mapSpec, cand.r, cand.c);
    if (stoneCells.length + orbit.length > target.stones + 2) continue;

    let validOrbit = true;
    for (const pt of orbit) {
      if (!isEligibleStoneCell(mapSpec, pt.r, pt.c) || stoneSet.has(cellKey(pt.r, pt.c))) {
        validOrbit = false;
        break;
      }
    }
    if (!validOrbit) continue;

    const addedKeys = [];
    for (const pt of orbit) {
      const k = cellKey(pt.r, pt.c);
      stoneSet.add(k);
      addedKeys.push(k);
    }

    const check = checkBoardFairness(mapSpec, stoneSet, fixedWalls);
    if (check.fair) {
      for (const pt of orbit) {
        stoneCells.push({ r: pt.r, c: pt.c });
      }
    } else {
      for (const k of addedKeys) {
        stoneSet.delete(k);
      }
    }
  }

  // 2. Generate symmetric fixed stone walls
  const wallCandidates = [];
  for (let r = 0; r < mapSpec.rows - 1; r += 1) {
    for (let c = 0; c < mapSpec.cols - 1; c += 1) {
      for (const orientation of ['H', 'V']) {
        const w = { r, c, orientation };
        if (isWallWithinPlayable(mapSpec, w)) {
          wallCandidates.push(w);
        }
      }
    }
  }
  shuffleInPlace(wallCandidates, rng);

  let wallSeq = 0;
  let wallAttempts = 0;
  for (const cand of wallCandidates) {
    if (fixedWalls.length >= target.fixedWalls || wallAttempts >= 90) break;
    wallAttempts += 1;

    const orbit = getWallOrbit(mapSpec, cand.r, cand.c, cand.orientation);
    if (fixedWalls.length + orbit.length > target.fixedWalls + 2) continue;

    let validOrbit = true;
    for (let i = 0; i < orbit.length; i += 1) {
      const w = orbit[i];
      if (!isWallWithinPlayable(mapSpec, w) || wallTouchesSpawnOrCrown(mapSpec, w)) {
        validOrbit = false;
        break;
      }
      if (fixedWalls.some((fw) => wallsConflict(fw, w))) {
        validOrbit = false;
        break;
      }
      for (let j = i + 1; j < orbit.length; j += 1) {
        if (wallsConflict(w, orbit[j])) {
          validOrbit = false;
          break;
        }
      }
      if (!validOrbit) break;
    }
    if (!validOrbit) continue;

    const candidateWalls = fixedWalls.concat(orbit);
    const check = checkBoardFairness(mapSpec, stoneSet, candidateWalls);
    if (check.fair) {
      for (const w of orbit) {
        wallSeq += 1;
        fixedWalls.push({
          id: `fw-${wallSeq}`,
          r: w.r,
          c: w.c,
          orientation: w.orientation,
          ownerId: null,
          fixed: true,
        });
      }
    }
  }

  return { stoneCells, fixedWalls };
}

module.exports = {
  BL_GOAL_MODES,
  BL_OBSTACLE_DENSITIES,
  OBSTACLE_TARGETS,
  getMapPreset,
  isPlayableCell,
  countPlayableCells,
  cellKey,
  edgeKey,
  addWallEdgesToSet,
  checkBoardFairness,
  getCellOrbit,
  getWallOrbit,
  generateFairObstacles,
};
