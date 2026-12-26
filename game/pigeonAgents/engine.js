'use strict';

const {
  PA_PHASES,
  PA_MODES,
  PA_WEAPONS,
  PA_WEAPON_IDS,
  PA_ITEMS,
  PA_ITEM_IDS,
  PA_PHYSICS,
  PA_DEFAULT_CONFIG,
  sanitizeConfig,
  getWeapon,
} = require('./rules');
const { getMap, getGroundHeightAt, resolveMovement, raycastWorld, raySphereHit, pickRandomCrumbPosition, pickRandomCratePosition, isUnderOverheadCover } = require('./maps');
const { createNpcFlock, tickNpc } = require('./ai');

function shuffle(arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function normalizeAngle(a) {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function steerYaw(currentYaw, targetYaw, maxDelta) {
  const diff = normalizeAngle(targetYaw - currentYaw);
  if (Math.abs(diff) <= maxDelta) return targetYaw;
  return normalizeAngle(currentYaw + Math.sign(diff) * maxDelta);
}

function steerValue(current, target, maxDelta) {
  const diff = target - current;
  if (Math.abs(diff) <= maxDelta) return target;
  return current + Math.sign(diff) * maxDelta;
}

function dist3(ax, ay, az, bx, by, bz) {
  return Math.hypot(ax - bx, ay - by, az - bz);
}

function buildLookDir(yaw, pitch) {
  const cp = Math.cos(pitch);
  return {
    x: Math.sin(yaw) * cp,
    y: Math.sin(pitch),
    z: Math.cos(yaw) * cp,
  };
}

const ANIM_CODE = { idle: 0, walk: 1, run: 2, peck: 3, fly: 4 };
const WP_CODE = { pistol: 1, shotgun: 2, sniper: 3 };

function round2(v) {
  return Math.round(v * 100) / 100;
}

function pickRandomSafeZoneCenter(map) {
  const margin = 6;
  const minX = -map.width / 2 + margin;
  const maxX = map.width / 2 - margin;
  const minZ = -map.depth / 2 + margin;
  const maxZ = map.depth / 2 - margin;
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const x = minX + Math.random() * Math.max(1, maxX - minX);
    const z = minZ + Math.random() * Math.max(1, maxZ - minZ);
    let blocked = false;
    for (const c of map.colliders || []) {
      if (c.perchable) continue;
      const pad = 1.2;
      if (
        x >= c.x - c.w / 2 - pad &&
        x <= c.x + c.w / 2 + pad &&
        z >= c.z - c.d / 2 - pad &&
        z <= c.z + c.d / 2 + pad
      ) {
        blocked = true;
        break;
      }
    }
    if (!blocked) {
      return { x: round2(x), z: round2(z) };
    }
  }
  if (Array.isArray(map.waypoints) && map.waypoints.length > 0) {
    const wp = map.waypoints[Math.floor(Math.random() * map.waypoints.length)];
    return { x: round2(wp.x), z: round2(wp.z) };
  }
  return { x: 0, z: 0 };
}

function createPigeonAgentsEngine(onStateChange = () => {}, timersOverride = {}, onRealtimeTick = () => {}) {
  const loadoutMs = Number(timersOverride.loadoutMs) > 0 ? Number(timersOverride.loadoutMs) : 10000;
  const roundEndMs = Number(timersOverride.roundEndMs) > 0 ? Number(timersOverride.roundEndMs) : 6000;
  const tickMs = Math.max(20, Math.round(1000 / PA_PHYSICS.TICK_HZ));
  const disableAutoLoop = Boolean(timersOverride.disableAutoLoop);

  function getTimers(room) {
    if (!room.paTimers) {
      room.paTimers = { interval: null, phaseTimeout: null };
    }
    return room.paTimers;
  }

  function stopTimers(room) {
    if (!room || !room.paTimers) return;
    if (room.paTimers.interval) {
      clearInterval(room.paTimers.interval);
      room.paTimers.interval = null;
    }
    if (room.paTimers.phaseTimeout) {
      clearTimeout(room.paTimers.phaseTimeout);
      room.paTimers.phaseTimeout = null;
    }
  }

  function schedulePhase(room, delayMs, fn) {
    const timers = getTimers(room);
    if (timers.phaseTimeout) {
      clearTimeout(timers.phaseTimeout);
      timers.phaseTimeout = null;
    }
    const handle = setTimeout(() => {
      if (timers.phaseTimeout === handle) timers.phaseTimeout = null;
      fn();
    }, delayMs);
    if (typeof handle.unref === 'function') handle.unref();
    timers.phaseTimeout = handle;
  }

  function pushLog(room, text) {
    if (!room.pa) return;
    room.pa.logs.unshift({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text,
      ts: Date.now(),
    });
    if (room.pa.logs.length > 40) room.pa.logs.length = 40;
  }

  function pushFx(room, fxItem) {
    if (!room.pa) return;
    const item = {
      id: `${room.pa.nextFxId += 1}`,
      ...fxItem,
      ts: Date.now(),
    };
    room.pa.pendingFx.push(item);
    if (room.pa.pendingFx.length > 40) {
      room.pa.pendingFx.splice(0, room.pa.pendingFx.length - 40);
    }
  }

  function initRoom(room) {
    room.paConfig = sanitizeConfig({}, PA_DEFAULT_CONFIG);
    room.pa = null;
    getTimers(room);
  }

  function destroyRoom(room) {
    stopTimers(room);
  }

  function sanitizeLobbyConfig(room) {
    return sanitizeConfig(room.paConfig || PA_DEFAULT_CONFIG, PA_DEFAULT_CONFIG);
  }

  function updateConfig(room, requesterId, patch = {}) {
    if (room.phase !== PA_PHASES.LOBBY) {
      return { ok: false, error: 'Chỉ chỉnh cấu hình được ở sảnh chờ.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được chỉnh cấu hình.' };
    }
    room.paConfig = sanitizeConfig(patch, room.paConfig);
    return { ok: true };
  }

  let nextCrumbSeq = 1;
  let nextCrateSeq = 1;
  let nextEffectSeq = 1;

  function pickRandomItemId(excludeId = null) {
    const pool = excludeId ? PA_ITEM_IDS.filter((id) => id !== excludeId) : PA_ITEM_IDS;
    const arr = pool.length > 0 ? pool : PA_ITEM_IDS;
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function createRandomUavSweep(map, now) {
    const anchorX = (Math.random() * 2 - 1) * (map.width * 0.28);
    const anchorZ = (Math.random() * 2 - 1) * (map.depth * 0.28);
    const angle = Math.random() * Math.PI * 2;
    const dirX = Math.sin(angle);
    const dirZ = Math.cos(angle);
    const halfSpan = Math.hypot(map.width, map.depth) * 0.55;
    const sx = anchorX - dirX * halfSpan;
    const sz = anchorZ - dirZ * halfSpan;
    const ex = anchorX + dirX * halfSpan;
    const ez = anchorZ + dirZ * halfSpan;
    return {
      id: `uav_${nextEffectSeq += 1}`,
      phase: 'warn',
      warnEndsAt: now + PA_PHYSICS.UAV_WARN_MS,
      sx: round2(sx),
      sz: round2(sz),
      ex: round2(ex),
      ez: round2(ez),
      x: round2(sx),
      z: round2(sz),
      dirX,
      dirZ,
      totalDist: Math.hypot(ex - sx, ez - sz),
      traveled: 0,
      yaw: round2(Math.atan2(dirX, dirZ)),
      r: PA_PHYSICS.UAV_RADIUS,
    };
  }

  function createCrumbs(map) {
    const spots = shuffle(map.crumbSpots);
    const curatedCount = Math.min(20, spots.length);
    const out = [];
    for (let i = 0; i < curatedCount; i += 1) {
      const s = spots[i];
      out.push({
        id: `cr_${nextCrumbSeq += 1}`,
        x: s.x,
        y: s.y,
        z: s.z,
        active: true,
        respawnAt: 0,
      });
    }
    while (out.length < PA_PHYSICS.INITIAL_CRUMB_COUNT) {
      const pos = pickRandomCrumbPosition(map);
      out.push({
        id: `cr_${nextCrumbSeq += 1}`,
        x: pos.x,
        y: pos.y,
        z: pos.z,
        active: true,
        respawnAt: 0,
      });
    }
    return out;
  }

  function setupRoundEntities(room, roundNum, preserveWeapons = false) {
    const cfg = sanitizeLobbyConfig(room);
    const map = getMap(cfg.mapId);
    const prevAgents = room.pa ? room.pa.agents : {};
    const spawns = shuffle(map.spawnPoints);
    const npcs = createNpcFlock(map, cfg.npcCount, Date.now());

    // Build shuffled anonymous entity IDs covering BOTH players and NPCs
    const totalEntities = room.players.length + npcs.length;
    const anonIds = shuffle(Array.from({ length: totalEntities }, (_, i) => `b${i}`));
    let eidCursor = 0;

    const agents = {};
    room.players.forEach((p, idx) => {
      const sp = spawns[idx % spawns.length];
      const prev = prevAgents[p.id];
      const weaponId = preserveWeapons && prev ? prev.weaponId : (prev ? prev.weaponId : 'pistol');
      const w = getWeapon(weaponId);
      const missionSpots =
        cfg.mode === PA_MODES.MISSION
          ? shuffle(map.missionSpots)
              .slice(0, PA_PHYSICS.MISSION_TARGET_COUNT)
              .map((m) => ({ ...m, done: false }))
          : [];

      const initYaw = Math.atan2(-sp.x, -sp.z);
      agents[p.id] = {
        playerId: p.id,
        name: p.name,
        eid: '',
        alive: true,
        hp: PA_PHYSICS.MAX_HP,
        maxHp: PA_PHYSICS.MAX_HP,
        stamina: PA_PHYSICS.MAX_STAMINA,
        maxStamina: PA_PHYSICS.MAX_STAMINA,
        x: sp.x,
        y: getGroundHeightAt(map, sp.x, sp.z, sp.y + 1),
        z: sp.z,
        vy: 0,
        yaw: initYaw,
        bodyYaw: initYaw,
        headYaw: initYaw,
        headPitch: 0,
        pitch: 0,
        headTrackingCamera: true,
        lastCamYaw: initYaw,
        lastCamPitch: 0,
        grounded: true,
        flapping: false,
        anim: 'idle',
        weaponId,
        drawn: false,
        ammo: w.magSize,
        maxAmmo: w.magSize,
        reloadingUntil: 0,
        fireCooldownUntil: 0,
        gunLockedUntil: 0,
        scoping: false,
        eatingSec: 0,
        peckUntil: 0,
        eatTargetType: null,
        eatTargetId: null,
        nearCrumbId: null,
        nearMissionId: null,
        nearCrateId: null,
        itemId: null,
        shieldUntil: 0,
        turboUntil: 0,
        jamUntil: 0,
        radarUntil: 0,
        uavAlertUntil: 0,
        outsideZoneSince: 0,
        outsideZone: false,
        alert: false,
        missionSpots,
        completedMissions: 0,
        lastSentCrumbsVersion: -1,
        lastSentCratesVersion: -1,
        kills: prev ? prev.kills : 0,
        npcHits: prev ? prev.npcHits : 0,
        score: prev ? prev.score : 0,
        roundKills: 0,
        spectateEid: null,
        input: {
          moveX: 0,
          moveZ: 0,
          turn: 0,
          pitchDelta: 0,
          pitch: null,
          yaw: null,
          sprint: false,
          fly: false,
          eat: false,
          scoping: false,
          drawn: null,
        },
        lastInputAt: Date.now(),
      };
      eidCursor += 1;
    });

    // Reassign eids cleanly in sequence from shuffled anonIds
    const allIds = shuffle(anonIds);
    let idx = 0;
    for (const p of room.players) {
      agents[p.id].eid = allIds[idx];
      idx += 1;
    }
    for (const npc of npcs) {
      npc.eid = allIds[idx];
      idx += 1;
    }

    const pa = room.pa || {
      logs: [],
      chats: [],
      pendingFx: [],
      nextFxId: 0,
      round: roundNum,
      totalRounds: cfg.mode === PA_MODES.POINTS_3R ? PA_PHYSICS.POINTS_TOTAL_ROUNDS : 1,
      winnerIds: [],
      winReason: '',
      roundSummary: null,
    };

    pa.round = roundNum;
    pa.mapId = cfg.mapId;
    pa.mode = cfg.mode;
    pa.map = map;
    pa.agents = agents;
    pa.npcs = npcs;
    pa.crumbs = createCrumbs(map);
    pa.crumbsVersion = 1;
    pa.nextCrumbDropAt = Date.now() + PA_PHYSICS.CRUMB_DROP_INTERVAL_MS;
    pa.enableExtras = cfg.enableExtras !== false;
    pa.crates = [];
    pa.cratesVersion = 1;
    pa.cratesInitialDropped = false;
    pa.nextCrateSpawnAt = 0;
    pa.uav = null;
    pa.nextUavAt = 0;
    pa.smokes = [];
    pa.decoys = [];
    pa.panicUntil = 0;
    pa.safeZone = null;
    pa.safeZoneCenter = pickRandomSafeZoneCenter(map);
    pa.safeZoneOvertime = false;
    pa.pendingFx = [];
    pa.roundEnded = false;
    pa.lastTickAt = Date.now();
    room.pa = pa;
  }

  function startRealtimeLoop(room) {
    const timers = getTimers(room);
    if (timers.interval) {
      clearInterval(timers.interval);
      timers.interval = null;
    }
    if (disableAutoLoop) return;
    const handle = setInterval(() => {
      if (!room.pa || room.phase !== PA_PHASES.PLAYING) {
        stopLoopOnly(room);
        return;
      }
      const now = Date.now();
      const dt = clamp((now - (room.pa.lastTickAt || now)) / 1000, 0.01, 0.12);
      stepSimulation(room, dt, now);
      if (typeof onRealtimeTick === 'function') {
        onRealtimeTick(room, (viewerId) => buildRealtimeSnapshot(room, viewerId));
      }
    }, tickMs);
    if (typeof handle.unref === 'function') handle.unref();
    timers.interval = handle;
  }

  function stopLoopOnly(room) {
    if (room && room.paTimers && room.paTimers.interval) {
      clearInterval(room.paTimers.interval);
      room.paTimers.interval = null;
    }
  }

  function enterSafeZoneOvertime(room) {
    if (!room.pa || room.phase !== PA_PHASES.PLAYING || room.pa.mode !== PA_MODES.ELIMINATION || room.pa.roundEnded) {
      return;
    }
    if (room.pa.safeZoneOvertime) return;
    room.pa.safeZoneOvertime = true;
    pushLog(room, '🔴 HẾT GIỜ! Bo cuối đang khép hoàn toàn — chỉ dừng khi còn 1 điệp viên sống sót!');
    onStateChange(room);
  }

  function enterPlayingPhase(room, now = Date.now()) {
    const cfg = sanitizeLobbyConfig(room);
    // Sync weapon magazines for players who picked during loadout
    for (const a of Object.values(room.pa.agents)) {
      const w = getWeapon(a.weaponId);
      a.ammo = w.magSize;
      a.maxAmmo = w.magSize;
      a.reloadingUntil = 0;
      a.fireCooldownUntil = 0;
      a.gunLockedUntil = 0;
      a.drawn = false;
      a.scoping = false;
    }
    room.phase = PA_PHASES.PLAYING;
    room.pa.timerEndsAt = now + cfg.roundDurationSec * 1000;
    room.pa.lastTickAt = now;
    room.pa.nextCrateSpawnAt = now + PA_PHYSICS.CRATE_FIRST_SPAWN_MS;
    room.pa.nextUavAt = now + PA_PHYSICS.UAV_FIRST_DELAY_MS;
    pushLog(room, `Hiệp ${room.pa.round}/${room.pa.totalRounds} bắt đầu! Hãy hòa mình vào đàn bồ câu.`);
    onStateChange(room);
    startRealtimeLoop(room);
    schedulePhase(room, cfg.roundDurationSec * 1000, () => {
      if (room.phase === PA_PHASES.PLAYING && room.pa) {
        if (room.pa.mode === PA_MODES.ELIMINATION) {
          enterSafeZoneOvertime(room);
        } else {
          handleTimeUp(room, Date.now());
        }
      }
    });
  }

  function startGame(room, requesterId) {
    if (room.phase !== PA_PHASES.LOBBY) {
      return { ok: false, error: 'Ván đấu đang diễn ra.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được bắt đầu.' };
    }
    if (room.players.length < PA_PHYSICS.MIN_PLAYERS) {
      return { ok: false, error: `Cần tối thiểu ${PA_PHYSICS.MIN_PLAYERS} người để chơi Pigeon Agents 3D.` };
    }
    if (room.players.length > PA_PHYSICS.MAX_PLAYERS) {
      return { ok: false, error: `Tối đa ${PA_PHYSICS.MAX_PLAYERS} người chơi.` };
    }

    stopTimers(room);
    room.pa = null;
    setupRoundEntities(room, 1, false);
    const now = Date.now();
    room.phase = PA_PHASES.LOADOUT;
    room.pa.timerEndsAt = now + loadoutMs;
    pushLog(room, 'Chọn bí mật vũ khí của bạn (10 giây)! Không ai biết bạn chọn súng gì.');
    onStateChange(room);

    schedulePhase(room, loadoutMs, () => {
      if (room.phase === PA_PHASES.LOADOUT && room.pa) {
        enterPlayingPhase(room, Date.now());
      }
    });

    return { ok: true };
  }

  function restartToLobby(room, requesterId) {
    if (requesterId && room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được quay về sảnh.' };
    }
    stopTimers(room);
    room.phase = PA_PHASES.LOBBY;
    room.pa = null;
    return { ok: true };
  }

  function finishMatch(room, winnerIds, reason) {
    stopTimers(room);
    room.phase = PA_PHASES.GAME_OVER;
    room.pa.timerEndsAt = null;
    room.pa.winnerIds = winnerIds;
    room.pa.winReason = reason;
    pushLog(room, reason);
    onStateChange(room);
  }

  function endRound(room, winnerIds, reason, now = Date.now()) {
    if (!room.pa || room.pa.roundEnded) return;
    room.pa.roundEnded = true;
    const cfg = sanitizeLobbyConfig(room);

    if (cfg.mode !== PA_MODES.POINTS_3R) {
      finishMatch(room, winnerIds, reason);
      return;
    }

    // Points mode: award +2 to every surviving agent in this round
    const survivors = [];
    for (const a of Object.values(room.pa.agents)) {
      if (a.alive) {
        a.score += PA_PHYSICS.POINTS_SURVIVE;
        survivors.push(a.name);
      }
    }
    room.pa.roundSummary = {
      round: room.pa.round,
      reason,
      survivors,
      scoreboard: getScoreboard(room),
    };
    pushLog(room, `Kết thúc hiệp ${room.pa.round}/${room.pa.totalRounds}: ${reason}`);

    if (room.pa.round >= room.pa.totalRounds) {
      const board = getScoreboard(room);
      const topScore = board.length > 0 ? board[0].score : 0;
      const finalWinners = board.filter((b) => b.score === topScore).map((b) => b.playerId);
      const names = board.filter((b) => b.score === topScore).map((b) => b.name).join(', ');
      finishMatch(room, finalWinners, `Chung cuộc sau 3 hiệp: ${names} vô địch với ${topScore} điểm!`);
      return;
    }

    stopTimers(room);
    room.phase = PA_PHASES.ROUND_END;
    room.pa.timerEndsAt = now + roundEndMs;
    onStateChange(room);

    const nextRound = room.pa.round + 1;
    schedulePhase(room, roundEndMs, () => {
      if (room.phase === PA_PHASES.ROUND_END && room.pa) {
        setupRoundEntities(room, nextRound, true);
        enterPlayingPhase(room, Date.now());
      }
    });
  }

  function handleTimeUp(room, now) {
    if (room.pa.mode === PA_MODES.ELIMINATION) {
      enterSafeZoneOvertime(room);
      return;
    }
    const alive = Object.values(room.pa.agents).filter((a) => a.alive);
    if (room.pa.mode === PA_MODES.POINTS_3R) {
      const names = alive.map((a) => a.name).join(', ') || 'Không ai';
      endRound(room, alive.map((a) => a.playerId), `Hết giờ! Sống sót (+2đ): ${names}.`, now);
      return;
    }
    if (room.pa.mode === PA_MODES.MISSION) {
      const maxDone = Math.max(0, ...alive.map((a) => a.completedMissions));
      const winners = alive.filter((a) => a.completedMissions === maxDone);
      if (maxDone > 0) {
        endRound(room, winners.map((a) => a.playerId), `Hết giờ! ${winners.map((w) => w.name).join(', ')} thắng với ${maxDone}/3 điệp vụ.`, now);
        return;
      }
    }
    const maxKills = Math.max(0, ...alive.map((a) => a.roundKills));
    const winners = alive.filter((a) => a.roundKills === maxKills);
    endRound(room, winners.map((a) => a.playerId), `Hết giờ! Chiến thắng thuộc về ${winners.map((w) => w.name).join(', ') || 'Không ai'}.`, now);
  }

  function checkVictoryCondition(room, now = Date.now()) {
    if (!room.pa || room.phase !== PA_PHASES.PLAYING || room.pa.roundEnded) return;
    const agents = Object.values(room.pa.agents);
    const alive = agents.filter((a) => a.alive);

    if (room.pa.mode === PA_MODES.MISSION) {
      const missionWinner = alive.find((a) => a.completedMissions >= PA_PHYSICS.MISSION_TARGET_COUNT);
      if (missionWinner) {
        endRound(room, [missionWinner.playerId], `🍞 ${missionWinner.name} đã hoàn thành đủ 3 điệp vụ mật và chiến thắng!`, now);
        return;
      }
    }

    if (alive.length <= 1) {
      if (alive.length === 1) {
        endRound(room, [alive[0].playerId], `🕊️ ${alive[0].name} là điệp viên bồ câu sống sót cuối cùng!`, now);
      } else {
        endRound(room, [], 'Tất cả điệp viên đều đã bị hạ!', now);
      }
    }
  }

  function updateCrumbs(room, now) {
    const pa = room.pa;
    const map = pa.map;
    // Prune eaten inactive crumbs so array stays tight and they stay completely removed
    let changed = false;
    for (let i = pa.crumbs.length - 1; i >= 0; i -= 1) {
      if (!pa.crumbs[i].active) {
        pa.crumbs.splice(i, 1);
        changed = true;
      }
    }
    // Periodically spawn batches of random small food crumbs across the map
    if (!pa.nextCrumbDropAt) {
      pa.nextCrumbDropAt = now + PA_PHYSICS.CRUMB_DROP_INTERVAL_MS;
    }
    if (now >= pa.nextCrumbDropAt) {
      pa.nextCrumbDropAt = now + PA_PHYSICS.CRUMB_DROP_INTERVAL_MS;
      const roomLeft = PA_PHYSICS.MAX_ACTIVE_CRUMBS - pa.crumbs.length;
      if (roomLeft > 0) {
        const toSpawn = Math.min(roomLeft, 2 + Math.floor(Math.random() * (PA_PHYSICS.CRUMB_DROP_BATCH - 1)));
        for (let i = 0; i < toSpawn; i += 1) {
          const pos = pickRandomCrumbPosition(map);
          pa.crumbs.push({
            id: `cr_${nextCrumbSeq += 1}`,
            x: pos.x,
            y: pos.y,
            z: pos.z,
            active: true,
            respawnAt: 0,
          });
        }
        changed = true;
      }
    }
    if (changed) {
      pa.crumbsVersion = (pa.crumbsVersion || 1) + 1;
    }
  }

  function updateSafeZone(room, now) {
    if (room.pa.mode !== PA_MODES.ELIMINATION || !room.pa.timerEndsAt) {
      room.pa.safeZone = null;
      return;
    }
    const remSec = (room.pa.timerEndsAt - now) / 1000;
    if (remSec > PA_PHYSICS.SAFE_ZONE_TRIGGER_SEC) {
      room.pa.safeZone = null;
      return;
    }
    if (!room.pa.safeZoneCenter) {
      room.pa.safeZoneCenter = pickRandomSafeZoneCenter(room.pa.map);
    }
    const cx = room.pa.safeZoneCenter.x;
    const cz = room.pa.safeZoneCenter.z;
    const maxCorner = Math.hypot(Math.abs(cx) + room.pa.map.width / 2, Math.abs(cz) + room.pa.map.depth / 2);
    const startR = Math.max(room.pa.map.safeZoneStartRadius || 24, maxCorner * 0.92);
    const endR = PA_PHYSICS.SAFE_ZONE_END_RADIUS;
    let radius = startR;
    if (remSec >= 0) {
      const progress = clamp(1 - remSec / PA_PHYSICS.SAFE_ZONE_TRIGGER_SEC, 0, 1);
      radius = startR + (endR - startR) * progress;
    } else {
      const overtimeProgress = clamp((-remSec) / PA_PHYSICS.SAFE_ZONE_FINAL_CLOSE_SEC, 0, 1);
      radius = endR * (1 - overtimeProgress);
    }
    room.pa.safeZone = {
      x: round2(cx),
      z: round2(cz),
      radius: round2(Math.max(0, radius)),
      active: true,
      overtime: remSec <= 0,
    };
  }

  function updateCratesAndEffects(room, now) {
    const pa = room.pa;
    pa.smokes = (pa.smokes || []).filter((s) => s.expiresAt > now);
    pa.decoys = (pa.decoys || []).filter((d) => d.expiresAt > now);
    if (!pa.enableExtras) return;

    if (pa.nextCrateSpawnAt && now >= pa.nextCrateSpawnAt) {
      let added = false;
      const desired = !pa.cratesInitialDropped ? 2 : 1;
      if (!pa.cratesInitialDropped) pa.cratesInitialDropped = true;
      for (let i = 0; i < desired; i += 1) {
        if (pa.crates.length >= PA_PHYSICS.CRATE_MAX_ACTIVE) break;
        const pos = pickRandomCratePosition(pa.map);
        pa.crates.push({
          id: `ct_${nextCrateSeq += 1}`,
          x: pos.x,
          y: pos.y,
          z: pos.z,
        });
        added = true;
      }
      if (added) {
        pa.cratesVersion = (pa.cratesVersion || 1) + 1;
      }
      pa.nextCrateSpawnAt = now + PA_PHYSICS.CRATE_SPAWN_INTERVAL_MS;
    }
  }

  function updateUav(room, dt, now) {
    const pa = room.pa;
    if (!pa.enableExtras) {
      pa.uav = null;
      return;
    }
    if (pa.uav) {
      if (pa.uav.phase === 'warn') {
        if (now >= pa.uav.warnEndsAt) {
          pa.uav.phase = 'sweep';
        }
      } else {
        pa.uav.traveled += PA_PHYSICS.UAV_SPEED * dt;
        pa.uav.x = round2(pa.uav.sx + pa.uav.dirX * pa.uav.traveled);
        pa.uav.z = round2(pa.uav.sz + pa.uav.dirZ * pa.uav.traveled);
        if (pa.uav.traveled >= pa.uav.totalDist) {
          pa.uav = null;
          const span = PA_PHYSICS.UAV_MAX_INTERVAL_MS - PA_PHYSICS.UAV_MIN_INTERVAL_MS;
          pa.nextUavAt = now + PA_PHYSICS.UAV_MIN_INTERVAL_MS + Math.random() * span;
        }
      }
      return;
    }

    // Pause spawning new UAV sweeps while final 45s safe zone is active in Elimination
    if (pa.safeZone && pa.safeZone.active) {
      return;
    }
    if (pa.nextUavAt && now >= pa.nextUavAt) {
      pa.uav = createRandomUavSweep(pa.map, now);
      pushFx(room, { type: 'uav_warn' });
      pushLog(room, '🛸 UAV radar chuẩn bị quét ngang bản đồ! Xem đường bay trên minimap để né.');
    }
  }

  function stepPlayerAgent(room, agent, dt, now) {
    if (!agent.alive) return;

    // Reload completion
    if (agent.reloadingUntil && now >= agent.reloadingUntil) {
      const w = getWeapon(agent.weaponId);
      agent.ammo = w.magSize;
      agent.reloadingUntil = 0;
    }

    const inp = agent.input;
    // Allow direct yaw if sent by pointer/touch, OR smooth steering via turn/A-D
    if (typeof inp.yaw === 'number' && Number.isFinite(inp.yaw)) {
      agent.yaw = normalizeAngle(inp.yaw);
    } else if (inp.turn) {
      agent.yaw = normalizeAngle(agent.yaw - inp.turn * PA_PHYSICS.TURN_SPEED * dt);
    }

    if (typeof inp.pitch === 'number' && Number.isFinite(inp.pitch)) {
      agent.pitch = clamp(inp.pitch, PA_PHYSICS.MIN_PITCH, PA_PHYSICS.MAX_PITCH);
    } else if (inp.pitchDelta) {
      agent.pitch = clamp(agent.pitch + inp.pitchDelta * dt, PA_PHYSICS.MIN_PITCH, PA_PHYSICS.MAX_PITCH);
    }

    // Apply drawn/scope toggles if synced
    if (typeof inp.drawn === 'boolean') {
      agent.drawn = inp.drawn;
    }
    agent.scoping = Boolean(inp.scoping);

    // Move along locked facing direction (forward/backward)
    const forward = clamp(Number(inp.moveZ) || 0, -1, 1);
    const strafe = clamp(Number(inp.moveX) || 0, -1, 1);
    const mag = Math.hypot(forward, strafe);
    const moving = mag > 0.08;

    // Flight & Sprint stamina consumption (NO passive regen; Turbo grants free speed & flight!)
    const hasTurbo = Boolean(agent.turboUntil && now < agent.turboUntil);
    const wantsFly = Boolean(inp.fly) && (hasTurbo || agent.stamina > 0.5);
    const isFlying = wantsFly;
    if (isFlying && !hasTurbo) {
      agent.stamina = Math.max(0, agent.stamina - PA_PHYSICS.STAMINA_FLY_DRAIN * dt);
    }

    const wantsSprint = Boolean(inp.sprint) && moving && !isFlying && (hasTurbo || agent.stamina > 0.5) && !agent.scoping;
    if (wantsSprint && !hasTurbo) {
      agent.stamina = Math.max(0, agent.stamina - PA_PHYSICS.STAMINA_SPRINT_DRAIN * dt);
    }

    let speed = 0;
    if (moving) {
      if (isFlying || !agent.grounded) {
        speed = PA_PHYSICS.FLY_SPEED;
      } else if (wantsSprint) {
        speed = PA_PHYSICS.SPRINT_SPEED;
      } else {
        speed = forward < -0.1 ? PA_PHYSICS.BACK_SPEED : PA_PHYSICS.WALK_SPEED;
      }
      if (hasTurbo) speed *= PA_PHYSICS.TURBO_SPEED_MULT;
    }

    // Forward vector matches city-pigeon.glb (+Z at yaw=0)
    const fwdX = Math.sin(agent.yaw);
    const fwdZ = Math.cos(agent.yaw);
    const rightX = -Math.cos(agent.yaw);
    const rightZ = Math.sin(agent.yaw);

    const nFwd = mag > 1 ? forward / mag : forward;
    const nStr = mag > 1 ? strafe / mag : strafe;
    const vx = (fwdX * nFwd + rightX * nStr) * speed;
    const vz = (fwdZ * nFwd + rightZ * nStr) * speed;

    resolveMovement(room.pa.map, agent, vx, vz, dt, { isFlying });
    agent.flapping = isFlying || !agent.grounded;

    // Separate headYaw/headPitch and bodyYaw from camera yaw/pitch
    if (typeof agent.bodyYaw !== 'number' || !Number.isFinite(agent.bodyYaw)) agent.bodyYaw = agent.yaw;
    if (typeof agent.headYaw !== 'number' || !Number.isFinite(agent.headYaw)) agent.headYaw = agent.yaw;
    if (typeof agent.headPitch !== 'number' || !Number.isFinite(agent.headPitch)) agent.headPitch = 0;
    if (typeof agent.headTrackingCamera !== 'boolean') agent.headTrackingCamera = true;
    if (typeof agent.lastCamYaw !== 'number' || !Number.isFinite(agent.lastCamYaw)) agent.lastCamYaw = agent.yaw;
    if (typeof agent.lastCamPitch !== 'number' || !Number.isFinite(agent.lastCamPitch)) agent.lastCamPitch = agent.pitch;

    const clampedCamPitch = clamp(agent.pitch || 0, -PA_PHYSICS.MAX_HEAD_PITCH, PA_PHYSICS.MAX_HEAD_PITCH);
    const camMoved =
      Math.abs(normalizeAngle(agent.yaw - agent.lastCamYaw)) > 0.015 ||
      Math.abs((agent.pitch || 0) - agent.lastCamPitch) > 0.015;

    if (agent.drawn || agent.scoping) {
      agent.headTrackingCamera = true;
      agent.headYaw = steerYaw(agent.headYaw, agent.yaw, PA_PHYSICS.BODY_AIM_SPEED * dt);
      agent.headPitch = steerValue(agent.headPitch, clampedCamPitch, 10.0 * dt);
      agent.bodyYaw = steerYaw(agent.bodyYaw, agent.yaw, PA_PHYSICS.BODY_AIM_SPEED * dt);
    } else if (moving && Math.hypot(vx, vz) > 0.15) {
      agent.headTrackingCamera = false;
      const moveYaw = Math.atan2(vx, vz);
      agent.headYaw = steerYaw(agent.headYaw, moveYaw, PA_PHYSICS.HEAD_MOVE_SPEED * dt);
      agent.bodyYaw = steerYaw(agent.bodyYaw, moveYaw, PA_PHYSICS.BODY_FOLLOW_SPEED * dt);
      const targetMovePitch = isFlying || !agent.grounded ? 0.10 : 0;
      agent.headPitch = steerValue(agent.headPitch, targetMovePitch, 6.0 * dt);
    } else {
      if (!agent.headTrackingCamera && camMoved) {
        agent.headTrackingCamera = true;
      }
      if (agent.headTrackingCamera) {
        agent.headYaw = steerYaw(agent.headYaw, agent.yaw, PA_PHYSICS.HEAD_TRACK_SPEED * dt);
        agent.headPitch = steerValue(agent.headPitch, clampedCamPitch, 8.0 * dt);
      } else {
        // Hold stopped pose naturally (align head gently with body, level pitch; do NOT snap 180 deg to camera)
        agent.headYaw = steerYaw(agent.headYaw, agent.bodyYaw, 8.0 * dt);
        agent.headPitch = steerValue(agent.headPitch, 0, 6.0 * dt);
      }
    }
    const headDiff = normalizeAngle(agent.headYaw - agent.bodyYaw);
    if (headDiff > PA_PHYSICS.MAX_HEAD_YAW) {
      agent.bodyYaw = normalizeAngle(agent.headYaw - PA_PHYSICS.MAX_HEAD_YAW);
    } else if (headDiff < -PA_PHYSICS.MAX_HEAD_YAW) {
      agent.bodyYaw = normalizeAngle(agent.headYaw + PA_PHYSICS.MAX_HEAD_YAW);
    }
    agent.lastCamYaw = agent.yaw;
    agent.lastCamPitch = agent.pitch || 0;

    // Detect nearby breadcrumb / golden mission spot
    let bestCrumb = null;
    let bestCrumbDist = PA_PHYSICS.CRUMB_EAT_RADIUS;
    for (const c of room.pa.crumbs) {
      if (!c.active) continue;
      const d = dist3(agent.x, agent.y, agent.z, c.x, c.y, c.z);
      if (d <= bestCrumbDist) {
        bestCrumbDist = d;
        bestCrumb = c;
      }
    }
    agent.nearCrumbId = bestCrumb ? bestCrumb.id : null;

    let bestMission = null;
    let bestMissionDist = PA_PHYSICS.MISSION_EAT_RADIUS;
    if (room.pa.mode === PA_MODES.MISSION) {
      for (const m of agent.missionSpots) {
        if (m.done) continue;
        const d = dist3(agent.x, agent.y, agent.z, m.x, m.y, m.z);
        if (d <= bestMissionDist) {
          bestMissionDist = d;
          bestMission = m;
        }
      }
    }
    agent.nearMissionId = bestMission ? bestMission.id : null;

    // Detect nearby mystery crate & auto-pickup if item slot is empty
    let bestCrateIdx = -1;
    let bestCrateDist = PA_PHYSICS.CRATE_SWAP_RADIUS;
    for (let i = 0; i < (room.pa.crates || []).length; i += 1) {
      const cr = room.pa.crates[i];
      const d = dist3(agent.x, agent.y, agent.z, cr.x, cr.y, cr.z);
      if (d <= bestCrateDist) {
        bestCrateDist = d;
        bestCrateIdx = i;
      }
    }
    if (bestCrateIdx !== -1 && !agent.itemId && bestCrateDist <= PA_PHYSICS.CRATE_PICKUP_RADIUS) {
      room.pa.crates.splice(bestCrateIdx, 1);
      room.pa.cratesVersion = (room.pa.cratesVersion || 1) + 1;
      agent.itemId = pickRandomItemId();
      agent.nearCrateId = null;
      pushFx(room, { type: 'crate_pickup', itemId: agent.itemId, forPlayerId: agent.playerId });
    } else {
      agent.nearCrateId = bestCrateIdx !== -1 ? room.pa.crates[bestCrateIdx].id : null;
    }

    // Eating breadcrumb / completing golden mission
    const isEating = Boolean(inp.eat) && !isFlying && agent.grounded && speed <= 1.2;
    if (isEating) {
      agent.anim = 'peck';
      if (bestMission) {
        if (agent.eatTargetType !== 'mission' || agent.eatTargetId !== bestMission.id) {
          agent.eatTargetType = 'mission';
          agent.eatTargetId = bestMission.id;
          agent.eatingSec = 0;
        }
        agent.eatingSec += dt;
        if (agent.eatingSec >= PA_PHYSICS.MISSION_EAT_SEC) {
          bestMission.done = true;
          agent.completedMissions += 1;
          agent.stamina = Math.min(PA_PHYSICS.MAX_STAMINA, agent.stamina + PA_PHYSICS.CRUMB_STAMINA_GAIN);
          agent.eatingSec = 0;
          agent.eatTargetType = null;
          agent.eatTargetId = null;
          pushFx(room, { type: 'mission_done', x: bestMission.x, y: bestMission.y, z: bestMission.z, forPlayerId: agent.playerId });
          checkVictoryCondition(room, now);
        }
      } else if (bestCrumb) {
        if (agent.eatTargetType !== 'crumb' || agent.eatTargetId !== bestCrumb.id) {
          agent.eatTargetType = 'crumb';
          agent.eatTargetId = bestCrumb.id;
          agent.eatingSec = 0;
        }
        agent.eatingSec += dt;
        if (agent.eatingSec >= PA_PHYSICS.CRUMB_EAT_SEC) {
          bestCrumb.active = false;
          const idx = room.pa.crumbs.indexOf(bestCrumb);
          if (idx !== -1) room.pa.crumbs.splice(idx, 1);
          room.pa.crumbsVersion = (room.pa.crumbsVersion || 1) + 1;
          agent.stamina = Math.min(PA_PHYSICS.MAX_STAMINA, agent.stamina + PA_PHYSICS.CRUMB_STAMINA_GAIN);
          agent.eatingSec = 0;
          agent.eatTargetType = null;
          agent.eatTargetId = null;
          agent.nearCrumbId = null;
          agent.peckUntil = now + 450;
          pushFx(room, { type: 'crumb_eat', x: bestCrumb.x, y: bestCrumb.y, z: bestCrumb.z, crumbId: bestCrumb.id });
        }
      } else {
        agent.eatingSec = 0;
        agent.eatTargetType = null;
        agent.eatTargetId = null;
      }
    } else {
      agent.eatingSec = 0;
      agent.eatTargetType = null;
      agent.eatTargetId = null;
      if (agent.peckUntil && now < agent.peckUntil && !agent.flapping) agent.anim = 'peck';
      else if (agent.flapping) agent.anim = 'fly';
      else if (moving) agent.anim = wantsSprint ? 'run' : 'walk';
      else agent.anim = 'idle';
    }

    // Smoke cover, UAV radar sweep, Jammer immunity & Safe-zone alert check
    const inSmoke = (room.pa.smokes || []).some(
      (s) => Math.hypot(agent.x - s.x, agent.z - s.z) <= s.r,
    );
    const isJammed = Boolean(agent.jamUntil && now < agent.jamUntil);

    if (inSmoke) {
      agent.uavAlertUntil = 0;
    } else if (room.pa.uav && room.pa.uav.phase === 'sweep' && !isJammed) {
      const u = room.pa.uav;
      if (
        Math.hypot(agent.x - u.x, agent.z - u.z) <= u.r &&
        !isUnderOverheadCover(room.pa.map, agent.x, agent.y, agent.z)
      ) {
        agent.uavAlertUntil = now + PA_PHYSICS.UAV_LINGER_MS;
      }
    }

    const zone = room.pa.safeZone;
    const zoneHit = Boolean(zone && zone.active && Math.hypot(agent.x - zone.x, agent.z - zone.z) >= zone.radius);
    if (zoneHit) {
      if (!agent.outsideZoneSince) agent.outsideZoneSince = now;
    } else {
      agent.outsideZoneSince = 0;
    }
    const zoneRevealed = zoneHit && !inSmoke && (
      PA_PHYSICS.SAFE_ZONE_GRACE_MS <= 0
        ? true
        : now - agent.outsideZoneSince >= PA_PHYSICS.SAFE_ZONE_GRACE_MS
    );
    const uavRevealed = Boolean(agent.uavAlertUntil && now < agent.uavAlertUntil && !inSmoke && !isJammed);
    agent.outsideZone = zoneRevealed;
    agent.alert = zoneRevealed || uavRevealed;
  }

  function stepSimulation(room, dt, now = Date.now()) {
    if (!room.pa || room.phase !== PA_PHASES.PLAYING) return;
    room.pa.lastTickAt = now;

    updateCrumbs(room, now);
    updateSafeZone(room, now);
    updateCratesAndEffects(room, now);
    updateUav(room, dt, now);

    for (const agent of Object.values(room.pa.agents)) {
      stepPlayerAgent(room, agent, dt, now);
    }

    for (const npc of room.pa.npcs) {
      tickNpc(npc, room.pa.map, dt, now, room.pa.panicUntil, room.pa.crumbs);
    }

    // Expire old fx
    if (room.pa.pendingFx.length > 0) {
      room.pa.pendingFx = room.pa.pendingFx.filter((f) => now - f.ts <= 900);
    }

    // Check timer expiry (for deterministic tests calling stepSimulation manually)
    if (room.pa.timerEndsAt && now >= room.pa.timerEndsAt && !room.pa.roundEnded) {
      if (room.pa.mode === PA_MODES.ELIMINATION) {
        enterSafeZoneOvertime(room);
      } else {
        handleTimeUp(room, now);
      }
    }
  }

  function handleRealtimeInput(room, playerId, payload = {}) {
    if (!room.pa || room.phase !== PA_PHASES.PLAYING) return { ok: false };
    const agent = room.pa.agents[playerId];
    if (!agent || !agent.alive) return { ok: false };
    const event = payload.event || 'pa:input';
    const data = payload.payload || payload;

    if (event === 'pa:input') {
      agent.input = {
        moveX: clamp(Number(data.moveX) || 0, -1, 1),
        moveZ: clamp(Number(data.moveZ) || 0, -1, 1),
        turn: clamp(Number(data.turn) || 0, -1, 1),
        pitchDelta: clamp(Number(data.pitchDelta) || 0, -3, 3),
        pitch: typeof data.pitch === 'number' ? clamp(data.pitch, PA_PHYSICS.MIN_PITCH, PA_PHYSICS.MAX_PITCH) : null,
        yaw: typeof data.yaw === 'number' ? normalizeAngle(data.yaw) : null,
        sprint: Boolean(data.sprint),
        fly: Boolean(data.fly),
        eat: Boolean(data.eat),
        scoping: Boolean(data.scoping),
        drawn: typeof data.drawn === 'boolean' ? data.drawn : null,
      };
      agent.lastInputAt = Date.now();
      return { ok: true };
    }

    if (event === 'pa:shoot') {
      return handleShoot(room, playerId, data);
    }
    return { ok: false };
  }

  function handlePickWeapon(room, playerId, payload = {}) {
    if (!room.pa || room.phase !== PA_PHASES.LOADOUT) {
      return { ok: false, error: 'Chỉ chọn vũ khí trong pha chuẩn bị.' };
    }
    const agent = room.pa.agents[playerId];
    if (!agent) return { ok: false, error: 'Không tìm thấy người chơi.' };
    const weaponId = String(payload.weaponId || '');
    if (!PA_WEAPON_IDS.includes(weaponId)) {
      return { ok: false, error: 'Vũ khí không hợp lệ.' };
    }
    const w = getWeapon(weaponId);
    agent.weaponId = weaponId;
    agent.ammo = w.magSize;
    agent.maxAmmo = w.magSize;
    onStateChange(room);
    return { ok: true };
  }

  function handleReload(room, playerId) {
    if (!room.pa || room.phase !== PA_PHASES.PLAYING) {
      return { ok: false, error: 'Không thể nạp đạn lúc này.' };
    }
    const agent = room.pa.agents[playerId];
    if (!agent || !agent.alive) return { ok: false, error: 'Bạn đã bị loại.' };
    const w = getWeapon(agent.weaponId);
    if (agent.ammo >= w.magSize) return { ok: false, error: 'Đạn đã đầy.' };
    const now = Date.now();
    if (agent.reloadingUntil && now < agent.reloadingUntil) {
      return { ok: false, error: 'Đang nạp đạn...' };
    }
    agent.reloadingUntil = now + w.reloadMs;
    return { ok: true };
  }

  function handleShoot(room, playerId, payload = {}, now = Date.now()) {
    if (!room.pa || room.phase !== PA_PHASES.PLAYING) {
      return { ok: false, error: 'Không trong trận đấu.' };
    }
    const shooter = room.pa.agents[playerId];
    if (!shooter || !shooter.alive) {
      return { ok: false, error: 'Bạn đã bị loại.' };
    }
    if (!shooter.drawn) {
      shooter.drawn = true;
      if (shooter.input) shooter.input.drawn = true;
    }
    if (shooter.gunLockedUntil && now < shooter.gunLockedUntil) {
      const sec = ((shooter.gunLockedUntil - now) / 1000).toFixed(1);
      return { ok: false, error: `Súng đang bị khóa (${sec}s) do bắn nhầm bồ câu thường!` };
    }
    if (shooter.reloadingUntil && now < shooter.reloadingUntil) {
      return { ok: false, error: 'Đang nạp đạn...' };
    }
    if (shooter.fireCooldownUntil && now < shooter.fireCooldownUntil) {
      return { ok: false, error: 'Đợi lên đạn...' };
    }
    if (shooter.ammo <= 0) {
      return { ok: false, error: 'Hết đạn! Hãy nạp đạn.' };
    }

    // Use provided aim yaw/pitch if valid (syncs tightly with crosshair), else authoritative
    const yaw = typeof payload.yaw === 'number' && Number.isFinite(payload.yaw) ? normalizeAngle(payload.yaw) : shooter.yaw;
    const pitch = typeof payload.pitch === 'number' && Number.isFinite(payload.pitch) ? clamp(payload.pitch, PA_PHYSICS.MIN_PITCH, PA_PHYSICS.MAX_PITCH) : shooter.pitch;
    shooter.yaw = yaw;
    shooter.bodyYaw = yaw;
    shooter.pitch = pitch;
    shooter.headYaw = yaw;
    shooter.headPitch = clamp(pitch, -PA_PHYSICS.MAX_HEAD_PITCH, PA_PHYSICS.MAX_HEAD_PITCH);
    shooter.headTrackingCamera = true;
    shooter.lastCamYaw = yaw;
    shooter.lastCamPitch = pitch;

    const w = getWeapon(shooter.weaponId);
    shooter.ammo -= 1;
    shooter.fireCooldownUntil = now + w.cooldownMs;
    if (shooter.ammo === 0) {
      shooter.reloadingUntil = now + w.reloadMs;
    }

    const origin = {
      x: shooter.x,
      y: shooter.y + PA_PHYSICS.EYE_HEIGHT,
      z: shooter.z,
    };

    const hitResults = [];
    const damageByPlayer = new Map();
    const hitNpcs = new Set();

    for (let i = 0; i < w.pellets; i += 1) {
      const spreadYaw = w.pellets > 1 ? ((i - (w.pellets - 1) / 2) * w.spread * 0.65) : 0;
      const spreadPitch = w.pellets > 1 ? ((i % 2 === 0 ? 1 : -1) * w.spread * 0.35 * (i === 2 ? 0 : 1)) : 0;
      const dir = buildLookDir(yaw + spreadYaw, pitch + spreadPitch);
      const wallDist = raycastWorld(room.pa.map, origin, dir, w.range);
      const maxDist = wallDist !== null ? wallDist : w.range;

      let closestHit = null;
      let closestDist = maxDist;

      // Test other alive player agents
      for (const target of Object.values(room.pa.agents)) {
        if (!target.alive || target.playerId === shooter.playerId) continue;
        const center = { x: target.x, y: target.y + 0.32, z: target.z };
        const t = raySphereHit(origin, dir, center, PA_PHYSICS.HIT_SPHERE_RADIUS, closestDist);
        if (t !== null && t < closestDist) {
          closestDist = t;
          closestHit = { kind: 'player', entity: target, dist: t };
        }
      }

      // Test alive NPC pigeons
      for (const npc of room.pa.npcs) {
        if (!npc.alive) continue;
        const center = { x: npc.x, y: npc.y + 0.32, z: npc.z };
        const t = raySphereHit(origin, dir, center, PA_PHYSICS.HIT_SPHERE_RADIUS, closestDist);
        if (t !== null && t < closestDist) {
          closestDist = t;
          closestHit = { kind: 'npc', entity: npc, dist: t };
        }
      }

      const endPoint = {
        x: origin.x + dir.x * closestDist,
        y: origin.y + dir.y * closestDist,
        z: origin.z + dir.z * closestDist,
      };

      pushFx(room, {
        type: 'tracer',
        weaponId: w.id,
        color: w.tracerColor,
        sx: origin.x,
        sy: origin.y,
        sz: origin.z,
        ex: endPoint.x,
        ey: endPoint.y,
        ez: endPoint.z,
        durationMs: w.tracerMs,
      });

      if (closestHit) {
        if (closestHit.kind === 'player') {
          const dmg = closestHit.dist <= w.closeRange ? w.closeDamage : w.damage;
          const prev = damageByPlayer.get(closestHit.entity.playerId) || 0;
          // Shotgun pellets cap total damage at closeDamage (2 HP) so 1 close blast eliminates cleanly
          damageByPlayer.set(closestHit.entity.playerId, Math.min(w.closeDamage, Math.max(prev, dmg)));
          hitResults.push({ kind: 'player', dist: closestHit.dist });
          pushFx(room, { type: 'feather_burst', x: endPoint.x, y: endPoint.y, z: endPoint.z, big: true });
        } else {
          hitNpcs.add(closestHit.entity);
          hitResults.push({ kind: 'npc', dist: closestHit.dist });
          pushFx(room, { type: 'feather_burst', x: endPoint.x, y: endPoint.y, z: endPoint.z, big: true });
        }
      }
    }

    // Apply player agent hits (Shield blocks 1 incoming shot completely!)
    let eliminatedAny = false;
    let blockedAny = false;
    for (const [targetId, dmg] of damageByPlayer.entries()) {
      const target = room.pa.agents[targetId];
      if (!target || !target.alive) continue;
      if (target.shieldUntil && now < target.shieldUntil) {
        target.shieldUntil = 0;
        blockedAny = true;
        pushFx(room, { type: 'shield_break', x: target.x, y: target.y + 0.35, z: target.z });
        pushLog(room, '🛡️ Khiên Lông Thép của một điệp viên đã chặn đứng phát bắn!');
        continue;
      }
      target.hp = Math.max(0, target.hp - dmg);
      if (target.hp <= 0) {
        target.alive = false;
        target.drawn = false;
        target.scoping = false;
        shooter.kills += 1;
        shooter.roundKills += 1;
        if (room.pa.mode === PA_MODES.POINTS_3R) {
          shooter.score += PA_PHYSICS.POINTS_KILL;
        }
        eliminatedAny = true;
        pushLog(room, `💥 Một điệp viên đã bị bắn hạ! (Còn ${Object.values(room.pa.agents).filter((a) => a.alive).length} người)`);
      }
    }

    // Apply NPC friendly-fire mechanic (USER RULE: 0 HP lost, ALL NPCs fly up 4s, shooter gun locked 5s!)
    if (hitNpcs.size > 0) {
      for (const npc of hitNpcs) {
        npc.alive = false;
        npc.respawnAt = now + PA_PHYSICS.NPC_RESPAWN_MS;
      }
      shooter.npcHits += 1;
      shooter.gunLockedUntil = now + PA_PHYSICS.NPC_GUN_LOCK_MS;
      room.pa.panicUntil = now + PA_PHYSICS.NPC_PANIC_MS;
      // Trigger immediate panic state for NPCs right away
      for (const npc of room.pa.npcs) {
        if (npc.alive) {
          npc.aiState = 'panic_fly';
          npc.flapping = true;
          npc.vy = PA_PHYSICS.FLY_ASCEND_VEL;
          npc.grounded = false;
        }
      }
      pushFx(room, { type: 'flock_panic', durationMs: PA_PHYSICS.NPC_PANIC_MS });
      pushLog(room, '🕊️ Có điệp viên bắn nhầm bồ câu thường! Cả đàn hoảng loạn bay lên trong 4 giây — ai còn dưới đất sẽ lộ vị trí!');
      onStateChange(room);
    } else if (eliminatedAny || blockedAny) {
      onStateChange(room);
    }

    if (eliminatedAny) {
      checkVictoryCondition(room, now);
    }

    return {
      ok: true,
      hitPlayer: damageByPlayer.size > 0,
      blockedByShield: blockedAny,
      hitNpc: hitNpcs.size > 0,
      ammo: shooter.ammo,
      gunLockedUntil: shooter.gunLockedUntil,
      panicUntil: room.pa.panicUntil,
      hits: hitResults.length,
    };
  }

  function handleChat(room, playerId, payload = {}) {
    if (!room.pa) return { ok: false, error: 'Chưa vào trận.' };
    const agent = room.pa.agents[playerId];
    if (!agent) return { ok: false, error: 'Không tìm thấy người chơi.' };
    const text = String(payload.text || '').trim().slice(0, 180);
    if (!text) return { ok: false, error: 'Tin nhắn rỗng.' };
    room.pa.chats.push({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      playerId,
      name: agent.name,
      text,
      ts: Date.now(),
    });
    if (room.pa.chats.length > 50) room.pa.chats.shift();
    onStateChange(room);
    return { ok: true };
  }

  function handleHostEndGame(room, playerId) {
    if (room.hostId !== playerId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được kết thúc ván sớm.' };
    }
    if (!room.pa || room.phase === PA_PHASES.LOBBY) {
      return { ok: false, error: 'Ván đấu chưa bắt đầu.' };
    }
    const board = getScoreboard(room);
    const winners = board.length > 0 ? [board[0].playerId] : [];
    finishMatch(room, winners, 'Chủ phòng đã kết thúc ván đấu.');
    return { ok: true };
  }

  function handleEat(room, playerId, now = Date.now()) {
    if (!room.pa || room.phase !== PA_PHASES.PLAYING) {
      return { ok: false, error: 'Không trong trận đấu.' };
    }
    const agent = room.pa.agents[playerId];
    if (!agent || !agent.alive) {
      return { ok: false, error: 'Bạn đã bị loại.' };
    }
    if (!agent.grounded && agent.flapping) {
      return { ok: false, error: 'Hãy đáp đất trước khi mổ bánh.' };
    }
    // If holding an item and standing near a mystery crate, swap for a new random item!
    if (agent.itemId && Array.isArray(room.pa.crates) && room.pa.crates.length > 0) {
      let bestCrateIdx = -1;
      let bestCrateDist = PA_PHYSICS.CRATE_SWAP_RADIUS;
      for (let i = 0; i < room.pa.crates.length; i += 1) {
        const cr = room.pa.crates[i];
        const d = dist3(agent.x, agent.y, agent.z, cr.x, cr.y, cr.z);
        if (d <= bestCrateDist) {
          bestCrateDist = d;
          bestCrateIdx = i;
        }
      }
      if (bestCrateIdx !== -1) {
        room.pa.crates.splice(bestCrateIdx, 1);
        room.pa.cratesVersion = (room.pa.cratesVersion || 1) + 1;
        agent.itemId = pickRandomItemId(agent.itemId);
        agent.nearCrateId = null;
        pushFx(room, { type: 'crate_pickup', itemId: agent.itemId, forPlayerId: agent.playerId });
        if (typeof onRealtimeTick === 'function') {
          onRealtimeTick(room, (viewerId) => buildRealtimeSnapshot(room, viewerId));
        }
        return { ok: true, swappedItemId: agent.itemId };
      }
    }

    agent.peckUntil = now + 450;
    agent.anim = 'peck';

    // Check closest active breadcrumb within eat radius
    let bestIdx = -1;
    let bestDist = PA_PHYSICS.CRUMB_EAT_RADIUS;
    for (let i = 0; i < room.pa.crumbs.length; i += 1) {
      const c = room.pa.crumbs[i];
      if (!c.active) continue;
      const d = dist3(agent.x, agent.y, agent.z, c.x, c.y, c.z);
      if (d <= bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }

    if (bestIdx !== -1) {
      const [eaten] = room.pa.crumbs.splice(bestIdx, 1);
      eaten.active = false;
      room.pa.crumbsVersion = (room.pa.crumbsVersion || 1) + 1;
      agent.stamina = Math.min(PA_PHYSICS.MAX_STAMINA, agent.stamina + PA_PHYSICS.CRUMB_STAMINA_GAIN);
      agent.nearCrumbId = null;
      pushFx(room, { type: 'crumb_eat', x: eaten.x, y: eaten.y, z: eaten.z, crumbId: eaten.id });
      if (typeof onRealtimeTick === 'function') {
        onRealtimeTick(room, (viewerId) => buildRealtimeSnapshot(room, viewerId));
      }
      return { ok: true, ateCrumbId: eaten.id, stamina: Math.round(agent.stamina), x: eaten.x, y: eaten.y, z: eaten.z };
    }

    return { ok: true, ateCrumbId: null, stamina: Math.round(agent.stamina) };
  }

  function handleUseItem(room, playerId, now = Date.now()) {
    if (!room.pa || room.phase !== PA_PHASES.PLAYING) {
      return { ok: false, error: 'Không trong trận đấu.' };
    }
    const agent = room.pa.agents[playerId];
    if (!agent || !agent.alive) {
      return { ok: false, error: 'Bạn đã bị loại.' };
    }
    const usedId = agent.itemId;
    if (!usedId || !PA_ITEMS[usedId]) {
      return { ok: false, error: 'Bạn chưa có vật phẩm nào.' };
    }
    agent.itemId = null;
    const pa = room.pa;

    if (usedId === 'shield') {
      agent.shieldUntil = now + PA_PHYSICS.SHIELD_DURATION_MS;
      pushFx(room, { type: 'shield_on', forPlayerId: playerId });
    } else if (usedId === 'whistle') {
      pa.panicUntil = now + PA_PHYSICS.NPC_PANIC_MS;
      for (const npc of pa.npcs) {
        if (npc.alive) {
          npc.aiState = 'panic_fly';
          npc.flapping = true;
          npc.vy = PA_PHYSICS.FLY_ASCEND_VEL;
          npc.grounded = false;
        }
      }
      pushFx(room, { type: 'flock_panic', durationMs: PA_PHYSICS.NPC_PANIC_MS });
      pushLog(room, '📢 Có điệp viên thổi Còi Loạn Đàn! Toàn đàn bồ câu bay lên 4 giây!');
      onStateChange(room);
    } else if (usedId === 'smoke') {
      pa.smokes.push({
        id: `sm_${nextEffectSeq += 1}`,
        x: round2(agent.x),
        y: round2(agent.y),
        z: round2(agent.z),
        r: PA_PHYSICS.SMOKE_RADIUS,
        expiresAt: now + PA_PHYSICS.SMOKE_DURATION_MS,
      });
      pushFx(room, { type: 'smoke_deploy', x: agent.x, y: agent.y, z: agent.z });
    } else if (usedId === 'turbo') {
      agent.stamina = PA_PHYSICS.MAX_STAMINA;
      agent.turboUntil = now + PA_PHYSICS.TURBO_DURATION_MS;
      pushFx(room, { type: 'turbo_on', forPlayerId: playerId });
    } else if (usedId === 'decoy') {
      pa.decoys.push({
        id: `dc_${nextEffectSeq += 1}`,
        x: round2(agent.x),
        z: round2(agent.z),
        expiresAt: now + PA_PHYSICS.DECOY_DURATION_MS,
      });
      agent.jamUntil = now + PA_PHYSICS.DECOY_DURATION_MS;
      agent.uavAlertUntil = 0;
      pushFx(room, { type: 'decoy_deploy', x: agent.x, y: agent.y, z: agent.z, forPlayerId: playerId });
    } else if (usedId === 'radar') {
      agent.radarUntil = now + PA_PHYSICS.RADAR_DURATION_MS;
      pushFx(room, { type: 'radar_pulse', x: agent.x, y: agent.y, z: agent.z, r: PA_PHYSICS.RADAR_RADIUS, forPlayerId: playerId });
    }

    if (typeof onRealtimeTick === 'function') {
      onRealtimeTick(room, (viewerId) => buildRealtimeSnapshot(room, viewerId));
    }
    return { ok: true, usedItemId: usedId };
  }

  function handleEvent(room, playerId, eventName, payload = {}) {
    if (eventName === 'pa:pickWeapon') return handlePickWeapon(room, playerId, payload);
    if (eventName === 'pa:shoot') return handleShoot(room, playerId, payload);
    if (eventName === 'pa:eat') return handleEat(room, playerId);
    if (eventName === 'pa:useItem') return handleUseItem(room, playerId);
    if (eventName === 'pa:reload') return handleReload(room, playerId);
    if (eventName === 'pa:chat') return handleChat(room, playerId, payload);
    if (eventName === 'pa:hostEndGame') return handleHostEndGame(room, playerId);
    return { ok: false, error: `Sự kiện "${eventName}" chưa được hỗ trợ.` };
  }

  function getScoreboard(room) {
    if (!room.pa) return [];
    return Object.values(room.pa.agents)
      .map((a) => ({
        playerId: a.playerId,
        name: a.name,
        alive: a.alive,
        hp: a.hp,
        kills: a.kills,
        npcHits: a.npcHits,
        completedMissions: a.completedMissions,
        score: room.pa.mode === PA_MODES.POINTS_3R ? a.score : a.kills * 10 + (a.alive ? 5 : 0) + a.completedMissions * 8,
      }))
      .sort((a, b) => b.score - a.score || b.kills - a.kills || a.npcHits - b.npcHits);
  }

  /**
   * STRICT ANTI-CHEAT compact realtime snapshot (~80% smaller bandwidth):
   * - Every bird (player OR NPC) is encoded as a compact 10-tuple:
   *   [id, x, y, z, yaw, pitch, animCode, wpCode, flags, bodyYaw]
   *   ZERO playerId, ZERO name, ZERO isNpc!
   * - `wpCode` is non-zero ONLY while the bird has drawn its weapon.
   * - `crumbs` is delta-encoded via `crumbsVersion` (omitted when unchanged!).
   */
  function buildRealtimeSnapshot(room, viewerPlayerId) {
    if (!room.pa) return null;
    const pa = room.pa;
    const now = Date.now();
    const birds = [];

    for (const a of Object.values(pa.agents)) {
      if (!a.alive) continue;
      const flags = (a.flapping ? 1 : 0) | (a.alert ? 2 : 0);
      birds.push([
        a.eid,
        round2(a.x),
        round2(a.y),
        round2(a.z),
        round2(typeof a.headYaw === 'number' ? a.headYaw : a.yaw),
        round2(typeof a.headPitch === 'number' ? a.headPitch : a.pitch),
        ANIM_CODE[a.anim] || 0,
        a.drawn ? (WP_CODE[a.weaponId] || 1) : 0,
        flags,
        round2(typeof a.bodyYaw === 'number' ? a.bodyYaw : a.yaw),
      ]);
    }
    for (const npc of pa.npcs) {
      if (!npc.alive) continue;
      const flags = npc.flapping ? 1 : 0;
      birds.push([
        npc.eid,
        round2(npc.x),
        round2(npc.y),
        round2(npc.z),
        round2(npc.yaw),
        round2(npc.pitch || 0),
        ANIM_CODE[npc.anim] || 0,
        0,
        flags,
        round2(typeof npc.bodyYaw === 'number' ? npc.bodyYaw : npc.yaw),
      ]);
    }
    // Sort by anonymous eid so array order NEVER reveals players vs NPCs
    birds.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

    const meAgent = pa.agents[viewerPlayerId] || null;
    const me = meAgent
      ? {
          eid: meAgent.eid,
          alive: meAgent.alive,
          hp: meAgent.hp,
          maxHp: meAgent.maxHp,
          stamina: Math.round(meAgent.stamina),
          maxStamina: meAgent.maxStamina,
          weaponId: meAgent.weaponId,
          drawn: meAgent.drawn,
          ammo: meAgent.ammo,
          maxAmmo: meAgent.maxAmmo,
          kills: meAgent.kills || 0,
          reloadingUntil: meAgent.reloadingUntil,
          ...(meAgent.reloadingUntil && now < meAgent.reloadingUntil
            ? { reloadingDurationMs: getWeapon(meAgent.weaponId).reloadMs }
            : {}),
          gunLockedUntil: meAgent.gunLockedUntil,
          scoping: meAgent.scoping,
          eatingProgress:
            meAgent.eatTargetType === 'mission'
              ? clamp(meAgent.eatingSec / PA_PHYSICS.MISSION_EAT_SEC, 0, 1)
              : meAgent.eatTargetType === 'crumb'
              ? clamp(meAgent.eatingSec / PA_PHYSICS.CRUMB_EAT_SEC, 0, 1)
              : 0,
          nearCrumbId: meAgent.nearCrumbId,
          nearMissionId: meAgent.nearMissionId,
          outsideZone: Boolean(meAgent.outsideZone),
          item: meAgent.itemId || null,
          skillSlots: [
            meAgent.itemId ? { id: meAgent.itemId, charges: 1 } : null,
            meAgent.extraSkillId ? { id: meAgent.extraSkillId, charges: meAgent.extraSkillCharges || 1 } : null,
          ],
          ...(meAgent.nearCrateId ? { nearCrate: true } : {}),
          ...(meAgent.shieldUntil > now ? { shieldMs: meAgent.shieldUntil - now } : {}),
          ...(meAgent.turboUntil > now ? { turboMs: meAgent.turboUntil - now } : {}),
          ...(meAgent.jamUntil > now ? { jamMs: meAgent.jamUntil - now } : {}),
          ...(meAgent.radarUntil > now ? { radarMs: meAgent.radarUntil - now } : {}),
          ...(meAgent.uavAlertUntil > now ? { uavScanned: true } : {}),
          completedMissions: meAgent.completedMissions,
          missionSpots: meAgent.missionSpots.map((m) => ({
            id: m.id,
            label: m.label,
            x: round2(m.x),
            y: round2(m.y),
            z: round2(m.z),
            done: m.done,
          })),
        }
      : null;

    const fx = pa.pendingFx
      .filter((f) => !f.forPlayerId || f.forPlayerId === viewerPlayerId)
      .map((f) => {
        const out = { ...f };
        if (typeof out.x === 'number') out.x = round2(out.x);
        if (typeof out.y === 'number') out.y = round2(out.y);
        if (typeof out.z === 'number') out.z = round2(out.z);
        if (typeof out.sx === 'number') out.sx = round2(out.sx);
        if (typeof out.sy === 'number') out.sy = round2(out.sy);
        if (typeof out.sz === 'number') out.sz = round2(out.sz);
        if (typeof out.ex === 'number') out.ex = round2(out.ex);
        if (typeof out.ey === 'number') out.ey = round2(out.ey);
        if (typeof out.ez === 'number') out.ez = round2(out.ez);
        return out;
      });

    const snapshot = {
      t: now,
      mapId: pa.mapId,
      mode: pa.mode,
      round: pa.round,
      totalRounds: pa.totalRounds,
      aliveCount: Object.values(pa.agents).filter((a) => a.alive).length,
      totalPlayers: room.players.length,
      panicRemainingMs: Math.max(0, (pa.panicUntil || 0) - now),
      safeZone: pa.safeZone,
      birds,
      me,
      fx,
      timerEndsAt: pa.timerEndsAt || null,
    };

    const curCrumbsVer = pa.crumbsVersion || 1;
    if (!meAgent || meAgent.lastSentCrumbsVersion !== curCrumbsVer) {
      snapshot.crumbs = pa.crumbs
        .filter((c) => c.active)
        .map((c) => [c.id, round2(c.x), round2(c.y), round2(c.z)]);
      if (meAgent) {
        meAgent.lastSentCrumbsVersion = curCrumbsVer;
      }
    }

    const curCratesVer = pa.cratesVersion || 1;
    if (!meAgent || meAgent.lastSentCratesVersion !== curCratesVer) {
      snapshot.crates = (pa.crates || []).map((c) => [c.id, round2(c.x), round2(c.y), round2(c.z)]);
      if (meAgent) {
        meAgent.lastSentCratesVersion = curCratesVer;
      }
    }

    if (pa.uav) {
      snapshot.uav = {
        ph: pa.uav.phase,
        x: pa.uav.x,
        z: pa.uav.z,
        sx: pa.uav.sx,
        sz: pa.uav.sz,
        ex: pa.uav.ex,
        ez: pa.uav.ez,
        yaw: pa.uav.yaw,
        r: pa.uav.r,
      };
    }

    if (pa.smokes && pa.smokes.length > 0) {
      snapshot.smokes = pa.smokes.map((s) => [s.id, s.x, s.y, s.z, s.r]);
    }

    if (pa.decoys && pa.decoys.length > 0) {
      snapshot.decoys = pa.decoys.map((d) => [d.x, d.z]);
    }

    if (meAgent && meAgent.alive && meAgent.radarUntil > now) {
      let nearest = null;
      let nearestDist = PA_PHYSICS.RADAR_RADIUS;
      for (const other of Object.values(pa.agents)) {
        if (!other.alive || other.playerId === viewerPlayerId) continue;
        const hiddenInSmoke = (pa.smokes || []).some(
          (s) => Math.hypot(other.x - s.x, other.z - s.z) <= s.r,
        );
        if (hiddenInSmoke) continue;
        const d = Math.hypot(other.x - meAgent.x, other.z - meAgent.z);
        if (d <= nearestDist) {
          nearestDist = d;
          nearest = other;
        }
      }
      snapshot.radarHits = nearest ? [[round2(nearest.x), round2(nearest.z)]] : [];
    }

    return snapshot;
  }

  function sanitizeStateForPlayer(room, viewerPlayerId) {
    const cfg = sanitizeLobbyConfig(room);
    const pa = room.pa;
    const meAgent = pa ? pa.agents[viewerPlayerId] : null;
    if (meAgent) {
      // Force full crumbs & crates resync on next realtime frame after state push / reconnect
      meAgent.lastSentCrumbsVersion = -1;
      meAgent.lastSentCratesVersion = -1;
    }
    return {
      gameType: 'pigeon-agents',
      code: room.code,
      hostId: room.hostId,
      myPlayerId: viewerPlayerId,
      phase: room.phase,
      timerEndsAt: pa ? pa.timerEndsAt || null : null,
      serverNow: Date.now(),
      paConfig: cfg,
      players: room.players.map((p) => {
        const a = pa ? pa.agents[p.id] : null;
        return {
          id: p.id,
          name: p.name,
          alive: a ? a.alive : true,
          connected: p.connected,
          isHost: p.id === room.hostId,
          isSelf: p.id === viewerPlayerId,
          score: a ? a.score : 0,
          kills: a ? a.kills : 0,
          // NEVER reveal opponent's secret weapon choice or mission locations in-game
          weaponId: p.id === viewerPlayerId && a ? a.weaponId : null,
        };
      }),
      pa: pa
        ? {
            mode: pa.mode,
            mapId: pa.mapId,
            round: pa.round,
            totalRounds: pa.totalRounds,
            aliveCount: Object.values(pa.agents).filter((a) => a.alive).length,
            panicRemainingMs: Math.max(0, (pa.panicUntil || 0) - Date.now()),
            myWeaponId: meAgent ? meAgent.weaponId : 'pistol',
            myAlive: meAgent ? meAgent.alive : true,
            myHp: meAgent ? meAgent.hp : PA_PHYSICS.MAX_HP,
            myCompletedMissions: meAgent ? meAgent.completedMissions : 0,
            weapons: PA_WEAPONS,
            winnerIds: pa.winnerIds || [],
            winReason: pa.winReason || '',
            roundSummary: pa.roundSummary || null,
            scoreboard:
              room.phase === PA_PHASES.GAME_OVER || room.phase === PA_PHASES.ROUND_END
                ? getScoreboard(room)
                : [],
            logs: pa.logs.slice(0, 20),
            chats: pa.chats.slice(-30),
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
    handleShoot,
    handleEat,
    handleUseItem,
    updateCrumbs,
    updateUav,
    updateCratesAndEffects,
    stepSimulation,
    buildRealtimeSnapshot,
    sanitizeLobbyConfig,
    sanitizeStateForPlayer,
    stopTimers,
  };
}

module.exports = { createPigeonAgentsEngine };
