'use strict';

const {
  BL_GOAL_MODES,
  BL_OBSTACLE_DENSITIES,
  isPlayableCell,
  cellKey,
  edgeKey,
  addWallEdgesToSet,
} = require('./maps');

const BL_LIMITS = {
  MIN: 2,
  MAX: 8,
};

const BL_PHASES = {
  PLAYING: 'BL_PLAYING',
  GAME_OVER: 'GAME_OVER',
};

const BL_ALLOWED_TURN_TIMERS = [30, 45, 60];
const BL_MAX_INVENTORY = 2;
const BL_SHIELD_TURNS = 3;

const BL_PLAYER_COLORS = [
  { key: 'yellow', name: 'Vàng', hex: '#facc15', darkHex: '#ca8a04', textHex: '#0f172a' },
  { key: 'green', name: 'Xanh lá', hex: '#22c55e', darkHex: '#15803d', textHex: '#ffffff' },
  { key: 'blue', name: 'Xanh dương', hex: '#3b82f6', darkHex: '#1d4ed8', textHex: '#ffffff' },
  { key: 'red', name: 'Đỏ', hex: '#ef4444', darkHex: '#b91c1c', textHex: '#ffffff' },
  { key: 'purple', name: 'Tím', hex: '#a855f7', darkHex: '#7e22ce', textHex: '#ffffff' },
  { key: 'orange', name: 'Cam', hex: '#f97316', darkHex: '#c2410c', textHex: '#ffffff' },
  { key: 'pink', name: 'Hồng', hex: '#ec4899', darkHex: '#be185d', textHex: '#ffffff' },
  { key: 'cyan', name: 'Ngọc lam', hex: '#06b6d4', darkHex: '#0e7490', textHex: '#ffffff' },
];

const BL_POWERUP_TYPES = {
  EXTRA_WALL: 'EXTRA_WALL',
  SHIELD: 'SHIELD',
  DOUBLE_STEP: 'DOUBLE_STEP',
  PHASE_WALK: 'PHASE_WALK',
  WALL_BREAKER: 'WALL_BREAKER',
  FREEZE: 'FREEZE',
};

const BL_POWERUPS = {
  EXTRA_WALL: {
    id: 'EXTRA_WALL',
    icon: '🧱',
    name: '+1 Tường',
    desc: 'Cộng ngay 1 tường vào kho (không tốn ô túi)',
    instant: true,
    weight: 22,
  },
  SHIELD: {
    id: 'SHIELD',
    icon: '🛡️',
    name: 'Khiên băng (3 lượt)',
    desc: 'Tự kích hoạt ngay khi nhặt, chặn Đóng băng trong 3 lượt',
    instant: true,
    weight: 16,
  },
  DOUBLE_STEP: {
    id: 'DOUBLE_STEP',
    icon: '⚡',
    name: 'Đi 2 bước',
    desc: 'Di chuyển liên tiếp 2 bước trong lượt này',
    instant: false,
    weight: 20,
  },
  PHASE_WALK: {
    id: 'PHASE_WALK',
    icon: '👻',
    name: 'Xuyên tường',
    desc: 'Bước đi lượt này đi xuyên qua 1 bức tường',
    instant: false,
    weight: 16,
  },
  WALL_BREAKER: {
    id: 'WALL_BREAKER',
    icon: '🔨',
    name: 'Phá tường',
    desc: 'Phá 1 tường do người chơi đặt (không mất lượt đi)',
    instant: false,
    weight: 14,
  },
  FREEZE: {
    id: 'FREEZE',
    icon: '❄️',
    name: 'Đóng băng',
    desc: 'Làm 1 đối thủ mất 1 lượt kế tiếp (bị Khiên chặn)',
    instant: false,
    weight: 12,
  },
};

const ORTHO_DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

function createDefaultBLConfig() {
  return {
    obstacleDensity: BL_OBSTACLE_DENSITIES.MEDIUM,
    powerupsEnabled: true,
    turnSeconds: 45,
  };
}

function sanitizeBLConfigPatch(currentConfig, patch = {}) {
  const base = { ...createDefaultBLConfig(), ...(currentConfig || {}) };
  if (!patch || typeof patch !== 'object') {
    return { ok: true, config: base };
  }

  if (patch.obstacleDensity !== undefined) {
    if (!Object.values(BL_OBSTACLE_DENSITIES).includes(patch.obstacleDensity)) {
      return { ok: false, error: 'Mức chướng ngại vật không hợp lệ.' };
    }
    base.obstacleDensity = patch.obstacleDensity;
  }

  if (patch.powerupsEnabled !== undefined) {
    base.powerupsEnabled = Boolean(patch.powerupsEnabled);
  }

  if (patch.turnSeconds !== undefined) {
    const sec = Number(patch.turnSeconds);
    if (!BL_ALLOWED_TURN_TIMERS.includes(sec)) {
      return { ok: false, error: 'Thời gian lượt chỉ hỗ trợ 30, 45 hoặc 60 giây.' };
    }
    base.turnSeconds = sec;
  }

  return { ok: true, config: base };
}

function buildBoardIndex(mapSpec, stoneCells = [], walls = []) {
  const stoneSet = new Set();
  for (const s of stoneCells) {
    stoneSet.add(cellKey(s.r, s.c));
  }
  const blockedEdges = new Set();
  const wallById = new Map();
  for (const w of walls) {
    addWallEdgesToSet(w, blockedEdges);
    if (w.id) wallById.set(w.id, w);
  }
  return { mapSpec, stoneSet, blockedEdges, wallById };
}

function isGoalCell(mapSpec, spawnSpec, r, c) {
  if (!mapSpec || !spawnSpec) return false;
  if (mapSpec.goalMode === BL_GOAL_MODES.OPPOSITE_EDGE) {
    return r === spawnSpec.goalRow;
  }
  return Boolean(mapSpec.crown && r === mapSpec.crown.r && c === mapSpec.crown.c);
}

function computeShortestDistance(mapSpec, stoneSet, blockedEdges, startPos, spawnSpec) {
  if (!startPos || !spawnSpec) return Infinity;
  if (isGoalCell(mapSpec, spawnSpec, startPos.r, startPos.c)) return 0;

  const startKey = cellKey(startPos.r, startPos.c);
  const visited = new Set([startKey]);
  const queue = [{ r: startPos.r, c: startPos.c, d: 0 }];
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
      if (isGoalCell(mapSpec, spawnSpec, nr, nc)) {
        return nd;
      }
      visited.add(nk);
      queue.push({ r: nr, c: nc, d: nd });
    }
  }
  return Infinity;
}

function getLegalMoves(mapSpec, stoneSet, blockedEdges, pawns, playerId, options = {}) {
  const phaseWalk = Boolean(options && options.phaseWalk);
  const me = pawns.find((p) => p.playerId === playerId);
  if (!me) return [];

  const occupiedMap = new Map();
  for (const p of pawns) {
    if (p.playerId !== playerId) {
      occupiedMap.set(cellKey(p.r, p.c), p);
    }
  }

  const movesByKey = new Map();
  function addMove(r, c, viaJump, viaPhase) {
    const k = cellKey(r, c);
    const prev = movesByKey.get(k);
    if (!prev || (prev.viaPhase && !viaPhase)) {
      movesByKey.set(k, { r, c, viaJump, viaPhase });
    }
  }

  for (const [dr, dc] of ORTHO_DIRS) {
    const nr = me.r + dr;
    const nc = me.c + dc;
    if (!isPlayableCell(mapSpec, nr, nc)) continue;
    const nk = cellKey(nr, nc);
    if (stoneSet.has(nk)) continue;

    const firstBlocked = blockedEdges.has(edgeKey(me.r, me.c, nr, nc));
    if (firstBlocked && !phaseWalk) continue;

    if (!occupiedMap.has(nk)) {
      addMove(nr, nc, false, firstBlocked);
      continue;
    }

    // Occupied by another pawn -> attempt straight jump
    const jr = nr + dr;
    const jc = nc + dc;
    const jKey = cellKey(jr, jc);
    const straightInBounds = isPlayableCell(mapSpec, jr, jc) && !stoneSet.has(jKey);
    const straightEdgeBlocked = straightInBounds
      ? blockedEdges.has(edgeKey(nr, nc, jr, jc))
      : true;
    const straightFree = straightInBounds && !straightEdgeBlocked && !occupiedMap.has(jKey);

    if (straightFree) {
      addMove(jr, jc, true, firstBlocked);
    } else {
      // Blocked behind rival pawn (by border, wall, stone cell, or a 3rd pawn) -> diagonal side-steps
      const sideDirs = [
        [dc, dr],
        [-dc, -dr],
      ];
      for (const [sdr, sdc] of sideDirs) {
        const sr = nr + sdr;
        const sc = nc + sdc;
        if (!isPlayableCell(mapSpec, sr, sc)) continue;
        const sk = cellKey(sr, sc);
        if (stoneSet.has(sk) || occupiedMap.has(sk)) continue;
        if (blockedEdges.has(edgeKey(nr, nc, sr, sc))) continue;
        addMove(sr, sc, true, firstBlocked);
      }
    }
  }

  return Array.from(movesByKey.values());
}

function validateWallPlacement(mapSpec, stoneSet, walls, pawns, candidate) {
  if (!candidate || typeof candidate !== 'object') {
    return { ok: false, error: 'Dữ liệu đặt tường không hợp lệ.' };
  }
  const r = Number(candidate.r);
  const c = Number(candidate.c);
  const orientation = candidate.orientation;
  if (!Number.isInteger(r) || !Number.isInteger(c) || (orientation !== 'H' && orientation !== 'V')) {
    return { ok: false, error: 'Tọa độ hoặc hướng tường không hợp lệ.' };
  }

  if (
    !isPlayableCell(mapSpec, r, c) ||
    !isPlayableCell(mapSpec, r + 1, c) ||
    !isPlayableCell(mapSpec, r, c + 1) ||
    !isPlayableCell(mapSpec, r + 1, c + 1)
  ) {
    return { ok: false, error: 'Tường phải nằm trọn bên trong bàn cờ.' };
  }

  for (const w of walls) {
    if (w.r === r && w.c === c) {
      return { ok: false, error: 'Vị trí này đã có tường hoặc cắt chéo tường khác.' };
    }
    if (orientation === 'H' && w.orientation === 'H' && w.r === r && Math.abs(w.c - c) === 1) {
      return { ok: false, error: 'Không thể đặt chồng lên tường ngang kế bên.' };
    }
    if (orientation === 'V' && w.orientation === 'V' && w.c === c && Math.abs(w.r - r) === 1) {
      return { ok: false, error: 'Không thể đặt chồng lên tường dọc kế bên.' };
    }
  }

  const nextBlockedEdges = new Set();
  for (const w of walls) {
    addWallEdgesToSet(w, nextBlockedEdges);
  }
  addWallEdgesToSet({ r, c, orientation }, nextBlockedEdges);

  for (const p of pawns) {
    const dist = computeShortestDistance(mapSpec, stoneSet, nextBlockedEdges, { r: p.r, c: p.c }, p.spawn);
    if (!Number.isFinite(dist)) {
      return {
        ok: false,
        error: `Không thể bịt kín hoàn toàn đường đến đích của ${p.name}!`,
      };
    }
  }

  return { ok: true };
}

function pickBestAutoMove(mapSpec, stoneSet, blockedEdges, pawns, playerId, options = {}, rng = Math.random) {
  const moves = getLegalMoves(mapSpec, stoneSet, blockedEdges, pawns, playerId, options);
  if (moves.length === 0) return null;

  const me = pawns.find((p) => p.playerId === playerId);
  if (!me) return moves[0];

  let bestDist = Infinity;
  let bestMoves = [];
  for (const mv of moves) {
    const d = computeShortestDistance(mapSpec, stoneSet, blockedEdges, mv, me.spawn);
    if (d < bestDist) {
      bestDist = d;
      bestMoves = [mv];
    } else if (d === bestDist) {
      bestMoves.push(mv);
    }
  }

  if (bestMoves.length === 0) {
    return moves[Math.floor(rng() * moves.length)];
  }
  return bestMoves[Math.floor(rng() * bestMoves.length)];
}

function pickWeightedPowerup(rng = Math.random) {
  const entries = Object.values(BL_POWERUPS);
  const totalWeight = entries.reduce((sum, item) => sum + item.weight, 0);
  let roll = rng() * totalWeight;
  for (const item of entries) {
    roll -= item.weight;
    if (roll <= 0) return item.id;
  }
  return entries[0].id;
}

module.exports = {
  BL_LIMITS,
  BL_PHASES,
  BL_ALLOWED_TURN_TIMERS,
  BL_MAX_INVENTORY,
  BL_SHIELD_TURNS,
  BL_PLAYER_COLORS,
  BL_POWERUP_TYPES,
  BL_POWERUPS,
  createDefaultBLConfig,
  sanitizeBLConfigPatch,
  buildBoardIndex,
  isGoalCell,
  computeShortestDistance,
  getLegalMoves,
  validateWallPlacement,
  pickBestAutoMove,
  pickWeightedPowerup,
};
