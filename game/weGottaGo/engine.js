'use strict';

const {
  WGG_PHASES,
  WGG_DIFFICULTIES,
  WGG_ITEMS,
  WGG_PHYSICS,
  WGG_HATS,
  clamp,
  calcShartChance,
  sanitizeConfig,
} = require('./rules');
const { getMap, getStarterFlashlightPos, resolveMovement, clampToWalkable } = require('./maps');
const { createMonsters, alertMonstersToNoise, stepMonsters } = require('./ai');

function createWeGottaGoEngine(onStateChange = () => {}, timersOverride = {}, onRealtimeTick = () => {}) {
  const tickMs = Number(timersOverride.tickMs) > 0 ? Number(timersOverride.tickMs) : WGG_PHYSICS.TICK_MS;
  const escapeDurationMs =
    Number(timersOverride.escapeDurationMs) > 0 ? Number(timersOverride.escapeDurationMs) : WGG_PHYSICS.ESCAPE_DURATION_MS;
  const randomFn = typeof timersOverride.randomFn === 'function' ? timersOverride.randomFn : Math.random;

  function ensureConfig(room) {
    if (!room.wggConfig) {
      room.wggConfig = sanitizeConfig({});
    }
    return room.wggConfig;
  }

  function clearTick(room) {
    if (room && room.wgg && room.wgg.tickHandle) {
      clearInterval(room.wgg.tickHandle);
      room.wgg.tickHandle = null;
    }
  }

  function getTotalPressure(p) {
    return clamp((Number(p.solidLevel) || 0) + (Number(p.gasLevel) || 0), 0, WGG_PHYSICS.MAX_PRESSURE);
  }

  function isClenchProtected(p, now) {
    if (!p.alive || p.ghost) return false;
    if (p.clenching && p.clenchStamina > 0) return true;
    if (p.clenchGraceUntil && now < p.clenchGraceUntil) return true;
    return false;
  }

  function cancelClench(p) {
    p.clenching = false;
    p.clenchGraceUntil = 0;
  }

  function createEmptyInventory() {
    return [null, null, null, null];
  }

  function scatterDropItems(wgg, map, player, now) {
    const doorOpen = wgg.locksRemaining <= 0;
    let droppedCount = 0;
    for (let i = 0; i < player.inventory.length; i += 1) {
      const itemId = player.inventory[i];
      if (!itemId) continue;
      player.inventory[i] = null;
      const angle = (droppedCount / 4) * Math.PI * 2 + 0.4;
      const dist = 0.75 + (droppedCount % 2) * 0.35;
      const pos = clampToWalkable(
        map,
        player.x + Math.cos(angle) * dist,
        player.z + Math.sin(angle) * dist,
        0.35,
        doorOpen,
      );
      wgg.nextItemUid += 1;
      wgg.worldItems.push({
        uid: `it_${wgg.nextItemUid}`,
        itemId,
        x: pos.x,
        z: pos.z,
        droppedAt: now,
      });
      droppedCount += 1;
    }
    player.flashlightOn = false;
  }

  function consumeSparePantsIfPresent(player, now) {
    const idx = player.inventory.indexOf('spare_pants');
    if (idx === -1) return false;
    player.inventory[idx] = null;
    player.solidLevel = 10;
    player.gasLevel = 5;
    player.critical = false;
    player.immuneUntil = now + WGG_PHYSICS.SPARE_PANTS_IMMUNE_MS;
    player.savesCount += 1;
    return true;
  }

  function eliminatePlayer(wgg, map, player, now, reason, fxOut) {
    if (!player.alive) return;
    player.alive = false;
    player.ghost = true;
    player.y = WGG_PHYSICS.GHOST_HEIGHT;
    player.vy = 0;
    player.clenching = false;
    player.clenchGraceUntil = 0;
    player.critical = false;
    player.seatedSingleToiletIdx = null;
    player.seatedExitIdx = null;
    player.sitEndsAt = 0;
    player.solidLevel = 0;
    player.gasLevel = 0;
    player.eliminatedReason = reason || 'shart';
    scatterDropItems(wgg, map, player, now);
    fxOut.push({
      type: 'shart',
      x: player.x,
      z: player.z,
      playerId: player.id,
      eliminated: true,
      ts: now,
    });
    wgg.dirtyState = true;
  }

  function triggerShartOrExplosion(wgg, map, player, now, reason, fxOut) {
    if (!player.alive || player.ghost) return 'ignored';
    player.shartCount += 1;
    if (consumeSparePantsIfPresent(player, now)) {
      fxOut.push({
        type: 'pants_saved',
        x: player.x,
        z: player.z,
        playerId: player.id,
        ts: now,
      });
      wgg.dirtyState = true;
      return 'saved';
    }
    eliminatePlayer(wgg, map, player, now, reason, fxOut);
    return 'eliminated';
  }

  function applyPressure(wgg, map, player, addSolid, addGas, now, reason, fxOut) {
    if (!player.alive || player.ghost || player.seatedExitIdx !== null) return;
    if (player.immuneUntil && now < player.immuneUntil) return;

    const mult = isClenchProtected(player, now) && reason === 'passive' ? WGG_PHYSICS.CLENCH_GAIN_MULT : 1.0;
    player.solidLevel = Math.max(0, player.solidLevel + addSolid * mult);
    player.gasLevel = Math.max(0, player.gasLevel + addGas * mult);

    const total = getTotalPressure(player);
    if (player.solidLevel + player.gasLevel >= WGG_PHYSICS.MAX_PRESSURE) {
      if (isClenchProtected(player, now)) {
        // Clamp at 99.5 while holding clench or within 0.6s grace buffer
        const over = player.solidLevel + player.gasLevel - WGG_PHYSICS.CLENCH_CAP_PRESSURE;
        player.gasLevel = Math.max(0, player.gasLevel - over);
        if (player.solidLevel + player.gasLevel > WGG_PHYSICS.CLENCH_CAP_PRESSURE) {
          player.solidLevel = WGG_PHYSICS.CLENCH_CAP_PRESSURE;
          player.gasLevel = 0;
        }
      } else {
        player.solidLevel = Math.min(100, player.solidLevel);
        player.gasLevel = Math.max(0, 100 - player.solidLevel);
        triggerShartOrExplosion(wgg, map, player, now, reason || 'explosion', fxOut);
        return;
      }
    }
    player.critical = getTotalPressure(player) >= WGG_PHYSICS.CRITICAL_THRESHOLD;
  }

  function initWorldItems(map, diff) {
    const spawns = map.itemSpawns.slice();
    // Deterministic-friendly shuffle using randomFn
    for (let i = spawns.length - 1; i > 0; i -= 1) {
      const j = Math.floor(randomFn() * (i + 1));
      const tmp = spawns[i];
      spawns[i] = spawns[j];
      spawns[j] = tmp;
    }

    const items = [];
    let uid = 0;
    const place = (itemId) => {
      const spot = spawns[uid % spawns.length];
      uid += 1;
      items.push({
        uid: `it_${uid}`,
        itemId,
        x: spot.x,
        z: spot.z,
        droppedAt: 0,
      });
    };

    for (let i = 0; i < diff.keysRequired; i += 1) place('key');
    // Guaranteed starter flashlight right in front of spawn corridor so players see & test it immediately
    uid += 1;
    const starterPos = getStarterFlashlightPos(map);
    items.push({
      uid: `it_${uid}`,
      itemId: 'flashlight',
      x: starterPos.x,
      z: starterPos.z,
      droppedAt: 0,
    });
    place('flashlight');
    place('flashlight');
    place('jar');
    place('jar');
    place('jar');
    place('spare_pants');
    place('spare_pants');
    place('spare_pants');
    place('plunger');
    place('plunger');
    place('stick');
    place('stick');

    return { items, nextItemUid: uid };
  }

  function initSingleToilets(map, count) {
    const spots = map.toiletSpots.slice(0, count);
    return spots.map((s, idx) => ({
      idx,
      x: s.x,
      z: s.z,
      occupantId: null,
      discovered: false,
    }));
  }

  function computeRank(aliveCount, seatedCount, totalCount) {
    if (seatedCount <= 0) return 'F';
    const ratio = seatedCount / Math.max(1, totalCount);
    if (seatedCount === aliveCount && aliveCount === totalCount) return 'S';
    if (ratio >= 0.75) return 'A';
    if (ratio >= 0.4) return 'B';
    return 'C';
  }

  function buildSummary(room, wgg, won, reason) {
    const players = room.players.map((rp) => {
      const p = wgg.players[rp.id] || {};
      return {
        id: rp.id,
        name: rp.name,
        alive: Boolean(p.alive),
        ghost: Boolean(p.ghost),
        escaped: p.seatedExitIdx !== null && p.seatedExitIdx !== undefined,
        fartCount: p.fartCount || 0,
        shartCount: p.shartCount || 0,
        savesCount: p.savesCount || 0,
        keysUnlocked: p.keysUnlocked || 0,
        eliminatedReason: p.eliminatedReason || null,
      };
    });
    const aliveCount = players.filter((p) => p.alive).length;
    const seatedCount = players.filter((p) => p.escaped).length;
    return {
      won,
      reason,
      rank: won ? computeRank(aliveCount, seatedCount, players.length) : 'F',
      aliveCount,
      seatedCount,
      totalCount: players.length,
      players,
    };
  }

  function finishGame(room, won, reason) {
    const wgg = room.wgg;
    if (!wgg || room.phase === WGG_PHASES.GAME_OVER) return;
    clearTick(room);
    room.phase = WGG_PHASES.GAME_OVER;
    wgg.phase = WGG_PHASES.GAME_OVER;
    wgg.timerEndsAt = null;
    wgg.summary = buildSummary(room, wgg, won, reason);
    wgg.dirtyState = false;
    onStateChange(room);
  }

  function checkEndConditions(room, now) {
    const wgg = room.wgg;
    if (!wgg || room.phase === WGG_PHASES.GAME_OVER) return;

    const list = Object.values(wgg.players);
    const living = list.filter((p) => p.alive && !p.ghost);
    const seated = living.filter((p) => p.seatedExitIdx !== null);

    if (living.length === 0) {
      finishGame(room, false, 'Cả đội đều đã "phát nổ" trước khi tới được nhà vệ sinh!');
      return;
    }

    if (room.phase === WGG_PHASES.ESCAPING && seated.length === living.length) {
      finishGame(room, true, 'Tất cả người sống sót đã ngồi kịp lên bồn cầu! Thoát hiểm hoàn hảo!');
      return;
    }

    if (wgg.timerEndsAt && now >= wgg.timerEndsAt) {
      if (room.phase === WGG_PHASES.ESCAPING) {
        if (seated.length > 0) {
          finishGame(room, true, `${seated.length}/${list.length} người đã ngồi kịp lên bồn cầu trước khi hết giờ!`);
        } else {
          finishGame(room, false, 'Hết 45s thoát hiểm mà không ai ngồi kịp lên bồn cầu!');
        }
      } else {
        finishGame(room, false, 'Hết giờ màn chơi mà cửa Nhà Vệ Sinh vẫn chưa mở khóa!');
      }
    }
  }

  function performFartGamble(wgg, map, player, now, forceHighRisk = false, fxOut = []) {
    if (!player.alive || player.ghost || player.seatedExitIdx !== null) {
      return { ok: false, error: 'Không thể rặn lúc này.' };
    }
    if (!forceHighRisk && now < player.fartReadyAt) {
      return { ok: false, error: 'Đang hồi chiêu rặn.' };
    }

    const diff = WGG_DIFFICULTIES[wgg.difficulty] || WGG_DIFFICULTIES.normal;
    let chance = calcShartChance(player.solidLevel, player.gasLevel, diff.shartK);
    if (forceHighRisk) {
      chance = clamp(Math.max(chance, 0.72), 0.05, 0.95);
    }

    if (!forceHighRisk) {
      player.fartReadyAt = now + WGG_PHYSICS.FART_CD_MS;
    }
    player.fartCount += 1;

    const roll = randomFn();
    if (roll < chance) {
      const outcome = triggerShartOrExplosion(wgg, map, player, now, 'shart_gamble', fxOut);
      return { ok: true, result: outcome, chance };
    }

    // Success: funny fart!
    const prevTotal = getTotalPressure(player);
    player.gasLevel = Math.max(0, player.gasLevel - WGG_PHYSICS.FART_GAS_REDUCE);
    player.solidLevel = Math.max(0, player.solidLevel - WGG_PHYSICS.FART_SOLID_REDUCE);
    player.critical = getTotalPressure(player) >= WGG_PHYSICS.CRITICAL_THRESHOLD;
    alertMonstersToNoise(wgg, player.x, player.z, WGG_PHYSICS.FART_NOISE_RADIUS, now);

    fxOut.push({
      type: 'fart',
      x: player.x,
      z: player.z,
      yaw: player.yaw,
      playerId: player.id,
      reduced: Math.round(prevTotal - getTotalPressure(player)),
      ts: now,
    });
    return { ok: true, result: 'fart', chance, reduced: Math.round(prevTotal - getTotalPressure(player)) };
  }

  function buildRealtimeSnapshot(room, viewerId) {
    const wgg = room.wgg;
    if (!wgg) return null;
    const now = Date.now();
    const me = wgg.players[viewerId];
    if (!me) return null;
    const diff = WGG_DIFFICULTIES[wgg.difficulty] || WGG_DIFFICULTIES.normal;

    const players = Object.values(wgg.players).map((p) => {
      const rp = room.players.find((r) => r.id === p.id);
      return [
        p.id,
        rp ? rp.name : 'Người chơi',
        Number(p.x.toFixed(2)),
        Number(p.y.toFixed(2)),
        Number(p.z.toFixed(2)),
        Number(p.yaw.toFixed(2)),
        Number(p.pitch.toFixed(2)),
        Math.round(getTotalPressure(p)),
        (p.alive ? 1 : 0) |
          (p.ghost ? 2 : 0) |
          (p.clenching ? 4 : 0) |
          (p.critical ? 8 : 0) |
          (p.flashlightOn ? 16 : 0) |
          (p.seatedSingleToiletIdx !== null || p.seatedExitIdx !== null ? 32 : 0) |
          (p.jumpscareUntil > now ? 64 : 0),
        p.inventory[p.selectedSlot] || '',
        p.emoteUntil > now ? (p.emoteType === 'sos' ? 1 : p.emoteType === 'twerk' ? 2 : 0) : 0,
        p.avatarId || 'bear',
        p.hatId || 'tp_crown',
      ];
    });

    const monsters = wgg.monsters.map((m) => [
      m.id,
      Number(m.x.toFixed(2)),
      Number(m.z.toFixed(2)),
      Number(m.yaw.toFixed(2)),
      m.stunnedUntil > now ? 3 : m.state === 'CHASE' ? 2 : m.state === 'INVESTIGATE' ? 1 : 0,
    ]);

    const items = wgg.worldItems.map((it) => [it.uid, it.itemId, Number(it.x.toFixed(2)), Number(it.z.toFixed(2))]);
    const toilets = wgg.singleToilets.map((t) => [t.idx, Number(t.x.toFixed(2)), Number(t.z.toFixed(2)), t.occupantId || '', t.discovered ? 1 : 0]);
    const projectiles = wgg.projectiles.map((pr) => [pr.uid, pr.itemId, Number(pr.x.toFixed(2)), Number(pr.y.toFixed(2)), Number(pr.z.toFixed(2))]);

    const fxEvents = wgg.pendingFx.splice(0, wgg.pendingFx.length);

    return {
      t: now,
      phase: room.phase,
      mapId: wgg.mapId,
      locksRemaining: wgg.locksRemaining,
      keysRequired: wgg.keysRequired,
      doorOpen: wgg.locksRemaining <= 0,
      players,
      monsters,
      items,
      toilets,
      projectiles,
      fxEvents,
      me: {
        id: me.id,
        avatarId: me.avatarId || 'bear',
        hatId: me.hatId || 'tp_crown',
        solidLevel: Number(me.solidLevel.toFixed(1)),
        gasLevel: Number(me.gasLevel.toFixed(1)),
        totalPressure: Number(getTotalPressure(me).toFixed(1)),
        clenchStamina: Math.round(me.clenchStamina),
        clenching: Boolean(me.clenching),
        graceActive: Boolean(!me.clenching && me.clenchGraceUntil > now),
        critical: Boolean(me.critical),
        alive: Boolean(me.alive),
        ghost: Boolean(me.ghost),
        flashlightOn: Boolean(me.flashlightOn),
        inventory: me.inventory.slice(),
        selectedSlot: me.selectedSlot,
        seatedSingleToiletIdx: me.seatedSingleToiletIdx,
        seatedExitIdx: me.seatedExitIdx,
        sitRemainingMs: me.sitEndsAt > now ? Math.max(0, me.sitEndsAt - now) : 0,
        shartChance: Number(calcShartChance(me.solidLevel, me.gasLevel, diff.shartK).toFixed(2)),
        fartCdMs: Math.max(0, me.fartReadyAt - now),
        kickCdMs: Math.max(0, me.kickReadyAt - now),
        pokeCdMs: Math.max(0, me.pokeReadyAt - now),
        spookCdMs: Math.max(0, me.spookReadyAt - now),
        immuneMs: Math.max(0, me.immuneUntil - now),
        jumpscareActive: me.jumpscareUntil > now,
      },
    };
  }

  function stepSimulation(room, now) {
    const wgg = room.wgg;
    if (!wgg || (room.phase !== WGG_PHASES.PLAYING && room.phase !== WGG_PHASES.ESCAPING)) return;
    const dt = Math.min(0.15, Math.max(0.01, (now - wgg.lastTickAt) / 1000));
    wgg.lastTickAt = now;

    const map = getMap(wgg.mapId);
    const diff = WGG_DIFFICULTIES[wgg.difficulty] || WGG_DIFFICULTIES.normal;
    const doorOpen = wgg.locksRemaining <= 0;
    const fxOut = wgg.pendingFx;

    // 1. Update players
    for (const p of Object.values(wgg.players)) {
      const inp = p.input || {};
      p.yaw = Number.isFinite(inp.yaw) ? inp.yaw : p.yaw;
      p.pitch = Number.isFinite(inp.pitch) ? clamp(inp.pitch, -1.2, 1.2) : p.pitch;

      if (p.ghost) {
        let moveX = Number(inp.moveX) || 0;
        let moveZ = Number(inp.moveZ) || 0;
        const mag = Math.hypot(moveX, moveZ);
        if (mag > 1) {
          moveX /= mag;
          moveZ /= mag;
        }
        const sinY = Math.sin(p.yaw);
        const cosY = Math.cos(p.yaw);
        const wx = moveX * cosY - moveZ * sinY;
        const wz = -moveX * sinY - moveZ * cosY;
        const speed = WGG_PHYSICS.GHOST_SPEED;
        const limit = map.half - 1.0;
        p.x = clamp(p.x + wx * speed * dt, -limit, limit);
        p.z = clamp(p.z + wz * speed * dt, -limit, limit);
        const up = inp.jump ? 1 : inp.sprint ? -1 : 0;
        p.y = clamp(p.y + up * 4.5 * dt, 0.9, 4.5);
        continue;
      }

      if (!p.alive) continue;

      // Seated on single toilet completion
      if (p.seatedSingleToiletIdx !== null && now >= p.sitEndsAt) {
        const toilet = wgg.singleToilets[p.seatedSingleToiletIdx];
        if (toilet) toilet.occupantId = null;
        p.seatedSingleToiletIdx = null;
        p.sitEndsAt = 0;
        p.solidLevel = 0;
        p.gasLevel = 0;
        p.critical = false;
        fxOut.push({ type: 'flush', x: p.x, z: p.z, playerId: p.id, ts: now });
      }

      // Handle Clench + 0.6s grace buffer
      const wantsClench = Boolean(inp.clench) && p.seatedExitIdx === null && p.seatedSingleToiletIdx === null;
      if (wantsClench && p.clenchStamina > 0) {
        p.clenching = true;
        p.clenchGraceUntil = 0;
        p.clenchStamina = Math.max(0, p.clenchStamina - WGG_PHYSICS.CLENCH_DRAIN_PER_SEC * dt);
        if (p.clenchStamina <= 0) {
          p.clenching = false;
          p.clenchGraceUntil = 0;
        }
      } else {
        if (p.clenching && p.clenchStamina > 0) {
          // Voluntary release with stamina remaining -> grant 0.6s grace buffer for mobile
          p.clenchGraceUntil = now + WGG_PHYSICS.CLENCH_GRACE_MS;
        }
        p.clenching = false;
        p.clenchStamina = Math.min(WGG_PHYSICS.CLENCH_STAMINA_MAX, p.clenchStamina + WGG_PHYSICS.CLENCH_REGEN_PER_SEC * dt);
      }

      // Movement (frozen while seated on a toilet)
      let isSprinting = false;
      if (p.seatedSingleToiletIdx === null && p.seatedExitIdx === null) {
        let moveX = Number(inp.moveX) || 0;
        let moveZ = Number(inp.moveZ) || 0;
        const mag = Math.hypot(moveX, moveZ);
        if (mag > 1) {
          moveX /= mag;
          moveZ /= mag;
        }
        isSprinting = Boolean(inp.sprint) && mag > 0.1 && !p.clenching;
        let speed = isSprinting ? WGG_PHYSICS.SPRINT_SPEED : WGG_PHYSICS.WALK_SPEED;
        if (p.critical) speed *= WGG_PHYSICS.CRITICAL_SPEED_MULT;
        if (p.clenching) speed *= WGG_PHYSICS.CLENCH_SPEED_MULT;

        const sinY = Math.sin(p.yaw);
        const cosY = Math.cos(p.yaw);
        // Forward is (-sinY, -cosY) in Three.js yaw convention
        const wx = moveX * cosY - moveZ * sinY;
        const wz = -moveX * sinY - moveZ * cosY;

        if (mag > 0.01) {
          const next = resolveMovement(map, p.x, p.z, WGG_PHYSICS.PLAYER_RADIUS, wx * speed * dt, wz * speed * dt, doorOpen);
          p.x = next.x;
          p.z = next.z;
          if (isSprinting) {
            alertMonstersToNoise(wgg, p.x, p.z, WGG_PHYSICS.SPRINT_NOISE_RADIUS, now);
          }
        }

        // Jump physics
        if (inp.jump && p.y <= 0.001) {
          p.vy = WGG_PHYSICS.JUMP_VELOCITY;
          applyPressure(wgg, map, p, WGG_PHYSICS.JUMP_SOLID_SPIKE, WGG_PHYSICS.JUMP_GAS_SPIKE, now, 'jump', fxOut);
        }
        if (p.y > 0 || p.vy > 0) {
          p.vy -= WGG_PHYSICS.GRAVITY * dt;
          p.y += p.vy * dt;
          if (p.y <= 0) {
            p.y = 0;
            p.vy = 0;
          }
        }
      }

      // Mark nearby single toilets discovered for minimap
      for (const t of wgg.singleToilets) {
        if (!t.discovered && Math.hypot(t.x - p.x, t.z - p.z) <= 8.5) {
          t.discovered = true;
        }
      }

      // Passive + sprint pressure growth
      const addSolid = diff.passiveSolidPerSec * dt + (isSprinting ? WGG_PHYSICS.SPRINT_SOLID_PER_SEC * dt : 0);
      const addGas = diff.passiveGasPerSec * dt + (isSprinting ? WGG_PHYSICS.SPRINT_GAS_PER_SEC * dt : 0);
      applyPressure(wgg, map, p, addSolid, addGas, now, 'passive', fxOut);

      // Environmental scare traps
      for (const trap of wgg.traps) {
        if (now < trap.cooldownUntil) continue;
        if (Math.hypot(trap.x - p.x, trap.z - p.z) <= WGG_PHYSICS.TRAP_TRIGGER_RANGE) {
          trap.cooldownUntil = now + WGG_PHYSICS.TRAP_CD_MS;
          p.jumpscareUntil = now + 500;
          applyPressure(wgg, map, p, WGG_PHYSICS.TRAP_PRESSURE_SPIKE * 0.65, WGG_PHYSICS.TRAP_PRESSURE_SPIKE * 0.35, now, 'trap', fxOut);
          fxOut.push({ type: 'trap', x: trap.x, z: trap.z, playerId: p.id, ts: now });
        }
      }
    }

    // 2. Step thrown projectiles
    for (let i = wgg.projectiles.length - 1; i >= 0; i -= 1) {
      const pr = wgg.projectiles[i];
      pr.vy -= WGG_PHYSICS.GRAVITY * dt;
      const nx = pr.x + pr.vx * dt;
      const nz = pr.z + pr.vz * dt;
      const ny = pr.y + pr.vy * dt;

      let hitWall = false;
      const resolved = resolveMovement(map, pr.x, pr.z, 0.25, pr.vx * dt, pr.vz * dt, doorOpen);
      if (Math.hypot(resolved.x - nx, resolved.z - nz) > 0.05) {
        hitWall = true;
      }
      pr.x = resolved.x;
      pr.z = resolved.z;
      pr.y = Math.max(0.2, ny);

      // Check teammate hit
      let hitTarget = null;
      if (wgg.allowSabotage) {
        for (const p of Object.values(wgg.players)) {
          if (!p.alive || p.ghost || p.id === pr.ownerId) continue;
          if (Math.hypot(p.x - pr.x, p.z - pr.z) <= WGG_PHYSICS.THROW_HIT_RADIUS) {
            hitTarget = p;
            break;
          }
        }
      }

      if (hitTarget) {
        hitTarget.seatedSingleToiletIdx = null;
        hitTarget.sitEndsAt = 0;
        applyPressure(wgg, map, hitTarget, WGG_PHYSICS.THROW_PRESSURE_SPIKE * 0.65, WGG_PHYSICS.THROW_PRESSURE_SPIKE * 0.35, now, 'throw_hit', fxOut);
        fxOut.push({ type: 'throw_hit', x: pr.x, z: pr.z, targetId: hitTarget.id, ts: now });
      }

      if (hitWall || hitTarget || pr.y <= 0.21) {
        const dropPos = clampToWalkable(map, pr.x, pr.z, 0.35, doorOpen);
        wgg.nextItemUid += 1;
        wgg.worldItems.push({
          uid: `it_${wgg.nextItemUid}`,
          itemId: pr.itemId,
          x: dropPos.x,
          z: dropPos.z,
          droppedAt: now,
        });
        wgg.projectiles.splice(i, 1);
      }
    }

    // 3. Step Monster AI
    stepMonsters(wgg, map, dt, now, diff, applyPressure, cancelClench, fxOut);

    // 4. End conditions
    checkEndConditions(room, now);
    if (wgg.dirtyState) {
      wgg.dirtyState = false;
      onStateChange(room);
    }
  }

  function initRoom(room) {
    ensureConfig(room);
  }

  function destroyRoom(room) {
    clearTick(room);
  }

  function updateConfig(room, requesterId, patch = {}) {
    if (room.phase !== WGG_PHASES.LOBBY) {
      return { ok: false, error: 'Chỉ đổi cấu hình khi đang ở sảnh chờ.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được đổi cấu hình.' };
    }
    const curr = ensureConfig(room);
    room.wggConfig = sanitizeConfig({ ...curr, ...(patch || {}) });
    return { ok: true };
  }

  function startGame(room, requesterId) {
    if (room.phase !== WGG_PHASES.LOBBY) {
      return { ok: false, error: 'Ván đang diễn ra.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được bắt đầu.' };
    }
    if (room.players.length < WGG_PHYSICS.MIN_PLAYERS) {
      return { ok: false, error: `Cần tối thiểu ${WGG_PHYSICS.MIN_PLAYERS} người chơi.` };
    }
    if (room.players.length > WGG_PHYSICS.MAX_PLAYERS) {
      return { ok: false, error: `Tối đa ${WGG_PHYSICS.MAX_PLAYERS} người chơi.` };
    }

    clearTick(room);
    const cfg = ensureConfig(room);
    const map = getMap(cfg.mapId);
    const diff = WGG_DIFFICULTIES[cfg.difficulty] || WGG_DIFFICULTIES.normal;
    const now = Date.now();

    const players = {};
    room.players.forEach((rp, idx) => {
      const sp = map.spawnPoints[idx % map.spawnPoints.length];
      players[rp.id] = {
        id: rp.id,
        avatarId: rp.avatarId || 'bear',
        hatId: WGG_HATS[idx % WGG_HATS.length],
        x: sp.x,
        y: 0,
        z: sp.z,
        vy: 0,
        yaw: map.id === 'school' ? -Math.PI / 2 : 0,
        pitch: 0,
        solidLevel: 8,
        gasLevel: 6,
        clenchStamina: WGG_PHYSICS.CLENCH_STAMINA_MAX,
        clenching: false,
        clenchGraceUntil: 0,
        critical: false,
        alive: true,
        ghost: false,
        flashlightOn: false,
        inventory: createEmptyInventory(),
        selectedSlot: 0,
        seatedSingleToiletIdx: null,
        seatedExitIdx: null,
        sitEndsAt: 0,
        fartReadyAt: 0,
        kickReadyAt: 0,
        pokeReadyAt: 0,
        spookReadyAt: 0,
        immuneUntil: 0,
        jumpscareUntil: 0,
        emoteType: null,
        emoteUntil: 0,
        emoteReadyAt: 0,
        fartCount: 0,
        shartCount: 0,
        savesCount: 0,
        keysUnlocked: 0,
        eliminatedReason: null,
        input: { moveX: 0, moveZ: 0, yaw: map.id === 'school' ? -Math.PI / 2 : 0, pitch: 0, sprint: false, jump: false, clench: false },
      };
    });

    const { items, nextItemUid } = initWorldItems(map, diff);

    room.phase = WGG_PHASES.PLAYING;
    room.wgg = {
      phase: WGG_PHASES.PLAYING,
      mapId: cfg.mapId,
      difficulty: cfg.difficulty,
      allowSabotage: cfg.allowSabotage,
      durationSec: cfg.durationSec,
      keysRequired: diff.keysRequired,
      locksRemaining: diff.keysRequired,
      timerEndsAt: now + cfg.durationSec * 1000,
      lastTickAt: now,
      players,
      monsters: createMonsters(map, diff.monsterCount),
      worldItems: items,
      nextItemUid,
      singleToilets: initSingleToilets(map, diff.singleToilets),
      traps: map.trapSpots.map((t, idx) => ({ idx, x: t.x, z: t.z, cooldownUntil: 0 })),
      projectiles: [],
      pendingFx: [],
      summary: null,
      dirtyState: false,
      tickHandle: null,
    };

    room.wgg.tickHandle = setInterval(() => {
      const tNow = Date.now();
      stepSimulation(room, tNow);
      if (room.phase !== WGG_PHASES.GAME_OVER && room.wgg) {
        onRealtimeTick(room, (viewerId) => buildRealtimeSnapshot(room, viewerId));
      }
    }, tickMs);
    if (room.wgg.tickHandle && typeof room.wgg.tickHandle.unref === 'function') {
      room.wgg.tickHandle.unref();
    }

    // Immediate initial realtime snapshot so client syncs spawn position & HUD right away
    const initTimer = setTimeout(() => {
      if (room.phase !== WGG_PHASES.GAME_OVER && room.wgg) {
        onRealtimeTick(room, (viewerId) => buildRealtimeSnapshot(room, viewerId));
      }
    }, 20);
    if (initTimer && typeof initTimer.unref === 'function') {
      initTimer.unref();
    }

    return { ok: true };
  }

  function restartToLobby(room, requesterId) {
    if (requesterId && room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được về sảnh.' };
    }
    clearTick(room);
    room.phase = WGG_PHASES.LOBBY;
    room.wgg = null;
    return { ok: true };
  }

  function handleRealtimeInput(room, playerId, data) {
    const wgg = room.wgg;
    if (!wgg || (room.phase !== WGG_PHASES.PLAYING && room.phase !== WGG_PHASES.ESCAPING)) {
      return { ok: false };
    }
    const p = wgg.players[playerId];
    if (!p) return { ok: false };
    const payload = data && typeof data === 'object' && data.payload ? data.payload : data || {};
    p.input = {
      moveX: clamp(Number(payload.moveX) || 0, -1, 1),
      moveZ: clamp(Number(payload.moveZ) || 0, -1, 1),
      yaw: Number.isFinite(Number(payload.yaw)) ? Number(payload.yaw) : p.yaw,
      pitch: clamp(Number(payload.pitch) || 0, -1.2, 1.2),
      sprint: Boolean(payload.sprint),
      jump: Boolean(payload.jump),
      clench: Boolean(payload.clench),
    };
    return { ok: true };
  }

  function findNearestWorldItem(wgg, x, z, maxRange) {
    let bestIdx = -1;
    let bestDist = maxRange;
    for (let i = 0; i < wgg.worldItems.length; i += 1) {
      const it = wgg.worldItems[i];
      const d = Math.hypot(it.x - x, it.z - z);
      if (d <= bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function findNearestTeammate(wgg, actor, maxRange) {
    let best = null;
    let bestDist = maxRange;
    for (const p of Object.values(wgg.players)) {
      if (p.id === actor.id || !p.alive || p.ghost) continue;
      const d = Math.hypot(p.x - actor.x, p.z - actor.z);
      if (d <= bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  function handleGrab(room, wgg, p, now) {
    if (!p.alive || p.ghost) return { ok: false, error: 'Hồn ma không thể nhặt đồ.' };
    const emptySlot = p.inventory.indexOf(null);
    if (emptySlot === -1) return { ok: false, error: 'Túi đồ đã đầy (4/4).' };
    const idx = findNearestWorldItem(wgg, p.x, p.z, WGG_PHYSICS.GRAB_RANGE);
    if (idx === -1) return { ok: false, error: 'Không có vật phẩm nào ở gần.' };
    const [picked] = wgg.worldItems.splice(idx, 1);
    p.inventory[emptySlot] = picked.itemId;
    p.selectedSlot = emptySlot;
    wgg.pendingFx.push({ type: 'pickup', itemId: picked.itemId, x: picked.x, z: picked.z, playerId: p.id, ts: now });
    return { ok: true, itemId: picked.itemId, slot: emptySlot };
  }

  function handleUnlockDoor(room, wgg, p, now) {
    if (wgg.locksRemaining <= 0) return { ok: false, error: 'Cửa đã mở rồi.' };
    const map = getMap(wgg.mapId);
    const dist = Math.hypot(map.exitDoor.x - p.x, map.exitDoor.z - p.z);
    if (dist > WGG_PHYSICS.INTERACT_RANGE) return { ok: false, error: 'Hãy đến gần cửa Nhà Vệ Sinh.' };
    const keyIdx = p.inventory.indexOf('key');
    if (keyIdx === -1) return { ok: false, error: 'Cần Chìa khóa Nhà Vệ Sinh.' };

    p.inventory[keyIdx] = null;
    p.keysUnlocked += 1;
    wgg.locksRemaining = Math.max(0, wgg.locksRemaining - 1);
    wgg.pendingFx.push({
      type: 'unlock',
      x: map.exitDoor.x,
      z: map.exitDoor.z,
      locksRemaining: wgg.locksRemaining,
      playerId: p.id,
      ts: now,
    });

    if (wgg.locksRemaining === 0 && room.phase === WGG_PHASES.PLAYING) {
      room.phase = WGG_PHASES.ESCAPING;
      wgg.phase = WGG_PHASES.ESCAPING;
      wgg.timerEndsAt = now + escapeDurationMs;
      wgg.dirtyState = true;
    } else {
      wgg.dirtyState = true;
    }
    return { ok: true, locksRemaining: wgg.locksRemaining };
  }

  function handleUseItem(room, wgg, p, now) {
    if (!p.alive || p.ghost) return { ok: false, error: 'Hồn ma không thể dùng đồ.' };
    const itemId = p.inventory[p.selectedSlot];
    if (!itemId) return { ok: false, error: 'Ô đồ đang trống.' };
    const map = getMap(wgg.mapId);
    const doorOpen = wgg.locksRemaining <= 0;

    if (itemId === 'key') {
      return handleUnlockDoor(room, wgg, p, now);
    }

    if (itemId === 'jar') {
      p.inventory[p.selectedSlot] = null;
      p.solidLevel = 0;
      p.gasLevel = 0;
      p.critical = false;
      wgg.pendingFx.push({ type: 'jar_use', x: p.x, z: p.z, playerId: p.id, ts: now });
      return { ok: true, used: 'jar' };
    }

    if (itemId === 'flashlight') {
      p.flashlightOn = !p.flashlightOn;
      return { ok: true, flashlightOn: p.flashlightOn };
    }

    if (itemId === 'spare_pants') {
      return { ok: false, error: 'Quần dự phòng tự động kích hoạt khi gặp sự cố.' };
    }

    if (itemId === 'plunger' || itemId === 'stick') {
      const range = itemId === 'stick' ? WGG_PHYSICS.STICK_RANGE : WGG_PHYSICS.PLUNGER_RANGE;
      const spike = itemId === 'stick' ? WGG_PHYSICS.STICK_PRESSURE_SPIKE : WGG_PHYSICS.PLUNGER_PRESSURE_SPIKE;
      const knock = itemId === 'stick' ? WGG_PHYSICS.STICK_KNOCKBACK : WGG_PHYSICS.PLUNGER_KNOCKBACK;

      // Check monsters first
      for (const m of wgg.monsters) {
        const dx = m.x - p.x;
        const dz = m.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d <= range) {
          const len = Math.max(0.01, d);
          const pushed = resolveMovement(map, m.x, m.z, WGG_PHYSICS.MONSTER_RADIUS, (dx / len) * (knock * 0.65), (dz / len) * (knock * 0.65), doorOpen);
          m.x = pushed.x;
          m.z = pushed.z;
          m.stunnedUntil = now + (itemId === 'stick' ? WGG_PHYSICS.STICK_STUN_MS : 800);
          wgg.pendingFx.push({ type: 'hit_monster', itemId, x: m.x, z: m.z, playerId: p.id, ts: now });
          return { ok: true, hit: 'monster' };
        }
      }

      if (!wgg.allowSabotage) {
        return { ok: false, error: 'Phòng đang tắt Sabotage đồng đội.' };
      }

      const target = findNearestTeammate(wgg, p, range);
      if (!target) return { ok: false, error: 'Không có mục tiêu trong tầm.' };
      const dx = target.x - p.x;
      const dz = target.z - p.z;
      const len = Math.max(0.01, Math.hypot(dx, dz));
      const pushed = resolveMovement(map, target.x, target.z, WGG_PHYSICS.PLAYER_RADIUS, (dx / len) * knock, (dz / len) * knock, doorOpen);
      target.x = pushed.x;
      target.z = pushed.z;
      target.seatedSingleToiletIdx = null;
      target.sitEndsAt = 0;
      if (itemId === 'plunger') cancelClench(target);
      applyPressure(wgg, map, target, spike * 0.65, spike * 0.35, now, itemId, wgg.pendingFx);
      wgg.pendingFx.push({ type: 'kick', itemId, x: target.x, z: target.z, targetId: target.id, ts: now });
      return { ok: true, hit: target.id };
    }

    return { ok: false, error: 'Vật phẩm không hợp lệ.' };
  }

  function handleInteract(room, wgg, p, now) {
    if (!p.alive || p.ghost) return { ok: false, error: 'Hồn ma không thể tương tác.' };
    const map = getMap(wgg.mapId);

    // 1. Exit door unlock if holding key nearby
    if (wgg.locksRemaining > 0 && Math.hypot(map.exitDoor.x - p.x, map.exitDoor.z - p.z) <= WGG_PHYSICS.INTERACT_RANGE && p.inventory.includes('key')) {
      return handleUnlockDoor(room, wgg, p, now);
    }

    // 2. Exit toilets during ESCAPING
    if (room.phase === WGG_PHASES.ESCAPING && wgg.locksRemaining <= 0) {
      if (p.seatedExitIdx !== null) return { ok: true, seatedExitIdx: p.seatedExitIdx };
      for (const et of map.exitToilets) {
        if (Math.hypot(et.x - p.x, et.z - p.z) <= 2.4) {
          const taken = Object.values(wgg.players).some((o) => o.seatedExitIdx === et.idx);
          if (taken) continue;
          p.seatedExitIdx = et.idx;
          p.x = et.x;
          p.z = et.z;
          p.solidLevel = 0;
          p.gasLevel = 0;
          p.critical = false;
          wgg.pendingFx.push({ type: 'flush', x: et.x, z: et.z, playerId: p.id, ts: now });
          wgg.dirtyState = true;
          checkEndConditions(room, now);
          return { ok: true, seatedExitIdx: et.idx };
        }
      }
    }

    // 3. Single toilets
    for (const t of wgg.singleToilets) {
      if (Math.hypot(t.x - p.x, t.z - p.z) <= 2.3) {
        if (p.seatedSingleToiletIdx === t.idx) {
          // Stand up early
          t.occupantId = null;
          p.seatedSingleToiletIdx = null;
          p.sitEndsAt = 0;
          return { ok: true, standing: true };
        }
        if (t.occupantId && t.occupantId !== p.id) {
          return { ok: false, error: 'Bồn cầu đang có người ngồi!' };
        }
        t.occupantId = p.id;
        t.discovered = true;
        p.seatedSingleToiletIdx = t.idx;
        p.sitEndsAt = now + WGG_PHYSICS.SINGLE_TOILET_SIT_MS;
        p.x = t.x;
        p.z = t.z;
        cancelClench(p);
        return { ok: true, seatedSingleToiletIdx: t.idx };
      }
    }

    // 4. Fallback: grab nearby item
    return handleGrab(room, wgg, p, now);
  }

  function handleEvent(room, playerId, eventName, payload = {}) {
    const wgg = room.wgg;
    if (!wgg) return { ok: false, error: 'Trận đấu chưa bắt đầu.' };
    const now = Date.now();

    if (eventName === 'wgg:hostEndGame') {
      if (room.hostId !== playerId) return { ok: false, error: 'Chỉ chủ phòng mới được kết thúc.' };
      finishGame(room, false, 'Chủ phòng đã kết thúc màn chơi.');
      return { ok: true };
    }

    if (room.phase !== WGG_PHASES.PLAYING && room.phase !== WGG_PHASES.ESCAPING) {
      return { ok: false, error: 'Không thể thao tác ở pha hiện tại.' };
    }

    const p = wgg.players[playerId];
    if (!p) return { ok: false, error: 'Không tìm thấy người chơi.' };
    const map = getMap(wgg.mapId);
    const doorOpen = wgg.locksRemaining <= 0;

    switch (eventName) {
      case 'wgg:selectSlot': {
        const slot = Number(payload && payload.slot);
        if (!Number.isInteger(slot) || slot < 0 || slot >= WGG_PHYSICS.INVENTORY_SLOTS) {
          return { ok: false, error: 'Ô đồ không hợp lệ.' };
        }
        p.selectedSlot = slot;
        return { ok: true, slot };
      }

      case 'wgg:grab':
        return handleGrab(room, wgg, p, now);

      case 'wgg:use':
        return handleUseItem(room, wgg, p, now);

      case 'wgg:interact':
        return handleInteract(room, wgg, p, now);

      case 'wgg:throw': {
        if (!p.alive || p.ghost) return { ok: false, error: 'Hồn ma không thể ném đồ.' };
        const itemId = p.inventory[p.selectedSlot];
        if (!itemId) return { ok: false, error: 'Ô đồ đang trống.' };
        p.inventory[p.selectedSlot] = null;
        if (itemId === 'flashlight') p.flashlightOn = false;
        const dirX = -Math.sin(p.yaw);
        const dirZ = -Math.cos(p.yaw);
        wgg.nextItemUid += 1;
        wgg.projectiles.push({
          uid: `pr_${wgg.nextItemUid}`,
          itemId,
          ownerId: p.id,
          x: p.x + dirX * 0.6,
          y: 1.25,
          z: p.z + dirZ * 0.6,
          vx: dirX * WGG_PHYSICS.THROW_SPEED,
          vy: WGG_PHYSICS.THROW_UP_VELOCITY,
          vz: dirZ * WGG_PHYSICS.THROW_SPEED,
        });
        wgg.pendingFx.push({ type: 'throw', itemId, x: p.x, z: p.z, playerId: p.id, ts: now });
        return { ok: true, itemId };
      }

      case 'wgg:fart':
        return performFartGamble(wgg, map, p, now, false, wgg.pendingFx);

      case 'wgg:kick': {
        if (!p.alive || p.ghost) return { ok: false, error: 'Hồn ma không thể đá.' };
        if (!wgg.allowSabotage) return { ok: false, error: 'Phòng đang tắt Sabotage.' };
        if (now < p.kickReadyAt) return { ok: false, error: 'Đang hồi chiêu đá.' };
        const target = findNearestTeammate(wgg, p, WGG_PHYSICS.KICK_RANGE);
        if (!target) return { ok: false, error: 'Không có đồng đội nào đủ gần.' };
        p.kickReadyAt = now + WGG_PHYSICS.KICK_CD_MS;
        const dx = target.x - p.x;
        const dz = target.z - p.z;
        const len = Math.max(0.01, Math.hypot(dx, dz));
        const pushed = resolveMovement(map, target.x, target.z, WGG_PHYSICS.PLAYER_RADIUS, (dx / len) * WGG_PHYSICS.KICK_KNOCKBACK, (dz / len) * WGG_PHYSICS.KICK_KNOCKBACK, doorOpen);
        target.x = pushed.x;
        target.z = pushed.z;
        if (target.seatedSingleToiletIdx !== null) {
          const t = wgg.singleToilets[target.seatedSingleToiletIdx];
          if (t && t.occupantId === target.id) t.occupantId = null;
          target.seatedSingleToiletIdx = null;
          target.sitEndsAt = 0;
        }
        applyPressure(wgg, map, target, WGG_PHYSICS.KICK_PRESSURE_SPIKE * 0.65, WGG_PHYSICS.KICK_PRESSURE_SPIKE * 0.35, now, 'kick', wgg.pendingFx);
        wgg.pendingFx.push({ type: 'kick', x: target.x, z: target.z, targetId: target.id, ts: now });
        return { ok: true, targetId: target.id };
      }

      case 'wgg:poke': {
        if (!p.alive || p.ghost) return { ok: false, error: 'Hồn ma không thể chọc.' };
        if (!wgg.allowSabotage) return { ok: false, error: 'Phòng đang tắt Sabotage.' };
        if (now < p.pokeReadyAt) return { ok: false, error: 'Đang hồi chiêu Ám sát nghìn năm.' };
        const target = findNearestTeammate(wgg, p, WGG_PHYSICS.POKE_RANGE);
        if (!target) return { ok: false, error: 'Phải đứng sát sau lưng đồng đội.' };

        // Check attacker is BEHIND target using dot product with target's backward vector
        // Forward of target is (-sin(yaw), -cos(yaw)), so backward is (sin(yaw), cos(yaw))
        const toAttackerX = p.x - target.x;
        const toAttackerZ = p.z - target.z;
        const dist = Math.hypot(toAttackerX, toAttackerZ);
        if (dist < 0.001) return { ok: false, error: 'Không hợp lệ.' };
        const backX = Math.sin(target.yaw);
        const backZ = Math.cos(target.yaw);
        const dot = (toAttackerX / dist) * backX + (toAttackerZ / dist) * backZ;
        if (dot < WGG_PHYSICS.POKE_BEHIND_COS) {
          return { ok: false, error: 'Phải tiếp cận từ PHÍA SAU lưng đồng đội!' };
        }

        p.pokeReadyAt = now + WGG_PHYSICS.POKE_CD_MS;
        cancelClench(target);
        if (target.seatedSingleToiletIdx !== null) {
          const t = wgg.singleToilets[target.seatedSingleToiletIdx];
          if (t && t.occupantId === target.id) t.occupantId = null;
          target.seatedSingleToiletIdx = null;
          target.sitEndsAt = 0;
        }
        target.vy = 4.2;
        const prevPressure = getTotalPressure(target);
        wgg.pendingFx.push({ type: 'poke', x: target.x, z: target.z, targetId: target.id, attackerId: p.id, ts: now });
        if (prevPressure >= WGG_PHYSICS.POKE_FORCE_CHECK_AT) {
          performFartGamble(wgg, map, target, now, true, wgg.pendingFx);
        } else {
          applyPressure(wgg, map, target, WGG_PHYSICS.POKE_PRESSURE_SPIKE * 0.65, WGG_PHYSICS.POKE_PRESSURE_SPIKE * 0.35, now, 'poke', wgg.pendingFx);
        }
        return { ok: true, targetId: target.id };
      }

      case 'wgg:ghostSpook': {
        if (!p.ghost) return { ok: false, error: 'Chỉ Hồn Ma mới dùng được Hù nhẹ.' };
        if (now < p.spookReadyAt) return { ok: false, error: 'Kỹ năng Hù nhẹ đang hồi chiêu.' };
        const target = findNearestTeammate(wgg, p, WGG_PHYSICS.GHOST_SPOOK_RANGE);
        if (!target) return { ok: false, error: 'Hãy bay lại gần đồng đội còn sống.' };
        p.spookReadyAt = now + WGG_PHYSICS.GHOST_SPOOK_CD_MS;
        target.jumpscareUntil = now + 450;
        applyPressure(wgg, map, target, WGG_PHYSICS.GHOST_SPOOK_PRESSURE_SPIKE * 0.6, WGG_PHYSICS.GHOST_SPOOK_PRESSURE_SPIKE * 0.4, now, 'ghost_spook', wgg.pendingFx);
        wgg.pendingFx.push({ type: 'ghost_spook', x: target.x, z: target.z, targetId: target.id, ghostId: p.id, ts: now });
        return { ok: true, targetId: target.id };
      }

      case 'wgg:emote': {
        const emote = payload && typeof payload.emote === 'string' ? payload.emote : '';
        if (emote !== 'sos' && emote !== 'twerk') {
          return { ok: false, error: 'Emote không hợp lệ.' };
        }
        if (now < (p.emoteReadyAt || 0)) {
          return { ok: false, error: 'Đang hồi chiêu emote.' };
        }
        p.emoteReadyAt = now + 2500;
        p.emoteType = emote;
        p.emoteUntil = now + 2600;
        wgg.pendingFx.push({ type: 'emote', emote, playerId: p.id, x: p.x, z: p.z, ts: now });
        return { ok: true, emote };
      }

      default:
        return { ok: false, error: `Sự kiện không xác định: ${eventName}` };
    }
  }

  function sanitizeLobbyConfig(room) {
    return { ...ensureConfig(room) };
  }

  function sanitizeStateForPlayer(room, viewerPlayerId) {
    const cfg = ensureConfig(room);
    const wgg = room.wgg;
    const now = Date.now();
    return {
      code: room.code,
      roomCode: room.code,
      gameType: room.gameType,
      phase: room.phase,
      hostId: room.hostId,
      myPlayerId: viewerPlayerId,
      timerEndsAt: wgg ? wgg.timerEndsAt : null,
      serverNow: now,
      lobbyConfigs: {
        'we-gotta-go': { ...cfg },
      },
      players: room.players.map((p) => {
        const ps = wgg && wgg.players ? wgg.players[p.id] : null;
        return {
          id: p.id,
          name: p.name,
          avatarId: p.avatarId,
          alive: ps ? Boolean(ps.alive) : true,
          connected: p.connected,
          isHost: p.id === room.hostId,
          isSelf: p.id === viewerPlayerId,
        };
      }),
      wggConfig: { ...cfg },
      wgg: wgg
        ? {
            phase: wgg.phase,
            mapId: wgg.mapId,
            difficulty: wgg.difficulty,
            allowSabotage: wgg.allowSabotage,
            keysRequired: wgg.keysRequired,
            locksRemaining: wgg.locksRemaining,
            doorOpen: wgg.locksRemaining <= 0,
            summary: wgg.summary,
          }
        : null,
    };
  }

  return {
    initRoom,
    destroyRoom,
    updateConfig,
    startGame,
    restartToLobby,
    handleEvent,
    handleRealtimeInput,
    sanitizeLobbyConfig,
    sanitizeStateForPlayer,
    // exported for deterministic tests if needed
    _stepSimulation: stepSimulation,
  };
}

module.exports = { createWeGottaGoEngine };
