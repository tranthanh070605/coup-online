'use strict';

const { BaseGame } = require('../baseGame');
const { createCodenamesEngine } = require('../codenames/engine');
const { CN_LIMITS, createDefaultCNConfig } = require('../codenames/rules');

const CODENAMES_EVENTS = [
  'cn:pickSeat',
  'cn:randomizeTeams',
  'cn:giveClue',
  'cn:markCard',
  'cn:revealCard',
  'cn:endTurn',
  'cn:chat',
  'cn:react',
];

class CodenamesGame extends BaseGame {
  constructor(onStateChange = () => {}, timersOverride = {}) {
    super({
      id: 'codenames',
      name: 'Codenames Anh–Việt',
      icon: '🔤',
      minPlayers: CN_LIMITS.MIN,
      maxPlayers: CN_LIMITS.MAX,
      description:
        'Đấu trí liên tưởng từ vựng Oxford 3000 Anh–Việt (Song ngữ, Trộn 50/50, Toàn Việt) cùng phát âm & ôn tập từ mới (4–8 người).',
      events: CODENAMES_EVENTS,
    });
    this.engine = createCodenamesEngine(onStateChange, timersOverride);
  }

  initRoom(room) {
    room.cnConfig = createDefaultCNConfig();
    room.cn = null;
    if (!(room.cnUsedWords instanceof Set)) {
      room.cnUsedWords = new Set();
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
      case 'cn:pickSeat':
        return this.engine.handlePickSeat(room, playerId, payload);
      case 'cn:randomizeTeams':
        return this.engine.handleRandomizeTeams(room, playerId);
      case 'cn:giveClue':
        return this.engine.handleGiveClue(room, playerId, payload);
      case 'cn:markCard':
        return this.engine.handleMarkCard(room, playerId, payload);
      case 'cn:revealCard':
        return this.engine.handleRevealCard(room, playerId, payload);
      case 'cn:endTurn':
        return this.engine.handleEndTurn(room, playerId);
      case 'cn:chat':
        return this.engine.handleChat(room, playerId, payload);
      case 'cn:react':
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

module.exports = { CodenamesGame };
