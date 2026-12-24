'use strict';

const { BaseGame } = require('../baseGame');
const { PA_PHYSICS } = require('../pigeonAgents/rules');
const { createPigeonAgentsEngine } = require('../pigeonAgents/engine');

class PigeonAgentsGame extends BaseGame {
  constructor(onStateChange = () => {}, timersOverride = {}, onRealtimeTick = () => {}) {
    super({
      id: 'pigeon-agents',
      name: 'Pigeon Agents 3D',
      icon: '🕊️',
      minPlayers: PA_PHYSICS.MIN_PLAYERS,
      maxPlayers: PA_PHYSICS.MAX_PLAYERS,
      description: 'Điệp viên bồ câu 3D trà trộn vào đàn chim AI, ăn bánh vụn hồi thể lực bay và hạ đối thủ.',
      events: ['pa:pickWeapon', 'pa:shoot', 'pa:eat', 'pa:useItem', 'pa:reload', 'pa:chat', 'pa:hostEndGame'],
    });
    this.engine = createPigeonAgentsEngine(onStateChange, timersOverride, onRealtimeTick);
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

module.exports = { PigeonAgentsGame };
