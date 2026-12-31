'use strict';

const { CoupGame } = require('./games/coup');
const { WerewolfGame } = require('./games/werewolf');
const { SecretHitlerGame } = require('./games/secretHitler');
const { LoveLetterGame } = require('./games/loveLetter');
const { ExplodingKittensGame } = require('./games/explodingKittens');
const { UndercoverGame } = require('./games/undercover');
const { CodenamesGame } = require('./games/codenames');
const { BangGame } = require('./games/bang');
const { BlocadeGame } = require('./games/blocade');
const { KingOfTokyoGame } = require('./games/kingOfTokyo');
const { DeceptionGame } = require('./games/deception');
const { PigeonAgentsGame } = require('./games/pigeonAgents');
const { AnimalGuessGame } = require('./games/animalGuess');
const { WeGottaGoGame } = require('./games/weGottaGo');
const { ScribbleWolfGame } = require('./games/scribbleWolf');
const { FigureMeOutGame } = require('./games/figureMeOut');

/**
 * Tạo registry các board game có sẵn trong phòng.
 * Để thêm game mới: chỉ cần `require('./games/<game>')` và thêm vào danh sách khởi tạo.
 */
function createGameRegistry(onStateChange = () => {}, timersOverride = {}, extraGames = [], onRealtimeTick = () => {}) {
  const games = new Map();

  function register(game) {
    if (!game || !game.id) {
      throw new Error('Cannot register game without id');
    }
    games.set(game.id, game);
  }

  register(new CoupGame(onStateChange, timersOverride.coup || timersOverride));
  register(new WerewolfGame(onStateChange, timersOverride.werewolf || {}));
  register(new SecretHitlerGame(onStateChange, timersOverride.secretHitler || {}));
  register(new LoveLetterGame(onStateChange, timersOverride.loveLetter || {}));
  register(new ExplodingKittensGame(onStateChange, timersOverride.explodingKittens || {}));
  register(new UndercoverGame(onStateChange, timersOverride.undercover || {}));
  register(new CodenamesGame(onStateChange, timersOverride.codenames || {}));
  register(new BangGame(onStateChange, timersOverride.bang || {}));
  register(new BlocadeGame(onStateChange, timersOverride.blocade || {}));
  register(new KingOfTokyoGame(onStateChange, timersOverride.kingOfTokyo || {}));
  register(new DeceptionGame(onStateChange, timersOverride.deception || {}));
  register(new PigeonAgentsGame(onStateChange, timersOverride.pigeonAgents || {}, onRealtimeTick));
  register(new AnimalGuessGame(onStateChange, timersOverride.animalGuess || {}));
  register(new WeGottaGoGame(onStateChange, timersOverride.weGottaGo || {}, onRealtimeTick));
  register(new ScribbleWolfGame(onStateChange, timersOverride.scribbleWolf || {}, onRealtimeTick));
  register(new FigureMeOutGame(onStateChange, timersOverride.figureMeOut || {}, onRealtimeTick));

  for (const extra of extraGames) {
    register(extra);
  }

  function get(id) {
    return games.get(id) || null;
  }

  function has(id) {
    return games.has(id);
  }

  function list() {
    return Array.from(games.values());
  }

  function listMetadata() {
    return list().map((g) => g.getMetadata());
  }

  function getDefaultId() {
    const first = games.keys().next();
    return first.done ? null : first.value;
  }

  function getRegisteredEvents() {
    const eventSet = new Set();
    for (const game of games.values()) {
      for (const ev of game.events || []) {
        eventSet.add(ev);
      }
    }
    return Array.from(eventSet);
  }

  return {
    register,
    get,
    has,
    list,
    listMetadata,
    getDefaultId,
    getRegisteredEvents,
  };
}

module.exports = { createGameRegistry };
