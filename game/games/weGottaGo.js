'use strict';

const { BaseGame } = require('../baseGame');
const { WGG_PHYSICS } = require('../weGottaGo/rules');
const { createWeGottaGoEngine } = require('../weGottaGo/engine');

class WeGottaGoGame extends BaseGame {
  constructor(onStateChange = () => {}, timersOverride = {}, onRealtimeTick = () => {}) {
    super({
      id: 'we-gotta-go',
      name: 'We Gotta Go 3D',
      icon: '🚽',
      minPlayers: WGG_PHYSICS.MIN_PLAYERS,
      maxPlayers: WGG_PHYSICS.MAX_PLAYERS,
      description: 'Co-op sinh tồn kinh dị hài 3D: vượt 3 khu Biệt Thự → Hầm Mộ → Poothulu, căn Perfect Fart, cứu đồng đội cục phân và nâng cấp ở Trạm Xăng!',
      events: [
        'wgg:selectSlot',
        'wgg:grab',
        'wgg:use',
        'wgg:throw',
        'wgg:fartStart',
        'wgg:fartRelease',
        'wgg:kick',
        'wgg:poke',
        'wgg:interact',
        'wgg:pullFinger',
        'wgg:ghostSpook',
        'wgg:emote',
        'wgg:buy',
        'wgg:shopReady',
        'wgg:hostEndGame',
      ],
    });
    this.engine = createWeGottaGoEngine(onStateChange, timersOverride, onRealtimeTick);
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

module.exports = { WeGottaGoGame };
