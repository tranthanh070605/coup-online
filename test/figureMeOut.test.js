'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { FigureMeOutGame } = require('../game/games/figureMeOut');
const { FMO_PHASES, FMO_MODES, FMO_PHYSICS, FMO_FLAGS, generateUniqueCode, sanitizeConfig } = require('../game/figureMeOut/rules');
const { canBotReadTarget } = require('../game/figureMeOut/ai');
const { getMap, listMaps, getGroundHeightAt, resolveMovement, raycastWorld, isSegmentBlockedBySmoke } = require('../public/games/figureMeOutMaps');
const { createRoomManager } = require('../game/roomManager');

function createHarness(playerCount = 2, config = {}, overrides = {}) {
  const game = new FigureMeOutGame(() => {}, {
    disableAutoLoop: true,
    countdownMs: 4000,
    roundEndMs: 5000,
    ...overrides,
  });
  const avatars = ['bear', 'duck', 'bunny', 'frog', 'capybara', 'cat', 'fox', 'panda', 'shiba', 'penguin', 'pig', 'sheep'];
  const players = Array.from({ length: playerCount }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Player${i + 1}`,
    avatarId: avatars[i % avatars.length],
    alive: true,
    connected: true,
  }));
  const room = {
    code: 'FMO01',
    hostId: 'p1',
    gameType: 'figure-me-out',
    phase: FMO_PHASES.LOBBY,
    godModeSpectate: true,
    players,
    logs: [],
  };
  game.initRoom(room);
  if (Object.keys(config).length > 0) {
    const res = game.updateConfig(room, 'p1', config);
    assert.equal(res.ok, true);
  }
  return { game, room };
}

function enterPlaying(game, room) {
  assert.equal(game.startGame(room, 'p1').ok, true);
  assert.equal(room.phase, FMO_PHASES.COUNTDOWN);
  const now = Date.now();
  room.phase = FMO_PHASES.PLAYING;
  room.fmo.roundStartedAt = now;
  room.fmo.timerEndsAt = now + room.fmoConfig.roundDurationSec * 1000;
  room.fmo.lastTickAt = now;
  room.fmo.nextCrateAt = now + FMO_PHYSICS.CRATE_FIRST_MS;
}

// ---- 1. Shared Maps & Physics ----
test('santorini CC0 GLB assets exist, are valid glTF binaries, and LICENSE.txt exists', () => {
  const dir = path.join(__dirname, '..', 'public', 'assets', 'models', 'santorini');
  const files = ['fountain.glb', 'market_stall.glb', 'gallery_bench.glb', 'planter.glb', 'plaza_lamp.glb', 'shop_a.glb', 'shop_b.glb'];
  assert.equal(fs.existsSync(path.join(dir, 'LICENSE.txt')), true);
  for (const f of files) {
    const p = path.join(dir, f);
    assert.equal(fs.existsSync(p), true, `missing ${f}`);
    const buf = fs.readFileSync(p);
    assert.ok(buf.length > 10000, `${f} too small: ${buf.length}`);
    assert.equal(buf.toString('utf8', 0, 4), 'glTF', `${f} invalid glTF magic header`);
  }
});

test('maps: all 4 maps valid (incl. Santorini), have >=12 unblocked spawns, crouch hides behind cover', () => {
  const maps = listMaps();
  assert.equal(maps.length, 4);
  for (const m of maps) {
    assert.ok(m.spawns.length >= 12, `${m.id} should have >=12 spawns`);
    assert.ok(m.crateSpots.length >= 8, `${m.id} should have >=8 crateSpots`);
    assert.ok(m.waypoints.length >= 16, `${m.id} should have >=16 waypoints`);
    for (let i = 0; i < m.spawns.length; i += 1) {
      const s = m.spawns[i];
      const r = resolveMovement(m, s.x, s.y || 0, s.z, 0.01, 0, 0.42, 1.85);
      assert.equal(r.blocked, false, `${m.id} spawn #${i} (${s.x},${s.z}) should not overlap solid collider`);
    }
  }
  const santorini = getMap('santorini');
  assert.equal(santorini.id, 'santorini');
  assert.equal(getGroundHeightAt(santorini, 13.5, 0, 2.0), 2.0);
  const sRampY = getGroundHeightAt(santorini, 13.5, -7.5, 1.0);
  assert.ok(sRampY > 0.8 && sRampY < 1.2, `santorini ramp midpoint should be ~1.0m, got ${sRampY}`);

  const office = getMap('office');
  // Central desk at (0, 0) has h=1.25m
  // Standing forehead (1.66m) ray from (0, 1.66, -4) toward (0, 1.66, 4) should be CLEAR
  const standRay = raycastWorld(office, 0, FMO_PHYSICS.STAND_FOREHEAD_Y, -4, 0, 0, 1, 8);
  assert.equal(standRay.hit, false);
  // Crouching forehead (1.02m) ray should be BLOCKED by central desk!
  const crouchRay = raycastWorld(office, 0, FMO_PHYSICS.CROUCH_FOREHEAD_Y, -4, 0, 0, 1, 8);
  assert.equal(crouchRay.hit, true);

  // Wall clamping keeps player inside bounds
  const bound = resolveMovement(office, 21.4, 0, 0, 10, 0, 0.42, 1.85);
  assert.ok(bound.x <= office.width / 2 - 0.42 + 1e-6);

  // Warehouse ramp interpolates height smoothly onto central platform
  const wh = getMap('warehouse');
  assert.equal(getGroundHeightAt(wh, 0, 0, 2.0), 2.0);
  const rampMidY = getGroundHeightAt(wh, 0, -6.1, 1.0);
  assert.ok(rampMidY > 0.8 && rampMidY < 1.2, `ramp midpoint should be ~1.0m, got ${rampMidY}`);

  // Smoke sphere blocks LOS segment passing through cloud
  const smokes = [{ x: 0, y: 0, z: 0, r: 4.6 }];
  assert.equal(isSegmentBlockedBySmoke(-8, 1.6, 0, 8, 1.6, 0, smokes), true);
  assert.equal(isSegmentBlockedBySmoke(-8, 1.6, 12, 8, 1.6, 12, smokes), false);

  // Santorini GLB prop colliders: benches & lamps block horizontal walk; benches & planters are jump-on-able
  const benchWalk = resolveMovement(santorini, -9.2, 0, -15.6, 0, 0.8, 0.42, 1.85);
  assert.equal(benchWalk.blocked, true, 'santorini bench should block ground walking');
  assert.equal(getGroundHeightAt(santorini, -9.2, -14.8, 0.7), 0.62, 'player should stand on top of bench at h=0.62m');
  assert.equal(getGroundHeightAt(santorini, -9.2, -14.8, 0.0), 0, 'player on ground should not snap onto bench top');

  const lampWalk = resolveMovement(santorini, -4.4, 0, -5.2, 0, 0.8, 0.42, 1.85);
  assert.equal(lampWalk.blocked, true, 'santorini lamp post should block horizontal walking');

  const planterTop = getGroundHeightAt(santorini, -3.4, -14.2, 1.35);
  assert.equal(planterTop, 1.30, 'player should stand on top of glb_planter at h=1.30m');

  // Low cover across ALL 4 maps has walkTop=true
  assert.equal(getGroundHeightAt(office, 0, 0, 1.3), 1.25, 'office desk should be walkable top');
  assert.equal(getGroundHeightAt(wh, -7.2, -3.8, 1.3), 1.25, 'warehouse crate should be walkable top');
  assert.equal(getGroundHeightAt(getMap('plaza'), -11.5, -4.2, 1.25), 1.22, 'plaza planter should be walkable top');
  assert.equal(getGroundHeightAt(santorini, 10.1, -2.6, 3.2), 3.15, 'santorini terrace parapet should be walkable top');
});

test('grenade throw honors aim { yaw, pitch } payload and emits grenade_throw + grenade_bounce FX', () => {
  const { game, room } = createHarness(2, { mode: 'survival', mapId: 'santorini' });
  enterPlaying(game, room);

  const p1 = room.fmo.entities.p1;
  p1.x = 0; p1.y = 0; p1.z = -10; p1.yaw = 0; p1.input.yaw = 0;
  p1.smokeCount = 1;
  p1.flashCount = 1;

  // Throw smoke aimed east (yaw = PI/2, pitch = -0.3) overriding facing yaw=0
  const r1 = game.handleEvent(room, 'p1', 'fmo:throwSmoke', { yaw: Math.PI / 2, pitch: -0.3 });
  assert.equal(r1.ok, true);
  assert.equal(room.fmo.grenades.length, 1);
  const sg = room.fmo.grenades[0];
  assert.ok(sg.vx > 8, `expected smoke thrown +X (east), got vx=${sg.vx}`);
  assert.ok(Math.abs(sg.vz) < 1.0, `expected small vz, got vz=${sg.vz}`);
  assert.ok(room.fmo.pendingFx.some((fx) => fx.type === 'grenade_throw' && fx.kind === 'smoke' && fx.actorId === 'p1'));

  // Step grenade physics downward onto ground to trigger grenade_bounce FX
  sg.y = 0.35;
  sg.vy = -4.5;
  const now = Date.now();
  game.engine.stepSimulation(room, 0.1, now + 100);
  assert.ok(room.fmo.pendingFx.some((fx) => fx.type === 'grenade_bounce' && fx.kind === 'smoke'));

  // Throw flash aimed south (yaw = Math.PI, pitch = 0.25)
  const r2 = game.handleEvent(room, 'p1', 'fmo:throwFlash', { yaw: Math.PI, pitch: 0.25 });
  assert.equal(r2.ok, true);
  const fg = room.fmo.grenades.find((g) => g.kind === 'flash');
  assert.ok(fg && fg.vz < -8, `expected flash thrown -Z (south), got vz=${fg?.vz}`);
  assert.ok(room.fmo.pendingFx.some((fx) => fx.type === 'grenade_throw' && fx.kind === 'flash' && fx.actorId === 'p1'));
  game.destroyRoom(room);
});

// ---- 2. Rules & Config ----
test('rules: sanitizeConfig rejects invalid values and forces 1 round in deathmatch', () => {
  const cfg = sanitizeConfig({
    mode: 'deathmatch',
    mapId: 'invalid_map',
    digitCount: 99,
    rounds: 3,
    roundDurationSec: 240,
    botCount: 6,
    botDifficulty: 'hard',
  });
  assert.equal(cfg.mode, 'deathmatch');
  assert.equal(cfg.mapId, 'santorini');
  assert.equal(cfg.digitCount, 4);
  assert.equal(cfg.rounds, 1); // Forced 1 round in deathmatch
  assert.equal(cfg.roundDurationSec, 240);
  assert.equal(cfg.botCount, 6);
  assert.equal(cfg.botDifficulty, 'hard');

  const used = new Set();
  for (let i = 0; i < 30; i += 1) {
    const code = generateUniqueCode(4, used);
    assert.match(code, /^\d{4}$/);
    assert.equal(/^(\d)\1+$/.test(code), false);
    assert.equal(used.has(code), false);
    used.add(code);
  }
});

// ---- 3. Registry & Lobby Integration ----
test('roomManager registers figure-me-out and accepts flat lobby:updateConfig', () => {
  const manager = createRoomManager(() => {}, { figureMeOut: { disableAutoLoop: true } });
  assert.equal(manager.registry.has('figure-me-out'), true);
  const room = manager.createRoom('FMO99');
  assert.equal(manager.addPlayer(room, 'Alice', 's1').ok, true);
  assert.equal(manager.selectGame(room, room.hostId, 'figure-me-out').ok, true);
  assert.equal(manager.updateConfig(room, room.hostId, { mode: 'team', digitCount: 5, mapId: 'plaza' }).ok, true);
  const lobby = manager.sanitizeStateForPlayer(room, room.hostId);
  assert.equal(lobby.gameType, 'figure-me-out');
  assert.equal(lobby.lobbyConfigs['figure-me-out'].mode, 'team');
  assert.equal(lobby.lobbyConfigs['figure-me-out'].digitCount, 5);
  assert.equal(lobby.lobbyConfigs['figure-me-out'].mapId, 'plaza');
  manager.destroyRoom(room);
});

// ---- 4. Solo Auto-Bots & Happy Path (Survival 1-round & 3-round) ----
test('solo 1 player with botCount=0 auto-spawns 3 bots and plays to GAME_OVER & restartToLobby', () => {
  const { game, room } = createHarness(1, { mode: 'survival', botCount: 0, rounds: 1 });
  enterPlaying(game, room);
  assert.equal(Object.keys(room.fmo.entities).length, 4); // 1 human + 3 auto bots

  // Eliminate all 3 bots
  const botIds = Object.values(room.fmo.entities).filter((e) => e.isBot).map((e) => e.id);
  for (const bid of botIds) {
    const code = room.fmo.entities[bid].code;
    const res = game.handleEvent(room, 'p1', 'fmo:submitCode', { code });
    assert.equal(res.ok, true);
    assert.equal(res.hit, true);
  }
  assert.equal(room.phase, FMO_PHASES.GAME_OVER);
  assert.equal(room.fmo.finalSummary.winnerName, 'Player1');

  assert.equal(game.restartToLobby(room, 'p1').ok, true);
  assert.equal(room.phase, FMO_PHASES.LOBBY);
  assert.equal(room.fmo, null);
  game.destroyRoom(room);
});

test('survival 3-round transitions through FMO_ROUND_END to GAME_OVER', () => {
  const { game, room } = createHarness(2, { mode: 'survival', rounds: 3 });
  enterPlaying(game, room);
  const p2Code = room.fmo.entities.p2.code;
  const hit = game.handleEvent(room, 'p1', 'fmo:submitCode', { code: p2Code });
  assert.equal(hit.hit, true);
  assert.equal(room.phase, FMO_PHASES.ROUND_END);
  assert.equal(room.fmo.roundSummary.round, 1);
  assert.equal(room.fmo.roundSummary.revealedCodes.length, 2);
  game.destroyRoom(room);
});

// ---- 5. Team Mode & Friendly-Fire Protection ----
test('team mode hides teammate code and prevents typing teammate code', () => {
  const { game, room } = createHarness(4, { mode: 'team', botCount: 0 });
  enterPlaying(game, room);

  const entities = Object.values(room.fmo.entities);
  const p1 = room.fmo.entities.p1;
  const teammate = entities.find((e) => e.id !== 'p1' && e.team === p1.team);
  const enemies = entities.filter((e) => e.team !== p1.team);
  assert.ok(teammate);
  assert.equal(enemies.length, 2);

  // Realtime snapshot hides BOTH own code and teammate code, shows enemy codes
  const snap = game.engine.buildRealtimeSnapshot(room, 'p1');
  const p1Row = snap.players.find((r) => r[0] === 'p1');
  const mateRow = snap.players.find((r) => r[0] === teammate.id);
  const enemyRow = snap.players.find((r) => r[0] === enemies[0].id);
  assert.equal(p1Row[10], '');
  assert.equal(mateRow[10], '');
  assert.equal(enemyRow[10], enemies[0].code);

  // Submitting teammate's code is treated as WRONG guess (locks p1)
  const wrong = game.handleEvent(room, 'p1', 'fmo:submitCode', { code: teammate.code });
  assert.equal(wrong.ok, true);
  assert.equal(wrong.hit, false);
  assert.equal(teammate.alive, true);
  assert.ok(room.fmo.entities.p1.typeLockUntil > Date.now());
  game.destroyRoom(room);
});

// ---- 6. Deathmatch Respawn with Fresh Code ----
test('deathmatch respawns eliminated player after 3.5s with a NEW forehead code and ends at target kills', () => {
  const { game, room } = createHarness(2, { mode: 'deathmatch' });
  enterPlaying(game, room);

  const p2 = room.fmo.entities.p2;
  const oldCode = p2.code;
  const res = game.handleEvent(room, 'p1', 'fmo:submitCode', { code: oldCode });
  assert.equal(res.hit, true);
  assert.equal(p2.alive, false);
  assert.equal(room.phase, FMO_PHASES.PLAYING);

  // Advance simulation past respawn time
  const afterRespawn = p2.respawnAt + 100;
  game.engine.stepSimulation(room, 0.05, afterRespawn);
  assert.equal(p2.alive, true);
  assert.notEqual(p2.code, oldCode);

  // Reach target kills -> GAME_OVER
  room.fmo.scores.p1.kills = FMO_PHYSICS.DEATHMATCH_TARGET - 1;
  game.handleEvent(room, 'p1', 'fmo:submitCode', { code: p2.code });
  assert.equal(room.phase, FMO_PHASES.GAME_OVER);
  game.destroyRoom(room);
});

// ---- 7. Edge Cases: Wrong Guess Lock, Camera CD, Gadgets, Zone, Bots ----
test('wrong guess locks typing 2.5s and exposes player 2.0s; camera enforces 12s cooldown', () => {
  const { game, room } = createHarness(2, { mode: 'survival' });
  enterPlaying(game, room);

  const p1 = room.fmo.entities.p1;
  const p2 = room.fmo.entities.p2;
  const wrongCode = p2.code === '0123' ? '9876' : '0123';
  const r1 = game.handleEvent(room, 'p1', 'fmo:submitCode', { code: wrongCode });
  assert.equal(r1.ok, true);
  assert.equal(r1.hit, false);
  assert.ok(p1.typeLockUntil > Date.now() + 2000);
  assert.ok(p1.exposedUntil > Date.now() + 1500);

  // Submitting again while locked is rejected
  const r2 = game.handleEvent(room, 'p1', 'fmo:submitCode', { code: p2.code });
  assert.equal(r2.ok, false);
  assert.equal(p2.alive, true);

  // Camera snap cooldown
  const c1 = game.handleEvent(room, 'p1', 'fmo:cameraSnap', {});
  assert.equal(c1.ok, true);
  assert.equal(c1.snapped, true);
  const c2 = game.handleEvent(room, 'p1', 'fmo:cameraSnap', {});
  assert.equal(c2.ok, false);
  game.destroyRoom(room);
});

test('visor hides displayCode in realtime snapshot and reroll assigns a new unique code', () => {
  const { game, room } = createHarness(2, { mode: 'survival' });
  enterPlaying(game, room);

  const p2 = room.fmo.entities.p2;
  p2.utility = 'visor';
  assert.equal(game.handleEvent(room, 'p2', 'fmo:useUtility', {}).ok, true);
  const snap = game.engine.buildRealtimeSnapshot(room, 'p1');
  const p2Row = snap.players.find((r) => r[0] === 'p2');
  assert.equal(p2Row[10], ''); // Hidden by visor!
  assert.ok(Boolean(p2Row[7] & FMO_FLAGS.VISOR));

  const oldCode = p2.code;
  p2.utility = 'reroll';
  assert.equal(game.handleEvent(room, 'p2', 'fmo:useUtility', {}).ok, true);
  assert.notEqual(p2.code, oldCode);
  game.destroyRoom(room);
});

test('flashbang blinds players looking at it and respects walls', () => {
  const { game, room } = createHarness(2, { mode: 'survival', mapId: 'office' });
  enterPlaying(game, room);

  const p1 = room.fmo.entities.p1;
  const p2 = room.fmo.entities.p2;
  // Place p1 at (-2, 0, -16) facing +Z toward (0, 1.4, -12), p2 at (2, 0, -16) facing -Z away
  p1.x = -2; p1.z = -16; p1.yaw = 0; p1.input.yaw = 0;
  p2.x = 2; p2.z = -16; p2.yaw = Math.PI; p2.input.yaw = Math.PI;

  assert.equal(game.handleEvent(room, 'p1', 'fmo:throwFlash', {}).ok, true);
  // Put flash directly at (0, 1.4, -12) and detonate
  const g = room.fmo.grenades[0];
  g.x = 0; g.y = 1.4; g.z = -12; g.vx = 0; g.vy = 0; g.vz = 0;
  const detTime = g.detonateAt + 10;
  game.engine.stepSimulation(room, 0.05, detTime);

  assert.ok(p1.blindUntil - detTime > 1200, 'looking at flash should trigger strong blind');
  assert.equal(p1.blindStrength, 1.0);
  assert.ok(p2.blindUntil - detTime <= FMO_PHYSICS.FLASH_GLANCE_MS + 50, 'looking away should get mild glance flash');
  assert.ok(p2.blindStrength < 0.5);
  game.destroyRoom(room);
});

test('shrinking safe zone activates at 45s left and eliminates players outside', () => {
  const { game, room } = createHarness(2, { mode: 'survival' });
  enterPlaying(game, room);

  const now = Date.now();
  room.fmo.timerEndsAt = now + 40000; // <= 45s
  const p1 = room.fmo.entities.p1;
  const p2 = room.fmo.entities.p2;
  p1.x = 0; p1.z = 0;
  p2.x = 21; p2.z = 21;

  game.engine.stepSimulation(room, 0.05, now);
  assert.equal(room.fmo.zone.active, true);
  room.fmo.zone.x = 0;
  room.fmo.zone.z = 0;
  room.fmo.zone.radius = 5;

  // Tick enough time for p2 to die from zone damage
  p2.zoneHp = 1;
  game.engine.stepSimulation(room, 0.2, now + 1000);
  assert.equal(p2.alive, false);
  assert.equal(room.phase, FMO_PHASES.GAME_OVER);
  game.destroyRoom(room);
});

test('bot AI fair reading respects forehead direction, smoke, and visor', () => {
  const map = getMap('office');
  const now = Date.now();
  const bot = { id: 'b1', x: 0, y: 0, z: -18, yaw: 0, crouch: false, prone: false, blindUntil: 0, team: 0 };
  const target = { id: 't1', alive: true, x: 0, y: 0, z: -13, yaw: Math.PI, crouch: false, prone: false, visorUntil: 0, team: 0 };

  // Clear LOS, target facing bot (yaw=PI looks toward -Z)
  assert.equal(canBotReadTarget(map, [], bot, target, now), true);
  // Target turns back (yaw=0 looks toward +Z away from bot) -> cannot read!
  target.yaw = 0;
  assert.equal(canBotReadTarget(map, [], bot, target, now), false);
  // Turn back toward bot, block with smoke -> cannot read!
  target.yaw = Math.PI;
  assert.equal(canBotReadTarget(map, [{ x: 0, y: 0, z: -15.5, r: 2.0 }], bot, target, now), false);
  // Clear smoke, turn on visor -> cannot read!
  target.visorUntil = now + 3000;
  assert.equal(canBotReadTarget(map, [], bot, target, now), false);

  // Prone behind central desk (h=1.25m) blocks LOS completely!
  target.visorUntil = 0;
  target.z = 3;
  bot.z = -3;
  target.prone = false;
  target.crouch = false;
  assert.equal(canBotReadTarget(map, [], bot, target, now), true);
  target.prone = true;
  assert.equal(canBotReadTarget(map, [], bot, target, now), false);
});

test('handleRealtimeInput unwraps client.js { event, payload } envelope for move, jump, crouch, and prone', () => {
  const { game, room } = createHarness(2, { mode: 'survival' });
  enterPlaying(game, room);

  const p1 = room.fmo.entities.p1;
  p1.x = 0; p1.y = 0; p1.z = -16; p1.yaw = 0; p1.grounded = true;
  const startZ = p1.z;

  // Send wrapped envelope exactly like public/client.js does via socket.emit('game:realtime', { event, payload })
  const rMove = game.handleRealtimeInput(room, 'p1', {
    event: 'fmo:input',
    payload: { moveX: 0, moveZ: 1, yaw: 0, pitch: 0, sprint: true, stance: 'stand', jump: true, zooming: false },
  });
  assert.equal(rMove.ok, true);

  const now = Date.now();
  game.engine.stepSimulation(room, 0.1, now);
  assert.ok(p1.z > startZ + 0.3, `expected player to move forward from ${startZ}, got ${p1.z}`);
  assert.ok(p1.y > 0.1, `expected player to jump off ground, got y=${p1.y}`);
  assert.equal(p1.stance, 'stand');

  // Switch to crouch via wrapped envelope
  game.handleRealtimeInput(room, 'p1', {
    event: 'fmo:input',
    payload: { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, sprint: false, stance: 'crouch', crouch: true, prone: false, jump: false },
  });
  game.engine.stepSimulation(room, 0.05, now + 100);
  assert.equal(p1.crouch, true);
  assert.equal(p1.prone, false);
  assert.equal(p1.stance, 'crouch');

  // Switch to prone via wrapped envelope
  game.handleRealtimeInput(room, 'p1', {
    event: 'fmo:input',
    payload: { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, sprint: false, stance: 'prone', crouch: false, prone: true, jump: false },
  });
  game.engine.stepSimulation(room, 0.05, now + 200);
  assert.equal(p1.prone, true);
  assert.equal(p1.crouch, false);
  assert.equal(p1.stance, 'prone');
  const snap = game.engine.buildRealtimeSnapshot(room, 'p2');
  const row = snap.players.find((r) => r[0] === 'p1');
  assert.ok(Boolean(row[7] & FMO_FLAGS.PRONE));

  game.destroyRoom(room);
});

test('ground pickups pre-spawn at round start (smoke/flash) and can be collected up to stack cap', () => {
  const { game, room } = createHarness(2, { mode: 'survival', mapId: 'santorini' });
  enterPlaying(game, room);
  assert.equal(room.fmo.crates.length, FMO_PHYSICS.START_GROUND_PICKUPS);

  const p1 = room.fmo.entities.p1;
  p1.smokeCount = 0;
  p1.flashCount = 0;
  const smokeCrate = { id: 901, loot: 'smoke', x: p1.x, y: p1.y, z: p1.z };
  const flashCrate = { id: 902, loot: 'flash', x: p1.x, y: p1.y, z: p1.z };
  room.fmo.crates.push(smokeCrate, flashCrate);

  game.engine.stepSimulation(room, 0.05, Date.now());
  assert.equal(p1.smokeCount, 1);
  assert.equal(p1.flashCount, 1);
  assert.equal(room.fmo.crates.some((c) => c.id === 901 || c.id === 902), false);
  game.destroyRoom(room);
});

test('anti-corner-camp penalty forces outward spin, locks yaw, exposes player, and pushes force_spin FX', () => {
  const { game, room } = createHarness(2, { mode: 'survival', mapId: 'santorini', antiCampSec: 10 });
  enterPlaying(game, room);

  const p1 = room.fmo.entities.p1;
  // Place p1 right in outer NE corner facing INTO the wall (yaw = +0.78 faces +X/+Z wall)
  p1.x = 22.0; p1.y = 0; p1.z = 22.0;
  p1.yaw = 0.78;
  p1.input.yaw = 0.78;
  p1.input.moveX = 0; p1.input.moveZ = 0;
  p1.lastCampAnchorX = 22.0; p1.lastCampAnchorZ = 22.0;
  p1.wallCampSec = 9.8;

  const now = Date.now();
  game.engine.stepSimulation(room, 0.3, now);
  assert.ok(p1.forceSpinUntil > now, 'should activate forceSpinUntil lock');
  assert.ok(p1.exposedUntil > now + 2000, 'should expose corner camper for 3s');
  // Outward yaw from (+22, +22) points toward (-22, -22) center => negative sin/cos (~ -2.35 rad)
  assert.ok(Math.sin(p1.yaw) < -0.5 && Math.cos(p1.yaw) < -0.5, `expected outward yaw toward center, got ${p1.yaw}`);
  assert.ok(room.fmo.pendingFx.some((fx) => fx.type === 'force_spin' && fx.actorId === 'p1'));
  game.destroyRoom(room);
});

test('inSmoke flag is true when viewer stands inside an active smoke cloud', () => {
  const { game, room } = createHarness(2, { mode: 'survival', mapId: 'santorini' });
  enterPlaying(game, room);

  const p1 = room.fmo.entities.p1;
  room.fmo.smokes.push({ id: 1, x: p1.x, y: p1.y, z: p1.z, r: 4.6, endsAt: Date.now() + 5000 });
  const snapIn = game.engine.buildRealtimeSnapshot(room, 'p1');
  assert.equal(snapIn.me.inSmoke, true);

  p1.x += 12;
  const snapOut = game.engine.buildRealtimeSnapshot(room, 'p1');
  assert.equal(snapOut.me.inSmoke, false);
  game.destroyRoom(room);
});

// ---- 8. Security & State Sanitization ----
test('sanitizeStateForPlayer hides own code while alive and exposes timerEndsAt & serverNow top-level', () => {
  const { game, room } = createHarness(2, { mode: 'survival' });
  enterPlaying(game, room);

  const st = game.sanitizeStateForPlayer(room, 'p1');
  assert.equal(st.myRevealedCode, null);
  assert.ok(typeof st.timerEndsAt === 'number');
  assert.ok(typeof st.serverNow === 'number');
  assert.equal(st.gameType, 'figure-me-out');

  // Eliminated player sees own revealed code
  room.fmo.entities.p1.alive = false;
  const deadSt = game.sanitizeStateForPlayer(room, 'p1');
  assert.equal(deadSt.myRevealedCode, room.fmo.entities.p1.code);

  // God mode off marks spectatorLimited=true in realtime snapshot
  room.godModeSpectate = false;
  const snapLimited = game.engine.buildRealtimeSnapshot(room, 'p1');
  assert.equal(snapLimited.spectatorLimited, true);
  game.destroyRoom(room);
});

test('invalid payloads & wrong phases are rejected safely', () => {
  const { game, room } = createHarness(2);
  // Still in LOBBY
  assert.equal(game.handleEvent(room, 'p1', 'fmo:submitCode', { code: '1234' }).ok, false);
  enterPlaying(game, room);
  assert.equal(game.handleEvent(room, 'p1', 'fmo:submitCode', { code: 'abc' }).ok, false);
  assert.equal(game.handleEvent(room, 'p1', 'fmo:submitCode', { code: '12' }).ok, false);
  assert.equal(game.handleEvent(room, 'p1', 'fmo:hostEndGame', {}).ok, true);
  assert.equal(room.phase, FMO_PHASES.GAME_OVER);
  // Non-host cannot end or restart
  assert.equal(game.restartToLobby(room, 'p2').ok, false);
  game.destroyRoom(room);
});

// ---- 9. Frontend Plugin Contract via VM ----
test('frontend plugin satisfies coup-online GameRegistry contract', () => {
  const mapsSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'games', 'figureMeOutMaps.js'), 'utf8');
  const pluginSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'games', 'figureMeOut.js'), 'utf8');

  const elements = new Map();
  const makeEl = (id) => {
    const el = {
      id,
      innerHTML: '',
      textContent: '',
      className: '',
      disabled: false,
      style: {},
      dataset: {},
      classList: {
        _set: new Set(),
        add(c) { this._set.add(c); },
        remove(c) { this._set.delete(c); },
        toggle(c, force) {
          if (force === undefined) {
            if (this._set.has(c)) this._set.delete(c);
            else this._set.add(c);
          } else if (force) this._set.add(c);
          else this._set.delete(c);
        },
        contains(c) { return this._set.has(c); },
      },
      listeners: {},
      addEventListener(ev, fn) { this.listeners[ev] = fn; },
      querySelectorAll() { return []; },
      getContext() {
        return {
          clearRect() {}, fillRect() {}, strokeRect() {}, beginPath() {}, closePath() {}, arc() {}, stroke() {}, fill() {}, moveTo() {}, lineTo() {},
        };
      },
      width: 128,
      height: 128,
    };
    return el;
  };

  let registered = null;
  let ackCalls = [];
  const sandbox = {
    window: {
      GameRegistry: {
        register(p) { registered = p; },
        escapeHtml: (s) => String(s),
      },
      addEventListener() {},
      innerWidth: 1280,
      innerHeight: 720,
      matchMedia: () => ({ matches: false }),
    },
    document: {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, makeEl(id));
        return elements.get(id);
      },
      addEventListener() {},
      pointerLockElement: null,
    },
    navigator: { maxTouchPoints: 0, userAgent: '' },
    performance: { now: () => 1000 },
    setTimeout,
    clearTimeout,
    Math,
    Date,
    console,
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(mapsSrc, sandbox);
  vm.runInContext(pluginSrc, sandbox);

  assert.ok(registered);
  assert.equal(registered.id, 'figure-me-out');
  assert.equal(registered.minPlayers, 1);
  assert.equal(registered.maxPlayers, 12);

  registered.init({
    emitAck: (ev, payload) => { ackCalls.push({ ev, payload }); return Promise.resolve({ ok: true }); },
    emitGameEvent: () => Promise.resolve({ ok: true }),
    emitRealtime: () => {},
    showToast: () => {},
  });

  // getStartStatus must return { canStart, label } and check isHost
  const nonHostStatus = registered.getStartStatus({ players: [{ id: 'p1' }], lobbyConfigs: { 'figure-me-out': { botCount: 0 } } }, false);
  assert.equal(nonHostStatus.canStart, false);
  assert.equal(typeof nonHostStatus.label, 'string');

  const soloHostStatus = registered.getStartStatus({ players: [{ id: 'p1' }], lobbyConfigs: { 'figure-me-out': { botCount: 0 } } }, true);
  assert.equal(soloHostStatus.canStart, true);
  assert.ok(soloHostStatus.label.includes('3 Bot'));

  registered.renderLobby({
    hostId: 'p1',
    myPlayerId: 'p1',
    players: [{ id: 'p1' }],
    lobbyConfigs: { 'figure-me-out': { mode: 'survival', mapId: 'office', digitCount: 4, rounds: 1, roundDurationSec: 180, botCount: 0, botDifficulty: 'normal' } },
  }, true);

  // Trigger lobby:updateConfig click -> MUST send flat object, NOT { patch: ... }
  const modeContainer = elements.get('fmo-cfg-mode');
  assert.ok(modeContainer.listeners.click);
  modeContainer.listeners.click({
    target: { closest: () => ({ dataset: { fmomode: 'team' } }) },
  });
  assert.equal(ackCalls.length, 1);
  assert.equal(ackCalls[0].ev, 'lobby:updateConfig');
  assert.deepEqual({ ...ackCalls[0].payload }, { mode: 'team' });

  // renderGame, onRealtimeFrame, updateTimers, onStateChange cleanup
  registered.renderGame({
    hostId: 'p1',
    myPlayerId: 'p1',
    phase: FMO_PHASES.PLAYING,
    config: { mode: 'survival', mapId: 'office', digitCount: 4 },
    round: 1,
    totalRounds: 1,
    killFeed: [],
  });
  registered.onRealtimeFrame({
    mapId: 'office',
    mode: 'survival',
    me: { id: 'p1', alive: true, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, stamina: 100, smokeCount: 1, flashCount: 1, utility: null, cameraCdMs: 0, typeLockMs: 0, blindMs: 0, visorMs: 0, outOfZone: false, zoneHp: 100, kills: 0, score: 0, team: 0 },
    players: [['p1', 'Player1', 0, 0, 0, 0, 0, FMO_FLAGS.ALIVE, 0, 'bear', '']],
    smokes: [],
    grenades: [],
    crates: [],
    zone: { active: false },
    fxEvents: [],
  });
  registered.updateTimers({ phase: FMO_PHASES.PLAYING, timerEndsAt: Date.now() + 90000 }, 0);
  assert.equal(elements.get('fmo-hud-timer').textContent, '1:30');

  // Eliminated with godModeSpectate=true -> Free-Cam controls visible, alive action dock hidden, toggle to follow works
  registered.onRealtimeFrame({
    mapId: 'santorini',
    mode: 'survival',
    godModeSpectate: true,
    me: { id: 'p1', alive: false, x: 5, y: 0, z: 5, yaw: 0, pitch: 0, stamina: 100, smokeCount: 0, flashCount: 0, utility: null, cameraCdMs: 0, typeLockMs: 0, blindMs: 0, visorMs: 0, outOfZone: false, zoneHp: 100, kills: 0, score: 0, team: 0 },
    players: [
      ['p1', 'Player1', 5, 0, 5, 0, 0, 0, 0, 'bear', ''],
      ['p2', 'Player2', 0, 0, 0, 0, 0, FMO_FLAGS.ALIVE, 0, 'duck', '1234'],
    ],
    smokes: [],
    grenades: [],
    crates: [],
    zone: { active: false },
    fxEvents: [],
  });
  assert.equal(elements.get('fmo-freecam-controls').classList.contains('hidden'), false);
  assert.equal(elements.get('fmo-skill-cluster').classList.contains('hidden'), true);
  assert.equal(elements.get('fmo-center-dock').classList.contains('hidden'), true);
  assert.equal(elements.get('fmo-move-cluster').classList.contains('hidden'), false);
  assert.equal(elements.get('fmo-btn-spectate-mode').classList.contains('hidden'), false);

  // Toggle Free-Cam -> Follow
  elements.get('fmo-btn-spectate-mode').listeners.click();
  assert.equal(elements.get('fmo-freecam-controls').classList.contains('hidden'), true);
  assert.equal(elements.get('fmo-move-cluster').classList.contains('hidden'), true);

  // Toggle Follow -> Free-Cam
  elements.get('fmo-btn-spectate-mode').listeners.click();
  assert.equal(elements.get('fmo-freecam-controls').classList.contains('hidden'), false);

  // Eliminated with godModeSpectate=false -> Free-Cam controls and mode toggle hidden
  registered.onRealtimeFrame({
    mapId: 'santorini',
    mode: 'survival',
    godModeSpectate: false,
    me: { id: 'p1', alive: false, x: 5, y: 0, z: 5, yaw: 0, pitch: 0, stamina: 100, smokeCount: 0, flashCount: 0, utility: null, cameraCdMs: 0, typeLockMs: 0, blindMs: 0, visorMs: 0, outOfZone: false, zoneHp: 100, kills: 0, score: 0, team: 0 },
    players: [
      ['p1', 'Player1', 5, 0, 5, 0, 0, 0, 0, 'bear', ''],
      ['p2', 'Player2', 0, 0, 0, 0, 0, FMO_FLAGS.ALIVE, 0, 'duck', '1234'],
    ],
    smokes: [],
    grenades: [],
    crates: [],
    zone: { active: false },
    fxEvents: [],
  });
  assert.equal(elements.get('fmo-freecam-controls').classList.contains('hidden'), true);
  assert.equal(elements.get('fmo-btn-spectate-mode').classList.contains('hidden'), true);

  registered.onStateChange({ phase: FMO_PHASES.LOBBY, gameType: 'coup' });
});
