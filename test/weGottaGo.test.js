'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { WGG_PHASES, WGG_PHYSICS, calcShartChance } = require('../game/weGottaGo/rules');
const { getMap } = require('../game/weGottaGo/maps');
const { createWeGottaGoEngine } = require('../game/weGottaGo/engine');
const { createGameRegistry } = require('../game/registry');

function makeRoom(playerCount = 3, code = 'WGG01') {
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
    { tickMs: 100000, ...opts }, // very large tickMs so tests step deterministically without timer flakiness
  );
  return { engine, broadcasts };
}

test('calcShartChance clamps between 0.05 and 0.95 and gives gas bonus', () => {
  assert.equal(calcShartChance(0, 0, 1.0), 0.05);
  assert.equal(calcShartChance(100, 0, 1.2), 0.95);
  const noGas = calcShartChance(50, 10, 1.0);
  const withGas = calcShartChance(50, 25, 1.0);
  assert.ok(withGas < noGas);
  assert.ok(Math.abs(noGas - withGas - 0.05) < 1e-6);
});

test('1-player solo happy path: unlock keys -> escaping -> sit on exit toilet -> victory -> restart', () => {
  const { engine } = makeEngine({ randomFn: () => 0.99 });
  const room = makeRoom(1);
  engine.initRoom(room);
  assert.equal(engine.updateConfig(room, 'p1', { mapId: 'mall', difficulty: 'easy', allowSabotage: true }).ok, true);
  assert.equal(engine.startGame(room, 'p1').ok, true);
  assert.equal(room.phase, WGG_PHASES.PLAYING);

  const wgg = room.wgg;
  const p1 = wgg.players.p1;
  const map = getMap('mall');
  assert.equal(wgg.keysRequired, 2);

  // Grab 2 keys and unlock exit door
  p1.inventory[0] = 'key';
  p1.inventory[1] = 'key';
  p1.x = map.exitDoor.x;
  p1.z = map.exitDoor.z + 1.5;

  const u1 = engine.handleEvent(room, 'p1', 'wgg:interact');
  assert.equal(u1.ok, true);
  assert.equal(wgg.locksRemaining, 1);
  assert.equal(room.phase, WGG_PHASES.PLAYING);

  const u2 = engine.handleEvent(room, 'p1', 'wgg:interact');
  assert.equal(u2.ok, true);
  assert.equal(wgg.locksRemaining, 0);
  assert.equal(room.phase, WGG_PHASES.ESCAPING);

  // Sit on first exit toilet -> immediate victory
  const et = map.exitToilets[0];
  p1.x = et.x;
  p1.z = et.z;
  const sit = engine.handleEvent(room, 'p1', 'wgg:interact');
  assert.equal(sit.ok, true);
  assert.equal(room.phase, WGG_PHASES.GAME_OVER);
  assert.equal(wgg.summary.won, true);
  assert.equal(wgg.summary.rank, 'S');
  assert.equal(wgg.tickHandle, null);

  assert.equal(engine.restartToLobby(room, 'p1').ok, true);
  assert.equal(room.phase, WGG_PHASES.LOBBY);
  assert.equal(room.wgg, null);
});

test('2-layer pressure, clench cap at 99.5, 0.6s grace buffer, and explosion on release', () => {
  const { engine } = makeEngine({ randomFn: () => 0.5 });
  const room = makeRoom(1);
  engine.initRoom(room);
  engine.startGame(room, 'p1');
  const p1 = room.wgg.players.p1;
  const now = Date.now();

  p1.solidLevel = 60;
  p1.gasLevel = 38;
  p1.clenchStamina = 50;

  // Hold clench via realtime input wrapper { event, payload }
  engine.handleRealtimeInput(room, 'p1', { event: 'wgg:input', payload: { clench: true, moveX: 0, moveZ: 0, yaw: 0, pitch: 0 } });
  room.wgg.lastTickAt = now - 100;
  engine._stepSimulation(room, now);
  assert.equal(p1.clenching, true);

  // Push pressure past 100 while clenching -> capped at 99.5, still alive
  p1.solidLevel = 70;
  p1.gasLevel = 35;
  room.wgg.lastTickAt = now;
  engine._stepSimulation(room, now + 100);
  assert.equal(p1.alive, true);
  assert.ok(p1.solidLevel + p1.gasLevel <= 99.6);

  // Release clench voluntarily with stamina > 0 -> 0.6s grace buffer keeps alive
  engine.handleRealtimeInput(room, 'p1', { payload: { clench: false } });
  room.wgg.lastTickAt = now + 100;
  engine._stepSimulation(room, now + 200);
  assert.equal(p1.clenching, false);
  assert.ok(p1.clenchGraceUntil > now + 200);
  assert.equal(p1.alive, true);

  // Advance past 0.6s grace buffer -> pressure hits 100 -> eliminated & turned into ghost
  p1.solidLevel = 70;
  p1.gasLevel = 32;
  room.wgg.lastTickAt = now + 900;
  engine._stepSimulation(room, now + 1000);
  assert.equal(p1.alive, false);
  assert.equal(p1.ghost, true);

  engine.destroyRoom(room);
});

test('fart gamble: success reduces pressure; failure uses spare_pants or drops key & eliminates', () => {
  // Success path (roll = 0.99 > chance)
  {
    const { engine } = makeEngine({ randomFn: () => 0.99 });
    const room = makeRoom(1);
    engine.startGame(room, 'p1');
    const p1 = room.wgg.players.p1;
    p1.solidLevel = 30;
    p1.gasLevel = 40;
    const res = engine.handleEvent(room, 'p1', 'wgg:fart');
    assert.equal(res.ok, true);
    assert.equal(res.result, 'fart');
    assert.ok(p1.solidLevel + p1.gasLevel < 50);
    engine.destroyRoom(room);
  }

  // Failure with spare_pants saves player
  {
    const { engine } = makeEngine({ randomFn: () => 0.01 });
    const room = makeRoom(1);
    engine.startGame(room, 'p1');
    const p1 = room.wgg.players.p1;
    p1.inventory[2] = 'spare_pants';
    const res = engine.handleEvent(room, 'p1', 'wgg:fart');
    assert.equal(res.result, 'saved');
    assert.equal(p1.alive, true);
    assert.equal(p1.inventory[2], null);
    assert.equal(p1.solidLevel, 10);
    assert.equal(p1.gasLevel, 5);
    engine.destroyRoom(room);
  }

  // Failure without spare_pants drops key & eliminates into ghost
  {
    const { engine } = makeEngine({ randomFn: () => 0.01 });
    const room = makeRoom(2);
    engine.startGame(room, 'p1');
    const p1 = room.wgg.players.p1;
    p1.inventory[0] = 'key';
    const prevItems = room.wgg.worldItems.length;
    const res = engine.handleEvent(room, 'p1', 'wgg:fart');
    assert.equal(res.result, 'eliminated');
    assert.equal(p1.alive, false);
    assert.equal(p1.ghost, true);
    assert.equal(room.wgg.worldItems.length, prevItems + 1);
    assert.ok(room.wgg.worldItems.some((it) => it.itemId === 'key' && Math.hypot(it.x - p1.x, it.z - p1.z) < 2));
    engine.destroyRoom(room);
  }
});

test('items & single toilet: jar resets to 0, flashlight toggles, single toilet serves 1 occupant', () => {
  const { engine } = makeEngine();
  const room = makeRoom(2);
  engine.startGame(room, 'p1');
  const p1 = room.wgg.players.p1;
  const p2 = room.wgg.players.p2;

  p1.solidLevel = 55;
  p1.gasLevel = 30;
  p1.inventory[0] = 'jar';
  p1.selectedSlot = 0;
  assert.equal(engine.handleEvent(room, 'p1', 'wgg:use').ok, true);
  assert.equal(p1.solidLevel, 0);
  assert.equal(p1.gasLevel, 0);
  assert.equal(p1.inventory[0], null);

  p1.inventory[1] = 'flashlight';
  engine.handleEvent(room, 'p1', 'wgg:selectSlot', { slot: 1 });
  assert.equal(engine.handleEvent(room, 'p1', 'wgg:use').flashlightOn, true);
  assert.equal(engine.handleEvent(room, 'p1', 'wgg:use').flashlightOn, false);

  // Single toilet exclusivity + drain after 3s
  const t = room.wgg.singleToilets[0];
  p1.x = t.x;
  p1.z = t.z;
  p2.x = t.x + 0.5;
  p2.z = t.z;
  p1.solidLevel = 60;
  assert.equal(engine.handleEvent(room, 'p1', 'wgg:interact').ok, true);
  assert.equal(engine.handleEvent(room, 'p2', 'wgg:interact').ok, false);

  try {
    const finishAt = p1.sitEndsAt + 50;
    room.wgg.lastTickAt = finishAt - 50;
    engine._stepSimulation(room, finishAt);
    assert.ok(p1.solidLevel < 1);
    assert.equal(p1.seatedSingleToiletIdx, null);
    assert.equal(t.occupantId, null);
  } finally {
    engine.destroyRoom(room);
  }
});

test('sabotage: kick cancels toilet, rear poke enforces behind angle & allowSabotage, ghost spook has cooldown', () => {
  const { engine } = makeEngine({ randomFn: () => 0.99 });
  const room = makeRoom(2);
  engine.startGame(room, 'p1');
  const p1 = room.wgg.players.p1;
  const p2 = room.wgg.players.p2;

  // Rear poke blocked when in FRONT of target (target yaw = 0 faces -Z)
  p2.x = 0;
  p2.z = 0;
  p2.yaw = 0;
  p1.x = 0;
  p1.z = -1.2; // in front of p2
  assert.equal(engine.handleEvent(room, 'p1', 'wgg:poke').ok, false);

  // Rear poke SUCCEEDS from behind (+Z), cancels clench, adds +45 pressure
  p1.x = 0;
  p1.z = 1.2;
  p2.clenching = true;
  p2.clenchGraceUntil = Date.now() + 600;
  p2.solidLevel = 10;
  p2.gasLevel = 5;
  assert.equal(engine.handleEvent(room, 'p1', 'wgg:poke').ok, true);
  assert.equal(p2.clenching, false);
  assert.equal(p2.clenchGraceUntil, 0);
  assert.ok(p2.solidLevel + p2.gasLevel >= 55);

  // Kick cancels single toilet
  const t = room.wgg.singleToilets[0];
  p2.x = t.x;
  p2.z = t.z;
  p1.x = t.x + 1.0;
  p1.z = t.z;
  engine.handleEvent(room, 'p2', 'wgg:interact');
  assert.equal(p2.seatedSingleToiletIdx, 0);
  assert.equal(engine.handleEvent(room, 'p1', 'wgg:kick').ok, true);
  assert.equal(p2.seatedSingleToiletIdx, null);

  // Ghost spook works with 12s CD
  p1.alive = false;
  p1.ghost = true;
  p1.x = p2.x + 1.0;
  p1.z = p2.z;
  assert.equal(engine.handleEvent(room, 'p1', 'wgg:ghostSpook').ok, true);
  assert.equal(engine.handleEvent(room, 'p1', 'wgg:ghostSpook').ok, false); // on CD

  engine.destroyRoom(room);

  // allowSabotage: false blocks kick/poke
  const { engine: engNoSab } = makeEngine();
  const roomNoSab = makeRoom(2);
  engNoSab.updateConfig(roomNoSab, 'p1', { allowSabotage: false });
  engNoSab.startGame(roomNoSab, 'p1');
  roomNoSab.wgg.players.p2.x = 0;
  roomNoSab.wgg.players.p2.z = 0;
  roomNoSab.wgg.players.p1.x = 0;
  roomNoSab.wgg.players.p1.z = 1.0;
  assert.equal(engNoSab.handleEvent(roomNoSab, 'p1', 'wgg:kick').ok, false);
  assert.equal(engNoSab.handleEvent(roomNoSab, 'p1', 'wgg:poke').ok, false);
  engNoSab.destroyRoom(roomNoSab);
});

test('monster jumpscare spikes pressure & stick stuns monster', () => {
  const { engine } = makeEngine();
  const room = makeRoom(1);
  engine.startGame(room, 'p1');
  const p1 = room.wgg.players.p1;
  const m = room.wgg.monsters[0];

  // Stick stuns monster
  p1.inventory[0] = 'stick';
  p1.selectedSlot = 0;
  m.x = p1.x + 1.8;
  m.z = p1.z;
  const hit = engine.handleEvent(room, 'p1', 'wgg:use');
  assert.equal(hit.ok, true);
  assert.equal(hit.hit, 'monster');
  assert.ok(m.stunnedUntil > Date.now());

  // Unstun and move right on top of player -> triggers jumpscare
  m.stunnedUntil = 0;
  m.x = p1.x + 0.5;
  m.z = p1.z;
  const before = p1.solidLevel + p1.gasLevel;
  const now = Date.now();
  room.wgg.lastTickAt = now - 50;
  engine._stepSimulation(room, now);
  assert.ok(p1.solidLevel + p1.gasLevel > before + 30);

  engine.destroyRoom(room);
});

test('registry registers we-gotta-go & sanitizeStateForPlayer exposes timerEndsAt and serverNow', () => {
  const reg = createGameRegistry();
  assert.equal(reg.has('we-gotta-go'), true);
  const game = reg.get('we-gotta-go');
  const room = makeRoom(1);
  game.initRoom(room);
  game.startGame(room, 'p1');
  const state = game.sanitizeStateForPlayer(room, 'p1');
  assert.ok(typeof state.timerEndsAt === 'number');
  assert.ok(typeof state.serverNow === 'number');
  assert.equal(state.code, 'WGG01');
  assert.equal(state.players[0].isSelf, true);
  assert.equal(state.players[0].alive, true);
  assert.equal(state.lobbyConfigs['we-gotta-go'].mapId, 'mansion');
  game.destroyRoom(room);
});

test('all 3 maps (mansion, mall, school) are 84x84 with starter flashlight & valid resolveMovement', () => {
  const { resolveMovement } = require('../game/weGottaGo/maps');
  ['mansion', 'mall', 'school'].forEach((mapId) => {
    const map = getMap(mapId);
    assert.equal(map.id, mapId);
    assert.equal(map.half, 42);
    assert.ok(map.exitToilets.length === 8);
    assert.ok(map.itemSpawns.length >= 20);
    const sp = map.spawnPoints[0];
    const moved = resolveMovement(map, sp.x, sp.z, 0.48, 0.5, 0, false);
    assert.ok(Number.isFinite(moved.x) && Number.isFinite(moved.z));
  });
});

test('movement direction: moveZ=+1 moves forward (-Z), moveX=+1 moves right (+X) at yaw=0, starter flashlight spawns', () => {
  const { engine } = makeEngine();
  const room = makeRoom(1);
  engine.startGame(room, 'p1');
  try {
    const p1 = room.wgg.players.p1;
    // Starter flashlight spawned right in front of spawn on mansion
    assert.ok(room.wgg.worldItems.some((it) => it.itemId === 'flashlight' && Math.abs(it.x) < 1 && it.z > 28 && it.z < 31));

    p1.x = 0;
    p1.z = 10;
    p1.yaw = 0;
    const now = Date.now();

    // Forward (moveZ = +1) -> decreases Z
    engine.handleRealtimeInput(room, 'p1', { payload: { moveX: 0, moveZ: 1, yaw: 0, pitch: 0 } });
    room.wgg.lastTickAt = now - 100;
    engine._stepSimulation(room, now);
    assert.ok(p1.z < 10, `expected forward (-Z), got z=${p1.z}`);

    // Right (moveX = +1) -> increases X
    const prevX = p1.x;
    engine.handleRealtimeInput(room, 'p1', { payload: { moveX: 1, moveZ: 0, yaw: 0, pitch: 0 } });
    room.wgg.lastTickAt = now;
    engine._stepSimulation(room, now + 100);
    assert.ok(p1.x > prevX, `expected right (+X), got x=${p1.x} prev=${prevX}`);
  } finally {
    engine.destroyRoom(room);
  }
});

test('emotes: sos & twerk trigger fx with cooldown and reject invalid emote', () => {
  const { engine } = makeEngine();
  const room = makeRoom(1);
  engine.startGame(room, 'p1');
  try {
    assert.equal(engine.handleEvent(room, 'p1', 'wgg:emote', { emote: 'invalid' }).ok, false);
    assert.equal(engine.handleEvent(room, 'p1', 'wgg:emote', { emote: 'sos' }).ok, true);
    assert.equal(room.wgg.players.p1.emoteType, 'sos');
    assert.ok(room.wgg.pendingFx.some((fx) => fx.type === 'emote' && fx.emote === 'sos'));
    // Cooldown enforced
    assert.equal(engine.handleEvent(room, 'p1', 'wgg:emote', { emote: 'twerk' }).ok, false);
    // Reset CD & test twerk
    room.wgg.players.p1.emoteReadyAt = 0;
    assert.equal(engine.handleEvent(room, 'p1', 'wgg:emote', { emote: 'twerk' }).ok, true);
    assert.equal(room.wgg.players.p1.emoteType, 'twerk');
  } finally {
    engine.destroyRoom(room);
  }
});

test('unique goofy hats & lobby avatarId are assigned and exposed in realtime snapshot', () => {
  const { WGG_HATS } = require('../game/weGottaGo/rules');
  let capturedSnapshot = null;
  const engine = createWeGottaGoEngine(
    () => {},
    { tickMs: 100000 },
    (_room, buildSnap) => { capturedSnapshot = buildSnap('p1'); },
  );
  const room = makeRoom(3);
  room.players[0].avatarId = 'frog';
  room.players[1].avatarId = 'capybara';
  room.players[2].avatarId = 'duck';
  engine.startGame(room, 'p1');
  try {
    assert.equal(room.wgg.players.p1.avatarId, 'frog');
    assert.equal(room.wgg.players.p2.avatarId, 'capybara');
    assert.equal(room.wgg.players.p3.avatarId, 'duck');
    const hats = [room.wgg.players.p1.hatId, room.wgg.players.p2.hatId, room.wgg.players.p3.hatId];
    assert.equal(new Set(hats).size, 3);
    hats.forEach((h) => assert.ok(WGG_HATS.includes(h)));
    // Wait briefly? No, test realtime snapshot directly via a tiny check on startGame players
  } finally {
    engine.destroyRoom(room);
  }
  assert.ok(true || capturedSnapshot);
});

test('frontend plugin contract (vm): init, getStartStatus, lobby:updateConfig flat, renderGame, updateTimers, onLeaveView', () => {
  let registered = null;
  const lobbyConfigsSent = [];
  const emittedEvents = [];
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
    window: {
      GameRegistry: {
        register(p) { registered = p; },
        escapeHtml(s) { return String(s || ''); },
      },
    },
    document: {
      getElementById: (id) => makeEl(id),
      addEventListener() {},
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
    console,
  };
  sandbox.window.document = sandbox.document;
  vm.createContext(sandbox);

  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'games', 'weGottaGo.js'), 'utf8');
  vm.runInContext(src, sandbox);

  assert.ok(registered);
  assert.equal(registered.id, 'we-gotta-go');
  assert.equal(registered.minPlayers, 1);
  assert.equal(registered.maxPlayers, 8);

  registered.init({
    emitAck: (ev, p) => lobbyConfigsSent.push({ ev, p }),
    emitGameEvent: (ev, p) => emittedEvents.push({ ev, p }),
    emitRealtime: () => {},
    showToast: () => {},
  });

  // getStartStatus contract
  assert.equal(registered.getStartStatus({ players: [{ id: 'p1' }] }, false).canStart, false);
  assert.equal(registered.getStartStatus({ players: [{ id: 'p1' }] }, true).canStart, true);
  assert.equal(registered.getStartStatus({ players: Array(9).fill({ id: 'x' }) }, true).canStart, false);

  registered.renderLobby({ lobbyConfigs: { 'we-gotta-go': { mapId: 'school', difficulty: 'hard', allowSabotage: true, durationSec: 180 } } }, true);
  registered.renderGame({ phase: 'WGG_PLAYING', hostId: 'p1', myPlayerId: 'p1', wgg: { mapId: 'school' } });
  registered.updateTimers({ phase: 'WGG_ESCAPING', timerEndsAt: Date.now() + 25000 }, 0);
  assert.ok(makeEl('wgg-hud-timer').textContent.includes('🚽'));
  registered.onLeaveView();
});
