'use strict';

const crypto = require('node:crypto');
const {
  SW_PHASES,
  SW_LIMITS,
  DEFAULT_CONFIG,
  BOT_NAMES,
  EMOTES,
  SW_ITEMS,
  SERVER_ONLY,
  SW_MAP_DESK,
  wolfCountFor,
  resolveWolfCount,
  clamp,
  dist2D,
  resolveMove,
  hasLineOfSight,
  getSpawnPositions,
  isInPlateZone,
  pickRandomBombSpot,
} = require('./rules');
const {
  validatePng,
  storeImage,
  fetchImages,
  pruneImagesOnRestart,
  replaceImageRef,
} = require('./images');
const {
  assignTasksToPlayers,
  getStationById,
  computeTaskProgress,
  validateTraceSubmission,
  validateSpinSubmission,
} = require('./tasks');
const {
  stepBotsMove,
  stepBotsKill,
  stepBotsActions,
  stepBotsMeeting,
} = require('./bots');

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
    lightsOutEndsAt: 0,
    mapItems: [],
    nextItemSpawnAt: 0,
    summons: [],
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
    if (!Array.isArray(room.sw.mapItems)) room.sw.mapItems = [];
    if (!Array.isArray(room.sw.summons)) room.sw.summons = [];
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

  function clearMeetingInterval(room) {
    if (room.sw && room.sw.meetingInterval) {
      clearInterval(room.sw.meetingInterval);
      room.sw.meetingInterval = null;
    }
  }

  function clearAllTimers(room) {
    clearPhaseTimer(room);
    clearTickInterval(room);
    clearMeetingInterval(room);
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
      itemsEnabled: sw.config.itemsEnabled !== false,
      showNames: Boolean(sw.config.showNames),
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

    if (Object.prototype.hasOwnProperty.call(patch, 'itemsEnabled')) {
      cfg.itemsEnabled = Boolean(patch.itemsEnabled);
    }

    if (Object.prototype.hasOwnProperty.call(patch, 'showNames')) {
      cfg.showNames = Boolean(patch.showNames);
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
      skinTargetPid: null,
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
      item: null,
      magnifierUntil: 0,
      speedUntil: 0,
      bubbleRef: null,
      bubbleUntil: 0,
      bubbleCooldownUntil: 0,
      holdStartedAt: 0,
      holdTarget: null,
      emote: null,
      emoteUntil: 0,
      lastEmoteAt: 0,
      slashAnimUntil: 0,
      disconnectedAt: 0,
      moving: false,
      jumping: false,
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

  function getPlayerVisionRadius(sw, player, now = Date.now()) {
    if (!player) return SW_LIMITS.VISION_RADIUS_GOOD;
    let vr = player.role === 'wolf'
      ? SW_LIMITS.VISION_RADIUS_WOLF
      : ((sw && sw.lightsOutEndsAt > now) ? SW_LIMITS.LIGHTS_VISION_GOOD : SW_LIMITS.VISION_RADIUS_GOOD);
    if (player.magnifierUntil > now) vr *= SW_LIMITS.MAGNIFIER_BONUS;
    return vr;
  }

  function getPlayerSpeed(player, now = Date.now()) {
    let spd = SW_LIMITS.PLAYER_SPEED;
    if (player && player.speedUntil > now) spd *= SW_LIMITS.SPEED_INK_MULT;
    return spd;
  }

  const ITEM_KINDS = Object.keys(SW_ITEMS);

  function spawnMapItem(sw, now = Date.now()) {
    if (!sw.config.itemsEnabled) return null;
    if (sw.mapItems.length >= SW_LIMITS.MAX_MAP_ITEMS) return null;
    const spots = Array.isArray(SW_MAP_DESK.itemSpots) ? SW_MAP_DESK.itemSpots : [];
    const occupied = new Set(sw.mapItems.map((it) => it.spotId));
    const free = spots.filter((s) => !occupied.has(s.id));
    if (free.length === 0) return null;
    const spot = free[randomInt(free.length)];
    const kind = ITEM_KINDS[randomInt(ITEM_KINDS.length)];
    const item = {
      id: `it_${crypto.randomBytes(2).toString('hex')}`,
      spotId: spot.id,
      kind,
      x: spot.x,
      z: spot.z,
      spawnedAt: now,
    };
    sw.mapItems.push(item);
    return item;
  }

  function findNearestErasable(sw, pos) {
    let best = null;
    let bestDist = SW_LIMITS.ERASE_RANGE;
    for (let i = 0; i < sw.decals.length; i += 1) {
      const d = sw.decals[i];
      const dist = dist2D(pos.x, pos.z, d.x, d.z);
      if (dist <= bestDist) {
        bestDist = dist;
        best = { kind: 'decal', id: d.id, x: d.x, z: d.z };
      }
    }
    for (let i = 0; i < sw.summons.length; i += 1) {
      const s = sw.summons[i];
      const dist = dist2D(pos.x, pos.z, s.x, s.z);
      if (dist <= bestDist) {
        bestDist = dist;
        best = { kind: 'summon', id: s.id, x: s.x, z: s.z };
      }
    }
    return best;
  }

  function isPlayerFadedDisconnect(p, now) {
    return Boolean(p && !p.isBot && p.disconnectedAt > 0 && now - p.disconnectedAt >= timers.disconnectFadeMs);
  }

  function buildSnapshot(room, viewerPid, now = Date.now()) {
    const sw = ensureSw(room);
    const viewer = sw.players[viewerPid];
    if (!viewer) return null;

    const viewerIsGhost = Boolean(viewer.ghost || !viewer.alive);
    const vr = getPlayerVisionRadius(sw, viewer, now);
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
      else if (p.jumping && !p.ghost) anim = SERVER_ONLY.ANIM.JUMP;
      else if (now < p.drawingSkinUntil) anim = SERVER_ONLY.ANIM.DRAW;
      else if (p.moving) anim = SERVER_ONLY.ANIM.WALK;

      let flags = 0;
      if (p.carrying) flags |= SERVER_ONLY.FLAGS.CARRYING;
      if (p.holdStartedAt > 0) flags |= SERVER_ONLY.FLAGS.HOLDING;
      if (isPlayerFadedDisconnect(p, now)) flags |= SERVER_ONLY.FLAGS.DISCONNECTED;

      const shownSkin = p.disguised && p.skinRef ? p.skinRef : p.avatarRef;
      const bubble = p.bubbleRef && now < p.bubbleUntil ? p.bubbleRef : '';
      const emote = bubble || (p.emote && now < p.emoteUntil ? p.emote : '');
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
    const holdTargetDur = viewer.holdTarget && viewer.holdTarget.kind === 'switch'
      ? timers.switchHoldMs
      : timers.holdDurationMs;
    const holdPct = viewer.holdStartedAt > 0
      ? clamp((now - viewer.holdStartedAt) / holdTargetDur, 0, 1)
      : 0;

    const viewerAlive = Boolean(viewer.alive && !viewer.ghost && !viewer.left);
    const canKill = Boolean(
      viewerAlive && viewer.role === 'wolf' &&
      now >= viewer.killCooldownUntil && now >= viewer.morphUntil && now >= viewer.drawingSkinUntil &&
      Object.values(sw.players).some((t) =>
        t.id !== viewerPid && t.alive && !t.ghost && !t.left && t.role !== 'wolf' &&
        !isPlayerFadedDisconnect(t, now) &&
        dist2D(viewer.x, viewer.z, t.x, t.z) <= SW_LIMITS.KILL_RANGE &&
        hasLineOfSight(viewer, t, SW_MAP_DESK),
      ),
    );
    const canReport = Boolean(
      viewerAlive &&
      sw.bodies.some((b) => b.reportableAt <= now && dist2D(viewer.x, viewer.z, b.x, b.z) <= SW_LIMITS.REPORT_RANGE),
    );
    const canEmergency = Boolean(
      viewerAlive && !sw.bomb && viewer.emergencyLeft > 0 && isInPlateZone(viewer, SW_MAP_DESK),
    );
    const nearBomb = Boolean(
      viewerAlive && sw.bomb && dist2D(viewer.x, viewer.z, sw.bomb.x, sw.bomb.z) <= SW_LIMITS.HOLD_RANGE + 0.4,
    );
    const lightsOut = sw.lightsOutEndsAt > now;
    const nearSwitch = Boolean(
      viewerAlive && lightsOut && SW_MAP_DESK.lampSwitch &&
      dist2D(viewer.x, viewer.z, SW_MAP_DESK.lampSwitch.x, SW_MAP_DESK.lampSwitch.z) <= SW_LIMITS.HOLD_RANGE + 0.5,
    );
    const nearItem = viewerAlive && sw.config.itemsEnabled
      ? sw.mapItems.find((it) => dist2D(viewer.x, viewer.z, it.x, it.z) <= SW_LIMITS.ITEM_PICKUP_RANGE)
      : null;
    const canErase = Boolean(viewerAlive && viewer.item === 'eraser' && findNearestErasable(sw, viewer));
    let nearTaskId = null;
    if (viewerAlive && Array.isArray(viewer.tasks)) {
      const nt = viewer.tasks.find((t) => {
        if (t.done) return false;
        const stId = t.type === 'fetch' && t.step === 1 ? t.dropStationId : t.stationId;
        const st = getStationById(stId);
        return st && dist2D(viewer.x, viewer.z, st.x, st.z) <= SW_LIMITS.STATION_RANGE;
      });
      if (nt) nearTaskId = nt.id;
    }

    const visItems = [];
    for (const it of sw.mapItems) {
      if (!viewerIsGhost) {
        const dx = it.x - viewer.x;
        const dz = it.z - viewer.z;
        if (dx * dx + dz * dz > vrSq) continue;
      }
      visItems.push([it.id, it.kind, round2(it.x), round2(it.z)]);
    }
    const visSummons = [];
    for (const sm of sw.summons) {
      if (!viewerIsGhost) {
        const dx = sm.x - viewer.x;
        const dz = sm.z - viewer.z;
        if (dx * dx + dz * dz > vrSq) continue;
        if (!hasLineOfSight(viewer, sm, SW_MAP_DESK)) continue;
      }
      visSummons.push([sm.id, round2(sm.x), round2(sm.z), sm.ref]);
    }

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
        item: viewer.item || null,
        nearItemId: nearItem ? nearItem.id : null,
        nearSwitch,
        canErase,
        spd: viewer.speedUntil > now ? 1 : 0,
        mag: viewer.magnifierUntil > now ? 1 : 0,
        lo: lightsOut ? 1 : 0,
        bub: (viewer.bubbleRef && viewer.bubbleUntil > now ? viewer.bubbleRef : '') || (viewer.emote && viewer.emoteUntil > now ? viewer.emote : ''),
        holdPct: round2(holdPct),
        morphPct: round2(morphPct),
        canKill,
        canReport,
        canEmergency,
        nearBomb,
        nearTaskId,
        cds: {
          kill: Math.max(0, Math.ceil((viewer.killCooldownUntil - now) / 1000)),
          skin: Math.max(0, Math.ceil((viewer.skinCooldownUntil - now) / 1000)),
          sab: Math.max(0, Math.ceil((viewer.sabotageCooldownUntil - now) / 1000)),
        },
      },
      e: entities,
      b: bodies,
      d: decals,
      it: visItems,
      sm: visSummons,
      fx,
    };
  }

  function assignRoles(room) {
    const sw = ensureSw(room);
    const list = Object.values(sw.players);
    for (const p of list) {
      p.role = 'good';
    }
    if (sw.practiceMode) {
      const human = list.find((p) => !p.isBot);
      const bots = list.filter((p) => p.isBot);
      if (sw.config.practiceRole === 'good' && bots.length > 0) {
        if (human) human.role = 'good';
        const wolfIdx = randomInt(bots.length);
        bots[wolfIdx].role = 'wolf';
      } else {
        if (human) human.role = 'wolf';
      }
      return;
    }

    const total = list.length;
    const wolvesNeeded = resolveWolfCount(total, sw.config.wolfCount);
    // Fisher-Yates shuffle using crypto.randomInt
    const indices = list.map((_, i) => i);
    for (let i = indices.length - 1; i > 0; i -= 1) {
      const j = randomInt(i + 1);
      const tmp = indices[i];
      indices[i] = indices[j];
      indices[j] = tmp;
    }
    for (let k = 0; k < wolvesNeeded; k += 1) {
      list[indices[k]].role = 'wolf';
    }
  }

  function finalizeBodyDecal(room, body, ref, now = Date.now()) {
    const sw = ensureSw(room);
    if (!body || body.decalRef) return false;
    const finalRef = ref || `d:${randomInt(SERVER_ONLY.DECAL_PRESET_COUNT) + 1}`;
    body.decalRef = finalRef;
    body.reportableAt = now;
    const victim = sw.players[body.pid];
    if (victim) {
      victim.deathDrawUntil = 0;
      victim.ghost = true;
      victim.alive = false;
    }
    const rot = round2((randomInt(61) - 30) / 100); // [-0.3, +0.3]
    sw.decals.push({
      id: `d_${crypto.randomBytes(3).toString('hex')}`,
      x: body.x,
      z: body.z,
      ref: finalRef,
      rot,
      public: false,
    });
    sw.pendingFx.push({ type: 'ink', x: body.x, z: body.z });
    return true;
  }

  function canToggleDisguise(room, wolf) {
    const sw = ensureSw(room);
    const now = Date.now();
    for (const other of Object.values(sw.players)) {
      if (other.id === wolf.id || other.left || !other.alive || other.ghost) continue;
      if (other.role === 'wolf') continue;
      const vr = getPlayerVisionRadius(sw, other, now);
      if (dist2D(other.x, other.z, wolf.x, wolf.z) <= vr && hasLineOfSight(other, wolf, SW_MAP_DESK)) {
        return { ok: false, error: 'Đang có người nhìn thấy bạn! Hãy nấp sau vật cản để lột da.' };
      }
    }
    return { ok: true };
  }

  function executeKill(room, wolfId, now = Date.now()) {
    const sw = ensureSw(room);
    if (room.phase !== SW_PHASES.PLAYING) {
      return { ok: false, error: 'Chỉ chém được trong pha chơi.' };
    }
    const wolf = sw.players[wolfId];
    if (!wolf || !wolf.alive || wolf.ghost || wolf.left) {
      return { ok: false, error: 'Bạn không thể hành động.' };
    }
    if (wolf.role !== 'wolf') {
      return { ok: false, error: 'Chỉ Sói mới được chém.' };
    }
    if (now < wolf.killCooldownUntil) {
      return { ok: false, error: 'Chiêu chém đang hồi.' };
    }
    if (now < wolf.drawingSkinUntil) {
      return { ok: false, error: 'Không thể chém khi đang vẽ da giả.' };
    }
    if (now < wolf.morphUntil) {
      return { ok: false, error: 'Không thể chém khi đang biến hình.' };
    }

    // Server selects closest valid target within KILL_RANGE & LOS
    let target = null;
    let bestDist = Infinity;
    for (const p of Object.values(sw.players)) {
      if (p.id === wolfId || !p.alive || p.ghost || p.left) continue;
      if (p.role === 'wolf') continue;
      if (isPlayerFadedDisconnect(p, now)) continue;
      const d = dist2D(wolf.x, wolf.z, p.x, p.z);
      if (d > SW_LIMITS.KILL_RANGE) continue;
      if (!hasLineOfSight(wolf, p, SW_MAP_DESK)) continue;
      if (d < bestDist) {
        bestDist = d;
        target = p;
      }
    }

    if (!target) {
      return { ok: false, error: 'Không có mục tiêu hợp lệ trong tầm chém.' };
    }

    // Execute kill
    target.alive = false;
    target.ghost = false; // becomes ghost after decal is placed
    target.carrying = null;
    target.holdStartedAt = 0;
    target.input.mx = 0;
    target.input.mz = 0;
    target.input.jump = false;
    target.deathDrawUntil = target.isBot ? now + timers.botDecalDelayMs : now + timers.deathDrawMs;

    const body = {
      id: `b_${crypto.randomBytes(3).toString('hex')}`,
      pid: target.id,
      x: round2(target.x),
      z: round2(target.z),
      skinRef: target.disguised && target.skinRef ? target.skinRef : target.avatarRef,
      decalRef: null,
      reportableAt: Infinity,
      isBot: target.isBot,
    };
    sw.bodies.push(body);

    const cdMs = sw.config.killCooldownSec * 1000;
    for (const w of Object.values(sw.players)) {
      if (w.role === 'wolf') {
        w.killCooldownUntil = now + cdMs;
      }
    }
    wolf.slashAnimUntil = now + 400;
    sw.pendingFx.push({ type: 'slash', x: round2(target.x), z: round2(target.z) });

    return { ok: true, targetId: target.id, bodyId: body.id };
  }

  function handleStartSkinDraw(room, playerId, payload = {}) {
    const sw = ensureSw(room);
    if (room.phase !== SW_PHASES.PLAYING) {
      return { ok: false, error: 'Chỉ vẽ da giả trong pha chơi.' };
    }
    const wolf = sw.players[playerId];
    const now = Date.now();
    if (!wolf || wolf.role !== 'wolf' || !wolf.alive || wolf.ghost) {
      return { ok: false, error: 'Chỉ Sói còn sống mới vẽ được da giả.' };
    }
    if (wolf.disguised) {
      return { ok: false, error: 'Hãy lột da về dạng gốc trước khi vẽ lại.' };
    }
    if (now < wolf.skinCooldownUntil) {
      return { ok: false, error: 'Đang hồi chiêu vẽ da giả.' };
    }
    const targetPid = payload && typeof payload.targetPid === 'string' ? payload.targetPid : '';
    const target = sw.players[targetPid];
    if (!target || target.id === playerId || !target.alive || target.left) {
      return { ok: false, error: 'Mục tiêu vẽ nhái không hợp lệ.' };
    }
    wolf.drawingSkinUntil = now + timers.skinDrawMs;
    wolf.skinTargetPid = targetPid;
    wolf.input.mx = 0;
    wolf.input.mz = 0;
    wolf.input.jump = false;
    return { ok: true, endsAt: wolf.drawingSkinUntil, targetRef: target.avatarRef };
  }

  function handleCancelSkinDraw(room, playerId) {
    const sw = ensureSw(room);
    const wolf = sw.players[playerId];
    if (!wolf) return { ok: false, error: 'Người chơi không hợp lệ.' };
    wolf.drawingSkinUntil = 0;
    wolf.skinTargetPid = null;
    return { ok: true };
  }

  function handleToggleDisguise(room, playerId) {
    const sw = ensureSw(room);
    if (room.phase !== SW_PHASES.PLAYING) {
      return { ok: false, error: 'Chỉ lột da được trong pha chơi.' };
    }
    const wolf = sw.players[playerId];
    const now = Date.now();
    if (!wolf || wolf.role !== 'wolf' || !wolf.alive || wolf.ghost) {
      return { ok: false, error: 'Chỉ Sói còn sống mới lột da được.' };
    }
    if (!wolf.skinRef) {
      return { ok: false, error: 'Bạn chưa vẽ Da giả nào.' };
    }
    if (now < wolf.drawingSkinUntil) {
      return { ok: false, error: 'Đang vẽ da giả.' };
    }
    if (now < wolf.morphUntil) {
      return { ok: false, error: 'Đang biến hình.' };
    }
    const check = canToggleDisguise(room, wolf);
    if (!check.ok) return check;

    wolf.morphTarget = !wolf.disguised;
    wolf.morphUntil = now + timers.morphMs;
    wolf.input.mx = 0;
    wolf.input.mz = 0;
    wolf.input.jump = false;
    sw.pendingFx.push({ type: 'morph', x: round2(wolf.x), z: round2(wolf.z) });
    return { ok: true, morphUntil: wolf.morphUntil, targetDisguised: wolf.morphTarget };
  }

  function checkWinCondition(room) {
    const sw = ensureSw(room);
    if (room.phase === SW_PHASES.LOBBY || room.phase === SW_PHASES.DRAW || room.phase === SW_PHASES.ROLE_REVEAL || room.phase === SW_PHASES.GAME_OVER) {
      return false;
    }
    const list = Object.values(sw.players);
    const livingWolves = list.filter((p) => p.role === 'wolf' && p.alive && !p.left && !p.ghost).length;
    const livingGoods = list.filter((p) => p.role === 'good' && p.alive && !p.left && !p.ghost).length;

    let winner = null;
    if (livingWolves === 0) {
      winner = { team: 'good', reason: 'Đã loại bỏ hết Sói!' };
    } else if (livingWolves >= livingGoods) {
      winner = { team: 'wolf', reason: 'Phe Sói đã áp đảo số lượng!' };
    } else {
      const prog = computeTaskProgress(sw);
      if (prog.total > 0 && prog.pct >= 1) {
        winner = { team: 'good', reason: 'Đã hoàn thành 100% nhiệm vụ!' };
      }
    }

    if (winner) {
      triggerGameOver(room, winner);
      return true;
    }
    return false;
  }

  function triggerGameOver(room, winner) {
    const sw = ensureSw(room);
    clearAllTimers(room);
    sw.winner = winner;
    sw.bomb = null;
    sw.lightsOutEndsAt = 0;
    sw.timerEndsAt = null;
    room.phase = SW_PHASES.GAME_OVER;
    onStateChange(room);
  }

  function finalizeMeetingVotes(room) {
    const sw = ensureSw(room);
    if (room.phase !== SW_PHASES.MEETING_VOTE || !sw.meeting) return;
    clearPhaseTimer(room);
    clearMeetingInterval(room);

    const votes = sw.meeting.votes || {};
    const tally = {};
    for (const p of Object.values(sw.players)) {
      if (!p.alive || p.left || p.ghost) continue;
      const choice = Object.prototype.hasOwnProperty.call(votes, p.id) ? votes[p.id] : 'skip';
      tally[choice] = (tally[choice] || 0) + 1;
    }

    let topChoice = 'skip';
    let topCount = 0;
    let tie = false;
    for (const [k, v] of Object.entries(tally)) {
      if (v > topCount) {
        topChoice = k;
        topCount = v;
        tie = false;
      } else if (v === topCount) {
        tie = true;
      }
    }

    let ejectedId = null;
    let ejectedName = null;
    let ejectedRole = null;
    if (!tie && topChoice !== 'skip' && sw.players[topChoice]) {
      const target = sw.players[topChoice];
      target.alive = false;
      target.ghost = true;
      ejectedId = target.id;
      ejectedName = target.name;
      if (sw.config.confirmEjects) ejectedRole = target.role;
    }

    sw.meeting.result = {
      ejectedId,
      ejectedName,
      ejectedRole,
      tie: Boolean(tie),
      skipped: !tie && topChoice === 'skip',
      tally,
    };

    room.phase = SW_PHASES.MEETING_RESULT;
    schedulePhaseTimer(room, timers.meetingResultMs, () => {
      if (checkWinCondition(room)) return;
      resumePlayingAfterMeeting(room);
    });
    onStateChange(room);
  }

  function startMeetingVote(room) {
    const sw = ensureSw(room);
    if (room.phase !== SW_PHASES.MEETING_DISCUSS || !sw.meeting) return;
    clearPhaseTimer(room);
    room.phase = SW_PHASES.MEETING_VOTE;
    for (const p of Object.values(sw.players)) {
      if (p.bot) p.bot.voteAt = 0;
    }
    const voteMs = typeof timers.voteMs === 'number' ? timers.voteMs : sw.config.voteSec * 1000;
    schedulePhaseTimer(room, voteMs, () => finalizeMeetingVotes(room));
    onStateChange(room);
  }

  function startMeetingBotLoop(room) {
    clearMeetingInterval(room);
    const sw = ensureSw(room);
    if (!sw.practiceMode) return;
    const handle = setInterval(() => {
      if (!room.sw || (room.phase !== SW_PHASES.MEETING_DISCUSS && room.phase !== SW_PHASES.MEETING_VOTE) || room.sw.meetingInterval !== handle) {
        clearInterval(handle);
        if (room.sw && room.sw.meetingInterval === handle) room.sw.meetingInterval = null;
        return;
      }
      const now = Date.now();
      let changed = false;
      stepBotsMeeting(room, now, {
        botChat: (botId, text) => {
          const p = sw.players[botId];
          if (!p || !sw.meeting) return;
          sw.meeting.messages.push({
            id: `m_${crypto.randomBytes(3).toString('hex')}`,
            senderId: p.id,
            senderName: p.name,
            avatarRef: p.avatarRef,
            isBot: true,
            ghostOnly: false,
            kind: 'text',
            text,
            imageRef: null,
            at: now,
          });
          if (sw.meeting.messages.length > SW_LIMITS.MAX_MEETING_MESSAGES) sw.meeting.messages.shift();
          changed = true;
        },
        vote: (botId, target) => {
          const r = handleVote(room, botId, { target });
          if (r.ok) changed = true;
        },
      });
      if (changed && room.sw && (room.phase === SW_PHASES.MEETING_DISCUSS || room.phase === SW_PHASES.MEETING_VOTE)) {
        onStateChange(room);
      }
    }, 500);
    if (typeof handle.unref === 'function') handle.unref();
    sw.meetingInterval = handle;
  }

  function startMeeting(room, callerId, reason, bodyPid = null) {
    const sw = ensureSw(room);
    const now = Date.now();
    clearTickInterval(room);
    clearPhaseTimer(room);
    sw.bomb = null;
    sw.lightsOutEndsAt = 0;
    sw.summons = [];

    const list = Object.values(sw.players);
    const spawns = getSpawnPositions(list.length);
    list.forEach((p, idx) => {
      p.disguised = false;
      p.morphUntil = 0;
      p.drawingSkinUntil = 0;
      p.holdStartedAt = 0;
      p.holdTarget = null;
      p.bubbleRef = null;
      p.bubbleUntil = 0;
      p.magnifierUntil = 0;
      p.speedUntil = 0;
      p.input.mx = 0;
      p.input.mz = 0;
      p.input.jump = false;
      p.x = spawns[idx].x;
      p.z = spawns[idx].z;
      p.y = 0;
      p.vy = 0;
      p.face = spawns[idx].face;
      if (p.bot) {
        p.bot.chatted = false;
        p.bot.chatAt = 0;
        p.bot.voteAt = 0;
        p.bot.reportAt = 0;
      }
      if (!p.alive && !p.ghost && p.deathDrawUntil > now) {
        p.deathDrawUntil = Math.min(p.deathDrawUntil, now + timers.meetingDecalGraceMs);
      }
    });

    const reportedBody = bodyPid ? sw.bodies.find((b) => b.pid === bodyPid) : null;
    const victimPlayer = bodyPid ? sw.players[bodyPid] : null;
    const crimeSceneRef = reportedBody && reportedBody.decalRef ? reportedBody.decalRef : null;
    const victimAvatarRef = victimPlayer ? victimPlayer.avatarRef : null;

    for (const d of sw.decals) d.public = true;
    sw.bodies = sw.bodies.filter((b) => !b.decalRef && sw.players[b.pid] && sw.players[b.pid].deathDrawUntil > now);

    sw.meeting = {
      reason,
      callerId,
      bodyPid,
      crimeSceneRef,
      victimAvatarRef,
      messages: [],
      votes: {},
      result: null,
      graceUntil: now + timers.meetingDecalGraceMs,
    };

    room.phase = SW_PHASES.MEETING_DISCUSS;
    const discussMs = typeof timers.discussMs === 'number' ? timers.discussMs : sw.config.discussSec * 1000;
    schedulePhaseTimer(room, discussMs, () => startMeetingVote(room));
    startMeetingBotLoop(room);
    onStateChange(room);
    return { ok: true };
  }

  function resumePlayingAfterMeeting(room) {
    const sw = ensureSw(room);
    const now = Date.now();
    for (const b of sw.bodies) {
      if (!b.decalRef) finalizeBodyDecal(room, b, null, now);
    }
    sw.bodies = [];
    for (const d of sw.decals) d.public = true;
    sw.meeting = null;

    for (const p of Object.values(sw.players)) {
      if (p.role === 'wolf') {
        p.sabotageCooldownUntil = now + timers.bombCooldownAfterMeetingMs;
        if (!sw.practiceMode) p.killCooldownUntil = now + sw.config.killCooldownSec * 1000;
      }
    }

    room.phase = SW_PHASES.PLAYING;
    sw.timerEndsAt = null;
    startPlayingLoop(room);
    onStateChange(room);
  }

  function handleReport(room, playerId) {
    const sw = ensureSw(room);
    if (room.phase !== SW_PHASES.PLAYING) return { ok: false, error: 'Chỉ báo cáo xác trong pha chơi.' };
    const p = sw.players[playerId];
    if (!p || !p.alive || p.ghost || p.left) return { ok: false, error: 'Người đã loại không thể báo cáo.' };
    const now = Date.now();
    const body = sw.bodies.find((b) => b.reportableAt <= now && dist2D(p.x, p.z, b.x, b.z) <= SW_LIMITS.REPORT_RANGE);
    if (!body) return { ok: false, error: 'Không có xác nào sẵn sàng báo cáo ở gần.' };
    return startMeeting(room, playerId, 'report', body.pid);
  }

  function handleEmergency(room, playerId) {
    const sw = ensureSw(room);
    if (room.phase !== SW_PHASES.PLAYING) return { ok: false, error: 'Chỉ gọi họp khẩn trong pha chơi.' };
    const p = sw.players[playerId];
    if (!p || !p.alive || p.ghost || p.left) return { ok: false, error: 'Người đã loại không thể gọi họp khẩn.' };
    if (sw.bomb) return { ok: false, error: 'Đang có bom hẹn giờ! Hãy gỡ bom trước.' };
    if (p.emergencyLeft <= 0) return { ok: false, error: 'Bạn đã hết lượt gọi họp khẩn cấp.' };
    if (!isInPlateZone(p, SW_MAP_DESK)) return { ok: false, error: 'Hãy lại gần cái đĩa giữa bàn để bấm chuông.' };
    p.emergencyLeft -= 1;
    return startMeeting(room, playerId, 'emergency', null);
  }

  function handleSabotage(room, playerId, payload = {}) {
    const sw = ensureSw(room);
    if (room.phase !== SW_PHASES.PLAYING) return { ok: false, error: 'Chỉ phá hoại trong pha chơi.' };
    const p = sw.players[playerId];
    const now = Date.now();
    if (!p || p.role !== 'wolf' || !p.alive || p.ghost) return { ok: false, error: 'Chỉ Sói còn sống mới phá hoại được.' };
    if (sw.bomb) return { ok: false, error: 'Đang có một quả bom kích hoạt.' };
    if (sw.lightsOutEndsAt > now) return { ok: false, error: 'Đèn bàn đang bị tắt rồi!' };
    if (now < p.sabotageCooldownUntil) return { ok: false, error: 'Chiêu phá hoại đang hồi.' };

    const kind = payload && payload.kind === 'lights' ? 'lights' : 'bomb';
    if (kind === 'lights') {
      sw.lightsOutEndsAt = now + timers.lightsOutMs;
      sw.pendingFx.push({ type: 'lights_off', x: round2(p.x), z: round2(p.z) });
      for (const w of Object.values(sw.players)) {
        if (w.role === 'wolf') w.sabotageCooldownUntil = now + timers.bombCooldownMs;
      }
      return { ok: true, kind: 'lights', endsAt: sw.lightsOutEndsAt };
    }

    if (!sw.config.bombEnabled) return { ok: false, error: 'Bom hẹn giờ đang tắt ở phòng này.' };
    const site = pickRandomBombSpot(SW_MAP_DESK, () => randomInt(1000000) / 1000000);
    sw.bomb = {
      siteId: site.id,
      label: site.label,
      x: site.x,
      z: site.z,
      endsAt: now + timers.bombDurationMs,
      holdBy: {},
    };
    sw.timerEndsAt = sw.bomb.endsAt;
    for (const w of Object.values(sw.players)) {
      if (w.role === 'wolf') w.sabotageCooldownUntil = now + timers.bombCooldownMs;
    }
    return { ok: true, kind: 'bomb', siteId: site.id, endsAt: sw.bomb.endsAt };
  }

  function handlePickupItem(room, playerId) {
    const sw = ensureSw(room);
    if (room.phase !== SW_PHASES.PLAYING) return { ok: false, error: 'Chỉ nhặt vật phẩm trong pha chơi.' };
    if (!sw.config.itemsEnabled) return { ok: false, error: 'Vật phẩm đang tắt ở phòng này.' };
    const p = sw.players[playerId];
    if (!p || !p.alive || p.ghost || p.left) return { ok: false, error: 'Hồn ma không thể nhặt vật phẩm.' };
    const idx = sw.mapItems.findIndex((it) => dist2D(p.x, p.z, it.x, it.z) <= SW_LIMITS.ITEM_PICKUP_RANGE);
    if (idx === -1) return { ok: false, error: 'Không có vật phẩm nào ở gần.' };
    const picked = sw.mapItems.splice(idx, 1)[0];
    if (p.item) {
      sw.mapItems.push({
        id: `it_${crypto.randomBytes(2).toString('hex')}`,
        spotId: picked.spotId,
        kind: p.item,
        x: picked.x,
        z: picked.z,
        spawnedAt: Date.now(),
      });
    }
    p.item = picked.kind;
    sw.pendingFx.push({ type: 'pickup', x: round2(p.x), z: round2(p.z) });
    return { ok: true, item: p.item };
  }

  function handleUseItem(room, playerId, payload = {}) {
    const sw = ensureSw(room);
    if (room.phase !== SW_PHASES.PLAYING) return { ok: false, error: 'Chỉ dùng vật phẩm trong pha chơi.' };
    if (!sw.config.itemsEnabled) return { ok: false, error: 'Vật phẩm đang tắt ở phòng này.' };
    const p = sw.players[playerId];
    if (!p || !p.alive || p.ghost || p.left) return { ok: false, error: 'Hồn ma không dùng vật phẩm.' };
    if (!p.item) return { ok: false, error: 'Bạn chưa cầm vật phẩm nào.' };
    const now = Date.now();

    if (p.item === 'magnifier') {
      p.magnifierUntil = now + timers.magnifierMs;
      p.item = null;
      sw.pendingFx.push({ type: 'buff', x: round2(p.x), z: round2(p.z) });
      return { ok: true, used: 'magnifier', until: p.magnifierUntil };
    }

    if (p.item === 'speed') {
      p.speedUntil = now + timers.speedInkMs;
      p.item = null;
      sw.pendingFx.push({ type: 'speed', x: round2(p.x), z: round2(p.z) });
      return { ok: true, used: 'speed', until: p.speedUntil };
    }

    if (p.item === 'eraser') {
      const target = findNearestErasable(sw, p);
      if (!target) return { ok: false, error: 'Không có vết mực hay hình triệu hồi nào gần đây để tẩy.' };
      if (target.kind === 'decal') {
        sw.decals = sw.decals.filter((d) => d.id !== target.id);
      } else {
        sw.summons = sw.summons.filter((s) => s.id !== target.id);
      }
      p.item = null;
      sw.pendingFx.push({ type: 'erase', x: round2(target.x), z: round2(target.z) });
      return { ok: true, used: 'eraser', erased: target.kind };
    }

    if (p.item === 'summon') {
      if (!payload || !payload.png) {
        return { ok: true, openSummon: true };
      }
      const validated = validatePng(payload.png, 'summon');
      if (!validated.ok) return validated;
      const stored = storeImage(sw, validated);
      if (!stored.ok) return stored;
      const sx = round2(p.x + p.face * 0.85);
      const sz = round2(p.z + 0.15);
      sw.summons.push({
        id: `sm_${crypto.randomBytes(2).toString('hex')}`,
        x: sx,
        z: sz,
        ref: stored.ref,
        expiresAt: now + timers.summonDurationMs,
      });
      if (sw.summons.length > SW_LIMITS.MAX_SUMMONS) sw.summons.shift();
      p.item = null;
      sw.pendingFx.push({ type: 'summon', x: sx, z: sz });
      return { ok: true, used: 'summon', ref: stored.ref };
    }

    return { ok: false, error: 'Vật phẩm không hợp lệ.' };
  }

  function handleBubble(room, playerId, payload = {}) {
    const sw = ensureSw(room);
    if (
      room.phase !== SW_PHASES.PLAYING &&
      room.phase !== SW_PHASES.MEETING_DISCUSS &&
      room.phase !== SW_PHASES.MEETING_VOTE
    ) {
      return { ok: false, error: 'Không thể gửi bong bóng vẽ lúc này.' };
    }
    const p = sw.players[playerId];
    if (!p || p.left || p.ghost || !p.alive) return { ok: false, error: 'Người đã loại không thể gửi bong bóng thoại.' };
    const now = Date.now();
    if (now < p.bubbleCooldownUntil) return { ok: false, error: 'Chờ một chút trước khi vẽ bong bóng mới.' };
    if (!payload || !payload.png) return { ok: false, error: 'Hãy vẽ nội dung bong bóng trước khi gửi.' };
    const validated = validatePng(payload.png, 'chat');
    if (!validated.ok) return validated;
    const stored = storeImage(sw, validated);
    if (!stored.ok) return stored;
    p.bubbleRef = stored.ref;
    p.bubbleUntil = now + timers.bubbleMs;
    p.bubbleCooldownUntil = now + timers.bubbleCooldownMs;
    if (sw.meeting && (room.phase === SW_PHASES.MEETING_DISCUSS || room.phase === SW_PHASES.MEETING_VOTE)) {
      sw.meeting.messages.push({
        id: `m_${crypto.randomBytes(3).toString('hex')}`,
        senderId: p.id,
        senderName: p.name,
        avatarRef: p.avatarRef,
        isBot: Boolean(p.isBot),
        ghostOnly: false,
        kind: 'image',
        text: '',
        imageRef: stored.ref,
        at: now,
      });
      if (sw.meeting.messages.length > SW_LIMITS.MAX_MEETING_MESSAGES) sw.meeting.messages.shift();
    }
    return { ok: true, ref: stored.ref, skipBroadcast: room.phase === SW_PHASES.PLAYING };
  }

  function handleSubmitSpin(room, playerId, payload = {}) {
    const sw = ensureSw(room);
    if (room.phase !== SW_PHASES.PLAYING) return { ok: false, error: 'Chỉ làm nhiệm vụ trong pha chơi.' };
    const p = sw.players[playerId];
    if (!p || !p.alive || p.ghost || p.left) return { ok: false, error: 'Hồn ma không làm nhiệm vụ.' };
    const taskId = payload && typeof payload.taskId === 'string' ? payload.taskId : '';
    const task = p.tasks.find((t) => t.id === taskId && t.type === 'spin' && !t.done);
    if (!task) return { ok: false, error: 'Nhiệm vụ xoay không hợp lệ.' };
    const st = getStationById(task.stationId);
    if (!st || dist2D(p.x, p.z, st.x, st.z) > SW_LIMITS.STATION_RANGE + 0.5) {
      return { ok: false, error: 'Hãy đứng gần trạm nhiệm vụ.' };
    }
    const check = validateSpinSubmission(payload.turns, payload.durationMs);
    if (!check.ok) return check;
    task.done = true;
    task.step = 1;
    if (!task.fake) checkWinCondition(room);
    return { ok: true, done: true, turns: check.turns };
  }

  function handleTaskAction(room, playerId, payload = {}) {
    const sw = ensureSw(room);
    if (room.phase !== SW_PHASES.PLAYING) return { ok: false, error: 'Chỉ làm nhiệm vụ trong pha chơi.' };
    const p = sw.players[playerId];
    if (!p || !p.alive || p.ghost || p.left) return { ok: false, error: 'Hồn ma không làm nhiệm vụ.' };
    const taskId = payload && typeof payload.taskId === 'string' ? payload.taskId : '';
    const task = p.tasks.find((t) => t.id === taskId && !t.done);
    if (!task) return { ok: false, error: 'Không tìm thấy nhiệm vụ hợp lệ.' };

    if (task.type === 'fetch') {
      const targetId = task.step === 0 ? task.stationId : task.dropStationId;
      const st = getStationById(targetId);
      if (!st || dist2D(p.x, p.z, st.x, st.z) > SW_LIMITS.STATION_RANGE) {
        return { ok: false, error: 'Hãy lại gần trạm nhiệm vụ hơn.' };
      }
      if (task.step === 0) {
        if (p.carrying) return { ok: false, error: 'Bạn đang mang một vật phẩm khác.' };
        task.step = 1;
        p.carrying = task.id;
        return { ok: true, step: 1 };
      }
      task.step = 2;
      task.done = true;
      p.carrying = null;
      if (!task.fake) checkWinCondition(room);
      return { ok: true, done: true };
    }

    if (task.type === 'trace') {
      const st = getStationById(task.stationId);
      if (!st || dist2D(p.x, p.z, st.x, st.z) > SW_LIMITS.STATION_RANGE) {
        return { ok: false, error: 'Hãy lại gần trạm nhiệm vụ hơn.' };
      }
      return { ok: true, openTrace: true, taskId: task.id, templateId: task.templateId };
    }

    if (task.type === 'spin') {
      const st = getStationById(task.stationId);
      if (!st || dist2D(p.x, p.z, st.x, st.z) > SW_LIMITS.STATION_RANGE) {
        return { ok: false, error: 'Hãy lại gần trạm nhiệm vụ hơn.' };
      }
      return { ok: true, openSpin: true, taskId: task.id, spinLabel: task.spinLabel || 'Xoay đĩa than' };
    }

    return { ok: false, error: 'Nhiệm vụ giữ E hãy đứng gần trạm và giữ phím E 3 giây.' };
  }

  function handleSubmitTrace(room, playerId, payload = {}) {
    const sw = ensureSw(room);
    if (room.phase !== SW_PHASES.PLAYING) return { ok: false, error: 'Chỉ nộp mini-game trong pha chơi.' };
    const p = sw.players[playerId];
    if (!p || !p.alive || p.ghost || p.left) return { ok: false, error: 'Hồn ma không làm nhiệm vụ.' };
    const taskId = payload && typeof payload.taskId === 'string' ? payload.taskId : '';
    const task = p.tasks.find((t) => t.id === taskId && t.type === 'trace' && !t.done);
    if (!task) return { ok: false, error: 'Nhiệm vụ tô nét không hợp lệ.' };
    const st = getStationById(task.stationId);
    if (!st || dist2D(p.x, p.z, st.x, st.z) > SW_LIMITS.STATION_RANGE + 0.5) {
      return { ok: false, error: 'Hãy đứng gần trạm nhiệm vụ.' };
    }
    const check = validateTraceSubmission(task.templateId, payload.points, payload.durationMs);
    if (!check.ok) return check;
    task.done = true;
    task.step = 1;
    if (!task.fake) checkWinCondition(room);
    return { ok: true, done: true, coverage: check.coverage };
  }

  function sanitizeText(raw) {
    return String(raw || '')
      .replace(/[\u0000-\u001F\u007F]/g, '')
      .trim()
      .slice(0, SW_LIMITS.CHAT_MAX);
  }

  function handleChat(room, playerId, payload = {}) {
    const sw = ensureSw(room);
    if (room.phase !== SW_PHASES.MEETING_DISCUSS && room.phase !== SW_PHASES.MEETING_VOTE) {
      return { ok: false, error: 'Chỉ chat được trong giờ họp.' };
    }
    if (!sw.meeting) return { ok: false, error: 'Không có cuộc họp nào.' };
    const p = sw.players[playerId];
    if (!p || p.left) return { ok: false, error: 'Người chơi không hợp lệ.' };
    if (p.ghost || !p.alive) return { ok: false, error: 'Hồn ma không thể phát biểu trong cuộc họp.' };
    const now = Date.now();

    if (payload && payload.png) {
      const validated = validatePng(payload.png, 'chat');
      if (!validated.ok) return validated;
      const stored = storeImage(sw, validated);
      if (!stored.ok) return stored;
      p.bubbleRef = stored.ref;
      p.bubbleUntil = now + timers.bubbleMs;
      sw.meeting.messages.push({
        id: `m_${crypto.randomBytes(3).toString('hex')}`,
        senderId: p.id,
        senderName: p.name,
        avatarRef: p.avatarRef,
        isBot: Boolean(p.isBot),
        ghostOnly: false,
        kind: 'image',
        text: '',
        imageRef: stored.ref,
        at: now,
      });
      if (sw.meeting.messages.length > SW_LIMITS.MAX_MEETING_MESSAGES) sw.meeting.messages.shift();
      return { ok: true, ref: stored.ref };
    }

    const rawText = payload && (payload.text || payload.quick);
    if (typeof rawText === 'string' && rawText.trim()) {
      if (sw.config.chatMode !== 'both' && !p.isBot) {
        return { ok: false, error: 'Phòng đang bật chế độ chỉ viết/vẽ tay!' };
      }
      const clean = sanitizeText(rawText);
      if (!clean) return { ok: false, error: 'Tin nhắn rỗng.' };
      sw.meeting.messages.push({
        id: `m_${crypto.randomBytes(3).toString('hex')}`,
        senderId: p.id,
        senderName: p.name,
        avatarRef: p.avatarRef,
        isBot: Boolean(p.isBot),
        ghostOnly: false,
        kind: 'text',
        text: clean,
        imageRef: null,
        at: now,
      });
      if (sw.meeting.messages.length > SW_LIMITS.MAX_MEETING_MESSAGES) sw.meeting.messages.shift();
      return { ok: true, text: clean };
    }

    return { ok: false, error: 'Hãy viết/vẽ hoặc nhập tin nhắn trước khi gửi.' };
  }

  function handleEmote(room, playerId, payload = {}) {
    const sw = ensureSw(room);
    if (room.phase !== SW_PHASES.PLAYING) return { ok: false, error: 'Chỉ dùng emote trong pha chơi.' };
    const p = sw.players[playerId];
    if (!p || p.left) return { ok: false, error: 'Người chơi không hợp lệ.' };
    const now = Date.now();
    if (now - p.lastEmoteAt < timers.emoteCooldownMs) return { ok: false, error: 'Chờ một chút trước khi gửi emote tiếp.' };
    const id = payload && typeof payload.id === 'string' ? payload.id : '';
    const found = EMOTES.find((e) => e.id === id);
    if (!found) return { ok: false, error: 'Emote không hợp lệ.' };
    p.emote = found.id;
    p.emoteUntil = now + 2800;
    p.bubbleUntil = 0;
    p.lastEmoteAt = now;
    return { ok: true, skipBroadcast: true };
  }

  function handleVote(room, playerId, payload = {}) {
    const sw = ensureSw(room);
    if (room.phase !== SW_PHASES.MEETING_VOTE || !sw.meeting) return { ok: false, error: 'Chưa tới pha bỏ phiếu.' };
    const p = sw.players[playerId];
    if (!p || !p.alive || p.ghost || p.left) return { ok: false, error: 'Hồn ma không được bỏ phiếu.' };
    if (Object.prototype.hasOwnProperty.call(sw.meeting.votes, playerId)) return { ok: false, error: 'Bạn đã bỏ phiếu rồi.' };
    const target = payload && typeof payload.target === 'string' ? payload.target : '';
    if (target !== 'skip') {
      const tp = sw.players[target];
      if (!tp || !tp.alive || tp.left || tp.ghost) return { ok: false, error: 'Đối tượng bỏ phiếu không hợp lệ.' };
    }
    sw.meeting.votes[playerId] = target;

    const living = Object.values(sw.players).filter((x) => x.alive && !x.left && !x.ghost);
    if (living.every((x) => Object.prototype.hasOwnProperty.call(sw.meeting.votes, x.id))) {
      finalizeMeetingVotes(room);
    }
    return { ok: true };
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

    if (sw.bomb && now >= sw.bomb.endsAt) {
      triggerGameOver(room, { team: 'wolf', reason: 'Bom hẹn giờ đã phát nổ!' });
      return;
    }

    if (sw.lightsOutEndsAt > 0 && now >= sw.lightsOutEndsAt) {
      sw.lightsOutEndsAt = 0;
      sw.pendingFx.push({ type: 'lights_on', x: SW_MAP_DESK.lampSwitch.x, z: SW_MAP_DESK.lampSwitch.z });
      stateChanged = true;
    }

    if (sw.summons.length > 0) {
      const beforeSm = sw.summons.length;
      sw.summons = sw.summons.filter((s) => s.expiresAt > now);
      if (sw.summons.length !== beforeSm) stateChanged = true;
    }

    if (sw.config.itemsEnabled && sw.mapItems.length < SW_LIMITS.MAX_MAP_ITEMS && now >= sw.nextItemSpawnAt) {
      if (spawnMapItem(sw, now)) stateChanged = true;
      sw.nextItemSpawnAt = now + timers.itemRespawnMs;
    }

    for (const p of Object.values(sw.players)) {
      if (p.morphUntil > 0 && now >= p.morphUntil) {
        p.morphUntil = 0;
        p.disguised = Boolean(p.morphTarget);
        assignNewEid(sw, p.id);
        sw.pendingFx.push({ type: 'morph', x: round2(p.x), z: round2(p.z) });
        stateChanged = true;
      }
      if (p.drawingSkinUntil > 0 && now >= p.drawingSkinUntil) {
        p.drawingSkinUntil = 0;
        p.skinTargetPid = null;
        stateChanged = true;
      }
      if (p.deathDrawUntil > 0 && now >= p.deathDrawUntil) {
        const body = sw.bodies.find((b) => b.pid === p.id && !b.decalRef);
        if (body) finalizeBodyDecal(room, body, null, now);
        else {
          p.deathDrawUntil = 0;
          p.ghost = true;
        }
        stateChanged = true;
      }
    }

    if (sw.practiceMode) {
      stepBotsMove(room, dt, now);
      stepBotsKill(room, now, {
        kill: (wid, t) => {
          const r = executeKill(room, wid, t);
          if (r.ok) stateChanged = true;
          return r;
        },
      });
      stepBotsActions(room, now, {
        report: (bid) => handleReport(room, bid),
        sabotage: (wid, _t, kind) => {
          const r = handleSabotage(room, wid, { kind: kind || 'bomb' });
          if (r.ok) stateChanged = true;
        },
        completeBotTask: (_bid, task) => {
          task.done = true;
          task.step = 2;
          stateChanged = true;
        },
      });
      if (room.phase !== SW_PHASES.PLAYING) return;
    }

    for (const p of Object.values(sw.players)) {
      if (p.left) continue;
      const stale = !p.isBot && now - p.lastInputAt > SW_LIMITS.INPUT_STALE_MS;
      const hardLocked = Boolean(
        now < p.drawingSkinUntil ||
        now < p.morphUntil ||
        p.disconnectedAt > 0 ||
        (!p.alive && !p.ghost),
      );
      const wantInteract = !stale && !hardLocked && p.alive && !p.ghost && Boolean(p.input.interact);
      const wantMove = !stale && !hardLocked && (Math.abs(p.input.mx) > 0.08 || Math.abs(p.input.mz) > 0.08);

      if (wantMove || !wantInteract) {
        p.holdStartedAt = 0;
        p.holdTarget = null;
      } else if (wantInteract && !p.holdStartedAt) {
        if (sw.bomb && dist2D(p.x, p.z, sw.bomb.x, sw.bomb.z) <= SW_LIMITS.HOLD_RANGE + 0.4) {
          p.holdStartedAt = now;
          p.holdTarget = { kind: 'bomb' };
        } else if (
          sw.lightsOutEndsAt > now && SW_MAP_DESK.lampSwitch &&
          dist2D(p.x, p.z, SW_MAP_DESK.lampSwitch.x, SW_MAP_DESK.lampSwitch.z) <= SW_LIMITS.HOLD_RANGE + 0.5
        ) {
          p.holdStartedAt = now;
          p.holdTarget = { kind: 'switch' };
        } else {
          const holdTask = p.tasks.find((t) => {
            if (t.done || t.type !== 'hold') return false;
            const st = getStationById(t.stationId);
            return st && dist2D(p.x, p.z, st.x, st.z) <= SW_LIMITS.HOLD_RANGE;
          });
          if (holdTask) {
            p.holdStartedAt = now;
            p.holdTarget = { kind: 'task', taskId: holdTask.id };
          }
        }
      }

      const requiredHold = p.holdTarget && p.holdTarget.kind === 'switch'
        ? timers.switchHoldMs
        : timers.holdDurationMs;
      if (p.holdStartedAt > 0 && p.holdTarget && now - p.holdStartedAt >= requiredHold) {
        if (p.holdTarget.kind === 'bomb' && sw.bomb) {
          sw.bomb = null;
          sw.timerEndsAt = null;
          stateChanged = true;
        } else if (p.holdTarget.kind === 'switch' && sw.lightsOutEndsAt > now) {
          sw.lightsOutEndsAt = 0;
          sw.pendingFx.push({ type: 'lights_on', x: SW_MAP_DESK.lampSwitch.x, z: SW_MAP_DESK.lampSwitch.z });
          stateChanged = true;
        } else if (p.holdTarget.kind === 'task') {
          const ht = p.tasks.find((t) => t.id === p.holdTarget.taskId);
          if (ht) {
            ht.done = true;
            ht.step = 1;
            stateChanged = true;
          }
        }
        p.holdStartedAt = 0;
        p.holdTarget = null;
      }

      const locked = hardLocked || p.holdStartedAt > 0;
      const mx = stale || locked ? 0 : p.input.mx;
      const mz = stale || locked ? 0 : p.input.mz;
      const jump = stale || locked ? false : Boolean(p.input.jump);

      const moved = resolveMove(
        p,
        { mx, mz, jump },
        dt,
        SW_MAP_DESK,
        { ghost: p.ghost, locked, now, speed: getPlayerSpeed(p, now) },
      );
      p.x = moved.x;
      p.y = moved.y;
      p.vy = moved.vy;
      p.z = moved.z;
      p.face = moved.face;
      p.moving = moved.moving;
      p.jumping = Boolean(moved.jumping);
      p.jumpCooldownUntil = moved.jumpCooldownUntil;
      p.input.jump = false;
    }

    if (checkWinCondition(room)) return;
    if (stateChanged) onStateChange(room);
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
    if (sw.config.itemsEnabled && sw.mapItems.length === 0) {
      const initNow = Date.now();
      spawnMapItem(sw, initNow);
      spawnMapItem(sw, initNow);
      sw.nextItemSpawnAt = initNow + timers.itemRespawnMs;
    }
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

    assignRoles(room);
    assignTasksToPlayers(sw, sw.config.tasksPerPlayer);
    const now = Date.now();
    const killInitAt = now + (sw.practiceMode ? 3000 : sw.config.killCooldownSec * 1000);
    const sabInitAt = now + (sw.practiceMode ? Math.min(timers.bombCooldownInitMs, 3000) : timers.bombCooldownInitMs);
    for (const p of Object.values(sw.players)) {
      if (p.role === 'wolf') {
        p.killCooldownUntil = killInitAt;
        p.sabotageCooldownUntil = sabInitAt;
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
    sw.lightsOutEndsAt = 0;
    sw.mapItems = [];
    sw.nextItemSpawnAt = 0;
    sw.summons = [];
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
    sw.lightsOutEndsAt = 0;
    sw.mapItems = [];
    sw.nextItemSpawnAt = 0;
    sw.summons = [];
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

    if (kind === 'skin') {
      if (room.phase !== SW_PHASES.PLAYING) {
        return { ok: false, error: 'Chỉ vẽ da giả trong pha chơi.' };
      }
      if (player.role !== 'wolf' || !player.alive || player.ghost) {
        return { ok: false, error: 'Chỉ Sói còn sống mới vẽ được da giả.' };
      }
      if (Date.now() > player.drawingSkinUntil) {
        return { ok: false, error: 'Chưa mở bảng vẽ da giả hoặc đã hết giờ.' };
      }
      const validated = validatePng(payload.png, 'skin');
      if (!validated.ok) return validated;
      const stored = storeImage(sw, validated);
      if (!stored.ok) return stored;
      player.skinRef = stored.ref;
      player.drawingSkinUntil = 0;
      player.skinTargetPid = null;
      player.skinCooldownUntil = Date.now() + timers.skinCooldownMs;
      return { ok: true, ref: stored.ref };
    }

    if (kind === 'decal') {
      const body = sw.bodies.find((b) => b.pid === playerId && !b.decalRef);
      if (!body) {
        return { ok: false, error: 'Không có hiện trường cần vẽ.' };
      }
      const now = Date.now();
      const inGrace = sw.meeting && now <= (sw.meeting.graceUntil || 0);
      if (room.phase === SW_PHASES.PLAYING && now > player.deathDrawUntil) {
        return { ok: false, error: 'Đã hết thời gian vẽ lời trăn trối.' };
      }
      if (room.phase !== SW_PHASES.PLAYING && !inGrace) {
        return { ok: false, error: 'Không thể gửi lời trăn trối lúc này.' };
      }
      const validated = validatePng(payload.png, 'decal');
      if (!validated.ok) return validated;
      const stored = storeImage(sw, validated);
      if (!stored.ok) return stored;
      finalizeBodyDecal(room, body, stored.ref, now);
      return { ok: true, ref: stored.ref };
    }

    return { ok: false, error: 'Loại bản vẽ không hợp lệ.' };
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
      case 'sw:startSkinDraw':
        return handleStartSkinDraw(room, playerId, payload);
      case 'sw:cancelSkinDraw':
        return handleCancelSkinDraw(room, playerId);
      case 'sw:toggleDisguise':
        return handleToggleDisguise(room, playerId);
      case 'sw:kill':
        return executeKill(room, playerId, Date.now());
      case 'sw:report':
        return handleReport(room, playerId);
      case 'sw:emergency':
        return handleEmergency(room, playerId);
      case 'sw:sabotage':
        return handleSabotage(room, playerId, payload);
      case 'sw:pickupItem':
        return handlePickupItem(room, playerId);
      case 'sw:useItem':
        return handleUseItem(room, playerId, payload);
      case 'sw:bubble':
        return handleBubble(room, playerId, payload);
      case 'sw:taskAction':
        return handleTaskAction(room, playerId, payload);
      case 'sw:submitTrace':
        return handleSubmitTrace(room, playerId, payload);
      case 'sw:submitSpin':
        return handleSubmitSpin(room, playerId, payload);
      case 'sw:chat':
        return handleChat(room, playerId, payload);
      case 'sw:emote':
        return handleEmote(room, playerId, payload);
      case 'sw:vote':
        return handleVote(room, playerId, payload);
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

    const viewerIsWolf = Boolean(me && me.role === 'wolf');
    const viewerIsGhost = Boolean(me && me.ghost);
    const showAllRoles = room.phase === SW_PHASES.GAME_OVER || viewerIsGhost;

    const wolfAllies = viewerIsWolf || showAllRoles
      ? allSwPlayers.filter((p) => p.role === 'wolf' && p.id !== viewerPlayerId).map((p) => ({ id: p.id, name: p.name }))
      : [];

    const skinTargets = viewerIsWolf && room.phase === SW_PHASES.PLAYING
      ? allSwPlayers.filter((p) => p.id !== viewerPlayerId && p.alive && !p.left).map((p) => ({
          id: p.id,
          name: p.name,
          avatarRef: p.avatarRef,
        }))
      : [];

    const canKillNow = Boolean(
      viewerIsWolf && me.alive && !me.ghost && room.phase === SW_PHASES.PLAYING &&
      now >= me.killCooldownUntil && now >= me.morphUntil && now >= me.drawingSkinUntil &&
      allSwPlayers.some((t) =>
        t.id !== viewerPlayerId && t.alive && !t.ghost && !t.left && t.role !== 'wolf' &&
        !isPlayerFadedDisconnect(t, now) &&
        dist2D(me.x, me.z, t.x, t.z) <= SW_LIMITS.KILL_RANGE &&
        hasLineOfSight(me, t, SW_MAP_DESK),
      ),
    );

    const skinTargetPlayer = me && me.skinTargetPid ? sw.players[me.skinTargetPid] : null;
    const publicDecals = sw.decals.filter((d) => d.public || viewerIsGhost).map((d) => ({
      id: d.id, x: d.x, z: d.z, ref: d.ref, rot: d.rot,
    }));

    const taskProg = computeTaskProgress(sw);
    const canReport = Boolean(
      me && me.alive && !me.ghost && room.phase === SW_PHASES.PLAYING &&
      sw.bodies.some((b) => b.reportableAt <= now && dist2D(me.x, me.z, b.x, b.z) <= SW_LIMITS.REPORT_RANGE),
    );
    const canEmergency = Boolean(
      me && me.alive && !me.ghost && room.phase === SW_PHASES.PLAYING &&
      !sw.bomb && me.emergencyLeft > 0 && isInPlateZone(me, SW_MAP_DESK),
    );

    const meetingOut = sw.meeting
      ? {
          reason: sw.meeting.reason,
          callerId: sw.meeting.callerId,
          crimeSceneRef: sw.meeting.crimeSceneRef || null,
          victimAvatarRef: sw.meeting.victimAvatarRef || null,
          messages: sw.meeting.messages.filter((m) => !m.ghostOnly || viewerIsGhost),
          votedIds: Object.keys(sw.meeting.votes || {}),
          myVote: sw.meeting.votes ? sw.meeting.votes[viewerPlayerId] || null : null,
          result: sw.meeting.result,
          participants: allSwPlayers.map((p) => ({
            id: p.id,
            name: p.name,
            avatarRef: p.avatarRef,
            alive: p.alive && !p.left && !p.ghost,
            isBot: p.isBot,
            isSelf: p.id === viewerPlayerId,
            bubbleRef: p.bubbleRef && p.bubbleUntil > now ? p.bubbleRef : null,
            bubbleUntil: p.bubbleUntil || 0,
          })),
        }
      : null;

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
        wolfAllies,
        skinTargets,
        publicDecals,
        taskProgress: taskProg,
        bomb: sw.bomb ? { siteId: sw.bomb.siteId, label: sw.bomb.label, x: sw.bomb.x, z: sw.bomb.z, endsAt: sw.bomb.endsAt } : null,
        lightsOutEndsAt: sw.lightsOutEndsAt > now ? sw.lightsOutEndsAt : 0,
        mapItems: sw.mapItems.map((it) => ({ id: it.id, kind: it.kind, x: it.x, z: it.z })),
        summons: sw.summons.filter((s) => s.expiresAt > now).map((s) => ({ id: s.id, x: s.x, z: s.z, ref: s.ref })),
        canReport,
        canEmergency,
        meeting: meetingOut,
        winner: sw.winner,
        me: me
          ? {
              id: me.id,
              role: room.phase === SW_PHASES.PLAYING || room.phase === SW_PHASES.ROLE_REVEAL || room.phase === SW_PHASES.GAME_OVER ? me.role : null,
              avatarRef: me.avatarRef,
              prevAvatarRef: me.prevAvatarRef,
              skinRef: viewerIsWolf ? me.skinRef : null,
              disguised: viewerIsWolf ? me.disguised : false,
              morphUntil: viewerIsWolf ? me.morphUntil : 0,
              drawingSkinUntil: viewerIsWolf ? me.drawingSkinUntil : 0,
              skinTargetRef: skinTargetPlayer ? skinTargetPlayer.avatarRef : null,
              skinTargetName: skinTargetPlayer ? skinTargetPlayer.name : null,
              killCooldownUntil: viewerIsWolf ? me.killCooldownUntil : 0,
              skinCooldownUntil: viewerIsWolf ? me.skinCooldownUntil : 0,
              sabotageCooldownUntil: viewerIsWolf ? me.sabotageCooldownUntil : 0,
              canKillNow,
              emergencyLeft: me.emergencyLeft,
              tasks: Array.isArray(me.tasks) ? me.tasks.map((t) => ({ ...t })) : [],
              carrying: me.carrying,
              item: me.item || null,
              magnifierUntil: me.magnifierUntil > now ? me.magnifierUntil : 0,
              speedUntil: me.speedUntil > now ? me.speedUntil : 0,
              deathDrawUntil: me.deathDrawUntil || 0,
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
        revealedRoles: showAllRoles
          ? allSwPlayers.map((p) => ({ id: p.id, name: p.name, role: p.role, alive: p.alive }))
          : [],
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
    startMeetingVote,
    finalizeMeetingVotes,
    resumePlayingAfterMeeting,
  };
}

module.exports = { createScribbleWolfEngine };
