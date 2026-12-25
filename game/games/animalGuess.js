'use strict';

const { BaseGame } = require('../baseGame');
const { createAnimalGuessEngine } = require('../animalGuess/engine');
const { AG_LIMITS, createDefaultAGConfig } = require('../animalGuess/rules');

const ANIMAL_GUESS_EVENTS = [
  'ag:ask',
  'ag:answer',
  'ag:guess',
  'ag:skip',
];

class AnimalGuessGame extends BaseGame {
  constructor(onStateChange = () => {}, timersOverride = {}) {
    super({
      id: 'animal-guess',
      name: 'Đoán Con Vật',
      icon: '🦄',
      minPlayers: AG_LIMITS.MIN,
      maxPlayers: AG_LIMITS.MAX,
      description:
        'Kiểu Hedbanz 3D: mỗi người đeo 1 thẻ con vật (gồm cả thần thoại) trên đầu, hỏi Có/Không rồi đoán trên bảng giữa bàn (2–12 người).',
      events: ANIMAL_GUESS_EVENTS,
    });
    this.engine = createAnimalGuessEngine(onStateChange, timersOverride);
  }

  initRoom(room) {
    this.engine.initRoom(room);
    if (!room.agConfig) room.agConfig = createDefaultAGConfig();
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
      case 'ag:ask':
        return this.engine.handleAsk(room, playerId, payload);
      case 'ag:answer':
        return this.engine.handleAnswer(room, playerId, payload);
      case 'ag:guess':
        return this.engine.handleGuess(room, playerId, payload);
      case 'ag:skip':
        return this.engine.handleSkip(room, playerId);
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

module.exports = { AnimalGuessGame };
