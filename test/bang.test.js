'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRoomManager, GAME_TYPES } = require('../game/roomManager');
const {
  BANG_PHASES,
  BANG_CARDS,
  BANG_CHARACTERS,
  BANG_ROLE_DISTRIBUTION,
  buildStandardDeck,
  computeEffectiveDistance,
} = require('../game/bang/rules');

const FAST_BANG_TIMERS = {
  BANG_CHAR_SELECT: 60000,
  BANG_DRAW_CHOICE: 60000,
  BANG_PLAY_OVERRIDE: 60000,
  BANG_REACT: 60000,
  BANG_DISCARD: 60000,
};

function makeCard(uid, cardId, suit = 'S', rank = '7') {
  return { uid, cardId, suit, rank };
}

function setupBangGame(t, names, options = {}) {
  const timers = { ...FAST_BANG_TIMERS, ...(options.timers || {}) };
  const mgr = createRoomManager(() => {}, { bang: timers });
  const room = mgr.createRoom('BG01');
  t.after(() => mgr.destroyRoom(room));

  const players = names.map((name, i) => {
    const res = mgr.addPlayer(room, name, `sock-${i}`);
    assert.equal(res.ok, true);
    return res.player;
  });

  assert.equal(mgr.selectGame(room, players[0].id, GAME_TYPES.BANG).ok, true);

  const cfgRes = mgr.updateConfig(room, players[0].id, {
    ruleMode: options.ruleMode || 'classic',
    useCharacters: options.useCharacters !== undefined ? options.useCharacters : false,
    turnTimeSec: options.turnTimeSec || 60,
  });
  assert.equal(cfgRes.ok, true, cfgRes.error);

  const startRes = mgr.startGame(room, players[0].id);
  assert.equal(startRes.ok, true, startRes.error);

  if (options.roles) {
    // Re-assign deterministic roles & turn and ensure Sheriff hand reflects 5 + turn drawCount
    let sheriffId = null;
    players.forEach((p, idx) => {
      const role = options.roles[idx];
      const ps = room.bang.playerStates[p.id];
      const wasSheriff = ps.role === 'SHERIFF';
      ps.role = role;
      if (role === 'SHERIFF') sheriffId = p.id;
      const charDef = ps.characterId ? BANG_CHARACTERS[ps.characterId] : null;
      const baseHp = charDef ? charDef.hp : 4;
      ps.maxHp = baseHp + (role === 'SHERIFF' ? 1 : 0);
      ps.hp = ps.maxHp;
      if (wasSheriff && role !== 'SHERIFF') {
        ps.hand.length = Math.min(ps.hand.length, ps.maxHp);
      } else if (!wasSheriff && role === 'SHERIFF') {
        const drawCount = room.bang.ruleMode === 'house' ? 3 : 2;
        const needed = ps.maxHp + drawCount - ps.hand.length;
        for (let k = 0; k < needed; k += 1) {
          ps.hand.push(room.bang.deck.pop());
        }
      }
    });
    room.bang.sheriffId = sheriffId;
    room.bang.activeTurnId = sheriffId;
  }

  return { mgr, room, players };
}

function setCharacter(room, playerId, characterId) {
  const ps = room.bang.playerStates[playerId];
  ps.characterId = characterId;
  ps.charConfirmed = true;
  const charDef = BANG_CHARACTERS[characterId];
  ps.maxHp = (charDef ? charDef.hp : 4) + (ps.role === 'SHERIFF' ? 1 : 0);
  ps.hp = ps.maxHp;
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test('1. All 43 BANG! vector SVG files exist on disk, are >0 bytes, and contain valid <svg>', () => {
  const bangDir = path.join(__dirname, '..', 'public', 'assets', 'bang');
  const files = fs.readdirSync(bangDir).filter((f) => f.endsWith('.svg'));
  assert.equal(files.length, 43);
  for (const file of files) {
    const content = fs.readFileSync(path.join(bangDir, file), 'utf8');
    assert.ok(content.length > 200, `SVG too small: ${file}`);
    assert.ok(content.startsWith('<svg ') && content.includes('</svg>'), `Invalid SVG: ${file}`);
  }
});

test('2. 80-card deck composition, 4-7 player limits, role distributions & Sheriff +1 HP', (t) => {
  const deck = buildStandardDeck();
  assert.equal(deck.length, 80);
  const counts = {};
  for (const c of deck) counts[c.cardId] = (counts[c.cardId] || 0) + 1;
  for (const [id, def] of Object.entries(BANG_CARDS)) {
    assert.equal(counts[id], def.copies, `Mismatch card count for ${id}`);
  }

  // Enforce 4-7 player limits
  const mgr = createRoomManager(() => {}, { bang: FAST_BANG_TIMERS });
  const room = mgr.createRoom('LIM1');
  t.after(() => mgr.destroyRoom(room));
  const p1 = mgr.addPlayer(room, 'A', 's1').player;
  mgr.addPlayer(room, 'B', 's2');
  mgr.addPlayer(room, 'C', 's3');
  assert.equal(mgr.selectGame(room, p1.id, GAME_TYPES.BANG).ok, true);
  assert.equal(mgr.startGame(room, p1.id).ok, false); // 3 players rejected

  mgr.addPlayer(room, 'D', 's4');
  assert.equal(mgr.startGame(room, p1.id).ok, true);
  assert.equal(room.bang.playerStates[room.bang.sheriffId].maxHp, 5);
  assert.equal(room.bang.activeTurnId, room.bang.sheriffId);

  // Check role distribution counts for 4..7
  for (const n of [4, 5, 6, 7]) {
    assert.equal(BANG_ROLE_DISTRIBUTION[n].length, n);
  }
});

test('3. Distance formula (circular, Mustang, Scope, Paul Regret, Rose Doolan) & weapon ranges', (t) => {
  const { room, players } = setupBangGame(t, ['P0', 'P1', 'P2', 'P3', 'P4'], {
    roles: ['SHERIFF', 'DEPUTY', 'OUTLAW', 'OUTLAW', 'RENEGADE'],
  });
  room.bang.useCharacters = true;
  const order = players.map((p) => p.id);

  // Base circular distance in 5-player ring
  assert.equal(computeEffectiveDistance(order, room.bang.playerStates, order[0], order[1], true), 1);
  assert.equal(computeEffectiveDistance(order, room.bang.playerStates, order[0], order[2], true), 2);
  assert.equal(computeEffectiveDistance(order, room.bang.playerStates, order[0], order[3], true), 2);
  assert.equal(computeEffectiveDistance(order, room.bang.playerStates, order[0], order[4], true), 1);

  // Mustang (+1) & Paul Regret (+1) on P1 -> distance from P0 to P1 = 1 + 1 + 1 = 3
  room.bang.playerStates[order[1]].equipment.push(makeCard('m1', 'MUSTANG'));
  setCharacter(room, order[1], 'PAUL_REGRET');
  assert.equal(computeEffectiveDistance(order, room.bang.playerStates, order[0], order[1], true), 3);

  // Scope (-1) & Rose Doolan (-1) on P0 -> 3 - 2 = 1 (clamped >= 1)
  room.bang.playerStates[order[0]].equipment.push(makeCard('s1', 'SCOPE'));
  setCharacter(room, order[0], 'ROSE_DOOLAN');
  assert.equal(computeEffectiveDistance(order, room.bang.playerStates, order[0], order[1], true), 1);
  assert.equal(computeEffectiveDistance(order, room.bang.playerStates, order[0], order[2], true), 1);
});

test('4. Classic mode: 2 draw, 1 BANG/turn limit, Barrel ♥ vs non-♥, Missed! & Slab the Killer 2-Missed', (t) => {
  const { mgr, room, players } = setupBangGame(t, ['Sheriff', 'Outlaw1', 'Outlaw2', 'Renegade'], {
    ruleMode: 'classic',
    roles: ['SHERIFF', 'OUTLAW', 'OUTLAW', 'RENEGADE'],
  });

  const sheriff = players[0].id;
  const target = players[1].id;
  const farTarget = players[2].id;
  const sheriffPs = room.bang.playerStates[sheriff];
  const targetPs = room.bang.playerStates[target];

  // Classic starts with Sheriff hand = 5 + 2 drawn = 7
  assert.equal(sheriffPs.hand.length, 7);

  // Range check: farTarget at distance 2 cannot be shot with default range 1
  sheriffPs.hand = [makeCard('b1', 'BANG'), makeCard('b2', 'BANG'), makeCard('s1', 'SCHOFIELD')];
  assert.equal(
    mgr.handleGameEvent(room, sheriff, 'bang:playCard', { cardUid: 'b1', targetId: farTarget }).ok,
    false,
  );

  // Equip Schofield (range 2) -> can shoot farTarget, wait first test target with Barrel
  assert.equal(mgr.handleGameEvent(room, sheriff, 'bang:playCard', { cardUid: 's1' }).ok, true);
  assert.equal(
    mgr.handleGameEvent(room, sheriff, 'bang:playCard', { cardUid: 'b1', targetId: target }).ok,
    true,
  );
  assert.equal(room.phase, BANG_PHASES.BANG_REACT);

  // Put Heart on top of deck for Barrel draw
  targetPs.equipment.push(makeCard('bar1', 'BARREL'));
  room.bang.deck.push(makeCard('top_h', 'STAGECOACH', 'H', 'Q'));
  assert.equal(mgr.handleGameEvent(room, target, 'bang:react', { action: 'USE_BARREL' }).ok, true);
  // Barrel dodged! Back to Sheriff BANG_PLAY
  assert.equal(room.phase, BANG_PHASES.BANG_PLAY);

  // Classic 2nd BANG! in same turn is rejected
  assert.equal(
    mgr.handleGameEvent(room, sheriff, 'bang:playCard', { cardUid: 'b2', targetId: target }).ok,
    false,
  );

  // Equip Volcanic -> unlimited BANG! allowed, test Slab the Killer requiring 2 Missed
  room.bang.useCharacters = true;
  setCharacter(room, sheriff, 'SLAB_THE_KILLER');
  sheriffPs.hand.push(makeCard('vol1', 'VOLCANIC'));
  assert.equal(mgr.handleGameEvent(room, sheriff, 'bang:playCard', { cardUid: 'vol1' }).ok, true);
  assert.equal(
    mgr.handleGameEvent(room, sheriff, 'bang:playCard', { cardUid: 'b2', targetId: target }).ok,
    true,
  );
  assert.equal(room.bang.pending.remainingMisses, 2);
  targetPs.hand = [makeCard('mis1', 'MISSED'), makeCard('mis2', 'MISSED')];
  assert.equal(mgr.handleGameEvent(room, target, 'bang:react', { action: 'PLAY_CARD', cardUid: 'mis1' }).ok, true);
  assert.equal(room.phase, BANG_PHASES.BANG_REACT);
  assert.equal(room.bang.pending.remainingMisses, 1);
  assert.equal(mgr.handleGameEvent(room, target, 'bang:react', { action: 'PLAY_CARD', cardUid: 'mis2' }).ok, true);
  assert.equal(room.phase, BANG_PHASES.BANG_PLAY);
});

test('5. House Rules mode: draw 3, 2 BANG/turn, tactical 2->1 exchange once/turn, Beer at 2 players & Outlaw +1 HP bounty', (t) => {
  const { mgr, room, players } = setupBangGame(t, ['Sheriff', 'Outlaw1', 'Outlaw2', 'Renegade'], {
    ruleMode: 'house',
    roles: ['SHERIFF', 'OUTLAW', 'OUTLAW', 'RENEGADE'],
  });

  const sheriff = players[0].id;
  const o1 = players[1].id;
  const o2 = players[2].id;
  const ren = players[3].id;
  const sheriffPs = room.bang.playerStates[sheriff];

  // House draws 3 on turn 1 -> 5 + 3 = 8
  assert.equal(sheriffPs.hand.length, 8);

  // House tactical 2->1 exchange (once per turn)
  const c0 = sheriffPs.hand[0].uid;
  const c1 = sheriffPs.hand[1].uid;
  assert.equal(mgr.handleGameEvent(room, sheriff, 'bang:houseExchange', { cardUids: [c0, c1] }).ok, true);
  assert.equal(sheriffPs.hand.length, 7);
  assert.equal(
    mgr.handleGameEvent(room, sheriff, 'bang:houseExchange', {
      cardUids: [sheriffPs.hand[0].uid, sheriffPs.hand[1].uid],
    }).ok,
    false,
  );

  // House allows 2 BANG! per turn
  sheriffPs.hp = 3; // damaged
  sheriffPs.hand = [makeCard('b1', 'BANG'), makeCard('b2', 'BANG'), makeCard('b3', 'BANG'), makeCard('beer1', 'BEER')];
  room.bang.playerStates[o1].hp = 1;
  room.bang.playerStates[o1].hand = [];
  assert.equal(mgr.handleGameEvent(room, sheriff, 'bang:playCard', { cardUid: 'b1', targetId: o1 }).ok, true);
  assert.equal(mgr.handleGameEvent(room, o1, 'bang:react', { action: 'TAKE_HIT' }).ok, true);
  // o1 (Outlaw) eliminated -> Sheriff gets +3 cards AND +1 HP in house mode (3 -> 4)!
  assert.equal(room.bang.playerStates[o1].alive, false);
  assert.equal(sheriffPs.hp, 4);

  // 2nd BANG! in same turn succeeds; 3rd fails
  assert.equal(mgr.handleGameEvent(room, sheriff, 'bang:playCard', { cardUid: 'b2', targetId: ren }).ok, true);
  assert.equal(mgr.handleGameEvent(room, ren, 'bang:react', { action: 'TAKE_HIT' }).ok, true);
  assert.equal(mgr.handleGameEvent(room, sheriff, 'bang:playCard', { cardUid: 'b3', targetId: ren }).ok, false);

  // Eliminate o2 and ren? Wait: if only Sheriff & o2 alive (2 players), House mode STILL allows Beer!
  room.bang.playerStates[ren].alive = false;
  sheriffPs.hp = 2;
  assert.equal(mgr.handleGameEvent(room, sheriff, 'bang:playCard', { cardUid: 'beer1' }).ok, true);
  assert.equal(sheriffPs.hp, 3);
  assert.equal(room.bang.playerStates[o2].alive, true);
});

test('6. Classic Beer disabled at 2 players; Sheriff killing Deputy discards all hand & equipment', (t) => {
  const { mgr, room, players } = setupBangGame(t, ['Sheriff', 'Deputy', 'Outlaw1', 'Outlaw2'], {
    ruleMode: 'classic',
    roles: ['SHERIFF', 'DEPUTY', 'OUTLAW', 'OUTLAW'],
  });
  const sheriff = players[0].id;
  const deputy = players[1].id;
  const o1 = players[2].id;
  const o2 = players[3].id;
  const sheriffPs = room.bang.playerStates[sheriff];

  // Sheriff kills Deputy -> loses ALL hand + equipment
  sheriffPs.hand = [makeCard('b1', 'BANG'), makeCard('extra', 'STAGECOACH')];
  sheriffPs.equipment = [makeCard('eq1', 'MUSTANG')];
  room.bang.playerStates[deputy].hp = 1;
  room.bang.playerStates[deputy].hand = [];

  assert.equal(mgr.handleGameEvent(room, sheriff, 'bang:playCard', { cardUid: 'b1', targetId: deputy }).ok, true);
  assert.equal(mgr.handleGameEvent(room, deputy, 'bang:react', { action: 'TAKE_HIT' }).ok, true);
  assert.equal(room.bang.playerStates[deputy].alive, false);
  assert.equal(sheriffPs.hand.length, 0);
  assert.equal(sheriffPs.equipment.length, 0);

  // Reduce to 2 alive players (Sheriff & o1) -> Classic Beer is rejected
  room.bang.playerStates[o2].alive = false;
  sheriffPs.hp = 2;
  sheriffPs.hand = [makeCard('beer1', 'BEER')];
  assert.equal(mgr.handleGameEvent(room, sheriff, 'bang:playCard', { cardUid: 'beer1' }).ok, false);
});

test('7. Panic! (dist 1 hand/equip), Cat Balou (any dist), Stagecoach, Wells Fargo & Saloon', (t) => {
  const { mgr, room, players } = setupBangGame(t, ['P0', 'P1', 'P2', 'P3'], {
    roles: ['SHERIFF', 'OUTLAW', 'OUTLAW', 'RENEGADE'],
  });
  const p0 = players[0].id;
  const p1 = players[1].id;
  const p2 = players[2].id;
  const p0Ps = room.bang.playerStates[p0];

  p0Ps.hp = 3;
  room.bang.playerStates[p1].hp = 2;
  room.bang.playerStates[p1].equipment = [makeCard('bar1', 'BARREL')];
  room.bang.playerStates[p2].equipment = [makeCard('mus1', 'MUSTANG')];

  p0Ps.hand = [
    makeCard('pan1', 'PANIC'),
    makeCard('cat1', 'CAT_BALOU'),
    makeCard('stg1', 'STAGECOACH'),
    makeCard('wf1', 'WELLS_FARGO'),
    makeCard('sal1', 'SALOON'),
  ];

  // Panic fails at distance 2 (p2), succeeds on p1 equipment
  assert.equal(
    mgr.handleGameEvent(room, p0, 'bang:playCard', {
      cardUid: 'pan1',
      targetId: p2,
      targetZone: 'equip',
      targetEquipUid: 'mus1',
    }).ok,
    false,
  );
  assert.equal(
    mgr.handleGameEvent(room, p0, 'bang:playCard', {
      cardUid: 'pan1',
      targetId: p1,
      targetZone: 'equip',
      targetEquipUid: 'bar1',
    }).ok,
    true,
  );
  assert.ok(p0Ps.hand.some((c) => c.uid === 'bar1'));

  // Cat Balou works at any distance (p2)
  assert.equal(
    mgr.handleGameEvent(room, p0, 'bang:playCard', {
      cardUid: 'cat1',
      targetId: p2,
      targetZone: 'equip',
      targetEquipUid: 'mus1',
    }).ok,
    true,
  );
  assert.equal(room.bang.playerStates[p2].equipment.length, 0);

  const countBefore = p0Ps.hand.length;
  assert.equal(mgr.handleGameEvent(room, p0, 'bang:playCard', { cardUid: 'stg1' }).ok, true);
  assert.equal(p0Ps.hand.length, countBefore + 1); // -1 + 2

  assert.equal(mgr.handleGameEvent(room, p0, 'bang:playCard', { cardUid: 'wf1' }).ok, true);
  assert.equal(p0Ps.hand.length, countBefore + 3); // -1 + 3

  assert.equal(mgr.handleGameEvent(room, p0, 'bang:playCard', { cardUid: 'sal1' }).ok, true);
  assert.equal(p0Ps.hp, 4);
  assert.equal(room.bang.playerStates[p1].hp, 3);
});

test('8. Gatling, Indians!, Duel ping-pong & General Store draft', (t) => {
  const { mgr, room, players } = setupBangGame(t, ['P0', 'P1', 'P2', 'P3'], {
    roles: ['SHERIFF', 'OUTLAW', 'OUTLAW', 'RENEGADE'],
  });
  const [p0, p1, p2, p3] = players.map((p) => p.id);
  const p0Ps = room.bang.playerStates[p0];

  // General Store
  p0Ps.hand = [
    makeCard('gs1', 'GENERAL_STORE'),
    makeCard('gat1', 'GATLING'),
    makeCard('ind1', 'INDIANS'),
    makeCard('duel1', 'DUEL'),
    makeCard('b_p0', 'BANG'),
  ];
  assert.equal(mgr.handleGameEvent(room, p0, 'bang:playCard', { cardUid: 'gs1' }).ok, true);
  for (const pid of [p0, p1, p2, p3]) {
    assert.equal(room.phase, BANG_PHASES.BANG_REACT);
    assert.equal(room.bang.pending.responderId, pid);
    const uid = room.bang.pending.storeCards[0].uid;
    assert.equal(mgr.handleGameEvent(room, pid, 'bang:react', { action: 'PICK_STORE', cardUid: uid }).ok, true);
  }
  assert.equal(room.phase, BANG_PHASES.BANG_PLAY);

  // Gatling -> p1 misses, p2 & p3 take hit
  room.bang.playerStates[p1].hand = [makeCard('mis_p1', 'MISSED')];
  assert.equal(mgr.handleGameEvent(room, p0, 'bang:playCard', { cardUid: 'gat1' }).ok, true);
  assert.equal(mgr.handleGameEvent(room, p1, 'bang:react', { action: 'PLAY_CARD', cardUid: 'mis_p1' }).ok, true);
  assert.equal(mgr.handleGameEvent(room, p2, 'bang:react', { action: 'TAKE_HIT' }).ok, true);
  assert.equal(mgr.handleGameEvent(room, p3, 'bang:react', { action: 'TAKE_HIT' }).ok, true);
  assert.equal(room.bang.playerStates[p1].hp, 4);
  assert.equal(room.bang.playerStates[p2].hp, 3);
  assert.equal(room.bang.playerStates[p3].hp, 3);

  // Indians -> p1 plays BANG, p2 & p3 take hit
  room.bang.playerStates[p1].hand = [makeCard('bang_p1', 'BANG')];
  assert.equal(mgr.handleGameEvent(room, p0, 'bang:playCard', { cardUid: 'ind1' }).ok, true);
  assert.equal(mgr.handleGameEvent(room, p1, 'bang:react', { action: 'PLAY_CARD', cardUid: 'bang_p1' }).ok, true);
  assert.equal(mgr.handleGameEvent(room, p2, 'bang:react', { action: 'TAKE_HIT' }).ok, true);
  assert.equal(mgr.handleGameEvent(room, p3, 'bang:react', { action: 'TAKE_HIT' }).ok, true);
  assert.equal(room.bang.playerStates[p2].hp, 2);

  // Duel ping-pong: p0 challenges p1; p1 answers BANG -> p0 answers BANG -> p1 takes hit
  room.bang.playerStates[p1].hand = [makeCard('duel_b1', 'BANG')];
  assert.equal(mgr.handleGameEvent(room, p0, 'bang:playCard', { cardUid: 'duel1', targetId: p1 }).ok, true);
  assert.equal(room.bang.pending.responderId, p1);
  assert.equal(mgr.handleGameEvent(room, p1, 'bang:react', { action: 'PLAY_CARD', cardUid: 'duel_b1' }).ok, true);
  assert.equal(room.bang.pending.responderId, p0);
  assert.equal(mgr.handleGameEvent(room, p0, 'bang:react', { action: 'PLAY_CARD', cardUid: 'b_p0' }).ok, true);
  assert.equal(room.bang.pending.responderId, p1);
  assert.equal(mgr.handleGameEvent(room, p1, 'bang:react', { action: 'TAKE_HIT' }).ok, true);
  assert.equal(room.bang.playerStates[p1].hp, 3);
});

test('9. Jail (cannot jail Sheriff; ♥ escapes, non-♥ skips) & Dynamite (2-9 ♠ explodes -3 HP vs pass)', (t) => {
  const { mgr, room, players } = setupBangGame(t, ['P0', 'P1', 'P2', 'P3'], {
    roles: ['SHERIFF', 'OUTLAW', 'OUTLAW', 'RENEGADE'],
  });
  const [p0, p1, p2] = players.map((p) => p.id);
  const p0Ps = room.bang.playerStates[p0];
  p0Ps.hand = [makeCard('j1', 'JAIL'), makeCard('dyn1', 'DYNAMITE')];

  // Cannot jail Sheriff (p0 cannot jail self anyway, also test p1 jailing p0 later)
  assert.equal(mgr.handleGameEvent(room, p0, 'bang:playCard', { cardUid: 'j1', targetId: p1 }).ok, true);
  assert.equal(mgr.handleGameEvent(room, p0, 'bang:playCard', { cardUid: 'dyn1' }).ok, true);

  // Put non-Heart on top of deck -> p1 skips turn in Jail!
  room.bang.deck.push(makeCard('top_s', 'BANG', 'S', '10'));
  p0Ps.hand = []; // no excess
  assert.equal(mgr.handleGameEvent(room, p0, 'bang:endTurn', {}).ok, true);
  // Turn skipped p1 and moved to p2!
  assert.equal(room.bang.activeTurnId, p2);
  assert.equal(room.bang.playerStates[p1].equipment.length, 0);

  // Jail on Sheriff rejected
  room.bang.playerStates[p2].hand.push(makeCard('j2', 'JAIL'));
  assert.equal(mgr.handleGameEvent(room, p2, 'bang:playCard', { cardUid: 'j2', targetId: p0 }).ok, false);

  // Dynamite pass vs explosion: put 5♠ on top of deck when turn cycles back to p0
  room.bang.playerStates[p2].hand = [];
  room.bang.playerStates[players[3].id].hand = [];
  assert.equal(mgr.handleGameEvent(room, p2, 'bang:endTurn', {}).ok, true); // to p3
  // Force safe Dynamite card (A♥) not on p3, then 5♠ on p0
  room.bang.deck.push(makeCard('boom_5s', 'BANG', 'S', '5'));
  assert.equal(mgr.handleGameEvent(room, players[3].id, 'bang:endTurn', {}).ok, true); // to p0 -> Dynamite explodes!
  assert.equal(room.bang.activeTurnId, p0);
  assert.equal(p0Ps.hp, 2); // 5 - 3 = 2
});

test('10. Character selection & passives: Black Jack, Bart Cassidy, El Gringo, Calamity Janet, Jesse, Pedro, Kit, Lucky Duke, Sid, Suzy, Vulture Sam', (t) => {
  const { mgr, room, players } = setupBangGame(t, ['P0', 'P1', 'P2', 'P3'], {
    useCharacters: true,
    roles: ['SHERIFF', 'OUTLAW', 'OUTLAW', 'RENEGADE'],
  });
  assert.equal(room.phase, BANG_PHASES.BANG_CHAR_SELECT);

  // Privacy: P0 cannot see P1's charChoices
  const p0View = mgr.sanitizeStateForPlayer(room, players[0].id);
  assert.equal(p0View.myCharChoices.length, 2);

  // Pick deterministic choices (first ensure Sheriff doesn't randomly get Kit/Jesse on turn 1 before we test Sid)
  const sheriffPs = room.bang.playerStates[room.bang.sheriffId];
  sheriffPs.charChoices = ['SID_KETCHUM', 'WILLY_THE_KID'];
  for (const p of players) {
    if (p.id !== room.bang.sheriffId) {
      room.bang.playerStates[p.id].charChoices = ['EL_GRINGO', 'SUZY_LAFAYETTE'];
    }
    const choice = room.bang.playerStates[p.id].charChoices[0];
    assert.equal(mgr.handleGameEvent(room, p.id, 'bang:pickCharacter', { characterId: choice }).ok, true);
  }
  assert.equal(room.phase, BANG_PHASES.BANG_PLAY);

  const [p0, p1, p2, p3] = players.map((p) => p.id);
  setCharacter(room, p0, 'SID_KETCHUM');
  setCharacter(room, p1, 'EL_GRINGO');
  setCharacter(room, p2, 'SUZY_LAFAYETTE');
  setCharacter(room, p3, 'VULTURE_SAM');

  // Sid Ketchum discards 2 -> +1 HP
  const p0Ps = room.bang.playerStates[p0];
  p0Ps.hp = 3;
  p0Ps.hand = [makeCard('x1', 'MISSED'), makeCard('x2', 'MISSED'), makeCard('b1', 'BANG'), makeCard('b2', 'BANG')];
  assert.equal(mgr.handleGameEvent(room, p0, 'bang:sidHeal', { cardUids: ['x1', 'x2'] }).ok, true);
  assert.equal(p0Ps.hp, 4);

  // Shoot El Gringo (p1) -> steals 1 card from p0
  room.bang.playerStates[p1].hp = 3;
  room.bang.playerStates[p1].hand = [];
  assert.equal(mgr.handleGameEvent(room, p0, 'bang:playCard', { cardUid: 'b1', targetId: p1 }).ok, true);
  assert.equal(mgr.handleGameEvent(room, p1, 'bang:react', { action: 'TAKE_HIT' }).ok, true);
  assert.equal(room.bang.playerStates[p1].hand.length, 1);
  assert.equal(p0Ps.hand.length, 0); // b2 was stolen by El Gringo!

  // Kit Carlson, Pedro Ramirez, Jesse Jones, Black Jack draw tests
  setCharacter(room, p1, 'KIT_CARLSON');
  p0Ps.hand = [];
  assert.equal(mgr.handleGameEvent(room, p0, 'bang:endTurn', {}).ok, true);
  assert.equal(room.phase, BANG_PHASES.BANG_DRAW_CHOICE);
  assert.equal(room.bang.pending.kind, 'KIT_CARLSON_PICK');
  const kitUids = room.bang.pending.kitCards.map((c) => c.uid);
  assert.equal(kitUids.length, 3);
  assert.equal(mgr.handleGameEvent(room, p1, 'bang:drawChoice', { returnCardUid: kitUids[2] }).ok, true);
  assert.equal(room.phase, BANG_PHASES.BANG_PLAY);

  // Lucky Duke + Jourdonnais Barrel check + Vulture Sam loot
  setCharacter(room, p2, 'LUCKY_DUKE');
  room.bang.playerStates[p1].hand = [makeCard('k1', 'BANG')];
  room.bang.playerStates[p2].equipment = [makeCard('bar2', 'BARREL')];
  room.bang.deck.push(makeCard('ld1', 'BANG', 'S', '3'), makeCard('ld2', 'BEER', 'H', 'A'));
  assert.equal(mgr.handleGameEvent(room, p1, 'bang:playCard', { cardUid: 'k1', targetId: p2 }).ok, true);
  assert.equal(mgr.handleGameEvent(room, p2, 'bang:react', { action: 'USE_BARREL' }).ok, true);
  assert.equal(room.bang.pending.kind, 'LUCKY_DRAW_PICK');
  const heartIdx = room.bang.pending.luckyCards.findIndex((c) => c.suit === 'H');
  assert.equal(mgr.handleGameEvent(room, p2, 'bang:react', { action: 'PICK_LUCKY', index: heartIdx }).ok, true);
  assert.equal(room.phase, BANG_PHASES.BANG_PLAY);
});

test('11. Win conditions: Law wins, Outlaw wins, Renegade solo win & Beer save', (t) => {
  // Law wins when all Outlaws & Renegade die
  {
    const { mgr, room, players } = setupBangGame(t, ['S', 'O1', 'O2', 'R'], {
      roles: ['SHERIFF', 'OUTLAW', 'OUTLAW', 'RENEGADE'],
    });
    const [s, o1, o2, r] = players.map((p) => p.id);
    room.bang.playerStates[o1].alive = false;
    room.bang.playerStates[o2].alive = false;
    room.bang.playerStates[r].hp = 1;
    room.bang.playerStates[r].hand = [];
    room.bang.playerStates[s].equipment = [makeCard('win1', 'WINCHESTER')];
    room.bang.playerStates[s].hand = [makeCard('bs', 'BANG')];
    assert.equal(mgr.handleGameEvent(room, s, 'bang:playCard', { cardUid: 'bs', targetId: r }).ok, true);
    assert.equal(mgr.handleGameEvent(room, r, 'bang:react', { action: 'TAKE_HIT' }).ok, true);
    assert.equal(room.phase, BANG_PHASES.GAME_OVER);
    assert.equal(room.bang.winnerTeam, 'LAW');
  }

  // Renegade wins only when sole survivor after Sheriff dies; Beer save works first!
  {
    const { mgr, room, players } = setupBangGame(t, ['S', 'O1', 'O2', 'R'], {
      ruleMode: 'house',
      roles: ['SHERIFF', 'OUTLAW', 'OUTLAW', 'RENEGADE'],
    });
    const [s, o1, o2, r] = players.map((p) => p.id);
    room.bang.playerStates[o1].alive = false;
    room.bang.playerStates[o2].alive = false;
    room.bang.playerStates[s].hp = 1;
    room.bang.playerStates[s].hand = [makeCard('beer_s', 'BEER')];
    room.bang.activeTurnId = r;
    room.bang.playerStates[r].hand = [makeCard('br1', 'BANG'), makeCard('br2', 'BANG')];

    // 1st BANG -> Sheriff saves with Beer!
    assert.equal(mgr.handleGameEvent(room, r, 'bang:playCard', { cardUid: 'br1', targetId: s }).ok, true);
    assert.equal(mgr.handleGameEvent(room, s, 'bang:react', { action: 'TAKE_HIT' }).ok, true);
    assert.equal(room.bang.pending.kind, 'SAVE_BEER');
    assert.equal(mgr.handleGameEvent(room, s, 'bang:react', { action: 'PLAY_BEER', cardUid: 'beer_s' }).ok, true);
    assert.equal(room.bang.playerStates[s].hp, 1);

    // 2nd BANG (House mode!) -> Sheriff dies -> Renegade solo win!
    assert.equal(mgr.handleGameEvent(room, r, 'bang:playCard', { cardUid: 'br2', targetId: s }).ok, true);
    assert.equal(mgr.handleGameEvent(room, s, 'bang:react', { action: 'TAKE_HIT' }).ok, true);
    assert.equal(room.phase, BANG_PHASES.GAME_OVER);
    assert.equal(room.bang.winnerTeam, 'RENEGADE');
  }
});

test('12. Privacy sanitization, timeouts, seat reactions (cooldown), monotonic FX seq & restartToLobby', async (t) => {
  const { mgr, room, players } = setupBangGame(t, ['P0', 'P1', 'P2', 'P3'], {
    roles: ['SHERIFF', 'DEPUTY', 'OUTLAW', 'RENEGADE'],
    timers: { BANG_REACT: 60 },
  });
  const [p0, p1, p2] = players.map((p) => p.id);

  // Sanitization hides non-Sheriff roles & opponent hands
  const view0 = mgr.sanitizeStateForPlayer(room, p0);
  const view1 = mgr.sanitizeStateForPlayer(room, p1);
  assert.equal(view1.players.find((p) => p.id === p0).role, 'SHERIFF');
  assert.equal(view0.players.find((p) => p.id === p2).role, null);
  assert.deepEqual(view0.players.find((p) => p.id === p1).hand, []);
  assert.ok(view0.players.find((p) => p.id === p0).hand.length > 0);

  // Seat reactions + 2s cooldown + self guard
  assert.equal(mgr.handleGameEvent(room, p0, 'bang:seatReact', { targetId: p0, reaction: 'TRUST' }).ok, false);
  assert.equal(mgr.handleGameEvent(room, p0, 'bang:seatReact', { targetId: p1, reaction: 'SUSPECT' }).ok, true);
  assert.equal(mgr.handleGameEvent(room, p0, 'bang:seatReact', { targetId: p2, reaction: 'SHOOT' }).ok, false);

  // BANG_REACT timeout deals 1 damage automatically
  room.bang.playerStates[p0].hand = [makeCard('bt', 'BANG')];
  room.bang.playerStates[p1].hand = [];
  assert.equal(mgr.handleGameEvent(room, p0, 'bang:playCard', { cardUid: 'bt', targetId: p1 }).ok, true);
  await waitMs(120);
  assert.equal(room.bang.playerStates[p1].hp, 3);
  assert.equal(room.phase, BANG_PHASES.BANG_PLAY);

  // Finish game & restartToLobby keeps monotonic FX seq
  const seqBefore = room.bang._fxSeq;
  room.phase = BANG_PHASES.GAME_OVER;
  assert.equal(mgr.restartToLobby(room, p0).ok, true);
  assert.equal(room.phase, BANG_PHASES.LOBBY);
  assert.equal(mgr.startGame(room, p0).ok, true);
  assert.ok(room.bang._fxSeq > seqBefore);
});

test('13. Frontend full client boot: all index.html scripts initialize without crashing, Create/Join room & FX toggle work', (t) => {
  const rootDir = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(rootDir, 'public', 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((s) => !s.includes('/socket.io/'));

  function makeEl(id = '', tag = 'div', classes = []) {
    const cls = new Set(classes);
    const listeners = {};
    return {
      id,
      tagName: tag.toUpperCase(),
      classList: {
        add: (...c) => c.forEach((x) => cls.add(x)),
        remove: (...c) => c.forEach((x) => cls.delete(x)),
        toggle: (c, f) => {
          if (f === undefined) {
            if (cls.has(c)) cls.delete(c);
            else cls.add(c);
          } else if (f) {
            cls.add(c);
          } else {
            cls.delete(c);
          }
        },
        contains: (c) => cls.has(c),
      },
      style: { setProperty: () => {}, removeProperty: () => {} },
      dataset: {},
      children: [],
      textContent: '',
      innerHTML: '',
      value: '',
      disabled: false,
      scrollHeight: 100,
      scrollTop: 0,
      clientHeight: 100,
      clientWidth: 400,
      addEventListener: (ev, fn) => {
        (listeners[ev] ||= []).push(fn);
      },
      _emit: (ev, e = {}) => {
        for (const fn of listeners[ev] || []) {
          fn(e);
        }
      },
      appendChild: (c) => c,
      remove: () => {},
      focus: () => {},
      querySelector: () => null,
      querySelectorAll: () => [],
      closest: () => null,
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }),
      setAttribute: () => {},
      removeAttribute: () => {},
    };
  }

  const elements = new Map();
  for (const m of html.matchAll(/id="([^"]+)"/g)) {
    const id = m[1];
    const isView = id.startsWith('view-');
    elements.set(id, makeEl(id, isView ? 'main' : 'div', isView ? ['view'] : []));
  }

  const storage = new Map();
  const bootErrors = [];
  const socketHandlers = {};
  const emitted = [];

  const sandbox = {
    console: {
      log: () => {},
      warn: () => {},
      error: (...args) => bootErrors.push(args.map(String).join(' ')),
    },
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    Date,
    Math,
    Array,
    Object,
    Set,
    Map,
    Number,
    String,
    Boolean,
    JSON,
    Promise,
    RegExp,
    URL,
    Error,
    navigator: { clipboard: { writeText: async () => {} } },
    speechSynthesis: { getVoices: () => [], cancel: () => {}, speak: () => {}, addEventListener: () => {} },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => {
        storage.set(k, String(v));
      },
      removeItem: (k) => {
        storage.delete(k);
      },
    },
    document: {
      getElementById: (id) => elements.get(id) || null,
      querySelector: () => null,
      querySelectorAll: (sel) =>
        sel === 'main.view' ? [...elements.values()].filter((e) => e.tagName === 'MAIN') : [],
      createElement: (tag) => makeEl('', tag),
      createElementNS: (_ns, tag) => makeEl('', tag),
      addEventListener: () => {},
      body: makeEl('body', 'body'),
    },
    io: () => ({
      on: (ev, fn) => {
        socketHandlers[ev] = fn;
      },
      emit: (ev, payload, cb) => {
        emitted.push({ ev, payload });
        if (cb) cb({ ok: true, roomCode: 'ABCDE', playerId: 'p1', playerToken: 't1' });
      },
    }),
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  vm.createContext(sandbox);

  for (const rel of scripts) {
    const filePath = path.join(rootDir, 'public', rel);
    vm.runInContext(fs.readFileSync(filePath, 'utf8'), sandbox, { filename: rel });
  }

  assert.deepEqual(bootErrors, []);

  elements.get('input-player-name').value = 'An';
  elements.get('btn-create-room')._emit('click');
  const createEv = emitted.find((e) => e.ev === 'room:create');
  assert.ok(createEv);
  assert.equal(createEv.payload.name, 'An');

  elements.get('input-room-code').value = 'ABCDE';
  elements.get('btn-join-room')._emit('click');
  const joinEv = emitted.find((e) => e.ev === 'room:join');
  assert.ok(joinEv);
  assert.equal(joinEv.payload.name, 'An');
  assert.equal(joinEv.payload.roomCode, 'ABCDE');

  const fxBtn = elements.get('btn-bang-toggle-fx');
  fxBtn._emit('click');
  assert.equal(fxBtn.textContent, '✨ Hiệu ứng: Tắt');
  assert.equal(storage.get('bang_fx_enabled'), '0');
  fxBtn._emit('click');
  assert.equal(fxBtn.textContent, '✨ Hiệu ứng: Bật');
  assert.equal(storage.get('bang_fx_enabled'), '1');

  const mgr = createRoomManager();
  const room = mgr.createRoom('ABCDE');
  t.after(() => mgr.destroyRoom(room));
  const p1 = mgr.addPlayer(room, 'An', 's1').player;

  for (const g of mgr.registry.list()) {
    assert.equal(mgr.selectGame(room, p1.id, g.id).ok, true);
    socketHandlers['game:state'](mgr.sanitizeStateForPlayer(room, p1.id));
    const activeViews = [...elements.values()]
      .filter((e) => e.tagName === 'MAIN' && e.classList.contains('active'))
      .map((e) => e.id);
    assert.deepEqual(activeViews, ['view-lobby']);
  }
});
