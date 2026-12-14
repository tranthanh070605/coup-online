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
