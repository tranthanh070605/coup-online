'use strict';

const {
  LL_LIMITS,
  LL_DECK_MODES,
  LL_PHASES,
  LL_DEFAULT_TIMERS_MS,
  LL_REACTIONS,
  LL_REACTION_COOLDOWN_MS,
  LL_CARDS,
  LL_CARD_LIST,
  getTargetTokens,
  getEffectiveDeckSize,
  createDeck,
  createDefaultLLConfig,
  validateLLConfig,
  mustDiscardCountess,
  getValidGuessValues,
  getLegalTargetsForCard,
  resolveShowdownWinners,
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

function createLoveLetterEngine(onStateChange = () => {}, timersOverride = {}) {
  const timers = {
    FIRST_PLAYER_PICK:
      timersOverride.FIRST_PLAYER_PICK ?? LL_DEFAULT_TIMERS_MS.FIRST_PLAYER_PICK ?? FIRST_PLAYER_TIMERS_MS.PICK,
    FIRST_PLAYER_RESULT:
      timersOverride.FIRST_PLAYER_RESULT ?? LL_DEFAULT_TIMERS_MS.FIRST_PLAYER_RESULT ?? FIRST_PLAYER_TIMERS_MS.RESULT,
    PLAY_CARD: timersOverride.PLAY_CARD,
    RESOLVE_CARD: timersOverride.RESOLVE_CARD ?? LL_DEFAULT_TIMERS_MS.RESOLVE_CARD,
    ROUND_OVER: timersOverride.ROUND_OVER ?? LL_DEFAULT_TIMERS_MS.ROUND_OVER,
  };

  function getPlayTurnDurationMs(room) {
    if (timers.PLAY_CARD !== undefined) return timers.PLAY_CARD;
    const sec = room.ll && room.ll.turnTimeoutSec ? room.ll.turnTimeoutSec : 90;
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

  function getCurrentPlayer(room) {
    if (!room.ll) return null;
    return room.players[room.ll.currentTurnIndex] || null;
  }

  function pushFx(room, type, payload = {}) {
    pushFxEvent(room, type, payload, {
      maxSize: 20,
      seqKey: '_llFxSeq',
      listKey: '_llFxEvents',
    });
  }

  function addLog(room, text, type = 'info') {
    if (!room.ll) return;
    room.ll.logs.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ts: Date.now(),
      text,
      type,
    });
    if (room.ll.logs.length > 100) {
      room.ll.logs.length = 100;
    }
  }

  function pushChatMessage(room, { senderId = null, senderName = 'Hệ thống', text, system = false }) {
    if (!room.ll) return;
    room.ll.chat.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ts: Date.now(),
      senderId,
      senderName,
      text,
      system,
    });
    if (room.ll.chat.length > 120) {
      room.ll.chat.shift();
    }
  }

  function pushPrivateNotice(room, viewerIds, title, lines, cards = []) {
    if (!room.ll) return;
    room.ll.privateNotices.push({
      id: `pn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ts: Date.now(),
      viewerIds: Array.from(new Set(viewerIds)),
      title,
      lines,
      cards,
    });
    if (room.ll.privateNotices.length > 24) {
      room.ll.privateNotices.shift();
    }
  }

  function clearTimer(room) {
    if (!room.ll) return;
    if (room.ll._timerHandle) {
      clearTimeout(room.ll._timerHandle);
      room.ll._timerHandle = null;
    }
    room.ll.timerEndsAt = null;
  }

  function destroyRoom(room) {
    clearTimer(room);
  }

  function bumpStep(room) {
    clearTimer(room);
    if (!room.ll) return 0;
    room.ll._stepSeq += 1;
    return room.ll._stepSeq;
  }

  function schedulePhaseTimer(room, durationMs, handler) {
    const ll = room.ll;
    if (!ll) return;
    const seq = ll._stepSeq;
    ll.timerEndsAt = Date.now() + durationMs;
    ll._timerHandle = setTimeout(() => {
      if (!room.ll || room.ll._stepSeq !== seq) return;
      ll._timerHandle = null;
      ll.timerEndsAt = null;
      handler();
      onStateChange(room);
    }, durationMs);
  }

  function buildLobbyConfigView(room) {
    if (!room.llConfig) {
      room.llConfig = createDefaultLLConfig();
    }
    const count = room.players.length;
    const effectiveCount = Math.max(LL_LIMITS.MIN, Math.min(LL_LIMITS.MAX, count || LL_LIMITS.MIN));
    const effectiveDeckSize = getEffectiveDeckSize(effectiveCount, room.llConfig.deckMode);
    const targetTokens = getTargetTokens(effectiveCount);
    return {
      deckMode: room.llConfig.deckMode,
      turnTimeoutSec: room.llConfig.turnTimeoutSec,
      effectiveDeckSize,
      lockedTo32: count >= 5,
      targetTokens,
      minPlayers: LL_LIMITS.MIN,
      maxPlayers: LL_LIMITS.MAX,
    };
  }

  function syncConfigForPlayerCount(room) {
    if (!room.llConfig) {
      room.llConfig = createDefaultLLConfig();
    }
  }

  function updateConfig(room, requesterId, patch = {}) {
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Chỉ đổi cấu hình được ở sảnh chờ.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có quyền đổi cấu hình.' };
    }
    const merged = {
      ...(room.llConfig || createDefaultLLConfig()),
      ...(patch && typeof patch === 'object' ? patch : {}),
    };
    const res = validateLLConfig(merged, room.players.length);
    if (!res.ok) return res;
    room.llConfig = res.config;
    return { ok: true };
  }

  function drawTopOrHidden(room) {
    const ll = room.ll;
    if (ll.deck.length > 0) {
      return { card: ll.deck.shift(), fromHiddenBurned: false };
    }
    if (ll.burnedHiddenCard) {
      const card = ll.burnedHiddenCard;
      ll.burnedHiddenCard = null;
      return { card, fromHiddenBurned: true };
    }
    return { card: null, fromHiddenBurned: false };
  }

  function parseStrictInt(raw) {
    if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') {
      return NaN;
    }
    const n = Number(raw);
    return Number.isInteger(n) ? n : NaN;
  }

  function awardTokens(room, playerId, amount, reasonText) {
    const ll = room.ll;
    const ps = ll.playerState[playerId];
    const p = getPlayer(room, playerId);
    if (!ps || !p) return false;
    ps.tokens += amount;
    pushFx(room, 'LL_HEART_GAIN', { toId: playerId, amount, reason: reasonText });
    addLog(room, `❤️ ${p.name} nhận +${amount} Trái Tim (${reasonText}) → ${ps.tokens}/${ll.targetTokens}.`, 'success');

    const maxTokens = Math.max(...room.players.map((pl) => ll.playerState[pl.id].tokens));
    const leadersAtTarget = room.players.filter(
      (pl) => ll.playerState[pl.id].tokens === maxTokens && maxTokens >= ll.targetTokens,
    );
    if (leadersAtTarget.length === 1 && leadersAtTarget[0].id === playerId) {
      ll.winnerIds = [playerId];
      ll.matchEndReason = `${p.name} đạt đủ ${ps.tokens}/${ll.targetTokens} Trái Tim (${reasonText})!`;
      room.phase = 'GAME_OVER';
      bumpStep(room);
      addLog(room, `🏆 ${ll.matchEndReason}`, 'success');
      return true;
    }
    return false;
  }

  function eliminatePlayer(room, targetId, reasonText) {
    const ll = room.ll;
    const target = getPlayer(room, targetId);
    const ts = ll.playerState[targetId];
    if (!target || !ts || !target.alive) return false;

    const hasConstableInDiscards = ts.discards.some((c) => c && c.id === 'CONSTABLE');
    target.alive = false;
    ts.protected = false;
    while (ts.hand.length > 0) {
      ts.discards.push(ts.hand.shift());
    }

    pushFx(room, 'LL_ELIMINATE', { targetId, reason: reasonText });
    addLog(room, `💀 ${target.name} bị loại: ${reasonText}`, 'danger');

    if (hasConstableInDiscards) {
      return awardTokens(room, targetId, 1, 'Cảnh Sát Trưởng trong chồng bỏ');
    }
    return false;
  }

  function prepareRoundSetup(room) {
    const ll = room.ll;
    ll.round += 1;
    ll.deck = createDeck(ll.deckSize);
    ll.burnedHiddenCard = ll.deck.shift() || null;
    ll.burnedFaceUpCards = room.players.length === 2 ? ll.deck.splice(0, 3) : [];
    ll.jesterMark = null;
    ll.sycophantTargetId = null;
    ll.pendingResolve = null;
    ll.privateNotices = [];
    ll.lastPlayed = null;
    ll.roundResult = null;
    ll._nextRoundReadyIds = [];

    room.players.forEach((p) => {
      p.alive = true;
      const ps = ll.playerState[p.id];
      ps.protected = false;
      ps.discards = [];
      const dealt = ll.deck.shift();
      ps.hand = dealt ? [dealt] : [];
    });

    addLog(room, `💌 Bắt đầu Vòng ${ll.round} (${ll.deckSize} lá${ll.burnedFaceUpCards.length ? ', bỏ ngửa 3 lá' : ''}).`, 'info');
  }

  function startFirstPlayerChallenge(room) {
    const ll = room.ll;
    bumpStep(room);
    ll.firstPlayerChallenge = createChallengeState(room.players);
    room.phase = LL_PHASES.LL_FIRST_PLAYER_PICK;
    const q = ll.firstPlayerChallenge.question;
    addLog(room, `🎲 Đấu trí chọn người đi đầu: ${q.icon} ${q.title} (${Math.round(timers.FIRST_PLAYER_PICK / 1000)}s).`, 'info');
    schedulePhaseTimer(room, timers.FIRST_PLAYER_PICK, () => {
      if (room.phase !== LL_PHASES.LL_FIRST_PLAYER_PICK) return;
      finishFirstPlayerChallenge(room);
    });
  }

  function finishFirstPlayerChallenge(room) {
    const ll = room.ll;
    if (!ll || !ll.firstPlayerChallenge) return;
    bumpStep(room);
    const result = resolveChallenge(ll.firstPlayerChallenge, room.players);
    ll.firstPlayerChallenge.result = result;
    room.phase = LL_PHASES.LL_FIRST_PLAYER_RESULT;
    addLog(room, `👑 ${result.summaryText}`, 'success');
    schedulePhaseTimer(room, timers.FIRST_PLAYER_RESULT, () => {
      if (room.phase !== LL_PHASES.LL_FIRST_PLAYER_RESULT) return;
      enterRoundOneFromChallenge(room);
    });
  }

  function enterRoundOneFromChallenge(room) {
    const ll = room.ll;
    if (!ll) return;
    const winnerId = ll.firstPlayerChallenge && ll.firstPlayerChallenge.result
      ? ll.firstPlayerChallenge.result.winnerId
      : room.players[0].id;
    const idx = getPlayerIndex(room, winnerId);
    ll.currentTurnIndex = idx >= 0 ? idx : 0;
    ll.firstPlayerChallenge = null;
    pushFx(room, 'LL_DEAL', { playerIds: room.players.map((p) => p.id), count: 1 });
    beginTurn(room);
  }

  function beginTurn(room) {
    const ll = room.ll;
    if (!ll) return;
    const alive = getAlivePlayers(room);
    if (alive.length <= 1) {
      finishRound(room, 'LAST_STANDING');
      return;
    }
    if (ll.deck.length === 0) {
      finishRound(room, 'SHOWDOWN');
      return;
    }

    const actor = getCurrentPlayer(room);
    if (!actor || !actor.alive) {
      advanceTurnPointer(room);
    }
    const current = getCurrentPlayer(room);
    const ps = ll.playerState[current.id];
    ps.protected = false;

    const drawn = ll.deck.shift();
    if (drawn) {
      ps.hand.push(drawn);
      pushFx(room, 'LL_DRAW', { toId: current.id, count: 1 });
    }

    bumpStep(room);
    room.phase = LL_PHASES.LL_PLAY_CARD;
    schedulePhaseTimer(room, getPlayTurnDurationMs(room), () => {
      if (room.phase !== LL_PHASES.LL_PLAY_CARD) return;
      autoPlayTurn(room);
    });
  }

  function advanceTurnPointer(room) {
    const ll = room.ll;
    const n = room.players.length;
    for (let step = 1; step <= n; step += 1) {
      const candidateIdx = (ll.currentTurnIndex + step) % n;
      if (room.players[candidateIdx].alive) {
        ll.currentTurnIndex = candidateIdx;
        return;
      }
    }
  }

  function advanceTurnOrShowdown(room) {
    const ll = room.ll;
    if (!ll || room.phase === 'GAME_OVER') return;
    const alive = getAlivePlayers(room);
    if (alive.length <= 1) {
      finishRound(room, 'LAST_STANDING');
      return;
    }
    if (ll.deck.length === 0) {
      finishRound(room, 'SHOWDOWN');
      return;
    }
    advanceTurnPointer(room);
    beginTurn(room);
  }

  function finishRound(room, reason) {
    const ll = room.ll;
    if (!ll || room.phase === 'GAME_OVER') return;
    bumpStep(room);
    ll.pendingResolve = null;
    ll.sycophantTargetId = null;

    const alive = getAlivePlayers(room);
    let winners = [];
    let scores = [];

    if (reason === 'LAST_STANDING' || alive.length <= 1) {
      winners = alive.slice();
      scores = alive.map((p) => {
        const ps = ll.playerState[p.id];
        const card = ps.hand[0] || null;
        return {
          playerId: p.id,
          cardId: card ? card.id : null,
          baseValue: card ? card.value : 0,
          countBonus: 0,
          effectiveValue: card ? card.value : 0,
          discardSum: ps.discards.reduce((s, c) => s + c.value, 0),
        };
      });
    } else {
      const survivors = alive.map((p) => ({
        id: p.id,
        hand: ll.playerState[p.id].hand,
        discards: ll.playerState[p.id].discards,
      }));
      const res = resolveShowdownWinners(survivors);
      winners = res.winners.map((w) => getPlayer(room, w.id)).filter(Boolean);
      scores = res.scores;
    }

    const winnerIds = winners.map((w) => w.id);
    ll.lastRoundWinnerIds = winnerIds.slice();

    for (const w of winners) {
      ll.playerState[w.id].tokens += 1;
      pushFx(room, 'LL_HEART_GAIN', { toId: w.id, amount: 1, reason: 'Thắng vòng' });
    }

    let jesterAwardedTo = null;
    if (ll.jesterMark && winnerIds.includes(ll.jesterMark.targetId)) {
      const owner = getPlayer(room, ll.jesterMark.ownerId);
      if (owner) {
        ll.playerState[owner.id].tokens += 1;
        jesterAwardedTo = owner.id;
        pushFx(room, 'LL_HEART_GAIN', { toId: owner.id, amount: 1, reason: 'Dấu Chú Hề' });
        addLog(room, `🃏 Chú Hề giúp ${owner.name} nhận +1 Trái Tim!`, 'success');
      }
    }

    const revealedHands = {};
    for (const p of alive) {
      revealedHands[p.id] = ll.playerState[p.id].hand.slice();
    }

    ll.roundResult = {
      reason: alive.length <= 1 ? 'LAST_STANDING' : 'SHOWDOWN',
      winnerIds,
      jesterAwardedTo,
      scores,
      revealedHands,
    };

    const winnerNames = winners.map((w) => w.name).join(', ') || 'Không có';
    addLog(
      room,
      `🌹 Kết thúc Vòng ${ll.round} (${ll.roundResult.reason === 'LAST_STANDING' ? 'Sống sót cuối' : 'So bài'}): ${winnerNames} thắng vòng!`,
      'success',
    );

    // Check match victory vs tiebreak round
    const maxTokens = Math.max(...room.players.map((p) => ll.playerState[p.id].tokens));
    const leadersAtTarget = room.players.filter(
      (p) => ll.playerState[p.id].tokens === maxTokens && maxTokens >= ll.targetTokens,
    );

    if (leadersAtTarget.length === 1) {
      const champ = leadersAtTarget[0];
      ll.winnerIds = [champ.id];
      ll.matchEndReason = `${champ.name} chiến thắng chung cuộc với ${maxTokens}/${ll.targetTokens} Trái Tim!`;
      room.phase = 'GAME_OVER';
      addLog(room, `🏆 ${ll.matchEndReason}`, 'success');
      return;
    }

    if (leadersAtTarget.length > 1) {
      addLog(
        room,
        `⚖️ Hòa điểm ở mức ${maxTokens} Trái Tim (${leadersAtTarget.map((p) => p.name).join(', ')}) — cả bàn đấu tiếp vòng phụ!`,
        'warning',
      );
    }

    room.phase = LL_PHASES.LL_ROUND_OVER;
    schedulePhaseTimer(room, timers.ROUND_OVER, () => {
      if (room.phase !== LL_PHASES.LL_ROUND_OVER) return;
      startNextRound(room);
    });
  }

  function startNextRound(room) {
    const ll = room.ll;
    if (!ll || room.phase === 'GAME_OVER') return;
    prepareRoundSetup(room);

    const candidateWinners = (ll.lastRoundWinnerIds || []).filter((id) => getPlayer(room, id));
    let starterId = room.players[0].id;
    if (candidateWinners.length > 0) {
      starterId = candidateWinners[Math.floor(Math.random() * candidateWinners.length)];
    }
    const idx = getPlayerIndex(room, starterId);
    ll.currentTurnIndex = idx >= 0 ? idx : 0;
    pushFx(room, 'LL_DEAL', { playerIds: room.players.map((p) => p.id), count: 1 });
    beginTurn(room);
  }

  function startGame(room, requesterId) {
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Ván đấu đã bắt đầu rồi.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có thể bắt đầu.' };
    }
    const count = room.players.length;
    if (count < LL_LIMITS.MIN || count > LL_LIMITS.MAX) {
      return { ok: false, error: `Love Letter cần ${LL_LIMITS.MIN}–${LL_LIMITS.MAX} người chơi.` };
    }

    if (!room.llConfig) {
      room.llConfig = createDefaultLLConfig();
    }
    const deckSize = getEffectiveDeckSize(count, room.llConfig.deckMode);
    const targetTokens = getTargetTokens(count);
    const playerState = {};
    room.players.forEach((p) => {
      p.alive = true;
      playerState[p.id] = {
        tokens: 0,
        protected: false,
        hand: [],
        discards: [],
      };
    });

    initFxState(room, '_llFxSeq', '_llFxEvents');
    room.ll = {
      round: 0,
      deckSize,
      targetTokens,
      turnTimeoutSec: room.llConfig.turnTimeoutSec || 90,
      deck: [],
      burnedHiddenCard: null,
      burnedFaceUpCards: [],
      playerState,
      currentTurnIndex: 0,
      lastRoundWinnerIds: [],
      jesterMark: null,
      sycophantTargetId: null,
      pendingResolve: null,
      privateNotices: [],
      lastPlayed: null,
      roundResult: null,
      winnerIds: [],
      matchEndReason: null,
      firstPlayerChallenge: null,
      logs: [],
      chat: [],
      reactions: {},
      _reactionCooldown: {},
      _nextRoundReadyIds: [],
      _stepSeq: 0,
      _timerHandle: null,
      timerEndsAt: null,
    };

    prepareRoundSetup(room);
    pushChatMessage(room, { text: '💌 Chào mừng đến Cung Điện Thư Tình! Hãy chọn số 0–9 để giành lượt đi đầu.', system: true });
    startFirstPlayerChallenge(room);
    return { ok: true };
  }

  function restartToLobby(room, requesterId) {
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có thể đưa phòng về sảnh chờ.' };
    }
    if (room.phase !== 'GAME_OVER') {
      return { ok: false, error: 'Chỉ có thể quay lại sảnh khi trận đấu kết thúc.' };
    }
    clearTimer(room);
    clearFxEvents(room, '_llFxEvents');
    room.ll = null;
    room.phase = 'LOBBY';
    room.players.forEach((p) => {
      p.alive = true;
    });
    return { ok: true };
  }

  function handleFirstPlayerPick(room, playerId, rawNumber) {
    if (!room.ll || room.phase !== LL_PHASES.LL_FIRST_PLAYER_PICK || !room.ll.firstPlayerChallenge) {
      return { ok: false, error: 'Không ở giai đoạn chọn người đi đầu.' };
    }
    const validIds = room.players.map((p) => p.id);
    const res = submitPick(room.ll.firstPlayerChallenge, playerId, rawNumber, validIds);
    if (!res.ok) return res;
    if (res.allPicked) {
      finishFirstPlayerChallenge(room);
    }
    return { ok: true };
  }

  function handleSkipFirstPlayerResult(room, requesterId) {
    if (!room.ll || room.phase !== LL_PHASES.LL_FIRST_PLAYER_RESULT) {
      return { ok: false, error: 'Không ở màn hình kết quả người đi đầu.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng có thể bỏ qua sớm.' };
    }
    enterRoundOneFromChallenge(room);
    return { ok: true };
  }

  function autoPlayTurn(room) {
    const ll = room.ll;
    if (!ll || room.phase !== LL_PHASES.LL_PLAY_CARD) return;
    const actor = getCurrentPlayer(room);
    if (!actor || !actor.alive) return;
    const ps = ll.playerState[actor.id];
    if (!ps || ps.hand.length === 0) return;

    let cardIndex = 0;
    if (mustDiscardCountess(ps.hand)) {
      cardIndex = ps.hand.findIndex((c) => c.id === 'COUNTESS');
    } else if (ps.hand.length >= 2) {
      const nonPrincessIndices = ps.hand
        .map((c, idx) => ({ c, idx }))
        .filter((x) => x.c.id !== 'PRINCESS')
        .sort((a, b) => a.c.value - b.c.value);
      cardIndex = nonPrincessIndices.length > 0 ? nonPrincessIndices[0].idx : 0;
    }

    const card = ps.hand[cardIndex];
    const targetList = room.players.map((p) => ({
      id: p.id,
      alive: p.alive,
      protected: Boolean(ll.playerState[p.id] && ll.playerState[p.id].protected),
    }));
    const legal = getLegalTargetsForCard(card.id, actor.id, targetList, ll.sycophantTargetId);

    let targetIds = [];
    if (!legal.canPlayWithNoTarget) {
      if (legal.mode === 'TWO_ANY') {
        const first = legal.forcedTargetId || legal.eligibleIds[0];
        const second = legal.eligibleIds.find((id) => id !== first);
        if (first && second) targetIds = [first, second];
      } else if (legal.eligibleIds.length > 0) {
        targetIds = [legal.forcedTargetId || legal.eligibleIds[0]];
      }
    }

    let guessValue;
    if ((card.id === 'GUARD' || card.id === 'BISHOP') && targetIds.length > 0) {
      const validGuesses = getValidGuessValues(ll.deckSize);
      guessValue = validGuesses[Math.floor(Math.random() * validGuesses.length)];
    }

    addLog(room, `⏱️ ${actor.name} hết giờ — tự đánh ${card.name}.`, 'info');
    handlePlayCard(room, actor.id, { cardIndex, targetIds, guessValue });
  }

  function validatePlaySelection(room, playerId, card, rawTargetIds, rawGuessValue) {
    const ll = room.ll;
    const targetList = room.players.map((p) => ({
      id: p.id,
      alive: p.alive,
      protected: Boolean(ll.playerState[p.id] && ll.playerState[p.id].protected),
    }));
    const legal = getLegalTargetsForCard(card.id, playerId, targetList, ll.sycophantTargetId);
    const cleanedIds = Array.isArray(rawTargetIds)
      ? Array.from(new Set(rawTargetIds.filter((id) => typeof id === 'string' && id)))
      : [];

    if (legal.mode === 'NONE' || legal.canPlayWithNoTarget) {
      if (cleanedIds.length > 0 && legal.canPlayWithNoTarget && legal.eligibleIds.length === 0) {
        return { ok: false, error: 'Không có mục tiêu hợp lệ, hãy bỏ trống mục tiêu.' };
      }
      if (legal.mode === 'NONE' && cleanedIds.length > 0) {
        return { ok: false, error: `${card.name} không chọn mục tiêu.` };
      }
      return { ok: true, targetIds: [], guessValue: null, legal };
    }

    for (const id of cleanedIds) {
      if (!legal.eligibleIds.includes(id)) {
        return { ok: false, error: 'Mục tiêu đã chọn không hợp lệ hoặc đang được Hầu Gái bảo vệ.' };
      }
    }

    if ((legal.mode === 'OTHER_ONE' || legal.mode === 'ANY_ONE') && cleanedIds.length !== 1) {
      return { ok: false, error: `Lá ${card.name} cần chọn đúng 1 mục tiêu.` };
    }
    if (legal.mode === 'ONE_OR_TWO_OTHERS' && (cleanedIds.length < 1 || cleanedIds.length > 2)) {
      return { ok: false, error: `Lá ${card.name} cần chọn 1 hoặc 2 mục tiêu.` };
    }
    if (legal.mode === 'TWO_ANY' && cleanedIds.length !== 2) {
      return { ok: false, error: `Lá ${card.name} cần chọn đúng 2 mục tiêu khác nhau.` };
    }

    if (legal.forcedTargetId && !cleanedIds.includes(legal.forcedTargetId)) {
      const forcedName = getPlayer(room, legal.forcedTargetId)?.name || 'người bị đánh dấu';
      return { ok: false, error: `Kẻ Nịnh Bợ bắt buộc bạn phải chọn ${forcedName}!` };
    }

    let guessValue = null;
    const cardDef = LL_CARDS[card.id];
    if (cardDef && cardDef.needsGuess && cleanedIds.length > 0) {
      const val = parseStrictInt(rawGuessValue);
      if (!Number.isInteger(val) || !getValidGuessValues(ll.deckSize).includes(val)) {
        return { ok: false, error: 'Vui lòng chọn con số đoán hợp lệ (khác 1).' };
      }
      guessValue = val;
    }

    return { ok: true, targetIds: cleanedIds, guessValue, legal };
  }

  function enterResolvePhase(room, pendingResolve, timeoutAction) {
    const ll = room.ll;
    bumpStep(room);
    ll.pendingResolve = pendingResolve;
    room.phase = LL_PHASES.LL_RESOLVE_CARD;
    schedulePhaseTimer(room, timers.RESOLVE_CARD, () => {
      if (room.phase !== LL_PHASES.LL_RESOLVE_CARD) return;
      timeoutAction();
    });
  }

  function handlePlayCard(room, playerId, payload = {}) {
    const ll = room.ll;
    if (!ll || room.phase !== LL_PHASES.LL_PLAY_CARD) {
      return { ok: false, error: 'Hiện không phải lúc đánh bài.' };
    }
    const actor = getCurrentPlayer(room);
    if (!actor || actor.id !== playerId) {
      return { ok: false, error: 'Chưa đến lượt của bạn.' };
    }
    const ps = ll.playerState[playerId];
    const cardIndex = parseStrictInt(payload.cardIndex);
    if (!Number.isInteger(cardIndex) || cardIndex < 0 || cardIndex >= ps.hand.length) {
      return { ok: false, error: 'Lá bài chọn không hợp lệ.' };
    }

    const playedCard = ps.hand[cardIndex];
    if (mustDiscardCountess(ps.hand) && playedCard.id !== 'COUNTESS') {
      return {
        ok: false,
        error: 'Đang cầm Nữ Bá Tước cùng Nhà Vua/Hoàng Tử — bắt buộc phải đánh Nữ Bá Tước!',
      };
    }

    const validation = validatePlaySelection(
      room,
      playerId,
      playedCard,
      payload.targetIds,
      payload.guessValue,
    );
    if (!validation.ok) return validation;

    const { targetIds, guessValue } = validation;
    ps.hand.splice(cardIndex, 1);
    ps.discards.push(playedCard);

    // Clear Sycophant immediately once the next card is played
    if (ll.sycophantTargetId) {
      pushFx(room, 'LL_SYCOPHANT_CLEAR', { targetId: ll.sycophantTargetId });
      ll.sycophantTargetId = null;
    }

    const targetNames = targetIds.map((id) => getPlayer(room, id)?.name || '?').join(', ');
    const guessTag = guessValue !== null ? ` (đoán số ${guessValue})` : '';
    const summary = targetIds.length > 0 ? `→ ${targetNames}${guessTag}` : 'Không mục tiêu';
    ll.lastPlayed = {
      playerId,
      playerName: actor.name,
      card: playedCard,
      targetIds,
      guessValue,
      summary,
    };

    pushFx(room, 'LL_PLAY_CARD', {
      fromId: playerId,
      cardId: playedCard.id,
      cardValue: playedCard.value,
      cardName: playedCard.name,
      targetIds,
      guessValue,
    });
    addLog(
      room,
      `🃏 ${actor.name} đánh [${playedCard.value}] ${playedCard.name}${targetIds.length ? ` nhắm ${targetNames}` : ''}${guessTag}.`,
      'info',
    );

    resolvePlayedCard(room, actor, playedCard, targetIds, guessValue);
    return { ok: true };
  }

  function resolvePlayedCard(room, actor, card, targetIds, guessValue) {
    const ll = room.ll;
    const actorId = actor.id;
    const ps = ll.playerState[actorId];

    if (card.id === 'PRINCESS') {
      const ended = eliminatePlayer(room, actorId, 'Đánh/bỏ lá Công Chúa!');
      if (!ended) advanceTurnOrShowdown(room);
      return;
    }

    if (card.id === 'HANDMAID') {
      ps.protected = true;
      pushFx(room, 'LL_SHIELD', { playerId: actorId });
      addLog(room, `🛡️ ${actor.name} được Hầu Gái bảo vệ đến lượt sau.`, 'info');
      advanceTurnOrShowdown(room);
      return;
    }

    if (card.id === 'ASSASSIN' || card.id === 'COUNT' || card.id === 'CONSTABLE' || card.id === 'COUNTESS') {
      advanceTurnOrShowdown(room);
      return;
    }

    if (targetIds.length === 0) {
      addLog(room, `💨 ${actor.name} đánh ${card.name} nhưng không có mục tiêu hợp lệ.`, 'info');
      advanceTurnOrShowdown(room);
      return;
    }

    switch (card.id) {
      case 'SYCOPHANT': {
        const tId = targetIds[0];
        ll.sycophantTargetId = tId;
        pushFx(room, 'LL_SYCOPHANT_MARK', { fromId: actorId, targetId: tId });
        addLog(room, `🎯 ${getPlayer(room, tId)?.name} bị gắn Dấu Kẻ Nịnh Bợ cho lá kế tiếp.`, 'warning');
        advanceTurnOrShowdown(room);
        break;
      }

      case 'JESTER': {
        const tId = targetIds[0];
        ll.jesterMark = { ownerId: actorId, targetId: tId };
        pushFx(room, 'LL_JESTER_MARK', { fromId: actorId, targetId: tId });
        addLog(room, `🎭 ${actor.name} đặt Dấu Chú Hề lên ${getPlayer(room, tId)?.name}.`, 'info');
        advanceTurnOrShowdown(room);
        break;
      }

      case 'GUARD': {
        const tId = targetIds[0];
        const target = getPlayer(room, tId);
        const ts = ll.playerState[tId];
        const targetCard = ts.hand[0];

        if (targetCard && targetCard.id === 'ASSASSIN') {
          pushFx(room, 'LL_ASSASSIN_COUNTER', { assassinId: tId, guardId: actorId });
          addLog(room, `🗡️ ${target.name} lật Sát Thủ (0) phản đòn hạ gục ${actor.name}!`, 'danger');
          const ended = eliminatePlayer(room, actorId, 'Dính bẫy Sát Thủ của ' + target.name);
          if (ended) return;

          ts.discards.push(ts.hand.shift());
          const { card: drawn } = drawTopOrHidden(room);
          if (drawn) {
            ts.hand.push(drawn);
            pushFx(room, 'LL_DRAW', { toId: tId, count: 1 });
          }
          advanceTurnOrShowdown(room);
          return;
        }

        if (targetCard && targetCard.value === guessValue) {
          addLog(room, `🎯 ${actor.name} đoán trúng bài của ${target.name} là [${guessValue}] ${targetCard.name}!`, 'danger');
          const ended = eliminatePlayer(room, tId, `Bị Lính Canh đoán trúng [${guessValue}] ${targetCard.name}`);
          if (!ended) advanceTurnOrShowdown(room);
          return;
        }

        addLog(room, `❌ ${actor.name} đoán ${target.name} cầm số ${guessValue} — không trúng.`, 'info');
        advanceTurnOrShowdown(room);
        break;
      }

      case 'PRIEST': {
        const tId = targetIds[0];
        const target = getPlayer(room, tId);
        const tCard = ll.playerState[tId].hand[0];
        pushFx(room, 'LL_PEEK', { fromId: actorId, targetIds: [tId] });
        enterResolvePhase(
          room,
          {
            kind: 'PRIEST_PEEK',
            actorId,
            deciderId: actorId,
            targetIds: [tId],
            revealedCards: [{ playerId: tId, playerName: target.name, card: tCard }],
          },
          () => handleResolveAction(room, actorId, { action: 'ACK' }),
        );
        break;
      }

      case 'BARONESS': {
        const revealedCards = targetIds.map((tId) => ({
          playerId: tId,
          playerName: getPlayer(room, tId)?.name || '?',
          card: ll.playerState[tId].hand[0],
        }));
        pushFx(room, 'LL_PEEK', { fromId: actorId, targetIds });
        enterResolvePhase(
          room,
          {
            kind: 'BARONESS_PEEK',
            actorId,
            deciderId: actorId,
            targetIds,
            revealedCards,
          },
          () => handleResolveAction(room, actorId, { action: 'ACK' }),
        );
        break;
      }

      case 'CARDINAL': {
        const [idA, idB] = targetIds;
        const pA = getPlayer(room, idA);
        const pB = getPlayer(room, idB);
        const handA = ll.playerState[idA].hand;
        const handB = ll.playerState[idB].hand;
        ll.playerState[idA].hand = handB;
        ll.playerState[idB].hand = handA;
        pushFx(room, 'LL_SWAP', { playerA: idA, playerB: idB });
        addLog(room, `⛪ Hồng Y ${actor.name} tráo bài giữa ${pA.name} và ${pB.name}.`, 'info');

        if (idA === actorId || idB === actorId) {
          const otherId = idA === actorId ? idB : idA;
          const otherPlayer = getPlayer(room, otherId);
          const otherCard = ll.playerState[otherId].hand[0];
          enterResolvePhase(
            room,
            {
              kind: 'CARDINAL_PEEK_SHOW',
              actorId,
              deciderId: actorId,
              targetIds: [idA, idB],
              revealedCards: [{ playerId: otherId, playerName: otherPlayer.name, card: otherCard }],
            },
            () => handleResolveAction(room, actorId, { action: 'ACK' }),
          );
        } else {
          enterResolvePhase(
            room,
            {
              kind: 'CARDINAL_PEEK_PICK',
              actorId,
              deciderId: actorId,
              targetIds: [idA, idB],
              revealedCards: null,
            },
            () => handleResolveAction(room, actorId, { action: 'PEEK_PICK', targetId: idA }),
          );
        }
        break;
      }

      case 'BARON':
      case 'DOWAGER_QUEEN': {
        const tId = targetIds[0];
        const target = getPlayer(room, tId);
        const actorCard = ps.hand[0];
        const targetCard = ll.playerState[tId].hand[0];
        pushFx(room, 'LL_COMPARE', { fromId: actorId, toId: tId, cardId: card.id });

        let loserId = null;
        if (actorCard.value !== targetCard.value) {
          if (card.id === 'BARON') {
            loserId = actorCard.value < targetCard.value ? actorId : tId;
          } else {
            loserId = actorCard.value > targetCard.value ? actorId : tId;
          }
        }

        const loserPlayer = loserId ? getPlayer(room, loserId) : null;
        const outcomeLine = loserPlayer
          ? `${loserPlayer.name} bị loại (${card.id === 'BARON' ? 'số nhỏ hơn' : 'số cao hơn'}).`
          : 'Hai lá bằng điểm nhau — không ai bị loại!';

        pushPrivateNotice(
          room,
          [actorId, tId],
          `⚔️ Kết quả so bài (${card.name})`,
          [
            `${actor.name}: [${actorCard.value}] ${actorCard.name}`,
            `${target.name}: [${targetCard.value}] ${targetCard.name}`,
            outcomeLine,
          ],
          [
            { playerId: actorId, playerName: actor.name, card: actorCard },
            { playerId: tId, playerName: target.name, card: targetCard },
          ],
        );

        if (loserId) {
          addLog(room, `⚔️ ${card.name}: ${actor.name} so bài với ${target.name} → ${loserPlayer.name} bị loại!`, 'danger');
          const ended = eliminatePlayer(room, loserId, `Thua so bài ${card.name}`);
          if (ended) return;
        } else {
          addLog(room, `🤝 ${card.name}: ${actor.name} và ${target.name} hòa điểm!`, 'info');
        }
        advanceTurnOrShowdown(room);
        break;
      }

      case 'PRINCE': {
        const tId = targetIds[0];
        const target = getPlayer(room, tId);
        const ts = ll.playerState[tId];
        const discarded = ts.hand.shift();
        if (discarded) {
          ts.discards.push(discarded);
          addLog(room, `👑 Hoàng Tử ép ${target.name} bỏ [${discarded.value}] ${discarded.name}.`, 'info');
          if (discarded.id === 'PRINCESS') {
            const ended = eliminatePlayer(room, tId, 'Bị Hoàng Tử ép bỏ Công Chúa!');
            if (!ended) advanceTurnOrShowdown(room);
            return;
          }
        }
        const { card: drawn } = drawTopOrHidden(room);
        if (drawn) {
          ts.hand.push(drawn);
          pushFx(room, 'LL_DRAW', { toId: tId, count: 1 });
        }
        advanceTurnOrShowdown(room);
        break;
      }

      case 'KING': {
        const tId = targetIds[0];
        const target = getPlayer(room, tId);
        const ts = ll.playerState[tId];
        const myHand = ps.hand;
        ps.hand = ts.hand;
        ts.hand = myHand;
        pushFx(room, 'LL_SWAP', { playerA: actorId, playerB: tId });
        addLog(room, `🤴 Nhà Vua ${actor.name} đổi bài với ${target.name}.`, 'info');
        advanceTurnOrShowdown(room);
        break;
      }

      case 'BISHOP': {
        const tId = targetIds[0];
        const target = getPlayer(room, tId);
        const ts = ll.playerState[tId];
        const targetCard = ts.hand[0];

        if (targetCard && targetCard.value === guessValue) {
          addLog(room, `⛪ Giám Mục ${actor.name} đoán trúng bài của ${target.name} là [${guessValue}] ${targetCard.name}!`, 'success');
          const ended = awardTokens(room, actorId, 1, 'Giám Mục đoán đúng');
          if (ended) return;

          enterResolvePhase(
            room,
            {
              kind: 'BISHOP_DECIDE',
              actorId,
              deciderId: tId,
              targetIds: [tId],
              revealedCards: null,
            },
            () => handleResolveAction(room, tId, { action: 'BISHOP_KEEP' }),
          );
          return;
        }

        addLog(room, `❌ Giám Mục ${actor.name} đoán ${target.name} cầm số ${guessValue} — không trúng.`, 'info');
        advanceTurnOrShowdown(room);
        break;
      }

      default:
        advanceTurnOrShowdown(room);
    }
  }

  function handleResolveAction(room, playerId, payload = {}) {
    const ll = room.ll;
    if (!ll || room.phase !== LL_PHASES.LL_RESOLVE_CARD || !ll.pendingResolve) {
      return { ok: false, error: 'Không có thao tác chờ xử lý.' };
    }
    const pending = ll.pendingResolve;
    if (pending.deciderId !== playerId) {
      return { ok: false, error: 'Chưa tới lượt bạn xác nhận bước này.' };
    }

    const action = payload.action;
    if (pending.kind === 'PRIEST_PEEK' || pending.kind === 'BARONESS_PEEK' || pending.kind === 'CARDINAL_PEEK_SHOW') {
      if (action !== 'ACK') {
        return { ok: false, error: 'Hành động xác nhận không hợp lệ.' };
      }
      ll.pendingResolve = null;
      advanceTurnOrShowdown(room);
      return { ok: true };
    }

    if (pending.kind === 'CARDINAL_PEEK_PICK') {
      if (action !== 'PEEK_PICK' || !pending.targetIds.includes(payload.targetId)) {
        return { ok: false, error: 'Hãy chọn 1 trong 2 người vừa tráo bài để xem.' };
      }
      const pickedPlayer = getPlayer(room, payload.targetId);
      const pickedCard = ll.playerState[payload.targetId]?.hand[0] || null;
      pushFx(room, 'LL_PEEK', { fromId: playerId, targetIds: [payload.targetId] });
      enterResolvePhase(
        room,
        {
          kind: 'CARDINAL_PEEK_SHOW',
          actorId: pending.actorId,
          deciderId: pending.actorId,
          targetIds: pending.targetIds,
          revealedCards: [{ playerId: payload.targetId, playerName: pickedPlayer?.name || '?', card: pickedCard }],
        },
        () => handleResolveAction(room, pending.actorId, { action: 'ACK' }),
      );
      return { ok: true };
    }

    if (pending.kind === 'BISHOP_DECIDE') {
      if (action !== 'BISHOP_KEEP' && action !== 'BISHOP_REDRAW') {
        return { ok: false, error: 'Hãy chọn Giữ nguyên hoặc Đổi bài mới.' };
      }
      const target = getPlayer(room, playerId);
      const ts = ll.playerState[playerId];
      ll.pendingResolve = null;

      if (action === 'BISHOP_KEEP') {
        addLog(room, `🛡️ ${target.name} chọn giữ nguyên lá bài trước Giám Mục.`, 'info');
        advanceTurnOrShowdown(room);
        return { ok: true };
      }

      const discarded = ts.hand.shift();
      if (discarded) {
        ts.discards.push(discarded);
        addLog(room, `🔄 ${target.name} bỏ [${discarded.value}] ${discarded.name} để rút bài mới.`, 'info');
        if (discarded.id === 'PRINCESS') {
          const ended = eliminatePlayer(room, playerId, 'Bỏ Công Chúa khi đổi bài Giám Mục!');
          if (!ended) advanceTurnOrShowdown(room);
          return { ok: true };
        }
      }
      const { card: drawn } = drawTopOrHidden(room);
      if (drawn) {
        ts.hand.push(drawn);
        pushFx(room, 'LL_DRAW', { toId: playerId, count: 1 });
      }
      advanceTurnOrShowdown(room);
      return { ok: true };
    }

    return { ok: false, error: 'Loại thao tác chờ không được hỗ trợ.' };
  }

  function handleNextRound(room, requesterId) {
    const ll = room.ll;
    if (!ll || room.phase !== LL_PHASES.LL_ROUND_OVER) {
      return { ok: false, error: 'Hiện không ở màn hình tổng kết vòng.' };
    }
    if (!getPlayer(room, requesterId)) {
      return { ok: false, error: 'Người chơi không hợp lệ.' };
    }
    if (room.hostId === requesterId) {
      startNextRound(room);
      return { ok: true };
    }
    if (!ll._nextRoundReadyIds.includes(requesterId)) {
      ll._nextRoundReadyIds.push(requesterId);
    }
    const connectedCount = room.players.filter((p) => p.connected).length || room.players.length;
    if (ll._nextRoundReadyIds.length >= connectedCount) {
      startNextRound(room);
    }
    return { ok: true };
  }

  function isMutedMidRound(room, player) {
    const activePlay = room.phase === LL_PHASES.LL_PLAY_CARD || room.phase === LL_PHASES.LL_RESOLVE_CARD;
    return activePlay && !player.alive;
  }

  function handleChat(room, playerId, rawText) {
    const ll = room.ll;
    if (!ll) return { ok: false, error: 'Trò chơi chưa bắt đầu.' };
    const player = getPlayer(room, playerId);
    if (!player) return { ok: false, error: 'Người chơi không tồn tại.' };
    if (isMutedMidRound(room, player)) {
      return { ok: false, error: 'Bạn đã bị loại vòng này — chờ hết vòng để trò chuyện tiếp.' };
    }
    const text = String(rawText || '').trim().slice(0, 300);
    if (!text) return { ok: false, error: 'Tin nhắn trống.' };

    pushChatMessage(room, { senderId: playerId, senderName: player.name, text });
    return { ok: true };
  }

  function handleReaction(room, playerId, targetId, reaction) {
    const ll = room.ll;
    if (!ll) return { ok: false, error: 'Trò chơi chưa bắt đầu.' };
    const player = getPlayer(room, playerId);
    if (!player) return { ok: false, error: 'Người chơi không tồn tại.' };
    if (isMutedMidRound(room, player)) {
      return { ok: false, error: 'Bạn đã bị loại vòng này — chờ hết vòng để gửi biểu cảm.' };
    }
    if (reaction !== LL_REACTIONS.TRUST && reaction !== LL_REACTIONS.SUSPECT) {
      return { ok: false, error: 'Biểu cảm không hợp lệ.' };
    }
    if (!getPlayer(room, targetId)) {
      return { ok: false, error: 'Mục tiêu không tồn tại.' };
    }

    const now = Date.now();
    const lastTs = ll._reactionCooldown[playerId] || 0;
    if (now - lastTs < LL_REACTION_COOLDOWN_MS) {
      return { ok: false, error: 'Bạn thao tác quá nhanh, vui lòng chờ giây lát.' };
    }
    ll._reactionCooldown[playerId] = now;
    ll.reactions[targetId] = { fromId: playerId, targetId, reaction, ts: now };
    pushFx(room, 'SEAT_REACTION', { fromId: playerId, toId: targetId, reaction });
    return { ok: true };
  }

  function buildRevealedCounts(room) {
    const ll = room.ll;
    const counts = {};
    for (const def of LL_CARD_LIST) {
      const total = ll.deckSize === 32 ? def.copies32 : def.copies16;
      if (total > 0) {
        counts[def.id] = { total, revealed: 0 };
      }
    }
    const mark = (card) => {
      if (card && counts[card.id]) {
        counts[card.id].revealed += 1;
      }
    };
    ll.burnedFaceUpCards.forEach(mark);
    room.players.forEach((p) => {
      const ps = ll.playerState[p.id];
      if (ps) ps.discards.forEach(mark);
    });
    return counts;
  }

  function sanitizeStateForPlayer(room, viewerPlayerId) {
    const ll = room.ll;
    const currentPlayer = getCurrentPlayer(room);
    const activePlayerId =
      room.phase === LL_PHASES.LL_PLAY_CARD || room.phase === LL_PHASES.LL_RESOLVE_CARD
        ? (currentPlayer ? currentPlayer.id : null)
        : null;
    const revealAllHands = room.phase === LL_PHASES.LL_ROUND_OVER || room.phase === 'GAME_OVER';

    const playersView = room.players.map((p) => {
      const ps = ll.playerState[p.id] || { tokens: 0, protected: false, hand: [], discards: [] };
      const isSelf = p.id === viewerPlayerId;
      return {
        id: p.id,
        name: p.name,
        alive: p.alive,
        connected: p.connected,
        isHost: p.id === room.hostId,
        isSelf,
        tokens: ps.tokens,
        protected: Boolean(ps.protected),
        handCount: ps.hand.length,
        hand: isSelf || revealAllHands ? ps.hand.slice() : undefined,
        discards: ps.discards.slice(),
        jesterMarked: Boolean(ll.jesterMark && ll.jesterMark.targetId === p.id),
        jesterOwnerId: ll.jesterMark && ll.jesterMark.targetId === p.id ? ll.jesterMark.ownerId : null,
        sycophantMarked: ll.sycophantTargetId === p.id,
        lastReaction: ll.reactions[p.id] || null,
      };
    });

    let pendingResolveView = null;
    if (ll.pendingResolve) {
      const pr = ll.pendingResolve;
      const canSeePrivate = viewerPlayerId === pr.deciderId;
      pendingResolveView = {
        kind: pr.kind,
        actorId: pr.actorId,
        deciderId: pr.deciderId,
        targetIds: pr.targetIds.slice(),
        revealedCards: canSeePrivate && pr.revealedCards ? pr.revealedCards.slice() : null,
      };
    }

    const viewer = getPlayer(room, viewerPlayerId);
    const viewerState = ll.playerState[viewerPlayerId] || { tokens: 0, protected: false, hand: [], discards: [] };
    const mutedMidRound = Boolean(viewer && isMutedMidRound(room, viewer));
    const privateNotices = ll.privateNotices
      .filter((n) => n.viewerIds.includes(viewerPlayerId))
      .slice(-6);

    return {
      gameType: 'love-letter',
      code: room.code,
      hostId: room.hostId,
      myPlayerId: viewerPlayerId,
      phase: room.phase,
      round: ll.round,
      deckSize: ll.deckSize,
      deckCount: ll.deck.length,
      hasHiddenBurned: Boolean(ll.burnedHiddenCard),
      burnedFaceUpCards: ll.burnedFaceUpCards.slice(),
      targetTokens: ll.targetTokens,
      turnTimeoutSec: ll.turnTimeoutSec,
      activePlayerId,
      sycophantTargetId: ll.sycophantTargetId,
      jesterMark: ll.jesterMark ? { ...ll.jesterMark } : null,
      revealedCounts: buildRevealedCounts(room),
      players: playersView,
      myState: {
        hand: viewerState.hand.slice(),
        tokens: viewerState.tokens,
        protected: Boolean(viewerState.protected),
        alive: viewer ? viewer.alive : true,
        mustPlayCountess: mustDiscardCountess(viewerState.hand),
      },
      pendingResolve: pendingResolveView,
      privateNotices,
      lastPlayed: ll.lastPlayed,
      roundResult: ll.roundResult,
      nextRoundReadyIds: ll._nextRoundReadyIds.slice(),
      winnerIds: ll.winnerIds.slice(),
      matchEndReason: ll.matchEndReason,
      firstPlayerChallenge: sanitizeChallengeForPlayer(
        ll.firstPlayerChallenge,
        room.phase === LL_PHASES.LL_FIRST_PLAYER_RESULT,
        viewerPlayerId,
        room.players.length,
      ),
      chat: {
        messages: ll.chat.slice(-80),
        canSend: !mutedMidRound,
        lockReason: mutedMidRound ? 'Bạn đã bị loại vòng này — chờ hết vòng để trò chuyện tiếp.' : null,
      },
      canReact: !mutedMidRound,
      logs: ll.logs.slice(0, 40),
      fxEvents: snapshotFxEvents(room, '_llFxEvents'),
      timerEndsAt: ll.timerEndsAt,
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
    handleFirstPlayerPick,
    handleSkipFirstPlayerResult,
    handlePlayCard,
    handleResolveAction,
    handleNextRound,
    handleChat,
    handleReaction,
    sanitizeStateForPlayer,
  };
}

module.exports = { createLoveLetterEngine };
