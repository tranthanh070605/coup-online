'use strict';

const {
  KOT_LIMITS,
  KOT_MODES,
  KOT_PHASES,
  KOT_DICE_FACES,
  KOT_REACTIONS,
  KOT_REACTION_COOLDOWN_MS,
  STARTING_ENERGY_BY_SEAT,
  KOT_MONSTERS,
  KOT_MONSTER_LIST,
  KOT_CARDS,
  KOT_CARD_LIST,
  getScalingRules,
  createDefaultKotConfig,
  normalizeKotConfig,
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

function shuffleArray(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function createKotEngine(onStateChange = () => {}, timersOverride = {}) {
  const timers = {
    FIRST_PLAYER_PICK:
      timersOverride.FIRST_PLAYER_PICK ??
      timersOverride.firstPlayerPickMs ??
      90000,
    FIRST_PLAYER_RESULT:
      timersOverride.FIRST_PLAYER_RESULT ??
      timersOverride.firstPlayerResultMs ??
      FIRST_PLAYER_TIMERS_MS.RESULT,
  };
  const customDiceRoller =
    typeof timersOverride.diceRoller === 'function' ? timersOverride.diceRoller : null;

  function clearTimer(room) {
    if (room && room._kotTimer) {
      clearTimeout(room._kotTimer);
      room._kotTimer = null;
    }
    if (room && room.kot) {
      room.kot.phaseDeadlineAt = null;
    }
  }

  function scheduleTimer(room, ms, fn) {
    clearTimer(room);
    if (!Number.isFinite(ms) || ms <= 0) return;
    if (room.kot) {
      room.kot.phaseDeadlineAt = Date.now() + ms;
    }
    const expectedStep = room.kot ? room.kot.stepId : 0;
    room._kotTimer = setTimeout(() => {
      room._kotTimer = null;
      if (!room.kot || room.kot.stepId !== expectedStep) return;
      fn();
      onStateChange(room);
    }, ms);
  }

  function bumpStep(room) {
    if (!room.kot) return;
    room.kot.stepId += 1;
  }

  function getRoomPlayer(room, playerId) {
    return room.players.find((p) => p.id === playerId) || null;
  }

  function getPlayerState(room, playerId) {
    return room.kot && room.kot.playerState ? room.kot.playerState[playerId] || null : null;
  }

  function getCurrentPlayerId(room) {
    const kot = room.kot;
    if (!kot || !Array.isArray(kot.turnOrder) || kot.turnOrder.length === 0) return null;
    return kot.turnOrder[kot.currentTurnIndex] || null;
  }

  function getAliveIds(room) {
    const kot = room.kot;
    if (!kot) return [];
    return kot.turnOrder.filter((id) => kot.playerState[id] && kot.playerState[id].alive);
  }

  function getScaling(room) {
    const kot = room.kot;
    const aliveCount = getAliveIds(room).length || (kot ? kot.totalPlayers : room.players.length);
    return getScalingRules({
      totalPlayers: kot ? kot.totalPlayers : room.players.length,
      aliveCount,
      gameMode: kot ? kot.config.gameMode : KOT_MODES.CLASSIC,
    });
  }

  function getTokyoZone(kot, playerId) {
    if (!kot || !kot.tokyo) return null;
    if (kot.tokyo.CITY === playerId) return 'CITY';
    if (kot.tokyo.BAY === playerId) return 'BAY';
    return null;
  }

  function hasKeep(ps, cardId) {
    return Boolean(ps && Array.isArray(ps.keepCards) && ps.keepCards.includes(cardId));
  }

  function getEffectiveCardCost(kot, ps, card) {
    let cost = card.cost;
    if (hasKeep(ps, 'ALIEN_METABOLISM')) {
      cost -= 1;
    }
    if (kot.config.monsterPowers && ps && ps.monsterId === 'ALIENOID' && card.cost >= 5) {
      cost -= 1;
    }
    return Math.max(1, cost);
  }

  function pushFx(room, type, payload = {}) {
    pushFxEvent(room, type, payload, {
      maxSize: 24,
      seqKey: '_kotFxSeq',
      listKey: '_kotFxEvents',
    });
  }

  function addLog(room, text, type = 'info') {
    if (!room.kot) return;
    room.kot.logs.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ts: Date.now(),
      text,
      type,
    });
    if (room.kot.logs.length > 120) {
      room.kot.logs.length = 120;
    }
  }

  function playerLabel(room, playerId) {
    const p = getRoomPlayer(room, playerId);
    const ps = getPlayerState(room, playerId);
    const m = ps && ps.monsterId ? KOT_MONSTERS[ps.monsterId] : null;
    if (p && m) return `${p.name} (${m.name})`;
    return p ? p.name : 'Quái thú';
  }

  function rollFaces(count) {
    if (customDiceRoller) {
      const result = customDiceRoller(count);
      if (Array.isArray(result) && result.length >= count) {
        return result.slice(0, count).map((f) => (KOT_DICE_FACES.includes(f) ? f : '1'));
      }
    }
    const out = [];
    for (let i = 0; i < count; i += 1) {
      out.push(KOT_DICE_FACES[Math.floor(Math.random() * KOT_DICE_FACES.length)]);
    }
    return out;
  }

  function drawCardFromDeck(kot) {
    if (kot.deck.length === 0 && kot.discardPile.length > 0) {
      kot.deck = shuffleArray(kot.discardPile);
      kot.discardPile = [];
    }
    return kot.deck.shift() || null;
  }

  function refillShop(kot, targetSize) {
    while (kot.shop.length < targetSize) {
      const next = drawCardFromDeck(kot);
      if (!next) break;
      kot.shop.push(next);
    }
  }

  function computeRankings(room) {
    const kot = room.kot;
    return kot.turnOrder
      .map((id) => {
        const rp = getRoomPlayer(room, id);
        const ps = kot.playerState[id];
        return {
          id,
          name: rp ? rp.name : id,
          monsterId: ps.monsterId,
          alive: ps.alive,
          stars: ps.stars,
          hp: ps.hp,
          maxHp: ps.maxHp,
          energy: ps.energy,
          kills: ps.kills,
          knockoutsTaken: ps.knockoutsTaken,
        };
      })
      .sort((a, b) => {
        if (a.id === kot.winnerId) return -1;
        if (b.id === kot.winnerId) return 1;
        if (a.alive !== b.alive) return a.alive ? -1 : 1;
        if (b.stars !== a.stars) return b.stars - a.stars;
        if (b.hp !== a.hp) return b.hp - a.hp;
        return b.kills - a.kills;
      });
  }

  function checkWin(room) {
    const kot = room.kot;
    if (!kot || room.phase === KOT_PHASES.GAME_OVER) return true;
    const scaling = getScaling(room);
    const aliveIds = getAliveIds(room);

    let winnerId = null;
    let winReason = null;

    if (kot.config.gameMode === KOT_MODES.CLASSIC && aliveIds.length === 1) {
      winnerId = aliveIds[0];
      winReason = 'LAST_STANDING';
    } else {
      const currentId = getCurrentPlayerId(room);
      const candidates = aliveIds
        .map((id) => kot.playerState[id])
        .filter((ps) => ps && ps.stars >= scaling.winStars);

      if (candidates.length > 0) {
        candidates.sort((a, b) => {
          if (b.stars !== a.stars) return b.stars - a.stars;
          if (a.id === currentId) return -1;
          if (b.id === currentId) return 1;
          return 0;
        });
        winnerId = candidates[0].id;
        winReason = 'STARS';
      }
    }

    if (!winnerId) return false;

    clearTimer(room);
    bumpStep(room);
    kot.winnerId = winnerId;
    kot.winReason = winReason;
    kot.pendingAttack = null;
    kot.pendingYields = [];
    kot.rankings = computeRankings(room);
    room.phase = KOT_PHASES.GAME_OVER;

    const winnerPs = kot.playerState[winnerId];
    if (winReason === 'LAST_STANDING') {
      addLog(room, `🏆 ${playerLabel(room, winnerId)} là Quái thú sống sót cuối cùng và lên ngôi Vua Tokyo!`, 'success');
    } else {
      addLog(
        room,
        `🏆 ${playerLabel(room, winnerId)} chạm mốc ${winnerPs.stars}⭐/${scaling.winStars}⭐ và chiến thắng!`,
        'success',
      );
    }
    return true;
  }

  function closeBayIfNeeded(room) {
    const kot = room.kot;
    const scaling = getScaling(room);
    if (!scaling.bayOpen && kot.tokyo.BAY) {
      const occupantId = kot.tokyo.BAY;
      kot.tokyo.BAY = null;
      const occ = getPlayerState(room, occupantId);
      if (occ) {
        occ.tokyoSurviveTicks = 0;
        occ.tokyoCycleVp = 0;
      }
      pushFx(room, 'TOKYO_YIELD', { playerId: occupantId, zone: 'BAY', forcedClose: true });
      addLog(
        room,
        `🌊 Sĩ số còn ${scaling.aliveCount} người — Vịnh Tokyo (Bay) đóng lại, ${playerLabel(room, occupantId)} rút ra ngoài an toàn.`,
        'info',
      );
    }
  }

  function enterTokyo(room, ps, zone) {
    const kot = room.kot;
    const scaling = getScaling(room);
    kot.tokyo[zone] = ps.id;
    ps.tokyoSurviveTicks = 0;
    ps.tokyoCycleVp = 0;

    let gainedVp = 0;
    if (!scaling.tickVpEnabled || !ps.enteredTokyoThisCycle) {
      gainedVp = 1;
      ps.stars += 1;
      ps.enteredTokyoThisCycle = true;
    }

    let gainedEnergy = 0;
    if (kot.config.monsterPowers && ps.monsterId === 'THE_KING' && !ps.theKingBonusUsedCycle) {
      gainedEnergy = 1;
      ps.energy += 1;
      ps.theKingBonusUsedCycle = true;
    }

    pushFx(room, 'TOKYO_ENTER', {
      playerId: ps.id,
      zone,
      vp: gainedVp,
      energy: gainedEnergy,
    });
    const zoneLabel = zone === 'CITY' ? 'Tokyo City' : 'Tokyo Bay';
    const extras = [
      gainedVp > 0 ? `+${gainedVp}⭐` : null,
      gainedEnergy > 0 ? `+${gainedEnergy}⚡ (Đại Đế)` : null,
    ].filter(Boolean);
    addLog(
      room,
      `🏙️ ${playerLabel(room, ps.id)} tiến vào ${zoneLabel}${extras.length ? ` (${extras.join(', ')})` : ''}!`,
      'success',
    );
  }

  function healPlayer(room, ps, amount, sourceLabel = '') {
    if (!ps || !ps.alive || amount <= 0) return 0;
    const before = ps.hp;
    ps.hp = Math.min(ps.maxHp, ps.hp + amount);
    const actual = ps.hp - before;
    if (actual > 0) {
      pushFx(room, 'HEAL', { playerId: ps.id, amount: actual, source: sourceLabel });
    }
    return actual;
  }

  function applyDamage(room, attacker, target, rawAmount, { isSelf = false, isReflect = false, deferCloseBay = false, sourceLabel = '' } = {}) {
    const kot = room.kot;
    if (!target || !target.alive || rawAmount <= 0) {
      return { dealt: 0, knockedOut: false };
    }
    if (target.justRespawnedThisTurn && !isSelf) {
      return { dealt: 0, knockedOut: false };
    }

    let amount = rawAmount;
    if (!isSelf && amount === 1 && hasKeep(target, 'ARMOR_PLATING')) {
      addLog(room, `🛡️ ${playerLabel(room, target.id)} dùng Giáp Thép Dày chặn đòn 1 sát thương!`, 'info');
      return { dealt: 0, knockedOut: false };
    }

    if (
      !isSelf &&
      attacker &&
      attacker.id !== target.id &&
      amount >= 3 &&
      kot.config.monsterPowers &&
      target.monsterId === 'MEKA_DRAGON' &&
      !target.mekaShieldUsedCycle
    ) {
      amount -= 1;
      target.mekaShieldUsedCycle = true;
      addLog(room, `🤖 ${playerLabel(room, target.id)} kích hoạt Giáp Titan, giảm 1 sát thương!`, 'info');
    }

    if (amount <= 0) {
      return { dealt: 0, knockedOut: false };
    }

    const wasInTokyo = getTokyoZone(kot, target.id);
    const prevStars = target.stars;

    target.hp -= amount;
    if (attacker && attacker.id !== target.id && !isSelf) {
      attacker.dealtDamageThisTurn = true;
    }

    pushFx(room, 'CLAW_ATTACK', {
      fromId: attacker ? attacker.id : target.id,
      toId: target.id,
      damage: amount,
      isSelf,
      isReflect,
      source: sourceLabel,
    });

    if (attacker && attacker.id !== target.id && !isSelf && !isReflect && hasKeep(target, 'SPIKED_TAIL')) {
      addLog(room, `🦂 Đuôi Gai của ${playerLabel(room, target.id)} phản lại 1 sát thương lên ${playerLabel(room, attacker.id)}!`, 'warn');
      applyDamage(room, target, attacker, 1, { isReflect: true, sourceLabel: 'SPIKED_TAIL' });
    }

    let knockedOut = false;
    if (target.hp <= 0) {
      knockedOut = true;
      if (wasInTokyo) {
        kot.tokyo[wasInTokyo] = null;
        target.tokyoSurviveTicks = 0;
        target.tokyoCycleVp = 0;
      }

      if (kot.config.gameMode === KOT_MODES.CLASSIC) {
        target.hp = 0;
        target.alive = false;
        const rp = getRoomPlayer(room, target.id);
        if (rp) rp.alive = false;
        kot.eliminations += 1;
        if (attacker && attacker.id !== target.id && !isSelf) {
          attacker.kills += 1;
        }
        pushFx(room, 'KNOCKOUT', { playerId: target.id, killerId: attacker ? attacker.id : null });
        addLog(room, `💀 ${playerLabel(room, target.id)} đã bị hạ gục và rời cuộc chơi!`, 'danger');
        if (!deferCloseBay) {
          closeBayIfNeeded(room);
        }
      } else {
        const lostStars = Math.min(2, target.stars);
        target.stars = Math.max(0, target.stars - 2);
        target.hp = Math.min(target.maxHp, 6);
        target.justRespawnedThisTurn = true;
        target.knockoutsTaken += 1;
        pushFx(room, 'RESPAWN', {
          playerId: target.id,
          lostStars,
          newHp: target.hp,
        });
        addLog(
          room,
          `♻️ ${playerLabel(room, target.id)} tụt 0❤️! Rời Tokyo, mất ${lostStars}⭐ và hồi sinh ngoài rìa với ${target.hp}❤️.`,
          'warn',
        );

        if (attacker && attacker.id !== target.id && !isSelf && (wasInTokyo || prevStars >= 4)) {
          attacker.stars += 2;
          attacker.energy += 2;
          attacker.kills += 1;
          pushFx(room, 'BOUNTY', {
            playerId: attacker.id,
            victimId: target.id,
            vp: 2,
            energy: 2,
          });
          addLog(
            room,
            `🎯 Tiền thưởng hạ gục! ${playerLabel(room, attacker.id)} nhận +2⭐ và +2⚡!`,
            'success',
          );
        }
      }
    }

    return { dealt: amount, knockedOut, wasInTokyo };
  }

  function advanceToNextAliveTurn(room) {
    const kot = room.kot;
    const total = kot.turnOrder.length;
    for (let step = 1; step <= total; step += 1) {
      const nextIdx = (kot.currentTurnIndex + step) % total;
      const nextId = kot.turnOrder[nextIdx];
      if (kot.playerState[nextId] && kot.playerState[nextId].alive) {
        kot.currentTurnIndex = nextIdx;
        beginTurn(room);
        return;
      }
    }
    checkWin(room);
  }

  function finishTurnAndAdvance(room, activePs, { skipEndHooks = false } = {}) {
    const kot = room.kot;
    const scaling = getScaling(room);

    if (!skipEndHooks && activePs && activePs.alive) {
      if (hasKeep(activePs, 'HERBIVORE') && !activePs.dealtDamageThisTurn) {
        activePs.stars += 1;
        pushFx(room, 'VP_GAIN', { playerId: activePs.id, amount: 1, source: 'HERBIVORE' });
        addLog(room, `🌿 ${playerLabel(room, activePs.id)} ăn chay cuối lượt: +1⭐.`, 'success');
      }
      if (hasKeep(activePs, 'ENERGY_HOARDER') && activePs.energy >= 6) {
        const bonus = Math.floor(activePs.energy / 6);
        activePs.stars += bonus;
        pushFx(room, 'VP_GAIN', { playerId: activePs.id, amount: bonus, source: 'ENERGY_HOARDER' });
        addLog(room, `🔋 ${playerLabel(room, activePs.id)} tích trữ năng lượng: +${bonus}⭐.`, 'success');
      }
      if (hasKeep(activePs, 'SOLAR_POWERED') && activePs.energy === 0) {
        activePs.energy += 1;
        pushFx(room, 'ENERGY_GAIN', { playerId: activePs.id, amount: 1, source: 'SOLAR_POWERED' });
        addLog(room, `☀️ ${playerLabel(room, activePs.id)} kích hoạt Năng Lượng Mặt Trời: +1⚡.`, 'info');
      }
      if (kot.config.monsterPowers && activePs.monsterId === 'GIGAZAUR' && activePs.energy === 0) {
        activePs.energy += 1;
        pushFx(room, 'ENERGY_GAIN', { playerId: activePs.id, amount: 1, source: 'GIGAZAUR' });
        addLog(room, `🔋 ${playerLabel(room, activePs.id)} kích hoạt Pin Sinh Học: +1⚡.`, 'info');
      }
    }

    if (checkWin(room)) return;

    if (scaling.tickVpEnabled) {
      for (const zone of ['CITY', 'BAY']) {
        const occId = kot.tokyo[zone];
        if (!occId || occId === (activePs && activePs.id)) continue;
        const occ = kot.playerState[occId];
        if (!occ || !occ.alive) continue;
        occ.tokyoSurviveTicks += 1;
        if (occ.tokyoSurviveTicks % 2 === 0 && occ.tokyoCycleVp < 3) {
          occ.tokyoCycleVp += 1;
          occ.stars += 1;
          pushFx(room, 'VP_GAIN', { playerId: occ.id, amount: 1, source: 'TICK_VP', zone });
          let extraMsg = '';
          if (hasKeep(occ, 'URBAVORE')) {
            occ.energy += 1;
            pushFx(room, 'ENERGY_GAIN', { playerId: occ.id, amount: 1, source: 'URBAVORE' });
            extraMsg = ' & +1⚡ (Thôn Tính Đô Thị)';
          }
          addLog(
            room,
            `🏙️ Tick giữ ${zone === 'CITY' ? 'City' : 'Bay'}: ${playerLabel(room, occ.id)} nhận +1⭐ (${occ.tokyoCycleVp}/3 vòng)${extraMsg}!`,
            'success',
          );
        }
      }
      if (checkWin(room)) return;
    }

    advanceToNextAliveTurn(room);
  }

  function beginTurn(room) {
    const kot = room.kot;
    if (!kot) return;

    for (const id of kot.turnOrder) {
      if (kot.playerState[id]) {
        kot.playerState[id].justRespawnedThisTurn = false;
      }
    }

    let currentId = getCurrentPlayerId(room);
    let ps = currentId ? kot.playerState[currentId] : null;
    if (!ps || !ps.alive) {
      advanceToNextAliveTurn(room);
      return;
    }

    kot.turnNumber += 1;
    ps.dealtDamageThisTurn = false;
    ps.plotTwistUsedThisTurn = false;
    ps.pandakaiUsedThisTurn = false;
    ps.mekaShieldUsedCycle = false;
    ps.enteredTokyoThisCycle = false;
    ps.theKingBonusUsedCycle = false;
    ps.tokyoSurviveTicks = 0;
    ps.tokyoCycleVp = 0;

    const scaling = getScaling(room);
    const zone = getTokyoZone(kot, ps.id);
    if (zone && !scaling.tickVpEnabled) {
      let bonus = 2;
      const hasUrb = hasKeep(ps, 'URBAVORE');
      if (hasUrb) bonus += 1;
      ps.stars += bonus;
      pushFx(room, 'VP_GAIN', { playerId: ps.id, amount: bonus, source: 'TOKYO_HOLD', zone });
      addLog(
        room,
        `⭐ Đầu lượt trong ${zone === 'CITY' ? 'City' : 'Bay'}: ${playerLabel(room, ps.id)} nhận +${bonus}⭐${hasUrb ? ' (gồm +1⭐ Thôn Tính Đô Thị)' : ''}!`,
        'success',
      );
      if (checkWin(room)) return;
    }

    kot.rollsUsed = 0;
    kot.maxRolls = 3 + (hasKeep(ps, 'GIANT_BRAIN') ? 1 : 0);
    kot.diceCount = 6 + (hasKeep(ps, 'EXTRA_HEAD') ? 1 : 0);
    kot.dice = [];
    kot.pendingAttack = null;
    kot.pendingYields = [];
    kot.vacatedZones = [];
    bumpStep(room);
    room.phase = KOT_PHASES.ROLL;
    addLog(room, `🎲 Lượt ${kot.turnNumber}: Tới lượt của ${playerLabel(room, ps.id)}.`, 'info');
  }

  function resolveTokyoStrike(room, attackerId, zones, damage) {
    const kot = room.kot;
    const attacker = getPlayerState(room, attackerId);
    kot.pendingAttack = null;
    kot.pendingYields = [];
    kot.vacatedZones = [];

    const uniqueZones = Array.from(new Set(zones)).filter((z) => z === 'CITY' || z === 'BAY');
    const targets = uniqueZones
      .map((zone) => ({ zone, defId: kot.tokyo[zone] }))
      .filter((t) => Boolean(t.defId));

    for (const { zone, defId } of targets) {
      const defender = getPlayerState(room, defId);
      if (!defender || !defender.alive) {
        kot.tokyo[zone] = null;
        kot.vacatedZones.push(zone);
        continue;
      }
      const res = applyDamage(room, attacker, defender, damage, {
        sourceLabel: 'CLAW',
        deferCloseBay: true,
      });
      if (res.knockedOut || kot.tokyo[zone] !== defId) {
        kot.vacatedZones.push(zone);
      } else if (res.dealt > 0 && defender.alive && kot.tokyo[zone] === defId) {
        kot.pendingYields.push({ playerId: defId, zone });
      }
    }

    closeBayIfNeeded(room);
    kot.pendingYields = kot.pendingYields.filter((item) => kot.tokyo[item.zone] === item.playerId);

    if (checkWin(room)) return;

    if (attacker && !attacker.alive) {
      // Attacker died to SPIKED_TAIL
      finishTurnAndAdvance(room, attacker, { skipEndHooks: true });
      return;
    }

    if (kot.pendingYields.length > 0) {
      bumpStep(room);
      room.phase = KOT_PHASES.YIELD_DECISION;
      return;
    }

    // No living defender left to decide yield -> occupy vacated zone if attacker is still outside
    if (attacker && attacker.alive && !getTokyoZone(kot, attacker.id)) {
      const scaling = getScaling(room);
      if (kot.tokyo.CITY === null && (kot.vacatedZones.includes('CITY') || uniqueZones.includes('CITY'))) {
        enterTokyo(room, attacker, 'CITY');
      } else if (scaling.bayOpen && kot.tokyo.BAY === null && (kot.vacatedZones.includes('BAY') || uniqueZones.includes('BAY'))) {
        enterTokyo(room, attacker, 'BAY');
      }
      if (checkWin(room)) return;
    }

    bumpStep(room);
    room.phase = KOT_PHASES.BUY_CARDS;
  }

  function startFirstPlayerChallenge(room) {
    const kot = room.kot;
    bumpStep(room);
    kot.firstPlayerChallenge = createChallengeState(room.players);
    room.phase = KOT_PHASES.FIRST_PLAYER;
    const q = kot.firstPlayerChallenge.question;
    addLog(
      room,
      `🎲 Đấu trí chọn người đi đầu: ${q.icon} ${q.title} (${Math.round(timers.FIRST_PLAYER_PICK / 1000)}s).`,
      'info',
    );
    scheduleTimer(room, timers.FIRST_PLAYER_PICK, () => {
      if (room.phase !== KOT_PHASES.FIRST_PLAYER) return;
      finishFirstPlayerChallenge(room);
    });
  }

  function finishFirstPlayerChallenge(room) {
    const kot = room.kot;
    if (!kot || !kot.firstPlayerChallenge) return;
    bumpStep(room);
    const result = resolveChallenge(kot.firstPlayerChallenge, room.players);
    kot.firstPlayerChallenge.result = result;
    addLog(room, `👑 ${result.summaryText}`, 'success');
    scheduleTimer(room, timers.FIRST_PLAYER_RESULT, () => {
      if (room.phase !== KOT_PHASES.FIRST_PLAYER) return;
      enterMonsterPickFromChallenge(room);
    });
  }

  function enterMonsterPickFromChallenge(room) {
    const kot = room.kot;
    if (!kot) return;
    clearTimer(room);
    const winnerId =
      kot.firstPlayerChallenge && kot.firstPlayerChallenge.result
        ? kot.firstPlayerChallenge.result.winnerId
        : room.players[0].id;
    const startIdx = Math.max(
      0,
      room.players.findIndex((p) => p.id === winnerId),
    );
    const order = [];
    for (let offset = 0; offset < room.players.length; offset += 1) {
      order.push(room.players[(startIdx + offset) % room.players.length].id);
    }
    kot.turnOrder = order;
    kot.firstPlayerChallenge = null;
    kot.phaseDeadlineAt = null;

    order.forEach((id, seatIdx) => {
      const ps = kot.playerState[id];
      const startEnergy = STARTING_ENERGY_BY_SEAT[seatIdx] || 0;
      ps.seatOrder = seatIdx;
      ps.energy = startEnergy;
    });

    bumpStep(room);
    room.phase = KOT_PHASES.PICK_MONSTER;
    addLog(
      room,
      `🦖 Mọi người hãy chọn Quái thú của mình! Thứ tự lượt bắt đầu từ ${getRoomPlayer(room, order[0]).name} (ghế sau được bù ⚡ công bằng).`,
      'info',
    );
  }

  function launchMatchAfterMonsterPick(room) {
    const kot = room.kot;
    const scaling = getScaling(room);
    kot.deck = shuffleArray(KOT_CARD_LIST.map((c) => c.id));
    kot.discardPile = [];
    kot.shop = [];
    refillShop(kot, scaling.shopSize);
    kot.currentTurnIndex = 0;
    addLog(
      room,
      `🏙️ Cuộc chiến King of Tokyo bắt đầu! (${kot.totalPlayers} người • ${scaling.startHp}❤️ • Mốc ${scaling.winStars}⭐ • ${kot.config.gameMode === KOT_MODES.RESPAWN ? 'Hồi sinh Đua điểm' : 'Sinh tồn chuẩn'})`,
      'success',
    );
    beginTurn(room);
  }

  // ---- Public Engine Methods ----

  function initRoom(room) {
    if (!room.kotConfig) {
      room.kotConfig = createDefaultKotConfig();
    } else {
      room.kotConfig = normalizeKotConfig(room.kotConfig);
    }
    room.kot = null;
  }

  function destroyRoom(room) {
    clearTimer(room);
    clearFxEvents(room, '_kotFxEvents');
    if (room) {
      room.kot = null;
    }
  }

  function syncConfigForPlayerCount(room) {
    room.kotConfig = normalizeKotConfig(room.kotConfig || createDefaultKotConfig());
  }

  function updateConfig(room, requesterId, patch = {}) {
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Chỉ đổi cấu hình khi ở phòng chờ.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới đổi được cấu hình.' };
    }
    const next = normalizeKotConfig({
      ...(room.kotConfig || createDefaultKotConfig()),
      ...(patch || {}),
    });
    room.kotConfig = next;
    return { ok: true };
  }

  function startGame(room, requesterId) {
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Ván đấu đã bắt đầu rồi.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới bắt đầu được ván.' };
    }
    if (room.players.length < KOT_LIMITS.MIN || room.players.length > KOT_LIMITS.MAX) {
      return {
        ok: false,
        error: `King of Tokyo cần từ ${KOT_LIMITS.MIN} đến ${KOT_LIMITS.MAX} người chơi.`,
      };
    }

    clearTimer(room);
    const config = normalizeKotConfig(room.kotConfig || createDefaultKotConfig());
    const totalPlayers = room.players.length;
    const scaling = getScalingRules({
      totalPlayers,
      aliveCount: totalPlayers,
      gameMode: config.gameMode,
    });

    const playerState = {};
    room.players.forEach((p) => {
      p.alive = true;
      playerState[p.id] = {
        id: p.id,
        monsterId: null,
        seatOrder: 0,
        hp: scaling.startHp,
        maxHp: scaling.maxHp,
        stars: 0,
        energy: 0,
        keepCards: [],
        alive: true,
        kills: 0,
        knockoutsTaken: 0,
        justRespawnedThisTurn: false,
        dealtDamageThisTurn: false,
        plotTwistUsedThisTurn: false,
        pandakaiUsedThisTurn: false,
        mekaShieldUsedCycle: false,
        enteredTokyoThisCycle: false,
        theKingBonusUsedCycle: false,
        tokyoSurviveTicks: 0,
        tokyoCycleVp: 0,
      };
    });

    initFxState(room, '_kotFxSeq', '_kotFxEvents');

    room.kot = {
      stepId: 0,
      config,
      totalPlayers,
      turnOrder: room.players.map((p) => p.id),
      currentTurnIndex: 0,
      turnNumber: 0,
      playerState,
      tokyo: { CITY: null, BAY: null },
      deck: [],
      discardPile: [],
      shop: [],
      dice: [],
      rollsUsed: 0,
      maxRolls: 3,
      diceCount: 6,
      pendingAttack: null,
      pendingYields: [],
      vacatedZones: [],
      eliminations: 0,
      firstPlayerChallenge: null,
      winnerId: null,
      winReason: null,
      rankings: [],
      logs: [],
      chatMessages: [],
      reactionCooldowns: {},
    };

    startFirstPlayerChallenge(room);
    return { ok: true };
  }

  function restartToLobby(room, requesterId) {
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới đưa phòng về sảnh chờ.' };
    }
    clearTimer(room);
    clearFxEvents(room, '_kotFxEvents');
    room.phase = 'LOBBY';
    room.kot = null;
    room.players.forEach((p) => {
      p.alive = true;
    });
    return { ok: true };
  }

  function handleFirstPlayerPick(room, playerId, rawNumber) {
    if (!room.kot || room.phase !== KOT_PHASES.FIRST_PLAYER || !room.kot.firstPlayerChallenge) {
      return { ok: false, error: 'Không ở pha chọn người đi đầu.' };
    }
    if (room.kot.firstPlayerChallenge.result) {
      return { ok: false, error: 'Đã chốt xong lượt chọn số.' };
    }
    const validIds = room.players.map((p) => p.id);
    const res = submitPick(room.kot.firstPlayerChallenge, playerId, rawNumber, validIds);
    if (!res.ok) return res;

    if (res.allPicked) {
      finishFirstPlayerChallenge(room);
    }
    return { ok: true };
  }

  function handleFirstPlayerSkip(room, playerId) {
    if (!room.kot || room.phase !== KOT_PHASES.FIRST_PLAYER || !room.kot.firstPlayerChallenge) {
      return { ok: false, error: 'Không ở pha kết quả chọn người đi đầu.' };
    }
    if (room.hostId !== playerId) {
      return { ok: false, error: 'Chỉ chủ phòng mới bỏ qua nhanh được.' };
    }
    if (!room.kot.firstPlayerChallenge.result) {
      return { ok: false, error: 'Chưa tới bước hiển thị kết quả.' };
    }
    enterMonsterPickFromChallenge(room);
    return { ok: true };
  }

  function handlePickMonster(room, playerId, payload = {}) {
    if (!room.kot || room.phase !== KOT_PHASES.PICK_MONSTER) {
      return { ok: false, error: 'Không ở pha chọn Quái thú.' };
    }
    const kot = room.kot;
    const ps = getPlayerState(room, playerId);
    if (!ps) return { ok: false, error: 'Bạn không có trong ván đấu.' };
    if (ps.monsterId) {
      return { ok: false, error: 'Bạn đã chọn Quái thú rồi.' };
    }

    const taken = new Set(
      Object.values(kot.playerState)
        .map((s) => s.monsterId)
        .filter(Boolean),
    );

    let chosenId = payload && payload.monsterId ? String(payload.monsterId) : '';
    if (payload && payload.random) {
      const available = KOT_MONSTER_LIST.filter((m) => !taken.has(m.id));
      if (available.length === 0) return { ok: false, error: 'Không còn Quái thú trống.' };
      chosenId = available[Math.floor(Math.random() * available.length)].id;
    }

    if (!KOT_MONSTERS[chosenId]) {
      return { ok: false, error: 'Quái thú không hợp lệ.' };
    }
    if (taken.has(chosenId)) {
      return { ok: false, error: 'Quái thú này đã có người chọn.' };
    }

    ps.monsterId = chosenId;
    addLog(room, `🦖 ${getRoomPlayer(room, playerId).name} đã chọn ${KOT_MONSTERS[chosenId].name}!`, 'info');

    const allPicked = kot.turnOrder.every((id) => Boolean(kot.playerState[id].monsterId));
    if (allPicked) {
      launchMatchAfterMonsterPick(room);
    }
    return { ok: true };
  }

  function handleRoll(room, playerId) {
    if (!room.kot || room.phase !== KOT_PHASES.ROLL) {
      return { ok: false, error: 'Hiện không thể tung xúc xắc.' };
    }
    if (getCurrentPlayerId(room) !== playerId) {
      return { ok: false, error: 'Chưa tới lượt của bạn.' };
    }
    const kot = room.kot;
    if (kot.rollsUsed >= kot.maxRolls) {
      return { ok: false, error: 'Bạn đã hết lượt tung xúc xắc — hãy bấm Chốt xúc xắc.' };
    }

    if (kot.rollsUsed === 0 || kot.dice.length === 0) {
      const faces = rollFaces(kot.diceCount);
      kot.dice = faces.map((face, index) => ({ index, face, kept: false }));
    } else {
      const toRoll = kot.dice.filter((d) => !d.kept);
      if (toRoll.length === 0) {
        return { ok: false, error: 'Bạn đang khóa tất cả xúc xắc — hãy mở khóa hoặc bấm Chốt.' };
      }
      const fresh = rollFaces(toRoll.length);
      toRoll.forEach((d, idx) => {
        d.face = fresh[idx];
      });
    }

    kot.rollsUsed += 1;
    pushFx(room, 'DICE_ROLL', {
      playerId,
      rollNumber: kot.rollsUsed,
      faces: kot.dice.map((d) => d.face),
    });
    return { ok: true };
  }

  function handleToggleKeep(room, playerId, payload = {}) {
    if (!room.kot || room.phase !== KOT_PHASES.ROLL) {
      return { ok: false, error: 'Không ở pha tung xúc xắc.' };
    }
    if (getCurrentPlayerId(room) !== playerId) {
      return { ok: false, error: 'Chưa tới lượt của bạn.' };
    }
    const kot = room.kot;
    if (kot.rollsUsed < 1) {
      return { ok: false, error: 'Hãy tung lần đầu trước khi khóa xúc xắc.' };
    }
    const index = Number(payload.index);
    if (!Number.isInteger(index) || index < 0 || index >= kot.dice.length) {
      return { ok: false, error: 'Viên xúc xắc không hợp lệ.' };
    }
    kot.dice[index].kept = !kot.dice[index].kept;
    return { ok: true };
  }

  function handleModifyDie(room, playerId, payload = {}) {
    if (!room.kot || room.phase !== KOT_PHASES.ROLL) {
      return { ok: false, error: 'Chỉ đổi mặt xúc xắc trong pha tung xúc xắc.' };
    }
    if (getCurrentPlayerId(room) !== playerId) {
      return { ok: false, error: 'Chưa tới lượt của bạn.' };
    }
    const kot = room.kot;
    const ps = getPlayerState(room, playerId);
    if (!hasKeep(ps, 'PLOT_TWIST')) {
      return { ok: false, error: 'Bạn cần thẻ Lật Kèo Xúc Xắc (Plot Twist).' };
    }
    if (ps.plotTwistUsedThisTurn) {
      return { ok: false, error: 'Bạn đã dùng Lật Kèo trong lượt này rồi.' };
    }
    if (kot.rollsUsed < 1) {
      return { ok: false, error: 'Hãy tung xúc xắc trước khi đổi mặt.' };
    }
    const index = Number(payload.index);
    const face = String(payload.face || '');
    if (!Number.isInteger(index) || index < 0 || index >= kot.dice.length) {
      return { ok: false, error: 'Viên xúc xắc không hợp lệ.' };
    }
    if (!KOT_DICE_FACES.includes(face)) {
      return { ok: false, error: 'Mặt xúc xắc không hợp lệ.' };
    }
    const oldFace = kot.dice[index].face;
    kot.dice[index].face = face;
    ps.plotTwistUsedThisTurn = true;
    addLog(room, `🎯 ${playerLabel(room, playerId)} dùng Lật Kèo đổi xúc xắc #${index + 1} (${oldFace} → ${face}).`, 'info');
    return { ok: true };
  }

  function handleConfirmRoll(room, playerId) {
    if (!room.kot || room.phase !== KOT_PHASES.ROLL) {
      return { ok: false, error: 'Không ở pha tung xúc xắc.' };
    }
    if (getCurrentPlayerId(room) !== playerId) {
      return { ok: false, error: 'Chưa tới lượt của bạn.' };
    }
    const kot = room.kot;
    if (kot.rollsUsed < 1 || kot.dice.length === 0) {
      return { ok: false, error: 'Hãy tung xúc xắc ít nhất 1 lần trước khi chốt.' };
    }

    const ps = getPlayerState(room, playerId);
    const scaling = getScaling(room);
    const counts = { '1': 0, '2': 0, '3': 0, CLAW: 0, HEART: 0, ENERGY: 0 };
    kot.dice.forEach((d) => {
      counts[d.face] = (counts[d.face] || 0) + 1;
    });

    const summaryParts = [];

    // 1. Triples (1/2/3)
    let numberVp = 0;
    let scoredTriple = false;
    for (const numFace of ['1', '2', '3']) {
      const cnt = counts[numFace];
      if (cnt >= 3) {
        scoredTriple = true;
        let pts = Number(numFace) + (cnt - 3);
        if (numFace === '1' && hasKeep(ps, 'GOURMET')) {
          pts += 2;
        }
        numberVp += pts;
      }
    }
    if (numberVp > 0) {
      ps.stars += numberVp;
      pushFx(room, 'VP_GAIN', { playerId: ps.id, amount: numberVp, source: 'TRIPLES' });
      summaryParts.push(`+${numberVp}⭐ (bộ số)`);
      if (kot.config.monsterPowers && ps.monsterId === 'KRAKEN') {
        ps.energy += 1;
        pushFx(room, 'ENERGY_GAIN', { playerId: ps.id, amount: 1, source: 'KRAKEN' });
        summaryParts.push('+1⚡ (Kraken)');
      }
    }
    if (scoredTriple && counts['1'] >= 3 && hasKeep(ps, 'GOURMET')) {
      summaryParts.push('gồm +2⭐ Sành Ăn');
    }

    // 2. Complete Destruction
    if (
      hasKeep(ps, 'COMPLETE_DESTRUCTION') &&
      KOT_DICE_FACES.every((f) => counts[f] >= 1)
    ) {
      ps.stars += 9;
      pushFx(room, 'VP_GAIN', { playerId: ps.id, amount: 9, source: 'COMPLETE_DESTRUCTION' });
      summaryParts.push('+9⭐ (Hủy Diệt Toàn Phần!)');
    }

    // 3. Energy
    if (counts.ENERGY > 0) {
      let gainedE = counts.ENERGY + (hasKeep(ps, 'FRIEND_OF_CHILDREN') ? 1 : 0);
      ps.energy += gainedE;
      pushFx(room, 'ENERGY_GAIN', { playerId: ps.id, amount: gainedE, source: 'DICE' });
      summaryParts.push(`+${gainedE}⚡`);
      if (
        kot.config.monsterPowers &&
        ps.monsterId === 'PANDAKAI' &&
        counts.ENERGY >= 3 &&
        !ps.pandakaiUsedThisTurn
      ) {
        ps.stars += 1;
        ps.pandakaiUsedThisTurn = true;
        pushFx(room, 'VP_GAIN', { playerId: ps.id, amount: 1, source: 'PANDAKAI' });
        summaryParts.push('+1⭐ (Pandakai)');
      }
    }

    // 4. Hearts (outside Tokyo only)
    const insideZone = getTokyoZone(kot, ps.id);
    if (counts.HEART > 0) {
      if (insideZone) {
        summaryParts.push(`❤️×${counts.HEART} bị khóa trong Tokyo`);
      } else {
        let healAmt = counts.HEART + (hasKeep(ps, 'REGENERATION') ? 1 : 0);
        if (kot.config.monsterPowers && ps.monsterId === 'SPACE_PENGUIN' && counts.HEART >= 2) {
          healAmt += 1;
        }
        const healed = healPlayer(room, ps, healAmt, 'HEART_DICE');
        if (healed > 0) summaryParts.push(`+${healed}❤️`);
      }
    }

    // Alpha Monster bonus on claws
    if (counts.CLAW > 0 && hasKeep(ps, 'ALPHA_MONSTER')) {
      ps.stars += 1;
      pushFx(room, 'VP_GAIN', { playerId: ps.id, amount: 1, source: 'ALPHA_MONSTER' });
      summaryParts.push('+1⭐ (Đầu Đàn)');
    }

    if (summaryParts.length > 0) {
      addLog(room, `🎲 ${playerLabel(room, ps.id)} chốt xúc xắc: ${summaryParts.join(', ')}.`, 'info');
    } else {
      addLog(room, `🎲 ${playerLabel(room, ps.id)} chốt xúc xắc (không thu tài nguyên).`, 'info');
    }

    if (checkWin(room)) return { ok: true };

    // 5. Claws
    if (counts.CLAW === 0) {
      bumpStep(room);
      room.phase = KOT_PHASES.BUY_CARDS;
      return { ok: true };
    }

    const damage =
      counts.CLAW +
      (hasKeep(ps, 'ACID_ATTACK') ? 1 : 0) +
      (insideZone && hasKeep(ps, 'URBAVORE') ? 1 : 0);

    if (insideZone) {
      // Attack every alive player OUTSIDE Tokyo
      const outsideIds = getAliveIds(room).filter((id) => !getTokyoZone(kot, id));
      for (const targetId of outsideIds) {
        const targetPs = getPlayerState(room, targetId);
        applyDamage(room, ps, targetPs, damage, { sourceLabel: 'TOKYO_CLAW' });
      }
      addLog(
        room,
        `🐾 ${playerLabel(room, ps.id)} từ ${insideZone === 'CITY' ? 'City' : 'Bay'} cào ${damage} sát thương ra toàn bộ đối thủ ngoài rìa!`,
        'warn',
      );
      if (checkWin(room)) return { ok: true };
      if (!ps.alive) {
        finishTurnAndAdvance(room, ps, { skipEndHooks: true });
        return { ok: true };
      }
      bumpStep(room);
      room.phase = KOT_PHASES.BUY_CARDS;
      return { ok: true };
    }

    // Outside Tokyo with claws: occupy empty zone first!
    if (kot.tokyo.CITY === null) {
      enterTokyo(room, ps, 'CITY');
      if (checkWin(room)) return { ok: true };
      bumpStep(room);
      room.phase = KOT_PHASES.BUY_CARDS;
      return { ok: true };
    }

    if (scaling.bayOpen && kot.tokyo.BAY === null) {
      enterTokyo(room, ps, 'BAY');
      if (checkWin(room)) return { ok: true };
      bumpStep(room);
      room.phase = KOT_PHASES.BUY_CARDS;
      return { ok: true };
    }

    // All active Tokyo slots are occupied
    const occupiedZones = ['CITY'];
    if (scaling.bayOpen && kot.tokyo.BAY !== null) {
      occupiedZones.push('BAY');
    }

    if (scaling.singleZoneTarget && occupiedZones.length === 2) {
      kot.pendingAttack = { attackerId: ps.id, damage };
      bumpStep(room);
      room.phase = KOT_PHASES.RESOLVE_TARGET;
      addLog(
        room,
        `🎯 Bàn ${scaling.aliveCount} người: ${playerLabel(room, ps.id)} hãy chọn tấn công Tokyo City hoặc Tokyo Bay (${damage} sát thương).`,
        'info',
      );
      return { ok: true };
    }

    resolveTokyoStrike(room, ps.id, occupiedZones, damage);
    return { ok: true };
  }

  function handleSelectTarget(room, playerId, payload = {}) {
    if (!room.kot || room.phase !== KOT_PHASES.RESOLVE_TARGET || !room.kot.pendingAttack) {
      return { ok: false, error: 'Không ở pha chọn ô Tokyo tấn công.' };
    }
    const kot = room.kot;
    if (kot.pendingAttack.attackerId !== playerId) {
      return { ok: false, error: 'Chưa tới lượt bạn chọn mục tiêu.' };
    }
    const zone = payload && payload.zone === 'BAY' ? 'BAY' : payload && payload.zone === 'CITY' ? 'CITY' : null;
    if (!zone || !kot.tokyo[zone]) {
      return { ok: false, error: 'Ô Tokyo được chọn không hợp lệ hoặc đang trống.' };
    }
    const dmg = kot.pendingAttack.damage;
    addLog(
      room,
      `🐾 ${playerLabel(room, playerId)} chọn tấn công ${zone === 'CITY' ? 'Tokyo City' : 'Tokyo Bay'} (${dmg} sát thương)!`,
      'warn',
    );
    resolveTokyoStrike(room, playerId, [zone], dmg);
    return { ok: true };
  }

  function handleYieldDecision(room, playerId, payload = {}) {
    if (!room.kot || room.phase !== KOT_PHASES.YIELD_DECISION) {
      return { ok: false, error: 'Không ở pha quyết định rút lui khỏi Tokyo.' };
    }
    const kot = room.kot;
    const idx = kot.pendingYields.findIndex((item) => item.playerId === playerId);
    if (idx === -1) {
      return { ok: false, error: 'Bạn không nằm trong danh sách cần quyết định rút lui.' };
    }

    const { zone } = kot.pendingYields[idx];
    kot.pendingYields.splice(idx, 1);

    const shouldYield = Boolean(payload && payload.yield);
    const defender = getPlayerState(room, playerId);

    if (shouldYield && defender && kot.tokyo[zone] === playerId) {
      kot.tokyo[zone] = null;
      defender.tokyoSurviveTicks = 0;
      defender.tokyoCycleVp = 0;
      kot.vacatedZones.push(zone);

      let extraLog = '';
      if (kot.config.monsterPowers && defender.monsterId === 'CYBER_KITTY') {
        defender.energy += 1;
        pushFx(room, 'ENERGY_GAIN', { playerId: defender.id, amount: 1, source: 'CYBER_KITTY' });
        extraLog = ' (+1⚡ Mèo Máy)';
      }

      pushFx(room, 'TOKYO_YIELD', { playerId: defender.id, zone });
      addLog(
        room,
        `🏃 ${playerLabel(room, defender.id)} rút lui khỏi ${zone === 'CITY' ? 'Tokyo City' : 'Tokyo Bay'}${extraLog}.`,
        'info',
      );
    } else if (defender) {
      addLog(
        room,
        `🛡️ ${playerLabel(room, defender.id)} quyết định ở lại trấn giữ ${zone === 'CITY' ? 'Tokyo City' : 'Tokyo Bay'}!`,
        'info',
      );
    }

    if (kot.pendingYields.length > 0) {
      return { ok: true };
    }

    const attackerId = getCurrentPlayerId(room);
    const attacker = getPlayerState(room, attackerId);
    const scaling = getScaling(room);

    if (attacker && attacker.alive && !getTokyoZone(kot, attacker.id)) {
      if (kot.tokyo.CITY === null && kot.vacatedZones.includes('CITY')) {
        enterTokyo(room, attacker, 'CITY');
      } else if (scaling.bayOpen && kot.tokyo.BAY === null && kot.vacatedZones.includes('BAY')) {
        enterTokyo(room, attacker, 'BAY');
      }
      if (checkWin(room)) return { ok: true };
    }

    bumpStep(room);
    room.phase = KOT_PHASES.BUY_CARDS;
    return { ok: true };
  }

  function applyDiscardCardEffect(room, buyer, card) {
    const kot = room.kot;
    const aliveIds = getAliveIds(room);
    const buyerIdx = kot.turnOrder.indexOf(buyer.id);

    switch (card.id) {
      case 'HEAL': {
        const healed = healPlayer(room, buyer, 2, 'HEAL');
        addLog(room, `❤️ ${playerLabel(room, buyer.id)} dùng Hồi Phục (+${healed}❤️).`, 'success');
        break;
      }
      case 'MEGA_HEAL': {
        const healed = healPlayer(room, buyer, 4, 'MEGA_HEAL');
        addLog(room, `💖 ${playerLabel(room, buyer.id)} dùng Siêu Hồi Phục (+${healed}❤️).`, 'success');
        break;
      }
      case 'APARTMENT_BUILDING': {
        buyer.stars += 3;
        pushFx(room, 'VP_GAIN', { playerId: buyer.id, amount: 3, source: card.id });
        addLog(room, `🏢 ${playerLabel(room, buyer.id)} phá Chung Cư (+3⭐).`, 'success');
        break;
      }
      case 'SKYSCRAPER': {
        buyer.stars += 4;
        pushFx(room, 'VP_GAIN', { playerId: buyer.id, amount: 4, source: card.id });
        addLog(room, `🗼 ${playerLabel(room, buyer.id)} đập Tòa Chọc Trời (+4⭐).`, 'success');
        break;
      }
      case 'COMMUTER_TRAIN': {
        buyer.stars += 2;
        pushFx(room, 'VP_GAIN', { playerId: buyer.id, amount: 2, source: card.id });
        addLog(room, `🚆 ${playerLabel(room, buyer.id)} cắn Tàu Điện (+2⭐).`, 'success');
        break;
      }
      case 'CORNER_STORE': {
        buyer.stars += 1;
        pushFx(room, 'VP_GAIN', { playerId: buyer.id, amount: 1, source: card.id });
        const healed = healPlayer(room, buyer, 1, card.id);
        addLog(room, `🏪 ${playerLabel(room, buyer.id)} dùng Cửa Hàng Góc Phố (+1⭐${healed ? ', +1❤️' : ''}).`, 'success');
        break;
      }
      case 'HIGH_ALTITUDE_BOMBING': {
        addLog(room, `💣 ${playerLabel(room, buyer.id)} kích hoạt Rải Bom Tầm Cao (2 dmg tất cả)!`, 'warn');
        for (const id of aliveIds) {
          const target = getPlayerState(room, id);
          applyDamage(room, buyer, target, 2, {
            isSelf: id === buyer.id,
            sourceLabel: card.id,
          });
        }
        break;
      }
      case 'GAS_REFINERY': {
        buyer.stars += 2;
        pushFx(room, 'VP_GAIN', { playerId: buyer.id, amount: 2, source: card.id });
        addLog(room, `🔥 ${playerLabel(room, buyer.id)} nổ Nhà Máy Lọc Dầu (+2⭐ & 2 dmg mọi đối thủ)!`, 'warn');
        for (const id of aliveIds) {
          if (id === buyer.id) continue;
          applyDamage(room, buyer, getPlayerState(room, id), 2, { sourceLabel: card.id });
        }
        break;
      }
      case 'DEATH_FROM_ABOVE': {
        buyer.stars += 2;
        pushFx(room, 'VP_GAIN', { playerId: buyer.id, amount: 2, source: card.id });
        const currentCityId = kot.tokyo.CITY;
        if (currentCityId !== buyer.id) {
          if (currentCityId) {
            kot.tokyo.CITY = null;
            const oldCity = getPlayerState(room, currentCityId);
            if (oldCity) {
              oldCity.tokyoSurviveTicks = 0;
              oldCity.tokyoCycleVp = 0;
            }
            pushFx(room, 'TOKYO_YIELD', { playerId: currentCityId, zone: 'CITY', pushed: true });
            addLog(room, `🦅 ${playerLabel(room, currentCityId)} bị đẩy khỏi Tokyo City!`, 'info');
          }
          if (kot.tokyo.BAY === buyer.id) {
            kot.tokyo.BAY = null;
            kot.tokyo.CITY = buyer.id;
            buyer.tokyoSurviveTicks = 0;
            buyer.tokyoCycleVp = 0;
            pushFx(room, 'TOKYO_ENTER', { playerId: buyer.id, zone: 'CITY', vp: 0, energy: 0 });
            addLog(room, `🦅 ${playerLabel(room, buyer.id)} chuyển từ Bay lên chiếm Tokyo City (+2⭐)!`, 'success');
          } else {
            addLog(room, `🦅 ${playerLabel(room, buyer.id)} Đổ Bộ Từ Trên Cao (+2⭐)!`, 'success');
            enterTokyo(room, buyer, 'CITY');
          }
        } else {
          addLog(room, `🦅 ${playerLabel(room, buyer.id)} Đổ Bộ Từ Trên Cao (+2⭐)!`, 'success');
        }
        break;
      }
      case 'ENERGIZE': {
        buyer.energy += 9;
        pushFx(room, 'ENERGY_GAIN', { playerId: buyer.id, amount: 9, source: card.id });
        addLog(room, `🌩️ ${playerLabel(room, buyer.id)} Nạp Điện Cực Đại (+9⚡)!`, 'success');
        break;
      }
      case 'JET_FIGHTERS': {
        buyer.stars += 5;
        pushFx(room, 'VP_GAIN', { playerId: buyer.id, amount: 5, source: card.id });
        addLog(room, `✈️ ${playerLabel(room, buyer.id)} dùng Không Kích Phản Lực (+5⭐, tự chịu 4 dmg)!`, 'warn');
        applyDamage(room, null, buyer, 4, { isSelf: true, sourceLabel: card.id });
        break;
      }
      case 'NATIONAL_GUARD': {
        buyer.stars += 2;
        pushFx(room, 'VP_GAIN', { playerId: buyer.id, amount: 2, source: card.id });
        addLog(room, `🪖 ${playerLabel(room, buyer.id)} đụng Vệ Binh Quốc Gia (+2⭐, tự chịu 2 dmg)!`, 'warn');
        applyDamage(room, null, buyer, 2, { isSelf: true, sourceLabel: card.id });
        break;
      }
      case 'NUCLEAR_POWER_PLANT': {
        buyer.stars += 2;
        pushFx(room, 'VP_GAIN', { playerId: buyer.id, amount: 2, source: card.id });
        const healed = healPlayer(room, buyer, 3, card.id);
        addLog(room, `☢️ ${playerLabel(room, buyer.id)} ăn Nhà Máy Hạt Nhân (+2⭐${healed ? `, +${healed}❤️` : ''}).`, 'success');
        break;
      }
      case 'TANK_BATTALION': {
        buyer.stars += 4;
        pushFx(room, 'VP_GAIN', { playerId: buyer.id, amount: 4, source: card.id });
        addLog(room, `🚜 ${playerLabel(room, buyer.id)} nghiền Tiểu Đoàn Xe Tăng (+4⭐, tự chịu 3 dmg)!`, 'warn');
        applyDamage(room, null, buyer, 3, { isSelf: true, sourceLabel: card.id });
        break;
      }
      case 'VAST_STORM': {
        buyer.stars += 2;
        pushFx(room, 'VP_GAIN', { playerId: buyer.id, amount: 2, source: card.id });
        for (const id of aliveIds) {
          if (id === buyer.id) continue;
          const opp = getPlayerState(room, id);
          if (opp && opp.energy > 0) {
            opp.energy -= Math.floor(opp.energy / 2);
          }
        }
        addLog(room, `🌪️ ${playerLabel(room, buyer.id)} gọi Siêu Bão Điện Từ (+2⭐, đối thủ mất nửa ⚡)!`, 'warn');
        break;
      }
      case 'EVACUATION_ORDERS': {
        for (const id of aliveIds) {
          if (id === buyer.id) continue;
          const opp = getPlayerState(room, id);
          if (opp) {
            opp.stars = Math.max(0, opp.stars - 2);
          }
        }
        addLog(room, `🚨 ${playerLabel(room, buyer.id)} ra Lệnh Di Tản Khẩn (mọi đối thủ -2⭐)!`, 'warn');
        break;
      }
      case 'SHOCKWAVE': {
        const occupants = ['CITY', 'BAY'].map((z) => kot.tokyo[z]).filter(Boolean);
        if (occupants.length === 0) {
          buyer.stars += 2;
          pushFx(room, 'VP_GAIN', { playerId: buyer.id, amount: 2, source: card.id });
          addLog(room, `💥 ${playerLabel(room, buyer.id)} tung Sóng Xung Kích khi Tokyo trống (+2⭐)!`, 'success');
        } else {
          addLog(room, `💥 ${playerLabel(room, buyer.id)} tung Sóng Xung Kích (1 dmg người trong Tokyo)!`, 'warn');
          for (const occId of occupants) {
            if (occId === buyer.id) continue;
            applyDamage(room, buyer, getPlayerState(room, occId), 1, { sourceLabel: card.id });
          }
        }
        break;
      }
      case 'ENERGY_SIPHON': {
        let stolen = 0;
        const total = kot.turnOrder.length;
        for (let offset = 1; offset < total && stolen < 4; offset += 1) {
          const oppId = kot.turnOrder[(buyerIdx + offset) % total];
          const opp = getPlayerState(room, oppId);
          if (opp && opp.alive && opp.energy >= 1) {
            opp.energy -= 1;
            stolen += 1;
          }
        }
        if (stolen > 0) {
          buyer.energy += stolen;
          pushFx(room, 'ENERGY_GAIN', { playerId: buyer.id, amount: stolen, source: card.id });
        }
        addLog(room, `🧲 ${playerLabel(room, buyer.id)} Hút Điện Diện Rộng (+${stolen}⚡).`, 'info');
        break;
      }
      default:
        break;
    }
  }

  function handleBuyCard(room, playerId, payload = {}) {
    if (!room.kot || room.phase !== KOT_PHASES.BUY_CARDS) {
      return { ok: false, error: 'Chỉ mua thẻ Power trong pha Mua thẻ.' };
    }
    if (getCurrentPlayerId(room) !== playerId) {
      return { ok: false, error: 'Chưa tới lượt của bạn.' };
    }
    const kot = room.kot;
    const cardId = String(payload && payload.cardId ? payload.cardId : '');
    const shopIdx = kot.shop.indexOf(cardId);
    if (shopIdx === -1) {
      return { ok: false, error: 'Thẻ này không có trong chợ hiện tại.' };
    }
    const card = KOT_CARDS[cardId];
    if (!card) return { ok: false, error: 'Thẻ không hợp lệ.' };

    const ps = getPlayerState(room, playerId);
    const cost = getEffectiveCardCost(kot, ps, card);
    if (ps.energy < cost) {
      return { ok: false, error: `Cần ${cost}⚡ để mua ${card.name}.` };
    }

    ps.energy -= cost;
    kot.shop.splice(shopIdx, 1);
    const scaling = getScaling(room);
    refillShop(kot, scaling.shopSize);

    pushFx(room, 'CARD_BUY', { playerId: ps.id, cardId: card.id, cost, cardType: card.type });

    if (card.type === 'KEEP') {
      ps.keepCards.push(card.id);
      if (card.id === 'EVEN_BIGGER') {
        ps.maxHp += 2;
        ps.hp = Math.min(ps.maxHp, ps.hp + 2);
      }
      addLog(room, `🛒 ${playerLabel(room, ps.id)} mua thẻ Giữ: ${card.icon} ${card.name} (${cost}⚡).`, 'success');
    } else {
      kot.discardPile.push(card.id);
      addLog(room, `🛒 ${playerLabel(room, ps.id)} mua & kích hoạt: ${card.icon} ${card.name} (${cost}⚡).`, 'info');
      applyDiscardCardEffect(room, ps, card);
    }

    if (checkWin(room)) return { ok: true };

    if (!ps.alive) {
      // Self-damage card killed active player in classic mode
      finishTurnAndAdvance(room, ps, { skipEndHooks: true });
    }
    return { ok: true };
  }

  function handleSweepShop(room, playerId) {
    if (!room.kot || room.phase !== KOT_PHASES.BUY_CARDS) {
      return { ok: false, error: 'Chỉ làm mới chợ trong pha Mua thẻ.' };
    }
    if (getCurrentPlayerId(room) !== playerId) {
      return { ok: false, error: 'Chưa tới lượt của bạn.' };
    }
    const kot = room.kot;
    const ps = getPlayerState(room, playerId);
    const scaling = getScaling(room);

    if (ps.energy < scaling.sweepCost) {
      return { ok: false, error: `Cần ${scaling.sweepCost}⚡ để làm mới chợ thẻ.` };
    }
    ps.energy -= scaling.sweepCost;
    kot.discardPile.push(...kot.shop);
    kot.shop = [];
    refillShop(kot, scaling.shopSize);
    addLog(room, `🔄 ${playerLabel(room, ps.id)} trả ${scaling.sweepCost}⚡ làm mới toàn bộ chợ thẻ.`, 'info');
    return { ok: true };
  }

  function handleUseKeep(room, playerId, payload = {}) {
    if (!room.kot || room.phase !== KOT_PHASES.BUY_CARDS) {
      return { ok: false, error: 'Chỉ kích hoạt thẻ Giữ trong pha Mua thẻ.' };
    }
    if (getCurrentPlayerId(room) !== playerId) {
      return { ok: false, error: 'Chưa tới lượt của bạn.' };
    }
    const cardId = String(payload && payload.cardId ? payload.cardId : '');
    const ps = getPlayerState(room, playerId);
    if (cardId !== 'RAPID_HEALING' || !hasKeep(ps, 'RAPID_HEALING')) {
      return { ok: false, error: 'Bạn không có thẻ kích hoạt này.' };
    }
    if (ps.energy < 2) {
      return { ok: false, error: 'Cần 2⚡ để dùng Cấp Cứu Nhanh.' };
    }
    if (ps.hp >= ps.maxHp) {
      return { ok: false, error: 'Máu của bạn đã đầy.' };
    }
    ps.energy -= 2;
    healPlayer(room, ps, 1, 'RAPID_HEALING');
    addLog(room, `➕ ${playerLabel(room, ps.id)} dùng Cấp Cứu Nhanh (2⚡ → +1❤️).`, 'success');
    return { ok: true };
  }

  function handleEndTurn(room, playerId) {
    if (!room.kot || room.phase !== KOT_PHASES.BUY_CARDS) {
      return { ok: false, error: 'Chỉ kết thúc lượt trong pha Mua thẻ.' };
    }
    if (getCurrentPlayerId(room) !== playerId) {
      return { ok: false, error: 'Chưa tới lượt của bạn.' };
    }
    const ps = getPlayerState(room, playerId);
    finishTurnAndAdvance(room, ps, { skipEndHooks: false });
    return { ok: true };
  }

  function handleChat(room, playerId, rawText) {
    if (!room.kot) {
      return { ok: false, error: 'Chưa vào ván King of Tokyo.' };
    }
    const rp = getRoomPlayer(room, playerId);
    if (!rp) return { ok: false, error: 'Bạn không ở trong phòng.' };
    const text = String(rawText || '').trim().slice(0, 220);
    if (!text) return { ok: false, error: 'Tin nhắn trống.' };

    const ps = getPlayerState(room, playerId);
    const msg = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      playerId,
      senderName: rp.name,
      monsterId: ps ? ps.monsterId : null,
      text,
      ts: Date.now(),
    };
    room.kot.chatMessages.push(msg);
    if (room.kot.chatMessages.length > 60) {
      room.kot.chatMessages.shift();
    }
    return { ok: true };
  }

  function handleSeatReact(room, playerId, targetId, reaction) {
    if (!room.kot) {
      return { ok: false, error: 'Chưa vào ván King of Tokyo.' };
    }
    if (!KOT_REACTIONS.includes(reaction)) {
      return { ok: false, error: 'Biểu cảm không hợp lệ.' };
    }
    if (playerId === targetId) {
      return { ok: false, error: 'Không thể tự thả biểu cảm cho chính mình.' };
    }
    const target = getRoomPlayer(room, targetId);
    if (!target) return { ok: false, error: 'Không tìm thấy người chơi mục tiêu.' };

    const now = Date.now();
    const last = room.kot.reactionCooldowns[playerId] || 0;
    if (now - last < KOT_REACTION_COOLDOWN_MS) {
      return { ok: false, error: 'Thao tác hơi nhanh, vui lòng chờ 2 giây.' };
    }
    room.kot.reactionCooldowns[playerId] = now;
    pushFx(room, 'SEAT_REACTION', { fromId: playerId, toId: targetId, reaction });
    return { ok: true };
  }

  function buildLobbyConfigView(room) {
    const config = normalizeKotConfig(room.kotConfig || createDefaultKotConfig());
    const playerCount = room.players ? room.players.length : KOT_LIMITS.MIN;
    const scaling = getScalingRules({
      totalPlayers: playerCount,
      aliveCount: playerCount,
      gameMode: config.gameMode,
    });
    return {
      ...config,
      scaling,
    };
  }

  function sanitizeStateForPlayer(room, viewerPlayerId) {
    const kot = room.kot;
    const lobbyConfig = buildLobbyConfigView(room);

    if (!kot) {
      return {
        gameType: 'king-of-tokyo',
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
        lobbyConfig,
        timerEndsAt: null,
        serverNow: Date.now(),
      };
    }

    const scaling = getScaling(room);
    const currentId = getCurrentPlayerId(room);
    const viewerPs = getPlayerState(room, viewerPlayerId);
    const isMyTurn = currentId === viewerPlayerId;
    const takenMonsters = Object.values(kot.playerState)
      .map((s) => s.monsterId)
      .filter(Boolean);

    const orderedPlayers = kot.turnOrder.map((id) => {
      const rp = getRoomPlayer(room, id);
      const ps = kot.playerState[id];
      const zone = getTokyoZone(kot, id);
      return {
        id,
        name: rp ? rp.name : id,
        connected: rp ? rp.connected : true,
        isHost: id === room.hostId,
        isSelf: id === viewerPlayerId,
        isCurrentTurn: id === currentId && room.phase !== KOT_PHASES.GAME_OVER && room.phase !== KOT_PHASES.PICK_MONSTER && room.phase !== KOT_PHASES.FIRST_PLAYER,
        monsterId: ps.monsterId,
        seatOrder: ps.seatOrder,
        hp: ps.hp,
        maxHp: ps.maxHp,
        stars: ps.stars,
        energy: ps.energy,
        keepCards: ps.keepCards.slice(),
        alive: ps.alive,
        kills: ps.kills,
        knockoutsTaken: ps.knockoutsTaken,
        tokyoZone: zone,
        tokyoSurviveTicks: ps.tokyoSurviveTicks,
        tokyoCycleVp: ps.tokyoCycleVp,
      };
    });

    const shopView = kot.shop.map((cardId) => {
      const card = KOT_CARDS[cardId];
      const effectiveCost = viewerPs ? getEffectiveCardCost(kot, viewerPs, card) : card.cost;
      return {
        id: card.id,
        name: card.name,
        type: card.type,
        cost: card.cost,
        effectiveCost,
        canAfford: Boolean(viewerPs && viewerPs.alive && viewerPs.energy >= effectiveCost),
      };
    });

    const pendingYieldForMe =
      room.phase === KOT_PHASES.YIELD_DECISION
        ? kot.pendingYields.find((y) => y.playerId === viewerPlayerId) || null
        : null;

    const availableActions = {
      canPickMonster: room.phase === KOT_PHASES.PICK_MONSTER && Boolean(viewerPs && !viewerPs.monsterId),
      canRoll: room.phase === KOT_PHASES.ROLL && isMyTurn && kot.rollsUsed < kot.maxRolls,
      canToggleKeep: room.phase === KOT_PHASES.ROLL && isMyTurn && kot.rollsUsed >= 1 && kot.rollsUsed < kot.maxRolls,
      canPlotTwist:
        room.phase === KOT_PHASES.ROLL &&
        isMyTurn &&
        kot.rollsUsed >= 1 &&
        Boolean(viewerPs && hasKeep(viewerPs, 'PLOT_TWIST') && !viewerPs.plotTwistUsedThisTurn),
      canConfirmRoll: room.phase === KOT_PHASES.ROLL && isMyTurn && kot.rollsUsed >= 1,
      canSelectTarget:
        room.phase === KOT_PHASES.RESOLVE_TARGET &&
        Boolean(kot.pendingAttack && kot.pendingAttack.attackerId === viewerPlayerId),
      canYieldDecision: Boolean(pendingYieldForMe),
      pendingYieldZone: pendingYieldForMe ? pendingYieldForMe.zone : null,
      canBuyCards: room.phase === KOT_PHASES.BUY_CARDS && isMyTurn,
      canSweepShop:
        room.phase === KOT_PHASES.BUY_CARDS &&
        isMyTurn &&
        Boolean(viewerPs && viewerPs.energy >= scaling.sweepCost),
      canRapidHeal:
        room.phase === KOT_PHASES.BUY_CARDS &&
        isMyTurn &&
        Boolean(viewerPs && hasKeep(viewerPs, 'RAPID_HEALING') && viewerPs.energy >= 2 && viewerPs.hp < viewerPs.maxHp),
      canEndTurn: room.phase === KOT_PHASES.BUY_CARDS && isMyTurn,
    };

    return {
      gameType: 'king-of-tokyo',
      code: room.code,
      hostId: room.hostId,
      myPlayerId: viewerPlayerId,
      phase: room.phase,
      lobbyConfig,
      players: orderedPlayers,
      kot: {
        config: kot.config,
        scaling,
        totalPlayers: kot.totalPlayers,
        turnNumber: kot.turnNumber,
        currentTurnPlayerId: currentId,
        tokyo: { ...kot.tokyo },
        dice: kot.dice.map((d) => ({ ...d })),
        rollsUsed: kot.rollsUsed,
        maxRolls: kot.maxRolls,
        diceCount: kot.diceCount,
        shop: shopView,
        deckCount: kot.deck.length,
        discardCount: kot.discardPile.length,
        takenMonsters,
        pendingAttack: kot.pendingAttack ? { ...kot.pendingAttack } : null,
        pendingYields: kot.pendingYields.map((y) => ({ ...y })),
        availableActions,
        firstPlayerChallenge: kot.firstPlayerChallenge
          ? {
              ...sanitizeChallengeForPlayer(
                kot.firstPlayerChallenge,
                Boolean(kot.firstPlayerChallenge.result),
                viewerPlayerId,
                room.players.length,
              ),
              deadlineAt: kot.phaseDeadlineAt || null,
            }
          : null,
        winnerId: kot.winnerId,
        winReason: kot.winReason,
        rankings: kot.rankings,
        logs: kot.logs.slice(0, 60),
        chatMessages: kot.chatMessages.slice(-40),
        fxEvents: snapshotFxEvents(room, '_kotFxEvents'),
      },
      timerEndsAt: kot.phaseDeadlineAt || null,
      serverNow: Date.now(),
    };
  }

  return {
    initRoom,
    destroyRoom,
    syncConfigForPlayerCount,
    updateConfig,
    startGame,
    restartToLobby,
    handleFirstPlayerPick,
    handleFirstPlayerSkip,
    handlePickMonster,
    handleRoll,
    handleToggleKeep,
    handleModifyDie,
    handleConfirmRoll,
    handleSelectTarget,
    handleYieldDecision,
    handleBuyCard,
    handleSweepShop,
    handleUseKeep,
    handleEndTurn,
    handleChat,
    handleSeatReact,
    buildLobbyConfigView,
    sanitizeStateForPlayer,
  };
}

module.exports = { createKotEngine };
