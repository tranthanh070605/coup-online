'use strict';

const crypto = require('node:crypto');
const {
  SW_PHASES,
  SW_LIMITS,
  DEFAULT_CONFIG,
  BOT_NAMES,
  SERVER_ONLY,
  SW_MAP_DESK,
  wolfCountFor,
  resolveWolfCount,
  clamp,
  resolveMove,
  hasLineOfSight,
  getSpawnPositions,
} = require('./rules');
const {
  validatePng,
  storeImage,
  fetchImages,
  pruneImagesOnRestart,
  replaceImageRef,
} = require('./images');
const { stepBotsMove } = require('./bots');

function randomInt(max) {
  if (max <= 1) return 0;
  return crypto.randomInt(0, max);
}

function round2(v) {
  return Math.round((Number(v) || 0) * 100) / 100;
}

function createRoomState() {
  return {
    config: { ...DEFAULT_CONFIG },
    practiceMode: false,
    round: 0,
    players: {},
    eidOf: {},
    pidOfEid: {},
    bodies: [],
    decals: [],
    bomb: null,
    meeting: null,
    images: new Map(),
    winner: null,
    fxEvents: [],
    pendingFx: [],
    timerEndsAt: null,
    phaseTimer: null,
    tickInterval: null,
    lastTickAt: 0,
  };
}

function createScribbleWolfEngine(onStateChange = () => {}, timersOverride = {}, onRealtimeTick = () => {}) {
  const timers = {
    ...SERVER_ONLY.DEFAULT_TIMERS,
    ...(timersOverride || {}),
  };

  function ensureSw(room) {
    if (!room.sw) {
      room.sw = createRoomState();
    }
    if (!room.sw.images) room.sw.images = new Map();
    if (!room.sw.config) room.sw.config = { ...DEFAULT_CONFIG };
    if (!room.sw.pendingFx) room.sw.pendingFx = [];
    return room.sw;
  }

  function clearPhaseTimer(room) {
    if (room.sw && room.sw.phaseTimer) {
      clearTimeout(room.sw.phaseTimer);
      room.sw.phaseTimer = null;
    }
  }

  function clearTickInterval(room) {
    if (room.sw && room.sw.tickInterval) {
      clearInterval(room.sw.tickInterval);
      room.sw.tickInterval = null;
    }
  }

  function clearAllTimers(room) {
    clearPhaseTimer(room);
    clearTickInterval(room);
  }

  function schedulePhaseTimer(room, delayMs, fn) {
    clearPhaseTimer(room);
    const ms = Math.max(0, Math.floor(delayMs));
    room.sw.timerEndsAt = Date.now() + ms;
    const handle = setTimeout(() => {
      if (!room.sw || room.sw.phaseTimer !== handle) return;
      room.sw.phaseTimer = null;
      fn();
    }, ms);
    if (typeof handle.unref === 'function') handle.unref();
    room.sw.phaseTimer = handle;
  }

  function initRoom(room) {
    if (room.sw) clearAllTimers(room);
    room.sw = createRoomState();
    room.phase = SW_PHASES.LOBBY;
  }

  function destroyRoom(room) {
    if (room.sw) {
      clearAllTimers(room);
    }
  }

  function sanitizeLobbyConfig(room) {
    const sw = ensureSw(room);
    return {
      drawSeconds: sw.config.drawSeconds,
      wolfCount: sw.config.wolfCount,
      killCooldownSec: sw.config.killCooldownSec,
      discussSec: sw.config.discussSec,
      voteSec: sw.config.voteSec,
      confirmEjects: sw.config.confirmEjects,
      tasksPerPlayer: sw.config.tasksPerPlayer,
      bombEnabled: sw.config.bombEnabled,
      chatMode: sw.config.chatMode,
      practiceRole: sw.config.practiceRole,
    };
  }

  function updateConfig(room, requesterId, patch = {}) {
    if (room.phase !== SW_PHASES.LOBBY) {
      return { ok: false, error: 'Chỉ đổi cấu hình được khi đang ở phòng chờ.' };
    }
    if (requesterId !== room.hostId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được đổi cấu hình.' };
    }
    if (!patch || typeof patch !== 'object') {
      return { ok: false, error: 'Cấu hình không hợp lệ.' };
    }

    const sw = ensureSw(room);
    const cfg = sw.config;

    if (Object.prototype.hasOwnProperty.call(patch, 'drawSeconds')) {
      const v = Number(patch.drawSeconds);
      if (!SERVER_ONLY.DRAW_OPTIONS.includes(v)) {
        return { ok: false, error: 'Thời gian vẽ chỉ nhận 90 hoặc 120 giây.' };
      }
      cfg.drawSeconds = v;
    }

    if (Object.prototype.hasOwnProperty.call(patch, 'wolfCount')) {
      if (patch.wolfCount === 'auto') {
        cfg.wolfCount = 'auto';
      } else {
        const v = Number(patch.wolfCount);
        if (!Number.isInteger(v) || v < 1 || v > 3) {
          return { ok: false, error: 'Số Sói chỉ nhận "auto", 1, 2 hoặc 3.' };
        }
        cfg.wolfCount = v;
      }
    }

    if (Object.prototype.hasOwnProperty.call(patch, 'killCooldownSec')) {
      const v = Number(patch.killCooldownSec);
      if (!Number.isInteger(v) || v < SERVER_ONLY.MIN_KILL_CD_SEC || v > SERVER_ONLY.MAX_KILL_CD_SEC) {
        return { ok: false, error: `Hồi chiêu chém phải từ ${SERVER_ONLY.MIN_KILL_CD_SEC} đến ${SERVER_ONLY.MAX_KILL_CD_SEC}s.` };
      }
      cfg.killCooldownSec = v;
    }

    if (Object.prototype.hasOwnProperty.call(patch, 'discussSec')) {
      const v = Number(patch.discussSec);
      if (!Number.isInteger(v) || v < SERVER_ONLY.MIN_DISCUSS_SEC || v > SERVER_ONLY.MAX_DISCUSS_SEC) {
        return { ok: false, error: `Thời gian thảo luận phải từ ${SERVER_ONLY.MIN_DISCUSS_SEC} đến ${SERVER_ONLY.MAX_DISCUSS_SEC}s.` };
      }
      cfg.discussSec = v;
    }

    if (Object.prototype.hasOwnProperty.call(patch, 'voteSec')) {
      const v = Number(patch.voteSec);
      if (!Number.isInteger(v) || v < SERVER_ONLY.MIN_VOTE_SEC || v > SERVER_ONLY.MAX_VOTE_SEC) {
        return { ok: false, error: `Thời gian bỏ phiếu phải từ ${SERVER_ONLY.MIN_VOTE_SEC} đến ${SERVER_ONLY.MAX_VOTE_SEC}s.` };
      }
      cfg.voteSec = v;
    }

    if (Object.prototype.hasOwnProperty.call(patch, 'tasksPerPlayer')) {
      const v = Number(patch.tasksPerPlayer);
      if (!Number.isInteger(v) || v < SERVER_ONLY.MIN_TASKS || v > SERVER_ONLY.MAX_TASKS) {
        return { ok: false, error: `Số nhiệm vụ phải từ ${SERVER_ONLY.MIN_TASKS} đến ${SERVER_ONLY.MAX_TASKS}.` };
      }
      cfg.tasksPerPlayer = v;
    }

    if (Object.prototype.hasOwnProperty.call(patch, 'confirmEjects')) {
      cfg.confirmEjects = Boolean(patch.confirmEjects);
    }

    if (Object.prototype.hasOwnProperty.call(patch, 'bombEnabled')) {
      cfg.bombEnabled = Boolean(patch.bombEnabled);
    }

    if (Object.prototype.hasOwnProperty.call(patch, 'chatMode')) {
      if (patch.chatMode !== 'handwriting' && patch.chatMode !== 'both') {
        return { ok: false, error: 'Chế độ chat chỉ nhận "handwriting" hoặc "both".' };
      }
      cfg.chatMode = patch.chatMode;
    }

    if (Object.prototype.hasOwnProperty.call(patch, 'practiceRole')) {
      if (patch.practiceRole !== 'wolf' && patch.practiceRole !== 'good') {
        return { ok: false, error: 'Vai luyện tập chỉ nhận "wolf" hoặc "good".' };
      }
      cfg.practiceRole = patch.practiceRole;
    }

    return { ok: true };
  }

  function makeEid() {
    return `e_${crypto.randomBytes(4).toString('hex')}`;
  }

  function assignNewEid(sw, pid) {
    const oldEid = sw.eidOf[pid];
    if (oldEid) delete sw.pidOfEid[oldEid];
    let eid = makeEid();
    while (sw.pidOfEid[eid]) eid = makeEid();
    sw.eidOf[pid] = eid;
    sw.pidOfEid[eid] = pid;
    return eid;
  }

  function buildPlayerRecord({ id, name, isBot, x, z, face, prevAvatarRef, presetIdx, drawDone }) {
    return {
      id,
      name,
      isBot: Boolean(isBot),
      role: 'good',
      alive: true,
      left: false,
      ghost: false,
      x,
      y: 0,
      vy: 0,
      z,
      face: face || 1,
      jumpCooldownUntil: 0,
      input: { mx: 0, mz: 0, interact: false, jump: false, seq: 0 },
      lastInputAt: 0,
      prevAvatarRef: prevAvatarRef || null,
      avatarRef: prevAvatarRef || `p:${presetIdx}`,
      drawDone: Boolean(drawDone),
      skinRef: null,
      disguised: false,
      morphUntil: 0,
      morphTarget: false,
      drawingSkinUntil: 0,
      skinCooldownUntil: 0,
      killCooldownUntil: 0,
      sabotageCooldownUntil: 0,
      emergencyLeft: 1,
      deathDrawUntil: 0,
      tasks: [],
      carrying: null,
      holdStartedAt: 0,
      holdTarget: null,
      emote: null,
      emoteUntil: 0,
      lastEmoteAt: 0,
      slashAnimUntil: 0,
      disconnectedAt: 0,
      moving: false,
      bot: isBot
        ? {
            targetPos: null,
            nextThinkAt: 0,
            stuckSince: 0,
            lastX: x,
            lastZ: z,
            voteAt: 0,
            chatAt: 0,
            chatted: false,
            killCooldownAt: 0,
            reportAt: 0,
            taskWaitUntil: 0,
          }
        : null,
    };
  }

  function visionRadiusFor(player) {
    return player && player.role === 'wolf'
      ? SW_LIMITS.VISION_RADIUS_WOLF
      : SW_LIMITS.VISION_RADIUS_GOOD;
  }

  function isPlayerFadedDisconnect(p, now) {
    return Boolean(p && !p.isBot && p.disconnectedAt > 0 && now - p.disconnectedAt >= timers.disconnectFadeMs);
  }

  function buildSnapshot(room, viewerPid, now = Date.now()) {
    const sw = ensureSw(room);
    const viewer = sw.players[viewerPid];
    if (!viewer) return null;

    const viewerIsGhost = Boolean(viewer.ghost || !viewer.alive);
    const vr = visionRadiusFor(viewer);
    const vrSq = vr * vr;

    const entities = [];
    for (const p of Object.values(sw.players)) {
      if (p.id === viewerPid || p.left) continue;
      if (p.ghost && !viewerIsGhost) continue;

      if (!viewerIsGhost) {
        const dx = p.x - viewer.x;
        const dz = p.z - viewer.z;
        if (dx * dx + dz * dz > vrSq) continue;
        if (!hasLineOfSight(viewer, p, SW_MAP_DESK)) continue;
      }

      let anim = SERVER_ONLY.ANIM.IDLE;
      if (now < p.morphUntil) anim = SERVER_ONLY.ANIM.MORPH;
      else if (now < p.slashAnimUntil) anim = SERVER_ONLY.ANIM.SLASH;
      else if (p.y > 0.05 && !p.ghost) anim = SERVER_ONLY.ANIM.JUMP;
      else if (now < p.drawingSkinUntil) anim = SERVER_ONLY.ANIM.DRAW;
      else if (p.moving) anim = SERVER_ONLY.ANIM.WALK;

      let flags = 0;
      if (p.carrying) flags |= SERVER_ONLY.FLAGS.CARRYING;
      if (p.holdStartedAt > 0) flags |= SERVER_ONLY.FLAGS.HOLDING;
      if (isPlayerFadedDisconnect(p, now)) flags |= SERVER_ONLY.FLAGS.DISCONNECTED;

      const shownSkin = p.disguised && p.skinRef ? p.skinRef : p.avatarRef;
      const emote = p.emote && now < p.emoteUntil ? p.emote : '';
      const eid = sw.eidOf[p.id] || assignNewEid(sw, p.id);
      entities.push([eid, round2(p.x), round2(p.y), round2(p.z), p.face, anim, shownSkin, flags, emote]);
    }

    const bodies = [];
    for (const b of sw.bodies) {
      if (!viewerIsGhost) {
        const dx = b.x - viewer.x;
        const dz = b.z - viewer.z;
        if (dx * dx + dz * dz > vrSq) continue;
        if (!hasLineOfSight(viewer, b, SW_MAP_DESK)) continue;
      }
      bodies.push([b.id, round2(b.x), round2(b.z), b.skinRef || 'p:1', Boolean(b.decalRef)]);
    }

    const decals = [];
    for (const d of sw.decals) {
      if (d.public) continue;
      if (!viewerIsGhost) {
        const dx = d.x - viewer.x;
        const dz = d.z - viewer.z;
        if (dx * dx + dz * dz > vrSq) continue;
        if (!hasLineOfSight(viewer, d, SW_MAP_DESK)) continue;
      }
      decals.push([d.id, round2(d.x), round2(d.z), d.ref, round2(d.rot)]);
    }

    const fx = [];
    for (const ev of sw.pendingFx) {
      if (!viewerIsGhost) {
        const dx = ev.x - viewer.x;
        const dz = ev.z - viewer.z;
        if (dx * dx + dz * dz > vrSq) continue;
        if (!hasLineOfSight(viewer, ev, SW_MAP_DESK)) continue;
      }
      fx.push([ev.type, round2(ev.x), round2(ev.z)]);
    }

    const morphPct = viewer.morphUntil > now
      ? clamp(1 - (viewer.morphUntil - now) / timers.morphMs, 0, 1)
      : 0;
    const holdPct = viewer.holdStartedAt > 0
      ? clamp((now - viewer.holdStartedAt) / timers.holdDurationMs, 0, 1)
      : 0;

    return {
      t: now,
      me: {
        x: round2(viewer.x),
        y: round2(viewer.y),
        z: round2(viewer.z),
        face: viewer.face,
        seq: viewer.input.seq,
        alive: viewer.alive,
        ghost: viewer.ghost,
        carrying: viewer.carrying || null,
        holdPct: round2(holdPct),
        morphPct: round2(morphPct),
        cds: {
          kill: Math.max(0, Math.ceil((viewer.killCooldownUntil - now) / 1000)),
          skin: Math.max(0, Math.ceil((viewer.skinCooldownUntil - now) / 1000)),
          sab: Math.max(0, Math.ceil((viewer.sabotageCooldownUntil - now) / 1000)),
        },
      },
      e: entities,
      b: bodies,
      d: decals,
      fx,
    };
  }

  function stepSimulation(room, dtSec = 1 / SW_LIMITS.TICK_HZ, now = Date.now()) {
    const sw = ensureSw(room);
    if (room.phase !== SW_PHASES.PLAYING) return;

    const dt = clamp(dtSec, 0.001, 0.15);
    let stateChanged = false;

    for (const hp of room.players || []) {
      const p = sw.players[hp.id];
      if (!p || p.isBot || p.left) continue;
      if (!hp.connected) {
        if (!p.disconnectedAt) p.disconnectedAt = now;
        if (now - p.disconnectedAt >= timers.disconnectLeftMs) {
          p.left = true;
          p.alive = false;
          p.ghost = true;
          p.input.mx = 0;
          p.input.mz = 0;
          p.input.jump = false;
          stateChanged = true;
        }
      } else if (p.disconnectedAt) {
        p.disconnectedAt = 0;
      }
    }

    if (sw.practiceMode) {
      stepBotsMove(room, dt, now);
    }

    for (const p of Object.values(sw.players)) {
      if (p.left) continue;
      const stale = !p.isBot && now - p.lastInputAt > SW_LIMITS.INPUT_STALE_MS;
      const locked = Boolean(
        now < p.drawingSkinUntil ||
        now < p.morphUntil ||
        p.disconnectedAt > 0 ||
        p.holdStartedAt > 0,
      );
      const mx = stale || locked ? 0 : p.input.mx;
      const mz = stale || locked ? 0 : p.input.mz;
      const jump = stale || locked ? false : Boolean(p.input.jump);

      const moved = resolveMove(
        p,
        { mx, mz, jump },
        dt,
        SW_MAP_DESK,
        { ghost: p.ghost, locked, now },
      );
      p.x = moved.x;
      p.y = moved.y;
      p.vy = moved.vy;
      p.z = moved.z;
      p.face = moved.face;
      p.moving = moved.moving;
      p.jumpCooldownUntil = moved.jumpCooldownUntil;
      p.input.jump = false;
    }

    if (stateChanged) {
      onStateChange(room);
    }
  }

  function startPlayingLoop(room) {
    clearTickInterval(room);
    const sw = ensureSw(room);
    sw.lastTickAt = Date.now();
    const tickMs = Math.max(10, Math.floor(timers.tickMs || 67));
    const handle = setInterval(() => {
      if (!room.sw || room.phase !== SW_PHASES.PLAYING || room.sw.tickInterval !== handle) {
        clearInterval(handle);
        if (room.sw && room.sw.tickInterval === handle) room.sw.tickInterval = null;
        return;
      }
      const now = Date.now();
      const dtSec = Math.min(0.15, Math.max(0.01, (now - room.sw.lastTickAt) / 1000));
      room.sw.lastTickAt = now;
      stepSimulation(room, dtSec, now);
      onRealtimeTick(room, (viewerPid) => buildSnapshot(room, viewerPid, now));
      room.sw.pendingFx = [];
    }, tickMs);
    if (typeof handle.unref === 'function') handle.unref();
    sw.tickInterval = handle;
  }

  function enterPlayingPhase(room) {
    const sw = ensureSw(room);
    if (room.phase !== SW_PHASES.ROLE_REVEAL) return;
    clearPhaseTimer(room);
    room.phase = SW_PHASES.PLAYING;
    sw.timerEndsAt = sw.bomb ? sw.bomb.endsAt : null;
    startPlayingLoop(room);
    onStateChange(room);
  }

  function finishDrawPhase(room) {
    const sw = ensureSw(room);
    if (room.phase !== SW_PHASES.DRAW) return;
    clearPhaseTimer(room);

    for (const p of Object.values(sw.players)) {
      if (!p.drawDone) {
        p.avatarRef = p.prevAvatarRef || `p:${randomInt(SERVER_ONLY.PRESET_COUNT) + 1}`;
        p.drawDone = true;
      }
    }

    room.phase = SW_PHASES.ROLE_REVEAL;
    schedulePhaseTimer(room, timers.roleRevealMs, () => enterPlayingPhase(room));
    onStateChange(room);
  }

  function startGame(room, requesterId) {
    if (requesterId !== room.hostId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được bắt đầu.' };
    }
    if (room.phase !== SW_PHASES.LOBBY) {
      return { ok: false, error: 'Trò chơi đã bắt đầu.' };
    }

    const humanPlayers = Array.isArray(room.players) ? room.players : [];
    const count = humanPlayers.length;

    if (count < 1) {
      return { ok: false, error: 'Cần ít nhất 1 người chơi.' };
    }
    if (count > SW_LIMITS.MAX_PLAYERS) {
      return { ok: false, error: `Tối đa ${SW_LIMITS.MAX_PLAYERS} người chơi.` };
    }
    if (count > 1 && count < SW_LIMITS.MULTI_MIN_PLAYERS) {
      return { ok: false, error: 'Cần tối thiểu 4 người chơi (hoặc chơi 1 mình để Luyện tập đơn).' };
    }

    const sw = ensureSw(room);
    const practiceMode = count === 1;

    if (!practiceMode) {
      const requestedWolves = sw.config.wolfCount === 'auto'
        ? wolfCountFor(count)
        : sw.config.wolfCount;
      if (requestedWolves >= count - requestedWolves) {
        return { ok: false, error: `Cần thêm người để chơi với ${requestedWolves} Sói (Sói phải ít hơn Người tốt).` };
      }
    }

    const prevAvatars = {};
    for (const hp of humanPlayers) {
      const old = sw.players[hp.id];
      if (old && !old.isBot && old.avatarRef && old.avatarRef.startsWith('i:') && sw.images.has(old.avatarRef.slice(2))) {
        prevAvatars[hp.id] = old.avatarRef;
      }
    }

    clearAllTimers(room);
    sw.round += 1;
    sw.practiceMode = practiceMode;
    sw.players = {};
    sw.eidOf = {};
    sw.pidOfEid = {};
    sw.bodies = [];
    sw.decals = [];
    sw.bomb = null;
    sw.meeting = null;
    sw.winner = null;
    sw.fxEvents = [];
    sw.pendingFx = [];

    const totalEntities = practiceMode ? 1 + SW_LIMITS.PRACTICE_BOT_COUNT : count;
    const spawns = getSpawnPositions(totalEntities);

    humanPlayers.forEach((hp, idx) => {
      const sp = spawns[idx];
      const rec = buildPlayerRecord({
        id: hp.id,
        name: hp.name,
        isBot: false,
        x: sp.x,
        z: sp.z,
        face: sp.face,
        prevAvatarRef: prevAvatars[hp.id] || null,
        presetIdx: (idx % SERVER_ONLY.PRESET_COUNT) + 1,
        drawDone: false,
      });
      sw.players[hp.id] = rec;
      assignNewEid(sw, hp.id);
    });

    if (practiceMode) {
      for (let i = 0; i < SW_LIMITS.PRACTICE_BOT_COUNT; i += 1) {
        const botId = `bot_${i + 1}`;
        const sp = spawns[1 + i];
        const rec = buildPlayerRecord({
          id: botId,
          name: BOT_NAMES[i] || `Bot ${i + 1}`,
          isBot: true,
          x: sp.x,
          z: sp.z,
          face: sp.face,
          prevAvatarRef: null,
          presetIdx: (i % SERVER_ONLY.PRESET_COUNT) + 1,
          drawDone: true,
        });
        rec.avatarRef = `p:${(i % SERVER_ONLY.PRESET_COUNT) + 1}`;
        sw.players[botId] = rec;
        assignNewEid(sw, botId);
      }
    }

    pruneImagesOnRestart(sw);

    const drawMs = typeof timers.drawMs === 'number'
      ? timers.drawMs
      : sw.config.drawSeconds * 1000;

    room.phase = SW_PHASES.DRAW;
    schedulePhaseTimer(room, drawMs, () => finishDrawPhase(room));

    return { ok: true };
  }

  function resetToLobbyInternal(room) {
    const sw = ensureSw(room);
    clearAllTimers(room);

    const keptPlayers = {};
    for (const hp of room.players || []) {
      const old = sw.players[hp.id];
      if (old && !old.isBot && old.avatarRef && old.avatarRef.startsWith('i:')) {
        keptPlayers[hp.id] = {
          isBot: false,
          avatarRef: old.avatarRef,
          skinRef: null,
        };
      }
    }

    sw.practiceMode = false;
    sw.players = keptPlayers;
    sw.eidOf = {};
    sw.pidOfEid = {};
    sw.bodies = [];
    sw.decals = [];
    sw.bomb = null;
    sw.meeting = null;
    sw.winner = null;
    sw.fxEvents = [];
    sw.pendingFx = [];
    sw.timerEndsAt = null;
    pruneImagesOnRestart(sw);

    room.phase = SW_PHASES.LOBBY;
    return { ok: true };
  }

  function restartToLobby(room, requesterId) {
    if (requesterId !== room.hostId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được mở ván mới.' };
    }
    return resetToLobbyInternal(room);
  }

  function handleEndPractice(room, requesterId) {
    const sw = ensureSw(room);
    if (requesterId !== room.hostId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được kết thúc luyện tập.' };
    }
    if (!sw.practiceMode) {
      return { ok: false, error: 'Chỉ dùng được trong chế độ Luyện tập đơn.' };
    }
    return resetToLobbyInternal(room);
  }

  function checkAllDrawn(room) {
    const sw = ensureSw(room);
    const all = Object.values(sw.players);
    if (all.length > 0 && all.every((p) => p.drawDone)) {
      finishDrawPhase(room);
    }
  }

  function handleSubmitDrawing(room, playerId, payload = {}) {
    const sw = ensureSw(room);
    const player = sw.players[playerId];
    if (!player || player.isBot) {
      return { ok: false, error: 'Người chơi không hợp lệ.' };
    }
    const kind = payload && payload.kind;
    if (kind !== 'avatar' && kind !== 'skin' && kind !== 'decal') {
      return { ok: false, error: 'Loại bản vẽ không hợp lệ.' };
    }

    if (kind === 'avatar') {
      if (room.phase !== SW_PHASES.DRAW) {
        return { ok: false, error: 'Không phải pha vẽ avatar.' };
      }
      const validated = validatePng(payload.png, 'avatar');
      if (!validated.ok) return validated;
      const stored = storeImage(sw, validated);
      if (!stored.ok) return stored;
      player.avatarRef = stored.ref;
      player.prevAvatarRef = stored.ref;
      player.drawDone = true;
      checkAllDrawn(room);
      return { ok: true, ref: stored.ref };
    }

    return { ok: false, error: 'Chế độ vẽ này chưa mở trong pha hiện tại.' };
  }

  function handleKeepAvatar(room, playerId) {
    const sw = ensureSw(room);
    if (room.phase !== SW_PHASES.DRAW) {
      return { ok: false, error: 'Chỉ dùng được trong pha vẽ avatar.' };
    }
    const player = sw.players[playerId];
    if (!player || player.isBot) {
      return { ok: false, error: 'Người chơi không hợp lệ.' };
    }
    if (!player.prevAvatarRef) {
      return { ok: false, error: 'Chưa có hình vẽ cũ để giữ lại.' };
    }
    player.avatarRef = player.prevAvatarRef;
    player.drawDone = true;
    checkAllDrawn(room);
    return { ok: true, ref: player.avatarRef };
  }

  function handleFetchImages(room, _playerId, payload = {}) {
    const sw = ensureSw(room);
    const refs = payload && Array.isArray(payload.refs) ? payload.refs : [];
    const images = fetchImages(sw, refs);
    return { ok: true, skipBroadcast: true, images };
  }

  function handleHostHideImage(room, requesterId, payload = {}) {
    if (requesterId !== room.hostId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được ẩn tranh.' };
    }
    const sw = ensureSw(room);
    const ref = payload && typeof payload.ref === 'string' ? payload.ref : '';
    if (!ref.startsWith('i:')) {
      return { ok: false, error: 'Mã ảnh không hợp lệ.' };
    }
    const replaced = replaceImageRef(sw, ref, 'p:1');
    return { ok: true, replaced };
  }

  function handleEvent(room, playerId, eventName, payload = {}) {
    switch (eventName) {
      case 'sw:submitDrawing':
        return handleSubmitDrawing(room, playerId, payload);
      case 'sw:keepAvatar':
        return handleKeepAvatar(room, playerId);
      case 'sw:fetchImages':
        return handleFetchImages(room, playerId, payload);
      case 'sw:hostHideImage':
        return handleHostHideImage(room, playerId, payload);
      case 'sw:endPractice':
        return handleEndPractice(room, playerId);
      default:
        return { ok: false, error: `Sự kiện "${eventName}" chưa được hỗ trợ trong Scribble Wolf.` };
    }
  }

  function handleRealtimeInput(room, playerId, payload = {}) {
    const sw = ensureSw(room);
    if (room.phase !== SW_PHASES.PLAYING) return { ok: false };
    const player = sw.players[playerId];
    if (!player || player.isBot || player.left) return { ok: false };
    const event = payload && payload.event ? payload.event : 'sw:input';
    if (event !== 'sw:input') return { ok: false };
    const data = payload && payload.payload ? payload.payload : payload;
    if (!data || typeof data !== 'object') return { ok: false };

    const mx = clamp(Number(data.mx) || 0, -1, 1);
    const mz = clamp(Number(data.mz) || 0, -1, 1);
    player.input.mx = mx;
    player.input.mz = mz;
    player.input.interact = Boolean(data.interact);
    if (data.jump) player.input.jump = true;
    const seq = Math.floor(Number(data.seq) || 0);
    if (seq >= player.input.seq) player.input.seq = seq;
    player.lastInputAt = Date.now();
    return { ok: true };
  }

  function sanitizeStateForPlayer(room, viewerPlayerId) {
    const sw = ensureSw(room);
    const now = Date.now();
    const isLobby = room.phase === SW_PHASES.LOBBY;
    const isPlaying = room.phase === SW_PHASES.PLAYING;
    const me = sw.players[viewerPlayerId] || null;
    const allSwPlayers = Object.values(sw.players);

    const drawList = !isLobby
      ? allSwPlayers.map((p) => ({
          id: p.id,
          name: p.name,
          isBot: p.isBot,
          avatarRef: p.avatarRef,
          drawDone: p.drawDone,
          isSelf: p.id === viewerPlayerId,
        }))
      : [];

    const drawDoneCount = drawList.filter((p) => p.drawDone).length;

    const topPlayers = (room.players || []).map((p) => {
      const sp = sw.players[p.id];
      const base = {
        id: p.id,
        name: p.name,
        connected: p.connected,
        isHost: p.id === room.hostId,
        isSelf: p.id === viewerPlayerId,
      };
      if (!isPlaying || (me && me.ghost) || p.id === viewerPlayerId) {
        base.alive = sp ? sp.alive : true;
      }
      return base;
    });

    return {
      gameType: 'scribble-wolf',
      code: room.code,
      hostId: room.hostId,
      myPlayerId: viewerPlayerId,
      phase: room.phase,
      players: topPlayers,
      timerEndsAt: sw.timerEndsAt || null,
      serverNow: now,
      sw: {
        config: sanitizeLobbyConfig(room),
        practiceMode: sw.practiceMode,
        round: sw.round,
        drawDoneCount,
        drawTotalCount: drawList.length,
        drawPlayers: drawList,
        me: me
          ? {
              id: me.id,
              role: room.phase === SW_PHASES.PLAYING || room.phase === SW_PHASES.ROLE_REVEAL || room.phase === SW_PHASES.GAME_OVER ? me.role : null,
              avatarRef: me.avatarRef,
              prevAvatarRef: me.prevAvatarRef,
              drawDone: me.drawDone,
              alive: me.alive,
              ghost: me.ghost,
              x: round2(me.x),
              y: round2(me.y),
              z: round2(me.z),
            }
          : null,
        effectiveWolfCount: sw.practiceMode
          ? 1
          : resolveWolfCount((room.players || []).length, sw.config.wolfCount),
      },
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
    stepSimulation,
    buildSnapshot,
    enterPlayingPhase,
  };
}

module.exports = { createScribbleWolfEngine };
