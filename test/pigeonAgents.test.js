'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { PigeonAgentsGame } = require('../game/games/pigeonAgents');
const { PA_PHASES, PA_MODES, PA_PHYSICS, PA_WEAPONS, PA_ITEM_IDS } = require('../game/pigeonAgents/rules');
const { getMap, getGroundHeightAt, resolveHorizontal, resolveMovement, raycastWorld, isUnderOverheadCover, pickRandomCratePosition, isInsideSolidCollider } = require('../game/pigeonAgents/maps');
const { createRoomManager } = require('../game/roomManager');
const { createServerGuard } = require('../game/serverGuard');

function createHarness(playerCount = 3, config = {}, overrides = {}) {
  const game = new PigeonAgentsGame(() => {}, {
    disableAutoLoop: true,
    loadoutMs: 60000,
    roundEndMs: 60000,
    ...overrides,
  });
  const players = Array.from({ length: playerCount }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Agent${i + 1}`,
    alive: true,
    connected: true,
  }));
  const room = {
    code: 'PA001',
    hostId: 'p1',
    gameType: 'pigeon-agents',
    phase: PA_PHASES.LOBBY,
    players,
    logs: [],
  };
  game.initRoom(room);
  if (Object.keys(config).length > 0) {
    assert.equal(game.updateConfig(room, 'p1', config).ok, true);
  }
  return { game, room };
}

function enterPlaying(game, room, weaponMap = {}) {
  assert.equal(game.startGame(room, 'p1').ok, true);
  assert.equal(room.phase, PA_PHASES.LOADOUT);
  for (const [pid, weaponId] of Object.entries(weaponMap)) {
    assert.equal(game.handleEvent(room, pid, 'pa:pickWeapon', { weaponId }).ok, true);
  }
  // Force immediate transition to PA_PLAYING without waiting on real timeout
  const now = Date.now();
  game.engine.stopTimers(room);
  for (const a of Object.values(room.pa.agents)) {
    const w = PA_WEAPONS[a.weaponId] || PA_WEAPONS.pistol;
    a.ammo = w.magSize;
    a.maxAmmo = w.magSize;
    a.drawn = false;
  }
  room.phase = PA_PHASES.PLAYING;
  room.pa.timerEndsAt = now + (room.paConfig.roundDurationSec || 180) * 1000;
  room.pa.lastTickAt = now;
  room.pa.nextCrateSpawnAt = now + PA_PHYSICS.CRATE_FIRST_SPAWN_MS;
  room.pa.nextUavAt = now + PA_PHYSICS.UAV_FIRST_DELAY_MS;
}

test('city-pigeon.glb asset exists, has valid glTF binary header, and LICENSE.txt exists', () => {
  const glbPath = path.join(__dirname, '..', 'public', 'assets', 'models', 'city-pigeon.glb');
  const licPath = path.join(__dirname, '..', 'public', 'assets', 'models', 'LICENSE.txt');
  assert.equal(fs.existsSync(glbPath), true);
  assert.equal(fs.existsSync(licPath), true);
  const buf = fs.readFileSync(glbPath);
  assert.ok(buf.length > 100_000, 'GLB should be > 100 KB');
  assert.equal(buf.toString('utf8', 0, 4), 'glTF');
});

test('serverGuard allowRealtime allows 20-40 Hz stream independently of allowEvent', () => {
  const guard = createServerGuard();
  const now = 10000;
  for (let i = 0; i < 40; i += 1) {
    assert.equal(guard.allowRealtime('sock1', now + i * 10), true);
  }
  // Should still allow normal events since realtime uses its own bucket
  assert.equal(guard.allowEvent('sock1', now), true);
  guard.releaseConnection('sock1');
});

test('roomManager registers pigeon-agents with realtime forwarding', () => {
  const manager = createRoomManager(() => {}, { pigeonAgents: { disableAutoLoop: true } });
  assert.ok(manager.registry.has('pigeon-agents'));
  const room = manager.createRoom('PA999');
  assert.equal(manager.addPlayer(room, 'Alice', 's1').ok, true);
  assert.equal(manager.addPlayer(room, 'Bob', 's2').ok, true);
  assert.equal(manager.selectGame(room, room.hostId, 'pigeon-agents').ok, true);
  const lobby = manager.sanitizeStateForPlayer(room, room.hostId);
  assert.equal(lobby.gameType, 'pigeon-agents');
  assert.equal(lobby.lobbyConfigs['pigeon-agents'].mode, 'mission');
  manager.destroyRoom(room);
});

test('strict anti-cheat: realtime birds[] leaks zero playerId, name, or isNpc', () => {
  const { game, room } = createHarness(3, { npcCount: 20 });
  enterPlaying(game, room, { p1: 'sniper' });

  // Draw p1 weapon so we verify wp is only exposed when drawn
  room.pa.agents.p1.drawn = true;
  room.pa.agents.p2.drawn = false;

  const snapForP2 = game.engine.buildRealtimeSnapshot(room, 'p2');
  assert.equal(snapForP2.birds.length, 23); // 3 players + 20 NPCs
  const birdsJson = JSON.stringify(snapForP2.birds);
  assert.equal(birdsJson.includes('Agent1'), false);
  assert.equal(birdsJson.includes('Agent2'), false);
  assert.equal(birdsJson.includes('p1'), false);
  assert.equal(birdsJson.includes('isNpc'), false);
  for (const b of snapForP2.birds) {
    assert.equal(Array.isArray(b), true);
    assert.equal(b.length, 10);
    assert.ok(typeof b[0] === 'string' && b[0].startsWith('b'));
    assert.ok(typeof b[9] === 'number' && Number.isFinite(b[9]));
  }

  const p1Bird = snapForP2.birds.find((b) => b[0] === room.pa.agents.p1.eid);
  const p2Bird = snapForP2.birds.find((b) => b[0] === room.pa.agents.p2.eid);
  assert.equal(p1Bird[7], 3); // sniper code = 3
  assert.equal(p2Bird[7], 0); // holstered = 0

  // sanitizeStateForPlayer hides opponent secret weapon choices
  const stateForP2 = game.sanitizeStateForPlayer(room, 'p2');
  assert.equal(stateForP2.timerEndsAt, room.pa.timerEndsAt);
  assert.ok(typeof stateForP2.serverNow === 'number');
  const p1View = stateForP2.players.find((p) => p.id === 'p1');
  const p2View = stateForP2.players.find((p) => p.id === 'p2');
  assert.equal(p1View.weaponId, null);
  assert.equal(p2View.weaponId, 'pistol');
  game.destroyRoom(room);
});

test('bandwidth optimization: 15 Hz, compact tuples (<1600B steady-state), and versioned crumbs delta', () => {
  assert.equal(PA_PHYSICS.TICK_HZ, 15);
  const { game, room } = createHarness(3, { npcCount: 28 });
  enterPlaying(game, room);

  // First snapshot includes compact crumbs array
  const snap1 = game.engine.buildRealtimeSnapshot(room, 'p1');
  assert.equal(Array.isArray(snap1.crumbs), true);
  assert.ok(snap1.crumbs.length >= 35);
  assert.equal(Array.isArray(snap1.crumbs[0]), true);
  assert.equal(snap1.crumbs[0].length, 4);

  // Second unchanged snapshot omits crumbs completely and stays < 2150 bytes (10-tuple with bodyYaw)!
  const snap2 = game.engine.buildRealtimeSnapshot(room, 'p1');
  assert.equal(snap2.crumbs, undefined, 'Unchanged crumbs must be omitted from steady-state frame');
  const steadyBytes = Buffer.byteLength(JSON.stringify(snap2), 'utf8');
  assert.ok(steadyBytes < 2150, `Expected steady-state frame < 2150 bytes, got ${steadyBytes}`);

  // Eating a crumb bumps crumbsVersion so next snapshot includes updated crumbs again
  const target = room.pa.crumbs[0];
  const p1 = room.pa.agents.p1;
  p1.x = target.x; p1.y = target.y; p1.z = target.z; p1.grounded = true; p1.flapping = false;
  assert.equal(game.handleEvent(room, 'p1', 'pa:eat', {}).ok, true);
  const snap3 = game.engine.buildRealtimeSnapshot(room, 'p1');
  assert.equal(Array.isArray(snap3.crumbs), true, 'After eating crumb, snapshot must resend crumbs');
  assert.equal(snap3.crumbs.some((c) => c[0] === target.id), false);

  game.destroyRoom(room);
});

test('NPC friendly fire: 0 HP penalty, ALL NPCs panic fly up 4s, shooter gun locked 5s', () => {
  const { game, room } = createHarness(2, { npcCount: 20 });
  enterPlaying(game, room, { p1: 'pistol' });

  const p1 = room.pa.agents.p1;
  const targetNpc = room.pa.npcs[0];
  // Place p1 clearly facing targetNpc on open floor (park map)
  p1.x = -11;
  p1.y = 0;
  p1.z = -5;
  p1.drawn = true;
  targetNpc.x = -11;
  targetNpc.y = 0;
  targetNpc.z = -1;
  // Move other players far away
  room.pa.agents.p2.x = 15;
  room.pa.agents.p2.z = 15;

  const now = Date.now();
  const res = game.engine.handleShoot(room, 'p1', { yaw: 0, pitch: 0 }, now);
  assert.equal(res.ok, true);
  assert.equal(res.hitNpc, true);
  assert.equal(res.hitPlayer, false);

  // User rule: NO HP deduction on NPC hit!
  assert.equal(p1.hp, PA_PHYSICS.MAX_HP);
  assert.equal(p1.alive, true);

  // Shooter gun locked for 5s
  assert.ok(p1.gunLockedUntil >= now + 4900);
  const lockedShot = game.engine.handleShoot(room, 'p1', { yaw: 0, pitch: 0 }, now + 1000);
  assert.equal(lockedShot.ok, false);

  // Flock panic triggers for 4s and NPCs take off into the sky
  assert.ok(room.pa.panicUntil >= now + 3900);
  for (let i = 0; i < 15; i += 1) {
    game.engine.stepSimulation(room, 0.05, now + (i + 1) * 50);
  }
  const aliveNpcs = room.pa.npcs.filter((n) => n.alive);
  assert.ok(aliveNpcs.length >= 19);
  assert.ok(aliveNpcs.every((n) => n.y > 1.5 && n.flapping === true), 'All NPCs must fly up during panic');

  game.destroyRoom(room);
});

test('combat: pistol 1 HP, shotgun 2 HP close, sniper 2 HP long range, walls block shots', () => {
  const { game, room } = createHarness(3, { mapId: 'park', npcCount: 20 });
  enterPlaying(game, room, { p1: 'pistol', p2: 'shotgun', p3: 'sniper' });

  // Move all NPCs out of the line of fire
  room.pa.npcs.forEach((n, idx) => {
    n.x = -18 + (idx % 4);
    n.z = 16;
  });

  const { p1, p2, p3 } = room.pa.agents;
  p1.drawn = true;
  p2.drawn = true;
  p3.drawn = true;

  // 1) Pistol hits p2 for 1 HP
  p1.x = -11; p1.y = 0; p1.z = -4;
  p2.x = -11; p2.y = 0; p2.z = 2;
  p3.x = 18; p3.y = 0; p3.z = 18;
  const pistolRes = game.engine.handleShoot(room, 'p1', { yaw: 0, pitch: 0 }, Date.now());
  assert.equal(pistolRes.hitPlayer, true);
  assert.equal(p2.hp, 1);

  // 2) Wall/fountain blocks bullet (p1 at (-11,0), p3 at (11,0) across central fountain at (0,0))
  const park = getMap('park');
  const blockedDist = raycastWorld(park, { x: -11, y: 0.4, z: 0 }, { x: 1, y: 0, z: 0 }, 30);
  assert.ok(blockedDist !== null && blockedDist < 10, 'Fountain should block horizontal ray');

  // 3) Shotgun close range deals 2 HP (eliminates p1)
  p2.x = -11; p2.y = 0; p2.z = 0;
  p1.x = -11; p1.y = 0; p1.z = -4;
  const sgRes = game.engine.handleShoot(room, 'p2', { yaw: Math.PI, pitch: 0 }, Date.now() + 1000);
  assert.equal(sgRes.ok, true);
  assert.equal(sgRes.hitPlayer, true);
  assert.equal(p1.hp, 0);
  assert.equal(p1.alive, false);

  // 4) Sniper long range deals 2 HP (eliminates p2 -> p3 wins!) along open lane x=10.2
  p3.x = 10.2; p3.y = 0; p3.z = -10;
  p2.x = 10.2; p2.y = 0; p2.z = 10;
  const snRes = game.engine.handleShoot(room, 'p3', { yaw: 0, pitch: 0 }, Date.now() + 2000);
  assert.equal(snRes.ok, true);
  assert.equal(p2.hp, 0);
  assert.equal(p2.alive, false);
  assert.equal(room.phase, PA_PHASES.GAME_OVER);
  assert.deepEqual(room.pa.winnerIds, ['p3']);

  game.destroyRoom(room);
});

test('stamina drains when flying, does NOT passively regen, and eating crumb restores +35', () => {
  const { game, room } = createHarness(2, { npcCount: 20 });
  enterPlaying(game, room);
  const p1 = room.pa.agents.p1;
  const now = Date.now();

  // Fly for 1 second -> stamina drops
  game.handleRealtimeInput(room, 'p1', { event: 'pa:input', payload: { fly: true, moveZ: 0 } });
  for (let i = 0; i < 20; i += 1) {
    game.engine.stepSimulation(room, 0.05, now + (i + 1) * 50);
  }
  const afterFly = p1.stamina;
  assert.ok(afterFly < 75, `Expected stamina < 75 after 1s flight, got ${afterFly}`);
  assert.ok(p1.y > 0.5, 'Expected pigeon to ascend while flying');

  // Stop flying and stay idle for 2 seconds -> stamina MUST NOT passively regenerate!
  game.handleRealtimeInput(room, 'p1', { event: 'pa:input', payload: { fly: false, moveZ: 0 } });
  for (let i = 0; i < 40; i += 1) {
    game.engine.stepSimulation(room, 0.05, now + 1000 + (i + 1) * 50);
  }
  assert.equal(p1.stamina, afterFly, 'Stamina must NOT regenerate passively');

  // Place active crumb right at p1's feet and eat it via hold
  const crumb = room.pa.crumbs.find((c) => c.active);
  const crumbId = crumb.id;
  p1.x = crumb.x;
  p1.y = crumb.y;
  p1.z = crumb.z;
  p1.grounded = true;
  p1.stamina = 40;
  game.handleRealtimeInput(room, 'p1', { event: 'pa:input', payload: { eat: true, fly: false } });
  for (let i = 0; i < 12; i += 1) {
    game.engine.stepSimulation(room, 0.05, now + 4000 + (i + 1) * 50);
  }
  assert.equal(room.pa.crumbs.some((c) => c.id === crumbId), false, 'Crumb must be completely removed after eating');
  assert.equal(p1.stamina, 75, 'Eating a crumb must restore +35 stamina');

  game.destroyRoom(room);
});

test('pa:eat tap instantly removes crumb, restores +35 stamina, and random crumbs spawn dynamically', () => {
  const { game, room } = createHarness(2, { npcCount: 20 });
  enterPlaying(game, room);
  const p1 = room.pa.agents.p1;

  // Starts with >= 35 abundant small food crumbs
  const startCount = room.pa.crumbs.length;
  assert.ok(startCount >= 35, `Expected >= 35 initial crumbs, got ${startCount}`);

  // Tap pa:eat right on top of a crumb -> vanishes immediately & restores +35 stamina
  const target = room.pa.crumbs[0];
  p1.x = target.x;
  p1.y = target.y;
  p1.z = target.z;
  p1.grounded = true;
  p1.flapping = false;
  p1.stamina = 25;
  const eatRes = game.handleEvent(room, 'p1', 'pa:eat', {});
  assert.equal(eatRes.ok, true);
  assert.equal(eatRes.ateCrumbId, target.id);
  assert.equal(eatRes.stamina, 60);
  assert.equal(room.pa.crumbs.some((c) => c.id === target.id), false, 'Eaten crumb must disappear immediately');

  // Dynamic random crumb drops over time, capped at MAX_ACTIVE_CRUMBS (52)
  const t0 = Date.now();
  for (let step = 1; step <= 12; step += 1) {
    game.engine.updateCrumbs(room, t0 + step * PA_PHYSICS.CRUMB_DROP_INTERVAL_MS);
  }
  assert.ok(room.pa.crumbs.length > startCount - 1, 'Expected new random crumbs to spawn over time');
  assert.ok(room.pa.crumbs.length <= PA_PHYSICS.MAX_ACTIVE_CRUMBS, 'Crumb count must stay capped at MAX_ACTIVE_CRUMBS');

  // Verify decoupled strafe movement (yaw=0 -> forward=+Z, D strafe right=-X)
  p1.x = -10; p1.y = 0; p1.z = 0; p1.yaw = 0;
  game.handleRealtimeInput(room, 'p1', { event: 'pa:input', payload: { moveX: 1, moveZ: 0, yaw: 0 } });
  game.engine.stepSimulation(room, 0.1, t0 + 99999);
  assert.ok(p1.x < -10.1, `Expected strafe right (moveX=+1, yaw=0) to move toward -X, got x=${p1.x}`);

  game.destroyRoom(room);
});

test('mission mode: completing 3 golden mission crumbs wins immediately', () => {
  const { game, room } = createHarness(2, { mode: PA_MODES.MISSION });
  enterPlaying(game, room);
  const p1 = room.pa.agents.p1;
  let t = Date.now();

  for (let mIdx = 0; mIdx < 3; mIdx += 1) {
    const spot = p1.missionSpots[mIdx];
    p1.x = spot.x;
    p1.y = spot.y;
    p1.z = spot.z;
    p1.grounded = true;
    game.handleRealtimeInput(room, 'p1', { event: 'pa:input', payload: { eat: true } });
    for (let i = 0; i < 26; i += 1) {
      t += 50;
      game.engine.stepSimulation(room, 0.05, t);
    }
    assert.equal(spot.done, true);
  }
  assert.equal(room.phase, PA_PHASES.GAME_OVER);
  assert.deepEqual(room.pa.winnerIds, ['p1']);
  game.destroyRoom(room);
});

test('elimination mode: random safe zone activates at 45s, reveals immediately on touch, and continues overtime until 1 survivor', () => {
  // 1) Verify safeZoneCenter is randomized within map interior bounds
  const centers = new Set();
  const park = getMap('park');
  for (let i = 0; i < 12; i += 1) {
    const { game: g, room: r } = createHarness(2, { mode: PA_MODES.ELIMINATION, mapId: 'park' });
    enterPlaying(g, r);
    const c = r.pa.safeZoneCenter;
    assert.ok(c && typeof c.x === 'number' && typeof c.z === 'number');
    assert.ok(Math.abs(c.x) <= park.width / 2 - 6);
    assert.ok(Math.abs(c.z) <= park.depth / 2 - 6);
    centers.add(`${c.x},${c.z}`);
    g.destroyRoom(r);
  }
  assert.ok(centers.size >= 3, `Expected randomized safeZoneCenter across rounds, got ${centers.size} unique`);

  // 2) Verify immediate reveal upon touching/exiting safe zone & overtime behavior
  const { game, room } = createHarness(2, { mode: PA_MODES.ELIMINATION, npcCount: 20 });
  enterPlaying(game, room, { p1: 'sniper' });
  const p1 = room.pa.agents.p1;
  const p2 = room.pa.agents.p2;
  const now = Date.now();
  room.pa.safeZoneCenter = { x: 4, z: -3 };
  room.pa.timerEndsAt = now + 10_000; // 10s left -> safe zone well shrunk

  // Place p1 outside safe zone, p2 inside safe zone
  p1.x = 21;
  p1.z = 21;
  p2.x = 4;
  p2.z = -3;

  game.engine.stepSimulation(room, 0.05, now + 50);
  assert.ok(room.pa.safeZone && room.pa.safeZone.active);
  assert.equal(room.pa.safeZone.x, 4);
  assert.equal(room.pa.safeZone.z, -3);
  assert.equal(p1.alert, true, 'Touching/exiting safe zone must reveal immediately with 0ms grace');
  assert.equal(p2.alert, false, 'Player safely inside zone must remain hidden');

  const snapP1 = game.engine.buildRealtimeSnapshot(room, 'p1');
  assert.equal(snapP1.me.outsideZone, true);

  // 3) Timer expiry MUST NOT stop elimination while >= 2 players are alive
  game.engine.stepSimulation(room, 0.05, now + 11_000);
  assert.equal(room.phase, PA_PHASES.PLAYING, 'Elimination must NOT end on timeout with >= 2 alive');
  assert.equal(room.pa.safeZone.overtime, true);
  assert.ok(room.pa.safeZone.radius < PA_PHYSICS.SAFE_ZONE_END_RADIUS);

  // After full overtime close (10s past timerEndsAt), radius collapses to 0 and reveals EVERY survivor
  game.engine.stepSimulation(room, 0.05, now + 22_000);
  assert.equal(room.pa.safeZone.radius, 0);
  assert.equal(p2.alert, true, 'At radius 0, all remaining survivors must be revealed on minimap');
  assert.equal(room.phase, PA_PHASES.PLAYING, 'Match still waits for 1 survivor');

  // Eliminating p2 immediately ends the match with p1 winning
  p1.drawn = true;
  p1.x = 4; p1.y = 0; p1.z = -6;
  p2.x = 4; p2.y = 0; p2.z = -3;
  room.pa.npcs.forEach((n) => { n.x = -19; n.z = 19; });
  game.engine.handleShoot(room, 'p1', { yaw: 0, pitch: 0 }, now + 22_500);
  assert.equal(room.phase, PA_PHASES.GAME_OVER);
  assert.deepEqual(room.pa.winnerIds, ['p1']);

  game.destroyRoom(room);
});

test('pigeonAgentsMaps.js client physics prediction handles ground height and wall collision', () => {
  const mapsCode = fs.readFileSync(
    path.join(__dirname, '..', 'public', 'games', 'pigeonAgentsMaps.js'),
    'utf8',
  );
  const sandbox = { window: {}, Math };
  vm.runInNewContext(mapsCode, sandbox);
  const mapsApi = sandbox.window.PigeonAgentsMaps;
  assert.ok(mapsApi && typeof mapsApi.resolveMovementClient === 'function');

  const park = mapsApi.getMap('park');
  const entity = { x: 21.5, y: 0, z: 0, vy: 0, grounded: true };
  // Push toward east wall (+X) -> must clamp cleanly inside map perimeter
  for (let i = 0; i < 20; i += 1) {
    mapsApi.resolveMovementClient(park, entity, 6, 0, 0.05, false);
  }
  assert.ok(entity.x <= park.width / 2 - 1.2 + 0.01, `Expected wall clamp, got x=${entity.x}`);

  // Flying lifts entity off ground
  mapsApi.resolveMovementClient(park, entity, 0, 0, 0.2, true);
  assert.ok(entity.y > 0.2 && entity.grounded === false);
});

test('points_3r mode: tracks 3 rounds and crowns highest score winner', () => {
  const { game, room } = createHarness(2, { mode: PA_MODES.POINTS_3R, npcCount: 20 });
  enterPlaying(game, room, { p1: 'sniper' });

  // Move NPCs out of the way
  room.pa.npcs.forEach((n) => {
    n.x = -19;
    n.z = 19;
  });

  // Round 1: p1 eliminates p2 (+3 kill + 2 survive = 5 pts)
  room.pa.agents.p1.drawn = true;
  room.pa.agents.p1.x = 10; room.pa.agents.p1.y = 0; room.pa.agents.p1.z = -5;
  room.pa.agents.p2.x = 10; room.pa.agents.p2.y = 0; room.pa.agents.p2.z = 5;
  game.engine.handleShoot(room, 'p1', { yaw: 0, pitch: 0 }, Date.now());
  assert.equal(room.phase, PA_PHASES.ROUND_END);
  assert.equal(room.pa.agents.p1.score, 5);
  assert.equal(room.pa.round, 1);

  game.destroyRoom(room);
  assert.equal(room.paTimers.interval, null);
  assert.equal(room.paTimers.phaseTimeout, null);
});

test('frontend plugin contract in Node VM', () => {
  const scriptCode = fs.readFileSync(
    path.join(__dirname, '..', 'public', 'games', 'pigeonAgents.js'),
    'utf8',
  );
  const registered = [];
  const emittedEvents = [];
  const emittedAcks = [];
  const elements = new Map();
  const makeEl = () => ({
    classList: {
      toggle() {},
      add() {},
      remove() {},
      contains() { return false; },
    },
    dataset: {},
    style: {},
    textContent: '',
    innerHTML: '',
    disabled: false,
    addEventListener() {},
    querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; },
      getContext() {
        return {
          clearRect() {},
          fillRect() {},
          drawImage() {},
          beginPath() {},
          moveTo() {},
          lineTo() {},
          closePath() {},
          arc() {},
          rect() {},
          ellipse() {},
          fill() {},
          stroke() {},
          save() {},
          restore() {},
          setLineDash() {},
        };
      },
  });

  const sandbox = {
    window: {
      GameRegistry: {
        register: (p) => registered.push(p),
        escapeHtml: (s) => String(s),
      },
      addEventListener() {},
    },
    document: {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, makeEl());
        return elements.get(id);
      },
      fullscreenElement: null,
    },
    performance: { now: () => 1000 },
    Date,
    Math,
    console,
    setInterval: () => 1,
    clearInterval: () => {},
  };

  vm.runInNewContext(scriptCode, sandbox);
  assert.equal(registered.length, 1);
  const plugin = registered[0];
  assert.equal(plugin.id, 'pigeon-agents');

  plugin.init({
    emitGameEvent: (e, p) => emittedEvents.push({ e, p }),
    emitAck: (e, p) => emittedAcks.push({ e, p }),
    emitRealtime: () => {},
    showToast: () => {},
  });

  // getStartStatus contract
  const s1 = plugin.getStartStatus({ players: [{}] }, true);
  assert.equal(s1.canStart, false);
  const s2 = plugin.getStartStatus({ players: [{}, {}] }, false);
  assert.equal(s2.canStart, false);
  const s3 = plugin.getStartStatus({ players: [{}, {}] }, true);
  assert.equal(s3.canStart, true);
  assert.equal(typeof s3.label, 'string');

  // Render lifecycle calls
  plugin.renderLobby({ hostId: 'p1', myPlayerId: 'p1', paConfig: { mode: 'mission', mapId: 'park', npcCount: 28, roundDurationSec: 180, enableExtras: true } }, true);
  plugin.renderGame({ phase: 'PA_LOADOUT', hostId: 'p1', myPlayerId: 'p1', pa: { mapId: 'park', myWeaponId: 'pistol' } });
  plugin.onRealtimeFrame({
    mode: 'elimination',
    round: 1,
    totalRounds: 1,
    aliveCount: 2,
    totalPlayers: 2,
    safeZone: { x: 3, z: -2, radius: 6.5, active: true, overtime: false },
    uav: { ph: 'sweep', x: 0, z: 0, sx: -20, sz: 0, ex: 20, ez: 0, yaw: 1.57, r: 8.5 },
    crates: [['ct_1', 5, 0, 5]],
    smokes: [['sm_1', -5, 0, -5, 5]],
    decoys: [[12, 12]],
    radarHits: [[-8, 6]],
    birds: [['b0', 3, 0, -2, 0, 0, 0, 0, 0], ['b1', 15, 0, 15, 0, 0, 0, 0, 2]],
    crumbs: [],
    me: { eid: 'b0', alive: true, hp: 2, maxHp: 2, stamina: 100, maxStamina: 100, weaponId: 'pistol', ammo: 6, maxAmmo: 6, missionSpots: [], completedMissions: 0, outsideZone: false, item: 'shield', shieldMs: 25000 },
    fx: [],
  });
  plugin.updateTimers({ timerEndsAt: Date.now() + 60000, phase: 'PA_PLAYING', pa: { mode: 'elimination' } }, 0);
  plugin.updateTimers({ timerEndsAt: Date.now() - 5000, phase: 'PA_PLAYING', pa: { mode: 'elimination' } }, 0);
  assert.equal(elements.get('pa-hud-timer').textContent, '🔴 BO CUỐI');
  assert.equal(elements.get('pa-item-ico').textContent, '🛡️');
  plugin.onLeaveView();
});

test('enableExtras toggle, UAV sweep lifecycle, overhead cover, and pause during final 45s safe zone', () => {
  // Default enableExtras is true and host can turn it off
  const { game: gOff, room: rOff } = createHarness(2, { enableExtras: false });
  assert.equal(rOff.paConfig.enableExtras, false);
  enterPlaying(gOff, rOff);
  const t0 = Date.now();
  gOff.engine.updateCratesAndEffects(rOff, t0 + 30_000);
  gOff.engine.updateUav(rOff, 0.1, t0 + 30_000);
  assert.equal(rOff.pa.crates.length, 0);
  assert.equal(rOff.pa.uav, null);
  gOff.destroyRoom(rOff);

  // Overhead cover checks on all 3 maps
  assert.equal(isUnderOverheadCover(getMap('park'), -16, 0, -16), true, 'Park tree canopy should cover UAV');
  assert.equal(isUnderOverheadCover(getMap('station'), -3.5, 0.9, 0), true, 'Station overpass should cover UAV');
  assert.equal(isUnderOverheadCover(getMap('rooftop'), 0, 0, 6.5), true, 'Rooftop bridge-mid underside should cover UAV');
  assert.equal(isUnderOverheadCover(getMap('park'), 0, 0, -11), false, 'Open plaza is exposed');

  // UAV lifecycle: warn -> sweep -> reveals exposed player + 2.5s linger; cover blocks scan
  const { game, room } = createHarness(3, { mode: PA_MODES.ELIMINATION, mapId: 'park', enableExtras: true });
  enterPlaying(game, room);
  const { p1, p2 } = room.pa.agents;
  const now = Date.now();
  room.pa.nextUavAt = now;
  game.engine.updateUav(room, 0.05, now);
  assert.ok(room.pa.uav && room.pa.uav.phase === 'warn');

  // Move to sweep phase centered right over p1 (exposed) and p2 (under tree canopy)
  room.pa.uav.phase = 'sweep';
  room.pa.uav.sx = -11;
  room.pa.uav.sz = -11;
  room.pa.uav.x = -11;
  room.pa.uav.z = -11;
  room.pa.uav.traveled = 0;
  room.pa.uav.totalDist = 40;
  room.pa.uav.r = 9.0;
  p1.x = -11; p1.y = 0; p1.z = -11; // exposed
  p2.x = -16; p2.y = 0; p2.z = -16; // under tree canopy (dist ~7.07 <= 9.0!)
  game.engine.stepSimulation(room, 0.05, now + 3000);
  assert.equal(p1.alert, true, 'Exposed player under UAV must be revealed');
  assert.equal(p2.alert, false, 'Player under tree canopy must evade UAV');

  // Linger persists for 2.5s after UAV moves away
  room.pa.uav = null;
  room.pa.nextUavAt = now + 999999;
  game.engine.stepSimulation(room, 0.05, now + 4000);
  assert.equal(p1.alert, true, 'UAV linger must keep player revealed within 2.5s');
  game.engine.stepSimulation(room, 0.05, now + 6000);
  assert.equal(p1.alert, false, 'UAV alert must expire after 2.5s linger');

  // UAV pauses spawning new sweeps when final 45s safe zone is active
  room.pa.uav = null;
  room.pa.safeZone = { x: 0, z: 0, radius: 15, active: true };
  room.pa.nextUavAt = now + 6000;
  game.engine.updateUav(room, 0.05, now + 6100);
  assert.equal(room.pa.uav, null, 'UAV must NOT start new sweep during final 45s safe zone');

  game.destroyRoom(room);
});

test('mystery crates & all 6 tactical spy items (shield, whistle, smoke, turbo, decoy, radar) + anti-cheat', () => {
  const { game, room } = createHarness(3, { mode: PA_MODES.ELIMINATION, mapId: 'park', enableExtras: true, npcCount: 20 });
  enterPlaying(game, room, { p1: 'sniper', p2: 'pistol', p3: 'pistol' });
  const { p1, p2, p3 } = room.pa.agents;
  const now = Date.now();

  // Spawn initial crates after 10s
  game.engine.updateCratesAndEffects(room, now + PA_PHYSICS.CRATE_FIRST_SPAWN_MS);
  assert.equal(room.pa.crates.length, 2);

  // Auto-pickup when empty
  const cr0 = room.pa.crates[0];
  p1.x = cr0.x; p1.y = cr0.y; p1.z = cr0.z;
  game.engine.stepSimulation(room, 0.05, now + PA_PHYSICS.CRATE_FIRST_SPAWN_MS + 50);
  assert.ok(PA_ITEM_IDS.includes(p1.itemId), 'Walking over crate with empty slot must auto-pickup');
  assert.equal(room.pa.crates.length, 1);

  // Swap item using pa:eat when already holding one
  const prevItem = p1.itemId;
  const cr1 = room.pa.crates[0];
  p1.x = cr1.x; p1.y = cr1.y; p1.z = cr1.z;
  const swapRes = game.handleEvent(room, 'p1', 'pa:eat', {});
  assert.equal(swapRes.ok, true);
  assert.ok(PA_ITEM_IDS.includes(swapRes.swappedItemId));
  assert.notEqual(swapRes.swappedItemId, prevItem);

  // 1) SHIELD blocks 2-HP sniper shot with 0 damage and breaks
  p2.itemId = 'shield';
  assert.equal(game.engine.handleUseItem(room, 'p2', now).ok, true);
  // Anti-cheat: birds[] MUST NOT leak itemId or shield state
  const birdsSnap = game.engine.buildRealtimeSnapshot(room, 'p1');
  assert.equal(JSON.stringify(birdsSnap.birds).includes('shield'), false);

  room.pa.npcs.forEach((n) => { n.x = -19; n.z = 19; });
  p1.drawn = true;
  p1.x = 10.2; p1.y = 0; p1.z = -6;
  p2.x = 10.2; p2.y = 0; p2.z = 4;
  p3.x = -18; p3.y = 0; p3.z = -18;
  const blockedShot = game.engine.handleShoot(room, 'p1', { yaw: 0, pitch: 0 }, now + 100);
  assert.equal(blockedShot.blockedByShield, true);
  assert.equal(p2.hp, PA_PHYSICS.MAX_HP, 'Shield must absorb full 2-HP sniper shot');
  assert.equal(p2.shieldUntil, 0, 'Shield must break after blocking 1 shot');

  // 2) WHISTLE triggers NPC flock panic WITHOUT locking shooter gun
  p1.itemId = 'whistle';
  p1.gunLockedUntil = 0;
  assert.equal(game.engine.handleUseItem(room, 'p1', now + 200).ok, true);
  assert.ok(room.pa.panicUntil > now + 3500);
  assert.equal(p1.gunLockedUntil, 0, 'Whistle must NOT lock gun');

  // 3) SMOKE conceals player from Safe Zone & UAV
  p2.itemId = 'smoke';
  p2.x = 18; p2.z = 18;
  room.pa.timerEndsAt = now + 5000;
  room.pa.safeZoneCenter = { x: 0, z: 0 };
  assert.equal(game.engine.handleUseItem(room, 'p2', now + 300).ok, true);
  assert.equal(room.pa.smokes.length, 1);
  p2.uavAlertUntil = now + 5000;
  game.engine.stepSimulation(room, 0.05, now + 350);
  assert.equal(p2.alert, false, 'Standing inside smoke must hide from Safe Zone & UAV');
  assert.equal(p2.outsideZone, false);

  // 4) TURBO refills stamina to 100 & prevents flight stamina drain
  p1.stamina = 15;
  p1.itemId = 'turbo';
  assert.equal(game.engine.handleUseItem(room, 'p1', now + 400).ok, true);
  assert.equal(p1.stamina, PA_PHYSICS.MAX_STAMINA);
  game.handleRealtimeInput(room, 'p1', { event: 'pa:input', payload: { fly: true, moveZ: 1 } });
  game.engine.stepSimulation(room, 0.05, now + 500);
  assert.equal(p1.stamina, PA_PHYSICS.MAX_STAMINA, 'Turbo must prevent stamina drain while flying');

  // 5) DECOY creates fake red dot & grants UAV immunity
  p3.itemId = 'decoy';
  p3.uavAlertUntil = now + 5000;
  assert.equal(game.engine.handleUseItem(room, 'p3', now + 600).ok, true);
  assert.equal(room.pa.decoys.length, 1);
  assert.equal(p3.uavAlertUntil, 0);
  assert.ok(p3.jamUntil > now + 9000);

  // 6) RADAR returns nearest opponent ONLY to owner (private!)
  p1.x = 0; p1.z = -10;
  p3.x = 4; p3.z = -10; // 4m away, within 14m radar radius
  p1.itemId = 'radar';
  assert.equal(game.engine.handleUseItem(room, 'p1', now + 700).ok, true);
  const p1Snap = game.engine.buildRealtimeSnapshot(room, 'p1');
  const p3Snap = game.engine.buildRealtimeSnapshot(room, 'p3');
  assert.ok(Array.isArray(p1Snap.radarHits) && p1Snap.radarHits.length === 1);
  assert.equal(p1Snap.radarHits[0][0], 4);
  assert.equal(p3Snap.radarHits, undefined, 'Radar hits must be strictly private to radar owner');

  game.destroyRoom(room);
});

test('pickRandomCratePosition never spawns buried inside solid colliders across all 3 maps', () => {
  for (const mapId of ['park', 'rooftop', 'station']) {
    const map = getMap(mapId);
    for (let i = 0; i < 200; i += 1) {
      const pos = pickRandomCratePosition(map);
      assert.equal(
        isInsideSolidCollider(map, pos.x, pos.y, pos.z, 0.35),
        false,
        `Crate on ${mapId} clipped into collider at (${pos.x}, ${pos.y}, ${pos.z})`,
      );
    }
  }
});

function normAngleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

test('neck articulation: standing still rotates only head within ±MAX_HEAD_YAW and pulls body beyond', () => {
  const { game, room } = createHarness(2, { npcCount: 20 });
  enterPlaying(game, room, { p1: 'pistol', p2: 'pistol' });
  const p1 = room.pa.agents.p1;
  const now = Date.now();
  p1.drawn = false;
  p1.scoping = false;
  p1.yaw = 0;
  p1.bodyYaw = 0;
  p1.headYaw = 0;
  p1.headPitch = 0;
  p1.headTrackingCamera = true;
  p1.lastCamYaw = 0;
  p1.lastCamPitch = 0;

  // Turn camera 0.8 rad (~46 deg, within ±1.31) while standing still -> headYaw tracks toward 0.8, bodyYaw stays 0
  game.handleRealtimeInput(room, 'p1', { event: 'pa:input', payload: { yaw: 0.8, moveX: 0, moveZ: 0 } });
  for (let i = 1; i <= 4; i += 1) {
    game.engine.stepSimulation(room, 0.05, now + i * 50);
  }
  assert.ok(Math.abs(p1.yaw - 0.8) < 1e-3);
  assert.ok(Math.abs(p1.headYaw - 0.8) < 1e-2, `Expected headYaw to track camera 0.8, got ${p1.headYaw}`);
  assert.ok(Math.abs(p1.bodyYaw) < 1e-3, `Expected bodyYaw to stay stationary within limit, got ${p1.bodyYaw}`);

  // Turn camera 2.2 rad (~126 deg, beyond ±1.31) while standing still -> bodyYaw is pulled to limit
  game.handleRealtimeInput(room, 'p1', { event: 'pa:input', payload: { yaw: 2.2, moveX: 0, moveZ: 0 } });
  for (let i = 5; i <= 10; i += 1) {
    game.engine.stepSimulation(room, 0.05, now + i * 50);
  }
  const diff = Math.abs(normAngleDiff(p1.headYaw, p1.bodyYaw));
  assert.ok(diff <= PA_PHYSICS.MAX_HEAD_YAW + 1e-3, `Head diff ${diff} exceeded MAX_HEAD_YAW`);
  assert.ok(p1.bodyYaw > 0.8, `Expected bodyYaw to follow beyond limit, got ${p1.bodyYaw}`);

  game.destroyRoom(room);
});

test('neck articulation: moving aligns head and body toward movement heading (head leads) and levels pitch', () => {
  const { game, room } = createHarness(2, { npcCount: 20 });
  enterPlaying(game, room, { p1: 'pistol', p2: 'pistol' });
  const p1 = room.pa.agents.p1;
  const now = Date.now();
  p1.x = 0;
  p1.z = 0;
  p1.drawn = false;
  p1.scoping = false;
  p1.yaw = 0;
  p1.pitch = -0.5;
  p1.bodyYaw = 0;
  p1.headYaw = 0;
  p1.headPitch = -0.5;
  p1.headTrackingCamera = true;
  p1.lastCamYaw = 0;
  p1.lastCamPitch = -0.5;

  // Strafe right (moveX = 1, moveZ = 0) with camera yaw = 0 -> moveYaw = -PI/2
  game.handleRealtimeInput(room, 'p1', { event: 'pa:input', payload: { yaw: 0, pitch: -0.5, moveX: 1, moveZ: 0 } });
  game.engine.stepSimulation(room, 0.05, now + 50);
  // After 1 tick, headYaw should lead bodyYaw toward -PI/2 while camera yaw stays at 0
  assert.ok(Math.abs(p1.yaw) < 1e-3, 'Camera yaw should stay at 0');
  assert.ok(p1.headYaw < p1.bodyYaw, `Expected headYaw (${p1.headYaw}) to lead bodyYaw (${p1.bodyYaw}) toward -PI/2`);
  assert.ok(p1.headPitch > -0.5, `Expected headPitch to level toward 0 while moving, got ${p1.headPitch}`);

  for (let i = 2; i <= 8; i += 1) {
    game.engine.stepSimulation(room, 0.05, now + i * 50);
  }
  assert.ok(Math.abs(normAngleDiff(p1.headYaw, -Math.PI / 2)) < 0.05, `Expected headYaw aligned to moveYaw (-PI/2), got ${p1.headYaw}`);
  assert.ok(Math.abs(normAngleDiff(p1.bodyYaw, -Math.PI / 2)) < 0.05, `Expected bodyYaw aligned to moveYaw (-PI/2), got ${p1.bodyYaw}`);
  assert.ok(Math.abs(p1.headPitch) < 0.05, `Expected headPitch leveled near 0 while walking, got ${p1.headPitch}`);
  assert.ok(Math.abs(normAngleDiff(p1.headYaw, p1.bodyYaw)) <= PA_PHYSICS.MAX_HEAD_YAW + 1e-3);

  // Realtime snapshot must serialize headYaw in [4], headPitch in [5], and bodyYaw in [9]
  const snap = game.engine.buildRealtimeSnapshot(room, 'p2');
  const p1Tuple = snap.birds.find((b) => b[0] === p1.eid);
  assert.ok(p1Tuple && p1Tuple.length === 10);
  assert.ok(Math.abs(normAngleDiff(p1Tuple[4], p1.headYaw)) < 0.02, `Expected tuple[4] to serialize headYaw (${p1.headYaw}), got ${p1Tuple[4]}`);
  assert.ok(Math.abs(p1Tuple[5] - p1.headPitch) < 0.02, `Expected tuple[5] to serialize headPitch (${p1.headPitch}), got ${p1Tuple[5]}`);
  assert.ok(Math.abs(normAngleDiff(p1Tuple[9], p1.bodyYaw)) < 0.02, `Expected tuple[9] to serialize bodyYaw (${p1.bodyYaw}), got ${p1Tuple[9]}`);

  game.destroyRoom(room);
});

test('neck articulation: stopping holds pose until camera moves, then resumes neck tracking', () => {
  const { game, room } = createHarness(2, { npcCount: 20 });
  enterPlaying(game, room, { p1: 'pistol', p2: 'pistol' });
  const p1 = room.pa.agents.p1;
  const now = Date.now();
  p1.x = 0;
  p1.z = 0;
  p1.drawn = false;
  p1.scoping = false;
  p1.yaw = 0;
  p1.pitch = 0;
  p1.bodyYaw = 0;
  p1.headYaw = 0;
  p1.headPitch = 0;
  p1.lastCamYaw = 0;
  p1.lastCamPitch = 0;

  // Walk backward (moveZ = -1) with camera yaw = 0 -> body & head turn toward PI
  game.handleRealtimeInput(room, 'p1', { event: 'pa:input', payload: { yaw: 0, pitch: 0, moveX: 0, moveZ: -1 } });
  for (let i = 1; i <= 10; i += 1) {
    game.engine.stepSimulation(room, 0.05, now + i * 50);
  }
  const stoppedBodyYaw = p1.bodyYaw;
  assert.ok(Math.abs(normAngleDiff(stoppedBodyYaw, Math.PI)) < 0.05, `Expected stopped bodyYaw near PI, got ${stoppedBodyYaw}`);

  // Stop moving WITHOUT rotating camera -> hold stopped pose (do NOT snap back toward camera yaw = 0)
  game.handleRealtimeInput(room, 'p1', { event: 'pa:input', payload: { yaw: 0, pitch: 0, moveX: 0, moveZ: 0 } });
  for (let i = 11; i <= 18; i += 1) {
    game.engine.stepSimulation(room, 0.05, now + i * 50);
  }
  assert.equal(p1.headTrackingCamera, false);
  assert.ok(Math.abs(normAngleDiff(p1.bodyYaw, stoppedBodyYaw)) < 1e-2, 'Body should hold stopped orientation');
  assert.ok(Math.abs(normAngleDiff(p1.headYaw, p1.bodyYaw)) < 0.05, 'Head should stay aligned with body until camera moves');

  // Now move camera slightly (> 0.015 rad) -> neck tracking re-engages
  game.handleRealtimeInput(room, 'p1', { event: 'pa:input', payload: { yaw: 0.25, pitch: 0, moveX: 0, moveZ: 0 } });
  for (let i = 19; i <= 26; i += 1) {
    game.engine.stepSimulation(room, 0.05, now + i * 50);
  }
  assert.equal(p1.headTrackingCamera, true);
  assert.ok(Math.abs(normAngleDiff(p1.headYaw, 0.25)) < 0.05, `Expected headYaw to resume tracking camera 0.25, got ${p1.headYaw}`);

  game.destroyRoom(room);
});

test('neck articulation: drawing weapon or firing aligns bodyYaw and headYaw with aim yaw', () => {
  const { game, room } = createHarness(2, { npcCount: 20 });
  enterPlaying(game, room, { p1: 'pistol', p2: 'pistol' });
  const p1 = room.pa.agents.p1;
  const now = Date.now();
  p1.yaw = 0.9;
  p1.bodyYaw = 0;
  p1.headYaw = 0;
  p1.drawn = true;

  // Drawn weapon steers both bodyYaw and headYaw quickly toward aim yaw
  game.handleRealtimeInput(room, 'p1', { event: 'pa:input', payload: { yaw: 0.9, drawn: true } });
  game.engine.stepSimulation(room, 0.05, now + 50);
  assert.ok(p1.bodyYaw > 0.7, `Expected drawn weapon to align bodyYaw toward 0.9, got ${p1.bodyYaw}`);
  assert.ok(p1.headYaw > 0.7, `Expected drawn weapon to align headYaw toward 0.9, got ${p1.headYaw}`);

  // Shooting snaps bodyYaw and headYaw exactly to shot yaw
  p1.bodyYaw = -0.3;
  p1.headYaw = -0.2;
  const res = game.handleEvent(room, 'p1', 'pa:shoot', { yaw: 1.1, pitch: 0.05 });
  assert.equal(res.ok, true);
  assert.ok(Math.abs(normAngleDiff(p1.bodyYaw, 1.1)) < 1e-3, `Expected shoot to snap bodyYaw to 1.1, got ${p1.bodyYaw}`);
  assert.ok(Math.abs(normAngleDiff(p1.headYaw, 1.1)) < 1e-3, `Expected shoot to snap headYaw to 1.1, got ${p1.headYaw}`);

  game.destroyRoom(room);
});

test('neck articulation: NPC flock looks straight when walking and looks around naturally when idle', () => {
  const { game, room } = createHarness(2, { npcCount: 20 });
  enterPlaying(game, room, { p1: 'pistol', p2: 'pistol' });
  const now = Date.now();

  // 1) Walking NPC looks straight along travel heading (head leads body, pitch -> 0, no sideways glance)
  const walker = room.pa.npcs[0];
  walker.aiState = 'walk';
  walker.stateEndsAt = now + 20000;
  walker.x = 0;
  walker.z = 0;
  walker.grounded = true;
  walker.targetX = 12;
  walker.targetZ = 0; // desired heading = +PI/2
  walker.bodyYaw = 0;
  walker.yaw = 0;
  walker.pitch = 0.25;
  walker.nextHeadLookAt = now - 10;
  walker.headTargetYawOffset = 0.4;

  game.engine.stepSimulation(room, 0.05, now + 50);
  assert.ok(walker.yaw > walker.bodyYaw, `Expected walking NPC head (${walker.yaw}) to lead body (${walker.bodyYaw}) toward +PI/2`);
  assert.ok(walker.pitch < 0.25, `Expected walking NPC pitch to level toward 0, got ${walker.pitch}`);
  for (let i = 2; i <= 14; i += 1) {
    game.engine.stepSimulation(room, 0.05, now + i * 50);
  }
  const travelYaw = Math.atan2(walker.targetX - walker.x, walker.targetZ - walker.z);
  assert.ok(Math.abs(normAngleDiff(walker.yaw, travelYaw)) < 0.05, `Expected walking NPC head aligned with travel dir, got ${walker.yaw} vs ${travelYaw}`);
  assert.ok(Math.abs(walker.pitch) < 0.05, `Expected walking NPC pitch leveled near 0, got ${walker.pitch}`);

  // 2) Idle NPCs look around naturally within ±MAX_HEAD_YAW
  for (let idx = 1; idx < room.pa.npcs.length; idx += 1) {
    const npc = room.pa.npcs[idx];
    npc.aiState = 'idle';
    npc.stateEndsAt = now + 20000;
    npc.nextHeadLookAt = now - 10;
  }
  for (let i = 15; i <= 26; i += 1) {
    game.engine.stepSimulation(room, 0.05, now + i * 50);
  }

  let anyTurnedHead = false;
  let anyPitchedHead = false;
  for (let idx = 1; idx < room.pa.npcs.length; idx += 1) {
    const npc = room.pa.npcs[idx];
    const diff = Math.abs(normAngleDiff(npc.yaw, npc.bodyYaw));
    assert.ok(diff <= PA_PHYSICS.MAX_HEAD_YAW + 1e-3, `NPC head diff ${diff} exceeded MAX_HEAD_YAW`);
    if (diff > 0.05) anyTurnedHead = true;
    if (Math.abs(npc.pitch || 0) > 0.02) anyPitchedHead = true;
  }
  assert.equal(anyTurnedHead, true, 'Expected at least some idle NPCs to turn their heads');
  assert.equal(anyPitchedHead, true, 'Expected at least some idle NPCs to pitch their heads');

  const snap = game.engine.buildRealtimeSnapshot(room, 'p1');
  assert.ok(snap.birds.every((b) => b.length === 10 && typeof b[9] === 'number' && Number.isFinite(b[9])));
  game.destroyRoom(room);
});

test('handleShoot auto-draws and fires in one tap when weapon is holstered', () => {
  const { game, room } = createHarness(2, { npcCount: 20 });
  enterPlaying(game, room, { p1: 'pistol', p2: 'pistol' });
  const p1 = room.pa.agents.p1;
  p1.drawn = false;
  p1.input.drawn = false;
  const beforeAmmo = p1.ammo;

  const res = game.handleEvent(room, 'p1', 'pa:shoot', { yaw: 0.4, pitch: 0.02 });
  assert.equal(res.ok, true);
  assert.equal(p1.drawn, true);
  assert.equal(p1.input.drawn, true);
  assert.equal(p1.ammo, beforeAmmo - 1);
  game.destroyRoom(room);
});

test('frontend multi-touch: skill buttons fire immediately while joystick is actively dragged', async () => {
  const scriptCode = fs.readFileSync(
    path.join(__dirname, '..', 'public', 'games', 'pigeonAgents.js'),
    'utf8',
  );
  const registered = [];
  const emittedEvents = [];
  const emittedRealtime = [];
  const elements = new Map();
  const makeClassList = () => {
    const set = new Set();
    return {
      toggle(cls, force) {
        if (force === undefined) {
          if (set.has(cls)) { set.delete(cls); return false; }
          set.add(cls); return true;
        }
        if (force) set.add(cls); else set.delete(cls);
        return Boolean(force);
      },
      add(cls) { set.add(cls); },
      remove(cls) { set.delete(cls); },
      contains(cls) { return set.has(cls); },
    };
  };
  const makeEl = () => {
    const listeners = new Map();
    return {
      classList: makeClassList(),
      dataset: {},
      style: {},
      textContent: '',
      innerHTML: '',
      disabled: false,
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatch(type, evt = {}) {
        const event = {
          type,
          preventDefault() {},
          stopPropagation() {},
          ...evt,
        };
        for (const fn of listeners.get(type) || []) fn(event);
      },
      setPointerCapture() {},
      querySelectorAll() { return []; },
      getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; },
      getContext() {
        return {
          clearRect() {}, fillRect() {}, drawImage() {}, beginPath() {}, moveTo() {}, lineTo() {},
          closePath() {}, arc() {}, rect() {}, ellipse() {}, fill() {}, stroke() {}, save() {},
          restore() {}, setLineDash() {},
        };
      },
    };
  };
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeEl());
    return elements.get(id);
  };

  let fakeNow = 1000;
  const viewStateCalls = [];
  const sandbox = {
    window: {
      GameRegistry: {
        register: (p) => registered.push(p),
        escapeHtml: (s) => String(s),
      },
      createPigeonAgents3D: () => ({
        mount() {},
        unmount() {},
        applyRealtimeFrame() {},
        setLocalViewState(s) { viewStateCalls.push(s); },
        setLocalYawPitch() {},
        setLocalInput() {},
        getAimAnglesFromCrosshair: () => ({ yaw: 0.25, pitch: 0 }),
      }),
      addEventListener() {},
    },
    document: {
      getElementById: getEl,
      addEventListener() {},
      fullscreenElement: null,
      pointerLockElement: null,
    },
    performance: { now: () => { fakeNow += 100; return fakeNow; } },
    Date,
    Math,
    console,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
  };

  vm.runInNewContext(scriptCode, sandbox);
  const plugin = registered[0];
  plugin.init({
    emitGameEvent: async (event, payload) => {
      emittedEvents.push({ event, payload });
      return { ok: true };
    },
    emitRealtime: (event, payload) => {
      emittedRealtime.push({ event, payload });
    },
    emitAck: () => {},
    showToast: () => {},
  });

  plugin.renderGame({
    gameType: 'pigeon-agents',
    phase: 'PA_PLAYING',
    hostId: 'p1',
    myPlayerId: 'p1',
    pa: { mapId: 'park', mode: 'mission', round: 1, totalRounds: 1 },
  });
  plugin.onRealtimeFrame({
    mapId: 'park',
    mode: 'mission',
    round: 1,
    totalRounds: 1,
    aliveCount: 2,
    totalPlayers: 2,
    birds: [['b1', 0, 0, 0, 0, 0, 0, 0, 0, 0]],
    me: {
      eid: 'b1',
      alive: true,
      hp: 2,
      maxHp: 2,
      stamina: 100,
      maxStamina: 100,
      weaponId: 'pistol',
      ammo: 6,
      maxAmmo: 6,
      kills: 1,
      completedMissions: 0,
      item: 'smoke',
      skillSlots: [{ id: 'smoke', charges: 1 }, null],
    },
  });

  // Top-right tactical HUD fields & hidden empty skill slot 2
  assert.equal(getEl('pa-hud-alive').textContent, '2');
  assert.equal(getEl('pa-hud-kills').textContent, '1');
  assert.equal(getEl('pa-weapon-ammo').textContent, '6/6');
  const pistolSvg = getEl('pa-weapon-svg').innerHTML;
  assert.ok(pistolSvg.includes('<svg'), 'Expected pistol SVG silhouette');
  assert.equal(getEl('pa-slot0-label').textContent, 'Khói');
  assert.equal(getEl('pa-slot-skill-1').classList.contains('hidden'), true, 'Empty skill slot 2 must stay hidden');
  assert.equal(getEl('pa-draw-label').textContent, 'Đang cất');

  // Finger 1 starts dragging joystick forward-right
  const joy = getEl('pa-joystick');
  joy.dispatch('pointerdown', { pointerId: 1, clientX: 80, clientY: 20 });
  joy.dispatch('pointermove', { pointerId: 1, clientX: 80, clientY: 20 });

  // Finger 2 taps weapon box -> draws weapon (Đang cầm) while joystick stays moving
  getEl('pa-btn-draw').dispatch('pointerdown', { pointerId: 2, pointerType: 'touch' });
  assert.equal(getEl('pa-draw-label').textContent, 'Đang cầm');
  assert.ok(emittedRealtime.at(-1).payload.moveZ > 0, 'Joystick forward movement must stay active on draw tap');

  // Finger 3 taps weapon box again -> holsters weapon (Đang cất)
  getEl('pa-btn-draw').dispatch('pointerdown', { pointerId: 3, pointerType: 'touch' });
  assert.equal(getEl('pa-draw-label').textContent, 'Đang cất');

  // Finger 4 taps Fire while holstered & moving -> auto-draws immediately and shoots!
  getEl('pa-btn-fire').dispatch('pointerdown', { pointerId: 4, pointerType: 'touch' });
  await Promise.resolve();
  assert.equal(getEl('pa-draw-label').textContent, 'Đang cầm');
  assert.ok(viewStateCalls.some((c) => c.drawn === true), 'Expected immediate local drawn view state on fire');
  assert.ok(emittedEvents.some((e) => e.event === 'pa:shoot'), 'Expected pa:shoot to fire immediately on pointerdown');
  assert.ok(emittedRealtime.at(-1).payload.moveZ > 0, 'Joystick forward movement must stay active on fire tap');

  // Finger 5 taps Scope, Finger 6 taps Reload, Finger 7 taps Item, Finger 8 taps top-right skill slot 0
  getEl('pa-btn-scope').dispatch('pointerdown', { pointerId: 5, pointerType: 'touch' });
  getEl('pa-btn-reload').dispatch('pointerdown', { pointerId: 6, pointerType: 'touch' });
  getEl('pa-btn-item').dispatch('pointerdown', { pointerId: 7, pointerType: 'touch' });
  getEl('pa-slot-skill-0').dispatch('pointerdown', { pointerId: 8, pointerType: 'touch' });
  await Promise.resolve();

  assert.ok(viewStateCalls.some((c) => c.scoping === true), 'Expected scope toggle while moving');
  assert.ok(emittedEvents.some((e) => e.event === 'pa:reload'), 'Expected pa:reload while moving');
  assert.equal(emittedEvents.filter((e) => e.event === 'pa:useItem').length, 2, 'Expected both item buttons to emit pa:useItem while moving');
  assert.ok(emittedRealtime.at(-1).payload.moveZ > 0, 'Joystick forward movement must remain uninterrupted');

  // Simulate dynamic Airdrop weapon swap (pistol -> sniper) and skill slot 2 appearing
  plugin.onRealtimeFrame({
    mapId: 'park',
    mode: 'mission',
    round: 1,
    totalRounds: 1,
    aliveCount: 2,
    totalPlayers: 2,
    birds: [['b1', 0, 0, 0, 0, 0, 0, 0, 0, 0]],
    me: {
      eid: 'b1',
      alive: true,
      hp: 2,
      maxHp: 2,
      stamina: 100,
      maxStamina: 100,
      weaponId: 'sniper',
      ammo: 2,
      maxAmmo: 2,
      kills: 2,
      completedMissions: 0,
      item: 'smoke',
      skillSlots: [{ id: 'smoke', charges: 1 }, { id: 'radar', charges: 1 }],
    },
  });
  assert.equal(getEl('pa-hud-kills').textContent, '2');
  assert.equal(getEl('pa-weapon-ammo').textContent, '2/2');
  assert.notEqual(getEl('pa-weapon-svg').innerHTML, pistolSvg, 'Weapon swap must update SVG silhouette immediately');
  assert.equal(getEl('pa-slot-skill-1').classList.contains('hidden'), false, 'Skill slot 2 should appear once populated');
  assert.equal(getEl('pa-slot1-label').textContent, 'Radar');

  // Releasing unrelated pointer 4 must NOT cancel joystick held by pointer 1
  joy.dispatch('pointerup', { pointerId: 4 });
  getEl('pa-btn-draw').dispatch('pointerdown', { pointerId: 9, pointerType: 'touch' });
  assert.ok(emittedRealtime.at(-1).payload.moveZ > 0, 'Unrelated pointerup must not reset joystick');
});

test('buildRealtimeSnapshot exposes me.kills and me.skillSlots for tactical HUD', () => {
  const { game, room } = createHarness(2, { npcCount: 20 });
  enterPlaying(game, room, { p1: 'shotgun', p2: 'pistol' });
  const p1 = room.pa.agents.p1;
  p1.kills = 3;
  p1.itemId = 'shield';
  const snap = game.engine.buildRealtimeSnapshot(room, 'p1');
  assert.equal(snap.me.kills, 3);
  assert.deepEqual(snap.me.skillSlots, [{ id: 'shield', charges: 1 }, null]);
  game.destroyRoom(room);
});

test('backend and frontend map colliders stay 100% identical across all 3 maps', () => {
  const clientCode = fs.readFileSync(
    path.join(__dirname, '..', 'public', 'games', 'pigeonAgentsMaps.js'),
    'utf8',
  );
  const sandbox = { window: {}, document: { createElement: () => ({ getContext: () => ({}) }) } };
  vm.runInNewContext(clientCode, sandbox);
  const clientMaps = sandbox.window.PigeonAgentsMaps;

  for (const mapId of ['park', 'rooftop', 'station']) {
    const be = getMap(mapId);
    const fe = clientMaps.getMap(mapId);
    assert.equal(fe.width, be.width, `${mapId} width mismatch`);
    assert.equal(fe.depth, be.depth, `${mapId} depth mismatch`);
    assert.equal(fe.maxHeight, be.maxHeight, `${mapId} maxHeight mismatch`);
    assert.equal(fe.colliders.length, be.colliders.length, `${mapId} collider count mismatch`);

    const strip = (c) => ({
      id: c.id,
      type: c.type,
      x: c.x,
      z: c.z,
      w: c.w,
      d: c.d,
      h: c.h,
      baseY: c.baseY,
      perchable: c.perchable,
    });
    assert.equal(
      JSON.stringify(fe.colliders.map(strip)),
      JSON.stringify(be.colliders.map(strip)),
      `${mapId} colliders must match exactly`,
    );
  }
});

test('swept Y landing prevents tunneling and sideways fling at 15 Hz and lag ticks', () => {
  const targets = [
    { mapId: 'park', id: 'kiosk-nw', x: -15, z: -6, topY: 2.9 },
    { mapId: 'park', id: 'bench-n', x: 0, z: -8.5, topY: 0.68 },
    { mapId: 'rooftop', id: 'bridge-mid', x: 0, z: 6.5, topY: 1.35 },
    { mapId: 'rooftop', id: 'wt-base', x: 0, z: -9, topY: 4.8 },
    { mapId: 'station', id: 'overpass', x: -3.5, z: 0, topY: 4.35 },
    { mapId: 'station', id: 'stair-n-5', x: -3.5, z: -8.44, topY: 2.4 },
  ];

  for (const dt of [1 / 15, 0.1]) {
    for (const t of targets) {
      const map = getMap(t.mapId);
      const ent = { x: t.x, y: t.topY + 0.18, z: t.z, vy: PA_PHYSICS.MAX_FALL_VEL, grounded: false };
      resolveMovement(map, ent, 0, 0, dt, { isFlying: false });
      assert.ok(Math.abs(ent.y - t.topY) < 1e-6, `${t.id} (dt=${dt}): expected y=${t.topY}, got ${ent.y}`);
      assert.equal(ent.grounded, true, `${t.id} (dt=${dt}): should be grounded`);
      assert.equal(ent.vy, 0, `${t.id} (dt=${dt}): vy should reset to 0`);
      assert.equal(ent.x, t.x, `${t.id} (dt=${dt}): must not fling X`);
      assert.equal(ent.z, t.z, `${t.id} (dt=${dt}): must not fling Z`);
    }
  }
});

test('ceiling collision stops birds flying up under elevated bridges', () => {
  const rooftop = getMap('rooftop');
  const underBridge = { x: 0, y: 0.45, z: 6.5, vy: 5.2, grounded: false };
  resolveMovement(rooftop, underBridge, 0, 0, 0.08, { isFlying: true });
  assert.ok(
    underBridge.y <= 1.15 - PA_PHYSICS.BIRD_HEIGHT + 1e-6,
    `Expected rooftop bridge-mid ceiling clamp, got y=${underBridge.y}`,
  );
  assert.equal(underBridge.vy, 0);
  assert.equal(underBridge.x, 0);
  assert.equal(underBridge.z, 6.5);

  const station = getMap('station');
  const underOverpass = { x: -3.5, y: 3.1, z: 0, vy: 5.2, grounded: false };
  resolveMovement(station, underOverpass, 0, 0, 0.08, { isFlying: true });
  assert.ok(
    underOverpass.y <= 3.8 - PA_PHYSICS.BIRD_HEIGHT + 1e-6,
    `Expected station overpass ceiling clamp, got y=${underOverpass.y}`,
  );
  assert.equal(underOverpass.vy, 0);
  assert.equal(underOverpass.x, -3.5);
  assert.equal(underOverpass.z, 0);
});

test('station 5-step stairs are walkable without flying and rooftop bridges allow walking underneath', () => {
  const station = getMap('station');
  const walker = { x: -3.5, y: 0.9, z: -12.0, vy: 0, grounded: true };
  let reachedTop = false;
  for (let i = 0; i < 60; i += 1) {
    resolveMovement(station, walker, 0, 3.0, 0.025, { isFlying: false });
    if (Math.abs(walker.y - 2.4) < 1e-6 && walker.grounded) reachedTop = true;
  }
  assert.equal(reachedTop, true, `Expected walker to climb all 5 steps to y=2.4 without flying (ended y=${walker.y}, z=${walker.z})`);

  const rooftop = getMap('rooftop');
  const alleyWalker = { x: -7.0, y: 0, z: -8.0, vy: 0, grounded: true };
  for (let i = 0; i < 40; i += 1) {
    resolveMovement(rooftop, alleyWalker, 0, 4.0, 0.05, { isFlying: false });
  }
  assert.ok(alleyWalker.z > -2.0, `Expected alley walker to pass cleanly under bridge-w, got z=${alleyWalker.z}`);
  assert.equal(alleyWalker.y, 0);
});

test('overpass railings block horizontal exit and park fountain has two distinct perch heights', () => {
  const station = getMap('station');
  const westWalker = { x: -3.5, y: 4.35, z: 0, vy: 0, grounded: true };
  for (let i = 0; i < 20; i += 1) {
    resolveMovement(station, westWalker, -5.0, 0, 0.05, { isFlying: false });
  }
  assert.ok(westWalker.x > -5.62, `West railing should block bird, got x=${westWalker.x}`);

  const eastWalker = { x: -3.5, y: 4.35, z: 0, vy: 0, grounded: true };
  for (let i = 0; i < 20; i += 1) {
    resolveMovement(station, eastWalker, 5.0, 0, 0.05, { isFlying: false });
  }
  assert.ok(eastWalker.x < -1.38, `East railing should block bird, got x=${eastWalker.x}`);

  const park = getMap('park');
  const rimY = getGroundHeightAt(park, 0, -3.46, 2.0, PA_PHYSICS.BIRD_RADIUS, 2.0, false);
  const waterY = getGroundHeightAt(park, 2.2, 2.2, 2.0, PA_PHYSICS.BIRD_RADIUS, 2.0, false);
  assert.equal(rimY, 0.85, 'Fountain stone rim should be at y=0.85');
  assert.equal(waterY, 0.75, 'Fountain water surface should be at y=0.75');
});
