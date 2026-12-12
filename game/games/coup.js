'use strict';

const { BaseGame } = require('../baseGame');
const { createGameEngine } = require('../engine');
const { PLAYER_LIMITS, getRecommendedCopies, getTotalDeckSize } = require('../rules');

const COUP_EVENTS = [
  'game:firstPlayerPick',
  'game:firstPlayerSkipResult',
  'game:action',
  'game:challenge',
  'game:block',
  'game:pass',
  'game:loseCard',
  'game:exchange',
  'game:examinePick',
  'game:examineDecide',
];

class CoupGame extends BaseGame {
  constructor(onStateChange = () => {}, timersOverride = {}) {
    super({
      id: 'coup',
      name: 'Coup',
      icon: '🃏',
      minPlayers: PLAYER_LIMITS.MIN,
      maxPlayers: PLAYER_LIMITS.MAX,
      description: 'Đấu trí nói dối, Phe phái & Thanh tra (2–8 người).',
      events: COUP_EVENTS,
    });
    this.engine = createGameEngine(onStateChange, timersOverride);
  }

  initRoom(room) {
    const template = this.engine.createRoom(room.code);
    room.config = template.config;
    room.deck = template.deck;
    room.treasury = template.treasury;
    room.currentTurnIndex = template.currentTurnIndex;
    room.firstPlayerChallenge = template.firstPlayerChallenge;
    room.pending = template.pending;
    room.winnerId = template.winnerId;
    room.fxEvents = template.fxEvents;
    room._fxSeq = template._fxSeq;
    room.timerEndsAt = template.timerEndsAt;
    room._timerHandle = template._timerHandle;
    room._stepSeq = template._stepSeq;
    room._continuation = template._continuation;
  }

  destroyRoom(room) {
    this.engine.destroyRoom(room);
  }

  syncConfigForPlayerCount(room) {
    if (room.config && !room.config.manualCopies) {
      room.config.copiesPerRole = getRecommendedCopies(room.players.length);
    }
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
      case 'game:firstPlayerPick':
        return this.engine.handleFirstPlayerPick(room, playerId, payload.number);
      case 'game:firstPlayerSkipResult':
        return this.engine.handleFirstPlayerSkipResult(room, playerId);
      case 'game:action':
        return this.engine.handleAction(room, playerId, payload.actionId, payload.targetId ?? null);
      case 'game:challenge':
        return this.engine.handleChallenge(room, playerId);
      case 'game:block':
        return this.engine.handleBlock(room, playerId, payload.blockRole);
      case 'game:pass':
        return this.engine.handlePass(room, playerId);
      case 'game:loseCard':
        return this.engine.handleLoseCard(room, playerId, payload.cardIndex);
      case 'game:exchange':
        return this.engine.handleExchange(room, playerId, payload.keptIndices);
      case 'game:examinePick':
        return this.engine.handleExaminePick(room, playerId, payload.cardIndex);
      case 'game:examineDecide':
        return this.engine.handleExamineDecide(
          room,
          playerId,
          payload.decision,
          payload.actorCardIndex ?? null,
        );
      default:
        return super.handleEvent(room, playerId, eventName, payload);
    }
  }

  sanitizeLobbyConfig(room) {
    const recommendedCopies = getRecommendedCopies(room.players.length);
    return {
      roleMode: room.config.roleMode,
      copiesPerRole: room.config.copiesPerRole,
      manualCopies: room.config.manualCopies,
      recommendedCopies,
      totalDeckSize: getTotalDeckSize(room.config.roleMode, room.config.copiesPerRole),
      reformation: room.config.reformation,
    };
  }

  sanitizeStateForPlayer(room, viewerPlayerId) {
    return {
      ...this.engine.sanitizeStateForPlayer(room, viewerPlayerId),
      gameType: this.id,
    };
  }
}

module.exports = { CoupGame };
