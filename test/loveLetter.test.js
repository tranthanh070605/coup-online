'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  LL_LIMITS,
  LL_DECK_MODES,
  LL_PHASES,
  LL_DEFAULT_TIMERS_MS,
  LL_CARDS,
  LL_CARD_LIST,
  getTargetTokens,
  getEffectiveDeckSize,
  createDeck,
  createDefaultLLConfig,
  validateLLConfig,
  mustDiscardCountess,
  getValidGuessValues,
  getLegalTargetsForCard,
  resolveShowdownWinners,
} = require('../game/loveLetter/rules');

test('deckComposition creates exact 16-card classic and 32-card 17-class premium decks', () => {
  assert.equal(LL_LIMITS.MIN, 2);
  assert.equal(LL_LIMITS.MAX, 8);
  assert.equal(Object.keys(LL_CARDS).length, 17);
  assert.equal(LL_CARD_LIST.length, 17);
  assert.equal(LL_DEFAULT_TIMERS_MS.FIRST_PLAYER_PICK, 90000);
  assert.equal(LL_DEFAULT_TIMERS_MS.PLAY_CARD, 90000);
  assert.equal(LL_DEFAULT_TIMERS_MS.RESOLVE_CARD, 25000);
  assert.equal(LL_DEFAULT_TIMERS_MS.ROUND_OVER, 12000);

  const deck16 = createDeck(16);
  assert.equal(deck16.length, 16);
  const counts16 = deck16.reduce((acc, c) => {
    acc[c.id] = (acc[c.id] || 0) + 1;
    return acc;
  }, {});
  assert.deepEqual(counts16, {
    GUARD: 5,
    PRIEST: 2,
    BARON: 2,
    HANDMAID: 2,
    PRINCE: 2,
    KING: 1,
    COUNTESS: 1,
    PRINCESS: 1,
  });

  const deck32 = createDeck(32);
  assert.equal(deck32.length, 32);
  const counts32 = deck32.reduce((acc, c) => {
    acc[c.id] = (acc[c.id] || 0) + 1;
    return acc;
  }, {});
  assert.deepEqual(counts32, {
    ASSASSIN: 1,
    JESTER: 1,
    GUARD: 8,
    PRIEST: 2,
    CARDINAL: 2,
    BARON: 2,
    BARONESS: 2,
    HANDMAID: 2,
    SYCOPHANT: 2,
    PRINCE: 2,
    COUNT: 2,
    KING: 1,
    CONSTABLE: 1,
    COUNTESS: 1,
    DOWAGER_QUEEN: 1,
    PRINCESS: 1,
    BISHOP: 1,
  });
});

test('targetTokensAndDeckSize returns official targets and deck sizes', () => {
  assert.equal(getTargetTokens(2), 7);
  assert.equal(getTargetTokens(3), 5);
  assert.equal(getTargetTokens(4), 4);
  assert.equal(getTargetTokens(5), 4);
  assert.equal(getTargetTokens(8), 4);

  assert.equal(getEffectiveDeckSize(3, LL_DECK_MODES.AUTO), 16);
  assert.equal(getEffectiveDeckSize(3, LL_DECK_MODES.PREMIUM_32), 32);
  assert.equal(getEffectiveDeckSize(5, LL_DECK_MODES.AUTO), 32);

  const def = createDefaultLLConfig();
  assert.equal(def.deckMode, LL_DECK_MODES.AUTO);
  assert.equal(def.turnTimeoutSec, 90);
  const locked5p = validateLLConfig({ deckMode: LL_DECK_MODES.AUTO, turnTimeoutSec: 120 }, 5);
  assert.equal(locked5p.ok, true);
  assert.equal(locked5p.config.turnTimeoutSec, 120);
  const badTimeout = validateLLConfig({ turnTimeoutSec: 45 }, 4);
  assert.equal(badTimeout.ok, false);

  assert.deepEqual(getValidGuessValues(16), [2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(getValidGuessValues(32), [0, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test('mustDiscardCountess triggers only for King or Prince', () => {
  assert.equal(mustDiscardCountess([{ id: 'COUNTESS' }, { id: 'KING' }]), true);
  assert.equal(mustDiscardCountess([{ id: 'PRINCE' }, { id: 'COUNTESS' }]), true);
  assert.equal(mustDiscardCountess([{ id: 'COUNTESS' }, { id: 'CONSTABLE' }]), false);
  assert.equal(mustDiscardCountess([{ id: 'COUNTESS' }, { id: 'COUNT' }]), false);
  assert.equal(mustDiscardCountess([{ id: 'KING' }, { id: 'PRINCE' }]), false);
});

test('getLegalTargetsForCard enforces Sycophant and no-target fallback', () => {
  const playersProtected = [
    { id: 'p1', alive: true, protected: false },
    { id: 'p2', alive: true, protected: true },
    { id: 'p3', alive: false, protected: false },
  ];

  const guardNoTarget = getLegalTargetsForCard('GUARD', 'p1', playersProtected, null);
  assert.equal(guardNoTarget.mode, 'OTHER_ONE');
  assert.deepEqual(guardNoTarget.eligibleIds, []);
  assert.equal(guardNoTarget.canPlayWithNoTarget, true);

  const princeSelfOnly = getLegalTargetsForCard('PRINCE', 'p1', playersProtected, null);
  assert.equal(princeSelfOnly.mode, 'ANY_ONE');
  assert.deepEqual(princeSelfOnly.eligibleIds, ['p1']);
  assert.equal(princeSelfOnly.canPlayWithNoTarget, false);

  const cardinalFew = getLegalTargetsForCard('CARDINAL', 'p1', playersProtected, null);
  assert.equal(cardinalFew.mode, 'TWO_ANY');
  assert.equal(cardinalFew.canPlayWithNoTarget, true);

  const playersOpen = [
    { id: 'p1', alive: true, protected: false },
    { id: 'p2', alive: true, protected: false },
    { id: 'p3', alive: true, protected: false },
  ];

  assert.equal(getLegalTargetsForCard('GUARD', 'p1', playersOpen, 'p2').forcedTargetId, 'p2');
  assert.equal(getLegalTargetsForCard('CARDINAL', 'p1', playersOpen, 'p2').forcedTargetId, 'p2');
  assert.equal(getLegalTargetsForCard('PRINCE', 'p1', playersOpen, 'p2').forcedTargetId, 'p2');

  // Self marked with Sycophant: bypassed for OTHER_ONE (Guard), enforced for ANY_ONE (Prince) & TWO_ANY (Cardinal)
  assert.equal(getLegalTargetsForCard('GUARD', 'p1', playersOpen, 'p1').forcedTargetId, null);
  assert.equal(getLegalTargetsForCard('PRINCE', 'p1', playersOpen, 'p1').forcedTargetId, 'p1');
  assert.equal(getLegalTargetsForCard('CARDINAL', 'p1', playersOpen, 'p1').forcedTargetId, 'p1');

  // Protected Sycophant target is bypassed
  assert.equal(getLegalTargetsForCard('GUARD', 'p1', playersProtected, 'p2').forcedTargetId, null);
  assert.equal(getLegalTargetsForCard('HANDMAID', 'p1', playersOpen, 'p2').mode, 'NONE');
  assert.equal(LL_PHASES.LL_PLAY_CARD, 'LL_PLAY_CARD');
});

test('resolveShowdownWinners enforces Princess beats Bishop, Count bonuses, and discard-sum tiebreaker', () => {
  // Princess (8) beats Bishop (9)
  const res1 = resolveShowdownWinners([
    { id: 'p1', hand: [{ id: 'PRINCESS', value: 8 }], discards: [] },
    { id: 'p2', hand: [{ id: 'BISHOP', value: 9 }], discards: [] },
  ]);
  assert.deepEqual(res1.winners.map((w) => w.id), ['p1']);

  // Non-Bishop with Dowager Queen (7) + 2 Count in discards = 9 beats Princess (8), while Bishop (9) still loses to Princess (8)
  const res2 = resolveShowdownWinners([
    { id: 'p1', hand: [{ id: 'PRINCESS', value: 8 }], discards: [{ id: 'GUARD', value: 1 }] },
    { id: 'p2', hand: [{ id: 'BISHOP', value: 9 }], discards: [{ id: 'KING', value: 6 }] },
    {
      id: 'p3',
      hand: [{ id: 'DOWAGER_QUEEN', value: 7 }],
      discards: [
        { id: 'COUNT', value: 5 },
        { id: 'COUNT', value: 5 },
      ],
    },
  ]);
  assert.deepEqual(res2.winners.map((w) => w.id), ['p3']);

  // Equal effective value (King 6 + Count = 7 vs Dowager Queen 7) breaks tie by discard sum
  const res3 = resolveShowdownWinners([
    {
      id: 'p1',
      hand: [{ id: 'KING', value: 6 }],
      discards: [{ id: 'COUNT', value: 5 }],
    },
    {
      id: 'p2',
      hand: [{ id: 'DOWAGER_QUEEN', value: 7 }],
      discards: [{ id: 'PRINCE', value: 5 }, { id: 'PRIEST', value: 2 }],
    },
  ]);
  assert.deepEqual(res3.winners.map((w) => w.id), ['p2']);

  // Equal effective value & equal discard sum -> both win
  const res4 = resolveShowdownWinners([
    { id: 'p1', hand: [{ id: 'BARON', value: 3 }], discards: [{ id: 'GUARD', value: 1 }] },
    { id: 'p2', hand: [{ id: 'BARONESS', value: 3 }], discards: [{ id: 'GUARD', value: 1 }] },
  ]);
  assert.deepEqual(res4.winners.map((w) => w.id), ['p1', 'p2']);
});

const { createRoomManager } = require('../game/roomManager');

const FAST_LL_TIMERS = {
  FIRST_PLAYER_PICK: 60000,
  FIRST_PLAYER_RESULT: 60000,
  PLAY_CARD: 60000,
  RESOLVE_CARD: 60000,
  ROUND_OVER: 60000,
};

function makeCard(id, tag = 't') {
  const def = LL_CARDS[id];
  assert.ok(def, `Unknown card ${id}`);
  return {
    uid: `test-${id.toLowerCase()}-${tag}-${Math.random().toString(36).slice(2, 6)}`,
    id: def.id,
    value: def.value,
    name: def.name,
  };
}

function setupLLGame(t, names, options = {}) {
  const timersOverride = options.useDefaultTimers ? {} : { loveLetter: { ...FAST_LL_TIMERS, ...(options.timers || {}) } };
  const mgr = createRoomManager(() => {}, timersOverride);
  const room = mgr.createRoom('LL01');
  t.after(() => mgr.destroyRoom(room));

  const players = names.map((name, idx) => {
    const res = mgr.addPlayer(room, name, `sock-${idx}`);
    assert.equal(res.ok, true);
    return res.player;
  });

  const sel = mgr.selectGame(room, players[0].id, 'love-letter');
  assert.equal(sel.ok, true, sel.error);

  if (options.config) {
    const cfg = mgr.updateConfig(room, players[0].id, options.config);
    assert.equal(cfg.ok, true, cfg.error);
  }

  const started = mgr.startGame(room, players[0].id);
  assert.equal(started.ok, true, started.error);

  if (!options.stayInFirstPlayerChallenge) {
    assert.equal(room.phase, LL_PHASES.LL_FIRST_PLAYER_PICK);
    players.forEach((p, idx) => {
      assert.equal(mgr.handleGameEvent(room, p.id, 'll:firstPlayerPick', { number: idx % 10 }).ok, true);
    });
    assert.equal(room.phase, LL_PHASES.LL_FIRST_PLAYER_RESULT);
    assert.equal(mgr.handleGameEvent(room, players[0].id, 'll:skipFirstPlayerResult', {}).ok, true);
    assert.equal(room.phase, LL_PHASES.LL_PLAY_CARD);
  }

  return { mgr, room, players };
}

function setTurnHands(room, activeIndex, handsByPlayerId, deckCards = [], burnedHidden = null) {
  room.ll.currentTurnIndex = activeIndex;
  room.players.forEach((p) => {
    p.alive = true;
    const ps = room.ll.playerState[p.id];
    ps.protected = false;
    ps.discards = [];
    ps.hand = (handsByPlayerId[p.id] || []).slice();
  });
  room.ll.deck = deckCards.slice();
  if (burnedHidden !== undefined) {
    room.ll.burnedHiddenCard = burnedHidden;
  }
  room.ll.jesterMark = null;
  room.ll.sycophantTargetId = null;
  room.ll.pendingResolve = null;
}

test('Lobby config & 2p vs 3+p setup', (t) => {
  const { mgr, room, players } = setupLLGame(t, ['An', 'Binh'], {
    config: { deckMode: LL_DECK_MODES.PREMIUM_32, turnTimeoutSec: 120 },
  });
  assert.equal(room.ll.deckSize, 32);
  assert.equal(room.ll.targetTokens, 7);
  assert.equal(room.ll.turnTimeoutSec, 120);
  assert.ok(room.ll.burnedHiddenCard);
  assert.equal(room.ll.burnedFaceUpCards.length, 3);

  const mgr5 = createRoomManager(() => {}, { loveLetter: FAST_LL_TIMERS });
  const r5 = mgr5.createRoom('LL05');
  t.after(() => mgr5.destroyRoom(r5));
  const p5 = ['A', 'B', 'C', 'D', 'E'].map((n, i) => mgr5.addPlayer(r5, n, `s-${i}`).player);
  assert.equal(mgr5.selectGame(r5, p5[0].id, 'love-letter').ok, true);
  assert.equal(mgr5.startGame(r5, p5[0].id).ok, true);
  assert.equal(r5.ll.deckSize, 32);
  assert.equal(r5.ll.targetTokens, 4);
  assert.ok(r5.ll.burnedHiddenCard);
  assert.equal(r5.ll.burnedFaceUpCards.length, 0);
});

test('Round 1 90s first-player challenge & Round 2 winner starts first', (t) => {
  const { mgr, room, players } = setupLLGame(t, ['An', 'Binh', 'Chi'], {
    useDefaultTimers: true,
    stayInFirstPlayerChallenge: true,
  });
  assert.equal(room.phase, LL_PHASES.LL_FIRST_PLAYER_PICK);
  const remaining = room.ll.timerEndsAt - Date.now();
  assert.ok(remaining >= 85000 && remaining <= 91000, `Expected ~90000ms, got ${remaining}`);

  players.forEach((p, idx) => {
    assert.equal(mgr.handleGameEvent(room, p.id, 'll:firstPlayerPick', { number: idx }).ok, true);
  });
  assert.equal(room.phase, LL_PHASES.LL_FIRST_PLAYER_RESULT);
  assert.equal(mgr.handleGameEvent(room, players[0].id, 'll:skipFirstPlayerResult', {}).ok, true);
  assert.equal(room.phase, LL_PHASES.LL_PLAY_CARD);

  const active = room.players[room.ll.currentTurnIndex];
  assert.equal(room.ll.playerState[active.id].hand.length, 2);

  // Force Round 1 win for Chi (players[2])
  setTurnHands(
    room,
    0,
    {
      [players[0].id]: [makeCard('PRINCESS'), makeCard('GUARD')],
      [players[1].id]: [makeCard('PRINCESS')],
      [players[2].id]: [makeCard('PRIEST')],
    },
    [makeCard('GUARD')],
  );
  // An plays Princess -> eliminated; Binh plays/eliminated -> only Chi left -> round over
  assert.equal(mgr.handleGameEvent(room, players[0].id, 'll:playCard', { cardIndex: 0 }).ok, true);
  assert.equal(players[0].alive, false);
  // Next turn is players[1], give them Princess drawn or eliminate via Guard from Chi
  room.ll.currentTurnIndex = 2;
  room.ll.playerState[players[2].id].hand = [makeCard('GUARD'), makeCard('PRIEST')];
  assert.equal(
    mgr.handleGameEvent(room, players[2].id, 'll:playCard', {
      cardIndex: 0,
      targetIds: [players[1].id],
      guessValue: 8,
    }).ok,
    true,
  );
  assert.equal(room.phase, LL_PHASES.LL_ROUND_OVER);
  assert.equal(room.ll.playerState[players[2].id].tokens, 1);

  assert.equal(mgr.handleGameEvent(room, players[0].id, 'll:nextRound', {}).ok, true);
  assert.equal(room.phase, LL_PHASES.LL_PLAY_CARD);
  assert.equal(room.ll.round, 2);
  assert.equal(room.players[room.ll.currentTurnIndex].id, players[2].id);
});

test('Guard hit/miss & Countess forced discard & Princess self-discard', (t) => {
  const { mgr, room, players } = setupLLGame(t, ['An', 'Binh', 'Chi']);
  const [p1, p2, p3] = players;

  setTurnHands(
    room,
    0,
    {
      [p1.id]: [makeCard('COUNTESS'), makeCard('PRINCE')],
      [p2.id]: [makeCard('BARON')],
      [p3.id]: [makeCard('PRIEST')],
    },
    [makeCard('GUARD'), makeCard('GUARD'), makeCard('GUARD')],
  );

  // Forced Countess check
  const badPlay = mgr.handleGameEvent(room, p1.id, 'll:playCard', {
    cardIndex: 1,
    targetIds: [p2.id],
  });
  assert.equal(badPlay.ok, false);
  assert.equal(mgr.handleGameEvent(room, p1.id, 'll:playCard', { cardIndex: 0 }).ok, true);

  // p2 turn (drew GUARD -> index 1), guesses p3 has BARON (wrong)
  room.ll.playerState[p2.id].hand = [makeCard('BARON'), makeCard('GUARD')];
  assert.equal(
    mgr.handleGameEvent(room, p2.id, 'll:playCard', {
      cardIndex: 1,
      targetIds: [p3.id],
      guessValue: 3,
    }).ok,
    true,
  );
  assert.equal(p3.alive, true);

  // p3 turn: Guard hits p2's BARON (3)
  room.ll.playerState[p3.id].hand = [makeCard('PRIEST'), makeCard('GUARD')];
  assert.equal(
    mgr.handleGameEvent(room, p3.id, 'll:playCard', {
      cardIndex: 1,
      targetIds: [p2.id],
      guessValue: 3,
    }).ok,
    true,
  );
  assert.equal(p2.alive, false);

  // p1 turn: voluntarily plays PRINCESS -> self-eliminated -> p3 wins round
  room.ll.playerState[p1.id].hand = [makeCard('PRINCESS'), makeCard('GUARD')];
  assert.equal(mgr.handleGameEvent(room, p1.id, 'll:playCard', { cardIndex: 0 }).ok, true);
  assert.equal(p1.alive, false);
  assert.equal(room.phase, LL_PHASES.LL_ROUND_OVER);
  assert.equal(room.ll.playerState[p3.id].tokens, 1);
});

test('Assassin counter-kills Guard regardless of guess, draws hidden card on empty deck, and triggers Guard player Constable', (t) => {
  const { mgr, room, players } = setupLLGame(t, ['An', 'Binh', 'Chi'], {
    config: { deckMode: LL_DECK_MODES.PREMIUM_32 },
  });
  const [p1, p2, p3] = players;
  const hiddenCard = makeCard('KING', 'hidden');

  setTurnHands(
    room,
    0,
    {
      [p1.id]: [makeCard('GUARD'), makeCard('PRIEST')],
      [p2.id]: [makeCard('ASSASSIN')],
      [p3.id]: [makeCard('BARON')],
    },
    [],
    hiddenCard,
  );
  room.ll.playerState[p1.id].discards.push(makeCard('CONSTABLE'));

  // p1 guesses 8 (Princess), NOT 0 — Assassin STILL counter-kills Guard!
  const res = mgr.handleGameEvent(room, p1.id, 'll:playCard', {
    cardIndex: 0,
    targetIds: [p2.id],
    guessValue: 8,
  });
  assert.equal(res.ok, true, res.error);
  assert.equal(p1.alive, false);
  assert.equal(room.ll.playerState[p1.id].tokens, 1, 'Guard player Constable should trigger');
  assert.equal(p2.alive, true);
  assert.equal(room.ll.playerState[p2.id].hand[0].id, 'KING');
  assert.equal(room.ll.playerState[p2.id].discards.some((c) => c.id === 'ASSASSIN'), true);
  assert.equal(room.ll.burnedHiddenCard, null);
});

test('Priest, Baroness (1 & 2 targets), Cardinal (swap + PEEK_PICK + self-swap auto-peek), King', (t) => {
  const { mgr, room, players } = setupLLGame(t, ['An', 'Binh', 'Chi', 'Dung'], {
    config: { deckMode: LL_DECK_MODES.PREMIUM_32 },
  });
  const [p1, p2, p3, p4] = players;

  setTurnHands(
    room,
    0,
    {
      [p1.id]: [makeCard('PRIEST'), makeCard('BARONESS')],
      [p2.id]: [makeCard('KING')],
      [p3.id]: [makeCard('PRINCESS')],
      [p4.id]: [makeCard('COUNT')],
    },
    [makeCard('GUARD'), makeCard('GUARD'), makeCard('GUARD'), makeCard('GUARD'), makeCard('GUARD')],
  );

  // Priest peeks p2
  assert.equal(mgr.handleGameEvent(room, p1.id, 'll:playCard', { cardIndex: 0, targetIds: [p2.id] }).ok, true);
  assert.equal(room.phase, LL_PHASES.LL_RESOLVE_CARD);
  assert.equal(room.ll.pendingResolve.kind, 'PRIEST_PEEK');
  const p1View = mgr.sanitizeStateForPlayer(room, p1.id);
  assert.equal(p1View.pendingResolve.revealedCards[0].card.id, 'KING');
  assert.equal(mgr.handleGameEvent(room, p1.id, 'll:resolveAction', { action: 'ACK' }).ok, true);
  assert.equal(room.phase, LL_PHASES.LL_PLAY_CARD);

  // p2 plays Baroness on 2 targets (p3, p4)
  room.ll.playerState[p2.id].hand = [makeCard('BARONESS'), makeCard('PRIEST')];
  assert.equal(
    mgr.handleGameEvent(room, p2.id, 'll:playCard', { cardIndex: 0, targetIds: [p3.id, p4.id] }).ok,
    true,
  );
  assert.equal(room.phase, LL_PHASES.LL_RESOLVE_CARD);
  assert.equal(room.ll.pendingResolve.kind, 'BARONESS_PEEK');
  assert.equal(mgr.sanitizeStateForPlayer(room, p2.id).pendingResolve.revealedCards.length, 2);
  assert.equal(mgr.handleGameEvent(room, p2.id, 'll:resolveAction', { action: 'ACK' }).ok, true);

  // p3 plays Cardinal on two OTHER players (p1, p2) -> swaps their hands, enters CARDINAL_PEEK_PICK -> CARDINAL_PEEK_SHOW
  const p1CardBefore = room.ll.playerState[p1.id].hand[0].id;
  const p2CardBefore = room.ll.playerState[p2.id].hand[0].id;
  room.ll.playerState[p3.id].hand = [makeCard('CARDINAL'), makeCard('GUARD')];
  assert.equal(
    mgr.handleGameEvent(room, p3.id, 'll:playCard', { cardIndex: 0, targetIds: [p1.id, p2.id] }).ok,
    true,
  );
  assert.equal(room.ll.playerState[p1.id].hand[0].id, p2CardBefore);
  assert.equal(room.ll.playerState[p2.id].hand[0].id, p1CardBefore);
  assert.equal(room.phase, LL_PHASES.LL_RESOLVE_CARD);
  assert.equal(room.ll.pendingResolve.kind, 'CARDINAL_PEEK_PICK');
  assert.equal(mgr.handleGameEvent(room, p3.id, 'll:resolveAction', { action: 'PEEK_PICK', targetId: p1.id }).ok, true);
  assert.equal(room.ll.pendingResolve.kind, 'CARDINAL_PEEK_SHOW');
  assert.equal(mgr.sanitizeStateForPlayer(room, p3.id).pendingResolve.revealedCards[0].card.id, p2CardBefore);
  assert.equal(mgr.handleGameEvent(room, p3.id, 'll:resolveAction', { action: 'ACK' }).ok, true);

  // p4 plays Cardinal on SELF + p1 -> swaps and goes straight to CARDINAL_PEEK_SHOW (no PEEK_PICK)
  room.ll.playerState[p4.id].hand = [makeCard('CARDINAL'), makeCard('GUARD')];
  assert.equal(
    mgr.handleGameEvent(room, p4.id, 'll:playCard', { cardIndex: 0, targetIds: [p4.id, p1.id] }).ok,
    true,
  );
  assert.equal(room.ll.pendingResolve.kind, 'CARDINAL_PEEK_SHOW');
  assert.equal(room.ll.pendingResolve.revealedCards[0].playerId, p1.id);
  assert.equal(mgr.handleGameEvent(room, p4.id, 'll:resolveAction', { action: 'ACK' }).ok, true);

  // p1 plays King swapping with p4
  const p1HandOther = room.ll.playerState[p1.id].hand.find((c) => c.id !== 'KING') || makeCard('COUNTESS');
  room.ll.playerState[p1.id].hand = [makeCard('KING'), p1HandOther];
  const p4HandBefore = room.ll.playerState[p4.id].hand[0].id;
  assert.equal(mgr.handleGameEvent(room, p1.id, 'll:playCard', { cardIndex: 0, targetIds: [p4.id] }).ok, true);
  assert.equal(room.ll.playerState[p1.id].hand[0].id, p4HandBefore);
  assert.equal(room.ll.playerState[p4.id].hand[0].id, p1HandOther.id);
});

test('Baron & Dowager Queen comparison & privateNotices', (t) => {
  const { mgr, room, players } = setupLLGame(t, ['An', 'Binh', 'Chi'], {
    config: { deckMode: LL_DECK_MODES.PREMIUM_32 },
  });
  const [p1, p2, p3] = players;

  setTurnHands(
    room,
    0,
    {
      [p1.id]: [makeCard('BARON'), makeCard('PRINCE')],
      [p2.id]: [makeCard('PRIEST')],
      [p3.id]: [makeCard('DOWAGER_QUEEN')],
    },
    [makeCard('GUARD'), makeCard('GUARD'), makeCard('GUARD')],
  );
  // Count in discards must NOT count during Baron comparison
  room.ll.playerState[p2.id].discards.push(makeCard('COUNT'), makeCard('COUNT'));

  // p1 compares Prince (5) vs p2 Priest (2) -> p2 loses
  assert.equal(mgr.handleGameEvent(room, p1.id, 'll:playCard', { cardIndex: 0, targetIds: [p2.id] }).ok, true);
  assert.equal(p2.alive, false);
  assert.equal(mgr.sanitizeStateForPlayer(room, p1.id).privateNotices.length, 1);
  assert.equal(mgr.sanitizeStateForPlayer(room, p2.id).privateNotices.length, 1);
  assert.equal(mgr.sanitizeStateForPlayer(room, p3.id).privateNotices.length, 0);

  // p3 turn: Dowager Queen compares Guard (1) vs p1 Prince (5) -> higher (p1) eliminated
  room.ll.playerState[p3.id].hand = [makeCard('DOWAGER_QUEEN'), makeCard('GUARD')];
  assert.equal(mgr.handleGameEvent(room, p3.id, 'll:playCard', { cardIndex: 0, targetIds: [p1.id] }).ok, true);
  assert.equal(p1.alive, false);
  assert.equal(room.phase, LL_PHASES.LL_ROUND_OVER);
});

test('Handmaid shield & Sycophant enforces legal target on next card only and clears immediately', (t) => {
  const { mgr, room, players } = setupLLGame(t, ['An', 'Binh', 'Chi'], {
    config: { deckMode: LL_DECK_MODES.PREMIUM_32 },
  });
  const [p1, p2, p3] = players;

  setTurnHands(
    room,
    0,
    {
      [p1.id]: [makeCard('HANDMAID'), makeCard('GUARD')],
      [p2.id]: [makeCard('SYCOPHANT')],
      [p3.id]: [makeCard('GUARD')],
    },
    [
      makeCard('GUARD'),
      makeCard('GUARD'),
      makeCard('GUARD'),
      makeCard('GUARD'),
      makeCard('GUARD'),
      makeCard('GUARD'),
      makeCard('GUARD'),
    ],
  );

  // p1 plays Handmaid -> protected until start of p1's next turn
  assert.equal(mgr.handleGameEvent(room, p1.id, 'll:playCard', { cardIndex: 0 }).ok, true);
  assert.equal(room.ll.playerState[p1.id].protected, true);

  // p2 plays Sycophant targeting p3
  room.ll.playerState[p2.id].hand = [makeCard('SYCOPHANT'), makeCard('PRIEST')];
  assert.equal(mgr.handleGameEvent(room, p2.id, 'll:playCard', { cardIndex: 0, targetIds: [p3.id] }).ok, true);
  assert.equal(room.ll.sycophantTargetId, p3.id);

  // p3 turn: plays Guard; Sycophant target is p3 (self) so bypassed for Guard, p1 is Handmaid -> no target allowed!
  room.ll.playerState[p3.id].hand = [makeCard('GUARD'), makeCard('BARON')];
  // Can't target p1 (protected), p2 is valid though! So p3 MUST target p2 with Guard
  assert.equal(mgr.handleGameEvent(room, p3.id, 'll:playCard', { cardIndex: 0, targetIds: [] }).ok, false);
  assert.equal(
    mgr.handleGameEvent(room, p3.id, 'll:playCard', { cardIndex: 0, targetIds: [p2.id], guessValue: 8 }).ok,
    true,
  );
  assert.equal(room.ll.sycophantTargetId, null, 'Sycophant must clear after next card');

  // Now p1's turn starts -> Handmaid shield clears
  assert.equal(room.ll.playerState[p1.id].protected, false);

  // Next: p1 plays Sycophant on p3, then p2 tries to play Guard on p1 -> rejected, must target p3!
  room.ll.playerState[p1.id].hand = [makeCard('SYCOPHANT'), makeCard('PRIEST')];
  assert.equal(mgr.handleGameEvent(room, p1.id, 'll:playCard', { cardIndex: 0, targetIds: [p3.id] }).ok, true);
  room.ll.playerState[p2.id].hand = [makeCard('GUARD'), makeCard('PRIEST')];
  const blockedBySycophant = mgr.handleGameEvent(room, p2.id, 'll:playCard', {
    cardIndex: 0,
    targetIds: [p1.id],
    guessValue: 2,
  });
  assert.equal(blockedBySycophant.ok, false);
  assert.equal(
    mgr.handleGameEvent(room, p2.id, 'll:playCard', { cardIndex: 0, targetIds: [p3.id], guessValue: 8 }).ok,
    true,
  );
  assert.equal(room.ll.sycophantTargetId, null);

  // Sycophant clears even when next card is COUNT (no target)
  room.ll.playerState[p3.id].hand = [makeCard('SYCOPHANT'), makeCard('GUARD')];
  assert.equal(mgr.handleGameEvent(room, p3.id, 'll:playCard', { cardIndex: 0, targetIds: [p2.id] }).ok, true);
  assert.equal(room.ll.sycophantTargetId, p2.id);
  room.ll.playerState[p1.id].hand = [makeCard('COUNT'), makeCard('PRIEST')];
  assert.equal(mgr.handleGameEvent(room, p1.id, 'll:playCard', { cardIndex: 0 }).ok, true);
  assert.equal(room.ll.sycophantTargetId, null);
});

test('Prince self/other discard & Princess discard elimination', (t) => {
  const { mgr, room, players } = setupLLGame(t, ['An', 'Binh', 'Chi']);
  const [p1, p2, p3] = players;
  const hiddenCard = makeCard('KING', 'hidden');

  setTurnHands(
    room,
    0,
    {
      [p1.id]: [makeCard('PRINCE'), makeCard('GUARD')],
      [p2.id]: [makeCard('PRINCESS')],
      [p3.id]: [makeCard('PRIEST')],
    },
    [makeCard('GUARD')],
    hiddenCard,
  );

  // p1 forces p2 to discard Princess -> p2 eliminated without drawing
  assert.equal(mgr.handleGameEvent(room, p1.id, 'll:playCard', { cardIndex: 0, targetIds: [p2.id] }).ok, true);
  assert.equal(p2.alive, false);
  assert.equal(room.ll.burnedHiddenCard.id, 'KING');

  // p3 plays Prince on self -> discards Priest, draws burnedHiddenCard (King)
  room.ll.playerState[p3.id].hand = [makeCard('PRINCE'), makeCard('PRIEST')];
  assert.equal(mgr.handleGameEvent(room, p3.id, 'll:playCard', { cardIndex: 0, targetIds: [p3.id] }).ok, true);
  assert.equal(room.ll.playerState[p3.id].hand[0].id, 'KING');
  assert.equal(room.ll.burnedHiddenCard, null);
  // Deck is now 0 -> showdown between p1 (Guard 1) and p3 (King 6) -> p3 wins
  assert.equal(room.phase, LL_PHASES.LL_ROUND_OVER);
  assert.equal(room.ll.playerState[p3.id].tokens, 1);
});

test('Bishop guess +1 Heart & target keep vs redraw', (t) => {
  const { mgr, room, players } = setupLLGame(t, ['An', 'Binh', 'Chi'], {
    config: { deckMode: LL_DECK_MODES.PREMIUM_32 },
  });
  const [p1, p2, p3] = players;

  setTurnHands(
    room,
    0,
    {
      [p1.id]: [makeCard('BISHOP'), makeCard('GUARD')],
      [p2.id]: [makeCard('ASSASSIN')],
      [p3.id]: [makeCard('PRINCESS')],
    },
    [makeCard('BARON'), makeCard('KING')],
  );

  // Bishop guessing Assassin (0) does NOT trigger Assassin counter; grants +1 Heart & opens BISHOP_DECIDE
  assert.equal(
    mgr.handleGameEvent(room, p1.id, 'll:playCard', { cardIndex: 0, targetIds: [p2.id], guessValue: 0 }).ok,
    true,
  );
  assert.equal(p1.alive, true);
  assert.equal(room.ll.playerState[p1.id].tokens, 1);
  assert.equal(room.phase, LL_PHASES.LL_RESOLVE_CARD);
  assert.equal(room.ll.pendingResolve.kind, 'BISHOP_DECIDE');
  assert.equal(room.ll.pendingResolve.deciderId, p2.id);

  // p2 chooses KEEP
  assert.equal(mgr.handleGameEvent(room, p2.id, 'll:resolveAction', { action: 'BISHOP_KEEP' }).ok, true);
  assert.equal(room.ll.playerState[p2.id].hand[0].id, 'ASSASSIN');
  assert.equal(room.phase, LL_PHASES.LL_PLAY_CARD);

  // p2 plays Bishop (forced onto p3's Princess 8) -> p3 chooses REDRAW and is eliminated for discarding Princess!
  room.ll.playerState[p2.id].hand = [makeCard('BISHOP'), makeCard('GUARD')];
  assert.equal(
    mgr.handleGameEvent(room, p2.id, 'll:playCard', { cardIndex: 0, targetIds: [p3.id], guessValue: 8 }).ok,
    true,
  );
  assert.equal(room.ll.playerState[p2.id].tokens, 1);
  assert.equal(mgr.handleGameEvent(room, p3.id, 'll:resolveAction', { action: 'BISHOP_REDRAW' }).ok, true);
  assert.equal(p3.alive, false);
});

test('Constable rewards only when already in discards and can win mid-round', (t) => {
  const { mgr, room, players } = setupLLGame(t, ['An', 'Binh', 'Chi'], {
    config: { deckMode: LL_DECK_MODES.PREMIUM_32 },
  });
  const [p1, p2] = players;

  // Holding Constable in hand when eliminated gives 0 Hearts
  setTurnHands(
    room,
    0,
    {
      [p1.id]: [makeCard('GUARD'), makeCard('PRIEST')],
      [p2.id]: [makeCard('CONSTABLE')],
      [players[2].id]: [makeCard('GUARD')],
    },
    [makeCard('BARON'), makeCard('BARON')],
  );
  assert.equal(
    mgr.handleGameEvent(room, p1.id, 'll:playCard', { cardIndex: 0, targetIds: [p2.id], guessValue: 6 }).ok,
    true,
  );
  assert.equal(p2.alive, false);
  assert.equal(room.ll.playerState[p2.id].tokens, 0);

  // Having Constable ALREADY in discards when eliminated grants +1 Heart and can win match immediately
  room.ll.playerState[p2.id].tokens = 4; // target is 5 for 3 players
  setTurnHands(
    room,
    0,
    {
      [p1.id]: [makeCard('GUARD'), makeCard('PRIEST')],
      [p2.id]: [makeCard('BARON')],
      [players[2].id]: [makeCard('GUARD')],
    },
    [makeCard('BARON'), makeCard('BARON')],
  );
  room.ll.playerState[p2.id].discards.push(makeCard('CONSTABLE'));
  assert.equal(
    mgr.handleGameEvent(room, p1.id, 'll:playCard', { cardIndex: 0, targetIds: [p2.id], guessValue: 3 }).ok,
    true,
  );
  assert.equal(room.ll.playerState[p2.id].tokens, 5);
  assert.equal(room.phase, 'GAME_OVER');
  assert.deepEqual(room.ll.winnerIds, [p2.id]);
});

test('Jester reward & simultaneous Jester and round win tie starts full-table tiebreak round', (t) => {
  const { mgr, room, players } = setupLLGame(t, ['An', 'Binh', 'Chi'], {
    config: { deckMode: LL_DECK_MODES.PREMIUM_32 },
  });
  const [p1, p2, p3] = players;
  // Target for 3p is 5
  room.ll.playerState[p1.id].tokens = 4;
  room.ll.playerState[p2.id].tokens = 4;

  setTurnHands(
    room,
    0,
    {
      [p1.id]: [makeCard('JESTER'), makeCard('PRIEST')],
      [p2.id]: [makeCard('PRINCESS')],
      [p3.id]: [makeCard('PRIEST')],
    },
    [makeCard('GUARD'), makeCard('GUARD')],
  );

  // p1 puts Jester on p2
  assert.equal(mgr.handleGameEvent(room, p1.id, 'll:playCard', { cardIndex: 0, targetIds: [p2.id] }).ok, true);
  // p2 draws Guard and eliminates p1 (Jester owner eliminated, still eligible for Jester reward!)
  room.ll.playerState[p2.id].hand = [makeCard('PRINCESS'), makeCard('GUARD')];
  assert.equal(
    mgr.handleGameEvent(room, p2.id, 'll:playCard', { cardIndex: 1, targetIds: [p1.id], guessValue: 2 }).ok,
    true,
  );
  assert.equal(p1.alive, false);

  // p3 draws last card and plays Guard guessing wrong -> deck empty -> showdown p2 (8) vs p3 (2) -> p2 wins
  assert.equal(
    mgr.handleGameEvent(room, p3.id, 'll:playCard', { cardIndex: 1, targetIds: [p2.id], guessValue: 2 }).ok,
    true,
  );
  assert.equal(room.ll.playerState[p1.id].tokens, 5);
  assert.equal(room.ll.playerState[p2.id].tokens, 5);
  assert.equal(room.phase, LL_PHASES.LL_ROUND_OVER, 'Tie at >= targetTokens must trigger tiebreak round');

  // Start tiebreak round -> ALL 3 players play normally
  assert.equal(mgr.handleGameEvent(room, p1.id, 'll:nextRound', {}).ok, true);
  assert.equal(room.phase, LL_PHASES.LL_PLAY_CARD);
  assert.equal(players.every((p) => p.alive), true);
});

test('sanitizeStateForPlayer hides secret state and mutes eliminated players mid-round', (t) => {
  const { mgr, room, players } = setupLLGame(t, ['An', 'Binh', 'Chi'], {
    config: { deckMode: LL_DECK_MODES.PREMIUM_32 },
  });
  const [p1, p2, p3] = players;

  setTurnHands(
    room,
    0,
    {
      [p1.id]: [makeCard('PRIEST'), makeCard('GUARD')],
      [p2.id]: [makeCard('BARON')],
      [p3.id]: [makeCard('PRINCESS')],
    },
    [makeCard('KING'), makeCard('HANDMAID')],
    makeCard('COUNTESS', 'hidden'),
  );

  // Priest peek by p1 on p2
  assert.equal(mgr.handleGameEvent(room, p1.id, 'll:playCard', { cardIndex: 0, targetIds: [p2.id] }).ok, true);
  const view1 = mgr.sanitizeStateForPlayer(room, p1.id);
  const view2 = mgr.sanitizeStateForPlayer(room, p2.id);
  const view3 = mgr.sanitizeStateForPlayer(room, p3.id);

  assert.equal(view1.deck, undefined);
  assert.equal(view1.burnedHiddenCard, undefined);
  assert.equal(view1.hasHiddenBurned, true);
  assert.equal(view1.players.find((p) => p.id === p2.id).hand, undefined);
  assert.equal(view1.pendingResolve.revealedCards.length, 1);
  assert.equal(view3.pendingResolve.revealedCards, null);
  assert.equal(view2.pendingResolve.revealedCards, null);

  assert.equal(mgr.handleGameEvent(room, p1.id, 'll:resolveAction', { action: 'ACK' }).ok, true);

  // Eliminate p3 via p2 Guard
  room.ll.playerState[p2.id].hand = [makeCard('BARON'), makeCard('GUARD')];
  assert.equal(
    mgr.handleGameEvent(room, p2.id, 'll:playCard', { cardIndex: 1, targetIds: [p3.id], guessValue: 8 }).ok,
    true,
  );
  assert.equal(p3.alive, false);

  // Eliminated player muted mid-round on chat & react
  assert.equal(mgr.handleGameEvent(room, p3.id, 'll:chat', { text: 'spoiler' }).ok, false);
  assert.equal(
    mgr.handleGameEvent(room, p3.id, 'll:react', { targetId: p1.id, reaction: 'SUSPECT' }).ok,
    false,
  );
  assert.equal(mgr.handleGameEvent(room, p1.id, 'll:chat', { text: 'hello' }).ok, true);
  assert.equal(
    mgr.handleGameEvent(room, p1.id, 'll:react', { targetId: p2.id, reaction: 'TRUST' }).ok,
    true,
  );
});

test('Timeout auto-play & restartToLobby', async (t) => {
  const { mgr, room, players } = setupLLGame(t, ['An', 'Binh'], {
    timers: { PLAY_CARD: 80 },
  });
  const activeId = room.players[room.ll.currentTurnIndex].id;
  room.ll.playerState[activeId].hand = [makeCard('PRINCESS'), makeCard('HANDMAID')];
  const nextId = players.find((p) => p.id !== activeId).id;

  await new Promise((r) => setTimeout(r, 115));
  // After timeout auto-play, either turn advanced or round ended, never picked Princess over Handmaid
  assert.ok(room.ll.playerState[activeId].discards.some((c) => c.id === 'HANDMAID'));
  assert.equal(room.players[room.ll.currentTurnIndex].id, nextId);

  // Host can restart to Lobby from GAME_OVER
  room.phase = 'GAME_OVER';
  assert.equal(mgr.restartToLobby(room, players[0].id).ok, true);
  assert.equal(room.phase, 'LOBBY');
  assert.equal(room.ll, null);
});

test('awardTokens mid-round during tiebreak does not prematurely crown trailing player', (t) => {
  const { mgr, room, players } = setupLLGame(t, ['An', 'Binh', 'Chi'], {
    config: { deckMode: LL_DECK_MODES.PREMIUM_32 },
  });
  const [p1, p2, p3] = players;
  // Tiebreak round state: p1 and p2 are tied at 5/5, p3 is trailing at 4/5
  room.ll.playerState[p1.id].tokens = 5;
  room.ll.playerState[p2.id].tokens = 5;
  room.ll.playerState[p3.id].tokens = 4;

  setTurnHands(
    room,
    0,
    {
      [p1.id]: [makeCard('GUARD'), makeCard('PRIEST')],
      [p2.id]: [makeCard('BARON')],
      [p3.id]: [makeCard('KING')],
    },
    [makeCard('BARON'), makeCard('BARON')],
  );
  room.ll.playerState[p3.id].discards.push(makeCard('CONSTABLE'));

  const res = mgr.handleGameEvent(room, p1.id, 'll:playCard', {
    cardIndex: 0,
    targetIds: [p3.id],
    guessValue: 6,
  });
  assert.equal(res.ok, true, res.error);
  assert.equal(room.ll.playerState[p3.id].tokens, 5);
  assert.notEqual(room.phase, 'GAME_OVER', 'Must not crown p3 mid-round while p1/p2 also have 5');
  assert.deepEqual(room.ll.winnerIds, []);
});

test('prepareRoundSetup clears previous round privateNotices on next round', (t) => {
  const { mgr, room, players } = setupLLGame(t, ['An', 'Binh']);
  const [p1, p2] = players;

  setTurnHands(
    room,
    0,
    {
      [p1.id]: [makeCard('BARON'), makeCard('PRINCESS')],
      [p2.id]: [makeCard('GUARD')],
    },
    [makeCard('PRIEST')],
  );

  assert.equal(mgr.handleGameEvent(room, p1.id, 'll:playCard', { cardIndex: 0, targetIds: [p2.id] }).ok, true);
  assert.equal(room.phase, LL_PHASES.LL_ROUND_OVER);
  assert.equal(mgr.sanitizeStateForPlayer(room, p1.id).privateNotices.length, 1);

  assert.equal(mgr.handleGameEvent(room, p1.id, 'll:nextRound', {}).ok, true);
  assert.equal(mgr.sanitizeStateForPlayer(room, p1.id).privateNotices.length, 0);
});

test('rejects null, empty string, and boolean coercion to 0 for cardIndex and guessValue', (t) => {
  const { mgr, room, players } = setupLLGame(t, ['An', 'Binh'], {
    config: { deckMode: LL_DECK_MODES.PREMIUM_32 },
  });
  const [p1, p2] = players;
  setTurnHands(
    room,
    0,
    {
      [p1.id]: [makeCard('GUARD'), makeCard('PRIEST')],
      [p2.id]: [makeCard('ASSASSIN')],
    },
    [makeCard('BARON')],
  );

  assert.equal(mgr.handleGameEvent(room, p1.id, 'll:playCard', { cardIndex: null, targetIds: [p2.id], guessValue: 2 }).ok, false);
  assert.equal(mgr.handleGameEvent(room, p1.id, 'll:playCard', { cardIndex: '', targetIds: [p2.id], guessValue: 2 }).ok, false);
  assert.equal(mgr.handleGameEvent(room, p1.id, 'll:playCard', { cardIndex: 0, targetIds: [p2.id], guessValue: null }).ok, false);
  assert.equal(mgr.handleGameEvent(room, p1.id, 'll:playCard', { cardIndex: 0, targetIds: [p2.id], guessValue: '' }).ok, false);
  assert.equal(mgr.handleGameEvent(room, p1.id, 'll:playCard', { cardIndex: 0, targetIds: [p2.id], guessValue: false }).ok, false);
});
