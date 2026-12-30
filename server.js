'use strict';

const http = require('http');
const path = require('path');
const express = require('express');
const { Server } = require('socket.io');
const { createRoomManager } = require('./game/roomManager');
const { createServerGuard, extractClientIp } = require('./game/serverGuard');
const { PHASES } = require('./game/rules');
const { isValidEmoteId } = require('./game/avatars');

function generateRoomCode(existingRooms) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 50; attempt += 1) {
    let code = '';
    for (let i = 0; i < 5; i += 1) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!existingRooms.has(code)) return code;
  }
  return `R${Date.now().toString(36).toUpperCase().slice(-5)}`;
}

function createAppServer(options = {}) {
  const app = express();
  app.set('trust proxy', 1);
  const httpServer = http.createServer(app);
  const io = new Server(httpServer, {
    cors: { origin: '*' },
    maxHttpBufferSize: 64 * 1024,
  });

  const guard = createServerGuard(options.limits || {});
  const rooms = new Map();
  const socketMeta = new Map(); // socket.id -> { roomCode, playerId }

  app.use(
    '/vendor/three/addons',
    express.static(path.join(__dirname, 'node_modules', 'three', 'examples', 'jsm'), {
      maxAge: '7d',
    }),
  );
  app.use(
    '/vendor/three',
    express.static(path.join(__dirname, 'node_modules', 'three', 'build'), {
      maxAge: '7d',
    }),
  );
  app.use(
    '/assets',
    express.static(path.join(__dirname, 'public', 'assets'), {
      maxAge: '7d',
    }),
  );
  app.use(express.static(path.join(__dirname, 'public')));
  app.get('/health', (_req, res) => {
    let totalPlayers = 0;
    let connectedPlayers = 0;
    let activeGames = 0;
    for (const room of rooms.values()) {
      totalPlayers += room.players.length;
      for (const p of room.players) {
        if (p.connected) connectedPlayers += 1;
      }
      if (room.phase !== PHASES.LOBBY) activeGames += 1;
    }
    const mem = process.memoryUsage();
    res.json({
      ok: true,
      uptimeSec: Math.floor(process.uptime()),
      rooms: rooms.size,
      activeGames,
      maxRooms: guard.limits.maxRooms,
      players: totalPlayers,
      connectedPlayers,
      sockets: io.engine.clientsCount,
      memoryMB: {
        rss: Number((mem.rss / 1024 / 1024).toFixed(1)),
        heapUsed: Number((mem.heapUsed / 1024 / 1024).toFixed(1)),
        heapTotal: Number((mem.heapTotal / 1024 / 1024).toFixed(1)),
      },
    });
  });

  function broadcastRoom(room) {
    if (!room) return;
    for (const player of room.players) {
      if (!player.connected || !player.socketId) continue;
      const targetSocket = io.sockets.sockets.get(player.socketId);
      if (targetSocket) {
        targetSocket.emit('game:state', engine.sanitizeStateForPlayer(room, player.id));
      }
    }
  }

  function broadcastRealtime(room, buildSnapshot) {
    if (!room || typeof buildSnapshot !== 'function') return;
    for (const player of room.players) {
      if (!player.connected || !player.socketId) continue;
      const targetSocket = io.sockets.sockets.get(player.socketId);
      if (targetSocket) {
        const frame = buildSnapshot(player.id);
        if (frame) {
          targetSocket.volatile.emit('game:realtime', frame);
        }
      }
    }
  }

  const engine = createRoomManager(
    (room) => {
      broadcastRoom(room);
    },
    options.timersOverride,
    {
      onRealtimeTick: (room, buildSnapshot) => {
        broadcastRealtime(room, buildSnapshot);
      },
    },
  );

  function safeAck(cb, payload) {
    if (typeof cb === 'function') {
      cb(payload);
    }
  }

  function getContext(socket) {
    const meta = socketMeta.get(socket.id);
    if (!meta) return null;
    const room = rooms.get(meta.roomCode);
    if (!room) return null;
    return { room, playerId: meta.playerId };
  }

  function bindSocket(socket, roomCode, playerId) {
    socketMeta.set(socket.id, { roomCode, playerId });
  }

  function guardSocketAction(socket, eventName, cb) {
    if (!guard.allowEvent(socket.id)) {
      safeAck(cb, { ok: false, error: 'Thao tác quá nhanh. Vui lòng chậm lại một chút.' });
      return false;
    }
    if (guard.isChatEvent(eventName) && !guard.allowChat(socket.id)) {
      safeAck(cb, { ok: false, error: 'Bạn gửi tin nhắn quá nhanh. Vui lòng chờ vài giây.' });
      return false;
    }
    return true;
  }

  function runRoomAction(socket, cb, fn, eventName = '') {
    if (!guardSocketAction(socket, eventName, cb)) return;
    const ctx = getContext(socket);
    if (!ctx) {
      safeAck(cb, { ok: false, error: 'Phiên kết nối không còn hợp lệ. Vui lòng vào lại phòng.' });
      return;
    }
    const result = fn(ctx.room, ctx.playerId);
    if (result && result.ok && !result.skipBroadcast) {
      broadcastRoom(ctx.room);
    }
    safeAck(cb, result || { ok: true });
  }

  io.use((socket, next) => {
    const ip = extractClientIp(socket);
    if (!guard.canConnect(ip)) {
      return next(new Error('Quá nhiều kết nối từ cùng một mạng. Vui lòng đóng bớt tab và thử lại.'));
    }
    return next();
  });

  io.on('connection', (socket) => {
    const clientIp = extractClientIp(socket);
    if (!guard.registerConnection(socket.id, clientIp)) {
      socket.disconnect(true);
      return;
    }

    socket.on('room:create', (payload = {}, cb) => {
      if (!guardSocketAction(socket, 'room:create', cb)) return;
      if (rooms.size >= guard.limits.maxRooms) {
        safeAck(cb, { ok: false, error: 'Server hiện đã đạt giới hạn phòng. Vui lòng thử lại sau ít phút.' });
        return;
      }
      if (!guard.allowRoomCreate(clientIp)) {
        safeAck(cb, { ok: false, error: 'Bạn tạo phòng quá nhanh. Vui lòng chờ một phút rồi thử lại.' });
        return;
      }
      const code = generateRoomCode(rooms);
      const room = engine.createRoom(code);
      const result = engine.addPlayer(room, payload.name, socket.id);
      if (!result.ok) {
        safeAck(cb, result);
        return;
      }
      rooms.set(code, room);
      bindSocket(socket, code, result.player.id);
      broadcastRoom(room);
      safeAck(cb, {
        ok: true,
        roomCode: code,
        playerId: result.player.id,
        playerToken: result.player.token,
      });
    });

    socket.on('room:join', (payload = {}, cb) => {
      if (!guardSocketAction(socket, 'room:join', cb)) return;
      const code = String(payload.roomCode || '').trim().toUpperCase();
      if (!code) {
        safeAck(cb, { ok: false, error: 'Vui lòng nhập mã phòng.' });
        return;
      }
      const room = rooms.get(code);
      if (!room) {
        safeAck(cb, { ok: false, error: `Không tìm thấy phòng "${code}".` });
        return;
      }
      const result = engine.addPlayer(room, payload.name, socket.id);
      if (!result.ok) {
        safeAck(cb, result);
        return;
      }
      bindSocket(socket, code, result.player.id);
      broadcastRoom(room);
      safeAck(cb, {
        ok: true,
        roomCode: code,
        playerId: result.player.id,
        playerToken: result.player.token,
      });
    });

    socket.on('room:reconnect', (payload = {}, cb) => {
      if (!guardSocketAction(socket, 'room:reconnect', cb)) return;
      const code = String(payload.roomCode || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        safeAck(cb, { ok: false, error: 'Phòng không còn tồn tại.' });
        return;
      }
      const result = engine.reconnectPlayer(room, payload.playerToken, socket.id);
      if (!result.ok) {
        safeAck(cb, result);
        return;
      }
      bindSocket(socket, code, result.player.id);
      broadcastRoom(room);
      safeAck(cb, {
        ok: true,
        roomCode: code,
        playerId: result.player.id,
        playerToken: result.player.token,
      });
    });

    socket.on('room:leave', (_payload = {}, cb) => {
      if (!guardSocketAction(socket, 'room:leave', cb)) return;
      const ctx = getContext(socket);
      if (!ctx) {
        safeAck(cb, { ok: true });
        return;
      }
      const { room, playerId } = ctx;
      if (room.phase !== PHASES.LOBBY) {
        safeAck(cb, { ok: false, error: 'Không thể rời phòng khi ván đấu đang diễn ra.' });
        return;
      }
      const res = engine.removePlayerInLobby(room, playerId);
      if (!res.ok) {
        safeAck(cb, res);
        return;
      }
      socketMeta.delete(socket.id);
      if (room.players.length === 0) {
        engine.destroyRoom(room);
        rooms.delete(room.code);
      } else {
        broadcastRoom(room);
      }
      safeAck(cb, { ok: true });
    });

    socket.on('lobby:kick', (payload = {}, cb) => {
      if (!guardSocketAction(socket, 'lobby:kick', cb)) return;
      const ctx = getContext(socket);
      if (!ctx) {
        safeAck(cb, { ok: false, error: 'Chưa vào phòng.' });
        return;
      }
      const res = engine.kickPlayerInLobby(ctx.room, ctx.playerId, payload.targetPlayerId);
      if (!res.ok) {
        safeAck(cb, res);
        return;
      }
      const removed = res.removed;
      if (removed && removed.socketId) {
        socketMeta.delete(removed.socketId);
        const targetSock = io.sockets.sockets.get(removed.socketId);
        if (targetSock) {
          targetSock.emit('room:kicked', { message: 'Bạn đã bị chủ phòng mời ra khỏi phòng.' });
        }
      }
      broadcastRoom(ctx.room);
      safeAck(cb, { ok: true });
    });

    socket.on('lobby:selectGame', (payload = {}, cb) => {
      runRoomAction(
        socket,
        cb,
        (room, playerId) => engine.selectGame(room, playerId, payload.gameType),
        'lobby:selectGame',
      );
    });

    socket.on('lobby:setAvatar', (payload = {}, cb) => {
      runRoomAction(
        socket,
        cb,
        (room, playerId) => engine.setPlayerAvatar(room, playerId, payload.avatarId),
        'lobby:setAvatar',
      );
    });

    socket.on('lobby:setGodMode', (payload = {}, cb) => {
      runRoomAction(
        socket,
        cb,
        (room, playerId) => engine.setGodModeSpectate(room, playerId, payload.enabled),
        'lobby:setGodMode',
      );
    });

    socket.on('lobby:emote', (payload = {}, cb) => {
      if (!guardSocketAction(socket, 'lobby:emote', cb)) return;
      const ctx = getContext(socket);
      const canEmote = ctx && (ctx.room.phase === PHASES.LOBBY || ctx.room.gameType === 'coup');
      if (!canEmote) {
        safeAck(cb, { ok: false, error: 'Không thể gửi biểu cảm ở chế độ hiện tại.' });
        return;
      }
      const emoteId = payload && payload.emoteId;
      if (!isValidEmoteId(emoteId)) {
        safeAck(cb, { ok: false, error: 'Biểu cảm không hợp lệ.' });
        return;
      }
      const eventPayload = {
        playerId: ctx.playerId,
        emoteId,
        ts: Date.now(),
      };
      for (const player of ctx.room.players) {
        if (!player.connected || !player.socketId) continue;
        const targetSocket = io.sockets.sockets.get(player.socketId);
        if (targetSocket) {
          targetSocket.emit('lobby:emote', eventPayload);
        }
      }
      safeAck(cb, { ok: true });
    });

    socket.on('lobby:updateConfig', (payload = {}, cb) => {
      runRoomAction(
        socket,
        cb,
        (room, playerId) => engine.updateConfig(room, playerId, payload),
        'lobby:updateConfig',
      );
    });

    socket.on('game:start', (_payload = {}, cb) => {
      runRoomAction(
        socket,
        cb,
        (room, playerId) => engine.startGame(room, playerId),
        'game:start',
      );
    });

    socket.on('game:restart', (_payload = {}, cb) => {
      runRoomAction(
        socket,
        cb,
        (room, playerId) => engine.restartToLobby(room, playerId),
        'game:restart',
      );
    });

    socket.on('game:voteReturnLobby', (payload = {}, cb) => {
      runRoomAction(
        socket,
        cb,
        (room, playerId) => engine.voteReturnToLobby(room, playerId, payload.vote !== false),
        'game:voteReturnLobby',
      );
    });

    // Universal event channel for any registered or future board game
    socket.on('game:event', (payload = {}, cb) => {
      const innerEvent = payload && typeof payload.event === 'string' ? payload.event : 'game:event';
      runRoomAction(
        socket,
        cb,
        (room, playerId) => engine.handleGameEvent(room, playerId, payload.event, payload.payload || {}),
        innerEvent,
      );
    });

    // High-frequency unreliable/no-ack realtime channel (e.g. 3D movement inputs)
    socket.on('game:realtime', (payload = {}) => {
      if (!guard.allowRealtime(socket.id)) return;
      const ctx = getContext(socket);
      if (!ctx) return;
      engine.handleRealtimeInput(ctx.room, ctx.playerId, payload || {});
    });

    // Auto-bind all game-specific events declared by registered plugins
    for (const eventName of engine.getRegisteredEvents()) {
      socket.on(eventName, (payload = {}, cb) => {
        runRoomAction(
          socket,
          cb,
          (room, playerId) => engine.handleGameEvent(room, playerId, eventName, payload),
          eventName,
        );
      });
    }

    socket.on('disconnect', () => {
      guard.releaseConnection(socket.id);
      const meta = socketMeta.get(socket.id);
      if (!meta) return;
      socketMeta.delete(socket.id);
      const room = rooms.get(meta.roomCode);
      if (!room) return;
      const disconnected = engine.setDisconnected(room, socket.id);
      if (disconnected) {
        broadcastRoom(room);
      }
    });
  });

  // Periodic cleanup of completely abandoned rooms (all disconnected) and expired rate windows
  const emptyTimestamps = new Map();
  const cleanupInterval = setInterval(() => {
    const now = Date.now();
    guard.prune(now);
    for (const [code, room] of rooms.entries()) {
      const anyConnected = room.players.some((p) => p.connected);
      if (anyConnected) {
        emptyTimestamps.delete(code);
        continue;
      }
      if (!emptyTimestamps.has(code)) {
        emptyTimestamps.set(code, now);
        continue;
      }
      const idleMs = now - emptyTimestamps.get(code);
      const limitMs = room.phase === PHASES.LOBBY ? 5 * 60 * 1000 : 30 * 60 * 1000;
      if (idleMs > limitMs) {
        engine.destroyRoom(room);
        rooms.delete(code);
        emptyTimestamps.delete(code);
      }
    }
  }, 60 * 1000);
  cleanupInterval.unref();

  return {
    app,
    httpServer,
    io,
    rooms,
    engine,
    close: () =>
      new Promise((resolve) => {
        clearInterval(cleanupInterval);
        for (const room of rooms.values()) {
          engine.destroyRoom(room);
        }
        io.close(() => resolve());
      }),
  };
}

if (require.main === module) {
  const PORT = Number(process.env.PORT) || 3000;
  const { httpServer } = createAppServer();
  httpServer.listen(PORT, () => {
    console.log(`Coup Online server đang chạy tại http://localhost:${PORT}`);
  });
}

module.exports = { createAppServer };
