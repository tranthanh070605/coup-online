'use strict';

const {
  WGG_PHASES,
  WGG_THEMES,
  WGG_JOURNEY,
  WGG_DIFFICULTIES,
  WGG_MONSTER_ROSTER,
  WGG_MONSTER_TYPES,
  WGG_SHOP_OFFERS,
  WGG_PHYSICS,
  WGG_HATS,
  clamp,
  sanitizeConfig,
} = require('./rules');
const {
  getMap,
  getStarterFlashlightPos,
  resolveMovement,
  clampToWalkable,
  isInPit,
  hasLineOfSight,
} = require('./maps');
const {
  createMonsters,
  damageMonster,
  alertMonstersToNoise,
  stepMonsters,
} = require('./ai');

const SCARE_REASONS = new Set([
  'trap',
  'jumpscare',
  'mummy_grab',
  'turd_hit',
  'tapeworm',
  'ghost_spook',
  'kick',
  'plunger',
  'knife',
  'throw_hit',
  'tp_hit',
  'poke',
]);

const RANK_ORDER = { S: 4, A: 3, B: 2, C: 1, F: 0 };

function createWeGottaGoEngine(onStateChange = () => {}, timersOverride = {}, onRealtimeTick = () => {}) {
  const tickMs = Number(timersOverride.tickMs) > 0 ? Number(timersOverride.tickMs) : WGG_PHYSICS.TICK_MS;
  const escapeDurationMs =
    Number(timersOverride.escapeDurationMs) > 0 ? Number(timersOverride.escapeDurationMs) : WGG_PHYSICS.ESCAPE_DURATION_MS;
  const shopFirstMs =
    Number(timersOverride.shopFirstMs) > 0 ? Number(timersOverride.shopFirstMs) : WGG_PHYSICS.SHOP_FIRST_MS;
  const shopMs =
    Number(timersOverride.shopMs) > 0 ? Number(timersOverride.shopMs) : WGG_PHYSICS.SHOP_MS;
  const levelClearMs =
    Number(timersOverride.levelClearMs) > 0 ? Number(timersOverride.levelClearMs) : WGG_PHYSICS.LEVEL_CLEAR_MS;
  const randomFn = typeof timersOverride.randomFn === 'function' ? timersOverride.randomFn : Math.random;

  function computeSeed() {
    if (timersOverride.mapSeed !== undefined && timersOverride.mapSeed !== null) {
      return Number(timersOverride.mapSeed) >>> 0;
    }
    return Math.floor(randomFn() * 0x7fffffff) >>> 0;
  }

  function ensureConfig(room) {
    if (!room.wggConfig) {
      room.wggConfig = sanitizeConfig({});
    }
    return room.wggConfig;
  }

  function clearTick(room) {
    if (room && room.wgg && room.wgg.tickHandle) {
      clearInterval(room.wgg.tickHandle);
      room.wgg.tickHandle = null;
    }
  }

  function getTotalPressure(p) {
    return clamp((Number(p.solidLevel) || 0) + (Number(p.gasLevel) || 0), 0, WGG_PHYSICS.MAX_PRESSURE);
  }

  function hasBuff(p, buffId, now) {
    return Boolean(p.buffs && p.buffs[buffId] && p.buffs[buffId] > now);
  }

  function setBuff(p, buffId, durationMs, now) {
    if (!p.buffs) p.buffs = {};
    p.buffs[buffId] = now + durationMs;
  }

  function hasMove(p, moveId) {
    return Array.isArray(p.moves) && p.moves.includes(moveId);
  }

  function isClenchProtected(p, now) {
    if (!p.alive || p.ghost) return false;
    if (p.clenching && p.clenchStamina > 0) return true;
    if (p.clenchGraceUntil && now < p.clenchGraceUntil) return true;
    return false;
  }

  function cancelClench(p) {
    p.clenching = false;
    p.clenchGraceUntil = 0;
  }

  function cancelFart(p) {
    p.fart = null;
  }

  function createEmptyInventory() {
    return [null, null, null, null];
  }

  function freeSingleToilet(wgg, player) {
    if (player.seatedSingleToiletIdx !== null && player.seatedSingleToiletIdx !== undefined) {
      const t = wgg.singleToilets[player.seatedSingleToiletIdx];
      if (t && t.occupantId === player.id) t.occupantId = null;
      player.seatedSingleToiletIdx = null;
      player.sitEndsAt = 0;
    }
  }

  function dropCarriedPoo(wgg, carrier, map) {
    if (!carrier || !carrier.carryingId) return;
    const poo = wgg.players[carrier.carryingId];
    carrier.carryingId = null;
    if (!poo) return;
    poo.carriedBy = null;
    if (map) {
      const doorOpen = wgg.locksRemaining <= 0;
      const safe = clampToWalkable(map, carrier.x - Math.sin(carrier.yaw) * 0.7, carrier.z - Math.cos(carrier.yaw) * 0.7, WGG_PHYSICS.PLAYER_RADIUS, doorOpen);
      poo.x = safe.x;
      poo.z = safe.z;
    }
    poo.y = 0;
  }

  function scatterDropItems(wgg, map, player, now) {
    const doorOpen = wgg.locksRemaining <= 0;
    let droppedCount = 0;
    for (let i = 0; i < player.inventory.length; i += 1) {
      const itemId = player.inventory[i];
      if (!itemId) continue;
      player.inventory[i] = null;
      const angle = (droppedCount / 4) * Math.PI * 2 + 0.4;
      const dist = 0.75 + (droppedCount % 2) * 0.35;
      const pos = clampToWalkable(
        map,
        player.x + Math.cos(angle) * dist,
        player.z + Math.sin(angle) * dist,
        0.35,
        doorOpen,
      );
      wgg.nextItemUid += 1;
      wgg.worldItems.push({
        uid: `it_${wgg.nextItemUid}`,
        itemId,
        x: pos.x,
        z: pos.z,
        droppedAt: now,
      });
      droppedCount += 1;
    }
    player.flashlightOn = false;
  }

  function becomePoo(wgg, map, player, now, reason, fxOut) {
    if (!player.alive) return;
    dropCarriedPoo(wgg, player, map);
    freeSingleToilet(wgg, player);
    player.alive = false;
    player.ghost = true; // ground playable poo pile!
    player.y = 0;
    player.vy = 0;
    player.clenching = false;
    player.clenchGraceUntil = 0;
    player.fart = null;
    player.grabbedUntil = 0;
    player.buffs = {};
    player.critical = false;
    player.seatedExitIdx = null;
    player.solidLevel = 0;
    player.gasLevel = 0;
    player.carriedBy = null;
    player.carryingId = null;
    player.eliminatedReason = reason || 'explosion';
    if (player.stats) player.stats.deaths += 1;
    scatterDropItems(wgg, map, player, now);
    if (Array.isArray(fxOut)) {
      fxOut.push({
        type: 'shart',
        x: player.x,
        z: player.z,
        playerId: player.id,
        eliminated: true,
        reason: player.eliminatedReason,
        ts: now,
      });
    }
    wgg.dirtyState = true;
  }

  function revivePlayer(wgg, map, player, now, opts = {}, fxOut = []) {
    const fresh = Boolean(opts.fresh);
    if (player.carriedBy) {
      const carrier = wgg.players[player.carriedBy];
      if (carrier && carrier.carryingId === player.id) carrier.carryingId = null;
      player.carriedBy = null;
    }
    player.alive = true;
    player.ghost = false;
    player.y = 0;
    player.vy = 0;
    player.solidLevel = fresh ? 0 : WGG_PHYSICS.REVIVE_MASS;
    player.gasLevel = fresh ? 0 : WGG_PHYSICS.REVIVE_GAS;
    player.critical = false;
    player.immuneUntil = now + WGG_PHYSICS.REVIVE_IMMUNE_MS;
    player.eliminatedReason = null;
    player.clenching = false;
    player.clenchGraceUntil = 0;
    player.fart = null;
    player.grabbedUntil = 0;
    player.buffs = {};

    if (opts.x !== undefined && opts.z !== undefined) {
      const safe = clampToWalkable(map, opts.x, opts.z, WGG_PHYSICS.PLAYER_RADIUS, wgg.locksRemaining <= 0);
      player.x = safe.x;
      player.z = safe.z;
    }
    // Fresh outfit (cycle goofy hat!)
    const hatIdx = Math.max(0, WGG_HATS.indexOf(player.hatId));
    player.hatId = WGG_HATS[(hatIdx + 1) % WGG_HATS.length];
    wgg.dirtyState = true;
    if (Array.isArray(fxOut)) {
      fxOut.push({
        type: fresh ? 'flush_revive' : 'revive',
        x: player.x,
        z: player.z,
        playerId: player.id,
        hatId: player.hatId,
        ts: now,
      });
    }
  }

  function applyPressure(wgg, map, player, addMass, addGas, now, reason, fxOut) {
    if (!player.alive || player.ghost || player.seatedExitIdx !== null) return;
    if (player.immuneUntil && now < player.immuneUntil) return;

    const diff = WGG_DIFFICULTIES[wgg.difficulty] || WGG_DIFFICULTIES.normal;
    let m = Number(addMass) || 0;
    let g = Number(addGas) || 0;

    if (SCARE_REASONS.has(reason)) {
      const ironMult = hasMove(player, 'kp_iron_gut') ? WGG_PHYSICS.KP_IRON_GUT_MULT : 1.0;
      m *= diff.scareMult * ironMult;
    } else if (reason === 'passive') {
      if (hasBuff(player, 'bound', now)) m *= WGG_PHYSICS.BINDER_MULT;
      if (hasBuff(player, 'gas_meds', now)) g *= WGG_PHYSICS.GAS_MEDS_GAS_MULT;
      if (isClenchProtected(player, now)) {
        m *= WGG_PHYSICS.CLENCH_GAIN_MULT;
        g *= WGG_PHYSICS.CLENCH_GAIN_MULT;
      }
    }
    // reason === 'food' (burrito) does NOT multiply by scareMult

    player.solidLevel = Math.max(0, player.solidLevel + m);
    player.gasLevel = Math.max(0, player.gasLevel + g);

    if (player.solidLevel + player.gasLevel >= WGG_PHYSICS.MAX_PRESSURE) {
      if (isClenchProtected(player, now)) {
        // Clamp at 99.5 while holding clench or within 0.6s grace buffer
        const over = player.solidLevel + player.gasLevel - WGG_PHYSICS.CLENCH_CAP_PRESSURE;
        player.gasLevel = Math.max(0, player.gasLevel - over);
        if (player.solidLevel + player.gasLevel > WGG_PHYSICS.CLENCH_CAP_PRESSURE) {
          player.solidLevel = WGG_PHYSICS.CLENCH_CAP_PRESSURE;
          player.gasLevel = 0;
        }
      } else {
        player.solidLevel = Math.min(100, player.solidLevel);
        player.gasLevel = Math.max(0, 100 - player.solidLevel);
        becomePoo(wgg, map, player, now, reason || 'explosion', fxOut);
        return;
      }
    }
    player.critical = getTotalPressure(player) >= WGG_PHYSICS.CRITICAL_THRESHOLD;
  }

  function initWorldItems(map, diff, playerCount) {
    const spawns = map.itemSpawns.slice();
    for (let i = spawns.length - 1; i > 0; i -= 1) {
      const j = Math.floor(randomFn() * (i + 1));
      const tmp = spawns[i];
      spawns[i] = spawns[j];
      spawns[j] = tmp;
    }

    const items = [];
    let uid = 0;
    const isHard = diff.id === 'hard';
    const place = (itemId, extra = {}) => {
      const spot = spawns[uid % spawns.length];
      uid += 1;
      items.push({
        uid: `it_${uid}`,
        itemId,
        x: spot.x,
        z: spot.z,
        droppedAt: 0,
        ...extra,
      });
    };
    const placeMany = (itemId, count, reduceOnHard = true) => {
      let n = count;
      if (isHard && reduceOnHard && n >= 2) n -= 1;
      for (let i = 0; i < n; i += 1) place(itemId);
    };

    // Keys (never reduced on hard)
    placeMany('key', diff.keysRequired, false);

    // Guaranteed starter flashlight in front of spawn room
    uid += 1;
    const starterPos = getStarterFlashlightPos(map);
    items.push({
      uid: `it_${uid}`,
      itemId: 'flashlight',
      x: starterPos.x,
      z: starterPos.z,
      droppedAt: 0,
    });
    placeMany('flashlight', 1, false);

    placeMany('plunger', 2);
    placeMany('poop_knife', 1);
    placeMany('toilet_paper', 3);
    placeMany('jar', 2);
    placeMany('clean_pants', Math.max(1, Math.ceil(playerCount / 2)));
    placeMany('gas_meds', 2);
    placeMany('binder', 2);
    placeMany('burrito', 1);
    placeMany('supp_jump', 1);
    placeMany('supp_sprint', 1);

    // 14 coin pickups per level (value 1–3)
    for (let i = 0; i < 14; i += 1) {
      const val = 1 + Math.floor(randomFn() * 3);
      place('coin', { value: val });
    }

    return { items, nextItemUid: uid };
  }

  function initSingleToilets(map, count) {
    const spots = map.toiletSpots.slice(0, count);
    return spots.map((s, idx) => ({
      idx,
      x: s.x,
      z: s.z,
      occupantId: null,
      discovered: false,
    }));
  }

  function computeRank(aliveCount, seatedCount, totalCount) {
    if (seatedCount <= 0) return 'F';
    const ratio = seatedCount / Math.max(1, totalCount);
    if (seatedCount === aliveCount && aliveCount === totalCount) return 'S';
    if (ratio >= 0.75) return 'A';
    if (ratio >= 0.4) return 'B';
    return 'C';
  }

  function worstRank(results) {
    if (!Array.isArray(results) || results.length === 0) return 'C';
    let best = 'S';
    for (const r of results) {
      if ((RANK_ORDER[r.rank] ?? 0) < (RANK_ORDER[best] ?? 4)) {
        best = r.rank;
      }
    }
    return best;
  }

  function buildSummary(room, wgg, won, reason) {
    const players = room.players.map((rp) => {
      const p = wgg.players[rp.id] || {};
      const st = p.stats || {};
      return {
        id: rp.id,
        name: rp.name,
        alive: Boolean(p.alive),
        ghost: Boolean(p.ghost),
        escaped: p.seatedExitIdx !== null && p.seatedExitIdx !== undefined,
        coins: p.coins || 0,
        moves: Array.isArray(p.moves) ? p.moves.slice() : [],
        kills: st.kills || 0,
        revives: st.revives || 0,
        perfectFarts: st.perfectFarts || 0,
        fingersPulled: st.fingersPulled || 0,
        deaths: st.deaths || 0,
        fartCount: st.fartCount || 0,
        keysUnlocked: st.keysUnlocked || 0,
        eliminatedReason: p.eliminatedReason || null,
      };
    });
    const aliveCount = players.filter((p) => p.alive).length;
    const seatedCount = players.filter((p) => p.escaped).length;
    return {
      won,
      reason,
      mode: wgg.mode,
      levelsCleared: wgg.levelResults.length,
      levelResults: wgg.levelResults.slice(),
      rank: won ? worstRank(wgg.levelResults) : 'F',
      aliveCount,
      seatedCount,
      totalCount: players.length,
      players,
    };
  }

  function finishGame(room, won, reason) {
    const wgg = room.wgg;
    if (!wgg || room.phase === WGG_PHASES.GAME_OVER) return;
    clearTick(room);
    room.phase = WGG_PHASES.GAME_OVER;
    wgg.phase = WGG_PHASES.GAME_OVER;
    wgg.timerEndsAt = null;
    wgg.summary = buildSummary(room, wgg, won, reason);
    wgg.dirtyState = false;
    onStateChange(room);
  }

  function startLevel(room, levelIndex, now) {
    const wgg = room.wgg;
    if (!wgg) return;
    const diff = WGG_DIFFICULTIES[wgg.difficulty] || WGG_DIFFICULTIES.normal;
    const themeId = wgg.levels[levelIndex] || 'mansion';
    const seed = computeSeed();
    const map = getMap(themeId, seed);
    const { items, nextItemUid } = initWorldItems(map, diff, room.players.length);
    const themeRoster = (WGG_MONSTER_ROSTER[themeId] && WGG_MONSTER_ROSTER[themeId][diff.id]) || { tp_mummy: 1 };

    wgg.levelIndex = levelIndex;
    wgg.themeId = themeId;
    wgg.mapId = themeId;
    wgg.mapSeed = seed;
    wgg.keysRequired = diff.keysRequired;
    wgg.locksRemaining = diff.keysRequired;
    wgg.levelStartedAt = now;
    wgg.lastTickAt = now;
    wgg.projectiles = [];
    wgg.worldItems = items;
    wgg.nextItemUid = Math.max(wgg.nextItemUid || 0, nextItemUid);
    wgg.singleToilets = initSingleToilets(map, diff.singleToilets);
    wgg.traps = map.trapSpots.map((t, idx) => ({ idx, x: t.x, z: t.z, cooldownUntil: 0 }));
    wgg.monsters = createMonsters(map, themeRoster, randomFn);
    wgg.turdSpawner = themeRoster.turdSpawner ? { nextSpawnAt: now + diff.turdSpawnEveryMs } : null;
    wgg.shopReady = {};
    wgg.pendingFx = [];

    room.players.forEach((rp, idx) => {
      const p = wgg.players[rp.id];
      if (!p) return;
      const sp = map.spawnPoints[idx % map.spawnPoints.length];
      if (p.ghost) {
        const hatIdx = Math.max(0, WGG_HATS.indexOf(p.hatId));
        p.hatId = WGG_HATS[(hatIdx + 1) % WGG_HATS.length];
      }
      // Strip keys between levels; keep all other items, coins, moves, blasterCharges, stats
      p.inventory = p.inventory.map((it) => (it === 'key' ? null : it));
      p.x = sp.x;
      p.y = 0;
      p.z = sp.z;
      p.vy = 0;
      p.yaw = 0;
      p.pitch = 0;
      p.solidLevel = WGG_PHYSICS.START_MASS;
      p.gasLevel = WGG_PHYSICS.START_GAS;
      p.clenchStamina = WGG_PHYSICS.CLENCH_STAMINA_MAX;
      p.clenching = false;
      p.clenchGraceUntil = 0;
      p.critical = false;
      p.alive = true;
      p.ghost = false;
      p.flashlightOn = false;
      p.buffs = {};
      p.fart = null;
      p.carryingId = null;
      p.carriedBy = null;
      p.grabbedUntil = 0;
      p.immuneUntil = 0;
      p.jumpscareUntil = 0;
      p.lastKnockedBy = null;
      p.lastKnockedAt = 0;
      p.seatedSingleToiletIdx = null;
      p.seatedExitIdx = null;
      p.sitEndsAt = 0;
      p.eliminatedReason = null;
      p.input = { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, sprint: false, jump: false, clench: false };
    });

    room.phase = WGG_PHASES.PLAYING;
    wgg.phase = WGG_PHASES.PLAYING;
    wgg.timerEndsAt = wgg.durationSec > 0 ? now + wgg.durationSec * 1000 : null;
    wgg.dirtyState = false;
    onStateChange(room);
  }

  function handleLevelCleared(room, now) {
    const wgg = room.wgg;
    const list = Object.values(wgg.players);
    const livingCount = list.filter((p) => p.alive && !p.ghost).length;
    const seatedPlayers = list.filter((p) => p.alive && !p.ghost && p.seatedExitIdx !== null);
    const rank = computeRank(livingCount, seatedPlayers.length, list.length);

    wgg.levelResults.push({
      theme: wgg.themeId,
      rank,
      seatedCount: seatedPlayers.length,
      aliveCount: livingCount,
      totalCount: list.length,
      durationMs: Math.max(0, now - (wgg.levelStartedAt || now)),
    });

    for (const p of seatedPlayers) {
      p.coins = (p.coins || 0) + WGG_PHYSICS.LEVEL_CLEAR_COIN_BONUS;
    }

    if (wgg.mode === 'journey' && wgg.levelIndex + 1 < wgg.levels.length) {
      room.phase = WGG_PHASES.LEVEL_CLEAR;
      wgg.phase = WGG_PHASES.LEVEL_CLEAR;
      wgg.timerEndsAt = now + levelClearMs;
      wgg.dirtyState = false;
      onStateChange(room);
    } else {
      finishGame(
        room,
        true,
        seatedPlayers.length === list.length
          ? 'Tất cả người chơi đã thoát hiểm hoàn hảo!'
          : `${seatedPlayers.length}/${list.length} người đã ngồi kịp lên bồn cầu!`,
      );
    }
  }

  function checkEndConditions(room, now) {
    const wgg = room.wgg;
    if (!wgg || (room.phase !== WGG_PHASES.PLAYING && room.phase !== WGG_PHASES.ESCAPING)) return;

    const list = Object.values(wgg.players);
    const living = list.filter((p) => p.alive && !p.ghost);
    const seated = living.filter((p) => p.seatedExitIdx !== null);

    if (living.length === 0) {
      finishGame(room, false, 'Cả đội đều đã thành cục phân trước khi tới được nhà vệ sinh!');
      return;
    }

    if (room.phase === WGG_PHASES.ESCAPING && seated.length === living.length) {
      handleLevelCleared(room, now);
      return;
    }

    if (wgg.timerEndsAt && now >= wgg.timerEndsAt) {
      if (room.phase === WGG_PHASES.ESCAPING) {
        if (seated.length > 0) {
          handleLevelCleared(room, now);
        } else {
          finishGame(room, false, 'Hết 45s thoát hiểm mà không ai ngồi kịp lên bồn cầu!');
        }
      } else {
        finishGame(room, false, 'Hết giờ màn chơi mà cửa Nhà Vệ Sinh vẫn chưa mở khóa!');
      }
    }
  }

  function resolveFartRelease(wgg, map, p, now, clientHoldMs, fxOut) {
    if (!p.fart) return { ok: false, error: 'Không đang tích hơi.' };
    const doorOpen = wgg.locksRemaining <= 0;
    const serverElapsed = Math.max(0, now - p.fart.startedAt);
    const raw = clientHoldMs !== undefined && clientHoldMs !== null && Number.isFinite(Number(clientHoldMs))
      ? Number(clientHoldMs)
      : serverElapsed;
    const hold = clamp(
      raw,
      Math.max(0, serverElapsed - WGG_PHYSICS.FART_LATENCY_SLACK_EARLY),
      serverElapsed + WGG_PHYSICS.FART_LATENCY_SLACK_LATE,
    );

    const { winStart, winEnd } = p.fart;
    p.fart = null;
    p.fartReadyAt = now + WGG_PHYSICS.FART_CD_MS;
    if (p.stats) p.stats.fartCount += 1;

    let grade = 'weak';
    if (hold < winStart) {
      grade = 'weak';
      const ratio = clamp(hold / Math.max(1, winStart), 0, 1);
      const red = WGG_PHYSICS.FART_WEAK_BASE + WGG_PHYSICS.FART_WEAK_SCALE * ratio;
      p.gasLevel = Math.max(0, p.gasLevel - red);
      alertMonstersToNoise(wgg, p.x, p.z, WGG_PHYSICS.FART_WEAK_NOISE_RADIUS, now);
      fxOut.push({ type: 'fart_weak', x: p.x, z: p.z, yaw: p.yaw, playerId: p.id, reduced: Math.round(red), ts: now });
    } else if (hold <= winEnd) {
      grade = 'perfect';
      p.gasLevel = Math.max(0, p.gasLevel - WGG_PHYSICS.FART_PERFECT_GAS);
      p.solidLevel = Math.max(0, p.solidLevel - WGG_PHYSICS.FART_PERFECT_MASS);
      setBuff(p, 'fart_boost', WGG_PHYSICS.FART_BOOST_MS, now);
      if (p.stats) p.stats.perfectFarts += 1;
      if (hasMove(p, 'kp_fartdash')) {
        const dash = resolveMovement(
          map,
          p.x,
          p.z,
          WGG_PHYSICS.PLAYER_RADIUS,
          -Math.sin(p.yaw) * WGG_PHYSICS.FART_DASH_DIST,
          -Math.cos(p.yaw) * WGG_PHYSICS.FART_DASH_DIST,
          doorOpen,
        );
        p.x = dash.x;
        p.z = dash.z;
      }
      alertMonstersToNoise(wgg, p.x, p.z, WGG_PHYSICS.FART_NOISE_RADIUS, now);
      fxOut.push({ type: 'fart_perfect', x: p.x, z: p.z, yaw: p.yaw, playerId: p.id, ts: now });
    } else {
      grade = 'strain';
      p.gasLevel = Math.max(0, p.gasLevel - WGG_PHYSICS.FART_STRAIN_GAS);
      setBuff(p, 'soiled', WGG_PHYSICS.SOILED_MS, now);
      alertMonstersToNoise(wgg, p.x, p.z, WGG_PHYSICS.FART_STRAIN_NOISE_RADIUS, now);
      fxOut.push({ type: 'shart_spill', x: p.x, z: p.z, yaw: p.yaw, playerId: p.id, ts: now });
      applyPressure(wgg, map, p, WGG_PHYSICS.FART_STRAIN_MASS, 0, now, 'fart_strain', fxOut);
    }

    p.critical = getTotalPressure(p) >= WGG_PHYSICS.CRITICAL_THRESHOLD;
    return { ok: true, grade, hold: Math.round(hold) };
  }

  function buildRealtimeSnapshot(room, viewerId) {
    const wgg = room.wgg;
    if (!wgg) return null;
    const now = Date.now();
    const me = wgg.players[viewerId];
    if (!me) return null;

    const players = Object.values(wgg.players).map((p) => {
      const rp = room.players.find((r) => r.id === p.id);
      const flags =
        (p.alive ? 1 : 0) |
        (p.ghost ? 2 : 0) |
        (p.clenching ? 4 : 0) |
        (p.critical ? 8 : 0) |
        (p.flashlightOn ? 16 : 0) |
        (p.seatedSingleToiletIdx !== null || p.seatedExitIdx !== null ? 32 : 0) |
        (p.jumpscareUntil > now ? 64 : 0) |
        ((p.grabbedUntil || 0) > now ? 128 : 0) |
        (p.fart ? 256 : 0) |
        (p.carryingId ? 512 : 0);
      return [
        p.id,
        rp ? rp.name : 'Người chơi',
        Number(p.x.toFixed(2)),
        Number(p.y.toFixed(2)),
        Number(p.z.toFixed(2)),
        Number(p.yaw.toFixed(2)),
        Number(p.pitch.toFixed(2)),
        Math.round(getTotalPressure(p)),
        flags,
        p.inventory[p.selectedSlot] || '',
        p.emoteUntil > now ? (p.emoteType === 'sos' ? 1 : p.emoteType === 'twerk' ? 2 : 0) : 0,
        p.avatarId || 'bear',
        p.hatId || 'tp_crown',
        p.carriedBy || '',
      ];
    });

    const monsters = wgg.monsters.map((m) => {
      let stateCode = 0;
      if (m.state === 'DEAD') stateCode = 4;
      else if (m.stunnedUntil > now) stateCode = 3;
      else if (m.state === 'WINDUP') stateCode = 5;
      else if (m.state === 'CHASE') stateCode = 2;
      else if (m.state === 'INVESTIGATE') stateCode = 1;
      const hpPct = m.maxHp > 0 ? Number((m.hp / m.maxHp).toFixed(2)) : 0;
      const burrowed = m.state === 'BURROWED' ? 1 : 0;
      return [
        m.id,
        Number(m.x.toFixed(2)),
        Number(m.z.toFixed(2)),
        Number(m.yaw.toFixed(2)),
        stateCode,
        m.type,
        hpPct,
        burrowed,
      ];
    });

    const items = wgg.worldItems.map((it) => [
      it.uid,
      it.itemId,
      Number(it.x.toFixed(2)),
      Number(it.z.toFixed(2)),
      it.value || 0,
    ]);
    const toilets = wgg.singleToilets.map((t) => [
      t.idx,
      Number(t.x.toFixed(2)),
      Number(t.z.toFixed(2)),
      t.occupantId || '',
      t.discovered ? 1 : 0,
    ]);
    const projectiles = wgg.projectiles.map((pr) => [
      pr.uid,
      pr.itemId,
      Number(pr.x.toFixed(2)),
      Number(pr.y.toFixed(2)),
      Number(pr.z.toFixed(2)),
    ]);

    const fxEvents = wgg.pendingFx.splice(0, wgg.pendingFx.length);
    const activeBuffs = [];
    if (me.buffs) {
      for (const [bId, until] of Object.entries(me.buffs)) {
        if (until > now) activeBuffs.push([bId, Math.max(0, until - now)]);
      }
    }

    return {
      t: now,
      phase: room.phase,
      themeId: wgg.themeId,
      mapId: wgg.themeId,
      mapSeed: wgg.mapSeed,
      levelIndex: wgg.levelIndex,
      levelCount: wgg.levels.length,
      locksRemaining: wgg.locksRemaining,
      keysRequired: wgg.keysRequired,
      doorOpen: wgg.locksRemaining <= 0,
      players,
      monsters,
      items,
      toilets,
      projectiles,
      fxEvents,
      me: {
        id: me.id,
        avatarId: me.avatarId || 'bear',
        hatId: me.hatId || 'tp_crown',
        solidLevel: Number(me.solidLevel.toFixed(1)),
        gasLevel: Number(me.gasLevel.toFixed(1)),
        totalPressure: Number(getTotalPressure(me).toFixed(1)),
        clenchStamina: Math.round(me.clenchStamina),
        clenching: Boolean(me.clenching),
        graceActive: Boolean(!me.clenching && me.clenchGraceUntil > now),
        critical: Boolean(me.critical),
        alive: Boolean(me.alive),
        ghost: Boolean(me.ghost),
        flashlightOn: Boolean(me.flashlightOn),
        inventory: me.inventory.slice(),
        selectedSlot: me.selectedSlot,
        seatedSingleToiletIdx: me.seatedSingleToiletIdx,
        seatedExitIdx: me.seatedExitIdx,
        sitRemainingMs: me.sitEndsAt > now ? Math.max(0, me.sitEndsAt - now) : 0,
        coins: me.coins || 0,
        moves: Array.isArray(me.moves) ? me.moves.slice() : [],
        buffs: activeBuffs,
        fart: me.fart
          ? {
              charging: true,
              elapsedMs: Math.max(0, now - me.fart.startedAt),
              winStart: me.fart.winStart,
              winEnd: me.fart.winEnd,
              maxMs: WGG_PHYSICS.FART_MAX_HOLD_MS,
            }
          : null,
        fartCdMs: Math.max(0, me.fartReadyAt - now),
        kickCdMs: Math.max(0, me.kickReadyAt - now),
        pokeCdMs: Math.max(0, me.pokeReadyAt - now),
        pullCdMs: Math.max(0, (me.pullReadyAt || 0) - now),
        spookCdMs: Math.max(0, me.spookReadyAt - now),
        immuneMs: Math.max(0, me.immuneUntil - now),
        grabbedMs: Math.max(0, (me.grabbedUntil || 0) - now),
        carryingId: me.carryingId || null,
        carriedBy: me.carriedBy || null,
        blasterCharges: me.blasterCharges || 0,
        jumpscareActive: me.jumpscareUntil > now,
        stats: me.stats ? { ...me.stats } : {},
      },
    };
  }

  function stepSimulation(room, now) {
    const wgg = room.wgg;
    if (!wgg) return;

    // Shop timer expiry -> start next level
    if (room.phase === WGG_PHASES.SHOP) {
      if (wgg.timerEndsAt && now >= wgg.timerEndsAt) {
        startLevel(room, wgg.nextLevelIndex || 0, now);
      }
      return;
    }

    // Level Clear timer expiry -> transition to Gas Station Shop
    if (room.phase === WGG_PHASES.LEVEL_CLEAR) {
      if (wgg.timerEndsAt && now >= wgg.timerEndsAt) {
        room.phase = WGG_PHASES.SHOP;
        wgg.phase = WGG_PHASES.SHOP;
        wgg.nextLevelIndex = wgg.levelIndex + 1;
        wgg.shopReady = {};
        wgg.timerEndsAt = now + shopMs;
        onStateChange(room);
      }
      return;
    }

    if (room.phase !== WGG_PHASES.PLAYING && room.phase !== WGG_PHASES.ESCAPING) return;

    const dt = Math.min(0.15, Math.max(0.01, (now - wgg.lastTickAt) / 1000));
    wgg.lastTickAt = now;

    const map = getMap(wgg.themeId, wgg.mapSeed);
    const diff = WGG_DIFFICULTIES[wgg.difficulty] || WGG_DIFFICULTIES.normal;
    const doorOpen = wgg.locksRemaining <= 0;
    const fxOut = wgg.pendingFx;

    // 1. Update players
    for (const p of Object.values(wgg.players)) {
      const inp = p.input || {};
      p.yaw = Number.isFinite(inp.yaw) ? inp.yaw : p.yaw;
      p.pitch = Number.isFinite(inp.pitch) ? clamp(inp.pitch, -1.2, 1.2) : p.pitch;

      // Ground playable poo pile
      if (p.ghost) {
        if (p.carriedBy) {
          const carrier = wgg.players[p.carriedBy];
          if (!carrier || !carrier.alive || carrier.ghost) {
            p.carriedBy = null;
            p.y = 0;
          } else {
            p.x = carrier.x - Math.sin(carrier.yaw) * 0.6;
            p.z = carrier.z - Math.cos(carrier.yaw) * 0.6;
            p.y = 1.0;
          }
          continue;
        }
        p.y = 0;
        let moveX = Number(inp.moveX) || 0;
        let moveZ = Number(inp.moveZ) || 0;
        const mag = Math.hypot(moveX, moveZ);
        if (mag > 1) {
          moveX /= mag;
          moveZ /= mag;
        }
        if (mag > 0.01) {
          const sinY = Math.sin(p.yaw);
          const cosY = Math.cos(p.yaw);
          const wx = moveX * cosY - moveZ * sinY;
          const wz = -moveX * sinY - moveZ * cosY;
          const speed = WGG_PHYSICS.POO_SPEED;
          const next = resolveMovement(map, p.x, p.z, WGG_PHYSICS.PLAYER_RADIUS, wx * speed * dt, wz * speed * dt, doorOpen, { solidPits: true });
          p.x = next.x;
          p.z = next.z;
        }
        continue;
      }

      if (!p.alive) continue;

      // Auto-release perfect fart if held past max hold time
      if (p.fart && now - p.fart.startedAt >= WGG_PHYSICS.FART_MAX_HOLD_MS) {
        resolveFartRelease(wgg, map, p, now, WGG_PHYSICS.FART_MAX_HOLD_MS, fxOut);
        if (!p.alive) continue;
      }

      // Seated on single toilet completion
      if (p.seatedSingleToiletIdx !== null && now >= p.sitEndsAt) {
        freeSingleToilet(wgg, p);
        p.solidLevel = 0;
        p.gasLevel = 0;
        p.critical = false;
        fxOut.push({ type: 'flush', x: p.x, z: p.z, playerId: p.id, ts: now });
      }

      // Handle Clench + 0.6s grace buffer
      const wantsClench = Boolean(inp.clench) && p.seatedExitIdx === null && p.seatedSingleToiletIdx === null;
      if (wantsClench && p.clenchStamina > 0) {
        p.clenching = true;
        p.clenchGraceUntil = 0;
        p.clenchStamina = Math.max(0, p.clenchStamina - WGG_PHYSICS.CLENCH_DRAIN_PER_SEC * dt);
        if (p.clenchStamina <= 0) {
          p.clenching = false;
          p.clenchGraceUntil = 0;
        }
      } else {
        if (p.clenching && p.clenchStamina > 0) {
          p.clenchGraceUntil = now + WGG_PHYSICS.CLENCH_GRACE_MS;
        }
        p.clenching = false;
        p.clenchStamina = Math.min(WGG_PHYSICS.CLENCH_STAMINA_MAX, p.clenchStamina + WGG_PHYSICS.CLENCH_REGEN_PER_SEC * dt);
      }

      // Movement (frozen while seated or grabbed by TP Mummy)
      let isSprinting = false;
      const isGrabbed = now < (p.grabbedUntil || 0);
      if (p.seatedSingleToiletIdx === null && p.seatedExitIdx === null && !isGrabbed) {
        let moveX = Number(inp.moveX) || 0;
        let moveZ = Number(inp.moveZ) || 0;
        const mag = Math.hypot(moveX, moveZ);
        if (mag > 1) {
          moveX /= mag;
          moveZ /= mag;
        }
        const suppSprint = hasBuff(p, 'supp_sprint', now);
        isSprinting = Boolean(inp.sprint) && mag > 0.1 && !p.clenching && !p.fart;
        let speed = isSprinting ? WGG_PHYSICS.SPRINT_SPEED : WGG_PHYSICS.WALK_SPEED;
        if (p.critical && !(isSprinting && suppSprint)) speed *= WGG_PHYSICS.CRITICAL_SPEED_MULT;
        if (p.clenching) speed *= WGG_PHYSICS.CLENCH_SPEED_MULT;
        if (hasBuff(p, 'fart_boost', now)) speed *= WGG_PHYSICS.FART_BOOST_MULT;
        if (hasBuff(p, 'soiled', now)) speed *= WGG_PHYSICS.SOILED_MULT;
        if (hasBuff(p, 'burrito', now)) speed *= WGG_PHYSICS.BURRITO_SPEED_MULT;
        if (isSprinting && suppSprint) speed *= WGG_PHYSICS.SUPP_SPRINT_MULT;
        if (p.carryingId) speed *= WGG_PHYSICS.CARRY_SPEED_MULT;
        if (p.fart) speed *= 0.8;

        const sinY = Math.sin(p.yaw);
        const cosY = Math.cos(p.yaw);
        const wx = moveX * cosY - moveZ * sinY;
        const wz = -moveX * sinY - moveZ * cosY;

        if (mag > 0.01) {
          const next = resolveMovement(map, p.x, p.z, WGG_PHYSICS.PLAYER_RADIUS, wx * speed * dt, wz * speed * dt, doorOpen);
          p.x = next.x;
          p.z = next.z;
          if (isSprinting) {
            alertMonstersToNoise(wgg, p.x, p.z, WGG_PHYSICS.SPRINT_NOISE_RADIUS, now);
          }
        }

        // Jump physics
        if (inp.jump && p.y <= 0.001) {
          if (hasBuff(p, 'supp_jump', now)) {
            if (p.gasLevel >= WGG_PHYSICS.SUPP_JUMP_MIN_GAS) {
              p.gasLevel = Math.max(0, p.gasLevel - WGG_PHYSICS.SUPP_JUMP_GAS);
              p.vy = WGG_PHYSICS.JUMP_VELOCITY * WGG_PHYSICS.SUPP_JUMP_MULT;
              fxOut.push({ type: 'fart_jump', x: p.x, z: p.z, playerId: p.id, ts: now });
            } else {
              p.vy = WGG_PHYSICS.JUMP_VELOCITY;
            }
          } else {
            p.vy = WGG_PHYSICS.JUMP_VELOCITY;
            applyPressure(wgg, map, p, 0, WGG_PHYSICS.JUMP_GAS_SPIKE, now, 'jump', fxOut);
          }
        }
        if (p.y > 0 || p.vy > 0) {
          p.vy -= WGG_PHYSICS.GRAVITY * dt;
          p.y += p.vy * dt;
          if (p.y <= 0) {
            p.y = 0;
            p.vy = 0;
          }
        }
      }

      if (!p.alive) continue;

      // Abyss pit check (only when grounded!)
      if (p.y <= 0.05 && isInPit(map, p.x, p.z)) {
        const reason = p.lastKnockedBy && now - (p.lastKnockedAt || 0) < 1500 ? 'kicked_abyss' : 'abyss';
        becomePoo(wgg, map, p, now, reason, fxOut);
        const safe = clampToWalkable(map, p.x, p.z, WGG_PHYSICS.PLAYER_RADIUS, doorOpen);
        p.x = safe.x;
        p.z = safe.z;
        fxOut.push({ type: 'fall_abyss', x: p.x, z: p.z, playerId: p.id, reason, ts: now });
        continue;
      }

      // Auto-collect coins on walkover
      for (let i = wgg.worldItems.length - 1; i >= 0; i -= 1) {
        const it = wgg.worldItems[i];
        if (it.itemId !== 'coin') continue;
        if (Math.hypot(it.x - p.x, it.z - p.z) <= WGG_PHYSICS.COIN_PICKUP_RADIUS) {
          const val = it.value || 1;
          p.coins = (p.coins || 0) + val;
          wgg.worldItems.splice(i, 1);
          fxOut.push({ type: 'coin', x: it.x, z: it.z, value: val, playerId: p.id, ts: now });
        }
      }

      // Mark nearby single toilets discovered for minimap
      for (const t of wgg.singleToilets) {
        if (!t.discovered && Math.hypot(t.x - p.x, t.z - p.z) <= 8.5) {
          t.discovered = true;
        }
      }

      // Passive + exertion pressure (sprint ONLY adds gas, never mass!)
      const addMass = diff.passiveMassPerSec * dt;
      const sprintGas = isSprinting && !hasBuff(p, 'burrito', now) && !hasBuff(p, 'supp_sprint', now)
        ? WGG_PHYSICS.SPRINT_GAS_PER_SEC * dt
        : 0;
      const carryGas = p.carryingId ? WGG_PHYSICS.CARRY_GAS_PER_SEC * dt : 0;
      const addGas = diff.passiveGasPerSec * dt + sprintGas + carryGas;
      applyPressure(wgg, map, p, addMass, addGas, now, 'passive', fxOut);

      // Environmental scare traps (mass only)
      for (const trap of wgg.traps) {
        if (now < trap.cooldownUntil) continue;
        if (Math.hypot(trap.x - p.x, trap.z - p.z) <= WGG_PHYSICS.TRAP_TRIGGER_RANGE) {
          trap.cooldownUntil = now + WGG_PHYSICS.TRAP_CD_MS;
          p.jumpscareUntil = now + 500;
          cancelFart(p);
          applyPressure(wgg, map, p, WGG_PHYSICS.TRAP_MASS, 0, now, 'trap', fxOut);
          fxOut.push({ type: 'trap', x: trap.x, z: trap.z, playerId: p.id, ts: now });
        }
      }
    }

    // 2. Step thrown projectiles
    for (let i = wgg.projectiles.length - 1; i >= 0; i -= 1) {
      const pr = wgg.projectiles[i];
      pr.vy -= WGG_PHYSICS.GRAVITY * dt;
      const nx = pr.x + pr.vx * dt;
      const nz = pr.z + pr.vz * dt;
      const ny = pr.y + pr.vy * dt;

      let hitWall = false;
      const resolved = resolveMovement(map, pr.x, pr.z, 0.25, pr.vx * dt, pr.vz * dt, doorOpen);
      if (Math.hypot(resolved.x - nx, resolved.z - nz) > 0.05) {
        hitWall = true;
      }
      pr.x = resolved.x;
      pr.z = resolved.z;
      pr.y = Math.max(0.2, ny);

      // Check monster hit (skip dead & burrowed)
      let hitMonster = null;
      for (const m of wgg.monsters) {
        if (m.state === 'DEAD' || m.state === 'BURROWED') continue;
        if (Math.hypot(m.x - pr.x, m.z - pr.z) <= (m.radius || 0.5) + 0.4) {
          hitMonster = m;
          break;
        }
      }

      // Check teammate hit
      let hitTarget = null;
      if (wgg.allowSabotage) {
        for (const p of Object.values(wgg.players)) {
          if (!p.alive || p.ghost || p.id === pr.ownerId) continue;
          if (Math.hypot(p.x - pr.x, p.z - pr.z) <= WGG_PHYSICS.THROW_HIT_RADIUS) {
            hitTarget = p;
            break;
          }
        }
      }

      const hitGround = pr.y <= 0.21;

      if (pr.itemId === 'jar_full' && (hitWall || hitMonster || hitTarget || hitGround)) {
        // AoE gas cloud explosion
        const radius = WGG_PHYSICS.GAS_CLOUD_RADIUS;
        for (const m of wgg.monsters) {
          if (m.state === 'DEAD' || m.state === 'BURROWED') continue;
          if (Math.hypot(m.x - pr.x, m.z - pr.z) <= radius) {
            damageMonster(wgg, map, m, WGG_PHYSICS.GAS_CLOUD_DMG, WGG_PHYSICS.GAS_CLOUD_STUN_MS, now, pr.ownerId, fxOut);
          }
        }
        if (wgg.allowSabotage) {
          for (const p of Object.values(wgg.players)) {
            if (!p.alive || p.ghost || p.id === pr.ownerId) continue;
            if (Math.hypot(p.x - pr.x, p.z - pr.z) <= radius) {
              p.jumpscareUntil = now + 400;
              applyPressure(wgg, map, p, 0, WGG_PHYSICS.GAS_CLOUD_PLAYER_GAS, now, 'throw_hit', fxOut);
            }
          }
        }
        fxOut.push({ type: 'gas_cloud', x: pr.x, z: pr.z, radius, playerId: pr.ownerId, ts: now });
        wgg.projectiles.splice(i, 1);
        continue;
      }

      if (pr.itemId === 'toilet_paper' && (hitMonster || hitTarget)) {
        if (hitMonster) {
          const mult = hitMonster.type === 'tp_mummy' ? WGG_PHYSICS.TP_MUMMY_MULT : 1;
          damageMonster(wgg, map, hitMonster, WGG_PHYSICS.TP_DMG * mult, 800, now, pr.ownerId, fxOut);
        } else if (hitTarget) {
          applyPressure(wgg, map, hitTarget, WGG_PHYSICS.TP_HIT_PLAYER_MASS, 0, now, 'tp_hit', fxOut);
          fxOut.push({ type: 'tp_wrap', x: hitTarget.x, z: hitTarget.z, targetId: hitTarget.id, ts: now });
        }
        wgg.projectiles.splice(i, 1);
        continue;
      }

      if (hitTarget) {
        freeSingleToilet(wgg, hitTarget);
        hitTarget.lastKnockedBy = pr.ownerId;
        hitTarget.lastKnockedAt = now;
        applyPressure(wgg, map, hitTarget, WGG_PHYSICS.THROW_HIT_MASS, 0, now, 'throw_hit', fxOut);
        fxOut.push({ type: 'throw_hit', x: pr.x, z: pr.z, targetId: hitTarget.id, ts: now });
      }

      if (hitWall || hitMonster || hitTarget || hitGround) {
        const dropPos = clampToWalkable(map, pr.x, pr.z, 0.35, doorOpen);
        wgg.nextItemUid += 1;
        wgg.worldItems.push({
          uid: `it_${wgg.nextItemUid}`,
          itemId: pr.itemId,
          x: dropPos.x,
          z: dropPos.z,
          droppedAt: now,
        });
        wgg.projectiles.splice(i, 1);
      }
    }

    // 3. Step Monster AI
    stepMonsters(
      wgg,
      map,
      dt,
      now,
      diff,
      {
        applyPressure,
        cancelClench,
        cancelFart,
        dropCarried: dropCarriedPoo,
      },
      fxOut,
      randomFn,
    );

    // 4. End / level-clear conditions
    checkEndConditions(room, now);
    if (wgg.dirtyState && room.phase !== WGG_PHASES.GAME_OVER && room.phase !== WGG_PHASES.LEVEL_CLEAR) {
      wgg.dirtyState = false;
      onStateChange(room);
    }
  }

  function initRoom(room) {
    ensureConfig(room);
  }

  function destroyRoom(room) {
    clearTick(room);
  }

  function updateConfig(room, requesterId, patch = {}) {
    if (room.phase !== WGG_PHASES.LOBBY) {
      return { ok: false, error: 'Chỉ đổi cấu hình khi đang ở sảnh chờ.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được đổi cấu hình.' };
    }
    const curr = ensureConfig(room);
    room.wggConfig = sanitizeConfig({ ...curr, ...(patch || {}) });
    return { ok: true };
  }

  function startGame(room, requesterId) {
    if (room.phase !== WGG_PHASES.LOBBY) {
      return { ok: false, error: 'Ván đang diễn ra.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được bắt đầu.' };
    }
    if (room.players.length < WGG_PHYSICS.MIN_PLAYERS) {
      return { ok: false, error: `Cần tối thiểu ${WGG_PHYSICS.MIN_PLAYERS} người chơi.` };
    }
    if (room.players.length > WGG_PHYSICS.MAX_PLAYERS) {
      return { ok: false, error: `Tối đa ${WGG_PHYSICS.MAX_PLAYERS} người chơi.` };
    }

    clearTick(room);
    const cfg = ensureConfig(room);
    const diff = WGG_DIFFICULTIES[cfg.difficulty] || WGG_DIFFICULTIES.normal;
    const now = Date.now();
    const levels = cfg.mode === 'journey' ? WGG_JOURNEY.slice() : [cfg.mapId];

    const players = {};
    room.players.forEach((rp, idx) => {
      players[rp.id] = {
        id: rp.id,
        avatarId: rp.avatarId || 'bear',
        hatId: WGG_HATS[idx % WGG_HATS.length],
        x: 0,
        y: 0,
        z: 0,
        vy: 0,
        yaw: 0,
        pitch: 0,
        solidLevel: WGG_PHYSICS.START_MASS,
        gasLevel: WGG_PHYSICS.START_GAS,
        clenchStamina: WGG_PHYSICS.CLENCH_STAMINA_MAX,
        clenching: false,
        clenchGraceUntil: 0,
        critical: false,
        alive: true,
        ghost: false,
        flashlightOn: false,
        inventory: createEmptyInventory(),
        selectedSlot: 0,
        blasterCharges: 0,
        coins: diff.startCoins,
        moves: [],
        buffs: {},
        fart: null,
        carryingId: null,
        carriedBy: null,
        grabbedUntil: 0,
        lastKnockedBy: null,
        lastKnockedAt: 0,
        seatedSingleToiletIdx: null,
        seatedExitIdx: null,
        sitEndsAt: 0,
        fartReadyAt: 0,
        kickReadyAt: 0,
        pokeReadyAt: 0,
        pullReadyAt: 0,
        weaponReadyAt: 0,
        spookReadyAt: 0,
        immuneUntil: 0,
        jumpscareUntil: 0,
        emoteType: null,
        emoteUntil: 0,
        emoteReadyAt: 0,
        eliminatedReason: null,
        stats: {
          kills: 0,
          revives: 0,
          perfectFarts: 0,
          fingersPulled: 0,
          deaths: 0,
          fartCount: 0,
          keysUnlocked: 0,
        },
        input: { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, sprint: false, jump: false, clench: false },
      };
    });

    room.wgg = {
      phase: WGG_PHASES.LOBBY,
      mode: cfg.mode,
      levels,
      levelIndex: 0,
      nextLevelIndex: 0,
      themeId: levels[0],
      mapId: levels[0],
      mapSeed: computeSeed(),
      difficulty: cfg.difficulty,
      allowSabotage: cfg.allowSabotage,
      durationSec: cfg.durationSec,
      keysRequired: diff.keysRequired,
      locksRemaining: diff.keysRequired,
      timerEndsAt: null,
      levelStartedAt: now,
      lastTickAt: now,
      players,
      monsters: [],
      turdSpawner: null,
      worldItems: [],
      nextItemUid: 0,
      singleToilets: [],
      traps: [],
      projectiles: [],
      pendingFx: [],
      shopReady: {},
      levelResults: [],
      summary: null,
      dirtyState: false,
      tickHandle: null,
    };

    if (cfg.mode === 'journey') {
      room.phase = WGG_PHASES.SHOP;
      room.wgg.phase = WGG_PHASES.SHOP;
      room.wgg.nextLevelIndex = 0;
      room.wgg.shopReady = {};
      room.wgg.timerEndsAt = now + shopFirstMs;
      onStateChange(room);
    } else {
      startLevel(room, 0, now);
    }

    room.wgg.tickHandle = setInterval(() => {
      const tNow = Date.now();
      stepSimulation(room, tNow);
      if (room.wgg && (room.phase === WGG_PHASES.PLAYING || room.phase === WGG_PHASES.ESCAPING)) {
        onRealtimeTick(room, (viewerId) => buildRealtimeSnapshot(room, viewerId));
      }
    }, tickMs);
    if (room.wgg.tickHandle && typeof room.wgg.tickHandle.unref === 'function') {
      room.wgg.tickHandle.unref();
    }

    const initTimer = setTimeout(() => {
      if (room.wgg && (room.phase === WGG_PHASES.PLAYING || room.phase === WGG_PHASES.ESCAPING)) {
        onRealtimeTick(room, (viewerId) => buildRealtimeSnapshot(room, viewerId));
      }
    }, 20);
    if (initTimer && typeof initTimer.unref === 'function') {
      initTimer.unref();
    }

    return { ok: true };
  }

  function restartToLobby(room, requesterId) {
    if (requesterId && room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được về sảnh.' };
    }
    clearTick(room);
    room.phase = WGG_PHASES.LOBBY;
    room.wgg = null;
    return { ok: true };
  }

  function handleRealtimeInput(room, playerId, data) {
    const wgg = room.wgg;
    if (!wgg || (room.phase !== WGG_PHASES.PLAYING && room.phase !== WGG_PHASES.ESCAPING)) {
      return { ok: false };
    }
    const p = wgg.players[playerId];
    if (!p) return { ok: false };
    const hasPayloadKeys =
      data && typeof data === 'object' && data.payload && typeof data.payload === 'object' && Object.keys(data.payload).length > 0;
    const payload = hasPayloadKeys
      ? data.payload
      : data && typeof data === 'object' && data.event && typeof data.event === 'object'
        ? data.event
        : data || {};
    p.input = {
      moveX: clamp(Number(payload.moveX) || 0, -1, 1),
      moveZ: clamp(Number(payload.moveZ) || 0, -1, 1),
      yaw: Number.isFinite(Number(payload.yaw)) ? Number(payload.yaw) : p.yaw,
      pitch: clamp(Number(payload.pitch) || 0, -1.2, 1.2),
      sprint: Boolean(payload.sprint),
      jump: Boolean(payload.jump),
      clench: Boolean(payload.clench),
    };
    return { ok: true };
  }

  function findNearestWorldItem(wgg, x, z, maxRange) {
    let bestIdx = -1;
    let bestDist = maxRange;
    for (let i = 0; i < wgg.worldItems.length; i += 1) {
      const it = wgg.worldItems[i];
      if (it.itemId === 'coin') continue; // coins are auto-collected
      const d = Math.hypot(it.x - x, it.z - z);
      if (d <= bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function findNearestTeammate(wgg, actor, maxRange) {
    let best = null;
    let bestDist = maxRange;
    for (const p of Object.values(wgg.players)) {
      if (p.id === actor.id || !p.alive || p.ghost) continue;
      const d = Math.hypot(p.x - actor.x, p.z - actor.z);
      if (d <= bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  function findNearestPoo(wgg, actor, maxRange) {
    let best = null;
    let bestDist = maxRange;
    for (const p of Object.values(wgg.players)) {
      if (p.id === actor.id || !p.ghost || p.carriedBy) continue;
      const d = Math.hypot(p.x - actor.x, p.z - actor.z);
      if (d <= bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  function findNearestMonster(wgg, x, z, maxRange) {
    let best = null;
    let bestDist = maxRange;
    for (const m of wgg.monsters) {
      if (m.state === 'DEAD' || m.state === 'BURROWED') continue;
      const d = Math.hypot(m.x - x, m.z - z);
      if (d <= bestDist) {
        bestDist = d;
        best = m;
      }
    }
    return best;
  }

  function throwSelectedItem(room, wgg, p, now) {
    const itemId = p.inventory[p.selectedSlot];
    if (!itemId) return { ok: false, error: 'Ô đồ đang trống.' };
    p.inventory[p.selectedSlot] = null;
    if (itemId === 'flashlight') p.flashlightOn = false;
    const dirX = -Math.sin(p.yaw);
    const dirZ = -Math.cos(p.yaw);
    wgg.nextItemUid += 1;
    wgg.projectiles.push({
      uid: `pr_${wgg.nextItemUid}`,
      itemId,
      ownerId: p.id,
      x: p.x + dirX * 0.6,
      y: 1.25,
      z: p.z + dirZ * 0.6,
      vx: dirX * WGG_PHYSICS.THROW_SPEED,
      vy: WGG_PHYSICS.THROW_UP_VELOCITY,
      vz: dirZ * WGG_PHYSICS.THROW_SPEED,
    });
    wgg.pendingFx.push({ type: 'throw', itemId, x: p.x, z: p.z, playerId: p.id, ts: now });
    return { ok: true, itemId };
  }

  function handleGrab(room, wgg, p, now) {
    if (!p.alive || p.ghost) return { ok: false, error: 'Cục phân không thể nhặt đồ.' };
    const emptySlot = p.inventory.indexOf(null);
    if (emptySlot === -1) return { ok: false, error: 'Túi đồ đã đầy (4/4).' };
    const idx = findNearestWorldItem(wgg, p.x, p.z, WGG_PHYSICS.GRAB_RANGE);
    if (idx === -1) return { ok: false, error: 'Không có vật phẩm nào ở gần.' };
    const [picked] = wgg.worldItems.splice(idx, 1);
    p.inventory[emptySlot] = picked.itemId;
    p.selectedSlot = emptySlot;
    if (picked.itemId === 'bumtek_blaster') {
      p.blasterCharges = (p.blasterCharges || 0) + WGG_PHYSICS.BLASTER_CHARGES;
    }
    wgg.pendingFx.push({ type: 'pickup', itemId: picked.itemId, x: picked.x, z: picked.z, playerId: p.id, ts: now });
    return { ok: true, itemId: picked.itemId, slot: emptySlot };
  }

  function handleUnlockDoor(room, wgg, p, now) {
    if (wgg.locksRemaining <= 0) return { ok: false, error: 'Cửa đã mở rồi.' };
    const map = getMap(wgg.themeId, wgg.mapSeed);
    const dist = Math.hypot(map.exitDoor.x - p.x, map.exitDoor.z - p.z);
    if (dist > WGG_PHYSICS.INTERACT_RANGE) return { ok: false, error: 'Hãy đến gần cửa Nhà Vệ Sinh.' };
    const keyIdx = p.inventory.indexOf('key');
    if (keyIdx === -1) return { ok: false, error: 'Cần Chìa khóa Nhà Vệ Sinh.' };

    p.inventory[keyIdx] = null;
    if (p.stats) p.stats.keysUnlocked += 1;
    wgg.locksRemaining = Math.max(0, wgg.locksRemaining - 1);
    wgg.pendingFx.push({
      type: 'unlock',
      x: map.exitDoor.x,
      z: map.exitDoor.z,
      locksRemaining: wgg.locksRemaining,
      playerId: p.id,
      ts: now,
    });

    if (wgg.locksRemaining === 0 && room.phase === WGG_PHASES.PLAYING) {
      room.phase = WGG_PHASES.ESCAPING;
      wgg.phase = WGG_PHASES.ESCAPING;
      wgg.timerEndsAt = now + escapeDurationMs;
      wgg.dirtyState = true;
    } else {
      wgg.dirtyState = true;
    }
    return { ok: true, locksRemaining: wgg.locksRemaining };
  }

  function handleUseItem(room, wgg, p, now) {
    if (!p.alive || p.ghost) return { ok: false, error: 'Cục phân không thể dùng đồ.' };
    const itemId = p.inventory[p.selectedSlot];
    if (!itemId) return { ok: false, error: 'Ô đồ đang trống.' };
    const map = getMap(wgg.themeId, wgg.mapSeed);
    const doorOpen = wgg.locksRemaining <= 0;

    if (itemId === 'key') return handleUnlockDoor(room, wgg, p, now);

    if (itemId === 'flashlight') {
      p.flashlightOn = !p.flashlightOn;
      return { ok: true, flashlightOn: p.flashlightOn };
    }

    if (itemId === 'clean_pants') {
      const poo = findNearestPoo(wgg, p, WGG_PHYSICS.REVIVE_RANGE);
      if (!poo) return { ok: false, error: 'Không có đồng đội nào đang là cục phân ở gần.' };
      p.inventory[p.selectedSlot] = null;
      revivePlayer(wgg, map, poo, now, { fresh: false }, wgg.pendingFx);
      if (p.stats) p.stats.revives += 1;
      return { ok: true, revived: poo.id, method: 'clean_pants' };
    }

    if (itemId === 'toilet_paper') {
      return throwSelectedItem(room, wgg, p, now);
    }

    if (itemId === 'jar') {
      if (p.gasLevel < WGG_PHYSICS.JAR_FILL_MIN_GAS) {
        return { ok: false, error: `Cần gas ≥ ${WGG_PHYSICS.JAR_FILL_MIN_GAS} để đóng lọ.` };
      }
      p.gasLevel = Math.max(0, p.gasLevel - WGG_PHYSICS.JAR_FILL_GAS);
      p.inventory[p.selectedSlot] = 'jar_full';
      p.critical = getTotalPressure(p) >= WGG_PHYSICS.CRITICAL_THRESHOLD;
      wgg.pendingFx.push({ type: 'jar_fill', x: p.x, z: p.z, playerId: p.id, ts: now });
      return { ok: true, filled: true };
    }

    if (itemId === 'jar_full') {
      return { ok: false, error: 'Hãy ném (G) Lọ rắm về phía quái!' };
    }

    if (itemId === 'gas_meds') {
      p.inventory[p.selectedSlot] = null;
      p.gasLevel = Math.max(0, p.gasLevel - WGG_PHYSICS.GAS_MEDS_GAS);
      setBuff(p, 'gas_meds', WGG_PHYSICS.GAS_MEDS_MS, now);
      p.critical = getTotalPressure(p) >= WGG_PHYSICS.CRITICAL_THRESHOLD;
      wgg.pendingFx.push({ type: 'use_meds', itemId, x: p.x, z: p.z, playerId: p.id, ts: now });
      return { ok: true, used: itemId };
    }

    if (itemId === 'binder') {
      p.inventory[p.selectedSlot] = null;
      p.solidLevel = Math.max(0, p.solidLevel - WGG_PHYSICS.BINDER_MASS);
      setBuff(p, 'bound', WGG_PHYSICS.BINDER_MS, now);
      p.critical = getTotalPressure(p) >= WGG_PHYSICS.CRITICAL_THRESHOLD;
      wgg.pendingFx.push({ type: 'use_meds', itemId, x: p.x, z: p.z, playerId: p.id, ts: now });
      return { ok: true, used: itemId };
    }

    if (itemId === 'burrito') {
      p.inventory[p.selectedSlot] = null;
      setBuff(p, 'burrito', WGG_PHYSICS.BURRITO_MS, now);
      applyPressure(wgg, map, p, WGG_PHYSICS.BURRITO_MASS, 0, now, 'food', wgg.pendingFx);
      wgg.pendingFx.push({ type: 'use_food', itemId, x: p.x, z: p.z, playerId: p.id, ts: now });
      return { ok: true, used: itemId };
    }

    if (itemId === 'supp_jump' || itemId === 'supp_sprint') {
      p.inventory[p.selectedSlot] = null;
      setBuff(p, itemId, WGG_PHYSICS.SUPP_MS, now);
      wgg.pendingFx.push({ type: 'supp_use', itemId, x: p.x, z: p.z, playerId: p.id, ts: now });
      return { ok: true, used: itemId };
    }

    if (itemId === 'bumtek_blaster') {
      if ((p.blasterCharges || 0) <= 0) {
        p.inventory[p.selectedSlot] = null;
        return { ok: false, error: 'Súng hơi đã hết đạn.' };
      }
      p.blasterCharges -= 1;
      if (p.blasterCharges <= 0) p.inventory[p.selectedSlot] = null;
      const fwdX = -Math.sin(p.yaw);
      const fwdZ = -Math.cos(p.yaw);
      let bestM = null;
      let bestD = WGG_PHYSICS.BLASTER_RANGE;
      for (const m of wgg.monsters) {
        if (m.state === 'DEAD' || m.state === 'BURROWED') continue;
        const dx = m.x - p.x;
        const dz = m.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d > bestD || d < 0.01) continue;
        const dot = (dx / d) * fwdX + (dz / d) * fwdZ;
        if (dot >= WGG_PHYSICS.BLASTER_CONE_COS && hasLineOfSight(map, p.x, p.z, m.x, m.z, doorOpen)) {
          bestD = d;
          bestM = m;
        }
      }
      if (bestM) {
        damageMonster(wgg, map, bestM, WGG_PHYSICS.BLASTER_DMG, WGG_PHYSICS.BLASTER_STUN_MS, now, p.id, wgg.pendingFx);
      }
      wgg.pendingFx.push({ type: 'blaster_shot', x: p.x, z: p.z, yaw: p.yaw, hit: Boolean(bestM), playerId: p.id, ts: now });
      return { ok: true, hit: bestM ? bestM.id : null, charges: p.blasterCharges };
    }

    if (itemId === 'plunger' || itemId === 'poop_knife') {
      if (now < (p.weaponReadyAt || 0)) {
        return { ok: false, error: 'Đang hồi chiêu vung vũ khí.' };
      }
      const isKnife = itemId === 'poop_knife';
      const range = isKnife ? WGG_PHYSICS.KNIFE_RANGE : WGG_PHYSICS.PLUNGER_RANGE;
      const cd = isKnife ? WGG_PHYSICS.KNIFE_CD_MS : WGG_PHYSICS.PLUNGER_CD_MS;
      const dmg = isKnife ? WGG_PHYSICS.KNIFE_DMG : WGG_PHYSICS.PLUNGER_DMG;
      const stun = isKnife ? 300 : WGG_PHYSICS.PLUNGER_STUN_MS;
      const mKnock = isKnife ? 0.8 : WGG_PHYSICS.PLUNGER_MONSTER_KNOCKBACK;
      const pKnock = isKnife ? WGG_PHYSICS.KNIFE_KNOCKBACK : WGG_PHYSICS.PLUNGER_KNOCKBACK;

      p.weaponReadyAt = now + cd;
      applyPressure(wgg, map, p, 0, WGG_PHYSICS.SWING_GAS, now, 'exertion', wgg.pendingFx);

      const m = findNearestMonster(wgg, p.x, p.z, range);
      if (m) {
        const dx = m.x - p.x;
        const dz = m.z - p.z;
        const len = Math.max(0.01, Math.hypot(dx, dz));
        const pushed = resolveMovement(map, m.x, m.z, m.radius, (dx / len) * mKnock, (dz / len) * mKnock, false, { solidPits: true });
        m.x = pushed.x;
        m.z = pushed.z;
        damageMonster(wgg, map, m, dmg, stun, now, p.id, wgg.pendingFx);
        return { ok: true, hit: 'monster', monsterId: m.id };
      }

      if (!wgg.allowSabotage) {
        return { ok: true, hit: null };
      }

      const target = findNearestTeammate(wgg, p, range);
      if (!target) return { ok: true, hit: null };
      const dx = target.x - p.x;
      const dz = target.z - p.z;
      const len = Math.max(0.01, Math.hypot(dx, dz));
      const pushed = resolveMovement(map, target.x, target.z, WGG_PHYSICS.PLAYER_RADIUS, (dx / len) * pKnock, (dz / len) * pKnock, doorOpen);
      target.x = pushed.x;
      target.z = pushed.z;
      freeSingleToilet(wgg, target);
      target.lastKnockedBy = p.id;
      target.lastKnockedAt = now;
      if (!isKnife) cancelClench(target);
      applyPressure(
        wgg,
        map,
        target,
        isKnife ? WGG_PHYSICS.KNIFE_HIT_PLAYER_MASS : WGG_PHYSICS.KICK_MASS,
        isKnife ? 0 : WGG_PHYSICS.KICK_GAS,
        now,
        isKnife ? 'knife' : 'plunger',
        wgg.pendingFx,
      );
      wgg.pendingFx.push({ type: 'kick', itemId, x: target.x, z: target.z, targetId: target.id, ts: now });
      return { ok: true, hit: target.id };
    }

    return { ok: false, error: 'Vật phẩm không hợp lệ.' };
  }

  function handleInteract(room, wgg, p, now) {
    if (!p.alive || p.ghost) return { ok: false, error: 'Cục phân không thể tương tác.' };
    const map = getMap(wgg.themeId, wgg.mapSeed);
    const doorOpen = wgg.locksRemaining <= 0;

    // 1. If carrying a poo teammate: flush at nearby empty toilet OR drop
    if (p.carryingId) {
      const poo = wgg.players[p.carryingId];
      if (!poo) {
        p.carryingId = null;
      } else {
        // Check empty single toilets
        for (const t of wgg.singleToilets) {
          if (!t.occupantId && Math.hypot(t.x - p.x, t.z - p.z) <= 2.4) {
            revivePlayer(wgg, map, poo, now, { fresh: true, x: t.x, z: t.z }, wgg.pendingFx);
            if (p.stats) p.stats.revives += 1;
            return { ok: true, revived: poo.id, method: 'flush' };
          }
        }
        // Check exit toilets when door open
        if (doorOpen) {
          for (const et of map.exitToilets) {
            const taken = Object.values(wgg.players).some((o) => o.seatedExitIdx === et.idx);
            if (!taken && Math.hypot(et.x - p.x, et.z - p.z) <= 2.4) {
              revivePlayer(wgg, map, poo, now, { fresh: true, x: et.x, z: et.z }, wgg.pendingFx);
              if (p.stats) p.stats.revives += 1;
              return { ok: true, revived: poo.id, method: 'flush' };
            }
          }
        }
        dropCarriedPoo(wgg, p, map);
        wgg.pendingFx.push({ type: 'carry_drop', x: poo.x, z: poo.z, playerId: p.id, targetId: poo.id, ts: now });
        return { ok: true, dropped: poo.id };
      }
    }

    // 2. Exit door unlock if holding key nearby
    if (wgg.locksRemaining > 0 && Math.hypot(map.exitDoor.x - p.x, map.exitDoor.z - p.z) <= WGG_PHYSICS.INTERACT_RANGE && p.inventory.includes('key')) {
      return handleUnlockDoor(room, wgg, p, now);
    }

    // 3. Nearby poo teammate -> clean_pants revive OR pick up
    const poo = findNearestPoo(wgg, p, WGG_PHYSICS.REVIVE_RANGE);
    if (poo) {
      const pantsIdx = p.inventory.indexOf('clean_pants');
      if (pantsIdx !== -1) {
        p.inventory[pantsIdx] = null;
        revivePlayer(wgg, map, poo, now, { fresh: false }, wgg.pendingFx);
        if (p.stats) p.stats.revives += 1;
        return { ok: true, revived: poo.id, method: 'clean_pants' };
      }
      if (Math.hypot(poo.x - p.x, poo.z - p.z) <= WGG_PHYSICS.CARRY_RANGE) {
        p.carryingId = poo.id;
        poo.carriedBy = p.id;
        wgg.pendingFx.push({ type: 'carry_pickup', x: poo.x, z: poo.z, playerId: p.id, targetId: poo.id, ts: now });
        return { ok: true, carrying: poo.id };
      }
    }

    // 4. Exit toilets during ESCAPING
    if (room.phase === WGG_PHASES.ESCAPING && doorOpen) {
      if (p.seatedExitIdx !== null) return { ok: true, seatedExitIdx: p.seatedExitIdx };
      for (const et of map.exitToilets) {
        if (Math.hypot(et.x - p.x, et.z - p.z) <= 2.4) {
          const taken = Object.values(wgg.players).some((o) => o.seatedExitIdx === et.idx);
          if (taken) continue;
          p.seatedExitIdx = et.idx;
          p.x = et.x;
          p.z = et.z;
          p.solidLevel = 0;
          p.gasLevel = 0;
          p.critical = false;
          wgg.pendingFx.push({ type: 'flush', x: et.x, z: et.z, playerId: p.id, ts: now });
          wgg.dirtyState = true;
          checkEndConditions(room, now);
          return { ok: true, seatedExitIdx: et.idx };
        }
      }
    }

    // 5. Single toilets
    for (const t of wgg.singleToilets) {
      if (Math.hypot(t.x - p.x, t.z - p.z) <= 2.3) {
        if (p.seatedSingleToiletIdx === t.idx) {
          freeSingleToilet(wgg, p);
          return { ok: true, standing: true };
        }
        if (t.occupantId && t.occupantId !== p.id) {
          return { ok: false, error: 'Bồn cầu đang có người ngồi!' };
        }
        t.occupantId = p.id;
        t.discovered = true;
        p.seatedSingleToiletIdx = t.idx;
        p.sitEndsAt = now + WGG_PHYSICS.SINGLE_TOILET_SIT_MS;
        p.x = t.x;
        p.z = t.z;
        cancelClench(p);
        cancelFart(p);
        return { ok: true, seatedSingleToiletIdx: t.idx };
      }
    }

    // 6. Fallback: grab nearby item
    return handleGrab(room, wgg, p, now);
  }

  function handleEvent(room, playerId, eventName, payload = {}) {
    const wgg = room.wgg;
    if (!wgg) return { ok: false, error: 'Trận đấu chưa bắt đầu.' };
    const now = Date.now();

    if (eventName === 'wgg:hostEndGame') {
      if (room.hostId !== playerId) return { ok: false, error: 'Chỉ chủ phòng mới được kết thúc.' };
      finishGame(room, false, 'Chủ phòng đã kết thúc màn chơi.');
      return { ok: true };
    }

    // Gas Station Shop events
    if (eventName === 'wgg:buy') {
      if (room.phase !== WGG_PHASES.SHOP) return { ok: false, error: 'Cửa hàng đang đóng.' };
      const p = wgg.players[playerId];
      if (!p) return { ok: false, error: 'Không tìm thấy người chơi.' };
      const offerId = payload && payload.offerId;
      const offer = WGG_SHOP_OFFERS.find((o) => o.id === offerId);
      if (!offer) return { ok: false, error: 'Món hàng không hợp lệ.' };
      if ((p.coins || 0) < offer.price) return { ok: false, error: 'Không đủ xu!' };
      if (offer.kind === 'item') {
        const emptySlot = p.inventory.indexOf(null);
        if (emptySlot === -1) return { ok: false, error: 'Túi đồ đã đầy (4/4).' };
        p.inventory[emptySlot] = offer.id;
        if (offer.id === 'bumtek_blaster') {
          p.blasterCharges = (p.blasterCharges || 0) + WGG_PHYSICS.BLASTER_CHARGES;
        }
      } else if (offer.kind === 'move') {
        if (hasMove(p, offer.id)) return { ok: false, error: 'Bạn đã sở hữu chiêu này.' };
        p.moves.push(offer.id);
      }
      p.coins -= offer.price;
      wgg.pendingFx.push({ type: 'buy', offerId: offer.id, playerId: p.id, ts: now });
      onStateChange(room);
      return { ok: true, offerId: offer.id, coins: p.coins };
    }

    if (eventName === 'wgg:shopReady') {
      if (room.phase !== WGG_PHASES.SHOP) return { ok: false, error: 'Không ở trạm xăng.' };
      const p = wgg.players[playerId];
      if (!p) return { ok: false, error: 'Không tìm thấy người chơi.' };
      const ready = Boolean(!payload || payload.ready !== false);
      wgg.shopReady[p.id] = ready;
      const connected = room.players.filter((rp) => rp.connected !== false);
      const allReady = connected.length > 0 && connected.every((rp) => wgg.shopReady[rp.id] === true);
      if (allReady) {
        startLevel(room, wgg.nextLevelIndex || 0, now);
      } else {
        onStateChange(room);
      }
      return { ok: true, ready };
    }

    if (room.phase !== WGG_PHASES.PLAYING && room.phase !== WGG_PHASES.ESCAPING) {
      return { ok: false, error: 'Không thể thao tác ở pha hiện tại.' };
    }

    const p = wgg.players[playerId];
    if (!p) return { ok: false, error: 'Không tìm thấy người chơi.' };
    const map = getMap(wgg.themeId, wgg.mapSeed);
    const doorOpen = wgg.locksRemaining <= 0;

    switch (eventName) {
      case 'wgg:selectSlot': {
        const slot = Number(payload && payload.slot);
        if (!Number.isInteger(slot) || slot < 0 || slot >= WGG_PHYSICS.INVENTORY_SLOTS) {
          return { ok: false, error: 'Ô đồ không hợp lệ.' };
        }
        p.selectedSlot = slot;
        return { ok: true, slot };
      }

      case 'wgg:grab':
        return handleGrab(room, wgg, p, now);

      case 'wgg:use':
        return handleUseItem(room, wgg, p, now);

      case 'wgg:interact':
        return handleInteract(room, wgg, p, now);

      case 'wgg:throw': {
        if (!p.alive || p.ghost) return { ok: false, error: 'Cục phân không thể ném đồ.' };
        if (p.carryingId) {
          const poo = wgg.players[p.carryingId];
          p.carryingId = null;
          if (poo) {
            poo.carriedBy = null;
            const tx = p.x - Math.sin(p.yaw) * WGG_PHYSICS.CARRY_THROW_DIST;
            const tz = p.z - Math.cos(p.yaw) * WGG_PHYSICS.CARRY_THROW_DIST;
            const safe = clampToWalkable(map, tx, tz, WGG_PHYSICS.PLAYER_RADIUS, doorOpen);
            poo.x = safe.x;
            poo.z = safe.z;
            poo.y = 0;
            wgg.pendingFx.push({ type: 'carry_throw', x: poo.x, z: poo.z, playerId: p.id, targetId: poo.id, ts: now });
            return { ok: true, thrownPoo: poo.id };
          }
        }
        return throwSelectedItem(room, wgg, p, now);
      }

      case 'wgg:fartStart': {
        if (!p.alive || p.ghost || p.seatedExitIdx !== null || p.seatedSingleToiletIdx !== null) {
          return { ok: false, error: 'Không thể xì hơi lúc này.' };
        }
        if (p.fart) return { ok: false, error: 'Đang tích hơi.' };
        if (now < p.fartReadyAt) return { ok: false, error: 'Đang hồi chiêu xì hơi.' };
        if (p.gasLevel < WGG_PHYSICS.FART_MIN_GAS) {
          return { ok: false, error: 'Chưa đủ khí gas để xì.' };
        }
        const diff = WGG_DIFFICULTIES[wgg.difficulty] || WGG_DIFFICULTIES.normal;
        const center =
          WGG_PHYSICS.FART_WINDOW_MIN_CENTER +
          randomFn() * (WGG_PHYSICS.FART_WINDOW_MAX_CENTER - WGG_PHYSICS.FART_WINDOW_MIN_CENTER);
        const halfW = (diff.fartWindowMs * (p.critical ? 0.8 : 1.0)) / 2;
        const winStart = Math.round(center - halfW);
        const winEnd = Math.round(center + halfW);
        p.fart = { startedAt: now, winStart, winEnd };
        return { ok: true, winStart, winEnd, maxMs: WGG_PHYSICS.FART_MAX_HOLD_MS };
      }

      case 'wgg:fartRelease':
        return resolveFartRelease(wgg, map, p, now, payload ? payload.holdMs : undefined, wgg.pendingFx);

      case 'wgg:pullFinger': {
        if (!p.alive || p.ghost) return { ok: false, error: 'Cục phân không thể kéo ngón tay.' };
        if (now < (p.pullReadyAt || 0)) return { ok: false, error: 'Đang hồi chiêu kéo ngón tay.' };
        const target = findNearestTeammate(wgg, p, WGG_PHYSICS.PULL_FINGER_RANGE);
        if (!target || target.seatedSingleToiletIdx !== null || target.seatedExitIdx !== null) {
          return { ok: false, error: 'Hãy đứng gần đồng đội còn sống để kéo ngón tay.' };
        }
        p.pullReadyAt = now + WGG_PHYSICS.PULL_FINGER_CD_MS;
        target.gasLevel = Math.max(0, target.gasLevel - WGG_PHYSICS.FART_PERFECT_GAS);
        target.solidLevel = Math.max(0, target.solidLevel - WGG_PHYSICS.FART_PERFECT_MASS);
        target.critical = getTotalPressure(target) >= WGG_PHYSICS.CRITICAL_THRESHOLD;
        alertMonstersToNoise(wgg, target.x, target.z, WGG_PHYSICS.FART_NOISE_RADIUS, now);
        if (p.stats) p.stats.fingersPulled += 1;
        wgg.pendingFx.push({ type: 'finger_pull', x: target.x, z: target.z, playerId: p.id, targetId: target.id, ts: now });
        return { ok: true, targetId: target.id };
      }

      case 'wgg:kick': {
        if (!p.alive || p.ghost) return { ok: false, error: 'Cục phân không thể đá.' };
        if (now < p.kickReadyAt) return { ok: false, error: 'Đang hồi chiêu đá.' };

        // Kung-Poo Kick hits monsters even when allowSabotage is false!
        if (hasMove(p, 'kp_kick')) {
          const m = findNearestMonster(wgg, p.x, p.z, WGG_PHYSICS.KICK_RANGE);
          if (m) {
            p.kickReadyAt = now + WGG_PHYSICS.KICK_CD_MS;
            const dx = m.x - p.x;
            const dz = m.z - p.z;
            const len = Math.max(0.01, Math.hypot(dx, dz));
            const pushed = resolveMovement(map, m.x, m.z, m.radius, (dx / len) * 2.5, (dz / len) * 2.5, false, { solidPits: true });
            m.x = pushed.x;
            m.z = pushed.z;
            damageMonster(wgg, map, m, WGG_PHYSICS.KP_KICK_DMG, WGG_PHYSICS.KP_KICK_STUN_MS, now, p.id, wgg.pendingFx);
            return { ok: true, hit: 'monster', monsterId: m.id };
          }
        }

        if (!wgg.allowSabotage) return { ok: false, error: 'Phòng đang tắt Sabotage.' };
        const target = findNearestTeammate(wgg, p, WGG_PHYSICS.KICK_RANGE);
        if (!target) return { ok: false, error: 'Không có đồng đội nào đủ gần.' };
        p.kickReadyAt = now + WGG_PHYSICS.KICK_CD_MS;
        const dx = target.x - p.x;
        const dz = target.z - p.z;
        const len = Math.max(0.01, Math.hypot(dx, dz));
        const pushed = resolveMovement(map, target.x, target.z, WGG_PHYSICS.PLAYER_RADIUS, (dx / len) * WGG_PHYSICS.KICK_KNOCKBACK, (dz / len) * WGG_PHYSICS.KICK_KNOCKBACK, doorOpen);
        target.x = pushed.x;
        target.z = pushed.z;
        freeSingleToilet(wgg, target);
        target.lastKnockedBy = p.id;
        target.lastKnockedAt = now;
        applyPressure(wgg, map, target, WGG_PHYSICS.KICK_MASS, WGG_PHYSICS.KICK_GAS, now, 'kick', wgg.pendingFx);
        wgg.pendingFx.push({ type: 'kick', x: target.x, z: target.z, targetId: target.id, ts: now });
        return { ok: true, targetId: target.id };
      }

      case 'wgg:poke': {
        if (!p.alive || p.ghost) return { ok: false, error: 'Cục phân không thể chọc.' };
        if (!wgg.allowSabotage) return { ok: false, error: 'Phòng đang tắt Sabotage.' };
        if (now < p.pokeReadyAt) return { ok: false, error: 'Đang hồi chiêu Ám sát nghìn năm.' };
        const target = findNearestTeammate(wgg, p, WGG_PHYSICS.POKE_RANGE);
        if (!target) return { ok: false, error: 'Phải đứng sát sau lưng đồng đội.' };

        const toAttackerX = p.x - target.x;
        const toAttackerZ = p.z - target.z;
        const dist = Math.hypot(toAttackerX, toAttackerZ);
        if (dist < 0.001) return { ok: false, error: 'Không hợp lệ.' };
        const backX = Math.sin(target.yaw);
        const backZ = Math.cos(target.yaw);
        const dot = (toAttackerX / dist) * backX + (toAttackerZ / dist) * backZ;
        if (dot < WGG_PHYSICS.POKE_BEHIND_COS) {
          return { ok: false, error: 'Phải tiếp cận từ PHÍA SAU lưng đồng đội!' };
        }

        p.pokeReadyAt = now + WGG_PHYSICS.POKE_CD_MS;
        cancelClench(target);
        cancelFart(target);
        freeSingleToilet(wgg, target);
        target.vy = 4.2;
        target.lastKnockedBy = p.id;
        target.lastKnockedAt = now;
        wgg.pendingFx.push({ type: 'poke', x: target.x, z: target.z, targetId: target.id, attackerId: p.id, ts: now });
        applyPressure(
          wgg,
          map,
          target,
          WGG_PHYSICS.POKE_PRESSURE_SPIKE * 0.65,
          WGG_PHYSICS.POKE_PRESSURE_SPIKE * 0.35,
          now,
          'poke',
          wgg.pendingFx,
        );
        return { ok: true, targetId: target.id };
      }

      case 'wgg:ghostSpook': {
        if (!p.ghost) return { ok: false, error: 'Chỉ khi là cục phân mới dùng được Hù nhẹ.' };
        if (now < p.spookReadyAt) return { ok: false, error: 'Kỹ năng Hù nhẹ đang hồi chiêu.' };
        const target = findNearestTeammate(wgg, p, WGG_PHYSICS.GHOST_SPOOK_RANGE);
        if (!target) return { ok: false, error: 'Hãy bò lại gần đồng đội còn sống.' };
        p.spookReadyAt = now + WGG_PHYSICS.GHOST_SPOOK_CD_MS;
        target.jumpscareUntil = now + 450;
        cancelFart(target);
        applyPressure(wgg, map, target, WGG_PHYSICS.SPOOK_MASS, 0, now, 'ghost_spook', wgg.pendingFx);
        wgg.pendingFx.push({ type: 'ghost_spook', x: target.x, z: target.z, targetId: target.id, ghostId: p.id, ts: now });
        return { ok: true, targetId: target.id };
      }

      case 'wgg:emote': {
        const emote = payload && typeof payload.emote === 'string' ? payload.emote : '';
        if (emote !== 'sos' && emote !== 'twerk') {
          return { ok: false, error: 'Emote không hợp lệ.' };
        }
        if (now < (p.emoteReadyAt || 0)) {
          return { ok: false, error: 'Đang hồi chiêu emote.' };
        }
        p.emoteReadyAt = now + 2500;
        p.emoteType = emote;
        p.emoteUntil = now + 2600;
        wgg.pendingFx.push({ type: 'emote', emote, playerId: p.id, x: p.x, z: p.z, ts: now });
        return { ok: true, emote };
      }

      default:
        return { ok: false, error: `Sự kiện không xác định: ${eventName}` };
    }
  }

  function sanitizeLobbyConfig(room) {
    return { ...ensureConfig(room) };
  }

  function sanitizeStateForPlayer(room, viewerPlayerId) {
    const cfg = ensureConfig(room);
    const wgg = room.wgg;
    const now = Date.now();
    const coins = {};
    const moves = {};
    if (wgg && wgg.players) {
      for (const [id, ps] of Object.entries(wgg.players)) {
        coins[id] = ps.coins || 0;
        moves[id] = Array.isArray(ps.moves) ? ps.moves.slice() : [];
      }
    }

    return {
      code: room.code,
      roomCode: room.code,
      gameType: room.gameType,
      phase: room.phase,
      hostId: room.hostId,
      myPlayerId: viewerPlayerId,
      timerEndsAt: wgg ? wgg.timerEndsAt : null,
      serverNow: now,
      lobbyConfigs: {
        'we-gotta-go': { ...cfg },
      },
      players: room.players.map((p) => {
        const ps = wgg && wgg.players ? wgg.players[p.id] : null;
        return {
          id: p.id,
          name: p.name,
          avatarId: p.avatarId,
          alive: ps ? Boolean(ps.alive) : true,
          connected: p.connected,
          isHost: p.id === room.hostId,
          isSelf: p.id === viewerPlayerId,
          inventory: ps && p.id === viewerPlayerId && room.phase === WGG_PHASES.SHOP ? ps.inventory.slice() : undefined,
        };
      }),
      wggConfig: { ...cfg },
      wgg: wgg
        ? {
            phase: wgg.phase,
            mode: wgg.mode,
            mapId: wgg.themeId,
            themeId: wgg.themeId,
            mapSeed: wgg.mapSeed,
            levelIndex: wgg.levelIndex,
            levelCount: wgg.levels.length,
            difficulty: wgg.difficulty,
            allowSabotage: wgg.allowSabotage,
            keysRequired: wgg.keysRequired,
            locksRemaining: wgg.locksRemaining,
            doorOpen: wgg.locksRemaining <= 0,
            coins,
            moves,
            shop:
              room.phase === WGG_PHASES.SHOP
                ? {
                    offers: WGG_SHOP_OFFERS,
                    ready: { ...wgg.shopReady },
                    nextThemeId: wgg.levels[wgg.nextLevelIndex || 0],
                    nextThemeName: (WGG_THEMES[wgg.levels[wgg.nextLevelIndex || 0]] || {}).name || '',
                  }
                : null,
            levelResults: wgg.levelResults.slice(),
            summary: wgg.summary,
          }
        : null,
    };
  }

  return {
    initRoom,
    destroyRoom,
    updateConfig,
    startGame,
    restartToLobby,
    handleEvent,
    handleRealtimeInput,
    sanitizeLobbyConfig,
    sanitizeStateForPlayer,
    _stepSimulation: stepSimulation,
    _buildRealtimeSnapshot: buildRealtimeSnapshot,
    _startLevel: startLevel,
  };
}

module.exports = { createWeGottaGoEngine };
