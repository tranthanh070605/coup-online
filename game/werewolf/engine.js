'use strict';

const {
  WW_LIMITS,
  WW_PLAY_MODES,
  WW_TEAMS,
  WW_ROLES,
  WW_ROLE_LIST,
  WW_PHASES,
  WW_NIGHT_STEPS,
  WW_DEFAULT_TIMERS_MS,
  WW_REACTIONS,
  WW_REACTION_COOLDOWN_MS,
  WW_PRESET_PACKS,
  WW_RECOMMENDATION_GUIDES,
  isWolfRole,
  isBitingWolfRole,
  getNightWakeText,
  getNightSleepText,
  stripEmojiForSpeech,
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
    ROLE_REVEAL_IN_PERSON: timersOverride.ROLE_REVEAL_IN_PERSON ?? WW_DEFAULT_TIMERS_MS.ROLE_REVEAL_IN_PERSON,
    NIGHT_SLEEP_INTRO: timersOverride.NIGHT_SLEEP_INTRO ?? WW_DEFAULT_TIMERS_MS.NIGHT_SLEEP_INTRO,
    NIGHT_SLEEP_GAP: timersOverride.NIGHT_SLEEP_GAP ?? WW_DEFAULT_TIMERS_MS.NIGHT_SLEEP_GAP,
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

  function isInPerson(room) {
    return Boolean(room && room.wwConfig && room.wwConfig.playMode === WW_PLAY_MODES.IN_PERSON);
  }

  function pushVoiceCue(room, kind, text, meta = {}) {
    if (!isInPerson(room) || !room.ww) return;
    const cleanText = stripEmojiForSpeech(text);
    if (!cleanText) return;
    room.ww._voiceSeq = (room.ww._voiceSeq || 0) + 1;
    room.ww.voiceCues.push({
      seq: room.ww._voiceSeq,
      ts: Date.now(),
      kind,
      text: cleanText,
      ...meta,
    });
    if (room.ww.voiceCues.length > 30) {
      room.ww.voiceCues.shift();
    }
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

  function getDeadPlayers(room) {
    if (!room.ww) return [];
    return room.players.filter((p) => {
      const ps = room.ww.playerState[p.id];
      return ps && !ps.alive;
    });
  }

  function getBaseFaction(roleId) {
    const def = WW_ROLES[roleId];
    if (!def) return WW_TEAMS.VILLAGE;
    if (def.team === WW_TEAMS.WOLF) return WW_TEAMS.WOLF;
    if (def.team === WW_TEAMS.VILLAGE) return WW_TEAMS.VILLAGE;
    return roleId;
  }

  function isLoverPlayer(room, playerId) {
    return Boolean(room.ww && Array.isArray(room.ww.lovers) && room.ww.lovers.includes(playerId));
  }

  function isCrossFactionLovers(room) {
    const ww = room.ww;
    if (!ww || !Array.isArray(ww.lovers) || ww.lovers.length !== 2) return false;
    const ps1 = getPState(room, ww.lovers[0]);
    const ps2 = getPState(room, ww.lovers[1]);
    if (!ps1 || !ps2) return false;
    return getBaseFaction(ps1.role) !== getBaseFaction(ps2.role);
  }

  function getDetectiveTeamKey(roleId) {
    return getBaseFaction(roleId);
  }

  function getDayVoteWeight(room, playerId) {
    const ps = getPState(room, playerId);
    if (!ps || !ps.alive) return 0;
    if (ps.role === 'MAYOR' && ps.mayorRevealed) return 2;
    return 1;
  }

  function pushFx(room, type, payload = {}, audience = { scope: 'ALL' }) {
    pushFxEvent(
      room,
      type,
      { ...payload, _audience: audience },
      { maxSize: 40, seqKey: '_wwFxSeq', listKey: '_wwFxEvents' },
    );
  }

  function sanitizeFxEventsForPlayer(room, viewerPlayerId, viewerIsWolf, viewerIsLover, isGameOver) {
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
      } else if (aud.scope === 'LOVERS') {
        allowed = Boolean(viewerIsLover || isGameOver);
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
    if (room.wwConfig.playMode !== WW_PLAY_MODES.IN_PERSON) {
      room.wwConfig.playMode = WW_PLAY_MODES.ONLINE;
    }
    if (!room.wwConfig.presetPack || !WW_PRESET_PACKS[room.wwConfig.presetPack]) {
      room.wwConfig.presetPack = 'classic';
    }
    if (room.wwConfig.mode === 'recommended') {
      room.wwConfig.roleCounts = getRecommendedRoleCounts(room.players.length, room.wwConfig.presetPack);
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

    if (patch.playMode === WW_PLAY_MODES.ONLINE || patch.playMode === WW_PLAY_MODES.IN_PERSON) {
      room.wwConfig.playMode = patch.playMode;
    }

    if (patch.presetPack && WW_PRESET_PACKS[patch.presetPack]) {
      room.wwConfig.presetPack = patch.presetPack;
      room.wwConfig.mode = 'recommended';
      room.wwConfig.roleCounts = getRecommendedRoleCounts(room.players.length, patch.presetPack);
    } else if (patch.useRecommended === true || patch.mode === 'recommended') {
      room.wwConfig.mode = 'recommended';
      room.wwConfig.roleCounts = getRecommendedRoleCounts(
        room.players.length,
        room.wwConfig.presetPack || 'classic',
      );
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
        elderArmor: roleId === 'ELDER',
        mayorRevealed: false,
        doppelTargetId: null,
        doppelCopiedFromId: null,
        dousedIds: [],
        inspectHistory: [],
      };
    });

    room.ww = {
      nightNumber: 0,
      dayNumber: 0,
      initialRoleCounts: counts,
      playerState,
      revealReadyIds: [],
      lovers: null,
      wolfDoubleKillNextNight: false,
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
        lovers: [],
        dead: [],
      },
      timerEndsAt: null,
      _stepStartedAt: null,
      _timerHandle: null,
      _subTimers: [],
      _stepSeq: 0,
      _reactionCooldowns: {},
      _voiceSeq: 0,
      voiceCues: [],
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
      `🌙 Ván Ma Sói bắt đầu (${room.players.length} người — ${isInPerson(room) ? 'Trực tiếp Quản trò nói • ' : ''}${room.wwConfig.revealRoleOnDeath ? 'Lộ vai khi chết' : 'Ẩn vai khi chết'}).`,
      'system',
    );
    pushChatMessage(room, 'wolves', {
      system: true,
      text: '🐺 Đây là kênh chat KÍN của Phe Sói. Chỉ các thành viên Phe Sói mới đọc và nhắn được tại đây.',
    });

    if (isInPerson(room)) {
      pushVoiceCue(
        room,
        'ROLE_REVEAL',
        'Quản trò đã chia vai bí mật. Mọi người hãy lặng lẽ xem vai trên điện thoại rồi úp máy xuống khi sẵn sàng.',
      );
    }

    const revealDuration = isInPerson(room) ? timers.ROLE_REVEAL_IN_PERSON : timers.ROLE_REVEAL;
    scheduleTimeout(room, revealDuration, () => {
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

    if (alive.length === 0) {
      finishGame(
        room,
        WW_TEAMS.NEUTRAL,
        [],
        '💀 Toàn bộ ngôi làng đã tử nạn — không có phe nào giành chiến thắng!',
      );
      return true;
    }

    // 1. Cross-faction Lovers win if they are the final 2 survivors
    if (isCrossFactionLovers(room)) {
      const l1 = getPState(room, ww.lovers[0]);
      const l2 = getPState(room, ww.lovers[1]);
      if (l1 && l2 && l1.alive && l2.alive && alive.length === 2) {
        const p1 = getPlayer(room, ww.lovers[0]);
        const p2 = getPlayer(room, ww.lovers[1]);
        finishGame(
          room,
          WW_TEAMS.LOVERS,
          ww.lovers.slice(),
          `💘 Cặp Đôi khác phe (${p1 ? p1.name : ''} & ${p2 ? p2.name : ''}) sống sót cuối cùng và giành chiến thắng!`,
        );
        return true;
      }
    }

    const alivePackWolves = alive.filter((p) => isBitingWolfRole(ww.playerState[p.id].role));
    const aliveWolfTeam = alive.filter((p) => isWolfRole(ww.playerState[p.id].role));
    const aliveNonWolfTeam = alive.filter((p) => !isWolfRole(ww.playerState[p.id].role));
    const aliveSKs = alive.filter((p) => ww.playerState[p.id].role === 'SERIAL_KILLER');
    const aliveArsonists = alive.filter((p) => ww.playerState[p.id].role === 'ARSONIST');

    // 2. Serial Killer solo win
    if (aliveSKs.length > 0) {
      const onlySKs = alive.length === aliveSKs.length;
      const otherPlayer = alive.length === 2 ? alive.find((p) => ww.playerState[p.id].role !== 'SERIAL_KILLER') : null;
      const otherIsRevealedMayor = otherPlayer && ww.playerState[otherPlayer.id].role === 'MAYOR' && ww.playerState[otherPlayer.id].mayorRevealed;
      const sk1v1Win =
        alive.length === 2 &&
        aliveSKs.length === 1 &&
        alivePackWolves.length === 0 &&
        aliveArsonists.length === 0 &&
        !otherIsRevealedMayor;
      if (onlySKs || sk1v1Win) {
        finishGame(
          room,
          WW_TEAMS.SERIAL_KILLER,
          aliveSKs.map((p) => p.id),
          `🔪 Sát Nhân Hàng Loạt (${aliveSKs.map((p) => p.name).join(', ')}) đã thống trị bóng đêm và giành chiến thắng!`,
        );
        return true;
      }
    }

    // 3. Arsonist solo win
    if (aliveArsonists.length > 0) {
      const onlyArs = alive.length === aliveArsonists.length;
      const otherPlayer = alive.length === 2 ? alive.find((p) => ww.playerState[p.id].role !== 'ARSONIST') : null;
      const otherIsRevealedMayor = otherPlayer && ww.playerState[otherPlayer.id].role === 'MAYOR' && ww.playerState[otherPlayer.id].mayorRevealed;
      const ars1v1Win =
        alive.length === 2 &&
        aliveArsonists.length === 1 &&
        alivePackWolves.length === 0 &&
        aliveSKs.length === 0 &&
        !otherIsRevealedMayor;
      if (onlyArs || ars1v1Win) {
        finishGame(
          room,
          WW_TEAMS.ARSONIST,
          aliveArsonists.map((p) => p.id),
          `🔥 Kẻ Phóng Hỏa (${aliveArsonists.map((p) => p.name).join(', ')}) đã thiêu rụi cả làng và giành chiến thắng!`,
        );
        return true;
      }
    }

    // 4. Village win (all biting wolves + lethal 3rd parties eliminated)
    if (alivePackWolves.length === 0 && aliveSKs.length === 0 && aliveArsonists.length === 0) {
      finishGame(
        room,
        WW_TEAMS.VILLAGE,
        room.players
          .filter((p) => {
            const roleId = ww.playerState[p.id].role;
            return (WW_ROLES[roleId] && WW_ROLES[roleId].team === WW_TEAMS.VILLAGE) || roleId === 'DOPPELGANGER';
          })
          .map((p) => p.id),
        '🎉 Toàn bộ mối đe dọa (Ma Sói & sát thủ) đã bị tiêu diệt — Phe Dân giành chiến thắng!',
      );
      return true;
    }

    // 5. Wolf win (only when lethal 3rd parties are gone and Wolf team >= non-Wolf team)
    if (alivePackWolves.length > 0 && aliveSKs.length === 0 && aliveArsonists.length === 0 && aliveWolfTeam.length >= aliveNonWolfTeam.length) {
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
    pushVoiceCue(room, 'GAME_OVER', `Ván đấu kết thúc! ${stripEmojiForSpeech(winReason)}`);
  }

  function markDead(room, playerId) {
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

  function transformDoppelganger(room, doppelId, deadTargetId) {
    const ww = room.ww;
    const dPlayer = getPlayer(room, doppelId);
    const dPs = getPState(room, doppelId);
    const targetPs = getPState(room, deadTargetId);
    if (!dPlayer || !dPs || !dPs.alive || dPs.role !== 'DOPPELGANGER' || !targetPs) return;

    const newRole = targetPs.role === 'DOPPELGANGER' ? 'VILLAGER' : targetPs.role;
    dPs.role = newRole;
    dPs.doppelTargetId = null;
    dPs.doppelCopiedFromId = deadTargetId;
    dPs.savePotionLeft = newRole === 'WITCH';
    dPs.poisonPotionLeft = newRole === 'WITCH';
    dPs.cursedUsed = false;
    dPs.elderArmor = newRole === 'ELDER';
    dPs.mayorRevealed = false;
    dPs.dousedIds = [];

    const roleDef = WW_ROLES[newRole];
    if (isWolfRole(newRole)) {
      pushChatMessage(room, 'wolves', {
        system: true,
        text: `🪞 ${dPlayer.name} (Nhân Bản) đã sao chép vai ${roleDef.icon} ${roleDef.name} và gia nhập Phe Sói!`,
      });
    }
    pushFx(
      room,
      'WW_DOPPEL_TRANSFORM',
      { playerId: doppelId, newRole, roleName: roleDef.name, roleIcon: roleDef.icon },
      { scope: 'PLAYER', playerId: doppelId },
    );
  }

  function killPlayersAndCascade(room, initialDeadIds) {
    const ww = room.ww;
    const queue = Array.isArray(initialDeadIds) ? initialDeadIds.slice() : [];
    const processed = new Set();
    const allDeadIds = [];
    const newlyDeadHunters = [];

    while (queue.length > 0) {
      const pid = queue.shift();
      if (!pid || processed.has(pid)) continue;
      const ps = getPState(room, pid);
      if (!ps || !ps.alive) continue;
      processed.add(pid);

      if (!markDead(room, pid)) continue;
      allDeadIds.push(pid);

      if (ps.role === 'HUNTER') {
        newlyDeadHunters.push(pid);
      }

      // Lover heartbreak cascade
      if (Array.isArray(ww.lovers) && ww.lovers.includes(pid)) {
        const partnerId = ww.lovers.find((id) => id !== pid);
        const partner = partnerId ? getPlayer(room, partnerId) : null;
        const partnerPs = partnerId ? getPState(room, partnerId) : null;
        if (partner && partnerPs && partnerPs.alive && !processed.has(partnerId)) {
          const deadPlayer = getPlayer(room, pid);
          addLog(
            room,
            `💔 ${partner.name} quá đau buồn nên đã chết theo người yêu (${deadPlayer ? deadPlayer.name : ''})!`,
            'danger',
          );
          pushFx(
            room,
            'WW_LOVER_HEARTBREAK',
            { deadId: partnerId, ofId: pid },
            { scope: 'ALL' },
          );
          queue.push(partnerId);
        }
      }

      // Doppelganger copies dead idol
      for (const p of room.players) {
        const otherPs = getPState(room, p.id);
        if (otherPs && otherPs.alive && otherPs.role === 'DOPPELGANGER' && otherPs.doppelTargetId === pid) {
          transformDoppelganger(room, p.id, pid);
        }
      }
    }

    return { allDeadIds, newlyDeadHunters };
  }

  // ---- Night Flow ----
  function startNight(room) {
    if (checkWinner(room)) return;
    const ww = room.ww;
    bumpStep(room);
    ww.nightNumber += 1;
    ww.mutedPlayerId = null;
    ww.dayData = null;
    const wolfKillLimit = ww.wolfDoubleKillNextNight ? 2 : 1;
    ww.wolfDoubleKillNextNight = false;

    ww.nightData = {
      stepIndex: 0,
      cupidDoneIds: [],
      doppelDoneIds: [],
      guardTargetIds: [],
      guardSelections: {},
      guardDoneIds: [],
      shamanTargetIds: [],
      shamanDoneIds: [],
      wolfKillLimit,
      wolfVotes: {},
      wolfMultiVotes: {},
      wolfLockedIds: [],
      wolfTargetId: null,
      wolfTargetIds: [],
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
      detectiveDoneIds: [],
      detectiveResults: {},
      mediumDoneIds: [],
      mediumResults: {},
      witchActions: {},
      witchDoneIds: [],
      witchSaved: false,
      witchSavedIds: [],
      poisonedIds: [],
      skTargetIds: [],
      skDoneIds: [],
      arsonDoneIds: [],
      arsonIgniteBy: [],
      muteTargetId: null,
      muteDoneIds: [],
      sleepGap: null,
    };
    addLog(room, `🌙 Đêm thứ ${ww.nightNumber} buông xuống. Cả làng đi ngủ...`, 'system');
    if (wolfKillLimit === 2) {
      pushChatMessage(room, 'wolves', {
        system: true,
        text: '🐾 Sói Con đã hy sinh — đêm nay Bầy Sói được chọn cắn TỐI ĐA 2 người!',
      });
    }
    pushFx(room, 'WW_PHASE_NIGHT', { nightNumber: ww.nightNumber }, { scope: 'ALL' });
    if (isInPerson(room)) {
      room.phase = WW_PHASES.WW_NIGHT_SLEEP_INTRO;
      pushVoiceCue(
        room,
        'NIGHT_START',
        `Đêm thứ ${ww.nightNumber} bắt đầu. Tất cả mọi người hãy đặt điện thoại xuống, nhắm mắt và đi ngủ.`,
        { nightNumber: ww.nightNumber },
      );
      scheduleTimeout(room, timers.NIGHT_SLEEP_INTRO, () => {
        enterNightStep(room, 0);
      });
      return;
    }
    enterNightStep(room, 0);
  }

  function getStepPhase(stepKey) {
    const map = {
      CUPID: WW_PHASES.WW_NIGHT_CUPID,
      DOPPELGANGER: WW_PHASES.WW_NIGHT_DOPPELGANGER,
      GUARD: WW_PHASES.WW_NIGHT_GUARD,
      SHAMAN_WOLF: WW_PHASES.WW_NIGHT_SHAMAN_WOLF,
      WOLVES: WW_PHASES.WW_NIGHT_WOLVES,
      CURSED_WOLF: WW_PHASES.WW_NIGHT_CURSED_WOLF,
      WOLF_SEER: WW_PHASES.WW_NIGHT_WOLF_SEER,
      SEER: WW_PHASES.WW_NIGHT_SEER,
      DETECTIVE: WW_PHASES.WW_NIGHT_DETECTIVE,
      MEDIUM: WW_PHASES.WW_NIGHT_MEDIUM,
      WITCH: WW_PHASES.WW_NIGHT_WITCH,
      SERIAL_KILLER: WW_PHASES.WW_NIGHT_SERIAL_KILLER,
      ARSONIST: WW_PHASES.WW_NIGHT_ARSONIST,
      MUTE_WITCH: WW_PHASES.WW_NIGHT_MUTE_WITCH,
    };
    return map[stepKey];
  }

  function hasRoleInGame(room, stepKey) {
    const ww = room.ww;
    const init = ww.initialRoleCounts;
    const alive = getAlivePlayers(room);

    if (stepKey === 'CUPID' || stepKey === 'DOPPELGANGER') {
      return ww.nightNumber === 1 && (init[stepKey] || 0) > 0;
    }
    if (stepKey === 'MEDIUM') {
      return ww.nightNumber >= 2 && getDeadPlayers(room).length > 0 && ((init.MEDIUM || 0) > 0 || alive.some((p) => ww.playerState[p.id].role === 'MEDIUM'));
    }
    if (stepKey === 'WOLVES') {
      const hasInitBiter = WW_ROLE_LIST.some((r) => isBitingWolfRole(r) && (init[r] || 0) > 0);
      return hasInitBiter || alive.some((p) => isBitingWolfRole(ww.playerState[p.id].role));
    }
    return (init[stepKey] || 0) > 0 || alive.some((p) => ww.playerState[p.id].role === stepKey);
  }

  function getEligibleStepActors(room, stepKey) {
    const ww = room.ww;
    const alive = getAlivePlayers(room);
    if (stepKey === 'WOLVES') {
      return alive.filter((p) => isBitingWolfRole(ww.playerState[p.id].role)).map((p) => p.id);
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
    scheduleTimeout(room, waitMs, nextFn, false);
  }

  function advanceAfterNightStep(room, finishedStepKey, nextIndex) {
    if (!isInPerson(room)) {
      enterNightStep(room, nextIndex);
      return;
    }
    const ww = room.ww;
    if (!ww || !ww.nightData) return;
    bumpStep(room);
    room.phase = WW_PHASES.WW_NIGHT_SLEEP_GAP;
    ww.nightData.sleepGap = {
      finishedStepKey,
      nextStepIndex: nextIndex,
    };
    pushVoiceCue(room, 'SLEEP', getNightSleepText(finishedStepKey), { stepKey: finishedStepKey });
    scheduleTimeout(room, timers.NIGHT_SLEEP_GAP, () => {
      if (room.ww && room.ww.nightData) {
        room.ww.nightData.sleepGap = null;
      }
      enterNightStep(room, nextIndex);
    });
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
      pushVoiceCue(room, 'WAKE', getNightWakeText(stepKey, ww.nightData), { stepKey });
      scheduleTimeout(
        room,
        randomFakeDuration(),
        () => {
          advanceAfterNightStep(room, stepKey, idx + 1);
        },
        false,
      );
      return;
    }

    bumpStep(room);
    room.phase = getStepPhase(stepKey);
    ww.nightData.stepIndex = idx;
    ww._stepStartedAt = Date.now();
    pushVoiceCue(room, 'WAKE', getNightWakeText(stepKey, ww.nightData), { stepKey });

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
      advanceAfterNightStep(room, stepKey, idx + 1);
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
    advanceAfterNightStep(room, 'GUARD', idx + 1);
  }

  function finalizeMuteStep(room, idx) {
    const ww = room.ww;
    const nd = ww.nightData;
    const muteIds = getEligibleStepActors(room, 'MUTE_WITCH');
    for (const mid of muteIds) {
      const ps = getPState(room, mid);
      ps.lastMutedId = nd.muteTargetId || null;
    }
    advanceAfterNightStep(room, 'MUTE_WITCH', idx + 1);
  }

  function getUnblockedWolfVictimIds(room) {
    const nd = room.ww.nightData;
    if (!nd || !Array.isArray(nd.wolfTargetIds) || nd.wolfTargetIds.length === 0) return [];
    return nd.wolfTargetIds.filter((tid) => !nd.guardTargetIds.includes(tid));
  }

  function getUnblockedWolfVictimId(room) {
    return getUnblockedWolfVictimIds(room)[0] || null;
  }

  function getWitchVisibleVictimIds(room) {
    const nd = room.ww.nightData;
    if (!nd || !Array.isArray(nd.wolfTargetIds) || nd.wolfTargetIds.length === 0) return [];
    return nd.wolfTargetIds.filter((tid) => {
      if (nd.cursedTargetId && nd.cursedTargetId === tid) return false;
      const tPs = getPState(room, tid);
      if (tPs && tPs.role === 'CURSED_VILLAGER' && !nd.guardTargetIds.includes(tid)) return false;
      return true;
    });
  }

  function getWitchVisibleVictimId(room) {
    return getWitchVisibleVictimIds(room)[0] || null;
  }

  function resolveWolves(room, idx) {
    const ww = room.ww;
    const nd = ww.nightData;
    const aliveWolves = getEligibleStepActors(room, 'WOLVES');
    const aliveNonWolves = getAlivePlayers(room).filter((p) => !isWolfRole(ww.playerState[p.id].role));
    const killLimit = Math.min(nd.wolfKillLimit || 1, aliveNonWolves.length);

    if (killLimit <= 1) {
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
        nd.wolfTargetIds = [topTargets[0]];
        nd.wolfTieBreak = false;
        nd.wolfTieTargets = [];
        advanceAfterNightStep(room, 'WOLVES', idx + 1);
        return;
      }

      if (topTargets.length > 1 && !nd.wolfTieBreak) {
        bumpStep(room);
        room.phase = WW_PHASES.WW_NIGHT_WOLVES_TIEBREAK;
        nd.wolfTieBreak = true;
        nd.wolfTieTargets = topTargets;
        nd.wolfLockedIds = [];
        ww._stepStartedAt = Date.now();
        pushVoiceCue(
          room,
          'WOLF_TIEBREAK',
          'Bầy Sói đang hòa phiếu. Các bạn có thêm 30 giây để thống nhất mục tiêu.',
          { stepKey: 'WOLVES' },
        );
        pushChatMessage(room, 'wolves', {
          system: true,
          text: '⚠️ Bầy Sói đang hòa phiếu! Có thêm 30 giây để thống nhất 1 mục tiêu — nếu vẫn hòa, đêm nay Sói sẽ KHÔNG cắn được ai!',
        });
        scheduleTimeout(room, timers.WOLF_TIEBREAK, () => {
          resolveWolves(room, idx);
        });
        return;
      }

      nd.wolfTargetId = null;
      nd.wolfTargetIds = [];
      nd.wolfNoKill = true;
      const notice =
        topTargets.length > 1
          ? '⛔ Hết 30 giây phụ mà bầy Sói vẫn không thống nhất được mục tiêu — đêm nay Sói KHÔNG cắn ai!'
          : '⛔ Bầy Sói không chọn mục tiêu nào — đêm nay Sói KHÔNG cắn ai!';
      nd.wolfOutcomeNotice = notice;
      pushChatMessage(room, 'wolves', { system: true, text: notice });
      advanceAfterNightStep(room, 'WOLVES', idx + 1);
      return;
    }

    // Multi-kill mode (killLimit === 2 from Wolf Cub)
    const tally = new Map();
    for (const wid of aliveWolves) {
      const picks = Array.isArray(nd.wolfMultiVotes[wid]) ? nd.wolfMultiVotes[wid] : [];
      for (const tid of picks) {
        const targetPs = getPState(room, tid);
        if (!targetPs || !targetPs.alive || isWolfRole(targetPs.role)) continue;
        tally.set(tid, (tally.get(tid) || 0) + 1);
      }
    }

    const sorted = Array.from(tally.entries()).sort((a, b) => b[1] - a[1]);
    if (sorted.length === 0) {
      nd.wolfTargetId = null;
      nd.wolfTargetIds = [];
      nd.wolfNoKill = true;
      nd.wolfOutcomeNotice = '⛔ Bầy Sói không chọn mục tiêu nào — đêm nay Sói KHÔNG cắn ai!';
      pushChatMessage(room, 'wolves', { system: true, text: nd.wolfOutcomeNotice });
      advanceAfterNightStep(room, 'WOLVES', idx + 1);
      return;
    }

    if (sorted.length <= killLimit) {
      nd.wolfTargetIds = sorted.map(([tid]) => tid);
      nd.wolfTargetId = nd.wolfTargetIds[0] || null;
      nd.wolfTieBreak = false;
      nd.wolfTieTargets = [];
      advanceAfterNightStep(room, 'WOLVES', idx + 1);
      return;
    }

    const cutoffCount = sorted[killLimit - 1][1];
    const nextCount = sorted[killLimit][1];

    if (cutoffCount > nextCount) {
      nd.wolfTargetIds = sorted.slice(0, killLimit).map(([tid]) => tid);
      nd.wolfTargetId = nd.wolfTargetIds[0] || null;
      nd.wolfTieBreak = false;
      nd.wolfTieTargets = [];
      advanceAfterNightStep(room, 'WOLVES', idx + 1);
      return;
    }

    if (!nd.wolfTieBreak) {
      bumpStep(room);
      room.phase = WW_PHASES.WW_NIGHT_WOLVES_TIEBREAK;
      nd.wolfTieBreak = true;
      nd.wolfTieTargets = sorted.filter(([, c]) => c === cutoffCount).map(([tid]) => tid);
      nd.wolfLockedIds = [];
      ww._stepStartedAt = Date.now();
      pushVoiceCue(
        room,
        'WOLF_TIEBREAK',
        'Bầy Sói đang hòa phiếu ở lượt cắn kép. Các bạn có thêm 30 giây để chốt mục tiêu.',
        { stepKey: 'WOLVES' },
      );
      pushChatMessage(room, 'wolves', {
        system: true,
        text: '⚠️ Bầy Sói đang hòa phiếu ở lượt cắn kép! Có thêm 30 giây để chốt tối đa 2 mục tiêu.',
      });
      scheduleTimeout(room, timers.WOLF_TIEBREAK, () => {
        resolveWolves(room, idx);
      });
      return;
    }

    const strictWinners = sorted.filter(([, c]) => c > cutoffCount).map(([tid]) => tid);
    nd.wolfTargetIds = strictWinners;
    nd.wolfTargetId = strictWinners[0] || null;
    if (strictWinners.length === 0) {
      nd.wolfNoKill = true;
      nd.wolfOutcomeNotice = '⛔ Hết 30 giây phụ mà bầy Sói vẫn hòa phiếu — đêm nay Sói KHÔNG cắn ai!';
      pushChatMessage(room, 'wolves', { system: true, text: nd.wolfOutcomeNotice });
    }
    advanceAfterNightStep(room, 'WOLVES', idx + 1);
  }

  function handleWolfVote(room, playerId, targetId, lock = false, targetIds = null) {
    if (
      !room.ww ||
      (room.phase !== WW_PHASES.WW_NIGHT_WOLVES && room.phase !== WW_PHASES.WW_NIGHT_WOLVES_TIEBREAK)
    ) {
      return { ok: false, error: 'Hiện không phải lượt của bầy Sói.' };
    }
    const ps = getPState(room, playerId);
    if (!ps || !ps.alive || !isBitingWolfRole(ps.role)) {
      return { ok: false, error: 'Chỉ Ma Sói có khả năng cắn và còn sống mới được chọn mục tiêu.' };
    }

    const nd = room.ww.nightData;
    const aliveNonWolves = getAlivePlayers(room).filter((p) => !isWolfRole(room.ww.playerState[p.id].role));
    const killLimit = Math.min(nd.wolfKillLimit || 1, aliveNonWolves.length);

    if (killLimit <= 1) {
      const chosenId = targetId || (Array.isArray(targetIds) && targetIds[0]) || nd.wolfVotes[playerId];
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
      nd.wolfMultiVotes[playerId] = [chosenId];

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

    // Multi-kill voting (killLimit === 2)
    let nextPicks = Array.isArray(nd.wolfMultiVotes[playerId]) ? nd.wolfMultiVotes[playerId].slice() : [];
    if (Array.isArray(targetIds)) {
      const dedup = Array.from(new Set(targetIds.filter(Boolean)));
      if (dedup.length > killLimit) {
        return { ok: false, error: `Chỉ được chọn tối đa ${killLimit} mục tiêu.` };
      }
      for (const tid of dedup) {
        const tPs = getPState(room, tid);
        if (!tPs || !tPs.alive || isWolfRole(tPs.role)) {
          return { ok: false, error: 'Danh sách mục tiêu cắn có người không hợp lệ.' };
        }
      }
      nextPicks = dedup;
    } else if (targetId) {
      const tPs = getPState(room, targetId);
      if (!tPs || !tPs.alive || isWolfRole(tPs.role)) {
        return { ok: false, error: 'Mục tiêu không hợp lệ hoặc thuộc Phe Sói.' };
      }
      if (!lock) {
        const existIdx = nextPicks.indexOf(targetId);
        if (existIdx !== -1) {
          nextPicks.splice(existIdx, 1);
        } else if (nextPicks.length < killLimit) {
          nextPicks.push(targetId);
        } else {
          nextPicks = [...nextPicks.slice(1), targetId];
        }
      } else if (!nextPicks.includes(targetId)) {
        if (nextPicks.length < killLimit) {
          nextPicks.push(targetId);
        } else {
          nextPicks = [...nextPicks.slice(1), targetId];
        }
      }
    }

    if (lock && nextPicks.length < killLimit) {
      return { ok: false, error: `Vui lòng chọn đủ ${killLimit} mục tiêu trước khi chốt.` };
    }

    nd.wolfMultiVotes[playerId] = nextPicks;
    nd.wolfVotes[playerId] = nextPicks[0] || null;

    if (!lock) {
      nd.wolfLockedIds = nd.wolfLockedIds.filter((id) => id !== playerId);
    } else if (!nd.wolfLockedIds.includes(playerId)) {
      nd.wolfLockedIds.push(playerId);
    }

    const fxTarget = targetId || nextPicks[nextPicks.length - 1];
    if (fxTarget) {
      pushFx(
        room,
        'WW_WOLF_VOTE',
        { fromId: playerId, toId: fxTarget, locked: Boolean(lock) },
        { scope: 'WOLVES' },
      );
    }

    const aliveWolves = getEligibleStepActors(room, 'WOLVES');
    const allLocked = aliveWolves.every(
      (wid) => nd.wolfLockedIds.includes(wid) && Array.isArray(nd.wolfMultiVotes[wid]) && nd.wolfMultiVotes[wid].length === killLimit,
    );
    if (allLocked) {
      const sigs = new Set(aliveWolves.map((wid) => nd.wolfMultiVotes[wid].slice().sort().join(',')));
      if (sigs.size === 1) {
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

    // 0A. CUPID (Night 1)
    if (room.phase === WW_PHASES.WW_NIGHT_CUPID) {
      if (ps.role !== 'CUPID') return { ok: false, error: 'Không phải lượt của bạn.' };
      if (nd.cupidDoneIds.includes(playerId)) return { ok: false, error: 'Bạn đã chọn xong đêm nay.' };

      if (!payload.skip) {
        const rawIds = Array.isArray(payload.targetIds) ? payload.targetIds : [];
        const uniqueIds = Array.from(new Set(rawIds.filter(Boolean)));
        if (uniqueIds.length !== 2) {
          return { ok: false, error: 'Vui lòng chọn đúng 2 người chơi khác nhau để ghép đôi.' };
        }
        for (const tid of uniqueIds) {
          const tPs = getPState(room, tid);
          if (!tPs || !tPs.alive) {
            return { ok: false, error: 'Người được ghép đôi không hợp lệ.' };
          }
        }
        room.ww.lovers = uniqueIds;
        const p1 = getPlayer(room, uniqueIds[0]);
        const p2 = getPlayer(room, uniqueIds[1]);
        const cross = isCrossFactionLovers(room);
        pushChatMessage(room, 'lovers', {
          system: true,
          text: cross
            ? `💘 Thần Tình Yêu đã ghép ${p1 ? p1.name : ''} và ${p2 ? p2.name : ''} thành CẶP ĐÔI KHÁC PHE! Hai bạn thuộc Phe thứ 3: thắng nếu sống sót cuối cùng.`
            : `💘 Thần Tình Yêu đã ghép ${p1 ? p1.name : ''} và ${p2 ? p2.name : ''} thành Cặp Đôi! Nếu 1 người chết, người kia sẽ chết theo.`,
        });
        pushFx(
          room,
          'WW_CUPID_LINK',
          { id1: uniqueIds[0], id2: uniqueIds[1], crossFaction: cross },
          { scope: 'LOVERS' },
        );
      }

      nd.cupidDoneIds.push(playerId);
      const actors = getEligibleStepActors(room, 'CUPID');
      if (actors.every((id) => nd.cupidDoneIds.includes(id))) {
        finishNightStepRespectingMask(room, () => advanceAfterNightStep(room, 'CUPID', idx + 1));
      }
      return { ok: true };
    }

    // 0B. DOPPELGANGER (Night 1)
    if (room.phase === WW_PHASES.WW_NIGHT_DOPPELGANGER) {
      if (ps.role !== 'DOPPELGANGER') return { ok: false, error: 'Không phải lượt của bạn.' };
      if (nd.doppelDoneIds.includes(playerId)) return { ok: false, error: 'Bạn đã chọn xong đêm nay.' };

      if (!payload.skip) {
        const target = getPlayer(room, payload.targetId);
        const targetPs = getPState(room, payload.targetId);
        if (!target || !targetPs || !targetPs.alive || target.id === playerId) {
          return { ok: false, error: 'Mục tiêu sao chép không hợp lệ.' };
        }
        ps.doppelTargetId = target.id;
        pushFx(
          room,
          'WW_DOPPEL_MARK',
          { fromId: playerId, toId: target.id },
          { scope: 'PLAYER', playerId },
        );
      }

      nd.doppelDoneIds.push(playerId);
      const actors = getEligibleStepActors(room, 'DOPPELGANGER');
      if (actors.every((id) => nd.doppelDoneIds.includes(id))) {
        finishNightStepRespectingMask(room, () => advanceAfterNightStep(room, 'DOPPELGANGER', idx + 1));
      }
      return { ok: true };
    }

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

    // 1B. SHAMAN WOLF
    if (room.phase === WW_PHASES.WW_NIGHT_SHAMAN_WOLF) {
      if (ps.role !== 'SHAMAN_WOLF') return { ok: false, error: 'Không phải lượt của bạn.' };
      if (nd.shamanDoneIds.includes(playerId)) return { ok: false, error: 'Bạn đã chọn xong đêm nay.' };

      if (!payload.skip) {
        const target = getPlayer(room, payload.targetId);
        const targetPs = getPState(room, payload.targetId);
        if (!target || !targetPs || !targetPs.alive) {
          return { ok: false, error: 'Mục tiêu ếm bùa không hợp lệ.' };
        }
        if (isWolfRole(targetPs.role)) {
          return { ok: false, error: 'Không thể ếm bùa đồng đội Phe Sói.' };
        }
        if (!nd.shamanTargetIds.includes(target.id)) {
          nd.shamanTargetIds.push(target.id);
        }
        pushFx(
          room,
          'WW_SHAMAN_HEX',
          { fromId: playerId, toId: target.id },
          { scope: 'WOLVES' },
        );
      }

      nd.shamanDoneIds.push(playerId);
      const actors = getEligibleStepActors(room, 'SHAMAN_WOLF');
      if (actors.every((id) => nd.shamanDoneIds.includes(id))) {
        finishNightStepRespectingMask(room, () => advanceAfterNightStep(room, 'SHAMAN_WOLF', idx + 1));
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
        const unblocked = getUnblockedWolfVictimIds(room);
        const victimId = payload.targetId ? (unblocked.includes(payload.targetId) ? payload.targetId : null) : unblocked[0] || null;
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
        finishNightStepRespectingMask(room, () => advanceAfterNightStep(room, 'CURSED_WOLF', idx + 1));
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
          finishNightStepRespectingMask(room, () => advanceAfterNightStep(room, 'WOLF_SEER', idx + 1));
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
          finishNightStepRespectingMask(room, () => advanceAfterNightStep(room, 'WOLF_SEER', idx + 1));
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
        type: 'EXACT',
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
          finishNightStepRespectingMask(room, () => advanceAfterNightStep(room, 'WOLF_SEER', idx + 1));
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
          finishNightStepRespectingMask(room, () => advanceAfterNightStep(room, 'SEER', idx + 1));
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
          finishNightStepRespectingMask(room, () => advanceAfterNightStep(room, 'SEER', idx + 1));
        }
        return { ok: true };
      }
      const target = getPlayer(room, payload.targetId);
      const targetPs = getPState(room, payload.targetId);
      if (!target || !targetPs || !targetPs.alive || target.id === playerId) {
        return { ok: false, error: 'Mục tiêu soi không hợp lệ.' };
      }
      const hexed = nd.shamanTargetIds.includes(target.id);
      const seerTeam = hexed ? WW_TEAMS.WOLF : WW_ROLES[targetPs.role].seerResult;
      const result = {
        night: room.ww.nightNumber,
        type: 'SEER',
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
          finishNightStepRespectingMask(room, () => advanceAfterNightStep(room, 'SEER', idx + 1));
        }
      });
      return { ok: true };
    }

    // 4B. DETECTIVE
    if (room.phase === WW_PHASES.WW_NIGHT_DETECTIVE) {
      if (ps.role !== 'DETECTIVE') return { ok: false, error: 'Không phải lượt của bạn.' };
      if (payload.done) {
        if (!nd.detectiveDoneIds.includes(playerId)) {
          nd.detectiveDoneIds.push(playerId);
        }
        const actors = getEligibleStepActors(room, 'DETECTIVE');
        if (actors.every((id) => nd.detectiveDoneIds.includes(id))) {
          finishNightStepRespectingMask(room, () => advanceAfterNightStep(room, 'DETECTIVE', idx + 1));
        }
        return { ok: true };
      }
      if (nd.detectiveResults[playerId]) {
        return { ok: false, error: 'Đêm nay bạn đã điều tra xong rồi.' };
      }
      if (payload.skip) {
        nd.detectiveDoneIds.push(playerId);
        const actors = getEligibleStepActors(room, 'DETECTIVE');
        if (actors.every((id) => nd.detectiveDoneIds.includes(id))) {
          finishNightStepRespectingMask(room, () => advanceAfterNightStep(room, 'DETECTIVE', idx + 1));
        }
        return { ok: true };
      }

      const rawIds = Array.isArray(payload.targetIds) ? payload.targetIds : [];
      const uniqueIds = Array.from(new Set(rawIds.filter(Boolean)));
      if (uniqueIds.length !== 2 || uniqueIds.includes(playerId)) {
        return { ok: false, error: 'Vui lòng chọn đúng 2 người chơi khác (không chọn chính mình).' };
      }
      const p1 = getPlayer(room, uniqueIds[0]);
      const p2 = getPlayer(room, uniqueIds[1]);
      const ps1 = getPState(room, uniqueIds[0]);
      const ps2 = getPState(room, uniqueIds[1]);
      if (!p1 || !p2 || !ps1 || !ps2 || !ps1.alive || !ps2.alive) {
        return { ok: false, error: 'Người được điều tra không hợp lệ.' };
      }

      const sameTeam = getDetectiveTeamKey(ps1.role) === getDetectiveTeamKey(ps2.role);
      const result = {
        night: room.ww.nightNumber,
        type: 'DETECTIVE',
        targetIds: [p1.id, p2.id],
        targetNames: [p1.name, p2.name],
        sameTeam,
        resultLabel: sameTeam ? 'Cùng phe' : 'Khác phe',
      };
      nd.detectiveResults[playerId] = result;
      ps.inspectHistory.unshift(result);
      pushFx(
        room,
        'WW_DETECTIVE_SCAN',
        {
          fromId: playerId,
          id1: p1.id,
          id2: p2.id,
          sameTeam,
        },
        { scope: 'PLAYER', playerId },
      );

      scheduleSubTimeout(room, timers.INSPECT_READ_MS, () => {
        if (room.phase !== WW_PHASES.WW_NIGHT_DETECTIVE || !room.ww || !room.ww.nightData) return;
        if (!room.ww.nightData.detectiveDoneIds.includes(playerId)) {
          room.ww.nightData.detectiveDoneIds.push(playerId);
        }
        const actors = getEligibleStepActors(room, 'DETECTIVE');
        if (actors.every((id) => room.ww.nightData.detectiveDoneIds.includes(id))) {
          finishNightStepRespectingMask(room, () => advanceAfterNightStep(room, 'DETECTIVE', idx + 1));
        }
      });
      return { ok: true };
    }

    // 4C. MEDIUM
    if (room.phase === WW_PHASES.WW_NIGHT_MEDIUM) {
      if (ps.role !== 'MEDIUM') return { ok: false, error: 'Không phải lượt của bạn.' };
      if (payload.done) {
        if (!nd.mediumDoneIds.includes(playerId)) {
          nd.mediumDoneIds.push(playerId);
        }
        const actors = getEligibleStepActors(room, 'MEDIUM');
        if (actors.every((id) => nd.mediumDoneIds.includes(id))) {
          finishNightStepRespectingMask(room, () => advanceAfterNightStep(room, 'MEDIUM', idx + 1));
        }
        return { ok: true };
      }
      if (nd.mediumResults[playerId]) {
        return { ok: false, error: 'Đêm nay bạn đã gọi hồn xong rồi.' };
      }
      if (payload.skip) {
        nd.mediumDoneIds.push(playerId);
        const actors = getEligibleStepActors(room, 'MEDIUM');
        if (actors.every((id) => nd.mediumDoneIds.includes(id))) {
          finishNightStepRespectingMask(room, () => advanceAfterNightStep(room, 'MEDIUM', idx + 1));
        }
        return { ok: true };
      }

      const target = getPlayer(room, payload.targetId);
      const targetPs = getPState(room, payload.targetId);
      if (!target || !targetPs || targetPs.alive) {
        return { ok: false, error: 'Chỉ soi được người chơi đã chết.' };
      }
      const roleDef = WW_ROLES[targetPs.role];
      const result = {
        night: room.ww.nightNumber,
        type: 'MEDIUM',
        targetId: target.id,
        targetName: target.name,
        roleId: roleDef.id,
        roleName: roleDef.name,
        roleIcon: roleDef.icon,
      };
      nd.mediumResults[playerId] = result;
      ps.inspectHistory.unshift(result);
      pushFx(
        room,
        'WW_MEDIUM_SCAN',
        {
          fromId: playerId,
          toId: target.id,
          roleName: roleDef.name,
          roleIcon: roleDef.icon,
        },
        { scope: 'PLAYER', playerId },
      );

      scheduleSubTimeout(room, timers.INSPECT_READ_MS, () => {
        if (room.phase !== WW_PHASES.WW_NIGHT_MEDIUM || !room.ww || !room.ww.nightData) return;
        if (!room.ww.nightData.mediumDoneIds.includes(playerId)) {
          room.ww.nightData.mediumDoneIds.push(playerId);
        }
        const actors = getEligibleStepActors(room, 'MEDIUM');
        if (actors.every((id) => room.ww.nightData.mediumDoneIds.includes(id))) {
          finishNightStepRespectingMask(room, () => advanceAfterNightStep(room, 'MEDIUM', idx + 1));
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
      const visibleVictims = getWitchVisibleVictimIds(room);
      const saveTargetId = payload.saveTargetId || visibleVictims[0] || null;

      if (wantSave) {
        if (!ps.savePotionLeft) {
          return { ok: false, error: 'Bạn đã hết bình Cứu.' };
        }
        if (!saveTargetId || !visibleVictims.includes(saveTargetId)) {
          return { ok: false, error: 'Đêm nay không có nạn nhân cần cứu hợp lệ.' };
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
        if (!nd.witchSavedIds.includes(saveTargetId)) {
          nd.witchSavedIds.push(saveTargetId);
        }
        pushFx(
          room,
          'WW_WITCH_SAVE',
          { fromId: playerId, toId: saveTargetId },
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

      nd.witchActions[playerId] = { save: wantSave, saveTargetId: wantSave ? saveTargetId : null, poisonTargetId };
      nd.witchDoneIds.push(playerId);

      const actors = getEligibleStepActors(room, 'WITCH');
      if (actors.every((id) => nd.witchDoneIds.includes(id))) {
        finishNightStepRespectingMask(room, () => advanceAfterNightStep(room, 'WITCH', idx + 1));
      }
      return { ok: true };
    }

    // 5B. SERIAL KILLER
    if (room.phase === WW_PHASES.WW_NIGHT_SERIAL_KILLER) {
      if (ps.role !== 'SERIAL_KILLER') return { ok: false, error: 'Không phải lượt của bạn.' };
      if (nd.skDoneIds.includes(playerId)) return { ok: false, error: 'Bạn đã chọn xong đêm nay.' };

      if (!payload.skip) {
        const target = getPlayer(room, payload.targetId);
        const targetPs = getPState(room, payload.targetId);
        if (!target || !targetPs || !targetPs.alive || target.id === playerId) {
          return { ok: false, error: 'Mục tiêu hạ sát không hợp lệ.' };
        }
        if (!nd.skTargetIds.includes(target.id)) {
          nd.skTargetIds.push(target.id);
        }
        pushFx(
          room,
          'WW_SK_STAB',
          { fromId: playerId, toId: target.id },
          { scope: 'PLAYER', playerId },
        );
      }

      nd.skDoneIds.push(playerId);
      const actors = getEligibleStepActors(room, 'SERIAL_KILLER');
      if (actors.every((id) => nd.skDoneIds.includes(id))) {
        finishNightStepRespectingMask(room, () => advanceAfterNightStep(room, 'SERIAL_KILLER', idx + 1));
      }
      return { ok: true };
    }

    // 5C. ARSONIST
    if (room.phase === WW_PHASES.WW_NIGHT_ARSONIST) {
      if (ps.role !== 'ARSONIST') return { ok: false, error: 'Không phải lượt của bạn.' };
      if (nd.arsonDoneIds.includes(playerId)) return { ok: false, error: 'Bạn đã chọn xong đêm nay.' };

      const action = payload.action || (payload.skip ? 'SKIP' : payload.targetId ? 'DOUSE' : 'SKIP');
      if (action === 'IGNITE') {
        const aliveDoused = (ps.dousedIds || []).filter((id) => {
          const tPs = getPState(room, id);
          return tPs && tPs.alive;
        });
        if (aliveDoused.length === 0) {
          return { ok: false, error: 'Chưa có ai còn sống đang dính xăng để châm lửa.' };
        }
        if (!nd.arsonIgniteBy.includes(playerId)) {
          nd.arsonIgniteBy.push(playerId);
        }
        pushFx(
          room,
          'WW_ARSON_IGNITE',
          { fromId: playerId, targetIds: aliveDoused },
          { scope: 'PLAYER', playerId },
        );
      } else if (action === 'DOUSE') {
        const target = getPlayer(room, payload.targetId);
        const targetPs = getPState(room, payload.targetId);
        if (!target || !targetPs || !targetPs.alive || target.id === playerId) {
          return { ok: false, error: 'Mục tiêu tưới xăng không hợp lệ.' };
        }
        if (!ps.dousedIds.includes(target.id)) {
          ps.dousedIds.push(target.id);
        }
        pushFx(
          room,
          'WW_ARSON_DOUSE',
          { fromId: playerId, toId: target.id },
          { scope: 'PLAYER', playerId },
        );
      }

      nd.arsonDoneIds.push(playerId);
      const actors = getEligibleStepActors(room, 'ARSONIST');
      if (actors.every((id) => nd.arsonDoneIds.includes(id))) {
        finishNightStepRespectingMask(room, () => advanceAfterNightStep(room, 'ARSONIST', idx + 1));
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

    // Collect ignited targets early so conversions don't mask arson deaths
    const ignitedSet = new Set();
    for (const arsonId of nd.arsonIgniteBy || []) {
      const aPs = getPState(room, arsonId);
      if (!aPs || !aPs.alive) continue;
      for (const tid of aPs.dousedIds || []) {
        const tPs = getPState(room, tid);
        if (tPs && tPs.alive) {
          ignitedSet.add(tid);
        }
      }
      aPs.dousedIds = [];
    }

    // 1. Cursed Wolf conversion (unless poisoned or ignited)
    if (nd.cursedTargetId && !nd.poisonedIds.includes(nd.cursedTargetId) && !ignitedSet.has(nd.cursedTargetId)) {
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
    for (const tid of nd.wolfTargetIds || []) {
      if (nd.guardTargetIds.includes(tid)) continue;
      if (nd.cursedTargetId && nd.cursedTargetId === tid) continue;
      if (nd.witchSavedIds.includes(tid)) continue;

      const tPlayer = getPlayer(room, tid);
      const tPs = getPState(room, tid);
      if (!tPlayer || !tPs || !tPs.alive) continue;

      if (tPs.role === 'CURSED_VILLAGER') {
        if (!nd.poisonedIds.includes(tid) && !ignitedSet.has(tid)) {
          tPs.role = 'WEREWOLF';
          tPs.wasConverted = true;
          pushChatMessage(room, 'wolves', {
            system: true,
            text: `🌗 ${tPlayer.name} (Bán Sói) bị cắn trúng và đã biến thành Ma Sói gia nhập bầy!`,
          });
        }
        continue;
      }

      if (tPs.role === 'ELDER' && tPs.elderArmor) {
        tPs.elderArmor = false;
        continue;
      }

      deadSet.add(tid);
    }

    for (const pid of nd.poisonedIds) {
      deadSet.add(pid);
    }

    for (const tid of nd.skTargetIds || []) {
      if (!nd.guardTargetIds.includes(tid)) {
        deadSet.add(tid);
      }
    }

    for (const tid of ignitedSet) {
      deadSet.add(tid);
    }

    const { allDeadIds, newlyDeadHunters } = killPlayersAndCascade(room, Array.from(deadSet));

    // 3. Apply mute if target survived dawn
    if (nd.muteTargetId) {
      const mutePs = getPState(room, nd.muteTargetId);
      if (mutePs && mutePs.alive) {
        ww.mutedPlayerId = nd.muteTargetId;
      }
    }

    ww.dayNumber += 1;
    let dawnSpeech = `Trời sáng rồi! Tất cả mọi người hãy mở mắt và thức dậy. `;
    if (allDeadIds.length === 0) {
      addLog(room, `☀️ Ngày thứ ${ww.dayNumber}: Đêm qua bình yên, không có ai chết!`, 'system');
      dawnSpeech += `Ngày thứ ${ww.dayNumber}: đêm qua bình yên, không có ai tử nạn.`;
    } else {
      const desc = allDeadIds
        .map((pid) => {
          const p = getPlayer(room, pid);
          const ps = getPState(room, pid);
          const roleText = room.wwConfig.revealRoleOnDeath ? ` (${WW_ROLES[ps.role].name})` : '';
          return `${p.name}${roleText}`;
        })
        .join(', ');
      const spokenDesc = allDeadIds
        .map((pid) => {
          const p = getPlayer(room, pid);
          const ps = getPState(room, pid);
          const roleText = room.wwConfig.revealRoleOnDeath ? `, vai trò ${WW_ROLES[ps.role].name}` : '';
          return `${p.name}${roleText}`;
        })
        .join(', ');
      addLog(room, `☀️ Ngày thứ ${ww.dayNumber}: Đêm qua có người tử nạn — 💀 ${desc}.`, 'danger');
      dawnSpeech += `Ngày thứ ${ww.dayNumber}: đêm qua có người tử nạn là ${spokenDesc}.`;
    }

    if (ww.mutedPlayerId) {
      const mp = getPlayer(room, ww.mutedPlayerId);
      if (mp) {
        addLog(room, `🤐 ${mp.name} bị Phù thủy câm khóa miệng suốt ngày hôm nay!`, 'warn');
        dawnSpeech += ` ${mp.name} bị Phù thủy câm khóa miệng suốt ngày hôm nay.`;
      }
    }

    pushVoiceCue(room, 'DAWN', dawnSpeech, { dayNumber: ww.dayNumber, deadIds: allDeadIds.slice() });

    pushFx(
      room,
      'WW_DAWN_SUMMARY',
      { dayNumber: ww.dayNumber, deadIds: allDeadIds, mutedId: ww.mutedPlayerId },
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
      pushVoiceCue(
        room,
        'HUNTER_SHOT',
        `Thợ săn ${hunter ? hunter.name : ''} đã ngã xuống và đang chọn một người để nổ súng kéo theo.`,
      );

      scheduleTimeout(room, timers.HUNTER_SHOT, () => {
        ww.activeHunterId = null;
        addLog(room, `🎯 ${hunter ? hunter.name : 'Thợ săn'} hết giờ và không nổ súng.`, 'info');
        pushVoiceCue(room, 'HUNTER_RESULT', `Thợ săn ${hunter ? hunter.name : ''} hết giờ và không nổ súng.`);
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
      pushVoiceCue(room, 'HUNTER_RESULT', `Thợ săn ${hunter ? hunter.name : ''} quyết định không bắn ai.`);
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
    const { newlyDeadHunters } = killPlayersAndCascade(room, [targetId]);
    const roleText = room.wwConfig.revealRoleOnDeath ? ` (${WW_ROLES[targetPs.role].name})` : '';
    const spokenRoleText = room.wwConfig.revealRoleOnDeath ? `, vai trò ${WW_ROLES[targetPs.role].name}` : '';
    addLog(room, `🎯 Thợ săn ${hunter ? hunter.name : ''} nổ súng kéo theo 💀 ${target.name}${roleText}!`, 'danger');
    pushVoiceCue(
      room,
      'HUNTER_RESULT',
      `Thợ săn ${hunter ? hunter.name : ''} đã nổ súng kéo theo ${target.name}${spokenRoleText}.`,
    );
    pushFx(room, 'WW_HUNTER_SHOOT', { fromId: playerId, toId: targetId }, { scope: 'ALL' });

    for (const hid of newlyDeadHunters) {
      if (!ww.hunterQueue.includes(hid)) {
        ww.hunterQueue.push(hid);
      }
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
    pushVoiceCue(
      room,
      'DAY_VOTE_START',
      'Hết giờ thảo luận. Mời mọi người cầm điện thoại lên bỏ phiếu treo cổ.',
    );
    scheduleTimeout(room, timers.DAY_VOTE, () => {
      resolveDayVote(room);
    });
  }

  function handleHostStartVote(room, playerId) {
    if (!room.ww || room.phase !== WW_PHASES.WW_DAY_DISCUSSION) {
      return { ok: false, error: 'Hiện không ở phiên thảo luận ban ngày.' };
    }
    if (!isInPerson(room)) {
      return { ok: false, error: 'Chỉ chế độ Trực tiếp mới hỗ trợ chủ phòng chuyển nhanh sang bỏ phiếu.' };
    }
    if (room.hostId !== playerId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có thể chuyển sang bỏ phiếu ngay.' };
    }
    addLog(room, '🎙️ Chủ phòng chuyển cả làng sang pha bỏ phiếu treo cổ!', 'system');
    enterDayVote(room);
    return { ok: true };
  }

  function checkDayVoteMajorityAndResolve(room) {
    const dd = room.ww.dayData;
    const alive = getAlivePlayers(room);
    const allLocked = alive.every((p) => dd.dayVoteLockedIds.includes(p.id));
    const totalAliveWeight = alive.reduce((sum, p) => sum + getDayVoteWeight(room, p.id), 0);
    const majorityNeeded = Math.floor(totalAliveWeight / 2) + 1;
    const lockedCounts = new Map();
    let hasLockedMajority = false;
    for (const id of dd.dayVoteLockedIds) {
      const v = dd.dayVotes[id];
      if (!v) continue;
      const w = getDayVoteWeight(room, id);
      const nextCount = (lockedCounts.get(v) || 0) + w;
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

  function handleMayorReveal(room, playerId) {
    if (!room.ww || (room.phase !== WW_PHASES.WW_DAY_DISCUSSION && room.phase !== WW_PHASES.WW_DAY_VOTE)) {
      return { ok: false, error: 'Chỉ công khai Trưởng Làng vào ban ngày.' };
    }
    const player = getPlayer(room, playerId);
    const ps = getPState(room, playerId);
    if (!player || !ps || !ps.alive || ps.role !== 'MAYOR') {
      return { ok: false, error: 'Bạn không phải Trưởng Làng còn sống.' };
    }
    if (ps.mayorRevealed) {
      return { ok: false, error: 'Bạn đã công khai Trưởng Làng rồi.' };
    }

    ps.mayorRevealed = true;
    ps.revealedRole = true;
    addLog(room, `👑 ${player.name} đã công khai là Trưởng Làng! Phiếu treo cổ của ${player.name} từ nay tính x2.`, 'warn');
    pushVoiceCue(room, 'MAYOR_REVEAL', `${player.name} đã công khai là Trưởng Làng. Phiếu của bạn ấy từ nay tính gấp đôi.`);
    pushFx(room, 'WW_MAYOR_REVEAL', { playerId }, { scope: 'ALL' });

    if (room.phase === WW_PHASES.WW_DAY_VOTE) {
      checkDayVoteMajorityAndResolve(room);
    }
    return { ok: true };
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
      checkDayVoteMajorityAndResolve(room);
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
      const w = getDayVoteWeight(room, p.id);
      counts.set(v, (counts.get(v) || 0) + w);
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
      pushVoiceCue(room, 'DAY_LYNCH', 'Phiếu bầu hòa hoặc đa số bỏ qua. Hôm nay không có ai bị treo cổ.');
      startNight(room);
      return;
    }

    const victimId = leaders[0];
    const victim = getPlayer(room, victimId);
    const victimPs = getPState(room, victimId);

    if (victimPs.role === 'FOOL') {
      markDead(room, victimId);
      const roleText = room.wwConfig.revealRoleOnDeath ? ` (${WW_ROLES[victimPs.role].name})` : '';
      const spokenRoleText = room.wwConfig.revealRoleOnDeath ? `, vai trò ${WW_ROLES[victimPs.role].name}` : '';
      addLog(room, `🪢 Dân làng đã treo cổ 💀 ${victim.name}${roleText}!`, 'danger');
      pushVoiceCue(room, 'DAY_LYNCH', `Dân làng đã treo cổ ${victim.name}${spokenRoleText}.`);
      pushFx(room, 'WW_LYNCH', { victimId, isFool: true }, { scope: 'ALL' });
      finishGame(
        room,
        WW_TEAMS.FOOL,
        [victim.id],
        `🤡 Thằng Ngố (${victim.name}) đã bị treo cổ và giành chiến thắng tuyệt đối!`,
      );
      return;
    }

    const { newlyDeadHunters } = killPlayersAndCascade(room, [victimId]);
    const roleText = room.wwConfig.revealRoleOnDeath ? ` (${WW_ROLES[victimPs.role].name})` : '';
    const spokenRoleText = room.wwConfig.revealRoleOnDeath ? `, vai trò ${WW_ROLES[victimPs.role].name}` : '';
    addLog(room, `🪢 Dân làng đã treo cổ 💀 ${victim.name}${roleText}!`, 'danger');
    pushVoiceCue(room, 'DAY_LYNCH', `Dân làng đã treo cổ ${victim.name}${spokenRoleText}.`);
    pushFx(
      room,
      'WW_LYNCH',
      { victimId, isFool: false },
      { scope: 'ALL' },
    );

    if (victimPs.role === 'WOLF_CUB') {
      ww.wolfDoubleKillNextNight = true;
      pushChatMessage(room, 'wolves', {
        system: true,
        text: `🐾 Sói Con (${victim.name}) đã bị treo cổ! Đêm tới Bầy Sói được chọn cắn 2 người!`,
      });
    }

    if (newlyDeadHunters.length > 0) {
      ww.hunterQueue.push(...newlyDeadHunters);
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

    if (channel === 'lovers') {
      if (!isLoverPlayer(room, playerId)) return { ok: false, error: 'Chỉ Cặp Đôi mới được dùng kênh này.' };
      if (!ps.alive && room.phase !== WW_PHASES.GAME_OVER) {
        return { ok: false, error: 'Bạn đã chết nên không thể nhắn vào Chat Đôi.' };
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
    const clampedCount = Math.max(WW_LIMITS.MIN, Math.min(WW_LIMITS.MAX, room.players.length || WW_LIMITS.MIN));
    const guide = WW_RECOMMENDATION_GUIDES[clampedCount] || WW_RECOMMENDATION_GUIDES[WW_LIMITS.MIN];
    return {
      playMode: cfg.playMode === WW_PLAY_MODES.IN_PERSON ? WW_PLAY_MODES.IN_PERSON : WW_PLAY_MODES.ONLINE,
      mode: cfg.mode,
      presetPack: cfg.presetPack || 'classic',
      presetPacks: Object.values(WW_PRESET_PACKS).map((p) => ({
        id: p.id,
        name: p.name,
        desc: p.desc,
      })),
      recommendationGuide: {
        playerCount: clampedCount,
        ratio: guide.ratio,
        summary: guide.summary,
        spotlightRoles: guide.spotlightRoles.slice(),
      },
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
      cupidSection: null,
      doppelSection: null,
      guardSection: null,
      shamanSection: null,
      wolfSection: null,
      cursedSection: null,
      wolfSeerSection: null,
      seerSection: null,
      detectiveSection: null,
      mediumSection: null,
      witchSection: null,
      skSection: null,
      arsonSection: null,
      muteSection: null,
    };

    if (ps.role === 'CUPID' && ps.alive && room.phase === WW_PHASES.WW_NIGHT_CUPID) {
      view.cupidSection = {
        done: nd.cupidDoneIds.includes(viewerPlayerId),
      };
    }

    if (ps.role === 'DOPPELGANGER' && ps.alive && room.phase === WW_PHASES.WW_NIGHT_DOPPELGANGER) {
      view.doppelSection = {
        done: nd.doppelDoneIds.includes(viewerPlayerId),
        doppelTargetId: ps.doppelTargetId,
      };
    }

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
            canBite: isBitingWolfRole(tPs.role),
            isSelf: p.id === viewerPlayerId,
          };
        });

      const votesByTarget = {};
      const aliveBiters = getEligibleStepActors(room, 'WOLVES');
      for (const wid of aliveBiters) {
        const wPlayer = getPlayer(room, wid);
        const picks =
          nd.wolfKillLimit > 1
            ? Array.isArray(nd.wolfMultiVotes[wid])
              ? nd.wolfMultiVotes[wid]
              : []
            : nd.wolfVotes[wid]
              ? [nd.wolfVotes[wid]]
              : [];
        for (const tid of picks) {
          if (!votesByTarget[tid]) votesByTarget[tid] = [];
          votesByTarget[tid].push(wPlayer ? wPlayer.name : 'Sói');
        }
      }

      const aliveNonWolves = getAlivePlayers(room).filter((p) => !isWolfRole(ww.playerState[p.id].role));
      const effectiveKillLimit = Math.min(nd.wolfKillLimit || 1, aliveNonWolves.length);

      view.wolfSection = {
        canBite: isBitingWolfRole(ps.role),
        killLimit: effectiveKillLimit,
        teammates,
        votes: { ...nd.wolfVotes },
        votesByTarget,
        myVote: nd.wolfVotes[viewerPlayerId] || null,
        myMultiVotes: Array.isArray(nd.wolfMultiVotes[viewerPlayerId])
          ? nd.wolfMultiVotes[viewerPlayerId].slice()
          : [],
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
        done: nd.guardDoneIds.includes(viewerPlayerId),
        lastProtectedId: ps.lastProtectedId,
        guardSelfProtect: Boolean(room.wwConfig.guardSelfProtect),
      };
    }

    if (ps.role === 'SHAMAN_WOLF' && ps.alive && room.phase === WW_PHASES.WW_NIGHT_SHAMAN_WOLF) {
      view.shamanSection = {
        done: nd.shamanDoneIds.includes(viewerPlayerId),
      };
    }

    if (ps.role === 'CURSED_WOLF' && ps.alive && room.phase === WW_PHASES.WW_NIGHT_CURSED_WOLF) {
      const victimIds = getUnblockedWolfVictimIds(room);
      view.cursedSection = {
        done: nd.cursedDoneIds.includes(viewerPlayerId),
        cursedUsed: ps.cursedUsed,
        victimId: victimIds[0] || null,
        victimIds,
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

    if (ps.role === 'DETECTIVE' && ps.alive && room.phase === WW_PHASES.WW_NIGHT_DETECTIVE) {
      view.detectiveSection = {
        done: nd.detectiveDoneIds.includes(viewerPlayerId),
        result: nd.detectiveResults[viewerPlayerId] || null,
      };
    }

    if (ps.role === 'MEDIUM' && ps.alive && room.phase === WW_PHASES.WW_NIGHT_MEDIUM) {
      view.mediumSection = {
        done: nd.mediumDoneIds.includes(viewerPlayerId),
        result: nd.mediumResults[viewerPlayerId] || null,
      };
    }

    if (
      ps.role === 'WITCH' &&
      ps.alive &&
      room.phase === WW_PHASES.WW_NIGHT_WITCH &&
      nd.cursedTargetId !== viewerPlayerId
    ) {
      const victimIds = getWitchVisibleVictimIds(room);
      view.witchSection = {
        done: nd.witchDoneIds.includes(viewerPlayerId),
        savePotionLeft: ps.savePotionLeft,
        poisonPotionLeft: ps.poisonPotionLeft,
        victimId: victimIds[0] || null,
        victimIds,
      };
    }

    if (ps.role === 'SERIAL_KILLER' && ps.alive && room.phase === WW_PHASES.WW_NIGHT_SERIAL_KILLER) {
      view.skSection = {
        done: nd.skDoneIds.includes(viewerPlayerId),
      };
    }

    if (ps.role === 'ARSONIST' && ps.alive && room.phase === WW_PHASES.WW_NIGHT_ARSONIST) {
      const aliveDousedIds = (ps.dousedIds || []).filter((id) => {
        const tPs = getPState(room, id);
        return tPs && tPs.alive;
      });
      view.arsonSection = {
        done: nd.arsonDoneIds.includes(viewerPlayerId),
        dousedIds: aliveDousedIds,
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

  function sanitizeStateForPlayer(room, viewerPlayerId) {
    const ww = room.ww;
    const viewerPs = getPState(room, viewerPlayerId);
    const viewerIsWolf = viewerPs ? isWolfRole(viewerPs.role) : false;
    const viewerIsLover = isLoverPlayer(room, viewerPlayerId);
    const viewerAlive = viewerPs ? viewerPs.alive : true;
    const isGameOver = room.phase === WW_PHASES.GAME_OVER;

    const alivePlayers = getAlivePlayers(room);
    const aliveCount = alivePlayers.length;
    const totalAliveVoteWeight = alivePlayers.reduce((sum, p) => sum + getDayVoteWeight(room, p.id), 0);
    const stopVotes = ww.dayData ? ww.dayData.stopVotes.slice() : [];
    const dayVotes = ww.dayData ? { ...ww.dayData.dayVotes } : {};
    const dayVoteLockedIds = ww.dayData && ww.dayData.dayVoteLockedIds ? ww.dayData.dayVoteLockedIds.slice() : [];

    const voteCounts = {};
    for (const [voterId, targetId] of Object.entries(dayVotes)) {
      const w = getDayVoteWeight(room, voterId);
      voteCounts[targetId] = (voteCounts[targetId] || 0) + w;
    }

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
              canBite: isBitingWolfRole(tPs.role),
              isSelf: p.id === viewerPlayerId,
            };
          })
      : [];

    let loverPartner = null;
    if (viewerIsLover && Array.isArray(ww.lovers)) {
      const partnerId = ww.lovers.find((id) => id !== viewerPlayerId);
      const partnerPlayer = partnerId ? getPlayer(room, partnerId) : null;
      const partnerPs = partnerId ? getPState(room, partnerId) : null;
      if (partnerPlayer && partnerPs) {
        loverPartner = {
          id: partnerPlayer.id,
          name: partnerPlayer.name,
          alive: partnerPs.alive,
          crossFaction: isCrossFactionLovers(room),
        };
      }
    }

    const viewerDousedSet = new Set(viewerPs && Array.isArray(viewerPs.dousedIds) ? viewerPs.dousedIds : []);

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
            elderArmor: Boolean(viewerPs.elderArmor),
            mayorRevealed: Boolean(viewerPs.mayorRevealed),
            doppelTargetId: viewerPs.doppelTargetId,
            doppelCopiedFromId: viewerPs.doppelCopiedFromId,
            dousedIds: (viewerPs.dousedIds || []).slice(),
            loverPartner,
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
          Boolean(ps.mayorRevealed) ||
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
          isRevealedMayor: ps.role === 'MAYOR' && Boolean(ps.mayorRevealed),
          voteWeight: getDayVoteWeight(room, p.id),
          isLoverPartner: Boolean(loverPartner && loverPartner.id === p.id),
          isDoused: viewerDousedSet.has(p.id),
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
        totalAliveVoteWeight,
        dayVoteMajorityNeeded: Math.floor(totalAliveVoteWeight / 2) + 1,
        skipVotesCount: voteCounts.SKIP || 0,
        voteCounts,
      },
      chat: {
        village: ww.chat.village.slice(),
        wolves: viewerIsWolf || isGameOver ? ww.chat.wolves.slice() : null,
        lovers: viewerIsLover || isGameOver ? ww.chat.lovers.slice() : null,
        dead: !viewerAlive || isGameOver ? ww.chat.dead.slice() : null,
        permissions: {
          village: canChatInChannel(room, viewerPlayerId, 'village'),
          wolves: canChatInChannel(room, viewerPlayerId, 'wolves'),
          lovers: canChatInChannel(room, viewerPlayerId, 'lovers'),
          dead: canChatInChannel(room, viewerPlayerId, 'dead'),
        },
      },
      logs: ww.logs.slice(0, 40),
      fxEvents: sanitizeFxEventsForPlayer(room, viewerPlayerId, viewerIsWolf, viewerIsLover, isGameOver),
      inPersonMode: isInPerson(room),
      voiceCues: isInPerson(room) ? ww.voiceCues.slice() : [],
      latestVoiceCue: isInPerson(room) && ww.voiceCues.length > 0 ? ww.voiceCues[ww.voiceCues.length - 1] : null,
      nightSleepGap: ww.nightData && ww.nightData.sleepGap ? { ...ww.nightData.sleepGap } : null,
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
    handleHostStartVote,
    handleDayVote,
    handleMayorReveal,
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
