'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const {
  AVATARS,
  AVATAR_IDS,
  LOBBY_EMOTES,
  LOBBY_EMOTE_IDS,
  isValidAvatarId,
  isValidEmoteId,
  pickDefaultAvatarId,
} = require('../game/avatars');
const { createRoomManager } = require('../game/roomManager');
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

test('avatars catalog has 12 unique avatars and 6 unique emotes', () => {
  assert.equal(AVATARS.length, 12);
  assert.equal(new Set(AVATAR_IDS).size, 12);
  assert.equal(LOBBY_EMOTES.length, 6);
  assert.equal(new Set(LOBBY_EMOTE_IDS).size, 6);

  assert.equal(isValidAvatarId('bear'), true);
  assert.equal(isValidAvatarId('capybara'), true);
  assert.equal(isValidAvatarId('dragon'), false);
  assert.equal(isValidEmoteId('wave'), true);
  assert.equal(isValidEmoteId('dance'), false);

  // Pick unused first, then wrap safely when all 12 are taken
  const players = [];
  for (let i = 0; i < 12; i += 1) {
    const id = pickDefaultAvatarId(players);
    assert.equal(players.some((p) => p.avatarId === id), false);
    players.push({ avatarId: id });
  }
  const wrapped = pickDefaultAvatarId(players);
  assert.equal(isValidAvatarId(wrapped), true);
});

test('roomManager assigns avatars, allows duplicate switches in LOBBY, and sanitizes avatarId', () => {
  const engine = createRoomManager();
  const room = engine.createRoom('ABCDE');

  const added = [];
  for (let i = 1; i <= 12; i += 1) {
    const res = engine.addPlayer(room, `Player${i}`, `sock-${i}`);
    assert.equal(res.ok, true);
    added.push(res.player);
  }
  // All 12 initial avatars should be unique
  assert.equal(new Set(added.map((p) => p.avatarId)).size, 12);

  // Player 2 can switch to Player 1's avatar freely (duplicates allowed)
  const targetAvatar = added[0].avatarId;
  const sw = engine.setPlayerAvatar(room, added[1].id, targetAvatar);
  assert.equal(sw.ok, true);
  assert.equal(sw.avatarId, targetAvatar);

  // Reject invalid avatar ID
  const bad = engine.setPlayerAvatar(room, added[1].id, 'unicorn');
  assert.equal(bad.ok, false);

  // Sanitized lobby state exposes avatarId
  const snap = engine.sanitizeStateForPlayer(room, added[0].id);
  assert.equal(snap.players[0].avatarId, targetAvatar);
  assert.equal(snap.players[1].avatarId, targetAvatar);

  // Reject avatar switch outside LOBBY
  room.phase = 'ACTION';
  const locked = engine.setPlayerAvatar(room, added[0].id, 'fox');
  assert.equal(locked.ok, false);

  engine.destroyRoom(room);
});

test('Socket.IO lobby:setAvatar and lobby:emote broadcast to all players in room', async (t) => {
  const ctx = await startTestServer(t);
  const c1 = await connectSocketIo(ctx);
  const c2 = await connectSocketIo(ctx);

  const created = await c1.emitAck('room:create', { name: 'Host' });
  assert.equal(created.ok, true);

  const joined = await c2.emitAck('room:join', { name: 'Guest', roomCode: created.roomCode });
  assert.equal(joined.ok, true);

  const statePromise = c1.waitForEvent('game:state');
  const avatarRes = await c2.emitAck('lobby:setAvatar', { avatarId: 'capybara' });
  assert.equal(avatarRes.ok, true);
  const updatedState = await statePromise;
  const guest = updatedState.players.find((p) => p.id === joined.playerId);
  assert.equal(guest.avatarId, 'capybara');

  const emoteP1 = c1.waitForEvent('lobby:emote');
  const emoteP2 = c2.waitForEvent('lobby:emote');
  const emoteRes = await c2.emitAck('lobby:emote', { emoteId: 'wave' });
  assert.equal(emoteRes.ok, true);
  const [ev1, ev2] = await Promise.all([emoteP1, emoteP2]);
  assert.equal(ev1.playerId, joined.playerId);
  assert.equal(ev1.emoteId, 'wave');
  assert.equal(ev2.playerId, joined.playerId);
  assert.equal(ev2.emoteId, 'wave');

  const badEmote = await c1.emitAck('lobby:emote', { emoteId: 'invalid' });
  assert.equal(badEmote.ok, false);

  await c1.close();
  await c2.close();
});

test('frontend room3dCatalog matches backend avatars and emotes 1:1', () => {
  const code = fs.readFileSync(path.join(__dirname, '..', 'public', 'games', 'room3dCatalog.js'), 'utf8');
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox);
  const catalog = sandbox.window.Room3DCatalog;
  assert.ok(catalog);
  assert.deepEqual(Array.from(catalog.listAvatars(), (a) => a.id), AVATAR_IDS);
  assert.deepEqual(Array.from(catalog.listEmotes(), (e) => e.id), LOBBY_EMOTE_IDS);
});

test('public/index.html preserves all 12 game lobby config IDs and new 3D lobby anchors', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const requiredIds = [
    'view-lobby',
    'lobby-room-code',
    'btn-copy-code',
    'btn-leave-lobby',
    'lobby-player-count',
    'lobby-player-max',
    'lobby-min-hint',
    'lobby-player-list',
    'lobby-host-badge',
    'cfg-gametype-group',
    'lobby-card-preview-strip',
    'btn-start-game',
    'btn-open-cards-lobby',
    'btn-open-video-lobby',
    'btn-open-rules-lobby',
    'lobby-config-coup',
    'lobby-config-werewolf',
    'lobby-config-secret-hitler',
    'lobby-config-love-letter',
    'lobby-config-exploding-kittens',
    'lobby-config-undercover',
    'lobby-config-codenames',
    'lobby-config-bang',
    'lobby-config-blocade',
    'lobby-config-king-of-tokyo',
    'lobby-config-deception',
    'lobby-config-pigeon-agents',
    'lobby3d-canvas-wrap',
    'lobby3d-seat-overlay',
    'lobby3d-avatar-grid',
    'lobby3d-emote-bar',
    'btn-l3d-toggle-cam',
    'btn-l3d-zoom-in',
    'btn-l3d-zoom-out',
  ];
  for (const id of requiredIds) {
    assert.ok(html.includes(`id="${id}"`), `Missing id="${id}" in public/index.html`);
  }
});
