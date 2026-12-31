'use strict';

const { BaseGame } = require('../baseGame');
const { FMO_PHYSICS, FMO_EVENTS } = require('../figureMeOut/rules');
const { createFigureMeOutEngine } = require('../figureMeOut/engine');

class FigureMeOutGame extends BaseGame {
  constructor(onStateChange = () => {}, timersOverride = {}, onRealtimeTick = () => {}) {
    super({
      id: 'figure-me-out',
      name: 'Figure Me Out 3D',
      icon: '🔢',
      minPlayers: FMO_PHYSICS.MIN_PLAYERS,
      maxPlayers: FMO_PHYSICS.MAX_PLAYERS,
      description: 'FPS 3D đọc số trên trán đối thủ rồi gõ phím hạ gục — dùng ống nhòm, máy ảnh, khói & flashbang.',
      events: FMO_EVENTS.slice(),
    });
    this.engine = createFigureMeOutEngine(onStateChange, timersOverride, onRealtimeTick);
  }

  initRoom(room) {
    this.engine.initRoom(room);
  }

  destroyRoom(room) {
    this.engine.destroyRoom(room);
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

  handleEvent(room, playerId, eventName, payload) {
    return this.engine.handleEvent(room, playerId, eventName, payload);
  }

  handleRealtimeInput(room, playerId, payload) {
    return this.engine.handleRealtimeInput(room, playerId, payload);
  }

  sanitizeLobbyConfig(room) {
    return this.engine.sanitizeLobbyConfig(room);
  }

  sanitizeStateForPlayer(room, viewerPlayerId) {
    return this.engine.sanitizeStateForPlayer(room, viewerPlayerId);
  }
}

module.exports = { FigureMeOutGame };
