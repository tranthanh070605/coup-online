'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const {
  SW_PHASES,
  SW_LIMITS,
  SW_MAP_DESK,
  isPointInsideAnyBlocker,
} = require('../game/scribbleWolf/rules');
const { validatePng, storeImage, fetchImages } = require('../game/scribbleWolf/images');
const { ScribbleWolfGame } = require('../game/games/scribbleWolf');
const { createGameRegistry } = require('../game/registry');

function makeSyntheticPng(width, height, totalBytes = 128) {
  const buf = Buffer.alloc(totalBytes, 0);
  // PNG signature
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  // IHDR chunk length = 13
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  // Fill trailing payload with pseudo content so hashes differ if totalBytes differs
  if (totalBytes > 40) {
    buf[24] = 8; // bit depth
    buf[25] = 6; // RGBA
  }
  return buf;
}

function makeRoom(count = 4) {
  const players = [];
  for (let i = 1; i <= count; i += 1) {
    players.push({
      id: `p${i}`,
      name: `Người ${i}`,
      avatarId: `av${i}`,
      connected: true,
      alive: true,
    });
  }
  return {
    code: 'SWTEST',
    hostId: 'p1',
    gameType: 'scribble-wolf',
    phase: 'LOBBY',
    players,
    logs: [],
  };
}

function makeElement(id = '') {
  const classes = new Set();
  return {
    id,
    textContent: '',
    innerHTML: '',
    disabled: false,
    dataset: {},
    style: {},
    children: [],
    classList: {
      add: (...c) => c.forEach((k) => classes.add(k)),
      remove: (...c) => c.forEach((k) => classes.delete(k)),
      toggle: (k, force) => {
        const next = force === undefined ? !classes.has(k) : Boolean(force);
        if (next) classes.add(k); else classes.delete(k);
        return next;
      },
      contains: (k) => classes.has(k),
    },
    addEventListener() {},
    removeEventListener() {},
    appendChild(child) { this.children.push(child); return child; },
    querySelectorAll() { return []; },
    closest() { return null; },
  };
}

test('images.js validates avatar & chat PNG strictly (signature, dimensions, byte caps)', () => {
  // Valid avatar 256x256 and 128x128
  const av256 = validatePng(makeSyntheticPng(256, 256, 256), 'avatar');
  assert.equal(av256.ok, true);
  assert.ok(av256.ref.startsWith('i:'));
  assert.equal(validatePng(makeSyntheticPng(128, 128, 256), 'avatar').ok, true);
  // ArrayBuffer accepted too
  const ab = makeSyntheticPng(256, 256, 200);
  const exactAb = ab.buffer.slice(ab.byteOffset, ab.byteOffset + ab.byteLength);
  assert.equal(validatePng(exactAb, 'avatar').ok, true);

  // Invalid cases
  assert.equal(validatePng('not-a-buffer', 'avatar').ok, false);
  assert.equal(validatePng(Buffer.alloc(20), 'avatar').ok, false);
  const badSig = makeSyntheticPng(256, 256, 200);
  badSig[0] = 0x00;
  assert.equal(validatePng(badSig, 'avatar').ok, false);
  assert.equal(validatePng(makeSyntheticPng(300, 300, 200), 'avatar').ok, false);
  assert.equal(validatePng(makeSyntheticPng(256, 256, SW_LIMITS.IMAGE_MAX_BYTES + 1), 'avatar').ok, false);

  // Chat PNG: 256x96 & 128x48 <= 16KB
  assert.equal(validatePng(makeSyntheticPng(256, 96, 512), 'chat').ok, true);
  assert.equal(validatePng(makeSyntheticPng(128, 48, 512), 'chat').ok, true);
  assert.equal(validatePng(makeSyntheticPng(256, 256, 512), 'chat').ok, false);
  assert.equal(validatePng(makeSyntheticPng(256, 96, SW_LIMITS.CHAT_IMAGE_MAX_BYTES + 1), 'chat').ok, false);

  // storeImage + fetchImages cap at MAX_FETCH_REFS (6)
  const sw = { players: {}, decals: [], bodies: [], images: new Map() };
  const refs = [];
  for (let i = 0; i < 8; i += 1) {
    const p = makeSyntheticPng(256, 256, 120 + i);
    const v = validatePng(p, 'avatar');
    assert.equal(storeImage(sw, v).ok, true);
    refs.push(v.ref);
  }
  const fetched = fetchImages(sw, refs);
  assert.equal(Object.keys(fetched).length, SW_LIMITS.MAX_FETCH_REFS);
});

test('registry registers scribble-wolf and updateConfig validates flat inputs', () => {
  const reg = createGameRegistry(() => {});
  assert.equal(reg.has('scribble-wolf'), true);
  const game = reg.get('scribble-wolf');
  const room = makeRoom(4);
  game.initRoom(room);

  assert.equal(game.updateConfig(room, 'p2', { drawSeconds: 120 }).ok, false); // non-host
  assert.equal(game.updateConfig(room, 'p1', { drawSeconds: 45 }).ok, false);
  assert.equal(game.updateConfig(room, 'p1', { drawSeconds: 120 }).ok, true);
  assert.equal(game.updateConfig(room, 'p1', { chatMode: 'voice' }).ok, false);
  assert.equal(game.updateConfig(room, 'p1', { chatMode: 'both' }).ok, true);
  assert.equal(game.updateConfig(room, 'p1', { practiceRole: 'alien' }).ok, false);
  assert.equal(game.updateConfig(room, 'p1', { practiceRole: 'good' }).ok, true);
  assert.equal(game.updateConfig(room, 'p1', { wolfCount: 4 }).ok, false);
  assert.equal(game.updateConfig(room, 'p1', { wolfCount: 2 }).ok, true);

  const cfg = game.sanitizeLobbyConfig(room);
  assert.equal(cfg.drawSeconds, 120);
  assert.equal(cfg.chatMode, 'both');
  assert.equal(cfg.practiceRole, 'good');
  assert.equal(cfg.wolfCount, 2);
  game.destroyRoom(room);
});

test('startGame rejects 2-3 players, allows 1-player practiceMode (+5 bots not in room.players)', () => {
  const changes = [];
  const game = new ScribbleWolfGame((r) => changes.push(r.phase));

  // 2 and 3 players rejected
  for (const n of [2, 3]) {
    const r = makeRoom(n);
    game.initRoom(r);
    const res = game.startGame(r, 'p1');
    assert.equal(res.ok, false, `Expected ${n} players to fail startGame`);
    game.destroyRoom(r);
  }

  // 1 player enters practiceMode with 5 bots inside room.sw.players only
  const room = makeRoom(1);
  game.initRoom(room);
  assert.equal(game.startGame(room, 'p1').ok, true);
  assert.equal(room.phase, SW_PHASES.DRAW);
  assert.equal(room.sw.practiceMode, true);
  assert.equal(room.players.length, 1, 'Bots must NEVER be added to room.players');
  assert.equal(Object.keys(room.sw.players).length, 6);

  const st = game.sanitizeStateForPlayer(room, 'p1');
  assert.ok(st.timerEndsAt > st.serverNow - 1);
  assert.equal(st.sw.drawDoneCount, 5);
  assert.equal(st.sw.drawTotalCount, 6);

  // Submitting player avatar immediately finishes DRAW because all 5 bots are done
  const png = makeSyntheticPng(256, 256, 150);
  const sub = game.handleEvent(room, 'p1', 'sw:submitDrawing', { kind: 'avatar', png });
  assert.equal(sub.ok, true);
  assert.equal(room.phase, SW_PHASES.ROLE_REVEAL);

  // fetchImages returns bytes + skipBroadcast
  const fetched = game.handleEvent(room, 'p1', 'sw:fetchImages', { refs: [sub.ref] });
  assert.equal(fetched.ok, true);
  assert.equal(fetched.skipBroadcast, true);
  assert.ok(Buffer.isBuffer(fetched.images[sub.ref]));

  // sw:hostHideImage replaces avatar ref
  const hidden = game.handleEvent(room, 'p1', 'sw:hostHideImage', { ref: sub.ref });
  assert.equal(hidden.ok, true);
  assert.equal(room.sw.players.p1.avatarRef, 'p:1');

  // sw:endPractice clears bots and returns to LOBBY
  const endRes = game.handleEvent(room, 'p1', 'sw:endPractice', {});
  assert.equal(endRes.ok, true);
  assert.equal(room.phase, SW_PHASES.LOBBY);
  assert.equal(room.sw.practiceMode, false);
  assert.equal(Object.keys(room.sw.players).filter((k) => k.startsWith('bot_')).length, 0);
  game.destroyRoom(room);
});

test('DRAW timeout assigns preset p:* to players who did not submit', async () => {
  const phases = [];
  const game = new ScribbleWolfGame((r) => phases.push(r.phase), { drawMs: 40 });
  const room = makeRoom(4);
  game.initRoom(room);
  assert.equal(game.startGame(room, 'p1').ok, true);

  await new Promise((r) => setTimeout(r, 90));
  assert.equal(room.phase, SW_PHASES.ROLE_REVEAL);
  for (let i = 1; i <= 4; i += 1) {
    assert.match(room.sw.players[`p${i}`].avatarRef, /^p:[1-8]$/);
    assert.equal(room.sw.players[`p${i}`].drawDone, true);
  }
  assert.ok(phases.includes(SW_PHASES.ROLE_REVEAL));
  game.destroyRoom(room);
});

test('frontend plugin contract (vm): init, getStartStatus, lobby:updateConfig flat, mosaic toggle, updateTimers', () => {
  const els = new Map();
  const getEl = (id) => {
    if (!els.has(id)) els.set(id, makeElement(id));
    return els.get(id);
  };
  let registered = null;
  const emits = [];
  const sandbox = {
    console,
    Date,
    Math,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Uint8Array,
    Uint32Array,
    URL: { createObjectURL: () => 'blob:mock' },
    document: {
      getElementById: getEl,
      createElement: () => makeElement('dyn'),
    },
    window: {
      GameRegistry: {
        register(p) { registered = p; },
      },
    },
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  const sharedSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'games', 'scribbleWolfShared.js'), 'utf8');
  const pluginSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'games', 'scribbleWolf.js'), 'utf8');
  vm.runInContext(sharedSrc, sandbox);
  sandbox.window.ScribbleWolfShared = sandbox.ScribbleWolfShared;
  vm.runInContext(pluginSrc, sandbox);

  assert.ok(registered);
  assert.equal(registered.id, 'scribble-wolf');
  assert.equal(registered.minPlayers, 1);
  assert.equal(registered.maxPlayers, 10);

  registered.init({
    emitAck(ev, payload) { emits.push({ ev, payload }); },
    emitGameEvent(ev, payload) { emits.push({ ev, payload }); return Promise.resolve({ ok: true, images: {} }); },
    emitRealtime() {},
    showToast() {},
    getState: () => null,
  });

  // getStartStatus checks isHost and player counts 1, 2, 4
  assert.equal(registered.getStartStatus({ players: [{}] }, false).canStart, false);
  const s1 = registered.getStartStatus({ players: [{}] }, true);
  assert.equal(s1.canStart, true);
  assert.ok(s1.label.includes('Luyện tập đơn'));
  const s2 = registered.getStartStatus({ players: [{}, {}] }, true);
  assert.equal(s2.canStart, false);
  const s4 = registered.getStartStatus({ players: [{}, {}, {}, {}] }, true);
  assert.equal(s4.canStart, true);

  // Local Mosaic toggle
  assert.equal(registered._mosaic.isRefMosaiced('i:abc'), false);
  registered._mosaic.toggleMosaicRef('i:abc');
  assert.equal(registered._mosaic.isRefMosaiced('i:abc'), true);
  registered._mosaic.toggleMosaicRef('i:abc');
  assert.equal(registered._mosaic.isRefMosaiced('i:abc'), false);
  registered._mosaic.toggleMosaicAll();
  assert.equal(registered._mosaic.isRefMosaiced('i:xyz'), true);
  registered._mosaic.reset();

  // updateTimers updates #sw-hud-timer
  registered.updateTimers({ timerEndsAt: Date.now() + 5000 }, 0);
  assert.match(getEl('sw-hud-timer').textContent, /^[45]s$/);
  registered.updateTimers({ timerEndsAt: null }, 0);
  assert.equal(getEl('sw-hud-timer').textContent, '');
});

test('Phase 2: snapshot culls by radius/LOS, hides playerIds, bots patrol safely, disconnect marks left, endPractice stops tick', () => {
  const game = new ScribbleWolfGame(() => {}, { tickMs: 5000 });
  const eng = game.getEngine();
  const room = makeRoom(1);
  game.initRoom(room);
  game.startGame(room, 'p1');
  game.handleEvent(room, 'p1', 'sw:submitDrawing', { kind: 'avatar', png: makeSyntheticPng(256, 256, 140) });
  eng.enterPlayingPhase(room);
  assert.equal(room.phase, SW_PHASES.PLAYING);
  assert.ok(room.sw.tickInterval, 'Tick interval should be active during PLAYING');

  // Record bot initial positions and run 30 simulation steps
  const botStart = {};
  for (const [id, p] of Object.entries(room.sw.players)) {
    if (p.isBot) botStart[id] = { x: p.x, z: p.z };
  }
  const t0 = Date.now();
  for (let i = 0; i < 30; i += 1) {
    eng.stepSimulation(room, 0.067, t0 + i * 67);
  }
  let anyMoved = false;
  for (const [id, p] of Object.entries(room.sw.players)) {
    if (!p.isBot) continue;
    if (Math.hypot(p.x - botStart[id].x, p.z - botStart[id].z) > 0.2) anyMoved = true;
    const Shared = require('../public/games/scribbleWolfShared.js');
    // Check bot never overlaps any blocker taller than its current jump height
    const minH = p.y > 0.05 ? p.y + 0.03 : 0;
    assert.equal(
      Shared.isPointInsideAnyBlocker(p.x, p.z, Shared.SW_LIMITS.PLAYER_RADIUS - 0.02, Shared.SW_MAP_DESK, minH),
      false,
      `Bot ${id} inside blocker at (${p.x.toFixed(2)}, ${p.z.toFixed(2)}, y=${p.y.toFixed(2)})`,
    );
  }
  assert.equal(anyMoved, true, 'Bots should patrol and move after 30 ticks');

  // Snapshot vision culling + zero playerId leaks (comb is at x=-7.0, z=-10.5, d=1.4)
  room.sw.players.p1.x = -7.0;
  room.sw.players.p1.z = -7.2;
  room.sw.players.bot_1.x = -7.0;
  room.sw.players.bot_1.z = -13.0; // blocked by comb
  room.sw.players.bot_2.x = 18.0;
  room.sw.players.bot_2.z = 11.0; // outside radius
  room.sw.players.bot_3.x = -5.5;
  room.sw.players.bot_3.z = -7.2; // visible

  const snap = eng.buildSnapshot(room, 'p1', t0 + 2500);
  const json = JSON.stringify(snap);
  for (const id of Object.keys(room.sw.players)) {
    assert.equal(json.includes(id), false, `Snapshot leaked id: ${id}`);
  }
  assert.ok(snap.e.some((row) => row[0] === room.sw.eidOf.bot_3), 'Visible bot_3 should appear');
  assert.equal(snap.e.some((row) => row[0] === room.sw.eidOf.bot_1), false, 'Occluded bot_1 must be culled');
  assert.equal(snap.e.some((row) => row[0] === room.sw.eidOf.bot_2), false, 'Far bot_2 must be culled');

  // End practice stops tick interval cleanly
  assert.equal(game.handleEvent(room, 'p1', 'sw:endPractice', {}).ok, true);
  assert.equal(room.sw.tickInterval, null, 'Tick interval must be cleared on sw:endPractice');
  game.destroyRoom(room);

  // Disconnect 60s marks player left
  const r2 = makeRoom(4);
  game.initRoom(r2);
  game.startGame(r2, 'p1');
  for (let i = 1; i <= 4; i += 1) {
    game.handleEvent(r2, `p${i}`, 'sw:submitDrawing', { kind: 'avatar', png: makeSyntheticPng(256, 256, 150 + i) });
  }
  eng.enterPlayingPhase(r2);
  r2.players[1].connected = false;
  eng.stepSimulation(r2, 0.067, 1000);
  assert.equal(r2.sw.players.p2.left, false);
  eng.stepSimulation(r2, 0.067, 1000 + 61000);
  assert.equal(r2.sw.players.p2.left, true);
  assert.equal(r2.sw.players.p2.alive, false);
  game.restartToLobby(r2, 'p1');
  assert.equal(r2.sw.tickInterval, null, 'Tick interval must be cleared on restartToLobby');
  game.destroyRoom(r2);
});

test('Phase 3: roles, server-validated kill, disguise skin eid rotation, sanitize secrecy & crime-scene decals', () => {
  const game = new ScribbleWolfGame(() => {}, { tickMs: 5000, morphMs: 100, botDecalDelayMs: 200, deathDrawMs: 200 });
  const eng = game.getEngine();

  // 7-player game with 2 wolves: wolves know each other; good players do not see roles or skinRef
  const room = makeRoom(7);
  game.initRoom(room);
  assert.equal(game.updateConfig(room, 'p1', { wolfCount: 2 }).ok, true);
  assert.equal(game.startGame(room, 'p1').ok, true);
  for (let i = 1; i <= 7; i += 1) {
    game.handleEvent(room, `p${i}`, 'sw:submitDrawing', { kind: 'avatar', png: makeSyntheticPng(256, 256, 150 + i) });
  }
  eng.enterPlayingPhase(room);
  const wolves = Object.values(room.sw.players).filter((p) => p.role === 'wolf');
  const goods = Object.values(room.sw.players).filter((p) => p.role === 'good');
  assert.equal(wolves.length, 2);
  assert.equal(goods.length, 5);

  const w1 = wolves[0];
  const w2 = wolves[1];
  const g1 = goods[0];
  const g2 = goods[1];
  const w1State = game.sanitizeStateForPlayer(room, w1.id);
  assert.equal(w1State.sw.wolfAllies.length, 1);
  assert.equal(w1State.sw.wolfAllies[0].id, w2.id);

  // Place wolf & good close together for kill tests
  w1.x = 0; w1.z = 0;
  w2.x = 0.5; w2.z = 0;
  g1.x = 1.0; g1.z = 0;
  g2.x = 12.0; g2.z = 8.0; // far away

  // Good cannot kill
  assert.equal(game.handleEvent(room, g1.id, 'sw:kill', {}).ok, false);
  // Wolf on cooldown cannot kill
  assert.equal(game.handleEvent(room, w1.id, 'sw:kill', {}).ok, false);

  // Expire cooldown; test out of range & LOS block
  w1.killCooldownUntil = 0;
  g1.x = 3.0; g1.z = 0;
  assert.equal(game.handleEvent(room, w1.id, 'sw:kill', {}).ok, false, 'Out of range kill must fail');
  // Occluded by comb (-7.0, -10.5, d=1.4)
  w1.x = -7.0; w1.z = -9.0;
  g1.x = -7.0; g1.z = -12.0;
  assert.equal(game.handleEvent(room, w1.id, 'sw:kill', {}).ok, false, 'Occluded kill must fail');
  // Cannot kill fellow wolf
  w1.x = 0; w1.z = 0;
  w2.x = 0.6; w2.z = 0;
  assert.equal(game.handleEvent(room, w1.id, 'sw:kill', {}).ok, false, 'Must not kill fellow wolf');

  // Disguise: draw skin & attempt toggle while witnessed vs hidden
  assert.equal(game.handleEvent(room, w1.id, 'sw:startSkinDraw', { targetPid: g1.id }).ok, true);
  assert.equal(game.handleEvent(room, w1.id, 'sw:kill', {}).ok, false, 'Cannot kill while drawing skin');
  const skinPng = makeSyntheticPng(256, 256, 222);
  const subSkin = game.handleEvent(room, w1.id, 'sw:submitDrawing', { kind: 'skin', png: skinPng });
  assert.equal(subSkin.ok, true);

  // Good player state must NOT reveal wolf skinRef or other roles
  const g2State = game.sanitizeStateForPlayer(room, g2.id);
  assert.equal(g2State.sw.me.skinRef, null);
  assert.equal(g2State.sw.wolfAllies.length, 0);
  assert.equal(g2State.sw.revealedRoles.length, 0);

  // Toggle fails when witnessed
  g1.x = 2.0; g1.z = 0;
  assert.equal(game.handleEvent(room, w1.id, 'sw:toggleDisguise', {}).ok, false);

  // Hide wolf behind comb, toggle succeeds & rotates eid
  w1.x = -7.0; w1.z = -13.0;
  g1.x = -7.0; g1.z = -6.8;
  const oldEid = room.sw.eidOf[w1.id];
  const tog = game.handleEvent(room, w1.id, 'sw:toggleDisguise', {});
  assert.equal(tog.ok, true);
  eng.stepSimulation(room, 0.067, Date.now() + 200);
  assert.equal(w1.disguised, true);
  assert.notEqual(room.sw.eidOf[w1.id], oldEid, 'Morph completion MUST rotate eid');

  // Move g2 next to disguised wolf and verify snapshot shows skinRef without playerId
  g2.x = -6.0; g2.z = -13.0;
  const snap = eng.buildSnapshot(room, g2.id, Date.now() + 250);
  const wRow = snap.e.find((row) => row[0] === room.sw.eidOf[w1.id]);
  assert.ok(wRow);
  assert.equal(wRow[6], subSkin.ref);
  assert.equal(JSON.stringify(snap).includes(w1.id), false);

  // Valid kill while disguised -> body created -> victim submits decal -> decal at body coords
  w1.killCooldownUntil = 0;
  const killRes = game.handleEvent(room, w1.id, 'sw:kill', {});
  assert.equal(killRes.ok, true);
  assert.equal(killRes.targetId, g2.id);
  const body = room.sw.bodies.find((b) => b.pid === g2.id);
  assert.ok(body);
  const decalPng = makeSyntheticPng(256, 256, 260);
  const decRes = game.handleEvent(room, g2.id, 'sw:submitDrawing', { kind: 'decal', png: decalPng });
  assert.equal(decRes.ok, true);
  assert.equal(g2.ghost, true);
  assert.equal(room.sw.decals.length, 1);
  assert.equal(room.sw.decals[0].x, body.x);
  assert.equal(room.sw.decals[0].z, body.z);
  assert.ok(body.reportableAt <= Date.now());
  game.destroyRoom(room);

  // Practice mode: practiceRole='good' gives player good + 1 bot wolf; killing bot auto-places d:1..3 after 1.5s
  const pr = makeRoom(1);
  game.initRoom(pr);
  game.updateConfig(pr, 'p1', { practiceRole: 'good' });
  game.startGame(pr, 'p1');
  game.handleEvent(pr, 'p1', 'sw:submitDrawing', { kind: 'avatar', png: makeSyntheticPng(256, 256, 180) });
  eng.enterPlayingPhase(pr);
  assert.equal(pr.sw.players.p1.role, 'good');
  const botWolves = Object.values(pr.sw.players).filter((p) => p.isBot && p.role === 'wolf');
  assert.equal(botWolves.length, 1);
  const bw = botWolves[0];
  const bv = Object.values(pr.sw.players).find((p) => p.isBot && p.role === 'good');
  bw.killCooldownUntil = 0;
  bw.x = 0; bw.z = 0;
  bv.x = 0.8; bv.z = 0;
  pr.sw.players.p1.x = 12; pr.sw.players.p1.z = 8;
  assert.equal(game.handleEvent(pr, bw.id, 'sw:kill', {}).ok, true);
  eng.stepSimulation(pr, 0.067, Date.now() + 300);
  assert.equal(bv.ghost, true);
  assert.match(pr.sw.decals[0].ref, /^d:[1-3]$/);
  game.destroyRoom(pr);
});

test('Phase 4: tasks, trace scoring, bomb sabotage/defuse, meetings, handwritten chat, voting & win checks', () => {
  const { SW_MAP_DESK, TRACE_TEMPLATES } = require('../game/scribbleWolf/rules');
  const game = new ScribbleWolfGame(() => {}, {
    tickMs: 5000,
    meetingResultMs: 5000,
    discussMs: 5000,
    voteMs: 5000,
    bombCooldownInitMs: 0,
    bombDurationMs: 500,
    holdDurationMs: 100,
    botDecalDelayMs: 50,
  });
  const eng = game.getEngine();

  // 1) Good team wins by completing all tasks (and disconnected good excludes unfinished tasks)
  const room = makeRoom(4);
  game.initRoom(room);
  game.startGame(room, 'p1');
  for (let i = 1; i <= 4; i += 1) {
    game.handleEvent(room, `p${i}`, 'sw:submitDrawing', { kind: 'avatar', png: makeSyntheticPng(256, 256, 200 + i) });
  }
  eng.enterPlayingPhase(room);

  const wolf = Object.values(room.sw.players).find((p) => p.role === 'wolf');
  const goods = Object.values(room.sw.players).filter((p) => p.role === 'good');
  assert.equal(wolf.tasks.every((t) => t.fake), true);

  // Test trace rejection (low coverage & too fast) + valid submission
  const g0 = goods[0];
  const traceTask = g0.tasks.find((t) => t.type === 'trace');
  const tSt = SW_MAP_DESK.stations.find((s) => s.id === traceTask.stationId);
  g0.x = tSt.x; g0.z = tSt.z;
  const tpl = TRACE_TEMPLATES.find((t) => t.id === traceTask.templateId);
  assert.equal(game.handleEvent(room, g0.id, 'sw:submitTrace', { taskId: traceTask.id, points: [[0, 0]], durationMs: 3000 }).ok, false);
  assert.equal(game.handleEvent(room, g0.id, 'sw:submitTrace', { taskId: traceTask.id, points: tpl.points, durationMs: 500 }).ok, false);
  assert.equal(game.handleEvent(room, g0.id, 'sw:submitTrace', { taskId: traceTask.id, points: tpl.points, durationMs: 3000 }).ok, true);
  assert.equal(traceTask.done, true);

  // Chat outside meeting blocked
  assert.equal(game.handleEvent(room, g0.id, 'sw:chat', { png: makeSyntheticPng(256, 96, 300) }).ok, false);

  // Test bomb sabotage + emergency blocked during bomb + E-hold defuse + random non-overlapping placement
  const bombCoords = new Set();
  for (let i = 0; i < 12; i += 1) {
    wolf.sabotageCooldownUntil = 0;
    assert.equal(game.handleEvent(room, wolf.id, 'sw:sabotage', {}).ok, true);
    assert.ok(room.sw.bomb);
    assert.equal(
      isPointInsideAnyBlocker(room.sw.bomb.x, room.sw.bomb.z, 0.9, SW_MAP_DESK, 0),
      false,
      `Bomb overlapped prop at ${room.sw.bomb.x},${room.sw.bomb.z}`,
    );
    bombCoords.add(`${room.sw.bomb.x},${room.sw.bomb.z}`);
    if (i < 11) room.sw.bomb = null;
  }
  assert.ok(bombCoords.size > 3, `Expected random bomb coordinates across map, got ${bombCoords.size}`);
  assert.ok(room.sw.bomb);
  g0.x = 0; g0.z = 0;
  assert.equal(game.handleEvent(room, g0.id, 'sw:emergency', {}).ok, false, 'Emergency blocked during active bomb');
  g0.x = room.sw.bomb.x; g0.z = room.sw.bomb.z;
  g0.input.interact = true; g0.input.mx = 0; g0.input.mz = 0; g0.lastInputAt = Date.now();
  const baseNow = Date.now();
  eng.stepSimulation(room, 0.05, baseNow);
  eng.stepSimulation(room, 0.05, baseNow + 150);
  assert.equal(room.sw.bomb, null, 'Holding E defuses bomb');

  // Bomb explodes -> wolf wins
  wolf.sabotageCooldownUntil = 0;
  assert.equal(game.handleEvent(room, wolf.id, 'sw:sabotage', {}).ok, true);
  eng.stepSimulation(room, 0.05, room.sw.bomb.endsAt + 10);
  assert.equal(room.phase, SW_PHASES.GAME_OVER);
  assert.equal(room.sw.winner.team, 'wolf');
  assert.equal(game.restartToLobby(room, 'p1').ok, true);
  assert.equal(room.sw.decals.length, 0);
  assert.equal(room.sw.bomb, null);
  game.destroyRoom(room);

  // 2) Task victory + progress recalculation on disconnect
  const rt = makeRoom(4);
  game.initRoom(rt);
  game.updateConfig(rt, 'p1', { tasksPerPlayer: 2 });
  game.startGame(rt, 'p1');
  for (let i = 1; i <= 4; i += 1) {
    game.handleEvent(rt, `p${i}`, 'sw:submitDrawing', { kind: 'avatar', png: makeSyntheticPng(256, 256, 240 + i) });
  }
  eng.enterPlayingPhase(rt);
  const gList = Object.values(rt.sw.players).filter((p) => p.role === 'good');
  // Mark 1 good left so 2 living goods remain vs 1 wolf; finishing remaining 2 living goods' tasks -> good wins 100%
  gList[2].left = true; gList[2].alive = false; gList[2].ghost = true;
  gList[0].tasks.forEach((t) => { t.done = true; });
  gList[1].tasks.forEach((t) => { t.done = true; });
  eng.stepSimulation(rt, 0.05, Date.now());
  assert.equal(rt.phase, SW_PHASES.GAME_OVER);
  assert.equal(rt.sw.winner.team, 'good');
  game.destroyRoom(rt);

  // 3) Full meeting: handwritten chat mode, text rejection, both mode, ghost block, vote tie/skip/double
  const rm = makeRoom(4);
  game.initRoom(rm);
  game.updateConfig(rm, 'p1', { chatMode: 'handwriting' });
  game.startGame(rm, 'p1');
  for (let i = 1; i <= 4; i += 1) {
    game.handleEvent(rm, `p${i}`, 'sw:submitDrawing', { kind: 'avatar', png: makeSyntheticPng(256, 256, 280 + i) });
  }
  eng.enterPlayingPhase(rm);
  rm.sw.players.p1.x = 0; rm.sw.players.p1.z = 0;
  assert.equal(game.handleEvent(rm, 'p1', 'sw:emergency', {}).ok, true);
  assert.equal(rm.phase, SW_PHASES.MEETING_DISCUSS);

  // Handwriting mode accepts 256x96 PNG <= 16KB, rejects > 16KB & rejects text
  assert.equal(game.handleEvent(rm, 'p1', 'sw:chat', { text: 'hello' }).ok, false);
  assert.equal(game.handleEvent(rm, 'p1', 'sw:chat', { png: makeSyntheticPng(256, 96, SW_LIMITS.CHAT_IMAGE_MAX_BYTES + 1) }).ok, false);
  const imgChat = game.handleEvent(rm, 'p1', 'sw:chat', { png: makeSyntheticPng(256, 96, 400) });
  assert.equal(imgChat.ok, true);

  // Allow text when chatMode === 'both'
  rm.sw.config.chatMode = 'both';
  const longText = 'A'.repeat(65);
  const txtRes = game.handleEvent(rm, 'p2', 'sw:chat', { text: longText });
  assert.equal(txtRes.ok, true);
  assert.equal(txtRes.text.length, SW_LIMITS.CHAT_MAX);

  // Ghost blocked from chatting and voting
  rm.sw.players.p4.alive = false;
  rm.sw.players.p4.ghost = true;
  assert.equal(game.handleEvent(rm, 'p4', 'sw:chat', { text: 'boo' }).ok, false);

  eng.startMeetingVote(rm);
  assert.equal(game.handleEvent(rm, 'p4', 'sw:vote', { target: 'skip' }).ok, false);
  assert.equal(game.handleEvent(rm, 'p1', 'sw:vote', { target: 'p2' }).ok, true);
  assert.equal(game.handleEvent(rm, 'p1', 'sw:vote', { target: 'skip' }).ok, false, 'Double vote blocked');
  assert.equal(game.handleEvent(rm, 'p2', 'sw:vote', { target: 'p1' }).ok, true);
  assert.equal(game.handleEvent(rm, 'p3', 'sw:vote', { target: 'skip' }).ok, true);
  // 1-1-1 tie -> no ejection
  assert.equal(rm.phase, SW_PHASES.MEETING_RESULT);
  assert.equal(rm.sw.meeting.result.tie, true);
  assert.equal(rm.sw.meeting.result.ejectedId, null);
  game.destroyRoom(rm);

  // 4) Solo practice mode full loop: Lobby -> DRAW -> PLAYING -> kill bot -> report -> meeting -> vote -> GAME_OVER -> restart
  const pr = makeRoom(1);
  game.initRoom(pr);
  game.updateConfig(pr, 'p1', { practiceRole: 'wolf' });
  game.startGame(pr, 'p1');
  game.handleEvent(pr, 'p1', 'sw:submitDrawing', { kind: 'avatar', png: makeSyntheticPng(256, 256, 333) });
  eng.enterPlayingPhase(pr);
  const human = pr.sw.players.p1;
  const botVictim = Object.values(pr.sw.players).find((p) => p.isBot);
  human.killCooldownUntil = 0;
  human.x = 0; human.z = 0; botVictim.x = 0.7; botVictim.z = 0;
  assert.equal(game.handleEvent(pr, 'p1', 'sw:kill', {}).ok, true);
  // Advance simulation past botDecalDelayMs while keeping reportableAt <= real Date.now()
  const prBody = pr.sw.bodies.find((b) => b.pid === botVictim.id);
  botVictim.deathDrawUntil = Date.now() - 10;
  eng.stepSimulation(pr, 0.05, Date.now());
  assert.ok(prBody.reportableAt <= Date.now());
  assert.equal(game.handleEvent(pr, 'p1', 'sw:report', {}).ok, true);
  assert.equal(pr.phase, SW_PHASES.MEETING_DISCUSS);
  eng.startMeetingVote(pr);
  assert.equal(game.handleEvent(pr, 'p1', 'sw:vote', { target: 'skip' }).ok, true);
  eng.finalizeMeetingVotes(pr);
  assert.equal(pr.phase, SW_PHASES.MEETING_RESULT);
  eng.resumePlayingAfterMeeting(pr);
  assert.equal(pr.phase, SW_PHASES.PLAYING);
  assert.equal(pr.players.length, 1, 'Bots must never leak into room.players');
  assert.equal(game.handleEvent(pr, 'p1', 'sw:endPractice', {}).ok, true);
  assert.equal(pr.phase, SW_PHASES.LOBBY);
  assert.equal(Object.keys(pr.sw.players).some((k) => k.startsWith('bot_')), false);
  game.destroyRoom(pr);
});

test('Phase 6: fuzz 200 malformed payloads, 10-player snapshot < 1.5KB, and 50 random games end at GAME_OVER', () => {
  const game = new ScribbleWolfGame(() => {}, {
    tickMs: 60000,
    drawMs: 60000,
    roleRevealMs: 60000,
    discussMs: 60000,
    voteMs: 60000,
    meetingResultMs: 60000,
    bombCooldownInitMs: 0,
    bombDurationMs: 500,
    botDecalDelayMs: 50,
  });
  const eng = game.getEngine();

  // 1) Fuzz 200 random malformed payloads across all sw:* events & realtime input
  const fuzzRoom = makeRoom(4);
  game.initRoom(fuzzRoom);
  game.startGame(fuzzRoom, 'p1');
  for (let i = 1; i <= 4; i += 1) {
    game.handleEvent(fuzzRoom, `p${i}`, 'sw:submitDrawing', { kind: 'avatar', png: makeSyntheticPng(256, 256, 160 + i) });
  }
  eng.enterPlayingPhase(fuzzRoom);

  const events = [
    'sw:submitDrawing', 'sw:keepAvatar', 'sw:fetchImages', 'sw:startSkinDraw',
    'sw:cancelSkinDraw', 'sw:toggleDisguise', 'sw:kill', 'sw:report',
    'sw:emergency', 'sw:sabotage', 'sw:taskAction', 'sw:submitTrace',
    'sw:chat', 'sw:emote', 'sw:vote', 'sw:hostHideImage', 'sw:endPractice', 'sw:unknown',
  ];
  const badValues = [
    null, undefined, 0, -1, NaN, Infinity, '', 'x'.repeat(100), {}, [], [1, 2],
    { kind: 'avatar', png: 'bad' }, { refs: Array(20).fill('i:000000000000') },
    { points: 'not-array', durationMs: -50 }, { text: 12345 }, { target: null },
  ];
  for (let i = 0; i < 200; i += 1) {
    const ev = events[i % events.length];
    const pid = i % 5 === 0 ? 'ghost_id' : `p${(i % 4) + 1}`;
    const payload = badValues[i % badValues.length];
    assert.doesNotThrow(() => game.handleEvent(fuzzRoom, pid, ev, payload));
    assert.doesNotThrow(() => game.handleRealtimeInput(fuzzRoom, pid, payload));
  }
  game.destroyRoom(fuzzRoom);

  // 2) 10-player snapshot size < 1536 bytes even when all 9 others stand visible
  const bigRoom = makeRoom(10);
  game.initRoom(bigRoom);
  game.startGame(bigRoom, 'p1');
  for (let i = 1; i <= 10; i += 1) {
    game.handleEvent(bigRoom, `p${i}`, 'sw:submitDrawing', { kind: 'avatar', png: makeSyntheticPng(256, 256, 170 + i) });
  }
  eng.enterPlayingPhase(bigRoom);
  for (let i = 1; i <= 10; i += 1) {
    bigRoom.sw.players[`p${i}`].x = (i % 5) * 0.6;
    bigRoom.sw.players[`p${i}`].z = Math.floor(i / 5) * 0.6;
  }
  const snap10 = eng.buildSnapshot(bigRoom, 'p1', Date.now());
  const bytes = JSON.stringify(snap10).length;
  assert.ok(bytes < 1536, `10-player snapshot too large: ${bytes} bytes`);
  game.destroyRoom(bigRoom);

  // 3) 50 randomized games (mix of 1-player practiceMode and 4-10 player rooms) all reach GAME_OVER with zero soft-locks
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let g = 0; g < 50; g += 1) {
    const count = g % 5 === 0 ? 1 : 4 + Math.floor(rand() * 7);
    const r = makeRoom(count);
    game.initRoom(r);
    if (count === 1) {
      game.updateConfig(r, 'p1', { practiceRole: g % 2 === 0 ? 'wolf' : 'good' });
    }
    assert.equal(game.startGame(r, 'p1').ok, true);
    for (let i = 1; i <= count; i += 1) {
      game.handleEvent(r, `p${i}`, 'sw:submitDrawing', { kind: 'avatar', png: makeSyntheticPng(256, 256, 190 + i) });
    }
    eng.enterPlayingPhase(r);

    let now = Date.now();
    let steps = 0;
    while (r.phase !== SW_PHASES.GAME_OVER && steps < 120) {
      steps += 1;
      now += 100;
      const aliveWolves = Object.values(r.sw.players).filter((p) => p.role === 'wolf' && p.alive && !p.ghost);
      const aliveGoods = Object.values(r.sw.players).filter((p) => p.role === 'good' && p.alive && !p.ghost);
      if (r.phase === SW_PHASES.PLAYING) {
        if (rand() < 0.4 && aliveWolves.length > 0 && aliveGoods.length > 0) {
          const w = aliveWolves[0];
          const v = aliveGoods[0];
          w.killCooldownUntil = 0;
          w.x = 0; w.z = 0; v.x = 0.8; v.z = 0;
          game.handleEvent(r, w.id, 'sw:kill', {});
          if (v.deathDrawUntil) v.deathDrawUntil = now - 1;
        } else if (aliveGoods.length > 0 && rand() < 0.35) {
          const g0 = aliveGoods[0];
          const undone = g0.tasks.find((t) => !t.done);
          if (undone) undone.done = true;
        } else if (aliveWolves.length > 0 && rand() < 0.25 && !r.sw.bomb) {
          aliveWolves[0].sabotageCooldownUntil = 0;
          game.handleEvent(r, aliveWolves[0].id, 'sw:sabotage', {});
          if (r.sw.bomb) now = r.sw.bomb.endsAt + 10;
        }
        eng.stepSimulation(r, 0.067, now);
      } else {
        eng.startMeetingVote(r);
        eng.finalizeMeetingVotes(r);
        eng.resumePlayingAfterMeeting(r);
      }
    }
    assert.equal(r.phase, SW_PHASES.GAME_OVER, `Game ${g} (count=${count}) soft-locked in phase ${r.phase}`);
    game.destroyRoom(r);
  }
});

test('Desk v2 features: lights-out sabotage, 4 items, bubbles, spin task & crimeSceneRef', () => {
  const { createScribbleWolfEngine } = require('../game/scribbleWolf/engine');
  const eng = createScribbleWolfEngine(() => {}, {
    drawMs: 500, roleRevealMs: 100, tickMs: 100000,
    lightsOutMs: 5000, switchHoldMs: 120, bombCooldownInitMs: 0, bombCooldownMs: 0,
    bubbleCooldownMs: 500, bubbleMs: 4000,
  });
  const room = makeRoom(4);
  eng.initRoom(room);
  assert.equal(eng.updateConfig(room, 'p1', { itemsEnabled: true, showNames: false }).ok, true);
  assert.equal(eng.sanitizeLobbyConfig(room).showNames, false);
  eng.startGame(room, 'p1');
  for (let i = 1; i <= 4; i += 1) {
    eng.handleEvent(room, `p${i}`, 'sw:submitDrawing', { kind: 'avatar', png: makeSyntheticPng(256, 256, 200 + i) });
  }
  eng.enterPlayingPhase(room);

  const wolf = Object.values(room.sw.players).find((p) => p.role === 'wolf');
  const goods = Object.values(room.sw.players).filter((p) => p.role === 'good');
  const g0 = goods[0];
  const g1 = goods[1];

  // 1) Initial 2 map items spawned
  assert.ok(room.sw.mapItems.length >= 2, 'Should spawn initial map items on desk');

  // 2) Lights-out sabotage shrinks Good vision but NOT Wolf vision; switch restores
  wolf.sabotageCooldownUntil = 0;
  assert.equal(eng.handleEvent(room, wolf.id, 'sw:sabotage', { kind: 'lights' }).ok, true);
  assert.ok(room.sw.lightsOutEndsAt > Date.now());
  // Cannot place bomb while lights are out
  assert.equal(eng.handleEvent(room, wolf.id, 'sw:sabotage', { kind: 'bomb' }).ok, false);

  g0.x = 0; g0.z = 0;
  g1.x = 5.0; g1.z = 0; // beyond LIGHTS_VISION_GOOD (3.4) but inside normal (7.0)
  wolf.x = 0; wolf.z = 0;
  const gSnap = eng.buildSnapshot(room, g0.id, Date.now());
  assert.equal(gSnap.me.lo, 1);
  assert.equal(gSnap.e.some((row) => row[0] === room.sw.eidOf[g1.id]), false, 'Good should not see far player during lights out');
  const wSnap = eng.buildSnapshot(room, wolf.id, Date.now());
  assert.equal(wSnap.e.some((row) => row[0] === room.sw.eidOf[g1.id]), true, 'Wolf keeps full vision during lights out');

  // Good holds E at lampSwitch to restore lights
  g0.x = SW_MAP_DESK.lampSwitch.x; g0.z = SW_MAP_DESK.lampSwitch.z;
  g0.input.interact = true; g0.input.mx = 0; g0.input.mz = 0; g0.lastInputAt = Date.now();
  const tNow = Date.now();
  eng.stepSimulation(room, 0.05, tNow);
  eng.stepSimulation(room, 0.05, tNow + 150);
  assert.equal(room.sw.lightsOutEndsAt, 0, 'Holding switch restores lights');

  // 3) Items: pickup & use magnifier, speed, summon & eraser
  room.sw.mapItems = [{ id: 'it_m', spotId: 'it_nw', kind: 'magnifier', x: g0.x, z: g0.z, spawnedAt: tNow }];
  assert.equal(eng.handleEvent(room, g0.id, 'sw:pickupItem', {}).ok, true);
  assert.equal(g0.item, 'magnifier');
  assert.equal(eng.handleEvent(room, g0.id, 'sw:useItem', {}).ok, true);
  assert.ok(g0.magnifierUntil > Date.now());

  g0.item = 'speed';
  assert.equal(eng.handleEvent(room, g0.id, 'sw:useItem', {}).ok, true);
  assert.ok(g0.speedUntil > Date.now());

  g0.item = 'summon';
  assert.equal(eng.handleEvent(room, g0.id, 'sw:useItem', {}).openSummon, true);
  assert.equal(eng.handleEvent(room, g0.id, 'sw:useItem', { png: makeSyntheticPng(256, 256, 512) }).ok, true);
  assert.equal(room.sw.summons.length, 1);

  g0.item = 'eraser';
  assert.equal(eng.handleEvent(room, g0.id, 'sw:useItem', {}).ok, true);
  assert.equal(room.sw.summons.length, 0, 'Eraser should wipe nearby summon');

  // 4) In-world handwriting bubble + cooldown + appears in snapshot slot 9
  const bubRes = eng.handleEvent(room, g1.id, 'sw:bubble', { png: makeSyntheticPng(256, 96, 300) });
  assert.equal(bubRes.ok, true);
  assert.equal(bubRes.skipBroadcast, true);
  assert.equal(eng.handleEvent(room, g1.id, 'sw:bubble', { png: makeSyntheticPng(256, 96, 301) }).ok, false, 'Bubble cooldown enforced');
  g0.x = g1.x + 1.0; g0.z = g1.z;
  const bSnap = eng.buildSnapshot(room, g0.id, Date.now());
  const g1Row = bSnap.e.find((row) => row[0] === room.sw.eidOf[g1.id]);
  assert.ok(g1Row && g1Row[8] === bubRes.ref, 'Bubble ref must travel in snapshot slot 9');

  // 4b) Emote shows on BOTH sender's own me.bub and other players' e[][8], skips full broadcast
  const emRes = eng.handleEvent(room, g1.id, 'sw:emote', { id: 'wave' });
  assert.equal(emRes.ok, true);
  assert.equal(emRes.skipBroadcast, true);
  const selfSnap = eng.buildSnapshot(room, g1.id, Date.now());
  assert.equal(selfSnap.me.bub, 'wave', 'Sender must see own emote in me.bub');
  const otherSnap = eng.buildSnapshot(room, g0.id, Date.now());
  const g1EmRow = otherSnap.e.find((row) => row[0] === room.sw.eidOf[g1.id]);
  assert.ok(g1EmRow && g1EmRow[8] === 'wave', 'Other player must see emote in snapshot slot 9');

  // 5) Spin task (sw:submitSpin)
  const spinTask = g0.tasks.find((t) => t.type === 'spin');
  assert.ok(spinTask, 'Player should get a spin task in 4-task pool');
  const stSpin = SW_MAP_DESK.stations.find((s) => s.id === spinTask.stationId);
  g0.x = stSpin.x; g0.z = stSpin.z;
  assert.equal(eng.handleEvent(room, g0.id, 'sw:taskAction', { taskId: spinTask.id }).openSpin, true);
  assert.equal(eng.handleEvent(room, g0.id, 'sw:submitSpin', { taskId: spinTask.id, turns: 1, durationMs: 2500 }).ok, false);
  assert.equal(eng.handleEvent(room, g0.id, 'sw:submitSpin', { taskId: spinTask.id, turns: 3.1, durationMs: 2500 }).ok, true);
  assert.equal(spinTask.done, true);

  // 6) Reporting body with decal sets meeting.crimeSceneRef
  wolf.killCooldownUntil = 0; wolf.x = g1.x; wolf.z = g1.z;
  assert.equal(eng.handleEvent(room, wolf.id, 'sw:kill', {}).ok, true);
  const body = room.sw.bodies[0];
  body.decalRef = 'd:2';
  body.reportableAt = Date.now() - 10;
  g0.x = body.x; g0.z = body.z;
  assert.equal(eng.handleEvent(room, g0.id, 'sw:report', {}).ok, true);
  const ms = eng.sanitizeStateForPlayer(room, g0.id);
  assert.equal(ms.sw.meeting.crimeSceneRef, 'd:2');

  eng.destroyRoom(room);
});
