'use strict';

const { BaseGame } = require('../baseGame');
const { createWerewolfEngine } = require('../werewolf/engine');
const { WW_LIMITS, createDefaultWWConfig } = require('../werewolf/rules');

const WEREWOLF_EVENTS = [
  'ww:skipReveal',
  'ww:wolfVote',
  'ww:nightAction',
  'ww:toggleStopDiscussion',
  'ww:hostStartVote',
  'ww:dayVote',
  'ww:mayorReveal',
  'ww:hunterShoot',
  'ww:chat',
  'ww:react',
];

class WerewolfGame extends BaseGame {
  constructor(onStateChange = () => {}, timersOverride = {}) {
    super({
      id: 'werewolf',
      name: 'Ma Sói',
      icon: '🐺',
      minPlayers: WW_LIMITS.MIN,
      maxPlayers: WW_LIMITS.MAX,
      description: 'Quản trò tự động, 23 nhân vật, 3 gói gợi ý & chat 4 kênh (5–10 người).',
      events: WEREWOLF_EVENTS,
    });
    this.engine = createWerewolfEngine(onStateChange, timersOverride);
  }

  initRoom(room) {
    room.wwConfig = createDefaultWWConfig(5);
    room.ww = null;
  }

  destroyRoom(room) {
    this.engine.destroyRoom(room);
  }

  syncConfigForPlayerCount(room) {
    this.engine.syncRecommendedConfig(room);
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
      case 'ww:skipReveal':
        return this.engine.handleSkipReveal(room, playerId);
      case 'ww:wolfVote':
        return this.engine.handleWolfVote(
          room,
          playerId,
          payload.targetId ?? null,
          Boolean(payload.lock),
          Array.isArray(payload.targetIds) ? payload.targetIds : null,
        );
      case 'ww:nightAction':
        return this.engine.handleNightAction(room, playerId, payload);
      case 'ww:toggleStopDiscussion':
        return this.engine.handleToggleStopDiscussion(room, playerId);
      case 'ww:hostStartVote':
        return this.engine.handleHostStartVote(room, playerId);
      case 'ww:dayVote':
        return this.engine.handleDayVote(
          room,
          playerId,
          payload.targetId ?? null,
          payload.lock !== undefined ? Boolean(payload.lock) : true,
        );
      case 'ww:mayorReveal':
        return this.engine.handleMayorReveal(room, playerId);
      case 'ww:hunterShoot':
        return this.engine.handleHunterShoot(room, playerId, payload.targetId);
      case 'ww:chat':
        return this.engine.handleChat(room, playerId, payload.channel, payload.text);
      case 'ww:react':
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

module.exports = { WerewolfGame };
