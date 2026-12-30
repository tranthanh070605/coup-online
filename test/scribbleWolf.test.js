'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { SW_PHASES, SW_LIMITS } = require('../game/scribbleWolf/rules');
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
    assert.equal(
      Shared.isPointInsideAnyBlocker(p.x, p.z, Shared.SW_LIMITS.PLAYER_RADIUS - 0.02, Shared.SW_MAP_DESK),
      false,
      `Bot ${id} inside blocker`,
    );
  }
  assert.equal(anyMoved, true, 'Bots should patrol and move after 30 ticks');

  // Snapshot vision culling + zero playerId leaks
  room.sw.players.p1.x = -10.5;
  room.sw.players.p1.z = -2.0;
  room.sw.players.bot_1.x = -10.5;
  room.sw.players.bot_1.z = -8.5; // blocked by comb
  room.sw.players.bot_2.x = 15.0;
  room.sw.players.bot_2.z = 8.0; // outside radius
  room.sw.players.bot_3.x = -9.0;
  room.sw.players.bot_3.z = -2.0; // visible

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
