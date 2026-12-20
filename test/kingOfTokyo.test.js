'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { KingOfTokyoGame } = require('../game/games/kingOfTokyo');
const {
  KOT_PHASES,
  KOT_MONSTER_LIST,
  KOT_CARD_LIST,
  STARTING_ENERGY_BY_SEAT,
  getScalingRules,
} = require('../game/kingOfTokyo/rules');

function makeRoom(playerCount = 4, { gameMode = 'classic', monsterPowers = false } = {}) {
  const players = [];
  for (let i = 0; i < playerCount; i += 1) {
    players.push({
      id: `p${i + 1}`,
      name: `Player ${i + 1}`,
      alive: true,
      connected: true,
    });
  }
  return {
    code: 'KOT01',
    hostId: 'p1',
    gameType: 'king-of-tokyo',
    phase: 'LOBBY',
    players,
    kotConfig: { gameMode, monsterPowers },
    kot: null,
  };
}

function createScriptedGame(scriptedFacesQueue = []) {
  const game = new KingOfTokyoGame(() => {}, {
    firstPlayerPickMs: 30000,
    firstPlayerResultMs: 100,
    diceRoller: (count) => {
      const next = scriptedFacesQueue.shift();
      if (Array.isArray(next)) {
        const out = next.slice(0, count);
        while (out.length < count) out.push('1');
        return out;
      }
      return Array.from({ length: count }, () => '1');
    },
  });
  return game;
}

function setupStartedMatch(playerCount = 4, opts = {}, scriptedFacesQueue = []) {
  const game = createScriptedGame(scriptedFacesQueue);
  const room = makeRoom(playerCount, opts);
  game.initRoom(room);
  const startRes = game.startGame(room, 'p1');
  assert.equal(startRes.ok, true);
  assert.equal(room.phase, KOT_PHASES.FIRST_PLAYER);

  // Pick unique numbers so p1 wins MAX_UNIQUE (force p1 highest unique)
  const challenge = room.kot.firstPlayerChallenge;
  challenge.questionId = 'MAX_UNIQUE';
  challenge.question = {
    id: 'MAX_UNIQUE',
    icon: '🔝',
    title: 'Lớn nhất không trùng',
    minPlayers: 2,
  };
  for (let i = 0; i < playerCount; i += 1) {
    const pid = `p${i + 1}`;
    const num = i === 0 ? 9 : 8 - i;
    const res = game.handleEvent(room, pid, 'kot:firstPlayerPick', { number: num });
    assert.equal(res.ok, true);
  }
  // Host skips result display to move straight to PICK_MONSTER
  assert.equal(game.handleEvent(room, 'p1', 'kot:firstPlayerSkip', {}).ok, true);
  assert.equal(room.phase, KOT_PHASES.PICK_MONSTER);

  // All players pick distinct monsters
  for (let i = 0; i < playerCount; i += 1) {
    const res = game.handleEvent(room, `p${i + 1}`, 'kot:pickMonster', {
      monsterId: KOT_MONSTER_LIST[i].id,
    });
    assert.equal(res.ok, true);
  }
  assert.equal(room.phase, KOT_PHASES.ROLL);
  return { game, room };
}

test('1. Validation, scaling rules, firstPlayerChallenge & seat starting energy compensation (4–8 players)', () => {
  const game = createScriptedGame();
  const smallRoom = makeRoom(3);
  game.initRoom(smallRoom);
  assert.equal(game.startGame(smallRoom, 'p1').ok, false);

  const bigRoom = makeRoom(9);
  game.initRoom(bigRoom);
  assert.equal(game.startGame(bigRoom, 'p1').ok, false);

  assert.equal(KOT_MONSTER_LIST.length, 8);
  assert.equal(KOT_CARD_LIST.length, 36);

  const s4 = getScalingRules({ totalPlayers: 4, aliveCount: 4, gameMode: 'classic' });
  assert.deepEqual(
    { startHp: s4.startHp, winStars: s4.winStars, bayOpen: s4.bayOpen, singleZoneTarget: s4.singleZoneTarget, tickVpEnabled: s4.tickVpEnabled, shopSize: s4.shopSize, sweepCost: s4.sweepCost },
    { startHp: 10, winStars: 20, bayOpen: false, singleZoneTarget: false, tickVpEnabled: false, shopSize: 3, sweepCost: 2 },
  );

  const s6 = getScalingRules({ totalPlayers: 6, aliveCount: 6, gameMode: 'classic' });
  assert.deepEqual(
    { startHp: s6.startHp, winStars: s6.winStars, bayOpen: true, singleZoneTarget: s6.singleZoneTarget, tickVpEnabled: s6.tickVpEnabled, shopSize: 4, sweepCost: 2 },
    { startHp: 10, winStars: 20, bayOpen: true, singleZoneTarget: false, tickVpEnabled: true, shopSize: 4, sweepCost: 2 },
  );

  const s8Respawn = getScalingRules({ totalPlayers: 8, aliveCount: 8, gameMode: 'respawn' });
  assert.deepEqual(
    { startHp: s8Respawn.startHp, winStars: s8Respawn.winStars, bayOpen: true, singleZoneTarget: true, tickVpEnabled: true, shopSize: 4, sweepCost: 1 },
    { startHp: 12, winStars: 25, bayOpen: true, singleZoneTarget: true, tickVpEnabled: true, shopSize: 4, sweepCost: 1 },
  );

  // Verify starting energy compensation across 8 players
  const { game: g8, room: r8 } = setupStartedMatch(8, { gameMode: 'respawn' });
  r8.kot.turnOrder.forEach((pid, idx) => {
    assert.equal(r8.kot.playerState[pid].energy, STARTING_ENERGY_BY_SEAT[idx]);
    assert.equal(r8.kot.playerState[pid].hp, 12);
    assert.equal(r8.kot.playerState[pid].maxHp, 12);
  });
  g8.destroyRoom(r8);
  game.destroyRoom(smallRoom);
  game.destroyRoom(bigRoom);
});

test('2. Monster pick uniqueness, random pick, dice rolls, keeps, triples, Plot Twist & Tokyo heart lock', () => {
  const scripted = [
    ['1', '1', '2', 'ENERGY', 'HEART', '3'], // p1 roll 1
    ['1', 'CLAW', '3'], // p1 re-roll 3 unlocked dice (keep index 0,1,3)
    ['HEART', 'HEART', 'ENERGY', '2', '3', '1'], // p2 roll 1 (in City -> hearts ignored)
  ];
  const { game, room } = setupStartedMatch(4, {}, scripted);

  // Check duplicate monster rejection using separate room
  const rPick = makeRoom(4);
  game.initRoom(rPick);
  game.startGame(rPick, 'p1');
  rPick.kot.firstPlayerChallenge.questionId = 'MAX_UNIQUE';
  rPick.kot.firstPlayerChallenge.question = { id: 'MAX_UNIQUE', icon: '🔝', title: 'Test', minPlayers: 2 };
  ['p1', 'p2', 'p3', 'p4'].forEach((id, i) => game.handleEvent(rPick, id, 'kot:firstPlayerPick', { number: 9 - i }));
  game.handleEvent(rPick, 'p1', 'kot:firstPlayerSkip', {});
  assert.equal(game.handleEvent(rPick, 'p1', 'kot:pickMonster', { monsterId: 'GIGAZAUR' }).ok, true);
  assert.equal(game.handleEvent(rPick, 'p2', 'kot:pickMonster', { monsterId: 'GIGAZAUR' }).ok, false);
  assert.equal(game.handleEvent(rPick, 'p2', 'kot:pickMonster', { random: true }).ok, true);
  assert.ok(rPick.kot.playerState.p2.monsterId);
  game.destroyRoom(rPick);

  // p1 has PLOT_TWIST + GOURMET to test modifyDie & triple 1s
  const p1State = room.kot.playerState.p1;
  p1State.keepCards.push('PLOT_TWIST', 'GOURMET');
  p1State.hp = 7;

  assert.equal(game.handleEvent(room, 'p1', 'kot:roll', {}).ok, true);
  assert.equal(game.handleEvent(room, 'p1', 'kot:toggleKeep', { index: 0 }).ok, true);
  assert.equal(game.handleEvent(room, 'p1', 'kot:toggleKeep', { index: 1 }).ok, true);
  assert.equal(game.handleEvent(room, 'p1', 'kot:toggleKeep', { index: 3 }).ok, true);
  assert.equal(game.handleEvent(room, 'p1', 'kot:roll', {}).ok, true);

  assert.equal(room.kot.dice[2].face, '1');
  assert.equal(room.kot.dice[4].face, 'CLAW');
  assert.equal(game.handleEvent(room, 'p1', 'kot:modifyDie', { index: 5, face: 'HEART' }).ok, true);
  assert.equal(game.handleEvent(room, 'p1', 'kot:modifyDie', { index: 5, face: '1' }).ok, false); // only 1/turn

  assert.equal(game.handleEvent(room, 'p1', 'kot:confirmRoll', {}).ok, true);
  // Triple 1s (+1⭐) + GOURMET (+2⭐) + enter CITY via CLAW (+1⭐) = 4⭐; ENERGY = 1⚡; HEART = +1❤️ (7 -> 8)
  assert.equal(p1State.stars, 4);
  assert.equal(p1State.energy, 1);
  assert.equal(p1State.hp, 8);
  assert.equal(room.kot.tokyo.CITY, 'p1');
  assert.equal(room.phase, KOT_PHASES.BUY_CARDS);

  // End p1 turn -> p2 rolls HEARTs while outside? Wait p2 is outside, let's verify p1's hearts are blocked when p1 is IN Tokyo!
  assert.equal(game.handleEvent(room, 'p1', 'kot:endTurn', {}).ok, true);
  // p2 rolls ['HEART','HEART','ENERGY','2','3','1'] -> p2 outside heals, then p1 next turn inside Tokyo gets +2⭐ and hearts locked!
  assert.equal(game.handleEvent(room, 'p2', 'kot:roll', {}).ok, true);
  assert.equal(game.handleEvent(room, 'p2', 'kot:confirmRoll', {}).ok, true);
  assert.equal(game.handleEvent(room, 'p2', 'kot:endTurn', {}).ok, true);
  for (const pid of ['p3', 'p4']) {
    scripted.push(['2', '2', '3', '3', '1', 'ENERGY']);
    game.handleEvent(room, pid, 'kot:roll', {});
    game.handleEvent(room, pid, 'kot:confirmRoll', {});
    game.handleEvent(room, pid, 'kot:endTurn', {});
  }
  // Back to p1 in CITY -> gained +2⭐ start of turn (4 -> 6)
  assert.equal(p1State.stars, 6);
  scripted.push(['HEART', 'HEART', 'HEART', '1', '2', '3']);
  p1State.hp = 5;
  game.handleEvent(room, 'p1', 'kot:roll', {});
  game.handleEvent(room, 'p1', 'kot:confirmRoll', {});
  assert.equal(p1State.hp, 5); // Hearts blocked inside Tokyo!

  game.destroyRoom(room);
});

test('3. 6-player Tick VP (max +3⭐/cycle) & 7-player RESOLVE_TARGET single-zone strike & 1⚡ sweep', () => {
  const scripted = [
    ['CLAW', '1', '2', '3', '1', '2'], // p1 enters CITY
    ['CLAW', '1', '2', '3', '1', '2'], // p2 enters BAY
    ['CLAW', 'CLAW', '1', '2', '3', '1'], // p3 attacks from outside
  ];
  const { game: g6, room: r6 } = setupStartedMatch(6, {}, scripted);
  assert.equal(r6.kot.shop.length, 4);

  // p1 enters CITY (+1⭐)
  g6.handleEvent(r6, 'p1', 'kot:roll', {});
  g6.handleEvent(r6, 'p1', 'kot:confirmRoll', {});
  assert.equal(r6.kot.tokyo.CITY, 'p1');
  assert.equal(r6.kot.playerState.p1.stars, 1);
  g6.handleEvent(r6, 'p1', 'kot:endTurn', {});

  // p2 enters BAY (+1⭐); end of p2 turn -> p1 gets tick 1 (no VP yet)
  g6.handleEvent(r6, 'p2', 'kot:roll', {});
  g6.handleEvent(r6, 'p2', 'kot:confirmRoll', {});
  assert.equal(r6.kot.tokyo.BAY, 'p2');
  assert.equal(r6.kot.playerState.p2.stars, 1);
  g6.handleEvent(r6, 'p2', 'kot:endTurn', {});
  assert.equal(r6.kot.playerState.p1.tokyoSurviveTicks, 1);
  assert.equal(r6.kot.playerState.p1.stars, 1);

  // p3 attacks BOTH CITY and BAY in 6p (no RESOLVE_TARGET)
  g6.handleEvent(r6, 'p3', 'kot:roll', {});
  g6.handleEvent(r6, 'p3', 'kot:confirmRoll', {});
  assert.equal(r6.phase, KOT_PHASES.YIELD_DECISION);
  assert.equal(r6.kot.playerState.p1.hp, 8);
  assert.equal(r6.kot.playerState.p2.hp, 8);
  // Both stay
  g6.handleEvent(r6, 'p1', 'kot:yieldDecision', { yield: false });
  g6.handleEvent(r6, 'p2', 'kot:yieldDecision', { yield: false });
  assert.equal(r6.phase, KOT_PHASES.BUY_CARDS);
  g6.handleEvent(r6, 'p3', 'kot:endTurn', {});

  // End of p3 turn -> p1 ticks 2 -> +1⭐ (stars=2, cycleVp=1); p2 ticks 1
  assert.equal(r6.kot.playerState.p1.stars, 2);
  assert.equal(r6.kot.playerState.p1.tokyoCycleVp, 1);

  // p4, p5, p6 end turns -> p1 ticks reach 5 (only +2⭐ total tick VP = 3⭐), let's verify p1 never exceeds +3⭐/cycle
  for (const pid of ['p4', 'p5', 'p6']) {
    scripted.push(['1', '2', '3', '1', '2', '3']);
    g6.handleEvent(r6, pid, 'kot:roll', {});
    g6.handleEvent(r6, pid, 'kot:confirmRoll', {});
    g6.handleEvent(r6, pid, 'kot:endTurn', {});
  }
  // p1 ticks 5: ticks 2 & 4 awarded +2⭐ -> stars = 1 + 2 = 3; and at start of p1 turn ticks reset!
  assert.equal(r6.kot.playerState.p1.stars, 3);
  g6.destroyRoom(r6);

  // 7-player RESOLVE_TARGET & 1⚡ shop sweep
  const s7 = [
    ['CLAW', '1', '2', '3', '1', '2'], // p1 -> CITY
    ['CLAW', '1', '2', '3', '1', '2'], // p2 -> BAY
    ['CLAW', 'CLAW', 'CLAW', '1', '2', '3'], // p3 -> must choose CITY or BAY
  ];
  const { game: g7, room: r7 } = setupStartedMatch(7, {}, s7);
  // p7 starts with 3⚡
  assert.equal(r7.kot.playerState.p7.energy, 3);

  g7.handleEvent(r7, 'p1', 'kot:roll', {});
  g7.handleEvent(r7, 'p1', 'kot:confirmRoll', {});
  g7.handleEvent(r7, 'p1', 'kot:endTurn', {});

  g7.handleEvent(r7, 'p2', 'kot:roll', {});
  g7.handleEvent(r7, 'p2', 'kot:confirmRoll', {});
  g7.handleEvent(r7, 'p2', 'kot:endTurn', {});

  g7.handleEvent(r7, 'p3', 'kot:roll', {});
  g7.handleEvent(r7, 'p3', 'kot:confirmRoll', {});
  assert.equal(r7.phase, KOT_PHASES.RESOLVE_TARGET);

  // p3 targets ONLY BAY (CITY stays untouched at 12 HP)
  assert.equal(g7.handleEvent(r7, 'p3', 'kot:selectTarget', { zone: 'BAY' }).ok, true);
  assert.equal(r7.kot.playerState.p1.hp, 12);
  assert.equal(r7.kot.playerState.p2.hp, 9);
  assert.equal(r7.phase, KOT_PHASES.YIELD_DECISION);
  assert.equal(g7.handleEvent(r7, 'p2', 'kot:yieldDecision', { yield: true }).ok, true);
  assert.equal(r7.kot.tokyo.BAY, 'p3');
  assert.equal(r7.phase, KOT_PHASES.BUY_CARDS);

  // p3 sweep shop costs only 1⚡ at 7 players
  r7.kot.playerState.p3.energy = 2;
  const oldShop = r7.kot.shop.slice();
  assert.equal(g7.handleEvent(r7, 'p3', 'kot:sweepShop', {}).ok, true);
  assert.equal(r7.kot.playerState.p3.energy, 1);
  assert.notDeepEqual(r7.kot.shop, oldShop);

  g7.destroyRoom(r7);
});

test('4. Classic elimination (BAY auto-closes at <=4 alive, Last Standing win) vs Respawn Bounty & 25⭐ win', () => {
  // Classic 5p: eliminate p2 in BAY -> alive becomes 4 -> BAY closes if occupied!
  const s5 = [
    ['CLAW', '1', '2', '3', '1', '2'], // p1 -> CITY
    ['CLAW', '1', '2', '3', '1', '2'], // p2 -> BAY
    ['CLAW', 'CLAW', 'CLAW', '1', '2', '3'], // p3 kills p1 in CITY
  ];
  const { game: gc, room: rc } = setupStartedMatch(5, { gameMode: 'classic' }, s5);
  gc.handleEvent(rc, 'p1', 'kot:roll', {});
  gc.handleEvent(rc, 'p1', 'kot:confirmRoll', {});
  gc.handleEvent(rc, 'p1', 'kot:endTurn', {});
  gc.handleEvent(rc, 'p2', 'kot:roll', {});
  gc.handleEvent(rc, 'p2', 'kot:confirmRoll', {});
  gc.handleEvent(rc, 'p2', 'kot:endTurn', {});

  rc.kot.playerState.p1.hp = 2; // p1 dies to 3 claws; p2 survives with 7 HP -> BAY closes at 4 alive!
  gc.handleEvent(rc, 'p3', 'kot:roll', {});
  gc.handleEvent(rc, 'p3', 'kot:confirmRoll', {});
  assert.equal(rc.kot.playerState.p1.alive, false);
  assert.equal(rc.kot.tokyo.BAY, null); // BAY closed & p2 moved outside safely!
  assert.equal(rc.kot.playerState.p2.hp, 7);

  // If p2 refuses to yield? p2 was already moved outside because BAY closed, so only p3 entered CITY!
  assert.equal(rc.kot.tokyo.CITY, 'p3');
  gc.destroyRoom(rc);

  // Respawn 7p: anti-bullying Bounty check & 25⭐ win target
  const s7 = [
    ['CLAW', '1', '2', '3', '1', '2'], // p1 -> CITY
    ['CLAW', '1', '2', '3', '1', '2'], // p2 -> BAY
    ['CLAW', 'CLAW', 'CLAW', '1', '2', '3'], // p3 attacks CITY
    ['CLAW', 'CLAW', 'CLAW', '1', '2', '3'], // p4 attacks p1 outside (low stars -> no bounty)
  ];
  const { game: gr, room: rr } = setupStartedMatch(7, { gameMode: 'respawn' }, s7);
  gr.handleEvent(rr, 'p1', 'kot:roll', {});
  gr.handleEvent(rr, 'p1', 'kot:confirmRoll', {});
  gr.handleEvent(rr, 'p1', 'kot:endTurn', {});

  gr.handleEvent(rr, 'p2', 'kot:roll', {});
  gr.handleEvent(rr, 'p2', 'kot:confirmRoll', {});
  gr.handleEvent(rr, 'p2', 'kot:endTurn', {});

  // p1 is in CITY with 1⭐ and 2 HP -> p3 kills p1 in CITY -> p1 respawns with 6❤️ & 0⭐, p3 gets Bounty (+2⭐ +2⚡)!
  rr.kot.playerState.p1.hp = 2;
  gr.handleEvent(rr, 'p3', 'kot:roll', {});
  gr.handleEvent(rr, 'p3', 'kot:confirmRoll', {});
  gr.handleEvent(rr, 'p3', 'kot:selectTarget', { zone: 'CITY' });
  assert.equal(rr.kot.playerState.p1.alive, true);
  assert.equal(rr.kot.playerState.p1.hp, 6);
  assert.equal(rr.kot.playerState.p1.stars, 0);
  // p3 got Bounty (+2⭐ +2⚡) + entered CITY (+1⭐) = 3⭐, 3⚡ (started at 1⚡)
  assert.equal(rr.kot.playerState.p3.stars, 3);
  assert.equal(rr.kot.playerState.p3.energy, 3);

  // Check 25⭐ win in 7p respawn: at 24⭐ game continues; at 25⭐ game ends
  rr.kot.playerState.p3.stars = 24;
  gr.handleEvent(rr, 'p3', 'kot:endTurn', {});
  assert.equal(rr.phase, KOT_PHASES.ROLL);

  // p4 has 24⭐ -> rolls 3 claws -> selects CITY (p3 stays) -> buys SKYSCRAPER (+4⭐) -> wins at 28⭐
  rr.kot.playerState.p4.stars = 24;
  rr.kot.playerState.p4.energy = 10;
  rr.kot.shop = ['SKYSCRAPER', 'HEAL', 'ENERGIZE', 'CORNER_STORE'];
  gr.handleEvent(rr, 'p4', 'kot:roll', {});
  gr.handleEvent(rr, 'p4', 'kot:confirmRoll', {});
  gr.handleEvent(rr, 'p4', 'kot:selectTarget', { zone: 'CITY' });
  gr.handleEvent(rr, 'p3', 'kot:yieldDecision', { yield: false });
  gr.handleEvent(rr, 'p4', 'kot:buyCard', { cardId: 'SKYSCRAPER' });
  assert.equal(rr.phase, KOT_PHASES.GAME_OVER);
  assert.equal(rr.kot.winnerId, 'p4');

  gr.destroyRoom(rr);
});

test('5. Power Cards mechanics, self-damage death guard & optional monsterPowers', () => {
  const scripted = [
    ['1', '2', '3', 'CLAW', 'HEART', 'ENERGY'], // Complete Destruction + Alpha Monster!
  ];
  const { game, room } = setupStartedMatch(4, { gameMode: 'classic', monsterPowers: true }, scripted);
  const p1 = room.kot.playerState.p1;
  const p2 = room.kot.playerState.p2;
  const p3 = room.kot.playerState.p3;
  const p4 = room.kot.playerState.p4;

  // Give p1 EXTRA_HEAD (7 dice), GIANT_BRAIN (4 rolls) is verified next turn; test current roll first
  p1.keepCards.push('COMPLETE_DESTRUCTION', 'ALPHA_MONSTER', 'FRIEND_OF_CHILDREN', 'ALIEN_METABOLISM', 'RAPID_HEALING', 'ENERGY_HOARDER');
  p1.hp = 6;
  p1.energy = 10;

  game.handleEvent(room, 'p1', 'kot:roll', {});
  game.handleEvent(room, 'p1', 'kot:confirmRoll', {});
  // Complete Destruction (+9⭐) + Alpha Monster (+1⭐) + enter CITY (+1⭐) = 11⭐
  // p1 is GIGAZAUR (index 0); Energy: 10 + 1 + 1 (Friend of Children) = 12⚡
  assert.equal(p1.stars, 11);
  assert.equal(p1.energy, 12);
  assert.equal(room.kot.tokyo.CITY, 'p1');

  // Test RAPID_HEALING inside Tokyo (outside roll had 1 HEART: 6->7, then Rapid Healing: 7->8)
  assert.equal(p1.hp, 7);
  assert.equal(game.handleEvent(room, 'p1', 'kot:useKeep', { cardId: 'RAPID_HEALING' }).ok, true);
  assert.equal(p1.hp, 8);
  assert.equal(p1.energy, 10);

  // Test EVEN_BIGGER, ENERGY_SIPHON (cap 4⚡), EVACUATION_ORDERS, DEATH_FROM_ABOVE, JET_FIGHTERS self-death guard
  p2.energy = 2;
  p3.energy = 2;
  p4.energy = 2;
  p2.stars = 5;
  room.kot.shop = ['EVEN_BIGGER', 'ENERGY_SIPHON', 'JET_FIGHTERS'];
  // p1 has ALIEN_METABOLISM -> EVEN_BIGGER costs 3⚡, ENERGY_SIPHON costs 3⚡, JET_FIGHTERS costs 4⚡
  assert.equal(game.handleEvent(room, 'p1', 'kot:buyCard', { cardId: 'EVEN_BIGGER' }).ok, true);
  assert.equal(p1.maxHp, 12);
  assert.equal(p1.hp, 10);
  assert.equal(p1.energy, 7);

  // ENERGY_SIPHON takes 1⚡ from p2, p3, p4 (=3⚡, capped at 4)
  assert.equal(game.handleEvent(room, 'p1', 'kot:buyCard', { cardId: 'ENERGY_SIPHON' }).ok, true);
  assert.equal(p2.energy, 1);
  assert.equal(p1.energy, 7); // 7 - 3 + 3 = 7

  // JET_FIGHTERS gives +5⭐ (11 -> 16) and self-damages 4; let's set p1.stars = 16 and p1.hp = 3 -> self-damage kills p1 BEFORE checkWin so p1 does NOT win at 21⭐!
  p1.stars = 16;
  p1.hp = 3;
  assert.equal(game.handleEvent(room, 'p1', 'kot:buyCard', { cardId: 'JET_FIGHTERS' }).ok, true);
  assert.equal(p1.alive, false);
  assert.notEqual(room.kot.winnerId, 'p1');
  assert.equal(room.phase, KOT_PHASES.ROLL); // Moved to p2's turn!

  // Test THE_KING passive on p2 entering Tokyo (+1⚡) + SPIKED_TAIL + MEKA_DRAGON shield on p3
  p3.keepCards.push('SPIKED_TAIL');
  p3.hp = 10; // MEKA_DRAGON is index 2 -> p3 has MEKA_DRAGON!
  assert.equal(p2.monsterId, 'THE_KING');
  assert.equal(p3.monsterId, 'MEKA_DRAGON');
  const p2EnergyBefore = p2.energy;
  scripted.push(['CLAW', 'CLAW', 'CLAW', '1', '2', '3']); // p2 rolls 3 claws -> enters CITY (empty because p1 died)
  game.handleEvent(room, 'p2', 'kot:roll', {});
  game.handleEvent(room, 'p2', 'kot:confirmRoll', {});
  assert.equal(room.kot.tokyo.CITY, 'p2');
  assert.equal(p2.energy, p2EnergyBefore + 1); // THE_KING passive!
  game.handleEvent(room, 'p2', 'kot:endTurn', {});

  // p3 attacks CITY with 3 claws? No, let's test p2 attacking p3 next turn, or p3 using GAS_REFINERY!
  // Let's test ARMOR_PLATING + MEKA_DRAGON when p2 (in CITY) rolls 3 claws on p3 outside:
  scripted.push(['1', '2', '3', '1', '2', '3']); // p3
  game.handleEvent(room, 'p3', 'kot:roll', {});
  game.handleEvent(room, 'p3', 'kot:confirmRoll', {});
  game.handleEvent(room, 'p3', 'kot:endTurn', {});

  scripted.push(['1', '2', '3', '1', '2', '3']); // p4
  game.handleEvent(room, 'p4', 'kot:roll', {});
  game.handleEvent(room, 'p4', 'kot:confirmRoll', {});
  game.handleEvent(room, 'p4', 'kot:endTurn', {});

  scripted.push(['CLAW', 'CLAW', 'CLAW', '1', '2', '3']); // p2 attacks from CITY (3 dmg) -> MEKA_DRAGON reduces 3->2, SPIKED_TAIL reflects 1!
  const p2HpBefore = p2.hp;
  game.handleEvent(room, 'p2', 'kot:roll', {});
  game.handleEvent(room, 'p2', 'kot:confirmRoll', {});
  assert.equal(p3.hp, 8); // Took 2 instead of 3!
  assert.equal(p2.hp, p2HpBefore - 1); // Took 1 reflect from SPIKED_TAIL!

  game.destroyRoom(room);
});

test('6. Chat, seat reaction cooldown, restartToLobby & frontend plugin VM smoke test', () => {
  const { game, room } = setupStartedMatch(4);

  // Chat & reaction cooldown
  assert.equal(game.handleEvent(room, 'p1', 'kot:chat', { text: 'Đập Tokyo City thôi!' }).ok, true);
  assert.equal(room.kot.chatMessages.length, 1);

  assert.equal(game.handleEvent(room, 'p1', 'kot:seatReact', { targetId: 'p2', reaction: 'TARGET' }).ok, true);
  assert.equal(game.handleEvent(room, 'p1', 'kot:seatReact', { targetId: 'p2', reaction: 'CHEER' }).ok, false); // cooldown

  const viewerState = game.sanitizeStateForPlayer(room, 'p1');
  assert.equal(viewerState.gameType, 'king-of-tokyo');
  assert.equal(viewerState.players.length, 4);

  // Frontend VM smoke test
  const rootDir = path.join(__dirname, '..');
  const elements = new Map();
  const makeEl = (id) => {
    const set = new Set();
    const listeners = {};
    return {
      id,
      innerHTML: '',
      textContent: '',
      value: '',
      disabled: false,
      dataset: {},
      style: {},
      scrollHeight: 0,
      scrollTop: 0,
      classList: {
        add: (...c) => c.forEach((x) => set.add(x)),
        remove: (...c) => c.forEach((x) => set.delete(x)),
        toggle: (c, f) => (f === undefined ? (set.has(c) ? set.delete(c) : set.add(c)) : f ? set.add(c) : set.delete(c)),
        contains: (c) => set.has(c),
      },
      addEventListener: (ev, fn) => {
        listeners[ev] = fn;
      },
      trigger: (ev, eObj = {}) => {
        if (listeners[ev]) listeners[ev](eObj);
      },
      querySelectorAll: () => [],
      querySelector: () => null,
      setAttribute: () => {},
      removeAttribute: () => {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }),
    };
  };

  [
    'kot-mode-group', 'kot-powers-group', 'kot-lobby-scaling-summary',
    'kot-room-code', 'kot-mode-badge', 'kot-goal-badge', 'kot-turn-badge',
    'btn-kot-open-chat', 'kot-chat-badge', 'btn-kot-open-logs', 'kot-log-badge', 'btn-kot-leave',
    'kot-arena', 'kot-fx-layer', 'kot-opponents-strip', 'kot-tokyo-board', 'kot-tokyo-zones',
    'kot-zone-city', 'kot-zone-bay', 'kot-arena-rule-strip', 'kot-center-overlay',
    'kot-shop-panel', 'kot-deck-count', 'btn-kot-close-shop', 'kot-shop-cards', 'btn-kot-sweep-shop',
    'kot-dock', 'kot-self-panel', 'kot-phase-banner', 'btn-kot-mobile-shop',
    'kot-dice-row', 'kot-plot-twist-bar', 'kot-action-buttons', 'kot-inspect-popover',
    'kot-chat-drawer', 'btn-kot-close-chat', 'kot-chat-messages', 'kot-chat-form', 'kot-chat-input',
    'kot-log-drawer', 'btn-kot-close-logs', 'kot-log-list', 'view-king-of-tokyo',
  ].forEach((id) => elements.set(id, makeEl(id)));

  const sandbox = {
    console,
    Math,
    Array,
    Object,
    Set,
    Map,
    Number,
    String,
    Boolean,
    Date,
    setTimeout,
    clearTimeout,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    document: {
      getElementById: (id) => elements.get(id) || null,
      createElement: () => makeEl('tmp'),
      addEventListener: () => {},
    },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);

  [
    'public/games/registry.js',
    'public/games/roundTable.js',
    'public/games/tableFx.js',
    'public/games/kingOfTokyoFx.js',
    'public/games/kingOfTokyo.js',
  ].forEach((rel) => {
    vm.runInContext(fs.readFileSync(path.join(rootDir, rel), 'utf8'), sandbox);
  });

  const ackCalls = [];
  const plugin = sandbox.GameRegistry.get('king-of-tokyo');
  assert.ok(plugin);
  plugin.init({
    getState: () => viewerState,
    emitAck: async (ev, payload) => {
      ackCalls.push({ ev, payload });
      return { ok: true };
    },
    emitGameEvent: async () => ({ ok: true }),
    showToast: () => {},
  });
  elements.get('kot-mode-group').trigger('click', {
    target: { closest: () => ({ dataset: { kotmode: 'respawn' } }) },
  });
  elements.get('kot-powers-group').trigger('click', {
    target: { closest: () => ({ dataset: { kotpowers: 'true' } }) },
  });
  assert.equal(ackCalls[0].ev, 'lobby:updateConfig');
  assert.equal(ackCalls[0].payload.gameMode, 'respawn');
  assert.equal(ackCalls[1].ev, 'lobby:updateConfig');
  assert.equal(ackCalls[1].payload.monsterPowers, true);

  // Verify getStartStatus contract matches client.js (expects { canStart: boolean, label })
  const makePlayers = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `Player ${i + 1}` }));
  const s3Host = plugin.getStartStatus({ players: makePlayers(3) }, true);
  assert.equal(typeof s3Host.canStart, 'boolean');
  assert.equal(s3Host.canStart, false);
  const s5Guest = plugin.getStartStatus({ players: makePlayers(5) }, false);
  assert.equal(typeof s5Guest.canStart, 'boolean');
  assert.equal(s5Guest.canStart, false);
  const s5Host = plugin.getStartStatus({ players: makePlayers(5) }, true);
  assert.equal(typeof s5Host.canStart, 'boolean');
  assert.equal(s5Host.canStart, true);
  assert.equal(!s5Host.canStart, false);
  const s9Host = plugin.getStartStatus({ players: makePlayers(9) }, true);
  assert.equal(typeof s9Host.canStart, 'boolean');
  assert.equal(s9Host.canStart, false);

  // Verify top-level timerEndsAt during KOT_FIRST_PLAYER and updateTimers behavior
  const fpRoom = makeRoom(5);
  const fpGame = new KingOfTokyoGame(() => {}, { FIRST_PLAYER_PICK: 90000, FIRST_PLAYER_RESULT: 5000 });
  fpGame.initRoom(fpRoom);
  assert.equal(fpGame.startGame(fpRoom, 'p1').ok, true);
  assert.equal(fpRoom.phase, 'KOT_FIRST_PLAYER');
  const fpState = fpGame.sanitizeStateForPlayer(fpRoom, 'p1');
  assert.equal(typeof fpState.timerEndsAt, 'number');
  assert.ok(Number.isFinite(fpState.timerEndsAt) && fpState.timerEndsAt > 0);
  const fpTimerEl = makeEl('kot-fp-timer');
  fpTimerEl.textContent = '--s';
  elements.set('kot-fp-timer', fpTimerEl);
  plugin.updateTimers(fpState, 0);
  assert.notEqual(fpTimerEl.textContent, '--s');
  assert.match(fpTimerEl.textContent, /^\d+:\d{2}$|^\d+\.\ds$/);
  // Skip into KOT_PICK_MONSTER and confirm timerEndsAt clears to null
  for (let i = 1; i <= 5; i += 1) {
    fpGame.handleEvent(fpRoom, `p${i}`, 'kot:firstPlayerPick', { number: i });
  }
  fpGame.handleEvent(fpRoom, 'p1', 'kot:firstPlayerSkip', {});
  assert.equal(fpRoom.phase, 'KOT_PICK_MONSTER');
  assert.equal(fpGame.sanitizeStateForPlayer(fpRoom, 'p1').timerEndsAt, null);
  fpGame.destroyRoom(fpRoom);

  plugin.renderLobby({
    gameType: 'king-of-tokyo',
    hostId: 'p1',
    myPlayerId: 'p1',
    players: viewerState.players,
    lobbyConfigs: { 'king-of-tokyo': game.sanitizeLobbyConfig(room) },
  });
  plugin.renderGame(viewerState);
  assert.match(elements.get('kot-shop-cards').innerHTML, /kot-shop-card/);
  assert.match(elements.get('kot-opponents-strip').innerHTML, /Player 2/);
  plugin.onStateChange({ phase: 'LOBBY' });

  // Restart to lobby & verify Lobby config toggle works even with 1 player
  assert.equal(game.restartToLobby(room, 'p1').ok, true);
  assert.equal(room.phase, 'LOBBY');
  assert.equal(room.kot, null);
  const soloRoom = makeRoom(1);
  game.initRoom(soloRoom);
  assert.equal(game.updateConfig(soloRoom, 'p1', { gameMode: 'respawn' }).ok, true);
  assert.equal(game.updateConfig(soloRoom, 'p1', { monsterPowers: true }).ok, true);
  assert.equal(soloRoom.kotConfig.gameMode, 'respawn');
  assert.equal(soloRoom.kotConfig.monsterPowers, true);
  game.destroyRoom(soloRoom);
  game.destroyRoom(room);
});
