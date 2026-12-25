'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const {
  isGodModeEnabled,
  canViewerUseGodMode,
  setGodModeSpectate,
} = require('../game/spectatorGodMode');
const { createRoomManager } = require('../game/roomManager');
const { PHASES } = require('../game/rules');
const { createAppServer } = require('../server');

function startTestServer(t) {
  const srv = createAppServer();
  const sockets = new Set();

  t.after(async () => {
    for (const ws of sockets) {
      try {
        ws.close();
      } catch (_err) {
        // ignore
      }
    }
    await srv.close();
    await new Promise((resolve) => srv.httpServer.close(() => resolve()));
  });

  return new Promise((resolve) => {
    srv.httpServer.listen(0, '127.0.0.1', () => {
      const { port } = srv.httpServer.address();
      resolve({
        srv,
        port,
        wsUrl: `ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`,
        trackWs: (ws) => {
          sockets.add(ws);
          return ws;
        },
      });
    });
  });
}

function connectSocketIo(ctx) {
  return new Promise((resolve, reject) => {
    const ws = ctx.trackWs(new WebSocket(ctx.wsUrl));
    let settled = false;
    let nextAckId = 1;
    const pendingAcks = new Map();
    const listeners = new Map();

    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    const timer = setTimeout(() => fail(new Error('Socket.IO connect timeout')), 4000);

    ws.addEventListener('error', (ev) => {
      clearTimeout(timer);
      fail(new Error(ev?.message || 'WebSocket connection error'));
    });

    ws.addEventListener('close', () => {
      clearTimeout(timer);
      for (const cb of pendingAcks.values()) cb({ ok: false, error: 'Socket closed' });
      pendingAcks.clear();
    });

    ws.addEventListener('message', (ev) => {
      const msg = String(ev.data || '');
      if (msg.startsWith('0')) {
        ws.send('40');
        return;
      }
      if (msg === '2') {
        ws.send('3');
        return;
      }
      if (msg.startsWith('40')) {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          resolve({
            on: (name, fn) => {
              if (!listeners.has(name)) listeners.set(name, []);
              listeners.get(name).push(fn);
            },
            emitAck: (eventName, payload = {}) =>
              new Promise((resAck, rejAck) => {
                const ackId = nextAckId++;
                const ackTimer = setTimeout(() => {
                  pendingAcks.delete(ackId);
                  rejAck(new Error(`Ack timeout for ${eventName}`));
                }, 4000);
                pendingAcks.set(ackId, (data) => {
                  clearTimeout(ackTimer);
                  resAck(data);
                });
                ws.send(`42${ackId}${JSON.stringify([eventName, payload])}`);
              }),
            waitForEvent: (name) =>
              new Promise((resEv, rejEv) => {
                const t = setTimeout(() => rejEv(new Error(`Event timeout: ${name}`)), 4000);
                if (!listeners.has(name)) listeners.set(name, []);
                const arr = listeners.get(name);
                const handler = (data) => {
                  clearTimeout(t);
                  const idx = arr.indexOf(handler);
                  if (idx !== -1) arr.splice(idx, 1);
                  resEv(data);
                };
                arr.push(handler);
              }),
            close: () =>
              new Promise((resClose) => {
                if (ws.readyState === WebSocket.CLOSED) return resClose();
                ws.addEventListener('close', () => resClose(), { once: true });
                ws.close();
              }),
          });
        }
        return;
      }
      if (msg.startsWith('43')) {
        const match = msg.match(/^43(\d+)(.*)$/);
        if (match) {
          const ackId = Number(match[1]);
          const cb = pendingAcks.get(ackId);
          if (cb) {
            pendingAcks.delete(ackId);
            const parsed = JSON.parse(match[2] || '[]');
            cb(parsed[0]);
          }
        }
        return;
      }
      if (msg.startsWith('42')) {
        const body = msg.slice(2);
        const parsed = JSON.parse(body);
        const [eventName, data] = parsed;
        const arr = listeners.get(eventName) || [];
        for (const fn of [...arr]) fn(data);
      }
    });
  });
}

test('spectatorGodMode helpers enforce host-only LOBBY toggle and strict anti-cheat visibility', () => {
  const room = {
    hostId: 'p1',
    phase: 'LOBBY',
    godModeSpectate: true,
    players: [
      { id: 'p1', alive: true },
      { id: 'p2', alive: false },
    ],
  };

  assert.equal(isGodModeEnabled(room), true);
  assert.equal(canViewerUseGodMode(room, 'p1'), false);
  assert.equal(canViewerUseGodMode(room, 'p2'), false); // Still LOBBY

  // Non-host cannot toggle
  assert.equal(setGodModeSpectate(room, 'p2', false).ok, false);
  // Invalid value rejected
  assert.equal(setGodModeSpectate(room, 'p1', 'yes').ok, false);
  // Host can toggle off in LOBBY
  assert.equal(setGodModeSpectate(room, 'p1', false).ok, true);
  assert.equal(isGodModeEnabled(room), false);

  room.phase = PHASES.WAITING_ACTION;
  assert.equal(setGodModeSpectate(room, 'p1', true).ok, false); // Locked outside LOBBY
  assert.equal(canViewerUseGodMode(room, 'p1'), false);
  assert.equal(canViewerUseGodMode(room, 'p2'), false); // Disabled

  room.godModeSpectate = true;
  assert.equal(canViewerUseGodMode(room, 'p1'), false); // Living player never gets God Mode
  assert.equal(canViewerUseGodMode(room, 'p2'), true); // Dead player with enabled flag gets God Mode
});

test('Coup sanitizeStateForPlayer preserves avatarId and enforces God Mode anti-cheat', (t) => {
  const engine = createRoomManager(() => {}, {
    FIRST_PLAYER_PICK: 10000,
    FIRST_PLAYER_RESULT: 10000,
    WAITING_ACTION: 10000,
    REACTION_CHALLENGE: 10000,
    REACTION_BLOCK: 10000,
    RESOLVE_CARD: 10000,
  });
  const room = engine.createRoom('C3D01');
  t.after(() => engine.destroyRoom(room));

  const a = engine.addPlayer(room, 'Alice', 's1').player;
  const b = engine.addPlayer(room, 'Bob', 's2').player;
  const c = engine.addPlayer(room, 'Charlie', 's3').player;

  assert.equal(engine.setPlayerAvatar(room, a.id, 'capybara').ok, true);
  assert.equal(engine.setPlayerAvatar(room, b.id, 'fox').ok, true);
  assert.equal(engine.setPlayerAvatar(room, c.id, 'penguin').ok, true);

  assert.equal(engine.startGame(room, a.id).ok, true);
  room.phase = PHASES.RESOLVE_EXCHANGE;
  room.pending = {
    type: 'ACTION',
    actionId: 'EXCHANGE_AMBASSADOR',
    actorId: a.id,
    exchange: {
      playerId: a.id,
      keepCount: 2,
      pool: ['DUKE', 'CAPTAIN', 'ASSASSIN', 'CONTESSA'],
    },
    examine: {
      actorId: a.id,
      targetId: b.id,
      targetCardIndex: 0,
      examinedRole: 'CONTESSA',
    },
  };

  a.cards = [{ role: 'DUKE', revealed: false }, { role: 'CAPTAIN', revealed: false }];
  a.alive = true;
  b.cards = [{ role: 'CONTESSA', revealed: false }, { role: 'ASSASSIN', revealed: false }];
  b.alive = true;
  c.cards = [{ role: 'DUKE', revealed: true }, { role: 'AMBASSADOR', revealed: true }];
  c.alive = false;

  // Living player B MUST NOT see A's hidden cards or exchange pool
  const viewB = engine.sanitizeStateForPlayer(room, b.id);
  assert.equal(viewB.isGodMode, false);
  const aSeenByB = viewB.players.find((p) => p.id === a.id);
  assert.equal(aSeenByB.avatarId, 'capybara');
  assert.equal(aSeenByB.cards[0].role, null);
  assert.equal(aSeenByB.cards[1].role, null);
  assert.equal(viewB.pending.exchange.pool, null);
  assert.equal(viewB.pending.examine.examinedRole, null);

  // Dead player C with godModeSpectate = true SEES hidden cards (still revealed: false) & exchange pool
  const viewCOn = engine.sanitizeStateForPlayer(room, c.id);
  assert.equal(viewCOn.isGodMode, true);
  assert.equal(viewCOn.godModeSpectate, true);
  const aSeenByC = viewCOn.players.find((p) => p.id === a.id);
  assert.equal(aSeenByC.avatarId, 'capybara');
  assert.equal(aSeenByC.cards[0].role, 'DUKE');
  assert.equal(aSeenByC.cards[0].revealed, false);
  assert.equal(aSeenByC.cards[1].role, 'CAPTAIN');
  assert.deepEqual(viewCOn.pending.exchange.pool, ['DUKE', 'CAPTAIN', 'ASSASSIN', 'CONTESSA']);

  // Dead player C also sees examine.examinedRole during RESOLVE_EXAMINE_DECIDE
  room.phase = PHASES.RESOLVE_EXAMINE_DECIDE;
  const viewCExam = engine.sanitizeStateForPlayer(room, c.id);
  assert.equal(viewCExam.pending.examine.examinedRole, 'CONTESSA');
  const viewBExam = engine.sanitizeStateForPlayer(room, b.id);
  assert.equal(viewBExam.pending.examine.examinedRole, null);

  // Dead player C when godModeSpectate = false sees NOTHING hidden
  room.godModeSpectate = false;
  room.phase = PHASES.RESOLVE_EXCHANGE;
  const viewCOff = engine.sanitizeStateForPlayer(room, c.id);
  assert.equal(viewCOff.isGodMode, false);
  assert.equal(viewCOff.godModeSpectate, false);
  const aSeenByCOff = viewCOff.players.find((p) => p.id === a.id);
  assert.equal(aSeenByCOff.cards[0].role, null);
  assert.equal(viewCOff.pending.exchange.pool, null);
});

test('Socket.IO lobby:setGodMode and in-game Coup lobby:emote work end-to-end', async (t) => {
  const ctx = await startTestServer(t);
  const c1 = await connectSocketIo(ctx);
  const c2 = await connectSocketIo(ctx);

  const created = await c1.emitAck('room:create', { name: 'Host' });
  assert.equal(created.ok, true);
  const joined = await c2.emitAck('room:join', { name: 'Guest', roomCode: created.roomCode });
  assert.equal(joined.ok, true);

  // Non-host cannot change God Mode
  const denied = await c2.emitAck('lobby:setGodMode', { enabled: false });
  assert.equal(denied.ok, false);

  // Host toggles God Mode off then back on
  const offStateP = c2.waitForEvent('game:state');
  const offRes = await c1.emitAck('lobby:setGodMode', { enabled: false });
  assert.equal(offRes.ok, true);
  assert.equal((await offStateP).godModeSpectate, false);

  const onStateP = c2.waitForEvent('game:state');
  const onRes = await c1.emitAck('lobby:setGodMode', { enabled: true });
  assert.equal(onRes.ok, true);
  assert.equal((await onStateP).godModeSpectate, true);

  // Start Coup match
  const started = await c1.emitAck('game:start', {});
  assert.equal(started.ok, true);

  // Emote works inside Coup match
  const em1 = c1.waitForEvent('lobby:emote');
  const em2 = c2.waitForEvent('lobby:emote');
  const emRes = await c2.emitAck('lobby:emote', { emoteId: 'fire' });
  assert.equal(emRes.ok, true);
  const [ev1, ev2] = await Promise.all([em1, em2]);
  assert.equal(ev1.playerId, joined.playerId);
  assert.equal(ev1.emoteId, 'fire');
  assert.equal(ev2.emoteId, 'fire');

  // Invalid emote still rejected
  assert.equal((await c1.emitAck('lobby:emote', { emoteId: 'bad_emote' })).ok, false);

  // Avatar change remains locked outside LOBBY
  assert.equal((await c1.emitAck('lobby:setAvatar', { avatarId: 'fox' })).ok, false);

  await c1.close();
  await c2.close();
});

test('frontend CoupAudio & Coup3D API contracts and WebGL fallback safety', async () => {
  const audioCode = fs.readFileSync(path.join(__dirname, '..', 'public', 'games', 'coupAudio.js'), 'utf8');
  const audioBox = { window: {} };
  vm.runInNewContext(audioCode, audioBox);
  const audio = audioBox.window.CoupAudio;
  assert.ok(audio);
  assert.equal(audio.isMuted(), false);
  assert.equal(audio.toggleMute(), true);
  assert.equal(audio.setMuted(false), false);
  // All SFX methods must be safe no-ops without AudioContext
  audio.playCardDeal();
  audio.playCardFlip();
  audio.playCoinClink(3);
  audio.playTurnStart();
  audio.playActionDeclare();
  audio.playChallenge();
  audio.playBlock();
  audio.playCoupImpact();
  audio.playAssassinate();
  audio.playChallengeWin();
  audio.playChallengeFail();
  audio.playVictory();

  // Coup3D fallback when Lobby3D scene is unavailable
  const c3dCode = fs.readFileSync(path.join(__dirname, '..', 'public', 'games', 'coup3d.js'), 'utf8');
  let fallbackCalled = false;
  const c3dBox = {
    window: { Lobby3D: null },
    document: { createElement: () => ({ className: '', innerHTML: '', appendChild() {}, classList: { add() {} } }) },
    setTimeout: () => 1,
    clearTimeout: () => {},
  };
  vm.runInNewContext(c3dCode, c3dBox);
  const c3d = c3dBox.window.Coup3D;
  assert.ok(c3d);
  c3d.init({
    canvasWrap: {},
    onFallback: () => {
      fallbackCalled = true;
    },
  });
  const ok = await c3d.activate();
  assert.equal(ok, false);
  assert.equal(fallbackCalled, true);
  c3d.deactivate();
});

test('public/index.html contains all Coup 3D, God Mode, and preserved Coup 2D DOM anchors', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const requiredIds = [
    // Shared God Mode lobby controls
    'lobby-godmode-block',
    'cfg-godmode-group',
    'cfg-godmode-summary',
    // Coup 3D stage & controls
    'coup3d-stage',
    'coup3d-canvas-wrap',
    'coup3d-seat-overlay',
    'coup3d-focus-bar',
    'coup3d-focus-name',
    'btn-coup3d-clear-focus',
    'coup3d-god-banner',
    'coup3d-toast-layer',
    'btn-coup-cam-mode',
    'btn-coup-zoom-out',
    'btn-coup-zoom-in',
    'btn-coup-toggle-audio',
    'btn-coup-toggle-3d',
    'btn-coup-toggle-tray',
    'coup3d-emote-dock',
    'coup3d-emote-bar',
    'btn-coup-emote',
    // Preserved Coup 2D anchors
    'view-game',
    'coup-arena',
    'coup-seats-layer',
    'coup-center-hub',
    'coup-center-stage',
    'coup-self-seat',
    'coup-fx-layer',
    'self-cards',
    'btn-coup-toggle-fx',
  ];
  for (const id of requiredIds) {
    assert.ok(html.includes(`id="${id}"`), `Missing id="${id}" in public/index.html`);
  }
  assert.ok(html.includes('/games/coup3d.css'));
  assert.ok(html.includes('/games/coupAudio.js'));
  assert.ok(html.includes('/games/coup3d.js'));
});
