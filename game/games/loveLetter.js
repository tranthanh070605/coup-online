'use strict';

const { BaseGame } = require('../baseGame');
const { createLoveLetterEngine } = require('../loveLetter/engine');
const { LL_LIMITS, createDefaultLLConfig } = require('../loveLetter/rules');

const LOVE_LETTER_EVENTS = [
  'll:firstPlayerPick',
  'll:skipFirstPlayerResult',
  'll:playCard',
  'll:resolveAction',
  'll:nextRound',
  'll:chat',
  'll:react',
];

class LoveLetterGame extends BaseGame {
  constructor(onStateChange = () => {}, timersOverride = {}) {
    super({
      id: 'love-letter',
      name: 'Love Letter',
      icon: '💌',
      minPlayers: LL_LIMITS.MIN,
      maxPlayers: LL_LIMITS.MAX,
      description: 'Đấu trí lá bài hoàng gia 16/32 lá gửi thư Công Chúa (2–8 người).',
      events: LOVE_LETTER_EVENTS,
    });
    this.engine = createLoveLetterEngine(onStateChange, timersOverride);
  }

  initRoom(room) {
    room.llConfig = createDefaultLLConfig();
    room.ll = null;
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
      case 'll:firstPlayerPick':
        return this.engine.handleFirstPlayerPick(room, playerId, payload.number);
      case 'll:skipFirstPlayerResult':
        return this.engine.handleSkipFirstPlayerResult(room, playerId);
      case 'll:playCard':
        return this.engine.handlePlayCard(room, playerId, payload);
      case 'll:resolveAction':
        return this.engine.handleResolveAction(room, playerId, payload);
      case 'll:nextRound':
        return this.engine.handleNextRound(room, playerId);
      case 'll:chat':
        return this.engine.handleChat(room, playerId, payload.text);
      case 'll:react':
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

module.exports = { LoveLetterGame };
