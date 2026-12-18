'use strict';

const { BaseGame } = require('../baseGame');
const { createKotEngine } = require('../kingOfTokyo/engine');
const { KOT_LIMITS } = require('../kingOfTokyo/rules');

const KOT_EVENTS = [
  'kot:firstPlayerPick',
  'kot:firstPlayerSkip',
  'kot:pickMonster',
  'kot:roll',
  'kot:toggleKeep',
  'kot:modifyDie',
  'kot:confirmRoll',
  'kot:selectTarget',
  'kot:yieldDecision',
  'kot:buyCard',
  'kot:sweepShop',
  'kot:useKeep',
  'kot:endTurn',
  'kot:chat',
  'kot:seatReact',
];

class KingOfTokyoGame extends BaseGame {
  constructor(onStateChange = () => {}, timersOverride = {}) {
    super({
      id: 'king-of-tokyo',
      name: 'King of Tokyo',
      icon: '🦖',
      minPlayers: KOT_LIMITS.MIN,
      maxPlayers: KOT_LIMITS.MAX,
      description: 'Đại chiến Quái thú tranh giành Tokyo • Cân bằng tự động 4–8 người • Chế độ Sinh tồn & Hồi sinh Đua điểm.',
      events: KOT_EVENTS,
    });
    this.engine = createKotEngine(onStateChange, timersOverride);
  }

  initRoom(room) {
    this.engine.initRoom(room);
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
      case 'kot:firstPlayerPick':
        return this.engine.handleFirstPlayerPick(room, playerId, payload.number);
      case 'kot:firstPlayerSkip':
        return this.engine.handleFirstPlayerSkip(room, playerId);
      case 'kot:pickMonster':
        return this.engine.handlePickMonster(room, playerId, payload);
      case 'kot:roll':
        return this.engine.handleRoll(room, playerId);
      case 'kot:toggleKeep':
        return this.engine.handleToggleKeep(room, playerId, payload);
      case 'kot:modifyDie':
        return this.engine.handleModifyDie(room, playerId, payload);
      case 'kot:confirmRoll':
        return this.engine.handleConfirmRoll(room, playerId);
      case 'kot:selectTarget':
        return this.engine.handleSelectTarget(room, playerId, payload);
      case 'kot:yieldDecision':
        return this.engine.handleYieldDecision(room, playerId, payload);
      case 'kot:buyCard':
        return this.engine.handleBuyCard(room, playerId, payload);
      case 'kot:sweepShop':
        return this.engine.handleSweepShop(room, playerId);
      case 'kot:useKeep':
        return this.engine.handleUseKeep(room, playerId, payload);
      case 'kot:endTurn':
        return this.engine.handleEndTurn(room, playerId);
      case 'kot:chat':
        return this.engine.handleChat(room, playerId, payload.text);
      case 'kot:seatReact':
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

module.exports = { KingOfTokyoGame, KOT_EVENTS };
