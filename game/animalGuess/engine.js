'use strict';

const { ANIMALS, getAnimalById, getAnimalPublic } = require('./animals');
const { FRUITS, getFruitById, getFruitPublic } = require('./fruits');
const {
  AG_LIMITS,
  TOPIC_LABELS,
  ANSWER_MS,
  GUESS_MS,
  ROUND_END_MS,
  TURNS_PER_ROUND,
  QUESTION_MAX_LEN,
  AG_PHASES,
  VALID_ANSWERS,
  getQuickQuestions,
  createDefaultAGConfig,
  normalizeAGConfig,
  starsForCorrectGuess,
} = require('./rules');

function getCatalog(topic) {
  return topic === 'fruits' ? FRUITS : ANIMALS;
}

function getItemById(id) {
  return getAnimalById(id) || getFruitById(id);
}

function getItemPublic(item) {
  if (!item) return null;
  return String(item.id || '').startsWith('fruit-') ? getFruitPublic(item) : getAnimalPublic(item);
}

function shuffle(arr, rng = Math.random) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function pickFromPoolPreferUnused(pool, count, usedIds, rng = Math.random) {
  if (count <= 0 || pool.length === 0) return [];
  const unused = usedIds ? pool.filter((item) => !usedIds.has(item.id)) : pool;
  if (unused.length >= count) {
    return shuffle(unused, rng).slice(0, count);
  }
  const picked = shuffle(unused, rng);
  const usedSubset = pool.filter((item) => usedIds && usedIds.has(item.id));
  return picked.concat(shuffle(usedSubset, rng).slice(0, count - picked.length));
}

function pickBoardAndAssignments(players, boardSize, rng = Math.random, topic = 'animals', usedIds = null) {
  const catalog = getCatalog(topic);
  const desired = Math.max(players.length, Math.min(catalog.length, Number(boardSize) || 24));
  let board;

  if (topic === 'fruits') {
    const fruitsPool = catalog.filter((item) => item.category === 'fruit');
    const vegPool = catalog.filter((item) => item.category === 'veg');
    const halfA = Math.floor(desired / 2);
    const halfB = desired - halfA;
    const pickedFruits = pickFromPoolPreferUnused(fruitsPool, halfA, usedIds, rng);
    const pickedVeg = pickFromPoolPreferUnused(vegPool, halfB, usedIds, rng);
    board = shuffle(pickedFruits.concat(pickedVeg), rng);
  } else {
    board = pickFromPoolPreferUnused(catalog, desired, usedIds, rng);
  }

  const shuffledBoardIds = shuffle(board.map((a) => a.id), rng);
  const assignments = {};
  players.forEach((p, idx) => {
    assignments[p.id] = shuffledBoardIds[idx];
  });
  return {
    board: board.map(getItemPublic),
    assignments,
  };
}

function createRoundState(players, config, roundNumber = 1, prevStartIndex = -1, rng = Math.random, usedIds = null) {
  const n = players.length;
  const { board, assignments } = pickBoardAndAssignments(players, config.boardSize, rng, config.topic, usedIds);
  const startIndex = prevStartIndex >= 0 ? (prevStartIndex + 1) % n : Math.floor(rng() * n);
  const byPlayer = {};
  players.forEach((p) => {
    byPlayer[p.id] = {
      animalId: assignments[p.id],
      turnsUsed: 0,
      finished: false,
      correct: false,
      finishOrder: null,
      earnedStars: 0,
      revealed: false,
    };
  });
  return {
    round: roundNumber,
    startIndex,
    currentTurnIndex: startIndex,
    turnOrder: players.map((p) => p.id),
    board,
    boardIds: new Set(board.map((b) => b.id)),
    byPlayer,
    correctCount: 0,
    phase: AG_PHASES.ASK,
    currentQuestion: null,
    answers: {},
    lastQuestion: null,
    historyByPlayer: {},
    activeHistoryEntry: null,
  };
}

function getCurrentAskerId(rs) {
  if (!rs || !rs.turnOrder || rs.turnOrder.length === 0) return null;
  return rs.turnOrder[rs.currentTurnIndex] || null;
}

function isRoundOver(rs) {
  if (!rs || !rs.turnOrder || rs.turnOrder.length === 0) return true;
  return rs.turnOrder.every((pid) => {
    const info = rs.byPlayer[pid];
    return !info || info.finished || info.turnsUsed >= TURNS_PER_ROUND;
  });
}

function countAnswers(answers) {
  let yes = 0;
  let no = 0;
  let unsure = 0;
  for (const val of Object.values(answers || {})) {
    if (val === 'yes') yes += 1;
    else if (val === 'no') no += 1;
    else if (val === 'unsure') unsure += 1;
  }
  return { yes, no, unsure };
}

function findNextTurnIndex(rs) {
  const n = rs.turnOrder.length;
  for (let step = 1; step <= n; step += 1) {
    const idx = (rs.currentTurnIndex + step) % n;
    const pid = rs.turnOrder[idx];
    const info = rs.byPlayer[pid];
    if (info && !info.finished && info.turnsUsed < TURNS_PER_ROUND) {
      return idx;
    }
  }
  return -1;
}

function finalizeAnswerSummary(rs, players) {
  if (!rs.currentQuestion) return;
  const counts = countAnswers(rs.answers);
  const asker = players.find((p) => p.id === rs.currentQuestion.askerId);
  const answerDetails = players
    .filter((p) => p.id !== rs.currentQuestion.askerId)
    .map((p) => ({
      playerId: p.id,
      name: p.name,
      value: rs.answers[p.id] || null,
    }));
  const summary = {
    askerId: rs.currentQuestion.askerId,
    askerName: asker ? asker.name : 'Người chơi',
    text: rs.currentQuestion.text,
    turnNumber: rs.currentQuestion.turnNumber,
    counts,
    answers: answerDetails,
    guessedTileId: null,
    guessedTileName: null,
    guessCorrect: null,
    skipped: false,
  };
  rs.lastQuestion = summary;
  const askerId = rs.currentQuestion.askerId;
  if (!rs.historyByPlayer[askerId]) rs.historyByPlayer[askerId] = [];
  rs.historyByPlayer[askerId].push(summary);
  rs.activeHistoryEntry = summary;
}

function createAnimalGuessEngine(onStateChange = () => {}, timersOverride = {}, rng = Math.random) {
  const timers = new Map();
  let fxSeq = 0;

  function getMs(key, fallback) {
    const v = timersOverride && timersOverride[key];
    return typeof v === 'number' && v >= 0 ? v : fallback;
  }

  function clearRoomTimer(room) {
    if (!room) return;
    const t = timers.get(room.code);
    if (t) {
      clearTimeout(t);
      timers.delete(room.code);
    }
    if (room.ag) {
      room.ag.timerEndsAt = null;
    }
  }

  function scheduleTimer(room, ms, fn) {
    clearRoomTimer(room);
    if (!room.ag) return;
    room.ag.timerEndsAt = Date.now() + ms;
    const handle = setTimeout(() => {
      timers.delete(room.code);
      if (!room.ag) return;
      fn();
    }, ms);
    if (handle && typeof handle.unref === 'function') handle.unref();
    timers.set(room.code, handle);
  }

  function pushFx(room, type, data = {}) {
    if (!room.ag) return;
    fxSeq += 1;
    room.ag.fxEvents.push({
      id: `agfx-${fxSeq}`,
      type,
      at: Date.now(),
      ...data,
    });
    if (room.ag.fxEvents.length > 40) {
      room.ag.fxEvents = room.ag.fxEvents.slice(-40);
    }
  }

  function addLog(room, text) {
    if (!Array.isArray(room.logs)) room.logs = [];
    room.logs.unshift({ text, at: Date.now() });
    if (room.logs.length > 40) room.logs = room.logs.slice(0, 40);
  }

  function emit(room) {
    onStateChange(room);
  }

  function getPlayer(room, playerId) {
    return (room.players || []).find((p) => p.id === playerId) || null;
  }

  function scheduleAskTimer(room) {
    const askMs = getMs('askMs', (room.agConfig.askSeconds || 60) * 1000);
    scheduleTimer(room, askMs, () => {
      if (!room.ag || room.ag.phase !== AG_PHASES.ASK) return;
      const askerId = getCurrentAskerId(room.ag);
      const info = askerId ? room.ag.byPlayer[askerId] : null;
      const asker = getPlayer(room, askerId);
      if (info) info.turnsUsed += 1;
      addLog(room, `${asker ? asker.name : 'Người chơi'} hết giờ hỏi và mất lượt.`);
      pushFx(room, 'ask-timeout', { askerId });
      advanceTurn(room);
      emit(room);
    });
  }

  function scheduleAnswerTimer(room) {
    const ms = getMs('answerMs', ANSWER_MS);
    scheduleTimer(room, ms, () => {
      if (!room.ag || room.ag.phase !== AG_PHASES.ANSWER) return;
      moveToGuessPhase(room);
      emit(room);
    });
  }

  function scheduleGuessTimer(room) {
    const ms = getMs('guessMs', GUESS_MS);
    scheduleTimer(room, ms, () => {
      if (!room.ag || room.ag.phase !== AG_PHASES.GUESS) return;
      const askerId = getCurrentAskerId(room.ag);
      if (room.ag.activeHistoryEntry) {
        room.ag.activeHistoryEntry.skipped = true;
      }
      const asker = getPlayer(room, askerId);
      addLog(room, `${asker ? asker.name : 'Người chơi'} hết giờ đoán nên bỏ qua.`);
      pushFx(room, 'guess-skip', { playerId: askerId });
      advanceTurn(room);
      emit(room);
    });
  }

  function moveToGuessPhase(room) {
    const ag = room.ag;
    finalizeAnswerSummary(ag, room.players || []);
    ag.phase = AG_PHASES.GUESS;
    const askerId = getCurrentAskerId(ag);
    const counts = ag.lastQuestion ? ag.lastQuestion.counts : { yes: 0, no: 0, unsure: 0 };
    pushFx(room, 'answers-closed', { askerId, counts });
    scheduleGuessTimer(room);
  }

  function startNewRound(room, roundNumber, prevStartIndex) {
    const ag = room.ag;
    if (!(ag.usedBoardIds instanceof Set)) ag.usedBoardIds = new Set();
    const next = createRoundState(room.players || [], room.agConfig, roundNumber, prevStartIndex, rng, ag.usedBoardIds);
    next.board.forEach((item) => ag.usedBoardIds.add(item.id));
    Object.assign(ag, next);
    const askerId = getCurrentAskerId(ag);
    const asker = getPlayer(room, askerId);
    addLog(room, `Vòng ${roundNumber}/${room.agConfig.rounds} bắt đầu! Lượt đầu tiên: ${asker ? asker.name : ''}.`);
    pushFx(room, 'round-start', { round: roundNumber, askerId });
    scheduleAskTimer(room);
  }

  function enterRoundEnd(room) {
    const ag = room.ag;
    ag.phase = AG_PHASES.ROUND_END;
    ag.currentQuestion = null;
    ag.activeHistoryEntry = null;
    Object.values(ag.byPlayer).forEach((info) => {
      info.revealed = true;
    });
    const isFinal = ag.round >= room.agConfig.rounds;
    addLog(room, `Kết thúc vòng ${ag.round}/${room.agConfig.rounds}! Mọi thẻ đã được lật.`);
    pushFx(room, 'round-end', { round: ag.round, isFinal });

    const ms = getMs('roundEndMs', ROUND_END_MS);
    scheduleTimer(room, ms, () => {
      if (!room.ag || room.ag.phase !== AG_PHASES.ROUND_END) return;
      if (room.ag.round >= room.agConfig.rounds) {
        room.ag.phase = AG_PHASES.GAME_OVER;
        room.phase = 'GAME_OVER';
        clearRoomTimer(room);
        pushFx(room, 'game-over', {});
        addLog(room, 'Trò chơi kết thúc!');
      } else {
        startNewRound(room, room.ag.round + 1, room.ag.startIndex);
      }
      emit(room);
    });
  }

  function advanceTurn(room) {
    const ag = room.ag;
    ag.currentQuestion = null;
    ag.answers = {};
    ag.activeHistoryEntry = null;
    if (isRoundOver(ag)) {
      enterRoundEnd(room);
      return;
    }
    const nextIdx = findNextTurnIndex(ag);
    if (nextIdx === -1) {
      enterRoundEnd(room);
      return;
    }
    ag.currentTurnIndex = nextIdx;
    ag.phase = AG_PHASES.ASK;
    scheduleAskTimer(room);
  }

  function initRoom(room) {
    clearRoomTimer(room);
    room.agConfig = createDefaultAGConfig();
    room.ag = null;
  }

  function destroyRoom(room) {
    clearRoomTimer(room);
  }

  function syncConfigForPlayerCount(room) {
    if (!room.agConfig) room.agConfig = createDefaultAGConfig();
  }

  function buildLobbyConfigView(room) {
    const cfg = normalizeAGConfig(room.agConfig || {});
    return {
      topic: cfg.topic,
      rounds: cfg.rounds,
      boardSize: cfg.boardSize,
      askSeconds: cfg.askSeconds,
      turnsPerRound: TURNS_PER_ROUND,
    };
  }

  function updateConfig(room, requesterId, patch = {}) {
    if (requesterId !== room.hostId) {
      return { ok: false, error: 'Chỉ chủ phòng mới chỉnh được cấu hình.' };
    }
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Chỉ chỉnh được khi đang ở sảnh.' };
    }
    const merged = { ...(room.agConfig || createDefaultAGConfig()), ...(patch || {}) };
    room.agConfig = normalizeAGConfig(merged);
    emit(room);
    return { ok: true };
  }

  function startGame(room, requesterId) {
    if (requesterId !== room.hostId) {
      return { ok: false, error: 'Chỉ chủ phòng mới bắt đầu được.' };
    }
    const count = (room.players || []).length;
    if (count < AG_LIMITS.MIN) {
      return { ok: false, error: `Cần ít nhất ${AG_LIMITS.MIN} người chơi.` };
    }
    if (count > AG_LIMITS.MAX) {
      return { ok: false, error: `Tối đa ${AG_LIMITS.MAX} người chơi.` };
    }
    room.agConfig = normalizeAGConfig(room.agConfig || {});
    room.logs = [];
    const totalScores = {};
    room.players.forEach((p) => {
      totalScores[p.id] = 0;
    });
    room.phase = 'PLAYING';
    room.ag = {
      totalScores,
      fxEvents: [],
      timerEndsAt: null,
      usedBoardIds: new Set(),
    };
    startNewRound(room, 1, -1);
    emit(room);
    return { ok: true };
  }

  function restartToLobby(room, requesterId) {
    if (requesterId && requesterId !== room.hostId && room.phase !== 'GAME_OVER') {
      return { ok: false, error: 'Chỉ chủ phòng mới quay về sảnh được.' };
    }
    clearRoomTimer(room);
    room.phase = 'LOBBY';
    room.ag = null;
    emit(room);
    return { ok: true };
  }

  function handleAsk(room, playerId, payload = {}) {
    const ag = room.ag;
    if (!ag || room.phase !== 'PLAYING' || ag.phase !== AG_PHASES.ASK) {
      return { ok: false, error: 'Hiện chưa đến lúc đặt câu hỏi.' };
    }
    const askerId = getCurrentAskerId(ag);
    if (playerId !== askerId) {
      return { ok: false, error: 'Chưa đến lượt bạn hỏi.' };
    }
    const raw = typeof payload.text === 'string' ? payload.text : '';
    const trimmed = raw.trim();
    if (!trimmed) {
      return { ok: false, error: 'Vui lòng nhập câu hỏi.' };
    }
    const text = trimmed.slice(0, QUESTION_MAX_LEN);
    const info = ag.byPlayer[playerId];
    info.turnsUsed += 1;
    ag.currentQuestion = {
      askerId: playerId,
      text,
      turnNumber: info.turnsUsed,
      askedAt: Date.now(),
    };
    ag.answers = {};
    ag.phase = AG_PHASES.ANSWER;
    const asker = getPlayer(room, playerId);
    addLog(room, `${asker ? asker.name : 'Người chơi'} hỏi: "${text}"`);
    pushFx(room, 'ask', { askerId: playerId, text, turnNumber: info.turnsUsed });
    scheduleAnswerTimer(room);
    emit(room);
    return { ok: true, text };
  }

  function handleAnswer(room, playerId, payload = {}) {
    const ag = room.ag;
    if (!ag || room.phase !== 'PLAYING' || ag.phase !== AG_PHASES.ANSWER) {
      return { ok: false, error: 'Hiện chưa đến lúc trả lời.' };
    }
    const askerId = getCurrentAskerId(ag);
    if (playerId === askerId) {
      return { ok: false, error: 'Người hỏi không thể tự trả lời.' };
    }
    if (!getPlayer(room, playerId)) {
      return { ok: false, error: 'Không tìm thấy người chơi.' };
    }
    const val = String(payload.value || '').toLowerCase();
    if (!VALID_ANSWERS.includes(val)) {
      return { ok: false, error: 'Câu trả lời không hợp lệ.' };
    }
    ag.answers[playerId] = val;
    pushFx(room, 'answer', { playerId, value: val });

    const eligible = (room.players || []).filter((p) => p.id !== askerId);
    const allAnswered = eligible.every((p) => VALID_ANSWERS.includes(ag.answers[p.id]));
    if (allAnswered) {
      moveToGuessPhase(room);
    }
    emit(room);
    return { ok: true };
  }

  function handleGuess(room, playerId, payload = {}) {
    const ag = room.ag;
    if (!ag || room.phase !== 'PLAYING' || ag.phase !== AG_PHASES.GUESS) {
      return { ok: false, error: 'Hiện chưa đến lúc đoán.' };
    }
    const askerId = getCurrentAskerId(ag);
    if (playerId !== askerId) {
      return { ok: false, error: 'Không phải lượt bạn đoán.' };
    }
    const tileId = String(payload.tileId || '');
    if (!ag.boardIds.has(tileId)) {
      return { ok: false, error: 'Ô con vật không nằm trên bảng.' };
    }
    const info = ag.byPlayer[playerId];
    const asker = getPlayer(room, playerId);
    const tileAnimal = getItemById(tileId);
    const tileName = tileAnimal ? tileAnimal.name : tileId;
    const isCorrect = tileId === info.animalId;

    if (ag.activeHistoryEntry) {
      ag.activeHistoryEntry.guessedTileId = tileId;
      ag.activeHistoryEntry.guessedTileName = tileName;
      ag.activeHistoryEntry.guessCorrect = isCorrect;
    }

    if (isCorrect) {
      const order = ag.correctCount;
      ag.correctCount += 1;
      const earned = starsForCorrectGuess(order, info.turnsUsed);
      info.correct = true;
      info.finished = true;
      info.revealed = true;
      info.finishOrder = order;
      info.earnedStars = earned;
      ag.totalScores[playerId] = (ag.totalScores[playerId] || 0) + earned;
      addLog(room, `🎉 ${asker ? asker.name : 'Người chơi'} đoán ĐÚNG "${tileName}" (+${earned}★)!`);
      pushFx(room, 'guess-correct', {
        playerId,
        animalId: tileId,
        animalName: tileName,
        stars: earned,
        finishOrder: order,
      });
    } else {
      addLog(room, `❌ ${asker ? asker.name : 'Người chơi'} đoán sai "${tileName}".`);
      pushFx(room, 'guess-wrong', { playerId, tileId, tileName });
    }

    advanceTurn(room);
    emit(room);
    return { ok: true, correct: isCorrect };
  }

  function handleSkip(room, playerId) {
    const ag = room.ag;
    if (!ag || room.phase !== 'PLAYING' || ag.phase !== AG_PHASES.GUESS) {
      return { ok: false, error: 'Hiện chưa đến lúc bỏ qua.' };
    }
    const askerId = getCurrentAskerId(ag);
    if (playerId !== askerId) {
      return { ok: false, error: 'Không phải lượt bạn.' };
    }
    if (ag.activeHistoryEntry) {
      ag.activeHistoryEntry.skipped = true;
    }
    const asker = getPlayer(room, playerId);
    addLog(room, `${asker ? asker.name : 'Người chơi'} bỏ qua lượt đoán.`);
    pushFx(room, 'guess-skip', { playerId });
    advanceTurn(room);
    emit(room);
    return { ok: true };
  }

  function sanitizeStateForPlayer(room, viewerPlayerId) {
    const ag = room.ag;
    const cfg = buildLobbyConfigView(room);
    if (!ag) {
      return {
        gameType: 'animal-guess',
        code: room.code,
        hostId: room.hostId,
        myPlayerId: viewerPlayerId,
        phase: room.phase,
        config: cfg,
        players: (room.players || []).map((p) => ({
          id: p.id,
          name: p.name,
          avatarId: p.avatarId || null,
          connected: p.connected !== false,
          isHost: p.id === room.hostId,
          isSelf: p.id === viewerPlayerId,
        })),
        logs: (room.logs || []).slice(0, 30),
        timerEndsAt: null,
        serverNow: Date.now(),
      };
    }

    const askerId = getCurrentAskerId(ag);
    const players = (room.players || []).map((p) => {
      const info = ag.byPlayer[p.id] || {};
      const isSelf = p.id === viewerPlayerId;
      const canSeeCard = !isSelf || Boolean(info.revealed) || ag.phase === AG_PHASES.ROUND_END || ag.phase === AG_PHASES.GAME_OVER;
      const animal = canSeeCard && info.animalId ? getItemPublic(getItemById(info.animalId)) : null;
      return {
        id: p.id,
        name: p.name,
        avatarId: p.avatarId || null,
        connected: p.connected !== false,
        isHost: p.id === room.hostId,
        isSelf,
        turnsUsed: info.turnsUsed || 0,
        maxTurns: TURNS_PER_ROUND,
        finished: Boolean(info.finished),
        correct: Boolean(info.correct),
        finishOrder: info.finishOrder !== undefined ? info.finishOrder : null,
        earnedStars: info.earnedStars || 0,
        totalStars: ag.totalScores[p.id] || 0,
        revealed: Boolean(info.revealed),
        animalId: animal ? animal.id : null,
        animal,
        answer: ag.answers ? ag.answers[p.id] || null : null,
      };
    });

    const answersList = (room.players || [])
      .filter((p) => p.id !== askerId)
      .map((p) => ({
        playerId: p.id,
        name: p.name,
        value: ag.answers ? ag.answers[p.id] || null : null,
      }));

    return {
      gameType: 'animal-guess',
      code: room.code,
      hostId: room.hostId,
      myPlayerId: viewerPlayerId,
      phase: ag.phase,
      roomPhase: room.phase,
      round: ag.round,
      totalRounds: cfg.rounds,
      topic: cfg.topic,
      topicLabel: TOPIC_LABELS[cfg.topic] || TOPIC_LABELS.animals,
      config: cfg,
      askerId,
      board: ag.board,
      players,
      currentQuestion: ag.currentQuestion ? { ...ag.currentQuestion } : null,
      answers: answersList,
      answerCounts: countAnswers(ag.answers),
      lastQuestion: ag.lastQuestion || null,
      myHistory: (ag.historyByPlayer && ag.historyByPlayer[viewerPlayerId]) || [],
      quickQuestions: getQuickQuestions(cfg.topic),
      fxEvents: ag.fxEvents || [],
      logs: (room.logs || []).slice(0, 30),
      timerEndsAt: ag.timerEndsAt || null,
      serverNow: Date.now(),
    };
  }

  return {
    initRoom,
    destroyRoom,
    syncConfigForPlayerCount,
    buildLobbyConfigView,
    updateConfig,
    startGame,
    restartToLobby,
    handleAsk,
    handleAnswer,
    handleGuess,
    handleSkip,
    sanitizeStateForPlayer,
  };
}

module.exports = {
  shuffle,
  pickBoardAndAssignments,
  createRoundState,
  getCurrentAskerId,
  isRoundOver,
  countAnswers,
  findNextTurnIndex,
  createAnimalGuessEngine,
};
