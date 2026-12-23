'use strict';

const { BaseGame } = require('../baseGame');
const { createDeceptionEngine } = require('../deception/engine');
const { DC_LIMITS, createDefaultDCConfig } = require('../deception/rules');

const DECEPTION_EVENTS = [
  'dc:ready',
  'dc:skipReveal',
  'dc:murderPick',
  'dc:cleverPick',
  'dc:labInspect',
  'dc:insideManStrip',
  'dc:forensicSetup',
  'dc:forensicAddClue',
  'dc:eventAction',
  'dc:accuse',
  'dc:witnessSuggest',
  'dc:witnessHunt',
  'dc:hostEndGame',
  'dc:forensicNote',
  'dc:pingCard',
  'dc:chat',
  'dc:evilChat',
];

class DeceptionGame extends BaseGame {
  constructor(onStateChange = () => {}, timersOverride = {}) {
    super({
      id: 'deception',
      name: 'Deception: Kỳ Án',
      icon: '🔍',
      minPlayers: DC_LIMITS.MIN,
      maxPlayers: DC_LIMITS.MAX,
      description:
        'Suy luận án mạng Hồng Kông (Bản gốc + Undercover Allies + 7 Sự kiện, tối ưu chơi Voice, 4–12 người).',
      events: DECEPTION_EVENTS,
    });
    this.engine = createDeceptionEngine(onStateChange, timersOverride);
  }

  initRoom(room) {
    room.dcConfig = createDefaultDCConfig();
    room.dc = null;
    if (!Number.isInteger(room._dcFxSeq)) {
      room._dcFxSeq = 0;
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
      case 'dc:ready':
        return this.engine.handleReady(room, playerId);
      case 'dc:skipReveal':
        return this.engine.handleSkipReveal(room, playerId);
      case 'dc:murderPick':
        return this.engine.handleMurderPick(room, playerId, payload);
      case 'dc:cleverPick':
        return this.engine.handleCleverPick(room, playerId, payload);
      case 'dc:labInspect':
        return this.engine.handleLabInspect(room, playerId, payload);
      case 'dc:insideManStrip':
        return this.engine.handleInsideManStrip(room, playerId, payload);
      case 'dc:forensicSetup':
        return this.engine.handleForensicSetup(room, playerId, payload);
      case 'dc:forensicAddClue':
        return this.engine.handleForensicAddClue(room, playerId, payload);
      case 'dc:eventAction':
        return this.engine.handleEventAction(room, playerId, payload);
      case 'dc:accuse':
        return this.engine.handleAccuse(room, playerId, payload);
      case 'dc:witnessSuggest':
        return this.engine.handleWitnessSuggest(room, playerId, payload);
      case 'dc:witnessHunt':
        return this.engine.handleWitnessHunt(room, playerId, payload);
      case 'dc:hostEndGame':
        return this.engine.handleHostEndGame(room, playerId);
      case 'dc:forensicNote':
        return this.engine.handleForensicNote(room, playerId, payload.text);
      case 'dc:pingCard':
        return this.engine.handlePingCard(room, playerId, payload);
      case 'dc:chat':
        return this.engine.handleChat(room, playerId, payload);
      case 'dc:evilChat':
        return this.engine.handleEvilChat(room, playerId, payload);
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

module.exports = { DeceptionGame };
