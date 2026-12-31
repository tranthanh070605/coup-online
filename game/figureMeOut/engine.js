'use strict';

const {
  FMO_PHASES,
  FMO_MODES,
  FMO_UTILITIES,
  FMO_STANCES,
  FMO_CRATE_LOOT,
  FMO_PHYSICS,
  FMO_FLAGS,
  FMO_DEFAULT_CONFIG,
  sanitizeConfig,
  generateUniqueCode,
} = require('./rules');
const { getMap, getGroundHeightAt, resolveMovement, raycastWorld } = require('../../public/games/figureMeOutMaps');
const { createBotProfiles, tickBots } = require('./ai');

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

function shuffle(arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function pickSafeZoneCenter(map) {
  const margin = 7;
  const hw = map.width / 2 - margin;
  const hd = map.depth / 2 - margin;
  const waypoints = map.waypoints || [];
  if (waypoints.length > 0 && Math.random() < 0.75) {
    const wp = waypoints[Math.floor(Math.random() * waypoints.length)];
    return {
      x: round2(clamp(wp.x, -hw, hw)),
      z: round2(clamp(wp.z, -hd, hd)),
    };
  }
  return {
    x: round2((Math.random() * 2 - 1) * hw * 0.6),
    z: round2((Math.random() * 2 - 1) * hd * 0.6),
  };
}

function createFigureMeOutEngine(onStateChange = () => {}, timersOverride = {}, onRealtimeTick = () => {}) {
  const countdownMs = Number(timersOverride.countdownMs) > 0 ? Number(timersOverride.countdownMs) : FMO_PHYSICS.COUNTDOWN_MS;
  const roundEndMs = Number(timersOverride.roundEndMs) > 0 ? Number(timersOverride.roundEndMs) : FMO_PHYSICS.ROUND_END_MS;
  const tickMs = Math.max(20, Math.round(1000 / FMO_PHYSICS.TICK_HZ));
  const disableAutoLoop = Boolean(timersOverride.disableAutoLoop);

  function getTimers(room) {
    if (!room.fmoTimers) {
      room.fmoTimers = { interval: null, phaseTimeout: null };
    }
    return room.fmoTimers;
  }

  function stopTimers(room) {
    if (!room || !room.fmoTimers) return;
    if (room.fmoTimers.interval) {
      clearInterval(room.fmoTimers.interval);
      room.fmoTimers.interval = null;
    }
    if (room.fmoTimers.phaseTimeout) {
      clearTimeout(room.fmoTimers.phaseTimeout);
      room.fmoTimers.phaseTimeout = null;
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

  function pushFx(room, item) {
    if (!room.fmo) return;
    room.fmo.nextFxId += 1;
    room.fmo.pendingFx.push({
      id: room.fmo.nextFxId,
      ...item,
      ts: Date.now(),
    });
    if (room.fmo.pendingFx.length > 40) {
      room.fmo.pendingFx.splice(0, room.fmo.pendingFx.length - 40);
    }
  }

  function pushKillFeed(room, entry) {
    if (!room.fmo) return;
    room.fmo.killFeed.unshift({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ts: Date.now(),
      ...entry,
    });
    if (room.fmo.killFeed.length > 10) room.fmo.killFeed.length = 10;
  }

  function initRoom(room) {
    room.fmoConfig = sanitizeConfig({}, FMO_DEFAULT_CONFIG);
    room.fmo = null;
    getTimers(room);
  }

  function destroyRoom(room) {
    stopTimers(room);
  }

  function sanitizeLobbyConfig(room) {
    return sanitizeConfig(room.fmoConfig || FMO_DEFAULT_CONFIG, FMO_DEFAULT_CONFIG);
  }

  function updateConfig(room, requesterId, patch = {}) {
    if (room.phase !== FMO_PHASES.LOBBY) {
      return { ok: false, error: 'Chỉ chỉnh cấu hình được khi đang ở sảnh chờ.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được chỉnh cấu hình.' };
    }
    room.fmoConfig = sanitizeConfig(patch, room.fmoConfig);
    return { ok: true };
  }

  function collectUsedCodes(room, excludeId = null) {
    const used = new Set();
    if (!room.fmo) return used;
    for (const e of Object.values(room.fmo.entities)) {
      if (e.id === excludeId) continue;
      if (e.code) used.add(e.code);
    }
    return used;
  }

  function assignUniqueCode(room, entity) {
    const digitCount = (room.fmoConfig && room.fmoConfig.digitCount) || 4;
    const used = collectUsedCodes(room, entity.id);
    if (entity.code) used.add(entity.code); // Avoid assigning same code on reroll/respawn
    entity.code = generateUniqueCode(digitCount, used);
    return entity.code;
  }

  function createEntityBase(profile, spawn, team, code) {
    return {
      id: profile.id,
      name: profile.name,
      avatarId: profile.avatarId || 'bear',
      isBot: Boolean(profile.isBot),
      team,
      code,
      alive: true,
      x: spawn.x,
      y: spawn.y || 0,
      z: spawn.z,
      vy: 0,
      yaw: spawn.yaw || 0,
      pitch: 0,
      grounded: true,
      stance: FMO_STANCES.STAND,
      crouch: false,
      prone: false,
      sprinting: false,
      zooming: false,
      stamina: FMO_PHYSICS.STAMINA_MAX,
      staminaRegenAfter: 0,
      smokeCount: FMO_PHYSICS.START_SMOKE,
      flashCount: FMO_PHYSICS.START_FLASH,
      utility: null,
      cameraCdUntil: 0,
      typeLockUntil: 0,
      exposedUntil: 0,
      visorUntil: 0,
      blindUntil: 0,
      blindStrength: 0,
      zoneHp: 100,
      outOfZone: false,
      respawnAt: 0,
      wallCampSec: 0,
      lastCampAnchorX: spawn.x,
      lastCampAnchorZ: spawn.z,
      forceSpinUntil: 0,
      forcedYaw: spawn.yaw || 0,
      input: { moveX: 0, moveZ: 0, yaw: spawn.yaw || 0, pitch: 0, sprint: false, stance: FMO_STANCES.STAND, crouch: false, prone: false, jump: false, zooming: false, worldMove: false },
      ai: null,
    };
  }

  function ensureScoreEntry(fmo, id, name, avatarId, isBot, team) {
    if (!fmo.scores[id]) {
      fmo.scores[id] = {
        id,
        name,
        avatarId,
        isBot,
        team,
        score: 0,
        kills: 0,
        deaths: 0,
        roundWins: 0,
        wrongGuesses: 0,
        photosTaken: 0,
      };
    } else {
      fmo.scores[id].team = team;
    }
    return fmo.scores[id];
  }

  function setupRoundEntities(room, isFirstRound) {
    const fmo = room.fmo;
    const cfg = room.fmoConfig;
    const map = getMap(cfg.mapId);
    const spawns = shuffle(map.spawns || [{ x: 0, y: 0, z: 0, yaw: 0 }]);

    const profiles = [];
    for (const p of room.players) {
      profiles.push({ id: p.id, name: p.name, avatarId: p.avatarId || 'bear', isBot: false });
    }

    const botList = fmo.bots || [];
    for (const b of botList) {
      profiles.push(b);
    }

    const teamMap = {};
    if (cfg.mode === FMO_MODES.TEAM) {
      const order = isFirstRound ? shuffle(profiles.map((p) => p.id)) : profiles.map((p) => p.id);
      order.forEach((id, idx) => {
        const prev = fmo.entities && fmo.entities[id];
        teamMap[id] = !isFirstRound && prev ? prev.team : (idx % 2 === 0 ? 1 : 2);
      });
    } else {
      profiles.forEach((p) => { teamMap[p.id] = 0; });
    }

    const usedCodes = new Set();
    const entities = {};
    profiles.forEach((profile, idx) => {
      const spawn = spawns[idx % spawns.length];
      const code = generateUniqueCode(cfg.digitCount, usedCodes);
      usedCodes.add(code);
      const team = teamMap[profile.id] || 0;
      entities[profile.id] = createEntityBase(profile, spawn, team, code);
      ensureScoreEntry(fmo, profile.id, profile.name, profile.avatarId, profile.isBot, team);
    });

    fmo.entities = entities;
    fmo.smokes = [];
    fmo.grenades = [];
    fmo.crates = [];
    fmo.zone = {
      active: false,
      x: 0,
      z: 0,
      radius: FMO_PHYSICS.ZONE_INITIAL_RADIUS,
      startRadius: FMO_PHYSICS.ZONE_INITIAL_RADIUS,
      activatedAt: 0,
      overtime: false,
    };
    fmo.roundSummary = null;
    fmo.nextCrateAt = Date.now() + FMO_PHYSICS.CRATE_FIRST_MS;
    fmo.killFeed = [];

    // Pre-spawn visible ground pickups (Smoke/Flash/Visor/Reroll) right at round start
    for (let i = 0; i < FMO_PHYSICS.START_GROUND_PICKUPS; i += 1) {
      spawnSupplyCrate(room, map);
    }
  }

  function startRealtimeLoop(room) {
    if (disableAutoLoop) return;
    const timers = getTimers(room);
    if (timers.interval) clearInterval(timers.interval);
    timers.interval = setInterval(() => {
      if (!room.fmo) {
        stopTimers(room);
        return;
      }
      const now = Date.now();
      const dt = Math.min(0.12, Math.max(0.01, (now - room.fmo.lastTickAt) / 1000));
      room.fmo.lastTickAt = now;

      if (room.phase === FMO_PHASES.PLAYING) {
        stepSimulation(room, dt, now);
      }

      if (room.phase === FMO_PHASES.COUNTDOWN || room.phase === FMO_PHASES.PLAYING || room.phase === FMO_PHASES.ROUND_END) {
        onRealtimeTick(room, (viewerId) => buildRealtimeSnapshot(room, viewerId));
      }
    }, tickMs);
    if (typeof timers.interval.unref === 'function') timers.interval.unref();
  }

  function startRound(room, roundNum, isFirstRound = false) {
    const now = Date.now();
    room.fmo.round = roundNum;
    setupRoundEntities(room, isFirstRound);
    room.phase = FMO_PHASES.COUNTDOWN;
    room.fmo.timerEndsAt = now + countdownMs;
    room.fmo.roundStartedAt = now + countdownMs;
    room.fmo.lastTickAt = now;

    if (!disableAutoLoop) {
      startRealtimeLoop(room);
      schedulePhase(room, countdownMs, () => {
        if (!room.fmo || room.phase !== FMO_PHASES.COUNTDOWN) return;
        const t = Date.now();
        room.phase = FMO_PHASES.PLAYING;
        room.fmo.roundStartedAt = t;
        room.fmo.timerEndsAt = t + room.fmoConfig.roundDurationSec * 1000;
        room.fmo.nextCrateAt = t + FMO_PHYSICS.CRATE_FIRST_MS;
        room.fmo.lastTickAt = t;
        onStateChange(room);
      });
    }
  }

  function startGame(room, requesterId) {
    if (room.phase !== FMO_PHASES.LOBBY) {
      return { ok: false, error: 'Trận đấu đã bắt đầu rồi.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được bắt đầu trận.' };
    }
    if (room.players.length < FMO_PHYSICS.MIN_PLAYERS) {
      return { ok: false, error: `Cần tối thiểu ${FMO_PHYSICS.MIN_PLAYERS} người để chơi.` };
    }
    if (room.players.length > FMO_PHYSICS.MAX_PLAYERS) {
      return { ok: false, error: `Figure Me Out 3D hỗ trợ tối đa ${FMO_PHYSICS.MAX_PLAYERS} người.` };
    }

    stopTimers(room);
    const cfg = sanitizeLobbyConfig(room);
    room.fmoConfig = cfg;

    // Auto-enable 3 bots for solo practice if user left botCount at 0
    const botCount = room.players.length === 1 && cfg.botCount === 0
      ? FMO_PHYSICS.SOLO_AUTO_BOTS
      : cfg.botCount;
    const bots = createBotProfiles(botCount, room.players.map((p) => p.avatarId));

    room.fmo = {
      round: 1,
      totalRounds: cfg.mode === FMO_MODES.DEATHMATCH ? 1 : cfg.rounds,
      bots,
      entities: {},
      scores: {},
      smokes: [],
      grenades: [],
      crates: [],
      zone: { active: false, x: 0, z: 0, radius: FMO_PHYSICS.ZONE_INITIAL_RADIUS, startRadius: FMO_PHYSICS.ZONE_INITIAL_RADIUS, activatedAt: 0, overtime: false },
      killFeed: [],
      pendingFx: [],
      nextFxId: 0,
      nextGrenadeId: 0,
      nextSmokeId: 0,
      nextCrateId: 0,
      roundSummary: null,
      finalSummary: null,
      timerEndsAt: null,
      roundStartedAt: 0,
      lastTickAt: Date.now(),
      nextCrateAt: 0,
    };

    startRound(room, 1, true);
    return { ok: true };
  }

  function restartToLobby(room, requesterId) {
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được quay lại sảnh.' };
    }
    stopTimers(room);
    room.fmo = null;
    room.phase = FMO_PHASES.LOBBY;
    for (const p of room.players) {
      p.alive = true;
    }
    return { ok: true };
  }

  function finishGame(room, winnerInfo = {}) {
    if (!room.fmo) return;
    stopTimers(room);
    room.phase = FMO_PHASES.GAME_OVER;
    room.fmo.timerEndsAt = null;
    const rankings = Object.values(room.fmo.scores).sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.kills !== a.kills) return b.kills - a.kills;
      return a.deaths - b.deaths;
    });
    room.fmo.finalSummary = {
      mode: room.fmoConfig.mode,
      winningTeam: winnerInfo.winningTeam || 0,
      winnerName: winnerInfo.winnerName || (rankings[0] ? rankings[0].name : ''),
      rankings,
      reason: winnerInfo.reason || 'completed',
    };
    onStateChange(room);
  }

  function finishRound(room, winnerInfo = {}) {
    if (!room.fmo) return;
    const fmo = room.fmo;
    const cfg = room.fmoConfig;

    // Award survival bonus
    if (cfg.mode !== FMO_MODES.DEATHMATCH) {
      for (const e of Object.values(fmo.entities)) {
        if (e.alive) {
          const s = fmo.scores[e.id];
          if (s) {
            s.score += FMO_PHYSICS.SCORE_SURVIVE;
            if (cfg.mode === FMO_MODES.SURVIVAL && winnerInfo.winnerId === e.id) {
              s.roundWins += 1;
            }
          }
        }
        if (cfg.mode === FMO_MODES.TEAM && winnerInfo.winningTeam && e.team === winnerInfo.winningTeam) {
          const s = fmo.scores[e.id];
          if (s) s.roundWins += 1;
        }
      }
    }

    const revealedCodes = Object.values(fmo.entities).map((e) => ({
      id: e.id,
      name: e.name,
      avatarId: e.avatarId,
      code: e.code,
      alive: e.alive,
      team: e.team,
    }));

    fmo.roundSummary = {
      round: fmo.round,
      totalRounds: fmo.totalRounds,
      winnerId: winnerInfo.winnerId || null,
      winnerName: winnerInfo.winnerName || '',
      winningTeam: winnerInfo.winningTeam || 0,
      reason: winnerInfo.reason || 'eliminated',
      revealedCodes,
    };

    if (cfg.mode === FMO_MODES.DEATHMATCH || fmo.round >= fmo.totalRounds) {
      finishGame(room, winnerInfo);
      return;
    }

    room.phase = FMO_PHASES.ROUND_END;
    fmo.timerEndsAt = Date.now() + roundEndMs;
    onStateChange(room);

    if (!disableAutoLoop) {
      schedulePhase(room, roundEndMs, () => {
        if (!room.fmo || room.phase !== FMO_PHASES.ROUND_END) return;
        startRound(room, fmo.round + 1, false);
        onStateChange(room);
      });
    }
  }

  function checkRoundEnd(room, now) {
    const fmo = room.fmo;
    if (!fmo || room.phase !== FMO_PHASES.PLAYING) return false;
    const cfg = room.fmoConfig;
    const entities = Object.values(fmo.entities);
    const alive = entities.filter((e) => e.alive);

    if (cfg.mode === FMO_MODES.SURVIVAL) {
      if (alive.length === 1) {
        finishRound(room, { winnerId: alive[0].id, winnerName: alive[0].name, reason: 'last_standing' });
        return true;
      }
      if (alive.length === 0) {
        finishRound(room, { winnerName: 'Hòa', reason: 'all_eliminated' });
        return true;
      }
    } else if (cfg.mode === FMO_MODES.TEAM) {
      const redAlive = alive.some((e) => e.team === 1);
      const blueAlive = alive.some((e) => e.team === 2);
      if (redAlive && !blueAlive) {
        finishRound(room, { winningTeam: 1, winnerName: 'Đội Đỏ', reason: 'team_eliminated' });
        return true;
      }
      if (blueAlive && !redAlive) {
        finishRound(room, { winningTeam: 2, winnerName: 'Đội Xanh', reason: 'team_eliminated' });
        return true;
      }
      if (!redAlive && !blueAlive) {
        finishRound(room, { winningTeam: 0, winnerName: 'Hòa', reason: 'draw' });
        return true;
      }
    } else if (cfg.mode === FMO_MODES.DEATHMATCH) {
      const hitTarget = Object.values(fmo.scores).find((s) => s.kills >= FMO_PHYSICS.DEATHMATCH_TARGET);
      if (hitTarget) {
        finishGame(room, { winnerId: hitTarget.id, winnerName: hitTarget.name, reason: 'target_kills' });
        return true;
      }
    }

    // Time expiration check
    if (fmo.timerEndsAt && now >= fmo.timerEndsAt) {
      if (cfg.mode === FMO_MODES.DEATHMATCH) {
        const sorted = Object.values(fmo.scores).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
        finishGame(room, { winnerId: sorted[0]?.id, winnerName: sorted[0]?.name || 'Hòa', reason: 'time_up' });
        return true;
      }
      // In survival/team, go into overtime if zone hasn't finished shrinking
      if (!fmo.zone.overtime) {
        fmo.zone.overtime = true;
        if (!fmo.zone.active) {
          const map = getMap(cfg.mapId);
          const center = pickSafeZoneCenter(map);
          fmo.zone.active = true;
          fmo.zone.x = center.x;
          fmo.zone.z = center.z;
          fmo.zone.activatedAt = now;
        }
      }
    }

    return false;
  }

  function eliminateEntity(room, victim, killer, reason, now) {
    const fmo = room.fmo;
    const cfg = room.fmoConfig;
    victim.alive = false;
    victim.zooming = false;
    const vScore = fmo.scores[victim.id];
    if (vScore) vScore.deaths += 1;

    if (killer && fmo.scores[killer.id]) {
      fmo.scores[killer.id].kills += 1;
      fmo.scores[killer.id].score += cfg.mode === FMO_MODES.DEATHMATCH ? 1 : FMO_PHYSICS.SCORE_ELIM;
    }

    if (cfg.mode === FMO_MODES.DEATHMATCH) {
      victim.respawnAt = now + FMO_PHYSICS.RESPAWN_MS;
    }

    pushFx(room, {
      type: 'elim',
      x: round2(victim.x),
      y: round2(victim.y + 1.1),
      z: round2(victim.z),
      killerId: killer ? killer.id : null,
      victimId: victim.id,
      avatarId: victim.avatarId,
    });

    pushKillFeed(room, {
      killerName: killer ? killer.name : 'Bo thu hẹp',
      victimName: victim.name,
      code: victim.code,
      reason,
    });

    if (!checkRoundEnd(room, now)) {
      onStateChange(room);
    }
  }

  function submitCodeInternal(room, actorId, rawCode, now = Date.now()) {
    const fmo = room.fmo;
    if (!fmo || room.phase !== FMO_PHASES.PLAYING) {
      return { ok: false, error: 'Chưa đến pha thi đấu.' };
    }
    const actor = fmo.entities[actorId];
    if (!actor || !actor.alive) {
      return { ok: false, error: 'Bạn đã bị loại.' };
    }
    if (now < actor.typeLockUntil) {
      return { ok: false, error: 'Đang bị khóa gõ do đoán sai.' };
    }

    const digitCount = room.fmoConfig.digitCount;
    const code = String(rawCode || '').trim();
    if (!new RegExp(`^\\d{${digitCount}}$`).test(code)) {
      return { ok: false, error: `Mã số phải gồm đúng ${digitCount} chữ số.` };
    }

    // Match alive enemy with exact code (cannot kill self or teammate!)
    const victim = Object.values(fmo.entities).find((e) => {
      if (!e.alive || e.id === actor.id) return false;
      if (actor.team !== 0 && e.team === actor.team) return false;
      return e.code === code;
    });

    if (victim) {
      eliminateEntity(room, victim, actor, 'code', now);
      return { ok: true, hit: true, victimId: victim.id, victimName: victim.name };
    }

    // Wrong guess penalty: lock typing 2.5s + expose position 2.0s
    actor.typeLockUntil = now + FMO_PHYSICS.TYPE_LOCK_MS;
    actor.exposedUntil = now + FMO_PHYSICS.EXPOSED_MS;
    const s = fmo.scores[actor.id];
    if (s) s.wrongGuesses += 1;

    pushFx(room, {
      type: 'wrong',
      x: round2(actor.x),
      y: round2(actor.y + 0.15),
      z: round2(actor.z),
      actorId: actor.id,
    });

    return {
      ok: true,
      hit: false,
      lockedUntil: actor.typeLockUntil,
      exposedUntil: actor.exposedUntil,
      skipBroadcast: true,
    };
  }

  function cameraSnapInternal(room, actorId, now = Date.now()) {
    const fmo = room.fmo;
    if (!fmo || room.phase !== FMO_PHASES.PLAYING) {
      return { ok: false, error: 'Chưa đến pha thi đấu.' };
    }
    const actor = fmo.entities[actorId];
    if (!actor || !actor.alive) {
      return { ok: false, error: 'Bạn đã bị loại.' };
    }
    if (now < actor.cameraCdUntil) {
      return { ok: false, error: 'Máy ảnh đang hồi chiêu.' };
    }
    actor.cameraCdUntil = now + FMO_PHYSICS.CAMERA_CD_MS;
    const s = fmo.scores[actor.id];
    if (s) s.photosTaken += 1;

    const eyeY = actor.y + (actor.prone ? FMO_PHYSICS.PRONE_EYE_Y : actor.crouch ? FMO_PHYSICS.CROUCH_EYE_Y : FMO_PHYSICS.STAND_EYE_Y);
    pushFx(room, {
      type: 'camera_flash',
      x: round2(actor.x + Math.sin(actor.yaw) * 0.6),
      y: round2(eyeY),
      z: round2(actor.z + Math.cos(actor.yaw) * 0.6),
      actorId: actor.id,
    });

    return { ok: true, snapped: true, cameraCdUntil: actor.cameraCdUntil, skipBroadcast: true };
  }

  function throwGrenadeInternal(room, actorId, kind, now = Date.now(), aim = null) {
    const fmo = room.fmo;
    if (!fmo || room.phase !== FMO_PHASES.PLAYING) {
      return { ok: false, error: 'Chưa đến pha thi đấu.' };
    }
    const actor = fmo.entities[actorId];
    if (!actor || !actor.alive) {
      return { ok: false, error: 'Bạn đã bị loại.' };
    }
    if (kind === 'smoke') {
      if (actor.smokeCount <= 0) return { ok: false, error: 'Đã hết bom khói.' };
      actor.smokeCount -= 1;
    } else if (kind === 'flash') {
      if (actor.flashCount <= 0) return { ok: false, error: 'Đã hết flashbang.' };
      actor.flashCount -= 1;
    } else {
      return { ok: false, error: 'Loại lựu đạn không hợp lệ.' };
    }

    const aimYaw = (aim && Number.isFinite(Number(aim.yaw))) ? Number(aim.yaw) : actor.yaw;
    const aimPitch = (aim && Number.isFinite(Number(aim.pitch))) ? clamp(Number(aim.pitch), -1.25, 1.25) : actor.pitch;

    const eyeY = actor.y + (actor.prone ? FMO_PHYSICS.PRONE_EYE_Y : actor.crouch ? FMO_PHYSICS.CROUCH_EYE_Y : FMO_PHYSICS.STAND_EYE_Y);
    const cp = Math.cos(aimPitch);
    const dx = Math.sin(aimYaw) * cp;
    const dy = Math.sin(aimPitch);
    const dz = Math.cos(aimYaw) * cp;
    const speed = FMO_PHYSICS.GRENADE_SPEED;

    const startX = actor.x + dx * 0.55;
    const startY = eyeY - 0.1;
    const startZ = actor.z + dz * 0.55;

    fmo.nextGrenadeId += 1;
    fmo.grenades.push({
      id: fmo.nextGrenadeId,
      kind,
      ownerId: actor.id,
      x: startX,
      y: startY,
      z: startZ,
      vx: dx * speed,
      vy: Math.max(2.2, dy * speed + 3.2),
      vz: dz * speed,
      bounces: 0,
      detonateAt: now + (kind === 'smoke' ? FMO_PHYSICS.SMOKE_FUSE_MS : FMO_PHYSICS.FLASH_FUSE_MS),
    });

    pushFx(room, {
      type: 'grenade_throw',
      kind,
      actorId: actor.id,
      x: round2(startX),
      y: round2(startY),
      z: round2(startZ),
    });

    return { ok: true, kind, skipBroadcast: true };
  }

  function useUtilityInternal(room, actorId, now = Date.now()) {
    const fmo = room.fmo;
    if (!fmo || room.phase !== FMO_PHASES.PLAYING) {
      return { ok: false, error: 'Chưa đến pha thi đấu.' };
    }
    const actor = fmo.entities[actorId];
    if (!actor || !actor.alive) {
      return { ok: false, error: 'Bạn đã bị loại.' };
    }
    if (!actor.utility) {
      return { ok: false, error: 'Bạn chưa có vật phẩm phụ nào.' };
    }

    const used = actor.utility;
    actor.utility = null;

    if (used === FMO_UTILITIES.VISOR) {
      actor.visorUntil = now + FMO_PHYSICS.VISOR_DURATION_MS;
      pushFx(room, { type: 'visor_on', x: round2(actor.x), y: round2(actor.y + 1.5), z: round2(actor.z), actorId: actor.id });
      return { ok: true, used, visorUntil: actor.visorUntil, skipBroadcast: true };
    }

    if (used === FMO_UTILITIES.REROLL) {
      assignUniqueCode(room, actor);
      pushFx(room, { type: 'code_reroll', x: round2(actor.x), y: round2(actor.y + 1.5), z: round2(actor.z), actorId: actor.id });
      return { ok: true, used, skipBroadcast: true };
    }

    return { ok: false, error: 'Vật phẩm không hợp lệ.' };
  }

  function detonateGrenade(room, map, g, now) {
    const fmo = room.fmo;
    if (g.kind === 'smoke') {
      fmo.nextSmokeId += 1;
      fmo.smokes.push({
        id: fmo.nextSmokeId,
        x: round2(g.x),
        y: Math.max(0, round2(g.y)),
        z: round2(g.z),
        r: FMO_PHYSICS.SMOKE_RADIUS,
        endsAt: now + FMO_PHYSICS.SMOKE_DURATION_MS,
      });
      pushFx(room, { type: 'smoke_pop', x: round2(g.x), y: Math.max(0, round2(g.y)), z: round2(g.z) });
      return;
    }

    // Flashbang: directional + wall LOS check for every alive entity
    pushFx(room, { type: 'flash_boom', x: round2(g.x), y: round2(g.y + 0.2), z: round2(g.z) });

    for (const e of Object.values(fmo.entities)) {
      if (!e.alive) continue;
      const eyeY = e.y + (e.prone ? FMO_PHYSICS.PRONE_EYE_Y : e.crouch ? FMO_PHYSICS.CROUCH_EYE_Y : FMO_PHYSICS.STAND_EYE_Y);
      const dx = g.x - e.x;
      const dy = g.y - eyeY;
      const dz = g.z - e.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > FMO_PHYSICS.FLASH_RADIUS) continue;

      if (dist > 0.15) {
        const ray = raycastWorld(map, e.x, eyeY, e.z, dx / dist, dy / dist, dz / dist, dist - 0.15);
        if (ray.hit) continue; // Blocked by wall
      }

      const fx = Math.sin(e.yaw);
      const fz = Math.cos(e.yaw);
      const hLen = Math.hypot(dx, dz) || 1;
      const dot = (fx * dx + fz * dz) / hLen;
      const falloff = clamp(1 - dist / (FMO_PHYSICS.FLASH_RADIUS * 1.15), 0.35, 1.0);

      if (dot > 0.25) {
        // Looking directly toward flashbang
        const dur = Math.round(FMO_PHYSICS.FLASH_FULL_MS * (0.65 + 0.35 * falloff));
        e.blindUntil = Math.max(e.blindUntil, now + dur);
        e.blindStrength = Math.max(e.blindStrength, 1.0);
      } else {
        // Looking away: mild short flash
        e.blindUntil = Math.max(e.blindUntil, now + FMO_PHYSICS.FLASH_GLANCE_MS);
        e.blindStrength = Math.max(e.blindStrength, 0.35);
      }
    }
  }

  function spawnSupplyCrate(room, map) {
    const fmo = room.fmo;
    if (!fmo || fmo.crates.length >= FMO_PHYSICS.CRATE_MAX) return;
    const spots = map.crateSpots || [];
    if (spots.length === 0) return;

    const freeSpots = spots.filter(
      (sp) => !fmo.crates.some((c) => Math.hypot(c.x - sp.x, c.z - sp.z) < 2.0),
    );
    const pool = freeSpots.length > 0 ? freeSpots : spots;
    const spot = pool[Math.floor(Math.random() * pool.length)];
    const loot = FMO_CRATE_LOOT[Math.floor(Math.random() * FMO_CRATE_LOOT.length)];
    fmo.nextCrateId += 1;
    fmo.crates.push({
      id: fmo.nextCrateId,
      loot,
      x: spot.x,
      y: spot.y || 0,
      z: spot.z,
    });
  }

  function tryPickupCrate(room, entity, crate) {
    let picked = false;
    if (crate.loot === 'smoke' && entity.smokeCount < FMO_PHYSICS.MAX_GRENADE_STACK) {
      entity.smokeCount += 1;
      picked = true;
    } else if (crate.loot === 'flash' && entity.flashCount < FMO_PHYSICS.MAX_GRENADE_STACK) {
      entity.flashCount += 1;
      picked = true;
    } else if ((crate.loot === 'visor' || crate.loot === 'reroll') && entity.utility !== crate.loot) {
      entity.utility = crate.loot;
      picked = true;
    }
    if (picked) {
      pushFx(room, { type: 'crate_pick', loot: crate.loot, x: round2(crate.x), y: round2(crate.y + 0.6), z: round2(crate.z), actorId: entity.id });
    }
    return picked;
  }

  function stepSimulation(room, dt, now = Date.now()) {
    const fmo = room.fmo;
    if (!fmo || room.phase !== FMO_PHASES.PLAYING) return;
    const cfg = room.fmoConfig;
    const map = getMap(cfg.mapId);

    // 1. Bot AI decisions
    tickBots(room, map, dt, now, {
      submitCode: (r, botId, code, ts) => submitCodeInternal(r, botId, code, ts),
      throwGrenade: (r, botId, kind, ts) => throwGrenadeInternal(r, botId, kind, ts),
      useUtility: (r, botId, ts) => useUtilityInternal(r, botId, ts),
    });

    // 2. Respawns (deathmatch) + player physics
    for (const e of Object.values(fmo.entities)) {
      if (!e.alive) {
        if (cfg.mode === FMO_MODES.DEATHMATCH && e.respawnAt && now >= e.respawnAt) {
          const sp = map.spawns[Math.floor(Math.random() * map.spawns.length)];
          e.alive = true;
          e.x = sp.x;
          e.y = sp.y || 0;
          e.z = sp.z;
          e.vy = 0;
          e.yaw = sp.yaw || 0;
          e.pitch = 0;
          e.grounded = true;
          e.stance = FMO_STANCES.STAND;
          e.crouch = false;
          e.prone = false;
          e.stamina = FMO_PHYSICS.STAMINA_MAX;
          e.smokeCount = FMO_PHYSICS.START_SMOKE;
          e.flashCount = FMO_PHYSICS.START_FLASH;
          e.visorUntil = 0;
          e.blindUntil = 0;
          e.exposedUntil = 0;
          e.typeLockUntil = 0;
          e.respawnAt = 0;
          e.wallCampSec = 0;
          e.lastCampAnchorX = sp.x;
          e.lastCampAnchorZ = sp.z;
          e.forceSpinUntil = 0;
          e.forcedYaw = sp.yaw || 0;
          assignUniqueCode(room, e);
          onStateChange(room);
        }
        continue;
      }

      if (now >= e.blindUntil) e.blindStrength = 0;

      const inp = e.input || {};
      e.yaw = Number.isFinite(inp.yaw) ? inp.yaw : e.yaw;
      e.pitch = clamp(Number.isFinite(inp.pitch) ? inp.pitch : e.pitch, -1.25, 1.25);

      let nextStance = FMO_STANCES.STAND;
      if (inp.stance === FMO_STANCES.PRONE || inp.prone) nextStance = FMO_STANCES.PRONE;
      else if (inp.stance === FMO_STANCES.CROUCH || inp.crouch) nextStance = FMO_STANCES.CROUCH;

      e.zooming = Boolean(inp.zooming) && !e.isBot;

      let wx = 0;
      let wz = 0;
      if (inp.worldMove) {
        wx = clamp(Number(inp.moveX) || 0, -1, 1);
        wz = clamp(Number(inp.moveZ) || 0, -1, 1);
      } else {
        const mx = clamp(Number(inp.moveX) || 0, -1, 1);
        const mz = clamp(Number(inp.moveZ) || 0, -1, 1);
        const fx = Math.sin(e.yaw);
        const fz = Math.cos(e.yaw);
        const rx = -Math.cos(e.yaw);
        const rz = Math.sin(e.yaw);
        wx = fx * mz + rx * mx;
        wz = fz * mz + rz * mx;
      }
      const mag = Math.hypot(wx, wz);
      if (mag > 1) {
        wx /= mag;
        wz /= mag;
      }

      const moving = mag > 0.08;
      // Free Fire behavior: jumping or sprinting fast stands you up from crouch/prone
      if (inp.jump && e.grounded && nextStance !== FMO_STANCES.STAND) {
        nextStance = FMO_STANCES.STAND;
      }
      if (Boolean(inp.sprint) && mag > 0.15 && !e.zooming && e.stamina > 2 && nextStance !== FMO_STANCES.STAND) {
        nextStance = FMO_STANCES.STAND;
      }

      e.stance = nextStance;
      e.crouch = nextStance === FMO_STANCES.CROUCH;
      e.prone = nextStance === FMO_STANCES.PRONE;

      const wantSprint = Boolean(inp.sprint) && moving && nextStance === FMO_STANCES.STAND && !e.zooming && e.stamina > 2;
      e.sprinting = wantSprint;
      if (wantSprint) {
        e.stamina = Math.max(0, e.stamina - FMO_PHYSICS.STAMINA_DRAIN * dt);
        e.staminaRegenAfter = now + FMO_PHYSICS.STAMINA_REGEN_DELAY_MS;
      } else if (now >= e.staminaRegenAfter) {
        e.stamina = Math.min(FMO_PHYSICS.STAMINA_MAX, e.stamina + FMO_PHYSICS.STAMINA_REGEN * dt);
      }

      let speed = e.prone
        ? FMO_PHYSICS.PRONE_SPEED
        : e.crouch
          ? FMO_PHYSICS.CROUCH_SPEED
          : wantSprint
            ? FMO_PHYSICS.SPRINT_SPEED
            : FMO_PHYSICS.WALK_SPEED;
      if (e.zooming) speed *= FMO_PHYSICS.ZOOM_SPEED_MULT;

      const height = e.prone
        ? FMO_PHYSICS.PRONE_HEIGHT
        : e.crouch
          ? FMO_PHYSICS.CROUCH_HEIGHT
          : FMO_PHYSICS.STAND_HEIGHT;
      const res = resolveMovement(map, e.x, e.y, e.z, wx * speed * dt, wz * speed * dt, FMO_PHYSICS.PLAYER_RADIUS, height);
      e.x = res.x;
      e.z = res.z;

      // Vertical physics + ramp/platform support
      if (inp.jump && e.grounded) {
        e.vy = FMO_PHYSICS.JUMP_VEL;
        e.grounded = false;
        inp.jump = false;
      }
      e.vy += FMO_PHYSICS.GRAVITY * dt;
      e.y += e.vy * dt;
      const groundY = getGroundHeightAt(map, e.x, e.z, e.y);
      if (e.y <= groundY) {
        e.y = groundY;
        e.vy = 0;
        e.grounded = true;
      } else {
        e.grounded = false;
      }

      // Anti-Corner-Camp / Wall-Hugging Force-Spin Penalty (alive human players when antiCampSec > 0)
      const campLimit = Number(cfg.antiCampSec) || 0;
      if (!e.isBot && campLimit > 0) {
        if (now < e.forceSpinUntil) {
          e.yaw = e.forcedYaw;
          e.input.yaw = e.forcedYaw;
        } else {
          const hw = map.width / 2;
          const hd = map.depth / 2;
          const fx = Math.sin(e.yaw);
          const fz = Math.cos(e.yaw);
          const eyeY = e.y + (e.prone ? FMO_PHYSICS.PRONE_EYE_Y : e.crouch ? FMO_PHYSICS.CROUCH_EYE_Y : FMO_PHYSICS.STAND_EYE_Y);
          const wallRay = raycastWorld(map, e.x, eyeY, e.z, fx, 0, fz, FMO_PHYSICS.WALL_CAMP_DIST);
          const facingOuterWall =
            (e.x > hw - FMO_PHYSICS.WALL_CAMP_DIST && fx > 0.35) ||
            (e.x < -hw + FMO_PHYSICS.WALL_CAMP_DIST && fx < -0.35) ||
            (e.z > hd - FMO_PHYSICS.WALL_CAMP_DIST && fz > 0.35) ||
            (e.z < -hd + FMO_PHYSICS.WALL_CAMP_DIST && fz < -0.35);
          const distAnchor = Math.hypot(e.x - (e.lastCampAnchorX ?? e.x), e.z - (e.lastCampAnchorZ ?? e.z));
          if (distAnchor > 2.0) {
            e.lastCampAnchorX = e.x;
            e.lastCampAnchorZ = e.z;
          }
          const inOuterCorner =
            Math.abs(e.x) > hw - FMO_PHYSICS.CORNER_MARGIN &&
            Math.abs(e.z) > hd - FMO_PHYSICS.CORNER_MARGIN &&
            distAnchor < 1.8;

          if (wallRay.hit || facingOuterWall || inOuterCorner) {
            e.wallCampSec = (e.wallCampSec || 0) + dt;
          } else {
            e.wallCampSec = Math.max(0, (e.wallCampSec || 0) - dt * 2.5);
          }

          if (e.wallCampSec >= campLimit) {
            const distCenter = Math.hypot(e.x, e.z);
            let outYaw = distCenter > 3.0 ? Math.atan2(-e.x, -e.z) : (e.yaw + Math.PI);
            while (outYaw > Math.PI) outYaw -= Math.PI * 2;
            while (outYaw < -Math.PI) outYaw += Math.PI * 2;
            e.yaw = outYaw;
            e.forcedYaw = outYaw;
            e.input.yaw = outYaw;
            e.forceSpinUntil = now + FMO_PHYSICS.FORCE_SPIN_MS;
            e.exposedUntil = Math.max(e.exposedUntil, now + FMO_PHYSICS.FORCE_SPIN_EXPOSED_MS);
            e.wallCampSec = 0;
            pushFx(room, {
              type: 'force_spin',
              actorId: e.id,
              x: round2(e.x),
              y: round2(e.y + 1.2),
              z: round2(e.z),
              yaw: round2(outYaw),
            });
          }
        }
      }
    }

    // 3. Grenade arcs & detonation
    const nextGrenades = [];
    for (const g of fmo.grenades) {
      g.vy += FMO_PHYSICS.GRENADE_GRAVITY * dt;
      const nx = g.x + g.vx * dt;
      const nz = g.z + g.vz * dt;
      const ny = g.y + g.vy * dt;

      const moveRes = resolveMovement(map, g.x, Math.max(0, g.y), g.z, nx - g.x, nz - g.z, 0.14, 0.25);
      let bounced = false;
      if (moveRes.blocked) {
        if (Math.hypot(g.vx, g.vz) > 1.8) bounced = true;
        g.vx *= -0.35;
        g.vz *= -0.35;
      }
      g.x = moveRes.x;
      g.z = moveRes.z;

      const gY = getGroundHeightAt(map, g.x, g.z, Math.max(0, g.y));
      if (ny <= gY + 0.1) {
        if (Math.abs(g.vy) > 1.8) bounced = true;
        g.y = gY + 0.1;
        g.vy = Math.abs(g.vy) > 1.2 ? Math.abs(g.vy) * 0.35 : 0;
        g.vx *= 0.72;
        g.vz *= 0.72;
      } else {
        g.y = ny;
      }

      if (bounced && (g.bounces || 0) < 2) {
        g.bounces = (g.bounces || 0) + 1;
        pushFx(room, { type: 'grenade_bounce', kind: g.kind, x: round2(g.x), y: round2(g.y), z: round2(g.z) });
      }

      if (now >= g.detonateAt) {
        detonateGrenade(room, map, g, now);
      } else {
        nextGrenades.push(g);
      }
    }
    fmo.grenades = nextGrenades;

    // 4. Expire smoke clouds
    fmo.smokes = fmo.smokes.filter((s) => now < s.endsAt);

    // 5. Supply crates spawn & pickup
    if (now >= fmo.nextCrateAt) {
      spawnSupplyCrate(room, map);
      fmo.nextCrateAt = now + FMO_PHYSICS.CRATE_INTERVAL_MS;
    }
    const remainingCrates = [];
    for (const c of fmo.crates) {
      let taken = false;
      for (const e of Object.values(fmo.entities)) {
        if (!e.alive || e.isBot) continue;
        if (Math.hypot(e.x - c.x, e.z - c.z) <= FMO_PHYSICS.CRATE_PICKUP_RADIUS && Math.abs(e.y - c.y) < 1.8) {
          if (tryPickupCrate(room, e, c)) {
            taken = true;
            break;
          }
        }
      }
      if (!taken) remainingCrates.push(c);
    }
    fmo.crates = remainingCrates;

    // 6. Shrinking Safe Zone (last 45s in survival/team)
    if (cfg.mode !== FMO_MODES.DEATHMATCH && fmo.timerEndsAt) {
      const remainingMs = fmo.timerEndsAt - now;
      if (!fmo.zone.active && remainingMs <= FMO_PHYSICS.ZONE_START_REMAINING_MS) {
        const center = pickSafeZoneCenter(map);
        fmo.zone.active = true;
        fmo.zone.x = center.x;
        fmo.zone.z = center.z;
        fmo.zone.activatedAt = now;
        fmo.zone.startRadius = FMO_PHYSICS.ZONE_INITIAL_RADIUS;
        fmo.zone.radius = FMO_PHYSICS.ZONE_INITIAL_RADIUS;
      }

      if (fmo.zone.active) {
        const elapsed = Math.max(0, now - fmo.zone.activatedAt);
        const t = clamp(elapsed / FMO_PHYSICS.ZONE_START_REMAINING_MS, 0, 1);
        const targetMin = fmo.zone.overtime ? FMO_PHYSICS.ZONE_OVERTIME_MIN_RADIUS : FMO_PHYSICS.ZONE_MIN_RADIUS;
        fmo.zone.radius = round2(fmo.zone.startRadius + (targetMin - fmo.zone.startRadius) * t);

        for (const e of Object.values(fmo.entities)) {
          if (!e.alive) continue;
          const dist = Math.hypot(e.x - fmo.zone.x, e.z - fmo.zone.z);
          if (dist > fmo.zone.radius) {
            e.outOfZone = true;
            e.zoneHp = Math.max(0, e.zoneHp - FMO_PHYSICS.ZONE_DMG_PER_SEC * dt);
            if (e.zoneHp <= 0) {
              eliminateEntity(room, e, null, 'zone', now);
            }
          } else {
            e.outOfZone = false;
            e.zoneHp = Math.min(100, e.zoneHp + 10 * dt);
          }
        }
      }
    }

    checkRoundEnd(room, now);
  }

  function handleRealtimeInput(room, playerId, rawPayload = {}) {
    if (!room.fmo || (room.phase !== FMO_PHASES.PLAYING && room.phase !== FMO_PHASES.COUNTDOWN)) {
      return { ok: false };
    }
    const entity = room.fmo.entities[playerId];
    if (!entity || !entity.alive || entity.isBot) return { ok: false };

    // Unwrap { event: 'fmo:input', payload: { ... } } envelope sent by client.js
    const data = (
      rawPayload &&
      typeof rawPayload === 'object' &&
      rawPayload.payload &&
      typeof rawPayload.payload === 'object'
    )
      ? rawPayload.payload
      : (rawPayload || {});

    const stance = data.stance === FMO_STANCES.PRONE || data.prone
      ? FMO_STANCES.PRONE
      : (data.stance === FMO_STANCES.CROUCH || data.crouch)
        ? FMO_STANCES.CROUCH
        : FMO_STANCES.STAND;

    entity.input = {
      moveX: clamp(Number(data.moveX) || 0, -1, 1),
      moveZ: clamp(Number(data.moveZ) || 0, -1, 1),
      yaw: Number.isFinite(Number(data.yaw)) ? Number(data.yaw) : entity.yaw,
      pitch: clamp(Number(data.pitch) || 0, -1.25, 1.25),
      sprint: Boolean(data.sprint),
      stance,
      crouch: stance === FMO_STANCES.CROUCH,
      prone: stance === FMO_STANCES.PRONE,
      jump: Boolean(data.jump) || Boolean(entity.input && entity.input.jump),
      zooming: Boolean(data.zooming),
      worldMove: false,
    };
    return { ok: true };
  }

  function handleEvent(room, playerId, eventName, payload = {}) {
    switch (eventName) {
      case 'fmo:submitCode':
        return submitCodeInternal(room, playerId, payload.code, Date.now());
      case 'fmo:cameraSnap':
        return cameraSnapInternal(room, playerId, Date.now());
      case 'fmo:throwSmoke':
        return throwGrenadeInternal(room, playerId, 'smoke', Date.now(), payload);
      case 'fmo:throwFlash':
        return throwGrenadeInternal(room, playerId, 'flash', Date.now(), payload);
      case 'fmo:useUtility':
        return useUtilityInternal(room, playerId, Date.now());
      case 'fmo:hostEndGame': {
        if (room.hostId !== playerId) {
          return { ok: false, error: 'Chỉ chủ phòng mới được kết thúc trận.' };
        }
        if (!room.fmo || room.phase === FMO_PHASES.LOBBY) {
          return { ok: false, error: 'Chưa có trận nào đang diễn ra.' };
        }
        finishGame(room, { reason: 'host_ended' });
        return { ok: true };
      }
      default:
        return { ok: false, error: `Event không được hỗ trợ: ${eventName}` };
    }
  }

  function buildRealtimeSnapshot(room, viewerPlayerId) {
    const fmo = room.fmo;
    if (!fmo) return null;
    const now = Date.now();
    const cfg = room.fmoConfig;
    const viewer = fmo.entities[viewerPlayerId] || null;
    const godMode = room.godModeSpectate !== false;
    const viewerEliminated = Boolean(viewer && !viewer.alive);
    const spectatorLimited = viewerEliminated && cfg.mode !== FMO_MODES.DEATHMATCH && !godMode;

    const players = Object.values(fmo.entities).map((e) => {
      let flags = 0;
      if (e.alive) flags |= FMO_FLAGS.ALIVE;
      if (e.crouch) flags |= FMO_FLAGS.CROUCH;
      if (now < e.exposedUntil) flags |= FMO_FLAGS.EXPOSED;
      if (now < e.visorUntil) flags |= FMO_FLAGS.VISOR;
      if (now < e.blindUntil) flags |= FMO_FLAGS.BLIND;
      if (e.zooming) flags |= FMO_FLAGS.ZOOM;
      if (now < e.typeLockUntil) flags |= FMO_FLAGS.LOCKED;
      if (e.outOfZone) flags |= FMO_FLAGS.OUT_ZONE;
      if (e.isBot) flags |= FMO_FLAGS.BOT;
      if (e.sprinting) flags |= FMO_FLAGS.SPRINT;
      if (e.prone) flags |= FMO_FLAGS.PRONE;

      const isSelf = e.id === viewerPlayerId;
      const isTeammate = !isSelf && cfg.mode === FMO_MODES.TEAM && viewer && viewer.team !== 0 && e.team === viewer.team;
      const visorOn = now < e.visorUntil;

      // Strict secrecy: never leak own code while alive, teammate code, or visored code!
      let displayCode = '';
      if (e.alive && !visorOn && !isTeammate) {
        if (!isSelf) {
          displayCode = e.code;
        }
      }

      return [
        e.id,
        e.name,
        round2(e.x),
        round2(e.y),
        round2(e.z),
        round2(e.yaw),
        round2(e.pitch),
        flags,
        e.team || 0,
        e.avatarId || 'bear',
        displayCode,
      ];
    });

    const fxEvents = fmo.pendingFx.filter((fx) => now - fx.ts < 2500);
    const vScore = viewer ? fmo.scores[viewer.id] : null;
    const inSmoke = Boolean(
      viewer &&
      viewer.alive &&
      fmo.smokes.some((s) => Math.hypot(viewer.x - s.x, viewer.z - s.z) < s.r * 0.92 && Math.abs(viewer.y - s.y) < 3.2),
    );

    return {
      ts: now,
      phase: room.phase,
      mapId: cfg.mapId,
      mode: cfg.mode,
      digitCount: cfg.digitCount,
      spectatorLimited,
      godModeSpectate: godMode,
      me: viewer
        ? {
            id: viewer.id,
            alive: viewer.alive,
            x: round2(viewer.x),
            y: round2(viewer.y),
            z: round2(viewer.z),
            yaw: round2(viewer.yaw),
            pitch: round2(viewer.pitch),
            stamina: Math.round(viewer.stamina),
            smokeCount: viewer.smokeCount,
            flashCount: viewer.flashCount,
            utility: viewer.utility,
            cameraCdMs: Math.max(0, viewer.cameraCdUntil - now),
            typeLockMs: Math.max(0, viewer.typeLockUntil - now),
            exposedMs: Math.max(0, viewer.exposedUntil - now),
            visorMs: Math.max(0, viewer.visorUntil - now),
            blindMs: Math.max(0, viewer.blindUntil - now),
            blindStrength: now < viewer.blindUntil ? viewer.blindStrength : 0,
            zoneHp: Math.round(viewer.zoneHp),
            outOfZone: viewer.outOfZone,
            respawnMs: viewer.respawnAt ? Math.max(0, viewer.respawnAt - now) : 0,
            kills: vScore ? vScore.kills : 0,
            score: vScore ? vScore.score : 0,
            team: viewer.team || 0,
            stance: viewer.stance || FMO_STANCES.STAND,
            crouch: Boolean(viewer.crouch),
            prone: Boolean(viewer.prone),
            zooming: viewer.zooming,
            inSmoke,
            campSec: round2(viewer.wallCampSec || 0),
            campLimitSec: Number(cfg.antiCampSec) || 0,
            forceSpinMs: Math.max(0, (viewer.forceSpinUntil || 0) - now),
            forcedYaw: round2(viewer.forcedYaw || viewer.yaw || 0),
          }
        : null,
      players,
      smokes: fmo.smokes.map((s) => [s.id, s.x, s.y, s.z, s.r, Math.max(0, s.endsAt - now)]),
      grenades: fmo.grenades.map((g) => [g.id, g.kind === 'smoke' ? 0 : 1, round2(g.x), round2(g.y), round2(g.z)]),
      crates: fmo.crates.map((c) => [c.id, c.loot, round2(c.x), round2(c.y), round2(c.z)]),
      zone: {
        active: fmo.zone.active,
        x: fmo.zone.x,
        z: fmo.zone.z,
        radius: fmo.zone.radius,
        overtime: fmo.zone.overtime,
      },
      fxEvents,
    };
  }

  function sanitizeStateForPlayer(room, viewerPlayerId) {
    const fmo = room.fmo;
    const now = Date.now();
    const cfg = sanitizeLobbyConfig(room);
    const godMode = room.godModeSpectate !== false;

    if (!fmo) {
      return {
        code: room.code,
        hostId: room.hostId,
        myPlayerId: viewerPlayerId,
        phase: room.phase,
        gameType: 'figure-me-out',
        godModeSpectate: godMode,
        config: cfg,
        timerEndsAt: null,
        serverNow: now,
      };
    }

    const viewer = fmo.entities[viewerPlayerId] || null;
    const revealSelfCode =
      room.phase === FMO_PHASES.ROUND_END ||
      room.phase === FMO_PHASES.GAME_OVER ||
      Boolean(viewer && !viewer.alive);

    const aliveCount = Object.values(fmo.entities).filter((e) => e.alive).length;
    const totalCount = Object.keys(fmo.entities).length;

    return {
      code: room.code,
      hostId: room.hostId,
      myPlayerId: viewerPlayerId,
      phase: room.phase,
      gameType: 'figure-me-out',
      godModeSpectate: godMode,
      config: cfg,
      round: fmo.round,
      totalRounds: fmo.totalRounds,
      aliveCount,
      totalCount,
      myTeam: viewer ? viewer.team : 0,
      myAlive: viewer ? viewer.alive : false,
      myRevealedCode: revealSelfCode && viewer ? viewer.code : null,
      players: room.players.map((p) => ({
        id: p.id,
        name: p.name,
        avatarId: p.avatarId || 'bear',
        alive: fmo.entities[p.id] ? fmo.entities[p.id].alive : true,
        connected: p.connected,
        isHost: p.id === room.hostId,
        isSelf: p.id === viewerPlayerId,
      })),
      scores: Object.values(fmo.scores).sort((a, b) => b.score - a.score || b.kills - a.kills),
      killFeed: fmo.killFeed,
      roundSummary: fmo.roundSummary,
      finalSummary: fmo.finalSummary,
      timerEndsAt: fmo.timerEndsAt || null,
      serverNow: now,
    };
  }

  return {
    initRoom,
    destroyRoom,
    stopTimers,
    updateConfig,
    startGame,
    restartToLobby,
    handleEvent,
    handleRealtimeInput,
    sanitizeLobbyConfig,
    sanitizeStateForPlayer,
    buildRealtimeSnapshot,
    stepSimulation,
  };
}

module.exports = { createFigureMeOutEngine };
