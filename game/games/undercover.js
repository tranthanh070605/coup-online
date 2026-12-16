'use strict';

const { BaseGame } = require('../baseGame');
const { createUndercoverEngine } = require('../undercover/engine');
const { UC_LIMITS, createDefaultUCConfig } = require('../undercover/rules');

const UNDERCOVER_EVENTS = [
  'uc:ready',
  'uc:skipReveal',
  'uc:submitClue',
  'uc:vote',
  'uc:hostFinishVote',
  'uc:detectiveTriggerGuess',
  'uc:detectiveGuess',
  'uc:detectiveJudge',
  'uc:chat',
  'uc:react',
];

class UndercoverGame extends BaseGame {
  constructor(onStateChange = () => {}, timersOverride = {}) {
    super({
      id: 'undercover',
      name: 'Ai Là Gián Điệp',
      icon: '🕵️',
      minPlayers: UC_LIMITS.MIN,
      maxPlayers: UC_LIMITS.MAX,
      description: 'Đoán từ khóa qua mô tả chat 45s cùng Gián điệp & Thám tử (2 chế độ: Trường từ vựng / Từ khóa trắng, 3–10 người).',
      events: UNDERCOVER_EVENTS,
    });
    this.engine = createUndercoverEngine(onStateChange, timersOverride);
  }

  initRoom(room) {
    room.ucConfig = createDefaultUCConfig();
    room.uc = null;
    if (!(room.ucUsedPairs instanceof Set)) {
      room.ucUsedPairs = new Set();
    }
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
      case 'uc:ready':
        return this.engine.handleReady(room, playerId);
      case 'uc:skipReveal':
        return this.engine.handleSkipReveal(room, playerId);
      case 'uc:submitClue':
        return this.engine.handleSubmitClue(room, playerId, payload.text);
      case 'uc:vote':
        return this.engine.handleVote(room, playerId, payload);
      case 'uc:hostFinishVote':
        return this.engine.handleHostFinishVote(room, playerId);
      case 'uc:detectiveTriggerGuess':
        return this.engine.handleDetectiveTriggerGuess(room, playerId);
      case 'uc:detectiveGuess':
        return this.engine.handleDetectiveGuess(room, playerId, payload.guess);
      case 'uc:detectiveJudge':
        return this.engine.handleDetectiveJudge(room, playerId, payload.approve);
      case 'uc:chat':
        return this.engine.handleChat(room, playerId, payload);
      case 'uc:react':
        return this.engine.handleReaction(room, playerId, payload.targetId, payload.reaction);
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

module.exports = { UndercoverGame };
