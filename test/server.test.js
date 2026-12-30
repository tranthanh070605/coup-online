'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createAppServer } = require('../server');
const { createServerGuard, extractClientIp } = require('../game/serverGuard');

function startTestServer(t, options = {}) {
  const srv = createAppServer(options);
  const sockets = new Set();

  t.after(async () => {
    for (const ws of sockets) {
      try {
        ws.close();
      } catch (_err) {
        // ignore close errors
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
        baseUrl: `http://127.0.0.1:${port}`,
        wsUrl: `ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`,
        trackWs: (ws) => {
          sockets.add(ws);
          return ws;
        },
      });
    });
  });
}

function connectSocketIo(ctx, headers = {}) {
  return new Promise((resolve, reject) => {
    const ws = ctx.trackWs(new WebSocket(ctx.wsUrl, { headers }));
    let settled = false;
    let nextAckId = 1;
    const pendingAcks = new Map();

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

    ws.addEventListener('close', (ev) => {
      clearTimeout(timer);
      for (const cb of pendingAcks.values()) {
        cb({ ok: false, error: 'Socket closed' });
      }
      pendingAcks.clear();
      if (!settled) {
        fail(new Error(`Socket closed before Socket.IO connect (code=${ev.code})`));
      }
    });

    ws.addEventListener('message', (ev) => {
      const msg = String(ev.data || '');
      if (msg.startsWith('0')) {
        // Engine.IO open -> send Socket.IO CONNECT
        ws.send('40');
        return;
      }
      if (msg === '2') {
        // Engine.IO ping -> pong
        ws.send('3');
        return;
      }
      if (msg.startsWith('40')) {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          resolve({
            ws,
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
            close: () =>
              new Promise((resClose) => {
                if (ws.readyState === WebSocket.CLOSED) {
                  resClose();
                  return;
                }
                ws.addEventListener('close', () => resClose(), { once: true });
                ws.close();
              }),
          });
        }
        return;
      }
      if (msg.startsWith('44')) {
        clearTimeout(timer);
        fail(new Error(`Socket.IO connect rejected: ${msg}`));
        return;
      }
      if (msg.startsWith('43')) {
        const match = /^43(\d+)(.*)$/.exec(msg);
        if (match) {
          const ackId = Number(match[1]);
          const cb = pendingAcks.get(ackId);
          if (cb) {
            pendingAcks.delete(ackId);
            const parsed = JSON.parse(match[2] || '[]');
            cb(parsed[0]);
          }
        }
      }
    });
  });
}

test('1. serverGuard unit: extractClientIp, connection cap, sliding windows & prune', () => {
  assert.equal(
    extractClientIp({ handshake: { headers: { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' }, address: '127.0.0.1' } }),
    '203.0.113.9',
  );
  assert.equal(
    extractClientIp({ handshake: { headers: {}, address: '::ffff:192.168.1.15' } }),
    '192.168.1.15',
  );

  const guard = createServerGuard({
    maxSocketsPerIp: 2,
    roomCreateMax: 2,
    roomCreateWindowMs: 1000,
    chatMax: 2,
    chatWindowMs: 1000,
    eventMax: 3,
    eventWindowMs: 1000,
  });

  assert.equal(guard.registerConnection('s1', '1.2.3.4'), true);
  assert.equal(guard.registerConnection('s2', '1.2.3.4'), true);
  assert.equal(guard.canConnect('1.2.3.4'), false);
  assert.equal(guard.registerConnection('s3', '1.2.3.4'), false);

  guard.releaseConnection('s1');
  assert.equal(guard.canConnect('1.2.3.4'), true);
  assert.equal(guard.registerConnection('s3', '1.2.3.4'), true);

  assert.equal(guard.allowRoomCreate('1.2.3.4', 1000), true);
  assert.equal(guard.allowRoomCreate('1.2.3.4', 1200), true);
  assert.equal(guard.allowRoomCreate('1.2.3.4', 1400), false);
  assert.equal(guard.allowRoomCreate('1.2.3.4', 2100), true);

  assert.equal(guard.isChatEvent('ww:chat'), true);
  assert.equal(guard.isChatEvent('game:start'), false);
  assert.equal(guard.allowChat('s2', 1000), true);
  assert.equal(guard.allowChat('s2', 1100), true);
  assert.equal(guard.allowChat('s2', 1200), false);

  assert.equal(guard.allowEvent('s2', 1000), true);
  assert.equal(guard.allowEvent('s2', 1050), true);
  assert.equal(guard.allowEvent('s2', 1100), true);
  assert.equal(guard.allowEvent('s2', 1150), false);

  guard.prune(5000);
  assert.equal(guard.allowRoomCreate('1.2.3.4', 5000), true);
});

test('2. GET /health returns room, player, socket and memory metrics accurately', async (t) => {
  const ctx = await startTestServer(t, { limits: { maxRooms: 25 } });

  const initialRes = await fetch(`${ctx.baseUrl}/health`);
  assert.equal(initialRes.status, 200);
  const initial = await initialRes.json();
  assert.equal(initial.ok, true);
  assert.equal(typeof initial.uptimeSec, 'number');
  assert.equal(initial.rooms, 0);
  assert.equal(initial.activeGames, 0);
  assert.equal(initial.maxRooms, 25);
  assert.equal(initial.players, 0);
  assert.equal(initial.connectedPlayers, 0);
  assert.equal(initial.sockets, 0);
  assert.ok(initial.memoryMB.rss > 0);
  assert.ok(initial.memoryMB.heapUsed > 0);
  assert.ok(initial.memoryMB.heapTotal > 0);

  const client = await connectSocketIo(ctx);
  const created = await client.emitAck('room:create', { name: 'HostA' });
  assert.equal(created.ok, true);

  const activeRes = await fetch(`${ctx.baseUrl}/health`);
  const active = await activeRes.json();
  assert.equal(active.rooms, 1);
  assert.equal(active.activeGames, 0);
  assert.equal(active.players, 1);
  assert.equal(active.connectedPlayers, 1);
  assert.equal(active.sockets, 1);

  await client.close();
  await new Promise((r) => setTimeout(r, 30));

  const afterDisc = await (await fetch(`${ctx.baseUrl}/health`)).json();
  assert.equal(afterDisc.rooms, 1);
  assert.equal(afterDisc.players, 1);
  assert.equal(afterDisc.connectedPlayers, 0);
  assert.equal(afterDisc.sockets, 0);
});

test('3. Live MAX_ROOMS cap rejects extra rooms once limit is reached', async (t) => {
  const ctx = await startTestServer(t, { limits: { maxRooms: 2, roomCreateMax: 10 } });
  const c1 = await connectSocketIo(ctx);
  const c2 = await connectSocketIo(ctx);
  const c3 = await connectSocketIo(ctx);

  assert.equal((await c1.emitAck('room:create', { name: 'P1' })).ok, true);
  assert.equal((await c2.emitAck('room:create', { name: 'P2' })).ok, true);

  const blocked = await c3.emitAck('room:create', { name: 'P3' });
  assert.equal(blocked.ok, false);
  assert.ok(blocked.error.includes('giới hạn phòng'));
  assert.equal(ctx.srv.rooms.size, 2);
});

test('4. Live rate limits enforce room:create and chat caps while allowing normal events', async (t) => {
  const ctx = await startTestServer(t, {
    limits: {
      maxRooms: 20,
      roomCreateMax: 2,
      roomCreateWindowMs: 60_000,
      chatMax: 2,
      chatWindowMs: 60_000,
      eventMax: 20,
      eventWindowMs: 60_000,
    },
  });

  const c1 = await connectSocketIo(ctx);
  assert.equal((await c1.emitAck('room:create', { name: 'P1' })).ok, true);

  const c2 = await connectSocketIo(ctx);
  const r2 = await c2.emitAck('room:create', { name: 'P2' });
  assert.equal(r2.ok, true);

  // c1 and c2 share localhost IP: 3rd room:create from same IP exceeds roomCreateMax=2
  const r3 = await c2.emitAck('room:create', { name: 'P3' });
  assert.equal(r3.ok, false);
  assert.ok(r3.error.includes('tạo phòng quá nhanh'));

  // Test chat rate limit via ww:chat and game:event
  const room = ctx.srv.rooms.get(r2.roomCode);
  assert.equal((await c2.emitAck('lobby:selectGame', { gameType: 'werewolf' })).ok, true);
  // Join another player & start? Or test chat validation directly before/after rate limit:
  // Even in LOBBY, ww:chat reaches guard first and then game handler; once chatMax=2 hits, guard blocks it!
  const chat1 = await c2.emitAck('ww:chat', { channel: 'village', text: 'hello 1' });
  assert.equal(chat1.ok, false); // blocked by game phase (LOBBY), NOT rate limit
  assert.ok(!chat1.error.includes('quá nhanh'));

  const chat2 = await c2.emitAck('game:event', { event: 'ww:chat', payload: { channel: 'village', text: 'hello 2' } });
  assert.equal(chat2.ok, false);
  assert.ok(!chat2.error.includes('quá nhanh'));

  const chat3 = await c2.emitAck('ww:chat', { channel: 'village', text: 'hello 3' });
  assert.equal(chat3.ok, false);
  assert.ok(chat3.error.includes('tin nhắn quá nhanh'));

  // Normal non-chat event still allowed (eventMax=20)
  const normalEv = await c2.emitAck('lobby:updateConfig', { playMode: 'online' });
  assert.equal(normalEv.ok, true);
  assert.ok(room);
});

test('5. Live maxSocketsPerIp blocks excess connections and releases slot on disconnect', async (t) => {
  const ctx = await startTestServer(t, { limits: { maxSocketsPerIp: 2 } });

  const s1 = await connectSocketIo(ctx);
  const s2 = await connectSocketIo(ctx);

  // 3rd connection from same IP must fail
  await assert.rejects(() => connectSocketIo(ctx), /rejected|closed|timeout|error/i);

  // Closing s1 (which never joined any room) must release its IP slot
  await s1.close();
  await new Promise((r) => setTimeout(r, 30));

  const s3 = await connectSocketIo(ctx);
  assert.equal(s3.ws.readyState, WebSocket.OPEN);
  await s2.close();
  await s3.close();
});

test('6. /assets serves 7-day cache header while /client.js stays uncached (max-age=0)', async (t) => {
  const ctx = await startTestServer(t);

  const assetRes = await fetch(`${ctx.baseUrl}/assets/coup/card-back.webp`);
  assert.equal(assetRes.status, 200);
  const assetCache = assetRes.headers.get('cache-control') || '';
  assert.ok(assetCache.includes('max-age=604800'), `Unexpected /assets cache-control: ${assetCache}`);
  await assetRes.arrayBuffer();

  const jsRes = await fetch(`${ctx.baseUrl}/client.js`);
  assert.equal(jsRes.status, 200);
  const jsCache = jsRes.headers.get('cache-control') || '';
  assert.ok(jsCache.includes('max-age=0'), `Unexpected /client.js cache-control: ${jsCache}`);
  await jsRes.text();
});

test('7. runRoomAction honors skipBroadcast: true without emitting extra game:state', async (t) => {
  const ctx = await startTestServer(t);
  const c1 = await connectSocketIo(ctx);
  const c2 = await connectSocketIo(ctx);

  let c1States = 0;
  let c2States = 0;
  const countStates = (ws, cb) => {
    ws.addEventListener('message', (ev) => {
      const msg = String(ev.data || '');
      if (msg.startsWith('42["game:state"')) cb();
    });
  };
  countStates(c1.ws, () => { c1States += 1; });
  countStates(c2.ws, () => { c2States += 1; });

  const created = await c1.emitAck('room:create', { name: 'Host' });
  assert.equal(created.ok, true);
  const joined = await c2.emitAck('room:join', { roomCode: created.roomCode, name: 'Guest' });
  assert.equal(joined.ok, true);

  const sel = await c1.emitAck('lobby:selectGame', { gameType: 'scribble-wolf' });
  assert.equal(sel.ok, true);
  await new Promise((r) => setTimeout(r, 50));

  const beforeC1 = c1States;
  const beforeC2 = c2States;
  assert.ok(beforeC1 >= 1 && beforeC2 >= 1, 'Expected initial game:state broadcasts');

  const fetchRes = await c1.emitAck('game:event', { event: 'sw:fetchImages', payload: { refs: ['i:deadbeef0000'] } });
  assert.equal(fetchRes.ok, true);
  assert.equal(fetchRes.skipBroadcast, true);
  assert.deepEqual(fetchRes.images, {});
  await new Promise((r) => setTimeout(r, 80));

  assert.equal(c1States, beforeC1, 'skipBroadcast must not broadcast game:state to caller');
  assert.equal(c2States, beforeC2, 'skipBroadcast must not broadcast game:state to other clients');

  await c1.close();
  await c2.close();
});
