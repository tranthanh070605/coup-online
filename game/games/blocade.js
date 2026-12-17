'use strict';

const { BaseGame } = require('../baseGame');
const { createBlocadeEngine } = require('../blocade/engine');
const { BL_LIMITS, createDefaultBLConfig } = require('../blocade/rules');

const BLOCADE_EVENTS = [
  'bl:move',
  'bl:placeWall',
  'bl:usePowerup',
  'bl:cancelPowerup',
  'bl:chat',
  'bl:react',
];

class BlocadeGame extends BaseGame {
  constructor(onStateChange = () => {}, timersOverride = {}) {
    super({
      id: 'blocade',
      name: 'Chặn Đường (Blocade)',
      icon: '🧱',
      minPlayers: BL_LIMITS.MIN,
      maxPlayers: BL_LIMITS.MAX,
      description:
        'Đua đường & đặt tường chặn đối thủ với 7 bản đồ theo sĩ số (Vuông 2–4p • Ngũ/Lục/Thất/Bát giác 5–8p), chướng ngại vật công bằng & 6 vật phẩm chức năng.',
      events: BLOCADE_EVENTS,
    });
    this.engine = createBlocadeEngine(onStateChange, timersOverride);
  }

  initRoom(room) {
    room.blConfig = createDefaultBLConfig();
    room.bl = null;
  }

  destroyRoom(room) {
    this.engine.destroyRoom(room);
  }

  syncConfigForPlayerCount(room) {
    this.engine.syncConfigForPlayerCount(room);
  }

  updateConfig(room, requesterId, patch) {
    return this.engine.updateConfig(room, requesterId, patch);
  }

  startGame(room, requesterId) {
    return this.engine.startGame(room, requesterId);
  }

  restartToLobby(room, requesterId) {
    return this.engine.restartToLobby(room, requesterId);
  }

  handleEvent(room, playerId, eventName, payload = {}) {
    switch (eventName) {
      case 'bl:move':
        return this.engine.handleMove(room, playerId, payload);
      case 'bl:placeWall':
        return this.engine.handlePlaceWall(room, playerId, payload);
      case 'bl:usePowerup':
        return this.engine.handleUsePowerup(room, playerId, payload);
      case 'bl:cancelPowerup':
        return this.engine.handleCancelPowerup(room, playerId);
      case 'bl:chat':
        return this.engine.handleChat(room, playerId, payload);
      case 'bl:react':
        return this.engine.handleReaction(room, playerId, payload);
      default:
        return super.handleEvent(room, playerId, eventName, payload);
    }
  }

  sanitizeLobbyConfig(room) {
    return this.engine.buildLobbyConfigView(room);
  }

  sanitizeStateForPlayer(room, viewerPlayerId) {
    return this.engine.sanitizeStateForPlayer(room, viewerPlayerId);
  }
}

module.exports = { BlocadeGame };
