'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGameEngine } = require('../game/engine');
const { PHASES, DEFAULT_TIMERS_MS } = require('../game/rules');

const LONG_TIMERS = {
  FIRST_PLAYER_PICK: 60000,
  FIRST_PLAYER_RESULT: 60000,
  WAITING_ACTION: 60000,
  REACTION_CHALLENGE: 60000,
  REACTION_BLOCK: 60000,
  RESOLVE_CARD: 60000,
};

function setupStartedRoom(t, playerNames, { reformation = false } = {}) {
  const engine = createGameEngine(() => {}, LONG_TIMERS);
  const room = engine.createRoom('TEST1');
  t.after(() => engine.destroyRoom(room));

  const players = playerNames.map((name, idx) => {
    const res = engine.addPlayer(room, name, `sock-${idx}`);
    assert.equal(res.ok, true);
    return res.player;
  });

  const cfgRes = engine.updateConfig(room, players[0].id, { reformation });
  assert.equal(cfgRes.ok, true);

  const startRes = engine.startGame(room, players[0].id);
  assert.equal(startRes.ok, true);
  assert.equal(room.phase, PHASES.FIRST_PLAYER_PICK);

  players.forEach((p, idx) => {
    const pickRes = engine.handleFirstPlayerPick(room, p.id, idx % 10);
    assert.equal(pickRes.ok, true);
  });
  assert.equal(room.phase, PHASES.FIRST_PLAYER_RESULT);
  assert.equal(engine.handleFirstPlayerSkipResult(room, players[0].id).ok, true);
  assert.equal(room.phase, PHASES.WAITING_ACTION);

  room.currentTurnIndex = 0;
  return { engine, room, players };
}

function setHand(player, roles, coins = 2) {
  player.coins = coins;
  player.cards = roles.map((item) =>
    typeof item === 'string' ? { role: item, revealed: false } : { ...item },
  );
  player.alive = player.cards.some((c) => !c.revealed);
}

test('1. ASSASSINATE: 2-card target challenges real Assassin (2-player) -> immediate double kill & game over', (t) => {
  const { engine, room, players } = setupStartedRoom(t, ['Alice', 'Bob']);
  const [A, B] = players;
  setHand(A, ['ASSASSIN', 'DUKE'], 3);
  setHand(B, ['CONTESSA', 'CAPTAIN'], 2);

  const actRes = engine.handleAction(room, A.id, 'ASSASSINATE', B.id);
  assert.equal(actRes.ok, true);
  assert.equal(room.phase, PHASES.REACTION_CHALLENGE);
  assert.equal(A.coins, 0);

  const chalRes = engine.handleChallenge(room, B.id);
  assert.equal(chalRes.ok, true);
  assert.equal(room.phase, PHASES.GAME_OVER);
  assert.equal(room.winnerId, A.id);
  assert.equal(B.alive, false);
  assert.equal(B.cards.every((c) => c.revealed), true);
  assert.equal(A.coins, 0);
});

test('2. ASSASSINATE: 2-card target challenges real Assassin (3-player) -> immediate double kill, turn advances to C', (t) => {
  const { engine, room, players } = setupStartedRoom(t, ['Alice', 'Bob', 'Charlie']);
  const [A, B, C] = players;
  setHand(A, ['ASSASSIN', 'DUKE'], 3);
  setHand(B, ['CONTESSA', 'CAPTAIN'], 2);
  setHand(C, ['DUKE', 'AMBASSADOR'], 2);

  assert.equal(engine.handleAction(room, A.id, 'ASSASSINATE', B.id).ok, true);
  const chalRes = engine.handleChallenge(room, B.id);
  assert.equal(chalRes.ok, true);

  assert.equal(B.alive, false);
  assert.equal(B.cards.every((c) => c.revealed), true);
  assert.equal(room.phase, PHASES.WAITING_ACTION);
  assert.equal(room.players[room.currentTurnIndex].id, C.id);
});

test('3. ASSASSINATE: 1-card target challenges real Assassin (3-player) -> dies from challenge without redundant assassination log', (t) => {
  const { engine, room, players } = setupStartedRoom(t, ['Alice', 'Bob', 'Charlie']);
  const [A, B, C] = players;
  setHand(A, ['ASSASSIN', 'DUKE'], 3);
  setHand(B, [{ role: 'DUKE', revealed: true }, { role: 'CONTESSA', revealed: false }], 2);
  setHand(C, ['DUKE', 'AMBASSADOR'], 2);

  assert.equal(engine.handleAction(room, A.id, 'ASSASSINATE', B.id).ok, true);
  const chalRes = engine.handleChallenge(room, B.id);
  assert.equal(chalRes.ok, true);

  assert.equal(B.alive, false);
  assert.equal(B.cards.every((c) => c.revealed), true);
  assert.equal(room.phase, PHASES.WAITING_ACTION);
  assert.equal(room.players[room.currentTurnIndex].id, C.id);
  assert.equal(
    room.logs.some((l) => l.text.includes('ám sát Bob')),
    false,
  );
});

test('4. ASSASSINATE: target passes challenge (believes Assassin), then blocks with Contessa', (t) => {
  const { engine, room, players } = setupStartedRoom(t, ['Alice', 'Bob']);
  const [A, B] = players;
  setHand(A, ['ASSASSIN', 'DUKE'], 3);
  setHand(B, ['CONTESSA', 'CAPTAIN'], 2);

  assert.equal(engine.handleAction(room, A.id, 'ASSASSINATE', B.id).ok, true);
  assert.equal(engine.handlePass(room, B.id).ok, true);

  assert.equal(room.phase, PHASES.REACTION_BLOCK);
  assert.deepEqual(room.pending.eligibleIds, [B.id]);

  assert.equal(engine.handleBlock(room, B.id, 'CONTESSA').ok, true);
  assert.equal(room.phase, PHASES.REACTION_CHALLENGE);
  assert.equal(engine.handlePass(room, A.id).ok, true);

  assert.equal(B.alive, true);
  assert.equal(B.cards.filter((c) => !c.revealed).length, 2);
  assert.equal(A.coins, 0);
  assert.equal(room.phase, PHASES.WAITING_ACTION);
  assert.equal(room.players[room.currentTurnIndex].id, B.id);
});

test('5. ASSASSINATE: third player C challenges real Assassin targeting B -> B can still block with Contessa', (t) => {
  const { engine, room, players } = setupStartedRoom(t, ['Alice', 'Bob', 'Charlie']);
  const [A, B, C] = players;
  setHand(A, ['ASSASSIN', 'DUKE'], 3);
  setHand(B, ['CONTESSA', 'CAPTAIN'], 2);
  setHand(C, ['DUKE', 'AMBASSADOR'], 2);

  assert.equal(engine.handleAction(room, A.id, 'ASSASSINATE', B.id).ok, true);
  assert.equal(engine.handleChallenge(room, C.id).ok, true);
  assert.equal(room.phase, PHASES.RESOLVE_LOSE_CARD);
  assert.equal(room.pending.loseCard.playerId, C.id);

  assert.equal(engine.handleLoseCard(room, C.id, 0).ok, true);
  assert.equal(room.phase, PHASES.REACTION_BLOCK);
  assert.deepEqual(room.pending.eligibleIds, [B.id]);

  assert.equal(engine.handleBlock(room, B.id, 'CONTESSA').ok, true);
});

test('6. ASSASSINATE: 2-card target bluffs Contessa and is challenged (3-player) -> immediate double kill', (t) => {
  const { engine, room, players } = setupStartedRoom(t, ['Alice', 'Bob', 'Charlie']);
  const [A, B, C] = players;
  setHand(A, ['ASSASSIN', 'DUKE'], 3);
  setHand(B, ['DUKE', 'CAPTAIN'], 2);
  setHand(C, ['DUKE', 'AMBASSADOR'], 2);

  assert.equal(engine.handleAction(room, A.id, 'ASSASSINATE', B.id).ok, true);
  assert.equal(engine.handlePass(room, B.id).ok, true);
  assert.equal(engine.handlePass(room, C.id).ok, true);
  assert.equal(room.phase, PHASES.REACTION_BLOCK);

  assert.equal(engine.handleBlock(room, B.id, 'CONTESSA').ok, true);
  assert.equal(room.phase, PHASES.REACTION_CHALLENGE);
  assert.equal(engine.handleChallenge(room, A.id).ok, true);

  assert.equal(B.alive, false);
  assert.equal(B.cards.every((c) => c.revealed), true);
  assert.equal(room.phase, PHASES.WAITING_ACTION);
  assert.equal(room.players[room.currentTurnIndex].id, C.id);
});

test('7. STEAL: target challenges real Captain and loses (2-player) -> skips REACTION_BLOCK and steals directly', (t) => {
  const { engine, room, players } = setupStartedRoom(t, ['Alice', 'Bob']);
  const [A, B] = players;
  setHand(A, ['CAPTAIN', 'DUKE'], 2);
  setHand(B, ['CAPTAIN', 'DUKE'], 2);

  assert.equal(engine.handleAction(room, A.id, 'STEAL', B.id).ok, true);
  assert.equal(engine.handleChallenge(room, B.id).ok, true);
  assert.equal(room.phase, PHASES.RESOLVE_LOSE_CARD);
  assert.equal(room.pending.loseCard.playerId, B.id);

  assert.equal(engine.handleLoseCard(room, B.id, 1).ok, true);
  assert.equal(B.coins, 0);
  assert.equal(A.coins, 4);
  assert.equal(room.phase, PHASES.WAITING_ACTION);
  assert.equal(room.players[room.currentTurnIndex].id, B.id);
});

test('8. STEAL third-party challenge allows target block, and bluff Assassin refunds 3 coins', (t) => {
  // Part A: 3-player STEAL with third-party 1-card challenger losing
  const s1 = setupStartedRoom(t, ['Alice', 'Bob', 'Charlie']);
  const [A1, B1, C1] = s1.players;
  setHand(A1, ['CAPTAIN', 'DUKE'], 2);
  setHand(B1, ['AMBASSADOR', 'DUKE'], 2);
  setHand(C1, [{ role: 'DUKE', revealed: true }, { role: 'ASSASSIN', revealed: false }], 2);

  assert.equal(s1.engine.handleAction(s1.room, A1.id, 'STEAL', B1.id).ok, true);
  assert.equal(s1.engine.handleChallenge(s1.room, C1.id).ok, true);
  assert.equal(C1.alive, false);
  assert.equal(s1.room.phase, PHASES.REACTION_BLOCK);
  assert.deepEqual(s1.room.pending.eligibleIds, [B1.id]);
  assert.equal(s1.engine.handleBlock(s1.room, B1.id, 'AMBASSADOR').ok, true);

  // Part B: 2-player bluff Assassin challenged -> 3 coins refunded, actor loses 1 card
  const s2 = setupStartedRoom(t, ['Alice', 'Bob']);
  const [A2, B2] = s2.players;
  setHand(A2, ['DUKE', 'CAPTAIN'], 3);
  setHand(B2, ['CONTESSA', 'AMBASSADOR'], 2);

  assert.equal(s2.engine.handleAction(s2.room, A2.id, 'ASSASSINATE', B2.id).ok, true);
  assert.equal(A2.coins, 0);
  assert.equal(s2.engine.handleChallenge(s2.room, B2.id).ok, true);
  assert.equal(A2.coins, 3);
  assert.equal(s2.room.phase, PHASES.RESOLVE_LOSE_CARD);
  assert.equal(s2.room.pending.loseCard.playerId, A2.id);
  assert.equal(B2.cards.filter((c) => !c.revealed).length, 2);
});

test('9. Coup default timers are updated to 2m first-player, 1m30s action/challenge/block, and 60s resolve', () => {
  assert.equal(DEFAULT_TIMERS_MS.FIRST_PLAYER_PICK, 120000);
  assert.equal(DEFAULT_TIMERS_MS.FIRST_PLAYER_RESULT, 4500);
  assert.equal(DEFAULT_TIMERS_MS.WAITING_ACTION, 90000);
  assert.equal(DEFAULT_TIMERS_MS.REACTION_CHALLENGE, 90000);
  assert.equal(DEFAULT_TIMERS_MS.REACTION_BLOCK, 90000);
  assert.equal(DEFAULT_TIMERS_MS.RESOLVE_CARD, 60000);
});

test('10. fxEvents emit structured animation cues without leaking private unrevealed card roles', (t) => {
  const { engine, room, players } = setupStartedRoom(t, ['Alice', 'Bob', 'Charlie'], { reformation: true });
  const [A, B, C] = players;
  // Give A 9 coins so after B steals 2, A still has 7 coins to COUP
  setHand(A, ['INQUISITOR', 'ASSASSIN'], 9);
  setHand(B, ['DUKE', 'CAPTAIN'], 3);
  setHand(C, ['CONTESSA', 'AMBASSADOR'], 3);
  A.faction = 'LOYALIST';
  B.faction = 'REFORMIST';
  C.faction = 'REFORMIST';

  // DEAL_CARDS was emitted on startGame
  assert.equal(
    room.fxEvents.some((e) => e.type === 'DEAL_CARDS' && e.count === 2 && e.playerIds.length === 3),
    true,
  );

  // EXAMINE -> pass -> pick -> SWAP_HAND
  assert.equal(engine.handleAction(room, A.id, 'EXAMINE', B.id).ok, true);
  assert.equal(engine.handlePass(room, B.id).ok, true);
  assert.equal(engine.handlePass(room, C.id).ok, true);
  assert.equal(room.phase, PHASES.RESOLVE_EXAMINE_PICK);
  assert.equal(engine.handleExaminePick(room, B.id, 0).ok, true);
  assert.equal(room.phase, PHASES.RESOLVE_EXAMINE_DECIDE);
  assert.equal(engine.handleExamineDecide(room, A.id, 'SWAP_HAND', 0).ok, true);

  const seqAfterExamine = room._fxSeq;
  const examineViewC = engine.sanitizeStateForPlayer(room, C.id);
  const examineTypes = examineViewC.fxEvents.map((e) => e.type);
  assert.equal(examineTypes.includes('DECLARE_ACTION'), true);
  assert.equal(examineTypes.includes('EXAMINE_START'), true);
  assert.equal(examineTypes.includes('EXAMINE_SWAP'), true);
  // Private examined card (DUKE/INQUISITOR) must NOT be in EXAMINE_START or EXAMINE_SWAP payload
  const swapEv = examineViewC.fxEvents.find((e) => e.type === 'EXAMINE_SWAP');
  assert.equal(swapEv.role, undefined);
  assert.equal(swapEv.examinedRole, undefined);

  // B's turn: STEAL from A, challenged by A (proven!) -> RETURN_CARD + DRAW_CARD + LOSE_CARD
  assert.equal(room.players[room.currentTurnIndex].id, B.id);
  assert.equal(engine.handleAction(room, B.id, 'STEAL', A.id).ok, true);
  assert.equal(engine.handleChallenge(room, A.id).ok, true);
  assert.equal(room.phase, PHASES.RESOLVE_LOSE_CARD);
  assert.equal(engine.handleLoseCard(room, A.id, 1).ok, true);

  const viewC = engine.sanitizeStateForPlayer(room, C.id);
  const typesAfterSteal = viewC.fxEvents.filter((e) => e.seq > seqAfterExamine).map((e) => e.type);
  assert.equal(typesAfterSteal.includes('CHALLENGE'), true);
  assert.equal(typesAfterSteal.includes('CHALLENGE_RESULT'), true);
  assert.equal(typesAfterSteal.includes('RETURN_CARD'), true);
  assert.equal(typesAfterSteal.includes('DRAW_CARD'), true);
  assert.equal(typesAfterSteal.includes('LOSE_CARD'), true);
  assert.equal(typesAfterSteal.includes('STEAL'), true);

  // C's turn: INCOME -> COIN_GAIN, then A's turn: COUP on B -> COUP + LOSE_CARD
  assert.equal(room.players[room.currentTurnIndex].id, C.id);
  assert.equal(engine.handleAction(room, C.id, 'INCOME').ok, true);
  assert.equal(room.fxEvents.some((e) => e.type === 'COIN_GAIN' && e.toId === C.id), true);

  assert.equal(room.players[room.currentTurnIndex].id, A.id);
  assert.equal(engine.handleAction(room, A.id, 'COUP', B.id).ok, true);
  assert.equal(room.fxEvents.some((e) => e.type === 'COUP' && e.fromId === A.id && e.toId === B.id), true);

  // Monotonic _fxSeq preserved across restartToLobby
  const seqBeforeRestart = room._fxSeq;
  room.phase = PHASES.GAME_OVER;
  assert.equal(engine.restartToLobby(room, A.id).ok, true);
  assert.equal(room.fxEvents.length, 0);
  assert.equal(room._fxSeq, seqBeforeRestart);
  assert.equal(engine.startGame(room, A.id).ok, true);
  assert.ok(room._fxSeq > seqBeforeRestart);
});
