'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  FIRST_PLAYER_QUESTIONS,
  getEligibleQuestions,
  createChallengeState,
  submitPick,
  resolveChallenge,
  sanitizeChallengeForPlayer,
} = require('../game/firstPlayerChallenge');
const { createRoomManager, GAME_TYPES } = require('../game/roomManager');
const { PHASES } = require('../game/rules');
const { SH_PHASES } = require('../game/secretHitler/rules');

function makePlayers(names) {
  return names.map((name, i) => ({ id: `p-${i}`, name }));
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForCondition(fn, timeoutMs = 1500) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (fn()) return true;
    await waitMs(15);
  }
  return fn();
}

test('1. Question eligibility: 2 players gets 6 questions, >=3 players gets all 8 questions', () => {
  assert.equal(FIRST_PLAYER_QUESTIONS.length, 8);
  const q2 = getEligibleQuestions(2).map((q) => q.id);
  assert.equal(q2.length, 6);
  assert.equal(q2.includes('NEAREST_AVG'), false);
  assert.equal(q2.includes('FARTHEST_AVG_UNIQUE'), false);

  const q3 = getEligibleQuestions(3).map((q) => q.id);
  assert.equal(q3.length, 8);
});

test('2. MAX_UNIQUE & MIN_UNIQUE: unique picks win, duplicates eliminated', () => {
  const players = makePlayers(['An', 'Binh', 'Chi', 'Dung']);
  const validIds = players.map((p) => p.id);

  // MAX_UNIQUE: 9 duplicated, 7 unique wins over 5
  const cMax = createChallengeState(players, { startedAt: 1000, forcedQuestionId: 'MAX_UNIQUE' });
  submitPick(cMax, 'p-0', 9, validIds, 1100);
  submitPick(cMax, 'p-1', 9, validIds, 1200);
  submitPick(cMax, 'p-2', 7, validIds, 1300);
  submitPick(cMax, 'p-3', 5, validIds, 1400);
  const resMax = resolveChallenge(cMax, players);
  assert.equal(resMax.winnerId, 'p-2');
  assert.equal(resMax.winnerIndex, 2);

  // MIN_UNIQUE: 0 duplicated, 1 unique wins
  const cMin = createChallengeState(players, { startedAt: 1000, forcedQuestionId: 'MIN_UNIQUE' });
  submitPick(cMin, 'p-0', 0, validIds, 1100);
  submitPick(cMin, 'p-1', 0, validIds, 1200);
  submitPick(cMin, 'p-2', 4, validIds, 1300);
  submitPick(cMin, 'p-3', 1, validIds, 1400);
  const resMin = resolveChallenge(cMin, players);
  assert.equal(resMin.winnerId, 'p-3');
});

test('3. SECOND_HIGHEST_UNIQUE: drops duplicates and highest unique; 1-unique edge case', () => {
  const players = makePlayers(['An', 'Binh', 'Chi', 'Dung']);
  const validIds = players.map((p) => p.id);

  // Unique 8, 5, 2 -> 8 eliminated as highest, 5 wins
  const c1 = createChallengeState(players, { startedAt: 1000, forcedQuestionId: 'SECOND_HIGHEST_UNIQUE' });
  submitPick(c1, 'p-0', 9, validIds, 1100);
  submitPick(c1, 'p-1', 9, validIds, 1200);
  submitPick(c1, 'p-2', 8, validIds, 1300);
  submitPick(c1, 'p-3', 5, validIds, 1400);
  const r1 = resolveChallenge(c1, players);
  assert.equal(r1.winnerId, 'p-3');
  const p2Entry = r1.entries.find((e) => e.playerId === 'p-2');
  assert.equal(p2Entry.eliminatedReason, 'Số lớn nhất (bị loại)');

  // Only 1 unique (4) and rest duplicated (7, 7, 7) -> 4 wins
  const c2 = createChallengeState(players, { startedAt: 1000, forcedQuestionId: 'SECOND_HIGHEST_UNIQUE' });
  submitPick(c2, 'p-0', 7, validIds, 1100);
  submitPick(c2, 'p-1', 7, validIds, 1200);
  submitPick(c2, 'p-2', 7, validIds, 1300);
  submitPick(c2, 'p-3', 4, validIds, 1400);
  const r2 = resolveChallenge(c2, players);
  assert.equal(r2.winnerId, 'p-3');
});

test('4. TWO_THIRDS_AVG, NEAREST_AVG, FARTHEST_AVG_UNIQUE, EVEN_MAX_ODD_MIN, SECRET_LAST_DIGIT', () => {
  const players = makePlayers(['An', 'Binh', 'Chi', 'Dung']);
  const validIds = players.map((p) => p.id);

  // TWO_THIRDS_AVG: [0, 3, 6, 9] -> avg=4.5, target=3 -> Binh (3) wins
  const c23 = createChallengeState(players, { startedAt: 1000, forcedQuestionId: 'TWO_THIRDS_AVG' });
  submitPick(c23, 'p-0', 0, validIds, 1100);
  submitPick(c23, 'p-1', 3, validIds, 1200);
  submitPick(c23, 'p-2', 6, validIds, 1300);
  submitPick(c23, 'p-3', 9, validIds, 1400);
  const r23 = resolveChallenge(c23, players);
  assert.equal(r23.winnerId, 'p-1');
  assert.equal(r23.metrics.target, 3);

  // NEAREST_AVG: [1, 2, 5, 8] -> avg=4 -> Chi (5, diff 1) wins
  const cNear = createChallengeState(players, { startedAt: 1000, forcedQuestionId: 'NEAREST_AVG' });
  submitPick(cNear, 'p-0', 1, validIds, 1100);
  submitPick(cNear, 'p-1', 2, validIds, 1200);
  submitPick(cNear, 'p-2', 5, validIds, 1300);
  submitPick(cNear, 'p-3', 8, validIds, 1400);
  const rNear = resolveChallenge(cNear, players);
  assert.equal(rNear.winnerId, 'p-2');

  // FARTHEST_AVG_UNIQUE: [0, 0, 5, 9] -> avg=3.5 -> 0 is duplicate, 9 is unique & diff 5.5 -> Dung wins
  const cFar = createChallengeState(players, { startedAt: 1000, forcedQuestionId: 'FARTHEST_AVG_UNIQUE' });
  submitPick(cFar, 'p-0', 0, validIds, 1100);
  submitPick(cFar, 'p-1', 0, validIds, 1200);
  submitPick(cFar, 'p-2', 5, validIds, 1300);
  submitPick(cFar, 'p-3', 9, validIds, 1400);
  const rFar = resolveChallenge(cFar, players);
  assert.equal(rFar.winnerId, 'p-3');

  // EVEN_MAX_ODD_MIN:
  // Even sum: [2, 4, 6, 8] -> sum=20 (even) -> max unique 8 wins
  const cEven = createChallengeState(players, { startedAt: 1000, forcedQuestionId: 'EVEN_MAX_ODD_MIN' });
  submitPick(cEven, 'p-0', 2, validIds, 1100);
  submitPick(cEven, 'p-1', 4, validIds, 1200);
  submitPick(cEven, 'p-2', 6, validIds, 1300);
  submitPick(cEven, 'p-3', 8, validIds, 1400);
  assert.equal(resolveChallenge(cEven, players).winnerId, 'p-3');

  // Odd sum: [2, 4, 6, 7] -> sum=19 (odd) -> min unique 2 wins
  const cOdd = createChallengeState(players, { startedAt: 1000, forcedQuestionId: 'EVEN_MAX_ODD_MIN' });
  submitPick(cOdd, 'p-0', 2, validIds, 1100);
  submitPick(cOdd, 'p-1', 4, validIds, 1200);
  submitPick(cOdd, 'p-2', 6, validIds, 1300);
  submitPick(cOdd, 'p-3', 7, validIds, 1400);
  assert.equal(resolveChallenge(cOdd, players).winnerId, 'p-0');

  // SECRET_LAST_DIGIT: [9, 8, 7, 3] -> sum=27 -> last digit 7 -> Chi (7) wins
  const cLast = createChallengeState(players, { startedAt: 1000, forcedQuestionId: 'SECRET_LAST_DIGIT' });
  submitPick(cLast, 'p-0', 9, validIds, 1100);
  submitPick(cLast, 'p-1', 8, validIds, 1200);
  submitPick(cLast, 'p-2', 7, validIds, 1300);
  submitPick(cLast, 'p-3', 3, validIds, 1400);
  const rLast = resolveChallenge(cLast, players);
  assert.equal(rLast.winnerId, 'p-2');
  assert.equal(rLast.metrics.target, 7);
});

test('5. Tie-breaking by speed, identical-ms order fallback, all-duplicate fallback, partial & no picks, invalid inputs', () => {
  const players = makePlayers(['An', 'Binh', 'Chi']);
  const validIds = players.map((p) => p.id);

  // Input validation (reject empty string, null, out-of-range, float, duplicate submission)
  const cVal = createChallengeState(players, { startedAt: 1000, forcedQuestionId: 'NEAREST_AVG' });
  assert.equal(submitPick(cVal, 'p-0', '', validIds, 1100).ok, false);
  assert.equal(submitPick(cVal, 'p-0', null, validIds, 1100).ok, false);
  assert.equal(submitPick(cVal, 'p-0', -1, validIds, 1100).ok, false);
  assert.equal(submitPick(cVal, 'p-0', 10, validIds, 1100).ok, false);
  assert.equal(submitPick(cVal, 'p-0', 3.5, validIds, 1100).ok, false);
  assert.equal(submitPick(cVal, 'p-0', 4, validIds, 1200).ok, true);
  assert.equal(submitPick(cVal, 'p-0', 5, validIds, 1250).ok, false);

  // Same-distance tie broken by fastest timestamp (Binh submits 5 earlier than An's 3 when target avg=4)
  const cTie = createChallengeState(players, { startedAt: 1000, forcedQuestionId: 'NEAREST_AVG' });
  submitPick(cTie, 'p-1', 5, validIds, 1150);
  submitPick(cTie, 'p-0', 3, validIds, 1300);
  submitPick(cTie, 'p-2', 4, validIds, 1400);
  // Wait: avg of [3,5,4] = 4 so p-2 is exact 0; test 2-way tie with SECRET_LAST_DIGIT instead:
  const cTie2 = createChallengeState(players, { startedAt: 1000, forcedQuestionId: 'SECRET_LAST_DIGIT' });
  // [6, 4, 9] -> sum=19 -> target=9 -> wait let's tie [5, 3, 2] -> sum=10 -> target=0 -> diff 2 (p-2) wins.
  // [4, 2, 0] -> sum=6 -> target=6 -> diffs: 2, 4, 6.
  // [5, 5, 5] -> sum=15 -> target=5 -> all diff=0, fastest wins!
  submitPick(cTie2, 'p-1', 5, validIds, 1120);
  submitPick(cTie2, 'p-0', 5, validIds, 1200);
  submitPick(cTie2, 'p-2', 5, validIds, 1200);
  const rTie2 = resolveChallenge(cTie2, players);
  assert.equal(rTie2.winnerId, 'p-1');
  assert.equal(rTie2.tieBrokenBySpeed, true);

  // Identical timestamp tie broken by submission order
  const cOrder = createChallengeState(players, { startedAt: 1000, forcedQuestionId: 'SECRET_LAST_DIGIT' });
  submitPick(cOrder, 'p-2', 5, validIds, 1500);
  submitPick(cOrder, 'p-0', 5, validIds, 1500);
  submitPick(cOrder, 'p-1', 5, validIds, 1500);
  const rOrder = resolveChallenge(cOrder, players);
  assert.equal(rOrder.winnerId, 'p-2');

  // All duplicates in MAX_UNIQUE -> fastest wins
  const cDup = createChallengeState(players, { startedAt: 1000, forcedQuestionId: 'MAX_UNIQUE' });
  submitPick(cDup, 'p-2', 8, validIds, 1100);
  submitPick(cDup, 'p-0', 8, validIds, 1200);
  submitPick(cDup, 'p-1', 8, validIds, 1300);
  const rDup = resolveChallenge(cDup, players);
  assert.equal(rDup.winnerId, 'p-2');
  assert.equal(rDup.fallbackReason, 'ALL_DUPLICATE');

  // Partial participation (only p-1 and p-2 picked)
  const cPartial = createChallengeState(players, { startedAt: 1000, forcedQuestionId: 'MAX_UNIQUE' });
  submitPick(cPartial, 'p-1', 3, validIds, 1100);
  submitPick(cPartial, 'p-2', 6, validIds, 1200);
  const rPartial = resolveChallenge(cPartial, players);
  assert.equal(rPartial.winnerId, 'p-2');
  assert.equal(rPartial.entries.find((e) => e.playerId === 'p-0').number, null);

  // No picks at all -> random valid player
  const cNone = createChallengeState(players, { startedAt: 1000, forcedQuestionId: 'MAX_UNIQUE' });
  const rNone = resolveChallenge(cNone, players);
  assert.equal(rNone.fallbackReason, 'NO_PICKS');
  assert.ok(validIds.includes(rNone.winnerId));
});

test('6. Privacy sanitization hides other players picks during PICK and exposes full result during RESULT', () => {
  const players = makePlayers(['An', 'Binh', 'Chi']);
  const validIds = players.map((p) => p.id);
  const ch = createChallengeState(players, { startedAt: 1000, forcedQuestionId: 'MAX_UNIQUE' });

  submitPick(ch, 'p-0', 9, validIds, 1100);

  const viewAn = sanitizeChallengeForPlayer(ch, false, 'p-0', 3);
  const viewBinh = sanitizeChallengeForPlayer(ch, false, 'p-1', 3);
  assert.equal(viewAn.stage, 'PICK');
  assert.equal(viewAn.myPick.number, 9);
  assert.equal(viewBinh.myPick, null);
  assert.deepEqual(viewBinh.pickedIds, ['p-0']);
  assert.equal(viewBinh.result, null);

  submitPick(ch, 'p-1', 7, validIds, 1200);
  submitPick(ch, 'p-2', 5, validIds, 1300);
  ch.result = resolveChallenge(ch, players);

  const resView = sanitizeChallengeForPlayer(ch, true, 'p-1', 3);
  assert.equal(resView.stage, 'RESULT');
  assert.equal(resView.result.winnerId, 'p-0');
  assert.equal(resView.result.entries.length, 3);
});

test('7. Coup integration: startGame -> FIRST_PLAYER_PICK -> early finish -> FIRST_PLAYER_RESULT -> WAITING_ACTION & timeout', async (t) => {
  const mgr = createRoomManager(() => {}, {
    coup: {
      FIRST_PLAYER_PICK: 60,
      FIRST_PLAYER_RESULT: 40,
      WAITING_ACTION: 60000,
    },
  });
  const room = mgr.createRoom('COUPFP');
  t.after(() => mgr.destroyRoom(room));

  const p0 = mgr.addPlayer(room, 'An', 's0').player;
  const p1 = mgr.addPlayer(room, 'Binh', 's1').player;
  const p2 = mgr.addPlayer(room, 'Chi', 's2').player;

  assert.equal(mgr.startGame(room, p0.id).ok, true);
  assert.equal(room.phase, PHASES.FIRST_PLAYER_PICK);

  // Force deterministic question to verify winnerIndex becomes Turn 1 actor
  room.firstPlayerChallenge.questionId = 'MAX_UNIQUE';
  assert.equal(mgr.handleGameEvent(room, p0.id, 'game:firstPlayerPick', { number: 4 }).ok, true);
  assert.equal(mgr.handleGameEvent(room, p1.id, 'game:firstPlayerPick', { number: 8 }).ok, true);
  assert.equal(room.phase, PHASES.FIRST_PLAYER_PICK);
  assert.equal(mgr.handleGameEvent(room, p2.id, 'game:firstPlayerPick', { number: 3 }).ok, true);

  // Early finish!
  assert.equal(room.phase, PHASES.FIRST_PLAYER_RESULT);
  assert.equal(room.firstPlayerChallenge.result.winnerId, p1.id);

  // Auto-transitions to WAITING_ACTION after RESULT timer
  assert.equal(await waitForCondition(() => room.phase === PHASES.WAITING_ACTION), true);
  assert.equal(room.players[room.currentTurnIndex].id, p1.id);

  // Verify timeout auto-resolve works when nobody picks
  room.phase = PHASES.GAME_OVER;
  assert.equal(mgr.restartToLobby(room, p0.id).ok, true);
  assert.equal(mgr.startGame(room, p0.id).ok, true);
  assert.equal(room.phase, PHASES.FIRST_PLAYER_PICK);
  assert.equal(await waitForCondition(() => room.phase === PHASES.FIRST_PLAYER_RESULT), true);
  assert.equal(await waitForCondition(() => room.phase === PHASES.WAITING_ACTION), true);
});

test('8. Secret Hitler integration: SH_ROLE_REVEAL -> SH_FIRST_PRESIDENT_PICK -> SH_FIRST_PRESIDENT_RESULT -> SH_NOMINATE round 1', async (t) => {
  const mgr = createRoomManager(() => {}, {
    secretHitler: {
      ROLE_REVEAL: 60000,
      FIRST_PLAYER_PICK: 60000,
      FIRST_PLAYER_RESULT: 40,
      NOMINATE: 60000,
    },
  });
  const room = mgr.createRoom('SHFP1');
  t.after(() => mgr.destroyRoom(room));

  const players = ['A', 'B', 'C', 'D', 'E'].map((n, i) => mgr.addPlayer(room, n, `s-${i}`).player);
  assert.equal(mgr.selectGame(room, players[0].id, GAME_TYPES.SECRET_HITLER).ok, true);
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  assert.equal(room.phase, SH_PHASES.SH_ROLE_REVEAL);

  assert.equal(mgr.handleGameEvent(room, players[0].id, 'sh:skipReveal', {}).ok, true);
  assert.equal(room.phase, SH_PHASES.SH_FIRST_PRESIDENT_PICK);

  room.sh.firstPlayerChallenge.questionId = 'MIN_UNIQUE';
  assert.equal(mgr.handleGameEvent(room, players[0].id, 'sh:firstPresidentPick', { number: 7 }).ok, true);
  assert.equal(mgr.handleGameEvent(room, players[1].id, 'sh:firstPresidentPick', { number: 5 }).ok, true);
  assert.equal(mgr.handleGameEvent(room, players[2].id, 'sh:firstPresidentPick', { number: 2 }).ok, true);
  assert.equal(mgr.handleGameEvent(room, players[3].id, 'sh:firstPresidentPick', { number: 9 }).ok, true);
  assert.equal(mgr.handleGameEvent(room, players[4].id, 'sh:firstPresidentPick', { number: 6 }).ok, true);

  assert.equal(room.phase, SH_PHASES.SH_FIRST_PRESIDENT_RESULT);
  assert.equal(room.sh.firstPlayerChallenge.result.winnerId, players[2].id);

  assert.equal(await waitForCondition(() => room.phase === SH_PHASES.SH_NOMINATE), true);
  assert.equal(room.sh.presidentIndex, 2);
  assert.equal(room.sh.round, 1);
});
