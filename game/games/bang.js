'use strict';

const { BaseGame } = require('../baseGame');
const { createBangEngine } = require('../bang/engine');
const { BANG_LIMITS, createDefaultBangConfig } = require('../bang/rules');

const BANG_EVENTS = [
  'bang:pickCharacter',
  'bang:drawChoice',
  'bang:playCard',
  'bang:react',
  'bang:discard',
  'bang:endTurn',
  'bang:sidHeal',
  'bang:houseExchange',
  'bang:chat',
  'bang:seatReact',
];

class BangGame extends BaseGame {
  constructor(onStateChange = () => {}, timersOverride = {}) {
    super({
      id: 'bang',
      name: 'BANG!',
      icon: '🤠',
      minPlayers: BANG_LIMITS.MIN,
      maxPlayers: BANG_LIMITS.MAX,
      description: 'Đấu súng Miền Tây 4 phe • 80 lá bài • 16 nhân vật & chế độ Luật Nhà (4–7 người).',
      events: BANG_EVENTS,
    });
    this.engine = createBangEngine(onStateChange, timersOverride);
  }

  initRoom(room) {
    room.bangConfig = createDefaultBangConfig();
    room.bang = null;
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
      case 'bang:pickCharacter':
        return this.engine.handlePickCharacter(room, playerId, payload.characterId);
      case 'bang:drawChoice':
        return this.engine.handleDrawChoice(room, playerId, payload);
      case 'bang:playCard':
        return this.engine.handlePlayCard(room, playerId, payload);
      case 'bang:react':
        return this.engine.handleReact(room, playerId, payload);
      case 'bang:discard':
        return this.engine.handleDiscard(room, playerId, payload);
      case 'bang:endTurn':
        return this.engine.handleEndTurn(room, playerId);
      case 'bang:sidHeal':
        return this.engine.handleSidHeal(room, playerId, payload);
      case 'bang:houseExchange':
        return this.engine.handleHouseExchange(room, playerId, payload);
      case 'bang:chat':
        return this.engine.handleChat(room, playerId, payload.text);
      case 'bang:seatReact':
        return this.engine.handleSeatReact(room, playerId, payload.targetId, payload.reaction);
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

module.exports = { BangGame, BANG_EVENTS };
