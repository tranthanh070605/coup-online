'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { WGG_PHASES, WGG_PHYSICS, WGG_DIFFICULTIES, sanitizeConfig } = require('../game/weGottaGo/rules');
const { getMap } = require('../game/weGottaGo/maps');
const { damageMonster, stepMonsters } = require('../game/weGottaGo/ai');
const { createWeGottaGoEngine } = require('../game/weGottaGo/engine');
const { createGameRegistry } = require('../game/registry');

function mulberry(seed = 42) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeRoom(playerCount = 2, code = 'WGG01') {
  const players = [];
  for (let i = 1; i <= playerCount; i += 1) {
    players.push({
      id: `p${i}`,
      name: `Player ${i}`,
      avatarId: 'cat',
      connected: true,
      token: `tok_${i}`,
      socketId: `sock_${i}`,
    });
  }
  return {
    code,
    gameType: 'we-gotta-go',
    phase: WGG_PHASES.LOBBY,
    hostId: players[0].id,
    players,
  };
}

function makeEngine(opts = {}) {
  const broadcasts = [];
  const engine = createWeGottaGoEngine(
    (room) => broadcasts.push(room.phase),
    {
      tickMs: 100000,
      mapSeed: 12345,
      randomFn: mulberry(99),
      ...opts,
    },
  );
  return { engine, broadcasts };
}

test('config defaults, legacy theme migration, and unlimited duration timerEndsAt === null', () => {
  assert.deepEqual(sanitizeConfig({}), {
    mode: 'journey',
    mapId: 'mansion',
    difficulty: 'normal',
    allowSabotage: true,
    durationSec: 0,
  });
  assert.equal(sanitizeConfig({ mapId: 'mall' }).mapId, 'crypt');
  assert.equal(sanitizeConfig({ mapId: 'school' }).mapId, 'poothulu');
  assert.equal(sanitizeConfig({ durationSec: 0 }).durationSec, 0);

  const room = makeRoom(1);
  const { engine } = makeEngine();
  try {
    engine.initRoom(room);
    engine.updateConfig(room, 'p1', { mode: 'single', mapId: 'mall', durationSec: 0 });
    assert.equal(engine.startGame(room, 'p1').ok, true);
    assert.equal(room.phase, WGG_PHASES.PLAYING);
    assert.equal(room.wgg.themeId, 'crypt');
    const st = engine.sanitizeStateForPlayer(room, 'p1');
    assert.equal(st.timerEndsAt, null);
    assert.equal(typeof st.serverNow, 'number');
  } finally {
    engine.destroyRoom(room);
  }
});

test('colon meter: sprint adds gas only; scareMult & kp_iron_gut; clench cap 99.5 + 0.6s grace', () => {
  const room = makeRoom(1);
  const { engine } = makeEngine();
  try {
    engine.initRoom(room);
    engine.updateConfig(room, 'p1', { mode: 'single', mapId: 'mansion', difficulty: 'hard' });
    engine.startGame(room, 'p1');
    const p = room.wgg.players.p1;
    p.solidLevel = 10;
    p.gasLevel = 5;
    p.yaw = 0;

    // Sprint forward for ~0.1s: mass increases ONLY by passiveMassPerSec (0.6*0.1=0.06), gas by passive + sprint
    const t0 = room.wgg.lastTickAt;
    engine.handleRealtimeInput(room, 'p1', { moveZ: 1, sprint: true, yaw: 0 });
    engine._stepSimulation(room, t0 + 100);
    const dMass = p.solidLevel - 10;
    const dGas = p.gasLevel - 5;
    assert.ok(dMass < 0.08, `Expected passive-only mass delta, got ${dMass}`);
    assert.ok(dGas > 0.25, `Expected sprint gas delta, got ${dGas}`);

    // Scare scaling with kp_iron_gut
    p.solidLevel = 10;
    p.gasLevel = 0;
    p.moves = ['kp_iron_gut'];
    room.wgg.traps = [{ idx: 0, x: p.x, z: p.z, cooldownUntil: 0 }];
    engine._stepSimulation(room, t0 + 200);
    const expectedMass = WGG_PHYSICS.TRAP_MASS * WGG_DIFFICULTIES.hard.scareMult * WGG_PHYSICS.KP_IRON_GUT_MULT;
    assert.ok(Math.abs(p.solidLevel - (10 + expectedMass)) < 0.5, `Got ${p.solidLevel}`);

    // Clench cap at 99.5 & 0.6s grace buffer
    p.solidLevel = 92;
    p.gasLevel = 6;
    p.clenchStamina = 80;
    engine.handleRealtimeInput(room, 'p1', { clench: true });
    engine._stepSimulation(room, t0 + 300);
    assert.equal(p.clenching, true);

    // Trigger big trap while clenching -> clamped at 99.5
    room.wgg.traps = [{ idx: 1, x: p.x, z: p.z, cooldownUntil: 0 }];
    engine._stepSimulation(room, t0 + 400);
    assert.equal(p.alive, true);
    assert.ok(p.solidLevel + p.gasLevel <= 99.6);

    // Voluntary release -> grace active for 600ms
    engine.handleRealtimeInput(room, 'p1', { clench: false });
    engine._stepSimulation(room, t0 + 450);
    assert.equal(p.clenching, false);
    assert.ok(p.clenchGraceUntil > t0 + 450);

    // Trap during grace -> still alive
    room.wgg.traps = [{ idx: 2, x: p.x, z: p.z, cooldownUntil: 0 }];
    engine._stepSimulation(room, t0 + 700);
    assert.equal(p.alive, true);

    // Trap after grace expires -> becomes poo!
    room.wgg.traps = [{ idx: 3, x: p.x, z: p.z, cooldownUntil: 0 }];
    engine._stepSimulation(room, t0 + 1200);
    assert.equal(p.alive, false);
    assert.equal(p.ghost, true);
    assert.equal(p.y, 0);
  } finally {
    engine.destroyRoom(room);
  }
});

test('perfect fart: weak, perfect (+kp_fartdash), strain, latency clamp, auto-strain, CD/min gas errors', () => {
  const room = makeRoom(1);
  const { engine } = makeEngine();
  try {
    engine.initRoom(room);
    engine.updateConfig(room, 'p1', { mode: 'single', mapId: 'mansion', difficulty: 'normal' });
    engine.startGame(room, 'p1');
    const p = room.wgg.players.p1;

    // Min gas error
    p.gasLevel = 2;
    assert.equal(engine.handleEvent(room, 'p1', 'wgg:fartStart').ok, false);

    // Weak release
    p.gasLevel = 60;
    p.solidLevel = 30;
    const s1 = engine.handleEvent(room, 'p1', 'wgg:fartStart');
    assert.equal(s1.ok, true);
    const r1 = engine.handleEvent(room, 'p1', 'wgg:fartRelease', { holdMs: 50 });
    assert.equal(r1.ok, true);
    assert.equal(r1.grade, 'weak');

    // Cooldown error
    assert.equal(engine.handleEvent(room, 'p1', 'wgg:fartStart').ok, false);

    // Perfect release + latency spoof clamped to serverElapsed + 150
    p.fartReadyAt = 0;
    p.gasLevel = 60;
    p.solidLevel = 30;
    p.moves = ['kp_fartdash'];
    const startZ = p.z;
    const s2 = engine.handleEvent(room, 'p1', 'wgg:fartStart');
    assert.equal(s2.ok, true);
    // Spoof holdMs = winStart (serverElapsed ~ 0 -> clamped to <=150 -> weak!)
    const spoofed = engine.handleEvent(room, 'p1', 'wgg:fartRelease', { holdMs: s2.winStart });
    assert.equal(spoofed.grade, 'weak');

    // Genuine perfect by adjusting startedAt back
    p.fartReadyAt = 0;
    p.gasLevel = 60;
    p.solidLevel = 30;
    const s3 = engine.handleEvent(room, 'p1', 'wgg:fartStart');
    p.fart.startedAt = Date.now() - Math.round((s3.winStart + s3.winEnd) / 2);
    const r3 = engine.handleEvent(room, 'p1', 'wgg:fartRelease');
    assert.equal(r3.grade, 'perfect');
    assert.equal(p.solidLevel, 24);
    assert.equal(p.gasLevel, 15);
    assert.ok(p.stats.perfectFarts === 1);
    assert.ok(p.z < startZ, 'Expected kp_fartdash forward (-Z) displacement');

    // Strain release
    p.fartReadyAt = 0;
    p.gasLevel = 30;
    p.solidLevel = 30;
    const s4 = engine.handleEvent(room, 'p1', 'wgg:fartStart');
    p.fart.startedAt = Date.now() - (s4.winEnd + 300);
    const r4 = engine.handleEvent(room, 'p1', 'wgg:fartRelease');
    assert.equal(r4.grade, 'strain');
    assert.ok(p.buffs.soiled > Date.now());
    assert.equal(p.solidLevel, 42);

    // Auto-strain when exceeding FART_MAX_HOLD_MS
    p.fartReadyAt = 0;
    p.gasLevel = 30;
    p.solidLevel = 20;
    engine.handleEvent(room, 'p1', 'wgg:fartStart');
    const now = Date.now();
    p.fart.startedAt = now - WGG_PHYSICS.FART_MAX_HOLD_MS - 10;
    engine._stepSimulation(room, now);
    assert.equal(p.fart, null);
    assert.ok(p.buffs.soiled > now);
  } finally {
    engine.destroyRoom(room);
  }
});

test('poo pile ground-only, revive via clean_pants & carry+flush, throw poo, team wipe -> loss', () => {
  const room = makeRoom(2);
  const { engine } = makeEngine();
  try {
    engine.initRoom(room);
    engine.updateConfig(room, 'p1', { mode: 'single', mapId: 'mansion', allowSabotage: false });
    engine.startGame(room, 'p1');
    const p1 = room.wgg.players.p1;
    const p2 = room.wgg.players.p2;
    const map = getMap(room.wgg.themeId, room.wgg.mapSeed);

    // Move p2 away from p1 so p2 (not p1) triggers the trap
    p2.x = p1.x + 10;
    p2.z = p1.z;
    p2.inventory[0] = 'key';
    const itemsBefore = room.wgg.worldItems.length;
    p2.solidLevel = 99;
    p2.gasLevel = 0;
    room.wgg.traps = [{ idx: 0, x: p2.x, z: p2.z, cooldownUntil: 0 }];
    engine._stepSimulation(room, room.wgg.lastTickAt + 50);
    assert.equal(p2.alive, false);
    assert.equal(p2.ghost, true);
    assert.equal(p2.y, 0);
    assert.equal(room.wgg.worldItems.length, itemsBefore + 1);

    // Poo cannot fly up even when jump=true
    engine.handleRealtimeInput(room, 'p2', { jump: true, moveZ: 1, yaw: 0 });
    engine._stepSimulation(room, room.wgg.lastTickAt + 100);
    assert.equal(p2.y, 0);

    // Revive with clean_pants -> mass 25, gas 10, new hat
    p2.x = p1.x + 1.0;
    p2.z = p1.z;
    const oldHat = p2.hatId;
    p1.inventory[0] = 'clean_pants';
    const rev1 = engine.handleEvent(room, 'p1', 'wgg:interact');
    assert.equal(rev1.ok, true);
    assert.equal(rev1.method, 'clean_pants');
    assert.equal(p2.alive, true);
    assert.equal(p2.solidLevel, WGG_PHYSICS.REVIVE_MASS);
    assert.equal(p2.gasLevel, WGG_PHYSICS.REVIVE_GAS);
    assert.notEqual(p2.hatId, oldHat);

    // Turn p2 into poo again -> pick up -> throw -> pick up -> flush at empty single toilet
    p2.x = p1.x + 10;
    p2.z = p1.z;
    p2.immuneUntil = 0;
    p2.solidLevel = 99;
    room.wgg.traps = [{ idx: 1, x: p2.x, z: p2.z, cooldownUntil: 0 }];
    engine._stepSimulation(room, room.wgg.lastTickAt + 150);
    assert.equal(p2.ghost, true);

    p2.x = p1.x + 0.8;
    p2.z = p1.z;
    assert.equal(engine.handleEvent(room, 'p1', 'wgg:interact').carrying, 'p2');
    assert.equal(engine.handleEvent(room, 'p1', 'wgg:throw').thrownPoo, 'p2');
    assert.equal(p2.carriedBy, null);

    // Carry to single toilet and flush -> fresh revive (0 mass / 0 gas)
    const toilet = room.wgg.singleToilets[0];
    p1.x = toilet.x;
    p1.z = toilet.z + 0.8;
    p2.x = toilet.x + 0.5;
    p2.z = toilet.z + 0.8;
    assert.equal(engine.handleEvent(room, 'p1', 'wgg:interact').carrying, 'p2');
    const flushRes = engine.handleEvent(room, 'p1', 'wgg:interact');
    assert.equal(flushRes.ok, true);
    assert.equal(flushRes.method, 'flush');
    assert.equal(p2.alive, true);
    assert.equal(p2.solidLevel, 0);
    assert.equal(p2.gasLevel, 0);

    // Team wipe -> GAME_OVER loss
    p1.solidLevel = 99;
    p2.immuneUntil = 0;
    p2.solidLevel = 99;
    room.wgg.traps = [
      { idx: 2, x: p1.x, z: p1.z, cooldownUntil: 0 },
      { idx: 3, x: p2.x, z: p2.z, cooldownUntil: 0 },
    ];
    engine._stepSimulation(room, room.wgg.lastTickAt + 200);
    assert.equal(room.phase, WGG_PHASES.GAME_OVER);
    assert.equal(room.wgg.summary.won, false);
    assert.ok(map.half === 42);
  } finally {
    engine.destroyRoom(room);
  }
});

test('pullFinger works with allowSabotage:false; abyss pit & kicked_abyss & jump over pit', () => {
  const room = makeRoom(2);
  const { engine } = makeEngine({ mapSeed: 7 });
  try {
    engine.initRoom(room);
    engine.updateConfig(room, 'p1', { mode: 'single', mapId: 'poothulu', allowSabotage: false });
    engine.startGame(room, 'p1');
    const p1 = room.wgg.players.p1;
    const p2 = room.wgg.players.p2;
    const map = getMap(room.wgg.themeId, room.wgg.mapSeed);
    assert.ok(map.pits.length > 0, 'Expected poothulu seed 7 to have pits');

    // Pull finger co-op works even with allowSabotage:false
    p2.x = p1.x + 1.0;
    p2.z = p1.z;
    p2.gasLevel = 60;
    p2.solidLevel = 20;
    const pf = engine.handleEvent(room, 'p1', 'wgg:pullFinger');
    assert.equal(pf.ok, true);
    assert.equal(p2.gasLevel, 15);
    assert.equal(p2.solidLevel, 14);
    assert.equal(p2.buffs.fart_boost, undefined);
    // Cooldown enforced
    assert.equal(engine.handleEvent(room, 'p1', 'wgg:pullFinger').ok, false);

    // Jumping over pit does NOT fall
    const pit = map.pits[0];
    p1.x = pit.x;
    p1.z = pit.z;
    p1.y = 0.8;
    engine._stepSimulation(room, room.wgg.lastTickAt + 50);
    assert.equal(p1.alive, true);

    // Standing inside pit -> poo with reason 'abyss'
    p1.y = 0;
    engine._stepSimulation(room, room.wgg.lastTickAt + 100);
    assert.equal(p1.alive, false);
    assert.equal(p1.eliminatedReason, 'abyss');

    // kicked_abyss when knocked recently
    p2.x = pit.x;
    p2.z = pit.z;
    p2.y = 0;
    p2.lastKnockedBy = 'p1';
    p2.lastKnockedAt = room.wgg.lastTickAt + 110;
    engine._stepSimulation(room, room.wgg.lastTickAt + 150);
    assert.equal(p2.alive, false);
    assert.equal(p2.eliminatedReason, 'kicked_abyss');
  } finally {
    engine.destroyRoom(room);
  }
});

test('items & weapons: jar fill/throw AoE, toilet_paper 3x vs mummy, knife, meds/buffs, bumtek, coins', () => {
  const room = makeRoom(1);
  const { engine } = makeEngine();
  try {
    engine.initRoom(room);
    engine.updateConfig(room, 'p1', { mode: 'single', mapId: 'crypt', difficulty: 'normal' });
    engine.startGame(room, 'p1');
    const p1 = room.wgg.players.p1;
    const map = getMap(room.wgg.themeId, room.wgg.mapSeed);
    const mummy = room.wgg.monsters.find((m) => m.type === 'tp_mummy');
    assert.ok(mummy);

    // Place mummy in front of p1 (-Z direction at yaw=0)
    mummy.x = p1.x;
    mummy.z = p1.z - 1.5;
    mummy.hp = 4;
    mummy.maxHp = 4;

    // Jar fill -> throw jar_full -> AoE damages & stuns mummy
    p1.inventory[0] = 'jar';
    p1.selectedSlot = 0;
    p1.gasLevel = 35;
    assert.equal(engine.handleEvent(room, 'p1', 'wgg:use').filled, true);
    assert.equal(p1.inventory[0], 'jar_full');
    assert.equal(engine.handleEvent(room, 'p1', 'wgg:use').ok, false); // must throw!
    assert.equal(engine.handleEvent(room, 'p1', 'wgg:throw').ok, true);
    for (let i = 1; i <= 5; i += 1) {
      engine._stepSimulation(room, room.wgg.lastTickAt + 60);
    }
    assert.ok(mummy.hp <= 2, `Expected mummy damaged by gas cloud, hp=${mummy.hp}`);
    assert.ok(mummy.stunnedUntil > room.wgg.lastTickAt);

    // Toilet paper deals 3x damage to tp_mummy
    mummy.state = 'PATROL';
    mummy.hp = 4;
    mummy.x = p1.x;
    mummy.z = p1.z - 2.0;
    p1.yaw = 0;
    p1.inventory[0] = 'toilet_paper';
    p1.selectedSlot = 0;
    assert.equal(engine.handleEvent(room, 'p1', 'wgg:use').ok, true);
    for (let i = 1; i <= 6; i += 1) {
      engine._stepSimulation(room, room.wgg.lastTickAt + 50);
    }
    assert.equal(mummy.hp, 1, 'Expected 3 dmg from toilet paper vs tp_mummy');

    // Poop knife deals 2 dmg (kills remaining 1 hp, drops coin)
    mummy.x = p1.x;
    mummy.z = p1.z - 1.2;
    p1.inventory[0] = 'poop_knife';
    p1.selectedSlot = 0;
    const prevCoins = p1.coins;
    assert.equal(engine.handleEvent(room, 'p1', 'wgg:use').hit, 'monster');
    assert.equal(mummy.state, 'DEAD');
    // Walk over dropped coin
    p1.x = mummy.x;
    p1.z = mummy.z;
    engine._stepSimulation(room, room.wgg.lastTickAt + 50);
    assert.ok(p1.coins > prevCoins, 'Expected auto-collected coin drop');

    // Meds / Burrito / Supp buffs
    p1.gasLevel = 50;
    p1.inventory[0] = 'gas_meds';
    engine.handleEvent(room, 'p1', 'wgg:use');
    assert.equal(p1.gasLevel, 15);
    assert.ok(p1.buffs.gas_meds > Date.now());

    p1.solidLevel = 30;
    p1.inventory[0] = 'binder';
    engine.handleEvent(room, 'p1', 'wgg:use');
    assert.equal(p1.solidLevel, 18);
    assert.ok(p1.buffs.bound > Date.now());

    p1.inventory[0] = 'burrito';
    engine.handleEvent(room, 'p1', 'wgg:use');
    assert.equal(p1.solidLevel, 36);

    p1.inventory[0] = 'supp_jump';
    engine.handleEvent(room, 'p1', 'wgg:use');
    assert.ok(p1.buffs.supp_jump > Date.now());

    // BumTek blaster decrements charges and removes at 0
    p1.inventory[0] = 'bumtek_blaster';
    p1.blasterCharges = 1;
    p1.selectedSlot = 0;
    const br = engine.handleEvent(room, 'p1', 'wgg:use');
    assert.equal(br.ok, true);
    assert.equal(p1.inventory[0], null);
    assert.ok(map.half === 42);
  } finally {
    engine.destroyRoom(room);
  }
});

test('monsters: tapeworm immune when burrowed, mummy grab, turd cap, kp_kick without sabotage', () => {
  const room = makeRoom(1);
  const { engine } = makeEngine();
  try {
    engine.initRoom(room);
    engine.updateConfig(room, 'p1', { mode: 'single', mapId: 'crypt', difficulty: 'normal', allowSabotage: false });
    engine.startGame(room, 'p1');
    const p1 = room.wgg.players.p1;
    const wgg = room.wgg;
    const map = getMap(wgg.themeId, wgg.mapSeed);
    const diff = WGG_DIFFICULTIES.normal;

    const worm = wgg.monsters.find((m) => m.type === 'tapeworm');
    const mummy = wgg.monsters.find((m) => m.type === 'tp_mummy');
    assert.ok(worm && mummy);

    // Tapeworm is immune while BURROWED
    assert.equal(worm.state, 'BURROWED');
    assert.equal(damageMonster(wgg, map, worm, 2, 0, Date.now(), 'p1', []), false);
    assert.equal(worm.hp, worm.maxHp);

    // Move worm close -> WINDUP -> bites -> RETREAT (vulnerable!)
    worm.x = p1.x;
    worm.z = p1.z - 1.5;
    stepMonsters(wgg, map, 0.05, Date.now(), diff, { applyPressure: () => {} }, []);
    assert.equal(worm.state, 'WINDUP');
    stepMonsters(wgg, map, 0.05, worm.windupEndsAt + 10, diff, { applyPressure: () => {} }, []);
    assert.equal(worm.state, 'RETREAT');
    damageMonster(wgg, map, worm, 1, 0, Date.now(), 'p1', []);
    assert.equal(worm.hp, worm.maxHp - 1);

    // kp_kick hits monster even with allowSabotage: false
    p1.moves = ['kp_kick'];
    mummy.x = p1.x;
    mummy.z = p1.z - 1.2;
    mummy.hp = 4;
    const kr = engine.handleEvent(room, 'p1', 'wgg:kick');
    assert.equal(kr.ok, true);
    assert.equal(kr.hit, 'monster');
    assert.equal(mummy.hp, 3);

    // Turd spawner respects turdCap
    wgg.turdSpawner = { nextSpawnAt: 0 };
    for (let i = 0; i < 6; i += 1) {
      wgg.turdSpawner.nextSpawnAt = 0;
      stepMonsters(wgg, map, 0.01, Date.now() + i * 100, diff, { applyPressure: () => {} }, []);
    }
    const turds = wgg.monsters.filter((m) => m.type === 'turd_mob').length;
    assert.ok(turds <= diff.turdCap, `Expected turds <= ${diff.turdCap}, got ${turds}`);
  } finally {
    engine.destroyRoom(room);
  }
});

test('3-level journey & gas-station shop: buy, duplicate move, full inv, ready, clear 3 levels -> victory', () => {
  const room = makeRoom(2);
  const { engine } = makeEngine({ shopFirstMs: 30000, shopMs: 45000, levelClearMs: 5000, escapeDurationMs: 45000 });
  try {
    engine.initRoom(room);
    engine.updateConfig(room, 'p1', { mode: 'journey', difficulty: 'easy', durationSec: 0 });
    assert.equal(engine.startGame(room, 'p1').ok, true);
    assert.equal(room.phase, WGG_PHASES.SHOP);

    const p1 = room.wgg.players.p1;
    p1.coins = 50;
    // Buy move & reject duplicate
    assert.equal(engine.handleEvent(room, 'p1', 'wgg:buy', { offerId: 'kp_kick' }).ok, true);
    assert.equal(engine.handleEvent(room, 'p1', 'wgg:buy', { offerId: 'kp_kick' }).ok, false);
    // Buy item
    assert.equal(engine.handleEvent(room, 'p1', 'wgg:buy', { offerId: 'gas_meds' }).ok, true);
    assert.equal(p1.inventory[0], 'gas_meds');
    // Insufficient coins error
    p1.coins = 1;
    assert.equal(engine.handleEvent(room, 'p1', 'wgg:buy', { offerId: 'bumtek_blaster' }).ok, false);
    // Privacy: sanitizeStateForPlayer hides other player's inventory
    const stForP2 = engine.sanitizeStateForPlayer(room, 'p2');
    const p1Entry = stForP2.players.find((pl) => pl.id === 'p1');
    assert.equal(p1Entry.inventory, undefined);

    // Ready both -> starts level 0 (mansion)
    engine.handleEvent(room, 'p1', 'wgg:shopReady', { ready: true });
    assert.equal(room.phase, WGG_PHASES.SHOP);
    engine.handleEvent(room, 'p2', 'wgg:shopReady', { ready: true });
    assert.equal(room.phase, WGG_PHASES.PLAYING);
    assert.equal(room.wgg.themeId, 'mansion');
    assert.equal(room.wgg.players.p1.inventory[0], 'gas_meds');

    // Helper to clear current level
    const clearCurrentLevel = () => {
      const map = getMap(room.wgg.themeId, room.wgg.mapSeed);
      const pl1 = room.wgg.players.p1;
      const pl2 = room.wgg.players.p2;
      pl1.alive = true; pl1.ghost = false;
      pl2.alive = true; pl2.ghost = false;
      pl1.x = map.exitDoor.x; pl1.z = map.exitDoor.z + 1.5;
      for (let i = 0; i < room.wgg.keysRequired; i += 1) {
        pl1.inventory[3] = 'key';
        assert.equal(engine.handleEvent(room, 'p1', 'wgg:interact').ok, true);
      }
      assert.equal(room.phase, WGG_PHASES.ESCAPING);
      pl1.x = map.exitToilets[0].x; pl1.z = map.exitToilets[0].z;
      pl2.x = map.exitToilets[1].x; pl2.z = map.exitToilets[1].z;
      engine.handleEvent(room, 'p1', 'wgg:interact');
      engine.handleEvent(room, 'p2', 'wgg:interact');
    };

    // Keep an item & leave a key to verify key stripping on level transition
    room.wgg.players.p1.inventory[1] = 'key';
    room.wgg.players.p2.alive = false;
    room.wgg.players.p2.ghost = true;
    clearCurrentLevel();
    assert.equal(room.phase, WGG_PHASES.LEVEL_CLEAR);

    // Advance LEVEL_CLEAR -> SHOP -> level 1 (crypt)
    engine._stepSimulation(room, room.wgg.timerEndsAt + 10);
    assert.equal(room.phase, WGG_PHASES.SHOP);
    engine.handleEvent(room, 'p1', 'wgg:shopReady', { ready: true });
    engine.handleEvent(room, 'p2', 'wgg:shopReady', { ready: true });
    assert.equal(room.phase, WGG_PHASES.PLAYING);
    assert.equal(room.wgg.themeId, 'crypt');
    assert.equal(room.wgg.players.p1.inventory[0], 'gas_meds');
    assert.equal(room.wgg.players.p1.inventory[1], null); // key stripped!
    assert.ok(room.wgg.players.p1.moves.includes('kp_kick'));

    // Clear level 1 -> SHOP -> level 2 (poothulu) -> GAME_OVER victory!
    clearCurrentLevel();
    assert.equal(room.phase, WGG_PHASES.LEVEL_CLEAR);
    engine._stepSimulation(room, room.wgg.timerEndsAt + 10);
    assert.equal(room.phase, WGG_PHASES.SHOP);
    engine.handleEvent(room, 'p1', 'wgg:shopReady', { ready: true });
    engine.handleEvent(room, 'p2', 'wgg:shopReady', { ready: true });
    assert.equal(room.wgg.themeId, 'poothulu');
    clearCurrentLevel();
    assert.equal(room.phase, WGG_PHASES.GAME_OVER);
    assert.equal(room.wgg.summary.won, true);
    assert.equal(room.wgg.summary.levelsCleared, 3);
    assert.equal(room.wgg.summary.levelResults.length, 3);

    // Restart to lobby
    assert.equal(engine.restartToLobby(room, 'p1').ok, true);
    assert.equal(room.phase, WGG_PHASES.LOBBY);
  } finally {
    engine.destroyRoom(room);
  }
});

test('registry registers we-gotta-go & sanitizeStateForPlayer exposes timerEndsAt and serverNow', () => {
  const reg = createGameRegistry(() => {});
  const game = reg.get('we-gotta-go');
  assert.ok(game);
  assert.equal(game.minPlayers, 1);
  assert.equal(game.maxPlayers, 8);
  const room = makeRoom(1);
  game.initRoom(room);
  const st = game.sanitizeStateForPlayer(room, 'p1');
  assert.ok('timerEndsAt' in st);
  assert.equal(typeof st.serverNow, 'number');
  game.destroyRoom(room);
});

test('frontend plugin contract (vm): init, getStartStatus, lobby:updateConfig flat, SHOP/LEVEL_CLEAR/PLAYING, updateTimers null -> ∞', () => {
  let registered = null;
  const lobbyConfigsSent = [];
  const realtimeSent = [];
  const docListeners = {};
  const elMap = new Map();

  function makeEl(id) {
    if (!elMap.has(id)) {
      elMap.set(id, {
        id,
        textContent: '',
        innerHTML: '',
        title: '',
        style: {},
        dataset: {},
        disabled: false,
        classList: {
          set: new Set(),
          add(c) { this.set.add(c); },
          remove(c) { this.set.delete(c); },
          toggle(c, force) {
            if (force === undefined) {
              if (this.set.has(c)) this.set.delete(c);
              else this.set.add(c);
            } else if (force) this.set.add(c);
            else this.set.delete(c);
          },
        },
        querySelectorAll() { return []; },
        querySelector() { return { textContent: '' }; },
        addEventListener() {},
        getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; },
      });
    }
    return elMap.get(id);
  }

  const sandbox = {
    self: {},
    window: {
      GameRegistry: {
        register(p) { registered = p; },
        escapeHtml(s) { return String(s || ''); },
      },
      addEventListener() {},
    },
    document: {
      getElementById: (id) => makeEl(id),
      addEventListener(ev, fn) {
        if (!docListeners[ev]) docListeners[ev] = [];
        docListeners[ev].push(fn);
      },
      pointerLockElement: null,
    },
    performance: { now: () => 1000 },
    Date,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    console,
  };
  sandbox.self = sandbox.window;
  sandbox.window.document = sandbox.document;
  vm.createContext(sandbox);

  const mapGenSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'games', 'weGottaGoMapGen.js'), 'utf8');
  const mapsSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'games', 'weGottaGoMaps.js'), 'utf8');
  const pluginSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'games', 'weGottaGo.js'), 'utf8');
  vm.runInContext(mapGenSrc, sandbox);
  vm.runInContext(mapsSrc, sandbox);
  vm.runInContext(pluginSrc, sandbox);

  assert.ok(registered);
  assert.equal(registered.id, 'we-gotta-go');
  registered.init({
    emitAck: (ev, p) => lobbyConfigsSent.push({ ev, p }),
    emitGameEvent: () => Promise.resolve({ ok: true }),
    emitRealtime: (ev, p) => realtimeSent.push({ ev, p }),
    showToast: () => {},
  });

  // getStartStatus checks isHost & player count
  assert.equal(registered.getStartStatus({ players: [{ id: 'p1' }] }, false).canStart, false);
  assert.equal(registered.getStartStatus({ players: [{ id: 'p1' }] }, true).canStart, true);
  assert.equal(registered.getStartStatus({ players: Array(9).fill({ id: 'x' }) }, true).canStart, false);

  registered.renderLobby({ lobbyConfigs: { 'we-gotta-go': { mode: 'journey', mapId: 'mansion', difficulty: 'normal', allowSabotage: true, durationSec: 0 } } }, true);

  // SHOP phase
  registered.renderGame({
    phase: 'WGG_SHOP',
    hostId: 'p1',
    myPlayerId: 'p1',
    players: [{ id: 'p1', name: 'A', inventory: [null, null, null, null] }],
    wgg: { coins: { p1: 10 }, moves: { p1: [] }, shop: { offers: [{ id: 'gas_meds', kind: 'item', price: 6 }], ready: {}, nextThemeId: 'mansion' } },
  });
  registered.updateTimers({ phase: 'WGG_SHOP', timerEndsAt: Date.now() + 20000 }, 0);
  assert.ok(makeEl('wgg-shop-timer').textContent.includes('⛽'));

  // PLAYING with unlimited duration -> ∞
  registered.renderGame({ phase: 'WGG_PLAYING', hostId: 'p1', myPlayerId: 'p1', wgg: { themeId: 'mansion', mapSeed: 123 } });
  registered.updateTimers({ phase: 'WGG_PLAYING', timerEndsAt: null }, 0);
  assert.ok(makeEl('wgg-hud-timer').textContent.includes('∞'));

  // Realtime plugin contract: client.js calls onRealtimeFrame(frame)
  assert.equal(typeof registered.onRealtimeFrame, 'function');
  registered.onRealtimeFrame({
    t: Date.now(),
    phase: 'WGG_PLAYING',
    themeId: 'mansion',
    mapSeed: 123,
    keysRequired: 2,
    locksRemaining: 2,
    doorOpen: false,
    players: [['p1', 'A', 0, 0, 30, 0, 0, 42, 1, '', 0, 'bear', 'tp_crown', null]],
    monsters: [],
    items: [],
    toilets: [],
    projectiles: [],
    fxEvents: [],
    me: {
      id: 'p1',
      solidLevel: 20,
      gasLevel: 22,
      totalPressure: 42,
      clenchStamina: 100,
      clenching: false,
      critical: false,
      alive: true,
      ghost: false,
      inventory: [null, null, null, null],
      selectedSlot: 0,
      coins: 5,
      moves: [],
    },
  });
  assert.equal(makeEl('wgg-pressure-val').textContent, '42%');

  // KeyC & Space must call emitRealtime with 2 args: ('wgg:input', payload)
  const keydowns = docListeners.keydown || [];
  keydowns.forEach((fn) => fn({ code: 'KeyC', preventDefault() {} }));
  keydowns.forEach((fn) => fn({ code: 'Space', preventDefault() {} }));
  const clenchCall = realtimeSent.find((r) => r.p && r.p.clench === true);
  const jumpCall = realtimeSent.find((r) => r.p && r.p.jump === true);
  assert.ok(clenchCall && clenchCall.ev === 'wgg:input', 'KeyC should emit wgg:input with clench=true');
  assert.ok(jumpCall && jumpCall.ev === 'wgg:input', 'Space should emit wgg:input with jump=true');

  // LEVEL_CLEAR phase
  registered.renderGame({
    phase: 'WGG_LEVEL_CLEAR',
    hostId: 'p1',
    myPlayerId: 'p1',
    wgg: { levelResults: [{ theme: 'mansion', rank: 'S', seatedCount: 1, totalCount: 1 }] },
  });
  assert.equal(makeEl('wgg-clear-rank').textContent, 'S');

  // ESCAPING timer
  registered.updateTimers({ phase: 'WGG_ESCAPING', timerEndsAt: Date.now() + 25000 }, 0);
  assert.ok(makeEl('wgg-hud-timer').textContent.includes('🚽'));

  registered.onLeaveView();
});
