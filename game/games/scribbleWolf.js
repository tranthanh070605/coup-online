'use strict';

const crypto = require('node:crypto');
const { BaseGame } = require('../baseGame');
const { SW_LIMITS } = require('../scribbleWolf/rules');
const { createScribbleWolfEngine } = require('../scribbleWolf/engine');

class ScribbleWolfGame extends BaseGame {
  constructor(onStateChange = () => {}, timersOverride = {}, onRealtimeTick = () => {}) {
    super({
      id: 'scribble-wolf',
      name: 'Sói Vẽ Bậy — Scribble Wolf',
      icon: '🖍️',
      minPlayers: SW_LIMITS.MIN_PLAYERS,
      maxPlayers: SW_LIMITS.MAX_PLAYERS,
      description: 'Suy luận xã hội 2.5D trên mặt bàn thu nhỏ: tự vẽ avatar, Sói vẽ nhái hóa trang (Họa Bì), nạn nhân vẽ lời trăn trối mực đỏ, chat viết tay & nhảy nhẹ!',
      events: [
        'sw:submitDrawing',
        'sw:keepAvatar',
        'sw:fetchImages',
        'sw:startSkinDraw',
        'sw:cancelSkinDraw',
        'sw:toggleDisguise',
        'sw:kill',
        'sw:report',
        'sw:emergency',
        'sw:sabotage',
        'sw:taskAction',
        'sw:submitTrace',
        'sw:chat',
        'sw:emote',
        'sw:vote',
        'sw:hostHideImage',
        'sw:endPractice',
      ],
    });
    this.engine = createScribbleWolfEngine(onStateChange, timersOverride, onRealtimeTick);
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

  // Expose helper for deterministic tests
  getEngine() {
    return this.engine;
  }
}

module.exports = { ScribbleWolfGame, crypto };
