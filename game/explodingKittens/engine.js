'use strict';

const {
  EK_LIMITS,
  EK_PHASES,
  EK_DEFAULT_TIMERS_MS,
  EK_REACTIONS,
  EK_REACTION_COOLDOWN_MS,
  EK_EXPANSIONS,
  EK_CARDS,
  EK_CARD_LIST,
  getRecommendedSetup,
  getRecommendationTable,
  evaluateExpansionSetup,
  createDefaultEKConfig,
  validateEKConfig,
  shuffle,
  buildGameSetup,
  validateComboPlay,
  getActiveCardDefinitions,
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

function createExplodingKittensEngine(onStateChange = () => {}, timersOverride = {}) {
  const timers = {
    FIRST_PLAYER_PICK:
      timersOverride.FIRST_PLAYER_PICK ?? EK_DEFAULT_TIMERS_MS.FIRST_PLAYER_PICK ?? FIRST_PLAYER_TIMERS_MS.PICK,
    FIRST_PLAYER_RESULT:
      timersOverride.FIRST_PLAYER_RESULT ?? EK_DEFAULT_TIMERS_MS.FIRST_PLAYER_RESULT ?? FIRST_PLAYER_TIMERS_MS.RESULT,
    PLAY_TURN: timersOverride.PLAY_TURN,
    NOPE_WINDOW: timersOverride.NOPE_WINDOW ?? EK_DEFAULT_TIMERS_MS.NOPE_WINDOW,
    NOPE_CHAIN_RESET: timersOverride.NOPE_CHAIN_RESET ?? EK_DEFAULT_TIMERS_MS.NOPE_CHAIN_RESET,
    RESOLVE_DEFUSE: timersOverride.RESOLVE_DEFUSE ?? EK_DEFAULT_TIMERS_MS.RESOLVE_DEFUSE,
    RESOLVE_IMPLODING_INSERT: timersOverride.RESOLVE_IMPLODING_INSERT ?? EK_DEFAULT_TIMERS_MS.RESOLVE_IMPLODING_INSERT,
    RESOLVE_ACTION: timersOverride.RESOLVE_ACTION ?? EK_DEFAULT_TIMERS_MS.RESOLVE_ACTION,
  };

  function getPlayTurnDurationMs(room) {
    if (timers.PLAY_TURN !== undefined) return timers.PLAY_TURN;
    const sec = room.ek && room.ek.turnTimeoutSec ? room.ek.turnTimeoutSec : 60;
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

  function getZombiePlayers(room) {
    return room.players.filter((p) => !p.alive && room.ek && room.ek.playerState[p.id]?.isZombie);
  }

  function getCurrentPlayer(room) {
    if (!room.ek) return null;
    return room.players[room.ek.currentTurnIndex] || null;
  }

  function parseStrictInt(raw) {
    if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') {
      return NaN;
    }
    const n = Number(raw);
    return Number.isInteger(n) ? n : NaN;
  }

  function pushFx(room, type, payload = {}) {
    pushFxEvent(room, type, payload, {
      maxSize: 24,
      seqKey: '_ekFxSeq',
      listKey: '_ekFxEvents',
    });
  }

  function addLog(room, text, type = 'info') {
    if (!room.ek) return;
    room.ek.logs.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ts: Date.now(),
      text,
      type,
    });
    if (room.ek.logs.length > 100) {
      room.ek.logs.length = 100;
    }
  }

  function pushChatMessage(room, { senderId = null, senderName = 'Hệ thống', text, system = false }) {
    if (!room.ek) return;
    room.ek.chat.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ts: Date.now(),
      senderId,
      senderName,
      text,
      system,
    });
    if (room.ek.chat.length > 120) {
      room.ek.chat.shift();
    }
  }

  function pushPrivateNotice(room, viewerIds, title, lines, cards = []) {
    if (!room.ek) return;
    room.ek.privateNotices.push({
      id: `pn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ts: Date.now(),
      viewerIds: Array.from(new Set(viewerIds)),
      title,
      lines,
      cards: cards.map((c) => ({ uid: c.uid, id: c.id, name: c.name, faceUp: Boolean(c.faceUp) })),
    });
    if (room.ek.privateNotices.length > 24) {
      room.ek.privateNotices.shift();
    }
  }

  function clearTimer(room) {
    if (!room.ek) return;
    if (room.ek._timerHandle) {
      clearTimeout(room.ek._timerHandle);
      room.ek._timerHandle = null;
    }
    room.ek.timerEndsAt = null;
  }

  function destroyRoom(room) {
    clearTimer(room);
  }

  function bumpStep(room) {
    clearTimer(room);
    if (!room.ek) return 0;
    room.ek._stepSeq += 1;
    return room.ek._stepSeq;
  }

  function schedulePhaseTimer(room, durationMs, handler) {
    const ek = room.ek;
    if (!ek) return;
    const seq = ek._stepSeq;
    ek.timerEndsAt = Date.now() + durationMs;
    ek._timerHandle = setTimeout(() => {
      if (!room.ek || room.ek._stepSeq !== seq) return;
      ek._timerHandle = null;
      ek.timerEndsAt = null;
      handler();
      onStateChange(room);
    }, durationMs);
  }

  function buildLobbyConfigView(room) {
    if (!room.ekConfig) {
      room.ekConfig = createDefaultEKConfig();
    }
    const count = room.players.length;
    const effectiveCount = Math.max(EK_LIMITS.MIN, Math.min(EK_LIMITS.MAX, count || EK_LIMITS.MIN));
    const evaluation = evaluateExpansionSetup(effectiveCount, room.ekConfig.expansions);
    return {
      mode: room.ekConfig.mode,
      expansions: room.ekConfig.expansions.slice(),
      turnTimeoutSec: room.ekConfig.turnTimeoutSec,
      evaluation,
      recommendationTable: getRecommendationTable(),
      expansionCatalog: EK_EXPANSIONS,
      minPlayers: EK_LIMITS.MIN,
      maxPlayers: EK_LIMITS.MAX,
    };
  }

  function syncConfigForPlayerCount(room) {
    if (!room.ekConfig) {
      room.ekConfig = createDefaultEKConfig();
    }
    if (room.ekConfig.mode === 'recommended') {
      room.ekConfig.expansions = getRecommendedSetup(room.players.length).expansions;
    }
  }

  function updateConfig(room, requesterId, patch = {}) {
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Chỉ đổi cấu hình được ở sảnh chờ.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có quyền đổi cấu hình.' };
    }
    const current = room.ekConfig || createDefaultEKConfig();
    const next = {
      mode: current.mode,
      expansions: current.expansions.slice(),
      turnTimeoutSec: current.turnTimeoutSec,
    };

    if (patch.applyRecommended) {
      next.mode = 'recommended';
      next.expansions = getRecommendedSetup(room.players.length).expansions;
    } else {
      if (patch.mode === 'recommended' || patch.mode === 'custom') {
        next.mode = patch.mode;
      }
      if (typeof patch.toggleExpansion === 'string') {
        next.mode = 'custom';
        const set = new Set(next.expansions);
        if (set.has(patch.toggleExpansion)) {
          set.delete(patch.toggleExpansion);
        } else {
          set.add(patch.toggleExpansion);
        }
        next.expansions = Array.from(set);
      } else if (Array.isArray(patch.expansions)) {
        next.mode = patch.mode === 'recommended' ? 'recommended' : 'custom';
        next.expansions = patch.expansions;
      }
    }

    if (patch.turnTimeoutSec !== undefined) {
      next.turnTimeoutSec = patch.turnTimeoutSec;
    }

    const res = validateEKConfig(next, room.players.length);
    if (!res.ok) return res;
    room.ekConfig = res.config;
    return { ok: true };
  }

  function findNextAliveIndex(room, fromIndex, direction = 1) {
    const n = room.players.length;
    if (n === 0) return -1;
    const step = direction === -1 ? -1 : 1;
    for (let i = 1; i <= n; i += 1) {
      const idx = (fromIndex + i * step + n * 4) % n;
      if (room.players[idx] && room.players[idx].alive) {
        return idx;
      }
    }
    return -1;
  }

  function getTotalHandCount(ps) {
    if (!ps) return 0;
    return ps.hand.length + ps.stash.length;
  }

  function hasExpansion(room, expId) {
    return Boolean(room.ek && room.ek.expansions.includes(expId));
  }

  function getDefuseCards(ps) {
    if (!ps) return [];
    const out = [];
    ps.hand.forEach((c, idx) => {
      if (c.id === 'DEFUSE' || c.id === 'ZOMBIE_KITTEN' || c.id === 'GODCAT') {
        out.push({ card: c, source: 'hand', index: idx });
      }
    });
    ps.stash.forEach((c, idx) => {
      if (c.id === 'DEFUSE' || c.id === 'ZOMBIE_KITTEN' || c.id === 'GODCAT') {
        out.push({ card: c, source: 'stash', index: idx });
      }
    });
    return out;
  }

  function isZombiePlayableCard(cardId) {
    const def = EK_CARDS[cardId];
    if (!def) return false;
    return Boolean(def.playableByZombie || cardId === 'GODCAT');
  }

  function checkWinner(room) {
    const ek = room.ek;
    if (!ek) return false;
    const alive = getAlivePlayers(room);
    if (alive.length <= 1) {
      room.phase = EK_PHASES.GAME_OVER;
      ek.winnerId = alive[0] ? alive[0].id : null;
      ek.matchEndReason = alive[0]
        ? `${alive[0].name} là chú mèo sống sót cuối cùng!`
        : 'Tất cả người chơi đã nổ tung!';
      ek.pendingNope = null;
      ek.pendingAction = null;
      ek.pendingDefuse = null;
      ek.pendingImploding = null;
      bumpStep(room);
      addLog(room, `🏆 ${ek.matchEndReason}`, 'success');
      pushFx(room, 'EK_GAME_OVER', { winnerId: ek.winnerId });
      return true;
    }
    return false;
  }

  function eliminatePlayer(room, playerId, reasonText) {
    const ek = room.ek;
    const p = getPlayer(room, playerId);
    const ps = ek.playerState[playerId];
    if (!p || !ps || !p.alive) return false;

    p.alive = false;
    ps.blind = false;
    ps.annoyed = false;
    ps.illTakeThatBy = [];
    ps.timebombs = [];
    if (ek.barkingPending && ek.barkingPending.ownerId === playerId) {
      ek.barkingPending = null;
    }

    const zombieMode = hasExpansion(room, 'zombie');
    if (zombieMode) {
      ps.isZombie = true;
      addLog(room, `🧟 ${p.name} đã nổ (${reasonText}) và biến thành Xác Sống (vẫn giữ bài)!`, 'danger');
    } else {
      ps.isZombie = false;
      // Bỏ toàn bộ bài (trừ Bom đã bỏ) vào chồng bỏ
      while (ps.hand.length > 0) {
        ek.discardPile.push(ps.hand.pop());
      }
      while (ps.stash.length > 0) {
        ek.discardPile.push(ps.stash.pop());
      }
      addLog(room, `💥 ${p.name} đã phát nổ (${reasonText}) và bị loại khỏi ván!`, 'danger');
    }

    pushFx(room, 'EK_EXPLODE', { targetId: playerId, zombieMode });
    return checkWinner(room);
  }

  /**
   * Hồi sinh một người chơi đang là Xác Sống khi có người dùng ZOMBIE_KITTEN gỡ bom.
   */
  function reviveZombiePlayer(room, actorId, reviveTargetId) {
    const ek = room.ek;
    const zombies = getZombiePlayers(room);
    if (zombies.length === 0) return;

    let target = reviveTargetId ? zombies.find((z) => z.id === reviveTargetId) : null;
    if (!target) {
      target = zombies[0];
    }
    const ts = ek.playerState[target.id];
    target.alive = true;
    ts.isZombie = false;
    const actor = getPlayer(room, actorId);
    addLog(room, `🧟✨ ${actor?.name || '?'} dùng Mèo Xác Sống hồi sinh ${target.name} trở lại cuộc chơi!`, 'success');
    pushFx(room, 'EK_ZOMBIE_REVIVE', { fromId: actorId, targetId: target.id });
  }

  /**
   * Chuyển 1 lá bài từ `fromPlayer` sang `toPlayer`, xử lý Tháp Quyền Lực (stash trước),
   * Đánh Dấu (clear marked), và bẫy Streaking Kitten + Exploding Kitten.
   */
  function transferCard(room, fromId, toId, { source = 'auto', index = null, random = false } = {}) {
    const ek = room.ek;
    const fromP = getPlayer(room, fromId);
    const toP = getPlayer(room, toId);
    const fromPs = ek.playerState[fromId];
    const toPs = ek.playerState[toId];
    if (!fromP || !toP || !fromPs || !toPs) return null;

    let bucket = null;
    let bucketName = 'hand';
    if (source === 'stash' && fromPs.stash.length > 0) {
      bucket = fromPs.stash;
      bucketName = 'stash';
    } else if (source === 'hand' && fromPs.hand.length > 0) {
      bucket = fromPs.hand;
      bucketName = 'hand';
    } else if (fromPs.stash.length > 0) {
      bucket = fromPs.stash;
      bucketName = 'stash';
    } else if (fromPs.hand.length > 0) {
      bucket = fromPs.hand;
      bucketName = 'hand';
    }
    if (!bucket || bucket.length === 0) return null;

    let pickIdx = index;
    if (random || pickIdx === null || pickIdx === undefined || pickIdx < 0 || pickIdx >= bucket.length) {
      pickIdx = Math.floor(Math.random() * bucket.length);
    }

    const [card] = bucket.splice(pickIdx, 1);
    card.marked = false;
    toPs.hand.push(card);

    // Nếu người nhận đang mù bài nhưng vừa nhận bài mới? Theo luật, Mù bài chỉ giải khi RÚT bài hoặc đánh xong lượt; giữ nguyên trạng thái mù cho tới lúc đó.
    pushFx(room, 'EK_STEAL', { fromId, toId, fromStash: bucketName === 'stash' });

    // Kiểm tra bẫy Streaking Kitten:
    // 1. Nếu lá bị cướp/chuyển chính là EXPLODING_KITTEN -> kiểm tra người nhận
    if (card.id === 'EXPLODING_KITTEN') {
      const toHasStreaking = toPs.hand.some((c) => c.id === 'STREAKING_KITTEN');
      const toExplodingCount = toPs.hand.filter((c) => c.id === 'EXPLODING_KITTEN').length;
      if (!(toHasStreaking && toExplodingCount <= 1)) {
        const idxInTo = toPs.hand.findIndex((c) => c.uid === card.uid);
        if (idxInTo !== -1) toPs.hand.splice(idxInTo, 1);
        addLog(room, `💣 ${toP.name} nhận nhầm lá Mèo Nổ từ tay ${fromP.name}!`, 'danger');
        return { card, triggeredBombFor: toId, bombCard: card };
      }
    }

    // 2. Nếu lá rời khỏi fromId là STREAKING_KITTEN mà fromId vẫn còn EXPLODING_KITTEN trên tay -> nổ fromId!
    if (card.id === 'STREAKING_KITTEN') {
      const idxBoom = fromPs.hand.findIndex((c) => c.id === 'EXPLODING_KITTEN');
      if (idxBoom !== -1) {
        const [boomCard] = fromPs.hand.splice(idxBoom, 1);
        addLog(room, `🍑 Mất Mèo Thả Rong! Lá Mèo Nổ giấu trên tay ${fromP.name} phát nổ!`, 'danger');
        return { card, triggeredBombFor: fromId, bombCard: boomCard };
      }
    }

    return { card, triggeredBombFor: null, bombCard: null };
  }

  function triggerBombOnPlayer(room, playerId, bombCard, bombType = 'EXPLODING', continuation = null) {
    const ek = room.ek;
    const p = getPlayer(room, playerId);
    const ps = ek.playerState[playerId];
    if (!p || !ps || !p.alive) {
      if (continuation) continuation();
      return;
    }

    if (bombType === 'IMPLODING_FACEUP') {
      ek.discardPile.push(bombCard);
      const ended = eliminatePlayer(room, playerId, 'Rút trúng Mèo Nổ Sập đang ngửa');
      if (!ended && continuation) continuation();
      return;
    }

    const defuseOptions = getDefuseCards(ps);
    if (defuseOptions.length === 0) {
      if (bombType === 'DEVILCAT' && ek.mat && ek.mat.enabled) {
        ek.mat.devilcatAvailable = true;
      } else {
        ek.discardPile.push(bombCard);
      }
      const label =
        bombType === 'TIMEBOMB'
          ? 'Bom Hẹn Giờ hết giờ (không có Gỡ Bom)'
          : bombType === 'DEVILCAT'
            ? 'Rút trúng Mèo Quỷ (không có Gỡ Bom)'
            : 'Rút trúng Mèo Nổ (không có Gỡ Bom)';
      const ended = eliminatePlayer(room, playerId, label);
      if (!ended && continuation) continuation();
      return;
    }

    // Có bài gỡ bom -> mở pha EK_RESOLVE_DEFUSE
    ek.pendingDefuse = {
      playerId,
      bombCard,
      bombType,
      continuation,
    };
    room.phase = EK_PHASES.EK_RESOLVE_DEFUSE;
    bumpStep(room);
    addLog(room, `🛠️ ${p.name} đang dùng Gỡ Bom để cứu mạng!`, 'warn');
    schedulePhaseTimer(room, timers.RESOLVE_DEFUSE, () => {
      autoResolveDefuseTimeout(room);
    });
  }

  function autoResolveDefuseTimeout(room) {
    const ek = room.ek;
    const pd = ek && ek.pendingDefuse;
    if (!pd) return;
    const pos = Math.floor(Math.random() * (ek.drawPile.length + 1));
    const zombies = getZombiePlayers(room);
    resolveDefuseChoice(room, pd.playerId, {
      position: pos,
      reviveTargetId: zombies[0]?.id || null,
    });
  }

  function resolveDefuseChoice(room, playerId, payload = {}) {
    const ek = room.ek;
    const pd = ek.pendingDefuse;
    if (!pd || pd.playerId !== playerId) {
      return { ok: false, error: 'Hiện không tới lượt bạn gỡ bom.' };
    }
    const p = getPlayer(room, playerId);
    const ps = ek.playerState[playerId];
    const options = getDefuseCards(ps);
    if (options.length === 0) {
      return { ok: false, error: 'Bạn không có lá Gỡ Bom nào.' };
    }

    let chosen = null;
    if (payload.defuseCardId) {
      chosen = options.find((o) => o.card.id === payload.defuseCardId);
    }
    if (!chosen) {
      chosen = options.find((o) => o.card.id === 'DEFUSE') || options[0];
    }

    const bucket = chosen.source === 'stash' ? ps.stash : ps.hand;
    const [defuseCard] = bucket.splice(chosen.index, 1);
    defuseCard.marked = false;
    ek.discardPile.push(defuseCard);

    ps.blind = false;
    pushFx(room, 'EK_DEFUSE', { playerId, cardId: defuseCard.id });

    if (pd.bombType === 'TIMEBOMB') {
      ek.discardPile.push(pd.bombCard);
      addLog(room, `🛠️ ${p.name} đã gỡ thành công Bom Hẹn Giờ bằng ${defuseCard.name}!`, 'success');
    } else if (pd.bombType === 'DEVILCAT') {
      if (ek.mat && ek.mat.enabled) {
        ek.mat.devilcatAvailable = true;
      }
      addLog(room, `🛠️ ${p.name} đã hóa giải Mèo Quỷ bằng ${defuseCard.name} và trả nó về Thảm!`, 'success');
    } else {
      const rawPos = parseStrictInt(payload.position);
      const pos = Number.isInteger(rawPos)
        ? Math.max(0, Math.min(ek.drawPile.length, rawPos))
        : Math.floor(Math.random() * (ek.drawPile.length + 1));
      ek.drawPile.splice(pos, 0, pd.bombCard);
      ek.lastBombInsert = {
        playerId,
        playerName: p.name,
        positionFromTop: pos + 1,
        deckSize: ek.drawPile.length,
        ts: Date.now(),
      };
      addLog(room, `🛠️ ${p.name} gỡ bom bằng ${defuseCard.name} và giấu bí mật vào chồng rút!`, 'success');
    }

    if (defuseCard.id === 'ZOMBIE_KITTEN') {
      reviveZombiePlayer(room, playerId, payload.reviveTargetId);
    }

    const cont = pd.continuation;
    ek.pendingDefuse = null;
    if (cont) {
      cont();
    } else {
      resumeTurnOrAdvance(room);
    }
    return { ok: true };
  }

  /**
   * Hoàn thành 1 lượt của `activePlayerId`: trừ Timebomb, chuyển sang người kế tiếp nếu hết turnsRemaining.
   */
  function finishOneTurn(room, { drewCard = false } = {}) {
    const ek = room.ek;
    if (!ek || room.phase === EK_PHASES.GAME_OVER) return;

    const current = getCurrentPlayer(room);
    if (!current || !current.alive) {
      advanceToNextAlivePlayer(room);
      return;
    }

    const ps = ek.playerState[current.id];
    ps.annoyed = false;
    if (drewCard) {
      ps.blind = false;
    }

    // Kiểm tra Timebomb đếm ngược trên người vừa kết thúc 1 lượt
    if (ps.timebombs.length > 0) {
      ps.timebombs.forEach((tb) => {
        tb.turnsLeft -= 1;
      });
      pushFx(room, 'EK_TIMEBOMB_TICK', { playerId: current.id });
      const expiredIdx = ps.timebombs.findIndex((tb) => tb.turnsLeft <= 0);
      if (expiredIdx !== -1) {
        const [expiredTb] = ps.timebombs.splice(expiredIdx, 1);
        addLog(room, `⏱️💥 Bom Hẹn Giờ trên người ${current.name} đã đếm về 0!`, 'danger');
        triggerBombOnPlayer(room, current.id, expiredTb.card, 'TIMEBOMB', () => {
          finishRemainingTurnCountAfterTimebomb(room);
        });
        return;
      }
    }

    finishRemainingTurnCountAfterTimebomb(room);
  }

  function finishRemainingTurnCountAfterTimebomb(room) {
    const ek = room.ek;
    if (!ek || room.phase === EK_PHASES.GAME_OVER) return;
    const current = getCurrentPlayer(room);
    if (!current || !current.alive) {
      advanceToNextAlivePlayer(room);
      return;
    }
    if (ek.turnsRemaining > 1) {
      ek.turnsRemaining -= 1;
      startPlayTurnPhase(room);
      return;
    }
    advanceToNextAlivePlayer(room);
  }

  function advanceToNextAlivePlayer(room, forcedTargetId = null, forcedTurns = 1, fromAttack = false) {
    const ek = room.ek;
    if (!ek || room.phase === EK_PHASES.GAME_OVER) return;
    if (checkWinner(room)) return;

    let nextIdx = -1;
    if (forcedTargetId) {
      const idx = getPlayerIndex(room, forcedTargetId);
      if (idx !== -1 && room.players[idx].alive) {
        nextIdx = idx;
      }
    }
    if (nextIdx === -1) {
      nextIdx = findNextAliveIndex(room, ek.currentTurnIndex, ek.direction);
    }
    if (nextIdx === -1) {
      checkWinner(room);
      return;
    }

    ek.currentTurnIndex = nextIdx;
    ek.turnsRemaining = Math.max(1, forcedTurns);
    ek.currentTurnFromAttack = Boolean(fromAttack);
    ek.turnNumber += 1;
    startPlayTurnPhase(room);
  }

  function resumeTurnOrAdvance(room) {
    const ek = room.ek;
    if (!ek || room.phase === EK_PHASES.GAME_OVER) return;
    if (checkWinner(room)) return;
    const current = getCurrentPlayer(room);
    if (!current || !current.alive) {
      advanceToNextAlivePlayer(room);
      return;
    }
    startPlayTurnPhase(room);
  }

  function startPlayTurnPhase(room) {
    const ek = room.ek;
    if (!ek || room.phase === EK_PHASES.GAME_OVER) return;
    if (checkWinner(room)) return;
    room.phase = EK_PHASES.EK_PLAY_TURN;
    ek.pendingNope = null;
    ek.pendingAction = null;
    ek.pendingDefuse = null;
    ek.pendingImploding = null;
    bumpStep(room);
    schedulePhaseTimer(room, getPlayTurnDurationMs(room), () => {
      const active = getCurrentPlayer(room);
      if (!active || !active.alive) return;
      addLog(room, `⏱️ Hết giờ lượt của ${active.name} — tự động rút 1 lá.`, 'warn');
      executeDrawFromPile(room, active.id, false);
    });
  }

  /**
   * Rút 1 lá từ đỉnh (hoặc đáy) chồng rút, xử lý bẫy Ta Lấy Cái Này & mọi loại Bom.
   */
  function executeDrawFromPile(room, drawerId, fromBottom = false) {
    const ek = room.ek;
    const drawer = getPlayer(room, drawerId);
    const drawerPs = ek.playerState[drawerId];
    if (!drawer || !drawerPs || !drawer.alive) {
      advanceToNextAlivePlayer(room);
      return;
    }

    if (ek.drawPile.length === 0) {
      // Hết chồng bài rút: hồi lại từ discard (chừa lại lá trên cùng nếu có), bỏ bom không hợp lệ nếu chẳng còn gì
      addLog(room, '⚠️ Chồng bài rút đã hết! Trộn lại chồng bài bỏ (trừ bom) để tiếp tục.', 'warn');
      if (ek.discardPile.length > 0) {
        const safeRecycle = ek.discardPile.filter(
          (c) => c.id !== 'EXPLODING_KITTEN' && c.id !== 'IMPLODING_KITTEN' && c.id !== 'TIMEBOMB_KITTEN',
        );
        ek.discardPile = [];
        ek.drawPile = shuffle(safeRecycle);
      }
      if (ek.drawPile.length === 0) {
        finishOneTurn(room, { drewCard: true });
        return;
      }
    }

    const drawnCard = fromBottom ? ek.drawPile.pop() : ek.drawPile.shift();

    // Kiểm tra bẫy "Ta Lấy Cái Này" (ILL_TAKE_THAT) gắn trên drawer
    let receiverId = drawerId;
    if (!fromBottom && drawerPs.illTakeThatBy.length > 0) {
      while (drawerPs.illTakeThatBy.length > 0) {
        const trapOwnerId = drawerPs.illTakeThatBy.shift();
        const trapOwner = getPlayer(room, trapOwnerId);
        if (trapOwner && trapOwner.alive) {
          receiverId = trapOwnerId;
          addLog(room, `🧲 Bẫy "Ta Lấy Cái Này"! Lá ${drawer.name} vừa rút bay thẳng sang ${trapOwner.name}!`, 'warn');
          break;
        }
      }
    }

    const receiver = getPlayer(room, receiverId);
    const receiverPs = ek.playerState[receiverId];

    pushFx(room, 'EK_DRAW', { toId: receiverId, fromBottom });

    // Xử lý từng loại lá rút được trên receiver
    if (drawnCard.id === 'IMPLODING_KITTEN') {
      if (drawnCard.faceUp) {
        addLog(room, `🌀💥 ${receiver.name} rút trúng Mèo Nổ Sập ĐANG NGỬA — không thể gỡ bom!`, 'danger');
        triggerBombOnPlayer(room, receiverId, drawnCard, 'IMPLODING_FACEUP', () => {
          finishOneTurn(room, { drewCard: true });
        });
        return;
      }
      drawnCard.faceUp = true;
      ek.pendingImploding = {
        playerId: receiverId,
        card: drawnCard,
      };
      room.phase = EK_PHASES.EK_RESOLVE_IMPLODING_INSERT;
      bumpStep(room);
      addLog(room, `🌀 ${receiver.name} rút trúng Mèo Nổ Sập ÚP! Lật ngửa và chọn chỗ nhét lại...`, 'warn');
      schedulePhaseTimer(room, timers.RESOLVE_IMPLODING_INSERT, () => {
        const pi = ek.pendingImploding;
        if (!pi) return;
        const pos = Math.floor(Math.random() * (ek.drawPile.length + 1));
        resolveImplodingInsertChoice(room, pi.playerId, { position: pos });
      });
      return;
    }

    if (drawnCard.id === 'EXPLODING_KITTEN') {
      const hasStreaking = receiverPs.hand.some((c) => c.id === 'STREAKING_KITTEN');
      const heldExploding = receiverPs.hand.filter((c) => c.id === 'EXPLODING_KITTEN').length;
      if (hasStreaking && heldExploding === 0) {
        receiverPs.hand.push(drawnCard);
        addLog(room, `🏃 ${receiver.name} rút bài và bình tĩnh kết thúc lượt.`, 'info');
        pushPrivateNotice(
          room,
          [receiverId],
          '🏃 Mèo Thả Rong kích hoạt!',
          ['Bạn vừa rút trúng Mèo Nổ và giấu bí mật nó lên tay an toàn! Đừng để mất Mèo Thả Rong.'],
          [drawnCard],
        );
        finishOneTurn(room, { drewCard: true });
        return;
      }
      addLog(room, `💣 ${receiver.name} rút trúng Mèo Nổ!`, 'danger');
      triggerBombOnPlayer(room, receiverId, drawnCard, 'EXPLODING', () => {
        finishOneTurn(room, { drewCard: true });
      });
      return;
    }

    if (drawnCard.id === 'TIMEBOMB_KITTEN') {
      receiverPs.timebombs.push({
        uid: drawnCard.uid,
        turnsLeft: 3,
        card: drawnCard,
      });
      addLog(room, `⏱️ ${receiver.name} rút trúng Bom Hẹn Giờ! Còn 3 lượt trước khi nổ!`, 'warn');
      pushFx(room, 'EK_TIMEBOMB_TICK', { playerId: receiverId });
      finishOneTurn(room, { drewCard: true });
      return;
    }

    // Lá bài thường an toàn
    receiverPs.hand.push(drawnCard);
    if (receiverId === drawerId) {
      addLog(room, `🃏 ${drawer.name} rút 1 lá an toàn.`, 'info');
    } else {
      addLog(room, `🧲 ${receiver.name} đã hốt lá an toàn từ bẫy đặt lên ${drawer.name}.`, 'info');
    }
    finishOneTurn(room, { drewCard: true });
  }

  function resolveImplodingInsertChoice(room, playerId, payload = {}) {
    const ek = room.ek;
    const pi = ek.pendingImploding;
    if (!pi || pi.playerId !== playerId) {
      return { ok: false, error: 'Không tới lượt bạn đặt lại Mèo Nổ Sập.' };
    }
    const rawPos = parseStrictInt(payload.position);
    const pos = Number.isInteger(rawPos)
      ? Math.max(0, Math.min(ek.drawPile.length, rawPos))
      : Math.floor(Math.random() * (ek.drawPile.length + 1));

    ek.drawPile.splice(pos, 0, pi.card);
    const p = getPlayer(room, playerId);
    ek.lastBombInsert = {
      playerId,
      playerName: p?.name || '?',
      positionFromTop: pos + 1,
      deckSize: ek.drawPile.length,
      ts: Date.now(),
    };
    ek.pendingImploding = null;
    addLog(room, `🌀 ${p?.name || '?'} đã đặt ngửa Mèo Nổ Sập trở lại chồng rút!`, 'warn');
    finishOneTurn(room, { drewCard: true });
    return { ok: true };
  }

  /**
   * Thực thi hành động đã vượt qua cửa sổ NOPE (nopeCount chẵn).
   */
  function executeConfirmedPlay(room, play) {
    const ek = room.ek;
    const actor = getPlayer(room, play.actorId);
    const actorPs = ek.playerState[play.actorId];
    if (!actor || !actorPs) {
      resumeTurnOrAdvance(room);
      return;
    }

    if (play.mode === 'COMBO_2') {
      const target = getPlayer(room, play.targetId);
      const tPs = ek.playerState[play.targetId];
      if (!target || !tPs || getTotalHandCount(tPs) === 0) {
        addLog(room, `🐾 Combo 2 lá của ${actor.name} hụt vì đối thủ hết bài.`, 'info');
        resumeTurnOrAdvance(room);
        return;
      }
      const res = transferCard(room, play.targetId, play.actorId, { random: true });
      addLog(room, `🐾 ${actor.name} đánh Combo 2 lá cướp 1 lá ngẫu nhiên của ${target.name}!`, 'warn');
      if (res && res.triggeredBombFor) {
        triggerBombOnPlayer(room, res.triggeredBombFor, res.bombCard, 'EXPLODING', () => {
          resumeTurnOrAdvance(room);
        });
        return;
      }
      resumeTurnOrAdvance(room);
      return;
    }

    if (play.mode === 'COMBO_3') {
      const target = getPlayer(room, play.targetId);
      const tPs = ek.playerState[play.targetId];
      const guessDef = EK_CARDS[play.guessCardId];
      if (!target || !tPs || !guessDef) {
        resumeTurnOrAdvance(room);
        return;
      }
      // Ưu tiên tìm trong stash trước (Tower of Power) rồi mới tới hand
      let foundSource = null;
      let foundIdx = tPs.stash.findIndex((c) => c.id === play.guessCardId);
      if (foundIdx !== -1) {
        foundSource = 'stash';
      } else {
        foundIdx = tPs.hand.findIndex((c) => c.id === play.guessCardId);
        if (foundIdx !== -1) foundSource = 'hand';
      }
      if (!foundSource) {
        addLog(
          room,
          `🐾 ${actor.name} đánh Combo 3 lá đòi "${guessDef.name}" từ ${target.name} — nhưng không có!`,
          'info',
        );
        resumeTurnOrAdvance(room);
        return;
      }
      const res = transferCard(room, play.targetId, play.actorId, { source: foundSource, index: foundIdx });
      addLog(
        room,
        `🐾 ${actor.name} đánh Combo 3 lá đoạt thành công "${guessDef.name}" từ ${target.name}!`,
        'success',
      );
      if (res && res.triggeredBombFor) {
        triggerBombOnPlayer(room, res.triggeredBombFor, res.bombCard, 'EXPLODING', () => {
          resumeTurnOrAdvance(room);
        });
        return;
      }
      resumeTurnOrAdvance(room);
      return;
    }

    if (play.mode === 'COMBO_5') {
      const selectableDiscards = ek.discardPile.filter(
        (c) => c.id !== 'EXPLODING_KITTEN' && c.id !== 'IMPLODING_KITTEN' && c.id !== 'TIMEBOMB_KITTEN',
      );
      if (selectableDiscards.length === 0) {
        addLog(room, `🐾 Combo 5 lá của ${actor.name} nhưng chồng bỏ chưa có lá hợp lệ.`, 'info');
        resumeTurnOrAdvance(room);
        return;
      }
      openActionResolution(room, {
        type: 'COMBO_5_PICK',
        actorId: play.actorId,
        promptPlayerId: play.actorId,
      });
      return;
    }

    // Single card effect
    executeSingleCardEffect(room, play.actorId, play.cardId, play.targetId, play);
  }

  function executeSingleCardEffect(room, actorId, cardId, targetId = null, meta = {}) {
    const ek = room.ek;
    const actor = getPlayer(room, actorId);
    const actorPs = ek.playerState[actorId];
    if (!actor || !actorPs) {
      resumeTurnOrAdvance(room);
      return;
    }

    switch (cardId) {
      case 'SKIP': {
        addLog(room, `⏭️ ${actor.name} Bỏ Qua 1 lượt không cần rút bài!`, 'info');
        finishOneTurn(room, { drewCard: false });
        return;
      }
      case 'SUPER_SKIP': {
        ek.turnsRemaining = 1;
        addLog(room, `⚡ ${actor.name} dùng Siêu Bỏ Qua — thoát toàn bộ lượt bị dồn!`, 'success');
        finishOneTurn(room, { drewCard: false });
        return;
      }
      case 'REVERSE': {
        ek.direction = ek.direction === 1 ? -1 : 1;
        pushFx(room, 'EK_REVERSE', { direction: ek.direction, playerId: actorId });
        addLog(
          room,
          `🔄 ${actor.name} Đảo Chiều vòng chơi (${ek.direction === 1 ? 'Theo kim đồng hồ' : 'Ngược kim đồng hồ'}) & bỏ qua 1 lượt!`,
          'info',
        );
        finishOneTurn(room, { drewCard: false });
        return;
      }
      case 'DRAW_FROM_BOTTOM': {
        addLog(room, `⬇️ ${actor.name} Rút Từ Đáy chồng bài!`, 'info');
        executeDrawFromPile(room, actorId, true);
        return;
      }
      case 'ATTACK': {
        const nextTurns = (ek.currentTurnFromAttack ? ek.turnsRemaining : 0) + 2;
        pushFx(room, 'EK_ATTACK', { fromId: actorId, turns: nextTurns });
        addLog(room, `⚔️ ${actor.name} Tấn Công! Người kế tiếp phải đi ${nextTurns} lượt!`, 'warn');
        advanceToNextAlivePlayer(room, null, nextTurns, true);
        return;
      }
      case 'TARGETED_ATTACK': {
        const target = getPlayer(room, targetId);
        const nextTurns = (ek.currentTurnFromAttack ? ek.turnsRemaining : 0) + 2;
        if (!target || !target.alive || target.id === actorId) {
          advanceToNextAlivePlayer(room, null, nextTurns, true);
          return;
        }
        pushFx(room, 'EK_ATTACK', { fromId: actorId, toId: targetId, turns: nextTurns });
        addLog(room, `🎯 ${actor.name} Tấn Công Chỉ Định vào ${target.name} (${nextTurns} lượt)!`, 'warn');
        advanceToNextAlivePlayer(room, targetId, nextTurns, true);
        return;
      }
      case 'SLAP': {
        const target = getPlayer(room, targetId);
        const nextTurns = (ek.currentTurnFromAttack ? ek.turnsRemaining : 0) + 2;
        if (!target || !target.alive || target.id === actorId) {
          advanceToNextAlivePlayer(room, null, nextTurns, true);
          return;
        }
        pushFx(room, 'EK_ATTACK', { fromId: actorId, toId: targetId, turns: nextTurns });
        addLog(room, `👋 ${actor.name} Tát Cộng Dồn lên ${target.name} (${nextTurns} lượt)!`, 'warn');
        advanceToNextAlivePlayer(room, targetId, nextTurns, true);
        return;
      }
      case 'PERSONAL_ATTACK': {
        ek.turnsRemaining += 2;
        ek.currentTurnFromAttack = true;
        pushFx(room, 'EK_ATTACK', { fromId: actorId, toId: actorId, turns: ek.turnsRemaining });
        addLog(room, `🤪 ${actor.name} Tự Hủy ×3 — nhận thêm +2 lượt (còn ${ek.turnsRemaining} lượt)!`, 'warn');
        resumeTurnOrAdvance(room);
        return;
      }
      case 'ATTACK_OF_THE_DEAD': {
        const target = getPlayer(room, targetId);
        const deadCount = room.players.filter((p) => !p.alive).length;
        const added = Math.max(2, deadCount * 2);
        const nextTurns = (ek.currentTurnFromAttack ? ek.turnsRemaining : 0) + added;
        pushFx(room, 'EK_ATTACK', { fromId: actorId, toId: targetId, turns: nextTurns });
        addLog(
          room,
          `💀 ${actor.name} triệu hồi Đội Quân Xác Sống ép ${target?.name || '?'} đi ${nextTurns} lượt!`,
          'warn',
        );
        advanceToNextAlivePlayer(room, targetId, nextTurns, true);
        return;
      }
      case 'SHUFFLE': {
        ek.drawPile = shuffle(ek.drawPile);
        pushFx(room, 'EK_SHUFFLE', { playerId: actorId, shuffleCount: 1 });
        addLog(room, `🔀 ${actor.name} đang Xáo chồng bài rút...`, 'info');
        openActionResolution(room, {
          type: 'SHUFFLE_INTERACTIVE',
          actorId,
          promptPlayerId: actorId,
          shuffleCount: 1,
        });
        return;
      }
      case 'SWAP_TOP_BOTTOM': {
        if (ek.drawPile.length >= 2) {
          const top = ek.drawPile[0];
          ek.drawPile[0] = ek.drawPile[ek.drawPile.length - 1];
          ek.drawPile[ek.drawPile.length - 1] = top;
        }
        pushFx(room, 'EK_SHUFFLE', { playerId: actorId });
        addLog(room, `🔃 ${actor.name} đã hoán đổi lá trên Đỉnh và dưới Đáy chồng bài!`, 'info');
        resumeTurnOrAdvance(room);
        return;
      }
      case 'CATOMIC_BOMB': {
        const bombs = [];
        const rest = [];
        for (const c of ek.drawPile) {
          if (c.id === 'EXPLODING_KITTEN') bombs.push(c);
          else rest.push(c);
        }
        ek.drawPile = [...bombs, ...shuffle(rest)];
        pushFx(room, 'EK_SHUFFLE', { playerId: actorId, catomic: true });
        addLog(
          room,
          `☢️ ${actor.name} kích hoạt Bom Nguyên Tử! ${bombs.length} Mèo Nổ đã được đưa lên ĐỈNH chồng bài!`,
          'danger',
        );
        finishOneTurn(room, { drewCard: false });
        return;
      }
      case 'SEE_THE_FUTURE':
      case 'SEE_THE_FUTURE_5X': {
        const n = cardId === 'SEE_THE_FUTURE_5X' ? 5 : 3;
        const topCards = ek.drawPile.slice(0, n);
        pushPrivateNotice(
          room,
          [actorId],
          cardId === 'SEE_THE_FUTURE_5X' ? '🔭 Tiên Tri 5 Lá' : '🔮 Nhìn Tương Lai (3 lá)',
          topCards.length > 0
            ? topCards.map((c, i) => `#${i + 1} (trên cùng): ${c.name}${c.faceUp ? ' [ĐANG NGỬA!]' : ''}`)
            : ['Chồng bài rút đang trống.'],
          topCards,
        );
        addLog(room, `🔮 ${actor.name} đã soi trước ${topCards.length} lá trên cùng.`, 'info');
        resumeTurnOrAdvance(room);
        return;
      }
      case 'REVEAL_THE_FUTURE': {
        const topCards = ek.drawPile.slice(0, 3);
        ek.publicPeek = {
          ts: Date.now(),
          title: `🔦 ${actor.name} Hé Lộ Tương Lai`,
          cards: topCards.map((c) => ({ uid: c.uid, id: c.id, name: c.name, faceUp: Boolean(c.faceUp) })),
        };
        addLog(
          room,
          `🔦 ${actor.name} công khai 3 lá đầu: ${topCards.map((c) => c.name).join(' → ') || 'Trống'}`,
          'warn',
        );
        resumeTurnOrAdvance(room);
        return;
      }
      case 'RAISING_HECK': {
        const count = Math.min(2, ek.drawPile.length);
        const topTwo = ek.drawPile.slice(0, count);
        if (count === 2) {
          ek.drawPile[0] = topTwo[1];
          ek.drawPile[1] = topTwo[0];
        }
        const after = ek.drawPile.slice(0, count);
        ek.publicPeek = {
          ts: Date.now(),
          title: `🔥 ${actor.name} Khuấy Đảo Địa Ngục (Đã đảo thứ tự 2 lá đầu!)`,
          cards: after.map((c) => ({ uid: c.uid, id: c.id, name: c.name, faceUp: Boolean(c.faceUp) })),
        };
        addLog(
          room,
          `🔥 ${actor.name} lật & đảo ngược 2 lá đầu thành: ${after.map((c) => c.name).join(' → ') || 'Trống'}`,
          'warn',
        );
        resumeTurnOrAdvance(room);
        return;
      }
      case 'ALTER_THE_FUTURE':
      case 'ALTER_THE_FUTURE_NOW':
      case 'SHARE_THE_FUTURE': {
        const topCards = ek.drawPile.slice(0, 3);
        if (topCards.length <= 1) {
          if (cardId === 'SHARE_THE_FUTURE') {
            const nextIdx = findNextAliveIndex(room, getPlayerIndex(room, actorId), ek.direction);
            const nextP = nextIdx !== -1 ? room.players[nextIdx] : null;
            if (nextP) {
              pushPrivateNotice(
                room,
                [actorId, nextP.id],
                '🤝 Chia Sẻ Tương Lai',
                topCards.map((c, i) => `#${i + 1}: ${c.name}`),
                topCards,
              );
            }
          }
          addLog(room, `✨ ${actor.name} dùng ${EK_CARDS[cardId].name} (chồng bài chỉ còn ≤ 1 lá).`, 'info');
          resumeTurnOrAdvance(room);
          return;
        }
        openActionResolution(room, {
          type: cardId === 'SHARE_THE_FUTURE' ? 'SHARE_TOP' : 'REORDER_TOP',
          actorId,
          promptPlayerId: actorId,
          topCards: topCards.map((c) => ({ ...c })),
          resumeMode: meta.outOfTurn ? 'RESTORE_PHASE' : 'PLAY_TURN',
        });
        return;
      }
      case 'CLAIRVOYANCE': {
        if (!ek.lastBombInsert) {
          pushPrivateNotice(room, [actorId], '👁️‍🗨️ Thấu Thị Bom', ['Chưa có ai nhét bom gần đây trong ván này.']);
        } else {
          const info = ek.lastBombInsert;
          pushPrivateNotice(room, [actorId], '👁️‍🗨️ Thấu Thị Bom', [
            `${info.playerName} vừa giấu bom ở vị trí #${info.positionFromTop} từ trên xuống (lúc chồng rút có ${info.deckSize} lá).`,
          ]);
        }
        addLog(room, `👁️‍🗨️ ${actor.name} kích hoạt Thấu Thị Bom!`, 'info');
        if (meta.outOfTurn) return;
        resumeTurnOrAdvance(room);
        return;
      }
      case 'FAVOR': {
        const target = getPlayer(room, targetId);
        const tPs = ek.playerState[targetId];
        if (!target || !tPs || getTotalHandCount(tPs) === 0) {
          addLog(room, `🙏 ${actor.name} Xin Xỏ ${target?.name || '?'} nhưng họ hết bài.`, 'info');
          resumeTurnOrAdvance(room);
          return;
        }
        openActionResolution(room, {
          type: 'FAVOR_GIVE',
          actorId,
          targetId,
          promptPlayerId: targetId,
        });
        return;
      }
      case 'BLIND_STEAL': {
        const target = getPlayer(room, targetId);
        const tPs = ek.playerState[targetId];
        if (!target || !tPs || getTotalHandCount(tPs) === 0) {
          addLog(room, `🥷 ${actor.name} Móc Túi ${target?.name || '?'} nhưng họ hết bài.`, 'info');
          resumeTurnOrAdvance(room);
          return;
        }
        const res = transferCard(room, targetId, actorId, { random: true });
        addLog(room, `🥷 ${actor.name} Móc Túi Chớp Nhoáng 1 lá từ ${target.name}!`, 'warn');
        if (res && res.triggeredBombFor) {
          triggerBombOnPlayer(room, res.triggeredBombFor, res.bombCard, 'EXPLODING', () => {
            resumeTurnOrAdvance(room);
          });
          return;
        }
        resumeTurnOrAdvance(room);
        return;
      }
      case 'ANNOY': {
        const target = getPlayer(room, targetId);
        const tPs = ek.playerState[targetId];
        if (target && tPs && target.alive) {
          tPs.annoyed = true;
          pushFx(room, 'EK_CURSE', { fromId: actorId, targetId, kind: 'ANNOY' });
          addLog(room, `💢 ${actor.name} Khóa Bài ${target.name} — lượt tới không thể đánh lá Chức năng!`, 'warn');
        }
        resumeTurnOrAdvance(room);
        return;
      }
      case 'CURSE_CAT_BUTT': {
        const target = getPlayer(room, targetId);
        const tPs = ek.playerState[targetId];
        if (target && tPs && target.alive) {
          tPs.blind = true;
          pushFx(room, 'EK_CURSE', { fromId: actorId, targetId, kind: 'BLIND' });
          addLog(room, `🍑 ${actor.name} nguyền Mù Bài lên ${target.name}!`, 'warn');
        }
        resumeTurnOrAdvance(room);
        return;
      }
      case 'MARK': {
        const target = getPlayer(room, targetId);
        const tPs = ek.playerState[targetId];
        if (target && tPs && tPs.hand.length > 0) {
          const unmarked = tPs.hand.filter((c) => !c.marked);
          const pool = unmarked.length > 0 ? unmarked : tPs.hand;
          const picked = pool[Math.floor(Math.random() * pool.length)];
          picked.marked = true;
          addLog(room, `👁️ ${actor.name} Đánh Dấu làm lộ lá "${picked.name}" trên tay ${target.name}!`, 'warn');
        } else {
          addLog(room, `👁️ ${actor.name} dùng Đánh Dấu nhưng ${target?.name || '?'} không còn bài trên tay.`, 'info');
        }
        resumeTurnOrAdvance(room);
        return;
      }
      case 'GARBAGE_COLLECTION': {
        const contributors = room.players.filter((p) => (p.alive || ek.playerState[p.id]?.isZombie) && ek.playerState[p.id].hand.length > 0);
        if (contributors.length === 0) {
          ek.drawPile = shuffle(ek.drawPile);
          resumeTurnOrAdvance(room);
          return;
        }
        openActionResolution(room, {
          type: 'GARBAGE_COLLECTION_PICK',
          actorId,
          promptPlayerIds: contributors.map((p) => p.id),
          remainingPlayerIds: contributors.map((p) => p.id),
        });
        return;
      }
      case 'POTLUCK': {
        const startIdx = getPlayerIndex(room, actorId);
        const order = [];
        for (let i = 0; i < room.players.length; i += 1) {
          const idx = (startIdx + i * (ek.direction === -1 ? -1 : 1) + room.players.length * 4) % room.players.length;
          const p = room.players[idx];
          if (p && (p.alive || ek.playerState[p.id]?.isZombie) && ek.playerState[p.id].hand.length > 0) {
            order.push(p.id);
          }
        }
        if (order.length === 0) {
          resumeTurnOrAdvance(room);
          return;
        }
        openActionResolution(room, {
          type: 'POTLUCK_PICK',
          actorId,
          orderIds: order,
          currentStep: 0,
          promptPlayerId: order[0],
          collectedCards: [],
        });
        return;
      }
      case 'TOWER_OF_POWER': {
        // Tạo 4 lá kho báu an toàn đội trên vương miện
        const bonusPool = shuffle(['CAT_TACO', 'CAT_MELON', 'CAT_POTATO', 'CAT_BEARD', 'CAT_RAINBOW', 'SKIP', 'FAVOR', 'NOPE']);
        for (let i = 0; i < 4; i += 1) {
          const cid = bonusPool[i];
          const def = EK_CARDS[cid];
          actorPs.stash.push({
            uid: `ek-tower-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
            id: def.id,
            name: def.name,
            expansion: def.expansion,
          });
        }
        pushFx(room, 'EK_TOWER', { playerId: actorId });
        addLog(room, `👑 ${actor.name} đội Vương Miện Tháp Quyền Lực (+4 lá kho báu bảo vệ tay bài)!`, 'success');
        resumeTurnOrAdvance(room);
        return;
      }
      case 'ILL_TAKE_THAT': {
        const target = getPlayer(room, targetId);
        const tPs = ek.playerState[targetId];
        if (target && tPs && target.alive && target.id !== actorId) {
          tPs.illTakeThatBy.push(actorId);
          addLog(room, `🧲 ${actor.name} đặt bẫy "Ta Lấy Cái Này" trước mặt ${target.name}!`, 'warn');
        }
        resumeTurnOrAdvance(room);
        return;
      }
      case 'BURY': {
        if (ek.drawPile.length === 0) {
          addLog(room, `🕳️ ${actor.name} dùng Chôn Vùi nhưng chồng bài đang trống.`, 'info');
          finishOneTurn(room, { drewCard: false });
          return;
        }
        const topCard = ek.drawPile.shift();
        openActionResolution(room, {
          type: 'BURY_INSERT',
          actorId,
          promptPlayerId: actorId,
          card: topCard,
        });
        return;
      }
      case 'BARKING_KITTEN': {
        // Kiểm tra xem có người chơi nào đang cầm lá BARKING_KITTEN khác trên tay/stash hay bàn đã có barkingPending không
        let otherHolderId = null;
        let otherHolderSrc = null;
        let otherHolderIdx = -1;
        for (const p of room.players) {
          if (!p.alive || p.id === actorId) continue;
          const pPs = ek.playerState[p.id];
          const idxH = pPs.hand.findIndex((c) => c.id === 'BARKING_KITTEN');
          if (idxH !== -1) {
            otherHolderId = p.id;
            otherHolderSrc = 'hand';
            otherHolderIdx = idxH;
            break;
          }
          const idxS = pPs.stash.findIndex((c) => c.id === 'BARKING_KITTEN');
          if (idxS !== -1) {
            otherHolderId = p.id;
            otherHolderSrc = 'stash';
            otherHolderIdx = idxS;
            break;
          }
        }

        if (otherHolderId) {
          const victim = getPlayer(room, otherHolderId);
          const victimPs = ek.playerState[otherHolderId];
          const [matchedBark] = (otherHolderSrc === 'stash' ? victimPs.stash : victimPs.hand).splice(otherHolderIdx, 1);
          ek.discardPile.push(matchedBark);

          const halfCount = Math.ceil(victimPs.hand.length / 2);
          if (halfCount === 0) {
            addLog(room, `🐶 ${actor.name} sủa trúng ${victim.name} nhưng họ không còn bài trên tay!`, 'info');
            resumeTurnOrAdvance(room);
            return;
          }

          let triggeredBomb = null;
          for (let i = 0; i < halfCount; i += 1) {
            const res = transferCard(room, otherHolderId, actorId, { source: 'hand', random: true });
            if (res && res.triggeredBombFor && !triggeredBomb) {
              triggeredBomb = res;
            }
          }
          addLog(
            room,
            `🐶💥 Kèo Mèo Sủa khớp đôi! ${actor.name} lấy ${halfCount} lá từ ${victim.name} và phải chọn trả lại ${halfCount} lá!`,
            'warn',
          );
          if (triggeredBomb) {
            triggerBombOnPlayer(room, triggeredBomb.triggeredBombFor, triggeredBomb.bombCard, 'EXPLODING', () => {
              if (actor.alive && victim.alive && actorPs.hand.length >= halfCount) {
                openActionResolution(room, {
                  type: 'BARKING_RETURN',
                  actorId,
                  targetId: otherHolderId,
                  promptPlayerId: actorId,
                  returnCount: halfCount,
                });
              } else {
                resumeTurnOrAdvance(room);
              }
            });
            return;
          }
          openActionResolution(room, {
            type: 'BARKING_RETURN',
            actorId,
            targetId: otherHolderId,
            promptPlayerId: actorId,
            returnCount: halfCount,
          });
          return;
        }

        if (ek.barkingPending && ek.barkingPending.ownerId !== actorId) {
          const winnerId = ek.barkingPending.ownerId;
          const winner = getPlayer(room, winnerId);
          const winnerPs = ek.playerState[winnerId];
          ek.barkingPending = null;
          if (!winner || !winner.alive) {
            resumeTurnOrAdvance(room);
            return;
          }
          const halfCount = Math.ceil(actorPs.hand.length / 2);
          if (halfCount === 0) {
            addLog(room, `🐶 ${actor.name} đặt Mèo Sủa thứ 2 lên bàn (không có bài để mất cho ${winner.name}).`, 'info');
            resumeTurnOrAdvance(room);
            return;
          }
          let triggeredBomb = null;
          for (let i = 0; i < halfCount; i += 1) {
            const res = transferCard(room, actorId, winnerId, { source: 'hand', random: true });
            if (res && res.triggeredBombFor && !triggeredBomb) {
              triggeredBomb = res;
            }
          }
          addLog(
            room,
            `🐶💥 ${actor.name} sủa đúng Mèo Sủa đang chờ của ${winner.name}! ${winner.name} nhận ${halfCount} lá và chọn trả lại ${halfCount} lá!`,
            'warn',
          );
          if (triggeredBomb) {
            triggerBombOnPlayer(room, triggeredBomb.triggeredBombFor, triggeredBomb.bombCard, 'EXPLODING', () => {
              if (winner.alive && actor.alive && winnerPs.hand.length >= halfCount) {
                openActionResolution(room, {
                  type: 'BARKING_RETURN',
                  actorId: winnerId,
                  targetId: actorId,
                  promptPlayerId: winnerId,
                  returnCount: halfCount,
                });
              } else {
                resumeTurnOrAdvance(room);
              }
            });
            return;
          }
          openActionResolution(room, {
            type: 'BARKING_RETURN',
            actorId: winnerId,
            targetId: actorId,
            promptPlayerId: winnerId,
            returnCount: halfCount,
          });
          return;
        }

        ek.barkingPending = { ownerId: actorId };
        addLog(room, `🐶 ${actor.name} đặt Mèo Sủa chờ trước mặt (ai cầm lá thứ 2 sẽ bị mất nửa tay)!`, 'warn');
        resumeTurnOrAdvance(room);
        return;
      }
      case 'FEED_THE_DEAD': {
        const zombies = getZombiePlayers(room);
        const zTarget = zombies.find((z) => z.id === targetId) || zombies[0];
        if (!zTarget) {
          addLog(room, `🍖 ${actor.name} đánh Hiến Tế Xác Sống nhưng chưa có ai là Xác Sống!`, 'info');
          resumeTurnOrAdvance(room);
          return;
        }
        const givers = room.players.filter((p) => p.alive && ek.playerState[p.id].hand.length > 0);
        if (givers.length === 0) {
          resumeTurnOrAdvance(room);
          return;
        }
        openActionResolution(room, {
          type: 'FEED_THE_DEAD_PICK',
          actorId,
          zombieTargetId: zTarget.id,
          promptPlayerIds: givers.map((g) => g.id),
          remainingPlayerIds: givers.map((g) => g.id),
        });
        return;
      }
      case 'GRAVE_ROBBER': {
        const zombies = getZombiePlayers(room).filter((z) => ek.playerState[z.id].hand.length > 0);
        if (zombies.length === 0) {
          addLog(room, `🪦 ${actor.name} đánh Đào Mộ nhưng không có Xác Sống nào còn bài.`, 'info');
          resumeTurnOrAdvance(room);
          return;
        }
        openActionResolution(room, {
          type: 'GRAVE_ROBBER_PICK',
          actorId,
          promptPlayerIds: zombies.map((z) => z.id),
          remainingPlayerIds: zombies.map((z) => z.id),
        });
        return;
      }
      case 'DIG_DEEPER': {
        if (ek.drawPile.length === 0) {
          executeDrawFromPile(room, actorId, false);
          return;
        }
        const topCard = ek.drawPile[0];
        openActionResolution(room, {
          type: 'DIG_DEEPER_DECIDE',
          actorId,
          promptPlayerId: actorId,
          topCard: { ...topCard },
        });
        return;
      }
      case 'ARMAGEDDON': {
        const target = getPlayer(room, targetId);
        if (!target || !target.alive || target.id === actorId) {
          resumeTurnOrAdvance(room);
          return;
        }
        if (!ek.mat || !ek.mat.enabled || (!ek.mat.godcatAvailable && !ek.mat.devilcatAvailable)) {
          addLog(room, `⚖️ ${actor.name} đánh Armageddon nhưng Thảm Thiện–Ác đã hết bài!`, 'info');
          resumeTurnOrAdvance(room);
          return;
        }
        openActionResolution(room, {
          type: 'ARMAGEDDON_ASSIGN',
          actorId,
          targetId,
          promptPlayerId: actorId,
        });
        return;
      }
      case 'GODCAT': {
        openActionResolution(room, {
          type: 'GODCAT_CHOOSE',
          actorId,
          promptPlayerId: actorId,
        });
        return;
      }
      case 'HOT_POTATO': {
        if (actorPs.timebombs.length === 0) {
          addLog(room, `🥔 ${actor.name} đánh Chuyền Bom Nóng nhưng không có Bom Hẹn Giờ nào trên người!`, 'info');
          resumeTurnOrAdvance(room);
          return;
        }
        const target = getPlayer(room, targetId);
        const tPs = ek.playerState[targetId];
        if (!target || !tPs || !target.alive || target.id === actorId) {
          resumeTurnOrAdvance(room);
          return;
        }
        const [tb] = actorPs.timebombs.splice(0, 1);
        tPs.timebombs.push(tb);
        pushFx(room, 'EK_TIMEBOMB_TICK', { fromId: actorId, targetId });
        addLog(
          room,
          `🥔⏱️ ${actor.name} chuyền Bom Hẹn Giờ (còn ${tb.turnsLeft} lượt) sang cho ${target.name}!`,
          'warn',
        );
        resumeTurnOrAdvance(room);
        return;
      }
      case 'WIRE_CUTTER': {
        if (actorPs.timebombs.length === 0) {
          addLog(room, `✂️ ${actor.name} dùng Kìm Cắt Dây nhưng không có Bom Hẹn Giờ nào trên người.`, 'info');
          resumeTurnOrAdvance(room);
          return;
        }
        const [tb] = actorPs.timebombs.splice(0, 1);
        ek.discardPile.push(tb.card);
        addLog(room, `✂️ ${actor.name} cắt phăng dây Bom Hẹn Giờ! Quả bom đã bị vô hiệu hóa hoàn toàn!`, 'success');
        resumeTurnOrAdvance(room);
        return;
      }
      case 'DETONATOR': {
        const target = getPlayer(room, targetId);
        const tPs = ek.playerState[targetId];
        if (!target || !tPs || !target.alive || tPs.timebombs.length === 0) {
          addLog(room, `🧨 ${actor.name} bấm Kích Nổ Sớm nhưng mục tiêu không có Bom Hẹn Giờ.`, 'info');
          resumeTurnOrAdvance(room);
          return;
        }
        const tb = tPs.timebombs[0];
        tb.turnsLeft -= 2;
        pushFx(room, 'EK_TIMEBOMB_TICK', { fromId: actorId, targetId });
        if (tb.turnsLeft <= 0) {
          tPs.timebombs.shift();
          addLog(room, `🧨💥 ${actor.name} kích nổ sớm Bom Hẹn Giờ trên người ${target.name}!`, 'danger');
          triggerBombOnPlayer(room, targetId, tb.card, 'TIMEBOMB', () => {
            resumeTurnOrAdvance(room);
          });
          return;
        }
        addLog(
          room,
          `🧨 ${actor.name} rút ngắn Bom Hẹn Giờ của ${target.name} xuống còn ${tb.turnsLeft} lượt!`,
          'warn',
        );
        resumeTurnOrAdvance(room);
        return;
      }
      default: {
        // Lá Mèo Thường đánh đơn lẻ (trừ lúc bị mù) -> không hiệu ứng
        addLog(room, `🃏 ${actor.name} đánh lá ${EK_CARDS[cardId]?.name || cardId}.`, 'info');
        resumeTurnOrAdvance(room);
      }
    }
  }

  function openActionResolution(room, pending) {
    const ek = room.ek;
    ek.pendingAction = pending;
    room.phase = EK_PHASES.EK_RESOLVE_ACTION;
    bumpStep(room);
    schedulePhaseTimer(room, timers.RESOLVE_ACTION, () => {
      autoResolveActionTimeout(room);
    });
  }

  function autoResolveActionTimeout(room) {
    const ek = room.ek;
    const pa = ek && ek.pendingAction;
    if (!pa) return;

    switch (pa.type) {
      case 'COMBO_5_PICK': {
        const idx = ek.discardPile.findIndex(
          (c) => c.id !== 'EXPLODING_KITTEN' && c.id !== 'IMPLODING_KITTEN' && c.id !== 'TIMEBOMB_KITTEN',
        );
        if (idx !== -1) {
          handleResolveAction(room, pa.actorId, { discardIndex: idx });
        } else {
          ek.pendingAction = null;
          resumeTurnOrAdvance(room);
        }
        return;
      }
      case 'REORDER_TOP':
      case 'SHARE_TOP': {
        const order = pa.topCards.map((_, i) => i);
        handleResolveAction(room, pa.actorId, { order });
        return;
      }
      case 'BURY_INSERT': {
        const pos = Math.floor(Math.random() * (ek.drawPile.length + 1));
        handleResolveAction(room, pa.actorId, { position: pos });
        return;
      }
      case 'FAVOR_GIVE': {
        handleResolveAction(room, pa.targetId, { cardIndex: 0 });
        return;
      }
      case 'GARBAGE_COLLECTION_PICK':
      case 'FEED_THE_DEAD_PICK':
      case 'GRAVE_ROBBER_PICK': {
        const rem = pa.remainingPlayerIds.slice();
        for (const pid of rem) {
          handleResolveAction(room, pid, { cardIndex: 0 });
        }
        return;
      }
      case 'POTLUCK_PICK': {
        while (ek.pendingAction && ek.pendingAction.type === 'POTLUCK_PICK') {
          const curPid = ek.pendingAction.promptPlayerId;
          handleResolveAction(room, curPid, { cardIndex: 0 });
        }
        return;
      }
      case 'BARKING_RETURN': {
        const ps = ek.playerState[pa.actorId];
        const count = Math.min(pa.returnCount, ps ? ps.hand.length : 0);
        const cardIndices = Array.from({ length: count }, (_, i) => i);
        handleResolveAction(room, pa.actorId, { cardIndices });
        return;
      }
      case 'DIG_DEEPER_DECIDE': {
        handleResolveAction(room, pa.actorId, { keep: true });
        return;
      }
      case 'ARMAGEDDON_ASSIGN': {
        handleResolveAction(room, pa.actorId, { godcatSlot: 'A' });
        return;
      }
      case 'ARMAGEDDON_PICK': {
        handleResolveAction(room, pa.targetId, { slot: 'A' });
        return;
      }
      case 'GODCAT_CHOOSE': {
        handleResolveAction(room, pa.actorId, { effectId: 'SKIP' });
        return;
      }
      case 'SHUFFLE_INTERACTIVE': {
        handleResolveAction(room, pa.actorId, { action: 'DONE' });
        return;
      }
      default: {
        ek.pendingAction = null;
        resumeTurnOrAdvance(room);
      }
    }
  }

  function handleResolveAction(room, playerId, payload = {}) {
    if (!room.ek || room.phase !== EK_PHASES.EK_RESOLVE_ACTION || !room.ek.pendingAction) {
      return { ok: false, error: 'Hiện không có hành động cần xử lý.' };
    }
    const ek = room.ek;
    const pa = ek.pendingAction;

    switch (pa.type) {
      case 'COMBO_5_PICK': {
        if (playerId !== pa.actorId) return { ok: false, error: 'Không phải lượt bạn chọn.' };
        const idx = parseStrictInt(payload.discardIndex);
        if (!Number.isInteger(idx) || idx < 0 || idx >= ek.discardPile.length) {
          return { ok: false, error: 'Vị trí lá trong chồng bỏ không hợp lệ.' };
        }
        const chosen = ek.discardPile[idx];
        if (chosen.id === 'EXPLODING_KITTEN' || chosen.id === 'IMPLODING_KITTEN' || chosen.id === 'TIMEBOMB_KITTEN') {
          return { ok: false, error: 'Không thể lấy lá Bom từ chồng bỏ.' };
        }
        ek.discardPile.splice(idx, 1);
        ek.playerState[playerId].hand.push(chosen);
        ek.pendingAction = null;
        addLog(room, `🐾 ${getPlayer(room, playerId)?.name} lấy "${chosen.name}" từ chồng bỏ (Combo 5 lá)!`, 'success');
        resumeTurnOrAdvance(room);
        return { ok: true };
      }

      case 'REORDER_TOP':
      case 'SHARE_TOP': {
        if (playerId !== pa.actorId) return { ok: false, error: 'Không phải lượt bạn sắp xếp.' };
        const len = pa.topCards.length;
        const order = Array.isArray(payload.order) ? payload.order.map((x) => parseStrictInt(x)) : null;
        if (!order || order.length !== len) {
          return { ok: false, error: 'Thứ tự lá bài không hợp lệ.' };
        }
        const seen = new Set(order);
        if (seen.size !== len || order.some((x) => !Number.isInteger(x) || x < 0 || x >= len)) {
          return { ok: false, error: 'Thứ tự hoán vị không hợp lệ.' };
        }
        const reordered = order.map((i) => pa.topCards[i]);
        for (let i = 0; i < len; i += 1) {
          ek.drawPile[i] = reordered[i];
        }
        const isShare = pa.type === 'SHARE_TOP';
        const resumeMode = pa.resumeMode;
        ek.pendingAction = null;

        if (isShare) {
          const nextIdx = findNextAliveIndex(room, getPlayerIndex(room, playerId), ek.direction);
          const nextP = nextIdx !== -1 ? room.players[nextIdx] : null;
          if (nextP) {
            pushPrivateNotice(
              room,
              [playerId, nextP.id],
              '🤝 Chia Sẻ Tương Lai',
              reordered.map((c, i) => `#${i + 1}: ${c.name}`),
              reordered,
            );
          }
          addLog(room, `🤝 ${getPlayer(room, playerId)?.name} đã sắp xếp & chia sẻ 3 lá đầu với ${nextP?.name || '?'}.`, 'info');
        } else {
          addLog(room, `✨ ${getPlayer(room, playerId)?.name} đã sắp xếp lại ${len} lá trên cùng!`, 'info');
        }

        if (resumeMode === 'RESTORE_PHASE') {
          resumeTurnOrAdvance(room);
        } else {
          resumeTurnOrAdvance(room);
        }
        return { ok: true };
      }

      case 'BURY_INSERT': {
        if (playerId !== pa.actorId) return { ok: false, error: 'Không phải lượt bạn chôn bài.' };
        const rawPos = parseStrictInt(payload.position);
        if (!Number.isInteger(rawPos) || rawPos < 0 || rawPos > ek.drawPile.length) {
          return { ok: false, error: 'Vị trí chôn không hợp lệ.' };
        }
        ek.drawPile.splice(rawPos, 0, pa.card);
        ek.pendingAction = null;
        addLog(room, `🕳️ ${getPlayer(room, playerId)?.name} đã chôn lá trên cùng xuống vị trí #${rawPos + 1} và kết thúc 1 lượt.`, 'info');
        finishOneTurn(room, { drewCard: false });
        return { ok: true };
      }

      case 'FAVOR_GIVE': {
        if (playerId !== pa.targetId) return { ok: false, error: 'Không phải bạn đang bị Xin Xỏ.' };
        const ps = ek.playerState[playerId];
        let src = payload.fromStash ? 'stash' : 'hand';
        let idx = parseStrictInt(payload.cardIndex);
        if (ps.stash.length > 0 && src === 'hand') {
          // Luật Tower of Power: ai lấy bài bạn sẽ lấy từ stash trước, trừ khi tự chọn? Thực tế Favor cho bạn tự chọn bài từ tay (hoặc stash nếu hết hand)
          if (ps.hand.length === 0) src = 'stash';
        }
        const bucket = src === 'stash' ? ps.stash : ps.hand;
        if (!Number.isInteger(idx) || idx < 0 || idx >= bucket.length) {
          idx = 0;
        }
        const res = transferCard(room, pa.targetId, pa.actorId, { source: src, index: idx });
        ek.pendingAction = null;
        addLog(room, `🙏 ${getPlayer(room, playerId)?.name} đã đưa 1 lá cho ${getPlayer(room, pa.actorId)?.name}.`, 'info');
        if (res && res.triggeredBombFor) {
          triggerBombOnPlayer(room, res.triggeredBombFor, res.bombCard, 'EXPLODING', () => {
            resumeTurnOrAdvance(room);
          });
          return { ok: true };
        }
        resumeTurnOrAdvance(room);
        return { ok: true };
      }

      case 'GARBAGE_COLLECTION_PICK': {
        if (!pa.remainingPlayerIds.includes(playerId)) {
          return { ok: false, error: 'Bạn không cần chọn lá cho Thu Gom Rác.' };
        }
        const ps = ek.playerState[playerId];
        const idx = parseStrictInt(payload.cardIndex);
        if (!Number.isInteger(idx) || idx < 0 || idx >= ps.hand.length) {
          return { ok: false, error: 'Chỉ số lá bài không hợp lệ.' };
        }
        const [card] = ps.hand.splice(idx, 1);
        card.marked = false;
        ek.drawPile.push(card);
        pa.remainingPlayerIds = pa.remainingPlayerIds.filter((id) => id !== playerId);
        pa.promptPlayerIds = pa.remainingPlayerIds.slice();
        if (pa.remainingPlayerIds.length === 0) {
          ek.pendingAction = null;
          ek.drawPile = shuffle(ek.drawPile);
          pushFx(room, 'EK_SHUFFLE', { playerId: pa.actorId });
          addLog(room, '🗑️ Thu Gom Rác hoàn tất — toàn bộ bài đã gom và xáo lại vào chồng rút!', 'info');
          resumeTurnOrAdvance(room);
        }
        return { ok: true };
      }

      case 'POTLUCK_PICK': {
        if (playerId !== pa.promptPlayerId) {
          return { ok: false, error: 'Chưa tới lượt bạn bỏ bài vào Tiệc Chung.' };
        }
        const ps = ek.playerState[playerId];
        const idx = parseStrictInt(payload.cardIndex);
        if (!Number.isInteger(idx) || idx < 0 || idx >= ps.hand.length) {
          return { ok: false, error: 'Chỉ số lá bài không hợp lệ.' };
        }
        const [card] = ps.hand.splice(idx, 1);
        card.marked = false;
        pa.collectedCards.push(card);
        pa.currentStep += 1;
        if (pa.currentStep >= pa.orderIds.length) {
          // Người chọn cuối cùng sẽ nằm trên đỉnh (hoặc theo thứ tự đặt lên đỉnh)
          for (const c of pa.collectedCards) {
            ek.drawPile.unshift(c);
          }
          ek.pendingAction = null;
          addLog(room, `🍲 Tiệc Chung hoàn tất (${pa.collectedCards.length} lá đã được đặt lên đỉnh chồng rút)!`, 'info');
          resumeTurnOrAdvance(room);
        } else {
          pa.promptPlayerId = pa.orderIds[pa.currentStep];
          bumpStep(room);
          schedulePhaseTimer(room, timers.RESOLVE_ACTION, () => {
            autoResolveActionTimeout(room);
          });
        }
        return { ok: true };
      }

      case 'BARKING_RETURN': {
        if (playerId !== pa.actorId) return { ok: false, error: 'Không phải lượt bạn trả bài.' };
        const ps = ek.playerState[playerId];
        const need = Math.min(pa.returnCount, ps.hand.length);
        const rawIndices = Array.isArray(payload.cardIndices) ? payload.cardIndices.map((x) => parseStrictInt(x)) : null;
        if (!rawIndices || rawIndices.length !== need) {
          return { ok: false, error: `Vui lòng chọn đúng ${need} lá để trả lại.` };
        }
        const uniq = Array.from(new Set(rawIndices)).sort((a, b) => b - a);
        if (uniq.length !== need || uniq.some((i) => !Number.isInteger(i) || i < 0 || i >= ps.hand.length)) {
          return { ok: false, error: 'Danh sách lá trả lại không hợp lệ.' };
        }
        let triggered = null;
        for (const idx of uniq) {
          const res = transferCard(room, pa.actorId, pa.targetId, { source: 'hand', index: idx });
          if (res && res.triggeredBombFor && !triggered) triggered = res;
        }
        ek.pendingAction = null;
        addLog(room, `🐶 ${getPlayer(room, playerId)?.name} đã trả lại ${need} lá cho ${getPlayer(room, pa.targetId)?.name}.`, 'info');
        if (triggered) {
          triggerBombOnPlayer(room, triggered.triggeredBombFor, triggered.bombCard, 'EXPLODING', () => {
            resumeTurnOrAdvance(room);
          });
          return { ok: true };
        }
        resumeTurnOrAdvance(room);
        return { ok: true };
      }

      case 'FEED_THE_DEAD_PICK': {
        if (!pa.remainingPlayerIds.includes(playerId)) {
          return { ok: false, error: 'Bạn không phải người cần hiến bài.' };
        }
        const ps = ek.playerState[playerId];
        const idx = parseStrictInt(payload.cardIndex);
        if (!Number.isInteger(idx) || idx < 0 || idx >= ps.hand.length) {
          return { ok: false, error: 'Chỉ số lá bài không hợp lệ.' };
        }
        transferCard(room, playerId, pa.zombieTargetId, { source: 'hand', index: idx });
        pa.remainingPlayerIds = pa.remainingPlayerIds.filter((id) => id !== playerId);
        pa.promptPlayerIds = pa.remainingPlayerIds.slice();
        if (pa.remainingPlayerIds.length === 0) {
          ek.pendingAction = null;
          addLog(room, `🍖 Tất cả người sống đã hiến bài cho Xác Sống ${getPlayer(room, pa.zombieTargetId)?.name}!`, 'info');
          resumeTurnOrAdvance(room);
        }
        return { ok: true };
      }

      case 'GRAVE_ROBBER_PICK': {
        if (!pa.remainingPlayerIds.includes(playerId)) {
          return { ok: false, error: 'Bạn không phải Xác Sống cần bỏ bài.' };
        }
        const ps = ek.playerState[playerId];
        const idx = parseStrictInt(payload.cardIndex);
        if (!Number.isInteger(idx) || idx < 0 || idx >= ps.hand.length) {
          return { ok: false, error: 'Chỉ số lá bài không hợp lệ.' };
        }
        const [card] = ps.hand.splice(idx, 1);
        card.marked = false;
        ek.drawPile.push(card);
        pa.remainingPlayerIds = pa.remainingPlayerIds.filter((id) => id !== playerId);
        pa.promptPlayerIds = pa.remainingPlayerIds.slice();
        if (pa.remainingPlayerIds.length === 0) {
          ek.pendingAction = null;
          ek.drawPile = shuffle(ek.drawPile);
          pushFx(room, 'EK_SHUFFLE', { playerId: pa.actorId });
          addLog(room, '🪦 Đào Mộ hoàn tất — bài của các Xác Sống đã được xáo vào chồng rút!', 'info');
          resumeTurnOrAdvance(room);
        }
        return { ok: true };
      }

      case 'DIG_DEEPER_DECIDE': {
        if (playerId !== pa.actorId) return { ok: false, error: 'Không phải lượt bạn Đào Sâu Hơn.' };
        const keep = Boolean(payload.keep);
        ek.pendingAction = null;
        if (keep || ek.drawPile.length < 2) {
          addLog(room, `⛏️ ${getPlayer(room, playerId)?.name} quyết định GIỮ lá trên cùng!`, 'info');
          executeDrawFromPile(room, playerId, false);
        } else {
          const keptTop = ek.drawPile.shift();
          const second = ek.drawPile.shift();
          // Đặt lại lá 1 lên đỉnh rồi đặt lá 2 lên để executeDrawFromPile rút đúng lá 2
          ek.drawPile.unshift(keptTop);
          ek.drawPile.unshift(second);
          addLog(room, `⛏️ ${getPlayer(room, playerId)?.name} bỏ qua lá trên cùng và rút lá thứ 2!`, 'warn');
          executeDrawFromPile(room, playerId, false);
        }
        return { ok: true };
      }

      case 'ARMAGEDDON_ASSIGN': {
        if (playerId !== pa.actorId) return { ok: false, error: 'Không phải lượt bạn sắp đặt Armageddon.' };
        const godSlot = payload.godcatSlot === 'B' ? 'B' : 'A';
        const slots = {
          A: godSlot === 'A' ? 'GODCAT' : 'DEVILCAT',
          B: godSlot === 'B' ? 'GODCAT' : 'DEVILCAT',
        };
        ek.mat.godcatAvailable = false;
        ek.mat.devilcatAvailable = false;
        openActionResolution(room, {
          type: 'ARMAGEDDON_PICK',
          actorId: pa.actorId,
          targetId: pa.targetId,
          promptPlayerId: pa.targetId,
          slots,
        });
        addLog(
          room,
          `⚖️ ${getPlayer(room, pa.actorId)?.name} đã đặt xong 2 lá Thiện–Ác! Chờ ${getPlayer(room, pa.targetId)?.name} chọn ô A hoặc B...`,
          'warn',
        );
        return { ok: true };
      }

      case 'ARMAGEDDON_PICK': {
        if (playerId !== pa.targetId) return { ok: false, error: 'Không phải lượt bạn chọn ô.' };
        const chosenSlot = payload.slot === 'B' ? 'B' : 'A';
        const otherSlot = chosenSlot === 'A' ? 'B' : 'A';
        const targetGot = pa.slots[chosenSlot];
        const actorGot = pa.slots[otherSlot];
        const actorId = pa.actorId;
        const targetId = pa.targetId;
        ek.pendingAction = null;

        const makeMatCard = (cardId) => ({
          uid: `ek-${cardId.toLowerCase()}-${Date.now()}`,
          id: cardId,
          name: EK_CARDS[cardId].name,
          expansion: 'good_vs_evil',
        });

        pushFx(room, 'EK_ARMAGEDDON', { actorId, targetId, chosenSlot, targetGot, actorGot });

        if (targetGot === 'GODCAT') {
          ek.playerState[targetId].hand.push(makeMatCard('GODCAT'));
          addLog(
            room,
            `😇 ${getPlayer(room, targetId)?.name} chọn đúng Mèo Chúa! ${getPlayer(room, actorId)?.name} dính Mèo Quỷ!`,
            'warn',
          );
          triggerBombOnPlayer(room, actorId, makeMatCard('DEVILCAT'), 'DEVILCAT', () => {
            resumeTurnOrAdvance(room);
          });
        } else {
          ek.playerState[actorId].hand.push(makeMatCard('GODCAT'));
          addLog(
            room,
            `😈 ${getPlayer(room, targetId)?.name} chọn trúng Mèo Quỷ! ${getPlayer(room, actorId)?.name} nhận Mèo Chúa!`,
            'warn',
          );
          triggerBombOnPlayer(room, targetId, makeMatCard('DEVILCAT'), 'DEVILCAT', () => {
            resumeTurnOrAdvance(room);
          });
        }
        return { ok: true };
      }

      case 'GODCAT_CHOOSE': {
        if (playerId !== pa.actorId) return { ok: false, error: 'Không phải lượt bạn chọn sức mạnh Mèo Chúa.' };
        const allowedEffects = new Set([
          'ATTACK',
          'SKIP',
          'SUPER_SKIP',
          'REVERSE',
          'DRAW_FROM_BOTTOM',
          'SHUFFLE',
          'SEE_THE_FUTURE_5X',
          'ALTER_THE_FUTURE',
          'FAVOR',
          'BLIND_STEAL',
          'MARK',
          'CURSE_CAT_BUTT',
        ]);
        const effectId = String(payload.effectId || '');
        if (!allowedEffects.has(effectId)) {
          return { ok: false, error: 'Hiệu ứng Mèo Chúa không hợp lệ.' };
        }
        const def = EK_CARDS[effectId];
        let targetId = payload.targetId || null;
        if (def.targetRule !== 'NONE') {
          const candidates = room.players.filter((p) => {
            if (!p.alive || p.id === playerId) return false;
            if (def.targetRule === 'OTHER_WITH_CARDS') return getTotalHandCount(ek.playerState[p.id]) > 0;
            return true;
          });
          if (!targetId || !candidates.some((c) => c.id === targetId)) {
            if (candidates.length === 0) {
              ek.pendingAction = null;
              ek.mat.godcatAvailable = true;
              addLog(room, `😇 ${getPlayer(room, playerId)?.name} dùng Mèo Chúa hóa "${def.name}" nhưng không có mục tiêu hợp lệ.`, 'info');
              resumeTurnOrAdvance(room);
              return { ok: true };
            }
            return { ok: false, error: 'Vui lòng chọn mục tiêu hợp lệ.' };
          }
        }
        ek.pendingAction = null;
        if (ek.mat && ek.mat.enabled) {
          ek.mat.godcatAvailable = true;
        }
        addLog(room, `😇✨ ${getPlayer(room, playerId)?.name} dùng Mèo Chúa hóa thân thành "${def.name}"!`, 'success');
        executeSingleCardEffect(room, playerId, effectId, targetId, {});
        return { ok: true };
      }

      case 'SHUFFLE_INTERACTIVE': {
        if (playerId !== pa.actorId) return { ok: false, error: 'Không phải lượt bạn xốc bài.' };
        const act = payload.action === 'SHUFFLE_AGAIN' ? 'SHUFFLE_AGAIN' : 'DONE';
        if (act === 'SHUFFLE_AGAIN') {
          if ((pa.shuffleCount || 1) >= 20) {
            return { ok: false, error: 'Đã đạt giới hạn 20 lần xốc cho lá bài này.' };
          }
          ek.drawPile = shuffle(ek.drawPile);
          pa.shuffleCount = (pa.shuffleCount || 1) + 1;
          pushFx(room, 'EK_SHUFFLE', { playerId, shuffleCount: pa.shuffleCount });
          bumpStep(room);
          schedulePhaseTimer(room, Math.min(15000, timers.RESOLVE_ACTION), () => {
            autoResolveActionTimeout(room);
          });
          return { ok: true };
        }
        const total = pa.shuffleCount || 1;
        ek.pendingAction = null;
        addLog(room, `🔀 ${getPlayer(room, playerId)?.name} đã xốc chồng bài rút (×${total} lần)!`, 'info');
        resumeTurnOrAdvance(room);
        return { ok: true };
      }

      default:
        return { ok: false, error: 'Loại hành động không được hỗ trợ.' };
    }
  }

  /**
   * Mở cửa sổ Nope 7s cho một hành động hoặc combo.
   */
  function openNopeWindow(room, play) {
    const ek = room.ek;
    const eligiblePassIds = room.players
      .filter((p) => (p.alive || ek.playerState[p.id]?.isZombie) && p.id !== play.actorId)
      .map((p) => p.id);

    ek.pendingNope = {
      ...play,
      nopeCount: 0,
      lastNopeById: play.actorId,
      passedIds: [],
      eligiblePassIds,
    };
    room.phase = EK_PHASES.EK_NOPE_WINDOW;
    bumpStep(room);

    // Nếu không có ai đủ điều kiện pass (VD bàn 1 người?) thực thi luôn
    if (eligiblePassIds.length === 0) {
      finishNopeWindow(room);
      return;
    }

    schedulePhaseTimer(room, timers.NOPE_WINDOW, () => {
      finishNopeWindow(room);
    });
  }

  function finishNopeWindow(room) {
    const ek = room.ek;
    const pn = ek && ek.pendingNope;
    if (!pn) return;
    ek.pendingNope = null;
    bumpStep(room);

    if (pn.nopeCount % 2 === 1) {
      addLog(room, `🚫 Hành động "${pn.label}" của ${getPlayer(room, pn.actorId)?.name} đã bị NOPE vô hiệu hóa!`, 'danger');
      resumeTurnOrAdvance(room);
      return;
    }

    executeConfirmedPlay(room, pn);
  }

  function handlePlayNope(room, playerId, payload = {}) {
    if (!room.ek || room.phase !== EK_PHASES.EK_NOPE_WINDOW || !room.ek.pendingNope) {
      return { ok: false, error: 'Hiện không ở pha chặn bằng NOPE.' };
    }
    const ek = room.ek;
    const pn = ek.pendingNope;
    const p = getPlayer(room, playerId);
    const ps = ek.playerState[playerId];
    if (!p || !ps || (!p.alive && !ps.isZombie)) {
      return { ok: false, error: 'Bạn không thể đánh NOPE.' };
    }
    if (pn.lastNopeById === playerId) {
      return { ok: false, error: 'Bạn vừa đánh lá trên cùng của chuỗi NOPE rồi!' };
    }

    // Tìm NOPE hoặc GODCAT trong hand hoặc stash
    let source = 'hand';
    let idx = -1;
    if (payload.cardId === 'GODCAT') {
      idx = ps.hand.findIndex((c) => c.id === 'GODCAT');
      if (idx === -1) {
        idx = ps.stash.findIndex((c) => c.id === 'GODCAT');
        if (idx !== -1) source = 'stash';
      }
    } else {
      idx = ps.hand.findIndex((c) => c.id === 'NOPE');
      if (idx === -1) {
        idx = ps.stash.findIndex((c) => c.id === 'NOPE');
        if (idx !== -1) source = 'stash';
      }
      if (idx === -1) {
        idx = ps.hand.findIndex((c) => c.id === 'GODCAT');
        if (idx !== -1) source = 'hand';
        else {
          idx = ps.stash.findIndex((c) => c.id === 'GODCAT');
          if (idx !== -1) source = 'stash';
        }
      }
    }

    if (idx === -1) {
      return { ok: false, error: 'Bạn không có lá NOPE! hoặc Mèo Chúa.' };
    }

    const bucket = source === 'stash' ? ps.stash : ps.hand;
    const [card] = bucket.splice(idx, 1);
    card.marked = false;
    if (card.id === 'GODCAT' && ek.mat && ek.mat.enabled) {
      ek.mat.godcatAvailable = true;
    } else {
      ek.discardPile.push(card);
    }

    pn.nopeCount += 1;
    pn.lastNopeById = playerId;
    pn.passedIds = [];
    pn.eligiblePassIds = room.players
      .filter((pl) => (pl.alive || ek.playerState[pl.id]?.isZombie) && pl.id !== playerId)
      .map((pl) => pl.id);

    const isCanceled = pn.nopeCount % 2 === 1;
    pushFx(room, 'EK_NOPE', { playerId, nopeCount: pn.nopeCount, canceled: isCanceled, cardId: card.id });
    addLog(
      room,
      `🚫 ${p.name} đánh ${card.name}! (Chuỗi ×${pn.nopeCount} → ${isCanceled ? 'ĐANG BỊ HỦY' : 'ĐANG ĐƯỢC GIỮ'})`,
      isCanceled ? 'danger' : 'success',
    );

    // Nếu dùng GODCAT để Nope, không thể bị Nope chồng lên tiếp -> chốt ngay!
    if (card.id === 'GODCAT') {
      finishNopeWindow(room);
      return { ok: true };
    }

    bumpStep(room);
    schedulePhaseTimer(room, timers.NOPE_CHAIN_RESET, () => {
      finishNopeWindow(room);
    });
    return { ok: true };
  }

  function handlePassNope(room, playerId) {
    if (!room.ek || room.phase !== EK_PHASES.EK_NOPE_WINDOW || !room.ek.pendingNope) {
      return { ok: false, error: 'Hiện không ở pha chờ NOPE.' };
    }
    const ek = room.ek;
    const pn = ek.pendingNope;
    if (!pn.eligiblePassIds.includes(playerId)) {
      return { ok: false, error: 'Bạn không cần bỏ qua ở pha này.' };
    }
    if (!pn.passedIds.includes(playerId)) {
      pn.passedIds.push(playerId);
    }
    if (pn.passedIds.length >= pn.eligiblePassIds.length) {
      finishNopeWindow(room);
    }
    return { ok: true };
  }

  /**
   * Đánh lá NOW ngoài lượt (ALTER_THE_FUTURE_NOW, CLAIRVOYANCE, ANTI_SHUFFLE).
   */
  function handlePlayNow(room, playerId, payload = {}) {
    if (!room.ek || room.phase === 'LOBBY' || room.phase === EK_PHASES.GAME_OVER) {
      return { ok: false, error: 'Không thể đánh lá NOW lúc này.' };
    }
    const ek = room.ek;
    const p = getPlayer(room, playerId);
    const ps = ek.playerState[playerId];
    if (!p || !ps || (!p.alive && !ps.isZombie)) {
      return { ok: false, error: 'Bạn không thể đánh lá NOW.' };
    }

    const cardId = String(payload.cardId || '');
    if (cardId === 'NOPE') {
      return handlePlayNope(room, playerId, payload);
    }
    if (cardId !== 'ALTER_THE_FUTURE_NOW' && cardId !== 'CLAIRVOYANCE' && cardId !== 'ANTI_SHUFFLE') {
      return { ok: false, error: 'Lá bài này không thể đánh ngoài lượt.' };
    }
    if (ps.annoyed && p.alive) {
      return { ok: false, error: 'Bạn đang bị Khóa Bài (Annoy)!' };
    }

    // Tìm lá trong hand hoặc stash
    let source = 'hand';
    let idx = ps.hand.findIndex((c) => c.id === cardId);
    if (idx === -1) {
      idx = ps.stash.findIndex((c) => c.id === cardId);
      if (idx !== -1) source = 'stash';
    }
    if (idx === -1) {
      return { ok: false, error: `Bạn không có lá ${EK_CARDS[cardId].name}.` };
    }

    if (cardId === 'ANTI_SHUFFLE') {
      if (
        room.phase !== EK_PHASES.EK_NOPE_WINDOW ||
        !ek.pendingNope ||
        !['SHUFFLE', 'CATOMIC_BOMB', 'GARBAGE_COLLECTION'].includes(ek.pendingNope.cardId)
      ) {
        return { ok: false, error: 'Chỉ đánh Cấm Xáo Bài ngay khi có người vừa đánh Xáo Bài / Bom Nguyên Tử / Thu Gom Rác!' };
      }
      const bucket = source === 'stash' ? ps.stash : ps.hand;
      const [card] = bucket.splice(idx, 1);
      card.marked = false;
      ek.discardPile.push(card);
      ek.pendingNope = null;
      bumpStep(room);
      pushFx(room, 'EK_NOPE', { playerId, cardId: 'ANTI_SHUFFLE', canceled: true });
      addLog(room, `🔒 ${p.name} đánh Cấm Xáo Bài! Hủy lệnh xáo bài & tự rút 1 lá an toàn từ đáy!`, 'warn');
      // Rút 1 lá từ đáy cho người đánh Anti-Shuffle (nếu không phải bom thì thêm vào tay; nếu bom thì vẫn kiểm tra bình thường)
      if (ek.drawPile.length > 0 && p.alive) {
        const bottom = ek.drawPile[ek.drawPile.length - 1];
        if (bottom.id !== 'EXPLODING_KITTEN' && bottom.id !== 'IMPLODING_KITTEN' && bottom.id !== 'TIMEBOMB_KITTEN') {
          ek.drawPile.pop();
          ps.hand.push(bottom);
        }
      }
      resumeTurnOrAdvance(room);
      return { ok: true };
    }

    if (room.phase !== EK_PHASES.EK_PLAY_TURN && room.phase !== EK_PHASES.EK_NOPE_WINDOW) {
      return { ok: false, error: 'Không thể chen ngang lúc đang giải quyết gỡ bom hoặc chọn bài.' };
    }

    const bucket = source === 'stash' ? ps.stash : ps.hand;
    const [card] = bucket.splice(idx, 1);
    card.marked = false;
    ek.discardPile.push(card);
    pushFx(room, 'EK_PLAY', { fromId: playerId, cards: [{ id: card.id, name: card.name }], outOfTurn: true });

    if (cardId === 'CLAIRVOYANCE') {
      executeSingleCardEffect(room, playerId, 'CLAIRVOYANCE', null, { outOfTurn: true });
      return { ok: true };
    }

    // ALTER_THE_FUTURE_NOW
    executeSingleCardEffect(room, playerId, 'ALTER_THE_FUTURE_NOW', null, { outOfTurn: true });
    return { ok: true };
  }

  function handlePlayCard(room, playerId, payload = {}) {
    if (!room.ek || room.phase !== EK_PHASES.EK_PLAY_TURN) {
      return { ok: false, error: 'Hiện chưa tới pha đánh bài.' };
    }
    const ek = room.ek;
    const active = getCurrentPlayer(room);
    if (!active || active.id !== playerId) {
      return { ok: false, error: 'Chưa tới lượt của bạn.' };
    }
    const ps = ek.playerState[playerId];
    if (!ps) return { ok: false, error: 'Không tìm thấy trạng thái người chơi.' };

    const useStash = Boolean(payload.useStash);
    const bucket = useStash ? ps.stash : ps.hand;

    // Nếu bị mù bài (`CURSE_CAT_BUTT`), ép đánh 1 lá ngẫu nhiên hoặc chỉ định index mù
    if (ps.blind && !useStash) {
      const rawIdx = Array.isArray(payload.cardIndices) ? parseStrictInt(payload.cardIndices[0]) : parseStrictInt(payload.cardIndex);
      const idx = Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < ps.hand.length ? rawIdx : 0;
      const [blindCard] = ps.hand.splice(idx, 1);
      blindCard.marked = false;

      if (blindCard.id === 'EXPLODING_KITTEN') {
        addLog(room, `🍑💥 ${active.name} đang bị Mù Bài và lỡ đánh trúng Mèo Nổ trên tay!`, 'danger');
        triggerBombOnPlayer(room, playerId, blindCard, 'EXPLODING', () => {
          resumeTurnOrAdvance(room);
        });
        return { ok: true };
      }

      ek.discardPile.push(blindCard);
      const def = EK_CARDS[blindCard.id];
      pushFx(room, 'EK_PLAY', { fromId: playerId, cards: [{ id: blindCard.id, name: blindCard.name }], blind: true });

      if (!def || def.category === 'CAT' || def.category === 'DEFUSE' || def.category === 'NOPE' || def.category === 'PASSIVE') {
        addLog(room, `🍑 ${active.name} đánh mù trúng "${blindCard.name}" — lá bài bị bỏ phí!`, 'info');
        if (blindCard.id === 'STREAKING_KITTEN') {
          const boomIdx = ps.hand.findIndex((c) => c.id === 'EXPLODING_KITTEN');
          if (boomIdx !== -1) {
            const [boomCard] = ps.hand.splice(boomIdx, 1);
            triggerBombOnPlayer(room, playerId, boomCard, 'EXPLODING', () => {
              resumeTurnOrAdvance(room);
            });
            return { ok: true };
          }
        }
        resumeTurnOrAdvance(room);
        return { ok: true };
      }

      let randomTarget = null;
      if (def.targetRule !== 'NONE') {
        const cands = room.players.filter((p) => p.alive && p.id !== playerId);
        if (cands.length > 0) randomTarget = cands[Math.floor(Math.random() * cands.length)].id;
      }
      addLog(room, `🍑 ${active.name} đánh mù trúng "${blindCard.name}"!`, 'warn');
      executeSingleCardEffect(room, playerId, blindCard.id, randomTarget, {});
      return { ok: true };
    }

    const rawIndices = Array.isArray(payload.cardIndices)
      ? payload.cardIndices
      : payload.cardIndex !== undefined
        ? [payload.cardIndex]
        : [];
    const check = validateComboPlay(bucket, rawIndices);
    if (!check.ok) return check;

    if (check.mode === 'SINGLE') {
      const card = check.cards[0];
      const def = EK_CARDS[card.id];
      if (!def) return { ok: false, error: 'Lá bài không hợp lệ.' };

      if (card.id === 'EXPLODING_KITTEN' || card.id === 'IMPLODING_KITTEN' || card.id === 'TIMEBOMB_KITTEN') {
        return { ok: false, error: 'Không thể tự đánh lá Bom này.' };
      }
      if (card.id === 'STREAKING_KITTEN' || card.id === 'DEFUSE' || card.id === 'ZOMBIE_KITTEN' || card.id === 'NOPE' || card.id === 'ANTI_SHUFFLE') {
        return { ok: false, error: `Lá ${def.name} là lá phản ứng/bị động, không đánh đơn trong lượt.` };
      }
      if (def.category === 'CAT') {
        return { ok: false, error: 'Lá Mèo Thường cần ghép Combo 2, 3 hoặc 5 lá.' };
      }
      if (ps.annoyed && def.category === 'ACTION') {
        return { ok: false, error: 'Bạn đang bị Khóa Bài (Annoy) nên lượt này không được đánh lá Chức năng!' };
      }

      // Kiểm tra targetRule
      let targetId = payload.targetId || null;
      if (def.targetRule !== 'NONE') {
        const legal = getLegalTargetsForRule(room, playerId, def.targetRule);
        if (legal.length === 0) {
          // Ngoại lệ: FEED_THE_DEAD hoặc DETONATOR nếu chưa có target thì vẫn cho bỏ bài không hiệu lực hoặc báo lỗi?
          if (card.id !== 'FEED_THE_DEAD') {
            return { ok: false, error: 'Hiện không có mục tiêu hợp lệ để dùng lá này.' };
          }
          targetId = null;
        } else if (!targetId || !legal.includes(targetId)) {
          return { ok: false, error: 'Vui lòng chọn mục tiêu hợp lệ.' };
        }
      }

      // Rút bài khỏi hand/stash
      const [played] = bucket.splice(check.indices[0], 1);
      played.marked = false;
      if (played.id === 'GODCAT' && ek.mat && ek.mat.enabled) {
        // GODCAT sẽ trả về mat sau khi chọn hiệu ứng
      } else {
        ek.discardPile.push(played);
      }

      pushFx(room, 'EK_PLAY', {
        fromId: playerId,
        targetId,
        cards: [{ id: played.id, name: played.name }],
      });

      if (def.canBeNoped) {
        addLog(room, `🃏 ${active.name} đánh ${def.name}${targetId ? ` nhắm vào ${getPlayer(room, targetId)?.name}` : ''}... (Chờ NOPE)`, 'info');
        openNopeWindow(room, {
          actorId: playerId,
          mode: 'SINGLE',
          cardId: played.id,
          targetId,
          label: def.name,
        });
      } else {
        executeSingleCardEffect(room, playerId, played.id, targetId, {});
      }
      return { ok: true };
    }

    // COMBO 2, 3, 5
    if (ps.annoyed) {
      return { ok: false, error: 'Bạn đang bị Khóa Bài (Annoy) trong lượt này!' };
    }
    let targetId = payload.targetId || null;
    let guessCardId = payload.guessCardId || null;

    if (check.mode === 'COMBO_2' || check.mode === 'COMBO_3') {
      const legal = getLegalTargetsForRule(room, playerId, 'OTHER_WITH_CARDS');
      if (legal.length === 0) {
        return { ok: false, error: 'Không có đối thủ nào còn bài để cướp.' };
      }
      if (!targetId || !legal.includes(targetId)) {
        return { ok: false, error: 'Vui lòng chọn đối thủ còn bài để cướp.' };
      }
    }
    if (check.mode === 'COMBO_3') {
      if (!guessCardId || !EK_CARDS[guessCardId]) {
        return { ok: false, error: 'Vui lòng chọn tên lá bài muốn đòi.' };
      }
    }
    if (check.mode === 'COMBO_5') {
      const selectableDiscards = ek.discardPile.filter(
        (c) => c.id !== 'EXPLODING_KITTEN' && c.id !== 'IMPLODING_KITTEN' && c.id !== 'TIMEBOMB_KITTEN',
      );
      if (selectableDiscards.length === 0) {
        return { ok: false, error: 'Chồng bài bỏ chưa có lá hợp lệ để nhặt.' };
      }
    }

    const sortedDesc = check.indices.slice().sort((a, b) => b - a);
    const playedCards = [];
    for (const i of sortedDesc) {
      const [c] = bucket.splice(i, 1);
      c.marked = false;
      ek.discardPile.push(c);
      playedCards.push(c);
    }

    pushFx(room, 'EK_PLAY', {
      fromId: playerId,
      targetId,
      comboMode: check.mode,
      cards: playedCards.map((c) => ({ id: c.id, name: c.name })),
    });

    const label =
      check.mode === 'COMBO_2'
        ? 'Combo 2 lá (Cướp ngẫu nhiên)'
        : check.mode === 'COMBO_3'
          ? `Combo 3 lá (Đòi ${EK_CARDS[guessCardId]?.name})`
          : 'Combo 5 lá (Nhặt chồng bỏ)';

    addLog(room, `🐾 ${active.name} đánh ${label}... (Chờ NOPE)`, 'info');
    openNopeWindow(room, {
      actorId: playerId,
      mode: check.mode,
      targetId,
      guessCardId,
      label,
    });
    return { ok: true };
  }

  function getLegalTargetsForRule(room, actorId, targetRule) {
    const ek = room.ek;
    return room.players
      .filter((p) => {
        if (p.id === actorId) return false;
        const ps = ek.playerState[p.id];
        if (targetRule === 'OTHER_ALIVE') return p.alive;
        if (targetRule === 'OTHER_WITH_CARDS') return p.alive && getTotalHandCount(ps) > 0;
        if (targetRule === 'OTHER_ZOMBIE') return !p.alive && Boolean(ps && ps.isZombie);
        if (targetRule === 'OTHER_WITH_TIMEBOMB') return p.alive && Boolean(ps && ps.timebombs.length > 0);
        return false;
      })
      .map((p) => p.id);
  }

  function handleDrawCard(room, playerId) {
    if (!room.ek || room.phase !== EK_PHASES.EK_PLAY_TURN) {
      return { ok: false, error: 'Hiện chưa tới pha rút bài.' };
    }
    const active = getCurrentPlayer(room);
    if (!active || active.id !== playerId) {
      return { ok: false, error: 'Chưa tới lượt của bạn.' };
    }
    executeDrawFromPile(room, playerId, false);
    return { ok: true };
  }

  function handleDefuse(room, playerId, payload = {}) {
    if (!room.ek || room.phase !== EK_PHASES.EK_RESOLVE_DEFUSE) {
      return { ok: false, error: 'Hiện không ở pha Gỡ Bom.' };
    }
    return resolveDefuseChoice(room, playerId, payload);
  }

  function handleImplodingInsert(room, playerId, payload = {}) {
    if (!room.ek || room.phase !== EK_PHASES.EK_RESOLVE_IMPLODING_INSERT) {
      return { ok: false, error: 'Hiện không ở pha đặt lại Mèo Nổ Sập.' };
    }
    return resolveImplodingInsertChoice(room, playerId, payload);
  }

  function handleChat(room, playerId, rawText) {
    if (!room.ek || room.phase === 'LOBBY') {
      return { ok: false, error: 'Chỉ chat trong ván đấu.' };
    }
    const p = getPlayer(room, playerId);
    if (!p) return { ok: false, error: 'Không tìm thấy người chơi.' };
    const text = String(rawText || '').trim().slice(0, 300);
    if (!text) return { ok: false, error: 'Tin nhắn trống.' };

    const ps = room.ek.playerState[playerId];
    const prefix = !p.alive ? (ps?.isZombie ? '🧟 ' : '💀 ') : '';
    pushChatMessage(room, {
      senderId: playerId,
      senderName: `${prefix}${p.name}`,
      text,
    });
    return { ok: true };
  }

  function handleReaction(room, playerId, targetId, reaction) {
    if (!room.ek || room.phase === 'LOBBY') {
      return { ok: false, error: 'Chỉ thả biểu cảm trong ván đấu.' };
    }
    if (!EK_REACTIONS[reaction]) {
      return { ok: false, error: 'Biểu cảm không hợp lệ.' };
    }
    const sender = getPlayer(room, playerId);
    const target = getPlayer(room, targetId);
    if (!sender || !target) return { ok: false, error: 'Không tìm thấy người chơi.' };
    if (sender.id === target.id) return { ok: false, error: 'Không thể tự thả biểu cảm lên chính mình.' };

    const now = Date.now();
    const lastAt = room.ek.reactionCooldowns[playerId] || 0;
    if (now - lastAt < EK_REACTION_COOLDOWN_MS) {
      return { ok: false, error: 'Vui lòng chờ 2 giây trước khi thả biểu cảm tiếp.' };
    }
    room.ek.reactionCooldowns[playerId] = now;
    room.ek.reactions[targetId] = {
      fromId: playerId,
      fromName: sender.name,
      reaction,
      ts: now,
    };
    return { ok: true };
  }

  function startFirstPlayerPhase(room) {
    const ek = room.ek;
    ek.firstPlayerChallenge = createChallengeState(room.players);
    room.phase = EK_PHASES.EK_FIRST_PLAYER_PICK;
    bumpStep(room);
    addLog(room, `🎲 Đấu trí chọn người đi đầu: ${ek.firstPlayerChallenge.question.title}`, 'info');
    schedulePhaseTimer(room, timers.FIRST_PLAYER_PICK, () => {
      finalizeFirstPlayerPick(room);
    });
  }

  function finalizeFirstPlayerPick(room) {
    const ek = room.ek;
    if (!ek || !ek.firstPlayerChallenge) return;
    const res = resolveChallenge(ek.firstPlayerChallenge, room.players);
    ek.firstPlayerChallenge.result = res;
    room.phase = EK_PHASES.EK_FIRST_PLAYER_RESULT;
    bumpStep(room);

    const winnerIdx = getPlayerIndex(room, res.winnerId);
    ek.currentTurnIndex = winnerIdx !== -1 ? winnerIdx : 0;
    ek.turnsRemaining = 1;
    ek.currentTurnFromAttack = false;
    const winner = room.players[ek.currentTurnIndex];
    addLog(room, `🏆 ${winner?.name || '?'} thắng đấu trí và đi lượt đầu tiên!`, 'success');

    schedulePhaseTimer(room, timers.FIRST_PLAYER_RESULT, () => {
      ek.firstPlayerChallenge = null;
      startPlayTurnPhase(room);
    });
  }

  function handleFirstPlayerPick(room, playerId, number) {
    if (!room.ek || room.phase !== EK_PHASES.EK_FIRST_PLAYER_PICK || !room.ek.firstPlayerChallenge) {
      return { ok: false, error: 'Hiện không ở pha chọn số đi đầu.' };
    }
    const validIds = room.players.map((p) => p.id);
    const res = submitPick(room.ek.firstPlayerChallenge, playerId, number, validIds);
    if (!res.ok) return res;
    if (res.allPicked) {
      finalizeFirstPlayerPick(room);
    }
    return { ok: true };
  }

  function handleSkipFirstPlayerResult(room, playerId) {
    if (!room.ek || room.phase !== EK_PHASES.EK_FIRST_PLAYER_RESULT) {
      return { ok: false, error: 'Hiện không ở màn kết quả đi đầu.' };
    }
    if (room.hostId !== playerId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có quyền bỏ qua chờ kết quả.' };
    }
    room.ek.firstPlayerChallenge = null;
    startPlayTurnPhase(room);
    return { ok: true };
  }

  function startGame(room, requesterId) {
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Ván đấu đang diễn ra.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có quyền bắt đầu.' };
    }
    if (room.players.length < EK_LIMITS.MIN || room.players.length > EK_LIMITS.MAX) {
      return { ok: false, error: `Mèo Nổ hỗ trợ từ ${EK_LIMITS.MIN} đến ${EK_LIMITS.MAX} người chơi.` };
    }

    syncConfigForPlayerCount(room);
    const cfg = room.ekConfig || createDefaultEKConfig();
    const evaluation = evaluateExpansionSetup(room.players.length, cfg.expansions);
    if (!evaluation.canStart) {
      return { ok: false, error: evaluation.warningText || 'Bộ bài chưa đủ lá để chia cho sĩ số phòng hiện tại.' };
    }

    const setup = buildGameSetup(room.players.length, cfg.expansions);
    const playerState = {};
    room.players.forEach((p, idx) => {
      p.alive = true;
      playerState[p.id] = {
        hand: setup.hands[idx] || [],
        stash: [],
        blind: false,
        annoyed: false,
        isZombie: false,
        illTakeThatBy: [],
        timebombs: [],
      };
    });

    initFxState(room, '_ekFxSeq', '_ekFxEvents');
    room.ek = {
      expansions: setup.expansions,
      turnTimeoutSec: cfg.turnTimeoutSec,
      drawPile: setup.drawPile,
      discardPile: [],
      mat: setup.mat,
      playerState,
      direction: 1,
      currentTurnIndex: 0,
      turnsRemaining: 1,
      currentTurnFromAttack: false,
      turnNumber: 1,
      barkingPending: null,
      lastBombInsert: null,
      publicPeek: null,
      pendingNope: null,
      pendingAction: null,
      pendingDefuse: null,
      pendingImploding: null,
      firstPlayerChallenge: null,
      winnerId: null,
      matchEndReason: null,
      logs: [],
      chat: [],
      privateNotices: [],
      reactions: {},
      reactionCooldowns: {},
      timerEndsAt: null,
      _timerHandle: null,
      _stepSeq: 0,
    };

    const expNames = setup.expansions.length > 0
      ? setup.expansions.map((id) => EK_EXPANSIONS.find((e) => e.id === id)?.shortName || id).join(', ')
      : 'Chỉ Bộ Gốc';
    addLog(room, `🐱 Bắt đầu ván Mèo Nổ (${room.players.length} người • ${expNames})!`, 'success');
    pushChatMessage(room, {
      system: true,
      text: `🐱 Mèo Nổ khởi tranh (${room.players.length} người • Chồng rút ${setup.drawPile.length} lá).`,
    });
    pushFx(room, 'EK_DEAL', { playerIds: room.players.map((p) => p.id) });

    startFirstPlayerPhase(room);
    return { ok: true };
  }

  function restartToLobby(room, requesterId) {
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có quyền đưa cả phòng về sảnh chờ.' };
    }
    if (room.phase !== EK_PHASES.GAME_OVER) {
      return { ok: false, error: 'Chỉ quay lại sảnh chờ khi ván đã kết thúc.' };
    }
    clearTimer(room);
    clearFxEvents(room, '_ekFxEvents');
    room.ek = null;
    room.phase = 'LOBBY';
    room.players.forEach((p) => {
      p.alive = true;
    });
    syncConfigForPlayerCount(room);
    return { ok: true };
  }

  function sanitizePendingActionForPlayer(ek, pa, viewerId) {
    if (!pa) return null;
    const base = {
      type: pa.type,
      actorId: pa.actorId,
      targetId: pa.targetId || null,
      promptPlayerId: pa.promptPlayerId || null,
      promptPlayerIds: Array.isArray(pa.promptPlayerIds) ? pa.promptPlayerIds.slice() : null,
      isMyPrompt:
        pa.promptPlayerId === viewerId ||
        (Array.isArray(pa.remainingPlayerIds) && pa.remainingPlayerIds.includes(viewerId)),
    };

    if (pa.type === 'REORDER_TOP' || pa.type === 'SHARE_TOP') {
      base.topCount = pa.topCards.length;
      if (viewerId === pa.actorId) {
        base.topCards = pa.topCards.map((c) => ({ uid: c.uid, id: c.id, name: c.name, faceUp: Boolean(c.faceUp) }));
      }
    } else if (pa.type === 'BURY_INSERT') {
      base.maxPosition = ek.drawPile.length;
      if (viewerId === pa.actorId) {
        base.card = { uid: pa.card.uid, id: pa.card.id, name: pa.card.name, faceUp: Boolean(pa.card.faceUp) };
      }
    } else if (pa.type === 'DIG_DEEPER_DECIDE') {
      if (viewerId === pa.actorId) {
        base.topCard = { uid: pa.topCard.uid, id: pa.topCard.id, name: pa.topCard.name, faceUp: Boolean(pa.topCard.faceUp) };
      }
    } else if (pa.type === 'BARKING_RETURN') {
      base.returnCount = pa.returnCount;
    } else if (pa.type === 'FEED_THE_DEAD_PICK') {
      base.zombieTargetId = pa.zombieTargetId;
    } else if (pa.type === 'POTLUCK_PICK') {
      base.collectedCount = pa.collectedCards.length;
      base.totalCount = pa.orderIds.length;
    } else if (pa.type === 'ARMAGEDDON_PICK') {
      // Tuyệt đối không lộ nội dung ô A/B cho bất kỳ ai khi Target đang chọn!
      base.slotsHidden = ['A', 'B'];
    } else if (pa.type === 'SHUFFLE_INTERACTIVE') {
      base.shuffleCount = pa.shuffleCount || 1;
    }
    return base;
  }

  function sanitizeStateForPlayer(room, viewerPlayerId) {
    const ek = room.ek;
    if (!ek) {
      return {
        gameType: 'exploding-kittens',
        code: room.code,
        hostId: room.hostId,
        myPlayerId: viewerPlayerId,
        phase: room.phase,
        players: [],
        serverNow: Date.now(),
      };
    }

    const activePlayer = getCurrentPlayer(room);
    const viewerPs = ek.playerState[viewerPlayerId] || {
      hand: [],
      stash: [],
      blind: false,
      annoyed: false,
      isZombie: false,
      illTakeThatBy: [],
      timebombs: [],
    };
    const viewerP = getPlayer(room, viewerPlayerId);

    // Ẩn tay bài nếu bị Lời Nguyền Mù Bài (CURSE_CAT_BUTT)
    const sanitizedHand = viewerPs.blind
      ? viewerPs.hand.map((c) => ({
          uid: c.uid,
          id: 'HIDDEN_BLIND',
          name: 'Bị nguyền mù',
          blind: true,
        }))
      : viewerPs.hand.map((c) => ({
          uid: c.uid,
          id: c.id,
          name: c.name,
          marked: Boolean(c.marked),
        }));

    const sanitizedStash = viewerPs.stash.map((c) => ({
      uid: c.uid,
      id: c.id,
      name: c.name,
    }));

    const topCard = ek.drawPile[0] || null;
    const topCardFaceUp = Boolean(topCard && topCard.id === 'IMPLODING_KITTEN' && topCard.faceUp);

    // Tính tỉ lệ bốc trúng bom công khai mà không làm lộ người giữ STREAKING_KITTEN + EXPLODING_KITTEN
    const explodingInDeck = ek.drawPile.filter((c) => c.id === 'EXPLODING_KITTEN').length;
    const explodingHeld = room.players.reduce(
      (sum, p) => sum + (ek.playerState[p.id]?.hand || []).filter((c) => c.id === 'EXPLODING_KITTEN').length,
      0,
    );
    const explodingCount = explodingInDeck + explodingHeld;
    const implodingCount = ek.drawPile.filter((c) => c.id === 'IMPLODING_KITTEN').length;
    const timebombCount = ek.drawPile.filter((c) => c.id === 'TIMEBOMB_KITTEN').length;
    const bombCount = explodingCount + implodingCount + timebombCount;
    const drawPileCount = ek.drawPile.length;
    let bombPercent = 0;
    if (topCardFaceUp) {
      bombPercent = 100;
    } else if (drawPileCount > 0) {
      const effectiveBombs = Math.min(drawPileCount, bombCount);
      bombPercent = Math.round((effectiveBombs / drawPileCount) * 1000) / 10;
    }
    const bombOdds = {
      percent: bombPercent,
      bombCount,
      explodingCount,
      implodingCount,
      timebombCount,
      drawPileCount,
      guaranteedFaceUp: topCardFaceUp,
      hasStreakingInGame: hasExpansion(room, 'streaking'),
    };

    const activeDefs = getActiveCardDefinitions(ek.expansions);
    const discardCounts = {};
    for (const c of ek.discardPile) {
      discardCounts[c.id] = (discardCounts[c.id] || 0) + 1;
    }

    // Chỉ Zombie còn sống hoặc người đang giữ Nope/Anti-Shuffle mới cần biết khả năng đánh nhanh
    const hasNope = viewerPs.hand.some((c) => c.id === 'NOPE' || c.id === 'GODCAT') ||
      viewerPs.stash.some((c) => c.id === 'NOPE' || c.id === 'GODCAT');
    const hasAntiShuffle = viewerPs.hand.some((c) => c.id === 'ANTI_SHUFFLE') ||
      viewerPs.stash.some((c) => c.id === 'ANTI_SHUFFLE');
    const nowCardsInHand = [];
    for (const c of [...viewerPs.hand, ...viewerPs.stash]) {
      if (c.id === 'ALTER_THE_FUTURE_NOW' || c.id === 'CLAIRVOYANCE') {
        if (!nowCardsInHand.includes(c.id)) nowCardsInHand.push(c.id);
      }
    }

    return {
      gameType: 'exploding-kittens',
      code: room.code,
      hostId: room.hostId,
      myPlayerId: viewerPlayerId,
      phase: room.phase,
      expansions: ek.expansions.slice(),
      turnTimeoutSec: ek.turnTimeoutSec,
      direction: ek.direction,
      turnsRemaining: ek.turnsRemaining,
      turnNumber: ek.turnNumber,
      activePlayerId: activePlayer ? activePlayer.id : null,
      drawPileCount: ek.drawPile.length,
      topCardFaceUp,
      bombOdds,
      discardPileCount: ek.discardPile.length,
      topDiscard: ek.discardPile.length > 0 ? ek.discardPile[ek.discardPile.length - 1] : null,
      discardPileForCombo5:
        room.phase === EK_PHASES.EK_RESOLVE_ACTION &&
        ek.pendingAction?.type === 'COMBO_5_PICK' &&
        ek.pendingAction.actorId === viewerPlayerId
          ? ek.discardPile.map((c, idx) => ({ idx, uid: c.uid, id: c.id, name: c.name }))
          : null,
      discardCounts,
      activeCardIds: activeDefs.map((d) => d.id),
      mat: ek.mat,
      barkingPending: ek.barkingPending ? { ...ek.barkingPending } : null,
      publicPeek: ek.publicPeek,
      players: room.players.map((p) => {
        const ps = ek.playerState[p.id];
        return {
          id: p.id,
          name: p.name,
          alive: p.alive,
          connected: p.connected,
          isHost: p.id === room.hostId,
          isSelf: p.id === viewerPlayerId,
          isTurn: activePlayer ? activePlayer.id === p.id : false,
          isZombie: Boolean(ps && ps.isZombie),
          handCount: ps ? ps.hand.length : 0,
          stashCount: ps ? ps.stash.length : 0,
          blind: Boolean(ps && ps.blind),
          annoyed: Boolean(ps && ps.annoyed),
          illTakeThatCount: ps ? ps.illTakeThatBy.length : 0,
          timebombs: ps ? ps.timebombs.map((tb) => ({ uid: tb.uid, turnsLeft: tb.turnsLeft })) : [],
          markedCards: ps
            ? ps.hand
                .filter((c) => c.marked)
                .map((c) => ({ uid: c.uid, id: c.id, name: c.name }))
            : [],
          reaction: ek.reactions[p.id] || null,
        };
      }),
      myState: {
        alive: Boolean(viewerP && viewerP.alive),
        isZombie: Boolean(viewerPs.isZombie),
        blind: Boolean(viewerPs.blind),
        annoyed: Boolean(viewerPs.annoyed),
        hand: sanitizedHand,
        stash: sanitizedStash,
        timebombs: viewerPs.timebombs.map((tb) => ({ uid: tb.uid, turnsLeft: tb.turnsLeft })),
        hasNope,
        hasAntiShuffle,
        nowCardsInHand,
        canPlayZombieNow: Boolean(viewerPs.isZombie && (hasNope || nowCardsInHand.length > 0 || hasAntiShuffle)),
      },
      firstPlayerChallenge: sanitizeChallengeForPlayer(
        ek.firstPlayerChallenge,
        room.phase === EK_PHASES.EK_FIRST_PLAYER_RESULT,
        viewerPlayerId,
        room.players.length,
      ),
      pendingNope: ek.pendingNope
        ? {
            actorId: ek.pendingNope.actorId,
            mode: ek.pendingNope.mode,
            cardId: ek.pendingNope.cardId || null,
            targetId: ek.pendingNope.targetId || null,
            label: ek.pendingNope.label,
            nopeCount: ek.pendingNope.nopeCount,
            isCurrentlyCanceled: ek.pendingNope.nopeCount % 2 === 1,
            lastNopeById: ek.pendingNope.lastNopeById,
            passedCount: ek.pendingNope.passedIds.length,
            totalEligible: ek.pendingNope.eligiblePassIds.length,
            canPass:
              ek.pendingNope.eligiblePassIds.includes(viewerPlayerId) &&
              !ek.pendingNope.passedIds.includes(viewerPlayerId),
            canNope:
              hasNope &&
              ek.pendingNope.lastNopeById !== viewerPlayerId &&
              Boolean((viewerP && viewerP.alive) || viewerPs.isZombie),
            canAntiShuffle:
              hasAntiShuffle &&
              ['SHUFFLE', 'CATOMIC_BOMB', 'GARBAGE_COLLECTION'].includes(ek.pendingNope.cardId) &&
              Boolean((viewerP && viewerP.alive) || viewerPs.isZombie),
          }
        : null,
      pendingDefuse: ek.pendingDefuse
        ? {
            playerId: ek.pendingDefuse.playerId,
            bombType: ek.pendingDefuse.bombType,
            bombCardId: ek.pendingDefuse.bombCard.id,
            maxPosition: ek.drawPile.length,
            isMe: ek.pendingDefuse.playerId === viewerPlayerId,
            defuseOptions:
              ek.pendingDefuse.playerId === viewerPlayerId
                ? getDefuseCards(viewerPs).map((o) => ({ id: o.card.id, name: o.card.name }))
                : [],
            zombies: getZombiePlayers(room).map((z) => ({ id: z.id, name: z.name })),
          }
        : null,
      pendingImploding: ek.pendingImploding
        ? {
            playerId: ek.pendingImploding.playerId,
            maxPosition: ek.drawPile.length,
            isMe: ek.pendingImploding.playerId === viewerPlayerId,
          }
        : null,
      pendingAction: sanitizePendingActionForPlayer(ek, ek.pendingAction, viewerPlayerId),
      privateNotices: ek.privateNotices
        .filter((n) => n.viewerIds.includes(viewerPlayerId))
        .slice(-8),
      winnerId: ek.winnerId,
      matchEndReason: ek.matchEndReason,
      logs: ek.logs.slice(0, 40),
      chat: {
        messages: ek.chat.slice(-80),
        canSend: true,
      },
      fxEvents: snapshotFxEvents(room, '_ekFxEvents'),
      timerEndsAt: ek.timerEndsAt,
      serverNow: Date.now(),
    };
  }

  return {
    destroyRoom,
    syncConfigForPlayerCount,
    updateConfig,
    buildLobbyConfigView,
    startGame,
    restartToLobby,
    handleFirstPlayerPick,
    handleSkipFirstPlayerResult,
    handlePlayCard,
    handleDrawCard,
    handlePlayNope,
    handlePassNope,
    handlePlayNow,
    handleDefuse,
    handleImplodingInsert,
    handleResolveAction,
    handleChat,
    handleReaction,
    sanitizeStateForPlayer,
  };
}

module.exports = { createExplodingKittensEngine };
