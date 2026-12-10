'use strict';

const http = require('http');
const path = require('path');
const express = require('express');
const { Server } = require('socket.io');
const { createGameEngine } = require('./game/engine');
const { PHASES } = require('./game/rules');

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
  const httpServer = http.createServer(app);
  const io = new Server(httpServer, {
    cors: { origin: '*' },
  });

  app.use(express.static(path.join(__dirname, 'public')));
  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  const rooms = new Map();
  const socketMeta = new Map(); // socket.id -> { roomCode, playerId }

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

  const engine = createGameEngine((room) => {
    broadcastRoom(room);
  }, options.timersOverride);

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

  function runRoomAction(socket, cb, fn) {
    const ctx = getContext(socket);
    if (!ctx) {
      safeAck(cb, { ok: false, error: 'Phiên kết nối không còn hợp lệ. Vui lòng vào lại phòng.' });
      return;
    }
    const result = fn(ctx.room, ctx.playerId);
    if (result && result.ok) {
      broadcastRoom(ctx.room);
    }
    safeAck(cb, result || { ok: true });
  }

  io.on('connection', (socket) => {
    socket.on('room:create', (payload = {}, cb) => {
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

    socket.on('lobby:updateConfig', (payload = {}, cb) => {
      runRoomAction(socket, cb, (room, playerId) => engine.updateConfig(room, playerId, payload));
    });

    socket.on('game:start', (_payload = {}, cb) => {
      runRoomAction(socket, cb, (room, playerId) => engine.startGame(room, playerId));
    });

    socket.on('game:restart', (_payload = {}, cb) => {
      runRoomAction(socket, cb, (room, playerId) => engine.restartToLobby(room, playerId));
    });

    socket.on('game:action', (payload = {}, cb) => {
      runRoomAction(socket, cb, (room, playerId) =>
        engine.handleAction(room, playerId, payload.actionId, payload.targetId ?? null),
      );
    });

    socket.on('game:challenge', (_payload = {}, cb) => {
      runRoomAction(socket, cb, (room, playerId) => engine.handleChallenge(room, playerId));
    });

    socket.on('game:block', (payload = {}, cb) => {
      runRoomAction(socket, cb, (room, playerId) =>
        engine.handleBlock(room, playerId, payload.blockRole),
      );
    });

    socket.on('game:pass', (_payload = {}, cb) => {
      runRoomAction(socket, cb, (room, playerId) => engine.handlePass(room, playerId));
    });

    socket.on('game:loseCard', (payload = {}, cb) => {
      runRoomAction(socket, cb, (room, playerId) =>
        engine.handleLoseCard(room, playerId, payload.cardIndex),
      );
    });

    socket.on('game:exchange', (payload = {}, cb) => {
      runRoomAction(socket, cb, (room, playerId) =>
        engine.handleExchange(room, playerId, payload.keptIndices),
      );
    });

    socket.on('game:examinePick', (payload = {}, cb) => {
      runRoomAction(socket, cb, (room, playerId) =>
        engine.handleExaminePick(room, playerId, payload.cardIndex),
      );
    });

    socket.on('game:examineDecide', (payload = {}, cb) => {
      runRoomAction(socket, cb, (room, playerId) =>
        engine.handleExamineDecide(room, playerId, payload.decision, payload.actorCardIndex ?? null),
      );
    });

    socket.on('disconnect', () => {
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

  // Periodic cleanup of completely abandoned rooms (all disconnected)
  const emptyTimestamps = new Map();
  const cleanupInterval = setInterval(() => {
    const now = Date.now();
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
