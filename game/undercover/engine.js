'use strict';

const {
  UC_LIMITS,
  UC_ROLES,
  UC_CLUE_MODES,
  UC_DETECTIVE_MODES,
  UC_PHASES,
  UC_PHASE_DURATIONS_MS,
  UC_ALLOWED_CLUE_SECONDS,
  UC_ALLOWED_VOTE_SECONDS,
  getRecommendedRoleCounts,
  createDefaultUCConfig,
  validateUCConfig,
  isWordLeakedInClue,
  evaluateDetectiveGuess,
} = require('./rules');
const {
  getTopicMetadata,
  getTotalPairCount,
  resolveSelectedTopicIds,
  pickWordPair,
} = require('./words');
const {
  initFxState,
  pushFxEvent,
  clearFxEvents,
  snapshotFxEvents,
} = require('../fxQueue');

const UC_REACTIONS = {
  TRUST: 'TRUST',
  SUSPECT: 'SUSPECT',
  BLANK: 'BLANK',
};
const UC_REACTION_COOLDOWN_MS = 2000;

function shuffle(arr, rng = Math.random) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function createUndercoverEngine(onStateChange = () => {}, timersOverride = {}) {
  const timers = {
    UC_WORD_REVEAL: timersOverride.UC_WORD_REVEAL ?? UC_PHASE_DURATIONS_MS.UC_WORD_REVEAL,
    UC_CLUE_TURN: timersOverride.UC_CLUE_TURN,
    UC_CLUE_SIMUL: timersOverride.UC_CLUE_SIMUL,
    UC_VOTING: timersOverride.UC_VOTING,
    UC_DETECTIVE_GUESS: timersOverride.UC_DETECTIVE_GUESS ?? UC_PHASE_DURATIONS_MS.UC_DETECTIVE_GUESS,
    UC_DETECTIVE_JUDGE: timersOverride.UC_DETECTIVE_JUDGE ?? UC_PHASE_DURATIONS_MS.UC_DETECTIVE_JUDGE,
  };

  function getClueDurationMs(room) {
    const cfg = room.ucConfig || createDefaultUCConfig();
    if (cfg.clueMode === UC_CLUE_MODES.SIMULTANEOUS && timers.UC_CLUE_SIMUL !== undefined) {
      return timers.UC_CLUE_SIMUL;
    }
    if (cfg.clueMode === UC_CLUE_MODES.SEQUENTIAL && timers.UC_CLUE_TURN !== undefined) {
      return timers.UC_CLUE_TURN;
    }
    return (cfg.clueDurationSec || 45) * 1000;
  }

  function getVoteDurationMs(room) {
    if (timers.UC_VOTING !== undefined) return timers.UC_VOTING;
    const cfg = room.ucConfig || createDefaultUCConfig();
    return (cfg.voteDurationSec || 90) * 1000;
  }

  function getPlayer(room, playerId) {
    return room.players.find((p) => p.id === playerId) || null;
  }

  function getAlivePlayers(room) {
    return room.players.filter((p) => p.alive);
  }

  function getAliveIds(room) {
    return getAlivePlayers(room).map((p) => p.id);
  }

  function clearRoomTimer(room) {
    if (room.uc && room.uc._timerHandle) {
      clearTimeout(room.uc._timerHandle);
      room.uc._timerHandle = null;
    }
  }

  function destroyRoom(room) {
    clearRoomTimer(room);
  }

  function bumpStep(room) {
    if (!room.uc) return 0;
    room.uc._stepSeq += 1;
    clearRoomTimer(room);
    room.uc.timerEndsAt = null;
    return room.uc._stepSeq;
  }

  function scheduleStep(room, durationMs, fn) {
    const uc = room.uc;
    if (!uc) return;
    const seq = uc._stepSeq;
    uc.timerEndsAt = Date.now() + durationMs;
    uc._timerHandle = setTimeout(() => {
      if (!room.uc || room.uc._stepSeq !== seq) return;
      uc._timerHandle = null;
      fn();
      onStateChange(room);
    }, durationMs);
  }

  function pushLog(room, text, type = 'info') {
    if (!room.uc) return;
    room.uc._logSeq += 1;
    room.uc.logs.unshift({
      id: `uc-log-${room.uc._logSeq}`,
      ts: Date.now(),
      type,
      text,
    });
    if (room.uc.logs.length > 80) {
      room.uc.logs.length = 80;
    }
  }

  function pushFx(room, type, payload = {}) {
    return pushFxEvent(room, type, payload, { seqKey: '_ucFxSeq', listKey: '_ucFxEvents' });
  }

  function pushChatMessage(room, { channel = 'table', senderId, senderName, text }) {
    const uc = room.uc;
    if (!uc) return;
    uc._chatSeq += 1;
    const msg = {
      id: `uc-chat-${uc._chatSeq}`,
      ts: Date.now(),
      channel,
      senderId,
      senderName,
      text,
    };
    if (channel === 'dead') {
      uc.deadChat.push(msg);
      if (uc.deadChat.length > 100) uc.deadChat.shift();
    } else {
      uc.tableChat.push(msg);
      if (uc.tableChat.length > 120) uc.tableChat.shift();
    }
  }

  function ensureConfig(room) {
    if (!room.ucConfig) {
      room.ucConfig = createDefaultUCConfig();
    }
    return room.ucConfig;
  }

  function syncConfigForPlayerCount(room) {
    const cfg = ensureConfig(room);
    if (cfg.roleMode === 'recommended') {
      const rec = getRecommendedRoleCounts(room.players.length);
      cfg.spies = rec.spies;
      cfg.detectives = rec.detectives;
    }
  }

  function buildLobbyConfigView(room) {
    const cfg = ensureConfig(room);
    const validation = validateUCConfig(cfg, room.players.length);
    const rec = getRecommendedRoleCounts(room.players.length);
    return {
      roleMode: cfg.roleMode,
      spies: cfg.spies,
      detectives: cfg.detectives,
      detectiveMode: cfg.detectiveMode || UC_DETECTIVE_MODES.HINT,
      civilians: Math.max(0, room.players.length - cfg.spies - cfg.detectives),
      recommended: rec,
      clueMode: cfg.clueMode,
      clueDurationSec: cfg.clueDurationSec,
      voteDurationSec: cfg.voteDurationSec,
      topics: Array.isArray(cfg.topics) ? cfg.topics.slice() : ['all'],
      revealRoleOnElim: Boolean(cfg.revealRoleOnElim),
      topicCatalog: getTopicMetadata(),
      totalPairCount: getTotalPairCount(),
      validation,
    };
  }

  function updateConfig(room, requesterId, patch = {}) {
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Chỉ chỉnh cấu hình khi ở phòng chờ.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được chỉnh cấu hình.' };
    }

    const cfg = ensureConfig(room);

    if (patch.roleMode === 'recommended' || patch.roleMode === 'custom') {
      cfg.roleMode = patch.roleMode;
      if (cfg.roleMode === 'recommended') {
        const rec = getRecommendedRoleCounts(room.players.length);
        cfg.spies = rec.spies;
        cfg.detectives = rec.detectives;
      }
    }

    if (patch.spies !== undefined) {
      const val = Number(patch.spies);
      if (!Number.isInteger(val) || val < 0 || val > 3) {
        return { ok: false, error: 'Số Gián điệp phải từ 0 đến 3.' };
      }
      cfg.roleMode = 'custom';
      cfg.spies = val;
    }

    if (patch.detectives !== undefined) {
      const val = Number(patch.detectives);
      if (!Number.isInteger(val) || val < 0 || val > 2) {
        return { ok: false, error: 'Số Thám tử phải từ 0 đến 2.' };
      }
      cfg.roleMode = 'custom';
      cfg.detectives = val;
    }

    if (patch.clueMode === UC_CLUE_MODES.SEQUENTIAL || patch.clueMode === UC_CLUE_MODES.SIMULTANEOUS) {
      cfg.clueMode = patch.clueMode;
    }

    if (patch.detectiveMode === UC_DETECTIVE_MODES.HINT || patch.detectiveMode === UC_DETECTIVE_MODES.BLANK) {
      cfg.detectiveMode = patch.detectiveMode;
    }

    if (patch.clueDurationSec !== undefined) {
      const sec = Number(patch.clueDurationSec);
      if (!UC_ALLOWED_CLUE_SECONDS.includes(sec)) {
        return { ok: false, error: 'Thời gian ghi từ khóa chỉ hỗ trợ 30s, 45s hoặc 60s.' };
      }
      cfg.clueDurationSec = sec;
    }

    if (patch.voteDurationSec !== undefined) {
      const sec = Number(patch.voteDurationSec);
      if (!UC_ALLOWED_VOTE_SECONDS.includes(sec)) {
        return { ok: false, error: 'Thời gian bỏ phiếu chỉ hỗ trợ 60s, 90s hoặc 120s.' };
      }
      cfg.voteDurationSec = sec;
    }

    if (patch.topics !== undefined) {
      if (patch.topics === 'all' || (Array.isArray(patch.topics) && patch.topics.includes('all'))) {
        cfg.topics = ['all'];
      } else if (Array.isArray(patch.topics)) {
        const valid = resolveSelectedTopicIds(patch.topics);
        cfg.topics = valid;
      }
    }

    if (typeof patch.revealRoleOnElim === 'boolean') {
      cfg.revealRoleOnElim = patch.revealRoleOnElim;
    }

    return { ok: true };
  }

  function startGame(room, requesterId) {
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Trận đấu đã bắt đầu.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được bắt đầu ván.' };
    }

    syncConfigForPlayerCount(room);
    const cfg = ensureConfig(room);
    const validation = validateUCConfig(cfg, room.players.length);
    if (!validation.ok) {
      return { ok: false, error: validation.error };
    }

    if (!(room.ucUsedPairs instanceof Set)) {
      room.ucUsedPairs = new Set();
    }

    const picked = pickWordPair(cfg.topics, room.ucUsedPairs);
    if (!picked) {
      return { ok: false, error: 'Không tìm thấy cặp từ khóa phù hợp với chủ đề đã chọn.' };
    }
    room.ucUsedPairs.add(picked.pairKey);

    // Build and shuffle role pool
    const rolePool = [];
    for (let i = 0; i < validation.civilians; i += 1) rolePool.push(UC_ROLES.CIVILIAN.id);
    for (let i = 0; i < validation.spies; i += 1) rolePool.push(UC_ROLES.SPY.id);
    for (let i = 0; i < validation.detectives; i += 1) rolePool.push(UC_ROLES.DETECTIVE.id);
    const shuffledRoles = shuffle(rolePool);

    const detectiveMode =
      cfg.detectiveMode === UC_DETECTIVE_MODES.BLANK ? UC_DETECTIVE_MODES.BLANK : UC_DETECTIVE_MODES.HINT;
    const detectiveWord =
      detectiveMode === UC_DETECTIVE_MODES.HINT ? (picked.detectiveWord || picked.topicName) : null;

    const rolesById = {};
    const wordsById = {};
    room.players.forEach((p, idx) => {
      p.alive = true;
      const role = shuffledRoles[idx];
      rolesById[p.id] = role;
      if (role === UC_ROLES.CIVILIAN.id) {
        wordsById[p.id] = picked.civilianWord;
      } else if (role === UC_ROLES.SPY.id) {
        wordsById[p.id] = picked.spyWord;
      } else {
        wordsById[p.id] = detectiveWord;
      }
    });

    initFxState(room, '_ucFxSeq', '_ucFxEvents');
    room.uc = {
      round: 1,
      pkRound: 0,
      pkCandidateIds: [],
      clueMode: cfg.clueMode,
      detectiveMode,
      clueDurationSec: cfg.clueDurationSec,
      voteDurationSec: cfg.voteDurationSec,
      revealRoleOnElim: Boolean(cfg.revealRoleOnElim),
      topicId: picked.topicId,
      topicName: picked.topicName,
      topicIcon: picked.topicIcon,
      civilianWord: picked.civilianWord,
      spyWord: picked.spyWord,
      detectiveWord,
      rolesById,
      wordsById,
      readyIds: [],
      clueOrder: [],
      clueTurnIndex: 0,
      currentClues: {},
      clueHistory: [],
      votes: {},
      voteLockedIds: [],
      lastTally: null,
      eliminatedIds: [],
      revealedRoles: {},
      detectiveGuess: null,
      detectiveJudge: null,
      winnerTeam: null,
      winningPlayerIds: [],
      winReason: null,
      tableChat: [],
      deadChat: [],
      reactions: {},
      _reactionCooldown: {},
      logs: [],
      _logSeq: 0,
      _chatSeq: 0,
      _stepSeq: 0,
      _timerHandle: null,
      timerEndsAt: null,
    };

    room.phase = UC_PHASES.UC_WORD_REVEAL;
    const modeLabel = cfg.clueMode === UC_CLUE_MODES.SIMULTANEOUS ? 'Đồng thời cả bàn' : 'Lần lượt từng người';
    const detModeNote =
      validation.detectives > 0
        ? detectiveMode === UC_DETECTIVE_MODES.HINT
          ? ' • Thám tử: Trường từ vựng'
          : ' • Thám tử: Từ khóa trắng'
        : '';
    pushLog(
      room,
      `Ván mới bắt đầu! Chủ đề: ${picked.topicIcon} ${picked.topicName} • Chế độ ghi: ${modeLabel} (${cfg.clueDurationSec}s)${detModeNote}.`,
      'phase',
    );
    pushFx(room, 'UC_GAME_START', {
      topicName: picked.topicName,
      topicIcon: picked.topicIcon,
    });

    bumpStep(room);
    scheduleStep(room, timers.UC_WORD_REVEAL, () => {
      startCluePhase(room);
    });

    return { ok: true };
  }

  function handleReady(room, playerId) {
    const uc = room.uc;
    if (!uc || room.phase !== UC_PHASES.UC_WORD_REVEAL) {
      return { ok: false, error: 'Không ở pha nhận từ khóa.' };
    }
    const player = getPlayer(room, playerId);
    if (!player) return { ok: false, error: 'Người chơi không tồn tại.' };

    if (!uc.readyIds.includes(playerId)) {
      uc.readyIds.push(playerId);
    }

    if (uc.readyIds.length >= room.players.length) {
      startCluePhase(room);
    }
    return { ok: true };
  }

  function handleSkipReveal(room, playerId) {
    const uc = room.uc;
    if (!uc || room.phase !== UC_PHASES.UC_WORD_REVEAL) {
      return { ok: false, error: 'Không ở pha nhận từ khóa.' };
    }
    if (room.hostId !== playerId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có thể bỏ qua thời gian chờ.' };
    }
    startCluePhase(room);
    return { ok: true };
  }

  function commitClueEntries(room) {
    const uc = room.uc;
    const entries = uc.clueOrder.map((pid) => {
      const entry = uc.currentClues[pid];
      const p = getPlayer(room, pid);
      return {
        playerId: pid,
        playerName: p ? p.name : 'Người chơi',
        text: entry ? entry.text : '(Hết giờ — bỏ lượt)',
        autoSkipped: entry ? Boolean(entry.autoSkipped) : true,
        ts: entry ? entry.ts : Date.now(),
      };
    });

    uc.clueHistory.push({
      round: uc.round,
      pkRound: uc.pkRound,
      clueMode: uc.clueMode,
      entries,
    });
    return entries;
  }

  function startCluePhase(room) {
    const uc = room.uc;
    if (!uc) return;

    const aliveIds = getAliveIds(room);
    let speakers = uc.pkRound > 0 ? uc.pkCandidateIds.filter((id) => aliveIds.includes(id)) : aliveIds;
    if (speakers.length === 0) speakers = aliveIds;

    // Random hoàn toàn thứ tự nói (cho phép Thám tử trúng lượt đầu cho hài!)
    uc.clueOrder = shuffle(speakers);
    uc.clueTurnIndex = 0;
    uc.currentClues = {};

    const roundLabel = uc.pkRound > 0 ? `Vòng ${uc.round} • PK #${uc.pkRound}` : `Vòng ${uc.round}`;
    const clueMs = getClueDurationMs(room);

    if (uc.clueMode === UC_CLUE_MODES.SIMULTANEOUS) {
      room.phase = UC_PHASES.UC_CLUE_SIMUL;
      pushLog(room, `${roundLabel}: Bắt đầu ghi gợi ý ĐỒNG THỜI (${uc.clueDurationSec}s).`, 'phase');
      bumpStep(room);
      scheduleStep(room, clueMs, () => {
        finalizeSimultaneousClues(room, true);
      });
    } else {
      room.phase = UC_PHASES.UC_CLUE_TURN;
      const firstPlayer = getPlayer(room, uc.clueOrder[0]);
      pushLog(
        room,
        `${roundLabel}: Ghi gợi ý LẦN LƯỢT. Người mở màn: ${firstPlayer ? firstPlayer.name : ''}.`,
        'phase',
      );
      scheduleCurrentTurnTimer(room);
    }
  }

  function scheduleCurrentTurnTimer(room) {
    const uc = room.uc;
    if (!uc || room.phase !== UC_PHASES.UC_CLUE_TURN) return;
    const speakerId = uc.clueOrder[uc.clueTurnIndex];
    if (!speakerId) {
      commitClueEntries(room);
      startVotingPhase(room);
      return;
    }
    const clueMs = getClueDurationMs(room);
    bumpStep(room);
    scheduleStep(room, clueMs, () => {
      if (!room.uc || room.phase !== UC_PHASES.UC_CLUE_TURN) return;
      const p = getPlayer(room, speakerId);
      uc.currentClues[speakerId] = {
        text: '(Hết giờ — bỏ lượt)',
        autoSkipped: true,
        ts: Date.now(),
      };
      pushLog(room, `${p ? p.name : 'Người chơi'} hết giờ ghi gợi ý.`, 'warn');
      pushFx(room, 'UC_CLUE_SUBMIT', {
        playerId: speakerId,
        text: '(Hết giờ)',
        autoSkipped: true,
      });
      advanceSequentialClueTurn(room);
    });
  }

  function advanceSequentialClueTurn(room) {
    const uc = room.uc;
    if (!uc) return;
    uc.clueTurnIndex += 1;
    if (uc.clueTurnIndex >= uc.clueOrder.length) {
      commitClueEntries(room);
      startVotingPhase(room);
    } else {
      scheduleCurrentTurnTimer(room);
    }
  }

  function finalizeSimultaneousClues(room, fromTimeout = false) {
    const uc = room.uc;
    if (!uc || room.phase !== UC_PHASES.UC_CLUE_SIMUL) return;
    bumpStep(room);

    for (const pid of uc.clueOrder) {
      if (!uc.currentClues[pid]) {
        uc.currentClues[pid] = {
          text: '(Hết giờ — bỏ lượt)',
          autoSkipped: true,
          ts: Date.now(),
        };
      }
    }
    const entries = commitClueEntries(room);
    pushLog(
      room,
      fromTimeout
        ? 'Hết giờ! Đã mở toàn bộ gợi ý vòng này.'
        : 'Tất cả đã ghi xong! Mở toàn bộ gợi ý vòng này.',
      'phase',
    );
    pushFx(room, 'UC_CLUES_REVEALED', {
      round: uc.round,
      pkRound: uc.pkRound,
      entries: entries.map((e) => ({ playerId: e.playerId, text: e.text, autoSkipped: e.autoSkipped })),
    });
    startVotingPhase(room);
  }

  function handleSubmitClue(room, playerId, rawText) {
    const uc = room.uc;
    if (!uc) return { ok: false, error: 'Trò chơi chưa bắt đầu.' };
    if (room.phase !== UC_PHASES.UC_CLUE_TURN && room.phase !== UC_PHASES.UC_CLUE_SIMUL) {
      return { ok: false, error: 'Hiện không ở pha ghi gợi ý.' };
    }

    const player = getPlayer(room, playerId);
    if (!player || !player.alive) {
      return { ok: false, error: 'Bạn không thể ghi gợi ý.' };
    }

    if (room.phase === UC_PHASES.UC_CLUE_TURN) {
      const currentSpeakerId = uc.clueOrder[uc.clueTurnIndex];
      if (currentSpeakerId !== playerId) {
        return { ok: false, error: 'Chưa tới lượt ghi gợi ý của bạn.' };
      }
    } else {
      if (!uc.clueOrder.includes(playerId)) {
        return { ok: false, error: 'Chỉ người trong nhóm PK mới ghi thêm gợi ý vòng này.' };
      }
      if (uc.currentClues[playerId]) {
        return { ok: false, error: 'Bạn đã gửi gợi ý vòng này rồi.' };
      }
    }

    const text = String(rawText || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!text) {
      return { ok: false, error: 'Vui lòng nhập gợi ý của bạn.' };
    }

    const secretWord = uc.rolesById[playerId] !== UC_ROLES.DETECTIVE.id ? uc.wordsById[playerId] : null;
    if (secretWord && isWordLeakedInClue(text, secretWord)) {
      return { ok: false, error: 'Gợi ý chứa nguyên từ khóa của bạn! Hãy mô tả khéo hơn.' };
    }

    uc.currentClues[playerId] = {
      text,
      autoSkipped: false,
      ts: Date.now(),
    };

    if (room.phase === UC_PHASES.UC_CLUE_TURN) {
      pushLog(room, `${player.name} gợi ý: "${text}"`, 'clue');
      pushFx(room, 'UC_CLUE_SUBMIT', {
        playerId,
        text,
        autoSkipped: false,
      });
      advanceSequentialClueTurn(room);
    } else {
      pushLog(room, `${player.name} đã chốt gợi ý bí mật.`, 'info');
      const allDone = uc.clueOrder.every((pid) => Boolean(uc.currentClues[pid]));
      if (allDone) {
        finalizeSimultaneousClues(room, false);
      }
    }

    return { ok: true };
  }

  function startVotingPhase(room) {
    const uc = room.uc;
    if (!uc) return;
    room.phase = UC_PHASES.UC_VOTING;
    uc.votes = {};
    uc.voteLockedIds = [];

    const voteMs = getVoteDurationMs(room);
    const label = uc.pkRound > 0 ? `Bỏ phiếu PK #${uc.pkRound}` : `Bỏ phiếu Vòng ${uc.round}`;
    pushLog(room, `${label}: Cả bàn chọn người nghi ngờ để loại.`, 'phase');

    bumpStep(room);
    scheduleStep(room, voteMs, () => {
      resolveVoting(room);
    });
  }

  function getValidVoteCandidates(room) {
    const uc = room.uc;
    const aliveIds = getAliveIds(room);
    if (uc && uc.pkRound > 0) {
      const pkAlive = uc.pkCandidateIds.filter((id) => aliveIds.includes(id));
      if (pkAlive.length > 0) return pkAlive;
    }
    return aliveIds;
  }

  function handleVote(room, playerId, { targetId, lock = false } = {}) {
    const uc = room.uc;
    if (!uc || room.phase !== UC_PHASES.UC_VOTING) {
      return { ok: false, error: 'Hiện không ở pha bỏ phiếu.' };
    }
    const voter = getPlayer(room, playerId);
    if (!voter || !voter.alive) {
      return { ok: false, error: 'Người đã bị loại không được bỏ phiếu.' };
    }

    const candidates = getValidVoteCandidates(room);
    if (!candidates.includes(targetId)) {
      return { ok: false, error: 'Mục tiêu bỏ phiếu không hợp lệ.' };
    }
    if (targetId === playerId) {
      return { ok: false, error: 'Bạn không thể tự bỏ phiếu cho chính mình.' };
    }

    uc.votes[playerId] = targetId;
    if (lock) {
      if (!uc.voteLockedIds.includes(playerId)) {
        uc.voteLockedIds.push(playerId);
      }
    } else {
      uc.voteLockedIds = uc.voteLockedIds.filter((id) => id !== playerId);
    }

    const aliveIds = getAliveIds(room);
    if (aliveIds.every((id) => uc.voteLockedIds.includes(id))) {
      resolveVoting(room);
    }
    return { ok: true };
  }

  function handleHostFinishVote(room, playerId) {
    const uc = room.uc;
    if (!uc || room.phase !== UC_PHASES.UC_VOTING) {
      return { ok: false, error: 'Hiện không ở pha bỏ phiếu.' };
    }
    if (room.hostId !== playerId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có thể chốt phiếu sớm.' };
    }
    resolveVoting(room);
    return { ok: true };
  }

  function resolveVoting(room) {
    const uc = room.uc;
    if (!uc || room.phase !== UC_PHASES.UC_VOTING) return;
    bumpStep(room);

    const aliveIds = getAliveIds(room);
    const candidates = getValidVoteCandidates(room);
    const tally = {};
    for (const cid of candidates) {
      tally[cid] = 0;
    }

    for (const voterId of aliveIds) {
      const targetId = uc.votes[voterId];
      if (targetId && targetId !== voterId && Object.prototype.hasOwnProperty.call(tally, targetId)) {
        tally[targetId] += 1;
      }
    }

    uc.lastTally = tally;
    let maxVotes = 0;
    for (const cid of candidates) {
      if (tally[cid] > maxVotes) maxVotes = tally[cid];
    }

    const topIds = maxVotes === 0 ? candidates.slice() : candidates.filter((cid) => tally[cid] === maxVotes);

    if (topIds.length >= 2) {
      uc.pkRound += 1;
      uc.pkCandidateIds = topIds;
      const names = topIds.map((id) => getPlayer(room, id)?.name || id).join(', ');
      pushLog(
        room,
        `Hòa phiếu (${maxVotes} phiếu): ${names} bước vào Vòng PK #${uc.pkRound} — ghi thêm từ khóa để đấu loại!`,
        'warn',
      );
      pushFx(room, 'UC_PK_START', {
        round: uc.round,
        pkRound: uc.pkRound,
        candidateIds: topIds.slice(),
        tally: { ...tally },
      });
      startCluePhase(room);
      return;
    }

    const victimId = topIds[0];
    const victim = getPlayer(room, victimId);
    if (victim) {
      victim.alive = false;
    }
    if (!uc.eliminatedIds.includes(victimId)) {
      uc.eliminatedIds.push(victimId);
    }

    const victimRole = uc.rolesById[victimId];
    if (uc.revealRoleOnElim) {
      uc.revealedRoles[victimId] = victimRole;
    }

    uc.pkRound = 0;
    uc.pkCandidateIds = [];

    const roleMeta = UC_ROLES[victimRole];
    const revealNote = uc.revealRoleOnElim && roleMeta ? ` (Vai: ${roleMeta.icon} ${roleMeta.name})` : '';
    pushLog(room, `${victim ? victim.name : 'Người chơi'} bị loại với ${maxVotes} phiếu${revealNote}.`, 'elim');
    pushFx(room, 'UC_ELIMINATE', {
      victimId,
      votes: maxVotes,
      revealedRole: uc.revealRoleOnElim ? victimRole : null,
    });

    if (victimRole === UC_ROLES.DETECTIVE.id) {
      startDetectiveGuess(room, victimId, 'ELIMINATED');
      return;
    }

    checkWinOrNextRound(room);
  }

  function pickDetectiveJudgeId(room) {
    const uc = room.uc;
    const hostRole = uc.rolesById[room.hostId];
    if (hostRole === UC_ROLES.CIVILIAN.id) {
      return room.hostId;
    }
    const aliveCiv = room.players.find((p) => p.alive && uc.rolesById[p.id] === UC_ROLES.CIVILIAN.id);
    if (aliveCiv) return aliveCiv.id;
    const anyCiv = room.players.find((p) => uc.rolesById[p.id] === UC_ROLES.CIVILIAN.id);
    return anyCiv ? anyCiv.id : room.hostId;
  }

  function startDetectiveGuess(room, detectiveId, reason) {
    const uc = room.uc;
    if (!uc) return;
    const det = getPlayer(room, detectiveId);
    room.phase = UC_PHASES.UC_DETECTIVE_GUESS;
    uc.detectiveGuess = {
      detectiveId,
      reason, // 'ELIMINATED' | 'FINAL_TWO' | 'VOLUNTARY'
      guessText: null,
    };
    uc.detectiveJudge = null;

    let msg = `${det ? det.name : 'Thám tử'} bị loại! Đang mở cơ hội lật kèo đoán từ khóa Dân thường...`;
    if (reason === 'FINAL_TWO') {
      msg = `Top 2 đối đầu (Gián điệp vs Thám tử)! ${det ? det.name : 'Thám tử'} có 1 cơ hội cuối đoán từ khóa Dân thường!`;
    } else if (reason === 'VOLUNTARY') {
      msg = `⬜ Thám tử ${det ? det.name : ''} chủ động lật bài đoán từ khóa Dân thường ngay lập tức!`;
    }
    pushLog(room, msg, 'phase');
    pushFx(room, 'UC_DETECTIVE_GUESS', { detectiveId, reason });

    bumpStep(room);
    scheduleStep(room, timers.UC_DETECTIVE_GUESS, () => {
      resolveDetectiveFail(room, '(Hết giờ không đoán)');
    });
  }

  function handleDetectiveTriggerGuess(room, playerId) {
    const uc = room.uc;
    if (!uc) return { ok: false, error: 'Trò chơi chưa bắt đầu.' };

    const allowedPhases = [UC_PHASES.UC_CLUE_TURN, UC_PHASES.UC_CLUE_SIMUL, UC_PHASES.UC_VOTING];
    if (!allowedPhases.includes(room.phase)) {
      return { ok: false, error: 'Chỉ có thể chủ động đoán trong lúc ghi gợi ý hoặc bỏ phiếu.' };
    }

    const player = getPlayer(room, playerId);
    if (!player || !player.alive) {
      return { ok: false, error: 'Chỉ Thám tử đang còn sống mới có thể đoán ngay.' };
    }
    if (uc.rolesById[playerId] !== UC_ROLES.DETECTIVE.id) {
      return { ok: false, error: 'Chỉ Thám tử mới có quyền đoán từ khóa.' };
    }

    if (room.phase === UC_PHASES.UC_CLUE_TURN) {
      const spokenEntries = uc.clueOrder
        .filter((pid) => Boolean(uc.currentClues[pid]))
        .map((pid) => {
          const entry = uc.currentClues[pid];
          const p = getPlayer(room, pid);
          return {
            playerId: pid,
            playerName: p ? p.name : 'Người chơi',
            text: entry.text,
            autoSkipped: Boolean(entry.autoSkipped),
            ts: entry.ts,
          };
        });
      if (spokenEntries.length > 0) {
        uc.clueHistory.push({
          round: uc.round,
          pkRound: uc.pkRound,
          clueMode: uc.clueMode,
          entries: spokenEntries,
        });
      }
    }

    uc.currentClues = {};
    uc.votes = {};
    uc.voteLockedIds = [];
    uc.revealedRoles[playerId] = UC_ROLES.DETECTIVE.id;
    startDetectiveGuess(room, playerId, 'VOLUNTARY');
    return { ok: true };
  }

  function handleDetectiveGuess(room, playerId, rawGuess) {
    const uc = room.uc;
    if (!uc || room.phase !== UC_PHASES.UC_DETECTIVE_GUESS || !uc.detectiveGuess) {
      return { ok: false, error: 'Hiện không ở pha Thám tử đoán từ khóa.' };
    }
    if (uc.detectiveGuess.detectiveId !== playerId) {
      return { ok: false, error: 'Chỉ Thám tử đang được gọi mới được đoán từ khóa.' };
    }

    const guessText = String(rawGuess || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    const verdict = evaluateDetectiveGuess(guessText, uc.civilianWord);
    if (verdict === 'EMPTY') {
      return { ok: false, error: 'Vui lòng nhập từ khóa bạn dự đoán.' };
    }

    bumpStep(room);
    uc.detectiveGuess.guessText = guessText;

    if (verdict === 'EXACT_MATCH') {
      finishGame(
        room,
        UC_ROLES.DETECTIVE.id,
        [playerId],
        `Thám tử (${getPlayer(room, playerId)?.name || ''}) đoán chính xác từ khóa "${uc.civilianWord}"!`,
      );
      return { ok: true };
    }

    // Cần Dân thường xác nhận xem có đồng nghĩa / cách gõ gần đúng không
    const judgeId = pickDetectiveJudgeId(room);
    uc.detectiveJudge = {
      detectiveId: playerId,
      judgePlayerId: judgeId,
      guessText,
      reason: uc.detectiveGuess.reason,
    };
    room.phase = UC_PHASES.UC_DETECTIVE_JUDGE;
    const judgePlayer = getPlayer(room, judgeId);
    pushLog(
      room,
      `Thám tử đoán "${guessText}". Chờ Dân thường (${judgePlayer ? judgePlayer.name : ''}) xác nhận đúng nghĩa hay sai.`,
      'warn',
    );

    scheduleStep(room, timers.UC_DETECTIVE_JUDGE, () => {
      resolveDetectiveFail(room, guessText);
    });

    return { ok: true };
  }

  function handleDetectiveJudge(room, playerId, approve) {
    const uc = room.uc;
    if (!uc || room.phase !== UC_PHASES.UC_DETECTIVE_JUDGE || !uc.detectiveJudge) {
      return { ok: false, error: 'Hiện không ở pha chấm đoán Thám tử.' };
    }
    if (uc.detectiveJudge.judgePlayerId !== playerId) {
      return { ok: false, error: 'Chỉ người được chỉ định thuộc phe Dân thường mới được xác nhận.' };
    }

    bumpStep(room);
    const { detectiveId, guessText } = uc.detectiveJudge;
    if (approve === true) {
      finishGame(
        room,
        UC_ROLES.DETECTIVE.id,
        [detectiveId],
        `Thám tử (${getPlayer(room, detectiveId)?.name || ''}) đoán trúng nghĩa "${guessText}" (Từ khóa: ${uc.civilianWord})!`,
      );
      return { ok: true };
    }

    resolveDetectiveFail(room, guessText);
    return { ok: true };
  }

  function resolveDetectiveFail(room, guessText) {
    const uc = room.uc;
    if (!uc) return;
    const info = uc.detectiveJudge || uc.detectiveGuess;
    const detName = getPlayer(room, info?.detectiveId)?.name || 'Thám tử';
    const reason = info?.reason || 'ELIMINATED';

    uc.detectiveGuess = null;
    uc.detectiveJudge = null;
    pushLog(room, `${detName} đoán "${guessText}" — KHÔNG chính xác!`, 'elim');

    if (reason === 'FINAL_TWO') {
      const spyIds = getAlivePlayers(room)
        .filter((p) => uc.rolesById[p.id] === UC_ROLES.SPY.id)
        .map((p) => p.id);
      finishGame(
        room,
        UC_ROLES.SPY.id,
        spyIds,
        'Thám tử đoán trật ở vòng đối đầu Top 2 — Gián điệp lật kèo chiến thắng!',
      );
      return;
    }

    if (reason === 'VOLUNTARY' && info?.detectiveId) {
      const det = getPlayer(room, info.detectiveId);
      if (det && det.alive) {
        det.alive = false;
        if (!uc.eliminatedIds.includes(det.id)) {
          uc.eliminatedIds.push(det.id);
        }
        uc.revealedRoles[det.id] = UC_ROLES.DETECTIVE.id;
        uc.pkRound = 0;
        uc.pkCandidateIds = [];
        pushLog(room, `${det.name} (Thám tử) đoán sai và bị loại ngay lập tức!`, 'elim');
        pushFx(room, 'UC_ELIMINATE', {
          victimId: det.id,
          votes: 0,
          revealedRole: UC_ROLES.DETECTIVE.id,
        });
      }
    }

    checkWinOrNextRound(room);
  }

  function checkWinOrNextRound(room) {
    const uc = room.uc;
    if (!uc) return;

    const alive = getAlivePlayers(room);
    const aliveCivs = alive.filter((p) => uc.rolesById[p.id] === UC_ROLES.CIVILIAN.id);
    const aliveSpies = alive.filter((p) => uc.rolesById[p.id] === UC_ROLES.SPY.id);
    const aliveDets = alive.filter((p) => uc.rolesById[p.id] === UC_ROLES.DETECTIVE.id);

    // Trường hợp đặc biệt Top 2: 1 Gián điệp + 1 Thám tử + 0 Dân thường
    if (aliveCivs.length === 0 && aliveSpies.length === 1 && aliveDets.length === 1) {
      startDetectiveGuess(room, aliveDets[0].id, 'FINAL_TWO');
      return;
    }

    // 1. Gián điệp thắng khi số Gián điệp >= tổng số người còn lại
    if (aliveSpies.length > 0 && aliveSpies.length >= aliveCivs.length + aliveDets.length) {
      const allSpyIds = room.players
        .filter((p) => uc.rolesById[p.id] === UC_ROLES.SPY.id)
        .map((p) => p.id);
      finishGame(
        room,
        UC_ROLES.SPY.id,
        allSpyIds,
        'Phe Gián điệp đã cân bằng hoặc áp đảo số người còn lại!',
      );
      return;
    }

    // 2. Dân thường thắng khi loại hết cả Gián điệp và Thám tử
    if (aliveSpies.length === 0 && aliveDets.length === 0) {
      const allCivIds = room.players
        .filter((p) => uc.rolesById[p.id] === UC_ROLES.CIVILIAN.id)
        .map((p) => p.id);
      finishGame(
        room,
        UC_ROLES.CIVILIAN.id,
        allCivIds,
        'Tất cả Gián điệp và Thám tử đã bị loại! Phe Dân thường chiến thắng!',
      );
      return;
    }

    // 3. Thám tử thắng nếu sống sót tới Top 2 cùng 1 Dân thường (không còn Gián điệp)
    if (alive.length <= 2 && aliveDets.length >= 1 && aliveSpies.length === 0) {
      finishGame(
        room,
        UC_ROLES.DETECTIVE.id,
        aliveDets.map((p) => p.id),
        'Thám tử đã ẩn mình sống sót đến Top 2 cuối cùng!',
      );
      return;
    }

    // Tiếp tục vòng mới
    uc.round += 1;
    uc.pkRound = 0;
    uc.pkCandidateIds = [];
    uc.votes = {};
    uc.voteLockedIds = [];
    startCluePhase(room);
  }

  function finishGame(room, winnerTeam, winningPlayerIds, winReason) {
    const uc = room.uc;
    if (!uc) return;
    bumpStep(room);
    room.phase = UC_PHASES.GAME_OVER;
    uc.winnerTeam = winnerTeam;
    uc.winningPlayerIds = winningPlayerIds.slice();
    uc.winReason = winReason;
    uc.detectiveGuess = null;
    uc.detectiveJudge = null;

    for (const p of room.players) {
      uc.revealedRoles[p.id] = uc.rolesById[p.id];
    }

    pushLog(room, `🏁 KẾT THÚC: ${winReason}`, 'win');
    pushFx(room, 'UC_GAME_OVER', {
      winnerTeam,
      winningPlayerIds: uc.winningPlayerIds.slice(),
      civilianWord: uc.civilianWord,
      spyWord: uc.spyWord,
      detectiveWord: uc.detectiveWord,
    });
  }

  function handleChat(room, playerId, { channel = 'table', text: rawText } = {}) {
    const uc = room.uc;
    if (!uc) return { ok: false, error: 'Trò chơi chưa bắt đầu.' };
    const player = getPlayer(room, playerId);
    if (!player) return { ok: false, error: 'Người chơi không tồn tại.' };

    const targetChannel = channel === 'dead' ? 'dead' : 'table';
    const isGameOver = room.phase === UC_PHASES.GAME_OVER;

    if (targetChannel === 'dead') {
      if (player.alive && !isGameOver) {
        return { ok: false, error: 'Chỉ người đã bị loại mới dùng kênh khán giả.' };
      }
    } else if (!player.alive && !isGameOver) {
      return { ok: false, error: 'Bạn đã bị loại — hãy dùng kênh khán giả.' };
    }

    const text = String(rawText || '').trim().slice(0, 300);
    if (!text) return { ok: false, error: 'Tin nhắn trống.' };

    if (!isGameOver && targetChannel === 'table') {
      const secretWord = uc.rolesById[playerId] !== UC_ROLES.DETECTIVE.id ? uc.wordsById[playerId] : null;
      if (secretWord && isWordLeakedInClue(text, secretWord)) {
        return { ok: false, error: 'Không được nhắn nguyên từ khóa của bạn vào khung chat!' };
      }
    }

    pushChatMessage(room, {
      channel: targetChannel,
      senderId: playerId,
      senderName: player.name,
      text,
    });
    return { ok: true };
  }

  function handleReaction(room, playerId, targetId, reaction) {
    const uc = room.uc;
    if (!uc) return { ok: false, error: 'Trò chơi chưa bắt đầu.' };
    const player = getPlayer(room, playerId);
    if (!player || !player.alive) {
      return { ok: false, error: 'Chỉ người đang còn sống mới gửi biểu cảm.' };
    }
    if (!Object.values(UC_REACTIONS).includes(reaction)) {
      return { ok: false, error: 'Biểu cảm không hợp lệ.' };
    }
    const target = getPlayer(room, targetId);
    if (!target) {
      return { ok: false, error: 'Mục tiêu không tồn tại.' };
    }
    if (targetId === playerId) {
      return { ok: false, error: 'Không thể gửi biểu cảm cho chính mình.' };
    }

    const now = Date.now();
    const lastTs = uc._reactionCooldown[playerId] || 0;
    if (now - lastTs < UC_REACTION_COOLDOWN_MS) {
      return { ok: false, error: 'Bạn thao tác quá nhanh, vui lòng chờ giây lát.' };
    }
    uc._reactionCooldown[playerId] = now;
    uc.reactions[targetId] = { fromId: playerId, targetId, reaction, ts: now };
    pushFx(room, 'SEAT_REACTION', { fromId: playerId, toId: targetId, reaction });
    return { ok: true };
  }

  function restartToLobby(room, requesterId) {
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được mở ván mới.' };
    }
    clearRoomTimer(room);
    clearFxEvents(room, '_ucFxEvents');
    room.uc = null;
    room.phase = 'LOBBY';
    room.players.forEach((p) => {
      p.alive = true;
    });
    syncConfigForPlayerCount(room);
    return { ok: true };
  }

  function sanitizeStateForPlayer(room, viewerPlayerId) {
    const uc = room.uc;
    const viewer = getPlayer(room, viewerPlayerId);
    const isGameOver = room.phase === UC_PHASES.GAME_OVER;
    const viewerRole = uc.rolesById[viewerPlayerId] || null;
    const canViewerSeeOwnRole =
      isGameOver || viewerRole === UC_ROLES.DETECTIVE.id || (viewer && !viewer.alive && uc.revealRoleOnElim);

    const activeSpeakerId =
      room.phase === UC_PHASES.UC_CLUE_TURN ? uc.clueOrder[uc.clueTurnIndex] || null : null;

    const voteCounts = {};
    const validCandidates = room.phase === UC_PHASES.UC_VOTING ? getValidVoteCandidates(room) : [];
    for (const cid of validCandidates) voteCounts[cid] = 0;
    for (const voterId of Object.keys(uc.votes)) {
      const targetId = uc.votes[voterId];
      if (targetId && Object.prototype.hasOwnProperty.call(voteCounts, targetId)) {
        voteCounts[targetId] += 1;
      }
    }

    const playersView = room.players.map((p) => {
      const isSelf = p.id === viewerPlayerId;
      const role = uc.rolesById[p.id];
      let revealedRole = null;
      if (
        isGameOver ||
        uc.revealedRoles[p.id] ||
        (!p.alive && uc.revealRoleOnElim) ||
        (isSelf && role === UC_ROLES.DETECTIVE.id)
      ) {
        revealedRole = role;
      }

      let currentClue = null;
      let hasSubmittedClue = false;
      const entry = uc.currentClues[p.id];
      if (entry) {
        hasSubmittedClue = true;
        if (room.phase !== UC_PHASES.UC_CLUE_SIMUL || isSelf) {
          currentClue = { text: entry.text, autoSkipped: Boolean(entry.autoSkipped) };
        }
      }

      return {
        id: p.id,
        name: p.name,
        alive: p.alive,
        connected: p.connected,
        isHost: p.id === room.hostId,
        isSelf,
        revealedRole,
        revealedWord: isGameOver ? uc.wordsById[p.id] : undefined,
        isPkCandidate: uc.pkRound > 0 && uc.pkCandidateIds.includes(p.id),
        hasSubmittedClue,
        currentClue,
        voteLocked: uc.voteLockedIds.includes(p.id),
        votesReceived: room.phase === UC_PHASES.UC_VOTING ? voteCounts[p.id] || 0 : 0,
        lastReaction: uc.reactions[p.id] || null,
      };
    });

    const viewerDead = Boolean(viewer && !viewer.alive);
    const canSeeDeadChat = viewerDead || isGameOver;

    let detectiveJudgeView = null;
    if (uc.detectiveJudge) {
      const canJudge = viewerPlayerId === uc.detectiveJudge.judgePlayerId;
      detectiveJudgeView = {
        detectiveId: uc.detectiveJudge.detectiveId,
        judgePlayerId: uc.detectiveJudge.judgePlayerId,
        guessText: uc.detectiveJudge.guessText,
        reason: uc.detectiveJudge.reason,
        civilianWord: canJudge || isGameOver ? uc.civilianWord : null,
      };
    }

    return {
      gameType: 'undercover',
      code: room.code,
      hostId: room.hostId,
      myPlayerId: viewerPlayerId,
      phase: room.phase,
      round: uc.round,
      pkRound: uc.pkRound,
      pkCandidateIds: uc.pkCandidateIds.slice(),
      clueMode: uc.clueMode,
      detectiveMode: uc.detectiveMode,
      clueDurationSec: uc.clueDurationSec,
      voteDurationSec: uc.voteDurationSec,
      revealRoleOnElim: uc.revealRoleOnElim,
      topic: {
        id: uc.topicId,
        name: uc.topicName,
        icon: uc.topicIcon,
      },
      myInfo: {
        alive: viewer ? viewer.alive : true,
        myRole: canViewerSeeOwnRole ? viewerRole : null,
        isDetective: viewerRole === UC_ROLES.DETECTIVE.id,
        canVoluntaryGuess: Boolean(
          viewer &&
            viewer.alive &&
            viewerRole === UC_ROLES.DETECTIVE.id &&
            (room.phase === UC_PHASES.UC_CLUE_TURN ||
              room.phase === UC_PHASES.UC_CLUE_SIMUL ||
              room.phase === UC_PHASES.UC_VOTING),
        ),
        myWord: uc.wordsById[viewerPlayerId] ?? null,
        readyForClues: uc.readyIds.includes(viewerPlayerId),
        myVote: uc.votes[viewerPlayerId] || null,
        myVoteLocked: uc.voteLockedIds.includes(viewerPlayerId),
      },
      readyIds: uc.readyIds.slice(),
      clueOrder: uc.clueOrder.slice(),
      clueTurnIndex: uc.clueTurnIndex,
      activeSpeakerId,
      clueHistory: uc.clueHistory.slice(),
      validVoteCandidates: validCandidates,
      lastTally: uc.lastTally,
      detectiveGuess: uc.detectiveGuess ? { ...uc.detectiveGuess } : null,
      detectiveJudge: detectiveJudgeView,
      winnerTeam: uc.winnerTeam,
      winningPlayerIds: uc.winningPlayerIds.slice(),
      winReason: uc.winReason,
      revealedWords: isGameOver
        ? {
            civilianWord: uc.civilianWord,
            spyWord: uc.spyWord,
            detectiveWord: uc.detectiveWord,
          }
        : null,
      players: playersView,
      chat: {
        tableMessages: uc.tableChat.slice(-80),
        deadMessages: canSeeDeadChat ? uc.deadChat.slice(-80) : [],
        canSendTable: Boolean((viewer && viewer.alive) || isGameOver),
        canSendDead: Boolean(canSeeDeadChat && !isGameOver),
      },
      canReact: Boolean(viewer && viewer.alive && !isGameOver),
      logs: uc.logs.slice(0, 40),
      fxEvents: snapshotFxEvents(room, '_ucFxEvents'),
      timerEndsAt: uc.timerEndsAt,
      serverNow: Date.now(),
    };
  }

  return {
    destroyRoom,
    syncConfigForPlayerCount,
    buildLobbyConfigView,
    updateConfig,
    startGame,
    restartToLobby,
    handleReady,
    handleSkipReveal,
    handleSubmitClue,
    handleVote,
    handleHostFinishVote,
    handleDetectiveTriggerGuess,
    handleDetectiveGuess,
    handleDetectiveJudge,
    handleChat,
    handleReaction,
    sanitizeStateForPlayer,
  };
}

module.exports = { createUndercoverEngine };
