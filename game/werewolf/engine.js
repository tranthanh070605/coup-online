'use strict';

const {
  WW_LIMITS,
  WW_TEAMS,
  WW_ROLES,
  WW_ROLE_LIST,
  WW_PHASES,
  WW_NIGHT_STEPS,
  WW_DEFAULT_TIMERS_MS,
  WW_REACTIONS,
  WW_REACTION_COOLDOWN_MS,
  isWolfRole,
  normalizeRoleCounts,
  getRecommendedRoleCounts,
  createDefaultWWConfig,
  computeBalance,
  validateWWConfig,
} = require('./rules');
const {
  initFxState,
  pushFxEvent,
  clearFxEvents,
} = require('../fxQueue');

function shuffle(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function createWerewolfEngine(onStateChange = () => {}, timersOverride = {}) {
  const timers = {
    ROLE_REVEAL: timersOverride.ROLE_REVEAL ?? WW_DEFAULT_TIMERS_MS.ROLE_REVEAL,
    NIGHT_TURN: timersOverride.NIGHT_TURN ?? WW_DEFAULT_TIMERS_MS.NIGHT_TURN,
    WOLF_TIEBREAK: timersOverride.WOLF_TIEBREAK ?? WW_DEFAULT_TIMERS_MS.WOLF_TIEBREAK,
    HUNTER_SHOT: timersOverride.HUNTER_SHOT ?? WW_DEFAULT_TIMERS_MS.HUNTER_SHOT,
    DAY_DISCUSSION: timersOverride.DAY_DISCUSSION ?? WW_DEFAULT_TIMERS_MS.DAY_DISCUSSION,
    DAY_VOTE: timersOverride.DAY_VOTE ?? WW_DEFAULT_TIMERS_MS.DAY_VOTE,
    FAKE_STEP_MIN: timersOverride.FAKE_STEP_MIN ?? WW_DEFAULT_TIMERS_MS.FAKE_STEP_MIN,
    FAKE_STEP_MAX: timersOverride.FAKE_STEP_MAX ?? WW_DEFAULT_TIMERS_MS.FAKE_STEP_MAX,
    MIN_MASK: timersOverride.MIN_MASK ?? WW_DEFAULT_TIMERS_MS.MIN_MASK,
    INSPECT_READ_MS: timersOverride.INSPECT_READ_MS ?? WW_DEFAULT_TIMERS_MS.INSPECT_READ_MS,
  };

  function getWW(room) {
    return room.ww;
  }

  function getPlayer(room, playerId) {
    return room.players.find((p) => p.id === playerId) || null;
  }

  function getPState(room, playerId) {
    return room.ww && room.ww.playerState ? room.ww.playerState[playerId] || null : null;
  }

  function getAlivePlayers(room) {
    if (!room.ww) return [];
    return room.players.filter((p) => {
      const ps = room.ww.playerState[p.id];
      return ps && ps.alive;
    });
  }

  function pushFx(room, type, payload = {}, audience = { scope: 'ALL' }) {
    pushFxEvent(
      room,
      type,
      { ...payload, _audience: audience },
      { maxSize: 32, seqKey: '_wwFxSeq', listKey: '_wwFxEvents' },
    );
  }

  function sanitizeFxEventsForPlayer(room, viewerPlayerId, viewerIsWolf, isGameOver) {
    const list = Array.isArray(room._wwFxEvents) ? room._wwFxEvents : [];
    const out = [];
    for (const ev of list) {
      if (!ev) continue;
      const aud = ev._audience || { scope: 'ALL' };
      let allowed = false;
      if (aud.scope === 'ALL') {
        allowed = true;
      } else if (aud.scope === 'WOLVES') {
        allowed = Boolean(viewerIsWolf || isGameOver);
      } else if (aud.scope === 'PLAYER') {
        allowed = aud.playerId === viewerPlayerId;
      }
      if (!allowed) continue;
      const { _audience, ...clean } = ev;
      out.push(clean);
    }
    return out;
  }

  function canPlayerReact(room, playerId) {
    const ww = room.ww;
    if (!ww) return false;
    const reactPhases = [
      WW_PHASES.WW_ROLE_REVEAL,
      WW_PHASES.WW_DAY_DISCUSSION,
      WW_PHASES.WW_DAY_VOTE,
      WW_PHASES.WW_HUNTER_SHOT,
    ];
    if (!reactPhases.includes(room.phase)) return false;
    const ps = getPState(room, playerId);
    if (!ps || !ps.alive) return false;
    if (ww.mutedPlayerId === playerId) return false;
    return true;
  }

  function addLog(room, text, type = 'info') {
    if (!room.ww) return;
    room.ww.logs.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ts: Date.now(),
      text,
      type,
    });
    if (room.ww.logs.length > 100) {
      room.ww.logs.length = 100;
    }
  }

  function pushChatMessage(room, channel, { senderId = null, senderName = 'Quản trò', text, system = false }) {
    if (!room.ww || !room.ww.chat[channel]) return;
    room.ww.chat[channel].push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ts: Date.now(),
      senderId,
      senderName,
      text,
      system,
    });
    if (room.ww.chat[channel].length > 100) {
      room.ww.chat[channel].shift();
    }
  }

  function clearTimers(room) {
    const ww = room.ww;
    if (!ww) return;
    if (ww._timerHandle) {
      clearTimeout(ww._timerHandle);
      ww._timerHandle = null;
    }
    if (ww._subTimers && ww._subTimers.length > 0) {
      for (const h of ww._subTimers) {
        clearTimeout(h);
      }
      ww._subTimers = [];
    }
    ww.timerEndsAt = null;
  }

  function destroyRoom(room) {
    clearTimers(room);
  }

  function bumpStep(room) {
    clearTimers(room);
    if (room.ww) {
      room.ww._stepSeq += 1;
      return room.ww._stepSeq;
    }
    return 0;
  }

  function scheduleTimeout(room, durationMs, handler, clearDisplayTimer = true) {
    const ww = room.ww;
    if (!ww) return;
    if (ww._timerHandle) {
      clearTimeout(ww._timerHandle);
      ww._timerHandle = null;
    }
    const seq = ww._stepSeq;
    if (clearDisplayTimer) {
      ww.timerEndsAt = Date.now() + durationMs;
    }
    ww._timerHandle = setTimeout(() => {
      if (!room.ww || room.ww._stepSeq !== seq) return;
      room.ww._timerHandle = null;
      if (clearDisplayTimer) {
        room.ww.timerEndsAt = null;
      }
      handler();
      onStateChange(room);
    }, durationMs);
  }

  function scheduleSubTimeout(room, durationMs, handler) {
    const ww = room.ww;
    if (!ww) return;
    const seq = ww._stepSeq;
    const handle = setTimeout(() => {
      if (!room.ww || room.ww._stepSeq !== seq) return;
      handler();
      onStateChange(room);
    }, durationMs);
    ww._subTimers.push(handle);
  }

  function randomFakeDuration() {
    const min = timers.FAKE_STEP_MIN;
    const max = Math.max(min, timers.FAKE_STEP_MAX);
    return Math.floor(min + Math.random() * (max - min + 1));
  }

  function syncRecommendedConfig(room) {
    if (!room.wwConfig) {
      room.wwConfig = createDefaultWWConfig(room.players.length);
      return;
    }
    if (room.wwConfig.mode === 'recommended') {
      room.wwConfig.roleCounts = getRecommendedRoleCounts(room.players.length);
    }
  }

  function updateConfig(room, requesterId, patch = {}) {
    if (room.phase !== WW_PHASES.LOBBY) {
      return { ok: false, error: 'Chỉ chỉnh được cấu hình ở sảnh chờ.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được chỉnh cấu hình.' };
    }
    if (!room.wwConfig) {
      room.wwConfig = createDefaultWWConfig(room.players.length);
    }

    if (patch.useRecommended === true || patch.mode === 'recommended') {
      room.wwConfig.mode = 'recommended';
      room.wwConfig.roleCounts = getRecommendedRoleCounts(room.players.length);
    } else if (patch.mode === 'custom') {
      room.wwConfig.mode = 'custom';
    }

    if (patch.roleCounts && typeof patch.roleCounts === 'object') {
      room.wwConfig.mode = 'custom';
      room.wwConfig.roleCounts = normalizeRoleCounts(patch.roleCounts);
    }

    if (patch.roleId && WW_ROLES[patch.roleId]) {
      room.wwConfig.mode = 'custom';
      const cur = room.wwConfig.roleCounts[patch.roleId] || 0;
      let nextVal = cur;
      if (patch.delta !== undefined) {
        nextVal = cur + Number(patch.delta);
      } else if (patch.count !== undefined) {
        nextVal = Number(patch.count);
      }
      room.wwConfig.roleCounts[patch.roleId] = Math.max(0, Math.min(WW_LIMITS.MAX, Math.floor(nextVal) || 0));
    }

    if (patch.revealRoleOnDeath !== undefined) {
      room.wwConfig.revealRoleOnDeath = Boolean(patch.revealRoleOnDeath);
    }

    if (patch.guardSelfProtect !== undefined) {
      room.wwConfig.guardSelfProtect = Boolean(patch.guardSelfProtect);
    }

    return { ok: true };
  }

  function startGame(room, requesterId) {
    if (room.phase !== WW_PHASES.LOBBY) {
      return { ok: false, error: 'Ván đấu đã bắt đầu rồi.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có thể bắt đầu game.' };
    }

    syncRecommendedConfig(room);
    const check = validateWWConfig(room.players.length, room.wwConfig);
    if (!check.ok) {
      return { ok: false, error: check.error };
    }

    const counts = normalizeRoleCounts(room.wwConfig.roleCounts);
    const deck = [];
    for (const roleId of WW_ROLE_LIST) {
      for (let i = 0; i < counts[roleId]; i += 1) {
        deck.push(roleId);
      }
    }
    const shuffledRoles = shuffle(deck);

    const playerState = {};
    room.players.forEach((p, idx) => {
      const roleId = shuffledRoles[idx];
      p.alive = true;
      playerState[p.id] = {
        role: roleId,
        alive: true,
        revealedRole: false,
        lastProtectedId: null,
        lastMutedId: null,
        savePotionLeft: roleId === 'WITCH',
        poisonPotionLeft: roleId === 'WITCH',
        cursedUsed: false,
        wasConverted: false,
        inspectHistory: [],
      };
    });

    room.ww = {
      nightNumber: 0,
      dayNumber: 0,
      initialRoleCounts: counts,
      playerState,
      revealReadyIds: [],
      nightData: null,
      dayData: null,
      hunterQueue: [],
      activeHunterId: null,
      afterHunterAction: null,
      mutedPlayerId: null,
      winnerTeam: null,
      winnerIds: [],
      winReason: '',
      logs: [],
      chat: {
        village: [],
        wolves: [],
        dead: [],
      },
      timerEndsAt: null,
      _stepStartedAt: null,
      _timerHandle: null,
      _subTimers: [],
      _stepSeq: 0,
      _reactionCooldowns: {},
    };

    initFxState(room, '_wwFxSeq', '_wwFxEvents');
    room.phase = WW_PHASES.WW_ROLE_REVEAL;
    pushFx(
      room,
      'WW_DEAL_ROLES',
      { playerIds: room.players.map((p) => p.id) },
      { scope: 'ALL' },
    );
    addLog(
      room,
      `🌙 Ván Ma Sói bắt đầu (${room.players.length} người — ${room.wwConfig.revealRoleOnDeath ? 'Lộ vai khi chết' : 'Ẩn vai khi chết'}).`,
      'system',
    );
    pushChatMessage(room, 'wolves', {
      system: true,
      text: '🐺 Đây là kênh chat KÍN của Phe Sói. Chỉ các Sói mới đọc và nhắn được tại đây.',
    });

    scheduleTimeout(room, timers.ROLE_REVEAL, () => {
      startNight(room);
    });

    return { ok: true };
  }

  function handleSkipReveal(room, playerId) {
    if (room.phase !== WW_PHASES.WW_ROLE_REVEAL || !room.ww) {
      return { ok: false, error: 'Không ở pha xem vai trò.' };
    }
    if (!getPState(room, playerId)) {
      return { ok: false, error: 'Người chơi không hợp lệ.' };
    }

    if (room.hostId === playerId) {
      bumpStep(room);
      startNight(room);
      return { ok: true };
    }

    if (!room.ww.revealReadyIds.includes(playerId)) {
      room.ww.revealReadyIds.push(playerId);
    }
    if (room.ww.revealReadyIds.length >= room.players.length) {
      bumpStep(room);
      startNight(room);
    }
    return { ok: true };
  }

  function restartToLobby(room, requesterId) {
    if (room.phase !== WW_PHASES.GAME_OVER) {
      return { ok: false, error: 'Chỉ về sảnh khi ván đã kết thúc.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có thể mở ván mới.' };
    }
    bumpStep(room);
    clearFxEvents(room, '_wwFxEvents');
    room.phase = WW_PHASES.LOBBY;
    room.ww = null;
    for (const p of room.players) {
      p.alive = true;
    }
    syncRecommendedConfig(room);
    return { ok: true };
  }

  function checkWinner(room) {
    const ww = room.ww;
    if (!ww) return false;
    const alive = getAlivePlayers(room);
    const aliveWolves = alive.filter((p) => isWolfRole(ww.playerState[p.id].role));
    const aliveNonWolves = alive.filter((p) => !isWolfRole(ww.playerState[p.id].role));

    if (aliveWolves.length === 0) {
      finishGame(
        room,
        WW_TEAMS.VILLAGE,
        room.players
          .filter((p) => ww.playerState[p.id].role !== 'FOOL' && !isWolfRole(ww.playerState[p.id].role))
          .map((p) => p.id),
        '🎉 Toàn bộ Ma Sói đã bị tiêu diệt — Phe Dân giành chiến thắng!',
      );
      return true;
    }

    if (aliveWolves.length >= aliveNonWolves.length) {
      finishGame(
        room,
        WW_TEAMS.WOLF,
        room.players.filter((p) => isWolfRole(ww.playerState[p.id].role)).map((p) => p.id),
        '🐺 Số Ma Sói đã áp đảo dân làng — Phe Sói giành chiến thắng!',
      );
      return true;
    }

    return false;
  }

  function finishGame(room, winnerTeam, winnerIds, winReason) {
    const ww = room.ww;
    bumpStep(room);
    room.phase = WW_PHASES.GAME_OVER;
    ww.winnerTeam = winnerTeam;
    ww.winnerIds = winnerIds;
    ww.winReason = winReason;
    ww.activeHunterId = null;
    ww.hunterQueue = [];
    for (const p of room.players) {
      if (ww.playerState[p.id]) {
        ww.playerState[p.id].revealedRole = true;
      }
    }
    addLog(room, winReason, 'win');
  }

  function markDead(room, playerId) {
    const ww = room.ww;
    const player = getPlayer(room, playerId);
    const ps = getPState(room, playerId);
    if (!player || !ps || !ps.alive) return false;
    ps.alive = false;
    player.alive = false;
    if (room.wwConfig.revealRoleOnDeath) {
      ps.revealedRole = true;
    }
    return true;
  }

  // ---- Night Flow ----
  function startNight(room) {
    if (checkWinner(room)) return;
    const ww = room.ww;
    bumpStep(room);
    ww.nightNumber += 1;
    ww.mutedPlayerId = null;
    ww.dayData = null;
    ww.nightData = {
      stepIndex: 0,
      guardTargetIds: [],
      guardSelections: {},
      guardDoneIds: [],
      wolfVotes: {},
      wolfLockedIds: [],
      wolfTargetId: null,
      wolfTieBreak: false,
      wolfTieTargets: [],
      wolfNoKill: false,
      wolfOutcomeNotice: null,
      cursedTargetId: null,
      cursedDoneIds: [],
      wolfSeerDoneIds: [],
      wolfSeerResults: {},
      seerDoneIds: [],
      seerResults: {},
      witchActions: {},
      witchDoneIds: [],
      witchSaved: false,
      poisonedIds: [],
      muteTargetId: null,
      muteDoneIds: [],
    };
    addLog(room, `🌙 Đêm thứ ${ww.nightNumber} buông xuống. Cả làng đi ngủ...`, 'system');
    pushFx(room, 'WW_PHASE_NIGHT', { nightNumber: ww.nightNumber }, { scope: 'ALL' });
    enterNightStep(room, 0);
  }

  function getStepPhase(stepKey) {
    const map = {
      GUARD: WW_PHASES.WW_NIGHT_GUARD,
      WOLVES: WW_PHASES.WW_NIGHT_WOLVES,
      CURSED_WOLF: WW_PHASES.WW_NIGHT_CURSED_WOLF,
      WOLF_SEER: WW_PHASES.WW_NIGHT_WOLF_SEER,
      SEER: WW_PHASES.WW_NIGHT_SEER,
      WITCH: WW_PHASES.WW_NIGHT_WITCH,
      MUTE_WITCH: WW_PHASES.WW_NIGHT_MUTE_WITCH,
    };
    return map[stepKey];
  }

  function hasRoleInGame(room, stepKey) {
    const init = room.ww.initialRoleCounts;
    if (stepKey === 'WOLVES') {
      return (
        (init.WEREWOLF || 0) +
          (init.WOLF_SEER || 0) +
          (init.CURSED_WOLF || 0) +
          (init.STEALTH_WOLF || 0) >
        0
      );
    }
    return (init[stepKey] || 0) > 0;
  }

  function getEligibleStepActors(room, stepKey) {
    const ww = room.ww;
    const alive = getAlivePlayers(room);
    if (stepKey === 'WOLVES') {
      return alive.filter((p) => isWolfRole(ww.playerState[p.id].role)).map((p) => p.id);
    }
    if (stepKey === 'CURSED_WOLF') {
      return alive
        .filter((p) => ww.playerState[p.id].role === 'CURSED_WOLF' && !ww.playerState[p.id].cursedUsed)
        .map((p) => p.id);
    }
    if (stepKey === 'WITCH') {
      return alive
        .filter((p) => {
          const ps = ww.playerState[p.id];
          if (ps.role !== 'WITCH') return false;
          if (ww.nightData.cursedTargetId === p.id) return false;
          return ps.savePotionLeft || ps.poisonPotionLeft;
        })
        .map((p) => p.id);
    }
    return alive.filter((p) => ww.playerState[p.id].role === stepKey).map((p) => p.id);
  }

  function finishNightStepRespectingMask(room, nextFn) {
    const ww = room.ww;
    const elapsed = Date.now() - (ww._stepStartedAt || Date.now());
    const needMask = !room.wwConfig.revealRoleOnDeath && elapsed < timers.MIN_MASK;
    if (!needMask) {
      nextFn();
      return;
    }
    const waitMs = timers.MIN_MASK - elapsed;
    ww._stepSeq += 1;
    // Keep existing timerEndsAt on client bar so timing stays opaque
    scheduleTimeout(room, waitMs, nextFn, false);
  }

  function enterNightStep(room, startIndex) {
    const ww = room.ww;
    let idx = startIndex;
    while (idx < WW_NIGHT_STEPS.length && !hasRoleInGame(room, WW_NIGHT_STEPS[idx])) {
      idx += 1;
    }

    if (idx >= WW_NIGHT_STEPS.length) {
      resolveNight(room);
      return;
    }

    const stepKey = WW_NIGHT_STEPS[idx];
    const eligibleActors = getEligibleStepActors(room, stepKey);

    if (eligibleActors.length === 0) {
      if (room.wwConfig.revealRoleOnDeath) {
        enterNightStep(room, idx + 1);
        return;
      }
      bumpStep(room);
      room.phase = getStepPhase(stepKey);
      ww.nightData.stepIndex = idx;
      ww._stepStartedAt = Date.now();
      ww.timerEndsAt = Date.now() + timers.NIGHT_TURN;
      scheduleTimeout(
        room,
        randomFakeDuration(),
        () => {
          enterNightStep(room, idx + 1);
        },
        false,
      );
      return;
    }

    bumpStep(room);
    room.phase = getStepPhase(stepKey);
    ww.nightData.stepIndex = idx;
    ww._stepStartedAt = Date.now();

    scheduleTimeout(room, timers.NIGHT_TURN, () => {
      onStepTimeout(room, stepKey, idx);
    });
  }

  function onStepTimeout(room, stepKey, idx) {
    if (stepKey === 'GUARD') {
      finalizeGuardStep(room, idx);
    } else if (stepKey === 'WOLVES') {
      resolveWolves(room, idx);
    } else if (stepKey === 'MUTE_WITCH') {
      finalizeMuteStep(room, idx);
    } else {
      enterNightStep(room, idx + 1);
    }
  }

  function finalizeGuardStep(room, idx) {
    const ww = room.ww;
    const nd = ww.nightData;
    const guardIds = getEligibleStepActors(room, 'GUARD');
    const protectedSet = new Set();
    for (const gid of guardIds) {
      const ps = getPState(room, gid);
      const sel = nd.guardSelections[gid] || null;
      ps.lastProtectedId = sel;
      if (sel) protectedSet.add(sel);
    }
    nd.guardTargetIds = Array.from(protectedSet);
    enterNightStep(room, idx + 1);
  }

  function finalizeMuteStep(room, idx) {
    const ww = room.ww;
    const nd = ww.nightData;
    const muteIds = getEligibleStepActors(room, 'MUTE_WITCH');
    for (const mid of muteIds) {
      const ps = getPState(room, mid);
      ps.lastMutedId = nd.muteTargetId || null;
    }
    enterNightStep(room, idx + 1);
  }

  function getUnblockedWolfVictimId(room) {
    const nd = room.ww.nightData;
    if (!nd || !nd.wolfTargetId) return null;
    if (nd.guardTargetIds.includes(nd.wolfTargetId)) return null;
    return nd.wolfTargetId;
  }

  function getWitchVisibleVictimId(room) {
    const nd = room.ww.nightData;
    const victimId = getUnblockedWolfVictimId(room);
    if (!victimId) return null;
    if (nd.cursedTargetId && nd.cursedTargetId === victimId) return null;
    return victimId;
  }

  function resolveWolves(room, idx) {
    const ww = room.ww;
    const nd = ww.nightData;
    const aliveWolves = getEligibleStepActors(room, 'WOLVES');

    const tally = new Map();
    for (const wid of aliveWolves) {
      const targetId = nd.wolfVotes[wid];
      if (!targetId) continue;
      const targetPs = getPState(room, targetId);
      if (!targetPs || !targetPs.alive || isWolfRole(targetPs.role)) continue;
      tally.set(targetId, (tally.get(targetId) || 0) + 1);
    }

    let maxVotes = 0;
    let topTargets = [];
    for (const [tid, count] of tally.entries()) {
      if (count > maxVotes) {
        maxVotes = count;
        topTargets = [tid];
      } else if (count === maxVotes) {
        topTargets.push(tid);
      }
    }

    if (topTargets.length === 1) {
      nd.wolfTargetId = topTargets[0];
      nd.wolfTieBreak = false;
      nd.wolfTieTargets = [];
      enterNightStep(room, idx + 1);
      return;
    }

    if (topTargets.length > 1 && !nd.wolfTieBreak) {
      bumpStep(room);
      room.phase = WW_PHASES.WW_NIGHT_WOLVES_TIEBREAK;
      nd.wolfTieBreak = true;
      nd.wolfTieTargets = topTargets;
      nd.wolfLockedIds = [];
      ww._stepStartedAt = Date.now();
      pushChatMessage(room, 'wolves', {
        system: true,
        text: '⚠️ Bầy Sói đang hòa phiếu! Có thêm 30 giây để thống nhất 1 mục tiêu — nếu vẫn hòa, đêm nay Sói sẽ KHÔNG cắn được ai!',
      });
      scheduleTimeout(room, timers.WOLF_TIEBREAK, () => {
        resolveWolves(room, idx);
      });
      return;
    }

    // Still tied after tiebreak, or nobody voted
    nd.wolfTargetId = null;
    nd.wolfNoKill = true;
    const notice =
      topTargets.length > 1
        ? '⛔ Hết 30 giây phụ mà bầy Sói vẫn không thống nhất được mục tiêu — đêm nay Sói KHÔNG cắn ai!'
        : '⛔ Bầy Sói không chọn mục tiêu nào — đêm nay Sói KHÔNG cắn ai!';
    nd.wolfOutcomeNotice = notice;
    pushChatMessage(room, 'wolves', {
      system: true,
      text: notice,
    });
    enterNightStep(room, idx + 1);
  }

  function handleWolfVote(room, playerId, targetId, lock = false) {
    if (
      !room.ww ||
      (room.phase !== WW_PHASES.WW_NIGHT_WOLVES && room.phase !== WW_PHASES.WW_NIGHT_WOLVES_TIEBREAK)
    ) {
      return { ok: false, error: 'Hiện không phải lượt của bầy Sói.' };
    }
    const ps = getPState(room, playerId);
    if (!ps || !ps.alive || !isWolfRole(ps.role)) {
      return { ok: false, error: 'Chỉ Ma Sói còn sống mới được chọn mục tiêu cắn.' };
    }

    const nd = room.ww.nightData;
    const chosenId = targetId || nd.wolfVotes[playerId];
    if (!chosenId) {
      return { ok: false, error: 'Vui lòng chọn 1 mục tiêu trước.' };
    }
    const targetPs = getPState(room, chosenId);
    if (!targetPs || !targetPs.alive) {
      return { ok: false, error: 'Mục tiêu không hợp lệ hoặc đã chết.' };
    }
    if (isWolfRole(targetPs.role)) {
      return { ok: false, error: 'Không thể cắn đồng đội Phe Sói.' };
    }

    const prevVote = nd.wolfVotes[playerId];
    nd.wolfVotes[playerId] = chosenId;

    if (prevVote !== chosenId && !lock) {
      nd.wolfLockedIds = nd.wolfLockedIds.filter((id) => id !== playerId);
    }
    if (lock && !nd.wolfLockedIds.includes(playerId)) {
      nd.wolfLockedIds.push(playerId);
    }

    pushFx(
      room,
      'WW_WOLF_VOTE',
      { fromId: playerId, toId: chosenId, locked: Boolean(lock) },
      { scope: 'WOLVES' },
    );

    const aliveWolves = getEligibleStepActors(room, 'WOLVES');
    const allLocked = aliveWolves.every((wid) => nd.wolfLockedIds.includes(wid) && nd.wolfVotes[wid]);
    if (allLocked) {
      const uniqueTargets = new Set(aliveWolves.map((wid) => nd.wolfVotes[wid]));
      if (uniqueTargets.size === 1) {
        const stepIdx = nd.stepIndex;
        finishNightStepRespectingMask(room, () => {
          resolveWolves(room, stepIdx);
        });
      }
    }

    return { ok: true };
  }

  function handleNightAction(room, playerId, payload = {}) {
    if (!room.ww || !room.ww.nightData) {
      return { ok: false, error: 'Hiện không phải ban đêm.' };
    }
    const ps = getPState(room, playerId);
    if (!ps || !ps.alive) {
      return { ok: false, error: 'Bạn đã chết hoặc không thuộc ván này.' };
    }
    const nd = room.ww.nightData;
    const idx = nd.stepIndex;

    // 1. GUARD
    if (room.phase === WW_PHASES.WW_NIGHT_GUARD) {
      if (ps.role !== 'GUARD') return { ok: false, error: 'Không phải lượt của bạn.' };
      if (nd.guardDoneIds.includes(playerId)) return { ok: false, error: 'Bạn đã chọn xong đêm nay.' };
      if (payload.skip) {
        nd.guardSelections[playerId] = null;
      } else {
        const targetPs = getPState(room, payload.targetId);
        if (!targetPs || !targetPs.alive) {
          return { ok: false, error: 'Mục tiêu bảo vệ không hợp lệ.' };
        }
        if (!room.wwConfig.guardSelfProtect && payload.targetId === playerId) {
          return { ok: false, error: 'Luật phòng đang tắt tự bảo vệ bản thân.' };
        }
        if (ps.lastProtectedId && payload.targetId === ps.lastProtectedId) {
          return { ok: false, error: 'Không được bảo vệ cùng 1 người 2 đêm liên tiếp.' };
        }
        nd.guardSelections[playerId] = payload.targetId;
        pushFx(
          room,
          'WW_GUARD_PROTECT',
          { fromId: playerId, toId: payload.targetId },
          { scope: 'PLAYER', playerId },
        );
      }
      nd.guardDoneIds.push(playerId);
      const actors = getEligibleStepActors(room, 'GUARD');
      if (actors.every((id) => nd.guardDoneIds.includes(id))) {
        finishNightStepRespectingMask(room, () => finalizeGuardStep(room, idx));
      }
      return { ok: true };
    }

    // 2. CURSED WOLF
    if (room.phase === WW_PHASES.WW_NIGHT_CURSED_WOLF) {
      if (ps.role !== 'CURSED_WOLF') return { ok: false, error: 'Không phải lượt của bạn.' };
      if (nd.cursedDoneIds.includes(playerId)) return { ok: false, error: 'Bạn đã chọn xong.' };
      const decision = payload.decision || (payload.skip ? 'SKIP' : 'CURSE');
      if (decision === 'CURSE') {
        if (ps.cursedUsed) {
          return { ok: false, error: 'Bạn đã dùng quyền nguyền trong trận này rồi.' };
        }
        const victimId = getUnblockedWolfVictimId(room);
        if (!victimId) {
          return { ok: false, error: 'Đêm nay không có nạn nhân hợp lệ để nguyền.' };
        }
        if (nd.cursedTargetId) {
          return { ok: false, error: 'Nạn nhân đêm nay đã bị nguyền rồi.' };
        }
        nd.cursedTargetId = victimId;
        ps.cursedUsed = true;
        pushFx(
          room,
          'WW_CURSE',
          { fromId: playerId, toId: victimId },
          { scope: 'WOLVES' },
        );
      }
      nd.cursedDoneIds.push(playerId);
      const actors = getEligibleStepActors(room, 'CURSED_WOLF');
      if (actors.every((id) => nd.cursedDoneIds.includes(id))) {
        finishNightStepRespectingMask(room, () => enterNightStep(room, idx + 1));
      }
      return { ok: true };
    }

    // 3. WOLF SEER
    if (room.phase === WW_PHASES.WW_NIGHT_WOLF_SEER) {
      if (ps.role !== 'WOLF_SEER') return { ok: false, error: 'Không phải lượt của bạn.' };
      if (payload.done) {
        if (!nd.wolfSeerDoneIds.includes(playerId)) {
          nd.wolfSeerDoneIds.push(playerId);
        }
        const actors = getEligibleStepActors(room, 'WOLF_SEER');
        if (actors.every((id) => nd.wolfSeerDoneIds.includes(id))) {
          finishNightStepRespectingMask(room, () => enterNightStep(room, idx + 1));
        }
        return { ok: true };
      }
      if (nd.wolfSeerResults[playerId]) {
        return { ok: false, error: 'Đêm nay bạn đã soi xong rồi.' };
      }
      if (payload.skip) {
        nd.wolfSeerDoneIds.push(playerId);
        const actors = getEligibleStepActors(room, 'WOLF_SEER');
        if (actors.every((id) => nd.wolfSeerDoneIds.includes(id))) {
          finishNightStepRespectingMask(room, () => enterNightStep(room, idx + 1));
        }
        return { ok: true };
      }
      const target = getPlayer(room, payload.targetId);
      const targetPs = getPState(room, payload.targetId);
      if (!target || !targetPs || !targetPs.alive) {
        return { ok: false, error: 'Mục tiêu soi không hợp lệ.' };
      }
      if (isWolfRole(targetPs.role)) {
        return { ok: false, error: 'Không cần soi đồng đội Phe Sói.' };
      }
      const roleDef = WW_ROLES[targetPs.role];
      const result = {
        night: room.ww.nightNumber,
        targetId: target.id,
        targetName: target.name,
        roleId: roleDef.id,
        roleName: roleDef.name,
        roleIcon: roleDef.icon,
      };
      nd.wolfSeerResults[playerId] = result;
      ps.inspectHistory.unshift(result);
      pushFx(
        room,
        'WW_WOLF_SEER_SCAN',
        {
          fromId: playerId,
          toId: target.id,
          roleName: roleDef.name,
          roleIcon: roleDef.icon,
        },
        { scope: 'PLAYER', playerId },
      );

      scheduleSubTimeout(room, timers.INSPECT_READ_MS, () => {
        if (room.phase !== WW_PHASES.WW_NIGHT_WOLF_SEER || !room.ww || !room.ww.nightData) return;
        if (!room.ww.nightData.wolfSeerDoneIds.includes(playerId)) {
          room.ww.nightData.wolfSeerDoneIds.push(playerId);
        }
        const actors = getEligibleStepActors(room, 'WOLF_SEER');
        if (actors.every((id) => room.ww.nightData.wolfSeerDoneIds.includes(id))) {
          finishNightStepRespectingMask(room, () => enterNightStep(room, idx + 1));
        }
      });
      return { ok: true };
    }

    // 4. SEER
    if (room.phase === WW_PHASES.WW_NIGHT_SEER) {
      if (ps.role !== 'SEER') return { ok: false, error: 'Không phải lượt của bạn.' };
      if (payload.done) {
        if (!nd.seerDoneIds.includes(playerId)) {
          nd.seerDoneIds.push(playerId);
        }
        const actors = getEligibleStepActors(room, 'SEER');
        if (actors.every((id) => nd.seerDoneIds.includes(id))) {
          finishNightStepRespectingMask(room, () => enterNightStep(room, idx + 1));
        }
        return { ok: true };
      }
      if (nd.seerResults[playerId]) {
        return { ok: false, error: 'Đêm nay bạn đã soi xong rồi.' };
      }
      if (payload.skip) {
        nd.seerDoneIds.push(playerId);
        const actors = getEligibleStepActors(room, 'SEER');
        if (actors.every((id) => nd.seerDoneIds.includes(id))) {
          finishNightStepRespectingMask(room, () => enterNightStep(room, idx + 1));
        }
        return { ok: true };
      }
      const target = getPlayer(room, payload.targetId);
      const targetPs = getPState(room, payload.targetId);
      if (!target || !targetPs || !targetPs.alive || target.id === playerId) {
        return { ok: false, error: 'Mục tiêu soi không hợp lệ.' };
      }
      const seerTeam = WW_ROLES[targetPs.role].seerResult;
      const result = {
        night: room.ww.nightNumber,
        targetId: target.id,
        targetName: target.name,
        teamResult: seerTeam,
        teamLabel: seerTeam === WW_TEAMS.WOLF ? 'Phe Sói' : 'Phe Dân',
      };
      nd.seerResults[playerId] = result;
      ps.inspectHistory.unshift(result);
      pushFx(
        room,
        'WW_SEER_SCAN',
        {
          fromId: playerId,
          toId: target.id,
          isWolf: seerTeam === WW_TEAMS.WOLF,
        },
        { scope: 'PLAYER', playerId },
      );

      scheduleSubTimeout(room, timers.INSPECT_READ_MS, () => {
        if (room.phase !== WW_PHASES.WW_NIGHT_SEER || !room.ww || !room.ww.nightData) return;
        if (!room.ww.nightData.seerDoneIds.includes(playerId)) {
          room.ww.nightData.seerDoneIds.push(playerId);
        }
        const actors = getEligibleStepActors(room, 'SEER');
        if (actors.every((id) => room.ww.nightData.seerDoneIds.includes(id))) {
          finishNightStepRespectingMask(room, () => enterNightStep(room, idx + 1));
        }
      });
      return { ok: true };
    }

    // 5. WITCH
    if (room.phase === WW_PHASES.WW_NIGHT_WITCH) {
      if (ps.role !== 'WITCH') return { ok: false, error: 'Không phải lượt của bạn.' };
      if (nd.cursedTargetId === playerId) return { ok: false, error: 'Không thể dùng kỹ năng.' };
      if (nd.witchDoneIds.includes(playerId)) return { ok: false, error: 'Bạn đã dùng xong lượt đêm nay.' };

      const wantSave = Boolean(payload.save);
      const poisonTargetId = payload.poisonTargetId || null;
      const victimId = getWitchVisibleVictimId(room);

      if (wantSave) {
        if (!ps.savePotionLeft) {
          return { ok: false, error: 'Bạn đã hết bình Cứu.' };
        }
        if (!victimId) {
          return { ok: false, error: 'Đêm nay không có nạn nhân cần cứu.' };
        }
      }

      if (poisonTargetId) {
        if (!ps.poisonPotionLeft) {
          return { ok: false, error: 'Bạn đã hết bình Độc.' };
        }
        const poisonTargetPs = getPState(room, poisonTargetId);
        if (!poisonTargetPs || !poisonTargetPs.alive) {
          return { ok: false, error: 'Mục tiêu dùng bình Độc không hợp lệ.' };
        }
      }

      if (wantSave) {
        ps.savePotionLeft = false;
        nd.witchSaved = true;
        pushFx(
          room,
          'WW_WITCH_SAVE',
          { fromId: playerId, toId: victimId },
          { scope: 'PLAYER', playerId },
        );
      }
      if (poisonTargetId) {
        ps.poisonPotionLeft = false;
        if (!nd.poisonedIds.includes(poisonTargetId)) {
          nd.poisonedIds.push(poisonTargetId);
        }
        pushFx(
          room,
          'WW_WITCH_POISON',
          { fromId: playerId, toId: poisonTargetId },
          { scope: 'PLAYER', playerId },
        );
      }

      nd.witchActions[playerId] = { save: wantSave, poisonTargetId };
      nd.witchDoneIds.push(playerId);

      const actors = getEligibleStepActors(room, 'WITCH');
      if (actors.every((id) => nd.witchDoneIds.includes(id))) {
        finishNightStepRespectingMask(room, () => enterNightStep(room, idx + 1));
      }
      return { ok: true };
    }

    // 6. MUTE WITCH
    if (room.phase === WW_PHASES.WW_NIGHT_MUTE_WITCH) {
      if (ps.role !== 'MUTE_WITCH') return { ok: false, error: 'Không phải lượt của bạn.' };
      if (nd.muteDoneIds.includes(playerId)) return { ok: false, error: 'Bạn đã chọn xong đêm nay.' };

      if (payload.skip) {
        nd.muteTargetId = null;
      } else {
        const targetPs = getPState(room, payload.targetId);
        if (!targetPs || !targetPs.alive) {
          return { ok: false, error: 'Mục tiêu khóa miệng không hợp lệ.' };
        }
        if (ps.lastMutedId && payload.targetId === ps.lastMutedId) {
          return { ok: false, error: 'Không được chọn cùng 1 người bị câm 2 đêm liên tiếp.' };
        }
        nd.muteTargetId = payload.targetId;
        pushFx(
          room,
          'WW_MUTE_CAST',
          { fromId: playerId, toId: payload.targetId },
          { scope: 'PLAYER', playerId },
        );
      }
      nd.muteDoneIds.push(playerId);
      const actors = getEligibleStepActors(room, 'MUTE_WITCH');
      if (actors.every((id) => nd.muteDoneIds.includes(id))) {
        finishNightStepRespectingMask(room, () => finalizeMuteStep(room, idx));
      }
      return { ok: true };
    }

    return { ok: false, error: 'Hành động không phù hợp với pha hiện tại.' };
  }

  // ---- Dawn & Day ----
  function resolveNight(room) {
    const ww = room.ww;
    const nd = ww.nightData;
    bumpStep(room);

    // 1. Cursed Wolf conversion (unless poisoned)
    if (nd.cursedTargetId && !nd.poisonedIds.includes(nd.cursedTargetId)) {
      const converted = getPlayer(room, nd.cursedTargetId);
      const convertedPs = getPState(room, nd.cursedTargetId);
      if (converted && convertedPs && convertedPs.alive) {
        convertedPs.role = 'WEREWOLF';
        convertedPs.wasConverted = true;
        pushChatMessage(room, 'wolves', {
          system: true,
          text: `🩸 ${converted.name} đã bị Sói Nguyền biến thành Ma Sói và gia nhập Phe Sói!`,
        });
      }
    }

    // 2. Collect night deaths
    const deadSet = new Set();
    const unblockedVictim = getUnblockedWolfVictimId(room);
    if (unblockedVictim && !nd.cursedTargetId && !nd.witchSaved) {
      deadSet.add(unblockedVictim);
    }
    for (const pid of nd.poisonedIds) {
      deadSet.add(pid);
    }

    const deadIds = Array.from(deadSet);
    const newlyDeadHunters = [];

    for (const pid of deadIds) {
      const ps = getPState(room, pid);
      if (markDead(room, pid) && ps.role === 'HUNTER') {
        newlyDeadHunters.push(pid);
      }
    }

    // 3. Apply mute if target survived dawn
    if (nd.muteTargetId) {
      const mutePs = getPState(room, nd.muteTargetId);
      if (mutePs && mutePs.alive) {
        ww.mutedPlayerId = nd.muteTargetId;
      }
    }

    ww.dayNumber += 1;
    if (deadIds.length === 0) {
      addLog(room, `☀️ Ngày thứ ${ww.dayNumber}: Đêm qua bình yên, không có ai chết!`, 'system');
    } else {
      const desc = deadIds
        .map((pid) => {
          const p = getPlayer(room, pid);
          const ps = getPState(room, pid);
          const roleText = room.wwConfig.revealRoleOnDeath ? ` (${WW_ROLES[ps.role].name})` : '';
          return `${p.name}${roleText}`;
        })
        .join(', ');
      addLog(room, `☀️ Ngày thứ ${ww.dayNumber}: Đêm qua có người tử nạn — 💀 ${desc}.`, 'danger');
    }

    if (ww.mutedPlayerId) {
      const mp = getPlayer(room, ww.mutedPlayerId);
      if (mp) {
        addLog(room, `🤐 ${mp.name} bị Phù thủy câm khóa miệng suốt ngày hôm nay!`, 'warn');
      }
    }

    pushFx(
      room,
      'WW_DAWN_SUMMARY',
      { dayNumber: ww.dayNumber, deadIds, mutedId: ww.mutedPlayerId },
      { scope: 'ALL' },
    );

    ww.hunterQueue.push(...newlyDeadHunters);
    runHunterQueueOrContinue(room, () => {
      if (!checkWinner(room)) {
        enterDayDiscussion(room);
      }
    });
  }

  function runHunterQueueOrContinue(room, nextFn) {
    const ww = room.ww;
    ww.afterHunterAction = nextFn;

    while (ww.hunterQueue.length > 0) {
      const nextHunterId = ww.hunterQueue.shift();
      const aliveTargets = getAlivePlayers(room);
      if (aliveTargets.length === 0) continue;

      const hunter = getPlayer(room, nextHunterId);
      bumpStep(room);
      room.phase = WW_PHASES.WW_HUNTER_SHOT;
      ww.activeHunterId = nextHunterId;
      addLog(room, `🎯 Thợ săn ${hunter ? hunter.name : ''} đã ngã xuống và đang ngắm bắn!`, 'warn');

      scheduleTimeout(room, timers.HUNTER_SHOT, () => {
        ww.activeHunterId = null;
        addLog(room, `🎯 ${hunter ? hunter.name : 'Thợ săn'} hết giờ và không nổ súng.`, 'info');
        runHunterQueueOrContinue(room, ww.afterHunterAction);
      });
      return;
    }

    ww.activeHunterId = null;
    const cb = ww.afterHunterAction;
    ww.afterHunterAction = null;
    if (cb) cb();
  }

  function handleHunterShoot(room, playerId, targetId) {
    if (!room.ww || room.phase !== WW_PHASES.WW_HUNTER_SHOT) {
      return { ok: false, error: 'Hiện không phải pha Thợ săn bắn.' };
    }
    if (room.ww.activeHunterId !== playerId) {
      return { ok: false, error: 'Chỉ Thợ săn đang nổ súng mới được chọn mục tiêu.' };
    }

    const hunter = getPlayer(room, playerId);
    const ww = room.ww;

    if (targetId === 'SKIP' || !targetId) {
      bumpStep(room);
      ww.activeHunterId = null;
      addLog(room, `🎯 Thợ săn ${hunter ? hunter.name : ''} quyết định không bắn ai.`, 'info');
      runHunterQueueOrContinue(room, ww.afterHunterAction);
      return { ok: true };
    }

    const target = getPlayer(room, targetId);
    const targetPs = getPState(room, targetId);
    if (!target || !targetPs || !targetPs.alive) {
      return { ok: false, error: 'Mục tiêu nổ súng không hợp lệ.' };
    }

    bumpStep(room);
    ww.activeHunterId = null;
    markDead(room, targetId);
    const roleText = room.wwConfig.revealRoleOnDeath ? ` (${WW_ROLES[targetPs.role].name})` : '';
    addLog(room, `🎯 Thợ săn ${hunter ? hunter.name : ''} nổ súng kéo theo 💀 ${target.name}${roleText}!`, 'danger');
    pushFx(room, 'WW_HUNTER_SHOOT', { fromId: playerId, toId: targetId }, { scope: 'ALL' });

    if (targetPs.role === 'HUNTER') {
      ww.hunterQueue.push(targetId);
    }

    runHunterQueueOrContinue(room, ww.afterHunterAction);
    return { ok: true };
  }

  function enterDayDiscussion(room) {
    if (checkWinner(room)) return;
    const ww = room.ww;
    bumpStep(room);
    room.phase = WW_PHASES.WW_DAY_DISCUSSION;
    ww.dayData = {
      stopVotes: [],
      dayVotes: {},
      dayVoteLockedIds: [],
    };
    addLog(
      room,
      '💬 Phiên thảo luận bắt đầu (5 phút). Khi trên 50% người sống bấm "Dừng thảo luận", làng sẽ chuyển sang bỏ phiếu.',
      'info',
    );
    scheduleTimeout(room, timers.DAY_DISCUSSION, () => {
      enterDayVote(room);
    });
  }

  function handleToggleStopDiscussion(room, playerId) {
    if (!room.ww || room.phase !== WW_PHASES.WW_DAY_DISCUSSION) {
      return { ok: false, error: 'Hiện không ở phiên thảo luận.' };
    }
    const ps = getPState(room, playerId);
    if (!ps || !ps.alive) {
      return { ok: false, error: 'Chỉ người còn sống mới được bấm dừng thảo luận.' };
    }

    const dd = room.ww.dayData;
    const idx = dd.stopVotes.indexOf(playerId);
    if (idx === -1) {
      dd.stopVotes.push(playerId);
    } else {
      dd.stopVotes.splice(idx, 1);
    }

    const aliveCount = getAlivePlayers(room).length;
    const needed = Math.floor(aliveCount / 2) + 1;
    if (dd.stopVotes.length >= needed) {
      addLog(
        room,
        `⏹️ Đã có ${dd.stopVotes.length}/${aliveCount} người đồng ý dừng thảo luận (> 50%) — chuyển sang bỏ phiếu treo cổ!`,
        'system',
      );
      enterDayVote(room);
    }
    return { ok: true };
  }

  function enterDayVote(room) {
    if (checkWinner(room)) return;
    const ww = room.ww;
    bumpStep(room);
    room.phase = WW_PHASES.WW_DAY_VOTE;
    if (!ww.dayData) {
      ww.dayData = { stopVotes: [], dayVotes: {}, dayVoteLockedIds: [] };
    } else {
      ww.dayData.dayVotes = {};
      ww.dayData.dayVoteLockedIds = [];
    }
    addLog(room, '🗳️ Bắt đầu bỏ phiếu treo cổ (45 giây)!', 'system');
    scheduleTimeout(room, timers.DAY_VOTE, () => {
      resolveDayVote(room);
    });
  }

  function handleDayVote(room, playerId, targetId, lock = true) {
    if (!room.ww || room.phase !== WW_PHASES.WW_DAY_VOTE) {
      return { ok: false, error: 'Hiện không phải pha bỏ phiếu.' };
    }
    const ps = getPState(room, playerId);
    if (!ps || !ps.alive) {
      return { ok: false, error: 'Chỉ người còn sống mới được bỏ phiếu.' };
    }
    const dd = room.ww.dayData;
    if (!dd.dayVoteLockedIds) dd.dayVoteLockedIds = [];

    if (dd.dayVoteLockedIds.includes(playerId)) {
      return { ok: false, error: 'Bạn đã chốt phiếu rồi.' };
    }

    const chosenTarget = targetId || dd.dayVotes[playerId];
    if (!chosenTarget) {
      return { ok: false, error: 'Vui lòng chọn 1 người hoặc Bỏ qua trước khi chốt.' };
    }
    if (chosenTarget !== 'SKIP') {
      if (chosenTarget === playerId) {
        return { ok: false, error: 'Không thể tự bỏ phiếu treo cổ chính mình.' };
      }
      const targetPs = getPState(room, chosenTarget);
      if (!targetPs || !targetPs.alive) {
        return { ok: false, error: 'Mục tiêu bỏ phiếu không hợp lệ.' };
      }
    }

    dd.dayVotes[playerId] = chosenTarget;
    if (lock && !dd.dayVoteLockedIds.includes(playerId)) {
      dd.dayVoteLockedIds.push(playerId);
    }

    pushFx(
      room,
      'WW_DAY_VOTE',
      { fromId: playerId, toId: chosenTarget, locked: Boolean(lock) },
      { scope: 'ALL' },
    );

    if (lock) {
      const alive = getAlivePlayers(room);
      const allLocked = alive.every((p) => dd.dayVoteLockedIds.includes(p.id));
      const majorityNeeded = Math.floor(alive.length / 2) + 1;
      const lockedCounts = new Map();
      let hasLockedMajority = false;
      for (const id of dd.dayVoteLockedIds) {
        const v = dd.dayVotes[id];
        if (!v) continue;
        const nextCount = (lockedCounts.get(v) || 0) + 1;
        lockedCounts.set(v, nextCount);
        if (nextCount >= majorityNeeded) {
          hasLockedMajority = true;
          break;
        }
      }
      if (allLocked || hasLockedMajority) {
        resolveDayVote(room);
      }
    }
    return { ok: true };
  }

  function resolveDayVote(room) {
    const ww = room.ww;
    const dd = ww.dayData;
    bumpStep(room);

    const alive = getAlivePlayers(room);
    const counts = new Map();
    for (const p of alive) {
      const v = dd.dayVotes[p.id];
      if (!v) continue;
      counts.set(v, (counts.get(v) || 0) + 1);
    }

    let maxVotes = 0;
    let leaders = [];
    for (const [key, count] of counts.entries()) {
      if (count > maxVotes) {
        maxVotes = count;
        leaders = [key];
      } else if (count === maxVotes) {
        leaders.push(key);
      }
    }

    if (leaders.length !== 1 || leaders[0] === 'SKIP') {
      addLog(room, '⚖️ Phiếu bầu hòa hoặc đa số chọn Bỏ qua — hôm nay không có ai bị treo cổ.', 'info');
      startNight(room);
      return;
    }

    const victimId = leaders[0];
    const victim = getPlayer(room, victimId);
    const victimPs = getPState(room, victimId);
    markDead(room, victimId);
    const roleText = room.wwConfig.revealRoleOnDeath ? ` (${WW_ROLES[victimPs.role].name})` : '';
    addLog(room, `🪢 Dân làng đã treo cổ 💀 ${victim.name}${roleText}!`, 'danger');
    pushFx(
      room,
      'WW_LYNCH',
      { victimId, isFool: victimPs.role === 'FOOL' },
      { scope: 'ALL' },
    );

    if (victimPs.role === 'FOOL') {
      finishGame(
        room,
        WW_TEAMS.FOOL,
        [victim.id],
        `🤡 Thằng Ngố (${victim.name}) đã bị treo cổ và giành chiến thắng tuyệt đối!`,
      );
      return;
    }

    if (victimPs.role === 'HUNTER') {
      ww.hunterQueue.push(victimId);
      runHunterQueueOrContinue(room, () => {
        if (!checkWinner(room)) {
          startNight(room);
        }
      });
      return;
    }

    if (!checkWinner(room)) {
      startNight(room);
    }
  }

  // ---- Chat ----
  function canChatInChannel(room, playerId, channel) {
    const ww = room.ww;
    if (!ww) return { ok: false, error: 'Ván đấu chưa bắt đầu.' };
    const ps = getPState(room, playerId);
    if (!ps) return { ok: false, error: 'Người chơi không hợp lệ.' };

    if (channel === 'village') {
      if (room.phase === WW_PHASES.GAME_OVER) return { ok: true };
      if (!ps.alive) return { ok: false, error: 'Người đã chết không thể nhắn vào Chat Làng.' };
      if (ww.mutedPlayerId === playerId) {
        return { ok: false, error: 'Bạn đang bị Phù thủy câm khóa miệng suốt hôm nay!' };
      }
      const dayPhases = [
        WW_PHASES.WW_ROLE_REVEAL,
        WW_PHASES.WW_DAY_DISCUSSION,
        WW_PHASES.WW_DAY_VOTE,
        WW_PHASES.WW_HUNTER_SHOT,
      ];
      if (!dayPhases.includes(room.phase)) {
        return { ok: false, error: 'Ban đêm cả làng đi ngủ, Chat Làng đang tạm khóa.' };
      }
      return { ok: true };
    }

    if (channel === 'wolves') {
      if (!isWolfRole(ps.role)) return { ok: false, error: 'Chỉ Phe Sói mới được dùng kênh Sói.' };
      if (!ps.alive && room.phase !== WW_PHASES.GAME_OVER) {
        return { ok: false, error: 'Sói đã chết không thể nhắn vào Chat Sói.' };
      }
      return { ok: true };
    }

    if (channel === 'dead') {
      if (ps.alive && room.phase !== WW_PHASES.GAME_OVER) {
        return { ok: false, error: 'Chỉ người đã chết mới dùng được Chat Ma.' };
      }
      return { ok: true };
    }

    return { ok: false, error: 'Kênh chat không hợp lệ.' };
  }

  function handleChat(room, playerId, channel, rawText) {
    const perm = canChatInChannel(room, playerId, channel);
    if (!perm.ok) return perm;

    const text = String(rawText || '').trim().slice(0, 300);
    if (!text) return { ok: false, error: 'Tin nhắn không được để trống.' };

    const player = getPlayer(room, playerId);
    pushChatMessage(room, channel, {
      senderId: playerId,
      senderName: player ? player.name : 'Người chơi',
      text,
      system: false,
    });
    return { ok: true };
  }

  function handleReaction(room, playerId, targetId, reaction) {
    if (!room.ww || room.phase === WW_PHASES.LOBBY || room.phase === WW_PHASES.GAME_OVER) {
      return { ok: false, error: 'Chỉ gửi biểu cảm được khi ván đấu đang diễn ra.' };
    }
    const reactPhases = [
      WW_PHASES.WW_ROLE_REVEAL,
      WW_PHASES.WW_DAY_DISCUSSION,
      WW_PHASES.WW_DAY_VOTE,
      WW_PHASES.WW_HUNTER_SHOT,
    ];
    if (!reactPhases.includes(room.phase)) {
      return { ok: false, error: 'Ban đêm cả làng đi ngủ, không thể gửi biểu cảm.' };
    }
    if (!Object.values(WW_REACTIONS).includes(reaction)) {
      return { ok: false, error: 'Biểu cảm không hợp lệ.' };
    }
    const senderPs = getPState(room, playerId);
    if (!senderPs || !senderPs.alive) {
      return { ok: false, error: 'Chỉ người chơi còn sống mới có thể gửi biểu cảm.' };
    }
    if (room.ww.mutedPlayerId === playerId) {
      return { ok: false, error: 'Bạn đang bị khóa miệng hôm nay, không thể gửi biểu cảm.' };
    }
    const targetPs = getPState(room, targetId);
    if (!targetPs || !targetPs.alive || targetId === playerId) {
      return { ok: false, error: 'Mục tiêu biểu cảm không hợp lệ.' };
    }

    const now = Date.now();
    const cooldowns = room.ww._reactionCooldowns || (room.ww._reactionCooldowns = {});
    const lastTs = cooldowns[playerId] || 0;
    if (now - lastTs < WW_REACTION_COOLDOWN_MS) {
      return { ok: false, error: 'Vui lòng chờ 2 giây trước khi gửi biểu cảm tiếp.' };
    }
    cooldowns[playerId] = now;

    pushFx(
      room,
      'SEAT_REACTION',
      { fromId: playerId, toId: targetId, reaction },
      { scope: 'ALL' },
    );
    return { ok: true };
  }

  // ---- Sanitization ----
  function buildLobbyConfigView(room) {
    const cfg = room.wwConfig || createDefaultWWConfig(room.players.length);
    const counts = normalizeRoleCounts(cfg.roleCounts);
    return {
      mode: cfg.mode,
      roleCounts: counts,
      revealRoleOnDeath: Boolean(cfg.revealRoleOnDeath),
      guardSelfProtect: Boolean(cfg.guardSelfProtect),
      balance: computeBalance(counts),
      validation: validateWWConfig(room.players.length, cfg),
    };
  }

  function sanitizeNightView(room, viewerPlayerId) {
    const ww = room.ww;
    const nd = ww.nightData;
    const ps = getPState(room, viewerPlayerId);
    if (!nd || !ps) return null;

    const viewerIsWolf = isWolfRole(ps.role);
    const isGameOver = room.phase === WW_PHASES.GAME_OVER;

    const view = {
      stepKey: WW_NIGHT_STEPS[nd.stepIndex] || null,
      wolfSection: null,
      cursedSection: null,
      guardSection: null,
      wolfSeerSection: null,
      seerSection: null,
      witchSection: null,
      muteSection: null,
    };

    if (viewerIsWolf && ps.alive) {
      const teammates = room.players
        .filter((p) => ww.playerState[p.id] && isWolfRole(ww.playerState[p.id].role))
        .map((p) => {
          const tPs = ww.playerState[p.id];
          const rDef = WW_ROLES[tPs.role];
          return {
            id: p.id,
            name: p.name,
            alive: tPs.alive,
            roleId: rDef.id,
            roleName: rDef.name,
            roleIcon: rDef.icon,
            isSelf: p.id === viewerPlayerId,
          };
        });

      const votesByTarget = {};
      for (const [wid, tid] of Object.entries(nd.wolfVotes)) {
        const wPlayer = getPlayer(room, wid);
        if (!votesByTarget[tid]) votesByTarget[tid] = [];
        votesByTarget[tid].push(wPlayer ? wPlayer.name : 'Sói');
      }

      view.wolfSection = {
        teammates,
        votes: { ...nd.wolfVotes },
        votesByTarget,
        myVote: nd.wolfVotes[viewerPlayerId] || null,
        myLocked: nd.wolfLockedIds.includes(viewerPlayerId),
        lockedIds: nd.wolfLockedIds.slice(),
        tieBreak: nd.wolfTieBreak,
        tieTargets: nd.wolfTieTargets.slice(),
        wolfNoKill: nd.wolfNoKill,
        wolfOutcomeNotice: nd.wolfOutcomeNotice,
      };
    }

    if (ps.role === 'GUARD' && ps.alive && room.phase === WW_PHASES.WW_NIGHT_GUARD) {
      view.guardSection = {
        done: nd.guardDoneIds.includes(playerIdOrSelf(viewerPlayerId)),
        lastProtectedId: ps.lastProtectedId,
        guardSelfProtect: Boolean(room.wwConfig.guardSelfProtect),
      };
    }

    if (ps.role === 'CURSED_WOLF' && ps.alive && room.phase === WW_PHASES.WW_NIGHT_CURSED_WOLF) {
      const victimId = getUnblockedWolfVictimId(room);
      view.cursedSection = {
        done: nd.cursedDoneIds.includes(viewerPlayerId),
        cursedUsed: ps.cursedUsed,
        victimId,
      };
    }

    if (ps.role === 'WOLF_SEER' && ps.alive && room.phase === WW_PHASES.WW_NIGHT_WOLF_SEER) {
      view.wolfSeerSection = {
        done: nd.wolfSeerDoneIds.includes(viewerPlayerId),
        result: nd.wolfSeerResults[viewerPlayerId] || null,
      };
    }

    if (ps.role === 'SEER' && ps.alive && room.phase === WW_PHASES.WW_NIGHT_SEER) {
      view.seerSection = {
        done: nd.seerDoneIds.includes(viewerPlayerId),
        result: nd.seerResults[viewerPlayerId] || null,
      };
    }

    if (
      ps.role === 'WITCH' &&
      ps.alive &&
      room.phase === WW_PHASES.WW_NIGHT_WITCH &&
      nd.cursedTargetId !== viewerPlayerId
    ) {
      view.witchSection = {
        done: nd.witchDoneIds.includes(viewerPlayerId),
        savePotionLeft: ps.savePotionLeft,
        poisonPotionLeft: ps.poisonPotionLeft,
        victimId: getWitchVisibleVictimId(room),
      };
    }

    if (ps.role === 'MUTE_WITCH' && ps.alive && room.phase === WW_PHASES.WW_NIGHT_MUTE_WITCH) {
      view.muteSection = {
        done: nd.muteDoneIds.includes(viewerPlayerId),
        lastMutedId: ps.lastMutedId,
      };
    }

    if (isGameOver) return null;
    return view;
  }

  function playerIdOrSelf(id) {
    return id;
  }

  function sanitizeStateForPlayer(room, viewerPlayerId) {
    const ww = room.ww;
    const viewerPs = getPState(room, viewerPlayerId);
    const viewerIsWolf = viewerPs ? isWolfRole(viewerPs.role) : false;
    const viewerAlive = viewerPs ? viewerPs.alive : true;
    const isGameOver = room.phase === WW_PHASES.GAME_OVER;

    const aliveCount = getAlivePlayers(room).length;
    const stopVotes = ww.dayData ? ww.dayData.stopVotes.slice() : [];
    const dayVotes = ww.dayData ? { ...ww.dayData.dayVotes } : {};
    const dayVoteLockedIds = ww.dayData && ww.dayData.dayVoteLockedIds ? ww.dayData.dayVoteLockedIds.slice() : [];

    const voteCounts = {};
    for (const targetId of Object.values(dayVotes)) {
      voteCounts[targetId] = (voteCounts[targetId] || 0) + 1;
    }

    // Build wolf teammates list for self-panel even during day/reveal
    const wolfTeammates = viewerIsWolf
      ? room.players
          .filter((p) => ww.playerState[p.id] && isWolfRole(ww.playerState[p.id].role))
          .map((p) => {
            const tPs = ww.playerState[p.id];
            const rDef = WW_ROLES[tPs.role];
            return {
              id: p.id,
              name: p.name,
              alive: tPs.alive,
              roleId: rDef.id,
              roleName: rDef.name,
              roleIcon: rDef.icon,
              isSelf: p.id === viewerPlayerId,
            };
          })
      : [];

    return {
      gameType: 'werewolf',
      code: room.code,
      hostId: room.hostId,
      myPlayerId: viewerPlayerId,
      phase: room.phase,
      wwConfig: buildLobbyConfigView(room),
      nightNumber: ww.nightNumber,
      dayNumber: ww.dayNumber,
      aliveCount,
      mutedPlayerId: ww.mutedPlayerId,
      activeHunterId: ww.activeHunterId,
      canReact: canPlayerReact(room, viewerPlayerId),
      revealReadyIds: ww.revealReadyIds.slice(),
      winnerTeam: ww.winnerTeam,
      winnerIds: ww.winnerIds.slice(),
      winReason: ww.winReason,
      timerEndsAt: ww.timerEndsAt,
      serverNow: Date.now(),
      myState: viewerPs
        ? {
            role: viewerPs.role,
            alive: viewerPs.alive,
            savePotionLeft: viewerPs.savePotionLeft,
            poisonPotionLeft: viewerPs.poisonPotionLeft,
            cursedUsed: viewerPs.cursedUsed,
            wasConverted: viewerPs.wasConverted,
            lastProtectedId: viewerPs.lastProtectedId,
            lastMutedId: viewerPs.lastMutedId,
            inspectHistory: viewerPs.inspectHistory.slice(),
            wolfTeammates,
            isMuted: ww.mutedPlayerId === viewerPlayerId,
          }
        : null,
      players: room.players.map((p) => {
        const ps = ww.playerState[p.id];
        const canSeeRole =
          p.id === viewerPlayerId ||
          isGameOver ||
          (!ps.alive && ps.revealedRole) ||
          (viewerIsWolf && isWolfRole(ps.role));

        return {
          id: p.id,
          name: p.name,
          alive: ps.alive,
          connected: p.connected,
          isHost: p.id === room.hostId,
          isSelf: p.id === viewerPlayerId,
          role: canSeeRole ? ps.role : null,
          revealedRole: ps.revealedRole,
          isMuted: ww.mutedPlayerId === p.id,
          dayVoteTargetId: dayVotes[p.id] || null,
          dayVotesReceived: voteCounts[p.id] || 0,
        };
      }),
      nightView: sanitizeNightView(room, viewerPlayerId),
      dayView: {
        stopVotes,
        stopNeeded: Math.floor(aliveCount / 2) + 1,
        iVotedStop: stopVotes.includes(viewerPlayerId),
        myDayVote: dayVotes[viewerPlayerId] || null,
        dayVoteLockedIds,
        iLockedDayVote: dayVoteLockedIds.includes(viewerPlayerId),
        dayVoteMajorityNeeded: Math.floor(aliveCount / 2) + 1,
        skipVotesCount: voteCounts.SKIP || 0,
        voteCounts,
      },
      chat: {
        village: ww.chat.village.slice(),
        wolves: viewerIsWolf || isGameOver ? ww.chat.wolves.slice() : null,
        dead: !viewerAlive || isGameOver ? ww.chat.dead.slice() : null,
        permissions: {
          village: canChatInChannel(room, viewerPlayerId, 'village'),
          wolves: canChatInChannel(room, viewerPlayerId, 'wolves'),
          dead: canChatInChannel(room, viewerPlayerId, 'dead'),
        },
      },
      logs: ww.logs.slice(0, 40),
      fxEvents: sanitizeFxEventsForPlayer(room, viewerPlayerId, viewerIsWolf, isGameOver),
    };
  }

  return {
    destroyRoom,
    syncRecommendedConfig,
    updateConfig,
    startGame,
    restartToLobby,
    handleSkipReveal,
    handleWolfVote,
    handleNightAction,
    handleToggleStopDiscussion,
    handleDayVote,
    handleHunterShoot,
    handleChat,
    handleReaction,
    buildLobbyConfigView,
    sanitizeStateForPlayer,
  };
}

module.exports = {
  createWerewolfEngine,
};
