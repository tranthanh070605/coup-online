'use strict';

const { BaseGame } = require('../baseGame');
const { createExplodingKittensEngine } = require('../explodingKittens/engine');
const { EK_LIMITS, createDefaultEKConfig } = require('../explodingKittens/rules');

const EXPLODING_KITTENS_EVENTS = [
  'ek:firstPlayerPick',
  'ek:skipFirstPlayerResult',
  'ek:playCard',
  'ek:drawCard',
  'ek:playNope',
  'ek:passNope',
  'ek:playNow',
  'ek:defuse',
  'ek:implodingInsert',
  'ek:resolveAction',
  'ek:chat',
  'ek:react',
];

class ExplodingKittensGame extends BaseGame {
  constructor(onStateChange = () => {}, timersOverride = {}) {
    super({
      id: 'exploding-kittens',
      name: 'Mèo Nổ',
      icon: '💣',
      minPlayers: EK_LIMITS.MIN,
      maxPlayers: EK_LIMITS.MAX,
      description: 'Bộ gốc + đủ 7 bản mở rộng với đề xuất trộn theo sĩ số (2–10 người).',
      events: EXPLODING_KITTENS_EVENTS,
    });
    this.engine = createExplodingKittensEngine(onStateChange, timersOverride);
  }

  initRoom(room) {
    room.ekConfig = createDefaultEKConfig();
    room.ek = null;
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
      case 'ek:firstPlayerPick':
        return this.engine.handleFirstPlayerPick(room, playerId, payload.number);
      case 'ek:skipFirstPlayerResult':
        return this.engine.handleSkipFirstPlayerResult(room, playerId);
      case 'ek:playCard':
        return this.engine.handlePlayCard(room, playerId, payload);
      case 'ek:drawCard':
        return this.engine.handleDrawCard(room, playerId);
      case 'ek:playNope':
        return this.engine.handlePlayNope(room, playerId, payload);
      case 'ek:passNope':
        return this.engine.handlePassNope(room, playerId);
      case 'ek:playNow':
        return this.engine.handlePlayNow(room, playerId, payload);
      case 'ek:defuse':
        return this.engine.handleDefuse(room, playerId, payload);
      case 'ek:implodingInsert':
        return this.engine.handleImplodingInsert(room, playerId, payload);
      case 'ek:resolveAction':
        return this.engine.handleResolveAction(room, playerId, payload);
      case 'ek:chat':
        return this.engine.handleChat(room, playerId, payload.text);
      case 'ek:react':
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

module.exports = { ExplodingKittensGame };
