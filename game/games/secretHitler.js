'use strict';

const { BaseGame } = require('../baseGame');
const { createSecretHitlerEngine } = require('../secretHitler/engine');
const { SH_LIMITS, createDefaultSHConfig } = require('../secretHitler/rules');

const SECRET_HITLER_EVENTS = [
  'sh:skipReveal',
  'sh:firstPresidentPick',
  'sh:skipFirstPresidentResult',
  'sh:nominate',
  'sh:vote',
  'sh:skipVoteResult',
  'sh:presidentDiscard',
  'sh:chancellorEnact',
  'sh:chancellorVeto',
  'sh:presidentVetoDecision',
  'sh:execAction',
  'sh:execDone',
  'sh:chat',
  'sh:react',
];

class SecretHitlerGame extends BaseGame {
  constructor(onStateChange = () => {}, timersOverride = {}) {
    super({
      id: 'secret-hitler',
      name: 'Secret Hitler',
      icon: '🦅',
      minPlayers: SH_LIMITS.MIN,
      maxPlayers: SH_LIMITS.MAX,
      description: 'Đấu trí ẩn vai chính trị, 2 bảng chính sách & bầu cử (5–10 người).',
      events: SECRET_HITLER_EVENTS,
    });
    this.engine = createSecretHitlerEngine(onStateChange, timersOverride);
  }

  initRoom(room) {
    room.shConfig = createDefaultSHConfig();
    room.sh = null;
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

  handleEvent(room, playerId, eventName, payload = {}) {
    switch (eventName) {
      case 'sh:skipReveal':
        return this.engine.handleSkipReveal(room, playerId);
      case 'sh:firstPresidentPick':
        return this.engine.handleFirstPresidentPick(room, playerId, payload.number);
      case 'sh:skipFirstPresidentResult':
        return this.engine.handleSkipFirstPresidentResult(room, playerId);
      case 'sh:nominate':
        return this.engine.handleNominate(room, playerId, payload.targetId);
      case 'sh:vote':
        return this.engine.handleVote(room, playerId, payload.choice);
      case 'sh:skipVoteResult':
        return this.engine.handleSkipVoteResult(room, playerId);
      case 'sh:presidentDiscard':
        return this.engine.handlePresidentDiscard(room, playerId, payload.cardIndex);
      case 'sh:chancellorEnact':
        return this.engine.handleChancellorEnact(room, playerId, payload.cardIndex);
      case 'sh:chancellorVeto':
        return this.engine.handleChancellorVeto(room, playerId);
      case 'sh:presidentVetoDecision':
        return this.engine.handlePresidentVetoDecision(room, playerId, Boolean(payload.approve));
      case 'sh:execAction':
        return this.engine.handleExecAction(room, playerId, payload.targetId);
      case 'sh:execDone':
        return this.engine.handleExecDone(room, playerId);
      case 'sh:chat':
        return this.engine.handleChat(room, playerId, payload.channel, payload.text);
      case 'sh:react':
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

module.exports = { SecretHitlerGame };
