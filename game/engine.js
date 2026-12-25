'use strict';

const crypto = require('crypto');
const {
  PLAYER_LIMITS,
  ROLES,
  FACTIONS,
  PHASES,
  DEFAULT_TIMERS_MS,
  ACTIONS,
  getRecommendedCopies,
  getTotalDeckSize,
  shuffle,
  buildDeck,
  canBlockForeignAid,
  getValidBlockRoles,
  getValidTargetsForAction,
  validateAction,
  getAvailableActionsForPlayer,
} = require('./rules');
const {
  FIRST_PLAYER_TIMERS_MS,
  createChallengeState,
  submitPick,
  resolveChallenge,
  sanitizeChallengeForPlayer,
} = require('./firstPlayerChallenge');
const {
  initFxState,
  pushFxEvent,
  clearFxEvents,
  snapshotFxEvents,
} = require('./fxQueue');
const { isGodModeEnabled, canViewerUseGodMode } = require('./spectatorGodMode');

function createGameEngine(onStateChange = () => {}, timersOverride = {}) {
  const timers = {
    FIRST_PLAYER_PICK: timersOverride.FIRST_PLAYER_PICK ?? DEFAULT_TIMERS_MS.FIRST_PLAYER_PICK ?? FIRST_PLAYER_TIMERS_MS.PICK,
    FIRST_PLAYER_RESULT: timersOverride.FIRST_PLAYER_RESULT ?? DEFAULT_TIMERS_MS.FIRST_PLAYER_RESULT ?? FIRST_PLAYER_TIMERS_MS.RESULT,
    WAITING_ACTION: timersOverride.WAITING_ACTION ?? DEFAULT_TIMERS_MS.WAITING_ACTION,
    REACTION_CHALLENGE: timersOverride.REACTION_CHALLENGE ?? DEFAULT_TIMERS_MS.REACTION_CHALLENGE,
    REACTION_BLOCK: timersOverride.REACTION_BLOCK ?? DEFAULT_TIMERS_MS.REACTION_BLOCK,
    RESOLVE_CARD: timersOverride.RESOLVE_CARD ?? DEFAULT_TIMERS_MS.RESOLVE_CARD,
  };

  function createRoom(roomCode) {
    return {
      code: roomCode,
      hostId: null,
      phase: PHASES.LOBBY,
      godModeSpectate: true,
      config: {
        roleMode: 6,
        copiesPerRole: 3,
        manualCopies: false,
        reformation: true,
      },
      players: [],
      deck: [],
      treasury: 0,
      currentTurnIndex: 0,
      firstPlayerChallenge: null,
      pending: null,
      winnerId: null,
      logs: [],
      fxEvents: [],
      _fxSeq: 0,
      timerEndsAt: null,
      _timerHandle: null,
      _stepSeq: 0,
      _continuation: null,
    };
  }

  function pushFx(room, type, payload = {}) {
    pushFxEvent(room, type, payload, { maxSize: 16 });
  }

  function formatDurationText(ms) {
    const totalSec = Math.max(1, Math.round(ms / 1000));
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    if (mins > 0 && secs > 0) return `${mins} phút ${secs} giây`;
    if (mins > 0) return `${mins} phút`;
    return `${secs} giây`;
  }

  function addLog(room, text, type = 'info') {
    room.logs.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ts: Date.now(),
      text,
      type,
    });
    if (room.logs.length > 80) {
      room.logs.length = 80;
    }
  }

  function clearTimer(room) {
    if (room._timerHandle) {
      clearTimeout(room._timerHandle);
      room._timerHandle = null;
    }
    room.timerEndsAt = null;
  }

  function bumpStep(room) {
    clearTimer(room);
    room._stepSeq += 1;
    return room._stepSeq;
  }

  function scheduleTimeout(room, durationMs, handler) {
    clearTimer(room);
    const seq = room._stepSeq;
    room.timerEndsAt = Date.now() + durationMs;
    room._timerHandle = setTimeout(() => {
      if (room._stepSeq !== seq) return;
      room._timerHandle = null;
      room.timerEndsAt = null;
      handler();
      onStateChange(room);
    }, durationMs);
  }

  function syncRecommendedCopies(room) {
    if (!room.config.manualCopies) {
      room.config.copiesPerRole = getRecommendedCopies(room.players.length);
    }
  }

  function getPlayer(room, playerId) {
    return room.players.find((p) => p.id === playerId) || null;
  }

  function getRoleName(roleId) {
    return ROLES[roleId] ? ROLES[roleId].name : roleId;
  }

  function getFaceDownIndices(player) {
    const indices = [];
    for (let i = 0; i < player.cards.length; i += 1) {
      if (!player.cards[i].revealed) indices.push(i);
    }
    return indices;
  }

  function syncAliveStatus(player) {
    player.alive = player.cards.some((c) => !c.revealed);
  }

  function addPlayer(room, rawName, socketId, existingToken = null) {
    if (room.phase !== PHASES.LOBBY) {
      return { ok: false, error: 'Ván đấu đang diễn ra, không thể vào phòng mới.' };
    }
    if (room.players.length >= PLAYER_LIMITS.MAX) {
      return { ok: false, error: `Phòng đã đủ tối đa ${PLAYER_LIMITS.MAX} người.` };
    }
    const name = String(rawName || '').trim().slice(0, 20);
    if (!name) {
      return { ok: false, error: 'Vui lòng nhập tên người chơi.' };
    }
    const duplicate = room.players.some((p) => p.name.toLowerCase() === name.toLowerCase());
    if (duplicate) {
      return { ok: false, error: 'Tên này đã có người dùng trong phòng.' };
    }

    const player = {
      id: crypto.randomUUID(),
      token: existingToken || crypto.randomUUID(),
      socketId,
      name,
      coins: 0,
      faction: null,
      cards: [],
      alive: true,
      connected: true,
    };

    room.players.push(player);
    if (!room.hostId) {
      room.hostId = player.id;
    }
    syncRecommendedCopies(room);
    return { ok: true, player };
  }

  function reconnectPlayer(room, playerToken, socketId) {
    if (!playerToken) {
      return { ok: false, error: 'Thiếu token kết nối lại.' };
    }
    const player = room.players.find((p) => p.token === playerToken);
    if (!player) {
      return { ok: false, error: 'Không tìm thấy ghế của bạn trong phòng.' };
    }
    player.socketId = socketId;
    player.connected = true;
    return { ok: true, player };
  }

  function setDisconnected(room, socketId) {
    const player = room.players.find((p) => p.socketId === socketId);
    if (!player) return null;
    player.connected = false;
    return player;
  }

  function removePlayerInLobby(room, playerId) {
    if (room.phase !== PHASES.LOBBY) {
      return { ok: false, error: 'Không thể rời ghế khi ván đang chạy.' };
    }
    const idx = room.players.findIndex((p) => p.id === playerId);
    if (idx === -1) {
      return { ok: false, error: 'Không tìm thấy người chơi.' };
    }
    const [removed] = room.players.splice(idx, 1);
    if (room.hostId === removed.id) {
      room.hostId = room.players.length > 0 ? room.players[0].id : null;
    }
    syncRecommendedCopies(room);
    return { ok: true, removed };
  }

  function kickPlayerInLobby(room, requesterId, targetPlayerId) {
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có quyền kick.' };
    }
    if (requesterId === targetPlayerId) {
      return { ok: false, error: 'Không thể tự kick chính mình.' };
    }
    return removePlayerInLobby(room, targetPlayerId);
  }

  function updateConfig(room, requesterId, patch = {}) {
    if (room.phase !== PHASES.LOBBY) {
      return { ok: false, error: 'Chỉ chỉnh được cấu hình ở sảnh chờ.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được chỉnh cấu hình.' };
    }

    if (patch.roleMode !== undefined) {
      const mode = Number(patch.roleMode);
      if (mode !== 5 && mode !== 6) {
        return { ok: false, error: 'Chế độ nhân vật chỉ hỗ trợ 5 hoặc 6.' };
      }
      room.config.roleMode = mode;
    }

    if (patch.reformation !== undefined) {
      room.config.reformation = Boolean(patch.reformation);
    }

    const recommended = getRecommendedCopies(room.players.length);
    if (patch.useRecommended === true) {
      room.config.manualCopies = false;
      room.config.copiesPerRole = recommended;
    } else if (patch.copiesPerRole !== undefined) {
      const copies = Number(patch.copiesPerRole);
      if (copies !== 3 && copies !== 4) {
        return { ok: false, error: 'Số lá/nhân vật chỉ hỗ trợ 3 hoặc 4.' };
      }
      room.config.copiesPerRole = copies;
      room.config.manualCopies = copies !== recommended;
    }

    return { ok: true };
  }

  function startGame(room, requesterId) {
    if (room.phase !== PHASES.LOBBY) {
      return { ok: false, error: 'Ván đấu đã bắt đầu rồi.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có thể bắt đầu game.' };
    }
    if (room.players.length < PLAYER_LIMITS.MIN) {
      return { ok: false, error: `Cần tối thiểu ${PLAYER_LIMITS.MIN} người chơi để bắt đầu.` };
    }
    if (room.players.length > PLAYER_LIMITS.MAX) {
      return { ok: false, error: `Phòng tối đa ${PLAYER_LIMITS.MAX} người chơi.` };
    }

    bumpStep(room);
    room.deck = buildDeck(room.config.roleMode, room.config.copiesPerRole);
    room.treasury = 0;
    room.winnerId = null;
    room.firstPlayerChallenge = null;
    room.pending = null;
    room._continuation = null;
    room.logs = [];
    initFxState(room);

    room.players.forEach((p, idx) => {
      const c1 = room.deck.pop();
      const c2 = room.deck.pop();
      p.cards = [
        { role: c1, revealed: false },
        { role: c2, revealed: false },
      ];
      p.coins = 2;
      p.alive = true;
      p.faction = room.config.reformation
        ? idx % 2 === 0
          ? FACTIONS.LOYALIST.id
          : FACTIONS.REFORMIST.id
        : null;
    });

    room.currentTurnIndex = -1;
    pushFx(room, 'DEAL_CARDS', {
      playerIds: room.players.map((p) => p.id),
      count: 2,
    });
    addLog(
      room,
      `Ván đấu bắt đầu! (${room.players.length} người, ${room.config.roleMode} nhân vật, ${room.config.copiesPerRole} lá/nhân vật, ${room.config.reformation ? 'Bật Phe phái' : 'Tắt Phe phái'}).`,
      'system',
    );
    startFirstPlayerChallenge(room);
    return { ok: true };
  }

  function startFirstPlayerChallenge(room, forcedQuestionId = null) {
    bumpStep(room);
    room.phase = PHASES.FIRST_PLAYER_PICK;
    room.pending = null;
    room._continuation = null;
    room.currentTurnIndex = -1;
    room.firstPlayerChallenge = createChallengeState(room.players, { forcedQuestionId });
    const q = room.firstPlayerChallenge.question;
    addLog(
      room,
      `🎲 Đấu trí chọn người đi đầu tiên: ${q.icon} ${q.title} (${formatDurationText(timers.FIRST_PLAYER_PICK)})!`,
      'system',
    );

    scheduleTimeout(room, timers.FIRST_PLAYER_PICK, () => {
      if (room.phase !== PHASES.FIRST_PLAYER_PICK) return;
      resolveFirstPlayerChallenge(room);
    });
  }

  function handleFirstPlayerPick(room, playerId, number) {
    if (room.phase !== PHASES.FIRST_PLAYER_PICK || !room.firstPlayerChallenge) {
      return { ok: false, error: 'Hiện không ở pha chọn số giành lượt đi đầu.' };
    }
    const validIds = room.players.map((p) => p.id);
    const res = submitPick(room.firstPlayerChallenge, playerId, number, validIds);
    if (!res.ok) return res;
    if (res.allPicked) {
      resolveFirstPlayerChallenge(room);
    }
    return { ok: true };
  }

  function resolveFirstPlayerChallenge(room) {
    if (!room.firstPlayerChallenge) return;
    bumpStep(room);
    const result = resolveChallenge(room.firstPlayerChallenge, room.players);
    room.firstPlayerChallenge.result = result;
    room.currentTurnIndex = result.winnerIndex;
    room.phase = PHASES.FIRST_PLAYER_RESULT;

    addLog(room, result.summaryText, 'system');
    if (result.formulaText) {
      addLog(room, `📊 ${result.formulaText}`, 'info');
    }

    scheduleTimeout(room, timers.FIRST_PLAYER_RESULT, () => {
      if (room.phase !== PHASES.FIRST_PLAYER_RESULT) return;
      enterWaitingAction(room);
    });
  }

  function handleFirstPlayerSkipResult(room, playerId) {
    if (room.phase !== PHASES.FIRST_PLAYER_RESULT) {
      return { ok: false, error: 'Hiện không ở màn hình kết quả chọn người đi đầu.' };
    }
    if (room.hostId !== playerId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có thể chuyển nhanh vào lượt 1.' };
    }
    enterWaitingAction(room);
    return { ok: true };
  }

  function restartToLobby(room, requesterId) {
    if (room.phase !== PHASES.GAME_OVER) {
      return { ok: false, error: 'Chỉ mở lại sảnh khi ván đã kết thúc.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có thể mở ván mới.' };
    }
    bumpStep(room);
    room.phase = PHASES.LOBBY;
    room.deck = [];
    room.treasury = 0;
    room.firstPlayerChallenge = null;
    room.pending = null;
    room._continuation = null;
    room.winnerId = null;
    room.currentTurnIndex = 0;
    room.logs = [];
    initFxState(room);
    for (const p of room.players) {
      p.cards = [];
      p.coins = 0;
      p.faction = null;
      p.alive = true;
    }
    syncRecommendedCopies(room);
    return { ok: true };
  }

  function checkWinner(room) {
    const alivePlayers = room.players.filter((p) => p.alive);
    if (alivePlayers.length <= 1) {
      bumpStep(room);
      room.phase = PHASES.GAME_OVER;
      room.firstPlayerChallenge = null;
      room.pending = null;
      room._continuation = null;
      room.winnerId = alivePlayers.length === 1 ? alivePlayers[0].id : null;
      if (alivePlayers.length === 1) {
        addLog(room, `🏆 ${alivePlayers[0].name} là người sống sót cuối cùng và giành chiến thắng!`, 'win');
      }
      return true;
    }
    return false;
  }

  function enterWaitingAction(room) {
    if (checkWinner(room)) return;
    bumpStep(room);
    room.phase = PHASES.WAITING_ACTION;
    room.firstPlayerChallenge = null;
    room.pending = null;
    room._continuation = null;
    if (room.currentTurnIndex < 0 || room.currentTurnIndex >= room.players.length) {
      room.currentTurnIndex = 0;
    }

    const actor = room.players[room.currentTurnIndex];
    if (!actor || !actor.alive) {
      advanceTurn(room);
      return;
    }

    scheduleTimeout(room, timers.WAITING_ACTION, () => {
      if (room.phase !== PHASES.WAITING_ACTION) return;
      const current = room.players[room.currentTurnIndex];
      if (!current || !current.alive) return;

      if (current.coins >= 10) {
        const validTargets = getValidTargetsForAction(room, current, 'COUP');
        if (validTargets.length > 0) {
          addLog(room, `⏱️ Hết giờ lượt, ${current.name} tự động Đảo chính.`, 'timeout');
          handleAction(room, current.id, 'COUP', validTargets[0]);
          return;
        }
      }
      addLog(room, `⏱️ Hết giờ lượt, ${current.name} tự động Thu nhập (+1 xu).`, 'timeout');
      handleAction(room, current.id, 'INCOME', null);
    });
  }

  function advanceTurn(room) {
    if (checkWinner(room)) return;
    const total = room.players.length;
    for (let step = 1; step <= total; step += 1) {
      const nextIdx = (room.currentTurnIndex + step) % total;
      if (room.players[nextIdx].alive) {
        room.currentTurnIndex = nextIdx;
        enterWaitingAction(room);
        return;
      }
    }
    checkWinner(room);
  }

  function swapProvenCardWithDeck(room, player, provenRole) {
    const idx = player.cards.findIndex((c) => !c.revealed && c.role === provenRole);
    if (idx === -1) return null;
    room.deck.push(provenRole);
    room.deck = shuffle(room.deck);
    const replacement = room.deck.pop();
    player.cards[idx].role = replacement;
    return replacement;
  }

  function revealCardAtIndex(room, player, cardIndex, reason) {
    const card = player.cards[cardIndex];
    if (!card || card.revealed) return false;
    card.revealed = true;
    syncAliveStatus(player);
    pushFx(room, 'LOSE_CARD', {
      playerId: player.id,
      role: card.role,
      eliminated: !player.alive,
    });
    addLog(
      room,
      `💀 ${player.name} mất lá ${getRoleName(card.role)} (${reason}).${player.alive ? '' : ' Đã bị loại!'}`,
      'lose',
    );
    return true;
  }

  function promptLoseCard(room, victimId, reason, onResolved) {
    const victim = getPlayer(room, victimId);
    if (!victim) {
      onResolved();
      return;
    }
    const downIndices = getFaceDownIndices(victim);
    if (downIndices.length === 0) {
      syncAliveStatus(victim);
      if (!checkWinner(room)) onResolved();
      return;
    }
    if (downIndices.length === 1) {
      revealCardAtIndex(room, victim, downIndices[0], reason);
      if (!checkWinner(room)) {
        onResolved();
      }
      return;
    }

    bumpStep(room);
    room.phase = PHASES.RESOLVE_LOSE_CARD;
    room._continuation = onResolved;
    room.pending = {
      ...room.pending,
      loseCard: {
        playerId: victimId,
        reason,
      },
    };

    scheduleTimeout(room, timers.RESOLVE_CARD, () => {
      if (room.phase !== PHASES.RESOLVE_LOSE_CARD) return;
      const p = getPlayer(room, victimId);
      const remaining = p ? getFaceDownIndices(p) : [];
      if (remaining.length > 0) {
        addLog(room, `⏱️ Hết giờ chọn bài mất, hệ thống tự lật 1 lá của ${p.name}.`, 'timeout');
        handleLoseCard(room, victimId, remaining[0]);
      } else if (!checkWinner(room)) {
        const cont = room._continuation;
        room._continuation = null;
        if (cont) cont();
      }
    });
  }

  function handleLoseCard(room, playerId, cardIndex) {
    if (room.phase !== PHASES.RESOLVE_LOSE_CARD || !room.pending || !room.pending.loseCard) {
      return { ok: false, error: 'Hiện không ở pha chọn lá bài mất.' };
    }
    if (room.pending.loseCard.playerId !== playerId) {
      return { ok: false, error: 'Không phải bạn chọn bài mất.' };
    }
    const player = getPlayer(room, playerId);
    const idx = Number(cardIndex);
    if (!player || !Number.isInteger(idx) || !player.cards[idx] || player.cards[idx].revealed) {
      return { ok: false, error: 'Lá bài chọn không hợp lệ.' };
    }

    const reason = room.pending.loseCard.reason;
    const continuation = room._continuation;
    bumpStep(room);
    room.pending.loseCard = null;
    room._continuation = null;

    revealCardAtIndex(room, player, idx, reason);
    if (!checkWinner(room) && continuation) {
      continuation();
    }
    return { ok: true };
  }

  function resolveAssassinateDoubleLoss(room, actor, victim, challengeReason) {
    if (!victim) {
      if (!checkWinner(room)) advanceTurn(room);
      return;
    }
    const downIndices = getFaceDownIndices(victim);
    if (downIndices.length === 0) {
      syncAliveStatus(victim);
      if (!checkWinner(room)) advanceTurn(room);
      return;
    }
    if (downIndices.length === 1) {
      revealCardAtIndex(room, victim, downIndices[0], challengeReason);
      if (!checkWinner(room)) advanceTurn(room);
      return;
    }
    // Victim has 2 face-down cards and is guaranteed to lose both:
    // 1 for losing the challenge + 1 for the unblockable assassination.
    revealCardAtIndex(room, victim, downIndices[0], challengeReason);
    if (actor && actor.alive) {
      pushFx(room, 'ASSASSINATE', { fromId: actor.id, toId: victim.id });
      addLog(room, `🗡️ ${actor.name} ám sát ${victim.name}!`, 'action');
      revealCardAtIndex(room, victim, downIndices[1], 'Bị Ám sát');
    }
    if (!checkWinner(room)) {
      advanceTurn(room);
    }
  }

  function enterReactionChallenge(room, challengeInfo) {
    const claimantId =
      challengeInfo.type === 'ACTION' ? challengeInfo.actorId : challengeInfo.blockerId;
    const eligibleIds = room.players
      .filter((p) => p.alive && p.id !== claimantId)
      .map((p) => p.id);

    if (eligibleIds.length === 0) {
      resolveUnchallenged(room, challengeInfo);
      return;
    }

    bumpStep(room);
    room.phase = PHASES.REACTION_CHALLENGE;
    room.pending = {
      ...challengeInfo,
      eligibleIds,
      passedIds: [],
    };

    scheduleTimeout(room, timers.REACTION_CHALLENGE, () => {
      if (room.phase !== PHASES.REACTION_CHALLENGE) return;
      resolveUnchallenged(room, room.pending);
    });
  }

  function resolveUnchallenged(room, pending) {
    if (!pending) return;
    if (pending.type === 'ACTION') {
      continueActionAfterNoChallenge(room, pending);
    } else if (pending.type === 'BLOCK') {
      const blocker = getPlayer(room, pending.blockerId);
      addLog(
        room,
        `🛡️ Không ai thách thức, ${blocker ? blocker.name : 'đối thủ'} chặn thành công!`,
        'block',
      );
      advanceTurn(room);
    }
  }

  function continueActionAfterNoChallenge(room, pending, excludedBlockerIds = []) {
    const def = ACTIONS[pending.actionId];
    if (pending.targetId) {
      const target = getPlayer(room, pending.targetId);
      if (!target || !target.alive) {
        advanceTurn(room);
        return;
      }
    }
    if (def && def.blockableBy.length > 0) {
      enterReactionBlock(room, pending, excludedBlockerIds);
    } else {
      executeAction(room, pending);
    }
  }

  function enterReactionBlock(room, pendingAction, excludedBlockerIds = []) {
    const actor = getPlayer(room, pendingAction.actorId);
    const target = pendingAction.targetId ? getPlayer(room, pendingAction.targetId) : null;

    if (!actor || !actor.alive) {
      advanceTurn(room);
      return;
    }
    if (pendingAction.targetId && (!target || !target.alive)) {
      advanceTurn(room);
      return;
    }

    let eligibleIds = [];
    if (pendingAction.actionId === 'FOREIGN_AID') {
      eligibleIds = room.players
        .filter((p) => canBlockForeignAid(room, actor, p))
        .map((p) => p.id);
    } else if (pendingAction.actionId === 'ASSASSINATE' || pendingAction.actionId === 'STEAL') {
      eligibleIds = target && target.alive ? [target.id] : [];
    }

    if (excludedBlockerIds.length > 0) {
      eligibleIds = eligibleIds.filter((id) => !excludedBlockerIds.includes(id));
    }

    if (eligibleIds.length === 0) {
      executeAction(room, pendingAction);
      return;
    }

    bumpStep(room);
    room.phase = PHASES.REACTION_BLOCK;
    room.pending = {
      type: 'ACTION',
      actionId: pendingAction.actionId,
      actorId: pendingAction.actorId,
      targetId: pendingAction.targetId,
      eligibleIds,
      passedIds: [],
    };

    scheduleTimeout(room, timers.REACTION_BLOCK, () => {
      if (room.phase !== PHASES.REACTION_BLOCK) return;
      executeAction(room, room.pending);
    });
  }

  function executeAction(room, pending) {
    if (!pending) return;
    const actor = getPlayer(room, pending.actorId);
    const target = pending.targetId ? getPlayer(room, pending.targetId) : null;

    if (!actor || !actor.alive) {
      advanceTurn(room);
      return;
    }
    if (pending.targetId && (!target || !target.alive)) {
      advanceTurn(room);
      return;
    }

    switch (pending.actionId) {
      case 'FOREIGN_AID': {
        actor.coins += 2;
        pushFx(room, 'COIN_GAIN', { toId: actor.id, amount: 2, source: 'center' });
        addLog(room, `💰 ${actor.name} nhận 2 xu Viện trợ nước ngoài.`, 'action');
        advanceTurn(room);
        break;
      }
      case 'TAX': {
        actor.coins += 3;
        pushFx(room, 'COIN_GAIN', { toId: actor.id, amount: 3, source: 'center' });
        addLog(room, `👑 ${actor.name} thu thuế +3 xu (Công tước).`, 'action');
        advanceTurn(room);
        break;
      }
      case 'EMBEZZLE': {
        const amount = room.treasury;
        actor.coins += amount;
        room.treasury = 0;
        pushFx(room, 'COIN_GAIN', { toId: actor.id, amount, source: 'treasury' });
        addLog(room, `🏦 ${actor.name} tham nhũng toàn bộ ${amount} xu từ Quỹ dự trữ!`, 'action');
        advanceTurn(room);
        break;
      }
      case 'STEAL': {
        const stolen = Math.min(2, target.coins);
        target.coins -= stolen;
        actor.coins += stolen;
        pushFx(room, 'STEAL', { fromId: target.id, toId: actor.id, amount: stolen });
        addLog(room, `🏴‍☠️ ${actor.name} cướp ${stolen} xu từ ${target.name}.`, 'action');
        advanceTurn(room);
        break;
      }
      case 'ASSASSINATE': {
        pushFx(room, 'ASSASSINATE', { fromId: actor.id, toId: target.id });
        addLog(room, `🗡️ ${actor.name} ám sát ${target.name}!`, 'action');
        promptLoseCard(room, target.id, 'Bị Ám sát', () => advanceTurn(room));
        break;
      }
      case 'EXCHANGE_AMBASSADOR':
      case 'EXCHANGE_INQUISITOR': {
        const drawCount = pending.actionId === 'EXCHANGE_AMBASSADOR' ? 2 : 1;
        const actualDraw = Math.min(drawCount, room.deck.length);
        const drawnRoles = [];
        for (let i = 0; i < actualDraw; i += 1) {
          drawnRoles.push(room.deck.pop());
        }
        const faceDownRoles = getFaceDownIndices(actor).map((idx) => actor.cards[idx].role);
        const keepCount = faceDownRoles.length;
        const pool = [...faceDownRoles, ...drawnRoles];

        bumpStep(room);
        room.phase = PHASES.RESOLVE_EXCHANGE;
        room.pending = {
          actionId: pending.actionId,
          actorId: actor.id,
          exchange: {
            playerId: actor.id,
            keepCount,
            pool,
          },
        };
        pushFx(room, 'DRAW_CARD', { toId: actor.id, count: actualDraw });
        addLog(
          room,
          `🃏 ${actor.name} rút ${actualDraw} lá bài để chọn đổi bài.`,
          'action',
        );

        scheduleTimeout(room, timers.RESOLVE_CARD, () => {
          if (room.phase !== PHASES.RESOLVE_EXCHANGE) return;
          const defaultKeep = [];
          for (let i = 0; i < keepCount; i += 1) defaultKeep.push(i);
          addLog(room, `⏱️ Hết giờ đổi bài, ${actor.name} giữ nguyên bài cũ.`, 'timeout');
          handleExchange(room, actor.id, defaultKeep);
        });
        break;
      }
      case 'EXAMINE': {
        pushFx(room, 'EXAMINE_START', { fromId: actor.id, toId: target.id });
        startExaminePick(room, actor.id, target.id);
        break;
      }
      default:
        advanceTurn(room);
    }
  }

  function startExaminePick(room, actorId, targetId) {
    const actor = getPlayer(room, actorId);
    const target = getPlayer(room, targetId);
    if (!actor || !actor.alive || !target || !target.alive) {
      advanceTurn(room);
      return;
    }

    const downIndices = getFaceDownIndices(target);
    if (downIndices.length === 0) {
      advanceTurn(room);
      return;
    }

    if (downIndices.length === 1) {
      enterExamineDecide(room, actorId, targetId, downIndices[0]);
      return;
    }

    bumpStep(room);
    room.phase = PHASES.RESOLVE_EXAMINE_PICK;
    room.pending = {
      actionId: 'EXAMINE',
      actorId,
      targetId,
      examine: {
        actorId,
        targetId,
        targetCardIndex: null,
        examinedRole: null,
      },
    };
    addLog(room, `🔍 ${target.name} đang chọn 1 lá bài úp để đưa ${actor.name} kiểm tra.`, 'action');

    scheduleTimeout(room, timers.RESOLVE_CARD, () => {
      if (room.phase !== PHASES.RESOLVE_EXAMINE_PICK) return;
      const t = getPlayer(room, targetId);
      const remaining = t ? getFaceDownIndices(t) : [];
      if (remaining.length > 0) {
        addLog(room, `⏱️ Hết giờ chọn bài soi, tự động đưa 1 lá của ${t.name}.`, 'timeout');
        handleExaminePick(room, targetId, remaining[0]);
      } else {
        advanceTurn(room);
      }
    });
  }

  function handleExaminePick(room, playerId, cardIndex) {
    if (room.phase !== PHASES.RESOLVE_EXAMINE_PICK || !room.pending || !room.pending.examine) {
      return { ok: false, error: 'Hiện không ở pha chọn bài để Thanh tra soi.' };
    }
    const { actorId, targetId } = room.pending.examine;
    if (targetId !== playerId) {
      return { ok: false, error: 'Chỉ mục tiêu bị soi mới chọn lá bài đưa ra.' };
    }
    const target = getPlayer(room, targetId);
    const idx = Number(cardIndex);
    if (!target || !Number.isInteger(idx) || !target.cards[idx] || target.cards[idx].revealed) {
      return { ok: false, error: 'Lá bài chọn không hợp lệ.' };
    }

    enterExamineDecide(room, actorId, targetId, idx);
    return { ok: true };
  }

  function enterExamineDecide(room, actorId, targetId, targetCardIndex) {
    const actor = getPlayer(room, actorId);
    const target = getPlayer(room, targetId);
    if (!actor || !actor.alive || !target || !target.alive || !target.cards[targetCardIndex]) {
      advanceTurn(room);
      return;
    }

    const examinedRole = target.cards[targetCardIndex].role;
    bumpStep(room);
    room.phase = PHASES.RESOLVE_EXAMINE_DECIDE;
    room.pending = {
      actionId: 'EXAMINE',
      actorId,
      targetId,
      examine: {
        actorId,
        targetId,
        targetCardIndex,
        examinedRole,
      },
    };
    addLog(room, `👁️ ${actor.name} đang xem 1 lá bài của ${target.name} và ra quyết định.`, 'action');

    scheduleTimeout(room, timers.RESOLVE_CARD, () => {
      if (room.phase !== PHASES.RESOLVE_EXAMINE_DECIDE) return;
      addLog(room, `⏱️ Hết giờ Thanh tra quyết định, mặc định cho ${target.name} giữ nguyên bài.`, 'timeout');
      handleExamineDecide(room, actorId, 'KEEP', null);
    });
  }

  function handleExamineDecide(room, playerId, decision, actorCardIndex = null) {
    if (room.phase !== PHASES.RESOLVE_EXAMINE_DECIDE || !room.pending || !room.pending.examine) {
      return { ok: false, error: 'Hiện không ở pha Thanh tra quyết định.' };
    }
    const { actorId, targetId, targetCardIndex } = room.pending.examine;
    if (playerId !== actorId) {
      return { ok: false, error: 'Chỉ Thanh tra mới có quyền quyết định.' };
    }
    const actor = getPlayer(room, actorId);
    const target = getPlayer(room, targetId);
    if (!actor || !target || !target.cards[targetCardIndex] || target.cards[targetCardIndex].revealed) {
      advanceTurn(room);
      return { ok: true };
    }

    if (decision === 'KEEP') {
      bumpStep(room);
      pushFx(room, 'EXAMINE_KEEP', { fromId: actor.id, toId: target.id });
      addLog(room, `🔍 ${actor.name} cho phép ${target.name} giữ nguyên lá bài vừa kiểm tra.`, 'action');
      advanceTurn(room);
      return { ok: true };
    }

    if (decision === 'FORCE_EXCHANGE') {
      bumpStep(room);
      const oldRole = target.cards[targetCardIndex].role;
      room.deck.push(oldRole);
      room.deck = shuffle(room.deck);
      target.cards[targetCardIndex].role = room.deck.pop();
      pushFx(room, 'RETURN_CARD', { fromId: target.id, count: 1 });
      pushFx(room, 'DRAW_CARD', { toId: target.id, count: 1 });
      addLog(room, `🔄 ${actor.name} ép ${target.name} bỏ lá vừa soi vào chồng bài và rút 1 lá mới.`, 'action');
      advanceTurn(room);
      return { ok: true };
    }

    if (decision === 'SWAP_HAND') {
      const actorDownIndices = getFaceDownIndices(actor);
      if (actorDownIndices.length === 0) {
        return { ok: false, error: 'Bạn không còn lá úp nào để tráo.' };
      }

      let chosenActorIdx;
      if (actorDownIndices.length === 1 && (actorCardIndex === null || actorCardIndex === undefined)) {
        chosenActorIdx = actorDownIndices[0];
      } else {
        const parsed = Number(actorCardIndex);
        if (!Number.isInteger(parsed) || !actorDownIndices.includes(parsed)) {
          return { ok: false, error: 'Vui lòng chọn 1 lá bài úp hợp lệ trên tay bạn để tráo.' };
        }
        chosenActorIdx = parsed;
      }

      bumpStep(room);
      const actorOldRole = actor.cards[chosenActorIdx].role;
      const targetOldRole = target.cards[targetCardIndex].role;
      actor.cards[chosenActorIdx].role = targetOldRole;
      target.cards[targetCardIndex].role = actorOldRole;

      pushFx(room, 'EXAMINE_SWAP', { fromId: actor.id, toId: target.id });
      addLog(
        room,
        `🤝 ${actor.name} đã tráo 1 lá bài trên tay với ${target.name} (chỉ 2 bên biết bài mới).`,
        'action',
      );
      advanceTurn(room);
      return { ok: true };
    }

    return { ok: false, error: 'Phương án Thanh tra không hợp lệ.' };
  }

  function handleExchange(room, playerId, keptIndices) {
    if (room.phase !== PHASES.RESOLVE_EXCHANGE || !room.pending || !room.pending.exchange) {
      return { ok: false, error: 'Hiện không ở pha đổi bài.' };
    }
    const { playerId: ownerId, keepCount, pool } = room.pending.exchange;
    if (playerId !== ownerId) {
      return { ok: false, error: 'Không phải bạn đang đổi bài.' };
    }
    if (!Array.isArray(keptIndices) || keptIndices.length !== keepCount) {
      return { ok: false, error: `Bạn phải chọn đúng ${keepCount} lá bài để giữ lại.` };
    }
    const normalized = keptIndices.map((n) => Number(n));
    const unique = new Set(normalized);
    if (
      unique.size !== keepCount ||
      normalized.some((i) => !Number.isInteger(i) || i < 0 || i >= pool.length)
    ) {
      return { ok: false, error: 'Danh sách lá bài chọn không hợp lệ.' };
    }

    const actor = getPlayer(room, ownerId);
    if (!actor) {
      advanceTurn(room);
      return { ok: true };
    }

    bumpStep(room);
    const downIndices = getFaceDownIndices(actor);
    const returnedRoles = [];
    for (let i = 0; i < pool.length; i += 1) {
      if (!unique.has(i)) {
        returnedRoles.push(pool[i]);
      }
    }

    downIndices.forEach((cardSlotIdx, k) => {
      actor.cards[cardSlotIdx].role = pool[normalized[k]];
    });

    for (const r of returnedRoles) {
      room.deck.push(r);
    }
    room.deck = shuffle(room.deck);
    pushFx(room, 'RETURN_CARD', { fromId: actor.id, count: returnedRoles.length });
    addLog(room, `✅ ${actor.name} đã hoàn tất đổi bài và trả ${returnedRoles.length} lá về chồng bài.`, 'action');
    advanceTurn(room);
    return { ok: true };
  }

  function handleAction(room, actorId, actionId, targetId = null) {
    const check = validateAction(room, actorId, actionId, targetId);
    if (!check.valid) {
      return { ok: false, error: check.reason };
    }

    const actor = getPlayer(room, actorId);
    const target = targetId ? getPlayer(room, targetId) : null;
    const def = ACTIONS[actionId];

    if (def.cost > 0) {
      actor.coins -= def.cost;
    }

    if (actionId === 'INCOME') {
      bumpStep(room);
      actor.coins += 1;
      pushFx(room, 'COIN_GAIN', { toId: actor.id, amount: 1, source: 'center' });
      addLog(room, `💵 ${actor.name} Thu nhập (+1 xu).`, 'action');
      advanceTurn(room);
      return { ok: true };
    }

    if (actionId === 'CONVERT_SELF') {
      bumpStep(room);
      room.treasury += 1;
      actor.faction =
        actor.faction === FACTIONS.LOYALIST.id ? FACTIONS.REFORMIST.id : FACTIONS.LOYALIST.id;
      pushFx(room, 'CONVERT', {
        fromId: actor.id,
        toId: actor.id,
        faction: actor.faction,
        cost: 1,
      });
      addLog(
        room,
        `🏳️ ${actor.name} trả 1 xu vào Quỹ dự trữ để đổi sang phe ${FACTIONS[actor.faction].name}.`,
        'action',
      );
      advanceTurn(room);
      return { ok: true };
    }

    if (actionId === 'CONVERT_OTHER') {
      bumpStep(room);
      room.treasury += 2;
      target.faction =
        target.faction === FACTIONS.LOYALIST.id ? FACTIONS.REFORMIST.id : FACTIONS.LOYALIST.id;
      pushFx(room, 'CONVERT', {
        fromId: actor.id,
        toId: target.id,
        faction: target.faction,
        cost: 2,
      });
      addLog(
        room,
        `🏳️ ${actor.name} trả 2 xu vào Quỹ dự trữ ép ${target.name} đổi sang phe ${FACTIONS[target.faction].name}.`,
        'action',
      );
      advanceTurn(room);
      return { ok: true };
    }

    if (actionId === 'COUP') {
      bumpStep(room);
      pushFx(room, 'COUP', { fromId: actor.id, toId: target.id });
      addLog(room, `💥 ${actor.name} Đảo chính (7 xu) nhắm vào ${target.name}!`, 'action');
      promptLoseCard(room, target.id, 'Bị Đảo chính', () => advanceTurn(room));
      return { ok: true };
    }

    if (actionId === 'FOREIGN_AID') {
      pushFx(room, 'DECLARE_ACTION', {
        fromId: actor.id,
        toId: null,
        actionId,
        claimedRole: null,
      });
      addLog(room, `🌍 ${actor.name} xin Viện trợ nước ngoài (+2 xu).`, 'action');
      enterReactionBlock(room, {
        type: 'ACTION',
        actionId,
        actorId: actor.id,
        targetId: null,
      });
      return { ok: true };
    }

    // All remaining actions can be challenged first
    const targetSuffix = target ? ` → ${target.name}` : '';
    pushFx(room, 'DECLARE_ACTION', {
      fromId: actor.id,
      toId: target ? target.id : null,
      actionId,
      claimedRole: def.claimRole,
    });
    addLog(room, `🎭 ${actor.name} tuyên bố ${def.name}${targetSuffix}.`, 'action');

    enterReactionChallenge(room, {
      type: 'ACTION',
      actionId,
      actorId: actor.id,
      targetId: target ? target.id : null,
      claimedRole: def.claimRole,
      reverseChallenge: def.reverseChallenge,
    });

    return { ok: true };
  }

  function handlePass(room, playerId) {
    if (
      room.phase !== PHASES.REACTION_CHALLENGE &&
      room.phase !== PHASES.REACTION_BLOCK
    ) {
      return { ok: false, error: 'Hiện không ở pha phản ứng.' };
    }
    const pending = room.pending;
    if (!pending || !pending.eligibleIds.includes(playerId)) {
      return { ok: false, error: 'Bạn không nằm trong danh sách phản ứng ở pha này.' };
    }
    if (!pending.passedIds.includes(playerId)) {
      pending.passedIds.push(playerId);
    }

    if (pending.passedIds.length >= pending.eligibleIds.length) {
      if (room.phase === PHASES.REACTION_CHALLENGE) {
        resolveUnchallenged(room, pending);
      } else if (room.phase === PHASES.REACTION_BLOCK) {
        executeAction(room, pending);
      }
    }
    return { ok: true };
  }

  function handleChallenge(room, challengerId) {
    if (room.phase !== PHASES.REACTION_CHALLENGE || !room.pending) {
      return { ok: false, error: 'Đã qua pha Thách thức.' };
    }
    const pending = room.pending;
    if (!pending.eligibleIds.includes(challengerId)) {
      return { ok: false, error: 'Bạn không thể thách thức lúc này.' };
    }

    const challenger = getPlayer(room, challengerId);
    if (!challenger || !challenger.alive) {
      return { ok: false, error: 'Người chơi không hợp lệ.' };
    }

    // Lock immediately to prevent race conditions from concurrent challenges
    const snapshot = { ...pending };
    bumpStep(room);

    if (snapshot.type === 'ACTION') {
      const actor = getPlayer(room, snapshot.actorId);
      pushFx(room, 'CHALLENGE', {
        fromId: challenger.id,
        toId: actor.id,
        claimedRole: snapshot.claimedRole,
      });
      addLog(room, `⚔️ ${challenger.name} THÁCH THỨC ${actor.name}!`, 'challenge');

      if (snapshot.reverseChallenge) {
        // Embezzlement reverse challenge: actor claimed NO DUKE
        const dukeIndex = actor.cards.findIndex((c) => !c.revealed && c.role === 'DUKE');
        if (dukeIndex !== -1) {
          // Actor actually HAS Duke -> Actor LOSES! Auto-reveal Duke, Treasury untouched
          pushFx(room, 'CHALLENGE_RESULT', {
            winnerId: challenger.id,
            loserId: actor.id,
            outcome: 'BLUFF_CAUGHT',
            role: 'DUKE',
          });
          addLog(
            room,
            `❌ ${actor.name} thực chất CÓ Công tước! Tiền vẫn giữ nguyên trong Quỹ dự trữ (${room.treasury} xu).`,
            'challenge',
          );
          revealCardAtIndex(room, actor, dukeIndex, 'Thua thách thức Tham nhũng (có Công tước)');
          if (!checkWinner(room)) {
            advanceTurn(room);
          }
          return { ok: true };
        }

        // Actor truly has NO Duke -> Actor WINS!
        const downIndices = getFaceDownIndices(actor);
        const provenNames = downIndices.map((i) => getRoleName(actor.cards[i].role)).join(', ');
        const redrawCount = downIndices.length;
        for (const i of downIndices) {
          room.deck.push(actor.cards[i].role);
        }
        room.deck = shuffle(room.deck);
        for (const i of downIndices) {
          actor.cards[i].role = room.deck.pop();
        }
        const embezzledAmount = room.treasury;
        actor.coins += embezzledAmount;
        room.treasury = 0;

        pushFx(room, 'CHALLENGE_RESULT', {
          winnerId: actor.id,
          loserId: challenger.id,
          outcome: 'PROVEN',
        });
        pushFx(room, 'RETURN_CARD', { fromId: actor.id, count: redrawCount });
        pushFx(room, 'DRAW_CARD', { toId: actor.id, count: redrawCount });
        if (embezzledAmount > 0) {
          pushFx(room, 'COIN_GAIN', { toId: actor.id, amount: embezzledAmount, source: 'treasury' });
        }

        addLog(
          room,
          `✅ ${actor.name} lật cả tay chứng minh KHÔNG có Công tước (${provenNames}), đổi ${redrawCount} lá mới và lấy ${embezzledAmount} xu Quỹ dự trữ!`,
          'challenge',
        );

        promptLoseCard(room, challenger.id, 'Thách thức Tham nhũng thất bại', () => advanceTurn(room));
        return { ok: true };
      }

      // Standard Action Challenge
      const claimedRole = snapshot.claimedRole;
      const hasCard = actor.cards.some((c) => !c.revealed && c.role === claimedRole);

      if (hasCard) {
        swapProvenCardWithDeck(room, actor, claimedRole);
        pushFx(room, 'CHALLENGE_RESULT', {
          winnerId: actor.id,
          loserId: challenger.id,
          outcome: 'PROVEN',
          role: claimedRole,
        });
        pushFx(room, 'RETURN_CARD', { fromId: actor.id, count: 1 });
        pushFx(room, 'DRAW_CARD', { toId: actor.id, count: 1 });
        addLog(
          room,
          `✅ ${actor.name} chứng minh có ${getRoleName(claimedRole)} và đổi 1 lá mới từ chồng bài!`,
          'challenge',
        );
        if (snapshot.actionId === 'ASSASSINATE' && challenger.id === snapshot.targetId) {
          resolveAssassinateDoubleLoss(room, actor, challenger, 'Thách thức thất bại');
          return { ok: true };
        }
        promptLoseCard(room, challenger.id, 'Thách thức thất bại', () => {
          continueActionAfterNoChallenge(room, snapshot, [challenger.id]);
        });
        return { ok: true };
      }

      // Actor bluffed -> loses challenge
      pushFx(room, 'CHALLENGE_RESULT', {
        winnerId: challenger.id,
        loserId: actor.id,
        outcome: 'BLUFF_CAUGHT',
        role: claimedRole,
      });
      if (snapshot.actionId === 'ASSASSINATE') {
        actor.coins += ACTIONS.ASSASSINATE.cost;
        addLog(
          room,
          `❌ ${actor.name} nói dối (không có ${getRoleName(claimedRole)}), hoàn lại 3 xu Ám sát.`,
          'challenge',
        );
      } else {
        addLog(
          room,
          `❌ ${actor.name} nói dối (không có ${getRoleName(claimedRole)})!`,
          'challenge',
        );
      }
      promptLoseCard(room, actor.id, 'Nói dối bị thách thức', () => advanceTurn(room));
      return { ok: true };
    }

    // Challenge on BLOCK
    const blocker = getPlayer(room, snapshot.blockerId);
    const blockRole = snapshot.blockRole;
    pushFx(room, 'CHALLENGE', {
      fromId: challenger.id,
      toId: blocker.id,
      claimedRole: blockRole,
      isBlock: true,
    });
    addLog(room, `⚔️ ${challenger.name} THÁCH THỨC pha chặn (${getRoleName(blockRole)}) của ${blocker.name}!`, 'challenge');

    const blockerHasCard = blocker.cards.some((c) => !c.revealed && c.role === blockRole);
    if (blockerHasCard) {
      swapProvenCardWithDeck(room, blocker, blockRole);
      pushFx(room, 'CHALLENGE_RESULT', {
        winnerId: blocker.id,
        loserId: challenger.id,
        outcome: 'PROVEN',
        role: blockRole,
      });
      pushFx(room, 'RETURN_CARD', { fromId: blocker.id, count: 1 });
      pushFx(room, 'DRAW_CARD', { toId: blocker.id, count: 1 });
      addLog(
        room,
        `✅ ${blocker.name} chứng minh có ${getRoleName(blockRole)} và đổi 1 lá mới! Pha chặn thành công.`,
        'challenge',
      );
      promptLoseCard(room, challenger.id, 'Thách thức Chặn thất bại', () => advanceTurn(room));
      return { ok: true };
    }

    pushFx(room, 'CHALLENGE_RESULT', {
      winnerId: challenger.id,
      loserId: blocker.id,
      outcome: 'BLUFF_CAUGHT',
      role: blockRole,
    });
    addLog(
      room,
      `❌ ${blocker.name} chặn láo (không có ${getRoleName(blockRole)})!`,
      'challenge',
    );
    if (snapshot.actionId === 'ASSASSINATE' && blocker.id === snapshot.targetId) {
      const actor = getPlayer(room, snapshot.actorId);
      resolveAssassinateDoubleLoss(room, actor, blocker, 'Chặn láo bị thách thức');
      return { ok: true };
    }
    promptLoseCard(room, blocker.id, 'Chặn láo bị thách thức', () => {
      if (snapshot.targetId) {
        const target = getPlayer(room, snapshot.targetId);
        if (!target || !target.alive) {
          advanceTurn(room);
          return;
        }
      }
      executeAction(room, snapshot);
    });
    return { ok: true };
  }

  function handleBlock(room, blockerId, blockRole) {
    if (room.phase !== PHASES.REACTION_BLOCK || !room.pending) {
      return { ok: false, error: 'Đã qua pha Chặn.' };
    }
    const pending = room.pending;
    if (!pending.eligibleIds.includes(blockerId)) {
      return { ok: false, error: 'Bạn không thể chặn hành động này.' };
    }

    const blocker = getPlayer(room, blockerId);
    const actor = getPlayer(room, pending.actorId);
    const target = pending.targetId ? getPlayer(room, pending.targetId) : null;
    const validRoles = getValidBlockRoles(room, pending.actionId, blocker, actor, target);

    if (!validRoles.includes(blockRole)) {
      return { ok: false, error: 'Nhân vật dùng để chặn không hợp lệ.' };
    }

    const snapshot = { ...pending };
    bumpStep(room);
    pushFx(room, 'BLOCK', {
      fromId: blocker.id,
      toId: actor ? actor.id : null,
      blockRole,
      actionId: snapshot.actionId,
    });
    addLog(
      room,
      `🛡️ ${blocker.name} tuyên bố dùng ${getRoleName(blockRole)} để CHẶN!`,
      'block',
    );

    enterReactionChallenge(room, {
      type: 'BLOCK',
      actionId: snapshot.actionId,
      actorId: snapshot.actorId,
      targetId: snapshot.targetId,
      blockerId,
      blockRole,
    });

    return { ok: true };
  }

  function sanitizePendingForPlayer(room, viewerPlayerId, isGodMode = false) {
    const p = room.pending;
    if (!p) return null;

    const actionDef = p.actionId ? ACTIONS[p.actionId] : null;
    const out = {
      type: p.type || null,
      actionId: p.actionId || null,
      actionName: actionDef ? actionDef.name : null,
      actorId: p.actorId || null,
      targetId: p.targetId || null,
      claimedRole: p.claimedRole || null,
      reverseChallenge: Boolean(p.reverseChallenge),
      blockerId: p.blockerId || null,
      blockRole: p.blockRole || null,
      eligibleIds: p.eligibleIds ? p.eligibleIds.slice() : [],
      passedIds: p.passedIds ? p.passedIds.slice() : [],
      loseCard: p.loseCard ? { ...p.loseCard } : null,
      exchange: null,
      examine: null,
    };

    if (room.phase === PHASES.REACTION_BLOCK && p.eligibleIds && p.eligibleIds.includes(viewerPlayerId)) {
      const blocker = getPlayer(room, viewerPlayerId);
      const actor = getPlayer(room, p.actorId);
      const target = p.targetId ? getPlayer(room, p.targetId) : null;
      out.validBlockRolesForMe = getValidBlockRoles(room, p.actionId, blocker, actor, target);
    }

    if (room.phase === PHASES.RESOLVE_EXCHANGE && p.exchange) {
      out.exchange = {
        playerId: p.exchange.playerId,
        keepCount: p.exchange.keepCount,
        pool: p.exchange.playerId === viewerPlayerId || isGodMode ? p.exchange.pool.slice() : null,
      };
    }

    if (p.examine) {
      const canSeeRole =
        room.phase === PHASES.RESOLVE_EXAMINE_DECIDE &&
        (p.examine.actorId === viewerPlayerId || isGodMode);
      out.examine = {
        actorId: p.examine.actorId,
        targetId: p.examine.targetId,
        targetCardIndexPicked: p.examine.targetCardIndex !== null && p.examine.targetCardIndex !== undefined,
        examinedRole: canSeeRole ? p.examine.examinedRole : null,
      };
    }

    return out;
  }

  function sanitizeStateForPlayer(room, viewerPlayerId) {
    const currentActor =
      room.phase !== PHASES.LOBBY &&
      room.phase !== PHASES.FIRST_PLAYER_PICK &&
      room.players[room.currentTurnIndex]
        ? room.players[room.currentTurnIndex]
        : null;

    const recommendedCopies = getRecommendedCopies(room.players.length);
    const isGodMode = canViewerUseGodMode(room, viewerPlayerId);

    return {
      code: room.code,
      hostId: room.hostId,
      myPlayerId: viewerPlayerId,
      phase: room.phase,
      godModeSpectate: isGodModeEnabled(room),
      isGodMode,
      config: {
        roleMode: room.config.roleMode,
        copiesPerRole: room.config.copiesPerRole,
        manualCopies: room.config.manualCopies,
        recommendedCopies,
        totalDeckSize: getTotalDeckSize(room.config.roleMode, room.config.copiesPerRole),
        reformation: room.config.reformation,
      },
      treasury: room.treasury,
      deckCount: room.deck.length,
      currentTurnPlayerId: currentActor ? currentActor.id : null,
      winnerId: room.winnerId,
      firstPlayerChallenge: sanitizeChallengeForPlayer(
        room.firstPlayerChallenge,
        room.phase === PHASES.FIRST_PLAYER_RESULT,
        viewerPlayerId,
        room.players.length,
      ),
      players: room.players.map((p) => ({
        id: p.id,
        name: p.name,
        avatarId: p.avatarId || 'bear',
        coins: p.coins,
        faction: p.faction,
        alive: p.alive,
        connected: p.connected,
        isHost: p.id === room.hostId,
        isSelf: p.id === viewerPlayerId,
        cards: p.cards.map((c) => ({
          role: c.revealed || p.id === viewerPlayerId || isGodMode ? c.role : null,
          revealed: c.revealed,
        })),
      })),
      pending: sanitizePendingForPlayer(room, viewerPlayerId, isGodMode),
      availableActions:
        room.phase === PHASES.WAITING_ACTION
          ? getAvailableActionsForPlayer(room, viewerPlayerId)
          : [],
      logs: room.logs.slice(0, 30),
      fxEvents: snapshotFxEvents(room),
      timerEndsAt: room.timerEndsAt,
      serverNow: Date.now(),
    };
  }

  function destroyRoom(room) {
    clearTimer(room);
  }

  return {
    createRoom,
    addPlayer,
    reconnectPlayer,
    setDisconnected,
    removePlayerInLobby,
    kickPlayerInLobby,
    updateConfig,
    startGame,
    restartToLobby,
    handleFirstPlayerPick,
    handleFirstPlayerSkipResult,
    handleAction,
    handlePass,
    handleChallenge,
    handleBlock,
    handleLoseCard,
    handleExchange,
    handleExaminePick,
    handleExamineDecide,
    sanitizeStateForPlayer,
    destroyRoom,
  };
}

module.exports = { createGameEngine };
