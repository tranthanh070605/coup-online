'use strict';

const {
  SH_LIMITS,
  SH_PARTIES,
  SH_ROLES,
  SH_POWERS,
  SH_PHASES,
  SH_ELECTION_TIMER_OPTIONS,
  SH_DEFAULT_TIMERS_MS,
  SH_REACTIONS,
  SH_REACTION_COOLDOWN_MS,
  getRoleDistribution,
  hitlerKnowsFascists,
  getBoardKey,
  getFascistTrack,
  getAllBoardPreviews,
  createPolicyDeck,
  createDefaultSHConfig,
  validateSHConfig,
} = require('./rules');
const {
  FIRST_PLAYER_TIMERS_MS,
  createChallengeState,
  submitPick,
  resolveChallenge,
  sanitizeChallengeForPlayer,
} = require('../firstPlayerChallenge');
const {
  initFxState,
  pushFxEvent,
  clearFxEvents,
  snapshotFxEvents,
} = require('../fxQueue');

function shuffle(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function createSecretHitlerEngine(onStateChange = () => {}, timersOverride = {}) {
  const timers = {
    ROLE_REVEAL: timersOverride.ROLE_REVEAL ?? SH_DEFAULT_TIMERS_MS.ROLE_REVEAL,
    FIRST_PLAYER_PICK: timersOverride.FIRST_PLAYER_PICK ?? SH_DEFAULT_TIMERS_MS.FIRST_PLAYER_PICK ?? FIRST_PLAYER_TIMERS_MS.PICK,
    FIRST_PLAYER_RESULT: timersOverride.FIRST_PLAYER_RESULT ?? SH_DEFAULT_TIMERS_MS.FIRST_PLAYER_RESULT ?? FIRST_PLAYER_TIMERS_MS.RESULT,
    NOMINATE: timersOverride.NOMINATE,
    VOTE: timersOverride.VOTE,
    VOTE_RESULT: timersOverride.VOTE_RESULT ?? SH_DEFAULT_TIMERS_MS.VOTE_RESULT,
    LEG_PRESIDENT: timersOverride.LEG_PRESIDENT ?? SH_DEFAULT_TIMERS_MS.LEG_PRESIDENT,
    LEG_CHANCELLOR: timersOverride.LEG_CHANCELLOR ?? SH_DEFAULT_TIMERS_MS.LEG_CHANCELLOR,
    LEG_VETO_CONFIRM: timersOverride.LEG_VETO_CONFIRM ?? SH_DEFAULT_TIMERS_MS.LEG_VETO_CONFIRM,
    EXEC_ACTION: timersOverride.EXEC_ACTION ?? SH_DEFAULT_TIMERS_MS.EXEC_ACTION,
    EXEC_RESULT: timersOverride.EXEC_RESULT ?? SH_DEFAULT_TIMERS_MS.EXEC_RESULT,
  };

  function getElectionDurationMs(room, kind) {
    if (timers[kind] !== undefined) return timers[kind];
    const sec = room.shConfig && room.shConfig.electionTimerSec ? room.shConfig.electionTimerSec : 60;
    return sec * 1000;
  }

  function getPlayer(room, playerId) {
    return room.players.find((p) => p.id === playerId) || null;
  }

  function getPlayerIndex(room, playerId) {
    return room.players.findIndex((p) => p.id === playerId);
  }

  function getAlivePlayers(room) {
    return room.players.filter((p) => p.alive);
  }

  function getCurrentPresident(room) {
    if (!room.sh) return null;
    return room.players[room.sh.presidentIndex] || null;
  }

  function pushFx(room, type, payload = {}) {
    pushFxEvent(room, type, payload, {
      maxSize: 20,
      seqKey: '_shFxSeq',
      listKey: '_shFxEvents',
    });
  }

  function isLegislativeSilent(room, playerId) {
    const sh = room.sh;
    if (!sh) return false;
    const inLegislative =
      room.phase === SH_PHASES.SH_LEG_PRESIDENT ||
      room.phase === SH_PHASES.SH_LEG_CHANCELLOR ||
      room.phase === SH_PHASES.SH_LEG_VETO_CONFIRM;
    if (!inLegislative) return false;
    const pres = getCurrentPresident(room);
    return Boolean((pres && pres.id === playerId) || sh.nominatedChancellorId === playerId);
  }

  function addLog(room, text, type = 'info') {
    if (!room.sh) return;
    room.sh.logs.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ts: Date.now(),
      text,
      type,
    });
    if (room.sh.logs.length > 100) {
      room.sh.logs.length = 100;
    }
  }

  function pushChatMessage(room, channel, { senderId = null, senderName = 'Hệ thống', text, system = false }) {
    if (!room.sh || !room.sh.chat[channel]) return;
    room.sh.chat[channel].push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ts: Date.now(),
      senderId,
      senderName,
      text,
      system,
    });
    if (room.sh.chat[channel].length > 120) {
      room.sh.chat[channel].shift();
    }
  }

  function clearTimer(room) {
    if (!room.sh) return;
    if (room.sh._timerHandle) {
      clearTimeout(room.sh._timerHandle);
      room.sh._timerHandle = null;
    }
    room.sh.timerEndsAt = null;
  }

  function destroyRoom(room) {
    clearTimer(room);
  }

  function bumpStep(room) {
    clearTimer(room);
    if (!room.sh) return 0;
    room.sh._stepSeq += 1;
    return room.sh._stepSeq;
  }

  function schedulePhaseTimer(room, durationMs, handler) {
    const sh = room.sh;
    if (!sh) return;
    const seq = sh._stepSeq;
    sh.timerEndsAt = Date.now() + durationMs;
    sh._timerHandle = setTimeout(() => {
      if (!room.sh || room.sh._stepSeq !== seq) return;
      sh._timerHandle = null;
      sh.timerEndsAt = null;
      handler();
      onStateChange(room);
    }, durationMs);
  }

  function ensureDrawPile(room, minCards = 3) {
    const sh = room.sh;
    if (!sh) return;
    if (sh.drawPile.length < minCards && sh.discardPile.length > 0) {
      sh.drawPile = shuffle(sh.drawPile.concat(sh.discardPile));
      sh.discardPile = [];
      addLog(
        room,
        `🔄 Chồng bài Chính sách còn ít hơn ${minCards} lá — đã xáo trộn lại cùng chồng bài bỏ (${sh.drawPile.length} lá).`,
        'info',
      );
    }
  }

  function getEligibleChancellorIds(room) {
    const sh = room.sh;
    if (!sh) return [];
    const pres = getCurrentPresident(room);
    const presId = pres ? pres.id : null;
    const alive = getAlivePlayers(room);
    const excludeLastPresident = alive.length > 5;

    const eligible = alive
      .filter((p) => {
        if (p.id === presId) return false;
        if (sh.lastChancellorId && p.id === sh.lastChancellorId) return false;
        if (excludeLastPresident && sh.lastPresidentId && p.id === sh.lastPresidentId) return false;
        return true;
      })
      .map((p) => p.id);

    if (eligible.length > 0) return eligible;
    return alive.filter((p) => p.id !== presId).map((p) => p.id);
  }

  function buildLobbyConfigView(room) {
    if (!room.shConfig) {
      room.shConfig = createDefaultSHConfig();
    }
    const count = room.players.length;
    const clamped = Math.max(SH_LIMITS.MIN, Math.min(SH_LIMITS.MAX, count || SH_LIMITS.MIN));
    const validation = validateSHConfig(count);
    return {
      electionTimerSec: room.shConfig.electionTimerSec,
      timerOptions: SH_ELECTION_TIMER_OPTIONS,
      validation,
      distribution: getRoleDistribution(clamped),
      boardKey: getBoardKey(clamped),
      fascistTrack: getFascistTrack(clamped),
      hitlerKnowsFascists: hitlerKnowsFascists(clamped),
      boardPreviews: getAllBoardPreviews(),
    };
  }

  function updateConfig(room, requesterId, patch = {}) {
    if (room.phase !== SH_PHASES.LOBBY) {
      return { ok: false, error: 'Chỉ đổi cấu hình được ở sảnh chờ.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có quyền đổi cấu hình.' };
    }
    if (!room.shConfig) {
      room.shConfig = createDefaultSHConfig();
    }
    if (patch.electionTimerSec !== undefined) {
      const sec = Number(patch.electionTimerSec);
      if (!SH_ELECTION_TIMER_OPTIONS.includes(sec)) {
        return { ok: false, error: 'Thời gian bầu cử không hợp lệ.' };
      }
      room.shConfig.electionTimerSec = sec;
    }
    return { ok: true };
  }

  function finishGame(room, winnerParty, reason) {
    const sh = room.sh;
    if (!sh) return;
    bumpStep(room);
    room.phase = SH_PHASES.GAME_OVER;
    sh.winner = winnerParty;
    sh.winReason = reason;
    sh.firstPlayerChallenge = null;
    sh.legislative = null;
    sh.pendingPower = null;
    addLog(room, `🏆 KẾT THÚC: ${reason}`, winnerParty === SH_PARTIES.LIBERAL ? 'liberal' : 'fascist');
    pushChatMessage(room, 'table', { text: `🏆 Ván đấu kết thúc! ${reason}`, system: true });
  }

  function advancePresidency(room) {
    const sh = room.sh;
    if (!sh) return;
    const total = room.players.length;
    const baseIdx =
      sh.specialReturnFromIndex !== null && sh.specialReturnFromIndex !== undefined
        ? sh.specialReturnFromIndex
        : sh.presidentIndex;
    sh.specialReturnFromIndex = null;

    for (let offset = 1; offset <= total; offset += 1) {
      const idx = (baseIdx + offset) % total;
      if (room.players[idx] && room.players[idx].alive) {
        sh.presidentIndex = idx;
        break;
      }
    }
    sh.nominatedChancellorId = null;
    sh.votes = {};
    sh.round += 1;
  }

  function startNomination(room) {
    const sh = room.sh;
    if (!sh) return;
    bumpStep(room);
    sh.firstPlayerChallenge = null;
    if (sh.presidentIndex < 0 || sh.presidentIndex >= room.players.length) {
      sh.presidentIndex = 0;
    }
    // Ensure current presidentIndex points to an alive player
    if (!room.players[sh.presidentIndex] || !room.players[sh.presidentIndex].alive) {
      advancePresidency(room);
    }
    sh.nominatedChancellorId = null;
    sh.votes = {};
    room.phase = SH_PHASES.SH_NOMINATE;
    const pres = getCurrentPresident(room);
    addLog(
      room,
      `👑 Vòng ${sh.round}: ${pres ? pres.name : 'Tổng thống'} đang đề cử Ứng cử viên Thủ tướng.`,
      'info',
    );
    schedulePhaseTimer(room, getElectionDurationMs(room, 'NOMINATE'), () => {
      const eligible = getEligibleChancellorIds(room);
      if (eligible.length > 0) {
        const currentPres = getCurrentPresident(room);
        if (currentPres) {
          addLog(room, `⏰ Hết giờ đề cử — tự động đề cử ứng cử viên hợp lệ đầu tiên.`, 'warn');
          handleNominate(room, currentPres.id, eligible[0]);
        }
      }
    });
  }

  function startGame(room, requesterId) {
    if (room.phase !== SH_PHASES.LOBBY) {
      return { ok: false, error: 'Ván đấu đã bắt đầu rồi.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có thể bắt đầu game.' };
    }
    const validation = validateSHConfig(room.players.length);
    if (!validation.ok) {
      return { ok: false, error: validation.error };
    }
    if (!room.shConfig) {
      room.shConfig = createDefaultSHConfig();
    }

    const n = room.players.length;
    const dist = getRoleDistribution(n);
    const roleBag = [];
    for (let i = 0; i < dist.liberal; i += 1) roleBag.push('LIBERAL');
    for (let i = 0; i < dist.fascist; i += 1) roleBag.push('FASCIST');
    roleBag.push('HITLER');
    const shuffledRoles = shuffle(roleBag);

    const playerState = {};
    room.players.forEach((p, idx) => {
      p.alive = true;
      const role = shuffledRoles[idx];
      playerState[p.id] = {
        role,
        party: SH_ROLES[role].party,
        investigations: [],
      };
    });

    room.sh = {
      initialPlayerCount: n,
      boardKey: getBoardKey(n),
      fascistTrack: getFascistTrack(n),
      hitlerKnowsFascists: hitlerKnowsFascists(n),
      round: 1,
      liberalPolicies: 0,
      fascistPolicies: 0,
      electionTracker: 0,
      drawPile: shuffle(createPolicyDeck()),
      discardPile: [],
      presidentIndex: -1,
      specialReturnFromIndex: null,
      nominatedChancellorId: null,
      lastPresidentId: null,
      lastChancellorId: null,
      investigatedIds: [],
      revealReadyIds: [],
      firstPlayerChallenge: null,
      votes: {},
      lastVoteResult: null,
      legislative: null,
      pendingPower: null,
      playerState,
      logs: [],
      chat: {
        table: [],
        dead: [],
      },
      winner: null,
      winReason: null,
      _reactionCooldowns: {},
      timerEndsAt: null,
      _timerHandle: null,
      _stepSeq: 0,
    };

    initFxState(room, '_shFxSeq', '_shFxEvents');
    pushFx(room, 'DEAL_ROLES', {
      playerIds: room.players.map((p) => p.id),
    });

    room.phase = SH_PHASES.SH_ROLE_REVEAL;
    addLog(
      room,
      `🦅 Ván Secret Hitler (${n} người) bắt đầu! Hãy xem vai trò bí mật trước khi đấu trí chọn Tổng thống đầu tiên.`,
      'info',
    );
    pushChatMessage(room, 'table', {
      text: '🦅 Đã chia xong vai trò bí mật! Phe Phát xít hãy nhận diện đồng đội trước khi thi chọn Tổng thống đầu tiên.',
      system: true,
    });

    bumpStep(room);
    schedulePhaseTimer(room, timers.ROLE_REVEAL, () => {
      startFirstPresidentChallenge(room);
    });

    return { ok: true };
  }

  function startFirstPresidentChallenge(room, forcedQuestionId = null) {
    const sh = room.sh;
    if (!sh) return;
    bumpStep(room);
    sh.presidentIndex = -1;
    sh.firstPlayerChallenge = createChallengeState(room.players, { forcedQuestionId });
    room.phase = SH_PHASES.SH_FIRST_PRESIDENT_PICK;
    const q = sh.firstPlayerChallenge.question;
    addLog(room, `🎲 Đấu trí chọn Tổng thống đầu tiên: ${q.icon} ${q.title} (15 giây)!`, 'info');
    schedulePhaseTimer(room, timers.FIRST_PLAYER_PICK, () => {
      if (room.phase !== SH_PHASES.SH_FIRST_PRESIDENT_PICK) return;
      resolveFirstPresidentChallenge(room);
    });
  }

  function handleFirstPresidentPick(room, playerId, number) {
    if (!room.sh || room.phase !== SH_PHASES.SH_FIRST_PRESIDENT_PICK || !room.sh.firstPlayerChallenge) {
      return { ok: false, error: 'Hiện không ở pha chọn số giành ghế Tổng thống đầu tiên.' };
    }
    const validIds = room.players.map((p) => p.id);
    const res = submitPick(room.sh.firstPlayerChallenge, playerId, number, validIds);
    if (!res.ok) return res;
    if (res.allPicked) {
      resolveFirstPresidentChallenge(room);
    }
    return { ok: true };
  }

  function resolveFirstPresidentChallenge(room) {
    const sh = room.sh;
    if (!sh || !sh.firstPlayerChallenge) return;
    bumpStep(room);
    const result = resolveChallenge(sh.firstPlayerChallenge, room.players);
    sh.firstPlayerChallenge.result = result;
    sh.presidentIndex = result.winnerIndex;
    room.phase = SH_PHASES.SH_FIRST_PRESIDENT_RESULT;

    const firstPres = room.players[result.winnerIndex];
    if (firstPres) {
      pushFx(room, 'PRESIDENT_SELECT', { presidentId: firstPres.id });
    }
    addLog(room, result.summaryText, 'info');
    addLog(room, `👑 Tổng thống đầu tiên của ván đấu: ${result.winnerName}!`, 'info');

    schedulePhaseTimer(room, timers.FIRST_PLAYER_RESULT, () => {
      if (room.phase !== SH_PHASES.SH_FIRST_PRESIDENT_RESULT) return;
      startNomination(room);
    });
  }

  function handleSkipFirstPresidentResult(room, playerId) {
    if (!room.sh || room.phase !== SH_PHASES.SH_FIRST_PRESIDENT_RESULT) {
      return { ok: false, error: 'Hiện không ở màn hình kết quả chọn Tổng thống đầu tiên.' };
    }
    if (room.hostId !== playerId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có thể chuyển nhanh sang Vòng 1.' };
    }
    startNomination(room);
    return { ok: true };
  }

  function handleSkipReveal(room, playerId) {
    if (!room.sh || room.phase !== SH_PHASES.SH_ROLE_REVEAL) {
      return { ok: false, error: 'Hiện không ở pha xem vai trò.' };
    }
    if (!getPlayer(room, playerId)) {
      return { ok: false, error: 'Người chơi không thuộc phòng.' };
    }
    if (playerId === room.hostId) {
      startFirstPresidentChallenge(room);
      return { ok: true };
    }
    if (!room.sh.revealReadyIds.includes(playerId)) {
      room.sh.revealReadyIds.push(playerId);
    }
    if (room.sh.revealReadyIds.length >= room.players.length) {
      startFirstPresidentChallenge(room);
    }
    return { ok: true };
  }

  function handleNominate(room, playerId, targetId) {
    if (!room.sh || room.phase !== SH_PHASES.SH_NOMINATE) {
      return { ok: false, error: 'Hiện không ở pha đề cử Thủ tướng.' };
    }
    const pres = getCurrentPresident(room);
    if (!pres || pres.id !== playerId) {
      return { ok: false, error: 'Chỉ Tổng thống đương nhiệm mới được đề cử Thủ tướng.' };
    }
    const target = getPlayer(room, targetId);
    if (!target || !target.alive) {
      return { ok: false, error: 'Ứng cử viên không hợp lệ hoặc đã bị hành hình.' };
    }
    const eligible = getEligibleChancellorIds(room);
    if (!eligible.includes(targetId)) {
      return { ok: false, error: 'Người này đang bị giới hạn nhiệm kỳ (vừa giữ chức ở chính phủ trước).' };
    }

    const sh = room.sh;
    bumpStep(room);
    sh.nominatedChancellorId = targetId;
    sh.votes = {};
    room.phase = SH_PHASES.SH_VOTE;
    pushFx(room, 'NOMINATE', { fromId: pres.id, toId: targetId });
    addLog(
      room,
      `📜 Tổng thống ${pres.name} đề cử ${target.name} làm Thủ tướng. Toàn bàn bỏ phiếu JA / NEIN!`,
      'info',
    );
    schedulePhaseTimer(room, getElectionDurationMs(room, 'VOTE'), () => {
      for (const p of getAlivePlayers(room)) {
        if (!sh.votes[p.id]) {
          sh.votes[p.id] = 'NEIN';
        }
      }
      resolveVotes(room);
    });

    return { ok: true };
  }

  function resolveVotes(room) {
    const sh = room.sh;
    if (!sh) return;
    bumpStep(room);
    const alive = getAlivePlayers(room);
    let jaCount = 0;
    let neinCount = 0;
    const voteMap = {};
    for (const p of alive) {
      const v = sh.votes[p.id] === 'JA' ? 'JA' : 'NEIN';
      voteMap[p.id] = v;
      if (v === 'JA') jaCount += 1;
      else neinCount += 1;
    }

    const passed = jaCount > neinCount;
    const pres = getCurrentPresident(room);
    const chan = getPlayer(room, sh.nominatedChancellorId);
    sh.lastVoteResult = {
      round: sh.round,
      presidentId: pres ? pres.id : null,
      chancellorId: chan ? chan.id : null,
      votes: voteMap,
      jaCount,
      neinCount,
      passed,
    };

    room.phase = SH_PHASES.SH_VOTE_RESULT;
    pushFx(room, 'VOTE_REVEAL', {
      passed,
      jaCount,
      neinCount,
      presidentId: pres ? pres.id : null,
      chancellorId: chan ? chan.id : null,
      votes: voteMap,
    });
    addLog(
      room,
      `🗳️ Kết quả bầu cử (${jaCount} JA - ${neinCount} NEIN): Chính phủ ${pres ? pres.name : ''} & ${chan ? chan.name : ''} ${passed ? 'ĐẮC CỬ!' : 'THẤT BẠI!'}`,
      passed ? 'liberal' : 'warn',
    );

    schedulePhaseTimer(room, timers.VOTE_RESULT, () => {
      continueAfterVoteResult(room);
    });
  }

  function handleVote(room, playerId, choice) {
    if (!room.sh || room.phase !== SH_PHASES.SH_VOTE) {
      return { ok: false, error: 'Hiện không ở pha bỏ phiếu bầu cử.' };
    }
    const player = getPlayer(room, playerId);
    if (!player || !player.alive) {
      return { ok: false, error: 'Chỉ người chơi còn sống mới được bỏ phiếu.' };
    }
    if (choice !== 'JA' && choice !== 'NEIN') {
      return { ok: false, error: 'Lựa chọn phiếu phải là JA hoặc NEIN.' };
    }
    room.sh.votes[playerId] = choice;

    const alive = getAlivePlayers(room);
    if (alive.every((p) => room.sh.votes[p.id] === 'JA' || room.sh.votes[p.id] === 'NEIN')) {
      resolveVotes(room);
    }
    return { ok: true };
  }

  function handleSkipVoteResult(room, playerId) {
    if (!room.sh || room.phase !== SH_PHASES.SH_VOTE_RESULT) {
      return { ok: false, error: 'Hiện không ở pha công bố kết quả phiếu.' };
    }
    if (room.hostId !== playerId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có thể chuyển nhanh.' };
    }
    continueAfterVoteResult(room);
    return { ok: true };
  }

  function triggerChaosPolicy(room) {
    const sh = room.sh;
    if (!sh) return;
    ensureDrawPile(room, 1);
    const topPolicy = sh.drawPile.shift();
    sh.electionTracker = 0;
    sh.lastPresidentId = null;
    sh.lastChancellorId = null;
    addLog(
      room,
      `🔥 HỖN LOẠN (3 cuộc bầu cử thất bại liên tiếp)! Dân chúng tự lật lá trên cùng: ${topPolicy === SH_PARTIES.LIBERAL ? '🕊️ Chính sách Tự do' : '🦅 Chính sách Phát xít'} (bỏ qua quyền Tổng thống, xóa giới hạn nhiệm kỳ).`,
      topPolicy === SH_PARTIES.LIBERAL ? 'liberal' : 'fascist',
    );
    enactPolicy(room, topPolicy, { fromChaos: true });
  }

  function continueAfterVoteResult(room) {
    const sh = room.sh;
    if (!sh || !sh.lastVoteResult) return;
    const { passed, presidentId, chancellorId } = sh.lastVoteResult;

    if (passed) {
      sh.electionTracker = 0;
      sh.lastPresidentId = presidentId;
      sh.lastChancellorId = chancellorId;

      if (sh.fascistPolicies >= 3) {
        const chanState = sh.playerState[chancellorId];
        const chan = getPlayer(room, chancellorId);
        if (chanState && chanState.role === 'HITLER') {
          finishGame(
            room,
            SH_PARTIES.FASCIST,
            `Secret Hitler (${chan ? chan.name : ''}) đã đắc cử Thủ tướng khi đã có ${sh.fascistPolicies} Chính sách Phát xít! Phe Phát xít thắng!`,
          );
          return;
        }
        addLog(
          room,
          `✅ Đã xác nhận: Thủ tướng ${chan ? chan.name : ''} KHÔNG phải Hitler. Bắt đầu phiên Lập pháp!`,
          'info',
        );
      }

      startLegislativeSession(room);
      return;
    }

    sh.electionTracker += 1;
    addLog(room, `📉 Theo dõi bầu cử tăng lên ${sh.electionTracker}/3.`, 'warn');
    if (sh.electionTracker >= 3) {
      triggerChaosPolicy(room);
      return;
    }

    advancePresidency(room);
    startNomination(room);
  }

  function startLegislativeSession(room) {
    const sh = room.sh;
    if (!sh) return;
    bumpStep(room);
    ensureDrawPile(room, 3);
    const drawn = sh.drawPile.splice(0, 3);
    sh.legislative = {
      presidentCards: drawn,
      chancellorCards: null,
      vetoRejected: false,
    };
    room.phase = SH_PHASES.SH_LEG_PRESIDENT;
    const pres = getCurrentPresident(room);
    const chan = getPlayer(room, sh.nominatedChancellorId);
    pushFx(room, 'LEG_DRAW', { toId: pres ? pres.id : null, count: drawn.length });
    addLog(
      room,
      `📜 Phiên Lập pháp: Tổng thống ${pres ? pres.name : ''} rút 3 lá Chính sách (cấm trao đổi với Thủ tướng ${chan ? chan.name : ''}).`,
      'info',
    );
    schedulePhaseTimer(room, timers.LEG_PRESIDENT, () => {
      if (pres) {
        addLog(room, '⏰ Hết giờ Tổng thống chọn bài — tự động loại bỏ lá đầu tiên.', 'warn');
        handlePresidentDiscard(room, pres.id, 0);
      }
    });
  }

  function handlePresidentDiscard(room, playerId, cardIndex) {
    if (!room.sh || room.phase !== SH_PHASES.SH_LEG_PRESIDENT || !room.sh.legislative) {
      return { ok: false, error: 'Hiện không phải lượt Tổng thống bỏ 1 lá Chính sách.' };
    }
    const pres = getCurrentPresident(room);
    if (!pres || pres.id !== playerId) {
      return { ok: false, error: 'Chỉ Tổng thống đương nhiệm mới được thực hiện bước này.' };
    }
    const idx = Number(cardIndex);
    const cards = room.sh.legislative.presidentCards;
    if (!Array.isArray(cards) || !Number.isInteger(idx) || idx < 0 || idx >= cards.length) {
      return { ok: false, error: 'Lá bài chọn loại bỏ không hợp lệ.' };
    }

    const [discarded] = cards.splice(idx, 1);
    room.sh.discardPile.push(discarded);
    room.sh.legislative.chancellorCards = cards;
    room.sh.legislative.presidentCards = null;

    bumpStep(room);
    room.phase = SH_PHASES.SH_LEG_CHANCELLOR;
    const chan = getPlayer(room, room.sh.nominatedChancellorId);
    pushFx(room, 'LEG_PASS', {
      fromId: pres.id,
      toId: chan ? chan.id : null,
      count: cards.length,
    });
    addLog(
      room,
      `📜 Tổng thống đã bỏ úp 1 lá và chuyển 2 lá cho Thủ tướng ${chan ? chan.name : ''}.`,
      'info',
    );
    schedulePhaseTimer(room, timers.LEG_CHANCELLOR, () => {
      if (chan) {
        addLog(room, '⏰ Hết giờ Thủ tướng chọn bài — tự động ban hành lá đầu tiên.', 'warn');
        handleChancellorEnact(room, chan.id, 0);
      }
    });

    return { ok: true };
  }

  function handleChancellorEnact(room, playerId, enactIndex) {
    if (!room.sh || room.phase !== SH_PHASES.SH_LEG_CHANCELLOR || !room.sh.legislative) {
      return { ok: false, error: 'Hiện không phải lượt Thủ tướng ban hành Chính sách.' };
    }
    if (room.sh.nominatedChancellorId !== playerId) {
      return { ok: false, error: 'Chỉ Thủ tướng đương nhiệm mới được ban hành Chính sách.' };
    }
    const idx = Number(enactIndex);
    const cards = room.sh.legislative.chancellorCards;
    if (!Array.isArray(cards) || !Number.isInteger(idx) || idx < 0 || idx >= cards.length) {
      return { ok: false, error: 'Lá bài chọn ban hành không hợp lệ.' };
    }

    const chosen = cards[idx];
    const discarded = cards[1 - idx];
    if (discarded) {
      room.sh.discardPile.push(discarded);
    }
    room.sh.legislative = null;

    enactPolicy(room, chosen, { fromChaos: false, actorId: playerId });
    return { ok: true };
  }

  function handleChancellorVeto(room, playerId) {
    if (!room.sh || room.phase !== SH_PHASES.SH_LEG_CHANCELLOR || !room.sh.legislative) {
      return { ok: false, error: 'Hiện không thể đề xuất Phủ quyết.' };
    }
    if (room.sh.nominatedChancellorId !== playerId) {
      return { ok: false, error: 'Chỉ Thủ tướng đương nhiệm mới được đề xuất Phủ quyết.' };
    }
    if (room.sh.fascistPolicies < 5) {
      return { ok: false, error: 'Quyền Phủ quyết chỉ mở sau khi đã có 5 Chính sách Phát xít.' };
    }
    if (room.sh.legislative.vetoRejected) {
      return { ok: false, error: 'Tổng thống đã từ chối Phủ quyết lượt này — bạn bắt buộc phải ban hành 1 lá.' };
    }

    const pres = getCurrentPresident(room);
    const chan = getPlayer(room, playerId);
    bumpStep(room);
    room.phase = SH_PHASES.SH_LEG_VETO_CONFIRM;
    pushFx(room, 'VETO_PROPOSE', {
      fromId: chan ? chan.id : playerId,
      toId: pres ? pres.id : null,
    });
    addLog(
      room,
      `⛔ Thủ tướng ${chan ? chan.name : ''} đề xuất PHỦ QUYẾT chương trình nghị sự! Chờ Tổng thống ${pres ? pres.name : ''} quyết định.`,
      'warn',
    );
    schedulePhaseTimer(room, timers.LEG_VETO_CONFIRM, () => {
      if (pres) {
        addLog(room, '⏰ Hết giờ quyết định Phủ quyết — mặc định từ chối.', 'warn');
        handlePresidentVetoDecision(room, pres.id, false);
      }
    });

    return { ok: true };
  }

  function handlePresidentVetoDecision(room, playerId, approve) {
    if (!room.sh || room.phase !== SH_PHASES.SH_LEG_VETO_CONFIRM || !room.sh.legislative) {
      return { ok: false, error: 'Hiện không ở pha xác nhận Phủ quyết.' };
    }
    const pres = getCurrentPresident(room);
    if (!pres || pres.id !== playerId) {
      return { ok: false, error: 'Chỉ Tổng thống đương nhiệm mới được quyết định Phủ quyết.' };
    }

    const sh = room.sh;
    const chan = getPlayer(room, sh.nominatedChancellorId);
    if (approve) {
      const cards = sh.legislative.chancellorCards || [];
      for (const c of cards) sh.discardPile.push(c);
      sh.legislative = null;
      ensureDrawPile(room, 3);
      sh.electionTracker += 1;
      pushFx(room, 'VETO_DECIDE', {
        fromId: pres.id,
        toId: chan ? chan.id : null,
        approved: true,
        discardCount: cards.length,
      });
      addLog(
        room,
        `⛔ Tổng thống ${pres.name} ĐỒNG Ý PHỦ QUYẾT! Cả 2 lá đều bị bỏ; Theo dõi bầu cử tăng lên ${sh.electionTracker}/3.`,
        'warn',
      );
      if (sh.electionTracker >= 3) {
        triggerChaosPolicy(room);
      } else {
        advancePresidency(room);
        startNomination(room);
      }
      return { ok: true };
    }

    sh.legislative.vetoRejected = true;
    bumpStep(room);
    room.phase = SH_PHASES.SH_LEG_CHANCELLOR;
    pushFx(room, 'VETO_DECIDE', {
      fromId: pres.id,
      toId: chan ? chan.id : null,
      approved: false,
    });
    addLog(
      room,
      `❌ Tổng thống ${pres.name} TỪ CHỐI Phủ quyết! Thủ tướng ${chan ? chan.name : ''} bắt buộc phải ban hành 1 trong 2 lá.`,
      'warn',
    );
    schedulePhaseTimer(room, timers.LEG_CHANCELLOR, () => {
      if (chan) {
        handleChancellorEnact(room, chan.id, 0);
      }
    });
    return { ok: true };
  }

  function enactPolicy(room, policy, { fromChaos = false, actorId = null } = {}) {
    const sh = room.sh;
    if (!sh) return;

    if (policy === SH_PARTIES.LIBERAL) {
      sh.liberalPolicies += 1;
      ensureDrawPile(room, 3);
      if (fromChaos) {
        pushFx(room, 'CHAOS_POLICY', { policy, slotIndex: sh.liberalPolicies });
      } else {
        pushFx(room, 'POLICY_ENACT', { fromId: actorId, policy, slotIndex: sh.liberalPolicies });
      }
      if (!fromChaos) {
        addLog(room, `🕊️ Đã ban hành Chính sách TỰ DO (${sh.liberalPolicies}/5)!`, 'liberal');
      }
      if (sh.liberalPolicies >= 5) {
        finishGame(room, SH_PARTIES.LIBERAL, 'Đã ban hành đủ 5 Chính sách Tự do! Phe Tự do thắng!');
        return;
      }
      advancePresidency(room);
      startNomination(room);
      return;
    }

    sh.fascistPolicies += 1;
    ensureDrawPile(room, 3);
    if (fromChaos) {
      pushFx(room, 'CHAOS_POLICY', { policy, slotIndex: sh.fascistPolicies });
    } else {
      pushFx(room, 'POLICY_ENACT', { fromId: actorId, policy, slotIndex: sh.fascistPolicies });
    }
    if (!fromChaos) {
      addLog(room, `🦅 Đã ban hành Chính sách PHÁT XÍT (${sh.fascistPolicies}/6)!`, 'fascist');
    }
    if (sh.fascistPolicies >= 6) {
      finishGame(room, SH_PARTIES.FASCIST, 'Đã ban hành đủ 6 Chính sách Phát xít! Phe Phát xít thắng!');
      return;
    }

    if (fromChaos) {
      advancePresidency(room);
      startNomination(room);
      return;
    }

    const slotDef = sh.fascistTrack[sh.fascistPolicies - 1];
    const power = slotDef ? slotDef.power : null;
    const pres = getCurrentPresident(room);

    if (!power || !pres) {
      advancePresidency(room);
      startNomination(room);
      return;
    }

    if (power === SH_POWERS.PEEK) {
      ensureDrawPile(room, 3);
      bumpStep(room);
      const peekCards = sh.drawPile.slice(0, 3);
      sh.pendingPower = {
        type: SH_POWERS.PEEK,
        presidentId: pres.id,
        peekCards,
      };
      room.phase = SH_PHASES.SH_EXEC_PEEK;
      pushFx(room, 'EXEC_PEEK', { toId: pres.id, count: peekCards.length });
      addLog(room, `👁️ Quyền Điều hành: Tổng thống ${pres.name} được xem trước 3 lá đầu chồng bài Chính sách.`, 'warn');
      schedulePhaseTimer(room, timers.EXEC_RESULT, () => {
        finishPendingExec(room);
      });
      return;
    }

    if (power === SH_POWERS.INVESTIGATE) {
      const targets = getAlivePlayers(room).filter(
        (p) => p.id !== pres.id && !sh.investigatedIds.includes(p.id),
      );
      if (targets.length === 0) {
        addLog(room, '🔍 Không còn người chơi nào chưa được điều tra — bỏ qua quyền Điều tra.', 'info');
        advancePresidency(room);
        startNomination(room);
        return;
      }
      bumpStep(room);
      sh.pendingPower = { type: SH_POWERS.INVESTIGATE, presidentId: pres.id };
      room.phase = SH_PHASES.SH_EXEC_INVESTIGATE;
      addLog(room, `🔍 Quyền Điều hành: Tổng thống ${pres.name} chọn 1 người để Điều tra lòng trung thành.`, 'warn');
      schedulePhaseTimer(room, timers.EXEC_ACTION, () => {
        handleExecAction(room, pres.id, targets[0].id);
      });
      return;
    }

    if (power === SH_POWERS.SPECIAL_ELECTION) {
      const targets = getAlivePlayers(room).filter((p) => p.id !== pres.id);
      bumpStep(room);
      sh.pendingPower = { type: SH_POWERS.SPECIAL_ELECTION, presidentId: pres.id };
      room.phase = SH_PHASES.SH_EXEC_SPECIAL_ELECTION;
      addLog(room, `🎖️ Quyền Điều hành: Tổng thống ${pres.name} chọn Ứng cử viên Tổng thống cho Bầu cử đặc biệt.`, 'warn');
      schedulePhaseTimer(room, timers.EXEC_ACTION, () => {
        if (targets.length > 0) {
          handleExecAction(room, pres.id, targets[0].id);
        } else {
          finishPendingExec(room);
        }
      });
      return;
    }

    if (power === SH_POWERS.EXECUTION) {
      const targets = getAlivePlayers(room).filter((p) => p.id !== pres.id);
      bumpStep(room);
      sh.pendingPower = { type: SH_POWERS.EXECUTION, presidentId: pres.id };
      room.phase = SH_PHASES.SH_EXEC_KILL;
      addLog(room, `🔫 Quyền Điều hành: Tổng thống ${pres.name} phải chọn 1 người để HÀNH HÌNH!`, 'danger');
      schedulePhaseTimer(room, timers.EXEC_ACTION, () => {
        if (targets.length > 0) {
          handleExecAction(room, pres.id, targets[0].id);
        } else {
          finishPendingExec(room);
        }
      });
      return;
    }

    advancePresidency(room);
    startNomination(room);
  }

  function finishPendingExec(room) {
    if (!room.sh) return;
    room.sh.pendingPower = null;
    advancePresidency(room);
    startNomination(room);
  }

  function handleExecAction(room, playerId, targetId) {
    const sh = room.sh;
    if (!sh || !sh.pendingPower) {
      return { ok: false, error: 'Hiện không ở pha thực thi quyền Tổng thống.' };
    }
    const pres = getCurrentPresident(room);
    if (!pres || pres.id !== playerId || sh.pendingPower.presidentId !== playerId) {
      return { ok: false, error: 'Chỉ Tổng thống đương nhiệm mới có quyền thực thi.' };
    }

    const target = getPlayer(room, targetId);
    if (!target || !target.alive || target.id === playerId) {
      return { ok: false, error: 'Mục tiêu không hợp lệ.' };
    }

    if (room.phase === SH_PHASES.SH_EXEC_INVESTIGATE) {
      if (sh.investigatedIds.includes(targetId)) {
        return { ok: false, error: 'Người chơi này đã từng bị điều tra rồi.' };
      }
      const targetState = sh.playerState[targetId];
      sh.investigatedIds.push(targetId);
      const record = {
        round: sh.round,
        targetId,
        targetName: target.name,
        party: targetState.party,
      };
      sh.playerState[playerId].investigations.push(record);
      sh.pendingPower.investigateResult = record;

      bumpStep(room);
      room.phase = SH_PHASES.SH_EXEC_INVESTIGATE_RESULT;
      pushFx(room, 'EXEC_INVESTIGATE', { fromId: pres.id, toId: targetId });
      addLog(
        room,
        `🔍 Tổng thống ${pres.name} đã điều tra bí mật Thẻ Phe của ${target.name}.`,
        'warn',
      );
      schedulePhaseTimer(room, timers.EXEC_RESULT, () => {
        finishPendingExec(room);
      });
      return { ok: true };
    }

    if (room.phase === SH_PHASES.SH_EXEC_SPECIAL_ELECTION) {
      const targetIdx = getPlayerIndex(room, targetId);
      sh.specialReturnFromIndex = sh.presidentIndex;
      sh.presidentIndex = targetIdx;
      sh.pendingPower = null;
      sh.round += 1;
      pushFx(room, 'EXEC_SPECIAL_ELECTION', { fromId: pres.id, toId: targetId });
      addLog(
        room,
        `🎖️ Bầu cử đặc biệt: ${pres.name} chỉ định ${target.name} làm Ứng cử viên Tổng thống vòng này!`,
        'warn',
      );
      startNomination(room);
      return { ok: true };
    }

    if (room.phase === SH_PHASES.SH_EXEC_KILL) {
      target.alive = false;
      const targetState = sh.playerState[targetId];
      const killedHitler = Boolean(targetState && targetState.role === 'HITLER');
      pushFx(room, 'EXEC_KILL', { fromId: pres.id, toId: targetId, killedHitler });
      addLog(room, `🔫 Tổng thống ${pres.name} đã HÀNH HÌNH ${target.name}!`, 'danger');
      pushChatMessage(room, 'table', {
        text: `🔫 ${target.name} đã bị hành hình bởi Tổng thống ${pres.name}!`,
        system: true,
      });

      if (killedHitler) {
        finishGame(
          room,
          SH_PARTIES.LIBERAL,
          `Secret Hitler (${target.name}) đã bị hành hình! Phe Tự do giành chiến thắng!`,
        );
        return { ok: true };
      }

      addLog(
        room,
        `💀 ${target.name} KHÔNG phải Hitler (danh tính & phe vẫn được giữ bí mật).`,
        'info',
      );
      finishPendingExec(room);
      return { ok: true };
    }

    return { ok: false, error: 'Pha hiện tại không nhận hành động này.' };
  }

  function handleExecDone(room, playerId) {
    const sh = room.sh;
    if (
      !sh ||
      (room.phase !== SH_PHASES.SH_EXEC_PEEK && room.phase !== SH_PHASES.SH_EXEC_INVESTIGATE_RESULT)
    ) {
      return { ok: false, error: 'Hiện không ở bước xem thông tin Điều hành.' };
    }
    const pres = getCurrentPresident(room);
    if (!pres || pres.id !== playerId) {
      return { ok: false, error: 'Chỉ Tổng thống mới có thể kết thúc bước này.' };
    }
    finishPendingExec(room);
    return { ok: true };
  }

  function getChatPermissions(room, playerId) {
    const sh = room.sh;
    const player = getPlayer(room, playerId);
    if (!sh || !player) {
      return {
        table: { ok: false, error: 'Không có quyền chat.' },
        dead: { ok: false, error: 'Không có quyền chat.' },
      };
    }

    if (room.phase === SH_PHASES.GAME_OVER) {
      return {
        table: { ok: true },
        dead: { ok: true },
      };
    }

    const isLegSpeaker = isLegislativeSilent(room, playerId);

    let tablePerm;
    if (!player.alive) {
      tablePerm = { ok: false, error: 'Bạn đã bị hành hình — không được phát biểu ở Bàn chung.' };
    } else if (isLegSpeaker) {
      tablePerm = {
        ok: false,
        error: 'Tổng thống và Thủ tướng bị cấm trao đổi trong phiên Lập pháp.',
      };
    } else {
      tablePerm = { ok: true };
    }

    const deadPerm = !player.alive
      ? { ok: true }
      : { ok: false, error: 'Kênh Ma chỉ dành cho người chơi đã bị hành hình.' };

    return { table: tablePerm, dead: deadPerm };
  }

  function handleChat(room, playerId, channel, rawText) {
    if (!room.sh || room.phase === SH_PHASES.LOBBY) {
      return { ok: false, error: 'Chỉ chat được khi ván đấu đang chạy.' };
    }
    const player = getPlayer(room, playerId);
    if (!player) return { ok: false, error: 'Người chơi không thuộc phòng.' };

    const ch = channel === 'dead' ? 'dead' : 'table';
    const perms = getChatPermissions(room, playerId);
    if (!perms[ch] || !perms[ch].ok) {
      return { ok: false, error: (perms[ch] && perms[ch].error) || 'Bạn không thể gửi tin vào kênh này.' };
    }

    const text = String(rawText || '').trim().slice(0, 300);
    if (!text) return { ok: false, error: 'Tin nhắn trống.' };

    pushChatMessage(room, ch, {
      senderId: player.id,
      senderName: player.name,
      text,
      system: false,
    });
    return { ok: true };
  }

  function handleReaction(room, playerId, targetId, reaction) {
    if (!room.sh || room.phase === SH_PHASES.LOBBY || room.phase === SH_PHASES.GAME_OVER) {
      return { ok: false, error: 'Chỉ gửi biểu cảm được khi ván đấu đang diễn ra.' };
    }
    if (reaction !== SH_REACTIONS.TRUST && reaction !== SH_REACTIONS.SUSPECT) {
      return { ok: false, error: 'Biểu cảm không hợp lệ.' };
    }
    const sender = getPlayer(room, playerId);
    if (!sender || !sender.alive) {
      return { ok: false, error: 'Chỉ người chơi còn sống mới có thể gửi biểu cảm.' };
    }
    const target = getPlayer(room, targetId);
    if (!target || !target.alive || target.id === playerId) {
      return { ok: false, error: 'Mục tiêu biểu cảm không hợp lệ.' };
    }
    if (isLegislativeSilent(room, playerId)) {
      return {
        ok: false,
        error: 'Tổng thống và Thủ tướng bị cấm trao đổi hoặc ra hiệu trong phiên Lập pháp.',
      };
    }

    const now = Date.now();
    const cooldowns = room.sh._reactionCooldowns || (room.sh._reactionCooldowns = {});
    const lastTs = cooldowns[playerId] || 0;
    if (now - lastTs < SH_REACTION_COOLDOWN_MS) {
      return { ok: false, error: 'Vui lòng chờ 2 giây trước khi gửi biểu cảm tiếp.' };
    }
    cooldowns[playerId] = now;

    pushFx(room, 'SEAT_REACTION', {
      fromId: playerId,
      toId: targetId,
      reaction,
    });
    return { ok: true };
  }

  function restartToLobby(room, requesterId) {
    if (room.phase !== SH_PHASES.GAME_OVER) {
      return { ok: false, error: 'Chỉ về sảnh được sau khi ván kết thúc.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có thể đưa phòng về sảnh.' };
    }
    clearTimer(room);
    clearFxEvents(room, '_shFxEvents');
    room.phase = SH_PHASES.LOBBY;
    room.sh = null;
    for (const p of room.players) {
      p.alive = true;
    }
    return { ok: true };
  }

  function canViewerSeeRole(room, viewerId, targetId) {
    const sh = room.sh;
    if (!sh) return false;
    if (room.phase === SH_PHASES.GAME_OVER) return true;
    if (viewerId === targetId) return true;
    const viewerState = sh.playerState[viewerId];
    const targetState = sh.playerState[targetId];
    if (!viewerState || !targetState) return false;
    if (viewerState.role === 'FASCIST') {
      return targetState.role === 'FASCIST' || targetState.role === 'HITLER';
    }
    if (viewerState.role === 'HITLER' && sh.hitlerKnowsFascists) {
      return targetState.role === 'FASCIST';
    }
    return false;
  }

  function sanitizeStateForPlayer(room, viewerPlayerId) {
    const sh = room.sh;
    if (!sh) return null;

    const viewer = getPlayer(room, viewerPlayerId);
    const viewerState = sh.playerState[viewerPlayerId] || {};
    const pres = getCurrentPresident(room);
    const presId = pres ? pres.id : null;
    const aliveCount = getAlivePlayers(room).length;
    const eligibleChancellorIds = room.phase === SH_PHASES.SH_NOMINATE ? getEligibleChancellorIds(room) : [];

    const teammates = [];
    if (viewerState.role === 'FASCIST' || (viewerState.role === 'HITLER' && sh.hitlerKnowsFascists)) {
      for (const p of room.players) {
        if (p.id === viewerPlayerId) continue;
        const ps = sh.playerState[p.id];
        if (!ps) continue;
        if (ps.role === 'FASCIST' || (viewerState.role === 'FASCIST' && ps.role === 'HITLER')) {
          teammates.push({
            id: p.id,
            name: p.name,
            role: ps.role,
            roleName: SH_ROLES[ps.role].name,
            roleIcon: SH_ROLES[ps.role].icon,
            alive: p.alive,
          });
        }
      }
    }

    const revealVotes = room.phase === SH_PHASES.SH_VOTE_RESULT;
    const playersView = room.players.map((p) => {
      const ps = sh.playerState[p.id];
      const seeRole = canViewerSeeRole(room, viewerPlayerId, p.id);
      const isLastPres = sh.lastPresidentId === p.id;
      const isLastChan = sh.lastChancellorId === p.id;
      const termLimited = isLastChan || (aliveCount > 5 && isLastPres);

      return {
        id: p.id,
        name: p.name,
        alive: p.alive,
        connected: p.connected,
        isHost: p.id === room.hostId,
        isSelf: p.id === viewerPlayerId,
        isPresident: p.id === presId,
        isChancellor: p.id === sh.nominatedChancellorId,
        isTermLimited: termLimited,
        isInvestigated: sh.investigatedIds.includes(p.id),
        hasVoted: Boolean(sh.votes[p.id]),
        vote: revealVotes
          ? sh.votes[p.id] || null
          : p.id === viewerPlayerId
            ? sh.votes[p.id] || null
            : null,
        role: seeRole && ps ? ps.role : null,
        party: seeRole && ps ? ps.party : null,
      };
    });

    const legislativeView = {
      presidentCards:
        room.phase === SH_PHASES.SH_LEG_PRESIDENT && viewerPlayerId === presId && sh.legislative
          ? (sh.legislative.presidentCards || []).slice()
          : null,
      chancellorCards:
        (room.phase === SH_PHASES.SH_LEG_CHANCELLOR || room.phase === SH_PHASES.SH_LEG_VETO_CONFIRM) &&
        viewerPlayerId === sh.nominatedChancellorId &&
        sh.legislative
          ? (sh.legislative.chancellorCards || []).slice()
          : null,
      canVeto:
        room.phase === SH_PHASES.SH_LEG_CHANCELLOR &&
        sh.fascistPolicies >= 5 &&
        Boolean(sh.legislative && !sh.legislative.vetoRejected),
      vetoRejected: Boolean(sh.legislative && sh.legislative.vetoRejected),
    };

    const execView = {
      type: sh.pendingPower ? sh.pendingPower.type : null,
      presidentId: sh.pendingPower ? sh.pendingPower.presidentId : null,
      peekCards:
        room.phase === SH_PHASES.SH_EXEC_PEEK &&
        viewerPlayerId === presId &&
        sh.pendingPower &&
        sh.pendingPower.peekCards
          ? sh.pendingPower.peekCards.slice()
          : null,
      investigateResult:
        room.phase === SH_PHASES.SH_EXEC_INVESTIGATE_RESULT &&
        viewerPlayerId === presId &&
        sh.pendingPower
          ? sh.pendingPower.investigateResult || null
          : null,
    };

    const canSeeDeadChat = Boolean((viewer && !viewer.alive) || room.phase === SH_PHASES.GAME_OVER);
    const chatPerms = getChatPermissions(room, viewerPlayerId);
    const canReact = Boolean(
      viewer &&
        viewer.alive &&
        room.phase !== SH_PHASES.GAME_OVER &&
        !isLegislativeSilent(room, viewerPlayerId),
    );

    return {
      gameType: 'secret-hitler',
      code: room.code,
      hostId: room.hostId,
      myPlayerId: viewerPlayerId,
      phase: room.phase,
      round: sh.round,
      aliveCount,
      initialPlayerCount: sh.initialPlayerCount,
      boardKey: sh.boardKey,
      fascistTrack: sh.fascistTrack,
      liberalPolicies: sh.liberalPolicies,
      fascistPolicies: sh.fascistPolicies,
      electionTracker: sh.electionTracker,
      drawPileCount: sh.drawPile.length,
      discardPileCount: sh.discardPile.length,
      presidentId: presId,
      chancellorId: sh.nominatedChancellorId,
      isSpecialElection: sh.specialReturnFromIndex !== null && sh.specialReturnFromIndex !== undefined,
      eligibleChancellorIds,
      revealReadyIds: sh.revealReadyIds.slice(),
      votedCount: Object.keys(sh.votes).length,
      lastVoteResult: sh.lastVoteResult,
      firstPlayerChallenge: sanitizeChallengeForPlayer(
        sh.firstPlayerChallenge,
        room.phase === SH_PHASES.SH_FIRST_PRESIDENT_RESULT,
        viewerPlayerId,
        room.players.length,
      ),
      vetoUnlocked: sh.fascistPolicies >= 5,
      hitlerDangerZone: sh.fascistPolicies >= 3,
      electionTimerSec: room.shConfig ? room.shConfig.electionTimerSec : 60,
      players: playersView,
      myState: {
        role: viewerState.role || null,
        party: viewerState.party || null,
        alive: viewer ? viewer.alive : true,
        hitlerKnowsFascists: sh.hitlerKnowsFascists,
        teammates,
        investigations: (viewerState.investigations || []).slice(),
      },
      legislativeView,
      execView,
      chat: {
        table: sh.chat.table.slice(-80),
        dead: canSeeDeadChat ? sh.chat.dead.slice(-80) : null,
        permissions: chatPerms,
      },
      logs: sh.logs.slice(0, 40),
      fxEvents: snapshotFxEvents(room, '_shFxEvents'),
      canReact,
      winner: sh.winner,
      winReason: sh.winReason,
      timerEndsAt: sh.timerEndsAt,
      serverNow: Date.now(),
    };
  }

  return {
    destroyRoom,
    buildLobbyConfigView,
    updateConfig,
    startGame,
    restartToLobby,
    handleSkipReveal,
    handleFirstPresidentPick,
    handleSkipFirstPresidentResult,
    handleNominate,
    handleVote,
    handleSkipVoteResult,
    handlePresidentDiscard,
    handleChancellorEnact,
    handleChancellorVeto,
    handlePresidentVetoDecision,
    handleExecAction,
    handleExecDone,
    handleChat,
    handleReaction,
    sanitizeStateForPlayer,
  };
}

module.exports = { createSecretHitlerEngine };
