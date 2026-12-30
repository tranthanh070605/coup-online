'use strict';

const crypto = require('node:crypto');
const {
  SW_PHASES,
  SW_LIMITS,
  DEFAULT_CONFIG,
  BOT_NAMES,
  SERVER_ONLY,
  wolfCountFor,
  resolveWolfCount,
  getSpawnPositions,
} = require('./rules');
const {
  validatePng,
  storeImage,
  fetchImages,
  pruneImagesOnRestart,
  replaceImageRef,
} = require('./images');

function randomInt(max) {
  if (max <= 1) return 0;
  return crypto.randomInt(0, max);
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
    timerEndsAt: null,
    phaseTimer: null,
    tickInterval: null,
  };
}

function createScribbleWolfEngine(onStateChange = () => {}, timersOverride = {}, _onRealtimeTick = () => {}) {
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
      disconnectedAt: 0,
      bot: isBot ? { targetPos: null, nextThinkAt: 0, stuckSince: 0, lastX: x, lastZ: z, voteAt: 0, chatAt: 0, chatted: false, killCooldownAt: 0, reportAt: 0, taskWaitUntil: 0 } : null,
    };
  }

  function finishDrawPhase(room) {
    const sw = ensureSw(room);
    if (room.phase !== SW_PHASES.DRAW) return;
    clearPhaseTimer(room);

    // Assign random presets to anyone who didn't finish drawing in time
    for (const p of Object.values(sw.players)) {
      if (!p.drawDone) {
        if (p.prevAvatarRef) {
          p.avatarRef = p.prevAvatarRef;
        } else {
          p.avatarRef = `p:${randomInt(SERVER_ONLY.PRESET_COUNT) + 1}`;
        }
        p.drawDone = true;
      }
    }

    room.phase = SW_PHASES.ROLE_REVEAL;
    sw.timerEndsAt = null;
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

    // Validate wolfCount < goodCount in multiplayer
    if (!practiceMode) {
      const requestedWolves = sw.config.wolfCount === 'auto'
        ? wolfCountFor(count)
        : sw.config.wolfCount;
      if (requestedWolves >= count - requestedWolves) {
        return { ok: false, error: `Cần thêm người để chơi với ${requestedWolves} Sói (Sói phải ít hơn Người tốt).` };
      }
    }

    // Preserve previous avatars for humans still in room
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

    // Prune stale non-avatar images from previous match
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

    // Keep only human avatar refs so next match can offer "Giữ hình cũ"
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

  function handleRealtimeInput(_room, _playerId, _payload = {}) {
    return { ok: false };
  }

  function sanitizeStateForPlayer(room, viewerPlayerId) {
    const sw = ensureSw(room);
    const now = Date.now();
    const isLobby = room.phase === SW_PHASES.LOBBY;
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

    const topPlayers = (room.players || []).map((p) => ({
      id: p.id,
      name: p.name,
      alive: sw.players[p.id] ? sw.players[p.id].alive : true,
      connected: p.connected,
      isHost: p.id === room.hostId,
      isSelf: p.id === viewerPlayerId,
    }));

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
  };
}

module.exports = { createScribbleWolfEngine };
