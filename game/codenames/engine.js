'use strict';

const {
  CN_LIMITS,
  CN_TEAMS,
  CN_ROLES,
  CN_CARD_TYPES,
  CN_CARD_ART,
  CN_LANGUAGE_MODES,
  CN_PHASES,
  CN_PHASE_DURATIONS_MS,
  CN_BOARD_PRESETS,
  CN_ALLOWED_BOARD_SIZES,
  CN_ALLOWED_CLUE_CHAR_LIMITS,
  CN_ALLOWED_TIMERS,
  CN_REACTIONS,
  getBoardPreset,
  createDefaultCNConfig,
  getCardArtUrl,
  syncTeamAssignments,
  randomizeTeamAssignments,
  determineStartingTeam,
  validateCNConfig,
  validateClueWord,
  sanitizeConfigPatch,
} = require('./rules');
const {
  CN_LEVELS,
  getTopicMetadata,
  getTotalWordCount,
  pickBoardWords,
} = require('./words');
const {
  initFxState,
  pushFxEvent,
  snapshotFxEvents,
} = require('../fxQueue');

const CN_REACTION_COOLDOWN_MS = 2000;

function shuffle(arr, rng = Math.random) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function createCodenamesEngine(onStateChange = () => {}, timersOverride = {}) {
  function getPlayer(room, playerId) {
    return room.players.find((p) => p.id === playerId) || null;
  }

  function clearRoomTimer(room) {
    if (room.cn && room.cn._timerHandle) {
      clearTimeout(room.cn._timerHandle);
      room.cn._timerHandle = null;
    }
  }

  function destroyRoom(room) {
    clearRoomTimer(room);
  }

  function bumpStep(room) {
    if (!room.cn) return 0;
    room.cn._stepSeq += 1;
    clearRoomTimer(room);
    room.cn.timerEndsAt = null;
    return room.cn._stepSeq;
  }

  function getClueDurationMs(room) {
    if (timersOverride.CN_CLUE !== undefined) return timersOverride.CN_CLUE;
    const sec = room.cn?.configSnapshot?.clueTimerSec ?? room.cnConfig?.clueTimerSec ?? 90;
    return sec > 0 ? sec * 1000 : 0;
  }

  function getGuessDurationMs(room) {
    if (timersOverride.CN_GUESS !== undefined) return timersOverride.CN_GUESS;
    const sec = room.cn?.configSnapshot?.guessTimerSec ?? room.cnConfig?.guessTimerSec ?? 90;
    return sec > 0 ? sec * 1000 : 0;
  }

  function scheduleStep(room, durationMs, fn) {
    const cn = room.cn;
    if (!cn) return;
    if (!durationMs || durationMs <= 0) {
      cn.timerEndsAt = null;
      return;
    }
    const seq = cn._stepSeq;
    cn.timerEndsAt = Date.now() + durationMs;
    cn._timerHandle = setTimeout(() => {
      if (!room.cn || room.cn._stepSeq !== seq) return;
      cn._timerHandle = null;
      fn();
      onStateChange(room);
    }, durationMs);
  }

  function pushLog(room, text, type = 'info') {
    if (!room.cn) return;
    room.cn._logSeq += 1;
    room.cn.logs.unshift({
      seq: room.cn._logSeq,
      ts: Date.now(),
      type,
      text,
    });
    if (room.cn.logs.length > 60) {
      room.cn.logs.length = 60;
    }
  }

  function emitFx(room, type, payload = {}) {
    if (!room.cn) return null;
    const ev = pushFxEvent(room.cn, type, payload);
    room._cnFxSeq = room.cn._fxSeq;
    return ev;
  }

  function otherTeamOf(team) {
    return team === CN_TEAMS.RED ? CN_TEAMS.BLUE : CN_TEAMS.RED;
  }

  function teamNameVi(team) {
    return team === CN_TEAMS.RED ? 'Đội Đỏ' : 'Đội Xanh';
  }

  function ensureConfig(room) {
    if (!room.cnConfig || typeof room.cnConfig !== 'object') {
      room.cnConfig = createDefaultCNConfig();
    }
    syncTeamAssignments(room.players, room.cnConfig);
    return room.cnConfig;
  }

  function syncConfigForPlayerCount(room) {
    ensureConfig(room);
  }

  function buildLobbyConfigView(room) {
    const cfg = ensureConfig(room);
    const validation = validateCNConfig(room.players.length, cfg, room.players);
    return {
      ...cfg,
      assignments: { ...cfg.assignments },
      topicsList: getTopicMetadata(),
      levelsList: CN_LEVELS,
      totalWords: getTotalWordCount(),
      boardPresets: CN_BOARD_PRESETS,
      allowedBoardSizes: CN_ALLOWED_BOARD_SIZES,
      allowedClueCharLimits: CN_ALLOWED_CLUE_CHAR_LIMITS,
      allowedTimers: CN_ALLOWED_TIMERS,
      cardArt: CN_CARD_ART,
      validation,
    };
  }

  function updateConfig(room, requesterId, patch = {}) {
    if (room.phase !== CN_PHASES.LOBBY) {
      return { ok: false, error: 'Chỉ chỉnh cấu hình được khi đang ở sảnh chờ.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được chỉnh cấu hình.' };
    }
    const cfg = ensureConfig(room);
    room.cnConfig = sanitizeConfigPatch(cfg, patch);
    syncTeamAssignments(room.players, room.cnConfig);
    return { ok: true };
  }

  function handlePickSeat(room, playerId, payload = {}) {
    if (room.phase !== CN_PHASES.LOBBY) {
      return { ok: false, error: 'Chỉ đổi đội khi đang ở sảnh chờ.' };
    }
    const cfg = ensureConfig(room);
    const targetId = payload.targetPlayerId || playerId;
    if (targetId !== playerId && room.hostId !== playerId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được xếp đội cho người khác.' };
    }
    const targetPlayer = getPlayer(room, targetId);
    if (!targetPlayer) {
      return { ok: false, error: 'Không tìm thấy người chơi này.' };
    }

    const current = cfg.assignments[targetId] || {
      team: CN_TEAMS.RED,
      role: CN_ROLES.OPERATIVE,
    };

    const nextTeam = payload.team || current.team;
    if (nextTeam !== CN_TEAMS.RED && nextTeam !== CN_TEAMS.BLUE) {
      return { ok: false, error: 'Đội không hợp lệ.' };
    }

    const nextRole = payload.role || current.role;
    if (nextRole !== CN_ROLES.SPYMASTER && nextRole !== CN_ROLES.OPERATIVE) {
      return { ok: false, error: 'Vai trò không hợp lệ.' };
    }

    if (nextRole === CN_ROLES.SPYMASTER) {
      // Nhường ghế Đội trưởng của đội đích
      for (const p of room.players) {
        if (p.id !== targetId && cfg.assignments[p.id]?.team === nextTeam) {
          cfg.assignments[p.id].role = CN_ROLES.OPERATIVE;
        }
      }
    } else if (current.team === nextTeam && current.role === CN_ROLES.SPYMASTER) {
      // Nếu Đội trưởng chủ động nhường sang Điệp viên, chọn 1 đồng đội khác lên làm Đội trưởng
      const teammate = room.players.find(
        (p) => p.id !== targetId && cfg.assignments[p.id]?.team === nextTeam,
      );
      if (teammate) {
        cfg.assignments[teammate.id].role = CN_ROLES.SPYMASTER;
      }
    }

    cfg.assignments[targetId] = { team: nextTeam, role: nextRole };
    syncTeamAssignments(room.players, cfg);
    return { ok: true };
  }

  function handleRandomizeTeams(room, requesterId) {
    if (room.phase !== CN_PHASES.LOBBY) {
      return { ok: false, error: 'Chỉ chia đội ngẫu nhiên ở sảnh chờ.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được chia đội ngẫu nhiên.' };
    }
    const cfg = ensureConfig(room);
    cfg.assignments = randomizeTeamAssignments(room.players);
    syncTeamAssignments(room.players, cfg);
    return { ok: true };
  }

  function beginClueTurn(room) {
    const cn = room.cn;
    if (!cn) return;
    bumpStep(room);
    room.phase = CN_PHASES.CN_CLUE;
    cn.currentClue = null;
    for (const card of cn.board) {
      card.marks = [];
    }
    const durMs = getClueDurationMs(room);
    scheduleStep(room, durMs, () => {
      if (!room.cn || room.phase !== CN_PHASES.CN_CLUE) return;
      const timedOutTeam = room.cn.currentTeam;
      pushLog(room, `⏱️ ${teamNameVi(timedOutTeam)} hết giờ ra gợi ý — chuyển lượt!`, 'warn');
      room.cn.currentTeam = otherTeamOf(timedOutTeam);
      room.cn.turnNumber += 1;
      emitFx(room, 'CN_TURN_END', {
        fromTeam: timedOutTeam,
        toTeam: room.cn.currentTeam,
        reason: 'CLUE_TIMEOUT',
      });
      beginClueTurn(room);
    });
  }

  function finishGame(room, winnerTeam, winReason) {
    const cn = room.cn;
    if (!cn) return;
    bumpStep(room);
    room.phase = CN_PHASES.GAME_OVER;
    cn.winnerTeam = winnerTeam;
    cn.winReason = winReason;
    for (const card of cn.board) {
      card.marks = [];
    }

    const reasonText =
      winReason === 'ASSASSIN'
        ? `💀 Chạm trúng Sát Thủ! ${teamNameVi(winnerTeam)} giành chiến thắng!`
        : winReason === 'OPPONENT_COMPLETED'
          ? `🎯 Mở giúp ô cuối cùng của đối thủ! ${teamNameVi(winnerTeam)} chiến thắng!`
          : `🏆 ${teamNameVi(winnerTeam)} đã tìm đủ toàn bộ điệp viên của mình!`;

    pushLog(room, reasonText, 'win');
    emitFx(room, 'CN_GAME_OVER', {
      winnerTeam,
      winReason,
      winningPlayerIds: room.players
        .filter((p) => cn.teamsById[p.id] === winnerTeam)
        .map((p) => p.id),
    });
  }

  function advanceTurn(room, reason = 'DONE') {
    const cn = room.cn;
    if (!cn) return;
    const fromTeam = cn.currentTeam;
    cn.currentTeam = otherTeamOf(fromTeam);
    cn.turnNumber += 1;
    emitFx(room, 'CN_TURN_END', {
      fromTeam,
      toTeam: cn.currentTeam,
      reason,
    });
    beginClueTurn(room);
  }

  function startGame(room, requesterId) {
    if (room.phase !== CN_PHASES.LOBBY) {
      return { ok: false, error: 'Ván đấu đang diễn ra.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có thể bắt đầu ván.' };
    }

    const cfg = ensureConfig(room);
    const validation = validateCNConfig(room.players.length, cfg, room.players);
    if (!validation.ok) {
      return { ok: false, error: validation.error };
    }

    if (!(room.cnUsedWords instanceof Set)) {
      room.cnUsedWords = new Set();
    }

    const teamsById = {};
    const rolesById = {};
    for (const p of room.players) {
      const seat = cfg.assignments[p.id];
      teamsById[p.id] = seat.team;
      rolesById[p.id] = seat.role;
      p.alive = true;
    }

    const startingTeam = determineStartingTeam(validation.redCount, validation.blueCount);
    const secondTeam = otherTeamOf(startingTeam);
    const preset = getBoardPreset(cfg.boardSize);

    const colorDeck = shuffle([
      ...Array(preset.firstTeam).fill(startingTeam),
      ...Array(preset.secondTeam).fill(secondTeam),
      ...Array(preset.neutral).fill(CN_CARD_TYPES.NEUTRAL),
      ...Array(preset.assassin).fill(CN_CARD_TYPES.ASSASSIN),
    ]);

    const pickedWords = pickBoardWords(cfg.topics, cfg.level, room.cnUsedWords, preset.totalCards);
    const enMixedCount = Math.ceil(preset.totalCards / 2);
    const viMixedCount = preset.totalCards - enMixedCount;
    const langSlots =
      cfg.languageMode === CN_LANGUAGE_MODES.MIXED
        ? shuffle([...Array(enMixedCount).fill('en'), ...Array(viMixedCount).fill('vi')])
        : cfg.languageMode === CN_LANGUAGE_MODES.VI
          ? Array(preset.totalCards).fill('vi')
          : Array(preset.totalCards).fill('en');

    const artCounters = {
      [CN_CARD_TYPES.RED]: 0,
      [CN_CARD_TYPES.BLUE]: 0,
      [CN_CARD_TYPES.NEUTRAL]: 0,
      [CN_CARD_TYPES.ASSASSIN]: 0,
    };

    const board = pickedWords.map((w, index) => {
      const color = colorDeck[index];
      const variant = artCounters[color] || 0;
      artCounters[color] = variant + 1;
      return {
        index,
        en: w.en,
        ipa: w.ipa,
        pos: w.pos,
        vi: w.vi,
        example: w.example,
        topic: w.topic,
        topicName: w.topicName,
        topicIcon: w.topicIcon,
        level: w.level,
        displayLang: langSlots[index],
        color,
        artUrl: getCardArtUrl(color, variant),
        revealed: false,
        revealedBy: null,
        revealedTurn: null,
        marks: [],
      };
    });

    const redTotal = startingTeam === CN_TEAMS.RED ? preset.firstTeam : preset.secondTeam;
    const blueTotal = startingTeam === CN_TEAMS.BLUE ? preset.firstTeam : preset.secondTeam;

    room.cn = {
      _stepSeq: 0,
      _timerHandle: null,
      _logSeq: 0,
      _chatSeq: 0,
      _fxSeq: Number.isInteger(room._cnFxSeq) ? room._cnFxSeq : 0,
      fxEvents: [],
      configSnapshot: {
        boardSize: preset.size,
        totalCards: preset.totalCards,
        assassinCount: preset.assassin,
        clueCharLimit: cfg.clueCharLimit || 30,
        languageMode: cfg.languageMode,
        meaningAssist: cfg.meaningAssist,
        topics: cfg.topics.slice(),
        level: cfg.level,
        clueTimerSec: cfg.clueTimerSec,
        guessTimerSec: cfg.guessTimerSec,
      },
      startingTeam,
      currentTeam: startingTeam,
      turnNumber: 1,
      teamsById,
      rolesById,
      board,
      totalTargets: {
        [CN_TEAMS.RED]: redTotal,
        [CN_TEAMS.BLUE]: blueTotal,
      },
      remaining: {
        [CN_TEAMS.RED]: redTotal,
        [CN_TEAMS.BLUE]: blueTotal,
      },
      currentClue: null,
      clueHistory: [],
      logs: [],
      chat: {
        all: [],
        [CN_TEAMS.RED]: [],
        [CN_TEAMS.BLUE]: [],
      },
      winnerTeam: null,
      winReason: null,
      reactionCooldowns: {},
      timerEndsAt: null,
    };

    initFxState(room.cn);
    room.cn._fxSeq = Number.isInteger(room._cnFxSeq) ? room._cnFxSeq : 0;

    pushLog(
      room,
      `🔤 Ván Codenames ${preset.size}×${preset.size} bắt đầu! ${teamNameVi(startingTeam)} đi trước (tìm ${preset.firstTeam} từ • ${preset.assassin} Sát thủ).`,
      'start',
    );
    emitFx(room, 'CN_GAME_START', {
      startingTeam,
      firstTarget: preset.firstTeam,
      boardSize: preset.size,
      assassinCount: preset.assassin,
      languageMode: cfg.languageMode,
      level: cfg.level,
    });

    beginClueTurn(room);
    return { ok: true };
  }

  function handleGiveClue(room, playerId, payload = {}) {
    if (room.phase !== CN_PHASES.CN_CLUE || !room.cn) {
      return { ok: false, error: 'Hiện chưa phải pha ra gợi ý.' };
    }
    const cn = room.cn;
    if (cn.teamsById[playerId] !== cn.currentTeam || cn.rolesById[playerId] !== CN_ROLES.SPYMASTER) {
      return { ok: false, error: 'Chỉ Đội trưởng của đội đang đi lượt mới được ra gợi ý.' };
    }

    const wordCheck = validateClueWord(payload.word, cn.board, {
      maxChars: cn.configSnapshot?.clueCharLimit,
    });
    if (!wordCheck.ok) {
      return { ok: false, error: wordCheck.error };
    }

    const maxCount = getBoardPreset(cn.configSnapshot?.boardSize).firstTeam;
    const rawCount = payload.count;
    let parsedCount = null;
    let isUnlimited = false;
    let guessesAllowed = null;

    if (
      rawCount === 'INFINITY' ||
      rawCount === 'UNLIMITED' ||
      rawCount === Infinity ||
      String(rawCount).toUpperCase() === 'INFINITY' ||
      rawCount === '∞'
    ) {
      parsedCount = 'INFINITY';
      isUnlimited = true;
      guessesAllowed = null;
    } else {
      const n = Number(rawCount);
      if (!Number.isInteger(n) || n < 0 || n > maxCount) {
        return { ok: false, error: `Số lượng từ gợi ý phải từ 0 đến ${maxCount} hoặc ∞.` };
      }
      parsedCount = n;
      if (n === 0) {
        isUnlimited = true;
        guessesAllowed = null;
      } else {
        isUnlimited = false;
        guessesAllowed = n + 1;
      }
    }

    const clueObj = {
      turn: cn.turnNumber,
      team: cn.currentTeam,
      word: wordCheck.cleanWord,
      count: parsedCount,
      isUnlimited,
      spymasterId: playerId,
      guessesUsed: 0,
      guessesAllowed,
    };

    cn.currentClue = clueObj;
    cn.clueHistory.push({
      turn: cn.turnNumber,
      team: cn.currentTeam,
      word: wordCheck.cleanWord,
      count: parsedCount,
      isUnlimited,
      spymasterId: playerId,
      guesses: [],
    });

    for (const card of cn.board) {
      card.marks = [];
    }

    const countText = parsedCount === 'INFINITY' ? '∞' : String(parsedCount);
    const spymasterName = getPlayer(room, playerId)?.name || 'Đội trưởng';
    pushLog(
      room,
      `🧭 ${teamNameVi(cn.currentTeam)} (${spymasterName}) gợi ý: "${wordCheck.cleanWord}" — ${countText}`,
      'clue',
    );
    cn._chatSeq += 1;
    cn.chat.all.push({
      seq: cn._chatSeq,
      ts: Date.now(),
      senderId: playerId,
      senderName: spymasterName,
      team: cn.currentTeam,
      role: CN_ROLES.SPYMASTER,
      channel: 'all',
      isClue: true,
      clueWord: wordCheck.cleanWord,
      clueCount: parsedCount,
      text: `🧭 Gợi ý: "${wordCheck.cleanWord}" — ${countText}`,
    });
    if (cn.chat.all.length > 80) {
      cn.chat.all.splice(0, cn.chat.all.length - 80);
    }
    emitFx(room, 'CN_CLUE_GIVEN', {
      team: cn.currentTeam,
      spymasterId: playerId,
      word: wordCheck.cleanWord,
      count: parsedCount,
    });

    bumpStep(room);
    room.phase = CN_PHASES.CN_GUESS;
    const guessMs = getGuessDurationMs(room);
    scheduleStep(room, guessMs, () => {
      if (!room.cn || room.phase !== CN_PHASES.CN_GUESS) return;
      const timedOutTeam = room.cn.currentTeam;
      pushLog(room, `⏱️ ${teamNameVi(timedOutTeam)} hết giờ đoán từ — chuyển lượt!`, 'warn');
      advanceTurn(room, 'GUESS_TIMEOUT');
    });

    return { ok: true };
  }

  function handleMarkCard(room, playerId, payload = {}) {
    if (room.phase !== CN_PHASES.CN_GUESS || !room.cn) {
      return { ok: false, error: 'Chỉ đánh dấu nháp khi đội đang đoán từ.' };
    }
    const cn = room.cn;
    if (cn.teamsById[playerId] !== cn.currentTeam || cn.rolesById[playerId] !== CN_ROLES.OPERATIVE) {
      return { ok: false, error: 'Chỉ Điệp viên của đội đang đi lượt mới được đánh dấu thẻ.' };
    }
    const idx = Number(payload.cardIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx >= cn.board.length) {
      return { ok: false, error: 'Vị trí thẻ không hợp lệ.' };
    }
    const card = cn.board[idx];
    if (card.revealed) {
      return { ok: false, error: 'Thẻ này đã được lật rồi.' };
    }

    if (card.marks.includes(playerId)) {
      card.marks = card.marks.filter((id) => id !== playerId);
    } else {
      card.marks.push(playerId);
    }
    return { ok: true };
  }

  function handleRevealCard(room, playerId, payload = {}) {
    if (room.phase !== CN_PHASES.CN_GUESS || !room.cn) {
      return { ok: false, error: 'Hiện chưa phải pha mở thẻ.' };
    }
    const cn = room.cn;
    if (cn.teamsById[playerId] !== cn.currentTeam || cn.rolesById[playerId] !== CN_ROLES.OPERATIVE) {
      return { ok: false, error: 'Chỉ Điệp viên của đội đang đi lượt mới được mở thẻ.' };
    }
    const idx = Number(payload.cardIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx >= cn.board.length) {
      return { ok: false, error: 'Vị trí thẻ không hợp lệ.' };
    }
    const card = cn.board[idx];
    if (card.revealed) {
      return { ok: false, error: 'Thẻ này đã được lật rồi.' };
    }

    card.revealed = true;
    card.revealedBy = playerId;
    card.revealedTurn = cn.turnNumber;
    card.marks = [];

    const playerName = getPlayer(room, playerId)?.name || 'Điệp viên';
    const historyItem = cn.clueHistory[cn.clueHistory.length - 1];
    if (historyItem) {
      historyItem.guesses.push({
        cardIndex: idx,
        en: card.en,
        vi: card.vi,
        color: card.color,
        artUrl: card.artUrl,
        by: playerId,
      });
    }

    emitFx(room, 'CN_CARD_REVEAL', {
      cardIndex: idx,
      color: card.color,
      artUrl: card.artUrl,
      by: playerId,
      team: cn.currentTeam,
      en: card.en,
      vi: card.vi,
    });

    const curTeam = cn.currentTeam;
    const oppTeam = otherTeamOf(curTeam);
    const wordLabel = `${card.en} (${card.vi})`;

    if (card.color === CN_CARD_TYPES.ASSASSIN) {
      pushLog(room, `💀 ${playerName} lật trúng SÁT THỦ [${wordLabel}]!`, 'danger');
      finishGame(room, oppTeam, 'ASSASSIN');
      return { ok: true };
    }

    if (card.color === curTeam) {
      cn.remaining[curTeam] -= 1;
      pushLog(
        room,
        `✅ ${playerName} mở đúng [${wordLabel}] cho ${teamNameVi(curTeam)}! (Còn ${cn.remaining[curTeam]})`,
        'good',
      );
      if (cn.remaining[curTeam] <= 0) {
        finishGame(room, curTeam, 'ALL_FOUND');
        return { ok: true };
      }
      cn.currentClue.guessesUsed += 1;
      if (
        cn.currentClue.guessesAllowed !== null &&
        cn.currentClue.guessesUsed >= cn.currentClue.guessesAllowed
      ) {
        pushLog(room, `🎯 ${teamNameVi(curTeam)} đã dùng hết lượt thưởng (+1) — đổi lượt!`, 'info');
        advanceTurn(room, 'MAX_GUESSES');
      }
      return { ok: true };
    }

    if (card.color === CN_CARD_TYPES.NEUTRAL) {
      pushLog(room, `⚪ ${playerName} mở trúng Dân thường [${wordLabel}] — mất lượt!`, 'neutral');
      advanceTurn(room, 'NEUTRAL');
      return { ok: true };
    }

    // Mở trúng ô của đội đối thủ
    cn.remaining[oppTeam] -= 1;
    pushLog(
      room,
      `💥 ${playerName} mở nhầm thẻ của ${teamNameVi(oppTeam)} [${wordLabel}]! (Đối thủ còn ${cn.remaining[oppTeam]})`,
      'warn',
    );
    if (cn.remaining[oppTeam] <= 0) {
      finishGame(room, oppTeam, 'OPPONENT_COMPLETED');
      return { ok: true };
    }
    advanceTurn(room, 'OPPONENT_CARD');
    return { ok: true };
  }

  function handleEndTurn(room, playerId) {
    if (room.phase !== CN_PHASES.CN_GUESS || !room.cn) {
      return { ok: false, error: 'Hiện chưa phải pha đoán từ.' };
    }
    const cn = room.cn;
    if (cn.teamsById[playerId] !== cn.currentTeam || cn.rolesById[playerId] !== CN_ROLES.OPERATIVE) {
      return { ok: false, error: 'Chỉ Điệp viên của đội đang đi lượt mới được kết thúc lượt.' };
    }
    if (!cn.currentClue || cn.currentClue.guessesUsed < 1) {
      return { ok: false, error: 'Đội bạn phải mở ít nhất 1 ô trước khi kết thúc lượt!' };
    }

    const playerName = getPlayer(room, playerId)?.name || 'Điệp viên';
    pushLog(room, `⏭️ ${playerName} chọn dừng đoán & nhường lượt cho ${teamNameVi(otherTeamOf(cn.currentTeam))}.`, 'info');
    advanceTurn(room, 'VOLUNTARY_END');
    return { ok: true };
  }

  function handleChat(room, playerId, payload = {}) {
    if (!room.cn || room.phase === CN_PHASES.LOBBY) {
      return { ok: false, error: 'Chat trong ván chỉ hoạt động sau khi bắt đầu.' };
    }
    const cn = room.cn;
    const player = getPlayer(room, playerId);
    if (!player) {
      return { ok: false, error: 'Không tìm thấy người chơi.' };
    }

    const isPlaying = room.phase === CN_PHASES.CN_CLUE || room.phase === CN_PHASES.CN_GUESS;
    if (isPlaying && cn.rolesById[playerId] === CN_ROLES.SPYMASTER) {
      return {
        ok: false,
        error: 'Đội trưởng chỉ được gửi [Từ khóa + Số] trong lúc đang chơi!',
      };
    }

    const text = String(payload.text || '').trim().slice(0, 250);
    if (!text) {
      return { ok: false, error: 'Tin nhắn không được để trống.' };
    }

    const channel = payload.channel === 'team' ? 'team' : 'all';
    const myTeam = cn.teamsById[playerId];
    if (channel === 'team' && myTeam !== CN_TEAMS.RED && myTeam !== CN_TEAMS.BLUE) {
      return { ok: false, error: 'Bạn chưa thuộc đội nào.' };
    }

    cn._chatSeq += 1;
    const msg = {
      seq: cn._chatSeq,
      ts: Date.now(),
      senderId: playerId,
      senderName: player.name,
      team: myTeam,
      role: cn.rolesById[playerId],
      channel,
      text,
    };

    const targetList = channel === 'team' ? cn.chat[myTeam] : cn.chat.all;
    targetList.push(msg);
    if (targetList.length > 80) {
      targetList.splice(0, targetList.length - 80);
    }
    return { ok: true };
  }

  function handleReaction(room, playerId, payload = {}) {
    if (!room.cn || room.phase === CN_PHASES.LOBBY) {
      return { ok: false, error: 'Chỉ gửi biểu cảm khi đang trong ván.' };
    }
    const cn = room.cn;
    const isPlaying = room.phase === CN_PHASES.CN_CLUE || room.phase === CN_PHASES.CN_GUESS;
    if (isPlaying && cn.rolesById[playerId] === CN_ROLES.SPYMASTER) {
      return {
        ok: false,
        error: 'Đội trưởng không được thả biểu cảm trong lúc đang chơi để tránh lộ gợi ý!',
      };
    }
    const targetId = payload.targetId;
    const reaction = payload.reaction;
    if (!CN_REACTIONS.includes(reaction)) {
      return { ok: false, error: 'Biểu cảm không hợp lệ.' };
    }
    if (!targetId || targetId === playerId || !getPlayer(room, targetId)) {
      return { ok: false, error: 'Mục tiêu biểu cảm không hợp lệ.' };
    }

    const now = Date.now();
    const lastTs = cn.reactionCooldowns[playerId] || 0;
    if (now - lastTs < CN_REACTION_COOLDOWN_MS) {
      return { ok: false, error: 'Đợi 2 giây trước khi gửi biểu cảm tiếp theo.' };
    }
    cn.reactionCooldowns[playerId] = now;

    emitFx(room, 'SEAT_REACTION', {
      fromId: playerId,
      toId: targetId,
      reaction,
    });
    return { ok: true };
  }

  function restartToLobby(room, requesterId) {
    if (room.phase !== CN_PHASES.GAME_OVER) {
      return { ok: false, error: 'Chỉ quay về sảnh sau khi kết thúc ván.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được đưa phòng về sảnh.' };
    }
    bumpStep(room);
    if (room.cn) {
      room._cnFxSeq = room.cn._fxSeq;
    }
    room.cn = null;
    room.phase = CN_PHASES.LOBBY;
    for (const p of room.players) {
      p.alive = true;
    }
    syncTeamAssignments(room.players, ensureConfig(room));
    return { ok: true };
  }

  function sanitizeStateForPlayer(room, viewerPlayerId) {
    const cn = room.cn;
    if (!cn) {
      return {
        gameType: 'codenames',
        code: room.code,
        hostId: room.hostId,
        myPlayerId: viewerPlayerId,
        phase: room.phase,
        players: room.players.map((p) => ({
          id: p.id,
          name: p.name,
          alive: p.alive,
          connected: p.connected,
          isHost: p.id === room.hostId,
          isSelf: p.id === viewerPlayerId,
        })),
        serverNow: Date.now(),
      };
    }

    const myTeam = cn.teamsById[viewerPlayerId] || null;
    const myRole = cn.rolesById[viewerPlayerId] || null;
    const isGameOver = room.phase === CN_PHASES.GAME_OVER;
    const canSeeSecretMap = isGameOver || myRole === CN_ROLES.SPYMASTER;

    const board = cn.board.map((card) => {
      const showSecret = canSeeSecretMap || card.revealed;
      const hideMeaning =
        !isGameOver &&
        myRole !== CN_ROLES.SPYMASTER &&
        !card.revealed &&
        cn.configSnapshot.meaningAssist === 'off' &&
        card.displayLang === 'en';

      return {
        index: card.index,
        en: card.en,
        ipa: card.ipa,
        pos: card.pos,
        vi: hideMeaning ? null : card.vi,
        example: hideMeaning ? null : card.example,
        topic: card.topic,
        topicName: card.topicName,
        topicIcon: card.topicIcon,
        level: card.level,
        displayLang: card.displayLang,
        revealed: card.revealed,
        revealedBy: card.revealedBy,
        revealedTurn: card.revealedTurn,
        marks: card.marks.slice(),
        color: showSecret ? card.color : null,
        artUrl: showSecret ? card.artUrl : null,
      };
    });

    const players = room.players.map((p) => ({
      id: p.id,
      name: p.name,
      alive: p.alive,
      connected: p.connected,
      isHost: p.id === room.hostId,
      isSelf: p.id === viewerPlayerId,
      team: cn.teamsById[p.id] || null,
      role: cn.rolesById[p.id] || null,
    }));

    return {
      gameType: 'codenames',
      code: room.code,
      hostId: room.hostId,
      myPlayerId: viewerPlayerId,
      myTeam,
      myRole,
      phase: room.phase,
      config: { ...cn.configSnapshot },
      startingTeam: cn.startingTeam,
      currentTeam: cn.currentTeam,
      turnNumber: cn.turnNumber,
      totalTargets: { ...cn.totalTargets },
      remaining: { ...cn.remaining },
      currentClue: cn.currentClue ? { ...cn.currentClue } : null,
      clueHistory: cn.clueHistory.map((h) => ({
        ...h,
        guesses: h.guesses.slice(),
      })),
      board,
      players,
      chat: {
        all: cn.chat.all.slice(-50),
        team: myTeam ? (cn.chat[myTeam] || []).slice(-50) : [],
      },
      logs: cn.logs.slice(0, 35),
      fxEvents: snapshotFxEvents(cn),
      winnerTeam: cn.winnerTeam,
      winReason: cn.winReason,
      timerEndsAt: cn.timerEndsAt,
      serverNow: Date.now(),
    };
  }

  return {
    CN_LIMITS,
    CN_PHASE_DURATIONS_MS,
    destroyRoom,
    syncConfigForPlayerCount,
    buildLobbyConfigView,
    updateConfig,
    handlePickSeat,
    handleRandomizeTeams,
    startGame,
    handleGiveClue,
    handleMarkCard,
    handleRevealCard,
    handleEndTurn,
    handleChat,
    handleReaction,
    restartToLobby,
    sanitizeStateForPlayer,
  };
}

module.exports = {
  createCodenamesEngine,
};
