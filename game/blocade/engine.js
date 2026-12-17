'use strict';

const { initFxState, pushFxEvent, clearFxEvents, snapshotFxEvents } = require('../fxQueue');
const {
  getMapPreset,
  isPlayableCell,
  cellKey,
  generateFairObstacles,
} = require('./maps');
const {
  BL_LIMITS,
  BL_PHASES,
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
} = require('./rules');

const REACTION_COOLDOWN_MS = 2500;

function shuffleArray(list, rng = Math.random) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function createBlocadeEngine(onStateChange = () => {}, timersOverride = {}) {
  function pushLog(room, text) {
    room.logs.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ts: Date.now(),
      text,
    });
    if (room.logs.length > 100) room.logs.length = 100;
  }

  function clearTimer(room) {
    if (room._blTimer) {
      clearTimeout(room._blTimer);
      room._blTimer = null;
    }
    if (room.bl) {
      room.bl.timerEndsAt = null;
    }
  }

  function bumpStep(room) {
    clearTimer(room);
    if (room.bl) {
      room.bl.stepSeq = (room.bl.stepSeq || 0) + 1;
    }
    return room.bl ? room.bl.stepSeq : 0;
  }

  function getTurnDurationMs(room) {
    if (Number.isFinite(timersOverride.BL_TURN) && timersOverride.BL_TURN > 0) {
      return timersOverride.BL_TURN;
    }
    const sec = room.blConfig?.turnSeconds || 45;
    return sec * 1000;
  }

  function scheduleTurnTimer(room) {
    const bl = room.bl;
    if (!bl || room.phase !== BL_PHASES.PLAYING) return;
    const seq = bumpStep(room);
    const durationMs = getTurnDurationMs(room);
    bl.timerEndsAt = Date.now() + durationMs;
    room._blTimer = setTimeout(() => {
      if (!room.bl || room.bl.stepSeq !== seq || room.phase !== BL_PHASES.PLAYING) return;
      room._blTimer = null;
      handleTurnTimeout(room);
      onStateChange(room);
    }, durationMs);
  }

  function emitFx(room, type, payload = {}) {
    if (!room.bl) return null;
    return pushFxEvent(room.bl, type, payload, { maxSize: 28 });
  }

  function getActivePawn(room) {
    const bl = room.bl;
    if (!bl) return null;
    const activeId = bl.turnOrder[bl.currentTurnIndex];
    return bl.pawns.find((p) => p.playerId === activeId) || null;
  }

  function getPawnById(room, playerId) {
    if (!room.bl) return null;
    return room.bl.pawns.find((p) => p.playerId === playerId) || null;
  }

  function spawnPowerupOnBoard(room, rng = Math.random) {
    const bl = room.bl;
    if (!bl || !room.blConfig?.powerupsEnabled) return null;

    const maxOnBoard = Math.min(4, Math.max(2, Math.ceil(bl.pawns.length / 2) + 1));
    if (bl.powerupsOnBoard.length >= maxOnBoard) return null;

    const occupied = new Set();
    for (const p of bl.pawns) occupied.add(cellKey(p.r, p.c));
    for (const s of bl.stoneCells) occupied.add(cellKey(s.r, s.c));
    for (const item of bl.powerupsOnBoard) occupied.add(cellKey(item.r, item.c));
    if (bl.map.crown) occupied.add(cellKey(bl.map.crown.r, bl.map.crown.c));

    const candidates = [];
    for (let r = 0; r < bl.map.rows; r += 1) {
      for (let c = 0; c < bl.map.cols; c += 1) {
        if (!isPlayableCell(bl.map, r, c)) continue;
        if (occupied.has(cellKey(r, c))) continue;
        if (bl.map.goalMode === 'OPPOSITE_EDGE' && (r === 0 || r === bl.map.rows - 1)) continue;
        const tooCloseToPawn = bl.pawns.some((p) => Math.abs(p.r - r) + Math.abs(p.c - c) < 2);
        if (tooCloseToPawn) continue;
        candidates.push({ r, c });
      }
    }

    if (candidates.length === 0) return null;
    const pos = candidates[Math.floor(rng() * candidates.length)];
    const type = pickWeightedPowerup(rng);
    bl.powerupSeq += 1;
    const item = {
      id: `pu-${bl.powerupSeq}`,
      r: pos.r,
      c: pos.c,
      type,
    };
    bl.powerupsOnBoard.push(item);
    return item;
  }

  function applyPickupIfPresent(room, pawn) {
    const bl = room.bl;
    const idx = bl.powerupsOnBoard.findIndex((it) => it.r === pawn.r && it.c === pawn.c);
    if (idx === -1) return null;

    const item = bl.powerupsOnBoard[idx];
    const meta = BL_POWERUPS[item.type];
    if (!meta) {
      bl.powerupsOnBoard.splice(idx, 1);
      return null;
    }

    if (item.type === BL_POWERUP_TYPES.EXTRA_WALL) {
      bl.powerupsOnBoard.splice(idx, 1);
      pawn.wallsLeft += 1;
      bl.statsById[pawn.playerId].itemsPicked += 1;
      pushLog(room, `🧱 ${pawn.name} nhặt vật phẩm +1 Tường (còn ${pawn.wallsLeft} tường).`);
      emitFx(room, 'POWERUP_PICKUP', {
        playerId: pawn.playerId,
        r: pawn.r,
        c: pawn.c,
        itemType: item.type,
        icon: meta.icon,
        label: '+1 Tường',
      });
      return item;
    }

    if (item.type === BL_POWERUP_TYPES.SHIELD) {
      bl.powerupsOnBoard.splice(idx, 1);
      pawn.shieldTurns = BL_SHIELD_TURNS;
      bl.statsById[pawn.playerId].itemsPicked += 1;
      pushLog(room, `🛡️ ${pawn.name} nhặt & kích hoạt ngay Khiên băng (chặn Đóng băng trong ${BL_SHIELD_TURNS} lượt)!`);
      emitFx(room, 'SHIELD_ACTIVATED', {
        playerId: pawn.playerId,
        r: pawn.r,
        c: pawn.c,
        turns: BL_SHIELD_TURNS,
        icon: meta.icon,
        label: 'Khiên 3 lượt!',
      });
      return item;
    }

    if (pawn.inventory.length >= BL_MAX_INVENTORY) {
      pushLog(room, `🎒 Túi của ${pawn.name} đã đầy (${BL_MAX_INVENTORY}/${BL_MAX_INVENTORY}), vật phẩm vẫn nằm lại trên bàn.`);
      return null;
    }

    bl.powerupsOnBoard.splice(idx, 1);
    pawn.inventory.push(item.type);
    bl.statsById[pawn.playerId].itemsPicked += 1;
    pushLog(room, `${meta.icon} ${pawn.name} nhặt được "${meta.name}".`);
    emitFx(room, 'POWERUP_PICKUP', {
      playerId: pawn.playerId,
      r: pawn.r,
      c: pawn.c,
      itemType: item.type,
      icon: meta.icon,
      label: meta.name,
    });
    return item;
  }

  function finishGame(room, winnerId) {
    const bl = room.bl;
    if (!bl) return;
    clearTimer(room);
    room.phase = BL_PHASES.GAME_OVER;
    bl.winnerId = winnerId;

    const { stoneSet, blockedEdges } = buildBoardIndex(bl.map, bl.stoneCells, bl.walls);
    const rankings = bl.pawns.map((p) => {
      const dist = p.playerId === winnerId
        ? 0
        : computeShortestDistance(bl.map, stoneSet, blockedEdges, { r: p.r, c: p.c }, p.spawn);
      return {
        playerId: p.playerId,
        name: p.name,
        color: p.color,
        distanceLeft: Number.isFinite(dist) ? dist : 999,
        wallsLeft: p.wallsLeft,
        stats: { ...(bl.statsById[p.playerId] || {}) },
        isWinner: p.playerId === winnerId,
      };
    });

    rankings.sort((a, b) => {
      if (a.isWinner !== b.isWinner) return a.isWinner ? -1 : 1;
      if (a.distanceLeft !== b.distanceLeft) return a.distanceLeft - b.distanceLeft;
      return b.wallsLeft - a.wallsLeft;
    });
    bl.rankings = rankings;

    const winner = getPawnById(room, winnerId);
    pushLog(room, `👑 ${winner ? winner.name : 'Người chơi'} đã về đích và giành chiến thắng!`);
    emitFx(room, 'GAME_WON', {
      winnerId,
      winnerName: winner ? winner.name : '',
      r: winner ? winner.r : 0,
      c: winner ? winner.c : 0,
    });
  }

  function advanceTurn(room) {
    const bl = room.bl;
    if (!bl || room.phase !== BL_PHASES.PLAYING) return;

    const prevPawn = getActivePawn(room);
    if (prevPawn) {
      prevPawn.freezeImmune = false;
    }

    bl.turnMod = null;
    bl.stepsRemaining = 0;
    bl.usedItemThisTurn = false;
    bl.pendingCancelItem = null;

    const n = bl.turnOrder.length;
    for (let hop = 0; hop < n; hop += 1) {
      bl.currentTurnIndex = (bl.currentTurnIndex + 1) % n;
      bl.turnNumber += 1;

      const nextPawn = getActivePawn(room);
      if (!nextPawn) break;

      if (nextPawn.shieldTurns > 0) {
        nextPawn.shieldTurns -= 1;
      }

      if (nextPawn.frozenTurns > 0) {
        nextPawn.frozenTurns -= 1;
        nextPawn.freezeImmune = true;
        pushLog(room, `❄️ ${nextPawn.name} bị đóng băng nên mất lượt này!`);
        emitFx(room, 'TURN_SKIPPED_FROZEN', {
          playerId: nextPawn.playerId,
          r: nextPawn.r,
          c: nextPawn.c,
        });
        continue;
      }
      break;
    }

    if (room.blConfig?.powerupsEnabled && bl.turnNumber >= bl.nextPowerupSpawnTurn) {
      spawnPowerupOnBoard(room);
      const interval = Math.max(2, Math.floor(n * 0.75));
      bl.nextPowerupSpawnTurn = bl.turnNumber + interval;
    }

    scheduleTurnTimer(room);
  }

  function handleTurnTimeout(room) {
    const bl = room.bl;
    if (!bl || room.phase !== BL_PHASES.PLAYING) return;
    const active = getActivePawn(room);
    if (!active) return;

    const { stoneSet, blockedEdges } = buildBoardIndex(bl.map, bl.stoneCells, bl.walls);
    const best = pickBestAutoMove(
      bl.map,
      stoneSet,
      blockedEdges,
      bl.pawns,
      active.playerId,
      { phaseWalk: bl.turnMod === BL_POWERUP_TYPES.PHASE_WALK },
    );

    if (best) {
      active.r = best.r;
      active.c = best.c;
      bl.statsById[active.playerId].moves += 1;
      pushLog(room, `⏱️ Hết giờ! ${active.name} tự động bước tới (${best.r + 1}, ${best.c + 1}).`);
      applyPickupIfPresent(room, active);
      if (isGoalCell(bl.map, active.spawn, active.r, active.c)) {
        finishGame(room, active.playerId);
        return;
      }
    } else {
      pushLog(room, `⏱️ Hết giờ! ${active.name} bỏ qua lượt.`);
    }

    advanceTurn(room);
  }

  function syncConfigForPlayerCount(room) {
    if (!room.blConfig) {
      room.blConfig = createDefaultBLConfig();
    }
  }

  function updateConfig(room, requesterId, patch = {}) {
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Chỉ chỉnh cấu hình được ở sảnh chờ.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được chỉnh cấu hình.' };
    }
    const res = sanitizeBLConfigPatch(room.blConfig, patch);
    if (!res.ok) return res;
    room.blConfig = res.config;
    return { ok: true };
  }

  function startGame(room, requesterId) {
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Ván đấu đã bắt đầu.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có thể bắt đầu ván.' };
    }
    const count = room.players.length;
    if (count < BL_LIMITS.MIN || count > BL_LIMITS.MAX) {
      return {
        ok: false,
        error: `Chặn Đường hỗ trợ từ ${BL_LIMITS.MIN} đến ${BL_LIMITS.MAX} người (hiện có ${count}).`,
      };
    }

    syncConfigForPlayerCount(room);
    const mapSpec = getMapPreset(count);
    const { stoneCells, fixedWalls } = generateFairObstacles(mapSpec, room.blConfig.obstacleDensity);

    const shuffledPlayers = shuffleArray(room.players);
    const pawns = shuffledPlayers.map((p, idx) => {
      const spawn = mapSpec.spawns[idx];
      const color = BL_PLAYER_COLORS[idx % BL_PLAYER_COLORS.length];
      p.alive = true;
      return {
        playerId: p.id,
        name: p.name,
        seatIndex: idx,
        color,
        r: spawn.r,
        c: spawn.c,
        spawn,
        wallsLeft: mapSpec.defaultWalls,
        inventory: [],
        frozenTurns: 0,
        freezeImmune: false,
        shieldTurns: 0,
      };
    });

    const statsById = {};
    for (const p of pawns) {
      statsById[p.playerId] = {
        moves: 0,
        wallsPlaced: 0,
        itemsPicked: 0,
        itemsUsed: 0,
      };
    }

    const turnOrder = pawns.map((p) => p.playerId);
    const startIdx = Math.floor(Math.random() * turnOrder.length);

    room.phase = BL_PHASES.PLAYING;
    room.logs = [];
    room.bl = {
      map: mapSpec,
      stoneCells,
      walls: fixedWalls,
      wallSeq: fixedWalls.length,
      pawns,
      turnOrder,
      currentTurnIndex: startIdx,
      turnNumber: 1,
      turnMod: null,
      stepsRemaining: 0,
      usedItemThisTurn: false,
      pendingCancelItem: null,
      powerupsOnBoard: [],
      powerupSeq: 0,
      nextPowerupSpawnTurn: Math.max(2, Math.floor(count * 0.75)) + 1,
      winnerId: null,
      rankings: [],
      statsById,
      chat: [],
      reactionAtById: {},
      stepSeq: 0,
      timerEndsAt: null,
    };
    initFxState(room.bl);
    clearFxEvents(room.bl);

    if (room.blConfig.powerupsEnabled) {
      const initialItems = count >= 5 ? 2 : 1;
      for (let i = 0; i < initialItems; i += 1) {
        spawnPowerupOnBoard(room);
      }
    }

    const starter = getActivePawn(room);
    pushLog(room, `🧱 Ván đấu ${mapSpec.name} bắt đầu! ${starter.name} đi lượt đầu tiên.`);
    scheduleTurnTimer(room);
    return { ok: true };
  }

  function handleMove(room, playerId, payload = {}) {
    if (room.phase !== BL_PHASES.PLAYING || !room.bl) {
      return { ok: false, error: 'Ván đấu chưa sẵn sàng.' };
    }
    const bl = room.bl;
    const active = getActivePawn(room);
    if (!active || active.playerId !== playerId) {
      return { ok: false, error: 'Chưa tới lượt của bạn.' };
    }

    const targetR = Number(payload.r);
    const targetC = Number(payload.c);
    const { stoneSet, blockedEdges } = buildBoardIndex(bl.map, bl.stoneCells, bl.walls);
    const phaseWalk = bl.turnMod === BL_POWERUP_TYPES.PHASE_WALK;
    const legal = getLegalMoves(bl.map, stoneSet, blockedEdges, bl.pawns, playerId, { phaseWalk });
    const chosen = legal.find((m) => m.r === targetR && m.c === targetC);

    if (!chosen) {
      return { ok: false, error: 'Ô di chuyển không hợp lệ.' };
    }

    active.r = chosen.r;
    active.c = chosen.c;
    bl.statsById[playerId].moves += 1;
    bl.pendingCancelItem = null;

    if (chosen.viaPhase) {
      pushLog(room, `👻 ${active.name} bước xuyên tường tới (${chosen.r + 1}, ${chosen.c + 1})!`);
    } else if (chosen.viaJump) {
      pushLog(room, `🦘 ${active.name} nhảy qua đối thủ tới (${chosen.r + 1}, ${chosen.c + 1}).`);
    }

    applyPickupIfPresent(room, active);

    if (isGoalCell(bl.map, active.spawn, active.r, active.c)) {
      finishGame(room, playerId);
      return { ok: true };
    }

    if (bl.turnMod === BL_POWERUP_TYPES.DOUBLE_STEP && bl.stepsRemaining > 1) {
      bl.stepsRemaining -= 1;
      const nextLegal = getLegalMoves(bl.map, stoneSet, blockedEdges, bl.pawns, playerId, { phaseWalk: false });
      if (nextLegal.length > 0) {
        return { ok: true };
      }
    }

    advanceTurn(room);
    return { ok: true };
  }

  function handlePlaceWall(room, playerId, payload = {}) {
    if (room.phase !== BL_PHASES.PLAYING || !room.bl) {
      return { ok: false, error: 'Ván đấu chưa sẵn sàng.' };
    }
    const bl = room.bl;
    const active = getActivePawn(room);
    if (!active || active.playerId !== playerId) {
      return { ok: false, error: 'Chưa tới lượt của bạn.' };
    }
    if (bl.turnMod === BL_POWERUP_TYPES.DOUBLE_STEP || bl.turnMod === BL_POWERUP_TYPES.PHASE_WALK) {
      return { ok: false, error: 'Bạn đang kích hoạt kỹ năng di chuyển, hãy bước đi hoặc bấm Hủy trước khi đặt tường.' };
    }
    if (active.wallsLeft <= 0) {
      return { ok: false, error: 'Bạn đã dùng hết tường!' };
    }

    const r = Number(payload.r);
    const c = Number(payload.c);
    const orientation = payload.orientation;
    const { stoneSet } = buildBoardIndex(bl.map, bl.stoneCells, bl.walls);
    const check = validateWallPlacement(bl.map, stoneSet, bl.walls, bl.pawns, { r, c, orientation });
    if (!check.ok) return check;

    bl.wallSeq += 1;
    const wall = {
      id: `w-${bl.wallSeq}`,
      r,
      c,
      orientation,
      ownerId: playerId,
      ownerColor: active.color.hex,
      fixed: false,
    };
    bl.walls.push(wall);
    active.wallsLeft -= 1;
    bl.statsById[playerId].wallsPlaced += 1;

    pushLog(
      room,
      `🧱 ${active.name} đặt tường ${orientation === 'H' ? 'ngang' : 'dọc'} tại (${r + 1}, ${c + 1}) (còn ${active.wallsLeft}).`,
    );
    emitFx(room, 'WALL_PLACED', {
      playerId,
      wallId: wall.id,
      r,
      c,
      orientation,
      color: active.color.hex,
    });

    advanceTurn(room);
    return { ok: true };
  }

  function handleUsePowerup(room, playerId, payload = {}) {
    if (room.phase !== BL_PHASES.PLAYING || !room.bl) {
      return { ok: false, error: 'Ván đấu chưa sẵn sàng.' };
    }
    const bl = room.bl;
    const active = getActivePawn(room);
    if (!active || active.playerId !== playerId) {
      return { ok: false, error: 'Chưa tới lượt của bạn.' };
    }
    if (bl.usedItemThisTurn) {
      return { ok: false, error: 'Mỗi lượt chỉ được kích hoạt tối đa 1 vật phẩm.' };
    }
    if (bl.turnMod !== null) {
      return { ok: false, error: 'Đang kích hoạt kỹ năng khác trong lượt này.' };
    }

    const slotIndex = Number(payload.slotIndex);
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= active.inventory.length) {
      return { ok: false, error: 'Ô vật phẩm không hợp lệ.' };
    }

    const itemType = active.inventory[slotIndex];
    const meta = BL_POWERUPS[itemType];
    if (!meta) {
      return { ok: false, error: 'Vật phẩm không tồn tại.' };
    }

    if (itemType === BL_POWERUP_TYPES.DOUBLE_STEP) {
      active.inventory.splice(slotIndex, 1);
      bl.turnMod = BL_POWERUP_TYPES.DOUBLE_STEP;
      bl.stepsRemaining = 2;
      bl.usedItemThisTurn = true;
      bl.pendingCancelItem = BL_POWERUP_TYPES.DOUBLE_STEP;
      bl.statsById[playerId].itemsUsed += 1;
      pushLog(room, `⚡ ${active.name} kích hoạt Đi 2 bước!`);
      return { ok: true };
    }

    if (itemType === BL_POWERUP_TYPES.PHASE_WALK) {
      active.inventory.splice(slotIndex, 1);
      bl.turnMod = BL_POWERUP_TYPES.PHASE_WALK;
      bl.stepsRemaining = 1;
      bl.usedItemThisTurn = true;
      bl.pendingCancelItem = BL_POWERUP_TYPES.PHASE_WALK;
      bl.statsById[playerId].itemsUsed += 1;
      pushLog(room, `👻 ${active.name} kích hoạt Bước xuyên tường!`);
      return { ok: true };
    }

    if (itemType === BL_POWERUP_TYPES.WALL_BREAKER) {
      const wallId = payload.wallId;
      const wallIdx = bl.walls.findIndex((w) => w.id === wallId);
      if (wallIdx === -1) {
        return { ok: false, error: 'Vui lòng chọn một bức tường hợp lệ để phá.' };
      }
      const wall = bl.walls[wallIdx];
      if (wall.fixed) {
        return { ok: false, error: 'Không thể phá tường đá cố định của bản đồ!' };
      }
      bl.walls.splice(wallIdx, 1);
      active.inventory.splice(slotIndex, 1);
      bl.usedItemThisTurn = true;
      bl.statsById[playerId].itemsUsed += 1;
      pushLog(room, `🔨 ${active.name} đã phá hủy 1 bức tường!`);
      emitFx(room, 'WALL_BROKEN', {
        playerId,
        r: wall.r,
        c: wall.c,
        orientation: wall.orientation,
        color: wall.ownerColor || '#94a3b8',
      });
      return { ok: true };
    }

    if (itemType === BL_POWERUP_TYPES.FREEZE) {
      const targetId = payload.targetPlayerId;
      const target = getPawnById(room, targetId);
      if (!target || target.playerId === playerId) {
        return { ok: false, error: 'Vui lòng chọn một đối thủ hợp lệ.' };
      }
      if (target.shieldTurns > 0) {
        return { ok: false, error: `${target.name} đang có 🛡️ Khiên bảo vệ (chặn Đóng băng)!` };
      }
      if (target.frozenTurns > 0) {
        return { ok: false, error: `${target.name} đang bị đóng băng rồi.` };
      }
      if (target.freezeImmune) {
        return { ok: false, error: `${target.name} vừa rã băng nên được miễn nhiễm lượt này.` };
      }

      target.frozenTurns = 1;
      active.inventory.splice(slotIndex, 1);
      bl.usedItemThisTurn = true;
      bl.statsById[playerId].itemsUsed += 1;
      pushLog(room, `❄️ ${active.name} đóng băng ${target.name} (mất 1 lượt kế tiếp)!`);
      emitFx(room, 'PLAYER_FROZEN', {
        fromId: playerId,
        targetId,
        r: target.r,
        c: target.c,
      });
      return { ok: true };
    }

    return { ok: false, error: 'Vật phẩm này không hỗ trợ kích hoạt thủ công.' };
  }

  function handleCancelPowerup(room, playerId) {
    if (room.phase !== BL_PHASES.PLAYING || !room.bl) {
      return { ok: false, error: 'Ván đấu chưa sẵn sàng.' };
    }
    const bl = room.bl;
    const active = getActivePawn(room);
    if (!active || active.playerId !== playerId) {
      return { ok: false, error: 'Chưa tới lượt của bạn.' };
    }
    if (!bl.pendingCancelItem) {
      return { ok: false, error: 'Không có kỹ năng nào đang chờ hủy.' };
    }
    if (bl.pendingCancelItem === BL_POWERUP_TYPES.DOUBLE_STEP && bl.stepsRemaining < 2) {
      return { ok: false, error: 'Đã bước bước đầu tiên, không thể hoàn tác Đi 2 bước.' };
    }

    const restored = bl.pendingCancelItem;
    if (active.inventory.length < BL_MAX_INVENTORY) {
      active.inventory.push(restored);
    }
    bl.turnMod = null;
    bl.stepsRemaining = 0;
    bl.usedItemThisTurn = false;
    bl.pendingCancelItem = null;
    if (bl.statsById[playerId].itemsUsed > 0) {
      bl.statsById[playerId].itemsUsed -= 1;
    }
    pushLog(room, `↩ ${active.name} hủy kích hoạt ${BL_POWERUPS[restored]?.name || restored}.`);
    return { ok: true };
  }

  function handleChat(room, playerId, payload = {}) {
    if (!room.bl) return { ok: false, error: 'Phòng chưa bắt đầu ván.' };
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return { ok: false, error: 'Không tìm thấy người chơi.' };

    const text = String(payload.text || '').trim().slice(0, 220);
    if (!text) return { ok: false, error: 'Tin nhắn trống.' };

    const pawn = getPawnById(room, playerId);
    room.bl.chat.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      playerId,
      name: player.name,
      colorHex: pawn ? pawn.color.hex : '#94a3b8',
      text,
      ts: Date.now(),
    });
    if (room.bl.chat.length > 60) {
      room.bl.chat.splice(0, room.bl.chat.length - 60);
    }
    return { ok: true };
  }

  function handleReaction(room, playerId, payload = {}) {
    if (!room.bl) return { ok: false, error: 'Phòng chưa bắt đầu ván.' };
    const pawn = getPawnById(room, playerId);
    if (!pawn) return { ok: false, error: 'Không tìm thấy người chơi.' };

    const now = Date.now();
    const last = room.bl.reactionAtById[playerId] || 0;
    if (now - last < REACTION_COOLDOWN_MS) {
      return { ok: false, error: 'Vui lòng chờ chút trước khi thả biểu cảm tiếp.' };
    }

    const allowed = ['👏', '🔥', '😱', '😂', '🧊', '🧱'];
    const emoji = allowed.includes(payload.emoji) ? payload.emoji : '👏';
    room.bl.reactionAtById[playerId] = now;
    emitFx(room, 'PLAYER_REACT', {
      playerId,
      name: pawn.name,
      r: pawn.r,
      c: pawn.c,
      emoji,
    });
    return { ok: true };
  }

  function restartToLobby(room, requesterId) {
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có quyền đưa cả bàn về sảnh chờ.' };
    }
    clearTimer(room);
    room.phase = 'LOBBY';
    room.bl = null;
    for (const p of room.players) {
      p.alive = true;
    }
    return { ok: true };
  }

  function destroyRoom(room) {
    clearTimer(room);
    room.bl = null;
  }

  function buildLobbyConfigView(room) {
    syncConfigForPlayerCount(room);
    const previewCount = Math.max(BL_LIMITS.MIN, Math.min(BL_LIMITS.MAX, room.players.length || 4));
    const mapPreview = getMapPreset(previewCount);
    return {
      ...room.blConfig,
      previewMap: {
        id: mapPreview.id,
        name: mapPreview.name,
        shapeLabel: mapPreview.shapeLabel,
        rows: mapPreview.rows,
        cols: mapPreview.cols,
        goalMode: mapPreview.goalMode,
        crown: mapPreview.crown,
        spawns: mapPreview.spawns,
        mask: mapPreview.mask,
        defaultWalls: mapPreview.defaultWalls,
      },
    };
  }

  function sanitizeStateForPlayer(room, viewerPlayerId) {
    const bl = room.bl;
    if (!bl) return { gameType: 'blocade', phase: room.phase };

    const activePawn = getActivePawn(room);
    const activePlayerId = activePawn ? activePawn.playerId : null;
    const isMyTurn = activePlayerId === viewerPlayerId && room.phase === BL_PHASES.PLAYING;

    const { stoneSet, blockedEdges } = buildBoardIndex(bl.map, bl.stoneCells, bl.walls);
    const legalMoves = isMyTurn
      ? getLegalMoves(bl.map, stoneSet, blockedEdges, bl.pawns, viewerPlayerId, {
          phaseWalk: bl.turnMod === BL_POWERUP_TYPES.PHASE_WALK,
        })
      : [];

    const distancesById = {};
    for (const p of bl.pawns) {
      const d = computeShortestDistance(bl.map, stoneSet, blockedEdges, { r: p.r, c: p.c }, p.spawn);
      distancesById[p.playerId] = Number.isFinite(d) ? d : null;
    }

    const playerMetaById = new Map(room.players.map((rp) => [rp.id, rp]));

    return {
      gameType: 'blocade',
      code: room.code,
      hostId: room.hostId,
      myPlayerId: viewerPlayerId,
      phase: room.phase,
      config: { ...room.blConfig },
      map: bl.map,
      stoneCells: bl.stoneCells,
      walls: bl.walls,
      pawns: bl.pawns.map((p) => {
        const rp = playerMetaById.get(p.playerId);
        return {
          playerId: p.playerId,
          name: p.name,
          seatIndex: p.seatIndex,
          color: p.color,
          r: p.r,
          c: p.c,
          spawn: p.spawn,
          wallsLeft: p.wallsLeft,
          inventory: p.inventory.slice(),
          frozenTurns: p.frozenTurns,
          freezeImmune: p.freezeImmune,
          shieldTurns: p.shieldTurns,
          connected: rp ? rp.connected : true,
          isHost: p.playerId === room.hostId,
          isSelf: p.playerId === viewerPlayerId,
          distanceLeft: distancesById[p.playerId],
        };
      }),
      powerupsOnBoard: bl.powerupsOnBoard,
      turnOrder: bl.turnOrder,
      activePlayerId,
      turnNumber: bl.turnNumber,
      turnMod: bl.turnMod,
      stepsRemaining: bl.stepsRemaining,
      usedItemThisTurn: bl.usedItemThisTurn,
      canCancelPowerup: Boolean(
        isMyTurn &&
          bl.pendingCancelItem &&
          (bl.pendingCancelItem !== BL_POWERUP_TYPES.DOUBLE_STEP || bl.stepsRemaining === 2),
      ),
      legalMoves,
      winnerId: bl.winnerId,
      rankings: bl.rankings,
      chat: bl.chat.slice(),
      fxEvents: snapshotFxEvents(bl),
      logs: room.logs.slice(0, 40),
      timerEndsAt: bl.timerEndsAt,
      serverNow: Date.now(),
    };
  }

  return {
    syncConfigForPlayerCount,
    updateConfig,
    startGame,
    handleMove,
    handlePlaceWall,
    handleUsePowerup,
    handleCancelPowerup,
    handleChat,
    handleReaction,
    restartToLobby,
    destroyRoom,
    buildLobbyConfigView,
    sanitizeStateForPlayer,
  };
}

module.exports = { createBlocadeEngine };
