'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { ANIMALS, ANIMALS_BY_ID } = require('../game/animalGuess/animals');
const { FRUITS, FRUITS_BY_ID } = require('../game/animalGuess/fruits');
const {
  AG_PHASES,
  TURNS_PER_ROUND,
  QUESTION_MAX_LEN,
  TOPIC_LABELS,
  FRUIT_QUICK_QUESTIONS,
  starsForCorrectGuess,
} = require('../game/animalGuess/rules');
const { AnimalGuessGame } = require('../game/games/animalGuess');
const { createGameRegistry } = require('../game/registry');

function makeRoom(playerCount = 3, gameType = 'animal-guess') {
  const players = [];
  for (let i = 1; i <= playerCount; i += 1) {
    players.push({
      id: `p${i}`,
      name: `Bạn ${i}`,
      avatarId: `av${i}`,
      connected: true,
      alive: true,
    });
  }
  return {
    code: 'TESTAG',
    hostId: 'p1',
    gameType,
    phase: 'LOBBY',
    players,
    logs: [],
  };
}

function makeGame(timersOverride = {}) {
  let stateChanges = 0;
  const game = new AnimalGuessGame(() => {
    stateChanges += 1;
  }, {
    askMs: 5000,
    answerMs: 5000,
    guessMs: 5000,
    roundEndMs: 50,
    ...timersOverride,
  });
  return { game, getChanges: () => stateChanges };
}

test('catalog: unique kebab-case ids, non-empty Vietnamese names, >=150 real & >=45 mythical', () => {
  const ids = new Set();
  let realCount = 0;
  let mythCount = 0;
  const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

  for (const a of ANIMALS) {
    assert.match(a.id, idPattern, `Invalid id: ${a.id}`);
    assert.equal(ids.has(a.id), false, `Duplicate id: ${a.id}`);
    ids.add(a.id);
    assert.ok(typeof a.name === 'string' && a.name.trim().length > 0, `Empty name for ${a.id}`);
    assert.ok(typeof a.emoji === 'string' && a.emoji.trim().length > 0, `Empty emoji for ${a.id}`);
    if (a.mythical) mythCount += 1;
    else realCount += 1;
  }

  assert.ok(realCount >= 150, `Expected >=150 real animals, got ${realCount}`);
  assert.ok(mythCount >= 45, `Expected >=45 mythical creatures, got ${mythCount}`);
  assert.equal(ANIMALS_BY_ID.size, ANIMALS.length);

  // Validate any existing .webp sticker files
  const assetsDir = path.join(__dirname, '..', 'public', 'assets', 'animal-guess');
  if (fs.existsSync(assetsDir)) {
    const files = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.webp'));
    for (const f of files) {
      const buf = fs.readFileSync(path.join(assetsDir, f));
      assert.ok(buf.length >= 12, `WebP file too small: ${f}`);
      assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF', `Bad RIFF header: ${f}`);
      assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP', `Bad WEBP signature: ${f}`);
    }
  }
});

test('registry registers animal-guess and exposes its events', () => {
  const reg = createGameRegistry(() => {});
  assert.equal(reg.has('animal-guess'), true);
  const g = reg.get('animal-guess');
  assert.equal(g.name, 'Đoán Con Vật');
  assert.equal(g.minPlayers, 2);
  assert.equal(g.maxPlayers, 12);
  const evs = reg.getRegisteredEvents();
  for (const e of ['ag:ask', 'ag:answer', 'ag:guess', 'ag:skip']) {
    assert.ok(evs.includes(e), `Missing event ${e}`);
  }
});

test('assignment: distinct animals, all present on board, viewer never sees own animal before reveal', () => {
  const { game } = makeGame();
  const room = makeRoom(6);
  game.initRoom(room);
  assert.equal(game.updateConfig(room, 'p1', { rounds: 1, boardSize: 24, askSeconds: 45 }).ok, true);
  assert.equal(game.startGame(room, 'p1').ok, true);

  const boardIds = new Set(room.ag.board.map((b) => b.id));
  assert.equal(boardIds.size, 24);

  const assigned = Object.values(room.ag.byPlayer).map((x) => x.animalId);
  assert.equal(new Set(assigned).size, 6);
  for (const id of assigned) {
    assert.equal(boardIds.has(id), true);
  }

  for (const p of room.players) {
    const s = game.sanitizeStateForPlayer(room, p.id);
    assert.equal(typeof s.serverNow, 'number');
    assert.equal(typeof s.timerEndsAt, 'number');
    const me = s.players.find((x) => x.id === p.id);
    assert.equal(me.animalId, null, `Viewer ${p.id} must NOT see own animalId`);
    assert.equal(me.animal, null, `Viewer ${p.id} must NOT see own animal`);
    for (const other of s.players) {
      if (other.id !== p.id) {
        assert.ok(other.animalId, `Viewer ${p.id} should see ${other.id}'s animalId`);
        assert.ok(other.animal && other.animal.name);
      }
    }
  }

  game.destroyRoom(room);
});

test('scoring formula: 3/2/1 + first-turn bonus +1', () => {
  assert.equal(starsForCorrectGuess(0, 1), 4);
  assert.equal(starsForCorrectGuess(0, 2), 3);
  assert.equal(starsForCorrectGuess(1, 1), 3);
  assert.equal(starsForCorrectGuess(1, 2), 2);
  assert.equal(starsForCorrectGuess(2, 1), 2);
  assert.equal(starsForCorrectGuess(2, 2), 1);
  assert.equal(starsForCorrectGuess(5, 2), 1);
});

test('turn flow: ask validation, asker cannot answer, early advance, correct/wrong guess, 2-turn limit, round & game over', async () => {
  const { game } = makeGame({ roundEndMs: 25 });
  const room = makeRoom(3);
  game.initRoom(room);
  game.updateConfig(room, 'p1', { rounds: 1, boardSize: 16, askSeconds: 60 });
  game.startGame(room, 'p1');

  const asker1 = room.ag.turnOrder[room.ag.currentTurnIndex];
  const others1 = room.players.map((p) => p.id).filter((id) => id !== asker1);

  // Empty question rejected
  assert.equal(game.handleEvent(room, asker1, 'ag:ask', { text: '   ' }).ok, false);
  // Long question trimmed to 80 chars
  const longQ = 'A'.repeat(120);
  const askRes = game.handleEvent(room, asker1, 'ag:ask', { text: longQ });
  assert.equal(askRes.ok, true);
  assert.equal(room.ag.currentQuestion.text.length, QUESTION_MAX_LEN);
  assert.equal(room.ag.phase, AG_PHASES.ANSWER);

  // Asker cannot answer own question
  assert.equal(game.handleEvent(room, asker1, 'ag:answer', { value: 'yes' }).ok, false);

  // Others answer -> auto-advance to GUESS
  assert.equal(game.handleEvent(room, others1[0], 'ag:answer', { value: 'yes' }).ok, true);
  assert.equal(room.ag.phase, AG_PHASES.ANSWER);
  assert.equal(game.handleEvent(room, others1[1], 'ag:answer', { value: 'no' }).ok, true);
  assert.equal(room.ag.phase, AG_PHASES.GUESS);

  // Asker1 guesses correctly on turn 1 -> 3 + 1 = 4 stars, revealed to self
  const target1 = room.ag.byPlayer[asker1].animalId;
  const g1 = game.handleEvent(room, asker1, 'ag:guess', { tileId: target1 });
  assert.equal(g1.ok, true);
  assert.equal(g1.correct, true);
  assert.equal(room.ag.totalScores[asker1], 4);
  const s1 = game.sanitizeStateForPlayer(room, asker1);
  assert.equal(s1.players.find((p) => p.id === asker1).animalId, target1);

  // Next asker2 guesses WRONG -> no penalty
  const asker2 = room.ag.turnOrder[room.ag.currentTurnIndex];
  assert.notEqual(asker2, asker1);
  const wrongTile = room.ag.board.find((b) => b.id !== room.ag.byPlayer[asker2].animalId).id;
  const others2 = room.players.map((p) => p.id).filter((id) => id !== asker2);
  game.handleEvent(room, asker2, 'ag:ask', { text: 'Có cánh?' });
  others2.forEach((id) => game.handleEvent(room, id, 'ag:answer', { value: 'unsure' }));
  const g2 = game.handleEvent(room, asker2, 'ag:guess', { tileId: wrongTile });
  assert.equal(g2.ok, true);
  assert.equal(g2.correct, false);
  assert.equal(room.ag.totalScores[asker2], 0);
  assert.equal(room.ag.byPlayer[asker2].turnsUsed, 1);

  // Play remaining turns for asker3 (skip twice) and asker2 (skip once) to end round
  for (let guard = 0; guard < 6 && room.ag.phase !== AG_PHASES.ROUND_END; guard += 1) {
    const cur = room.ag.turnOrder[room.ag.currentTurnIndex];
    assert.notEqual(cur, asker1, 'Finished player must be skipped');
    const os = room.players.map((p) => p.id).filter((id) => id !== cur);
    game.handleEvent(room, cur, 'ag:ask', { text: 'Sống dưới nước?' });
    os.forEach((id) => game.handleEvent(room, id, 'ag:answer', { value: 'yes' }));
    game.handleEvent(room, cur, 'ag:skip', {});
  }

  assert.equal(room.ag.phase, AG_PHASES.ROUND_END);
  // At ROUND_END all cards revealed
  for (const p of room.players) {
    const sr = game.sanitizeStateForPlayer(room, p.id);
    assert.ok(sr.players.find((x) => x.id === p.id).animalId);
  }

  // Wait for roundEndMs -> GAME_OVER
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(room.ag.phase, AG_PHASES.GAME_OVER);
  assert.equal(room.phase, 'GAME_OVER');
  game.destroyRoom(room);
});

test('ASK timeout costs a turn and advances turn', async () => {
  let resolveTimeout;
  const timedOut = new Promise((r) => { resolveTimeout = r; });
  let fired = 0;
  const game = new AnimalGuessGame(() => {
    fired += 1;
    if (fired === 2) resolveTimeout();
  }, { askMs: 30, answerMs: 5000, guessMs: 5000, roundEndMs: 5000 });
  const room = makeRoom(2);
  game.initRoom(room);
  game.startGame(room, 'p1');
  const firstAsker = room.ag.turnOrder[room.ag.currentTurnIndex];

  const keepAlive = setTimeout(() => {}, 250);
  await timedOut;
  clearTimeout(keepAlive);
  assert.equal(room.ag.byPlayer[firstAsker].turnsUsed, 1);
  assert.equal(room.ag.phase, AG_PHASES.ASK);
  const nextAsker = room.ag.turnOrder[room.ag.currentTurnIndex];
  assert.notEqual(nextAsker, firstAsker);
  game.destroyRoom(room);
});

test('frontend plugin contract: register, getStartStatus, flat lobby:updateConfig, renderGame, updateTimers', () => {
  let registered = null;
  const mockEl = () => ({
    innerHTML: '',
    textContent: '',
    dataset: {},
    value: '5',
    disabled: false,
    classList: {
      add() {},
      remove() {},
      toggle() {},
    },
    addEventListener() {},
    querySelector() { return mockEl(); },
    querySelectorAll() { return []; },
    getAttribute() { return null; },
  });

  const sandbox = {
    window: {
      GameRegistry: {
        register(def) { registered = def; },
      },
      AnimalGuess3D: null,
    },
    document: {
      getElementById() { return mockEl(); },
    },
    localStorage: { getItem: () => '2d', setItem: () => {} },
    sessionStorage: { getItem: () => '[]', setItem: () => {} },
    Date,
    setTimeout,
    clearTimeout,
    console,
  };

  const code = fs.readFileSync(path.join(__dirname, '..', 'public', 'games', 'animalGuess.js'), 'utf8');
  vm.runInNewContext(code, sandbox);

  assert.ok(registered, 'Plugin should register itself');
  assert.equal(registered.id, 'animal-guess');
  assert.equal(registered.minPlayers, 2);
  assert.equal(registered.maxPlayers, 12);

  // getStartStatus contract
  const s1 = registered.getStartStatus({ players: [{ id: 'p1' }] }, true);
  assert.equal(s1.canStart, false);
  assert.equal(typeof s1.label, 'string');

  const s2 = registered.getStartStatus({ players: [{ id: 'p1' }, { id: 'p2' }] }, false);
  assert.equal(s2.canStart, false);

  const s3 = registered.getStartStatus({ players: [{ id: 'p1' }, { id: 'p2' }] }, true);
  assert.equal(s3.canStart, true);

  // renderLobby sends flat lobby:updateConfig
  const emitted = [];
  let changeHandler = null;
  const selectEl = {
    value: '5',
    addEventListener(ev, fn) { if (ev === 'change') changeHandler = fn; },
  };
  const lobbyContainer = {
    innerHTML: '',
    querySelector(sel) { return sel === '#ag-cfg-rounds' ? selectEl : null; },
  };
  registered.renderLobby(
    lobbyContainer,
    { hostId: 'p1', myPlayerId: 'p1', config: { rounds: 3, boardSize: 24, askSeconds: 60 } },
    { emit: (ev, payload) => emitted.push({ ev, payload }) }
  );
  assert.ok(changeHandler);
  changeHandler();
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0].ev, 'lobby:updateConfig');
  assert.deepEqual(JSON.parse(JSON.stringify(emitted[0].payload)), { rounds: 5 });

  // renderGame & updateTimers do not throw
  const state = {
    code: 'ABC',
    phase: 'ASK',
    round: 1,
    totalRounds: 3,
    askerId: 'p1',
    myPlayerId: 'p1',
    board: [{ id: 'dog', name: 'Chó', emoji: '🐶', mythical: false }],
    players: [
      { id: 'p1', name: 'A', isSelf: true, totalStars: 0, turnsUsed: 0, maxTurns: 2, animal: null },
      { id: 'p2', name: 'B', isSelf: false, totalStars: 0, turnsUsed: 0, maxTurns: 2, animal: { id: 'cat', name: 'Mèo', emoji: '🐱' } },
    ],
    quickQuestions: ['Có cánh?'],
    timerEndsAt: Date.now() + 30000,
    serverNow: Date.now(),
    fxEvents: [],
  };
  assert.doesNotThrow(() => registered.renderGame(state, { emitGameEvent: () => {} }));
  assert.doesNotThrow(() => registered.updateTimers(state));
});

test('room3dScene & room3dCharacters support animal-guess mode and nod/shake reactions', () => {
  const sceneSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'games', 'room3dScene.js'), 'utf8');
  assert.ok(sceneSrc.includes("mode === 'animal-guess'"));
  assert.ok(sceneSrc.includes("'animal-guess': '#9333ea'"));

  const charSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'games', 'room3dCharacters.js'), 'utf8');
  assert.ok(charSrc.includes("activeReaction === 'nod'"));
  assert.ok(charSrc.includes("activeReaction === 'shake'"));
});

test('fruits catalog: 120 items (60 fruits + 60 veg), unique fruit- ids, no overlap with animals, all 40 Fluent 3D webps valid', () => {
  assert.equal(FRUITS.length, 120, `Expected 120 fruits/produce, got ${FRUITS.length}`);
  assert.equal(FRUITS_BY_ID.size, FRUITS.length);
  const assetsDir = path.join(__dirname, '..', 'public', 'assets', 'animal-guess');
  const ids = new Set();
  let fluentCount = 0;
  let fruitCat = 0;
  let vegCat = 0;

  for (const f of FRUITS) {
    assert.ok(f.id.startsWith('fruit-'), `Fruit id must start with fruit-: ${f.id}`);
    assert.equal(ids.has(f.id), false, `Duplicate fruit id: ${f.id}`);
    assert.equal(ANIMALS_BY_ID.has(f.id), false, `Overlap with animals: ${f.id}`);
    ids.add(f.id);
    assert.ok(typeof f.name === 'string' && f.name.trim().length > 0);
    if (f.category === 'fruit') fruitCat += 1;
    else if (f.category === 'veg') vegCat += 1;
    if (f.fluentDir) {
      fluentCount += 1;
      const wp = path.join(assetsDir, `${f.id}.webp`);
      assert.equal(fs.existsSync(wp), true, `Missing Fluent 3D webp: ${f.id}.webp`);
      const buf = fs.readFileSync(wp);
      assert.ok(buf.length >= 12);
      assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
      assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP');
    }
  }
  assert.equal(fruitCat, 60);
  assert.equal(vegCat, 60);
  assert.equal(fluentCount, 40);
});

test('fruits topic gameplay: 50/50 board balance, distinct assignments, fruit quick questions, topicLabel, sanitize privacy', () => {
  const { game } = makeGame();
  const room = makeRoom(4);
  game.initRoom(room);
  assert.equal(game.updateConfig(room, 'p1', { topic: 'fruits', rounds: 1, boardSize: 24, askSeconds: 60 }).ok, true);
  assert.equal(game.startGame(room, 'p1').ok, true);

  const boardIds = new Set(room.ag.board.map((b) => b.id));
  assert.equal(boardIds.size, 24);
  const fCount = room.ag.board.filter((b) => b.category === 'fruit').length;
  const vCount = room.ag.board.filter((b) => b.category === 'veg').length;
  assert.equal(fCount, 12);
  assert.equal(vCount, 12);
  for (const id of boardIds) {
    assert.ok(id.startsWith('fruit-'), `Expected fruit id on board, got ${id}`);
  }

  const assigned = Object.values(room.ag.byPlayer).map((x) => x.animalId);
  assert.equal(new Set(assigned).size, 4);

  const s = game.sanitizeStateForPlayer(room, 'p1');
  assert.equal(s.topic, 'fruits');
  assert.equal(s.topicLabel, TOPIC_LABELS.fruits);
  assert.deepEqual(s.quickQuestions, FRUIT_QUICK_QUESTIONS);
  const me = s.players.find((p) => p.id === 'p1');
  assert.equal(me.animalId, null);
  assert.equal(me.animal, null);
  const other = s.players.find((p) => p.id === 'p2');
  assert.ok(other.animalId && other.animalId.startsWith('fruit-'));
  assert.ok(other.animal && other.animal.name);

  game.destroyRoom(room);
});
