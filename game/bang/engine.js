'use strict';

const { initFxState, pushFxEvent, clearFxEvents, snapshotFxEvents } = require('../fxQueue');
const {
  BANG_LIMITS,
  BANG_PHASES,
  BANG_PHASE_DURATIONS_MS,
  BANG_ROLES,
  BANG_ROLE_DISTRIBUTION,
  BANG_RULE_MODES,
  BANG_CHARACTERS,
  BANG_CARDS,
  shuffleArray,
  buildStandardDeck,
  isHeart,
  isRedSuit,
  isDynamiteExplosion,
  getWeaponRange,
  hasUnlimitedBang,
  computeEffectiveDistance,
  createDefaultBangConfig,
  validateBangConfig,
} = require('./rules');

const REACTION_COOLDOWN_MS = 2000;

function createBangEngine(onStateChange = () => {}, timersOverride = {}) {
  const TIMERS = { ...BANG_PHASE_DURATIONS_MS, ...timersOverride };

  function pushLog(room, text) {
    room.logs.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ts: Date.now(),
      text,
    });
    if (room.logs.length > 100) room.logs.length = 100;
  }

  function clearTimer(room) {
    if (room._bangTimer) {
      clearTimeout(room._bangTimer);
      room._bangTimer = null;
    }
    if (room.bang) {
      room.bang.timerEndsAt = null;
    }
  }

  function bumpStep(room) {
    clearTimer(room);
    if (room.bang) {
      room.bang.stepSeq = (room.bang.stepSeq || 0) + 1;
    }
    return room.bang ? room.bang.stepSeq : 0;
  }

  function scheduleTimer(room, durationMs, onTimeout) {
    const seq = bumpStep(room);
    if (!durationMs || durationMs <= 0) {
      room.bang.timerEndsAt = null;
      return;
    }
    room.bang.timerEndsAt = Date.now() + durationMs;
    room._bangTimer = setTimeout(() => {
      if (!room.bang || room.bang.stepSeq !== seq) return;
      room._bangTimer = null;
      onTimeout();
      onStateChange(room);
    }, durationMs);
  }

  function emitFx(room, type, payload = {}) {
    if (!room.bang) return null;
    return pushFxEvent(room.bang, type, payload, { maxSize: 28 });
  }

  function getPlayerName(room, playerId) {
    const p = room.players.find((pl) => pl.id === playerId);
    return p ? p.name : 'Người chơi';
  }

  function getAliveOrder(room) {
    if (!room.bang) return [];
    return room.bang.seatOrder.filter((id) => room.bang.playerStates[id]?.alive);
  }

  function nextAliveAfter(room, fromId) {
    const seatOrder = room.bang.seatOrder;
    const idx = seatOrder.indexOf(fromId);
    if (idx === -1) return getAliveOrder(room)[0] || null;
    for (let offset = 1; offset <= seatOrder.length; offset += 1) {
      const candidate = seatOrder[(idx + offset) % seatOrder.length];
      if (room.bang.playerStates[candidate]?.alive) {
        return candidate;
      }
    }
    return null;
  }

  function getClockWiseOrderFrom(room, startId, includeStart = true) {
    const seatOrder = room.bang.seatOrder;
    const idx = seatOrder.indexOf(startId);
    if (idx === -1) return getAliveOrder(room);
    const list = [];
    const startOffset = includeStart ? 0 : 1;
    for (let offset = startOffset; offset < seatOrder.length; offset += 1) {
      const id = seatOrder[(idx + offset) % seatOrder.length];
      if (room.bang.playerStates[id]?.alive) {
        list.push(id);
      }
    }
    return list;
  }

  function getRuleModeInfo(room) {
    return BANG_RULE_MODES[room.bangConfig?.ruleMode] || BANG_RULE_MODES.classic;
  }

  function drawOneCard(room) {
    const bg = room.bang;
    if (!bg) return null;
    if (bg.deck.length === 0) {
      if (bg.discardPile.length === 0) return null;
      bg.deck = shuffleArray(bg.discardPile.splice(0));
      pushLog(room, '🔄 Bộ bài đã hết — xào lại Chồng bỏ thành bộ bài mới.');
    }
    return bg.deck.pop() || null;
  }

  function drawCardsToHand(room, playerId, count, notifyFx = true) {
    const bg = room.bang;
    const ps = bg?.playerStates[playerId];
    if (!ps || !ps.alive) return [];
    const drawn = [];
    for (let i = 0; i < count; i += 1) {
      const card = drawOneCard(room);
      if (!card) break;
      ps.hand.push(card);
      drawn.push(card);
    }
    if (notifyFx && drawn.length > 0) {
      emitFx(room, 'BANG_DRAW', { toId: playerId, count: drawn.length });
    }
    return drawn;
  }

  function discardCard(room, card) {
    if (!card || !room.bang) return;
    room.bang.discardPile.push(card);
  }

  function removeHandCardByUid(ps, cardUid) {
    if (!ps || !Array.isArray(ps.hand)) return null;
    const idx = ps.hand.findIndex((c) => c.uid === cardUid);
    if (idx === -1) return null;
    return ps.hand.splice(idx, 1)[0];
  }

  function checkSuzyDraw(room, playerId) {
    const bg = room.bang;
    if (!bg || room.phase === BANG_PHASES.GAME_OVER || room.phase === BANG_PHASES.BANG_DISCARD) {
      return;
    }
    if (!bg.useCharacters) return;
    const ps = bg.playerStates[playerId];
    if (!ps || !ps.alive || ps.characterId !== 'SUZY_LAFAYETTE') return;
    if (ps.hand.length > 0) return;

    const card = drawOneCard(room);
    if (!card) return;
    ps.hand.push(card);
    pushLog(room, `✨ ${getPlayerName(room, playerId)} (Suzy Lafayette) hết sạch bài trên tay → rút ngay 1 lá.`);
    emitFx(room, 'BANG_DRAW', { toId: playerId, count: 1, reason: 'SUZY' });
  }

  function checkWinner(room) {
    const bg = room.bang;
    if (!bg) return null;
    const aliveIds = getAliveOrder(room);
    const sheriffPs = bg.playerStates[bg.sheriffId];

    if (!sheriffPs || !sheriffPs.alive) {
      if (aliveIds.length === 1 && bg.playerStates[aliveIds[0]].role === 'RENEGADE') {
        return {
          winnerTeam: 'RENEGADE',
          winnerIds: [aliveIds[0]],
          reason: `${getPlayerName(room, aliveIds[0])} (Kẻ phản bội) là người duy nhất sống sót cuối cùng!`,
        };
      }
      const outlawIds = Object.keys(bg.playerStates).filter((id) => bg.playerStates[id].role === 'OUTLAW');
      return {
        winnerTeam: 'OUTLAW',
        winnerIds: outlawIds,
        reason: 'Cảnh sát trưởng đã bị hạ gục! Phe Tội phạm giành chiến thắng!',
      };
    }

    const threatsAlive = aliveIds.some((id) => {
      const r = bg.playerStates[id].role;
      return r === 'OUTLAW' || r === 'RENEGADE';
    });
    if (!threatsAlive) {
      const lawIds = Object.keys(bg.playerStates).filter((id) => {
        const r = bg.playerStates[id].role;
        return r === 'SHERIFF' || r === 'DEPUTY';
      });
      return {
        winnerTeam: 'LAW',
        winnerIds: lawIds,
        reason: 'Tất cả Tội phạm và Kẻ phản bội đã bị tiêu diệt! Phe Chính nghĩa (Cảnh sát) thắng!',
      };
    }

    return null;
  }

  function finishGame(room, winnerResult) {
    const bg = room.bang;
    bumpStep(room);
    room.phase = BANG_PHASES.GAME_OVER;
    bg.winnerTeam = winnerResult.winnerTeam;
    bg.winnerIds = winnerResult.winnerIds;
    bg.winReason = winnerResult.reason;
    bg.pending = null;
    bg.multiQueue = [];
    bg._continuation = null;
    pushLog(room, `🏆 ${winnerResult.reason}`);
  }

  function eliminatePlayer(room, victimId, killerId, onAfterElim) {
    const bg = room.bang;
    const ps = bg.playerStates[victimId];
    const pObj = room.players.find((p) => p.id === victimId);
    if (!ps || !ps.alive) {
      onAfterElim();
      return;
    }

    ps.alive = false;
    ps.hp = 0;
    if (pObj) pObj.alive = false;

    const roleDef = BANG_ROLES[ps.role];
    const victimName = getPlayerName(room, victimId);
    pushLog(room, `💀 ${victimName} đã bị hạ gục! Vai trò lộ diện: ${roleDef.icon} ${roleDef.name}.`);
    emitFx(room, 'BANG_ELIMINATED', { playerId: victimId, role: ps.role });

    // Vulture Sam loots dead player's hand & equipment before discard
    const vultureId = bg.useCharacters
      ? getAliveOrder(room).find((id) => id !== victimId && bg.playerStates[id].characterId === 'VULTURE_SAM')
      : null;

    const lootCards = [...ps.hand.splice(0), ...ps.equipment.splice(0)];
    if (vultureId && lootCards.length > 0) {
      bg.playerStates[vultureId].hand.push(...lootCards);
      pushLog(
        room,
        `🦅 ${getPlayerName(room, vultureId)} (Vulture Sam) thu toàn bộ ${lootCards.length} lá bài của ${victimName}.`,
      );
      emitFx(room, 'BANG_STEAL', { fromId: victimId, toId: vultureId, count: lootCards.length });
    } else {
      for (const c of lootCards) discardCard(room, c);
    }

    const win = checkWinner(room);
    if (win) {
      finishGame(room, win);
      return;
    }

    // Bounty or Deputy penalty
    if (killerId && killerId !== victimId && bg.playerStates[killerId]?.alive) {
      const killerPs = bg.playerStates[killerId];
      const killerName = getPlayerName(room, killerId);
      const modeInfo = getRuleModeInfo(room);

      if (ps.role === 'OUTLAW') {
        drawCardsToHand(room, killerId, 3);
        let healNote = '';
        if (modeInfo.outlawKillHeal && killerPs.hp < killerPs.maxHp) {
          killerPs.hp = Math.min(killerPs.maxHp, killerPs.hp + 1);
          emitFx(room, 'BANG_HEAL', { playerId: killerId, amount: 1 });
          healNote = ' & +1 Máu (Luật Nhà)';
        }
        pushLog(room, `💰 ${killerName} hạ gục Tội phạm → thưởng rút +3 lá bài${healNote}!`);
      } else if (killerPs.role === 'SHERIFF' && ps.role === 'DEPUTY') {
        const lostCount = killerPs.hand.length + killerPs.equipment.length;
        for (const c of killerPs.hand.splice(0)) discardCard(room, c);
        for (const c of killerPs.equipment.splice(0)) discardCard(room, c);
        pushLog(
          room,
          `⚠️ Cảnh sát trưởng ${killerName} bắn nhầm Cảnh sát phó ${victimName} → mất toàn bộ ${lostCount} lá trên tay & trang bị!`,
        );
        checkSuzyDraw(room, killerId);
      }
    }

    if (victimId === bg.activeTurnId) {
      bg.multiQueue = [];
      advanceTurn(room, victimId);
      return;
    }

    onAfterElim();
  }

  function canUseBeer(room) {
    const modeInfo = getRuleModeInfo(room);
    return getAliveOrder(room).length > 2 || modeInfo.beerAtTwoPlayers;
  }

  function applyPostSurvivalDamagePassives(room, victimId, amount, attackerId) {
    const bg = room.bang;
    const victimPs = bg.playerStates[victimId];
    if (!victimPs || !victimPs.alive) return;

    if (bg.useCharacters && victimPs.characterId === 'BART_CASSIDY' && amount > 0) {
      const drawn = drawCardsToHand(room, victimId, amount);
      if (drawn.length > 0) {
        pushLog(room, `🃏 ${getPlayerName(room, victimId)} (Bart Cassidy) mất ${amount} máu → rút ${drawn.length} lá.`);
      }
    }

    if (
      bg.useCharacters &&
      victimPs.characterId === 'EL_GRINGO' &&
      attackerId &&
      attackerId !== victimId &&
      bg.playerStates[attackerId]?.alive
    ) {
      const attackerPs = bg.playerStates[attackerId];
      for (let i = 0; i < amount; i += 1) {
        if (attackerPs.hand.length === 0) break;
        const randIdx = Math.floor(Math.random() * attackerPs.hand.length);
        const stolen = attackerPs.hand.splice(randIdx, 1)[0];
        victimPs.hand.push(stolen);
        emitFx(room, 'BANG_STEAL', { fromId: attackerId, toId: victimId, count: 1 });
        pushLog(
          room,
          `🌵 ${getPlayerName(room, victimId)} (El Gringo) rút trộm 1 lá trên tay ${getPlayerName(room, attackerId)}.`,
        );
      }
      checkSuzyDraw(room, attackerId);
    }
  }

  function applyDamage(room, victimId, amount, attackerId, onAfterDamage) {
    const bg = room.bang;
    const ps = bg.playerStates[victimId];
    if (!ps || !ps.alive) {
      onAfterDamage();
      return;
    }

    ps.hp -= amount;
    emitFx(room, 'BANG_DAMAGE', { playerId: victimId, amount, attackerId: attackerId || null });
    pushLog(
      room,
      `💥 ${getPlayerName(room, victimId)} mất ${amount} Máu (còn ${Math.max(0, ps.hp)}/${ps.maxHp}).`,
    );

    if (ps.hp > 0) {
      applyPostSurvivalDamagePassives(room, victimId, amount, attackerId);
      onAfterDamage();
      return;
    }

    // Fatal check: can victim save themselves with Beer?
    const neededBeers = 1 - ps.hp;
    const beersInHand = ps.hand.filter((c) => c.cardId === 'BEER').length;
    if (canUseBeer(room) && beersInHand >= neededBeers) {
      room.phase = BANG_PHASES.BANG_REACT;
      bg.pending = {
        kind: 'SAVE_BEER',
        responderId: victimId,
        attackerId: attackerId || null,
        damageAmount: amount,
        neededBeers,
      };
      bg._continuation = (saved) => {
        if (saved) {
          applyPostSurvivalDamagePassives(room, victimId, amount, attackerId);
          onAfterDamage();
        } else {
          eliminatePlayer(room, victimId, attackerId, onAfterDamage);
        }
      };
      scheduleTimer(room, TIMERS.BANG_REACT, () => handleReact(room, victimId, { action: 'GIVE_UP' }));
      return;
    }

    eliminatePlayer(room, victimId, attackerId, onAfterDamage);
  }

  function performDrawCheck(room, playerId, purpose, savedPending, onVerdict) {
    const bg = room.bang;
    const ps = bg.playerStates[playerId];
    if (!ps || !ps.alive) {
      onVerdict(null);
      return;
    }

    if (bg.useCharacters && ps.characterId === 'LUCKY_DUKE') {
      const c1 = drawOneCard(room);
      const c2 = drawOneCard(room);
      const luckyCards = [c1, c2].filter(Boolean);
      if (luckyCards.length === 0) {
        onVerdict(null);
        return;
      }
      if (luckyCards.length === 1) {
        discardCard(room, luckyCards[0]);
        emitFx(room, 'BANG_DRAW_VERDICT', {
          playerId,
          purpose,
          card: luckyCards[0],
        });
        onVerdict(luckyCards[0]);
        return;
      }
      room.phase = BANG_PHASES.BANG_REACT;
      bg.pending = {
        kind: 'LUCKY_DRAW_PICK',
        responderId: playerId,
        purpose,
        luckyCards,
        savedPending: savedPending || null,
      };
      bg._continuation = onVerdict;
      scheduleTimer(room, TIMERS.BANG_REACT, () => {
        // Default safe pick for timeout
        let pickIdx = 0;
        if (purpose === 'BARREL_EQUIP' || purpose === 'BARREL_INNATE' || purpose === 'JAIL') {
          const heartIdx = luckyCards.findIndex((c) => isHeart(c));
          if (heartIdx !== -1) pickIdx = heartIdx;
        } else if (purpose === 'DYNAMITE') {
          const safeIdx = luckyCards.findIndex((c) => !isDynamiteExplosion(c));
          if (safeIdx !== -1) pickIdx = safeIdx;
        }
        handleReact(room, playerId, { action: 'PICK_LUCKY', index: pickIdx });
      });
      return;
    }

    const card = drawOneCard(room);
    if (!card) {
      onVerdict(null);
      return;
    }
    discardCard(room, card);
    bg.lastDrawCheck = {
      playerId,
      purpose,
      card: { cardId: card.cardId, suit: card.suit, rank: card.rank },
    };
    emitFx(room, 'BANG_DRAW_VERDICT', {
      playerId,
      purpose,
      card: bg.lastDrawCheck.card,
    });
    onVerdict(card);
  }

  function resumePlayPhase(room) {
    const bg = room.bang;
    if (!bg || room.phase === BANG_PHASES.GAME_OVER) return;
    const activePs = bg.playerStates[bg.activeTurnId];
    if (!activePs || !activePs.alive) {
      advanceTurn(room, bg.activeTurnId);
      return;
    }
    room.phase = BANG_PHASES.BANG_PLAY;
    bg.pending = null;
    bg._continuation = null;
    const turnMs = (room.bangConfig?.turnTimeSec || 60) * 1000;
    scheduleTimer(room, TIMERS.BANG_PLAY_OVERRIDE || turnMs, () => {
      if (!room.bang || room.phase !== BANG_PHASES.BANG_PLAY) return;
      handleEndTurn(room, bg.activeTurnId, true);
    });
  }

  function processNextQueueOrResume(room, actorId) {
    const bg = room.bang;
    if (!bg || room.phase === BANG_PHASES.GAME_OVER) return;

    while (bg.multiQueue.length > 0) {
      const nextItem = bg.multiQueue.shift();
      const targetPs = bg.playerStates[nextItem.responderId];
      if (!targetPs || !targetPs.alive) continue;

      room.phase = BANG_PHASES.BANG_REACT;
      bg.pending = nextItem;
      bg._continuation = null;
      scheduleTimer(room, TIMERS.BANG_REACT, () => {
        if (!room.bang || room.phase !== BANG_PHASES.BANG_REACT) return;
        if (nextItem.kind === 'GENERAL_STORE_PICK') {
          const firstUid = bg.pending?.storeCards?.[0]?.uid;
          if (firstUid) handleReact(room, nextItem.responderId, { action: 'PICK_STORE', cardUid: firstUid });
        } else {
          handleReact(room, nextItem.responderId, { action: 'TAKE_HIT' });
        }
      });
      return;
    }

    if (bg.playerStates[actorId]?.alive) {
      resumePlayPhase(room);
    } else {
      advanceTurn(room, actorId);
    }
  }

  function enterDrawPhase(room, playerId) {
    const bg = room.bang;
    if (!bg || room.phase === BANG_PHASES.GAME_OVER) return;
    const ps = bg.playerStates[playerId];
    if (!ps || !ps.alive) {
      advanceTurn(room, playerId);
      return;
    }

    const modeInfo = getRuleModeInfo(room);
    const drawCount = modeInfo.drawCount;

    if (bg.useCharacters && ps.characterId === 'JESSE_JONES') {
      const hasTargets = getAliveOrder(room).some((id) => id !== playerId && bg.playerStates[id].hand.length > 0);
      if (hasTargets) {
        room.phase = BANG_PHASES.BANG_DRAW_CHOICE;
        bg.pending = { kind: 'JESSE_JONES_DRAW', responderId: playerId, drawCount };
        scheduleTimer(room, TIMERS.BANG_DRAW_CHOICE, () =>
          handleDrawChoice(room, playerId, { source: 'deck' }),
        );
        return;
      }
    }

    if (bg.useCharacters && ps.characterId === 'PEDRO_RAMIREZ' && bg.discardPile.length > 0) {
      const topCard = bg.discardPile[bg.discardPile.length - 1];
      room.phase = BANG_PHASES.BANG_DRAW_CHOICE;
      bg.pending = {
        kind: 'PEDRO_RAMIREZ_DRAW',
        responderId: playerId,
        drawCount,
        topDiscard: { uid: topCard.uid, cardId: topCard.cardId, suit: topCard.suit, rank: topCard.rank },
      };
      scheduleTimer(room, TIMERS.BANG_DRAW_CHOICE, () =>
        handleDrawChoice(room, playerId, { source: 'deck' }),
      );
      return;
    }

    if (bg.useCharacters && ps.characterId === 'KIT_CARLSON') {
      const kitCards = [];
      for (let i = 0; i < drawCount + 1; i += 1) {
        const c = drawOneCard(room);
        if (c) kitCards.push(c);
      }
      if (kitCards.length <= 1) {
        ps.hand.push(...kitCards);
        resumePlayPhase(room);
        return;
      }
      room.phase = BANG_PHASES.BANG_DRAW_CHOICE;
      bg.pending = { kind: 'KIT_CARLSON_PICK', responderId: playerId, drawCount, kitCards };
      scheduleTimer(room, TIMERS.BANG_DRAW_CHOICE, () =>
        handleDrawChoice(room, playerId, { returnCardUid: kitCards[kitCards.length - 1].uid }),
      );
      return;
    }

    const drawn = drawCardsToHand(room, playerId, drawCount);
    if (bg.useCharacters && ps.characterId === 'BLACK_JACK' && drawn.length >= 2) {
      const second = drawn[1];
      const bonus = isRedSuit(second);
      bg.lastDrawCheck = {
        playerId,
        purpose: 'BLACK_JACK',
        card: { cardId: second.cardId, suit: second.suit, rank: second.rank },
      };
      emitFx(room, 'BANG_DRAW_VERDICT', {
        playerId,
        purpose: 'BLACK_JACK',
        card: bg.lastDrawCheck.card,
      });
      if (bonus) {
        drawCardsToHand(room, playerId, 1);
        pushLog(
          room,
          `🃏 ${getPlayerName(room, playerId)} (Black Jack) lật lá thứ 2 là ${BANG_CARDS[second.cardId].name} (${second.rank}${second.suit === 'H' ? '♥' : '♦'}) → rút thêm 1 lá!`,
        );
      } else {
        pushLog(
          room,
          `🃏 ${getPlayerName(room, playerId)} (Black Jack) lật lá thứ 2 là ${BANG_CARDS[second.cardId].name} (lá đen).`,
        );
      }
    } else {
      pushLog(room, `🎴 ${getPlayerName(room, playerId)} rút ${drawn.length} lá bắt đầu lượt.`);
    }

    resumePlayPhase(room);
  }

  function checkJailAndEnterDraw(room, playerId) {
    const bg = room.bang;
    if (!bg || room.phase === BANG_PHASES.GAME_OVER) return;
    const ps = bg.playerStates[playerId];
    if (!ps || !ps.alive) {
      advanceTurn(room, playerId);
      return;
    }

    const jailIdx = ps.equipment.findIndex((c) => c.cardId === 'JAIL');
    if (jailIdx === -1) {
      enterDrawPhase(room, playerId);
      return;
    }

    const jailCard = ps.equipment.splice(jailIdx, 1)[0];
    discardCard(room, jailCard);

    performDrawCheck(room, playerId, 'JAIL', null, (verdict) => {
      if (isHeart(verdict)) {
        pushLog(room, `🔓 ${getPlayerName(room, playerId)} rút được ♥ và thoát khỏi Nhà Tù!`);
        enterDrawPhase(room, playerId);
      } else {
        pushLog(room, `⛓️ ${getPlayerName(room, playerId)} không rút được ♥ → bị mất lượt trong Nhà Tù!`);
        emitFx(room, 'BANG_JAIL_SKIP', { playerId });
        advanceTurn(room, playerId);
      }
    });
  }

  function beginTurn(room, playerId) {
    const bg = room.bang;
    if (!bg || room.phase === BANG_PHASES.GAME_OVER) return;
    const ps = bg.playerStates[playerId];
    if (!ps || !ps.alive) {
      const nextId = nextAliveAfter(room, playerId);
      if (nextId && nextId !== playerId) beginTurn(room, nextId);
      return;
    }

    bg.activeTurnId = playerId;
    bg.turnNumber = (bg.turnNumber || 0) + 1;
    bg.bangsPlayedThisTurn = 0;
    bg.houseExchangeUsed = false;
    bg.pending = null;
    bg.multiQueue = [];
    bg._continuation = null;

    // Check Dynamite
    const dynIdx = ps.equipment.findIndex((c) => c.cardId === 'DYNAMITE');
    if (dynIdx !== -1) {
      const dynCard = ps.equipment[dynIdx];
      performDrawCheck(room, playerId, 'DYNAMITE', null, (verdict) => {
        if (isDynamiteExplosion(verdict)) {
          const curIdx = ps.equipment.findIndex((c) => c.uid === dynCard.uid);
          if (curIdx !== -1) {
            discardCard(room, ps.equipment.splice(curIdx, 1)[0]);
          }
          pushLog(room, `🧨 BÙM!! Thuốc nổ phát nổ trên tay ${getPlayerName(room, playerId)} (-3 Máu)!`);
          emitFx(room, 'BANG_DYNAMITE_BOOM', { playerId });
          applyDamage(room, playerId, 3, null, () => {
            if (room.phase === BANG_PHASES.GAME_OVER) return;
            if (ps.alive) checkJailAndEnterDraw(room, playerId);
            else advanceTurn(room, playerId);
          });
        } else {
          const curIdx = ps.equipment.findIndex((c) => c.uid === dynCard.uid);
          if (curIdx !== -1) {
            const removed = ps.equipment.splice(curIdx, 1)[0];
            const nextId = nextAliveAfter(room, playerId);
            if (nextId && bg.playerStates[nextId]) {
              bg.playerStates[nextId].equipment.push(removed);
              pushLog(
                room,
                `🧨 Thuốc nổ không nổ → chuyền sang trước mặt ${getPlayerName(room, nextId)}.`,
              );
              emitFx(room, 'BANG_EQUIP', { fromId: playerId, toId: nextId, cardId: 'DYNAMITE' });
            } else {
              discardCard(room, removed);
            }
          }
          checkJailAndEnterDraw(room, playerId);
        }
      });
      return;
    }

    checkJailAndEnterDraw(room, playerId);
  }

  function advanceTurn(room, fromPlayerId) {
    const bg = room.bang;
    if (!bg || room.phase === BANG_PHASES.GAME_OVER) return;
    const nextId = nextAliveAfter(room, fromPlayerId || bg.activeTurnId);
    if (!nextId) return;
    beginTurn(room, nextId);
  }

  function finalizeCharacterSelection(room) {
    const bg = room.bang;
    if (!bg) return;
    for (const p of room.players) {
      const ps = bg.playerStates[p.id];
      if (!ps.characterId && ps.charChoices.length > 0) {
        ps.characterId = ps.charChoices[0];
      }
      ps.charConfirmed = true;
      const charDef = ps.characterId ? BANG_CHARACTERS[ps.characterId] : null;
      const baseHp = charDef ? charDef.hp : 4;
      ps.maxHp = baseHp + (ps.role === 'SHERIFF' ? 1 : 0);
      ps.hp = ps.maxHp;
      ps.charChoices = [];
    }

    for (const pid of bg.seatOrder) {
      const ps = bg.playerStates[pid];
      drawCardsToHand(room, pid, ps.maxHp, false);
    }

    emitFx(room, 'BANG_DEAL', { playerIds: bg.seatOrder });
    pushLog(room, `🤠 Đã chọn xong nhân vật! Cảnh sát trưởng ${getPlayerName(room, bg.sheriffId)} đi lượt đầu tiên.`);
    beginTurn(room, bg.sheriffId);
  }

  // ---- Lobby & Lifecycle ----

  function destroyRoom(room) {
    clearTimer(room);
  }

  function syncConfigForPlayerCount(_room) {}

  function updateConfig(room, requesterId, patch = {}) {
    if (room.phase !== BANG_PHASES.LOBBY) {
      return { ok: false, error: 'Chỉ đổi cấu hình khi ở Lobby.' };
    }
    if (requesterId !== room.hostId) {
      return { ok: false, error: 'Chỉ chủ phòng được chỉnh cấu hình.' };
    }
    const merged = { ...(room.bangConfig || createDefaultBangConfig()), ...patch };
    const validated = validateBangConfig(merged);
    if (!validated.ok) return validated;
    room.bangConfig = validated.config;
    return { ok: true };
  }

  function startGame(room, requesterId) {
    if (room.phase !== BANG_PHASES.LOBBY) {
      return { ok: false, error: 'Ván đấu đang diễn ra.' };
    }
    if (requesterId !== room.hostId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có thể bắt đầu.' };
    }
    if (room.players.length < BANG_LIMITS.MIN || room.players.length > BANG_LIMITS.MAX) {
      return {
        ok: false,
        error: `BANG! cần từ ${BANG_LIMITS.MIN} đến ${BANG_LIMITS.MAX} người chơi.`,
      };
    }

    const cfg = validateBangConfig(room.bangConfig).config;
    room.bangConfig = cfg;

    const roles = shuffleArray(BANG_ROLE_DISTRIBUTION[room.players.length]);
    const charPool = shuffleArray(Object.keys(BANG_CHARACTERS));
    const seatOrder = room.players.map((p) => p.id);
    const playerStates = {};
    let sheriffId = null;

    room.players.forEach((p, idx) => {
      p.alive = true;
      const role = roles[idx];
      if (role === 'SHERIFF') sheriffId = p.id;
      const choices = cfg.useCharacters ? [charPool[idx * 2], charPool[idx * 2 + 1]] : [];
      playerStates[p.id] = {
        role,
        characterId: null,
        charChoices: choices,
        charConfirmed: !cfg.useCharacters,
        maxHp: role === 'SHERIFF' ? 5 : 4,
        hp: role === 'SHERIFF' ? 5 : 4,
        hand: [],
        equipment: [],
        alive: true,
      };
    });

    const prevFxSeq = room.bang?._fxSeq || 0;
    room.logs = [];
    room.bang = {
      seatOrder,
      sheriffId,
      activeTurnId: sheriffId,
      turnNumber: 0,
      useCharacters: cfg.useCharacters,
      ruleMode: cfg.ruleMode,
      deck: buildStandardDeck(),
      discardPile: [],
      playerStates,
      bangsPlayedThisTurn: 0,
      houseExchangeUsed: false,
      pending: null,
      multiQueue: [],
      _continuation: null,
      lastDrawCheck: null,
      winnerTeam: null,
      winnerIds: [],
      winReason: '',
      chat: [],
      reactionCooldowns: {},
      timerEndsAt: null,
      stepSeq: 0,
      _fxSeq: prevFxSeq,
    };
    initFxState(room.bang);

    const modeInfo = getRuleModeInfo(room);
    pushLog(
      room,
      `🤠 Bắt đầu BANG! (${room.players.length} người • Chế độ: ${modeInfo.name}). Cảnh sát trưởng là ${getPlayerName(room, sheriffId)}!`,
    );

    if (cfg.useCharacters) {
      room.phase = BANG_PHASES.BANG_CHAR_SELECT;
      scheduleTimer(room, TIMERS.BANG_CHAR_SELECT, () => finalizeCharacterSelection(room));
    } else {
      for (const pid of seatOrder) {
        drawCardsToHand(room, pid, playerStates[pid].maxHp, false);
      }
      emitFx(room, 'BANG_DEAL', { playerIds: seatOrder });
      beginTurn(room, sheriffId);
    }

    return { ok: true };
  }

  function restartToLobby(room, requesterId) {
    if (requesterId !== room.hostId) {
      return { ok: false, error: 'Chỉ chủ phòng được đưa phòng về Lobby.' };
    }
    if (room.phase !== BANG_PHASES.GAME_OVER) {
      return { ok: false, error: 'Chỉ về Lobby khi ván đấu đã kết thúc.' };
    }
    clearTimer(room);
    clearFxEvents(room.bang);
    room.phase = BANG_PHASES.LOBBY;
    room.logs = [];
    const preservedSeq = room.bang?._fxSeq || 0;
    room.bang = { _fxSeq: preservedSeq };
    room.players.forEach((p) => {
      p.alive = true;
    });
    return { ok: true };
  }

  // ---- In-Game Actions ----

  function handlePickCharacter(room, playerId, characterId) {
    if (room.phase !== BANG_PHASES.BANG_CHAR_SELECT || !room.bang) {
      return { ok: false, error: 'Không phải pha chọn nhân vật.' };
    }
    const ps = room.bang.playerStates[playerId];
    if (!ps) return { ok: false, error: 'Không tìm thấy người chơi.' };
    if (ps.charConfirmed) return { ok: false, error: 'Bạn đã chọn nhân vật rồi.' };
    if (!ps.charChoices.includes(characterId)) {
      return { ok: false, error: 'Nhân vật không hợp lệ.' };
    }

    ps.characterId = characterId;
    ps.charConfirmed = true;

    const allDone = room.players.every((p) => room.bang.playerStates[p.id]?.charConfirmed);
    if (allDone) {
      finalizeCharacterSelection(room);
    }
    return { ok: true };
  }

  function handleDrawChoice(room, playerId, payload = {}) {
    const bg = room.bang;
    if (room.phase !== BANG_PHASES.BANG_DRAW_CHOICE || !bg || !bg.pending) {
      return { ok: false, error: 'Không phải pha chọn rút bài.' };
    }
    if (bg.pending.responderId !== playerId) {
      return { ok: false, error: 'Không phải lượt chọn rút bài của bạn.' };
    }

    const ps = bg.playerStates[playerId];
    const kind = bg.pending.kind;
    const drawCount = bg.pending.drawCount || getRuleModeInfo(room).drawCount;

    if (kind === 'JESSE_JONES_DRAW') {
      if (payload.source === 'target' && payload.targetId && payload.targetId !== playerId) {
        const targetPs = bg.playerStates[payload.targetId];
        if (!targetPs || !targetPs.alive || targetPs.hand.length === 0) {
          return { ok: false, error: 'Mục tiêu không có lá bài nào để rút.' };
        }
        const randIdx = Math.floor(Math.random() * targetPs.hand.length);
        const stolen = targetPs.hand.splice(randIdx, 1)[0];
        ps.hand.push(stolen);
        drawCardsToHand(room, playerId, Math.max(0, drawCount - 1), false);
        emitFx(room, 'BANG_STEAL', { fromId: payload.targetId, toId: playerId, count: 1 });
        pushLog(
          room,
          `🃏 ${getPlayerName(room, playerId)} (Jesse Jones) rút 1 lá từ tay ${getPlayerName(room, payload.targetId)} + ${Math.max(0, drawCount - 1)} lá từ bộ bài.`,
        );
        checkSuzyDraw(room, payload.targetId);
      } else {
        drawCardsToHand(room, playerId, drawCount);
        pushLog(room, `🎴 ${getPlayerName(room, playerId)} (Jesse Jones) chọn rút ${drawCount} lá từ bộ bài.`);
      }
      resumePlayPhase(room);
      return { ok: true };
    }

    if (kind === 'PEDRO_RAMIREZ_DRAW') {
      if (payload.source === 'discard' && bg.discardPile.length > 0) {
        const top = bg.discardPile.pop();
        ps.hand.push(top);
        drawCardsToHand(room, playerId, Math.max(0, drawCount - 1), false);
        emitFx(room, 'BANG_DRAW', { toId: playerId, count: drawCount });
        pushLog(
          room,
          `🃏 ${getPlayerName(room, playerId)} (Pedro Ramirez) lấy ${BANG_CARDS[top.cardId].name} từ Chồng bỏ + ${Math.max(0, drawCount - 1)} lá từ bộ bài.`,
        );
      } else {
        drawCardsToHand(room, playerId, drawCount);
        pushLog(room, `🎴 ${getPlayerName(room, playerId)} (Pedro Ramirez) rút ${drawCount} lá từ bộ bài.`);
      }
      resumePlayPhase(room);
      return { ok: true };
    }

    if (kind === 'KIT_CARLSON_PICK') {
      const kitCards = bg.pending.kitCards || [];
      const retIdx = kitCards.findIndex((c) => c.uid === payload.returnCardUid);
      if (retIdx === -1) {
        return { ok: false, error: 'Hãy chọn 1 lá để trả lại đầu bộ bài.' };
      }
      const returned = kitCards.splice(retIdx, 1)[0];
      bg.deck.push(returned);
      ps.hand.push(...kitCards);
      emitFx(room, 'BANG_DRAW', { toId: playerId, count: kitCards.length });
      pushLog(
        room,
        `🔭 ${getPlayerName(room, playerId)} (Kit Carlson) xem ${kitCards.length + 1} lá, giữ ${kitCards.length} lá và trả 1 lá về đầu bộ bài.`,
      );
      resumePlayPhase(room);
      return { ok: true };
    }

    return { ok: false, error: 'Lựa chọn rút bài không hợp lệ.' };
  }

  function resolveStealOrDiscardTargetCard(room, actorId, targetId, targetZone, targetEquipUid) {
    const bg = room.bang;
    const targetPs = bg.playerStates[targetId];
    if (!targetPs || !targetPs.alive) {
      return { ok: false, error: 'Mục tiêu không hợp lệ.' };
    }
    if (targetZone === 'equip') {
      const eqIdx = targetPs.equipment.findIndex((c) => c.uid === targetEquipUid);
      if (eqIdx === -1) {
        return { ok: false, error: 'Không tìm thấy trang bị đã chọn trên người mục tiêu.' };
      }
      const card = targetPs.equipment.splice(eqIdx, 1)[0];
      return { ok: true, card, zone: 'equip' };
    }
    if (targetPs.hand.length === 0) {
      return { ok: false, error: 'Mục tiêu không còn lá bài trên tay.' };
    }
    const randIdx = Math.floor(Math.random() * targetPs.hand.length);
    const card = targetPs.hand.splice(randIdx, 1)[0];
    return { ok: true, card, zone: 'hand' };
  }

  function handlePlayCard(room, playerId, payload = {}) {
    const bg = room.bang;
    if (room.phase !== BANG_PHASES.BANG_PLAY || !bg) {
      return { ok: false, error: 'Hiện chưa thể đánh bài.' };
    }
    if (bg.activeTurnId !== playerId) {
      return { ok: false, error: 'Chưa tới lượt của bạn.' };
    }

    const ps = bg.playerStates[playerId];
    if (!ps || !ps.alive) return { ok: false, error: 'Bạn đã bị loại.' };

    const cardObj = ps.hand.find((c) => c.uid === payload.cardUid);
    if (!cardObj) return { ok: false, error: 'Không tìm thấy lá bài này trên tay.' };

    const modeInfo = getRuleModeInfo(room);
    const effectiveCardId =
      cardObj.cardId === 'MISSED' && bg.useCharacters && ps.characterId === 'CALAMITY_JANET'
        ? 'BANG'
        : cardObj.cardId;

    const def = BANG_CARDS[effectiveCardId];
    if (!def) return { ok: false, error: 'Lá bài không hợp lệ.' };

    if (effectiveCardId === 'MISSED') {
      return { ok: false, error: 'Lá Trượt (Missed!) chỉ dùng để né khi bị bắn.' };
    }

    const aliveOrder = getAliveOrder(room);
    const actorName = getPlayerName(room, playerId);
    const targetId = payload.targetId || null;
    const targetPs = targetId ? bg.playerStates[targetId] : null;

    // ---- Blue Equipment Cards ----
    if (def.color === 'blue') {
      if (effectiveCardId === 'JAIL') {
        if (!targetId || targetId === playerId || !targetPs || !targetPs.alive) {
          return { ok: false, error: 'Chọn 1 người chơi khác còn sống để bỏ tù.' };
        }
        if (targetPs.role === 'SHERIFF') {
          return { ok: false, error: 'Không thể bỏ tù Cảnh sát trưởng.' };
        }
        if (targetPs.equipment.some((c) => c.cardId === 'JAIL')) {
          return { ok: false, error: 'Người này đang có Nhà Tù trước mặt rồi.' };
        }
        removeHandCardByUid(ps, cardObj.uid);
        targetPs.equipment.push(cardObj);
        pushLog(room, `⛓️ ${actorName} đặt Nhà Tù trước mặt ${getPlayerName(room, targetId)}!`);
        emitFx(room, 'BANG_EQUIP', { fromId: playerId, toId: targetId, cardId: 'JAIL' });
        checkSuzyDraw(room, playerId);
        return { ok: true };
      }

      if (def.isWeapon) {
        const oldWeaponIdx = ps.equipment.findIndex((c) => BANG_CARDS[c.cardId]?.isWeapon);
        if (oldWeaponIdx !== -1) {
          discardCard(room, ps.equipment.splice(oldWeaponIdx, 1)[0]);
        }
        removeHandCardByUid(ps, cardObj.uid);
        ps.equipment.push(cardObj);
        pushLog(room, `🔫 ${actorName} trang bị súng ${def.name}.`);
        emitFx(room, 'BANG_EQUIP', { fromId: playerId, toId: playerId, cardId: def.id });
        checkSuzyDraw(room, playerId);
        return { ok: true };
      }

      // BARREL, MUSTANG, SCOPE, DYNAMITE: cannot duplicate same cardId in front of yourself
      if (ps.equipment.some((c) => c.cardId === effectiveCardId)) {
        return { ok: false, error: `Bạn đã trang bị ${def.name} trước mặt rồi.` };
      }
      removeHandCardByUid(ps, cardObj.uid);
      ps.equipment.push(cardObj);
      pushLog(room, `🛡️ ${actorName} đặt ${def.name} trước mặt.`);
      emitFx(room, 'BANG_EQUIP', { fromId: playerId, toId: playerId, cardId: def.id });
      checkSuzyDraw(room, playerId);
      return { ok: true };
    }

    // ---- Brown Instant Cards ----
    if (effectiveCardId === 'BANG') {
      if (!hasUnlimitedBang(ps, bg.useCharacters) && bg.bangsPlayedThisTurn >= modeInfo.maxBangsPerTurn) {
        return {
          ok: false,
          error: `Mỗi lượt chỉ được bắn tối đa ${modeInfo.maxBangsPerTurn} lá BANG! (trừ Volcanic / Willy the Kid).`,
        };
      }
      if (!targetId || targetId === playerId || !targetPs || !targetPs.alive) {
        return { ok: false, error: 'Chọn 1 mục tiêu còn sống để bắn.' };
      }
      const dist = computeEffectiveDistance(aliveOrder, bg.playerStates, playerId, targetId, bg.useCharacters);
      const weaponRange = getWeaponRange(ps);
      if (dist > weaponRange) {
        return {
          ok: false,
          error: `Ngoài tầm bắn! Khoảng cách tới ${getPlayerName(room, targetId)} là ${dist}, tầm súng của bạn là ${weaponRange}.`,
        };
      }

      bg.bangsPlayedThisTurn += 1;
      removeHandCardByUid(ps, cardObj.uid);
      discardCard(room, cardObj);
      const janetTag = cardObj.cardId === 'MISSED' ? ' (nhờ Calamity Janet)' : '';
      const requiredMisses = bg.useCharacters && ps.characterId === 'SLAB_THE_KILLER' ? 2 : 1;
      pushLog(
        room,
        `🔫 ${actorName} bắn BANG!${janetTag} vào ${getPlayerName(room, targetId)}${requiredMisses === 2 ? ' (cần 2 né!)' : ''}!`,
      );
      emitFx(room, 'BANG_SHOT', { fromId: playerId, toId: targetId, cardId: 'BANG' });
      checkSuzyDraw(room, playerId);

      room.phase = BANG_PHASES.BANG_REACT;
      bg.pending = {
        kind: 'DEFEND_BANG',
        responderId: targetId,
        attackerId: playerId,
        sourceCardId: 'BANG',
        requiredMisses,
        remainingMisses: requiredMisses,
        barrelSourcesUsed: [],
      };
      scheduleTimer(room, TIMERS.BANG_REACT, () => handleReact(room, targetId, { action: 'TAKE_HIT' }));
      return { ok: true };
    }

    if (effectiveCardId === 'BEER') {
      if (!canUseBeer(room)) {
        return { ok: false, error: 'Trong Luật Chuẩn, Bia vô hiệu khi bàn chỉ còn 2 người.' };
      }
      if (ps.hp >= ps.maxHp) {
        return { ok: false, error: 'Máu của bạn đang đầy.' };
      }
      removeHandCardByUid(ps, cardObj.uid);
      discardCard(room, cardObj);
      ps.hp = Math.min(ps.maxHp, ps.hp + 1);
      pushLog(room, `🍺 ${actorName} uống Bia hồi +1 Máu (${ps.hp}/${ps.maxHp}).`);
      emitFx(room, 'BANG_HEAL', { playerId, amount: 1 });
      checkSuzyDraw(room, playerId);
      return { ok: true };
    }

    if (effectiveCardId === 'SALOON') {
      removeHandCardByUid(ps, cardObj.uid);
      discardCard(room, cardObj);
      for (const pid of aliveOrder) {
        const pState = bg.playerStates[pid];
        if (pState.hp < pState.maxHp) {
          pState.hp += 1;
          emitFx(room, 'BANG_HEAL', { playerId: pid, amount: 1 });
        }
      }
      pushLog(room, `🍻 ${actorName} mở Quán Rượu (Saloon) — mọi người chưa đầy máu đều hồi +1 Máu!`);
      checkSuzyDraw(room, playerId);
      return { ok: true };
    }

    if (effectiveCardId === 'STAGECOACH') {
      removeHandCardByUid(ps, cardObj.uid);
      discardCard(room, cardObj);
      const drawn = drawCardsToHand(room, playerId, 2);
      pushLog(room, `🐎 ${actorName} dùng Xe Ngựa (Stagecoach) rút ${drawn.length} lá.`);
      return { ok: true };
    }

    if (effectiveCardId === 'WELLS_FARGO') {
      removeHandCardByUid(ps, cardObj.uid);
      discardCard(room, cardObj);
      const drawn = drawCardsToHand(room, playerId, 3);
      pushLog(room, `💰 ${actorName} dùng Wells Fargo rút ${drawn.length} lá.`);
      return { ok: true };
    }

    if (effectiveCardId === 'PANIC') {
      if (!targetId || targetId === playerId || !targetPs || !targetPs.alive) {
        return { ok: false, error: 'Chọn 1 người chơi khác để cướp bài.' };
      }
      const dist = computeEffectiveDistance(aliveOrder, bg.playerStates, playerId, targetId, bg.useCharacters);
      if (dist > 1) {
        return {
          ok: false,
          error: `Hoảng loạn (Panic!) chỉ dùng ở khoảng cách ≤ 1 (khoảng cách hiện tại: ${dist}).`,
        };
      }
      const zone = payload.targetZone === 'equip' ? 'equip' : 'hand';
      const picked = resolveStealOrDiscardTargetCard(room, playerId, targetId, zone, payload.targetEquipUid);
      if (!picked.ok) return picked;

      removeHandCardByUid(ps, cardObj.uid);
      discardCard(room, cardObj);
      ps.hand.push(picked.card);

      const zoneDesc =
        picked.zone === 'equip' ? `trang bị ${BANG_CARDS[picked.card.cardId].name}` : '1 lá trên tay';
      pushLog(room, `🤏 ${actorName} dùng Panic! cướp ${zoneDesc} của ${getPlayerName(room, targetId)}.`);
      emitFx(room, 'BANG_STEAL', { fromId: targetId, toId: playerId, count: 1 });
      checkSuzyDraw(room, targetId);
      checkSuzyDraw(room, playerId);
      return { ok: true };
    }

    if (effectiveCardId === 'CAT_BALOU') {
      if (!targetId || targetId === playerId || !targetPs || !targetPs.alive) {
        return { ok: false, error: 'Chọn 1 người chơi khác để ép bỏ bài.' };
      }
      const zone = payload.targetZone === 'equip' ? 'equip' : 'hand';
      const picked = resolveStealOrDiscardTargetCard(room, playerId, targetId, zone, payload.targetEquipUid);
      if (!picked.ok) return picked;

      removeHandCardByUid(ps, cardObj.uid);
      discardCard(room, cardObj);
      discardCard(room, picked.card);

      const zoneDesc =
        picked.zone === 'equip' ? `trang bị ${BANG_CARDS[picked.card.cardId].name}` : '1 lá trên tay';
      pushLog(room, `💨 ${actorName} dùng Cat Balou ép ${getPlayerName(room, targetId)} bỏ ${zoneDesc}.`);
      emitFx(room, 'BANG_DISCARD', { playerId: targetId, cardId: picked.card.cardId });
      checkSuzyDraw(room, targetId);
      checkSuzyDraw(room, playerId);
      return { ok: true };
    }

    if (effectiveCardId === 'GATLING') {
      removeHandCardByUid(ps, cardObj.uid);
      discardCard(room, cardObj);
      pushLog(room, `🔥 ${actorName} xả Súng máy Gatling vào toàn bộ bàn!`);
      emitFx(room, 'BANG_SHOT', { fromId: playerId, toId: 'ALL', cardId: 'GATLING' });
      checkSuzyDraw(room, playerId);

      const targets = getClockWiseOrderFrom(room, playerId, false);
      bg.multiQueue = targets.map((tId) => ({
        kind: 'DEFEND_BANG',
        responderId: tId,
        attackerId: playerId,
        sourceCardId: 'GATLING',
        requiredMisses: 1,
        remainingMisses: 1,
        barrelSourcesUsed: [],
      }));
      processNextQueueOrResume(room, playerId);
      return { ok: true };
    }

    if (effectiveCardId === 'INDIANS') {
      removeHandCardByUid(ps, cardObj.uid);
      discardCard(room, cardObj);
      pushLog(room, `🏹 ${actorName} gọi Tộc Da Đỏ (Indians!) tấn công toàn bộ bàn!`);
      emitFx(room, 'BANG_SHOT', { fromId: playerId, toId: 'ALL', cardId: 'INDIANS' });
      checkSuzyDraw(room, playerId);

      const targets = getClockWiseOrderFrom(room, playerId, false);
      bg.multiQueue = targets.map((tId) => ({
        kind: 'DEFEND_INDIANS',
        responderId: tId,
        attackerId: playerId,
        sourceCardId: 'INDIANS',
      }));
      processNextQueueOrResume(room, playerId);
      return { ok: true };
    }

    if (effectiveCardId === 'DUEL') {
      if (!targetId || targetId === playerId || !targetPs || !targetPs.alive) {
        return { ok: false, error: 'Chọn 1 đối thủ để Đấu Tay Đôi.' };
      }
      removeHandCardByUid(ps, cardObj.uid);
      discardCard(room, cardObj);
      pushLog(room, `⚔️ ${actorName} thách Đấu Tay Đôi (Duel) với ${getPlayerName(room, targetId)}!`);
      emitFx(room, 'BANG_SHOT', { fromId: playerId, toId: targetId, cardId: 'DUEL' });
      checkSuzyDraw(room, playerId);

      room.phase = BANG_PHASES.BANG_REACT;
      bg.pending = {
        kind: 'DEFEND_DUEL',
        responderId: targetId,
        opponentId: playerId,
        initiatorId: playerId,
        sourceCardId: 'DUEL',
      };
      scheduleTimer(room, TIMERS.BANG_REACT, () => handleReact(room, targetId, { action: 'TAKE_HIT' }));
      return { ok: true };
    }

    if (effectiveCardId === 'GENERAL_STORE') {
      removeHandCardByUid(ps, cardObj.uid);
      discardCard(room, cardObj);
      checkSuzyDraw(room, playerId);

      const order = getClockWiseOrderFrom(room, playerId, true);
      const storeCards = [];
      for (let i = 0; i < order.length; i += 1) {
        const c = drawOneCard(room);
        if (c) storeCards.push(c);
      }
      if (storeCards.length === 0) {
        pushLog(room, `🏪 ${actorName} mở Tiệm Tạp Hóa nhưng bộ bài đã cạn!`);
        return { ok: true };
      }
      pushLog(room, `🏪 ${actorName} mở Tiệm Tạp Hóa — bày ra ${storeCards.length} lá để chia nhau chọn!`);
      bg.multiQueue = order.slice(0, storeCards.length).map((pid) => ({
        kind: 'GENERAL_STORE_PICK',
        responderId: pid,
        initiatorId: playerId,
        storeCards,
      }));
      processNextQueueOrResume(room, playerId);
      return { ok: true };
    }

    return { ok: false, error: 'Không hỗ trợ đánh lá bài này.' };
  }

  function handleSidHeal(room, playerId, payload = {}) {
    const bg = room.bang;
    if (room.phase !== BANG_PHASES.BANG_PLAY || !bg || bg.activeTurnId !== playerId) {
      return { ok: false, error: 'Chỉ dùng được trong lượt của bạn.' };
    }
    const ps = bg.playerStates[playerId];
    if (!bg.useCharacters || !ps || ps.characterId !== 'SID_KETCHUM') {
      return { ok: false, error: 'Chỉ Sid Ketchum mới có kỹ năng bỏ 2 lá hồi 1 Máu.' };
    }
    if (ps.hp >= ps.maxHp) {
      return { ok: false, error: 'Máu của bạn đang đầy.' };
    }
    const uids = Array.isArray(payload.cardUids) ? Array.from(new Set(payload.cardUids)) : [];
    if (uids.length !== 2) {
      return { ok: false, error: 'Chọn đúng 2 lá bài để bỏ và hồi +1 Máu.' };
    }
    for (const uid of uids) {
      if (!ps.hand.some((c) => c.uid === uid)) {
        return { ok: false, error: 'Có lá bài không nằm trên tay bạn.' };
      }
    }
    for (const uid of uids) {
      const removed = removeHandCardByUid(ps, uid);
      discardCard(room, removed);
    }
    ps.hp = Math.min(ps.maxHp, ps.hp + 1);
    pushLog(room, `💉 ${getPlayerName(room, playerId)} (Sid Ketchum) bỏ 2 lá hồi +1 Máu (${ps.hp}/${ps.maxHp}).`);
    emitFx(room, 'BANG_HEAL', { playerId, amount: 1 });
    checkSuzyDraw(room, playerId);
    return { ok: true };
  }

  function handleHouseExchange(room, playerId, payload = {}) {
    const bg = room.bang;
    if (room.phase !== BANG_PHASES.BANG_PLAY || !bg || bg.activeTurnId !== playerId) {
      return { ok: false, error: 'Chỉ dùng được trong lượt của bạn.' };
    }
    const modeInfo = getRuleModeInfo(room);
    if (!modeInfo.houseExchangeEnabled) {
      return { ok: false, error: 'Chỉ chế độ Luật Nhà mới có Đổi bài 2→1.' };
    }
    if (bg.houseExchangeUsed) {
      return { ok: false, error: 'Bạn đã dùng Đổi bài 2→1 trong lượt này rồi.' };
    }
    const ps = bg.playerStates[playerId];
    const uids = Array.isArray(payload.cardUids) ? Array.from(new Set(payload.cardUids)) : [];
    if (uids.length !== 2) {
      return { ok: false, error: 'Chọn đúng 2 lá bài trên tay để đổi lấy 1 lá mới.' };
    }
    for (const uid of uids) {
      if (!ps.hand.some((c) => c.uid === uid)) {
        return { ok: false, error: 'Có lá bài không nằm trên tay bạn.' };
      }
    }
    for (const uid of uids) {
      discardCard(room, removeHandCardByUid(ps, uid));
    }
    bg.houseExchangeUsed = true;
    const drawn = drawCardsToHand(room, playerId, 1);
    pushLog(
      room,
      `♻️ ${getPlayerName(room, playerId)} dùng Luật Nhà Đổi bài 2→1 (rút ${drawn.length} lá mới).`,
    );
    return { ok: true };
  }

  function handleEndTurn(room, playerId, isTimeout = false) {
    const bg = room.bang;
    if (room.phase !== BANG_PHASES.BANG_PLAY || !bg) {
      return { ok: false, error: 'Không phải pha đánh bài.' };
    }
    if (bg.activeTurnId !== playerId) {
      return { ok: false, error: 'Không phải lượt của bạn.' };
    }
    const ps = bg.playerStates[playerId];
    if (ps.hand.length > ps.hp) {
      const excess = ps.hand.length - ps.hp;
      if (isTimeout) {
        for (let i = 0; i < excess; i += 1) {
          discardCard(room, ps.hand.pop());
        }
        pushLog(room, `⌛ Hết giờ lượt — ${getPlayerName(room, playerId)} tự động bỏ ${excess} lá dư.`);
        advanceTurn(room, playerId);
        return { ok: true };
      }
      room.phase = BANG_PHASES.BANG_DISCARD;
      bg.pending = { kind: 'EXCESS_DISCARD', responderId: playerId, discardCount: excess };
      scheduleTimer(room, TIMERS.BANG_DISCARD, () => {
        if (!room.bang || room.phase !== BANG_PHASES.BANG_DISCARD) return;
        const curExcess = Math.max(0, ps.hand.length - ps.hp);
        for (let i = 0; i < curExcess; i += 1) {
          discardCard(room, ps.hand.pop());
        }
        pushLog(room, `⌛ Hết giờ bỏ bài dư — ${getPlayerName(room, playerId)} tự động bỏ ${curExcess} lá.`);
        advanceTurn(room, playerId);
      });
      return { ok: true };
    }

    pushLog(room, `➡️ ${getPlayerName(room, playerId)} kết thúc lượt.`);
    advanceTurn(room, playerId);
    return { ok: true };
  }

  function handleDiscard(room, playerId, payload = {}) {
    const bg = room.bang;
    if (room.phase !== BANG_PHASES.BANG_DISCARD || !bg || !bg.pending) {
      return { ok: false, error: 'Không phải pha bỏ bài dư cuối lượt.' };
    }
    if (bg.pending.responderId !== playerId) {
      return { ok: false, error: 'Không phải lượt bỏ bài của bạn.' };
    }
    const ps = bg.playerStates[playerId];
    const needed = Math.max(0, ps.hand.length - ps.hp);
    const uids = Array.isArray(payload.cardUids) ? Array.from(new Set(payload.cardUids)) : [];
    if (uids.length !== needed) {
      return { ok: false, error: `Cần chọn đúng ${needed} lá bài để bỏ.` };
    }
    for (const uid of uids) {
      if (!ps.hand.some((c) => c.uid === uid)) {
        return { ok: false, error: 'Lá bài không hợp lệ.' };
      }
    }
    for (const uid of uids) {
      const removed = removeHandCardByUid(ps, uid);
      discardCard(room, removed);
    }
    pushLog(room, `🗑️ ${getPlayerName(room, playerId)} bỏ ${needed} lá bài dư cuối lượt.`);
    advanceTurn(room, playerId);
    return { ok: true };
  }

  function isDefensiveCardValidForBang(ps, cardObj, useCharacters) {
    if (!cardObj) return false;
    if (cardObj.cardId === 'MISSED') return true;
    if (cardObj.cardId === 'BANG' && useCharacters && ps.characterId === 'CALAMITY_JANET') return true;
    return false;
  }

  function isBangCardValidForDuelOrIndians(ps, cardObj, useCharacters) {
    if (!cardObj) return false;
    if (cardObj.cardId === 'BANG') return true;
    if (cardObj.cardId === 'MISSED' && useCharacters && ps.characterId === 'CALAMITY_JANET') return true;
    return false;
  }

  function resumeBangDefense(room, pending) {
    const bg = room.bang;
    room.phase = BANG_PHASES.BANG_REACT;
    bg.pending = pending;
    bg._continuation = null;
    scheduleTimer(room, TIMERS.BANG_REACT, () => handleReact(room, pending.responderId, { action: 'TAKE_HIT' }));
  }

  function handleReact(room, playerId, payload = {}) {
    const bg = room.bang;
    if (room.phase !== BANG_PHASES.BANG_REACT || !bg || !bg.pending) {
      return { ok: false, error: 'Không có phản ứng nào đang chờ.' };
    }
    const pending = bg.pending;
    if (pending.responderId !== playerId) {
      return { ok: false, error: 'Không phải lượt phản ứng của bạn.' };
    }

    const ps = bg.playerStates[playerId];
    const pName = getPlayerName(room, playerId);
    const action = payload.action;

    // 1. LUCKY DUKE DRAW PICK
    if (pending.kind === 'LUCKY_DRAW_PICK') {
      const idx = Number(payload.index);
      const cards = pending.luckyCards || [];
      if (!Number.isInteger(idx) || idx < 0 || idx >= cards.length) {
        return { ok: false, error: 'Lựa chọn lá phán xét không hợp lệ.' };
      }
      const chosen = cards[idx];
      for (const c of cards) discardCard(room, c);
      bg.lastDrawCheck = {
        playerId,
        purpose: pending.purpose,
        card: { cardId: chosen.cardId, suit: chosen.suit, rank: chosen.rank },
      };
      emitFx(room, 'BANG_DRAW_VERDICT', {
        playerId,
        purpose: pending.purpose,
        card: bg.lastDrawCheck.card,
      });
      pushLog(
        room,
        `🍀 ${pName} (Lucky Duke) chọn lá phán xét ${BANG_CARDS[chosen.cardId].name} (${chosen.rank}${chosen.suit === 'H' ? '♥' : chosen.suit === 'S' ? '♠' : chosen.suit === 'D' ? '♦' : '♣'}).`,
      );
      const cont = bg._continuation;
      bg._continuation = null;
      if (cont) cont(chosen);
      return { ok: true };
    }

    // 2. SAVE BEER
    if (pending.kind === 'SAVE_BEER') {
      if (action === 'PLAY_BEER') {
        const beerCard = payload.cardUid
          ? ps.hand.find((c) => c.uid === payload.cardUid && c.cardId === 'BEER')
          : ps.hand.find((c) => c.cardId === 'BEER');
        if (!beerCard) {
          return { ok: false, error: 'Bạn không có lá Bia trên tay.' };
        }
        removeHandCardByUid(ps, beerCard.uid);
        discardCard(room, beerCard);
        ps.hp += 1;
        emitFx(room, 'BANG_HEAL', { playerId, amount: 1 });
        pushLog(room, `🍺 ${pName} nốc Bia cứu mạng! (${ps.hp}/${ps.maxHp} Máu)`);
        checkSuzyDraw(room, playerId);

        if (ps.hp <= 0) {
          pending.neededBeers = 1 - ps.hp;
          scheduleTimer(room, TIMERS.BANG_REACT, () => handleReact(room, playerId, { action: 'GIVE_UP' }));
          return { ok: true };
        }
        const cont = bg._continuation;
        bg._continuation = null;
        if (cont) cont(true);
        return { ok: true };
      }
      if (action === 'GIVE_UP') {
        const cont = bg._continuation;
        bg._continuation = null;
        if (cont) cont(false);
        return { ok: true };
      }
      return { ok: false, error: 'Hãy chọn Uống Bia cứu mạng hoặc Chấp nhận gục ngã.' };
    }

    // 3. GENERAL STORE PICK
    if (pending.kind === 'GENERAL_STORE_PICK') {
      const storeCards = pending.storeCards || [];
      const idx = storeCards.findIndex((c) => c.uid === payload.cardUid);
      if (idx === -1) {
        return { ok: false, error: 'Lá bài trong Tiệm Tạp Hóa không hợp lệ.' };
      }
      const chosen = storeCards.splice(idx, 1)[0];
      ps.hand.push(chosen);
      pushLog(room, `🏪 ${pName} chọn lấy ${BANG_CARDS[chosen.cardId].name} từ Tiệm Tạp Hóa.`);
      emitFx(room, 'BANG_DRAW', { toId: playerId, count: 1 });
      processNextQueueOrResume(room, pending.initiatorId || bg.activeTurnId);
      return { ok: true };
    }

    // 4. DEFEND BANG / GATLING
    if (pending.kind === 'DEFEND_BANG') {
      if (action === 'USE_BARREL') {
        const used = pending.barrelSourcesUsed || [];
        let sourceKey = null;
        let purpose = null;
        if (bg.useCharacters && ps.characterId === 'JOURDONNAIS' && !used.includes('INNATE')) {
          sourceKey = 'INNATE';
          purpose = 'BARREL_INNATE';
        } else if (ps.equipment.some((c) => c.cardId === 'BARREL') && !used.includes('EQUIP')) {
          sourceKey = 'EQUIP';
          purpose = 'BARREL_EQUIP';
        }
        if (!sourceKey) {
          return { ok: false, error: 'Bạn không còn Thùng Rượu khả dụng cho phát bắn này.' };
        }
        used.push(sourceKey);
        pending.barrelSourcesUsed = used;

        performDrawCheck(room, playerId, purpose, pending, (verdict) => {
          if (isHeart(verdict)) {
            pending.remainingMisses -= 1;
            pushLog(room, `🛢️ ${pName} lật Thùng Rượu ra ♥ — né được 1 phát đạn!`);
            emitFx(room, 'BANG_MISSED', { playerId, via: 'BARREL' });
            if (pending.remainingMisses <= 0) {
              processNextQueueOrResume(room, bg.activeTurnId);
              return;
            }
          } else {
            pushLog(room, `🛢️ ${pName} lật Thùng Rượu không ra ♥.`);
          }
          resumeBangDefense(room, pending);
        });
        return { ok: true };
      }

      if (action === 'PLAY_CARD') {
        const cardObj = ps.hand.find((c) => c.uid === payload.cardUid);
        if (!isDefensiveCardValidForBang(ps, cardObj, bg.useCharacters)) {
          return { ok: false, error: 'Hãy chọn lá Trượt (Missed!) để né đạn.' };
        }
        removeHandCardByUid(ps, cardObj.uid);
        discardCard(room, cardObj);
        pending.remainingMisses -= 1;
        const janetTag = cardObj.cardId === 'BANG' ? ' (nhờ Calamity Janet)' : '';
        pushLog(room, `💨 ${pName} đánh Trượt${janetTag} né phát đạn!`);
        emitFx(room, 'BANG_MISSED', { playerId, via: 'MISSED' });
        checkSuzyDraw(room, playerId);

        if (pending.remainingMisses <= 0) {
          processNextQueueOrResume(room, bg.activeTurnId);
        } else {
          scheduleTimer(room, TIMERS.BANG_REACT, () => handleReact(room, playerId, { action: 'TAKE_HIT' }));
        }
        return { ok: true };
      }

      if (action === 'TAKE_HIT') {
        applyDamage(room, playerId, 1, pending.attackerId, () => {
          processNextQueueOrResume(room, bg.activeTurnId);
        });
        return { ok: true };
      }

      return { ok: false, error: 'Hành động phòng thủ không hợp lệ.' };
    }

    // 5. DEFEND INDIANS!
    if (pending.kind === 'DEFEND_INDIANS') {
      if (action === 'PLAY_CARD') {
        const cardObj = ps.hand.find((c) => c.uid === payload.cardUid);
        if (!isBangCardValidForDuelOrIndians(ps, cardObj, bg.useCharacters)) {
          return { ok: false, error: 'Phải đánh ra 1 lá BANG! để đẩy lùi Tộc Da Đỏ.' };
        }
        removeHandCardByUid(ps, cardObj.uid);
        discardCard(room, cardObj);
        const janetTag = cardObj.cardId === 'MISSED' ? ' (nhờ Calamity Janet)' : '';
        pushLog(room, `🏹 ${pName} đánh BANG!${janetTag} đẩy lùi Tộc Da Đỏ!`);
        emitFx(room, 'BANG_MISSED', { playerId, via: 'BANG' });
        checkSuzyDraw(room, playerId);
        processNextQueueOrResume(room, bg.activeTurnId);
        return { ok: true };
      }
      if (action === 'TAKE_HIT') {
        applyDamage(room, playerId, 1, pending.attackerId, () => {
          processNextQueueOrResume(room, bg.activeTurnId);
        });
        return { ok: true };
      }
      return { ok: false, error: 'Hành động đối phó Tộc Da Đỏ không hợp lệ.' };
    }

    // 6. DEFEND DUEL
    if (pending.kind === 'DEFEND_DUEL') {
      if (action === 'PLAY_CARD') {
        const cardObj = ps.hand.find((c) => c.uid === payload.cardUid);
        if (!isBangCardValidForDuelOrIndians(ps, cardObj, bg.useCharacters)) {
          return { ok: false, error: 'Phải đánh 1 lá BANG! để tiếp tục Đấu Tay Đôi.' };
        }
        removeHandCardByUid(ps, cardObj.uid);
        discardCard(room, cardObj);
        const janetTag = cardObj.cardId === 'MISSED' ? ' (nhờ Calamity Janet)' : '';
        pushLog(room, `⚔️ ${pName} đáp trả BANG!${janetTag} trong Đấu Tay Đôi!`);
        emitFx(room, 'BANG_SHOT', { fromId: playerId, toId: pending.opponentId, cardId: 'DUEL' });
        checkSuzyDraw(room, playerId);

        const nextResponder = pending.opponentId;
        pending.opponentId = playerId;
        pending.responderId = nextResponder;
        scheduleTimer(room, TIMERS.BANG_REACT, () => handleReact(room, nextResponder, { action: 'TAKE_HIT' }));
        return { ok: true };
      }
      if (action === 'TAKE_HIT') {
        const winnerOfDuel = pending.opponentId;
        pushLog(room, `⚔️ ${pName} hết BANG! — thua Đấu Tay Đôi trước ${getPlayerName(room, winnerOfDuel)}!`);
        applyDamage(room, playerId, 1, winnerOfDuel, () => {
          processNextQueueOrResume(room, pending.initiatorId || bg.activeTurnId);
        });
        return { ok: true };
      }
      return { ok: false, error: 'Hành động Đấu Tay Đôi không hợp lệ.' };
    }

    return { ok: false, error: 'Trạng thái phản ứng không xác định.' };
  }

  function handleChat(room, playerId, rawText) {
    const bg = room.bang;
    if (!bg || room.phase === BANG_PHASES.LOBBY) {
      return { ok: false, error: 'Chỉ chat trong ván đấu.' };
    }
    const text = String(rawText || '').trim().slice(0, 260);
    if (!text) return { ok: false, error: 'Tin nhắn trống.' };

    const msg = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      playerId,
      name: getPlayerName(room, playerId),
      text,
      ts: Date.now(),
    };
    bg.chat.push(msg);
    if (bg.chat.length > 80) bg.chat.shift();
    emitFx(room, 'BANG_CHAT_BUBBLE', { playerId, text });
    return { ok: true };
  }

  function handleSeatReact(room, playerId, targetId, reaction) {
    const bg = room.bang;
    if (!bg || room.phase === BANG_PHASES.LOBBY || room.phase === BANG_PHASES.GAME_OVER) {
      return { ok: false, error: 'Chỉ thả biểu cảm trong ván đấu.' };
    }
    const actorPs = bg.playerStates[playerId];
    if (!actorPs || !actorPs.alive) {
      return { ok: false, error: 'Người đã bị loại không thể thả biểu cảm ghế.' };
    }
    if (!targetId || targetId === playerId || !bg.playerStates[targetId]) {
      return { ok: false, error: 'Mục tiêu biểu cảm không hợp lệ.' };
    }
    if (!['TRUST', 'SUSPECT', 'SHOOT'].includes(reaction)) {
      return { ok: false, error: 'Biểu cảm không hợp lệ.' };
    }
    const now = Date.now();
    const last = bg.reactionCooldowns[playerId] || 0;
    if (now - last < REACTION_COOLDOWN_MS) {
      return { ok: false, error: 'Chờ 2 giây giữa các lần thả biểu cảm.' };
    }
    bg.reactionCooldowns[playerId] = now;
    emitFx(room, 'SEAT_REACTION', { fromId: playerId, toId: targetId, reaction });
    return { ok: true };
  }

  // ---- Sanitization ----

  function buildLobbyConfigView(room) {
    const cfg = room.bangConfig || createDefaultBangConfig();
    const modeInfo = BANG_RULE_MODES[cfg.ruleMode] || BANG_RULE_MODES.classic;
    return {
      ruleMode: cfg.ruleMode,
      useCharacters: Boolean(cfg.useCharacters),
      turnTimeSec: cfg.turnTimeSec,
      ruleModeInfo: modeInfo,
      roleDistribution: BANG_ROLE_DISTRIBUTION[room.players.length] || null,
    };
  }

  function sanitizePending(room, viewerPlayerId) {
    const bg = room.bang;
    if (!bg || !bg.pending) return null;
    const p = bg.pending;
    const isResponder = p.responderId === viewerPlayerId;

    const base = {
      kind: p.kind,
      responderId: p.responderId,
      attackerId: p.attackerId || null,
      opponentId: p.opponentId || null,
      initiatorId: p.initiatorId || null,
      sourceCardId: p.sourceCardId || null,
      requiredMisses: p.requiredMisses || null,
      remainingMisses: p.remainingMisses || null,
      neededBeers: p.neededBeers || null,
      purpose: p.purpose || null,
      drawCount: p.drawCount || null,
      topDiscard: p.topDiscard || null,
      barrelSourcesUsed: p.barrelSourcesUsed || [],
    };

    if (p.kind === 'KIT_CARLSON_PICK') {
      base.kitCards = isResponder ? (p.kitCards || []).map((c) => ({ ...c })) : [];
    }
    if (p.kind === 'GENERAL_STORE_PICK') {
      base.storeCards = (p.storeCards || []).map((c) => ({ ...c }));
    }
    if (p.kind === 'LUCKY_DRAW_PICK') {
      base.luckyCards = (p.luckyCards || []).map((c) => ({ ...c }));
    }
    return base;
  }

  function sanitizeStateForPlayer(room, viewerPlayerId) {
    const bg = room.bang;
    const cfg = room.bangConfig || createDefaultBangConfig();
    const modeInfo = BANG_RULE_MODES[cfg.ruleMode] || BANG_RULE_MODES.classic;

    if (!bg || room.phase === BANG_PHASES.LOBBY || !bg.playerStates) {
      return {
        gameType: 'bang',
        code: room.code,
        hostId: room.hostId,
        myPlayerId: viewerPlayerId,
        phase: room.phase,
        config: buildLobbyConfigView(room),
        players: room.players.map((p) => ({
          id: p.id,
          name: p.name,
          alive: true,
          connected: p.connected,
          isHost: p.id === room.hostId,
          isSelf: p.id === viewerPlayerId,
        })),
        logs: [],
        fxEvents: snapshotFxEvents(bg),
        serverNow: Date.now(),
      };
    }

    const aliveOrder = getAliveOrder(room);
    const viewerPs = bg.playerStates[viewerPlayerId];
    const isGameOver = room.phase === BANG_PHASES.GAME_OVER;

    const effectiveDistances = {};
    for (const pid of bg.seatOrder) {
      if (bg.playerStates[pid]?.alive && viewerPs?.alive) {
        effectiveDistances[pid] = computeEffectiveDistance(
          aliveOrder,
          bg.playerStates,
          viewerPlayerId,
          pid,
          bg.useCharacters,
        );
      } else {
        effectiveDistances[pid] = null;
      }
    }

    const players = room.players.map((p) => {
      const ps = bg.playerStates[p.id];
      const isSelf = p.id === viewerPlayerId;
      const revealRole = isSelf || ps.role === 'SHERIFF' || !ps.alive || isGameOver;
      const weapon = ps.equipment.find((c) => BANG_CARDS[c.cardId]?.isWeapon) || null;
      return {
        id: p.id,
        name: p.name,
        alive: ps.alive,
        connected: p.connected,
        isHost: p.id === room.hostId,
        isSelf,
        role: revealRole ? ps.role : null,
        characterId: ps.characterId,
        charConfirmed: ps.charConfirmed,
        hp: ps.hp,
        maxHp: ps.maxHp,
        handCount: ps.hand.length,
        hand: isSelf ? ps.hand.map((c) => ({ ...c })) : [],
        equipment: ps.equipment.map((c) => ({ ...c })),
        weaponRange: getWeaponRange(ps),
        weaponCardId: weapon ? weapon.cardId : null,
        distanceFromMe: effectiveDistances[p.id],
      };
    });

    const topDiscard =
      bg.discardPile.length > 0 ? { ...bg.discardPile[bg.discardPile.length - 1] } : null;

    return {
      gameType: 'bang',
      code: room.code,
      hostId: room.hostId,
      myPlayerId: viewerPlayerId,
      phase: room.phase,
      config: buildLobbyConfigView(room),
      players,
      myCharChoices:
        room.phase === BANG_PHASES.BANG_CHAR_SELECT && viewerPs && !viewerPs.charConfirmed
          ? viewerPs.charChoices.slice()
          : [],
      sheriffId: bg.sheriffId,
      activeTurnId: bg.activeTurnId,
      turnNumber: bg.turnNumber,
      useCharacters: bg.useCharacters,
      ruleMode: bg.ruleMode,
      ruleModeInfo: modeInfo,
      deckCount: bg.deck.length,
      discardCount: bg.discardPile.length,
      topDiscard,
      lastDrawCheck: bg.lastDrawCheck,
      bangsPlayedThisTurn: bg.bangsPlayedThisTurn,
      maxBangsPerTurn: hasUnlimitedBang(viewerPs, bg.useCharacters) ? 999 : modeInfo.maxBangsPerTurn,
      hasUnlimitedBang: hasUnlimitedBang(viewerPs, bg.useCharacters),
      houseExchangeUsed: bg.houseExchangeUsed,
      pending: sanitizePending(room, viewerPlayerId),
      multiQueueCount: bg.multiQueue.length,
      winnerTeam: bg.winnerTeam,
      winnerIds: bg.winnerIds,
      winReason: bg.winReason,
      chat: bg.chat.slice(-40),
      logs: room.logs.slice(0, 40),
      fxEvents: snapshotFxEvents(bg),
      timerEndsAt: bg.timerEndsAt,
      serverNow: Date.now(),
    };
  }

  return {
    destroyRoom,
    syncConfigForPlayerCount,
    updateConfig,
    startGame,
    restartToLobby,
    handlePickCharacter,
    handleDrawChoice,
    handlePlayCard,
    handleSidHeal,
    handleHouseExchange,
    handleEndTurn,
    handleDiscard,
    handleReact,
    handleChat,
    handleSeatReact,
    buildLobbyConfigView,
    sanitizeStateForPlayer,
  };
}

module.exports = { createBangEngine };
