'use strict';

const crypto = require('crypto');
const { createGameRegistry } = require('./registry');
const { isValidAvatarId, pickDefaultAvatarId } = require('./avatars');
const { isGodModeEnabled, setGodModeSpectate } = require('./spectatorGodMode');

const GAME_TYPES = {
  COUP: 'coup',
  WEREWOLF: 'werewolf',
  SECRET_HITLER: 'secret-hitler',
  LOVE_LETTER: 'love-letter',
  EXPLODING_KITTENS: 'exploding-kittens',
  UNDERCOVER: 'undercover',
  CODENAMES: 'codenames',
  BANG: 'bang',
  BLOCADE: 'blocade',
  KING_OF_TOKYO: 'king-of-tokyo',
  DECEPTION: 'deception',
  PIGEON_AGENTS: 'pigeon-agents',
};

function createRoomManager(onStateChange = () => {}, timersOverride = {}, options = {}) {
  const registry = createGameRegistry(
    onStateChange,
    timersOverride,
    options.extraGames || [],
    options.onRealtimeTick || (() => {}),
  );
  const ROOM_MAX_PLAYERS = Math.max(12, ...registry.list().map((g) => g.maxPlayers));

  function syncAllConfigs(room) {
    for (const game of registry.list()) {
      game.syncConfigForPlayerCount(room);
    }
  }

  function createRoom(roomCode) {
    const room = {
      code: roomCode,
      hostId: null,
      phase: 'LOBBY',
      gameType: registry.getDefaultId(),
      godModeSpectate: true,
      players: [],
      logs: [],
    };
    for (const game of registry.list()) {
      game.initRoom(room);
    }
    return room;
  }

  function destroyRoom(room) {
    for (const game of registry.list()) {
      game.destroyRoom(room);
    }
  }

  function addPlayer(room, rawName, socketId, existingToken = null) {
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Ván đấu đang diễn ra, không thể vào phòng mới.' };
    }
    if (room.players.length >= ROOM_MAX_PLAYERS) {
      return { ok: false, error: `Phòng đã đủ tối đa ${ROOM_MAX_PLAYERS} người.` };
    }
    const name = String(rawName || '').trim().slice(0, 20);
    if (!name) {
      return { ok: false, error: 'Vui lòng nhập tên người chơi.' };
    }
    const duplicate = room.players.some((p) => p.name.toLowerCase() === name.toLowerCase());
    if (duplicate) {
      return { ok: false, error: 'Tên này đã có người dùng trong phòng.' };
    }

    const player = {
      id: crypto.randomUUID(),
      token: existingToken || crypto.randomUUID(),
      socketId,
      name,
      avatarId: pickDefaultAvatarId(room.players),
      coins: 0,
      faction: null,
      cards: [],
      alive: true,
      connected: true,
    };

    room.players.push(player);
    if (!room.hostId) {
      room.hostId = player.id;
    }
    syncAllConfigs(room);
    return { ok: true, player };
  }

  function reconnectPlayer(room, playerToken, socketId) {
    if (!playerToken) {
      return { ok: false, error: 'Thiếu token kết nối lại.' };
    }
    const player = room.players.find((p) => p.token === playerToken);
    if (!player) {
      return { ok: false, error: 'Không tìm thấy ghế của bạn trong phòng.' };
    }
    player.socketId = socketId;
    player.connected = true;
    return { ok: true, player };
  }

  function setDisconnected(room, socketId) {
    const player = room.players.find((p) => p.socketId === socketId);
    if (!player) return null;
    player.connected = false;
    return player;
  }

  function removePlayerInLobby(room, playerId) {
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Không thể rời ghế khi ván đang chạy.' };
    }
    const idx = room.players.findIndex((p) => p.id === playerId);
    if (idx === -1) {
      return { ok: false, error: 'Không tìm thấy người chơi.' };
    }
    const [removed] = room.players.splice(idx, 1);
    if (room.hostId === removed.id) {
      room.hostId = room.players.length > 0 ? room.players[0].id : null;
    }
    syncAllConfigs(room);
    return { ok: true, removed };
  }

  function kickPlayerInLobby(room, requesterId, targetPlayerId) {
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có quyền kick.' };
    }
    if (requesterId === targetPlayerId) {
      return { ok: false, error: 'Không thể tự kick chính mình.' };
    }
    return removePlayerInLobby(room, targetPlayerId);
  }

  function selectGame(room, requesterId, gameType) {
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Chỉ đổi game được khi đang ở sảnh chờ.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được chọn game.' };
    }
    if (!registry.has(gameType)) {
      return { ok: false, error: 'Loại game không hợp lệ.' };
    }
    room.gameType = gameType;
    registry.get(gameType).syncConfigForPlayerCount(room);
    return { ok: true };
  }

  function setPlayerAvatar(room, playerId, avatarId) {
    if (room.phase !== 'LOBBY') {
      return { ok: false, error: 'Chỉ đổi nhân vật được khi đang ở sảnh chờ.' };
    }
    if (!isValidAvatarId(avatarId)) {
      return { ok: false, error: 'Nhân vật không hợp lệ.' };
    }
    const player = room.players.find((p) => p.id === playerId);
    if (!player) {
      return { ok: false, error: 'Không tìm thấy người chơi.' };
    }
    player.avatarId = avatarId;
    return { ok: true, avatarId };
  }

  function setRoomGodMode(room, requesterId, enabled) {
    return setGodModeSpectate(room, requesterId, enabled);
  }

  function getActiveGame(room) {
    return registry.get(room.gameType) || registry.get(registry.getDefaultId());
  }

  function updateConfig(room, requesterId, patch = {}) {
    const game = getActiveGame(room);
    return game ? game.updateConfig(room, requesterId, patch) : { ok: false, error: 'Game không hợp lệ.' };
  }

  function startGame(room, requesterId) {
    const game = getActiveGame(room);
    return game ? game.startGame(room, requesterId) : { ok: false, error: 'Game không hợp lệ.' };
  }

  function restartToLobby(room, requesterId) {
    const game = getActiveGame(room);
    const res = game
      ? game.restartToLobby(room, requesterId)
      : { ok: false, error: 'Game không hợp lệ.' };
    if (res && res.ok) {
      syncAllConfigs(room);
    }
    return res;
  }

  function handleGameEvent(room, playerId, eventName, payload = {}) {
    const game = getActiveGame(room);
    if (!game) return { ok: false, error: 'Game không hợp lệ.' };
    return game.handleEvent(room, playerId, eventName, payload);
  }

  function handleRealtimeInput(room, playerId, payload = {}) {
    const game = getActiveGame(room);
    if (!game || typeof game.handleRealtimeInput !== 'function') return { ok: false };
    return game.handleRealtimeInput(room, playerId, payload);
  }

  function sanitizeStateForPlayer(room, viewerPlayerId) {
    const activeGame = getActiveGame(room);
    if (room.phase === 'LOBBY') {
      const lobbyConfigs = {};
      for (const game of registry.list()) {
        lobbyConfigs[game.id] = game.sanitizeLobbyConfig(room);
      }
      return {
        code: room.code,
        hostId: room.hostId,
        myPlayerId: viewerPlayerId,
        phase: 'LOBBY',
        gameType: activeGame ? activeGame.id : room.gameType,
        godModeSpectate: isGodModeEnabled(room),
        roomMaxPlayers: ROOM_MAX_PLAYERS,
        availableGames: registry.listMetadata(),
        lobbyConfigs,
        gameConfig: activeGame ? activeGame.sanitizeLobbyConfig(room) : {},
        config: lobbyConfigs.coup || null,
        wwConfig: lobbyConfigs.werewolf || null,
        shConfig: lobbyConfigs['secret-hitler'] || null,
        players: room.players.map((p) => ({
          id: p.id,
          name: p.name,
          avatarId: p.avatarId || 'bear',
          alive: p.alive,
          connected: p.connected,
          isHost: p.id === room.hostId,
          isSelf: p.id === viewerPlayerId,
        })),
        serverNow: Date.now(),
      };
    }

    return activeGame.sanitizeStateForPlayer(room, viewerPlayerId);
  }

  const coupPlugin = registry.get(GAME_TYPES.COUP);
  const wwPlugin = registry.get(GAME_TYPES.WEREWOLF);
  const shPlugin = registry.get(GAME_TYPES.SECRET_HITLER);

  return {
    ROOM_MAX_PLAYERS,
    GAME_TYPES,
    registry,
    coup: coupPlugin ? coupPlugin.engine : null,
    ww: wwPlugin ? wwPlugin.engine : null,
    sh: shPlugin ? shPlugin.engine : null,
    getRegisteredEvents: () => registry.getRegisteredEvents(),
    createRoom,
    destroyRoom,
    addPlayer,
    reconnectPlayer,
    setDisconnected,
    removePlayerInLobby,
    kickPlayerInLobby,
    setPlayerAvatar,
    setGodModeSpectate: setRoomGodMode,
    selectGame,
    updateConfig,
    startGame,
    restartToLobby,
    handleGameEvent,
    handleRealtimeInput,
    sanitizeStateForPlayer,
  };
}

module.exports = {
  GAME_TYPES,
  createRoomManager,
};
