'use strict';

/**
 * Resolve positive integer configuration from env vars or defaults.
 */
function resolvePositiveInt(envVal, fallback) {
  const n = Number(envVal);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

const DEFAULT_LIMITS = {
  maxRooms: resolvePositiveInt(process.env.MAX_ROOMS, 100),
  maxSocketsPerIp: resolvePositiveInt(process.env.MAX_SOCKETS_PER_IP, 30),
  roomCreateMax: resolvePositiveInt(process.env.ROOM_CREATE_MAX, 6),
  roomCreateWindowMs: resolvePositiveInt(process.env.ROOM_CREATE_WINDOW_MS, 60_000),
  chatMax: resolvePositiveInt(process.env.CHAT_RATE_MAX, 10),
  chatWindowMs: resolvePositiveInt(process.env.CHAT_RATE_WINDOW_MS, 10_000),
  eventMax: resolvePositiveInt(process.env.EVENT_RATE_MAX, 40),
  eventWindowMs: resolvePositiveInt(process.env.EVENT_RATE_WINDOW_MS, 5_000),
  realtimeMax: resolvePositiveInt(process.env.REALTIME_RATE_MAX, 45),
  realtimeWindowMs: resolvePositiveInt(process.env.REALTIME_RATE_WINDOW_MS, 1_000),
};

/**
 * Extract normalized client IP from a Socket.IO handshake (supports reverse proxies).
 */
function extractClientIp(socket) {
  const xff = socket && socket.handshake && socket.handshake.headers
    ? socket.handshake.headers['x-forwarded-for']
    : null;
  let raw = '';
  if (typeof xff === 'string' && xff.trim()) {
    raw = xff.split(',')[0].trim();
  } else if (Array.isArray(xff) && xff.length > 0) {
    raw = String(xff[0]).split(',')[0].trim();
  } else if (socket && socket.handshake && socket.handshake.address) {
    raw = String(socket.handshake.address).trim();
  }
  if (!raw) return 'unknown';
  return raw.startsWith('::ffff:') ? raw.slice(7) : raw;
}

/**
 * Create an in-memory connection & rate-limit guard for Socket.IO servers.
 */
function createServerGuard(overrides = {}) {
  const limits = {
    maxRooms: resolvePositiveInt(overrides.maxRooms, DEFAULT_LIMITS.maxRooms),
    maxSocketsPerIp: resolvePositiveInt(overrides.maxSocketsPerIp, DEFAULT_LIMITS.maxSocketsPerIp),
    roomCreateMax: resolvePositiveInt(overrides.roomCreateMax, DEFAULT_LIMITS.roomCreateMax),
    roomCreateWindowMs: resolvePositiveInt(overrides.roomCreateWindowMs, DEFAULT_LIMITS.roomCreateWindowMs),
    chatMax: resolvePositiveInt(overrides.chatMax, DEFAULT_LIMITS.chatMax),
    chatWindowMs: resolvePositiveInt(overrides.chatWindowMs, DEFAULT_LIMITS.chatWindowMs),
    eventMax: resolvePositiveInt(overrides.eventMax, DEFAULT_LIMITS.eventMax),
    eventWindowMs: resolvePositiveInt(overrides.eventWindowMs, DEFAULT_LIMITS.eventWindowMs),
    realtimeMax: resolvePositiveInt(overrides.realtimeMax, DEFAULT_LIMITS.realtimeMax),
    realtimeWindowMs: resolvePositiveInt(overrides.realtimeWindowMs, DEFAULT_LIMITS.realtimeWindowMs),
  };

  const ipSocketCount = new Map(); // ip -> count
  const socketIp = new Map(); // socketId -> ip
  const roomCreateHits = new Map(); // ip -> number[]
  const eventHits = new Map(); // socketId -> number[]
  const realtimeHits = new Map(); // socketId -> number[]
  const chatHits = new Map(); // socketId -> number[]

  function consumeWindow(map, key, max, windowMs, now = Date.now()) {
    if (!key) return false;
    const cutoff = now - windowMs;
    const prev = map.get(key);
    const active = prev ? prev.filter((ts) => ts > cutoff) : [];
    if (active.length >= max) {
      map.set(key, active);
      return false;
    }
    active.push(now);
    map.set(key, active);
    return true;
  }

  function pruneWindowMap(map, windowMs, now) {
    const cutoff = now - windowMs;
    for (const [key, list] of map.entries()) {
      const active = list.filter((ts) => ts > cutoff);
      if (active.length === 0) {
        map.delete(key);
      } else {
        map.set(key, active);
      }
    }
  }

  function canConnect(ip) {
    const count = ipSocketCount.get(ip) || 0;
    return count < limits.maxSocketsPerIp;
  }

  function registerConnection(socketId, ip) {
    if (!socketId || !ip || !canConnect(ip)) return false;
    ipSocketCount.set(ip, (ipSocketCount.get(ip) || 0) + 1);
    socketIp.set(socketId, ip);
    return true;
  }

  function releaseConnection(socketId) {
    const ip = socketIp.get(socketId);
    if (ip) {
      socketIp.delete(socketId);
      const next = (ipSocketCount.get(ip) || 0) - 1;
      if (next <= 0) {
        ipSocketCount.delete(ip);
      } else {
        ipSocketCount.set(ip, next);
      }
    }
    eventHits.delete(socketId);
    realtimeHits.delete(socketId);
    chatHits.delete(socketId);
  }

  function allowRoomCreate(ip, now = Date.now()) {
    return consumeWindow(roomCreateHits, ip, limits.roomCreateMax, limits.roomCreateWindowMs, now);
  }

  function allowEvent(socketId, now = Date.now()) {
    return consumeWindow(eventHits, socketId, limits.eventMax, limits.eventWindowMs, now);
  }

  function allowRealtime(socketId, now = Date.now()) {
    return consumeWindow(realtimeHits, socketId, limits.realtimeMax, limits.realtimeWindowMs, now);
  }

  function allowChat(socketId, now = Date.now()) {
    return consumeWindow(chatHits, socketId, limits.chatMax, limits.chatWindowMs, now);
  }

  function isChatEvent(eventName) {
    return typeof eventName === 'string' && eventName.endsWith(':chat');
  }

  function prune(now = Date.now()) {
    pruneWindowMap(roomCreateHits, limits.roomCreateWindowMs, now);
    pruneWindowMap(eventHits, limits.eventWindowMs, now);
    pruneWindowMap(realtimeHits, limits.realtimeWindowMs, now);
    pruneWindowMap(chatHits, limits.chatWindowMs, now);
  }

  function getStats() {
    return { trackedIps: ipSocketCount.size };
  }

  return {
    limits,
    canConnect,
    registerConnection,
    releaseConnection,
    allowRoomCreate,
    allowEvent,
    allowRealtime,
    allowChat,
    isChatEvent,
    prune,
    getStats,
  };
}

module.exports = {
  DEFAULT_LIMITS,
  extractClientIp,
  createServerGuard,
};
