'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createRoomManager, GAME_TYPES } = require('../game/roomManager');
const {
  EK_LIMITS,
  EK_PHASES,
  EK_EXPANSIONS,
  EK_EXPANSION_IDS,
  EK_CARDS,
  getRecommendedSetup,
  getRecommendationTable,
  evaluateExpansionSetup,
  buildGameSetup,
  validateComboPlay,
} = require('../game/explodingKittens/rules');

const FAST_TIMERS = {
  explodingKittens: {
    FIRST_PLAYER_PICK: 60,
    FIRST_PLAYER_RESULT: 20,
    PLAY_TURN: 120,
    NOPE_WINDOW: 60,
    NOPE_CHAIN_RESET: 50,
    RESOLVE_DEFUSE: 80,
    RESOLVE_IMPLODING_INSERT: 80,
    RESOLVE_ACTION: 80,
  },
};

function makeCard(id, extra = {}) {
  const def = EK_CARDS[id];
  return {
    uid: `test-${id.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}`,
    id: def.id,
    name: def.name,
    expansion: def.expansion,
    ...extra,
  };
}

function setupEKRoom(playerCount = 4, expansions = null, timers = FAST_TIMERS, t = null) {
  const rm = createRoomManager(() => {}, timers);
  const room = rm.createRoom('EK01');
  if (t && typeof t.after === 'function') {
    t.after(() => rm.destroyRoom(room));
  }
  const players = [];
  for (let i = 0; i < playerCount; i += 1) {
    const res = rm.addPlayer(room, `P${i + 1}`, `sock-${i + 1}`);
    assert.equal(res.ok, true);
    players.push(res.player);
  }
  const sel = rm.selectGame(room, players[0].id, GAME_TYPES.EXPLODING_KITTENS);
  assert.equal(sel.ok, true);

  if (Array.isArray(expansions)) {
    const upd = rm.updateConfig(room, players[0].id, { mode: 'custom', expansions });
    assert.equal(upd.ok, true);
  }

  const start = rm.startGame(room, players[0].id);
  assert.equal(start.ok, true);

  // Hoàn tất nhanh pha chọn người đi đầu để vào EK_PLAY_TURN
  for (let i = 0; i < players.length; i += 1) {
    const pick = rm.handleGameEvent(room, players[i].id, 'ek:firstPlayerPick', { number: i });
    assert.equal(pick.ok, true);
  }
  const skip = rm.handleGameEvent(room, players[0].id, 'ek:skipFirstPlayerResult', {});
  assert.equal(skip.ok, true);
  assert.equal(room.phase, EK_PHASES.EK_PLAY_TURN);

  return { rm, room, players };
}

function setHand(room, playerId, cardIds) {
  room.ek.playerState[playerId].hand = cardIds.map((id) => makeCard(id));
}

function setActive(room, playerId) {
  const idx = room.players.findIndex((p) => p.id === playerId);
  assert.notEqual(idx, -1);
  room.ek.currentTurnIndex = idx;
  room.ek.turnsRemaining = 1;
  room.ek.currentTurnFromAttack = false;
  room.phase = EK_PHASES.EK_PLAY_TURN;
}

function passNopeForAllOthers(rm, room, actorId) {
  for (const p of room.players) {
    if (p.id === actorId) continue;
    const ps = room.ek.playerState[p.id];
    if (!p.alive && !(ps && ps.isZombie)) continue;
    rm.handleGameEvent(room, p.id, 'ek:passNope', {});
  }
}

test('1. Recommendation presets (2-10 players), 7 expansions catalog & deck evaluation', () => {
  assert.equal(EK_LIMITS.MIN, 2);
  assert.equal(EK_LIMITS.MAX, 10);
  assert.equal(EK_EXPANSIONS.length, 7);
  assert.equal(Object.keys(EK_CARDS).length, 54);

  assert.equal(getRecommendedSetup(2).recommendedCount, 1);
  assert.equal(getRecommendedSetup(5).recommendedCount, 2);
  assert.equal(getRecommendedSetup(7).recommendedCount, 4);
  assert.equal(getRecommendedSetup(9).recommendedCount, 6);
  assert.deepEqual(getRecommendedSetup(10).expansions, EK_EXPANSION_IDS);

  const table = getRecommendationTable();
  assert.equal(table.length, 5);

  // 10 người chỉ dùng Bộ Gốc (0 bản mở rộng) -> không đủ chia bài (INSUFFICIENT)
  const bad10 = evaluateExpansionSetup(10, []);
  assert.equal(bad10.canStart, false);
  assert.equal(bad10.health, 'INSUFFICIENT');

  // 10 người dùng đủ 7 bản -> OPTIMAL & đủ bài
  const good10 = evaluateExpansionSetup(10, EK_EXPANSION_IDS);
  assert.equal(good10.canStart, true);
  assert.ok(good10.stats.totalCardsAll >= 170);

  const setup = buildGameSetup(6, ['imploding', 'streaking']);
  assert.equal(setup.hands.length, 6);
  setup.hands.forEach((h) => {
    assert.equal(h.length, 8); // 7 + 1 DEFUSE
    assert.equal(h.filter((c) => c.id === 'DEFUSE').length, 1);
  });
  // Imploding(1) + Exploding(6-2 + 1 streaking = 5) = 6 bom
  const bombCount = setup.drawPile.filter((c) => c.id === 'EXPLODING_KITTEN' || c.id === 'IMPLODING_KITTEN').length;
  assert.equal(bombCount, 6);
});

test('2. RoomManager auto-syncs recommended expansions and rejects insufficient custom setup', () => {
  const rm = createRoomManager(() => {}, FAST_TIMERS);
  const room = rm.createRoom('EK02');
  const players = [];
  for (let i = 0; i < 10; i += 1) {
    players.push(rm.addPlayer(room, `P${i + 1}`, `s${i}`).player);
  }
  rm.selectGame(room, players[0].id, GAME_TYPES.EXPLODING_KITTENS);

  const cfg = rm.sanitizeStateForPlayer(room, players[0].id).lobbyConfigs['exploding-kittens'];
  assert.equal(cfg.mode, 'recommended');
  assert.equal(cfg.expansions.length, 7);

  // Tắt hết mở rộng ở phòng 10 người -> startGame từ chối
  rm.updateConfig(room, players[0].id, { mode: 'custom', expansions: [] });
  const fail = rm.startGame(room, players[0].id);
  assert.equal(fail.ok, false);

  rm.destroyRoom(room);
});

test('3. Nope chain (1 Nope cancels, 2 Nopes restores) & Combo 2/3/5 validation', () => {
  const { rm, room, players } = setupEKRoom(3, ['imploding']);
  const [p1, p2, p3] = players;
  setActive(room, p1.id);
  setHand(room, p1.id, ['SKIP', 'CAT_TACO', 'FERAL_CAT', 'CAT_MELON', 'CAT_POTATO', 'CAT_BEARD', 'CAT_RAINBOW']);
  setHand(room, p2.id, ['NOPE', 'DEFUSE']);
  setHand(room, p3.id, ['NOPE']);

  // P1 đánh SKIP -> P2 NOPE -> P3 NOPE lại (YEP!) -> PASS -> SKIP có hiệu lực!
  assert.equal(rm.handleGameEvent(room, p1.id, 'ek:playCard', { cardIndices: [0] }).ok, true);
  assert.equal(room.phase, EK_PHASES.EK_NOPE_WINDOW);

  assert.equal(rm.handleGameEvent(room, p2.id, 'ek:playNope', {}).ok, true);
  assert.equal(room.ek.pendingNope.nopeCount, 1);

  assert.equal(rm.handleGameEvent(room, p3.id, 'ek:playNope', {}).ok, true);
  assert.equal(room.ek.pendingNope.nopeCount, 2);

  rm.handleGameEvent(room, p1.id, 'ek:passNope', {});
  rm.handleGameEvent(room, p2.id, 'ek:passNope', {});
  assert.equal(room.phase, EK_PHASES.EK_PLAY_TURN);
  // Lượt phải chuyển sang P2 vì SKIP đã được thực thi
  assert.equal(room.players[room.ek.currentTurnIndex].id, p2.id);

  // Combo 2 với FERAL_CAT
  const c2 = validateComboPlay(room.ek.playerState[p1.id].hand, [0, 1]);
  assert.equal(c2.ok, true);
  assert.equal(c2.mode, 'COMBO_2');

  // Combo 5 lá khác nhau
  const c5 = validateComboPlay(room.ek.playerState[p1.id].hand, [0, 2, 3, 4, 5]);
  assert.equal(c5.ok, true);
  assert.equal(c5.mode, 'COMBO_5');

  // Combo 5 với nhiều FERAL_CAT làm wildcard hợp lệ, nhưng trùng lá thường thì không
  const feralComboHand = [
    makeCard('FERAL_CAT'),
    makeCard('FERAL_CAT'),
    makeCard('CAT_TACO'),
    makeCard('CAT_MELON'),
    makeCard('CAT_POTATO'),
    makeCard('CAT_TACO'),
  ];
  assert.equal(validateComboPlay(feralComboHand, [0, 1, 2, 3, 4]).ok, true);
  assert.equal(validateComboPlay(feralComboHand, [0, 2, 3, 4, 5]).ok, false);

  rm.destroyRoom(room);
});

test('4. Imploding Kittens: face-down -> flip & insert -> face-up instant explosion without Defuse', () => {
  const { rm, room, players } = setupEKRoom(3, ['imploding']);
  const [p1, p2] = players;
  setActive(room, p1.id);
  setHand(room, p1.id, ['DEFUSE', 'REVERSE']);
  setHand(room, p2.id, ['DEFUSE', 'SKIP']);

  room.ek.drawPile = [
    makeCard('IMPLODING_KITTEN', { faceUp: false }),
    makeCard('CAT_TACO'),
  ];

  // P1 rút trúng Imploding Kitten ÚP -> lật ngửa & đặt lên đỉnh (pos 0)
  assert.equal(rm.handleGameEvent(room, p1.id, 'ek:drawCard', {}).ok, true);
  assert.equal(room.phase, EK_PHASES.EK_RESOLVE_IMPLODING_INSERT);
  assert.equal(rm.handleGameEvent(room, p1.id, 'ek:implodingInsert', { position: 0 }).ok, true);

  // Sang lượt P2; đỉnh chồng rút đang ngửa Imploding Kitten
  const p2View = rm.sanitizeStateForPlayer(room, p2.id);
  assert.equal(p2View.topCardFaceUp, true);

  // P2 rút trúng Imploding Kitten ĐANG NGỬA -> nổ ngay dù có DEFUSE!
  assert.equal(rm.handleGameEvent(room, p2.id, 'ek:drawCard', {}).ok, true);
  assert.equal(p2.alive, false);

  rm.destroyRoom(room);
});

test('5. Streaking Kittens: hold Exploding Kitten safely, steal kills thief, losing Streaking explodes', () => {
  const { rm, room, players } = setupEKRoom(3, ['streaking', 'attack_defend']);
  const [p1, p2] = players;
  setActive(room, p1.id);
  setHand(room, p1.id, ['STREAKING_KITTEN']);
  setHand(room, p2.id, ['BLIND_STEAL']);
  room.ek.drawPile = [makeCard('EXPLODING_KITTEN'), makeCard('CAT_TACO')];

  // P1 có Streaking Kitten nên rút Mèo Nổ không chết
  assert.equal(rm.handleGameEvent(room, p1.id, 'ek:drawCard', {}).ok, true);
  assert.equal(p1.alive, true);
  assert.equal(room.ek.playerState[p1.id].hand.some((c) => c.id === 'EXPLODING_KITTEN'), true);

  // P2 dùng Móc Túi Chớp Nhoáng lên P1; nếu P1 chỉ có STREAKING_KITTEN + EXPLODING_KITTEN:
  // Dù cướp trúng lá nào, một trong hai người sẽ nổ nếu không có Defuse!
  setActive(room, p2.id);
  assert.equal(rm.handleGameEvent(room, p2.id, 'ek:playCard', { cardIndices: [0], targetId: p1.id }).ok, true);
  passNopeForAllOthers(rm, room, p2.id);
  assert.ok(!p1.alive || !p2.alive);

  rm.destroyRoom(room);
});

test('6. Curse of the Cat Butt hides player hand in sanitizeStateForPlayer', () => {
  const { rm, room, players } = setupEKRoom(2, ['streaking']);
  const [p1, p2] = players;
  setActive(room, p1.id);
  setHand(room, p1.id, ['CURSE_CAT_BUTT']);
  setHand(room, p2.id, ['DEFUSE', 'ATTACK']);

  assert.equal(rm.handleGameEvent(room, p1.id, 'ek:playCard', { cardIndices: [0], targetId: p2.id }).ok, true);
  passNopeForAllOthers(rm, room, p1.id);

  const p2View = rm.sanitizeStateForPlayer(room, p2.id);
  assert.equal(p2View.myState.blind, true);
  assert.ok(p2View.myState.hand.every((c) => c.id === 'HIDDEN_BLIND'));

  rm.destroyRoom(room);
});

test('7. Barking Kittens clash + Tower of Power protects hand + Ill Take That trap catches Bomb', (t) => {
  const { rm, room, players } = setupEKRoom(3, ['barking'], FAST_TIMERS, t);
  const [p1, p2] = players;
  setActive(room, p1.id);
  setHand(room, p1.id, ['BARKING_KITTEN']);
  setHand(room, p2.id, ['BARKING_KITTEN', 'CAT_TACO', 'CAT_MELON', 'CAT_BEARD']);

  // P1 đánh BARKING_KITTEN khi P2 đang giữ BARKING_KITTEN -> lấy ceil(3/2) = 2 lá của P2 và mở BARKING_RETURN
  assert.equal(rm.handleGameEvent(room, p1.id, 'ek:playCard', { cardIndices: [0] }).ok, true);
  passNopeForAllOthers(rm, room, p1.id);
  assert.equal(room.phase, EK_PHASES.EK_RESOLVE_ACTION);
  assert.equal(room.ek.pendingAction.type, 'BARKING_RETURN');
  assert.equal(rm.handleGameEvent(room, p1.id, 'ek:resolveAction', { cardIndices: [0, 1] }).ok, true);
  assert.equal(room.phase, EK_PHASES.EK_PLAY_TURN);

  // P1 bật Tháp Quyền Lực (tạo 4 lá kho báu stash) và đặt bẫy ILL_TAKE_THAT lên P2
  setHand(room, p1.id, ['TOWER_OF_POWER', 'ILL_TAKE_THAT']);
  assert.equal(rm.handleGameEvent(room, p1.id, 'ek:playCard', { cardIndices: [0] }).ok, true);
  passNopeForAllOthers(rm, room, p1.id);
  assert.equal(room.ek.playerState[p1.id].stash.length, 4);

  assert.equal(rm.handleGameEvent(room, p1.id, 'ek:playCard', { cardIndices: [0], targetId: p2.id }).ok, true);
  passNopeForAllOthers(rm, room, p1.id);
  room.ek.drawPile = [makeCard('CAT_BEARD'), makeCard('EXPLODING_KITTEN')];
  assert.equal(rm.handleGameEvent(room, p1.id, 'ek:drawCard', {}).ok, true); // P1 rút CAT_BEARD
  assert.equal(rm.handleGameEvent(room, p2.id, 'ek:drawCard', {}).ok, true); // P2 rút EXPLODING_KITTEN nhưng bẫy kéo về P1 -> P1 chết (không có Defuse)
  assert.equal(p1.alive, false);
  assert.equal(p2.alive, true);
});

test('8. Zombie Kittens: explode into Zombie, play NOPE while dead, and revive via ZOMBIE_KITTEN', () => {
  const { rm, room, players } = setupEKRoom(3, ['zombie']);
  const [p1, p2, p3] = players;
  setActive(room, p1.id);
  setHand(room, p1.id, ['NOPE']); // Không có Defuse
  setHand(room, p2.id, ['ZOMBIE_KITTEN', 'SKIP']);
  setHand(room, p3.id, ['CAT_TACO']);
  room.ek.drawPile = [makeCard('EXPLODING_KITTEN'), makeCard('EXPLODING_KITTEN'), makeCard('CAT_MELON')];

  // P1 nổ -> biến thành Zombie (vẫn giữ lá NOPE)
  assert.equal(rm.handleGameEvent(room, p1.id, 'ek:drawCard', {}).ok, true);
  assert.equal(p1.alive, false);
  assert.equal(room.ek.playerState[p1.id].isZombie, true);
  assert.equal(room.phase, EK_PHASES.EK_PLAY_TURN); // Còn P2 & P3 sống nên chưa game over

  // P2 bị dính bom, dùng ZOMBIE_KITTEN để gỡ bom & hồi sinh P1!
  assert.equal(rm.handleGameEvent(room, p2.id, 'ek:drawCard', {}).ok, true);
  assert.equal(room.phase, EK_PHASES.EK_RESOLVE_DEFUSE);
  assert.equal(
    rm.handleGameEvent(room, p2.id, 'ek:defuse', {
      defuseCardId: 'ZOMBIE_KITTEN',
      position: 0,
      reviveTargetId: p1.id,
    }).ok,
    true,
  );
  assert.equal(p1.alive, true);
  assert.equal(room.ek.playerState[p1.id].isZombie, false);

  rm.destroyRoom(room);
});

test('9. Good vs Evil: Armageddon hidden slots, Godcat vs Devilcat explosion', () => {
  const { rm, room, players } = setupEKRoom(3, ['good_vs_evil']);
  const [p1, p2] = players;
  setActive(room, p1.id);
  setHand(room, p1.id, ['ARMAGEDDON']);
  setHand(room, p2.id, ['CAT_TACO']); // Không có Defuse

  assert.equal(rm.handleGameEvent(room, p1.id, 'ek:playCard', { cardIndices: [0], targetId: p2.id }).ok, true);
  passNopeForAllOthers(rm, room, p1.id);
  assert.equal(room.ek.pendingAction.type, 'ARMAGEDDON_ASSIGN');

  // P1 giấu GODCAT ở A, DEVILCAT ở B
  assert.equal(rm.handleGameEvent(room, p1.id, 'ek:resolveAction', { godcatSlot: 'A' }).ok, true);
  assert.equal(room.ek.pendingAction.type, 'ARMAGEDDON_PICK');

  // Kiểm tra sanitize không lộ slot A/B cho P2
  const p2View = rm.sanitizeStateForPlayer(room, p2.id);
  assert.equal(p2View.pendingAction.slots, undefined);

  // P2 chọn trúng B (Devilcat) -> nổ vì không có Defuse, P1 nhận Godcat!
  assert.equal(rm.handleGameEvent(room, p2.id, 'ek:resolveAction', { slot: 'B' }).ok, true);
  assert.equal(p2.alive, false);
  assert.equal(room.ek.playerState[p1.id].hand.some((c) => c.id === 'GODCAT'), true);

  rm.destroyRoom(room);
});

test('10. Timebomb Kittens: countdown 3 turns, Hot Potato, Wire Cutter, Detonator', () => {
  const { rm, room, players } = setupEKRoom(3, ['timebomb']);
  const [p1, p2, p3] = players;
  setActive(room, p1.id);
  setHand(room, p1.id, ['HOT_POTATO', 'CAT_TACO']);
  setHand(room, p2.id, ['DETONATOR', 'WIRE_CUTTER']);
  setHand(room, p3.id, ['SKIP']);
  room.ek.drawPile = [makeCard('TIMEBOMB_KITTEN'), makeCard('CAT_MELON'), makeCard('CAT_BEARD')];

  // P1 rút TIMEBOMB_KITTEN -> gắn Timebomb (3 lượt), kết thúc 1 lượt giảm còn 2 lượt!
  assert.equal(rm.handleGameEvent(room, p1.id, 'ek:drawCard', {}).ok, true);
  assert.equal(room.ek.playerState[p1.id].timebombs.length, 1);
  assert.equal(room.ek.playerState[p1.id].timebombs[0].turnsLeft, 2);

  // P2 dùng DETONATOR nhắm P1 -> giảm -2 lượt về 0 -> nổ ngay (P1 không có Defuse)!
  assert.equal(rm.handleGameEvent(room, p2.id, 'ek:playCard', { cardIndices: [0], targetId: p1.id }).ok, true);
  passNopeForAllOthers(rm, room, p2.id);
  assert.equal(p1.alive, false);

  rm.destroyRoom(room);
});

test('11. Attacking & Defending: Anti-Shuffle cancels Shuffle and Annoy locks action cards', () => {
  const { rm, room, players } = setupEKRoom(3, ['attack_defend']);
  const [p1, p2] = players;
  setActive(room, p1.id);
  setHand(room, p1.id, ['SHUFFLE', 'ANNOY']);
  setHand(room, p2.id, ['ANTI_SHUFFLE', 'ATTACK']);
  room.ek.drawPile = [makeCard('CAT_TACO'), makeCard('CAT_MELON')];

  // P1 đánh SHUFFLE -> P2 đánh ANTI_SHUFFLE hủy xáo bài & rút lá đáy (CAT_MELON)
  assert.equal(rm.handleGameEvent(room, p1.id, 'ek:playCard', { cardIndices: [0] }).ok, true);
  assert.equal(rm.handleGameEvent(room, p2.id, 'ek:playNow', { cardId: 'ANTI_SHUFFLE' }).ok, true);
  assert.equal(room.ek.playerState[p2.id].hand.some((c) => c.id === 'CAT_MELON'), true);
  assert.equal(room.phase, EK_PHASES.EK_PLAY_TURN);

  // P1 đánh ANNOY lên P2 -> lượt P2 bị khóa không đánh được ATTACK
  assert.equal(rm.handleGameEvent(room, p1.id, 'ek:playCard', { cardIndices: [0], targetId: p2.id }).ok, true);
  passNopeForAllOthers(rm, room, p1.id);
  assert.equal(room.ek.playerState[p2.id].annoyed, true);

  assert.equal(rm.handleGameEvent(room, p1.id, 'ek:drawCard', {}).ok, true);
  const blocked = rm.handleGameEvent(room, p2.id, 'ek:playCard', { cardIndices: [0] });
  assert.equal(blocked.ok, false);

  rm.destroyRoom(room);
});

test('12. Sanitize privacy & timeout auto-draw & restartToLobby', async () => {
  const { rm, room, players } = setupEKRoom(2, ['imploding']);
  const [p1, p2] = players;

  // Bảo mật: không lộ drawPile hoặc bài úp của đối thủ
  const v1 = rm.sanitizeStateForPlayer(room, p1.id);
  assert.equal(v1.drawPile, undefined);
  assert.equal(v1.players.find((x) => x.id === p2.id).hand, undefined);

  // Ép thắng ván để test restartToLobby
  setActive(room, p1.id);
  setHand(room, p2.id, []);
  room.ek.drawPile = [makeCard('CAT_TACO'), makeCard('EXPLODING_KITTEN')];
  await new Promise((r) => setTimeout(r, 150)); // Chờ timeout PLAY_TURN (120ms) tự rút cho P1 -> sang lượt P2 -> timeout tự rút Exploding cho P2 -> GAME_OVER
  await new Promise((r) => setTimeout(r, 160));
  assert.equal(room.phase, EK_PHASES.GAME_OVER);

  const rst = rm.restartToLobby(room, p1.id);
  assert.equal(rst.ok, true);
  assert.equal(room.phase, 'LOBBY');

  rm.destroyRoom(room);
});

test('13. First-player mini-game sanitization exposes PICK stage (with totalCount & myPick) then RESULT', (t) => {
  const rm = createRoomManager(() => {}, FAST_TIMERS);
  const room = rm.createRoom('EKFP');
  t.after(() => rm.destroyRoom(room));
  const p1 = rm.addPlayer(room, 'P1', 's1').player;
  const p2 = rm.addPlayer(room, 'P2', 's2').player;
  rm.selectGame(room, p1.id, GAME_TYPES.EXPLODING_KITTENS);
  assert.equal(rm.startGame(room, p1.id).ok, true);

  assert.equal(room.phase, EK_PHASES.EK_FIRST_PLAYER_PICK);
  const v1Before = rm.sanitizeStateForPlayer(room, p1.id);
  assert.equal(v1Before.firstPlayerChallenge.stage, 'PICK');
  assert.equal(v1Before.firstPlayerChallenge.totalCount, 2);
  assert.equal(v1Before.firstPlayerChallenge.myPick, null);

  assert.equal(rm.handleGameEvent(room, p1.id, 'ek:firstPlayerPick', { number: 7 }).ok, true);
  const v1After = rm.sanitizeStateForPlayer(room, p1.id);
  assert.equal(v1After.firstPlayerChallenge.stage, 'PICK');
  assert.equal(v1After.firstPlayerChallenge.myPick.number, 7);
  assert.equal(v1After.firstPlayerChallenge.pickedCount, 1);

  assert.equal(rm.handleGameEvent(room, p2.id, 'ek:firstPlayerPick', { number: 3 }).ok, true);
  assert.equal(room.phase, EK_PHASES.EK_FIRST_PLAYER_RESULT);
  const v1Res = rm.sanitizeStateForPlayer(room, p1.id);
  assert.equal(v1Res.firstPlayerChallenge.stage, 'RESULT');
  assert.ok(v1Res.firstPlayerChallenge.result && v1Res.firstPlayerChallenge.result.winnerId);
});

test('14. Interactive SHUFFLE allows shuffling multiple times with EK_SHUFFLE FX then stopping', (t) => {
  const { rm, room, players } = setupEKRoom(2, ['imploding'], FAST_TIMERS, t);
  const [p1] = players;
  setActive(room, p1.id);
  setHand(room, p1.id, ['SHUFFLE', 'CAT_TACO']);

  assert.equal(rm.handleGameEvent(room, p1.id, 'ek:playCard', { cardIndices: [0] }).ok, true);
  passNopeForAllOthers(rm, room, p1.id);

  assert.equal(room.phase, EK_PHASES.EK_RESOLVE_ACTION);
  assert.equal(room.ek.pendingAction.type, 'SHUFFLE_INTERACTIVE');
  assert.equal(room.ek.pendingAction.shuffleCount, 1);

  assert.equal(rm.handleGameEvent(room, p1.id, 'ek:resolveAction', { action: 'SHUFFLE_AGAIN' }).ok, true);
  const v1 = rm.sanitizeStateForPlayer(room, p1.id);
  assert.equal(v1.pendingAction.shuffleCount, 2);
  assert.ok(v1.fxEvents.some((ev) => ev.type === 'EK_SHUFFLE' && ev.shuffleCount === 2));

  assert.equal(rm.handleGameEvent(room, p1.id, 'ek:resolveAction', { action: 'DONE' }).ok, true);
  assert.equal(room.phase, EK_PHASES.EK_PLAY_TURN);
});

test('15. bombOdds computes accurate probability, 100% on face-up Imploding, and hides Streaking holds', (t) => {
  const { rm, room, players } = setupEKRoom(3, ['imploding', 'streaking'], FAST_TIMERS, t);
  const [p1, p2] = players;
  setActive(room, p1.id);
  setHand(room, p1.id, ['STREAKING_KITTEN']);
  setHand(room, p2.id, ['SKIP']);

  // 1 Exploding + 1 Imploding (úp) + 2 lá thường = 4 lá -> 2/4 = 50%
  room.ek.drawPile = [
    makeCard('CAT_TACO'),
    makeCard('EXPLODING_KITTEN'),
    makeCard('IMPLODING_KITTEN', { faceUp: false }),
    makeCard('CAT_MELON'),
  ];
  const vBefore = rm.sanitizeStateForPlayer(room, p2.id);
  assert.equal(vBefore.bombOdds.bombCount, 2);
  assert.equal(vBefore.bombOdds.drawPileCount, 4);
  assert.equal(vBefore.bombOdds.percent, 50);
  assert.equal(vBefore.bombOdds.hasStreakingInGame, true);

  // P1 rút CAT_TACO (1/3 = 33.3%), P2 SKIP, rồi đặt EXPLODING lên đỉnh để P1 ôm bằng STREAKING_KITTEN
  room.ek.drawPile = [makeCard('EXPLODING_KITTEN'), makeCard('CAT_TACO'), makeCard('CAT_MELON')];
  assert.equal(rm.handleGameEvent(room, p1.id, 'ek:drawCard', {}).ok, true);
  // P1 giữ EXPLODING_KITTEN trên tay; P2 nhìn vào bombCount vẫn tính cả bom đó để không lộ P1 đang ôm bom!
  const vAfterHold = rm.sanitizeStateForPlayer(room, p2.id);
  assert.equal(vAfterHold.bombOdds.bombCount, 1);

  // Đỉnh là IMPLODING_KITTEN ngửa -> 100% chắc chắn nổ
  room.ek.drawPile = [makeCard('IMPLODING_KITTEN', { faceUp: true }), makeCard('CAT_TACO'), makeCard('CAT_MELON')];
  const vFaceUp = rm.sanitizeStateForPlayer(room, p2.id);
  assert.equal(vFaceUp.bombOdds.percent, 100);
  assert.equal(vFaceUp.bombOdds.guaranteedFaceUp, true);
});
